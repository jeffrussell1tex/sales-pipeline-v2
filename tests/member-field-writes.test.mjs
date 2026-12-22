// tests/member-field-writes.test.mjs
//
// A member's save writes only what it changes, over the row as it stands when the write lands (state §0.406; plan step
// 59 — Jeff, 15 Dec, Q10: "A"). Every save read the member, then wrote the whole row back: a Pin, a Deactivate, a role or
// a quota landing in between was put back as read. This suite RUNS users.mjs and user-role.mjs on the gate engine over a
// small roster of two orgs that applies each statement — its rows by the ids, the org and the Clerk id its SQL names, its
// profile keys merged as the SQL merges them — so a save can land between another's read and its write. What the SQL does
// to real rows runs against the test database in tests/integration/member-field-writes.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ask, load, ROOT } from './gates/engine.mjs';

const G = globalThis.__gates;
G.sql = true;   // each statement rendered as drizzle writes it
const users = await load('users');
const userRole = await load('user-role');
const { profileWith } = await import(new URL('netlify/functions/_lib.mjs', ROOT).href);
const { users: usersTable } = await import(new URL('db/schema.js', ROOT).href);
const { drizzle } = await import(new URL('node_modules/drizzle-orm/pg-proxy/index.js', ROOT).href);
const REAL = drizzle(async () => { throw new Error('the builder sends nothing'); });
const rendered = (q) => REAL.dialect.sqlToQuery(q);

const member = (id, more = {}) => ({ id, clerkUserId: null, orgId: 'org_a', name: `Name ${id}`, email: `${id}@example.com`, role: 'User', active: true, team: null, territory: null, quota: null, teamJoinedAt: null,
    updatedAt: new Date('2026-01-01T00:00:00Z'), profile: { status: 'Active', userType: 'User' }, ...more });
let roster, settingsRow, landing;   // landing: run once, as the next write of users is about to land
const seed = (rae = {}) => {
    roster = [
        member('usr_ann', { clerkUserId: 'user_me', role: 'Admin', name: 'Ann Admin' }),
        member('usr_rae', { clerkUserId: 'user_rae', name: 'Rae Rep', email: 'rae@example.com', ...rae, profile: { status: 'Active', userType: 'User', phone: '1', ...rae.profile } }),
        member('usr_far', { orgId: 'org_b', name: 'Far Away', profile: { status: 'Active', managerId: 'usr_rae', manager: 'Rae Rep' } }),
    ];
    settingsRow = { id: 'set_a', orgId: 'org_a', extra: { teams: [{ id: 'team_1', name: 'East', repIds: ['usr_rae'] }, { id: 'team_2', name: 'West', repIds: [] }] } };
    landing = null;
};
const row = (id) => roster.find((r) => r.id === id);

