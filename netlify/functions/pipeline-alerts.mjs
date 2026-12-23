/**
 * pipeline-alerts.mjs — Proactive pipeline health alerts (email + SMS)
 *
 * Runs every 15 minutes via Netlify scheduled functions since §0.348 (hourly until then, as digest.mjs): each member's
 * alert hour gets four passes, each sending only what the ledger has not recorded (Jeff, 9 Dec: "Tick every 15 min").
 * Each user's alertTime preference (stored in profile.alertTime, defaults to
 * "08:00" in their local timezone) determines when they receive alerts.
 * If no alertTime is set, falls back to firing once daily at the user's
 * digestTime, or 08:00 local time.
 *
 * Netlify schedule config in netlify.toml:
 *   [functions."pipeline-alerts"]
 *   schedule: every 15 minutes since §0.348 (hourly, "0 * * * *", before it; "0 8 * * *" at first)
 *
 * Signal types evaluated:
 *   stale       - no activity in 14+ days
 *   stuck       - days in stage >= 2x historical average (or 21d fallback)
 *   lapsed      - forecasted close date has passed
 *   velocity    - 2+ stages in 14 days (positive alert)
 *   scoreDrop   - the win chance fell into Critical (AI scoring batch 2C)
 *   renewal     - a dispatch customer's maintenance agreement is inside its
 *                 plan's renewal window, or has expired (state §0.110)
 *
 * Every person is found inside the deal's (or task's) OWN org, by the app user
 * id it carries (state §0.159, _jobRoster.mjs): the rep is the deal's owner, the
 * manager a Manager of that org, the stage averages that org's own.
 *
 * Since §0.348 (guide §18b178; Jeff, 9 Dec: "Fix it, own batch", "Background run", "Failed (500)", "Perishable first",
 * "Say it, don't resend") the hour runs in pipeline-alerts-background.mjs under a lease, its time counted from the
 * signed tick, and each org with something to say gets its own share of it (src/utils/alertShare.js): every alert is
 * planned and priced before any send, every send is bounded, and an org that runs out stops for the hour — counted, the
 * run a 500 — never another org's alerts. Until then one org's slow rule webhook, 10 s a deal, could end the 30-second
 * run before any other org was reached.
 */

import { db } from '../../db/index.js';
// Every link into the app an alert carries (state §0.237).
import { appLink } from '../../src/utils/appLinks.js';
import { escapeHtml as escHtml } from '../../src/utils/escapeMarkup.js';   // every value into the win-chance mail's HTML (state §0.329)
import { opportunities, activities, users, recommendationLog, dispatchCustomers, dispatchServicePlans, tasks, automations } from '../../db/schema.js';
import { eq, and, gte, inArray } from 'drizzle-orm';
import { sendEmail, emailTemplates } from './send-email.mjs';
import { sendSms, smsTemplates, normalizePhone } from './send-sms.mjs';
import { sendSlackToOrg, slackTemplates }             from './send-slack.mjs';
// The hour in the background (state §0.348): the tick handed on, the run's budget and its bounds.
import { dispatchJob }                                from './_jobDispatch.mjs';
import { BACKGROUND_BUDGET_MS, DISPATCH_TIMEOUT_MS }  from './backup-runs.mjs';
import { DB_STEP_MS, MAIL_TIMEOUT_MS, SMS_TIMEOUT_MS } from '../../src/utils/jobTime.js';
import { rulesMs, itemCostMs, followMs, alertShareOf, orgOrder, byRank, PERISHABLE, outOfTimeWords } from '../../src/utils/alertShare.js';
import { outcomeOfSend }                              from '../../src/utils/sendOutcome.js';   // a manager's copy or a text that may have gone (state §0.348)
// Who a row belongs to, found inside the row's own org (state §0.159).
import { rostersByOrg, rosterOf, byOrg, ownerOf, managerOf, perOrg, activitiesByDeal, dealKey } from './_jobRoster.mjs';
// The rules engine (state §0.124): the three stalled-deal signals — silent,
// stuck, close date lapsed — fire a rule at the point they post to Slack, so
// once per deal per signal per DEDUP_DAYS, at the rep's alert hour.
import { dispatchAutomations }                        from './dispatch-automations.mjs';
import { dealEventData, taskEventData }               from '../../src/utils/automationEvents.js';
// The same recurrence arithmetic the Service Due queue renders (state §0.110).
import { buildRenewalQueue }                          from '../../src/utils/planVisits.js';
// The win chance's fall into Critical, the score-drop alert's rule and words (AI scoring batch 2C).
import { fellToCritical, managerCopied, fallWords }   from '../../src/utils/dealScore.js';
// Each org's own stages (state §0.303): momentum is said of a deal short of its org's last two open stages.
import { funnelInOrg }                                from './_links.mjs';
// Who can be mailed (state §0.306): active, an address that is no placeholder — the deal emails' rule (§0.304).
import { reachable }                                  from '../../src/utils/approvalNotices.js';
import { commitStagesOf }                             from '../../src/utils/stages.js';

const DEDUP_DAYS = 7;
export const ALERTS_JOB = 'pipeline-alerts';

// ── Default prefs ─────────────────────────────────────────────────────────────
const DEFAULT_PREFS = {
    dealSilent:    { enabled: true  },
    dealStuck:     { enabled: true  },
    closeLapsed:   { enabled: true  },
    dealMomentum:  { enabled: true  },
    managerAlerts: { enabled: true  },
    scoreDropAlert: { enabled: true  },
    agreementRenewal: { enabled: true  },
};

// bf4a3c5 (7 Apr 2026) renamed this parameter from `profile` and left the body
// reading `profile` — a name bound only inside the handler's deal loop, so the
// first call threw ReferenceError, the outer catch answered 500, and the hourly
// job sent no alert of any kind for five months (state §0.95). Both helpers
// are lifted out of this file and run by tests/pipeline-alerts.test.mjs.
function wantsAlert(resolvedProfile, alertType) {
    const prefs = resolvedProfile?.notificationPrefs || {};
    const pref  = prefs[alertType] ?? DEFAULT_PREFS[alertType] ?? { enabled: false };
    return pref.enabled === true;
}

/**
 * Returns true if the user has SMS enabled globally AND for pipeline alerts.
 * Reads from profile.smsNotifications (stored on user.profile in the DB).
 *
 * Expected shape:
 *   profile.smsNotifications = {
 *     enabled: true,
 *     pipelineAlerts: true,
 *     taskReminders: true,
 *     digest: true,
 *   }
 */
function wantsSms(resolvedProfile) {
    const smsPrefs = resolvedProfile?.smsNotifications || {};
    return smsPrefs.enabled === true && smsPrefs.pipelineAlerts === true;
}

