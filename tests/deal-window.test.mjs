// tests/deal-window.test.mjs
//
// State §0.372, guide §18b186 — the deal window's fixes and its stale save (the batch plan's step 34; Jeff, Q9: "Send only
// what changed"; 19 Dec: "Make it work", "Company's own list", "Save it").
//
// An edit sent every field but the links, the dates and the stage from the copy the window opened on, so a save of one
// field put back what a colleague had changed in the others. The window also opened wider than a small screen; dropped an
// activity typed in its History tab when another tab was picked; opened nothing on '+ New Contact'; refused a deal linked by
// id whose stored account text is empty; cut a typed probability to one it had not been given; offered a lost reason that
// nothing read, and eight of its own in place of the org's; and read a throw after a landed save as a save that failed.
//
// Since §0.386 (Jeff, 21 Dec: "Yes, ask for a reason", "Cancel puts it back", "These eight", "Reason only", "Ask and offer
// SPIFF") a move to Closed Won asks why before anything is sent, as a move to Closed Lost does: DW21-DW23.
import { test } from 'node:test';
import { ESCAPE_ORDER } from '../src/utils/escapeOrder.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { untouchedFields } from '../src/utils/dealForm.js';
import { DEFAULT_LOST_REASONS, DEFAULT_WON_REASONS, lostReasonsOf, wonReasonsOf, heldReason, movesIntoWon } from '../src/utils/closeReasons.js';
import { leaveOut, LEFT_OUT, sentBody, shownRow } from '../src/utils/leaveOut.js';
import { dealBody } from '../src/utils/dealNotes.js';
import { failureWords, heardRefusal, landedBefore, maybeSaid, writeRefusal } from '../src/utils/refusalWords.js';
import { PROBABILITY_REFUSED } from '../src/utils/dealProbability.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let built;
const app = () => (built ??= bundleOf(`export { default as DealWindow } from './src/components/modals/OpportunityModal.jsx';
    export { default as LostDialog } from './src/components/modals/LostReasonModal.jsx';
    export { default as WonDialog } from './src/components/modals/WonReasonModal.jsx';
    export { default as ContactRail } from './src/components/rails/ContactRail.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { fitsScreen, keptOnScreen, useDraggable, useResizable } from './src/hooks/useDraggable.js';`));

const RAE = { id: 'usr_r', name: 'Rae Rep', userType: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_r' };
const ACME = { id: 'acc_1', name: 'Acme', orgId: 'org_a' };
const DANA = { id: 'con_1', firstName: 'Dana', lastName: 'Diaz', title: 'CFO', orgId: 'org_a', accountId: 'acc_1', company: 'Acme' };
const DEAL = Object.freeze({ id: 'd1', orgId: 'org_a', opportunityName: 'Renewal', account: 'Acme', accountId: 'acc_1', site: '', stage: 'Proposal', probability: 50, arr: '1000', implementationCost: '0',
    ownerId: 'usr_r', salesRep: 'Rae Rep', forecastedCloseDate: '2026-12-31', pipelineId: 'default', nextSteps: 'Call', notes: 'n', products: '', unionized: null, contacts: '', contactIds: [], painPoints: '', stageHistory: [], comments: [] });
const SETTINGS = { users: [RAE], funnelStages: [{ name: 'Proposal', weight: 50 }, { name: 'Verbal', weight: 80 }], painPoints: [], reasonsLost: ['Too dear', 'Went quiet'], reasonsWon: ['Best fit'], products: [] };

const READ = Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'settings', 'profile'].map((n) => [n, { read: true, error: false }]));

// The window over its deal, as ModalLayer opens it. `answer`: what the save hands back; `over`: props changed as it stands.
const open = (deal = DEAL, { settings = SETTINGS, answer, size, ctx: withCtx = {}, ...more } = {}) => {
    const pg = page(size);
    const { DealWindow, AppProvider } = app();
    const st = { saves: [], asked: [], taken: 0, closed: 0, props: {}, pg, confirms: [] };
    const ctx = { settings, userRole: 'Admin', canSeeAll: true, myIdHere: 'usr_r', activeOrgId: 'org_a', escapeBlocked: () => false, opportunities: [], visibleAllPipelines: deal ? [deal] : [], accounts: [ACME], contacts: [DANA], tasks: [], activities: [],
        isMobile: false, currentUser: 'Rae Rep', loads: READ, openMeetingPrep() {}, setOpportunities() {}, showConfirm: (words) => { st.confirms.push(words); }, setAccounts: (f) => { ctx.accounts = f(ctx.accounts); }, ...withCtx };   // a record's window opens once its lists were read
    st.screen = mount(() => createElement(AppProvider, { value: ctx }, createElement(DealWindow, { opportunity: deal, settings, accounts: ctx.accounts, contacts: [DANA], pipelines: [{ id: 'default', name: 'Sales' }], activePipelineId: 'default',
        activities: [], tasks: [], currentUser: 'Rae Rep', onClose: () => { st.closed++; }, onSave: (f) => { st.saves.push(f); return answer?.(st.saves.length); },
        onNewContact: (s) => st.asked.push(s), onMadeContactTaken: () => { st.taken++; st.props = { ...st.props, madeContact: null }; }, onSaveActivity: async () => ({ ok: true }), ...more, ...st.props })));
    return st;
};
const bodyOf = (form) => { const { id, ...body } = dealBody(sentBody(form)); return body; };   // what the save puts in its request

// ── Send only what changed ───────────────────────────────────────────────────

test('DW1 an edit sends the fields changed and no other: next steps a colleague wrote since stand', async () => {
    const st = open();
    st.screen.type(st.screen.field('Next Steps'), 'Send the quote');
    st.screen.submit();
    assert.deepEqual(bodyOf(st.saves[0]), { nextSteps: 'Send the quote' }, 'REGRESSION: every other field sent from the copy the window opened on');
    st.screen.type(st.screen.field('Revenue ($)'), '2500');
    st.screen.submit();
    assert.deepEqual(bodyOf(st.saves[1]), { nextSteps: 'Send the quote', arr: 2500 });
    // Typed and put back: nothing to send.
    const back = open();
    back.screen.type(back.screen.field('Revenue ($)'), '7'); back.screen.type(back.screen.field('Revenue ($)'), '1000');
    back.screen.submit();
    assert.deepEqual(bodyOf(back.saves[0]), {});
});

test('DW1 a save whose answer proved nothing: its field, put back to what the window opened with, is sent again; after a refusal in words it is not', async () => {
    const st = open(DEAL, { answer: async (n) => (n === 1 ? { unproven: true } : undefined) });
    st.screen.type(st.screen.field('Next Steps'), 'Typed wrong'); st.screen.submit();
    await settled(st.screen.turns());
    st.screen.type(st.screen.field('Next Steps'), 'Call'); st.screen.submit();
    assert.deepEqual(bodyOf(st.saves[1]), { nextSteps: 'Call' }, 'REGRESSION: the first save may have landed, and its words stood');
    const heard = open(DEAL, { answer: async () => undefined });
    heard.screen.type(heard.screen.field('Next Steps'), 'x'); heard.screen.submit();
    await settled(heard.screen.turns());
    heard.screen.type(heard.screen.field('Next Steps'), 'Call'); heard.screen.submit();
    assert.deepEqual(bodyOf(heard.saves[1]), {});
});

