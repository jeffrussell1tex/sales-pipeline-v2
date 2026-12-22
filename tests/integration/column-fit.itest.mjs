// tests/integration/column-fit.itest.mjs
//
// Text that fits its column (state §0.335; guide §18b166; Jeff, 7 Dec: "All 19 text cases", "Cut it to fit", "Refuse at
// Settings save", "Refuse in words"). Against the test database, with the REAL verifyAuth (only the Clerk SDK is a
// stand-in: verifyToken reads the claims a test token carries, so each caller's role is their row's in this org's
// roster) and the real handlers — what the unit scans cannot prove, that each write lands, or is refused in words,
// where before it was a 500:
//   ENGINE    a rule's merged task title over 500 is cut and the run succeeds; a stored update_field value over its
//             column is skipped with its reason, the deal unchanged
//   SETTINGS  a list name named anew over its column is 400 naming the list, nothing written; a held one saves
//   RULES     an automation's update_field value over 255 is 400 on a create; a held one saves on an edit
//   MEMBERS   First + Last over 255 is 400 naming the field, nothing written — ?me, the create, the PUT; a row that
//             already makes such a name saves, cut; a member's territory sent long is cut
//   ACCOUNTS  an assignment rule's long territory and rep (stored before the rule) land cut on a new account
//   MERGE     a contact merge of two long-named contacts lands, its log's names cut
// Org B is read whole once seeded and compared at the end: nothing here reaches it.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;
process.env.CLERK_SECRET_KEY = 'sk_test_itest_colfit_stand_in';   // verifyAuth refuses to run without one; the SDK below never uses it
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

// ORG NAMESPACE: this file owns 'itest_colfit_*' — its two orgs, every row id it seeds or names ('itest_colfit_…'; a
// member's 'usr_itest_colfit_…'), its members' Clerk ids ('clerk_itest_colfit_…') and emails ('…@itest-colfit.local')
// — and ONLY this file writes to it (guide §18b25). Ids the handlers mint are cleaned by org.
const A = 'itest_colfit_A', B = 'itest_colfit_B';
const ORGS = [A, B];
const ID = (s) => 'itest_colfit_' + s;
const E = (s) => `${s}@itest-colfit.local`;

const clerkClient = {
    users: { getUser: async () => { const e = new Error('Not Found'); e.status = 404; throw e; } },
    organizations: {
        getOrganizationMembershipList: async () => ({ data: [] }),
        getOrganizationInvitationList: async () => ({ data: [] }),
        createOrganizationInvitation: async () => ({ id: 'orginv_itest_colfit' }),
        revokeOrganizationInvitation: async () => ({}),
    },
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
const anyTemplate = new Proxy({}, { get: () => () => ({ subject: '', html: '', text: '' }) });
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: { sendEmail: async () => ({ success: true }), emailTemplates: anyTemplate },
});
const { automationSlackMessage } = await import('../../src/utils/automationEvents.js');
mock.module(new URL('../../netlify/functions/send-slack.mjs', import.meta.url).href, {
    namedExports: {
        sendSlackToOrg: async () => true,
        sendSlack: async () => true,
        slackTemplates: new Proxy({ automation: (p) => automationSlackMessage({ ...p, appUrl: 'https://itest.local' }) }, { get: (t, k) => t[k] || (() => ({ text: '' })) }),
    },
});

const FN = {};
for (const name of ['settings', 'users', 'accounts', 'contacts', 'merge', 'automations', 'dispatch-customers']) {
    FN[name] = (await import(`../../netlify/functions/${name}.mjs`)).handler;
}
const { dispatchAutomations } = await import('../../netlify/functions/dispatch-automations.mjs');
const { dealEventData } = await import('../../src/utils/automationEvents.js');
const { db } = await import('../../db/index.js');
const { settings, users, accounts, contacts, opportunities, tasks, automations, automationRuns, mergeLog, auditLog, dispatchCustomers, dispatchServiceLocations } = await import('../../db/schema.js');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { MEMBER_NAME_TOO_LONG, charCount } = await import('../../src/utils/columnFit.js');
const { eq, and, inArray, sql } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

const WHO = {
    admin: { clerk: 'clerk_itest_colfit_admin', org: A },
    karen: { clerk: 'clerk_itest_colfit_karen', org: A },
    held:  { clerk: 'clerk_itest_colfit_held', org: A },
};
const USR = { admin: 'usr_itest_colfit_admin', karen: 'usr_itest_colfit_karen', held: 'usr_itest_colfit_held', adminB: 'usr_itest_colfit_admin_b' };
const DEAL = ID('deal_1');
const LONG = (c, n) => c.repeat(n);
const HELD_TERRITORY = LONG('t', 300);   // stored before the rule: a held name
const HELD_FIRST = LONG('h', 200), HELD_LAST = LONG('k', 100);
const HELD_FULL = `${HELD_FIRST} ${HELD_LAST}`;   // 301 characters — the row's own name

