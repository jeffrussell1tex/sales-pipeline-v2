// tests/job-deal.test.mjs
//
// A job for a won deal two customers stand for names one of them (state §0.319; OPEN_ITEMS §4.4 — Jeff, 1 Dec: "Check
// job saves on the server", "Pick one of them"). quote -> job refuses such a deal outright; a job saved by hand names its
// customer, and saves only naming one of the deal's (customerForDeal's 'many', by its account or its name) — a new or
// unrelated customer refused on New Job's Save before any customer is made, and on the server. This suite runs the rule
// (src/utils/dispatchCustomer.js jobDealCustomer, jobDealWords) and RUNS dispatch-jobs.mjs's create and edit on the gate
// engine's stand-in database (tests/gates/engine.mjs). What it does to real rows runs in
// tests/integration/dispatch-customer.itest.mjs (J1, J2); New Job's Save in tests/dispatch-customer.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ask, load, ROOT } from './gates/engine.mjs';
import { jobDealCustomer, jobDealWords, customerForDeal } from '../src/utils/dispatchCustomer.js';

const G = globalThis.__gates;
G.sql = true;
const handler = await load('dispatch-jobs');
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const run = async (r, role = 'Admin') => {
    let res;
    const x = await ask(async (e, c) => (res = await handler(e, c)), 'dispatch-jobs', r, role);
    let body = null;
    try { body = JSON.parse(res?.body); } catch { /* none */ }
    return { ...x, status: res?.statusCode, body, ops: [...G.ops] };
};

const TWINS = [{ id: 'c1', name: 'Acme', customerNumber: 'CUST-0001', accountId: null }, { id: 'c2', name: 'ACME.', customerNumber: 'CUST-0002', accountId: null }];
const OTHER = { id: 'c3', name: 'Other Co', customerNumber: 'CUST-0003', accountId: null };
const WORDS = 'More than one dispatch customer stands for this deal — “Acme” (CUST-0001), “ACME.” (CUST-0002). Pick one of them for the job.';

test('§0.319 the rule: a deal two customers stand for (by its account or its name) holds the job to one of them; one customer, none, twin accounts or a merged-away name hold none', () => {
    const many = { refusal: 'many', by: 'name', matches: TWINS };
    assert.equal(jobDealCustomer(many, 'c1'), null, 'one of them');
    assert.equal(jobDealCustomer(many, 'c2'), null);
    for (const id of ['c3', '', null, undefined]) assert.deepEqual(jobDealCustomer(many, id), { error: WORDS, code: 'dealCustomers', customers: [{ id: 'c1', name: 'Acme', customerNumber: 'CUST-0001', accountId: null }, { id: 'c2', name: 'ACME.', customerNumber: 'CUST-0002', accountId: null }] }, String(id));
    assert.deepEqual(jobDealCustomer({ refusal: 'many', by: 'account', matches: TWINS }, 'c3').code, 'dealCustomers', 'by its account too (data from before the index)');
    assert.equal(jobDealCustomer({ refusal: 'many', of: 'account', matches: [{ id: 'a1' }, { id: 'a2' }] }, 'c3'), null, 'twin accounts: answered by an account pick');
    assert.equal(jobDealCustomer({ refusal: 'merged', matches: [] }, 'c3'), null, 'a merged-away name: answered by an account pick');
    assert.equal(jobDealCustomer({ customer: TWINS[0], how: 'account' }, 'c3'), null, 'one customer: any the job names');
    assert.equal(jobDealCustomer({ how: 'none' }, 'c3'), null, 'none');
    assert.equal(jobDealCustomer(null, 'c3'), null);
    assert.deepEqual(jobDealCustomer({ refusal: 'many', matches: [{ id: 'c9', name: 'X' }] }, 'c3').customers, [{ id: 'c9', name: 'X', customerNumber: null, accountId: null }], 'no number, no account: null');
    assert.deepEqual(jobDealCustomer({ refusal: 'many', matches: [{ id: 'c9', name: 'X', accountId: 'acc_1', orgId: 'o' }] }, 'c3').customers, [{ id: 'c9', name: 'X', customerNumber: null, accountId: 'acc_1' }], 'its account carried (a pick of one the screen lacks keeps the job\'s link); nothing else');
    assert.equal(jobDealWords({ matches: [{ name: ' A ', customerNumber: 'CUST-1' }, { name: 'B' }] }), 'More than one dispatch customer stands for this deal — “A” (CUST-1), “B”. Pick one of them for the job.');
    // the real rule's 'many' by name, as the server reads it
    assert.equal(jobDealCustomer(customerForDeal([...TWINS, OTHER], { id: 'opp_1', account: 'Acme', accountId: null }, []), 'c3').error, WORDS);
});

