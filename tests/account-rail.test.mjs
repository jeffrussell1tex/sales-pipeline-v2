// tests/account-rail.test.mjs
//
// State §0.379, guide §18b193 — the account rail's stale save and the accounts it cannot show (the batch plan's step 44 part 2;
// Jeff, 15 Dec, Q9: "A" — "Send only what changed"; 20 Dec: "Keep fixing items that you can").
//
// An edit sent every field from the copy the rail opened on: a Phone change put back the name, the notes and the industry
// another member had saved since, and a name put back renamed every deal and contact of the account again; Save after Discard
// wiped an industry stored with no vertical. Escape, after a sub-account was opened, closed the whole rail where the × went
// back. An edit whose account left the list while open was sent as a create of its id — answered "already stored" and read as
// saved, nothing saved, or the account made again after a delete. A sub-account whose parent the member cannot open stacked
// that parent for Back, which drew an empty account.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { accountSeedOf, accountSaveOf, untouchedAccountFields, ACCOUNT_GONE_SAVE_WORDS, ACCOUNT_GONE_WORDS } from '../src/utils/accountForm.js';
import { leaveOut, sentBody, shownRow } from '../src/utils/leaveOut.js';
import { currentOwnerOf } from '../src/utils/storage.js';
import { refusalWords, heardRefusal, maybeSaid, landedBefore, failureWords } from '../src/utils/refusalWords.js';
import { HIDDEN_ACCOUNT } from '../src/utils/pickLink.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let built;
const app = () => (built ??= bundleOf(`export { default as AccountRail } from './src/components/rails/AccountRail.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';`));

const ANN = { id: 'usr_ann', name: 'Ann Rep', userType: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_ann' };
const ACME = Object.freeze({ id: 'a1', orgId: 'org_a', name: 'Acme', phone: '1', description: 'd', verticalMarket: 'Chem', industry: 'Oil', accountTier: 'account',
    ownerId: 'usr_ann', accountOwner: 'Ann Rep', assignedRep: 'Ann Rep', parentAccountId: null, customerTypes: [], doNotContact: false, accountSegment: '' });
const KID = Object.freeze({ id: 'a2', orgId: 'org_a', name: 'Acme Plant', accountTier: 'business_unit', parentAccountId: 'a1', ownerId: 'usr_ann', accountOwner: 'Ann Rep' });
const READ = Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'settings', 'profile'].map((n) => [n, { read: true, error: false }]));

// The rail over a small model of the app's state: its id, mode, stack and lists live, its saves recorded as sent.
const rail = ({ id = 'a1', mode = 'view', accounts = [ACME, KID], stack = [], answer = null } = {}) => {
    const pg = page();
    const { AccountRail, AppProvider, setRequestOrg } = app(), none = () => {};
    setRequestOrg('org_a');
    const st = { id, mode, stack, accounts, sent: [], answer };
    const set = (k) => (v) => { st[k] = typeof v === 'function' ? v(st[k]) : v; };
    const screen = mount(() => createElement(AppProvider, { value: {
        accounts: st.accounts, contacts: [], setContacts: none, settings: { users: [ANN] }, opportunities: [], setOpportunities: none, activities: [], tasks: [],
        accountRailId: st.id, setAccountRailId: set('id'), accountRailMode: st.mode, setAccountRailMode: set('mode'),
        contactRailId: null, setContactRailId: none, contactRailMode: 'view', setContactRailMode: none,
        railStack: st.stack, setRailStack: set('stack'),
        showActivityModal: false, setShowActivityModal: none, setActivityInitialContext: none, setViewingActivity: none,
        handleSaveAccount: async (data, { setShowAccountModal }) => { st.sent.push(sentBody(data)); if (st.answer === 'refused') return undefined; if (st.answer) return st.answer; setShowAccountModal(false); return undefined; },
        accountModalError: null, setAccountModalError: none, accountModalSaving: false,
        setTaskRailId: none, setTaskRailMode: none, setEditingTask: none, handleAddActivity: none,
        escapeBlocked: () => false, openMeetingPrep: none,
        getSubAccounts: (pid) => st.accounts.filter((a) => a.parentAccountId === pid),
        myIdHere: 'usr_ann', activeOrgId: 'org_a', canSeeAll: true, loads: READ, userRole: 'Admin',
        setAccounts: none, loadAccounts: none, addAudit: none,
    } }, createElement(AccountRail)));
    return Object.assign(st, { screen, pg });
};
const typeIn = (st, label, value) => st.screen.type(st.screen.field(label), value);
const save = async (st) => { st.screen.press(st.screen.button('Save Changes')); await settled(st.screen.turns(4)); };
// The tier rides with every edit: the server reads it only on a move (accounts.mjs keeps the stored tier otherwise), and the
// hook lays a move's own tier over it — never judged, or a move would lose its tier with it.
const T1 = { accountTier: 'account' };

