// The Accounts tab's owner by id, and the Mine lists on the rule (state §0.356, B6 of the rep-deals rule;
// docs/design/rep-deals/DESIGN.md B6; ANSWERS.md Q10 A, Q3 A; Jeff, 14 Dec: "Add Assign Rep filter", "Separate columns",
// "None, say why", "Pipeline's rule + you"). THE GUARD:
//   - the Owner box offers members by id — for a role that reads the whole org, every active rep, every member who owns
//     an account here, and the viewer; for any other, the viewer alone — never a name off an account;
//   - Owner goes by owner id alone (an account lists under one person), Unassigned is every account with no member
//     owner (hasNoMemberOwner), and the Assign Rep — a typed name, no id — is its own box, by that name;
//   - the Owner cell, sort and export name the owner by id in Q4's words; the cell shows the Assign Rep only where the
//     account has no owner at all; the export's Owner is the owner alone, the Assign Rep its own column;
//   - Accounts' and Contacts' Mine is isMineOrOpen, Leads' isOwnedBy, in the org; a viewer with no member record here
//     sees none, said beside the list; an Owner filter on another member under Mine is said too;
//   - the Accounts tab waits for the team; a copy kept from what was sent carries the org it was sent to.
// AO1 the rule (src/utils/accountOwner.js); AO2 the tab and AO3 the filter panel, RENDERED; AO4 the wiring, Leads' Mine
// run as written; AO5 in SUITES.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ALL, UNASSIGNED, ownerChoicesOf, heldOwnerWords, ownerFilterHolds, assignRepChoicesOf, assignRepHolds, heldAssignRepWords, ownerCellOf, ownerSortKey, mineNoteOf, accountOwnerLineOf, formerOwnedOf } from '../src/utils/accountOwner.js';
import { rosterById, ownerShownOf, ownerExportName, isOwnedBy } from '../src/utils/recordOwner.js';
import { unarchived } from '../src/utils/pickLink.js';
import { TAB_LISTS } from '../src/utils/listLoads.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const require = createRequire(import.meta.url);
const ORG = 'org_ao_a';
const OTHER = 'org_ao_b';

// The team: Karen renamed since her account was saved (it carries "Karen Smith"); Ada an Admin who owns one; Dana a
// rep who owns none (she is only an Assign Rep); Mo a Manager who owns one, Max one who owns only a merged-away one;
// Ivy a deactivated rep who owns one in another org alone, Gus a deactivated rep who owns one here; two who share a name
// (named before §0.196). Rita was removed: her id is on an account, her row is gone.
const KAREN = { id: 'usr_ao_karen', name: 'Karen Russell', userType: 'User', role: 'User', active: true };
const ADA = { id: 'usr_ao_ada', name: 'Ada Admin', userType: 'Admin', role: 'Admin', active: true };
const DANA = { id: 'usr_ao_dana', name: 'Dana Rep', userType: 'User', role: 'User', active: true };
const MO = { id: 'usr_ao_mo', name: 'Mo Manager', userType: 'Manager', role: 'Manager', active: true };
const MAX = { id: 'usr_ao_max', name: 'Max Manager', userType: 'Manager', role: 'Manager', active: true };
const IVY = { id: 'usr_ao_ivy', name: 'Ivy Inactive', userType: 'User', role: 'User', active: false };
const GUS = { id: 'usr_ao_gus', name: 'Gus Gone', userType: 'User', role: 'User', active: false };
const TWIN1 = { id: 'usr_ao_twin1', name: 'Sam Twin', userType: 'User', role: 'User', active: true, email: ' sam1@ao.test ' };
const TWIN2 = { id: 'usr_ao_twin2', name: 'Sam Twin', userType: 'User', role: 'User', active: true };
const RITA = 'usr_ao_rita';
const USERS = [KAREN, ADA, DANA, MO, MAX, IVY, GUS, TWIN1, TWIN2];
const ROSTER = rosterById(USERS);
const acct = (id, ownerId, accountOwner, assignedRep, more = {}) => ({ id, orgId: ORG, name: id, ownerId, accountOwner, assignedRep, parentAccountId: null, ...more });
const ACCOUNTS = [
    acct('Karens Renamed Co', KAREN.id, 'Karen Smith', 'Karen Smith'),
    acct('Adas Own Co', ADA.id, 'Ada Admin', ''),
    acct('Assign Only Co', null, '', 'Dana Rep'),                  // UKG's case: an Assign Rep and no owner id
    acct('Assign Spaced Co', null, '', ' Dana Rep '),
    acct('Mos Mixed Co', MO.id, 'Mo Manager', 'Karen Russell'),     // Q10: under Mo alone, never under Karen
    acct('Nobodys Co', null, 'Nobody TEST3b', ''),                  // a name typed for no member
    acct('Ritas Co', RITA, 'Rita Removed', ''),                     // a removed member's id
    acct('Bare Co', null, '', ''),
    acct('Gus Co', GUS.id, 'Gus Gone', ''),
    acct('Maxs Merged Co', MAX.id, 'Max Manager', '', { mergeArchived: true, mergedIntoId: 'Bare Co' }),
    acct('Ivys Other Org Co', IVY.id, 'Ivy Inactive', '', { orgId: OTHER }),
    acct('Adas Other Org Co', ADA.id, 'Ada Admin', '', { orgId: OTHER }),
];
const LIVE_ANY = unarchived(ACCOUNTS);   // two orgs' rows: the org check is the rule's own
const LIVE = LIVE_ANY.filter((a) => a.orgId === ORG);   // what App hands the tab: this org's
const names = (rows) => rows.map((a) => a.id);
const labels = (choices) => choices.map((c) => c.label);