test('DW1 the Sales Rep too: picked, lost to an answer that proved nothing and put back, they are sent with the owner the window opened on', async () => {
    const SAM = { id: 'usr_s', name: 'Sam Seller', userType: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_s' };
    const st = open(DEAL, { settings: { ...SETTINGS, users: [RAE, SAM] }, answer: async (n) => (n === 1 ? { unproven: true } : undefined) });
    const pick = () => st.screen.one((n) => n.type === 'select' && n.children.some((c) => c.props?.value === 'usr_s'), 'Sales Rep');
    st.screen.type(pick(), 'usr_s'); st.screen.submit();
    assert.deepEqual(bodyOf(st.saves[0]), { ownerId: 'usr_s', fromOwnerId: 'usr_r' });
    await settled(st.screen.turns());
    st.screen.type(pick(), 'usr_r'); st.screen.submit();
    assert.deepEqual(bodyOf(st.saves[1]), { ownerId: 'usr_r', fromOwnerId: 'usr_r' }, 'REGRESSION: the deal stayed with the member un-picked');
});

test('§0.373 a convert\'s company no saved account has offers Create as the window opens; a new deal\'s typed one only once the field is open', () => {
    const offered = (seed) => /Create “Lane Co” as a new account/.test(open(null, { seed }).screen.text());
    assert.deepEqual([offered({ account: 'Lane Co', fromLeadId: 'lead_1' }), offered({ account: 'Lane Co' }), offered({ account: 'Acme', fromLeadId: 'lead_1' })], [true, false, false]);
});

test('§0.373 an account made of the name typed keeps the Site Name typed for it, before the press or while it is out; a new deal\'s too', async () => {
    app().setRequestOrg('org_a');
    for (const when of ['before', 'while']) {
        let free; const held = new Promise((r) => { free = r; });
        const st = open(null, { seed: { account: 'Lane Co', fromLeadId: 'lead_1' } });
        globalThis.fetch = async (u, o) => { await held; return { ok: true, status: 201, json: async () => ({ account: { ...JSON.parse(o.body), orgId: 'org_a' } }) }; };
        if (when === 'before') st.screen.type(st.screen.field('Site Name'), 'Baton Rouge');
        st.screen.press(st.screen.one((n) => n.type === 'button' && /as a new account/.test(st.screen.textOf(n))));
        if (when === 'while') st.screen.type(st.screen.field('Site Name'), 'Baton Rouge');
        free(); await settled(st.screen.turns(12));
        assert.ok(!/as a new account/.test(st.screen.text()) && !/Creating…/.test(st.screen.text()), 'made, and the deal\'s');
        assert.equal(st.screen.field('Site Name').props.value, 'Baton Rouge', `REGRESSION: typed ${when} the press, wiped unsaid`);
    }
    // Another account picked while the Create is out: the pick stands, its own site with it.
    let free; const held = new Promise((r) => { free = r; });
    const st = open(null, { seed: { account: 'Lane Co', fromLeadId: 'lead_1' } });
    globalThis.fetch = async (u, o) => { await held; return { ok: true, status: 201, json: async () => ({ account: { ...JSON.parse(o.body), orgId: 'org_a' } }) }; };
    st.screen.press(st.screen.one((n) => n.type === 'button' && /as a new account/.test(st.screen.textOf(n))));
    st.screen.type(st.screen.field('Account *'), 'Acme'); st.screen.type(st.screen.field('Site Name'), 'Acme Yard');
    free(); await settled(st.screen.turns(12));
    assert.deepEqual([st.screen.field('Account *').props.value, st.screen.field('Site Name').props.value], ['Acme', 'Acme Yard'], 'REGRESSION: a late Create took the field from the account picked since, its site left on the new one');
});

test('DW1 a new deal sends its whole form', () => {
    const st = open(null);
    st.screen.type(st.screen.field('Next Steps'), 'Call');
    assert.deepEqual(untouchedFields({}, {}), []);
    st.screen.submit();
    assert.equal(st.saves.length, 0, 'asked for its name and account first');
    assert.ok(st.screen.text().includes('Opportunity name is required') && st.screen.text().includes('Account name is required'));
    assert.ok(st.screen.text().includes('Please check the fields marked above before saving.'));
});

test('DW1 the rule: one value however it is held; what the window or the save decides is never named', () => {
    assert.deepEqual(untouchedFields({ arr: 100, implementationCost: 0, notes: '', a: { x: 1 }, b: [1] }, { arr: '100', implementationCost: '', notes: null, a: { x: 1 }, b: [1, 2] }), ['arr', 'implementationCost', 'notes', 'a']);
    assert.deepEqual(untouchedFields({ rev: [{ name: 'Pro', amount: 1 }] }, { rev: [{ name: 'Pro', amount: 2 }] }), [], 'REGRESSION: a product\'s revenue changed and was left out');
    const theirs = ['id', 'account', 'accountId', 'site', 'contacts', 'contactIds', 'forecastedCloseDate', 'closeQuarter', 'pipelineId', 'stage', 'probability', 'forecastCategory', 'ownerId', 'salesRep', 'stageHistory', 'closeDateHistory', 'comments', 'createdDate', 'stageChangedDate', 'closeDateMovedOn', 'wonDate', 'lostDate'];
    assert.deepEqual(untouchedFields({}, Object.fromEntries(theirs.map((k) => [k, undefined]))), [], 'REGRESSION: a close pressed in the window would lose its own date');
});

// ── The window ───────────────────────────────────────────────────────────────

test('DW2 the window is never wider or taller than the screen, follows it, and takes its size back', () => {
    const st = open(DEAL, { size: { innerWidth: 1024, innerHeight: 700 } });
    const box = () => { const b = st.screen.all((n) => n.type === 'div' && n.props.style?.width && n.props.style?.height && n.props.style?.position === 'fixed' && n.props.style?.overflow === 'hidden')[0].props.style; return [b.width, b.height]; };
    assert.deepEqual(box(), [1008, 684], 'REGRESSION: 1100 wide on a 1024 screen, its × past the edge');
    st.pg.size(842, 600); st.pg.fire('resize'); st.screen.redraw();
    assert.deepEqual(box(), [826, 584]);
    const header = st.screen.one((n) => n.type === 'div' && n.props.style?.minHeight === 50, 'the header');
    assert.equal(header.props.style.padding, '6px 20px 6px 12px', 'REGRESSION: the × under the corner that resizes');
    // Its tabs a row of their own there, every one drawn whole.
    const tabs = st.screen.one((n) => n.type === 'div' && n.children.some((c) => c.type === 'button' && st.screen.textOf(c) === 'Documents') && n.children.some((c) => c.type === 'button' && st.screen.textOf(c) === 'Opp'), 'the tabs');
    assert.deepEqual([tabs.props.style.flexWrap, tabs.props.style.flex, tabs.props.style.overflowX], ['wrap', '1 0 100%', undefined], 'REGRESSION: a strip no touch could scroll');
    assert.equal(st.screen.all((n) => n.type?.name === undefined && n.props.style?.width === 340).length, 1, 'its right side still drawn');
    st.pg.size(1600, 1000); st.pg.fire('resize'); st.screen.redraw();
    assert.deepEqual(box(), [1100, 780]);
});

test('DW2 where a window stands when the screen changes: moved in as far as it fits, its header never above the top', () => {
    const { fitsScreen, keptOnScreen } = app(), S = { innerWidth: 1000, innerHeight: 600 };
    assert.deepEqual(fitsScreen({ w: 400, h: 300 }, S), { w: 400, h: 300 });
    assert.deepEqual(fitsScreen({ w: 4000, h: 3000 }, S), { w: 984, h: 584 });
    assert.deepEqual(fitsScreen({ w: 400, h: 300 }, {}), { w: 400, h: 300 }, 'no size to read');
    assert.deepEqual(keptOnScreen({ x: 100, y: 50 }, { w: 400, h: 300 }, S), { x: 100, y: 50 });
    assert.deepEqual(keptOnScreen({ x: 900, y: 500 }, { w: 400, h: 300 }, S), { x: 592, y: 292 });
    assert.deepEqual(keptOnScreen({ x: 150, y: -40 }, { w: 1100, h: 780 }, S), { x: 8, y: 8 });
});

// The two window hooks over a box of its own: what a real window's element answers is its size.
const framed = (w, h, screenSize) => {
    const pg = page(screenSize), { useDraggable, useResizable } = app(), st = { pg };
    function Frame() { st.drag = useDraggable(); st.size = useResizable(w, h, 300, 200); st.drag.containerRef.current ??= { addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ width: st.size.size.w, height: st.size.size.h }) }; Object.assign(st.drag.containerRef.current, { offsetWidth: st.size.size.w, offsetHeight: st.size.size.h }); return null; }
    st.screen = mount(() => createElement(Frame));
    st.at = () => [st.drag.dragContainerStyle.left, st.drag.dragContainerStyle.top];
    return st;
};
const ev = (clientX, clientY) => ({ button: 0, clientX, clientY, target: { closest: () => null }, preventDefault() {}, stopPropagation() {} });

