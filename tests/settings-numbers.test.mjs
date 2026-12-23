// tests/settings-numbers.test.mjs — the figures inside a settings save (state §0.409; the batch plan's step 62; guide
// §18b223). A SPIFF at 150% of revenue, a commission rate of 150, a blank KPI threshold and a lead source whose Good is
// below its Average were stored as sent; a change of approval routing dropped the tiers' approvers and let their discounts
// through. THE GUARD: the rules run (src/utils/settingsNumbers.js, spiffClaims.js spiffsRefused, quoteRules.js
// approvalDropRefusal); the settings endpoint run with the database faked (tests/gates/engine.mjs); the Sales Manager's
// Administration, the KPI thresholds, the Lead conversion benchmarks and Reports → Leads mounted, typed into and saved.
// Another org's stored row, and the quote that still waits, run in tests/integration/written-selects.itest.mjs and
// approval-routing.itest.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { commissionTiersRefused, kpiRowRefused, kpiThresholdsRefused, benchmarkRowsOf, benchmarksRefused } from '../src/utils/settingsNumbers.js';
import { spiffsRefused, claimFigures } from '../src/utils/spiffClaims.js';
import { approvalDropRefusal, cleanApprovalTiers, quoteNeedsApproval } from '../src/utils/quoteRules.js';
import { DEFAULT_SETTINGS } from '../src/utils/settingsDefaults.js';
import { T } from '../src/tokens.js';

const G = globalThis.__gates;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');

