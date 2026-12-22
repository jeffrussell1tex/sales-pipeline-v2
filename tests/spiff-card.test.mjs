// tests/spiff-card.test.mjs — THE GUARD for Home's SPIFFs card and three small screen rules beside it (state §0.412).
//
// Jeff, 22 Dec: "can we add two buttons at the bottom that say approved and rejected. When a user clicks on those they see a
// list of approve or rejected spiff claims. Lets put the newest on top of the list and have the rest listed by date in
// decending order." The card is drawn and pressed (tests/helpers/mounted.mjs), its claims made up:
//   SB1  claimListsOf: approved holds the paid, waiting every status no list names; newest filed first, an undated one last
//   SB2  the two buttons, their counts, the list each opens, the second press, an empty list in words
//   SB3  a claim's row: its names in full, the day filed, its status
//   SB4  claims not read: said, no list, no count — never "none"
//   SB5  a held Save on the account and contact rails is drawn held
//   SB6  THE GUARD: a button that is off for a standing reason is drawn so, everywhere under src/
//   SB7  the account picker's list is shut under a refusal, unless it offers the account the refusal names
//   SB9  a refusal in the account, contact and activity rails is brought into view, each time
//   SB8  Distribute Leads counts for a rep her own load alone
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { parse } from '@babel/parser';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { claimListsOf } from '../src/utils/spiffClaims.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url)).replace(/\\/g, '/');
let built;
const app = () => (built ??= bundleOf(`export { default as HomeTab } from './src/Tabs/HomeTab.jsx';
    export { default as LeadsTab } from './src/Tabs/LeadsTab.jsx';
    export { default as AccountRail } from './src/components/rails/AccountRail.jsx';
    export { default as ContactRail } from './src/components/rails/ContactRail.jsx';
    export { default as ActivityRail } from './src/components/rails/ActivityRail.jsx';
    export { default as AccountPicker } from './src/components/rails/AccountPicker.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';`));
const none = () => {};
const KAREN = { id: 'usr_k', name: 'Karen Rep', userType: 'User', role: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_k' };
const RITA = { id: 'usr_r', name: 'Rita Rep', userType: 'User', role: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_r' };
const READ = Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'settings', 'profile', 'spiffClaims', 'leads'].map((n) => [n, { read: true, error: false }]));
// The local noon of a day, so the day drawn is that day in any zone.
const at = (y, m, d) => new Date(y, m - 1, d, 12).toISOString();
const claim = (id, status, claimedAt, more = {}) => ({ id, orgId: 'org_a', repId: 'usr_k', repName: 'Karen Rep', status, claimedAt, spiffName: `S-${id}`, opportunityName: `D-${id}`, spiffType: 'flat', amount: '100.00', multiplier: null, ...more });

const home = ({ claims = [], spiffs = [{ id: 's1', name: 'Push', type: 'flat', amount: 100, active: true }], loads = READ, isMobile = false } = {}) => {
    page();
    const { HomeTab, AppProvider } = app();
    const st = { org: 'org_a', claims };
    st.screen = mount(() => createElement(AppProvider, { value: {
        opportunities: [], visibleAllPipelines: [], visibleOpportunities: [], tasks: [], visibleTasks: [], activities: [], accounts: [], contacts: [], leads: [], spiffClaims: st.claims, coachingNotes: [], calendarEvents: [],
        settings: { fiscalYearStart: '', users: [KAREN], spiffs }, stages: [], allPipelines: [{ id: 'new', name: 'New business' }], activePipeline: { id: 'new', name: 'New business' },
        currentUser: 'Karen Rep', currentUserId: 'usr_k', userRole: 'User', canSeeAll: false, isMobile, myProfile: KAREN, myProfileHere: KAREN, myIdHere: 'usr_k', settingsOrgId: st.org, activeOrgId: st.org,
        loads, getStageColor: () => ({ text: '#000' }), getKpiColor: () => '#000', setPressNotices: none, setActiveTab: none } }, createElement(HomeTab)));
    st.button = (word) => st.screen.one((n) => n.type === 'button' && st.screen.textOf(n).startsWith(`${word} (`), word);
    st.press = (word) => st.screen.press(st.button(word));
    st.list = () => { const [box] = st.screen.all((n) => n.props.id === 'spiff-claims-list'); return box ? st.screen.textOf(box) : null; };
    st.ids = () => [...(st.list() || '').matchAll(/S-(\w+)/g)].map((m) => m[1]);
    return st;
};

