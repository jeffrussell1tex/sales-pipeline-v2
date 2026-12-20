// tests/integration/deal-writes.itest.mjs
// §0.376 against the real test database (batch plan step 40): an import's Overwrite landing on a deal changed since it was
// read, a stage renamed between a write's read of the list and the write, and the deals scored again after a quote's accept,
// a contact merge and its Undo, a clear of every activity and a save of the stages.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

const roles = await import('../../src/utils/roles.js');
const gate  = await import('../../netlify/functions/_roleGate.mjs');
mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            return { userId: event.headers['x-test-user'], orgId, userRole: event.headers['x-test-role'] || 'User', managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: gate.requireWrite, requireRole: gate.requireRole,
    },
});
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: { sendEmail: async () => ({ success: true }), emailTemplates: new Proxy({}, { get: () => () => ({ subject: '', html: '' }) }) },
});
mock.module(new URL('../../netlify/functions/send-slack.mjs', import.meta.url).href, {
    namedExports: { sendSlack: async () => true, sendSlackToOrg: async () => true, postDealEvents: async () => {}, postBulkStageMove: async () => {}, slackTemplates: new Proxy({}, { get: () => () => ({ text: '' }) }) },
});

// Another member's change, landing between a write's reads and the write: once, the moment the list it is judged by is read.
let between = null;
const links = await import('../../netlify/functions/_links.mjs');
mock.module(new URL('../../netlify/functions/_links.mjs', import.meta.url).href, {
    namedExports: { ...links, checkStages: async (...a) => { const r = await links.checkStages(...a); const h = between; between = null; if (h) await h(); return r; } },
});

const fn = async (name) => (await import(`../../netlify/functions/${name}.mjs`)).handler;
const [deals, settingsFn, quotesFn, mergeFn, actsFn] = [await fn('opportunities'), await fn('settings'), await fn('quotes'), await fn('merge'), await fn('activities')];
const { db } = await import('../../db/index.js');
const { users, opportunities, settings, auditLog, quotes, contacts, activities, mergeLog } = await import('../../db/schema.js');
const { eq, inArray, and } = await import('drizzle-orm');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');

// ORG NAMESPACE: this file owns 'itest_dwr_*', and only this file writes to it.
const A = 'itest_dwr_A', B = 'itest_dwr_B', ORGS = [A, B];
const ID = (x) => `itest_dwr_${x}`;
const ADMIN = 'clerk_itest_dwr_admin', REP = 'clerk_itest_dwr_rep';
const CLOSES = [{ name: 'Closed Won', weight: 100 }, { name: 'Closed Lost', weight: 0 }];
const LIST = [{ name: 'Lead in', weight: 10 }, { name: 'Site visit', weight: 40 }, { name: 'Bid sent', weight: 70 }, ...CLOSES];

