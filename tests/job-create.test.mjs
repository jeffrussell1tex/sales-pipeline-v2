// tests/job-create.test.mjs
//
// New Job as one request (state §0.444; the batch plan's step 101). It was three — the customer, the address, then the job —
// and a job refused after the first two left a customer and an address no job uses; two of one new name at once made two
// customers. Now dispatch-jobs.mjs's create may name `newCustomer` and `newLocation`, stored with the job in one batch, all or
// none. This suite RUNS it, its ask, its edit, quote -> job and the two deletes on the gate engine's stand-in database, over a
// store that answers each statement by the ids and the org its own SQL names: a read or a write that lost its org answers, and
// changes, the other org's rows. What a real database does with two at once is tests/integration/job-create.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ask } from './gates/engine.mjs';
import { G, HANDLERS, A, storeOf, linksOf, call, post, put, askDeal, said, lost, isMark, ACC, CUS, DEAL, LOC, NEW, PLACE, B } from './helpers/dispatchStore.mjs';

test('JC1 — a job with a new customer and a new address: one batch — the lock, the customers as read, the job first of the inserts and plain, then the rest; each answered, numbered and audited — RUN', async () => {
    const r = await post({ newCustomer: { name: ' Beta Works ' }, newLocation: PLACE, status: 'scheduled' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.batches.length, 1);
    assert.deepEqual(r.batches[0].list.map((o) => `${o.kind} ${o.table}`.trim()), ['execute', 'execute', 'insert dispatch_jobs', 'insert dispatch_customers', 'insert dispatch_service_locations', 'insert dispatch_job_status_history', 'select dispatch_customers', 'select dispatch_service_locations', 'insert audit_log'],
        'REGRESSION: out of order — an account index met before the id already used, or a write outside the batch');
    const [lock, mark, job] = r.batches[0].list.map((o) => o.sql());
    assert.deepEqual([/pg_advisory_xact_lock\(hashtext\(/.test(lock.text), lock.params], [true, ['dispatchCustomers:org_a']]);
    assert.match(mark.text, /^select 1 \/ \(case when \(select md5\(string_agg\(jsonb_build_array\("dispatch_customers"\."id", "dispatch_customers"\."name", "dispatch_customers"\."account_id"\)::text, ',' order by "dispatch_customers"\."id"\)\) from "dispatch_customers" where "dispatch_customers"\."org_id" = \$1\) is not distinct from \$2::text then 1 else 0 end\)$/);
    assert.deepEqual(mark.params, ['org_a', 'as read']);
    assert.match(job.text, / returning /, 'REGRESSION: the job answered, audited and told to the customer is none');
    assert.ok(!/on conflict/.test(job.text), 'REGRESSION: an id already used writes the rest beside a job that wrote nothing');
    const first = (t) => r.ops.findIndex((o) => o.kind === 'select' && o.table === t && (o.fields?.mark || o.fields?.name));
    const read = r.ops[first('dispatch_customers')];
    assert.ok(read.fields.mark, 'the mark is read before the lists it guards');
    assert.deepEqual([/ from "dispatch_customers" where "dispatch_customers"\."org_id" = \$1$/.test(read.sql().text), read.sql().params], [true, ['org_a']], "REGRESSION: another org's change refuses this org's save");
    const [c] = r.given('dispatch_customers'), [l] = r.given('dispatch_service_locations'), [j] = r.given('dispatch_jobs'), [h] = r.given('dispatch_job_status_history');
    assert.deepEqual([c.name, c.accountId, c.orgId, /^dcust_/.test(c.id), /^CUST-0001$/.test(c.customerNumber)], ['Beta Works', null, 'org_a', true, true]);
    assert.deepEqual([l.address, l.name, l.city, l.state, l.zip, l.customerId, l.orgId, l.isDefault], ['9 Elm St', '9 Elm St', 'Reno', 'NV', '89501', c.id, 'org_a', true], "the made customer's first address is its default");
    assert.deepEqual([j.customerId, j.locationId, j.accountId, j.orgId, /^JOB-\d{4}-0001$/.test(j.jobNumber)], [c.id, l.id, null, 'org_a', true]);
    assert.deepEqual([h.jobId, h.fromStatus, h.toStatus, h.changedBy, h.note, h.orgId], ['j1', null, 'scheduled', 'user_me', 'Job created', 'org_a']);
    assert.deepEqual([r.body.job.id, r.body.customer.id, r.body.customer.name, r.body.location.id, r.body.customerCreated], ['j1', c.id, 'Beta Works', l.id, true]);
    const audits = r.given('audit_log');
    assert.deepEqual(audits.map((a) => [a.action, a.entityId, a.orgId]), [['dispatch_customer.created', c.id, 'org_a'], ['dispatch_location.created', c.id, 'org_a'], ['dispatch_job.created', 'j1', 'org_a']]);
    // Said with what it made (state §0.445), by the caller's name, over the numbers it took.
    assert.deepEqual(audits.map((a) => [a.userId, a.userName, a.detail]), [['user_me', 'Rea Rep', `${c.customerNumber} · commercial · with ${j.jobNumber}`], ['user_me', 'Rea Rep', '9 Elm St, Reno'], ['user_me', 'Rea Rep', 'scheduled']]);
    assert.equal(audits[2].entityName, `${j.jobNumber} · Tune-up`);
});

test('JC2 — a customer and an address the org has: each held and still there, nothing made but the job, audited alone; a new address of theirs is not their default — RUN', async () => {
    const tables = { dispatch_customers: [CUS('c1', 'Acme')], dispatch_service_locations: [LOC('l1', 'c1')] };
    const r = await post({ customerId: 'c1', locationId: 'l1' }, { tables });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const list = r.batches[0].list;
    assert.deepEqual(list.map((o) => `${o.kind} ${o.table}`.trim()), ['execute', 'execute', 'execute', 'execute', 'insert dispatch_jobs', 'insert dispatch_job_status_history', 'select dispatch_customers', 'select dispatch_service_locations', 'insert audit_log']);
    const sql = list.slice(0, 4).map((o) => o.sql());
    assert.match(sql[0].text, /from "dispatch_customers" where "dispatch_customers"\."id" = \$1 and "dispatch_customers"\."org_id" = \$2 for update$/);
    assert.match(sql[1].text, /exists \(select 1 from "dispatch_customers" where "dispatch_customers"\."id" = \$1 and "dispatch_customers"\."org_id" = \$2\) then 1 else 0 end\)$/);
    assert.match(sql[2].text, /from "dispatch_service_locations" where .* for update$/);
    assert.match(sql[3].text, /"dispatch_service_locations"\."org_id" = \$2 and "dispatch_service_locations"\."customer_id" = \$3\) then 1 else 0 end\)$/);
    assert.deepEqual(sql.map((s) => s.params), [['c1', 'org_a'], ['c1', 'org_a'], ['l1', 'org_a'], ['l1', 'org_a', 'c1']]);
    assert.deepEqual([r.body.customer.id, r.body.location.id, r.body.customerCreated, r.given('audit_log').map((a) => a.action)], ['c1', 'l1', false, ['dispatch_job.created']]);
    const added = await post({ customerId: 'c1', newLocation: PLACE }, { tables });
    assert.deepEqual([added.status, added.given('dispatch_service_locations')[0].isDefault, added.given('dispatch_customers')], [201, false, []], "REGRESSION: a customer's default address taken over by a job");
    assert.deepEqual(added.given('audit_log').map((a) => a.action), ['dispatch_location.created', 'dispatch_job.created']);
    const plain = await post({ customerId: 'c1' }, { tables });
    assert.deepEqual([plain.status, plain.body.location, plain.batches[0].list.length], [201, null, 6], 'no address: none held, none answered');
});

