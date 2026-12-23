// tests/held-settings.test.mjs
//
// State §0.443, guide §18b153 — the Settings pages and the profile panel draw what a record holds (the batch plan's step 99).
// A value the options leave out drew as the first option: a team on a renamed territory read "— None —", and a rep added to it
// was sent the old name; a lead scoring rule with no field read "Title"; a company with no country opened on, and saved,
// "United States". Here Settings itself and the real header are mounted, each select read as the browser shows it, and the
// untouched Save's body read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { ask, load } from './gates/engine.mjs';

const G = globalThis.__gates;
page();
globalThis.Node ??= class Node {};
globalThis.window.__getClerkToken = async () => 't';
const B = bundleOf(`export { AdminView } from './src/Tabs/AdminView.jsx';
export { default as AppHeader } from './src/components/layout/AppHeader.jsx';
export { AppProvider } from './src/AppContext.jsx';
export { setRequestOrg } from './src/utils/storage.js';
export { useState } from 'react';`);

const ORG = 'org_a', READ = { read: true };
const row = (id, name, over = {}) => ({ id, name, email: `${id}@x.invalid`, clerkUserId: `user_${id}`, role: 'User', userType: 'User', active: true, teamJoinedAt: '2026-01-01', ...over });
const TESS = row('usr_t', 'Tess Rep', { team: 'East', teamId: 't1' }), LOU = row('usr_l', 'Lou Loose');
const BOB = row('usr_b', 'Bob Boss', { role: 'Manager', userType: 'Manager' }), ANN = row('usr_a', 'Ann Admin', { role: 'Admin', userType: 'Admin' });
const EAST = { id: 't1', name: 'East', managerId: 'usr_b', repIds: ['usr_t'] };
const json = (status, b) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b), clone() { return this; } });
const nodeOf = () => ({ offsetWidth: 180, offsetHeight: 160, getBoundingClientRect: () => ({ top: 300, bottom: 330, left: 10, width: 200, height: 30 }), contains: () => false, focus() {}, scrollIntoView() {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} });

// Settings open on `panel` over `stored`; `get` answers a read, or undefined.
const open = async (panel, stored = {}, { users = [TESS, LOU, BOB, ANN], get = () => undefined } = {}) => {
    const did = { asked: [], save: { current: null } }, noop = () => {};
    globalThis.fetch = async (url, init = {}) => {
        const path = String(url).split('/functions/')[1], method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : undefined;
        did.asked.push({ method, path, body });
        if (method === 'GET') return json(200, get(path) ?? (path === 'users' ? { users } : {}));
        if (method === 'PUT' && path === 'users') return json(200, { user: { ...users.find((u) => u.id === body.id), ...body } });
        return json(200, { success: true, revs: {}, invited: [], errors: [] });
    };
    B.setRequestOrg(ORG);
    const loads = Object.fromEntries(['users', 'opportunities', 'accounts', 'settings', 'profile', 'products', 'leads', 'contacts'].map((k) => [k, READ]));
    const App = () => {
        const [settings, setSettings] = B.useState({ users, teams: [EAST], territories: [], fiscalYearStart: '1', revs: {}, ...stored });
        Object.assign(did, { settings, setSettings });
        const ctx = { settings, setSettings, settingsOrgId: ORG, opportunities: [], accounts: [], contacts: [], leads: [], products: [], activeOrgId: ORG, userRole: 'Admin', currentUser: 'Ann Admin', loads, showConfirm: noop, setMyProfile: noop, setCsvImportType: noop, setShowCsvImportModal: noop, escapeBlocked: () => false };
        return createElement(B.AppProvider, { value: ctx }, createElement(B.AdminView, { activeOrgId: ORG, settings, setSettings, currentUser: 'Ann Admin', setActiveTab: noop, settingsDirtyRef: { current: false }, setSettingsDirty: noop, settingsSaveRef: did.save, openPanelId: panel }));
    };
    const s = mount(() => createElement(App), { nodeOf });
    await s.turns(12);
    const sent = (path = 'settings', method = 'PUT') => did.asked.filter((a) => a.method === method && a.path.split('?')[0] === path).map((a) => a.body);
    // A press whose save may refuse: the refusal is the control's own.
    const press = async (words) => { const p = s.button(words).props.onClick({ preventDefault() {}, stopPropagation() {}, currentTarget: { style: {} } }); await Promise.resolve(p).catch(() => {}); await s.turns(20); };
    return { s, did, sent, press };
};
const selects = (s) => s.all((n) => n.type === 'select');
// The one select offering `value`.
const offering = (s, value) => { const at = selects(s).filter((n) => s.all((o) => o.type === 'option' && !o.props.disabled && o.props.value === value, [n]).length); assert.equal(at.length, 1, `${at.length} selects offer ${value}`); return at[0]; };
// What a browser draws the select at: the option of its value, disabled or not. None of that value: its first option, which is the bug.
const shown = (s, sel) => {
    const all = s.all((n) => n.type === 'option', [sel]), at = all.filter((o) => String(o.props.value ?? s.textOf(o)) === String(sel.props.value ?? ''));
    assert.equal(at.length, 1, `REGRESSION: ${at.length} options of "${sel.props.value}" — the screen shows "${s.textOf(all[0])}"`);
    return `${s.textOf(at[0])}${at[0].props.disabled ? ' ✕' : ''}`;
};
const everyOptionHasAValue = (s, where) => { const all = s.all((n) => n.type === 'option'); assert.ok(all.length, `${where}: options drawn`); assert.deepEqual(all.filter((o) => o.props.value === undefined).map((o) => s.textOf(o)), [], `REGRESSION: ${where}: an option read by its text`); };

