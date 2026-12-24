// tests/leave-guard.test.mjs
//
// State §0.411, guide §18b225 — the two leave guards (the batch plan's step 65). A draft dropped unsaved while the dialog stood
// open read "Your changes were saved"; text typed in an add form was left without a question. Here App's own guard, as App.jsx
// writes it, stands around Settings and the Sales Manager, mounted: what is asked, what is said, and what stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { LEAVE_STALE } from '../src/utils/settingsRevs.js';
import { guardFailureOf, guardNoteAfter, leavesWork } from '../src/Tabs/settings/shared/leaveGuard.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
page();
globalThis.Node ??= class Node {};
globalThis.window.__getClerkToken = async () => 't';

// App's guard as written: its state and refs, the way out of a tab, its three presses, its dialog, and the names it hands on.
const APP = read('src/App.jsx');
const cut = (from, to) => { const a = APP.indexOf(from), b = APP.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return APP.slice(a, b); };
const handed = [...cut('    const appContextValue = {', '\n    };').matchAll(/^ +(settings(?:Dirty|Typed)Ref, [^/\n]*)/gm)].map((m) => m[1]).join(' ');
const B = bundleOf(`import React, { useEffect, useState } from 'react';
import { AppProvider } from './src/AppContext.jsx';
import { pendingMoveOf, arrivalOf } from './src/utils/viewingSlice.js';
import { requestOrg, setRequestOrg, stillOrg } from './src/utils/storage.js';
import { LeaveGuardModal } from './src/Tabs/settings/shared/LeaveGuardModal.jsx';
import { useTyped } from './src/Tabs/settings/shared/useTyped.js';
${(APP.match(/^import .*leaveGuard\.js';.*$/m)?.[0] || '').replace("'./Tabs", "'./src/Tabs")}
export { AdminView } from './src/Tabs/AdminView.jsx';
export { default as SalesManagerTab } from './src/Tabs/SalesManagerTab.jsx';
export { setRequestOrg, useState, LeaveGuardModal, AppProvider };
export const Typing = ({ out }) => { const [on, setOn] = useState(false); out.typing = setOn; useTyped(on); return null; };
export function Shell({ at, ctx, out, children }) {
    const [activeTab, setActiveTab] = useState(at);
    const { activeOrgId } = ctx, tabClosedRef = React.useRef(() => ''), none = () => {};
    const setPressNotices = none, setViewingRep = none, setActivePipelineId = none, setAccountsDeepFilter = none, setDispatchDeepJob = none;
    ${cut('    const settingsDirtyRef = React.useRef(false);', '    // ── Scroll lock')}
    ${cut('    const arrive = React.useCallback(', '    navigateToRef.current = navigateTo;')}
    ${cut('    const navGuardSave = React.useCallback(', '    if (!clerkLoaded')}
    Object.assign(out, { go: navigateTo, tab: activeTab, dirty: settingsDirtyRef, say: setSettingsDirty, saves: settingsSaveRef });
    return <AppProvider value={{ ...ctx, ${handed} setActiveTab: navigateTo }}>
        {activeTab === at && children}
        ${cut('            {showNavGuard && (', '            </LayerBoundary>')}
    </AppProvider>;
}`);

const json = (status, b) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b), clone() { return this; } });
const later = () => { let done; const p = new Promise((r) => { done = r; }); return Object.assign(p, { done }); };
const row = (id, name, role = 'User', more = {}) => ({ id, name, email: `${id}@x.invalid`, clerkUserId: `user_${id}`, role, userType: role, active: true, orgId: 'org_a', ...more });
const USERS = [row('usr_a', 'Ann Admin', 'Admin'), row('usr_t', 'Tess Rep', 'User', { title: 'Rep', team: 'East', teamId: 't1' }), row('usr_b', 'Bob Boss', 'Manager')];
const TEAMS = [{ id: 't1', name: 'East', repIds: ['usr_t'] }, { id: 't2', name: 'West', repIds: [] }];
const READ = { read: true };
// A page of `at` over the server `on` answers for, with App's guard around it.
const open = async (at, { panel = null, settings: more = {}, on = () => undefined } = {}) => {
    const did = { asked: [], panel };
    globalThis.fetch = async (url, init = {}) => {
        const path = String(url).split('/functions/')[1], method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : undefined;
        did.asked.push({ method, path, body });
        return (await on(method, path, body, did)) || json(200, method === 'GET' && path === 'users' ? { users: USERS } : { success: true, revs: {} });
    };
    localStorage.setItem('tab:salesmgr:subTab', 'admin');
    B.setRequestOrg('org_a');
    const noop = () => {};
    const Page = () => {
        const [settings, setSettings] = B.useState({ users: USERS, teams: TEAMS, territories: [], fiscalYearStart: '1', dispatchEnabled: true, revs: { reasonsWon: 'r0', quotaData: 'q0', spiffs: 's0', teams: 'T0' }, ...more });
        const [org, setOrg] = B.useState('org_a');
        Object.assign(did, { settings, setSettings, org, toOrg: (o) => { B.setRequestOrg(o); setOrg(o); } });
        const ctx = { settings, setSettings, settingsOrgId: org, activeOrgId: org, userRole: 'Admin', currentUser: 'Ann Admin', currentUserId: 'usr_a', myIdHere: 'usr_a', isMobile: false,
            loads: Object.fromEntries(['users', 'opportunities', 'accounts', 'contacts', 'leads', 'settings', 'profile', 'tasks', 'activities'].map((k) => [k, READ])), showConfirm: (words, run) => run(), escapeBlocked: () => false,
            opportunities: [], visibleAllPipelines: [], visibleOpportunities: [], activities: [], tasks: [], visibleTasks: [], accounts: [], contacts: [], leads: [], quotes: [], coachingNotes: [], spiffClaims: [], calendarEvents: [], stages: [],
            allPipelines: [{ id: 'default', name: 'New Business' }], activePipeline: { id: 'default', name: 'New Business' }, setMyProfile: noop, setSpiffClaims: noop, setCsvImportType: noop, setShowCsvImportModal: noop };
        return createElement(B.Shell, { at, ctx, out: did }, at === 'dispatch' ? null : createElement(at === 'settings' ? Settings : B.SalesManagerTab, { key: org }), createElement(B.Typing, { out: did }));
    };
    const Settings = () => createElement(B.AdminView, { activeOrgId: did.org, settings: did.settings, setSettings: did.setSettings, currentUser: 'Ann Admin', setActiveTab: (t) => did.go(t), openPanelId: did.panel,
        settingsDirtyRef: did.dirty, setSettingsDirty: did.say, settingsSaveRef: did.saves });
    // SettingsTab hands these three on from the app's context.
    const s = mount(() => createElement(Page), { nodeOf: () => ({ getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, width: 0 }), contains: () => false, focus() {} }) });
    await s.turns(12);
    return { s, did, sent: (path) => did.asked.filter((a) => a.method === 'PUT' && a.path.startsWith(path)).map((a) => a.body) };
};
const SAVED = 'Your changes were saved', NOT = 'have not been saved', ONLY = 'Something typed here has not been added or saved. Stay to finish it, or discard it and continue.', LEFT = 'Your changes were saved. What was typed but not added is still here.';
const SAVING = 'What you pressed here is still on its way. Stay to see how it ends, or continue without waiting.';
const UNKNOWN = 'Stay to check, save again, or discard what is still here and continue.', SENDING = 'The invitations are still being sent. Stay to see that they went out, or continue without waiting.';
// The dialog as drawn: its words, and its buttons in order. '' while none is.
const dialog = (s) => s.all((n) => n.type === 'div' && n.props.style?.zIndex === 99999)[0];
const said = (s) => (dialog(s) ? s.textOf(dialog(s)) : '');
const offers = (s) => s.all((n) => n.type === 'button', [dialog(s)]).map((b) => s.textOf(b));
const pick = (s, words) => s.press(s.all((n) => n.type === 'button' && s.textOf(n) === words, [dialog(s)])[0]);
const crumb = (s, words = 'Settings') => s.press(s.all((n) => (n.type === 'button' || n.type === 'span' || n.type === 'a') && n.props.onClick && s.textOf(n) === words)[0]);
const reasons = async (put, more) => { const out = await open('settings', { panel: 'reasons-won', settings: { reasonsWon: ['Old'] }, on: (m, p) => (m === 'PUT' ? put() : p === 'settings' ? json(200, { settings: { reasonsWon: ['Theirs'], revs: { reasonsWon: 'r9' } } }) : undefined), ...more }); return out; };
const add = (s, words) => { s.type(s.one((n) => /Best price/.test(n.props.placeholder || '')), words); s.press(s.button('+ Add')); };
const STALE = () => json(409, { error: 'Changed.', code: 'stale', stale: ['reasonsWon'] });
const WAYS = [['Back', (s) => crumb(s)], ['the top nav', (s, did) => { did.go('home'); s.settle(); }]];

