// tests/dispatch-words.test.mjs
//
// State §0.443, guide §18b153 — Dispatch's fixed words, and what Settings → Dispatch draws for a value its options lack.
// The server took any word that fitted a column, so 'retired', '1099' or 'biannual' was stored and the form read it as its
// first choice: a plan on a cadence off the list showed Annual, and its Save wiped the days between its visits. Now a word a
// write names anew is one of its list (src/utils/dispatchWords.js), what the row holds is never asked again, and the form
// draws it as itself. The real handlers run over the gates' fake database (tests/gates/engine.mjs); the panels are mounted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { wordsRefused, VEHICLE_WORDS, JOB_WORDS, PLAN_WORDS } from '../src/utils/dispatchWords.js';

const G = globalThis.__gates;
const FN = Object.fromEntries(await Promise.all(['technicians', 'vehicles', 'equipment', 'jobs', 'service-plans'].map(async (f) => [f, await load(`dispatch-${f}`)])));

// One request to a real handler: the org's settings and the row it holds, by the table's SQL name.
const call = async (fn, method, body, { row = null, extra = {}, others = {} } = {}) => {
    G.auth = { userId: 'user_me', orgId: 'org_a', userRole: 'Admin', managedReps: [], orgRole: null, error: null };
    G.ops = []; G.clerk = {}; G.execute = null; G.sql = true;
    const table = `dispatch_${fn.replace('-', '_')}`;
    G.rows = (op) => {
        if (op.table === 'settings') return [{ orgId: 'org_a', extra: { dispatchEnabled: true, ...extra } }];
        if (op.kind === 'insert') return [op.given];
        if (op.kind === 'update') return [{ ...row, ...op.given }];
        if (op.table === table) return row ? [row] : G.ops.filter((o) => o.kind === 'insert' && o.table === table).map((o) => o.given);   // a job made is read back (state §0.445)
        return others[op.table] || [];
    };
    const res = await FN[fn]({ httpMethod: method, headers: {}, queryStringParameters: { id: 'x1' }, path: `/.netlify/functions/dispatch-${fn}`, body: JSON.stringify(body) }, {});
    const written = G.ops.filter((o) => ['insert', 'update'].includes(o.kind) && o.table === table).map((o) => o.given);
    return { status: res.statusCode, body: JSON.parse(res.body), written };
};
const refused = (r, error, field, why) => { assert.deepEqual([r.status, r.body.error, r.body.field, r.written], [400, error, field, []], why); };
const landed = (r, why) => { assert.ok([200, 201].includes(r.status), `${why || ''} ${r.status} ${JSON.stringify(r.body)}`); assert.equal(r.written.length, 1, why); return r.written[0]; };

// Each table: a create that lands, the row it holds, and its words with one off the list.
const CASES = [
    { fn: 'technicians', make: { id: 'x1', firstName: 'Ana', lastName: 'Field' }, words: [
        ['employmentType', 'subcontractor', '1099', '"1099" is not an employment type. Use one of: employee, subcontractor.', 'employee'],
        ['status', 'on_leave', 'retired', '"retired" is not a technician status. Use one of: active, inactive, on_leave.', 'active']] },
    { fn: 'vehicles', make: { id: 'x1', name: 'Van 3' }, words: [
        ['type', 'truck', 'pickup', '"pickup" is not a vehicle type. Use one of: van, truck, car, trailer, other.', 'van'],
        ['status', 'maintenance', 'retired', '"retired" is not a vehicle status. Use one of: available, in_use, maintenance, out_of_service.', 'available']] },
    { fn: 'equipment', make: { id: 'x1', name: 'Tester #1', category: 'Tester' }, words: [
        ['status', 'maintenance', 'retired', '"retired" is not an equipment status. Use one of: available, checked_out, maintenance, out_of_service.', 'available']] },
    { fn: 'jobs', make: { id: 'x1', customerId: 'c1', title: 'Tune-up' }, others: { dispatch_customers: [{ id: 'c1' }] }, words: [
        ['priority', 'high', 'critical', '"critical" is not a job priority. Use one of: low, normal, high, emergency.', 'normal'],
        ['timeSlot', 'morning', 'lunch', '"lunch" is not a time window. Use one of: anytime, morning, afternoon, evening, exact.', 'anytime']] },
    { fn: 'service-plans', make: { id: 'x1', name: 'Gold' }, words: [
        ['cadence', 'quarterly', 'biannual', '"biannual" is not a visit cadence. Use one of: monthly, quarterly, semiannual, annual, custom.', 'annual'],
        ['billingPeriod', 'monthly', 'weekly', '"weekly" is not a billing period. Use one of: monthly, quarterly, annual, per_visit.', 'annual'],
        ['anchorMode', 'rolling', 'floating', '"floating" is not a way to count an interval. Use one of: fixed, rolling.', 'fixed']] },
];

