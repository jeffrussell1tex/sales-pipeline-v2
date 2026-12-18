// tests/integration/spiff-claims.itest.mjs
// §0.367 (B13 + the SPIFF hardening) against the real test database: a SPIFF claim is its member's by id
// (spiff_claims.rep_id), not by the name it holds. Proves, with the real handler and drizzle's own SQL:
//   STAMP    a Sales Rep's claim is filed for her, by her member id and her roster name now — a body's rep is not read;
//            an Admin's or a Manager's names the member by id (Q14 A) — none is refused in words, a member of another
//            org refused 404 naming repId; a deactivated member may be filed for
//   READS    (Q4 A) an Admin and a Manager read every claim of the org; a Sales Rep her own — by id, a claim filed
//            before rep_id by her name; a Dispatcher, Technician or Read-only member reads none, the claims naming them too
//   FIGURES  what a claim is worth is the server's, from the SPIFF and the deal as stored — flat, percent of ARR,
//            multiplier; the body's amount, names and times are not read
//   NEW      (Q5 A) a new claim names an active SPIFF, a won deal, a Sales Rep's own deal by owner id — each refused in words
//   MOVES    (Q6 A) a status moves pending → approved or rejected, approved → paid, by the status the screen saw
//            (fromStatus) held in the write; any other move refused; the approver the server's
//   OLD      a claim filed before rep_id is read and edited by its name — a write held to that name with rep_id null,
//            so a claim given another member's id between the check and the write is decided by its id (CRITIQUE M6)
//   BODY     a body that is not JSON, or a status no claim has, is said in words — never the catch's 500
//   ORG B    reads none of A's claims, files on none of A's members or deals, edits none of A's claims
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

// The other session's write, staged: once, when armed, the moment the rep's check (resolveCaller) returns.
let armed = null;
const lib = await import('../../netlify/functions/_lib.mjs');
mock.module(new URL('../../netlify/functions/_lib.mjs', import.meta.url).href, {
    namedExports: {
        ...lib, resolveCaller: async (...a) => { const r = await lib.resolveCaller(...a); const h = armed; armed = null; if (h) await h(); return r; },
        // §0.367 review (tests-5): a change to the deal standing in for another session's write — run once when armed as the
        // batch's first statement, in place of the deal's row lock and in the claim's own transaction (an UPDATE takes that lock
        // itself; no second session runs here) — landed after the deal was read, before the claim is checked against it, on the
        // real database: the deal-as-read hold (dealAsRead) must refuse it and the batch roll back whole.
        rowLock: (...a) => { const h = armedLock; armedLock = null; return h ? h(...a) : lib.rowLock(...a); },
    },
});
let armedLock = null;

const { handler } = await import('../../netlify/functions/spiff-claims.mjs');
const { db } = await import('../../db/index.js');
const { users, spiffClaims, opportunities, settings, auditLog } = await import('../../db/schema.js');
const { eq, and, inArray } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

// ORG NAMESPACE: this file owns 'itest_spiffid_*', and only this file writes to it.
const A = 'itest_spiffid_A', B = 'itest_spiffid_B';
const P = (s) => `itest_spiffid_${s}`;
const USR = { admin: P('admin'), mgr: P('mgr'), karen: P('karen'), ravi: P('ravi'), ro: P('ro'), disp: P('disp'), dee: P('dee'), repB: P('rep_b') };
const CLERK = Object.fromEntries(Object.keys(USR).map((k) => [k, `clerk_${P(k)}`]));
const AS = {
    admin: { role: 'Admin', user: CLERK.admin }, mgr: { role: 'Manager', user: CLERK.mgr },
    karen: { role: 'User', user: CLERK.karen }, ravi: { role: 'User', user: CLERK.ravi },
    ro: { role: 'ReadOnly', user: CLERK.ro }, disp: { role: 'Dispatcher', user: CLERK.disp },
    tech: { role: 'Technician', user: CLERK.karen }, repB: { role: 'User', user: CLERK.repB, org: B }, adminB: { role: 'Admin', user: CLERK.repB, org: B },
};
const SP = { flat: P('sp_flat'), pct: P('sp_pct'), mult: P('sp_mult'), off: P('sp_off'), bad: P('sp_bad'), b: P('sp_b') };
const DEAL = { k: P('deal_k'), k2: P('deal_k2'), k3: P('deal_k3'), r: P('deal_r'), open: P('deal_open'), nobody: P('deal_nobody'), b: P('deal_b'),
    ropen: P('deal_ropen'), neg: P('deal_neg'), moved: P('deal_moved') };

