// tests/sellers.test.mjs
//
// Who sells is one rule (state §0.359, guide §18b183; Jeff, 15 Dec: "Still shows $0 closed for Jeff", then "build A" —
// "Sales Manager and the Monday email would list every Sales Rep, plus anyone else who owns a deal"). On prod a deal won
// by an Admin counted in no row and no Team total: Sales Manager and the Monday team digest listed role-User members
// alone. THE GUARD: src/utils/sellers.js decides, RUN here; the tab, the digest (_jobRoster.mjs teamRepsOf) and the
// coaching dialog each read it; and users.mjs's two saves — RUN on the gate engine's stand-in database — take a quota and
// a forecast call for such a member, a quota from an Admin alone, the deal looked for in the caller's org. What the SQL
// does to real rows runs in tests/integration/forecast-calls.itest.mjs and quota-plans.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ask, load, ROOT } from './gates/engine.mjs';
import { sellersOf, isSalesRep, dealOwnerIds, canCoach } from '../src/utils/sellers.js';
import { rosterById } from '../src/utils/recordOwner.js';
import { teamIdOfMember, teamMemberIds } from '../src/utils/teamMembership.js';
import { teamRepsOf } from '../netlify/functions/_jobRoster.mjs';

const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const flat = (s) => s.replace(/\s+/g, ' ').trim();
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i > -1, a); const j = s.indexOf(b, i); assert.ok(j > -1, b); return s.slice(i, j + b.length); };
const A = 'org_a', B = 'org_b';

const ADA   = { id: 'usr_ada',   name: 'Ada Admin',     userType: 'Admin' };
const MAX   = { id: 'usr_max',   name: 'Max Manager',   userType: 'Manager', teamId: 't_east' };
const KAREN = { id: 'usr_karen', name: 'Karen Rep',     userType: 'User', teamId: 't_east' };
const WES   = { id: 'usr_wes',   name: 'Wes West',      userType: 'User', teamId: 't_west', active: false };
const RITA  = { id: 'usr_rita',  name: 'Rita Readonly', userType: 'ReadOnly', teamId: 't_east' };
const DEE   = { id: 'usr_dee',   name: 'Dee Dispatch',  userType: 'Dispatcher', active: false };
const TEAM  = [ADA, MAX, KAREN, WES, RITA, DEE];
const deal = (id, ownerId, more = {}) => ({ id, orgId: A, ownerId, stage: 'Closed Won', ...more });
const names = (list) => list.map((u) => u.name);

test('sellersOf: every Sales Rep, as before — deals or none, active or not — and any other member who owns a deal of the org, whatever their role or standing; in the roster\'s order, each once — RUN', () => {
    assert.deepEqual(names(sellersOf(TEAM, [], { orgId: A })), ['Karen Rep', 'Wes West'], 'no deals: the Sales Reps alone');
    assert.deepEqual(names(sellersOf(TEAM, [deal('d1', 'usr_ada'), deal('d2', 'usr_ada'), deal('d3', 'usr_karen')], { orgId: A })), ['Ada Admin', 'Karen Rep', 'Wes West'],
        'REGRESSION: the Admin\'s won deal counted in no row (UKG, 15 Dec)');
    assert.deepEqual(names(sellersOf(TEAM, TEAM.map((u, i) => deal(`d${i}`, u.id, { stage: 'Closed Lost' })), { orgId: A })), names(TEAM), 'a lost deal is a deal owned; a Read-only member, an inactive Dispatcher too');
    assert.deepEqual(sellersOf(null, null, { orgId: A }), []);
    assert.deepEqual(names(sellersOf([null, ADA], [null, deal('d', 'usr_ada')], { orgId: A })), ['Ada Admin']);
});

test('sellersOf: by owner id in the org alone — never the name a deal carries, another org\'s deal, an unassigned one, or any deal while the org is not known — RUN', () => {
    for (const [what, d, opts] of [
        ['a deal carrying the name alone', deal('d', null, { salesRep: 'Ada Admin' }), { orgId: A }],
        ['another org\'s deal holding the id', { ...deal('d', 'usr_ada'), orgId: B }, { orgId: A }],
        ['a deal with no org', { ...deal('d', 'usr_ada'), orgId: undefined }, { orgId: A }],
        ['an org not known yet', deal('d', 'usr_ada'), {}],
        ['an org not known yet, a deal naming none', { ...deal('d', 'usr_ada'), orgId: undefined }, {}],
        ['an owner id that is no app id', deal('d', 'user_clerk'), { orgId: A }],
        ['no options', deal('d', 'usr_ada'), undefined],
    ]) assert.deepEqual(names(sellersOf(TEAM, [d], opts)), ['Karen Rep', 'Wes West'], what);
    assert.deepEqual(names(sellersOf([{ name: 'No Id', userType: 'Admin' }], [deal('d', null), deal('e', undefined)], { orgId: A })), [], 'null never meets null');
    assert.deepEqual([...dealOwnerIds([deal('a', 'usr_ada'), deal('b', 'usr_ada'), deal('c', null)], A)], ['usr_ada']);
});

