// The requests that reach the Dispatch, invoice, quote-to-job, automation and calendar statements no other request does
// (state §0.440), asked by tests/row-matrix.test.mjs alone. Rows as tests/gates/requests-dispatch.mjs's: the org's, each as stored.
const o = { orgId: 'org_a' };
const ON = { settings: [{ ...o, extra: { dispatchEnabled: true } }] };
const TECH = { dispatch_technicians: [{ id: 'tech_me', ...o, userId: 'user_me', firstName: 'Ana', lastName: 'Field', status: 'active' }] };
const CUST = { dispatch_customers: [{ id: 'c1', ...o, name: 'Acme Plant', customerNumber: 'CUST-0001', contactEmail: 'dock@acme.example', contactPhone: '+12145550100' }] };
const JOB = { id: 'x1', ...o, jobNumber: 'JOB-2026-0001', customerId: 'c1', title: 'Tune-up', status: 'scheduled', scheduledDate: '2026-12-28', assignedTechId: 'tech_me', coTechIds: '[]', publicToken: null, updatedAt: '2026-11-20 10:00:00', stamp: '2026-11-20 10:00:00', links: '["c1"]' };
// The job's address and the job alone there: a read of the ids of others that go to it finds none.
const DOCK = { dispatch_service_locations: [{ id: 'l1', ...o, customerId: 'c1', name: '1 Main St', address: '1 Main St', city: 'Dallas', state: null, zip: null, createdAt: '2026-11-01' }] };
const AT_DOCK = { address: '1 Main St', city: 'Dallas', state: '', zip: '' };
const aloneThere = (rows) => (op) => (op.kind === 'select' && op.table === 'dispatch_jobs' && Object.keys(op.fields || {}).join() === 'id' ? [] : rows[op.table] || []);
// The fleet a save names, and an org with licence levels of its own.
const FLEET = { dispatch_technicians: [...TECH.dispatch_technicians, { id: 'tech_two', ...o, firstName: 'Bo', lastName: 'Two', status: 'active' }], dispatch_vehicles: [{ id: 'veh1', ...o, name: 'Van 1' }], dispatch_equipment: [{ id: 'eq1', ...o, name: 'Meter' }], dispatch_service_plans: [{ id: 'plan_1', ...o, name: 'Gold' }] };
const LEVELS = { settings: [{ ...o, extra: { dispatchEnabled: true, dispatchLicenses: ['Apprentice', 'Lead'], revs: { dispatchLicenses: 'r1' } } }] };
const ANA = { id: 'usr_ana', ...o, clerkUserId: 'user_ana', name: 'Ana Field', email: 'ana@a.example', role: 'User', active: true };