test('LG1 a panel\'s own Save ends while the dialog stands open: refused as another\'s change it says so, never "saved"; landed, saved; refused, Save is still offered', async () => {
    for (const [way, leave] of WAYS) {
        for (const [answer, words, buttons, not] of [
            [STALE(), LEAVE_STALE, ['Stay here', 'Continue'], SAVED],
            [json(200, { revs: { reasonsWon: 'r1' } }), SAVED, ['Stay here', 'Continue'], NOT],
            [json(400, { error: 'Too long a name.' }), 'did not go through — the page behind this dialog shows why. Your changes are still here.', ['Save changes and continue', 'Stay here', 'Discard changes and continue'], SAVED],
            // Nothing proved: it may be saved, so nothing says it was not.
            [json(502, {}), `may have gone through — the page behind this dialog says what to do. Your changes are still here. ${UNKNOWN}`, ['Save changes and continue', 'Stay here', 'Discard changes and continue'], NOT],
        ]) {
            const gate = later(), { s, did } = await reasons(() => gate);
            add(s, 'A'); s.press(s.button('Save changes')); await s.turns(3);
            leave(s, did);
            assert.ok(said(s).includes(NOT), `${way}: asked while the save is out`);
            gate.done(answer); await s.turns(14);
            assert.ok(said(s).includes(words) && !said(s).includes(not), `REGRESSION: ${way}: ${said(s)}`);
            assert.deepEqual(offers(s), buttons, way);
            if (buttons[1] === 'Continue') { pick(s, 'Continue'); assert.ok(way === 'Back' ? s.text().includes('WORKSPACE HEALTH') : did.tab === 'home', 'it leaves'); }
            else assert.ok(s.text().includes(' A ×'), 'the draft stands behind it');
        }
    }
});

test('LG19 the Lead routing card opens its page', async () => {
    const { s } = await open('settings');
    s.press(s.all((n) => typeof n.props.onClick === 'function' && /^Lead routing/.test(s.textOf(n).trim())).at(-1)); await s.turns(6);
    assert.equal(s.all((n) => n.props.role === 'radio').length, 3, 'REGRESSION: the card opens nothing');
});

test('LG2 a note is of its own dialog: after a draft dropped behind one, a new edit is asked about in the plain words', async () => {
    for (const [way, leave] of WAYS) {
        const { s, did } = await reasons(STALE);
        add(s, 'A'); s.press(s.button('Save changes')); await s.turns(14);
        assert.ok(s.text().includes('it now shows the latest') && !said(s), 'dropped, nothing open');
        add(s, 'B'); leave(s, did);
        assert.ok(said(s).includes(NOT) && !said(s).includes('Another change landed first'), `REGRESSION: ${way}: ${said(s)}`);
        pick(s, 'Save changes and continue'); await s.turns(14);
        assert.ok(said(s).includes(LEAVE_STALE), 'the guard\'s own save, refused');
        pick(s, 'Stay here'); add(s, 'C'); leave(s, did);
        assert.ok(said(s).includes(NOT) && !said(s).includes('Another change landed first'), `REGRESSION: ${way}: an earlier dialog's words`);
    }
});

test('LG3 text typed and not added is asked about by both guards: true words, no Save, no "saved"; Stay keeps the page, Discard leaves; nothing typed, nothing asked', async () => {
    for (const [way, leave] of WAYS) {
        const { s, did } = await reasons(() => json(200, {}));
        did.typing(true); s.settle(); leave(s, did);
        assert.ok(said(s).includes(`Unsaved changes ${ONLY}`) && !said(s).includes(SAVED), `REGRESSION: ${way}: ${said(s) || 'left without a question'}`);
        assert.deepEqual(offers(s), ['Stay here', 'Discard and continue']);
        pick(s, 'Stay here');
        assert.ok(!said(s) && s.text().includes('Reasons won') && did.tab === 'settings');
        leave(s, did); pick(s, 'Discard and continue');
        assert.ok(!said(s) && (way === 'Back' ? s.text().includes('WORKSPACE HEALTH') : did.tab === 'home'), 'it leaves, asked once');
        const none = await reasons(() => json(200, {}));
        none.did.typing(true); none.s.settle(); none.did.typing(false); none.s.settle(); leave(none.s, none.did);
        assert.ok(!said(none.s), 'REGRESSION: asked over a form left empty');
    }
    // Added while the dialog stood open: said as saved, not as still to add.
    const { s, did } = await reasons(() => json(200, {}));
    did.typing(true); s.settle(); crumb(s); did.typing(false); await s.turns(2);
    assert.ok(said(s).includes(SAVED) && !said(s).includes(ONLY), said(s));
});