const A_EXTRA = {
    territories: [{ id: ID('terr_held'), name: HELD_TERRITORY, ownerId: '', repIds: [] }],
    assignmentRules: [{ field: 'name', contains: 'colfit acme', territory: HELD_TERRITORY, rep: LONG('r', 300) }],
    dispatchEnabled: true,   // LOCATIONS: the dispatch gate
};

const call = async (fn, who, method, body, qs) => {
    const res = await FN[fn]({
        httpMethod: method,
        headers: { authorization: 'Bearer ' + tokenFor(who.clerk, who.org), 'content-type': 'application/json' },
        queryStringParameters: qs || {},
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    let parsed = {};
    try { parsed = JSON.parse(res.body || '{}'); } catch { /* not JSON */ }
    return { status: res.statusCode, body: parsed };
};
const extraText = async (org) => (await db.select({ t: sql`${settings.extra}::text` }).from(settings).where(eq(settings.orgId, org)))[0]?.t ?? null;
const userRow = async (id) => (await db.select().from(users).where(and(eq(users.id, id), eq(users.orgId, A))))[0];

const TABLES = [dispatchServiceLocations, dispatchCustomers, tasks, automationRuns, automations, opportunities, mergeLog, contacts, accounts, auditLog, settings, users];
const cleanup = async () => {
    for (const t of TABLES) await db.delete(t).where(inArray(t.orgId, ORGS));
    invalidateRoster();
};
const bRows = async () => {
    const out = {};
    for (const [name, t] of Object.entries({ settings, users, accounts, contacts, tasks, automations, dispatchCustomers, dispatchServiceLocations })) {
        out[name] = (await db.select().from(t).where(eq(t.orgId, B))).sort((x, y) => String(x.id).localeCompare(String(y.id)));
    }
    return out;
};
let bSeeded;

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(settings).values([
        { id: A, orgId: A, extra: A_EXTRA },
        { id: B, orgId: B, extra: { territories: [{ id: ID('terr_b'), name: 'B North', ownerId: '', repIds: [] }] } },
    ]);
    const u = (id, org, clerkUserId, local, name, role, extra = {}) => ({ id, orgId: org, clerkUserId, name, email: E(local), role, ...extra });
    await db.insert(users).values([
        u(USR.admin, A, WHO.admin.clerk, 'admin', 'Ada Colfit', 'Admin', { profile: { status: 'Active', firstName: 'Ada', lastName: 'Colfit' } }),
        u(USR.karen, A, WHO.karen.clerk, 'karen', 'Karen Colfit', 'User', { profile: { status: 'Active', firstName: 'Karen', lastName: 'Colfit' } }),
        // A row whose own First + Last make a name over the column, its name stored cut (a restore's filing).
        u(USR.held, A, WHO.held.clerk, 'held', HELD_FULL.slice(0, 255), 'User', { profile: { status: 'Active', firstName: HELD_FIRST, lastName: HELD_LAST } }),
        u(USR.adminB, B, 'clerk_itest_colfit_admin_b', 'admin_b', 'Bea Colfit', 'Admin', { profile: { status: 'Active' } }),
    ]);
    invalidateRoster();
    await db.insert(opportunities).values({
        id: DEAL, pipelineId: ID('pipe'), opportunityName: LONG('d', 400), account: 'Colfit Co', salesRep: 'Karen Colfit',
        stage: 'Proposal', orgId: A, ownerId: USR.karen, vertical: 'Retail',
    });
    await db.insert(automations).values([
        {   // the author's title, short; merged, 800 characters
            id: ID('auto_title'), orgId: A, name: 'Long title', triggerEvent: 'opportunity.stage_changed', conditions: [],
            actions: [{ type: 'create_task', params: { title: '{{opportunity_name}}{{opportunity_name}}', dueOffsetDays: 1, priority: 'High' } }],
            active: true, runCount: 0,
        },
        {   // stored before the rule: a Vertical the deal's column cannot hold
            id: ID('auto_vertical'), orgId: A, name: 'Long vertical', triggerEvent: 'opportunity.stage_changed', conditions: [],
            actions: [{ type: 'update_field', params: { entity: 'opportunity', field: 'vertical', value: LONG('v', 300) } }],
            active: true, runCount: 0,
        },
    ]);
    await db.insert(contacts).values([
        { id: ID('ct_s'), orgId: A, firstName: LONG('s', 200), lastName: LONG('u', 200), email: E('ct_s') },
        { id: ID('ct_r'), orgId: A, firstName: LONG('q', 200), lastName: LONG('w', 200), email: E('ct_r') },
    ]);
    bSeeded = await bRows();
});
after(async () => {
    assert.deepEqual(await bRows(), bSeeded, 'org B untouched');
    await cleanup();
});

