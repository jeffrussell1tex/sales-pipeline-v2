// tests/owner-picks.test.mjs (state §0.365, the review; guide §18b179 rule 16) — every screen that picks a member to send as an
// owner offers only an active member who has joined (src/utils/ownerPicks.js), the rule the server's owner rule refuses by
// (src/utils/ownerDecide.js step 9; _lib.mjs asMember / isOpenInvitationRow). The review found LeadModal's round-robin and
// the Leads tab's Auto-assign handing leads to an invitation — its 0 leads ranked it first — and each such save refused.
// RULE runs the helper, and holds it to the server's reading of the same rows; RENDERED draws the lead window and presses
// Distribute's Auto-assign; WIRING reads that every picker site asks the helper.
// Since §0.366 (B12c-f) a picker offers members BY ID (ownerOptionsOf — Pipeline's rule + you, kept where the member may own
// records anew; taskOwnerOptionsOf; leadRouteOptionsOf) and sends the member's id with the owner it opened on (ownerSaveOf).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { parse } from '@babel/parser';
import { buildSync, transformSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import './gates/engine.mjs';
import { isOpenInvitation, mayOwnRecords, ownerPicksOf, ownerPickNamesOf, ownerRefsOf, heldOwnerPick, leadRoutingOf, HELD_OWNER_WORDS,
    ownerOptionsOf, taskOwnerOptionsOf, leadRouteOptionsOf, heldOwnerOption, openedOwnerOf, openedIdOf, ownerSaveOf, adoptedOwnerOf,
    convertOwnerSeedOf, HELD_NAME, HELD_MEMBER_WORDS, ownerBlankOf, lostMovedWords, autoAssignTallyWords } from '../src/utils/ownerPicks.js';
import { decideOwner } from '../src/utils/ownerDecide.js';
import { ownerChoicesOf } from '../src/utils/accountOwner.js';
import { repChoices } from '../src/utils/repFilter.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const lib = await import(new URL('netlify/functions/_lib.mjs', ROOT).href);
const ownership = await import(new URL('netlify/functions/_ownership.mjs', ROOT).href);

// Rows as settings.users holds them (users.mjs flatten: the profile's keys on the row), and as stored (the profile apart).
const row = (id, name, o = {}) => ({ id, name, role: 'User', userType: 'User', active: true, clerkUserId: `user_${id}`, status: 'Active', ...o });
const ANN = row('usr_ann', 'Ann Active');
const OFF = row('usr_off', 'Otto Off', { active: false, status: 'Deactivated' });
const INV = row('usr_inv', 'Ivy Invited', { active: false, clerkUserId: null, status: 'Invited' });
const BACK = row('usr_back', 'Bea Back', { active: true, clerkUserId: null, status: 'Invited' });   // reactivated before she joined
const LINKED = row('usr_link', 'Lin Linked', { status: 'Invited' });   // joined: a login, its status not yet moved
const RO = row('usr_ro', 'Rory Reader', { role: 'ReadOnly', userType: 'ReadOnly' });
const ADMIN = row('usr_adm', 'Ada Admin', { role: 'Admin', userType: 'Admin' });
const ROSTER = [INV, OFF, ANN, BACK, LINKED, RO, ADMIN];
const stored = (u) => { const { status, ...rest } = u; return { ...rest, profile: { status } }; };

test('RULE: an active member who has joined may own records — never a deactivated member or an open invitation, whatever its flag', () => {
    assert.deepEqual(ROSTER.map((u) => [u.name, mayOwnRecords(u)]), [
        ['Ivy Invited', false], ['Otto Off', false], ['Ann Active', true], ['Bea Back', false], ['Lin Linked', true], ['Rory Reader', true], ['Ada Admin', true]]);
    assert.equal(mayOwnRecords({ ...ANN, active: undefined }), false, 'a row without its flag is no active member');
    assert.equal(mayOwnRecords(null), false);
    assert.equal(isOpenInvitation({ clerkUserId: null, profile: { status: 'invited' } }), true, 'the stored shape too, any case');
});

test('RULE: the screens\' rule is the server\'s — for every row, the same answer as the owner rule\'s reader (asMember: active, not an invitation)', () => {
    for (const u of ROSTER) {
        const m = lib.asMember(stored(u));
        assert.equal(mayOwnRecords(u), m.active === true && !m.invited, u.name);
        assert.equal(isOpenInvitation(u), lib.isOpenInvitationRow(stored(u)), u.name);
    }
});

test('RULE: the picks — named, the screen\'s own role rule after; a held name they leave out is drawn as itself (the account rail\'s typed label)', () => {
    assert.deepEqual(ownerPickNamesOf(ROSTER), ['Ada Admin', 'Ann Active', 'Lin Linked', 'Rory Reader']);
    assert.deepEqual(ownerPickNamesOf(ROSTER, { keep: (u) => u.role !== 'ReadOnly' }), ['Ada Admin', 'Ann Active', 'Lin Linked']);
    assert.deepEqual(ownerPicksOf([{ ...ANN, name: '  ' }, null, ANN]).map((u) => u.id), ['usr_ann'], 'a row with no name is no pick');
    assert.deepEqual(ownerPickNamesOf([ANN, { ...ANN, id: 'usr_ann2' }]), ['Ann Active'], 'each name once');
    assert.equal(heldOwnerPick('Otto Off', ['Ann Active']), 'Otto Off');
    assert.equal(heldOwnerPick(' Ann Active ', ['Ann Active']), null, 'a pick is no held value');
    assert.equal(heldOwnerPick('', ['Ann Active']), null);
    assert.match(HELD_OWNER_WORDS, /not an active member/);
});

// The org's records, and the viewer — Ada, an Admin.
const ORG = 'org_p';
const deal = (ownerId, orgId = ORG) => ({ id: `d_${ownerId}`, ownerId, orgId });

test('RULE (§0.366, CRITIQUE G5): a deal\'s, a contact\'s and a lead\'s picker is Pipeline\'s rule + you, kept where the member may own records anew — one composition, never a third copy of the role rule', () => {
    const records = [deal('usr_ro'), deal('usr_off'), deal('usr_inv'), deal('usr_x', 'org_other')];
    for (const wholeOrg of [true, false]) {
        const want = ownerChoicesOf(ROSTER, records, { me: 'usr_adm', orgId: ORG, wholeOrg })
            .filter((c) => mayOwnRecords(ROSTER.find((u) => u.id === c.value))).map((c) => c.value).sort();
        assert.deepEqual(ownerOptionsOf(ROSTER, records, { me: 'usr_adm', orgId: ORG, wholeOrg }).map((o) => o.value).sort(), want, `wholeOrg ${wholeOrg}`);
    }
    const all = ownerOptionsOf(ROSTER, records, { me: 'usr_adm', orgId: ORG, wholeOrg: true });
    assert.deepEqual(all.map((o) => o.label), ['Ada Admin', 'Ann Active', 'Lin Linked', 'Rory Reader'], 'every active rep, the owner of a deal here (a reader), and you — by label');
    for (const id of ['usr_off', 'usr_inv', 'usr_back']) assert.ok(!all.some((o) => o.value === id), `REGRESSION: ${id} offered — the server refuses them named anew`);
    assert.deepEqual(ownerOptionsOf(ROSTER, records, { me: 'usr_ann', orgId: ORG, wholeOrg: false }), [{ value: 'usr_ann', label: 'Ann Active' }], 'a Sales Rep: herself alone');
    assert.deepEqual(ownerOptionsOf(ROSTER, [deal('usr_ro', 'org_other')], { me: 'usr_adm', orgId: ORG, wholeOrg: true }).map((o) => o.value).includes('usr_ro'), false, 'another org\'s deal makes no owner here');
    // The member '+ New Rep' made: offered by id under the same filter, only to a role reading the whole org.
    const made = row('usr_new', 'Nia New', { role: 'Admin', userType: 'Admin' });
    assert.ok(ownerOptionsOf([...ROSTER, made], [], { me: 'usr_adm', orgId: ORG, wholeOrg: true, also: ['usr_new'] }).some((o) => o.value === 'usr_new'));
    assert.ok(!ownerOptionsOf([...ROSTER, made], [], { me: 'usr_ann', orgId: ORG, wholeOrg: false, also: ['usr_new'] }).some((o) => o.value === 'usr_new'));
    assert.ok(!ownerOptionsOf(ROSTER, [], { me: 'usr_adm', orgId: ORG, wholeOrg: true, also: ['usr_inv'] }).some((o) => o.value === 'usr_inv'), 'an invitation is no new rep to pick');
});

test('RULE (§0.366): a task is offered every member who may own records (Q17 A); the round-robin every active joined rep and every lead owner, the viewer as any other (Q3)', () => {
    assert.deepEqual(taskOwnerOptionsOf(ROSTER).map((o) => o.value).sort(), ['usr_adm', 'usr_ann', 'usr_link', 'usr_ro']);
    const leads = [deal('usr_adm'), deal('usr_ro', 'org_other')];
    const want = repChoices(ROSTER, leads, { orgId: ORG }).filter((c) => mayOwnRecords(ROSTER.find((u) => u.id === c.value))).map((c) => c.value).sort();
    assert.deepEqual(leadRouteOptionsOf(ROSTER, leads, { orgId: ORG }).map((o) => o.value).sort(), want);
    assert.deepEqual(want, ['usr_adm', 'usr_ann', 'usr_link'], 'the reps, and the Admin who owns a lead here — never the reader whose lead is another org\'s');
});

test('RULE: the lead window\'s round-robin chooses among the options by the leads each owns in the org, by id — an invitation with no leads is never first', () => {
    const leads = [{ ownerId: 'usr_ann', orgId: ORG }, { ownerId: 'usr_ann', orgId: ORG }, { ownerId: 'usr_link', orgId: ORG }, { ownerId: 'usr_link', orgId: 'org_other' }, { assignedTo: 'Lin Linked', orgId: ORG }];
    const opts = leadRouteOptionsOf([INV, OFF, ANN, BACK, LINKED], leads, { orgId: ORG });
    const r = leadRoutingOf(opts, leads, { orgId: ORG });
    assert.deepEqual([r.assignee.value, r.load, r.rrPos, r.total, r.rule], ['usr_link', 1, 2, 2, 'Round-robin'], 'Lin owns one here — another org\'s lead and a name alone are no load');
    // Before the review the whole roster was offered: an invitation, with no leads, was routed every new lead.
    assert.equal(leadRoutingOf([...opts, { value: 'usr_back', label: 'Bea Back' }], leads, { orgId: ORG }).assignee.value, 'usr_back', 'the defect the rule closes');
    assert.equal(leadRoutingOf([], leads), null, 'no member may own a lead: no routing');
    assert.equal(leadRoutingOf([{ value: 'usr_ann', label: 'Ann Active' }], null).assignee.value, 'usr_ann');
    assert.deepEqual(ownerRefsOf(opts), [{ id: 'usr_ann', name: 'Ann Active' }, { id: 'usr_link', name: 'Lin Linked' }], 'the Leads tab\'s { id, name }');
});

test('RULE (§0.366): what a picker opens on, holds and sends — by id, a held name never a member, a create\'s name blank', () => {
    const opts = [{ value: 'usr_ann', label: 'Ann Active' }];
    // Opened on
    assert.equal(openedOwnerOf({ ownerId: 'usr_ann', salesRep: 'Old Name' }, 'opportunity'), 'usr_ann');
    assert.equal(openedOwnerOf({ salesRep: 'Ann Active' }, 'opportunity'), HELD_NAME, 'REGRESSION (h): a name alone — even a member\'s — is held as itself, never drawn as that member');
    assert.equal(openedOwnerOf({ assignedTo: '  ' }, 'task'), '');
    assert.equal(openedIdOf(HELD_NAME), null);
    // Held
    assert.equal(heldOwnerOption({ ownerId: 'usr_ann' }, 'contact', opts, ROSTER), null, 'an option is no held value');
    assert.equal(heldOwnerOption({}, 'contact', opts, ROSTER), null);
    assert.deepEqual(heldOwnerOption({ ownerId: 'usr_off' }, 'contact', opts, ROSTER), { value: 'usr_off', label: `Otto Off — ${HELD_OWNER_WORDS}` });
    assert.match(heldOwnerOption({ ownerId: 'usr_gone', assignedRep: 'Gone Guy' }, 'contact', opts, ROSTER).label, /^Gone Guy \(former member\) — kept as it is/);
    assert.deepEqual(heldOwnerOption({ assignedTo: 'Ann Active' }, 'task', opts, ROSTER).value, HELD_NAME, 'a name alone, held');
    // Sent
    const save = (picked, opened, create = false, entity = 'opportunity') => ownerSaveOf({ picked, opened, create, entity });
    assert.deepEqual(save('usr_ann', 'usr_ann'), { set: {}, leave: ['ownerId', 'salesRep'] }, 'untouched: neither key');
    assert.deepEqual(save(HELD_NAME, HELD_NAME), { set: {}, leave: ['ownerId', 'salesRep'] }, 'a held name untouched: kept');
    assert.deepEqual(save('usr_link', 'usr_ann'), { set: { ownerId: 'usr_link', fromOwnerId: 'usr_ann' }, leave: ['salesRep'] }, 'a pick: the member and the owner it opened on, never a name');
    assert.deepEqual(save('usr_link', HELD_NAME, false, 'task'), { set: { ownerId: 'usr_link', fromOwnerId: null }, leave: ['assignedTo'] }, 'opened on a name: from none');
    assert.deepEqual(save('', 'usr_ann', false, 'contact'), { set: { ownerId: null, fromOwnerId: 'usr_ann' }, leave: ['assignedRep'] }, 'a clear');
    assert.deepEqual(save('usr_ann', null, true, 'task'), { set: { assignedTo: '', ownerId: 'usr_ann' }, leave: [] }, 'A3: a create names its name blank beside the id — a seed\'s name never named anew');
    assert.deepEqual(save('', null, true, 'contact'), { set: { assignedRep: '' }, leave: [] }, 'a create naming no one: the caller\'s (the server\'s)');
    assert.throws(() => save('usr_ann', '', false, 'nothing'), /no owner/);
    // G1: a stale refusal's `current` becomes the owner the window opened on — the next Save names it as its from.
    const opened = adoptedOwnerOf({ ownerId: 'usr_bob', name: 'Bob Rep' });
    assert.deepEqual(save('usr_link', opened), { set: { ownerId: 'usr_link', fromOwnerId: 'usr_bob' }, leave: ['salesRep'] });
    assert.equal(adoptedOwnerOf({ ownerId: null, name: null }), '', 'taken off since: none');
    assert.equal(adoptedOwnerOf(null), '');
    assert.deepEqual(save('', adoptedOwnerOf({ ownerId: null })), { set: {}, leave: ['ownerId', 'salesRep'] }, 'adopted none, none picked: nothing sent');
});

test('RULE (§0.366, CRITIQUE A8): a lead\'s Convert opens the deal on the lead\'s owner when offered, else the viewer for an unowned lead, else none with words; a Sales Rep herself', () => {
    const opts = ownerOptionsOf(ROSTER, [], { me: 'usr_adm', orgId: ORG, wholeOrg: true });
    const seed = (lead, me = 'usr_adm', wholeOrg = true, o = opts) => convertOwnerSeedOf(lead, o, { me, users: ROSTER, wholeOrg });
    assert.deepEqual(seed({ ownerId: 'usr_ann' }), { value: 'usr_ann', note: null });
    assert.deepEqual(seed({}), { value: 'usr_adm', note: null }, 'an unowned lead: the viewer');
    assert.deepEqual(seed({ ownerId: 'usr_off', assignedTo: 'Otto Off' }), { value: '', note: 'This lead was assigned to Otto Off, who cannot be given deals here — choose the Sales Rep.' });
    assert.deepEqual(seed({ assignedTo: 'Typed Name' }).value, '', 'a name no member holds: none, said');
    assert.match(seed({ assignedTo: 'Typed Name' }).note, /Typed Name \(not a member\)/);
    assert.deepEqual(seed({ ownerId: 'usr_link' }, 'usr_ann', false, [{ value: 'usr_ann', label: 'Ann Active' }]), { value: 'usr_ann', note: null }, 'a Sales Rep: herself');
});

// ── RENDERED ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const require = createRequire(import.meta.url);
const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true }), useUser: () => ({ user: null }), useOrganization: () => ({}) };
let builtCache = null;
const built = () => {
    if (builtCache) return builtCache;
    const out = buildSync({ stdin: { contents: "export { default as LeadModal } from './src/components/modals/LeadModal.jsx'; export { DistributePanel } from './src/Tabs/LeadsTab.jsx'; export { AppProvider } from './src/AppContext.jsx'; export { default as OwnerSelect } from './src/components/ui/OwnerSelect.jsx';", resolveDir: fileURLToPath(ROOT), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : require(id)), m, m.exports);
    return (builtCache = m.exports);
};
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('RENDERED: a new lead\'s routing, drawn by the lead window, names an active member who has joined — never the invitation with no leads', () => {
    const { LeadModal, AppProvider } = built();
    const ctx = { leads: [{ id: 'l1', ownerId: 'usr_ann', orgId: ORG }], contacts: [], settings: { users: [INV, BACK, OFF, ANN] }, showConfirm: () => {}, canSeeAll: true, currentUser: 'Ada Admin', myIdHere: 'usr_adm', activeOrgId: ORG, escapeBlocked: () => false };
    const t = textOf(renderToStaticMarkup(createElement(AppProvider, { value: ctx }, createElement(LeadModal, { onClose: () => {} }))));
    assert.ok(t.includes('Ann Active'), `the active member routed — ${t.slice(0, 400)}`);
    for (const n of ['Ivy Invited', 'Bea Back', 'Otto Off']) assert.ok(!t.includes(n), `REGRESSION (§0.365's review): ${n} offered as a lead's owner`);
    assert.ok(t.includes('position 1/1'), 'one member to route among');
});

// Walk a React element tree as a component returns it: the elements, calling function components of the panel's own.
const elements = (node, out = []) => {
    if (!node || typeof node !== 'object') return out;
    if (Array.isArray(node)) { node.forEach((n) => elements(n, out)); return out; }
    out.push(node);
    elements(node.props?.children, out);
    return out;
};

test('RENDERED: Distribute\'s Auto-assign all, pressed, hands the pool round-robin among the picks alone — no invitation, no deactivated member', async () => {
    const { DistributePanel } = built();
    const pool = Array.from({ length: 5 }, (_, i) => ({ id: `lead_${i}`, ownerId: null, orgId: ORG }));
    const sent = [];
    const reps = ownerRefsOf(leadRouteOptionsOf([INV, OFF, ANN, BACK, LINKED, RO], pool, { orgId: ORG }));
    const tree = DistributePanel({ leads: pool, reps, orgId: ORG, onSaveLead: async (id, patch) => { sent.push([id, patch.ownerId, patch.fromOwnerId]); return { ok: true }; }, canDistribute: true, busy: false, setBusy: () => {} });
    const button = elements(tree).find((e) => e.type === 'button');
    assert.ok(button, 'the Auto-assign button');
    await button.props.onClick();
    // By id (§0.366): each lead to a member, from none — a lead someone assigned meanwhile is refused stale, never handed on.
    assert.deepEqual(sent, [['lead_0', 'usr_ann', null], ['lead_1', 'usr_link', null], ['lead_2', 'usr_ann', null], ['lead_3', 'usr_link', null], ['lead_4', 'usr_ann', null]]);
});

test('RENDERED (§0.366): Distribute\'s load bars count a member\'s leads in this org alone, by id; the pool is the leads with no owner id', () => {
    const { DistributePanel } = built();
    const leads = [
        { id: 'l_here', ownerId: 'usr_ann', orgId: ORG },
        { id: 'l_there', ownerId: 'usr_ann', orgId: 'org_other' },   // another org's lead carrying her id
        { id: 'l_named', ownerId: null, assignedTo: 'Ann Active', orgId: ORG },   // a name and no owner: the pool's
    ];
    const t = textOf(renderToStaticMarkup(createElement(DistributePanel, { leads, reps: [{ id: 'usr_ann', name: 'Ann Active' }], orgId: ORG, onSaveLead: () => {}, canDistribute: false })));
    assert.ok(t.includes(' Ann Active 1 '), `REGRESSION: another org's lead counted as her load — ${t}`);
    assert.ok(t.includes(' 1 unassigned '), `the named lead with no owner is unassigned — ${t}`);
});

test('RENDERED (§0.366, CRITIQUE A1): the owner select — a value of none with no none offered draws a disabled placeholder, never the first member; a none offered is a choice; a held value is drawn as itself, disabled', () => {
    const { OwnerSelect } = built();
    const opts = [{ value: 'usr_ann', label: 'Ann Active' }, { value: 'usr_link', label: 'Lin Linked' }];
    const draw = (p) => renderToStaticMarkup(createElement(OwnerSelect, { options: opts, onChange: () => {}, ...p }));
    const none = draw({ value: '' });
    assert.ok(none.includes('<option value="" disabled="" selected="">— Choose —</option>'), `REGRESSION (A1): a select with no none drew its first member as chosen — ${none}`);
    assert.ok(none.includes('— Choose —') && none.indexOf('— Choose —') < none.indexOf('Ann Active'), 'the placeholder first');
    const blank = draw({ value: '', blank: 'Unassigned' });
    assert.ok(blank.includes('<option value="" selected="">Unassigned</option>') && !blank.includes('— Choose —'), 'a none offered: a choice, no placeholder');
    const held = draw({ value: 'usr_off', held: { value: 'usr_off', label: 'Otto Off — not an active member' } });
    assert.ok(held.includes('<option value="usr_off" disabled="" selected="">Otto Off — not an active member</option>'), 'held: itself, disabled, the value');
    assert.ok(draw({ value: 'usr_link' }).includes('<option value="usr_link" selected="">Lin Linked</option>'));
    assert.ok(!draw({ value: 'usr_link' }).includes('— Choose —'), 'a member held: no placeholder');
});

// ── WIRING ───────────────────────────────────────────────────────────────────────────────────────────────────────────

const walk = (n, visit) => {
    if (!n || typeof n.type !== 'string') return;
    visit(n);
    for (const k of Object.keys(n)) {
        if (k === 'loc') continue;
        const v = n[k];
        if (Array.isArray(v)) v.forEach((c) => walk(c, visit));
        else if (v && typeof v.type === 'string') walk(v, visit);
    }
};

test('WIRING: every screen that picks a member to send as an owner asks ownerPicks.js — the roster read nowhere else for a pick', () => {
    // Since §0.366 by id: each picker's options from one composition (ownerOptionsOf, taskOwnerOptionsOf, leadRouteOptionsOf);
    // the account rail's Assign Rep, a typed label (§0.356), still the names.
    const SITES = {
        'src/components/modals/LeadModal.jsx': ['const pickOpts = useMemo(() => ownerOptionsOf(settings?.users, leads, { me: myIdHere, orgId: activeOrgId, wholeOrg: canSeeAll }), [settings?.users, leads, myIdHere, activeOrgId, canSeeAll]);',
            'const routeOpts = useMemo(() => leadRouteOptionsOf(settings?.users, leads, { orgId: activeOrgId }), [settings?.users, leads, activeOrgId]);', 'leadRoutingOf(routeOpts,'],
        'src/Tabs/LeadsTab.jsx': ['const ownerReps = useMemo(() => ownerRefsOf(ownerOptionsOf(settings?.users, rawLeads, { me: myIdHere, orgId: activeOrgId, wholeOrg: canSeeAll })), [settings, rawLeads, myIdHere, activeOrgId, canSeeAll]);',
            'const routeReps = useMemo(() => ownerRefsOf(leadRouteOptionsOf(settings?.users, rawLeads, { orgId: activeOrgId })).filter(r => readsAllLeads || r.id === myIdHere), [settings, rawLeads, activeOrgId, readsAllLeads, myIdHere]);',
            'const dealOpts = ownerOptionsOf(settings?.users, visibleAllPipelines, { me: myIdHere, orgId: activeOrgId, wholeOrg: canSeeAll });',
            'const seeded = convertOwnerSeedOf(normalized.raw || normalized, dealOpts, { me: myIdHere, users: settings?.users, wholeOrg: canSeeAll });'],
        'src/components/modals/OpportunityModal.jsx': ['const ownerOpts = ownerOptionsOf(settings?.users, visibleAllPipelines, { me: myIdHere, orgId: activeOrgId, wholeOrg: seesAll, also: addedRepIds });',
            "const heldOwner = opportunity?.id ? heldOwnerOption(opportunity, 'opportunity', ownerOpts, settings?.users, { unread: teamUnread }) : null;",
            'if (ownerOptionsOf(settings?.users, [], { me: myIdHere, orgId: activeOrgId, wholeOrg: seesAll, also: [lastCreatedRepId] }).some((o) => o.value === lastCreatedRepId)) {'],
        // Since §0.368 (A2) the account rail's Owner by id, on the contact rail's rule (Q16); its Assign Rep a typed label still.
        'src/components/rails/AccountRail.jsx': ['const allRepNames = ownerPickNamesOf(settings?.users, { keep: u => !NON_REP_ROLES.includes(u.userType) });',
            'const ownerOpts = ownerOptionsOf(settings?.users, unarchived(accounts), { me: myIdHere, orgId: activeOrgId, wholeOrg: canSeeAll });',
            "const heldOwner = account ? heldOwnerOption(account, 'account', ownerOpts, settings?.users, { unread: teamUnread }) : null;"],
        'src/components/rails/ContactRail.jsx': ['const ownerOpts = ownerOptionsOf(settings?.users, unarchived(contacts), { me: myIdHere, orgId: activeOrgId, wholeOrg: canSeeAll });',
            "const heldOwner = contact ? heldOwnerOption(contact, 'contact', ownerOpts, settings?.users, { unread: teamUnread }) : null;"],
        'src/components/rails/TaskRail.jsx': ['const opts = taskOwnerOptionsOf(settings?.users);', 'const ownerOpts = taskOwnerOptionsOf(settings?.users);',
            "const heldOwner = !isNew && task ? heldOwnerOption(task, 'task', ownerOpts, settings?.users, { unread: teamUnread }) : null;"],
    };
    // The reads of settings.users each file keeps, none of them a pick: the roster by id that draws each lead's owner and a
    // lead request's requester (LeadsTab rosterIds, `reps`), the @mention list (OpportunityModal teamMembers), the owner's
    // name drawn by id (ContactRail ownerLineOf, TaskRail ownerShown). Moved in §0.368: the account rail's Owner read row
    // (accountOwnerRowOf) 0 → 1; the deal window's and the task rail's slice-seed words name the viewed rep (sliceSeedNoteOf)
    // 1 → 2 each — none a pick.
    const OTHER = { 'src/Tabs/LeadsTab.jsx': 2, 'src/components/modals/OpportunityModal.jsx': 2, 'src/components/rails/ContactRail.jsx': 1, 'src/components/rails/AccountRail.jsx': 1, 'src/components/rails/TaskRail.jsx': 2, 'src/components/modals/LeadModal.jsx': 0 };
    for (const [f, pins] of Object.entries(SITES)) {
        const s = read(f);
        assert.ok(/import \{[^}]*\} from '(\.\.\/)+utils\/ownerPicks\.js';/.test(s), `${f}: imports the rule`);
        for (const p of pins) assert.ok(s.includes(p), `${f}: ${p}`);
        const reads = s.split('settings?.users').length - 1 - pins.reduce((n, p) => n + p.split('settings?.users').length - 1, 0);
        assert.equal(reads, OTHER[f], `${f}: a new read of the roster — a pick goes through ownerPicks.js, any other named here`);
    }
    // No picker sends a name any more: the deal, task and contact saves send ownerSaveOf's keys, the lead window an id. The
    // account's (§0.379) and the contact's (§0.381), as the deal's, send a pick again after an answer that proved nothing.
    for (const [f, entity] of [['src/components/modals/OpportunityModal.jsx', 'opportunity'], ['src/components/rails/TaskRail.jsx', 'task'], ['src/components/rails/ContactRail.jsx', 'contact'], ['src/components/rails/AccountRail.jsx', 'account']]) {
        const s = read(f);
        assert.ok(s.includes(`ownerSaveOf({ picked: ownerPick, opened: openedOwner.current, create: `) && s.includes(entity === 'task' ? `entity: 'task', again: again('ownerId') })` : `entity: '${entity}', again: wentOut.current.has('ownerId') })`), `${f}: the save's owner keys`);
        assert.ok(s.includes('<OwnerSelect options={ownerOpts} value={ownerPick} held={heldOwner}'), `${f}: one select, by id`);
        assert.ok(s.includes('openedOwner.current = adoptedOwnerOf('), `${f}: a stale refusal's owner adopted (Q1)`);
    }
    for (const gone of ['salesRep: repSearch', 'assignedTo:    assignSearch', 'assignedRep: repSearch']) for (const f of Object.keys(SITES)) assert.ok(!read(f).includes(gone), `REGRESSION: ${f} sends a typed name — ${gone}`);
    const lm = read('src/components/modals/LeadModal.jsx');
    assert.ok(lm.includes('...(assigneeId ? { ownerId: assigneeId } : {}),') && !lm.includes('assignedTo: assignee'), 'the lead window sends the member by id');
    // The Leads tab's pickers and Distribute are handed the options as { id, name }; the requests panel names every member.
    const lt = read('src/Tabs/LeadsTab.jsx');
    for (const p of ['<DistributePanel leads={allLeads} reps={routeReps}', '{repPick && <RepPickerPopover reps={ownerReps} anchor={repPick.at}', 'reps={ownerReps /* its one use', 'ownerReps={ownerReps}', 'routeReps={routeReps}', '<RequestsPanel requests={leadRequests || []} leads={allLeads} reps={reps}']) assert.ok(lt.includes(p), p);
    const ast = parse(lt, { sourceType: 'module', plugins: ['jsx'] });
    const pickers = [];
    walk(ast, (n) => { if (n.type === 'JSXOpeningElement' && ['RepPickerPopover', 'DistributePanel'].includes(n.name.name)) pickers.push(lt.slice(n.attributes.find((a) => a.name?.name === 'reps').value.expression.start, n.attributes.find((a) => a.name?.name === 'reps').value.expression.end)); });
    assert.deepEqual(pickers.sort(), ['ownerReps', 'reps || []', 'routeReps'].sort(), 'the cockpit\'s picker is handed CockpitView\'s reps — LeadsTab hands it ownerReps; Distribute the round-robin\'s');
    for (const p of ['saveLead(lead.id, { ownerId: rep.id, fromOwnerId: lead.ownerId ?? null })', 'saveLead(lead.id, { ownerId: null, fromOwnerId: lead.ownerId ?? null })']) assert.ok(lt.includes(p), `by id, with the owner the row showed: ${p}`);
});

