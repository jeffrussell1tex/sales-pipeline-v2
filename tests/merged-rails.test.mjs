// tests/merged-rails.test.mjs
//
// State §0.382, guide §18b196 — the merged-away rails and lookups (the batch plan's step 45 part 2; Jeff, 18 Oct, D10:
// "Approve; fix the list" — "Merged into X", linking the survivor; 20 Dec: "Keep fixing items that you can").
//
// A merged-away account or contact stays in the app's whole lists (links name its survivor through it), and the rails drew one
// as live: its own name, its Edit and Save (a save landed on a row no list shows), the survivor's counts and deals under the
// merged-away name, a contact's Log buttons and + Add Task prefilled with the merged-away contact. Four ways opened one: the
// account rail's "Open existing" (its near-name check read the whole list, a merged-away name offered with Create anyway), the
// contact's Company chip where the survivor is out of the list, Back to a parent merged away, and a rail open when its record
// was merged and the list read again. The lead window's duplicate line named the first contact of an address, merged away too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { sentBody } from '../src/utils/leaveOut.js';
import { mergedRecordOf, mergedSaveWords, parentStackOf, nearNameAccounts, contactOfEmail } from '../src/utils/pickLink.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, a); const j = s.indexOf(b, i + a.length); assert.ok(j >= 0, b); return s.slice(i, j); };

const ANN = { id: 'usr_ann', name: 'Ann Rep', userType: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_ann' };
const READ = Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'settings', 'profile'].map((n) => [n, { read: true, error: false }]));
// Acme merged into Acme Corp; Acme Corp's open deal and contact.
const ACME = Object.freeze({ id: 'a1', orgId: 'org_a', name: 'Acme', accountTier: 'account', parentAccountId: null, ownerId: 'usr_ann', accountOwner: 'Ann Rep', mergeArchived: true, mergedIntoId: 'a9' });
const CORP = Object.freeze({ id: 'a9', orgId: 'org_a', name: 'Acme Corp', accountTier: 'account', parentAccountId: null, ownerId: 'usr_ann', accountOwner: 'Ann Rep', phone: '1' });
const DEAL = Object.freeze({ id: 'o1', orgId: 'org_a', opportunityName: 'Corp renewal', accountId: 'a9', account: 'Acme Corp', stage: 'Qualification', ownerId: 'usr_ann' });
const CARA = Object.freeze({ id: 'c1', orgId: 'org_a', firstName: 'Cara', lastName: 'Lee', company: 'Acme Corp', accountId: 'a9', email: 'cara@itest.invalid', phone: '1',
    managers: [], directReports: [], ownerId: 'usr_ann', assignedRep: 'Ann Rep', mergeArchived: true, mergedIntoId: 'c9' });
const CARA2 = Object.freeze({ id: 'c9', orgId: 'org_a', firstName: 'Cara', lastName: 'Lee-Ross', company: 'Acme Corp', accountId: 'a9', email: 'cara.ross@itest.invalid', phone: '2',
    managers: [], directReports: [], ownerId: 'usr_ann', assignedRep: 'Ann Rep' });

let builtA, builtC;
const accountApp = () => (builtA ??= bundleOf(`export { default as AccountRail } from './src/components/rails/AccountRail.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';`));
const contactApp = () => (builtC ??= bundleOf(`export { default as ContactRail } from './src/components/rails/ContactRail.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';`));

