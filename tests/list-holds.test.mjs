// tests/list-holds.test.mjs — a Settings list's entry is not dropped while a record holds it (state §0.410; the batch plan's
// step 63; guide §18b224). A skill, a certification, a job category or type, a job template, a property or time-off type, a
// persona, a product type: removing one left its records on an id no list had. THE GUARD: the rules run
// (src/utils/listHolds.js); the settings endpoint run with the database faked (tests/gates/engine.mjs), each holder's read
// held to the org; the settings panels mounted, pressed and refused. Real rows, another org's on the same seeded id, and two
// saves at once run in tests/integration/list-holds.itest.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { HELD_LISTS, dropWords, idsHeldIn, listsDropped, listsJudgedBy } from '../src/utils/listHolds.js';
import { SETTINGS_LISTS, NOT_A_LIST, ENTRY_NEEDS_ID } from '../src/utils/linkIds.js';
import { DEFAULT_SETTINGS } from '../src/utils/settingsDefaults.js';
import { DEFAULT_PROPERTY_TYPES } from '../src/utils/propertyTypes.js';
import { BUILTIN_PRODUCT_TYPES } from '../src/utils/invoices.js';

const G = globalThis.__gates;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');
const ME = { id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Me', email: 'me@itest.invalid', role: 'Admin', active: true, profile: {} };
// A PUT over the settings `stored`; `rows`: each table's rows, as a read of the org would answer them.
const put = async (body, stored = {}, rows = {}) => {
    invalidateRoster();
    Object.assign(G, { ops: [], sql: true, execute: null, auth: { userId: 'user_me', orgId: 'org_a', userRole: 'Admin', managedReps: [], error: null }, rows: (op) => {
        if (op.table === 'users') return [ME];
        if (op.table !== 'settings') { const r = rows[op.table] || []; if (r instanceof Error) throw r; return r; }
        if (op.kind === 'insert') return [{ id: 'org_a' }];
        return [{ id: 'org_a', orgId: 'org_a', extra: stored, stages: [], updatedAt: new Date(0) }];
    } });
    const r = await (await load('settings'))({ httpMethod: 'PUT', headers: {}, queryStringParameters: {}, body: JSON.stringify(body) }, {});
    const inserts = G.ops.filter((o) => o.kind === 'insert' && o.table === 'settings');
    return { status: r.statusCode, body: JSON.parse(r.body), wrote: inserts.map((o) => o.given.extra)[0] ?? null, write: inserts[0]?.sql(),
        reads: G.ops.filter((o) => o.kind === 'select' && !['settings', 'users', ''].includes(o.table)).map((o) => ({ table: o.table, ...o.sql() })) };
};
const lands = async (body, stored, rows, why) => { const r = await put(body, stored, rows); assert.equal(r.status, 200, `${why}: ${JSON.stringify(r.body)}`); return r; };
const refused = async (body, stored, rows, error, field, why) => { const r = await put(body, stored, rows); assert.deepEqual([r.status, r.body, r.wrote], [409, { error, code: 'inUse', field }, null], `REGRESSION: ${why}`); return r; };
const MOVE = (noun) => ` Move them to another ${noun} first, or press Cancel to keep it.`;
const e = (id, name) => ({ id, name });

// ── The drops ────────────────────────────────────────────────────────────────────────────────────────────────────────

test('LH1 a skill, a certification, a category, a job type and a template held: refused naming the holders, nothing written; unheld, or renamed, it saves', async () => {
    const skills = { dispatchSkills: [e('sk_1', 'Brazing'), e('sk_2', 'Gas'), e('sk_3', 'Free')], dispatchJobTemplates: [{ id: 't1', name: 'Tune', skills: ['sk_1', 'sk_1'] }, { id: 't2' }] };
    const rows = { dispatch_technicians: [{ skills: ['sk_1', 'sk_2'], certifications: [] }, { skills: '["sk_1"]' }, { skills: null }], dispatch_jobs: [{ needSkills: ['sk_2'] }] };
    await refused({ dispatchSkills: [] }, skills, rows,
        `"Brazing" is held by 2 technicians and 1 job template; "Gas" is held by 1 technician and 1 open job.${MOVE('skill')}`, 'dispatchSkills', 'a held skill was removed');
    await lands({ dispatchSkills: skills.dispatchSkills.slice(0, 2) }, skills, rows, 'the free one');
    await lands({ dispatchSkills: skills.dispatchSkills.map((s) => ({ ...s, name: 'New ' + s.name })) }, skills, rows, 'renamed: held by id');
    // The templates as the save leaves them, sent with it.
    await lands({ dispatchSkills: [e('sk_2', 'Gas')], dispatchJobTemplates: [{ id: 't1', name: 'Tune', skills: [] }] }, skills, { dispatch_technicians: [] }, 'the template let go in the same save');
    await lands({ dispatchSkills: [], dispatchJobTemplates: null }, { dispatchSkills: [e('sk_1', 'Brazing')], dispatchJobTemplates: skills.dispatchJobTemplates }, {}, 'templates sent as none are none, never the stored ones');
    // A certification: an older entry that is an object counts by its id; one with none holds nothing.
    const certs = { dispatchCerts: [e('c_1', 'EPA 608')] };
    await refused({ dispatchCerts: [] }, certs, { dispatch_technicians: [{ certifications: [{ id: 'c_1' }, { name: 'EPA 608' }] }] }, `"EPA 608" is held by 1 technician.${MOVE('certification')}`, 'dispatchCerts', 'a held certification was removed');
    await lands({ dispatchCerts: [] }, certs, { dispatch_technicians: [{ certifications: [{ name: 'EPA 608', issuedBy: 'EPA' }] }] }, 'an entry with no id');
    await refused({ dispatchCerts: [] }, { dispatchCerts: [e('c_1', 'EPA'), e('c_2', 'EPA')] }, { dispatch_technicians: [{ certifications: ['c_1', 'c_2'] }] }, `"EPA" is held by 1 technician.${MOVE('certification')}`, 'dispatchCerts', 'one technician on two of a name is one');
    // Two lists dropped from in one save, as the page sends both: each is asked, not the first alone.
    await refused({ dispatchSkills: [], dispatchCerts: [] }, { dispatchSkills: [e('sk_1', 'Gas')], ...certs }, { dispatch_technicians: [{ skills: [], certifications: ['c_1'] }], dispatch_jobs: [] }, `"EPA 608" is held by 1 technician.${MOVE('certification')}`, 'dispatchCerts', 'a held certification went with a free skill');
    // The Skills page sends its three lists in one save: a licence level nothing holds goes, a held skill does not.
    await refused({ dispatchSkills: [], dispatchCerts: [], dispatchLicenses: ['Journeyman'] }, { dispatchSkills: [e('sk_1', 'Gas')], dispatchCerts: [], dispatchLicenses: ['Journeyman', 'Master'] }, { dispatch_technicians: [{ skills: ['sk_1'], level: null }], dispatch_jobs: [] }, `"Gas" is held by 1 technician.${MOVE('skill')}`, 'dispatchSkills', 'a held skill went with a free licence level');
    // A category sent alone: the stored types count.
    const cats = { dispatchTrades: [e('cat_hvac', 'HVAC'), e('cat_pl', 'Plumbing')], dispatchJobTypes: [{ ...e('jt_1', 'Tune'), categoryId: 'cat_hvac' }, { ...e('jt_2', 'Coil'), categoryId: 'cat_hvac' }] };
    await refused({ dispatchTrades: [cats.dispatchTrades[1]] }, cats, { dispatch_jobs: [{ trade: 'cat_hvac' }] }, `"HVAC" is held by 2 job types and 1 open job.${MOVE('category')}`, 'dispatchTrades', 'the categories alone dropped a held one');
    await lands({ dispatchTrades: [cats.dispatchTrades[1]], dispatchJobTypes: cats.dispatchJobTypes.map((t) => ({ ...t, categoryId: null })) }, cats, {}, 'the page\'s own save: its types cleared');
    // A job type: a plan's covered types as a list and as text.
    await refused({ dispatchJobTypes: [cats.dispatchJobTypes[1]] }, cats, { dispatch_service_plans: [{ coveredJobTypes: ['jt_1'] }, { coveredJobTypes: '["jt_1"]' }, { coveredJobTypes: ['jt_gone'] }], dispatch_jobs: [{ jobType: 'jt_1' }] },
        `"Tune" is held by 2 service plans and 1 open job.${MOVE('job type')}`, 'dispatchJobTypes', 'a covered job type was removed');
    await refused({ dispatchJobTemplates: [{ id: 't2' }] }, skills, { dispatch_service_plans: [{ visitTemplateId: 't1' }] }, `"Tune" is held by 1 service plan.${MOVE('job template')}`, 'dispatchJobTemplates', 'a plan\'s visit template was removed');
});

test('LH2 judged on the list as its readers see it: property types sent empty are the four, time-off types sent empty are none, a product type sent with no name is dropped', async () => {
    const none = { dispatch_customers: [{ customerType: 'commercial' }] };
    for (const v of [[], null]) await lands({ dispatchPropertyTypes: v }, { dispatchPropertyTypes: DEFAULT_PROPERTY_TYPES }, none, `the four again (${v})`);
    for (const v of [undefined, []]) await refused({ dispatchPropertyTypes: DEFAULT_PROPERTY_TYPES.slice(1) }, { dispatchPropertyTypes: v }, none, `"Commercial" is held by 1 customer.${MOVE('property type')}`, 'dispatchPropertyTypes', 'a default type dropped by the first save');
    await refused({ dispatchPropertyTypes: DEFAULT_PROPERTY_TYPES.slice(1) }, { dispatchJobTemplates: [{ id: 't', propertyTypes: ['commercial'] }] }, {}, `"Commercial" is held by 1 job template.${MOVE('property type')}`, 'dispatchPropertyTypes', 'a template\'s property type');
    const off = { dispatch_schedule_blocks: [{ blockType: 'bt_pto' }, { blockType: 'bt_pto' }] };
    for (const [v, stored] of [[[], {}], [null, {}], ['', { dispatchBlockTypes: [e('bt_pto', 'PTO')] }], [DEFAULT_SETTINGS.dispatchBlockTypes.slice(1), { dispatchBlockTypes: null }]]) {
        await refused({ dispatchBlockTypes: v }, stored, off, `"PTO" is held by 2 time-off entries not over yet.${MOVE('time-off type')}`, 'dispatchBlockTypes', `time off left on a type dropped by ${JSON.stringify(v)?.slice(0, 20)}`);
    }
    await lands({ dispatchBlockTypes: [] }, {}, {}, 'none held');
    const own = { productTypes: [...BUILTIN_PRODUCT_TYPES, { id: 'pt_1', name: 'Equipment', lineKind: 'part' }] };
    for (const v of [[], null, [{ id: 'pt_1', name: ' ', lineKind: 'part' }]]) await refused({ productTypes: v }, own, { products: [{ productType: 'pt_1' }] }, `"Equipment" is held by 1 active product.${MOVE('product type')}`, 'productTypes', 'a held product type');
    assert.deepEqual((await lands({ productTypes: [] }, { productTypes: BUILTIN_PRODUCT_TYPES }, {}, 'built in')).reads, [], 'the built-ins are never dropped, so nothing is read');
});

test('LH3 a persona is held by its name or its id: a drop and a rename refused in its own words; strings made records, an archive, one of two of a name let through', async () => {
    const two = { buyerPersonas: [{ ...e('p_1', 'Champion'), active: true }, e('p_2', 'Buyer')] };
    const by = (...held) => ({ contacts: held.map((buyerPersona) => ({ buyerPersona })) });
    const WORDS = (n) => `${n === 1 ? '1 contact still uses' : `${n} contacts still use`} "Champion". Give them another persona first.`;
    await refused({ buyerPersonas: [two.buyerPersonas[1]] }, two, by('Champion', 'Champion', 'p_1'), WORDS(3), 'buyerPersonas', 'a persona contacts hold was deleted');
    await refused({ buyerPersonas: [e('p_1', 'Advocate'), two.buyerPersonas[1]] }, two, by('Champion'), WORDS(1), 'buyerPersonas', 'a rename left the contacts on the old name');
    const renamed = await lands({ buyerPersonas: [e('p_1', 'Advocate'), two.buyerPersonas[1]] }, two, {}, 'a rename held only by id');
    assert.deepEqual([renamed.reads.length, renamed.reads[0].params.includes('Champion'), renamed.reads[0].params.includes('p_1')], [1, true, false], 'the old name alone is asked');
    assert.deepEqual((await lands({ buyerPersonas: [{ ...two.buyerPersonas[0], active: false }, two.buyerPersonas[1]] }, two, by('Champion'), 'archived')).reads, []);
    assert.deepEqual((await lands({ buyerPersonas: [e('p_0', 'Champion'), e('p_9', 'Buyer')] }, { buyerPersonas: ['Champion', 'Buyer'] }, by('Champion'), 'names made records')).reads, []);
    const twins = await lands({ buyerPersonas: [e('p_2', 'Champion')] }, { buyerPersonas: [e('p_1', 'Champion'), e('p_2', 'Champion')] }, {}, 'one of two of a name');
    assert.deepEqual(twins.reads[0].params.filter((p) => ['Champion', 'p_1', 'p_2'].includes(p)), ['p_1'], 'only its id is gone');
    assert.deepEqual((await lands({ buyerPersonas: [e('p_1', 'New')] }, {}, by('Champion'), 'the first list saved')).reads, []);
});

test('LH4 each holder is read in the org, and only what can hold one: open jobs, time off not over, live contacts, active products; a read that fails writes nothing', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 22, 5) });   // still the 21st at UTC-12
    const lists = {
        dispatchSkills: [e('x', 'X')], dispatchCerts: [e('x', 'X')], dispatchTrades: [e('x', 'X')], dispatchJobTypes: [e('x', 'X')], dispatchJobTemplates: [e('x', 'X')],
        dispatchPropertyTypes: [e('x', 'X')], dispatchBlockTypes: [e('x', 'X')], buyerPersonas: [e('x', 'x')], productTypes: [{ ...e('x', 'X'), lineKind: 'part' }],
    };
    assert.deepEqual(Object.keys(HELD_LISTS).sort(), Object.keys(lists).sort());
    const reads = {};
    for (const key of Object.keys(lists)) reads[key] = (await lands({ [key]: [] }, { [key]: lists[key] }, {}, key)).reads;
    const all = Object.values(reads).flat();
    assert.equal(all.length, 11, 'every holder read');
    for (const r of all) assert.ok(new RegExp(`"${r.table}"\\."org_id" = \\$`).test(r.text) && r.params.includes('org_a'), `REGRESSION: ${r.table} read across orgs: ${r.text}`);
    // By the column that holds one: a list column read whole and counted here, any other asked for the ids dropped. A technician
    // who is off holds what they have, and a plan does, active or not.
    const asked = (key) => reads[key].map((r) => `${r.table}: ${/^select (.*?) from/.exec(r.text)[1]}; ${[...r.text.matchAll(/"([a-z_]+)" (in|not in|=|>=|is not true)/g)].map((m) => m[1]).join(', ')}`);
    const WHO = {
        dispatchSkills: ['dispatch_technicians: "skills"; org_id', 'dispatch_jobs: "need_skills"; org_id, status'],
        dispatchCerts: ['dispatch_technicians: "certifications"; org_id'],
        dispatchTrades: ['dispatch_jobs: "trade"; org_id, trade, status'],
        dispatchJobTypes: ['dispatch_service_plans: "covered_job_types"; org_id', 'dispatch_jobs: "job_type"; org_id, job_type, status'],
        dispatchJobTemplates: ['dispatch_service_plans: "visit_template_id"; org_id, visit_template_id'],
        dispatchPropertyTypes: ['dispatch_customers: "customer_type"; org_id, customer_type'],
        dispatchBlockTypes: ['dispatch_schedule_blocks: "block_type"; org_id, block_type, end_date'],
        buyerPersonas: ['contacts: "buyer_persona"; org_id, buyer_persona, merge_archived'],
        productTypes: ['products: "product_type"; org_id, product_type, active'],
    };
    for (const key of Object.keys(lists)) assert.deepEqual(asked(key), WHO[key], `REGRESSION: ${key}: read by another column, or of other rows`);
    const jobs = all.filter((r) => r.table === 'dispatch_jobs');
    assert.equal(jobs.length, 3);
    for (const r of jobs) assert.ok(/"status" not in \(/.test(r.text) && r.params.includes('completed') && r.params.includes('cancelled'), 'a closed job holds nothing');
    const [block] = reads.dispatchBlockTypes, [persona] = reads.buyerPersonas, [product] = reads.productTypes;
    assert.ok(/"end_date" >= \$/.test(block.text) && block.params.includes('2026-12-21'), `${block.text} ${block.params}`);
    assert.match(persona.text, /"merge_archived" is not true/);
    assert.ok(/"active" = \$/.test(product.text) && product.params.includes(true));
    // Nothing dropped, nothing read: an id the stored list already lacks blocks no save.
    assert.deepEqual((await lands({ dispatchTrades: [e('x', 'X')] }, { dispatchTrades: [e('x', 'X')], dispatchJobTypes: [{ ...e('jt', 'T'), categoryId: 'cat_gone' }] }, { dispatch_jobs: [{ trade: 'hvac' }] }, 'strays stand')).reads, []);
    assert.deepEqual((await lands({ dispatchTrades: [e('new', 'New')] }, { dispatchTrades: [] }, { dispatch_jobs: [{ trade: 'hvac' }] }, 'an empty list loses nothing')).reads, []);
    const failed = await put({ dispatchTrades: [] }, { dispatchTrades: [e('x', 'X')] }, { dispatch_jobs: new Error('gone') });
    assert.deepEqual([failed.status, failed.wrote], [500, null], 'REGRESSION: a failed read was no holder');
});