test('WIRING (§0.368, A4): every owner select in the app is fed by the one composition — ownerOptionsOf or taskOwnerOptionsOf — and the SPIFF claim\'s by its own rule on ownerPicksOf, named; a new picker on any other rule fails', () => {
    const srcFiles = (dir) => readdirSync(new URL(dir, ROOT), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? srcFiles(`${dir}${e.name}/`) : /\.jsx?$/.test(e.name) ? [`${dir}${e.name}`] : []);
    const found = [];
    for (const f of srcFiles('src/')) {
        const s = read(f);
        const ast = parse(s, { sourceType: 'module', plugins: ['jsx'] });
        walk(ast, (n) => {
            if (n.type !== 'JSXOpeningElement' || n.name.name !== 'OwnerSelect') return;
            const opt = n.attributes.find((a) => a.name?.name === 'options');
            found.push([f, opt ? s.slice(opt.value.expression.start, opt.value.expression.end) : '(none)']);
        });
    }
    const FED = {
        'src/components/modals/OpportunityModal.jsx': ['ownerOpts', 'const ownerOpts = ownerOptionsOf('],
        'src/components/rails/AccountRail.jsx': ['ownerOpts', 'const ownerOpts = ownerOptionsOf('],
        'src/components/rails/ContactRail.jsx': ['ownerOpts', 'const ownerOpts = ownerOptionsOf('],
        'src/components/rails/TaskRail.jsx': ['ownerOpts', 'const ownerOpts = taskOwnerOptionsOf('],
        // §0.369: the deals import's "Rows with no Sales Rep go to:" — who may own a deal, Unassigned as the blank.
        'src/components/modals/CsvImportModal.jsx': ['blankOpts', 'const blankOpts = ownerOptionsOf('],
        // Held, with its why: a SPIFF claim's member is who may read claims (src/utils/spiffClaims.js claimRepOptionsOf over
        // ownerPicksOf, §0.367) — the claim names its member, it gives no record an owner.
        'src/components/layout/ModalLayer.jsx': ['repPicks.options', 'const repPicks = picksMember ? claimRepOptionsOf(settings.users, opp) : null;'],
    };
    assert.deepEqual(found.map(([f, o]) => `${f} ${o}`).sort(), Object.entries(FED).map(([f, [o]]) => `${f} ${o}`).sort(),
        'REGRESSION (§0.368, A4): an owner select fed by anything but the named composition — a new one goes through ownerPicks.js, or is named here with its why');
    for (const [f, [, built]] of Object.entries(FED)) {
        const s = read(f);
        assert.equal(s.split(built).length - 1, 1, `${f}: its options built once, by ${built}`);
    }
    assert.ok(read('src/utils/spiffClaims.js').includes('const options = memberChoices(ownerPicksOf(users, { keep: mayReadClaims }));'), 'the claim\'s members: who may own records, kept to who may read claims');
});