const call = async (method, body, { role = 'User', user = CLERK.karen, org = A } = {}, { raw = false, id = null } = {}) => {
    const r = await handler({ httpMethod: method, headers: { 'x-test-org': org, 'x-test-role': role, 'x-test-user': user, 'content-type': 'application/json' },
        body: raw ? body : body === undefined ? null : JSON.stringify(body), queryStringParameters: id ? { id } : {} });
    let parsed = {};
    try { parsed = JSON.parse(r.body || '{}'); } catch { /* not JSON */ }
    return { status: r.statusCode, body: parsed };
};
const rowOf = async (id) => (await db.select().from(spiffClaims).where(and(eq(spiffClaims.id, id), eq(spiffClaims.orgId, A))))[0];
const listed = async (who) => (await call('GET', undefined, who)).body.spiffClaims?.map((c) => c.id).sort();
const file = (tag, more = {}) => ({ id: P(tag), spiffId: SP.flat, opportunityId: DEAL.k, ...more });
const seed = async (tag, more = {}) => {
    const id = P(tag);
    await db.delete(spiffClaims).where(and(eq(spiffClaims.id, id), eq(spiffClaims.orgId, A)));
    await db.insert(spiffClaims).values({ id, orgId: A, spiffId: SP.flat, spiffName: 'Flat push', repName: 'Karen Spiffid', repId: USR.karen, amount: '100.00', status: 'pending', ...more });
    return id;
};

const ORGS = [A, B];
const cleanup = async () => {
    for (const t of [spiffClaims, auditLog, opportunities, settings, users]) await db.delete(t).where(inArray(t.orgId, ORGS));
};
before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(settings).values([
        { id: P('settings_A'), orgId: A, extra: { spiffs: [
            { id: SP.flat, name: 'Flat push', type: 'flat', amount: 100, active: true },
            { id: SP.pct, name: 'Percent push', type: 'pct', amount: 10, active: true },
            { id: SP.mult, name: 'Double commission', type: 'multiplier', amount: 2, active: true },
            { id: SP.off, name: 'Old push', type: 'flat', amount: 50, active: false },
            { id: SP.bad, name: 'Broken push', type: 'pct', amount: 250, active: true },
        ] } },
        { id: P('settings_B'), orgId: B, extra: { spiffs: [{ id: SP.b, name: 'B push', type: 'flat', amount: 10, active: true }] } },
    ]);
    const u = (id, org, clerkUserId, name, role, more = {}) => ({ id, orgId: org, clerkUserId, name, email: `${id}@itest-spiffid.invalid`, role, active: true, ...more });
    await db.insert(users).values([
        u(USR.admin, A, CLERK.admin, 'Ada Spiffid', 'Admin'), u(USR.mgr, A, CLERK.mgr, 'Max Spiffid', 'Manager'),
        u(USR.karen, A, CLERK.karen, 'Karen Spiffid', 'User'), u(USR.ravi, A, CLERK.ravi, 'Ravi Spiffid', 'User'),
        u(USR.ro, A, CLERK.ro, 'Rory Spiffid', 'ReadOnly'), u(USR.disp, A, CLERK.disp, 'Dana Spiffid', 'Dispatcher'),
        u(USR.dee, A, null, 'Dee Spiffid', 'User', { active: false, profile: { status: 'Inactive' } }),
        u(USR.repB, B, CLERK.repB, 'Bo Spiffid', 'User'),
    ]);
    lib.invalidateRoster();
    const deal = (id, org, ownerId, stage = 'Closed Won', more = {}) => ({ id, orgId: org, pipelineId: 'default', stage, opportunityName: `Deal ${id}`, account: 'Spiffid Co', ownerId, arr: '12345.67', ...more });
    await db.insert(opportunities).values([
        deal(DEAL.k, A, USR.karen), deal(DEAL.k2, A, USR.karen), deal(DEAL.k3, A, USR.karen, 'Closed Won', { arr: null }), deal(DEAL.r, A, USR.ravi),
        deal(DEAL.open, A, USR.karen, 'Proposal'), deal(DEAL.nobody, A, null), deal(DEAL.b, B, USR.repB),
        deal(DEAL.ropen, A, USR.ravi, 'Negotiation'), deal(DEAL.neg, A, USR.karen, 'Closed Won', { arr: '-500.00' }), deal(DEAL.moved, A, USR.karen),
    ]);
});
after(async () => { armed = null; armedLock = null; await cleanup(); });

