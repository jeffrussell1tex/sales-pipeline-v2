// move-answer.test.mjs — PLAN step 46 part 2 (state §0.384; OPEN_ITEMS "Left by §0.298" (d)): an account move answers only
// what its caller may read. The move re-tiers the accounts below the moved one and lifts the deals off any it made a site,
// whoever owns them — written all the same — but hands back the accounts by the accounts read rule and the deals by the
// deals read rule (accounts.mjs moveSeenBy). Before, a rep's move answered a colleague's account and deals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ask, load } from './gates/engine.mjs';

const G = globalThis.__gates;
const handler = await load('accounts');
const userId = 'user_mv1';
const users = [
    { id: 'usr_mv1', clerkUserId: userId, orgId: 'org_a', name: 'Me Rep', email: 'me@example.com', role: 'User', active: true },
    { id: 'usr_other', clerkUserId: 'user_other', orgId: 'org_a', name: 'Other Rep', email: 'o@example.com', role: 'User', active: true },
];
const row = (id, name, more = {}) => ({ id, orgId: 'org_a', name, parentAccountId: null, accountTier: 'account', mergeArchived: false, mergedIntoId: null, ownerId: null, accountOwner: null, ...more });
const P = row('acc_p', 'Parent Co');
const X = row('acc_x', 'Moved Co', { ownerId: 'usr_mv1', accountOwner: 'Me Rep' });
const C = row('acc_c', 'Their Unit', { parentAccountId: 'acc_x', accountTier: 'business_unit', ownerId: 'usr_other', accountOwner: 'Other Rep' });
const D = row('acc_d', 'Open Unit', { parentAccountId: 'acc_x', accountTier: 'business_unit' });
const E = row('acc_e', 'My Unit', { parentAccountId: 'acc_x', accountTier: 'business_unit', ownerId: 'usr_mv1', accountOwner: 'Me Rep' });
const lifted = (id, ownerId, salesRep, site) => ({ id, accountId: 'acc_x', account: 'Moved Co', site, ownerId, salesRep });

const move = async (role, { tier = 'business_unit', tree = [P, X, C, D, E], unassignedOn = false } = {}) => {
    let res;
    let lifts = 0;
    await ask(async (e, c) => (res = await handler(e, c)), 'accounts', {
        method: 'PUT', userId, body: { id: 'acc_x', parentAccountId: 'acc_p', accountTier: tier },
        rows: (op) => {
            if (op.table === 'users') return users;
            if (op.table === 'settings') return unassignedOn ? [{ orgId: 'org_a', extra: { unassignedDealsVisibleToReps: true } }] : [];
            if (op.table === 'opportunities' && op.kind === 'update')   // the first unit made a site holds the three deals, the second none
                return lifts++ ? [] : [lifted('opp_mine', 'usr_mv1', 'Me Rep', 'Their Unit'), lifted('opp_theirs', 'usr_other', 'Other Rep', 'Their Unit'), lifted('opp_open', null, null, 'Their Unit')];
            if (op.table !== 'accounts') return [];
            if (op.kind === 'update' && 'parentAccountId' in op.given) return [{ ...X, parentAccountId: 'acc_p', accountTier: tier }];   // the save's own (an update since §0.419)
            if (op.kind === 'update') return [];
            return op.fields && 'parentAccountId' in op.fields ? tree : [X];   // the org's tree, else the account as stored
        },
    }, role);
    let body = null;
    try { body = JSON.parse(res?.body); } catch { /* none */ }
    return { status: res?.statusCode, body, ops: [...G.ops] };
};

test('RUN: a rep\'s move answers her own and the unassigned accounts it re-tiered, and only the lifted deals she may read; an Admin\'s answers all — the writes the same either way', async () => {
    const rep = await move('User');
    assert.equal(rep.status, 200, JSON.stringify(rep.body));
    assert.deepEqual(rep.body.retiered.map((r) => [r.id, r.accountTier]), [['acc_d', 'site'], ['acc_e', 'site']], "the unassigned unit's and her own unit's new tiers — never another rep's");
    assert.deepEqual(rep.body.liftedDeals.map((d) => d.id), ['opp_mine'], "her own deal — never another rep's, nor an unassigned one the Admin's switch withholds");
    assert.deepEqual(Object.keys(rep.body.liftedDeals[0]).sort(), ['account', 'accountId', 'id', 'site'], 'the fields the screen takes, no owner');
    assert.equal(rep.body.renamed, false, 'a move alone renames nothing');
    const tierWrites = (ops) => ops.filter((o) => o.kind === 'update' && o.table === 'accounts' && !('parentAccountId' in o.given)).length;
    const dealWrites = (ops) => ops.filter((o) => o.kind === 'update' && o.table === 'opportunities').length;
    const admin = await move('Admin');
    assert.equal(admin.status, 200, JSON.stringify(admin.body));
    assert.deepEqual(admin.body.retiered.map((r) => r.id).sort(), ['acc_c', 'acc_d', 'acc_e']);
    assert.deepEqual(admin.body.liftedDeals.map((d) => d.id), ['opp_mine', 'opp_theirs', 'opp_open']);
    assert.deepEqual([tierWrites(rep.ops), dealWrites(rep.ops)], [tierWrites(admin.ops), dealWrites(admin.ops)], 'what is written is the same: only the answer is the caller\'s');
    assert.deepEqual([tierWrites(rep.ops), dealWrites(rep.ops)], [1, 3], 'the three units re-tiered (one update a tier) and the deals of each made a site lifted');
});

test('RUN: the moved account itself made a site — nothing re-tiered, its deals lifted — answers a rep only the deals she may read; with the Admin\'s switch on, the unassigned one too', async () => {
    const lone = { tier: 'site', tree: [P, X] };
    const rep = await move('User', lone);
    assert.equal(rep.status, 200, JSON.stringify(rep.body));
    assert.deepEqual(rep.body.retiered, [], 'the moved account is not among the re-tiered');
    assert.deepEqual(rep.body.liftedDeals.map((d) => d.id), ['opp_mine']);
    const open = await move('User', { ...lone, unassignedOn: true });
    assert.deepEqual(open.body.liftedDeals.map((d) => d.id), ['opp_mine', 'opp_open'], 'unassigned deals shown to reps: the unassigned one answered, never another rep\'s');
    const admin = await move('Admin', lone);
    assert.deepEqual(admin.body.liftedDeals.map((d) => d.id), ['opp_mine', 'opp_theirs', 'opp_open']);
});
