// tests/history-screen.test.mjs — Reports' Activity History, drawn, pressed and printed (state §0.363).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HISTORY_PERIODS, historyCutoff, inHistoryPeriod, dealDayOf, dealEventOf, accountOwnerWords, ownerMailOf, OWNER_EMAIL_HIDDEN } from '../src/utils/historyEvents.js';
import { historyListsOf } from '../src/utils/reportScope.js';
import { recordChoices, twinSubs } from '../src/utils/recordChoices.js';
import { rosterById } from '../src/utils/recordOwner.js';
import { PRINT_BLOCKED } from '../src/utils/refusalWords.js';
import { isoLocal, timelineBucket } from '../src/utils/dateLocal.js';
import { keptMemos } from './helpers/keptReact.mjs';
import { settled } from './helpers/settled.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const require = createRequire(import.meta.url);
const ORG = 'org_hs_a';
const daysAgo = (n) => { const t = new Date(); return isoLocal(new Date(t.getFullYear(), t.getMonth(), t.getDate() - n, 12)); };

// Ana was "Ana Old" when every record below was saved; two members are called Sam Lee; Gus is deactivated, Lou is off the list; Pat has a made-up address.
const USERS = [
    { id: 'usr_ada', name: 'Ada Admin', userType: 'Admin', active: true, email: 'ada@acme.test' },
    { id: 'usr_mia', name: 'Mia Manager', userType: 'Manager', active: true, email: 'mia@acme.test', teamId: 'team_w', team: 'West' },
    { id: 'usr_ana', name: 'Ana New', userType: 'User', active: true, email: 'ana@acme.test', teamId: 'team_w', team: 'West' },
    { id: 'usr_sam1', name: 'Sam Lee', userType: 'User', active: true, email: 'sam.one@acme.test' },
    { id: 'usr_sam2', name: 'Sam Lee', userType: 'User', active: true, email: 'sam.two+x@acme.test' },
    { id: 'usr_gus', name: 'Gus Gone', userType: 'User', active: false, email: 'gus@acme.test' },
    { id: 'usr_pat', name: 'Pat Blank', userType: 'User', active: true, email: '' },
];
const acct = (id, name, ownerId, accountOwner, o) => ({ id, name, orgId: ORG, ownerId, accountOwner, ...o });
const ACCOUNTS = [
    acct('a_ana', 'Anaco', 'usr_ana', 'Ana Old'), acct('a_sam1', 'Samone', 'usr_sam1', 'Sam Lee'), acct('a_sam2', 'Samtwo', 'usr_sam2', 'Sam Lee'),
    acct('a_none', 'Nobodys', null, '', { assignedRep: 'Rita Typed' }), acct('a_gone', 'Mergedco', 'usr_ana', 'Ana Old', { mergeArchived: true, mergedIntoId: 'a_ana' }),
];
const CONTACTS = [
    { id: 'c_ana', firstName: 'Cora', lastName: 'Ana', orgId: ORG, ownerId: 'usr_ana', assignedRep: 'Ana Old', accountId: 'a_ana' },
    { id: 'c_named', firstName: 'Ned', lastName: 'Named', orgId: ORG, ownerId: 'usr_sam1', assignedRep: 'Sam Lee' },
    { id: 'c_old', firstName: 'Olga', lastName: 'Merged', orgId: ORG, ownerId: null, mergeArchived: true, mergedIntoId: 'c_kept' },
    { id: 'c_kept', firstName: 'Kit', lastName: 'Kept', orgId: ORG, ownerId: 'usr_sam2', assignedRep: 'Sam Lee' },
    { id: 'c_none', firstName: 'Nan', lastName: 'None', orgId: ORG, ownerId: null, opportunityId: 'o_open' },
];
const deal = (id, o) => ({ id, orgId: ORG, ownerId: 'usr_ana', salesRep: 'Ana Old', opportunityName: id, account: 'Anaco', accountId: 'a_ana', contactIds: ['c_ana'], arr: 1000, createdDate: daysAgo(900), ...o });
const DEALS = [
    deal('o_won', { opportunityName: 'Won lately', stage: 'Closed Won', wonDate: daysAgo(10), forecastedCloseDate: daysAgo(400), updatedAt: `${daysAgo(0)}T12:00:00` }),
    deal('o_lost', { opportunityName: 'Lost long ago', stage: 'Closed Lost', lostDate: daysAgo(800), updatedAt: `${daysAgo(0)}T12:00:00` }),
    deal('o_open', { opportunityName: 'Open one', stage: 'Proposal', createdDate: daysAgo(20), contactIds: ['c_ana', 'c_named', 'c_old'] }),
];
const LOGS = { activities: [
    { id: 'l1', type: 'Call', subject: 'Roof call', opportunityId: 'o_open', ownerId: 'usr_ana', author: 'Ana Old', date: daysAgo(3) },
    { id: 'l2', type: 'Email', subject: 'Old mail', opportunityId: 'o_open', ownerId: 'usr_left', author: 'Lou Left', date: daysAgo(300) },
    { id: 'l3', type: 'Note', subject: 'Dayless note', opportunityId: 'o_open', ownerId: null, author: '' },
], tasks: [
    { id: 't1', type: 'Call', title: 'Planned visit', opportunityId: 'o_open', ownerId: 'usr_sam1', assignedTo: 'Sam Old', dueDate: daysAgo(-9) },
] };

// The tab whole: its picks, periods and notes held in globalThis.__hs, so a press changes what the next drawing shows;
// every button drawn is kept with its press.
const HELD = ["const [historySubTab, setHistorySubTab] = React.useState('account');", "const [selectedAccountId, setSelectedAccountId] = React.useState('');", "const [selectedContactId, setSelectedContactId] = React.useState('');",
    "const [selectedOppId,     setSelectedOppId]     = React.useState('');", "const [period, setPeriod] = React.useState('6months');", "const [oppPeriod, setOppPeriod] = React.useState('all');", "const [showFilter, setShowFilter] = React.useState('all');",
    'const [accOpen, setAccOpen] = React.useState(false);', 'const [conOpen, setConOpen] = React.useState(false);', 'const [printBlockedAt, setPrintBlockedAt] = React.useState(null);', 'const [ownerMailNote, setOwnerMailNote] = React.useState(null);',
    'const [oppOpen, setOppOpen] = React.useState(false);', 'const [printBlockedOn, setPrintBlockedOn] = useState(null);', "const [oppSearch, setOppSearch] = React.useState('');", "const [conSearch, setConSearch] = React.useState('');",
    'const [peopleOut,  setPeopleOut]  = React.useState(() => new Set());', 'const [personaOut, setPersonaOut] = React.useState(() => new Map());', 'const [peopleSaid, setPeopleSaid] = React.useState(() => new Map());',
    'const [addingPeople, setAddingPeople] = React.useState(false);', 'const [open,       setOpen]       = React.useState(false);', 'const [showPersona,setShowPersona]= React.useState(false);',
    'const [selected, setSelected] = React.useState(new Set());'];