test('DW2 a window near the edge is moved in when the screen shrinks, not while it is being dragged', async () => {
    const st = framed(600, 400, { innerWidth: 1400, innerHeight: 900 });
    await settled(st.screen.turns());
    assert.deepEqual(st.at(), [400, 250], 'centred');
    st.drag.dragHandleProps.onMouseDown(ev(500, 260)); st.pg.fire('mousemove', ev(800, 360)); st.screen.settle();
    st.pg.size(900, 700); st.pg.fire('resize'); st.screen.settle();
    assert.deepEqual(st.at(), [700, 350], 'in the hand: where the hand has it');
    st.pg.fire('mouseup', ev(800, 360)); st.pg.fire('resize'); st.screen.settle();
    assert.deepEqual(st.at(), [292, 292], 'REGRESSION: its right side past the edge of the smaller screen');
});

test('DW2 a window sized by hand: from the size drawn, never past the screen, and no bigger than asked when the screen grows', () => {
    const st = framed(1100, 700, { innerWidth: 842, innerHeight: 900 });
    const pull = (dx) => { st.size.getResizeHandleProps('e').onMouseDown(ev(100, 100)); st.pg.fire('mousemove', ev(100 + dx, 100)); st.pg.fire('mouseup', ev(100 + dx, 100)); st.screen.settle(); return st.size.size.w; };
    assert.equal(st.size.size.w, 826);
    st.pg.size(800, 900); st.pg.fire('resize'); st.screen.settle();
    assert.equal(pull(-20), 764, 'REGRESSION: pulled from the size it had before the screen changed, so the corner did nothing');
    assert.equal(pull(5000), 784);
    st.pg.size(3000, 900); st.pg.fire('resize'); st.screen.settle();
    assert.equal(st.size.size.w, 784);
    st.screen.unmount();
    assert.equal(st.pg.listening('resize'), 0, 'a closed window listens to nothing');
});

test('DW3 an activity typed in the History tab is there when the tab is picked again, and the deal\'s Save stops at it', () => {
    const st = open();
    const tab = (name) => st.screen.press(st.screen.one((n) => n.type === 'button' && st.screen.textOf(n).startsWith(name), name));
    tab('History');
    st.screen.press(st.screen.button('Log Activity'));
    st.screen.type(st.screen.field('Notes'), 'Spoke to Dana');
    tab('Contacts'); tab('History');
    assert.equal(st.screen.field('Notes').props.value, 'Spoke to Dana', 'REGRESSION: dropped, with nothing said');
    tab('Opp'); st.screen.submit();
    assert.equal(st.saves.length, 0, 'REGRESSION: the landed save closes the window, the activity with it');
    assert.ok(st.screen.text().includes('This activity is not saved yet — save it or cancel it, then save the deal.'));
    st.screen.press(st.screen.all((n) => n.type === 'button' && st.screen.textOf(n) === 'Cancel')[0]);
    tab('Opp'); st.screen.submit();
    assert.equal(st.saves.length, 1);
});

test('DW4 a probability typed is kept as typed and said when it is no whole number from 0 to 100; a valid one goes as a number', () => {
    const st = open(), box = () => st.screen.one((n) => n.type === 'input' && n.props.max === '100', 'probability');
    for (const typed of ['150', '12.5', '-3']) {
        st.screen.type(box(), typed);
        assert.equal(box().props.value, typed, 'REGRESSION: cut to one the rep did not type');
        st.screen.submit();
        assert.equal(st.saves.length, 0);
        assert.ok(st.screen.text().includes(PROBABILITY_REFUSED), typed);
    }
    st.screen.type(box(), '65'); st.screen.submit();
    assert.deepEqual(bodyOf(st.saves[0]), { probability: 65 });
    const held = open({ ...DEAL, probability: 150 });   // stored before the rule: never asked of a save that leaves it alone
    held.screen.type(held.screen.field('Next Steps'), 'x'); held.screen.submit();
    assert.deepEqual(held.saves.map(bodyOf), [{ nextSteps: 'x' }]);
    assert.ok(read('src/components/modals/OpportunityModal.jsx').includes('<form id="opp-form" noValidate onSubmit={handleSubmit}>'), "the browser's own bubble would stop the press before the words");
});

test('DW5 a deal linked by id whose account text is empty saves untouched, its link as it stands; one with no account is still asked for it', () => {
    const st = open({ ...DEAL, account: '', accountId: 'acc_hidden' });
    st.screen.type(st.screen.field('Next Steps'), 'x'); st.screen.submit();
    assert.deepEqual(st.saves.map(bodyOf), [{ nextSteps: 'x' }], 'REGRESSION: "Account name is required" on a deal that has one');
    const none = open({ ...DEAL, account: '', accountId: null });
    none.screen.submit();
    assert.equal(none.saves.length, 0);
    assert.ok(none.screen.text().includes('Account name is required'));
});

// ── + New Contact ────────────────────────────────────────────────────────────

const addContact = (st, name) => { const box = st.screen.one((n) => n.type === 'input' && /contact/i.test(n.props.placeholder || ''), 'contact search'); st.screen.type(box, name); st.screen.press(st.screen.one((n) => n.type === 'div' && n.props.onClick && st.screen.textOf(n) === '+ New Contact', '+ New Contact')); };

test('DW6 + New Contact asks for a contact of the name typed, for this deal; the one made is put on it, once, by id', () => {
    const st = open();
    addContact(st, ' Mary  Ann Smith');
    assert.deepEqual(st.asked, [{ firstName: 'Mary', lastName: 'Ann Smith', forDeal: 'd1' }], 'REGRESSION: the press opened nothing');
    st.props = { madeContact: { forDeal: 'd1', contact: { id: 'con_9', firstName: 'Mary', lastName: 'Smith', title: 'COO' } } };
    st.screen.settle();
    assert.equal(st.taken, 1);
    st.screen.submit();
    assert.deepEqual(bodyOf(st.saves[0]), { contactIds: ['con_9'], contacts: 'Mary Smith (COO)' });
    // A contact of one name is that name.
    const one = open();
    addContact(one, 'Madonna');
    assert.deepEqual(one.asked, [{ firstName: 'Madonna', lastName: '', forDeal: 'd1' }]);
    one.props = { madeContact: { forDeal: 'd1', contact: { id: 'con_8', firstName: 'Madonna', lastName: null } } };
    one.screen.settle(); one.screen.submit();
    assert.deepEqual(bodyOf(one.saves[0]), { contactIds: ['con_8'], contacts: 'Madonna' }, 'REGRESSION: "Madonna null"');
    // One with no name keeps its place: an entry for each id.
    const bare = open({ ...DEAL, contactIds: ['con_1'], contacts: 'Dana Diaz (CFO)' });
    bare.props = { madeContact: { forDeal: 'd1', contact: { id: 'con_7', firstName: null, lastName: null, title: 'CTO' } } };
    bare.screen.settle(); bare.screen.submit();
    assert.deepEqual(bodyOf(bare.saves[0]), { contactIds: ['con_1', 'con_7'], contacts: 'Dana Diaz (CFO), (no name)' });
    // One already on it is not put on twice.
    const twice = open({ ...DEAL, contactIds: ['con_1'], contacts: 'Dana Diaz (CFO)' });
    twice.props = { madeContact: { forDeal: 'd1', contact: DANA } };
    twice.screen.settle(); twice.screen.submit();
    assert.deepEqual([twice.taken, bodyOf(twice.saves[0])], [1, {}]);
    // One made for another deal is let go, and never put on this one.
    const other = open();
    other.props = { madeContact: { forDeal: 'd2', contact: { id: 'con_9', firstName: 'Mary', lastName: 'Smith' } } };
    other.screen.settle(); other.screen.submit();
    assert.deepEqual([other.taken, bodyOf(other.saves[0])], [1, {}]);
});