// ── Teams ──
const team = async (over, stored = {}, more) => {
    const out = await open('teams', { teams: [{ ...EAST, ...over }], territories: [{ id: 'w', name: 'West' }], verticalMarkets: ['Energy'], ...stored }, more), { s } = out;
    s.press(s.all((n) => n.type === 'div' && n.props.onClick && n.props.style?.gridTemplateColumns && s.textOf(n).includes('East'))[0]);
    return out;
};
test('HS1 a team on a territory and a vertical its lists lack shows both; an untouched Save sends them as they were', async () => {
    const { s, sent, press } = await team({ territory: 'NAM West', vertical: 'Rail' });
    assert.equal(shown(s, offering(s, 'West')), 'NAM West (not in your territories) ✕');
    assert.equal(shown(s, offering(s, 'Energy')), 'Rail (not in your verticals) ✕');
    everyOptionHasAValue(s, 'the team window');
    await press('Save changes');
    assert.deepEqual(sent().flatMap((b) => b.teams.map((t) => [t.territory, t.vertical])).slice(0, 1), [['NAM West', 'Rail']]);
    s.unmount?.();
    const on = await team({ territory: 'West', vertical: '' });
    assert.deepEqual([shown(on.s, offering(on.s, 'West')), shown(on.s, offering(on.s, 'Energy'))], ['West', '— None —']);
});
test('HS2 a team\'s manager who is no Admin or Manager now, whose access is off, or who is gone is drawn by name, never "none" and never an id', async () => {
    const says = async (managerId, users) => { const { s } = await team({ managerId }, {}, { users }); return shown(s, offering(s, 'usr_a')); };
    assert.equal(await says('usr_l', [TESS, LOU, BOB, ANN]), 'Lou Loose (not an active Admin or Manager) ✕');
    assert.equal(await says('usr_b', [TESS, LOU, { ...BOB, active: false }, ANN]), 'Bob Boss (not an active Admin or Manager) ✕');
    assert.equal(await says('user_usr_l', [TESS, LOU, BOB, ANN]), 'Lou Loose (not an active Admin or Manager) ✕', 'held by a Clerk id');
    assert.equal(await says('usr_gone', [TESS, LOU, BOB, ANN]), 'Unknown member (no longer a member) ✕');
    assert.equal(await says('usr_b', [TESS, LOU, BOB, ANN]), 'Bob Boss · Manager');
});

