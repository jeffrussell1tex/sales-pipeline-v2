// tests/integration/restore-merged.itest.mjs
// A backup restored after a merge, and what a file gives that the app never stores (state §0.435, guide §18b248; the batch
// plan's step 88; Jeff, 15 Dec, Q83: "A" — keep a link only where it names a record of this org, else clear it and count it; a
// merged-away contact replaced by the one it was merged into). Against the test database, through the real backup handler; the
// auth mock fakes the SIGN-IN only (customer-account.itest.mjs's pattern).
//   M1  every link to a record merged into another names that one: a deal's account and people with their text, a task's chips,
//       an activity's list, a contact's company and org chart, a job's and a Dispatch customer's account
//   M2  an account under a merged-away parent stands under the one it was merged into, as it did, or at the top where it cannot
//   M3  an owner and a merged-into id that name nothing here are cleared, and said; org B's member is not one of A's
//   M4  a deal's probability, category and notes; a list given as text, and a list as a list, land as lists; a row with no id is refused
//   M5  a settings row whose team names a member by their Clerk id keeps them
//   M6  org B's rows are as seeded
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

const roles = await import('../../src/utils/roles.js');
const roleGate = await import('../../netlify/functions/_roleGate.mjs');

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            return { userId: `clerk_itest_rmerged_${orgId}`, orgId, userRole: 'Admin', managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: roleGate.requireWrite, requireRole: roleGate.requireRole,
    },
});
const anyTemplate = new Proxy({}, { get: () => () => ({ subject: '', html: '', text: '' }) });
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, { namedExports: { sendEmail: async () => ({ success: true }), emailTemplates: anyTemplate } });
mock.module(new URL('../../netlify/functions/send-sms.mjs', import.meta.url).href, { namedExports: { sendSms: async () => ({ success: true }), smsTemplates: anyTemplate, normalizePhone: (p) => p } });
mock.module(new URL('../../netlify/functions/webhooks.mjs', import.meta.url).href, { namedExports: { dispatchWebhook: async () => {} } });
mock.module(new URL('../../netlify/functions/dispatch-automations.mjs', import.meta.url).href, { namedExports: { dispatchAutomations: async () => {} } });

const { handler: backupFn } = await import('../../netlify/functions/backup.mjs');
const { db } = await import('../../db/index.js');
const { settings, users, accounts, contacts, opportunities, tasks, activities, leads, dispatchTechnicians, dispatchJobs, dispatchCustomers, auditLog, backups } = await import('../../db/schema.js');
const { eq, and, inArray, desc, sql } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');
const { followedWords, atTopWords } = await import('../../src/utils/restoredLinks.js');
const { ownersOffWords } = await import('../../src/utils/backupRestore.js');
const { dealsLeftOutWords } = await import('../../src/utils/restoredDeal.js');

// ORG NAMESPACE: this file owns 'itest_rmerged_*' — its three orgs, every row id it writes — and ONLY this file writes to it.
const A = 'itest_rmerged_A', B = 'itest_rmerged_B', C = 'itest_rmerged_C';
const ORGS = [A, B, C];
const ID = (s) => 'itest_rmerged_' + s;
const U = (s) => 'usr_itest-rmerged-' + s;

const restore = async (entities, org = A) => {
    const res = await backupFn({ httpMethod: 'PATCH', headers: { 'x-test-org': org }, body: JSON.stringify({ orgId: org, entities }), queryStringParameters: {} });
    const body = JSON.parse(res.body || '{}');
    assert.equal(res.statusCode, 200, res.body);
    return body;
};
const one = async (t, id) => (await db.select().from(t).where(eq(t.id, id)))[0];
const kindOf = async (t, col, id) => (await db.select({ k: sql`jsonb_typeof(${t[col]})` }).from(t).where(eq(t.id, id)))[0]?.k;
const detail = async (org = A) => (await db.select({ d: auditLog.detail }).from(auditLog).where(and(eq(auditLog.orgId, org), eq(auditLog.action, 'backup.restored'))).orderBy(desc(auditLog.timestamp)).limit(1))[0]?.d || '';