test('WIRING + RULE (§0.368, A4; CRITIQUE F-10): while the team is not read, each owner select is held — disabled, the load\'s words beside it, its stored owner said in them, never "a former member"', () => {
    const offered = [{ value: 'usr_ann', label: 'Ann Active' }];
    // The rule: unread, a held owner is drawn as the load's words, its value kept — a member, a name, none of them judged.
    assert.deepEqual(heldOwnerOption({ ownerId: 'usr_gone', assignedRep: 'Gil Gone' }, 'contact', offered, [], { unread: 'Loading the team…' }), { value: 'usr_gone', label: 'Loading the team…' });
    assert.deepEqual(heldOwnerOption({ ownerId: null, assignedRep: 'Nan Named' }, 'contact', offered, [], { unread: 'Loading the team…' }), { value: HELD_NAME, label: 'Loading the team…' });
    assert.match(heldOwnerOption({ ownerId: 'usr_gone', assignedRep: 'Gil Gone' }, 'contact', offered, [], {}).label, /former member/, 'read: a former member said so');
    assert.equal(heldOwnerOption({ ownerId: 'usr_ann' }, 'contact', offered, [ANN], { unread: 'Loading the team…' }), null, 'offered: nothing held');
    // The four selects: disabled on the unread words, which they say.
    for (const f of ['src/components/modals/OpportunityModal.jsx', 'src/components/rails/AccountRail.jsx', 'src/components/rails/ContactRail.jsx', 'src/components/rails/TaskRail.jsx']) {
        const s = read(f);
        assert.ok(/const teamUnread = unreadWords\((ownerLoads|loads), \['users'\]\);/.test(s), `${f}: the team's load read`);
        assert.ok(s.includes('ownerOpts, settings?.users, { unread: teamUnread })'), `${f}: the held owner said in the load's words`);
        const sel = s.slice(s.indexOf('<OwnerSelect options={ownerOpts}'), s.indexOf('/>', s.indexOf('<OwnerSelect options={ownerOpts}')));
        assert.ok(sel.includes('disabled={!!teamUnread}'), `REGRESSION (F-10): ${f}'s owner select picked from before the team was read`);
        assert.ok(/\{\(?teamUnread( \|\| ownerNote\))? && <div role="note"[^>]*>\{teamUnread( \|\| ownerNote)?\}<\/div>\}/.test(s), `${f}: the load's words said beside it`);
    }
    // Drawn: the select disabled.
    const { OwnerSelect } = built();
    assert.ok(renderToStaticMarkup(createElement(OwnerSelect, { options: offered, value: 'usr_ann', disabled: true, onChange: () => {} })).startsWith('<select disabled=""'), 'drawn disabled');
});

