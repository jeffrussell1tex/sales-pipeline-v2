// tests/integration/forecast-calls.itest.mjs
// A rep's forecast call is saved one figure at a time (state §0.315; OPEN_ITEMS §4.6 — the profile batch's Q3, Jeff,
// 26 Oct: "Steps A and B", the one-figure save filed as its own small batch: "a server branch that merges one figure,
// as ?quotas=true merges one year"). Against the real test database, with the REAL verifyAuth and the real users
// handler; only the Clerk SDK is a stand-in (verifyToken reads the claims a test token carries).
//
// Proves: PUT /users?forecast=true merges ONE quarter's named figure into the stored calls — two Managers' calls, made
// from copies loaded before either, both stand (the lost update: the tab sent the rep's whole calls map, so the later
// call put back the earlier one's quarter and figure); every other quarter, figure and profile key kept; a blank
// clears its figure, a quarter left empty goes, the last one leaves none; a NULL profile gets the call; refused before
// any write — a rep or a Read-only member (the gate), a target who is not a Sales Rep, no or a bad quarter, no figure,
// a figure that is no number of 0 or more, an id no member of this org holds (404, another org's rep too), a profile
// that is no object (409); a repeat writes nothing and adds no audit row; each change one audit row by the caller's
// name. Every other save keeps the calls: the tab's old body ({ id, forecastCalls }) is refused 409 in words, nothing
// written; an Admin's whole-row PUT carrying other calls stores none of them; a whole-profile write that read the row
// before a call keeps the call. Org B's rows are as seeded after org A's calls.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;
process.env.CLERK_SECRET_KEY = 'sk_test_itest_fcall_stand_in';   // verifyAuth refuses to run without one; the SDK below never uses it

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

// ORG NAMESPACE: this file owns 'itest_fcall_*' (orgs, row ids, Clerk ids, emails) — and only this file writes to it.
const ORG_A = 'itest_fcall_A';
const ORG_B = 'itest_fcall_B';
const ORGS = [ORG_A, ORG_B];