test('LH5 the write compares the token of each list the save was judged by and did not send', async () => {
    const compared = (r) => r.write.params.filter((p) => Object.keys(HELD_LISTS).includes(p));
    const asks = async (body, stored) => compared(await lands(body, stored, {}, 'lands'));
    assert.ok((await asks({ dispatchTrades: [] }, { dispatchTrades: [e('c', 'C')] })).includes('dispatchJobTypes'), 'REGRESSION: a type saved onto the category meanwhile was not met');
    assert.ok(!(await asks({ dispatchTrades: [e('c', 'C2')] }, { dispatchTrades: [e('c', 'C')] })).includes('dispatchJobTypes'), 'nothing dropped, nothing more held');
    for (const [key, { holders }] of Object.entries(HELD_LISTS)) for (const { list } of holders.filter((h) => h.list)) {
        const kept = { [key]: [{ ...e('x', 'X'), lineKind: 'part' }] };
        assert.deepEqual([(await asks({ [key]: [] }, kept)).includes(list), (await asks(kept, kept)).includes(list)], [true, false], `REGRESSION: ${key} dropped, ${list} not compared`);
    }
    const tpl = await asks({ dispatchJobTemplates: [e('t', 'T')] }, {});
    assert.deepEqual([tpl.includes('dispatchSkills'), tpl.includes('dispatchPropertyTypes')], [true, true]);
    assert.deepEqual(listsJudgedBy({ dispatchTrades: [], dispatchJobTypes: [] }, [{ key: 'dispatchTrades', gone: new Map() }]), [], 'a list sent is compared by its own');
});

