import { db } from '../../db/index.js';
import {
    dispatchJobs,
    dispatchJobLineItems,
    dispatchJobStatusHistory,
    dispatchTechnicians,
    invoices,
} from '../../db/schema.js';
import { eq, and, desc, ne, sql, notExists, getTableColumns } from 'drizzle-orm';
import { verifyAuth, isTechnician } from './auth.mjs';
import { isRecordId, fitRefusal, shapeRefusal, blankRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419), lists that are lists (§0.439)
import { techJob, techLine } from './_techView.mjs';   // what a Technician is told of a job (state §0.439)
import { FINISHED_STATUSES } from '../../src/utils/customerNotifications.js';
import { endAt, endKept } from './_visitEnd.mjs';
import { dispatchGate } from './_dispatchGate.mjs';
import { serverErrorBody, withNumberRetry, getCallerName, auditAs, ownIdTaken, rowLock } from './_lib.mjs';
// Customer-facing notifications (state §0.111): decided and sent AFTER the row
// is written, from the stored before/after rows; never changes the response.
import { notifyCustomer } from './_customerNotify.mjs';
// Whose jobs a Technician's are — one definition for every dispatch read (§0.169).
import { resolveTechnicianId } from './_techScope.mjs';
import { techOnJob, techPatchHolds } from './_techJobs.mjs';
import { techMoveRefusal } from '../../src/utils/techMoves.js';   // a technician's move, from where the job stands (state §0.281)
import { JOB_STATUSES, pressLanded, seenIn, movedWords } from '../../src/utils/jobChanges.js';   // an office save's fromStatus and 'already' (state §0.286), what its screen saw (§0.289)
import { checkLinks } from './_links.mjs';
import { licenseLevelsOf, levelRefused } from '../../src/utils/licenseRank.js';   // a minimum named anew is one of the org's levels (state §0.325)
import { listLinksDecided } from '../../src/utils/listLinks.js';   // a category, type or skill named anew is one of the org's (state §0.410)
import { wordsRefused, JOB_WORDS } from '../../src/utils/dispatchWords.js';   // a priority or a time window named anew is one of its list (state §0.443)
import { requestYear } from './_screenDay.mjs';   // a job number's year (state §0.425)
import { jobDealRefusal } from './_jobDeal.mjs';   // a job for a deal two customers stand for names one of them (state §0.319)

// A job's customer, service location, CRM account and deal: live rows of this org when a write names
// them anew (state §0.199) — and since §0.201 its crew, vehicle, the units reserved for it, its service plan
// and the jobs it follows up or calls back to (never itself). The lead and the co-technicians are one crew:
// a lead swap or a drag that only moves a technician the job holds is not asked again.
const CREW = ['assignedTechId', 'coTechIds'];
const JOB_LINKS = [
    { key: 'customerId', kind: 'customer' },
    { key: 'locationId', kind: 'location' },
    { key: 'accountId', kind: 'account' },
    { key: 'opportunityId', kind: 'deal' },
    { key: 'assignedTechId', kind: 'technician', heldFrom: CREW },
    { key: 'coTechIds', kind: 'technician', shape: 'many', heldFrom: CREW },
    { key: 'assignedVehicleId', kind: 'vehicle' },
    { key: 'assignedEquipmentIds', kind: 'equipment', shape: 'many' },
    { key: 'servicePlanId', kind: 'plan' },
    { key: 'followUpJobId', kind: 'job', notSelf: true },
    { key: 'parentJobId', kind: 'job', notSelf: true },
];
// The shape of its lists: none of these columns refuses another (state §0.439).
const JOB_SHAPES = { needSkills: 'words', coTechIds: 'words', equipmentIds: 'words', assignedEquipmentIds: 'words', tags: 'words', customFields: 'record' };
// Its category, type and required skills: entries of the org's lists when a write names them anew (state §0.410).
const JOB_LISTS = [{ key: 'trade', kind: 'category' }, { key: 'jobType', kind: 'jobType' }, { key: 'needSkills', kind: 'skill', shape: 'many' }];

const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// Exported (state §0.149): quote-to-job.mjs and invoices.mjs answer with a job
// in the same shape this file does.
export function normaliseJob(row) {
    return {
        id:               row.id,
        orgId:            row.orgId             ?? row.org_id,
        jobNumber:        row.jobNumber         ?? row.job_number         ?? null,
        quoteId:          row.quoteId           ?? row.quote_id           ?? null,
        publicToken:      row.publicToken       ?? row.public_token       ?? null,
        customerNotifications: Array.isArray(row.customerNotifications ?? row.customer_notifications) ? (row.customerNotifications ?? row.customer_notifications) : [],
        customerId:       row.customerId        ?? row.customer_id,
        locationId:       row.locationId        ?? row.location_id        ?? null,
        accountId:        row.accountId         ?? row.account_id         ?? null,
        opportunityId:    row.opportunityId     ?? row.opportunity_id     ?? null,
        title:            row.title             ?? '',
        description:      row.description       ?? null,
        trade:            row.trade             ?? '',
        jobType:          row.jobType           ?? row.job_type           ?? '',
        status:           row.status            ?? 'unscheduled',
        priority:         row.priority          ?? 'normal',
        scheduledDate:    row.scheduledDate     ?? row.scheduled_date     ?? null,
        scheduledStart:   row.scheduledStart    ?? row.scheduled_start    ?? null,
        scheduledEnd:     row.scheduledEnd      ?? row.scheduled_end      ?? null,
        timeSlot:         row.timeSlot          ?? row.time_slot          ?? 'anytime',
        actualStart:      row.actualStart       ?? row.actual_start       ?? null,
        actualEnd:        row.actualEnd         ?? row.actual_end         ?? null,
        durationMinutes:  row.durationMinutes   ?? row.duration_minutes   ?? null,
        crewSize:         row.crewSize          ?? row.crew_size          ?? null,
        minLicense:       row.minLicense        ?? row.min_license        ?? null,
        requiredVehicleType: row.requiredVehicleType ?? row.required_vehicle_type ?? null,
        servicePlanId:    row.servicePlanId     ?? row.service_plan_id     ?? null,
        planDueDate:      row.planDueDate       ?? row.plan_due_date       ?? null,
        needSkills:       row.needSkills        ?? row.need_skills        ?? [],
        assignedTechId:   row.assignedTechId    ?? row.assigned_tech_id   ?? null,
        assignedVehicleId:row.assignedVehicleId ?? row.assigned_vehicle_id ?? null,
        coTechIds:        row.coTechIds         ?? row.co_tech_ids        ?? [],
        equipmentIds:     row.equipmentIds      ?? row.equipment_ids      ?? [],
        assignedEquipmentIds: row.assignedEquipmentIds ?? row.assigned_equipment_ids ?? [],
        laborHours:       row.laborHours        ?? row.labor_hours        ?? null,
        laborCost:        row.laborCost         ?? row.labor_cost         ?? null,
        materialCost:     row.materialCost      ?? row.material_cost      ?? null,
        totalCost:        row.totalCost         ?? row.total_cost         ?? null,
        invoiceAmount:    row.invoiceAmount      ?? row.invoice_amount     ?? null,
        invoiceStatus:    row.invoiceStatus      ?? row.invoice_status     ?? 'none',
        invoicePaidAt:    row.invoicePaidAt      ?? row.invoice_paid_at    ?? null,
        customerPoNumber: row.customerPoNumber   ?? row.customer_po_number ?? null,
        techNotes:        row.techNotes          ?? row.tech_notes         ?? null,
        completionNotes:  row.completionNotes    ?? row.completion_notes   ?? null,
        customerSignature:row.customerSignature  ?? row.customer_signature ?? false,
        photosCount:      row.photosCount        ?? row.photos_count       ?? 0,
        requiresFollowUp: row.requiresFollowUp   ?? row.requires_follow_up ?? false,
        followUpJobId:    row.followUpJobId      ?? row.follow_up_job_id   ?? null,
        parentJobId:      row.parentJobId        ?? row.parent_job_id      ?? null,
        tags:             row.tags               ?? [],
        customFields:     row.customFields       ?? row.custom_fields      ?? {},
        createdBy:        row.createdBy          ?? row.created_by         ?? null,
        dispatchedBy:     row.dispatchedBy       ?? row.dispatched_by      ?? null,
        createdAt:        row.createdAt          ?? row.created_at,
        updatedAt:        row.updatedAt          ?? row.updated_at,
    };
}