test('JC3 — THE GUARD: what a new part may not say — both or neither, a key it does not have, a value of another kind, a street with no city: a 400 naming it, nothing read of the customers, nothing written — RUN', async () => {
    const tables = { dispatch_customers: [CUS('c1', 'Acme')], dispatch_service_locations: [LOC('l1', 'c1')] };
    for (const [body, field, words] of [
        [{}, null, 'id, customerId, title required'],
        [{ customerId: 'c1', newCustomer: NEW }, 'newCustomer', 'A job names its customer or a new one, not both.'],
        [{ customerId: 'c1', locationId: 'l1', newLocation: PLACE }, 'newLocation', 'A job names its address or a new one, not both.'],
        [{ newCustomer: { ...NEW, customerNumber: 'CUST-9' } }, 'customerNumber', 'newCustomer has no customerNumber.'],
        [{ newCustomer: { ...NEW, id: 'c9' } }, 'id', 'newCustomer has no id.'],
        [{ newCustomer: { ...NEW, orgId: 'org_b' } }, 'orgId', 'newCustomer has no orgId.'],
        [{ customerId: 'c1', newLocation: { ...PLACE, isDefault: true } }, 'isDefault', 'newLocation has no isDefault.'],
        [{ newCustomer: 'Beta' }, 'newCustomer', 'newCustomer must be named values.'], [{ newCustomer: ['Beta'] }, 'newCustomer', 'newCustomer must be named values.'],
        [{ newCustomer: { name: 5 } }, 'name', 'newCustomer — name is not a value it can hold.'], [{ newCustomer: { ...NEW, forDeal: 'yes' } }, 'forDeal', 'newCustomer — forDeal is not a value it can hold.'],
        [{ newCustomer: { name: '  ' } }, 'name', 'Customer is required.'], [{ customerId: 'c1', newLocation: { city: 'Reno' } }, 'address', 'The job address is required.'],
        [{ customerId: 'c1', newLocation: { address: '9 Elm St', city: ' ' } }, 'city', 'City is required when a job address is entered.'],
    ]) {
        const r = await post(body, { tables });
        assert.deepEqual([...said(r), r.body.error], [400, field, [], words], `REGRESSION: ${JSON.stringify(body)}`);
        assert.equal(r.ops.filter((o) => o.table === 'dispatch_customers').length, 0);
    }
    // Text its column cannot hold: said for each of the three rows, nothing written.
    const long = 'x'.repeat(600);
    for (const body of [{ title: long, newCustomer: NEW }, { newCustomer: { name: long } }, { customerId: 'c1', newLocation: { ...PLACE, city: long } }]) {
        const r = await post(body, { tables });
        assert.deepEqual([r.status, r.wrote], [400, []], JSON.stringify(r.body));
    }
});

