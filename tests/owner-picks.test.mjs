// tests/owner-picks.test.mjs (state §0.365, the review; guide §18b179 rule 16) — every screen that picks a member to send as an
// owner offers only an active member who has joined (src/utils/ownerPicks.js), the rule the server's owner rule refuses by
// (src/utils/ownerDecide.js step 9; _lib.mjs asMember / isOpenInvitationRow). The review found LeadModal's round-robin and
// the Leads tab's Auto-assign handing leads to an invitation — its 0 leads ranked it first — and each such save refused.
// RULE runs the helper, and holds it to the server's reading of the same rows; RENDERED draws the lead window and presses
// Distribute's Auto-assign; WIRING reads that every picker site asks the helper.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { parse } from '@babel/parser';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import './gates/engine.mjs';
import { isOpenInvitation, mayOwnRecords, ownerPicksOf, ownerPickNamesOf, ownerRefsOf, heldOwnerPick, leadRoutingOf, HELD_OWNER_WORDS } from '../src/utils/ownerPicks.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const lib = await import(new URL('netlify/functions/_lib.mjs', ROOT).href);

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

test('RULE: the picks — named, the screen\'s own role rule after; a held name they leave out is drawn as itself', () => {
    assert.deepEqual(ownerPickNamesOf(ROSTER), ['Ada Admin', 'Ann Active', 'Lin Linked', 'Rory Reader']);
    assert.deepEqual(ownerPickNamesOf(ROSTER, { keep: (u) => u.role !== 'ReadOnly' }), ['Ada Admin', 'Ann Active', 'Lin Linked']);
    assert.deepEqual(ownerRefsOf(ROSTER, { keep: (u) => u.userType !== 'ReadOnly' }), [{ id: 'usr_adm', name: 'Ada Admin' }, { id: 'usr_ann', name: 'Ann Active' }, { id: 'usr_link', name: 'Lin Linked' }]);
    assert.deepEqual(ownerPicksOf([{ ...ANN, name: '  ' }, null, ANN]).map((u) => u.id), ['usr_ann'], 'a row with no name is no pick');
    assert.deepEqual(ownerPickNamesOf([ANN, { ...ANN, id: 'usr_ann2' }]), ['Ann Active'], 'each name once');
    assert.equal(heldOwnerPick('Otto Off', ['Ann Active']), 'Otto Off');
    assert.equal(heldOwnerPick(' Ann Active ', ['Ann Active']), null, 'a pick is no held value');
    assert.equal(heldOwnerPick('', ['Ann Active']), null);
    assert.match(HELD_OWNER_WORDS, /not an active member/);
});

test('RULE: the lead window\'s round-robin chooses among the picks — an invitation with no leads is never first', () => {
    const leads = [{ assignee: 'Ann Active' }, { assignee: 'Ann Active' }, { assignee: 'Lin Linked' }];
    const reps = [INV, OFF, ANN, BACK, LINKED];
    assert.deepEqual(leadRoutingOf(ownerPickNamesOf(reps), leads), { assignee: 'Lin Linked', load: 1, rrPos: 2, total: 2, rule: 'Round-robin' });
    // Before the review the whole roster was offered: an invitation, with no leads, was routed every new lead.
    assert.equal(leadRoutingOf(reps.map((u) => u.name).sort(), leads).assignee, 'Bea Back', 'the defect the rule closes');
    assert.equal(leadRoutingOf([], leads), null, 'no member may own a lead: no routing');
    assert.equal(leadRoutingOf(['Ann Active'], null).assignee, 'Ann Active');
});

