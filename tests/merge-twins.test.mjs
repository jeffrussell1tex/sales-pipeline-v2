// tests/merge-twins.test.mjs
//
// State §0.380, guide §18b194 — two accounts of one name in a merge's words (the batch plan's step 44 part 3; Jeff, 15 Dec,
// ANSWERS-2 Q24: "A"; 20 Dec: "Keep fixing items that you can").
//
// A refusal naming two records of one name, one level and one parent read them alike — “Kid” (unit of “Plant”) and “Kid”
// (unit of “Plant”) — so nobody could tell which to move. And the merge window's summary named the pair by their names
// alone: two accounts called “Shell” read "moves … linked to “Shell” to “Shell”". Now such twins are told apart by their
// owners' names now, else by their place among them by id, as Activity History numbers them (recordChoices.js); the
// summary tags the two as their cards are tagged. The server reads its members for the words only when it refuses, and a
// failed read gives the numbers — never a 500.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { namesApart, mergePlacement } from '../src/utils/accountParent.js';
import { mergeWarning, summaryNames } from '../src/utils/mergeWindow.js';
import { rosterById } from '../src/utils/recordOwner.js';

const A = (id, name, parentAccountId, accountTier, more = {}) => ({ id, orgId: 'org_a', name, parentAccountId, accountTier, mergeArchived: false, ...more });
const KAREN = { id: 'usr_karen', name: 'Karen Rep', clerkUserId: 'user_karen', email: 'karen@itest.invalid' };
const LEE = { id: 'usr_lee', name: 'Lee Rep', clerkUserId: 'user_lee', email: 'lee@itest.invalid' };
const roster = rosterById([KAREN, LEE]);
const PLANT = A('p', 'Plant', null, 'account');

