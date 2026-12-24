// tests/create-inputs.test.mjs — THE GUARD for what a create or an edit takes from its body (state §0.419; guide §18b233;
// OPEN_ITEMS §1; PLAN step 71): an id that is an id, and values their columns hold — each refused in words, naming the
// field, before anything is written. A phone number of 60 characters, a price of ten billion and a crew of 2.5 were each a
// 500 with no reason, from any form that sets no limit of its own.
//   FIT     misfitOf, at each column's own edge
//   IDS     isRecordId, and every id a function asks for asked by it (a scan)
//   GUARD   every create and edit, run over the fakes: each column of the table it writes sent one value it cannot hold —
//           none is written, and none is a 500
//   BULK    the imports: a row that does not fit is that row's own refusal on a create, the batch's on an Overwrite
//   HELD    a create over an id already there: a document's, a job's line item's
// Run with plain `node --test` (the engine strips the schema's types itself).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { load, ask } from './gates/engine.mjs';
const schema = await import('../db/schema.ts');
const { misfitOf, fieldLabel } = await import('../src/utils/columnFit.js');
const { isRecordId, unsavableRequest } = await import('../netlify/functions/_inputs.mjs');
const { withoutNul } = await import('../src/utils/columnFit.js');
const { cleanIntake } = await import('../src/utils/webToLead.js');
const G = globalThis.__gates;
const colsOf = (t) => t[Symbol.for('drizzle:Columns')], nameOf = (t) => t[Symbol.for('drizzle:Name')];

// ── FIT ──────────────────────────────────────────────────────────────────────
const T = { col: (columnType, more = {}) => ({ columnType, ...more }) };
const table = (cols) => ({ [Symbol.for('drizzle:Columns')]: cols });
const TABLE = table({
    contactPhone: T.col('PgVarchar', { length: 5 }), name: T.col('PgVarchar', { length: 5, notNull: true }), notes: T.col('PgText'),
    listPrice: T.col('PgNumeric', { precision: 5, scale: 2 }), crewSize: T.col('PgInteger'), active: T.col('PgBoolean'), endedAt: T.col('PgTimestamp'), extra: T.col('PgJsonb'),
});
const said = (values) => misfitOf(TABLE, values)?.error ?? null;

test('FIT: text at its column\'s length is taken, one past it refused in words — a character a code point, an emoji one', () => {
    assert.equal(said({ contactPhone: '12345' }), null);
    assert.deepEqual(misfitOf(TABLE, { contactPhone: '123456' }), { error: 'Contact phone can be at most 5 characters.', field: 'contactPhone' });
    assert.equal(said({ contactPhone: '🙂🙂🙂🙂🙂' }), null, 'five characters, ten UTF-16 units');
    assert.equal(said({ contactPhone: '12345   ' }), null, 'REGRESSION: a year pasted with a space after it refused — the column cuts those itself');
    for (const v of ['12345\t', '123456 ', ' 12345']) assert.equal(said({ contactPhone: v }), 'Contact phone can be at most 5 characters.', JSON.stringify(v));
    assert.equal(said({ contactPhone: 123456 }), 'Contact phone can be at most 5 characters.', 'a number is stored as its text');
    assert.equal(said({ notes: 'x'.repeat(100000) }), null, 'a text column has no length');
    assert.equal(said({ notes: 'a\0b' }), 'Notes has a character that cannot be saved.');
    assert.equal(said({ notes: ['a'] }), 'Notes must be text.');
    assert.equal(said({ notes: { a: 1 } }), 'Notes must be text.');
});

test('FIT: a number to its column\'s edge — rounded to its places as the column rounds it; none that is no number', () => {
    for (const v of [999.99, '999.99', 999.994, -999.99, 0, '0', ' 12.5 ', '.5', '1e2']) assert.equal(said({ listPrice: v }), null, String(v));
    for (const v of [1000, '1000', 999.995, 999.996]) assert.equal(said({ listPrice: v }), 'List price can be at most 999.99.', String(v));
    assert.equal(said({ listPrice: -1000 }), 'List price can be no less than -999.99.');
    for (const v of ['NaN', 'abc', '', ' ', '12abc', '1,000', NaN, Infinity, true, {}, [5]]) assert.equal(said({ listPrice: v }), 'List price must be a number.', JSON.stringify(v));
    for (const v of [2, '2', 2147483647, -2147483647]) assert.equal(said({ crewSize: v }), null, String(v));
    for (const v of [2.5, '2.5', '2.0', 'two', '', '1e3']) assert.equal(said({ crewSize: v }), 'Crew size must be a whole number.', JSON.stringify(v));
    assert.equal(said({ crewSize: 2147483648 }), 'Crew size can be at most 2,147,483,647.');
});

test('FIT: an on/off is one of the two, a date a date, a required value never none; what the write does not name is not asked', () => {
    assert.equal(said({ active: false }), null);
    for (const v of ['false', 0, 'yes']) assert.equal(said({ active: v }), 'Active must be true or false.', JSON.stringify(v));
    assert.equal(said({ endedAt: new Date('nonsense') }), 'Ended at is not a date.');
    assert.equal(said({ endedAt: new Date() }), null);
    assert.equal(said({ name: null }), 'Name cannot be blank.');
    assert.equal(said({ contactPhone: null, name: undefined, nothing: 'x'.repeat(99), extra: { a: [1] }, constructor: 'a word', toString: ['a'] }), null, 'a key no column has — the object\'s own names too');
    assert.equal(said({ contactPhone: { queryChunks: [] } }), null, 'a value its own SQL works out');
    assert.equal(misfitOf(TABLE, null), null);
    assert.equal(misfitOf({}, { a: 1 }), null);
});

test('FIT: a field is named as a member reads it', () => {
    assert.deepEqual(['contactPhone', 'arr', 'estimatedARR', 'zip', 'customerPoNumber', 'address2', 'name'].map(fieldLabel),
        ['Contact phone', 'ARR', 'ARR', 'ZIP code', 'Customer PO number', 'Address line 2', 'Name']);
});

// ── IDS ──────────────────────────────────────────────────────────────────────
test('IDS: an id is text — not blank, no control character, 255 at most', () => {
    for (const id of ['x1', 'dmg_9-8', 'a b', 'x'.repeat(255)]) assert.equal(isRecordId(id), true, id.slice(0, 9));
    for (const id of [undefined, null, '', ' ', 5, true, {}, [], ['doc_a'], 'a\0', 'a\n', 'x'.repeat(256)]) assert.equal(isRecordId(id), false, JSON.stringify(id));
});

