// tests/first-sign-in.test.mjs (state §0.295; OPEN_ITEMS §4.2, "Left by §0.294" (c))
// A member's first sign-in: users?me=true links the row their invitation made, or makes one — while the app's lists, asked
// beside it, are answered for a caller with no row here: short, or empty, and read as read. The answer says it happened
// (`joined`), the app reads each list again (tests/list-loads.test.mjs), and a caller with no row is never cached, so the
// second read is answered for the member they now are. The real handlers on the gate matrix's engine, no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { ROOT, ask, load } from './gates/engine.mjs';

const G = globalThis.__gates;
const lib = await import(new URL('netlify/functions/_lib.mjs', ROOT).href);
const ROW = { id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'New Member', email: 'new@test.local', role: 'User', active: true, profile: { status: 'Active' } };
const INVITED = { ...ROW, clerkUserId: null, active: false, profile: { status: 'Invited' } };
const CLERK = { id: 'user_me', firstName: 'New', lastName: 'Member', emailAddresses: [{ emailAddress: 'new@test.local', verification: { status: 'verified' } }] };

// users?me=true, the users table's selects answered in turn (the last for every one after), its writes as given.
const signIn = async (selects, writes = () => [ROW]) => {
    let n = 0, res;
    const users = await load('users');
    G.clerkUser = CLERK;
    const rows = (op) => {
        if (op.table !== 'users') return [];
        if (op.kind !== 'select') return writes(op);
        return selects[Math.min(n++, selects.length - 1)];
    };
    try { await ask(async (e, c) => (res = await users(e, c)), 'users', { method: 'GET', qs: { me: 'true' }, rows }, 'User'); } finally { delete G.clerkUser; }
    return { status: res.statusCode, body: JSON.parse(res.body) };
};

test('users?me=true says a first sign-in: an invited row linked, a row made, one a racing request made — and nothing for a member already here', async () => {
    for (const updatedAt of [undefined, null, 'not a day', new Date('2026-01-05T12:00:00Z'), new Date(Date.now() - 3 * 60 * 1000), new Date(Date.now() + 3 * 60 * 1000)]) {
        const here = await signIn([[{ ...ROW, updatedAt }]]);
        assert.deepEqual([here.status, here.body.user.id, 'joined' in here.body], [200, 'usr_me', false], `a member already here (${updatedAt}): the lists are theirs as answered`);
    }
    // The answer that said so was lost, or overtaken, and the request asked again; or another tab's asked first.
    const again = await signIn([[{ ...ROW, updatedAt: new Date(Date.now() - 30 * 1000) }]]);
    assert.deepEqual([again.status, again.body.joined], [200, true], 'REGRESSION: a join whose answer was lost leaves the lists as answered to no one');
    const linked = await signIn([[], [INVITED]]);
    assert.deepEqual([linked.status, linked.body.user.id, linked.body.joined], [200, 'usr_me', true], 'REGRESSION: an invited member keeps the lists they were answered as no one');
    const made = await signIn([[], [], []]);
    assert.deepEqual([made.status, made.body.user?.id, made.body.joined], [200, 'usr_me', true], 'a row made');
    const raced = await signIn([[], [INVITED], [ROW]], () => { throw new Error('duplicate key'); });
    assert.deepEqual([raced.status, raced.body.user.id, raced.body.joined], [200, 'usr_me', true], 'their row, made meanwhile: the lists were asked before it');
});

test('no row, no joining: another sign-in holds the address, or the row is turned off — refused, not joined', async () => {
    const THEIRS = [{ ...ROW, id: 'usr_other', clerkUserId: 'user_other' }];
    const none = await signIn([[], THEIRS, [], THEIRS], () => []);   // by Clerk id, by address; then again as a row would be made
    // Stopped and told why since §0.406 (Jeff, 15 Dec, Q49: "A") — they were answered no profile, and used the app as a rep of nobody.
    assert.deepEqual([none.status, none.body.code, 'joined' in none.body], [403, 'addressTaken', false], 'another identity holds the address');
    // Moved in §0.407: no Admin changes a joined member's address; a Sync or removing them frees it.
    assert.match(none.body.error, /belongs to another sign-in in this organization\. Ask an Admin of the organization to press “Sync from Clerk”/);
    const off = await signIn([[], [{ ...INVITED, profile: { status: 'Deactivated' } }]], () => [{ ...ROW, active: false, profile: { status: 'Deactivated' } }]);
    assert.deepEqual([off.status, off.body.code, 'joined' in off.body], [403, 'deactivated', false]);
});

