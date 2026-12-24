// tests/list-links.test.mjs
//
// State §0.410, guide §18b224 — a value that names an entry of one of the org's settings lists (the batch plan's step 63): a
// technician's skills and certifications, a job's category, type and required skills, a dispatch customer's type and a
// product's type were stored whatever they said. Named anew each is an entry of the org's own list; what the row holds is
// never asked again, and a list the org has not filled asks nothing — UKG's lists are empty while its rows hold twenty skill
// ids, certifications with no id and trades from before the lists were the org's (the census of 22 Dec).
// The real handlers run over the gates' fake database (tests/gates/engine.mjs); the screens are mounted.
// What each write stores: tests/integration/list-links.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';

const G = globalThis.__gates;
const FN = Object.fromEntries(await Promise.all(['dispatch-technicians', 'dispatch-jobs', 'dispatch-customers', 'quote-to-job', 'products'].map(async (f) => [f, await load(f)])));
const said = (noun) => `That ${noun} is not in your organization — pick one from the list.`;

const LISTS = {
    dispatchSkills: [{ id: 'sk_gas', name: 'Gas line' }, { id: 'sk_duct', name: 'Duct work' }],
    dispatchCerts: [{ id: 'cert_epa', name: 'EPA 608' }, { id: 'cert_osha', name: 'OSHA 10' }],
    dispatchTrades: [{ id: 'cat_hvac', name: 'HVAC' }, { id: 'cat_pl', name: 'Plumbing' }],
    dispatchJobTypes: [{ id: 'jt_fix', name: 'Repair', categoryId: 'cat_hvac' }, { id: 'jt_leak', name: 'Leak', categoryId: 'cat_pl' }],
    dispatchPropertyTypes: [{ id: 'residential', label: 'Residential' }, { id: 'commercial', label: 'Commercial' }],
    productTypes: [{ id: 'rental', name: 'Rental', lineKind: 'part' }],
};
// UKG's: each saved as an empty list.
const EMPTY = { dispatchSkills: [], dispatchCerts: [], dispatchTrades: [], dispatchJobTypes: [], dispatchPropertyTypes: [] };

// One request to a real handler: the org's lists and its rows, each table by its SQL name. A create finds no row of its id.
const call = async (fn, method, body, { lists = LISTS, rows = {}, role = 'Admin', fail = null } = {}) => {
    const extra = { dispatchEnabled: true, ...lists };
    G.auth = { userId: 'user_me', orgId: 'org_a', userRole: role, managedReps: [], orgRole: null, error: null };
    G.ops = []; G.clerk = {}; G.execute = null; G.sql = true;
    G.rows = (op) => {
        if (fail?.(op)) throw new Error('TEST the read failed');
        if (op.table === 'settings') return [{ orgId: 'org_a', extra, productTypes: extra.productTypes }];
        if (op.kind === 'insert') return [op.given];
        if (op.kind === 'update') return [{ ...rows[op.table]?.[0], ...op.given }];
        return rows[op.table] || G.ops.filter((o) => o.kind === 'insert' && o.table === op.table).map((o) => o.given);   // the row it made, read back (state §0.445)
    };
    const res = await FN[fn]({ httpMethod: method, headers: {}, queryStringParameters: { id: 'x1' }, path: `/.netlify/functions/${fn}`, body: JSON.stringify(body) }, {});
    return { status: res.statusCode, body: JSON.parse(res.body), ops: G.ops, written: (table) => G.ops.filter((o) => ['insert', 'update'].includes(o.kind) && o.table === table).map((o) => o.given) };
};
const refused = (r, table, noun, field, why) => {
    assert.deepEqual([r.status, r.body.error, r.body.field], [404, said(noun), field], why || JSON.stringify(r.body));
    assert.deepEqual(r.written(table), [], 'nothing written');
};
const landed = (r, table, why) => { assert.ok(r.status === 200 || r.status === 201, `${why || ''} ${r.status} ${JSON.stringify(r.body)}`); assert.equal(r.written(table).length, 1, why); return r.written(table)[0]; };