// ── Lead scoring ──
const SCORING = (rule) => ({ enabled: true, fit: { rules: [] }, engagement: { rules: [rule] }, buckets: { cold: [0, 40], warm: [41, 70], hot: [71, 100] } });
const NO_FIELD = { id: 'e1', op: 'equals', value: 'Demo', points: 10, label: 'Demo logged' };
const FIELDLESS = 'Engagement rule "Demo logged" reads a field of the lead, but none is picked — pick its field.';
test('HS3 a lead scoring rule shows the field and operator it holds, or that it holds none — never "Title" and "equals"', async () => {
    const at = async (rule) => { const { s } = await open('lead-scoring', { leadScoring: SCORING({ ...NO_FIELD, ...rule }) }); everyOptionHasAValue(s, 'lead scoring'); const [f, o] = [offering(s, 'title'), offering(s, 'recency')]; return [shown(s, f), shown(s, o), !!f.props.disabled]; };
    assert.deepEqual(await at({}), ['Pick a field… ✕', 'equals', false]);
    assert.deepEqual(await at({ field: 'budget', op: 'near' }), ['budget (not a field offered here) ✕', 'near (not an operator a rule knows) ✕', false]);
    assert.equal((await at({ op: 'recency' }))[0], '— ✕');
    assert.equal((await at({ op: 'recency' }))[2], true);
});
test('HS4 a Save over a rule that reads a field and names none is refused in words before anything is sent; one stored so saves', async () => {
    const recency = { ...NO_FIELD, op: 'recency' };
    const { s, sent, press, did } = await open('lead-scoring', { leadScoring: SCORING(recency) });
    s.type(offering(s, 'recency'), 'equals');
    await press('Save changes');
    assert.deepEqual(sent(), [], 'REGRESSION: a rule that scores on nothing sent');
    assert.ok(s.text().includes(FIELDLESS));
    await assert.rejects(async () => did.save.current(), /none is picked/, 'the leave guard\'s Save and continue stays');
    s.type(offering(s, 'title'), 'title'); await s.turns(2);
    assert.ok(!s.text().includes(FIELDLESS), 'gone once the rules change');
    await press('Save changes');
    assert.equal(sent()[0].leadScoring.engagement.rules[0].field, 'title');
    const held = await open('lead-scoring', { leadScoring: SCORING(NO_FIELD) });
    held.s.type(held.s.all((n) => n.type === 'input' && n.props.value === 'Demo logged')[0], 'Demo'); await held.press('Save changes');
    assert.deepEqual(held.sent().map((b) => b.leadScoring.engagement.rules), [[{ ...NO_FIELD, label: 'Demo' }]], 'as stored, never given a field');
});
const ME = { id: 'usr_me', clerkUserId: 'user_me', orgId: ORG, name: 'Me', email: 'me@itest.invalid', role: 'Admin', active: true, profile: {} };
const settingsRows = (extra) => (op) => {
    if (op.table === 'users') return [ME];
    if (op.table !== 'settings') return [];
    return op.kind === 'insert' ? [{ id: ORG }] : [{ id: ORG, orgId: ORG, extra, stages: [], updatedAt: new Date(0) }];
};
const call = async (f, r, role = 'Admin') => { let res; const h = await load(f); await ask(async (e, c) => (res = await h(e, c)), f, { qs: {}, ...r }, role); return { status: res.statusCode, body: JSON.parse(res.body), wrote: G.ops.filter((o) => ['insert', 'update'].includes(o.kind)) }; };
test('HS5 the server refuses such a rule named anew, by its axis and name, and never one the org holds', async () => {
    const put = async (leadScoring, stored) => { const r = await call('settings', { method: 'PUT', body: { leadScoring }, rows: settingsRows({ leadScoring: stored }) }); return [r.status, r.body.error, r.body.field, r.wrote.filter((o) => o.table === 'settings').length > 0]; };
    assert.deepEqual(await put(SCORING(NO_FIELD), undefined), [400, FIELDLESS, 'leadScoring', false], 'REGRESSION: stored');
    for (const op of ['matchesAny', 'in', 'notEquals', 'gte', 'lte', 'contains', 'exists']) assert.equal((await put(SCORING({ ...NO_FIELD, op, field: '  ' }), undefined))[0], 400, op);
    assert.equal((await put({ fit: { rules: [{ id: 'f1', field: 'title', op: 'equals', value: 'x', points: 1 }, { id: 'f2', op: 'exists', points: 1 }] } }, undefined))[1], 'Fit rule 2 reads a field of the lead, but none is picked — pick its field.');
    assert.equal((await put(SCORING({ ...NO_FIELD, points: 20, label: 'Demo' }), SCORING(NO_FIELD)))[0], 200, 'held: another figure of it saves');
    assert.equal((await put(SCORING({ ...NO_FIELD, op: 'notEquals' }), SCORING(NO_FIELD)))[0], 400, 'a new operator reads anew');
    assert.equal((await put(SCORING({ ...NO_FIELD, id: 'e2' }), SCORING(NO_FIELD)))[0], 400, 'another rule\'s gap excuses none');
    assert.equal((await put(SCORING(NO_FIELD), SCORING({ ...NO_FIELD, field: 'title' })))[0], 400, 'a field taken off');
    for (const op of ['recency', 'event']) assert.equal((await put(SCORING({ ...NO_FIELD, op }), undefined))[0], 200, op);
    for (const odd of [null, {}, { fit: null, engagement: {} }, { fit: { rules: [{ id: 'f1' }] } }]) assert.equal((await put(odd, undefined))[1], undefined, JSON.stringify(odd));
});