test('DW1 a create names only words of the lists, in words and with nothing written; a blank takes the default it took', async () => {
    for (const { fn, make, others, words } of CASES) {
        for (const [key, listed, off, error, dflt] of words) {
            const on = `${fn} ${key}`;
            refused(await call(fn, 'POST', { ...make, [key]: off }, { others }), error, key, on);
            assert.equal(landed(await call(fn, 'POST', { ...make, [key]: listed }, { others }), on)[key], listed);
            for (const none of [undefined, null]) assert.equal(landed(await call(fn, 'POST', { ...make, [key]: none }, { others }), on)[key], dflt, `${on} ${none}`);
            landed(await call(fn, 'POST', { ...make, [key]: '' }, { others }), `${on}: a blank is no word`);
        }
    }
});

test('DW2 an edit is asked only of what it names anew: the word the row holds goes back with any save', async () => {
    for (const { fn, make, others, words } of CASES) {
        for (const [key, listed, off, error] of words) {
            const on = `${fn} ${key}`, row = { orgId: 'org_a', status: fn === 'jobs' ? 'unscheduled' : 'available', ...make, [key]: listed }, held = { ...row, [key]: off };
            refused(await call(fn, 'PUT', { [key]: off }, { row, others }), error, key, on);
            refused(await call(fn, 'PUT', { [key]: off }, { row: { ...held, [key]: `${off}2` }, others }), error, key, `${on}: another word off the list is no hold of this one`);
            landed(await call(fn, 'PUT', { [key]: off, notes: 'x', description: 'x' }, { row: held, others }), `${on} held`);
            assert.equal(landed(await call(fn, 'PUT', { [key]: listed }, { row: held, others }), on)[key], listed, 'and onto the list');
        }
    }
    // An edit that names neither reads nothing of them; a row that is not there is a 404.
    assert.equal((await call('vehicles', 'PUT', { type: 'van' })).status, 404);
    assert.equal((await call('equipment', 'PUT', { status: 'available' })).status, 404);
});

test('DW3 the words are said, never what is no word; a list is never matched through a value of another shape', () => {
    assert.equal(wordsRefused(VEHICLE_WORDS, { type: 'x'.repeat(51) }, null).error, 'What was sent is not a vehicle type. Use one of: van, truck, car, trailer, other.');
    for (const odd of [7, true, ['van'], { a: 1 }]) assert.deepEqual(Object.keys(wordsRefused(VEHICLE_WORDS, { type: odd }, null)), ['error', 'field'], JSON.stringify(odd));
    assert.equal(wordsRefused(JOB_WORDS, {}, null), null);
    assert.equal(wordsRefused(PLAN_WORDS, null, null), null);
});

test("DW4 the old settings list's vehicles land with the type they have there; no other create names one off the list", async () => {
    const extra = { dispatchVehicles: [{ id: 'v1', name: 'Lift', type: 'bucket truck' }] };
    const lift = { id: 'imp_v1', name: 'Lift', type: 'bucket truck' };
    assert.equal(landed(await call('vehicles', 'POST', lift, { extra })).type, 'bucket truck');
    for (const [body, more] of [[{ ...lift, id: 'imp_v2' }, { extra }], [{ ...lift, type: 'crane' }, { extra }], [{ ...lift, id: 'x1' }, { extra }], [lift, {}], [lift, { extra: { dispatchVehicles: 'x' } }]]) {
        assert.deepEqual([(await call('vehicles', 'POST', body, more)).body.field], ['type'], JSON.stringify(body));
    }
});

