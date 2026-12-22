// tests/typed-lists.test.mjs
//
// State §0.398, guide §18b212 — the lists a member types into (the batch plan's step 52, its first half; Jeff, 21 Dec: "keep
// fixing while I am away").
//
// Eleven lists drew every match, in list order, with no count: the deal window's Contacts and buying committee, a document's
// link pickers, Reports' account and contact pickers and more — "Lee Ann" never found Ann Lee, and one letter put hundreds of
// rows on screen. They ask the shared matcher now (searchMatch.js). A tick list keeps every ticked row in view past the cut. A
// new account's or contact's warning lists three near names, nearest first, each opened by its own button, and counts the rest.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { matchSearch, capMatches } from '../src/utils/searchMatch.js';
import { contactsToAdd } from '../src/utils/buyingCommittee.js';
import { nearNameAccounts } from '../src/utils/pickLink.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
// A component a file keeps to itself, cut from its source to its closing line.
const own = (file, from, to) => { const s = read(file), a = s.indexOf(from), b = s.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return s.slice(a, b + to.length); };
let built;
const app = () => (built ??= bundleOf(`export { default as AccountRail } from './src/components/rails/AccountRail.jsx';
    export { default as ContactRail } from './src/components/rails/ContactRail.jsx';
    export { default as DealWindow } from './src/components/modals/OpportunityModal.jsx';
    export { default as LinkPicker } from './src/components/documents/DocumentLinkPicker.jsx';
    export { default as DocPicker } from './src/components/documents/DocumentPicker.jsx';
    export { default as CoachingNote } from './src/components/modals/CoachingNoteDialog.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    import React, { useState, useRef, useEffect } from 'react';
    import { matchSearch } from './src/utils/searchMatch.js';
    import { useTicked } from './src/hooks/useTicked.js';
    import { T } from './src/tokens.js';
    ${own('src/Tabs/ReportsTab.jsx', 'const EntitySelector = (', '\n};\n')}
    ${own('src/Tabs/ReportsTab.jsx', 'function AddContactToOppPanel(', '\n}\n')}
    import AnchoredMenu from './src/components/ui/AnchoredMenu.jsx';
    const useLocalLayer = () => {}; const Av = () => null;
    ${own('src/Tabs/LeadsTab.jsx', 'const RepPickerPopover = (', '\n};\n')}
    export { EntitySelector, AddContactToOppPanel, RepPickerPopover };`));

const ANN = { id: 'usr_ann', name: 'Ann Rep', userType: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_ann' };
const READ = Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'settings', 'profile', 'documents'].map((n) => [n, { read: true, error: false }]));
const none = () => {};
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i, String(i).padStart(2, '0')));
const person = (i, nn) => ({ id: `c${nn}`, orgId: 'org_a', firstName: 'Sam', lastName: `Person ${nn}`, company: 'Acme', email: `s${nn}@itest.invalid`, title: '' });
const over = (name, values, props = {}) => {
    page();
    const { AppProvider, setRequestOrg } = app();
    setRequestOrg('org_a');
    return mount(() => createElement(AppProvider, { value: { accounts: [], contacts: [], opportunities: [], tasks: [], activities: [], documents: [], settings: { users: [ANN] }, loads: READ, activeOrgId: 'org_a', myIdHere: 'usr_ann',
        myProfile: ANN, userRole: 'Admin', canSeeAll: true, escapeBlocked: () => false, isMobile: false, currentUser: 'Ann Rep', ...(typeof values === 'function' ? values() : values) } }, createElement(app()[name], typeof props === 'function' ? props() : props)), name === 'RepPickerPopover' ? { nodeOf: () => ({ offsetWidth: 224, offsetHeight: 288 }) } : {});
};
const searchBox = (s) => s.all((n) => n.type === 'input' && n.props.type !== 'checkbox')[0];
const count = (s, re) => (s.text().match(re) || []).length;