const SIX = [
    claim('old', 'approved', at(2026, 1, 5)), claim('wait', 'pending', at(2026, 3, 1)), claim('paid', 'paid', at(2026, 2, 5)),
    claim('new', 'approved', at(2026, 3, 5)), claim('no1', 'rejected', at(2026, 1, 9)), claim('no2', 'rejected', at(2026, 2, 9)),
];

test('SB1 RUN: approved holds the paid claims, rejected its own, waiting every other status; newest filed first, one with no date last; the list handed in is left as it was', () => {
    const ids = (l) => l.map((c) => c.id);
    const given = [...SIX, claim('undated', 'approved', null), claim('odd', 'on hold', at(2026, 4, 1)), claim('blank', '', at(2025, 1, 1)), null, 'x'];
    const was = [...given];
    const got = claimListsOf(given);
    assert.deepEqual([ids(got.approved), ids(got.rejected), ids(got.waiting)], [['new', 'paid', 'old', 'undated'], ['no2', 'no1'], ['odd', 'wait', 'blank']]);
    assert.deepEqual(given, was, 'the app\'s own list is not sorted in place');
    assert.deepEqual(ids(claimListsOf([claim('u1', 'paid', undefined), claim('d', 'approved', at(2020, 1, 1)), claim('u2', 'approved', 'soon')]).approved), ['d', 'u1', 'u2'], 'a date it cannot read is last, never first');
    for (const v of [null, undefined, {}, []]) assert.deepEqual(claimListsOf(v), { waiting: [], approved: [], rejected: [] });
});

test('SB2 PRESSED: two buttons at the card\'s foot, each with its count; one opens its list newest first, the other swaps it, a second press shuts it; waiting claims alone above', () => {
    for (const isMobile of [false, true]) {
        const st = home({ claims: SIX, isMobile });
        assert.deepEqual([st.screen.textOf(st.button('Approved')), st.screen.textOf(st.button('Rejected')), st.list()], ['Approved (3)', 'Rejected (2)', null], 'shut as the card opens');
        const t = st.screen.text();
        assert.ok(t.includes('S-wait') && !/S-(old|new|paid|no1|no2)/.test(t), 'My claims: the waiting one alone — the rest under the buttons');
        assert.ok(t.indexOf('S-wait') < t.indexOf('Approved (3)'), 'the buttons stand at the foot');
        st.press('Approved');
        assert.deepEqual([st.ids(), st.button('Approved').props['aria-expanded'], st.button('Rejected').props['aria-expanded']], [['new', 'paid', 'old'], true, false]);
        assert.notEqual(st.button('Approved').props.style.background, st.button('Rejected').props.style.background, 'the pressed one is marked');
        st.press('Rejected');
        assert.deepEqual(st.ids(), ['no2', 'no1']);
        st.press('Rejected');
        assert.equal(st.list(), null, 'a second press shuts it');
    }
});

test('SB2 PRESSED: an empty list says so; no SPIFF and no claim draws no card; claims alone draw it; another org\'s card opens shut', () => {
    const st = home({ claims: [] });
    st.press('Approved');
    assert.equal(st.list(), 'No approved claims yet.');
    st.press('Rejected');
    assert.equal(st.list(), 'No rejected claims.');
    assert.ok(!st.screen.text().includes('My claims'));
    st.org = 'org_b'; st.screen.settle();
    assert.equal(st.list(), null, 'the last org\'s open list is not carried to the next');
    assert.ok(!home({ spiffs: [] }).screen.text().includes('Approved ('));
    assert.equal(home({ spiffs: [], claims: SIX }).button('Rejected').props.disabled, undefined);
});