test('STAMP: a Sales Rep files for herself, by her member id and roster name — the body\'s rep, amount, status and times are not read', async () => {
    const r = await call('POST', file('stamp', { repId: USR.ravi, repName: 'Ravi Spiffid', amount: 9999, status: 'paid', approvedBy: 'Karen', paidAt: '2026-01-01', claimedAt: '2020-01-01' }), AS.karen);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const row = await rowOf(P('stamp'));
    assert.deepEqual([row.repId, row.repName, Number(row.amount), row.status, row.approvedBy, row.paidAt, row.spiffType, row.spiffName],
        [USR.karen, 'Karen Spiffid', 100, 'pending', null, null, 'flat', 'Flat push'], 'REGRESSION: a claim filed by a name, or for another member, or at the body\'s amount');
    assert.ok(Math.abs(new Date(r.body.spiffClaim.claimedAt) - Date.now()) < 24 * 3600 * 1000, 'filed now — never the body\'s date (a day either way: a zoneless timestamp reads in the process\'s zone)');
    assert.equal((await db.select().from(auditLog).where(and(eq(auditLog.orgId, A), eq(auditLog.entityId, P('stamp'))))).length, 1, 'audited once');
});

test('STAMP: an Admin or a Manager names the member by id — none refused in words, a member of another org or none at all 404, a deactivated member taken', async () => {
    const none = await call('POST', file('pick_none', { opportunityId: DEAL.r, repName: 'Ravi Spiffid' }), AS.mgr);
    assert.deepEqual([none.status, none.body], [400, { error: 'Choose the member this claim is for.', field: 'repId' }]);
    for (const [tag, repId] of [['pick_b', USR.repB], ['pick_gone', P('nobody_at_all')]]) {
        const r = await call('POST', file(tag, { opportunityId: DEAL.r, repId }), AS.admin);
        assert.deepEqual([r.status, r.body.field], [404, 'repId'], `${tag}: ${JSON.stringify(r.body)}`);
        assert.equal(await rowOf(P(tag)), undefined, `${tag}: nothing written`);
    }
    const r = await call('POST', file('pick_ravi', { opportunityId: DEAL.r, repId: USR.ravi, repName: 'Somebody Else' }), AS.mgr);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual([r.body.spiffClaim.repId, r.body.spiffClaim.repName], [USR.ravi, 'Ravi Spiffid'], 'the member picked, by id — their roster name now');
    const dee = await call('POST', file('pick_dee', { opportunityId: DEAL.r, spiffId: SP.pct, repId: USR.dee }), AS.admin);
    assert.equal(dee.status, 201, `a deactivated member may be filed for (Q14 A): ${JSON.stringify(dee.body)}`);
    // A Manager files on any won deal of the org — another member's deal, for a member who does not own it.
    const across = await call('POST', file('pick_across', { opportunityId: DEAL.k2, spiffId: SP.mult, repId: USR.ravi }), AS.mgr);
    assert.equal(across.status, 201, JSON.stringify(across.body));
});

