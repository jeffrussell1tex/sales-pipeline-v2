// tests/audit-log-screen.test.mjs — THE GUARD of the Audit log and Security health as Settings draws them (state §0.417,
// guide §18b231; the batch plan's step 68).
//
// The Audit log held its newest 500 events with no way to an older one, and said nothing of a time range they did not reach; a
// filter stayed open over the rows it filtered; a destination could not be edited; one that may have been removed was counted as
// streamed to. Security health rounded 199 of 200 up to 100% and had cards for what the app does not hold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';

page();
globalThis.Node ??= class Node {};
globalThis.window.__getClerkToken = async () => 't';
const B = bundleOf(`export { AdminView } from './src/Tabs/AdminView.jsx'; export { AppProvider } from './src/AppContext.jsx';
export { setRequestOrg } from './src/utils/storage.js';`);
const none = () => {};
const res = (status, body) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => { if (body === undefined) throw new SyntaxError('Unexpected token <'); return body; } });
const later = () => { let done; const p = new Promise((r) => { done = r; }); return Object.assign(p, { done }); };
const HOUR = 3600e3, ago = (h) => new Date(Date.now() - h * HOUR).toISOString();
const ev = (id, h, over = {}) => ({ id, action: 'account.updated', entityType: 'account', entityId: 'a1', entityName: `Row ${id}`, detail: null, userId: 'user_1', userName: 'Ann', timestamp: ago(h), ...over });
const PAGE1 = [ev('e1', 1), ev('e2', 2, { action: 'user.role.changed', entityType: 'user', userName: null }), ev('e3', 8, { userId: 'user_2', userName: 'Bob' })];
const PAGE2 = [ev('e4', 24 * 9, { entityName: 'Old one' })];
const DEST = { id: 'asd_1', name: 'SIEM', url: 'https://in.example.com/v1', fmt: 'JSON', status: 'Active', paused: false, secretHint: 'aaaa', lastDeliveredAt: null, lastError: null, deliveredCount: 3 };
const MFA = (enrolled, total) => ({ enrolled, total, byRole: [], notEnrolled: [], enrolledUsers: [] });
const TEAM = [{ id: 'usr_1', name: 'Ann Admin', email: 'ann@x.invalid', clerkUserId: 'user_1', role: 'Admin', userType: 'Admin', active: true }];

const open = async (panel, on = none) => {
    const did = { asked: [], sent: [], confirms: [] };
    B.setRequestOrg('org_a');
    globalThis.fetch = async (url, init = {}) => {
        const path = String(url).split('/functions/')[1], method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null;
        did.asked.push(`${method} ${path}`);
        if (method !== 'GET') did.sent.push([method, path, body]);
        const own = await on(method, path, body, did);
        if (own instanceof Error) throw own;
        if (own) return own;
        if (path === 'audit-log') return res(200, { entries: PAGE1, more: true });
        if (path === 'audit-stream') return res(200, { destinations: [DEST] });
        if (path === 'clerk-mfa-status') return res(200, MFA(3, 3));
        if (path.startsWith('users')) return res(200, { users: TEAM });
        return res(200, {});
    };
    const settings = { users: TEAM, teams: [], territories: [], revs: {} };
    const ctx = { settings, setSettings: none, opportunities: [], accounts: [], userRole: 'Admin', activeOrgId: 'org_a', loads: { users: { read: true }, opportunities: { read: true }, accounts: { read: true }, settings: { read: true }, profile: { read: true } },
        showConfirm: (words, go) => did.confirms.push({ words, go }), setMyProfile: none, setCsvImportType: none, setShowCsvImportModal: none, escapeBlocked: () => false };
    const s = mount(() => createElement(B.AppProvider, { value: ctx }, createElement(B.AdminView, { activeOrgId: 'org_a', settings, setSettings: none, currentUser: 'Ann Admin', openPanelId: panel, onOpenedPanel: none,
        settingsDirtyRef: { current: false }, setSettingsDirty: none, settingsSaveRef: { current: null }, setActiveTab: none })), { nodeOf: () => ({ getBoundingClientRect: () => ({ top: 300, bottom: 330, left: 10, right: 210, width: 200, height: 30 }), contains: () => false, focus() {}, scrollIntoView() {} }) });
    await s.turns(12);
    const buttons = (words) => s.all((n) => n.type === 'button' && s.textOf(n) === words);
    const press = async (words, i = 0) => { const b = buttons(words)[i]; assert.ok(b && !b.props.disabled, `"${words}" cannot be pressed`); s.press(b); await s.turns(8); };
    return { s, did, buttons, press, has: (w) => s.text().includes(w) };
};