test('AR1 an edit sends only what changed: a Phone change is the phone alone — never the name, the industry or the notes as the rail opened on them', async () => {
    const st = rail({ mode: 'edit' });
    typeIn(st, 'Phone', '2');
    await save(st);
    assert.deepEqual(st.sent, [{ id: 'a1', ...T1, phone: '2' }],
        'REGRESSION (§0.379): every field went from the copy the rail opened on — a colleague\'s save put back, the name cascaded, the industry overwritten by the vertical');
    // A rename sends the name; typed back to the stored name, nothing but the id.
    const named = rail({ mode: 'edit' });
    typeIn(named, 'Account Name *', 'Acme Corp');
    await save(named);
    assert.deepEqual(named.sent, [{ id: 'a1', ...T1, name: 'Acme Corp' }]);
    const back = rail({ mode: 'edit' });
    typeIn(back, 'Account Name *', 'Acme Corp');
    typeIn(back, 'Account Name *', 'Acme');
    await save(back);
    assert.deepEqual(back.sent, [{ id: 'a1', ...T1 }]);
    // A new account sends the whole form, its id given once.
    const made = rail({ id: 'new', mode: 'new', accounts: [] });
    typeIn(made, 'Account Name *', 'Zed Co');
    made.screen.press(made.screen.button('Create Account'));
    await settled(made.screen.turns(4));
    assert.equal(made.sent.length, 1);
    assert.match(made.sent[0].id, /^id_/);
    assert.deepEqual([made.sent[0].name, 'verticalMarket' in made.sent[0], 'phone' in made.sent[0]], ['Zed Co', true, true]);
});

test('AR1c an answer that proved nothing: what was sent goes again, even typed back', async () => {
    const st = rail({ mode: 'edit', answer: { unproven: true } });
    typeIn(st, 'Phone', '2');
    await save(st);
    typeIn(st, 'Phone', '1');
    await save(st);
    assert.deepEqual(st.sent, [{ id: 'a1', ...T1, phone: '2' }, { id: 'a1', ...T1, phone: '1' }],
        'REGRESSION (§0.379): a phone that may have landed was typed back, and the second Save left it out — the stored one stood at 2');
    // Landed at last, the rail back in view: the next edit starts afresh — the phone sent before is not sent again.
    st.answer = null;
    await save(st);
    assert.equal(st.mode, 'view');
    st.mode = 'edit'; st.screen.settle();
    typeIn(st, 'Account Name *', 'Acme Corp');
    await save(st);
    assert.deepEqual(st.sent.at(-1), { id: 'a1', ...T1, name: 'Acme Corp' }, 'the fields sent again belong to one edit');
    // A refusal in the server's words proved nothing landed: a field typed back is left out again.
    const said = rail({ mode: 'edit', answer: 'refused' });   // the hook's refusal in words: undefined, the rail kept, nothing proved sent
    typeIn(said, 'Phone', '2');
    await save(said);
    typeIn(said, 'Phone', '1');
    await save(said);
    assert.deepEqual(said.sent, [{ id: 'a1', ...T1, phone: '2' }, { id: 'a1', ...T1 }]);
});