test("DW5 a plan's days and visits follow a cadence or an interval named anew, and nothing else: an off-list cadence keeps its own", async () => {
    const ROW = { id: 'x1', orgId: 'org_a', name: 'Gold', cadence: 'biannual', intervalDays: 180, visitsPerYear: 2 };
    const edit = async (body, row = ROW) => { const w = landed(await call('service-plans', 'PUT', body, { row })); return [w.cadence, w.intervalDays, w.visitsPerYear]; };
    // The form sends the whole plan with every save.
    assert.deepEqual(await edit({ ...ROW, name: 'Gold +' }), [undefined, undefined, undefined], 'REGRESSION: the days between visits wiped, so no visit fell due');
    assert.deepEqual(await edit({ intervalDays: 90 }), [undefined, undefined, undefined], 'an interval belongs to Custom');
    assert.deepEqual(await edit({ ...ROW, cadence: 'quarterly' }), ['quarterly', 91, 4]);
    assert.deepEqual(await edit({ ...ROW, cadence: 'custom', intervalDays: '120' }), ['custom', 120, 3]);
    const custom = { ...ROW, cadence: 'custom', intervalDays: 120, visitsPerYear: 3 };
    assert.deepEqual(await edit({ ...custom, intervalDays: '120' }, custom), [undefined, undefined, undefined], 'sent back as held');
    assert.deepEqual(await edit({ cadence: 'custom', intervalDays: 60 }, custom), ['custom', 60, 6]);
    assert.deepEqual(await edit({ intervalDays: 60 }, custom), ['custom', 60, 6]);
    assert.deepEqual(await edit({ ...ROW, cadence: 'monthly', intervalDays: 7 }, custom), ['monthly', 30, 12], "a named cadence's days are its own");
    // A create derives as it did.
    const made = landed(await call('service-plans', 'POST', { id: 'x1', name: 'Gold', cadence: 'semiannual', intervalDays: 7 }));
    assert.deepEqual([made.cadence, made.intervalDays, made.visitsPerYear], ['semiannual', 182, 2]);
});

// ── The panels, mounted ──────────────────────────────────────────────────────────────────────────────────────────

const PANELS = ['Vehicles', 'ServicePlans', 'JobTemplates', 'Crews', 'PropertyTypes', 'Skills', 'JobTypes'];
let built = null;
const app = () => (built ??= bundleOf(PANELS.map((p) => `export { Dispatch${p}Detail as ${p} } from './src/Tabs/settings/dispatch/Dispatch${p}Detail.jsx';`).join('\n') + `
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useState } from 'react';`));
const TECHS = [{ id: 'tech_1', firstName: 'Ana', lastName: 'Field', status: 'active' }, { id: 'tech_2', firstName: 'Ian', lastName: 'Gone', status: 'inactive' }, { id: 'tech_3', firstName: '', lastName: null, status: 'active' }];
/** `lists`: what each read answers — a function answers for itself (a refusal, or a promise still out). */
const open = async (name, { stored = {}, lists = {} } = {}) => {
    page();
    globalThis.Node ??= class Node {};
    globalThis.window.__getClerkToken = async () => 't';
    const B = app(), noop = () => {};
    B.setRequestOrg('org_a');
    const st = { sent: [], saveRef: { current: null } };
    const answer = (status, body) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body), clone() { return this; } });
    const all = { vehicles: [], equipment: [], technicians: TECHS, customers: [], plans: [], ...lists };
    globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
        if (method !== 'GET') { st.sent.push(JSON.parse(body)); return answer(200, { success: true, revs: {} }); }
        const key = String(url).includes('service-plans') ? 'plans' : String(url).match(/dispatch-(\w+)/)?.[1];
        return typeof all[key] === 'function' ? all[key](answer) : answer(200, { [key]: all[key] });
    };
    const App = () => {
        const [settings, setSettings] = B.useState({ revs: {}, ...stored });
        const ctx = { settings, setSettings, activeOrgId: 'org_a', settingsOrgId: 'org_a', userRole: 'Admin', isMobile: false, escapeBlocked: () => false, setSettingsDirty: noop, showConfirm: noop };
        return h(B.AppProvider, { value: ctx }, h(B[name], { settings, setSettings, onBack: noop, setSettingsDirty: noop, settingsSaveRef: st.saveRef }));
    };
    const s = st.s = mount(() => h(App), { nodeOf: () => ({ offsetWidth: 140, offsetHeight: 80, focus() {}, contains: () => false, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} }) });
    /** The select drawn under a heading, as [what it shows, whether that is held, how many it offers]. */
    st.sel = (heading) => s.all((n) => n.type === 'select', [s.one((n) => n.type === 'div' && n.children[0]?.type === 'div' && s.textOf(n.children[0]) === heading, heading)])[0];
    st.shown = (sel) => { const opts = s.all((n) => n.type === 'option', [sel]), at = opts.filter((o) => String(o.props.value) === String(sel.props.value)); assert.equal(at.length, 1, `one option for ${sel.props.value}`); return [s.textOf(at[0]), !!at[0].props.disabled]; };
    st.save = async (words) => { const out = s.button(words).props.onClick({ preventDefault() {}, stopPropagation() {} }); await settled(Promise.resolve(out).then(() => null, (x) => x)); await s.turns(8); };
    st.press = async (words) => { s.press(s.all((n) => n.type === 'span' && n.props.onClick && s.textOf(n) === words)[0]); await s.turns(2); };
    await s.turns(8);
    return st;
};
const REFUSED = (answer) => answer(500, { error: 'No' });
const OUT = () => new Promise(() => {});
// No option of a panel is read by its words: each carries its value.
const valued = (s) => { for (const o of s.all((n) => n.type === 'option')) assert.notEqual(o.props.value, undefined, `an option with no value: ${s.textOf(o)}`); };