// The SQL as Postgres reads it, held here: the profile as it stands, the save's keys over it.
const PROFILE = `(case when jsonb_typeof("users"."profile") = 'object' then "users"."profile" when jsonb_typeof("users"."profile") = 'string' and ("users"."profile" #>> '{}') is json object then ("users"."profile" #>> '{}')::jsonb else '{}'::jsonb end || $1::jsonb)`;
const flat = (q) => q.replace(/\s+/g, ' ');
assert.equal(flat(rendered(profileWith({ a: 1 })).sql), PROFILE, 'REGRESSION: a save loses the profile it did not name');
// The rows a statement names: in its org — every one of users names it, or this throws — and by each id or Clerk id.
const named = (op) => {
    const { text, params } = op.sql();
    assert.match(text, /"users"\."org_id" = \$|"org_id" = \$/, `held to the org: ${text}`);
    const where = text.slice(text.lastIndexOf(' where '));
    const at = params.slice(-(where.match(/\$\d+/g) || []).length);
    assert.ok(at.includes('org_a'), 'the caller\'s org');
    const ids = at.filter((p) => /^usr_/.test(p)), clerk = at.filter((p) => /^user_/.test(p));
    const asRead = (r) => (!/"users"\."clerk_user_id" is null/.test(where) || !r.clerkUserId)   // the link's: the row as it was decided on
        && ['role', 'active'].every((k) => { const n = where.match(new RegExp(`"users"\\."${k}" = \\$(\\d+)`)); return !n || r[k] === params[n[1] - 1]; });
    return roster.filter((r) => r.orgId === 'org_a' && asRead(r) && (/->>'managerId'/.test(where) ? at.includes(r.profile?.managerId)
        : /lower\("users"\."email"\)/.test(where) ? at.includes(r.email.toLowerCase())   // membersAt: an address in any case
        : (!ids.length || ids.includes(r.id)) && (!clerk.length || clerk.includes(r.clerkUserId))));
};
const answer = (op) => {
    if (op.table === 'settings') { if (op.kind === 'update') return [{ id: 'set_a' }]; return [{ ...settingsRow, teams: settingsRow.extra.teams, asRead: JSON.stringify(settingsRow.extra) }]; }
    if (op.table !== 'users') return [];
    if (op.kind === 'select') return named(op);
    const first = landing; landing = null;
    if (first) first();
    const hit = named(op);
    if (op.kind === 'delete') { roster = roster.filter((r) => !hit.includes(r)); return hit; }
    if (op.kind === 'insert') return [op.given];
    for (const r of hit) for (const [k, v] of Object.entries(op.given)) {
        if (k !== 'profile') { r[k] = v; continue; }
        const q = rendered(v);
        assert.equal(flat(q.sql), PROFILE, 'REGRESSION: a save writes the whole profile it read');
        r.profile = { ...(r.profile || {}), ...JSON.parse(q.params[0]) };
    }
    return hit;
};
const send = async (handler, f, r, role = 'Admin') => {
    let res;
    const x = await ask(async (e, c) => (res = await handler(e, c)), f, { qs: {}, rows: answer, ...r }, role);
    return { ...x, body: JSON.parse(res.body), ops: [...G.ops] };
};
const put = (body, role) => send(users, 'users', { method: 'PUT', body }, role);
const putMe = (body) => send(users, 'users', { method: 'PUT', qs: { me: 'true' }, userId: 'user_rae', body: { id: 'usr_rae', ...body } }, 'User');
const del = (qs) => send(users, 'users', { method: 'DELETE', qs });
const writesOf = (r) => r.ops.filter((o) => o.table === 'users' && o.kind !== 'select');
const audits = (r) => r.ops.filter((o) => o.table === 'audit_log' && o.kind === 'insert');
const profileKeys = (op) => Object.keys(JSON.parse(rendered(op.given.profile).params[0])).sort();

