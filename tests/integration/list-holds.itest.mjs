// tests/integration/list-holds.itest.mjs
// §0.410 against the real test database (the batch plan's step 63; guide §18b224): a Settings list's entry is not dropped
// while a record of the org holds it — a 409 naming what does, the settings row and its tokens as they were.
//   - each holder of each list, on real rows: jsonb lists as a list and as text, a closed job, past time off, an inactive
//     product and a merged-away contact holding nothing;
//   - the same seeded id held only by the other org's rows drops, and the other org's settings and rows never move;
//   - an id the stored list already lacks blocks no save (UKG's empty lists), and nothing a job is created with;
//   - a holder saved between the drop's read and its write is met: the write compares that list's token.
//
// The auth mock fakes the SIGN-IN only; every handler, gate and query is the real one.
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

const roles = await import('../../src/utils/roles.js');
const roleGate = await import('../../netlify/functions/_roleGate.mjs');

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            return { userId: event.headers['x-test-user'], orgId, userRole: event.headers['x-test-role'] || 'Admin', managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: roleGate.requireWrite, requireRole: roleGate.requireRole,
    },
});
// No outbound email, text, webhook or automation.
const anyTemplate = new Proxy({}, { get: () => () => ({ subject: '', html: '', text: '' }) });
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: { sendEmail: async () => ({ success: true }), emailTemplates: anyTemplate },
});
mock.module(new URL('../../netlify/functions/send-sms.mjs', import.meta.url).href, {
    namedExports: { sendSms: async () => ({ success: true }), smsTemplates: anyTemplate, normalizePhone: (p) => p },
});
mock.module(new URL('../../netlify/functions/webhooks.mjs', import.meta.url).href, {
    namedExports: { dispatchWebhook: async () => {} },
});
mock.module(new URL('../../netlify/functions/dispatch-automations.mjs', import.meta.url).href, {
    namedExports: { dispatchAutomations: async () => {} },
});

const { handler, putSeam } = await import('../../netlify/functions/settings.mjs');   // putSeam: its write's seam
const { db } = await import('../../db/index.js');
const S = await import('../../db/schema.js');
const { inArray, eq } = await import('drizzle-orm');
const { HELD_LISTS } = await import('../../src/utils/listHolds.js');
const { DEFAULT_SETTINGS } = await import('../../src/utils/settingsDefaults.js');
const { DEFAULT_PROPERTY_TYPES } = await import('../../src/utils/propertyTypes.js');
const { BUILTIN_PRODUCT_TYPES } = await import('../../src/utils/invoices.js');

// ORG NAMESPACE: this file owns 'itest_listholds_*' — its two orgs and every row id it writes — and only this file writes
// to it (guide §18b25).
const A = 'itest_listholds_A', B = 'itest_listholds_B';
const ORGS = [A, B];
const ID = (s) => 'itest_lh_' + s;
const TABLES = [S.dispatchTechnicians, S.dispatchJobs, S.dispatchServicePlans, S.dispatchCustomers, S.dispatchScheduleBlocks, S.contacts, S.products, S.auditLog, S.settings];
const clear = async () => { for (const t of TABLES) await db.delete(t).where(inArray(t.orgId, ORGS)); };

const save = async (body, org = A) => {
    const res = await handler({ httpMethod: 'PUT', headers: { 'x-test-org': org, 'x-test-role': 'Admin', 'x-test-user': 'clerk_itest_listholds_admin', 'content-type': 'application/json' }, body: JSON.stringify(body), queryStringParameters: {} }, {}, () => {});
    return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
};
const rowOf = async (org = A) => (await db.select().from(S.settings).where(eq(S.settings.orgId, org)))[0];
const store = async (extra, org = A) => { await db.delete(S.settings).where(eq(S.settings.orgId, org)); await db.insert(S.settings).values({ id: org, orgId: org, extra }); };

const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// The rows of each kind that hold an id, and one that does not (it is over, off, or merged away).
const tech = (more) => [S.dispatchTechnicians, { firstName: 'T', lastName: 'T', ...more }];
const job = (more) => [S.dispatchJobs, { customerId: ID('cust'), title: 'J', trade: 'other', jobType: 'other', status: 'scheduled', ...more }];
const plan = (more) => [S.dispatchServicePlans, { name: 'P', active: false, ...more }];
const block = (more) => [S.dispatchScheduleBlocks, { techId: ID('tech'), startDate: day(-30), endDate: day(3), ...more }];
const person = (more) => [S.contacts, { firstName: 'C', lastName: 'C', ...more }];
const product = (more) => [S.products, { name: 'P', listPrice: '1.00', ...more }];
let n = 0;
const put = async (org, [table, values]) => { const id = ID(`${org.slice(-1)}_${++n}`); await db.insert(table).values({ id, orgId: org, ...values }); return async () => { await db.delete(table).where(eq(table.id, id)); }; };