const VAN = { id: 'veh_1', name: 'Van 3', type: 'bucket_truck', status: 'retired', assignedTechId: 'tech_9', notes: null };
const UNIT = { id: 'eq_1', name: 'Tester #1', category: 'Tester', status: 'lost', checkedOutToId: 'tech_9' };

test("DW6 a vehicle's type, status and technician off their lists are drawn as themselves, and an untouched Save names none", async () => {
    const st = await open('Vehicles', { lists: { vehicles: [VAN], equipment: [UNIT] } }), { s } = st;
    assert.ok(!s.text().includes('tech_9') && s.text().split('A technician (not in your technicians)').length === 3, `the two tables name a holder they cannot find: ${s.text()}`);
    await st.press('Van 3');
    assert.deepEqual(st.shown(st.sel('Type')), ['Bucket Truck (not a vehicle type)', true]);
    assert.deepEqual(st.shown(st.sel('Status')), ['Retired (not a vehicle status)', true]);
    assert.deepEqual(st.shown(st.sel('Assigned technician')), ['A technician (not in your technicians)', true]);
    assert.ok(s.all((n) => n.type === 'option' && s.textOf(n) === 'Unnamed technician').length === 1, 'a technician with no name is said, not their id');
    valued(s);
    s.type(s.all((n) => n.type === 'textarea')[0], 'Serviced');
    await st.save('Save vehicle');
    assert.deepEqual(st.sent, [{ id: 'veh_1', notes: 'Serviced' }]);
});

test('DW7 an imported "Van" is a van; a listed word is its own option and a picked one is sent', async () => {
    const st = await open('Vehicles', { lists: { vehicles: [{ ...VAN, type: 'Van', status: 'in_use', assignedTechId: 'tech_1' }] } }), { s } = st;
    await st.press('Van 3');
    assert.deepEqual([st.shown(st.sel('Type')), st.shown(st.sel('Status')), st.shown(st.sel('Assigned technician'))], [['Van', false], ['In Use', false], ['Ana Field', false]]);
    assert.equal(s.all((n) => n.type === 'option' && n.props.disabled).length, 0);
    s.type(st.sel('Type'), 'trailer');
    await st.save('Save vehicle');
    assert.deepEqual(st.sent, [{ id: 'veh_1', type: 'trailer' }]);
});