const T = 'dispatch_technicians', J = 'dispatch_jobs', C = 'dispatch_customers', P = 'products';
const tech = (over) => ({ [T]: [{ id: 'x1', orgId: 'org_a', firstName: 'Ana', lastName: 'Field', status: 'active', skills: [], certifications: [], ...over }] });
const job = (over) => ({ [J]: [{ id: 'x1', orgId: 'org_a', jobNumber: 'JOB-2026-0001', customerId: 'c1', title: 'Tune-up', trade: '', jobType: '', needSkills: [], status: 'unscheduled', ...over }] });
const cust = (over) => ({ [C]: [{ id: 'x1', orgId: 'org_a', name: 'Acme', customerType: 'commercial', ...over }] });
const prod = (over) => ({ [P]: [{ id: 'x1', orgId: 'org_a', name: 'Widget', productType: 'recurring', listPrice: '10.00', ...over }] });
const NEW_TECH = { id: 'x1', firstName: 'Ana', lastName: 'Field' };
const NEW_JOB = { id: 'x1', customerId: 'c1', title: 'Tune-up' };
const C1 = { dispatch_customers: [{ id: 'c1' }] };

test("LL1 a technician's skills and certifications named anew are entries of the org's lists", async () => {
    const make = (more) => call('dispatch-technicians', 'POST', { ...NEW_TECH, ...more });
    refused(await make({ skills: ['sk_gas', 'sk_other_org'] }), T, 'skill', 'skills');
    refused(await make({ certifications: ['cert_gone'] }), T, 'certification', 'certifications');
    refused(await make({ certifications: [{ id: 'cert_gone', name: 'Gone' }] }), T, 'certification', 'certifications', 'an object naming one by its id is asked too');
    refused(await make({ skills: ['cert_epa'] }), T, 'skill', 'skills', "another list's entry is no skill");
    const chip = await make({ skills: [{ id: 'sk_gas' }] });
    assert.deepEqual([chip.status, chip.body.field, chip.written(T)], [400, 'skills', []], 'a skill is its id, never a record');
    const row = landed(await make({ skills: ['sk_gas'], certifications: ['cert_epa'] }), T);
    assert.deepEqual([row.skills, row.certifications], [['sk_gas'], ['cert_epa']]);
    for (const none of [{}, { skills: [], certifications: [] }, { skills: null, certifications: null }]) landed(await make(none), T, JSON.stringify(none));

    const edit = (more, held) => call('dispatch-technicians', 'PUT', more, { rows: tech(held) });
    refused(await edit({ skills: ['sk_gas', 'sk_gone'] }, { skills: ['sk_gas'] }), T, 'skill', 'skills');
    refused(await edit({ certifications: ['cert_gone'] }, { certifications: ['cert_epa'] }), T, 'certification', 'certifications');
    const bad = await edit({ skills: 'sk_gas' }, {});
    assert.deepEqual([bad.status, bad.body.field], [400, 'skills'], 'a value that is no list');
});

