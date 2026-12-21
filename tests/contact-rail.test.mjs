// tests/contact-rail.test.mjs
//
// State §0.381, guide §18b195 — the contact rail's stale save and the contacts it cannot show (the batch plan's step 45, its
// stale-contact-rail item; Jeff, 15 Dec, Q9: "A" — "Send only what changed"; 20 Dec: "Keep fixing items that you can").
//
// An edit sent every field but an untouched Company from the copy the rail opened on: a Phone change put back the notes, the
// title and the managers and direct reports another member had set since. An edit whose contact had left the list was sent
// as a NEW contact with an id of its own — a second copy of the person — and a rail on a contact the list lacks was titled
// "New Contact".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { contactSeedOf, contactSaveOf, untouchedContactFields, CONTACT_GONE_SAVE_WORDS, CONTACT_GONE_WORDS, HIDDEN_CONTACT } from '../src/utils/contactForm.js';
import { untouchedKeys, sentBody } from '../src/utils/leaveOut.js';

let built;
const app = () => (built ??= bundleOf(`export { default as ContactRail } from './src/components/rails/ContactRail.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useContacts } from './src/hooks/useContacts.js';`));

const ANN = { id: 'usr_ann', name: 'Ann Rep', userType: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_ann' };
const ACME = Object.freeze({ id: 'a1', orgId: 'org_a', name: 'Acme', accountTier: 'account', parentAccountId: null });
const BETA = Object.freeze({ id: 'b1', orgId: 'org_a', name: 'Beta Works', accountTier: 'account', parentAccountId: null });
const CARA = Object.freeze({ id: 'c1', orgId: 'org_a', firstName: 'Cara', lastName: 'Lee', title: 'Buyer', company: 'Acme', accountId: 'a1', phone: '1', email: 'cara@itest.invalid',
    notes: 'n', managers: ['c2'], directReports: [], buyerPersona: '', doNotContact: false, ownerId: 'usr_ann', assignedRep: 'Ann Rep' });
const DAN = Object.freeze({ id: 'c2', orgId: 'org_a', firstName: 'Dan', lastName: 'Ng', company: 'Acme', accountId: 'a1', managers: [], directReports: ['c1'], ownerId: 'usr_ann', assignedRep: 'Ann Rep' });
const READ = Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'settings', 'profile'].map((n) => [n, { read: true, error: false }]));

// The rail over a small model of the app's state: its id, mode and lists live, its saves recorded as sent. `answer`:
// 'refused' — a refusal in the server's words (the hook answers undefined, the rail stays); an object — answered as is;
// none — landed (the rail goes back to view).
const rail = ({ id = 'c1', mode = 'edit', contacts = [CARA, DAN], answer = null, stack = [] } = {}) => {
    page();
    const { ContactRail, AppProvider, setRequestOrg } = app(), none = () => {};
    setRequestOrg('org_a');
    const st = { id, mode, contacts, sent: [], answer, stack, accountId: null, accountMode: 'view' };
    const set = (k) => (v) => { st[k] = typeof v === 'function' ? v(st[k]) : v; };
    const screen = mount(() => createElement(AppProvider, { value: {
        contacts: st.contacts, accounts: [ACME, BETA], setAccounts: none, loadAccounts: none, addAudit: none, settings: { users: [ANN] }, opportunities: [], activities: [],
        contactRailId: st.id, setContactRailId: set('id'), contactRailMode: st.mode, setContactRailMode: set('mode'),
        newContactSeed: null, setNewContactSeed: none, setMadeContact: none,
        accountRailId: st.accountId, setAccountRailId: set('accountId'), accountRailMode: st.accountMode, setAccountRailMode: set('accountMode'),
        railStack: st.stack, setRailStack: set('stack'),
        showActivityModal: false, setShowActivityModal: none, setActivityInitialContext: none, setViewingActivity: none, setEditingActivity: none,
        handleSaveContact: async (data, { setShowContactModal }) => { st.sent.push(sentBody(data)); if (st.answer === 'refused') return undefined; if (st.answer) return st.answer; setShowContactModal(false); return undefined; },
        myProfile: ANN, myIdHere: 'usr_ann', activeOrgId: 'org_a', canSeeAll: true,
        contactModalError: null, setContactModalError: none, contactModalSaving: false,
        setTaskRailId: none, setTaskRailMode: none, setEditingTask: none,
        escapeBlocked: () => false, openMeetingPrep: none, loads: READ, userRole: 'Admin',
    } }, createElement(ContactRail)));
    return Object.assign(st, { screen });
};
const typeIn = (st, label, value) => st.screen.type(st.screen.field(label), value);
const save = async (st) => { st.screen.press(st.screen.button('Save Changes')); await settled(st.screen.turns(4)); };

