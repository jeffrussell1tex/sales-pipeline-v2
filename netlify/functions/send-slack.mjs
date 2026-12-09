/**
 * send-slack.mjs
 * Shared Slack notification utility — all Slack messages flow through this.
 *
 * Uses Slack Incoming Webhooks — no OAuth required.
 * The webhook URL is stored per-org in settings.extra.slackConfig.webhookUrl.
 *
 * Setup:
 *   1. Go to api.slack.com/apps → Create App → Incoming Webhooks
 *   2. Enable Incoming Webhooks, click "Add New Webhook to Workspace"
 *   3. Choose a channel, copy the Webhook URL
 *   4. Save it in Accelerep: Settings → Integrations → Connected Apps → Slack → Configure
 *
 * Usage from other Netlify functions:
 *   import { sendSlack, slackTemplates } from './send-slack.mjs';
 *
 *   await sendSlack({
 *     webhookUrl: org.slackWebhookUrl,
 *     ...slackTemplates.dealSilent({ repName: 'Jane', dealName: 'Acme Corp', daysSilent: 15 })
 *   });
 *
 * Or use sendSlackToOrg() which reads the webhook URL from the org settings automatically.
 *
 * Gate (state §0.92, handoff item 25): the handler is Admin-only, and every URL
 * this module POSTs to — typed into the test, or stored by an Admin — must be
 * a Slack Incoming Webhook (_slackWebhook.mjs). Before: verifyAuth alone, and
 * the server would POST to any URL a signed-in user put in the body.
 */

import { db }      from '../../db/index.js';
import { appLink } from '../../src/utils/appLinks.js';
import { settings } from '../../db/schema.js';
import { eq }      from 'drizzle-orm';
import { serverErrorBody } from './_lib.mjs';
import { validateSlackWebhookUrl } from './_slackWebhook.mjs';
import { slackAlertEnabled, dealSlackEvents } from '../../src/utils/slackAlerts.js';
import { automationSlackMessage } from '../../src/utils/automationEvents.js';
import { escapeMrkdwn, cutMrkdwn, fitSlackBlocks, fitSlackText, slackVerbatim } from '../../src/utils/escapeMarkup.js';
import { outcomeOfSend } from '../../src/utils/sendOutcome.js';   // a post known not sent, or that may have gone (state §0.344)
import { SLACK_TIMEOUT_MS } from '../../src/utils/jobTime.js';   // a post's bound, the one the hourly alert job prices (state §0.348)

// ── Core send function ────────────────────────────────────────────────────────
/**
 * Post a message to a Slack Incoming Webhook.
 * @param {{ webhookUrl: string, text: string, blocks?: object[] }} opts
 */
export async function sendSlack({ webhookUrl, text, blocks }) {
    if (!webhookUrl) throw new Error('sendSlack: webhookUrl is required');
    // Fail closed on the destination itself, so a stored URL that is not Slack
    // (saved before §0.92, or by hand) is refused here too — sendSlackToOrg
    // logs and returns false, the alert is skipped, nothing leaves the server.
    const checked = validateSlackWebhookUrl(webhookUrl);
    if (!checked.ok) throw Object.assign(new Error('sendSlack: ' + checked.error), { notSent: true });

    // Every post fitted to Slack's limits here, the one sender (state §0.329): an escaped field can grow five times,
    // and a text object over its limit (a section's 3,000, a field's 2,000, a header's 150, a button's 75) has Slack
    // refuse the whole post; every string made whole, the preview too. A post with no blocks sends none. And every mrkdwn
    // text object read as written (state §0.330): a bare URL or a plain mention in it is text, unless it says false.
    const payload = { text: fitSlackText(text), ...(blocks ? { blocks: slackVerbatim(fitSlackBlocks(blocks)) } : {}) };

    // Four seconds, like the audit stream: an event post now sits inside the
    // deal save (state §0.99), and a hung Slack must not hang the save.
    const res = await fetch(checked.value, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(payload),
        signal:  AbortSignal.timeout(SLACK_TIMEOUT_MS),
    });

    if (!res.ok) {
        const body = await res.text().catch(() => '');   // a body that cannot be read keeps Slack's status (state §0.344)
        throw Object.assign(new Error(`Slack webhook returned ${res.status}: ${body}`), { status: res.status });
    }

    return { success: true };
}