test("DW8 a unit's status off the list is drawn as itself; who holds it is said, and over an unread list only as not checked", async () => {
    const st = await open('Vehicles', { lists: { equipment: [UNIT] } });
    await st.press('Tester #1');
    assert.deepEqual(st.shown(st.sel('Status')), ['Lost (not an equipment status)', true]);
    assert.ok(st.s.text().includes('Checked out to: A technician (not in your technicians)'), st.s.text());
    st.s.type(st.s.all((n) => n.type === 'textarea')[0], 'x');
    await st.save('Save item');
    assert.deepEqual(st.sent, [{ id: 'eq_1', notes: 'x' }]);
    const unread = await open('Vehicles', { lists: { vehicles: [VAN], equipment: [UNIT], technicians: REFUSED } });
    assert.ok(!unread.s.text().includes('not in your technicians') && unread.s.text().split('Saved technician — not checked').length === 3, unread.s.text());
    await unread.press('Van 3');
    assert.deepEqual(unread.shown(unread.sel('Assigned technician')), ['Saved technician — not checked', true]);
});

const PLAN = { id: 'plan_1', name: 'Gold', cadence: 'biannual', intervalDays: 180, visitsPerYear: 2, billingPeriod: 'weekly', price: '99', anchorMode: 'fixed', active: true, leadDays: 14, renewalLeadDays: 60, visitTemplateId: 'tmpl_9', coveredJobTypes: ['jt_9'] };

test("DW9 a plan's cadence, billing, template and job types off their lists are drawn as themselves; its days and visits are its own", async () => {
    const st = await open('ServicePlans', { stored: { dispatchJobTemplates: [{ id: 'tmpl_1', ctype: 'Partner' }] }, lists: { plans: [PLAN, { ...PLAN, id: 'plan_2', name: 'Silver', visitTemplateId: 'tmpl_1' }] } }), { s } = st;
    assert.ok(s.text().includes('A template (not in your job templates)') && s.text().includes('Partner'), 'the table: a template gone, and one with no name');
    await st.press('Gold');
    assert.deepEqual(st.shown(st.sel('Visit cadence')), ['Biannual (not a visit cadence)', true]);
    assert.ok(s.text().includes('180 days between visits') && !s.text().includes('365 days'), 'REGRESSION: read as Annual');
    assert.equal(s.textOf(s.one((n) => n.type === 'div' && n.children[0]?.type === 'div' && s.textOf(n.children[0]) === 'Visits per year', 'visits').children[1]), '2');
    assert.deepEqual(st.shown(st.sel('Billed')), ['Weekly (not a billing period)', true]);
    assert.deepEqual(st.shown(st.sel('Visit job template')), ['A template (not in your job templates)', true]);
    assert.ok(s.text().includes('A job type (not in your job types)') && !/tmpl_9|jt_9|Deleted/.test(s.text()), s.text());
    valued(s);
    await st.save('Save plan');
    const { cadence, intervalDays, visitsPerYear, billingPeriod, visitTemplateId, coveredJobTypes } = st.sent[0];
    assert.deepEqual({ cadence, intervalDays, visitsPerYear, billingPeriod, visitTemplateId, coveredJobTypes }, { cadence: 'biannual', intervalDays: 180, visitsPerYear: 2, billingPeriod: 'weekly', visitTemplateId: 'tmpl_9', coveredJobTypes: ['jt_9'] });
    await st.press('Gold');
    s.type(st.sel('Visit cadence'), 'custom');
    assert.ok(s.text().includes('Set the interval below'));
});

const TPL = { id: 't1', name: 'Install', ctypes: [], propertyTypes: ['farm_yard'], crew: 1, hrs: 2, skills: ['sk_1', 'sk_9'], minLicense: '', vehicleType: 'Crane', equipCategories: [], equipUnmatched: [], priority: 'critical' };