test('TL1 a tick list keeps every ticked row past the cut, once, and counts the rest', () => {
    const rows = many(60, (i) => i);
    const kept = capMatches(rows, 50, (x) => x === 55 || x === 3);
    assert.deepEqual([kept.shown.length, kept.shown.at(-1), kept.more], [51, 55, 9]);
    assert.deepEqual(capMatches(rows, 50, () => false), capMatches(rows, 50));
    const by = matchSearch(many(60, (i, nn) => `Sam ${nn}`), 'sam', { keep: (x) => x === 'Sam 58' });
    assert.deepEqual([by.shown.length, by.shown.at(-1), by.more], [51, 'Sam 58', 9]);
});

test('TL2 the buying committee: every word in any order, a name before a company, nothing for punctuation', () => {
    const C = [{ id: '1', firstName: 'Bo', lastName: 'Ray', company: 'Ann Lee Supply' }, { id: '2', firstName: 'Ann', lastName: 'Lee', company: 'Acme' }, { id: '3', firstName: 'Ann', lastName: 'Lee', mergeArchived: true }];
    assert.deepEqual(contactsToAdd(C, 'lee ann', []).map((c) => c.id), ['2', '1']);
    assert.deepEqual(contactsToAdd(C, ' - ', []), []);
    assert.deepEqual(contactsToAdd(C, 'lee ann', ['Ann Lee']).map((c) => c.id), ['1'], 'one already on the deal is not offered');
});

test('TL3 the deal window: Contacts lists fifty and says how many more, words in any order, and punctuation opens nothing', () => {
    const people = [...many(60, person), { id: 'cx', orgId: 'org_a', firstName: 'Ann', lastName: 'Lee', company: 'Acme' }];
    const DEAL = { id: 'd1', orgId: 'org_a', opportunityName: 'Renewal', account: 'Acme', accountId: 'a1', site: '', stage: 'Proposal', probability: 50, arr: '1', ownerId: 'usr_ann', salesRep: 'Ann Rep', forecastedCloseDate: '2026-12-31', pipelineId: 'default', contacts: '', contactIds: [], stageHistory: [], comments: [] };
    const settings = { users: [ANN], funnelStages: [{ name: 'Proposal', weight: 50 }], painPoints: [], products: [] };
    const accounts = [{ id: 'a1', orgId: 'org_a', name: 'Acme', accountTier: 'account', parentAccountId: null }];
    const s = over('DealWindow', { accounts, contacts: people, settings, visibleAllPipelines: [DEAL], openMeetingPrep: none, setOpportunities: none, showConfirm: none, setAccounts: none },
        { opportunity: DEAL, settings, accounts, contacts: people, pipelines: [{ id: 'default', name: 'Sales' }], activePipelineId: 'default', activities: [], tasks: [], currentUser: 'Ann Rep', onClose: none, onSave: none, onNewContact: none, onMadeContactTaken: none });
    const box = () => s.field('Contacts');
    s.type(box(), 'sam');
    assert.equal(count(s, /Sam Person \d\d/g), 50);
    assert.ok(s.text().includes('10 more — keep typing') && s.text().includes('+ New Contact'), s.text().slice(-400));
    s.type(box(), 'lee ann');
    assert.ok(s.text().includes('Ann Lee'), 'REGRESSION: a name typed the other way round found no one');
    s.type(box(), '-');
    assert.ok(!s.text().includes('+ New Contact') && !s.text().includes('Sam Person'), 'REGRESSION: punctuation listed fifty contacts');
    box().props.onFocus(); s.settle();
    assert.ok(!s.text().includes('+ New Contact'), 'nor on a focus');
    // The Contacts tab's "Add to buying committee", over the same matcher.
    s.press(s.all((n) => n.type === 'button' && /^Contacts\b/.test(s.textOf(n)))[0]);
    s.type(s.all((n) => n.type === 'input' && n.props.placeholder === 'Search contacts…')[0], 'sam');
    assert.ok(count(s, /Sam Person \d\d/g) === 50 && s.text().includes('10 more — keep typing'));
});

