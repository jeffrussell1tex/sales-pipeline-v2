// The day the server dates a record by (state §0.425; guide §18b239): the day of the screen that made it, or of the member it
// is for — never the server's own. RUN: the real endpoints on the gate engine, at half past seven on New Year's Eve in
// Chicago, which is already 2027 to the server.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { ask, load, ROOT } from './gates/engine.mjs';

const G = globalThis.__gates;
const NOW = '2027-01-01T01:30:00Z', EVE = '2026-12-31', NEW_YEAR = '2027-01-01';
const HEADER = 'X-Screen-Day';
const o = { orgId: 'org_a' };
const ME = { id: 'usr_me', ...o, clerkUserId: 'user_me', name: 'Ada Admin', role: 'Admin', active: true, email: 'ada@x.test', profile: {} };
const ON = { settings: [{ ...o, extra: { dispatchEnabled: true } }], users: [ME] };

test.before(() => { mock.timers.enable({ apis: ['Date'], now: new Date(NOW) }); G.sql = true; });
test.after(() => { mock.timers.reset(); G.sql = false; });

// Every day and record number a request wrote, by table: a yyyy-mm-dd or a Q-/JOB-/INV- number in a write's own values —
// an instant's text is no day.
const DAYS = /(?<![\d-])\d{4}-\d{2}-\d{2}(?![T\d-]| \d)|\b(?:Q|JOB|INV)-\d{4}-\d+/g;
const written = (table) => [...new Set(G.ops.filter((op) => ['insert', 'update'].includes(op.kind) && op.table === table)
    .flatMap((op) => (op.sql?.()?.params || []).flatMap((p) => (typeof p === 'string' ? p.match(DAYS) || [] : []))))].sort();
// The request from a screen in Chicago, and the same from no screen of ours.
async function both(f, table, r, role = 'Admin') {
    const handler = await load(f), out = [];
    for (const headers of [{ 'x-screen-day': EVE }, {}]) {
        const res = await ask(handler, f, { qs: {}, ...r, headers }, role);
        assert.ok(res.status < 300, `${f}: ${res.status} ${JSON.stringify(res)}`);
        out.push(written(table));
    }
    return out;
}
const creating = (own, rows, made) => ({ kind, table, given }) => (table === own ? (kind === 'select' ? G.ops.filter((o) => o.kind === 'insert' && o.table === own).map((o) => ({ ...made, ...o.given })) : [{ ...made, ...(Array.isArray(given) ? given[0] : given) }]) : rows[table] || []);

test('SD1 the day of a request: its screen\'s, held to within a day of the server\'s; none, or no day, the server\'s', async () => {
    const { requestDay, requestYear } = await import(new URL('netlify/functions/_screenDay.mjs', ROOT).href);
    const { SCREEN_DAY_HEADER } = await import(new URL('src/utils/dateLocal.js', ROOT).href);
    assert.equal(SCREEN_DAY_HEADER, HEADER);
    const of = (v, k = HEADER) => requestDay({ headers: { [k]: v } });
    assert.deepEqual([of(EVE), of(EVE, 'x-screen-day'), of(EVE, 'X-SCREEN-DAY'), of('2027-01-02'), of(NEW_YEAR)], [EVE, EVE, EVE, '2027-01-02', NEW_YEAR]);
    assert.deepEqual(['2026-12-30', '2027-01-03', '2026-02-31', 'today', '', undefined].map((v) => of(v)), Array(6).fill(NEW_YEAR), 'a clock set wrong dates nothing');
    assert.deepEqual([requestDay({}), requestDay(undefined), requestDay({ headers: null })], [NEW_YEAR, NEW_YEAR, NEW_YEAR]);
    assert.deepEqual([requestYear({ headers: { [HEADER]: EVE } }), requestYear({})], ['2026', '2027']);
    assert.equal(requestDay({ headers: { [HEADER]: EVE } }, new Date('2027-01-05T12:00:00Z')), '2027-01-05');
});

