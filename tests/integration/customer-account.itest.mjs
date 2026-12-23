// tests/integration/customer-account.itest.mjs
// One dispatch customer for one CRM account, made impossible to break (state §0.318; OPEN_ITEMS §4.4, "One customer
// for one CRM account is read, then written" — Jeff, 1 Dec: "Block duplicate customers"). Against the test database —
// which holds the index (db/apply-dispatch-customer-account.mjs --test --apply) — through the real handlers; the auth
// mock fakes the SIGN-IN only (dispatch-customer.itest.mjs's pattern).
//   C1  the index: present, unique, valid, on (org, account) where an account is set and not blank; a second customer
//       for one account refused by the database itself; another org's customer on the same account id no bar.
//   C2  two creates for one account at the same instant (red first): one lands, the other a 409 naming it, field
//       accountId — never a 500; one customer on the account.
//   C3  a blank account is no link: stored as none; two such creates both land.
//   C4  a merge that would leave the survivor two customers (red first): 409 in words naming both, nothing written —
//       no merge log, the account merged away still live, each customer where it stood.
//   C5  CONTROL: a merge where only the account merged away has a customer moves it to the survivor; its Undo moves
//       it back. It keeps its own name, and the merge says so (state §0.444).
//   C6  a backup restore (red first): a file customer on an account another customer holds lands with no account, and
//       the restore says so; of two file customers on one free account, the first keeps it.
//   C7  org B's rows are as seeded.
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
            const userId = event.headers?.['x-test-user'] || `clerk_itest_cacct_${orgId}`;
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

const { handler: custFn } = await import('../../netlify/functions/dispatch-customers.mjs');
const { handler: mergeFn } = await import('../../netlify/functions/merge.mjs');
const { handler: backupFn } = await import('../../netlify/functions/backup.mjs');
const { db } = await import('../../db/index.js');
const { settings, users, accounts, dispatchCustomers, mergeLog, auditLog, backups } = await import('../../db/schema.js');
const { eq, and, inArray, sql } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

// ORG NAMESPACE: this file owns 'itest_cacct_*' — its two orgs, every row id it writes (ids are global keys) — and ONLY
// this file writes to it (guide §18b25).
const A = 'itest_cacct_A', B = 'itest_cacct_B';
const ORGS = [A, B];
const ID = (s) => 'itest_cacct_' + s;
const INDEX = 'dispatch_customers_org_account_uq';

// The words, written out: what the screens show is part of the rule.
const TAKEN = (label) => `That CRM account is already in Dispatch as ${label} — add this site to it as a service location instead.`;
const MERGE_REFUSED = 'Merging “Cacct Old Co” into “Cacct Surv Co” would give “Cacct Surv Co” 2 Dispatch customers — “Cacct Old Customer” (CUST-0901), “Cacct Surv Customer” (CUST-0902) — and a CRM account has one. Unlink all but one under Dispatch → Customers (turn Dispatch on in Settings first if it is off), then merge again.';
const RESTORED_UNLINKED = (n) => `${n} Dispatch customer${n === 1 ? '' : 's'} restored without ${n === 1 ? 'its' : 'their'} CRM account — another customer stands for it, and a CRM account has one.`;