test('AO1 the rule: the Owner box by id, Owner by id alone, Unassigned, the Assign Rep box by its name, the cell, sort and export, the notes', () => {
    // The Owner box: Pipeline's rule + the viewer (Jeff: "Pipeline's rule + you").
    const full = ownerChoicesOf(USERS, LIVE_ANY, { me: ADA.id, orgId: ORG, wholeOrg: true });
    assert.deepEqual(labels(full), ['Ada Admin', 'Dana Rep', 'Gus Gone', 'Karen Russell', 'Mo Manager', 'Sam Twin (sam1@ao.test)', 'Sam Twin (member 2 of 2 of this name)'],
        'active reps, every owner here (an Admin, a Manager, a deactivated rep), the viewer — never Max (his only account merged away), Ivy (another org\'s), Rita (no member), a typed name');
    assert.deepEqual(full.map((c) => c.value).slice(0, 5), [ADA.id, DANA.id, GUS.id, KAREN.id, MO.id], 'by app id');
    assert.ok(labels(ownerChoicesOf(USERS, LIVE, { me: MAX.id, orgId: ORG, wholeOrg: true })).includes('Max Manager'), 'a viewer who owns none and is no rep is offered still: the box has no "Me"');
    assert.ok(!labels(ownerChoicesOf(USERS, LIVE, { me: MAX.id, orgId: ORG, wholeOrg: true })).includes('Ivy Inactive'));
    assert.ok(!labels(ownerChoicesOf(USERS, ACCOUNTS.filter((a) => a.orgId === OTHER), { me: KAREN.id, orgId: ORG, wholeOrg: true })).includes('Ivy Inactive'), 'another org\'s owner never offered');
    assert.deepEqual(labels(ownerChoicesOf(USERS, LIVE, { me: ADA.id, wholeOrg: true })), ['Dana Rep', 'Karen Russell', 'Sam Twin (sam1@ao.test)', 'Sam Twin (member 2 of 2 of this name)'], 'no org known: no account counts, the active reps alone');
    assert.deepEqual(ownerChoicesOf(USERS, LIVE, { me: KAREN.id, orgId: ORG }), [{ value: KAREN.id, label: 'Karen Russell' }], 'a role that reads its own: itself alone');
    assert.deepEqual(ownerChoicesOf(USERS, LIVE, { me: null, orgId: ORG }), [], 'a viewer not known here: nothing of their own');
    assert.deepEqual(ownerChoicesOf(USERS, LIVE, { me: 'usr_ao_nobody', orgId: ORG }), [], 'an id no member holds: nothing');
    // held Owner words
    assert.deepEqual([heldOwnerWords(ALL, full, USERS), heldOwnerWords(UNASSIGNED, full, USERS), heldOwnerWords(KAREN.id, full, USERS), heldOwnerWords('', full, USERS)], [null, null, null, null]);
    assert.equal(heldOwnerWords(IVY.id, full, USERS), 'Ivy Inactive', 'a member off the choices by their current name');
    assert.equal(heldOwnerWords(RITA, full, USERS), 'A former member', 'an id no member holds, in Q4\'s words');
    // Owner by id alone; Unassigned is no member owner (Q10 A)
    const by = (value) => names(LIVE.filter((a) => ownerFilterHolds(a, value, { byId: ROSTER, orgId: ORG })));
    assert.deepEqual(by(ALL), names(LIVE));
    assert.deepEqual(by(UNASSIGNED), ['Assign Only Co', 'Assign Spaced Co', 'Nobodys Co', 'Ritas Co', 'Bare Co'], 'no owner, a typed name, a removed member — an Assign Rep is no owner');
    assert.deepEqual(by(KAREN.id), ['Karens Renamed Co'], 'REGRESSION (Q10): Mo\'s account listed under its Assign Rep Karen, or Karen\'s missed under her old name');
    assert.deepEqual(by(DANA.id), [], 'REGRESSION (Q10): an Assign Rep is never the owner');
    assert.deepEqual(by(MO.id), ['Mos Mixed Co']);
    assert.deepEqual(names(ACCOUNTS.filter((a) => ownerFilterHolds(a, ADA.id, { byId: ROSTER, orgId: ORG }))), ['Adas Own Co'], 'another org\'s account on her id: never');
    assert.deepEqual(by(RITA), ['Ritas Co'], 'a held id matches its own still');
    // The Assign Rep box, by its typed name (Jeff: "Add Assign Rep filter")
    const reps = assignRepChoicesOf(LIVE);
    assert.deepEqual(reps, ['Dana Rep', 'Karen Russell', 'Karen Smith'], 'every Assign Rep held, trimmed, once, by name');
    assert.deepEqual(names(LIVE.filter((a) => assignRepHolds(a, 'Dana Rep'))), ['Assign Only Co', 'Assign Spaced Co']);
    assert.deepEqual(names(LIVE.filter((a) => assignRepHolds(a, 'Karen Russell'))), ['Mos Mixed Co'], 'the Assign Rep is its own filter');
    assert.deepEqual(names(LIVE.filter((a) => assignRepHolds(a, ALL))), names(LIVE));
    assert.deepEqual(assignRepChoicesOf(undefined), []);
    assert.deepEqual([heldAssignRepWords(ALL, reps), heldAssignRepWords('Dana Rep', reps), heldAssignRepWords('', reps)], [null, null, null]);
    assert.equal(heldAssignRepWords('Zed Old', reps), 'Zed Old (no account holds it now)');
    // The cell (Q4 words; the Assign Rep only where there is no owner at all)
    const cell = (id) => ownerCellOf(LIVE.find((a) => a.id === id), ROSTER);
    assert.deepEqual(cell('Karens Renamed Co'), { words: 'Karen Russell', name: 'Karen Russell', title: 'Karen Russell' }, 'REGRESSION: the name it was saved with');
    assert.deepEqual(cell('Mos Mixed Co').words, 'Mo Manager', 'the owner, not the Assign Rep');
    assert.deepEqual(cell('Nobodys Co'), { words: 'Nobody TEST3b (not a member)', name: 'Nobody TEST3b', title: 'Nobody TEST3b (not a member)' });
    assert.deepEqual(cell('Ritas Co').words, 'Rita Removed (former member)');
    assert.deepEqual(cell('Assign Only Co'), { words: 'Dana Rep', name: 'Dana Rep', title: 'Assign Rep: Dana Rep — the account has no owner' }, 'Q10: the Assign Rep shown where there is no owner, said on hover');
    assert.deepEqual(cell('Bare Co'), { words: '—', name: '', title: '' });
    assert.deepEqual(ownerCellOf({ ownerId: RITA }, ROSTER), { words: 'A former member', name: '', title: 'A former member' }, 'no name to draw an avatar from');
    // REVERSED in §0.368 (rep-deals Q5 A; Jeff, 18 Dec): a former member with no name holding an Assign Rep draws the Assign
    // Rep, said on hover — so an unread team (every owner former, none named) draws it too; the tab still waits for the team (AO4).
    assert.deepEqual(ownerCellOf({ ownerId: KAREN.id, assignedRep: 'Dana Rep' }, new Map()).words, 'Dana Rep', 'a team not read: the Assign Rep, as a former owner with no name draws (the tab waits for it, AO4)');
    assert.deepEqual(ownerCellOf({ ownerId: RITA, assignedRep: 'Dana Rep' }, ROSTER), { words: 'Dana Rep', name: 'Dana Rep', title: 'Assign Rep: Dana Rep — the account\'s owner is a former member' },
        'REGRESSION (§0.368, Q5 A): a former member\'s account with an Assign Rep drew "A former member" — the Assign Rep is drawn, the hover says whose it is');
    assert.equal(ownerCellOf({ ownerId: RITA, accountOwner: 'Rita Removed', assignedRep: 'Dana Rep' }, ROSTER).words, 'Rita Removed (former member)', 'a former member with a name: their name, as before');
    assert.equal(ownerCellOf({ ownerId: KAREN.id, assignedRep: 'Dana Rep' }, ROSTER).words, 'Karen Russell', 'a member: the owner, never the Assign Rep');
    // The sort: as the cell reads, none first
    assert.deepEqual([...LIVE].sort((a, b) => ownerSortKey(a, ROSTER).localeCompare(ownerSortKey(b, ROSTER))).map((a) => ownerSortKey(a, ROSTER)),
        ['', 'Ada Admin', 'Dana Rep', 'Dana Rep', 'Gus Gone', 'Karen Russell', 'Mo Manager', 'Nobody TEST3b (not a member)', 'Rita Removed (former member)']);
    // The export: Owner the owner alone (Jeff: "Separate columns")
    const exportOwner = (id) => ownerExportName(ownerShownOf(LIVE.find((a) => a.id === id), ROSTER, 'account'));
    assert.deepEqual(['Karens Renamed Co', 'Assign Only Co', 'Nobodys Co', 'Ritas Co', 'Bare Co'].map(exportOwner), ['Karen Russell', '', 'Nobody TEST3b', 'Rita Removed', ''],
        'REGRESSION (round trip): an Assign Rep written as the Owner — a file sent back makes them the owner');
    // The notes (Jeff: "None, say why")
    assert.equal(mineNoteOf({ me: null, mine: true, noun: 'accounts', one: 'account' }), 'You have no member record in this organization, so Mine shows no accounts — choose All to see every account you can.');
    assert.equal(mineNoteOf({ me: null, mine: true, noun: 'leads', one: 'lead' }), 'You have no member record in this organization, so Mine shows no leads — choose All to see every lead you can.');
    assert.equal(mineNoteOf({ me: null, mine: false, noun: 'accounts', one: 'account' }), null, 'All: nothing to say');
    assert.equal(mineNoteOf({ me: ADA.id, mine: true, noun: 'accounts', one: 'account', owner: KAREN.id, users: USERS }), 'Mine shows your own accounts and unassigned ones — choose All to see Karen Russell\'s.');
    assert.equal(mineNoteOf({ me: ADA.id, mine: true, noun: 'accounts', one: 'account', owner: RITA, users: USERS }), 'Mine shows your own accounts and unassigned ones — choose All to see a former member\'s.');
    for (const owner of [null, ALL, UNASSIGNED, ADA.id]) assert.equal(mineNoteOf({ me: ADA.id, mine: true, noun: 'accounts', one: 'account', owner, users: USERS }), null, String(owner));
    // Since §0.368 (F-9): Mine with Unassigned says where a removed member's accounts are, counted over the whole list.
    assert.equal(mineNoteOf({ me: ADA.id, mine: true, noun: 'accounts', one: 'account', owner: UNASSIGNED, users: USERS, formerOwned: 2 }), 'Mine shows your own accounts and unassigned ones — 2 accounts owned by a former member are under All.');
    assert.equal(mineNoteOf({ me: ADA.id, mine: true, noun: 'accounts', one: 'account', owner: UNASSIGNED, users: USERS, formerOwned: 1 }), 'Mine shows your own accounts and unassigned ones — 1 account owned by a former member is under All.');
    assert.equal(mineNoteOf({ me: ADA.id, mine: false, noun: 'accounts', one: 'account', owner: UNASSIGNED, users: USERS, formerOwned: 2 }), null, 'All shows them');
    assert.equal(mineNoteOf({ me: ADA.id, mine: true, noun: 'accounts', one: 'account', owner: ALL, users: USERS, formerOwned: 2 }), null, 'the Owner box at All: nothing to say');
    assert.equal(formerOwnedOf(LIVE, ROSTER), LIVE.filter((a) => ownerShownOf(a, ROSTER, 'account').kind === 'former').length);
    assert.ok(formerOwnedOf(LIVE, ROSTER) >= 1, 'the fixture holds a removed member\'s account');
    assert.equal(formerOwnedOf([{ ownerId: RITA }, { ownerId: KAREN.id }, { ownerId: null, accountOwner: 'Nobody' }, {}], ROSTER), 1, 'a removed member\'s alone — never a member\'s, a name\'s or none');
    assert.equal(formerOwnedOf(undefined, ROSTER), 0);
    // The one line (§0.368, F-7): the owner by id; where no member owns it and it holds an Assign Rep, both said.
    const line = (a, by = ROSTER, o) => accountOwnerLineOf(a, by, o);
    assert.deepEqual(line({ ownerId: KAREN.id, accountOwner: 'Karen Smith', assignedRep: 'Dana Rep' }), { words: 'Karen Russell', none: false }, 'a member: the name now, the Assign Rep not said');
    assert.deepEqual(line({ ownerId: null, assignedRep: 'Dana Rep' }), { words: 'Unassigned · Assign Rep Dana Rep', none: false }, 'REGRESSION (F-7): a typed Assign Rep read as the owner');
    assert.deepEqual(line({ ownerId: RITA, assignedRep: 'Dana Rep' }), { words: 'A former member · Assign Rep Dana Rep', none: false });
    assert.deepEqual(line({ ownerId: null, accountOwner: 'Nobody TEST3b', assignedRep: 'Dana Rep' }), { words: 'Nobody TEST3b (not a member) · Assign Rep Dana Rep', none: false });
    assert.deepEqual(line({ ownerId: null }), { words: 'Unassigned', none: true }, 'none: said where a line is drawn, left out where a fact is');
    assert.deepEqual(line({ ownerId: RITA }), { words: 'A former member', none: false });
    assert.deepEqual(line({ ownerId: KAREN.id }, new Map(), { unread: 'Loading the team…' }), { words: 'Loading the team…', none: false }, 'the team not read: the load\'s words, never "a former member"');
    assert.deepEqual(line({ accountOwner: 'Typed Name' }), { words: 'Typed Name', none: false }, 'a row with no owner id key (a search hit built elsewhere): its stored text');
    assert.deepEqual(line({ assignedRep: 'Dana Rep' }), { words: 'Dana Rep', none: false });
    assert.deepEqual(line({}), { words: '', none: true });
    assert.deepEqual(line(null), { words: '', none: true });
    assert.equal(mineNoteOf({ me: ADA.id, mine: false, noun: 'accounts', one: 'account', owner: KAREN.id, users: USERS }), null, 'All shows Karen\'s');
});

