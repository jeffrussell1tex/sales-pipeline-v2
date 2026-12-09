/**
 * pipeline-alerts.mjs — Proactive pipeline health alerts (email + SMS)
 *
 * Runs every hour via Netlify scheduled functions (same as digest.mjs).
 * Each user's alertTime preference (stored in profile.alertTime, defaults to
 * "08:00" in their local timezone) determines when they receive alerts.
 * If no alertTime is set, falls back to firing once daily at the user's
 * digestTime, or 08:00 local time.
 *
 * Netlify schedule config in netlify.toml:
 *   [functions."pipeline-alerts"]
 *   schedule = "0 * * * *"   ← changed from "0 8 * * *" to run hourly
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
import { withHeartbeat }                              from './_heartbeat.mjs';
// Who a row belongs to, found inside the row's own org (state §0.159).
import { rostersByOrg, ownerOf, managerOf, perOrg, activitiesByDeal, dealKey } from './_jobRoster.mjs';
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

// Fire-and-forget SMS — never throws, just logs. Always used alongside email.
async function trySendSms(to, body, label) {
    try {
        const phone = normalizePhone(to);
        if (!phone) { console.warn(`pipeline-alerts SMS: invalid phone for ${label}`); return; }
        await sendSms({ to: phone, body });
        console.log(`SMS sent → ${phone} (${label})`);
    } catch (err) {
        console.error(`pipeline-alerts SMS error (${label}):`, err.message);
    }
}

// ── Timezone helper (mirrors digest.mjs) ─────────────────────────────────────
/**
 * Convert a user's local hour to UTC for cron comparison.
 * Uses Intl.DateTimeFormat to compute the current UTC-local offset,
 * then applies it to the desired local hour.
 */
