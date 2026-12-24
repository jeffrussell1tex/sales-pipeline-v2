// tests/dispatch-panel-controls.test.mjs — what the Dispatch settings panels offer, ask and send (state §0.446).
//
// The six panels mounted and pressed: a delete asks first; a vehicle two technicians have names both; rows under a Refresh
// that failed are said to be an earlier read's; a plan's edit sends what was changed; a control that cannot work yet is off,
// with why; and no button that does nothing, no figure nothing counts, no setting nothing reads.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement as h } from 'react';
import { parse } from '@babel/parser';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { SETTINGS_ITEMS } from '../src/Tabs/settings/catalogue.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const PANELS = ['Vehicles', 'ServicePlans', 'Crews', 'Skills', 'PropertyTypes', 'JobTemplates'];
let built = null;
const app = () => (built ??= bundleOf(PANELS.map((p) => `export { Dispatch${p}Detail as ${p} } from './src/Tabs/settings/dispatch/Dispatch${p}Detail.jsx';`).join('\n') + `
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useState } from 'react';`));
const ANN = { id: 'tech_1', firstName: 'Ann', lastName: 'Ray', status: 'active' }, BO = { id: 'tech_2', firstName: 'Bo', lastName: 'Lee', status: 'active' };
const answer = (status, body) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body), clone() { return this; } });
const REFUSED = () => answer(500, { error: 'No' });
const OUT = () => new Promise(() => {});
const UNREAD = 'The technicians are still being read.';
const EARLIER = 'What is below is from the last time it was read.';

/** `lists`: what each read answers, a function for itself; `st.reply(method, body)`: what a write is answered. */
const open = async (name, { stored = {}, lists = {} } = {}) => {
    page();
    globalThis.Node ??= class Node {};
    globalThis.window.__getClerkToken = async () => 't';
    const B = app(), noop = () => {};
    B.setRequestOrg('org_a');
    const st = { sent: [], asked: [], reply: () => answer(200, { success: true, revs: {} }), lists: { vehicles: [], equipment: [], technicians: [ANN, BO], customers: [], plans: [], ...lists } };
    globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
        if (method !== 'GET') { st.sent.push([method, String(url).split('/').at(-1), ...(body ? [JSON.parse(body)] : [])]); return st.reply(); }
        const key = String(url).includes('service-plans') ? 'plans' : String(url).match(/dispatch-(\w+)/)?.[1];
        return typeof st.lists[key] === 'function' ? st.lists[key]() : answer(200, { [key]: st.lists[key] });
    };
    const App = () => {
        const [settings, setSettings] = B.useState({ revs: {}, ...stored });
        const ctx = { settings, setSettings, activeOrgId: 'org_a', settingsOrgId: 'org_a', userRole: 'Admin', isMobile: false, escapeBlocked: () => false, setSettingsDirty: noop, showConfirm: (words, run) => st.asked.push([words, run]) };
        return h(B.AppProvider, { value: ctx }, h(B[name], { settings, setSettings, onBack: noop, setSettingsDirty: noop, settingsSaveRef: { current: null } }));
    };
    const s = st.s = mount(() => h(App), { nodeOf: () => ({ offsetWidth: 140, offsetHeight: 80, focus() {}, contains: () => false, getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }), querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} }) });
    /** The control under a heading of a form. */
    st.at = (heading) => s.all((n) => ['select', 'input'].includes(n.type), [s.one((n) => n.type === 'div' && n.children[0]?.type === 'div' && s.textOf(n.children[0]) === heading, heading)])[0];
    st.press = async (words, i = 0) => { const b = s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n) === words)[i]; assert.ok(b, `${words} is offered: ${s.text()}`); s.press(b); await s.turns(8); };
    st.blur = async (n) => { n.props.onBlur({ target: { value: String(n.props.value) } }); s.settle(); };
    st.titled = (title) => s.all((n) => n.type === 'button' && n.props.title === title);
    await s.turns(8);
    return st;
};