// Each list: what is stored and what the save sends (the entry X gone), its holding rows as `held` says them, and the rows
// that hold nothing.
const X = 'seed_x', KEEP = { id: 'seed_keep', name: 'Keep' };
const two = [{ id: X, name: 'Gone' }, KEEP];
const CASES = {
    dispatchSkills: { held: [[tech({ skills: [X] }), '1 technician'], [tech({ skills: JSON.stringify([X]) }), '1 technician'], [tech({ skills: [X], status: 'inactive' }), '1 technician'], [job({ needSkills: [X] }), '1 open job']], free: [job({ needSkills: [X], status: 'completed' }), tech({ skills: ['other'] })] },
    dispatchCerts: { held: [[tech({ certifications: [X] }), '1 technician']], free: [tech({ certifications: [{ name: 'Gone', issuedBy: 'EPA' }] })] },
    dispatchTrades: { held: [[job({ trade: X }), '1 open job']], free: [job({ trade: X, status: 'completed' }), job({ trade: X, status: 'cancelled' })] },
    dispatchJobTypes: { held: [[job({ jobType: X }), '1 open job'], [plan({ coveredJobTypes: [X] }), '1 service plan'], [plan({ coveredJobTypes: JSON.stringify([X]) }), '1 service plan']], free: [job({ jobType: X, status: 'cancelled' })] },
    dispatchJobTemplates: { held: [[plan({ visitTemplateId: X }), '1 service plan']], free: [plan({})] },
    dispatchPropertyTypes: { held: [[[S.dispatchCustomers, { name: 'Cu', customerType: X }], '1 customer']], free: [] },
    dispatchBlockTypes: { held: [[block({ blockType: X }), '1 time-off entry not over yet']], free: [block({ blockType: X, endDate: day(-3) })] },
    buyerPersonas: { held: [[person({ buyerPersona: 'Gone' }), '1 contact'], [person({ buyerPersona: X }), '1 contact']], free: [person({ buyerPersona: 'Gone', mergeArchived: true })] },
    productTypes: { list: [{ id: X, name: 'Gone', lineKind: 'part' }], sent: [], held: [[product({ productType: X }), '1 active product']], free: [product({ productType: X, active: false })] },
};

before(clear);
after(clear);

test('every list of the registry: a drop is refused while a row of the org holds the entry, and lands while only another org\'s, or one that is over, does', async () => {
    assert.deepEqual(Object.keys(CASES).sort(), Object.keys(HELD_LISTS).sort(), 'a new list gets its rows here');
    for (const [key, { list = two, sent = [KEEP], held, free }] of Object.entries(CASES)) {
        await store({ [key]: list }); await store({ [key]: list }, B);
        for (const [row, words] of held) {
            // Held by the other org alone: the seeded ids are the same text in every one.
            let undo = await put(B, row);
            let r = await save({ [key]: sent });
            assert.equal(r.status, 200, `REGRESSION: ${key}: another org's row held it — ${JSON.stringify(r.body)}`);
            await undo();
            await store({ [key]: list });
            const was = await rowOf();
            undo = await put(A, row);
            r = await save({ [key]: sent });
            assert.deepEqual([r.status, r.body.code, r.body.field], [409, 'inUse', key], `${key}: ${JSON.stringify(r.body)}`);
            assert.ok(r.body.error.includes(words) && r.body.error.includes('"Gone"'), r.body.error);
            assert.deepEqual(await rowOf(), was, 'nothing written, no token moved');
            await undo();
        }
        const undone = [];
        for (const row of free) undone.push(await put(A, row));
        const r = await save({ [key]: sent });
        assert.equal(r.status, 200, `${key}: a row that holds nothing refused it — ${JSON.stringify(r.body)}`);
        for (const undo of undone) await undo();
        assert.deepEqual((await rowOf(B)).extra[key], list, 'the other org\'s list as it was');
    }
});

test('the lists as their readers see them: a default dropped by the first save, property types sent empty, time off sent none', async () => {
    const undo = [await put(A, [S.dispatchCustomers, { name: 'Cu', customerType: 'commercial' }]), await put(A, block({ blockType: 'bt_pto' }))];
    for (const v of [[], null]) { await store({ dispatchPropertyTypes: DEFAULT_PROPERTY_TYPES }); assert.equal((await save({ dispatchPropertyTypes: v })).status, 200, 'the four again'); }
    await store({});
    assert.equal((await save({ dispatchPropertyTypes: DEFAULT_PROPERTY_TYPES.filter((t) => t.id !== 'commercial') })).status, 409);
    for (const v of [[], null, DEFAULT_SETTINGS.dispatchBlockTypes.filter((t) => t.id !== 'bt_pto')]) assert.equal((await save({ dispatchBlockTypes: v })).body.code, 'inUse');
    for (const u of undo) await u();
    assert.equal((await save({ dispatchBlockTypes: null })).status, 200, 'none held');
});

