// tests/forecast-save.test.mjs
//
// A rep's forecast call is saved one figure at a time (state §0.315; OPEN_ITEMS §4.6 — the profile batch's Q3, Jeff,
// 26 Oct: "Steps A and B": "a server branch that merges one figure, as ?quotas=true merges one year"). The Sales
// Manager tab sent the rep's whole calls map from its copy through the users PUT, so one Manager's call put back
// another's — a quarter, or this quarter's other figure. This suite RUNS users.mjs's PUT ?forecast=true on the gate
// engine's stand-in database (tests/gates/engine.mjs — nothing reaches a database or the network): each refusal in
// its words before any write; a repeat that writes nothing; the one update — its SQL as drizzle writes it, built over
// the row as it stands when it lands, held to the org, the member still a Sales Rep with a profile that is an object;
// one audit row; the answer; a missed write said as the row now stands. And the rest of the rule: the general PUT
// refuses the old tab's body; a create stores no calls; every whole-profile write keeps the calls the row holds
// (keepQuotaPlans). What the SQL does to real rows runs against the test database in
// tests/integration/forecast-calls.itest.mjs.
import { test, mock } from 'node:test';
mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-19T12:00:00Z') });   // the quarters below are read against the fiscal year it is (§0.371)
import assert from 'node:assert/strict';
import { ask, load, ROOT } from './gates/engine.mjs';

const G = globalThis.__gates;
G.sql = true;   // each statement rendered as drizzle writes it
const handler = await load('users');
const { keepQuotaPlans } = await import(new URL('netlify/functions/_lib.mjs', ROOT).href);
const { users: usersTable } = await import(new URL('db/schema.js', ROOT).href);
const { drizzle } = await import(new URL('node_modules/drizzle-orm/pg-proxy/index.js', ROOT).href);
const { eq } = await import(new URL('node_modules/drizzle-orm/index.js', ROOT).href);
const REAL = drizzle(async () => { throw new Error('the builder sends nothing'); });

const flat = (s) => s.replace(/\s+/g, ' ').trim();
const rae = (more = {}) => ({ id: 'usr_rae', clerkUserId: null, orgId: 'org_a', name: 'Rae Rep', email: 'rae@example.com', role: 'User', active: true, team: 'East', territory: null, quota: null,
    teamJoinedAt: null, profile: { status: 'Active', userType: 'User', forecastCalls: { '2026-Q1': { commit: 50000, bestCase: 80000 } } }, ...more });
const CALLER = { id: 'usr_max', clerkUserId: 'user_me', orgId: 'org_a', name: 'Max Manager', email: 'max@example.com', role: 'Manager', active: true, profile: { status: 'Active' } };
const isCallerRead = (op) => /"clerk_user_id" = \$1/.test(op.sql?.()?.text || '');
// The users table answers `read` to a select of the member, the caller to the caller's read, `wrote` to the update;
// a select after a missed update reads `after`.
const rowsOf = ({ read = [rae()], wrote = null, after = [], start = null } = {}) => (op) => {
    if (op.table === 'settings' && start) return [{ fiscalYearStart: start }];
    if (op.table !== 'users') return [];
    if (op.kind === 'update') return wrote ? [wrote] : [];
    if (op.kind !== 'select') return [];
    if (isCallerRead(op)) return [CALLER];
    return G.ops.some((o) => o.kind === 'update' && o.table === 'users') ? after : read;
};
const run = async (r, role = 'Manager') => {
    let res;
    const x = await ask(async (e, c) => (res = await handler(e, c)), 'users', r, role);
    let body = null;
    try { body = JSON.parse(res?.body); } catch { /* none */ }
    return { ...x, body, ops: [...G.ops] };
};
const forecast = (body, opts, role) => run({ method: 'PUT', qs: { forecast: 'true' }, body, rows: rowsOf(opts) }, role);
const of = (ops, kind, table) => ops.filter((o) => o.kind === kind && o.table === table);
const GONE = { error: 'That member is not in your organization — they may have been removed. Reload and try again.' };
const NOT_REP = (name) => ({ error: `${name} is not a Sales Rep and owns no deal — forecast calls are made for Sales Reps and members who own a deal.` });
const UNREAD = { error: "Rae Rep's record could not be read — nothing was saved." };

