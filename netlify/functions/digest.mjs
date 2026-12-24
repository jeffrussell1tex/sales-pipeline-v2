/**
 * digest.mjs — Daily email digest scheduled function
 *
 * Runs every quarter of an hour (netlify.toml; hourly until state §0.424). A member is
 * reached for the hour after their digestTime on their own wall clock (localHour.js),
 * so each has four passes: what one could not read or did not reach, the next sends.
 *
 * What went is on the record (state §0.310 — Jeff, 26 Nov: "A"): one row per member and
 * digest in digest_sends, by app id in their org, holding the member's own day it went
 * for. Since §0.424 a digest is claimed there before its email goes, in one statement:
 * two runs at once, or one whose record could not be written, never mail it twice.
 * Each member is settled on their own: one whose rows cannot be read is counted and
 * left, the run then a 500 (state §0.101).
 */

import { db } from '../../db/index.js';
// Every link into the app a digest carries (state §0.237).
import { appLink } from '../../src/utils/appLinks.js';
import { escapeHtml as escHtml } from '../../src/utils/escapeMarkup.js';   // every value into the digests' HTML (state §0.329)
import { users, opportunities, tasks, activities, digestSends, settings } from '../../db/schema.js';
// The team digest's attainment: Sales Manager's rule, for the org's own fiscal quarter (state §0.328).
import { quarterAttainment } from '../../src/utils/pipelineReport.js';
// Pace beside it, and the health score and its words: Sales Manager's too (state §0.370).
import { paceOf, pacePctOf, paceWords, earlyWords } from '../../src/utils/quotaPace.js';
import { repHealth, HEALTH_WORDS } from '../../src/utils/repHealth.js';
import { cleanQuotaPeriods } from '../../src/utils/quotaPlan.js';
import { currentQuarter, fiscalStartOf } from '../../src/utils/quarters.js';
import { calendarDays, dayInZone, parseLocalDate } from '../../src/utils/dateLocal.js';
import { coveredBy, dueDayOf } from '../../src/utils/localHour.js';
import { DB_STEP_MS, MAIL_TIMEOUT_MS, SMS_TIMEOUT_MS } from '../../src/utils/jobTime.js';
import { isOpenDeal } from '../../src/utils/stageOrder.js';
import { dealVisibleTo } from '../../src/utils/roles.js';
import { eq, ne, and, inArray, sql } from 'drizzle-orm';
import { sendEmail, emailTemplates } from './send-email.mjs';
import { sendSms, smsTemplates, normalizePhone } from './send-sms.mjs';
import { withHeartbeat } from './_heartbeat.mjs';
// Whose rows are whose, inside one org (state §0.159).
import { teamRepsOf } from './_jobRoster.mjs';
// Who can be mailed (state §0.306): active, an address that is no placeholder.
import { reachable } from '../../src/utils/approvalNotices.js';
import { faultOf } from './_faults.mjs';

const DEFAULT_PREFS = {
    stageChanged:        { enabled: true,  mode: 'instant' },
    dealAssigned:        { enabled: true,  mode: 'instant' },
    opportunityCreated:  { enabled: true,  mode: 'instant' },
    opportunityUpdated:  { enabled: false, mode: 'digest'  },
    dealClosed:          { enabled: true,  mode: 'instant' },
    commentAdded:        { enabled: true,  mode: 'instant' },
    taskDigest:          { enabled: true,  mode: 'digest'  },
    overdueTaskNudge:    { enabled: true,  mode: 'digest'  },
    managerTeamDigest:   { enabled: true,  mode: 'digest'  }, // weekly team health summary for managers/admins
};

function getPref(profile, alertType) {
    const prefs = profile?.notificationPrefs || {};
    return prefs[alertType] || DEFAULT_PREFS[alertType] || { enabled: false, mode: 'digest' };
}

function wantsDigest(resolvedProfile, alertType) {
    const pref = getPref(resolvedProfile, alertType);
    return pref.enabled && pref.mode === 'digest';
}

function wantsSms(resolvedProfile, smsKey) {
    const smsPrefs = resolvedProfile?.smsNotifications || {};
    if (!smsPrefs.enabled) return false;
    return smsPrefs[smsKey] === true;
}