test('SB3 DRAWN: a claim reads its SPIFF and its deal in full, its figure, its status and the day it was filed', () => {
    const long = 'A SPIFF name far longer than the card is wide, to the very end';
    const st = home({ claims: [claim('p', 'paid', at(2026, 2, 5), { spiffName: long, amount: '1250.00' }), claim('m', 'approved', null, { spiffType: 'multiplier', multiplier: '2.000', opportunityName: '', account: 'Acme' }), claim('w', 'on hold', at(2026, 1, 2))] });
    st.press('Approved');
    const t = st.list();
    assert.ok(t.includes(`${long} · D-p`) && t.includes('$1,250') && t.includes('Paid') && t.includes('Filed Feb 5, 2026'), t);
    assert.ok(t.includes('S-m · Acme') && t.includes('2.000×') && t.includes('Approved') && t.includes('No filing date'), t);
    assert.ok(st.screen.text().includes('on hold'), 'a status no rule knows is drawn as itself, never hidden');
    const cut = st.screen.all((n) => n.type === 'span' && n.props.style?.textOverflow === 'ellipsis' && /S-|SPIFF name/.test(st.screen.textOf(n)));
    assert.equal(cut.length, 0, 'REGRESSION: a claim\'s names cut to one line (Jeff\'s picture)');
});

test('SB4 DRAWN: claims that were not read are said as that — no list, no buttons, no count', () => {
    const st = home({ claims: SIX, loads: { ...READ, spiffClaims: { read: false, error: 'The server returned 500.' } } });
    const t = st.screen.text();
    assert.ok(/could not be loaded/.test(t));
    assert.ok(!/Approved \(|Rejected \(|My claims|S-wait/.test(t), `REGRESSION: a list never read drawn as one: ${t}`);
});

// ── A held Save ──────────────────────────────────────────────────────────────────────────────────────

const railCtx = (more) => ({
    accounts: [], contacts: [], setAccounts: none, setContacts: none, loadAccounts: none, addAudit: none, settings: { users: [KAREN] }, opportunities: [], setOpportunities: none, activities: [], tasks: [],
    accountRailId: null, setAccountRailId: none, accountRailMode: 'view', setAccountRailMode: none, contactRailId: null, setContactRailId: none, contactRailMode: 'view', setContactRailMode: none,
    newContactSeed: null, setNewContactSeed: none, setMadeContact: none, railStack: [], setRailStack: none, showActivityModal: false, setShowActivityModal: none, setActivityInitialContext: none, setViewingActivity: none, setEditingActivity: none,
    handleSaveAccount: none, handleSaveContact: none, accountModalError: null, setAccountModalError: none, accountModalSaving: false, contactModalError: null, setContactModalError: none, contactModalSaving: false,
    setTaskRailId: none, setTaskRailMode: none, setEditingTask: none, handleAddActivity: none, escapeBlocked: () => false, openMeetingPrep: none, getSubAccounts: () => [],
    myProfile: KAREN, myIdHere: 'usr_k', activeOrgId: 'org_a', canSeeAll: true, loads: READ, userRole: 'Admin', ...more });

test('SB5 DRAWN: Save on the account and contact rails is greyed while the record is held, and as it was while it is not', () => {
    const { AccountRail, ContactRail, AppProvider } = app();
    const ACC = { id: 'a1', orgId: 'org_a', name: 'Acme', accountTier: 'account', ownerId: 'usr_k', accountOwner: 'Karen Rep', customerTypes: [] };
    const CON = { id: 'c1', orgId: 'org_a', firstName: 'Cara', lastName: 'Lee', company: '', ownerId: 'usr_k' };
    for (const [Rail, list, id, row] of [[AccountRail, 'accounts', 'accountRail', ACC], [ContactRail, 'contacts', 'contactRail', CON]]) {
        page();
        const st = { rows: [row] };
        const screen = mount(() => createElement(AppProvider, { value: railCtx({ [list]: st.rows, [`${id}Id`]: row.id, [`${id}Mode`]: 'edit' }) }, createElement(Rail)));
        const save = () => { const b = screen.button('Save Changes'); return [!!b.props.disabled, b.props.style.opacity, b.props.style.cursor]; };
        assert.deepEqual(save(), [false, 1, 'pointer'], list);
        st.rows = [];   // it left the list while it was being edited: held
        screen.settle();
        assert.deepEqual(save(), [true, 0.5, 'not-allowed'], `REGRESSION: ${list}: a Save that takes no press drawn as one that does`);
    }
});

// In-flight reasons: the button's own words or its neighbours' say what is out, and it comes back by itself.
const IN_FLIGHT = /\b(busy|saving|importing|logging|confirming|loading|distributing|checkingDup|docsOut|creating|sending|\w+(Saving|Busy|Loading))\b|=== 'saving'/;
const offReasonsUnsaid = (src, file) => {
    const out = [];
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
    const names = (n, to = new Set()) => {
        if (!n || typeof n !== 'object') return to;
        if (Array.isArray(n)) { n.forEach((x) => names(x, to)); return to; }
        if (n.type === 'Identifier' || n.type === 'JSXIdentifier') to.add(n.name);
        for (const k of Object.keys(n)) if (k !== 'loc') names(n[k], to);
        return to;
    };
    const reasons = (e) => (e.type === 'LogicalExpression' && e.operator === '||' ? [...reasons(e.left), ...reasons(e.right)] : [e]);
    const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) { n.forEach(walk); return; }
        if (n.type === 'JSXOpeningElement' && n.name.name === 'button') {
            const attr = (k) => n.attributes.find((a) => a.name?.name === k)?.value;
            const off = attr('disabled')?.expression, drawn = names(attr('style'));
            for (const r of off ? reasons(off) : []) {
                const text = src.slice(r.start, r.end);
                if (!IN_FLIGHT.test(text) && ![...names(r)].every((x) => drawn.has(x))) out.push(`${file}:${n.loc.start.line} ${text}`);
            }
        }
        for (const k of Object.keys(n)) if (k !== 'loc') walk(n[k]);
    };
    walk(ast.program);
    return out;
};