test('LH6 a template\'s skill or property type named anew is one of the org\'s, as the save leaves them; one any stored template holds stands, on a copy too', async () => {
    const stored = { dispatchSkills: [e('sk_1', 'Gas')], dispatchJobTemplates: [{ id: 't1', name: 'Old', skills: ['sk_dead'], propertyTypes: ['municipal'] }] };
    const [old] = stored.dispatchJobTemplates;
    const no = async (tpl, noun, more = {}) => { const r = await put({ dispatchJobTemplates: [old, tpl], ...more }, stored); assert.deepEqual([r.status, r.body, r.wrote], [404, { error: `Job template "${tpl.name}": a ${noun} it names is not in your list any more. Reload the page to see the list as it stands, then pick again.`, field: 'dispatchJobTemplates' }, null]); };
    await no({ id: 't2', name: 'New', skills: ['sk_1', 'sk_other'] }, 'skill');
    await no({ id: 't2', name: 'New', skills: 'sk_other' }, 'skill');
    assert.ok((await put({ dispatchJobTemplates: [old, { id: 't2', name: '', skills: ['sk_other'] }] }, stored)).body.error.startsWith('Job template "Untitled template": '));
    await no({ id: 't2', name: 'New', skills: ['sk_1'] }, 'skill', { dispatchSkills: [] });
    await no({ id: 't2', name: 'New', propertyTypes: ['farm'] }, 'property type');
    // Held in that field: what a template holds as its property type is no skill, nor the other way.
    await no({ id: 't2', name: 'New', skills: ['municipal'] }, 'skill');
    await no({ id: 't2', name: 'New', propertyTypes: ['sk_dead'] }, 'property type');
    await lands({ dispatchJobTemplates: [old, { ...old, id: 't2', name: 'Old (copy)' }, { id: 't3', name: 'Good', skills: ['sk_1'], propertyTypes: ['commercial'] }] }, stored, {}, 'a copy, and the list\'s own');
    await lands({ dispatchJobTemplates: [{ id: 't4', name: 'New', skills: ['sk_new'] }], dispatchSkills: [e('sk_1', 'Gas'), e('sk_new', 'New')] }, stored, {}, 'a skill added by the same save');
});