const TABLES = [dispatchJobs, dispatchTechnicians, dispatchCustomers, tasks, activities, opportunities, leads, contacts, accounts, auditLog, backups, users, settings];
const cleanup = async () => { for (const t of TABLES) await db.delete(t).where(inArray(t.orgId, ORGS)); };
const bRows = async () => {
    const out = [];
    for (const t of [accounts, contacts, users, settings]) out.push((await db.select().from(t).where(eq(t.orgId, B))).sort((x, y) => x.id.localeCompare(y.id)));
    return out;
};
let bSeeded;

const gone = (id, name, into, more = {}) => ({ id: ID(id), orgId: A, name, accountTier: 'account', mergeArchived: true, mergedIntoId: ID(into), ...more });
before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(settings).values([{ id: 'settings_' + A, orgId: A, extra: {} }, { id: 'settings_' + B, orgId: B, extra: {} }]);
    await db.insert(users).values([
        { id: U('a'), orgId: A, clerkUserId: 'clerk_itest_rmerged_' + A, name: 'Rmerged Admin', email: 'rmerged-a@itest.local', role: 'Admin', active: true },
        { id: U('b'), orgId: B, clerkUserId: 'clerk_itest_rmerged_' + B, name: 'Rmerged B', email: 'rmerged-b@itest.local', role: 'Admin', active: true },
        { id: U('c'), orgId: C, clerkUserId: 'clerk_itest_rmerged_' + C, name: 'Rmerged C', email: 'rmerged-c@itest.local', role: 'Admin', active: true },
    ]);
    await db.insert(accounts).values([
        { id: ID('kept'), orgId: A, name: 'Kept Co', accountTier: 'account' },
        gone('mid', 'Mid Co', 'kept'), gone('old', 'Old Co', 'mid'),          // merged twice: old → mid → kept
        { id: ID('site'), orgId: A, name: 'A Site', accountTier: 'site', parentAccountId: ID('kept') },
        gone('oldsite', 'Old into site', 'site'),
        { id: ID('b_acct'), orgId: B, name: 'B Co', accountTier: 'account' },
    ]);
    await db.insert(contacts).values([
        { id: ID('ann'), orgId: A, firstName: 'Ann', lastName: 'Lee', title: 'VP' },
        { id: ID('annie'), orgId: A, firstName: 'Annie', lastName: 'Lee', mergeArchived: true, mergedIntoId: ID('ann') },
        { id: ID('bo'), orgId: A, firstName: 'Bo', lastName: 'Day' },
        { id: ID('b_con'), orgId: B, firstName: 'Bea', lastName: 'B' },
    ]);
    bSeeded = await bRows();
});
after(async () => { await cleanup(); });

