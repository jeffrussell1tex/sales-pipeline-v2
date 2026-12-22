// delete-holds.test.mjs — PLAN step 46 part 1 (state §0.383): an account delete's guard, its lift's answer and its
// created date.
//
// 1. The open deal that keeps an account (src/utils/dealHolds.js) is one rule on the screen and the server: a deal by
//    its account id, else the ONE live account of its name (accountForDeal, state §0.214) — never either of two
//    (OPEN_ITEMS §4.2 "Account delete guard reads a deal with no accountId by name").
// 2. The delete's lift answers the sub-accounts it lifted as they stood, in its own statement — a separate read ahead
//    of it missed one added between the two (OPEN_ITEMS §4.2 "A delete's batch can miss a sub-account"). The race
//    inside the batch cannot be staged here (the engine answers each statement in turn); the property rests on the
//    shape — one statement lifts and answers — which RUN 2 holds.
// 3. Every delete's created date is to_char's text, read alike under every DateStyle, none for a date out of that shape
//    (OPEN_ITEMS "Left by §0.316" (c)); tests/restore-created.test.mjs holds the SQL, this file the Undo of a null.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ask, load } from './gates/engine.mjs';
import { dealHoldsAccount, openDealHolding, keptInOrder, openDealOfEvery, tiesOf } from '../src/utils/dealHolds.js';
import { undoOfDeletes } from '../src/utils/accountParent.js';

const G = globalThis.__gates;
G.sql = true;   // each statement rendered as drizzle writes it
const handler = await load('accounts');

const acct = (id, name, more = {}) => ({ id, name, mergeArchived: false, mergedIntoId: null, ...more });
const deal = (account, more = {}) => ({ id: `d_${account || 'none'}`, opportunityName: `${account} renewal`, account, accountId: null, stage: 'Proposal', ...more });

test('RULE: a deal holds an account by its id, else the one live account of its name — case, spacing and punctuation aside — never either of two; a name only a merged-away account has holds the one it was merged into; a closed deal holds none', () => {
    const ACME = acct('a1', 'Acme, Inc.');
    const BETA = acct('b1', 'Beta');
    const list = [ACME, BETA];
    assert.equal(dealHoldsAccount(deal('Beta', { accountId: 'a1' }), ACME, list), true, 'by its id, whatever name it carries');
    assert.equal(dealHoldsAccount(deal('Acme, Inc.', { accountId: 'b1' }), ACME, list), false, 'an id names another account: never this one by name');
    assert.equal(dealHoldsAccount(deal('acme inc'), ACME, list), true, 'no id: the one live account whose name reads as its own');
    assert.equal(dealHoldsAccount(deal('Gamma'), ACME, list), false, 'no account of the name: none');
    assert.equal(dealHoldsAccount(deal(''), ACME, list), false, 'no name: none');
    const T1 = acct('t1', 'Shell - Port Allen');
    const T2 = acct('t2', 'Shell - Port Allen');
    const twins = [T1, T2, BETA];
    const both = deal('Shell - Port Allen');
    assert.equal(openDealHolding(T1, [both], twins), null, 'two live accounts of the name: it holds neither');
    assert.equal(openDealHolding(T2, [both], twins), null, 'neither twin');
    assert.equal(openDealHolding(T2, [both], [T2, BETA]), both, 'one twin deleted: the other is the one account of the name, which it holds');
    const GONE = acct('g1', 'Zenith', { mergeArchived: true, mergedIntoId: 'a1' });
    assert.equal(openDealHolding(ACME, [deal('Zenith')], [ACME, GONE])?.account, 'Zenith', 'a name only an account merged into this one has: this one holds it');
    assert.equal(openDealHolding(GONE, [deal('Zenith')], [ACME, GONE]), null, 'never the merged-away account itself');
    // A deal's link is read as it stands: one naming an account merged away holds neither that account nor the one it was
    // merged into here — the server reads only the deals linked to the account itself (a merge moves its deals' links;
    // the rest is OPEN_ITEMS 'Left by §0.383' (a)).
    assert.equal(openDealHolding(ACME, [deal('Zenith', { accountId: 'g1' })], [ACME, GONE]), null, 'a link to a merged-away account: not followed here');
    assert.equal(dealHoldsAccount(deal('Zenith', { accountId: 'g1' }), ACME, [ACME, GONE]), false, 'the one deal alone: its link compared as it stands, never followed');
    assert.equal(dealHoldsAccount(deal('Other', { accountId: 'a1' }), ACME, [ACME, GONE]), true, 'its own link, whatever its name');
    for (const stage of ['Closed Won', 'Closed Lost'])
        assert.equal(openDealHolding(ACME, [deal('Acme, Inc.', { stage, accountId: 'a1' })], list), null, `${stage}: holds none`);
    assert.equal(openDealHolding(ACME, null, list), null, 'no deals: none');
    assert.equal(dealHoldsAccount(null, ACME, list) || dealHoldsAccount(deal('Acme, Inc.'), null, list), false, 'nothing to hold');
});