test("JC4 — an address is its customer's: another customer's, or another org's, refused on the create and on the edit that names it; one the job holds is not asked again — RUN", async () => {
    const tables = { dispatch_customers: [CUS('c1', 'Acme'), CUS('c2', 'Beta'), { ...CUS('c9', 'Theirs'), ...B }], dispatch_service_locations: [LOC('l1', 'c1'), LOC('l2', 'c2'), { ...LOC('l9', 'c9'), ...B }] };
    const words = 'That address is not one of this customer’s — pick one of theirs.';
    let r = await post({ customerId: 'c1', locationId: 'l2' }, { tables });
    assert.deepEqual([...said(r), r.body.error], [400, 'locationId', [], words], "REGRESSION: a job at another customer's address");
    r = await post({ customerId: 'c1', locationId: 'l9' }, { tables });
    assert.deepEqual(said(r), [404, 'locationId', []]);
    r = await post({ customerId: 'c9' }, { tables });
    assert.deepEqual(said(r), [404, 'customerId', []], "REGRESSION: another org's customer");
    r = await post({ newCustomer: NEW, locationId: 'l1' }, { tables });
    assert.deepEqual(said(r), [400, 'locationId', []], 'a customer being made has no address yet');
    const job = { id: 'j1', ...A, jobNumber: 'JOB-1', title: 'T', customerId: 'c1', locationId: 'l1', status: 'unscheduled', opportunityId: null };
    r = await put({ locationId: 'l2' }, { tables: { ...tables, dispatch_jobs: [job] } });
    assert.deepEqual([...said(r), r.body.error], [400, 'locationId', [], words]);
    r = await put({ customerId: 'c2', locationId: 'l2' }, { tables: { ...tables, dispatch_jobs: [job] } });
    assert.equal(r.status, 200, 'both moved together');
    r = await put({ locationId: 'l2', title: 'T2' }, { tables: { ...tables, dispatch_jobs: [{ ...job, locationId: 'l2' }] } });
    assert.equal(r.status, 200, 'one it holds: a job stored before this');
    r = await put({ locationId: null }, { tables: { ...tables, dispatch_jobs: [job] } });
    assert.equal(r.status, 200, 'taken off');
    // Deleted between the link's check and the one that asks whose it is: gone, not another customer's.
    const { rows } = storeOf(tables);
    let res, asks = 0;
    await ask(async (e, c) => (res = await HANDLERS['dispatch-jobs'](e, c)), 'dispatch-jobs', { method: 'POST', qs: {}, body: { id: 'j1', title: 'T', customerId: 'c1', locationId: 'l1' },
        rows: (op) => (op.kind === 'select' && op.table === 'dispatch_service_locations' && asks++ ? [] : rows(op)) }, 'Admin');
    assert.ok(asks > 1, 'asked twice');
    assert.deepEqual([res.statusCode, JSON.parse(res.body).field, G.ops.filter((o) => o.kind === 'batch').length], [404, 'locationId', 0], 'REGRESSION: a deleted address said to be another customer’s');
});

test('JC5 — who a typed name is, over the whole org: the one customer of it, the one account of it under its own name, else a new one; two are refused in words, naming no account the caller may not open — RUN', async () => {
    const accounts = [ACC('a1', 'Gamma Inc'), ACC('a2', 'Twin', { ownerId: 'usr_me' }), ACC('a3', 'Twin', { ownerId: 'usr_other' }), ACC('a4', 'Hidden Survivor', { ownerId: 'usr_other' }), ACC('a5', 'Old Name', { mergeArchived: true, mergedIntoId: 'a4' }), { ...ACC('a9', 'Beta Works'), ...B }];
    const tables = { accounts, dispatch_customers: [CUS('c1', 'Acme'), CUS('c2', 'Delta'), CUS('c3', 'DELTA.'), { ...CUS('c9', 'Beta Works'), ...B }] };
    const typed = (name, opts) => post({ newCustomer: { name } }, { tables, ...opts });
    let r = await typed('acme');
    assert.deepEqual([r.status, r.given('dispatch_jobs')[0].customerId, r.given('dispatch_customers'), r.body.customerCreated], [201, 'c1', [], false], 'REGRESSION: a second customer of one name');
    r = await typed('gamma inc');
    assert.deepEqual([r.given('dispatch_customers').map((c) => [c.name, c.accountId]), r.given('dispatch_jobs')[0].accountId], [[['Gamma Inc', 'a1']], 'a1'], 'the account of the name, in its own spelling, linked');
    const live = r.batches[0].list[2].sql();
    assert.match(live.text, /exists \(select 1 from "accounts" where "accounts"\."id" = \$1 and "accounts"\."org_id" = \$2\s+and "accounts"\."merge_archived" is not true\) then 1 else 0 end\)$/);
    assert.deepEqual(live.params, ['a1', 'org_a'], 'the account still live when the batch lands');
    r = await post({ newCustomer: { name: 'Linked' } }, { tables: { accounts, dispatch_customers: [CUS('c4', 'Linked', { accountId: 'a5' })] } });
    assert.deepEqual([r.given('dispatch_jobs')[0].customerId, r.given('dispatch_jobs')[0].accountId], ['c4', null], "REGRESSION: a merged-away account copied to a job");
    r = await typed('Beta Works');
    assert.deepEqual([r.status, r.body.customerCreated, r.given('dispatch_customers')[0].accountId], [201, true, null], "REGRESSION: another org's customer or account of the name");
    r = await typed('Delta');
    assert.deepEqual([r.status, r.body.customers.map((c) => c.id), r.wrote], [409, ['c2', 'c3'], []]);
    assert.equal(r.body.error, 'More than one dispatch customer is named “Delta” — “Delta” (CUST-c2), “DELTA.” (CUST-c3). Pick the one you mean from the list — each row names its number and account.');
    r = await typed('Twin');
    assert.deepEqual([r.status, r.body.accounts.map((a) => a.id)], [409, ['a2', 'a3']]);
    r = await typed('Twin', { role: 'User' });
    assert.deepEqual([r.status, r.body.accounts.map((a) => a.id), r.wrote], [409, ['a2'], []], "REGRESSION: another rep's account answered by id");
    r = await typed('Old Name');
    assert.ok(r.status === 409 && r.body.error.includes('Hidden Survivor'), r.body.error);
    r = await typed('Old Name', { role: 'User' });
    assert.deepEqual([r.status, r.body.error.includes('Hidden Survivor'), JSON.stringify(r.body).includes('a4')], [409, false, false], "REGRESSION: another rep's account named");
});

