// tests/lead-routing.test.mjs — who a new lead goes to from the lead window (state §0.388; Jeff, 21 Dec: "All three",
// "Features → Lead routing", "The lead window only", "Admins only"; guide §18b202). One setting of the org's,
// `settings.leadRouting` — Round-robin (the default), Whoever creates it, Unassigned — read through src/utils/leadRouting.js
// by the settings endpoint, its page in Settings → Sales process (§0.411) and the lead window. THE GUARD: the rule run; the endpoint run with the
// database faked (tests/gates/engine.mjs); the lead window and the page mounted, pressed and saved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { LEAD_ROUTINGS, DEFAULT_LEAD_ROUTING, LEAD_ROUTING_LABELS, LEAD_ROUTING_REFUSAL, cleanLeadRouting, leadRoutingMeans, leadRoutingModeOf, leadRoutingRefused, routedOwnerOf, routedOwnerWords } from '../src/utils/leadRouting.js';
import { leadRouteOptionsOf } from '../src/utils/ownerPicks.js';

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
    assert.equal(routedOwnerWords('me', routedOwnerOf('me', { myId: 'usr_j' }), routing), 'Lead routing: Whoever creates it (set by an Admin, Settings → Lead routing).');
    assert.ok(routedOwnerWords('unassigned', routedOwnerOf('unassigned', {}), routing).startsWith('Lead routing: Unassigned (set by an Admin, Settings → Lead routing). Goes to the unassigned pool'));
    assert.ok(routedOwnerWords('me', routedOwnerOf('me', { myId: null }), routing).includes('this lead will be unassigned'));
    assert.equal(routedOwnerWords('me', routedOwnerOf('me', { manual: 'usr_b' }), routing), null, 'a pick of the window\'s own says nothing of the setting');
    assert.equal(routedOwnerWords('roundRobin', routedOwnerOf('roundRobin', {}), null), 'No sales rep to route it to yet — this lead will be unassigned. Add team members in Settings → People & Teams.');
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
    export { LeadRoutingDetail } from './src/Tabs/settings/salesProcess/LeadRoutingDetail.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';`));

const JEFF = { id: 'usr_j', name: 'Jeff Admin', userType: 'Admin', active: true, orgId: 'org_a', clerkUserId: 'user_j' };
const KAREN = { id: 'usr_k', name: 'Karen Rep', userType: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_k' };
const BOB = { id: 'usr_b', name: 'Bob Manager', userType: 'Manager', active: true, orgId: 'org_a', clerkUserId: 'user_b' };
const ok = (body = {}) => ({ ok: true, status: 200, statusText: '', json: async () => body });

const openLead = ({ leadRouting, role = 'Admin', me = 'usr_j', currentUser = 'Jeff Admin', users = [JEFF, KAREN, BOB], more = {} } = {}) => {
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
    const settings = { users, ...(leadRouting === undefined ? {} : { leadRouting }), ...more };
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
    st.named = (who) => s.all((n) => n.type === 'strong' && s.textOf(n).trim() === who).length === 1;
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
    // An address the server refuses is refused in the window (state §0.430)
    const list = openLead();
    list.fill();
    list.screen.type(list.screen.one((n) => n.type === 'input' && n.props.placeholder === 'email@company.com'), 'a@b.co, c@d.co');
    assert.equal(await list.save(), undefined);
    assert.ok(list.screen.text().includes('Invalid email'));
    // Whoever creates it: the maker, by app id
    const me = openLead({ leadRouting: 'me' });
    assert.ok(me.routing().includes('Jeff Admin') && me.routing().includes('You') && me.routing().includes('Lead routing: Whoever creates it (set by an Admin, Settings → Lead routing).'), me.routing());
    assert.ok(!me.routing().includes('Karen Rep'));
    assert.deepEqual(me.tags(), ['You']);
    me.fill();
    assert.equal((await me.save())?.ownerId, 'usr_j', 'REGRESSION: "Whoever creates it" gave the lead to someone else');
    // Unassigned: no member named — the server's pool seed for an Admin or a Manager
    const pool = openLead({ leadRouting: 'unassigned' });
    assert.ok(pool.routing().includes('Unassigned') && pool.routing().includes('Lead routing: Unassigned (set by an Admin, Settings → Lead routing).'), pool.routing());
    assert.ok(!pool.routing().includes('No reps configured'), 'REGRESSION: the pool said as no reps');
    assert.deepEqual(pool.tags(), ['Lead routing'], 'the pool by the setting, so tagged');
    assert.ok(pool.named('Unassigned'), 'REGRESSION: the owner line names nobody');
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

test('LR8 the words are true of the org: whom the round-robin counts, a team with no sales rep yet, and unassigned leads the reps cannot see', async () => {
    // Whom it hands a lead to: the sales reps, and anyone else who already owns a lead — not every member who can own one.
    const mine = { id: 'l1', orgId: 'org_a', ownerId: 'usr_b', status: 'New' };
    assert.deepEqual([leadRouteOptionsOf([JEFF, KAREN, BOB], [], { orgId: 'org_a' }), leadRouteOptionsOf([JEFF, KAREN, BOB], [mine], { orgId: 'org_a' })].map((o) => o.map((x) => x.value).sort()), [['usr_k'], ['usr_b', 'usr_k']]);
    assert.equal(leadRoutingMeans('roundRobin', {}), 'The person with the fewest leads, among your sales reps and anyone else who already owns a lead.');
    // No sales rep, nobody with a lead: unassigned, said, and still given to someone by hand.
    const none = openLead({ users: [JEFF, BOB] });
    assert.ok(none.routing().includes('Unassigned') && none.routing().includes('No sales rep to route it to yet — this lead will be unassigned.'), none.routing());
    none.fill();
    assert.ok(!('ownerId' in (await none.save())));
    const picked = openLead({ users: [JEFF, BOB] });
    picked.pick('Jeff Admin');
    assert.ok(!picked.routing().includes('No sales rep'), picked.routing());
    picked.fill();
    assert.equal((await picked.save())?.ownerId, 'usr_j', 'REGRESSION: nobody could be picked for the lead');
    // Lead & deal visibility hides the unassigned leads from the reps: none can request one.
    for (const [hidden, can] of [[true, false], [false, true]]) {
        const more = { unassignedLeadsVisibleToReps: !hidden };
        const bySetting = openLead({ leadRouting: 'unassigned', more }), byHand = openLead({ leadRouting: 'me', more });
        byHand.pick('◌ Leave unassigned');
        const onPage = openPage('LeadRoutingDetail', 'me', { more }).screen.text();
        for (const [where, words] of [['the lead window', bySetting.routing()], ['a pick of its own', byHand.routing()], ['the page', onPage]]) assert.deepEqual([/reps can request it/i.test(words), words.includes('reps cannot see it')], [can, !can], `REGRESSION: ${where}: ${words}`);
    }
});

// ── Its page, Settings → Sales process → Lead routing (§0.411; Jeff, 22 Dec: "make a new section called lead routing and
//    pout it under sales process") ────────────────────────────────────────────────────────────────

const openPage = (name, stored, { hold = false, refuse = null, more = {} } = {}) => {
    page();
    const { setRequestOrg } = app();
    setRequestOrg('org_a');
    const st = { sent: [], dirty: [] };
    globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
        if (method === 'GET') return ok({ checked: false });
        const b = body ? JSON.parse(body) : null;
        st.sent.push([method, url, b]);
        if (refuse) return { ok: false, status: 400, json: async () => ({ error: refuse }), text: async () => JSON.stringify({ error: refuse }), headers: { get: () => 'application/json' } };
        if (hold) return new Promise((r) => { st.release = () => r(ok({ success: true, revs: {} })); });
        return ok({ success: true, revs: { leadRouting: 'R2' } });
    };
    let settings = { featureFlags: {}, revs: { leadRouting: 'R1' }, ...more, ...(stored === undefined ? {} : { leadRouting: stored }) };
    const saveRef = { current: null };
    st.screen = mount(() => createElement(app()[name], { settings, setSettings: (f) => { settings = typeof f === 'function' ? f(settings) : f; }, onBack: () => {},
        setSettingsDirty: (d) => st.dirty.push(d), settingsSaveRef: saveRef }));
    Object.assign(st, { saveRef, settings: () => settings, arrives: (v) => { settings = { ...settings, ...v }; st.screen.settle(); } });
    const s = st.screen;
    st.radios = () => s.all((n) => n.props.role === 'radio').map((n) => n.props['aria-checked']);
    st.choose = (words) => s.press(s.one((n) => n.props.role === 'radio' && s.textOf(n).trim().startsWith(words), words));
    return st;
};
const openRouting = (stored, o) => openPage('LeadRoutingDetail', stored, o);

test('LR5 the page: three choices with what each does, the one that runs marked; a choice is saved alone, with its token; Cancel puts the stored one back', async () => {
    assert.deepEqual(openRouting(undefined).radios(), [true, false, false], 'none saved: Round-robin, as it runs');
    assert.deepEqual(openRouting('skills').radios(), [true, false, false], 'a value off the list: Round-robin, as it runs');
    const st = openRouting('me'), s = st.screen;
    assert.equal(s.labelled('Lead routing').props.role, 'radiogroup');
    assert.deepEqual(st.radios(), [false, true, false]);
    const said = s.all((n) => n.props.role === 'radio').map((n) => s.textOf(n));
    assert.ok(said[0].includes('Round-robin') && said[0].includes('fewest leads') && said[1].includes('Whoever creates it') && said[1].includes('who makes the lead owns it') && said[2].includes('Unassigned') && said[2].includes('Nobody owns it yet'), said.join(' | '));
    st.choose('Whoever creates it');
    assert.equal(st.dirty.filter(Boolean).length, 0, 'the one marked: nothing to save');
    st.choose('Unassigned');
    assert.deepEqual([st.radios(), st.dirty.at(-1)], [[false, false, true], true], 'REGRESSION: a choice left the page clean — the leave guard never asks');
    // Another save of the org's arriving leaves the choice made here alone.
    st.arrives({ leadRouting: 'roundRobin' });
    assert.deepEqual(st.radios(), [false, false, true], 'REGRESSION: a choice not saved yet lost to a reload of the settings');
    s.press(s.button('Cancel'));
    assert.deepEqual([st.radios(), st.dirty.at(-1)], [[true, false, false], false], 'Cancel: the stored one, and clean');
    st.choose('Unassigned');
    await st.saveRef.current();
    await s.turns();
    assert.equal(st.sent.length, 1);
    const [, , { ifRevs, ...named }] = st.sent[0];
    assert.deepEqual(named, { leadRouting: 'unassigned' }, 'REGRESSION: the save names something else of the org\'s');
    assert.deepEqual(ifRevs, { leadRouting: 'R1' }, 'the token the page opened with');
    assert.deepEqual([st.settings().leadRouting, st.dirty.at(-1)], ['unassigned', false], 'the app\'s copy holds it once saved');
});

test('LR6 the page: held while its save is out; a refusal is said, the choice kept, and Cancel takes both away', async () => {
    const busy = openRouting('me', { hold: true });
    busy.choose('Unassigned');
    const out = busy.saveRef.current();
    await busy.screen.turns();
    const held = () => busy.screen.all((n) => n.props.inert === '').some((n) => busy.screen.all((x) => x.props.role === 'radio', n.children).length === 3);
    assert.ok(held(), 'REGRESSION: a choice pressable while its save is out');
    busy.release();
    await out;
    await busy.screen.turns();
    assert.ok(!held(), 'and free again');
    const no = openRouting('me', { refuse: 'Lead routing is Round-robin, Whoever creates it, or Unassigned.' });
    no.choose('Unassigned');
    await assert.rejects(async () => no.saveRef.current(), 'the leave guard must not move on');
    await no.screen.turns();
    assert.ok(no.screen.text().includes('Lead routing not saved — Lead routing is Round-robin, Whoever creates it, or Unassigned.'), no.screen.text());
    assert.deepEqual([no.radios(), no.settings().leadRouting, no.dirty.at(-1)], [[false, false, true], 'me', true], 'nothing told to the app; the choice kept');
    no.screen.press(no.screen.button('Cancel'));
    assert.ok(!no.screen.text().includes('not saved') && no.radios()[1] === true);
});

test('LR7 one place to set it: a card of its own in Sales process, saying the choice as it runs, and none on Features & AI', async () => {
    const { SETTINGS_ITEMS: items } = await import('../src/Tabs/settings/catalogue.js');
    const i = items.findIndex((x) => x.id === 'lead-routing');
    assert.ok(i > 0, 'a card');
    assert.deepEqual([items[i].category, items[i].name, items[i - 1].id], ['Sales process', 'Lead routing', 'lead-scoring'], 'beside Lead scoring');
    const { cardStateOf } = await import('../src/utils/settingsCards.js');
    assert.deepEqual([undefined, 'skills', 'me', 'unassigned'].map((leadRouting) => cardStateOf(items[i], { leadRouting }).statusDetail), ['Round-robin', 'Round-robin', 'Whoever creates it', 'Unassigned']);
    const st = openPage('FeaturesDetail', 'me');
    assert.ok(!st.screen.text().includes('Lead routing') && st.screen.all((n) => n.props.role === 'radio').length === 0, 'REGRESSION: two places to set one thing');
    assert.ok(/Feature flags \(\d+ \/ 17 on\)/.test(st.screen.text()), 'the flags as they were counted');
});
