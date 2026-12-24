// tests/customer-account.test.mjs
//
// One dispatch customer for one CRM account, made impossible to break (state §0.318; OPEN_ITEMS §4.4 — Jeff, 1 Dec:
// "Block duplicate customers"). The database's unique index (dispatch_customers_org_account_uq) stands under every
// write; each write that would break it says so in words, never a 500. This suite runs the rule's pure pieces
// (src/utils/dispatchCustomer.js, _lib.mjs's violatesIndex and withNumberRetry) and RUNS the writes on the gate engine's
// stand-in database (tests/gates/engine.mjs — nothing reaches a database or the network): the customer create and edit
// meeting the index, a blank account, quote -> job's customer meeting it, a merge refused before its batch and its
// batch meeting the index, a backup restore's customers. What the index does to real rows runs against the test
// database in tests/integration/customer-account.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ask, load, ROOT } from './gates/engine.mjs';
import { accountLinkOf, mergeCustomerRefusal, MERGE_CUSTOMER_CHANGED, undoCustomerRefusal, JOB_CUSTOMER_RACE, restoredCustomerLinks,
    restoredUnlinkedWords, accountInDispatch } from '../src/utils/dispatchCustomer.js';

const G = globalThis.__gates;
G.sql = true;
const { violatesIndex, withNumberRetry, CUSTOMER_ACCOUNT_INDEX } = await import(new URL('netlify/functions/_lib.mjs', ROOT).href);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const INDEX = 'dispatch_customers_org_account_uq';
const violation = (constraint, where = 'cause') => {
    const pg = Object.assign(new Error(`duplicate key value violates unique constraint "${constraint}"`), { code: '23505', constraint });
    return where === 'cause' ? Object.assign(new Error('Failed query'), { cause: pg }) : pg;
};
const handlers = Object.fromEntries(await Promise.all(['dispatch-customers', 'merge', 'backup', 'quote-to-job'].map(async (n) => [n, await load(n)])));
const run = async (name, r, role = 'Admin') => {
    let res;
    const x = await ask(async (e, c) => (res = await handlers[name](e, c)), name, r, role);
    let body = null;
    try { body = JSON.parse(res?.body); } catch { /* none */ }
    return { ...x, status: res?.statusCode, body, ops: [...G.ops] };
};

test('§0.318 the index\'s name, and a violation of it told apart: by the driver\'s constraint or its message, on the error or its cause; another index or another code is not it', () => {
    assert.equal(CUSTOMER_ACCOUNT_INDEX, INDEX);
    assert.equal(violatesIndex(violation(INDEX), INDEX), true, 'on the cause, by its constraint');
    assert.equal(violatesIndex(violation(INDEX, 'self'), INDEX), true, 'on the error itself');
    assert.equal(violatesIndex(Object.assign(new Error(`duplicate key value violates unique constraint "${INDEX}"`), { code: '23505' }), INDEX), true, 'by its message alone');
    assert.equal(violatesIndex(violation('dispatch_customers_org_number_uq'), INDEX), false, 'a number taken is not it');
    assert.equal(violatesIndex(Object.assign(new Error(`"${INDEX}"`), { code: '23503' }), INDEX), false, 'another code is not it');
    assert.equal(violatesIndex(null, INDEX), false);
    assert.equal(violatesIndex(Object.assign(new Error('x'), { code: '23505', constraint: `${INDEX}_2` }), INDEX), false, 'a name that only begins the same is not it');
});

