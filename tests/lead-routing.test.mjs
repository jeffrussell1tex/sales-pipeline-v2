// tests/lead-routing.test.mjs — who a new lead goes to from the lead window (state §0.388; Jeff, 21 Dec: "All three",
// "Features → Lead routing", "The lead window only", "Admins only"; guide §18b202). One setting of the org's,
// `settings.leadRouting` — Round-robin (the default), Whoever creates it, Unassigned — read through src/utils/leadRouting.js
// by the settings endpoint, the Features panel and the lead window. THE GUARD: the rule run; the endpoint run with the
// database faked (tests/gates/engine.mjs); the lead window and the Features panel mounted, pressed and saved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { LEAD_ROUTINGS, DEFAULT_LEAD_ROUTING, LEAD_ROUTING_LABELS, LEAD_ROUTING_REFUSAL, cleanLeadRouting, leadRoutingModeOf, leadRoutingRefused, routedOwnerOf, routedOwnerWords } from '../src/utils/leadRouting.js';

const G = globalThis.__gates;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');

test('LR1 the rule: three choices, the round-robin when none or another; the window\'s own pick first, then the setting\'s', () => {
    assert.deepEqual([...LEAD_ROUTINGS], ['roundRobin', 'me', 'unassigned']);
    assert.equal(DEFAULT_LEAD_ROUTING, 'roundRobin');
    assert.deepEqual(LEAD_ROUTINGS.map((v) => LEAD_ROUTING_LABELS[v]), ['Round-robin', 'Whoever creates it', 'Unassigned']);
    assert.deepEqual([undefined, null, '', 'skills', 'Me', 'me', 'unassigned', 'roundRobin'].map(cleanLeadRouting),
        ['roundRobin', 'roundRobin', 'roundRobin', 'roundRobin', 'roundRobin', 'me', 'unassigned', 'roundRobin'], 'REGRESSION: a value off the list ran as itself');
    assert.deepEqual([leadRoutingModeOf(null), leadRoutingModeOf({}), leadRoutingModeOf({ leadRouting: 'me' })], ['roundRobin', 'roundRobin', 'me']);
    assert.deepEqual(['me', 'roundRobin', 'unassigned'].map(leadRoutingRefused), [null, null, null]);
    assert.deepEqual([leadRoutingRefused('skills'), leadRoutingRefused(null), leadRoutingRefused(undefined)], [LEAD_ROUTING_REFUSAL, LEAD_ROUTING_REFUSAL, LEAD_ROUTING_REFUSAL]);
    const routing = { assignee: { value: 'usr_k', label: 'Karen' }, rule: 'Round-robin', rrPos: 1, total: 2, load: 0 };
    // the setting's
    assert.deepEqual(routedOwnerOf('roundRobin', { routing, myId: 'usr_j' }), { id: 'usr_k', unassigned: false, how: 'auto' });
    assert.deepEqual(routedOwnerOf('me', { routing, myId: 'usr_j' }), { id: 'usr_j', unassigned: false, how: 'setting' });
    assert.deepEqual(routedOwnerOf('unassigned', { routing, myId: 'usr_j' }), { id: null, unassigned: true, how: 'setting' });
    assert.deepEqual(routedOwnerOf('me', { routing, myId: null }), { id: null, unassigned: true, how: 'setting', noMe: true }, 'REGRESSION: "Whoever creates it" with no member row named nobody, unsaid');
    assert.deepEqual(routedOwnerOf('roundRobin', { routing: null, myId: 'usr_j' }), { id: null, unassigned: false, how: 'none' }, 'no member to give it to');
    assert.deepEqual(routedOwnerOf('skills', { routing, myId: 'usr_j' }), { id: 'usr_k', unassigned: false, how: 'auto' }, 'a value off the list: the round-robin');
    // the window's own pick wins
    assert.deepEqual(routedOwnerOf('unassigned', { manual: 'usr_b', routing, myId: 'usr_j' }), { id: 'usr_b', unassigned: false, how: 'manual' });
    assert.deepEqual(routedOwnerOf('me', { manualUnassigned: true, routing, myId: 'usr_j' }), { id: null, unassigned: true, how: 'manual' });
    assert.deepEqual(routedOwnerOf('roundRobin', { manual: 'usr_b', manualUnassigned: true, routing }), { id: null, unassigned: true, how: 'manual' }, '"Leave unassigned" is the pick');
    // the words under the owner
    assert.equal(routedOwnerWords('roundRobin', routedOwnerOf('roundRobin', { routing }), routing), 'Round-robin · position 1/2 · 0 active leads');
    assert.equal(routedOwnerWords('roundRobin', routedOwnerOf('roundRobin', { routing: { ...routing, load: 1 } }), { ...routing, load: 1 }), 'Round-robin · position 1/2 · 1 active lead');
    assert.equal(routedOwnerWords('me', routedOwnerOf('me', { myId: 'usr_j' }), routing), 'Lead routing: Whoever creates it (set by an Admin, Settings → Features).');
    assert.ok(routedOwnerWords('unassigned', routedOwnerOf('unassigned', {}), routing).startsWith('Lead routing: Unassigned (set by an Admin, Settings → Features). Goes to the unassigned pool'));
    assert.ok(routedOwnerWords('me', routedOwnerOf('me', { myId: null }), routing).includes('this lead will be unassigned'));
    assert.equal(routedOwnerWords('me', routedOwnerOf('me', { manual: 'usr_b' }), routing), null, 'a pick of the window\'s own says nothing of the setting');
    assert.equal(routedOwnerWords('roundRobin', routedOwnerOf('roundRobin', {}), null), null);
    assert.equal(routedOwnerWords('roundRobin', null, routing), null);
});