test('SB6 THE GUARD: a button off for a standing reason is drawn so — its style reads the reason', () => {
    const bad = (style, off = 'saving || held') => offReasonsUnsaid(`const A = () => <button disabled={${off}} style={{ cursor: ${style} }}>Save</button>;`, 'x').length;
    assert.deepEqual([bad("saving ? 'default' : 'pointer'"), bad("held ? 'default' : 'pointer'"), bad("'pointer'", 'rows.length === 0'), bad("'pointer'", 'saving')], [1, 0, 1, 0], 'the walk itself');
    assert.deepEqual([bad("typed.trim() ? 'pointer' : 'default'", 'items.includes(typed.trim())'), bad("'pointer'", 'held(moving.from).open === 0')], [1, 1], 'a reason half drawn; one that only names a move');
    const files = [];
    const list = (d) => readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? list(`${d}/${e.name}`) : e.name.endsWith('.jsx') && files.push(`${d}/${e.name}`)));
    list(`${ROOT}src`);
    assert.ok(files.length > 100, `${files.length} files read`);
    assert.deepEqual(files.flatMap((f) => offReasonsUnsaid(readFileSync(f, 'utf8'), f.slice(ROOT.length))), [], 'REGRESSION: a button that takes no press looks as if it would — draw the reason (opacity, cursor)');
});

// ── The picker under a refusal ───────────────────────────────────────────────────────────────────────