// ── Org-aware send — reads webhook URL from settings automatically ─────────────
/**
 * Look up the org's Slack webhook URL from settings, then send.
 * Returns false silently if Slack is not configured for this org.
 * Never throws — Slack is always supplementary to email.
 * `said`, when a caller hands one (the rules engine, state §0.344), is told how the post ended — { outcome, why, status }:
 * 'off' (not connected; switched off, why 'disabled'; this alert unticked, why 'alert'), 'sent', 'refused' (known not
 * posted: Slack's 4xx, its status; the settings read failed, why 'settings'; the saved address no Slack webhook, why
 * 'address') or 'unknown' (it may have been: a 5xx, a timeout, a lost connection). Every other caller reads the boolean.
 */
export async function sendSlackToOrg(orgId, { text, blocks }, alertType, said = null) {
    const tell = (outcome, why = null, status = null) => { if (said && typeof said === 'object') Object.assign(said, { outcome, why, status }); };
    let read = false;   // the settings read answered: a failure before it never reached Slack
    try {
        const rows = await db.select().from(settings).where(eq(settings.orgId, orgId));
        read = true;
        tell('off');
        if (!rows.length) return false;

        const slackConfig = rows[0].extra?.slackConfig || {};
        const webhookUrl  = slackConfig.webhookUrl;
        const enabled     = slackConfig.enabled !== false; // default true if configured

        if (webhookUrl && !enabled) tell('off', 'disabled');
        if (!webhookUrl || !enabled) return false;
        // The org's own selection (state §0.96, item 29): a pipeline alert the
        // Admin unticked in Configure Slack posts nowhere. No alertType (the
        // digest, the test) is not gated; a config with no `alerts` posts all.
        tell('off', 'alert');
        if (!slackAlertEnabled(slackConfig, alertType)) return false;

        await sendSlack({ webhookUrl, text, blocks });
        tell('sent');
        return true;
    } catch (err) {
        console.error('sendSlackToOrg error:', err.message);
        if (!read) tell('refused', 'settings');
        else tell(outcomeOfSend(err), err?.notSent === true ? 'address' : null, Number.isInteger(err?.status) ? err.status : null);
        return false;
    }
}

// ── Event posts from a deal save (state §0.99, handoff item 33) ───────────────
/**
 * Post what a deal save changed — a stage change, or a win — the moment it
 * happens, per the org's own selection (slackConfig.alerts). Jeff: the
 * company decides what posts; a rep's preferences never gate it. Never throws;
 * returns the types that posted. `before` may be null for a create. `rep` is the
 * deal's owner by their name now (`ownerLabel`, _dealMail.mjs — state §0.307).
 */
export async function postDealEvents(orgId, { before, after, mover, rep } = {}) {
    const posted = [];
    for (const ev of dealSlackEvents({ before, after })) {
        const ctx = { mover: mover || 'Someone',   // the caller's member name — never the deal's rep (state §0.305)
            repName: rep || '—',   // the deal's owner by their name now, handed in (state §0.307) — never the name the deal carries
            dealName: after?.opportunityName || after?.account || 'Unnamed deal', account: after?.account || '—', arr: after?.arr, fromStage: ev.from, toStage: ev.to };
        ctx.opportunityId = after?.id; ctx.orgId = orgId;   // the post's button opens the deal (state §0.237)
        const msg = ev.type === 'dealClosedWon' ? slackTemplates.dealWon(ctx) : slackTemplates.stageChanged(ctx);
        if (await sendSlackToOrg(orgId, msg, ev.type)) posted.push(ev.type);
    }
    return posted;
}

// ── One summary post for a bulk stage move (state §0.106) ─────────────────────
/**
 * A CSV import that moved deals posts ONE line — how many moved, into which
 * stages, by whom — under the org's 'stageChanged' switch, never one post per
 * deal (a 200-deal import would flood the channel). Nothing posts when nothing
 * moved. Never throws; returns whether it posted.
 */
export async function postBulkStageMove(orgId, { summary, total, mover } = {}) {
    if (!summary || !(summary.moved > 0)) return false;
    return sendSlackToOrg(orgId, slackTemplates.bulkStageMoved({ mover: mover || 'Someone', total: total || summary.moved, ...summary, orgId }), 'stageChanged');
}