test('DP1 each delete asks first, naming the record, and sends nothing until it is answered; a refusal is said in the server\'s words', async () => {
    for (const [panel, lists, name, words, url] of [
        ['Vehicles', { vehicles: [{ id: 'veh_1', name: 'Van 1', type: 'van', status: 'available' }] }, 'Van 1', 'Delete the vehicle "Van 1"? This cannot be undone.', 'dispatch-vehicles?id=veh_1'],
        ['Vehicles', { equipment: [{ id: 'eq_1', name: 'Tester #1', category: 'Tester', status: 'available' }] }, 'Tester #1', 'Delete the equipment item "Tester #1"? This cannot be undone.', 'dispatch-equipment?id=eq_1'],
        ['ServicePlans', { plans: [{ id: 'plan_1', name: 'Gold', cadence: 'annual' }] }, 'Gold', 'Delete the plan "Gold"? This cannot be undone.', 'dispatch-service-plans?id=plan_1'],
    ]) {
        const st = await open(panel, { lists }), { s } = st;
        await st.press(name);
        // The name being typed is not the record's.
        s.type(s.all((n) => n.type === 'input' && n.props.value === name)[0], 'Other');
        await st.press('Delete');
        assert.deepEqual([st.asked.map(([w]) => w), st.sent], [[words], []], `REGRESSION: ${name} deleted at one press`);
        st.reply = () => answer(409, { error: 'Two jobs name it. Nothing was deleted.', code: 'inUse' });
        st.asked[0][1](); await s.turns(8);
        assert.deepEqual(st.sent, [['DELETE', url]]);
        assert.ok(s.text().includes('Two jobs name it. Nothing was deleted.') && s.button('Delete'), s.text());
    }
});

test('DP2 a vehicle two technicians have names both in the list and under its picker; picking someone else says whom it moves to', async () => {
    const van = { id: 'veh_1', name: 'Van 1', type: 'van', status: 'available', assignedTechId: null };
    const lists = { vehicles: [van], technicians: [{ ...ANN, assignedVehicleId: 'veh_1' }, { ...BO, assignedVehicleId: 'veh_1' }] };
    const st = await open('Vehicles', { lists }), { s } = st;
    assert.ok(s.text().includes('Ann Ray, Bo Lee'), `REGRESSION: a vehicle the technicians hold, drawn as no one's: ${s.text()}`);
    await st.press('Van 1');
    const said = 'Also has it: Bo Lee. Picking anyone else here moves the vehicle to them alone; Unassigned takes it off everyone.';
    assert.deepEqual([st.at('Assigned technician').props.value, s.text().includes(said)], ['tech_1', true]);
    // Opened so, untouched: nothing of the pair is sent.
    s.type(s.all((n) => n.type === 'textarea')[0], 'Serviced');
    await st.press('Save vehicle');
    assert.deepEqual(st.sent, [['PUT', 'dispatch-vehicles?id=veh_1', { id: 'veh_1', notes: 'Serviced' }]], 'REGRESSION: a pair nobody touched is sent');
    // The note is the vehicle's as last read: with the one the form opened on no longer among them, nobody has it "also".
    const back = await open('Vehicles', { lists: { vehicles: [{ ...van, assignedTechId: 'tech_1' }], technicians: [{ ...ANN, assignedVehicleId: 'veh_1' }, BO] } });
    const toBo = () => { back.lists.vehicles = [{ ...van, assignedTechId: 'tech_2' }]; back.lists.technicians = [ANN, { ...BO, assignedVehicleId: 'veh_1' }]; };
    await back.press('Van 1');
    back.s.type(back.at('Assigned technician'), 'tech_2');
    back.reply = () => { toBo(); return answer(502, null); };   // it landed
    await back.press('Save vehicle'); await back.press('Refresh');
    assert.deepEqual([back.at('Assigned technician').props.value, /has it/.test(back.s.text())], ['tech_2', false], 'REGRESSION: "Also has it" of the only one who does');
    const elsewhere = await open('Vehicles', { lists: { vehicles: [{ ...van, assignedTechId: 'tech_1' }], technicians: [{ ...ANN, assignedVehicleId: 'veh_1' }, BO] } });
    await elsewhere.press('Van 1');
    Object.assign(elsewhere.lists, { vehicles: [{ ...van, assignedTechId: 'tech_2' }], technicians: [ANN, { ...BO, assignedVehicleId: 'veh_1' }] });
    await elsewhere.press('Refresh');
    assert.deepEqual([elsewhere.at('Assigned technician').props.value, /has it/.test(elsewhere.s.text())], ['tech_1', false], 'REGRESSION: "also", beside one who has it no more');
    // Opened while the technicians were unread, and read since: "Unassigned" with "Also has it" under it.
    const late = await open('Vehicles', { lists: { vehicles: [van], technicians: REFUSED } });
    await late.press('Van 1');
    late.lists.technicians = [{ ...ANN, assignedVehicleId: 'veh_1' }, BO];
    await late.press('Refresh');
    assert.deepEqual([late.at('Assigned technician').props.value, /has it/.test(late.s.text())], ['', false], 'REGRESSION: the note against its own picker');
    // Three.
    const three = await open('Vehicles', { lists: { ...lists, technicians: [...lists.technicians, { id: 'tech_3', firstName: 'Cy', lastName: 'Orr', assignedVehicleId: 'veh_1' }] } });
    await three.press('Van 1');
    assert.ok(three.s.text().includes('Also have it: Bo Lee, Cy Orr. Picking'));
    // One: nothing more to say. Taken off, the empty choice is what is sent.
    const one = await open('Vehicles', { lists: { ...lists, technicians: [{ ...ANN, assignedVehicleId: 'veh_1' }, BO] } });
    await one.press('Van 1');
    assert.ok(!one.s.text().includes('has it'));
    one.s.type(one.at('Assigned technician'), '');
    await one.press('Save vehicle');
    assert.deepEqual(one.sent[0][2], { id: 'veh_1', assignedTechId: null });
});

