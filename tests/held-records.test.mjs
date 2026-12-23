// tests/held-records.test.mjs
//
// A value a record holds that its list lacks now, drawn as itself on the record panels, the tab filters, the Price Book and
// Reports (state §0.443, guide §18b153; the batch plan's step 99). Each select showed its first option instead: a segment
// renamed in Settings read "— None —", a filter by an industry no account holds read "All industries" over an empty list. A
// buyer persona set in Reports read as its id on the contact, and as a conflict with its own name in a merge. A person no
// longer active stayed on a report's delivery, counted, named nowhere and past taking off.
//
// Every screen here is mounted and read; what a Save or an Export sends is read off the request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { sentBody } from '../src/utils/leaveOut.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
// A tab's own file with the parts it keeps to itself handed out too; its paths read from the repo's root.
const opened = (file, parts) => `${read('src/Tabs/' + file).replace(/(from '|import\(')\.\.\//g, "$1./src/")}
export { ${parts} }; export { AppProvider } from './src/AppContext.jsx'; export { setRequestOrg } from './src/utils/storage.js';`;
const kept = {};
const app = (key, source) => (kept[key] ??= bundleOf(typeof source === 'function' ? source() : source));
const rails = () => app('rails', `export { default as AccountRail } from './src/components/rails/AccountRail.jsx';
    export { default as ContactRail } from './src/components/rails/ContactRail.jsx';
    export { default as TaskRail } from './src/components/rails/TaskRail.jsx';
    export { default as ContactMergeReviewModal } from './src/components/modals/ContactMergeReviewModal.jsx';
    export { default as DocumentsTab } from './src/Tabs/DocumentsTab.jsx';
    export { default as DocumentRail } from './src/components/documents/DocumentRail.jsx';
    export { default as ContactsTab } from './src/Tabs/ContactsTab.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';`);

const none = () => {};
const READ = Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'settings', 'profile'].map((n) => [n, { read: true, error: false }]));
const ANN = { id: 'usr_ann', name: 'Ann Rep', userType: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_ann' };
const CHAMPION = { id: 'p_1734000000000', name: 'Champion', color: '#123456' };
const PERSONAS = [CHAMPION, { id: 'p_1734000000001', name: 'Economic Buyer' }];
const GONE = 'p_1700000000000';

// What a select shows, as the browser does: the option its value matches — else the first one that can be picked.
const optionsOf = (s, select) => s.all((n) => n.type === 'option', [select]).map((o) => ({ value: o.props.value, words: s.textOf(o).replace(/^\. /, '.'), off: !!o.props.disabled }));
const shown = (s, select) => { const all = optionsOf(s, select), at = all.find((o) => o.value === select.props.value) || all.find((o) => !o.off); return [at.words, at.off]; };
const valued = (s) => { for (const o of s.all((n) => n.type === 'option')) assert.ok('value' in o.props, `an option with no value: ${s.textOf(o)}`); };

// One screen over a small model of the app; what it saves is st.sent.
const open = (name, own = {}, B = rails(), props = {}) => {
    page();
    globalThis.Node ??= class Node {};
    B.setRequestOrg('org_a');
    const st = { sent: [], ctx: null, answer: { ok: true } };
    const landed = async (data) => { st.sent.push(sentBody(data)); return st.answer; };
    st.ctx = {
        accounts: [], contacts: [], opportunities: [], tasks: [], activities: [], leads: [], documents: [], settings: { users: [ANN] }, loads: READ,
        myProfile: ANN, myIdHere: 'usr_ann', currentUser: 'Ann Rep', currentUserId: 'user_ann', activeOrgId: 'org_a', userRole: 'Admin', canSeeAll: true, isMobile: false, railStack: [],
        handleSaveAccount: landed, handleSaveContact: landed, handleSaveTask: landed, getSubAccounts: () => [], escapeBlocked: () => false, showConfirm: none, fetchVersions: async () => [], ...own };
    // Every setter a screen takes and this test does not read.
    st.ctx = new Proxy(st.ctx, { get: (o, k) => (k in o ? o[k] : typeof k === 'string' && /^(set|load|open|add|toggle|exportToCSV)[A-Z]?/.test(k) ? none : undefined) });
    st.s = mount(() => createElement(B.AppProvider, { value: st.ctx }, createElement(B[name], props)), { nodeOf: () => ({ contains: () => true, focus() {}, style: {}, offsetWidth: 180, offsetHeight: 200, scrollHeight: 200, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }) }) });
    st.at = (label) => shown(st.s, st.s.field(label));
    st.pick = (label, v) => st.s.type(st.s.field(label), v);
    st.save = async () => { st.s.press(st.s.button('Save Changes')); await settled(st.s.turns(5)); return st.sent.at(-1); };
    return st;
};