test('isSalesRep reads the screen\'s userType, or a stored row\'s role column — RUN', () => {
    assert.equal(isSalesRep(KAREN), true);
    assert.equal(isSalesRep({ role: 'User' }), true);
    assert.equal(isSalesRep({ role: 'Admin', profile: { userType: 'User' } }), false, 'the column, not the profile');
    for (const m of [ADA, MAX, RITA, DEE, {}, null]) assert.equal(isSalesRep(m), false);
});

const TEAMS = [{ id: 't_east', name: 'East' }, { id: 't_west', name: 'West' }];
const row = ({ userType, teamId, ...u }) => ({ ...u, orgId: A, role: userType, profile: { teamId, userType } });

test('the Monday team digest lists whom the tab lists — an Admin everyone who sells, a Manager their own team\'s — from the org\'s deals; another org\'s never — RUN', () => {
    const people = [...TEAM.map(row), { ...row(ADA), id: 'usr_b', orgId: B }];
    const deals = [deal('d1', 'usr_ada'), deal('d2', 'usr_max'), deal('d3', 'usr_rita'), { ...deal('d4', 'usr_b'), orgId: B }, { ...deal('d5', 'usr_dee'), orgId: B }];
    assert.deepEqual(names(teamRepsOf(row(ADA), people, TEAMS, deals)), ['Ada Admin', 'Max Manager', 'Karen Rep', 'Wes West', 'Rita Readonly']);
    assert.deepEqual(names(teamRepsOf(row(MAX), people, TEAMS, deals)), ['Max Manager', 'Karen Rep', 'Rita Readonly'], 'a Manager: East\'s, themselves with a deal of their own, never the Admin on no team');
    assert.deepEqual(names(teamRepsOf(row(ADA), people, TEAMS, [])), ['Karen Rep', 'Wes West']);
    // One answer: the tab's own lines, run as written over the same members.
    const smt = read('src/Tabs/SalesManagerTab.jsx');
    const COMMON = between(smt, '    const allUsers      = (settings.users||[])', '\n    );\n');
    const tab = (me, isAdmin) => new Function('settings', 'opportunities', 'activeOrgId', 'myIdHere', 'isAdmin', 'rosterById', 'teamMemberIds', 'teamIdOfMember', 'sellersOf',
        `${COMMON}\nreturn visibleReps.map(u => u.name);`)({ users: TEAM, teams: TEAMS }, deals, A, me, isAdmin, rosterById, teamMemberIds, teamIdOfMember, sellersOf);
    assert.deepEqual(tab('usr_ada', true), names(teamRepsOf(row(ADA), people, TEAMS, deals)));
    assert.deepEqual(tab('usr_max', false), names(teamRepsOf(row(MAX), people, TEAMS, deals)));
});

test('digest.mjs: the org\'s deals are read before its reps are listed, after the record of a digest already sent', () => {
    const d = read('netlify/functions/digest.mjs');
    const lines = ["if ((await sentOn(mgr, day)).has('managerTeamDigest')) continue;", 'const allOpps = await db.select().from(opportunities).where(eq(opportunities.orgId, mgr.orgId));',
        'const visibleReps = teamRepsOf(mgr, allUsers, teamsRow?.teams, allOpps);', 'if (visibleReps.length === 0) continue;', 'const allTasks = await db.select().from(tasks).where(eq(tasks.orgId, mgr.orgId));'];
    const at = lines.map((l) => { assert.equal(d.split(l).length, 2, l); return d.indexOf(l); });
    assert.deepEqual(at, [...at].sort((a, b) => a - b), 'in this order');
});

test('canCoach: an active Admin, Manager or Sales Rep who is not the viewer — a Read-only member, a Dispatcher or a Technician cannot mark a note read (403), so none is addressed to them by name — RUN', () => {
    for (const m of [ADA, MAX, KAREN]) assert.equal(canCoach(m, 'usr_zed'), true, m.name);
    assert.equal(canCoach({ id: 'usr_r', role: 'User' }, 'usr_zed'), true, 'a stored row');
    for (const m of [RITA, { ...DEE, active: true }, { id: 'usr_t', userType: 'Technician' }, WES, { ...ADA, active: false }, {}, null]) assert.equal(canCoach(m, 'usr_zed'), false, JSON.stringify(m));
    assert.equal(canCoach(ADA, 'usr_ada'), false, 'never the viewer');
    assert.equal(canCoach(ADA, null), true);
    const gate = read('netlify/functions/coaching-notes.mjs');
    assert.ok(gate.includes('requireWrite('), 'the write gate the rule mirrors — if "mark read" is let past it, widen canCoach');
});