// The accounts DELETE on the gate engine: each statement answered by `rows(op)`.
const TWIN_1 = { id: 'acc_t1', name: 'Shell - Port Allen', orgId: 'org_a', ownerId: null, accountOwner: null, mergeArchived: false, mergedIntoId: null, parentAccountId: null, accountTier: 'account' };
const TWIN_2 = { ...TWIN_1, id: 'acc_t2' };
const OPEN = { id: 'opp_1', opportunityName: 'Port Allen renewal', account: 'Shell - Port Allen', accountId: null, stage: 'Proposal', contactIds: [], contacts: '' };
const del = async (target, orgAccounts, more = {}) => {
    let res;
    await ask(async (e, c) => (res = await handler(e, c)), 'accounts', {
        method: 'DELETE', qs: { id: target.id },
        rows: (op) => {
            if (op.table === 'opportunities') return more.deals || [OPEN];
            if (op.table !== 'accounts') return [];
            if (op.kind === 'delete') return [{ ...target, createdAtText: more.createdAtText === undefined ? '2025-01-02 03:04:05.000000' : more.createdAtText }];
            if (op.kind === 'update') return more.lifted || [];
            return op.kind === 'select' && op.fields && 'mergedIntoId' in op.fields ? orgAccounts : [target];   // the guard's read of the org's accounts names the merge link
        },
    }, 'Admin');
    let body = null;
    try { body = JSON.parse(res?.body); } catch { /* none */ }
    return { status: res?.statusCode, body, ops: [...G.ops] };
};

test('RUN 1: the server refuses the delete of the one account an unlinked open deal names (409, the deal named), and lets either of two twins go — the screen\'s own rule', async () => {
    const one = await del(TWIN_1, [TWIN_1]);
    assert.equal(one.status, 409, JSON.stringify(one.body));
    assert.match(one.body.error, /This account has an open deal \("Port Allen renewal"\)/);
    for (const stage of ['Closed Won', 'Closed Lost']) {
        const closed = await del(TWIN_1, [TWIN_1], { deals: [{ ...OPEN, accountId: 'acc_t1', stage }] });
        assert.equal(closed.status, 200, `${stage}: a closed deal keeps nothing: ${JSON.stringify(closed.body)}`);
    }
    const twin = await del(TWIN_1, [TWIN_1, TWIN_2]);
    assert.equal(twin.status, 200, `a twin is no deal's by name: ${JSON.stringify(twin.body)}`);
    const reads = twin.ops.filter((o) => o.kind === 'select' && o.table === 'opportunities').map((o) => o.sql());
    assert.ok(reads.length >= 1 && reads.every((q) => /"opportunities"\."org_id" = \$1/.test(q.text) && q.params[0] === 'org_a'), "the deals read in the caller's org");
    assert.ok(reads.some((q) => /"opportunities"\."account_id" = \$2 or "opportunities"\."account_id" is null/.test(q.text) && q.params[1] === 'acc_t1'), 'the deals linked to it, and every deal with no link');
    const orgReads = twin.ops.filter((o) => o.kind === 'select' && o.table === 'accounts' && /"merged_into_id"/.test(o.sql().text)).map((o) => o.sql());
    assert.ok(orgReads.length >= 1 && orgReads.every((q) => q.params.includes('org_a') && /"accounts"\."org_id" = /.test(q.text)), "the accounts read in the caller's org");
});