test('a caller with no row here is never cached: the next request is answered for the row linked or made since; a row that is there is, for the 30 seconds', async () => {
    lib.invalidateRoster();
    let reads = 0, rows = [];
    G.rows = (op) => { if (op.table === 'users' && op.kind === 'select') { reads += 1; return rows; } return []; };
    const caller = () => lib.resolveCaller('user_joining', 'org_a');
    assert.deepEqual([await caller(), await caller(), reads], [{ id: null, name: null }, { id: null, name: null }, 2], 'REGRESSION: a miss is kept — the lists read again after the link are still nobody\'s');
    rows = [{ ...ROW, clerkUserId: 'user_joining' }];
    assert.deepEqual([await caller(), reads], [{ id: 'usr_me', name: 'New Member' }, 3]);
    rows = [];
    assert.deepEqual([await caller(), reads], [{ id: 'usr_me', name: 'New Member' }, 3], 'a row found is kept');
    assert.deepEqual(await lib.resolveCaller('user_joining', 'org_b'), { id: null, name: null }, 'in its own org alone');
    lib.invalidateRoster('org_a');
    assert.deepEqual([await caller(), reads], [{ id: null, name: null }, 5]);
    lib.invalidateRoster();
});

// ── A member's address (state §0.406; the batch plan's step 59) ─────────────────────────────────────────────────────
// The real handlers over a small roster that reads each statement as drizzle writes it: this org's rows, by the id, the
// sign-in or the address asked (exactly, or by lower()). `clerk` answers each Clerk call by its name.
const ERASURE = { type: 'erasure', status: 'completed', subject: 'Jane Doe <Jane@Example.com>' };
const person = (id, email, more = {}) => ({ id, orgId: 'org_a', clerkUserId: null, name: id, email, role: 'User', active: false, profile: { status: 'Invited' }, ...more });
const joined = (id, email, more = {}) => person(id, email, { clerkUserId: `user_${id}`, active: true, profile: { status: 'Active' }, ...more });
const onRoster = async (f, r, { roster = [], erasures = [], clerk = () => ({ data: [] }), fails = () => false } = {}, role = 'Admin') => {
    const handler = await load(f), wrote = [], calls = [];
    let res, linkedId;
    G.sql = true;
    G.clerkCall = (name, a) => { calls.push([name, a]); return clerk(name, a); };
    const rows = (op) => {
        if (fails(op)) throw new Error('TEST database down');
        if (op.table === 'dsr_queue') { assert.match(op.sql().text, /"org_id" = /); return erasures; }
        if (op.table !== 'users') return [];
        if (op.kind !== 'select') { wrote.push({ kind: op.kind, ...op.given }); if (op.kind === 'update') linkedId = roster.find((u) => op.sql().params.includes(u.id))?.id; return [{ ...roster[0], ...op.given, profile: roster[0]?.profile || {} }]; }   // a write's profile is SQL
        const { text, params } = op.sql(), of = (re) => re.test(text);
        assert.ok(params.includes('org_a'), 'held to the org');
        return roster.filter((u) => (!of(/"clerk_user_id" = /) || params.includes(u.clerkUserId)) && (!of(/"users"\."id" = /) || params.includes(u.id))
            && (!of(/lower\("users"\."email"\) = /) || params.includes(u.email.toLowerCase())) && (!of(/"users"\."email" = /) || params.includes(u.email)));
    };
    try { await ask(async (e, c) => (res = await handler(e, c)), f, { ...r, rows }, role); } finally { delete G.sql; delete G.clerkCall; }
    return { status: res.statusCode, body: JSON.parse(res.body), wrote, linkedId, calls: calls.map(([n]) => n), asked: calls };
};
const signsIn = (email, more = {}) => (name) => (name === 'getUser' ? { id: 'user_me', emailAddresses: [{ emailAddress: email, verification: { status: 'verified' } }], ...more } : { data: [] });
const ME_GET = { method: 'GET', qs: { me: 'true' } };
const invite = (...invites) => ({ method: 'POST', qs: {}, body: { action: 'invite', invites } });
const save = (body, qs = {}) => ({ method: 'PUT', qs, body });