async function trySendSms(to, body, label) {
    try {
        const phone = normalizePhone(to);
        if (!phone) { console.warn(`digest SMS: invalid phone for ${label}`); return; }
        await sendSms({ to: phone, body, signal: AbortSignal.timeout(SMS_TIMEOUT_MS) });
        console.log(`digest SMS sent (${label})`);
    } catch (err) {
        console.error(`digest SMS error (${label}):`, faultOf(err));
    }
}

// Which digests went to this member for this day (state §0.310). A read that fails throws: the member is counted and left,
// the next pass asks again — never mailed blind (guide §18b138 rules 1, 4).
async function sentOn(row, day) {
    const rows = await db.select({ kind: digestSends.kind }).from(digestSends)
        .where(and(eq(digestSends.orgId, row.orgId), eq(digestSends.userId, row.id), eq(digestSends.day, day)));
    return new Set(rows.map((r) => r.kind));
}

// This digest, this member, this day: this run's to send (state §0.424). One statement — the row made, or moved on from
// another day — so of two runs one alone is answered a row. A failure throws, and nothing is sent.
async function claimed(row, kind, day, now) {
    const got = await db.insert(digestSends).values({ orgId: row.orgId, userId: row.id, kind, day, sentAt: now })
        .onConflictDoUpdate({ target: [digestSends.orgId, digestSends.userId, digestSends.kind], set: { day, sentAt: now }, setWhere: and(eq(digestSends.orgId, row.orgId), ne(digestSends.day, day)) })
        .returning({ day: digestSends.day });
    return got.length > 0;
}

// The claim given back: the email did not go and the next pass may send it.
const giveBack = (row, kind, day) => db.update(digestSends).set({ day: '' })
    .where(and(eq(digestSends.orgId, row.orgId), eq(digestSends.userId, row.id), eq(digestSends.kind, kind), eq(digestSends.day, day)));

const OUT_OF_TIME = new Error('no time left in this run');
const fits = (run, ms) => run.clock() + ms <= run.until;
// The reads a turn opens with, each at its allowance: a member's four, a manager's six over the whole org.
const MEMBER_READS_MS = 4 * DB_STEP_MS, MANAGER_READS_MS = 6 * DB_STEP_MS;

// One digest to one member: claimed, mailed, then its text ({ to, body }) if they take one. Started only with room for all of
// it before `run.until`. An email that did not go because the service is not set up or is busy (429) is given back for the
// next pass; one refused outright would be refused again, and one that got no answer may have gone: neither is sent again.
async function sendDigest(row, kind, day, run, mail, text = null) {
    if (!fits(run, DB_STEP_MS + MAIL_TIMEOUT_MS + (text ? SMS_TIMEOUT_MS : 0))) throw OUT_OF_TIME;
    if (!(await claimed(row, kind, day, run.now))) return;
    try {
        await sendEmail({ to: row.email, ...mail, signal: AbortSignal.timeout(MAIL_TIMEOUT_MS) });
    } catch (err) {
        console.error(`digest: the ${kind} of ${row.id} was not sent —`, faultOf(err));
        if (err.notSent || err.status === 429) { run.givenBack++; await giveBack(row, kind, day); }
        return;
    }
    console.log(`digest: ${kind} sent to ${row.id}`);
    if (text) await trySendSms(text.to, text.body, `${kind}/${row.id}`);
}

// The deal a member's task is on, by its id in their org, named only where they may read it (the deals read rule; a Sales
// Rep's unassigned deal is not named, the org's switch for those not being read here). Until §0.424 the email printed the id.
const dealIdOf = (task) => task.opportunityId || task.relatedTo || null;
async function dealNamesOf(user, list) {
    const ids = [...new Set(list.map(dealIdOf).filter(Boolean))];
    if (!ids.length) return () => null;
    const rows = await db.select({ id: opportunities.id, name: opportunities.opportunityName, account: opportunities.account, ownerId: opportunities.ownerId, salesRep: opportunities.salesRep })
        .from(opportunities).where(and(eq(opportunities.orgId, user.orgId), inArray(opportunities.id, ids)));
    const names = new Map(rows.filter((d) => dealVisibleTo(d, { role: user.role, callerId: user.id, managedReps: user.profile?.managedReps })).map((d) => [d.id, d.name || d.account]));
    return (task) => names.get(dealIdOf(task)) || null;
}

