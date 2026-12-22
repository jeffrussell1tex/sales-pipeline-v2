// tests/leads-tab.test.mjs
//
// State §0.373, guide §18b187 — the Leads tab and its claim requests (the batch plan's step 35; Jeff, 19 Dec: "Ask first",
// "Two work, remove ···", "Only ticked rows you can see"; Q11: offer Create).
//
// "See all" on Triage's three groups and the Cockpit's "Search leads…" were drawn and did nothing, as did its "···". A press
// on the ticked rows reached the ones a filter hid; a bulk Convert counted Converted leads among those left to convert; a
// Converted lead converted again unasked. A refused Save or Delete was said on the toast the next one replaces — a bulk
// press's, one a lead. A refused Approve left its request drawn pending, its buttons refused again. And a convert whose
// answer was lost left its lead as it was, nothing said.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { tickedIn, hiddenTicksWords } from '../src/utils/tickedRows.js';
import { LEAD_GROUPS, inLeadFilter, leadListTitle, leadFound, bulkConvertWords, bulkRefusedWords, CONVERT_AGAIN_WORDS } from '../src/utils/leadLists.js';

let built;
const app = () => (built ??= bundleOf(`export { default as LeadsTab } from './src/Tabs/LeadsTab.jsx';
    export { default as AccountPicker } from './src/components/rails/AccountPicker.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';`));

const KAREN = { id: 'usr_k', name: 'Karen Rep', userType: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_k' };
const JEFF = { id: 'usr_j', name: 'Jeff Admin', userType: 'Admin', active: true, orgId: 'org_a', clerkUserId: 'user_j' };
const lead = (id, score, status, ownerId, more = {}) => ({ id, orgId: 'org_a', firstName: id, lastName: 'Lead', company: `${id} Co`, title: '', score, status, ownerId, assignedTo: ownerId ? 'Karen Rep' : null, estimatedARR: 100, ...more });
// Hot and new and unassigned; hot and Converted; a working one of Karen's; a cold new one of Karen's; a cold new unassigned one.
const LEADS = [lead('Ada', 90, 'New', null), lead('Bea', 85, 'Converted', 'usr_k'), lead('Cal', 60, 'Working', 'usr_k', { company: 'Delta Works' }), lead('Dee', 40, 'New', 'usr_k'), lead('Eve', 20, 'New', null)];

const ok = (body = {}) => ({ ok: true, status: 200, statusText: '', json: async () => body });
const no = (status, body) => ({ ok: false, status, statusText: '', json: async () => { if (body === undefined) throw new Error('a page'); return body; } });

// The tab as App draws it. `answer(url, method, body)`: the server's, for every write; the requests list is `requests`.
const open = ({ leads = LEADS, role = 'Admin', me = 'usr_j', requests = [], answer = () => ok(), tab = 'triage', scope = 'all' } = {}) => {
    page();
    localStorage.setItem('tab:leads:subTab', tab); localStorage.setItem('tab:leads:scope', scope);
    const { LeadsTab, AppProvider, setRequestOrg } = app();
    setRequestOrg('org_a');
    const st = { leads, requests, sent: [], notices: [], asked: [], seeds: [], reads: 0 };
    globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
        if (method === 'GET') { st.reads++; return ok({ leadRequests: st.requests }); }
        st.sent.push([method, url, body ? JSON.parse(body) : null]);
        return answer(url, method, body ? JSON.parse(body) : null, st);
    };
    const none = () => {};
    const draw = () => createElement(AppProvider, { value: {
        leads: st.leads, setLeads: (f) => { st.leads = typeof f === 'function' ? f(st.leads) : f; }, settings: { users: [KAREN, JEFF] }, currentUser: 'x', myIdHere: me, activeOrgId: 'org_a', userRole: role, canSeeAll: role !== 'User',
        visibleAllPipelines: [], showConfirm: (...a) => st.asked.push(a), exportToCSV: none, setEditingOpp: none, setShowModal: none, setNewDealSeed: (s) => st.seeds.push(s), setEditingActivity: none, setShowActivityModal: none,
        setActivityInitialContext: none, setActiveTab: none, setShowLeadImportModal: none, showLeadModal: false, setShowLeadModal: none, setPressNotices: (f) => { st.notices = f(st.notices); } } }, createElement(LeadsTab));
    st.screen = mount(draw, { nodeOf: () => ({ offsetWidth: 200, offsetHeight: 200, contains: () => false }) });
    const span = (words) => st.screen.one((n) => n.type === 'span' && !!n.props.onClick && st.screen.textOf(n) === words, words);
    st.bar = (words) => st.screen.press(span(words));
    st.hasBar = (words) => st.screen.all((n) => n.type === 'span' && !!n.props.onClick && st.screen.textOf(n) === words).length > 0;
    // The table's rows, by the lead's name, and the box and presses of one.
    const rows = () => st.screen.all((n) => n.type === 'div' && n.props.style?.gridTemplateColumns && !!n.props.onClick);
    st.names = () => rows().map((r) => st.screen.textOf(r).match(/(\w+) Lead/)[1]);
    const row = (name) => rows().find((r) => st.screen.textOf(r).includes(`${name} Lead`));
    st.tick = (name) => st.screen.press(st.screen.all((n) => n.type === 'div' && n.props.style?.width === 16 && n.props.style?.cursor === 'pointer', [row(name)])[0]);
    st.inRow = (name, title) => st.screen.press(st.screen.all((n) => n.type === 'button' && n.props.title === title, [row(name)])[0]);
    st.chip = (l) => st.screen.press(st.screen.all((n) => n.type === 'button' && new RegExp(`^${l} ?\\d+$`).test(st.screen.textOf(n)))[0]);
    st.said = () => st.notices.map((n) => [n.title, n.words]);
    st.status = (s) => { st.bar('Change status'); st.screen.press(st.screen.all((n) => (n.type === 'div' || n.type === 'button') && !!n.props.onClick && st.screen.textOf(n) === s).at(-1)); };
    return st;
};