test('LL2 what a technician holds is never asked again: a dead id, an old certification with no id, whatever else of it changed', async () => {
    const OLD = [{ name: 'EPA 608', issuedBy: 'EPA', expiresAt: '2027-01-01' }, { name: 'NATE' }];
    const edit = (more, held, lists) => call('dispatch-technicians', 'PUT', more, { rows: tech(held), lists });
    for (const lists of [LISTS, EMPTY, {}]) {
        const held = { skills: ['hvac_install', 'gas_line'], certifications: OLD };
        assert.deepEqual(landed(await edit({ skills: held.skills }, held, lists), T).skills, held.skills, 'as held');
        assert.deepEqual(landed(await edit({ skills: ['gas_line'] }, held, lists), T).skills, ['gas_line'], 'one taken off');
        assert.deepEqual(landed(await edit({ certifications: OLD }, held, lists), T).certifications, OLD);
        const moved = [{ ...OLD[0], expiresAt: '2028-01-01' }, OLD[1]];
        assert.deepEqual(landed(await edit({ certifications: moved }, held, lists), T).certifications, moved, 'its expiry moved');
    }
    // A dead one kept beside a listed one added; an object held by its id, its date moved; one the row held as a number.
    landed(await edit({ skills: ['gas_line', 'sk_gas'] }, { skills: ['gas_line'] }), T);
    landed(await edit({ certifications: [{ id: 'cert_old', expiresAt: '2028-01-01' }, 'cert_epa'] }, { certifications: [{ id: 'cert_old', expiresAt: '2027-01-01' }] }), T);
    landed(await edit({ skills: [7, 'sk_gas'] }, { skills: [7] }), T);
    // Held as text inside the jsonb, and sent as the list it reads.
    landed(await edit({ skills: ['gas_line'] }, { skills: '["gas_line"]' }), T);
    refused(await edit({ skills: ['gas_line', 'sk_gone'] }, { skills: '["gas_line"]' }), T, 'skill', 'skills');
    // A held skill is no hold of a certification, and one another save took off is named anew.
    refused(await edit({ skills: ['gas_line'] }, { skills: ['sk_gas'] }), T, 'skill', 'skills');
});

test('LL3 a list the org has not filled asks nothing: a technician and a job are made with what they name', async () => {
    for (const lists of [EMPTY, {}]) {
        landed(await call('dispatch-technicians', 'POST', { ...NEW_TECH, skills: ['hvac_install'], certifications: ['epa'] }, { lists }), T);
        // New Job sends none of the three; the columns' own defaults named save too.
        const none = landed(await call('dispatch-jobs', 'POST', { ...NEW_JOB, trade: null, jobType: null, needSkills: [] }, { lists, rows: C1 }), J);
        assert.deepEqual([none.trade, none.jobType, none.needSkills], ['', '', []]);
        const dflt = landed(await call('dispatch-jobs', 'POST', { ...NEW_JOB, trade: 'hvac', jobType: 'repair', needSkills: ['gas_line'] }, { lists, rows: C1 }), J);
        assert.deepEqual([dflt.trade, dflt.jobType], ['hvac', 'repair']);
        landed(await call('dispatch-jobs', 'PUT', { trade: 'plumbing' }, { lists, rows: { ...C1, ...job({ trade: 'hvac' }) } }), J);
    }
    // A skill is its id, never a record, and an unfilled list asks nothing: the shape is refused on its own.
    const rec = [{ id: 'hvac_install' }], at = { lists: EMPTY, rows: { ...C1, ...job({}), ...tech({}) } };
    for (const [r, table, field] of [[await call('dispatch-technicians', 'POST', { ...NEW_TECH, skills: rec }, { lists: EMPTY }), T, 'skills'], [await call('dispatch-technicians', 'PUT', { skills: rec }, at), T, 'skills'],
        [await call('dispatch-jobs', 'POST', { ...NEW_JOB, needSkills: rec }, { lists: EMPTY, rows: C1 }), J, 'needSkills'], [await call('dispatch-jobs', 'PUT', { needSkills: rec }, at), J, 'needSkills']]) assert.deepEqual([r.status, r.body.field, r.written(table)], [400, field, []], 'REGRESSION (§0.410): a skill stored as a record');
    // Each list by itself: the skills filled, the categories not.
    const lists = { ...EMPTY, dispatchSkills: LISTS.dispatchSkills };
    landed(await call('dispatch-jobs', 'POST', { ...NEW_JOB, trade: 'hvac', needSkills: ['sk_gas'] }, { lists, rows: C1 }), J);
    refused(await call('dispatch-jobs', 'POST', { ...NEW_JOB, trade: 'hvac', needSkills: ['gas_line'] }, { lists, rows: C1 }), J, 'skill', 'needSkills');
});