// ── The endpoint ───────────────────────────────────────────────────────────────────────────────

const auth = (userRole) => ({ userId: 'user_me', orgId: 'org_a', userRole, managedReps: [], error: null });
const ME = { id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Me', email: 'me@itest.invalid', role: 'Admin', active: true, profile: {} };
const run = async (method, body, { role = 'Admin', extra = {} } = {}) => {
    invalidateRoster();
    Object.assign(G, { ops: [], sql: false, execute: null, auth: auth(role), rows: (op) => {
        if (op.table === 'users') return [{ ...ME, role }];
        if (op.table === 'settings') return op.kind === 'insert' ? [{ id: 'org_a' }] : [{ id: 'org_a', orgId: 'org_a', extra, stages: [], updatedAt: new Date(0) }];
        return [];
    } });
    const r = await (await load('settings'))({ httpMethod: method, headers: {}, queryStringParameters: {}, body: body ? JSON.stringify(body) : null }, {});
    return { status: r.statusCode, body: JSON.parse(r.body), ops: G.ops };
};
const written = (r) => r.ops.filter((o) => o.kind === 'insert' && o.table === 'settings');

test('LR2 the settings endpoint: the GET answers the setting as it runs; a save naming one of the three stores it, any other a 400 in words, nothing written; an Admin\'s alone', async () => {
    for (const [stored, shown] of [[undefined, 'roundRobin'], ['me', 'me'], ['unassigned', 'unassigned'], ['skills', 'roundRobin']]) {
        const got = await run('GET', null, { extra: stored === undefined ? {} : { leadRouting: stored } });
        assert.equal(got.status, 200);
        assert.equal(got.body.settings?.leadRouting, shown, `REGRESSION: stored ${stored} read as ${got.body.settings?.leadRouting}`);
    }
    const bad = await run('PUT', { leadRouting: 'skills' });
    assert.deepEqual([bad.status, bad.body], [400, { error: LEAD_ROUTING_REFUSAL, field: 'leadRouting' }], 'REGRESSION: a value off the list stored');
    assert.equal(written(bad).length, 0, 'nothing written');
    const none = await run('PUT', { leadRouting: null });
    assert.equal(none.status, 400, 'a null names no choice');
    const ok = await run('PUT', { leadRouting: 'me' });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(written(ok)[0]?.given?.extra?.leadRouting, 'me', 'REGRESSION: the choice never reached the row');
    // a save of another key keeps the stored one, read as it runs
    const other = await run('PUT', { quotesEnabled: true }, { extra: { leadRouting: 'unassigned' } });
    assert.equal(other.status, 200);
    assert.ok(!('leadRouting' in (written(other)[0]?.given?.extra || {})), 'a save not naming it writes none of it');
    for (const role of ['Manager', 'User']) {
        const r = await run('PUT', { leadRouting: 'me' }, { role });
        assert.equal(r.status, 403, `REGRESSION: a ${role} changed the org's lead routing`);
        assert.equal(written(r).length, 0);
    }
});

// ── The lead window ───────────────────────────────────────────────────────────────────────────

let built = null;
const app = () => (built ??= bundleOf(`export { default as LeadModal } from './src/components/modals/LeadModal.jsx';
    export { FeaturesDetail } from './src/Tabs/settings/data/FeaturesDetail.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';`));

const JEFF = { id: 'usr_j', name: 'Jeff Admin', userType: 'Admin', active: true, orgId: 'org_a', clerkUserId: 'user_j' };
const KAREN = { id: 'usr_k', name: 'Karen Rep', userType: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_k' };
const BOB = { id: 'usr_b', name: 'Bob Manager', userType: 'Manager', active: true, orgId: 'org_a', clerkUserId: 'user_b' };
const ok = (body = {}) => ({ ok: true, status: 200, statusText: '', json: async () => body });

const openLead = ({ leadRouting, role = 'Admin', me = 'usr_j', currentUser = 'Jeff Admin', users = [JEFF, KAREN, BOB] } = {}) => {
    page();
    const { LeadModal, AppProvider, setRequestOrg } = app();
    setRequestOrg('org_a');
    const st = { sent: [], closed: 0 };
    globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
        if (method === 'GET') return ok({});
        const b = body ? JSON.parse(body) : null;
        st.sent.push([method, url, b]);
        return ok({ lead: b });
    };
    const settings = { users, ...(leadRouting === undefined ? {} : { leadRouting }) };
    const draw = () => createElement(AppProvider, { value: {
        leads: [], contacts: [], settings, showConfirm: () => {}, canSeeAll: role !== 'User', currentUser, myIdHere: me, activeOrgId: 'org_a', userRole: role,
        escapeBlocked: () => false } }, createElement(LeadModal, { onClose: () => { st.closed++; }, onSaved: () => {}, onSavedOpenCockpit: () => {} }));
    st.screen = mount(draw);
    const s = st.screen;
    const input = (ph) => s.one((n) => n.type === 'input' && n.props.placeholder === ph, ph);
    st.fill = () => {
        s.type(input('First name'), 'Tess'); s.type(input('Last name'), 'Lead'); s.type(input('Company name'), 'Tess Co');
        s.type(input('email@company.com'), 'tess@example.invalid');
        s.press(s.all((n) => n.type === 'div' && !!n.props.onClick && /Select source|Pick a source|Source/i.test(s.textOf(n)) && n.props.style?.padding === '8px 10px')[0] || s.all((n) => n.type === 'div' && !!n.props.onClick && n.props.style?.padding === '8px 10px')[0]);
        s.press(s.all((n) => n.type === 'div' && !!n.props.onClick && s.textOf(n).trim() === 'Referral')[0]);
    };
    // The Routing panel's words, from its label to the next panel's.
    st.routing = () => { const t = s.text(); const i = t.indexOf('Routing'); return t.slice(i, t.indexOf('Enrichment', i)); };
    // the tag beside the owner: Auto, You, Lead routing, Manual
    st.tags = () => s.all((n) => n.type === 'span' && n.props.style?.fontSize === 9.5).map((n) => s.textOf(n).trim());
    st.pick = (words) => {
        s.press(s.one((n) => n.type === 'div' && !!n.props.onClick && s.textOf(n).trim() === 'Reassign manually →', 'Reassign manually'));
        // the drawn text spaces each piece of a line: compared with no spaces
        s.press(s.all((n) => n.type === 'div' && !!n.props.onClick && s.textOf(n).replace(/\s/g, '') === words.replace(/\s/g, ''))[0]);
    };
    st.save = async () => { s.press(s.button('Save & add another')); await s.turns(); return st.sent.at(-1)?.[2]; };
    return st;
};

test('LR3 the lead window: the setting\'s owner shown and sent — the round-robin\'s, the maker\'s by id, or none for the pool; a value off the list the round-robin', async () => {
    // Round-robin (the default — none saved): Karen, the one Sales Rep, as every lead window chose before there was a setting
    for (const leadRouting of [undefined, 'roundRobin', 'skills']) {
        const rr = openLead({ leadRouting });
        assert.ok(rr.routing().includes('Karen Rep') && rr.routing().includes('Round-robin · position 1/1'), rr.routing());
        assert.deepEqual(rr.tags(), ['Auto']);
        rr.fill();
        const sent = await rr.save();
        assert.equal(sent?.ownerId, 'usr_k', `REGRESSION: ${leadRouting} — the round-robin's member not sent`);
        assert.equal(sent?.assignedTo, '');
    }
    // Whoever creates it: the maker, by app id
    const me = openLead({ leadRouting: 'me' });
    assert.ok(me.routing().includes('Jeff Admin') && me.routing().includes('You') && me.routing().includes('Lead routing: Whoever creates it (set by an Admin, Settings → Features).'), me.routing());
    assert.ok(!me.routing().includes('Karen Rep'));
    assert.deepEqual(me.tags(), ['You']);
    me.fill();
    assert.equal((await me.save())?.ownerId, 'usr_j', 'REGRESSION: "Whoever creates it" gave the lead to someone else');
    // Unassigned: no member named — the server's pool seed for an Admin or a Manager
    const pool = openLead({ leadRouting: 'unassigned' });
    assert.ok(pool.routing().includes('Unassigned') && pool.routing().includes('Lead routing: Unassigned (set by an Admin, Settings → Features).'), pool.routing());
    assert.ok(!pool.routing().includes('No reps configured'), 'REGRESSION: the pool said as no reps');
    assert.deepEqual(pool.tags(), ['Lead routing'], 'the pool by the setting, so tagged');
    assert.equal(pool.routing().split('Goes to the unassigned pool').length - 1, 1, 'REGRESSION: the pool said twice — the setting\'s words and a pick\'s');
    pool.fill();
    const pooled = await pool.save();
    assert.ok(pooled && !('ownerId' in pooled), 'REGRESSION: a lead routed to the pool named a member');
    assert.equal(pooled.assignedTo, '', 'the blank the server reads as "leave unassigned"');
    // A Manager: the setting holds for them too
    const bob = openLead({ leadRouting: 'me', role: 'Manager', me: 'usr_b', currentUser: 'Bob Manager' });
    bob.fill();
    assert.equal((await bob.save())?.ownerId, 'usr_b');
});

test('LR4 the lead window: its own pick wins over the setting, Reset goes back to it; no member row here is unassigned and said; a Sales Rep\'s lead is hers whatever it says', async () => {
    const pick = openLead({ leadRouting: 'unassigned' });
    pick.pick('Karen Rep');
    assert.ok(pick.routing().includes('Karen Rep') && !pick.routing().includes('Lead routing: Unassigned'), pick.routing());
    assert.deepEqual(pick.tags(), ['Manual']);
    pick.fill();
    assert.equal((await pick.save())?.ownerId, 'usr_k', 'REGRESSION: the setting overrode the member picked');
    const reset = openLead({ leadRouting: 'unassigned' });
    reset.pick('Karen Rep');
    reset.pick('↺ Reset to Lead routing (Unassigned)');
    assert.ok(reset.routing().includes('Lead routing: Unassigned'), reset.routing());
    reset.fill();
    assert.ok(!('ownerId' in (await reset.save())), 'Reset: the setting again');
    const leave = openLead({ leadRouting: 'me' });
    leave.pick('◌ Leave unassigned');
    assert.ok(leave.routing().includes('Goes to the unassigned pool') && !leave.routing().includes('Lead routing:'), leave.routing());
    leave.fill();
    assert.ok(!('ownerId' in (await leave.save())), 'REGRESSION: "Leave unassigned" sent the maker');
    // "Whoever creates it" while the roster read lacks the maker: named by the caller's name, never "No reps configured"
    const unlisted = openLead({ leadRouting: 'me', users: [KAREN, BOB] });
    assert.ok(unlisted.routing().includes('Jeff Admin') && !unlisted.routing().includes('No reps configured'), unlisted.routing());
    unlisted.fill();
    assert.equal((await unlisted.save())?.ownerId, 'usr_j');
    // "Whoever creates it" with no member row in this org: unassigned, said
    const noRow = openLead({ leadRouting: 'me', me: null });
    assert.ok(noRow.routing().includes('you are not a member of this workspace yet'), noRow.routing());
    noRow.fill();
    assert.ok(!('ownerId' in (await noRow.save())));
    // A Sales Rep: hers, whatever the setting
    const rep = openLead({ leadRouting: 'unassigned', role: 'User', me: 'usr_k', currentUser: 'Karen Rep' });
    assert.ok(rep.routing().includes('Karen Rep') && rep.routing().includes('New leads you create are yours.') && !rep.routing().includes('Lead routing:'), rep.routing());
    rep.fill();
    assert.ok(!('ownerId' in (await rep.save())), 'a rep names no owner: the server makes it hers');
});

// ── The Features panel ─────────────────────────────────────────────────────────────────────────

const openFeatures = (stored, { hold = false } = {}) => {
    page();
    const { FeaturesDetail, setRequestOrg } = app();
    setRequestOrg('org_a');
    const st = { sent: [], dirty: [] };
    globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
        if (method === 'GET') return ok({ checked: false });
        const b = body ? JSON.parse(body) : null;
        st.sent.push([method, url, b]);
        if (hold) return new Promise((r) => { st.release = () => r(ok({ success: true, revs: {} })); });
        return ok({ success: true, revs: {} });
    };
    let settings = { featureFlags: {}, revs: {}, ...(stored === undefined ? {} : { leadRouting: stored }) };
    const saveRef = { current: null };
    st.screen = mount(() => createElement(FeaturesDetail, { settings, setSettings: (f) => { settings = typeof f === 'function' ? f(settings) : f; }, onBack: () => {},
        setSettingsDirty: (d) => st.dirty.push(d), settingsSaveRef: saveRef }));
    st.saveRef = saveRef;
    st.settings = () => settings;
    const s = st.screen;
    st.radios = () => s.all((n) => n.type === 'button' && n.props.role === 'radio').map((n) => [s.textOf(n).trim(), n.props['aria-checked']]);
    st.choose = (words) => s.press(s.one((n) => n.type === 'button' && n.props.role === 'radio' && s.textOf(n).trim() === words, words));
    return st;
};