// ── The company ──
test('HS6 a company with no country says so; its Save writes none; one off the list is drawn and kept', async () => {
    const opened = async (companyCountry) => {
        const out = await open('company-profile', { companyCountry, companyCity: 'Reno' }), { s } = out, was = shown(s, offering(s, 'Canada'));
        everyOptionHasAValue(s, 'the company profile');
        s.type(s.field('City'), 'Tulsa'); await out.press('Save changes');
        return [was, out.sent()[0].companyCountry];
    };
    assert.deepEqual(await opened(''), ['— Not set —', ''], 'REGRESSION: a country nobody picked, saved with the city');
    assert.deepEqual(await opened(undefined), ['— Not set —', '']);
    assert.deepEqual(await opened('Mexico'), ['Mexico (not in the country list) ✕', 'Mexico']);
    assert.deepEqual(await opened('Canada'), ['Canada', 'Canada']);
    const none = await call('settings', { method: 'GET', rows: settingsRows({ companyCity: 'Reno' }) }), some = await call('settings', { method: 'GET', rows: settingsRows({ companyCountry: 'Canada' }) });
    const of = (r) => r.body.settings.companyCountry;
    assert.deepEqual([of(none), of(some)], ['', 'Canada'], 'nor does the server hand out one');
});

// ── KPI thresholds ──
const KPI = { k: 'Calls', unit: '', good: 5, ok: 3, poor: 1, custom: true };
const unitOf = async (kpi) => {
    const out = await open('kpi-settings', { kpiThresholds: [{ ...KPI, ...kpi }] }), { s } = out;
    const edit = () => { s.press(s.button('⋯')); s.press(s.button('Edit unit & format')); };
    edit();
    return { ...out, edit, box: () => s.all((n) => n.type === 'input' && n.props.type === 'checkbox'), unit: () => offering(s, 'count') };
};
test('HS7 a KPI\'s Unit reads what its row says: "count" for none, a unit off the list as itself', async () => {
    const none = await unitOf({});
    assert.equal(shown(none.s, none.unit()), 'count', 'REGRESSION: "%" under a row that says count');
    assert.equal(shown(none.s, (await unitOf({ unit: '$k' })).unit()), '$k');
    const pts = await unitOf({ unit: 'pts' });
    assert.equal(shown(pts.s, pts.unit()), 'pts (not a KPI unit) ✕');
    pts.s.press(pts.s.button('+ New KPI')); everyOptionHasAValue(pts.s, 'the KPI page');
});
test('HS8 "Lower is better" can be pressed: the unit editor closes only when the focus leaves it', async () => {
    const { s, box, sent, press } = await unitOf({ unit: 'd', good: 1, ok: 3, poor: 5, reverse: false });
    const inside = {}, editor = () => s.all((n) => n.props.onBlur && s.all((x) => x.type === 'input' && x.props.type === 'checkbox', [n]).length)[0];
    // The press as a browser makes it: the select loses the focus to the box, then the box is clicked.
    const blur = (to) => { for (const n of [...selects(s), editor()].filter((x) => x?.props.onBlur)) n.props.onBlur({ relatedTarget: to, currentTarget: { contains: (x) => x === inside } }); s.settle(); };
    blur(inside);
    assert.equal(box().length, 1, 'REGRESSION: the box gone before the click reached it');
    let stopped = 0; s.one((n) => n.type === 'label' && s.textOf(n) === 'Lower is better', 'its label').props.onMouseDown({ preventDefault: () => { stopped++; } });
    assert.equal(stopped, 1, 'a press on it moves no focus, where a browser gives a pressed box none');
    box()[0].props.onChange({ target: { checked: true } }); s.settle();
    blur(null);
    assert.equal(box().length, 0, 'the focus gone, it closes');
    assert.ok(s.text().includes('lower is better'));
    await press('Save changes');
    assert.equal(sent()[0].kpiThresholds[0].reverse, true);
});