test('MT1 namesApart: twins of one name, level and parent read apart by their owners now, else by their place among them by id', () => {
    const k1 = A('k1', 'Kid', 'p', 'business_unit', { ownerId: 'usr_karen', accountOwner: 'Old Name' });
    const k2 = A('k2', 'kid ', 'p', 'business_unit');
    const byId = new Map([PLANT, k1, k2].map((a) => [a.id, a]));
    // The owner by id, by their name now (the stored name a label only); none reads unassigned.
    assert.deepEqual([k1, k2].map(namesApart([k1, k2], byId, { roster })), ['“Kid” (unit of “Plant”, owned by Karen Rep)', '“kid” (unit of “Plant”, unassigned)']);
    // A former member: the name stored, said so; a name typed for no member, said so.
    const gone = { ...k2, ownerId: 'usr_gone', accountOwner: 'Pat' }, typed = { ...k2, accountOwner: 'Sam' };
    assert.equal(namesApart([k1, gone], byId, { roster })(gone), '“kid” (unit of “Plant”, owned by Pat (former member))');
    assert.equal(namesApart([k1, typed], byId, { roster })(typed), '“kid” (unit of “Plant”, owned by Sam (not a member))');
    // One owner: the owner and the place among them, by id — whatever order the list holds them in.
    const k3 = { ...k2, id: 'k0', ownerId: 'usr_karen' };
    const both = (list) => list.map(namesApart(list, byId, { roster }));
    assert.deepEqual(both([k1, k3]), ['“Kid” (unit of “Plant”, owned by Karen Rep, 2 of 2 of this name)', '“kid” (unit of “Plant”, owned by Karen Rep, 1 of 2 of this name)']);
    assert.deepEqual(both([k3, k1]), ['“kid” (unit of “Plant”, owned by Karen Rep, 1 of 2 of this name)', '“Kid” (unit of “Plant”, owned by Karen Rep, 2 of 2 of this name)']);
    // Two members of one name read alike: the number, never two lines that say the same.
    const twinNames = rosterById([KAREN, { ...LEE, name: 'Karen Rep' }]);
    const k4 = { ...k2, ownerId: 'usr_lee' };
    assert.deepEqual([k1, k4].map(namesApart([k1, k4], byId, { roster: twinNames })), ['“Kid” (unit of “Plant”, owned by Karen Rep, 1 of 2 of this name)', '“kid” (unit of “Plant”, owned by Karen Rep, 2 of 2 of this name)']);
    // Two names under one parent: each pair numbered among its own name, never all four as one.
    const dock = [A('d1', 'Dock', 'p', 'business_unit'), A('d2', 'Dock', 'p', 'business_unit')];
    const four = [k1, k2, ...dock];
    assert.deepEqual(four.map(namesApart(four, byId)), ['“Kid” (unit of “Plant”, 1 of 2 of this name)', '“kid” (unit of “Plant”, 2 of 2 of this name)', '“Dock” (unit of “Plant”, 1 of 2 of this name)', '“Dock” (unit of “Plant”, 2 of 2 of this name)']);
    // Three: the one owned apart by its owner alone, the other two numbered among themselves.
    const k5 = { ...k2, id: 'k5', ownerId: 'usr_karen' };
    assert.deepEqual([k1, k2, k5].map(namesApart([k1, k2, k5], byId, { roster })), ['“Kid” (unit of “Plant”, owned by Karen Rep, 1 of 2 of this name)', '“kid” (unit of “Plant”, unassigned)', '“kid” (unit of “Plant”, owned by Karen Rep, 2 of 2 of this name)']);
    // No roster read: the number alone — no owner said that might be wrong.
    assert.deepEqual([k1, k2].map(namesApart([k1, k2], byId)), ['“Kid” (unit of “Plant”, 1 of 2 of this name)', '“kid” (unit of “Plant”, 2 of 2 of this name)']);
    // As before: told apart by a tag, a level or a place, no owner said; one name alone, its name.
    const site = A('s', 'Kid', 'p', 'site', { ownerId: 'usr_karen' }), top = A('t', 'Kid', null, 'business_unit', { ownerId: 'usr_lee' });
    assert.deepEqual([k1, site].map(namesApart([k1, site], byId, { roster })), ['“Kid” (business unit)', '“Kid” (site)']);
    assert.deepEqual([k1, top].map(namesApart([k1, top], byId, { roster })), ['“Kid” (unit of “Plant”)', '“Kid” (top level)']);
    assert.deepEqual([k1, k2].map(namesApart([k1, k2], byId, { roster, survivorId: 'k1', archivedId: 'k2' })), ['“Kid” (survivor)', '“kid” (archive)']);
    assert.equal(namesApart([k1, PLANT], byId, { roster })(k1), '“Kid”');
    // A twin of a tagged record alone reads by its place, as before: the tags already tell the three apart.
    assert.equal(namesApart([k1, k2], byId, { roster, survivorId: 'k1' })(k2), '“kid” (unit of “Plant”)');
});

// Merging a site into the account two twin units stand under: refused, the two named apart.
const SITE = A('y', 'Shell', null, 'site', { ownerId: 'usr_lee', createdAt: '2025-01-01' });
const ARCH = A('x', 'shell', null, 'account', { createdAt: '2026-01-01' });
const KIDS = [A('k1', 'Kid', 'x', 'business_unit', { ownerId: 'usr_karen' }), A('k2', 'Kid', 'x', 'business_unit')];
const TREE = [SITE, ARCH, ...KIDS];
const OWNED = '“Shell” (survivor) is a site — a site can\'t have accounts under it, and “Kid” (unit of “shell”, owned by Karen Rep) and “Kid” (unit of “shell”, unassigned) stand under “shell” (archive). Move them first.';
const NUMBERED = '“Shell” (survivor) is a site — a site can\'t have accounts under it, and “Kid” (unit of “shell”, 1 of 2 of this name) and “Kid” (unit of “shell”, 2 of 2 of this name) stand under “shell” (archive). Move them first.';