test('JC6 — a CRM account picked: live in this org, linked and copied to the job; one a customer stands for is refused naming them; one of another org or gone a 404 — RUN', async () => {
    const tables = { accounts: [ACC('a1', 'Gamma Inc'), ACC('a2', 'Held'), { ...ACC('a9', 'Theirs'), ...B }], dispatch_customers: [CUS('c1', 'Other name', { accountId: 'a2' })] };
    let r = await post({ newCustomer: { name: 'Gamma Plant', accountId: 'a1' }, accountId: 'gone' }, { tables });
    assert.deepEqual([r.status, r.given('dispatch_customers').map((c) => [c.name, c.accountId]), r.given('dispatch_jobs')[0].accountId], [201, [['Gamma Plant', 'a1']], 'a1'], 'the account is the made customer’s, never one the body names beside it');
    r = await post({ newCustomer: { name: 'Held', accountId: 'a2' } }, { tables });
    assert.deepEqual([...said(r), r.body.error], [409, 'accountId', [], 'That CRM account is already in Dispatch as “Other name” (CUST-c1) — add this site to it as a service location instead.']);
    for (const accountId of ['a9', 'gone']) assert.deepEqual(said(await post({ newCustomer: { name: 'X', accountId } }, { tables })), [404, 'accountId', []], accountId);
    r = await post({ newCustomer: { name: 'X', accountId: '' } }, { tables });
    assert.deepEqual([r.status, r.given('dispatch_customers')[0].accountId], [201, null], 'a blank account is no link');
});

test("JC7 — a won deal's customer (`forDeal`): the one that stands for it; else one named by its live account; two are the deal's hold, no account of its own quote -> job's refusal; a dead account reaches neither — RUN", async () => {
    const forDeal = (tables, body = {}) => post({ opportunityId: 'opp1', newCustomer: { name: 'Shown', forDeal: true }, ...body }, { tables });
    let r = await forDeal({ opportunities: [DEAL({ accountId: 'a1', account: 'Acme Corporation' })], accounts: [ACC('a1', 'Acme')], dispatch_customers: [CUS('c1', 'Acme')] });
    assert.deepEqual([r.status, r.given('dispatch_customers'), r.given('dispatch_jobs').map((j) => [j.customerId, j.accountId, j.opportunityId])], [201, [], [['c1', 'a1', 'opp1']]], "REGRESSION: a second customer beside the one of the account's own name");
    r = await forDeal({ opportunities: [DEAL({ accountId: 'a1', account: 'Acme Corporation' })], accounts: [ACC('a1', 'Acme')] });
    assert.deepEqual(r.given('dispatch_customers').map((c) => [c.name, c.accountId]), [['Acme', 'a1']], "named by its account, never the screen's text");
    r = await forDeal({ opportunities: [DEAL({ accountId: 'gone' })], accounts: [] });
    assert.deepEqual([r.given('dispatch_customers').map((c) => [c.name, c.accountId]), r.given('dispatch_jobs')[0].accountId], [[['Acme', null]], null], "REGRESSION: a deleted account's id stored");
    // A live account of the same name, made since: the customer the first press made is the next one's.
    const again = { opportunities: [DEAL({ accountId: 'gone' })], accounts: [ACC('a1', 'Acme')] };
    r = await forDeal(again);
    const [first] = r.given('dispatch_customers');
    r = await forDeal({ ...again, dispatch_customers: [{ ...CUS('x', 'x'), ...first }] }, { id: 'j2' });
    assert.deepEqual([r.status, r.body.customerCreated, r.given('dispatch_jobs')[0].customerId], [201, false, first.id], 'REGRESSION: one more customer of the name for each job');
    r = await forDeal({ opportunities: [DEAL()], dispatch_customers: [CUS('c1', 'Acme'), CUS('c2', 'ACME.')] });
    assert.deepEqual([r.status, r.body.code, r.body.customers.map((c) => c.id), r.wrote], [409, 'dealCustomers', ['c1', 'c2'], []]);
    r = await forDeal({ opportunities: [DEAL()], accounts: [ACC('a1', 'Acme'), ACC('a2', 'Acme')] });
    assert.deepEqual([r.status, r.body.code, r.body.accounts.map((a) => a.id), r.wrote], [409, undefined, ['a1', 'a2'], []]);
    // A deal two stand for holds a new customer too, however it is named (state §0.319) — and lets one of them by.
    const two = { opportunities: [DEAL()], dispatch_customers: [CUS('c1', 'Acme'), CUS('c2', 'ACME.'), CUS('c3', 'Zed')] };
    for (const name of ['Brand new', 'Zed']) { r = await post({ opportunityId: 'opp1', newCustomer: { name } }, { tables: two }); assert.deepEqual([r.status, r.body.code, r.wrote], [409, 'dealCustomers', []], `REGRESSION: ${name}`); }
    assert.equal((await post({ opportunityId: 'opp1', customerId: 'c2' }, { tables: two })).status, 201);
    // The deal left off (the server had refused the link): the name decides.
    r = await post({ newCustomer: { name: 'Shown', forDeal: true } }, { tables: two });
    assert.deepEqual([r.status, r.given('dispatch_customers')[0].name], [201, 'Shown']);
});