test('§0.318 withNumberRetry: a number taken is tried again; a customer\'s account another holds is thrown at once — never tried again as a number', async () => {
    // Its backoff waits on the global timer: a fake installed over it for this test runs each at once (never the clock — the
    // review; tests/test-waits.test.mjs), the real one put back after.
    const realTimer = globalThis.setTimeout;
    globalThis.setTimeout = (f) => setImmediate(f);
    try {
        let tries = 0;
        assert.equal(await withNumberRetry(async () => { if (tries++ < 2) throw violation('dispatch_customers_org_number_uq'); return 'made'; }), 'made');
        assert.equal(tries, 3, 'the number collision retried');
        tries = 0;
        await assert.rejects(withNumberRetry(async () => { tries++; throw violation(INDEX); }), (e) => violatesIndex(e, INDEX));
        assert.equal(tries, 1, 'the account index never retried');
    } finally { globalThis.setTimeout = realTimer; }
});

test('§0.318 the rule\'s pieces: a blank account is none; the merge refusal names every customer by number, null for one or none; the restore\'s links; the words', () => {
    assert.deepEqual(['', null, undefined, 'acc_1'].map(accountLinkOf), [null, null, undefined, 'acc_1']);
    assert.equal(mergeCustomerRefusal('Old', 'New', []), null);
    assert.equal(mergeCustomerRefusal('Old', 'New', [{ id: 'c1', name: 'A', customerNumber: 'CUST-0001' }]), null, 'one customer moves with the merge');
    assert.equal(mergeCustomerRefusal('Old', 'New', undefined), null);
    assert.equal(mergeCustomerRefusal(' Old Co ', ' New Co ', [{ id: 'c2', name: 'New Customer', customerNumber: 'CUST-0002' }, { id: 'c1', name: 'Old Customer', customerNumber: 'CUST-0001' }]),
        'Merging “Old Co” into “New Co” would give “New Co” 2 Dispatch customers — “Old Customer” (CUST-0001), “New Customer” (CUST-0002) — and a CRM account has one. Unlink all but one under Dispatch → Customers (turn Dispatch on in Settings first if it is off), then merge again.');
    assert.match(mergeCustomerRefusal('O', 'N', [{ name: 'b' }, { name: 'a' }, { name: 'c', customerNumber: 'CUST-1' }]), /3 Dispatch customers — “a”, “b”, “c” \(CUST-1\) —/, 'unnumbered first, then by name');
    assert.equal(MERGE_CUSTOMER_CHANGED, 'A Dispatch customer was linked to one of these accounts while the merge was being made — a CRM account has one. Re-open and review again.');
    assert.equal(undoCustomerRefusal(' Old Co '), 'A Dispatch customer now stands for “Old Co”, the account merged away — a CRM account has one. Unlink it under Dispatch → Customers (turn Dispatch on in Settings first if it is off), then undo the merge again.');
    assert.equal(JOB_CUSTOMER_RACE, "A Dispatch customer was just made for this deal's account — nothing was written. Create the job again to use it.");
    assert.equal(restoredUnlinkedWords(1), '1 Dispatch customer restored without its CRM account — another customer stands for it, and a CRM account has one.');
    assert.equal(restoredUnlinkedWords(3), '3 Dispatch customers restored without their CRM account — another customer stands for it, and a CRM account has one.');
    // the restore's links: this org's accounts are acc_held, acc_free and acc_num
    const OURS = new Set(['acc_held', 'acc_free', 'acc_num']);
    const held = [{ id: 'h1', accountId: 'acc_held' }, { id: 'h2', accountId: null }, { id: 'h3', accountId: '' }, { id: 'h4', accountId: 'acc_theirs', customerNumber: 'CUST-0040' }];
    const rows = [
        { id: 'r1', accountId: 'acc_held' },     // another holds it: none
        { id: 'r2', accountId: 'acc_free' },     // the first of the file: keeps it
        { id: 'r3', accountId: 'acc_free' },     // the second: none
        { id: 'r4', accountId: '' },             // blank: none
        { id: 'r5', accountId: null },           // none: as it is
        { id: 'h1', accountId: 'acc_other' },    // its id held here: as the file has it (the insert leaves it)
        { id: 'r6' },                            // no account key: as it is
        null,                                    // junk: as it is
        { id: 'r7', accountId: 'acc_num', customerNumber: 'CUST-0040' },   // its number held here: the insert skips it — claims none
        { id: 'r8', accountId: 'acc_num' },      // so this one keeps acc_num
        { id: 'r9', accountId: 'acc_theirs' },   // no account of this org (a stray link): none, claims none — counted as a cleared link
        { id: 'r10', accountId: 'acc_theirs' },  // the same: never said as "another customer stands for it"
    ];
    const out = restoredCustomerLinks(rows, held, OURS);
    assert.deepEqual(out.rows, [{ id: 'r1', accountId: null }, { id: 'r2', accountId: 'acc_free' }, { id: 'r3', accountId: null }, { id: 'r4', accountId: null },
        { id: 'r5', accountId: null }, { id: 'h1', accountId: 'acc_other' }, { id: 'r6' }, null,
        { id: 'r7', accountId: 'acc_num', customerNumber: 'CUST-0040' }, { id: 'r8', accountId: 'acc_num' }, { id: 'r9', accountId: null }, { id: 'r10', accountId: null }]);
    assert.equal(out.unlinked, 2, 'the two that lost an account another stands for — never the blank');
    assert.deepEqual(out.unlinkedIds, ['r1', 'r3'], 'their ids, counted once the insert wrote them');
    assert.deepEqual(out.strayIds, ['r9', 'r10'], 'the strays, counted with the cleared links');
    assert.deepEqual(restoredCustomerLinks([{ id: 'r1', accountId: 'acc_held' }], held, ['acc_held']).unlinkedIds, ['r1'], 'a list of ids as well as a set');
    assert.deepEqual(restoredCustomerLinks([{ id: 'r1', accountId: 'acc_held' }], held, undefined), { rows: [{ id: 'r1', accountId: null }], unlinked: 0, unlinkedIds: [], strayIds: ['r1'] }, 'no account of this org named: a stray, none claimed');
    assert.deepEqual(rows[0], { id: 'r1', accountId: 'acc_held' }, 'the file untouched');
    // a file naming one customer twice: the second copy keeps the account its first claimed — its own (the hand proof's survivor)
    assert.deepEqual(restoredCustomerLinks([{ id: 'r1', accountId: 'acc_x' }, { id: 'r1', accountId: 'acc_x' }], [], ['acc_x']), { rows: [{ id: 'r1', accountId: 'acc_x' }, { id: 'r1', accountId: 'acc_x' }], unlinked: 0, unlinkedIds: [], strayIds: [] }, 'its own account');
    assert.deepEqual(restoredCustomerLinks(undefined, undefined), { rows: [], unlinked: 0, unlinkedIds: [], strayIds: [] });
});