// ── Custom fields, automations, approval tiers, quote defaults, exports ──
test('HS9 a custom field\'s type off the list is drawn as itself, and its rename keeps it', async () => {
    const { s, sent, press } = await open('custom-fields', { customFieldsByObject: { Accounts: [{ label: 'Region', api: 'region', type: 'Colour', required: false, visibility: 'Detail' }] } });
    s.press(s.all((n) => n.type === 'button' && s.textOf(n) === '⋯')[0]);
    s.press(s.button('Edit field'));
    const type = selects(s).find((n) => s.textOf(n).includes('Colour'));
    assert.ok(type, 'REGRESSION: the type it holds is nowhere on the select');
    assert.equal(shown(s, type), 'Colour (not a field type) ✕');
    s.type(s.all((n) => n.type === 'input' && n.props.value === 'Region')[0], 'Area');
    s.press(s.button('Save'));
    s.press(s.button('+ New field')); everyOptionHasAValue(s, 'custom fields');
    await press('Save changes');
    assert.deepEqual(sent()[0].customFieldsByObject.Accounts.map((f) => [f.label, f.type]), [['Area', 'Colour']]);
});
test('HS10 an automation\'s action the app does not run is drawn as itself in the editor and in its review', async () => {
    const rule = { id: 'auto_1', name: 'Follow up', triggerEvent: 'opportunity.created', conditions: [], actions: [{ type: 'send_fax', params: {} }, { type: 'create_task', params: { title: 'Call', priority: 'High' } }], active: true };
    const { s } = await open('automations', {}, { get: (p) => (p.startsWith('automations') ? { automations: [rule] } : undefined) });
    s.press(s.all((n) => n.props?.onClick && s.textOf(n) === '⋯')[0]);
    s.press(s.all((n) => n.type === 'div' && n.props.onClick && s.textOf(n).endsWith('Edit')).at(-1));
    const step = (words) => s.press(s.all((n) => n.type === 'div' && n.props.onClick && s.textOf(n).replace(/^[\d✓]+\s*/, '') === words)[0]);
    step('Actions');
    const [fax, task] = selects(s).filter((n) => s.all((o) => o.props.value === 'create_task' && o.type === 'option', [n]).length);
    assert.equal(shown(s, fax), 'send_fax (not an action a rule runs) ✕');
    assert.ok(!shown(s, task).endsWith('✕'));
    everyOptionHasAValue(s, 'the actions');
    step('Review');
    assert.ok(s.text().includes('send_fax (not an action a rule runs)'), 'REGRESSION: a nameless line');
});
test('HS11 an approver a tier holds: whose role changed, or gone, in words and never by id', async () => {
    const tiers = (id) => ({ approvalRouting: 'person', approvalTiers: [{ id: 'rep', label: 'Rep', maxDiscount: 0.1 }, { id: 'vp', label: 'VP', maxDiscount: 1, approverUserId: id }] });
    for (const [id, words] of [['usr_l', 'Lou Loose (not an active Admin or Manager)'], ['usr_x', 'Unknown member (no longer a member)'], ['usr_n', 'A member (not an active Admin or Manager)']]) {
        const { s } = await open('approval-tiers', tiers(id), { users: [TESS, LOU, BOB, ANN, row('usr_n', '')] });
        assert.deepEqual(selects(s).filter((n) => n.props.value === id).map((n) => shown(s, n)), [`${words} ✕`]);
        assert.ok(!s.text().includes(id));
    }
});
test('HS12 the quote defaults, the fiscal year and the export page: each held value in its own words, each option with a value', async () => {
    const q = await open('quote-templates', { quoteDefaults: { paymentTerms: 'Net 7', issueDate: 'Friday', validity: '7 days', autoRenew: 'Yes', currency: 'CHF', signOff: 'Fax' } });
    assert.deepEqual(q.s.all((n) => n.type === 'option' && n.props.disabled).map((n) => q.s.textOf(n)).filter((w) => w.includes('(not ')), ['Net 7 (not in your payment terms)', 'Friday (not an issue date)', '7 days (not a validity period)', 'Yes (not an auto-renew clause)', 'CHF (not a currency offered here)', 'Fax (not a sign-off method)']);
    for (const p of ['export', 'features', 'fiscal-year']) { const { s } = await open(p, { byokProvider: 'Anthropic', aiEnabled: true, aiScoringEnabled: true }); if (s.all((n) => n.type === 'option').length) everyOptionHasAValue(s, p); }
});