const rail = ({ seed, id = 'new', made = DANA } = {}) => {
    page();
    const { ContactRail, AppProvider, setRequestOrg } = app(), none = () => {};
    setRequestOrg('org_a');
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}) });   // the duplicate check: none found
    const st = { id, seed, made: [], sent: [] };
    const set = (k) => (v) => { st[k] = v; };
    const screen = mount(() => createElement(AppProvider, { value: { contacts: [DANA], accounts: [ACME], settings: SETTINGS, opportunities: [], activities: [], tasks: [], railStack: [], loads: {}, userRole: 'Admin', canSeeAll: true, myIdHere: 'usr_r', activeOrgId: 'org_a',
        contactRailId: st.id, setContactRailId: set('id'), contactRailMode: st.id === 'new' ? 'new' : 'view', setContactRailMode: none, newContactSeed: st.seed, setNewContactSeed: set('seed'), setMadeContact: (m) => st.made.push(m),
        setContactModalError: none, checkDuplicate: async () => null, escapeBlocked: () => false, visibleAllPipelines: [], setRailStack: none, setAccountRailId: none, setAccountRailMode: none,
        handleSaveContact: async (c, { setShowContactModal }) => { st.sent.push(c); st.during?.(); if (made) setShowContactModal(false); return made ? { made: { ...c, id: 'con_9' } } : undefined; } } }, createElement(ContactRail)));
    return Object.assign(st, { screen });
};
const firstName = (st) => st.screen.all((n) => n.type === 'input' && n.props.value === 'Mary').length;

test('DW6 the contact rail opens on that name, hands the contact made back for the deal, and lets the name go as it closes', async (t) => {
    const was = globalThis.fetch;
    t.after(() => { globalThis.fetch = was; });
    const st = rail({ seed: { firstName: 'Mary', lastName: 'Smith', forDeal: 'd1' } });
    assert.equal(firstName(st), 1);
    st.screen.press(st.screen.button('Create Contact'));
    await settled(st.screen.turns(8));
    assert.deepEqual([st.sent.length, st.made.map((m) => [m.forDeal, m.contact.id, m.contact.firstName])], [1, [['d1', 'con_9', 'Mary']]]);
    assert.deepEqual([st.id, st.seed], [null, null], 'the next new contact opens blank');
    const refused = rail({ seed: { firstName: 'Mary', lastName: 'Smith', forDeal: 'd1' }, made: null });
    refused.screen.press(refused.screen.button('Create Contact'));
    await settled(refused.screen.turns(8));
    assert.deepEqual([refused.made, refused.seed?.forDeal], [[], 'd1'], 'not saved: nothing for the deal, the rail still its own');
    assert.equal(firstName(rail({ seed: null })), 0, 'any other new contact');
    // "Open existing" keeps the draft for its ← Back; the rail closed, the next new contact is not that draft.
    const dup = rail({ seed: { firstName: 'Bob', lastName: 'Smith', forDeal: 'd1' } });
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ duplicates: [{ ...DANA, name: 'Dana Diaz' }] }) });
    dup.screen.press(dup.screen.button('Create Contact'));
    await settled(dup.screen.turns(8));
    dup.screen.press(dup.screen.one((n) => n.type === 'button' && /Open existing/.test(dup.screen.textOf(n)), 'Open existing'));
    assert.equal(dup.id, 'con_1');
    dup.id = null; dup.screen.settle();
    dup.id = 'new'; dup.seed = { firstName: 'Mary', lastName: 'Smith', forDeal: 'd2' }; dup.screen.settle();
    assert.equal(firstName(dup), 1, 'REGRESSION: the rail opened on Bob\'s draft, and the contact made went on the deal');
    // The org switched while the contact was being saved: nothing is handed to the org switched to.
    const gone = rail({ seed: { firstName: 'Mary', lastName: 'Smith', forDeal: 'd1' } });
    gone.during = () => app().setRequestOrg('org_b');
    gone.screen.press(gone.screen.button('Create Contact'));
    await settled(gone.screen.turns(8));
    assert.deepEqual([gone.sent.length, gone.made], [1, []]);
});

test('DW6 WIRING: the window\'s press opens the rail on the seed; the contact made is the window\'s to take', () => {
    const layer = read('src/components/layout/ModalLayer.jsx');
    assert.ok(layer.includes("onNewContact={(seed) => { setNewContactSeed(seed); setContactRailId('new'); setContactRailMode('new'); }}\n                    madeContact={madeContact}\n                    onMadeContactTaken={() => setMadeContact(null)}"));
    assert.equal(read('src/App.jsx').split('        newContactSeed, setNewContactSeed, madeContact, setMadeContact,\n').length - 1, 2, 'from the modal state, into the app context');
    assert.ok(read('src/hooks/useContacts.js').includes('return { made: data?.contact || newContact };'), 'as stored');
});

// ── Why it was won or lost ───────────────────────────────────────────────────

test('DW7 the reasons: the org\'s own list, the app\'s eight while it is empty, for a loss and since §0.386 a win; a held one the list lacks is itself', () => {
    assert.deepEqual(lostReasonsOf(SETTINGS), ['Too dear', 'Went quiet']);
    for (const none of [undefined, {}, { reasonsLost: null }, { reasonsLost: [] }, { reasonsLost: ['  ', null, { name: 'x' }] }]) assert.deepEqual(lostReasonsOf(none), [...DEFAULT_LOST_REASONS], JSON.stringify(none));
    assert.equal(DEFAULT_LOST_REASONS.length, 8);
    assert.deepEqual(wonReasonsOf({ reasonsWon: [' Best fit ', 'Best fit', ''] }), ['Best fit']);
    for (const none of [undefined, {}, { reasonsWon: null }, { reasonsWon: [] }, { reasonsWon: ['  ', null, { name: 'x' }] }]) assert.deepEqual(wonReasonsOf(none), [...DEFAULT_WON_REASONS], JSON.stringify(none));
    assert.equal(DEFAULT_WON_REASONS.length, 8, 'Jeff, 21 Dec: "These eight"');
    assert.deepEqual(wonReasonsOf(SETTINGS), ['Best fit'], 'the org\'s own, and none of the app\'s beside it');
    assert.ok(Object.isFrozen(DEFAULT_WON_REASONS) && wonReasonsOf({}) !== DEFAULT_WON_REASONS, 'a copy: no screen changes the app\'s list');
    assert.deepEqual([heldReason('Timing', ['Too dear']), heldReason('Too dear', ['Too dear']), heldReason('', ['x'])], ['Timing', '', '']);
});

test('DW7 the Closed Lost dialog offers the org\'s reasons and saves the one picked', async () => {
    page();
    const { LostDialog, AppProvider } = app(), saved = [];
    const layer = read('src/components/layout/ModalLayer.jsx');
    assert.ok(layer.includes('reasons={lostReasonsOf(settings)}'));
    const s = mount(() => createElement(AppProvider, { value: { escapeBlocked: () => false } }, createElement(LostDialog, { oppName: 'Renewal', reasons: lostReasonsOf(SETTINGS), onSave: async (c, n) => { saved.push([c, n]); return { ok: true }; }, onSkip() {}, onCancel() {} })));
    assert.equal(s.text().includes('Pricing / Budget'), false, 'REGRESSION: eight of the app\'s own in place of the list in Settings');
    s.press(s.button('Went quiet'));
    s.press(s.one((n) => n.type === 'button' && /^Save/.test(s.textOf(n)), 'Save'));
    await settled(s.turns());
    assert.deepEqual(saved, [['Went quiet', '']]);
});