// ── the customer create and edit ──
const OTHER = { id: 'dc_other', name: 'Acme', customerNumber: 'CUST-0007' };
// before: what the customer reads answer before the write (the create's held id: none; the edit's stored row); after: the
// customer holding the account, read after the index refused the write. The account named is this org's.
const STORED = { id: 'dc_mine', accountId: null, servicePlanId: null, preferredTechId: null };
// The edit's read of its stored links answers the stored row; its check of the account (no customer holds it yet) none.
const storedAs = (row) => (op) => (op.fields && 'servicePlanId' in op.fields ? [row] : []);
const custRows = ({ write, after = [OTHER], before = [] }) => (op) => {
    if (op.table === 'settings') return [{ id: 's', orgId: 'org_a', extra: { dispatchEnabled: true } }];
    if (op.table === 'accounts') return [{ id: 'acc_1', orgId: 'org_a', name: 'Acme', mergeArchived: false }];
    if (op.table !== 'dispatch_customers') return [];
    if (op.kind === 'insert' || op.kind === 'update') { const w = write(op); if (w instanceof Error) throw w; return w; }
    if (op.kind === 'select') return G.ops.some((o) => (o.kind === 'insert' || o.kind === 'update') && o.table === 'dispatch_customers') ? after : (typeof before === 'function' ? before(op) : before);
    return [];
};