test('an org whose lists are empty while its rows hold ids saves every list, whatever they hold (the census, UKG)', async () => {
    const empty = { dispatchSkills: [], dispatchCerts: [], dispatchTrades: [], dispatchJobTypes: [], dispatchJobTemplates: [], dispatchPropertyTypes: [], dispatchBlockTypes: DEFAULT_SETTINGS.dispatchBlockTypes, buyerPersonas: [], productTypes: [] };
    await store(empty);
    const undo = [];
    for (const row of [tech({ skills: ['sk_old'], certifications: [{ name: 'EPA 608', issuedBy: 'EPA' }] }), job({ trade: 'hvac', jobType: 'maintenance' }), [S.dispatchCustomers, { name: 'M', customerType: 'municipal' }], person({ buyerPersona: 'Champion' }), product({ productType: 'one_time' })]) undo.push(await put(A, row));
    const r = await save(empty);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const named = await save({ dispatchSkills: [KEEP], dispatchTrades: [KEEP], dispatchJobTypes: [{ ...KEEP, categoryId: KEEP.id }], dispatchPropertyTypes: [...DEFAULT_PROPERTY_TYPES, { id: 'pt_own', label: 'Own' }], buyerPersonas: [KEEP], productTypes: [...BUILTIN_PRODUCT_TYPES, { id: 'pt_1', name: 'Own', lineKind: 'part' }] });
    assert.equal(named.status, 200, JSON.stringify(named.body));
    for (const u of undo) await u();
});

test('the categories alone, dropping one a type is on: refused; with the types cleared beside it, as the page sends them, both land', async () => {
    const types = [{ id: 'jt', name: 'Tune', categoryId: X }];
    await store({ dispatchTrades: two, dispatchJobTypes: types });
    const r = await save({ dispatchTrades: [KEEP] });
    assert.deepEqual([r.status, r.body.error], [409, '"Gone" is held by 1 job type. Move them to another category first, or press Cancel to keep it.']);
    assert.equal((await save({ dispatchTrades: [KEEP], dispatchJobTypes: [{ ...types[0], categoryId: null }] })).status, 200);
});

test('two lists dropped from in one save: a held certification refuses it, whatever the skill, and neither is written', async () => {
    await store({ dispatchSkills: two, dispatchCerts: two });
    const undo = await put(A, tech({ certifications: [X] }));
    const was = await rowOf();
    const r = await save({ dispatchSkills: [KEEP], dispatchCerts: [KEEP] });
    assert.deepEqual([r.status, r.body.code, r.body.field], [409, 'inUse', 'dispatchCerts'], JSON.stringify(r.body));
    assert.deepEqual(await rowOf(), was);
    await undo();
    assert.equal((await save({ dispatchSkills: [KEEP], dispatchCerts: [KEEP] })).status, 200);
});

test('a holder saved between the drop\'s read and its write is met: a type put on the category meanwhile refuses the drop', async () => {
    await store({ dispatchTrades: two, dispatchJobTypes: [] });
    let between = 0;
    putSeam.beforeWrite = async () => { putSeam.beforeWrite = null; const d = await save({ dispatchJobTypes: [{ id: 'jt', name: 'Tune', categoryId: X }] }); assert.equal(d.status, 200, JSON.stringify(d.body)); between++; };
    let r;
    try { r = await save({ dispatchTrades: [KEEP] }); } finally { putSeam.beforeWrite = null; }
    assert.equal(between, 1);
    assert.deepEqual([r.status, r.body.code], [409, 'inUse'], `REGRESSION: a type left on a dropped category — ${JSON.stringify(r.body)}`);
    assert.deepEqual((await rowOf()).extra.dispatchTrades, two);
});

test('a job template\'s skill: another org\'s or no one\'s is refused, nothing written; a held one stands, on a copy under a new id too', async () => {
    const old = { id: 't_old', name: 'Old', skills: ['sk_dead'], propertyTypes: ['municipal'] };
    await store({ dispatchSkills: [KEEP], dispatchJobTemplates: [old] });
    await store({ dispatchSkills: [{ id: 'sk_b', name: 'B only' }] }, B);
    const bBefore = await rowOf(B);
    const was = await rowOf();
    for (const id of ['sk_b', 'sk_none']) {
        const r = await save({ dispatchJobTemplates: [old, { id: 't_new', name: 'New', skills: [id] }] });
        assert.deepEqual([r.status, r.body.field], [404, 'dispatchJobTemplates'], JSON.stringify(r.body));
    }
    assert.deepEqual(await rowOf(), was);
    const r = await save({ dispatchJobTemplates: [old, { ...old, id: 't_copy', name: 'Old (copy)' }, { id: 't_new', name: 'New', skills: [KEEP.id], propertyTypes: ['commercial'] }] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(await rowOf(B), bBefore, 'the other org untouched');
});