// ── Territories, roles ──
test('HS13 a territory\'s owner and reps are labelled by the role they have — a Sales Rep, never "User"', async () => {
    const { s } = await open('territories', { territories: [{ id: 'w', name: 'West', parent: '', rule: '', ownerId: 'usr_x', owner: 'Old Name', repIds: [] }] });
    s.press(s.all((n) => n.type === 'button' && s.textOf(n) === '⋯')[0]);
    const items = s.all((n) => n.type === 'button').map((n) => s.textOf(n));
    s.press(s.button('Assign owner'));
    const owner = offering(s, 'usr_b'), words = s.all((n) => n.type === 'option', [owner]).map((n) => s.textOf(n));
    assert.equal(shown(s, owner), 'Old Name (not in your member list) ✕');
    assert.ok(words.includes('Bob Boss · Manager') && !words.some((w) => /· User$/.test(w)), `REGRESSION: the stored role word — ${words}`);
    const reps = await open('territories', { territories: [{ id: 'w', name: 'West', parent: '', rule: '', ownerId: '', repIds: [] }] });
    reps.s.press(reps.s.all((n) => n.type === 'button' && reps.s.textOf(n) === '⋯')[0]);
    reps.s.press(reps.s.button(items.find((w) => /reps/i.test(w))));
    const names = reps.s.all((n) => n.type === 'div' && reps.s.textOf(n) === 'Sales Rep').length;
    assert.ok(names >= 2 && !reps.s.all((n) => n.type === 'div' && reps.s.textOf(n) === 'User').length, 'REGRESSION: "User" under a Sales Rep');
});
test('HS14 a member\'s role the app does not have is said so', async () => {
    const { s } = await open('users', {}, { users: [{ ...TESS, role: 'Owner', userType: 'Owner' }, BOB, ANN] });
    s.press(s.all((n) => n.props?.onClick && s.textOf(n).includes('Tess Rep')).at(-1)); await s.turns(12);
    const role = offering(s, 'Technician');
    assert.equal(s.textOf(s.all((n) => n.type === 'option', [role])[0]), 'Owner (not a role in this app)');
    everyOptionHasAValue(s, "a member's page");
});