// ── Message templates ─────────────────────────────────────────────────────────
const APP_URL = process.env.APP_URL || process.env.URL || 'https://salespipelinetracker.com';
// A deal post's button opens the deal, in its org (state §0.237 — src/utils/appLinks.js).
const dealUrl = (opportunityId, orgId) => appLink(APP_URL, { kind: 'deal', id: opportunityId, org: orgId });

const fmtArr = (v) => {
    const n = parseFloat(v) || 0;
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + n.toLocaleString();
};

// Every value a template writes into a mrkdwn text — the top-level text too, Slack's notification preview — is escaped
// (state §0.329; guide §18b161): `m` is the one escape for Slack's mrkdwn (src/utils/escapeMarkup.js). A name, a deal,
// a stage or a web-form visitor's words are text: a "<!channel>" in one is no mention, a "<https://…|Click>" no link.
// plain_text (a header, a button) is not parsed and is left as typed.
const m = escapeMrkdwn;

export const slackTemplates = {

    // An automation rule's Post to Slack action (state §0.132): the Admin's
    // rendered message as the section, the rule / trigger / record as the
    // context line, the app button — the same Block Kit shape as every alert
    // below. Built by the pure helper so its shape is a unit test.
    // `outside`: the event came from outside the org (the web form) — its message is read as written (state §0.330).
    automation: ({ message, ruleName, triggerLabel, subject, outside }) =>
        automationSlackMessage({ message, ruleName, triggerLabel, subject, outside, appUrl: APP_URL }),

    // A dispatch customer's maintenance agreement is inside its renewal window
    // or has expired (state §0.110) — posted under the org's 'agreementRenewal' switch
    agreementRenewal: ({ customerName, customerNumber, planName, expiry, daysLeft, expired }) => {
        const n = Math.abs(daysLeft);
        const when = expired ? `expired ${n} day${n === 1 ? '' : 's'} ago`
            : daysLeft === 0 ? 'expires today'
            : `expires in ${n} day${n === 1 ? '' : 's'}`;
        const icon = expired ? '🔴' : '🔔';
        return {
            text: `${icon} Maintenance agreement ${m(when)} — *${m(customerName)}*`,
            blocks: [
                {
                    type: 'section',
                    text: {
                        type: 'mrkdwn',
                        text: `${icon} *Agreement ${expired ? 'expired' : 'renewal due'}*\n*${m(customerName)}*${customerNumber ? ` (${m(customerNumber)})` : ''} — ${m(when)}`,
                    },
                },
                {
                    type: 'context',
                    elements: [
                        { type: 'mrkdwn', text: `Plan: *${m(planName)}* · Agreement ends: *${m(expiry)}*` },
                    ],
                },
                {
                    type: 'actions',
                    elements: [
                        { type: 'button', text: { type: 'plain_text', text: 'Open Dispatch →' }, url: APP_URL, action_id: 'view_dispatch' },
                    ],
                },
            ],
        };
    },

    // Deal has gone silent (no activity in 14+ days)
    dealSilent: ({ repName, dealName, account, arr, stage, daysSilent, opportunityId, orgId }) => ({
        text: `⚠️ *${m(dealName)}* has gone silent — ${m(daysSilent)} days without activity`,
        blocks: [
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: `⚠️ *Deal silent alert*\n*${m(dealName)}* (${m(account)}) — ${m(daysSilent)} days without activity`,
                },
            },
            {
                type: 'context',
                elements: [
                    { type: 'mrkdwn', text: `Rep: *${m(repName)}* · Stage: *${m(stage)}* · ARR: *${m(fmtArr(arr))}*` },
                ],
            },
            {
                type: 'actions',
                elements: [
                    { type: 'button', text: { type: 'plain_text', text: 'View deal →' }, url: dealUrl(opportunityId, orgId), action_id: 'view_deal' },
                ],
            },
        ],
    }),

    // Deal stuck in stage
    dealStuck: ({ repName, dealName, account, arr, stage, daysInStage, avgDays, opportunityId, orgId }) => ({
        text: `🚧 *${m(dealName)}* has been stuck in ${m(stage)} for ${m(daysInStage)} days`,
        blocks: [
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: `🚧 *Deal stuck in stage*\n*${m(dealName)}* (${m(account)}) — ${m(daysInStage)} days in *${m(stage)}*${avgDays ? ` (avg ${m(avgDays)}d)` : ''}`,
                },
            },
            {
                type: 'context',
                elements: [
                    { type: 'mrkdwn', text: `Rep: *${m(repName)}* · ARR: *${m(fmtArr(arr))}*` },
                ],
            },
            {
                type: 'actions',
                elements: [
                    { type: 'button', text: { type: 'plain_text', text: 'View deal →' }, url: dealUrl(opportunityId, orgId), action_id: 'view_deal' },
                ],
            },
        ],
    }),

    // Close date has passed
    closeDateLapsed: ({ repName, dealName, account, arr, stage, daysLapsed, originalCloseDate, opportunityId, orgId }) => ({
        text: `🔴 *${m(dealName)}* close date passed ${m(daysLapsed)} day${daysLapsed !== 1 ? 's' : ''} ago`,
        blocks: [
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: `🔴 *Close date lapsed*\n*${m(dealName)}* (${m(account)}) — close date ${m(originalCloseDate)} passed *${m(daysLapsed)} day${daysLapsed !== 1 ? 's' : ''} ago*`,
                },
            },
            {
                type: 'context',
                elements: [
                    { type: 'mrkdwn', text: `Rep: *${m(repName)}* · Stage: *${m(stage)}* · ARR: *${m(fmtArr(arr))}*` },
                ],
            },
            {
                type: 'actions',
                elements: [
                    { type: 'button', text: { type: 'plain_text', text: 'Update close date →' }, url: dealUrl(opportunityId, orgId), action_id: 'view_deal' },
                ],
            },
        ],
    }),

    // Deal moving fast (positive)
    dealMomentum: ({ repName, dealName, account, arr, stage, stageCount, daysSinceCreated }) => ({
        text: `🚀 *${m(dealName)}* is moving fast — ${m(stageCount)} stages in ${m(daysSinceCreated)} days`,
        blocks: [
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: `🚀 *High-velocity deal*\n*${m(dealName)}* (${m(account)}) — ${m(stageCount)} stages advanced in just ${m(daysSinceCreated)} days`,
                },
            },
            {
                type: 'context',
                elements: [
                    { type: 'mrkdwn', text: `Rep: *${m(repName)}* · Stage: *${m(stage)}* · ARR: *${m(fmtArr(arr))}*` },
                ],
            },
        ],
    }),

    // The win chance fell into Critical (AI scoring batch 2C): `score` the win chance, `verdict` its band.
    scoreDrop: ({ repName, dealName, account, arr, stage, score, verdict, opportunityId, orgId }) => ({
        text: `⚠️ *${m(dealName)}* win chance fell to ${m(score)}% — ${m(verdict)}`,
        blocks: [
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: `⚠️ *Win chance alert*\n*${m(dealName)}* (${m(account)}) fell to *${m(score)}%* — ${m(verdict)}`,
                },
            },
            {
                type: 'context',
                elements: [
                    { type: 'mrkdwn', text: `Rep: *${m(repName)}* · Stage: *${m(stage)}* · ARR: *${m(fmtArr(arr))}*` },
                ],
            },
            {
                type: 'actions',
                elements: [
                    { type: 'button', text: { type: 'plain_text', text: 'Review deal →' }, url: dealUrl(opportunityId, orgId), action_id: 'view_deal' },
                ],
            },
        ],
    }),

    // A bulk stage move — one line for the batch (state §0.106)
    bulkStageMoved: ({ mover, moved, won, total, byStage, orgId }) => {
        const where = (byStage || []).map(s => `*${m(s.n)}* → ${m(s.to)}`).join(' · ');
        return {
            text: `➡️ *${m(moved)} deal${moved === 1 ? '' : 's'}* moved stage in an import by ${m(mover)}${won ? ` · 🏆 ${m(won)} closed won` : ''}`,
            blocks: [
                {
                    type: 'section',
                    text: {
                        type: 'mrkdwn',
                        text: `➡️ *Stages moved in bulk*\n*${m(moved)}* of ${m(total)} imported deal${total === 1 ? '' : 's'} changed stage${where ? ` — ${where}` : ''}${won ? `\n🏆 *${m(won)}* closed won` : ''}`,
                    },
                },
                {
                    type: 'context',
                    elements: [
                        { type: 'mrkdwn', text: `Imported by *${m(mover)}*` },
                    ],
                },
                {
                    type: 'actions',
                    elements: [
                        { type: 'button', text: { type: 'plain_text', text: 'View pipeline →' }, url: appLink(APP_URL, { kind: 'pipeline', org: orgId }), action_id: 'view_pipeline' },
                    ],
                },
            ],
        };
    },

    // A deal changed stage — posted from the save (state §0.99)
    // A submission on the org's web-to-lead form (state §0.121) — posted the
    // moment it lands, under the org's 'webLead' switch. Fields as given by the
    // visitor; the lead is unassigned, so the post is the prompt to claim it.
    // A stranger typed every one of them (state §0.329): escaped, the message's own lines each quoted.
    webLead: ({ name, company, email, phone, message }) => ({
        text: `📝 New web lead — *${m(name)}* (${m(company)})`,
        blocks: [
            // A section's text is 3,000 at most, and an escape can grow a field five times: each cut after its escape,
            // never inside an entity (cutMrkdwn), or Slack refuses the post and the lead goes unsaid.
            { type: 'section', text: { type: 'mrkdwn', text: `📝 *New lead from the web form*\n*${cutMrkdwn(m(name), 1000)}* — ${cutMrkdwn(m(company), 1000)}` } },
            { type: 'context', elements: [{ type: 'mrkdwn', text: `Email: *${m(email)}* · Phone: *${m(phone)}* · Unassigned — claim it in Leads` }] },
            ...(message ? [{ type: 'section', text: { type: 'mrkdwn', text: cutMrkdwn(`> ${m(String(message).slice(0, 600)).replace(/\n/g, '\n> ')}`, 3000) } }] : []),
            { type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: 'View leads →' }, url: APP_URL, action_id: 'view_leads' }] },
        ],
    }),

    stageChanged: ({ mover, repName, dealName, account, arr, fromStage, toStage, opportunityId, orgId }) => ({
        text: `➡️ *${m(dealName)}* moved to ${m(toStage)}${fromStage ? ` (from ${m(fromStage)})` : ''}`,
        blocks: [
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: `➡️ *Stage changed*\n*${m(dealName)}* (${m(account)}) — ${fromStage ? `*${m(fromStage)}* → ` : ''}*${m(toStage)}*`,
                },
            },
            {
                type: 'context',
                elements: [
                    { type: 'mrkdwn', text: `Moved by *${m(mover)}* · Rep: *${m(repName)}* · ARR: *${m(fmtArr(arr))}*` },
                ],
            },
            {
                type: 'actions',
                elements: [
                    { type: 'button', text: { type: 'plain_text', text: 'View deal →' }, url: dealUrl(opportunityId, orgId), action_id: 'view_deal' },
                ],
            },
        ],
    }),

    // A deal was won — posted from the save (state §0.99)
    dealWon: ({ mover, repName, dealName, account, arr, fromStage, opportunityId, orgId }) => ({
        text: `🏆 *${m(dealName)}* closed won — ${m(fmtArr(arr))} ARR (${m(repName)})`,
        blocks: [
            {
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: `🏆 *Closed Won*\n*${m(dealName)}* (${m(account)}) — *${m(fmtArr(arr))}* ARR${fromStage ? ` · from ${m(fromStage)}` : ''}`,
                },
            },
            {
                type: 'context',
                elements: [
                    { type: 'mrkdwn', text: `Rep: *${m(repName)}* · Closed by *${m(mover)}*` },
                ],
            },
            {
                type: 'actions',
                elements: [
                    { type: 'button', text: { type: 'plain_text', text: 'View deal →' }, url: dealUrl(opportunityId, orgId), action_id: 'view_deal' },
                ],
            },
        ],
    }),

    // Daily/weekly digest summary
    digest: ({ teamName, totalPipeline, repCount, atRiskCount, weekActivities, topDeals }) => ({
        text: `📊 Pipeline digest — ${m(totalPipeline)} total pipeline across ${m(repCount)} rep${repCount !== 1 ? 's' : ''}`,
        blocks: [
            {
                type: 'header',
                text: { type: 'plain_text', text: `📊 ${teamName || 'Team'} Pipeline Digest` },
            },
            {
                type: 'section',
                fields: [
                    { type: 'mrkdwn', text: `*Total pipeline*\n${m(totalPipeline)}` },
                    { type: 'mrkdwn', text: `*Reps tracked*\n${m(repCount)}` },
                    { type: 'mrkdwn', text: `*Need attention*\n${atRiskCount > 0 ? `⚠️ ${m(atRiskCount)}` : '✅ 0'}` },
                    { type: 'mrkdwn', text: `*Activities this week*\n${m(weekActivities)}` },
                ],
            },
            ...(topDeals && topDeals.length > 0 ? [{
                type: 'section',
                text: {
                    type: 'mrkdwn',
                    text: `*Top deals*\n${topDeals.slice(0, 3).map(d => `• ${m(d.name)} — ${m(d.arr)} (${m(d.stage)})`).join('\n')}`,
                },
            }] : []),
            {
                type: 'actions',
                elements: [
                    { type: 'button', text: { type: 'plain_text', text: 'Open Sales Manager →' }, url: APP_URL, action_id: 'view_pipeline' },
                ],
            },
        ],
    }),

    // Test message (used by Connected Apps → Test connection)
    test: ({ orgName }) => ({
        text: `✅ Accelerep is connected to Slack${orgName ? ` for *${m(orgName)}*` : ''}. Pipeline alerts and digests will post here.`,
    }),
};