test('SD2 every request a screen sends carries its own day, whatever headers the caller names', async () => {
    const { dbFetch } = await import(new URL('src/utils/storage.js', ROOT).href);
    const { todayLocal } = await import(new URL('src/utils/dateLocal.js', ROOT).href);
    const { PAGE_VERSION } = await import(new URL('src/utils/pageVersion.js', ROOT).href);
    const was = { fetch: globalThis.fetch, window: globalThis.window }, seen = [];
    globalThis.window = { __getClerkToken: async () => 'tok' };
    globalThis.fetch = async (url, init) => { seen.push(init.headers); return new Response('{}'); };
    try {
        await dbFetch('/x');
        await dbFetch('/x', { method: 'POST', headers: { [HEADER]: '1999-01-01', 'X-Other': '1' } });
    } finally { globalThis.fetch = was.fetch; if (was.window === undefined) delete globalThis.window; else globalThis.window = was.window; }
    assert.deepEqual(seen, [
        { 'Content-Type': 'application/json', [HEADER]: todayLocal(), 'X-Page-Version': String(PAGE_VERSION), Authorization: 'Bearer tok' },
        { 'Content-Type': 'application/json', [HEADER]: todayLocal(), 'X-Page-Version': String(PAGE_VERSION), 'X-Other': '1', Authorization: 'Bearer tok' }]);
});

test('SD3 a deal: the day it is created, imported or moved', async () => {
    const DEAL = { id: 'o1', ...o, opportunityName: 'Renewal', account: 'Acme', stage: 'Proposal', arr: '5000', pipelineId: 'default', ownerId: 'usr_me', salesRep: 'Ada Admin', stageHistory: [], comments: [], createdDate: '2026-11-02', stageChangedDate: '2026-11-02' };
    const rows = creating('opportunities', ON, DEAL), held = { ...ON, opportunities: [DEAL] };
    const create = { id: 'n1', opportunityName: 'New', stage: 'Proposal' };
    assert.deepEqual(await both('opportunities', 'opportunities', { method: 'POST', body: create, rows }), [[EVE], [NEW_YEAR]], 'REGRESSION: a deal made at 7 pm in Chicago was created the next day');
    assert.deepEqual(await both('opportunities', 'opportunities', { method: 'POST', body: { ...create, createdDate: '2026-12-01' }, rows }), [['2026-12-01'], ['2026-12-01']], 'the day it names stands');
    assert.deepEqual(await both('opportunities', 'opportunities', { method: 'POST', qs: { bulk: 'true' }, body: [create], rows }), [[EVE], [NEW_YEAR]], 'an import\'s new deals');
    const move = await both('opportunities', 'opportunities', { method: 'PUT', body: { id: 'o1', stage: 'Negotiation/Review' }, rows: held });
    assert.deepEqual(move.map((d) => [d.includes(EVE), d.includes(NEW_YEAR)]), [[true, false], [false, true]], 'a stage move that names no day');
    const named = await both('opportunities', 'opportunities', { method: 'PUT', body: { id: 'o1', stage: 'Negotiation/Review', stageChangedDate: EVE }, rows: held });
    assert.deepEqual(named.map((d) => [d.includes(EVE), d.includes(NEW_YEAR)]), [[true, false], [true, false]], 'one that does keeps it');
    const over = await both('opportunities', 'opportunities', { method: 'PUT', qs: { bulk: 'true' }, body: [{ id: 'o1', stage: 'Negotiation/Review' }], rows: held });
    assert.deepEqual(over.map((d) => [d.includes(EVE), d.includes(NEW_YEAR)]), [[true, false], [false, true]], 'an import\'s move');
});

test('SD4 a lead is converted and first touched, and a task done, on the day it is where that was done', async () => {
    const LEAD = { id: 'l1', ...o, firstName: 'Lee', status: 'Working', ownerId: 'usr_me', assignedTo: 'Ada Admin', convertedAt: null, firstTouchDate: null };
    assert.deepEqual(await both('leads', 'leads', { method: 'PUT', qs: { id: 'l1' }, body: { id: 'l1', status: 'Converted' }, rows: { ...ON, leads: [LEAD] } }), [[EVE], [NEW_YEAR]]);
    assert.deepEqual(await both('leads', 'leads', { method: 'PUT', qs: { id: 'l1' }, body: { id: 'l1', status: 'Working' }, rows: { ...ON, leads: [LEAD] } }), [[EVE], [NEW_YEAR]], 'its first touch');
    const TASK = { id: 't1', ...o, title: 'Call', status: 'Open', completed: false, ownerId: 'usr_me', assignedTo: 'Ada Admin' };
    assert.deepEqual(await both('tasks', 'tasks', { method: 'PUT', body: { id: 't1', completed: true, status: 'Completed' }, rows: { ...ON, tasks: [TASK] } }), [[EVE], [NEW_YEAR]]);
    assert.deepEqual(await both('tasks', 'tasks', { method: 'POST', body: { id: 't2', title: 'Called', completed: true, status: 'Completed' }, rows: creating('tasks', ON, TASK) }), [[EVE], [NEW_YEAR]]);
});