test('M1 every restored link to a record merged into another names that one, as the merge moved the rest', async () => {
    const r = await restore({
        contacts: [{ id: ID('c1'), firstName: 'Cy', lastName: 'One', company: 'Old Co', accountId: ID('old'),
            managers: [{ id: ID('annie'), name: 'Annie Lee' }, { id: ID('ann'), name: 'Ann Lee' }], directReports: [{ id: ID('bo'), name: 'Bo Day' }] },
            { id: ID('c2'), firstName: 'Di', lastName: 'Two', company: 'Old Co' }],
        opportunities: [
            { id: ID('d3'), opportunityName: 'D3', pipelineId: 'default', stage: 'Discovery', account: 'Old into site', site: 'Bay 2' },
            { id: ID('d1'), opportunityName: 'D1', pipelineId: 'default', stage: 'Discovery', account: 'Old Co', accountId: ID('old'), contactIds: [ID('bo'), ID('annie')], contacts: 'Bo Day, Annie Lee' },
            { id: ID('d2'), opportunityName: 'D2', pipelineId: 'default', stage: 'Discovery', account: 'Old into site', accountId: ID('oldsite'), contactIds: [ID('annie'), ID('ann')], contacts: 'Annie Lee, Ann Lee (VP)' },
        ],
        tasks: [{ id: ID('t1'), title: 'T1', accountId: ID('mid'), contactId: ID('annie'), contacts: [{ id: ID('annie'), name: 'Annie Lee', primary: true }] }],
        activities: [{ id: ID('a1'), type: 'Call', accountId: ID('old'), contactId: ID('annie'), contactIds: [ID('annie'), ID('ann'), ID('bo')] }, { id: ID('a2'), type: 'Call', contactIds: [ID('bo')], contactId: ID('bo') }],
        dispatch: {
            customers: [{ id: ID('cu1'), name: 'Cust', accountId: ID('old') }],
            jobs: [{ id: ID('j1'), customerId: ID('cu1'), title: 'J1', status: 'unscheduled', accountId: ID('old') }],
        },
    });
    assert.deepEqual([r.errors, r.notes], [[], [followedWords(9)]], 'two contacts, three deals, a task, one activity, a job and the customer — said once, no link cleared');
    const c = await one(contacts, ID('c1'));
    assert.deepEqual([c.accountId, c.company, c.managers, c.directReports], [ID('kept'), 'Kept Co', [{ id: ID('ann'), name: 'Ann Lee' }], [{ id: ID('bo'), name: 'Bo Day' }]], 'one chip for one person');
    const d = await one(opportunities, ID('d1'));
    assert.deepEqual([d.accountId, d.account, d.contactIds, d.contacts], [ID('kept'), 'Kept Co', [ID('bo'), ID('ann')], 'Bo Day, Ann Lee (VP)'], 'two merges on, and the text in line with the ids');
    const d2 = await one(opportunities, ID('d2'));
    assert.deepEqual([d2.accountId, d2.account, d2.site, d2.contactIds, d2.contacts], [ID('kept'), 'Kept Co', 'A Site', [ID('ann')], 'Ann Lee (VP)'], 'merged into a site: on the account above it, as the merge lifts one; one person once');
    const d3 = await one(opportunities, ID('d3')), c2 = await one(contacts, ID('c2'));
    assert.deepEqual([d3.accountId, d3.account, d3.site, c2.accountId, c2.company], [ID('kept'), 'Kept Co', 'A Site', null, 'Kept Co'], 'with no id, read by the name only the merged-away one has');
    const t = await one(tasks, ID('t1'));
    assert.deepEqual([t.accountId, t.contactId, t.contacts.map((x) => [x.id, x.name, x.primary])], [ID('kept'), ID('ann'), [[ID('ann'), 'Ann Lee', true]]]);
    const a = await one(activities, ID('a1'));
    assert.deepEqual([a.accountId, a.contactId, a.contactIds], [ID('kept'), ID('ann'), [ID('ann'), ID('bo')]]);
    assert.equal((await one(dispatchJobs, ID('j1'))).accountId, ID('kept'));
    assert.equal((await one(dispatchCustomers, ID('cu1'))).accountId, ID('kept'), 'moved before the insert: one customer to an account');
    assert.match(await detail(), / · 9 moved to a record merged into/);
    const second = await restore({ dispatch: { customers: [{ id: ID('cu2'), name: 'Cust 2', accountId: ID('mid') }] } });
    assert.equal((await one(dispatchCustomers, ID('cu2'))).accountId, null, 'Kept Co has its customer: the second lands with none');
    assert.match(second.notes.join(' '), /restored without its CRM account/);
    assert.ok(!/merged into another since/.test(second.notes.join(' ')), 'and is not said moved');
});