// ── RENDERED ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const require = createRequire(import.meta.url);
const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true }), useUser: () => ({ user: null }), useOrganization: () => ({}) };
let builtCache = null;
const built = () => {
    if (builtCache) return builtCache;
    const out = buildSync({ stdin: { contents: "export { default as LeadModal } from './src/components/modals/LeadModal.jsx'; export { DistributePanel } from './src/Tabs/LeadsTab.jsx'; export { AppProvider } from './src/AppContext.jsx';", resolveDir: fileURLToPath(ROOT), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : require(id)), m, m.exports);
    return (builtCache = m.exports);
};
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');

test('RENDERED: a new lead\'s routing, drawn by the lead window, names an active member who has joined — never the invitation with no leads', () => {
    const { LeadModal, AppProvider } = built();
    const ctx = { leads: [{ id: 'l1', assignee: 'Ann Active' }], contacts: [], settings: { users: [INV, BACK, OFF, ANN] }, showConfirm: () => {}, canSeeAll: true, currentUser: 'Ada Admin', escapeBlocked: () => false };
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
    const pool = Array.from({ length: 5 }, (_, i) => ({ id: `lead_${i}`, ownerId: null }));
    const sent = [];
    const reps = ownerRefsOf([INV, OFF, ANN, BACK, LINKED, RO], { keep: (u) => u.userType !== 'ReadOnly' });
    const tree = DistributePanel({ leads: pool, reps, onSaveLead: async (id, patch) => { sent.push([id, patch.assignedTo]); }, canDistribute: true, busy: false, setBusy: () => {} });
    const button = elements(tree).find((e) => e.type === 'button');
    assert.ok(button, 'the Auto-assign button');
    await button.props.onClick();
    assert.deepEqual(sent, [['lead_0', 'Ann Active'], ['lead_1', 'Lin Linked'], ['lead_2', 'Ann Active'], ['lead_3', 'Lin Linked'], ['lead_4', 'Ann Active']]);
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
    const SITES = {
        'src/components/modals/LeadModal.jsx': ["const repNames = useMemo(() => ownerPickNamesOf(settings?.users, { keep: u => u.role !== 'ReadOnly' }), [settings?.users]);", 'leadRoutingOf(repNames,'],
        'src/Tabs/LeadsTab.jsx': ["const ownerReps = useMemo(() => ownerRefsOf(settings?.users, { keep: u => u.userType !== 'ReadOnly' }), [settings]);"],
        'src/components/modals/OpportunityModal.jsx': ['const repPicks = ownerPicksOf(settings?.users);', '{repPicks.filter(u => u.name.toLowerCase().startsWith(repSearch.toLowerCase())).map(user => ('],
        'src/components/rails/AccountRail.jsx': ['const allRepNames = ownerPickNamesOf(settings?.users, { keep: u => !NON_REP_ROLES.includes(u.userType) });'],
        'src/components/rails/ContactRail.jsx': ['const allRepNames = ownerPickNamesOf(settings?.users, { keep: u => !NON_REP_ROLES.includes(u.userType) });'],
        'src/components/rails/TaskRail.jsx': ['const allRepNames = ownerPickNamesOf(settings?.users);'],
    };
    // The reads of settings.users each file keeps, none of them a pick: a lead request's requester and a rep's name named
    // (LeadsTab `reps`, one read), the @mention list (OpportunityModal teamMembers), the owner's name drawn (ContactRail ownerNameOf).
    const OTHER = { 'src/Tabs/LeadsTab.jsx': 1, 'src/components/modals/OpportunityModal.jsx': 1, 'src/components/rails/ContactRail.jsx': 1, 'src/components/rails/AccountRail.jsx': 0, 'src/components/rails/TaskRail.jsx': 0, 'src/components/modals/LeadModal.jsx': 0 };
    for (const [f, pins] of Object.entries(SITES)) {
        const s = read(f);
        assert.ok(/import \{[^}]*\} from '(\.\.\/)+utils\/ownerPicks\.js';/.test(s), `${f}: imports the rule`);
        for (const p of pins) assert.ok(s.includes(p), `${f}: ${p}`);
        const reads = s.split('settings?.users').length - 1 - pins.reduce((n, p) => n + p.split('settings?.users').length - 1, 0);
        assert.equal(reads, OTHER[f], `${f}: a new read of the roster — a pick goes through ownerPicks.js, any other named here`);
    }
    // The Leads tab's pickers and Distribute are handed the picks; the requests panel names every member.
    const lt = read('src/Tabs/LeadsTab.jsx');
    for (const p of ['<DistributePanel leads={allLeads} reps={ownerReps}', '{repPick && <RepPickerPopover reps={ownerReps} anchor={repPick.rect}', 'reps={ownerReps /* its one use', 'ownerReps={ownerReps}', '<RequestsPanel requests={leadRequests || []} leads={allLeads} reps={reps}']) assert.ok(lt.includes(p), p);
    const ast = parse(lt, { sourceType: 'module', plugins: ['jsx'] });
    const pickers = [];
    walk(ast, (n) => { if (n.type === 'JSXOpeningElement' && ['RepPickerPopover', 'DistributePanel'].includes(n.name.name)) pickers.push(lt.slice(n.attributes.find((a) => a.name?.name === 'reps').value.expression.start, n.attributes.find((a) => a.name?.name === 'reps').value.expression.end)); });
    assert.deepEqual(pickers.sort(), ['ownerReps', 'reps || []', 'ownerReps'].sort(), 'the cockpit\'s picker is handed CockpitView\'s reps — LeadsTab hands it ownerReps');
});

test('WIRING (§0.320): a held owner the picks leave out is drawn as itself, greyed, never picked anew — each screen by heldOwnerPick over its own picks', () => {
    const HELD = {
        'src/components/modals/OpportunityModal.jsx': ['const heldRep = opportunity?.id ? heldOwnerPick(opportunity.salesRep, repPicks.map(u => u.name)) : null;',
            '{heldRep && heldRep.toLowerCase().startsWith(repSearch.toLowerCase()) && (\n                                                        <div aria-disabled="true" onMouseDown={e => e.preventDefault()}', '{heldRep} — {HELD_OWNER_WORDS}'],
        'src/components/rails/AccountRail.jsx': ['const heldRep = account ? heldOwnerPick(account.assignedRep, allRepNames) : null;', '{heldRep && repSearch.trim() === heldRep && <div role="note"', '{heldRep} — {HELD_OWNER_WORDS}</div>}'],
        'src/components/rails/ContactRail.jsx': ['const heldRep = contact ? heldOwnerPick(contact.assignedRep, allRepNames) : null;', '{heldRep && repSearch.trim() === heldRep && <div role="note"', '{heldRep} — {HELD_OWNER_WORDS}</div>}'],
        'src/components/rails/TaskRail.jsx': ['const heldAssignee = !isNew && task ? heldOwnerPick(task.assignedTo, allRepNames) : null;', '{assignSearch && (allRepNames.includes(assignSearch) || assignSearch === heldAssignee) ? (',
            "<span style={assignSearch === heldAssignee ? { color: T.inkMuted } : undefined}>{assignSearch}{assignSearch === heldAssignee ? ` — ${HELD_OWNER_WORDS}` : ''}</span>"],
    };
    for (const [f, pins] of Object.entries(HELD)) { const s = read(f); for (const p of pins) assert.equal(s.split(p).length, 2, `${f}: ${p}`); }
    // The deal window's held row is no suggestion: it has no click of its own, and the picks alone are pressed.
    const m = read('src/components/modals/OpportunityModal.jsx');
    const row = m.slice(m.indexOf('{heldRep && heldRep.toLowerCase()'), m.indexOf('{repPicks.filter(u => u.name.toLowerCase()'));
    assert.ok(row.length > 0 && !/onClick|setFormData|handleChange/.test(row), 'REGRESSION: the held name can be picked again');
});