const ME = { id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Me', email: 'me@itest.invalid', role: 'Admin', active: true, profile: {} };
// A PUT over the settings `stored` (null: the org has no row yet): { status, body, wrote } — wrote: what reached the row.
const put = async (body, stored = {}) => {
    invalidateRoster();
    Object.assign(G, { ops: [], sql: false, execute: null, auth: { userId: 'user_me', orgId: 'org_a', userRole: 'Admin', managedReps: [], error: null }, rows: (op) => {
        if (op.table === 'users') return [ME];
        if (op.table !== 'settings') return [];
        if (op.kind === 'insert') return [{ id: 'org_a' }];
        return stored ? [{ id: 'org_a', orgId: 'org_a', extra: stored, stages: [], updatedAt: new Date(0) }] : [];
    } });
    const r = await (await load('settings'))({ httpMethod: 'PUT', headers: {}, queryStringParameters: {}, body: JSON.stringify(body) }, {});
    return { status: r.statusCode, body: JSON.parse(r.body), wrote: G.ops.filter((o) => o.kind === 'insert' && o.table === 'settings').map((o) => o.given.extra)[0] ?? null };
};
const lands = async (body, stored, why) => { const r = await put(body, stored); assert.equal(r.status, 200, `${why}: ${JSON.stringify(r.body)}`); for (const [k, v] of Object.entries(body)) assert.deepEqual(r.wrote[k], v, why); };
const refused = async (body, stored, error, why) => { const r = await put(body, stored); assert.deepEqual([r.status, r.body, r.wrote], [400, { error, field: Object.keys(body)[0] }, null], `REGRESSION: ${why}`); };

// ── The SPIFF board ──────────────────────────────────────────────────────────────────────────────────────────────────

const FLAT = 'a flat amount must be a number from 0 to 9,999,999,999.99', PCT = 'a percent of revenue must be a number from 0 to 100';
const MULT = 'a multiplier must be a number above 0, up to 999.999', TYPE = 'choose a type — Flat $, % Revenue or Multiplier';
const sp = (id, type, amount, name = 'Push') => ({ id, name, type, amount, active: true });

test('SN1 a SPIFF named anew is one a claim can read: its type one of three, its amount in that type\'s range, a blank flat or percent 0', async () => {
    for (const [type, amount, why] of [['flat', -5, FLAT], ['flat', 'lots', FLAT], ['flat', 10000000000, FLAT], ['pct', 100.5, PCT], ['pct', 'half', PCT], ['multiplier', '', MULT], ['multiplier', 1000, MULT],
        ['Flat', 5, TYPE], [undefined, 5, TYPE], [null, 5, TYPE], ['constructor', 5, TYPE]]) {
        assert.ok(claimFigures(sp('s', type, amount), null).refused, 'no claim reads it');
        await refused({ spiffs: [sp('ok', 'flat', 5), sp('new', type, amount, ' Q4 push ')] }, {}, `SPIFF "Q4 push": ${why}.`, `a ${type} SPIFF of ${amount} stored`);
    }
    const good = [sp('a', 'flat', ''), sp('b', 'flat', '500'), sp('c', 'pct', ''), sp('d', 'pct', 100), sp('e', 'multiplier', '1.5'), sp('f', 'multiplier', 999.999), sp('g', 'flat', 0)];
    await lands({ spiffs: good }, {}, 'each in range');
    assert.equal(spiffsRefused([{ id: 'x', type: 'flat', amount: -1 }], null).error, `SPIFF "Unnamed": ${FLAT}.`);
    for (const none of [undefined, null, 'x', {}]) assert.equal(spiffsRefused(none, []), null, 'a value that is no list is listShapeRefused\'s');
    await refused({ spiffs: [sp('a', 'pct', 150)] }, null, `SPIFF "Push": ${PCT}.`, 'an org with no settings row was not asked');
});

test('SN2 a SPIFF the stored board holds is never asked again — by its id, type and amount; one of them changed is', async () => {
    const held = [sp('p', 'pct', 150), { id: 't', name: 'Old', amount: 5 }, { id: 'o', name: 'Odd', type: 'flat', amount: { a: 1 } }];
    await lands({ spiffs: held.map((s) => ({ ...s, name: `${s.name} renamed`, active: false })) }, { spiffs: held }, 'renamed, switched off');
    await lands({ spiffs: [{ ...held[0], amount: '150' }] }, { spiffs: held }, 'the same amount as text');
    await refused({ spiffs: [{ ...held[0], amount: 200 }] }, { spiffs: held }, `SPIFF "Push": ${PCT}.`, 'a held SPIFF took a new bad amount');
    await refused({ spiffs: [{ ...held[0], type: 'bonus' }] }, { spiffs: held }, `SPIFF "Push": ${TYPE}.`, 'a held SPIFF took a new type unasked');
    await refused({ spiffs: [...held, sp('new', 'pct', 150)] }, { spiffs: held }, `SPIFF "Push": ${PCT}.`, 'another SPIFF\'s stored 150 excused a new one');
    await refused({ spiffs: [sp('f', 'flat ', -5)] }, { spiffs: [sp('f', 'flat', -5)] }, `SPIFF "Push": ${TYPE}.`, 'a type no claim reads passed as the held one beside it');
    await lands({ spiffs: [sp('new', 'flat', 5)] }, { spiffs: { a: 1 } }, 'a stored value that is no list holds nothing');
    await refused({ spiffs: [sp('new', 'pct', 150)] }, { spiffs: { a: 1 } }, `SPIFF "Push": ${PCT}.`, 'nor stops the save');
    // Shapes an old row may hold, sent back as they stand: a null entry, one with no id, an id twice.
    const odd = [null, { name: 'No id', type: 'pct', amount: 300 }, sp('d', 'pct', 150), sp('d', 'pct', 160)];
    await lands({ spiffs: odd }, { spiffs: odd }, 'as stored');
});

// ── The commission tiers ─────────────────────────────────────────────────────────────────────────────────────────────

const tier = (minPercent, maxPercent, rate) => ({ minPercent, maxPercent, rate });
const plan = (...commissionTiers) => ({ quotaData: { commissionTiers } });

test('SN3 a commission tier named anew: a minimum from 0, a maximum above it or none, a rate 0 to 100 — refused by its place', async () => {
    const MIN = 'the minimum must be a number, 0 or more', MAX = 'the maximum must be a number above the minimum', RATE = 'the rate must be a number from 0 to 100';
    for (const [bad, why] of [[tier(-1, 50, 5), MIN], [tier('', 50, 5), MIN], [tier(50, 50, 5), MAX], [tier(50, 20, 5), MAX], [tier(0, 'x', 5), MAX], [tier(0, 50, 150), RATE], [tier(0, 50, -5), RATE], [tier(0, 50, ''), RATE], [{ min: 0, max: 50, rate: 5 }, MIN], [null, 'it must have a minimum, a maximum and a rate']]) {
        await refused(plan(tier(0, 50, 5), bad), {}, `Commission tier 2: ${why}.`, `${JSON.stringify(bad)} stored`);
    }
    await lands(plan(tier(0, 50, 0), tier(1200, 999, 100), tier(999, 1500, 7.5)), {}, 'no upper end at 999 or more, whatever the minimum');
    await lands(plan(tier(0, null, 5), { minPercent: 50, rate: 5 }, tier(0, '', 5), tier(0, '  ', '0')), {}, 'no maximum is no upper end, as the card draws it');
    await lands({ quotaData: structuredClone(DEFAULT_SETTINGS.quotaData) }, {}, 'the app\'s own four');
    for (const quotaData of [plan().quotaData, { commissionTiers: null }, { other: 1 }, 'abc']) await lands({ quotaData }, {}, `${JSON.stringify(quotaData)} asks nothing`);
    await refused({ quotaData: { commissionTiers: { a: 1 } } }, {}, 'The commission tiers must be a list.', 'a value that is no list stored');
    await lands({ quotaData: { commissionTiers: { a: 1 } } }, { quotaData: { commissionTiers: { a: 1 } } }, 'the stored value, sent back');
});

test('SN4 a stored commission tier is never asked again — its three figures as they stand, by value; one of them changed is', async () => {
    const stored = plan(tier(0, 50, 150), tier(50, 100, 8), null);
    await lands(plan(tier('0', 50, 150), tier(50, 100, 9), null), stored, 'beside an edited one');
    await lands(plan(tier(50, 100, 9), tier(0, 50, 150)), stored, 'moved');
    await refused(plan(tier(0, 60, 150)), stored, 'Commission tier 1: the rate must be a number from 0 to 100.', 'a held tier changed, its bad rate unasked');
    await refused(plan(tier(-5, 50, 150)), stored, 'Commission tier 1: the minimum must be a number, 0 or more.', 'a held tier took a new bad minimum');
    assert.equal(commissionTiersRefused(plan(tier(0, 50, 150)).quotaData, 'abc')?.field, 'quotaData', 'a stored value of another shape holds nothing');
});

// ── The KPI thresholds ───────────────────────────────────────────────────────────────────────────────────────────────

const kpi = (k, good, ok, poor, more = {}) => ({ k, unit: '%', good, ok, poor, reverse: false, ...more });

test('SN5 a KPI named anew: a name, three numbers, in the order its "Lower is better" asks — two of one name stand', async () => {
    const DOWN = 'Good > Ok > Poor required', UP = 'Good < Ok < Poor required (lower is better)';
    for (const [row, why] of [[kpi('Win', 30, 22, ''), 'KPI "Win": Poor must be a number'], [kpi('Win', null, 22, 15), 'KPI "Win": Good must be a number'], [kpi('Win', 30, 'x', 15), 'KPI "Win": Ok must be a number'], [kpi('Win', 'Infinity', 22, 15), 'KPI "Win": Good must be a number'],
        [kpi('Win', 20, 22, 15), `KPI "Win": ${DOWN}`], [kpi('Win', 30, 15, 15), `KPI "Win": ${DOWN}`], [kpi('Days', 50, 35, 70, { reverse: true }), `KPI "Days": ${UP}`], [kpi('Win', 30, 22, '  '), 'KPI "Win": Poor must be a number'], [kpi('Win', 30, 22, false), 'KPI "Win": Poor must be a number'], [kpi('Win', 15, 15, 10), `KPI "Win": ${DOWN}`],
        [kpi('Days', 10, 20, 5, { reverse: true }), `KPI "Days": ${UP}`], [kpi('Days', 10, 10, 20, { reverse: true }), `KPI "Days": ${UP}`], [kpi('Days', 10, 20, 20, { reverse: true }), `KPI "Days": ${UP}`], [kpi(' ', 3, 2, 1), 'KPI 2: A KPI needs a name'], [null, 'KPI 2: A KPI needs a name']]) {
        await refused({ kpiThresholds: [kpi('Fine', 100, 80, 60), row] }, {}, `${why}.`, `${JSON.stringify(row)} stored`);
    }
    await lands({ kpiThresholds: [kpi('X (copy)', 100, 80, -5), kpi('X (copy)', 100, 80, -5), kpi('Days', 35, 50, 700, { reverse: true }), kpi('As text', '100', '80', '9')] }, {}, 'no bound of 100; two rows of one name');
    for (const none of [null, []]) assert.equal(kpiThresholdsRefused(none, []), null);
    await refused({ kpiThresholds: { a: 1 } }, {}, 'The KPI thresholds must be a list.', 'a value that is no list stored');
    await lands({ kpiThresholds: { a: 1 } }, { kpiThresholds: { a: 1 } }, 'the stored value, sent back');
});

test('SN6 a stored KPI is never asked again — its name, three figures and "Lower is better"; another unit or hidden asks nothing', async () => {
    const kpiThresholds = [kpi('Bad', 10, 20, 30), kpi('Good one', 30, 20, 10), null];
    await lands({ kpiThresholds: [kpi('Bad', 10, 20, 30, { unit: 'd', hidden: true }), kpi('Good one', 40, 20, 10), null] }, { kpiThresholds }, 'beside a good edit');
    await lands({ kpiThresholds: [{ k: 'Bad', good: 10, ok: 20, poor: 30 }] }, { kpiThresholds }, 'no "reverse" is false');
    await refused({ kpiThresholds: [kpi('Good one', 30, 20, 10, { reverse: true })] }, { kpiThresholds }, 'KPI "Good one": Good < Ok < Poor required (lower is better).', '"Lower is better" ticked on a held row, its order never asked');
    await refused({ kpiThresholds: [kpi('Renamed', 10, 20, 30)] }, { kpiThresholds }, 'KPI "Renamed": Good > Ok > Poor required.', 'a held row\'s figures under another name');
    assert.equal(kpiRowRefused(kpi('Bad', 10, 20, 31), kpiThresholds), 'Good > Ok > Poor required');
    await lands({ kpiThresholds: [kpi('Win', 30, 20, 10)] }, { kpiThresholds: 'abc' }, 'a stored value that is no list holds nothing, and stops no save');
});

// ── The lead conversion benchmarks ───────────────────────────────────────────────────────────────────────────────────

const bench = (source, good, avg, poor) => ({ source, good, avg, poor });

test('SN7 a source named anew: 0 to 100, Good over Average over Poor, listed once — the refusal says which figure to change', async () => {
    for (const [row, error] of [[bench('Inbound', 10, 40, 5), 'Inbound: Good is below Average — raise Good, or lower Average.'], [bench('Inbound', 20, 5, 10), 'Inbound: Average is below Poor — raise Average, or lower Poor.'],
        [bench('Inbound', 150, 10, 5), 'Inbound: Good must be a number from 0 to 100.'], [bench('Inbound', 20, 10, -1), 'Inbound: Poor must be a number from 0 to 100.'], [bench('_default', 20, '', 5), 'All other sources: Average must be a number from 0 to 100.'],
        [bench(null, 20, 10, 5), 'Source 2 needs a name.'], [bench(' ', 20, 10, 5), 'Source 2 needs a name.'], [null, 'Source 2 needs a name.'], [bench(' web ', 30, 10, 5), 'Web is listed more than once — keep one row for it.']]) {
        await refused({ leadConvBenchmarks: [bench('Web', 20, 10, 10), row] }, {}, error, `${JSON.stringify(row)} stored`);
    }
    await lands({ leadConvBenchmarks: [bench('Web', 100, 0, 0), bench('Inbound', 10, 10, 10)] }, {}, 'equal figures stand');
    for (const none of [null, []]) assert.equal(benchmarksRefused(none, []), null);
    await refused({ leadConvBenchmarks: { a: 1 } }, {}, 'The benchmarks must be a list.', 'a value that is no list stored');
    await lands({ leadConvBenchmarks: { a: 1 } }, { leadConvBenchmarks: { a: 1 } }, 'the stored value, sent back');
});

test('SN8 a stored benchmark is never asked again, nor a source the stored list repeats — a third of it is; the rows as a screen reads them', async () => {
    const leadConvBenchmarks = [bench('Web', 20, 10, 10), bench('web', 5, 50, 90), bench('Bad', 150, 1, 2)];
    await lands({ leadConvBenchmarks: [...leadConvBenchmarks, bench('New', 9, 5, 1)] }, { leadConvBenchmarks }, 'beside a new one');
    await refused({ leadConvBenchmarks: [...leadConvBenchmarks, bench('WEB', 20, 10, 10)] }, { leadConvBenchmarks }, 'Web is listed more than once — keep one row for it.', 'a stored pair excused a third');
    await refused({ leadConvBenchmarks: [bench('Bad', 150, 1, 1)] }, { leadConvBenchmarks }, 'Bad: Good must be a number from 0 to 100.', 'a held row changed, its 150 unasked');
    await refused({ leadConvBenchmarks: [bench('Other', 150, 1, 2)] }, { leadConvBenchmarks }, 'Other: Good must be a number from 0 to 100.', 'another source\'s stored figures excused a new one');
    assert.deepEqual(benchmarkRowsOf([null, 'x', { source: 7 }, {}, bench('Web', 1, 1, 1)]), [bench('Web', 1, 1, 1)]);
    for (const v of [null, undefined, {}, 'Web', 7]) assert.deepEqual(benchmarkRowsOf(v), []);
});

// ── The approval routing ─────────────────────────────────────────────────────────────────────────────────────────────

const ROLE_TIERS = [{ id: 'rep', label: 'Rep', maxDiscount: 0.1 }, { id: 'vp', label: 'VP band', maxDiscount: 1, approverRole: 'Manager' }];
const DROPPED = (name) => `Tier "${name}": it needs approval, but names no approver for this routing — choose one, or No approval needed.`;

test('SN9 a change of approval routing that leaves a tier with no approver is refused, naming it — its discounts went out with no approval', async () => {
    const stored = { approvalRouting: 'role', approvalTiers: ROLE_TIERS }, half = { lineItems: [{ listPrice: 100, discountPct: 50 }] };
    assert.deepEqual([quoteNeedsApproval(half, ROLE_TIERS), quoteNeedsApproval(half, cleanApprovalTiers(ROLE_TIERS, 'person'))], [true, false], 'what the switch would open');
    for (const approvalRouting of ['person', null]) {
        const r = await put({ approvalRouting }, stored);
        assert.deepEqual([r.status, r.body, r.wrote], [400, { error: DROPPED('VP band'), field: 'approvalTiers' }, null], `REGRESSION: a switch to ${approvalRouting} dropped the approver`);
    }
    // The body's own tiers are judged where it sends them.
    const sent = await put({ approvalRouting: 'person', approvalTiers: ROLE_TIERS.map((t) => ({ ...t, label: '' })) }, {});
    assert.deepEqual([sent.status, sent.body.error], [400, DROPPED('Tier 2')]);
    const ok = await put({ approvalRouting: 'person', approvalTiers: [ROLE_TIERS[0], { ...ROLE_TIERS[1], approverUserId: 'usr_me' }] }, stored);
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.deepEqual(ok.wrote.approvalTiers.map((t) => [t.approverUserId, t.approverRole]), [[null, null], ['usr_me', null]]);
    assert.equal((await put({ approvalRouting: 'person' }, { approvalRouting: 'role', approvalTiers: [ROLE_TIERS[0]] })).status, 200, 'a tier with no approver never blocks a switch');
    // The tiers sent alone, over a stored routing by role: a person's id is no approver there.
    const alone = await put({ approvalTiers: [{ id: 'vp', label: 'VP', maxDiscount: 1, approverUserId: 'usr_me' }] }, stored);
    assert.deepEqual([alone.status, alone.body, alone.wrote], [400, { error: DROPPED('VP'), field: 'approvalTiers' }, null], 'REGRESSION: asked of a change of routing alone');
    // The save keeps twelve tiers: a thirteenth was cut off unsaid, and the twelfth, with no approver, then reached 100%.
    const twelve = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, label: `T${i}`, maxDiscount: (i + 1) / 20 }));
    for (const approvalRouting of ['person', 'role', null]) {
        const cut = await put({ approvalRouting, approvalTiers: [...twelve, ROLE_TIERS[1]] }, stored);
        assert.deepEqual([cut.status, cut.body, cut.wrote], [400, { error: 'Keep at most 12 approval tiers — remove 1.', field: 'approvalTiers' }, null], `REGRESSION: a thirteenth tier cut off, ${approvalRouting}`);
    }
    assert.equal((await put({ approvalRouting: 'person', approvalTiers: twelve }, stored)).status, 200, 'twelve stand');
    // An old workspace's free text is no approver by role; beside a role it is dropped as before.
    assert.equal(approvalDropRefusal([{ label: 'Top', maxDiscount: 1, approver: 'CEO' }], 'role'), DROPPED('Top'));
    assert.equal(approvalDropRefusal([{ label: 'Top', maxDiscount: 1, approver: 'CEO', approverRole: 'Admin' }], 'role'), null);
    assert.equal(approvalDropRefusal(ROLE_TIERS, 'role'), null);
    for (const none of [null, undefined, [], 'x', [null]]) assert.equal(approvalDropRefusal(none, 'person'), null);
    // A role the app does not know keeps its own, more exact words.
    assert.match((await put({ approvalRouting: 'role' }, { approvalTiers: [{ ...ROLE_TIERS[1], approverRole: 'VP' }] })).body.error, /"VP" is not a role that approves quotes/);
});