test('M2 an account under a merged-away parent stands under the one it was merged into, or at the top', async () => {
    const r = await restore({ accounts: [
        { id: ID('k1'), name: 'Kid one', accountTier: 'site', parentAccountId: ID('old') },
        { id: ID('k2'), name: 'Kid two', accountTier: 'business_unit', parentAccountId: ID('oldsite') },
        { id: ID('k3'), name: 'Under kid two', accountTier: 'site', parentAccountId: ID('k2') },
        { id: ID('k4'), name: 'Merged kid', accountTier: 'site', parentAccountId: ID('old'), mergeArchived: true, mergedIntoId: ID('kept') },
    ] });
    assert.deepEqual([r.errors, r.notes], [[], [followedWords(1), atTopWords(1)]]);
    const place = async (id) => { const a = await one(accounts, ID(id)); return [a.parentAccountId, a.accountTier]; };
    assert.deepEqual(await place('k1'), [ID('kept'), 'site'], 'its tier kept where it fits');
    assert.deepEqual(await place('k2'), [null, 'account'], 'nothing stands under a site: the top level');
    assert.deepEqual(await place('k3'), [ID('k2'), 'site'], 'and the one under it stays');
    assert.deepEqual(await place('k4'), [ID('old'), 'site'], 'one merged away itself is drawn nowhere: as filed');
    assert.match(await detail(), /1 moved to a record merged into · 1 account at the top level, the parent merged away/);
});

test("M3 an owner and a merged-into id that name nothing of this org are cleared and said; a member's own id stays", async () => {
    const r = await restore({
        accounts: [{ id: ID('o1'), name: 'Owned', accountOwner: 'Rmerged B', ownerId: U('b') }, { id: ID('o2'), name: 'Lost', mergeArchived: true, mergedIntoId: ID('b_acct') }],
        contacts: [{ id: ID('o3'), firstName: 'O', assignedRep: 'Rmerged Admin', ownerId: U('a') }, { id: ID('o4'), firstName: 'P', mergeArchived: true, mergedIntoId: ID('nobody') }],
        opportunities: [{ id: ID('o5'), opportunityName: 'O5', pipelineId: 'default', stage: 'Discovery', salesRep: 'Gone Rep', ownerId: U('gone') }],
        leads: [{ id: ID('o6'), firstName: 'L', ownerId: U('gone') }], tasks: [{ id: ID('o7'), title: 'T', ownerId: U('gone') }], activities: [{ id: ID('o8'), type: 'Call', ownerId: U('gone') }],
    });
    assert.deepEqual([r.errors, r.notes], [[], ['2 links that named no record of this organization were cleared.', ownersOffWords(5)]]);
    const o1 = await one(accounts, ID('o1'));
    assert.deepEqual([o1.ownerId, o1.accountOwner], [null, 'Rmerged B'], "org B's member is none of A's; the name stays as filed");
    assert.deepEqual([(await one(accounts, ID('o2'))).mergedIntoId, (await one(contacts, ID('o4'))).mergedIntoId], [null, null]);
    assert.equal((await one(contacts, ID('o3'))).ownerId, U('a'));
    for (const [t, id] of [[opportunities, 'o5'], [leads, 'o6'], [tasks, 'o7'], [activities, 'o8']]) assert.equal((await one(t, ID(id))).ownerId, null, id);
    assert.match(await detail(), /5 records with an owner not in this org, unassigned/);
});