test('LT1 "See all" shows that group in the table, whole and named; the All chip brings everything back', () => {
    const st = open();
    for (const [title, names] of [['Call today', ['Ada']], ['Needs first touch', ['Ada', 'Eve']], ['Working', ['Cal']]]) {
        st.screen.press(st.screen.labelled(`See all: ${title}`));
        assert.deepEqual(st.names(), names, `REGRESSION: "See all" on ${title} did nothing, or showed another list`);
        assert.ok(st.screen.text().includes(`${title} ${names.length} Sorted by score`), 'the table says whose rows these are');
        st.chip('All');
        assert.equal(st.names().length, 5);
    }
    assert.ok(st.screen.text().includes('All leads 5'));
});

test('LT2 a press on the ticked rows acts on the ones in the list on screen alone; a hidden one stays ticked, and the bar says so', async () => {
    const st = open();
    st.tick('Ada'); st.tick('Cal');
    assert.ok(st.screen.text().includes('2 selected') && !st.screen.text().includes('not shown here'));
    st.chip('Working');
    assert.ok(st.screen.text().includes('1 selected 1 more ticked, not shown here — left as it is'), st.screen.text());
    st.status('Dead');
    await settled(st.screen.turns());
    assert.deepEqual(st.sent.map(([m, u, b]) => [m, u, b.status]), [['PUT', '/.netlify/functions/leads?id=Cal', 'Dead']], 'REGRESSION: a lead a filter hid was changed');
    assert.ok(st.screen.text().includes('0 selected 1 more ticked, not shown here — left as it is') && !st.hasBar('Change status') && !st.hasBar('Convert to opportunity') && !st.hasBar('Assign'), 'nothing to press on none');
    st.chip('All');
    assert.ok(st.screen.text().includes('1 selected') && st.hasBar('Change status'), 'still ticked');
    st.bar('Clear');
    assert.ok(!st.screen.text().includes('selected'));
});