// ── Rendered ──
const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true }), useUser: () => ({ user: null }) };
const bundle = (contents, resolveDir) => {
    const out = buildSync({ stdin: { contents, resolveDir, loader: 'jsx', sourcefile: 'ao-entry.jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : require(id)), m, m.exports);
    return m.exports;
};
let mods = null;
const built = () => (mods ||= {
    ...bundle("export { default as AccountsTab } from './src/Tabs/AccountsTab.jsx'; export { default as ContactsTab } from './src/Tabs/ContactsTab.jsx'; export { default as LeadsTab } from './src/Tabs/LeadsTab.jsx'; export { AppProvider } from './src/AppContext.jsx';", fileURLToPath(ROOT)),
    FilterPanel: bundle(read('src/Tabs/AccountsTab.jsx') + '\nexport { FilterPanel };', fileURLToPath(new URL('src/Tabs/', ROOT))).FilterPanel,
});
const noop = () => {};
const HERE = ACCOUNTS.filter((a) => a.orgId === ORG);
const ctxOf = ({ me = ADA, role = 'Admin', accounts = HERE, contacts = [], leads = [] } = {}) => new Proxy({
    settings: { users: USERS }, leads, accounts, visibleAccounts: accounts, opportunities: [], contacts, visibleContacts: contacts, activities: [], tasks: [],
    loads: {}, activeOrgId: ORG, userRole: role, canSeeAll: role === 'Admin' || role === 'Manager', isMobile: false,
    myIdHere: me ? me.id : null, getSubAccounts: () => [], selectedAccounts: [], selectedContacts: [], contactsSortBy: 'lastName', exportingCSV: null,
}, { get(t, k) { if (k in t) return t[k]; if (typeof k === 'string' && /^(set|handle|show|load|add|export|soft|complete|fetch)/.test(k)) return noop; return undefined; } });
const withStore = (store, fn) => {
    const was = globalThis.localStorage, hadWindow = 'window' in globalThis;
    globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: noop, removeItem: noop };
    if (!hadWindow) globalThis.window = {};
    try { return fn(); } finally { if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; if (!hadWindow) delete globalThis.window; }
};
const draw = (Tab, ctx, store) => withStore(store, () => {
    const m = built();
    return renderToStaticMarkup(createElement(m.AppProvider, { value: ctx }, createElement(m[Tab])));
});
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '\'').replace(/&quot;/g, '"').replace(/\s+/g, ' ');
const ALL_SCOPE = { 'tab:accounts:scope': 'all', 'accounts:view': 'list' };

test('AO2 the tab: each account\'s owner by id in the cell, the Assign Rep only where there is no owner; Mine by the rule, in the org, a viewer with no member record told — RENDERED', () => {
    const html = draw('AccountsTab', ctxOf(), ALL_SCOPE);
    const t = text(html);
    for (const [words, title] of [['Karen Russell', 'Karen Russell'], ['Mo Manager', 'Mo Manager'], ['Nobody TEST3b (not a member)', null], ['Rita Removed (former member)', null], ['Dana Rep', 'Assign Rep: Dana Rep — the account has no owner']]) {
        const esc = words.replace(/[()]/g, (c) => '\\' + c);
        assert.match(html, new RegExp(`<span title="${(title || words).replace(/[()]/g, (c) => '\\' + c)}"[^>]*>${esc}</span>`), `the cell draws ${words}`);
    }
    assert.ok(!t.includes('Karen Smith'), 'REGRESSION (§0.356): a renamed member\'s account drawn under the name it was saved with');
    // The Owner cell itself (its span alone clips; the Industry, Pipeline, Deals and Last Contact cells draw a dash too)
    const OWNER_SPAN = /<span style="font-size:11px;color:[^";]*;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">([^<]*)<\/span>/g;
    assert.deepEqual([...draw('AccountsTab', ctxOf({ accounts: [LIVE.find((a) => a.id === 'Bare Co')] }), ALL_SCOPE).matchAll(OWNER_SPAN)].map((m) => m[1]), ['—'], 'an account with no owner and no Assign Rep: none, in its Owner cell');
    assert.ok(!/Filter\s*·/.test(t), 'REGRESSION: the tab opens with a filter counted (each box starts at All)');
    // The avatar: drawn from the plain name, none for — or a former member with no name left
    const AVATAR = /width:22px;height:22px;border-radius:50%[^>]*>([^<]*)</g;
    const avatars = (rows) => [...draw('AccountsTab', ctxOf({ accounts: rows }), ALL_SCOPE).matchAll(AVATAR)].map((m) => m[1]);
    assert.deepEqual(avatars([LIVE.find((a) => a.id === 'Bare Co'), acct('Ghost Co', RITA, '', '')]), [], 'REGRESSION: an avatar for — or \'A former member\'');
    assert.deepEqual(avatars([LIVE.find((a) => a.id === 'Karens Renamed Co'), LIVE.find((a) => a.id === 'Assign Only Co')]).sort(), ['DR', 'KR'], 'the owner\'s, else the Assign Rep\'s, initials');
    // Mine: hers and the open pool (no owner id), in this org
    const mine = text(draw('AccountsTab', ctxOf({ accounts: ACCOUNTS }), { 'accounts:view': 'list' }));
    for (const own of ['Adas Own Co', 'Assign Only Co', 'Nobodys Co', 'Bare Co']) assert.ok(mine.includes(own), own);
    for (const not of ['Karens Renamed Co', 'Ritas Co', 'Mos Mixed Co', 'Adas Other Org Co', 'Ivys Other Org Co']) assert.ok(!mine.includes(not), `REGRESSION: Mine lists ${not}`);
    // A viewer with no member record here: none, said (Jeff: "None, say why")
    const nobody = draw('AccountsTab', ctxOf({ me: null }), { 'accounts:view': 'list' });
    assert.ok(!text(nobody).includes('Bare Co') && !text(nobody).includes('Nobodys Co'), 'REGRESSION (null === null): a viewer not known here held the open pool as theirs');
    assert.match(nobody, /role="status"[^>]*>You have no member record in this organization, so Mine shows no accounts — choose All to see every account you can\.</);
    assert.ok(!draw('AccountsTab', ctxOf(), ALL_SCOPE).includes('role="status"'), 'All: nothing said');
    // Contacts: Mine on the rule, said the same way
    const CONTACTS = [{ id: 'c1', firstName: 'Own', lastName: 'Contact', orgId: ORG, ownerId: ADA.id }, { id: 'c2', firstName: 'Open', lastName: 'Contact', orgId: ORG, ownerId: null },
        { id: 'c3', firstName: 'Karens', lastName: 'Contact', orgId: ORG, ownerId: KAREN.id }, { id: 'c4', firstName: 'Other', lastName: 'Orgs', orgId: OTHER, ownerId: ADA.id }];
    const ct = text(draw('ContactsTab', ctxOf({ contacts: CONTACTS }), {}));
    assert.ok(ct.includes('Own') && ct.includes('Open') && !ct.includes('Karens') && !ct.includes('Orgs'), `Contacts' Mine: hers and the open pool, in the org — ${ct.slice(0, 200)}`);
    const ctNobody = draw('ContactsTab', ctxOf({ me: null, contacts: CONTACTS }), {});
    assert.ok(!text(ctNobody).includes('Open Contact'), 'REGRESSION (null === null) on Contacts');
    assert.match(ctNobody, /role="status"[^>]*>You have no member record in this organization, so Mine shows no contacts — choose All to see every contact you can\.</);
    // Leads: Mine strictly the member's own; none here, said
    const LEADS = [{ id: 'ld1', orgId: ORG, ownerId: null, firstName: 'Open', lastName: 'Lead', company: 'Open Lead Co', status: 'New' }];
    const ldNobody = draw('LeadsTab', ctxOf({ me: null, leads: LEADS }), {});
    assert.match(ldNobody, /role="status"[^>]*>You have no member record in this organization, so Mine shows no leads — choose All to see every lead you can\.</);
    assert.ok(!draw('LeadsTab', ctxOf({ leads: LEADS }), { 'tab:leads:scope': 'all' }).includes('role="status"'), 'All: nothing said');
});