test('LG4 "Save changes and continue" beside text not added: one save, and the page stays, saying what is left', async () => {
    for (const [way, leave] of WAYS) {
        const { s, did, sent } = await reasons(() => json(200, { revs: { reasonsWon: 'r1' } }));
        add(s, 'A'); did.typing(true); s.settle(); leave(s, did);
        assert.deepEqual(offers(s), ['Save changes and continue', 'Stay here', 'Discard changes and continue']);
        pick(s, 'Save changes and continue'); await s.turns(14);
        assert.deepEqual(sent('settings').map((b) => b.reasonsWon), [['Old', 'A']]);
        assert.ok(said(s).includes(LEFT) && !said(s).includes('did not go through'), `REGRESSION: ${way}: the typed text went with the page: ${said(s)}`);
        assert.deepEqual([offers(s), did.tab], [['Stay here', 'Discard and continue'], 'settings']);
        pick(s, 'Discard and continue');
        assert.ok(way === 'Back' ? s.text().includes('WORKSPACE HEALTH') : did.tab === 'home');
        assert.equal(sent('settings').length, 1);
    }
});

test('LG14 a panel with no Save of its own — the company calendar: a delete refused as another\'s change while the dialog asks about a holiday half typed says so, never "saved"', async () => {
    const gate = later(), { s, did } = await open('settings', { panel: 'company-calendar', settings: { customHolidays: [{ date: 'Dec 24', name: 'Office closed', source: 'Custom', type: 'custom' }], federalHolidays: [] },
        on: (m, p) => (m === 'PUT' ? gate : p === 'settings' ? json(200, { settings: { customHolidays: [], revs: { customHolidays: 'h9' } } }) : undefined) });
    s.press(s.one((n) => n.type === 'button' && n.props.title === 'Remove')); await s.turns(3);
    did.typing(true); s.settle(); crumb(s);
    assert.ok(said(s).includes(ONLY));
    gate.done(json(409, { error: 'Changed.', code: 'stale', stale: ['customHolidays'] })); await s.turns(14);
    assert.ok(said(s).includes(LEAVE_STALE) && !said(s).includes(SAVED), `REGRESSION: ${said(s)}`);
});

test('LG5 the dialog alone: "saved" only with nothing unsaved left', () => {
    const draw = (props) => mount(() => createElement(B.AppProvider, { value: { escapeBlocked: () => false } }, createElement(B.LeaveGuardModal, { saving: false, canSave: false, unsaved: false, failed: false, onStay() {}, onSave() {}, onDiscard() {}, ...props })));
    const kept = draw({ unsaved: true });
    assert.ok(kept.text().includes(ONLY) && !kept.text().includes(SAVED));
    const last = (s) => s.all((n) => n.type === 'button').at(-1);
    assert.equal(kept.textOf(last(kept)), 'Discard and continue');
    assert.notEqual(last(kept).props.style.color, last(draw({})).props.style.color, 'red: it drops something');
    assert.ok(draw({}).text().includes(SAVED));
    assert.ok(!draw({ failed: true }).text().includes(SAVED) && !draw({ failed: 'stale' }).text().includes(SAVED));
    // Typed text since added: nothing is left, and nothing says it is.
    assert.ok(!draw({ failed: 'typed-left' }).text().includes('still here'));
});

test('LG6 one rule for how a failed save is said, and for what is unsaved', () => {
    for (const [e, want] of [[{ tookLatest: true }, 'stale'], [{ tookLatest: true, partial: true }, 'stale-partial'], [{ partial: true }, 'partial'], [{ unknown: true }, 'unknown'], [{ unknown: false }, true], [{}, true], [undefined, true]]) assert.equal(guardFailureOf(e), want);
    const ref = (v) => ({ current: v });
    assert.deepEqual([leavesWork(ref(false), ref(false)), leavesWork(ref(true), ref(false)), leavesWork(ref(false), ref(true)), leavesWork(undefined, undefined)], [false, true, true, false]);
    // Two saves ended behind one dialog: what each did is kept.
    for (const [was, now, want] of [[null, 'landed', 'landed'], ['landed', 'landed', 'landed'], [null, true, true], ['landed', 'stale', 'stale-partial'], ['stale', 'landed', 'stale-partial'], ['stale', true, 'stale'], [true, 'stale', 'stale'],
        ['stale', 'unknown', 'stale-partial'], ['landed', true, 'partial'], [true, 'landed', 'partial'], [true, 'unknown', 'unknown'], [true, true, true], ['partial', 'unknown', 'partial'], ['partial', 'stale', 'stale-partial']]) assert.equal(guardNoteAfter(was, now), want, `${was}, then ${now}`);
});

test('LG7 an org switch ends the dialog with the edit it was about: it never reads "saved" over the next org', async () => {
    const { s, did } = await reasons(() => json(200, {}));
    add(s, 'A'); did.typing(true); s.settle(); did.go('home'); s.settle();
    assert.ok(said(s));
    did.toOrg('org_b'); s.settle();
    assert.equal(said(s), '');
    did.go('home'); s.settle();
    assert.equal(said(s), '', 'REGRESSION: asked in the next org about what was typed in the last');
    // From a page with no panel open, whose going takes nothing back.
    const home = await open('settings'); home.did.typing(true); home.s.settle(); home.did.toOrg('org_b'); home.s.settle(); home.did.go('home'); home.s.settle();
    assert.equal(said(home.s), '', 'REGRESSION: what was typed in the last org asked about');
    // The guard's own Save out as the org changed: its end is the last org's. The next org's draft stays unsaved work, and its dialog its own.
    for (const [way, leave] of WAYS) for (const answer of [json(200, { user: USERS[1] }), json(400, { error: 'No.' })]) {
        const gate = later(), { s, did } = await open('settings', { panel: 'users', settings: { reasonsWon: ['Old'] }, on: (m, p) => (m === 'PUT' && p === 'users' ? gate : undefined) });
        s.press(s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n).includes('Tess Rep')).at(-1)); await s.turns(12);
        s.type(s.field('Job title'), 'Lead'); leave(s, did); pick(s, 'Save changes and continue'); await s.turns(4);
        assert.ok(said(s).includes('Saving…'));
        did.panel = 'reasons-won'; did.toOrg('org_b'); await s.turns(6);
        assert.equal(said(s), '');
        add(s, 'B'); leave(s, did);
        gate.done(answer); await s.turns(14);
        assert.equal(did.dirty.current, true, `REGRESSION: ${way}, ${answer.status}: the last org's save cleared the next one's unsaved flag`);
        assert.ok(said(s).includes(NOT) && !said(s).includes('go through') && did.tab === 'settings', `REGRESSION: ${way}, ${answer.status}: ${said(s) || 'closed unanswered'}`);
        assert.equal(offers(s)[0], 'Save changes and continue');
    }
});

// ── A member's page, and Invite users ────────────────────────────────────────