// A text, bounded (state §0.348) — never throws, says how it ended: 'sent'; 'unknown' when it may have gone (no answer
// within SMS_TIMEOUT_MS, a 5xx, a dropped connection); else 'failed' (an invalid number, the service not set up, a 4xx), logged.
async function trySendSms(to, body, label) {
    try {
        const phone = normalizePhone(to);
        if (!phone) { console.warn(`pipeline-alerts SMS: invalid phone for ${label}`); return 'failed'; }
        await sendSms({ to: phone, body, signal: AbortSignal.timeout(SMS_TIMEOUT_MS) });
        console.log(`SMS sent → ${phone} (${label})`);
        return 'sent';
    } catch (err) {
        // How it ended, by the one reader (sendOutcome.js): refused (a 4xx, or no service here) — known not sent; any other
        // throw — no answer in time, a 5xx, a dropped connection — may have gone (the review of §0.348).
        const unknown = outcomeOfSend(err) === 'unknown';
        console.error(`pipeline-alerts SMS ${unknown ? 'may have gone' : 'not sent'} (${label}):`, err.message);
        return unknown ? 'unknown' : 'failed';
    }
}

// ── Timezone helper (mirrors digest.mjs) ─────────────────────────────────────
/**
 * Convert a user's local hour to UTC for cron comparison.
 * Uses Intl.DateTimeFormat to compute the UTC-local offset at the run's own
 * instant (state §0.348: the tick's, so its hour and its daylight-saving offset
 * are one instant's), then applies it to the desired local hour.
 */
function localHourToUtc(localHour, timezone, now = new Date()) {
    try {
        const localFormatter = new Intl.DateTimeFormat('en-US', {
            timeZone: timezone,
            hour: 'numeric',
            hour12: false,
        });
        const rawLocal = parseInt(localFormatter.format(now), 10);
        const currentLocalHour = rawLocal === 24 ? 0 : rawLocal;
        const currentUtcHour = now.getUTCHours();

        // UTC offset = how many hours ahead UTC is relative to local time
        const utcOffsetHours = ((currentUtcHour - currentLocalHour) + 24) % 24;
        const targetUtcHour = (localHour + utcOffsetHours) % 24;

        console.log(`pipeline-alerts: timezone=${timezone} localHour=${localHour} offset=${utcOffsetHours} → targetUTC=${targetUtcHour}`);
        return targetUtcHour;
    } catch (err) {
        console.warn(`pipeline-alerts: unrecognized timezone "${timezone}", treating as UTC. Error: ${err.message}`);
        return localHour;
    }
}

// ── Date helpers ──────────────────────────────────────────────────────────────
// `today` is the run's instant (state §0.159) — a module-level `new Date()` until
// then, frozen at the first run of a warm container.
function daysSince(dateStr, today) {
    if (!dateStr) return null;
    return Math.floor((today - new Date(dateStr + 'T12:00:00')) / 86400000);
}