test('§0.318 the customer create meeting the index (the account taken since its check): 409 naming the customer that holds it, field accountId — one try, never a 500 — RUN', async () => {
    let inserts = 0;
    const r = await run('dispatch-customers', { method: 'POST', body: { id: 'dc_new', name: 'Acme 2', accountId: 'acc_1' }, rows: custRows({ write: () => { inserts++; return violation(INDEX); } }) });
    assert.deepEqual([r.status, r.body], [409, { error: accountInDispatch(OTHER), field: 'accountId' }], JSON.stringify(r.body));
    assert.equal(inserts, 1, 'never retried as a number');
    // none found after the refusal (the holder gone since): still a 409 in words
    const gone = await run('dispatch-customers', { method: 'POST', body: { id: 'dc_new', name: 'Acme 2', accountId: 'acc_1' }, rows: custRows({ write: () => violation(INDEX), after: [] }) });
    assert.deepEqual([gone.status, gone.body], [409, { error: 'That CRM account is already in Dispatch — add this site to its customer as a service location instead.', field: 'accountId' }]);
    // another failure is still the handler's 500
    const other = await run('dispatch-customers', { method: 'POST', body: { id: 'dc_new', name: 'Acme 2', accountId: 'acc_1' }, rows: custRows({ write: () => Object.assign(new Error('boom'), { code: '57014' }) }) });
    assert.equal(other.status, 500);
});

test('§0.318 the customer edit meeting the index: 409 naming the customer that holds it, nothing else said — RUN', async () => {
    const r = await run('dispatch-customers', { method: 'PUT', qs: { id: 'dc_mine' }, body: { name: 'Mine', accountId: 'acc_1' }, rows: custRows({ write: () => violation(INDEX), before: storedAs(STORED) }) });
    assert.deepEqual([r.status, r.body], [409, { error: accountInDispatch(OTHER), field: 'accountId' }], JSON.stringify(r.body));
    // naming the account it already holds: no account asked (the review — the itest's I6 cannot show it with one customer)
    const held = await run('dispatch-customers', { method: 'PUT', qs: { id: 'dc_mine' }, body: { name: 'Mine', accountId: 'acc_1' }, rows: custRows({ write: () => [{ id: 'dc_mine', name: 'Mine' }], before: storedAs({ ...STORED, accountId: 'acc_1' }) }) });
    assert.equal(held.status, 200, JSON.stringify(held.body));
    assert.equal(held.ops.filter((o) => o.kind === 'select' && o.table === 'dispatch_customers' && o.fields && 'customerNumber' in o.fields).length, 0, 'never asked again');
});

test('§0.318 a blank account is no link: the create stores none and asks no account; the edit takes the link off — RUN', async () => {
    const made = await run('dispatch-customers', { method: 'POST', body: { id: 'dc_blank', name: 'Blank Co', accountId: '' }, rows: custRows({ write: (op) => [{ id: 'dc_blank', name: 'Blank Co', customerNumber: 'CUST-0001' }] }) });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const ins = made.ops.find((o) => o.kind === 'insert' && o.table === 'dispatch_customers').sql();
    assert.equal(ins.params[2], null, `account_id stored as none: ${JSON.stringify(ins.params.slice(0, 4))}`);
    const edit = await run('dispatch-customers', { method: 'PUT', qs: { id: 'dc_mine' }, body: { accountId: '' }, rows: custRows({ write: () => [{ id: 'dc_mine', name: 'Blank Co' }], before: storedAs({ ...STORED, accountId: 'acc_1' }) }) });
    assert.equal(edit.status, 200, JSON.stringify(edit.body));
    const upd = edit.ops.find((o) => o.kind === 'update' && o.table === 'dispatch_customers').sql();
    assert.match(upd.text, /set "account_id" = \$1/);
    assert.equal(upd.params[0], null, 'the link taken off');
});

