// tests/profile-panel.test.mjs
//
// State §0.401, guide §18b215 — the header's profile panel (the batch plan's step 56; Jeff, 21 Dec: "keep fixing while I am
// away"). It opened on a blank signature, sent every field whatever was typed, drew a Sales Rep's defaults before the row was
// read, said "Not saved" of a time zone the member never touched, and ran off a short window. Here the real header is mounted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { bundleOf, mount, page, CLERK } from './helpers/mounted.mjs';
page();
globalThis.window.__getClerkToken = async () => 't';
const B = bundleOf(`export { default as AppHeader } from './src/components/layout/AppHeader.jsx';
export { AppProvider } from './src/AppContext.jsx';
export { setRequestOrg } from './src/utils/storage.js';
export { useUIState } from './src/hooks/useUIState.js';
export { useState } from 'react';`);
B.setRequestOrg('org_a');
const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;
const KAREN = { id: 'usr_k', name: 'Karen Lee', firstName: 'Karen', lastName: 'Lee', email: 'k@x.invalid', phone: '1', mobile: '2', title: 'Rep', emailSignature: 'Best,\nKaren', timezone: TZ, digestTime: '08:15', role: 'Admin' };
const READ = { profile: { read: true } };
const json = (status, b) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b), clone() { return this; } });
const open = ({ me = KAREN, loads = READ, answer = null, isMobile = false, noop = () => {}, signIn = 'K@x.invalid' } = {}) => {
    const did = { puts: [], org: 'org_a', signIn, me, loads, retried: [] };
    globalThis.fetch = async (url, init) => { if (init?.method !== 'PUT') return json(200, {}); const b = JSON.parse(init.body); did.puts.push(b); return answer ? answer(b) : json(200, { user: { ...did.now, ...b, name: `${b.firstName ?? did.now.firstName ?? ''} ${b.lastName ?? did.now.lastName ?? ''}`.trim() || did.now.name } }); };
    const App = () => {
        const [prof, setProf] = B.useState(did.me), [show, setShow] = B.useState(false), [form, setForm] = B.useState({}), [settings, setSettings] = B.useState({ users: [{ id: 'usr_k', name: 'Karen Lee' }] }), [ld, setLd] = B.useState(did.loads), [org, setOrg] = B.useState('org_a'), [at, setAt] = B.useState(did.signIn);
        Object.assign(did, { setProf, setLd, setOrg, setAt, now: prof, form });
        const ctx = { settings, setSettings, currentUser: prof?.name || 'Karen Clerk', userRole: prof?.role || 'User', clerkUser: { emailAddresses: [{ emailAddress: 'first@x.invalid' }, { emailAddress: at }], primaryEmailAddress: at && { emailAddress: at } }, isMobile, accounts: [], contacts: [], opportunities: [], tasks: [],
            loads: ld, retryLoads: (n) => did.retried.push(n), myProfileHere: prof, activeTab: 'home', setActiveTab: noop, setQuickLogOpen: noop, calendarEvents: [], fetchCalendarEvents: noop, setCalConnectResult: noop, setProfileTabAsk: noop, activeOrgId: org, escapeBlocked: () => false, anyLayerOpen: () => false };
        return createElement(B.AppProvider, { value: ctx }, createElement(B.AppHeader, { showProfilePanel: show, setShowProfilePanel: setShow, profileForm: form, setProfileForm: setForm, myProfile: prof, setMyProfile: setProf, notifications: [], setGlobalSearch: noop, setShowSearchResults: noop, setShowNotifications: noop, globalSearch: '' }));
    };
    const s = mount(() => createElement(App), { nodeOf: () => ({ getBoundingClientRect: () => ({ top: 300, bottom: 330, left: 0, width: 140 }), contains: () => false, focus() {}, children: [] }) });
    const avatar = () => s.one((n) => /click for profile/.test(n.props.title || ''), 'the avatar');
    s.press(avatar());
    return { s, did, avatar };
};
const save = (s) => s.one((n) => n.type === 'button' && s.textOf(n) === 'Save Profile');
const value = (s, l) => s.field(l).props.value;