const ACME = Object.freeze({ id: 'a1', orgId: 'org_a', name: 'Acme', accountTier: 'account', parentAccountId: null, customerTypes: [], ownerId: 'usr_ann', accountOwner: 'Ann Rep' });
const accountRail = (more, settings = {}, mode = 'edit') => open('AccountRail', { accounts: [{ ...ACME, ...more }], accountRailId: 'a1', accountRailMode: mode, settings: { users: [ANN], accountSegmentTiers: [{ tier: 'SMB' }, { tier: 'Enterprise' }], ...settings } });
const details = (st) => { st.s.press(st.s.one((n) => n.type === 'button' && st.s.textOf(n) === 'Details', 'the Details tab')); return st; };

test('HR1 the account panel: a segment the org renamed is drawn as itself, and an untouched save keeps it', async () => {
    const gone = accountRail({ accountSegment: 'Mid-Market' });
    assert.deepEqual(gone.at('Segment'), ['Mid-Market (not in your account segments)', true], 'REGRESSION: a held segment drawn as none');
    assert.deepEqual(await gone.save(), { id: 'a1', accountTier: 'account' });
    const cased = accountRail({ accountSegment: ' smb ' });
    assert.deepEqual(cased.at('Segment'), ['SMB', false], 'one the counts and the filter read as SMB is not off the list');
    assert.deepEqual(await cased.save(), { id: 'a1', accountTier: 'account' }, 'REGRESSION: drawing it wrote it');
    assert.deepEqual([accountRail({ accountSegment: 'Enterprise' }).at('Segment'), accountRail({}).at('Segment')[1]], [['Enterprise', false], false]);
    gone.pick('Segment', 'SMB');
    assert.equal((await gone.save()).accountSegment, 'SMB');
});

test('HR2 the account panel: a Fiscal Year End stored as "6", "6/30" or "June" is June; one that names no month is itself; the panel read says the same', async () => {
    for (const [held, words] of [['06', ['June', false]], ['6', ['June', false]], ['6/30', ['June', false]], ['june', ['June', false]], ['1 July', ['1 July (not a month)', true]], ['31/12', ['31/12 (not a month)', true]], ['FY26', ['FY26 (not a month)', true]], ['', ['— Not set —', false]]]) {
        const st = details(accountRail({ fiscalYearEnd: held }));
        assert.deepEqual(st.at('Fiscal Year End'), words, held);
        assert.deepEqual(await st.save(), { id: 'a1', accountTier: 'account' }, held);
        const seen = details(accountRail({ fiscalYearEnd: held }, {}, 'view')).s.text();
        if (held) assert.ok(seen.includes(words[1] ? held : 'June'), `${held}: ${seen}`);
    }
});

const CARA = Object.freeze({ id: 'c1', orgId: 'org_a', firstName: 'Cara', lastName: 'Lee', company: '', accountId: null, managers: [], directReports: [], ownerId: 'usr_ann', assignedRep: 'Ann Rep' });
const contactRail = (more, mode = 'edit', buyerPersonas = PERSONAS) => open('ContactRail', { contacts: [{ ...CARA, ...more }], contactRailId: 'c1', contactRailMode: mode, settings: { users: [ANN], buyerPersonas } });
const personaBox = (st) => st.s.one((n) => n.type === 'input' && n.props.placeholder === 'Type to search…' && Object.hasOwn(n.props, 'value') && n === st.s.field('Buyer Persona'), 'the persona box');