test('LH7 the seven lists are lists of entries each with its own id; a stored value that is none stands, and is read as none saved', async () => {
    for (const key of ['dispatchSkills', 'dispatchCerts', 'dispatchTrades', 'dispatchBlockTypes', 'dispatchPropertyTypes', 'buyerPersonas', 'productTypes']) {
        assert.ok(SETTINGS_LISTS.includes(key), key);
        for (const [v, error] of [['x', NOT_A_LIST], [[{ name: 'PTO' }], ENTRY_NEEDS_ID], [['PTO'], ENTRY_NEEDS_ID], [[e('a', 'A'), e('a', 'B')], ENTRY_NEEDS_ID]]) {
            const r = await put({ [key]: v }, {});
            assert.deepEqual([r.status, r.body, r.wrote], [400, { error, field: key }, null], `REGRESSION: ${key} stored ${JSON.stringify(v)}`);
        }
        await lands({ [key]: 'x' }, { [key]: 'x' }, {}, `${key}, as stored`);
    }
    assert.deepEqual(idsHeldIn('["a","a",{"id":"b"},{"name":"c"},7]'), ['a', 'b']);
    for (const none of [null, undefined, 'x', '{"a":1}', 7, {}]) assert.deepEqual(idsHeldIn(none), []);
    assert.deepEqual(listsDropped({ dispatchBlockTypes: DEFAULT_SETTINGS.dispatchBlockTypes }, { dispatchBlockTypes: 'x' }), [], 'read as the defaults');
});