test('LG8 a member\'s page: its own Save refused under the dialog — a team put back, a manager put back, a part landed — is never "saved"', async () => {
    const member = async (on) => {
        const out = await open('settings', { panel: 'users', on });
        out.s.press(out.s.all((n) => typeof n.props.onClick === 'function' && out.s.textOf(n).includes('Tess Rep')).at(-1)); await out.s.turns(12);
        return out;
    };
    for (const [way, leave] of WAYS) {
        for (const [field, change] of [['teamId', (s) => s.type(s.field('Team'), 't2')], ['managerId', (s) => { s.type(s.field('Manager'), 'Bob'); s.press(s.all((n) => n.type === 'div' && n.props.onClick && s.textOf(n) === 'Bob Boss').at(-1)); }]]) {
            const gate = later(), { s, did } = await member((m, p) => (m === 'PUT' && p === 'users' ? gate : undefined));
            change(s); s.press(s.button('Save changes')); await s.turns(2); leave(s, did);
            gate.done(json(400, { error: 'It is gone.', field })); await s.turns(16);
            assert.ok(said(s).includes('The save did not go through — the page behind this dialog shows why.') && !said(s).includes(SAVED), `REGRESSION: ${way}, ${field}: ${said(s)}`);
            assert.deepEqual(offers(s), ['Stay here', 'Continue'], 'put back: nothing left to save');
        }
    }
    // Refused, then the guard's own Save: the first one's words are gone while it is out, and it ends in its own.
    for (const [way, leave] of WAYS) {
        const first = later(), second = later(), gates = [first, second], { s, did } = await member((m, p) => (m === 'PUT' && p === 'users' ? gates.shift() : undefined));
        s.type(s.field('Job title'), 'Lead'); s.press(s.button('Save changes')); await s.turns(2); leave(s, did);
        first.done(json(400, { error: 'No.' })); await s.turns(16);
        assert.ok(said(s).includes('did not go through'));
        pick(s, 'Save changes and continue'); await s.turns(4);
        assert.ok(said(s).includes('Saving…') && !said(s).includes('go through'), `REGRESSION: ${way}: the last save's end over one still out: ${said(s)}`);
        second.done(json(502, {})); await s.turns(16);
        assert.ok(said(s).includes('may have gone through') && !said(s).includes('did not go through') && !said(s).includes(NOT), `REGRESSION: ${way}: ${said(s)}`);
    }
    // The page since left says nothing of its save to a dialog about another.
    const late = later(), left = await member((m, p) => (m === 'PUT' && p === 'users' ? late : undefined));
    left.s.type(left.s.field('Job title'), 'Lead'); left.s.press(left.s.button('Save changes')); await left.s.turns(2); crumb(left.s, 'Users'); pick(left.s, 'Discard changes and continue');
    left.s.press(left.s.all((n) => n.type === 'button' && /Invite/.test(left.s.textOf(n)))[0]); left.s.type(left.s.one((n) => n.type === 'input' && n.props.type === 'email'), 'half@x.co'); crumb(left.s);
    late.done(json(400, { error: 'No.' })); await left.s.turns(12);
    assert.ok(said(left.s).includes(ONLY) && !said(left.s).includes('did not go through'), `REGRESSION: another page's refusal in this dialog: ${said(left.s)}`);
    // The dialog's own Save, part of it landed: said so by each guard.
    for (const [way, leave] of WAYS) {
        const { s, did } = await member((m, p) => (p === 'user-role' ? json(400, { error: 'No.' }) : undefined));
        s.type(s.field('Job title'), 'Lead'); s.type(s.field('Role'), 'Manager'); leave(s, did); pick(s, 'Save changes and continue'); await s.turns(16);
        assert.ok(said(s).includes('Part of the save went through') && !said(s).includes('did not go through'), `REGRESSION: ${way}: ${said(s)}`);
    }
    // The name landed, the role did not; then the row landed and its team was gone from the list.
    const gate = later(), part = await member((m, p) => (p === 'user-role' ? gate : undefined));
    part.s.type(part.s.field('Job title'), 'Lead'); part.s.type(part.s.field('Role'), 'Manager'); part.s.press(part.s.button('Save changes')); await part.s.turns(6); crumb(part.s);
    gate.done(json(400, { error: 'No.' })); await part.s.turns(16);
    assert.ok(said(part.s).includes('Part of the save went through') && offers(part.s)[0] === 'Save changes and continue', said(part.s));
    const list = later(), gone = await member((m, p, b) => (m === 'PUT' && p === 'users' ? json(200, { user: { ...USERS[1], ...b } }) : m === 'PUT' && p === 'settings' ? json(409, { error: 'Changed.', code: 'stale', stale: ['teams'] })
        : m === 'GET' && p === 'settings' ? list : undefined));
    gone.s.type(gone.s.field('Team'), 't2'); gone.s.press(gone.s.button('Save changes')); await gone.s.turns(6); crumb(gone.s);
    list.done(json(200, { settings: { teams: [TEAMS[0]], revs: { teams: 'T9' } } })); await gone.s.turns(16);
    assert.ok(gone.s.text().includes('Pick another.') || gone.s.text().includes('Save changes tries'), gone.s.text().slice(0, 300));
    assert.ok(said(gone.s) && !said(gone.s).includes(SAVED), `REGRESSION: "saved" over a list that was not moved: ${said(gone.s)}`);
});

test('LG9 Invite users: a half-typed list, or one being sent, is asked about at either crumb and the top nav; an empty one, its Cancel and one sent are not', async () => {
    const email = (s) => s.all((n) => n.type === 'input' && n.props.type === 'email').at(-1);
    const invite = async (on) => { const out = await open('settings', { panel: 'users', on }); out.s.press(out.s.all((n) => n.type === 'button' && /Invite/.test(out.s.textOf(n)))[0]); await out.s.turns(4); assert.ok(email(out.s), 'the page'); return out; };
    const here = (s) => !!email(s);
    for (const [way, leave] of [...WAYS, ['the Users crumb', (s) => crumb(s, 'Users')]]) {
        const { s, did } = await invite();
        leave(s, did); assert.ok(!said(s), `${way}: nothing typed, nothing asked`);
        const typed = await invite();
        typed.s.type(email(typed.s), 'half@x.co'); leave(typed.s, typed.did);
        assert.ok(said(typed.s).includes(ONLY), `REGRESSION: ${way}: the list dropped without a question`);
        pick(typed.s, 'Stay here'); assert.equal(email(typed.s).props.value, 'half@x.co');
        leave(typed.s, typed.did); pick(typed.s, 'Discard and continue'); assert.ok(!here(typed.s) && !said(typed.s));
        // Once left, the next page is not asked about for it.
        if (way === 'the Users crumb') { crumb(typed.s); assert.ok(!said(typed.s) && typed.s.text().includes('WORKSPACE HEALTH')); }
    }
    const cancel = await invite();
    cancel.s.type(email(cancel.s), 'half@x.co'); cancel.s.press(cancel.s.button('Cancel'));
    assert.ok(!said(cancel.s) && !here(cancel.s), 'its own Cancel is the answer');
    crumb(cancel.s); assert.ok(!said(cancel.s) && cancel.s.text().includes('WORKSPACE HEALTH'), 'REGRESSION: asked about a list its Cancel dropped');
    // Out: how it ends would be seen nowhere. Landed: they are on the team. Unproven: Send is held, and nothing here can be finished.
    for (const [answer, asked] of [[later(), true], [json(201, { invited: [{ id: 'usr_n', name: 'n', email: 'New@x.co', status: 'Invited' }], errors: [] }), false], [json(502, {}), false], [json(400, { error: 'No.' }), true]]) {
        const { s } = await invite((m, p) => (m === 'POST' && p === 'users' ? answer : undefined));
        s.type(email(s), 'new@x.co'); s.press(s.button('Send 1 invite')); await s.turns(12); crumb(s, 'Users');
        assert.equal(!!said(s), asked, `REGRESSION: ${answer.status || 'out'}: ${said(s)}`);
    }
});