test('TL4 a document\'s link picker: eight of a kind while every kind is listed, fifty of one alone, a ticked one always drawn', () => {
    const accounts = many(60, (i, nn) => ({ id: `a${nn}`, orgId: 'org_a', name: `Plant ${nn}` }));
    const s = over('LinkPicker', { accounts, contacts: [{ id: 'c1', orgId: 'org_a', firstName: 'Ann', lastName: 'Lee', company: 'Zenith' }], showDocLinkPicker: true, setShowDocLinkPicker: none, setDocLinkPickerContext: none, linkDocument: none, unlinkDocument: none,
        docLinkPickerContext: { mode: 'select', currentLinks: [{ type: 'account', recordId: 'a40', name: 'Plant 40' }], onApply: none } });
    assert.equal(count(s, /Plant \d\d/g), 9);
    assert.ok(s.text().includes('Plant 40') && s.text().includes('51 more — keep typing'), 'REGRESSION: a ticked record past the cut could not be unticked');
    // Unticked, it stays where it is: the next row would slide under the pointer, and a second press untick that.
    const row = () => s.all((n) => n.type === 'div' && n.props.onClick && s.textOf(n).startsWith('Plant 40'))[0];
    s.press(row());
    assert.ok(row() && !s.textOf(row()).includes('✓'), 'REGRESSION: a row unticked past the cut left the list');
    s.press(row());
    assert.ok(s.textOf(row()).includes('✓'));
    s.type(searchBox(s), 'zenith');
    assert.ok(s.text().includes('Ann Lee'), 'found by its second line');
    s.type(searchBox(s), '');
    s.press(s.all((n) => n.type === 'button' && /^Accounts?\b/.test(s.textOf(n)))[0]);
    assert.ok(!s.text().includes('Ann Lee'), 'one kind alone');
    assert.ok(s.text().includes('10 more — keep typing'));
    s.type(searchBox(s), '07 plant');
    assert.equal(count(s, /Plant \d\d/g), 1);
});

test('TL5 linking an existing document: fifty, the ticked one kept, and a search that finds none says that', () => {
    const documents = many(60, (i, nn) => ({ id: `doc${nn}`, name: `Report ${nn}.pdf` }));
    const s = over('DocPicker', { documents }, { open: true, excludeIds: ['doc00'], onConfirm: none, onClose: none });
    assert.ok(count(s, /Report \d\d/g) === 50 && s.text().includes('9 more — keep typing'));
    s.type(searchBox(s), '59');
    s.press(s.all((n) => n.type === 'div' && n.props.onClick && s.textOf(n).includes('Report 59'))[0]);
    s.type(searchBox(s), '');
    assert.ok(s.text().includes('Report 59') && s.text().includes('8 more — keep typing'), 'REGRESSION: a ticked file past the cut left the list');
    const at59 = () => s.all((n) => n.type === 'div' && n.props.onClick && s.textOf(n).includes('Report 59'))[0];
    s.press(at59());
    assert.ok(at59(), 'unticked, it stays where it is');
    s.type(searchBox(s), 'zzz');
    assert.ok(s.text().includes('No documents match that.') && !s.text().includes('No other documents available.'));
    assert.ok(over('DocPicker', { documents: [] }, { open: true, excludeIds: [], onConfirm: none, onClose: none }).text().includes('No other documents available.'));
    const unread = over('DocPicker', { documents: [], loads: { ...READ, documents: { read: false, error: 'The server returned 500.' } } }, { open: true, excludeIds: [], onConfirm: none, onClose: none });
    unread.type(searchBox(unread), 'x');
    assert.ok(!unread.text().includes('No documents match that.'), 'a list not read is never a list of none');
});