const drawPanel = (props) => withStore({}, () => {
    const { AppProvider, FilterPanel } = built();
    const base = { open: true, onClose: noop, onApply: noop, industries: [], settings: { users: USERS },
        currentFilters: { industry: '__all__', owner: '__all__', assignRep: '__all__', hasPipe: '__all__', accountType: '__all__', accountSegment: '__all__' },
        ownerChoices: ownerChoicesOf(USERS, LIVE, { me: ADA.id, orgId: ORG, wholeOrg: true }), assignRepChoices: assignRepChoicesOf(LIVE) };
    return renderToStaticMarkup(createElement(AppProvider, { value: ctxOf() }, createElement(FilterPanel, { ...base, ...props, currentFilters: { ...base.currentFilters, ...(props.currentFilters || {}) } })));
});
const selected = (html) => [...html.matchAll(/<option([^>]*)selected=""([^>]*)>([^<]*)<\/option>/g)].map((m) => m[3]);
const optionsOf = (html, label) => {
    const box = html.slice(html.indexOf(`>${label}</label>`));
    return [...box.slice(0, box.indexOf('</select>')).matchAll(/<option value="([^"]*)"([^>]*)>([^<]*)<\/option>/g)].map((m) => [m[1], m[3], /disabled/.test(m[2])]);
};