test('LG13 invitations left while they are being sent: asked by every way out, Cancel too, in their own words; how the send ends is said there', async () => {
    const email = (s) => s.all((n) => n.type === 'input' && n.props.type === 'email').at(-1), sent = (to) => ({ id: 'usr_n', name: 'n', email: to, status: 'Invited' });
    const WHY = 'did not go through — the page behind this dialog shows why.', MAY = 'may have gone through — the page behind this dialog says what to do.';
    for (const [way, leave] of [...WAYS, ['the Users crumb', (s) => crumb(s, 'Users')], ['Cancel', (s) => s.press(s.button('Cancel'))]]) {
        for (const [answer, words, not] of [
            [json(400, { error: 'Seat limit reached.' }), `${WHY} ${ONLY}`, SAVED],
            [json(400, { errors: [{ email: 'new@x.co', error: 'No.', maybeSent: false }] }), `${WHY} ${ONLY}`, SAVED],
            [json(502, {}), MAY, SAVED],
            [json(200, null), MAY, SAVED],
            [json(502, null), MAY, SAVED],
            [json(201, { invited: [sent('new@x.co')], errors: [] }), SAVED, 'go through'],
            [json(201, { invited: [sent('new@x.co')], errors: [{ email: 'two@x.co', error: 'No.', maybeSent: false }] }), 'Part of the save went through', SAVED],
        ]) {
            const gate = later(), { s, did } = await open('settings', { panel: 'users', on: (m, p) => (m === 'POST' && p === 'users' ? gate : undefined) });
            s.press(s.all((n) => n.type === 'button' && /Invite/.test(s.textOf(n)))[0]); await s.turns(4);
            s.type(email(s), 'new@x.co');
            if (answer.status === 201 && not === SAVED) { s.press(s.button('+ Add row')); s.type(email(s), 'two@x.co'); }
            s.press(s.all((n) => n.type === 'button' && /^Send /.test(s.textOf(n)))[0]); await s.turns(4); leave(s, did);
            assert.ok(said(s).includes(SENDING) && !said(s).includes(ONLY), `REGRESSION: ${way}: left while they went out: ${said(s) || 'no question'}`);
            assert.deepEqual(offers(s), ['Stay here', 'Continue'], 'leaving stops nothing');
            gate.done(answer); await s.turns(14);
            assert.ok(said(s).includes(words) && !said(s).includes(not) && !said(s).includes(SENDING), `REGRESSION: ${way}: ${said(s)}`);
            pick(s, 'Stay here');
        }
    }
});

test('LG10 the invitations\' own way back to the list moves only this page, and drops nothing typed since: another member\'s page, opened since, stays', async (t) => {
    const email = (s) => s.one((n) => n.type === 'input' && n.props.type === 'email');
    for (const next of ['a member', 'more typed', 'more being sent', 'nothing']) {
        const answers = [json(201, { invited: [{ id: 'usr_n', name: 'n', email: 'new@x.co', status: 'Invited' }], errors: [] }), later()];
        const { s } = await open('settings', { panel: 'users', on: (m, p) => (m === 'POST' && p === 'users' ? answers.shift() : undefined) });
        s.press(s.all((n) => n.type === 'button' && /Invite/.test(s.textOf(n)))[0]); await s.turns(4);
        s.type(email(s), 'New@X.co');   // the roster keeps it in small letters
        t.mock.timers.enable({ apis: ['setTimeout'] });
        s.press(s.button('Send 1 invite')); await s.turns(12);
        if (next === 'a member') { crumb(s, 'Users'); s.press(s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n).includes('Tess Rep')).at(-1)); await s.turns(12); }
        if (/^more/.test(next)) s.type(email(s), 'more@x.co');
        if (next === 'more being sent') { s.press(s.all((n) => n.type === 'button' && /Sent!|^Send /.test(s.textOf(n)))[0]); await s.turns(4); assert.ok(s.text().includes('Sending…')); }
        t.mock.timers.tick(5000); await s.turns(4);
        assert.ok(!said(s) && (next === 'a member' ? s.text().includes('Identity') : /^more/.test(next) === s.text().includes('Recipients')), `REGRESSION: ${next}: ${s.text().slice(0, 200)}`);
        t.mock.timers.reset();
    }
});

// ── The Sales Manager ────────────────────────────────────────────────────────

const TIERS = { quotaData: { commissionTiers: [{ minPercent: 0, maxPercent: 999, rate: 5 }] } };
const rate = (s) => s.all((n) => n.type === 'input' && n.props.type === 'number' && n.props.style?.width === 55)[2];
const quota = (s) => s.all((n) => n.type === 'input' && !n.props.disabled && /\$|0/.test(String(n.props.placeholder ?? '')) && n.props.style?.width !== 55)[0];
const leaveSM = (s, did) => { did.go('home'); s.settle(); };

test('LG11 the Sales Manager: the commission plan, or the SPIFF board, dropped as another\'s change under the dialog says so; with a quota still typed the page stays unsaved and Save is offered', async () => {
    const LATEST = { ...TIERS, revs: { quotaData: 'q9', spiffs: 's9' } }, spiffs = [{ id: 'p', name: 'Push', amount: 5, type: 'flat', active: true }];
    for (const card of ['Save plan', 'Save SPIFFs']) for (const quotaToo of [false, true]) {
        const gate = later(), { s, did } = await open('salesManager', { settings: { ...TIERS, spiffs }, on: (m, p) => (m === 'PUT' && p === 'settings' ? gate : p === 'settings' ? json(200, { settings: LATEST }) : undefined) });
        if (card === 'Save plan') s.type(rate(s), '9'); else s.type(s.one((n) => n.type === 'input' && n.props.value === 'Push'), 'Pull');
        if (quotaToo) s.type(quota(s), '4000');
        s.press(s.button(card)); await s.turns(4); leaveSM(s, did);
        gate.done(json(409, { error: 'Changed.', code: 'stale', stale: [card === 'Save plan' ? 'quotaData' : 'spiffs'] })); await s.turns(16);
        assert.ok(said(s).includes(LEAVE_STALE) && !said(s).includes(SAVED), `REGRESSION: ${card}: ${said(s)}`);
        assert.equal(offers(s)[0], quotaToo ? 'Save changes and continue' : 'Stay here');
        assert.equal(did.dirty.current, quotaToo, 'REGRESSION: a page with a quota typed left unasked');
    }
});