test('PP1 the panel opens on the stored signature; only what is typed goes, a First with its Last; the header takes the new name', async () => {
    // The app's own form starts with nothing typed: blanks there read as typed, and Save Profile would send them over the row.
    let form; const Ui = () => { form = B.useUIState({}).profileForm; return null; };
    mount(() => createElement(Ui)); assert.deepEqual(form, {});
    const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
    assert.ok(app.includes('profileForm={profileForm}') && app.includes('setProfileForm={setProfileForm}'));
    const { s, did } = open();
    assert.equal(value(s, 'Email signature'), 'Best,\nKaren', 'REGRESSION: a stored signature reads blank');
    assert.equal(save(s).props.disabled, true, 'nothing typed, nothing to save');
    s.type(s.field('Title'), 'Lead'); s.press(save(s)); await s.turns(12);
    assert.deepEqual(did.puts, [{ id: 'usr_k', title: 'Lead' }]);
    s.type(s.field('Last Name'), 'Jones'); s.press(save(s)); await s.turns(12);
    assert.deepEqual(did.puts[1], { id: 'usr_k', firstName: 'Karen', lastName: 'Jones' });
    assert.ok(s.text().includes('Karen Jones') && !s.text().includes('Karen Lee'), 'the new name with no reload');
    assert.deepEqual(did.form, {}, 'nothing left typed');
});
test('PP2 a profile not read shows no role, no switches and no form; one that lands never writes over what is typed', () => {
    const { s, did } = open({ me: null, loads: {} });
    assert.ok(s.text().includes('Loading your profile…') && !s.text().includes('Sales Rep'), 'REGRESSION: a Sales Rep\'s badge before the profile lands');
    s.press(s.button('🔔 Notifications'));
    assert.ok(!s.text().includes('Daily digest time'), 'REGRESSION: default choices drawn as theirs');
    s.press(s.button('👤 Profile'));
    did.setLd(READ); did.setProf(KAREN); s.settle();
    s.type(s.field('Title'), 'Typed'); did.setProf({ ...KAREN, phone: '9' }); s.settle();
    assert.deepEqual([value(s, 'Title'), value(s, 'Phone')], ['Typed', '9']);
});
test('PP3 the time zone: asked once a page, never at a close, and a refusal of it is no "Not saved"', async () => {
    const { s, did, avatar } = open({ me: { ...KAREN, timezone: 'Pacific/Apia' }, answer: () => json(409, { error: 'Another member has that name.' }) });
    await s.turns(12);
    for (let i = 0; i < 3; i++) { s.press(avatar()); await s.turns(12); }
    assert.deepEqual(did.puts, [{ id: 'usr_k', timezone: TZ }], 'REGRESSION: asked again at every press');
    assert.ok(!s.text().includes('Not saved'));
    assert.equal(did.now.timezone, 'Pacific/Apia', 'the zone stored');
    const kept = open({ me: { ...KAREN, timezone: 'Pacific/Apia' } }); await kept.s.turns(12);
    assert.equal(kept.did.now.timezone, TZ, 'one that lands is the row\'s at once');
    // The panel opened before the row was read: asked when it lands. Another organization's row: asked there too.
    const late = open({ me: null, loads: {} }); await late.s.turns(12);
    assert.deepEqual(late.did.puts, []);
    late.did.setLd(READ); late.did.setProf({ ...KAREN, timezone: 'Pacific/Apia' }); await late.s.turns(12); await late.s.turns(12);
    late.did.setOrg('org_b'); late.did.setProf({ ...KAREN, id: 'usr_kb', timezone: 'Pacific/Apia' }); await late.s.turns(12); await late.s.turns(12);
    assert.deepEqual(late.did.puts, [{ id: 'usr_k', timezone: TZ }, { id: 'usr_kb', timezone: TZ }]);
});
test('PP4 the digest time by the house TimeDropdown, on the hour; a minute stored before drawn as itself', async () => {
    const { s, did } = open();
    s.press(s.button('🔔 Notifications'));
    assert.equal(s.all((n) => n.type === 'input' && n.props.type === 'time').length, 0, 'REGRESSION: the native time input');
    const t = s.labelled('Daily digest time');
    assert.equal(s.textOf(t), '8:15 AM');
    t.props.onMouseDown({ preventDefault() {}, stopPropagation() {} }); s.settle();
    const times = s.all((n) => n.props.role === 'option').map((n) => s.textOf(n));
    assert.deepEqual([times.length, times.filter((w) => !w.includes(':00'))], [25, ['8:15 AM']]);
    s.press(s.one((n) => n.props.role === 'option' && s.textOf(n) === '8:15 AM', 'its own')); await s.turns(12);
    assert.deepEqual(did.puts, [], 'the time it has, picked again');
    s.labelled('Daily digest time').props.onMouseDown({ preventDefault() {}, stopPropagation() {} }); s.settle();
    s.press(s.one((n) => n.props.role === 'option' && s.textOf(n) === '7:00 AM', '7:00 AM')); await s.turns(12);
    assert.deepEqual(did.puts, [{ id: 'usr_k', digestTime: '07:00', timezone: TZ }]);
});
test('PP5 a row with a name and no First or Last (a first sign-in): nothing to save until typed; a Title goes alone, a Last with its First', async () => {
    const { s, did } = open({ me: { ...KAREN, firstName: null, lastName: null, phone: null } });
    assert.deepEqual([value(s, 'First Name'), value(s, 'Last Name'), value(s, 'Phone')], ['Karen', 'Lee', ''], 'never null in a field');
    assert.ok(s.all((n) => n.type === 'input' && n.props.type === 'tel').some((n) => n.props.value === '2'), 'the mobile as stored');
    assert.equal(save(s).props.disabled, true);
    s.type(s.field('Title'), 'Lead'); s.press(save(s)); await s.turns(12);
    assert.deepEqual(did.puts, [{ id: 'usr_k', title: 'Lead' }]);
    s.type(s.field('Last Name'), 'Jones'); s.press(save(s)); await s.turns(12);
    assert.deepEqual(did.puts[1], { id: 'usr_k', firstName: 'Karen', lastName: 'Jones' });
});
test('PP6 a save not known to have landed can be sent again, the panel closed between; a refused one and typing never sent go with the close', async () => {
    const { s, did, avatar } = open({ answer: () => json(500, {}) });
    s.type(s.field('Title'), 'Lead'); s.press(save(s)); await s.turns(12);
    s.type(s.field('Phone'), '77');
    s.press(avatar()); await s.turns(12); s.press(avatar()); await s.turns(12);
    assert.deepEqual([value(s, 'Title'), value(s, 'Phone'), save(s).props.disabled], ['Lead', '1', false]);
    s.press(save(s)); await s.turns(12);
    assert.deepEqual(did.puts, [{ id: 'usr_k', title: 'Lead' }, { id: 'usr_k', title: 'Lead' }]);
    const r = open({ answer: () => json(409, { error: 'Another member has that name.' }) });
    r.s.type(r.s.field('Title'), 'Lead'); r.s.press(save(r.s)); await r.s.turns(12);
    assert.equal(value(r.s, 'Title'), 'Lead', 'a refusal keeps the typing');
    assert.ok(r.s.text().includes('Not saved'));
    r.s.press(r.avatar()); await r.s.turns(12); r.s.press(r.avatar()); await r.s.turns(12);
    assert.deepEqual([value(r.s, 'Title'), save(r.s).props.disabled], ['Rep', true]);
    // Typed and typed back, never sent: it goes too, or the next open shows it over a row changed meanwhile.
    r.s.type(r.s.field('Title'), 'Rep.'); r.s.type(r.s.field('Title'), 'Rep');
    r.s.press(r.avatar()); r.did.setProf({ ...KAREN, title: 'Director' }); r.s.settle(); r.s.press(r.avatar());
    assert.deepEqual([value(r.s, 'Title'), save(r.s).props.disabled], ['Director', true], 'REGRESSION: a stale title shown, and sent by the next save');
});
test('PP7 each SMS switch turns its own and keeps the others, is drawn as it stands, and does nothing while SMS is off; no member record is said, with no form', async () => {
    const KEYS = [['Pipeline Alerts Once daily', 'pipelineAlerts'], ['Task Reminders At due time', 'taskReminders'], ['Daily Digest Once daily', 'digest'], ['Mentions & Assignments On occurrence', 'mentions']];
    for (const [label, key] of KEYS) for (const [enabled, was] of [[true, false], [true, true], [false, true]]) {
        const { s, did } = open({ me: { ...KAREN, smsNotifications: { enabled, other: true, [key]: was } } });
        s.press(s.button('🔔 Notifications'));
        const row = s.all((n) => n.type === 'div' && n.children.some((c) => c.type === 'button') && s.textOf(n).startsWith(label));
        assert.equal(row.length, 1, label);
        const press = row[0].children.find((c) => c.type === 'button');
        assert.equal(press.children[0].props.style.left, enabled && was ? 18 : 2, `${label}: drawn on only where it is`);
        s.press(press); await s.turns(12);
        assert.deepEqual(did.puts, enabled ? [{ id: 'usr_k', smsNotifications: { enabled, other: true, [key]: !was } }] : [], label);
    }
    // A profile that failed to load: why, with a Try again that asks for it.
    const failed = open({ me: null, loads: { profile: { read: false, out: false, error: 'x', auth: false } } });
    failed.s.press(failed.s.button('Try again')); assert.deepEqual(failed.did.retried, [['profile']]);
    const none = open({ me: null });
    assert.ok(none.s.text().includes('You have no member record in this organization'));
    assert.equal(none.s.all((n) => none.s.textOf(n) === 'Save Profile').length, 0);
});
test('PP9 the panel fits a short window, and its switches are not made anew at every drawing', () => {
    const { s } = open();
    const panel = s.one((n) => n.props.className === 'spt-profile-panel', 'the panel');
    assert.deepEqual([panel.props.style.maxHeight, panel.props.style.overflow, panel.props.style.flexDirection], ['calc(100vh - 72px)', 'hidden', 'column'], 'REGRESSION: its foot ran off the window');
    // On a phone it is the page's width, square, and ends above the nav (index.css).
    const phone = open({ isMobile: true }).s.one((n) => n.props.className === 'spt-profile-panel', 'the panel').props.style;
    assert.deepEqual([phone.borderRadius, phone.maxHeight, panel.props.style.borderRadius], [0, 'none', 6]);
    assert.match(readFileSync(new URL('../src/index.css', import.meta.url), 'utf8'), /\.spt-profile-panel \{[^}]*bottom: 64px !important;/);
    const churn = execFileSync(process.execPath, ['scripts/check-inline-components.mjs', '--churn'], { cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8' });
    assert.ok(/\d/.test(churn) && !churn.includes('AppHeader.jsx'), churn);
    assert.ok(readFileSync(new URL('../src/components/layout/AppHeader.jsx', import.meta.url), 'utf8').includes('const SmsSwitch = ('));
});
test('PP10 the member\'s own saves go one after the other: one pressed while the zone\'s is out waits for its answer', async () => {
    let answerZone;
    const { s, did } = open({ me: { ...KAREN, timezone: 'Pacific/Apia' }, answer: (b) => ('timezone' in b ? new Promise((r) => { answerZone = () => r(json(500, {})); }) : json(200, { user: { ...KAREN, ...b } })) });
    await s.turns(12);
    s.type(s.field('Title'), 'Lead'); s.press(save(s)); await s.turns(12);
    assert.deepEqual(did.puts, [{ id: 'usr_k', timezone: TZ }], 'REGRESSION: two at once — the server writes the whole row from its own read, so the later one put the old title back');
    answerZone(); await s.turns(12);
    assert.deepEqual(did.puts[1], { id: 'usr_k', title: 'Lead' }, 'refused or not, the next goes');
    assert.equal(save(s).props.disabled, true, 'and landed');
});
test('PP11 a save refused after the panel was closed: its typing goes, and the refusal is said when it opens', async () => {
    let refuse;
    const { s, did, avatar } = open({ answer: () => new Promise((r) => { refuse = () => r(json(409, { error: 'Another member has that name.' })); }) });
    s.type(s.field('First Name'), 'Bob'); s.press(save(s)); await s.turns(12);
    s.press(avatar()); await s.turns(12); refuse(); await s.turns(12);
    s.press(avatar()); await s.turns(12);
    assert.deepEqual([did.now.firstName, value(s, 'First Name'), save(s).props.disabled], ['Karen', 'Karen', true], 'REGRESSION: a refused name shown as if stored');
    assert.ok(s.text().includes('Not saved') && s.text().includes('Another member has that name.'), 'REGRESSION: refused, and nobody told');
    s.press(avatar()); await s.turns(12); s.press(avatar()); await s.turns(12);
    assert.ok(!s.text().includes('Not saved'), 'seen once, gone with the panel');
});
test('PP8 a digest time picked while the zone save is out goes with the browser\'s zone, never the old one', async () => {
    let answerZone;
    const { s, did } = open({ me: { ...KAREN, timezone: 'Pacific/Apia' }, answer: (b) => ('digestTime' in b ? json(200, { user: { ...KAREN, ...b } }) : new Promise((r) => { answerZone = () => r(json(500, {})); })) });
    await s.turns(12);
    s.press(s.button('🔔 Notifications'));
    assert.ok(s.text().includes('Pacific/Apia'), 'the zone stored, until the save lands');
    s.labelled('Daily digest time').props.onMouseDown({ preventDefault() {}, stopPropagation() {} }); s.settle();
    s.press(s.one((n) => n.props.role === 'option' && s.textOf(n) === '7:00 AM', '7:00 AM')); await s.turns(12); answerZone(); await s.turns(12);
    assert.deepEqual(did.puts.at(-1), { id: 'usr_k', digestTime: '07:00', timezone: TZ });
    did.setProf({ ...KAREN, timezone: 'Pacific/Apia' }); s.settle();
    s.press(s.button('Save Notification Settings')); await s.turns(12);
    assert.equal(did.puts.at(-1).timezone, TZ, 'the tab\'s own Save likewise');
});
test('PP the maintenance agreement\'s switch stands under a heading of its own, not under Quote alerts', () => {
    const { s } = open(); s.press(s.button('🔔 Notifications'));
    const t = s.text(), at = (w) => { assert.ok(t.includes(w), w); return t.indexOf(w); };
    assert.ok(at('Quote alerts') < at('Quote waiting for my approval') && at('Quote waiting for my approval') < at('Dispatch alerts') && at('Dispatch alerts') < at('Maintenance agreement expiring'));
});
test('PP12 (§0.407) the email is the sign-in\'s: shown and never typed in, no part of Save Profile, changed in Clerk\'s own screen — whose primary address stands in where the row has none, never the first of the list', async () => {
    const clerk = CLERK.useClerk; let opened = 0;
    CLERK.useClerk = () => ({ openUserProfile() { opened++; } });
    try {
        const { s, did, avatar } = open();
        const box = s.field('Work Email');
        assert.deepEqual([box.props.value, box.props.readOnly, box.props.onChange], ['k@x.invalid', true, undefined], 'REGRESSION: a member types over the address they sign in with');
        assert.ok(s.text().includes('K@x.invalid') && !s.text().includes('first@x.invalid'), 'the panel names the primary address');
        ['Change sign-in email →', 'Change password →'].forEach((words, i) => {
            if (i) s.press(avatar());
            s.press(s.button(words));
            assert.deepEqual([opened, s.text().includes('Save Profile')], [i + 1, false], `${words}: the panel closes, so nothing stands over Clerk's screen`);
        });
        assert.deepEqual(did.puts, [], 'the same address, its capitals aside: nothing asked');
        for (const email of ['', 'user_k@no-email.invalid']) assert.equal(value(open({ me: { ...KAREN, email }, answer: () => json(500, {}) }).s, 'Work Email'), 'K@x.invalid');
    } finally { CLERK.useClerk = clerk; }
});
test('PP13 (§0.407) the row follows an address changed in Clerk: asked quietly, once a page load for an org; refused, the row keeps its own, and the panel never calls that one the sign-in\'s', async () => {
    const { s, did, avatar } = open(); await s.turns(12);
    did.setAt('New@x.invalid'); s.settle(); await s.turns(12);
    assert.deepEqual(did.puts, [{ id: 'usr_k', email: 'new@x.invalid' }], 'REGRESSION: the row waits for an Admin\'s Sync');
    assert.equal(value(s, 'Work Email'), 'new@x.invalid');
    assert.ok(s.text().includes('This is the address you sign in with.'));
    const no = open({ signIn: 'taken@x.invalid', answer: () => json(409, { error: 'A user with that email address already exists.', field: 'email' }) });
    await no.s.turns(12);
    for (let i = 0; i < 2; i++) { no.s.press(no.avatar()); await no.s.turns(12); }
    assert.deepEqual(no.did.puts, [{ id: 'usr_k', email: 'taken@x.invalid' }], 'REGRESSION: asked at every open');
    assert.deepEqual([value(no.s, 'Work Email'), no.s.text().includes('Not saved')], ['k@x.invalid', false]);
    assert.ok(no.s.text().includes('You sign in with taken@x.invalid, but this organization still has the address above.') && !no.s.text().includes('This is the address you sign in with.'), 'REGRESSION: the old address drawn as the sign-in\'s');
    no.did.setOrg('org_b'); no.did.setProf({ ...KAREN, id: 'usr_kb' }); await no.s.turns(12); await no.s.turns(12);
    assert.deepEqual(no.did.puts[1], { id: 'usr_kb', email: 'taken@x.invalid' }, 'their row in another organization follows too');
    no.did.setOrg('org_a'); no.did.setProf(KAREN); await no.s.turns(12); await no.s.turns(12);
    assert.equal(no.did.puts.length, 2, 'REGRESSION: a refused address asked again at each switch back');
    const none = open({ signIn: null }); await none.s.turns(12);
    assert.deepEqual(none.did.puts, []);
    assert.ok(none.s.text().includes('Your sign-in has no email address.') && !none.s.text().includes('This is the address you sign in with.'), 'REGRESSION: a sign-in with no address told the row\'s is theirs');
});