test('ENGINE: a merged task title over its column is cut, the run a success; a stored long Vertical is skipped with its reason, the deal unchanged', async () => {
    const [deal] = await db.select().from(opportunities).where(eq(opportunities.id, DEAL));
    await dispatchAutomations(A, 'opportunity.stage_changed', dealEventData(deal, { from_stage: 'Discovery', to_stage: 'Proposal' }));
    const made = await db.select().from(tasks).where(eq(tasks.orgId, A));
    assert.equal(made.length, 1, 'the task landed');
    assert.equal(made[0].title, LONG('d', 500), 'cut to its column');
    const runs = await db.select().from(automationRuns).where(eq(automationRuns.orgId, A));
    const titleRun = runs.find((r) => r.automationId === ID('auto_title'));
    assert.equal(titleRun.status, 'success', titleRun.error || '');
    const vRun = runs.find((r) => r.automationId === ID('auto_vertical'));
    assert.notEqual(vRun.status, 'error', vRun.error || '');
    assert.match(vRun.error || '', /update_field: skipped — Vertical can be at most 255 characters/);
    const [after] = await db.select().from(opportunities).where(eq(opportunities.id, DEAL));
    assert.equal(after.vertical, 'Retail');
});

test('SETTINGS: a territory or segment named anew over its column is 400 naming the list, nothing written; the held name saves', async () => {
    const before = await extraText(A);
    const terr = await call('settings', WHO.admin, 'PUT', { territories: [...A_EXTRA.territories, { id: ID('terr_new'), name: LONG('n', 256), ownerId: '', repIds: [] }] });
    assert.deepEqual([terr.status, terr.body.error, terr.body.field], [400, 'A territory name can be at most 255 characters.', 'territories']);
    const seg = await call('settings', WHO.admin, 'PUT', { accountSegmentTiers: [{ tier: LONG('g', 101) }] });
    assert.deepEqual([seg.status, seg.body.field], [400, 'accountSegmentTiers']);
    const rule = await call('settings', WHO.admin, 'PUT', { assignmentRules: [...A_EXTRA.assignmentRules, { field: 'name', contains: 'x', territory: 'East', rep: LONG('p', 256) }] });
    assert.deepEqual([rule.status, rule.body.error], [400, 'An assignment rule\'s rep can be at most 255 characters.']);
    // The review's lists (§0.335): an industry by its k, a buyer persona by its name, and a plain-string entry as its own name.
    const ind = await call('settings', WHO.admin, 'PUT', { industries: [{ k: LONG('i', 256), subs: [] }] });
    assert.deepEqual([ind.status, ind.body.error, ind.body.field], [400, 'An industry name can be at most 255 characters.', 'industries']);
    const per = await call('settings', WHO.admin, 'PUT', { buyerPersonas: [{ id: ID('p1'), name: LONG('p', 256) }] });
    assert.deepEqual([per.status, per.body.error, per.body.field], [400, 'A buyer persona name can be at most 255 characters.', 'buyerPersonas']);
    // A team's territory, copied onto its members (the second review).
    const team = await call('settings', WHO.admin, 'PUT', { teams: [{ id: ID('team_1'), name: 'Colfit Team', territory: LONG('y', 256), repIds: [], managerId: '' }] });
    assert.deepEqual([team.status, team.body.error, team.body.field], [400, 'A team\'s territory can be at most 255 characters.', 'teams']);
    // A territory's new string is the shape check's (each entry its own id), and since §0.410 a persona's; a segment's is this rule's.
    const bare = await call('settings', WHO.admin, 'PUT', { buyerPersonas: [LONG('s', 256)] });
    assert.deepEqual([bare.status, bare.body.error, bare.body.field], [400, 'Each entry of this list needs its own id.', 'buyerPersonas']);
    const bareSeg = await call('settings', WHO.admin, 'PUT', { accountSegmentTiers: [LONG('s', 101)] });
    assert.deepEqual([bareSeg.status, bareSeg.body.error, bareSeg.body.field], [400, 'An account segment name can be at most 100 characters.', 'accountSegmentTiers']);
    assert.equal(await extraText(A), before, 'nothing written');
    const held = await call('settings', WHO.admin, 'PUT', { territories: [...A_EXTRA.territories, { id: ID('terr_short'), name: 'South', ownerId: '', repIds: [] }] });
    assert.equal(held.status, 200, JSON.stringify(held.body));
    const [row] = await db.select({ extra: settings.extra }).from(settings).where(eq(settings.orgId, A));
    assert.deepEqual(row.extra.territories.map((t) => charCount(t.name)), [300, 5], 'the held name stands beside the new one');
});