test('HR3 the contact panel: a prefix off the list is drawn as itself and kept by an untouched save', async () => {
    const st = contactRail({ prefix: 'Rev.' });
    assert.deepEqual(st.at('Prefix'), ['Rev. (not a prefix)', true], 'REGRESSION: "—" over a stored prefix');
    assert.deepEqual(await st.save(), { id: 'c1' });
    assert.deepEqual([contactRail({ prefix: 'Dr.' }).at('Prefix'), contactRail({}).at('Prefix')], [['Dr.', false], ['—', false]]);
});

test('HR4 the contact panel: a buyer persona stored by its id reads by its name, one the org has no more is said, and an untouched save sends none', async () => {
    const st = contactRail({ buyerPersona: CHAMPION.id });
    assert.equal(personaBox(st).props.value, 'Champion', 'REGRESSION: an id in the box');
    assert.deepEqual(await st.save(), { id: 'c1' }, 'REGRESSION: the name written over the id by a save that did not touch it');
    // Another is sent as typed; typed back after a save that may have landed, it is the value it opened with, not its name.
    const lost = contactRail({ buyerPersona: CHAMPION.id });
    lost.answer = { unproven: true };
    for (const [typed, sent] of [['Economic Buyer', 'Economic Buyer'], ['Champion', CHAMPION.id], ['', '']]) {
        lost.s.type(personaBox(lost), typed);
        assert.equal((await lost.save()).buyerPersona, sent, typed);
    }
    const gone = contactRail({ buyerPersona: GONE });
    assert.equal(personaBox(gone).props.value, 'A persona (not in your personas)');
    assert.deepEqual(await gone.save(), { id: 'c1' });
    for (const [held, words] of [[CHAMPION.id, 'Champion'], ['Champion', 'Champion'], [GONE, 'A persona (not in your personas)'], ['Skeptic', 'Skeptic (not in your personas)']]) {
        const text = contactRail({ buyerPersona: held }, 'view').s.text();
        assert.ok(text.includes(words) && !text.includes('p_17') && !(words === 'Champion' && text.includes('not in your')), `${held}: ${text}`);
    }
    // A workspace that saved no list of personas has none to be off: Settings shows the app's own, Champion among them.
    for (const none of [[], undefined]) assert.ok(!contactRail({ buyerPersona: 'Champion' }, 'view', none ?? null).s.text().includes('not in your'), 'REGRESSION: every persona said to be off a list that was never saved');
});

test('HR5 the Contacts export writes the persona by the same reading', () => {
    const files = [], contacts = [CHAMPION.id, 'Champion', GONE, 'Skeptic', ''].map((buyerPersona, i) => ({ ...CARA, id: `c${i}`, lastName: `Lee${i}`, buyerPersona }));
    const st = open('ContactsTab', { contacts, visibleContacts: contacts, selectedContacts: [], contactsSortBy: 'lastName', settings: { users: [ANN], buyerPersonas: PERSONAS }, exportToCSV: (...a) => files.push(a) });
    st.s.press(st.s.all((n) => n.type === 'button' && /export/i.test(st.s.textOf(n)))[0]);
    assert.deepEqual(files[0][2].map((r) => r.at(-1)).sort(), ['Champion', 'Champion', 'A persona (not in your personas)', 'Skeptic', ''].sort(), 'REGRESSION: an id in the file');
});