test('MF1 a save writes the fields it changes and no other — each column, each profile key; the answer is the row as stored after it — RUN', async () => {
    seed({ profile: { emailSignature: 'Rae', legacyKey: 'kept', annualQuota: 100, quotaType: 'annual' } });
    const r = await put({ id: 'usr_rae', title: 'AE', territory: 'North' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const [up, ...more] = writesOf(r);
    assert.equal(more.length, 0, 'one write');
    assert.deepEqual(Object.keys(up.given).sort(), ['profile', 'territory', 'updatedAt'], 'REGRESSION: a save writes columns it does not name');
    assert.deepEqual(profileKeys(up), ['title']);
    assert.deepEqual([r.body.user.title, r.body.user.territory, r.body.user.phone, r.body.user.legacyKey], ['AE', 'North', '1', 'kept']);
    assert.deepEqual([row('usr_rae').profile.annualQuota, row('usr_rae').profile.quotaType], [100, 'annual'], 'the figures from before the plans stay in storage');
    assert.equal(audits(r).length, 1);
});

test('MF2 two saves at once both stand: whatever lands between a save\'s read and its write is kept — a Pin, a Deactivate, a role, a quota plan, a forecast call, a manager, a phone — RUN', async () => {
    const during = (set) => () => { const { profile, ...columns } = set; Object.assign(row('usr_rae'), columns, { profile: { ...row('usr_rae').profile, ...profile } }); };
    const landed = { active: false, role: 'Manager', profile: { status: 'Deactivated', userType: 'Manager', pinnedReports: ['rep_2'], quotaPlans: { 2026: { annual: 4, quarters: [1, 1, 1, 1], months: null } }, forecastCalls: { '2026-Q1': { commit: 5 } }, managerId: 'usr_ann', manager: 'Ann Admin', phone: '555' } };
    for (const save of [() => put({ id: 'usr_rae', title: 'AE' }), () => putMe({ title: 'AE' })]) {
        seed({ profile: { pinnedReports: ['rep_1'] } });
        landing = during(landed);
        const r = await save();
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const now = row('usr_rae');
        assert.deepEqual([now.active, now.role], [false, 'Manager'], 'REGRESSION: an unrelated save puts back the access or the role it read');
        assert.deepEqual(now.profile, { ...landed.profile, title: 'AE' }, 'REGRESSION: a save puts back a profile key it did not name');
        assert.deepEqual([r.body.user.phone, r.body.user.role, r.body.user.active], ['555', 'Manager', false], 'the answer is the row as it stands');
    }
});

test('MF12 a team, and a manager, is one value: a save that changes its name alone writes its id too, so another landing between never leaves the name of one beside the id of the other — RUN', async () => {
    const was = { team: 'Old East', profile: { teamId: 'team_1', managerId: 'usr_ann', manager: 'Old Ann' } };
    const other = () => { Object.assign(row('usr_rae'), { team: 'West', profile: { ...row('usr_rae').profile, teamId: 'team_2', managerId: 'usr_max', manager: 'Max' } }); };
    seed(was); landing = other;
    await put({ id: 'usr_rae', teamId: 'team_1' });
    assert.deepEqual([row('usr_rae').team, row('usr_rae').profile.teamId], ['East', 'team_1']);
    seed(was); landing = other;
    await put({ id: 'usr_rae', managerId: 'usr_ann', manager: 'Ann Admin' });
    assert.deepEqual([row('usr_rae').profile.manager, row('usr_rae').profile.managerId], ['Ann Admin', 'usr_ann']);
});

test('MF3 a save that changes nothing — nothing named, or the values as stored, a whole row sent as loaded — writes nothing and no audit row; one naming only what no member has is a 400 in words — RUN', async () => {
    seed();
    const loaded = (await put({ id: 'usr_rae' })).body.user;
    // The role, its copy, the login link and the status are never a save's to write.
    for (const body of [{ id: 'usr_rae' }, { id: 'usr_rae', phone: '1' }, loaded, { id: 'usr_rae', role: 'Admin', userType: 'Admin', clerkUserId: 'user_x', status: 'Invited' }]) {
        const r = await put(body);
        assert.deepEqual([r.status, writesOf(r).length, audits(r).length, r.body.user.phone], [200, 0, 0, '1'], JSON.stringify(body));
    }
    const mine = await putMe({ phone: '1' });
    assert.deepEqual([mine.status, writesOf(mine).length, mine.body.user?.phone], [200, 0, '1']);
    const unknown = await put({ id: 'usr_rae', shoeSize: 9 });
    assert.deepEqual([unknown.status, unknown.body.error, writesOf(unknown).length], [400, 'Nothing was saved — a member has no field called "shoeSize".', 0]);
    assert.equal((await put({ id: 'usr_rae', shoeSize: 9, phone: '2' })).body.user.phone, '2', 'an old page\'s extra key stops no save');
});

test('MF4 a name sent alone is the member\'s name, First and Last cleared; the name goes with its parts; a name not written is never asked again — RUN', async () => {
    seed({ name: 'Rae Rep', profile: { firstName: 'Rae', lastName: 'Rep' } });
    const r = await put({ id: 'usr_rae', name: 'Rae Stone' });
    assert.deepEqual([r.status, r.body.user.name, r.body.user.firstName, r.body.user.lastName], [200, 'Rae Stone', null, null], 'REGRESSION: a 200 that stored the old name');
    seed({ name: 'Rae Rep', profile: { firstName: 'Rae', lastName: 'Rep' } });
    const last = await putMe({ lastName: 'Stone' });
    assert.equal(last.body.user.name, 'Rae Stone');
    assert.deepEqual(profileKeys(writesOf(last)[0]), ['firstName', 'lastName'], 'one value: written together');
    const taken = await put({ id: 'usr_rae', name: ' ann  admin ' });
    assert.deepEqual([taken.status, taken.body.code, writesOf(taken).length], [409, 'NAME_TAKEN', 0]);
    const long = await put({ id: 'usr_rae', firstName: 'a'.repeat(200), lastName: 'b'.repeat(100) });
    assert.deepEqual([long.status, long.body.field, writesOf(long).length], [400, 'name', 0]);
    // The row numbered apart, "Ann Admin (2)": its First and Last spell the other's name — another field's save is not asked.
    seed({ name: 'Ann Admin (2)', profile: { firstName: 'Ann', lastName: 'Admin' } });
    assert.equal((await put({ id: 'usr_rae', phone: '2' })).status, 200, 'REGRESSION: a save of the phone refused for the name');
    assert.equal(row('usr_rae').name, 'Ann Admin (2)');
    assert.equal((await put({ id: 'usr_rae', name: 'Ann Admin' })).status, 409, 'named, it is asked');
    for (const name of ['Ann Admin (2)', ' Ann Admin (2) ']) {   // its own name, beside another field: no rename
        const same = await put({ id: 'usr_rae', name, title: name });
        assert.deepEqual([same.status, 'name' in writesOf(same)[0].given, profileKeys(writesOf(same)[0]), row('usr_rae').profile.firstName], [200, false, ['title'], 'Ann'], 'REGRESSION: a save that renames no one clears First and Last');
    }
});

test('MF5 the mobile, the texts, the signature and the pins are the member\'s own: another\'s save keeps them, whatever it sends beside; their own save changes them; the phone is an office field; a create may set the mobile and the texts, never the signature — RUN', async () => {
    const own = { mobile: '100', smsNotifications: { enabled: false }, emailSignature: 'Rae', pinnedReports: ['rep_1'] };
    seed({ profile: own });
    // The quota plans and the forecast calls are neither's: PUT ?quotas=true and ?forecast=true write them, checked.
    const plans = { 2026: { annual: 4, quarters: [1, 1, 1, 1], months: null } }, calls = { '2026-Q1': { commit: 5 } };
    const figures = { quotaPlans: { 2026: { annual: 9, quarters: [9, 0, 0, 0], months: null } }, forecastCalls: { '2026-Q1': { commit: 9 } } };
    for (const save of [(b) => put(b), (b) => put(b, 'Manager'), putMe]) {
        seed({ profile: { ...own, quotaPlans: plans, forecastCalls: calls } });
        const r = await save({ id: 'usr_rae', ...figures, phone: '77' });
        assert.deepEqual([r.status, profileKeys(writesOf(r)[0]), r.body.user.quotaPlans, r.body.user.forecastCalls], [200, ['phone'], plans, calls], 'REGRESSION: a save writes a quota or a call nothing checked');
    }
    seed({ profile: own });
    const sent = { mobile: '999', smsNotifications: { enabled: true }, emailSignature: 'Not Rae', pinnedReports: [] };
    for (const role of ['Admin', 'Manager']) {
        const r = await put({ id: 'usr_rae', ...sent, phone: role }, role);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual(Object.fromEntries(Object.keys(own).map((k) => [k, r.body.user[k]])), own, `REGRESSION: ${role}'s save writes what is the member's own`);
        assert.equal(r.body.user.phone, role);
    }
    // Beside `active`, a key that is kept is still named: never the Deactivate request.
    await put({ id: 'usr_rae', active: false, pinnedReports: [] });
    assert.equal(row('usr_rae').active, true, 'REGRESSION: { id, active, pinnedReports } deactivates');
    const mine = await putMe({ mobile: '999', smsNotifications: { enabled: true }, emailSignature: 'Rae S' });
    assert.deepEqual([mine.body.user.mobile, mine.body.user.smsNotifications, mine.body.user.emailSignature], ['999', { enabled: true }, 'Rae S']);
    const made = await send(users, 'users', { method: 'POST', body: { firstName: 'New', lastName: 'Rep', email: ' New@Example.com ', mobile: '5', smsNotifications: { enabled: true }, emailSignature: 'By the Admin', annualQuota: 9 } });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const { given } = writesOf(made)[0];
    assert.deepEqual([given.email, given.profile.mobile, given.profile.smsNotifications, given.profile.emailSignature, 'annualQuota' in given.profile], ['new@example.com', '5', { enabled: true }, null, false]);
});

test('MF6 a Deactivate writes the access and its status alone; a team is its id, its name and its first day; an address is stored lowercase — RUN', async () => {
    seed();
    const off = await put({ id: 'usr_rae', active: false });
    assert.deepEqual(Object.keys(writesOf(off)[0].given).sort(), ['active', 'profile', 'updatedAt']);
    assert.deepEqual(profileKeys(writesOf(off)[0]), ['status']);
    assert.deepEqual([row('usr_rae').active, row('usr_rae').profile.status], [false, 'Deactivated']);
    const on = await put({ id: 'usr_rae', active: true });
    assert.deepEqual([on.body.user.active, on.body.user.status], [true, 'Active']);
    const teamed = await put({ id: 'usr_rae', teamId: 'team_1' });
    assert.deepEqual([teamed.status, teamed.body.user.team, teamed.body.user.teamId, typeof writesOf(teamed)[0].given.teamJoinedAt], [200, 'East', 'team_1', 'object']);
    assert.ok(row('usr_rae').teamJoinedAt instanceof Date);
    assert.ok(!('teamJoinedAt' in writesOf(await put({ id: 'usr_rae', title: 'AE' }))[0].given), 'the team unchanged: its first day stands');
    await put({ id: 'usr_rae', team: '', teamId: '' });
    assert.deepEqual([row('usr_rae').team, row('usr_rae').profile.teamId, row('usr_rae').teamJoinedAt], [null, null, null]);
    // Moved in §0.407: an Admin names a new address only for one who has not joined.
    seed({ clerkUserId: null });
    assert.equal((await put({ id: 'usr_rae', email: ' Rae@New.Example.COM ' })).body.user.email, 'rae@new.example.com');
    // One stored in capitals before the rule: named in lowercase it is stored so; a save that does not name it, or names it
    // as stored, writes none — so it is never refused as taken.
    seed({ email: 'Rae@Old.com' });
    for (const held of [{}, { email: 'Rae@Old.com' }]) {
        const kept = await put({ id: 'usr_rae', title: JSON.stringify(held), ...held });
        assert.deepEqual([kept.status, 'email' in writesOf(kept)[0].given, row('usr_rae').email], [200, false, 'Rae@Old.com']);
    }
    await put({ id: 'usr_rae', email: 'rae@old.com' });
    assert.equal(row('usr_rae').email, 'rae@old.com', 'REGRESSION: a 200 that keeps the capitals a sign-in cannot match');
});

test('MF7 a member removed while a save is out is a 404, never inserted again; another org\'s id likewise, nothing written — RUN', async () => {
    for (const save of [() => put({ id: 'usr_rae', title: 'AE' }), () => putMe({ title: 'AE' })]) {
        seed();
        landing = () => { roster = roster.filter((r) => r.id !== 'usr_rae'); };
        const r = await save();
        assert.deepEqual([r.status, audits(r).length, row('usr_rae')], [404, 0, undefined]);
        assert.ok(!r.ops.some((o) => o.kind === 'insert' && o.table === 'users'));
    }
    seed();
    const far = await put({ id: 'usr_far', title: 'AE' });
    assert.deepEqual([far.status, writesOf(far).length], [404, 0]);
});

test('MF8 a role change writes the role and its copy alone: what was saved while Clerk answered stands — RUN', async () => {
    seed();
    landing = () => { row('usr_rae').profile = { ...row('usr_rae').profile, phone: '555', pinnedReports: ['rep_2'] }; };
    const r = await send(userRole, 'user-role', { method: 'PUT', body: { targetUserId: 'usr_rae', role: 'Manager' }, clerk: { user_rae: ['org_a'] } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([row('usr_rae').role, row('usr_rae').profile], ['Manager', { status: 'Active', userType: 'Manager', phone: '555', pinnedReports: ['rep_2'] }], 'REGRESSION: a role change puts back the profile it read');
});

test('MF9 a removed member — deleted, or an invitation revoked — is no one\'s manager after it, the id and its name, in the removal\'s own batch; another org\'s member keeps theirs — RUN', async () => {
    const invited = { clerkUserId: null, active: false, profile: { status: 'Invited' } };
    // The revoke reads its row by the email.
    const rows = (op) => (op.table === 'users' && op.kind === 'select' && op.sql().text.includes('lower(') ? [row('usr_rae')] : answer(op));
    for (const [rae, request] of [[{}, { method: 'DELETE', qs: { id: 'usr_rae' } }], [invited, { method: 'POST', body: { action: 'revoke-invite', email: 'rae@example.com' }, rows }]]) {
        for (const listed of [true, false]) {
            seed(rae);
            if (!listed) settingsRow.extra = {};
            roster.push(member('usr_sue', { profile: { status: 'Active', managerId: 'usr_rae', manager: 'Rae Rep', phone: '7' } }), member('usr_tom', { profile: { managerId: 'usr_ann', manager: 'Ann Admin' } }));
            const r = await send(users, 'users', request);
            assert.equal(r.status, 200, JSON.stringify(r.body));
            assert.equal(row('usr_rae'), undefined);
            assert.deepEqual(row('usr_sue').profile, { status: 'Active', managerId: null, manager: null, phone: '7' }, 'REGRESSION: a removed member is still a manager');
            assert.ok(row('usr_sue').updatedAt > row('usr_tom').updatedAt, 'their row changed: its last edit says so');
            assert.deepEqual(row('usr_tom').profile, { managerId: 'usr_ann', manager: 'Ann Admin' });
            assert.deepEqual(row('usr_far').profile, { status: 'Active', managerId: 'usr_rae', manager: 'Rae Rep' }, 'REGRESSION: another org\'s member changed');
            const [batch] = r.ops.filter((o) => o.kind === 'batch');
            assert.deepEqual(batch.list.map((o) => [o.kind, o.table]), [['delete', 'users'], ['update', 'users'], ...(listed ? [['update', 'settings']] : [])], 'one transaction');
        }
    }
});

test('MF10 a Delete of an id no member here holds — another org\'s, or one already removed — is a 404 `gone`: nothing written, no audit row — RUN', async () => {
    seed();
    for (const id of ['usr_far', 'usr_none']) {
        const r = await del({ id });
        assert.deepEqual([r.status, r.body.code, r.wrote, audits(r).length], [404, 'gone', false, 0], id);
    }
    assert.ok(row('usr_far'));
});

test('MF13 a first sign-in links the row as it was decided on: a role or a Deactivate saved meanwhile stands, and the next load goes by it — RUN', async () => {
    const signIn = async () => { G.clerkUser = { id: 'user_rae', emailAddresses: [{ emailAddress: 'rae@example.com', verification: { status: 'verified' } }] }; try { return await send(users, 'users', { method: 'GET', qs: { me: 'true' }, userId: 'user_rae' }, 'User'); } finally { delete G.clerkUser; } };
    const invited = { clerkUserId: null, active: false, profile: { status: 'Invited' } }, unlinked = { clerkUserId: null };
    for (const [rae, land, next] of [
        [invited, { role: 'Dispatcher' }, [200, 'user_rae', 'Dispatcher', true]],
        [unlinked, { active: false, status: 'Deactivated' }, [403, 'user_rae', 'User', false]]]) {
        seed(rae);
        landing = () => { const { status, ...columns } = land; Object.assign(row('usr_rae'), columns); if (status) row('usr_rae').profile = { ...row('usr_rae').profile, status }; };
        assert.equal((await signIn()).status, 500, 'not linked: said, and asked again by the app');
        assert.deepEqual([row('usr_rae').clerkUserId, row('usr_rae').role, row('usr_rae').active], [null, land.role || 'User', false], 'REGRESSION: a first sign-in puts back the role or the access it read');
        const again = await signIn(), r = row('usr_rae');
        assert.deepEqual([again.status, r.clerkUserId, r.role, r.active], next);
    }
});

test('MF11 the Admin clear removes the members it read: one created since keeps their row and stays on the lists that name them — RUN', async () => {
    seed();
    landing = () => { roster.push(member('usr_new')); };
    const r = await del({ clear: 'true' });
    assert.deepEqual([r.status, r.body.count, roster.map((u) => u.id)], [200, 2, ['usr_far', 'usr_new']], 'REGRESSION: the clear takes a member it never read, and leaves their id on the lists');
});

test('MF14 (§0.407, Q52) a joined member\'s email is the one Clerk signs them in with: their own save stores that one alone, as Clerk gives it; any other, and any an Admin or a Manager names, is refused in words, nothing written — RUN', async () => {
    const signedInAt = async (address, body) => {
        G.clerkUser = { id: 'user_rae', primaryEmailAddressId: 'e2', emailAddresses: [{ id: 'e1', emailAddress: 'other@example.com', verification: { status: 'verified' } }, { id: 'e2', emailAddress: address }] };
        try { return await putMe(body); } finally { delete G.clerkUser; }
    };
    seed();
    const followed = await signedInAt('Rae@New.com', { email: 'RAE@new.com' });
    assert.deepEqual([followed.status, followed.body.user.email, row('usr_rae').email], [200, 'rae@new.com', 'rae@new.com'], 'REGRESSION: the row does not follow the sign-in');
    assert.deepEqual(Object.keys(writesOf(followed)[0].given).sort(), ['email', 'updatedAt']);
    for (const email of ['ceo@example.com', 'other@example.com', '', null]) {   // any other: a second verified address of theirs too
        seed();
        const r = await signedInAt('rae@new.com', { email, title: 'AE' });
        assert.deepEqual([r.status, r.body.field, writesOf(r).length, row('usr_rae').email], [409, 'email', 0, 'rae@example.com'], `REGRESSION: a member stores ${email}`);
        assert.match(r.body.error, /the one you sign in with/);
    }
    seed();
    G.clerkUser = { id: 'user_rae', primaryEmailAddressId: null, emailAddresses: [{ id: 'e1', emailAddress: 'ceo@example.com', verification: { status: 'unverified' } }] };
    try { assert.equal((await putMe({ email: 'ceo@example.com' })).status, 409, 'REGRESSION: an address typed in Clerk and never verified stored as theirs'); } finally { delete G.clerkUser; }
    // Held again, its capitals aside: taken, and Clerk is not asked.
    const held = await putMe({ email: 'Rae@Example.com', title: 'AE' });
    assert.deepEqual([held.status, held.body.user.title, held.body.user.email, held.ops.some((o) => o.kind === 'clerk-read')], [200, 'AE', 'rae@example.com', false]);
    for (const role of ['Admin', 'Manager']) {
        const r = await put({ id: 'usr_rae', email: 'x@example.com', title: 'Lead' }, role);
        assert.deepEqual([r.status, r.body.field, writesOf(r).length], [409, 'email', 0], role);
        assert.match(r.body.error, /only they can change it/);
    }
});

test('MF15 (§0.407, Q53) a manager picked who is no member here is refused by name of what is missing, on a save and on a create — never the words for the member being saved — RUN', async () => {
    seed();
    for (const r of [await put({ id: 'usr_rae', managerId: 'usr_far', manager: 'Far Away' }), await send(users, 'users', { method: 'POST', body: { firstName: 'New', lastName: 'Rep', email: 'n@example.com', managerId: 'usr_far' } })]) {
        assert.deepEqual([r.status, r.body, writesOf(r).length], [404, { error: 'That manager is no longer in your organization — pick another.', field: 'managerId' }, 0]);
    }
    assert.equal((await put({ id: 'usr_rae', managerId: 'usr_rae' })).body.error, 'A member cannot name itself.');
});

test('MF16 (§0.407) an invited member with no email address has no invitation to revoke: a Delete removes the row; one with an address is still revoked instead — RUN', async () => {
    const invited = { clerkUserId: null, active: false, profile: { status: 'Invited' } };
    for (const email of ['usr_rae@placeholder.local', 'user_rae@no-email.invalid', '']) {   // each reads as none on the screen
        seed({ ...invited, email });
        const gone = await del({ id: 'usr_rae' });
        assert.deepEqual([gone.status, row('usr_rae'), audits(gone).length], [200, undefined, 1], 'REGRESSION: a row nobody can remove');
    }
    // One who signed in with no address in Clerk: no screen is handed the stand-in, and a save leaves it as stored.
    seed({ email: 'user_rae@no-email.invalid' });
    const saved = await put({ id: 'usr_rae', title: 'Lead' });
    assert.deepEqual([saved.status, saved.body.user.email, row('usr_rae').email], [200, '', 'user_rae@no-email.invalid'], 'REGRESSION: a stand-in address drawn as the one they sign in with');
    seed(invited);
    const kept = await del({ id: 'usr_rae' });
    assert.deepEqual([kept.status, kept.body.code, !!row('usr_rae')], [409, 'invitation', true]);
});