test('LT2 the search hides a ticked row as a filter does; the Mine list too; a lead gone since is not counted', () => {
    const st = open();
    st.tick('Ada'); st.tick('Cal');
    st.screen.type(st.screen.one((n) => n.type === 'input' && n.props.placeholder === 'Search leads…'), ' delta ');
    assert.deepEqual(st.names(), ['Cal']);
    assert.ok(st.screen.text().includes('1 selected 1 more ticked'));
    const mine = open({ me: 'usr_k' });
    mine.tick('Ada');
    mine.screen.press(mine.screen.button('Mine'));
    assert.ok(mine.screen.text().includes('0 selected 1 more ticked'));
    mine.leads = mine.leads.filter((l) => l.id !== 'Ada'); mine.screen.settle();
    assert.ok(!mine.screen.text().includes('more ticked'), 'REGRESSION: a deleted lead counted as ticked');
});

test('LT2 a second press on Assign or Change status shuts its list', () => {
    const st = open(); st.tick('Ada');
    for (const [words, box] of [['Assign', 'Assign to…'], ['Change status', 'Set status…']]) {
        const listed = () => st.screen.all((n) => n.type === 'input' && n.props.placeholder === box).length;
        st.bar(words); assert.equal(listed(), 1);
        st.bar(words); assert.equal(listed(), 0, `REGRESSION: ${words} pressed again opened its list again`);
    }
});

test('LT3 a bulk Convert opens one deal and counts the rest that can convert; Converted ones are said apart', () => {
    const st = open();
    for (const n of ['Bea', 'Cal', 'Dee']) st.tick(n);
    st.bar('Convert to opportunity');
    assert.deepEqual(st.seeds.map((s) => s.fromLeadId), ['Cal'], 'the first in the list that is not Converted');
    assert.ok(st.screen.text().includes('Opened a deal for 1 of 2 — the other stays selected; convert it after this one. 1 selected is Converted already.'), `REGRESSION: a Converted lead counted among the ones left — ${st.screen.text()}`);
    assert.equal(st.asked.length, 0);
    assert.ok(st.screen.text().includes('2 selected'));
    st.screen.type(st.screen.one((n) => n.type === 'input' && n.props.placeholder === 'Search leads…'), 'Cal');
    assert.ok(!st.screen.text().includes('Opened a deal'), 'REGRESSION: the note left standing over another list');
    st.screen.type(st.screen.one((n) => n.type === 'input' && n.props.placeholder === 'Search leads…'), '');
    st.tick('Dee');
    assert.ok(!st.screen.text().includes('Opened a deal'), 'the note goes with the rows it was said of');
    st.bar('Convert to opportunity');
    assert.ok(st.screen.text().includes('Every lead selected here is Converted already.'));
    assert.equal(st.seeds.length, 1);
});

test('LT3 a box ticked takes the bulk note down, even ticked back to the same rows', () => {
    const st = open();
    for (const n of ['Bea', 'Cal', 'Dee']) st.tick(n);
    st.bar('Convert to opportunity');
    assert.ok(st.screen.text().includes('Opened a deal for 1 of 2'), st.screen.text());
    st.tick('Dee'); st.tick('Dee');
    assert.ok(st.screen.text().includes('2 selected') && !st.screen.text().includes('Opened a deal'), `REGRESSION (long run, 20 Dec): the note stood over a selection changed since — ${st.screen.text()}`);
});