test('an address is one member\'s whatever its capitals: the sign-in links their row, an invitation resends it, a create is refused and stores lower case', async () => {
    const PAT = person('usr_pat', 'Pat@X.test');
    const linked = await onRoster('users', ME_GET, { roster: [PAT], clerk: signsIn('pat@x.test') }, 'User');
    assert.deepEqual([linked.status, linked.body.user.id, linked.wrote.map((w) => w.kind)], [200, 'usr_pat', ['update']], 'REGRESSION: a row stored with capitals is never linked — the person gets a second one');
    const resent = await onRoster('users', invite({ email: 'pat@x.test' }), { roster: [PAT] });
    assert.deepEqual([resent.status, resent.body.invited.map((u) => u.id), resent.wrote.map((w) => w.kind)], [201, ['usr_pat'], ['update']], 'REGRESSION: a second row for the person');
    // An open invitation at an address the app does not mail goes again: it is held, and Clerk sends it (state §0.430).
    assert.equal((await onRoster('users', invite({ email: 'r&d@x.test' }), { roster: [person('usr_rd', 'R&D@x.test')] })).status, 201, 'REGRESSION: a resend refused for the address its row holds');
    // A Manager resends a rep's open invitation; any other member at the address, in any case, is an Admin's.
    assert.equal((await onRoster('users', invite({ email: 'pat@x.test' }), { roster: [PAT] }, 'Manager')).status, 201);
    const held = await onRoster('users', invite({ email: 'pat@x.test' }), { roster: [PAT, joined('usr_old', 'PAT@x.test')] }, 'Manager');
    assert.deepEqual([held.status, held.calls.includes('createOrganizationInvitation')], [400, false]);
    // Two rows at one address (stored before this): the one no sign-in holds yet is theirs.
    const two = await onRoster('users', ME_GET, { roster: [joined('usr_old', 'pat@x.test'), PAT], clerk: signsIn('pat@x.test') }, 'User');
    assert.deepEqual([two.status, two.wrote.length], [200, 1]);
    const both = await onRoster('users', ME_GET, { roster: [PAT, person('usr_low', 'pat@x.test')], clerk: signsIn('pat@x.test') }, 'User');
    assert.equal(both.linkedId, 'usr_low', 'two unlinked: the exact spelling first');
    G.sql = true;   // and a row provisioned elsewhere (ensureRosterRow) reads any case too
    G.rows = (op) => { assert.notEqual(op.kind, 'insert', 'REGRESSION: a second row for the person'); return op.table === 'users' && !/"clerk_user_id" = /.test(op.sql().text) ? [PAT] : []; };
    try { assert.equal((await lib.ensureRosterRow({ clerkUserId: 'user_me', orgId: 'org_a', clerkUser: { id: 'user_me', emailAddresses: [{ emailAddress: 'pat@x.test', verification: { status: 'verified' } }] } })).id, 'usr_pat'); } finally { delete G.sql; delete G.rows; }
    const again = await onRoster('users', { method: 'POST', qs: {}, body: { name: 'P', email: 'pat@x.test' } }, { roster: [PAT] });
    assert.deepEqual([again.status, again.body.field, again.wrote], [409, 'email', []]);
    // A save names another member's address, in any case: refused; their own again is not, though a second row has it.
    // Moved in §0.407: an Admin names an address only for one who has not joined, a member the one Clerk signs them in with.
    const SAM = person('usr_sam', 'sam@x.test'), MINE = { roster: [{ ...SAM, clerkUserId: 'user_me' }, PAT], clerk: signsIn('Pat@x.test') };
    for (const x of [await onRoster('users', save({ id: 'usr_sam', email: 'pat@x.test' }), { roster: [PAT, SAM] }), await onRoster('users', save({ id: 'usr_sam', email: 'PAT@x.test' }, { me: 'true' }), MINE, 'User')]) {
        assert.deepEqual([x.status, x.body.field, /already exists/.test(x.body.error), x.wrote], [409, 'email', true, []], 'REGRESSION: a save makes two members of one address');
    }
    assert.equal((await onRoster('users', save({ id: 'usr_pat', email: 'pat@x.test', title: 'Rep' }), { roster: [PAT, joined('usr_old', 'PAT@x.test')] })).status, 200);
    // Revoke reads the open invitation, never the joined member the same address names.
    const revoked = await onRoster('users', { method: 'POST', qs: {}, body: { action: 'revoke-invite', email: 'pat@x.test' } }, { roster: [joined('usr_old', 'pat@x.test'), PAT] });
    assert.deepEqual([revoked.status, revoked.body.removedRowId], [200, 'usr_pat']);
    const made = await onRoster('users', { method: 'POST', qs: {}, body: { name: 'New One', email: ' New@X.test ' } }, { roster: [PAT] });
    assert.deepEqual([made.status, made.wrote[0].email], [201, 'new@x.test']);
});