test("DW10 a job template's priority off the list is itself, a lost skill is said wherever its skills are, and an untouched value goes back", async () => {
    const st = await open('JobTemplates', { stored: { dispatchJobTemplates: [TPL], dispatchSkills: [{ id: 'sk_1', name: 'Gas', color: '#000' }] }, lists: { vehicles: [{ id: 'v', type: 'van' }] } }), { s } = st;
    assert.deepEqual(st.shown(st.sel('Default priority')), ['Critical (not a job priority)', true]);
    assert.deepEqual(st.shown(st.sel('Required vehicle')), ['Crane (not in your fleet)', true]);
    const skills = s.all((n) => n.type === 'span' && s.textOf(n).startsWith('A skill (not in your skills)')).length;
    assert.equal(skills, 3, 'the table, the form and the preview');
    assert.ok(!s.text().includes('sk_9'), 'REGRESSION: a skill by its bare id');
    assert.ok(s.text().includes('New Customer · Farm Yard (not in your property types)'), s.text());
    valued(s);
    s.type(s.all((n) => n.type === 'input' && n.props.value === 'Install')[0], 'Install 2');
    await st.save('Save changes');
    assert.deepEqual(st.sent.map((b) => b.dispatchJobTemplates), [[{ ...TPL, name: 'Install 2' }]]);
});

test('DW11 the required vehicle: nothing is claimed of a fleet still being read, or one that could not be', async () => {
    const at = (vehicles) => open('JobTemplates', { stored: { dispatchJobTemplates: [TPL] }, lists: { vehicles } });
    const out = await at(OUT);
    assert.deepEqual(out.shown(out.sel('Required vehicle')), ['Crane', true]);
    assert.ok(out.s.text().includes('The vehicle list is still being read.') && !out.s.text().includes('0 in fleet'), 'REGRESSION: "0 in fleet" while the read is out');
    const failed = await at(REFUSED);
    assert.deepEqual(failed.shown(failed.sel('Required vehicle')), ['Crane — not checked', true]);
    assert.ok(failed.s.text().includes("The vehicle list couldn't be read."));
    assert.ok((await at([])).s.text().includes('Crane — 0 in fleet'), 'read, and none');
});

const CREW = { id: 'crew_1', name: 'North', area: 'N', color: '#3a5a7a', defaultVehicle: 'veh_9', members: ['tech_1', 'tech_2', 'tech_9'], lead: 'tech_2' };

test('DW12 a crew draws every member it holds — inactive, or no technician now — and each can be taken off', async () => {
    const st = await open('Crews', { stored: { dispatchCrews: [CREW] } }), { s } = st;
    assert.deepEqual(st.shown(st.sel('Default vehicle')), ['A vehicle (not in your vehicles)', true]);
    assert.ok(s.text().includes('Ian Gone (inactive) ★') && s.text().includes('A technician (not in your technicians)') && !/tech_9|veh_9/.test(s.text()), s.text());
    assert.equal(s.all((n) => n.type === 'button' && n.props.title === 'Remove from crew').length, 3);
    assert.deepEqual(s.all((n) => n.type === 'div' && n.props.title && /technicians|inactive|Ana/.test(n.props.title)).map((n) => [n.props.title, s.textOf(n)]),
        [['Ana Field', 'AF'], ['Ian Gone (inactive)', 'IG'], ['A technician (not in your technicians)', '?']], "the crew's list");
    // Who leads: an inactive one can be taken off it, none is put on it.
    assert.deepEqual(s.all((n) => n.type === 'button' && ['Tech', 'Crew lead'].includes(s.textOf(n))).map((n) => [s.textOf(n), !!n.props.disabled, n.props.style.cursor]),
        [['Tech', false, 'pointer'], ['Crew lead', false, 'pointer'], ['Tech', true, 'default']]);
    s.press(s.button('+ Add member'));
    assert.ok(s.text().includes('Unnamed technician'), 'a technician with no name is offered by no id');
    s.press(s.all((n) => n.type === 'button' && n.props.title === 'Remove from crew')[2]);
    await st.save('Save changes');
    assert.deepEqual(st.sent.map((b) => b.dispatchCrews), [[{ ...CREW, members: ['tech_1', 'tech_2'] }]]);
});

test('DW12b a crew member\'s skill the org\'s list lacks is said, on the crew and in the picker', async () => {
    const tech = (id, firstName, skills) => ({ id, firstName, lastName: 'Lee', status: 'active', skills });
    const { s } = await open('Crews', { stored: { dispatchCrews: [{ ...CREW, members: ['t_a'] }], dispatchSkills: [{ id: 'sk_1', name: 'Gas', color: '#111' }] },
        lists: { technicians: [tech('t_a', 'Ana', ['sk_1', 'sk_9']), tech('t_b', 'Bo', ['hvac_install'])] } });
    assert.ok(s.text().includes('A skill (not in your skills)') && s.text().includes('Gas') && !s.text().includes('hvac_install'), s.text());
    s.press(s.button('+ Add member'));
    assert.ok(s.text().includes('hvac_install (not in your skills)') && !s.text().includes('sk_9'), s.text());
});