test('RUN 2: the lift answers the sub-accounts it lifted as they stood — its parent and tier read through the alias, both rows this org\'s — and the answer, the count and the tiers written are that answer\'s; no read of them of its own', async () => {
    const lifted = [{ id: 'acc_k1', parentAccountId: 'acc_t1', accountTier: 'site' }, { id: 'acc_k2', parentAccountId: 'acc_t1', accountTier: 'account' }];
    const r = await del(TWIN_1, [TWIN_1, TWIN_2], { lifted });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.children, lifted, 'the lift\'s own rows, as it answered them');
    assert.equal(r.body.promoted, 2);
    assert.deepEqual(r.body.retiered, [{ id: 'acc_k1', accountTier: 'account' }], 'a lifted site becomes an account; an account stays');
    const lift = r.ops.find((o) => o.kind === 'update' && o.table === 'accounts').sql();
    assert.match(lift.text, /^update "accounts" set "parent_account_id" = \$1, "account_tier" = \$2 from "accounts" "stood" where \("stood"\."id" = "accounts"\."id" and "stood"\."org_id" = \$3 and "accounts"\."parent_account_id" = \$4 and "accounts"\."org_id" = \$5\) returning "accounts"\."id", "stood"\."parent_account_id", "stood"\."account_tier"$/, lift.text);
    assert.deepEqual(lift.params, [null, 'account', 'org_a', 'acc_t1', 'org_a'], "the deleted id, the caller's org on both rows");
    assert.ok(!r.ops.some((o) => o.kind === 'select' && o.table === 'accounts' && o.fields && Object.keys(o.fields).join() === 'id,parentAccountId,accountTier'), 'no separate read of the sub-accounts (the read §0.383 removed named these three alone)');
    const undo = undoOfDeletes([r.body]);
    assert.deepEqual(undo.promoted.map((c) => [c.id, c.parentId, c.tier]), [['acc_k1', 'acc_t1', 'site'], ['acc_k2', 'acc_t1', 'account']], 'the Undo puts back exactly what was lifted, each with its old tier');
});