test('§0.315 refused in words before any write: no id, the request, no member of that id here, one who is no Sales Rep, a profile that is no object — RUN', async () => {
    const ok = { id: 'usr_rae', quarter: '2026-Q1', commit: 1 };
    for (const [body, opts, status, said] of [
        [{ quarter: '2026-Q1', commit: 1 }, {}, 400, { error: 'id is required' }],
        [{ ...ok, id: 7 }, {}, 400, { error: 'id is required' }],
        [{ ...ok, id: '' }, {}, 400, { error: 'id is required' }],
        ['null', {}, 400, { error: 'id is required' }],
        [{ ...ok, quarter: '2026-Q9' }, {}, 400, { error: 'Name the quarter this call is for.', field: 'quarter' }],
        [{ id: 'usr_rae', quarter: '2026-Q1' }, {}, 400, { error: 'Name the figure to save — Commit or Best case.' }],
        [{ ...ok, bestCase: -1 }, {}, 400, { error: 'A forecast figure is a number of 0 or more, or blank to clear it.', field: 'bestCase' }],
        [ok, { read: [] }, 404, GONE],
        [ok, { read: [rae({ role: 'Manager', name: 'Max Manager' })] }, 400, NOT_REP('Max Manager')],
        [ok, { read: [rae({ role: 'Admin', name: 'Ada Admin' })] }, 400, NOT_REP('Ada Admin')],
        [ok, { read: [rae({ role: 'Dispatcher', name: 'Dee Dispatch' })] }, 400, NOT_REP('Dee Dispatch')],
        [ok, { read: [rae({ profile: 'x' })] }, 409, UNREAD],
        [ok, { read: [rae({ profile: [1] })] }, 409, UNREAD],
        [ok, { read: [rae({ profile: 5 })] }, 409, UNREAD],
    ]) {
        const r = await forecast(body, opts, 'Admin');
        assert.deepEqual([r.status, r.body], [status, said], JSON.stringify(body));
        assert.equal(r.wrote, false, `${JSON.stringify(body)}: nothing written`);
    }
    // The member is read in the caller's org, by the id sent.
    const r = await forecast(ok, { read: [] });
    const [read] = of(r.ops, 'select', 'users');
    assert.deepEqual(read.sql().params, ['usr_rae', 'org_a']);
    assert.match(read.sql().text, /where \("users"\."id" = \$1 and "users"\."org_id" = \$2\)$/);
});

// Moved in §0.371 (OPEN_ITEMS §4.6): any year's quarter was taken, and stored where no screen shows it. The years a quota may be
// set for, by the org's own fiscal year — a July year that began in July is named by the year it ends in.
test('§0.371 a call for a quarter outside the years a quota can be set for is refused in words, nothing written; the years run by the org\'s own fiscal year — RUN', async () => {
    {
        const at = async (quarter, opts = {}) => { const r = await forecast({ id: 'usr_rae', quarter, commit: 1 }, { wrote: rae(), ...opts }); return [r.status, r.wrote, r.body.error, r.body.field, r.ops]; };
        for (const q of ['2024-Q1', '2026-Q4', '2028-Q4']) assert.deepEqual((await at(q)).slice(0, 2), [200, true], q);
        for (const q of ['2023-Q4', '2029-Q1', '9999-Q1']) assert.deepEqual((await at(q)).slice(0, 4), [400, false, `${q} is outside the years a forecast call can be made for (FY2024–FY2028).`, 'quarter'], q);
        const july = await at('2029-Q1', { start: '7' });
        assert.deepEqual(july.slice(0, 2), [200, true], 'a July year: December 2026 is FY2027');
        assert.equal((await at('2024-Q4', { start: '7' }))[0], 400);
        const [asked] = of(july[4], 'select', 'settings');
        assert.deepEqual(asked.sql().params.slice(0, 1), ['org_a'], "the caller's own org's row");
    }
});