const accountRail = ({ id = 'a1', mode = 'view', accounts = [ACME, CORP], contacts = [CARA2], opportunities = [DEAL], answer = null } = {}) => {
    page();
    const { AccountRail, AppProvider, setRequestOrg } = accountApp(), none = () => {};
    setRequestOrg('org_a');
    const st = { id, mode, stack: [], accounts, sent: [] };
    const set = (k) => (v) => { st[k] = typeof v === 'function' ? v(st[k]) : v; };
    const screen = mount(() => createElement(AppProvider, { value: {
        accounts: st.accounts, contacts, setContacts: none, settings: { users: [ANN] }, opportunities, setOpportunities: none, activities: [], tasks: [],
        accountRailId: st.id, setAccountRailId: set('id'), accountRailMode: st.mode, setAccountRailMode: set('mode'),
        contactRailId: null, setContactRailId: none, contactRailMode: 'view', setContactRailMode: none,
        railStack: st.stack, setRailStack: set('stack'),
        showActivityModal: false, setShowActivityModal: none, setActivityInitialContext: none, setViewingActivity: none,
        handleSaveAccount: async (data, { setShowAccountModal }) => { st.sent.push(sentBody(data)); if (answer) return answer; setShowAccountModal(false); return undefined; },
        accountModalError: null, setAccountModalError: none, accountModalSaving: false,
        setTaskRailId: none, setTaskRailMode: none, setEditingTask: none, handleAddActivity: none,
        escapeBlocked: () => false, openMeetingPrep: none,
        getSubAccounts: (pid) => st.accounts.filter((a) => a.parentAccountId === pid && !a.mergeArchived),
        myIdHere: 'usr_ann', activeOrgId: 'org_a', canSeeAll: true, loads: READ, userRole: 'Admin',
        setAccounts: none, loadAccounts: none, addAudit: none,
    } }, createElement(AccountRail)));
    return Object.assign(st, { screen });
};
const contactRail = ({ id = 'c1', mode = 'view', contacts = [CARA, CARA2] } = {}) => {
    page();
    const { ContactRail, AppProvider, setRequestOrg } = contactApp(), none = () => {};
    setRequestOrg('org_a');
    const st = { id, mode, contacts, sent: [], stack: [], logs: [], tasks: [] };
    const set = (k) => (v) => { st[k] = typeof v === 'function' ? v(st[k]) : v; };
    const screen = mount(() => createElement(AppProvider, { value: {
        contacts: st.contacts, accounts: [ACME, CORP], setAccounts: none, loadAccounts: none, addAudit: none, settings: { users: [ANN] }, opportunities: [DEAL], activities: [],
        contactRailId: st.id, setContactRailId: set('id'), contactRailMode: st.mode, setContactRailMode: set('mode'),
        newContactSeed: null, setNewContactSeed: none, setMadeContact: none,
        accountRailId: null, setAccountRailId: none, accountRailMode: 'view', setAccountRailMode: none,
        railStack: st.stack, setRailStack: set('stack'),
        showActivityModal: false, setShowActivityModal: none, setActivityInitialContext: (c) => st.logs.push(c), setViewingActivity: none, setEditingActivity: none,
        handleSaveContact: async (data, { setShowContactModal }) => { st.sent.push(sentBody(data)); setShowContactModal(false); return undefined; },
        myProfile: ANN, myIdHere: 'usr_ann', activeOrgId: 'org_a', canSeeAll: true,
        contactModalError: null, setContactModalError: none, contactModalSaving: false,
        setTaskRailId: none, setTaskRailMode: none, setEditingTask: (t) => st.tasks.push(t),
        escapeBlocked: () => false, openMeetingPrep: none, loads: READ, userRole: 'Admin',
    } }, createElement(ContactRail)));
    return Object.assign(st, { screen });
};
const buttons = (st, name) => st.screen.all((n) => n.type === 'button' && st.screen.textOf(n) === name);
const buttonsStarting = (st, words) => st.screen.all((n) => n.type === 'button' && st.screen.textOf(n).startsWith(words));