// ── the merge ──
const ACCTS = [
    { id: 'x1', orgId: 'org_a', name: 'Acme', accountTier: 'account', parentAccountId: null, mergeArchived: false },
    { id: 'x2', orgId: 'org_a', name: 'Acme Co', accountTier: 'account', parentAccountId: null, mergeArchived: false },
];
// Each account select answers the account its WHERE names (the review: both answered, the words could not show a swap).
const byIdOf = (op) => { const p = op.sql?.()?.params || []; const one = ACCTS.filter((a) => p.includes(a.id)); return one.length === 1 ? one : ACCTS; };
const mergeRows = (customers, { throwOn } = {}) => (op) => {
    if (op.table === 'accounts') return byIdOf(op);
    if (op.table === 'dispatch_customers') {
        if (throwOn && op.kind === 'update') throw throwOn;
        return op.kind === 'select' ? customers : [];
    }
    return [];
};
const MERGE = { entityType: 'account', survivorId: 'x1', archivedId: 'x2', performedBy: 'Me' };

test('§0.318 a merge that would leave the survivor two customers: 409 naming both, before anything is written; the customers read in this org on the two accounts — RUN', async () => {
    const two = [{ id: 'dc2', name: 'Acme Co', customerNumber: 'CUST-0002' }, { id: 'dc1', name: 'Acme', customerNumber: 'CUST-0001' }];
    for (const role of ['Admin', 'Manager']) {
        const r = await run('merge', { method: 'POST', body: MERGE, rows: mergeRows(two) }, role);
        assert.deepEqual([r.status, r.body], [409, { error: mergeCustomerRefusal('Acme Co', 'Acme', two) }], `${role}: ${JSON.stringify(r.body)}`);
        assert.equal(r.body.error, 'Merging “Acme Co” into “Acme” would give “Acme” 2 Dispatch customers — “Acme” (CUST-0001), “Acme Co” (CUST-0002) — and a CRM account has one. Unlink all but one under Dispatch → Customers (turn Dispatch on in Settings first if it is off), then merge again.');
        assert.deepEqual(r.ops.filter((o) => ['insert', 'update', 'delete', 'batch'].includes(o.kind)), [], `${role}: nothing written`);
        const q = r.ops.find((o) => o.kind === 'select' && o.table === 'dispatch_customers').sql();
        assert.match(q.text, /where \("dispatch_customers"\."org_id" = \$1 and "dispatch_customers"\."account_id" in \(\$2, \$3\)\)$/);
        assert.deepEqual(q.params, ['org_a', 'x1', 'x2']);
    }
});

test('§0.318 a merge whose batch meets the index (a customer linked since its read): 409 in words, nothing written — RUN', async () => {
    const r = await run('merge', { method: 'POST', body: MERGE, rows: mergeRows([{ id: 'dc1', name: 'Acme', customerNumber: 'CUST-0001' }], { throwOn: violation(INDEX) }) });
    assert.deepEqual([r.status, r.body], [409, { error: MERGE_CUSTOMER_CHANGED }], JSON.stringify(r.body));
    const boom = await run('merge', { method: 'POST', body: MERGE, rows: mergeRows([], { throwOn: Object.assign(new Error('boom'), { code: '57014' }) }) });
    assert.equal(boom.status, 500, 'another failure is still the handler\'s 500');
});