test("JC8 — a deal the caller may not read is one that is not there: on the create, the edit that names it, and the ask; their own answers — RUN", async () => {
    const deals = [DEAL(), DEAL({ id: 'theirs', ownerId: 'usr_other', salesRep: 'Olive Other' }), { ...DEAL({ id: 'orgb' }), ...B }];
    const tables = { opportunities: deals, dispatch_customers: [CUS('c1', 'Acme')], dispatch_jobs: [] };
    const job = { id: 'j1', ...A, jobNumber: 'JOB-1', title: 'T', customerId: 'c1', status: 'unscheduled', opportunityId: null };
    const words = (await post({ customerId: 'c1', opportunityId: 'nosuch' }, { tables })).body.error;
    for (const id of ['theirs', 'orgb']) {
        const r = await post({ customerId: 'c1', opportunityId: id }, { tables, role: 'User' });
        assert.deepEqual([...said(r), r.body.error], [404, 'opportunityId', [], words], `REGRESSION: ${id} on a create`);
        const p = await put({ opportunityId: id }, { tables: { ...tables, dispatch_jobs: [job] }, role: 'User' });
        assert.deepEqual([...said(p), p.body.error], [404, 'opportunityId', [], words], `REGRESSION: ${id} on an edit`);
        assert.deepEqual(await askDeal(id, { tables, role: 'User' }), { hold: null }, `REGRESSION: the ask says whose ${id} is`);
    }
    assert.equal((await post({ customerId: 'c1', opportunityId: 'opp1' }, { tables, role: 'User' })).status, 201);
    assert.equal((await post({ customerId: 'c1', opportunityId: 'theirs' }, { tables, role: 'Dispatcher' })).status, 201);
    const held = await put({ title: 'T2', opportunityId: 'theirs' }, { tables: { ...tables, dispatch_jobs: [{ ...job, opportunityId: 'theirs' }] }, role: 'User' });
    assert.equal(held.status, 200, 'the deal it holds is not asked again');
});

test("JC9 — the ask: the customer that stands for the deal; the name one would be made under — a hidden account's as the deal has it; or why none can be chosen — RUN", async () => {
    const deal = (d, more = {}, role) => askDeal('opp1', { tables: { opportunities: [DEAL(d)], ...more }, role });
    assert.deepEqual(await deal({}, { dispatch_customers: [CUS('c1', 'Acme')] }), { hold: null, deal: { customer: { id: 'c1', name: 'Acme', customerNumber: 'CUST-c1', accountId: null }, makes: null, refusal: null } });
    const hidden = { accounts: [ACC('a1', 'Acme Holdings Secret', { ownerId: 'usr_other' })] };
    assert.deepEqual(await deal({ accountId: 'a1' }, hidden), { hold: null, deal: { customer: null, makes: 'Acme Holdings Secret', refusal: null } });
    assert.deepEqual(await deal({ accountId: 'a1' }, hidden, 'User'), { hold: null, deal: { customer: null, makes: 'Acme', refusal: null } }, "REGRESSION: another rep's account named by the ask");
    // What the ask promises is what the create stores, for each who may press it.
    for (const [role, name] of [['Admin', 'Acme Holdings Secret'], ['User', 'Acme']]) {
        const made = await post({ opportunityId: 'opp1', newCustomer: { name: 'Shown', forDeal: true } }, { role, tables: { opportunities: [DEAL({ accountId: 'a1' })], ...hidden } });
        assert.deepEqual([made.status, made.body.customer.name, made.given('dispatch_customers')[0].accountId], [201, name, 'a1'], `REGRESSION: ${role} — the form promises one name and the save makes another`);
    }
    assert.deepEqual(await deal({ account: null }), { hold: null, deal: { customer: null, makes: 'Chiller', refusal: null } }, "no account: the deal's own name");
    const two = await deal({}, { dispatch_customers: [CUS('c1', 'Acme'), CUS('c2', 'ACME.')] });
    assert.deepEqual([two.hold.code, two.deal.refusal.customers.map((c) => c.id), /Pick the one you mean/.test(two.deal.refusal.error)], ['dealCustomers', ['c1', 'c2'], true]);
    const twins = await deal({}, { accounts: [ACC('a1', 'Acme'), ACC('a2', 'Acme')] });
    assert.deepEqual([twins.hold, twins.deal.refusal.accounts.map((a) => a.id)], [null, ['a1', 'a2']]);
});