test('DRIVEN (the review of §0.368, F-2): the deal window and the task rail say why a slice seed was not offered beside their owner select, and a pick clears it — the note line and the pick RUN as written', async () => {
    const { sliceSeedNoteOf } = await import('../src/utils/viewingSlice.js');
    const React = await import('react');
    const USERS = [{ id: 'usr_gil', name: 'Gil Gone', userType: 'User', active: false }];
    for (const [f, kind] of [['src/components/modals/OpportunityModal.jsx', 'deal'], ['src/components/rails/TaskRail.jsx', 'task']]) {
        const s = read(f);
        const selAt = s.indexOf('<OwnerSelect options={ownerOpts}');
        const selEnd = s.indexOf('/>', selAt);
        assert.ok(selAt >= 0 && selEnd > selAt, f);
        // The line drawn right under the select, compiled and drawn as written.
        const lineAt = s.indexOf('\n', selEnd) + 1;
        const line = s.slice(lineAt, s.indexOf('\n', lineAt)).trim();
        assert.ok(line.startsWith('{') && line.endsWith('}'), `${f}: the line under the select is an expression`);
        const js = transformSync(`module.exports = (teamUnread, ownerNote, T, React) => (${line.slice(1, -1)});`, { loader: 'jsx', jsx: 'transform', format: 'cjs' }).code;
        const m = { exports: {} };
        new Function('module', js)(m);
        const drawn = (unread, note) => { const el = m.exports(unread, note, { inkMuted: '#777', sans: 'x' }, React); return el ? renderToStaticMarkup(el) : ''; };
        const note = sliceSeedNoteOf(kind, { ownerId: 'usr_gil' }, [], { users: USERS });
        assert.match(note, /You are viewing Gil Gone, who cannot be given/);
        assert.ok(drawn(null, note).includes(note) && drawn(null, note).includes('role="note"'),
            `REGRESSION (the review of §0.368, F-2): ${f} opened on the viewer under a slice and never said why`);
        assert.ok(drawn('Loading the team…', null).includes('Loading the team…'), `${f}: the load's words while unread`);
        assert.equal(drawn(null, null), '', 'nothing to say: no line');
        // The pick, as written: it clears the note.
        const sel = s.slice(selAt, selEnd);
        const onChange = sel.slice(sel.indexOf('onChange={') + 'onChange={'.length, sel.lastIndexOf('}'));
        const did = { note: 'kept', pick: null };
        new Function('setOwnerPick', 'setOwnerNote', 'setDirty', 'validationErrors', 'setValidationErrors', `return ${onChange};`)(
            (v) => { did.pick = v; }, (v) => { did.note = v; }, () => {}, {}, () => {})('usr_ann');
        assert.deepEqual([did.pick, did.note], ['usr_ann', null], `REGRESSION (the review of §0.368): ${f}'s pick left the slice note standing beside the member picked`);
    }
});