// ── The screens, mounted ─────────────────────────────────────────────────────────────────────────────────────────────

let built = null;
const app = () => (built ??= bundleOf(`export { default as SalesManagerTab } from './src/Tabs/SalesManagerTab.jsx';
    export { default as ReportsTab } from './src/Tabs/ReportsTab.jsx';
    export { KPIThresholdsDetail } from './src/Tabs/settings/salesProcess/KPIThresholdsDetail.jsx';
    export { LeadConversionDetail } from './src/Tabs/settings/salesProcess/LeadConversionDetail.jsx';
    export { ApprovalTiersDetail } from './src/Tabs/settings/quoting/ApprovalTiersDetail.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useState } from 'react';`));
const STAFF = [{ id: 'usr_me', clerkUserId: 'user_me', name: 'Ada Admin', userType: 'Admin', role: 'Admin', active: true, orgId: 'org_a' }];
// One screen over `stored`, its saves answered as the server would: refused by the real rule's words where one is.
const open = (name, stored, more = {}) => {
    page();
    globalThis.Node ??= class Node {};
    globalThis.window.__getClerkToken = async () => 't';
    localStorage.setItem('tab:salesmgr:subTab', 'admin'); localStorage.setItem('tab:reports:subTab', 'leads');
    const B = app();
    B.setRequestOrg('org_a');
    const st = { sent: [], saveRef: { current: null } };
    globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
        const b = body ? JSON.parse(body) : null;
        if (method === 'PUT' && String(url).endsWith('/settings')) st.sent.push(b);
        const answer = method === 'PUT' ? { success: true, revs: {} } : {};
        if (method === 'PUT' && st.down) return { ok: false, status: 500, headers: { get: () => null }, json: async () => ({}), text: async () => '{}', clone() { return this; } };
        return { ok: true, status: 200, headers: { get: () => null }, json: async () => answer, text: async () => JSON.stringify(answer), clone() { return this; } };
    };
    const noop = () => {};
    const App = () => {
        const [settings, setSettings] = B.useState({ users: STAFF, teams: [], territories: [], fiscalYearStart: '1', revs: {}, ...stored });
        st.settings = settings;
        const ctx = { settings, setSettings, settingsOrgId: 'org_a', activeOrgId: 'org_a', userRole: 'Admin', currentUser: 'Ada Admin', currentUserId: 'usr_me', myIdHere: 'usr_me', loads: {},
            opportunities: [], visibleAllPipelines: [], visibleOpportunities: [], activities: [], tasks: [], visibleTasks: [], accounts: [], contacts: [], leads: [], quotes: [], coachingNotes: [], spiffClaims: [], calendarEvents: [], stages: [],
            allPipelines: [{ id: 'default', name: 'New Business' }], activePipeline: { id: 'default', name: 'New Business' }, setActiveTab: noop, setViewingRep: noop, setMyProfile: noop, setSpiffClaims: noop, showConfirm: noop, setSettingsDirty: noop, settingsSaveRef: st.saveRef, isMobile: false, escapeBlocked: () => false, ...more };
        return createElement(B.AppProvider, { value: ctx }, createElement(B[name], { settings, setSettings, onBack: noop, setSettingsDirty: noop, settingsSaveRef: st.saveRef }));
    };
    const s = st.s = mount(() => createElement(App));
    st.numbers = () => s.all((n) => n.type === 'input' && n.props.type === 'number');
    // A press whose save may refuse, as a browser runs it: the rejection is the control's own.
    st.press = async (words) => { const b = s.button(words); if (b.props.disabled) throw new Error('pressed while disabled'); const p = b.props.onClick({ preventDefault() {}, stopPropagation() {} }); const e = p?.then ? await settled(p.then(() => null, (x) => x)) : null; await s.turns(8); return e; };
    return st;
};