test('JC10 — a create whose id the org holds: its job, its customer and its address as stored, before anything is asked; another org’s id the words alone, never tried again — RUN', async () => {
    const job = { id: 'j1', ...A, jobNumber: 'JOB-1', title: 'As stored', customerId: 'c1', locationId: 'l1', status: 'scheduled' };
    const tables = { dispatch_jobs: [job], dispatch_customers: [CUS('c1', 'Acme')], dispatch_service_locations: [LOC('l1', 'c1')] };
    const r = await post({ newCustomer: { name: 'Else' }, opportunityId: 'gone' }, { tables });
    assert.deepEqual([r.status, r.body.code, r.body.job.title, r.body.customer.name, r.body.location.id, r.wrote], [409, 'idInUse', 'As stored', 'Acme', 'l1', []]);
    const bare = await post({ customerId: 'c1' }, { tables: { dispatch_jobs: [{ ...job, locationId: null, customerId: 'gone' }] } });
    assert.deepEqual([bare.body.code, bare.body.customer, bare.body.location], ['idInUse', null, null]);
    const theirs = await post({ customerId: 'c1' }, { tables: { dispatch_jobs: [job], dispatch_customers: [{ ...CUS('c1', 'Theirs'), ...B }], dispatch_service_locations: [{ ...LOC('l1', 'c1'), ...B }] } });
    assert.deepEqual([theirs.body.code, theirs.body.customer, theirs.body.location], ['idInUse', null, null], "REGRESSION: another org's customer or address answered");
    // Another org's id: the key refuses the batch, one try.
    const other = await post({ newCustomer: NEW, newLocation: PLACE }, { tables: { dispatch_jobs: [{ ...job, ...B }] }, insert: (op) => op.table === 'dispatch_jobs' && lost('23505', 'dispatch_jobs_pkey') });
    assert.deepEqual([other.status, other.body, other.batches.length, other.stood('audit_log')], [409, { error: 'That job id is already in use.' }, 1, []], 'REGRESSION: retried as a number, or said as this org’s');
});

test('JC11 — two at once: the same create is answered with the job that landed, whatever refused it; a taken number is taken again; an account or the customers changed since are asked again once, then said — RUN', async () => {
    // The same create beside this one: the job is there when the batch is refused, by the id, the account or the claim.
    for (const [code, constraint] of [['23505', 'dispatch_jobs_pkey'], ['23505', 'dispatch_customers_org_account_uq'], ['22012']]) {
        const tables = { dispatch_jobs: [], accounts: [ACC('a1', 'Gamma')], dispatch_customers: [] };
        const r = await post({ newCustomer: { name: 'Gamma', accountId: 'a1' } }, { tables, insert: (op) => { if (op.table !== 'dispatch_jobs') return; tables.dispatch_jobs.push({ id: 'j1', ...A, title: 'Theirs', customerId: 'c7', jobNumber: 'JOB-7' }); tables.dispatch_customers.push(CUS('c7', 'Gamma', { accountId: 'a1' })); lost(code, constraint); } });
        assert.deepEqual([r.status, r.body.code, r.body.job?.title, r.body.customer?.id, r.batches.length, r.stood('audit_log')], [409, 'idInUse', 'Theirs', 'c7', 1, []], `REGRESSION: ${constraint || code}`);
    }
    // A number.
    let n = 0;
    let r = await post({ newCustomer: NEW }, { insert: (op) => op.table === 'dispatch_jobs' && n++ === 0 && lost('23505', 'dispatch_jobs_org_number_uq') });
    assert.deepEqual([r.status, r.batches.length, r.stood('audit_log').length], [201, 2, 2]);
    assert.ok(r.stood('audit_log')[1].entityName.startsWith(r.stood('dispatch_jobs')[0].jobNumber), 'REGRESSION: the audit names the number the first try lost');
    // A customer of the name made since: found, and taken — not a second, and not a refusal.
    let tables = { dispatch_customers: [] };
    r = await post({ newCustomer: NEW }, { tables, execute: (op, batch) => { if (batch === 1 && isMark(op)) { tables.dispatch_customers.push(CUS('c8', 'Beta Works')); lost('22012'); } } });
    assert.deepEqual([r.status, r.batches.length, r.body.customer.id, r.body.customerCreated, r.stood('audit_log').map((a) => a.action)], [201, 2, 'c8', false, ['dispatch_job.created']], 'REGRESSION: two customers of one new name');
    // …for a picked account too: the customer the other New Job made for it.
    tables = { accounts: [ACC('a1', 'Gamma')], dispatch_customers: [] };
    r = await post({ newCustomer: { name: 'Gamma', accountId: 'a1' } }, { tables, insert: (op) => { if (op.table === 'dispatch_customers' && !tables.dispatch_customers.length) { tables.dispatch_customers.push(CUS('c8', 'Gamma', { accountId: 'a1' })); lost('23505', 'dispatch_customers_org_account_uq'); } } });
    assert.deepEqual([r.status, r.batches.length, r.body.customer?.id, r.given('dispatch_jobs').at(-1).accountId], [201, 2, 'c8', 'a1']);
    // Refused twice: the words, never a third time.
    r = await post({ newCustomer: NEW }, { execute: (op) => isMark(op) && lost('22012') });
    assert.deepEqual([r.status, r.body.code, r.batches.length, r.stood('audit_log')], [409, 'stale', 2, []]);
    assert.equal(r.body.error, 'Dispatch’s customers, technicians or lists changed while this job was being saved. Nothing was saved — press Save again.');
    r = await post({ newCustomer: { name: 'Gamma', accountId: 'a1' } }, { tables: { accounts: [ACC('a1', 'Gamma')] }, insert: (op) => op.table === 'dispatch_customers' && lost('23505', 'dispatch_customers_org_account_uq') });
    assert.deepEqual([r.status, r.body.field, r.batches.length], [409, 'accountId', 2], 'the index twice: said, naming the account');
    // Anything else is the handler's 500, never a refusal in words.
    r = await post({ newCustomer: NEW }, { insert: (op) => op.table === 'dispatch_jobs' && lost('08006') });
    assert.deepEqual([r.status, r.batches.length], [500, 1]);
});

