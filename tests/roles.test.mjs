// tests/roles.test.mjs
//
// The Dispatcher role and the one role module (state §0.151). The pure rules in
// src/utils/roles.js are RUN here; the wiring — the six CRM GETs reading
// crmReadScope, the directory a whole-org reader gets, the CRM tabs' canEdit,
// the banners, the Reports scope and the rep rosters — is pinned by source scan
// (§18b23: the endpoints import db/index.js and cannot load under `npm test`).
// The whole path is proven against the test database in
// tests/integration/roles-crm.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    APP_ROLES, isAppRole, ROLE_OPTIONS, canSeeAll, canEditCrm, CRM_WRITE_ROLES, crmReadScope,
    NON_REP_ROLES, isDispatcher, isTechnician, dealVisibleTo,
} from '../src/utils/roles.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (src) => src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');

// ── the vocabulary ───────────────────────────────────────────────────────────

test('six roles, one list; every picker option is a stored value, and the words are the labels', () => {
    assert.deepEqual([...APP_ROLES], ['Admin', 'Manager', 'User', 'ReadOnly', 'Technician', 'Dispatcher']);
    assert.ok(Object.isFrozen(APP_ROLES) && Object.isFrozen(ROLE_OPTIONS));
    assert.deepEqual(ROLE_OPTIONS.map(o => o.value).sort(), [...APP_ROLES].sort(), 'a picker offers exactly the roles the server knows');
    for (const o of ROLE_OPTIONS) {
        assert.ok(Object.isFrozen(o) && o.label && o.desc, o.value);
        assert.equal(isAppRole(o.value), true, o.value);
    }
    const label = Object.fromEntries(ROLE_OPTIONS.map(o => [o.value, o.label]));
    assert.equal(label.User, 'Sales Rep', "the stored value is 'User'; \"Sales Rep\" is only its label");
    assert.equal(label.Dispatcher, 'Dispatcher');
    assert.equal(isAppRole('Sales Rep'), false, 'a label is never a role');
    assert.equal(isDispatcher('Dispatcher'), true);
    assert.equal(isDispatcher('dispatcher'), false);
});

// ── read scope vs write authority (§18b45) ───────────────────────────────────

test('crmReadScope: Admin, Manager and a Dispatcher read the whole org; a Technician reads nothing; everyone else their own', () => {
    for (const r of ['Admin', 'Manager', 'Dispatcher']) assert.equal(crmReadScope(r), 'all', r);
    assert.equal(crmReadScope('Technician'), 'none');
    for (const r of ['User', 'ReadOnly', 'member', 'dispatcher', '', undefined, null]) assert.equal(crmReadScope(r), 'own', String(r));
});

test('a whole-org READER is not a WRITER: canSeeAll and canEditCrm refuse the Dispatcher', () => {
    assert.equal(canSeeAll('Dispatcher'), false, 'canSeeAll is the ownership bypass on writes');
    assert.deepEqual([...CRM_WRITE_ROLES], ['Admin', 'Manager', 'User']);
    for (const r of ['Admin', 'Manager', 'User']) assert.equal(canEditCrm(r), true, r);
    for (const r of ['Dispatcher', 'ReadOnly', 'Technician', 'member', undefined]) assert.equal(canEditCrm(r), false, String(r));
});

test('NON_REP_ROLES: every role but a sales rep, frozen — the rosters count a rep and a row with no role', () => {
    assert.deepEqual([...NON_REP_ROLES], ['Admin', 'Manager', 'ReadOnly', 'Technician', 'Dispatcher']);
    assert.ok(Object.isFrozen(NON_REP_ROLES));
    assert.deepEqual(APP_ROLES.filter(r => !NON_REP_ROLES.includes(r)), ['User'], 'the only rep role is User');
    for (const r of [undefined, 'Sales Rep']) assert.equal(NON_REP_ROLES.includes(r), false, `${String(r)} still counts, as before the list`);
    assert.equal(isTechnician('Technician'), true);
});

// mirrorRoleOf is gone (§0.163): the sync no longer reads or writes a role — the
// role is the row's, per org. tests/integration/org-roles.itest.mjs proves the sync
// leaves a row's role alone and makes a new member a rep.

// ── the server wiring ────────────────────────────────────────────────────────