test('LG12 the quota board: its Save ends under the dialog — landed, saved; refused, still here; a rep removed since, never "saved"', async () => {
    const TESS = USERS[1];
    for (const [answer, words, first] of [
        [{ users: [TESS], removed: [] }, SAVED, 'Stay here'],
        [{ users: [], removed: ['usr_t'] }, 'Part of the save went through', 'Stay here'],
        [null, 'Your changes are still here.', 'Save changes and continue'],
    ]) {
        const gate = later(), { s, did } = await open('salesManager', { settings: TIERS, on: (m, p) => (m === 'PUT' && p.startsWith('users') ? gate : undefined) });
        s.type(quota(s), '4000'); s.press(s.button('Save quotas')); await s.turns(4); leaveSM(s, did);
        assert.ok(said(s).includes(NOT));
        gate.done(answer ? json(200, answer) : json(400, { error: 'No.' })); await s.turns(16);
        assert.ok(said(s).includes(words) && (words === SAVED || !said(s).includes(SAVED)), `REGRESSION: ${said(s)}`);
        assert.equal(offers(s)[0], first);
    }
});

const SPIFF = [{ id: 'p', name: 'Push', amount: 7, type: 'flat', active: true }];
const spiffName = (s, was, now) => s.type(s.one((n) => n.type === 'input' && n.props.value === was), now);
const CARDS = { 'Save quotas': (s) => s.type(quota(s), '4000'), 'Save plan': (s) => s.type(rate(s), '9'), 'Save SPIFFs': (s) => spiffName(s, 'Push', 'Pull') };

test('LG17 a save of the Sales Manager\'s that may have landed is never said by the dialog as one that did not', async () => {
    for (const card of Object.keys(CARDS)) for (const [status, body, may] of [[502, null, true], [400, { error: 'No.' }, false]]) for (const own of [true, false]) {
        const { s, did } = await open('salesManager', { settings: { ...TIERS, spiffs: SPIFF }, on: (m) => (m === 'PUT' ? json(status, body) : undefined) });
        CARDS[card](s);
        if (own) { leaveSM(s, did); pick(s, 'Save changes and continue'); await s.turns(16); }
        else { const gate = later(); const answer = globalThis.fetch; globalThis.fetch = async (u, i) => { if (i?.method === 'PUT') await gate; return answer(u, i); }; s.press(s.button(card)); await s.turns(4); leaveSM(s, did); gate.done(); await s.turns(16); }
        assert.deepEqual([said(s).includes('The save may have gone through'), said(s).includes('The save did not go through')], [may, !may], `REGRESSION: ${card} ${status}: ${said(s)}`);
    }
});

test('LG18 two saves of the Sales Manager out at once: each refusal stands under its own heading, and another card\'s landing takes none away', async () => {
    const no = json(400, { error: 'No SPIFF today.' }), yes = json(200, { success: true, revs: {} });
    const HEAD = { spiffs: 'SPIFF Board', quotaData: 'Commission Plan' };
    for (const order of [['spiffs', 'quotaData'], ['quotaData', 'spiffs']]) for (const both of [false, true]) {
        const gates = { spiffs: later(), quotaData: later() };
        const { s } = await open('salesManager', { settings: { ...TIERS, spiffs: SPIFF }, on: (m, p, b) => (m === 'PUT' ? gates['spiffs' in b ? 'spiffs' : 'quotaData'] : undefined) });
        CARDS['Save SPIFFs'](s); CARDS['Save plan'](s);
        // Pressed in one breath: the first's answer has not come, and the page has not drawn it as saving.
        const a = s.button('Save SPIFFs'), b = s.button('Save plan');
        a.props.onClick(); b.props.onClick(); await s.turns(4);
        const answers = { spiffs: no, quotaData: both ? json(400, { error: 'No plan today.' }) : yes };
        for (const k of order) { gates[k].done(answers[k]); await s.turns(12); }
        const under = (words) => { const holds = s.all((n) => n.type === 'div' && n.props.role !== 'alert' && s.textOf(n).includes(words) && Object.values(HEAD).some((h) => s.textOf(n).includes(h))).pop(); return Object.values(HEAD).filter((h) => s.textOf(holds).includes(h)); };
        assert.equal(alertsOf(s).length, both ? 2 : 1, `REGRESSION: ${order}: a refusal taken away by another card's save: ${alertsOf(s)}`);
        assert.deepEqual(under('No SPIFF today.'), [HEAD.spiffs], 'REGRESSION: said under the card saved last');
        if (both) assert.deepEqual(under('No plan today.'), [HEAD.quotaData]);
        s.press(s.all((n) => n.type === 'button' && n.props.title === 'Close', s.all((n) => n.props.role === 'alert' && s.textOf(n).includes('No SPIFF today.')))[0]);
        assert.ok(!s.text().includes('No SPIFF today.') && alertsOf(s).length === (both ? 1 : 0), 'its × closes its own');
    }
});