test('no member at a completed erasure\'s address (Q48): added, invited, turned on, re-addressed or signing in — refused in words, nothing written or sent; a held address never asked', async () => {
    const erasures = [ERASURE], words = /^jane@example\.com is covered by a completed erasure request/;
    const refused = async (what, r, roster = [], field = 'email', role = 'Admin', clerk = undefined) => {
        const x = await onRoster('users', r, { roster, erasures, ...(clerk ? { clerk } : {}) }, role);
        assert.deepEqual([x.status, x.body.field, x.wrote], [409, field, []], what);
        assert.match(x.body.error, words, what);
        assert.notEqual((await onRoster('users', r, { roster, ...(clerk ? { clerk } : {}) }, role)).status, 409, `${what}: with no erasure it is taken`);
    };
    const ANN = joined('usr_ann', 'ann@x.test'), OFF = joined('usr_jane', 'jane@example.com', { active: false, profile: { status: 'Deactivated' } });
    await refused('a create', { method: 'POST', qs: {}, body: { name: 'Jane', email: 'JANE@example.com' } });
    await refused('a new email', save({ id: 'usr_ann', email: 'jane@example.com' }), [person('usr_ann', 'ann@x.test')]);   // one not joined: a joined member's is Clerk's (§0.407)
    await refused('a new personal email', save({ id: 'usr_ann', personalEmail: 'jane@example.com' }), [ANN], 'personalEmail');
    await refused('a Reactivate', save({ id: 'usr_jane', active: true }), [OFF]);
    await refused('a Reactivate, by the personal email', save({ id: 'usr_ann', active: true }), [{ ...ANN, active: false, profile: { status: 'Deactivated', personalEmail: 'jane@example.com' } }]);
    await refused('their own save', save({ id: 'usr_ann', email: 'jane@example.com' }, { me: 'true' }), [{ ...ANN, clerkUserId: 'user_me' }], 'email', 'User', signsIn('Jane@example.com'));
    for (const [r, access] of [[OFF, false], [joined('usr_jane', 'jane@example.com'), true]]) {   // `active` beside another field turns no one on
        const x = await onRoster('users', save({ id: 'usr_jane', active: true, title: 'Rep' }), { roster: [r], erasures });
        assert.deepEqual([x.status, 'active' in (x.wrote[0] || {}), x.body.user?.active], [200, false, access], 'REGRESSION: a save refused as the Reactivate it is not');
    }
    // The address the row holds already is not asked again, nor an erasure not completed.
    for (const body of [{ id: 'usr_jane', title: 'Rep' }, { id: 'usr_jane', email: 'jane@example.com', active: true, title: 'Rep' }, { id: 'usr_jane', active: false }]) {
        assert.equal((await onRoster('users', save(body), { roster: [OFF], erasures })).status, 200, JSON.stringify(body));
    }
    assert.equal((await onRoster('users', save({ id: 'usr_ann', email: 'jane@example.com' }), { roster: [person('usr_ann', 'ann@x.test')], erasures: [{ ...ERASURE, status: 'in-progress' }] })).status, 200);
    // An invitation, a resend too: refused before Clerk is asked; the other rows go.
    const sent = await onRoster('users', invite({ email: 'Jane@example.com' }, { email: 'new@x.test' }), { roster: [ANN], erasures });
    assert.deepEqual([sent.status, sent.body.errors.map((e) => [e.email, e.maybeSent]), sent.asked.filter(([n]) => n === 'createOrganizationInvitation').map(([, a]) => a.emailAddress)],
        [201, [['jane@example.com', false]], ['new@x.test']]);
    assert.match(sent.body.errors[0].error, words);
    // An invitation sent before the erasure was completed, or a member made in Clerk: signing in adds no one.
    for (const roster of [[person('usr_jane', 'jane@example.com')], []]) {
        const x = await onRoster('users', ME_GET, { roster, erasures, clerk: signsIn('Jane@example.com') }, 'User');
        assert.deepEqual([x.status, x.body.code, x.wrote], [403, 'erased', []]);
        assert.match(x.body.error, /Ask an Admin/);
    }
    // One an Admin added before this rule, on and never signed in: a member's address, not asked again.
    const added = await onRoster('users', ME_GET, { roster: [person('usr_jane', 'jane@example.com', { active: true, profile: {} })], erasures, clerk: signsIn('jane@example.com') }, 'User');
    assert.deepEqual([added.status, added.wrote.map((w) => w.clerkUserId)], [200, ['user_me']]);
    // Not read: nothing is written.
    const down = await onRoster('users', save({ id: 'usr_ann', email: 'other@x.test' }), { roster: [person('usr_ann', 'ann@x.test')], fails: (op) => op.table === 'dsr_queue' });
    assert.deepEqual([down.status, down.wrote], [500, []]);
});