test('Sales Manager: the coaching and 1:1 buttons leave out the viewer\'s own row; the "no territory" warning and a Manager\'s claims stay the Sales Reps\'; a quota only an Admin may set is drawn locked for a Manager, said so', () => {
    const s = read('src/Tabs/SalesManagerTab.jsx');
    assert.equal((s.match(/showCoachingNote\(\{ recipientIds: \[rs\.rep\.id\] \}\)/g) || []).length, 3, 'three Coach buttons');
    assert.ok(s.includes('{canCoach(rs.rep, myIdHere) && <button onClick={() => showCoachingNote({ recipientIds: [rs.rep.id] })} title={`Coaching note to ${rs.rep.name}`}'), 'the ledger\'s');
    assert.ok(s.includes('{canCoach(rs.rep, myIdHere) && <button onClick={() => showCoachingNote({ recipientIds: [rs.rep.id] })} style='), 'the Team card\'s');
    assert.ok(s.includes('].filter(b => !b.off).map(({l,fn}) => ('), 'Today\'s');
    assert.ok(s.includes('recipientIds: [rs.rep.id] }), off: !canCoach(rs.rep, myIdHere) },'));
    assert.ok(s.includes('fn: () => scheduleOneOnOne(rs.rep), off: rs.rep.active === false || rs.rep.id === myIdHere },'), 'a 1:1 is the viewer\'s own task: any role, never themselves or one who left');
    assert.ok(s.includes('const unassignedReps = isAdmin ? visibleReps.filter(u => isSalesRep(u) && onNoTerritory(u)) : [];'));
    assert.ok(s.includes('const teamReps = visibleReps.filter(isSalesRep);') && s.includes('const claimInView = (c) => isAdmin || claimInMembers(c, teamReps);'), 'a Manager\'s claims: the Sales Reps\', by id (moved pin, §0.367)');
    assert.ok(s.includes('const adminSets = (u) => !isAdmin && !isSalesRep(u);'));
    assert.equal((s.match(/disabled=\{busy \|\| adminSets\(u\)\}/g) || []).length, 2, 'both groups of rows');
    assert.equal((s.match(/\+\(adminSets\(u\) \? ADMIN_SETS : ''\)\}/g) || []).length, 2);
});

test('the coaching dialog offers whom the ledger lists — active, never the viewer — by the same rule', () => {
    const s = read('src/components/modals/CoachingNoteDialog.jsx');
    const CHAIN = between(s, '    const reps = sellersOf(users, opportunities, { orgId: activeOrgId })', "team: u.team || '' }));");
    const reps = (me, userRole, teamIds = []) => new Function('users', 'opportunities', 'activeOrgId', 'sellersOf', 'canCoach', 'currentUserId', 'userRole', 'teamIds', `${CHAIN}\nreturn reps.map(r => r.name);`)(
        TEAM, [deal('d1', 'usr_ada'), deal('d2', 'usr_max'), deal('d3', 'usr_dee'), deal('d4', 'usr_rita')], A, sellersOf, canCoach, me, userRole, new Set(teamIds));
    assert.deepEqual(reps('usr_ada', 'Admin'), ['Max Manager', 'Karen Rep'], 'not themselves, an inactive member, nor one who cannot mark it read');
    assert.deepEqual(reps('usr_max', 'Manager', ['t_east']), ['Karen Rep']);
});

