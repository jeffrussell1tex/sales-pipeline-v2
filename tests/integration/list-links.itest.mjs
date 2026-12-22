// tests/integration/list-links.itest.mjs
// §0.410 against the real test database (the batch plan's step 63; guide §18b224): a technician's skills and
// certifications, a job's category, type and required skills, a dispatch customer's type and a product's type named anew are
// each an entry of the org's own list; else a 404 naming the field, and nothing is written. What a row holds is never asked
// again, a certification with no id saves, and an org whose lists are empty (UKG's, 22 Dec) makes jobs and technicians as it
// did. A seed id is the same text in every org: org B's own entries count for nothing in A, and B's rows are as seeded at
// the end. The refusals one by one, and the screens: tests/list-links.test.mjs.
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

const FN = {};
for (const name of ['dispatch-jobs', 'dispatch-technicians', 'dispatch-customers', 'products', 'quote-to-job']) FN[name] = (await import(`../../netlify/functions/${name}.mjs`)).handler;
const { db } = await import('../../db/index.js');
const { settings, dispatchTechnicians, dispatchCustomers, dispatchJobs, dispatchJobStatusHistory, dispatchJobLineItems, products, quotes, opportunities, auditLog } = await import('../../db/schema.js');
const { eq, inArray } = await import('drizzle-orm');

// ORG NAMESPACE: this file owns 'itest_list_links_*' — its three orgs and every row id it writes — and only this file writes
// to it (guide §18b25).
const A = 'itest_list_links_A', B = 'itest_list_links_B', EMPTY = 'itest_list_links_E';
const ORGS = [A, B, EMPTY];
const ID = (s) => 'itest_ll_' + s;
const ADMIN = 'clerk_itest_list_links_admin';
const words = (noun) => `That ${noun} is not in your organization — pick one from the list.`;
const LISTS_A = {
    dispatchSkills: [{ id: 'sk_gas', name: 'Gas line' }], dispatchCerts: [{ id: 'cert_epa', name: 'EPA 608' }],
    dispatchTrades: [{ id: 'cat_hvac', name: 'HVAC' }], dispatchJobTypes: [{ id: 'jt_fix', name: 'Repair', categoryId: 'cat_hvac' }],
    dispatchPropertyTypes: [{ id: 'farm', label: 'Farm' }, { id: 'residential', label: 'Residential' }],
    productTypes: [{ id: 'rental', name: 'Rental', lineKind: 'part' }],
};
const LISTS_B = {
    dispatchSkills: [{ id: 'sk_b', name: 'B skill' }], dispatchCerts: [{ id: 'cert_b', name: 'B cert' }],
    dispatchTrades: [{ id: 'cat_b', name: 'B trade' }], dispatchJobTypes: [{ id: 'jt_b', name: 'B type' }],
    dispatchPropertyTypes: [{ id: 'school', label: 'School' }], productTypes: [{ id: 'lease', name: 'Lease', lineKind: 'part' }],
};
const NONE = { dispatchSkills: [], dispatchCerts: [], dispatchTrades: [], dispatchJobTypes: [], dispatchPropertyTypes: [], productTypes: [] };
const OLD_CERTS = [{ name: 'EPA 608', issuedBy: 'EPA', expiresAt: '2027-01-01' }, { name: 'NATE', issuedBy: 'NATE', expiresAt: '2027-06-30' }];