test('CR1 an edit sends only what changed: a Phone change the phone alone, never the notes or the org chart as the rail opened', async () => {
    const st = rail();
    typeIn(st, 'Work Phone', '2');
    await save(st);
    assert.deepEqual(st.sent[0], { id: 'c1', phone: '2' }, 'REGRESSION: an edit sent the managers, the notes and the title as the rail opened, over what another member set since');
    // Typed back to what it opened with: nothing but the id.
    const back = rail();
    typeIn(back, 'Work Phone', '9');
    typeIn(back, 'Work Phone', '1');
    await save(back);
    assert.deepEqual(back.sent[0], { id: 'c1' });
    // A new contact sends its whole form, with the id the rail gave it once.
    const made = rail({ id: 'new', mode: 'new' });
    typeIn(made, 'First Name *', 'Eve');
    // The duplicate probe answers none.
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ duplicates: [], related: [] }) });
    try { made.screen.press(made.screen.button('Create Contact')); await settled(made.screen.turns(6)); } finally { globalThis.fetch = realFetch; }
    assert.equal(made.sent.length, 1);
    assert.match(made.sent[0].id, /^id_/);
    assert.equal(made.sent[0].firstName, 'Eve');
    for (const k of ['phone', 'notes', 'managers', 'directReports', 'company']) assert.ok(k in made.sent[0], `a create sends ${k}`);
});

test('CR1c an answer that proved nothing sends again what went out, typed back too; a refusal in words and a landed save start afresh', async () => {
    const st = rail({ answer: { unproven: true } });
    typeIn(st, 'Work Phone', '2');
    await save(st);
    typeIn(st, 'Work Phone', '1');
    await save(st);
    assert.deepEqual(st.sent[1], { id: 'c1', phone: '1' }, 'typed back after an answer that proved nothing: sent, so a first that landed is put back');
    // A refusal in the server's words wrote nothing: typed back is untouched again.
    const no = rail({ answer: 'refused' });
    typeIn(no, 'Work Phone', '2');
    await save(no);
    typeIn(no, 'Work Phone', '1');
    await save(no);
    assert.deepEqual(no.sent[1], { id: 'c1' });
    // Discard and Edit again after an answer that proved nothing: afresh — typed back is untouched.
    const again = rail({ answer: { unproven: true } });
    typeIn(again, 'Work Phone', '2');
    await save(again);
    again.screen.press(again.screen.button('Discard'));
    await settled(again.screen.turns(2));
    again.mode = 'edit';
    again.screen.settle();
    await settled(again.screen.turns(2));
    typeIn(again, 'Work Phone', '8');
    typeIn(again, 'Work Phone', '1');
    await save(again);
    assert.deepEqual(again.sent[1], { id: 'c1' });
    // Landed: the rail goes to view; the next Edit starts from the contact as listed.
    const ok = rail();
    typeIn(ok, 'Work Phone', '2');
    await save(ok);
    assert.equal(ok.mode, 'view');
    ok.contacts = [{ ...CARA, phone: '2' }, DAN];
    ok.mode = 'edit';
    ok.screen.settle();
    await settled(ok.screen.turns(2));
    typeIn(ok, 'Title', 'Lead buyer');
    await save(ok);
    assert.deepEqual(ok.sent[1], { id: 'c1', title: 'Lead buyer' });
});

