import { db } from '../../db/index.js';
import {
    dispatchCustomers,
    dispatchEquipment,
    dispatchJobs,
    dispatchJobLineItems,
    dispatchJobStatusHistory,
    dispatchServiceLocations,
    invoices,
} from '../../db/schema.js';
import { eq, and, or, desc, ne, sql, isNull, notExists, getTableColumns } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { verifyAuth, isTechnician } from './auth.mjs';
import { isRecordId, fitRefusal, shapeRefusal, blankRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419), lists that are lists (§0.439)
import { techJob, techLine } from './_techView.mjs';   // what a Technician is told of a job (state §0.439)
import { FINISHED_STATUSES } from '../../src/utils/customerNotifications.js';
import { endAt, endKept } from './_visitEnd.mjs';
import { dispatchGate } from './_dispatchGate.mjs';
import { serverErrorBody, withNumberRetry, getCallerName, auditAs, ownIdTaken, rowLock, batchLost, violatesIndex, CUSTOMER_ACCOUNT_INDEX } from './_lib.mjs';
// Customer-facing notifications (state §0.111): decided and sent AFTER the row
// is written, from the stored before/after rows; never changes the response.
import { notifyCustomer } from './_customerNotify.mjs';
import { streamAudit } from './_auditStream.mjs';
// Whose jobs a Technician's are — one definition for every dispatch read (§0.169).
import { resolveTechnicianId } from './_techScope.mjs';
import { techOnJob, techPatchHolds } from './_techJobs.mjs';
import { techMoveRefusal } from '../../src/utils/techMoves.js';   // a technician's move, from where the job stands (state §0.281)
import { JOB_STATUSES, pressLanded, seenIn, movedWords, jobNumbersRefused } from '../../src/utils/jobChanges.js';   // an office save's fromStatus and 'already' (state §0.286), what its screen saw (§0.289)
import { ADDRESS, addressOf, placeIn, sameAddress, sameText } from '../../src/utils/jobAddress.js';   // a job's address (state §0.445)
import { checkLinks, levelStill, linksStill } from './_links.mjs';
import { idsIn, judgedAgain, notDeleted, DELETE_LOST } from './_dispatchHolds.mjs';
import { licenseLevelsOf, levelRefused } from '../../src/utils/licenseRank.js';   // a minimum named anew is one of the org's levels (state §0.325)
import { listLinksDecided } from '../../src/utils/listLinks.js';   // a category, type or skill named anew is one of the org's (state §0.410)
import { wordsRefused, JOB_WORDS } from '../../src/utils/dispatchWords.js';   // a priority or a time window named anew is one of its list (state §0.443)
import { requestYear } from './_screenDay.mjs';   // a job number's year (state §0.425)
// Whose job it is, by the one rule quote -> job reads too, and what a batch making or naming a customer opens with (state §0.319, §0.444).
import { accountOfCustomer, auditsWith, customerLists, customerOfDealId, customersAsRead, dealAsk, jobDealRefusal, liveAccountOf, madeNameFor, placeAsRead, refusalOf, stillThere } from './_jobDeal.mjs';
import { accountTaken, accountTakenAfter, customerRowOf, locationRowOf, nextCustomerNumber, normaliseCust, normaliseLoc, takenReply } from './dispatch-customers.mjs';
import { accountLinkOf, customerForText, jobDealCustomer } from '../../src/utils/dispatchCustomer.js';
import { dealAccess } from './_dealAccess.mjs';   // a rep names only a deal they may read (state §0.444)
import { notInOrg } from '../../src/utils/linkIds.js';
import { fitColumn } from '../../src/utils/columnFit.js';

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
const JOB_HOLDS = ['vehicle', 'technician', 'equipment', 'plan'];   // the links a save's batch holds (_links.mjs linksStill)
// What an office save stands on besides its customer and address, first in its batch (state §0.446): the licence levels as read,
// where it names a minimum anew, and each technician, vehicle, unit and plan it names anew, still there.
const holdsOf = (orgId, extra, data, stored) => [...levelStill(orgId, extra, data.minLicense, stored?.minLicense), ...linksStill(orgId, JOB_LINKS, data, stored, JOB_HOLDS)];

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

// The job as a notice left it — its status link and the trail of what was sent (_customerNotify.mjs writes both) — read
// once more after the notice; a read that fails answers the job as written (state §0.268): the save landed, and a 500
// would say it may not have. null: the job is gone, deleted since (state §0.445) — it was answered as saved.
async function jobAfterNotice(orgId, jobId, written) {
    try {
        const [after] = await db.select().from(dispatchJobs).where(and(eq(dispatchJobs.id, jobId), eq(dispatchJobs.orgId, orgId)));
        return after || null;
    } catch (e) {
        console.warn('[dispatch-jobs] the job after its notice could not be read; answered as written', e?.message);
        return written;
    }
}

const goneSince = () => ({ statusCode: 404, headers, body: JSON.stringify({ error: 'This job was deleted while it was being saved.' }) });