test('M4 a deal lands without what the app never stores; lists land as lists, given as lists or as text; a row with no id is refused', async () => {
    const deal = (id, more) => ({ id: ID(id), opportunityName: id, pipelineId: 'default', stage: 'Discovery', ...more });
    const NOTE = { id: 'n1', text: 'Hello', author: 'Ann', timestamp: '2026-12-01T10:00:00.000Z', mentions: [] };
    const r = await restore({
        opportunities: [
            deal('v1', { probability: 45.5, forecastCategory: 'Best Case', comments: [NOTE, { junk: 1 }, 'x'] }),
            deal('v2', { probability: 900, forecastCategory: 'someday' }), deal('v3', { probability: 40, forecastCategory: 'commit', comments: [NOTE] }),
        ],
        contacts: [{ id: '', firstName: 'No id' }, { id: ID('v4'), firstName: 'Text lists', managers: JSON.stringify([{ id: ID('bo'), name: 'Bo Day' }, { id: ID('nobody'), name: 'Who' }]) }],
        dispatch: { technicians: [
            { id: ID('te1'), firstName: 'T', lastName: 'One', skills: ['hvac'], workingHours: { mon: { start: '08:00' } } },
            { id: ID('te2'), firstName: 'T', lastName: 'Two', skills: JSON.stringify(['hvac']) },
        ] },
    });
    assert.deepEqual(r.errors, ['contacts: 1 record could not be restored — it has a value that cannot be stored, or lacks one that is required. First: one with no id — it names no record.']);
    assert.deepEqual(r.notes, ['1 link that named no record of this organization was cleared.', dealsLeftOutWords(2)], 'a list given as text is read, so its stray is cleared');
    const v = async (id) => { const d = await one(opportunities, ID(id)); return [d.probability, d.forecastCategory, d.comments]; };
    assert.deepEqual(await v('v1'), [null, 'best_case', [NOTE]], 'REGRESSION: a fraction refused the whole deal');
    assert.deepEqual(await v('v2'), [null, null, []]);
    assert.deepEqual(await v('v3'), [40, 'commit', [NOTE]]);
    assert.deepEqual((await one(contacts, ID('v4'))).managers, [{ id: ID('bo'), name: 'Bo Day' }]);
    assert.deepEqual([await kindOf(dispatchTechnicians, 'skills', ID('te1')), await kindOf(dispatchTechnicians, 'workingHours', ID('te1')), await kindOf(dispatchTechnicians, 'skills', ID('te2'))],
        ['array', 'object', 'array'], 'REGRESSION: a list stored as its text');
    assert.equal((await db.select().from(contacts).where(eq(contacts.id, ''))).length, 0);
});

test("M5 a restored settings row's team keeps a member it names by their Clerk id, and drops one it does not know", async () => {
    const r = await restore({ settings: [{ id: 'x', extra: JSON.stringify({ teams: [{ id: 'tm1', name: 'East', repIds: ['clerk_itest_rmerged_' + C, 'clerk_nobody', U('c')] }] }) }] }, C);
    assert.deepEqual([r.errors, r.notes], [[], ['1 link that named no record of this organization was cleared.']]);
    const [row] = await db.select({ extra: settings.extra }).from(settings).where(eq(settings.orgId, C));
    assert.deepEqual(row.extra.teams[0].repIds, ['clerk_itest_rmerged_' + C, U('c')], 'settings given as text are read too');
});

test("M7 a cleared contact's place is taken by the next in the list: an activity's first, a task's primary", async () => {
    const r = await restore({
        activities: [{ id: ID('m1'), type: 'Call', contactId: ID('nobody'), contactIds: [ID('nobody'), ID('bo'), ID('ann')] }, { id: ID('m2'), type: 'Call', contactId: ID('nobody'), contactIds: [ID('nobody')] }],
        tasks: [{ id: ID('m3'), title: 'T', contactId: ID('b_con'), contacts: [{ id: ID('b_con'), name: 'Bea B' }, { id: ID('ann'), name: 'Ann Lee' }, { id: ID('bo'), name: 'Bo Day', primary: true }] }],
    });
    assert.deepEqual([r.errors, r.notes], [[], ['3 links that named no record of this organization were cleared.']]);
    assert.deepEqual([(await one(activities, ID('m1'))).contactId, (await one(activities, ID('m2'))).contactId, (await one(tasks, ID('m3'))).contactId], [ID('bo'), null, ID('bo')]);
});

test("M6 org B's rows are as seeded", async () => { assert.deepEqual(await bRows(), bSeeded); });
