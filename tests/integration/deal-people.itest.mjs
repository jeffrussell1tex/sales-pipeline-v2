// tests/integration/deal-people.itest.mjs
// A deal's contacts are changed one at a time, on the deal as stored, never written back whole from a screen's copy
// (state §0.364; guide §18b119) — against the real test database. Proves what the fakes of tests/deal-people.test.mjs
// cannot:
//   RACE      two adds at once both stored; an add and a remove at once both applied (the compare-and-set over real jsonb,
//             NULL lists and NULL text among them); an add and a stage move at once both applied; another deal of the org
//             with the same people untouched
//   STORED    a contact merged away stored as the one it was merged into; a person the text alone names taken off
//   OWNER     a rep's change to a colleague's deal refused, theirs taken; a colleague's contact not put on their own deal
//   ISOLATION org A's change never reaches org B's deal, nor puts org B's contact on its own
//   OLDER     a screen from before §0.364 sends both lists whole and is still taken
//
// The auth mock fakes the SIGN-IN only and re-exports the REAL gate and predicates; the mailers, webhooks and
// automations are stubbed (no outbound calls).
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;
process.env.CLERK_SECRET_KEY = process.env.CLERK_SECRET_KEY || 'sk_test_itest_dpeople';

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

const roles = await import('../../src/utils/roles.js');
const gate  = await import('../../netlify/functions/_roleGate.mjs');

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            return { userId: event.headers?.['x-test-user'] || 'clerk_itest_dp_nobody', orgId, userRole: event.headers?.['x-test-role'] || 'Admin', managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: gate.requireWrite, requireRole: gate.requireRole,
    },
});
const mailed = [];
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: {
        sendEmail: async (m) => { mailed.push(m); },
        emailTemplates: new Proxy({}, { get: (_, k) => (args) => ({ subject: String(k), html: JSON.stringify(args) }) }),
    },
});
mock.module(new URL('../../netlify/functions/webhooks.mjs', import.meta.url).href, { namedExports: { dispatchWebhook: async () => {} } });
mock.module(new URL('../../netlify/functions/dispatch-automations.mjs', import.meta.url).href, { namedExports: { dispatchAutomations: async () => {} } });

const { handler: dealsFn }    = await import('../../netlify/functions/opportunities.mjs');
const { db } = await import('../../db/index.js');
const { users, opportunities, contacts, auditLog, settings } = await import('../../db/schema.js');
const { eq, and } = await import('drizzle-orm');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { assertTestSchema } = await import('./_schema-guard.mjs');
const { PEOPLE_WORDS } = await import('../../src/utils/dealPeople.js');

// ORG NAMESPACE: this file owns 'itest_dpeople_*', and only this file writes to it.
const A = 'itest_dpeople_A', B = 'itest_dpeople_B';
const KAREN = { id: 'usr_itest-dp-karen', clerk: 'clerk_itest_dp_karen', name: 'Itest DP Karen' };
const BOB   = { id: 'usr_itest-dp-bob',   clerk: 'clerk_itest_dp_bob',   name: 'Itest DP Bob' };
const GUS   = { id: 'usr_itest-dp-gus',   clerk: 'clerk_itest_dp_gus',   name: 'Itest DP Gus' };   // org B
const P = { ann: 'con_itest_dp_ann', ben: 'con_itest_dp_ben', cal: 'con_itest_dp_cal', old: 'con_itest_dp_old', theirs: 'con_itest_dp_theirs', bobs: 'con_itest_dp_bobs' };
const D = { race: 'opp_itest_dp_race', twin: 'opp_itest_dp_twin', moved: 'opp_itest_dp_moved', mixed: 'opp_itest_dp_mixed', none: 'opp_itest_dp_none', kept: 'opp_itest_dp_kept', bobs: 'opp_itest_dp_bobs', older: 'opp_itest_dp_older', b: 'opp_itest_dp_b' };

const put = (org, who, body, role = 'Admin') => dealsFn({
    httpMethod: 'PUT',
    headers: { 'x-test-org': org, 'x-test-user': who.clerk, 'x-test-role': role, 'content-type': 'application/json' },
    body: JSON.stringify(body),
});
const dealOf = async (id, org = A) => (await db.select().from(opportunities).where(and(eq(opportunities.id, id), eq(opportunities.orgId, org))))[0];
const peopleOf = async (id, org = A) => { const d = await dealOf(id, org); return [d.contactIds, d.contacts]; };
const json = (r) => JSON.parse(r.body);
const add = (...contactIds) => ({ op: 'add', contactIds });
const off = (contactId) => ({ op: 'remove', contactId });