const mergeOf = async (a, b, press) => {
    const did = [], contacts = [{ ...CARA, id: 'c1', buyerPersona: a, createdAt: '2026-01-01' }, { ...CARA, id: 'c2', buyerPersona: b, createdAt: '2026-02-01' }];
    const st = open('ContactMergeReviewModal', { contacts, contactMergeModal: { aId: 'c1', bId: 'c2' }, settings: { users: [ANN], buyerPersonas: PERSONAS }, handleContactMerge: async (m) => { did.push(m); return null; } });
    await settled(st.s.turns(3));
    const text = st.s.text();
    if (press) { st.s.press(st.s.all((n) => n.props.onClick && st.s.textOf(n) === press).at(-1)); }
    st.s.press(st.s.all((n) => n.type === 'button' && /^Merge/.test(st.s.textOf(n))).at(-1));
    await settled(st.s.turns(3));
    return { text, resolved: did[0].resolvedFields };
};
test('HR6 the merge window: one persona stored by id and by name is no conflict; two are read by their names and the value picked is written as stored', async () => {
    const same = await mergeOf(CHAMPION.id, 'champion');
    assert.ok(!same.text.includes('Buyer persona'), `REGRESSION: a conflict between a persona and itself: ${same.text}`);
    assert.ok(!('buyerPersona' in same.resolved), 'the one kept stands as stored');
    const two = await mergeOf('Economic Buyer', CHAMPION.id, 'Champion');
    assert.ok(two.text.includes('Economic Buyer') && !two.text.includes('p_17'), two.text);
    assert.equal(two.resolved.buyerPersona, CHAMPION.id, 'REGRESSION: the merge wrote the words drawn, not the value stored');
    const lost = await mergeOf('Champion', GONE);
    assert.ok(lost.text.includes('A persona (not in your personas)') && !lost.text.includes(GONE), lost.text);
    assert.equal((await mergeOf('', GONE)).resolved.buyerPersona, GONE, 'filled as stored');
});

const TASK = Object.freeze({ id: 't1', orgId: 'org_a', title: 'Call back', type: 'Call', dueDate: '2026-12-20', priority: 'Medium', status: 'Open', completed: false, completedDate: null, ownerId: 'usr_ann', assignedTo: 'Ann Rep', contacts: [] });
const taskRail = (more) => open('TaskRail', { tasks: [{ ...TASK, ...more }], taskRailId: 't1', taskRailMode: 'edit', settings: { users: [ANN], taskTypes: ['Call'] } });
test('HR7 the task panel: a status or a priority off the list is drawn as itself, no priority as none; an untouched save sends neither', async () => {
    const st = taskRail({ status: 'Waiting', priority: 'Urgent' });
    assert.deepEqual([st.at('Status'), st.at('Priority')], [['Waiting (not a task status)', true], ['Urgent (not a task priority)', true]], 'REGRESSION: "Open" and "High" over what the task holds');
    assert.deepEqual(await st.save(), { id: 't1' });
    const bare = taskRail({ status: null, priority: null });
    assert.deepEqual([bare.at('Status'), bare.at('Priority')], [['Open', false], ['— No priority —', true]], 'REGRESSION: a task with no priority read High');
    assert.deepEqual(await bare.save(), { id: 't1' });
    bare.pick('Priority', 'Low');
    assert.equal((await bare.save()).priority, 'Low');
    assert.deepEqual([taskRail({}).at('Status'), taskRail({}).at('Priority')], [['Open', false], ['Medium', false]]);
});

const FILE = { id: 'x1', orgId: 'org_a', name: 'Proposal', ext: 'pdf', category: 'Note', sizeKb: 10, ownerId: 'user_me', ownerName: 'Bo Stone', visibilityKind: 'team', visibilityUserIds: [], version: 1, links: [] };
test('HR8 the document panel: a category off the list is drawn as itself, none as not set', async () => {
    const railOf = async (category) => { const st = open('DocumentRail', { documents: [{ ...FILE, category }], documentRailId: 'x1' }); await st.s.turns(); return shown(st.s, st.s.all((n) => n.type === 'select')[0]); };
    assert.deepEqual([await railOf('Blueprint'), await railOf(null), await railOf('Note')], [['Blueprint (not a document category)', true], ['— Not set —', true], ['Note', false]], 'REGRESSION: the first category over the one it holds');
});