test('§0.315 a Sales Rep or a Read-only member is refused by the gate; an Admin and a Manager reach the save — RUN', async () => {
    for (const role of ['User', 'ReadOnly', 'Technician', 'Dispatcher']) {
        const r = await forecast({ id: 'usr_rae', quarter: '2026-Q2', commit: 1 }, { wrote: rae() }, role);
        assert.deepEqual([r.status, r.wrote], [403, false], role);
    }
    for (const role of ['Admin', 'Manager']) assert.equal((await forecast({ id: 'usr_rae', quarter: '2026-Q2', commit: 1 }, { wrote: rae() }, role)).status, 200, role);
});

test('§0.315 a repeat — every figure named already as stored — writes nothing, adds no audit row, and answers the row — RUN', async () => {
    for (const body of [{ commit: 50000 }, { commit: '50000', bestCase: 80000 }, { bestCase: 80000 }]) {
        const r = await forecast({ id: 'usr_rae', quarter: '2026-Q1', ...body });
        assert.deepEqual([r.status, r.wrote], [200, false], JSON.stringify(body));
        assert.deepEqual(r.body.user.forecastCalls, { '2026-Q1': { commit: 50000, bestCase: 80000 } });
        assert.equal(r.body.user.id, 'usr_rae');
    }
    const cleared = await forecast({ id: 'usr_rae', quarter: '2027-Q1', commit: '' });
    assert.deepEqual([cleared.status, cleared.wrote], [200, false], 'a clear of a quarter with no call');
    const nul = await forecast({ id: 'usr_rae', quarter: '2026-Q1', commit: 5 }, { read: [rae({ profile: null })], wrote: rae() });
    assert.equal(nul.wrote, true, 'a NULL profile is read as no calls, and gets the call');
});

// The update as drizzle writes it: the calls, the quarter's call and the merge, each once, from the row as it stands.
const UPDATE_SQL = flat(`update "users" set "profile" = coalesce("users"."profile", '{}'::jsonb) || (select jsonb_build_object('forecastCalls', case when n = '{}'::jsonb then 'null'::jsonb else n end)
    from (select case when q = '{}'::jsonb then c - $1::text else c || jsonb_build_object($2::text, q) end as n
    from (select c, QUARTER as q
    from (select case when jsonb_typeof("users"."profile"->'forecastCalls') = 'object' then "users"."profile"->'forecastCalls' else '{}'::jsonb end as c) as calls_now) as quarter_now) as merged), "updated_at" = $UPD
    where ("users"."id" = $ID and "users"."org_id" = $ORG and ("users"."role" = $ROLE or exists (select 1 from "opportunities" where "opportunities"."org_id" = $DORG and "opportunities"."owner_id" = "users"."id")) and jsonb_typeof(coalesce("users"."profile", '{}'::jsonb)) = 'object')
    returning "id", "clerk_user_id", "name", "email", "role", "team", "territory", "quota", "active", "profile", "team_joined_at", "created_at", "org_id", "updated_at"`);
const QUARTER_CALL = `(case when jsonb_typeof(c->$3::text) = 'object' then c->$4::text else '{}'::jsonb end) || $5::jsonb)`;
const expected = (removes) => {
    let q = `(${QUARTER_CALL}`;
    removes.forEach((_, i) => { q = `(${q} - $${6 + i}::text)`; });
    const n = 6 + removes.length;
    return UPDATE_SQL.replace('QUARTER', q).replace('$UPD', `$${n}`).replace('$ID', `$${n + 1}`).replace('$ORG', `$${n + 2}`).replace('$ROLE', `$${n + 3}`).replace('$DORG', `$${n + 4}`);
};