test('LR5 Features → Lead routing: live, its three choices where a switch stood, the stored one marked; a choice saved with the panel; counted with no flag', async () => {
    // each panel opened hands fetch its own recorder: the ones only looked at first
    assert.deepEqual(openFeatures(undefined).radios().map((r) => r[1]), [true, false, false], 'none saved: Round-robin, as it runs');
    assert.deepEqual(openFeatures('skills').radios().map((r) => r[1]), [true, false, false], 'a value off the list: Round-robin, as it runs');
    const st = openFeatures('me');
    const s = st.screen;
    assert.ok(s.text().includes('Lead routing Live') && s.text().includes('Who a new lead goes to when an Admin or Manager makes it in the lead window.'), 'REGRESSION: still "Coming soon"');
    assert.ok(!s.text().includes('skill-based'), 'words for what does not exist came off');
    assert.equal(s.labelled('Lead routing').props.role, 'radiogroup');
    assert.deepEqual(st.radios(), [['Round-robin', false], ['Whoever creates it', true], ['Unassigned', false]]);
    // the count of flags on: Lead routing is none of them
    assert.ok(/Feature flags \(\d+ \/ 17 on\)/.test(s.text()), s.text().match(/Feature flags \([^)]*\)/)?.[0]);
    st.choose('Whoever creates it');
    assert.equal(st.dirty.filter(Boolean).length, 0, 'the one marked: nothing to save');
    st.choose('Unassigned');
    assert.deepEqual(st.radios().map((r) => r[1]), [false, false, true]);
    assert.equal(st.dirty.at(-1), true, 'REGRESSION: a choice left the panel clean — the leave guard never asks');
    await st.saveRef.current();
    await s.turns();
    const put = st.sent.find(([m]) => m === 'PUT');
    assert.equal(put?.[2]?.leadRouting, 'unassigned', 'REGRESSION: the choice never sent');
    assert.equal(st.settings().leadRouting, 'unassigned', 'the app\'s copy holds it once saved');
    // Live and Coming soon: the filters find it where it stands
    const chip = (w) => s.press(s.one((n) => n.type === 'span' && !!n.props.onClick && s.textOf(n).trim() === w, w));
    chip('Coming soon');
    assert.ok(!s.text().includes('Who a new lead goes to'), 'REGRESSION: Lead routing still listed as coming soon');
    chip('Live');
    assert.equal(st.radios().length, 3, 'REGRESSION: Lead routing not among the live features');
    // while a save is out the choices hold
    const busy = openFeatures('me', { hold: true });
    busy.choose('Unassigned');
    const out = busy.saveRef.current();
    await busy.screen.turns();
    assert.ok(busy.screen.all((n) => n.type === 'button' && n.props.role === 'radio').every((n) => n.props.disabled), 'REGRESSION: a choice pressable while its save is out');
    busy.release();
    await out;
    await busy.screen.turns();
    assert.ok(busy.screen.all((n) => n.type === 'button' && n.props.role === 'radio').every((n) => !n.props.disabled));
});