test('HR9 the document library: a type or an owner filtered by whose last document went stays drawn over the empty list; a library not read is not said to lack them', () => {
    const st = open('DocumentsTab', { documents: [FILE, { ...FILE, id: 'x2', ext: 'docx', ownerName: 'Al Ray' }] }), box = (i) => st.s.all((n) => n.type === 'select')[i];
    st.s.type(box(1), 'pdf'); st.s.type(box(2), 'Bo Stone');
    assert.deepEqual([shown(st.s, box(1)), shown(st.s, box(2))], [['.pdf', false], ['Bo Stone', false]]);
    const now = (more) => { const o = st.ctx; st.ctx = new Proxy(o, { get: (t, k) => (k in more ? more[k] : t[k]) }); st.s.settle(); return [shown(st.s, box(1)), shown(st.s, box(2))]; };
    assert.deepEqual(now({ documents: [{ ...FILE, id: 'x2', ext: 'docx', ownerName: 'Al Ray' }] }), [['.pdf (no document has it now)', true], ['Bo Stone (owns no document now)', true]], 'REGRESSION: "All types" and "Any owner" over an empty list');
    assert.ok(st.s.text().includes('0 shown'), 'the filter still stands');
    for (const unread of [{ docsLoading: true }, { docsLoading: false, docsError: 'The server returned 500.' }]) assert.deepEqual(now({ documents: [], ...unread }), [['.pdf (not checked)', true], ['Bo Stone (not checked)', true]]);
});

// The filter panel over the whole tab: opened, a filter applied, opened again.
test('HR10 the Accounts filter: an industry, segment or type off the choices is drawn as itself; Mine offers the industry of every account seen', () => {
    const B = app('accounts', () => opened('AccountsTab.jsx', 'FilterPanel'));
    const at = (currentFilters, more = {}) => {
        const st = open('FilterPanel', {}, B, { open: true, onClose: none, onApply: (f) => st.sent.push(f), industries: ['Energy', 'Retail'], accounts: [{ industry: 'Energy' }, { industry: 'Retail' }], ownerChoices: [], assignRepChoices: [],
            settings: { users: [ANN], accountTypes: ['Customer'], accountSegmentTiers: [{ tier: 'SMB' }] },
            currentFilters: { industry: '__all__', owner: '__all__', assignRep: '__all__', hasPipe: '__all__', accountType: '__all__', accountSegment: '__all__', ...currentFilters }, ...more });
        return st;
    };
    const gone = at({ industry: 'Mining', accountSegment: 'Mid', accountType: 'Prospect' });
    assert.deepEqual(['Industry', 'Segment', 'Account Type'].map(gone.at), [['Mining (no account holds it now)', true], ['Mid (not in your account segments)', true], ['Prospect (not in your account types)', true]], 'REGRESSION: "All …" over a filter that stands');
    const plain = at({ industry: 'Retail', accountSegment: 'smb' });
    assert.deepEqual(['Industry', 'Segment', 'Account Type'].map(plain.at), [['Retail', false], ['SMB', false], ['All types', false]]);
    // The tab hands the panel the industries of every live account the member sees: under Mine, one a colleague's account
    // holds is no word off the list; a merged-away account's is none.
    const rows = [{ ...ACME, industry: 'Energy' }, { ...ACME, id: 'a2', name: 'Bolt', ownerId: 'usr_bo', industry: 'Mining' }, { ...ACME, id: 'a3', name: 'Cove', industry: 'Farming', mergeArchived: true, mergedIntoId: 'a1' }];
    const tab = app('accountsTab', "export { default as AccountsTab } from './src/Tabs/AccountsTab.jsx'; export { AppProvider } from './src/AppContext.jsx'; export { setRequestOrg } from './src/utils/storage.js';");
    const st = open('AccountsTab', { accounts: rows, visibleAccounts: rows, selectedAccounts: [] }, tab);
    st.s.press(st.s.all((n) => n.type === 'button' && /^\W*Filters?\W*$/.test(st.s.textOf(n)))[0]);
    assert.ok(st.s.text().includes('Acme') && !st.s.text().includes('Bolt'), 'the tab stands on Mine');
    assert.deepEqual(optionsOf(st.s, st.s.field('Industry')).map((o) => o.words), ['All industries', 'Energy', 'Mining'], 'REGRESSION: the industries of the accounts under Mine alone, or a merged-away one\'s');
});