test('LT4 a Converted lead asks before a second deal, from the row and from the Cockpit; any other opens at once', () => {
    const st = open();
    st.inRow('Bea', 'Convert to opportunity');
    assert.equal(st.seeds.length, 0, 'REGRESSION: a second deal opened from a Converted lead, unasked');
    assert.equal(st.asked.length, 1);
    const [words, yes, danger, opts] = st.asked[0];
    assert.deepEqual([words, danger, opts], ['This lead is already converted. Open another deal from it?', false, { confirm: 'Open another deal' }]);
    yes();
    assert.equal(st.seeds[0].fromLeadId, 'Bea');
    st.inRow('Cal', 'Convert to opportunity');
    assert.deepEqual([st.seeds.length, st.asked.length], [2, 1]);
    const ck = open({ leads: [LEADS[1]], tab: 'cockpit' });
    ck.screen.press(ck.screen.one((n) => n.type === 'button' && /Convert/.test(ck.screen.textOf(n)), 'Convert'));
    assert.deepEqual([ck.seeds.length, ck.asked.length], [0, 1]);
});

test('LT5 a lead\'s refused Save or Delete is a notice that stays, titled by the lead; a press on several says one', async () => {
    const REFUSED = { error: 'This lead is locked.' };
    const one = open({ answer: (u, m) => (m === 'DELETE' ? no(409, REFUSED) : no(409, REFUSED)) });
    one.tick('Cal'); one.status('Dead');
    await settled(one.screen.turns());
    assert.deepEqual(one.said(), [['Cal Lead', 'Not saved: This lead is locked.']]);
    assert.equal(one.leads.find((l) => l.id === 'Cal').status, 'Working', 'put back');
    one.inRow('Cal', 'Delete'); one.asked[0][1]();
    await settled(one.screen.turns());
    assert.deepEqual(one.said()[1], ['Cal Lead', 'Not deleted: This lead is locked.']);
    const unsure = open({ answer: () => no(502) });
    unsure.inRow('Cal', 'Delete'); unsure.asked[0][1]();
    await settled(unsure.screen.turns());
    assert.deepEqual(unsure.said(), [['Cal Lead', 'The lead may have been deleted — reload the page to see whether it was: The server returned 502.']]);
    const many = open({ answer: (u) => (u.endsWith('Cal') || u.endsWith('Dee') ? no(409, REFUSED) : u.endsWith('Eve') ? no(502) : ok()) });
    for (const n of ['Ada', 'Cal', 'Dee', 'Eve']) many.tick(n);
    many.status('Dead');
    await settled(many.screen.turns());
    assert.deepEqual(many.said(), [['Leads', '2 of 4 leads not saved. Cal Lead, Dee Lead: This lead is locked. 1 of 4 leads may have been saved — reload the page to see whether they were. Eve Lead: The server returned 502.']], 'REGRESSION: one notice a lead, or only the last one kept');
    // A reason that names one lead's new owner is said of that lead alone.
    const moved = open({ answer: (u) => (u.endsWith('Cal') ? no(409, { error: 'Bob has it', code: 'stale', current: { ownerId: 'usr_b', name: 'Bob' } }) : no(409, { error: 'Eve has it.', code: 'stale', current: { ownerId: 'usr_e', name: 'Eve' } })) });
    moved.tick('Cal'); moved.tick('Dee'); moved.status('Dead');
    await settled(moved.screen.turns());
    assert.deepEqual(moved.said(), [['Leads', '2 of 2 leads not saved. Cal Lead: Bob has it. Dee Lead: Eve has it.']]);
    const fine = open(); fine.tick('Ada'); fine.tick('Cal'); fine.status('Dead');
    await settled(fine.screen.turns());
    assert.deepEqual(fine.said(), []);
});

test('LT5 a press on several answered after an org switch says nothing in the org switched to', async () => {
    const st = open({ answer: () => { app().setRequestOrg('org_b'); return no(409, { error: 'x' }); } });
    st.tick('Ada'); st.tick('Cal'); st.status('Dead');
    await settled(st.screen.turns());
    assert.deepEqual(st.said(), []);
});