test('AO3 the filter panel: the Owner box by id, the Assign Rep box by name; a value off the choices drawn as itself, disabled — RENDERED', () => {
    const html = drawPanel({});
    const owners = optionsOf(html, 'Owner');
    assert.deepEqual(owners.map((o) => o[1]), ['All owners', 'Unassigned', 'Ada Admin', 'Dana Rep', 'Gus Gone', 'Karen Russell', 'Mo Manager', 'Sam Twin (sam1@ao.test)', 'Sam Twin (member 2 of 2 of this name)']);
    assert.deepEqual(owners.slice(0, 2).map((o) => o[0]), [ALL, UNASSIGNED], 'All and Unassigned are the rule\'s own values');
    assert.deepEqual([ALL, UNASSIGNED], ['__all__', '__unassigned__'], 'the panel\'s state starts on these strings (AccountsTab.jsx panelFilters)');
    assert.deepEqual(owners.slice(2).map((o) => o[0]), [ADA.id, DANA.id, GUS.id, KAREN.id, MO.id, TWIN1.id, TWIN2.id], 'REGRESSION: an Owner choice by name');
    assert.ok(!owners.some((o) => /Nobody TEST3b|Karen Smith/.test(o[1])), 'never a name off an account as an owner');
    assert.deepEqual(optionsOf(html, 'Assign Rep').map((o) => o[1]), ['All Assign Reps', 'Dana Rep', 'Karen Russell', 'Karen Smith'], 'Jeff: "Add Assign Rep filter"');
    assert.deepEqual(selected(drawPanel({ currentFilters: { owner: KAREN.id } })), ['All industries', 'Karen Russell', 'All Assign Reps', 'Any', 'All segments', 'All types'], 'opens on the filter as it stands');
    const held = drawPanel({ currentFilters: { owner: IVY.id, assignRep: 'Zed Old' } });
    assert.ok(optionsOf(held, 'Owner').some(([v, l, d]) => v === IVY.id && l === 'Ivy Inactive' && d), 'a member off the choices: drawn as themselves, disabled (§0.320)');
    assert.ok(optionsOf(held, 'Assign Rep').some(([v, l, d]) => v === 'Zed Old' && l === 'Zed Old (no account holds it now)' && d));
    assert.deepEqual(selected(held).slice(1, 3), ['Ivy Inactive', 'Zed Old (no account holds it now)'], 'REGRESSION (guide §16): a held value drawn as "All"');
    assert.ok(optionsOf(drawPanel({ currentFilters: { owner: RITA } }), 'Owner').some(([v, l, d]) => v === RITA && l === 'A former member' && d));
    // a Sales Rep's box: themselves
    const rep = drawPanel({ ownerChoices: ownerChoicesOf(USERS, LIVE, { me: KAREN.id, orgId: ORG, wholeOrg: false }) });
    assert.deepEqual(optionsOf(rep, 'Owner').map((o) => o[1]), ['All owners', 'Unassigned', 'Karen Russell']);
});