test('each invitation that failed says whether it may have gone out (Q50): Clerk\'s own refusal and a row never asked — no; no answer, a server error, or a row not stored after it — it may', async () => {
    const create = (answer) => (name) => { if (name !== 'createOrganizationInvitation') return { data: [] }; if (answer) throw answer; return { id: 'inv' }; };
    const clerkSays = (status) => Object.assign(new Error('x'), { status, errors: [{ message: 'Clerk says no.' }] });
    const one = async (clerk, more = {}) => { const x = await onRoster('users', invite({ email: 'a@x.test' }), { clerk, ...more }); return [x.status, x.body.errors[0].maybeSent, x.body.errors[0].error.startsWith('Clerk says no.')]; };
    assert.deepEqual(await one(create(clerkSays(422))), [400, false, true]);
    assert.deepEqual(await one(create(clerkSays(500))), [400, true, true]);
    assert.deepEqual(await one(create(new TypeError('fetch failed'))), [400, true, false]);
    assert.deepEqual(await one(create(null), { fails: (op) => op.kind === 'insert' && op.table === 'users' }), [400, true, false], 'Clerk sent it; the row was not stored');
    // The earlier link, revoked for a new one Clerk then refused: said, for it no longer works.
    const twice = await onRoster('users', invite({ email: 'a@x.test' }), { clerk: (name) => {
        if (name === 'getOrganizationInvitationList') return { data: [{ id: 'inv_old', emailAddress: 'a@x.test' }] };
        if (name === 'createOrganizationInvitation') throw Object.assign(new Error('x'), { status: 429, errors: [{ message: 'Too many requests.' }] });
        return { data: [] };
    } });
    assert.deepEqual([twice.calls.includes('revokeOrganizationInvitation'), twice.body.errors], [true, [{ email: 'a@x.test', error: 'Too many requests. Their earlier link no longer works.', maybeSent: false }]], 'REGRESSION: a refused resend hides that the link it withdrew is dead');
    // A read that fails under one row refuses that row; the invitations sent before it are said.
    let made = false;
    const part = await onRoster('users', invite({ email: 'a@x.test' }, { email: 'b@x.test' }), {
        clerk: (name) => { if (name === 'createOrganizationInvitation') made = true; return { id: 'inv', data: [] }; },
        fails: (op) => made && op.table === 'users' && op.kind === 'select' && op.sql().params.includes('b@x.test'),
    }, 'Manager');
    assert.deepEqual([part.status, part.body.invited?.length, part.body.errors?.map((e) => [e.email, e.maybeSent])], [201, 1, [['b@x.test', false]]], 'REGRESSION: a bare 500 over invitations that went out');
    // Rows refused before Clerk is asked — an entry that is no object, an email that is no text — each said, none a 500, whoever asks.
    for (const role of ['Admin', 'Manager']) {
        const x = await onRoster('users', invite({ email: 'ok@x.test' }, null, 7, { email: 5 }, { email: 'b@x.test', expiresInDays: 5 }, { email: 'c@x.test', teamId: 'team_none' }), {}, role);
        const list = await onRoster('users', invite({ email: 'a@x.test, b@x.test' }), {}, role);   // no one address (state §0.430)
        assert.deepEqual([list.status, list.body.errors.length, /one email address/.test(list.body.errors[0].error), list.wrote, list.calls.includes('createOrganizationInvitation')], [400, 1, true, [], false]);
        assert.deepEqual([x.status, x.body.invited.length, x.body.errors.map((e) => [e.email, e.maybeSent])], [201, 1, [['', false], ['', false], ['', false], ['b@x.test', false], ['c@x.test', false]]]);
        for (const body of ['null', '[]', '7']) assert.deepEqual([(await onRoster('users', { method: 'POST', qs: {}, body }, {}, role)).status], [400], body);
    }
});