const cleanup = async () => {
    for (const o of [A, B]) {
        await db.delete(opportunities).where(eq(opportunities.orgId, o));
        await db.delete(contacts).where(eq(contacts.orgId, o));
        await db.delete(auditLog).where(eq(auditLog.orgId, o));
        await db.delete(settings).where(eq(settings.orgId, o));
        await db.delete(users).where(eq(users.orgId, o));
    }
};

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(users).values([
        { id: KAREN.id, clerkUserId: KAREN.clerk, orgId: A, name: KAREN.name, email: 'karen@dp.itest', role: 'User', profile: { notificationPrefs: { opportunityUpdated: { enabled: true, mode: 'instant' } } } },
        { id: BOB.id,   clerkUserId: BOB.clerk,   orgId: A, name: BOB.name,   email: 'bob@dp.itest',   role: 'Admin' },
        { id: GUS.id,   clerkUserId: GUS.clerk,   orgId: B, name: GUS.name,   email: 'gus@dp.itest',   role: 'Admin' },
    ]);
    invalidateRoster();
    await db.insert(contacts).values([
        { id: P.ann, orgId: A, firstName: 'Ann', lastName: 'Lee', title: 'CFO' }, { id: P.ben, orgId: A, firstName: 'Ben', lastName: 'Ode' },
        { id: P.cal, orgId: A, firstName: 'Cal', lastName: 'Kept' }, { id: P.old, orgId: A, firstName: 'Cal', lastName: 'Old', mergeArchived: true, mergedIntoId: P.cal },
        { id: P.bobs, orgId: A, firstName: 'Sam', lastName: 'Secret', title: 'CEO', ownerId: BOB.id },
        { id: P.theirs, orgId: B, firstName: 'Theo', lastName: 'Theirs' },
    ]);
    const deal = (id, org, extra = {}) => ({ id, orgId: org, ownerId: org === A ? KAREN.id : GUS.id, salesRep: org === A ? KAREN.name : GUS.name, opportunityName: id, account: 'Itest DP Co', pipelineId: 'default', stage: 'Proposal', arr: '1000.00', comments: [], stageHistory: [], ...extra });
    await db.insert(opportunities).values([
        deal(D.race, A, { contactIds: [P.cal], contacts: 'Cal Kept (Owner)' }), deal(D.twin, A, { contactIds: [P.cal], contacts: 'Cal Kept (Owner)' }),
        deal(D.moved, A, { contactIds: [P.cal], contacts: 'Cal Kept' }), deal(D.mixed, A, { contactIds: [P.cal], contacts: 'Cal Kept' }),
        deal(D.none, A, { contactIds: null, contacts: null }), deal(D.kept, A, { contactIds: [], contacts: 'Ned Named (VP, Ops), Zed' }),
        deal(D.bobs, A, { ownerId: BOB.id, salesRep: BOB.name, contactIds: [P.ann], contacts: 'Ann Lee' }), deal(D.older, A, { contactIds: [P.ann], contacts: 'Ann Lee' }),
        deal(D.b, B, { contactIds: [P.theirs], contacts: 'Theo Theirs' }),
    ]);
});
after(cleanup);

test('RACE: two contacts added at once are both stored, whoever is first — an older title kept; the owner hears once of each by another', async () => {
    mailed.length = 0;
    const [a, b] = await Promise.all([put(A, KAREN, { id: D.race, people: add(P.ann) }, 'User'), put(A, BOB, { id: D.race, people: add(P.ben) })]);
    assert.equal(a.statusCode, 200, a.body);
    assert.equal(b.statusCode, 200, b.body);
    const [ids, text] = await peopleOf(D.race);
    assert.deepEqual([ids[0], [...ids].sort()], [P.cal, [P.ann, P.ben, P.cal].sort()], 'REGRESSION (§0.364): the second write undid the first');
    assert.deepEqual([text.startsWith('Cal Kept (Owner), '), text.split(', ').sort()], [true, ['Ann Lee (CFO)', 'Ben Ode', 'Cal Kept (Owner)']]);
    assert.deepEqual(mailed.map((m) => m.to), ['karen@dp.itest'], "the owner, of Bob's add alone — never of her own");
    assert.deepEqual(await peopleOf(D.twin), [[P.cal], 'Cal Kept (Owner)'], 'REGRESSION: written on another deal that had the same people');
});

