// tests/integration/dispatch-customer.itest.mjs
//
// A pick is saved as the record picked — Dispatch's customer (state §0.214; batch 2 of OPEN_ITEMS §1 item 1; Jeff,
// 28 Oct: "Refuse, name both", "Refuse it"). Against the test database, through the real handlers:
//   I1  a second customer for one account (a merge's leftover, before §0.318) cannot be stored: the database's index
//       refuses it, nothing written. (quote -> job's refusal of a deal two customers stand for by its account — data
//       from before the index — is held on made-up rows, tests/dispatch-customer.test.mjs.)
//   I2  quote -> job on the unit's deal, where only the site (its twin, one name) has a customer: a customer is made
//       for the unit — the site's is never taken by its name.
//   I3  quote -> job on a deal with no account id, two customers of its name (punctuation aside): 409 by name.
//   I4  quote -> job on a deal whose account has no customer, beside one typed as "Acme Inc" for "Acme, Inc." and
//       linked to nothing: that customer — no second one made.
//   I5  the customer create: a second customer for an account another customer of this org stands for — 409 naming
//       it, nothing written; the same customer re-POSTed is answered with itself, nothing written (§0.290); org B's customer on
//       its own account of the same name is no bar.
//   I6  the customer edit: linking an account another customer stands for — 409, nothing written; a save of other
//       fields on a customer naming the account it holds saves (that it asks no account is held on the gate engine,
//       tests/customer-account.test.mjs).
//   I7  org B's rows are as seeded.
//   I8  quote -> job on a deal with no account id whose name is one live account's, that account's customer of
//       another name: that customer — as the placeholder finds it (the review: the server read no accounts and
//       made a second, unlinked customer).
//   I9  quote -> job on a deal with no account id whose one live account has no customer, beside a customer of the
//       deal's name linked to ANOTHER account: a customer made for the deal's own account, the job on it — never
//       on the other account.
//   I10 quote -> job on a deal still on a merged-away account by id: the customer of the account it was merged into.
//   J1  (state §0.319; Jeff, 1 Dec: "Check job saves on the server", "Pick one of them") a job saved by hand for a
//       deal two customers stand for by its name, naming a customer not one of them: 409 code dealCustomers, both
//       named, nothing written; naming one of them saves; a deal one customer stands for holds no job's customer;
//       a deal on a merged-away name holds none either (answered by an account pick; twin accounts, the same, in
//       tests/job-deal.test.mjs).
//   J2  the job's edit naming anew a customer not one of the deal's: 409, nothing written; an edit of other fields saves.
//   J3  New Job's ask (GET ?dealCustomers): the deal's hold — its customers and the 409's words — or none, and since
//       §0.444 who the deal's customer is; nothing written; org B asking org A's deal is answered none.
//   J4  (state §0.444) a deal whose text is not its account's name: the customer of the account's own name, linked to
//       nothing — by quote -> job and by New Job's create alike; each made a second one.
//   I11 quote -> job on a deal with no account id whose name only accounts merged into two others have: 409, the
//       accounts named, nothing written — never a customer of the merged-away name.
//
// The auth mock fakes the SIGN-IN only (dispatch-links.itest.mjs's pattern); every handler, gate and query is the
// real one.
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
            const userRole = event.headers?.['x-test-role'] || 'Admin';
            const userId = event.headers?.['x-test-user'] || `clerk_itest_dcust_${orgId}`;
            return { userId, orgId, userRole, managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: roleGate.requireWrite, requireRole: roleGate.requireRole,
    },
});
// No outbound email, text, webhook or automation.
const anyTemplate = new Proxy({}, { get: () => () => ({ subject: '', html: '', text: '' }) });
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: { sendEmail: async () => ({ success: true }), emailTemplates: anyTemplate },
});
mock.module(new URL('../../netlify/functions/send-sms.mjs', import.meta.url).href, {
    namedExports: { sendSms: async () => ({ success: true }), smsTemplates: anyTemplate, normalizePhone: (p) => p },
});
mock.module(new URL('../../netlify/functions/webhooks.mjs', import.meta.url).href, {
    namedExports: { dispatchWebhook: async () => {} },
});
mock.module(new URL('../../netlify/functions/dispatch-automations.mjs', import.meta.url).href, {
    namedExports: { dispatchAutomations: async () => {} },
});