// ── The panels, mounted ──────────────────────────────────────────────────────────────────────────────────────────────

let built = null;
const PANELS = { SkillsPanel: 'dispatch/DispatchSkillsDetail', TemplatesPanel: 'dispatch/DispatchJobTemplatesDetail', PropertyPanel: 'dispatch/DispatchPropertyTypesDetail', BlocksPanel: 'dispatch/DispatchBlockTypesDetail', ProductsPanel: 'quoting/ProductTypesDetail', PersonasPanel: 'salesProcess/BuyerPersonasDetail' };
const EXPORTED = { SkillsPanel: 'DispatchSkillsDetail', TemplatesPanel: 'DispatchJobTemplatesDetail', PropertyPanel: 'DispatchPropertyTypesDetail', BlocksPanel: 'DispatchBlockTypesDetail', ProductsPanel: 'ProductTypesDetail', PersonasPanel: 'BuyerPersonasDetail' };
const app = () => (built ??= bundleOf(Object.entries(PANELS).map(([as, f]) => `export { ${EXPORTED[as]} as ${as} } from './src/Tabs/settings/${f}.jsx';`).join('\n') + `
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useState } from 'react';`));
const open = async (name, stored, { refuse = null, contacts = [] } = {}) => {
    page();
    globalThis.Node ??= class Node {};
    globalThis.window.__getClerkToken = async () => 't';
    const B = app();
    B.setRequestOrg('org_a');
    const st = { sent: [], refuse, saveRef: { current: null } };
    const answer = (ok, status, body) => ({ ok, status, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body), clone() { return this; } });
    globalThis.fetch = async (url, { method = 'GET', body } = {}) => {
        if (method !== 'PUT') return answer(true, 200, { equipment: [], vehicles: [], customers: [] });
        st.sent.push(JSON.parse(body));
        return st.refuse ? answer(false, 409, { error: st.refuse, code: 'inUse' }) : answer(true, 200, { success: true, revs: {} });
    };
    const noop = () => {};
    const App = () => {
        const [settings, setSettings] = B.useState({ revs: {}, ...stored });
        const ctx = { settings, setSettings, contacts, activeOrgId: 'org_a', settingsOrgId: 'org_a', userRole: 'Admin', isMobile: false, escapeBlocked: () => false, setSettingsDirty: noop };
        return createElement(B.AppProvider, { value: ctx }, createElement(B[name], { settings, setSettings, onBack: noop, setSettingsDirty: noop, settingsSaveRef: st.saveRef }));
    };
    const s = st.s = mount(() => createElement(App), { nodeOf: () => ({ offsetWidth: 140, offsetHeight: 80, focus() {}, contains: () => false, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} }) });   // a menu measures its own box
    st.save = async () => { const b = s.button('Save changes'); assert.ok(!b.props.disabled); await settled(Promise.resolve(b.props.onClick({ preventDefault() {}, stopPropagation() {} })).then(() => null, (x) => x)); await s.turns(8); };
    await s.turns(6);
    return st;
};