const DEAL = { id: 'opp_1', orgId: 'org_a', account: 'Acme', accountId: null, opportunityName: 'Acme deal', stage: 'Closed Won' };
const rows = ({ customers = [...TWINS, OTHER], job } = {}) => (op) => {
    if (op.table === 'settings') return [{ extra: { dispatchEnabled: true } }];
    if (op.table === 'opportunities') return [DEAL];
    if (op.table === 'dispatch_customers') return customers.map((c) => ({ ...c, orgId: 'org_a' }));
    if (op.table === 'accounts') return [];
    if (op.table === 'dispatch_technicians') return [{ id: 't1', orgId: 'org_a', userId: 'user_me', name: 'Tech' }];   // a Technician's own row
    if (op.table === 'dispatch_jobs') {
        const made = { id: 'j1', orgId: 'org_a', jobNumber: 'JOB-1', customerId: 'c1', title: 'T', status: 'unscheduled', opportunityId: 'opp_1' };
        if (op.kind === 'select') return job ? [job] : G.ops.some((o) => o.kind === 'insert' && o.table === 'dispatch_jobs') ? [made] : [];   // read again after it is made (state §0.445)
        return [made];
    }
    return [];
};
const reads = (r, table) => r.ops.filter((o) => o.kind === 'select' && o.table === table);

test('§0.319 the job create: naming neither of the deal\'s customers — 409 code dealCustomers, both named, nothing written; one of them saves; no deal, no reads of its customers — RUN', async () => {
    const no = await run({ method: 'POST', qs: {}, body: { id: 'j1', customerId: 'c3', title: 'T', opportunityId: 'opp_1' }, rows: rows() });
    assert.deepEqual([no.status, no.body.error, no.body.code, no.body.customers.map((c) => c.id)], [409, WORDS, 'dealCustomers', ['c1', 'c2']], JSON.stringify(no.body));
    assert.equal(no.ops.filter((o) => o.kind === 'insert' && o.table === 'dispatch_jobs').length, 0, 'nothing written');
    // the deal's reads, each in this org
    const [deal] = reads(no, 'opportunities').slice(-1);
    assert.match(deal.sql().text, /where \("opportunities"\."id" = \$1 and "opportunities"\."org_id" = \$2\)/);
    assert.match(reads(no, 'accounts')[0].sql().text, /where "accounts"\."org_id" = \$1$/);
    assert.ok(reads(no, 'dispatch_customers').some((o) => /where "dispatch_customers"\."org_id" = \$1$/.test(o.sql().text)), 'the org\'s customers');
    const yes = await run({ method: 'POST', qs: {}, body: { id: 'j1', customerId: 'c2', title: 'T', opportunityId: 'opp_1' }, rows: rows() });
    assert.equal(yes.status, 201, JSON.stringify(yes.body));
    const none = await run({ method: 'POST', qs: {}, body: { id: 'j1', customerId: 'c3', title: 'T' }, rows: rows() });
    assert.equal(none.status, 201, JSON.stringify(none.body));
    assert.deepEqual([reads(none, 'opportunities').length, reads(none, 'accounts').length], [0, 0], 'no deal: none of its reads');
    // the gate: a Sales Rep where reps are not let in is refused before it
    assert.equal((await run({ method: 'POST', qs: {}, body: { id: 'j1', customerId: 'c3', title: 'T', opportunityId: 'opp_1' }, rows: rows() }, 'User')).status, 403);
});