function normaliseLineItem(row) {
    return {
        id:          row.id,
        orgId:       row.orgId      ?? row.org_id,
        jobId:       row.jobId      ?? row.job_id,
        itemType:    row.itemType   ?? row.item_type   ?? 'part',
        description: row.description ?? '',
        partNumber:  row.partNumber  ?? row.part_number ?? null,
        quantity:    row.quantity    ?? '1',
        unitPrice:   row.unitPrice   ?? row.unit_price  ?? '0',
        totalPrice:  row.totalPrice  ?? row.total_price ?? '0',
        taxable:     row.taxable     ?? true,
        sortOrder:   row.sortOrder   ?? row.sort_order  ?? 0,
        createdAt:   row.createdAt   ?? row.created_at,
        updatedAt:   row.updatedAt   ?? row.updated_at,
    };
}

// Write a status history record when a job status changes
// The job as a notice left it — its status link and the trail of what was sent (_customerNotify.mjs writes both) — read
// once more after the notice; a read that fails answers the job as written (state §0.268): the save landed, and a 500
// would say it may not have.
async function jobAfterNotice(orgId, jobId, written) {
    try {
        const [after] = await db.select().from(dispatchJobs).where(and(eq(dispatchJobs.id, jobId), eq(dispatchJobs.orgId, orgId)));
        return after || written;
    } catch (e) {
        console.warn('[dispatch-jobs] the job after its notice could not be read; answered as written', e?.message);
        return written;
    }
}