// ── the two saves, RUN ──────────────────────────────────────────────────────
const G = globalThis.__gates;
G.sql = true;
const handler = await load('users');
const PERSON = (more = {}) => ({ id: 'usr_ada', clerkUserId: null, orgId: A, name: 'Ada Admin', email: 'ada@example.com', role: 'Admin', active: true, team: null, territory: null, quota: null, teamJoinedAt: null, profile: { status: 'Active' }, ...more });
const CALLER = PERSON({ id: 'usr_me', clerkUserId: 'user_me', name: 'Mo Caller', role: 'Manager' });
const isCallerRead = (op) => /"clerk_user_id" = \$1/.test(op.sql?.()?.text || '');
const rowsOf = ({ read: rows = [PERSON()], owns = ['usr_ada'], wrote = null, after = null, ownsAfter = owns } = {}) => (op) => {
    const wroteYet = G.ops.some((o) => o.kind === 'update' && o.table === 'users');
    if (op.table === 'opportunities') return (wroteYet ? ownsAfter : owns).map((ownerId) => ({ ownerId }));
    if (op.table !== 'users') return [];
    if (op.kind === 'update') return wrote ? [wrote] : [];
    if (op.kind !== 'select') return [];
    if (isCallerRead(op)) return [CALLER];
    return wroteYet && after ? after : rows;
};
const run = async (r, role) => {
    let res;
    const x = await ask(async (e, c) => (res = await handler(e, c)), 'users', r, role);
    let body = null;
    try { body = JSON.parse(res?.body); } catch { /* none */ }
    return { ...x, body, ops: [...G.ops] };
};
const of = (ops, kind, table) => ops.filter((o) => o.kind === kind && o.table === table);
const YEAR = new Date().getFullYear();
const quotas = (opts, role, ids = ['usr_ada']) => run({ method: 'PUT', qs: { quotas: 'true' }, rows: rowsOf(opts),
    body: { fiscalYear: YEAR, breakdown: 'quarters', members: ids.map((id) => ({ id, annual: 400, periods: [100, 100, 100, 100] })) } }, role);
const call = (opts, role) => run({ method: 'PUT', qs: { forecast: 'true' }, body: { id: 'usr_ada', quarter: '2026-Q2', commit: 7 }, rows: rowsOf(opts) }, role);
const askedOwners = (r) => {
    const reads = of(r.ops, 'select', 'opportunities');
    assert.ok(reads.length, 'the deals were asked');
    for (const o of reads) {
        const { text, params } = o.sql();
        assert.match(text, /where \("opportunities"\."org_id" = \$1 and "opportunities"\."owner_id" in \(\$2\)\)$/, 'in the caller\'s org, by the deal\'s owner');
        assert.deepEqual(params, [A, 'usr_ada']);
    }
};

test('a quota: an Admin sets one for a member who owns a deal here; none for one who owns none (400); a Manager none for a member who is no Sales Rep (403) — nothing written — RUN', async () => {
    const ok = await quotas({ wrote: PERSON() }, 'Admin');
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(of(ok.ops, 'update', 'users').length, 1);
    askedOwners(ok);
    const none = await quotas({ owns: [] }, 'Admin');
    assert.deepEqual([none.status, none.body.error, none.wrote], [400, 'Ada Admin is not a Sales Rep and owns no deal — quotas are set for Sales Reps and members who own a deal.', false]);
    askedOwners(none);
    const mgr = await quotas({}, 'Manager');
    assert.deepEqual([mgr.status, mgr.body.error, mgr.wrote], [403, 'Only an Admin can set the quota of a member who is not a Sales Rep — nothing was saved. (Ada Admin)', false]);
    const rep = await quotas({ read: [PERSON({ role: 'User' })], wrote: PERSON({ role: 'User' }) }, 'Manager');
    assert.equal(rep.status, 200, 'a Sales Rep\'s, as before');
    assert.equal(of(rep.ops, 'select', 'opportunities').length, 0, 'no deal asked for a Sales Rep');
});

test('a forecast call: an Admin\'s or a Manager\'s for a member who owns a deal here; none for one who owns none — asked again in the write\'s own SQL, in the org — RUN', async () => {
    const NOT = { error: 'Ada Admin is not a Sales Rep and owns no deal — forecast calls are made for Sales Reps and members who own a deal.' };
    for (const role of ['Admin', 'Manager']) {
        const r = await call({ wrote: PERSON() }, role);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        askedOwners(r);
        const [up] = of(r.ops, 'update', 'users');
        const { text, params } = up.sql();
        assert.match(flat(text), /"users"\."org_id" = \$\d+ and \("users"\."role" = \$\d+ or exists \(select 1 from "opportunities" where "opportunities"\."org_id" = \$\d+ and "opportunities"\."owner_id" = "users"\."id"\)\) and jsonb_typeof/);
        assert.deepEqual(params.slice(-4), ['usr_ada', A, 'User', A]);
    }
    const none = await call({ owns: [] }, 'Admin');
    assert.deepEqual([none.status, none.body, none.wrote], [400, NOT, false]);
    // The deal moved between the read and the write: said as it now stands.
    const moved = await call({ after: [PERSON()], ownsAfter: [] }, 'Admin');
    assert.deepEqual([moved.status, moved.body], [400, NOT]);
    const spoiled = await call({ after: [PERSON({ profile: 'x' })] }, 'Admin');
    assert.deepEqual([spoiled.status, spoiled.body], [409, { error: "Ada Admin's record could not be read — nothing was saved." }]);
});