// A table's reads find none — a create's id not held, a job with no invoice — and its insert answers the row it made, which a
// read after it finds (state §0.445).
const made = (own) => globalThis.__gates.ops.some((op) => op.kind === 'insert' && op.table === own);
const creating = (own, rows) => ({ kind, table }) => (kind === 'select' && table === own && !made(own) ? [] : rows[table] || []);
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
        { what: 'a customer put on a plan, with a technician they prefer: each held, still there (state §0.446)', method: 'PUT', qs: { id: 'c1' }, body: { servicePlanId: 'plan_1', preferredTechId: 'tech_me' }, rows: { ...ON, ...CUST, ...FLEET } },
        { what: 'a customer sent the technician they prefer again: their row held, naming them still (state §0.446)', method: 'PUT', qs: { id: 'c1' }, body: { notes: 'Dock 4', preferredTechId: 'tech_me' }, rows: { ...ON, dispatch_customers: [{ ...CUST.dispatch_customers[0], preferredTechId: 'tech_me' }] } },
    ],
    'dispatch-equipment': [
        { what: 'a unit checked out to a technician, on a job: both held, still there (state §0.446)', method: 'PUT', qs: { id: 'eq1', action: 'checkout' }, body: { checkedOutToId: 'tech_me', checkedOutJobId: 'x1' }, rows: { ...ON, ...FLEET, dispatch_jobs: [JOB] } },
        { what: 'a unit sent its holder and its job again: its row held, naming both still', method: 'PUT', qs: { id: 'eq1' }, body: { notes: 'Case cracked', checkedOutToId: 'tech_me', checkedOutJobId: 'x1' }, rows: { ...ON, dispatch_equipment: [{ ...FLEET.dispatch_equipment[0], status: 'checked_out', checkedOutToId: 'tech_me', checkedOutJobId: 'x1' }] } },
    ],
    'dispatch-jobs': [
        // What a save names is held to the end of its batch, and the level it asks for still one of the org's (state §0.446).
        { what: 'a job naming a level, a crew, a vehicle, a unit and a plan: each held, still there', method: 'POST', qs: {}, body: { id: 'x1', customerId: 'c1', title: 'Tune-up', minLicense: 'Lead', assignedTechId: 'tech_me', coTechIds: ['tech_two'], assignedVehicleId: 'veh1', assignedEquipmentIds: ['eq1'], servicePlanId: 'plan_1' },
            rows: creating('dispatch_jobs', { ...LEVELS, ...FLEET, ...CUST, dispatch_jobs: [JOB] }) },
        { what: 'an edit naming a level and a crew: likewise', method: 'PUT', qs: { id: 'x1' }, body: { minLicense: 'Lead', assignedTechId: 'tech_two' }, rows: { ...LEVELS, ...FLEET, dispatch_jobs: [JOB] } },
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
        { what: 'a job for a customer at an address they have on file: that one, held as read (state §0.445)', method: 'POST', qs: {}, body: { id: 'x1', customerId: 'c1', title: 'Tune-up', newLocation: { address: '1 main st', city: 'Dallas' } },
            rows: creating('dispatch_jobs', { ...ON, ...CUST, ...DOCK, dispatch_jobs: [{ ...JOB, locationId: 'l1' }] }) },
        // An office save of a job (state §0.445): its links held as they were judged, the units its screen saw, and its address.
        { what: 'a crew over the crew and the reserved units its screen saw: the job’s links held as judged', method: 'PUT', qs: { id: 'x1' }, body: { assignedTechId: 'tech_me', fromCrew: { assignedTechId: 'tech_me', coTechIds: [] }, fromUnits: ['e1'] }, rows: { ...ON, ...TECH, dispatch_jobs: [JOB] } },
        { what: 'a job moved to another customer, at an address of theirs: both still there, the account theirs, no invoice billing the first', method: 'PUT', qs: { id: 'x1' }, body: { customerId: 'c2', locationId: 'l2' },
            rows: { ...ON, accounts: [{ id: 'acc2', ...o, name: 'Beta' }], dispatch_customers: [{ id: 'c2', ...o, name: 'Beta', accountId: 'acc2' }], dispatch_service_locations: [{ id: 'l2', ...o, customerId: 'c2', name: 'Yard', address: '2 Elm St', city: 'Reno' }], dispatch_jobs: [JOB] } },
        { what: 'a job moved to another customer while an invoice bills the first (409)', method: 'PUT', qs: { id: 'x1' }, body: { customerId: 'c2' },
            rows: { ...ON, dispatch_customers: [{ id: 'c2', ...o, name: 'Beta' }], dispatch_jobs: [JOB], invoices: [{ invoiceNumber: 'INV-2026-0001', status: 'issued' }] } },
        { what: 'an address of this job alone, corrected to another street: put right in place, held as this job’s alone', method: 'PUT', qs: { id: 'x1' }, body: { title: 'Tune-up 2', newLocation: { address: '3 Oak St', city: 'Dallas' }, fromAddress: AT_DOCK },
            rows: aloneThere({ ...ON, ...CUST, ...DOCK, dispatch_jobs: [{ ...JOB, locationId: 'l1' }] }) },
        { what: 'an address another job goes to, corrected: a new one for this job', method: 'PUT', qs: { id: 'x1' }, body: { newLocation: { address: '3 Oak St', city: 'Dallas' }, fromAddress: AT_DOCK },
            rows: { ...ON, ...CUST, ...DOCK, dispatch_jobs: [{ ...JOB, locationId: 'l1' }] } },
        { what: 'a move from a status the job has left (409): the address it stands on beside it', method: 'PUT', qs: { id: 'x1' }, body: { status: 'on_site', fromStatus: 'en_route' }, rows: beaten({ ...ON, ...TECH, ...CUST, ...DOCK, dispatch_jobs: [{ ...JOB, locationId: 'l1' }] }) },
        { what: 'a job put on its way, its customer told: the move recorded from the job’s own row, the job read again before a message goes', method: 'PUT', qs: { id: 'x1' }, body: { status: 'en_route' },
            rows: { settings: [{ ...o, extra: { dispatchEnabled: true, customerNotifications: { enabled: true, onTheWayEmail: true, onTheWaySms: true, statusLink: true } } }], ...TECH, ...CUST, dispatch_jobs: [{ ...JOB, wasStatus: 'scheduled', status: 'en_route' }] } },
        { what: "a move, the office's and the technician's, of a job changed meanwhile (409)", method: 'PUT', qs: { id: 'x1' }, body: { status: 'en_route' }, rows: beaten({ ...ON, ...TECH, ...CUST, dispatch_jobs: [JOB] }) },
    ],
    'dispatch-plan-visits': [
        { what: 'an Undo of a visit decided again since, under a new id (409)', method: 'DELETE', qs: { id: 'pv_old', customerId: 'c1', planId: 'plan_1', dueDate: '2026-11-20' },
            rows: beaten({ ...ON, dispatch_plan_visits: [{ id: 'pv_new', ...o, customerId: 'c1', planId: 'plan_1', dueDate: '2026-11-20', action: 'skipped' }] }) },
    ],
    'dispatch-vehicles': [
        { what: "a vehicle given to a technician: both rows, and the technician's last vehicle (state §0.446)", method: 'PUT', qs: { id: 'veh1' }, body: { assignedTechId: 'tech_two' }, rows: { ...ON, ...FLEET } },
        { what: 'a vehicle given to no one: its row, and whoever had it', method: 'PUT', qs: { id: 'veh1' }, body: { assignedTechId: null }, rows: { ...ON, ...FLEET } },
        { what: 'a vehicle sent its technician again: its row held, naming them still', method: 'PUT', qs: { id: 'veh1' }, body: { assignedTechId: 'tech_two' }, rows: { ...ON, ...FLEET, dispatch_vehicles: [{ ...FLEET.dispatch_vehicles[0], assignedTechId: 'tech_two' }] } },
    ],
    'dispatch-technicians': [
        { what: 'a technician given a level and a vehicle: the level held, both rows of the vehicle (state §0.446)', method: 'PUT', qs: { id: 'tech_me' }, body: { licenseLevel: 'Lead', assignedVehicleId: 'veh1' }, rows: { ...LEVELS, ...FLEET } },
        { what: 'a technician given no vehicle: their row, and the vehicle they had', method: 'PUT', qs: { id: 'tech_me' }, body: { assignedVehicleId: null }, rows: { ...ON, ...FLEET } },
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