test('LG21 a record form is measured against what it was last filled from: its row pressed again, by another member or a save that landed; a save that may have landed is asked about until then', async () => {
    const VAN = { id: 'veh_1', name: 'Van 1', type: 'van', status: 'available' }, DRILL = { id: 'eq_1', name: 'Drill 1', status: 'available', category: 'Tools' };
    const PLAN = { id: 'plan_1', name: 'Gold', cadence: 'annual', active: true, coveredJobTypes: [], leadDays: 14, renewalLeadDays: 60, anchorMode: 'fixed' };
    for (const [panel, kind, first, save] of [['dsp-vehicles', 'vehicles', VAN, 'Save vehicle'], ['dsp-vehicles', 'equipment', DRILL, 'Save item'], ['dsp-plans', 'plans', PLAN, 'Save plan']]) {
        const start = async (write = () => json(200, {})) => {
            const db = { vehicles: [], equipment: [], plans: [], [kind]: [first] };
            const { s, did } = await open('settings', { panel, on: async (m, p, b) => (m !== 'GET' ? write(db, b) : (await db.hold) ? null : /^dispatch-vehicles/.test(p) ? json(200, { vehicles: db.vehicles }) : /^dispatch-equipment/.test(p) ? json(200, { equipment: db.equipment }) : /^dispatch-service-plans/.test(p) ? json(200, { plans: db.plans }) : undefined) });
            await s.turns(6);
            const press = (name) => s.press(s.all((n) => n.props.onClick && s.textOf(n) === name).pop());
            const name = () => s.one((n) => n.type === 'input' && [first.name, 'Theirs', 'Mine'].includes(n.props.value), 'the name');
            press(first.name);
            return { s, did, db, press, name, again: async () => { s.press(s.button('Refresh')); await s.turns(8); }, left: () => s.text().includes('WORKSPACE HEALTH') };
        };
        // Another member's change, the list read again, the row pressed again: nothing typed, nothing asked; typed back, asked.
        const a = await start(); a.db[kind] = [{ ...first, name: 'Theirs' }]; await a.again(); a.press('Theirs');
        a.s.type(a.name(), first.name); crumb(a.s);
        assert.ok(said(a.s).includes(ONLY) && !a.left(), `REGRESSION: ${kind}: a real change left without a question`);
        pick(a.s, 'Stay here'); a.s.type(a.name(), 'Theirs'); crumb(a.s);
        assert.ok(a.left(), `REGRESSION: ${kind}: asked about nothing typed: ${said(a.s)}`);
        // A save that landed and never said so: typed back it is asked about still; read again and opened again, it is as stored.
        const b = await start((db, sent) => { db[kind] = [{ ...first, name: sent.name }]; return json(502, {}); });
        b.s.type(b.name(), 'Mine'); b.s.press(b.s.button(save)); await b.s.turns(10); b.s.type(b.name(), first.name); crumb(b.s);
        assert.ok(said(b.s).includes(UNKNOWN), `REGRESSION: ${kind}: typed back over a save that may have landed, and not asked: ${said(b.s)}`);
        pick(b.s, 'Stay here'); await b.again(); b.press('Mine'); crumb(b.s);
        assert.ok(b.left(), `REGRESSION: ${kind}: the form as stored, and asked about: ${said(b.s)}`);
        // Saved, the lists being read again: it is not said as not saved.
        const hold = later(), c = await start((db) => { Object.assign(db, { hold, [kind]: [{ ...first, name: 'Mine' }] }); return json(200, {}); });
        c.s.type(c.name(), 'Mine'); c.s.press(c.s.button(save)); await c.s.turns(10); crumb(c.s);
        assert.ok(said(c.s).includes(SAVING), `REGRESSION: ${kind}: ${said(c.s)}`);
        hold.done(); await c.s.turns(14);
        assert.ok(said(c.s).includes(SAVED), `REGRESSION: ${kind}: ${said(c.s)}`);
    }
});

test('LG22 a create sent again and answered with what an earlier press made: the form is measured against that, and its own change is still asked about', async () => {
    for (const [panel, kind, one, add, create, hint] of [['dsp-vehicles', 'vehicles', 'vehicle', '+ Add vehicle', 'Create vehicle', 'e.g. Van 3 — HVAC'], ['dsp-vehicles', 'equipment', 'item', '+ Add item', 'Create item', 'e.g. Pressure Tester #1'], ['dsp-plans', 'plans', 'plan', '+ New plan', 'Create plan', 'e.g. Gold PM — Quarterly']]) {
        const db = { vehicles: [], equipment: [], plans: [] }; let n = 0;
        const { s } = await open('settings', { panel, on: (m, p, b) => (m === 'GET' ? (/^dispatch-vehicles/.test(p) ? json(200, { vehicles: db.vehicles }) : /^dispatch-equipment/.test(p) ? json(200, { equipment: db.equipment }) : /^dispatch-service-plans/.test(p) ? json(200, { plans: db.plans }) : undefined)
            : n++ ? json(409, { error: 'In use.', code: 'idInUse', [one]: db[kind][0] }) : (db[kind] = [b], json(502, {}))) });
        await s.turns(6);
        s.press(s.button(add));
        const box = (words) => s.one((x) => x.type === 'input' && x.props.placeholder === words, words);
        if (kind === 'equipment') s.type(box('e.g. Pressure Tester'), 'Tools');
        s.type(box(hint), 'New'); s.press(s.button(create)); await s.turns(10);
        assert.equal(n, 1, kind);
        s.type(box(hint), 'Newer'); s.press(s.button(create)); await s.turns(12);
        crumb(s); assert.ok(said(s).includes(ONLY), `REGRESSION: ${kind}: the change kept in the form is not asked about: ${said(s)}`);
        pick(s, 'Stay here'); s.type(box(hint), 'New'); crumb(s);
        assert.ok(s.text().includes('WORKSPACE HEALTH'), `REGRESSION: ${kind}: the form as stored, and asked about: ${said(s)}`);
    }
});

test('LG20 a refusal of the Sales Manager goes with its own save or its own Cancel, never with another card\'s', async () => {
    let plan = json(400, { error: 'No plan today.' });
    const { s } = await open('salesManager', { settings: { ...TIERS, spiffs: [{ ...SPIFF[0], type: 'pct' }] }, on: (m) => (m === 'PUT' ? plan : undefined) });
    const OVER = 'a percent of revenue must be a number from 0 to 100.';
    const times = (words) => s.text().split(words).length - 1;
    s.type(s.one((n) => n.type === 'input' && n.props.value === 7), '150'); s.press(s.button('Save SPIFFs')); await s.turns(12);
    CARDS['Save plan'](s); s.press(s.button('Save plan')); await s.turns(12);
    assert.deepEqual([times(OVER), times('No plan today.')], [1, 2], 'each under its card, the last in the banner too');
    // The SPIFF board's Cancel: its own words go, the plan's stand under its card and in the banner.
    const board = s.all((n) => n.type === 'div' && s.textOf(n).includes(OVER) && s.all((m) => m.type === 'button' && s.textOf(m) === 'Cancel', [n]).length === 1).pop();
    s.press(s.all((m) => m.type === 'button' && s.textOf(m) === 'Cancel', [board])[0]); await s.turns(2);
    assert.deepEqual([times(OVER), times('No plan today.')], [0, 2], 'REGRESSION: a Cancel took another card\'s refusal away');
    // Refused, then saved: its words go.
    plan = json(200, { success: true, revs: {} });
    s.press(s.button('Save plan')); await s.turns(12);
    assert.equal(times('No plan today.'), 0, 'REGRESSION: a refusal stood under its card once the save had landed');
});

const alertsOf = (s) => s.all((n) => n.props.role === 'alert').map((n) => s.textOf(n));

