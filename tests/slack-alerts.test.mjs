// tests/slack-alerts.test.mjs
//
// State §0.96 and §0.99, handoff items 29 and 33 — Jeff: "How do I choose what
// gets posted to slack … Can we add an option", then "I don't want to have to
// rely on users to pick the correct items by themselves to enable alerts the
// company wants to post to slack". THE COMPANY DECIDES: the Admin's checkboxes
// in Configure Slack (slackConfig.alerts) are the only gate on the org's
// channel. Two event posts fire from the deal save the moment they happen
// (stageChanged, dealClosedWon); the five hourly signals post on the org's
// selection alone — a rep's own preference gates only that rep's email/SMS.
import { SLACK_TIMEOUT_MS } from '../src/utils/jobTime.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    SLACK_ALERT_TYPES, SLACK_ALERT_KEYS, SLACK_EVENT_KEYS, SLACK_HOURLY_KEYS,
    cleanSlackAlerts, slackAlertEnabled, slackAlertsOnCount, dealSlackEvents,
    bulkStageSummary,
} from '../src/utils/slackAlerts.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const count = (s, x) => s.split(x).length - 1;
const code = (src) => src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');

// ── the pure module ──────────────────────────────────────────────────────────

test('nine alert types: three events, six hourly signals, frozen, each labelled for what it is', () => {
    assert.deepEqual([...SLACK_EVENT_KEYS], ['stageChanged', 'dealClosedWon', 'webLead']);
    assert.deepEqual([...SLACK_HOURLY_KEYS], ['dealSilent', 'dealStuck', 'closeLapsed', 'dealMomentum', 'scoreDropAlert', 'agreementRenewal']);
    assert.deepEqual([...SLACK_ALERT_KEYS], [...SLACK_EVENT_KEYS, ...SLACK_HOURLY_KEYS]);
    assert.ok(Object.isFrozen(SLACK_ALERT_TYPES) && Object.isFrozen(SLACK_ALERT_KEYS));
    for (const t of SLACK_ALERT_TYPES) assert.ok(['event', 'hourly'].includes(t.kind) && t.label.length > 0, t.key);
    assert.match(SLACK_ALERT_TYPES.find(t => t.key === 'dealMomentum').label, /2\+ stages within 14 days/, 'momentum says what it is — not "stage advance" (Jeff read that as a stage change)');
    // The hourly keys are the rep-side DEFAULT_PREFS keys, so the job's own vocabulary is reused.
    const prefs = code(read('netlify/functions/pipeline-alerts.mjs'));
    for (const k of SLACK_HOURLY_KEYS) assert.ok(prefs.includes(`    ${k}:`), `${k} is a DEFAULT_PREFS key in pipeline-alerts.mjs`);
});

test('cleanSlackAlerts: absent is on, only false is off, unknown keys are dropped, garbage is all on', () => {
    const allOn = Object.fromEntries(SLACK_ALERT_KEYS.map(k => [k, true]));
    assert.deepEqual(cleanSlackAlerts({}), allOn);
    assert.deepEqual(cleanSlackAlerts({ dealStuck: false, bogus: false }), { ...allOn, dealStuck: false });
    assert.equal(cleanSlackAlerts({ dealSilent: 'no' }).dealSilent, true, 'a string is not false');
    assert.equal(cleanSlackAlerts({ stageChanged: 0 }).stageChanged, true, '0 is not false either — only the boolean turns it off');
    for (const junk of [null, undefined, 'x', 42, [false], []]) assert.deepEqual(cleanSlackAlerts(junk), allOn, String(junk));
});