test('LH8 the Skills panel: Delete is offered with no count it cannot know; a refused save says who holds it and keeps the draft, Cancel brings it back', async () => {
    const WORDS = `"Gas" is held by 1 technician.${MOVE('skill')}`;
    const { s, ...st } = await open('SkillsPanel', { dispatchSkills: [e('sk_2', 'Brazing'), e('sk_1', 'Gas')], dispatchCerts: [e('c_1', 'EPA'), e('c_2', 'NATE')] }, { refuse: WORDS });
    assert.ok(!s.text().includes('Expiring 30d') && !s.all((n) => n.type === 'span' && s.textOf(n) === '0').length, 'REGRESSION: a column of zeros nothing counts');
    const gas = () => s.all((n) => n.type === 'span' && s.textOf(n) === 'Gas').length;
    s.press(s.all((n) => n.type === 'button' && s.textOf(n) === '⋯')[1]);
    s.press(s.button('Delete'));
    await st.save();
    assert.deepEqual(st.sent.map((b) => b.dispatchSkills.map((x) => x.id)), [['sk_2']]);
    assert.ok(s.text().includes(WORDS), s.text());
    assert.equal(gas(), 0, 'the draft kept');
    s.press(s.button('Cancel')); await s.turns(2);
    assert.equal(gas(), 1, 'back');
    assert.ok(!s.text().includes(WORDS));
    s.press(s.all((n) => n.type === 'button' && s.textOf(n) === '⋯')[3]);
    s.press(s.button('Delete'));
    await st.save();
    assert.deepEqual(st.sent.at(-1).dispatchCerts.map((x) => x.id), ['c_1'], 'a certification\'s Delete likewise: the row pressed');
});