// The day it was lost is the hook's to leave out where no stage is sent (tests/deal-probability.test.mjs).
const LOST = { ...DEAL, stage: 'Closed Lost', probability: 0, lostCategory: 'Timing', lostReason: 'Next year' };
test('DW8 a lost deal\'s reason and its words are edited in the window, cleared too; one the list lacks is drawn greyed and kept by an untouched Save', () => {
    const st = open(LOST), pick = () => st.screen.labelled('Loss reason');
    assert.deepEqual(st.screen.all((n) => n.type === 'option', [pick()]).map((o) => [o.props.value, !!o.props.disabled]), [['', false], ['Timing', true], ['Too dear', false], ['Went quiet', false]]);
    st.screen.submit();
    assert.deepEqual(bodyOf(st.saves[0]), {});
    st.screen.type(pick(), 'Too dear'); st.screen.submit();
    assert.deepEqual(bodyOf(st.saves[1]), { lostCategory: 'Too dear' }, 'REGRESSION: fixed at the close — the select wrote a field nothing read');
    st.screen.type(st.screen.labelled('What happened'), ''); st.screen.submit();
    assert.deepEqual(bodyOf(st.saves[2]), { lostCategory: 'Too dear', lostReason: '' });
    const boxes = (s) => s.screen.all((n) => n.props['aria-label'] === 'Loss reason').length;
    assert.equal(boxes(open()), 0, 'an open deal has none: the dialog asks as it is closed');
    const pressed = (s, words) => s.screen.press(s.screen.all((n) => n.props.onClick && s.screen.textOf(n) === words).at(-1));
    const lost = open(LOST); assert.equal(boxes(lost), 1);
    pressed(lost, 'Reopen'); assert.equal(boxes(lost), 0, 'pressed open again here: no reason to give');
    const now = open(); pressed(now, '✕ Lost'); assert.equal(boxes(now), 0, 'pressed Lost here: the dialog asks on Save');
    now.screen.submit(); lost.screen.submit();
    assert.deepEqual([bodyOf(now.saves[0]).stage, bodyOf(lost.saves[0]).stage], ['Closed Lost', 'Verbal'], 'both presses landed (Reopen: the last open stage, no history to read)');
});

test('DW9 why a deal stored as won was won is changed in the window and sent as wonReason; with no list, the app\'s eight', () => {
    const won = { ...DEAL, stage: 'Closed Won', probability: 100, wonReason: null };
    const st = open(won);
    st.screen.type(st.screen.labelled('Reason won'), 'Best fit'); st.screen.submit();
    assert.deepEqual(bodyOf(st.saves[0]), { wonReason: 'Best fit' });
    const without = { ...SETTINGS, reasonsWon: [] };
    const options = (s) => s.screen.all((n) => n.type === 'option', [s.screen.labelled('Reason won')]).map((o) => [o.props.value, !!o.props.disabled]);
    assert.deepEqual(options(open(won, { settings: without })), [['', false], ...DEFAULT_WON_REASONS.map((r) => [r, false])], 'since §0.386: the app\'s eight while the list is empty');
    assert.deepEqual(options(open({ ...won, wonReason: 'Old one' }, { settings: without })), [['', false], ['Old one', true], ...DEFAULT_WON_REASONS.map((r) => [r, false])]);
    const boxes = (s) => s.screen.all((n) => n.props['aria-label'] === 'Reason won').length;
    const now = open(); now.screen.press(now.screen.all((n) => n.props.onClick && now.screen.textOf(n) === '✓ Won').at(-1));
    assert.equal(boxes(now), 0, 'pressed Won here: the dialog asks on Save (§0.386), as a lost one\'s does');
    const reopened = open(won); reopened.screen.press(reopened.screen.all((n) => n.props.onClick && reopened.screen.textOf(n) === 'Reopen').at(-1));
    assert.equal(boxes(reopened), 0, 'moved off Won here: no reason won to give');
});

// ── A move to Closed Won asks why first (§0.386) ─────────────────────────────

// The asker App hands down (askWonReason): each ask kept with its answer to give.
const asker = () => { const asks = []; return { asks, askWonReason: (name) => new Promise((r) => asks.push({ name, answer: r })) }; };
const pressWon = (st) => st.screen.press(st.screen.all((n) => n.props.onClick && st.screen.textOf(n) === '✓ Won').at(-1));

test('DW21 a move to Closed Won asks why before anything is sent: Cancel sends nothing and keeps the window with every edit; a second Save asks nothing more', async () => {
    const a = asker(), st = open(DEAL, { ctx: { askWonReason: a.askWonReason } });
    st.screen.type(st.screen.field('Next Steps'), 'Sign it');
    pressWon(st); st.screen.submit();
    assert.deepEqual([st.saves.length, a.asks.map((x) => x.name)], [0, ['Renewal']], 'asked, by the deal\'s name, and nothing sent');
    st.screen.submit();
    assert.equal(a.asks.length, 1, 'a second Save while the dialog is open asks nothing more');
    a.asks[0].answer(null); await settled(st.screen.turns());
    assert.deepEqual([st.saves.length, st.closed], [0, 0], 'Cancel ("Cancel puts it back"): nothing sent, the window open');
    st.screen.submit(); a.asks[1].answer('Best fit'); await settled(st.screen.turns());
    assert.equal(st.saves.length, 1);
    const sent = bodyOf(st.saves[0]);
    assert.deepEqual([sent.stage, sent.wonReason, sent.nextSteps], ['Closed Won', 'Best fit', 'Sign it'], 'the move, its reason and the edit in one request');
});

test('DW22 Skip sends the move with no reason; a deal stored as won, saved untouched or edited, asks nothing', async () => {
    const a = asker(), st = open(DEAL, { ctx: { askWonReason: a.askWonReason } });
    pressWon(st); st.screen.submit(); a.asks[0].answer(''); await settled(st.screen.turns());
    const sent = bodyOf(st.saves[0]);
    assert.deepEqual([sent.stage, 'wonReason' in sent], ['Closed Won', false]);
    // Skip after a save of unknown end (the review): the same move asked again sends no blank over the reason the first may have stored.
    const again = asker(), un = open(DEAL, { ctx: { askWonReason: again.askWonReason }, answer: () => ({ unproven: true }) });
    pressWon(un); un.screen.submit(); again.asks[0].answer('Best fit'); await settled(un.screen.turns());
    un.screen.submit(); again.asks[1].answer(''); await settled(un.screen.turns());
    assert.deepEqual([bodyOf(un.saves[0]).wonReason, 'wonReason' in bodyOf(un.saves[1]), bodyOf(un.saves[1]).stage], ['Best fit', false, 'Closed Won'], 'REGRESSION: Skip blanked a reason an earlier press may have stored');
    const won = open({ ...DEAL, stage: 'Closed Won', probability: 100 }, { ctx: { askWonReason: a.askWonReason } });
    won.screen.submit(); won.screen.type(won.screen.field('Next Steps'), 'Kick-off'); won.screen.submit();
    assert.deepEqual([a.asks.length, won.saves.length], [1, 2], 'won already: no question, the saves sent');
});

test('DW23 the rule: a new deal saved won asks; an edit asks only where Won was pressed on a deal not stored as won', () => {
    const won = { id: 'd1', stage: 'Closed Won' }, open_ = { id: 'd1', stage: 'Proposal' };
    assert.deepEqual([
        movesIntoWon({ opened: null, stage: 'Closed Won', pressed: false }),        // + New Deal, Won pressed, or a lead's convert
        movesIntoWon({ opened: {}, stage: 'Closed Won', pressed: false }),          // a new deal's seed: no id yet
        movesIntoWon({ opened: open_, stage: 'Closed Won', pressed: true }),
        movesIntoWon({ opened: open_, stage: 'Closed Won', pressed: false }),       // a copy holding Closed Won nobody pressed
        movesIntoWon({ opened: won, stage: 'Closed Won', pressed: true }),          // reopened and won again here
        movesIntoWon({ opened: open_, stage: 'Closed Lost', pressed: true }),
        movesIntoWon({ opened: null, stage: 'Proposal', pressed: true }),
    ], [true, true, true, false, false, false, false]);
});