const { handler: toJob } = await import('../../netlify/functions/quote-to-job.mjs');
const { handler: custFn } = await import('../../netlify/functions/dispatch-customers.mjs');
const { handler: jobFn } = await import('../../netlify/functions/dispatch-jobs.mjs');   // a job saved by hand (state §0.319)
const { db } = await import('../../db/index.js');
const { settings, users, accounts, opportunities, quotes, dispatchCustomers, dispatchJobs, dispatchJobLineItems,
        dispatchJobStatusHistory, auditLog } = await import('../../db/schema.js');
const { eq, and, inArray } = await import('drizzle-orm');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { assertTestSchema } = await import('./_schema-guard.mjs');

// ORG NAMESPACE: this file owns 'itest_dcust_*' — its two orgs, every row id it writes (ids are global keys) and its
// members' ids — and ONLY this file writes to it (guide §18b25).
const A = 'itest_dcust_A', B = 'itest_dcust_B';
const ORGS = [A, B];
const ID = (s) => 'itest_dcust_' + s;
const CLERK_A = 'clerk_itest_dcust_admin', CLERK_B = 'clerk_itest_dcust_b';

// Org A: Shell, its unit and its site (one name); Resinall, with its customer and a second of its name linked to nothing
// (a merge's leftover of two on one account cannot be stored since §0.318); Acme, Inc., with a
// customer typed as "Acme Inc" and linked to nothing; Lone Star, no customer. Org B: its own Resinall and customer.
const SHELL = ID('acc_shell'), UNIT = ID('acc_unit'), SITE = ID('acc_site'), RESINALL = ID('acc_resinall'),
      ACME = ID('acc_acme'), LONE = ID('acc_lone'), B_ACCT = ID('acc_b'),
      FIELD = ID('acc_field'), NORTH = ID('acc_north'), NORTH_HOLD = ID('acc_north_hold'),
      SURV = ID('acc_surv'), OLD = ID('acc_old'), GHOST1 = ID('acc_ghost1'), GHOST2 = ID('acc_ghost2');
const C_SITE = ID('c_site'), C_RES = ID('c_res'), C_RES_INC = ID('c_res_inc'), C_ACME = ID('c_acme'),
      C_TWIN1 = ID('c_twin1'), C_TWIN2 = ID('c_twin2'), C_B = ID('c_b'), C_FIELD = ID('c_field'), C_NORTH_HOLD = ID('c_north_hold'), C_SURV = ID('c_surv');
const D_RES = ID('d_res'), D_UNIT = ID('d_unit'), D_NOID = ID('d_noid'), D_ACME = ID('d_acme'), D_B = ID('d_b'),
      D_FIELD = ID('d_field'), D_NORTH = ID('d_north'), D_OLD = ID('d_old'), D_GHOST = ID('d_ghost'), D_GONE = ID('d_gone');
const GONE = ID('acc_deleted');   // an account id no row of the org holds — deleted since
const Q = (d) => ID('q_' + d);