test('LH9 the Job templates panel: what a template holds that its list lost is a chip to take off; the account types are the saved tiers', async () => {
    const T1 = { id: 't1', name: 'Old', crew: 1, hrs: 2, skills: ['sk_1', 'sk_dead'], ctypes: ['Prospect'], propertyTypes: ['municipal'], equipCategories: [] };
    const stored = { dispatchSkills: [e('sk_1', 'Gas')], customerTypeTiers: [{ tier: 'SMB', hex: '#000' }, { tier: 'Partner' }], customerTypes: ['Prospect'], dispatchJobTemplates: [T1] };
    const { s, ...st } = await open('TemplatesPanel', stored);
    const chip = (words) => s.one((n) => n.type === 'span' && n.props.onClick && s.textOf(n) === words, words);
    chip('SMB'); chip('Commercial');
    assert.equal(s.all((n) => n.type === 'span' && s.textOf(n) === 'Prospect').length, 0, 'the older list yields to the tiers, as on the account rail');
    for (const x of ['A skill (not in your skills)', 'Prospect (not in your account types)', 'Municipal (not in your property types)']) s.press(chip(`${x} ×`));   // since §0.443 the list named, and no bare id
    s.press(chip('Partner'));
    assert.ok(!s.text().includes('not in your '), 'gone once taken off, never offered again');
    await st.save();
    assert.deepEqual(st.sent.map((b) => b.dispatchJobTemplates.map((t) => [t.skills, t.ctypes, t.propertyTypes])), [[[['sk_1'], ['Partner'], []]]]);
    assert.ok(!s.text().includes('Used 30d'), 'REGRESSION: a column of zeros nothing counts');
    // No tiers saved: the older list, its entries names or records. A template whose lists are null is drawn, with no chip.
    const older = await open('TemplatesPanel', { ...stored, customerTypeTiers: null, customerTypes: ['Prospect', { name: 'Reseller' }], dispatchJobTemplates: [{ ...T1, skills: null, ctypes: null, propertyTypes: null }] });
    for (const x of ['Prospect', 'Reseller']) older.s.one((n) => n.type === 'span' && n.props.onClick && older.s.textOf(n) === x, x);
    assert.ok(!older.s.text().includes('not in your '));
    // A refused save's words go with the draft they were about.
    const held = await open('TemplatesPanel', stored, { refuse: 'Held.' });
    held.s.type(held.s.all((n) => n.type === 'input' && n.props.value === 'Old')[0], 'Older');
    await held.save();
    assert.ok(held.s.text().includes('Held.'));
    held.s.press(held.s.button('Cancel')); await held.s.turns(2);
    assert.ok(!held.s.text().includes('Held.'), 'REGRESSION: a refusal stayed after its draft was cancelled');
});