test('LT5 Auto-assign says its refusals once, apart from the leads someone else had assigned', async () => {
    const st = open({ leads: ['Ada', 'Eve', 'Fay'].map((n, i) => lead(n, 50 - i, 'New', null)),
        answer: (u) => (u.endsWith('Ada') ? ok({ lead: { id: 'Ada', ownerId: 'usr_k', assignedTo: 'Karen Rep' } }) : u.endsWith('Eve') ? no(409, { error: 'Karen has it.', code: 'stale', current: { ownerId: 'usr_k', name: 'Karen Rep' } }) : no(403, { error: 'No.' })) });
    st.screen.press(st.screen.one((n) => n.type === 'button' && st.screen.textOf(n) === 'Auto-assign all'));
    await settled(st.screen.turns());
    assert.deepEqual(st.said().map(([t]) => t), ['Auto-assign', 'Auto-assign']);
    assert.match(st.said()[0][1], /^1 lead assigned\. 1 had been assigned/);
    assert.match(st.said()[1][1], /^1 of 2 leads not saved\. Fay Lead: You do not have permission to make this change\.$/);
});

const REQ = { id: 'lcr_1', leadId: 'Ada', requesterId: 'usr_k', status: 'pending', createdAt: '2026-12-19' };
test('LT6 a request someone else resolved since shows as it stands after a refused Approve or Deny, its lead the rep\'s, and the list is read again; one cancelled since goes', async () => {
    const pending = (st) => st.screen.all((n) => n.type === 'button' && /Approve/.test(st.screen.textOf(n))).length;
    const st = open({ requests: [REQ], answer: (u, m, b, at) => { at.requests = [{ ...REQ, status: 'approved' }]; return no(409, { error: 'This request was already approved.', leadRequest: { ...REQ, status: 'approved' } }); } });
    await settled(st.screen.turns());
    assert.equal(pending(st), 1);
    st.screen.press(st.screen.one((n) => n.type === 'button' && /Deny|Decline/.test(st.screen.textOf(n))));
    await settled(st.screen.turns());
    assert.equal(pending(st), 0, 'REGRESSION: still drawn pending, its buttons refused again');
    assert.equal(st.leads[0].ownerId, 'usr_k');
    assert.equal(st.reads, 2);
    assert.deepEqual(st.said(), [['Ada Lead', 'Request not denied: This request was already approved. Reload the page to see the lead as stored.']]);
    const gone = open({ requests: [REQ], answer: (u, m, b, at) => { at.requests = []; return no(404, { error: 'Request not found' }); } });
    await settled(gone.screen.turns());
    gone.screen.press(gone.screen.one((n) => n.type === 'button' && /Approve/.test(gone.screen.textOf(n))));
    await settled(gone.screen.turns());
    assert.deepEqual([pending(gone), gone.leads[0].ownerId, gone.reads], [0, null, 2]);
    // …and goes though the list cannot be read again.
    const unread = open({ requests: [REQ], answer: () => { const was = globalThis.fetch; globalThis.fetch = async (u, o) => (o?.method ? was(u, o) : no(500, { error: 'x' })); return no(404, { error: 'Request not found' }); } });
    await settled(unread.screen.turns());
    unread.screen.press(unread.screen.one((n) => n.type === 'button' && /Approve/.test(unread.screen.textOf(n))));
    await settled(unread.screen.turns());
    assert.equal(pending(unread), 0);
    // A refusal carrying another request's row is not this one's.
    const other = open({ requests: [REQ], answer: () => no(409, { error: 'x', leadRequest: { ...REQ, id: 'lcr_9', status: 'approved' } }) });
    await settled(other.screen.turns());
    other.screen.press(other.screen.one((n) => n.type === 'button' && /Approve/.test(other.screen.textOf(n))));
    await settled(other.screen.turns());
    assert.deepEqual([pending(other), other.leads[0].ownerId, other.reads], [1, null, 1]);
    // An answer that proves nothing changes nothing on screen.
    const lost = open({ requests: [REQ], answer: () => no(502) });
    await settled(lost.screen.turns());
    lost.screen.press(lost.screen.one((n) => n.type === 'button' && /Approve/.test(lost.screen.textOf(n))));
    await settled(lost.screen.turns());
    assert.deepEqual([pending(lost), lost.reads], [1, 1]);
});