// ── Invitations ──
test('HS15 an invitation on a team or a territory taken off the list meanwhile is drawn as itself and refused in words before any goes', async () => {
    const start = { teams: [EAST, { id: 't2', name: 'North  Two', repIds: [] }], territories: [{ id: 'w', name: 'Gulf  West' }] };
    const row1 = async () => {
        const out = await open('users', start), { s } = out;
        s.press(s.button('Invite users'));
        s.type(s.one((n) => n.props.placeholder === 'user@company.com', 'the address'), 'pat@x.invalid');
        const pick = (words, v) => { const sel = selects(s).find((n) => s.all((o) => o.type === 'option' && s.textOf(o) === words, [n]).length); s.type(sel, v ?? s.all((o) => o.type === 'option' && s.textOf(o) === words, [sel])[0].props.value); };
        return { ...out, pick, send: async () => { s.press(s.one((n) => n.type === 'button' && /^Send 1 invite/.test(s.textOf(n)), 'Send')); await s.turns(20); } };
    };
    for (const [key, words, held, said] of [['teams', 'North Two', 'North Two (not in your teams) ✕', '“North  Two” is not in your teams now — pick another.'], ['territories', 'Gulf West', 'Gulf West (not in your territories) ✕', '“Gulf  West” is not in your territories now — pick another.']]) {
        const { s, did, sent, pick, send } = await row1();
        pick(words); everyOptionHasAValue(s, 'the invite page');   // two spaces in the name: read by its text it was sent with one
        did.setSettings((prev) => ({ ...prev, [key]: key === 'teams' ? [EAST] : [] })); s.settle();
        assert.deepEqual(selects(s).filter((n) => s.textOf(n).includes(words)).map((n) => shown(s, n)), [held]);
        await send();
        assert.deepEqual(sent('users', 'POST'), [], 'REGRESSION: invited onto one no list holds');
        assert.ok(s.text().includes(said.replace(/ +/g, ' ')), s.text().slice(0, 900));
    }
    const ok = await row1(); ok.pick('North Two'); ok.pick('Gulf West'); await ok.send();
    assert.deepEqual(ok.sent('users', 'POST').flatMap((b) => b.invites.map((i) => [i.team, i.territory])), [['North  Two', 'Gulf  West']], 'each name as the list holds it');
});