// ── HTTP handler — POST /.netlify/functions/send-slack ────────────────────────
// The Admin's "Send test message" (Configure Slack): the test template alone, to the Slack URL typed in the dialog or
// the org's saved one. It posts the app's own words and nothing a request writes (state §0.336; Jeff, 7 Dec: "Refuse in
// words") — before, the body's `text` and `blocks` went out as given: any mrkdwn, `<!channel>`, a block saying
// `verbatim: false`. A body naming any of TEST_BODY_FIELDS is refused naming it, and nothing is posted.
import { verifyAuth, requireRole } from './auth.mjs';
import { orgIdentityFor } from './_orgIdentity.mjs';

export const TEST_BODY_FIELDS = Object.freeze(['text', 'blocks', 'type']);
export const testFieldRefused = (field) => `The Slack test posts its own message, so a request may not name "${field}".`;
export const TEST_BODY_NOT_OBJECT = 'A Slack test takes an object, naming at most a webhook URL.';

// The org's name on the test (Jeff, 7 Dec: "Name the org"): the org-identity rule — the Company profile's name, else the
// org's own name in Clerk — read by the caller's org, never a body's. A label, so a read that fails posts the test
// without the name (said in the log), never another org's.
async function testOrgName(orgId) {
    try {
        return (await orgIdentityFor(orgId)).name;
    } catch (e) {
        console.warn('send-slack: the test posts without the org name; it could not be read:', e.message);
        return '';
    }
}