test('MR1 the rules: a merged-away record says what it was merged into, by name while the list holds it live; Back, near names and an address follow it there', () => {
    // The words, and the survivor they lead to: a chain followed; a survivor out of the list, a loop, no mark — "another".
    assert.deepEqual(mergedRecordOf(ACME, [ACME, CORP]), { survivor: CORP, words: '“Acme” was merged into “Acme Corp”.' });
    const MID = { id: 'a5', name: 'Acme Inc', mergeArchived: true, mergedIntoId: 'a9' };
    assert.equal(mergedRecordOf({ ...ACME, mergedIntoId: 'a5' }, [ACME, MID, CORP]).survivor, CORP, 'a later merge followed');
    assert.deepEqual(mergedRecordOf(ACME, [ACME]), { survivor: null, words: '“Acme” was merged into another account.' }, "a survivor the member can't open is not named");
    assert.equal(mergedRecordOf({ ...ACME, mergedIntoId: null }, [ACME, CORP]).survivor, null);
    assert.equal(mergedRecordOf(CORP, [ACME, CORP]), null, 'a live record: none');
    assert.equal(mergedRecordOf(null, [ACME, CORP]), null);
    const name = (c) => [c?.firstName, c?.lastName].filter(Boolean).join(' ');
    assert.deepEqual(mergedRecordOf(CARA, [CARA, CARA2], { noun: 'contact', labelOf: name }), { survivor: CARA2, words: '“Cara Lee” was merged into “Cara Lee-Ross”.' });
    assert.equal(mergedRecordOf(CARA, [CARA], { noun: 'contact', labelOf: name }).words, '“Cara Lee” was merged into another contact.');
    assert.equal(mergedSaveWords(mergedRecordOf(ACME, [ACME, CORP])), 'Not saved — “Acme” was merged into “Acme Corp”. Copy anything you typed before you close.');
    // Back's parent: the list's, one merged away as its survivor; none the list lacks, none whose chain leaves it, never itself.
    const KID = { id: 'k', name: 'Acme Plant', parentAccountId: 'a1' };
    assert.deepEqual(parentStackOf(KID, [ACME, CORP, KID]), [{ type: 'account', id: 'a9', mode: 'view' }], 'REGRESSION: Back opened the merged-away parent as live');
    assert.deepEqual(parentStackOf(KID, [ACME, KID]), [], 'its survivor out of the list: nothing stacked');
    assert.deepEqual(parentStackOf({ ...KID, parentAccountId: 'a9' }, [CORP, KID]), [{ type: 'account', id: 'a9', mode: 'view' }]);
    assert.deepEqual(parentStackOf({ ...KID, parentAccountId: 'zz' }, [CORP, KID]), [], 'REGRESSION (§0.379): a parent the member cannot open');
    assert.deepEqual(parentStackOf({ id: 'a9', parentAccountId: 'a1' }, [ACME, CORP]), [], 'a parent merged into the account itself: no Back to itself');
    assert.deepEqual(parentStackOf({ ...KID, parentAccountId: null }, [CORP]), []);
    // Near names: live accounts only, a merged-away one as its survivor, each once, never the new account's own row.
    assert.deepEqual(nearNameAccounts('acme', [ACME, CORP]), [CORP], 'REGRESSION: "Open existing" opened the merged-away Acme');
    const ZEN = { id: 'm', name: 'Zenith Labs', mergeArchived: true, mergedIntoId: 'a9' };
    assert.deepEqual(nearNameAccounts('Zenith', [ZEN, CORP]), [{ ...CORP, mergedName: 'Zenith Labs' }], 'near only by a name merged into it: that name carried, so the warning says why');
    assert.deepEqual(nearNameAccounts('Acme', [ACME, CORP, { ...ZEN, name: 'Acme Ltd' }]), [CORP], 'near by its own name too: itself, said plainly');
    assert.deepEqual(nearNameAccounts('Acme', [{ ...ZEN, name: 'Acme Ltd' }, CORP]), [CORP], 'in either order');
    assert.deepEqual(nearNameAccounts('Acme', [ACME]), null, 'a survivor out of the list: nothing to offer');
    assert.deepEqual(nearNameAccounts('Acme Corp', [ACME, CORP], 'a9'), null, "the new account's own row, the list read since its create");
    assert.deepEqual(nearNameAccounts('Acme Crop', [CORP, { id: 'z', name: 'Zed' }]), [CORP], 'two edits apart past six letters');
    assert.equal(nearNameAccounts('Acme Cr', [{ id: 'z', name: 'Acne Dr' }]), null, 'not near: two edits, but six letters or fewer once read');
    assert.equal(nearNameAccounts('', [CORP]), null);
    assert.equal(nearNameAccounts('Qwerty', [CORP]), null);
    // An address: a live contact first; else the one contact merged-away ones of it were merged into; two, none.
    assert.equal(contactOfEmail('cara@itest.invalid', [CARA, CARA2]), CARA2, 'REGRESSION: the lead window named the merged-away contact');
    const LIVE = { id: 'c3', firstName: 'Cara', lastName: 'Lee', email: 'CARA@itest.invalid' };
    assert.equal(contactOfEmail('cara@itest.invalid', [CARA, CARA2, LIVE]), LIVE, 'a live one of the address first, in any case');
    const OTHER = { id: 'c4', firstName: 'Cara', email: 'cara@itest.invalid', mergeArchived: true, mergedIntoId: 'c8' };
    assert.equal(contactOfEmail('cara@itest.invalid', [CARA, CARA2, OTHER, { id: 'c8', firstName: 'C' }]), null, 'two survivors: neither guessed');
    assert.equal(contactOfEmail('cara@itest.invalid', [CARA]), null, 'its survivor out of the list');
    assert.equal(contactOfEmail('', [CARA2]), null);
});