const call = async (fn, method, { body, qs, org = A, user = CLERK_A } = {}) => {
    const res = await fn({
        httpMethod: method,
        headers: { 'x-test-org': org, 'x-test-role': 'Admin', 'x-test-user': user, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        queryStringParameters: qs || {},
    });
    let parsed = {};
    try { parsed = JSON.parse(res.body || '{}'); } catch { /* not JSON */ }
    return { status: res.statusCode, body: parsed };
};
const rowsOf = (table, org = A) => db.select().from(table).where(eq(table.orgId, org));
const one = async (table, id) => (await db.select().from(table).where(eq(table.id, id)))[0];

const TABLES = [dispatchJobStatusHistory, dispatchJobLineItems, dispatchJobs, dispatchCustomers, quotes, opportunities, accounts, users, auditLog, settings];
const cleanup = async () => {
    for (const t of TABLES) await db.delete(t).where(inArray(t.orgId, ORGS));
};

const B_TABLES = { accounts, opportunities, quotes, dispatchCustomers, dispatchJobs };
const bRows = async () => {
    const out = {};
    for (const [name, t] of Object.entries(B_TABLES)) out[name] = (await rowsOf(t, B)).sort((x, y) => x.id.localeCompare(y.id));
    return out;
};
let bSeeded;

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(settings).values([
        { id: 'settings_' + A, orgId: A, extra: { dispatchEnabled: true } },
        { id: 'settings_' + B, orgId: B, extra: { dispatchEnabled: true } },
    ]);
    await db.insert(users).values([
        { id: 'usr_itest_dcust_admin', orgId: A, clerkUserId: CLERK_A, name: 'Ada Dcust', email: 'ada@itest-dcust.local', role: 'Admin' },
        { id: 'usr_itest_dcust_b', orgId: B, clerkUserId: CLERK_B, name: 'Bea Dcust', email: 'bea@itest-dcust.local', role: 'Admin' },
    ]);
    invalidateRoster();
    await db.insert(accounts).values([
        { id: SHELL, orgId: A, name: 'Dcust Shell', accountTier: 'account' },
        { id: UNIT, orgId: A, name: 'Dcust Shell - Port Allen', accountTier: 'business_unit', parentAccountId: SHELL },
        { id: SITE, orgId: A, name: 'Dcust Shell - Port Allen', accountTier: 'site', parentAccountId: SHELL },
        { id: RESINALL, orgId: A, name: 'Dcust Resinall', accountTier: 'account' },
        { id: ID('acc_plain'), orgId: A, name: 'Dcust Plain Name', accountTier: 'account' },   // §0.444: its deal's text is another
        { id: ACME, orgId: A, name: 'Dcust Acme, Inc.', accountTier: 'account' },
        { id: LONE, orgId: A, name: 'Dcust Lone Star', accountTier: 'account' },
        { id: FIELD, orgId: A, name: 'Dcust Fieldco', accountTier: 'account' },
        { id: NORTH, orgId: A, name: 'Dcust North', accountTier: 'account' },
        { id: NORTH_HOLD, orgId: A, name: 'Dcust North Holdings', accountTier: 'account' },
        { id: SURV, orgId: A, name: 'Dcust Survivor', accountTier: 'account' },
        { id: OLD, orgId: A, name: 'Dcust Survivor, Inc.', accountTier: 'account', mergeArchived: true, mergedIntoId: SURV },
        { id: GHOST1, orgId: A, name: 'Dcust Ghost', accountTier: 'account', mergeArchived: true, mergedIntoId: SURV },
        { id: GHOST2, orgId: A, name: 'Dcust Ghost', accountTier: 'account', mergeArchived: true, mergedIntoId: FIELD },
        { id: B_ACCT, orgId: B, name: 'Dcust Resinall', accountTier: 'account' },
    ]);
    await db.insert(dispatchCustomers).values([
        { id: C_SITE, orgId: A, name: 'Dcust Shell - Port Allen', accountId: SITE, customerNumber: 'CUST-0001' },
        { id: C_RES, orgId: A, name: 'Dcust Resinall', accountId: RESINALL, customerNumber: 'CUST-0002' },
        { id: C_RES_INC, orgId: A, name: 'Dcust Resinall, Inc.', accountId: null, customerNumber: 'CUST-0003' },   // on no account since §0.318
        { id: C_ACME, orgId: A, name: 'Dcust Acme Inc', accountId: null, customerNumber: 'CUST-0004' },
        { id: C_TWIN1, orgId: A, name: 'Dcust Twin Co', accountId: null, customerNumber: 'CUST-0005' },
        { id: C_TWIN2, orgId: A, name: 'DCUST TWIN CO.', accountId: null, customerNumber: 'CUST-0006' },
        { id: C_FIELD, orgId: A, name: 'Dcust Fieldco Service Dept', accountId: FIELD, customerNumber: 'CUST-0007' },
        { id: C_NORTH_HOLD, orgId: A, name: 'Dcust North', accountId: NORTH_HOLD, customerNumber: 'CUST-0008' },
        { id: C_SURV, orgId: A, name: 'Dcust Survivor', accountId: SURV, customerNumber: 'CUST-0009' },
        { id: ID('c_plain'), orgId: A, name: 'Dcust Plain Name', accountId: null, customerNumber: 'CUST-0010' },
        { id: C_B, orgId: B, name: 'Dcust Resinall', accountId: B_ACCT, customerNumber: 'CUST-0001' },
    ]);
    const deal = (id, org, account, accountId) => ({ id, orgId: org, pipelineId: 'pipe_itest', stage: 'Closed Won', opportunityName: `Deal ${id}`, account, accountId });
    await db.insert(opportunities).values([
        deal(D_RES, A, 'Dcust Older Text', ID('acc_plain')),
        deal(D_UNIT, A, 'Dcust Shell - Port Allen', UNIT),
        deal(D_NOID, A, 'Dcust Twin Co', null),
        deal(D_ACME, A, 'Dcust Acme, Inc.', ACME),
        deal(D_FIELD, A, 'dcust fieldco', null),
        deal(D_NORTH, A, 'Dcust North', null),
        deal(D_OLD, A, 'Dcust Survivor, Inc.', OLD),
        deal(D_GHOST, A, 'Dcust Ghost', null),
        deal(D_GONE, A, 'Dcust Gone Co', GONE),
        deal(D_B, B, 'Dcust Resinall', B_ACCT),
    ]);
    const quote = (d, org, n) => ({ id: Q(d), orgId: org, opportunityId: d, quoteNumber: `Q-DC-${n}`, version: 1, name: `Quote ${n} v1`, status: 'Accepted', lineItems: [] });
    await db.insert(quotes).values([quote(D_RES, A, 1), quote(D_UNIT, A, 2), quote(D_NOID, A, 3), quote(D_ACME, A, 4), quote(D_B, B, 5),
        quote(D_FIELD, A, 6), quote(D_NORTH, A, 7), quote(D_OLD, A, 8), quote(D_GHOST, A, 9), quote(D_GONE, A, 10)]);
    bSeeded = await bRows();
});