test('JC12 — the edit holds the job’s links as it judged them, whenever it names one; one moved since is judged once more, then said with the job — RUN', async () => {
    const job = { id: 'j1', ...A, jobNumber: 'JOB-1', title: 'T', customerId: 'c1', status: 'unscheduled', opportunityId: 'opp1' };
    const tables = { opportunities: [DEAL({ account: 'Zed' })], dispatch_customers: [CUS('c1', 'Acme'), CUS('c2', 'Beta')], dispatch_jobs: [job] };
    const r = await put({ customerId: 'c2' }, { tables });
    const update = (x) => x.ops.filter((o) => o.kind === 'update' && o.table === 'dispatch_jobs').map((o) => o.sql());
    assert.equal(r.status, 200, JSON.stringify(r.body));
    // Every link of the job, in one value (state §0.445; the deal and the customer alone before): a link the job held is never asked
    // again, and one dropped since by another member was written back.
    const LINKS = 'jsonb_build_array(' + ['customer_id', 'location_id', 'account_id', 'opportunity_id', 'assigned_tech_id', 'co_tech_ids', 'assigned_vehicle_id', 'assigned_equipment_ids', 'service_plan_id', 'follow_up_job_id', 'parent_job_id'].map((c) => `"dispatch_jobs"."${c}"`).join(', ') + ')::text = $';
    const holds = (x) => { const [w] = update(x), at = w.text.indexOf(LINKS); return at < 0 ? null : w.params[parseInt(w.text.slice(at + LINKS.length), 10) - 1]; };
    assert.equal(holds(r), linksOf(job), 'REGRESSION: a pair neither save judged is stored — as judged, not as sent');
    const crewed = { ...job, assignedTechId: 't1' };
    assert.equal(holds(await put({ title: 'T2', assignedTechId: 't1' }, { tables: { ...tables, dispatch_jobs: [crewed] } })), linksOf(crewed), 'REGRESSION: a link it holds, sent back, is written unasked');
    assert.equal(holds(await put({ title: 'T2' }, { tables })), null, 'a save naming none holds none');
    assert.match(update(await put({ title: 'T2' }, { tables }))[0].text, /from "dispatch_jobs" where \("dispatch_jobs"\."id" = \$\d+ and "dispatch_jobs"\."org_id" = \$\d+\) for update\)/, 'REGRESSION: a condition of no pair finds no job — every other save refused');
    // The write finds no row, twice: asked again once.
    const never = { ...tables };
    const rows = storeOf(never).rows;
    let res;
    await ask(async (e, c) => (res = await HANDLERS['dispatch-jobs'](e, c)), 'dispatch-jobs', { method: 'PUT', qs: { id: 'j1' }, body: { customerId: 'c2' }, rows: (op) => (op.kind === 'update' ? [] : rows(op)) }, 'Admin');
    const tries = G.ops.filter((o) => o.kind === 'update').length, body = JSON.parse(res.body);
    assert.deepEqual([res.statusCode, body.code, body.job.customerId, tries], [409, 'stale', 'c1', 2]);
});

test('JC13 — quote -> job: a customer it makes waits for the org’s others and links the job to a live account alone; one it takes is held; its refusal names no account the caller may not open — RUN', async () => {
    const quote = { id: 'q1', ...A, opportunityId: 'opp1', status: 'Accepted', quoteNumber: 'Q-1', version: 1, name: 'Chiller', lineItems: [] };
    const press = (tables, opts) => call('quote-to-job', { method: 'POST', body: { quoteId: 'q1' } }, { tables: { quotes: [quote], opportunities: [DEAL()], ...tables }, ...opts });
    let r = await press({});
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const texts = (x) => x.batches[0].list.filter((o) => o.kind === 'execute').map((o) => o.sql().text);
    assert.deepEqual([texts(r).length, /pg_advisory_xact_lock/.test(texts(r)[2]), /string_agg/.test(texts(r)[3])], [4, true, true], 'REGRESSION: two quotes of one new name make two customers');
    // The customer's own account, deleted since: the job links none (F11); live, it does.
    const dead = CUS('c1', 'Acme', { accountId: 'gone' });
    r = await press({ dispatch_customers: [dead] });
    assert.deepEqual([r.status, r.given('dispatch_jobs')[0].customerId, r.given('dispatch_jobs')[0].accountId], [201, 'c1', null], 'REGRESSION: a deleted account stored on a job');
    assert.deepEqual([texts(r).length, texts(r).slice(2).every((t) => t.includes('"dispatch_customers"."id"'))], [4, true], 'the customer it takes, held and there');
    r = await press({ opportunities: [DEAL({ account: 'Other text' })], dispatch_customers: [CUS('c1', 'Other text', { accountId: 'a1' })], accounts: [ACC('a1', 'Gamma')] });
    assert.deepEqual([r.given('dispatch_jobs')[0].customerId, r.given('dispatch_jobs')[0].accountId], ['c1', 'a1']);
    // One it makes is named as New Job names it: by the deal's live account, else its text, else the deal.
    const beta = { opportunities: [DEAL({ accountId: 'b' })], accounts: [ACC('a1', 'Acme'), ACC('b', 'Beta')] };
    r = await press(beta);
    assert.deepEqual(r.given('dispatch_customers').map((c) => [c.name, c.accountId]), [['Beta', 'b']], "REGRESSION: Beta's customer named “Acme”");
    r = await post({ opportunityId: 'opp1', newCustomer: { name: 'Shown', forDeal: true } }, { tables: beta });
    assert.deepEqual(r.given('dispatch_customers').map((c) => [c.name, c.accountId]), [['Beta', 'b']]);
    r = await press({ opportunities: [DEAL({ account: null, opportunityName: 'Pump deal' })] });
    assert.equal(r.given('dispatch_customers')[0].name, 'Pump deal', 'no account: the deal, before the quote');
    // The customers changed twice: said.
    r = await press({}, { execute: (op) => isMark(op) && lost('22012') });
    assert.deepEqual([r.status, r.body.code, r.batches.length, r.stood('audit_log')], [409, 'stale', 2, []]);
    const twins = [ACC('a2', 'Acme', { ownerId: 'usr_me' }), ACC('a3', 'Acme', { ownerId: 'usr_other' })];
    r = await press({ accounts: twins }, { role: 'User' });
    assert.deepEqual([r.status, r.body.accounts.map((a) => a.id), r.wrote], [409, ['a2'], []]);
});