const zoneOf = (user) => user.timezone || user.profile?.timezone || 'UTC';
const digestTimeOf = (user) => user.digestTime || user.profile?.digestTime;
const digestDayOf = (user, now) => dueDayOf(digestTimeOf(user), zoneOf(user), now);

// One run at an instant (state §0.159): the schedule's is now (`run`, at the
// bottom); the integration suite hands it a Monday, so the weekly team digest
// can be run at all.
// `until` (ms, on `clock`) is when it stops starting anything — a turn's reads or a send: a member not reached is left for the
// next pass, and counted.
export const runDigest = async ({ now = new Date(), clock = Date.now, until = Infinity } = {}) => {
    const run = { now, clock, until, givenBack: 0 };

    console.log('digest: running at', now.toISOString());

    try {
        const allUsers = await db.select().from(users);
        let membersFailed = 0, managersFailed = 0, left = 0;

        for (const user of allUsers) {
            if (!reachable(user)) continue;   // active, an address that is no placeholder (state §0.306)

            // The users table has no digestTime / timezone / notificationPrefs /
            // smsNotifications / mobile / phone columns: users.mjs sanitize() stores
            // every one of them inside the `profile` jsonb, so on a row read with
            // db.select() the top-level reads below are always undefined and the
            // `profile.*` fallbacks are the real values (state §0.101). The
            // top-level reads are kept for an API-shaped object (users.mjs GET
            // spreads profile flat) should one ever be handed in.
            const profile           = user.profile || {};
            const smsNotifications  = user.smsNotifications  || profile.smsNotifications  || {};
            const notificationPrefs = user.notificationPrefs || profile.notificationPrefs || {};
            const mobile            = user.mobile            || profile.mobile            || null;
            const phone             = user.phone             || profile.phone             || null;

            // Build a normalized profile-like object so all downstream helpers
            // (wantsDigest, wantsSms) work without modification.
            const resolvedProfile = {
                ...profile,
                smsNotifications,
                notificationPrefs,
                mobile,
                phone,
            };

            // The member's own date (state §0.310): their tasks due today and overdue are read by it, and what went is
            // recorded for it — so the record and what it covered agree. It was the run's UTC date: a member in Tokyo,
            // mailed at 23:00 UTC, was sent yesterday's tasks as today's.
            const day = digestDayOf(user, now);
            if (!day) continue;
            if (!fits(run, MEMBER_READS_MS)) { left++; continue; }

            // One member whose rows cannot be read — what went today among them — never stops the next, in any org (state
            // §0.310): counted, the run a 500. A send that fails is logged where it is sent, and counted if it is to be tried again.
            try {
                const went  = await sentOn(user, day);
                const wants = (kind, pref = kind) => wantsDigest(resolvedProfile, pref) && !went.has(kind);
                const textOf = (counts) => (wantsSms(resolvedProfile, 'digest')
                    ? { to: mobile || phone, body: smsTemplates.digestSummary({ orgId: user.orgId, taskCount: 0, overdueCount: 0, ...counts }) } : null);

                // ── Tasks due today, and overdue ──────────────────────────────────
                // A member's digest reads what they OWN — their app id as the owner, in
                // their org (state §0.159). By name, a second member called the same
                // received these tasks and deals too.
                if (wants('taskDigest') || wants('overdueTaskNudge')) {
                    const open = (await db.select().from(tasks)
                        .where(and(eq(tasks.orgId, user.orgId), eq(tasks.ownerId, user.id)))).filter(t => !t.completed);
                    const dueTodayTasks = wants('taskDigest') ? open.filter(t => t.dueDate === day) : [];
                    const overdueTasks  = wants('overdueTaskNudge') ? open.filter(t => calendarDays(t.dueDate, day) > 0) : [];
                    const dealNameOf = await dealNamesOf(user, [...dueTodayTasks, ...overdueTasks]);

                    if (dueTodayTasks.length > 0) {
                        await sendDigest(user, 'taskDigest', day, run, emailTemplates.taskDigest({ orgId: user.orgId,
                            repName: user.name,
                            tasks: dueTodayTasks.map(t => ({
                                title:           t.title,
                                opportunityName: dealNameOf(t),
                                dueTime:         t.dueTime   || null,
                                priority:        t.priority  || 'Medium',
                            })),
                        }), textOf({ taskCount: dueTodayTasks.length }));
                    }
                    if (overdueTasks.length > 0) {
                        await sendDigest(user, 'overdueTaskNudge', day, run, emailTemplates.overdueTaskNudge({ orgId: user.orgId,
                            repName: user.name,
                            tasks: overdueTasks.map(t => ({
                                title:           t.title,
                                opportunityName: dealNameOf(t),
                                dueDate:         t.dueDate,
                                daysOverdue:     calendarDays(t.dueDate, day),
                            })),
                        }), textOf({ overdueCount: overdueTasks.length }));
                    }
                }

                // ── Opportunity updates digest ─────────────────────────────────────
                if (['opportunityUpdated', 'stageChanged', 'commentAdded'].some((pref) => wants('opportunityDigest', pref))) {
                    const recentOpps = await db.select().from(opportunities)
                        .where(and(eq(opportunities.orgId, user.orgId), eq(opportunities.ownerId, user.id)));

                    // Since their digest time yesterday, whichever pass sends it (state §0.424).
                    const updatedRecently = recentOpps.filter(o => o.updatedAt && coveredBy(new Date(o.updatedAt), digestTimeOf(user), zoneOf(user)) === day);

                    if (updatedRecently.length > 0) {
                        const dealRows = updatedRecently.map(o =>
                            `<div class="detail-row"><span class="detail-label">${escHtml(o.opportunityName || o.account || 'Deal')}</span><span>${escHtml(o.stage)}</span></div>`
                        ).join('');

                        await sendDigest(user, 'opportunityDigest', day, run, {
                                subject: `Your daily pipeline digest — ${updatedRecently.length} deal${updatedRecently.length !== 1 ? 's' : ''} updated`,
                                html: `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><style>
                                    body{margin:0;padding:0;background:#f4f6f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1a1a2e}
                                    .wrapper{max-width:600px;margin:32px auto;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)}
                                    .header{background:#1a1a2e;padding:24px 32px}.header-title{color:#fff;font-size:16px;font-weight:600;margin:0}
                                    .body{padding:32px}.body h2{font-size:20px;font-weight:700;margin:0 0 8px;color:#1a1a2e}
                                    .body p{font-size:14px;line-height:1.6;color:#4a4a6a;margin:0 0 16px}
                                    .detail-box{background:#f4f6f8;border-radius:6px;padding:16px 20px;margin:20px 0}
                                    .detail-row{display:flex;justify-content:space-between;font-size:13px;padding:4px 0;color:#4a4a6a}
                                    .detail-label{font-weight:600;color:#1a1a2e;min-width:140px}
                                    .btn{display:inline-block;background:#3b82f6;color:#fff;text-decoration:none;padding:12px 24px;border-radius:6px;font-size:14px;font-weight:600;margin-top:8px}
                                    .footer{background:#f4f6f8;padding:16px 32px;border-top:1px solid #e5e7eb;font-size:11px;color:#8b92a9;text-align:center}
                                    .footer a{color:#3b82f6;text-decoration:none}
                                </style></head><body><div class="wrapper">
                                    <div class="header"><p class="header-title">Accelerep</p></div>
                                    <div class="body">
                                        <h2>Your daily pipeline digest</h2>
                                        <p>Hi ${escHtml(user.name)}, here are the deals that were updated in the last 24 hours.</p>
                                        <div class="detail-box">${dealRows}</div>
                                        <a class="btn" href="${escHtml(appLink(process.env.APP_URL || 'https://salespipelinetracker.com', { kind: 'pipeline', org: user.orgId }))}">View Pipeline →</a>
                                    </div>
                                    <div class="footer"><p>You're receiving this as your daily digest. <a href="${escHtml(appLink(process.env.APP_URL || 'https://salespipelinetracker.com', { kind: 'notifications', org: user.orgId }))}">Manage preferences</a></p></div>
                                </div></body></html>`,
                        });
                    }
                }
            } catch (err) {
                if (err === OUT_OF_TIME) { left++; continue; }
                membersFailed++;
                console.error(`digest: member ${user.id} (${user.orgId}) could not be read —`, faultOf(err));
            }
        }

        // ── Manager weekly team health digest ─────────────────────────────────
        // Sends a team health summary to managers and admins who have managerTeamDigest
        // enabled, at their digest time on their own Monday (state §0.424: it was UTC's).
        const isMonday = (day) => day !== null && parseLocalDate(day).getDay() === 1;
        // `role` is the column (Admin | Manager | User | …); `userType` lives only
        // inside the profile jsonb (users.mjs), so `u.userType` on a db row is
        // always undefined — this filter had never matched anyone (state §0.101).
        const managers = allUsers.filter(u =>
            reachable(u) &&
            (u.role === 'Manager' || u.role === 'Admin')
        );

        for (const mgr of managers) {
            // The manager's own profile — `resolvedProfile` is the rep loop's const
            // and is not in scope here (a ReferenceError on the first manager).
            const profile = mgr.profile || {};
            if (!wantsDigest(profile, 'managerTeamDigest')) continue;

            const day = digestDayOf(mgr, now);
            if (!isMonday(day)) continue;
            if (!fits(run, MANAGER_READS_MS)) { left++; continue; }

            try {
                // The reps this digest lists: the manager's OWN org's (state §0.159) —
                // everyone who sells for an Admin (a Sales Rep, or a member who owns a deal: sellers.js,
                // §0.359 — so the org's deals are read first), the team's for a Manager. It read every org's
                // reps, so each Admin's Monday email listed all of them, and a Manager's
                // took any org's reps on a team of the same name. (The old match's
                // `teamId` half read `mgr.teamId`, a key the row does not have — it lives
                // in profile.teamId — and never matched; TeamsDetail writes profile.teamId
                // and the team's name together, so inside one org the name is the match.)
                // Since §0.351 a Manager's team is Sales Manager's rule — each rep's teamId, else their
                // stored name — read over the org's teams list; a read that fails throws (§0.292).
                const [teamsRow] = mgr.role === 'Admin' ? []
                    : await db.select({ teams: sql`${settings.extra}->'teams'` }).from(settings).where(eq(settings.orgId, mgr.orgId)).limit(1);
                if ((await sentOn(mgr, day)).has('managerTeamDigest')) continue;   // went this day: the reads are the dear part of it
                const allOpps = await db.select().from(opportunities).where(eq(opportunities.orgId, mgr.orgId));
                const visibleReps = teamRepsOf(mgr, allUsers, teamsRow?.teams, allOpps);
                if (visibleReps.length === 0) continue;

                // The org's fiscal quarter on the manager's own day (state §0.328): a read that fails throws — this
                // manager counted and left, never a digest of every rep's attainment "—".
                const [fiscalRow] = await db.select({ fiscalYearStart: settings.fiscalYearStart, quotaPeriods: sql`${settings.extra}->>'quotaPeriods'` }).from(settings).where(eq(settings.orgId, mgr.orgId)).limit(1);
                const period   = currentQuarter(fiscalStartOf(fiscalRow?.fiscalYearStart), parseLocalDate(day));
                const allTasks = await db.select().from(tasks).where(eq(tasks.orgId, mgr.orgId));
                const allActs  = await db.select().from(activities).where(eq(activities.orgId, mgr.orgId));
                const byMonth  = cleanQuotaPeriods(fiscalRow?.quotaPeriods) === 'months';

                const BENCHMARK_WIN_RATE = 45;

                const repRows = visibleReps.map(rep => {
                    // A rep's own rows, by app id (state §0.159): by name, two reps
                    // called the same each counted the other's deals, tasks and calls.
                    const repOpps    = allOpps.filter(o => o.ownerId === rep.id && isOpenDeal(o));
                    const allRepOpps = allOpps.filter(o => o.ownerId === rep.id);
                    const wonOpps    = allRepOpps.filter(o => o.stage === 'Closed Won');
                    const lostOpps   = allRepOpps.filter(o => o.stage === 'Closed Lost');
                    const closedTotal = wonOpps.length + lostOpps.length;
                    const winRate    = closedTotal > 0 ? Math.round((wonOpps.length / closedTotal) * 100) : null;

                    const repActs    = allActs.filter(a => a.ownerId === rep.id);
                    const repTasks   = allTasks.filter(t => t.ownerId === rep.id);

                    const pipelineArr = repOpps.reduce((s,o) => s + (parseFloat(o.arr)||0), 0);
                    const dealCount   = repOpps.length;

                    // This quarter's wins by close day, every pipeline, against that quarter of the rep's plan
                    // (profile.quotaPlans) — Sales Manager's rule (state §0.328). It read rep.annualQuota and
                    // rep.q1Quota… at the top of the row, which no users row has: every rep "—", 10 points off,
                    // and its numerator was every deal the rep ever won.
                    const { closedArr, quota, attainPct } = quarterAttainment(rep.profile || {}, allRepOpps, period);
                    const pace = paceOf(rep.profile || {}, closedArr, period, day, { byMonth });

                    // The health score, judged on the manager's own day: Sales Manager's rule (repHealth.js, state §0.370) — their
                    // overdue tasks on the rep's own (state §0.424; Jeff, 15 Dec, Q66 B), the manager's where the rep has no zone.
                    const { score, band, stuck, act7d: weekActs } = repHealth({ activities: repActs, openDeals: repOpps, tasks: repTasks, day, overdueDay: dayInZone(now, rep.timezone || rep.profile?.timezone || zoneOf(mgr)), attainPct, pace });
                    const statusColor = band === 'risk' ? '#E24B4A' : band === 'strong' || band === 'ontrack' ? '#639922' : '#BA7517';
                    const statusLabel = HEALTH_WORDS[band] + (stuck > 0 ? ` · ${stuck} stuck` : '');

                    const fmtArr = v => v >= 1000000 ? '$'+(v/1000000).toFixed(1)+'M' : v >= 1000 ? '$'+Math.round(v/1000)+'K' : '$'+(v||0);

                    return { name: rep.name, score, band, statusColor, statusLabel, pipelineArr, dealCount, won: wonOpps.length, closedTotal, winRate, closedArr, quota, attainPct, pace, weekActs, fmtPipeline: fmtArr(pipelineArr) };
                });

                repRows.sort((a,b) => a.score - b.score);

                // Team summary stats: sums over the team, never a mean of the reps' percents (state §0.370) — one deal won
                // of one and ten of forty averaged 63%; the team won 11 of 41.
                const teamSum     = (of) => repRows.reduce((s, r) => s + of(r), 0);
                const totalArr    = teamSum(r => r.pipelineArr);
                const atRisk      = repRows.filter(r => r.band === 'risk').length;
                const teamClosed  = teamSum(r => r.closedTotal);
                const teamWinRate = teamClosed > 0 ? Math.round((teamSum(r => r.won) / teamClosed) * 100) : null;
                const totalWeekActs = teamSum(r => r.weekActs);
                const fmtTotal    = totalArr >= 1000000 ? '$'+(totalArr/1000000).toFixed(1)+'M' : totalArr >= 1000 ? '$'+Math.round(totalArr/1000)+'K' : '$'+totalArr;

                // Team insights
                const insights = [];
                if (teamWinRate !== null) {
                    if (teamWinRate < BENCHMARK_WIN_RATE) {
                        insights.push(`⚠️ Team win rate is ${teamWinRate}% vs ${BENCHMARK_WIN_RATE}% benchmark — focus on qualification tightness.`);
                    } else {
                        insights.push(`✅ Team win rate is ${teamWinRate}% — ${teamWinRate - BENCHMARK_WIN_RATE}pts above the ${BENCHMARK_WIN_RATE}% benchmark.`);
                    }
                }
                if (atRisk > 0) {
                    insights.push(`⚠️ ${atRisk} rep${atRisk>1?'s':''} at risk — review pipeline and activity levels.`);
                }
                // Every listed member's wins over the quotas there are, as Sales Manager's team figure; the pace against what is due.
                const teamQuota  = teamSum(r => r.quota);
                const teamWon    = teamSum(r => r.closedArr);
                const teamPace   = pacePctOf(teamWon, teamSum(r => r.pace.due));
                const earlyNote  = earlyWords(period, day);
                if (teamQuota > 0) {
                    const actual = `Team is at ${Math.round((teamWon / teamQuota) * 100)}% of its ${period.label} quota`;
                    insights.push(earlyNote || teamPace === null ? `${actual}. ${earlyNote || 'Nothing is due yet.'}`
                        : teamPace >= 100 ? `✅ ${actual}, ${paceWords(teamPace)} of pace — on pace for the quarter.`
                        : `⚠️ ${actual}, ${paceWords(teamPace)} of pace — behind where the quarter should be today.`);
                }

                // Build rep rows HTML
                const repRowsHtml = repRows.map(r => `
                    <tr>
                        <td style="padding:8px 12px;font-size:13px;font-weight:600;color:#1a1a2e;border-bottom:1px solid #f4f6f8">${escHtml(r.name)}</td>
                        <td style="padding:8px 12px;font-size:13px;color:${escHtml(r.statusColor)};font-weight:700;border-bottom:1px solid #f4f6f8">${escHtml(r.score)}</td>
                        <td style="padding:8px 12px;font-size:13px;color:${escHtml(r.statusColor)};border-bottom:1px solid #f4f6f8">${escHtml(r.statusLabel)}</td>
                        <td style="padding:8px 12px;font-size:13px;color:#4a4a6a;border-bottom:1px solid #f4f6f8">${escHtml(r.fmtPipeline)} · ${escHtml(r.dealCount)} deals</td>
                        <td style="padding:8px 12px;font-size:13px;color:#4a4a6a;border-bottom:1px solid #f4f6f8">${r.winRate !== null ? escHtml(r.winRate) + '%' : '—'}</td>
                        <td style="padding:8px 12px;font-size:13px;color:#4a4a6a;border-bottom:1px solid #f4f6f8">${r.attainPct !== null ? escHtml(r.attainPct) + '%' : '—'}</td>
                        <td style="padding:8px 12px;font-size:13px;color:#4a4a6a;border-bottom:1px solid #f4f6f8">${escHtml(paceWords(r.pace.pacePct))}</td>
                        <td style="padding:8px 12px;font-size:13px;color:#4a4a6a;border-bottom:1px solid #f4f6f8">${escHtml(r.weekActs)} this week</td>
                    </tr>`).join('');

                const insightsHtml = insights.map(t =>
                    `<div style="font-size:13px;line-height:1.6;color:#4a4a6a;padding:6px 0;border-bottom:1px solid #f4f6f8">${escHtml(t)}</div>`
                ).join('');

                const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><style>
                    body{margin:0;padding:0;background:#f4f6f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1a1a2e}
                    .wrapper{max-width:640px;margin:32px auto;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)}
                    .header{background:#1a1a2e;padding:24px 32px}.header-title{color:#fff;font-size:16px;font-weight:600;margin:0}
                    .header-sub{color:#94a3b8;font-size:12px;margin:4px 0 0}
                    .body{padding:32px}.body h2{font-size:20px;font-weight:700;margin:0 0 4px;color:#1a1a2e}
                    .body p{font-size:14px;line-height:1.6;color:#4a4a6a;margin:0 0 16px}
                    .stat-row{display:flex;gap:12px;margin-bottom:20px}
                    .stat{flex:1;background:#f4f6f8;border-radius:6px;padding:12px 16px;text-align:center}
                    .stat-val{font-size:20px;font-weight:700;color:#1a1a2e}
                    .stat-lbl{font-size:11px;color:#94a3b8;margin-top:2px}
                    table{width:100%;border-collapse:collapse;margin-bottom:20px}
                    th{text-align:left;font-size:11px;font-weight:700;color:#94a3b8;text-transform:uppercase;letter-spacing:.06em;padding:6px 12px;background:#f4f6f8}
                    .insight-box{background:#f4f6f8;border-radius:6px;padding:12px 16px;margin-bottom:20px}
                    .insight-title{font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:.06em;margin-bottom:8px}
                    .btn{display:inline-block;background:#3b82f6;color:#fff;text-decoration:none;padding:12px 24px;border-radius:6px;font-size:14px;font-weight:600;margin-top:4px}
                    .footer{background:#f4f6f8;padding:16px 32px;border-top:1px solid #e5e7eb;font-size:11px;color:#8b92a9;text-align:center}
                    .footer a{color:#3b82f6;text-decoration:none}
                </style></head><body><div class="wrapper">
                    <div class="header">
                        <p class="header-title">Accelerep — Weekly Team Health Summary</p>
                        <p class="header-sub">Week of ${escHtml(parseLocalDate(day).toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'}))}</p>
                    </div>
                    <div class="body">
                        <h2>Hi ${escHtml(mgr.name)},</h2>
                        <p>Here's your weekly snapshot of team pipeline health.</p>
                        <div class="stat-row">
                            <div class="stat"><div class="stat-val">${escHtml(repRows.length)}</div><div class="stat-lbl">Reps tracked</div></div>
                            <div class="stat"><div class="stat-val">${escHtml(fmtTotal)}</div><div class="stat-lbl">Total pipeline</div></div>
                            <div class="stat"><div class="stat-val" style="color:${atRisk>0?'#E24B4A':'#639922'}">${escHtml(atRisk)}</div><div class="stat-lbl">At risk</div></div>
                            <div class="stat"><div class="stat-val">${escHtml(totalWeekActs)}</div><div class="stat-lbl">Activities this week</div></div>
                        </div>
                        <table>
                            <thead><tr>
                                <th>Rep</th><th>Score</th><th>Status</th><th>Pipeline</th><th>Win rate</th><th>Attainment · ${escHtml(period.label)}</th><th>Pace</th><th>Activity</th>
                            </tr></thead>
                            <tbody>${repRowsHtml}</tbody>
                        </table>
                        <p style="font-size:12px;color:#94a3b8">Attainment is wins against the whole quarter's quota. Pace is wins against the part due by today — 100% is on pace.</p>
                        ${insights.length > 0 ? `<div class="insight-box"><div class="insight-title">Team coaching insights</div>${insightsHtml}</div>` : ''}
                        <a class="btn" href="${escHtml(process.env.APP_URL || 'https://salespipelinetracker.com')}">Open Sales Manager →</a>
                    </div>
                    <div class="footer"><p>Weekly manager digest · <a href="${escHtml(appLink(process.env.APP_URL || 'https://salespipelinetracker.com', { kind: 'notifications', org: mgr.orgId }))}">Manage preferences</a></p></div>
                </div></body></html>`;

                await sendDigest(mgr, 'managerTeamDigest', day, run, {
                    subject: `Weekly team health — ${atRisk > 0 ? `${atRisk} rep${atRisk>1?'s':''} at risk · ` : ''}${fmtTotal} pipeline`,
                    html,
                });
            } catch (err) {
                if (err === OUT_OF_TIME) { left++; continue; }
                managersFailed++;
                console.error(`managerTeamDigest error for ${mgr.id}:`, faultOf(err));
            }
        }

        const { givenBack } = run;
        if (membersFailed || managersFailed || left || givenBack) {
            const unreadWords = `${membersFailed} member digest(s) and ${managersFailed} team digest(s) could not be read${left ? `; ${left} left for the next pass: no time` : ''}${givenBack ? `; ${givenBack} not mailed: the email service is not set up, or is busy` : ''}`;
            console.error('digest:', unreadWords);
            return { statusCode: 500, body: JSON.stringify({ error: unreadWords, membersFailed, managersFailed, left, givenBack }) };
        }
        console.log('digest: complete');
        return { statusCode: 200, body: 'Digest complete' };

    } catch (err) {
        console.error('digest error:', faultOf(err));
        return { statusCode: 500, body: faultOf(err) };
    }
};

// The schedule's run, wrapped in a heartbeat stamp (state §0.98). A scheduled function has 30 seconds: this one starts nothing
// it could not finish by 28, counted from the function's start: a report may go before the run (state §0.450).
const RUN_MS = 28_000;
const run = async (event, context, { startedAt }) => {
    return runDigest({ until: startedAt.getTime() + RUN_MS });
};

export const handler = withHeartbeat('digest', run);