test('a member with no name in Clerk is named by their address\'s front part, numbered when taken', async () => {
    const named = async (roster, more) => (await onRoster('users', ME_GET, { roster, clerk: signsIn('Pat@x.test', more) }, 'User')).wrote[0].name;
    assert.deepEqual([await named([]), await named([joined('u1', 'o@x.test', { name: 'pat' })]), await named([], { firstName: 'Pat', lastName: 'Lee' })], ['pat', 'pat (2)', 'Pat Lee'], 'REGRESSION: the whole address stands in every picker');
});

test('users-sync: a numbered name is no drift, Clerk\'s metadata fills no territory, and no member is made at an erased address', async () => {
    const people = { user_a: ['Pat', 'Smith', 'a@x.test'], user_b: ['Pat', 'Smith', 'b@x.test'], user_c: ['Cy', 'New', 'c@x.test'], user_j: ['Jane', 'Doe', 'jane@example.com'], user_n: ['Nia', 'New', 'n@x.test'] };
    const clerk = (name, a) => {
        if (name === 'getOrganizationMembershipList') return { data: Object.keys(people).map((userId) => ({ id: `m_${userId}`, publicUserData: { userId } })) };
        const [firstName, lastName, email] = people[a];
        return { id: a, firstName, lastName, emailAddresses: [{ emailAddress: email, verification: { status: 'verified' } }], publicMetadata: { territory: 'Another org\'s', team: 'East' } };
    };
    const roster = [joined('usr_a', 'a@x.test', { clerkUserId: 'user_a', name: 'Pat Smith' }), joined('usr_b', 'b@x.test', { clerkUserId: 'user_b', name: 'Pat Smith (2)' }), joined('usr_c', 'C@x.test', { clerkUserId: 'user_c', name: 'Cyrus New' })];
    const x = await onRoster('users-sync', { method: 'POST', qs: {} }, { roster, erasures: [ERASURE], clerk });
    assert.equal(x.status, 200);
    assert.deepEqual(x.body.nameDrift.map((d) => d.dbName), ['Cyrus New'], 'REGRESSION: every numbered member reads as drift on every sync');
    assert.deepEqual([x.body.created.map((c) => c.email), x.body.skipped], [['n@x.test'], [{ reason: 'erased address', email: 'jane@example.com' }]]);
    assert.deepEqual(x.wrote.map(({ updatedAt, id, ...w }) => w), [{ kind: 'update', email: 'c@x.test' },
        { kind: 'insert', clerkUserId: 'user_n', orgId: 'org_a', name: 'Nia New', email: 'n@x.test', role: 'User', active: true, profile: { status: 'Active', userType: 'User' } }], 'REGRESSION: a territory of another org\'s');
    const moved = await onRoster('users-sync', { method: 'POST', qs: {} }, { roster: [joined('usr_j', 'j@x.test', { clerkUserId: 'user_j', name: 'Jane Doe' })], erasures: [ERASURE], clerk });
    assert.ok(!moved.wrote.some((w) => w.kind === 'update'), 'a member\'s address does not follow Clerk to an erased one');
    assert.deepEqual(moved.body.skipped, [{ reason: 'erased address change', email: 'jane@example.com', name: 'Jane Doe' }], 'and the sync says whose, never as left out');
    // Nor to one another member here holds: the write failed the whole sync.
    const clash = await onRoster('users-sync', { method: 'POST', qs: {} }, { roster: [joined('usr_a', 'old@x.test', { clerkUserId: 'user_a', name: 'Pat Smith' }), joined('usr_o', 'a@x.test', { clerkUserId: 'user_gone', name: 'Olu' })], clerk });
    assert.deepEqual([clash.status, clash.wrote.some((w) => w.kind === 'update'), clash.body.skipped], [200, false, [{ reason: 'taken address change', email: 'a@x.test', name: 'Pat Smith' }]]);
    const held = await onRoster('users-sync', { method: 'POST', qs: {} }, { roster: [joined('usr_j', 'Jane@Example.com', { clerkUserId: 'user_j', name: 'Jane Doe' })], erasures: [ERASURE], clerk });
    assert.deepEqual([held.body.skipped, held.wrote.find((w) => w.kind === 'update')?.email], [[], 'jane@example.com'], 'the address they hold, but for its capitals');
    // An open invitation is accepted by its person's first load: linked here it stayed off, and they were refused as turned off.
    for (const qs of [{}, { check: 'true' }]) {
        const open = await onRoster('users-sync', { method: 'POST', qs }, { roster: [person('usr_n', 'n@x.test', { name: 'Nia New' })], clerk: (name, a) => (name === 'getOrganizationMembershipList' ? { data: [{ id: 'm', publicUserData: { userId: 'user_n' } }] } : clerk(name, a)) });
        assert.deepEqual([open.status, open.wrote, open.body.counts.updated, open.body.counts.dbOnly], [200, [], 0, 0], 'REGRESSION: a sync before an invited member\'s first load locks them out');
    }
});

