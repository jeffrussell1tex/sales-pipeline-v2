// tests/integration/merged-delete.itest.mjs
// §0.282 against the real test database (OPEN_ITEMS §4.8, §0.273's found (2); Jeff, 21 Nov: "Refuse it" — reversing
// Q4's "deleting stays as it is" for merged-away records only): a tab loaded before a merge still listed the record
// merged away, and its Delete removed it (200) — the merge's Undo then refused for good. Now a Delete of a merged-away
// contact or account is refused 409 'merged' in words naming the record it lives on in, nothing deleted, and the merge
// stays undoable; a merge landing between the Delete's check and its write is caught in the write's own SQL (contacts)
// or by the batch's claim (accounts). Real merges through merge.mjs; real Deletes through contacts.mjs and accounts.mjs.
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
            return { userId: event.headers['x-test-user'], orgId, userRole: event.headers['x-test-role'] || 'Admin', managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: gate.requireWrite, requireRole: gate.requireRole,
    },
});
// A merge landing between the Delete's check and its write, staged: once, when armed, the moment the check answers
// "not merged" — the record archived as a merge archives it.
let armed = null;
const merged = await import('../../netlify/functions/_mergedDelete.mjs');
mock.module(new URL('../../netlify/functions/_mergedDelete.mjs', import.meta.url).href, {
    namedExports: { ...merged, mergedDeleteRefusal: async (...a) => { const r = await merged.mergedDeleteRefusal(...a); const h = armed; armed = null; if (h) await h(); return r; } },
});

const { handler: mergeFn } = await import('../../netlify/functions/merge.mjs');
const { handler: contactsFn } = await import('../../netlify/functions/contacts.mjs');
const { handler: accountsFn } = await import('../../netlify/functions/accounts.mjs');
const { db } = await import('../../db/index.js');
const { accounts, contacts, mergeLog, auditLog, users } = await import('../../db/schema.js');
const { eq, and, sql } = await import('drizzle-orm');
const { restoreBody } = await import('../../src/utils/restoredCreated.js');
const { parentsFirst } = await import('../../src/utils/accountParent.js');
const lib = await import('../../netlify/functions/_lib.mjs');

// ORG NAMESPACE: this file owns 'itest_mdel_*', and only this file writes to it.
const A = 'itest_mdel_A';
const ID = (s) => 'itest_mdel_' + s;
const CLERK = { admin: 'clerk_itest_mdel_admin', rep: 'clerk_itest_mdel_rep' };
const USR = { admin: 'usr_itest-mdel-admin', rep: 'usr_itest-mdel-rep' };