// ── The profile panel's alerts ──
const KAREN = { id: 'usr_k', name: 'Karen Lee', firstName: 'Karen', lastName: 'Lee', email: 'k@x.invalid', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, role: 'Admin' };
test('HS16 how a member is told of an alert is drawn as stored; a word the app does not know is no "Instant"', async () => {
    globalThis.fetch = async () => json(200, {}); B.setRequestOrg(ORG);
    const me = { ...KAREN, notificationPrefs: { dealAssigned: { enabled: true, mode: 'weekly' }, stageChanged: { enabled: true, mode: 'digest' } } }, noop = () => {};
    const App = () => {
        const [show, setShow] = B.useState(false), [form, setForm] = B.useState({});
        const ctx = { settings: { users: [me] }, setSettings: noop, currentUser: 'Karen Lee', userRole: 'Admin', clerkUser: { emailAddresses: [{ emailAddress: 'k@x.invalid' }], primaryEmailAddress: { emailAddress: 'k@x.invalid' } }, isMobile: false, accounts: [], contacts: [], opportunities: [], tasks: [], loads: { profile: READ }, retryLoads: noop, myProfileHere: me, activeTab: 'home', setActiveTab: noop, setQuickLogOpen: noop, calendarEvents: [], fetchCalendarEvents: noop, setCalConnectResult: noop, setProfileTabAsk: noop, activeOrgId: ORG, escapeBlocked: () => false, anyLayerOpen: () => false };
        return createElement(B.AppProvider, { value: ctx }, createElement(B.AppHeader, { showProfilePanel: show, setShowProfilePanel: setShow, profileForm: form, setProfileForm: setForm, myProfile: me, setMyProfile: noop, notifications: [], setGlobalSearch: noop, setShowSearchResults: noop, setShowNotifications: noop, globalSearch: '' }));
    };
    const s = mount(() => createElement(App), { nodeOf });
    s.press(s.one((n) => /click for profile/.test(n.props.title || ''), 'the avatar')); s.press(s.button('🔔 Notifications'));
    const modes = selects(s).filter((n) => s.all((o) => o.type === 'option' && o.props.value === 'digest', [n]).length).map((n) => shown(s, n));
    assert.equal(modes.filter((m) => m === 'weekly (not a way to be told) ✕').length, 1, `REGRESSION: drawn as Instant — ${modes}`);
    assert.ok(modes.includes('Digest') && modes.includes('Instant'));
});
const prefs = (mode) => ({ dealAssigned: { enabled: true, mode } });
test('HS17 the server refuses a mode named anew that is neither, on a member\'s own save, another\'s and a new member; a held one stands', async () => {
    const rowOf = (id, mode) => ({ ...ME, id, clerkUserId: id === 'usr_me' ? 'user_me' : null, email: `${id}@itest.invalid`, role: id === 'usr_me' ? 'Admin' : 'User', profile: { status: 'Active', ...(mode ? { notificationPrefs: prefs(mode) } : {}) } });
    const save = async (r, held) => {
        const people = [rowOf('usr_me', held), rowOf('usr_rae', held)];
        const a = await call('users', { ...r, rows: (op) => { if (op.table !== 'users') return op.table === 'settings' ? [{ id: ORG, orgId: ORG, extra: {} }] : []; if (op.kind !== 'select') return [people[1]]; const { params } = op.sql ? op.sql() : { params: [] }; return people.filter((p) => !params.some((x) => /^usr_/.test(x)) || params.includes(p.id)); } });
        return [a.status, a.body.error, a.body.field];
    };
    const said = [400, '"weekly" is not a way to be told of an alert — choose Instant or Digest.', 'notificationPrefs'];
    for (const [what, r] of [['own', { method: 'PUT', qs: { me: 'true' }, body: { id: 'usr_me', notificationPrefs: prefs('weekly') } }], ['another\'s', { method: 'PUT', body: { id: 'usr_rae', notificationPrefs: prefs('weekly') } }]]) {
        G.sql = true;
        assert.deepEqual(await save(r), said, `REGRESSION: ${what} — an alert never sent`);
        assert.equal((await save(r, 'weekly'))[0], 200, `${what}: the one the row holds`);
        for (const mode of ['instant', 'digest', undefined, null]) assert.equal((await save({ ...r, body: { ...r.body, notificationPrefs: prefs(mode) } }))[0], 200, `${what}: ${mode}`);
    }
    assert.deepEqual(await save({ method: 'POST', body: { name: 'New One', email: 'new@itest.invalid', role: 'User', notificationPrefs: prefs('weekly') } }), said, 'a new member');
    assert.notEqual((await save({ method: 'PUT', body: { id: 'usr_rae', notificationPrefs: { digest: true, x: null } } }))[2], 'notificationPrefs', 'an entry with no mode');
});