test('a person\'s address is the primary Clerk names, or another they have verified that an invitation went to — never the first in the list — RUN', async () => {
    const at = (primary, second = 'verified') => (name) => (name === 'getUser' ? { id: 'user_me', primaryEmailAddressId: primary, emailAddresses: [{ id: 'e1', emailAddress: 'jane@example.com', verification: { status: 'verified' } }, { id: 'e2', emailAddress: 'Jane@New.test', verification: { status: second } }] } : { data: [] });
    const INV = person('usr_j', 'jane@new.test', { role: 'Manager' });
    for (const [what, primary, more, roster] of [['an erasure at the other address', 'e2', { erasures: [ERASURE] }, [INV]], ['another member at the other address', 'e2', {}, [joined('usr_o', 'jane@example.com'), INV]], ['invited at the second address', 'e1', {}, [INV]]]) {
        const x = await onRoster('users', ME_GET, { roster, ...more, clerk: at(primary) }, 'User');
        assert.deepEqual([x.status, x.wrote.map((w) => [w.kind, w.clerkUserId, w.role]), x.linkedId], [200, [['update', 'user_me', 'Manager']], 'usr_j'], `REGRESSION: ${what}`);
    }
    const covered = await onRoster('users', ME_GET, { roster: [person('usr_j', 'jane@example.com')], erasures: [ERASURE], clerk: at('e2') }, 'User');
    assert.deepEqual([covered.status, covered.body.code, covered.wrote], [403, 'erased', []], 'the address the invitation went to is the one asked');
    const unproven = await onRoster('users', ME_GET, { roster: [INV], clerk: at('e1', 'unverified') }, 'User');
    assert.ok(!unproven.wrote.some((w) => w.kind === 'update'), 'REGRESSION: an address nobody proved takes the invitation made to it');
    const only = await onRoster('users', ME_GET, { roster: [INV], clerk: (name) => (name === 'getUser' ? { id: 'user_me', primaryEmailAddressId: null, emailAddresses: [{ id: 'e1', emailAddress: 'jane@new.test', verification: { status: 'unverified' } }] } : { data: [] }) }, 'User');
    assert.ok(!only.wrote.some((w) => w.kind === 'update'), 'REGRESSION: the only address in the list, never verified, takes it');
    const sync = (roster) => onRoster('users-sync', { method: 'POST', qs: {} }, { roster, clerk: (name) => (name === 'getOrganizationMembershipList' ? { data: [{ id: 'm', publicUserData: { userId: 'user_me' } }] } : at('e2')('getUser')) });
    assert.deepEqual((await sync([])).wrote.map((w) => w.email), ['jane@new.test']);
    assert.deepEqual((await sync([person('usr_j', 'jane@example.com', { active: true, profile: {} })])).wrote.map((w) => [w.kind, w.clerkUserId]), [['update', 'user_me']], 'an unlinked row at another address of theirs is theirs');
});