test('AL1 older events are read a page at a time; until then the screen says how far back it reaches', async () => {
    let answer = () => res(200, { entries: PAGE2, more: false });
    const { s, did, press, has, buttons } = await open('audit-log', (m, p) => (p.startsWith('audit-log?before') ? answer() : undefined));
    assert.ok(has('3 of 3 events') && has('loaded back to') && has('older events are not searched or exported until you load them'), s.text().slice(0, 900));
    assert.ok(has('A member') && !has('user_1'), 'REGRESSION: a Clerk id drawn for a member with no name');
    // Refused, then unreadable: said, what was held kept, and offered again.
    answer = () => res(404, { error: 'That event is not in this audit log. Reload the page.' });
    await press('Load older events');
    assert.ok(has('The older events did not load — That event is not in this audit log. Reload the page.') && has('3 of 3 events'));
    answer = () => res(200, { entries: PAGE2 });
    await press('Load older events');
    assert.ok(has('The older events did not load — Its answer could not be read.') && !has('Old one'), 'an answer that does not say whether more stand');
    // Pressed twice, one request.
    const out = later(); answer = () => out;
    const before = did.asked.length;
    const { onClick } = buttons('Load older events')[0].props;
    onClick(); onClick(); await s.turns(4);   // both before the button is drawn off
    assert.ok(buttons('Loading…')[0].props.disabled && !has('did not load'));
    out.done(res(200, { entries: PAGE2, more: false })); await s.turns(8);
    assert.deepEqual(did.asked.slice(before), ['GET audit-log?before=e3'], 'from the oldest held');
    assert.ok(has('Old one') === false && has('3 of 4 events'), 'the range opens at 7 days: the older row is held, and outside it');
    assert.ok(has('every event in this time range is loaded') && !buttons('Load older events').length);
    // An org switched while it was out: nothing of the old org's lands.
    const late = later(), two = await open('audit-log', (m, p) => (p.startsWith('audit-log?before') ? late : undefined));
    two.s.press(two.buttons('Load older events')[0]);
    B.setRequestOrg('org_b');
    late.done(res(200, { entries: PAGE2, more: false })); await two.s.turns(8);
    assert.ok(two.has('3 of 3 events'), 'REGRESSION: another org\'s events added to this list');
});

test('AL2 a filter closes on its pick, and typing in it does not', async () => {
    const { s, press, buttons, has } = await open('audit-log');
    await press('All categories');
    const row = (words) => s.all((n) => typeof n.props.onClick === 'function' && n.type === 'div' && s.textOf(n).replace('✓', '').trim().startsWith(words)).at(-1);
    s.press(row('Severity: warn only')); await s.turns(4);
    assert.ok(has('1 of 3 events') && !row('billing'), 'the pick filters, and the list is gone');
    s.press(buttons('Clear filters')[0]);
    await press('All actors');
    const box = () => s.all((n) => n.props.placeholder === 'Search actor…');
    s.type(box()[0], 'bo');
    assert.equal(box().length, 1, 'still open while typed into');
    s.press(row('Bob')); await s.turns(4);
    assert.ok(!box().length && has('1 of 3 events'));
    s.press(buttons('Clear filters')[0]);
    await press('Last 7 days');
    s.press(row('Last 1 hour')); await s.turns(4);
    assert.ok(!row('Last 90 days') && has('Last 1 hour'));
});