for (const second of ['reads', 'fails']) test(`LT6 the list read again after a refused press never puts back a request answered while it was out, though the read after it ${second}`, async () => {
    const TWO = { ...REQ, id: 'lcr_2', leadId: 'Eve' };
    let free; const held = new Promise((r) => { free = r; });
    const st = open({ requests: [REQ, TWO], answer: (u, m, b) => (b.id === 'lcr_1' ? no(409, { error: 'x', leadRequest: { ...REQ, status: 'denied' } }) : ok({ leadRequest: { ...TWO, status: 'denied' } })) });
    await settled(st.screen.turns());
    const was = globalThis.fetch; let reads = 0;
    globalThis.fetch = async (u, o) => { if (o?.method) return was(u, o); if (++reads === 1) { await held; return ok({ leadRequests: [{ ...REQ, status: 'denied' }, TWO] }); } return second === 'fails' ? no(500, { error: 'x' }) : ok({ leadRequests: [{ ...REQ, status: 'denied' }, { ...TWO, status: 'denied' }] }); };
    const denies = () => st.screen.all((n) => n.type === 'button' && /Deny|Decline/.test(st.screen.textOf(n)));
    st.screen.press(denies()[0]);
    await settled(st.screen.turns());
    assert.equal(denies().length, 1);
    st.screen.press(denies()[0]);
    await settled(st.screen.turns());
    free(); await settled(st.screen.turns());
    assert.deepEqual([denies().length, reads], [0, 2], 'REGRESSION: the older list put the request back as pending');
});

test('LT7 the Cockpit\'s search finds by name, company or title, keeps the lead open, and says when none match; no "···"', () => {
    const st = open({ tab: 'cockpit' });
    const box = () => st.screen.labelled('Search leads');
    assert.ok(!st.screen.text().includes('···'), 'a button that did nothing');
    st.screen.type(box(), ' DELTA ');
    const listed = () => ['Ada', 'Bea', 'Cal', 'Dee', 'Eve'].filter((n) => st.screen.all((r) => r.type === 'div' && !!r.props.onClick && st.screen.textOf(r).includes(`${n} Lead`)).length);
    assert.deepEqual(listed(), ['Cal']);
    assert.ok(st.screen.text().includes('Ada Lead'), 'the lead open stays open');
    const scopes = () => st.screen.all((n) => n.type === 'button' && ['Mine', 'All'].includes(st.screen.textOf(n)) && n.props.style?.border === 'none');
    st.screen.press(scopes()[0]); st.screen.press(scopes()[1]);
    assert.deepEqual([box().props.value, listed()], [' DELTA ', ['Cal']], 'the text typed stays from Mine to All');
    st.chip('Hot'); assert.deepEqual(listed(), [], 'a chip and the search together');
    st.screen.type(box(), ''); assert.deepEqual(listed(), ['Ada', 'Bea']);
    st.chip('Unassigned'); assert.deepEqual(listed(), ['Ada', 'Eve']);
    st.chip('All'); st.screen.type(box(), 'zzz');
    assert.ok(st.screen.text().includes('No leads match "zzz".'));
    st.screen.press(st.screen.labelled('Clear search'));
    assert.equal(listed().length, 5);
});