test('SN10 the SPIFF board mounted: a bad amount sends nothing and says why; a type off the list is drawn as itself, never as Flat $', async () => {
    const st = open('SalesManagerTab', { spiffs: [sp('p', 'pct', 150, 'Old push'), { id: 't', name: 'Untyped', amount: 5, active: true }, sp('b', 'bonus', 5, 'Bonus')] });
    await st.s.turns(6);
    const { s } = st;
    const types = () => s.all((n) => n.type === 'select' && n.children.some((c) => c.props?.value === 'multiplier'));
    assert.deepEqual(types().map((n) => [n.props.value, n.children.filter((c) => c.props.disabled).map((c) => [c.props.value, s.textOf(c)])]),
        [['pct', []], ['', [['', 'No type']]], ['bonus', [['bonus', 'bonus (not a SPIFF type)']]]], 'REGRESSION: a type off the list shown as Flat $');
    const amount = () => s.all((n) => n.type === 'input' && n.props.placeholder === '0' && n.props.type === 'number');
    s.type(amount().at(-3), '200');
    await st.press('Save SPIFFs');
    assert.deepEqual(st.sent, [], 'REGRESSION: a SPIFF of 200% sent');
    assert.ok(s.text().includes(`Not saved — SPIFF "Old push": ${PCT}.`), s.text());
    // The refusal goes with the draft it was about: Cancel, or the figure typed over.
    const said = () => s.text().includes('Not saved');
    s.press(s.button('Cancel')); await s.turns(2);
    assert.equal(said(), false, 'REGRESSION: a refusal stayed after its draft was cancelled');
    s.type(amount().at(-3), '200');
    await st.press('Save SPIFFs');
    assert.equal(said(), true);
    s.type(amount().at(-3), '20'); await s.turns(2);
    assert.equal(said(), false, 'REGRESSION: a refusal stayed over a figure put right');
    await st.press('Save SPIFFs');
    assert.deepEqual(st.sent.map((b) => b.spiffs.map((x) => x.amount)), [['20', 5, 5]], 'the held two never asked again');
    s.type(amount().at(-1), '-1');
    await st.press('Save SPIFFs');
    assert.equal(st.sent.length, 1, 'REGRESSION: only the first SPIFF asked');
    // No name: the same card's refusal, and it goes the same way.
    s.press(s.button('Cancel')); await s.turns(2);
    s.type(s.one((n) => n.type === 'input' && n.props.value === 'Old push'), ' ');
    await st.press('Save SPIFFs');
    assert.ok(s.text().includes('Not saved — give every SPIFF a name.'));
    s.press(s.button('Cancel')); await s.turns(2);
    assert.equal(said(), false);
});