test('DP3 while the technicians are not read, the vehicle\'s picker and a crew\'s Add member are off and say why', async () => {
    const van = { id: 'veh_1', name: 'Van 1', type: 'van', status: 'available', assignedTechId: 'tech_9' }, crew = { id: 'crew_1', name: 'North', members: ['tech_1'], lead: null };
    for (const [technicians, why] of [[OUT, UNREAD], [REFUSED, /^The technicians (could not|couldn't) be read/]]) {
        const st = await open('Vehicles', { lists: { vehicles: technicians === OUT ? OUT : [van], technicians } });
        const crews = await open('Crews', { stored: { dispatchCrews: [crew] }, lists: { technicians } });
        const add = crews.s.button('+ Add member'), picker = technicians === OUT ? null : (await st.press('Van 1'), st.at('Assigned technician'));
        for (const c of [add, picker].filter(Boolean)) {
            assert.equal(c.props.disabled, true, 'REGRESSION: offered over a list that was not read');
            if (why === UNREAD) assert.equal(c.props.title, why); else assert.match(c.props.title, why);
        }
    }
    // The three reads of Vehicles answer together: a new vehicle's form opened before they do.
    const early = await open('Vehicles', { lists: { technicians: OUT } });
    await early.press('+ Add vehicle');
    assert.deepEqual([early.at('Assigned technician').props.disabled, early.at('Assigned technician').props.title], [true, UNREAD]);
    // Read: on, and nothing said.
    const read = await open('Crews', { stored: { dispatchCrews: [crew] } });
    assert.deepEqual([!!read.s.button('+ Add member').props.disabled, read.s.button('+ Add member').props.title], [false, undefined]);
    await read.press('+ Add member');
    assert.ok(read.s.text().includes('Bo Lee'));
});

test('DP4 a Refresh that failed over rows says they are an earlier read\'s; over none, no "yet" is claimed', async () => {
    const vehicles = [{ id: 'veh_1', name: 'Van 1', type: 'van', status: 'available' }], plans = [{ id: 'plan_1', name: 'Gold', cadence: 'annual' }];
    for (const [panel, held, fails, row] of [['Vehicles', { vehicles }, ['vehicles', 'equipment'], 'Van 1'], ['ServicePlans', { plans }, ['plans'], 'Gold']]) {
        const st = await open(panel, { lists: held });
        assert.ok(!st.s.text().includes(EARLIER));
        for (const k of fails) st.lists[k] = REFUSED;
        await st.press('Refresh');
        assert.ok(st.s.text().includes(row) && st.s.text().includes(EARLIER), `REGRESSION: ${panel}: old rows under a failed read, unsaid: ${st.s.text()}`);
        assert.ok(!/No (vehicles|equipment|service plans) yet/.test(st.s.text()), `REGRESSION: ${panel}: "none yet" of a list that was not read: ${st.s.text()}`);
        const none = await open(panel, { lists: Object.fromEntries(fails.map((k) => [k, REFUSED])) });
        assert.ok(!none.s.text().includes(EARLIER) && !/No (vehicles|equipment|service plans) yet/.test(none.s.text()), none.s.text());
        // Read, and none.
        assert.match((await open(panel)).s.text(), panel === 'Vehicles' ? /No vehicles yet\..*No equipment yet\./ : /No service plans yet\./);
    }
    // Units alone are rows too.
    const units = await open('Vehicles', { lists: { equipment: [{ id: 'eq_1', name: 'Tester #1', category: 'Tester', status: 'available' }] } });
    units.lists.vehicles = REFUSED;
    await units.press('Refresh');
    assert.ok(units.s.text().includes(EARLIER));
});

const PLAN = { id: 'plan_1', name: 'Gold', cadence: 'annual', intervalDays: 365, visitsPerYear: 1, billingPeriod: 'annual', price: '1200.00', includedHours: '2.50', discountPercent: '10.00', responseHours: 4, leadDays: 14, renewalLeadDays: null, anchorMode: 'fixed', active: true, coveredJobTypes: [], visitTemplateId: null, description: null };
const plan = async (more = {}) => { const st = await open('ServicePlans', { lists: { plans: [{ ...PLAN, ...more }] } }); await st.press('Gold'); return st; };
const body = (st, i = 0) => st.sent[i][2];

test('DP5 a plan\'s edit sends only what was changed in it: a figure passed through is no change, and a cadence goes with its days', async () => {
    const st = await plan(), { s } = st;
    for (const f of ['Price', 'Included hours / year', 'Discount on uncovered work (%)', 'Response SLA (hours)', 'Surface for scheduling', 'Renewal reminder']) await st.blur(st.at(f));
    s.type(s.all((n) => n.type === 'textarea')[0], 'Two visits');
    await st.press('Save plan');
    assert.deepEqual(st.sent, [['PUT', 'dispatch-service-plans?id=plan_1', { id: 'plan_1', description: 'Two visits' }]], 'REGRESSION: the whole form sent, over what another member changed since');
    const monthly = await plan();
    monthly.s.type(monthly.at('Visit cadence'), 'monthly');
    await monthly.press('Save plan');
    assert.deepEqual(body(monthly), { id: 'plan_1', cadence: 'monthly', intervalDays: 365 }, 'the server reads a named cadence\'s days off it');
    const custom = await plan();
    custom.s.type(custom.at('Visit cadence'), 'custom');
    custom.s.type(custom.at('Interval (days) *'), '45');
    await custom.blur(custom.at('Interval (days) *'));
    await custom.press('Save plan');
    assert.deepEqual(body(custom), { id: 'plan_1', cadence: 'custom', intervalDays: 45 });
    // The days alone, of a plan on Custom already.
    const days = await plan({ cadence: 'custom', intervalDays: 45 });
    days.s.type(days.at('Interval (days) *'), '60');
    await days.blur(days.at('Interval (days) *'));
    await days.press('Save plan');
    assert.deepEqual(body(days), { id: 'plan_1', cadence: 'custom', intervalDays: 60 });
});

test('DP6 a plan\'s field sent on an answer that proved nothing goes again though typed back; a refused one does not, nor after a landed save or a form opened anew', async () => {
    const st = await plan(), { s } = st, price = async (v) => { s.type(st.at('Price'), v); await st.blur(st.at('Price')); };
    await price('1500');
    st.reply = () => answer(502, null);
    await st.press('Save plan');
    await price('1200');
    st.reply = () => answer(400, { error: 'No.' });
    await st.press('Save plan');
    assert.deepEqual([body(st), body(st, 1)], [{ id: 'plan_1', price: 1500 }, { id: 'plan_1', price: 1200 }], 'REGRESSION: the price that may have landed is left standing');
    st.reply = () => answer(200, { plan: PLAN });
    await st.press('Save plan');
    assert.deepEqual(body(st, 2), { id: 'plan_1', price: 1200 }, 'the refusal between proves nothing of the first');
    await st.press('Gold');
    await st.press('Save plan');
    assert.deepEqual(body(st, 3), { id: 'plan_1' }, 'landed: nothing to send again');
    const no = await plan();
    no.s.type(no.at('Price'), '1500'); no.reply = () => answer(400, { error: 'No.' });
    await no.press('Save plan');
    no.s.type(no.at('Price'), '1200');
    await no.press('Save plan');
    assert.deepEqual(body(no, 1), { id: 'plan_1' }, 'refused: nothing stands, nothing to put back');
    const anew = await plan();
    anew.s.type(anew.at('Price'), '1500'); anew.reply = () => answer(502, null);
    await anew.press('Save plan'); await anew.press('Cancel'); await anew.press('Gold'); await anew.press('Save plan');
    assert.deepEqual(body(anew, 1), { id: 'plan_1' }, 'opened from the list again');
});

test('DP7 a crew\'s lead taken off its members leads it no more; a duplicate starts with no lead; a new crew stores no counts', async () => {
    const crew = { id: 'crew_1', name: 'North', area: 'N', color: '#3a5a7a', defaultVehicle: null, members: ['tech_1', 'tech_2'], lead: 'tech_1', activeJobs: 3, hoursWeek: 12 };
    const saved = async (st) => { await st.press('Save changes'); return body(st).dispatchCrews; };
    const lead = await open('Crews', { stored: { dispatchCrews: [crew] } });
    lead.s.press(lead.titled('Remove from crew')[0]);
    assert.deepEqual(await saved(lead), [{ ...crew, members: ['tech_2'], lead: null }], 'REGRESSION: led by someone who is not in it');
    const other = await open('Crews', { stored: { dispatchCrews: [crew] } });
    other.s.press(other.titled('Remove from crew')[1]);
    assert.deepEqual(await saved(other), [{ ...crew, members: ['tech_1'] }], 'another member taken off: the lead stands');
    const copy = await open('Crews', { stored: { dispatchCrews: [crew] } });
    await copy.press('Duplicate');
    const [, made] = await saved(copy);
    assert.deepEqual([made.name, made.members, made.lead], ['North (copy)', [], null], 'REGRESSION: a copy of nobody, led by the first one\'s lead');
    const fresh = await open('Crews');
    await fresh.press('+ New crew');
    fresh.s.type(fresh.s.all((n) => n.props.placeholder === 'Crew name')[0], 'South');
    await fresh.press('Add');
    const [south] = await saved(fresh);
    assert.deepEqual([south.name, 'activeJobs' in south, 'hoursWeek' in south], ['South', false, false]);
});

test('DP8 a property type\'s Remove says why it is off: the last one, or a type the customers use that the list never had', async () => {
    const at = (types, customers = []) => open('PropertyTypes', { stored: { dispatchPropertyTypes: types }, lists: { customers } });
    const removes = (st) => st.s.all((n) => n.type === 'button' && st.s.textOf(n) === '×').map((n) => [n.props.title, !!n.props.disabled]);
    const FARM = { id: 'farm', label: 'Farm', icon: 'building' }, SHOP = { id: 'shop', label: 'Shop', icon: 'building' };
    const last = 'Keep at least one property type';
    assert.deepEqual(removes(await at([FARM])), [[last, true]], 'REGRESSION: the last type said to be in use');
    assert.deepEqual(removes(await at([FARM], [{ id: 'c1', customerType: 'farm' }])), [[last, true]], 'the last, whoever uses it');
    assert.deepEqual(removes(await at([FARM, SHOP], [{ id: 'c1', customerType: 'farm' }])), [['In use by customers — reassign them first', true], ['Remove', false]]);
    // Used by customers and not in the list: put back in this draft, it can be taken off again.
    const st = await at([FARM, SHOP], [{ id: 'c1', customerType: 'kiosk' }]);
    await st.press('Add it back');
    assert.deepEqual(removes(st), [['Remove', false], ['Remove', false], ['Take it off the list again — the customers that use it keep it', false]]);
    st.s.type(st.s.all((n) => n.props.placeholder === 'e.g. Retail')[0], 'Yard');
    await st.press('+ Add type');
    assert.deepEqual(removes(st)[3], ['Remove', false], 'a draft type nobody uses');
    await st.press('Save changes');
    assert.deepEqual(body(st).dispatchPropertyTypes.map((t) => t.id), ['farm', 'shop', 'kiosk', 'yard'], 'the save sends the draft as it stands');
});

/** Each table of a panel, by its header's words: the header and every row on the same tracks, as many as the cells it holds. */
const tables = (s) => {
    const grid = (n) => typeof n !== 'string' && n.props.style?.display === 'grid', out = [];
    for (const box of s.all((n) => n.children.filter(grid).length > 1)) {
        const rows = box.children.filter(grid), tracks = rows[0].props.style.gridTemplateColumns, head = s.textOf(rows[0]);
        for (const r of rows) assert.deepEqual([r.props.style.gridTemplateColumns, r.children.length], [tracks, tracks.split(/\s+/).length], `REGRESSION: ${head}: a row out of line with its header`);
        out.push([head, rows.length - 1]);
    }
    return out;
};
const TPL = { id: 't1', name: 'Install', ctypes: [], propertyTypes: [], crew: 1, hrs: 2, skills: [], minLicense: '', vehicleType: '', equipCategories: [], equipUnmatched: [], priority: 'normal' };

test('DP9 job templates: Save is off while the equipment could not be read, with why; its words say what a won deal does, and no template stores an auto-create', async () => {
    const save = (st) => st.s.button('Save changes').props;
    const failed = await open('JobTemplates', { stored: { dispatchJobTemplates: [TPL] }, lists: { equipment: REFUSED } });
    failed.s.type(failed.s.all((n) => n.type === 'input' && n.props.value === 'Install')[0], 'Install 2');
    assert.equal(save(failed).disabled, true, 'REGRESSION: a Save offered that only refuses');
    assert.match(save(failed).title, /equipment/);
    const st = await open('JobTemplates', { stored: { dispatchJobTemplates: [TPL, { ...TPL, id: 't2', autojob: false }] } }), { s } = st;
    assert.deepEqual([save(st).disabled, save(st).title], [true, undefined], 'nothing changed: off, nothing to say');
    assert.ok(s.text().includes('Applies to everything — but 2 templates do, so neither is used'), `REGRESSION: a tie said to be broken: ${s.text()}`);
    assert.deepEqual(tables(s), [['Template Crew Hours Required skills Min license Priority', 2]]);
    await st.press('+ New template');
    assert.deepEqual([save(st).disabled, save(st).title], [false, undefined]);
    assert.ok(s.text().includes('but 3 templates do, so none of them is used'), s.text());
    assert.ok(s.text().includes('When a deal is won, Dispatch shows it as a job to be made, filled in from the template that matches its customer. Someone still creates and schedules it.')
        && s.text().includes('Matched by account type and property type. The most specific match is used; when two match equally, none is.') && s.text().includes('Preview · what a won deal is filled in with'), s.text());
    assert.ok(!/auto-?create/i.test(s.text()), `REGRESSION: a switch nothing reads: ${s.text()}`);
    await st.press('Save changes');
    const sent = body(st).dispatchJobTemplates;
    assert.deepEqual([sent.length, 'autojob' in sent[2], sent[1].autojob], [3, false, false], 'a stored one is left as it is');
    assert.equal(SETTINGS_ITEMS.find((c) => c.id === 'dsp-templates').desc, "The defaults a won deal's job is filled in with — crew size, duration, required skills and licence level.");
});

// Two templates tie when one customer is matched by both, as closely, and by none closer. Asked of Dispatch's own matcher, over
// every customer these filters can tell apart: an account may have several types, a customer has one property type.
test('DP12 "Applies-when is unambiguous" is ticked only for a template no other can tie with, as Dispatch matches them; else it says neither is used', async () => {
    const TAB = readFileSync(`${ROOT}src/Tabs/DispatchTab.jsx`, 'utf8').replace(/\r\n/g, '\n');
    const { matchTemplateForOpp: match } = bundleOf(`${TAB.replaceAll("from '../", "from './src/").replaceAll("from './settings", "from './src/Tabs/settings")}\nexport { matchTemplateForOpp };`);
    const customers = [[], ['Prospect'], ['Partner'], ['Prospect', 'Partner']].flatMap((types) => [null, 'home', 'shop'].map((p) => (list) => match({}, { customerTypes: types }, list, { customerType: p })));
    const tied = (a, others) => customers.some((of) => of([a]) && others.some((b) => of([b]) && !of([a, b])) && !others.some((x) => of([a, x]) === x));
    const t = (ctypes = [], propertyTypes = [], more = {}) => ({ ctypes, propertyTypes, ...more }), P = 'Prospect', Q = 'Partner';
    let ticks = 0;
    for (const [what, a, ...others] of [
        ['alone', t([], ['home'])], ['a duplicate', t([], ['home']), t([], ['home'])], ['another property type', t([], ['home']), t([], ['shop'])],
        ['a list that overlaps', t([], ['home', 'shop']), t([], ['shop'])], ['spaces and capitals', t([], ['home']), t([], [' Home '])],
        ['an account may have both types', t([P]), t([Q])], ['one filters types, the other property', t([P]), t([], ['home'])],
        ['the same, with one closer for each they share', t([P]), t([], ['home']), t([P], ['home'])],
        ['the same, with one closer for some they share', t([P]), t([], ['home', 'shop']), t([P], ['home'])],
        ['both types, with one closer that asks for a property type too', t([P]), t([Q]), t([P], ['home', 'shop'])],
        ['less close', t([P], ['home']), t([P]), t([], ['home']), t()], ['both filters shared', t([P], ['home']), t([P], ['home', 'shop'])],
        ['both filters, no property type shared', t([P], ['home']), t([P], ['shop'])], ['both filters, the types of one account', t([P], ['home']), t([Q], ['home'])],
        ['the catch-all beside others', t(), t([P]), t([], ['home'])], ['two catch-alls', t(), t()], ['a blank filter is none', t(['']), t()],
    ]) {
        const list = [a, ...others].map((x, i) => ({ ...TPL, id: `t${i}`, name: `T${i}`, ...x })), { s } = await open('JobTemplates', { stored: { dispatchJobTemplates: list } });
        const [, mark, said] = s.text().match(/([✓⚠]) *Applies-when is unambiguous (.*?) *[✓⚠] *Required vehicle/) || [], tie = tied(list[0], list.slice(1));
        assert.equal(mark, tie ? '⚠' : '✓', `REGRESSION: ${what}: ${mark} ${said}`);
        assert.equal(/(neither|none of them) is used/.test(said), tie, `${what}: ${said}`);
        ticks += !tie;
    }
    assert.equal(ticks, 6, 'both answers asked');
    const said = async (...list) => (await open('JobTemplates', { stored: { dispatchJobTemplates: list.map((x, i) => ({ ...TPL, id: `t${i}`, name: ['Install', 'Repair', 'Survey'][i], ...x })) } })).s.text();
    for (const [words, ...list] of [
        ['any account type · 1 property type — but “Repair” fits some of the same customers just as closely, so neither is used for them', t([], ['home']), t([], ['home'])],
        ['1 account type · any property type — but “Repair” fits some of the same customers just as closely (an account can have both types), so neither is used for them', t([P]), t([Q])],
        ['any account type · 1 property type — but 2 others fit some of the same customers just as closely, so none of them is used for them', t([], ['home']), t([], ['home']), t([P])],
        ['— but another template fits some', t([], ['home']), t([], ['home'], { name: ' ' })],
    ]) { const drawn = await said(...list); assert.ok(drawn.includes(words), `${words}\n${drawn}`); }
});

test('DP10 no figure or column that nothing fills: a crew\'s hours and jobs, a licence\'s counts, a skill\'s certificate', async () => {
    const crews = await open('Crews', { stored: { dispatchCrews: [{ id: 'crew_1', name: 'North', members: ['tech_1'], lead: null, activeJobs: 3, hoursWeek: 12 }] } });
    assert.ok(crews.s.text().includes('Ann Ray') && !/0\/40|\bjobs ·|Hours/.test(crews.s.text()), `REGRESSION: ${crews.s.text()}`);
    assert.deepEqual(tables(crews.s), [['Tech Role License Top skills', 1]]);
    const stored = { dispatchSkills: [{ id: 'sk_1', name: 'Gas', cert: 'Gas Safe' }], dispatchCerts: [{ id: 'ce_1', name: 'Forklift', gatesSkill: 'Gas' }], dispatchLicenses: ['Junior', 'Senior'] };
    const st = await open('Skills', { stored }), { s } = st;
    assert.ok(s.text().includes('Forklift') && !/Requires cert|Gates skill|Jobs requiring|Techs\b|informational|Gas Safe/.test(s.text()), `REGRESSION: ${s.text()}`);
    assert.deepEqual(tables(s).at(-1), ['Rank Name', 2]);
    s.type(s.all((n) => n.type === 'input' && n.props.value === 'Senior')[0], 'Master');
    await st.press('Save changes');
    const sent = body(st);
    assert.deepEqual([sent.dispatchSkills[0].cert, sent.dispatchCerts[0].gatesSkill], ['Gas Safe', 'Gas'], 'what is stored goes back as it was');
});

// Every <button> of a panel's source that does nothing, by its line: no onClick, or one that only shuts the menu it is in, in braces or not.
const idle = (src) => {
    const out = [], walk = (n) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) return n.forEach(walk);
        if (n.type === 'JSXOpeningElement' && n.name.name === 'button') {
            const on = n.attributes.find((a) => a.type === 'JSXSpreadAttribute' || a.name.name === 'onClick');
            if (!on || /^onClick=\{\(\)\s*=>\s*(?:\{\s*)?set\w*Menu\(null\);?\s*\}?\}$/.test(src.slice(on.start, on.end))) out.push(n.loc.start.line);
        }
        for (const k of Object.keys(n)) if (!['loc', 'leadingComments', 'trailingComments', 'innerComments'].includes(k)) walk(n[k]);
    };
    walk(parse(src, { sourceType: 'module', plugins: ['jsx'] }).program);
    return out;
};
test('DP11 no button of these panels does nothing when pressed', () => {
    for (const p of PANELS) assert.deepEqual(idle(readFileSync(`${ROOT}src/Tabs/settings/dispatch/Dispatch${p}Detail.jsx`, 'utf8')), [], `REGRESSION: ${p}: a button with nothing behind it`);
    assert.equal(idle('const A = () => <><button style={{}}>Import preset</button><button onClick={()=>setLicMenu(null)}>Rename</button><button onClick={()=>{ setLicMenu(null); }}>Rename</button><button onClick={go}>Go</button><button onClick={()=>{setLicMenu(null);go();}}>Go</button></>;').length, 3, 'the scan finds each, and no other');
});