test("LL4 a job's category, type and required skills named anew are the org's; what the job holds stands", async () => {
    const make = (more) => call('dispatch-jobs', 'POST', { ...NEW_JOB, ...more }, { rows: C1 });
    refused(await make({ trade: 'cat_gone' }), J, 'job category', 'trade');
    refused(await make({ jobType: 'jt_gone' }), J, 'job type', 'jobType');
    refused(await make({ needSkills: ['sk_gas', 'sk_gone'] }), J, 'skill', 'needSkills');
    const chip = await make({ needSkills: [{ id: 'sk_gas' }] });
    assert.deepEqual([chip.status, chip.body.field, chip.written(J)], [400, 'needSkills', []]);
    const row = landed(await make({ trade: 'cat_hvac', jobType: 'jt_fix', needSkills: ['sk_gas'] }), J);
    assert.deepEqual([row.trade, row.jobType, row.needSkills], ['cat_hvac', 'jt_fix', ['sk_gas']]);
    for (const none of [{ trade: null, jobType: null }, { trade: '', jobType: '', needSkills: [] }]) landed(await make(none), J, JSON.stringify(none));

    const held = { trade: 'hvac', jobType: 'maintenance', needSkills: ['gas_line'] };
    const edit = (more) => call('dispatch-jobs', 'PUT', more, { rows: { ...C1, ...job(held) } });
    landed(await edit(held), J, 'sent back as held');
    landed(await edit({ title: 'Other' }), J);
    landed(await edit({ trade: '', jobType: '', needSkills: [] }), J, 'taken off');
    landed(await edit({ trade: 'cat_pl', jobType: 'jt_leak', needSkills: ['gas_line', 'sk_duct'] }), J);
    refused(await edit({ trade: 'electrical' }), J, 'job category', 'trade');
    refused(await edit({ jobType: 'inspection' }), J, 'job type', 'jobType');
    refused(await edit({ jobType: 'hvac' }), J, 'job type', 'jobType', 'a held category is no hold of a type');
    refused(await edit({ needSkills: ['gas_line', 'sk_gone'] }), J, 'skill', 'needSkills');
});

test("LL5 a customer's type named anew is one of the org's property types; none is Commercial where the list has it, else its first", async () => {
    const make = (more, lists) => call('dispatch-customers', 'POST', { id: 'x1', name: 'Acme', ...more }, { lists });
    refused(await make({ customerType: 'municipal' }), C, 'property type', 'customerType');
    assert.equal(landed(await make({ customerType: 'residential' }), C).customerType, 'residential');
    // None: the list's Commercial, its first where it has none, and the four defaults' where the org saved no list.
    for (const none of [{}, { customerType: null }, { customerType: '' }]) assert.equal(landed(await make(none), C).customerType, 'commercial');
    const farms = { dispatchPropertyTypes: [{ id: 'farm', label: 'Farm' }, { id: 'school', label: 'School' }] };
    assert.equal(landed(await make({}, farms), C).customerType, 'farm');
    refused(await make({ customerType: 'commercial' }, farms), C, 'property type', 'customerType', 'a default is no type of an org with its own list');
    for (const lists of [EMPTY, {}]) {
        assert.equal(landed(await make({}, lists), C).customerType, 'commercial');
        assert.equal(landed(await make({ customerType: 'government' }, lists), C).customerType, 'government', 'the four defaults');
        refused(await make({ customerType: 'farm' }, lists), C, 'property type', 'customerType');
    }

    const edit = (more, held) => call('dispatch-customers', 'PUT', more, { rows: cust(held) });
    landed(await edit({ customerType: 'municipal', name: 'New' }, { customerType: 'municipal' }), C, 'the type the customer holds, on no list');
    landed(await edit({ customerType: 'residential' }, { customerType: 'municipal' }), C);
    refused(await edit({ customerType: 'municipal' }, {}), C, 'property type', 'customerType');
    const plain = await edit({ name: 'New' }, {});
    landed(plain, C);
    assert.equal(plain.ops.filter((o) => o.kind === 'select' && o.table === C).length, 0, 'a save naming no type and no link reads no customer first');
});