test('RULE: a press judged in send order (keptInOrder); the clear by every name, twins and merged-away too (openDealOfEvery); the ties a delete lets go (tiesOf)', () => {
    const A = acct('t1', 'Zenith'), B = acct('t2', ' zenith'), C = acct('c1', 'Other');
    const open = deal('Zenith');
    const r = keptInOrder([A, B, C], [open], [A, B, C]);
    assert.deepEqual(r.going.map((a) => a.id), ['t1', 'c1']);
    assert.deepEqual(r.kept.map((k) => [k.a.id, k.deal.id]), [['t2', open.id]], 'the second twin, once the first is gone');
    assert.deepEqual(keptInOrder([B, A], [open], [A, B]).kept.map((k) => k.a.id), ['t1'], 'whichever goes second');
    assert.deepEqual(keptInOrder([A], [open], [A, B]).kept, [], 'one twin alone goes');
    assert.deepEqual(keptInOrder([A, B], [{ ...open, stage: 'Closed Lost' }], [A, B]).kept, [], 'a closed deal keeps none');
    const M = acct('m1', 'Old Zen', { mergeArchived: true, mergedIntoId: 'c1' });
    assert.equal(openDealOfEvery([A, B, C, M], [deal('ZENITH.')])?.id, 'd_ZENITH.', 'twins by name, case and punctuation aside');
    assert.equal(openDealOfEvery([C, M], [deal('old zen')])?.id, 'd_old zen', 'a merged-away name');
    assert.equal(openDealOfEvery([C], [deal(null, { accountId: 'c1' })])?.accountId, 'c1', 'by its link');
    assert.equal(openDealOfEvery([C], [deal('Zenith'), deal(null, { accountId: 'zz' })]), null, 'another name, another link');
    assert.equal(openDealOfEvery([A], [{ ...open, stage: 'Closed Won' }]), null);
    const ties = tiesOf(A, [open, deal('Other'), deal(null, { accountId: 't1' })], [A, B, C]);
    assert.deepEqual(ties.map((t) => [t.deal.id, t.others]), [[open.id, [{ id: 't2', name: ' zenith' }]]], 'the twin it rests on, by the name as read');
    assert.deepEqual(tiesOf(C, [open], [A, B, C]), [], 'not among the twins: no tie');
    assert.deepEqual(tiesOf(A, [open], [A, C]), [], 'the one account of the name: no twin to rest on');
    const S1 = acct('s1', 'One'), S2 = acct('s2', 'Two'), X1 = acct('x1', 'Zen', { mergeArchived: true, mergedIntoId: 's1' }), X2 = acct('x2', 'Zen', { mergeArchived: true, mergedIntoId: 's2' });
    assert.deepEqual(tiesOf(S1, [deal('Zen')], [S1, S2, X1, X2]).map((t) => t.others), [[{ id: 's2', name: null }]], 'two survivors of one merged-away name: the other by id');
    assert.equal(openDealHolding(S1, [deal('Zen')], [S1, S2, X1, X2]), null, 'neither holds it');
    assert.deepEqual(tiesOf(S1, [deal('Zen')], [S1, X1]), [], 'one survivor: it holds the deal, no tie');
});

test('RUN 4: a delete an open deal lets go because a twin stands holds the twin first in its batch — both rows locked in id order, the twin by the name it was read by — and a refusal there asks the guard again: the deal\'s words once the twin went, else words of its own; nothing deleted', async () => {
    const held = [];
    const run = async (execute, target = TWIN_1, after = [TWIN_1, TWIN_2]) => {
        let res;
        let refused = false;
        await ask(async (e, c) => (res = await handler(e, c)), 'accounts', {
            method: 'DELETE', qs: { id: target.id },
            execute: (op) => { held.push(op.sql()); const r = execute(op); if (r === 'refuse') { refused = true; throw Object.assign(new Error('division by zero'), { code: '22012' }); } return []; },
            rows: (op) => {
                if (op.table === 'opportunities') return [OPEN];
                if (op.table !== 'accounts') return [];
                if (op.kind === 'delete') return [{ ...target, createdAtText: null }];
                if (op.kind === 'update') return [];
                return op.kind === 'select' && op.fields && 'mergedIntoId' in op.fields ? (refused ? after : [TWIN_1, TWIN_2]) : [target];
            },
        }, 'Admin');
        let body = null;
        try { body = JSON.parse(res?.body); } catch { /* none */ }
        return { status: res?.statusCode, body, ops: [...G.ops] };
    };
    const ok = await run(() => null);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const tie = held.find((q) => /\bl\.id = /.test(q.text));
    assert.ok(tie, 'the batch holds the twin');
    assert.match(tie.text, /^with l as \(select "accounts"\."id" as id, "accounts"\."name" as name from "accounts" where "accounts"\."org_id" = \$1 and "accounts"\."merge_archived" is not true and "accounts"\."id" in \(\$2, \$3\) order by "accounts"\."id" for update\) select 1 \/ \(case when exists \(select 1 from l where \(l\.id = \$4 and l\.name = \$5\)\) then 1 else 0 end\)$/, tie.text);
    assert.deepEqual(tie.params, ['org_a', 'acc_t1', 'acc_t2', 'acc_t2', TWIN_2.name], "this org's rows; the twin as read");
    const batch = ok.ops.find((o) => o.kind === 'batch' && o.list);
    assert.ok(/\bl\.id = /.test(batch.list[1]?.sql().text) && /for update\) select 1 \/ count/.test(batch.list[2]?.sql().text), 'behind the org\'s tree lock (§0.395), before the account\'s own claim');
    held.length = 0;
    const gone = await run((op) => (/\bl\.id = /.test(op.sql().text) ? 'refuse' : null), TWIN_1, [TWIN_1]);
    assert.equal(gone.status, 409, JSON.stringify(gone.body));
    assert.match(gone.body.error, /This account has an open deal \("Port Allen renewal"\)/, 'the twin went: the deal keeps it now');
    assert.ok(!gone.ops.some((o) => o.kind === 'insert') && ok.ops.some((o) => o.kind === 'insert'), 'the batch aborted whole: no audit row of a delete (the one that went wrote one)');
    const renamed = await run((op) => (/\bl\.id = /.test(op.sql().text) ? 'refuse' : null), TWIN_1, [TWIN_1, { ...TWIN_2, id: 'acc_t3' }]);   // the twin it rested on gone, another of the name since: not held, said
    assert.equal(renamed.status, 409, JSON.stringify(renamed.body));
    assert.equal(renamed.body.code, 'stale');
    assert.match(renamed.body.error, /changed while this delete was made — nothing was deleted\. Try again\./);
    const solo = await del(TWIN_1, [TWIN_1, acct('acc_z', 'Zed')], { deals: [{ ...OPEN, stage: 'Closed Won' }] });
    assert.equal(solo.status, 200);
    assert.ok(!solo.ops.some((o) => o.kind === 'execute' && /^with l as /.test(o.sql().text)), 'no tie, no hold');
});

