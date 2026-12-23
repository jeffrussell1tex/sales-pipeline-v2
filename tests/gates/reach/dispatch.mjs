// The requests that reach the Dispatch, invoice, quote-to-job, automation and calendar statements no other request does
// (state §0.440), asked by tests/row-matrix.test.mjs alone. Rows as tests/gates/requests-dispatch.mjs's: the org's, each as stored.
const o = { orgId: 'org_a' };
const ON = { settings: [{ ...o, extra: { dispatchEnabled: true } }] };
const TECH = { dispatch_technicians: [{ id: 'tech_me', ...o, userId: 'user_me', firstName: 'Ana', lastName: 'Field', status: 'active' }] };
const CUST = { dispatch_customers: [{ id: 'c1', ...o, name: 'Acme Plant', customerNumber: 'CUST-0001', contactEmail: 'dock@acme.example', contactPhone: '+12145550100' }] };
const JOB = { id: 'x1', ...o, jobNumber: 'JOB-2026-0001', customerId: 'c1', title: 'Tune-up', status: 'scheduled', scheduledDate: '2026-12-28', assignedTechId: 'tech_me', coTechIds: '[]', publicToken: null, updatedAt: '2026-11-20 10:00:00', stamp: '2026-11-20 10:00:00' };
const ANA = { id: 'usr_ana', ...o, clerkUserId: 'user_ana', name: 'Ana Field', email: 'ana@a.example', role: 'User', active: true };

// A table's reads find none — a create's id not held, a job with no invoice — and its insert answers the row it made.
const creating = (own, rows) => ({ kind, table }) => (kind === 'select' && table === own ? [] : rows[table] || []);
// A write that finds its row not as it was judged: it writes none, the read after it finds the row.
const beaten = (rows) => ({ kind, table }) => (kind === 'update' || kind === 'delete' ? [] : rows[table] || []);

const rule = (id, conditions, actions) => ({ id, ...o, name: id, triggerEvent: 'task.completed', active: true, conditions, actions });
const RULES = [
    rule('A follow-up task', [], [{ type: 'create_task', params: { title: 'Follow up: {{title}}', dueOffsetDays: 2 } }]),
    rule('The deal moved on', [], [{ type: 'update_field', params: { entity: 'opportunity', field: 'nextSteps', value: 'Call back' } }]),
    rule('Calls alone', [{ field: 'type', operator: 'eq', value: 'Call' }], [{ type: 'create_task', params: { title: 'Log the call' } }]),
];