function localHourToUtc(localHour, timezone) {
    try {
        const now = new Date();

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
async function logAlert(orgId, repName, actionType, opp, signal) {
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
    }
}

// ── Main handler ──────────────────────────────────────────────────────────────
// One run at an instant (state §0.159): the schedule's is now (`run`, at the
// bottom); tests/integration/scheduled-job-orgs.itest.mjs hands it one. The day
// arithmetic reads the same instant.
export const runPipelineAlerts = async ({ now = new Date() } = {}) => {
    const nowHour  = now.getUTCHours();
    const today    = now;
    const todayStr = today.toISOString().split('T')[0];
    console.log('pipeline-alerts: starting at', now.toISOString(), `(UTC hour ${nowHour})`);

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

        // An open deal with an OWNER (state §0.306): by the Sales Rep name, an owned deal carrying none was never alerted.
        const activeOpps = allOpps.filter(o =>
            o.stage !== 'Closed Won' && o.stage !== 'Closed Lost' && o.ownerId
        );
        // Each org's last two open stages (state §0.303), read once, when a deal of it is first a momentum candidate. A read that
        // fails is never the app's list in its place: that org's momentum is not said, every other alert and org goes on, and the
        // run answers 500 counting the orgs (guide §18b138 rule 4). An org with no saved list has the app's.
        const lateByOrg = new Map(), unreadOrgs = new Set();
        const lateStagesOf = (org) => {
            if (!lateByOrg.has(org)) lateByOrg.set(org, funnelInOrg(org).then((list) => new Set(commitStagesOf({ funnelStages: list }))));
            return lateByOrg.get(org);
        };

        let emailsSent = 0;
        let smsSent    = 0;
        let skipped    = 0;

        for (const opp of activeOpps) {
            const orgId   = opp.orgId;
            // The deal's rep is its OWNER, by app user id, on its own org's roster —
            // never the display name, which another member of this org or another
            // can share. An unassigned deal has no rep to alert.
            const roster  = rosters.get(orgId);
            const repUser = ownerOf(opp, roster);
            if (!repUser?.active) continue;   // an active member — the address is asked of their own email alone (state §0.306)
            // Cross-tenant safety: the rep is THIS org's member (ownerOf refuses any
            // other; kept as the last line, and it fails closed).
            if (repUser.orgId !== orgId) continue;
            // The rep by their name now (state §0.306) — the greeting, the ledger and its weekly dedup; never the name the deal
            // carries, which a rename leaves behind.
            const repName = repUser.name || '';
            // Who is mailed (state §0.306): an address that is no placeholder (`reachable`), the owner's and the manager's
            // each. A deal whose owner has none is still logged, posted to Slack, handed to the rules and copied to the
            // manager, and its texts follow the owner's preferences — only the email to no one is not sent.
            const mailsRep = reachable(repUser);
            const mailRep = async (msg) => { if (!mailsRep) return; await sendEmail({ to: repUser.email, ...msg }); emailsSent++; };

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
            const targetUtcHour = localHourToUtc(alertHour, userTz);
            if (targetUtcHour !== nowHour) continue;

            const arr      = parseFloat(opp.arr) || 0;
            const name     = opp.opportunityName || opp.account || 'Unnamed deal';
            // A Manager of THIS org (by managedReps, then the rep's team), active, with an address.
            const manager  = managerOf(repUser, roster);
            const mailManager = async (msg) => { if (!reachable(manager)) return; await sendEmail({ to: manager.email, ...msg }); emailsSent++; };
            const smsPhone = mobile || phone || null;

            // The deal's own org's activities: one org's row naming another org's
            // deal id never makes that deal look worked.
            const oppActs = actsByDeal.get(dealKey(orgId, opp.id)) || [];

            const lastActDate    = oppActs[0]?.date || opp.createdDate;
            const daysSilent     = daysSince(lastActDate, today);
            const daysInStage    = daysSince(opp.stageChangedDate || opp.createdDate, today);
            const avgForStage    = (avgDaysByOrg.get(orgId) || {})[opp.stage] || null;
            const stuckThreshold = avgForStage ? avgForStage * 2 : 21;
            const daysLapsed     = opp.forecastedCloseDate
                ? -daysBetween(todayStr, opp.forecastedCloseDate)
                : null;
            const createdDays    = daysSince(opp.createdDate, today);
            const stageCount     = (opp.stageHistory || []).length;

            // ── Signal 1: Silent deal (14+ days no activity) ──────────────────
            if (daysSilent !== null && daysSilent >= 14) {
                const alerted = await wasRecentlyAlerted(orgId, repName, opp.id, 'stale');
                if (!alerted) {
                    try {
                        // The rep's own preference gates the rep's email and SMS only (state
                        // §0.99): the log, the company's Slack post and the manager copy
                        // follow the signal itself.
                        if (wantsAlert(resolvedProfile, 'dealSilent')) {
                            await mailRep(emailTemplates.dealSilent({ orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, daysSilent, opportunityId: opp.id }));
                            if (wantsSms(resolvedProfile) && smsPhone) {
                                await trySendSms(smsPhone, smsTemplates.dealSilent({ opportunityId: opp.id, orgId, dealName: name, daysSilent }), `dealSilent/${repName}`);
                                smsSent++;
                            }
                        }
                        await logAlert(orgId, repName, 'stale', opp, `No activity in ${daysSilent} days`);
                        await sendSlackToOrg(orgId, slackTemplates.dealSilent({ opportunityId: opp.id, orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, daysSilent }), 'dealSilent');
                        await dispatchAutomations(orgId, 'opportunity.silent', dealEventData(opp, { days_silent: daysSilent }));
                        console.log(`dealSilent → ${repUser.email} (${name}, ${daysSilent}d)`);

                        // Manager copy for very stale (21+ days)
                        if (daysSilent >= 21 && manager && wantsAlert(manager.profile || {}, 'managerAlerts')) {
                            await mailManager(emailTemplates.managerDealAlert({ orgId, managerName: manager.name, repName, dealName: name, account: opp.account, arr, stage: opp.stage, alertType: 'silent', detail: `No activity in ${daysSilent} days`, opportunityId: opp.id }));
                            if (wantsSms(manager.profile || {})) {
                                const mgPhone = (manager.profile || {}).mobile || (manager.profile || {}).phone;
                                if (mgPhone) {
                                    await trySendSms(mgPhone, smsTemplates.managerDealAlert({ opportunityId: opp.id, orgId, repName, dealName: name, alertType: 'silent' }), `managerAlert-silent/${manager.name}`);
                                    smsSent++;
                                }
                            }
                        }
                    } catch (err) {
                        console.error(`dealSilent error (${name}):`, err.message);
                    }
                } else { skipped++; }
            }

            // ── Signal 2: Stuck in stage ──────────────────────────────────────
            if (daysInStage !== null && daysInStage >= stuckThreshold && daysInStage >= 14) {
                const alerted = await wasRecentlyAlerted(orgId, repName, opp.id, 'stuck');
                if (!alerted) {
                    try {
                        if (wantsAlert(resolvedProfile, 'dealStuck')) {
                            await mailRep(emailTemplates.dealStuck({ orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, daysInStage, avgDays: avgForStage, opportunityId: opp.id }));
                            if (wantsSms(resolvedProfile) && smsPhone) {
                                await trySendSms(smsPhone, smsTemplates.dealStuck({ opportunityId: opp.id, orgId, dealName: name, stage: opp.stage, daysInStage }), `dealStuck/${repName}`);
                                smsSent++;
                            }
                        }
                        await logAlert(orgId, repName, 'stuck', opp, `${daysInStage} days in ${opp.stage}${avgForStage ? ` (avg ${avgForStage}d)` : ''}`);
                        await sendSlackToOrg(orgId, slackTemplates.dealStuck({ opportunityId: opp.id, orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, daysInStage, avgDays: avgForStage }), 'dealStuck');
                        await dispatchAutomations(orgId, 'opportunity.stuck', dealEventData(opp, { days_in_stage: daysInStage, avg_days_in_stage: avgForStage }));
                        console.log(`dealStuck → ${repUser.email} (${name}, ${daysInStage}d)`);

                        // Manager copy if 3× over average
                        const veryStuck = avgForStage ? daysInStage >= avgForStage * 3 : daysInStage >= 30;
                        if (veryStuck && manager && wantsAlert(manager.profile || {}, 'managerAlerts')) {
                            await mailManager(emailTemplates.managerDealAlert({ orgId, managerName: manager.name, repName, dealName: name, account: opp.account, arr, stage: opp.stage, alertType: 'stuck', detail: `${daysInStage} days in ${opp.stage}${avgForStage ? ` (avg ${avgForStage}d)` : ''}`, opportunityId: opp.id }));
                            if (wantsSms(manager.profile || {})) {
                                const mgPhone = (manager.profile || {}).mobile || (manager.profile || {}).phone;
                                if (mgPhone) {
                                    await trySendSms(mgPhone, smsTemplates.managerDealAlert({ opportunityId: opp.id, orgId, repName, dealName: name, alertType: 'stuck' }), `managerAlert-stuck/${manager.name}`);
                                    smsSent++;
                                }
                            }
                        }
                    } catch (err) {
                        console.error(`dealStuck error (${name}):`, err.message);
                    }
                } else { skipped++; }
            }

            // ── Signal 3: Close date lapsed ───────────────────────────────────
            if (daysLapsed !== null && daysLapsed > 0) {
                const alerted = await wasRecentlyAlerted(orgId, repName, opp.id, 'lapsed');
                if (!alerted) {
                    try {
                        if (wantsAlert(resolvedProfile, 'closeLapsed')) {
                            await mailRep(emailTemplates.closeDateLapsed({ orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, daysLapsed, originalCloseDate: opp.forecastedCloseDate, opportunityId: opp.id }));
                            if (wantsSms(resolvedProfile) && smsPhone) {
                                await trySendSms(smsPhone, smsTemplates.closeDateLapsed({ opportunityId: opp.id, orgId, dealName: name, daysLapsed }), `closeLapsed/${repName}`);
                                smsSent++;
                            }
                        }
                        await logAlert(orgId, repName, 'lapsed', opp, `Close date ${opp.forecastedCloseDate} passed ${daysLapsed} days ago`);
                        await sendSlackToOrg(orgId, slackTemplates.closeDateLapsed({ opportunityId: opp.id, orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, daysLapsed, originalCloseDate: opp.forecastedCloseDate }), 'closeLapsed');
                        await dispatchAutomations(orgId, 'opportunity.close_lapsed', dealEventData(opp, { days_lapsed: daysLapsed }));
                        console.log(`closeLapsed → ${repUser.email} (${name}, ${daysLapsed}d overdue)`);

                        // Always CC manager on lapsed close date
                        if (manager && wantsAlert(manager.profile || {}, 'managerAlerts')) {
                            await mailManager(emailTemplates.managerDealAlert({ orgId, managerName: manager.name, repName, dealName: name, account: opp.account, arr, stage: opp.stage, alertType: 'lapsed', detail: `Close date ${opp.forecastedCloseDate} passed ${daysLapsed} days ago`, opportunityId: opp.id }));
                            if (wantsSms(manager.profile || {})) {
                                const mgPhone = (manager.profile || {}).mobile || (manager.profile || {}).phone;
                                if (mgPhone) {
                                    await trySendSms(mgPhone, smsTemplates.managerDealAlert({ opportunityId: opp.id, orgId, repName, dealName: name, alertType: 'lapsed' }), `managerAlert-lapsed/${manager.name}`);
                                    smsSent++;
                                }
                            }
                        }
                    } catch (err) {
                        console.error(`closeLapsed error (${name}):`, err.message);
                    }
                } else { skipped++; }
            }

            // ── Signal 4: High-velocity deal (positive) ───────────────────────
            let late = null;
            if (createdDays !== null && createdDays <= 14 && stageCount >= 2) {
                try { late = await lateStagesOf(orgId); }
                catch (err) { unreadOrgs.add(orgId); console.error(`pipeline-alerts: the stages of ${orgId} could not be read:`, err.message); }
            }
            if (
                late && !late.has(opp.stage)
            ) {
                const alerted = await wasRecentlyAlerted(orgId, repName, opp.id, 'velocity');
                if (!alerted) {
                    try {
                        if (wantsAlert(resolvedProfile, 'dealMomentum')) {
                            await mailRep(emailTemplates.dealMomentum({ orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, stageCount, daysSinceCreated: createdDays, opportunityId: opp.id }));
                        }
                        await logAlert(orgId, repName, 'velocity', opp, `${stageCount} stages in ${createdDays} days`);
                        await sendSlackToOrg(orgId, slackTemplates.dealMomentum({ opportunityId: opp.id, orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, stageCount, daysSinceCreated: createdDays }), 'dealMomentum');
                        await dispatchAutomations(orgId, 'opportunity.momentum', dealEventData(opp, { stage_count: stageCount, days_since_created: createdDays }));
                        console.log(`dealMomentum → ${repUser.email} (${name})`);
                    } catch (err) {
                        console.error(`dealMomentum error (${name}):`, err.message);
                    }
                } else { skipped++; }
            }

            // ── Signal 5: the win chance fell into Critical (AI scoring batch 2C — Jeff, 17 Nov, Q1) ──────────────
            // A fall, not a level: the band moved from Healthy or At Risk to Critical within the day this rep's alert hour
            // covers (the server notes each move — src/utils/dealScore.js withBandChange). A deal already Critical gets no
            // mail for it; the stale, stuck and lapsed alerts say their own causes. Once a week per deal at most.
            const winScore = opp.dealScore;
            if (fellToCritical(winScore, now.getTime() - 86400000)) {
                const alerted = await wasRecentlyAlerted(orgId, repName, opp.id, 'scoreDrop');
                if (!alerted) {
                    try {
                        const fall = fallWords(winScore, name, opp.stage);
                        // The rep's preference gates the rep's email only (state §0.99); the block closes before logAlert.
                        if (wantsAlert(resolvedProfile, 'scoreDropAlert')) {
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
                        }
                        await logAlert(orgId, repName, 'scoreDrop', opp, fall.log);
                        await sendSlackToOrg(orgId, slackTemplates.scoreDrop({ opportunityId: opp.id, orgId, repName, dealName: name, account: opp.account, arr, stage: opp.stage, score: winScore.score, verdict: fall.band }), 'scoreDropAlert');
                        // The trigger's key stays (saved automations keep working); `score` is the win chance, `verdict` the band.
                        await dispatchAutomations(orgId, 'opportunity.score_drop', dealEventData(opp, { score: winScore.score, verdict: 'Critical' }));
                        console.log(`scoreDropAlert → ${repUser.email} (${name}, win chance ${winScore.score}%)`);

                        // The manager copied below a quarter of the stage's usual (2C, Q1).
                        if (managerCopied(winScore) && manager && wantsAlert(manager.profile || {}, 'managerAlerts')) {
                            await mailManager(emailTemplates.managerDealAlert({ orgId, managerName: manager.name, repName, dealName: name, account: opp.account, arr, stage: opp.stage, alertType: 'score-critical', detail: `Win chance ${winScore.score}% — ${fall.band} (the stage's usual is ${winScore.weight}%): ${fall.why}`, opportunityId: opp.id }));
                        }
                    } catch (err) {
                        console.error(`scoreDropAlert error (${name}):`, err.message);
                    }
                } else { skipped++; }
            }

        } // end for loop

        // ── Signal 7: Task overdue (state §0.132) ─────────────────────────────
        // A TASK signal for the rules engine alone — no email, no SMS, no Slack
        // of its own: the rule is the switch (the §0.127 shape). Only an org
        // that has an active task.overdue rule is scanned, so an org with none
        // writes nothing to the ledger. For each open task past its due date
        // whose assignee is an active user of THAT org, once per task per
        // DEDUP_DAYS at the assignee's alert hour — deduped through the same
        // ledger the task reminders use, the task id in the opportunityId
        // column under actionType 'taskOverdue'. Its reads — the rules, then the tasks, each once for every
        // org — that fail end the scan for every org: said, the run a 500 (guide §18b138 rule 4; state §0.311).
        // Netlify retries a 500 (state §0.101): the ledger row is written before the rules, so a retry fires no
        // task's rules twice — save one whose row failed to write (OPEN_ITEMS §4.5, left by §0.311), or whose
        // ledger read fails on the retry: not known to have gone, it goes again (guide §18b138 rule 6).
        let overdueFired = 0, overdueUnread = false;
        try {
            const ruleRows = await db.select({ orgId: automations.orgId }).from(automations)
                .where(and(eq(automations.triggerEvent, 'task.overdue'), eq(automations.active, true)));
            const orgsWithRule = new Set(ruleRows.map(r => r.orgId));
            if (orgsWithRule.size > 0) {
                const allTasks = await db.select().from(tasks).where(inArray(tasks.orgId, [...orgsWithRule]));
                for (const task of allTasks) {
                    if (!orgsWithRule.has(task.orgId)) continue;
                    if (task.completed || task.status === 'Completed') continue;
                    if (!task.dueDate || task.dueDate >= todayStr) continue;
                    // The assignee is the task's OWNER, by app user id, in the task's own org (§0.159).
                    const assignee = ownerOf(task, rosters.get(task.orgId));
                    if (!assignee?.active) continue;   // an active member — the rules ask any address themselves (send_email: ownerToMail; state §0.307), one address alone (oneAddress; state §0.343)
                    // Cross-tenant safety: the assignee must be THIS org's user.
                    if (assignee.orgId !== task.orgId) continue;
                    const aProfile      = assignee.profile || {};
                    const aTz           = assignee.timezone || aProfile.timezone || 'UTC';
                    const aAlertTimeStr = assignee.alertTime || assignee.digestTime || aProfile.alertTime || aProfile.digestTime || '08:00';
                    const [aAlertHour]  = String(aAlertTimeStr).split(':').map(Number);
                    if (localHourToUtc(aAlertHour, aTz) !== nowHour) continue;
                    if (await wasRecentlyAlerted(task.orgId, assignee.name, task.id, 'taskOverdue')) { skipped++; continue; }
                    const daysOverdue = daysBetween(task.dueDate, todayStr);
                    try {
                        await logAlert(task.orgId, assignee.name, 'taskOverdue',
                            { id: task.id, opportunityName: task.title || 'Task', arr: null, stage: 'task' },
                            `Overdue ${daysOverdue} day${daysOverdue === 1 ? '' : 's'} (due ${task.dueDate})`);
                        await dispatchAutomations(task.orgId, 'task.overdue', taskEventData(task, { days_overdue: daysOverdue }));
                        overdueFired++;
                        console.log(`taskOverdue → rule (${task.title}, ${daysOverdue}d, ${assignee.name})`);
                    } catch (err) {
                        console.error(`taskOverdue error (${task.title}):`, err.message);
                    }
                }
            }
        } catch (err) {
            overdueUnread = true;
            console.error('pipeline-alerts: task overdue scan failed:', err.message);
        }

        // ── Signal 6: Agreement renewal (state §0.110) ────────────────────────
        // A DISPATCH signal, not a deal one. Per org, every customer whose
        // maintenance agreement is inside its plan's renewal window (or past it)
        // goes to that org's active Admins and Managers by email — each at their
        // own alert hour, behind their 'agreementRenewal' preference — and once
        // to the org's Slack under the company's switch. Deduped through the same
        // ledger as the deal signals, keyed on the customer: one alert per
        // customer per recipient per DEDUP_DAYS, so an unrenewed agreement nudges
        // weekly rather than hourly. Each org on its own: one whose pass fails is
        // counted and left, the orgs after it said; a read of every org's
        // customers or plans that fails ends the scan — either is said, the run a
        // 500 (guide §18b138 rule 4; state §0.311). A retry sends again only what
        // its ledger row did not record (the email and the post go before it), or
        // what its ledger read on the retry cannot find (rule 6).
        let renewalsSent = 0, renewalOrgsFailed = 0, renewalsUnread = false;
        try {
            const allCustomers = await db.select().from(dispatchCustomers);
            const allPlans     = await db.select().from(dispatchServicePlans);
            for (const orgId of [...new Set(allCustomers.map(c => c.orgId))]) {
                try {
                    const queue = buildRenewalQueue(
                        allCustomers.filter(c => c.orgId === orgId),
                        allPlans.filter(p => p.orgId === orgId),
                        todayStr);
                    if (!queue.length) continue;
                    // Cross-tenant safety: recipients are THIS org's roster only.
                    const recipients = allUsers.filter(u =>
                        u.orgId === orgId && reachable(u) && (u.role === 'Admin' || u.role === 'Manager'));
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
                            if (localHourToUtc(alertHour, profile.timezone || 'UTC') !== nowHour) continue;
                            if (await wasRecentlyAlerted(orgId, u.name, cust.id, 'renewal')) { skipped++; continue; }
                            try {
                                if (wantsAlert(resolvedProfile, 'agreementRenewal')) {
                                    await sendEmail({ to: u.email, ...emailTemplates.agreementRenewal({ orgId, recipientName: u.name, ...detail }) });
                                    emailsSent++; renewalsSent++;
                                    console.log(`agreementRenewal → ${u.email} (${cust.name}, ${r.state} ${r.expiry})`);
                                }
                                await logAlert(orgId, u.name, 'renewal', asOpp, signal);
                            } catch (err) {
                                console.error(`agreementRenewal error (${cust.name}):`, err.message);
                            }
                        }
                        // The org's channel: once per customer per DEDUP_DAYS, at the
                        // first run after it enters the window, whatever the hour.
                        if (!(await wasRecentlyAlerted(orgId, '__org__', cust.id, 'renewal-slack'))) {
                            const posted = await sendSlackToOrg(orgId, slackTemplates.agreementRenewal(detail), 'agreementRenewal');
                            if (posted) await logAlert(orgId, '__org__', 'renewal-slack', asOpp, signal);
                        }
                    }
                } catch (err) {
                    renewalOrgsFailed++;
                    console.error(`pipeline-alerts: the renewals of ${orgId} failed —`, err.message);
                }
            }
        } catch (err) {
            renewalsUnread = true;
            console.error('pipeline-alerts: agreement renewals failed:', err.message);
        }

        const summary = `${emailsSent} emails sent (${renewalsSent} renewals), ${smsSent} SMS sent, ${overdueFired} overdue-task rules fired, ${skipped} skipped (dedup)`;
        console.log('pipeline-alerts: complete —', summary);
        // An org whose stages could not be read had no momentum said (state §0.303); a scan that could not
        // read, or an org whose renewals failed, likewise (state §0.311): the run says each, a 500.
        const unsaid = [
            unreadOrgs.size && `momentum not judged for ${unreadOrgs.size} org(s): their stages could not be read`,
            overdueUnread && 'the overdue-task scan could not read the rules or the tasks: no org\'s overdue rules ran',
            renewalsUnread && 'the renewal scan could not read the customers or the plans: no org\'s renewals were said',
            renewalOrgsFailed && `renewals not said for ${renewalOrgsFailed} org(s): their pass failed`,
        ].filter(Boolean);
        if (unsaid.length) return { statusCode: 500, body: JSON.stringify({ emailsSent, smsSent, overdueFired, skipped, error: unsaid.join('; ') }) };
        return { statusCode: 200, body: JSON.stringify({ emailsSent, smsSent, overdueFired, skipped }) };

    } catch (err) {
        console.error('pipeline-alerts: fatal error:', err.message);
        return { statusCode: 500, body: err.message };
    }
};

// The schedule's run, wrapped in a heartbeat stamp (state §0.98), so a run that
// throws or answers 500 is on record.
const run = async () => {
    return runPipelineAlerts();
};

export const handler = withHeartbeat('pipeline-alerts', run);
