// tests/alert-share.test.mjs — the hourly alert job's time (state §0.348; guide §18b178; Jeff, 9 Dec: "Fix it, own batch",
// "Background run", "Failed (500)", "Perishable first", "Say it, don't resend").
//
// Until §0.348 the hourly job ran every org's alerts one after another in one 30-second run: one org's rule webhook to a
// site that never answers cost 4 s a deal, so a handful of that org's deals could end the run before another org was
// reached. Now every alert is planned and priced first (src/utils/alertShare.js), each org gets its own share of the run,
// and an org that runs out stops for the hour — counted, the run a 500 — never another org's alerts.
//
// RUN, not read: the planner (planDeals) by its flags; the job (runPipelineAlerts) on the gate engine, its clock handed in,
// its mail and texts answered by a recording network (the engine turns the machine's own keys off and refuses the network:
// each run here sets the senders' keys and its own fetch, and puts both back).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROOT } from './gates/engine.mjs';
import * as AS from '../src/utils/alertShare.js';
import { DB_STEP_MS, MAIL_TIMEOUT_MS, SMS_TIMEOUT_MS, SLACK_TIMEOUT_MS } from '../src/utils/jobTime.js';
import { DELIVERY_TIMEOUT_MS } from '../src/utils/outboundOutcome.js';
import { MERGE_HOPS } from '../src/utils/linkIds.js';
import { TIME_RAN_OUT_WORDS } from '../src/utils/automationEvents.js';

const G = globalThis.__gates;
const fn = (f) => import(new URL(`netlify/functions/${f}.mjs`, ROOT).href);
const PA = await fn('pipeline-alerts');
const { rosterOf, activitiesByDeal } = await fn('_jobRoster');
const { dispatchAutomations } = await fn('dispatch-automations');

// ── fixtures ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const NOW = new Date('2026-12-07T14:00:00Z');   // a Monday, 14:00 UTC — every member here is due at 14:00 UTC
const person = (orgId, key, role = 'User', profile = {}, over = {}) => ({ id: `usr_${orgId}_${key}`, orgId, name: `${key} ${orgId}`, role, email: `${key}@${orgId.replace(/_/g, '-')}.test`, active: true, team: null,
    profile: { alertTime: '14:00', timezone: 'UTC', ...profile }, ...over });
// A deal whose close date lapsed six days ago, worked yesterday (so it is neither silent nor stuck): one alert, the lapsed one.
const lapsed = (orgId, n, owner, over = {}) => ({ id: `opp_${orgId}_${n}`, orgId, ownerId: owner.id, opportunityName: `Deal ${n} ${orgId}`, account: 'Acct', stage: 'Proposal', arr: '1000',
    forecastedCloseDate: '2026-12-01', createdDate: '2026-11-20', stageChangedDate: '2026-12-05', ...over });
const workedYesterday = (deals) => deals.map((d) => ({ id: `act_${d.id}`, orgId: d.orgId, opportunityId: d.id, date: '2026-12-06' }));
const SMS_ON = { smsNotifications: { enabled: true, pipelineAlerts: true }, mobile: '+15550100001' };
const fell = { status: 'Critical', previousStatus: 'Healthy', statusChangedAt: '2026-12-07T10:00:00Z', score: 10, weight: 60, factors: [] };

// ── the recording network ─────────────────────────────────────────────────────────────────────────────────────────────
const timedOut = () => Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
const network = (hook) => {
    const sent = [];
    const fetch = async (url, init = {}) => {
        const u = String(url);
        const kind = u.includes('api.resend.com') ? 'mail' : u.includes('api.twilio.com') ? 'sms' : 'other';
        const to = kind === 'mail' ? JSON.parse(init.body).to[0] : kind === 'sms' ? new URLSearchParams(init.body).get('To') : u;
        const answer = hook?.({ kind, to, signal: init.signal });   // a hook may throw (no answer in time) or answer itself
        if (answer) return answer;
        sent.push(`${kind} ${to}`);
        return { ok: true, status: 200, json: async () => ({ id: 'm_1', sid: 'SM1' }), text: async () => 'ok' };
    };
    return { sent, fetch };
};
const KEYS = { RESEND_API_KEY: 're_test_alerts', TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM_NUMBER: '+15550109999' };