test('RULES: an update_field Vertical over 255 is 400 on a create; the stored rule\'s very value saves on an edit, a changed one does not', async () => {
    const act = (value) => [{ type: 'update_field', params: { entity: 'opportunity', field: 'vertical', value } }];
    const made = await call('automations', WHO.admin, 'POST', { name: 'New long', triggerEvent: 'opportunity.stage_changed', conditions: [], actions: act(LONG('v', 256)) });
    assert.deepEqual([made.status, made.body.error, made.body.field], [400, 'Vertical can be at most 255 characters.', 'actions']);
    assert.equal((await db.select().from(automations).where(and(eq(automations.orgId, A), eq(automations.name, 'New long')))).length, 0);
    const kept = await call('automations', WHO.admin, 'PUT', { id: ID('auto_vertical'), name: 'Long vertical (renamed)', actions: act(LONG('v', 300)) });
    assert.equal(kept.status, 200, JSON.stringify(kept.body));
    const moved = await call('automations', WHO.admin, 'PUT', { id: ID('auto_vertical'), actions: act(LONG('v', 301)) });
    assert.deepEqual([moved.status, moved.body.field], [400, 'actions']);
});

test('MEMBERS: First + Last over 255 is refused in words on ?me, the create and the PUT, nothing written; a row that makes such a name saves it cut', async () => {
    const was = await userRow(USR.karen);
    const self = await call('users', WHO.karen, 'PUT', { id: USR.karen, firstName: LONG('a', 200), lastName: LONG('b', 100) }, { me: 'true' });
    assert.deepEqual([self.status, self.body.error, self.body.field], [400, MEMBER_NAME_TOO_LONG, 'name']);
    const put = await call('users', WHO.admin, 'PUT', { id: USR.karen, firstName: LONG('a', 200), lastName: LONG('b', 100) });
    assert.deepEqual([put.status, put.body.field], [400, 'name']);
    assert.deepEqual(await userRow(USR.karen), was, 'nothing written');
    const add = await call('users', WHO.admin, 'POST', { firstName: LONG('c', 200), lastName: LONG('e', 100), email: E('new_long'), userType: 'User' });
    assert.deepEqual([add.status, add.body.field], [400, 'name']);
    assert.equal((await db.select().from(users).where(eq(users.email, E('new_long')))).length, 0);
    // Held: the row's own First + Last — a phone saved, the name cut, never refused.
    const held = await call('users', WHO.held, 'PUT', { id: USR.held, phone: '555-0100' }, { me: 'true' });
    assert.equal(held.status, 200, JSON.stringify(held.body));
    const h = await userRow(USR.held);
    assert.deepEqual([h.name, h.profile.phone], [HELD_FULL.slice(0, 255), '555-0100']);
    // A territory sent long is cut to the column.
    const terr = await call('users', WHO.admin, 'PUT', { id: USR.karen, territory: HELD_TERRITORY });
    assert.equal(terr.status, 200, JSON.stringify(terr.body));
    assert.equal((await userRow(USR.karen)).territory, HELD_TERRITORY.slice(0, 255));
});

test('ACCOUNTS: an assignment rule\'s long territory and rep, stored before the rule, land cut on a new account', async () => {
    const made = await call('accounts', WHO.admin, 'POST', { id: ID('acct_1'), name: 'Colfit Acme Ltd' });
    assert.ok([200, 201].includes(made.status), JSON.stringify(made.body));
    const [row] = await db.select().from(accounts).where(and(eq(accounts.id, ID('acct_1')), eq(accounts.orgId, A)));
    assert.deepEqual([row.assignedTerritory, row.assignedRep], [HELD_TERRITORY.slice(0, 255), LONG('r', 255)]);
    // An industry's name, copied as the account's industry and vertical, is cut to the column (§0.335).
    const ind = await call('accounts', WHO.admin, 'POST', { id: ID('acct_2'), name: 'Colfit Two', industry: LONG('i', 300), verticalMarket: LONG('i', 300) });
    assert.ok([200, 201].includes(ind.status), JSON.stringify(ind.body));
    const [two] = await db.select().from(accounts).where(and(eq(accounts.id, ID('acct_2')), eq(accounts.orgId, A)));
    assert.deepEqual([two.industry, two.verticalMarket], [LONG('i', 255), LONG('i', 255)]);
});