test('§0.319 the job edit: its customer or its deal named anew, not one of the deal\'s — 409, nothing written; what it holds never asked again; other fields save — RUN', async () => {
    const JOB = { id: 'j1', orgId: 'org_a', jobNumber: 'JOB-1', customerId: 'c1', title: 'T', status: 'unscheduled', opportunityId: 'opp_1', updatedAt: new Date() };
    const put = (body, job = JOB) => run({ method: 'PUT', qs: { id: 'j1' }, body, rows: rows({ job }) });
    let r = await put({ customerId: 'c3' });
    assert.deepEqual([r.status, r.body.code], [409, 'dealCustomers'], JSON.stringify(r.body));
    assert.equal(r.ops.filter((o) => o.kind === 'update' && o.table === 'dispatch_jobs').length, 0, 'nothing written');
    r = await put({ opportunityId: 'opp_1' }, { ...JOB, opportunityId: null, customerId: 'c3' });
    assert.deepEqual([r.status, r.body.code], [409, 'dealCustomers'], 'a deal named anew over a customer not its');
    r = await put({ opportunityId: 'opp_1' }, { ...JOB, opportunityId: null, customerId: 'c1' });
    assert.equal(r.status, 200, 'REGRESSION (the second review): a deal named anew over one of its customers — the stored customer read');
    r = await put({ customerId: 'c2' });
    assert.equal(r.status, 200, 'the other of them');
    r = await put({ title: 'T2' }, { ...JOB, customerId: 'c3' });
    assert.equal(r.status, 200, 'neither named anew: never asked again (a job stored before §0.319)');
    assert.equal(reads(r, 'accounts').length, 0, 'no reads of the deal\'s customers');
    r = await put({ customerId: 'c1' });
    assert.deepEqual([r.status, reads(r, 'accounts').length], [200, 0], 'the customer it holds: not anew');
});

test('§0.319 the ask: New Job reads the hold of the deal on its form — the deal\'s customers and the words a job naming neither meets, or none; read-only, in this org; a Technician makes no job — RUN', async () => {
    const get = (role = 'Admin', customers) => run({ method: 'GET', qs: { dealCustomers: 'opp_1' }, rows: rows({ customers }) }, role);
    let r = await get();
    assert.deepEqual([r.status, r.body], [200, { hold: { error: WORDS, code: 'dealCustomers', customers: [{ id: 'c1', name: 'Acme', customerNumber: 'CUST-0001', accountId: null }, { id: 'c2', name: 'ACME.', customerNumber: 'CUST-0002', accountId: null }] },
        // Since §0.444 what New Job's form shows beside it: the one customer, the name one would be made under, or why neither.
        deal: { customer: null, makes: null, refusal: { error: 'More than one dispatch customer is named “Acme” — “Acme” (CUST-0001), “ACME.” (CUST-0002). Pick the one you mean from the list.', customers: TWINS.map(({ id, name, customerNumber }) => ({ id, name, customerNumber })) } } }]);
    assert.equal(r.ops.filter((o) => o.kind !== 'select').length, 0, 'nothing written');
    assert.match(reads(r, 'opportunities').slice(-1)[0].sql().text, /where \("opportunities"\."id" = \$1 and "opportunities"\."org_id" = \$2\)/);
    r = await get('Admin', [TWINS[0], OTHER]);
    assert.deepEqual([r.status, r.body], [200, { hold: null, deal: { customer: { id: 'c1', name: 'Acme', customerNumber: 'CUST-0001', accountId: null }, makes: null, refusal: null } }], 'one customer stands for it: no hold');
    r = await run({ method: 'GET', qs: { dealCustomers: 'opp_1' }, rows: (op) => (op.table === 'opportunities' ? [] : rows()(op)) });
    assert.deepEqual([r.status, r.body], [200, { hold: null }], 'no such deal in this org: no hold (the create\'s link check refuses it)');
    assert.deepEqual([(await get('Technician')).status, (await get('Technician')).body.error], [403, 'Technicians cannot create or delete jobs.']);
    assert.equal((await get('User')).status, 403, 'a Sales Rep where reps are not let in');
});