const call = async (fn, method, { body, qs, org = A } = {}) => {
    const res = await fn({
        httpMethod: method,
        headers: { 'x-test-org': org, 'x-test-role': 'Admin', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        queryStringParameters: qs || {},
    });
    let parsed = {};
    try { parsed = JSON.parse(res.body || '{}'); } catch { /* not JSON */ }
    return { status: res.statusCode, body: parsed };
};
const rowsOf = (table, org = A) => db.select().from(table).where(eq(table.orgId, org));
const one = async (table, id) => (await db.select().from(table).where(eq(table.id, id)))[0];
const onAccount = async (accountId, org = A) => (await db.select({ id: dispatchCustomers.id }).from(dispatchCustomers)
    .where(and(eq(dispatchCustomers.orgId, org), eq(dispatchCustomers.accountId, accountId)))).map((c) => c.id).sort();

const TABLES = [dispatchCustomers, mergeLog, accounts, users, auditLog, backups, settings];
const cleanup = async () => { for (const t of TABLES) await db.delete(t).where(inArray(t.orgId, ORGS)); };

const B_TABLES = { accounts, dispatchCustomers };
const bRows = async () => {
    const out = {};
    for (const [name, t] of Object.entries(B_TABLES)) out[name] = (await rowsOf(t, B)).map(({ updatedAt: _u, ...r }) => r).sort((x, y) => x.id.localeCompare(y.id));
    return out;
};
let bSeeded;

// Org A's accounts; org B's account and customer, its account id one org A also uses for an account of its own.
const RACE = ID('acc_race'), SURV = ID('acc_surv'), OLD = ID('acc_old'), LONE_OLD = ID('acc_lone_old'), LONE_SURV = ID('acc_lone_surv'),
      HELD = ID('acc_held'), FREE = ID('acc_free'), SHARED = ID('acc_shared');
before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(settings).values([
        { id: 'settings_' + A, orgId: A, extra: { dispatchEnabled: true } },
        { id: 'settings_' + B, orgId: B, extra: { dispatchEnabled: true } },
    ]);
    await db.insert(users).values([
        { id: ID('u_admin'), orgId: A, clerkUserId: 'clerk_itest_cacct_' + A, name: 'Cacct Admin', email: 'cacct-admin@itest.local', role: 'Admin', active: true },
        { id: ID('u_admin_b'), orgId: B, clerkUserId: 'clerk_itest_cacct_' + B, name: 'Cacct B Admin', email: 'cacct-b@itest.local', role: 'Admin', active: true },
    ]);
    await db.insert(accounts).values([
        { id: RACE, orgId: A, name: 'Cacct Race Co', accountTier: 'account' },
        { id: SURV, orgId: A, name: 'Cacct Surv Co', accountTier: 'account' },
        { id: OLD, orgId: A, name: 'Cacct Old Co', accountTier: 'account' },
        { id: LONE_SURV, orgId: A, name: 'Cacct Lone Surv', accountTier: 'account' },
        { id: LONE_OLD, orgId: A, name: 'Cacct Lone Old', accountTier: 'account' },
        { id: HELD, orgId: A, name: 'Cacct Held Co', accountTier: 'account' },
        { id: FREE, orgId: A, name: 'Cacct Free Co', accountTier: 'account' },
        { id: ID('acc_b'), orgId: B, name: 'Cacct B Co', accountTier: 'account' },
    ]);
    await db.insert(dispatchCustomers).values([
        { id: ID('c_old'), orgId: A, name: 'Cacct Old Customer', accountId: OLD, customerNumber: 'CUST-0901' },
        { id: ID('c_surv'), orgId: A, name: 'Cacct Surv Customer', accountId: SURV, customerNumber: 'CUST-0902' },
        { id: ID('c_lone'), orgId: A, name: 'Cacct Lone Customer', accountId: LONE_OLD, customerNumber: 'CUST-0903' },
        { id: ID('c_held'), orgId: A, name: 'Cacct Held Customer', accountId: HELD, customerNumber: 'CUST-0904' },
        // org B's customer on an account id org A's rows never hold — and on SHARED, the id A uses in C1
        { id: ID('c_b'), orgId: B, name: 'Cacct B Customer', accountId: SHARED, customerNumber: 'CUST-0001' },
    ]);
    bSeeded = await bRows();
});
after(async () => { await cleanup(); });

test('C1 — the index: present, unique and valid on (org, account) where an account is set and not blank; a second customer for one account refused by the database itself; another org\'s customer on the same account id no bar', async () => {
    const [ix] = await db.execute(sql`select i.indisunique as "unique", i.indisvalid as "valid", pg_get_indexdef(i.indexrelid) as def
        from pg_index i join pg_class c on c.oid = i.indexrelid where c.relname = ${INDEX}`).then((r) => r.rows ?? r);
    assert.ok(ix, `${INDEX} is on the test database (db/apply-dispatch-customer-account.mjs --test --apply)`);
    assert.deepEqual([ix.unique, ix.valid], [true, true]);
    assert.match(ix.def, /\(org_id, account_id\) WHERE \(\(account_id IS NOT NULL\) AND \(account_id <> ''::text\)\)/);
    await assert.rejects(db.insert(dispatchCustomers).values({ id: ID('c_raw'), orgId: A, name: 'Cacct Raw', accountId: HELD, customerNumber: 'CUST-0950' }),
        (e) => [e, e?.cause].some((x) => x?.code === '23505' && (x?.constraint === INDEX || String(x?.message || '').includes(INDEX))), 'refused by the index, by its name');
    assert.equal(await one(dispatchCustomers, ID('c_raw')), undefined, 'nothing written');
    // org A may hold SHARED though org B's customer holds that account id
    await db.insert(dispatchCustomers).values({ id: ID('c_shared_a'), orgId: A, name: 'Cacct Shared A', accountId: SHARED, customerNumber: 'CUST-0951' });
    assert.deepEqual(await onAccount(SHARED), [ID('c_shared_a')]);
    await db.delete(dispatchCustomers).where(eq(dispatchCustomers.id, ID('c_shared_a')));
});

test('C2 (red first) — two creates for one account at the same instant: one lands, the other a 409 naming it, field accountId — never a 500; one customer on the account', async () => {
    const body = (n) => ({ id: ID('c_race' + n), name: 'Cacct Race Customer ' + n, accountId: RACE });
    const both = await Promise.all([call(custFn, 'POST', { body: body(1) }), call(custFn, 'POST', { body: body(2) })]);
    assert.deepEqual(both.map((r) => r.status).sort(), [201, 409], JSON.stringify(both.map((r) => r.body)));
    const won = both.find((r) => r.status === 201).body.customer;
    const lost = both.find((r) => r.status === 409).body;
    assert.deepEqual(lost, { error: TAKEN(`“${won.name}” (${won.customerNumber})`), field: 'accountId' }, 'the one that landed named');
    assert.deepEqual(await onAccount(RACE), [won.id], 'one customer on the account');
});