// Five read through crmReadScope in place; the deals list reads through
// dealVisibleTo, which carries crmReadScope and is shared with the quotes (§0.155).
const CRM = [['accounts', 'accounts'], ['contacts', 'contacts'], ['tasks', 'tasks'],
             ['activities', 'activities'], ['leads', 'leads']];

test('dealVisibleTo: a Technician none; a rep her own by owner id, the unassigned only with the switch, never through null === null; a Manager narrowed by name; the org for the rest (§0.155)', () => {
    const mine = { ownerId: 'usr_me', salesRep: 'Me' }, theirs = { ownerId: 'usr_them', salesRep: 'Them' }, none = { ownerId: null, salesRep: '' };
    const rep = (o) => ({ role: 'User', callerId: 'usr_me', unassignedVisible: false, ...o });
    assert.equal(dealVisibleTo(mine, rep()), true);
    assert.equal(dealVisibleTo(theirs, rep()), false);
    assert.equal(dealVisibleTo(none, rep()), false, 'the switch OFF (absent): no unassigned deals');
    assert.equal(dealVisibleTo(none, rep({ unassignedVisible: true })), true, 'the switch ON');
    assert.equal(dealVisibleTo(none, rep({ callerId: null })), false, 'an unresolvable caller does not meet an unassigned deal through null === null');
    assert.equal(dealVisibleTo(mine, rep({ callerId: null })), false, 'and owns nothing');
    assert.equal(dealVisibleTo(mine, { role: 'ReadOnly', callerId: 'usr_me' }), true, 'ReadOnly reads like a rep');
    for (const d of [mine, theirs, none]) assert.equal(dealVisibleTo(d, { role: 'Technician', callerId: 'usr_me', unassignedVisible: true }), false);
    for (const role of ['Admin', 'Dispatcher', 'Manager']) for (const d of [mine, theirs, none]) assert.equal(dealVisibleTo(d, { role }), true, role);
    const mgr = { role: 'Manager', managedReps: ['Me'] };
    assert.equal(dealVisibleTo(mine, mgr), true);
    assert.equal(dealVisibleTo(theirs, mgr), false, 'a Manager narrowed to the reps named on their row in this org (§0.163)');
    assert.equal(dealVisibleTo(none, mgr), true, 'and the unassigned');
    assert.equal(dealVisibleTo(theirs, { role: 'Admin', managedReps: ['Me'] }), true, 'only a Manager is narrowed');
    assert.equal(dealVisibleTo(null, { role: 'Admin' }), false);
    assert.equal(dealVisibleTo(mine, { role: 'member', callerId: 'usr_me' }), true, 'a value that is not a role reads its own (and writes nothing — requireWrite)');
});

test('the six CRM GETs read through the read scope — none → nothing, own → the rep filter, all → the org', () => {
    for (const [file, key] of CRM) {
        const s = code(read(`netlify/functions/${file}.mjs`));
        assert.match(s, /import \{ crmReadScope(, roleLabelOf)? \} from '..\/..\/src\/utils\/roles\.js';/, `${file}: imports the rule directly (a suite that mocks auth.mjs still runs it)`);
        const get = s.slice(s.indexOf("if (event.httpMethod === 'GET') {"), s.indexOf(`JSON.stringify({ ${key}: results })`));
        assert.ok(get.length > 100, `${file}: the GET branch was found`);
        assert.ok(get.includes('const readScope = crmReadScope(userRole);'), file);
        assert.ok(get.includes("if (readScope === 'none') {\n                results = [];\n            } else if (readScope === 'own') {"), `${file}: none → [], own → the filter`);
        assert.ok(!get.includes('if (!canSeeAll(userRole)) {'), `${file}: the read no longer keys on the write authority`);
    }
    const opp = code(read('netlify/functions/opportunities.mjs'));
    assert.ok(opp.includes("import { dealVisibleTo } from '../../src/utils/roles.js';"), 'the deals list imports the rule directly (a suite that mocks auth.mjs still runs it)');
    const oppGet = opp.slice(opp.indexOf("if (event.httpMethod === 'GET') {"), opp.indexOf('JSON.stringify({ opportunities: results })'));
    assert.ok(oppGet.includes('const ctx = await dealReadContext(auth);') && oppGet.includes('results = results.filter(o => dealVisibleTo(o, ctx));'), 'the deals list reads through dealVisibleTo');
    assert.ok(!oppGet.includes('crmReadScope(') && !oppGet.includes('if (!canSeeAll(userRole)) {'), 'no second copy of the rule in the endpoint');
    assert.ok(code(read('src/utils/roles.js')).includes("if (ctx.role === 'Manager' && reps.length > 0) return !deal.salesRep || reps.includes(deal.salesRep);"), 'the Manager narrowing lives in the rule');
    const leads = code(read('netlify/functions/leads.mjs'));
    assert.ok(leads.includes('const unassignedVisible = await getUnassignedLeadsVisible(orgId);'), 'the leads policy stays inside the own branch');
});

