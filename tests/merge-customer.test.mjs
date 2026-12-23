// tests/merge-customer.test.mjs — a merge's Dispatch customer keeps its own name, and the merge says so (state §0.444;
// Jeff, Q95 A; the batch plan's step 101).
//
// An account merge moves the customer of the account merged away to the survivor and renames nothing: Dispatch then drew a
// customer of a name no account had, and nothing had said why. The window says it before the press; the answer, the audit
// row and the toast name the customer after it, where its name is not the name kept.
//
// The merge runs on the gate engine's stand-in database, its own answer is handed to the real hook, and the window is
// mounted. Real rows: tests/integration/customer-account.itest.mjs C5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { ask, load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { customerMovedOf, customerMovedWords } from '../src/utils/dispatchCustomer.js';

const G = globalThis.__gates;
G.sql = true;
const handler = await load('merge');

const ACCOUNTS = [['s', 'New Co'], ['a', 'Old Co']].map(([id, name]) => ({ id, orgId: 'org_a', name, accountTier: 'account', parentAccountId: null, mergeArchived: false, updatedAt: null }));
const customer = (over) => ({ id: 'dc1', orgId: 'org_a', name: 'Old Co', customerNumber: 'CUST-0007', accountId: 'a', ...over });
const MERGE = { entityType: 'account', survivorId: 's', archivedId: 'a' };
// A customer read is answered by its own columns and accounts, so a read that leaves the account out answers none.
const rowsOf = (customers) => (op) => {
    if (op.table === 'accounts') { const p = op.sql?.()?.params || [], one = ACCOUNTS.filter((x) => p.includes(x.id)); return one.length === 1 ? one : ACCOUNTS; }
    if (op.table !== 'dispatch_customers' || op.kind !== 'select') return [];
    const { params } = op.sql();
    return customers.filter((c) => params.includes(c.orgId) && params.includes(c.accountId)).map((c) => Object.fromEntries(Object.keys(op.fields).map((k) => [k, c[k]])));
};
const merge = async (customers, body = {}) => {
    let res;
    await ask(async (e, c) => (res = await handler(e, c)), 'merge', { method: 'POST', body: { ...MERGE, ...body }, rows: rowsOf(customers) }, 'Admin');
    const ops = [...G.ops];
    return { status: res.statusCode, body: JSON.parse(res.body), ops, detail: ops.find((o) => o.table === 'audit_log' && o.kind === 'insert')?.given.detail };
};
const SAID = 'Its Dispatch customer “Old Co” (CUST-0007) moved too and keeps its own name.';

test('MC1 which customer is said: the one moved, where its name does not read as the name kept', () => {
    const of = (customers, kept = 'New Co') => customerMovedOf(customers, 'a', kept);
    assert.deepEqual(of([customer()]), { name: 'Old Co', customerNumber: 'CUST-0007' });
    assert.equal(of([customer()], 'OLD CO.'), null, 'one name, spelt two ways');
    assert.equal(of([customer({ accountId: 's' })]), null, 'the survivor\'s own did not move');
    for (const none of [[], null, undefined]) assert.equal(of(none), null);
    assert.equal(customerMovedWords(of([customer()])), SAID);
    assert.equal(customerMovedWords(of([customer({ customerNumber: undefined })])), 'Its Dispatch customer “Old Co” moved too and keeps its own name.');
    assert.equal(customerMovedWords(null), '');
});

test('MC2 the merge answers the customer it moved and names it in its audit row; no customer is renamed', async () => {
    const r = await merge([customer()]);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.customerMoved, { name: 'Old Co', customerNumber: 'CUST-0007' }, 'REGRESSION: a customer of the old name moved and nothing said so');
    assert.match(r.detail, / · Dispatch customer “Old Co” \(CUST-0007\) moved too, keeping its own name · undo mrg_/);
    const writes = r.ops.filter((o) => o.table === 'dispatch_customers' && o.kind !== 'select');
    assert.deepEqual(writes.map((o) => [o.kind, Object.keys(o.given).sort(), o.given.accountId]), [['update', ['accountId', 'updatedAt'], 's']]);
    // The old name kept, the customer the survivor's, or no customer: nothing to say.
    for (const [why, customers, body] of [
        ['the name of the account merged away is the one kept', [customer()], { resolvedFields: { name: 'Old Co' } }],
        ['the survivor\'s own', [customer({ accountId: 's' })]], ['none', []], ['another org\'s', [customer({ orgId: 'org_b' })]],
    ]) {
        const x = await merge(customers, body);
        assert.deepEqual([x.status, x.body.customerMoved, /Dispatch customer/.test(x.detail)], [200, null, false], why);
    }
    // The survivor renamed by the merge to a third name: judged by the name kept, not the one it had.
    const third = await merge([customer({ name: 'New Co' })], { resolvedFields: { name: 'Newer Co' } });
    assert.deepEqual(third.body.customerMoved, { name: 'New Co', customerNumber: 'CUST-0007' });
});

const { MergeReviewModal, AppProvider, setRequestOrg, useMerge } = bundleOf(`export { default as MergeReviewModal } from './src/components/modals/MergeReviewModal.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useMerge } from './src/hooks/useMerge.js';`);

test('MC3 the toast says it, after the invoices left behind; a merge with no Undo to offer says it too', async () => {
    const landed = (await merge([customer()])).body;
    page();
    window.__getClerkToken = async () => 'tok';
    setRequestOrg('org_a');
    const said = [], real = globalThis.fetch;
    let api, answer;
    globalThis.fetch = async () => ({ ok: true, status: 200, statusText: '', json: async () => answer });
    try {
        const Hook = () => { api = useMerge({ offerUndo: (t) => said.push(t) }); return null; };
        const screen = mount(() => createElement(Hook));
        const press = async (body) => { answer = body; said.length = 0; await settled(api.handleMerge({ ...MERGE, survivorName: 'New Co', archivedName: 'Old Co' })); await settled(screen.turns(1)); assert.equal(said.length, 1); return said[0]; };
        assert.equal((await press(landed)).left, ` ${SAID}`, 'REGRESSION: the customer kept its name, unsaid');
        assert.equal((await press({ ...landed, invoicesLeft: 2 })).left, ` 2 sent, paid or void invoices stay on the account merged away. ${SAID}`);
        assert.ok((await press({ ...landed, mergeLogId: undefined })).notice.endsWith(` ${SAID}`));
        assert.equal((await press({ ...landed, customerMoved: null })).left, '');
        const { customerMoved: _none, ...before } = landed;   // a server not yet shipped
        assert.equal((await press(before)).left, '');
    } finally { globalThis.fetch = real; }
});

test('MC4 the window says before the press that a Dispatch customer keeps its own name', async () => {
    page();
    const none = () => {};
    const screen = mount(() => createElement(AppProvider, { value: {
        mergeModal: { aId: 's', bId: 'a' }, setMergeModal: none, accounts: ACCOUNTS, opportunities: [], contacts: [], activities: [], tasks: [],
        handleMerge: none, mergeSaving: false, mergeError: null, setMergeError: none, escapeBlocked: () => false, settings: { users: [] }, activeOrgId: 'org_a',
        loads: Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'settings', 'profile'].map((n) => [n, { read: true, error: false }])),
    } }, createElement(MergeReviewModal)));
    await settled(screen.turns(2));
    assert.ok(screen.text().includes('A Dispatch customer that moves keeps its own name.'), screen.text());
});