test('MT2 a refusal and the window\'s warning name twins by their owners; with no roster read, by their numbers', () => {
    assert.equal(mergePlacement(TREE, { survivorId: 'y', archivedId: 'x', roster })?.error, OWNED);
    assert.equal(mergePlacement(TREE, { survivorId: 'y', archivedId: 'x' })?.error, NUMBERED);
    assert.equal(mergeWarning(TREE, SITE, ARCH, { roster })?.words, OWNED);
    assert.equal(mergeWarning(TREE, SITE, ARCH)?.words, NUMBERED);
    // The chain refusal too: two of one name in a loop's words.
    const loop = [A('a', 'Kid', 'm1', 'site', { ownerId: 'usr_karen' }), A('m1', 'Mid', 'm2', 'business_unit'), A('m2', 'Kid', 'b', 'business_unit'), A('b', 'Kid', null, 'account')];
    assert.match(mergePlacement(loop, { survivorId: 'a', archivedId: 'b', roster })?.error || '', /^“Kid” \(survivor\) stands under “Mid”, which stands under “Kid” \(business unit\), which stands under “Kid” \(archive\)/);
    // Twins inside the chain (rows stored before the rule): one level, parents of one name — their owners tell them apart.
    const deep = [A('a', 'Kid', 'm1', 'site'), A('m1', 'Mid', 'm2', 'business_unit'), A('m2', 'Kid', 'm3', 'business_unit', { ownerId: 'usr_karen' }), A('m3', 'Kid', 'b', 'business_unit'), A('b', 'Kid', null, 'account')];
    assert.equal(mergePlacement(deep, { survivorId: 'a', archivedId: 'b', roster })?.error, '“Kid” (survivor) stands under “Mid”, which stands under “Kid” (unit of “Kid”, owned by Karen Rep), which stands under “Kid” (unit of “Kid”, unassigned), which stands under “Kid” (archive) — move “Kid” (survivor) first.');
});

test('MT3 the summary names the two merged as their cards are tagged where they read alike, by the name the survivor will have', () => {
    assert.deepEqual(summaryNames({ id: 'x', name: 'Acme Co' }, { id: 'y', name: 'Acme' }, 'Acme'), { from: '“Acme Co”', to: '“Acme”' });
    assert.deepEqual(summaryNames({ id: 'x', name: 'shell ' }, { id: 'y', name: 'Shell' }, 'Shell'), { from: '“shell” (archive)', to: '“Shell” (survivor)' });
    // The record merged away's name picked: the survivor takes it, and the two read alike.
    assert.deepEqual(summaryNames({ id: 'x', name: 'Shell' }, { id: 'y', name: 'Shell Oil' }, 'Shell'), { from: '“Shell” (archive)', to: '“Shell” (survivor)' });
    assert.deepEqual(summaryNames({ id: 'x', name: '  ' }, { id: 'y', name: '' }, ''), { from: 'the record merged away', to: 'the survivor' });
});

// ── The window, mounted ───────────────────────────────────────────────────────────────────────────────
let built;
const app = () => (built ??= bundleOf(`export { default as MergeReviewModal } from './src/components/modals/MergeReviewModal.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';`));
// The site holds more, so the window opens on it as the survivor (its default: the richer record).
const ACTS = [1, 2, 3].map((n) => ({ id: `act${n}`, accountId: 'y', type: 'Call' }));
const LOADS = (users) => Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'settings', 'profile'].map((n) => [n, { read: n !== 'users' || users, error: false }]));
const windowOn = ({ usersRead = true, accounts = TREE } = {}) => {
    page();
    const { MergeReviewModal, AppProvider, setRequestOrg } = app(), none = () => {};
    setRequestOrg('org_a');
    return mount(() => createElement(AppProvider, { value: {
        mergeModal: { aId: 'y', bId: 'x' }, setMergeModal: none, accounts, opportunities: [], contacts: [], activities: ACTS, tasks: [],
        handleMerge: none, mergeSaving: false, mergeError: null, setMergeError: none, escapeBlocked: () => false,
        settings: { users: [KAREN, LEE] }, loads: LOADS(usersRead), activeOrgId: 'org_a',
    } }, createElement(MergeReviewModal)));
};