test('LG15 a card of the Sales Manager says why its save was refused under its own heading — the banner stands out of sight above it — and only that card\'s; its × takes it away, there and in the banner', async () => {
    const spiffs = [{ id: 'p', name: 'Push', amount: 7, type: 'pct', active: true }];
    for (const [card, type, answer, words] of [
        ['Save SPIFFs', (s) => s.type(s.one((n) => n.type === 'input' && n.props.value === 7), '150'), null, 'a percent of revenue must be a number from 0 to 100.'],
        ['Save SPIFFs', (s) => s.type(s.one((n) => n.type === 'input' && n.props.value === 'Push'), 'Pull'), json(400, { error: 'No SPIFF today.' }), 'No SPIFF today.'],
        ['Save plan', (s) => s.type(rate(s), '9'), json(400, { error: 'No plan today.' }), 'No plan today.'],
        ['Save quotas', (s) => s.type(quota(s), '4000'), json(400, { error: 'No quota today.' }), 'No quota today.'],
    ]) {
        const { s } = await open('salesManager', { settings: { ...TIERS, spiffs: card === 'Save SPIFFs' ? spiffs : [] }, on: (m) => (m === 'PUT' ? answer : undefined) });
        type(s); s.press(s.button(card)); await s.turns(12);
        const said = alertsOf(s);
        assert.ok(said.length === 1 && said[0].includes(words), `REGRESSION: ${card}: a refusal said only at the top of the page: ${said}`);
        // Under the heading of the card pressed.
        const heading = { 'Save SPIFFs': 'SPIFF Board', 'Save plan': 'Commission Plan', 'Save quotas': 'Assign Quotas' }[card];
        const holds = s.all((n) => n.type === 'div' && s.textOf(n).includes(heading) && s.textOf(n).includes(words)).pop();
        assert.ok(['SPIFF Board', 'Commission Plan', 'Assign Quotas'].every((h) => h === heading || !s.textOf(holds).includes(h)), `REGRESSION: ${card}: said under another card`);
        s.press(s.all((n) => n.type === 'button' && n.props.title === 'Close', s.all((n) => n.props.role === 'alert'))[0]);
        assert.ok(alertsOf(s).length === 0 && !s.text().includes(words), 'its × takes the banner too: one refusal');
    }
});

test('LG16 a record form with a save of its own is held while it is out; an answer that proves nothing is never said as "not added or saved" by the dialog, a refusal is', async () => {
    const DELETES = [['dsp-plans', 'Gold', 'Delete'], ['dsp-vehicles', 'Van 1', 'Delete'], ['dsp-vehicles', 'Drill 1', 'Delete']];
    const plan = { id: 'plan_1', name: 'Gold', cadence: 'annual', active: true, coveredJobTypes: [], leadDays: 14, renewalLeadDays: 60, anchorMode: 'fixed' };
    const van = { id: 'veh_1', name: 'Van 1', type: 'van', status: 'available' }, unit = { id: 'eq_1', name: 'Drill 1', status: 'available', category: 'Tools' };
    const schedule = { frequency: 'Daily', timeUtc: '03:00', retentionDays: 30, saved: true };
    const lists = (p) => (/^dispatch-service-plans/.test(p) ? { plans: [plan] } : /^dispatch-vehicles/.test(p) ? { vehicles: [van] } : /^dispatch-equipment/.test(p) ? { equipment: [unit] } : /^backup/.test(p) ? { schedule, snapshots: [], history: [] } : null);
    for (const [panel, name, save] of [['dsp-plans', 'Gold', 'Save plan'], ['dsp-vehicles', 'Van 1', 'Save vehicle'], ['dsp-vehicles', 'Drill 1', 'Save item'], ['backup', null, 'Save schedule']].concat(DELETES)) for (const [status, body, may] of [[502, null, true], [400, { error: 'No.' }, false], [200, { success: true }, null]]) {
        if (may === null && save !== 'Delete') continue;
        const gate = later(), { s, did } = await open('settings', { panel, on: (m, p) => (m === 'GET' ? lists(p) && json(200, lists(p)) : p.startsWith('users-sync') ? undefined : gate) });
        await s.turns(6);
        if (name) { s.press(s.all((n) => n.props.onClick && s.textOf(n).includes(name)).pop()); s.type(s.one((n) => n.type === 'input' && n.props.value === name), name + ' new'); }
        else s.type(s.all((n) => n.type === 'select')[0], 'Every 12 hours');
        s.press(s.button(save)); await s.turns(4);
        const held = s.all((n) => n.props.inert === '');
        assert.ok(held.length && s.all((n) => (n.type === 'input' || n.type === 'select'), held).length, `REGRESSION: ${save}: its boxes take typing the landing drops`);
        crumb(s);
        assert.ok(said(s).includes(SAVING) && !said(s).includes(ONLY), `REGRESSION: ${save}: on its way, and said as not saved: ${said(s)}`);
        assert.deepEqual(offers(s), ['Stay here', 'Continue'], 'REGRESSION: a discard offered of what is being stored');
        gate.done(json(status, body)); await s.turns(14);
        const where = `REGRESSION: ${name} ${save} ${status}: ${said(s)}`, unproven = may && save !== 'Delete';
        if (may === null) { assert.ok(said(s).includes('The delete went through, and nothing is left unsaved') && !said(s).includes(SAVED), where); assert.deepEqual(offers(s), ['Stay here', 'Continue']); continue; }
        assert.equal(said(s).includes(UNKNOWN), unproven, where);
        assert.equal(said(s).includes(ONLY), !unproven, where);
        assert.equal(said(s).includes('The delete may have gone through'), may && save === 'Delete', where);
        assert.equal(said(s).includes(`The ${save === 'Delete' ? 'delete' : 'save'} did not go through`), !may, where);
        // Asked again later: the save that may have landed is remembered while its form is open.
        pick(s, 'Stay here'); crumb(s);
        assert.equal(said(s).includes(UNKNOWN), unproven, `REGRESSION: asked again: ${save} ${status}: ${said(s)}`);
        if (unproven) {
            pick(s, 'Stay here'); did.go('home'); s.settle();
            assert.ok(said(s).includes(UNKNOWN) && !said(s).includes(ONLY), `REGRESSION: the top nav: ${save}: ${said(s)}`);
            pick(s, 'Stay here'); s.press(s.button('Cancel'));
            if (name) { s.press(s.all((n) => n.props.onClick && s.textOf(n).includes(name)).pop()); s.type(s.one((n) => n.type === 'input' && n.props.value === name), name + ' again'); }
            else s.type(s.all((n) => n.type === 'select')[0], 'Every 12 hours');
            crumb(s);
            assert.ok(said(s).includes(ONLY), `REGRESSION: a form opened afresh carries the last one's save: ${save}: ${said(s)}`);
        }
        assert.equal(s.all((n) => n.props.inert === '').length, 0, 'free again');
    }
});

test('the way out of Dispatch asks over what is typed there (§0.445): Stay here keeps the page; nothing typed, or Dispatch pressed again, asks nothing', async () => {
    const { s, did } = await open('dispatch');
    did.typing(true); await s.turns(2);
    did.go('dispatch'); s.settle(); assert.equal(said(s), '');
    did.go('home'); s.settle();
    assert.ok(said(s).includes(ONLY), 'REGRESSION: a job, a time off or a note typed on Dispatch dropped by the nav unasked');
    pick(s, 'Stay here'); assert.deepEqual([did.tab, said(s)], ['dispatch', '']);
    did.go('home'); s.settle(); pick(s, offers(s).find((w) => /Discard/.test(w))); assert.equal(did.tab, 'home');
    const none = await open('dispatch'); none.did.go('home'); none.s.settle(); assert.deepEqual([said(none.s), none.did.tab], ['', 'home']);
});