test('C3 — a blank account is no link: stored as none; two such creates both land', async () => {
    for (const n of [1, 2]) {
        const r = await call(custFn, 'POST', { body: { id: ID('c_blank' + n), name: 'Cacct Blank ' + n, accountId: '' } });
        assert.equal(r.status, 201, JSON.stringify(r.body));
        assert.equal((await one(dispatchCustomers, ID('c_blank' + n))).accountId, null, `blank ${n}: stored as none`);
    }
    // and an edit naming a blank account takes the link off
    const r = await call(custFn, 'PUT', { qs: { id: ID('c_blank1') }, body: { accountId: '' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await one(dispatchCustomers, ID('c_blank1'))).accountId, null);
});

test('C4 (red first) — a merge that would leave the survivor two customers: 409 in words naming both, nothing written', async () => {
    const logsBefore = (await rowsOf(mergeLog)).length;
    const r = await call(mergeFn, 'POST', { body: { entityType: 'account', survivorId: SURV, archivedId: OLD, performedBy: 'Cacct Admin' } });
    assert.deepEqual([r.status, r.body], [409, { error: MERGE_REFUSED }], JSON.stringify(r.body));
    assert.equal((await rowsOf(mergeLog)).length, logsBefore, 'no merge log');
    assert.equal((await one(accounts, OLD)).mergeArchived ?? false, false, 'the account merged away still live');
    assert.deepEqual([await onAccount(OLD), await onAccount(SURV)], [[ID('c_old')], [ID('c_surv')]], 'each customer where it stood');
});

test('C5 — CONTROL: a merge where only the account merged away has a customer moves it to the survivor; its Undo moves it back', async () => {
    const r = await call(mergeFn, 'POST', { body: { entityType: 'account', survivorId: LONE_SURV, archivedId: LONE_OLD, performedBy: 'Cacct Admin' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(await onAccount(LONE_SURV), [ID('c_lone')], 'moved to the survivor');
    assert.deepEqual(r.body.customerMoved, { name: 'Cacct Lone Customer', customerNumber: 'CUST-0903' }, 'and named: its name is not the survivor\'s (state §0.444)');
    assert.equal((await one(dispatchCustomers, ID('c_lone'))).name, 'Cacct Lone Customer', 'no customer renamed');
    const [said] = (await rowsOf(auditLog)).filter((x) => x.action === 'account.merged' && x.entityId === LONE_SURV);
    assert.match(said.detail, / · Dispatch customer “Cacct Lone Customer” \(CUST-0903\) moved too, keeping its own name · undo mrg_/);
    const u = await call(mergeFn, 'POST', { body: { reverse: true, mergeLogId: r.body.mergeLogId } });
    assert.equal(u.status, 200, JSON.stringify(u.body));
    assert.deepEqual([await onAccount(LONE_OLD), await onAccount(LONE_SURV)], [[ID('c_lone')], []], 'back on the account merged away');
});

test('C6 (red first) — a backup restore: a file customer on an account another customer holds lands with no account, and the restore says so; of two file customers on one free account, the first keeps it', async () => {
    const FILE = { orgId: A, entities: { dispatch: { customers: [
        { id: ID('r_held'), name: 'Cacct Restored Held', accountId: HELD, customerNumber: 'CUST-0960', customerType: 'commercial', tags: [] },
        { id: ID('r_free1'), name: 'Cacct Restored Free 1', accountId: FREE, customerNumber: 'CUST-0961', customerType: 'commercial', tags: [] },
        { id: ID('r_free2'), name: 'Cacct Restored Free 2', accountId: FREE, customerNumber: 'CUST-0962', customerType: 'commercial', tags: [] },
    ] } } };
    const r = await call(backupFn, 'PATCH', { body: FILE });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.imported, 3, 'all three restored');
    assert.ok((r.body.notes || []).includes(RESTORED_UNLINKED(2)), `said: ${JSON.stringify(r.body.notes)}`);
    assert.equal((await one(dispatchCustomers, ID('r_held'))).accountId, null, 'the held account left to the customer holding it');
    assert.deepEqual(await onAccount(HELD), [ID('c_held')]);
    assert.deepEqual(await onAccount(FREE), [ID('r_free1')], 'the first of the file keeps the free account');
    assert.equal((await one(dispatchCustomers, ID('r_free2'))).accountId, null);
});

test('C7 — org B is untouched: its account and customer as seeded', async () => {
    assert.deepEqual(await bRows(), bSeeded);
});