// ── a backup restore ──
test('§0.318 a backup restore\'s customers: this org\'s read first; one on an account another stands for inserted with none, and said — RUN', async () => {
    const r = await run('backup', { method: 'PATCH', qs: {}, body: { orgId: 'org_a', entities: { dispatch: { customers: [
        { id: 'dc9', name: 'Acme', accountId: 'x1', customerNumber: 'CUST-0009', customerType: 'commercial', tags: [] },
        { id: 'dc8', name: 'Free', accountId: 'x5', customerNumber: 'CUST-0008', customerType: 'commercial', tags: [] },
    ] } } }, rows: (op) => (op.table === 'dispatch_customers' && op.kind === 'select' ? [{ id: 'dc1', accountId: 'x1' }] : op.table === 'accounts' && op.kind === 'select' ? [{ id: 'x1' }, { id: 'x5' }]
        : op.kind === 'insert' && op.table === 'dispatch_customers' ? [{ id: 'dc9' }, { id: 'dc8' }] : []) });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok((r.body.notes || []).includes(restoredUnlinkedWords(1)), JSON.stringify(r.body.notes));
    const held = r.ops.find((o) => o.kind === 'select' && o.table === 'dispatch_customers').sql();
    assert.match(held.text, /where "dispatch_customers"\."org_id" = \$1$/);
    const ins = r.ops.find((o) => o.kind === 'insert' && o.table === 'dispatch_customers');
    assert.ok(ins, 'the customers inserted');
    const heldRead = r.ops.find((o) => o.kind === 'select' && o.table === 'dispatch_customers');
    assert.ok(r.ops.includes(heldRead) && r.ops.indexOf(heldRead) < r.ops.indexOf(ins), 'read before the insert');
    const sent = ins.sql();
    assert.ok(sent.params.includes('x5'), 'the free account kept');
    assert.ok(!sent.params.includes('x1'), 'the held account never sent');
});

test('§0.318 a restore says only what its insert wrote: a customer unlinked but skipped by the insert is not said; a link to no account of this org cleared before the insert and counted with the cleared links — RUN', async () => {
    const customers = [
        { id: 'dc9', name: 'Acme', accountId: 'x1', customerNumber: 'CUST-0009', customerType: 'commercial', tags: [] },   // unlinked (x1 held) — but the insert skips it
        { id: 'dc7', name: 'Stray', accountId: 'other_org_acc', customerNumber: 'CUST-0007', customerType: 'commercial', tags: [] },   // a stray: none, counted
    ];
    const r = await run('backup', { method: 'PATCH', qs: {}, body: { orgId: 'org_a', entities: { dispatch: { customers } } }, rows: (op) => (op.table === 'dispatch_customers' && op.kind === 'select' ? [{ id: 'dc1', accountId: 'x1' }]
        : op.table === 'accounts' && op.kind === 'select' ? [{ id: 'x1' }] : op.kind === 'insert' && op.table === 'dispatch_customers' ? [{ id: 'dc7' }] : []) });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(!(r.body.notes || []).some((n) => /restored without/.test(n)), 'the unlinked one the insert skipped is not said restored');
    assert.ok((r.body.notes || []).includes('1 link that named no record of this organization was cleared.'), JSON.stringify(r.body.notes));
    const sent = r.ops.find((o) => o.kind === 'insert' && o.table === 'dispatch_customers').sql();
    assert.ok(!sent.params.includes('other_org_acc'), 'the stray never sent');
});

test('§0.318 a restore whose read of this org\'s customers fails restores none of them, said; the rest of Dispatch goes on — RUN', async () => {
    const r = await run('backup', { method: 'PATCH', qs: {}, body: { orgId: 'org_a', entities: { dispatch: {
        customers: [{ id: 'dc9', name: 'Acme', accountId: 'x1', customerNumber: 'CUST-0009', customerType: 'commercial', tags: [] }],
        vehicles: [{ id: 'dv1', name: 'Van 1' }],
    } } }, rows: (op) => { if (op.table === 'dispatch_customers' && op.kind === 'select') throw Object.assign(new Error('read failed'), { code: '57014' }); return []; } });
    assert.ok((r.body.errors || []).some((e) => e.startsWith('1 record was not sent — the database stopped answering. It may be here already. ')) && r.body.unfinished, JSON.stringify(r.body));   // the next run sends them (state §0.436)
    assert.equal(r.ops.filter((o) => o.kind === 'insert' && o.table === 'dispatch_customers').length, 0, 'no customer inserted over a failed read');
    assert.equal(r.ops.filter((o) => o.kind === 'insert' && o.table === 'dispatch_vehicles').length, 1, 'the rest of Dispatch restored');
});