test('the write gate is pure and re-exported: a Dispatcher refused by name, auth.mjs keeps sign-in', () => {
    const gate = code(read('netlify/functions/_roleGate.mjs'));
    assert.ok(gate.includes("from '../../src/utils/roles.js'") && !/@clerk\/backend|db\/index/.test(gate), 'pure — a mocked auth.mjs can re-export it');
    assert.ok(gate.includes('if (CRM_WRITE_ROLES.includes(auth?.userRole)) return null;'));
    assert.ok(gate.includes("if (isDispatcher(auth?.userRole)) {"));
    const auth = code(read('netlify/functions/auth.mjs'));
    assert.ok(auth.includes("import { requireWrite, requireRole } from './_roleGate.mjs';"));
    assert.ok(/export \{\s*APP_ROLES, isAppRole, isAdmin, isManager, canSeeAll, isReadOnly, isTechnician, isDispatcher,\s*requireWrite, requireRole,\s*\};/.test(auth), 'every name the endpoints import is still exported');
    assert.ok(!/export function requireWrite|const WRITE_ROLES/.test(auth), 'one gate, not two');
});

test('the directory: a whole-org reader gets role, team (its id too, §0.361) and territory; a rep still gets names alone', () => {
    const s = code(read('netlify/functions/users.mjs'));
    assert.ok(s.includes("import { crmReadScope } from '../../src/utils/roles.js';"));
    assert.ok(s.includes("const wholeOrgReader = crmReadScope(userRole) === 'all';"));
    assert.ok(s.includes('? { id: row.id, name: row.name, active: row.active, role: row.role, userType: row.role, team: row.team, teamId: row.teamId || null, territory: row.territory }\n        : { id: row.id, name: row.name, active: row.active });'));
    // The team's id is the one key read off the profile, by its SQL: no row carries the profile itself.
    assert.ok(s.includes("territory: users.territory, teamId: sql`${users.profile}->>'teamId'` })") && !/select\(\{ id: users\.id, name: users\.name[^)]*profile: users\.profile/.test(s));
    assert.ok(!/email|quota|profile/.test(s.slice(s.indexOf('const DIRECTORY_FIELDS'), s.indexOf('const DIRECTORY_FIELDS') + 340)), 'no email, quota or profile in the directory');
});

// ── no copy of the list anywhere in the client ─────────────────────────────

// A list that opens with two role names, in any form (`Object.freeze([…])` and `[…].includes(role)` passed until §0.448).
const ROLE = '(?:Admin|Manager|User|ReadOnly|Technician|Dispatcher)';
const roleListsIn = (s) => s.match(new RegExp(`\\[\\s*(['"])${ROLE}\\1\\s*,\\s*(['"])${ROLE}\\2`, 'g')) || [];
// Lists that are a rule of their own, each once, with its count.
const OWN_RULE = {
    'src/utils/aiModels.js': 2,    // what "Available to" offers: the setting's two choices
    'src/utils/quoteRules.js': 1,  // who an approval tier may name
    'src/utils/spiffClaims.js': 1, // who reads every SPIFF claim
};

test('no file but roles.js spells out a role list — not as <option>s, not as a Set or an array of role names', async () => {
    // Commit A (§0.151) moved five copies onto src/utils/roles.js; Jeff's "dispatcher
    // is not showing" (1 Oct) turned up four more it missed — the Users Export filter
    // (<option>Admin…</option>), the Pipeline Rep slicer, the Viewing bar and
    // activityView's write lists. The shape is what is pinned, not the instances.
    const { readdirSync, statSync } = await import('node:fs');
    const files = [];
    const walk = (dir) => { for (const n of readdirSync(new URL('../' + dir, import.meta.url))) { const p = `${dir}/${n}`; if (statSync(new URL('../' + p, import.meta.url)).isDirectory()) walk(p); else if (/\.(jsx?|mjs)$/.test(n)) files.push(p); } };
    walk('src');
    for (const made of ["new Set(['Admin', 'Manager'])", "= Object.freeze(['Manager', 'Admin'])", "['Admin','User'].includes(role)", '["Admin", "Manager"]']) assert.equal(roleListsIn(made).length, 1, made);
    const offenders = [];
    for (const f of files) {
        if (f === 'src/utils/roles.js') continue;
        const s = code(read(f));
        if (/<option(\s+value="[A-Za-z]+")?>\s*(Admin|Manager|User|ReadOnly|Technician|Dispatcher)\s*<\/option>/.test(s)) offenders.push(`${f}: a hard-coded role <option>`);
        if (roleListsIn(s).length !== (OWN_RULE[f] ?? 0)) offenders.push(`${f}: ${roleListsIn(s).length} role list(s) spelt out`);
        if (/userType !== 'Manager' && u\.userType !== 'Admin'/.test(s)) offenders.push(`${f}: a hand-rolled non-rep test`);
    }
    assert.deepEqual(offenders, [], 'take the roles from src/utils/roles.js');
});

// ── the client wiring ────────────────────────────────────────────────────────

test('the CRM tabs: canEdit is canEditCrm — a Dispatcher and ReadOnly see no edit controls', () => {
    for (const tab of ['AccountsTab', 'ContactsTab', 'HomeTab', 'PipelineTab', 'QuotesTab', 'TasksTab']) {
        const s = code(read(`src/Tabs/${tab}.jsx`));
        assert.ok(/import \{ canEditCrm[^}]*\} from '\.\.\/utils\/roles\.js';/.test(s), tab);
        assert.ok(/const canEdit +=\s*canEditCrm\(userRole\);/.test(s), tab);
        assert.ok(!/userRole === 'ReadOnly'|\bisReadOnly\b/.test(s), `${tab}: no second read-only test`);
    }
    assert.ok(code(read('src/Tabs/PipelineTab.jsx')).includes('{canEdit && ('), 'Pipeline\'s Add button');
    assert.ok(code(read('src/Tabs/PipelineTab.jsx')).includes('{canEdit && <button onClick={handleAddNew}'), 'and its mobile twin — shown on a phone to a Dispatcher it was a 403 waiting to happen');
    // Every quote the server sends — the deals rule, for every role (§0.156); a
    // Dispatcher's is the org's (dealVisibleTo, tests/integration/quotes-access).
    assert.ok(code(read('src/Tabs/QuotesTab.jsx')).includes('const visibleQuotes = useMemo(() => quotes || [], [quotes]);'), 'a Dispatcher reads every quote');
});