test('LL6 the customer a quote makes takes the same type', async () => {
    const made = async (lists) => {
        const r = await call('quote-to-job', 'POST', { quoteId: 'x1' }, { lists, rows: {
            quotes: [{ id: 'x1', orgId: 'org_a', quoteNumber: 'Q-0001', version: 1, name: 'Chiller', status: 'Accepted', opportunityId: 'opp1', lineItems: [] }],
            opportunities: [{ id: 'opp1', orgId: 'org_a', account: 'Acme Plant', opportunityName: 'Chiller' }] } });
        assert.equal(r.status, 201, JSON.stringify(r.body));
        return r.written(C)[0].customerType;
    };
    assert.equal(await made(LISTS), 'commercial');
    assert.equal(await made(EMPTY), 'commercial');
    assert.equal(await made({ dispatchPropertyTypes: [{ id: 'farm', label: 'Farm' }] }), 'farm');
});

test("LL7 a product's type named anew is one of the org's, stored as the list spells it; the read is made only then, and throws", async () => {
    const make = (more, how) => call('products', 'POST', { id: 'x1', name: 'Widget', listPrice: 5, ...more }, how);
    refused(await make({ productType: 'subscription' }), P, 'product type', 'productType');
    const rental = await make({ productType: 'rental' });
    assert.equal(landed(rental, P).productType, 'rental');
    const read = rental.ops.find((o) => o.table === 'settings').sql();
    assert.ok(/->\s*'productTypes'/.test(read.text) && read.params.includes('org_a'), `REGRESSION: the types read from elsewhere: ${read.text}`);
    assert.equal(landed(await make({ productType: 'one-time' }), P).productType, 'one_time', 'the older spelling');
    assert.equal(landed(await make({ productType: 'one_time' }, { lists: {} }), P).productType, 'one_time', 'the three built in, in an org that saved none');
    refused(await make({ productType: 'rental' }, { lists: {} }), P, 'product type', 'productType');
    const none = await make({});
    landed(none, P);
    assert.equal(none.ops.filter((o) => o.table === 'settings').length, 0, 'no type named: no read');

    const edit = (more, held, how) => call('products', 'PUT', { id: 'x1', ...more }, { rows: prod(held), ...how });
    const same = await edit({ productType: 'gone', name: 'New' }, { productType: 'gone' });
    assert.equal(landed(same, P).productType, 'gone', 'the type the product holds, removed since');
    assert.equal(same.ops.filter((o) => o.table === 'settings').length, 0);
    refused(await edit({ productType: 'gone' }), P, 'product type', 'productType');
    assert.equal(landed(await edit({ productType: 'rental' }), P).productType, 'rental');
    const unread = await edit({ productType: 'gone' }, {}, { fail: (op) => op.table === 'settings' });
    assert.equal(unread.status, 500, 'a failed read is no list of three');
    assert.deepEqual(unread.written(P), []);
});

test('LL12 a create sent again for a row this org holds is answered with it, never asked of a list that lost its entry since', async () => {
    const again = async (fn, body, rows, key) => {
        const r = await call(fn, 'POST', body, { rows });
        assert.deepEqual([r.status, r.body.code, key ? r.body[key]?.id : null], [409, 'idInUse', key ? 'x1' : null], JSON.stringify(r.body));
        assert.ok(!r.ops.some((o) => ['insert', 'update'].includes(o.kind)), 'nothing written');
    };
    await again('dispatch-technicians', { ...NEW_TECH, skills: ['sk_gone'] }, tech({ skills: ['sk_gone'] }), 'technician');
    await again('dispatch-jobs', { ...NEW_JOB, trade: 'cat_gone' }, { ...C1, ...job({ trade: 'cat_gone' }) }, 'job');
    await again('dispatch-customers', { id: 'x1', name: 'Acme', customerType: 'gone' }, cust({ customerType: 'gone' }), 'customer');
    await again('products', { id: 'x1', name: 'Widget', listPrice: 5, productType: 'gone' }, prod({ productType: 'gone' }));
});