test('AO4 the wiring: Mine, the Owner and Assign Rep filters, the cell, sort and export by the rule; the tab waits for the team; a kept copy carries its org; Leads\' Mine run as written', () => {
    const a = read('src/Tabs/AccountsTab.jsx');
    const once = (s, x, why = x) => assert.equal(s.split(x).length - 1, 1, why);
    once(a, "        return scope === 'mine' ? live.filter(r => isMineOrOpen(r, myIdHere, { orgId: activeOrgId })) : live;\n    }, [scope, allVisibleAccounts, myIdHere, activeOrgId]);");
    once(a, "        const seen = unarchived(allVisibleAccounts);\n", 'the boxes offer what a live account holds — never a merged-away one');
    // Repointed in §0.368 (F-9): the box's choices carry the removed members' accounts counted over the same live list.
    once(a, "        return { owners: ownerChoicesOf(settings?.users, seen, { me: myIdHere, orgId: activeOrgId, wholeOrg }), assignReps: assignRepChoicesOf(seen), industries: [...new Set(seen.map(a => a.verticalMarket || a.industry).filter(Boolean))].sort(), formerOwned: formerOwnedOf(seen, rosterById(settings?.users)) };");
    once(a, "    const wholeOrg   = crmReadScope(userRole) === 'all';");
    once(a, "            list = list.filter(a => ownerFilterHolds(a, panelFilters.owner, { byId: roster, orgId: activeOrgId }));");
    once(a, "            list = list.filter(a => assignRepHolds(a, panelFilters.assignRep));");
    once(a, "    }, [visibleAccounts, search, warmthFilter, warmthMap, panelFilters, roster, activeOrgId, group]);");
    once(a, "                case 'owner':    return dir * ownerSortKey(a, roster).localeCompare(ownerSortKey(b, roster));");
    once(a, "                ownerExportName(ownerShownOf(a, roster, 'account')),\n                a.assignedRep || '',\n");
    once(a, "'Owner', 'Assign Rep', 'Pipeline Revenue'");
    once(a, "    const owner = ownerCellOf(account, roster);");
    once(a, "        getSubAccounts, roster,\n");
    once(a, "                    ownerChoices={boxChoices.owners}\n                    assignRepChoices={boxChoices.assignReps}\n");
    once(a, "    const mineNote = mineNoteOf({ me: myIdHere, mine: scope === 'mine', noun: 'accounts', one: 'account', owner: panelFilters.owner, users: settings?.users, formerOwned: boxChoices.formerOwned });");
    once(a, "            {mineNote && <div role=\"status\"");
    once(a, "        onApply({ industry, owner, assignRep, hasPipe, accountType, accountSegment });");
    once(a, "<select value={owner} onChange={e => setOwner(e.target.value)} style={selStyle}>", 'the Owner box sets the owner');
    once(a, "<select value={assignRep} onChange={e => setAssignRep(e.target.value)} style={selStyle}>", 'the Assign Rep box sets the Assign Rep, not the owner');
    once(a, "<option value={UNASSIGNED}>Unassigned</option>", 'Unassigned is the rule\'s value');
    once(a, "owner: '__all__', assignRep: '__all__', hasPipe: '__all__',", 'each box starts at All');
    once(a, "        setOwner('__all__');\n        setAssignRep('__all__');\n", 'Reset clears the Assign Rep too');
    once(a, "            setAssignRep(currentFilters.assignRep     || '__all__');", 'the box opens on the filter as it stands');
    once(a, "        panelFilters.assignRep   !== '__all__',", 'the Filter count counts it');
    once(a, "                ownerCellOf(a, roster).name.toLowerCase().includes(q)", 'search finds the owner by the name the cell draws');
    for (const gone of ['effectiveOwner', 'settingsUsers', 'accountOwners', 'a.accountOwner === panelFilters.owner', 'a.assignedRep === panelFilters.owner', 'currentUserId'])
        assert.ok(!a.includes(gone), `REGRESSION: ${gone}`);
    assert.ok(TAB_LISTS.accounts.includes('users'), 'the tab waits for the team: an unread one reads every owner as former and Unassigned as every account');
    const c = read('src/Tabs/ContactsTab.jsx');
    once(c, "        return scope === 'mine' ? live.filter(r => isMineOrOpen(r, myIdHere, { orgId: activeOrgId })) : live;");
    once(c, "    const mineNote = mineNoteOf({ me: myIdHere, mine: scope === 'mine', noun: 'contacts', one: 'contact' });");
    once(c, "            {mineNote && <div role=\"status\"");
    const l = read('src/Tabs/LeadsTab.jsx');
    once(l, "    const mineNote = mineNoteOf({ me: myIdHere, mine: scope === 'mine', noun: 'leads', one: 'lead' });");
    once(l, "            {mineNote && <div role=\"status\"");
    // Leads' Mine, run as written over the tab's own norm: only the member's own, in the org (Q3 A)
    const normSrc = l.slice(l.indexOf('const norm = (l) => ({'), l.indexOf('\n});', l.indexOf('const norm = (l) => ({')) + 4);
    const norm = new Function(`${normSrc}\nreturn norm;`)();
    const mineLine = l.match(/\n {8}\? (allLeads\.filter\(l => isOwnedBy\(l, myIdHere, \{ orgId: activeOrgId \}\)\))\n/)[1];
    const mineOf = (rows, myIdHere, activeOrgId = ORG) => new Function('allLeads', 'isOwnedBy', 'myIdHere', 'activeOrgId', `return ${mineLine};`)(rows.map(norm), isOwnedBy, myIdHere, activeOrgId).map((x) => x.id);
    const LEADS = [{ id: 'L1', orgId: ORG, ownerId: KAREN.id, assignedTo: 'Karen Smith' }, { id: 'L2', orgId: ORG, ownerId: null }, { id: 'L3', orgId: OTHER, ownerId: KAREN.id }, { id: 'L4', orgId: ORG, ownerId: ADA.id }];
    assert.deepEqual(mineOf(LEADS, KAREN.id), ['L1'], 'hers alone — never the open pool, another org\'s, another\'s');
    assert.deepEqual(mineOf(LEADS, null), [], 'no member here: none');
    // A copy kept from what was sent carries the org it was sent to
    const m = read('src/components/layout/ModalLayer.jsx');
    assert.ok(m.includes('setAccounts(prev => [...prev, ...acc.landed.map(r => ({ ...r, orgId: askedOrg }))]);'), 'a contact import\'s new companies');
    assert.ok(m.includes("heldAsStamped(res.landed, 'assignedRep', currentUserId, currentUser).map(r => ({ ...r, orgId: askedOrg }))"), 'a contact import\'s contacts');
    assert.ok(m.includes('onLanded: (landed) => setAccounts(prev => [...prev, ...landed.map(r => ({ ...r, orgId: askedOrg }))])'), 'an account import\'s accounts');
    // Repointed in §0.368 (A2): the copy kept is the copy sent without its left-out marker (leaveOut.js shownRow); in §0.379 an
    // edit's is the list's row with what was sent laid over it (tests/account-rail.test.mjs AR1e runs it).
    assert.ok(read('src/hooks/useAccounts.js').includes("const saved = data.account || (method === 'PUT' ? { ...(editingAccount || editingSubAccount), ...sentBody(payload) } : { ...shownRow(payload), orgId: askedOrg });"), 'an account create\'s copy sent');
    assert.ok(read('src/hooks/useContacts.js').includes('data.contact || { ...newContact, orgId: askedOrg }'), 'a contact create\'s copy sent');
    assert.ok(read('src/components/rails/AccountPicker.jsx').includes('const saved = data.account || { ...newAccount, orgId: askedOrg };'), 'a picker create\'s copy sent');
    // what is sent is unchanged: the org is the server's
    assert.ok(read('src/components/rails/AccountPicker.jsx').includes('body: JSON.stringify(newAccount),'));
});