// Discard puts the rail back in view, and Edit seeds afresh: Discard's own seed (which read the vertical alone until §0.379)
// never reached a save — the pass is the whole path, and the rule's values below.
test('AR1d Discard, then Edit and Save, on an account with an industry and no vertical sends neither — one seed', async () => {
    const OILY = { ...ACME, verticalMarket: '', industry: 'Oil' };
    const st = rail({ mode: 'edit', accounts: [OILY, KID] });
    assert.equal(st.screen.field('Industry').props.value, 'Oil', 'the Vertical box opens on the industry where no vertical is');
    typeIn(st, 'Phone', '9');
    st.screen.press(st.screen.button('Discard'));
    assert.equal(st.mode, 'view');
    st.mode = 'edit'; st.screen.settle();
    assert.equal(st.screen.field('Industry').props.value, 'Oil', 'and again after Discard');
    typeIn(st, 'Phone', '3');
    await save(st);
    assert.deepEqual(st.sent, [{ id: 'a1', ...T1, phone: '3' }], 'the industry stood: never sent from the Vertical box untouched');
    // The rule, as a value: one seed for both, the industry read where no vertical is.
    assert.deepEqual(accountSeedOf(OILY, {}).verticalSearch, 'Oil');
    assert.deepEqual(untouchedAccountFields(accountSaveOf(OILY, accountSeedOf(OILY)), accountSaveOf({ ...OILY, phone: '3' }, accountSeedOf(OILY))).includes('phone'), false);
    // Never judged: the id, the parent, the tier and the owner keys.
    const left = untouchedAccountFields(accountSaveOf(OILY, accountSeedOf(OILY)), accountSaveOf(OILY, accountSeedOf(OILY)));
    for (const k of ['id', 'parentAccountId', 'accountTier', 'ownerId', 'accountOwner', 'fromOwnerId']) assert.ok(!left.includes(k), k);
    assert.ok(left.includes('name') && left.includes('industry') && left.includes('customerTypes'));
    // A list is read by its values, never by which copy holds it.
    assert.deepEqual(untouchedAccountFields({ customerTypes: ['End user'] }, { customerTypes: ['End user'] }), ['customerTypes']);
    assert.deepEqual(untouchedAccountFields({ customerTypes: ['End user'] }, { customerTypes: ['Reseller'] }), []);
    assert.deepEqual(untouchedAccountFields({ customerTypes: ['End user'] }, { customerTypes: ['End user', 'Reseller'] }), []);
});

test('AR1f after an answer that proved nothing, the parent goes again — picked back to the one the rail opened on, it is sent', async () => {
    const P = { id: 'p1', orgId: 'org_a', name: 'Parent One', accountTier: 'account', parentAccountId: null };
    const Q = { id: 'q1', orgId: 'org_a', name: 'Parent Two', accountTier: 'account', parentAccountId: null };
    const X = { ...ACME, id: 'x1', name: 'Xylo', parentAccountId: 'p1', accountTier: 'business_unit' };
    const st = rail({ id: 'x1', mode: 'edit', accounts: [P, Q, X], answer: { unproven: true } });
    const parentBox = () => st.screen.all((n) => n.children.some((c) => c.type === 'label' && st.screen.textOf(c) === 'Parent Account'))[0];
    const chipX = () => { const x = st.screen.all((n) => n.type === 'button' && st.screen.textOf(n) === '×', [parentBox()]); assert.equal(x.length, 1, 'the parent chip\'s ×'); return x[0]; };
    const pick = (name) => {
        st.screen.type(st.screen.field('Parent Account'), name);
        const rows = st.screen.all((n) => n.type === 'div' && typeof n.props.onClick === 'function' && st.screen.textOf(n).startsWith(name), [parentBox()]);
        assert.equal(rows.length, 1, name);
        st.screen.press(rows[0]);
    };
    st.screen.press(chipX());
    pick('Parent Two');
    await save(st);
    assert.equal(st.sent[0].parentAccountId, 'q1');
    st.screen.press(chipX());
    pick('Parent One');
    await save(st);
    assert.equal(st.sent[1].parentAccountId, 'p1', 'REGRESSION (§0.379\'s review): picked back to the parent it opened on, the second Save sent none — the move that may have landed stood');
});