test('SN11 the commission plan mounted: a rate below 0 sends nothing and says which tier; a good one saves', async () => {
    const st = open('SalesManagerTab', { quotaData: { commissionTiers: [tier(0, 50, 5), tier(50, 999, 8)] } });
    await st.s.turns(6);
    const rate = () => st.s.all((n) => n.type === 'input' && n.props.type === 'number' && n.props.style?.width === 55)[5];
    st.s.type(rate(), '-5');
    await st.press('Save plan');
    assert.deepEqual(st.sent, [], 'REGRESSION: a rate of -5 sent');
    assert.ok(st.s.text().includes('Not saved — Commission tier 2: the rate must be a number from 0 to 100.'), st.s.text());
    st.s.press(st.s.button('Cancel')); await st.s.turns(2);
    assert.ok(!st.s.text().includes('Not saved'), 'REGRESSION: a refusal stayed after its draft was cancelled');
    st.s.type(rate(), '9');
    await st.press('Save plan');
    assert.deepEqual(st.sent.map((b) => b.quotaData.commissionTiers[1].rate), [9]);

    // Beside a stored rate of 150, and in a stored tier with no maximum — drawn as no upper end, so saved as one.
    const held = open('SalesManagerTab', { quotaData: { commissionTiers: [tier(0, 50, 150), tier(50, null, 8)] } });
    await held.s.turns(6);
    held.s.type(held.s.all((n) => n.type === 'input' && n.props.type === 'number' && n.props.style?.width === 55)[5], '9');
    await held.press('Save plan');
    assert.deepEqual(held.sent.map((b) => b.quotaData.commissionTiers), [[tier(0, 50, 150), tier(50, null, 9)]], `REGRESSION: a stored tier held the plan shut: ${held.s.text()}`);
});