// ── The screens ──────────────────────────────────────────────────────────────

page();
globalThis.window.__getClerkToken = async () => 't';
const TAB = readFileSync(new URL('../src/Tabs/DispatchTab.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const B = bundleOf(`${TAB.replaceAll("from '../", "from './src/").replaceAll("from './settings", "from './src/Tabs/settings")}\nexport { TechniciansView, JobsView, ScheduleView, scoreTech };\nexport { setRequestOrg } from './src/utils/storage.js';`);
B.setRequestOrg('org_a');
const json = (status, b) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b), clone() { return this; } });

// A view mounted with one row picked: { screen, sent } — sent: each write's body.
const opened = async (view, props, row, words) => {
    const sent = [];
    globalThis.fetch = async (url, init = {}) => {
        if (!init.method || init.method === 'GET') return json(200, { locations: [], lineItems: [], invoices: [] });
        const body = JSON.parse(init.body);
        sent.push(body);
        return json(200, { technician: { ...row, ...body }, job: { ...row, ...body } });
    };
    const screen = mount(() => h(B[view], { ...props, locations: [], kept: new Map(), onOpened() {}, onSaved() {}, onSaid() {}, showConfirm() {}, confirmDiscard() {} }));
    const picks = screen.all((n) => n.type === 'div' && n.props.onClick && screen.textOf(n).includes(words));
    screen.press(picks[0]);
    await screen.turns(6);
    return { screen, sent };
};
const save = async (screen) => { screen.press(screen.all((n) => n.type === 'button' && /^Save/.test(screen.textOf(n)))[0]); await screen.turns(12); };
const chips = (screen, words) => screen.all((n) => n.props.role === 'checkbox' && screen.textOf(n).includes(words));

test('LL8 the technician form draws a skill or certification its lists lack as itself, and a press takes it off', async () => {
    const OLD = { name: 'NATE', issuedBy: 'NATE' };
    const row = { id: 't1', firstName: 'Ana', lastName: 'Field', status: 'active', skills: ['hvac_install', 'sk_gas'], certifications: [OLD, { id: 'cert_epa', expiresAt: '2027-01-01' }, { id: 'cert_gone', name: 'OSHA 30' }, { issuedBy: 'EPA' }], workingHours: {} };
    for (const lists of [LISTS, EMPTY]) {
        const { screen, sent } = await opened('TechniciansView', { techsRaw: [row], users: [], vehicles: [], skills: lists.dispatchSkills, certs: lists.dispatchCerts, licenseLevels: [] }, row, 'Ana Field');
        assert.equal(chips(screen, 'hvac_install (not in your skills)').length, 1);
        assert.equal(chips(screen, 'NATE (not in your certifications)').length, 1, 'one with no id: by its name');
        assert.equal(chips(screen, 'OSHA 30 (not in your certifications)').length, 1, 'one with both: by its name');
        assert.equal(chips(screen, 'Unnamed (not in your certifications)').length, 1, 'one with neither');
        assert.equal(chips(screen, 'A skill (not in your skills)').length, lists === EMPTY ? 1 : 0, 'a listed skill is its own chip');
        await save(screen);
        assert.deepEqual(sent.pop(), { id: 't1' }, 'untouched: neither is sent');
        screen.press(chips(screen, 'hvac_install')[0]);
        screen.press(chips(screen, 'NATE')[0]);
        assert.equal(chips(screen, 'hvac_install').length + chips(screen, 'NATE').length, 0);
        await save(screen);
        assert.deepEqual(sent.pop(), { id: 't1', skills: ['sk_gas'], certifications: [{ id: 'cert_epa', expiresAt: '2027-01-01' }, { id: 'cert_gone', name: 'OSHA 30' }, { issuedBy: 'EPA' }] }, 'the rest as held');
    }
});