test('AR1g the name is asked only when the save sends it: a rename by another member since never blocks a Phone change', async () => {
    const st = rail({ mode: 'edit' });
    // Another member renamed Acme to Acme Holdings, and an account named Acme has been made since; the list was read again.
    st.accounts = [{ ...ACME, name: 'Acme Holdings' }, KID, { id: 'a9', orgId: 'org_a', name: 'Acme', accountTier: 'account' }];
    st.screen.settle();
    typeIn(st, 'Phone', '2');
    await save(st);
    assert.deepEqual(st.sent, [{ id: 'a1', ...T1, phone: '2' }], 'REGRESSION (§0.379\'s review): the name the rail opened on read as a rename back, and the Phone change was refused');
    // A name typed is still asked.
    const typed = rail({ mode: 'edit', accounts: [ACME, KID, { id: 'a9', orgId: 'org_a', name: 'Beta', accountTier: 'account' }] });
    typeIn(typed, 'Account Name *', 'beta');
    await save(typed);
    assert.deepEqual(typed.sent, []);
    assert.ok(typed.screen.text().includes('An account named “Beta” already exists'));
});

// The hook, cut from useAccounts and run as written: an edit's copy shown is the list's row with what was sent laid over it.
const ACC = read('src/hooks/useAccounts.js');
const between = (s, a, b) => { const i = s.indexOf(a); return s.slice(i, s.indexOf(b, i + a.length)); };
const hookOf = () => new Function('accounts', 'setAccounts', 'setAccountModalError', 'setAccountModalSaving', 'requestOrg', 'stillOrg', 'dbFetch', 'sentBody', 'shownRow', 'currentOwnerOf',
    'refusalWords', 'heardRefusal', 'maybeSaid', 'landedBefore', 'failureWords', 'loadAccounts', 'addAudit', 'console', 'branchTiers', 'parentRefusal', 'tierUnder', 'byIdOf', 'withTiers', 'NAME_TAKEN',
    between(ACC, '    const handleSaveAccount = async (', '\n    };\n') + '\n    };\nreturn handleSaveAccount;');
const press = async (data, answer) => {
    let list = [ACME];
    const none = () => {}, quiet = { error: none, warn: none, log: none };
    const h = hookOf()([ACME], (f) => { list = typeof f === 'function' ? f(list) : f; }, none, none, () => 'org_a', () => true, answer, sentBody, shownRow, currentOwnerOf,
        refusalWords, heardRefusal, maybeSaid, landedBefore, failureWords, none, none, quiet, () => ({}), none, none, () => new Map(), (l) => l, 'nameTaken');
    const answered = await h(data, { editingAccount: ACME, editingSubAccount: null, parentAccountForSub: null, setShowAccountModal: none, setOpportunities: none, setContacts: none });
    return { list, answered };
};
const answerOf = (status, body) => async () => ({ ok: status < 300, status, json: async () => body });

test('AR1e the hook: an unreadable landed edit shows the row with what was sent over it; a 5xx or a throw is unproven, a refusal in words is not', async () => {
    const stale = { ...ACME, description: 'old copy', phone: '2' };
    const r = await press(leaveOut(stale, ['description']), async () => ({ ok: true, status: 200, json: async () => { throw new Error('unreadable'); } }));
    assert.deepEqual([r.list[0].phone, r.list[0].description, '__leftOut' in r.list[0]], ['2', 'd', false],
        'REGRESSION (§0.379): the rail\'s whole copy was shown — a field it left out shown as it opened, not as stored');
    assert.deepEqual((await press(stale, answerOf(502, null))).answered, { unproven: true });
    assert.deepEqual((await press(stale, async () => { throw new TypeError('Failed to fetch'); })).answered, { unproven: true });
    assert.equal((await press(stale, answerOf(400, { error: 'Bad phone.' }))).answered, undefined, 'a refusal in the server\'s words wrote nothing');
});