test('the invitations\' audit rows go to the org\'s stream ten at a time as they are sent: a batch cut short has sent its own — RUN', async () => {
    const { encrypt } = await import(new URL('netlify/functions/crypto.mjs', ROOT).href);
    const { invalidateAuditStream } = await import(new URL('netlify/functions/_auditStream.mjs', ROOT).href);
    const key = process.env.SETTINGS_ENCRYPTION_KEY; process.env.SETTINGS_ENCRYPTION_KEY = 'a'.repeat(64);
    const dest = { id: 'asd_1', orgId: 'org_a', name: 'D', url: 'https://intake.example.com/v1', fmt: 'JSON', secret: encrypt('ast_' + 'a'.repeat(48)), paused: false, failures: 0, deliveredCount: 0 };
    const posts = [], before = [];
    invalidateAuditStream('org_a');
    G.outbound = (u, init) => { posts.push(JSON.parse(init.body)); return { outcome: 'answered', status: 200 }; };
    const handler = await load('users');
    G.clerkCall = async (name) => { if (name === 'createOrganizationInvitation') before.push(posts.length); return { id: 'inv', data: [] }; };
    let res;
    try {
        await ask(async (e, c) => (res = await handler(e, c)), 'users', { ...invite(...Array.from({ length: 12 }, (_, i) => ({ email: `p${i}@x.test` }))), rows: (op) => (op.table === 'audit_stream_destinations' && op.kind === 'select' ? [dest] : op.kind === 'insert' ? [op.given] : []) }, 'Admin');
    } finally { G.outbound = null; delete G.clerkCall; if (key === undefined) delete process.env.SETTINGS_ENCRYPTION_KEY; else process.env.SETTINGS_ENCRYPTION_KEY = key; invalidateAuditStream('org_a'); }
    assert.equal(res.statusCode, 201);
    assert.deepEqual([before[9], before[10], posts.length], [0, 10, 12], 'REGRESSION: a batch that runs out of time has told the stream nothing');
});

test('every script parses: one no test loads broke unseen (state §0.406)', () => {
    for (const f of readdirSync(new URL('scripts/', ROOT)).filter((n) => n.endsWith('.mjs'))) {
        const r = spawnSync(process.execPath, ['--check', fileURLToPath(new URL(`scripts/${f}`, ROOT))], { encoding: 'utf8' });   // parses it, runs nothing
        assert.equal(r.status, 0, `${f}: ${r.stderr}`);
    }
});