test('FIGURES: the server works out what a claim is worth from the SPIFF and the deal as stored — flat, percent of ARR, multiplier; no ARR, no percent amount; a SPIFF it cannot read is refused', async () => {
    const pct = await call('POST', file('fig_pct', { spiffId: SP.pct, opportunityId: DEAL.k2, amount: 1 }), AS.karen);
    assert.equal(pct.status, 201, JSON.stringify(pct.body));
    assert.deepEqual([Number(pct.body.spiffClaim.amount), Number(pct.body.spiffClaim.dealArr), pct.body.spiffClaim.spiffType], [1234.57, 12345.67, 'pct'], '10% of the deal\'s ARR, to the cent');
    const mult = await call('POST', file('fig_mult', { spiffId: SP.mult, opportunityId: DEAL.k, multiplier: 50 }), AS.karen);
    assert.equal(mult.status, 201, JSON.stringify(mult.body));
    assert.deepEqual([Number(mult.body.spiffClaim.amount), Number(mult.body.spiffClaim.multiplier)], [0, 2]);
    const noArr = await call('POST', file('fig_noarr', { spiffId: SP.pct, opportunityId: DEAL.k3 }), AS.karen);
    assert.equal(noArr.status, 201, JSON.stringify(noArr.body));
    assert.equal(noArr.body.spiffClaim.amount, null, 'a percent of no ARR is no amount — never 0');
    const bad = await call('POST', file('fig_bad', { spiffId: SP.bad, opportunityId: DEAL.k }), AS.karen);
    assert.deepEqual([bad.status, bad.body.code, bad.body.field], [400, 'spiffAmount', 'spiffId'], JSON.stringify(bad.body));
    assert.equal(await rowOf(P('fig_bad')), undefined);
});

test('NEW: a new claim names an active SPIFF, a won deal, and a Sales Rep\'s own deal by owner id — each refused in words, nothing written', async () => {
    for (const [tag, more, who, status, code] of [
        ['new_off', { spiffId: SP.off, opportunityId: DEAL.k2 }, AS.karen, 400, 'inactive'],
        ['new_open', { opportunityId: DEAL.open }, AS.karen, 400, 'notWon'],
        ['new_open_m', { opportunityId: DEAL.open, repId: USR.karen }, AS.mgr, 400, 'notWon'],
        ['new_ravi', { opportunityId: DEAL.r }, AS.karen, 403, 'notYourDeal'],
        ['new_nobody', { opportunityId: DEAL.nobody }, AS.karen, 403, 'notYourDeal'],
    ]) {
        const r = await call('POST', file(tag, more), who);
        assert.deepEqual([r.status, r.body.code], [status, code], `${tag}: ${JSON.stringify(r.body)}`);
        assert.equal(await rowOf(P(tag)), undefined, `${tag}: nothing written`);
    }
    const b = await call('POST', file('new_bdeal', { opportunityId: DEAL.b }), AS.karen);
    assert.deepEqual([b.status, b.body.field], [404, 'opportunityId'], 'another org\'s deal');
    const bs = await call('POST', file('new_bspiff', { spiffId: SP.b }), AS.karen);
    assert.deepEqual([bs.status, bs.body.field], [404, 'spiffId'], 'another org\'s SPIFF');
});