test('§0.315 the one update: the figures named merged into the calls the row holds when it lands — set or removed, the quarter dropped when left empty, none for none — held to the org, a Sales Rep, a profile that is an object — RUN', async () => {
    for (const [body, sets, removes] of [
        [{ commit: 7 }, { commit: 7 }, []],
        [{ commit: '2500.5', bestCase: 4000 }, { commit: 2500.5, bestCase: 4000 }, []],
        [{ bestCase: '' }, {}, ['bestCase']],
        [{ commit: 7, bestCase: null }, { commit: 7 }, ['bestCase']],
        [{ commit: null, bestCase: '' }, {}, ['commit', 'bestCase']],
        [{ commit: 0 }, { commit: 0 }, []],
    ]) {
        const held = rae({ profile: { forecastCalls: { '2026-Q2': { commit: 1, bestCase: 2 } } } });   // every case below a change of it
        const r = await forecast({ id: 'usr_rae', quarter: '2026-Q2', ...body }, { read: [held], wrote: rae() });
        assert.equal(r.status, 200, JSON.stringify(body));
        const ups = of(r.ops, 'update', 'users');
        assert.equal(ups.length, 1, 'one update');
        const { text, params } = ups[0].sql();
        assert.equal(flat(text), expected(removes), JSON.stringify(body));
        const n = 6 + removes.length;
        assert.deepEqual(params.slice(0, 5), ['2026-Q2', '2026-Q2', '2026-Q2', '2026-Q2', JSON.stringify(sets)], JSON.stringify(body));
        assert.deepEqual(params.slice(5, n - 1), removes, 'the figures cleared');
        assert.match(String(params[n - 1]), /^\d{4}-\d\d-\d\dT/, 'updated now');
        assert.deepEqual(params.slice(n), ['usr_rae', 'org_a', 'User', 'org_a'], 'the member of the read, in the caller\'s org, still a Sales Rep or an owner of a deal there (§0.359)');
    }
});

test('§0.315 a change: one audit row, user.forecast_set, by the caller\'s name, naming the rep, the quarter and the figures; the answer is the row as written — RUN', async () => {
    const wrote = rae({ name: 'Rae Rep', profile: { status: 'Active', forecastCalls: { '2026-Q2': { commit: 12000.5 } } } });
    const r = await forecast({ id: 'usr_rae', quarter: '2026-Q2', commit: 12000.5, bestCase: '' }, { wrote });
    assert.equal(r.status, 200);
    const audits = of(r.ops, 'insert', 'audit_log');
    assert.equal(audits.length, 1, 'one audit row');
    const p = audits[0].sql().params;
    assert.deepEqual(p.slice(1, 7), ['user.forecast_set', 'user', 'usr_rae', 'Rae Rep — 2026-Q2 Commit $12,000.50', 'user_me', 'Max Manager']);
    assert.equal(p[7], 'org_a');
    assert.deepEqual(r.body.user.forecastCalls, { '2026-Q2': { commit: 12000.5 } }, 'the row as written');
    assert.equal(r.body.user.email, 'rae@example.com');
    assert.equal(r.body.user.profile, undefined, 'flattened, as every users answer');
    // The audit after the write: the update first.
    const [up] = of(r.ops, 'update', 'users');
    assert.ok(r.ops.includes(up) && r.ops.indexOf(up) < r.ops.indexOf(audits[0]));
});

test('§0.315 a write that lands on no row — the member removed, made no Sales Rep, or their profile spoiled since the read — is said as the row now stands; no audit row — RUN', async () => {
    for (const [after, status, said] of [
        [[], 404, GONE],
        [[rae({ role: 'Manager', name: 'Max Manager' })], 400, NOT_REP('Max Manager')],
        [[rae({ profile: 'x' })], 409, UNREAD],
    ]) {
        const r = await forecast({ id: 'usr_rae', quarter: '2026-Q2', commit: 1 }, { after });
        assert.deepEqual([r.status, r.body], [status, said], JSON.stringify(after));
        assert.equal(of(r.ops, 'insert', 'audit_log').length, 0, 'no audit row');
        const [, again] = of(r.ops, 'select', 'users');
        assert.deepEqual(again.sql().params, ['usr_rae', 'org_a'], 'read again, in the org');
    }
});