function daysBetween(a, b) {
    return Math.floor((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
}

// Build avg days per stage from Closed Won stageHistory
function buildAvgDaysInStage(allOpps) {
    const map = {};
    allOpps
        .filter(o => o.stage === 'Closed Won' && Array.isArray(o.stageHistory) && o.stageHistory.length > 0)
        .forEach(o => {
            o.stageHistory.forEach((h, i) => {
                const from = i === 0 ? o.createdDate : o.stageHistory[i - 1]?.date;
                if (!from || !h.date) return;
                const stageName = h.prevStage || h.stage;
                if (!map[stageName]) map[stageName] = [];
                map[stageName].push(daysBetween(from, h.date));
            });
        });
    const result = {};
    Object.entries(map).forEach(([s, arr]) => {
        result[s] = Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
    });
    return result;
}

// Check if this deal+signal was already alerted recently
async function wasRecentlyAlerted(orgId, repName, opportunityId, actionType) {
    // The ledger's own clock: logAlert stamps dismissedAt at the write.
    const since = new Date(Date.now() - DEDUP_DAYS * 86400000);
    try {
        const rows = await db.select({ id: recommendationLog.id })
            .from(recommendationLog)
            .where(and(
                eq(recommendationLog.orgId, orgId),
                eq(recommendationLog.repName, repName),
                eq(recommendationLog.opportunityId, opportunityId),
                eq(recommendationLog.actionType, actionType),
                gte(recommendationLog.dismissedAt, since),
            ))
            .limit(1);
        return rows.length > 0;
    } catch {
        return false; // not known to have gone: it goes again (Jeff, 23 Nov: "Send alert again") — its rules with it
    }
}

// Log the alert so resolution tracking works automatically
// A write that fails is counted on the run (state §0.348): with four passes an hour, an alert whose row was not written
// may be sent again at the next one — the run says so, a 500.
async function logAlert(orgId, repName, actionType, opp, signal, run = null) {
    try {
        await db.insert(recommendationLog).values({
            id:            `pal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            orgId,
            repName,
            actionType,
            opportunityId: opp.id,
            dealName:      opp.opportunityName || opp.account || 'Unnamed deal',
            arrAtRisk:     opp.arr ?? null,
            stage:         opp.stage,
            signal,
            outcome:       'pending',
            dismissedAt:   new Date(),
        });
    } catch (err) {
        console.error('pipeline-alerts: logAlert failed:', err.message);
        if (run) run.unrecorded++;
    }
}

// ── The plan: what each org has to say this hour (state §0.348) ──────────────
// Every alert is planned before any send, from rows already read, and priced by what it will do (alertShare.js
// itemCostMs): whether the rep is mailed or texted, whether a manager's copy goes, the org's own rules on its event.
// The send reads the same flags, so what is priced is what is done.
export const ALERT_EVENTS = Object.freeze(['opportunity.silent', 'opportunity.stuck', 'opportunity.close_lapsed', 'opportunity.momentum', 'opportunity.score_drop', 'task.overdue']);
const SIGNAL_EVENT = Object.freeze({ stale: 'opportunity.silent', stuck: 'opportunity.stuck', lapsed: 'opportunity.close_lapsed', velocity: 'opportunity.momentum', scoreDrop: 'opportunity.score_drop' });
const SIGNAL_PREF = Object.freeze({ stale: 'dealSilent', stuck: 'dealStuck', lapsed: 'closeLapsed', velocity: 'dealMomentum', scoreDrop: 'scoreDropAlert' });
const TEXTED = new Set(['stale', 'stuck', 'lapsed']);   // the signals that text the rep, and the manager with their copy

// The run's hour and day, from its one instant (state §0.159): read once, handed to every plan.
export function hourOf(now) {
    const today    = now;
    const todayStr = today.toISOString().split('T')[0];
    return { now, nowHour: now.getUTCHours(), today, todayStr };
}

// One org's rules on the job's events, as read in its turn (state §0.348), each event's priced as the engine runs them
// (alertShare.js rulesMs) — the plan that orders the orgs prices none.
const rulesOfOrg = (rows) => {
    const by = new Map();
    for (const r of rows || []) { if (!by.has(r.triggerEvent)) by.set(r.triggerEvent, []); by.get(r.triggerEvent).push(r); }
    return (event) => rulesMs(by.get(event) || []);
};

/**
 * One org's deal alerts at this hour, perishable first (Jeff, 9 Dec: "Perishable first"): a deal of an active owner of
 * the org, at the owner's alert hour, each signal its conditions hold — a momentum alert a candidate, its org's last two
 * open stages asked when its turn comes (state §0.303). A throw (an alert time that cannot be read) is the org's alone.
 */
export function planDeals(orgId, { opps, roster, avgDays, actsByDeal, rulesOf }, { now, nowHour, today, todayStr }) {
    const items = [];
    for (const opp of opps) {
        if (opp.orgId !== orgId) continue;
        // An open deal with an OWNER (state §0.306): by the Sales Rep name, an owned deal carrying none was never alerted.
        if (opp.stage === 'Closed Won' || opp.stage === 'Closed Lost' || !opp.ownerId) continue;
        // The deal's rep is its OWNER, by app user id, on its own org's roster —
        // never the display name, which another member of this org or another
        // can share. An unassigned deal has no rep to alert.
        const repUser = ownerOf(opp, roster);
        if (!repUser?.active) continue;   // an active member — the address is asked of their own email alone (state §0.306)
        // Cross-tenant safety: the rep is THIS org's member (ownerOf refuses any
        // other; kept as the last line, and it fails closed).
        if (repUser.orgId !== orgId) continue;
        // The rep by their name now (state §0.306) — the greeting, the ledger and its weekly dedup; never the name the deal
        // carries, which a rename leaves behind.
        const repName = repUser.name || '';

        // AppHeader.saveProfile saves these fields flat on the user row (top-level),
        // not nested inside user.profile. Read top-level first, fall back to
        // user.profile for any older records that may have nested values.
        const profile           = repUser.profile || {};
        const userTz            = repUser.timezone          || profile.timezone          || 'UTC';
        const alertTimeStr      = repUser.alertTime          || repUser.digestTime        || profile.alertTime || profile.digestTime || '08:00';
        const smsNotifications  = repUser.smsNotifications  || profile.smsNotifications  || {};
        const notificationPrefs = repUser.notificationPrefs || profile.notificationPrefs || {};
        const mobile            = repUser.mobile            || profile.mobile            || null;
        const phone             = repUser.phone             || profile.phone             || null;

        // Normalized profile for wantsAlert/wantsSms helpers
        const resolvedProfile = {
            ...profile,
            timezone: userTz,
            smsNotifications,
            notificationPrefs,
            mobile,
            phone,
        };
        const [alertHour]  = String(alertTimeStr).split(':').map(Number);
        const targetUtcHour = localHourToUtc(alertHour, userTz, now);
        if (targetUtcHour !== nowHour) continue;

        const arr      = parseFloat(opp.arr) || 0;
        const name     = opp.opportunityName || opp.account || 'Unnamed deal';
        // A Manager of THIS org (by managedReps, then the rep's team), active, with an address.
        const manager  = managerOf(repUser, roster);
        const smsPhone = mobile || phone || null;
        const mgProfile = manager?.profile || {};
        const mgPhone   = mgProfile.mobile || mgProfile.phone || null;

        // The deal's own org's activities: one org's row naming another org's
        // deal id never makes that deal look worked.
        const oppActs = actsByDeal.get(dealKey(orgId, opp.id)) || [];

        const lastActDate    = oppActs[0]?.date || opp.createdDate;
        const daysSilent     = daysSince(lastActDate, today);
        const daysInStage    = daysSince(opp.stageChangedDate || opp.createdDate, today);
        const avgForStage    = (avgDays || {})[opp.stage] || null;
        const stuckThreshold = avgForStage ? avgForStage * 2 : 21;
        const daysLapsed     = opp.forecastedCloseDate
            ? -daysBetween(todayStr, opp.forecastedCloseDate)
            : null;
        const createdDays    = daysSince(opp.createdDate, today);
        const stageCount     = (opp.stageHistory || []).length;
        const winScore       = opp.dealScore;

        // Who each alert reaches, decided once (state §0.348): the rep's own preference gates the rep's email and SMS only
        // (state §0.99); the log, the company's Slack post and the manager copy follow the signal itself. Who is mailed
        // (state §0.306): an address that is no placeholder (`reachable`), the owner's and the manager's each. A deal whose
        // owner has none is still logged, posted to Slack, handed to the rules and copied to the manager, and its texts
        // follow the owner's preferences — only the email to no one is not sent.
        const alertOf = (signal, managerCopy, extra) => {
            const wanted    = wantsAlert(resolvedProfile, SIGNAL_PREF[signal]);
            const managerOn = !!managerCopy && !!manager && wantsAlert(mgProfile, 'managerAlerts');
            return {
                kind: 'deal', signal, orgId, opp, repUser, repName, resolvedProfile, manager, arr, name, smsPhone, mgPhone,
                avgForStage, createdDays, stageCount, winScore,
                dedupe: { who: repName, id: opp.id, type: signal },
                mailsRep:     wanted && reachable(repUser),
                textsRep:     wanted && TEXTED.has(signal) && wantsSms(resolvedProfile) && !!smsPhone,
                mailsManager: managerOn && reachable(manager),
                textsManager: managerOn && TEXTED.has(signal) && wantsSms(mgProfile) && !!mgPhone,
                rulesMs:      rulesOf(SIGNAL_EVENT[signal]),
                ...extra,
            };
        };

        // ── Signal 1: Silent deal (14+ days no activity) — the manager copied for very stale (21+ days)
        if (daysSilent !== null && daysSilent >= 14) items.push(alertOf('stale', daysSilent >= 21, { daysSilent }));
        // ── Signal 2: Stuck in stage — the manager copied 3× over the average
        if (daysInStage !== null && daysInStage >= stuckThreshold && daysInStage >= 14) {
            const veryStuck = avgForStage ? daysInStage >= avgForStage * 3 : daysInStage >= 30;
            items.push(alertOf('stuck', veryStuck, { daysInStage }));
        }
        // ── Signal 3: Close date lapsed — always CC the manager
        if (daysLapsed !== null && daysLapsed > 0) items.push(alertOf('lapsed', true, { daysLapsed }));
        // ── Signal 4: High-velocity deal (positive) — a candidate: its org's late stages are asked in its turn
        if (createdDays !== null && createdDays <= 14 && stageCount >= 2) items.push(alertOf('velocity', false, {}));
        // ── Signal 5: the win chance fell into Critical (AI scoring batch 2C — Jeff, 17 Nov, Q1) ──────────────
        // A fall, not a level: the band moved from Healthy or At Risk to Critical within the day this rep's alert hour
        // covers (the server notes each move — src/utils/dealScore.js withBandChange). A deal already Critical gets no
        // mail for it; the stale, stuck and lapsed alerts say their own causes. Once a week per deal at most. The manager
        // copied below a quarter of the stage's usual (2C, Q1).
        if (fellToCritical(winScore, now.getTime() - 86400000)) items.push(alertOf('scoreDrop', managerCopied(winScore), {}));
    }
    return byRank(items);
}

/**
 * One org's overdue tasks at this hour (state §0.132): a TASK signal for the rules engine alone — no email, no SMS, no
 * Slack of its own: the rule is the switch. Only an org with an active task.overdue rule holds any (its tasks are read
 * only then). An open task past its due date whose assignee is an active member of THAT org, at the assignee's alert hour.
 */
export function planTasks(orgId, { tasks: orgTasks, roster, rulesOf }, { now, nowHour, todayStr }) {
    const items = [];
    for (const task of orgTasks) {
        if (task.orgId !== orgId) continue;
        if (task.completed || task.status === 'Completed') continue;
        if (!task.dueDate || task.dueDate >= todayStr) continue;
        // The assignee is the task's OWNER, by app user id, in the task's own org (§0.159).
        const assignee = ownerOf(task, roster);
        if (!assignee?.active) continue;   // an active member — the rules ask any address themselves (send_email: ownerToMail; state §0.307), one address alone (oneAddress; state §0.343)
        // Cross-tenant safety: the assignee must be THIS org's user.
        if (assignee.orgId !== task.orgId) continue;
        const aProfile      = assignee.profile || {};
        const aTz           = assignee.timezone || aProfile.timezone || 'UTC';
        const aAlertTimeStr = assignee.alertTime || assignee.digestTime || aProfile.alertTime || aProfile.digestTime || '08:00';
        const [aAlertHour]  = String(aAlertTimeStr).split(':').map(Number);
        if (localHourToUtc(aAlertHour, aTz, now) !== nowHour) continue;
        items.push({
            kind: 'task', orgId, task, assignee, daysOverdue: daysBetween(task.dueDate, todayStr),
            dedupe: { who: assignee.name, id: task.id, type: 'taskOverdue' },
            rulesMs: rulesOf('task.overdue'),
        });
    }
    return items;
}

/**
 * One org's renewal notices (state §0.110): a DISPATCH signal, not a deal one. Every customer whose maintenance agreement
 * is inside its plan's renewal window (or past it) goes to the org's active Admins and Managers by email — each at their
 * own alert hour, behind their 'agreementRenewal' preference — and once to the org's Slack under the company's switch,
 * at the first run after it enters the window, whatever the hour. Deduped through the same ledger as the deal signals,
 * keyed on the customer: one alert per customer per recipient per DEDUP_DAYS. Cross-tenant safety: the recipients are
 * THIS org's roster only.
 */
export function planRenewals(orgId, { customers, plans, users: orgUsers }, { now, nowHour, todayStr }) {
    const queue = buildRenewalQueue(
        customers.filter(c => c.orgId === orgId),
        plans.filter(p => p.orgId === orgId),
        todayStr);
    if (!queue.length) return [];
    const recipients = orgUsers.filter(u =>
        u.orgId === orgId && reachable(u) && (u.role === 'Admin' || u.role === 'Manager'));
    const items = [];
    for (const r of queue) {
        const cust = r.customer;
        const detail = {
            customerName:   cust.name,
            customerNumber: cust.customerNumber || null,
            planName:       r.plan?.name || cust.serviceAgreement || 'Maintenance agreement',
            expiry:         r.expiry,
            daysLeft:       r.daysLeft,
            expired:        r.state === 'expired',
        };
        const asOpp  = { id: cust.id, opportunityName: cust.name, arr: null, stage: null };
        const signal = `Agreement ${r.state} — ends ${r.expiry}`;
        for (const u of recipients) {
            const profile         = u.profile || {};
            const resolvedProfile = { ...profile, notificationPrefs: profile.notificationPrefs || {} };
            const alertTimeStr    = profile.alertTime || profile.digestTime || '08:00';
            const [alertHour]     = String(alertTimeStr).split(':').map(Number);
            if (localHourToUtc(alertHour, profile.timezone || 'UTC', now) !== nowHour) continue;
            items.push({ kind: 'renewal', orgId, u, cust, r, detail, asOpp, signal,
                mails: wantsAlert(resolvedProfile, 'agreementRenewal'),
                dedupe: { who: u.name, id: cust.id, type: 'renewal' } });
        }
        // The org's channel: once per customer per DEDUP_DAYS, at the
        // first run after it enters the window, whatever the hour.
        items.push({ kind: 'renewal-slack', orgId, cust, detail, asOpp, signal, dedupe: { who: '__org__', id: cust.id, type: 'renewal-slack' } });
    }
    return items;
}

// ── The sends: one item, its steps in their order, each bounded (state §0.348) ──
// A deal alert: the rep's email, the rep's text, the ledger row, the company's Slack post, the rules, the manager's copy.
// The rep's email goes before the ledger row: one not known to have gone (a throw, its 5 s bound) leaves no row, and the
// alert goes again at the next pass (every 15 minutes, while it is the rep's alert hour; Jeff, 23 Nov: "Send alert again";
// 9 Dec: "Tick every 15 min"). A text, and the manager's copy, go
// with the alert recorded: one that got no answer may have gone, is counted so, and is never sent again (Jeff, 9 Dec:
// "Say it, don't resend"). The rules spend only the org's share, less what follows them.
async function sendDealAlert(it, run) {
    const { orgId, opp, repUser, repName, manager, arr, name, smsPhone, mgPhone, avgForStage, createdDays, stageCount, winScore } = it;
    const mailRep = async (msg) => { if (!it.mailsRep) return; await sendEmail({ to: repUser.email, ...msg, signal: AbortSignal.timeout(MAIL_TIMEOUT_MS) }); run.emailsSent++; };
    const mailManager = async (msg) => {
        if (!it.mailsManager) return;
        try { await sendEmail({ to: manager.email, ...msg, signal: AbortSignal.timeout(MAIL_TIMEOUT_MS) }); run.emailsSent++; }
        catch (err) {
            const ended = outcomeOfSend(err);
            if (ended === 'unknown') run.mayNotHaveGone.managerEmails++;
            console.error(`pipeline-alerts: a manager's copy was not sent (${it.signal}, ${ended})`);
        }
    };
    const textRep = async (body, label) => { if (it.textsRep) await textTo(run, smsPhone, body, label); };
    const textManager = async (body, label) => { if (it.textsManager) await textTo(run, mgPhone, body, label); };

    switch (it.signal) {
        case 'stale': {
            const { daysSilent } = it;
            try {
                await mailRep(emailTemplates.dealSilent({ orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, daysSilent, opportunityId: opp.id }));
                await textRep(smsTemplates.dealSilent({ opportunityId: opp.id, orgId, dealName: name, daysSilent }), `dealSilent/${repName}`);
                await logAlert(orgId, repName, 'stale', opp, `No activity in ${daysSilent} days`, run);
                await sendSlackToOrg(orgId, slackTemplates.dealSilent({ opportunityId: opp.id, orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, daysSilent }), 'dealSilent');
                await dispatchAutomations(orgId, 'opportunity.silent', dealEventData(opp, { days_silent: daysSilent }), { deadline: run.orgEnd - followMs(it), clock: run.clock, rules: run.orgRules });
                console.log(`dealSilent → ${repUser.email} (${name}, ${daysSilent}d)`);
                await mailManager(emailTemplates.managerDealAlert({ orgId, managerName: manager?.name, repName, dealName: name, account: opp.account, arr, stage: opp.stage, alertType: 'silent', detail: `No activity in ${daysSilent} days`, opportunityId: opp.id }));
                await textManager(smsTemplates.managerDealAlert({ opportunityId: opp.id, orgId, repName, dealName: name, alertType: 'silent' }), `managerAlert-silent/${manager?.name}`);
            } catch (err) {
                console.error(`dealSilent error (${name}):`, err.message);
            }
            return;
        }
        case 'stuck': {
            const { daysInStage } = it;
            try {
                await mailRep(emailTemplates.dealStuck({ orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, daysInStage, avgDays: avgForStage, opportunityId: opp.id }));
                await textRep(smsTemplates.dealStuck({ opportunityId: opp.id, orgId, dealName: name, stage: opp.stage, daysInStage }), `dealStuck/${repName}`);
                await logAlert(orgId, repName, 'stuck', opp, `${daysInStage} days in ${opp.stage}${avgForStage ? ` (avg ${avgForStage}d)` : ''}`, run);
                await sendSlackToOrg(orgId, slackTemplates.dealStuck({ opportunityId: opp.id, orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, daysInStage, avgDays: avgForStage }), 'dealStuck');
                await dispatchAutomations(orgId, 'opportunity.stuck', dealEventData(opp, { days_in_stage: daysInStage, avg_days_in_stage: avgForStage }), { deadline: run.orgEnd - followMs(it), clock: run.clock, rules: run.orgRules });
                console.log(`dealStuck → ${repUser.email} (${name}, ${daysInStage}d)`);
                await mailManager(emailTemplates.managerDealAlert({ orgId, managerName: manager?.name, repName, dealName: name, account: opp.account, arr, stage: opp.stage, alertType: 'stuck', detail: `${daysInStage} days in ${opp.stage}${avgForStage ? ` (avg ${avgForStage}d)` : ''}`, opportunityId: opp.id }));
                await textManager(smsTemplates.managerDealAlert({ opportunityId: opp.id, orgId, repName, dealName: name, alertType: 'stuck' }), `managerAlert-stuck/${manager?.name}`);
            } catch (err) {
                console.error(`dealStuck error (${name}):`, err.message);
            }
            return;
        }
        case 'lapsed': {
            const { daysLapsed } = it;
            try {
                await mailRep(emailTemplates.closeDateLapsed({ orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, daysLapsed, originalCloseDate: opp.forecastedCloseDate, opportunityId: opp.id }));
                await textRep(smsTemplates.closeDateLapsed({ opportunityId: opp.id, orgId, dealName: name, daysLapsed }), `closeLapsed/${repName}`);
                await logAlert(orgId, repName, 'lapsed', opp, `Close date ${opp.forecastedCloseDate} passed ${daysLapsed} days ago`, run);
                await sendSlackToOrg(orgId, slackTemplates.closeDateLapsed({ opportunityId: opp.id, orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, daysLapsed, originalCloseDate: opp.forecastedCloseDate }), 'closeLapsed');
                await dispatchAutomations(orgId, 'opportunity.close_lapsed', dealEventData(opp, { days_lapsed: daysLapsed }), { deadline: run.orgEnd - followMs(it), clock: run.clock, rules: run.orgRules });
                console.log(`closeLapsed → ${repUser.email} (${name}, ${daysLapsed}d overdue)`);
                await mailManager(emailTemplates.managerDealAlert({ orgId, managerName: manager?.name, repName, dealName: name, account: opp.account, arr, stage: opp.stage, alertType: 'lapsed', detail: `Close date ${opp.forecastedCloseDate} passed ${daysLapsed} days ago`, opportunityId: opp.id }));
                await textManager(smsTemplates.managerDealAlert({ opportunityId: opp.id, orgId, repName, dealName: name, alertType: 'lapsed' }), `managerAlert-lapsed/${manager?.name}`);
            } catch (err) {
                console.error(`closeLapsed error (${name}):`, err.message);
            }
            return;
        }
        case 'velocity': {
            try {
                await mailRep(emailTemplates.dealMomentum({ orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, stageCount, daysSinceCreated: createdDays, opportunityId: opp.id }));
                await logAlert(orgId, repName, 'velocity', opp, `${stageCount} stages in ${createdDays} days`, run);
                await sendSlackToOrg(orgId, slackTemplates.dealMomentum({ opportunityId: opp.id, orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, stageCount, daysSinceCreated: createdDays }), 'dealMomentum');
                await dispatchAutomations(orgId, 'opportunity.momentum', dealEventData(opp, { stage_count: stageCount, days_since_created: createdDays }), { deadline: run.orgEnd - followMs(it), clock: run.clock, rules: run.orgRules });
                console.log(`dealMomentum → ${repUser.email} (${name})`);
            } catch (err) {
                console.error(`dealMomentum error (${name}):`, err.message);
            }
            return;
        }
        case 'scoreDrop': {
            try {
                const fall = fallWords(winScore, name, opp.stage);
                // The rep's preference gates the rep's email only (state §0.99): mailRep asks it (it.mailsRep).
                await mailRep({
                    subject: `⚠️ ${fall.subject}`,
                    html: `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"/><style>
                        body{margin:0;padding:0;background:#f4f6f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1a1a2e}
                        .wrapper{max-width:600px;margin:32px auto;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,.08)}
                        .header{background:#1a1a2e;padding:24px 32px}.header-title{color:#fff;font-size:16px;font-weight:600;margin:0}
                        .body{padding:32px}.body h2{font-size:20px;font-weight:700;margin:0 0 8px;color:#1a1a2e}
                        .body p{font-size:14px;line-height:1.6;color:#4a4a6a;margin:0 0 16px}
                        .score-box{background:#FCEBEB;border:1px solid #F7C1C1;border-radius:8px;padding:16px 20px;margin:16px 0;display:flex;align-items:center;gap:16px}
                        .score-num{font-size:36px;font-weight:800;color:#A32D2D;line-height:1}
                        .score-detail{flex:1}
                        .score-verdict{font-size:14px;font-weight:700;color:#A32D2D}
                        .score-headline{font-size:13px;color:#633806;margin-top:4px}
                        .btn{display:inline-block;background:#3b82f6;color:#fff;text-decoration:none;padding:12px 24px;border-radius:6px;font-size:14px;font-weight:600;margin-top:8px}
                        .footer{background:#f4f6f8;padding:16px 32px;border-top:1px solid #e5e7eb;font-size:11px;color:#8b92a9;text-align:center}
                        .footer a{color:#3b82f6;text-decoration:none}
                    </style></head><body><div class="wrapper">
                        <div class="header"><p class="header-title">Accelerep — Win chance alert</p></div>
                        <div class="body">
                            <h2>Win chance warning: ${escHtml(name)}</h2>
                            <p>Hi ${escHtml(repName)}, the win chance on your deal <strong>${escHtml(name)}</strong> (${escHtml(opp.account)}) fell to Critical — it was ${escHtml(winScore.previousStatus)}.</p>
                            <div class="score-box">
                                <div class="score-num">${escHtml(winScore.score)}%</div>
                                <div class="score-detail">
                                    <div class="score-verdict">${escHtml(fall.band)} (the stage's usual is ${escHtml(winScore.weight)}%)</div>
                                    <div class="score-headline">${escHtml(fall.why)}</div>
                                </div>
                            </div>
                            <p>Stage: ${escHtml(opp.stage)} · ARR: ${escHtml(Math.round(arr).toLocaleString())}</p>
                            <a class="btn" href="${escHtml(appLink(process.env.APP_URL || 'https://salespipelinetracker.com', { kind: 'deal', id: opp.id, org: orgId }))}">Review this deal →</a>
                        </div>
                        <div class="footer"><p>Win chance alert · <a href="${escHtml(appLink(process.env.APP_URL || 'https://salespipelinetracker.com', { kind: 'notifications', org: orgId }))}">Manage preferences</a></p></div>
                    </div></body></html>`,
                });
                await logAlert(orgId, repName, 'scoreDrop', opp, fall.log, run);
                await sendSlackToOrg(orgId, slackTemplates.scoreDrop({ opportunityId: opp.id, orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, score: winScore.score, verdict: fall.band }), 'scoreDropAlert');
                // The trigger's key stays (saved automations keep working); `score` is the win chance, `verdict` the band.
                await dispatchAutomations(orgId, 'opportunity.score_drop', dealEventData(opp, { score: winScore.score, verdict: 'Critical' }), { deadline: run.orgEnd - followMs(it), clock: run.clock, rules: run.orgRules });
                console.log(`scoreDropAlert → ${repUser.email} (${name}, win chance ${winScore.score}%)`);
                await mailManager(emailTemplates.managerDealAlert({ orgId, managerName: manager?.name, repName, dealName: name, account: opp.account, arr, stage: opp.stage, alertType: 'score-critical', detail: `Win chance ${winScore.score}% — ${fall.band} (the stage's usual is ${winScore.weight}%): ${fall.why}`, opportunityId: opp.id }));
            } catch (err) {
                console.error(`scoreDropAlert error (${name}):`, err.message);
            }
            return;
        }
        default:
            throw new Error(`pipeline-alerts: no send for a deal alert of signal ${String(it.signal).slice(0, 20)}`);
    }
}

// A text, bounded, counted by how it ended: sent, or one that got no answer — it may have gone (Jeff, 9 Dec: "Say it,
// don't resend"); a text known not sent is logged alone, as ever.
async function textTo(run, phone, body, label) {
    const ended = await trySendSms(phone, body, label);
    if (ended === 'sent') run.smsSent++;
    else if (ended === 'unknown') run.mayNotHaveGone.texts++;
}

// An overdue task: deduped through the same ledger the task reminders use, the task id in the opportunityId column under
// actionType 'taskOverdue'. The ledger row is written before the rules (state §0.311).
async function sendOverdue(it, run) {
    const { orgId, task, assignee, daysOverdue } = it;
    try {
        await logAlert(orgId, assignee.name, 'taskOverdue',
            { id: task.id, opportunityName: task.title || 'Task', arr: null, stage: 'task' },
            `Overdue ${daysOverdue} day${daysOverdue === 1 ? '' : 's'} (due ${task.dueDate})`, run);
        await dispatchAutomations(orgId, 'task.overdue', taskEventData(task, { days_overdue: daysOverdue }), { deadline: run.orgEnd, clock: run.clock, rules: run.orgRules });
        run.overdueFired++;
        console.log(`taskOverdue → rule (${task.title}, ${daysOverdue}d, ${assignee.name})`);
    } catch (err) {
        console.error(`taskOverdue error (${task.title}):`, err.message);
    }
}

// A renewal notice to a member: the email (behind their preference), then the ledger row. The next pass sends again only
// what its ledger row did not record (state §0.311; every 15 minutes since §0.348).
async function sendRenewal(it, run) {
    const { orgId, u, cust, r, detail, asOpp, signal } = it;
    try {
        if (it.mails) {
            await sendEmail({ to: u.email, ...emailTemplates.agreementRenewal({ orgId, recipientName: u.name, ...detail }), signal: AbortSignal.timeout(MAIL_TIMEOUT_MS) });
            run.emailsSent++; run.renewalsSent++;
            console.log(`agreementRenewal → ${u.email} (${cust.name}, ${r.state} ${r.expiry})`);
        }
        await logAlert(orgId, u.name, 'renewal', asOpp, signal, run);
    } catch (err) {
        console.error(`agreementRenewal error (${cust.name}):`, err.message);
    }
}

// The org's channel: the post, then — only once posted — its ledger row.
async function postRenewal(it, run) {
    const posted = await sendSlackToOrg(it.orgId, slackTemplates.agreementRenewal(it.detail), 'agreementRenewal');
    if (posted) await logAlert(it.orgId, '__org__', 'renewal-slack', it.asOpp, it.signal, run);
}

// ── One org's turn (state §0.348) ─────────────────────────────────────────────
// Its rows read again, by its own id, so a deal closed, moved or deleted, or a member deactivated, since the run's first
// read is not alerted; then its alerts in order — its deals (perishable first), its overdue tasks, its renewals. Each item
// passes two gates before anything of it is sent: room for its ledger read, then — the read saying not sent — room for its
// whole worst case. An item that does not fit ends the org's turn for this hour, the rest counted, never another org's.
async function alertOrg(orgId, run, snap) {
    const fits = (ms) => run.orgEnd - run.clock() >= ms;
    const plannedDeals = snap.dealIds.get(orgId) || [];
    const plannedTasks = snap.taskIds.get(orgId) || [];
    const refreshMs = DB_STEP_MS * (2 + (plannedDeals.length ? 2 : 0) + (plannedTasks.length ? 1 : 0));
    if (!fits(refreshMs)) return run.notStarted(orgId);

    const orgUsers = await db.select().from(users).where(eq(users.orgId, orgId));
    const orgOpps = plannedDeals.length
        ? await db.select().from(opportunities).where(and(eq(opportunities.orgId, orgId), inArray(opportunities.id, plannedDeals)))
        : [];
    const orgActs = plannedDeals.length
        ? await db.select().from(activities).where(and(eq(activities.orgId, orgId), inArray(activities.opportunityId, plannedDeals)))
        : [];
    const orgTasks = plannedTasks.length
        ? await db.select().from(tasks).where(and(eq(tasks.orgId, orgId), inArray(tasks.id, plannedTasks)))
        : [];
    // Its own active rules on the job's events, read in its turn to price each alert (state §0.348): a read the turn decides
    // on — one that fails ends this org's turn, said; never every org's run. Handed to each alert's rules (state
    // §0.421), which run on a fresh read and on these only when it fails: after the ledger row, a failed read lost them for good.
    const orgRules = run.orgRules = await db.select()
        .from(automations)
        .where(and(eq(automations.orgId, orgId), eq(automations.active, true), inArray(automations.triggerEvent, [...ALERT_EVENTS])));
    const rulesOf = rulesOfOrg(orgRules);
    const roster = rosterOf(orgId, orgUsers);

    const items = [];
    const section = (failed, plan) => { if (failed.has(orgId)) return; try { items.push(...plan()); } catch (err) { failed.add(orgId); console.error(`pipeline-alerts: a pass of ${orgId} failed —`, err.message); } };
    section(run.dealOrgsFailed, () => planDeals(orgId, { opps: orgOpps, roster, avgDays: snap.avgDaysByOrg.get(orgId), actsByDeal: activitiesByDeal(orgActs), rulesOf }, run.at));
    // The rule is the switch (state §0.132): an org whose task.overdue rule went off since the first read has no overdue tasks.
    if (orgRules.some(r => r.triggerEvent === 'task.overdue')) section(run.taskOrgsFailed, () => planTasks(orgId, { tasks: orgTasks, roster, rulesOf }, run.at));
    section(run.renewalOrgsFailed, () => planRenewals(orgId, { customers: snap.custsByOrg.get(orgId) || [], plans: snap.plansByOrg.get(orgId) || [], users: orgUsers }, run.at));

    for (let i = 0; i < items.length; i++) {
        const it = items[i];
        // A momentum candidate: its org's last two open stages (state §0.303), read once, in its turn. A read that fails is
        // never the app's list in its place: that org's momentum is not said, every other alert goes on.
        if (it.signal === 'velocity') {
            if (!run.lateByOrg.has(orgId)) {
                if (!fits(DB_STEP_MS)) return run.outOfTime(orgId, items.slice(i));
                try { run.lateByOrg.set(orgId, new Set(commitStagesOf({ funnelStages: await funnelInOrg(orgId) }))); }
                catch (err) { run.lateByOrg.set(orgId, null); run.unreadOrgs.add(orgId); console.error(`pipeline-alerts: the stages of ${orgId} could not be read:`, err.message); }
            }
            const late = run.lateByOrg.get(orgId);
            if (!late || late.has(it.opp.stage)) continue;
        }
        if (!fits(DB_STEP_MS)) return run.outOfTime(orgId, items.slice(i));
        // Already said this week: counted as skipped — the org's renewal post never was, as before.
        if (await wasRecentlyAlerted(orgId, it.dedupe.who, it.dedupe.id, it.dedupe.type)) { if (it.kind !== 'renewal-slack') run.skipped++; continue; }
        if (!fits(itemCostMs(it))) return run.outOfTime(orgId, items.slice(i));
        if (it.kind === 'deal') await sendDealAlert(it, run);
        else if (it.kind === 'task') await sendOverdue(it, run);
        else if (it.kind === 'renewal') await sendRenewal(it, run);
        else await postRenewal(it, run);
    }
}

// ── The run ───────────────────────────────────────────────────────────────────
// One run at an instant (state §0.159): the background run's is its signed tick (pipeline-alerts-background.mjs);
// tests/integration/scheduled-job-orgs.itest.mjs hands it one. The day arithmetic reads the same instant. Its time is
// `budgetMs` from `started` (BACKGROUND_BUDGET_MS from the tick); each org with something to say this hour gets its own
// share of what is left (alertShare.js alertShareOf), fewest items first, so one org's slow endpoints never cost another
// org its alerts (state §0.348; Jeff, 9 Dec: "Fix it, own batch"). `orgIds` narrows the run to those orgs (a test's).
export const runPipelineAlerts = async ({ now = new Date(), orgIds = null, clock = Date.now, started = clock(), budgetMs = BACKGROUND_BUDGET_MS } = {}) => {
    if (!Number.isFinite(started) || !Number.isFinite(budgetMs)) throw new Error('pipeline-alerts: the run has no deadline.');
    const runDeadline = started + budgetMs;
    console.log('pipeline-alerts: starting at', now.toISOString(), `(UTC hour ${now.getUTCHours()})`);

    try {
        const allUsers = await db.select().from(users);
        const allOpps  = await db.select().from(opportunities);
        const allActs  = await db.select().from(activities);

        // Every org's rows arrive together — a scheduled job is the one reader
        // across tenants — so every lookup below is keyed by org (state §0.159,
        // guide §18b52). Until then a rep was `userByName[name]` (the last row of
        // ANY org won), a manager came from every org's managedReps and team
        // names, and one stage average pooled every org's history.
        const rosters      = rostersByOrg(allUsers);                 // org → its people
        const avgDaysByOrg = perOrg(allOpps, buildAvgDaysInStage);   // org → its own stage averages
        const actsByDeal   = activitiesByDeal(allActs);              // org + deal → its activities, newest first
        const at           = hourOf(now);                            // the run's hour and day, once
        const unpriced     = () => rulesMs([]);                      // the plan that orders the orgs prices no rule

        // The overdue-task scan's reads (state §0.132): the rules, then the tasks, each once for every org — only an org
        // that has an active task.overdue rule is scanned, so an org with none writes nothing to the ledger. A read that
        // fails ends the scan for every org: said, the run a 500 (guide §18b138 rule 4; state §0.311).
        let overdueUnread = false, allTasks = [];
        try {
            const ruleRows = await db.select({ orgId: automations.orgId }).from(automations)
                .where(and(eq(automations.triggerEvent, 'task.overdue'), eq(automations.active, true)));
            const orgsWithRule = new Set(ruleRows.map(r => r.orgId));
            if (orgsWithRule.size > 0) allTasks = await db.select().from(tasks).where(inArray(tasks.orgId, [...orgsWithRule]));   // assigned only once read
        } catch (err) {
            overdueUnread = true;
            console.error('pipeline-alerts: task overdue scan failed:', err.message);
        }

        // The renewal scan's reads (state §0.110): every org's customers and plans. A read that fails ends the scan: said,
        // the run a 500 (state §0.311).
        let renewalsUnread = false, allCustomers = [], allPlans = [];
        try {
            const customersRead = await db.select().from(dispatchCustomers);
            const plansRead     = await db.select().from(dispatchServicePlans);
            [allCustomers, allPlans] = [customersRead, plansRead];   // both read, or neither: no renewal is judged on half
        } catch (err) {
            renewalsUnread = true;
            console.error('pipeline-alerts: agreement renewals failed:', err.message);
        }

        // The run's state: its counts, its words, the org now in its turn.
        const run = {
            now, at, clock, orgEnd: runDeadline,
            emailsSent: 0, smsSent: 0, overdueFired: 0, skipped: 0, renewalsSent: 0,
            mayNotHaveGone: { managerEmails: 0, texts: 0 }, unrecorded: 0,
            unreadOrgs: new Set(), lateByOrg: new Map(),
            dealOrgsFailed: new Set(), taskOrgsFailed: new Set(), renewalOrgsFailed: new Set(), turnOrgsFailed: new Set(),
            orgsOutOfTime: 0, orgsNotStarted: 0,
            notExamined: { deals: 0, tasks: 0, renewals: 0, perishable: 0 },
        };
        const tally = (items) => {
            for (const it of items) {
                if (it.kind === 'deal') { run.notExamined.deals++; if (PERISHABLE.includes(it.signal)) run.notExamined.perishable++; }
                else if (it.kind === 'task') run.notExamined.tasks++;
                else run.notExamined.renewals++;
            }
        };

        // The plan, from the run's first read: who has something to say this hour, each org planned on its own — a throw in
        // one org's plan settles that org's part alone (its deals, its overdue tasks or its renewals), every other org goes on.
        const within = (orgId) => !orgIds || orgIds.includes(orgId);
        const orgsOf = new Set([
            ...allOpps.map(o => o.orgId), ...allTasks.map(t => t.orgId), ...allCustomers.map(c => c.orgId),
        ].filter(o => o && within(o)));
        const oppsByOrg = byOrg(allOpps), tasksByOrg = byOrg(allTasks), custsByOrg = byOrg(allCustomers), plansByOrg = byOrg(allPlans);
        const planned = new Map(), dealIds = new Map(), taskIds = new Map();
        for (const orgId of orgsOf) {
            const roster = rosters.get(orgId);
            const items = [];
            const section = (failed, plan) => { try { items.push(...plan()); } catch (err) { failed.add(orgId); console.error(`pipeline-alerts: a pass of ${orgId} failed —`, err.message); } };
            section(run.dealOrgsFailed, () => planDeals(orgId, { opps: oppsByOrg.get(orgId) || [], roster, avgDays: avgDaysByOrg.get(orgId), actsByDeal, rulesOf: unpriced }, at));
            section(run.taskOrgsFailed, () => planTasks(orgId, { tasks: tasksByOrg.get(orgId) || [], roster, rulesOf: unpriced }, at));
            section(run.renewalOrgsFailed, () => planRenewals(orgId, { customers: custsByOrg.get(orgId) || [], plans: plansByOrg.get(orgId) || [], users: allUsers }, at));
            if (!items.length) continue;
            planned.set(orgId, items);
            dealIds.set(orgId, [...new Set(items.filter(i => i.kind === 'deal').map(i => i.opp.id))]);
            taskIds.set(orgId, items.filter(i => i.kind === 'task').map(i => i.task.id));
        }
        const snap = { dealIds, taskIds, avgDaysByOrg, custsByOrg, plansByOrg };
        run.notStarted = (orgId) => { run.orgsNotStarted++; tally(planned.get(orgId) || []); console.warn(`pipeline-alerts: ${orgId} was not started — no time left in this hour's run`); };
        run.outOfTime = (orgId, rest) => { run.orgsOutOfTime++; tally(rest); console.warn(`pipeline-alerts: ${orgId} ran out of its share — ${rest.length} item(s) not examined`); };

        // Each org's turn, fewest items first: its share of what is left (alertShareOf), never past the run's deadline.
        const order = orgOrder([...planned].map(([org, items]) => [org, items.length]));
        for (let i = 0; i < order.length; i++) {
            const orgId = order[i];
            const turnAt = clock();
            run.orgEnd = Math.min(turnAt + alertShareOf(runDeadline - turnAt, order.length - i), runDeadline);
            try {
                await alertOrg(orgId, run, snap);
            } catch (err) {
                // A read of the org's own rows that failed: its turn ends, said; every other org goes on.
                run.turnOrgsFailed.add(orgId);
                console.error(`pipeline-alerts: the turn of ${orgId} failed —`, err.message);
            }
        }

        const { emailsSent, smsSent, overdueFired, skipped, renewalsSent, mayNotHaveGone, notExamined } = run;
        const summary = `${emailsSent} emails sent (${renewalsSent} renewals), ${smsSent} SMS sent, ${overdueFired} overdue-task rules fired, ${skipped} skipped (dedup)`;
        console.log('pipeline-alerts: complete —', summary);
        if (mayNotHaveGone.managerEmails || mayNotHaveGone.texts) {
            console.warn(`pipeline-alerts: ${mayNotHaveGone.managerEmails} manager copy(ies) and ${mayNotHaveGone.texts} text(s) may have gone (no answer in time, or the service's own failure) — they are not sent again`);
        }
        // An org whose stages could not be read had no momentum said (state §0.303); a scan that could not
        // read, or an org whose pass failed, likewise (state §0.311); an org that ran out of its share (state §0.348):
        // the run says each, a 500 (Jeff, 9 Dec: "Failed (500)").
        const ranOut = run.orgsOutOfTime + run.orgsNotStarted;
        const unsaid = [
            run.unreadOrgs.size && `momentum not judged for ${run.unreadOrgs.size} org(s): their stages could not be read`,
            overdueUnread && 'the overdue-task scan could not read the rules or the tasks: no org\'s overdue rules ran',
            renewalsUnread && 'the renewal scan could not read the customers or the plans: no org\'s renewals were said',
            run.dealOrgsFailed.size && `deal alerts not judged for ${run.dealOrgsFailed.size} org(s): their pass failed`,
            run.taskOrgsFailed.size && `overdue tasks not judged for ${run.taskOrgsFailed.size} org(s): their pass failed`,
            run.renewalOrgsFailed.size && `renewals not said for ${run.renewalOrgsFailed.size} org(s): their pass failed`,
            run.turnOrgsFailed.size && `alerts not all said for ${run.turnOrgsFailed.size} org(s): their rows could not be read again in their turn`,
            ranOut && outOfTimeWords({ orgs: ranOut, ...notExamined }),
            run.unrecorded && `${run.unrecorded} alert(s) said but not recorded in the ledger: they may be said again at the next pass`,
        ].filter(Boolean);
        const body = { emailsSent, smsSent, overdueFired, skipped, orgs: order.length, orgsOutOfTime: run.orgsOutOfTime, orgsNotStarted: run.orgsNotStarted, notExamined, mayNotHaveGone, unrecorded: run.unrecorded };
        if (unsaid.length) return { statusCode: 500, body: JSON.stringify({ ...body, error: unsaid.join('; ') }) };
        return { statusCode: 200, body: JSON.stringify(body) };

    } catch (err) {
        console.error('pipeline-alerts: fatal error:', err.message);
        return { statusCode: 500, body: err.message };
    }
};

// The schedule's tick, every 15 minutes (state §0.348; Jeff, 9 Dec: "Background run", "Tick every 15 min"): signed for this job and handed to
// pipeline-alerts-background.mjs, which runs the hour under a lease, its time counted from the tick — as the backups
// (§0.341 D) and the scheduled exports (§0.342) run. The background's run is stamped on this job's heartbeat.
export const handler = async () => dispatchJob(ALERTS_JOB, { timeoutMs: DISPATCH_TIMEOUT_MS });