test('WIRING (§0.320): a held owner the picks leave out is drawn as itself, greyed, never picked anew — the owner select by heldOwnerOption; the account rail\'s typed label by heldOwnerPick', () => {
    const HELD = {
        'src/components/modals/OpportunityModal.jsx': ["heldOwnerOption(opportunity, 'opportunity', ownerOpts, settings?.users, { unread: teamUnread })", 'held={heldOwner}'],
        'src/components/rails/ContactRail.jsx': ["heldOwnerOption(contact, 'contact', ownerOpts, settings?.users, { unread: teamUnread })", 'held={heldOwner}'],
        'src/components/rails/TaskRail.jsx': ["heldOwnerOption(task, 'task', ownerOpts, settings?.users, { unread: teamUnread })", 'held={heldOwner}'],
        // Since §0.368: the Owner by id (held as the others), and the Assign Rep's words say nothing of who the name is (F-6).
        'src/components/rails/AccountRail.jsx': ["heldOwnerOption(account, 'account', ownerOpts, settings?.users, { unread: teamUnread })", 'held={heldOwner}',
            'const heldRep = account ? heldOwnerPick(account.assignedRep, allRepNames) : null;', '{heldRep && repSearch.trim() === heldRep && <div role="note"', '{heldRep} — {HELD_LABEL_WORDS}</div>}'],
    };
    for (const [f, pins] of Object.entries(HELD)) { const s = read(f); for (const p of pins) assert.equal(s.split(p).length, 2, `${f}: ${p}`); }
    // The select's held option is disabled, its placeholder too (tests/held-options.test.mjs names both).
    const sel = read('src/components/ui/OwnerSelect.jsx');
    assert.ok(sel.includes('{held && <option value={held.value} disabled>{held.label}</option>}'));
    assert.ok(sel.includes('{placeholder && <option value="" disabled>{OWNER_PLACEHOLDER}</option>}'));
});