test('DW24 the Closed Won dialog offers the reasons it is handed, answers once — the pick, \'\' for Skip, null for Cancel, × and Escape', async () => {
    page();
    const { WonDialog, AppProvider } = app();
    const dialog = () => { const got = []; const s = mount(() => createElement(AppProvider, { value: { escapeBlocked: () => false } }, createElement(WonDialog, { oppName: 'Renewal', reasons: ['Best fit', 'Price'], onAnswer: (r) => got.push(r) }))); return { s, got }; };
    const btn = (s, words) => s.one((n) => n.type === 'button' && s.textOf(n) === words, words);
    const layer = read('src/components/layout/ModalLayer.jsx');
    assert.ok(layer.includes('reasons={wonReasonsOf(settings)}') && layer.includes('onAnswer={answerWonReason}'));
    const a = dialog();
    assert.ok(a.s.text().includes('Renewal') && a.s.text().includes('Best fit') && !a.s.text().includes('Product Fit'), 'the list handed in, never the app\'s beside it');
    assert.equal(btn(a.s, 'Save Win Reason').props.disabled, true, 'nothing picked, nothing to save');
    a.s.press(btn(a.s, 'Price')); a.s.press(btn(a.s, 'Save Win Reason')); a.s.press(btn(a.s, 'Skip'));
    assert.deepEqual(a.got, ['Price'], 'one answer: a second press says nothing more');
    const b = dialog(); b.s.press(btn(b.s, 'Skip')); assert.deepEqual(b.got, ['']);
    const c = dialog(); c.s.press(btn(c.s, 'Cancel')); assert.deepEqual(c.got, [null]);
    const d = dialog(); d.s.press(d.s.one((n) => n.type === 'button' && n.props['aria-label'] === 'Close', '×')); assert.deepEqual(d.got, [null]);
    const w = read('src/components/modals/WonReasonModal.jsx');
    assert.ok(w.includes("useEscapeLayer(true, cancel, () => escapeBlocked('draggable') || !onTop());"), 'Escape is Cancel, while it is the window on top');
    await settled(a.s.turns());
    // The keys are the dialog's while it asks (the review): it takes the focus from the field the Save was pressed in — once it
    // is placed: drawn hidden until then, a browser gives it none (seen in the browser, 21 Dec: the focus stayed on the page).
    const focused = [];
    let f = null;
    const drawn = () => (f ? (f.one((n) => n.props?.role === 'dialog', 'the dialog').props.style.visibility === 'hidden' ? 'hidden' : 'placed') : 'before it was drawn');
    f = mount(() => createElement(AppProvider, { value: { escapeBlocked: () => false } }, createElement(WonDialog, { oppName: 'Renewal', reasons: ['Price'], onAnswer() {} })),
        { nodeOf: (type, props) => ({ addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ width: 480, height: 420 }), focus: () => focused.push(props.role === 'dialog' ? drawn() : type) }) });
    await settled(f.turns());
    assert.deepEqual(focused, ['placed'], 'REGRESSION: the dialog took the focus while drawn hidden, so the window under it kept it — typed keys went to its field, an Enter to its Save');
});

test('DW25 the window holds while it asks: its Cancel neither closes it nor asks to discard; an answer after an org switch sends nothing', async () => {
    app().setRequestOrg('org_a');
    const a = asker(), st = open(DEAL, { ctx: { askWonReason: a.askWonReason } });
    pressWon(st); st.screen.submit();
    const inert = () => st.screen.all((n) => n.type === 'div' && 'inert' in n.props && n.props.inert !== undefined).length;
    assert.equal(inert(), 1, 'REGRESSION: the window took taps and keys under the open question (the review: on a phone it sent a second move)');
    st.screen.press(st.screen.button('Cancel'));
    assert.deepEqual([st.closed, st.confirms.length], [0, 0], 'REGRESSION: the window closed, or asked to discard, under the open question');
    st.screen.press(st.screen.all((n) => n.props.onClick && st.screen.textOf(n) === 'Reopen').at(-1)); st.screen.submit();
    assert.deepEqual([st.saves.length, a.asks.length], [0, 1], 'REGRESSION: a save of another stage went out while the question was open');
    app().setRequestOrg('org_b');
    a.asks[0].answer('Best fit'); await settled(st.screen.turns());
    assert.equal(st.saves.length, 0, 'REGRESSION: a reason answered after an org switch sent the last org\'s deal');
    assert.equal(inert(), 0, 'answered: the window is the member\'s again');
    app().setRequestOrg('org_a');
    pressWon(st); st.screen.submit(); a.asks[1].answer('Best fit'); await settled(st.screen.turns());
    assert.equal(st.saves.length, 1, 'asked again once the answer is in');
});

// App's asker (askWonReason, answerWonReason and the effect after them), run: one question at a time, each answered once, and
// one an org switch reset answered null — no save waits on a question gone.
test('DW26 App asks one question at a time, answers it once, and answers null a question the org switch reset — RUN', async () => {
    const src = read('src/App.jsx');
    const from = src.indexOf('    const wonAskResolve = useRef(null);'), to = src.indexOf('    }, [wonReasonAsk]);');
    assert.ok(from > 0 && to > from, 'the asker, in App.jsx');
    assert.ok(src.includes('    const appContextValue = {') && src.indexOf('    const appContextValue = {') < src.indexOf('        wonReasonAsk, askWonReason, answerWonReason,'), 'the asker reaches the board, the deal window and the dialog, through the app context');
    const build = new Function('useRef', 'useEffect', 'setWonReasonAsk', 'wonReasonAsk', `${src.slice(from, to)}    }, [wonReasonAsk]);\nreturn { askWonReason, answerWonReason };`);
    const ref = { current: null }, effects = [];
    let shown = 'unset';
    const render = (open) => build(() => ref, (fx) => effects.push(fx), (v) => { shown = v; }, open);
    const r = render(null);
    const first = r.askWonReason('Renewal');
    assert.deepEqual(shown, { oppName: 'Renewal' });
    assert.equal(await settled(r.askWonReason('Beta')), null, 'a second question while one is open is answered null');
    assert.deepEqual(shown, { oppName: 'Renewal' }, 'the open question stays');
    effects.length = 0; render({ oppName: 'Renewal' }); effects.forEach((fx) => fx());
    let early = 'pending'; first.then((v) => { early = v; });
    await settled(Promise.resolve());
    assert.equal(early, 'pending', 'a render while it is open answers nothing');
    r.answerWonReason('Best fit');
    assert.deepEqual([await settled(first), shown, ref.current], ['Best fit', null, null]);
    const reset = r.askWonReason('Gamma');
    effects.length = 0; render(null); effects.forEach((fx) => fx());   // the org switch: the state reset under it
    assert.equal(await settled(reset), null, 'REGRESSION: a question the org switch reset never answered — its save waited for ever');
    r.answerWonReason('late');
    assert.equal(ref.current, null, 'a late answer finds nothing to answer');
});