test('JC14 — a customer made on its own waits behind the same lock; a customer or an address is deleted by a batch that holds it first, in its org — RUN', async () => {
    const made = await call('dispatch-customers', { method: 'POST', body: { id: 'c1', name: 'Beta Works' } });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    assert.deepEqual(made.batches[0].list.map((o) => `${o.kind} ${o.table}`.trim()), ['execute', 'insert dispatch_customers']);
    assert.deepEqual(made.batches[0].list[0].sql().params, ['dispatchCustomers:org_a'], 'REGRESSION: a customer made beside a job being made with one of its name');
    for (const [qs, table] of [[{ id: 'x1' }, 'dispatch_customers'], [{ id: 'x1', resource: 'locations' }, 'dispatch_service_locations']]) {
        const tables = { [table]: [{ id: 'x1', ...A, name: 'N', address: 'a', city: 'c', customerId: 'c1' }] };
        const r = await call('dispatch-customers', { method: 'DELETE', qs }, { tables });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const list = r.batches[0].list;
        assert.deepEqual(list.map((o) => `${o.kind} ${o.table}`.trim()), ['execute', `delete ${table}`], 'REGRESSION: a job made on it at that moment names no one');
        assert.deepEqual([/for update$/.test(list[0].sql().text), list[0].sql().params], [true, ['x1', 'org_a']]);
        assert.match(list[1].sql().text, /not exists/);
    }
});

test('JC15 — an address the customer has on file is that one: no second row, no “created” said of it, held as it was read; one of another customer’s or another org’s is not theirs; a ZIP typed over one with none makes a row — RUN', async () => {
    const own = LOC('l1', 'c1', { address: '9 Elm St', city: 'Reno', state: 'NV', zip: '89501', gateCode: '7' });
    const at = (locations, typed = { address: '9 ELM st', city: 'reno' }) => post({ customerId: 'c1', newLocation: typed }, { tables: { dispatch_customers: [CUS('c1', 'Acme')], dispatch_service_locations: locations } });
    const r = await at([own]);
    assert.deepEqual([r.status, r.given('dispatch_jobs')[0].locationId, r.given('dispatch_service_locations'), r.body.location.id, r.body.location.gateCode, r.given('audit_log').map((a) => a.action)], [201, 'l1', [], 'l1', '7', ['dispatch_job.created']], 'REGRESSION: a second copy of the address, each job');
    const held = r.batches[0].list[3].sql();
    assert.deepEqual(['l1', 'org_a', 'c1', '9 Elm St', 'Reno', 'NV', '89501'].filter((v) => !held.params.includes(v)), [], 'REGRESSION: put right that moment, the job goes to another street');
    for (const locations of [[LOC('l2', 'c2', PLACE)], [{ ...LOC('l3', 'c1', PLACE), ...B }], [{ ...own, zip: null }]]) assert.equal((await at(locations, PLACE)).given('dispatch_service_locations').length, 1);
});

test('JC16 — who made it is said with it or it is not made: an audit row that fails undoes the job, its customer and its address, and a job made from a quote — RUN', async () => {
    const insert = (op) => op.table === 'audit_log' && lost('23514');
    const r = await post({ newCustomer: NEW, newLocation: PLACE }, { insert });
    assert.deepEqual([r.status, ...['dispatch_jobs', 'dispatch_customers', 'dispatch_service_locations', 'dispatch_job_status_history', 'audit_log'].map((t) => r.stood(t).length)], [500, 0, 0, 0, 0, 0], 'REGRESSION: a job stands that nobody was said to have made');
    const quote = { id: 'q1', ...A, quoteNumber: 'Q-1', version: 1, name: 'Chiller', status: 'Accepted', opportunityId: 'opp1', lineItems: [] };
    const press = (opts) => call('quote-to-job', { method: 'POST', body: { quoteId: 'q1' } }, { tables: { quotes: [quote], opportunities: [DEAL()] }, ...opts });
    const q = await press({ insert });
    assert.deepEqual([q.status, q.stood('dispatch_jobs'), q.stood('dispatch_customers')], [500, [], []]);
    const made = await press();
    assert.deepEqual([made.status, made.batches[0].list.at(-1).table, made.given('audit_log').map((a) => [a.action, a.orgId, a.userName])], [201, 'audit_log', [['dispatch_customer.created', 'org_a', 'Rea Rep'], ['dispatch_job.created_from_quote', 'org_a', 'Rea Rep']]]);
    assert.deepEqual([made.body.job.id, made.body.customerCreated], [made.given('dispatch_jobs')[0].id, true], 'REGRESSION: the customer it made answered as the job');
    // Named by the number it took: the try that lost its number said another.
    let tries = 0;
    const again = await press({ insert: (op) => { if (op.table === 'dispatch_jobs' && !tries++) lost('23505', 'dispatch_jobs_org_id_job_number_idx'); } });
    assert.ok(again.stood('audit_log').at(-1).entityName.startsWith(again.stood('dispatch_jobs')[0].jobNumber));
});