const edit = async (answer, over) => {
    const out = await open('audit-log', (m, p, b, d) => (m === 'PUT' && p === 'audit-stream' ? answer(b, d) : over && m === 'GET' && p === 'audit-stream' ? res(200, { destinations: [{ ...DEST, ...over }] }) : undefined));
    await out.press('Edit');
    return { ...out, puts: () => out.did.sent.filter(([m, p]) => m === 'PUT' && p === 'audit-stream').map(([, , b]) => b) };
};
test('AL3 a destination is edited: only what changed is sent, a refusal keeps the window, an answer that proves nothing is a maybe', async () => {
    const ok = await edit((b) => res(200, { destination: { ...DEST, ...b, deliveredCount: 0 } }));
    assert.ok(ok.has('Edit destination') && !ok.has('Quick presets') && ok.has('starts its count again and clears its status.'));
    assert.deepEqual([ok.s.field('Destination name').props.value, ok.s.field('Endpoint URL').props.value], ['SIEM', DEST.url]);
    await ok.press('Save');
    assert.ok(!ok.puts().length && !ok.has('Edit destination'), 'nothing changed: nothing sent');
    await ok.press('Edit');
    ok.s.type(ok.s.field('Endpoint URL'), 'http://127.0.0.1/x'); await ok.press('Save');
    assert.ok(!ok.puts().length && ok.has('Edit destination'), 'the server\'s own rule, asked before anything is sent');
    ok.s.type(ok.s.field('Endpoint URL'), 'https://new.example.com/v1'); await ok.press('Save');
    assert.deepEqual(ok.puts(), [{ id: 'asd_1', url: 'https://new.example.com/v1' }]);
    assert.ok(ok.has('https://new.example.com/v1') && !ok.has('Edit destination') && !ok.has('3 delivered'), 'the server\'s row is drawn');
    const paused = await edit(() => res(200, {}), { paused: true });
    assert.ok(paused.has('it stays paused until you press Resume.'), 'a new address does not start a paused one');
    const named = await edit((b) => res(200, { destination: { ...DEST, ...b } }));
    named.s.type(named.s.field('Destination name'), 'Logs'); await named.press('NDJSON'); await named.press('Save');
    assert.deepEqual(named.puts(), [{ id: 'asd_1', name: 'Logs', fmt: 'NDJSON' }], 'the address held is not sent again');
    const refused = await edit(() => res(400, { error: 'Name it.' }));
    refused.s.type(refused.s.field('Destination name'), 'X'); await refused.press('Save');
    assert.ok(refused.has('Edit destination') && refused.has('Name it.') && !refused.has('may have been'), 'what was typed stays');
    for (const [answer, words] of [[() => res(500, { error: 'Internal server error' }), 'Internal server error'], [() => new TypeError('Failed to fetch'), 'The server could not be reached.'], [() => res(200, {}), 'Its answer could not be read.']]) {
        const maybe = await edit(answer);
        maybe.s.type(maybe.s.field('Destination name'), 'X'); await maybe.press('Save');
        assert.ok(!maybe.has('Edit destination') && maybe.has('The changes to "SIEM" may have been saved — reload the page to see whether they were:') && maybe.has(words), words);
        assert.ok(maybe.has('Not known') && maybe.buttons('Edit')[0].props.disabled, 'its row is not known, and is not edited from an old copy');
    }
});

test('AL4 a destination that may have been removed is not one the org is said to stream to', async () => {
    const { did, s, press, has } = await open('audit-log', (m, p) => (m === 'DELETE' ? res(500, { error: 'Internal server error' }) : p === 'audit-stream' && m === 'GET' ? res(200, { destinations: [DEST, { ...DEST, id: 'asd_2', name: 'Two' }] }) : undefined));
    assert.ok(has('Streaming to 2 destinations'));
    await press('Remove'); did.confirms[0].go(); await s.turns(8);
    assert.ok(has('Streaming to 1 destination · 1 may have been removed'), s.text().match(/Streaming to[^E]*/)?.[0]);
});

test('AL5 Security health: Clerk\'s own numbers, never rounded up; the latest security events of the whole log; nothing the app does not hold', async () => {
    const health = async (mfa, feed) => {
        const out = await open('users', (m, p) => (p === 'clerk-mfa-status' ? mfa : p.startsWith('audit-log?security') ? feed : undefined));
        const card = out.s.text();
        await out.press('Security health →'); await out.s.turns(8);
        return { ...out, card };
    };
    const good = await health(res(200, MFA(199, 200)), res(200, { entries: [ev('s1', 3, { action: 'user.role.changed', entityType: 'user', entityName: 'Tess', userName: null })], more: true }));
    assert.ok(good.card.includes('199/200') && !/100%/.test(good.card), good.card.slice(-900));
    assert.doesNotMatch(good.card, /SSO|Stale sessions/, 'REGRESSION: a card for what the app does not know');
    assert.ok(good.has('MFA 199/200 enrolled · 99%') && !good.has('100%'), 'REGRESSION: 199 of 200 rounded up');
    assert.ok(good.did.asked.includes('GET audit-log?security=true') && good.has('Tess') && good.has('A member') && !good.has('user_1'));
    assert.doesNotMatch(good.s.text(), /SSO|Stale sessions/);
    const all = await health(res(200, MFA(3, 3)), res(200, { entries: [], more: false }));
    assert.ok(all.has('100%'));
    const bad = await health(res(502, { error: 'Clerk did not answer for 1 of 3 members, so who has MFA on is not known. Try again in a minute.' }), res(500, { error: 'Internal server error', requestId: 'r9' }));
    assert.ok(bad.has('MFA unknown') && bad.has('Internal server error'), 'a failed read is said, never "none"');
});