test('SN12 the KPI thresholds mounted: a blank threshold marks its row and sends nothing; a stored bad row takes a new unit', async () => {
    const st = open('KPIThresholdsDetail', {});
    const { s } = st;
    s.type(st.numbers()[3], '');   // Win rate, Poor
    assert.ok(s.text().includes('Poor must be a number'), 'REGRESSION: a blank threshold passed as 0');
    assert.ok(s.button('Save changes').props.disabled);
    await assert.rejects(settled(st.saveRef.current()), /Fix the highlighted thresholds/, 'the leave guard\'s save too');
    assert.deepEqual(st.sent, []);
    s.type(st.numbers()[3], '14');
    assert.equal(await st.press('Save changes'), null);
    assert.equal(st.sent[0].kpiThresholds[1].poor, 14, 'the app\'s own six pass');
    assert.equal(kpiThresholdsRefused(st.sent[0].kpiThresholds, null), null);

    const held = open('KPIThresholdsDetail', { kpiThresholds: [kpi('Bad', 10, 20, 30)] }), h = held.s;
    h.press(h.button('⋯')); h.press(h.button('Edit unit & format'));
    h.type(h.one((n) => n.type === 'select'), 'd');
    assert.ok(!h.text().includes('Good > Ok > Poor required'), 'REGRESSION: a stored row marked for its unit');
    assert.equal(await held.press('Save changes'), null, 'REGRESSION: a stored row held its panel shut');
    assert.equal(held.sent[0].kpiThresholds[0].unit, 'd');
});

test('SN13 the KPI thresholds mounted: a duplicate of a stored bad row, and "Lower is better" ticked, are refused in the panel\'s own words, nothing sent', async () => {
    const st = open('KPIThresholdsDetail', { kpiThresholds: [kpi('Bad', 10, 20, 30), kpi('Fine', 30, 20, 10)] }), { s } = st;
    const menu = (i) => s.press(s.all((n) => n.type === 'button' && s.textOf(n) === '⋯')[i]);
    menu(0); s.press(s.button('Duplicate'));
    const e = await st.press('Save changes');
    assert.equal(e?.message, 'KPI "Bad (copy)": Good > Ok > Poor required.', 'thrown, so the leave guard keeps the edits');
    assert.ok(s.text().includes(e.message), 'REGRESSION: refused without a word');
    assert.deepEqual(st.sent, []);
    s.type(st.numbers()[0], '');
    assert.ok(s.text().includes('Poor must be a number'));
    s.press(s.button('Cancel'));
    assert.ok(!s.text().includes('Bad (copy)'), 'REGRESSION: the refusal of a KPI the Cancel dropped stayed');
    assert.ok(!s.text().includes('Poor must be a number'), 'REGRESSION: a cancelled row stayed marked, Save held shut');
    menu(0); s.press(s.button('Duplicate'));
    await st.press('Save changes');
    menu(2); s.press(s.button('Remove'));
    assert.ok(!s.text().includes('Bad (copy)'), 'REGRESSION: the refusal of a KPI removed stayed');
    // + New KPI asks the same rule: its Ok over its Good adds no row.
    const rows = st.numbers().length;
    s.press(s.button('+ New KPI'));
    s.type(s.one((n) => n.type === 'input' && /^e\.g\. Emails/.test(n.props.placeholder || '')), 'Calls');
    s.type(st.numbers()[1], '90');   // Poor, Ok, Good: the form's three come first
    s.press(s.button('Add'));
    assert.ok(s.text().includes('Good > Ok > Poor required'), 'REGRESSION: a new KPI in the wrong order added unasked');
    assert.equal(st.numbers().length, rows + 3, 'the form still open, no row added');
    s.type(st.numbers()[1], '60');
    assert.ok(!s.text().includes('Good > Ok > Poor required'), 'REGRESSION: the form\'s refusal stayed over a figure put right');
    s.type(st.numbers()[1], '90'); s.press(s.button('Add'));
    assert.ok(s.text().includes('Good > Ok > Poor required'));
    const box = s.one((n) => n.props?.id === 'reverse-chk');
    box.props.onChange({ target: { checked: true } }); s.settle();
    assert.ok(!s.text().includes('Good > Ok > Poor required'), 'REGRESSION: … or once "Lower is better" was ticked');
    box.props.onChange({ target: { checked: false } }); s.settle();
    s.type(st.numbers()[1], '60');
    s.press(s.button('Add'));
    assert.equal(st.numbers().length, rows + 3, 'added, the form gone');
    menu(1); s.press(s.button('Edit unit & format'));
    s.one((n) => n.type === 'input' && n.props.type === 'checkbox').props.onChange({ target: { checked: true } }); s.settle();
    assert.ok(s.text().includes('Good < Ok < Poor required (lower is better)'), s.text());
});