test('slackAlertEnabled: no type is not gated, an unknown type never posts, no selection posts all, false is off', () => {
    assert.equal(slackAlertEnabled({ alerts: { dealSilent: false } }, undefined), true, 'the digest and the test carry no type');
    assert.equal(slackAlertEnabled({ alerts: {} }, 'notAType'), false, 'fail closed on a typo at a call site');
    assert.equal(slackAlertEnabled({}, 'dealSilent'), true, 'a pre-item-29 config posts everything');
    assert.equal(slackAlertEnabled({ alerts: { dealSilent: false } }, 'stageChanged'), true, 'a config saved before the event keys existed posts them');
    assert.equal(slackAlertEnabled({ alerts: null }, 'dealSilent'), true);
    assert.equal(slackAlertEnabled({ alerts: [false] }, 'dealSilent'), true, 'an array is not a selection');
    assert.equal(slackAlertEnabled({ alerts: { dealStuck: false } }, 'dealStuck'), false, 'REGRESSION: the unticked alert posts');
    assert.equal(slackAlertEnabled({ alerts: { dealClosedWon: false } }, 'dealClosedWon'), false);
    assert.equal(slackAlertEnabled({ alerts: { dealStuck: false } }, 'dealSilent'), true, 'the others still do');
    assert.equal(slackAlertEnabled(undefined, 'closeLapsed'), true);
});

test('slackAlertsOnCount counts the ticked types', () => {
    assert.equal(slackAlertsOnCount({}), 9);
    assert.equal(slackAlertsOnCount({ alerts: { dealSilent: false, scoreDropAlert: false } }), 7);
    assert.equal(slackAlertsOnCount(null), 9);
});

test('dealSlackEvents: a win is a win, any other stage change is a stage change, nothing else is anything', () => {
    assert.deepEqual(dealSlackEvents({ before: { stage: 'Proposal' }, after: { stage: 'Negotiation/Review' } }), [{ type: 'stageChanged', from: 'Proposal', to: 'Negotiation/Review' }]);
    assert.deepEqual(dealSlackEvents({ before: { stage: 'Proposal' }, after: { stage: 'Closed Won' } }), [{ type: 'dealClosedWon', from: 'Proposal', to: 'Closed Won' }], 'REGRESSION: a win posts as a plain stage change');
    assert.deepEqual(dealSlackEvents({ before: { stage: 'Proposal' }, after: { stage: 'Closed Lost' } }), [{ type: 'stageChanged', from: 'Proposal', to: 'Closed Lost' }], 'a loss is a stage change, not a win');
    assert.deepEqual(dealSlackEvents({ before: { stage: 'Closed Won' }, after: { stage: 'Closed Won' } }), [], 'saving a won deal again is nothing');
    assert.deepEqual(dealSlackEvents({ before: { stage: 'Proposal' }, after: { stage: 'Proposal' } }), [], 'no stage change: nothing');
    assert.deepEqual(dealSlackEvents({ before: null, after: { stage: 'Closed Won' } }), [{ type: 'dealClosedWon', from: null, to: 'Closed Won' }], 'created already won counts');
    assert.deepEqual(dealSlackEvents({ before: null, after: { stage: 'Proposal' } }), [], 'created in a stage is not "changed"');
    assert.deepEqual(dealSlackEvents({ before: { stage: 'Proposal' }, after: null }), []);
    assert.deepEqual(dealSlackEvents(), []);
    assert.deepEqual(dealSlackEvents({ before: { stage: 'Proposal' }, after: { stage: 42 } }), [], 'a non-string stage is no stage');
});

// ── source scans ─────────────────────────────────────────────────────────────

test('sendSlackToOrg takes the alert type and asks the selection before it posts; the fetch is capped at 4 s', () => {
    const s = code(read('netlify/functions/send-slack.mjs'));
    assert.ok(s.includes("import { slackAlertEnabled, dealSlackEvents } from '../../src/utils/slackAlerts.js';"));
    assert.ok(s.includes('export async function sendSlackToOrg(orgId, { text, blocks }, alertType, said = null) {'), 'moved pin (§0.344): a caller may hand a place for its ending');
    assert.ok(s.includes('        if (!slackAlertEnabled(slackConfig, alertType)) return false;'), 'the gate');
    assert.ok(s.includes('if (!slackAlertEnabled(slackConfig, alertType)) return false;') && s.indexOf('if (!slackAlertEnabled(slackConfig, alertType)) return false;') < s.indexOf('await sendSlack({ webhookUrl, text, blocks });'), 'before the post');
    assert.ok(s.includes('        signal:  AbortSignal.timeout(SLACK_TIMEOUT_MS),') && SLACK_TIMEOUT_MS === 4000, 'an event post sits inside the deal save — a hung Slack must not hang it (one figure since §0.348, src/utils/jobTime.js)');
});