// Since the review of §0.366 the blank is one rule (ownerBlankOf), run here and drawn; the rails hand it their own role and options.
test('RULE + RENDERED (§0.366, Q6; the review): a Sales Rep\'s contact picker offers herself alone — no Unassigned; a whole-org role\'s edit offers Unassigned; a task edit Unassigned for any role; a create with the viewer not offered, Me (the server\'s)', () => {
    const me = [{ value: 'usr_ann', label: 'Ann Active' }];
    const blank = (entity, create, wholeOrg, options = me, viewer = 'usr_ann') => ownerBlankOf({ entity, create, wholeOrg, options, me: viewer });
    assert.equal(blank('contact', false, false), null, 'REGRESSION (Q6): a Sales Rep offered Unassigned on her contact');
    assert.equal(blank('contact', false, true), 'Unassigned', 'an Admin\'s or a Manager\'s edit may clear it');
    assert.equal(blank('task', false, false), 'Unassigned', 'a task edit may take the owner off, any role');
    assert.equal(blank('task', false, true), 'Unassigned');
    for (const entity of ['contact', 'task']) {
        assert.equal(blank(entity, true, false), null, `${entity}: a create opens on the viewer, offered`);
        assert.equal(blank(entity, true, true, []), 'Me', `${entity}: the viewer not offered — Me, the server's caller`);
        assert.equal(blank(entity, true, false, me, null), 'Me', `${entity}: no member row here — Me`);
    }
    // Drawn: a Sales Rep's contact edit opened on none has the placeholder and no Unassigned; an Admin's has Unassigned.
    const { OwnerSelect } = built();
    const draw = (b) => renderToStaticMarkup(createElement(OwnerSelect, { options: me, value: '', blank: b, onChange: () => {} }));
    assert.ok(!draw(blank('contact', false, false)).includes('Unassigned') && draw(blank('contact', false, false)).includes('— Choose —'));
    assert.ok(draw(blank('contact', false, true)).includes('<option value="" selected="">Unassigned</option>'));
    // Each rail hands the rule its own entity, role and options.
    const c = read('src/components/rails/ContactRail.jsx');
    assert.equal(c.split("blank={ownerBlankOf({ entity: 'contact', create: isNew, wholeOrg: canSeeAll, options: ownerOpts, me: myIdHere })}").length, 2);
    assert.ok(c.includes('const ownerOpts = ownerOptionsOf(settings?.users, unarchived(contacts), { me: myIdHere, orgId: activeOrgId, wholeOrg: canSeeAll });'), 'wholeOrg false: the viewer alone (RULE above)');
    const t = read('src/components/rails/TaskRail.jsx');
    assert.equal(t.split("blank={ownerBlankOf({ entity: 'task', create: isNew, options: ownerOpts, me: myIdHere })}").length, 2);
    // Since §0.368 (A2, Q16): the account's Owner on the contact's rule — a Sales Rep herself alone, no Unassigned; an
    // Admin's or a Manager's edit Unassigned; a create on the viewer.
    assert.equal(blank('account', false, false), null, 'REGRESSION (§0.368): a Sales Rep offered Unassigned on her account');
    assert.equal(blank('account', false, true), 'Unassigned', 'an Admin\'s or a Manager\'s edit may clear it');
    assert.equal(blank('account', true, false), null, 'a create opens on the viewer, offered');
    assert.equal(blank('account', true, true, []), 'Me', 'the viewer not offered — Me');
    const a = read('src/components/rails/AccountRail.jsx');
    assert.equal(a.split("blank={ownerBlankOf({ entity: 'account', create: isNew, wholeOrg: canSeeAll, options: ownerOpts, me: myIdHere })}").length, 2);
    assert.ok(a.includes('const ownerOpts = ownerOptionsOf(settings?.users, unarchived(accounts), { me: myIdHere, orgId: activeOrgId, wholeOrg: canSeeAll });'), 'wholeOrg false: the viewer alone');
    assert.ok(a.includes("        setOwnerPick(account ? openedOwnerOf(account, 'account') : (ownerIdOf({ ownerId: myIdHere }) || ''));"), 'a create opens on the viewer by id, an edit on its owner');
    assert.deepEqual(ownerOptionsOf([ANN, LINKED, ADMIN], [], { me: 'usr_ann', orgId: 'org_a', wholeOrg: false }).map((o) => o.value), ['usr_ann'], 'a Sales Rep\'s options: herself');
});