const call = async (name, method, body, qs, { org = A, role = 'Admin' } = {}) => {
    const res = await FN[name]({
        httpMethod: method,
        headers: { 'x-test-org': org, 'x-test-role': role, 'x-test-user': ADMIN, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        queryStringParameters: qs || {},
    }, {}, () => {});
    let parsed = {};
    try { parsed = JSON.parse(res.body || '{}'); } catch { /* not JSON */ }
    return { status: res.statusCode, body: parsed };
};
const one = async (table, id) => (await db.select().from(table).where(eq(table.id, id)))[0];
// A list column as the screens read it: the writes store its text inside the jsonb.
const list = (v) => (typeof v === 'string' ? JSON.parse(v) : v);
const refused = (r, noun, field) => assert.deepEqual([r.status, r.body.error, r.body.field], [404, words(noun), field], JSON.stringify(r.body));
const ok = (r, status = 200) => assert.equal(r.status, status, JSON.stringify(r.body));

const TABLES = [dispatchJobStatusHistory, dispatchJobLineItems, dispatchJobs, dispatchCustomers, dispatchTechnicians, products, quotes, opportunities, auditLog, settings];
const clear = async () => { for (const t of TABLES) await db.delete(t).where(inArray(t.orgId, ORGS)); };
const B_TABLES = { dispatchTechnicians, dispatchJobs, dispatchCustomers, products, settings };
const bRows = async () => {
    const out = {};
    for (const [n, t] of Object.entries(B_TABLES)) out[n] = (await db.select().from(t).where(eq(t.orgId, B))).sort((x, y) => x.id.localeCompare(y.id));
    return out;
};
let bSeeded;

before(async () => {
    await clear();
    await db.insert(settings).values([[A, LISTS_A], [B, LISTS_B], [EMPTY, NONE]].map(([org, lists]) => ({ id: org, orgId: org, extra: { dispatchEnabled: true, ...lists } })));
    await db.insert(dispatchCustomers).values([
        { id: ID('cu'), orgId: A, name: 'Lists Customer', customerType: 'municipal' },
        { id: ID('cu_b'), orgId: B, name: 'B Customer', customerType: 'school' },
        { id: ID('cu_e'), orgId: EMPTY, name: 'Empty Customer', customerType: 'municipal' },
    ]);
    const stray = { skills: ['hvac_install', 'gas_line'], certifications: OLD_CERTS };
    await db.insert(dispatchTechnicians).values([
        { id: ID('t'), orgId: A, firstName: 'Old', lastName: 'Skills', ...stray },
        { id: ID('t_b'), orgId: B, firstName: 'Bo', lastName: 'B', skills: ['sk_b'], certifications: ['cert_b'] },
        { id: ID('t_e'), orgId: EMPTY, firstName: 'Em', lastName: 'Pty', ...stray },
    ]);
    await db.insert(dispatchJobs).values([
        { id: ID('j'), orgId: A, customerId: ID('cu'), title: 'Old job', trade: 'plumbing', jobType: 'maintenance', needSkills: ['gas_line'] },
        { id: ID('j_b'), orgId: B, customerId: ID('cu_b'), title: 'B job', trade: 'cat_b', jobType: 'jt_b', needSkills: ['sk_b'] },
        { id: ID('j_e'), orgId: EMPTY, customerId: ID('cu_e'), title: 'Empty job', trade: 'hvac', jobType: 'repair', needSkills: ['gas_line'] },
    ]);
    await db.insert(products).values([
        { id: ID('p'), orgId: A, name: 'Old product', productType: 'gone', listPrice: '10.00' },
        { id: ID('p_b'), orgId: B, name: 'B product', productType: 'lease', listPrice: '10.00' },
    ]);
    bSeeded = await bRows();
});
after(clear);

test("a technician: an id on no list, and org B's, refused with nothing written; what the row holds saves", async () => {
    for (const [field, noun, id] of [['skills', 'skill', 'sk_gone'], ['skills', 'skill', 'sk_b'], ['certifications', 'certification', 'cert_b']]) {
        refused(await call('dispatch-technicians', 'POST', { id: ID('t_no'), firstName: 'No', lastName: 'One', [field]: [id] }), noun, field);
        assert.equal(await one(dispatchTechnicians, ID('t_no')), undefined, 'nothing written');
        const was = await one(dispatchTechnicians, ID('t'));
        refused(await call('dispatch-technicians', 'PUT', { [field]: [...list(was[field]), id], phone: '555' }, { id: ID('t') }), noun, field);
        assert.deepEqual(await one(dispatchTechnicians, ID('t')), was, 'nothing written');
    }
    // The strays sent back, one taken off, a listed one added; the old certifications, a date of one moved.
    const moved = [{ ...OLD_CERTS[0], expiresAt: '2028-01-01' }, OLD_CERTS[1]];
    ok(await call('dispatch-technicians', 'PUT', { skills: ['hvac_install', 'gas_line'], certifications: OLD_CERTS }, { id: ID('t') }));
    ok(await call('dispatch-technicians', 'PUT', { skills: ['gas_line', 'sk_gas'], certifications: [...moved, 'cert_epa'] }, { id: ID('t') }));
    const now = await one(dispatchTechnicians, ID('t'));
    assert.deepEqual([list(now.skills), list(now.certifications)], [['gas_line', 'sk_gas'], [...moved, 'cert_epa']]);
    // Stored as text since that write: still what the row holds.
    ok(await call('dispatch-technicians', 'PUT', { skills: ['gas_line'] }, { id: ID('t') }));
    refused(await call('dispatch-technicians', 'PUT', { skills: ['gas_line', 'hvac_install'] }, { id: ID('t') }), 'skill', 'skills');
});

test("a job: a category, a type and a skill on no list, and org B's, refused with nothing written; what it holds saves", async () => {
    for (const [field, noun, value] of [['trade', 'job category', 'cat_b'], ['jobType', 'job type', 'jt_b'], ['needSkills', 'skill', ['sk_b']], ['trade', 'job category', 'hvac']]) {
        refused(await call('dispatch-jobs', 'POST', { id: ID('j_no'), customerId: ID('cu'), title: 'No', [field]: value }), noun, field);
        assert.equal(await one(dispatchJobs, ID('j_no')), undefined, 'nothing written');
        const was = await one(dispatchJobs, ID('j'));
        refused(await call('dispatch-jobs', 'PUT', { [field]: value, title: 'Changed' }, { id: ID('j') }), noun, field);
        assert.deepEqual(await one(dispatchJobs, ID('j')), was, 'nothing written');
    }
    ok(await call('dispatch-jobs', 'PUT', { trade: 'plumbing', jobType: 'maintenance', needSkills: ['gas_line', 'sk_gas'] }, { id: ID('j') }));
    const now = await one(dispatchJobs, ID('j'));
    assert.deepEqual([now.trade, now.jobType, list(now.needSkills)], ['plumbing', 'maintenance', ['gas_line', 'sk_gas']]);
    ok(await call('dispatch-jobs', 'POST', { id: ID('j_ok'), customerId: ID('cu'), title: 'Yes', trade: 'cat_hvac', jobType: 'jt_fix', needSkills: ['sk_gas'] }), 201);
});

test('an org whose lists are empty: jobs and technicians are made and saved as they were', async () => {
    const e = { org: EMPTY };
    ok(await call('dispatch-jobs', 'POST', { id: ID('j_e1'), customerId: ID('cu_e'), title: 'Plain', trade: null, jobType: null, needSkills: [] }, undefined, e), 201);
    ok(await call('dispatch-jobs', 'POST', { id: ID('j_e2'), customerId: ID('cu_e'), title: 'Old values', trade: 'hvac', jobType: 'repair' }, undefined, e), 201);
    ok(await call('dispatch-jobs', 'PUT', { trade: 'plumbing', needSkills: ['gas_line'] }, { id: ID('j_e') }, e));
    ok(await call('dispatch-technicians', 'PUT', { skills: ['hvac_install'], certifications: OLD_CERTS }, { id: ID('t_e') }, e));
    ok(await call('dispatch-technicians', 'POST', { id: ID('t_e1'), firstName: 'New', lastName: 'One', skills: ['hvac_install'] }, undefined, e), 201);
    ok(await call('dispatch-customers', 'PUT', { customerType: 'municipal', name: 'Same type' }, { id: ID('cu_e') }, e));
    ok(await call('dispatch-customers', 'POST', { id: ID('cu_e1'), name: 'None named' }, undefined, e), 201);
    assert.equal((await one(dispatchCustomers, ID('cu_e1'))).customerType, 'commercial');
});

test("a customer: its type one of the org's, none the list's Commercial or its first — a quote's customer too", async () => {
    refused(await call('dispatch-customers', 'POST', { id: ID('cu_no'), name: 'No', customerType: 'school' }), 'property type', 'customerType');
    assert.equal(await one(dispatchCustomers, ID('cu_no')), undefined, 'nothing written');
    const was = await one(dispatchCustomers, ID('cu'));
    refused(await call('dispatch-customers', 'PUT', { customerType: 'school', name: 'Changed' }, { id: ID('cu') }), 'property type', 'customerType');
    assert.deepEqual(await one(dispatchCustomers, ID('cu')), was, 'nothing written');
    ok(await call('dispatch-customers', 'PUT', { customerType: 'municipal', name: 'Renamed' }, { id: ID('cu') }));
    ok(await call('dispatch-customers', 'POST', { id: ID('cu_none'), name: 'None named' }), 201);
    assert.equal((await one(dispatchCustomers, ID('cu_none'))).customerType, 'farm', "A's list has no Commercial: its first");

    await db.insert(opportunities).values({ id: ID('d'), orgId: A, pipelineId: 'pipe_itest', opportunityName: 'Lists deal', account: 'Lists Quote Co', stage: 'Closed Won' });
    await db.insert(quotes).values({ id: ID('q'), orgId: A, opportunityId: ID('d'), quoteNumber: 'Q-9901', version: 1, name: 'Lists quote', status: 'Accepted', lineItems: [] });
    const made = await call('quote-to-job', 'POST', { quoteId: ID('q') });
    ok(made, 201);
    const [customer] = (await db.select().from(dispatchCustomers).where(eq(dispatchCustomers.orgId, A))).filter((c) => c.name === 'Lists Quote Co');
    assert.equal(customer?.customerType, 'farm');
});

test("a product: its type one of the org's, stored as the list spells it; the one it holds saves", async () => {
    refused(await call('products', 'POST', { id: ID('p_no'), name: 'No', productType: 'lease', listPrice: 5 }), 'product type', 'productType');
    assert.equal(await one(products, ID('p_no')), undefined, 'nothing written');
    const was = await one(products, ID('p'));
    refused(await call('products', 'PUT', { id: ID('p'), productType: 'lease', name: 'Changed' }), 'product type', 'productType');
    assert.deepEqual(await one(products, ID('p')), was, 'nothing written');
    ok(await call('products', 'PUT', { id: ID('p'), productType: 'gone', name: 'Renamed' }));
    assert.deepEqual([(await one(products, ID('p'))).name, (await one(products, ID('p'))).productType], ['Renamed', 'gone']);
    ok(await call('products', 'POST', { id: ID('p_old'), name: 'Older spelling', productType: 'one-time', listPrice: 5 }), 201);
    assert.equal((await one(products, ID('p_old'))).productType, 'one_time');
    ok(await call('products', 'PUT', { id: ID('p'), productType: 'rental' }));
    assert.equal((await one(products, ID('p'))).productType, 'rental');
});

test("org B's rows are as seeded", async () => {
    assert.deepEqual(await bRows(), bSeeded);
});