test('postDealEvents posts each event through the org path with its type, and the two templates exist', () => {
    const s = code(read('netlify/functions/send-slack.mjs'));
    assert.ok(s.includes('export async function postDealEvents(orgId, { before, after, mover, rep } = {}) {'));
    // The Rep line is the owner handed in, by their name now (state §0.307) — never the name the deal carries.
    assert.ok(s.includes("            repName: rep || '—',   // the deal's owner by their name now") && !/repName:\s*after\?\.salesRep/.test(s), 'REGRESSION: the Rep line by the name the deal carries');
    assert.ok(s.includes('    for (const ev of dealSlackEvents({ before, after })) {'), 'the pure detector decides what happened');
    assert.ok(s.includes("        const msg = ev.type === 'dealClosedWon' ? slackTemplates.dealWon(ctx) : slackTemplates.stageChanged(ctx);"));
    assert.ok(s.includes('        if (await sendSlackToOrg(orgId, msg, ev.type)) posted.push(ev.type);'), "the org's selection gates it, per type");
    // Since §0.237 each names its deal and org — its button opens the deal (src/utils/appLinks.js).
    assert.ok(s.includes('    stageChanged: ({ mover, repName, dealName, account, arr, fromStage, toStage, opportunityId, orgId }) => ({'));
    assert.ok(s.includes('    dealWon: ({ mover, repName, dealName, account, arr, fromStage, opportunityId, orgId }) => ({'));
    assert.ok(s.includes('        ctx.opportunityId = after?.id; ctx.orgId = orgId;'), 'the deal and its org handed to the post');
});

test('the deal save posts the events the moment a stage changes, naming who moved it', () => {
    const s = code(read('netlify/functions/opportunities.mjs'));
    assert.ok(s.includes("import { postDealEvents, postBulkStageMove } from './send-slack.mjs';"), 'the per-deal poster and, since §0.106, the batch poster');
    assert.ok(s.includes('                await postDealEvents(orgId, { before: { stage: previousStage }, after: upserted, mover: await getCallerName(userId, orgId), rep: await repLabelOf(upserted, orgId) });'));
    // The owner read for it is a label after the save has landed: its own catch, "—" on a failure (state §0.307; guide §18b138 rule 3).
    // A deal with no owner reads no row and is "Unassigned" by the one rule — never the name it carries.
    assert.ok(s.includes('async function repLabelOf(deal, orgId) {\n    if (!deal?.ownerId) return ownerLabel(deal, null, orgId);\n    try {'), 'REGRESSION: a deal with no owner posted the name it carries');
    assert.ok(s.includes("    try { return ownerLabel(deal, await dealOwnerRow(deal.ownerId, orgId), orgId); }\n    catch (err) { console.error('slack rep: the deal\\'s owner could not be read:', faultOf(err)); return '—'; }"), 'the read keeps its own catch');
    // The mover is the caller's member name, or Someone — never the deal's rep (§0.305): with no name known, the rep was said to have moved it.
    const slack = read('netlify/functions/send-slack.mjs');
    assert.ok(slack.includes("const ctx = { mover: mover || 'Someone',   // the caller's member name") && !/mover:\s*mover\s*\|\|\s*after\?\.salesRep/.test(slack), 'REGRESSION: the deal\'s rep named as the mover');
    assert.ok(s.includes('if (stageChanged) {') && s.indexOf('await postDealEvents(orgId,') > s.indexOf('if (stageChanged) {'), 'inside the stage-changed branch');
    assert.ok(s.indexOf('await postDealEvents(orgId,') < s.indexOf("const autoEvt = upserted.stage === 'Closed Won'"), 'beside the webhooks, before the automations');
});