test('MR2 a merged-away account\'s rail says so and opens the account it was merged into: no tabs, no counts, no Edit', async () => {
    const st = accountRail();
    const text = st.screen.text();
    assert.ok(text.includes('“Acme” was merged into “Acme Corp”.'), 'REGRESSION: drawn as a live account, its own name over the survivor\'s deals');
    for (const name of ['General', 'Details', 'People', 'Activity', 'Documents', 'Edit']) assert.equal(buttons(st, name).length, 0, name);
    for (const words of ['CONTACTS', 'OPEN PIPE', 'Account Info']) assert.ok(!text.includes(words), words);
    const open = buttonsStarting(st, 'Open “');
    assert.equal(open.length, 1);
    assert.equal(st.screen.textOf(open[0]), 'Open “Acme Corp”');
    st.screen.press(open[0]);
    assert.deepEqual([st.id, st.mode], ['a9', 'view']);
    st.screen.settle();
    assert.ok(!st.screen.text().includes('was merged into'), 'the survivor drawn as itself');
    assert.equal(buttons(st, 'Edit').length, 1);
    // Its survivor out of the member's list: the words alone, no button.
    const out = accountRail({ accounts: [ACME] });
    assert.ok(out.screen.text().includes('“Acme” was merged into another account.'));
    assert.equal(buttonsStarting(out, 'Open “').length, 0);
    // A live account's rail draws none of it.
    const live = accountRail({ id: 'a9' });
    assert.ok(!live.screen.text().includes('was merged into'));
});

test('MR3 an account merged away while its rail edits it is never saved: Save held, the words above the form, the typing kept', async () => {
    const st = accountRail({ id: 'a1', mode: 'edit', accounts: [{ ...ACME, mergeArchived: false, mergedIntoId: null }, CORP] });
    st.screen.type(st.screen.field('Phone'), '7');
    st.accounts = [ACME, CORP]; st.screen.settle();          // merged elsewhere, the list read again
    const text = st.screen.text();
    assert.ok(text.includes('Not saved — “Acme” was merged into “Acme Corp”. Copy anything you typed before you close.'));
    const btn = st.screen.button('Save Changes');
    assert.equal(btn.props.disabled, true);
    btn.props.onClick();                                    // the handler itself, as a key press reaching it would
    await settled(st.screen.turns(4));
    assert.deepEqual(st.sent, [], 'REGRESSION: the edit was written onto a row no list shows');
    assert.equal(st.mode, 'edit');
    assert.equal(st.screen.field('Phone').props.value, '7', 'the typing kept');
});

test('MR4 a new account\'s near names are live ones: a merged-away name offers the account it was merged into, and Open existing opens it', async () => {
    const st = accountRail({ id: 'new', mode: 'new', accounts: [ACME, CORP] });
    st.screen.type(st.screen.field('Account Name *'), 'Acme Co');
    st.screen.press(st.screen.button('Create Account'));
    await settled(st.screen.turns(4));
    assert.deepEqual(st.sent, []);
    const text = st.screen.text();
    assert.ok(text.includes('Similar account found'));
    assert.deepEqual(st.screen.all((n) => n.type === 'strong').map((n) => st.screen.textOf(n)), ['Acme Corp'], 'REGRESSION: the merged-away Acme offered beside it');
    st.screen.press(st.screen.button('Open existing'));
    assert.deepEqual([st.id, st.mode], ['a9', 'view'], 'REGRESSION: Open existing opened the merged-away rail');
    // Only a merged-away account of the name, its survivor out of the list: nothing near — the server's own name rule stands.
    const out = accountRail({ id: 'new', mode: 'new', accounts: [ACME] });
    out.screen.type(out.screen.field('Account Name *'), 'Acme');
    out.screen.press(out.screen.button('Create Account'));
    await settled(out.screen.turns(4));
    assert.ok(!out.screen.text().includes('Similar account'), 'a merged-away name offered with Create anyway');
    assert.equal(out.sent.length, 1);
    // A name only a merged-away account is near: its survivor offered, saying why.
    const zen = accountRail({ id: 'new', mode: 'new', accounts: [{ id: 'm', name: 'Zenith Labs', mergeArchived: true, mergedIntoId: 'a9' }, CORP] });
    zen.screen.type(zen.screen.field('Account Name *'), 'Zenith');
    zen.screen.press(zen.screen.button('Create Account'));
    await settled(zen.screen.turns(4));
    assert.ok(zen.screen.text().includes('Acme Corp — “Zenith Labs” was merged into it'), 'a survivor of another name offered with no word of why');
    // The new account's own row, a create answered with nothing proved and the list read since: never its own near name.
    const own = accountRail({ id: 'new', mode: 'new', accounts: [CORP], answer: { unproven: true } });
    own.screen.type(own.screen.field('Account Name *'), 'Zed Works');
    own.screen.press(own.screen.button('Create Account'));
    await settled(own.screen.turns(4));
    assert.equal(own.sent.length, 1);
    own.accounts = [CORP, { id: own.sent[0].id, orgId: 'org_a', name: 'Zed Works', accountTier: 'account', parentAccountId: null }];
    own.screen.settle();
    own.screen.press(own.screen.button('Create Account'));
    await settled(own.screen.turns(4));
    assert.ok(!own.screen.text().includes('Similar account'), 'REGRESSION: the new account offered as its own near name');
    assert.equal(own.sent.length, 2, 'sent again, as an answer that proved nothing allows');
});