test('SN14 the benchmarks mounted: a bad order says which figure to change and sends nothing; a source listed already is said; stored values of another shape draw', async () => {
    const st = open('LeadConversionDetail', { leadConvBenchmarks: [bench('Inbound', 20, 10, 10), bench('_default', 20, 10, 10)] }), { s } = st;
    s.type(st.numbers()[1], '5');
    const e = await st.press('Save benchmarks');
    assert.equal(e?.message, 'Inbound: Average is below Poor — raise Average, or lower Poor.', 'thrown, so the leave guard keeps the edits');
    assert.ok(s.text().includes(e.message), 'REGRESSION: refused without a word');
    assert.deepEqual(st.sent, [], 'REGRESSION: sent');
    s.type(st.numbers()[2], '5');
    assert.ok(!s.text().includes('Average is below Poor'), 'REGRESSION: the refusal stayed over a figure put right');
    const add = () => s.one((n) => n.type === 'input' && /^Add a source/.test(n.props.placeholder || ''));
    s.type(add(), ' inbound ');
    s.press(s.button('+ Add source'));
    assert.ok(s.text().includes('inbound is already listed.'), 'REGRESSION: an Add of a listed source did nothing, unsaid');
    s.type(add(), 'Conference');
    assert.ok(!s.text().includes('is already listed.'));
    s.press(s.button('+ Add source'));
    assert.equal(await st.press('Save benchmarks'), null);
    assert.deepEqual(st.sent.map((b) => b.leadConvBenchmarks.map((r) => [r.source, r.avg, r.poor])), [[['Inbound', 5, 5], ['_default', 10, 10], ['Conference', 10, 10]]]);

    // What the page says of a row goes with the row: removed, reset or added.
    const again = open('LeadConversionDetail', { leadConvBenchmarks: [bench('Inbound', 20, 10, 10), bench('_default', 20, 10, 10)] }), a = again.s;
    const box = () => a.one((n) => n.type === 'input' && /^Add a source/.test(n.props.placeholder || ''));
    const listed = () => a.text().includes('is already listed.');
    a.type(again.numbers()[1], '5'); await again.press('Save benchmarks');
    a.type(box(), 'Inbound'); a.press(a.button('+ Add source'));
    assert.deepEqual([listed(), a.text().includes('Average is below Poor')], [true, true]);
    a.press(a.button('×'));
    assert.deepEqual([listed(), a.text().includes('Average is below Poor')], [false, false], 'REGRESSION: words about a source removed stayed');
    a.press(a.button('+ Add source'));
    assert.equal(again.numbers().length, 6, 'added');
    a.type(again.numbers()[1], '5'); await again.press('Save benchmarks');
    a.type(box(), 'Inbound'); a.press(a.button('+ Add source'));
    a.press(a.button('Reset to defaults'));
    assert.deepEqual([listed(), a.text().includes('Average is below Poor')], [false, false], 'REGRESSION: words about the rows a Reset replaced stayed');

    const held = open('LeadConversionDetail', { leadConvBenchmarks: [bench('Bad', 150, 10, 10), bench('Inbound', 20, 10, 10)] });
    held.s.type(held.numbers()[3], '30');
    assert.equal(await held.press('Save benchmarks'), null, 'REGRESSION: a stored source held its page shut');
    assert.deepEqual(held.sent[0].leadConvBenchmarks.map((r) => r.good), [150, 30]);

    const spaced = open('LeadConversionDetail', { leadConvBenchmarks: [bench(' inbound ', 20, 10, 10)] });
    spaced.s.type(spaced.s.one((n) => n.type === 'input' && /^Add a source/.test(n.props.placeholder || '')), 'Inbound');
    spaced.s.press(spaced.s.button('+ Add source'));
    assert.ok(spaced.s.text().includes('Inbound is already listed.'), 'a stored source with spaces round it is the same one');

    for (const [value, sources] of [[{}, 9], [[], 0], [[{ source: null }, null, bench('Inbound', 20, 10, 10)], 1]]) {
        const odd = open('LeadConversionDetail', { leadConvBenchmarks: value });
        assert.equal(odd.numbers().length, sources * 3, `${JSON.stringify(value)}: the page opens, to be repaired`);
        // Nothing changed is nothing to save (state §0.411): the first edit is, and sends the rows as repaired.
        assert.equal(odd.s.button('Save benchmarks').props.disabled, true);
        odd.s.type(odd.s.one((n) => n.type === 'input' && /^Add a source/.test(n.props.placeholder || '')), 'Conference');
        odd.s.press(odd.s.button('+ Add source'));
        assert.equal(await odd.press('Save benchmarks'), null);
        assert.equal(odd.sent[0].leadConvBenchmarks.length, sources + 1);
    }
});