test('§0.319 the source: the create asks after its links, before its insert; the edit only when the deal or customer is named anew; the helper reads every account of the org', () => {
    const j = read('netlify/functions/dispatch-jobs.mjs');
    const p0 = j.indexOf("        if (event.httpMethod === 'POST') {\n"), p1 = j.indexOf('stored = await withNumberRetry(', p0);   // moved in §0.444
    assert.ok(p0 > 0 && p1 > p0, 'the job create, its own anchors (the second review: the slice ran to the end of the file)');
    const post = j.slice(p0, p1);
    assert.ok(!post.includes('const dealAnew'), 'the create alone');
    const LINKS = 'const linked = await checkLinks(JOB_LINKS, data, null, orgId);';
    const ASK = 'const dealRefused = whose ? jobDealCustomer(whose.found, data.customerId) : null;';   // moved in §0.444: the deal read once, by the same reader
    assert.ok(post.includes(LINKS) && post.includes(ASK) && post.indexOf(LINKS) < post.indexOf(ASK), 'after the links');
    assert.ok(post.includes('            const whose = data.opportunityId ? await customerOfDealId(orgId, data.opportunityId) : null;\n'), 'only a job naming a deal');
    assert.ok(j.includes("            if (dealRefused) return { statusCode: 409, headers, body: JSON.stringify(dealRefused) };\n"), 'a 409 — never a 404 a screen drops a copied deal over');
    assert.ok(j.includes("            const dealAnew = 'opportunityId' in data && data.opportunityId !== current.opportunityId;\n            const customerAnew = 'customerId' in data && data.customerId !== current.customerId;\n") && j.includes("            if (dealAnew || customerAnew) {\n"), 'the edit: named anew');
    const h = read('netlify/functions/_jobDeal.mjs');
    assert.ok(h.includes('.from(accounts).where(eq(accounts.orgId, orgId));'), 'every account of the org, as quote -> job reads them');
    assert.ok(h.includes('const found = customerForDeal(lists.customers, opp, lists.accounts);') && h.includes('return whose ? jobDealCustomer(whose.found, customerId) : null;'));
    const g = j.indexOf("        if (event.httpMethod === 'GET' && params.dealCustomers) {\n");
    assert.ok(g > 0 && g < j.indexOf('        // LINE ITEMS sub-resource'), 'the ask: before every other branch');
    assert.ok(j.includes("            if (tech) return { statusCode: 403, headers, body: JSON.stringify({ error: 'Technicians cannot create or delete jobs.' }) };\n"));
    const d = read('src/Tabs/DispatchTab.jsx');
    // Moved in §0.444: Save asks nothing before it — the job, with the customer it would make, is one request, refused whole by this
    // rule (tests/job-create.test.mjs); the form shows the hold it answers (tests/dispatch-board.test.mjs DB19, DB21).
    const SAVE = d.slice(d.indexOf('    const handleSaveNewJob = async () => {'), d.indexOf('    const filteredTechs = useMemo('));
    assert.ok(SAVE.length > 500 && SAVE.split('dbFetch(').length === 2 && SAVE.includes("dbFetch('/.netlify/functions/dispatch-jobs', { method: 'POST'") && SAVE.includes("refused?.code === 'dealCustomers'"),
        'New Job makes a customer apart from its job, or drops the hold its Save is answered with');
    assert.ok(!d.includes('dealHolds'), 'no longer the placeholder\'s alone, nor the screen\'s own lists');
});