test('MR5 a merged-away contact\'s rail says so and opens the contact it was merged into: no Log buttons, no + Add Task, no Edit', async () => {
    const st = contactRail();
    const text = st.screen.text();
    assert.ok(text.includes('“Cara Lee” was merged into “Cara Lee-Ross”.'));
    for (const name of ['✎ Log', '☎ Call', '+ Log Activity', '+ Add Task', 'Edit', 'Activity History']) assert.equal(buttons(st, name).length, 0, name);
    for (const words of ['Primary Info', 'Contact Methods', 'Role at Company']) assert.ok(!text.includes(words), words);
    assert.deepEqual([st.logs, st.tasks], [[], []], 'REGRESSION: a log or task prefilled with the merged-away contact');
    const open = buttonsStarting(st, 'Open “');
    assert.equal(open.length, 1);
    assert.equal(st.screen.textOf(open[0]), 'Open “Cara Lee-Ross”', 'REGRESSION (§0.382 review): the button drew an uncalled function — "Open “”"');
    st.screen.press(open[0]);
    assert.deepEqual([st.id, st.mode], ['c9', 'view']);
    st.screen.settle();
    assert.equal(buttons(st, 'Edit').length, 1, 'the survivor drawn as itself');
    // Its survivor out of the list: the words alone.
    const out = contactRail({ contacts: [CARA] });
    assert.ok(out.screen.text().includes('“Cara Lee” was merged into another contact.'));
    assert.equal(buttonsStarting(out, 'Open “').length, 0);
    // Merged while being edited: never sent.
    const ed = contactRail({ mode: 'edit', contacts: [{ ...CARA, mergeArchived: false, mergedIntoId: null }, CARA2] });
    ed.screen.type(ed.screen.field('Work Phone'), '5');
    ed.contacts = [CARA, CARA2]; ed.screen.settle();
    await settled(ed.screen.turns(2));
    assert.ok(ed.screen.text().includes('Not saved — “Cara Lee” was merged into “Cara Lee-Ross”.'));
    assert.equal(ed.screen.button('Save Changes').props.disabled, true);
    ed.screen.button('Save Changes').props.onClick();
    await settled(ed.screen.turns(4));
    assert.deepEqual(ed.sent, [], 'REGRESSION: the edit was written onto a row no list shows');
    assert.equal(ed.screen.field('Work Phone').props.value, '5');
});

test('MR6 App\'s opener stacks Back\'s parent by the rule; the lead window\'s duplicate line reads a live contact of the address first', () => {
    const app = read('src/App.jsx');
    assert.ok(app.includes("const openAccountRail = (a) => { if (a) { setRailStack(parentStackOf(a, accounts)); setAccountRailId(a.id);"));
    // The window's own finder, run as written: the contact a merged-away one of the address was merged into, never it.
    const src = read('src/components/modals/LeadModal.jsx');
    const body = between(src, 'function findDuplicate(form, leads, contacts) {', '\n}\n');
    const findDuplicate = new Function('contactOfEmail', `${body}\n}\nreturn findDuplicate;`)(contactOfEmail);
    const hit = findDuplicate({ email: 'Cara@itest.invalid', firstName: 'Zoe' }, [], [CARA, CARA2]);
    assert.deepEqual([hit.type, hit.record.id, hit.label], ['contact', 'c9', 'Cara Lee-Ross'], 'REGRESSION: the merged-away Cara Lee named');
    assert.equal(findDuplicate({ email: 'cara@itest.invalid' }, [], [CARA]), null, 'its survivor out of the list: no line');
});
