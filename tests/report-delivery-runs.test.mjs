// tests/report-delivery-runs.test.mjs — a saved report sent to its readers (state §0.364, B11; guide §18b138 rule 4).
//
// 1. Its table is the one its owner's Reports tab draws (Jeff, Q14): the lists their GETs hand them, narrowed by the tab's
//    rule. Here the functions run for real over one small org (tests/gates/engine.mjs's fakes), each statement's WHERE read
//    and applied, so a read that asks for too much or too little shows in the table.
// 2. An owner who cannot have one, and a template, are refused in words, once a slot.
// 3. A slot is taken before anything goes out, so it is sent at most once — and given back when nothing went and nothing may have.
// 4. A save of the schedule never puts the job's stamps back as it read them; a reminder is recorded before it goes.
// The SQL itself runs on a Postgres in tests/integration/saved-reports.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, ROOT } from './gates/engine.mjs';
import { runReport, historyReportOf } from '../src/utils/reportQuery.js';
import { roleGateOf, reportDataIn } from '../src/utils/reportScope.js';
import { deliveryDue, deliveryTable, localClock } from '../src/utils/reportDelivery.js';

const G = globalThis.__gates;
const fn = (f) => import(new URL(`netlify/functions/${f}.mjs`, ROOT).href);
const { deliverReport, loadReportData } = await fn('report-deliveries');
const { invalidateRoster } = await fn('_lib');
const LISTS = ['opportunities', 'accounts', 'contacts', 'leads', 'activities'];
const handlers = Object.fromEntries(await Promise.all([...LISTS, 'saved-reports', 'report-deliveries'].map(async (f) => [f, await load(f)])));

// ── one org, and another beside it ───────────────────────────────────────────
const ORG = 'org_a', AT = new Date('2026-12-16T14:02:00Z');
const person = (key, name, role, more) => ({ id: `usr_${key}`, orgId: ORG, clerkUserId: `user_${key}`, name, role, active: true, email: `${key}@own.test`, team: '', teamId: null, profile: {}, ...more });
const peopleOf = (role, more) => [person('me', 'Me Now', role, { team: 'West', teamId: 't1', ...more }), person('mate', 'Mate', 'User', { team: 'West', teamId: 't1' }), person('far', 'Far', 'User'), person('far2', 'Far', 'User'),
    person('named', 'By Name', 'User', { team: 'West' }), person('byid', 'By Id', 'User', { team: 'Old West', teamId: 't1' }),   // on the team by its stored name alone, and by its id alone
    { ...person('b', 'Other Org', 'Admin'), orgId: 'org_b' }];
const rec = (id, owner, more) => ({ id, orgId: ORG, ownerId: owner ? `usr_${owner}` : null, createdAt: '2026-11-01 10:00:00', ...more });
const deal = (id, owner, arr, more) => rec(id, owner, { opportunityName: id, account: 'Acme', stage: 'Proposal', arr, salesRep: 'Me Old', contactIds: [], ...more });
const RECORDS = {
    opportunities: [deal('mine', 'me', 1), deal('mates', 'mate', 2, { accountId: 'a_open' }), deal('fars', 'far', 4, { accountId: 'a_far' }), deal('far2s', 'far2', 8), deal('names', 'named', 32), deal('ids', 'byid', 64), deal('open', null, 16, { accountId: 'a_far', salesRep: 'Me Now' }),
        { ...deal('theirs', 'b', 1000), orgId: 'org_b' }],
    accounts: [rec('a_me', 'me', { name: 'Mine Co' }), rec('a_open', null, { name: 'Open Co' }), rec('a_far', 'far', { name: 'Far Co' }), { ...rec('a_b', 'b', { name: 'B Co' }), orgId: 'org_b' }],
    contacts: [rec('c_open', null, { firstName: 'No', lastName: 'Body', accountId: 'a_open' }), rec('c_far', 'far', { firstName: 'Fay', lastName: 'Far', accountId: 'a_open' })],
    leads: [rec('l1', 'me', { status: 'New' }), rec('l2', 'mate', { status: 'New' }), rec('l3', 'far', { status: 'Dead' }), rec('l4', null, { status: 'New' })],
    activities: [rec('x1', 'me', { type: 'Call', date: '2026-12-01', contactId: 'c_open' }), rec('x2', 'me', { type: 'Email', date: '2026-12-02', accountId: 'a_open' }), rec('x3', 'me', { type: 'Visit', date: '2026-12-03', contactId: 'c_far' }),
        rec('x4', 'mate', { type: 'Call', date: '2026-12-04', accountId: 'a_open' }), rec('x5', 'far', { type: 'Note', date: '2026-12-05', contactId: 'c_far' }), rec('x6', 'me', { type: 'Deal', date: '2026-12-06', opportunityId: 'open' }),
        { ...rec('x7', 'b', { type: 'Call', accountId: 'a_open' }), orgId: 'org_b' }],
};