test('RUN 5: the org-wide clear is refused while an open deal with no id names any account of the org as a name is read — case and punctuation aside; a closed one, or another name, lets it go', async () => {
    const clear = async (deals) => {
        let res;
        await ask(async (e, c) => (res = await handler(e, c)), 'accounts', {
            method: 'DELETE', qs: { clear: 'true' },
            rows: (op) => (op.table === 'opportunities' ? deals : op.table === 'accounts' ? (op.kind === 'delete' ? [{ id: 'acc_t1' }] : [TWIN_1, TWIN_2]) : []),
        }, 'Admin');
        return res;
    };
    const held = await clear([{ ...OPEN, account: '  shell — port allen.' }]);
    assert.equal(held.statusCode, 409, held.body);
    assert.match(JSON.parse(held.body).error, /cannot be cleared — "Port Allen renewal" is open/);
    assert.equal((await clear([{ ...OPEN, stage: 'Closed Lost' }])).statusCode, 200);
    assert.equal((await clear([{ ...OPEN, account: 'Somewhere Else' }])).statusCode, 200);
});

test('RUN 3: a delete answering no created date (null) gives an Undo naming none — the Admin\'s restore dated by the column\'s default; the null itself is to_char\'s for a date outside years 1-9999, the itest\'s', async () => {
    const r = await del(TWIN_1, [TWIN_1, TWIN_2], { createdAtText: null });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.deleted.createdAtText, null);
    let res;
    await ask(async (e, c) => (res = await handler(e, c)), 'accounts', { method: 'POST', body: { ...r.body.deleted, restore: true }, rows: (op) => (op.kind === 'insert' ? [TWIN_1] : []) }, 'Admin');
    assert.equal(res.statusCode, 201, res.body);
    const ins = G.ops.find((o) => o.kind === 'insert' && o.table === 'accounts').sql();
    assert.match(ins.text, /"created_at", "org_id", "updated_at"\) values \(.*, default, \$\d+, default\) on conflict/, 'the column\'s default');
});