test('RULE (the review of §0.366): a record held by a name no member holds is cleared by Unassigned — the name sent blank with the id, and the server\'s rule clears both', () => {
    for (const [entity, nameKey] of [['task', 'assignedTo'], ['contact', 'assignedRep']]) {
        const stored = { id: 'r1', ownerId: null, [nameKey]: 'Old Name' };
        const opened = openedOwnerOf(stored, entity);
        assert.equal(opened, HELD_NAME);
        const own = ownerSaveOf({ picked: '', opened, create: false, entity });
        assert.deepEqual(own, { set: { ownerId: null, [nameKey]: '', fromOwnerId: null }, leave: [] }, `REGRESSION (${entity}): Unassigned on a name-only owner sent the id alone — nothing named anew, the name stood, a 200`);
        const sent = { id: 'r1', ...own.set };
        const held = ownership.sendsHeldName(stored, sent, entity);   // as _lib.mjs ownerDecided hands it in
        assert.equal(held, false, 'the blank is no held name');
        assert.deepEqual(decideOwner({ entity, sent, stored, members: [], canSeeAll: true, held }), { write: { ownerId: null, [nameKey]: null } }, `${entity}: cleared`);
        // A held name untouched still sends nothing; a member picked from it still from none, the name left out.
        assert.deepEqual(ownerSaveOf({ picked: HELD_NAME, opened, create: false, entity }), { set: {}, leave: ['ownerId', nameKey] });
        assert.deepEqual(ownerSaveOf({ picked: 'usr_ann', opened, create: false, entity }), { set: { ownerId: 'usr_ann', fromOwnerId: null }, leave: [nameKey] });
    }
    // An owner by id cleared: the id alone, as before.
    assert.deepEqual(ownerSaveOf({ picked: '', opened: 'usr_ann', create: false, entity: 'task' }), { set: { ownerId: null, fromOwnerId: 'usr_ann' }, leave: ['assignedTo'] });
});