test('TL6 Reports\' pickers and the reps popover: ranked, fifty, the rest said; a contact is found by email too', () => {
    const rows = [...many(60, person), { id: 'cx', firstName: 'Ann', lastName: 'Lee', company: 'Acme', email: 'zed@itest.invalid' }];
    const nameOf = (c) => `${c.firstName} ${c.lastName}`;
    const r = read('src/Tabs/ReportsTab.jsx'), call = r.slice(r.indexOf('rows={visibleContacts}')).match(/also=\{(.*)\}\n/)[1];   // the picker's own, run
    const at = { search: '' };
    const s = over('EntitySelector', {}, () => ({ label: 'Contact', selected: null, rows, also: new Function(`return ${call}`)(), search: at.search, setSearch: (v) => { at.search = v; }, open: true, setOpen: none, onSelect: none, refEl: { current: null }, nameOf }));
    assert.ok(s.text().includes('11 more — keep typing'));
    at.search = 'zed@'; s.settle();
    assert.ok(s.text().includes('Ann Lee') && !s.text().includes('Sam Person'), 'REGRESSION: a contact is not found by the email typed');
    const add = over('AddContactToOppPanel', {}, { onDeal: (c) => c.id === 'c00', allContacts: rows, onSave: none, onCancel: none, saving: false });
    assert.ok(count(add, /Sam Person \d\d/g) + count(add, /Ann Lee/g) === 50 && !add.text().includes('Person 00') && add.text().includes('10 more — keep typing'));
    add.type(searchBox(add), '59');
    add.press(add.all((n) => n.props.onClick && n.type !== 'button' && add.textOf(n).includes('Sam Person 59'))[0]);
    add.type(searchBox(add), '');
    assert.ok(add.text().includes('Sam Person 59') && add.text().includes('9 more — keep typing'), 'REGRESSION: a contact ticked past the cut left the list, and could not be unticked');
    add.press(add.all((n) => n.props.onClick && n.type === 'div' && add.textOf(n).includes('Sam Person 59'))[0]);
    assert.ok(add.text().includes('Sam Person 59'), 'unticked, it stays where it is');
    add.type(searchBox(add), 'zed@');
    assert.ok(add.text().includes('Ann Lee'), 'found by the email typed');
    add.type(searchBox(add), 'lee acme');
    assert.ok(add.text().includes('Ann Lee'), 'by a name and a company');
    const reps = over('RepPickerPopover', {}, { reps: many(60, (i, nn) => ({ id: `u${nn}`, name: `Rep ${nn}` })), anchor: { getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }, onPick: none, onClose: none, onClear: none });
    assert.ok(reps.text().includes('10 more — keep typing') && reps.text().includes('Unassign — return to pool'));
    assert.equal(count(reps, /Rep \d\d/g), 50);
    reps.type(searchBox(reps), '58 rep');
    assert.ok(reps.text().includes('Rep 58') && count(reps, /Rep \d\d/g) === 1);
});