after(async () => { await cleanup(); });

// Moved by design in §0.318 (Jeff, 1 Dec: "Block duplicate customers"): the leftover the old I1 seeded — two customers on
// Resinall — is refused by the database now; quote -> job's refusal of such data is held on made-up rows
// (tests/dispatch-customer.test.mjs, customerForDeal's 'many' by account), and the new rule's writes in
// tests/integration/customer-account.itest.mjs.
test('I1 — a second customer for one account cannot be stored: the database refuses it, nothing written', async () => {
    const custBefore = (await rowsOf(dispatchCustomers)).length;
    await assert.rejects(db.update(dispatchCustomers).set({ accountId: RESINALL }).where(eq(dispatchCustomers.id, C_RES_INC)),
        (e) => [e, e?.cause].some((x) => x?.code === '23505' && String(x?.constraint || x?.message || '').includes('dispatch_customers_org_account_uq')), 'refused by the index');
    assert.equal((await one(dispatchCustomers, C_RES_INC)).accountId, null, 'nothing written');
    assert.equal((await rowsOf(dispatchCustomers)).length, custBefore);
    assert.equal((await rowsOf(dispatchJobs)).length, 0, 'no job');
});

test("I2 — quote -> job on the unit's deal: the site's customer (the twin's, one name) is never taken — the unit gets its own", async () => {
    const r = await call(toJob, 'POST', { body: { quoteId: Q(D_UNIT) } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.customerCreated, true, 'REGRESSION: the job put on the site\'s customer by its name');
    assert.notEqual(r.body.job.customerId, C_SITE);
    const made = await one(dispatchCustomers, r.body.job.customerId);
    assert.deepEqual([made.orgId, made.accountId, made.name], [A, UNIT, 'Dcust Shell - Port Allen']);
    assert.equal(r.body.job.accountId, UNIT);
});

test('I3 — quote -> job on a deal with no account id, two customers of its name (case and punctuation aside): 409 by name, nothing written', async () => {
    const jobsBefore = (await rowsOf(dispatchJobs)).length;
    const custBefore = (await rowsOf(dispatchCustomers)).length;
    const r = await call(toJob, 'POST', { body: { quoteId: Q(D_NOID) } });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.equal(r.body.error, "More than one dispatch customer is named “Dcust Twin Co” — “Dcust Twin Co” (CUST-0005), “DCUST TWIN CO.” (CUST-0006). The deal is linked to no account: link it to its account, or rename one of these customers under Dispatch → Customers, then create the job again.");
    assert.equal((await rowsOf(dispatchJobs)).length, jobsBefore);
    assert.equal((await rowsOf(dispatchCustomers)).length, custBefore);
});

test('I4 — quote -> job on a deal whose account has no customer: the one customer of its name linked to nothing ("Acme Inc" for "Acme, Inc.") — no second made', async () => {
    const custBefore = (await rowsOf(dispatchCustomers)).length;
    const r = await call(toJob, 'POST', { body: { quoteId: Q(D_ACME) } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.customerCreated, false, 'REGRESSION: a second "Acme" customer made — the old compare read punctuation');
    assert.equal(r.body.job.customerId, C_ACME);
    assert.equal(r.body.job.accountId, ACME, "the job carries the deal's account");
    assert.equal((await rowsOf(dispatchCustomers)).length, custBefore);
});

test('I5 — the create: a second customer for an account another customer stands for is refused, naming it; the same customer re-POSTed is answered with itself; org B is no bar', async () => {
    const before = (await rowsOf(dispatchCustomers)).length;
    const second = await call(custFn, 'POST', { body: { id: ID('c_site2'), name: 'Dcust Port Allen annex', accountId: SITE } });
    assert.equal(second.status, 409, JSON.stringify(second.body));
    assert.deepEqual(second.body, { error: 'That CRM account is already in Dispatch as “Dcust Shell - Port Allen” (CUST-0001) — add this site to it as a service location instead.', field: 'accountId' });
    assert.equal(await one(dispatchCustomers, ID('c_site2')), undefined, 'nothing written');
    assert.equal((await rowsOf(dispatchCustomers)).length, before);
    // The site's own customer re-POSTed (reversed in §0.290: a create, not an upsert): answered with itself as stored, its own
    // account never asked — nothing written.
    const stored = await one(dispatchCustomers, C_SITE);
    const again = await call(custFn, 'POST', { body: { id: C_SITE, name: 'Dcust Shell - Port Allen', accountId: SITE, notes: 'kept' } });
    assert.deepEqual([again.status, again.body.code, again.body.customer?.id], [409, 'idInUse', C_SITE], JSON.stringify(again.body));
    assert.deepEqual(await one(dispatchCustomers, C_SITE), stored);
    // Lone Star has no customer: one is made.
    const lone = await call(custFn, 'POST', { body: { id: ID('c_lone'), name: 'Dcust Lone Star', accountId: LONE } });
    assert.equal(lone.status, 201, JSON.stringify(lone.body));
    // Org B's customer on its own account, of the same name as A's Resinall: a customer in B for B's account is
    // refused by B's own customer only.
    const b2 = await call(custFn, 'POST', { org: B, user: CLERK_B, body: { id: ID('c_b2'), name: 'Dcust Resinall annex', accountId: B_ACCT } });
    assert.equal(b2.status, 409, 'B refuses by its own customer');
    assert.match(b2.body.error, /“Dcust Resinall” \(CUST-0001\)/);
    assert.equal(await one(dispatchCustomers, ID('c_b2')), undefined);
});

test("I6 — the edit: linking an account another customer stands for is refused, nothing written; a customer whose account another shares (stored before §0.214) saves its other fields", async () => {
    const r = await call(custFn, 'PUT', { qs: { id: C_TWIN1 }, body: { accountId: SITE, name: 'Dcust Twin Co' } });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.equal(r.body.field, 'accountId');
    const twin = await one(dispatchCustomers, C_TWIN1);
    assert.deepEqual([twin.accountId, twin.name], [null, 'Dcust Twin Co'], 'nothing written — the name with it');
    // Resinall's customer saves its other fields with the account it holds, sent whole as the form sends it (moved in
    // §0.318: its twin on the same account, stored before §0.214, cannot be stored now — that the save asks no account is
    // held on the gate engine, tests/customer-account.test.mjs).
    const keep = await call(custFn, 'PUT', { qs: { id: C_RES }, body: { accountId: RESINALL, notes: 'still here' } });
    assert.equal(keep.status, 200, JSON.stringify(keep.body));
    assert.equal((await one(dispatchCustomers, C_RES)).notes, 'still here');
    // And linking to an account no customer holds saves.
    const free = await call(custFn, 'PUT', { qs: { id: C_TWIN2 }, body: { accountId: SHELL } });
    assert.equal(free.status, 200, JSON.stringify(free.body));
    assert.equal((await one(dispatchCustomers, C_TWIN2)).accountId, SHELL);
});

test("I8 — quote -> job on a deal with no account id: its name's one live account, that account's customer of another name — taken, none made", async () => {
    const custBefore = (await rowsOf(dispatchCustomers)).length;
    const r = await call(toJob, 'POST', { body: { quoteId: Q(D_FIELD) } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.customerCreated, false, 'REGRESSION: a second, unlinked customer made — the server read no accounts');
    assert.equal(r.body.job.customerId, C_FIELD);
    assert.equal(r.body.job.accountId, FIELD, "the account the deal stands on");
    assert.equal((await rowsOf(dispatchCustomers)).length, custBefore);
});

test("I9 — quote -> job on a deal with no account id: a customer of its name linked to ANOTHER account is never taken — one is made for the deal's own account", async () => {
    const r = await call(toJob, 'POST', { body: { quoteId: Q(D_NORTH) } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.customerCreated, true, "REGRESSION: the job put on North Holdings' customer");
    assert.notEqual(r.body.job.customerId, C_NORTH_HOLD);
    const made = await one(dispatchCustomers, r.body.job.customerId);
    assert.deepEqual([made.orgId, made.accountId, made.name], [A, NORTH, 'Dcust North']);
    assert.equal(r.body.job.accountId, NORTH, 'REGRESSION: the job on the other account');
});

test('I10 — quote -> job on a deal still on a merged-away account by id: the customer of the account it was merged into', async () => {
    const custBefore = (await rowsOf(dispatchCustomers)).length;
    const r = await call(toJob, 'POST', { body: { quoteId: Q(D_OLD) } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.customerCreated, false, 'REGRESSION: a customer made for the merged-away account');
    assert.equal(r.body.job.customerId, C_SURV);
    assert.equal(r.body.job.accountId, SURV, 'the job on the survivor');
    assert.equal((await rowsOf(dispatchCustomers)).length, custBefore);
});

test('I11 — quote -> job on a deal with no account id whose name only accounts merged into two others have: 409, the accounts named, nothing written', async () => {
    const jobsBefore = (await rowsOf(dispatchJobs)).length;
    const custBefore = (await rowsOf(dispatchCustomers)).length;
    const r = await call(toJob, 'POST', { body: { quoteId: Q(D_GHOST) } });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.equal(r.body.error, '“Dcust Ghost” was merged into another account. Link the deal to its account, then create the job again.');
    assert.deepEqual(r.body.accounts.map((a) => a.id).sort(), [GHOST1, GHOST2].sort());
    assert.equal(r.body.customers, undefined);
    assert.equal((await rowsOf(dispatchJobs)).length, jobsBefore);
    assert.equal((await rowsOf(dispatchCustomers)).length, custBefore, 'REGRESSION: a customer of the merged-away name');
});

test('I12 — quote -> job on a deal whose account was deleted since: the customer and the job are made on no account — never the dead id (the eighth review)', async () => {
    const r = await call(toJob, 'POST', { body: { quoteId: Q(D_GONE) } });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.customerCreated, true);
    const [made] = (await rowsOf(dispatchCustomers)).filter((c) => c.id === r.body.job.customerId);
    assert.equal(made.accountId, null, 'REGRESSION: the made customer linked to a deleted account');
    assert.equal(r.body.job.accountId, null, 'REGRESSION: the job linked to a deleted account');
});

test("I7 — org B's rows are as seeded", async () => {
    assert.deepEqual(await bRows(), bSeeded);
});

// ── §0.319: a job saved by hand for a won deal two customers stand for names one of them ──
const DEAL_WORDS = 'More than one dispatch customer stands for this deal — “Dcust Twin Co” (CUST-0005), “DCUST TWIN CO.” (CUST-0006). Pick one of them for the job.';
const job = (id, over = {}) => ({ id: ID(id), title: 'Dcust job ' + id, status: 'unscheduled', ...over });

test('J1 (red first) — a job saved by hand for a deal two customers stand for by its name: one naming another customer refused 409 code dealCustomers, both named, nothing written; one of them saves; a deal one customer stands for, or on a merged-away name, holds no job\'s customer', async () => {
    // a customer New Job made for the typed name before the job (its own request, as the screen sends it)
    const made = await call(custFn, 'POST', { body: { id: ID('c_newco'), name: 'Dcust Brand New Co' } });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const jobsBefore = (await rowsOf(dispatchJobs)).length;
    let r = await call(jobFn, 'POST', { body: job('j_new', { customerId: ID('c_newco'), opportunityId: D_NOID }) });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.deepEqual([r.body.error, r.body.code], [DEAL_WORDS, 'dealCustomers']);
    assert.deepEqual(r.body.customers.map((c) => c.id).sort(), [C_TWIN1, C_TWIN2].sort(), 'the deal\'s customers named');
    assert.equal((await rowsOf(dispatchJobs)).length, jobsBefore, 'no job');
    // a customer of another name not on the deal: refused the same
    r = await call(jobFn, 'POST', { body: job('j_acme', { customerId: C_ACME, opportunityId: D_NOID }) });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    // one of the deal's own customers: saves
    r = await call(jobFn, 'POST', { body: job('j_twin', { customerId: C_TWIN1, opportunityId: D_NOID }) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.job.customerId, C_TWIN1);
    // a deal one customer stands for: any customer the job names saves (the screen's pick is free)
    r = await call(jobFn, 'POST', { body: job('j_one', { customerId: C_SITE, opportunityId: D_ACME }) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    // a deal on a name only accounts merged into two others have: no hold (quote -> job refuses it, I11; a pick answers it)
    r = await call(jobFn, 'POST', { body: job('j_ghost', { customerId: C_ACME, opportunityId: D_GHOST }) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    // a deal with no deal: as before
    r = await call(jobFn, 'POST', { body: job('j_nodeal', { customerId: ID('c_newco') }) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
});

test('J2 (red first) — the job\'s edit naming anew a customer not one of its deal\'s: 409, nothing written; naming the other of them, or other fields, saves', async () => {
    let r = await call(jobFn, 'PUT', { qs: { id: ID('j_twin') }, body: { customerId: ID('c_newco') } });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.deepEqual([r.body.error, r.body.code], [DEAL_WORDS, 'dealCustomers']);
    assert.equal((await one(dispatchJobs, ID('j_twin'))).customerId, C_TWIN1, 'nothing written');
    // a job without a deal given this deal with a customer not its: refused
    r = await call(jobFn, 'PUT', { qs: { id: ID('j_nodeal') }, body: { opportunityId: D_NOID } });
    assert.equal(r.status, 409, JSON.stringify(r.body));
    assert.equal((await one(dispatchJobs, ID('j_nodeal'))).opportunityId, null, 'nothing written');
    r = await call(jobFn, 'PUT', { qs: { id: ID('j_twin') }, body: { customerId: C_TWIN2 } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    r = await call(jobFn, 'PUT', { qs: { id: ID('j_twin') }, body: { title: 'Dcust job renamed' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
});

test('J3 — New Job\'s ask: the deal\'s hold, its customers and the 409\'s words, or none; nothing written; another org\'s deal answered none', async () => {
    const jobsBefore = (await rowsOf(dispatchJobs)).length, custBefore = (await rowsOf(dispatchCustomers)).length;
    let r = await call(jobFn, 'GET', { qs: { dealCustomers: D_NOID } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([r.body.hold.error, r.body.hold.code, r.body.hold.customers.map((c) => c.id).sort()], [DEAL_WORDS, 'dealCustomers', [C_TWIN1, C_TWIN2].sort()]);
    r = await call(jobFn, 'GET', { qs: { dealCustomers: D_ACME } });
    assert.deepEqual([r.status, r.body], [200, { hold: null, deal: { customer: { id: C_ACME, name: 'Dcust Acme Inc', customerNumber: 'CUST-0004', accountId: null }, makes: null, refusal: null } }], 'one customer stands for it, and the ask says who (state §0.444)');
    r = await call(jobFn, 'GET', { qs: { dealCustomers: D_NOID }, org: B, user: CLERK_B });
    assert.deepEqual([r.status, r.body], [200, { hold: null }], 'REGRESSION: org A\'s deal read for org B');
    assert.deepEqual([(await rowsOf(dispatchJobs)).length, (await rowsOf(dispatchCustomers)).length], [jobsBefore, custBefore], 'nothing written');
    assert.deepEqual(await bRows(), bSeeded, 'org B as seeded');
});

test('J4 (state §0.444) — a deal whose text is not its account\'s name: the customer of the account\'s own name, by quote -> job and by New Job alike — none made', async () => {
    const custBefore = (await rowsOf(dispatchCustomers)).length;
    const quoted = await call(toJob, 'POST', { body: { quoteId: Q(D_RES) } });
    const typed = await call(jobFn, 'POST', { body: job('j_plain', { opportunityId: D_RES, newCustomer: { name: 'Dcust Older Text', forDeal: true } }) });
    for (const r of [quoted, typed]) assert.deepEqual([r.status, r.body.customerCreated, r.body.job?.customerId, r.body.job?.accountId], [201, false, ID('c_plain'), ID('acc_plain')], 'REGRESSION: a second customer for the deal — ' + JSON.stringify(r.body));
    assert.equal((await rowsOf(dispatchCustomers)).length, custBefore);
});