test('MT4 the merge window: its summary tags a pair of one name; its warning names twin units by their owners, by their numbers while the team is unread', async () => {
    const screen = windowOn();
    await settled(screen.turns(2));
    const text = screen.text().replace(/\s+([,.])/g, '$1');   // the text joins its nodes with spaces
    assert.ok(text.includes('linked to “shell” (archive) to “Shell” (survivor), each taking that name'), 'the summary tags the two');
    assert.ok(text.includes('Then “shell” (archive) is archived.'));
    assert.ok(text.includes('“Shell” (survivor) is a site, so the opportunities from “shell” (archive) go up'));
    assert.ok(text.includes(OWNED), 'the warning in the server\'s words, the twins by their owners');
    assert.ok(!text.includes('to “Shell”, each') && !text.includes('Then “shell” is archived'), 'never the bare pair');
    const unread = windowOn({ usersRead: false });
    await settled(unread.turns(2));
    assert.ok(unread.text().replace(/\s+([,.])/g, '$1').includes(NUMBERED), 'the team unread: no owner said, the numbers');
    // The record merged away's name picked: the summary names the survivor by the name it will have, the pair tagged.
    const pick = windowOn({ accounts: [A('y', 'Shell Oil', null, 'account'), A('x', 'Shell', null, 'account')] });
    await settled(pick.turns(2));
    const words = () => pick.text().replace(/\s+([,.])/g, '$1');
    assert.ok(words().includes('linked to “Shell” to “Shell Oil”, each taking that name'), 'two names: no tags');
    pick.press(pick.one((n) => n.type === 'label' && pick.textOf(n) === 'Shell', 'the archive\'s name'));
    await settled(pick.turns(2));
    assert.ok(words().includes('linked to “Shell” (archive) to “Shell” (survivor), each taking that name'), 'the name the survivor will have, the pair tagged');
});

// ── The server ────────────────────────────────────────────────────────────────────────────────────────
const G = globalThis.__gates;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');
const isMemberRead = (op) => op.table === 'users' && !!op.fields && Object.keys(op.fields).sort().join() === 'clerkUserId,email,id,name';
const isTree = (op) => op.table === 'accounts' && !!op.fields && Object.keys(op.fields).sort().join() === 'accountOwner,accountTier,id,mergeArchived,name,ownerId,parentAccountId';
const mergeRun = async ({ tree = TREE, members = () => [KAREN, LEE] } = {}) => {
    invalidateRoster();
    let pair = 0;
    Object.assign(G, { ops: [], sql: false, execute: null, auth: { userId: 'user_me', orgId: 'org_a', userRole: 'Admin', managedReps: [], error: null }, rows: (op) => {
        if (op.table === 'users') return isMemberRead(op) ? members() : [{ id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Me', role: 'Admin', active: true }];
        if (op.table !== 'accounts') return [];
        if (isTree(op)) return tree;
        if (op.kind === 'select' && pair < 2) return [tree.find((a) => a.id === (pair++ === 0 ? 'y' : 'x'))];
        return [];
    } });
    const r = await (await load('merge'))({ httpMethod: 'POST', headers: {}, queryStringParameters: {}, body: JSON.stringify({ entityType: 'account', survivorId: 'y', archivedId: 'x' }) }, {});
    return { status: r.statusCode, body: JSON.parse(r.body), memberReads: G.ops.filter(isMemberRead).length, wrote: G.ops.some((o) => ['insert', 'update', 'delete', 'batch'].includes(o.kind)) };
};

test('MT5 the server: a refusal names twins by their owners, read in this org; a failed member read gives the numbers, never a 500; a merge not refused reads no members for words', async () => {
    const owned = await mergeRun();
    assert.deepEqual([owned.status, owned.body.error, owned.memberReads, owned.wrote], [409, OWNED, 1, false]);
    const failed = await mergeRun({ members: () => { throw new Error('the read failed'); } });
    assert.deepEqual([failed.status, failed.body.error, failed.wrote], [409, NUMBERED, false]);
    // No refusal for its place: the merge goes on without the members' words (what it answers next is the rest of its path).
    const fine = await mergeRun({ tree: [A('y', 'Shell', null, 'account'), A('x', 'Shell Co', null, 'account')] });
    assert.equal(fine.memberReads, 0);
    assert.notEqual(fine.body.error, OWNED);
});