test('the banners say "CRM view only" for a Dispatcher', () => {
    for (const f of ['src/App.jsx', 'src/components/layout/AppHeader.jsx']) {
        const s = code(read(f));
        assert.ok(s.includes('{(isReadOnly || isDispatcher(userRole)) && ('), f);
        assert.ok(s.includes(": 'CRM view only'}"), f);
    }
});

test('Reports: a Dispatcher reads the whole org and slices it; the Rep slice and the rosters list reps only', () => {
    const s = code(read('src/Tabs/ReportsTab.jsx'));
    assert.ok(s.includes('const readsWholeOrg = isAdmin || isDispatcher(userRole);'));
    assert.ok(s.includes('const canSeeAll = readsWholeOrg || isManager;'));
    assert.ok(s.includes('const gateIds = roleGateOf(userRole, { me: myIdHere, users: roster, teams: settings.teams });'), 'the data gate (its rule, and the choices: tests/report-scope.test.mjs)');
    assert.ok(s.includes('{!readsWholeOrg && ('), 'the scope banner');
    // Activity History's pickers are the role's own lists since §0.363, off the same gate: a Dispatcher's the whole org's, a
    // Manager's narrowed to their team (both RENDERED: tests/history-screen.test.mjs).
    assert.equal(s.split('() => historyListsOf({ accounts, contacts, deals: linkDeals }, gateIds, { orgId, role: userRole }),').length - 1, 1, 'Activity History: accounts and contacts');
    assert.ok(s.includes('gateIds={gateIds}\n                                orgId={activeOrgId}'));
    assert.ok(code(read('src/utils/reportScope.js')).includes('const ROSTER_EXCLUDED = new Set(NON_REP_ROLES);'));
});