test("the five hourly signals fire on the signal alone; the rep's preference gates only the rep's email and SMS", () => {
    const s = code(read('netlify/functions/pipeline-alerts.mjs'));
    // The conditions no longer carry the rep's preference. Since §0.348 each is planned (planDeals), its recipients decided
    // once (alertOf) — RUN signal by signal in tests/alert-share.test.mjs AS1.
    assert.ok(s.includes("        if (daysSilent !== null && daysSilent >= 14) items.push(alertOf('stale', daysSilent >= 21, { daysSilent }));"), 'silent');
    assert.ok(s.includes('        if (daysInStage !== null && daysInStage >= stuckThreshold && daysInStage >= 14) {'), 'stuck');
    assert.ok(s.includes("        if (daysLapsed !== null && daysLapsed > 0) items.push(alertOf('lapsed', true, { daysLapsed }));"), 'lapsed');
    // The owner by app id (state §0.306): a deal with an active owner, greeted and deduped by their name now; the address
    // asked only of the owner's own email and the manager's copy — the log, Slack, the rules and the texts go on.
    for (const x of ["        if (!isOpenDeal(opp) || !opp.ownerId) continue;\n", '        if (!repUser?.active) continue;', "        const repName = repUser.name || '';\n",
        '                mailsRep:     wanted && reachable(repUser),\n', '                mailsManager: managerOn && reachable(manager),\n',
        '    const mailRep = async (msg) => { if (it.mailsRep) await mailMember({ to: repUser.email, ...msg }, run); };\n',
        '        if (!it.mailsManager) return;\n        try { await sendEmail({ to: manager.email, ...msg, signal: AbortSignal.timeout(MAIL_TIMEOUT_MS) }); run.emailsSent++; }\n']) assert.equal(count(s, x), 1, x);
    assert.equal(count(s, 'await mailRep('), 5, 'the five signals mail the rep through the one gate');
    assert.equal(count(s, 'await mailManager('), 4, 'the four manager copies through the one gate');
    assert.equal(count(s, 'to: repUser.email') + count(s, 'to: manager.email'), 2, 'no email to the rep or the manager but through the gates');
    assert.ok(!/if \(!reachable\(repUser\)\) continue|manager\?\.email &&/.test(s), 'REGRESSION: a deal whose owner has no address skipped whole');
    assert.ok(!/const repName\s*=\s*opp\.salesRep|&& o\.salesRep\n/.test(s), 'REGRESSION: the rep by the name the deal carries');
    assert.ok(s.indexOf('const repUser = ownerOf(opp, roster);') < s.indexOf("const repName = repUser.name || '';") && s.includes('const repUser = ownerOf(opp, roster);'));
    // Momentum: short of its own org's last two open stages (state §0.303), each org read once in its turn, settling on its own.
    for (const x of ["        if (it.signal === 'velocity') {\n            if (!run.lateByOrg.has(orgId)) {\n",
        "                try { run.lateByOrg.set(orgId, new Set(commitStagesOf({ funnelStages: await funnelInOrg(orgId) }))); }\n                catch (err) { run.lateByOrg.set(orgId, null); run.unreadOrgs.add(orgId);",
        '            if (!late || late.has(it.opp.stage)) continue;\n',
        "            run.unreadOrgs.size && `momentum not judged for ${run.unreadOrgs.size} org(s): their stages could not be read`,\n",
        "        if (unsaid.length) return { statusCode: 500, body: JSON.stringify({ ...body, error: unsaid.join('; ') }) };\n        return { statusCode: 200,"]) assert.equal(count(s, x), 1, x);   // the momentum words in the list, as they were, each once (their order: agreement-renewals.test.mjs)
    assert.ok(!/funnelInOrg\([^)]*\)\s*\.catch/.test(s), 'never a default in its place');
    // A fall into Critical since AI scoring batch 2C (Jeff, 17 Nov, Q1): the signal alone, no preference in it.
    assert.ok(s.includes("        if (fellToCritical(winScore, now.getTime() - 86400000)) items.push(alertOf('scoreDrop', managerCopied(winScore), {}));"), 'score drop');
    assert.ok(!/&& wantsAlert\(resolvedProfile/.test(s), "REGRESSION: a rep's preference gates the company's post");
    // The preference wraps the rep's own email (five) — and the log + Slack post sit outside it: each signal's own preference
    // (SIGNAL_PREF) decides mailsRep, which mailRep alone asks.
    assert.ok(s.includes("const SIGNAL_PREF = Object.freeze({ stale: 'dealSilent', stuck: 'dealStuck', lapsed: 'closeLapsed', velocity: 'dealMomentum', scoreDrop: 'scoreDropAlert' });"), 'each signal its preference');
    assert.ok(s.includes("&& wantsAlert(u.profile, 'agreementRenewal'));"), 'agreementRenewal: planned only for a recipient who asks for it (§0.424)');
    for (const [key, action] of [['dealSilent', 'stale'], ['dealStuck', 'stuck'], ['closeLapsed', 'lapsed'], ['dealMomentum', 'velocity'], ['scoreDropAlert', 'scoreDrop']]) {
        const at   = s.indexOf(`        case '${action}': {`);
        const mail = s.indexOf('await mailRep(', at);
        const log  = s.indexOf(`await logAlert(orgId, repName, '${action}', opp,`, at);
        const slack = s.indexOf(`, '${key}');`, at);
        assert.ok(at > 0 && mail > at && log > mail && slack > log, `${key}: the rep's email (its preference), then the log, then the Slack post`);
    }
});