test('AO6 (§0.368, F-7, F-11; ModalLayer\'s task popups — "Left by §0.366" (i)): an account\'s owner where it is named beside other facts is the one line by id — the header\'s search rows, Meeting prep, the merge and duplicate cards, Reports\' glance — and a task popup\'s owner by id; none left out where a fact is — RUN as written', async () => {
    const { ownerLineWords } = await import('../src/utils/recordOwner.js');
    const { accountOwnerWords } = await import('../src/utils/historyEvents.js');
    // a task's owner line: the member's name now, a former member said so, none nothing, the team not read its words
    assert.equal(ownerLineWords({ ownerId: KAREN.id, assignedTo: 'Karen Smith' }, ROSTER, 'task'), 'Karen Russell', 'REGRESSION: a task popup named the name the task was saved with');
    assert.equal(ownerLineWords({ ownerId: RITA, assignedTo: 'Rita Removed' }, ROSTER, 'task'), 'Rita Removed (former member)');
    assert.equal(ownerLineWords({ ownerId: RITA, assignedTo: 'Rita Removed' }, new Map(), 'task', 'Loading the team…'), 'Loading the team…');
    assert.equal(ownerLineWords({ ownerId: null, assignedTo: '' }, ROSTER, 'task'), '', 'none: no Assigned row');
    assert.equal(ownerLineWords({ ownerId: null, assignedTo: 'Typed Name' }, ROSTER, 'task'), 'Typed Name (not a member)');
    // Reports' glance: the one line, words always (it draws "Owner" itself)
    assert.equal(accountOwnerWords({ ownerId: null, assignedRep: 'Dana Rep' }, ROSTER), 'Unassigned · Assign Rep Dana Rep');
    assert.equal(accountOwnerWords({ ownerId: KAREN.id, accountOwner: 'Karen Smith' }, ROSTER), 'Karen Russell');
    // the duplicate cards: the app's own account by the scan row's id (the server's row carries no owner id — F-11)
    const ds = read('src/Tabs/DuplicateScanView.jsx');
    const factSrc = ds.slice(ds.indexOf('function ownerFactOf('), ds.indexOf('\n}\n', ds.indexOf('function ownerFactOf(')) + 2);
    const { accountOwnerLineOf } = await import('../src/utils/accountOwner.js');
    const ownerFactOf = new Function('accountOwnerLineOf', `${factSrc}\nreturn ownerFactOf;`)(accountOwnerLineOf);
    const app = new Map([['a1', { id: 'a1', ownerId: KAREN.id, accountOwner: 'Karen Smith' }], ['a2', { id: 'a2', ownerId: null, accountOwner: '' }]]);
    const scope = { byAccountId: app, roster: ROSTER, unread: '' };
    assert.equal(ownerFactOf({ id: 'a1', accountOwner: 'Karen Smith' }, scope), 'Karen Russell', 'REGRESSION (F-11): a card named the owner by the name the account was saved with');
    assert.equal(ownerFactOf({ id: 'a2', accountOwner: '' }, scope), '', 'none: no Owner fact');
    assert.equal(ownerFactOf({ id: 'a9', accountOwner: 'Server Text' }, scope), 'Server Text', 'a row the app does not hold: its own text');
    assert.equal(ownerFactOf({ id: 'a1' }, { ...scope, roster: new Map(), unread: 'Loading the team…' }), 'Loading the team…');
    // The view's own scope and its ownerOf, RUN as written over the app's lists (the review of §0.368: the roster it builds
    // from the team, never handed in — an empty one drew every owned account a former member's, the suite green).
    const scopeSrc = ds.slice(ds.indexOf('    const ownerScope = React.useMemo(() => ({'), ds.indexOf('\n', ds.indexOf('    const ownerOf = (a) => ownerFactOf(a, ownerScope);')));
    const viewOwnerOf = (users, unread = '') => new Function('React', 'accounts', 'settings', 'loads', 'rosterById', 'unreadWords', 'ownerFactOf', `${scopeSrc}\nreturn ownerOf;`)(
        { useMemo: (f) => f() }, [...app.values()], { users }, {}, rosterById, () => unread, ownerFactOf);
    assert.equal(viewOwnerOf(USERS)({ id: 'a1', accountOwner: 'Karen Smith' }), 'Karen Russell', 'REGRESSION (the review of §0.368): the duplicate cards read no team — every owner a former member');
    assert.equal(viewOwnerOf(USERS)({ id: 'a2', accountOwner: '' }), '');
    assert.equal(viewOwnerOf([], 'Loading the team…')({ id: 'a1' }), 'Loading the team…');
    // the header's search rows: the line, none left out — run as written
    const h = read('src/components/layout/AppHeader.jsx');
    // The roster line and the row's line, RUN together as written (the review of §0.368: the roster is the header's own, from
    // the team — an empty one drew every owned account in the search a former member's, the suite green).
    const lineSrc = h.match(/\n( {4}const roster = React\.useMemo\(\(\) => rosterById\(settings\?\.users\), \[settings\?\.users\]\);\n {4}const accountOwnerLine = \(a\) => \{.*\};)\n/)[1];
    const headerLine = (users, loads) => new Function('React', 'rosterById', 'settings', 'accountOwnerLineOf', 'unreadWords', 'loads', `${lineSrc}\nreturn accountOwnerLine;`)(
        { useMemo: (f) => f() }, rosterById, { users }, accountOwnerLineOf, () => (loads ? '' : 'Loading the team…'), loads);
    assert.equal(headerLine(USERS, {})({ ownerId: null, assignedRep: 'Dana Rep' }), 'Unassigned · Assign Rep Dana Rep', 'REGRESSION (F-7): a typed Assign Rep read as the owner in the search');
    assert.equal(headerLine(USERS, {})({ ownerId: null }), '', 'none: left out of the line');
    assert.equal(headerLine(USERS, {})({ ownerId: KAREN.id, accountOwner: 'Karen Smith' }), 'Karen Russell', 'REGRESSION (the review of §0.368): the search read no team — a member drawn a former member');
    assert.equal(headerLine([], null)({ ownerId: KAREN.id, accountOwner: 'Karen Smith' }), 'Loading the team…', 'the team not read: its words');
    // each site reads the line
    for (const [f, p] of [['src/components/layout/AppHeader.jsx', 'accountOwnerLine(a), od > 0'],
        ['src/components/layout/MeetingPrepPanel.jsx', "['Owner', (({ words, none }) => (none ? null : words))(accountOwnerLineOf(matchedAccount, rosterById(settings?.users), { unread: unreadWords(loads, ['users']) }))"],
        ['src/components/modals/MergeReviewModal.jsx', '{levelName(acc.accountTier)} · {accountOwnerLineOf(acc, roster, { unread }).words}'],
        ['src/Tabs/DuplicateScanView.jsx', "['Owner', owner],"], ['src/Tabs/DuplicateScanView.jsx', '<AccountFacts a={pair.a} owner={ownerOf(pair.a)} />'],
        ['src/components/layout/ModalLayer.jsx', "const taskOwnerLine = (task) => ownerLineWords(task, rosterById(settings?.users), 'task', unreadWords(loads, ['users']));"],
        ['src/components/layout/ModalLayer.jsx', '{reminderOwner}</span>'], ['src/components/layout/ModalLayer.jsx', '{dueOwner}</span>']]) assert.ok(read(f).includes(p), `${f}: ${p}`);
    for (const [f, gone] of [['src/components/layout/MeetingPrepPanel.jsx', 'matchedAccount.accountOwner'], ['src/Tabs/DuplicateScanView.jsx', 'a.accountOwner || a.assignedRep'],
        ['src/components/layout/ModalLayer.jsx', 'taskReminderPopup.assignedTo'], ['src/components/layout/ModalLayer.jsx', 'taskDuePopup.assignedTo']]) assert.ok(!read(f).includes(gone), `REGRESSION: ${f} draws the stored name — ${gone}`);
});

test('AO5: this file is graded by the harness (§0.356)', () => {
    const suites = readFileSync(new URL('scripts/mutate-import.mjs', ROOT), 'utf8').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/account-owner.test.mjs'), 'SUITES runs this file');
});