// The tab, its products and settings; the requests it sends.
const PRODUCT = { id: 'p1', name: 'Seat', category: 'Platform', productType: 'recurring', listPrice: '100', unit: 'user', active: true };
const book = async ({ products = [PRODUCT], settings = {}, quotes = [], subTab = 'pricebook' } = {}) => {
    page();
    window.__getClerkToken = async () => 'token';
    globalThis.Node ??= class Node {};
    localStorage.setItem('tab:quotes:subTab', 'deals');
    const B = app('quotes', "export { default as QuotesTab } from './src/Tabs/QuotesTab.jsx'; export { useQuotes } from './src/hooks/useQuotes.js'; export { AppProvider } from './src/AppContext.jsx'; export { setRequestOrg } from './src/utils/storage.js';");
    const st = { sent: [], products };
    B.setRequestOrg('org_a');
    const json = (body) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body) });
    globalThis.fetch = async (url, init = {}) => {
        const path = String(url).split('/functions/')[1];
        if (init.method && init.method !== 'GET') { st.sent.push(JSON.parse(init.body)); return json({ product: { ...PRODUCT, ...st.sent.at(-1) } }); }
        return json(path === 'quotes' ? { quotes } : path.startsWith('products') ? { products: st.products } : { events: [], job: null });
    };
    const App = () => {
        st.q = B.useQuotes({ reportLoad: none, adoptDeal: none, reloadDeals: none });
        return createElement(B.AppProvider, { value: { ...st.q, settings: { users: [{ ...ANN, role: 'Admin' }], ...settings }, opportunities: [{ id: 'dA', account: 'Acme', opportunityName: 'Acme deal', stage: 'Proposal', arr: '1000' }], currentUserId: 'usr_ann', userRole: 'Admin', isMobile: false, escapeBlocked: () => false,
            showConfirm: none, settingsTypedRef: { current: false }, setGuardNote: none, setActiveTab: none } }, createElement(B.QuotesTab));
    };
    st.s = mount(() => createElement(App));
    st.q.loadQuotes(); st.q.loadProducts();
    await st.s.turns(8);
    const tabOf = (words) => st.s.press(st.s.all((n) => n.type === 'button' && st.s.textOf(n).startsWith(words))[0]);
    if (subTab === 'pricebook') tabOf('Price Book');
    await st.s.turns(3);
    st.edit = () => st.s.press(st.s.all((n) => n.type === 'button' && st.s.textOf(n) === 'Edit')[0]);
    st.at = (label) => shown(st.s, st.s.field(label));
    st.save = async () => { st.s.press(st.s.button('Save Product')); await settled(st.s.turns(6)); };
    return st;
};

const TYPES = { productTypes: [{ id: 'pt_rental', name: 'Rental', lineKind: 'fee' }] };
test('HR11 the Price Book: a type is read by its name, one the org removed said — never the first type, never an id — and an untouched save sends neither it nor the unit', async () => {
    const cases = [['pt_rental', ['Rental', false]], ['one-time', ['One-time', false]], ['pt_ab12cd34ef', ['A type (not in your product types)', true]], ['license', ['license (not in your product types)', true]]];
    for (const [productType, words] of cases) {
        const st = await book({ products: [{ ...PRODUCT, productType, unit: 'pallet' }], settings: TYPES });
        const row = st.s.text();
        assert.ok(row.includes(words[0]) && !row.includes('pt_'), `REGRESSION: the row's type: ${row}`);
        st.edit();
        assert.deepEqual([st.at('Type'), st.at('Unit')], [words, ['pallet (not a price book unit)', true]], 'REGRESSION: the first type or unit over the one it holds');
        st.s.type(st.s.field('Description'), 'New words');
        await st.save();
        assert.deepEqual(st.sent, [{ id: 'p1', description: 'New words' }], productType);
    }
    const st = await book({ settings: TYPES });
    st.edit();
    assert.deepEqual([st.at('Type'), st.at('Unit')], [['Recurring', false], ['user', false]]);
});