test('LL9 a listed certification held as an older object reads as held; a press takes it off, and another puts it back, its expiry with it', async () => {
    const row = { id: 't1', firstName: 'Ana', lastName: 'Field', status: 'active', skills: [], certifications: [{ id: 'cert_epa', expiresAt: '2027-01-01' }], workingHours: {} };
    const { screen, sent } = await opened('TechniciansView', { techsRaw: [row], users: [], vehicles: [], skills: LISTS.dispatchSkills, certs: LISTS.dispatchCerts, licenseLevels: [] }, row, 'Ana Field');
    const epa = () => screen.all((n) => n.type === 'span' && n.props.onClick && screen.textOf(n) === 'EPA 608');
    assert.equal(epa().length, 1, 'drawn once');
    assert.equal(chips(screen, 'not in your').length, 0);
    screen.press(epa()[0]);
    screen.press(epa()[0]);
    await save(screen);
    assert.deepEqual(sent.pop(), { id: 't1' }, 'off and on again: as they were opened, nothing to send');
    screen.press(epa()[0]);
    await save(screen);
    assert.deepEqual(sent.pop(), { id: 't1', certifications: [] });
    // One they never held is added by its id.
    screen.press(screen.all((n) => n.type === 'span' && n.props.onClick && screen.textOf(n) === 'OSHA 10')[0]);
    await save(screen);
    assert.deepEqual(sent.pop(), { id: 't1', certifications: ['cert_osha'] });
    // Nor is another's expiry a new technician's: the form was on Ana, who holds one.
    const b = await opened('TechniciansView', { techsRaw: [row], users: [], vehicles: [], skills: LISTS.dispatchSkills, certs: LISTS.dispatchCerts, licenseLevels: [] }, row, 'Ana Field');
    b.screen.press(b.screen.all((n) => n.type === 'button' && b.screen.textOf(n) === '+ New')[0]);
    await b.screen.turns(6);
    b.screen.type(b.screen.field('First name *'), 'Bo');
    b.screen.type(b.screen.field('Last name *'), 'New');
    b.screen.press(b.screen.all((n) => n.type === 'span' && n.props.onClick && b.screen.textOf(n) === 'EPA 608')[0]);
    b.screen.press(b.screen.all((n) => n.type === 'button' && /^(Save|Create)/.test(b.screen.textOf(n)))[0]);
    await b.screen.turns(12);
    assert.deepEqual(b.sent.pop()?.certifications, ['cert_epa']);
});

test("LL10 the job editor draws a category, a type and a skill its lists lack as themselves; an untouched Save sends none", async () => {
    const row = { id: 'j1', title: 'Tune-up', status: 'unscheduled', priority: 'normal', trade: 'hvac', jobType: 'maintenance', needSkills: ['gas_line', 'sk_gas', 'old_skill'], durationMinutes: 120, crewSize: 1 };
    const props = (lists) => ({ jobsRaw: [row], customers: [], techs: [], skills: lists.dispatchSkills, licenseLevels: [], categories: lists.dispatchTrades, jobTypes: lists.dispatchJobTypes });
    const held = (screen, label) => screen.field(label).children.filter((o) => o.props.disabled).map((o) => [o.props.value, screen.textOf(o)]);
    for (const lists of [LISTS, EMPTY]) {
        const { screen, sent } = await opened('JobsView', props(lists), row, 'Tune-up');
        assert.deepEqual(held(screen, 'Job category'), [['hvac', 'hvac (not in your job categories)']]);
        assert.deepEqual(held(screen, 'Job type'), [['maintenance', 'maintenance (not in your job types)']]);
        assert.equal(screen.field('Job category').props.value, 'hvac');
        await save(screen);
        assert.deepEqual(sent, [], 'nothing changed: nothing sent');
        screen.press(chips(screen, 'gas_line (not in your skills)')[0]);
        await save(screen);
        assert.deepEqual(sent.pop(), { id: 'j1', needSkills: ['sk_gas', 'old_skill'] }, 'that one alone taken off');
    }
    // A listed type of another category is not one this select offers: drawn by its name. One it offers is its own option.
    const other = { ...row, trade: 'cat_hvac', jobType: 'jt_leak', needSkills: [] };
    const a = await opened('JobsView', { ...props(LISTS), jobsRaw: [other] }, other, 'Tune-up');
    assert.deepEqual([held(a.screen, 'Job category'), held(a.screen, 'Job type')], [[], [['jt_leak', 'Leak (not in this job category)']]]);
    const bare = { ...other, trade: '' };
    const n = await opened('JobsView', { ...props(LISTS), jobsRaw: [bare] }, bare, 'Tune-up');
    assert.deepEqual(held(n.screen, 'Job type'), [['jt_leak', 'Leak (pick its job category first)']], 'a job with no category');
    a.screen.type(a.screen.field('Job type'), 'jt_fix');
    assert.deepEqual(held(a.screen, 'Job type'), []);
});