test('TL7 near names: nearest first — the same letters, two edits, one that starts with the other — a merged-away name placed by that name', () => {
    const N = (name, id = name, more = {}) => ({ id, name, ...more });
    const list = [N('INEOS'), N('INEOS Acetyls Americas'), N('Old INEOS Acetyl Holdings'), N('INEOS Acetyls')];
    assert.deepEqual(nearNameAccounts('INEOS Acetyl', list).map((a) => a.name), ['INEOS Acetyls', 'INEOS', 'INEOS Acetyls Americas', 'Old INEOS Acetyl Holdings']);
    const merged = [N('INEOS Acetyls Americas'), N('Zenith', 'z'), N('INEOS Acetyl', 'old', { mergeArchived: true, mergedIntoId: 'z' })];
    assert.deepEqual(nearNameAccounts('INEOS Acetyl', merged).map((a) => a.id), ['z', 'INEOS Acetyls Americas']);
    // The closest length first, not A-Z.
    assert.deepEqual(nearNameAccounts('Acme', ['Acme Aggregates Holdings', 'Acme Boilers', 'Acme Chemicals', 'Acme Inc'].map((n) => N(n))).map((a) => a.name), ['Acme Inc', 'Acme Boilers', 'Acme Chemicals', 'Acme Aggregates Holdings']);
    // An account standing for the very name typed comes first, whatever its own name, and whichever merged name is met first.
    const texas = [1, 2, 3].map((i) => N(`Dow Texas ${i}`)), gone = (name, into) => N(name, name, { mergeArchived: true, mergedIntoId: into });
    const own = nearNameAccounts('Dow Texas', [...texas, N('Dow', 'dow'), gone('Dow Texas', 'dow')]);
    assert.deepEqual([own[0].id, own[0].mergedName], ['dow', undefined], 'REGRESSION: placed by its weaker name, it fell past the three shown');
    for (const list of [[gone('Dow', 'z'), gone('Dow Texas', 'z')], [gone('Dow Texas', 'z'), gone('Dow', 'z')]])
        assert.deepEqual(nearNameAccounts('Dow Texas', [...texas, N('Zenith', 'z'), ...list]).map((a) => a.mergedName ?? a.name), ['Dow Texas', 'Dow Texas 1', 'Dow Texas 2', 'Dow Texas 3']);
});

const rail = (kind, near) => {
    const st = { id: 'new', mode: 'new', stack: [], sent: [] };
    const set = (k) => (v) => { st[k] = typeof v === 'function' ? v(st[k]) : v; };
    const own1 = kind === 'account' ? ['accountRailId', 'setAccountRailId', 'accountRailMode', 'setAccountRailMode'] : ['contactRailId', 'setContactRailId', 'contactRailMode', 'setContactRailMode'];
    const other = kind === 'account' ? ['contactRailId', 'setContactRailId', 'contactRailMode', 'setContactRailMode'] : ['accountRailId', 'setAccountRailId', 'accountRailMode', 'setAccountRailMode'];
    st.screen = over(kind === 'account' ? 'AccountRail' : 'ContactRail', () => ({
        accounts: kind === 'account' ? near : [], contacts: kind === 'contact' ? near : [], [own1[0]]: st.id, [own1[1]]: set('id'), [own1[2]]: st.mode, [own1[3]]: set('mode'), [other[0]]: null, [other[1]]: none, [other[2]]: 'view', [other[3]]: none,
        railStack: st.stack, setRailStack: set('stack'), setContacts: none, setAccounts: none, loadAccounts: none, addAudit: none, setOpportunities: none, newContactSeed: null, setNewContactSeed: none, setMadeContact: none,
        showActivityModal: false, setShowActivityModal: none, setActivityInitialContext: none, setViewingActivity: none, setEditingActivity: none, setTaskRailId: none, setTaskRailMode: none, setEditingTask: none, handleAddActivity: none, openMeetingPrep: none,
        handleSaveAccount: async (d) => { st.sent.push(d); }, handleSaveContact: async (d) => { st.sent.push(d); }, getSubAccounts: () => [],
        accountModalError: null, setAccountModalError: none, accountModalSaving: false, contactModalError: null, setContactModalError: none, contactModalSaving: false }));
    return st;
};
const pressCreate = async (st) => { st.screen.press(st.screen.all((n) => n.type === 'button' && /^Create /.test(st.screen.textOf(n)))[0]); await settled(st.screen.turns(5)); };