const ev = (method, { body, query = {}, role = 'Admin', user = CLERK.admin } = {}) => ({
    httpMethod: method,
    headers: { 'x-test-org': A, 'x-test-role': role, 'x-test-user': user, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, queryStringParameters: query,
});
const answer = (r) => ({ status: r.statusCode, body: JSON.parse(r.body || '{}') });
const doMerge = async (entityType, survivorId, archivedId) => {
    const r = answer(await mergeFn(ev('POST', { body: { entityType, survivorId, archivedId, performedBy: 'Itest Admin' } })));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.mergeLogId;
};
const undo = async (mergeLogId) => answer(await mergeFn(ev('POST', { body: { reverse: true, mergeLogId } })));
const delContact = (id, as = {}) => contactsFn(ev('DELETE', { query: { id }, ...as })).then(answer);
const delAccount = (id) => accountsFn(ev('DELETE', { query: { id } })).then(answer);
const one = async (table, id) => (await db.select().from(table).where(and(eq(table.id, id), eq(table.orgId, A))))[0];

const cleanup = async () => {
    for (const t of [contacts, accounts, mergeLog, auditLog, users]) await db.delete(t).where(eq(t.orgId, A));
};
before(async () => {
    await cleanup();
    await db.insert(users).values([
        { id: USR.admin, clerkUserId: CLERK.admin, orgId: A, name: 'Itest Admin', email: 'mdel-admin@itest.local', role: 'Admin' },
        { id: USR.rep,   clerkUserId: CLERK.rep,   orgId: A, name: 'Itest Rep',   email: 'mdel-rep@itest.local',   role: 'User' },
    ]);
    lib.invalidateRoster();
});
after(async () => { armed = null; await cleanup(); });

test("§0.282 a Delete of a contact merged away is refused — 409 'merged' naming the contact it lives on in, nothing deleted; the merge still undoes", async () => {
    await db.insert(contacts).values([
        { id: ID('c_keep'), orgId: A, firstName: 'Dana', lastName: 'Kept', ownerId: USR.admin },
        { id: ID('c_old'),  orgId: A, firstName: 'Dana', lastName: 'Old',  ownerId: USR.admin },
    ]);
    const log = await doMerge('contact', ID('c_keep'), ID('c_old'));
    const res = await delContact(ID('c_old'));   // a tab loaded before the merge
    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.equal(res.body.code, 'merged');
    assert.equal(res.body.error, '“Dana Old” was merged into “Dana Kept” — nothing was deleted. It is part of “Dana Kept” now; to remove it, undo the merge first.');
    assert.equal(res.body.mergedIntoId, ID('c_keep'));
    const row = await one(contacts, ID('c_old'));
    assert.deepEqual([row?.mergeArchived, row?.mergedIntoId], [true, ID('c_keep')], 'still merged away, as the merge left it');
    assert.equal((await db.select().from(auditLog).where(and(eq(auditLog.orgId, A), eq(auditLog.action, 'contact.deleted')))).length, 0, 'no deletion recorded');
    const u = await undo(log);
    assert.equal(u.status, 200, JSON.stringify(u.body));
    assert.equal((await one(contacts, ID('c_old'))).mergeArchived, false, 'the merge undone — the record its own again');
    // Its own again, it deletes as any live contact.
    assert.equal((await delContact(ID('c_old'))).status, 200);
});

test('§0.282 two contacts of one name told apart in the words; a rep\'s stale Delete of their own merged-away contact refused the same', async () => {
    await db.insert(contacts).values([
        { id: ID('c_twin1'), orgId: A, firstName: 'Sam', lastName: 'Twin', ownerId: USR.rep },
        { id: ID('c_twin2'), orgId: A, firstName: 'Sam', lastName: 'Twin', ownerId: USR.rep },
    ]);
    await doMerge('contact', ID('c_twin1'), ID('c_twin2'));
    const res = await delContact(ID('c_twin2'), { role: 'User', user: CLERK.rep });
    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.equal(res.body.code, 'merged');
    assert.equal(res.body.error, 'This contact was merged into another contact also named “Sam Twin” — nothing was deleted. It is part of that contact now; to remove it, undo the merge first.');
    assert.ok(await one(contacts, ID('c_twin2')), 'not deleted');
});

test("§0.282 a Delete of an account merged away is refused — 409 'merged', nothing deleted or lifted; the merge still undoes; deleting a live account (the survivor too) is unchanged", async () => {
    await db.insert(accounts).values([
        { id: ID('a_keep'), orgId: A, name: 'Acme Kept', ownerId: USR.admin },
        { id: ID('a_old'),  orgId: A, name: 'Acme Old',  ownerId: USR.admin },
    ]);
    const log = await doMerge('account', ID('a_keep'), ID('a_old'));
    const res = await delAccount(ID('a_old'));
    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.equal(res.body.code, 'merged');
    assert.equal(res.body.error, '“Acme Old” was merged into “Acme Kept” — nothing was deleted. It is part of “Acme Kept” now; to remove it, undo the merge first.');
    assert.equal((await one(accounts, ID('a_old'))).mergeArchived, true);
    const u = await undo(log);
    assert.equal(u.status, 200, JSON.stringify(u.body));
    // A live account, and a survivor, delete as before.
    await db.insert(accounts).values([{ id: ID('a_s'), orgId: A, name: 'Beta Kept' }, { id: ID('a_m'), orgId: A, name: 'Beta Old' }]);
    await doMerge('account', ID('a_s'), ID('a_m'));
    const surv = await delAccount(ID('a_s'));
    assert.equal(surv.status, 200, JSON.stringify(surv.body));
    assert.equal(await one(accounts, ID('a_s')), undefined, 'the survivor deleted, as before (Q4)');
});

test('§0.282 a merge landing between the Delete\'s check and its write — the contact\'s delete takes nothing, refused as merged; the account\'s batch aborts at its claim, nothing lifted', async () => {
    await db.insert(contacts).values([
        { id: ID('c_rk'), orgId: A, firstName: 'Race', lastName: 'Keep', ownerId: USR.admin },
        { id: ID('c_rm'), orgId: A, firstName: 'Race', lastName: 'Gone', ownerId: USR.admin },
    ]);
    armed = async () => { await db.update(contacts).set({ mergeArchived: true, mergedIntoId: ID('c_rk'), updatedAt: new Date() }).where(and(eq(contacts.id, ID('c_rm')), eq(contacts.orgId, A))); };
    const c = await delContact(ID('c_rm'));
    assert.equal(armed, null, 'the merge ran');
    assert.equal(c.status, 409, JSON.stringify(c.body));
    assert.equal(c.body.code, 'merged');
    assert.ok(await one(contacts, ID('c_rm')), 'not deleted');

    await db.insert(accounts).values([
        { id: ID('a_rk'), orgId: A, name: 'Race Co Keep' },
        { id: ID('a_rm'), orgId: A, name: 'Race Co Gone' },
        { id: ID('a_rsub'), orgId: A, name: 'Race Co Site', parentAccountId: ID('a_rm'), accountTier: 'site' },
    ]);
    armed = async () => { await db.update(accounts).set({ mergeArchived: true, mergedIntoId: ID('a_rk'), updatedAt: new Date() }).where(and(eq(accounts.id, ID('a_rm')), eq(accounts.orgId, A))); };
    const a = await delAccount(ID('a_rm'));
    assert.equal(armed, null, 'the merge ran');
    assert.equal(a.status, 409, JSON.stringify(a.body));
    assert.equal(a.body.code, 'merged');
    assert.ok(await one(accounts, ID('a_rm')), 'not deleted');
    const sub = await one(accounts, ID('a_rsub'));
    assert.deepEqual([sub.parentAccountId, sub.accountTier], [ID('a_rm'), 'site'], 'nothing lifted — the batch aborted whole');
});

test("§0.282 review: once the record it was merged into is gone, the merge can never be undone — the record merged away deletes as before (a contact, an account); never stranded", async () => {
    await db.insert(contacts).values([
        { id: ID('c_sv'), orgId: A, firstName: 'Lone', lastName: 'Survivor', ownerId: USR.admin },
        { id: ID('c_mg'), orgId: A, firstName: 'Lone', lastName: 'Merged',   ownerId: USR.admin },
    ]);
    await doMerge('contact', ID('c_sv'), ID('c_mg'));
    assert.equal((await delContact(ID('c_sv'))).status, 200, 'the survivor deleted (unchanged)');
    const c = await delContact(ID('c_mg'));
    assert.equal(c.status, 200, JSON.stringify(c.body));
    assert.equal(await one(contacts, ID('c_mg')), undefined, 'deleted — its merge could no longer be undone');
    await db.insert(accounts).values([{ id: ID('a_sv'), orgId: A, name: 'Lone Co' }, { id: ID('a_mg'), orgId: A, name: 'Lone Co Old' }]);
    await doMerge('account', ID('a_sv'), ID('a_mg'));
    assert.equal((await delAccount(ID('a_sv'))).status, 200);
    const a = await delAccount(ID('a_mg'));
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.equal(await one(accounts, ID('a_mg')), undefined);
});

test('§0.282 review: a record merged into one merged away since — the later merge is named to undo first', async () => {
    await db.insert(contacts).values([
        { id: ID('c_x'), orgId: A, firstName: 'Chain', lastName: 'X' },
        { id: ID('c_y'), orgId: A, firstName: 'Chain', lastName: 'Y' },
        { id: ID('c_z'), orgId: A, firstName: 'Chain', lastName: 'Z' },
    ]);
    await doMerge('contact', ID('c_y'), ID('c_x'));
    await doMerge('contact', ID('c_z'), ID('c_y'));
    const res = await delContact(ID('c_x'));
    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.equal(res.body.error, '“Chain X” was merged into “Chain Y” — nothing was deleted. It is part of “Chain Y” now; to remove it, undo the later merge of that contact, then this one.');
});

test("§0.282 review: a rep's refusal names the contact it lives on in only where the rep may read it — another rep's survivor: no name, no id", async () => {
    await db.insert(users).values({ id: ID('usr_other'), clerkUserId: 'clerk_itest_mdel_other', orgId: A, name: 'Itest Other', email: 'mdel-other@itest.local', role: 'User' });
    lib.invalidateRoster();
    await db.insert(contacts).values([
        { id: ID('c_theirs'), orgId: A, firstName: 'Hidden', lastName: 'Survivor', ownerId: ID('usr_other') },
        { id: ID('c_open'),   orgId: A, firstName: 'Open',   lastName: 'Merged' },   // nobody's: the rep may delete it
    ]);
    await doMerge('contact', ID('c_theirs'), ID('c_open'));
    const res = await delContact(ID('c_open'), { role: 'User', user: CLERK.rep });
    assert.equal(res.status, 409, JSON.stringify(res.body));
    assert.equal(res.body.code, 'merged');
    assert.equal(res.body.error, 'This contact was merged into another contact — nothing was deleted. To remove it, undo the merge first.');
    assert.equal(res.body.mergedIntoId, null, 'not the survivor\'s id either');
    assert.ok(!JSON.stringify(res.body).includes('Hidden'), 'never the name');
    // An Admin is told it.
    assert.equal((await delContact(ID('c_open'))).body.mergedIntoId, ID('c_theirs'));
});


// ── §0.389: a save of a merged-away record, and a delete's Undo of one ──

const save = (fn, body, as = {}) => fn(ev('PUT', { body, ...as })).then(answer);
const post = (fn, body, as = {}) => fn(ev('POST', { body, ...as })).then(answer);
const NOWHERE = 'itest_mdel_B';

test("§0.389 a stale tab's save of a contact or an account merged away is refused — 409 'merged', nothing written; the record it lives on in saves; after the merge's undo it saves again", async () => {
    await db.insert(contacts).values([{ id: ID('c_pk'), orgId: A, firstName: 'Pat', lastName: 'Kept' }, { id: ID('c_po'), orgId: A, firstName: 'Pat', lastName: 'Old', city: 'Austin' }]);
    await db.insert(accounts).values([{ id: ID('a_pk'), orgId: A, name: 'Put Kept' }, { id: ID('a_po'), orgId: A, name: 'Put Old', city: 'Austin' }]);
    for (const [kind, fn, table, keep, old, words] of [
        ['contact', contactsFn, contacts, 'c_pk', 'c_po', '“Pat Old” was merged into “Pat Kept” — nothing was saved. It is part of “Pat Kept” now.'],
        ['account', accountsFn, accounts, 'a_pk', 'a_po', '“Put Old” was merged into “Put Kept” — nothing was saved. It is part of “Put Kept” now.']]) {
        const log = await doMerge(kind, ID(keep), ID(old));
        const before = await one(table, ID(old));
        for (const as of [{}, { role: 'User', user: CLERK.rep }]) {
            const r = await save(fn, { id: ID(old), city: 'Dallas' }, as);
            assert.deepEqual([r.status, r.body.code, r.body.error, r.body.mergedIntoId], [409, 'merged', words, ID(keep)], kind);
        }
        assert.deepEqual(await one(table, ID(old)), before, 'as the merge left it');
        const over = await save(fn, [{ id: ID(old), city: 'Dallas' }, { id: ID(keep), city: 'Waco' }]);
        assert.deepEqual([over.status, over.body.updated, over.body.merged], [200, 1, [ID(old)]], JSON.stringify(over.body));
        assert.deepEqual([(await one(table, ID(old))).city, (await one(table, ID(keep))).city], ['Austin', 'Waco'], 'the Overwrite left it out, the rest landed');
        assert.equal((await save(fn, { id: ID(keep), city: 'Tyler' })).status, 200);
        const u = await undo(log);
        assert.equal(u.status, 200, JSON.stringify(u.body));
        assert.equal((await save(fn, { id: ID(old), city: 'Dallas' })).status, 200, 'its own again, it saves');
    }
});

test('§0.389 a merge landing between the save\'s check and its write: a contact\'s update takes nothing, an account\'s batch aborts — both refused as merged; a record deleted since is a 404, never written again', async () => {
    await db.insert(contacts).values([{ id: ID('c_wk'), orgId: A, firstName: 'Wait', lastName: 'Kept' }, { id: ID('c_wo'), orgId: A, firstName: 'Wait', lastName: 'Old' }]);
    await db.insert(accounts).values([{ id: ID('a_wk'), orgId: A, name: 'Wait Kept' }, { id: ID('a_wo'), orgId: A, name: 'Wait Old' }]);
    for (const [fn, table, name, keep, old] of [[contactsFn, contacts, 'contacts', 'c_wk', 'c_wo'], [accountsFn, accounts, 'accounts', 'a_wk', 'a_wo']]) {
        // Between the save's read of the row and its write: the first write statement on the table waits for the merge.
        const key = name === 'contacts' ? 'update' : 'batch', real = db[key];
        const raced = async (then) => {
            let ran = false;
            if (name === 'contacts') db.update = function (t) { const b = real.call(db, t); if (t !== table || ran) return b; ran = true; const set = b.set.bind(b); b.set = (v) => { const q = set(v), where = q.where.bind(q); q.where = (w) => { const s = where(w), ret = s.returning.bind(s); s.returning = (...a) => ({ then: (ok, no) => then().then(() => ret(...a)).then(ok, no) }); return s; }; return q; }; return b; };
            else db.batch = async (list) => { if (!ran) { ran = true; await then(); } return real.call(db, list); };
            try { return await save(fn, { id: ID(old), city: 'Dallas' }); } finally { db[key] = real; assert.ok(ran, 'the race ran'); }
        };
        const m = await raced(async () => { await db.execute(sql`update ${table} set merge_archived = true, merged_into_id = ${ID(keep)} where ${table.id} = ${ID(old)} and ${table.orgId} = ${A}`); });
        assert.deepEqual([m.status, m.body.code], [409, 'merged'], JSON.stringify(m.body));
        assert.equal((await one(table, ID(old))).city, null, 'nothing written');
        await db.execute(sql`update ${table} set merge_archived = false, merged_into_id = null where ${table.id} = ${ID(old)} and ${table.orgId} = ${A}`);
        const g = await raced(async () => { await db.delete(table).where(and(eq(table.id, ID(old)), eq(table.orgId, A))); });
        assert.equal(g.status, 404, JSON.stringify(g.body));
        assert.equal(await one(table, ID(old)), undefined, 'never written again');
    }
});

test("§0.389 a merge landing between an import Overwrite's check and its write: the row merged away is not written and is answered merged, the rest land — an Admin and a rep", async () => {
    await db.insert(contacts).values(['bk', 'bo', 'bl'].map((s) => ({ id: ID('c_' + s), orgId: A, firstName: 'Bulk', lastName: s })));
    await db.insert(accounts).values(['bk', 'bo', 'bl'].map((s) => ({ id: ID('a_' + s), orgId: A, name: 'Bulk ' + s })));
    for (const [fn, table, p] of [[contactsFn, contacts, 'c_'], [accountsFn, accounts, 'a_']]) for (const [city, as] of [['Dallas', {}], ['Waco', { role: 'User', user: CLERK.rep }]]) {
        await db.execute(sql`update ${table} set merge_archived = false, merged_into_id = null where ${table.id} = ${ID(p + 'bo')} and ${table.orgId} = ${A}`);
        const real = db.insert;
        let ran = false;
        const merge = () => db.execute(sql`update ${table} set merge_archived = true, merged_into_id = ${ID(p + 'bk')} where ${table.id} = ${ID(p + 'bo')} and ${table.orgId} = ${A}`);
        db.insert = function (t) {
            const b = real.call(db, t); if (t !== table || ran) return b;
            ran = true;
            const values = b.values.bind(b);
            b.values = (v) => { const q = values(v), on = q.onConflictDoUpdate.bind(q); q.onConflictDoUpdate = (c) => { const s = on(c), ret = s.returning.bind(s); s.returning = (...a) => ({ then: (ok, no) => merge().then(() => ret(...a)).then(ok, no) }); return s; }; return q; };
            return b;
        };
        let r;
        try { r = await save(fn, [{ id: ID(p + 'bo'), city }, { id: ID(p + 'bl'), city }], as); } finally { db.insert = real; }
        assert.ok(ran, 'the race ran');
        assert.deepEqual([r.status, r.body.updated, r.body.merged, r.body.forbidden], [200, 1, [ID(p + 'bo')], []], JSON.stringify(r.body));
        assert.deepEqual([(await one(table, ID(p + 'bo'))).city, (await one(table, ID(p + 'bl'))).city], [null, city], 'REGRESSION: written onto a record no list shows');
    }
});

test("§0.389 one press deletes a survivor and the record merged into it; the Undo puts both back as they were — the merge still undoes; posted back before its survivor, or after the merge was undone, it comes back live", async () => {
    await db.insert(contacts).values([{ id: ID('c_uk'), orgId: A, firstName: 'Una', lastName: 'Kept' }, { id: ID('c_uo'), orgId: A, firstName: 'Una', lastName: 'Old' }]);
    await db.insert(accounts).values([{ id: ID('a_uk'), orgId: A, name: 'Undo Kept' }, { id: ID('a_uo'), orgId: A, name: 'Undo Old' }]);
    for (const [kind, fn, table, keep, old] of [['contact', contactsFn, contacts, 'c_uk', 'c_uo'], ['account', accountsFn, accounts, 'a_uk', 'a_uo']]) {
        const log = await doMerge(kind, ID(keep), ID(old));
        const stored = [await one(table, ID(keep)), await one(table, ID(old))];
        const gone = [];
        for (const id of [keep, old]) {   // the survivor first: while it stands the merged-away one's delete is refused
            const d = answer(await fn(ev('DELETE', { query: { id: ID(id) } })));
            assert.equal(d.status, 200, JSON.stringify(d.body));
            gone.push(kind === 'account' ? { ...d.body.deleted, restore: true } : restoreBody(stored[gone.length], d.body));
        }
        assert.deepEqual([gone[1].mergeArchived, gone[1].mergedIntoId], [true, ID(keep)], 'the delete answers its mark');
        // Before its survivor: none stands, so it comes back live — never hidden with nothing to lead to it.
        const early = await post(fn, gone[1]);
        assert.equal(early.status, 201, JSON.stringify(early.body));
        assert.deepEqual([(await one(table, ID(old))).mergeArchived, (await one(table, ID(old))).mergedIntoId], [false, null]);
        await db.delete(table).where(and(eq(table.id, ID(old)), eq(table.orgId, A)));
        for (const b of parentsFirst([gone[1], gone[0]])) assert.equal((await post(fn, b)).status, 201);
        const back = await one(table, ID(old));
        assert.deepEqual([back.mergeArchived, back.mergedIntoId], [true, ID(keep)], 'REGRESSION: back live, a duplicate whose merge can never be undone');
        const u = await undo(log);
        assert.equal(u.status, 200, JSON.stringify(u.body));
        assert.equal((await one(table, ID(old))).mergeArchived, false, 'the merge undone');
        // The merge undone, the mark is no longer true: a stale Undo naming it brings the record back live.
        await db.delete(table).where(and(eq(table.id, ID(old)), eq(table.orgId, A)));
        assert.equal((await post(fn, gone[1])).status, 201);
        assert.deepEqual([(await one(table, ID(old))).mergeArchived, (await one(table, ID(old))).mergedIntoId], [false, null], 'the log says reversed');
    }
});

test("§0.389 a mark no merge of this org made is not written — another org's merge and survivor, a merge of the other kind", async () => {
    try {
        await db.insert(accounts).values([{ id: ID('a_fk'), orgId: A, name: 'Forge Kept' }, { id: ID('b_fk'), orgId: NOWHERE, name: 'Other Kept' }]);
        await db.insert(mergeLog).values([
            { id: ID('ml_b'), orgId: NOWHERE, entityType: 'account', survivorId: ID('b_fk'), archivedId: ID('a_f1'), status: 'merged' },
            { id: ID('ml_b2'), orgId: NOWHERE, entityType: 'account', survivorId: ID('a_fk'), archivedId: ID('a_f2'), status: 'merged' },
            { id: ID('ml_a'), orgId: A, entityType: 'account', survivorId: ID('b_fk'), archivedId: ID('a_f3'), status: 'merged' },
            { id: ID('ml_c'), orgId: A, entityType: 'contact', survivorId: ID('a_fk'), archivedId: ID('a_f4'), status: 'merged' },
            { id: ID('ml_ok'), orgId: A, entityType: 'account', survivorId: ID('a_fk'), archivedId: ID('a_f5'), status: 'merged' },
        ]);
        const mark = async (n, into) => { const r = await post(accountsFn, { id: ID('a_f' + n), name: 'Forge ' + n, accountTier: 'account', restore: true, mergeArchived: true, mergedIntoId: ID(into) });
            assert.equal(r.status, 201, JSON.stringify(r.body)); const row = await one(accounts, ID('a_f' + n)); return [row.mergeArchived, row.mergedIntoId]; };
        assert.deepEqual(await mark(1, 'b_fk'), [false, null], "another org's merge and survivor");
        assert.deepEqual(await mark(2, 'a_fk'), [false, null], "another org's merge");
        assert.deepEqual(await mark(3, 'b_fk'), [false, null], "another org's survivor");
        assert.deepEqual(await mark(4, 'a_fk'), [false, null], 'a merge of contacts');
        assert.deepEqual(await mark(5, 'a_fk'), [true, ID('a_fk')], 'the one this org made');
    } finally {
        for (const t of [accounts, mergeLog]) await db.delete(t).where(eq(t.orgId, NOWHERE));
    }
});

test("§0.389 the Undo of a business unit's delete is refused once its parent was made a business unit — in words, nothing written; a site, or a parent as it was, comes back exactly", async () => {
    await db.insert(accounts).values([
        { id: ID('a_top'), orgId: A, name: 'Top Co' }, { id: ID('a_g'), orgId: A, name: 'Gulf' },
        { id: ID('a_p'), orgId: A, name: 'Port', parentAccountId: ID('a_g'), accountTier: 'business_unit' },
        { id: ID('a_k'), orgId: A, name: 'Pier', parentAccountId: ID('a_g'), accountTier: 'site' },
        { id: ID('a_q'), orgId: A, name: 'Quay', parentAccountId: ID('a_top'), accountTier: 'business_unit' },
    ]);
    const del = async (id) => { const d = await delAccount(ID(id)); assert.equal(d.status, 200, JSON.stringify(d.body)); return d.body.deleted; };
    const port = await del('a_p'), pier = await del('a_k'), quay = await del('a_q');
    assert.deepEqual([port.parentTier, pier.parentTier, quay.parentTier, (await del('a_top')).parentTier], ['account', 'account', 'account', null], "each its own parent's tier as it stood; a top-level account none");
    await db.insert(accounts).values([{ id: ID('a_top'), orgId: A, name: 'Top Co' }]);
    assert.equal((await save(accountsFn, { id: ID('a_g'), parentAccountId: ID('a_top'), accountTier: 'business_unit' })).status, 200, 'another session makes Gulf a business unit');
    const no = await post(accountsFn, { ...port, restore: true });
    assert.deepEqual([no.status, no.body.error], [400, "“Gulf” is a business unit now — “Port” can't be put back under it as a business unit."]);
    assert.equal(await one(accounts, ID('a_p')), undefined, 'nothing written');
    for (const row of [pier, quay]) {
        assert.equal((await post(accountsFn, { ...row, restore: true })).status, 201);
        const back = await one(accounts, row.id);
        assert.deepEqual([back.parentAccountId, back.accountTier], [row.parentAccountId, row.accountTier]);
    }
});

test('§0.282 a Delete of an id this org does not hold is still the 404 gone — for a contact and an account', async () => {
    assert.deepEqual([(await delContact(ID('nope'))).body.code, (await delAccount(ID('nope'))).body.code], ['gone', 'gone']);
});