test('SD5 an invoice is issued, due and paid by the day where it was pressed; a record number has that day\'s year', async () => {
    const JOB = { id: 'j1', ...o, jobNumber: 'JOB-2026-0001', title: 'Tune-up', status: 'Completed', lineItems: [] };
    const INV = { id: 'i1', ...o, jobId: 'j1', invoiceNumber: 'INV-2026-0001', status: 'draft', total: '10.00', taxRate: '0', lineItems: [{ description: 'Filter', quantity: 1, unitPrice: 10 }] };
    const rows = { ...ON, dispatch_jobs: [JOB] };
    const line = { description: 'Filter', quantity: 1, unitPrice: 10 };
    assert.deepEqual(await both('invoices', 'invoices', { method: 'POST', body: { jobId: 'j1', lineItems: [line], paymentTerms: 'Net 30' }, rows: creating('invoices', rows, INV) }),
        [[EVE, '2027-01-30', 'INV-2026-0001'], [NEW_YEAR, '2027-01-31', 'INV-2027-0001']], 'REGRESSION: issued tomorrow, due a day late');
    const issued = await both('invoices', 'invoices', { method: 'PUT', qs: { id: 'i1' }, body: { status: 'issued' }, rows: { ...rows, invoices: [INV] } });
    assert.deepEqual(issued.map((d) => d.filter((x) => !x.startsWith('INV'))), [[EVE], [NEW_YEAR]]);
    const paid = await both('invoices', 'invoices', { method: 'PUT', qs: { id: 'i1' }, body: { status: 'paid' }, rows: { ...rows, invoices: [{ ...INV, status: 'issued', issueDate: '2026-12-01' }] } });
    assert.deepEqual(paid.map((d) => d.filter((x) => !x.startsWith('INV'))), [[EVE], [NEW_YEAR]]);
    const DEAL = { id: 'o1', ...o, ownerId: 'usr_me', salesRep: 'Ada Admin', account: 'Acme Plant', opportunityName: 'Chiller' };
    const numbers = (d) => d.map((x) => x.filter((n) => /^[A-Z]/.test(n) && n !== 'Q-2026-0001'));   // the quote a job is made from keeps its own
    assert.deepEqual(numbers(await both('quotes', 'quotes', { method: 'POST', body: { id: 'q1', opportunityId: 'o1', lineItems: [] }, rows: creating('quotes', { ...ON, opportunities: [DEAL] }, {}) })), [['Q-2026-001'], ['Q-2027-001']]);
    const customers = [{ id: 'c1', ...o, name: 'Acme Plant' }];
    assert.deepEqual(numbers(await both('dispatch-jobs', 'dispatch_jobs', { method: 'POST', body: { id: 'j2', customerId: 'c1', title: 'Tune-up' }, rows: creating('dispatch_jobs', { ...ON, dispatch_customers: customers }, JOB) })), [['JOB-2026-0001'], ['JOB-2027-0001']]);
    const QUOTE = { id: 'q1', ...o, quoteNumber: 'Q-2026-0001', version: 1, name: 'Chiller', status: 'Accepted', opportunityId: 'o1', lineItems: [] };
    assert.deepEqual(numbers(await both('quote-to-job', 'dispatch_jobs', { method: 'POST', body: { quoteId: 'q1' }, rows: creating('dispatch_jobs', { ...ON, quotes: [QUOTE], opportunities: [DEAL] }, JOB) })), [['JOB-2026-0001'], ['JOB-2027-0001']]);
});