test('NEW (§0.367 review): a rep naming another member\'s open deal is told it is not hers, never its stage; a percent of a negative ARR is refused in words; nothing written', async () => {
    const r = await call('POST', file('rv_ropen', { opportunityId: DEAL.ropen }), AS.karen);
    assert.deepEqual([r.status, r.body.code], [403, 'notYourDeal'], JSON.stringify(r.body));
    assert.ok(!/Negotiation/.test(r.body.error), `REGRESSION: a rep told the stage of a deal she may not read: ${r.body.error}`);
    const m = await call('POST', file('rv_ropen_m', { opportunityId: DEAL.ropen, repId: USR.ravi }), AS.mgr);
    assert.deepEqual([m.status, m.body.code], [400, 'notWon'], 'a Manager reads every deal');
    for (const [tag, who, more] of [['rv_neg', AS.karen, {}], ['rv_neg_a', AS.admin, { repId: USR.karen }]]) {
        const n = await call('POST', file(tag, { spiffId: SP.pct, opportunityId: DEAL.neg, ...more }), who);
        assert.deepEqual([n.status, n.body.code, n.body.field], [400, 'dealArr', 'opportunityId'], `REGRESSION (${tag}): a claim worked out below 0: ${JSON.stringify(n.body)}`);
    }
    for (const tag of ['rv_ropen', 'rv_ropen_m', 'rv_neg', 'rv_neg_a']) assert.equal(await rowOf(P(tag)), undefined, `${tag}: nothing written`);
});

test('DEAL AS READ (§0.367 review, tests-5): a deal moved off Closed Won, repriced or handed to another member after it was read is a 409 stale, nothing filed; a Manager files on an unowned deal and on one with no ARR — the holds\' nulls on the real database', async () => {
    const moves = [['st_stage', { stage: 'Negotiation' }], ['st_arr', { arr: '1.00' }], ['st_owner', { ownerId: USR.ravi }], ['st_noarr', { arr: null }]];
    for (const [tag, change] of moves) {
        armedLock = () => db.update(opportunities).set(change).where(and(eq(opportunities.id, DEAL.moved), eq(opportunities.orgId, A)));
        const r = await call('POST', file(tag, { opportunityId: DEAL.moved, spiffId: SP.pct, repId: USR.karen }), AS.mgr);
        assert.equal(armedLock, null, `${tag}: the write was staged`);
        assert.deepEqual([r.status, r.body.code], [409, 'stale'], `REGRESSION (${tag}): a claim filed on a deal changed since it was read: ${JSON.stringify(r.body)}`);
        assert.equal(await rowOf(P(tag)), undefined, `${tag}: nothing written`);
        const [d] = await db.select().from(opportunities).where(and(eq(opportunities.id, DEAL.moved), eq(opportunities.orgId, A)));
        assert.deepEqual([d.stage, d.arr, d.ownerId], ['Closed Won', '12345.67', USR.karen], `${tag}: the batch rolled back whole`);
    }
    // The same staged write that changes nothing the claim read: filed.
    armedLock = () => db.update(opportunities).set({ account: 'Spiffid Co' }).where(and(eq(opportunities.id, DEAL.moved), eq(opportunities.orgId, A)));
    const same = await call('POST', file('st_same', { opportunityId: DEAL.moved, spiffId: SP.pct, repId: USR.karen }), AS.mgr);
    assert.equal(same.status, 201, `a write that moves nothing the claim read: ${JSON.stringify(same.body)}`);
    for (const [tag, dealId, spiffId] of [['st_nobody', DEAL.nobody, SP.pct], ['st_k3', DEAL.k3, SP.flat]]) {
        const r = await call('POST', file(tag, { opportunityId: dealId, spiffId, repId: USR.karen }), AS.mgr);
        assert.equal(r.status, 201, `${tag}: owner_id / arr "is not distinct from" a null on the real database: ${JSON.stringify(r.body)}`);
        assert.equal((await rowOf(P(tag))).repId, USR.karen);
    }
});