test('THE GUARD: every id a create or an edit asks of its body is asked by isRecordId (documents\' own key: isDocId)', () => {
    const DIR = new URL('../netlify/functions/', import.meta.url);
    const loose = [];
    let asked = 0;
    for (const f of readdirSync(DIR).filter((n) => n.endsWith('.mjs') && n !== '_inputs.mjs')) {
        const src = readFileSync(new URL(f, DIR), 'utf8').split(/\r?\n/).filter((l) => !l.trim().startsWith('//')).join('\n');
        asked += (src.match(/\bis(Record|Doc)Id\(/g) || []).length;
        for (const m of src.matchAll(/!\s*(?:data|d|body|row)\??\.id\b|typeof (?:data|d|body)\??\.id\b/g)) loose.push(`${f}: ${src.slice(m.index, m.index + 60).split('\n')[0]}`);
    }
    assert.deepEqual(loose, [], 'a new id check of its own — a number or a list passed `!data.id`, and was stored as its text');
    assert.ok(asked >= 40, `the ids asked (${asked})`);
});

// ── DOOR ─────────────────────────────────────────────────────────────────────
test('DOOR: a request holding a NUL anywhere is refused in words by the sign-in check, before any read — named by its field; text that only spells one is not', () => {
    const at = (body, qs) => unsavableRequest({ body: typeof body === 'string' ? body : JSON.stringify(body), queryStringParameters: qs });
    assert.deepEqual(at({ id: 'x1', contactPhone: 'a\0b' }), { error: 'Contact phone has a character that cannot be saved.', status: 400 });
    assert.deepEqual(at({ id: 'x1', extra: { tags: [{ a: 'a\0' }] } })?.error, 'Extra has a character that cannot be saved.');
    for (const e of [at([{ id: 'x1', name: '\0' }]), at({ id: 'x1' }, { q: 'a\0' }), at('{"a": \0'), at('"\0"')]) assert.deepEqual(e, { error: 'Something in this request has a character that cannot be saved.', status: 400 });
    const spelt = String.fromCharCode(92) + 'u0000';
    for (const fine of [{ name: spelt }, { name: `C:${spelt}` }, { name: `"${spelt}"` }, { name: 'u0000' }, {}, 'not json', '']) assert.equal(at(fine), null, JSON.stringify(fine));
    for (const e of [undefined, {}, { body: null, queryStringParameters: null }]) assert.equal(unsavableRequest(e), null);
    const auth = readFileSync(new URL('../netlify/functions/auth.mjs', import.meta.url), 'utf8');
    assert.ok(auth.includes('return auth.error ? auth : oldPageRefusal(event) || unsavableRequest(event) || auth;'), 'asked of every signed-in request, and of no other');
});

test('DOOR: what comes from outside is stored without its NULs — nobody is there to be told', () => {
    assert.deepEqual([withoutNul('a\0b\0'), withoutNul(['a\0', 5]), withoutNul(null), withoutNul(7)], ['ab', ['a', 5], null, 7]);
    const lead = cleanIntake({ firstName: 'L\0u', email: 'lu@co.test', message: 'Hi\0' }).lead;
    assert.deepEqual([lead.firstName, lead.notes], ['Lu', 'Hi']);
    assert.ok(readFileSync(new URL('../netlify/functions/email-inbound.mjs', import.meta.url), 'utf8').includes('.values(Object.fromEntries(Object.entries(activity).map(([k, v]) => [k, withoutNul(v)])))'));
    const DIR = new URL('../netlify/functions/', import.meta.url);
    const open = readdirSync(DIR).filter((n) => n.endsWith('.mjs') && !n.startsWith('_')).filter((n) => { const s = readFileSync(new URL(n, DIR), 'utf8'); return s.includes('event.body') && !s.includes('verifyAuth('); });
    assert.deepEqual(open, OPEN, 'a request that signs nobody in passes no door: say here how its text is held');
});

// ── THE GUARD ────────────────────────────────────────────────────────────────
const ME = { id: 'usr_me', orgId: 'org_a', name: 'Me Admin', clerkUserId: 'user_me', active: true, role: 'Admin', email: 'me@acme.test', profile: {} };
const REP = { id: 'usr_rep', orgId: 'org_a', name: 'Rae Rep', clerkUserId: 'user_rep', active: true, role: 'User', email: 'rae@acme.test', profile: {} };
const ACCOUNT = { id: 'a1', orgId: 'org_a', name: 'Acme', accountTier: 'account' };
const CUSTOMER = { id: 'c1', orgId: 'org_a', name: 'Acme', accountId: null };
const DEAL = { id: 'd1', orgId: 'org_a', opportunityName: 'Deal', account: 'Acme', accountId: 'a1', stage: 'Qualification', ownerId: 'usr_me', salesRep: 'Me Admin', pipelineId: 'default' };
const DOC = { id: 'x1', orgId: 'org_a', name: 'Plan', ext: 'pdf', ownerId: 'user_me', visibilityKind: 'team', visibilityUserIds: [], version: 1 };
const REPORT = { id: 'x1', orgId: 'org_a', ownerId: 'user_me', name: 'Lost deals', config: {}, isShared: false };
const QUOTE = { id: 'x1', orgId: 'org_a', opportunityId: 'd1', quoteNumber: 'Q-1', version: 1, name: 'Q', status: 'Draft', dealDiscount: '0', lineItems: [{ id: 'l1', name: 'Work', listPrice: 100, quantity: 1 }], createdBy: 'Me Admin' };
const INVOICE = { id: 'x1', orgId: 'org_a', jobId: 'j1', invoiceNumber: 'INV-1', status: 'draft', lineItems: [{ name: 'Work', quantity: 1, unitPrice: 5 }], total: '5.00', taxRate: '0', issueDate: '2026-12-01' };
// [function, method, the table it writes, a body it takes, its rows, more of the request]. A create's own id is x1; an edit's row is x1.
const OPEN = ['lead-intake.mjs'];   // the public form (cleanIntake)
const CASES = [
    ['accounts', 'POST', 'accounts', { id: 'x1', name: 'New Co' }],
    ['accounts', 'PUT', 'accounts', { id: 'x1', name: 'Acme' }, { ...ACCOUNT, id: 'x1' }],
    ['contacts', 'POST', 'contacts', { id: 'x1', firstName: 'Ann', lastName: 'Bee' }],
    ['contacts', 'PUT', 'contacts', { id: 'x1', firstName: 'Ann' }, { id: 'x1', orgId: 'org_a', firstName: 'Ann', lastName: 'Bee', ownerId: 'usr_me' }],
    ['opportunities', 'POST', 'opportunities', { id: 'x1', opportunityName: 'New', account: 'Acme', accountId: 'a1' }],
    ['opportunities', 'PUT', 'opportunities', { id: 'x1', nextSteps: 'Call' }, { ...DEAL, id: 'x1' }],
    ['leads', 'POST', 'leads', { id: 'x1', firstName: 'Lu', company: 'Co' }],
    ['leads', 'PUT', 'leads', { id: 'x1', firstName: 'Lu' }, { id: 'x1', orgId: 'org_a', firstName: 'Lu', status: 'New', ownerId: 'usr_me' }],
    ['tasks', 'POST', 'tasks', { id: 'x1', title: 'Call' }],
    ['tasks', 'PUT', 'tasks', { id: 'x1', title: 'Call' }, { id: 'x1', orgId: 'org_a', title: 'Call', completed: false, ownerId: 'usr_me' }],
    ['activities', 'POST', 'activities', { id: 'x1', type: 'Call', date: '2026-12-01' }],
    ['activities', 'PUT', 'activities', { id: 'x1', type: 'Call' }, { id: 'x1', orgId: 'org_a', type: 'Call', ownerId: 'usr_me' }],
    ['automations', 'POST', 'automations', { id: 'x1', name: 'Rule', triggerEvent: 'opportunity.created', actions: [{ type: 'create_task', params: { title: 'Call' } }] }],
    ['automations', 'PUT', 'automations', { id: 'x1', name: 'Rule' }, { id: 'x1', orgId: 'org_a', name: 'Rule', triggerEvent: 'opportunity.created', actions: [], conditions: [] }],
    ['dispatch-customers', 'POST', 'dispatchCustomers', { id: 'x1', name: 'Acme' }],
    ['dispatch-customers', 'PUT', 'dispatchCustomers', { id: 'x1', name: 'Acme' }, { ...CUSTOMER, id: 'x1' }],
    ['dispatch-customers', 'POST', 'dispatchServiceLocations', { id: 'x1', customerId: 'c1', name: 'Site', address: '1 Main', city: 'Reno' }, null, { qs: { resource: 'locations' } }],
    ['dispatch-customers', 'PUT', 'dispatchServiceLocations', { id: 'x1', name: 'Site' }, { id: 'x1', orgId: 'org_a', customerId: 'c1', name: 'Site' }, { qs: { resource: 'locations', id: 'x1' } }],
    ['dispatch-equipment', 'POST', 'dispatchEquipment', { id: 'x1', name: 'Meter', category: 'diagnostic' }],
    ['dispatch-equipment', 'PUT', 'dispatchEquipment', { id: 'x1', name: 'Meter' }, { id: 'x1', orgId: 'org_a', name: 'Meter', status: 'available' }],
    ['dispatch-jobs', 'POST', 'dispatchJobs', { id: 'x1', customerId: 'c1', title: 'Boiler' }],
    ['dispatch-jobs', 'PUT', 'dispatchJobs', { id: 'x1', title: 'Boiler' }, { id: 'x1', orgId: 'org_a', customerId: 'c1', title: 'Boiler', status: 'unscheduled' }],
    ['dispatch-jobs', 'POST', 'dispatchJobLineItems', { id: 'x1', jobId: 'j1', description: 'Part' }, null, { qs: { resource: 'lineitems' } }],
    ['dispatch-schedule-blocks', 'POST', 'dispatchScheduleBlocks', { id: 'x1', techId: 't1', blockType: 'bt_pto', startDate: '2026-12-20', endDate: '2026-12-21', allDay: true }],
    ['dispatch-schedule-blocks', 'PUT', 'dispatchScheduleBlocks', { id: 'x1', notes: 'Away' }, { id: 'x1', orgId: 'org_a', techId: 't1', blockType: 'pto', startDate: '2026-12-20', endDate: '2026-12-21', allDay: true }],
    ['dispatch-service-plans', 'POST', 'dispatchServicePlans', { id: 'x1', name: 'Gold', cadence: 'quarterly' }],
    ['dispatch-service-plans', 'PUT', 'dispatchServicePlans', { id: 'x1', name: 'Gold' }, { id: 'x1', orgId: 'org_a', name: 'Gold', cadence: 'quarterly' }],
    ['dispatch-technicians', 'POST', 'dispatchTechnicians', { id: 'x1', firstName: 'Tess', lastName: 'Ng' }],
    ['dispatch-technicians', 'PUT', 'dispatchTechnicians', { id: 'x1', firstName: 'Tess' }, { id: 'x1', orgId: 'org_a', firstName: 'Tess', lastName: 'Ng' }],
    ['dispatch-vehicles', 'POST', 'dispatchVehicles', { id: 'x1', name: 'Van' }],
    ['dispatch-vehicles', 'PUT', 'dispatchVehicles', { id: 'x1', name: 'Van' }, { id: 'x1', orgId: 'org_a', name: 'Van' }],
    ['documents', 'POST', 'documents', { id: 'x1', name: 'Plan', ext: 'pdf', sizeKb: 5, storageKey: 'org_a/x1/v1/plan.pdf' }, null, { qs: { action: 'create' } }],
    ['documents', 'PUT', 'documents', { id: 'x1', name: 'Plan' }, DOC],
    ['products', 'POST', 'products', { id: 'x1', name: 'Pump', listPrice: 5 }],
    ['products', 'PUT', 'products', { id: 'x1', name: 'Pump' }, { id: 'x1', orgId: 'org_a', name: 'Pump', listPrice: '5', productType: 'one_time', active: true }],
    ['quotes', 'POST', 'quotes', { id: 'x1', opportunityId: 'd1', name: 'Q', lineItems: [{ id: 'l1', productId: 'pr1', name: 'Work', listPrice: 100, quantity: 1 }] }],
    ['quotes', 'PUT', 'quotes', { id: 'x1', name: 'Q2' }, QUOTE],
    ['invoices', 'POST', 'invoices', { jobId: 'j1', lineItems: [{ name: 'Work', description: 'Work', quantity: 1, unitPrice: 5 }] }],
    ['invoices', 'PUT', 'invoices', { id: 'x1', notes: 'Thanks' }, INVOICE],
    ['saved-reports', 'POST', 'savedReports', { id: 'x1', name: 'Lost deals', entity: 'opportunities' }],
    ['saved-reports', 'PUT', 'savedReports', { id: 'x1', name: 'Lost deals' }, REPORT],
    ['api-keys', 'POST', 'apiKeys', { name: 'Zap' }],
    ['users', 'POST', 'users', { firstName: 'New', lastName: 'Member', role: 'User' }],
    ['users', 'PUT', 'users', { id: 'usr_rep', title: 'Lead' }],
    ['coaching-notes', 'POST', 'coachingNotes', { id: 'x1', audience: 'rep', recipientIds: ['usr_rep'], text: 'Good', date: '2026-12-01' }],
    ['spiff-claims', 'POST', 'spiffClaims', { id: 'x1', spiffId: 'sp1', repId: 'usr_rep' }],
    ['spiff-claims', 'PUT', 'spiffClaims', { id: 'x1', note: 'Paid by cheque' }, { id: 'x1', orgId: 'org_a', spiffId: 'sp1', repId: 'usr_rep', repName: 'Rae Rep', status: 'pending', amount: '50' }],
    ['users', 'PUT', 'users', { id: 'usr_me', firstName: 'Me', lastName: 'Admin', title: 'Boss' }, ME, { qs: { me: 'true' } }],
    ['dispatch-plan-visits', 'POST', 'dispatchPlanVisits', { customerId: 'c1', planId: 'p1', dueDate: '2026-12-20', action: 'skipped' }],
    ['export-dsr', 'POST', 'dsrQueue', { id: 'x1', type: 'access', subject: 'ann@acme.test' }],
    ['export-dsr', 'PUT', 'dsrQueue', { id: 'x1', notes: 'Sent' }, { id: 'x1', orgId: 'org_a', type: 'access', status: 'in-progress', subject: 'ann@acme.test', notes: null }],
    ['export-schedules', 'POST', 'exportSchedules', { id: 'x1', name: 'Weekly', scope: 'accounts', format: 'csv', frequency: 'Daily', timeUtc: '06:00', recipientIds: ['usr_me'] }],
    ['export-schedules', 'PUT', 'exportSchedules', { id: 'x1', name: 'Daily' }, { id: 'x1', orgId: 'org_a', name: 'Weekly', scope: 'accounts', format: 'CSV', destination: 'email', enabled: true, frequency: 'Weekly', weekday: 1, dayOfMonth: null, timeUtc: '06:00', cadence: 'Weekly · Mondays 06:00 UTC', recipientIds: ['usr_me'], createdBy: 'user_me', status: 'ok', failureKind: null }],
    ['webhooks', 'POST', 'webhookSubscriptions', { name: 'Zap', targetUrl: 'https://hooks.example.com/a', eventTypes: ['opportunity.created'] }],
    ['audit-stream', 'POST', 'auditStreamDestinations', { name: 'Log', url: 'https://logs.example.com/a' }],
    ['webhooks', 'PUT', 'webhookSubscriptions', { id: 'x1', name: 'Zap' }, { id: 'x1', orgId: 'org_a', name: 'Old', targetUrl: 'https://hooks.example.com/a', eventTypes: ['opportunity.created'], active: true, failureCount: 0 }],
    ['audit-stream', 'PUT', 'auditStreamDestinations', { id: 'x1', name: 'Log' }, { id: 'x1', orgId: 'org_a', name: 'Old', url: 'https://logs.example.com/a', fmt: 'JSON', paused: false, failures: 0 }],
    ['dispatch-jobs', 'PUT', 'dispatchJobs', { id: 'x1', completionNotes: 'Bled the line' }, { id: 'x1', orgId: 'org_a', customerId: 'c1', title: 'Boiler', status: 'on_site', assignedTechId: 't1' }, { role: 'Technician', userId: 'user_tess' }],
    ['settings', 'PUT', 'settings', { companyName: 'Acme' }],
    ['documents', 'POST', 'documentVersions', { id: 'x1', sizeKb: 5, storageKey: 'org_a/x1/v2/plan.pdf' }, null, { qs: { action: 'new-version' } }],
    ['lead-requests', 'PUT', 'leadClaimRequests', { id: 'x1', action: 'deny' }, { id: 'x1', orgId: 'org_a', leadId: 'l1', status: 'pending', requestedBy: 'usr_rep' }],
    ['lead-requests', 'POST', 'leadClaimRequests', { id: 'x1', leadId: 'l1' }, null, { role: 'User', userId: 'user_rep' }],
];
const SPIFFS = [{ id: 'sp1', name: 'Spiff', type: 'flat', amount: 50, active: true }];
const SETTINGS = { orgId: 'org_a', spiffs: SPIFFS, extra: { dispatchEnabled: true, quotesEnabled: true, leadsEnabled: true, spiffs: SPIFFS } };
// What its own SQL works out (a token, a merged profile) is no value here: the row answered leaves it out.
const plain = (g) => Object.fromEntries(Object.entries(g || {}).filter(([, v]) => !v?.queryChunks));
const rowsOf = (tbl, stored) => (op) => {
    if (op.kind === 'insert') return [].concat(op.given || []).map(plain);
    const own = nameOf(tbl);
    if (op.kind === 'update') return op.table === own ? [{ ...(stored || REP), ...plain(op.given) }] : [];
    if (op.table === own && stored) return [stored];
    if (op.table === own) { const made = G.ops.filter((o) => o !== op && o.kind === 'insert' && o.table === own).flatMap((o) => [].concat(o.given || []).map(plain)); if (made.length) return made; }   // the row it made, read back (state §0.445)
    return { settings: [SETTINGS], users: [ME, REP], accounts: own === 'accounts' ? [] : [ACCOUNT], dispatch_customers: own === 'dispatch_customers' ? [] : [CUSTOMER], opportunities: own === 'opportunities' ? [] : [DEAL],
        dispatch_technicians: own === 'dispatch_technicians' ? [] : [{ id: 't1', orgId: 'org_a', firstName: 'Tess', lastName: 'Ng', userId: 'user_tess', status: 'active' }], dispatch_service_plans: own === 'dispatch_service_plans' ? [] : [{ id: 'p1', orgId: 'org_a', name: 'Gold' }], dispatch_jobs: own === 'dispatch_jobs' ? [] : [{ id: 'j1', orgId: 'org_a', customerId: 'c1', title: 'Job', status: 'completed' }],
        products: own === 'products' ? [] : [{ id: 'pr1', orgId: 'org_a', name: 'Work', listPrice: '100', active: true }],
        documents: own === 'documents' ? [] : [DOC], leads: own === 'leads' ? [] : [{ id: 'l1', orgId: 'org_a', firstName: 'Lu', status: 'New', ownerId: null }] }[op.table] || [];
};
const send = async ([f, method, t, body, stored = null, more = {}], extra = {}) => {
    const handler = await load(f);
    let res;
    const x = await ask(async (e, c) => (res = await handler(e, c)), f, { method, body: Array.isArray(body) ? body : { ...body, ...extra }, qs: more.qs || (method === 'PUT' ? { id: body.id } : {}), rows: rowsOf(schema[t], stored), userId: more.userId, env: { SETTINGS_ENCRYPTION_KEY: 'create-inputs-test-key' } }, more.role || 'Admin');
    let said = null; try { said = JSON.parse(res.body); } catch { /* none */ }
    return { status: x.status, body: said, writes: G.ops.filter((o) => (o.kind === 'insert' || o.kind === 'update') && o.table === nameOf(schema[t])).flatMap((o) => [].concat(o.given)) };
};
const labelOf = ([f, method, t, , , more]) => `${f} ${method} ${t}${more?.role ? ` as ${more.role}` : more?.qs?.me ? ' (their own)' : ''}`;

test('THE GUARD: the cases are taken as they stand — each reaches its table', async () => {
    const off = [];
    for (const c of CASES) { const r = await send(c); if (!(r.status >= 200 && r.status < 300) || !r.writes.length) off.push(`${labelOf(c)}: ${r.status} ${JSON.stringify(r.body)?.slice(0, 160)}, ${r.writes.length} written`); }
    assert.deepEqual(off, []);
});

// One value no column of the kind holds; the ones whose text is another rule's own are asked by that rule first.
const TOO_MUCH = {
    PgVarchar: (c) => ['x'.repeat(c.length + 1), 'a\0b', { a: 1 }], PgText: () => ['a\0b', { a: 1 }],
    PgJsonb: () => [['a\0b']], PgNumeric: () => [1e15, 'abc', 'NaN'], PgInteger: () => [3e9, 2.5, 'abc'], PgBoolean: () => ['maybe'],
};
const same = (a, b) => a === b || (a != null && String(a) === String(b)) || JSON.stringify(a) === JSON.stringify(b);

test('THE GUARD: every column of every create and edit, sent a value it cannot hold — never written, never a 500 — RUN', async () => {
    const wrong = [], refused = {};
    for (const c of CASES) {
        for (const [key, col] of Object.entries(colsOf(schema[c[2]]))) {
            if (['id', 'orgId'].includes(key)) continue;
            if (col.columnType === 'PgTimestamp') continue;   // each is the server's, or read by a rule of its own before its write
            for (const v of TOO_MUCH[col.columnType](col)) {
                const r = await send(c, { [key]: v });
                const at = `${labelOf(c)} { ${key}: ${JSON.stringify(v).slice(0, 24)} }`;
                if (r.status === 500 || r.status === 'threw') wrong.push(`${at}: ${r.status}`);
                if (r.writes.some((w) => w && key in w && same(w[key], v))) wrong.push(`${at}: written`);
                if (r.status === 400) refused[labelOf(c)] = (refused[labelOf(c)] || 0) + 1;
            }
        }
    }
    // Each one refuses in words what its columns cannot hold — none merely drops it all.
    assert.deepEqual(CASES.map(labelOf).filter((l) => !(refused[l] >= 1) && l !== 'users PUT users (their own)'), [], 'a create or an edit that refused nothing');
    assert.deepEqual(wrong, [], 'REGRESSION: a value over its column reached its write — a 500 with no reason');
    if (process.env.SHOW) process.stdout.write(JSON.stringify(refused, null, 1));
});

// Who writes the database and asks no column: each with why.
const JOBS = 'no request writes here: its values are the job\'s own, each cut to its column where it copies one';
const OWN = 'what it writes from a body is held by a rule of its own';
const RULE = 'each field a body names is held by its one rule, its case above proving it';
const NOT_ASKED = {
    'audit-stream.mjs': RULE + ': validateDestination', 'webhooks.mjs': RULE + ': src/utils/webhookSubs.js subscriptionWriteOf', 'export-schedules.mjs': RULE + ': src/utils/exportSchedule.js scheduleSaveDecided', 'export-dsr.mjs': RULE + ': src/utils/dsrRules.js', 'spiff-claims.mjs': RULE + ': src/utils/spiffClaims.js, its names cut (columnFit.js)',
    'ai-score.mjs': 'the answer of the model, cut where it is read; an id the server read', 'audit-log.mjs': OWN, 'backup.mjs': OWN + ': a restore, row by row, each failure said; the schedule src/utils/backupSchedule.js',
    'backup-runs.mjs': JOBS, 'dashboard-configs.mjs': 'one list, stored as JSON', 'digest.mjs': JOBS, 'dispatch-automations.mjs': 'a rule\'s own words, cut to the column (columnFit.js); a deal\'s field by updateFieldsRefused',
    'email-inbound.mjs': 'an email received, each value cut to its column and its NULs taken out (withoutNul)', 'export-runs.mjs': 'a run\'s own name and status', 'integration-requests.mjs': 'one list, stored as JSON',
    'lead-intake.mjs': 'the public form, each field cut to its column and its NULs taken out (cleanIntake)', 'pipeline-alerts.mjs': JOBS, 'public-api.mjs': 'the key\'s last use', 'quote-email.mjs': 'the time it was sent', 'recommendation-log.mjs': JOBS,
    'report-deliveries.mjs': JOBS, 'score-leads-batch.mjs': JOBS, 'task-reminders.mjs': JOBS, 'user-role.mjs': 'one of the app\'s roles', 'users-sync.mjs': 'what Clerk holds of the member',
};
test('THE GUARD: every function that writes the database asks its columns first, or is named with why not', () => {
    const DIR = new URL('../netlify/functions/', import.meta.url);
    const code = (f) => readFileSync(new URL(f, DIR), 'utf8').split(/\r?\n/).filter((l) => !l.trim().startsWith('//')).join('\n');
    const silent = readdirSync(DIR).filter((n) => n.endsWith('.mjs') && !n.startsWith('_')).filter((f) => /\bdb\.(insert|update)\(/.test(code(f)) && !/\b(fitRefusal|misfitOf)\(/.test(code(f)));
    assert.deepEqual(silent.sort(), Object.keys(NOT_ASKED).sort(), 'a new writer: ask fitRefusal of what its body names, or say here why it need not');
});

// ── BULK ─────────────────────────────────────────────────────────────────────
// Any request, its rows by table: { status, body, ops }.
const press = async (f, r, role = 'Admin') => {
    const handler = await load(f);
    let res;
    await ask(async (e, c) => (res = await handler(e, c)), f, { qs: {}, ...r }, role);
    let body = null; try { body = JSON.parse(res.body); } catch { /* none */ }
    return { status: res.statusCode, body, ops: [...G.ops] };
};
const givenTo = (r, t) => r.ops.filter((o) => (o.kind === 'insert' || o.kind === 'update') && o.table === t).flatMap((o) => [].concat(o.given));
const BULKS = [
    ['accounts', 'accounts', { name: 'Co' }, 'name', 'Name'], ['contacts', 'contacts', { firstName: 'Ann', lastName: 'Bee' }, 'title', 'Title'],
    ['leads', 'leads', { firstName: 'Lu', company: 'Co' }, 'phone', 'Phone'], ['opportunities', 'opportunities', { opportunityName: 'New', account: 'Acme', accountId: 'a1' }, 'opportunityName', 'Opportunity name'],
];

test('BULK: an import\'s row its columns cannot hold is that row\'s own refusal, in words with its field; the others land — RUN', async () => {
    for (const [f, t, row, key, label] of BULKS) {
        const rows = [{ ...row, id: 'r1' }, { ...row, id: 'r2', [key]: 'x'.repeat(5000) }, { ...row, id: 'r3' }].map((r, i) => (key === 'name' ? { ...r, name: `${r.name}${i}` } : r));
        const r = await press(f, { method: 'POST', body: rows, rows: rowsOf(schema[f], null) });
        assert.ok(r.status >= 200 && r.status < 300, `${f} ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
        assert.deepEqual(r.ops.filter((o) => o.kind === 'insert' && o.table === t).flatMap((o) => o.given).map((g) => g.id).sort(), ['r1', 'r3'], `REGRESSION: ${f} — one long cell failed the rows beside it, or was written`);
        const failed = r.body.failed.map((x) => [x.id, x.field, x.error]);
        assert.deepEqual(failed.map(([id, field]) => [id, field]), [['r2', key]], f);
        assert.match(failed[0][2], new RegExp(`^${label} can be at most [0-9,]+ characters\\.$`), f);
    }
});

test('BULK: an Overwrite holding a row that does not fit writes none of the batch, naming the rows; an id sent twice too — RUN', async () => {
    for (const [f, t, row, key] of BULKS.filter(([f]) => f !== 'leads')) {
        const stored = ['r1', 'r2'].map((id) => ({ ...ACCOUNT, ...DEAL, ...row, id, orgId: 'org_a', ownerId: 'usr_me' }));
        const rows = (op) => (op.table === t && op.kind === 'select' ? stored : rowsOf(schema[f], stored[0])(op));
        const cell = key === 'opportunityName' ? 'vertical' : 'website' in colsOf(schema[f]) ? 'website' : 'title';
        const long = await press(f, { method: 'PUT', body: [{ id: 'r1', [cell]: 'ok' }, { id: 'r2', [cell]: 'x'.repeat(5000) }], rows });
        assert.deepEqual([long.status, long.body.ids, long.body.field], [400, ['r2'], cell], `${f} ${JSON.stringify(long.body).slice(0, 200)}`);
        assert.deepEqual(givenTo(long, t), [], `${f}: nothing written`);
        // A row it would not write anyway — deleted since the list was read, or another rep's — refuses nothing: the others land.
        const theirs = (op) => (op.table === 'users' ? [REP] : op.table === t && op.kind === 'select' ? [{ ...stored[0], ownerId: 'usr_rep' }, { ...stored[1], ownerId: 'usr_me' }] : rows(op));
        const own = await press(f, { method: 'PUT', userId: 'user_rep', body: [{ id: 'r1', [cell]: 'ok' }, { id: 'r2', [cell]: 'x'.repeat(5000) }, { id: 'gone', [cell]: 'x'.repeat(5000) }], rows: theirs }, 'User');
        assert.deepEqual([own.status, givenTo(own, t).map((g) => g.id).filter(Boolean)], [200, ['r1']], `${f} ${JSON.stringify(own.body).slice(0, 200)}`);
        if (f === 'opportunities') {
            const stage = await press(f, { method: 'PUT', body: [{ id: 'r1', stage: 'Proposal' }, { id: 'gone', vertical: 'x' }], rows });
            assert.equal(stage.status, 200, `REGRESSION: "Stage cannot be blank" for a deal deleted meanwhile — ${JSON.stringify(stage.body).slice(0, 200)}`);
            for (const [v, status] of [['x'.repeat(5000), 400], ['ok', 200]]) {
                const asked = await press(f, { method: 'PUT', qs: { check: 'true' }, body: [{ id: 'r1', [cell]: v }], rows });
                assert.deepEqual([asked.status, givenTo(asked, t).length], [status, 0], 'the check before the first write asks this too');
            }
        }
        const twice = await press(f, { method: 'PUT', body: [{ id: 'r1', [cell]: 'a' }, { id: 'r1', [cell]: 'b' }], rows });
        assert.deepEqual([twice.status, twice.body.ids, givenTo(twice, t).length], [400, ['r1'], 0], f);
        const fine = await press(f, { method: 'PUT', body: [{ id: 'r1', [cell]: 'a' }, { id: 'r2', [cell]: 'b' }], rows });
        assert.ok(fine.status === 200, `${f} ${fine.status} ${JSON.stringify(fine.body).slice(0, 200)}`);
    }
    for (const f of ['contacts', 'leads']) {   // the imports' creates: accounts and deals ask a repeat in their own words
        const [, t, row] = BULKS.find(([g]) => g === f);
        const twice = await press(f, { method: 'POST', body: [{ ...row, id: 'r1' }, { ...row, id: 'r1' }], rows: rowsOf(schema[f], null) });
        assert.deepEqual([twice.status, twice.body.ids, givenTo(twice, t).length], [400, ['r1'], 0], f);
    }
});

// ── HELD ─────────────────────────────────────────────────────────────────────
test('HELD: a job\'s line item is a create alone — an id already there is a 409, and its line stands — RUN', async () => {
    const body = { id: 'li1', jobId: 'j1', description: 'Part' };
    const held = await press('dispatch-jobs', { method: 'POST', qs: { resource: 'lineitems' }, body, rows: (op) => (op.table === 'dispatch_job_line_items' ? (op.kind === 'select' ? [{ id: 'li1', orgId: 'org_a' }] : []) : rowsOf(schema.dispatchJobLineItems, null)(op)) });
    assert.deepEqual([held.status, held.body.code], [409, 'idInUse']);
    assert.ok(!held.ops.some((o) => o.kind === 'update' && o.table === 'dispatch_job_line_items'), 'REGRESSION: a held id\'s line written over');
    assert.ok(!held.ops.some((o) => o.kind === 'insert' && o.table === 'audit_log'), 'and no row says it was added');
});

test('HELD: a document\'s id is its files\' key — a list, a slash or a path is refused before any address is made — RUN', async () => {
    const at = (action, body) => press('documents', { method: 'POST', qs: { action }, body, rows: rowsOf(schema.documents, null), env: {} });
    for (const id of [['x1'], 'x1/v1', '../x1', 'a b', '', 7, { a: 1 }, 'x'.repeat(101)]) {
        G.signed = [];
        const up = await at('upload-url', { documentId: id, filename: 'plan.pdf', contentType: 'application/pdf', sizeKb: 5, kind: 'new' });
        const made = await at('create', { id, name: 'Plan', ext: 'pdf', sizeKb: 5, storageKey: 'k' });
        assert.deepEqual([up.status, made.status, G.signed.length, givenTo(made, 'documents').length], [400, 400, 0, 0], JSON.stringify(id));
    }
});

test('HELD: a document\'s stated size is whole kilobytes within the limit wherever it is stated — RUN', async () => {
    const at = (action, body, stored = null) => press('documents', { method: 'POST', qs: { action }, body, rows: rowsOf(schema.documents, stored) });
    for (const [sizeKb, status] of [['big', 400], [1.5, 400], [-1, 400], [51201, 413]]) {
        const made = await at('create', { id: 'x1', name: 'Plan', ext: 'pdf', sizeKb, storageKey: 'org_a/x1/v1/plan.pdf' });
        assert.deepEqual([made.status, givenTo(made, 'documents').length], [status, 0], `create ${sizeKb}`);
        const next = await at('new-version', { id: 'x1', sizeKb, storageKey: 'org_a/x1/v2/plan.pdf' }, DOC);
        assert.deepEqual([next.status, givenTo(next, 'document_versions').length], [status, 0], `new version ${sizeKb}`);
    }
});

test('HELD: two presses of one document at once — the second answers that its id is held, another fault is still a fault; a name is never blank — RUN', async () => {
    const make = (code, mine) => {
        let read = 0;
        return press('documents', { method: 'POST', qs: { action: 'create' }, body: { id: 'x1', name: 'Plan', ext: 'pdf', sizeKb: 5, storageKey: 'org_a/x1/v1/plan.pdf' }, rows: (op) => {
            if (op.table !== 'documents') return rowsOf(schema.documents, null)(op);
            if (op.kind === 'insert') throw Object.assign(new Error('failed'), { cause: { code } });
            return read++ && mine ? [{ id: 'x1' }] : [];   // free as the create asked it, landed by the time its own write met it
        } });
    };
    const second = await make('23505', true);
    assert.deepEqual([second.status, second.body.code], [409, 'idInUse'], JSON.stringify(second.body));
    for (const [code, mine] of [['23505', false], ['23503', true]]) assert.equal((await make(code, mine)).status, 500, `${code} ${mine}`);
    for (const name of ['', '   ', null]) {
        const r = await press('documents', { method: 'PUT', body: { id: 'x1', name }, rows: rowsOf(schema.documents, DOC) });
        assert.deepEqual([r.status, r.body.field, givenTo(r, 'documents').length], [400, 'name', 0], JSON.stringify(name));
    }
});

test('HELD: a Download never takes a scheduled run\'s id — RUN', async () => {
    const r = await press('export-runs', { method: 'POST', body: { id: 'xr_0123456789abcdef01234567', scope: 'accounts', format: 'CSV' }, rows: rowsOf(schema.exportRuns, null) });
    assert.deepEqual([r.status, r.ops.some((o) => o.kind === 'insert')], [400, false], JSON.stringify(r.body));
    assert.match(r.body.error, /scheduled run/);
});

test('HELD: a version is asked for by a whole number — the twelfth is found, "1 or 1" is none — RUN', async () => {
    G.sql = true;
    try {
        for (const [v, asked] of [['12', 12], ['2', 2], ['0', 0], ['1 or 1', 0], ['1.5', 0], ['99999999999', 0]]) {
            const r = await press('documents', { method: 'GET', qs: { id: 'x1', action: 'download', v }, rows: rowsOf(schema.documents, DOC) });
            const read = r.ops.find((o) => o.kind === 'select' && o.table === 'document_versions');
            assert.ok(read, `${v}: its version read (${r.status} ${JSON.stringify(r.body)})`);
            assert.ok(read.sql().params.includes(asked), `REGRESSION: version ${v} read as ${JSON.stringify(read.sql().params)}`);
        }
    } finally { G.sql = false; }
});

test('HELD: no request writes the recommendation log (no screen asked to); who merged is the server\'s word, never the body\'s', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal((await press('recommendation-log', { method, body: { id: 'x1', repName: 'Me', actionType: 'stale' } })).status, 405, method);
    const merge = readFileSync(new URL('../netlify/functions/merge.mjs', import.meta.url), 'utf8');
    assert.ok(!/\bbody\.performedBy\b|[{,]\s*performedBy\s*[,}]/.test(merge), 'REGRESSION: a merge logged under a name its body gave');
    assert.equal(merge.split('performedBy: await getCallerName(userId, orgId, { fresh: true })').length - 1, 2);
});

test('THE GUARD: a member\'s name is text that fits — on their own save, an Admin\'s and a create alike — RUN', async () => {
    const own = [ME, { qs: { me: 'true' } }], CREATE = CASES.find((c) => labelOf(c) === 'users POST users'), SAVE = CASES.find((c) => labelOf(c) === 'users PUT users');
    for (const c of [['users', 'PUT', 'users', { id: 'usr_me', firstName: 'Me', lastName: 'Admin' }, ...own], CREATE, SAVE]) for (const [bad, error] of [[{ a: 1 }, 'Name must be text.'], [['Me'], 'Name must be text.'], ['M\0e', 'First name has a character that cannot be saved.']]) {
        const r = await send(c, { firstName: bad });
        assert.deepEqual([r.status, r.body.error, r.writes.length], [400, error, 0], `${labelOf(c)} ${JSON.stringify(bad)}`);
    }
    // The address, asked before it is looked up: an object was stored as "[object object]".
    const invited = { ...REP, clerkUserId: null, email: 'old@acme.test' };
    for (const [method, body] of [['POST', { firstName: 'New', lastName: 'Member', role: 'User' }], ['PUT', { id: 'usr_rep' }]]) for (const email of [{ a: 1 }, ['new@acme.test']]) {
        const r = await press('users', { method, qs: method === 'PUT' ? { id: 'usr_rep' } : {}, body: { ...body, email }, rows: (op) => (op.table === 'users' ? (op.kind === 'select' ? (method === 'PUT' ? [invited] : [ME]) : [plain(op.given)]) : rowsOf(schema.users, null)(op)) });
        assert.deepEqual([r.status, r.body.error, givenTo(r, 'users').length], [400, 'Email must be text.', 0], `${method} ${JSON.stringify(email)}`);
    }
});

test('THE GUARD: an invoice\'s total is asked of its job\'s column too, which holds less — RUN', async () => {
    for (const c of CASES.filter(([, , t]) => t === 'invoices')) {
        const r = await send(c, { lineItems: [{ name: 'Work', description: 'Work', quantity: 1, unitPrice: 2e8 }] });
        assert.deepEqual([r.status, r.body.field, r.body.error, r.writes.length], [400, 'invoiceAmount', 'Invoice amount can be at most 99,999,999.99.', 0], labelOf(c));
    }
});

test('THE GUARD: an edit is a plain update, and names nothing only an upsert has — RUN, each column named in turn', async () => {
    G.sql = true;
    const bad = [];
    let updates = 0;
    try {
        for (const c of CASES.filter(([, method]) => method === 'PUT')) for (const [key, col] of Object.entries(colsOf(schema[c[2]]))) {
            if (['id', 'orgId'].includes(key)) continue;
            await send(c, { [key]: { PgJsonb: [], PgBoolean: true, PgInteger: 1, PgNumeric: '1' }[col.columnType] ?? (/date/i.test(key) ? '2026-12-24' : 'x') });
            for (const o of G.ops.filter((x) => x.kind === 'update')) { updates++; if (/\bexcluded\./.test(o.sql().text)) bad.push(`${labelOf(c)} { ${key} }: ${o.table}`); }
        }
    } finally { G.sql = false; }
    assert.deepEqual([...new Set(bad)], [], 'REGRESSION: a deal\'s close date changed — "excluded" is no name in an UPDATE, and the whole save is a 500');
    assert.ok(updates > 300, `updates read (${updates})`);
});

// ── the two writes made of more than a body's row ────────────────────────────
test('THE GUARD: a merge\'s picked value and a quoted line its job cannot hold are refused in words, nothing written — RUN', async () => {
    G.sql = true;
    try {
        for (const [entityType, key, label] of [['account', 'website', 'Website'], ['contact', 'title', 'Title']]) {
            const t = `${entityType}s`, two = ['s', 'a'].map((id) => ({ id, orgId: 'org_a', name: `Co ${id}`, accountTier: 'account', firstName: 'Bo', lastName: 'Chen', managers: [], directReports: [], mergeArchived: false }));
            const rows = (op) => (op.table !== t ? (op.table === 'users' ? [ME] : []) : op.kind !== 'select' ? [] : / where \(?"\w+"\."id" = /.test(op.sql().text) ? two.filter((x) => op.sql().params.includes(x.id)) : two);
            const send = (value) => press('merge', { method: 'POST', body: { entityType, survivorId: 's', archivedId: 'a', resolvedFields: { [key]: value }, performedBy: 'Mallory' }, rows });
            const long = await send('x'.repeat(5000));
            assert.deepEqual([long.status, long.body.field, long.ops.some((o) => o.kind === 'batch')], [400, key, false], `${entityType} ${JSON.stringify(long.body).slice(0, 200)}`);
            assert.ok(long.body.error.startsWith(`${label} can be at most `), long.body.error);
            const fine = await send('ok');
            assert.ok(fine.ops.some((o) => o.kind === 'batch'), `${entityType} ${fine.status} ${JSON.stringify(fine.body).slice(0, 200)}`);
            assert.equal(fine.ops.find((o) => o.table === 'merge_log' && o.kind === 'insert').given.performedBy, 'Me Admin', 'REGRESSION: a merge logged under a name its body gave');
        }
    } finally { G.sql = false; }
    const quote = (listPrice) => ({ id: 'x1', orgId: 'org_a', quoteNumber: 'Q-1', version: 1, name: 'Chiller', status: 'Accepted', opportunityId: 'd1', lineItems: [{ id: 'l1', productName: 'Pump', listPrice, quantity: 1 }] });
    const job = (price) => press('quote-to-job', { method: 'POST', body: { quoteId: 'x1' }, rows: (op) => ({ settings: [SETTINGS], users: [ME], quotes: [quote(price)], opportunities: [DEAL], accounts: [ACCOUNT], dispatch_customers: [{ ...CUSTOMER, accountId: 'a1' }],
        dispatch_jobs: op.kind === 'insert' ? [].concat(op.given).map(plain) : [] }[op.table] || (op.kind === 'insert' ? [].concat(op.given).map(plain) : [])) });
    const dear = await job(1e12);
    assert.deepEqual([dear.status, dear.ops.some((o) => o.kind === 'insert')], [422, false], JSON.stringify(dear.body));
    assert.match(dear.body.error, /^“Pump”: Unit price can be at most [0-9,.]+\.$/);
    assert.equal((await job(100)).status, 201);
});