// ── a small database: each read's own WHERE applied; a report's slot and stamp as their SQL writes them ──────────────
const COLUMN = { id: 'id', org_id: 'orgId', owner_id: 'ownerId', clerk_user_id: 'clerkUserId' };
const whereOf = ({ text, params }) => {
    const at = text.indexOf(' where ');
    if (at < 0) return () => true;
    const js = text.slice(at + 7).replace(/ (order by|limit) .*$/s, '')
        .replace(/"\w+"\."(\w+)" is null/g, (_, c) => `(r[${JSON.stringify(COLUMN[c])}] == null)`)
        .replace(/"\w+"\."(\w+)" = \$(\d+)/g, (_, c, n) => `(r[${JSON.stringify(COLUMN[c])}] === p[${n - 1}])`)
        .replace(/ and /g, ' && ').replace(/ or /g, ' || ');
    assert.ok(!/"\w+"\."|undefined|\$\d/.test(js), `a WHERE this fake does not read: ${text.slice(at)}`);
    const held = new Function('r', 'p', `return ${js};`);
    return (r) => held(r, params);
};
const sameJson = (a, b) => { try { assert.deepEqual(a, b); return true; } catch { return false; } };
// tables: { users, settings, saved_reports, … }; `fails(op)` refuses a statement. An update of a report merges the JSON it
// hands over its stored schedule, where the schedule it names is the one stored and there is one.
const answering = (tables, { fails = () => false } = {}) => (op) => {
    if (fails(op)) throw new Error('TEST: refused');
    if (op.kind === 'select') return (tables[op.table] || []).filter(whereOf(op.sql()));
    if (op.kind === 'update' && op.table === 'saved_reports') {
        const { text, params } = op.sql(), where = text.slice(text.indexOf(' where '));
        const [merge, was] = params.filter((p) => typeof p === 'string' && p.startsWith('{')).map((p) => JSON.parse(p));
        const hit = tables.saved_reports.filter((r) => params.includes(r.id) && params.includes(r.orgId)
            && (!was || sameJson(r.config?.delivery, was)) && (!where.includes('jsonb_typeof') || !!r.config?.delivery));
        for (const r of hit) r.config = { ...r.config, delivery: { ...r.config.delivery, ...merge } };
        return hit;
    }
    return [];
};
const DAILY = { enabled: true, cadence: 'daily', hour: 14, minute: 0, weekday: 1, dayOfMonth: 1, timezone: 'UTC', emailTo: ['usr_me'], slack: false, lastDeliveredAt: null, lastSentAt: null, lastError: null };
const BY_OWNER = { source: 'Opportunities', dims: [{ id: 'owner' }], metrics: [{ id: 'revenue' }, { id: 'deals' }], filters: {} };
const reportRow = (def = BY_OWNER, delivery = {}, config = {}) => ({ id: 'r1', orgId: ORG, ownerId: 'user_me', name: 'Mine', ...def, config: { ...config, delivery: { ...DAILY, ...delivery } } });
const SWITCH = { unassignedDealsVisibleToReps: true };
const orgOf = (role, { extra = {}, more, report = null } = {}) => ({ ...RECORDS, users: peopleOf(role, more), saved_reports: report ? [report] : [],
    settings: [{ id: ORG, orgId: ORG, extra: { teams: [{ id: 't1', name: 'West' }], ...extra }, fiscalYearStart: '1' }, { id: 'org_b', orgId: 'org_b', extra: {}, fiscalYearStart: '7' }] });

// Mail and Slack: what left, in the order of the database's own statements; `answer(service, n)` is its status (null: none).
const sending = async (run, answer = () => 200) => {
    const real = globalThis.fetch, sent = [];
    globalThis.fetch = async (url, init) => {
        const slack = String(url).includes('hooks.slack.com'), body = JSON.parse(init.body);
        sent.push(slack ? { slack: true } : { to: [body.to].flat()[0], html: body.html });
        G.ops.push({ kind: slack ? 'slack' : 'mail', table: '' });
        const status = answer(slack ? 'slack' : 'mail', sent.length);
        if (status === null) throw new TypeError('fetch failed');
        return new Response(slack ? 'ok' : '{"id":"m"}', { status, headers: { 'Content-Type': 'application/json' } });
    };
    process.env.RESEND_API_KEY = 're_test';
    G.ops = []; G.sql = true;
    try { const out = await run(); return { out, sent, steps: G.ops.map((o) => [o.kind, o.table].filter(Boolean).join(' ')), ops: [...G.ops] }; }
    finally { globalThis.fetch = real; delete process.env.RESEND_API_KEY; G.sql = false; }
};
const deliver = (tables, trigger = 'schedule', { answer, now = AT, fails } = {}) => { G.rows = answering(tables, { fails }); return sending(() => deliverReport(structuredClone(tables.saved_reports[0]), { now, trigger }), answer); };
const cells = (html) => [...html.slice(html.indexOf('<table')).matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].map((m) => [...m[1].matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/gs)].map((c) => c[1].replace(/&#39;/g, "'").replace(/&amp;/g, '&')));

// ── 1. the owner's tab, and the email ────────────────────────────────────────
// What their Reports tab runs the same report over: each list as their GET answers it, narrowed as the tab narrows it
// (reportDataIn over roleGateOf — tests/report-scope.test.mjs draws the tab with it).
const tabTable = async (tables, role, def) => {
    G.rows = answering(tables); G.sql = true;
    const lists = {};
    for (const f of LISTS) {
        invalidateRoster();
        G.auth = { userId: 'user_me', orgId: ORG, userRole: role, managedReps: [], error: null };
        const res = await handlers[f]({ httpMethod: 'GET', headers: {}, queryStringParameters: {} });
        assert.equal(res.statusCode, 200, `${f} as ${role}`);
        lists[f] = JSON.parse(res.body)[f];
    }
    const users = tables.users.filter((u) => u.orgId === ORG), settings = { ...tables.settings[0].extra, users, fiscalYearStart: '1' };
    const data = reportDataIn({ ...lists, settings }, roleGateOf(role, { me: 'usr_me', users, teams: settings.teams }), { orgId: ORG, role });
    return deliveryTable(runReport({ ...def, ...def.filters, limit: 200 }, data, { fiscalStart: 1, today: AT }));
};
const DEFS = {
    'deals by owner': BY_OWNER,
    'deals by activities': { source: 'Opportunities', dims: [{ id: 'owner' }], metrics: [{ id: 'activities' }], filters: {} },
    accounts: { source: 'Accounts', dims: [{ id: 'owner' }], metrics: [{ id: 'accounts' }, { id: 'open_pipeline' }], filters: {} },
    leads: { source: 'Leads', dims: [{ id: 'assigned_to' }], metrics: [{ id: 'leads' }], filters: {} },
    activity: { source: 'Activity', dims: [{ id: 'rep' }], metrics: [{ id: 'activities' }], filters: {} },
    "an account's history": historyReportOf('Account', { id: 'a_open', name: 'Open Co' }),
    "another's account's history": historyReportOf('Account', { id: 'a_far', name: 'Far Co' }),
    "a contact's history": historyReportOf('Contact', { id: 'c_open', name: 'No Body' }),
};
for (const role of ['Admin', 'Manager', 'Dispatcher', 'User', 'ReadOnly']) test(`${role}: the email's table is the one their own Reports tab draws, for every kind of report, the unassigned-deals switch on and off — RUN`, async () => {
    let drawn = 0;
    for (const extra of [{}, SWITCH]) for (const [what, def] of Object.entries(DEFS)) {
        const tables = orgOf(role, { extra, report: reportRow(def) });
        const want = await tabTable(tables, role, def);
        const { out, sent } = await deliver(tables, 'manual');
        assert.deepEqual([out.ok, sent.length], [true, 1], `${what}: ${JSON.stringify(out.errors)}`);
        assert.deepEqual(cells(sent[0].html), [want.header, ...want.body, ...(want.totals ? [want.totals] : [])], `${what}, ${JSON.stringify(extra)}`);
        if (want.body.length) drawn++;
        assert.ok(!cells(sent[0].html).flat().join().includes('@'), `${what}: no address in the table`);
    }
    assert.ok(drawn >= 12, `${role}: tables drawn ${drawn}`);
});

const held = async (role, def = BY_OWNER, extra) => cells((await deliver(orgOf(role, { extra, report: reportRow(def) }), 'manual')).sent[0].html).slice(1);
test("who each role's email holds, in words: an Admin and a Dispatcher the whole org, a Manager their team and themselves, a rep their own — a renamed owner by the name they have now, another org's rows never — RUN", async () => {
    const by = async (...a) => Object.fromEntries((await held(...a)).map((r) => [r[0], r[2]]));
    const ORG_WIDE = { 'Me Now': '1', Mate: '1', 'Far (member 1 of 2 of this name)': '1', 'Far (member 2 of 2 of this name)': '1', 'By Name': '1', 'By Id': '1', Unassigned: '1', Total: '7' };
    assert.deepEqual([await by('Admin'), await by('Dispatcher')], [ORG_WIDE, ORG_WIDE], "REGRESSION: a Dispatcher's held their own rows alone");
    assert.deepEqual(await by('Manager'), { 'Me Now': '1', Mate: '1', 'By Name': '1', 'By Id': '1', Total: '4' }, "REGRESSION: a Manager's held the whole org, or left out a rep whose team is stored by its name alone, or by its id");
    for (const role of ['User', 'ReadOnly']) assert.deepEqual([await by(role), await by(role, BY_OWNER, SWITCH)], [{ 'Me Now': '1', Total: '1' }, { 'Me Now': '1', Total: '1' }], `${role}: an unassigned deal is nobody's`);
});

test('a rep\'s log stands on an account or contact their own lists hold, an unassigned one too, and on no colleague\'s — RUN', async () => {
    const types = async (def, extra) => (await held('User', def, extra)).filter((r) => r[0] !== 'Total').map((r) => r[1]).sort();
    assert.deepEqual(await types(DEFS["an account's history"]), ['Call', 'Email'], 'REGRESSION: her call with an unassigned contact left out of the account it stands on');
    assert.deepEqual([await types(DEFS["another's account's history"]), await types(DEFS["another's account's history"], SWITCH)], [[], ['Deal']], 'a log on an unassigned deal: where the Admin lets reps see those');
});

test('a delivery reads the lists its report needs and no other — RUN', async () => {
    const reads = async (def) => (await deliver(orgOf('User', { report: reportRow(def) }), 'manual')).steps.filter((s) => s.startsWith('select')).map((s) => s.slice(7)).sort();
    assert.deepEqual(await reads(BY_OWNER), ['opportunities', 'settings', 'users'], 'REGRESSION: every list, for every report');
    assert.deepEqual([await reads(DEFS['deals by activities']), await reads(DEFS.leads), await reads(DEFS.accounts), await reads(DEFS.activity)],
        [['activities', 'opportunities', 'settings', 'users'], ['leads', 'settings', 'users'], ['accounts', 'opportunities', 'settings', 'users'], ['activities', 'settings', 'users']]);
    assert.deepEqual(await reads(DEFS["a contact's history"]), ['accounts', 'activities', 'contacts', 'opportunities', 'settings', 'users']);
});

test('the engine is handed the members a screen holds: the org\'s, with no address and no sign-in id — RUN', async () => {
    const tables = orgOf('Admin');
    G.rows = answering(tables); G.sql = true;
    try {
        const { settings } = await loadReportData(ORG, tables.users[0]);
        assert.deepEqual(settings.users.map((u) => u.id), ['usr_me', 'usr_mate', 'usr_far', 'usr_far2', 'usr_named', 'usr_byid']);
        assert.ok(!/@|user_/.test(JSON.stringify(settings.users)), JSON.stringify(settings.users));
    } finally { G.sql = false; }
});

// ── 2. refused ───────────────────────────────────────────────────────────────
const TEMPLATE = 'This report is a template — it opens in Reports and cannot be sent on a schedule.';
const REFUSALS = [
    ['a deactivated owner', 'Admin', { active: false }, {}, /not an active member/],
    ['an owner not on the roster', 'Admin', { clerkUserId: 'user_gone' }, {}, /roster/],
    ['a Technician', 'Technician', {}, {}, /Technician/],
    ['a template', 'Admin', {}, { templateId: 't3' }, /is a template/],
];
for (const [who, role, more, config, words] of REFUSALS) test(`${who}: nothing is read of the records or sent, the reason said — on the schedule and in the log, once a slot; a Send now in its answer alone — RUN`, async () => {
    const made = () => orgOf(role, { more, report: reportRow(BY_OWNER, {}, config) });
    const now = await deliver(made(), 'manual');
    assert.deepEqual([now.out.ok, now.out.errors.length, now.sent], [false, 1, []]);
    assert.match(now.out.errors[0], words);
    assert.ok(now.steps.every((s) => s === 'select users'), now.steps.join());
    const tables = made(), run = await deliver(tables);
    assert.deepEqual([run.out.errors, !!run.out.taken, run.sent.length, run.steps.includes('select opportunities')], [now.out.errors, false, 0, false]);
    const log = run.ops.filter((o) => o.kind === 'insert');
    assert.equal(log.length, 1);
    assert.deepEqual([log[0].given.action, log[0].given.orgId, log[0].given.entityId], ['report_delivery.failed', ORG, 'r1']);
    assert.match(log[0].given.detail, words);
    const stored = tables.saved_reports[0].config;
    assert.deepEqual([stored.delivery.lastError, stored.delivery.lastRunAt, stored.delivery.lastSentAt, stored.templateId], [now.out.errors[0], AT.toISOString(), null, config.templateId]);
    assert.equal(deliveryDue(stored.delivery, new Date('2026-12-16T14:07:00Z')).due, false, "not said again by the window's next run");
    const changed = made(), late = structuredClone(changed.saved_reports[0]);
    changed.saved_reports[0].config.delivery.hour = 15;
    G.rows = answering(changed);
    const moved = await sending(() => deliverReport(late, { now: AT }));
    assert.deepEqual([moved.out.taken, moved.steps.filter((s) => s.startsWith('insert'))], [true, []], 'a schedule changed since: nothing said of it');
});

// ── 3. the slot ──────────────────────────────────────────────────────────────
const job = async (tables, { rows, ...opts } = {}) => {
    process.env.JOBS_ENABLED = 'true';
    G.rows = rows || answering(tables, opts); G.auth = null;
    try { const r = await sending(() => handlers['report-deliveries']({ httpMethod: 'POST', headers: {} }), opts.answer); const { at, ...body } = JSON.parse(r.out.body); return { ...r, status: r.out.statusCode, body }; }
    finally { delete process.env.JOBS_ENABLED; }
};
// The job reads its own clock: a schedule due now, in a zone where now is far from midnight.
const dueNow = () => { const t = new Date(), timezone = t.getUTCHours() >= 2 && t.getUTCHours() <= 21 ? 'UTC' : 'Asia/Tokyo'; const { hour, minute } = localClock(t, timezone); return { hour, minute, timezone }; };
const writes = (steps) => steps.filter((s) => !s.startsWith('select'));

test('a scheduled run: everything read and worked out, the slot taken, then the mail, then the stamp and the log — RUN', async () => {
    const tables = orgOf('Admin', { report: reportRow() });
    const { out, steps, sent } = await deliver(tables);
    assert.deepEqual([out.ok, sent.map((m) => m.to)], [true, ['me@own.test']]);
    assert.deepEqual(writes(steps).slice(0, 4), ['update saved_reports', 'mail', 'update saved_reports', 'insert audit_log']);
    assert.ok(steps.includes('select opportunities') && steps.lastIndexOf('select opportunities') < steps.indexOf('update saved_reports'), 'a read that fails takes no slot');
    const d = tables.saved_reports[0].config.delivery, iso = AT.toISOString();
    assert.deepEqual([d.lastRunAt, d.lastDeliveredAt, d.lastSentAt, d.lastError], [iso, iso, iso, null]);
    // A Send now takes none, and moves no day's schedule: an 11:29 Send now made a 12:00 daily "already delivered" (15 Sep).
    const now = orgOf('Admin', { report: reportRow() });
    const press = await deliver(now, 'manual'), after = now.saved_reports[0].config.delivery;
    assert.deepEqual([writes(press.steps)[0], after.lastSentAt, after.lastDeliveredAt, after.lastRunAt ?? null], ['mail', iso, null, null]);
    assert.equal(deliveryDue(after, AT).due, true, 'the day is still owed');
});

test('two runs at once over one slot: one claim, one mail — RUN', async () => {
    const tables = orgOf('Admin', { report: reportRow() });
    const row = structuredClone(tables.saved_reports[0]);
    G.rows = answering(tables);
    const { out, sent } = await sending(() => Promise.all([deliverReport(structuredClone(row), { now: AT }), deliverReport(structuredClone(row), { now: new Date(+AT + 900) })]));
    assert.deepEqual([out.map((r) => !!r.taken).sort(), sent.length, out.filter((r) => r.ok).length], [[false, true], 1, 1]);
});

test('a schedule changed, or taken off, after the run read it: nothing goes out on the old one, and nothing of the change is undone — RUN', async () => {
    for (const change of [(d) => { d.emailTo = []; d.slack = true; }, (d) => { d.enabled = false; }, (d) => { d.hour = 9; }]) {
        const tables = orgOf('Admin', { report: reportRow() }), row = structuredClone(tables.saved_reports[0]);
        change(tables.saved_reports[0].config.delivery);
        const now = structuredClone(tables.saved_reports[0].config);
        G.rows = answering(tables);
        const { out, sent } = await sending(() => deliverReport(row, { now: AT }));
        assert.deepEqual([out.taken, sent.length, tables.saved_reports[0].config], [true, 0, now], String(change));
    }
    // Between the slot and the stamp: the mail has gone; a change stays, a schedule taken off stays off, the rest of the config stands.
    const during = async (change) => {
        const tables = orgOf('Admin', { report: reportRow(BY_OWNER, {}, { note: 'kept' }) });
        const { sent } = await deliver(tables, 'schedule', { answer: () => { change(tables.saved_reports[0].config); return 200; } });
        assert.equal(sent.length, 1);
        return tables.saved_reports[0].config;
    };
    const moved = await during((c) => { c.delivery.hour = 9; });
    assert.deepEqual([moved.delivery.hour, moved.delivery.lastSentAt, moved.note], [9, AT.toISOString(), 'kept']);
    assert.deepEqual(await during((c) => { delete c.delivery; }), { note: 'kept' });
});

const NEXT = new Date('2026-12-16T14:07:00Z');
const slackOn = { extra: { slackConfig: { webhookUrl: 'https://hooks.slack.com/services/T0/B0/abc' } } };
const tried = async (delivery, answer, org = {}) => {
    const tables = orgOf('Admin', { ...org, report: reportRow(BY_OWNER, delivery) });
    const { out, sent, ops } = await deliver(tables, 'schedule', { answer });
    const d = tables.saved_reports[0].config.delivery;
    return { again: deliveryDue(d, NEXT).due, d, out, sent: sent.length, log: ops.find((o) => o.kind === 'insert' && o.table === 'audit_log').given.detail };
};
test("a mail known not to have gone gives the slot back, so the window's next run tries again; one that may have gone keeps it — RUN", async () => {
    for (const status of [400, 422, 429]) { const r = await tried({}, () => status); assert.deepEqual([r.again, r.d.lastRunAt ?? null, r.d.lastDeliveredAt, r.out.ok], [true, null, null, false], `REGRESSION: one ${status} lost the report its day`); assert.ok(r.d.lastError, 'and it is said'); assert.equal(r.d.lastSentAt, null, 'REGRESSION: "Last sent" over a report that never went'); assert.match(r.log, new RegExp(`^Not sent: email to Me Now: .*${status}`), 'the log says why'); }
    for (const status of [500, 503, null]) { const r = await tried({}, () => status); assert.deepEqual([r.again, r.d.lastRunAt, r.d.lastSentAt, r.sent], [false, AT.toISOString(), null, 1], `${status}: it may have gone, so it does not go again`); }
    // Given back as it was before this run: an earlier day's, kept.
    const earlier = '2026-12-15T14:00:10.000Z', { d } = await tried({ lastRunAt: earlier, lastSentAt: earlier }, () => 422);
    assert.deepEqual([d.lastRunAt, d.lastSentAt], [earlier, earlier]);
});

test('a Slack post likewise; of several, any that went or may have keeps the slot — RUN', async () => {
    const post = { emailTo: [], slack: true };
    assert.deepEqual([(await tried(post, () => 404, slackOn)).again, (await tried(post, () => 200)).again, (await tried(post, () => 500, slackOn)).again, (await tried(post, () => null, slackOn)).again], [true, true, false, false], 'refused, not connected, a server error, no answer');
    const both = { emailTo: ['usr_me', 'usr_mate'], slack: true };
    assert.equal((await tried(both, (what, n) => (n === 1 ? 500 : what === 'slack' ? 404 : 422), slackOn)).again, false, 'the first may have gone');
    assert.equal((await tried(both, (what) => (what === 'slack' ? null : 422), slackOn)).again, false, 'the post may have');
    assert.equal((await tried(both, (what) => (what === 'slack' ? 404 : 422), slackOn)).again, true, 'all refused');
    const some = await tried(both, (what, n) => (n === 1 ? 200 : what === 'slack' ? 404 : 422), slackOn);
    assert.deepEqual([some.again, some.d.lastDeliveredAt, some.d.lastSentAt], [false, AT.toISOString(), AT.toISOString()], 'one went');
    assert.match(some.log, /^Sent to Me Now — 7 rows$/);
    assert.match((await tried(both, () => 200, slackOn)).log, /^Sent to Me Now, Mate, Slack — 7 rows$/, 'the log names the post too');
});

test('a chosen recipient who is no active member with an address is sent nothing — RUN', async () => {
    const off = orgOf('Admin', { report: reportRow(BY_OWNER, { emailTo: ['usr_mate', 'usr_far', 'usr_b'] }) });
    Object.assign(off.users.find((u) => u.id === 'usr_mate'), { active: false });
    off.users.find((u) => u.id === 'usr_far').email = 'usr_far@placeholder.local';
    const none = await deliver(off);
    assert.deepEqual([none.sent, none.out.errors.length], [[], 1], "REGRESSION: a deactivated member, a placeholder address, or another org's member");
    // One whose address is no one address is named as not sent, the address never shown; the others get theirs (state §0.430).
    const list = orgOf('Admin', { report: reportRow(BY_OWNER, { emailTo: ['usr_me', 'usr_mate'] }) });
    list.users.find((u) => u.id === 'usr_mate').email = 'mate@x.test, two@x.test';
    const part = await deliver(list);
    assert.deepEqual([part.sent.length, part.out.sent.email, part.out.errors], [1, ['Me Now'], ['email to Mate: The address is not one email address that reaches someone']], 'REGRESSION: a chosen reader dropped without a word');
});

test('a stamp that fails after the send: the run a 500, and the retry sends nothing twice; until it is stamped the schedule says the run did not finish — RUN', async () => {
    const tables = orgOf('Admin', { report: reportRow(BY_OWNER, dueNow()) });
    let updates = 0;
    const first = await job(tables, { fails: (op) => op.kind === 'update' && op.table === 'saved_reports' && ++updates === 2 });
    const d = tables.saved_reports[0].config.delivery;
    assert.deepEqual([first.status, first.body.threw, first.sent.length, d.lastDeliveredAt], [500, 1, 1, null]);
    assert.match(d.lastError, /did not finish/);
    const again = await job(tables);
    assert.deepEqual([again.status, again.body.due, again.sent.length], [200, 0, 0], 'REGRESSION: a failed stamp sent the report a second time');
});

test('the job: a slot another run holds is counted taken, never failed; a report refused is failed, the run a 200 — RUN', async () => {
    const tables = orgOf('Admin', { report: reportRow(BY_OWNER, dueNow()) });
    // The list the job read is a moment old: another run has taken the slot since.
    const stale = structuredClone(tables.saved_reports[0]), read = answering(tables);
    tables.saved_reports[0].config.delivery.lastRunAt = new Date().toISOString();
    const held2 = await job(tables, { rows: (op) => (op.kind === 'select' && op.table === 'saved_reports' ? [stale] : read(op)) });
    assert.deepEqual([held2.status, held2.body, held2.sent.length], [200, { reports: 1, due: 1, sent: 0, failed: 0, taken: 1, threw: 0 }, 0]);
    const off = await job(orgOf('Admin', { more: { active: false }, report: reportRow(BY_OWNER, dueNow()) }));
    assert.deepEqual([off.status, off.body.failed, off.body.taken, off.sent.length], [200, 1, 0, 0]);
});

test("deliveryDue: a slot taken is not due again in its window; the next day's is, and so is a time moved later the same day", () => {
    const at = (s, day = 16) => new Date(`2026-12-${day}T${s}Z`);
    const due = (now, lastRunAt, more) => deliveryDue({ ...DAILY, ...more, lastRunAt: lastRunAt && lastRunAt.toISOString() }, now).due;
    assert.deepEqual([due(at('14:00:30'), null), due(at('14:05:00'), at('14:00:30')), due(at('14:14:59'), at('14:00:00')), due(at('14:00:59'), at('14:00:01'))], [true, false, false, false]);
    assert.deepEqual([due(at('14:20:00'), at('14:00:00'), { minute: 18 }), due(at('14:01:00', 17), at('14:00:30')), due(at('14:04:00'), at('13:59:59'))], [true, true, true]);
    // In a zone of its own, on the half hour.
    assert.deepEqual([due(at('14:03:00'), at('14:00:10'), { hour: 19, minute: 30, timezone: 'Asia/Kolkata' }), due(at('14:03:00'), at('13:59:50'), { hour: 19, minute: 30, timezone: 'Asia/Kolkata' })], [false, true]);
    assert.equal(deliveryDue(DAILY, at('14:05:00')).due, true, 'a schedule stored before this has no such stamp');
    assert.equal(deliveryDue({ ...DAILY, lastRunAt: 'not a time' }, at('14:05:00')).due, true, 'nor one that cannot be read, which stops no other report');
});

test('deliveryDue: the night the clocks go back, a time that comes twice is one slot; one moved later the same day is still another', () => {
    const CHICAGO = { hour: 1, minute: 30, timezone: 'America/Chicago' }, ran = '2026-11-01T06:30:05Z';   // 01:30, the first time
    const due = (now, more) => deliveryDue({ ...DAILY, ...CHICAGO, lastRunAt: ran, ...more }, new Date(now)).due;
    assert.deepEqual([due('2026-11-01T06:35:00Z'), due('2026-11-01T07:30:00Z')], [false, false], 'REGRESSION: a report that may have gone went again an hour later');
    assert.deepEqual([due('2026-11-01T07:46:00Z', { minute: 45 }), due('2026-11-01T07:30:00Z', { lastRunAt: '2026-10-31T06:30:05Z' }), due('2026-11-02T07:30:00Z')], [true, true, true], 'moved later; the day before; the next day');
    assert.deepEqual(['weekly', 'monthly'].map((cadence) => due('2026-12-01T07:30:00Z', { cadence, weekday: 2 })), [true, true], 'the same day of another month');
});

test("deliveryDue: a slot's day is the day in its own zone — a window that crosses midnight in UTC is still one slot; a run the evening before is another day's", () => {
    const at = (now, more) => deliveryDue({ ...DAILY, ...more }, new Date(now));
    const CHICAGO = { hour: 17, minute: 55, timezone: 'America/Chicago' }, AUCKLAND = { hour: 12, minute: 58, timezone: 'Pacific/Auckland' };
    // 17:55 in Chicago is 23:55 UTC; the run five minutes on is the next day in UTC. 12:58 in Auckland likewise.
    assert.deepEqual(at('2026-12-17T00:00:04Z', { ...CHICAGO, lastRunAt: '2026-12-16T23:55:04.000Z' }), { due: false, reason: 'already run at this time' }, 'REGRESSION: sent twice in one slot');
    assert.deepEqual(at('2026-12-17T00:02:04Z', { ...AUCKLAND, lastRunAt: '2026-12-16T23:58:04.000Z' }), { due: false, reason: 'already run at this time' }, 'REGRESSION: sent twice in one slot');
    // 00:00:04 UTC on the 16th is 18:00 on the 15th in Chicago: the 16th's 17:55 is a slot of its own, though both are the 16th in UTC.
    assert.deepEqual(at('2026-12-16T23:57:00Z', { ...CHICAGO, lastRunAt: '2026-12-16T00:00:04.000Z' }), { due: true, reason: 'due' }, "REGRESSION: a day's report not sent");
    assert.deepEqual(at('2026-12-16T23:59:00Z', { ...AUCKLAND, lastRunAt: '2026-12-16T00:02:04.000Z' }), { due: true, reason: 'due' }, "REGRESSION: a day's report not sent");
});

// ── 4. the saves ─────────────────────────────────────────────────────────────
const save = async (method, body, stored) => {
    invalidateRoster();
    G.auth = { userId: 'user_me', orgId: ORG, userRole: 'User', managedReps: [], error: null };
    G.ops = []; G.sql = true;
    G.rows = (op) => (op.table === 'users' ? peopleOf('User').filter((u) => u.orgId === ORG) : op.table !== 'saved_reports' ? [] : op.kind === 'select' ? (stored ? [stored] : []) : [{ id: body.id, name: 'x', config: stored?.config || {} }]);
    try {
        const res = await handlers['saved-reports']({ httpMethod: method, headers: {}, queryStringParameters: {}, body: JSON.stringify(body) });
        const w = G.ops.find((o) => ['update', 'insert'].includes(o.kind) && o.table === 'saved_reports');
        return { status: res.statusCode, body: JSON.parse(res.body), wrote: w ? w.sql() : null };
    } finally { G.sql = false; }
};
const ON = { enabled: true, cadence: 'daily', slack: true };

test('a schedule for a template is refused in words, nothing written — made, set, or on a report turned into one; off, taken off, or a save that names no schedule is taken — RUN', async () => {
    const template = () => reportRow(BY_OWNER, {}, { templateId: 't3' });
    for (const [method, body, stored] of [['POST', { id: 'r2', config: { templateId: 't3' }, delivery: ON }, null], ['PUT', { id: 'r1', delivery: ON }, template()], ['PUT', { id: 'r1', delivery: ON, config: { templateId: 't3' } }, reportRow()]]) {
        const r = await save(method, body, stored);
        assert.deepEqual([r.status, r.body, r.wrote], [400, { error: TEMPLATE, field: 'delivery' }, null], JSON.stringify(body));
    }
    for (const body of [{ delivery: { ...ON, enabled: false } }, { delivery: null }, { name: 'New name' }]) { const r = await save('PUT', { id: 'r1', ...body }, template()); assert.deepEqual([r.status, !!r.wrote], [200, true], JSON.stringify(body)); }
    for (const [method, body, stored] of [['PUT', { id: 'r1', delivery: ON }, reportRow()], ['POST', { id: 'r2', delivery: ON }, null], ['POST', { id: 'r2', config: { templateId: 't3' } }, null]]) assert.ok((await save(method, body, stored)).status < 300, 'a report of its own, and a template on no schedule');
});

test("a save keeps the job's stamps as the row holds them when it is written, never as it read them or as a body names them — RUN", async () => {
    const iso = '2026-12-15T14:00:00.000Z', stamps = { lastRunAt: iso, lastSentAt: iso, lastDeliveredAt: iso, lastError: 'old' };
    const { text, params } = (await save('PUT', { id: 'r1', config: { extra: 1 }, delivery: { ...ON, lastRunAt: '2031-01-01T00:00:00.000Z' } }, reportRow(BY_OWNER, stamps, { note: 'kept' }))).wrote;
    for (const key of Object.keys(stamps)) assert.ok(text.includes(`->'${key}'`), `${key}: the row's own, in the write`);
    const config = JSON.parse(params.find((p) => String(p).startsWith('{') && String(p).includes('"delivery"')));
    assert.deepEqual([config.note, config.extra, config.delivery.lastRunAt, config.delivery.slack], ['kept', 1, iso, true], 'the rest as read, the body\'s keys over it; a body moves no stamp');
    const made = (await save('POST', { id: 'r2', delivery: { ...ON, lastRunAt: '2031-01-01T00:00:00.000Z' } }, null)).wrote;
    assert.ok(!JSON.stringify(made.params).includes('2031'), 'a body sets no stamp');
    const off = (await save('PUT', { id: 'r1', delivery: null }, reportRow(BY_OWNER, stamps, { note: 'kept' }))).wrote;
    assert.ok(!off.text.includes('lastRunAt') && !JSON.stringify(off.params).includes('lastRunAt') && JSON.stringify(off.params).includes('kept'), 'a schedule taken off leaves none');
});

test('a save that names no schedule writes none: a rename or a share leaves the config alone, a config\'s own keys go over the one the row holds — RUN', async () => {
    // It wrote the schedule as it had read it, so one turned off or taken off in between came back, its stamps gone, and went again.
    const stored = () => reportRow(BY_OWNER, { lastError: 'email to rep@own.test: refused' }, { note: 'kept' });
    for (const body of [{ name: 'Renamed' }, { isShared: true }, { name: 'Built', config: null }, { config: {} }, { config: { delivery: ON } }]) for (const row of [stored(), { ...stored(), config: null }]) {
        const r = await save('PUT', { id: 'r1', ...body }, row);
        assert.deepEqual([r.status, / set .*"config" = /s.test(r.wrote.text), /cadence/.test(JSON.stringify(r.wrote.params))], [200, false, false], `REGRESSION: ${JSON.stringify(body)} wrote the schedule it had read`);
        assert.ok(!JSON.stringify(r.body).includes('@'), 'an address in old words is never answered');
    }
    const { text, params } = (await save('PUT', { id: 'r1', config: { extra: 1, delivery: ON } }, stored())).wrote;
    const set = / "config" = (.*?)(?:, "\w+" = | where )/s.exec(text)[1];
    assert.ok(set.includes('"saved_reports"."config" else') && set.includes('||'), `over the row's own: ${set}`);
    assert.deepEqual([JSON.parse(params[/\|\| \$(\d+)/.exec(set)[1] - 1]), /kept|cadence/.test(JSON.stringify(params))], [{ extra: 1 }, false], 'the keys named, and no other');
});

// The config a save writes, as Postgres would work it out from the statement drizzle renders, over the row as it stands when
// it is written: a reader of the few forms these saves use, anything else refused. JSON is { j }, SQL null undefined.
const setConfigOf = ({ text, params }, stored) => {
    const set = / "config" = (.*?)(?:, "\w+" = \$\d+)* where /s.exec(text)?.[1];
    assert.ok(set, `a save that writes the config: ${text}`);
    const toks = [...set.matchAll(/\s*('(?:[^']|'')*'|"\w+"\."\w+"|\$\d+|->|\|\||::|[-(),=]|\w+)/gy)].map((m) => m[1]);
    assert.equal(toks.join('').length, set.replace(/\s/g, '').length, `a token this reader does not know: ${set}`);
    let i = 0;
    const peek = (t) => toks[i]?.toLowerCase() === t, need = (t) => { assert.ok(peek(t), `${t} wanted at ${toks.slice(i).join(' ')}`); i++; };
    const J = (j) => ({ j }), obj = (v) => !!v && typeof v.j === 'object' && v.j !== null && !Array.isArray(v.j);
    const prim = () => {
        const t = toks[i++];
        if (t.startsWith("'")) return t.slice(1, -1).replace(/''/g, "'");
        if (t.startsWith('$')) return params[Number(t.slice(1)) - 1] ?? undefined;
        if (t === '"saved_reports"."config"') return stored === null || stored === undefined ? undefined : J(structuredClone(stored));
        if (t === '(') { const v = expr(); need(')'); return v; }
        if (t.toLowerCase() === 'case') {
            let out, done = false;
            while (peek('when')) { i++; const c = expr(); need('then'); const v = expr(); if (!done && c === true) { out = v; done = true; } }
            need('else'); const v = expr(); need('end');
            return done ? out : v;
        }
        need('('); const args = [expr()]; while (peek(',')) { i++; args.push(expr()); } need(')');
        if (t === 'jsonb_typeof') return args[0] && (args[0].j === null ? 'null' : Array.isArray(args[0].j) ? 'array' : typeof args[0].j);
        if (t === 'jsonb_set') { assert.ok(obj(args[0]) && args[1] === '{delivery}'); return J({ ...args[0].j, delivery: args[2].j }); }
        if (t === 'jsonb_build_object') return J(Object.fromEntries(args.reduce((o, v, k) => (k % 2 ? o.at(-1).push(v === undefined ? null : v.j) : o.push([v]), o), [])));
        assert.fail(`a function this reader does not know: ${t}`);
    };
    const cast = () => { let v = prim(); while (peek('::')) { i++; const ty = toks[i++]; v = v === undefined ? v : ty === 'jsonb' ? (typeof v === 'string' ? J(JSON.parse(v)) : v) : ty === 'text' ? JSON.stringify(v.j) : assert.fail(ty); } return v; };
    const minus = () => { let v = cast(); while (peek('-')) { i++; const key = cast(); if (v !== undefined) { assert.ok(obj(v)); const { [key]: _, ...rest } = v.j; v = J(rest); } } return v; };
    const ops = () => {
        let v = minus();
        while (peek('||') || peek('->')) {
            const op = toks[i++], b = minus();
            if (op === '->') v = obj(v) && Object.hasOwn(v.j, b) ? J(v.j[b]) : undefined;
            else v = v === undefined || b === undefined ? undefined : (assert.ok(obj(v) && obj(b), 'jsonb || of an object alone here'), J({ ...v.j, ...b.j }));
        }
        return v;
    };
    const expr = () => {
        const a = ops();
        if (peek('=')) { i++; const b = ops(); return a === undefined || b === undefined ? undefined : a === b; }
        if (peek('like')) { i++; const b = ops(); return a === undefined ? undefined : new RegExp(`^${b.split('%').map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`, 's').test(a); }
        return a;
    };
    const out = expr();
    assert.equal(i, toks.length, `left unread: ${toks.slice(i).join(' ')}`);
    return out === undefined ? undefined : out.j;
};

test("a save of the config's own keys, worked out over the row as it stands: its schedule and the job's four stamps as they are, byte for byte; a save of the schedule keeps the row's stamps — RUN", async () => {
    const iso = '2026-12-16T14:00:04.000Z', stamps = { lastRunAt: iso, lastDeliveredAt: iso, lastSentAt: '2026-12-15T14:00:03.000Z', lastError: 'Slack: refused (404)' };
    const read = reportRow(BY_OWNER, {}, { note: 'kept' });   // as the save read it: no stamps yet
    const now = { note: 'kept', layout: { w: 2 }, delivery: { ...DAILY, hour: 9, ...stamps } };   // as it stands when the save is written
    for (const body of [{ config: { extra: 1 } }, { config: { extra: 1, note: 'new', delivery: { enabled: false } } }, { name: 'Renamed', config: { extra: 1 } }]) {
        const r = await save('PUT', { id: 'r1', ...body }, read);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const config = setConfigOf(r.wrote, now);
        assert.equal(JSON.stringify(config.delivery), JSON.stringify(now.delivery), `REGRESSION: the schedule or a stamp written over by ${JSON.stringify(body)}`);
        assert.deepEqual(config, { ...now, extra: 1, note: body.config.note || 'kept' }, 'the keys named over the rest');
    }
    for (const was of [null, [1], 'x']) assert.deepEqual(setConfigOf((await save('PUT', { id: 'r1', config: { extra: 1 } }, read)).wrote, was), { extra: 1 }, `a config of ${JSON.stringify(was)}`);
    // A save of the schedule: the body's schedule, the stamps the row holds now — none where it holds none.
    const timed = setConfigOf((await save('PUT', { id: 'r1', config: { extra: 1 }, delivery: { ...ON, hour: 7 } }, read)).wrote, now);
    assert.deepEqual([timed.delivery.hour, timed.delivery.slack, timed.extra, ...Object.keys(stamps).map((k) => timed.delivery[k])], [7, true, 1, ...Object.values(stamps)]);
    const fresh = setConfigOf((await save('PUT', { id: 'r1', delivery: ON }, read)).wrote, { note: 'kept' });
    assert.deepEqual(Object.keys(stamps).map((k) => fresh.delivery[k]), [null, null, null, null]);
});

test("a quote's reminder is recorded before it goes: one whose record cannot be written is not sent, and the next hour asks again — RUN", async () => {
    const { runQuoteReminders } = await fn('quote-reminders');
    const ADMIN = person('boss', 'Bo Boss', 'Admin');
    const day = '2026-12-14T00:00:00Z';
    const run = (refused) => {
        G.rows = (op) => {
            if (refused && op.kind === 'insert') throw new Error('TEST: the log refused');
            return { quotes: [{ id: 'q1', orgId: ORG, status: 'Pending Approval', quoteNumber: 'Q-1', version: 1, name: 'Roof', opportunityId: 'mine', lineItems: [{ quantity: 1, listPrice: 100, unitPrice: 100, discountPct: 50 }], dealDiscount: 50, submittedAt: day, updatedAt: day, createdAt: day }],
                users: [ADMIN], opportunities: RECORDS.opportunities.slice(0, 1), settings: [{ id: ORG, orgId: ORG, extra: {} }],
                audit_log: op.kind === 'select' ? [{ orgId: ORG, entityId: 'q1', action: 'quote.submitted', timestamp: day, at: day }] : [] }[op.table] || [];
        };
        return sending(() => runQuoteReminders({ now: Date.parse('2026-12-16T14:00:00Z') }));
    };
    const ok = await run(false);
    assert.deepEqual([ok.out.statusCode, ok.sent.map((m) => m.to), ok.steps.filter((s) => s === 'mail' || s.startsWith('insert'))], [200, ['boss@own.test'], ['insert audit_log', 'mail']], `REGRESSION: the mail first, its record after: ${ok.out.body}`);
    const down = await run(true);
    assert.deepEqual([down.out.statusCode, down.sent.length], [500, 0], 'REGRESSION: sent unrecorded, so sent again every hour');
});