test('TL8 a new account\'s near names: three, the rest counted, each opened by its own button — never the first for all', async () => {
    const near = ['Acme Corp', 'Acme Corpo', 'Acme Corporal', 'Acme Corporate Park'].map((name, i) => ({ id: `n${i}`, orgId: 'org_a', name, accountTier: 'account', parentAccountId: null }));
    const st = rail('account', near);
    st.screen.type(st.screen.field('Account Name *'), 'Acme Corpor');
    await pressCreate(st);
    assert.deepEqual(st.sent, []);
    const opens = () => st.screen.all((n) => n.type === 'button' && /^Open existing: /.test(n.props['aria-label'] || ''));
    assert.deepEqual([opens().length, st.screen.text().includes('1 more like it, not shown')], [3, true], st.screen.text());
    const third = opens()[2].props['aria-label'].slice('Open existing: '.length);
    st.screen.press(opens()[2]);
    assert.deepEqual([st.id, st.mode], [near.find((a) => a.name === third).id, 'view'], 'REGRESSION: every Open existing opened the first');
    assert.deepEqual(st.stack, [{ type: 'account', id: 'new', mode: 'new' }], 'Back returns to the new account');
    const few = rail('account', near.slice(0, 3));
    few.screen.type(few.screen.field('Account Name *'), 'Acme Corpor');
    await pressCreate(few);
    assert.ok(!few.screen.text().includes('not shown'), 'three: none held back');
});

test('TL9 a new contact\'s possible duplicates: why each is one, its own button, the rest counted', async () => {
    const real = globalThis.fetch;
    const dup = (i) => ({ id: `k${i}`, name: `Dan Ng ${i}`, firstName: 'Dan', lastName: `Ng ${i}`, company: 'Acme', email: `d${i}@itest.invalid`, reasons: [i === 1 ? 'same phone' : 'near-identical name'] });
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ duplicates: [dup(0)], related: [dup(1), dup(2), dup(3)] }), headers: new Map() });
    try {
        const st = rail('contact', []);
        st.screen.type(st.screen.field('First Name *'), 'Dan'); st.screen.type(st.screen.field('Last Name *'), 'Ng');
        await pressCreate(st);
        assert.ok(st.screen.text().includes('d1@itest.invalid · same phone') && st.screen.text().includes('1 more, not shown'), st.screen.text());
        st.screen.press(st.screen.labelled('Open existing: Dan Ng 1'));
        assert.deepEqual([st.id, st.mode, st.stack, st.sent], ['k1', 'view', [{ type: 'contact', id: 'new', mode: 'new' }], []]);
        st.id = 'new'; st.mode = 'new'; st.stack = []; st.screen.settle();
        assert.equal(st.screen.field('First Name *').props.value, 'Dan', 'Back finds what was typed');
    } finally { globalThis.fetch = real; }
});

test('TL10 the contact check answers rows of one score in one order, however they are read', () => {
    const src = read('netlify/functions/duplicates.mjs');
    const best = new Function(`${own('netlify/functions/duplicates.mjs', 'const bestFirst = ', ';\n')} return bestFirst;`)();
    const rows = [{ id: 'b', name: 'Dan', score: 50 }, { id: 'a', name: 'Dan', score: 50 }, { id: 'c', name: 'Abe', score: 50 }, { id: 'd', name: 'Zed', score: 90 }];
    for (const list of [rows, [...rows].reverse()]) assert.deepEqual([...list].sort(best).map((r) => r.id), ['d', 'c', 'a', 'b']);
    assert.equal(src.split('.sort(bestFirst);').length - 1, 2);
});

test('TL11 a coaching note\'s reps: the one it opened for is drawn past the cut, unticked too, and a search narrows them', () => {
    const s = over('CoachingNote', {}, { reps: many(60, (i, nn) => ({ id: `u${nn}`, name: `Rep ${nn}`, team: 'West' })), teams: [], initialRecipientIds: ['u55'], onSave: none, onClose: none });
    assert.ok(count(s, /Rep \d\d/g) === 51 && s.text().includes('Rep 55') && s.text().includes('9 more — keep typing'), s.text().slice(-300));
    s.all((n) => n.type === 'input' && n.props.type === 'checkbox').at(-1).props.onChange({ target: { checked: false } }); s.settle();
    assert.ok(s.text().includes('Rep 55'), 'unticked, it stays where it is');
    s.type(s.all((n) => n.type === 'input' && n.props.type !== 'checkbox' && n.props.type !== 'radio')[0], '58 rep');
    assert.ok(s.text().includes('Rep 58') && !s.text().includes('Rep 01'));
});