// The rows each statement answers: a read naming an org answers that org's rows alone (each org's turn reads its own again);
// a read naming the job's events answers the rules on them. `refreshed` answers an org's turn in place of the first read.
// The run's first reads name every org due this hour (state §0.424: `in (…)`); an org's turn names its own (`=`).
const turnOf = (op, org = null) => { const q = op.kind === 'select' && op.sql?.(); return !!q && /"org_id" = \$/.test(q.text) && q.params.some((x) => (org ? x === org : typeof x === 'string' && x.startsWith('org_'))); };
const rowsOf = (tables, refreshed = {}) => (op) => {
    if (op.kind !== 'select') return [];
    const p = op.sql?.()?.params || [];
    const orgs = p.filter((x) => typeof x === 'string' && x.startsWith('org_'));
    if (typeof tables[op.table] === 'function') return tables[op.table](op, p);
    let rows = (turnOf(op) && refreshed[op.table]) || tables[op.table] || [];
    if (orgs.length) rows = rows.filter((r) => orgs.includes(r.orgId));
    if (op.table === 'automations') { const ev = p.filter((x) => typeof x === 'string' && /^(opportunity|task)\./.test(x)); if (ev.length) rows = rows.filter((r) => ev.includes(r.triggerEvent)); }
    return rows;
};
const run = async (tables, { hook = null, clock = () => 0, started = 0, budgetMs = 720_000, now = NOW, refreshed = {}, orgIds = null, onRead = null } = {}) => {
    const net = network(hook);
    const was = { fetch: globalThis.fetch, sql: G.sql, env: Object.fromEntries(Object.keys(KEYS).map((k) => [k, process.env[k]])) };
    Object.assign(process.env, KEYS);
    globalThis.fetch = net.fetch; G.sql = true; G.ops = []; const rows = rowsOf(tables, refreshed); G.rows = (op) => { onRead?.(op); return rows(op); };
    try {
        const res = await PA.runPipelineAlerts({ now, clock, started, budgetMs, orgIds });
        let body = res.body;
        try { body = JSON.parse(res.body); } catch { /* the words */ }
        return { status: res.statusCode, body, sent: net.sent, ops: G.ops };
    } finally {
        globalThis.fetch = was.fetch; G.sql = was.sql;
        for (const [k, v] of Object.entries(was.env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    }
};
const ledger = (ops) => ops.filter((o) => o.kind === 'insert' && o.table === 'recommendation_log').map((o) => `${o.given.actionType} ${o.given.opportunityId}`);
const mailsTo = (sent, who) => sent.filter((s) => s === `mail ${who.email}`).length;

// ── AS1 the plan: who each alert reaches, decided once, RUN ───────────────────────────────────────────────────────────
test('AS1 §0.348: each deal alert\'s recipients and rules are decided in the plan — the rep\'s preference gates only their email and text, the manager\'s copy by its signal', () => {
    const at = PA.hourOf(NOW);
    const rep = person('org_a', 'rep', 'User', SMS_ON);
    const mgr = person('org_a', 'mgr', 'Manager', { managedReps: [rep.name], smsNotifications: { enabled: true, pipelineAlerts: true }, mobile: '+15550100002' });
    const plan = (deal, { people = [rep, mgr], rulesOf = () => 1_000, acts = workedYesterday([deal]) } = {}) =>
        PA.planDeals('org_a', { opps: [deal], roster: rosterOf('org_a', people), avgDays: {}, actsByDeal: activitiesByDeal(acts), rulesOf }, at);
    const flags = (it) => [it.signal, it.mailsRep, it.textsRep, it.mailsManager, it.textsManager];
    // lapsed: the manager always; silent: at 21 days; stuck: three times the usual (30 days with none); momentum and a win
    // chance's fall text no one, the fall copying the manager below a quarter of the stage's usual.
    assert.deepEqual(plan(lapsed('org_a', 1, rep)).map(flags), [['lapsed', true, true, true, true]]);
    assert.deepEqual(plan(lapsed('org_a', 2, rep, { forecastedCloseDate: null }), { acts: [{ orgId: 'org_a', opportunityId: 'opp_org_a_2', date: '2026-11-14' }] }).map(flags), [['stale', true, true, true, true]], '22 days silent (21 the least): the manager too');
    assert.deepEqual(plan(lapsed('org_a', 3, rep, { forecastedCloseDate: null }), { acts: [{ orgId: 'org_a', opportunityId: 'opp_org_a_3', date: '2026-11-22' }] }).map(flags), [['stale', true, true, false, false]], '15 days silent (14 the least): the rep alone');
    assert.deepEqual(plan(lapsed('org_a', 4, rep, { forecastedCloseDate: null, stageChangedDate: '2026-11-12' })).map(flags), [['stuck', true, true, false, false]], '25 days in stage (21 with no average): not yet three times');
    assert.deepEqual(plan(lapsed('org_a', 5, rep, { forecastedCloseDate: null, stageChangedDate: '2026-11-01' })).map(flags), [['stuck', true, true, true, true]], '36 days: the manager too');
    const fast = lapsed('org_a', 6, rep, { forecastedCloseDate: null, createdDate: '2026-12-01', stageHistory: [{ stage: 'B' }, { stage: 'C' }], dealScore: fell });
    assert.deepEqual(plan(fast).map(flags), [['scoreDrop', true, false, true, false], ['velocity', true, false, false, false]], 'perishable first: the fall, then momentum');
    assert.deepEqual(plan({ ...fast, dealScore: { ...fell, score: 20 } }).map(flags)[0], ['scoreDrop', true, false, false, false], 'the fall at a third of the usual: no copy');
    // The rep's preference off: their email and text alone go; a placeholder address: no email, the text still.
    const off = { ...rep, profile: { ...rep.profile, notificationPrefs: { closeLapsed: { enabled: false } } } };
    assert.deepEqual(plan(lapsed('org_a', 7, off), { people: [off, mgr] }).map(flags), [['lapsed', false, false, true, true]]);
    const nowhere = { ...rep, email: 'usr_x@placeholder.local' };
    assert.deepEqual(plan(lapsed('org_a', 8, nowhere), { people: [nowhere, mgr] }).map(flags), [['lapsed', false, true, true, true]]);
    // The manager's own switch, then no manager: no copy.
    const mgrOff = { ...mgr, profile: { ...mgr.profile, notificationPrefs: { managerAlerts: { enabled: false } } } };
    assert.deepEqual(plan(lapsed('org_a', 9, rep), { people: [rep, mgrOff] }).map(flags), [['lapsed', true, true, false, false]]);
    // Each alert's rules priced by its own event, as the org's turn read them.
    const asked = [];
    plan(lapsed('org_a', 10, rep), { rulesOf: (ev) => { asked.push(ev); return 7_000; } });
    assert.deepEqual(asked, ['opportunity.close_lapsed']);
    // Never planned: another org's deal, an inactive owner, a closed deal, an unowned one, an owner not due this hour.
    assert.deepEqual(plan(lapsed('org_b', 1, rep)), [], 'another org\'s deal');
    assert.deepEqual(plan(lapsed('org_a', 11, rep), { people: [{ ...rep, active: false }] }), []);
    assert.deepEqual(plan(lapsed('org_a', 12, rep, { stage: 'Closed Won' })), []);
    assert.deepEqual(plan(lapsed('org_a', 13, rep, { ownerId: null })), []);
    const later = { ...rep, profile: { ...rep.profile, alertTime: '15:00' } };
    assert.deepEqual(plan(lapsed('org_a', 14, later), { people: [later] }), []);
});

// ── AS2 the arithmetic ────────────────────────────────────────────────────────────────────────────────────────────────
test('AS2 §0.348: each step\'s worst case from the sends\' own bounds; an org\'s share; the order; the words', () => {
    assert.deepEqual([DB_STEP_MS, MAIL_TIMEOUT_MS, SMS_TIMEOUT_MS, SLACK_TIMEOUT_MS], [1_000, 5_000, 5_000, 4_000]);
    assert.deepEqual({ ...AS.ACTION_MS }, { create_task: (MERGE_HOPS + 6) * 1_000, send_email: 7_000, webhook: DELIVERY_TIMEOUT_MS, send_slack: 5_000, update_field: 1_000 });
    assert.equal(AS.actionMs({ type: 'nonsense' }), 0, 'an unknown action is skipped with no statement');
    assert.equal(AS.actionMs({ type: 'hasOwnProperty' }), 0, 'never a property of the object itself');
    assert.equal(AS.ruleChainMs({ actions: [{ type: 'webhook' }, { type: 'send_email' }] }), DELIVERY_TIMEOUT_MS + 7_000 + 1_000, 'a chain: its actions one after another, then its run log');
    assert.equal(AS.rulesMs([]), 1_000, 'no rule: the read alone');
    assert.equal(AS.rulesMs([{ actions: [{ type: 'update_field' }] }, { actions: [{ type: 'webhook' }, { type: 'update_field' }] }]), 1_000 + DELIVERY_TIMEOUT_MS + 2_000, 'the rules at once: the costliest chain');
    assert.equal(AS.RULE_FLOOR_MS, 2_000 + Math.max(...Object.values(AS.ACTION_MS)));
    assert.equal(AS.followMs({ mailsManager: true, textsManager: true }), 10_000);
    assert.equal(AS.followMs({ mailsManager: true }), 5_000);
    assert.equal(AS.followMs({}), 0);
    const deal = { kind: 'deal', mailsRep: true, textsRep: true, mailsManager: true, textsManager: true, rulesMs: 3_000 };
    assert.equal(AS.itemCostMs(deal), 5_000 + 5_000 + 1_000 + 5_000 + 3_000 + 10_000);
    assert.equal(AS.itemCostMs({ kind: 'deal' }), 1_000 + 5_000 + AS.RULE_FLOOR_MS, 'nothing sent but the log, the post and the rules — unpriced rules at the floor');
    // The rules' gate: their worst case, never past the floor — the engine asks each action for its own room as it comes.
    assert.equal(AS.rulesGateMs({ rulesMs: 24_000 }), AS.RULE_FLOOR_MS);
    assert.equal(AS.rulesGateMs({ rulesMs: 3_000 }), 3_000);
    assert.equal(AS.itemCostMs({ ...deal, rulesMs: 24_000 }), 5_000 + 5_000 + 1_000 + 5_000 + AS.RULE_FLOOR_MS + 10_000, 'two create_tasks priced at the floor, not 24 s');
    assert.equal(AS.itemCostMs({ kind: 'task', rulesMs: 40_000 }), 1_000 + AS.RULE_FLOOR_MS);
    assert.equal(AS.TURN_READS_MS, 6_000, 'people, rules, deals, activities, tasks, stages');
    assert.equal(AS.itemCostMs({ kind: 'task', rulesMs: 2_000 }), 3_000);
    assert.equal(AS.itemCostMs({ kind: 'renewal' }), 6_000, 'planned only for a recipient who is mailed (§0.424)');
    assert.equal(AS.itemCostMs({ kind: 'renewal-slack' }), 6_000);
    assert.throws(() => AS.itemCostMs({ kind: 'other' }), /no cost for an item of kind other/);
    assert.equal(AS.ITEM_FLOOR_MS, AS.TURN_READS_MS + 1_000 + AS.itemCostMs({ kind: 'deal', mailsRep: true, textsRep: true, mailsManager: true, textsManager: true, rulesMs: AS.RULE_FLOOR_MS }),
        'the floor holds the turn\'s own reads, the ledger read and one whole alert');
    // The share: an even split of what is left, never under one alert's worst case, never past what is left.
    assert.equal(AS.alertShareOf(720_000, 4), 180_000);
    assert.equal(AS.alertShareOf(100_000, 10), AS.ITEM_FLOOR_MS, 'the floor');
    assert.equal(AS.alertShareOf(10_000, 3), 10_000, 'never past what is left');
    assert.equal(AS.alertShareOf(50_000, 0), 50_000);
    assert.deepEqual(AS.orgOrder([['org_c', 3], ['org_b', 1], ['org_a', 3], ['org_d', 0]]), ['org_d', 'org_b', 'org_a', 'org_c'], 'fewest first, ties by id');
    const items = [{ signal: 'lapsed', n: 1 }, { signal: 'velocity', n: 2 }, { signal: 'stale', n: 3 }, { signal: 'scoreDrop', n: 4 }, { signal: 'velocity', n: 5 }];
    assert.deepEqual(AS.byRank(items).map((i) => i.n), [4, 2, 5, 1, 3], 'perishable first, each kept in its order');
    assert.deepEqual([...AS.PERISHABLE], ['scoreDrop', 'velocity']);
    assert.equal(AS.outOfTimeWords({ orgs: 2, deals: 5, tasks: 1, renewals: 0, perishable: 2 }),
        "alerts not all said for 2 org(s): their share of this hour's run ran out — 5 deal alert(s), 1 overdue task(s) and 0 renewal notice(s) not examined; 2 of the deal alerts are win-chance falls or momentum candidates, which may not come again, and the rest come again at the next pass while it is still their alert hour, else at their next alert hour");
    assert.match(AS.outOfTimeWords({ orgs: 'org_x', deals: -1, tasks: 1.5 }), /^alerts not all said for 0 org\(s\)[^;]* — 0 deal alert\(s\), 0 overdue task\(s\) and 0 renewal/, 'counts alone, never a name');
});

// ── AS3 one org's slow sends spend its own share alone ───────────────────────────────────────────────────────────────
test('AS3 §0.348: an org whose sends are slow stops at its share, said; the org after it still gets every alert — fewest first, an even split', async () => {
    // Org S: three alerts, each mail taking 35 s (past its 5 s bound — the clock is the test's); org F: four, each 6 s. The
    // run: 160 s. S goes first (fewer — though the first read meets F's deals first), with half: 80 s. Two mails, 70 s; 10 s
    // left is room for the third's ledger read, not for its worst case (12 s). F has the 90 s left.
    const rS = person('org_s', 'rep'), rF = person('org_f', 'rep');
    const deals = [1, 2, 3, 4].map((n) => lapsed('org_f', n, rF)).concat([1, 2, 3].map((n) => lapsed('org_s', n, rS)));
    let t = 0;
    const x = await run({ users: [rS, rF], opportunities: deals, activities: workedYesterday(deals) },
        { clock: () => t, budgetMs: 160_000, hook: ({ to }) => { t += to === rS.email ? 35_000 : 6_000; } });
    assert.deepEqual([mailsTo(x.sent, rS), mailsTo(x.sent, rF)], [2, 4], 'S: two of three; F: all four');
    assert.equal(x.status, 500);
    assert.deepEqual([x.body.orgs, x.body.orgsOutOfTime, x.body.orgsNotStarted, x.body.notExamined, x.body.emailsSent], [2, 1, 0, { deals: 1, tasks: 0, renewals: 0, perishable: 0 }, 6]);
    assert.equal(x.body.error, AS.outOfTimeWords({ orgs: 1, deals: 1, tasks: 0, renewals: 0, perishable: 0 }), 'the run says it, in counts');
    assert.equal(x.sent.indexOf(`mail ${rS.email}`) >= 0 && x.sent.indexOf(`mail ${rS.email}`) < x.sent.indexOf(`mail ${rF.email}`), true, 'S first: fewer items');
    assert.deepEqual(ledger(x.ops).filter((l) => l.includes('org_s')), ['lapsed opp_org_s_1', 'lapsed opp_org_s_2'], 'the third not recorded: it comes again at the rep\'s next alert hour');
    // The same orgs, sends at their bounds: everyone said, a 200.
    t = 0;
    const fine = await run({ users: [rS, rF], opportunities: deals, activities: workedYesterday(deals) }, { clock: () => t, budgetMs: 160_000, hook: () => { t += 5_000; } });
    assert.deepEqual([fine.status, mailsTo(fine.sent, rS), mailsTo(fine.sent, rF), fine.body.orgsOutOfTime, fine.body.error], [200, 3, 4, 0, undefined]);
});

// ── AS4 / AS5 what may have gone ─────────────────────────────────────────────────────────────────────────────────────
test('AS4 §0.348: the rep\'s email that gets no answer leaves no ledger row (the alert goes again); the manager\'s copy that gets none is counted, never resent, and their text still tried', async () => {
    const rep = person('org_a', 'rep');
    const mgr = person('org_a', 'mgr', 'Manager', { managedReps: [rep.name], smsNotifications: { enabled: true, pipelineAlerts: true }, mobile: '+15550100002' });
    const deal = lapsed('org_a', 1, rep);
    const tables = { users: [rep, mgr], opportunities: [deal], activities: workedYesterday([deal]) };
    // The manager's copy: no answer in time.
    const copy = await run(tables, { hook: ({ to }) => { if (to === mgr.email) throw timedOut(); } });
    assert.deepEqual([copy.status, copy.body.mayNotHaveGone, ledger(copy.ops), copy.sent], [200, { managerEmails: 1, texts: 0 }, ['lapsed opp_org_a_1'], [`mail ${rep.email}`, 'sms +15550100002']],
        'the rep mailed, the alert recorded, the copy counted as may-not-have-gone, the manager still texted');
    assert.equal(copy.body.smsSent, 1);
    // A copy refused (a 4xx: known not sent) is no "may have gone".
    const refused = await run(tables, { hook: ({ to }) => (to === mgr.email ? { ok: false, status: 422, text: async () => 'bad address' } : null) });
    assert.deepEqual([refused.body.mayNotHaveGone, ledger(refused.ops)], [{ managerEmails: 0, texts: 0 }, ['lapsed opp_org_a_1']]);
    assert.deepEqual(refused.sent, [`mail ${rep.email}`, 'sms +15550100002'], 'the manager\'s text still goes after their email is refused (Jeff, 9 Dec: "Text anyway")');
    // The rep's email: no answer in time — nothing recorded, nothing after it sent; the next alert hour sends it again.
    const repMail = await run(tables, { hook: ({ to }) => { if (to === rep.email) throw timedOut(); } });
    assert.deepEqual([repMail.status, ledger(repMail.ops), repMail.sent, repMail.body.mayNotHaveGone], [200, [], [], { managerEmails: 0, texts: 0 }]);
    // Refused outright (state §0.424; Jeff, 15 Dec, Q68 A): counted, recorded, and everything after it goes. The next pass
    // would be refused again: until then a rep with a bad address had none of this said, every quarter hour, all week.
    const bad = await run(tables, { hook: ({ to }) => (to === rep.email ? { ok: false, status: 422, text: async () => 'bad address' } : null) });
    assert.deepEqual([bad.status, bad.body.emailsRefused, bad.body.emailsSent, ledger(bad.ops), bad.sent], [200, 1, 1, ['lapsed opp_org_a_1'], [`mail ${mgr.email}`, 'sms +15550100002']]);
    // "Too many requests" is for now alone: nothing recorded, the next pass sends it all.
    const many = await run(tables, { hook: ({ to }) => (to === rep.email ? { ok: false, status: 429, text: async () => 'slow down' } : null) });
    assert.deepEqual([many.body.emailsRefused, ledger(many.ops), many.sent], [0, [], []]);
    // Each send carries its bound.
    const signals = [];
    await run(tables, { hook: ({ kind, signal }) => { signals.push(`${kind} ${signal instanceof AbortSignal}`); } });
    assert.deepEqual(signals, ['mail true', 'mail true', 'sms true'], 'the rep\'s mail, the manager\'s mail and text: each bounded');
});

test('AS5 §0.348: a text that gets no answer in time, a 5xx or a dropped connection may have gone — counted, never resent; one refused is not counted; one sent is', async () => {
    const rep = person('org_a', 'rep', 'User', SMS_ON);
    const deal = lapsed('org_a', 1, rep);
    const tables = { users: [rep], opportunities: [deal], activities: workedYesterday([deal]) };
    const slow = await run(tables, { hook: ({ kind }) => { if (kind === 'sms') throw timedOut(); } });
    assert.deepEqual([slow.body.smsSent, slow.body.mayNotHaveGone, ledger(slow.ops)], [0, { managerEmails: 0, texts: 1 }, ['lapsed opp_org_a_1']]);
    const no = await run(tables, { hook: ({ kind }) => (kind === 'sms' ? { ok: false, status: 400, json: async () => ({ message: 'bad number' }), text: async () => 'bad number' } : null) });
    assert.deepEqual([no.body.smsSent, no.body.mayNotHaveGone.texts, ledger(no.ops)], [0, 0, ['lapsed opp_org_a_1']]);
    // A 5xx, or a dropped connection: the request may have arrived — counted, never resent (as a mail's, outcomeOfSend).
    const busy = await run(tables, { hook: ({ kind }) => (kind === 'sms' ? { ok: false, status: 503, json: async () => ({}), text: async () => 'busy' } : null) });
    assert.deepEqual([busy.body.smsSent, busy.body.mayNotHaveGone.texts], [0, 1]);
    const reset = await run(tables, { hook: ({ kind }) => { if (kind === 'sms') throw new TypeError('fetch failed'); } });
    assert.deepEqual([reset.body.smsSent, reset.body.mayNotHaveGone.texts], [0, 1]);
    const ok = await run(tables);
    assert.deepEqual([ok.body.smsSent, ok.body.mayNotHaveGone.texts], [1, 0]);
});

// ── AS6 the rules spend the share, less what follows them ─────────────────────────────────────────────────────────────
test('AS6 §0.348: a rule\'s action that no longer fits the time it was handed is skipped, said in fixed words, and so is every action after it; with no time handed, the event\'s own (§0.358)', async () => {
    const rule = (actions) => ({ id: 'r1', orgId: 'org_a', name: 'R', triggerEvent: 'opportunity.close_lapsed', conditions: [], active: true, runCount: 0, actions });
    const signals = [];
    const fire = async (actions, opts) => {
        const net = network(({ kind, signal }) => { if (kind === 'mail') signals.push(signal instanceof AbortSignal); });
        const was = globalThis.fetch;
        process.env.RESEND_API_KEY = 're_test_alerts';
        globalThis.fetch = net.fetch; G.ops = []; G.rows = (op) => (op.table === 'automations' && op.kind === 'select' ? [rule(actions)] : op.table === 'opportunities' ? [{ id: 'opp_1', orgId: 'org_a' }] : []);
        try { await dispatchAutomations('org_a', 'opportunity.close_lapsed', { id: 'opp_1', name: 'Deal', owner_id: null }, opts); } finally { globalThis.fetch = was; delete process.env.RESEND_API_KEY; }
        return G.ops.filter((o) => o.kind === 'insert' && o.table === 'automation_runs').map((o) => [o.given.status, o.given.actionsExecuted, o.given.error])[0];
    };
    const words = `skipped — ${TIME_RAN_OUT_WORDS}`;
    // A webhook needs 4 s and its step: 3 s left — skipped; the field update after it would fit, and is skipped too.
    assert.deepEqual(await fire([{ type: 'webhook', params: { url: 'https://hooks.example.com/x' } }, { type: 'update_field', params: { field: 'nextSteps', value: 'X' } }], { deadline: 3_000, clock: () => 0 }),
        ['skipped', 0, `webhook: ${words} · update_field: ${words}`]);
    // Room for the update: done; then the webhook does not fit.
    const two = await fire([{ type: 'update_field', params: { field: 'nextSteps', value: 'X' } }, { type: 'webhook', params: { url: 'https://hooks.example.com/x' } }], { deadline: 3_000, clock: () => 0 });
    assert.deepEqual([two[0], two[2]], ['partial', `webhook: ${words}`]);
    // An action needs its own worst case and its run log's step: 4.5 s is not room for a webhook (4 s + 1 s).
    assert.deepEqual(await fire([{ type: 'webhook', params: { url: 'https://hooks.example.com/x' } }], { deadline: 4_500, clock: () => 0 }), ['skipped', 0, `webhook: ${words}`]);
    // No time handed (every event's own dispatch): the event's own time (tests/awaited-work.test.mjs AW5).
    const none = await fire([{ type: 'update_field', params: { field: 'nextSteps', value: 'X' } }], undefined);
    assert.deepEqual(none.slice(0, 2), ['success', 1]);
    // A rule's mail: bounded, as ACTION_MS prices it — the job's, and since §0.358 an event's.
    const mail = [{ type: 'send_email', params: { to: 'ops@example.test', subject: 'S', body: 'B' } }];
    assert.deepEqual((await fire(mail, { deadline: 60_000, clock: () => 0 })).slice(0, 2), ['success', 1]);
    assert.deepEqual((await fire(mail, undefined)).slice(0, 2), ['success', 1]);
    assert.deepEqual(signals, [true, true], 'the job\'s rule mail and an event\'s each carry their bound');
    assert.ok(TIME_RAN_OUT_WORDS.length > 20 && !/org_|usr_|@/.test(TIME_RAN_OUT_WORDS), 'fixed words, nothing of the org');
});

test('AS7 §0.348: the job hands each deal alert\'s rules its share less the manager\'s copy that follows them — a rule that would spend the manager\'s time is skipped', async () => {
    const rep = person('org_a', 'rep');
    const mgr = person('org_a', 'mgr', 'Manager', { managedReps: [rep.name] });
    const deal = lapsed('org_a', 1, rep);
    const rules = [{ id: 'r1', orgId: 'org_a', name: 'Hook', triggerEvent: 'opportunity.close_lapsed', conditions: [], active: true, runCount: 0, actions: [{ type: 'webhook', params: { url: 'https://hooks.example.com/x' } }] }];
    // The item's worst case: mail 5 + log 1 + Slack 5 + rules (1 + 4 + 1) + the copy 5 = 22 s. A run of 23 s fits the item
    // (the test's clock stands still but at the rep's mail); the rules get the share less the copy's 5 s: 18 s. The rep's mail
    // takes 15 s (past its own bound — the clock is the test's): 3 s left, and the webhook needs 4 s and its run log.
    let t = 0;
    const x = await run({ users: [rep, mgr], opportunities: [deal], activities: workedYesterday([deal]), automations: rules },
        { clock: () => t, budgetMs: 23_000, hook: ({ to }) => { if (to === rep.email) t += 15_000; } });
    const ran = x.ops.filter((o) => o.kind === 'insert' && o.table === 'automation_runs').map((o) => [o.given.status, o.given.error]);
    assert.deepEqual(ran, [['skipped', `webhook: skipped — ${TIME_RAN_OUT_WORDS}`]], 'the rep\'s mail took 15 s: the webhook no longer fits before the copy');
    assert.equal(mailsTo(x.sent, mgr), 1, 'the manager\'s copy went');
    assert.equal(x.status, 200);
});

// ── AS8 the hour is the run's instant's ───────────────────────────────────────────────────────────────────────────────
test('AS8 §0.348: a member\'s alert hour is read at the run\'s own instant — either side of a daylight-saving change, as the tick saw it', () => {
    const rep = person('org_a', 'rep', 'User', { alertTime: '08:00', timezone: 'America/Chicago' });
    const deal = lapsed('org_a', 1, rep, { forecastedCloseDate: '2026-10-20' });
    const due = (iso) => PA.planDeals('org_a', { opps: [deal], roster: rosterOf('org_a', [rep]), avgDays: {}, actsByDeal: activitiesByDeal([{ orgId: 'org_a', opportunityId: deal.id, date: iso.slice(0, 10) }]), rulesOf: () => 1_000 }, PA.hourOf(new Date(iso))).length;
    // 31 Oct: Chicago is UTC-5, 08:00 is 13:00 UTC; 2 Nov: UTC-6, 08:00 is 14:00 UTC. The hour after it: four passes.
    assert.deepEqual([due('2026-10-31T13:00:00Z'), due('2026-10-31T14:00:00Z'), due('2026-11-02T14:00:00Z'), due('2026-11-02T13:00:00Z')], [1, 0, 1, 0]);
});

// ── AS9 an org with no time left is not started ───────────────────────────────────────────────────────────────────────
test('AS9 §0.348: a run with no time left starts no org — each counted from the first read\'s plan, perishable alerts said apart, nothing read of theirs again and nothing sent', async () => {
    const rep = person('org_a', 'rep');
    const deals = [lapsed('org_a', 1, rep), lapsed('org_a', 2, rep, { forecastedCloseDate: null, createdDate: '2026-12-03', dealScore: fell })];
    const x = await run({ users: [rep], opportunities: deals, activities: workedYesterday(deals) }, { budgetMs: 3_000 });
    assert.equal(x.status, 500);
    assert.deepEqual([x.body.orgs, x.body.orgsNotStarted, x.body.orgsOutOfTime, x.body.notExamined, x.sent], [1, 1, 0, { deals: 2, tasks: 0, renewals: 0, perishable: 1 }, []]);
    assert.equal(x.body.error, AS.outOfTimeWords({ orgs: 1, deals: 2, tasks: 0, renewals: 0, perishable: 1 }));
    assert.equal(x.ops.filter((o) => turnOf(o, 'org_a')).length, 0, 'no read of the org again');
    await assert.rejects(PA.runPipelineAlerts({ started: NaN }), /no deadline/);
    await assert.rejects(PA.runPipelineAlerts({ budgetMs: Infinity }), /no deadline/);
});

// ── AS10 each org's turn reads its own rows again ─────────────────────────────────────────────────────────────────────
test('AS10 §0.348: an org\'s turn reads its own people, deals and tasks again by its id — a deal closed, or an owner deactivated, since the first read is not alerted', async () => {
    const rep = person('org_a', 'rep');
    const deal = lapsed('org_a', 1, rep);
    const tables = { users: [rep], opportunities: [deal], activities: workedYesterday([deal]) };
    const closed = await run(tables, { refreshed: { opportunities: [{ ...deal, stage: 'Closed Won' }] } });
    assert.deepEqual([closed.status, closed.sent, ledger(closed.ops)], [200, [], []]);
    const gone = await run(tables, { refreshed: { users: [{ ...rep, active: false }] } });
    assert.deepEqual([gone.status, gone.sent, ledger(gone.ops)], [200, [], []]);
    const fine = await run(tables);
    assert.deepEqual([fine.sent, ledger(fine.ops)], [[`mail ${rep.email}`], ['lapsed opp_org_a_1']]);
    // The turn's reads: by its org (and the planned ids), never another's.
    const turn = fine.ops.filter((o) => o.kind === 'select' && ['users', 'opportunities', 'activities', 'automations'].includes(o.table) && turnOf(o, 'org_a')).map((o) => o.table);
    assert.deepEqual(turn.slice(0, 4), ['users', 'opportunities', 'activities', 'automations']);
    // The run narrowed to its orgs (a test's): another org planned nothing.
    const other = await run(tables, { orgIds: ['org_z'] });
    assert.deepEqual([other.status, other.sent, other.body.orgs], [200, [], 0]);
});

// ── AS11 an overdue task: its org's rule, as read in its turn ─────────────────────────────────────────────────────────
test('AS11 §0.348: an overdue task fires its rule only while its org\'s rule stands in the turn\'s own read', async () => {
    const rep = person('org_a', 'rep');
    const task = { id: 'task_1', orgId: 'org_a', ownerId: rep.id, title: 'Late', dueDate: '2026-12-01', completed: false };
    const rule = { id: 'r1', orgId: 'org_a', name: 'Overdue', triggerEvent: 'task.overdue', conditions: [], active: true, runCount: 0, actions: [] };
    const on = await run({ users: [rep], tasks: [task], automations: [rule] });
    assert.deepEqual([on.body.overdueFired, ledger(on.ops)], [1, ['taskOverdue task_1']]);
    const off = await run({ users: [rep], tasks: [task], automations: [rule] }, { refreshed: { automations: [] } });
    assert.deepEqual([off.status, off.body.overdueFired, ledger(off.ops)], [200, 0, []], 'the rule switched off since the first read: none');
});

// ── AS12 the wiring ───────────────────────────────────────────────────────────────────────────────────────────────────
test('AS12 §0.348 WIRING: the trigger hands the tick on; the background runs the hour at the tick\'s instant under its lease; the sends are bounded by the one figures', () => {
    const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
    const pa = read('netlify/functions/pipeline-alerts.mjs');
    assert.ok(pa.includes("export const handler = async () => dispatchJob(ALERTS_JOB, { timeoutMs: DISPATCH_TIMEOUT_MS });"));
    assert.ok(pa.includes("        await sendSms({ to: phone, body, signal: AbortSignal.timeout(SMS_TIMEOUT_MS) });"), 'a text bounded');
    assert.equal(pa.split('signal: AbortSignal.timeout(MAIL_TIMEOUT_MS)').length - 1, 2, 'a member\'s mail — a rep\'s, a renewal\'s — and the manager\'s copy');
    assert.equal(pa.split('{ deadline: run.orgEnd - followMs(it), clock: run.clock, rules: run.orgRules }').length - 1, 5, 'each deal alert\'s rules: the share less what follows');
    assert.equal(pa.split('{ deadline: run.orgEnd, clock: run.clock, rules: run.orgRules }').length - 1, 1, 'an overdue task\'s rules: the share');
    // The gates, in their order, on every item: room for the ledger read, the read, room for the item's worst case.
    const gates = ['        if (!fits(DB_STEP_MS)) return run.outOfTime(orgId, items.slice(i));\n        // Already', '        if (await wasRecentlyAlerted(orgId, it.dedupe.who, it.dedupe.id, it.dedupe.type)) {', '        if (!fits(itemCostMs(it))) return run.outOfTime(orgId, items.slice(i));'];
    assert.ok(gates.every((g) => pa.includes(g)) && gates.every((g, i) => i === 0 || pa.indexOf(gates[i - 1]) < pa.indexOf(g)));
    assert.ok(pa.includes('            run.orgEnd = Math.min(turnAt + alertShareOf(runDeadline - turnAt, order.length - i), runDeadline);'), 'each org its share of what is left, never past the run');
    const bg = read('netlify/functions/pipeline-alerts-background.mjs');
    assert.ok(bg.includes('const tick = verifyTrigger(event, process.env, Date.now(), JOB);') && bg.includes('runPipelineAlerts({ now: tick.atDate, started: tick.atMs, budgetMs: BACKGROUND_BUDGET_MS })'));
    const send = read('netlify/functions/send-sms.mjs');
    assert.ok(send.includes('export async function sendSms({ to, body, signal = undefined })') && send.includes('        ...(signal ? { signal } : {}),'), 'sendSms passes a bound on');
});

// ── AS14 no read past the share ───────────────────────────────────────────────────────────────────────────────────────
test('AS14 §0.348: an item whose ledger read no longer fits its org\'s share is not read — the turn ends, counted', async () => {
    const rep = person('org_a', 'rep');
    const deal = lapsed('org_a', 1, rep);
    // Each of the turn's own reads takes 1 s (the run's first reads, of every org, take none here): its four reads take
    // 4 s of 4.5 — room to start it, not for the deal's ledger read.
    let t = 0;
    const x = await run({ users: [rep], opportunities: [deal], activities: workedYesterday([deal]) },
        { clock: () => t, budgetMs: 4_500, onRead: (op) => { if (turnOf(op, 'org_a')) t += 1_000; } });
    assert.deepEqual([x.status, x.body.orgsNotStarted, x.body.orgsOutOfTime, x.body.notExamined.deals, x.sent], [500, 0, 1, 1, []]);
    assert.equal(x.ops.filter((o) => o.kind === 'select' && o.table === 'recommendation_log').length, 0, 'the ledger not read');
});

// ── AS15 the momentum read asks for its room ──────────────────────────────────────────────────────────────────────────
test('AS15 §0.348: a momentum candidate whose org has no room left for its stage read is not read — the turn ends, counted perishable', async () => {
    const rep = person('org_a', 'rep');
    const young = lapsed('org_a', 1, rep, { forecastedCloseDate: null, createdDate: '2026-12-01', stageHistory: [{ stage: 'A' }, { stage: 'B' }] });
    let t = 0;
    const x = await run({ users: [rep], opportunities: [young], activities: workedYesterday([young]) },
        { clock: () => t, budgetMs: 4_500, onRead: (op) => { if (turnOf(op, 'org_a')) t += 1_000; } });
    assert.deepEqual([x.status, x.body.orgsOutOfTime, x.body.notExamined], [500, 1, { deals: 1, tasks: 0, renewals: 0, perishable: 1 }]);
    assert.equal(x.ops.filter((o) => o.kind === 'select' && o.table === 'settings' && /funnelStages/.test(o.sql?.()?.text || '')).length, 0, 'the stages not read');
    // With room: read once, the deal in an early stage, its momentum said.
    t = 0;
    const said = await run({ users: [rep], opportunities: [{ ...young, stage: 'Lead' }], activities: workedYesterday([young]) }, { clock: () => t });
    assert.deepEqual([said.status, said.ops.filter((o) => o.kind === 'select' && o.table === 'settings' && /funnelStages/.test(o.sql?.()?.text || '')).length, ledger(said.ops)], [200, 1, ['velocity opp_org_a_1']]);
});

// ── AS16 already said this week ───────────────────────────────────────────────────────────────────────────────────────
test('AS16 §0.348: an alert the ledger holds this week is not sent and counts as skipped; the org\'s renewal post already made is not counted', async () => {
    const rep = person('org_a', 'rep');
    const admin = person('org_a', 'admin', 'Admin');
    const deal = lapsed('org_a', 1, rep);
    const cust = { id: 'cust_1', orgId: 'org_a', name: 'Cust', serviceAgreement: 'gold', agreementExpiry: '2026-12-20', servicePlanId: null };
    const tables = { users: [rep, admin], opportunities: [deal], activities: workedYesterday([deal]), dispatchCustomers: [cust], dispatch_customers: [cust], recommendation_log: [{ id: 'held', orgId: 'org_a' }] };
    const held = await run(tables);
    assert.deepEqual([held.status, held.sent, held.body.skipped, ledger(held.ops)], [200, [], 2, []], 'the deal and the Admin\'s notice skipped; the post not counted');
    // Nothing held: each said once.
    const fresh = await run({ ...tables, recommendation_log: [] });
    assert.deepEqual([fresh.body.skipped, fresh.sent.sort()], [0, [`mail ${admin.email}`, `mail ${rep.email}`]]);
    assert.ok(ledger(fresh.ops).includes('renewal cust_1') && ledger(fresh.ops).includes('lapsed opp_org_a_1'));
});

// ── AS17 a ledger row not written ─────────────────────────────────────────────────────────────────────────────────────
test('AS17 §0.348: an alert said whose ledger row could not be written is counted — the run a 500: it may be said again at the next pass', async () => {
    const rep = person('org_a', 'rep');
    const deal = lapsed('org_a', 1, rep);
    const net = await run({ users: [rep], opportunities: [deal], activities: workedYesterday([deal]) },
        { onRead: (op) => { if (op.kind === 'insert' && op.table === 'recommendation_log') throw new Error('TEST ledger down'); } });
    assert.deepEqual([net.status, net.sent, net.body.unrecorded], [500, [`mail ${rep.email}`], 1]);
    assert.equal(net.body.error, '1 alert(s) said but not recorded in the ledger: they may be said again at the next pass');
    const fine = await run({ users: [rep], opportunities: [deal], activities: workedYesterday([deal]) });
    assert.deepEqual([fine.status, fine.body.unrecorded], [200, 0]);
});

// ── AS18 the hour's next pass ─────────────────────────────────────────────────────────────────────────────────────────
test('AS18 §0.348: the hour\'s next pass, 15 minutes on (Jeff, 9 Dec: "Tick every 15 min"), says only what the first did not record — an org that ran out finishes, nothing said twice', async () => {
    const rS = person('org_s', 'rep'), rF = person('org_f', 'rep');
    const deals = [1, 2, 3, 4].map((n) => lapsed('org_f', n, rF)).concat([1, 2, 3].map((n) => lapsed('org_s', n, rS)));
    const held = [];   // the ledger, as the passes write it
    const tables = { users: [rS, rF], opportunities: deals, activities: workedYesterday(deals),
        recommendation_log: (op, p) => held.filter((r) => p.includes(r.orgId) && p.includes(r.opportunityId) && p.includes(r.actionType)) };
    const record = (x) => x.ops.filter((o) => o.kind === 'insert' && o.table === 'recommendation_log').forEach((o) => held.push(o.given));
    let t = 0;
    const first = await run(tables, { clock: () => t, budgetMs: 160_000, hook: ({ to }) => { t += to === rS.email ? 35_000 : 6_000; } });
    record(first);
    assert.deepEqual([first.status, mailsTo(first.sent, rS), mailsTo(first.sent, rF)], [500, 2, 4], 'the first pass: S ran out after two');
    t = 0;
    const second = await run(tables, { now: new Date('2026-12-07T14:15:00Z'), clock: () => t, budgetMs: 160_000, hook: () => { t += 5_000; } });
    record(second);
    assert.deepEqual([second.status, second.sent, second.body.skipped], [200, [`mail ${rS.email}`], 6], 'the second pass: S\'s third alone; the six said before skipped');
    assert.deepEqual(held.map((r) => r.opportunityId).sort(), [...deals.map((d) => d.id)].sort(), 'each alert recorded once');
});

test('AS13 §0.348: this file is graded by the harness', () => {
    const suites = readFileSync(new URL('scripts/mutate-import.mjs', ROOT), 'utf8').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/alert-share.test.mjs'), 'SUITES runs this file');
});