test('READS (Q4 A): an Admin and a Manager read every claim; a Sales Rep her own by id, and by her name one filed before rep_id; a Dispatcher, Technician or Read-only member none — the claims naming them too', async () => {
    await db.delete(spiffClaims).where(eq(spiffClaims.orgId, A));
    const mine = await seed('r_mine');
    const old = await seed('r_old', { repId: null, repName: '  KAREN spiffid ' });
    const oldRavi = await seed('r_old_ravi', { repId: null, repName: 'Ravi Spiffid' });
    // Her name, but another member's id: the id decides.
    const namesake = await seed('r_namesake', { repId: USR.ravi, repName: 'Karen Spiffid' });
    const ro = await seed('r_ro', { repId: USR.ro, repName: 'Rory Spiffid' });
    const disp = await seed('r_disp', { repId: USR.disp, repName: 'Dana Spiffid' });
    const all = [mine, old, oldRavi, namesake, ro, disp].sort();
    assert.deepEqual(await listed(AS.admin), all);
    assert.deepEqual(await listed(AS.mgr), all);
    assert.deepEqual(await listed(AS.karen), [mine, old].sort(), 'REGRESSION: a rep reads another\'s claim, or misses her own');
    assert.deepEqual(await listed(AS.ravi), [oldRavi, namesake].sort());
    for (const who of ['ro', 'disp', 'tech']) assert.deepEqual(await listed(AS[who]), [], `${who}: a claim naming them is read by no role but a Sales Rep's, an Admin's and a Manager's`);
    assert.deepEqual(await listed({ role: 'Nonsense', user: CLERK.karen }), [], 'an unknown role reads none');
    assert.deepEqual(await listed(AS.adminB), [], 'ORG B: none of A\'s');
});

test('MOVES (Q6 A): pending → approved → paid, pending → rejected, by the status the screen saw; any other move, a stale one and a status no claim has refused in words; the approver the server\'s', async () => {
    const id = await seed('m_one');
    const skip = await call('PUT', { id, status: 'paid', fromStatus: 'pending' }, AS.mgr);
    assert.deepEqual([skip.status, skip.body.code], [409, 'move'], JSON.stringify(skip.body));
    const up = await call('PUT', { id, status: 'approved', fromStatus: 'pending', approvedBy: 'Someone Else', approvedAt: '2020-01-01' }, AS.mgr);
    assert.equal(up.status, 200, JSON.stringify(up.body));
    let row = await rowOf(id);
    assert.deepEqual([row.status, row.approvedBy], ['approved', 'Max Spiffid'], 'the approver the server\'s — the Manager\'s roster name');
    assert.ok(Math.abs(row.approvedAt - Date.now()) < 24 * 3600 * 1000);
    assert.equal(up.body.spiffClaim.status, 'approved', 'the claim as it stands handed back');
    const stale = await call('PUT', { id, status: 'rejected', fromStatus: 'pending' }, AS.mgr);
    assert.deepEqual([stale.status, stale.body.error], [409, 'This claim is approved now — it changed since it was loaded. Nothing was saved; reload to see it.']);
    const back = await call('PUT', { id, status: 'pending', fromStatus: 'approved' }, AS.admin);
    assert.deepEqual([back.status, back.body.code], [409, 'move'], 'no move back to pending');
    const paid = await call('PUT', { id, status: 'paid', fromStatus: 'approved' }, AS.admin);
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    row = await rowOf(id);
    assert.deepEqual([row.status, row.approvedBy, !!row.paidAt], ['paid', 'Max Spiffid', true], 'paid, the approval kept');
    const odd = await call('PUT', { id, status: 'done', fromStatus: 'paid' }, AS.admin);
    assert.deepEqual([odd.status, odd.body.field], [400, 'status']);
    const rej = await seed('m_two');
    assert.equal((await call('PUT', { id: rej, status: 'rejected', fromStatus: 'pending' }, AS.mgr)).status, 200);
    assert.equal((await rowOf(rej)).status, 'rejected');
    // A rep never moves a status, her own claim too.
    const mine = await seed('m_three');
    assert.equal((await call('PUT', { id: mine, status: 'approved', fromStatus: 'pending' }, AS.karen)).status, 403);
    assert.equal((await rowOf(mine)).status, 'pending');
});