test('HR12 the Price Book filter: a category whose last product went stays drawn', async () => {
    const st = await book({ products: [PRODUCT, { ...PRODUCT, id: 'p2', name: 'Crane', category: 'Lifting' }] });
    const box = () => st.s.all((n) => n.type === 'select' && optionsOf(st.s, n).some((o) => o.words === 'All categories'))[0];
    st.s.type(box(), 'Lifting');
    st.products = [PRODUCT]; st.q.loadProducts();
    await st.s.turns(6);
    assert.deepEqual(shown(st.s, box()), ['Lifting (no product holds it now)', true], 'REGRESSION: "All categories" over an empty list');
});

test("HR13 a quote's line of a removed type says so to the rep; the customer's copy says nothing of the org's lists", async () => {
    const { productTypeWords, productTypeLabel, cleanProductTypes } = await import('../src/utils/invoices.js');
    const types = cleanProductTypes(TYPES.productTypes);
    assert.deepEqual(['pt_rental', 'pt_gone', 'recurring', 'one-time', ''].map((id) => productTypeWords(id, types)), ['Rental', 'A type (not in your product types)', 'Recurring', 'One-time', '']);
    assert.deepEqual([productTypeLabel('pt_gone', types), productTypeLabel('', types)], ['pt_gone', '—'], 'as it was: the customer\'s copy decides its own dash (quoteMoneyRows.js)');
    const line = (productType) => ({ productId: 'p1', productName: 'Seat', productType, unit: 'user', listPrice: 100, quantity: 1, discountPct: 0, customPrice: false, taxable: true });
    const st = await book({ subTab: 'deals', settings: TYPES, quotes: [{ id: 'q1', quoteNumber: 'Q-1', version: 1, name: 'q1', opportunityId: 'dA', status: 'Draft', stamp: 's1', lineItems: [line('pt_gone'), line('pt_rental')], dealDiscount: 0, paymentTerms: 'Net 30 · Annual', validUntil: '2027-01-31', notes: '', totalValue: '200' }] });
    st.s.press(st.s.all((n) => n.type === 'div' && n.props.onClick && st.s.textOf(n).includes('Acme')).at(-1));
    await st.s.turns(3);
    st.s.press(st.s.all((n) => n.type === 'button' && st.s.textOf(n).startsWith('Edit in builder'))[0]);
    await st.s.turns(3);
    assert.ok(st.s.text().includes('A type (not in your product types)') && st.s.text().includes('Rental') && !st.s.text().includes('pt_gone'), `REGRESSION: an id on a quote's line: ${st.s.text()}`);
    st.s.press(st.s.button('Customer preview'));
    const drawn = st.s.text(), copy = drawn.slice(drawn.indexOf('Bill to'), drawn.indexOf('Payment terms:'));
    assert.ok(copy.includes('Seat') && copy.includes('Rental') && !copy.includes('not in your') && !copy.includes('pt_gone'), `REGRESSION: the org's own words on the customer's copy: ${copy}`);
});