// The windows' one band, on a phone and a desktop alike (§0.403; Jeff, 15 Dec, Q43 A). Until then a press on a header raised a
// window by a count never put back, over the task popups at once and the rails in time, while the Escape went to the popup
// under it; on a phone every window stood at 600, under the quick log and the lead form. A bundle of its own: no window open before.
test('DW27 the windows stand in one band on every screen: the last opened on top, its click catcher over the others, all under the task popups however long the visit', () => {
    const zOfLayer = (name) => ESCAPE_ORDER.find(([n]) => n === name)[1];
    for (const size of [{ innerWidth: 375, innerHeight: 800 }, { innerWidth: 1400, innerHeight: 900 }]) {
        const pg = page(size), { useDraggable } = bundleOf("export { useDraggable } from './src/hooks/useDraggable.js';"), all = [];
        const redraw = () => all.forEach((w) => w.screen.redraw());
        const open = () => {
            const w = {};
            const Frame = () => { w.drag = useDraggable(); w.drag.containerRef.current ??= { addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ width: 300, height: 400 }), offsetWidth: 300, offsetHeight: 400 }; return null; };
            w.screen = mount(() => createElement(Frame));
            all.push(w); redraw();
            return w;
        };
        const press = (w) => { const h = w.drag.dragHandleProps; h.onMouseDown(ev(10, 10)); pg.fire('mouseup', ev(10, 10)); h.onClick?.(); redraw(); };
        const close = (w) => { all.splice(all.indexOf(w), 1); w.screen.unmount(); redraw(); };
        const zs = () => all.map((w) => w.drag.dragContainerStyle.zIndex), top = () => all.filter((w) => w.drag.onTop());
        const deal = open(), won = open();
        assert.deepEqual(zs(), [10000, 10002], `at ${size.innerWidth}: on a phone they stood at 600, under the quick log`);
        assert.deepEqual([won.drag.clickCatcherStyle.zIndex, won.drag.overlayStyle.zIndex], [10001, 10001], 'over the window under it: no press reaches it');
        assert.deepEqual(top(), [won], 'its Escape: "+ New Rep"\'s once closed the deal window under it');
        for (let i = 0; i < 300; i++) press(won);
        assert.deepEqual(zs(), [10000, 10002], 'REGRESSION: a press on a header drew the window over the task popups, and in time the rails and the shortcuts');
        close(deal);
        assert.deepEqual([zs(), top()], [[10000], [won]], 'the one under it closed first: back at the foot');
        for (let i = 0; i < 50; i++) { open(); close(all[0]); }
        assert.deepEqual(zs(), [10000], 'and nothing climbs while one stays open');
        while (all.length < 6) open();   // every draggable window the app has
        assert.deepEqual(zs(), [10000, 10002, 10004, 10006, 10008, 10010]);
        assert.ok(Math.max(...zs()) < zOfLayer('reminderPopup') && zOfLayer('reminderPopup') < zOfLayer('duePopup'), 'what has the Escape is what is seen');
        assert.ok(Math.min(...zs()) - 1 > zOfLayer('quickLog'), 'and over the quick log, the lead form and the merge reviews, as the order says');
        while (all.length) { assert.deepEqual(top(), [all[all.length - 1]], 'each close hands the Escape down'); close(all[all.length - 1]); }
    }
});

// A touch in a window, on boxes of its own: `x` and `y` the room each scrolls in, `at` where it stands.
test('DW28 a finger scrolls a wide table sideways in a window; the page behind never moves', () => {
    page(); window.getComputedStyle = (n) => n.style;
    const { useDraggable } = bundleOf("export { useDraggable } from './src/hooks/useDraggable.js';"), on = {}, st = {};
    const win = { addEventListener: (t, f) => { on[t] = f; }, removeEventListener() {}, getBoundingClientRect: () => ({ width: 300, height: 400 }), offsetWidth: 300, offsetHeight: 400 };
    mount(() => createElement(function Frame() { st.drag = useDraggable(); st.drag.containerRef.current ??= win; return null; }));
    const box = (x, y, at = [0, 0], up = win) => ({ style: { overflowX: x ? 'auto' : 'hidden', overflowY: y ? 'auto' : 'hidden' }, scrollLeft: at[0], scrollTop: at[1], clientWidth: 100, scrollWidth: 100 + x, clientHeight: 100, scrollHeight: 100 + y, parentNode: up });
    const swipe = (target, dx, dy) => { let stopped = false; on.touchstart({ target, touches: [{ clientX: 200, clientY: 200 }] }); on.touchmove({ target, touches: [{ clientX: 200 + dx, clientY: 200 + dy }], preventDefault() { stopped = true; } }); return stopped ? 'refused' : 'scrolls'; };
    const cell = (up) => ({ style: {}, parentNode: up });
    assert.equal(swipe(cell(box(400, 0)), -30, 4), 'scrolls', 'REGRESSION: the import preview would not move sideways under a finger');
    assert.equal(swipe(cell(box(400, 0)), 30, 0), 'refused', 'already at its left edge');
    assert.equal(swipe(cell(box(400, 0, [400, 0])), -30, 0), 'refused', 'and at its right');
    assert.equal(swipe(cell(box(400, 0, [200, 0])), -4, -30), 'refused', 'up and down over it: the page behind would move');
    assert.equal(swipe(cell(box(0, 500)), 0, -30), 'scrolls'); assert.equal(swipe(cell(box(0, 500)), 0, 30), 'refused', 'a list at its top');
    assert.equal(swipe(cell(box(0, 500)), -30, -4), 'scrolls', 'a slant over a list, as before');
    assert.equal(swipe(cell(box(400, 0, [0, 0], box(0, 500))), 0, -30), 'scrolls', 'the body under a wide table');
    assert.equal(swipe(cell(win), -30, 0), 'refused', 'nothing that scrolls');
});

// The New User window's refusal (§0.403): beside the window at 9999 it sat under it, and a refused save showed nothing.
test('DW29 a refused save in the New User window is drawn by the window, over it', () => {
    page();
    const { UserModal, AppProvider } = bundleOf("export { default as UserModal } from './src/components/modals/UserModal.jsx'; export { AppProvider } from './src/AppContext.jsx';");
    for (const errorUnknown of [false, true]) {   // its title says what happened (§0.406; Q51 A)
    let dismissed = 0;
    const s = mount(() => createElement(AppProvider, { value: { settings: {}, escapeBlocked: () => false } }, createElement(UserModal, { settings: {}, errorUnknown, onClose() {}, onSave() {}, errorMessage: dismissed ? null : 'That email is taken.', onDismissError() { dismissed++; } })));
    const box = s.all((n) => n.props.style?.boxShadow === '0 12px 40px rgba(0,0,0,0.18)')[0], says = (n) => n.type === 'h3' && s.textOf(n) === (errorUnknown ? 'May have been saved — reload to see' : 'Not saved');
    assert.equal(s.all(says).length, 1);
    assert.equal(s.all(says, [box]).length, 1, 'REGRESSION: outside its window, under it');
    s.press(s.button('Back to the form'));
    assert.equal(s.all(says).length, 0);
    }
});

test('DW9 the server keeps why a deal was won only while it is won, whichever save moves it', () => {
    const src = read('netlify/functions/opportunities.mjs'), line = src.split('\n').filter((l) => l.startsWith('    wonReason: '));
    assert.equal(line.length, 1);
    const of = (data) => new Function('data', `return ({${line[0]}\n}).wonReason;`)(data);
    assert.deepEqual([{ stage: 'Closed Won', wonReason: 'Best fit' }, { stage: 'Proposal', wonReason: 'Best fit' }, { stage: 'Closed Lost', wonReason: 'x' }, { stage: 'Closed Won' }, { stage: 'Closed Won', wonReason: '' }].map(of), ['Best fit', null, null, null, null]);
    // An import writes no such line of sanitize's: its own SQL does (run in tests/integration/deal-stage.itest.mjs).
    // Its stage as stored where that stands (repointed §0.376; run in tests/deal-writes.test.mjs DW14 and the integration suite).
    assert.ok(src.includes("...(sentKeys.has('stage') ? { wonReason: sql`(case when (case when ${amongRows(stands.stage)} then ${opportunities.stage} else excluded.stage end) = 'Closed Won' then "));
    assert.ok(read('db/schema.ts').includes("    wonReason:            text('won_reason'),"));
});

// ── What follows a landed save ───────────────────────────────────────────────