async function recordStatusChange(orgId, jobId, fromStatus, toStatus, changedBy, note) {
    await db.insert(dispatchJobStatusHistory).values({
        id:         `sh_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,
        orgId,
        jobId,
        fromStatus: fromStatus ?? null,
        toStatus,
        changedBy:  changedBy ?? null,
        note:       note ?? null,
        createdAt:  new Date(),
    }).catch(() => {}); // non-fatal
}

// Human-readable job number, JOB-2026-0042. Same rules as customerNumber:
// assigned SERVER-SIDE only (two dispatchers creating jobs at once would collide
// client-side), immutable once set, and sequential per org per year.
// See nextCustomerNumber for why the numeric part is extracted rather than taking
// MAX() of the text. Here the year prefix also narrows the scan to the current
// year's rows instead of the whole table.
export async function nextJobNumber(orgId, year) {
    const prefix = `JOB-${year}-`;
    const [row] = await db
        .select({ max: sql`MAX(CAST(SUBSTRING(TRIM(${dispatchJobs.jobNumber}) FROM ${'^' + prefix + '([0-9]+)$'}) AS INTEGER))` })
        .from(dispatchJobs)
        .where(and(
            eq(dispatchJobs.orgId, orgId),
            sql`TRIM(${dispatchJobs.jobNumber}) ~ ${'^' + prefix + '[0-9]+$'}`,
        ));
    const max = parseInt(row?.max, 10) || 0;
    return prefix + String(max + 1).padStart(4, '0');
}

// ── Technician scoping ────────────────────────────────────────────────────────
// A Technician is a mobile/field user, scoped to the jobs they are on — the lead
// or a co-tech. resolveTechnicianId (_techScope.mjs) finds their technician row;
// techOnJob (_techJobs.mjs) is the one test of "their job", shared with the
// customers and time-off reads (state §0.169). It reads a co-tech list stored as
// jsonb TEXT, which most rows hold: the copy here read it as an array and matched
// no co-tech.

// The ONLY fields a technician may write, on a job assigned to them. Everything
// else — reassignment, scheduling, customer, pricing — stays with dispatch.
const TECH_WRITABLE = ['status', 'techNotes', 'completionNotes', 'photosCount', 'customerSignature'];

// Progress transitions a technician may perform. They may move a job forward
// through their own day and pause it; they may not cancel it or return it to
// unscheduled, both of which are dispatch decisions.
const TECH_STATUS_ALLOWED = ['en_route', 'on_site', 'paused', 'completed'];
// And where each comes from (state §0.281): the job card's moves, one rule (src/utils/techMoves.js) — checked on the job as
// read, which the write then claims by its stamp (§0.278).

// A technician's write that missed the job as its check read it (state §0.278): what stands now decides. The job gone,
// or no longer theirs — a dispatcher took them off it after the check — answers 404, as every technician read of a job
// not theirs answers. What the body names already stored — a press in flight with this one made it — is done: code
// 'already', with the job as stored (theirs to read) — compared against the row itself, never its normalised copy (the
// review: normaliseJob reads a stored NULL signature as false, so a false sent over it read as done). Else the job
// changed since it was read: said, nothing written. Its callers await it: a failed re-read is the handler's 500.
async function missedTechJob(orgId, id, myTechId, data) {
    const [now] = await db.select().from(dispatchJobs).where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId)));
    const job = now ? normaliseJob(now) : null;
    if (!job || !techOnJob(job, myTechId)) return { statusCode: 404, headers, body: JSON.stringify({ error: 'This job is no longer assigned to you. Nothing was saved; reload to see your jobs.' }) };
    const status = String(job.status || 'unscheduled').replace(/_/g, ' ');
    if (techPatchHolds(now, data)) return { statusCode: 409, headers, body: JSON.stringify({ error: 'status' in data ? `This job is ${status} already.` : 'This job holds what you sent already.', code: 'already', job: techJob(job) }) };
    // With the job as stored (state §0.281), theirs to read: the card shows it — and its buttons what the job now offers.
    return { statusCode: 409, headers, body: JSON.stringify({ error: `This job changed since you opened it — it is ${status} now. Nothing was saved.`, code: 'stale', job: techJob(job) }) };
}

// The invoice that keeps a job (state §0.439): any not void. Its delete left an issued or paid one naming no job.
const invoiceKeeping = async (orgId, jobId) => (await db.select({ number: invoices.invoiceNumber, status: invoices.status }).from(invoices)
    .where(and(eq(invoices.orgId, orgId), eq(invoices.jobId, jobId), ne(invoices.status, 'void'))).limit(1))[0] || null;
const keptReply = (inv) => ({ statusCode: 409, headers, body: JSON.stringify({ code: 'inUse', error: inv.status === 'paid'
    ? `${inv.number} on this job is paid, so the job stays on record. Nothing was deleted.`
    : `${inv.number} on this job is ${inv.status === 'draft' ? 'a draft' : 'issued'}. Void it before deleting the job. Nothing was deleted.` }) });

// The office's write and the job it replaced, in one transaction (state §0.285; OPEN_ITEMS §4.8, §0.278's found (a)): the
// row locked and read, then written — the history's from-status, the customer notice's `before` and the audit's move were
// decided on the PUT's read, and a move another member made between (a second dispatcher, a technician's Start travel)
// was written over unseen in them: a move recorded from a status the job no longer held, the customer told twice. Under
// the lock a second write waits and reads the first's job. The save still lands, as before. One statement (the review): a
// select and an update in a batch each took their own snapshot, so a job deleted and made again with its id between them
// came back written with nothing replaced — the PUT's 500 over a save that landed; here the update writes only the row its
// own locked read found. `before` is the job as written, its status and appointment as they were (all the history, the
// notice's plan and the audit read of it). → { before, written }, both null when the job is gone. Its callers await it.
// `fromStatus` (state §0.286): a save that moves the status names where its screen saw the job; the locked read finds the
// job only while it stands there — a save behind another member's move writes nothing (missedOfficeJob says what). And
// the appointment and the crew its screen saw, when it names them (state §0.289): `seen` is seenIn's.
const textIs = (col, none, v) => sql`coalesce(nullif(${col}, ''), ${none}) = ${v}`;
// A co-technician list as stored — a list, JSON text of one, or one id — compared as the ids the screen reads of it
// (jobChanges.js crewOf over the read's own parse): JSON text of nothing is none.
const co = dispatchJobs.coTechIds;
const coList = sql`case when jsonb_typeof(${co}) = 'array' then ${co}
    when jsonb_typeof(${co}) <> 'string' then '[]'::jsonb
    when not ((${co} #>> '{}') is json) then jsonb_build_array(${co} #>> '{}')
    when jsonb_typeof((${co} #>> '{}')::jsonb) = 'array' then (${co} #>> '{}')::jsonb
    when jsonb_typeof((${co} #>> '{}')::jsonb) = 'string' then jsonb_build_array((${co} #>> '{}')::jsonb)
    else '[]'::jsonb end`;
const coCrew = sql`coalesce((select jsonb_agg(t.e order by t.n) from jsonb_array_elements(${coList}) with ordinality as t(e, n) where jsonb_typeof(t.e) = 'string' and t.e <> '""'::jsonb), '[]'::jsonb)`;
// What the server sets beside an office save, from the job it replaces (state §0.439): when a visit finished — the public
// link's two weeks are counted from it, and were counted from the last write, so marking an invoice paid opened a closed
// link again; back to work, none. A job moved to another customer drops its link: the first one's showed the second's address.
const besideOf = (updates) => ({
    ...('actualEnd' in updates ? {} : { actualEnd: 'status' in updates ? endAt(updates.status) : endKept }),
    ...('customerId' in updates ? { publicToken: sql`case when ${dispatchJobs.customerId} = ${updates.customerId} then ${dispatchJobs.publicToken} end` } : {}),
});
async function officeWrite(orgId, id, updates, saw = {}) {
    const a = saw.appointment, c = saw.crew;
    const seen = and(
        saw.status === undefined ? undefined : textIs(dispatchJobs.status, 'unscheduled', saw.status),
        a && and(textIs(dispatchJobs.scheduledDate, '', a.scheduledDate), textIs(dispatchJobs.scheduledStart, '', a.scheduledStart),
            textIs(dispatchJobs.scheduledEnd, '', a.scheduledEnd), textIs(dispatchJobs.timeSlot, 'anytime', a.timeSlot),
            sql`coalesce(${dispatchJobs.durationMinutes}::text, '') = ${String(a.durationMinutes)}`),
        c && and(textIs(dispatchJobs.assignedTechId, '', c.assignedTechId), sql`${coCrew} = ${JSON.stringify(c.coTechIds)}::jsonb`));
    const was = db.$with('replaced').as(db.select({
        wasId: dispatchJobs.id, wasStatus: dispatchJobs.status, wasDate: dispatchJobs.scheduledDate,
        wasStart: dispatchJobs.scheduledStart, wasSlot: dispatchJobs.timeSlot,
    }).from(dispatchJobs).where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId), seen)).for('update'));
    const [row] = await db.with(was).update(dispatchJobs).set({ ...updates, ...besideOf(updates) }).from(was)
        .where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId), eq(dispatchJobs.id, was.wasId)))
        .returning({ ...getTableColumns(dispatchJobs), wasStatus: was.wasStatus, wasDate: was.wasDate, wasStart: was.wasStart, wasSlot: was.wasSlot });
    if (!row) return { before: null, written: null };
    const { wasStatus, wasDate, wasStart, wasSlot, ...written } = row;
    return { before: { ...written, status: wasStatus, scheduledDate: wasDate, scheduledStart: wasStart, timeSlot: wasSlot }, written };
}

// An office write that wrote nothing (state §0.286): what stands now decides. The job gone — 404, as before. The job
// holding every value the save would set — an earlier press of it landed, its answer lost — is done: code 'already', the
// job as stored (compared with the row itself, by jobChanges.js's one rule per column). Else the job moved since its screen
// read it: code 'stale', the job as stored for the screen to show, nothing written — no history, no notice, no audit.
// Its callers await it: a failed re-read is the handler's 500.
async function missedOfficeJob(orgId, id, updates, saw) {
    const [now] = await db.select().from(dispatchJobs).where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId)));
    if (!now) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
    const job = normaliseJob(now);
    const status = String(now.status || 'unscheduled').replace(/_/g, ' ');
    if (pressLanded(now, updates, saw)) return { statusCode: 409, headers, body: JSON.stringify({ error: 'status' in updates ? `This job is ${status} already.` : 'This job holds what you sent already.', job, code: 'already' }) };
    return { statusCode: 409, headers, body: JSON.stringify({ error: movedWords(now, saw), job, code: 'stale' }) };
}

// A create's id this org holds already (state §0.290): an earlier press of the same create landed (New Job keeps its id after
// an answer that proved nothing, §0.263), or two pressed at once — 409 code 'idInUse' with the job as stored, for the
// screen to take; nothing written. It was an upsert of the whole row: another member's schedule and crew given in between
// were written over. null when this org holds no such job — another org's id is the words alone. Its callers await it: a
// failed read is the handler's 500, never an answer with no job.
async function heldJob(orgId, id) {
    const [held] = await db.select().from(dispatchJobs).where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId)));
    return held ? { statusCode: 409, headers, body: JSON.stringify({ error: 'That job id is already in use.', code: 'idInUse', job: normaliseJob(held) }) } : null;
}

const PARTS = { lineitems: ['GET', 'POST', 'DELETE'], history: ['GET'] };

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
    const { orgId, userId } = auth;

    // Technicians are the one role allowed past the gate's write check here, and only so
    // that the narrow per-field path below can run. Every other endpoint denies
    // them by default.
    const tech = isTechnician(auth.userRole);
    const gate = await dispatchGate(auth, event, headers, { allowTechnician: true });
    if (gate.response) return gate.response;

    // A read that fails is this handler's 500, in our words (state §0.439): it threw past it, before the try.
    let myTechId = null;
    try { if (tech) myTechId = await resolveTechnicianId(orgId, userId); } catch (err) {
        console.error('dispatch-jobs error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'dispatch-jobs') };
    }
    if (tech && !myTechId) {
        // Role granted but no technician record linked to this user — they own
        // nothing, so there is nothing legitimate to read or write.
        return { statusCode: 403, headers, body: JSON.stringify({ error: 'No technician record is linked to your account.' }) };
    }
    if (tech && (event.httpMethod === 'POST' || event.httpMethod === 'DELETE')) {
        return { statusCode: 403, headers, body: JSON.stringify({ error: 'Technicians cannot create or delete jobs.' }) };
    }

    const params   = event.queryStringParameters || {};
    const resource = params.resource; // 'lineitems' | 'history' | undefined

    // A Technician reads a job's line items and history only for a job they are on
    // (state §0.169) — the list and a single job were scoped, these two read any
    // job's by id. 404, as a single job answers, so job ids cannot be probed.
    const techMayReadJob = async (jobId) => {
        if (!tech) return true;
        const [row] = await db.select().from(dispatchJobs)
            .where(and(eq(dispatchJobs.id, jobId), eq(dispatchJobs.orgId, orgId)));
        return !!row && techOnJob(normaliseJob(row), myTechId);
    };

    try {
        // A deal's hold (state §0.319): New Job asks it as soon as a deal is on its form, before any customer is made, so
        // the field, its Save and this endpoint's own create read the deal's customers alike — the org's lists, never a
        // rep's narrowed ones (the review). { hold: null }, or the 409's body a job naming none of them would meet.
        if (event.httpMethod === 'GET' && params.dealCustomers) {
            if (tech) return { statusCode: 403, headers, body: JSON.stringify({ error: 'Technicians cannot create or delete jobs.' }) };
            return { statusCode: 200, headers, body: JSON.stringify({ hold: await jobDealRefusal(orgId, String(params.dealCustomers), null) }) };
        }
        // Each part answers its own methods (state §0.439): a PUT to a job's line items edited the job itself.
        if (resource && !(PARTS[resource] || []).includes(event.httpMethod)) return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

        // ════════════════════════════════════════════════════
        // LINE ITEMS sub-resource  ?resource=lineitems&jobId=xxx
        // ════════════════════════════════════════════════════
        if (resource === 'lineitems') {
            if (event.httpMethod === 'GET') {
                if (!params.jobId) return { statusCode: 400, headers, body: JSON.stringify({ error: 'jobId required' }) };
                if (!(await techMayReadJob(params.jobId))) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
                const rows = await db.select().from(dispatchJobLineItems)
                    .where(and(eq(dispatchJobLineItems.orgId, orgId), eq(dispatchJobLineItems.jobId, params.jobId)));
                return { statusCode: 200, headers, body: JSON.stringify({ lineItems: rows.filter((r) => !tech || r.itemType !== 'discount').map((r) => (tech ? techLine(normaliseLineItem(r)) : normaliseLineItem(r))) }) };
            }

            if (event.httpMethod === 'POST') {
                const data = JSON.parse(event.body || '{}');
                if (!isRecordId(data?.id) || !data.jobId || !data.description) {
                    return { statusCode: 400, headers, body: JSON.stringify({ error: 'id, jobId, description required' }) };
                }
                // A line item belongs to one of this org's jobs (state §0.166) — the
                // id it names was taken as given.
                const [ownJob] = await db.select({ id: dispatchJobs.id }).from(dispatchJobs)
                    .where(and(eq(dispatchJobs.id, data.jobId), eq(dispatchJobs.orgId, orgId)));
                if (!ownJob) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Job not found' }) };
                const row = {
                    id:          data.id,
                    orgId,
                    jobId:       data.jobId,
                    itemType:    data.itemType    ?? 'part',
                    description: data.description,
                    partNumber:  data.partNumber  ?? null,
                    quantity:    data.quantity    ?? '1',
                    unitPrice:   data.unitPrice   ?? '0',
                    totalPrice:  data.totalPrice  ?? '0',
                    taxable:     data.taxable     ?? true,
                    sortOrder:   data.sortOrder   ?? 0,
                    createdAt:   new Date(),
                    updatedAt:   new Date(),
                };
                // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
                // took (census-D §2C).
                const misfit = fitRefusal(dispatchJobLineItems, row, headers);
                if (misfit) return misfit;
                const [inserted] = await db.insert(dispatchJobLineItems).values(row)
                    .onConflictDoNothing({ target: dispatchJobLineItems.id }).returning();
                // A create alone (state §0.419): an id this org held was written over whole, and its line moved to the job the body named.
                if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That line item id is already in use.', ...(await ownIdTaken(dispatchJobLineItems, row.id, orgId) ? { code: 'idInUse' } : {}) }) };
                await auditAs(orgId, userId, { action: 'dispatch_job.line_item_added', entityType: 'dispatch_job', entityId: data.jobId, entityName: inserted.description, detail: `${inserted.itemType} · qty ${inserted.quantity} · $${Number(inserted.totalPrice || 0).toLocaleString()}` });
                return { statusCode: 201, headers, body: JSON.stringify({ lineItem: normaliseLineItem(inserted) }) };
            }

            if (event.httpMethod === 'DELETE') {
                const id = params.id;
                if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
                const [gone] = await db.delete(dispatchJobLineItems)
                    .where(and(eq(dispatchJobLineItems.id, id), eq(dispatchJobLineItems.orgId, orgId)))
                    .returning({ jobId: dispatchJobLineItems.jobId, description: dispatchJobLineItems.description, itemType: dispatchJobLineItems.itemType });
                if (gone) await auditAs(orgId, userId, { action: 'dispatch_job.line_item_removed', entityType: 'dispatch_job', entityId: gone.jobId, entityName: gone.description, detail: gone.itemType });
                return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
            }
        }

        // ════════════════════════════════════════════════════
        // STATUS HISTORY sub-resource  ?resource=history&jobId=xxx
        // ════════════════════════════════════════════════════
        if (resource === 'history') {
            if (!params.jobId) return { statusCode: 400, headers, body: JSON.stringify({ error: 'jobId required' }) };
            if (!(await techMayReadJob(params.jobId))) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
            const rows = await db.select().from(dispatchJobStatusHistory)
                .where(and(eq(dispatchJobStatusHistory.orgId, orgId), eq(dispatchJobStatusHistory.jobId, params.jobId)))
                .orderBy(desc(dispatchJobStatusHistory.createdAt));
            return { statusCode: 200, headers, body: JSON.stringify({ history: rows }) };
        }

        // ════════════════════════════════════════════════════
        // JOBS resource (default)
        // ════════════════════════════════════════════════════
        if (event.httpMethod === 'GET') {
            // ?id=xxx  →  single job
            if (params.id) {
                const [row] = await db.select().from(dispatchJobs)
                    .where(and(eq(dispatchJobs.id, params.id), eq(dispatchJobs.orgId, orgId)));
                if (!row) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
                const one = normaliseJob(row);
                // 404 rather than 403: a technician should not be able to probe
                // which job ids exist in the org.
                if (tech && !techOnJob(one, myTechId)) {
                    return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
                }
                return { statusCode: 200, headers, body: JSON.stringify({ job: tech ? techJob(one) : one }) };
            }
            // List. Technicians see only their own assignments.
            const rows = await db.select().from(dispatchJobs)
                .where(eq(dispatchJobs.orgId, orgId))
                .orderBy(desc(dispatchJobs.createdAt));
            const all = rows.map(normaliseJob);
            const visible = tech ? all.filter(j => techOnJob(j, myTechId)) : all;
            return { statusCode: 200, headers, body: JSON.stringify({ jobs: tech ? visible.map(techJob) : visible }) };
        }

        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body || '{}');
            if (!isRecordId(data?.id) || !data.customerId || !data.title) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: 'id, customerId, title required' }) };
            }
            // A status is one of the job's (state §0.286, the review): one stored outside them made every later move a 400 —
            // a screen names it as the status it moved from, and no such status passes.
            if (data.status != null && !JOB_STATUSES.includes(data.status)) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: `status is one of: ${JOB_STATUSES.join(', ')}.`, field: 'status' }) };
            }

            const shaped = shapeRefusal(JOB_SHAPES, data, headers);
            if (shaped) return shaped;
            // A create only (state §0.290): an id this org holds is answered with its job before any link is asked — one deleted
            // since is no refusal of a create that landed.
            const landed = await heldJob(orgId, data.id);
            if (landed) return landed;
            const word = wordsRefused(JOB_WORDS, data, null);
            if (word) return { statusCode: 400, headers, body: JSON.stringify(word) };
            // A minimum licence it names is one of the org's levels, exactly as crew scoring ranks it (state §0.325): none is a
            // pick; the levels are the ones the gate read with the org's settings.
            const badLevel = levelRefused(data.minLicense, null, licenseLevelsOf(gate.extra), 'minLicense');
            if (badLevel) return { statusCode: badLevel.status, headers, body: JSON.stringify({ error: badLevel.error, field: badLevel.field }) };
            const listed = listLinksDecided(JOB_LISTS, data, null, gate.extra);
            if (listed.error) return { statusCode: listed.status, headers, body: JSON.stringify({ error: listed.error, field: listed.field }) };
            // Each link it names is one of this org's (state §0.199).
            const linked = await checkLinks(JOB_LINKS, data, null, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            Object.assign(data, linked.set);
            // A deal two customers stand for (state §0.319; Jeff, 1 Dec: "Pick one of them"): the job names one of them, else
            // 409 code 'dealCustomers' naming them, nothing written — never a 404 a screen would drop a copied deal over.
            if (data.opportunityId) {
                const dealRefused = await jobDealRefusal(orgId, data.opportunityId, data.customerId);
                if (dealRefused) return { statusCode: 409, headers, body: JSON.stringify(dealRefused) };
            }

            // jobNumber is issued inside the retry below, so a collision re-reads
            // the maximum instead of retrying with the same losing number.
            const buildRow = (jobNumber) => ({
                id:               data.id,
                orgId,
                jobNumber,
                customerId:       data.customerId,
                locationId:       data.locationId       ?? null,
                accountId:        data.accountId        ?? null,
                opportunityId:    data.opportunityId    ?? null,
                title:            data.title,
                description:      data.description      ?? null,
                trade:            data.trade            ?? '',
                jobType:          data.jobType          ?? '',
                status:           data.status           ?? 'unscheduled',
                priority:         data.priority         ?? 'normal',
                scheduledDate:    data.scheduledDate    ?? null,
                scheduledStart:   data.scheduledStart   ?? null,
                scheduledEnd:     data.scheduledEnd     ?? null,
                timeSlot:         data.timeSlot         ?? 'anytime',
                actualStart:      null,
                actualEnd:        FINISHED_STATUSES.has(data.status) ? new Date() : null,   // one filed as done finished now (state §0.439)
                durationMinutes:  data.durationMinutes  ?? null,
                crewSize:         data.crewSize         ?? null,
                minLicense:       data.minLicense       ?? null,
                requiredVehicleType: data.requiredVehicleType ?? null,
                servicePlanId:    data.servicePlanId    ?? null,
                planDueDate:      data.planDueDate      ?? null,
                needSkills:       JSON.stringify(data.needSkills   ?? []),
                assignedTechId:   data.assignedTechId   ?? null,
                assignedVehicleId:data.assignedVehicleId ?? null,
                coTechIds:        JSON.stringify(data.coTechIds     ?? []),
                equipmentIds:     JSON.stringify(data.equipmentIds  ?? []),
                assignedEquipmentIds: JSON.stringify(data.assignedEquipmentIds ?? []),
                laborHours:       data.laborHours        ?? null,
                laborCost:        data.laborCost         ?? null,
                materialCost:     data.materialCost      ?? null,
                totalCost:        data.totalCost         ?? null,
                // The mirror of its invoice, which only invoices.mjs writes (§18b44; state §0.439): a new job has none.
                invoiceAmount:    null,
                invoiceStatus:    'none',
                invoicePaidAt:    null,
                customerPoNumber: data.customerPoNumber  ?? null,
                techNotes:        data.techNotes         ?? null,
                completionNotes:  data.completionNotes   ?? null,
                customerSignature:data.customerSignature ?? false,
                photosCount:      data.photosCount       ?? 0,
                requiresFollowUp: data.requiresFollowUp  ?? false,
                followUpJobId:    data.followUpJobId     ?? null,
                parentJobId:      data.parentJobId       ?? null,
                tags:             JSON.stringify(data.tags         ?? []),
                customFields:     JSON.stringify(data.customFields ?? {}),
                // Who made it is the caller, stamped here — the body named anyone
                // (state §0.172). Nothing stamps dispatchedBy: the status
                // history records who moved each status, server-side.
                createdBy:        userId ?? null,
                dispatchedBy:     null,
                createdAt:        new Date(),
                updatedAt:        new Date(),
            });

            const misfit = fitRefusal(dispatchJobs, buildRow(''), headers);
            if (misfit) return misfit;
            const { row, written } = await withNumberRetry(async () => {
                const r = buildRow(await nextJobNumber(orgId, requestYear(event)));
                // On its id alone: a number taken meanwhile is the retry's, never a create that wrote nothing.
                const [w] = await db.insert(dispatchJobs).values(r).onConflictDoNothing({ target: dispatchJobs.id }).returning();
                return { row: r, written: w };
            }, { label: 'job number' });

            // Nothing written: the same create landed beside this one (this org's, answered with its job), or another org holds
            // the id (state §0.166 — the status history, customer notice and audit below went on regardless): the words alone.
            if (!written) {
                const beside = await heldJob(orgId, data.id);
                if (beside) return beside;
            }
            if (!written) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That job id is already in use.' }) };

            // The history and the audit row before the notice (state §0.439): a mail service that never answered left neither.
            await recordStatusChange(orgId, data.id, null, row.status, userId, 'Job created');
            await auditAs(orgId, userId, { action: 'dispatch_job.created', entityType: 'dispatch_job', entityId: written.id, entityName: `${written.jobNumber} · ${written.title || 'Untitled'}`, detail: `${written.status}${written.jobType ? ' · ' + written.jobType : ''}${written.scheduledDate ? ' · ' + written.scheduledDate : ''}` });
            // A job created already scheduled confirms the appointment (§0.111).
            await notifyCustomer({ orgId, before: null, after: written, actorName: await getCallerName(userId, orgId) });
            const inserted = await jobAfterNotice(orgId, data.id, written);

            return { statusCode: 201, headers, body: JSON.stringify({ job: normaliseJob(inserted) }) };
        }

        if (event.httpMethod === 'PUT') {
            const id = params.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };

            // Fetch current status before update (for history) — with its last edit as text, the stamp a technician's
            // write claims the job by (state §0.278).
            const [read] = await db.select({ ...getTableColumns(dispatchJobs), stamp: sql`${dispatchJobs.updatedAt}::text` }).from(dispatchJobs)
                .where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId)));
            const stamp = read?.stamp;
            const current = read ? (({ stamp: _stamp, ...row }) => row)(read) : null;
            if (!current) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };

            const data    = JSON.parse(event.body || '{}');
            const updates = { updatedAt: new Date() };

            // Technician path: own job only, whitelisted fields only, and only
            // forward-progress status transitions. Anything else is rejected
            // outright rather than silently dropped, so a mis-scoped mobile
            // client fails loudly instead of appearing to succeed.
            if (tech) {
                const currentJob = normaliseJob(current);
                if (!techOnJob(currentJob, myTechId)) {
                    return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
                }
                const attempted = Object.keys(data).filter(k => k !== 'id');
                const illegal = attempted.filter(k => !TECH_WRITABLE.includes(k));
                if (illegal.length) {
                    return { statusCode: 403, headers, body: JSON.stringify({
                        error: `Technicians may only update: ${TECH_WRITABLE.join(', ')}. Rejected: ${illegal.join(', ')}`,
                    }) };
                }
                if ('status' in data && !TECH_STATUS_ALLOWED.includes(data.status)) {
                    return { statusCode: 403, headers, body: JSON.stringify({
                        error: `Technicians may set status to: ${TECH_STATUS_ALLOWED.join(', ')}`,
                    }) };
                }
                // The move from where the job stands as read (state §0.281; OPEN_ITEMS §4.8, §0.278's found (b)): one the field
                // makes — never a cancelled, unscheduled or completed job moved on, never a step skipped. Refused with the job as
                // stored, which the card shows: a card that had not seen a dispatcher's change offered its old moves again.
                const moveRefused = 'status' in data ? techMoveRefusal(current.status, data.status) : null;
                if (moveRefused) return { statusCode: 409, headers, body: JSON.stringify({ error: moveRefused, code: 'stale', job: techJob(currentJob) }) };
                // A status the job already holds (the review): a press sent again — the job holding everything it names — is
                // done ('already'); any other is a card behind the job — a Complete over a job completed since would write its
                // old notes over the completion. Refused with the job as stored.
                if ('status' in data && data.status === (current.status || 'unscheduled')) {
                    const kept = String(current.status).replace(/_/g, ' ');
                    if (techPatchHolds(current, data)) return { statusCode: 409, headers, body: JSON.stringify({ error: `This job is ${kept} already.`, code: 'already', job: techJob(currentJob) }) };
                    return { statusCode: 409, headers, body: JSON.stringify({ error: `This job is ${kept} already — it changed since you opened it. Nothing was saved.`, code: 'stale', job: techJob(currentJob) }) };
                }
                TECH_WRITABLE.forEach(f => { if (f in data) updates[f] = data[f]; });
                const misfit = fitRefusal(dispatchJobs, updates, headers);
                if (misfit) return misfit;
                // A finished visit's signature and photos are its record (state §0.439).
                if (FINISHED_STATUSES.has(currentJob.status) && ['customerSignature', 'photosCount'].some((k) => k in data)) return { statusCode: 409, headers, body: JSON.stringify({ error: 'This job is finished, so its signature and photos can no longer change. Nothing was saved.' }) };
                if (Number(updates.photosCount) < 0) return { statusCode: 400, headers, body: JSON.stringify({ error: 'Photos count cannot be below 0.', field: 'photosCount' }) };
                updates.actualEnd = FINISHED_STATUSES.has(updates.status) ? new Date() : endKept;   // finished now (state §0.439) — a status it holds already was answered above

                // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
                // took (census-D §2C). It lands only on the job as its check read it (state §0.278): that they are on it, the
                // status the history moves from and the job the customer's notice compares were all decided on that read — a
                // dispatcher who took them off it, cancelled or moved it since, and the write went on with the id alone.
                const [written] = await db.update(dispatchJobs).set(updates)
                    .where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId), sql`${dispatchJobs.updatedAt}::text = ${stamp}`)).returning();
                if (!written) return await missedTechJob(orgId, id, myTechId, data);

                if ('status' in data && data.status !== current.status) {
                    await recordStatusChange(orgId, id, current.status, data.status, userId, 'Updated in the field');
                }
                await auditAs(orgId, userId, { action: 'dispatch_job.updated', entityType: 'dispatch_job', entityId: id, entityName: `${written.jobNumber} · ${written.title || 'Untitled'}`, detail: `in the field · ${'status' in data && data.status !== current.status ? `${current.status} → ${data.status}` : attempted.join(', ')}` });
                // "Start travel" from the truck is the on-the-way message (§0.111).
                await notifyCustomer({ orgId, before: current, after: written, actorName: await getCallerName(userId, orgId) });
                const updatedRow = await jobAfterNotice(orgId, id, written);

                return { statusCode: 200, headers, body: JSON.stringify({ job: techJob(normaliseJob(updatedRow)) }) };
            }

            // What a create requires, an edit never empties, and its lists are lists (state §0.439).
            const unfit = blankRefusal(data, ['customerId', 'title'], headers) || shapeRefusal(JOB_SHAPES, data, headers);
            if (unfit) return unfit;
            // The status the save's screen saw the job in, when it moves the status (state §0.286): one of the job's statuses,
            // never written — a body naming none is decided as before (a save that moves no status, a screen with no copy of the job, older screens).
            // So is the appointment and the crew it saw, when it sends either (state §0.289).
            const named = seenIn(data);
            if (named.error) return { statusCode: 400, headers, body: JSON.stringify({ error: named.error, field: named.field }) };
            // A status is one of the job's (the review): one stored outside them made every later move a 400.
            if ('status' in data && !JOB_STATUSES.includes(data.status)) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: `status is one of: ${JOB_STATUSES.join(', ')}.`, field: 'status' }) };
            }
            const word = wordsRefused(JOB_WORDS, data, current);
            if (word) return { statusCode: 400, headers, body: JSON.stringify(word) };
            // A minimum named anew is one of the org's levels; the one the job holds is never asked again — a job done under a
            // level since dropped keeps it (state §0.325).
            const badLevel = levelRefused(data.minLicense, current.minLicense, licenseLevelsOf(gate.extra), 'minLicense');
            if (badLevel) return { statusCode: badLevel.status, headers, body: JSON.stringify({ error: badLevel.error, field: badLevel.field }) };

            const listed = listLinksDecided(JOB_LISTS, data, current, gate.extra);
            if (listed.error) return { statusCode: listed.status, headers, body: JSON.stringify({ error: listed.error, field: listed.field }) };
            // Each link it names anew is one of this org's; one the job already holds is not asked again
            // (state §0.199).
            const linked = await checkLinks(JOB_LINKS, data, current, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            Object.assign(data, linked.set);
            // Its deal or its customer named anew (state §0.319): the job's customer one of the deal's where two stand for it —
            // what it already holds never asked again.
            const dealAnew = 'opportunityId' in data && data.opportunityId !== current.opportunityId;
            const customerAnew = 'customerId' in data && data.customerId !== current.customerId;
            if (dealAnew || customerAnew) {
                const dealRefused = await jobDealRefusal(orgId, 'opportunityId' in data ? data.opportunityId : current.opportunityId, 'customerId' in data ? data.customerId : current.customerId);
                if (dealRefused) return { statusCode: 409, headers, body: JSON.stringify(dealRefused) };
            }

            const scalarFields = [
                // jobNumber deliberately omitted: server-assigned and immutable.
                'customerId','locationId','accountId','opportunityId',
                'title','description','trade','jobType','status','priority',
                'scheduledDate','scheduledStart','scheduledEnd','timeSlot',
                'durationMinutes','crewSize','minLicense','requiredVehicleType','servicePlanId','planDueDate','assignedTechId','assignedVehicleId',
                'laborHours','laborCost','materialCost','totalCost',
                // invoiceAmount / invoiceStatus / invoicePaidAt deliberately absent:
                // they mirror the job's invoice and only invoices.mjs writes them (§18b44).
                'customerPoNumber',
                'techNotes','completionNotes','customerSignature','photosCount',
                'requiresFollowUp','followUpJobId','parentJobId',
                // createdBy / dispatchedBy deliberately absent: attribution is the
                // server's, never a body's to rewrite (state §0.172).
            ];
            scalarFields.forEach(f => { if (f in data) updates[f] = data[f]; });
            // trade and jobType are NOT NULL ('' is "none", as create writes). The
            // editor's "— None —" arrived as null and the save 500ed (§0.113).
            for (const f of ['trade', 'jobType']) if (f in data && data[f] == null) updates[f] = '';

            // Handle timestamp fields
            if ('actualStart' in data) updates.actualStart = data.actualStart ? new Date(data.actualStart) : null;
            if ('actualEnd'   in data) updates.actualEnd   = data.actualEnd   ? new Date(data.actualEnd)   : null;

            // JSON fields
            if ('coTechIds'    in data) updates.coTechIds    = JSON.stringify(data.coTechIds || []);   // a cleared list is the empty one (as a create's)
            if ('needSkills'   in data) updates.needSkills   = JSON.stringify(data.needSkills);
            if ('equipmentIds' in data) updates.equipmentIds = JSON.stringify(data.equipmentIds);
            // The units reserved at scheduling (§0.116). A job that leaves the
            // schedule releases them, whichever path unscheduled it.
            if ('assignedEquipmentIds' in data) updates.assignedEquipmentIds = JSON.stringify(data.assignedEquipmentIds ?? []);
            else if (data.status === 'unscheduled') updates.assignedEquipmentIds = JSON.stringify([]);
            if ('tags'         in data) updates.tags         = JSON.stringify(data.tags);
            if ('customFields' in data) updates.customFields = JSON.stringify(data.customFields);
            const misfit = fitRefusal(dispatchJobs, updates, headers);
            if (misfit) return misfit;

            // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
            // took (census-D §2C). Written with the job it replaced, read under the write's own lock (state §0.285).
            const { before: replaced, written } = await officeWrite(orgId, id, updates, named.seen);
            if (!written) return await missedOfficeJob(orgId, id, updates, named.seen);   // gone, already, or moved since (state §0.286, §0.289)

            // Write status history if status changed — from the job the write replaced, never the PUT's read (state §0.285)
            const fromStatus = replaced.status;
            const toStatus   = data.status;
            if (toStatus && toStatus !== fromStatus) {
                await recordStatusChange(orgId, id, fromStatus, toStatus, userId, data.statusNote ?? null);
            }

            {
                const changed = Object.keys(updates).filter(k => k !== 'updatedAt');
                const transition = toStatus && toStatus !== fromStatus ? `${fromStatus} → ${toStatus}` : null;
                await auditAs(orgId, userId, { action: 'dispatch_job.updated', entityType: 'dispatch_job', entityId: id, entityName: `${written.jobNumber} · ${written.title || 'Untitled'}`, detail: [transition, changed.join(', ')].filter(Boolean).join(' · ').slice(0, 300) || null });
            }
            // Scheduling (or re-scheduling) confirms; en_route announces (§0.111) — compared with the job the write replaced.
            await notifyCustomer({ orgId, before: replaced, after: written, actorName: await getCallerName(userId, orgId) });
            const updated = await jobAfterNotice(orgId, id, written);

            return { statusCode: 200, headers, body: JSON.stringify({ job: normaliseJob(updated) }) };
        }

        if (event.httpMethod === 'DELETE') {
            const id = params.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
            const [doomed] = await db.select({ jobNumber: dispatchJobs.jobNumber, title: dispatchJobs.title, status: dispatchJobs.status }).from(dispatchJobs)
                .where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId)));
            // A job with an invoice not void stays (state §0.439) — asked again in the delete, for one raised meanwhile.
            const keeping = doomed ? await invoiceKeeping(orgId, id) : null;
            if (keeping) return keptReply(keeping);
            const freed = notExists(db.select({ id: invoices.id }).from(invoices).where(and(eq(invoices.orgId, orgId), eq(invoices.jobId, id), ne(invoices.status, 'void'))));
            // One batch, all or none (state §0.268): the job locked first, as an invoice's create locks it, then deleted while
            // nothing keeps it, then its line items and history, only once it is gone.
            const jobGone = notExists(db.select({ id: dispatchJobs.id }).from(dispatchJobs).where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId))));
            const [, gone] = await db.batch([
                rowLock(dispatchJobs, id, orgId),
                db.delete(dispatchJobs)
                    .where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId), freed)).returning({ id: dispatchJobs.id }),
                db.delete(dispatchJobLineItems)
                    .where(and(eq(dispatchJobLineItems.jobId, id), eq(dispatchJobLineItems.orgId, orgId), jobGone)),
                db.delete(dispatchJobStatusHistory)
                    .where(and(eq(dispatchJobStatusHistory.jobId, id), eq(dispatchJobStatusHistory.orgId, orgId), jobGone)),
            ]);
            if (doomed && !gone.length) {
                const since = await invoiceKeeping(orgId, id);
                if (since) return keptReply(since);
            }
            if (gone.length && doomed) await auditAs(orgId, userId, { action: 'dispatch_job.deleted', entityType: 'dispatch_job', entityId: id, entityName: `${doomed.jobNumber} · ${doomed.title || 'Untitled'}`, detail: `was ${doomed.status}` });
            return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
        }

        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

    } catch (err) {
        console.error('dispatch-jobs error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'dispatch-jobs') };
    }
};