test('OLD: a claim filed before rep_id is edited by its name — and one given another member\'s id between the check and the write is decided by its id (CRITIQUE M6)', async () => {
    const old = await seed('o_one', { repId: null, repName: ' karen SPIFFID ' });
    const ok = await call('PUT', { id: old, note: 'by her name' }, AS.karen);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.deepEqual([(await rowOf(old)).note, (await rowOf(old)).repName, (await rowOf(old)).repId], ['by her name', ' karen SPIFFID ', null], 'the name and the empty id left as stored');
    const ravis = await seed('o_two', { repId: null, repName: 'Ravi Spiffid' });
    const theirs = await call('PUT', { id: ravis, note: 'not hers' }, AS.karen);
    assert.deepEqual([theirs.status, theirs.body.error], [403, 'You can only edit your own claims.']);
    // The backfill gives it Ravi's id (a namesake's claim) after the rep's check read it as hers.
    const filled = await seed('o_three', { repId: null, repName: 'Karen Spiffid' });
    armed = async () => { await db.update(spiffClaims).set({ repId: USR.ravi }).where(and(eq(spiffClaims.id, filled), eq(spiffClaims.orgId, A))); };
    const raced = await call('PUT', { id: filled, note: 'raced' }, AS.karen);
    assert.equal(armed, null, 'the write ran between');
    assert.deepEqual([raced.status, raced.body.error], [403, 'You can only edit your own claims.'], 'REGRESSION: a namesake\'s claim edited by the name the check read');
    assert.equal((await rowOf(filled)).note, null, 'nothing written');
});

test('BODY: a body that is not JSON, or JSON that is no object, is a 400 in words — never the catch\'s 500; a claim\'s fixed fields are refused only when changed', async () => {
    for (const [method, body] of [['POST', '{not json'], ['PUT', '{not json'], ['POST', '"a string"'], ['PUT', '[1]']]) {
        const r = await call(method, body, AS.mgr, { raw: true });
        assert.deepEqual([r.status, r.body.error], [400, 'The claim could not be read — send it as JSON.'], `${method} ${body}`);
    }
    const id = await seed('f_one');
    const same = await call('PUT', { id, spiffId: SP.flat, repName: 'Karen Spiffid', repId: USR.karen, amount: '100.00', note: 'sent back whole' }, AS.mgr);
    assert.equal(same.status, 200, `a claim sent back as stored names nothing anew: ${JSON.stringify(same.body)}`);
    for (const [field, value] of [['amount', 1], ['repId', USR.ravi], ['opportunityId', DEAL.k2], ['spiffId', SP.pct]]) {
        const r = await call('PUT', { id, [field]: value }, AS.admin);
        assert.deepEqual([r.status, r.body.field], [400, field], `${field}: ${JSON.stringify(r.body)}`);
    }
    const row = await rowOf(id);
    assert.deepEqual([Number(row.amount), row.repId, row.spiffId, row.note], [100, USR.karen, SP.flat, 'sent back whole']);
});

test('ORG B: files on none of A\'s members or deals, edits and deletes none of A\'s claims', async () => {
    const id = await seed('b_target');
    const was = await rowOf(id);
    const forA = await call('POST', { id: P('b_for_a'), spiffId: SP.b, repId: USR.karen }, AS.adminB);
    assert.deepEqual([forA.status, forA.body.field], [404, 'repId'], 'A\'s member, from B');
    const onA = await call('POST', { id: P('b_on_a'), spiffId: SP.b, opportunityId: DEAL.k, repId: USR.repB }, AS.adminB);
    assert.deepEqual([onA.status, onA.body.field], [404, 'opportunityId'], 'A\'s deal, from B');
    const edit = await call('PUT', { id, note: 'from B', status: 'approved', fromStatus: 'pending' }, AS.adminB);
    assert.equal(edit.status, 404, JSON.stringify(edit.body));
    await call('DELETE', undefined, AS.adminB, { id });
    assert.deepEqual(await rowOf(id), was, 'REGRESSION: org B changed org A\'s claim');
    const mine = await call('POST', { id: P('b_own'), spiffId: SP.b, opportunityId: DEAL.b }, AS.repB);
    assert.equal(mine.status, 201, JSON.stringify(mine.body));
    assert.deepEqual([mine.body.spiffClaim.orgId, mine.body.spiffClaim.repId], [B, USR.repB]);
    assert.ok(!(await listed(AS.admin)).includes(P('b_own')), 'A reads none of B\'s');
});