const clerkClient = {
    users: { getUser: async () => { const e = new Error('Not Found'); e.status = 404; throw e; }, getOrganizationMembershipList: async () => ({ data: [] }) },
    organizations: { getOrganizationMembershipList: async () => ({ data: [] }), getOrganizationInvitationList: async () => ({ data: [] }) },
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
let serial = 0;
const tokenFor = (sub, orgId, rol = 'member') =>
    `${b64({ alg: 'none' })}.${b64({ sub, o: { id: orgId, rol }, sts: 'active', exp: Math.floor(Date.now() / 1000) + 3600, n: ++serial })}.sig`;
mock.module('@clerk/backend', {
    namedExports: {
        verifyToken: async (token) => JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8')),
        createClerkClient: () => clerkClient,
    },
});

const { handler: usersHandler } = await import('../../netlify/functions/users.mjs');
const { db } = await import('../../db/index.js');
const { users, auditLog, opportunities } = await import('../../db/schema.js');
const { invalidateRoster, keepQuotaPlans } = await import('../../netlify/functions/_lib.mjs');
const { withForecastCall } = await import('../../src/utils/forecastCall.js');
const { eq, and, inArray, sql } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

const ev = (token, method, body, query) => ({
    httpMethod: method,
    headers: { authorization: 'Bearer ' + token },
    queryStringParameters: query || {},
    body: body === undefined ? undefined : JSON.stringify(body),
});
const parse = (r) => ({ status: r.statusCode, body: JSON.parse(r.body || '{}') });
const rowOf = async (id, org = ORG_A) => (await db.select().from(users).where(and(eq(users.id, id), eq(users.orgId, org))))[0];
const stampOf = async (id) => (await db.select({ t: sql`${users.updatedAt}::text` }).from(users).where(and(eq(users.id, id), eq(users.orgId, ORG_A))))[0]?.t;
const call = async (who, body) => parse(await usersHandler(ev(tokenFor(who, ORG_A), 'PUT', body, { forecast: 'true' })));
const put = async (who, body) => parse(await usersHandler(ev(tokenFor(who, ORG_A), 'PUT', body)));
const audits = async (org = ORG_A) => (await db.select().from(auditLog)
    .where(and(eq(auditLog.orgId, org), eq(auditLog.action, 'user.forecast_set')))).map((a) => `${a.entityId} | ${a.entityName} | ${a.userName}`).sort();
const snapshot = async (org) => (await db.select().from(users).where(eq(users.orgId, org)))
    .map(({ updatedAt: _u, ...r }) => r).sort((x, y) => x.id.localeCompare(y.id));

// The words, written out: what the screen shows is part of the rule.
const WORDS = {
    quarter: 'Name the quarter this call is for.',
    none: 'Name the figure to save — Commit or Best case.',
    figure: 'A forecast figure is a number of 0 or more, or blank to clear it.',
    gone: 'That member is not in your organization — they may have been removed. Reload and try again.',
    reload: 'Forecast calls are saved one figure at a time now — reload the page, then enter the call again.',
};

const YEAR = new Date().getFullYear();   // no fiscal start saved: a January year
const ADMIN = 'clerk_itest_fcall_admin', MGR1 = 'clerk_itest_fcall_mgr1', MGR2 = 'clerk_itest_fcall_mgr2', REPC = 'clerk_itest_fcall_rep', RO = 'clerk_itest_fcall_ro';
const ADMIN_B = 'clerk_itest_fcall_admin_b';
const RAE = 'usr_itest_fcall_rae', REX = 'usr_itest_fcall_rex', NELL = 'usr_itest_fcall_nell', OTTO = 'usr_itest_fcall_otto', MGR1_ID = 'usr_itest_fcall_mgr1';
const ADMIN_ID = 'usr_itest_fcall_admin', BO = 'usr_itest_fcall_bo';
const KIM = 'usr_itest_fcall_kim', JO = 'usr_itest_fcall_jo';   // Kim's profile holds no calls key; Jo's calls are made at one instant (F1b)
const PLANS = { 2026: { annual: 400000, quarters: [100000, 100000, 100000, 100000], months: null } };
const RAE_PROFILE = { status: 'Active', userType: 'User', firstName: 'Rae', lastName: 'Rep', phone: '555-0101', title: 'AE',
    notificationPrefs: { digest: { email: true } }, quotaPlans: PLANS, teamId: 'itest_fcall_team', pinnedReports: ['itest_fcall_rpt'],
    forecastCalls: { '2026-Q1': { commit: 50000, bestCase: 80000 } } };

const cleanup = async () => {
    await db.delete(opportunities).where(inArray(opportunities.orgId, ORGS));
    await db.delete(users).where(inArray(users.orgId, ORGS));
    await db.delete(auditLog).where(inArray(auditLog.orgId, ORGS));
};

let bSeed;
before(async () => {
    await assertTestSchema(db);
    await cleanup();
    const u = (id, org, clerkUserId, name, role, profile) => ({ id, orgId: org, clerkUserId, name, email: `${id.slice(4)}@itest-fcall.local`, role, active: true, team: 'East', profile });
    await db.insert(users).values([
        u(ADMIN_ID, ORG_A, ADMIN, 'Ada Admin', 'Admin', { status: 'Active', userType: 'Admin' }),
        u(MGR1_ID, ORG_A, MGR1, 'Max Manager', 'Manager', { status: 'Active', userType: 'Manager' }),
        u('usr_itest_fcall_mgr2', ORG_A, MGR2, 'Mia Manager', 'Manager', { status: 'Active', userType: 'Manager' }),
        u('usr_itest_fcall_repc', ORG_A, REPC, 'Ray Caller', 'User', { status: 'Active', userType: 'User' }),
        u('usr_itest_fcall_ro', ORG_A, RO, 'Rita Readonly', 'ReadOnly', { status: 'Active', userType: 'ReadOnly' }),
        u(RAE, ORG_A, null, 'Rae Rep', 'User', RAE_PROFILE),
        u(REX, ORG_A, null, 'Rex Rep', 'User', { status: 'Active', userType: 'User', forecastCalls: { '2026-Q2': { commit: 7 } } }),
        u(NELL, ORG_A, null, 'Nell Null', 'User', null),
        u(OTTO, ORG_A, null, 'Otto Odd', 'User', 'x'),
        u(KIM, ORG_A, null, 'Kim Keyless', 'User', { status: 'Active', userType: 'User' }),
        u(JO, ORG_A, null, 'Jo Rep', 'User', { status: 'Active', userType: 'User', forecastCalls: { '2026-Q1': { commit: 1 } } }),
        u('usr_itest_fcall_admin_b', ORG_B, ADMIN_B, 'Bea Admin', 'Admin', { status: 'Active', userType: 'Admin' }),
        u(BO, ORG_B, null, 'Bo Rep', 'User', { status: 'Active', userType: 'User', forecastCalls: { '2026-Q1': { commit: 1 } } }),
    ]);
    invalidateRoster();
    bSeed = await snapshot(ORG_B);
});
after(async () => { await cleanup(); });

test('F1 the lost update (red first): two Managers call one rep from copies loaded before either — both calls stand, and every other quarter, figure and profile key; the answer is the row as stored. CONTROL: the body the tab sent before — the rep\'s whole calls map from its copy — is refused, nothing written', async () => {
    const loaded = { ...(await rowOf(RAE)).profile };   // both tabs' copy of Rae, before either call
    const was = await rowOf(RAE);
    const one = await call(MGR1, { id: RAE, quarter: '2026-Q2', commit: 1000 });
    assert.equal(one.status, 200, JSON.stringify(one.body));
    const two = await call(MGR2, { id: RAE, quarter: '2026-Q1', bestCase: 90000 });
    assert.equal(two.status, 200, JSON.stringify(two.body));
    const now = await rowOf(RAE);
    assert.deepEqual(now.profile.forecastCalls, { '2026-Q1': { commit: 50000, bestCase: 90000 }, '2026-Q2': { commit: 1000 } },
        "REGRESSION: the second Manager's call put back the first's quarter, or this quarter's other figure");
    const { forecastCalls: _n, ...kept } = now.profile, { forecastCalls: _w, ...keptWas } = was.profile;
    assert.deepEqual(kept, keptWas, 'every other profile key as stored — the quota plans, the team, the pins, the preferences');
    for (const k of ['name', 'email', 'team', 'territory', 'quota', 'role', 'active', 'clerkUserId']) assert.deepEqual(now[k], was[k], k);
    assert.equal(two.body.user.id, RAE);
    assert.deepEqual(two.body.user.forecastCalls, now.profile.forecastCalls, 'the answer is the row as stored');

    // CONTROL — the tab's body before: { id, forecastCalls } over its copy, which held neither call.
    const before = await stampOf(RAE);
    const old = await put(MGR1, { id: RAE, forecastCalls: withForecastCall({ forecastCalls: loaded.forecastCalls }, '2026-Q1', { commit: 1 }) });
    assert.equal(old.status, 409, JSON.stringify(old.body));
    assert.deepEqual(old.body, { error: WORDS.reload, code: 'reload' });
    assert.deepEqual((await rowOf(RAE)).profile.forecastCalls, now.profile.forecastCalls, 'the old body wrote nothing');
    assert.equal(await stampOf(RAE), before, 'nothing written');
});

test('F2 refused before any write — the gate, the target, the quarter, the figure, the org, the profile — each in words, the rows and the audit as they were', async () => {
    const was = await snapshot(ORG_A), auditWas = await audits();
    const ok = { id: REX, quarter: '2026-Q3', commit: 5 };
    const cases = [
        [REPC, ok, 403, null, 'a Sales Rep'],
        [RO, ok, 403, null, 'a Read-only member'],
        [ADMIN, { ...ok, id: MGR1_ID }, 400, { error: 'Max Manager is not a Sales Rep and owns no deal — forecast calls are made for Sales Reps and members who own a deal.' }, 'a Manager\'s row'],
        [MGR1, { ...ok, id: ADMIN_ID }, 400, { error: 'Ada Admin is not a Sales Rep and owns no deal — forecast calls are made for Sales Reps and members who own a deal.' }, 'an Admin\'s row, a Manager asking'],
        [ADMIN, { ...ok, id: BO }, 404, { error: WORDS.gone }, "another org's rep"],
        [ADMIN, { ...ok, id: 'usr_itest_fcall_nobody' }, 404, { error: WORDS.gone }, 'an id no member holds'],
        [ADMIN, { ...ok, id: undefined }, 400, { error: 'id is required' }, 'no id'],
        [ADMIN, { ...ok, id: 7 }, 400, { error: 'id is required' }, 'an id that is no text'],
        [ADMIN, { ...ok, quarter: undefined }, 400, { error: WORDS.quarter, field: 'quarter' }, 'no quarter'],
        [ADMIN, { ...ok, quarter: '2026-Q5' }, 400, { error: WORDS.quarter, field: 'quarter' }, 'a fifth quarter'],
        [ADMIN, { ...ok, quarter: 'Q3' }, 400, { error: WORDS.quarter, field: 'quarter' }, 'a quarter with no year'],
        [ADMIN, { ...ok, quarter: `${YEAR + 3}-Q1` }, 400, { error: `${YEAR + 3}-Q1 is outside the years a forecast call can be made for (FY${YEAR - 2}–FY${YEAR + 2}).`, field: 'quarter' }, 'a year no quota can be set for (§0.371)'],
        [ADMIN, { id: REX, quarter: '2026-Q3' }, 400, { error: WORDS.none }, 'no figure'],
        [ADMIN, { ...ok, commit: -1 }, 400, { error: WORDS.figure, field: 'commit' }, 'a negative figure'],
        [ADMIN, { ...ok, commit: 'abc' }, 400, { error: WORDS.figure, field: 'commit' }, 'a text figure'],
        [ADMIN, { ...ok, commit: '12abc' }, 400, { error: WORDS.figure, field: 'commit' }, 'a figure that starts as a number'],
        [ADMIN, { ...ok, commit: true }, 400, { error: WORDS.figure, field: 'commit' }, 'true'],
        [ADMIN, { ...ok, commit: { n: 1 } }, 400, { error: WORDS.figure, field: 'commit' }, 'an object'],
        [ADMIN, { id: REX, quarter: '2026-Q3', commit: 5, bestCase: -2 }, 400, { error: WORDS.figure, field: 'bestCase' }, 'a good Commit beside a bad Best case — nothing of either'],
        [ADMIN, { ...ok, id: OTTO }, 409, { error: "Otto Odd's record could not be read — nothing was saved." }, 'a profile that is no object'],
    ];
    for (const [who, body, status, words, why] of cases) {
        const r = await call(who, body);
        assert.equal(r.status, status, `${why}: ${JSON.stringify(r.body)}`);
        if (words) assert.deepEqual(r.body, words, why);
    }
    assert.deepEqual(await snapshot(ORG_A), was, 'no row written');
    assert.deepEqual(await audits(), auditWas, 'no audit row');
});

test('F3 a blank clears its figure, a quarter left empty goes, the last leaves none; a text figure is read as its number; a NULL profile gets the call', async () => {
    assert.equal((await call(ADMIN, { id: REX, quarter: '2026-Q3', commit: '2500.5', bestCase: 4000 })).status, 200);
    assert.deepEqual((await rowOf(REX)).profile.forecastCalls, { '2026-Q2': { commit: 7 }, '2026-Q3': { commit: 2500.5, bestCase: 4000 } });
    assert.equal((await call(ADMIN, { id: REX, quarter: '2026-Q3', bestCase: '' })).status, 200);
    assert.deepEqual((await rowOf(REX)).profile.forecastCalls, { '2026-Q2': { commit: 7 }, '2026-Q3': { commit: 2500.5 } });
    assert.equal((await call(ADMIN, { id: REX, quarter: '2026-Q3', commit: null })).status, 200);
    assert.deepEqual((await rowOf(REX)).profile.forecastCalls, { '2026-Q2': { commit: 7 } }, 'a quarter left empty goes');
    const r = await call(MGR1, { id: REX, quarter: '2026-Q2', commit: '' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const rex = await rowOf(REX);
    assert.equal(rex.profile.forecastCalls, null, 'the last call cleared leaves none');
    assert.deepEqual([rex.profile.status, rex.profile.userType], ['Active', 'User'], 'the rest of the profile as stored');
    assert.equal(r.body.user.forecastCalls, null);
    const n = await call(MGR1, { id: NELL, quarter: '2026-Q4', commit: 0 });
    assert.equal(n.status, 200, JSON.stringify(n.body));
    assert.deepEqual((await rowOf(NELL)).profile, { forecastCalls: { '2026-Q4': { commit: 0 } } }, 'a typed 0 is a call; a NULL profile gets it');
});

test('F4 each change one audit row, by the caller\'s name, naming the quarter and the figure; a repeat writes nothing and adds no audit row', async () => {
    await db.delete(auditLog).where(eq(auditLog.orgId, ORG_A));
    assert.equal((await call(MGR2, { id: RAE, quarter: '2026-Q3', commit: 12000 })).status, 200);
    assert.equal((await call(ADMIN, { id: RAE, quarter: '2026-Q3', commit: 12000.5, bestCase: '' })).status, 200);
    const stamp = await stampOf(RAE);
    const again = await call(MGR1, { id: RAE, quarter: '2026-Q3', commit: '12000.5', bestCase: null });
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.deepEqual(again.body.user.forecastCalls['2026-Q3'], { commit: 12000.5 });
    assert.equal(await stampOf(RAE), stamp, 'a repeat writes nothing');
    assert.deepEqual(await audits(), [
        `${RAE} | Rae Rep — 2026-Q3 Commit $12,000 | Mia Manager`,
        `${RAE} | Rae Rep — 2026-Q3 Commit $12,000.50 | Ada Admin`,
    ].sort());
});

test('F5 every other save keeps the calls: an Admin\'s whole row naming other calls stores none of them; a whole-profile write that read the row before a call keeps the call', async () => {
    const g = parse(await usersHandler(ev(tokenFor(ADMIN, ORG_A), 'GET')));
    assert.equal(g.status, 200, JSON.stringify(g.body));
    const loaded = g.body.users.find((m) => m.id === RAE);
    const stored = (await rowOf(RAE)).profile.forecastCalls;
    const r = await put(ADMIN, { ...loaded, title: 'Senior AE', forecastCalls: { '2027-Q1': { commit: 1 } } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const now = await rowOf(RAE);
    assert.equal(now.profile.title, 'Senior AE');
    assert.deepEqual(now.profile.forecastCalls, stored, "REGRESSION: a whole row put back the calls as its screen loaded them");

    // A write that read the row before a Manager's call lands after it (the profile page, a role change, a sign-in link):
    // the call it never read stands.
    const stale = (await rowOf(RAE)).profile;
    assert.equal((await call(MGR1, { id: RAE, quarter: '2026-Q4', bestCase: 300 })).status, 200);
    await db.update(users).set({ profile: keepQuotaPlans({ ...stale, phone: '555-0199' }), updatedAt: new Date() }).where(and(eq(users.id, RAE), eq(users.orgId, ORG_A)));
    const after = await rowOf(RAE);
    assert.equal(after.profile.phone, '555-0199');
    assert.deepEqual(after.profile.forecastCalls['2026-Q4'], { bestCase: 300 }, 'REGRESSION: a write that read before the call put the calls back');
    // And where the row holds no calls, a stale write's copy of them is not written back either.
    assert.equal((await call(MGR1, { id: NELL, quarter: '2026-Q4', commit: '' })).status, 200);
    await db.update(users).set({ profile: keepQuotaPlans({ forecastCalls: { '2026-Q4': { commit: 0 } }, phone: '1' }), updatedAt: new Date() }).where(and(eq(users.id, NELL), eq(users.orgId, ORG_A)));
    assert.equal((await rowOf(NELL)).profile.forecastCalls ?? null, null, 'a cleared call stays cleared');
    // A row whose profile holds no calls key at all: a stale write's copy of calls is taken out, the key left absent.
    await db.update(users).set({ profile: keepQuotaPlans({ status: 'Active', userType: 'User', forecastCalls: { '2026-Q4': { commit: 3 } }, phone: '2' }), updatedAt: new Date() }).where(and(eq(users.id, KIM), eq(users.orgId, ORG_A)));
    const kim = (await rowOf(KIM)).profile;
    assert.equal(kim.phone, '2');
    assert.equal('forecastCalls' in kim, false, 'REGRESSION: a whole-profile write stored the calls its copy carried where the row held none');
});

test('F1b calls made at one instant — two Managers and an Admin, three quarters and a quarter\'s other figure, sent together — all stand: each merge is built from the row as it stands when it lands', async () => {
    const sent = await Promise.all([
        call(MGR1, { id: JO, quarter: '2026-Q1', bestCase: 2 }),
        call(MGR2, { id: JO, quarter: '2026-Q2', commit: 3 }),
        call(ADMIN, { id: JO, quarter: '2026-Q3', bestCase: 4 }),
    ]);
    for (const r of sent) assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual((await rowOf(JO)).profile.forecastCalls, { '2026-Q1': { commit: 1, bestCase: 2 }, '2026-Q2': { commit: 3 }, '2026-Q3': { bestCase: 4 } },
        'REGRESSION: one call made at the same instant put back another');
});

test('F7 a member who is no Sales Rep and owns a deal of the org takes a call — an Admin\'s or a Manager\'s; one whose only deal is another org\'s, or was moved to someone else, does not (§0.359)', async () => {
    const ask = { id: ADMIN_ID, quarter: '2026-Q2', commit: 70 };
    const NOT = { error: 'Ada Admin is not a Sales Rep and owns no deal — forecast calls are made for Sales Reps and members who own a deal.' };
    const deal = { id: 'itest_fcall_deal', orgId: ORG_B, pipelineId: 'default', opportunityName: 'Shell', stage: 'Closed Won', ownerId: ADMIN_ID };
    await db.insert(opportunities).values(deal);
    let r = await call(MGR1, ask);
    assert.deepEqual([r.status, r.body], [400, NOT], "REGRESSION: another org's deal made them one who sells here");
    await db.update(opportunities).set({ orgId: ORG_A }).where(eq(opportunities.id, deal.id));
    r = await call(MGR1, ask);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await call(ADMIN, { ...ask, commit: undefined, bestCase: 90 })).status, 200);
    const now = await rowOf(ADMIN_ID);
    assert.deepEqual([now.profile.forecastCalls, now.role, now.profile.status], [{ '2026-Q2': { commit: 70, bestCase: 90 } }, 'Admin', 'Active']);
    await db.update(opportunities).set({ ownerId: RAE }).where(eq(opportunities.id, deal.id));
    r = await call(ADMIN, { ...ask, commit: 1 });
    assert.deepEqual([r.status, r.body], [400, NOT]);
    assert.deepEqual((await rowOf(ADMIN_ID)).profile.forecastCalls, { '2026-Q2': { commit: 70, bestCase: 90 } }, 'nothing written');
    await db.delete(opportunities).where(eq(opportunities.id, deal.id));
});

test('F6 org B: every row as seeded after org A\'s calls; org B\'s Admin calls its own rep, and A\'s rows are untouched by it', async () => {
    assert.deepEqual(await snapshot(ORG_B), bSeed);
    const aWas = await snapshot(ORG_A);
    const r = parse(await usersHandler(ev(tokenFor(ADMIN_B, ORG_B), 'PUT', { id: BO, quarter: '2026-Q1', bestCase: 2 }, { forecast: 'true' })));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual((await rowOf(BO, ORG_B)).profile.forecastCalls, { '2026-Q1': { commit: 1, bestCase: 2 } });
    assert.deepEqual(await snapshot(ORG_A), aWas);
    const b = parse(await usersHandler(ev(tokenFor(ADMIN_B, ORG_B), 'PUT', { id: RAE, quarter: '2026-Q1', commit: 9 }, { forecast: 'true' })));
    assert.deepEqual([b.status, b.body], [404, { error: WORDS.gone }], "org A's rep is no member of org B");
    assert.deepEqual(await snapshot(ORG_A), aWas);
});