const statusRow = (orgId, jobId, fromStatus, toStatus, changedBy, note) => ({
    id:         `sh_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,
    orgId,
    jobId,
    fromStatus: fromStatus ?? null,
    toStatus,
    changedBy:  changedBy ?? null,
    note:       note ?? null,
    createdAt:  new Date(),
});
// A job's move, recorded from the job's own row (state §0.445): one deleted since the write leaves none — it left a history of
// no job. A failure is logged, never the save's.
async function recordStatusChange(orgId, jobId, ...moved) {
    const r = statusRow(orgId, jobId, ...moved);
    try {
        await db.execute(sql`insert into ${dispatchJobStatusHistory} (id, org_id, job_id, from_status, to_status, changed_by, note)
            select ${r.id}::text, ${dispatchJobs.orgId}, ${dispatchJobs.id}, ${r.fromStatus}::text, ${r.toStatus}::text, ${r.changedBy}::text, ${r.note}::text
            from ${dispatchJobs} where ${dispatchJobs.id} = ${jobId} and ${dispatchJobs.orgId} = ${orgId} for share`);
    } catch (e) { console.error('dispatch-jobs: a status move was not recorded:', e?.message); }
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
// the appointment, the crew and the reserved units its screen saw, when it names them (state §0.289, §0.445): `saw` is seenIn's.
const textIs = (col, none, v) => sql`coalesce(nullif(${col}, ''), ${none}) = ${v}`;
// What the server sets beside an office save, from the job it replaces (state §0.439): when a visit finished — the public
// link's two weeks are counted from it, and were counted from the last write, so marking an invoice paid opened a closed
// link again; back to work, none. A job moved to another customer drops its link: the first one's showed the second's address.
const besideOf = (updates) => ({
    ...('actualEnd' in updates ? {} : { actualEnd: 'status' in updates ? endAt(updates.status) : endKept }),
    ...('customerId' in updates ? { publicToken: sql`case when ${dispatchJobs.customerId} = ${updates.customerId} then ${dispatchJobs.publicToken} end` } : {}),
});
// A job's links as stored, in one value (state §0.445): a save that names any is judged on what the job holds — a link held is
// never asked again, a deal and a customer are judged together — so the write asks that it still holds them. One dropped by
// another member since the read went back on unasked.
const LINKS = sql`jsonb_build_array(${sql.join(JOB_LINKS.map(({ key }) => sql`${dispatchJobs[key]}`), sql`, `)})::text`;
// What a save relies on, as conditions on the job: `saw`, and its links as the save read them (undefined, it names none).
const asSeen = (saw = {}, links) => {
    const a = saw.appointment, c = saw.crew, u = saw.units && JSON.stringify(saw.units);
    return and(
        links === undefined ? undefined : sql`${LINKS} = ${links}`,   // never null: `and` keeps it, and no row is found
        saw.status === undefined ? undefined : textIs(dispatchJobs.status, 'unscheduled', saw.status),
        a && and(textIs(dispatchJobs.scheduledDate, '', a.scheduledDate), textIs(dispatchJobs.scheduledStart, '', a.scheduledStart),
            textIs(dispatchJobs.scheduledEnd, '', a.scheduledEnd), textIs(dispatchJobs.timeSlot, 'anytime', a.timeSlot),
            sql`coalesce(${dispatchJobs.durationMinutes}::text, '') = ${String(a.durationMinutes)}`),
        c && and(textIs(dispatchJobs.assignedTechId, '', c.assignedTechId), sql`${idsIn(dispatchJobs.coTechIds)} = ${JSON.stringify(c.coTechIds)}::jsonb`),
        u && sql`${idsIn(dispatchJobs.assignedEquipmentIds)} @> ${u}::jsonb and ${idsIn(dispatchJobs.assignedEquipmentIds)} <@ ${u}::jsonb`);   // a set: their order says nothing
};
// The statement; `replacedIn` reads its answer — alone, or as a batch's last.
const officeWrite = (orgId, id, updates, still) => {
    const was = db.$with('replaced').as(db.select({
        wasId: dispatchJobs.id, wasStatus: dispatchJobs.status, wasDate: dispatchJobs.scheduledDate,
        wasStart: dispatchJobs.scheduledStart, wasSlot: dispatchJobs.timeSlot,
    }).from(dispatchJobs).where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId), still)).for('update'));
    return db.with(was).update(dispatchJobs).set({ ...updates, ...besideOf(updates) }).from(was)
        .where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId), eq(dispatchJobs.id, was.wasId)))
        .returning({ ...getTableColumns(dispatchJobs), wasStatus: was.wasStatus, wasDate: was.wasDate, wasStart: was.wasStart, wasSlot: was.wasSlot });
};
function replacedIn([row]) {
    if (!row) return { before: null, written: null };
    const { wasStatus, wasDate, wasStart, wasSlot, ...written } = row;
    return { before: { ...written, status: wasStatus, scheduledDate: wasDate, scheduledStart: wasStart, timeSlot: wasSlot }, written };
}

const setsAny = (updates) => Object.keys(updates).some((k) => k !== 'updatedAt');
// An address of the org by its id, as stored, or null.
const placeById = async (orgId, id) => (id ? (await db.select().from(dispatchServiceLocations)
    .where(and(eq(dispatchServiceLocations.id, id), eq(dispatchServiceLocations.orgId, orgId))))[0] || null : null);
// A job's own address, or null: one of another customer's, left on a job moved before §0.444, is none of its own — as the editor
// and the public page read it.
const ownPlace = async (orgId, job) => { const at = await placeById(orgId, job.locationId); return at?.customerId === job.customerId ? at : null; };

// An office write that wrote nothing (state §0.286): what stands now decides. The job gone — 404, as before. The job
// holding every value the save would set — an earlier press of it landed, its answer lost — is done: code 'already', the
// job as stored (compared with the row itself, by jobChanges.js's one rule per column). Else the job moved since its screen
// read it: code 'stale', the job as stored for the screen to show, nothing written — no history, no notice, no audit.
// Its callers await it: a failed re-read is the handler's 500. `typed`, the address this save carries (state §0.445): never done
// while the job's own is another — a title alike on both sides read a corrected address that was never written as saved. The
// address the job stands on goes with either answer.
async function missedOfficeJob(orgId, id, updates, saw, typed = null) {
    const [now] = await db.select().from(dispatchJobs).where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId)));
    if (!now) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
    const at = await ownPlace(orgId, now);
    const job = normaliseJob(now), location = at && normaliseLoc(at);
    const status = String(now.status || 'unscheduled').replace(/_/g, ' ');
    const { locationId: _made, ...rest } = updates;   // the id of an address this press would have made is on no job
    const landed = typed ? sameText(typed, at) && (!setsAny(rest) || pressLanded(now, rest, saw)) : pressLanded(now, updates, saw);
    if (landed) return { statusCode: 409, headers, body: JSON.stringify({ error: 'status' in updates ? `This job is ${status} already.` : 'This job holds what you sent already.', job, location, code: 'already' }) };
    return { statusCode: 409, headers, body: JSON.stringify({ error: movedWords(now, saw), job, location, code: 'stale' }) };
}

// A create's id this org holds already (state §0.290): an earlier press of the same create landed (New Job keeps its id after
// an answer that proved nothing, §0.263), or two pressed at once — 409 code 'idInUse' with the job as stored, for the
// screen to take; nothing written. It was an upsert of the whole row: another member's schedule and crew given in between
// were written over. null when this org holds no such job — another org's id is the words alone. Its callers await it: a
// failed read is the handler's 500, never an answer with no job.
// Since §0.444 with the customer and the address it stands on, as stored: New Job makes them with the job, and the screen of a
// press that lost its answer holds neither.
async function heldJob(orgId, id) {
    const [held] = await db.select().from(dispatchJobs).where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId)));
    return held ? { statusCode: 409, headers, body: JSON.stringify({ error: 'That job id is already in use.', code: 'idInUse', job: normaliseJob(held), ...(await standsOn(orgId, held)) }) } : null;
}
async function standsOn(orgId, job) {
    const [customer] = await db.select().from(dispatchCustomers).where(and(eq(dispatchCustomers.id, job.customerId), eq(dispatchCustomers.orgId, orgId)));
    const location = await placeById(orgId, job.locationId);
    return { customer: customer ? normaliseCust(customer) : null, location: location ? normaliseLoc(location) : null };
}

// ── New Job as one request (state §0.444) ────────────────────────────────────
// It was three: the customer, the address, then the job — a job refused after the first two left a customer and an address no
// job uses. A create may name `newCustomer` in place of its customerId and `newLocation` in place of its locationId, made with
// the job in one batch: all stored or none. Their ids, numbers and the rest are the server's.
const says = (statusCode, error, field) => ({ statusCode, headers, body: JSON.stringify({ error, ...(field ? { field } : {}) }) });
const typedText = (v) => (typeof v === 'string' ? v.trim() : '');
const NEW_PARTS = {
    newCustomer: { name: 'string', accountId: 'string', forDeal: 'boolean' },
    newLocation: { address: 'string', city: 'string', state: 'string', zip: 'string' },
};
// The 400 of a new part that is none — not named values, a key it does not have, a value of another kind — or null.
function partRefusal(data) {
    for (const [part, keys] of Object.entries(NEW_PARTS)) {
        const v = data[part];
        if (v == null) continue;
        if (typeof v !== 'object' || Array.isArray(v)) return says(400, `${part} must be named values.`, part);
        const odd = Object.keys(v).find((k) => !Object.hasOwn(keys, k) || (v[k] != null && typeof v[k] !== keys[k]));
        if (odd !== undefined) return says(400, Object.hasOwn(keys, odd) ? `${part} — ${odd} is not a value it can hold.` : `${part} has no ${odd}.`, odd);
    }
    if (data.newCustomer && data.customerId) return says(400, 'A job names its customer or a new one, not both.', 'newCustomer');
    if (data.newLocation && data.locationId) return says(400, 'A job names its address or a new one, not both.', 'newLocation');
    if (data.newCustomer && !typedText(data.newCustomer.name)) return says(400, 'Customer is required.', 'name');
    if (data.newLocation && !typedText(data.newLocation.address)) return says(400, 'The job address is required.', 'address');
    if (data.newLocation && !typedText(data.newLocation.city)) return says(400, 'City is required when a job address is entered.', 'city');
    return null;
}

// Who a `newCustomer` is: { refused } — the answer to give — { customer }, one this org holds, or { made }, the customer to
// make. A won deal's (`forDeal`): the one the deal stands on, as quote -> job finds it, else one named by its account. Any other
// is a name typed or a CRM account picked, read over the org's whole lists.
async function newCustomerOf(auth, wanted, whose, lists, again) {
    const id = 'dcust_' + randomUUID(), name = typedText(wanted.name);
    if (wanted.forDeal && whose) {
        // Two customers stand for it: the hold the ask answered, one of them to pick; no account of its own to stand on: quote -> job's.
        if (whose.found.refusal) return { refused: { statusCode: 409, headers, body: JSON.stringify(jobDealCustomer(whose.found, null) || await refusalOf(auth, whose.found, lists)) } };
        return whose.found.customer ? { customer: whose.found.customer } : { made: { id, name: await madeNameFor(auth, whose, name), accountId: whose.linkTo } };
    }
    if (accountLinkOf(wanted.accountId)) {
        const linked = await checkLinks([{ key: 'accountId', kind: 'account' }], { accountId: wanted.accountId }, null, auth.orgId);
        if (linked.error) return { refused: says(linked.status, linked.error, linked.field) };
        const accountId = linked.set.accountId || wanted.accountId;
        const other = await accountTaken(auth.orgId, accountId, id);
        // Asked again, it was made since the first ask (another New Job for this account, at the same moment): it is that job's too.
        if (other) return again ? { customer: { ...other, accountId } } : { refused: takenReply(other) };
        return { made: { id, name, accountId } };
    }
    const typed = customerForText(name, lists.customers, lists.accounts);
    if (typed.refusal) return { refused: { statusCode: 409, headers, body: JSON.stringify(await refusalOf(auth, typed, lists, 'typed')) } };
    if (typed.customer) return { customer: typed.customer };
    return { made: { id, name: typed.account?.name || name, accountId: typed.account?.id ?? null } };
}

// An address a job names anew is one of its customer's (state §0.444): any of the org's was taken, another customer's too.
const strayAddress = (at, customerId) => (!at ? says(404, notInOrg('location'), 'locationId')   // deleted since the check before this
    : at.customerId === customerId ? null : says(400, 'That address is not one of this customer’s — pick one of theirs.', 'locationId'));
// A typed address as the row a job is given.
const typedPlace = (orgId, customerId, typed, isDefault, now) => {
    const { address, city, state, zip } = addressOf(typed);
    return locationRowOf(orgId, { id: 'dloc_' + randomUUID(), customerId, name: address, address, city, state: state || null, zip: zip || null, isDefault }, now);
};
// The 400 of an edit's address part, or null (state §0.445).
function addressRefusal(data) {
    if (data.newCustomer != null) return says(400, 'A job’s customer is changed by customerId.', 'newCustomer');
    if (data.newLocation != null && 'locationId' in data) return says(400, 'A job names its address or a new one, not both.', 'newLocation');
    const from = data.fromAddress;
    if (from != null && (typeof from !== 'object' || Array.isArray(from) || Object.values(from).some((v) => v != null && typeof v !== 'string'))) {
        return says(400, 'fromAddress is the address the job was seen with — its street, city, state and ZIP — or null.', 'fromAddress');
    }
    return partRefusal(data);
}
// What an edit's address asks of the job (state §0.445): the editor corrected the location itself, first and alone — every other
// job there moved with it, and a job refused after it kept the address. An address belongs to the job being edited: its own is
// corrected in place only where it is the same place better written, or no other job goes there; else the job takes one its
// customer has on file, or a new one. A state or a ZIP taken off is not better written: the other jobs there keep theirs, and
// one on file is taken only as typed. null when the body names none; { refused }; or:
//   location    the address the job then stands on, as answered — a row to be written, as it will be
//   locationId  the one the job takes: named only when it changes
//   held        the addresses that was judged on, held in the batch as read; none, there is nothing to write
//   sole        its own is another street now, for this job alone: the batch asks that no other names it
//   row | set   the row to store — new, or its own put right
async function addressFor(orgId, data, job, customerId) {
    const typed = data.newLocation ? addressOf(data.newLocation) : null;
    if (!typed && !('fromAddress' in data && 'locationId' in data && data.locationId === null)) return null;
    if (!typed && !job.locationId) return { location: null };
    const moved = customerId !== job.customerId;
    const own = moved ? null : await ownPlace(orgId, job);
    if (typed && own && sameText(typed, own)) return { location: own };   // an earlier press landed, or nothing was changed
    if (!moved && 'fromAddress' in data && !sameText(data.fromAddress, own)) {
        return { refused: { statusCode: 409, headers, body: JSON.stringify({ error: 'This job’s address changed since this screen loaded it. Nothing was saved.', job: normaliseJob(job), location: own && normaliseLoc(own), code: 'stale' }) } };
    }
    const held = own ? [own] : [];
    if (!typed) return { location: null, locationId: null, held };
    const now = new Date();
    const inPlace = (sole) => {
        const set = { ...typed, state: typed.state || null, zip: typed.zip || null, updatedAt: now,
            ...(own.name === own.address ? { name: fitColumn(dispatchServiceLocations.name, typed.address) } : {}) };   // a name given to it stays
        return { location: { ...own, ...set }, held, sole, set };
    };
    const same = !!own && sameAddress(typed, own), was = addressOf(own);
    const drops = same && ['state', 'zip'].some((k) => was[k] && !typed[k]);
    if (same && !drops) return inPlace(false);
    const theirs = await db.select().from(dispatchServiceLocations).where(and(eq(dispatchServiceLocations.customerId, customerId), eq(dispatchServiceLocations.orgId, orgId)));
    const onFile = placeIn(typed, drops ? theirs.filter((p) => sameText(p, typed)) : theirs);
    if (onFile) return { location: onFile, locationId: onFile.id, held: [...held, onFile] };
    const [other] = own ? await db.select({ id: dispatchJobs.id }).from(dispatchJobs)
        .where(and(eq(dispatchJobs.orgId, orgId), eq(dispatchJobs.locationId, own.id), ne(dispatchJobs.id, job.id))).limit(1) : [];
    if (own && !other) return inPlace(true);
    // A new address is its customer's: an old job's can be gone (state §0.445). One named anew was asked for with the links.
    if (!moved && !(await db.select({ id: dispatchCustomers.id }).from(dispatchCustomers).where(and(eq(dispatchCustomers.id, customerId), eq(dispatchCustomers.orgId, orgId)))).length) {
        return { refused: says(404, 'This job’s customer is no longer in Dispatch, so it can’t be given a new address. Nothing was saved.', 'customerId') };
    }
    const row = typedPlace(orgId, customerId, typed, false, now);
    return { location: row, locationId: row.id, held, row };
}
// What a batch asks of the job itself, once it is locked: that it is as the save saw it; that no invoice bills its customer.
const jobAsSeen = (orgId, id, still) => db.execute(sql`select 1 / (case when exists (select 1 from ${dispatchJobs} where ${and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId), still)}) then 1 else 0 end)`);
const jobUnbilled = (orgId, id) => db.execute(sql`select 1 / (case when not exists (select 1 from ${invoices} where ${invoices.orgId} = ${orgId} and ${invoices.jobId} = ${id} and ${invoices.status} <> 'void') then 1 else 0 end)`);
const soleAddress = (orgId, locationId, id) => db.execute(sql`select 1 / (case when not exists (select 1 from ${dispatchJobs} where ${dispatchJobs.orgId} = ${orgId} and ${dispatchJobs.locationId} = ${locationId} and ${dispatchJobs.id} <> ${id}) then 1 else 0 end)`);
// The primary key of a create's id: another row holds it. No number to take again — it is said, never retried.
const JOB_ID_INDEX = 'dispatch_jobs_pkey';
class JobIdTaken extends Error {}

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
            // Since §0.444 with who stands for the deal, or the name a customer would be made under, or why none can be chosen; a
            // deal the caller may not read answers as one that is not there.
            const dealId = String(params.dealCustomers);
            const whose = (await dealAccess(auth, dealId)).canRead ? await customerOfDealId(orgId, dealId) : null;
            return { statusCode: 200, headers, body: JSON.stringify(whose ? { hold: jobDealCustomer(whose.found, null), deal: await dealAsk(auth, whose) } : { hold: null }) };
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
            if (!isRecordId(data?.id) || !(data.customerId || data.newCustomer) || !data.title) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: 'id, customerId, title required' }) };
            }
            // A status is one of the job's (state §0.286, the review): one stored outside them made every later move a 400 —
            // a screen names it as the status it moved from, and no such status passes.
            if (data.status != null && !JOB_STATUSES.includes(data.status)) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: `status is one of: ${JOB_STATUSES.join(', ')}.`, field: 'status' }) };
            }

            const shaped = shapeRefusal(JOB_SHAPES, data, headers) || partRefusal(data);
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
            const amount = jobNumbersRefused(data, null);
            if (amount) return says(400, amount.error, amount.field);
            const listed = listLinksDecided(JOB_LISTS, data, null, gate.extra);
            if (listed.error) return { statusCode: listed.status, headers, body: JSON.stringify({ error: listed.error, field: listed.field }) };
            // Each link it names is one of this org's (state §0.199). A new customer's account is the server's to copy (§0.444).
            if (data.newCustomer) delete data.accountId;
            const linked = await checkLinks(JOB_LINKS, data, null, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            Object.assign(data, linked.set);
            // Its deal is one the caller may read (state §0.444): a rep named any of the org's, and was told whose it is.
            if (data.opportunityId && !(await dealAccess(auth, data.opportunityId)).canRead) return says(404, notInOrg('deal'), 'opportunityId');
            // Who its customer is, read once over the org's whole lists: the deal's (state §0.319), and a new one's (§0.444).
            const whose = data.opportunityId ? await customerOfDealId(orgId, data.opportunityId) : null;
            const lists = whose?.lists || (data.newCustomer ? await customerLists(orgId) : null);
            const who = data.newCustomer ? await newCustomerOf(auth, data.newCustomer, whose, lists, !!event.askedAgain) : {};
            if (who.refused) return who.refused;
            const made = who.made || null;
            if (data.newCustomer) {
                data.customerId = made?.id || who.customer.id;
                data.accountId = made ? made.accountId : (data.newCustomer.forDeal && whose?.linkTo) || liveAccountOf(lists, who.customer.accountId)?.id || null;
            }
            // A deal two customers stand for (state §0.319; Jeff, 1 Dec: "Pick one of them"): the job names one of them, else
            // 409 code 'dealCustomers' naming them, nothing written — never a 404 a screen would drop a copied deal over.
            const dealRefused = whose ? jobDealCustomer(whose.found, data.customerId) : null;
            if (dealRefused) return { statusCode: 409, headers, body: JSON.stringify(dealRefused) };
            const stray = data.locationId ? strayAddress(await placeById(orgId, data.locationId), data.customerId) : null;
            if (stray) return stray;
            // An address the customer has on file is that one (state §0.445): each job made it again. Else the one it makes: the
            // customer's default where that customer is made with it, never over one they have.
            const now = new Date();
            const onFile = data.newLocation && !made ? placeIn(data.newLocation, await db.select().from(dispatchServiceLocations)
                .where(and(eq(dispatchServiceLocations.customerId, data.customerId), eq(dispatchServiceLocations.orgId, orgId)))) : null;
            const place = data.newLocation && !onFile ? typedPlace(orgId, data.customerId, data.newLocation, !!made, now) : null;
            if (data.newLocation) data.locationId = (onFile || place).id;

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
                needSkills:       data.needSkills       ?? [],
                assignedTechId:   data.assignedTechId   ?? null,
                assignedVehicleId:data.assignedVehicleId ?? null,
                coTechIds:        data.coTechIds        ?? [],
                equipmentIds:     data.equipmentIds     ?? [],
                assignedEquipmentIds: data.assignedEquipmentIds ?? [],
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
                tags:             data.tags             ?? [],
                customFields:     data.customFields     ?? {},
                // Who made it is the caller, stamped here — the body named anyone
                // (state §0.172). Nothing stamps dispatchedBy: the status
                // history records who moved each status, server-side.
                createdBy:        userId ?? null,
                dispatchedBy:     null,
                createdAt:        now,
                updatedAt:        now,
            });

            const customerRow = (customerNumber) => customerRowOf(orgId, made, customerNumber, gate.extra, now);
            const misfit = fitRefusal(dispatchJobs, buildRow(''), headers) || (made && fitRefusal(dispatchCustomers, customerRow(''), headers)) || (place && fitRefusal(dispatchServiceLocations, place, headers));
            if (misfit) return misfit;
            // One batch, all stored or none (state §0.444). It opens by holding what the answer above stood on: the org's customers,
            // where it makes one (two creates of one new name each made it); else the customer the job names, and the address.
            const held = () => [
                ...holdsOf(orgId, gate.extra, data, null),
                ...(made ? customersAsRead(orgId, lists.mark, made.accountId) : stillThere(dispatchCustomers, data.customerId, orgId)),
                ...(onFile ? placeAsRead(orgId, onFile) : data.locationId && !place ? stillThere(dispatchServiceLocations, data.locationId, orgId, data.customerId) : []),
            ];
            const callerName = await getCallerName(userId, orgId);
            let stored;
            try {
                stored = await withNumberRetry(async () => {
                    const row = buildRow(await nextJobNumber(orgId, requestYear(event)));
                    const customer = made ? customerRow(await nextCustomerNumber(orgId)) : null;
                    const opening = held();
                    try {
                        // The job before the rest, and plain: an id already used is what fails, never the customer's account, and
                        // aborts them all — they were written beside a job that wrote nothing.
                        const answers = await db.batch([
                            ...opening,
                            db.insert(dispatchJobs).values(row).returning(),
                            ...(customer ? [db.insert(dispatchCustomers).values(customer)] : []),
                            ...(place ? [db.insert(dispatchServiceLocations).values(place)] : []),
                            db.insert(dispatchJobStatusHistory).values(statusRow(orgId, data.id, null, row.status, userId, 'Job created')),
                            db.select().from(dispatchCustomers).where(and(eq(dispatchCustomers.id, data.customerId), eq(dispatchCustomers.orgId, orgId))),
                            ...(data.locationId ? [db.select().from(dispatchServiceLocations).where(and(eq(dispatchServiceLocations.id, data.locationId), eq(dispatchServiceLocations.orgId, orgId)))] : []),
                            // Said with what it made, all or none (state §0.445). Each only for what this request made.
                            auditsWith(orgId, userId, callerName, [
                                customer && { action: 'dispatch_customer.created', entityType: 'dispatch_customer', entityId: customer.id, entityName: customer.name, detail: `${customer.customerNumber}${customer.customerType ? ' · ' + customer.customerType : ''} · with ${row.jobNumber}` },
                                place && { action: 'dispatch_location.created', entityType: 'dispatch_customer', entityId: place.customerId, entityName: place.name, detail: [place.address, place.city].join(', ') },
                                { action: 'dispatch_job.created', entityType: 'dispatch_job', entityId: row.id, entityName: `${row.jobNumber} · ${row.title || 'Untitled'}`, detail: `${row.status}${row.jobType ? ' · ' + row.jobType : ''}${row.scheduledDate ? ' · ' + row.scheduledDate : ''}` },
                            ]),
                        ]);
                        const at = opening.length + 2 + (customer ? 1 : 0) + (place ? 1 : 0);
                        return { written: answers[opening.length][0], customer: answers[at][0] || customer, location: data.locationId ? answers[at + 1][0] || place : null, audits: answers.at(-1) };
                    } catch (err) { throw violatesIndex(err, JOB_ID_INDEX) ? new JobIdTaken() : err; }
                }, { label: 'job or customer number' });
            } catch (lost) {
                // Nothing was written by it. The same create landed beside this one — or this one did, its answer lost: this org's,
                // answered with its job, before any other reading of the refusal. Another org's id: the words alone (state §0.166).
                const beside = await heldJob(orgId, data.id);
                if (beside) return beside;
                if (lost instanceof JobIdTaken) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That job id is already in use.' }) };
                // A customer made or gone, or an account linked, between the read and the batch: asked again from the top, once —
                // the customer the other press made is found and taken — then said.
                const accountLost = violatesIndex(lost, CUSTOMER_ACCOUNT_INDEX);
                if ((accountLost || batchLost(lost)) && !event.askedAgain) return await handler({ ...event, askedAgain: true });
                if (accountLost) return await accountTakenAfter(lost, orgId, made?.accountId, made?.id);
                if (batchLost(lost)) return { statusCode: 409, headers, body: JSON.stringify({ error: 'Dispatch’s customers, technicians or lists changed while this job was being saved. Nothing was saved — press Save again.', code: 'stale' }) };
                throw lost;
            }
            const { written, customer, location } = stored;

            await streamAudit(orgId, stored.audits);
            // A job created already scheduled confirms the appointment (§0.111).
            await notifyCustomer({ orgId, before: null, after: written, actorName: callerName });
            const inserted = await jobAfterNotice(orgId, data.id, written);
            if (!inserted) return goneSince();

            return { statusCode: 201, headers, body: JSON.stringify({ job: normaliseJob(inserted),
                customer: customer ? normaliseCust(customer) : null, location: location ? normaliseLoc(location) : null, customerCreated: !!made }) };
        }

        if (event.httpMethod === 'PUT') {
            const id = params.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };

            // Fetch current status before update (for history) — with its last edit as text, the stamp a technician's
            // write claims the job by (state §0.278).
            const [read] = await db.select({ ...getTableColumns(dispatchJobs), stamp: sql`${dispatchJobs.updatedAt}::text`, links: LINKS }).from(dispatchJobs)
                .where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId)));
            const stamp = read?.stamp;
            const current = read ? (({ stamp: _stamp, links: _links, ...row }) => row)(read) : null;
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
                // What the card's notes were filled from (state §0.445): a co-technician's, saved since, went under the ones sent.
                const from = { techNotes: data.fromTechNotes, completionNotes: data.fromCompletionNotes };
                delete data.fromTechNotes; delete data.fromCompletionNotes;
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
                if (Object.keys(from).some((k) => k in data && from[k] !== undefined && ![from[k] || '', data[k] || ''].includes(current[k] || ''))) {
                    return { statusCode: 409, headers, body: JSON.stringify({ error: 'Another member changed the notes on this job. Nothing was saved — yours are still in the box.', code: 'stale', job: techJob(currentJob) }) };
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
                if (!updatedRow) return goneSince();

                return { statusCode: 200, headers, body: JSON.stringify({ job: techJob(normaliseJob(updatedRow)) }) };
            }

            // What a create requires, an edit never empties, and its lists are lists (state §0.439).
            const unfit = blankRefusal(data, ['customerId', 'title'], headers) || shapeRefusal(JOB_SHAPES, data, headers) || addressRefusal(data);
            if (unfit) return unfit;
            for (const { key } of JOB_LINKS) if (data[key] === '') data[key] = null;   // no link: stored as '', it named one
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

            const amount = jobNumbersRefused(data, current);
            if (amount) return says(400, amount.error, amount.field);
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
            const customerId = customerAnew ? data.customerId : current.customerId;
            // An invoice bills the customer the job had (state §0.445): it stays theirs until the invoice is void, and a paid one never is.
            const billed = customerAnew ? await invoiceKeeping(orgId, id) : null;
            if (billed) return says(409, billed.status === 'paid' ? `${billed.number} on this job is paid, so the job stays with its customer. Nothing was saved.`
                : `${billed.number} on this job is billed to its customer. Void it before moving the job to another. Nothing was saved.`, 'customerId');
            if (dealAnew && data.opportunityId && !(await dealAccess(auth, data.opportunityId)).canRead) return says(404, notInOrg('deal'), 'opportunityId');   // as a create's (state §0.444)
            if (dealAnew || customerAnew) {
                const dealRefused = await jobDealRefusal(orgId, 'opportunityId' in data ? data.opportunityId : current.opportunityId, customerId);
                if (dealRefused) return { statusCode: 409, headers, body: JSON.stringify(dealRefused) };
            }
            // The address it carries, or the one it would stand on: a customer named anew keeps none of the last one's (state §0.445).
            const answersPlace = data.newLocation != null || 'locationId' in data;
            const place = await addressFor(orgId, data, current, customerId);
            if (place?.refused) return place.refused;
            if (place && 'locationId' in place) data.locationId = place.locationId;
            const locationAnew = !!data.locationId && data.locationId !== current.locationId;
            let location = place?.location ?? null;
            if (!place && (data.locationId || (customerAnew && !('locationId' in data)))) {
                location = await placeById(orgId, data.locationId || current.locationId);
                const stray = locationAnew || (customerAnew && location) ? strayAddress(location, customerId) : null;
                if (stray) return stray;
            }
            if (customerAnew && !('accountId' in data)) data.accountId = await accountOfCustomer(orgId, customerId);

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
            // Each the value it is, a cleared one the empty one, as a create's: JSON text was stored in them (state §0.445), which
            // every reader still takes.
            for (const f of ['coTechIds', 'needSkills', 'equipmentIds', 'tags']) if (f in data) updates[f] = data[f] || [];
            if ('customFields' in data) updates.customFields = data.customFields || {};
            // The units reserved at scheduling (§0.116). A job that leaves the
            // schedule releases them, whichever path unscheduled it.
            if ('assignedEquipmentIds' in data) updates.assignedEquipmentIds = data.assignedEquipmentIds ?? [];
            else if (data.status === 'unscheduled') updates.assignedEquipmentIds = [];
            const placing = place?.row || place?.set || null;
            const misfit = fitRefusal(dispatchJobs, updates, headers) || (placing && fitRefusal(dispatchServiceLocations, placing, headers));
            if (misfit) return misfit;

            // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
            // took (census-D §2C). Written with the job it replaced, read under the write's own lock (state §0.285).
            const linksNamed = !!place || JOB_LINKS.some(({ key }) => key in data);
            const still = asSeen(named.seen, linksNamed ? read.links : undefined);
            const sets = setsAny(updates);
            const said = () => (answersPlace ? { location: location && normaliseLoc(location) } : {});
            // Its address stands already, and so does the rest: a press sent again (state §0.445).
            if (place && !place.held && (!sets || pressLanded(current, updates, named.seen))) return { statusCode: 200, headers, body: JSON.stringify({ job: normaliseJob(current), ...said() }) };
            let rows;
            const standing = holdsOf(orgId, gate.extra, data, current);
            if (!place?.held && !customerAnew && !locationAnew && !standing.length) rows = await officeWrite(orgId, id, updates, still);
            else {
                // The job and its address land together or not at all (state §0.445), and stand on what was judged above, each held
                // to the end: the customer, the addresses in one order, the job. One lost aborts the rest, nothing written. The customer
                // only where the job, or a new address, is given to them: one deleted long since refused every correction for good.
                const opening = [
                    ...standing,
                    ...(customerAnew || place?.row ? stillThere(dispatchCustomers, customerId, orgId) : []),
                    ...(place?.held || []).sort((a, b) => (a.id < b.id ? -1 : 1)).flatMap((row) => placeAsRead(orgId, row)),
                    ...(!place && location && (locationAnew || customerAnew) ? stillThere(dispatchServiceLocations, location.id, orgId, customerId) : []),   // the one it holds is never asked
                    ...(place?.sole ? [soleAddress(orgId, location.id, id)] : []),
                    rowLock(dispatchJobs, id, orgId), jobAsSeen(orgId, id, still),
                    ...(customerAnew ? [jobUnbilled(orgId, id)] : []),
                ];
                let answers = null;
                try {
                    answers = await db.batch([
                        ...opening,
                        ...(place?.row ? [db.insert(dispatchServiceLocations).values(place.row).returning()] : []),
                        ...(place?.set ? [db.update(dispatchServiceLocations).set(place.set).where(and(eq(dispatchServiceLocations.id, location.id), eq(dispatchServiceLocations.orgId, orgId))).returning()] : []),
                        ...(sets ? [officeWrite(orgId, id, updates, still)] : []),
                    ]);
                } catch (lost) { if (!batchLost(lost)) throw lost; }
                if (answers && placing) {
                    location = answers[opening.length][0] || location;
                    const wrote = place.row ? 'created' : 'updated';
                    await auditAs(orgId, userId, { action: `dispatch_location.${wrote}`, entityType: 'dispatch_customer', entityId: location.customerId, entityName: location.name,
                        detail: place.row ? [location.address, location.city].join(', ') : ['name', ...ADDRESS].filter((k) => k in place.set && (place.set[k] || '') !== (place.held[0][k] || '')).join(', ') });
                    if (!sets) return { statusCode: 200, headers, body: JSON.stringify({ job: normaliseJob(current), ...said() }) };   // no column of the job changed: nothing is said of it
                }
                rows = answers && sets ? answers.at(-1) : [];
            }
            const { before: replaced, written } = replacedIn(rows);
            // What it was judged on moved — a link of the job, its address, a record it names, the licence levels (state §0.444-6):
            // judged once more on the job as it stands.
            if (!written && (linksNamed || standing.length) && !event.askedAgain) return await handler({ ...event, askedAgain: true });
            if (!written) return await missedOfficeJob(orgId, id, updates, named.seen, data.newLocation);   // gone, already, or moved since (state §0.286, §0.289)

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
            if (!updated) return goneSince();

            return { statusCode: 200, headers, body: JSON.stringify({ job: normaliseJob(updated), ...said() }) };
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
            // Its units go back too (state §0.446): one out on this job alone is available again; one a technician has stays theirs.
            let gone;
            try {
                [, gone] = await db.batch([
                    rowLock(dispatchJobs, id, orgId),
                    db.delete(dispatchJobs)
                        .where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId), freed)).returning({ id: dispatchJobs.id }),
                    db.delete(dispatchJobLineItems)
                        .where(and(eq(dispatchJobLineItems.jobId, id), eq(dispatchJobLineItems.orgId, orgId), jobGone)),
                    db.delete(dispatchJobStatusHistory)
                        .where(and(eq(dispatchJobStatusHistory.jobId, id), eq(dispatchJobStatusHistory.orgId, orgId), jobGone)),
                    db.update(dispatchEquipment).set({ status: 'available', checkedOutAt: null })
                        .where(and(eq(dispatchEquipment.checkedOutJobId, id), eq(dispatchEquipment.orgId, orgId), jobGone, eq(dispatchEquipment.status, 'checked_out'), or(isNull(dispatchEquipment.checkedOutToId), eq(dispatchEquipment.checkedOutToId, '')))),
                    db.update(dispatchEquipment).set({ checkedOutJobId: null })
                        .where(and(eq(dispatchEquipment.checkedOutJobId, id), eq(dispatchEquipment.orgId, orgId), jobGone)),
                ]);
            } catch (lost) { return await judgedAgain(lost, event, handler, headers, DELETE_LOST); }
            if (doomed && !gone.length) {
                const since = await invoiceKeeping(orgId, id);
                const kept = await notDeleted(event, handler, headers, orgId, dispatchJobs, id, since && keptReply(since));
                if (kept) return kept;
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