test('AR2 Escape after a sub-account was opened goes back to the account it was opened from, as the × does; a second closes the rail', () => {
    const st = rail();
    const row = st.screen.one((n) => typeof n.props.onClick === 'function' && st.screen.textOf(n).includes('Acme Plant') && n.type !== 'button' || (n.type === 'button' && st.screen.textOf(n).includes('Acme Plant')), 'Acme Plant row');
    st.screen.press(row);
    assert.deepEqual([st.id, st.stack.map((s) => s.id)], ['a2', ['a1']]);
    st.pg.fire('keydown', { key: 'Escape', defaultPrevented: false, preventDefault() {} });
    st.screen.settle();
    assert.deepEqual([st.id, st.stack], ['a1', []], 'REGRESSION (§0.379): the listener kept the stack it was made with — Escape closed the whole rail');
    st.pg.fire('keydown', { key: 'Escape', defaultPrevented: false, preventDefault() {} });
    st.screen.settle();
    assert.equal(st.id, null);
});

test('AR3 an edit whose account left the list is never sent: Save held, the words above the form, the typed form kept', async () => {
    const st = rail({ mode: 'edit' });
    typeIn(st, 'Phone', '2');
    st.accounts = [KID]; st.screen.settle();
    const btn = st.screen.button('Save Changes');
    assert.equal(btn.props.disabled, true);
    assert.ok(st.screen.text().includes(ACCOUNT_GONE_SAVE_WORDS));
    assert.equal(st.screen.all((n) => n.type === 'button' && st.screen.textOf(n) === 'Details').length, 1, 'the form and its tabs stand, to copy from');
    btn.props.onClick();                                   // the handler itself, as a key press reaching it would
    await settled(st.screen.turns(4));
    assert.deepEqual(st.sent, [], 'REGRESSION (§0.379): a create of the old id, answered "already stored" and read as saved — or the account made again');
    assert.equal(st.mode, 'edit');
    assert.equal(st.screen.field('Phone').props.value, '2', 'the typed form kept');
    // The rule's other half: a rail on an id the list lacks keeps that id, never a fresh one.
    const rail_ = read('src/components/rails/AccountRail.jsx');
    assert.ok(rail_.includes("setFormData(accountRailId === 'new' ? { ...seed.form, id: 'id_' + crypto.randomUUID() } : seed.form);"));
});

test('AR4 a rail on an account the list does not hold says so: its own header, one line, no tabs and no Edit; Back still goes back', () => {
    const st = rail({ id: 'a_hidden', stack: [{ type: 'account', id: 'a1', mode: 'view' }] });
    const text = st.screen.text();
    assert.ok(text.includes(HIDDEN_ACCOUNT) && text.includes(ACCOUNT_GONE_WORDS), 'REGRESSION (§0.379): an empty account drawn — "—", every tab and blank rows');
    assert.equal(st.screen.all((n) => st.screen.textOf(n) === '—').length, 0, 'no "—" for a name');
    assert.equal(st.screen.all((n) => st.screen.textOf(n) === '?').length, 0, 'no monogram for a name it does not have');
    assert.ok(!text.includes('Account Info'), 'no form or rows drawn for it');
    for (const name of ['General', 'Details', 'People', 'Activity', 'Edit']) assert.equal(st.screen.all((n) => n.type === 'button' && st.screen.textOf(n) === name).length, 0, name);
    st.screen.press(st.screen.button('← Back'));
    assert.deepEqual([st.id, st.stack], ['a1', []]);
    // App's opener stacks a parent only when the list holds it (App is not mounted: its one line, and the rule run).
    const appSrc = read('src/App.jsx');
    const line = "setRailStack(a.parentAccountId && accounts.find(p => p.id === a.parentAccountId) ? [{ type: 'account', id: a.parentAccountId, mode: 'view' }] : []);";
    assert.ok(appSrc.includes(line));
    const stackOf = (accounts, a) => { let s; new Function('setRailStack', 'accounts', 'a', line)((v) => { s = v; }, accounts, a); return s; };
    assert.deepEqual(stackOf([], { parentAccountId: 'p' }), [], 'REGRESSION (§0.379): a parent the member cannot open stacked for Back');
    assert.deepEqual(stackOf([{ id: 'p' }], { parentAccountId: 'p' }), [{ type: 'account', id: 'p', mode: 'view' }]);
    assert.deepEqual(stackOf([{ id: 'p' }], { parentAccountId: null }), []);
});