const HEADERS = {
    'Content-Type':                 'application/json',
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: HEADERS, body: '' };
    if (event.httpMethod !== 'POST') return { statusCode: 405, headers: HEADERS, body: JSON.stringify({ error: 'Method not allowed' }) };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers: HEADERS, body: JSON.stringify({ error: auth.error }) };
    const { orgId } = auth;
    // Admin-only: the only client caller is the Configure Slack modal, which
    // only an Admin can open; the endpoint had trusted membership alone (§0.92).
    const forbidden = requireRole(auth, ['Admin'], HEADERS);
    if (forbidden) return forbidden;

    try {
        let body = null;
        try { body = JSON.parse(event.body || '{}'); } catch { /* not JSON — refused below, as any body that is no object */ }
        if (!body || typeof body !== 'object' || Array.isArray(body)) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: TEST_BODY_NOT_OBJECT }) };
        // Refused before anything is read or posted: the test's words are the template's.
        const named = TEST_BODY_FIELDS.find((field) => Object.hasOwn(body, field));
        if (named) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: testFieldRefused(named), field: named }) };

        // A webhook URL typed in the dialog (tested before Save) is used directly — a Slack Incoming Webhook only.
        const url = body.webhookUrl || null;
        if (url) {
            const checked = validateSlackWebhookUrl(url);
            if (!checked.ok) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: checked.error }) };
            const orgName = await testOrgName(orgId);
            await sendSlack({ webhookUrl: url, ...slackTemplates.test({ orgName }) });
        } else {
            // Otherwise the org's stored webhook.
            const orgName = await testOrgName(orgId);
            const sent = await sendSlackToOrg(orgId, slackTemplates.test({ orgName }));
            if (!sent) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Slack is not configured for this workspace' }) };
        }

        return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ success: true }) };
    } catch (err) {
        console.error('send-slack handler error:', err.message);
        return { statusCode: 500, headers: HEADERS, body: serverErrorBody(err, 'send-slack') };
    }
};