test('settings PUT stores the selection as booleans, whatever the client sent', () => {
    const s = code(read('netlify/functions/settings.mjs'));
    assert.ok(s.includes("import { cleanSlackAlerts } from '../../src/utils/slackAlerts.js';"));
    assert.ok(s.includes('                data.slackConfig = { ...data.slackConfig, alerts: cleanSlackAlerts(data.slackConfig.alerts) };'));
    assert.ok(s.includes('if (!checked.ok) return { statusCode: 400, headers, body: JSON.stringify({ error: checked.error }) };') && s.indexOf('alerts: cleanSlackAlerts(data.slackConfig.alerts)') > s.indexOf('if (!checked.ok) return { statusCode: 400, headers, body: JSON.stringify({ error: checked.error }) };'), 'after the URL check, inside the same guard');
});

test('the Configure Slack modal renders the two groups as checkboxes, says the company decides, saves them, and the card counts them', () => {
    const s = code(read('src/Tabs/settings/integrations/ConnectedAppsDetail.jsx'));
    assert.ok(s.includes("import { SLACK_ALERT_TYPES, cleanSlackAlerts, slackAlertsOnCount } from '../../../utils/slackAlerts.js';"));
    assert.ok(s.includes('useState(() => cleanSlackAlerts(existing?.alerts))'), 'seeded from the stored config, absent = on');
    assert.ok(s.includes("{[['event', 'Posted the moment it happens'], ['hourly', 'Checked every 15 minutes']].map(([kind, heading]) => ("), 'two groups');
    assert.ok(s.includes('{SLACK_ALERT_TYPES.filter(t => t.kind === kind).map(t => ('), 'one checkbox per type, in its group');
    assert.ok(s.includes('<input type="checkbox" checked={alerts[t.key] !== false}'));
    assert.ok(s.includes("the company's choice. A user's own notification preferences decide what they are emailed or texted, never what posts to the channel."));
    assert.ok(s.includes('await onSave({ webhookUrl: webhookUrl.trim(), channel: channel.trim(), enabled: true, alerts: cleanSlackAlerts(alerts) });'));
    assert.ok(s.includes('${slackAlertsOnCount(slackConfig)} of ${SLACK_ALERT_TYPES.length} alerts'), 'the card says n of 7');
    assert.ok(!s.includes('when the rep the deal belongs to has that alert on'), 'the old rep-gated sentence is gone');
});

// ── §0.106: a bulk stage move posts one summary line ─────────────────────────