test('LT8 the rules, by value', () => {
    assert.deepEqual(LEAD_GROUPS.map((g) => g.k), ['call', 'touch', 'working']);
    const l = (score, status, ownerId = null) => ({ score, status, ownerId });
    assert.deepEqual([l(70, 'New'), l(69, 'New'), l(90, 'Converted'), l(90, 'Dead')].map((x) => inLeadFilter('call', x)), [true, false, false, false]);
    assert.deepEqual([l(1, 'New'), l(1, 'New', 'u'), l(1, 'Working')].map((x) => inLeadFilter('touch', x)), [true, false, false]);
    assert.deepEqual(['hot', 'new', 'working', 'unassigned', 'all', 'gone'].map((k) => inLeadFilter(k, l(70, 'New', 'u'))), [true, true, false, false, true, true]);
    assert.deepEqual(['all', 'hot', 'new', 'unassigned', 'call', 'touch', 'working'].map(leadListTitle), ['All leads', 'Hot leads', 'New leads', 'Unassigned leads', 'Call today', 'Needs first touch', 'Working']);
    assert.ok(leadFound({ first: 'Ada', last: 'Lane', company: 'Acme', title: 'CFO' }, ' ada lane '));
    assert.ok(leadFound({ first: 'Ada' }, 'cfo') === false && leadFound({ first: 'Ada', title: 'CFO' }, 'cfo') && leadFound({}, '  ') && leadFound({}, undefined));
    assert.ok(!leadFound({ first: 'Ada' }, 'undefined'), 'a field with nothing in it is not the word');
    assert.deepEqual(tickedIn([{ id: 'b' }, { id: 'a' }], { a: true, b: true, c: true, d: false, gone: true }, ['a', 'b', 'c', 'd'].map((id) => ({ id }))), { rows: [{ id: 'b' }, { id: 'a' }], hidden: 1 });
    assert.deepEqual([0, 1, 2].map(hiddenTicksWords), ['', '1 more ticked, not shown here — left as it is', '2 more ticked, not shown here — left as they are']);
    assert.deepEqual([bulkConvertWords(0, 0), bulkConvertWords(2, 2), bulkConvertWords(0, 1)], ['', 'Opened a deal for 1 of 3 — the other 2 stay selected; convert each after this one. 2 selected are Converted already.', '1 selected is Converted already.']);
    assert.equal(bulkRefusedWords([{ ok: true }, null]), '');
    assert.equal(bulkRefusedWords(['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((name) => ({ ok: false, name, error: 'no' }))), '7 of 7 leads not saved. A, B, C, D, E, 2 more: no.');
    assert.equal(CONVERT_AGAIN_WORDS, 'This lead is already converted. Open another deal from it?');
});

// ── The convert's Account (Jeff, Q11): Create offered on the name the lead holds ─────────────────────────────────────

test('LT9 a convert\'s company no saved account has offers Create under the field, unopened; a saved one, and every other host, offer none', async () => {
    page();
    const { AccountPicker, AppProvider, setRequestOrg } = app();
    setRequestOrg('org_a');
    const made = [], picked = [];
    globalThis.fetch = async (u, o) => { made.push(JSON.parse(o.body)); return ok({ account: { ...JSON.parse(o.body), orgId: 'org_a' } }); };
    const draw = (value, offerCreate, accounts = [{ id: 'a1', name: 'Acme', orgId: 'org_a' }]) => mount(() => createElement(AppProvider, { value: { accounts, setAccounts() {}, loadAccounts() {}, settings: { users: [] }, myIdHere: 'usr_k', activeOrgId: 'org_a', currentUser: 'Karen Rep', userRole: 'User', canSeeAll: false, setUndoToast() {} } },
        createElement(AccountPicker, { value, onChange() {}, onSelectAccount: (a) => picked.push(a.name), onError() {}, offerCreate })));
    const offered = (s) => s.all((n) => n.type === 'button' && /as a new account/.test(s.textOf(n)));
    const st = draw('Lane Co', true);
    assert.ok(st.text().includes('No saved account has this name.'), 'REGRESSION: the convert opened on a name no account has, nothing offered until the field was opened');
    st.press(offered(st)[0]);
    await settled(st.turns());
    assert.deepEqual([made.map((b) => b.name), picked], [['Lane Co'], ['Lane Co']]);
    for (const [value, offer, accounts] of [['acme', true], ['Lane Co', false], ['', true], ['Old', true, [{ id: 'a2', name: 'Old', orgId: 'org_a', mergeArchived: true, mergedIntoId: 'a1' }, { id: 'a1', name: 'Acme', orgId: 'org_a' }]]])
        assert.equal(offered(draw(value, offer, accounts)).length, 0, `${value} ${offer}`);
});