const reports = () => app('reports', () => opened('ReportsTab.jsx', 'DeliveryDialog, DealPeoplePanel'));
test('HR14 a report delivery: a recipient deactivated or removed is a ticked row that comes off, and is never ticked anew', () => {
    const users = [ANN, { id: 'usr_ivy', name: 'Ivy Gone', active: false, email: 'ivy@itest.invalid' }], saved = [];
    const delivery = { enabled: true, cadence: 'weekly', hour: 8, minute: 0, weekday: 1, dayOfMonth: 1, timezone: 'UTC', emailTo: ['usr_ann', 'usr_ivy', 'usr_zed'], slack: false };
    const dialog = (roster) => { const report = { id: 'r1', name: 'Wins', config: { delivery } }; return open('DeliveryDialog', {}, reports(), { report, users: roster, slackConfigured: false, currentUserId: 'usr_ann', busy: false, note: null, onSave: (d) => saved.push(d.emailTo), onSendNow: none, onClose: none }).s; };
    const s = dialog(users), rows = () => s.all((n) => n.type === 'label' && /Ann Rep|Ivy|Unknown/.test(s.textOf(n))).map((n) => [s.textOf(n), s.all((x) => x.type === 'input', [n])[0].props.checked]);
    assert.deepEqual(rows().map(([w, on]) => [w.replace(' (no email)', ''), on]), [['Ann Rep', true], ['Ivy Gone (not an active member)', true], ['Unknown member (no longer a member)', true]], 'REGRESSION: a recipient counted and named nowhere');
    s.type(s.all((x) => x.type === 'input', s.all((n) => n.type === 'label' && s.textOf(n).startsWith('Ivy')))[0], undefined);
    s.press(s.button('Save schedule'));
    assert.deepEqual(saved, [['usr_ann', 'usr_zed']]);
    assert.ok(!s.text().includes('Ivy'), 'unticked, it is no choice');
    assert.ok(!dialog([]).text().includes('Unknown member'), 'the team not read: no word on who is a member');
});

test('HR15 Reports, a deal\'s contacts: a persona the org has no more is said in the row and first in the menu, no choice; one it has is ticked', () => {
    const at = (buyerPersona) => {
        const contacts = [{ ...CARA, buyerPersona }];
        const s = open('DealPeoplePanel', { contacts }, reports(), { deal: { id: 'd1', orgId: 'org_a', contactIds: ['c1'], contacts: 'Cara Lee' }, contacts, logs: [], buyerPersonas: PERSONAS, canEdit: true,
            saves: { peopleOut: new Set(), setPeopleOut: none, personaOut: new Map(), setPersonaOut: none, peopleSaid: new Map(), setPeopleSaid: none } }).s;
        const row = s.text();
        s.press(s.all((n) => n.type === 'button' && s.textOf(n) === '⋮')[0]);
        s.press(s.all((n) => n.type === 'div' && n.props.onClick && s.textOf(n).includes('Buyer Persona')).at(-1));
        return { row, first: s.all((n) => n.props['aria-disabled'] === 'true'), s };
    };
    for (const [held, words] of [[GONE, 'A persona (not in your personas)'], ['Skeptic', 'Skeptic (not in your personas)']]) {
        const { row, first, s } = at(held);
        assert.ok(row.includes(words) && !row.includes('p_17'), `REGRESSION: a held persona drawn as none: ${row}`);
        assert.equal(first.length, 1, 'REGRESSION: the menu does not say what a pick replaces');
        assert.ok(s.textOf(first[0]).startsWith(words) && !first[0].props.onClick, 'seen, never picked anew');
    }
    for (const held of [CHAMPION.id, 'Champion', '']) assert.equal(at(held).first.length, 0, held);
});

test('HR16 every option these screens draw carries its value, the deal window\'s too', () => {
    valued(accountRail({}).s); valued(contactRail({}).s); valued(taskRail({}).s);
    // The deal window's log form is behind a press and an open deal: its one text-only option is read off the file.
    for (const f of ['src/components/modals/OpportunityModal.jsx', 'src/components/rails/TaskRail.jsx', 'src/Tabs/QuotesTab.jsx', 'src/Tabs/ReportsTab.jsx']) assert.deepEqual(read(f).match(/<option(?![^>]*\bvalue=)[^>]*>/g), null, f);
});