test('RACE: a contact added while the deal is moved to another stage — both stand, whoever is first', async () => {
    const answers = await Promise.all([put(A, BOB, { id: D.moved, people: add(P.ann) }), put(A, KAREN, { id: D.moved, stage: 'Negotiation/Review' }, 'User')]);
    assert.deepEqual(answers.map((r) => r.statusCode), [200, 200], answers.map((r) => r.body).join('\n'));
    assert.deepEqual([(await dealOf(D.moved)).stage, ...await peopleOf(D.moved)], ['Negotiation/Review', [P.cal, P.ann], 'Cal Kept, Ann Lee (CFO)'], 'REGRESSION (§0.364): the stage save wrote back the contacts it had read');
});

test('RACE: one added while another is taken off — both applied', async () => {
    const answers = await Promise.all([put(A, KAREN, { id: D.mixed, people: add(P.ann) }, 'User'), put(A, BOB, { id: D.mixed, people: off(P.cal) })]);
    assert.deepEqual(answers.map((r) => r.statusCode), [200, 200]);
    assert.deepEqual(await peopleOf(D.mixed), [[P.ann], 'Ann Lee (CFO)']);
});

test('STORED: a deal with no list takes a contact, one merged away as the one it was merged into; the last one off leaves no name', async () => {
    const r = await put(A, KAREN, { id: D.none, people: add(P.old) }, 'User');
    assert.equal(r.statusCode, 200, r.body);
    assert.deepEqual(await peopleOf(D.none), [[P.cal], 'Cal Kept']);
    assert.deepEqual([json(r).opportunity.contactIds, json(r).opportunity.contacts], [[P.cal], 'Cal Kept'], 'the answer is the deal as stored');
    const again = await put(A, KAREN, { id: D.none, people: add(P.cal) }, 'User');
    assert.equal(again.statusCode, 200);
    assert.deepEqual(await peopleOf(D.none), [[P.cal], 'Cal Kept'], 'already on it: once');
    assert.equal((await put(A, KAREN, { id: D.none, people: off(P.old) }, 'User')).statusCode, 200);
    assert.deepEqual(await peopleOf(D.none), [[], null]);
});

test('STORED: a person the text alone names is taken off by their entry as written', async () => {
    const r = await put(A, KAREN, { id: D.kept, people: { op: 'remove', name: 'Ned Named (VP, Ops)' } }, 'User');
    assert.equal(r.statusCode, 200, r.body);
    assert.deepEqual(await peopleOf(D.kept), [[], 'Zed']);
});

test("OWNER: a rep changes nobody else's deal, and puts no colleague's contact on their own", async () => {
    const r = await put(A, KAREN, { id: D.bobs, people: add(P.ben) }, 'User');
    assert.equal(r.statusCode, 403, r.body);
    assert.deepEqual(await peopleOf(D.bobs), [[P.ann], 'Ann Lee']);
    const withheld = await put(A, KAREN, { id: D.twin, people: add(P.bobs) }, 'User');
    assert.deepEqual([withheld.statusCode, json(withheld).field, withheld.body.includes('Secret')], [404, 'contactIds', false], "REGRESSION: a colleague's contact named to a rep");
    assert.deepEqual(await peopleOf(D.twin), [[P.cal], 'Cal Kept (Owner)']);
});

test("ISOLATION: org B's contact is not put on org A's deal, and org B's deal is not reached from org A", async () => {
    const contact = await put(A, BOB, { id: D.bobs, people: add(P.theirs) });
    assert.equal(contact.statusCode, 404, contact.body);
    assert.deepEqual(await peopleOf(D.bobs), [[P.ann], 'Ann Lee']);
    for (const people of [add(P.ann), off(P.theirs)]) assert.equal((await put(A, BOB, { id: D.b, people })).statusCode, 404);
    assert.deepEqual(await peopleOf(D.b, B), [[P.theirs], 'Theo Theirs']);
});

test("OLDER: a screen opened before §0.364 sends both lists whole and is still taken; one change beside another field is not", async () => {
    const whole = await put(A, KAREN, { id: D.older, contactIds: [P.ann, P.ben], contacts: 'Ann Lee, Ben Ode' }, 'User');
    assert.equal(whole.statusCode, 200, whole.body);
    assert.deepEqual(await peopleOf(D.older), [[P.ann, P.ben], 'Ann Lee, Ben Ode']);
    const mixed = await put(A, KAREN, { id: D.older, people: off(P.ann), arr: 1 }, 'User');
    assert.deepEqual([mixed.statusCode, json(mixed).error], [400, PEOPLE_WORDS.alone]);
    assert.deepEqual(await peopleOf(D.older), [[P.ann, P.ben], 'Ann Lee, Ben Ode']);
});