const NAME_WORDS = "An account of this name exists that you can't open — ask an Admin.";
test('SB7 PRESSED: a refused Create shuts the picker\'s list, so the words under the field are seen; a taken name the member may open keeps it; a name typed since keeps its own; a press on the field opens it again', async () => {
    const { AccountPicker, AppProvider, setRequestOrg } = app();
    const answer = (status, body) => ({ ok: status < 300, status, statusText: '', json: async () => body });
    const run = async (reply, during) => {
        page(); setRequestOrg('org_a');
        const st = { value: 'Ineos', errors: [] };
        globalThis.fetch = async () => { during?.(st); return reply(); };
        const screen = st.screen = mount(() => createElement(AppProvider, { value: { accounts: [], setAccounts: none, loadAccounts: none, addAudit: none, settings: { users: [] }, myIdHere: 'usr_k', activeOrgId: 'org_a', currentUser: 'x', userRole: 'User' } },
            createElement(AccountPicker, { value: st.value, allowCreate: true, onChange: (v) => { st.value = v; }, onSelectAccount: none, onError: (e) => st.errors.push(e) })));
        const creates = () => screen.all((n) => n.props?.onClick && /as a new account/.test(screen.textOf(n)));
        const field = () => screen.one((n) => n.type === 'input', 'the field');
        screen.type(field(), 'Ineos');
        assert.ok(creates().length > 0, 'the list is open');
        screen.press(creates().at(-1));
        await settled(screen.turns(6));
        assert.ok(st.errors.at(-1), 'the refusal reached the host');
        const shut = creates().length === 0;
        screen.press(field());
        return [shut, creates().length > 0];
    };
    assert.deepEqual(await run(() => answer(409, { error: NAME_WORDS, code: 'nameTaken', field: 'name' })), [true, true], 'REGRESSION: the refusal said under the open list');
    assert.deepEqual(await run(() => answer(400, { error: 'No.' })), [true, true]);
    assert.deepEqual(await run(() => { throw new TypeError('Failed to fetch'); }), [true, true], 'an answer that never came');
    assert.deepEqual(await run(() => answer(409, { error: 'Open it.', code: 'nameTaken', field: 'name', id: 'a9' })), [false, true], 'the account it names is offered as a row');
    assert.deepEqual(await run(() => answer(400, { error: 'No.' }), (st) => { st.value = 'Ineos Two'; st.screen.settle(); }), [false, true], 'typed on since: the list is for the new name');
});

test('SB9 PRESSED: a refusal in a rail is brought into view each time it is said, the same words again too — a refused Create in Log Activity and on a contact, an account renamed to a name that is taken', async () => {
    const { AccountRail, ContactRail, ActivityRail, AppProvider, setRequestOrg } = app();
    globalThis.fetch = async () => ({ ok: false, status: 409, statusText: '', json: async () => ({ error: NAME_WORDS, code: 'nameTaken', field: 'name' }) });
    const over = (Rail, ctx) => {
        page(); setRequestOrg('org_a');
        const seen = [];
        const screen = mount(() => createElement(AppProvider, { value: railCtx(ctx) }, createElement(Rail)), { nodeOf: () => ({ scrollIntoView: (o) => seen.push(o.block), contains: () => false, focus() {}, getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }), children: [], scrollTop: 0 }) });
        return { screen, seen };
    };
    const refuseCreate = async ({ screen, seen }, field) => {
        for (const times of [1, 2]) {
            screen.type(field(), 'Ineos');
            screen.press(screen.all((n) => n.props?.onClick && /as a new account/.test(screen.textOf(n))).at(-1));
            await settled(screen.turns(6));
            assert.ok(screen.text().includes(NAME_WORDS));
            assert.equal(seen.length, times, 'REGRESSION: the words stood above the part of the rail in view');
        }
    };
    const con = over(ContactRail, { contacts: [{ id: 'c1', orgId: 'org_a', firstName: 'Cara', lastName: 'Lee', company: '', ownerId: 'usr_k' }], contactRailId: 'c1', contactRailMode: 'edit' });
    await refuseCreate(con, () => con.screen.one((n) => n.type === 'input' && n.props.placeholder === 'Type to search accounts…', 'Company'));
    const log = over(ActivityRail, { showActivityModal: true, setActivities: none, editingActivity: null, activityInitialContext: null, activityModalError: null, setActivityModalError: none, activityModalSaving: false, handleSaveActivity: none });
    await refuseCreate(log, () => log.screen.one((n) => n.type === 'input' && n.props.placeholder === 'Type company name…', 'Company'));
    const acc = over(AccountRail, { accounts: [{ id: 'a1', orgId: 'org_a', name: 'Acme', accountTier: 'account', ownerId: 'usr_k', customerTypes: [] }, { id: 'a2', orgId: 'org_a', name: 'Beta', accountTier: 'account', ownerId: 'usr_k' }], accountRailId: 'a1', accountRailMode: 'edit' });
    acc.screen.type(acc.screen.field('Account Name *'), 'beta');
    for (const times of [1, 2]) {
        acc.screen.press(acc.screen.button('Save Changes'));
        await settled(acc.screen.turns(4));
        assert.ok(acc.screen.text().includes('An account named “Beta” already exists'));
        assert.equal(acc.seen.length, times);
    }
});