const HOOK = read('src/hooks/useOpportunities.js');
const handleSaveOf = (w) => {
    const a = HOOK.indexOf('    const handleSave = (formData, editingOpp, activePipeline, currentUser,'), b = HOOK.indexOf('\n    };\n\n    ', a);
    assert.ok(a >= 0 && b > a);
    const all = { opportunities: [DEAL], setOpportunities() {}, setOppModalError: (v) => w.errors.push(v), setOppModalSaving: (v) => w.saving.push(v), requestOrg: () => 'org_a', stillOrg: () => true, dealBody, sentBody, shownRow, leaveOut, LEFT_OUT, failureWords, maybeSaid, landedBefore, writeRefusal, heardRefusal,
        currentOwnerOf: () => null, addAudit() {}, fireMentionSms() {}, deps: {}, console: { error: (...x) => w.logged.push(x[0]) }, loadOpportunities() {}, ...w.over };
    return new Function(...Object.keys(all), HOOK.slice(a, b) + '\n    };\nreturn handleSave;')(...Object.values(all));
};
const save = async (form, editing, answer, over = {}) => {
    const w = { errors: [], saving: [], logged: [], open: [], over: { dbFetch: async () => { if (answer instanceof Error) throw answer; return answer; }, ...over } };
    w.answered = await settled(Promise.resolve(handleSaveOf(w)(form, editing, { id: 'default' }, 'Rae Rep', (v) => w.open.push(v), () => {})));
    for (let i = 0; i < 6; i++) await new Promise((r) => setImmediate(r));
    return w;
};
const answerOf = (status, body) => ({ ok: status < 300, status, json: async () => body });
const boom = () => { throw new Error('boom'); };

test('DW10 a throw after a landed save is logged and the window closes — an edit, a create, and a lead marked after its deal', async () => {
    const edit = await save(leaveOut({ ...DEAL, notes: 'x' }, ['stage']), { id: 'd1' }, answerOf(200, { opportunity: { ...DEAL, stage: 'Closed Won' } }), { deps: { onDealWon: boom } });
    assert.deepEqual([edit.open, edit.errors, edit.logged, edit.saving.at(-1)], [[false], [null, null], ['The deal was saved; what follows it failed:'], false], 'REGRESSION: a stored deal said as one that may have been saved');
    const made = await save({ ...DEAL, id: 'd9' }, null, answerOf(201, { opportunity: DEAL }), { opportunities: [], deps: { onDealElsewhere: boom } });
    assert.deepEqual([made.open, made.errors.at(-1), made.logged.length], [[false], null, 1]);
    const lead = await save({ ...DEAL, id: 'd9', fromLeadId: 'lead_1' }, null, answerOf(201, { opportunity: DEAL }), { opportunities: [], deps: { onLeadConverted: boom } });
    assert.deepEqual([lead.open, lead.errors.at(-1), lead.logged.length], [[false], null, 1]);
});

test('DW10 an edit says whether its answer proved anything: a lost answer and a 5xx did not, a refusal in words did', async () => {
    const form = leaveOut({ ...DEAL, notes: 'x' }, ['stage']);
    for (const [answer, said] of [[new TypeError('Failed to fetch'), { unproven: true }], [answerOf(500, { error: 'Internal server error' }), { unproven: true }], [answerOf(400, { error: 'No.' }), undefined], [answerOf(200, { opportunity: DEAL }), undefined]]) {
        const w = await save(form, { id: 'd1' }, answer);
        assert.deepEqual(w.answered, said, String(answer.status || answer));
        assert.equal(w.open.length, answer.ok ? 1 : 0);
    }
});

test('DW8 a lost deal\'s reason changed in the window goes in the save, cleared as cleared; untouched, it is not sent', async () => {
    const sentOf = async (form) => { let body; await save(form, { id: 'd1' }, null, { opportunities: [LOST], dbFetch: async (u, o) => { body = JSON.parse(o.body); return answerOf(200, { opportunity: LOST }); } }); return body; };
    const cleared = await sentOf(leaveOut({ ...LOST, lostCategory: '', lostReason: '' }, ['stage']));
    assert.deepEqual([cleared.lostCategory, cleared.lostReason, 'stage' in cleared, 'lostDate' in cleared], ['', '', false, false], 'REGRESSION: the reason before went back');
    const other = await sentOf(leaveOut({ ...LOST, notes: 'x' }, ['stage', 'lostCategory', 'lostReason']));
    assert.deepEqual([other.notes, 'lostCategory' in other, 'lostReason' in other], ['x', false, false]);
});

test('DW8 closing a deal lost: the dialog\'s reason goes though the window left its own out; what else it left out stays out', async () => {
    const a = HOOK.indexOf('    const completeLostSave = async ('), b = HOOK.indexOf('\n    };\n', a), sent = [], shown = [];
    const all = { opportunities: [DEAL], setOpportunities: (f) => shown.push(f([DEAL])), requestOrg: () => 'org_a', stillOrg: () => true, dealBody, sentBody, shownRow, leaveOut, LEFT_OUT, maybeSaid, lostMovedWords: () => '', addAudit() {}, deps: {}, loadOpportunities() {},
        dbWrite: async (u, o) => { sent.push(JSON.parse(o.body)); return { ok: true, data: {} }; } };
    const run = new Function(...Object.keys(all), HOOK.slice(a, b) + '\n    };\nreturn completeLostSave;')(...Object.values(all));
    const form = leaveOut({ ...DEAL, stage: 'Closed Lost', lostReason: '', lostCategory: '' }, ['notes', 'lostReason', 'lostCategory', 'arr']);
    assert.deepEqual(await settled(run(form, { id: 'd1' }, 'Next year', 'Too dear', { id: 'default' }, 'Rae Rep', () => {})), { ok: true });
    assert.deepEqual([sent[0].stage, sent[0].lostCategory, sent[0].lostReason, /^\d{4}-\d\d-\d\d$/.test(sent[0].lostDate), 'notes' in sent[0], 'arr' in sent[0]], ['Closed Lost', 'Too dear', 'Next year', true, false, false], 'REGRESSION: stored as lost with no reason');
    assert.equal(shown[0][0].lostCategory, 'Too dear');
});

test('THE GUARD: the dead names are gone — a field or a prop nothing reads', () => {
    for (const f of ['src/components/modals/OpportunityModal.jsx', 'src/components/layout/ModalLayer.jsx', 'src/hooks/useOpportunities.js']) assert.doesNotMatch(read(f), /\breasonLost\b|\breasonWon\b|nestedModal|onOpenNestedContact/i, f);
    const journey = read('src/components/modals/OpportunityModal.jsx').split('\n').filter((l) => l.includes('const labelColor = '));
    assert.equal(journey.length, 1);
    const colour = new Function('isActive', 'isDone', journey[0].replace('const labelColor =', 'return').replace(/\/\/.*$/, ''));
    const white = (a, d) => Number(/^rgba\(255,255,255,([\d.]+)\)$/.exec(colour(a, d))?.[1]);
    assert.ok(white(true, false) >= 0.9 && white(false, true) >= 0.7 && white(false, false) >= 0.45, `REGRESSION: a stage's name too dark for the dark panel: ${[white(true, false), white(false, true), white(false, false)]}`);
    // An empty "Reasons lost" in Settings says what the Closed Lost dialog offers meanwhile.
    assert.ok(read('src/Tabs/settings/salesProcess/FlatListDetail.jsx').includes("title=\"Reasons lost\" emptyNote={` Until you do, the app offers its own: ${DEFAULT_LOST_REASONS.join(', ')}.`}"));
    assert.ok(read('src/Tabs/settings/salesProcess/FlatListDetail.jsx').includes("title=\"Reasons won\"  emptyNote={` Until you do, the app offers its own: ${DEFAULT_WON_REASONS.join(', ')}.`}"), 'Settings says what a win is offered while its list is empty (§0.386)');
});
