import { db } from '../../db/index.js';
import { dispatchCustomers, dispatchServiceLocations, dispatchJobs, invoices } from '../../db/schema.js';
import { fitColumn } from '../../src/utils/columnFit.js';
import { eq, and, ne, notExists, sql } from 'drizzle-orm';
import { verifyAuth } from './auth.mjs';
import { addressesRefused } from '../../src/utils/orgIdentity.js';   // an address named anew reads as one (state §0.430)
import { isRecordId, fitRefusal, shapeRefusal, blankRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { dispatchGate } from './_dispatchGate.mjs';
import { serverErrorBody, withNumberRetry, auditAs, CUSTOMER_ACCOUNT_INDEX, violatesIndex, rowLock, batchLost } from './_lib.mjs';
import { techScopeOf } from './_techScope.mjs';
import { techCustomer } from './_techView.mjs';   // what a Technician is told of a customer (state §0.439)
import { checkLinks, linksStill, linksAsHeld } from './_links.mjs';
import { customersLock } from './_jobDeal.mjs';   // one batch of an org making a customer at a time (state §0.444)
import { naming, keptReply, notDeleted, heldWrite, judgedAgain } from './_dispatchHolds.mjs';
import { accountInDispatch, accountLinkOf } from '../../src/utils/dispatchCustomer.js';
import { listLinksDecided } from '../../src/utils/listLinks.js';
import { defaultPropertyTypeOf } from '../../src/utils/propertyTypes.js';

// One customer for one CRM account (state §0.214; Jeff, 28 Oct: "Refuse it"): a write that names an account
// anew — one the customer does not already hold — is refused (409, nothing written) while another customer of
// this org stands for it, naming that customer. A business with several sites under one account keeps one
// customer and a service location for each. An account the row already holds is never asked again, as a link
// held is not (state §0.199). Since §0.318 (Jeff, 1 Dec: "Block duplicate customers") the database's unique index
// stands under it: two writes at the same instant — the second meets the index — are refused in the same words
// (accountTakenAfter), never a 500; a blank account is no link, stored as none (accountLinkOf). Exported since §0.444:
// dispatch-jobs.mjs makes a customer too, and refuses in the same words.
export async function accountTaken(orgId, accountId, selfId) {
    if (!accountId) return null;
    const [other] = await db.select({ id: dispatchCustomers.id, name: dispatchCustomers.name, customerNumber: dispatchCustomers.customerNumber })
        .from(dispatchCustomers)
        .where(and(eq(dispatchCustomers.orgId, orgId), eq(dispatchCustomers.accountId, accountId), ne(dispatchCustomers.id, selfId)))
        .limit(1);
    return other || null;
}
export const takenReply = (other) => ({ statusCode: 409, headers, body: JSON.stringify({ error: accountInDispatch(other), field: 'accountId' }) });
// A write the index refused (state §0.318): the customer that holds the account now, named — read after the refusal.
export async function accountTakenAfter(err, orgId, accountId, selfId) {
    if (!violatesIndex(err, CUSTOMER_ACCOUNT_INDEX)) throw err;
    const other = await accountTaken(orgId, accountId, selfId);
    return other ? takenReply(other) : { statusCode: 409, headers, body: JSON.stringify({ error: 'That CRM account is already in Dispatch — add this site to its customer as a service location instead.', field: 'accountId' }) };
}

// A create's id this org holds already (state §0.290): an earlier press of the same create landed (its screen keeps the id
// after an answer that proved nothing, §0.263), or two pressed at once — 409 code 'idInUse' with the row as stored, for the
// screen to take; nothing written. Each was an upsert of the whole row: another member's do-not-service, plan or gate code
// set in between was written over. null when this org holds no such row — another org's id is the words alone. Their
// callers await them: a failed read is the handler's 500, never an answer with no row.
async function heldCustomer(orgId, id) {
    const [held] = await db.select().from(dispatchCustomers).where(and(eq(dispatchCustomers.id, id), eq(dispatchCustomers.orgId, orgId)));
    return held ? { statusCode: 409, headers, body: JSON.stringify({ error: 'That customer id is already in use.', code: 'idInUse', customer: normaliseCust(held) }) } : null;
}
async function heldLocation(orgId, id) {
    const [held] = await db.select().from(dispatchServiceLocations).where(and(eq(dispatchServiceLocations.id, id), eq(dispatchServiceLocations.orgId, orgId)));
    return held ? { statusCode: 409, headers, body: JSON.stringify({ error: 'That location id is already in use.', code: 'idInUse', location: normaliseLoc(held) }) } : null;
}

// A customer's CRM account: a live account of this org when a write names it anew (state §0.199) — and since
// §0.201 its service plan and preferred technician.
const CUSTOMER_LINKS = [
    { key: 'accountId', kind: 'account' },
    { key: 'servicePlanId', kind: 'plan' },
    { key: 'preferredTechId', kind: 'technician' },
];
// Its type: one of the org's property types when a write names it anew (state §0.410).
const CUSTOMER_LISTS = [{ key: 'customerType', kind: 'propertyType' }];

const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// Human-readable per-org customer number, e.g. CUST-0001. Assigned SERVER-SIDE
// only: two reps creating customers at the same moment would otherwise generate
// the same number client-side. Immutable once set — the PUT whitelist below
// deliberately omits customerNumber, and POST is a create (state §0.290).
// Previously this selected EVERY customer row in the org and found the maximum in
// JS. Fine at hundreds, wasteful at tens of thousands, and it grew with the table
// on every single create.
//
// The numeric part is extracted and MAX'd in SQL rather than taking MAX() of the
// text: zero-padding only preserves ordering while the digit count is constant, so
// a plain text MAX returns 'CUST-9999' once 'CUST-10001' exists — and would then
// reissue numbers that are already in use. The unique index added earlier would
// catch that, but only as a collision to retry, and every attempt would lose.
//
// Rows whose number does not match the pattern (NULL, or anything hand-edited) are
// ignored by the WHERE, exactly as the old regex ignored them. TRIM matches the
// old code's .trim(): a hand-edited value stored with surrounding whitespace must
// still COUNT, or its number gets reissued to somebody else.
export async function nextCustomerNumber(orgId) {
    const [row] = await db
        .select({ max: sql`MAX(CAST(SUBSTRING(TRIM(${dispatchCustomers.customerNumber}) FROM '^CUST-([0-9]+)$') AS INTEGER))` })
        .from(dispatchCustomers)
        .where(and(
            eq(dispatchCustomers.orgId, orgId),
            sql`TRIM(${dispatchCustomers.customerNumber}) ~ '^CUST-[0-9]+$'`,
        ));
    const max = parseInt(row?.max, 10) || 0;
    return 'CUST-' + String(max + 1).padStart(4, '0');
}

export function normaliseCust(row) {
    return {
        id:                 row.id,
        orgId:              row.orgId               ?? row.org_id,
        accountId:          row.accountId           ?? row.account_id           ?? null,
        customerNumber:     row.customerNumber      ?? row.customer_number      ?? null,
        name:               row.name                ?? '',
        contactName:        row.contactName         ?? row.contact_name         ?? null,
        contactPhone:       row.contactPhone        ?? row.contact_phone        ?? null,
        contactEmail:       row.contactEmail        ?? row.contact_email        ?? null,
        customerType:       row.customerType        ?? row.customer_type        ?? 'commercial',
        billingAddress:     row.billingAddress      ?? row.billing_address      ?? null,
        billingCity:        row.billingCity         ?? row.billing_city         ?? null,
        billingState:       row.billingState        ?? row.billing_state        ?? null,
        billingZip:         row.billingZip          ?? row.billing_zip          ?? null,
        serviceAddress:     row.serviceAddress      ?? row.service_address      ?? null,
        serviceCity:        row.serviceCity         ?? row.service_city         ?? null,
        serviceState:       row.serviceState        ?? row.service_state        ?? null,
        serviceZip:         row.serviceZip          ?? row.service_zip          ?? null,
        serviceAgreement:   row.serviceAgreement    ?? row.service_agreement    ?? 'none',
        agreementExpiry:    row.agreementExpiry     ?? row.agreement_expiry     ?? null,
        servicePlanId:      row.servicePlanId       ?? row.service_plan_id      ?? null,
        planStartDate:      row.planStartDate       ?? row.plan_start_date      ?? null,
        preferredTechId:    row.preferredTechId     ?? row.preferred_tech_id    ?? null,
        doNotService:       row.doNotService        ?? row.do_not_service       ?? false,
        doNotServiceReason: row.doNotServiceReason  ?? row.do_not_service_reason ?? null,
        taxExempt:          row.taxExempt           ?? row.tax_exempt           ?? false,
        taxExemptId:        row.taxExemptId         ?? row.tax_exempt_id        ?? null,
        paymentMethod:      row.paymentMethod       ?? row.payment_method       ?? null,
        creditLimit:        row.creditLimit         ?? row.credit_limit         ?? null,
        notes:              row.notes               ?? null,
        tags:               row.tags                ?? [],
        createdAt:          row.createdAt           ?? row.created_at,
        updatedAt:          row.updatedAt           ?? row.updated_at,
    };
}

export function normaliseLoc(row) {
    return {
        id:            row.id,
        orgId:         row.orgId         ?? row.org_id,
        customerId:    row.customerId    ?? row.customer_id,
        name:          row.name          ?? '',
        address:       row.address       ?? '',
        city:          row.city          ?? '',
        state:         row.state         ?? null,
        zip:           row.zip           ?? null,
        accessNotes:   row.accessNotes   ?? row.access_notes   ?? null,
        locationType:  row.locationType  ?? row.location_type  ?? null,
        squareFeet:    row.squareFeet    ?? row.square_feet    ?? null,
        floors:        row.floors        ?? null,
        isDefault:     row.isDefault     ?? row.is_default     ?? false,
        gateCode:      row.gateCode      ?? row.gate_code      ?? null,
        contactOnSite: row.contactOnSite ?? row.contact_on_site ?? null,
        contactPhone:  row.contactPhone  ?? row.contact_phone  ?? null,
        notes:         row.notes         ?? null,
        createdAt:     row.createdAt     ?? row.created_at,
        updatedAt:     row.updatedAt     ?? row.updated_at,
    };
}

// A customer and a service location as their creates store them: one builder each (state §0.444), for the two creates here and
// for New Job's one request (dispatch-jobs.mjs), which makes either beside its job. `extra`: the org's settings, for its first
// property type.
export const customerRowOf = (orgId, data, customerNumber, extra, now = new Date()) => ({
    id:                 data.id,
    orgId,
    accountId:          data.accountId          ?? null,
    customerNumber,
    name:               data.name,
    contactName:        data.contactName        ?? null,
    contactPhone:       data.contactPhone       ?? null,
    contactEmail:       data.contactEmail       ?? null,
    customerType:       data.customerType       || defaultPropertyTypeOf(extra.dispatchPropertyTypes),
    billingAddress:     data.billingAddress     ?? null,
    billingCity:        data.billingCity        ?? null,
    billingState:       data.billingState       ?? null,
    billingZip:         data.billingZip         ?? null,
    serviceAddress:     data.serviceAddress     ?? null,
    serviceCity:        data.serviceCity        ?? null,
    serviceState:       data.serviceState       ?? null,
    serviceZip:         data.serviceZip         ?? null,
    serviceAgreement:   data.serviceAgreement   ?? 'none',
    agreementExpiry:    data.agreementExpiry    ?? null,
    servicePlanId:      data.servicePlanId      ?? null,
    planStartDate:      data.planStartDate      ?? null,
    preferredTechId:    data.preferredTechId    ?? null,
    doNotService:       data.doNotService       ?? false,
    doNotServiceReason: data.doNotServiceReason ?? null,
    taxExempt:          data.taxExempt          ?? false,
    taxExemptId:        data.taxExemptId        ?? null,
    paymentMethod:      data.paymentMethod      ?? null,
    creditLimit:        data.creditLimit        ?? null,
    notes:              data.notes              ?? null,
    tags:               data.tags ?? [],
    createdAt:          now,
    updatedAt:          now,
});
export const locationRowOf = (orgId, data, now = new Date()) => ({
    id:            data.id,
    orgId,
    customerId:    data.customerId,
    name:          fitColumn(dispatchServiceLocations.name, data.name),   // the job's address, the app's own copy: cut to its column (state §0.335)
    address:       data.address,
    city:          data.city,
    state:         data.state         ?? null,
    zip:           data.zip           ?? null,
    accessNotes:   data.accessNotes   ?? null,
    locationType:  data.locationType  ?? null,
    squareFeet:    data.squareFeet    ?? null,
    floors:        data.floors        ?? null,
    isDefault:     data.isDefault     ?? false,
    gateCode:      data.gateCode      ?? null,
    contactOnSite: data.contactOnSite ?? null,
    contactPhone:  data.contactPhone  ?? null,
    notes:         data.notes         ?? null,
    createdAt:     now,
    updatedAt:     now,
});

const ADDRESSES = [['contactEmail', 'Email']];

// What keeps a customer, or a location, from a delete (state §0.439): a job or an invoice naming it. The delete asks it in its
// own WHERE; what it left is counted for the words (_dispatchHolds.mjs). They went, and the jobs named no one.
const customerHeldBy = (id) => [
    { table: dispatchJobs, where: eq(dispatchJobs.customerId, id), words: ['job', 'jobs'] },
    { table: invoices, where: eq(invoices.customerId, id), words: ['invoice', 'invoices'] },
];
const locationHeldBy = (id) => [{ table: dispatchJobs, where: eq(dispatchJobs.locationId, id), words: ['job', 'jobs'] }];
// What a customer's save names anew, still there and held to the end of its batch (state §0.446): their preferred technician and plan.
const standsOn = (orgId, data, stored) => linksStill(orgId, CUSTOMER_LINKS, data, stored, ['technician', 'plan']);

const PARTS = ['locations'];

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
    const { orgId } = auth;

    // The one Dispatch gate (§0.152, guide §18b46): the module switch, then the
    // role — a sales rep only where the org lets reps use Dispatch; ReadOnly and a
    // Technician read. It replaces the write-only role gate (which let any rep write).
    const gate = await dispatchGate(auth, event, headers);
    if (gate.response) return gate.response;

    // A Technician reads the customers of the jobs they are on, and those
    // customers' service locations — no other (state §0.169): every customer and
    // location of the org was theirs to read. With no technician row linked to
    // them there is nothing of theirs to read (dispatch-jobs answers the same).
    // A read that fails is this handler's 500, in our words (state §0.439): it threw past it, before the try.
    let techScope = null;
    try { if (gate.access === 'tech') techScope = await techScopeOf(orgId, auth.userId); } catch (err) {
        console.error('dispatch-customers error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'dispatch-customers') };
    }
    if (gate.access === 'tech' && !techScope) {
        return { statusCode: 403, headers, body: JSON.stringify({ error: 'No technician record is linked to your account.' }) };
    }

    const params  = event.queryStringParameters || {};
    // ?resource=locations routes to service locations sub-resource
    const resource = params.resource; // 'locations' | undefined

    try {
        // Any other part is none (state §0.445): a PUT or a DELETE to one edited, or deleted, the customer itself.
        if (resource && !PARTS.includes(resource)) return { statusCode: 405, headers, body: JSON.stringify({ error: 'Not a part of customers.' }) };
        // ════════════════════════════════════════════════════
        // SERVICE LOCATIONS sub-resource
        // ════════════════════════════════════════════════════
        if (resource === 'locations') {
            if (event.httpMethod === 'GET') {
                const where = params.customerId
                    ? and(eq(dispatchServiceLocations.orgId, orgId), eq(dispatchServiceLocations.customerId, params.customerId))
                    : eq(dispatchServiceLocations.orgId, orgId);
                const rows = await db.select().from(dispatchServiceLocations).where(where);
                const visible = techScope ? rows.filter((l) => techScope.customerIds.has(l.customerId)) : rows;
                return { statusCode: 200, headers, body: JSON.stringify({ locations: visible.map(normaliseLoc) }) };
            }

            if (event.httpMethod === 'POST') {
                const data = JSON.parse(event.body || '{}');
                if (!isRecordId(data?.id) || !data.customerId || !data.name || !data.address || !data.city) {
                    return { statusCode: 400, headers, body: JSON.stringify({ error: 'id, customerId, name, address, city required' }) };
                }
                // A create only (state §0.290): an id this org holds is answered with its location before its customer is asked.
                const landed = await heldLocation(orgId, data.id);
                if (landed) return landed;
                // A location belongs to one of this org's customers (state §0.166) — the
                // id it names was taken as given.
                const [ownCust] = await db.select({ id: dispatchCustomers.id }).from(dispatchCustomers)
                    .where(and(eq(dispatchCustomers.id, data.customerId), eq(dispatchCustomers.orgId, orgId)));
                if (!ownCust) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Customer not found' }) };
                const row = locationRowOf(orgId, data);
                const misfit = fitRefusal(dispatchServiceLocations, row, headers);
                if (misfit) return misfit;
                // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
                // took (census-D §2C).
                const [inserted] = await db.insert(dispatchServiceLocations).values(row)
                    .onConflictDoNothing({ target: dispatchServiceLocations.id }).returning();
                // Nothing written: the same create landed beside this one, or another org holds the id — the words alone
                // (state §0.166; this crashed, a 500 that said the id was taken elsewhere).
                if (!inserted) {
                    const beside = await heldLocation(orgId, data.id);
                    if (beside) return beside;
                }
                if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That location id is already in use.' }) };
                await auditAs(orgId, auth.userId, { action: 'dispatch_location.created', entityType: 'dispatch_customer', entityId: inserted.customerId, entityName: inserted.name, detail: [inserted.address, inserted.city].filter(Boolean).join(', ') || null });
                return { statusCode: 201, headers, body: JSON.stringify({ location: normaliseLoc(inserted) }) };
            }

            if (event.httpMethod === 'PUT') {
                const id = params.id;
                if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
                const data = JSON.parse(event.body || '{}');
                const blank = blankRefusal(data, ['name', 'address', 'city'], headers);   // what a create requires (state §0.439)
                if (blank) return blank;
                const updates = { updatedAt: new Date() };
                ['name','address','city','state','zip','accessNotes','locationType',
                 'squareFeet','floors','isDefault','gateCode','contactOnSite','contactPhone','notes',
                ].forEach(f => { if (f in data) updates[f] = data[f]; });
                if ('name' in updates) updates.name = fitColumn(dispatchServiceLocations.name, updates.name);   // as the create's (state §0.335)
                const misfit = fitRefusal(dispatchServiceLocations, updates, headers);
                if (misfit) return misfit;
                // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
                // took (census-D §2C).
                const [updated] = await db.update(dispatchServiceLocations).set(updates)
                    .where(and(eq(dispatchServiceLocations.id, id), eq(dispatchServiceLocations.orgId, orgId))).returning();
                if (!updated) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
                await auditAs(orgId, auth.userId, { action: 'dispatch_location.updated', entityType: 'dispatch_customer', entityId: updated.customerId, entityName: updated.name, detail: Object.keys(updates).filter(k => k !== 'updatedAt').join(', ') || null });
                return { statusCode: 200, headers, body: JSON.stringify({ location: normaliseLoc(updated) }) };
            }

            if (event.httpMethod === 'DELETE') {
                const id = params.id;
                if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
                // The row locked first (state §0.444), as a job's create holds it: the delete, a statement of its own, then sees
                // the job made while it waited — one naming this location was left on an address that was gone.
                const [, [gone]] = await db.batch([
                    rowLock(dispatchServiceLocations, id, orgId),
                    db.delete(dispatchServiceLocations)
                        .where(and(eq(dispatchServiceLocations.id, id), eq(dispatchServiceLocations.orgId, orgId), ...locationHeldBy(id).map((h) => notExists(naming(orgId, h)))))
                        .returning({ customerId: dispatchServiceLocations.customerId, name: dispatchServiceLocations.name }),
                ]);
                const kept = gone ? null : await notDeleted(event, handler, headers, orgId, dispatchServiceLocations, id, await keptReply(headers, 'location', orgId, locationHeldBy(id)));
                if (kept) return kept;
                if (gone) await auditAs(orgId, auth.userId, { action: 'dispatch_location.deleted', entityType: 'dispatch_customer', entityId: gone.customerId, entityName: gone.name, detail: null });
                return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
            }
        }

        // ════════════════════════════════════════════════════
        // CUSTOMERS resource (default)
        // ════════════════════════════════════════════════════
        if (event.httpMethod === 'GET') {
            const rows = await db.select().from(dispatchCustomers)
                .where(eq(dispatchCustomers.orgId, orgId));
            const visible = techScope ? rows.filter((c) => techScope.customerIds.has(c.id)) : rows;
            return { statusCode: 200, headers, body: JSON.stringify({ customers: visible.map(normaliseCust).map((c) => (techScope ? techCustomer(c) : c)) }) };
        }

        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body || '{}');
            if (!isRecordId(data?.id) || !data.name) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: 'id and name required' }) };
            }
            // A create only (state §0.290): an id this org holds is answered with its customer before any link is asked — its own
            // account is no "already in Dispatch".
            const landed = await heldCustomer(orgId, data.id);
            if (landed) return landed;
            if ('accountId' in data) data.accountId = accountLinkOf(data.accountId);   // a blank account is no link (§0.318)
            const shaped = shapeRefusal({ tags: 'words' }, data, headers);
            if (shaped) return shaped;
            const stray = addressesRefused(data, ADDRESSES);
            if (stray) return { statusCode: 400, headers, body: JSON.stringify(stray) };
            const listed = listLinksDecided(CUSTOMER_LISTS, data, null, gate.extra);
            if (listed.error) return { statusCode: listed.status, headers, body: JSON.stringify({ error: listed.error, field: listed.field }) };
            // Its account, plan and preferred technician are this org's (state §0.199, §0.201).
            const linked = await checkLinks(CUSTOMER_LINKS, data, null, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            Object.assign(data, linked.set);
            if (data.accountId) {
                const other = await accountTaken(orgId, data.accountId, data.id);
                if (other) return takenReply(other);
            }

            // The number is issued INSIDE the retry, not before it: on a collision
            // the whole read-max-then-insert has to run again, otherwise every
            // attempt would retry with the same losing number.
            const buildRow = (customerNumber) => customerRowOf(orgId, data, customerNumber, gate.extra);

            // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
            // took (census-D §2C).
            const misfit = fitRefusal(dispatchCustomers, buildRow(''), headers);
            if (misfit) return misfit;
            let inserted;
            try {
                inserted = await withNumberRetry(async () => {
                    // On its id alone: a number taken meanwhile is the retry's, never a create that wrote nothing. Behind the
                    // lock every customer is made behind (state §0.444), so a job being made with one waits, then sees this.
                    const row = buildRow(await nextCustomerNumber(orgId));
                    const [made] = await heldWrite([...standsOn(orgId, data, null), customersLock(orgId)],
                        db.insert(dispatchCustomers).values(row).onConflictDoNothing({ target: dispatchCustomers.id }).returning());
                    return made;
                }, { label: 'customer number' });
            } catch (raced) { return batchLost(raced) ? await judgedAgain(raced, event, handler, headers) : await accountTakenAfter(raced, orgId, data.accountId, data.id); }   // the index: the account taken since its check (§0.318)
            // Nothing written: the same create landed beside this one, or another org holds the id — the words alone (state
            // §0.166; this crashed, a 500 that said the id was taken elsewhere).
            if (!inserted) {
                const beside = await heldCustomer(orgId, data.id);
                if (beside) return beside;
            }
            if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That customer id is already in use.' }) };
            await auditAs(orgId, auth.userId, { action: 'dispatch_customer.created', entityType: 'dispatch_customer', entityId: inserted.id, entityName: inserted.name, detail: `${inserted.customerNumber}${inserted.customerType ? ' · ' + inserted.customerType : ''}` });
            return { statusCode: 201, headers, body: JSON.stringify({ customer: normaliseCust(inserted) }) };
        }

        if (event.httpMethod === 'PUT') {
            const id = params.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
            const data = JSON.parse(event.body || '{}');
            const unfit = blankRefusal(data, ['name'], headers) || shapeRefusal({ tags: 'words' }, data, headers);
            if (unfit) return unfit;
            if ('accountId' in data) data.accountId = accountLinkOf(data.accountId);   // a blank account is no link (§0.318)
            // Its account, plan and preferred technician, named anew, are this org's; one the customer already
            // holds is not asked again (state §0.199, §0.201).
            let held = null;
            if ([...CUSTOMER_LINKS, ...CUSTOMER_LISTS].some((l) => l.key in data) || 'contactEmail' in data) {
                [held] = await db.select({ accountId: dispatchCustomers.accountId, servicePlanId: dispatchCustomers.servicePlanId,
                    preferredTechId: dispatchCustomers.preferredTechId, customerType: dispatchCustomers.customerType, contactEmail: dispatchCustomers.contactEmail }).from(dispatchCustomers)
                    .where(and(eq(dispatchCustomers.id, id), eq(dispatchCustomers.orgId, orgId)));
                if (!held) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
                const stray = addressesRefused(data, ADDRESSES, held);   // the one they hold never asked again
                if (stray) return { statusCode: 400, headers, body: JSON.stringify(stray) };
                const listed = listLinksDecided(CUSTOMER_LISTS, data, held, gate.extra);
                if (listed.error) return { statusCode: listed.status, headers, body: JSON.stringify({ error: listed.error, field: listed.field }) };
                const linked = await checkLinks(CUSTOMER_LINKS, data, held, orgId);
                if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
                Object.assign(data, linked.set);
                if (data.accountId && data.accountId !== held.accountId) {
                    const other = await accountTaken(orgId, data.accountId, id);
                    if (other) return takenReply(other);
                }
            }
            const updates = { updatedAt: new Date() };
            ['accountId','name','contactName','contactPhone','contactEmail','customerType',
             'billingAddress','billingCity','billingState','billingZip',
             'serviceAddress','serviceCity','serviceState','serviceZip',
             'serviceAgreement','agreementExpiry','servicePlanId','planStartDate','preferredTechId',
             'doNotService','doNotServiceReason','taxExempt','taxExemptId',
             'paymentMethod','creditLimit','notes',
            ].forEach(f => { if (f in data) updates[f] = data[f]; });
            if ('tags' in data) updates.tags = data.tags ?? [];
            // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
            // took (census-D §2C).
            const misfit = fitRefusal(dispatchCustomers, updates, headers);
            if (misfit) return misfit;
            let updated;
            try {
                [updated] = await heldWrite([...standsOn(orgId, data, held), ...linksAsHeld(orgId, dispatchCustomers, id, data, held, ['preferredTechId'])], db.update(dispatchCustomers).set(updates)
                    .where(and(eq(dispatchCustomers.id, id), eq(dispatchCustomers.orgId, orgId))).returning());
            } catch (raced) { return batchLost(raced) ? await judgedAgain(raced, event, handler, headers) : await accountTakenAfter(raced, orgId, updates.accountId, id); }   // the index: the account taken since its check (§0.318)
            if (!updated) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
            await auditAs(orgId, auth.userId, { action: 'dispatch_customer.updated', entityType: 'dispatch_customer', entityId: updated.id, entityName: updated.name, detail: Object.keys(updates).filter(k => k !== 'updatedAt').join(', ').slice(0, 300) || null });
            return { statusCode: 200, headers, body: JSON.stringify({ customer: normaliseCust(updated) }) };
        }

        if (event.httpMethod === 'DELETE') {
            const id = params.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
            // Locked first, as a location's (state §0.444).
            const [, [gone]] = await db.batch([
                rowLock(dispatchCustomers, id, orgId),
                db.delete(dispatchCustomers)
                    .where(and(eq(dispatchCustomers.id, id), eq(dispatchCustomers.orgId, orgId), ...customerHeldBy(id).map((h) => notExists(naming(orgId, h)))))
                    .returning({ id: dispatchCustomers.id, name: dispatchCustomers.name, customerNumber: dispatchCustomers.customerNumber }),
            ]);
            const kept = gone ? null : await notDeleted(event, handler, headers, orgId, dispatchCustomers, id, await keptReply(headers, 'customer', orgId, customerHeldBy(id)));
            if (kept) return kept;
            if (gone) await auditAs(orgId, auth.userId, { action: 'dispatch_customer.deleted', entityType: 'dispatch_customer', entityId: gone.id, entityName: gone.name, detail: gone.customerNumber });
            return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
        }

        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

    } catch (err) {
        console.error('dispatch-customers error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'dispatch-customers') };
    }
};