// ── Distribute Leads ─────────────────────────────────────────────────────────────────────────────────

test('SB8 DRAWN: Distribute Leads counts for a Sales Rep her own leads alone — no other rep as a load of 0 — and for an Admin every rep', () => {
    const { LeadsTab, AppProvider, setRequestOrg } = app();
    const lead = (id, ownerId) => ({ id, orgId: 'org_a', firstName: id, lastName: 'Lead', company: 'Co', title: '', score: 50, status: 'New', ownerId, assignedTo: null, estimatedARR: 1 });
    const bars = [];
    const draw = (role, me) => {
        page(); localStorage.setItem('tab:leads:subTab', 'triage'); localStorage.setItem('tab:leads:scope', 'all');
        setRequestOrg('org_a');
        globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ leadRequests: [] }) });
        const screen = mount(() => createElement(AppProvider, { value: {
            leads: [lead('one', 'usr_k'), lead('two', 'usr_k'), lead('pool', null)], setLeads: none, settings: { users: [KAREN, RITA] }, currentUser: 'x', myIdHere: me, activeOrgId: 'org_a', userRole: role, canSeeAll: role === 'Admin' || role === 'Manager',
            visibleAllPipelines: [], showConfirm: none, exportToCSV: none, setEditingOpp: none, setShowModal: none, setNewDealSeed: none, setEditingActivity: none, setShowActivityModal: none, setActivityInitialContext: none, setActiveTab: none,
            setShowLeadImportModal: none, showLeadModal: false, setShowLeadModal: none, setPressNotices: none } }, createElement(LeadsTab)), { nodeOf: () => ({ offsetWidth: 200, offsetHeight: 200, contains: () => false }) });
        const boxes = screen.all((n) => n.type === 'div' && screen.textOf(n).startsWith('Distribute Leads'));
        bars.push(screen.all((n) => n.type === 'div' && n.props.style?.width === 44, [boxes[0]]).length);
        return screen.textOf(boxes[0]);
    };
    const hers = draw('User', 'usr_k');
    assert.match(hers, /1 unassigned/);
    assert.match(hers, /Karen Rep 2/);
    assert.ok(!hers.includes('Rita'), `REGRESSION: a rep whose leads were withheld drawn with 0 — ${hers}`);
    assert.equal(bars.pop(), 0, 'one row has no other load to be scaled to: no bar, never a full one');
    const none_ = draw('ReadOnly', 'usr_v');
    assert.ok(!/Rita|Karen/.test(none_) && /1 unassigned/.test(none_), none_);
    for (const role of ['Admin', 'Manager', 'Dispatcher']) assert.match(draw(role, 'usr_j'), /Rita Rep 0.*Karen Rep 2/, `${role} reads every lead`);
});