test('CONTACTS: a buyer persona\'s name, copied onto a contact, is cut to the column', async () => {
    const made = await call('contacts', WHO.admin, 'POST', { id: ID('ct_p'), firstName: 'Pia', lastName: 'Colfit', email: E('ct_p'), buyerPersona: LONG('b', 300) });
    assert.ok([200, 201].includes(made.status), JSON.stringify(made.body));
    const [row] = await db.select().from(contacts).where(and(eq(contacts.id, ID('ct_p')), eq(contacts.orgId, A)));
    assert.equal(row.buyerPersona, LONG('b', 255));
});

test('LOCATIONS: a job\'s address over 255, copied as its service location\'s name, lands cut — the create and the save', async () => {
    await db.insert(dispatchCustomers).values({ id: ID('cust_1'), orgId: A, name: 'Colfit Customer' });
    const addr = LONG('a', 300);
    const made = await call('dispatch-customers', WHO.admin, 'POST', { id: ID('loc_1'), customerId: ID('cust_1'), name: addr, address: addr, city: 'Austin' }, { resource: 'locations' });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const row = async () => (await db.select().from(dispatchServiceLocations).where(and(eq(dispatchServiceLocations.id, ID('loc_1')), eq(dispatchServiceLocations.orgId, A))))[0];
    assert.deepEqual([(await row()).name, (await row()).address], [LONG('a', 255), addr], 'the name cut, the address (text) whole');
    const moved = LONG('b', 300);
    const saved = await call('dispatch-customers', WHO.admin, 'PUT', { name: moved, address: moved }, { resource: 'locations', id: ID('loc_1') });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal((await row()).name, LONG('b', 255));
});

test('MERGE: two contacts whose first and last make 401 characters merge; the log\'s names are cut to the column', async () => {
    const r = await call('merge', WHO.admin, 'POST', { entityType: 'contact', survivorId: ID('ct_s'), archivedId: ID('ct_r') });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const [log] = await db.select().from(mergeLog).where(and(eq(mergeLog.orgId, A), eq(mergeLog.id, r.body.mergeLogId)));
    assert.deepEqual([log.survivorName, log.archivedName], [`${LONG('s', 200)} ${LONG('u', 54)}`, `${LONG('q', 200)} ${LONG('w', 54)}`]);
});

test('§0.409 TERRITORY RULES: a stored rule that is none is passed over — a create, an import row and a save land by the good one', async () => {
    const RULES = [null, { territory: 'East', contains: 5 }, { field: 'doNotContact', contains: 'x', territory: 'W' }, { field: 'name', contains: 'rulefit', territory: 'West' }];
    await db.update(settings).set({ extra: { ...A_EXTRA, assignmentRules: RULES } }).where(eq(settings.orgId, A));
    try {
        const territoryOf = async (id) => (await db.select().from(accounts).where(and(eq(accounts.id, id), eq(accounts.orgId, A))))[0]?.assignedTerritory;
        const one = await call('accounts', WHO.admin, 'POST', { id: ID('acc_rf1'), name: 'Rulefit One', doNotContact: true });
        assert.equal(one.status, 201, JSON.stringify(one.body));
        assert.equal(await territoryOf(ID('acc_rf1')), 'West');
        const many = await call('accounts', WHO.admin, 'POST', [{ id: ID('acc_rf2'), name: 'Rulefit Two', doNotContact: true }]);
        assert.equal(many.status, 201, JSON.stringify(many.body));
        assert.equal(await territoryOf(ID('acc_rf2')), 'West');
        await db.update(accounts).set({ assignedTerritory: null }).where(eq(accounts.id, ID('acc_rf1')));
        const saved = await call('accounts', WHO.admin, 'PUT', { id: ID('acc_rf1'), phone: '555' });
        assert.equal(saved.status, 200, JSON.stringify(saved.body));
        assert.equal(await territoryOf(ID('acc_rf1')), 'West');
    } finally { await db.update(settings).set({ extra: A_EXTRA }).where(eq(settings.orgId, A)); }
});