test('RULE (the review of §0.366): an active member a viewer is not offered is held as kept — never called "not an active member"; an inactive one or an invitation still is', () => {
    const opts = [{ value: 'usr_adm', label: 'Ada Admin' }];   // a viewer offered herself alone
    assert.deepEqual(heldOwnerOption({ ownerId: 'usr_ann' }, 'contact', opts, ROSTER), { value: 'usr_ann', label: `Ann Active — ${HELD_MEMBER_WORDS}` }, 'REGRESSION: an active colleague drawn as not an active member');
    assert.ok(!heldOwnerOption({ ownerId: 'usr_link' }, 'contact', opts, ROSTER).label.includes(HELD_OWNER_WORDS), 'joined: a login, active');
    assert.deepEqual(heldOwnerOption({ ownerId: 'usr_off' }, 'contact', opts, ROSTER).label, `Otto Off — ${HELD_OWNER_WORDS}`);
    assert.deepEqual(heldOwnerOption({ ownerId: 'usr_back' }, 'contact', opts, ROSTER).label, `Bea Back — ${HELD_OWNER_WORDS}`, 'reactivated before she joined: not a member who may own');
});

test('RULE (the review of §0.366): the Closed Lost dialog\'s stale words and Auto-assign\'s tally', () => {
    assert.equal(lostMovedWords({ ownerId: 'usr_bob', name: 'Bob Rep' }), 'Not saved as Closed Lost — this deal\'s Sales Rep was changed to Bob Rep after you opened it. Save again to save it as Closed Lost with the Sales Rep you chose in the deal window, or Cancel to leave the deal as it is.');
    assert.match(lostMovedWords({ ownerId: null, name: null }), /changed to no one \(unassigned\) after/);
    assert.match(lostMovedWords({ ownerId: 'usr_x', name: null }), /changed to another member after/);
    assert.equal(autoAssignTallyWords(1, 1), '1 lead assigned. 1 had been assigned by someone else after this list loaded — left as it is.');
    assert.equal(autoAssignTallyWords(0, 2), '0 leads assigned. 2 had been assigned by someone else after this list loaded — left as they are.');
});