test('§0.318 quote -> job whose made customer meets the index (another press gave the account one since its read): 409 in words, code stale — one try, no audit row; another failure still the 500 — RUN', async () => {
    const QUOTE = { id: 'q1', orgId: 'org_a', status: 'Accepted', opportunityId: 'o1', quoteNumber: 'Q-1', version: 1, name: 'Q-1', lineItems: [] };
    const rows = (fail) => (op) => {
        if (op.table === 'settings') return [{ id: 's', orgId: 'org_a', extra: { dispatchEnabled: true } }];
        if (op.table === 'quotes') return [QUOTE];
        if (op.table === 'opportunities') return [{ id: 'o1', orgId: 'org_a', accountId: 'a1', account: 'Acme', opportunityName: 'Acme deal', ownerId: null }];
        if (op.table === 'accounts') return [{ id: 'a1', name: 'Acme', mergeArchived: false, mergedIntoId: null, parentAccountId: null }];
        if (op.table === 'dispatch_customers' && op.kind === 'insert') throw fail;
        return [];
    };
    const r = await run('quote-to-job', { method: 'POST', body: { quoteId: 'q1' }, rows: rows(violation(INDEX)) });
    assert.deepEqual([r.status, r.body], [409, { error: JOB_CUSTOMER_RACE, code: 'stale' }], JSON.stringify(r.body));
    assert.equal(r.ops.filter((o) => o.kind === 'batch').length, 1, 'one try — never retried as a number');
    assert.equal(r.ops.slice(r.ops.findIndex((o) => o.kind === 'batch') + 1).filter((o) => o.kind === 'insert' && o.table === 'audit_log').length, 0, 'no audit row for what was not written: said in the batch alone (state §0.445)');
    const boom = await run('quote-to-job', { method: 'POST', body: { quoteId: 'q1' }, rows: rows(Object.assign(new Error('boom'), { code: '57014' })) });
    assert.equal(boom.status, 500);
});

test('§0.318 a merge\'s Undo whose batch meets the index (a customer on the account merged away since): 409 in words naming it; another failure still thrown — RUN', async () => {
    const { undoBatch } = await import(new URL('netlify/functions/merge.mjs', ROOT).href);
    const { db } = await import(new URL('db/index.js', ROOT).href);
    const { dispatchCustomers, accounts } = await import(new URL('db/schema.js', ROOT).href);
    const { eq } = await import(new URL('node_modules/drizzle-orm/index.js', ROOT).href);
    const log = { id: 'ml1', archivedName: ' Acme Co ', survivorName: 'Acme' };
    for (const [fail, want] of [[violation(INDEX), { statusCode: 409, body: { error: undoCustomerRefusal(' Acme Co ') } }], [Object.assign(new Error('boom'), { code: '57014' }), 'thrown']]) {
        G.rows = (op) => { if (op.table === 'dispatch_customers' && op.kind === 'update') throw fail; return []; };
        const ops = [db.update(dispatchCustomers).set({ accountId: 'x2' }).where(eq(dispatchCustomers.accountId, 'x1'))];
        if (want === 'thrown') { await assert.rejects(undoBatch(ops, { log, table: accounts, orgId: 'org_a', headers: {} }), /boom/); continue; }
        const r = await undoBatch(ops, { log, table: accounts, orgId: 'org_a', headers: {} });
        assert.deepEqual([r.refused.statusCode, JSON.parse(r.refused.body)], [want.statusCode, want.body]);
        assert.equal(JSON.parse(r.refused.body).error, 'A Dispatch customer now stands for “Acme Co”, the account merged away — a CRM account has one. Unlink it under Dispatch → Customers (turn Dispatch on in Settings first if it is off), then undo the merge again.');
    }
});