test('SD6 the quote PDF prints the day of the rep who asked for it', async () => {
    const handler = await load('quote-pdf');
    const rows = { ...ON, opportunities: [{ id: 'o1', ...o, ownerId: 'usr_me', salesRep: 'Ada Admin', account: 'Acme' }], quotes: [{ id: 'q1', ...o, quoteNumber: 'Q-1', version: 1, name: 'Chiller', opportunityId: 'o1', lineItems: [] }] };
    const printed = async (headers) => {
        let res = null;
        await ask(async (e, c) => (res = await handler(e, c)), 'quote-pdf', { method: 'POST', qs: {}, body: { quoteId: 'q1' }, rows, headers }, 'Admin');
        assert.equal(res.statusCode, 200, res.body);
        const raw = Buffer.from(res.body, 'base64').toString('latin1');
        const text = [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map((m) => { try { return inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1'); } catch { return ''; } })
            .flatMap((s) => [...s.matchAll(/\[([^\]]*)\]\s*TJ/g)].map((t) => [...t[1].matchAll(/<([0-9a-fA-F]*)>/g)].map((h) => Buffer.from(h[1], 'hex').toString('latin1')).join('')));
        return text.filter((t) => /\b\d{4}$/.test(t) && /December|January/.test(t)).map((t) => t.match(/[A-Z][a-z]+ \d+, \d{4}$/)[0]);
    };
    assert.deepEqual([await printed({ 'x-screen-day': EVE }), await printed({})], [['December 31, 2026'], ['January 1, 2027']]);
});

test('SD7 the years a quota or a forecast call may be set for are counted from the caller\'s own', async () => {
    const REP = { id: 'usr_rep', ...o, clerkUserId: 'user_rep', name: 'Rae Rep', role: 'User', active: true, email: 'rae@x.test', profile: {} };
    const handler = await load('users'), rows = { settings: [{ ...o, extra: {} }], users: [REP] };
    const quota = (y) => ({ method: 'PUT', qs: { quotas: 'true' }, body: { fiscalYear: y, breakdown: 'quarters', members: [{ id: 'usr_rep', annual: 4, periods: [1, 1, 1, 1] }] }, rows });
    const call = (y) => ({ method: 'PUT', qs: { forecast: 'true' }, body: { id: 'usr_rep', quarter: `${y}-Q1`, commit: 1 }, rows });
    // The furthest year ahead, and the furthest back: FY2028 and FY2024 in 2026, FY2029 and FY2025 in 2027.
    for (const [what, req] of [['quota', quota], ['call', call]]) {
        const allowed = async (headers) => { const out = []; for (const y of [2024, 2025, 2028, 2029]) if ((await ask(handler, 'users', { ...req(y), headers }, 'Admin')).status === 200) out.push(y); return out; };
        assert.deepEqual([await allowed({ 'x-screen-day': EVE }), await allowed({})], [[2024, 2025, 2028], [2025, 2028, 2029]], what);
    }
});

test('SD8 an email is logged on the day it reached the member it is for', async () => {
    const handler = await load('email-inbound'), env = { INBOUND_SHARED_SECRET: 's', BCC_SECRET: 'b', INBOUND_DOMAIN: 'in.test' };
    const sig = (v) => createHmac('sha256', 'b').update(v).digest('hex').slice(0, 16);
    const id = 'usr_00000000-0000-4000-8000-0000000000aa';
    const logged = async (to, timezone) => {
        const users = [{ id, ...o, name: 'Ada', email: 'ada@x.test', active: true, timezone }];
        const res = await ask(handler, 'email-inbound', { method: 'POST', qs: { secret: 's' }, env, rows: { users, contacts: [{ id: 'c1', ...o, email: 'carl@client.test', firstName: 'Carl' }] },
            body: { from: 'ada@x.test', to: [to, 'carl@client.test'], subject: 'Hi', text: 'Hello' } }, 'Admin');
        assert.equal(res.status, 200);
        return written('activities');
    };
    const personal = `me-${id}-${sig('user:' + id)}@in.test`, shared = `log-org_a-${sig('org_a')}@in.test`;
    assert.deepEqual([await logged(personal, 'America/Chicago'), await logged(shared, 'America/Chicago'), await logged(shared, null)], [[EVE], [EVE], [NEW_YEAR]]);
    const zones = G.ops.filter((op) => op.table === 'users' && op.kind === 'select').map((op) => /"profile"->>'timezone'/.test(op.sql().text));
    assert.ok(zones.length && zones.every(Boolean), 'the zone they stored');
});

test('SD9 a rule\'s task is due so many days from its assignee\'s own today', async () => {
    const { dispatchAutomations } = await import(new URL('netlify/functions/dispatch-automations.mjs', ROOT).href);
    const { ruleDueDay } = await import(new URL('src/utils/automationEvents.js', ROOT).href);
    const people = [['usr_chi', 'Chi', 'America/Chicago'], ['usr_tok', 'Tok', 'Asia/Tokyo'], ['usr_none', 'Nona', null]].map(([id, name, timezone]) => ({ id, ...o, name, email: `${id}@x.test`, active: true, timezone }));
    const due = async (params, owner_id) => {
        G.ops = [];
        G.rows = (op) => {
            if (op.table === 'automations') return [{ id: 'r1', ...o, name: 'Follow up', active: true, triggerEvent: 'opportunity.created', conditions: [], actions: [{ type: 'create_task', params: { title: 'Call', ...params } }] }];
            if (op.table !== 'users') return [];
            const p = op.sql().params, hit = people.filter((u) => p.includes(u.id) || p.includes(u.name));
            return hit.length ? hit : p.length > 1 ? [] : people;
        };
        await dispatchAutomations('org_a', 'opportunity.created', { id: 'o1', opportunity_name: 'Renewal', owner_id });
        const [made] = G.ops.filter((op) => op.kind === 'insert' && op.table === 'tasks').map((op) => op.given);
        return [made.ownerId, made.dueDate];
    };
    assert.deepEqual([
        await due({ dueOffsetDays: 0 }, 'usr_chi'), await due({ dueOffsetDays: 1 }, 'usr_chi'), await due({ dueOffsetDays: 0 }, 'usr_tok'),
        await due({ dueOffsetDays: 0, assignedToId: 'usr_chi', assignedTo: 'Chi' }, 'usr_tok'), await due({ dueOffsetDays: 0, assignedTo: 'Chi' }, 'usr_tok'),
        await due({ dueOffsetDays: 0 }, 'usr_none'), await due({ dueOffsetDays: 0 }, null), await due({}, 'usr_chi')],
    [['usr_chi', EVE], ['usr_chi', NEW_YEAR], ['usr_tok', NEW_YEAR], ['usr_chi', EVE], ['usr_chi', EVE], ['usr_none', NEW_YEAR], [null, NEW_YEAR], ['usr_chi', null]]);
    const day = (n) => ruleDueDay({ params: { dueOffsetDays: n } }, '2026-03-07');
    assert.deepEqual([day(0), day(2), day('3'), day(1.9), day(''), day(null), day(-1), day('abc'), day(1e9)], ['2026-03-07', '2026-03-09', '2026-03-10', '2026-03-08', null, null, null, null, null]);
    assert.deepEqual([ruleDueDay(null, EVE), ruleDueDay({}, EVE)], [null, null]);
});

test("SD11 a stage moved on the owner's day a recommendation was given was moved on it: the evening west of UTC, and any hour of the day", async () => {
    const { judgePending } = await import('../netlify/functions/recommendation-log.mjs');
    const judged = async (actionType, dismissedAt, stageChangedDate, timezone = 'America/Chicago') => {
        G.ops = [];
        G.rows = (op) => (op.kind !== 'select' ? [] : op.table === 'recommendation_log' ? [{ id: 'r1', orgId: 'org_a', actionType, opportunityId: 'd1', dismissedAt: new Date(dismissedAt) }]
            : op.table === 'opportunities' ? [{ stageChangedDate, ownerId: 'usr_o' }] : op.table === 'users' ? [{ timezone }] : []);
        return (await judgePending('org_a', null, new Date('2027-01-08T06:00:00Z')))[0]?.outcome;
    };
    for (const kind of ['next_step', 'stuck', 'velocity']) {
        assert.equal(await judged(kind, '2026-12-23T01:00:00Z', '2026-12-22'), 'resolved', `REGRESSION: ${kind}, given at 7 pm in Chicago, the stage moved that evening`);
        assert.equal(await judged(kind, '2026-12-22T21:00:00Z', '2026-12-22'), 'resolved', `REGRESSION: ${kind}, given at 3 pm: a stage day read at noon was before it`);
        assert.equal(await judged(kind, '2026-12-23T01:00:00Z', '2026-12-21'), 'ignored', `${kind}: moved the day before`);
        assert.equal(await judged(kind, '2026-12-23T01:00:00Z', '2026-12-22', null), 'ignored', `${kind}: no zone saved, UTC's day`);
    }
    assert.equal(await judged('next_step', '2026-12-23T01:00:00Z', '2027-01-06'), 'ignored', 'after its fourteen days');
    assert.equal(await judged('stuck', '2026-12-23T01:00:00Z', '2027-01-06'), 'resolved', 'an alert has no end');
    G.sql = true;
    try {
        await judged('stuck', '2026-12-23T01:00:00Z', '2026-12-22');
        const asked = (table) => G.ops.filter((op) => op.kind === 'select' && op.table === table).map((op) => op.sql()).map(({ text, params }) => [/"org_id" = \$\d+/.test(text), params.includes('org_a')]);
        assert.deepEqual([asked('opportunities'), asked('users')], [[[true, true]], [[true, true]]], "the deal and its owner, read in the row's org");
    } finally { G.sql = false; }
});

test('SD10 this file is graded by the harness', () => {
    assert.match(readFileSync(new URL('scripts/mutate-import.mjs', ROOT), 'utf8'), /^const SUITES = '[^']*\btests\/screen-day\.test\.mjs\b/m);
});