test('DW13 a crew of nobody but such members is not empty, and nothing is said of technicians or vehicles not read', async () => {
    const EMPTY = 'No members yet.', at = (technicians, more = {}) => open('Crews', { stored: { dispatchCrews: [{ ...CREW, members: ['tech_2'], ...more }] }, lists: { technicians, vehicles: technicians } });
    assert.ok(!(await at(TECHS)).s.text().includes(EMPTY), 'REGRESSION: an inactive member drawn as nobody');
    const none = (await at(TECHS, { members: [] })).s;
    assert.ok(none.text().includes(EMPTY));
    none.press(none.button('+ Add member'));
    assert.ok(none.text().includes('Ana Field') && !none.text().includes('Ian Gone'), 'an inactive technician is never offered anew');
    const out = await at(OUT);
    out.s.press(out.s.button('+ Add member'));
    assert.ok(out.s.text().includes('The technicians are still being read.') && !/No members yet|not in your|All dispatch-enabled/.test(out.s.text()), out.s.text());
    assert.deepEqual(out.shown(out.sel('Default vehicle')), ['Saved vehicle', true]);
    const failed = await at(REFUSED);
    assert.ok(!/No members yet|not in your/.test(failed.s.text()));
    assert.deepEqual(failed.shown(failed.sel('Default vehicle')), ['Saved vehicle — not checked', true]);
});

test('DW14 a property type keeps an icon Dispatch cannot draw, drawn as itself; one with none is a building', async () => {
    const LIST = [{ id: 'farm', label: 'Farm', icon: 'barn' }, { id: 'shop', label: 'Shop' }];
    const st = await open('PropertyTypes', { stored: { dispatchPropertyTypes: LIST } }), { s } = st;
    const icons = s.all((n) => n.type === 'select');
    assert.deepEqual(icons.map(st.shown), [['barn (not an icon Dispatch draws)', true], ['Building', false]]);
    assert.equal(s.all((n) => n.type === 'svg' && n.props.width === 16).length, 1, 'nothing drawn for the one Dispatch draws nothing for');
    s.type(s.all((n) => n.type === 'input' && n.props.value === 'Shop')[0], 'Store');
    await st.save('Save changes');
    assert.deepEqual(st.sent.map((b) => b.dispatchPropertyTypes), [[LIST[0], { id: 'shop', label: 'Store', icon: 'building' }]], 'REGRESSION: the untouched icon rewritten');
});

test("DW15 a new skill's categories each carry their value", async () => {
    const { s } = await open('Skills', { stored: { dispatchSkills: [] } });
    s.press(s.all((n) => n.type === 'button' && /\+.*skill/i.test(s.textOf(n)))[0]);
    assert.ok(s.all((n) => n.type === 'option').length > 1);
    valued(s);
});

test("DW16 a job type's category the list lacks is drawn as itself: a word as it stands, an id Settings made by a plain noun", async () => {
    const st = await open('JobTypes', { stored: { dispatchTrades: [{ id: 'cat_1', name: 'HVAC' }], dispatchJobTypes: [{ id: 'jt_1', name: 'Fix', categoryId: 'hvac' }, { id: 'jt_2', name: 'Tune', categoryId: 'cat_9' }, { id: 'jt_3', name: 'Look', categoryId: 'cat_1' }, { id: 'jt_4', name: 'Any' }] } });
    const rows = st.s.all((n) => n.type === 'select').filter((n) => st.s.all((o) => o.type === 'option', [n]).some((o) => st.s.textOf(o) === 'All categories'));
    assert.deepEqual(rows.slice(0, 4).map(st.shown), [['hvac (not in your job categories)', true], ['A job category (not in your job categories)', true], ['HVAC', false], ['All categories', false]]);
    valued(st.s);
});