test('bulkStageSummary: a row moved when the file supplied a stage that differs from the stored one; wins counted; tallied by destination', () => {
    const priors = new Map([
        ['a', { stage: 'Proposal' }], ['b', { stage: 'Proposal' }], ['c', { stage: 'Qualification' }],
        ['d', { stage: 'Negotiation' }], ['e', { stage: 'Proposal' }],
    ]);
    const rows = [
        { id: 'a', stage: 'Negotiation' },      // moved
        { id: 'b', stage: 'Negotiation' },      // moved
        { id: 'c', stage: 'Closed Won' },       // moved, won
        { id: 'd', stage: 'Negotiation' },      // unchanged
        { id: 'e' },                            // no stage in the file — not a move
        { id: 'zz', stage: 'Proposal' },        // no prior (a new row) — not a move
        { id: 'a2', stage: '  ' },              // blank — not a move
    ];
    assert.deepEqual(bulkStageSummary(rows, priors), { moved: 3, won: 1, byStage: [{ to: 'Negotiation', n: 2 }, { to: 'Closed Won', n: 1 }] });
    assert.deepEqual(bulkStageSummary([], priors), { moved: 0, won: 0, byStage: [] });
    assert.deepEqual(bulkStageSummary(rows, null), { moved: 0, won: 0, byStage: [] }, 'no priors: nothing is known to have moved');
    assert.deepEqual(bulkStageSummary(undefined, priors), { moved: 0, won: 0, byStage: [] });
    const many = Array.from({ length: 12 }, (_, i) => ({ id: 's' + i, stage: 'S' + i }));
    const manyPriors = new Map(many.map(r => [r.id, { stage: 'X' }]));
    assert.equal(bulkStageSummary(many, manyPriors).byStage.length, 8, 'the tally is capped at eight destinations');
    const told = bulkStageSummary(many, manyPriors);
    assert.ok(told.moved > told.byStage.reduce((n, s) => n + s.n, 0), 'the rest are counted: the post says them (tests/rule-runs.test.mjs RR12)');
});

test('the bulk stage move posts ONE line for the batch, under the stageChanged switch, beside its audit — and nothing when nothing moved', () => {
    const slack = code(read('netlify/functions/send-slack.mjs'));
    assert.ok(slack.includes('export async function postBulkStageMove(orgId, { summary, total, mover } = {}) {'));
    assert.ok(slack.includes('    if (!summary || !(summary.moved > 0)) return false;'), 'REGRESSION: an import that moved nothing posts nothing');
    assert.ok(slack.includes("    return sendSlackToOrg(orgId, slackTemplates.bulkStageMoved({ mover: mover || 'Someone', total: total || summary.moved, ...summary, orgId }), 'stageChanged');"), 'one post, the org\'s stage-changed switch (its button the Pipeline tab in its org since §0.237)');
    assert.ok(slack.includes('    bulkStageMoved: ({ mover, moved, won, total, byStage, orgId }) => {'), 'the template');
    assert.ok(slack.includes("{ type: 'mrkdwn', text: `Imported by *${m(mover)}*` }"), 'names who imported');   // moved pin (§0.329): escaped
    const opp = code(read('netlify/functions/opportunities.mjs'));
    assert.ok(opp.includes("import { postDealEvents, postBulkStageMove } from './send-slack.mjs';"));
    assert.ok(opp.includes("import { bulkStageSummary } from '../../src/utils/slackAlerts.js';"));
    // Moved pin (§0.275, the review): the summary of the rows written, never of a row the batch refused.
    const call = '                    await postBulkStageMove(orgId, { summary: bulkStageSummary(movedRows, priors), total: data.length, mover: await getCallerName(userId, orgId) });';
    assert.ok(opp.includes(call), 'REGRESSION: the batch branch posts the summary');
    const audit = opp.indexOf("action: 'opportunity.stage_changed_bulk'");
    assert.ok(audit > 0 && opp.indexOf(call) > audit && opp.indexOf(call) - audit < 700, 'inside the same `if (movedRows.length > 0)` block as the bulk audit');
    assert.equal((opp.match(/postDealEvents\(/g) || []).length, 1, 'the per-deal event post stays on the single save only — never inside the batch loop');
});