test('CR1d Discard and Edit again seed afresh; the persona box rides its own field; a list compares by its values', async () => {
    const st = rail();
    typeIn(st, 'Work Phone', '7');
    st.screen.press(st.screen.button('Discard'));
    await settled(st.screen.turns(2));
    assert.equal(st.mode, 'view');
    st.mode = 'edit';
    st.screen.settle();
    await settled(st.screen.turns(2));
    assert.equal(st.screen.field('Work Phone').props.value, '1', 'Discard put the phone back');
    typeIn(st, 'Work Email', 'cara@other.invalid');
    await save(st);
    assert.deepEqual(st.sent[0], { id: 'c1', email: 'cara@other.invalid' });
    // The rule run alone: the judged keys never left out by it; a list or an object one value by what it holds.
    const opened = contactSaveOf(contactSeedOf(CARA).form, { personaSearch: '' });
    assert.deepEqual(untouchedContactFields(opened, { ...opened, managers: ['c2'], phone: '5' }).filter((k) => ['managers', 'phone', 'id', 'company', 'accountId', 'ownerId', 'assignedRep'].includes(k)), ['managers']);
    assert.deepEqual(untouchedContactFields(opened, { ...opened, managers: ['c2', 'c3'] }).includes('managers'), false);
    assert.deepEqual(untouchedKeys({ a: [1], b: { x: 1 }, c: null }, { a: [1], b: { x: 1 }, c: '' }), ['a', 'b', 'c'], 'none and blank are one value');
    assert.deepEqual(untouchedKeys({ b: { x: 1 } }, { b: { x: 2 } }), [], 'an object changed is no object as it opened');
    assert.deepEqual(untouchedKeys({ a: 1 }, { a: 1, b: 2 }, new Set(['a'])), [], 'a judged key is never left out by the rule');
    assert.deepEqual(contactSeedOf({ company: 'Acme', buyerPersona: 'CFO' }), { form: { company: 'Acme', buyerPersona: 'CFO' }, companySearch: 'Acme', personaSearch: 'CFO' });
});

test('CR1f after an answer that proved nothing, the Company goes again — picked back to the one the rail opened on, it is sent', async () => {
    const st = rail({ answer: { unproven: true } });
    const box = () => st.screen.all((n) => n.children.some((c) => c.type === 'label' && st.screen.textOf(c) === 'Company'))[0];
    const pick = (name) => {
        st.screen.type(st.screen.field('Company'), name);
        const rows = st.screen.all((n) => typeof n.props.onClick === 'function' && n.type !== 'button' && st.screen.textOf(n).startsWith(name), [box()]);
        assert.ok(rows.length >= 1, name);
        st.screen.press(rows[0]);
    };
    pick('Beta Works');
    await save(st);
    assert.deepEqual([st.sent[0].company, st.sent[0].accountId], ['Beta Works', 'b1']);
    pick('Acme');
    await save(st);
    assert.deepEqual([st.sent[1].company, st.sent[1].accountId], ['Acme', 'a1'], 'picked back to the company it opened on after an answer that proved nothing: sent, so a move that may have landed is put back');
    // With no unproven answer, a Company picked back to the one it opened on is untouched: left out.
    const fresh = rail();
    const box2 = () => fresh.screen.all((n) => n.children.some((c) => c.type === 'label' && fresh.screen.textOf(c) === 'Company'))[0];
    fresh.screen.type(fresh.screen.field('Company'), 'Acme');
    const rows = fresh.screen.all((n) => typeof n.props.onClick === 'function' && n.type !== 'button' && fresh.screen.textOf(n).startsWith('Acme'), [box2()]);
    fresh.screen.press(rows[0]);
    typeIn(fresh, 'Work Phone', '3');
    await save(fresh);
    assert.deepEqual(fresh.sent[0], { id: 'c1', phone: '3' });
});