test('LH11 the words: each holder counted as one or several, each entry by the name its panel draws, never its id', () => {
    const SAID = { dispatchSkills: ['1 technician, 1 open job and 1 job template', '2 technicians, 2 open jobs and 2 job templates'], dispatchCerts: ['1 technician', '2 technicians'], dispatchTrades: ['1 job type and 1 open job', '2 job types and 2 open jobs'],
        dispatchJobTypes: ['1 service plan and 1 open job', '2 service plans and 2 open jobs'], dispatchJobTemplates: ['1 service plan', '2 service plans'], dispatchPropertyTypes: ['1 customer and 1 job template', '2 customers and 2 job templates'],
        dispatchBlockTypes: ['1 time-off entry not over yet', '2 time-off entries not over yet'], productTypes: ['1 active product', '2 active products'] };
    const row = { categoryId: 'x', skills: ['x'], propertyTypes: ['x'] };
    const words = (key, n) => dropWords({ key, gone: new Map([['x', 'X']]) }, {}, { dispatchJobTypes: Array(n).fill(row), dispatchJobTemplates: Array(n).fill(row) }, () => Array(n).fill(['x']));
    assert.deepEqual(Object.keys(HELD_LISTS).filter((k) => k !== 'buyerPersonas').sort(), Object.keys(SAID).sort());
    for (const [key, both] of Object.entries(SAID)) both.forEach((w, i) => assert.equal(words(key, i + 1), `"X" is held by ${w}.${MOVE(HELD_LISTS[key].noun)}`));
    assert.equal(dropWords({ key: 'buyerPersonas', gone: new Map([['Champion', 'Champion'], ['Buyer', 'Buyer']]) }, {}, {}, () => [['Champion'], ['Buyer'], ['Champion']]), '2 contacts still use "Champion"; 1 contact still uses "Buyer". Give them another persona first.');
    const name = (key, entry) => [...listsDropped({ [key]: [] }, { [key]: [entry] })[0].gone.values()][0];
    assert.deepEqual([name('dispatchJobTemplates', { id: 't', name: '', ctypes: ['SMB'] }), name('dispatchJobTemplates', { id: 't', ctype: 'SMB' }), name('dispatchJobTemplates', { id: 't', name: ' ', ctypes: [] }), name('dispatchSkills', e('sk_1', ' ')), name('buyerPersonas', { name: ' ' })],
        ['SMB', 'SMB', 'Untitled template', 'Untitled skill', 'Untitled persona']);
});

test('LH10 the other panels say what a removal does now, and a persona\'s count reads as one', async () => {
    const blocks = await open('BlocksPanel', { dispatchBlockTypes: [e('bt_pto', 'PTO')] });
    assert.ok(blocks.s.text().replace(/“ | ”/g, (q) => q.trim()).includes('A type can’t be removed while time off that isn’t over yet uses it. Past entries stay, shown as “Time off (not in your time-off types)” in Work Schedules.') && !blocks.s.text().includes('does not delete existing'));
    const products = await open('ProductsPanel', {});
    assert.ok(products.s.text().replace(/\s+/g, ' ').includes('A type can’t be removed while an active product carries it; an inactive one keeps it, and its lines become parts until retyped.') && !products.s.text().includes('leaves existing products as they are'));
    const property = await open('PropertyPanel', { dispatchPropertyTypes: [] });
    assert.deepEqual(property.s.all((n) => n.type === 'input' && n.props.value).map((n) => n.props.value), DEFAULT_PROPERTY_TYPES.map((t) => t.label));
    const personas = await open('PersonasPanel', { buyerPersonas: [e('p_1', 'Champion'), e('p_2', 'Buyer')] }, { refuse: 'Held.', contacts: [{ id: 'c1', buyerPersona: 'Champion' }, { id: 'c2', buyerPersona: 'p_2' }, { id: 'c3', buyerPersona: 'Buyer' }] });
    const menu = (i) => personas.s.press(personas.s.all((n) => n.type === 'button' && personas.s.textOf(n) === '⋯')[i]);
    menu(0);
    assert.ok(personas.s.text().includes('1 contact still uses this'), personas.s.text());
    menu(0); menu(1);
    assert.ok(personas.s.text().includes('2 contacts still use this'));
    menu(1); menu(0);
    personas.s.press(personas.s.one((n) => n.type === 'div' && n.props.onClick && personas.s.textOf(n).includes('Archive') && !personas.s.textOf(n).includes('Delete'), 'Archive'));
    await personas.save();
    assert.ok(personas.s.text().includes('Held.'));
    personas.s.press(personas.s.button('Cancel')); await personas.s.turns(2);
    assert.ok(!personas.s.text().includes('Held.'), 'REGRESSION: a refusal stayed after its draft was cancelled');
});