let tab = null;
globalThis.window ??= { innerWidth: 1400, innerHeight: 900 }; globalThis.document ??= { body: {} };   // what an open menu (AnchoredMenu) reads as it is drawn
const pressed = [], handed = [], items = [], links = [];   // of the last drawing: its buttons, what each part of the screen was handed, the rows of a ⋮ or a picker, the addresses its links open
let onScreen = {};   // what the last drawing held: a state's setter writes there, whichever drawing it was kept from, as React's does
const React = require('react');
const wordsOf = (c) => (Array.isArray(c) ? c.map(wordsOf).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '');
const allWordsOf = (c) => (Array.isArray(c) ? c.map(allWordsOf).join('') : c?.props ? allWordsOf(c.props.children) : wordsOf(c));
const memos = keptMemos();   // what the screen works out once and keeps between drawings (tests/helpers/keptReact.mjs)
// The screen's clock: the real one, or the day a drawing is given (`now`).
let clock = null, drawnAt;   // drawnAt: the last drawing's `now`
class ScreenDate extends Date { constructor(...a) { super(...(a.length || !clock ? a : [clock.getTime()])); } static now() { return (clock || new Date()).getTime(); } }
const REACT = { ...React, ...memos.hooks, useLayoutEffect: () => {}, createElement: (type, props, ...kids) => { if (type === 'button') pressed.push({ words: wordsOf(kids).trim(), press: props?.onClick, off: props?.disabled }); if (type === 'div' && props?.onClick) items.push({ words: allWordsOf(kids).trim(), press: props.onClick }); if (type === 'a') links.push(props?.href); if (typeof type === 'function') handed.push({ name: type.name, key: props?.key, props }); return React.createElement(type, props, ...kids); } };
const built = () => {
    if (tab) return tab;
    let contents = read('src/Tabs/ReportsTab.jsx');
    for (const line of HELD) {
        assert.equal(contents.split(line).length, 2, line);
        contents = contents.replace(line, () => line.replace(/(React\.)?useState\((.*)\);$/, (_, r, d) => `globalThis.__hs.hold('${line.match(/\[(\w+)/)[1]}', ${d});`));
    }
    const out = buildSync({ stdin: { contents: `${contents}\nexport { AppProvider } from '../AppContext.jsx'; export { setRequestOrg } from '../utils/storage';`, resolveDir: fileURLToPath(new URL('src/Tabs/', ROOT)), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    const clerk = { useAuth: () => ({ getToken: async () => '', isSignedIn: true, userId: 'clerk_hs' }), useUser: () => ({ user: null }), useOrganization: () => ({}) };
    new Function('require', 'module', 'exports', 'Date', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? clerk : id === 'react' ? REACT : id === 'react-dom' ? { ...require(id), createPortal: (kids) => kids } : require(id)), m, m.exports, ScreenDate);
    return (tab = m.exports);
};
const ROLE = { Admin: 'usr_ada', Manager: 'usr_mia', Dispatcher: 'usr_ada', User: 'usr_ana', ReadOnly: 'usr_ana' };
const draw = (held, { subTab = 'history', role = 'Admin', me = ROLE[role], over = {}, now = null } = {}) => {
    const { default: ReportsTab, AppProvider } = built();
    const ctx = { settings: { users: USERS, teams: [{ id: 'team_w', name: 'West' }], territories: [], fiscalYearStart: '1', funnelStages: [{ name: 'Qualification', weight: 10 }, { name: 'Proposal', weight: 40 }, { name: 'Contract' }] },
        opportunities: DEALS, visibleAllPipelines: DEALS, accounts: ACCOUNTS, contacts: CONTACTS, leads: [], ...LOGS,
        currentUser: USERS.find((u) => u.id === me).name, userRole: role, getQuarter: () => 'Q1', getQuarterLabel: () => 'Q1', getStageColor: () => '#000', exportToCSV: () => {}, visibleAccounts: ACCOUNTS, visibleContacts: CONTACTS, visibleTasks: LOGS.tasks,
        isMobile: false, setViewingAccount: () => {}, showConfirm: () => {}, myProfileHere: null, myIdHere: me, loads: {}, activeOrgId: ORG, settingsOrgId: ORG, ...over };
    const was = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => (k === 'tab:reports:subTab' ? subTab : null), setItem: () => {}, removeItem: () => {} };
    globalThis.__hs = { hold: (k, first) => { const d = typeof first === 'function' ? first() : first; return [k in held ? held[k] : d, (v) => { onScreen[k] = typeof v === 'function' ? v(k in onScreen ? onScreen[k] : d) : v; }]; } };
    onScreen = held;
    for (const kept of [pressed, handed, items, links]) kept.length = 0;
    if (now?.getTime() !== drawnAt) { memos.forget(); drawnAt = now?.getTime(); }   // another day: a period's first day kept from the last drawing is that day's
    clock = now;
    memos.draw();
    try { return textOf(renderToStaticMarkup(createElement(AppProvider, { value: ctx }, createElement(ReportsTab)))); }
    finally { clock = null; delete globalThis.__hs; if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; }
};
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const has = (t, ...words) => { for (const w of words) assert.ok(t.includes(w), 'not drawn: ' + w + ' — in: ' + t.slice(t.indexOf('Opportunity history'), t.indexOf('Opportunity history') + 3000)); };
const hasNot = (t, ...words) => { for (const w of words) assert.ok(!t.includes(w), `REGRESSION: drawn: ${w} — ${t.slice(Math.max(0,t.indexOf(w)-120),t.indexOf(w)+40)}`); };
const only = (words) => { const b = pressed.filter((x) => x.words === words); assert.equal(b.length, 1, `${words}: ${b.length}`); return b[0]; };
// One press: the page it printed (when the browser lets it), the address it opened.
const press = (words, { blocked = false, el = null } = {}) => {
    const did = { html: '', href: null, alerts: 0 }, was = [globalThis.window, globalThis.alert, globalThis.document];
    const doc = { open() {}, write: (h) => { did.html += h; }, close() {} };
    globalThis.window = { open: () => (blocked ? null : { document: doc }), setTimeout: () => 0, location: { set href(v) { did.href = v; } } };
    globalThis.alert = () => { did.alerts++; };
    globalThis.document = { querySelector: () => el };
    try { only(words).press({}); } finally { [globalThis.window, globalThis.alert, globalThis.document] = was; for (const [i, k] of ['window', 'alert', 'document'].entries()) if (was[i] === undefined) delete globalThis[k]; }
    assert.equal(did.alerts, 0, 'REGRESSION: an alert() box');
    return did;
};
const DEAL = { historySubTab: 'opportunity', selectedOppId: 'o_open' };

test("the pickers are the role's own records by owner id: a renamed rep keeps theirs, two reps of one name read their own, a Manager's their team's and what its deals name — RENDERED", () => {
    const seen = (role, me) => {
        const acc = draw({ accOpen: true }, { role, me }), con = draw({ historySubTab: 'contact', conOpen: true }, { role, me });
        return [ACCOUNTS.map((a) => a.name).filter((n) => acc.includes(n)), CONTACTS.map((c) => c.firstName).filter((n) => con.includes(n + ' '))];
    };
    const all = [['Anaco', 'Samone', 'Samtwo', 'Nobodys'], ['Cora', 'Ned', 'Kit', 'Nan']];
    assert.deepEqual(seen('Admin'), all);
    assert.deepEqual(seen('Dispatcher'), all, 'a Dispatcher reads the whole org');
    assert.deepEqual(seen('User'), [['Anaco'], ['Cora']], 'REGRESSION: a renamed rep loses their own, or reads what is not theirs');
    assert.deepEqual([seen('User', 'usr_sam1'), seen('User', 'usr_sam2')], [[['Samone'], ['Ned']], [['Samtwo'], ['Kit']]], 'REGRESSION: two reps of one name read each other\'s');
    assert.deepEqual(seen('Manager'), [['Anaco'], ['Cora', 'Ned', 'Kit']], "the team's, and whom its deal names — one merged away as the one it was merged into");
});

test('historyListsOf: nobody\'s is a rep\'s to pick from no more; another org\'s row never; a Manager reads the account of a team deal — RUN', () => {
    const gate = new Set(['usr_ana']), at = { orgId: ORG, role: 'User' };
    const lists = (o, role = 'User') => { const l = historyListsOf({ accounts: ACCOUNTS, contacts: CONTACTS, deals: DEALS, ...o }, gate, { ...at, role }); return [l.accounts.map((a) => a.id), l.contacts.map((c) => c.id)]; };
    assert.deepEqual(lists({}), [['a_ana'], ['c_ana']]);
    assert.deepEqual(lists({ accounts: [{ ...ACCOUNTS[0], orgId: 'org_other' }], contacts: [{ ...CONTACTS[0], orgId: 'org_other' }] }), [[], []]);
    const onSam = [{ ...DEALS[2], account: 'Samone', accountId: 'a_sam1', contactIds: ['c_old'] }];
    assert.deepEqual(lists({ deals: onSam }, 'Manager'), [['a_ana', 'a_sam1'], ['c_ana', 'c_kept']]);
    assert.deepEqual(lists({ deals: onSam.map((d) => ({ ...d, ownerId: 'usr_sam2' })) }, 'Manager'), [['a_ana'], ['c_ana']], 'a deal of no one on the team names nobody');
});

test("a row, an Owner line, a glance and the printed page name the owner as they are called now; one who left as a former member; nobody's as nobody's — RENDERED", () => {
    const acc = draw({ selectedAccountId: 'a_ana', period: 'all' });
    has(acc, 'Owner Ana New', 'by Ana New', 'by Lou Left (former member)', 'by Sam Lee');
    hasNot(acc, 'Ana Old', 'Sam Old');
    const con = draw({ historySubTab: 'contact', selectedContactId: 'c_ana', period: 'all' });
    has(con, 'Owner Ana New', 'by Ana New'); hasNot(con, 'Ana Old', 'Sam Old');
    const opp = draw(DEAL);
    has(opp, 'Deal owner Ana New', 'by Ana New', 'by Lou Left (former member)', 'by Sam Lee'); hasNot(opp, 'Ana Old', 'Sam Old');
    for (const t of [acc, con, opp]) assert.ok(!t.slice(t.indexOf('Opportunity history')).includes('by Rep'), 'REGRESSION: a row nobody owns reads "by Rep"');
    for (const t of [acc, opp]) { has(t, 'Dayless note'); hasNot(t, 'by Unassigned'); }
    has(draw({ selectedAccountId: 'a_none' }), 'Owner Unassigned · Assign Rep Rita Typed');
    for (const held of [{ selectedAccountId: 'a_ana', period: 'all' }, { historySubTab: 'contact', selectedContactId: 'c_ana', period: 'all' }, { ...DEAL }]) {
        draw(held);
        const { html } = press('Export PDF');
        assert.ok(html.includes('Ana New') && !html.includes('Ana Old') && html.includes('Period: All time'), 'the printed page');
    }
    const byId = rosterById(USERS);
    assert.deepEqual([accountOwnerWords({ ownerId: null, assignedRep: ' ' }, byId), accountOwnerWords({ ownerId: 'usr_ana', assignedRep: 'Rita' }, byId)], ['Unassigned', 'Ana New']);
});

test("Email to owner writes to the deal's owner by id, by the name they have now; one it cannot reach is said beside it until closed; only an Admin and a Manager have it — PRESSED", () => {
    const own = (ownerId, salesRep) => ({ over: { opportunities: [{ ...DEALS[2], ownerId, salesRep }], visibleAllPipelines: [{ ...DEALS[2], ownerId, salesRep }] } });
    const mail = (o, role) => { const held = { ...DEAL }; draw(held, { ...o, role }); return { href: press('Email to owner').href, held, then: draw(held, { ...o, role }) }; };
    const sam = mail(own('usr_sam2', 'Sam Lee'));
    assert.ok(sam.href.startsWith('mailto:sam.two%2Bx@acme.test?'), `REGRESSION: the first member of that name is written to — ${sam.href}`);
    const written = decodeURIComponent(mail(own('usr_ana', 'Ana Old')).href);
    assert.ok(written.includes('Hi Ana New,'), 'their name now');
    assert.ok(written.includes('Where Open one stands:') && !written.includes('attached'), 'REGRESSION: a report said attached — a mail link attaches nothing');
    assert.ok(mail({}, 'Manager').href, "a Manager's");
    for (const [o, why] of [[own('usr_pat', 'Pat Blank'), 'No email on file for Pat Blank. They can add their Work Email in their own Profile, or an Admin can press “Sync from Clerk” in Settings → People & Teams → Users'], [own('usr_gus', 'Gus Gone'), 'Gus Gone is no longer an active member'], [own(null, ''), 'This deal has no owner to email.'], [own('usr_left', 'Lou Left'), 'reads “Lou Left (former member)”, so there is nobody here to email']]) {
        const m = mail(o);
        assert.equal(m.href, null);
        has(m.then, why);
        press('Close');
        hasNot(draw(m.held, o), why);
        draw(m.held, o); press('Email to owner');
        assert.equal(m.held.ownerMailNote.dealId, 'o_open');
        hasNot(draw({ ...m.held, selectedOppId: 'o_won' }), why);
    }
    for (const role of ['User', 'Dispatcher']) {
        has(draw(DEAL, { role }), OWNER_EMAIL_HIDDEN);
        assert.equal(pressed.filter((b) => b.words === 'Email to owner').length, 0, role);
        hasNot(draw({ historySubTab: 'opportunity' }, { role }), OWNER_EMAIL_HIDDEN);
    }
    hasNot(draw(DEAL), OWNER_EMAIL_HIDDEN);
    draw({ historySubTab: 'opportunity' });
    assert.equal(only('Email to owner').off, true, 'no deal picked');
    assert.deepEqual(ownerMailOf({ ownerId: 'usr_ph' }, rosterById([{ id: 'usr_ph', name: 'Phil', active: true, email: 'user_1@placeholder.local' }])).to, undefined, 'a placeholder is no address');
});

test("a closed deal stands on the day it closed, an open one on the day it was created — the feed's and the tiles' — RENDERED, RUN", () => {
    const t = draw({ selectedAccountId: 'a_ana' });   // 6 months
    has(t, 'Won lately', 'Open one', 'Deals Won 1 ', 'Deals Lost 0 ', 'Open Deals 1 ');
    hasNot(t, 'Lost long ago');
    has(draw({ selectedAccountId: 'a_ana', period: 'all' }), 'Lost long ago', 'Deals Lost 1 ');
    const c = draw({ historySubTab: 'contact', selectedContactId: 'c_ana' });
    has(c, 'Won lately', 'Deals Won 1 ', 'Deals Lost 0 '); hasNot(c, 'Lost long ago');
    assert.deepEqual([dealDayOf({ stage: 'Closed Won', wonDate: '2026-03-04', createdDate: '2025-01-01', updatedAt: '2026-12-01' }), dealDayOf({ stage: 'Closed Lost', forecastedCloseDate: '2026-02-01' }), dealDayOf({ stage: 'Proposal', createdAt: '2026-05-06T12:00:00', forecastedCloseDate: '2027-01-01' })],
        ['2026-03-04', '2026-02-01', '2026-05-06']);
    const e = dealEventOf({ id: 'x', stage: 'Closed Lost', lostDate: '2026-02-02', lostCategory: 'Price', arr: '50', name: 'X' }, 'Ana');
    assert.deepEqual([e.id, e.date, e.type, e.sub, e.rep, e.amount, e.label], ['opp_lost_x', '2026-02-02', 'lost', 'Price', 'Ana', 50, 'X']);
});

test("a period is whole days back from today's date, a short month its last day; what is planned is in every one, what has no day in All time alone — RUN", () => {
    const on = (p, y, m, d) => historyCutoff(p, new Date(y, m - 1, d, 23, 59));
    assert.deepEqual([on('1month', 2026, 3, 31), on('6months', 2026, 12, 16), on('1year', 2028, 2, 29), on('all', 2026, 1, 1)], ['2026-02-28', '2026-06-16', '2027-02-28', '']);
    assert.deepEqual([inHistoryPeriod('2026-02-28', '2026-02-28'), inHistoryPeriod('2026-02-27', '2026-02-28'), inHistoryPeriod('2099-01-01', '2026-02-28'), inHistoryPeriod('', '2026-02-28'), inHistoryPeriod('', '')], [true, false, true, false, true]);
    assert.deepEqual(HISTORY_PERIODS.map((p) => p.label), ['1 month', '6 months', '1 year', 'All time']);
});

test('a deal is picked from its open list: the press picks it, closes the list and clears the search — PRESSED', () => {
    const held = { historySubTab: 'opportunity', oppOpen: true, oppSearch: 'won' };
    hasNot(draw(held), 'Deal owner');
    const row = items.filter((x) => x.words.includes('Anaco · Won lately'));
    assert.equal(row.length, 1);
    row[0].press();
    assert.deepEqual([held.selectedOppId, held.oppOpen, held.oppSearch], ['o_won', false, ''], 'REGRESSION: a deal pressed is not the deal opened');
    has(draw(held), 'Anaco · Won lately', 'Deal owner Ana New');
});

test('with no record picked an account or contact history has nothing to save or print; the deal picked stays while another is sought — RENDERED', () => {
    for (const [held, off] of [[{}, true], [{ historySubTab: 'contact' }, true], [{ selectedAccountId: 'a_ana' }, false], [{ historySubTab: 'contact', selectedContactId: 'c_ana' }, false]]) {
        draw(held);
        assert.deepEqual([!!only('Save as report').off, !!only('Export PDF').off], [off, off], JSON.stringify(held));
    }
    has(draw({ ...DEAL, oppSearch: 'won' }), 'Deal owner Ana New', 'Roof call');
});

test('two records of one name are told apart in the pickers, one name alone is drawn alone — RENDERED, RUN', () => {
    const twins = [...ACCOUNTS, acct('a_p', 'Parentco', 'usr_ana', ''), acct('a_twin', 'anaco', 'usr_ana', '', { parentAccountId: 'a_p' })];
    const over = { over: { accounts: twins, contacts: [...CONTACTS, { id: 'c_twin', firstName: 'Cora', lastName: 'Ana', orgId: ORG, ownerId: 'usr_ana', title: 'Buyer' }] } };
    const open = draw({ accOpen: true }, over);
    has(open, 'anaco in Parentco'); hasNot(open, 'Samone 1 of', 'Parentco 1 of');
    has(draw({ selectedAccountId: 'a_twin' }, over), 'anaco · in Parentco');
    has(draw({ historySubTab: 'contact', conOpen: true }, over), 'Cora Ana Buyer');
    // A name a colleague's contact shares is shared too: the box says the same as the filter's chip will.
    const theirs = { role: 'User', over: { contacts: [...CONTACTS, { id: 'c_sam', firstName: 'Cora', lastName: 'Ana', orgId: ORG, ownerId: 'usr_sam1' }] } };
    has(draw({ historySubTab: 'contact', selectedContactId: 'c_ana' }, theirs), 'Cora Ana · 1 of 2 of this name');
    const subs = twinSubs(recordChoices('account', [...ACCOUNTS.slice(0, 2), { id: 'x1', name: 'Same' }, { id: 'x2', name: 'Same' }, { id: 'x3', name: 'Alone', parentAccountId: 'x1' }], [{ id: 'x1', name: 'Same' }]));
    assert.deepEqual([...subs.keys()].sort(), ['x1', 'x2'], 'a name nobody shares says nothing more');
    assert.equal(new Set(subs.values()).size, 2, 'REGRESSION: the two read alike');
});

test("a deal's finished task stands on the day it was done, not the day it was due — RENDERED", () => {
    const done = { id: 't9', title: 'Done early', opportunityId: 'o_open', ownerId: 'usr_ana', completed: true, completedDate: daysAgo(40), dueDate: daysAgo(-30) };
    const over = { over: { activities: [], tasks: [done] } };
    hasNot(draw(DEAL, over), '1 upcoming');
    hasNot(draw({ ...DEAL, oppPeriod: '1month' }, over), 'Done early');
    // Opened again, it is planned for its due day: the day it had been done stays stored (taskStatus.js statusMove).
    const reopened = { over: { activities: [], tasks: [{ ...done, status: 'Open' }] } };
    has(draw({ ...DEAL, oppPeriod: '1month' }, reopened), 'Done early', '1 upcoming');
    const acc = draw({ selectedAccountId: 'a_ana', period: '1month' }, reopened);
    has(acc, 'Upcoming 1 ✓ TASK Done early', 'Tasks Done 0 ', 'Activities 0 ');
    has(draw({ historySubTab: 'contact', selectedContactId: 'c_ana', period: '1month' }, reopened), 'Upcoming 1 ✓ TASK Done early', 'Tasks Done 0 ', 'Activities 0 ');
    has(draw({ ...DEAL, oppPeriod: '6months' }, over), 'Done early', new Date(daysAgo(40) + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
});

test("an account's glance says what a period won as that, never as its lifetime — RENDERED", () => {
    const t = draw({ selectedAccountId: 'a_ana' });
    has(t, 'Won (period) $1K'); hasNot(t, 'Lifetime value');
});

test("the deal's period pills narrow its log, its counts and its page: the planned stays, the dayless only under All time — PRESSED", () => {
    const held = { ...DEAL };
    has(draw(held), 'Roof call', 'Old mail', 'Dayless note', 'Planned visit', '4 events', '3 activities', '1 upcoming · 3 logged');
    press('1 month');
    const t = draw(held);
    has(t, 'Roof call', 'Planned visit', '2 events', '1 activities', '1 upcoming · 1 logged');
    hasNot(t, 'Old mail', 'Dayless note');
    const { html } = press('Export PDF');
    assert.ok(html.includes('Roof call') && html.includes('Period: 1 month') && !html.includes('Old mail'), 'REGRESSION: the page prints what the screen left out');
    const old = { over: { activities: [LOGS.activities[1]], tasks: [] } };
    has(draw(held, old), 'Nothing in this period — 1 under All time.');
    has(draw(held, { over: { activities: [], tasks: [] } }), 'No activities logged against this opportunity yet.');
});

test("the stage strip says a stage's own default as that, and no default as none — never a probability set — RENDERED", () => {
    const t = draw(DEAL);
    has(t, 'stage default 10%', 'stage default 40%', 'not yet · no stage default');
    hasNot(t, 'prob set', 'avg 4', 'undefined%');
});

// ── Contacts on this deal (state §0.364) ─────────────────────────────────────────────────────────────────────────────
const PERSONAS = [{ id: 'p_champ', name: 'Champion' }, { id: 'p_econ', name: 'Economic' }];
const PEOPLE_SETTINGS = { users: USERS, teams: [], territories: [], fiscalYearStart: '1', funnelStages: [{ name: 'Proposal' }], buyerPersonas: PERSONAS };
const answerOf = (status, body) => ({ ok: status < 300, status, statusText: '', json: async () => { if (body === undefined) throw new SyntaxError("Unexpected token '<'"); return body; } });
const refusedWith = (status, error) => answerOf(status, { error });
const NOT_SENT = new TypeError('Failed to fetch');
const PROVES_NOTHING = [[() => answerOf(502), 'The server returned 502.'], [() => NOT_SENT, 'The server could not be reached.'], [() => refusedWith(500, 'Internal server error'), 'Internal server error']];
const ownDeal = (o) => ({ ...DEALS[2], contacts: 'Cora Ana (Buyer), Ned Named, Olga Merged', ...o });
const CALLS = [{ id: 'k1', type: 'Call', subject: 'Both', opportunityId: 'o_open', ownerId: 'usr_ana', date: daysAgo(3), contactIds: ['c_old', 'c_kept'] },
    { id: 'k2', type: 'Call', subject: 'Old one', opportunityId: 'o_open', ownerId: 'usr_ana', date: daysAgo(40), contactId: 'c_old' }];
// The section over an app whose two lists its answers change: each send waits for its `answer`, by its turn.
const peopleOn = ({ role = 'Admin', deal: d = ownDeal(), contacts = CONTACTS, held = {} } = {}) => {
    const app = { opportunities: [d, DEALS[0]], contacts }, sent = [], waits = [];
    const at = { ...DEAL, ...held };
    const set = (k) => (f) => { app[k] = f(app[k]); };
    const page = () => draw(at, { role, over: { ...app, visibleAllPipelines: app.opportunities, activities: CALLS, tasks: [], settings: PEOPLE_SETTINGS, setOpportunities: set('opportunities'), setContacts: set('contacts') } });
    const parts = (name) => handed.filter((h) => h.name === name);
    built().setRequestOrg(ORG);
    return {
        app, at, sent, page, parts,
        deal: () => app.opportunities.find((o) => o.id === 'o_open'),
        names: () => { const t = textOfRows(page()), at = t.indexOf(' Engagement '); return at < 0 ? [] : [...t.slice(at).matchAll(/\b(Cora Ana|Ned Named|Kit Kept|Olga Merged|Nan None|Zed Nine|Contact not in your list)\b/g)].map((m) => m[1]); },
        // A press whose request is sent (or not) at once; the answer lands when the test gives it.
        start: (go) => {
            globalThis.fetch = (url, o) => { sent.push([url, o.method, JSON.parse(o.body)]); return new Promise((yes, no) => waits.push((a) => (a instanceof Error ? no(a) : yes(a)))); };
            const done = Promise.resolve(go());
            return { done: () => settled(done, 'a press that sent nothing'), land: async (a) => { await until(() => waits.length, 'no request went out'); waits.shift()(a); await settled(done, 'the press'); } };
        },
        row: (i) => { page(); return parts('ContactRowKebab')[i].props; },
        add: (...ids) => { at.addingPeople = true; page(); return parts('AddContactToOppPanel')[0].props.onSave(ids); },
    };
};
const until = async (so, why) => { for (let n = 0; n < 50 && !so(); n++) await null; assert.ok(so(), `REGRESSION: ${why}`); };
const textOfRows = (t) => t.slice(t.indexOf('Contacts on this deal ('), t.indexOf('Stage progression & activity'));
const PEOPLE_URL = '/.netlify/functions/opportunities?id=o_open';
const stored = (contactIds, contacts) => answerOf(200, { opportunity: { ...ownDeal(), contactIds, contacts, stage: 'Moved meanwhile' } });

test("a deal's people are its own contacts by id, not whoever holds an opportunityId; one merged into another is the one kept, both records' touches counted once — RENDERED", () => {
    const s = peopleOn(), t = textOfRows(s.page());
    has(t, 'Contacts on this deal (3)', 'Cora Ana', 'Ned Named', 'Kit Kept', `last touch ${daysAgo(3)} · 2 activities`);
    hasNot(t, 'Nan None', 'Olga Merged', '3 activities');
    assert.match(t, /Kit Kept .* hot/, "the kept contact's tier, from what names the one merged into it");
    has(textOfRows(peopleOn({ deal: ownDeal({ contactIds: [], contacts: null }) }).page()), 'Contacts on this deal (0)');
});

test('someone the viewer does not hold is listed by the name the deal gives them, else as a contact not in their list; a name alone is listed too — RENDERED', () => {
    const contacts = CONTACTS.filter((c) => c.id !== 'c_named');
    const inLine = peopleOn({ role: 'User', contacts });
    has(textOfRows(inLine.page()), 'Contacts on this deal (3)', 'Ned Named');
    assert.equal(inLine.row(1).onSetPersona, null, 'REGRESSION: a buyer persona offered for a contact the viewer does not hold');
    const loose = peopleOn({ contacts, deal: ownDeal({ contacts: 'Cora Ana, Zed Nine (Owner)' }) });
    has(textOfRows(loose.page()), 'Contacts on this deal (4)', 'Contact not in your list', 'Zed Nine', 'Owner');
    assert.equal(loose.row(3).onSetPersona, null);
    assert.ok(loose.row(0).onSetPersona);
});

test("the ⋮ of someone the viewer does not hold offers no buyer persona, only the remove — and that takes off the person shown — RENDERED, PRESSED", async () => {
    const menu = { open: true };
    const s = peopleOn({ contacts: CONTACTS.filter((c) => c.id !== 'c_named'), deal: ownDeal({ contactIds: ['c_named'], contacts: 'Ned Named' }), held: menu });
    has(s.page(), 'Remove from deal'); hasNot(s.page(), 'Buyer Persona');
    has(peopleOn({ held: menu }).page(), 'Buyer Persona');
    // An Admin linked two people the text already named, last first; the rep holds neither.
    const admin = peopleOn({ deal: ownDeal({ contactIds: [], contacts: 'Cora Ana, Ned Named' }) });
    await admin.start(() => admin.add('c_named', 'c_ana')).land(answerOf(200));   // its body unread: the change worked out here, the server's own rule
    const rep = peopleOn({ role: 'User', contacts: [], deal: admin.deal() });
    rep.page();
    const at = rep.parts('DealPeoplePanel')[0].props.deal;
    assert.deepEqual([at.contactIds, rep.names()], [['c_named', 'c_ana'], ['Ned Named', 'Cora Ana']], "REGRESSION: each under the other's name");
    rep.start(() => rep.row(1).onRemove());
    await until(() => rep.sent.length === 1, 'no remove sent');
    assert.deepEqual(rep.sent[0][2].people, { op: 'remove', contactId: 'c_ana' });
});

test("a row says what the contact holds: the email as a link, the phone, the buyer persona stored by its name and ticked in the menu, no touches; a name alone says nothing it cannot know; Cancel closes the add panel — RENDERED, PRESSED", () => {
    const contacts = CONTACTS.map((c) => (c.id === 'c_ana' ? { ...c, email: 'cora@acme.test', phone: '555-0142', buyerPersona: 'Champion' } : c));
    const s = peopleOn({ contacts, deal: ownDeal({ contactIds: ['c_ana'], contacts: 'Cora Ana, Zed Nine (Owner)' }), held: { addingPeople: true } });
    const t = textOfRows(s.page()), at = t.indexOf('Zed Nine');
    has(t.slice(0, at), 'cora@acme.test', '555-0142', 'C Champion', 'last touch — · 0 activities', 'no touches');
    hasNot(t.slice(at), 'last touch', 'no touches', 'activities');
    assert.ok(links.includes('mailto:cora@acme.test'), `REGRESSION: the email is no link — ${links}`);
    press('Cancel');
    assert.equal(s.at.addingPeople, false, 'REGRESSION: Cancel leaves the panel open');
    const open = peopleOn({ contacts, held: { open: true, showPersona: true } });
    open.page();
    assert.deepEqual([items.filter((x) => x.words === 'Champion✓').length, items.filter((x) => x.words === 'Economic✓').length], [1, 0], 'the tick on the one they have');
});

test('an add sends one change and shows the deal as the server stored it — still there when the deal is picked again — PRESSED', async () => {
    const s = peopleOn(), p = s.start(() => s.add('c_none'));
    has(s.page(), 'Saving…');
    await p.land(stored(['c_ana', 'c_named', 'c_old', 'c_none'], 'Cora Ana (Buyer), Ned Named, Olga Merged, Nan None'));
    assert.deepEqual(s.sent, [[PEOPLE_URL, 'PUT', { id: 'o_open', people: { op: 'add', contactIds: ['c_none'] } }]], 'REGRESSION: more than the change sent');
    assert.deepEqual(s.names(), ['Cora Ana', 'Ned Named', 'Kit Kept', 'Nan None']);
    assert.equal(s.at.addingPeople, false, 'its panel closed');
    assert.equal(s.deal().stage, 'Proposal', "REGRESSION: the whole answered row written over the app's deal");
    s.at.selectedOppId = 'o_won'; hasNot(textOfRows(s.page()), 'Nan None');
    s.at.selectedOppId = 'o_open'; assert.deepEqual(s.names(), ['Cora Ana', 'Ned Named', 'Kit Kept', 'Nan None'], 'REGRESSION: gone when the deal is picked again');
    // A colleague's contact added meanwhile comes with the answer.
    const both = peopleOn();
    await both.start(() => both.add('c_none')).land(stored(['c_ana', 'c_kept', 'c_none'], 'Cora Ana, Kit Kept, Nan None'));
    assert.deepEqual([both.names(), both.deal().contacts], [['Cora Ana', 'Kit Kept', 'Nan None'], 'Cora Ana, Kit Kept, Nan None'], 'REGRESSION: the change worked out here, not the deal as stored');
    const none = peopleOn(); await none.start(() => none.add()).done();
    assert.deepEqual(none.sent, [], 'none picked sends nothing');
});

test("a remove names the person by id, then one more change goes out on its own; a person the text alone names by their entry — PRESSED", async () => {
    const s = peopleOn({ held: { addingPeople: true } });
    await s.start(() => s.row(2).onRemove()).land(stored(['c_ana', 'c_named'], 'Cora Ana (Buyer), Ned Named'));
    assert.equal(s.at.addingPeople, true, 'the add panel, its picks in it, left open by a remove');
    await s.start(() => s.add('c_none')).land(stored(['c_ana', 'c_named', 'c_none'], 'Cora Ana (Buyer), Ned Named, Nan None'));
    assert.deepEqual(s.sent.map(([, , b]) => b.people), [{ op: 'remove', contactId: 'c_kept' }, { op: 'add', contactIds: ['c_none'] }]);
    assert.deepEqual(s.names(), ['Cora Ana', 'Ned Named', 'Nan None']);
    const typed = peopleOn({ deal: ownDeal({ contactIds: ['c_ana'], contacts: 'Cora Ana, Zed Nine (Owner)' }) });
    await typed.start(() => typed.row(1).onRemove()).land(answerOf(502));
    assert.deepEqual(typed.sent[0][2].people, { op: 'remove', name: 'Zed Nine (Owner)' });
    assert.deepEqual([typed.names(), typed.deal().contacts], [['Cora Ana'], 'Cora Ana']);
    has(typed.page(), 'Zed Nine may have been taken off this deal');
});

test('the picker offers whoever is not on the deal by id: the kept record of a merged one is on it, one the text alone names can still be linked — RENDERED', async () => {
    const s = peopleOn({ deal: ownDeal({ contactIds: ['c_ana', 'c_old'], contacts: 'Ned Named, Cora Ana, Olga Merged' }), held: { addingPeople: true } });
    const offered = (t) => CONTACTS.map((c) => c.firstName).filter((n) => t.slice(t.indexOf('Select contacts to add'), t.indexOf('Buyer persona')).includes(n + ' '));
    assert.deepEqual(offered(s.page()), ['Ned', 'Nan'], 'REGRESSION: someone on the deal offered again, a merged-away one offered, or one its text alone names not offered');
    await s.start(() => s.add('c_named')).land(answerOf(502));
    assert.deepEqual([s.deal().contactIds, s.deal().contacts], [['c_ana', 'c_old', 'c_named'], 'Cora Ana, Olga Merged, Ned Named'], 'the names in line with the ids');
    has(textOfRows(s.page()), 'Contacts on this deal (3)');
});

test("a refused add or remove is said in the section, nothing changed and the panel open, until its Close; a landed change clears it; a wordless answer keeps the change and says it may have landed — PRESSED", async () => {
    for (const [answer, why] of [[refusedWith(403, 'Forbidden'), 'You do not have permission to make this change.'], [refusedWith(404, 'That contact is not here.'), 'That contact is not here.'], [refusedWith(409, 'Try again.'), 'Try again.']]) {
        const s = peopleOn();
        await s.start(() => s.add('c_none')).land(answer);
        has(s.page(), `✕ The contact was not added to this deal — ${why}`);
        assert.deepEqual([s.names(), s.at.addingPeople], [['Cora Ana', 'Ned Named', 'Kit Kept'], true]);
        press('Close'); hasNot(s.page(), why);
        await s.start(() => s.add('c_none', 'c_kept')).land(answer);
        has(s.page(), `2 contacts were not added to this deal — ${why}`);
        await s.start(() => s.row(1).onRemove()).land(answer);
        has(s.page(), `Ned Named was not taken off this deal — ${why}`); hasNot(s.page(), '2 contacts were not added');
        await s.start(() => s.row(1).onRemove()).land(stored(['c_ana', 'c_old'], 'Cora Ana (Buyer), Olga Merged'));
        hasNot(s.page(), why, 'role="alert"');
    }
    for (const [answer, why] of PROVES_NOTHING) {
        const s = peopleOn();
        await s.start(() => s.add('c_none')).land(answer());
        has(s.page(), `The contact may have been added to this deal — reload the page to see whether it was: ${why}`);
        assert.deepEqual([s.names(), s.at.addingPeople, s.deal().contacts], [['Cora Ana', 'Ned Named', 'Kit Kept', 'Nan None'], false, 'Cora Ana (Buyer), Ned Named, Olga Merged, Nan None']);
        await s.start(() => s.row(1).onRemove()).land(answer());
        has(s.page(), `Ned Named may have been taken off this deal — reload the page to see whether it was: ${why}`);
        assert.deepEqual(s.names(), ['Cora Ana', 'Kit Kept', 'Nan None']);
        const two = peopleOn(); await two.start(() => two.add('c_none', 'c_kept')).land(answer());
        has(two.page(), '2 contacts may have been added to this deal — reload the page to see whether they were');
    }
    // A contact with no name is called one, the email where the row shows it.
    const bare = [...CONTACTS, { id: 'c_bare', firstName: '', lastName: '', email: 'bare@acme.test' }];
    const b = peopleOn({ contacts: bare, deal: ownDeal({ contactIds: ['c_bare'], contacts: null }) });
    await b.start(() => b.row(0).onRemove()).land(refusedWith(403, 'Forbidden'));
    has(b.page(), 'The contact was not taken off this deal — You do not have permission');
    await b.start(() => b.row(0).onSetPersona('p_econ')).land(refusedWith(403, 'Forbidden'));
    has(b.page(), "bare@acme.test's buyer persona was not saved — You do not have permission");
    // An answer that landed and cannot be read: the change as sent, nothing said.
    const s = peopleOn(); await s.start(() => s.add('c_none')).land(answerOf(200));
    assert.deepEqual(s.names(), ['Cora Ana', 'Ned Named', 'Kit Kept', 'Nan None']); hasNot(s.page(), 'may have been');
});

test("one change to a deal at a time: while it is out the ⋮ and the panel say so and send nothing — also when another deal was picked and this one again; then the next is sent — PRESSED", async () => {
    const s = peopleOn({ held: { open: true } });
    const p = s.start(() => s.row(1).onRemove());
    for (const away of [false, true]) {
        if (away) { s.at.selectedOppId = 'o_won'; has(s.page(), 'Remove from deal'); hasNot(s.page(), 'Saving the last change…'); s.at.selectedOppId = 'o_open'; }
        has(s.page(), 'Saving the last change…'); hasNot(s.page(), 'Remove from deal');
        await settled(Promise.all([s.row(0).onRemove(), s.add('c_none')]), 'a second change');
        assert.equal(s.sent.length, 1, 'REGRESSION: a second change sent while the first is out');
    }
    s.at.addingPeople = false;
    await p.land(stored(['c_ana', 'c_old'], 'Cora Ana (Buyer), Olga Merged'));
    hasNot(s.page(), 'Saving the last change…');
    s.start(() => items.find((x) => x.words.endsWith('Remove from deal')).press());
    await until(() => s.sent.length === 2, 'the change after the answer is not sent');
    assert.equal(s.at.open, false, 'the press closes the menu');
    assert.deepEqual(s.sent.at(-1)[2].people, { op: 'remove', contactId: 'c_ana' });
});

test("what comes back after another deal was picked waits for its own: a landed change is on it, a refusal is said when it is picked again and by no other, each deal's add panel its own — PRESSED", async () => {
    const s = peopleOn();
    const p = s.start(() => s.add('c_none'));
    assert.equal(s.parts('DealPeoplePanel')[0].key, 'o_open', 'REGRESSION: another deal picked keeps this one\'s add panel');
    s.at.selectedOppId = 'o_won';
    await p.land(refusedWith(409, 'Try again.'));
    hasNot(s.page(), 'Try again.');
    s.at.selectedOppId = 'o_open'; has(s.page(), 'The contact was not added to this deal — Try again.');
    s.at.selectedOppId = 'o_won'; s.page();
    await s.start(() => s.row(0).onRemove()).land(stored([], null));
    s.at.selectedOppId = 'o_open'; has(s.page(), 'Try again.');
    const q = s.start(() => s.row(1).onRemove());
    s.at.selectedOppId = 'o_won'; s.page();
    await q.land(stored(['c_ana', 'c_old'], 'Cora Ana (Buyer), Olga Merged'));
    s.at.selectedOppId = 'o_open';
    assert.deepEqual(s.names(), ['Cora Ana', 'Kit Kept']); hasNot(s.page(), 'Try again.');
});

test("an answer that lands under another org writes nothing and says nothing, and is out no more — PRESSED", async () => {
    for (const answer of [stored([], null), refusedWith(409, 'Try again.'), answerOf(502)]) {
        const s = peopleOn(), was = [s.app.opportunities, s.app.contacts];
        const p = s.start(() => s.row(1).onRemove()), q = s.start(() => s.row(0).onSetPersona('p_econ'));
        built().setRequestOrg('org_hs_b');
        await p.land(answer); await q.land(answer);
        assert.deepEqual([s.app.opportunities === was[0], s.app.contacts === was[1]], [true, true], "REGRESSION: org A's answer written into org B's lists");
        built().setRequestOrg(ORG);
        hasNot(s.page(), 'Try again.', 'may have been');
        s.start(() => s.row(1).onRemove()); s.start(() => s.row(0).onSetPersona('p_champ'));
        await until(() => s.sent.length === 4, 'held "Saving…" for good');
    }
});

test("a buyer persona: shown while it is out, one save per contact, the menu saying so; landed, it is the app's contact; refused, the chip is as it was — PRESSED", async () => {
    const contacts = CONTACTS.map((c) => (c.id === 'c_ana' ? { ...c, buyerPersona: 'p_champ', email: 'cora@acme.test' } : c));
    const menus = { open: true, showPersona: true };
    const s = peopleOn({ contacts, held: menus });
    has(textOfRows(s.page()), 'C Champion'); hasNot(s.page(), 'Saving the last pick…');
    const p = s.start(() => items.filter((x) => x.words === 'Economic')[0].press());
    assert.equal(s.at.open, false, 'the pick closes the menu'); s.at.open = true;
    const t = textOfRows(s.page());
    has(t, 'E Economic', 'Saving the last pick…'); assert.equal(t.split('Saving the last pick…').length, 2, "that contact's menu alone");
    items.filter((x) => x.words === 'Champion')[0].press();
    assert.equal(s.at.open, true, 'a greyed choice does nothing');
    await settled(s.row(0).onSetPersona('p_champ'), 'a second pick');
    assert.equal(s.sent.length, 1, 'REGRESSION: a second pick sent while the first is out');
    const other = s.start(() => s.row(1).onSetPersona('p_champ'));
    await until(() => s.sent.length === 2, "another contact's pick held");
    assert.deepEqual(s.sent.map(([url, , b]) => [url, b]), [['/.netlify/functions/contacts?id=c_ana', { id: 'c_ana', buyerPersona: 'p_econ' }], ['/.netlify/functions/contacts?id=c_named', { id: 'c_named', buyerPersona: 'p_champ' }]], 'the persona alone, of the contact picked');
    s.at.selectedOppId = 'o_won'; s.page();   // another deal picked: its contact is the same app's
    await p.land(answerOf(200, { contact: { ...contacts[0], buyerPersona: 'p_econ', title: 'As stored' } }));
    await other.land(refusedWith(403, 'Forbidden'));
    assert.deepEqual(['c_ana', 'c_named'].map((id) => { const c = s.app.contacts.find((x) => x.id === id); return [c.buyerPersona, c.title]; }), [['p_econ', 'As stored'], [undefined, undefined]], "REGRESSION: a landed persona never reaches the app's contacts");
    hasNot(s.page(), 'was not saved');
    s.at.selectedOppId = 'o_open'; s.at.open = false;
    has(s.page(), "Ned Named's buyer persona was not saved — You do not have permission to make this change.");
    has(textOfRows(s.page()), 'E Economic'); hasNot(textOfRows(s.page()), 'Champion', 'Saving the last pick…');
    await s.start(() => s.row(0).onSetPersona('p_champ')).land(answerOf(502));
    has(s.page(), "Cora Ana's buyer persona may have been saved — reload the page to see whether it was: The server returned 502.", 'C Champion');
    await s.start(() => s.row(0).onSetPersona('p_econ')).land(answerOf(200, {}));
    hasNot(s.page(), 'may have been saved'); has(textOfRows(s.page()), 'E Economic');
    await s.start(() => s.row(0).onSetPersona('p_champ')).land(refusedWith(409, 'Try again.'));
    has(textOfRows(s.page()), 'E Economic');   // what landed last, never the copy this screen loaded
    has(s.page(), "Cora Ana's buyer persona was not saved — Try again.");
});

test('a merged-away contact is written by nothing here: the ⋮ of its row is the kept one\'s; a role that may not write is offered no change — RENDERED, PRESSED', async () => {
    const s = peopleOn();
    await s.start(() => s.row(2).onSetPersona('p_econ')).land(answerOf(502));
    assert.equal(s.sent[0][0], '/.netlify/functions/contacts?id=c_kept', "REGRESSION: the merged-away contact's own row written");
    const alone = peopleOn({ role: 'User', contacts: CONTACTS.filter((c) => c.id !== 'c_kept') });
    alone.page(); assert.equal(alone.row(2).onSetPersona, null, 'the kept one not held: no row to write');
    for (const [role, rows] of [['Admin', 3], ['Manager', 3], ['User', 3], ['ReadOnly', 0], ['Dispatcher', 0]]) {
        const r = peopleOn({ role, held: { addingPeople: true } });
        has(r.page(), 'Contacts on this deal (3)');
        assert.deepEqual([role, r.parts('ContactRowKebab').length, pressed.filter((b) => b.words === 'Contact to opp').length, r.parts('AddContactToOppPanel').length], [role, rows, rows ? 1 : 0, rows ? 1 : 0]);
    }
    const open = { ...DEAL }; draw(open); press('Contact to opp'); assert.equal(open.addingPeople, true);
    draw(open); press('Contact to opp'); assert.equal(open.addingPeople, false);
});

test('a filter that matches nothing keeps its bar and says how many are under All; a planned task is under Upcoming — RENDERED', () => {
    const held = { selectedAccountId: 'a_ana' };
    const t = draw(held);
    has(t, 'Upcoming 1 ');
    press('Notes');
    has(draw(held), 'Showing 0 of 4 events', 'No notes in this period — 4 under All.');
    press('All');
    has(draw(held), 'Showing 4 of 4 events');
});

test('a print window the browser blocked is said beside the button pressed, on that history alone, until its Close or the next press — PRESSED', () => {
    for (const [held, other] of [[{ selectedAccountId: 'a_ana' }, { selectedAccountId: 'a_sam1' }], [{ historySubTab: 'contact', selectedContactId: 'c_ana' }, { historySubTab: 'account' }], [{ ...DEAL }, { selectedOppId: 'o_won' }]]) {
        hasNot(draw(held), PRINT_BLOCKED);
        press('Export PDF', { blocked: true });
        has(draw(held), PRINT_BLOCKED);
        hasNot(draw({ ...held, ...other }), PRINT_BLOCKED);
        draw(held); press('Export PDF');
        hasNot(draw(held), PRINT_BLOCKED);
        press('Export PDF', { blocked: true }); draw(held); press('Close');
        hasNot(draw(held), PRINT_BLOCKED);
    }
    // The report tabs' own Export PDF: what it prints is read off the page, so the page is a stand-in.
    const held = {}, on = { subTab: 'pipeline' }, el = { innerHTML: '<p>x</p>', querySelectorAll: () => [], cloneNode() { return this; } };
    draw(held, on); press('↗ Export PDF', { blocked: true, el });
    has(draw(held, on), PRINT_BLOCKED);
    hasNot(draw(held, { subTab: 'performance' }), PRINT_BLOCKED);
    draw(held, on); press('Close');
    hasNot(draw(held, on), PRINT_BLOCKED);
});

// One account, its contact and two deals of theirs, on Wednesday 16 December 2026, noon: a log for every group of the feed.
const NOON = new Date(2026, 11, 16, 12);
const on = (id, type, date, o) => ({ id, type, subject: id, date, ownerId: 'usr_ana', accountId: 'a_ana', ...o });
const WEEK = { now: NOON, over: {
    opportunities: [deal('o_big', { opportunityName: 'Big won', stage: 'Closed Won', wonDate: '2026-12-03', arr: 1200000 }), deal('o_small', { opportunityName: 'Small open', stage: 'Proposal', createdDate: '2026-11-02', arr: 40000 })],
    activities: [on('Today call', 'Call', '2026-12-16', { createdAt: new Date(2026, 11, 16, 9, 5).toISOString() }), on('Yesterday mail', 'Email', '2026-12-15', { contactId: 'c_ana' }), on('Monday note', 'Note', '2026-12-14'), on('Second call', 'Call', '2026-12-02'),
        on('Ninth call', 'Call', '2026-12-09'), on('November call', 'Call', '2026-11-20', { contactId: 'c_ana' }), on('September mail', 'Email', '2026-09-10'), on('Planned meeting', 'Meeting', '2026-12-20', { contactId: 'c_ana' })],
    tasks: [{ id: 'Done task', title: 'Done task', accountId: 'a_ana', contactId: 'c_ana', ownerId: 'usr_ana', status: 'Completed', completed: true, completedDate: '2026-12-08', dueDate: '2026-12-30' },
        ...['Due task', 'Late task'].map((id, i) => ({ id, title: id, accountId: 'a_ana', contactId: 'c_ana', ownerId: 'usr_ana', status: 'Open', dueDate: ['2026-12-28', '2026-12-10'][i] }))] } };
WEEK.over.visibleAllPipelines = WEEK.over.opportunities;
const ROWS = ['Due task', 'Planned meeting', 'Today call', 'Yesterday mail', 'Monday note', 'Late task', 'Ninth call', 'Done task', 'Big won', 'Second call', 'November call', 'Small open', 'September mail'];
// The feed's rows as they stand on the page, and its groups with the count each says.
const feedOf = (t) => { const s = t.slice(t.search(/Showing \d+ of \d+ events/), t.indexOf(' at a glance')); return { rows: ROWS.filter((r) => s.includes(r)).sort((a, b) => s.indexOf(a) - s.indexOf(b)), groups: [...s.matchAll(/(Upcoming|Today|Yesterday|This week|Earlier this month|Last month|Earlier) (\d+) /g)].map((m) => `${m[1]} ${m[2]}`), words: s }; };

test('an account and a contact history whole: the groups and rows newest first, what each chip leaves, every line of the rail, the amounts, the clock time, the page\'s heading — RENDERED, PRESSED', () => {
    const held = { selectedAccountId: 'a_ana' };
    const t = draw(held, WEEK), feed = feedOf(t);
    assert.deepEqual(feed.rows, ROWS);
    assert.deepEqual(feed.groups, ['Upcoming 2', 'Today 1', 'Yesterday 1', 'This week 1', 'Earlier this month 5', 'Last month 2', 'Earlier 1'], 'REGRESSION: a day of this month under "Last month", or the groups out of order');
    has(feed.words, '9:05 am ● CALL Today call', '★ WON Big won $1.2M', '◈ DEAL Small open $40K');
    has(t, 'Account at a glance Anaco Segment — Owner Ana New Won (period) $1.2M Open pipeline $40K Activity Mix (Period) Calls 4 Emails 2 Meetings 0 Tasks 1 Insight');
    for (const [chip, rows] of [['Deals', ['Big won', 'Small open']], ['Tasks', ['Due task', 'Late task', 'Done task']], ['Notes', ['Monday note']], ['Activities', ROWS.filter((r) => !/task|won|open/.test(r))], ['All', ROWS]]) {
        draw(held, WEEK); press(chip);
        assert.deepEqual(feedOf(draw(held, WEEK)).rows, rows, chip);
    }
    assert.ok(press('Export PDF').html.includes('<h1>Account History — Anaco</h1>'));

    const con = { historySubTab: 'contact', selectedContactId: 'c_ana' }, c = draw(con, WEEK);
    has(c, 'Contact at a glance CA Cora Ana Company — Engagement COOL Email — Phone — Influenced rev. $1.2M Open pipeline $40K Activity Mix (Period) Calls 1 Emails 1 Meetings 0 Tasks 1 Insight');
    assert.deepEqual(feedOf(c).rows, ['Due task', 'Planned meeting', 'Yesterday mail', 'Late task', 'Done task', 'Big won', 'November call', 'Small open']);
    assert.ok(press('Export PDF').html.includes('<h1>Contact History — Cora Ana</h1>'), 'REGRESSION: a contact\'s page headed as an account\'s');
    const engaged = (n) => /Engagement (\w+)/.exec(draw(con, { now: NOON, over: { ...WEEK.over, tasks: [], activities: Array.from({ length: n }, (_, i) => on('n' + i, 'Call', '2026-12-01', { contactId: 'c_ana' })) } }))[1];
    assert.deepEqual([0, 3, 4, 9, 10].map(engaged), ['COOL', 'COOL', 'WARM', 'WARM', 'HOT']);
});

test("the Activities tile, its monthly average, Engagement, the mix and the Insight count what has happened; what is planned, a task still open and a log with no day are the feed's alone — RENDERED", () => {
    const t = draw({ selectedAccountId: 'a_ana' }, WEEK);
    has(t, 'Activities 8 1 / mo avg over 6 mo Tasks Done 1 ', 'Showing 13 of 13 events', '+8 activities logged in this period. 1 open deal worth $40K.');
    const c = draw({ historySubTab: 'contact', selectedContactId: 'c_ana' }, WEEK);
    has(c, 'Activities 3 logged Tasks Done 1 ', 'Engagement COOL', '3 activities logged in this period.');
    // Nothing but plans: nothing has been logged.
    const plans = { now: NOON, over: { opportunities: [], visibleAllPipelines: [], activities: [on('Planned meeting', 'Meeting', '2026-12-20')], tasks: [WEEK.over.tasks[1]] } };
    has(draw({ selectedAccountId: 'a_ana' }, plans), 'Activities 0 0 / mo avg', 'Upcoming 2 ', 'Meetings 0 Tasks 0', 'No activities logged in this period.');
    const t2 = draw({ selectedAccountId: 'a_ana', period: 'all' }, { now: NOON, over: { ...plans.over, tasks: [], activities: [on('Dayless', 'Call', '')] } });
    has(t2, 'Activities 0 ', 'Dayless');
});

test('every group a day can fall in is one the feeds draw — RENDERED', () => {
    for (let day = 1; day <= 31; day += 5) {
        const now = new Date(2026, 11, day, 12), at = (n) => isoLocal(new Date(2026, 11, day - n, 12));
        const activities = [-3, 0, 1, 2, 5, 12, 20, 33, 70, 200].map((n, i) => on(`log${i}.`, 'Call', at(n), { opportunityId: 'o_small' }));
        const over = { now, over: { ...WEEK.over, opportunities: [WEEK.over.opportunities[1]], tasks: [], activities } };
        const want = [...new Set(activities.map((a) => timelineBucket(a.date, now)))];
        for (const t of [draw({ selectedAccountId: 'a_ana', period: 'all' }, over), draw({ historySubTab: 'opportunity', selectedOppId: 'o_small' }, over)]) {
            for (const a of activities) assert.ok(t.includes(a.subject), `REGRESSION: ${a.date} seen ${isoLocal(now)} (${timelineBucket(a.date, now)}) is drawn nowhere`);
            for (const g of want) has(t, g);
        }
    }
});

test('what the screen keeps is worked out again when what it reads changes: the period for the feed, the tiles and the page; a member\'s name; a contact that takes another\'s name — PRESSED', () => {
    memos.forget();
    const held = { selectedAccountId: 'a_ana' };
    has(draw(held, WEEK), 'September mail', 'Activities 8 ');
    assert.ok(press('Export PDF').html.includes('Period: 6 months'));
    press('1 month');
    const t = draw(held, WEEK);
    has(t, 'November call', 'Activities 7 '); hasNot(t, 'September mail', 'Small open');
    const { html } = press('Export PDF');
    assert.ok(html.includes('Period: 1 month') && !html.includes('September mail'), 'REGRESSION: the page headed with the period first drawn');
    const settings = (users) => ({ users, teams: [], territories: [], fiscalYearStart: '1', funnelStages: [{ name: 'Proposal' }] });
    const renamed = { now: NOON, over: { ...WEEK.over, settings: settings(USERS.map((u) => (u.id === 'usr_ana' ? { ...u, name: 'Ana Newer' } : u))) } };
    has(draw(held, renamed), 'Owner Ana Newer', 'by Ana Newer');
    // Two contacts of one name: the box says which is picked, once the other has come.
    const con = { historySubTab: 'contact', selectedContactId: 'c_ana' };
    hasNot(draw(con, WEEK), 'Cora Ana · Buyer');
    const buyer = CONTACTS.map((c) => (c.id === 'c_ana' ? { ...c, title: 'Buyer' } : c));
    has(draw(con, { now: NOON, over: { ...WEEK.over, contacts: [...buyer, { id: 'c_twin', firstName: 'Cora', lastName: 'Ana', orgId: ORG, ownerId: 'usr_ana' }] } }), 'Cora Ana · Buyer');
});

test('a contact with no name is called by its email wherever this screen names it: the picker, its search, the box, the glance, the page — RENDERED, PRESSED', () => {
    const contacts = [...CONTACTS, { id: 'c_mail', email: 'only@mail.test', company: 'Coz', orgId: ORG, ownerId: 'usr_ana' }, { id: 'c_blank', orgId: ORG, ownerId: 'usr_ana' }];
    const at = (held) => draw({ historySubTab: 'contact', ...held }, { over: { contacts } });
    has(at({ conOpen: true }), 'only@mail.test — Coz', 'Unknown contact');
    const found = at({ conOpen: true, conSearch: 'Only@' });
    has(found, 'only@mail.test — Coz'); hasNot(found, 'Cora Ana', 'Unknown contact');
    has(at({ conOpen: true, conSearch: 'cora a' }), 'Cora Ana');
    const t = at({ selectedContactId: 'c_mail' });
    has(t, 'Contact at a glance ? only@mail.test Company Coz');
    assert.ok(press('Export PDF').html.includes('<h1>Contact History — only@mail.test</h1>'), 'REGRESSION: a page that names nobody');
    at({ selectedContactId: 'c_blank' });
    assert.ok(press('Export PDF').html.includes('<h1>Contact History — Unknown contact</h1>'));
});

test('no part of the screen is declared inside it: a letter typed rebuilt the whole feed', () => {
    const s = read('src/Tabs/ReportsTab.jsx');
    const at = s.indexOf('\nfunction ActivityHistoryTab(');
    const body = s.slice(at + '\nfunction ActivityHistoryTab('.length);
    assert.deepEqual([...body.matchAll(/\b(?:const|function) ([A-Z]\w*[a-z]\w*)\s*(?:=\s*(?:\([^)]*\)|\w+)\s*=>|\()/gm)].map((m) => m[1]), []);
});