test('TL13 a tick list opened again starts from its own ticks, never the last opening\'s', () => {
    const accounts = many(60, (i, nn) => ({ id: `a${nn}`, orgId: 'org_a', name: `Plant ${nn}` }));
    const at = { open: true, links: [{ type: 'account', recordId: 'a40', name: 'Plant 40' }] };
    const again = (s) => { at.open = false; s.settle(); at.open = true; at.links = []; s.settle(); };
    const link = over('LinkPicker', () => ({ accounts, showDocLinkPicker: at.open, setShowDocLinkPicker: none, setDocLinkPickerContext: none, linkDocument: none, unlinkDocument: none, docLinkPickerContext: { mode: 'select', currentLinks: at.links, onApply: none } }));
    assert.ok(link.text().includes('Plant 40'));
    again(link);
    assert.ok(link.text().includes('Plant 07') && !link.text().includes('Plant 40'));
    const docs = over('DocPicker', { documents: many(60, (i, nn) => ({ id: `doc${nn}`, name: `Report ${nn}.pdf` })) }, () => ({ open: at.open, excludeIds: [], onConfirm: none, onClose: none }));
    docs.type(searchBox(docs), '59');
    docs.press(docs.all((n) => n.type === 'div' && n.props.onClick && docs.textOf(n).includes('Report 59'))[0]);
    again(docs);
    assert.ok(docs.text().includes('Report 07') && !docs.text().includes('Report 59'));
});

test('TL12 the other searches ask it by what is typed: sub-accounts, the audit log\'s people, sites, products and companies', () => {
    const { Drawer, Actors } = bundleOf(`import React, { useState, useRef } from 'react';
        import { matchSearch, rankMatches } from './src/utils/searchMatch.js';
        import { T } from './src/tokens.js';
        const useLocalLayer = () => {}, Icon = () => null, DropdownPanel = ({ children }) => <div>{children}</div>, DropdownOption = ({ label }) => <div>{label}</div>;
        ${own('src/Tabs/AccountsTab.jsx', 'function SubAccountDrawer(', '\n}\n')}
        ${own('src/Tabs/settings/audit/AuditDetail.jsx', 'const AuditActorDropdown = (', '\n};\n')}
        export { SubAccountDrawer as Drawer, AuditActorDropdown as Actors };`);
    page();
    const drawer = mount(() => createElement(Drawer, { parentAccount: { name: 'Acme' }, subAccounts: many(60, (i, nn) => ({ id: nn, name: `Plant ${nn}` })), contactCounts: new Map(), onClose: none, onView: none }));
    assert.equal(count(drawer, /Plant \d\d/g), 60, 'the drawer is the list of them: every one');
    drawer.type(searchBox(drawer), '58 plant');
    assert.equal(count(drawer, /Plant \d\d/g), 1);
    const actors = mount(() => createElement(Actors, { value: 'All actors', onChange: none, events: many(60, (i, nn) => ({ actor: `Actor ${nn}` })) }));
    assert.ok(count(actors, /Actor \d\d/g) === 49 && actors.text().includes('11 more — keep typing'));
    actors.type(searchBox(actors), '58 actor');
    assert.equal(count(actors, /Actor \d\d/g), 1);
    for (const [file, ...lines] of [
        ['src/components/modals/OpportunityModal.jsx', 'matchSearch(available, siteSearch, { text: s => s.name })'],
        ['src/Tabs/QuotesTab.jsx', 'rankMatches(active, catalogSearch, p => p.name, p => [p.category, p.sku])', '[products, catalogSearch]'],
        ['src/Tabs/ContactsTab.jsx', 'rankMatches(companyList, coSearch, c => c.name), [companyList, coSearch]'],
    ]) for (const l of lines) assert.equal(read(file).split(l).length, 2, `${file}: ${l}`);
});