test('SN18 a pain point named anew that a deal would read as two is refused in words; one the stored library holds is never asked', async () => {
    const said = (n) => `"${n}" cannot be a pain point: a deal lists its pain points with a comma and a space between them, so it would read as two. Use a dash or "and".`;
    const lib = (...items) => [{ cat: 'Cost', items }];
    await refused({ painPoints: lib('Price', 'Slow, late') }, {}, said('Slow, late'), 'a name with a comma and a space stored');
    await refused({ painPoints: ['Slow, late'] }, null, said('Slow, late'), 'a flat list, an org with no row, was not asked');
    await refused({ painPoints: lib('Old, held', 'New, one') }, { painPoints: lib('Old, held') }, said('New, one'), 'a held name excused a new one');
    await lands({ painPoints: lib('Old, held', 'No,space', 'Price') }, { painPoints: ['Old, held'] }, 'held, whatever shape it was stored in');
    await lands({ painPoints: [{ cat: 'Pay, time', items: ['Price'] }] }, {}, 'a category\'s name is on no deal');
    const other = await put({ industries: [] }, { painPoints: lib('Old, held') });
    assert.equal(other.status, 200, 'a save that names no pain points asks nothing');
});

test('SN16 words that a save may have landed stay while the draft is typed on or cancelled — only the screen\'s own refusal goes with it', async () => {
    for (const [name, stored, save, field] of [['SalesManagerTab', { spiffs: [sp('p', 'flat', 5)] }, 'Save SPIFFs', -1], ['KPIThresholdsDetail', { kpiThresholds: [kpi('Win', 30, 20, 10)] }, 'Save changes', -1], ['LeadConversionDetail', { leadConvBenchmarks: [bench('Web', 30, 20, 10)] }, 'Save benchmarks', 0]]) {
        const st = open(name, stored), { s } = st;
        await s.turns(6);
        const said = () => /may have been/.test(s.text());
        const box = () => (name === 'SalesManagerTab' ? st.numbers().filter((n) => n.props.placeholder === '0') : st.numbers()).at(field);
        // A refusal of the card's own first: what it cleared is no licence to clear the next words.
        if (name === 'SalesManagerTab') { s.type(box(), '-1'); await st.press(save); assert.ok(s.text().includes('Not saved — SPIFF')); }
        s.type(box(), '40');
        st.down = true;
        await st.press(save);
        assert.ok(said(), `${name}: ${s.text().slice(0, 400)}`);
        s.type(box(), '41'); await s.turns(2);
        assert.ok(said(), `REGRESSION: ${name}: typing cleared that the save may have landed`);
        s.press(s.button('Cancel')); await s.turns(2);
        assert.ok(said(), `REGRESSION: ${name}: Cancel cleared it`);
    }
});

test('SN17 the quota board and the approval tiers: their own refusal goes once the figures or the tiers it names change', async () => {
    const rep = { id: 'usr_r', name: 'Rae Rep', userType: 'User', role: 'User', active: true, orgId: 'org_a' };
    const q = open('SalesManagerTab', { users: [...STAFF, rep] });
    await q.s.turns(6);
    const said = () => q.s.text().includes('Not saved');
    q.s.type(q.numbers()[0], '100'); q.s.type(q.numbers()[1], '7');
    await q.press(q.s.textOf(q.s.one((n) => n.type === 'button' && /Save quota/i.test(q.s.textOf(n)))));
    assert.ok(said(), q.s.text().slice(0, 600));
    q.s.press(q.s.button('Cancel')); await q.s.turns(2);
    assert.equal(said(), false, 'REGRESSION: a quota refusal stayed after its draft was cancelled');

    const tiers = Array.from({ length: 13 }, (_, i) => ({ ...ROLE_TIERS[1], id: `t${i}`, label: `Band ${i}`, maxDiscount: (i + 1) / 20 }));
    const a = open('ApprovalTiersDetail', { approvalRouting: 'role', approvalTiers: tiers }), { s } = a;
    await s.turns(4);
    const click = (label) => s.press(s.all((n) => n.type === 'button' && label.test(s.textOf(n))).at(-1));
    click(/\+ Add tier/);
    assert.ok(await a.press('Save changes'), 'thrown, for the leave guard');
    assert.ok(s.text().includes('Keep at most 12 approval tiers — remove 2.'), s.text().slice(0, 600));
    s.press(s.all((n) => n.type === 'button' && /⋯/.test(s.textOf(n)))[0]); click(/^(Delete|Remove)/); await s.turns(2);
    assert.ok(!s.text().includes('Keep at most 12'), 'REGRESSION: the count of a tier since deleted stayed');
    assert.equal(a.sent.length, 0);
});

test('SN15 Reports → Leads draws over stored benchmarks of another shape, and colours a source by its own row', async () => {
    const lead = (id, status) => ({ id, orgId: 'org_a', ownerId: 'usr_me', source: 'Inbound', status, score: 50, estimatedARR: '100', createdAt: new Date().toISOString() });
    const leads = [lead('l1', 'Converted'), lead('l2', 'New')];
    // The Conv cell's colour: 50% against Good.
    const colour = (leadConvBenchmarks) => { const { s } = open('ReportsTab', { leadConvBenchmarks }, { leads }); return s.all((n) => n.type === 'div' && s.textOf(n) === '50%' && n.props.style?.color).map((n) => n.props.style.color)[0]; };
    const good = colour(null), poor = colour([bench('inbound', 90, 80, 70)]);
    assert.ok(good && poor && good !== poor, 'its own row is read, case aside');
    assert.equal(good, T.ok, 'no list saved: 50% is over the app\'s own 20');
    assert.equal(colour([bench('_default', 90, 80, 70)]), poor, 'REGRESSION: the saved "All other sources" row unread');
    for (const value of [{}, [{ source: null }], [null], 'abc']) assert.equal(colour(value), good, `REGRESSION: ${JSON.stringify(value)} stopped Reports from drawing`);
});