test('§0.318 the source: the index in the schema; the create and the edit say its refusal (accountTakenAfter); quote -> job, the merge and its Undo each say it; a blank account none; the apply script checks first and builds it', () => {
    assert.ok(read('db/schema.ts').includes("    uniqueIndex('dispatch_customers_org_account_uq').on(t.orgId, t.accountId).where(sql`${t.accountId} is not null and ${t.accountId} <> ''`),\n]);"));
    const d = read('netlify/functions/dispatch-customers.mjs');
    assert.equal(d.split('accountTakenAfter(raced, ').length - 1, 2, 'the create and the edit');
    assert.equal(d.split("data.accountId = accountLinkOf(data.accountId);").length - 1, 2, 'a blank account none, on the create and the edit');
    assert.ok(d.includes('    if (!violatesIndex(err, CUSTOMER_ACCOUNT_INDEX)) throw err;\n'), 'any other failure still thrown');
    const q = read('netlify/functions/quote-to-job.mjs');
    assert.ok(q.includes("            if (customerCreated && violatesIndex(raced, CUSTOMER_ACCOUNT_INDEX)) return reply(409, { error: JOB_CUSTOMER_RACE, code: 'stale' });\n            throw raced;\n"), 'quote -> job');
    const m = read('netlify/functions/merge.mjs');
    assert.ok(m.includes("        if (violatesIndex(e, CUSTOMER_ACCOUNT_INDEX)) return { refused: { statusCode: 409, headers, body: JSON.stringify({ error: MERGE_CUSTOMER_CHANGED }) } };\n"), 'the merge batch');
    assert.ok(m.includes("        if (violatesIndex(e, CUSTOMER_ACCOUNT_INDEX)) return { refused: { statusCode: 409, headers, body: JSON.stringify({ error: undoCustomerRefusal(log.archivedName) }) } };\n"), 'the Undo batch');
    const pre = m.indexOf('const customerRefusal = mergeCustomerRefusal(archName, survName, pairCustomers);');
    assert.ok(m.includes('const customerRefusal = mergeCustomerRefusal(archName, survName, pairCustomers);') && pre < m.indexOf('const ops = [\n            treeLock(orgId),\n            writesItsRow(') && m.includes('const ops = [\n            treeLock(orgId),\n'), 'refused before the batch is built');
    const b = read('netlify/functions/backup.mjs');
    assert.ok(b.includes('const linked = restoredCustomerLinks(rows, held, orgAccountIds);'), 'the restore claims only this org\'s accounts');
    const said = b.indexOf('if (n) notes.push(restoredUnlinkedWords(n));');
    const INSERTED = 'try { imported += await landRows(table, rows); }';
    assert.ok(b.includes(INSERTED) && b.includes('if (n) notes.push(restoredUnlinkedWords(n));') && b.indexOf(INSERTED) < said, 'said once the insert wrote them');
    const lib = read('netlify/functions/_lib.mjs');
    assert.ok(lib.includes('            if (!isUniqueViolation(err) || violatesIndex(err, CUSTOMER_ACCOUNT_INDEX)) throw err;\n'), 'the number retry never retries it');
    const ap = read('db/apply-dispatch-customer-account.mjs');
    assert.ok(ap.includes("CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS ${INDEX_NAME} ON dispatch_customers (org_id, account_id) WHERE account_id IS NOT NULL AND account_id <> ''"));
    assert.ok(ap.indexOf("if (dup.length) throw new Error('duplicates present") < ap.indexOf('await sql.query(DDL);') && ap.includes("if (dup.length) throw new Error('duplicates present"), 'the duplicates counted, read-only, before the index is built');
    assert.ok(ap.includes("if (useTest && host.includes('ep-soft-morning'))"), 'the test path never reaches the shared app database');
    assert.ok(!/\b(DROP|ALTER|DELETE FROM|UPDATE |INSERT INTO)\b/.test(ap.replace(/\/\/.*$/gm, '')), 'nothing but the index');
});