const call = async (f, method, body, { org = A, role = 'Admin', user = ADMIN, qs = {} } = {}) => {
    const r = await f({ httpMethod: method, headers: { 'x-test-org': org, 'x-test-role': role, 'x-test-user': user, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : null, queryStringParameters: qs }, {});
    return { status: r.statusCode, body: JSON.parse(r.body || '{}') };
};
const rowOf = async (x) => (await db.select().from(opportunities).where(eq(opportunities.id, ID(x))))[0];
const deal = (x, more = {}) => ({ id: ID(x), orgId: A, opportunityName: x, account: 'Itest DWR Co', pipelineId: 'default', stage: 'Lead in', probability: 10, arr: '1000.00', ownerId: ID('usr_rep'), salesRep: 'Itest DWR Rep', stageChangedDate: '2026-11-01', stageHistory: [], closeDateHistory: [], contactIds: [], ...more });
const stagesNow = async () => (await db.select().from(settings).where(eq(settings.orgId, A)))[0].extra.funnelStages.map((s) => s.name);
const setStages = (list, org = A) => db.update(settings).set({ extra: { funnelStages: list, unassignedDealsVisibleToReps: true } }).where(eq(settings.orgId, org));
const rename = (from, to) => async () => {
    const r = await call(settingsFn, 'PUT', { funnelStages: (await db.select().from(settings).where(eq(settings.orgId, A)))[0].extra.funnelStages.map((s) => (s.name === from ? { ...s, name: to, was: from } : s)) });
    assert.equal(r.status, 200, JSON.stringify(r.body));
};

const clear = async () => { for (const t of [mergeLog, quotes, activities, contacts, opportunities, auditLog, settings, users]) await db.delete(t).where(inArray(t.orgId, ORGS)); };
before(async () => {
    await clear();
    await db.insert(users).values([
        { id: ID('usr_admin'), clerkUserId: ADMIN, orgId: A, name: 'Itest DWR Admin', email: 'admin@dwr.itest', role: 'Admin' },
        { id: ID('usr_rep'), clerkUserId: REP, orgId: A, name: 'Itest DWR Rep', email: 'rep@dwr.itest', role: 'User' },
        { id: ID('usr_b'), clerkUserId: 'clerk_itest_dwr_b', orgId: B, name: 'Itest DWR B', email: 'b@dwr.itest', role: 'Admin' },
    ]);
    await db.insert(settings).values(ORGS.map((o) => ({ id: o, orgId: o, extra: { funnelStages: LIST, unassignedDealsVisibleToReps: true } })));
    invalidateRoster();
});
after(async () => { between = null; await clear(); });

test('an Overwrite leaves as it stands what its row does not change: a deal moved since it was read keeps the new stage, its clock, its probability and its history — and a close date moved since is kept', async () => {
    await db.insert(opportunities).values([deal('race', { forecastedCloseDate: '2027-01-10', nextSteps: 'old' }), deal('other')]);
    between = () => call(deals, 'PUT', { id: ID('race'), stage: 'Bid sent', forecastedCloseDate: '2027-02-20', arr: 2500 }).then((r) => assert.equal(r.status, 200, JSON.stringify(r.body)));
    // The other row names a close date, a revenue and a stage that moves, so the batch writes those columns.
    const r = await call(deals, 'PUT', [{ id: ID('race'), stage: 'Lead in', nextSteps: 'Call Ann' }, { id: ID('other'), stage: 'Site visit', forecastedCloseDate: '2027-03-03', arr: 9 }]);
    assert.deepEqual([r.status, r.body.updated, r.body.stageChanged], [200, 2, 1], JSON.stringify(r.body));
    const d = await rowOf('race');
    assert.deepEqual([d.stage, d.probability, d.forecastedCloseDate, d.arr, d.nextSteps], ['Bid sent', 70, '2027-02-20', '2500.00', 'Call Ann'], 'REGRESSION: the import put back what was read');
    assert.notEqual(d.stageChangedDate, '2026-11-01', 'nor the old clock');
    assert.deepEqual(d.stageHistory.map((h) => [h.prevStage, h.stage]), [['Lead in', 'Bid sent']], 'the one move that was made');
    assert.equal(d.closeDateHistory.length, 1);
    const o = await rowOf('other');
    assert.deepEqual([o.stage, o.probability, o.forecastedCloseDate], ['Site visit', 40, '2027-03-03'], 'a move that names no probability takes the stage\'s default');
});

test('an Overwrite keeps what changed since its read that its row does not change anew: a new owner, a rep\'s own probability, the clock of a stage that stands — and why a deal is won follows the stage it ends in', async () => {
    await db.insert(opportunities).values([deal('own_a'), deal('own_b'), deal('own_c', { stage: 'Site visit', probability: 40 }), deal('own_d', { stage: 'Closed Won', wonReason: 'Price', probability: 100 })]);
    between = async () => {
        await db.update(opportunities).set({ ownerId: ID('usr_admin'), salesRep: 'Itest DWR Admin' }).where(eq(opportunities.id, ID('own_a')));
        await db.update(opportunities).set({ probability: 33 }).where(eq(opportunities.id, ID('own_b')));
        await db.update(opportunities).set({ stage: 'Bid sent', stageChangedDate: '2026-12-01' }).where(eq(opportunities.id, ID('own_c')));
    };
    // own_a names no Sales Rep beside a row that names one; own_b moves and names no probability; own_c moves nothing but
    // gives Days in Stage for the stage it was read in; own_d is moved out of its close by a row beside one naming a reason.
    const r = await call(deals, 'PUT', [
        { id: ID('own_a'), nextSteps: 'Call' },
        { id: ID('own_b'), stage: 'Site visit', salesRep: 'Itest DWR Admin' },
        { id: ID('own_c'), stage: 'Site visit', daysInStage: '30' },
        { id: ID('own_d'), stage: 'Bid sent', wonReason: '' },
        { id: ID('won_other'), stage: 'Closed Won', wonReason: 'Service' },
    ]);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const [a, b, c, d] = await Promise.all(['own_a', 'own_b', 'own_c', 'own_d'].map(rowOf));
    assert.deepEqual([a.ownerId, a.salesRep, a.nextSteps], [ID('usr_admin'), 'Itest DWR Admin', 'Call'], 'REGRESSION: the owner as read given back');
    assert.deepEqual([b.stage, b.probability, b.ownerId], ['Site visit', 33, ID('usr_admin')], "a rep's own typed since stands; a new owner named is written");
    assert.deepEqual([c.stage, c.stageChangedDate], ['Bid sent', '2026-12-01'], 'the clock goes with the stage that stands');
    assert.deepEqual([d.stage, d.wonReason], ['Bid sent', null], 'out of its close: no reason kept');
});

test('a deal won since it was read, by a file whose row says its old stage: still won, why it was won kept', async () => {
    await db.insert(opportunities).values([deal('won'), deal('won_other')]);
    between = () => db.update(opportunities).set({ stage: 'Closed Won', wonReason: 'Best fit', probability: 100 }).where(eq(opportunities.id, ID('won')));
    const r = await call(deals, 'PUT', [{ id: ID('won'), stage: 'Lead in' }, { id: ID('won_other'), stage: 'Bid sent' }]);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const d = await rowOf('won');
    assert.deepEqual([d.stage, d.wonReason, d.probability], ['Closed Won', 'Best fit', 100]);
});

test('a stage renamed between the read of the list and the write: the old name is refused in words and nothing is stored — a create, an import\'s new deals, a save, an Overwrite', async () => {
    const writes = {
        create: () => call(deals, 'POST', { id: ID('ren_new'), opportunityName: 'n', stage: 'Site visit', pipelineId: 'default' }),
        import: () => call(deals, 'POST', [{ id: ID('ren_new'), opportunityName: 'n', stage: 'Site visit', pipelineId: 'default' }]),
        save: () => call(deals, 'PUT', { id: ID('ren'), stage: 'Site visit' }),
        overwrite: () => call(deals, 'PUT', [{ id: ID('ren'), stage: 'Site visit' }]),
    };
    await db.insert(opportunities).values(deal('ren'));
    for (const [name, write] of Object.entries(writes)) {
        await setStages(LIST);
        between = rename('Site visit', 'Survey');
        const r = await write();
        assert.deepEqual([r.status, r.body.field], [400, 'stage'], `REGRESSION (${name}): stored under a name the org no longer has — ${JSON.stringify(r.body)}`);
        assert.deepEqual([(await rowOf('ren')).stage, await rowOf('ren_new')], ['Lead in', undefined], name);
        assert.ok((await stagesNow()).includes('Survey'));
    }
});

test('a save of the list that keeps the stage named lets the write through, on the list as it stands', async () => {
    await setStages(LIST);
    between = rename('Bid sent', 'Offer out');
    const made = await call(deals, 'POST', { id: ID('through'), opportunityName: 't', stage: 'Site visit', pipelineId: 'default' });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.equal((await rowOf('through')).stage, 'Site visit');
    await setStages(LIST);
    between = () => setStages(LIST.map((s) => (s.name === 'Bid sent' ? { ...s, weight: 55 } : s)));
    const moved = await call(deals, 'PUT', { id: ID('through'), stage: 'Bid sent' });
    assert.deepEqual([moved.status, (await rowOf('through')).probability], [200, 55], 'the default of the list as it stands');
    await setStages(LIST);
});

test('an org\'s first save of its stages, landing between a write\'s read of the app\'s stages and its write, is seen: the old name refused in words', async () => {
    const [own] = await db.delete(settings).where(eq(settings.orgId, A)).returning();
    try {
        between = () => db.insert(settings).values({ id: A, orgId: A, extra: { funnelStages: [{ name: 'Intro', weight: 20 }, ...CLOSES] } });
        const r = await call(deals, 'POST', { id: ID('first'), opportunityName: 'f', stage: 'Discovery', pipelineId: 'default' });
        assert.deepEqual([r.status, r.body.field, await rowOf('first')], [400, 'stage', undefined], JSON.stringify(r.body));
    } finally { await db.delete(settings).where(eq(settings.orgId, A)); await db.insert(settings).values(own); }
});

test('an org with no settings row of its own makes and moves deals as before; another org\'s list is neither read nor held', async () => {
    const [own] = await db.delete(settings).where(eq(settings.orgId, A)).returning();
    try {
        const made = await call(deals, 'POST', { id: ID('bare'), opportunityName: 'b', stage: 'Discovery', pipelineId: 'default' });
        assert.equal(made.status, 201, JSON.stringify(made.body));
        assert.equal((await call(deals, 'PUT', { id: ID('bare'), stage: 'Proposal' })).status, 200);
    } finally { await db.insert(settings).values(own); }
    between = () => setStages([{ name: 'Only B', weight: 5 }, ...CLOSES], B);
    assert.equal((await call(deals, 'POST', { id: ID('not_b'), opportunityName: 'b', stage: 'Site visit', pipelineId: 'default' })).status, 201);
    await setStages(LIST, B);
});

test('a create an earlier press made answers the deal as stored to who may read it; another org\'s id never', async () => {
    const body = { id: ID('twice'), opportunityName: 'Twice', stage: 'Lead in', pipelineId: 'default', salesRep: 'Itest DWR Rep' };
    const rep = { role: 'User', user: REP };
    assert.equal((await call(deals, 'POST', body, rep)).status, 201);
    await db.update(opportunities).set({ pipelineId: 'pl_moved' }).where(eq(opportunities.id, ID('twice')));
    const again = await call(deals, 'POST', body, rep);
    assert.deepEqual([again.status, again.body.code, again.body.opportunity.pipelineId], [409, 'idInUse', 'pl_moved']);
    await db.update(opportunities).set({ ownerId: ID('usr_admin'), salesRep: 'Itest DWR Admin' }).where(eq(opportunities.id, ID('twice')));
    assert.deepEqual((await call(deals, 'POST', body, rep)).body, { error: 'That deal id is already in use.', code: 'idInUse' });
    const other = await call(deals, 'POST', { ...body, salesRep: '' }, { org: B, user: 'clerk_itest_dwr_b' });
    assert.deepEqual([other.status, other.body], [409, { error: 'That deal id is already in use.' }]);
});

test('scored again: the deal of an accepted quote, with its revenue handed back; those of a contact merge and its Undo; every deal after a clear of the activities, and after a stage\'s weight changed — this org\'s alone', async () => {
    await setStages(LIST);
    const NONE = { score: -1, mark: 'old' };
    await db.insert(opportunities).values([deal('sc_quote', { dealScore: NONE }), deal('sc_merge', { dealScore: NONE }), deal('sc_rest', { dealScore: NONE }), { ...deal('sc_b', { dealScore: NONE, ownerId: null, salesRep: null }), orgId: B }]);
    const marks = async () => Object.fromEntries(await Promise.all(['sc_quote', 'sc_merge', 'sc_rest', 'sc_b'].map(async (x) => [x, (await rowOf(x)).dealScore?.mark ?? 'scored'])));
    await db.insert(quotes).values({ id: ID('q'), orgId: A, opportunityId: ID('sc_quote'), quoteNumber: 'Q-DWR-1', version: 1, name: 'Q', status: 'Sent to Customer', lineItems: [{ id: 'l1', name: 'Work', listPrice: 500, quantity: 3 }] });
    const ok = await call(quotesFn, 'PUT', { id: ID('q'), status: 'Accepted' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const accepted = await rowOf('sc_quote');
    assert.deepEqual([ok.body.deal, accepted.arr], [{ id: ID('sc_quote'), arr: '1500.00', dealScore: accepted.dealScore }, '1500.00']);
    assert.deepEqual(await marks(), { sc_quote: 'scored', sc_merge: 'old', sc_rest: 'old', sc_b: 'old' });

    const person = (x) => ({ id: ID(x), orgId: A, firstName: 'Ina', lastName: 'Dwrmerge' });
    await db.insert(contacts).values([person('c1'), person('c2')]);
    await db.insert(activities).values({ id: ID('act'), orgId: A, opportunityId: ID('sc_merge'), contactId: ID('c2'), type: 'Call', date: '2026-12-01' });
    const merged = await call(mergeFn, 'POST', { entityType: 'contact', survivorId: ID('c1'), archivedId: ID('c2') });
    assert.equal(merged.status, 200, JSON.stringify(merged.body));
    assert.deepEqual(await marks(), { sc_quote: 'scored', sc_merge: 'scored', sc_rest: 'old', sc_b: 'old' });
    await db.update(opportunities).set({ dealScore: NONE }).where(eq(opportunities.id, ID('sc_merge')));
    const undone = await call(mergeFn, 'POST', { reverse: true, mergeLogId: merged.body.mergeLogId });
    assert.equal(undone.status, 200, JSON.stringify(undone.body));
    assert.deepEqual(await marks(), { sc_quote: 'scored', sc_merge: 'scored', sc_rest: 'old', sc_b: 'old' });

    assert.equal((await call(actsFn, 'DELETE', null, { qs: { clear: 'true' } })).status, 200);
    assert.deepEqual(await marks(), { sc_quote: 'scored', sc_merge: 'scored', sc_rest: 'scored', sc_b: 'old' });

    const weight = (await rowOf('sc_rest')).dealScore.weight;
    const r = await call(settingsFn, 'PUT', { funnelStages: LIST.map((s) => (s.name === 'Lead in' ? { ...s, weight: 45 } : s)) });
    assert.deepEqual([r.status, r.body.dealsRescored > 0], [200, true], JSON.stringify(r.body));
    assert.deepEqual([weight, (await rowOf('sc_rest')).dealScore.weight], [10, 45]);
    assert.equal((await marks()).sc_b, 'old', 'ISOLATION');
    assert.equal((await db.select().from(opportunities).where(and(eq(opportunities.orgId, B), eq(opportunities.id, ID('sc_b')))))[0].dealScore.mark, 'old');
});