test('LL13 a skill or time-off type its list lost is said in words on the board, never as a bare id', () => {
    const missing = (skills) => B.scoreTech({ id: 't1', dispatchSkills: [] }, { id: 'j1', needSkills: ['sk_gas', 'hvac_install'] }, [], skills).blockers.find((b) => /skill/.test(b));
    assert.equal(missing([{ id: 'sk_gas', name: 'Gas line' }]), 'Missing skill · Gas line, hvac_install (not in your skills)');
    const noop = () => {}, anchor = new Date(2026, 11, 23, 12);
    const block = (id, blockType) => ({ id, techId: 't1', blockType, startDate: '2026-12-23', endDate: '2026-12-23', allDay: true });
    const screen = mount(() => h(B.ScheduleView, { techsRaw: [{ id: 't1', firstName: 'Ana', lastName: 'Field', status: 'active', workingHours: {} }], jobs: [], blocks: [block('b1', 'bt_gone'), block('b2', 'bt_pto')],
        blockTypes: [{ id: 'bt_pto', name: 'PTO', color: '#333' }], anchor, onPrev: noop, onNext: noop, onToday: noop, onSaveBlock: noop, onDeleteBlock: noop, onSaveHours: noop }));
    const said = screen.text();
    assert.ok(said.includes('Time off (not in your time-off types)') && said.includes('PTO') && !said.includes('bt_gone'), said.slice(0, 400));
});

test("LL11 a plan's visit says whether its template is gone from the list or it never had one", () => {
    const from = TAB.indexOf('    const startPlanVisit = (row) => {');
    const src = TAB.slice(from, TAB.indexOf('\n    };\n', from) + 7);
    const words = (visitTemplateId) => {
        let said = null;
        new Function('settings', 'EMPTY_JOB', 'applyJobTemplate', 'templateLabel', 'skills', 'licLevels', 'equipCategories', 'vehicleTypes', 'setNewJobForm', 'setAppliedTemplate', 'setNewJobError', 'setShowNewJobForm', 'withAddress', 'serviceOf',
            `${src}\nreturn startPlanVisit;`)({ dispatchJobTemplates: [{ id: 'tp_1', name: 'Visit' }] }, {}, (form) => ({ next: form, applied: [], skipped: [] }), (t) => t.name, [], [], [], [], () => {}, () => {}, (w) => { said = w; }, () => {}, (form) => form, () => ({}))(
            { customer: { id: 'c1', name: 'Acme' }, plan: { id: 'p1', name: 'Gold', visitTemplateId }, due: '2026-12-22' });
        return said;
    };
    assert.equal(words('tp_1'), '');
    assert.equal(words('tp_gone'), "This plan's visit template is not in your job templates, so crew, duration and skills are unset.");
    assert.equal(words(null), 'This plan has no visit template, so crew, duration and skills are unset.');
});