export const REACH = {
    'calendar-add-event': [
        { what: 'a task put on a calendar by a member with none of their own, in an org with none', method: 'POST', qs: {}, body: { title: 'Call Ann', date: '2026-12-28' }, rows: {} },
    ],
    'dispatch-customers': [
        { what: 'a customer made for a CRM account: whether another customer stands for it', method: 'POST', qs: {}, body: { id: 'c1', name: 'Acme Plant', accountId: 'acc1' },
            rows: creating('dispatch_customers', { ...ON, ...CUST, accounts: [{ id: 'acc1', ...o, name: 'Acme Plant' }] }) },
    ],
    'dispatch-jobs': [
        { what: 'a job made on a day, its customer told: the notice, the status link and the trail', method: 'POST', qs: {}, body: { id: 'x1', customerId: 'c1', title: 'Tune-up', status: 'scheduled', scheduledDate: '2026-12-28', assignedTechId: 'tech_me' },
            rows: creating('dispatch_jobs', { settings: [{ ...o, extra: { dispatchEnabled: true, customerNotifications: { enabled: true, confirmationEmail: true, confirmationSms: true, statusLink: true } } }], ...TECH, ...CUST, dispatch_jobs: [JOB] }) },
        // New Job as one request (state §0.444), and what its batch opens with.
        { what: 'a job with a new customer on an account, and a new address: the customers held as read, the account still live', method: 'POST', qs: {}, body: { id: 'x1', title: 'Tune-up', newCustomer: { name: 'Acme Plant', accountId: 'acc1' }, newLocation: { address: '1 Main St', city: 'Dallas' } },
            rows: creating('dispatch_jobs', { ...ON, accounts: [{ id: 'acc1', ...o, name: 'Acme Plant' }], dispatch_jobs: [{ ...JOB, locationId: 'l1' }] }) },
        { what: "a job for a won deal nobody stands for: its customer named by the deal's account", method: 'POST', qs: {}, body: { id: 'x1', title: 'Tune-up', opportunityId: 'opp1', newCustomer: { name: 'Acme', forDeal: true } },
            rows: creating('dispatch_jobs', { ...ON, accounts: [{ id: 'acc1', ...o, name: 'Acme Plant' }], opportunities: [{ id: 'opp1', ...o, account: 'Acme', accountId: 'acc1', stage: 'Closed Won' }], dispatch_jobs: [JOB] }) },
        { what: "a job at one of its customer's addresses: both held, still there", method: 'POST', qs: {}, body: { id: 'x1', customerId: 'c1', locationId: 'l1', title: 'Tune-up' },
            rows: creating('dispatch_jobs', { ...ON, ...CUST, dispatch_service_locations: [{ id: 'l1', ...o, customerId: 'c1', name: 'Dock 4', address: '1 Main St', city: 'Dallas' }], dispatch_jobs: [{ ...JOB, locationId: 'l1' }] }) },
        { what: 'a create whose id the org holds (409): its customer and address beside it', method: 'POST', qs: {}, body: { id: 'x1', customerId: 'c1', title: 'Tune-up' },
            rows: { ...ON, ...CUST, dispatch_service_locations: [{ id: 'l1', ...o, customerId: 'c1', name: 'Dock 4', address: '1 Main St', city: 'Dallas' }], dispatch_jobs: [{ ...JOB, locationId: 'l1' }] } },
        { what: 'a job moved to another customer: the pair held as it was judged', method: 'PUT', qs: { id: 'x1' }, body: { customerId: 'c2' },
            rows: { ...ON, dispatch_customers: [{ id: 'c2', ...o, name: 'Beta' }], dispatch_jobs: [JOB] } },
        { what: "a move, the office's and the technician's, of a job changed meanwhile (409)", method: 'PUT', qs: { id: 'x1' }, body: { status: 'en_route' }, rows: beaten({ ...ON, ...TECH, ...CUST, dispatch_jobs: [JOB] }) },
    ],
    'dispatch-plan-visits': [
        { what: 'an Undo of a visit decided again since, under a new id (409)', method: 'DELETE', qs: { id: 'pv_old', customerId: 'c1', planId: 'plan_1', dueDate: '2026-11-20' },
            rows: beaten({ ...ON, dispatch_plan_visits: [{ id: 'pv_new', ...o, customerId: 'c1', planId: 'plan_1', dueDate: '2026-11-20', action: 'skipped' }] }) },
    ],
    'dispatch-technicians': [
        { what: 'a technician made with a login: the member it names, and who holds it', method: 'POST', qs: {}, body: { id: 'tech_ana', firstName: 'Ana', lastName: 'Field', userId: 'usr_ana' },
            rows: creating('dispatch_technicians', { ...ON, users: [ANA], dispatch_technicians: [{ id: 'tech_ana', ...o, userId: 'user_ana', firstName: 'Ana', lastName: 'Field', status: 'active' }] }) },
    ],
    invoices: [
        { what: "an invoice of the job's own lines, on the terms and rate of the quote it came from", method: 'POST', qs: {}, body: { jobId: 'x1' },
            rows: creating('invoices', { ...ON, dispatch_jobs: [{ ...JOB, quoteId: 'q1' }], quotes: [{ id: 'q1', ...o, paymentTerms: 'Net 30', taxRate: '8.25', taxExempt: false }],
                dispatch_job_line_items: [{ id: 'li1', ...o, jobId: 'x1', itemType: 'part', description: 'Filter', quantity: '1', unitPrice: '10', totalPrice: '10', taxable: true }],
                invoices: [{ id: 'inv_1', ...o, jobId: 'x1', invoiceNumber: 'INV-2026-0001', status: 'draft', total: '10.83', taxRate: '8.25', lineItems: [] }] }) },
    ],
    'quote-to-job': [
        { what: 'a job made from an accepted quote with a line of the Price Book', method: 'POST', qs: {}, body: { quoteId: 'q1' },
            rows: creating('dispatch_jobs', { ...ON, ...CUST, dispatch_jobs: [JOB], products: [{ id: 'p1', ...o, name: 'Filter', sku: 'F-1', productType: 'part', listPrice: '10', unit: 'each' }],
                quotes: [{ id: 'q1', ...o, quoteNumber: 'Q-0001', version: 1, name: 'Chiller', status: 'Accepted', opportunityId: 'opp1', lineItems: [{ id: 'l1', productId: 'p1', name: 'Filter', quantity: 2, listPrice: 10, discount: 0 }] }],
                opportunities: [{ id: 'opp1', ...o, account: 'Acme Plant', opportunityName: 'Chiller', stage: 'Closed Won' }] }) },
    ],
    // The rules engine (dispatch-automations.mjs), by the save it runs for: a task made, a deal's field set, a rule whose condition is not met.
    tasks: [
        { what: "a deal's task done: the org's rules on it", method: 'PUT', qs: {}, body: { id: 't1', status: 'Completed', completed: true, completedDate: '2026-12-22' },
            rows: { users: [ANA], automations: RULES, opportunities: [{ id: 'opp1', ...o, opportunityName: 'Chiller', stage: 'Proposal', ownerId: 'usr_ana' }],
                tasks: [{ id: 't1', ...o, title: 'Send the quote', type: 'Email', dueDate: '2026-12-22', completed: false, ownerId: null, opportunityId: 'opp1', contacts: [] }] } },
    ],
};