test('§0.315 the general PUT: the old tab\'s body — the rep\'s calls map alone — is refused 409 in words, nothing written; a whole row that carries calls is not that body — RUN', async () => {
    const reload = { error: 'Forecast calls are saved one figure at a time now — reload the page, then enter the call again.', code: 'reload' };
    for (const forecastCalls of [{ '2026-Q1': { commit: 1 } }, null, {}]) {
        const r = await run({ method: 'PUT', qs: {}, body: { id: 'usr_rae', forecastCalls }, rows: rowsOf() }, 'Manager');
        assert.deepEqual([r.status, r.body, r.wrote], [409, reload, false], JSON.stringify(forecastCalls));
    }
    const whole = await run({ method: 'PUT', qs: {}, body: { id: 'usr_rae', title: 'AE', forecastCalls: { '2026-Q1': { commit: 1 } } }, rows: rowsOf({ wrote: rae() }) }, 'Manager');
    assert.equal(whole.status, 200, JSON.stringify(whole.body));
    assert.notDeepEqual(whole.body, reload, 'a save naming more than the calls goes on — keepQuotaPlans keeps the calls as stored');
    const two = await run({ method: 'PUT', qs: {}, body: { id: 'usr_rae', title: 'AE' }, rows: rowsOf({ wrote: rae() }) }, 'Manager');
    assert.equal(two.status, 200, JSON.stringify(two.body));
    assert.notDeepEqual(two.body, reload, 'two keys, neither the calls');
});

test('§0.315 a create stores no calls from its body — PUT ?forecast=true makes them — RUN', async () => {
    const r = await run({ method: 'POST', qs: {}, body: { firstName: 'New', lastName: 'Rep', email: 'new@example.com', userType: 'User', forecastCalls: { '2026-Q1': { commit: 9 } } },
        rows: (op) => (op.table === 'users' && op.kind === 'insert' ? [rae({ id: 'usr_new', name: 'New Rep' })] : []) }, 'Admin');
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const [ins] = of(r.ops, 'insert', 'users');
    assert.equal(ins.given.profile.forecastCalls, null, 'REGRESSION: a create stored the calls its body named');
});

test('§0.315 keepQuotaPlans: every whole-profile write keeps the forecast calls the row holds when it lands (and the quota plans), none where it holds none; a profile that is no object as given — RUN', () => {
    const sent = { phone: '1', forecastCalls: { '2026-Q1': { commit: 1 } }, quotaPlans: { 2026: { annual: 1 } } };
    const q = REAL.update(usersTable).set({ profile: keepQuotaPlans(sent) }).where(eq(usersTable.id, 'usr_rae')).toSQL();
    assert.equal(flat(q.sql), flat(`update "users" set "profile" = (case when "users"."profile" -> 'quotaPlans' is not null
        then jsonb_set((case when "users"."profile" -> 'forecastCalls' is not null
        then jsonb_set($1::jsonb, '{forecastCalls}', "users"."profile" -> 'forecastCalls')
        else $2::jsonb - 'forecastCalls' end)::jsonb, '{quotaPlans}', "users"."profile" -> 'quotaPlans')
        else (case when "users"."profile" -> 'forecastCalls' is not null
        then jsonb_set($3::jsonb, '{forecastCalls}', "users"."profile" -> 'forecastCalls')
        else $4::jsonb - 'forecastCalls' end)::jsonb - 'quotaPlans' end) where "users"."id" = $5`));
    assert.deepEqual(q.params, [JSON.stringify(sent), JSON.stringify(sent), JSON.stringify(sent), JSON.stringify(sent), 'usr_rae']);
    for (const p of [null, undefined, 'x', [1]]) assert.equal(keepQuotaPlans(p), p, JSON.stringify(p));
});