test('CR1e the hook: an unreadable landed edit lists the row with what was sent over it; a 5xx and a throw answer unproven; a refusal in words undefined', async () => {
    const { useContacts, AppProvider, setRequestOrg } = app();
    setRequestOrg('org_a');
    const answers = [];
    const realFetch = globalThis.fetch;
    const reply = (status, text) => ({ ok: status >= 200 && status < 300, status, json: async () => JSON.parse(text), text: async () => text, headers: new Map() });
    globalThis.fetch = async () => { const a = answers.shift(); if (a === 'throw') throw new Error('offline'); return a; };
    try {
        page();
        let hook;
        // One component, made once: a new function each draw would be a new component, its state lost.
        const deps = { addAudit: () => {}, setUndoToast: () => {} };
        const Probe = () => { hook = useContacts(deps); return null; };
        const screen = mount(() => createElement(AppProvider, { value: { activeOrgId: 'org_a' } }, createElement(Probe)));
        await settled(screen.turns(2));
        // The list holds newer notes than the rail's copy: a key the edit leaves out must keep the list's value.
        const LISTED = { ...CARA, notes: 'newer', managers: ['c2', 'c3'] };
        hook.setContacts([LISTED, DAN]);
        screen.settle();
        await settled(screen.turns(2));
        assert.equal(hook.contacts.length, 2);
        const opts = { editingContact: CARA, setShowContactModal: () => {} };
        answers.push(reply(200, 'not json'));
        await hook.handleSaveContact({ ...CARA, phone: '2', __leftOut: ['notes', 'managers', 'title'] }, opts);
        screen.settle();
        await settled(screen.turns(2));
        assert.deepEqual(hook.contacts.find((c) => c.id === 'c1'), { ...LISTED, phone: '2' },
            'REGRESSION (§0.381\'s review): the rail\'s whole copy was listed — the notes and managers it left out shown as it opened, not as listed');
        answers.push(reply(502, '{}'));
        assert.deepEqual(await hook.handleSaveContact({ ...CARA, phone: '3' }, opts), { unproven: true });
        answers.push('throw');
        assert.deepEqual(await hook.handleSaveContact({ ...CARA, phone: '4' }, opts), { unproven: true });
        answers.push(reply(400, JSON.stringify({ error: 'Bad phone.' })));
        assert.equal(await hook.handleSaveContact({ ...CARA, phone: 'x' }, opts), undefined);
    } finally { globalThis.fetch = realFetch; }
});

test('CR3 an edit whose contact left the list is never sent: Save held, the words above the form, the typing kept', async () => {
    const st = rail();
    typeIn(st, 'Work Phone', '5');
    st.contacts = [DAN];   // deleted or reassigned while open; the list read again (a merge keeps the row: step 45's next part)
    st.screen.settle();
    await settled(st.screen.turns(2));
    const text = st.screen.text();
    assert.ok(text.includes(CONTACT_GONE_SAVE_WORDS));
    assert.equal(st.screen.button('Save Changes').props.disabled, true);
    assert.equal(st.screen.field('Work Phone').props.value, '5', 'the typing kept');
    assert.ok(text.includes('Primary Info'), 'the form and its tabs stay while editing');
    st.screen.button('Save Changes').props.onClick();   // the handler itself, as a press reaching it would
    await settled(st.screen.turns(4));
    assert.equal(st.sent.length, 0, 'REGRESSION: an edit of a contact gone was sent as a new contact with an id of its own');
    assert.equal(st.mode, 'edit');
    assert.equal(st.screen.field('Work Phone').props.value, '5', 'the typing kept after the press');
});

test('CR4 a rail on a contact the list lacks says so in one line: no "New Contact", no tabs, no Edit', async () => {
    const st = rail({ id: 'c9', mode: 'view' });
    await settled(st.screen.turns(2));
    const text = st.screen.text();
    assert.ok(text.includes(HIDDEN_CONTACT) && text.includes(CONTACT_GONE_WORDS));
    // No empty form under it: no section of a contact's details is drawn for one the rail cannot show.
    for (const no of ['New Contact', 'Primary Info', 'Activity History', 'Contact Methods', 'No address on file', 'Role at Company', '?']) assert.ok(!text.includes(no), no);
    assert.equal(st.screen.all((n) => n.type === 'button' && st.screen.textOf(n) === 'Edit').length, 0);
});

test('CR5 Back to the account the contact was opened from opens that account\'s rail and closes this one; Back to a contact opens it', async () => {
    const st = rail({ mode: 'view', stack: [{ type: 'account', id: 'a1', mode: 'view' }] });
    st.screen.press(st.screen.button('← Back'));
    await settled(st.screen.turns(2));
    assert.deepEqual([st.id, st.accountId, st.accountMode, st.stack], [null, 'a1', 'view', []],
        'REGRESSION (§0.381\'s review): Back only emptied the stack — the contact rail stayed, the account never came back');
    const back = rail({ id: 'c2', mode: 'view', stack: [{ type: 'contact', id: 'c1', mode: 'edit' }] });
    back.screen.press(back.screen.button('← Back'));
    await settled(back.screen.turns(2));
    assert.deepEqual([back.id, back.mode, back.accountId, back.stack], ['c1', 'edit', null, []]);
});
