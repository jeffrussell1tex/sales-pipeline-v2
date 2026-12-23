import { db }         from '../../db/index.js';
import { dsrQueue, users, contacts, leads, dispatchTechnicians, dispatchCustomers } from '../../db/schema.js';
import { eq, and, desc, not, sql } from 'drizzle-orm';
import { verifyAuth, requireRole } from './auth.mjs';
import { isRecordId } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { serverErrorBody, auditAs, getCallerName } from './_lib.mjs';
import { writeWithAudit } from './_exportRun.mjs';   // a change and its audit row in one statement (state §0.342)
import { ownIdTaken } from './_lib.mjs';   // a create's taken id, this org's (state §0.261)
import { moveDayOf } from './_stage.mjs';
import { addDaysYmd } from '../../src/utils/invoices.js';
import { subjectAddress } from '../../src/utils/emailAddresses.js';
import { erasedPlan, activeAddressesOf } from '../../src/utils/backupRestore.js';
import {
    dsrFieldRefusal, reopenRefusal, isCompletedErasure, ERASURE_DONE_WORDS, ALREADY_WORDS, STALE_WORDS, memberHoldsWords, stillHeldWords,
} from '../../src/utils/dsrRules.js';

const HEADERS = {
    'Content-Type':                 'application/json',
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// GDPR SLA: 30 days from submission
const SLA_DAYS = 30;

const sanitize = (d) => ({
    id:          d.id,
    subject:     d.subject  || null,
    type:        d.type     || 'access',
    status:      d.status   || 'in-progress',
    notes:       d.notes    || null,
    createdBy:   d.createdBy || null,
});

const answer = (statusCode, body) => ({ statusCode, headers: HEADERS, body: JSON.stringify(body) });
// A completed erasure is what a restore and every new backup leave its person out by (state §0.341 C6): it stays as it is.
const NOT_A_COMPLETED_ERASURE = () => not(and(eq(dsrQueue.type, 'erasure'), eq(dsrQueue.status, 'completed')));

// How many records here hold an erasure's address, as it is marked completed (state §0.341 C6-6): each of the five person
// tables, every stored row of this org (merged-away kept — a snapshot keeps them), matched by the backups' own person rule
// (erasedPlan's (1)). An ACTIVE member holding it refuses the move: { member: true }. A read that fails throws (§0.292).
async function erasureHolders(orgId, address) {
    const members = await db.select({ email: users.email, profile: users.profile, active: users.active }).from(users).where(eq(users.orgId, orgId));
    if (activeAddressesOf(members).has(address)) return { member: true, people: 0 };
    const entities = {
        users: members,
        contacts: await db.select({ id: contacts.id, email: contacts.email, personalEmail: contacts.personalEmail }).from(contacts).where(eq(contacts.orgId, orgId)),
        leads: await db.select({ id: leads.id, email: leads.email }).from(leads).where(eq(leads.orgId, orgId)),
        dispatch: {
            technicians: await db.select({ id: dispatchTechnicians.id, email: dispatchTechnicians.email }).from(dispatchTechnicians).where(eq(dispatchTechnicians.orgId, orgId)),
            customers: await db.select({ id: dispatchCustomers.id, contactEmail: dispatchCustomers.contactEmail }).from(dispatchCustomers).where(eq(dispatchCustomers.orgId, orgId)),
        },
    };
    return { member: false, people: erasedPlan(entities, new Set([address])).counts.people };
}

// The days left are the screen's to count (state §0.338, guide §18b169; "Found by §0.337's map" (38)): each request
// goes out with its deadline as stored, and Settings → Data counts calendar days from its own day (src/utils/dsrSla.js
// slaWordsOf). The server's label rounded the milliseconds to the deadline on the function's clock — "Due today" from
// 12 hours before it to 12 hours after — and the create's audit row read "due 30 days remaining" for ever.

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: HEADERS, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers: HEADERS, body: JSON.stringify({ error: auth.error }) };
    const { userId, orgId } = auth;

    // The GDPR request queue is an Admin's, its read too (state §0.169): every
    // role could list each request — whose data, access or erasure, its notes.
    // It sits on the Export page, in Settings, the Admin's.
    const forbidden = requireRole(auth, ['Admin'], HEADERS);
    if (forbidden) return forbidden;

    try {
        // ── GET — list all DSR requests for this org ───────────────────────
        if (event.httpMethod === 'GET') {
            const rows = await db
                .select()
                .from(dsrQueue)
                .where(eq(dsrQueue.orgId, orgId))
                .orderBy(desc(dsrQueue.createdAt));

            return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ dsrQueue: rows }) };
        }

        // ── POST — create a new DSR request ───────────────────────────────
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body);
            if (!isRecordId(data?.id))      return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'id is required' }) };
            if (!data.subject) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'subject is required' }) };
            if (!['access', 'erasure'].includes(data.type)) {
                return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'type must be access or erasure' }) };
            }
            // A new request starts in progress; an erasure's Subject is one email address; a subject fits its column — each
            // refused in words, naming the field (state §0.341 C6).
            const createRefused = dsrFieldRefusal(data, null);
            if (createRefused) return answer(400, createRefused);

            // The due day: the day the screen sent (the Admin's own) when it is a real day within one of the
            // server's, else the server's — plus the SLA's 30 calendar days.
            const dueDay = addDaysYmd(moveDayOf(data.today, new Date().toISOString().slice(0, 10)), SLA_DAYS);
            // The deadline is that day, stored as its noon in UTC — the day the audit row names and the day the screen
            // counts to are one value (slaWordsOf reads it back by its UTC day). It had been creation + 30 × 24 hours
            // on the function's clock, whose UTC day could differ from the audit row's across a clock change.
            const slaDeadline = new Date(dueDay + 'T12:00:00Z');

            const [inserted] = await db
                .insert(dsrQueue)
                .values({
                    ...sanitize(data),
                    orgId,
                    slaDeadline,
                    createdBy: userId,
                })
                // A taken id writes nothing and is answered 409 (state §0.261, Part 6): it was a primary-key 500.
                .onConflictDoNothing({ target: dsrQueue.id })
                .returning();
            if (!inserted) return { statusCode: 409, headers: HEADERS, body: JSON.stringify({ error: 'That request id is already in use.', ...(await ownIdTaken(dsrQueue, data.id, orgId) ? { code: 'idInUse' } : {}) }) };
            await auditAs(orgId, userId, { action: 'dsr.created', entityType: 'dsr', entityId: inserted.id, entityName: inserted.subject, detail: `${inserted.type} · due ${dueDay}` });

            return {
                statusCode: 201,
                headers: HEADERS,
                body: JSON.stringify({ dsr: inserted }),
            };
        }

        // ── PUT — update DSR status (e.g. mark completed) ─────────────────
        if (event.httpMethod === 'PUT') {
            const data = JSON.parse(event.body);
            if (!data || typeof data !== 'object' || !isRecordId(data.id)) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'id is required' }) };

            // The request as stored, in this org (state §0.242, guide §18b125 rule 1): a save names what it changes, and
            // a field it leaves out keeps its value — merged over the stored row, written as an update. It was an upsert
            // of the body alone: a status change ({ id, status }) wrote the subject as none (a NOT NULL 500) and the
            // notes and author as none; an id this org does not hold made a request, its SLA counted from that save.
            // Now that is a 404, nothing written. Who made it is the stored one (rule 2); the SLA deadline is the one
            // the create set, never counted again.
            const [existing] = await db.select().from(dsrQueue)
                .where(and(eq(dsrQueue.id, String(data.id)), eq(dsrQueue.orgId, orgId))).limit(1);
            if (!existing) return { statusCode: 404, headers: HEADERS, body: JSON.stringify({ error: 'Request not found' }) };
            // Since §0.341 (C6-3, C6-4) each field it names is asked — the type fixed at create, a status of the two, a subject
            // that fits, an erasure's Subject one email address — and it writes only the keys it names (subject, type,
            // status, notes): a field it leaves out is never written, not even as the stored value.
            const refused = dsrFieldRefusal(data, existing);
            if (refused) return answer(400, refused);
            const { id: _id, ...merged } = sanitize({ ...existing, ...data, createdBy: existing.createdBy });
            const updateFields = Object.fromEntries(['subject', 'type', 'status', 'notes'].filter((k) => k in data).map((k) => [k, merged[k]]));
            // A completed erasure stays as it is — its notes alone may change (C6); and a save that changes nothing it names
            // is an earlier press that landed (C6-1, the §0.271 rule): nothing written, the request as stored handed back.
            // "Already" first (review §0.341 #4): a completed erasure marked completed again is an earlier press that landed
            // — it writes nothing either way, and was said "not marked complete" over a completed row.
            const guarded = ['subject', 'type', 'status'].some((k) => k in updateFields);
            const holds = (row) => Object.entries(updateFields).every(([k, v]) => v === row[k]);
            if (holds(existing)) return answer(409, { code: 'already', error: ALREADY_WORDS, dsr: existing });
            // Reopened (state §0.433; Jeff, 15 Dec, Q81: "A"): back to in progress alone, with why. Everything that leaves the
            // person out asks for a completed erasure as it reads, so the status is all there is to put back. The change and
            // its audit row are one statement: none is ever reopened unrecorded. The reason is kept in the log alone.
            if (isCompletedErasure(existing) && updateFields.status === 'in-progress' && Object.keys(updateFields).length === 1) {
                const unsaid = reopenRefusal(data);
                if (unsaid) return answer(400, unsaid);
                const done = await writeWithAudit(orgId, sql`update dsr_queue set status = 'in-progress', completed_at = null, updated_at = localtimestamp
                    where id = ${existing.id} and org_id = ${orgId} and type = 'erasure' and status = 'completed' returning id, subject as name`,
                { action: 'dsr.reopened', entityType: 'dsr', detail: `erasure · completed → in-progress · why: ${data.reason.trim()}`, userId, userName: await getCallerName(userId, orgId, { fresh: true }) || null });
                const again = db.select().from(dsrQueue).where(and(eq(dsrQueue.id, existing.id), eq(dsrQueue.orgId, orgId))).limit(1);
                if (done.length) {
                    const [now] = await again.catch(() => []);   // it landed: a read that fails is no failure of it
                    return answer(200, { dsr: now || { ...existing, status: 'in-progress', completedAt: null } });
                }
                const [now] = await again;
                if (!now) return answer(404, { error: 'Request not found' });
                return answer(409, holds(now) ? { code: 'already', error: ALREADY_WORDS, dsr: now } : { code: 'stale', error: STALE_WORDS, dsr: now });
            }
            if (guarded && isCompletedErasure(existing)) return answer(409, { code: 'completedErasure', error: ERASURE_DONE_WORDS, dsr: existing });

            // When it was completed: stamped as the request moves into 'completed', cleared as it moves out of it, and
            // otherwise the stored one.
            const wasDone = existing.status === 'completed';
            const isDone = ('status' in updateFields ? updateFields.status : existing.status) === 'completed';
            // An erasure moving into completed (C6-6): an active member holding its address refuses it; else the records here
            // that still hold it are counted, and said.
            let stillHeld = 0;
            if (isCompletedErasure({ ...existing, ...updateFields }) && !isCompletedErasure(existing)) {
                const address = subjectAddress('subject' in updateFields ? updateFields.subject : existing.subject);   // refused above when none
                const holders = await erasureHolders(orgId, address);
                if (holders.member) return answer(409, { code: 'member', error: memberHoldsWords(address), field: 'subject' });
                stillHeld = holders.people;
            }
            const completed = isDone && !wasDone ? { completedAt: new Date() } : wasDone && !isDone ? { completedAt: null } : {};

            // A save naming its subject, type or status holds the type, status and subject it read — the subject the
            // active-member check and the count above were made on (the second review's A1: a subject changed between
            // them and the write is never completed) — and is never over a completed erasure (C6, C6-3); a notes-only
            // save holds the row alone.
            const [updated] = await db.update(dsrQueue)
                .set({ ...updateFields, ...completed, updatedAt: new Date() })
                .where(guarded
                    ? and(eq(dsrQueue.id, existing.id), eq(dsrQueue.orgId, orgId), eq(dsrQueue.type, existing.type), eq(dsrQueue.status, existing.status), eq(dsrQueue.subject, existing.subject), NOT_A_COMPLETED_ERASURE())
                    : and(eq(dsrQueue.id, existing.id), eq(dsrQueue.orgId, orgId)))
                .returning();
            if (!updated) {
                // Missed: read again, by id AND org (C6-2) — gone, a completed erasure, or changed since it was read.
                const [now] = await db.select().from(dsrQueue).where(and(eq(dsrQueue.id, existing.id), eq(dsrQueue.orgId, orgId))).limit(1);
                if (!now) return { statusCode: 404, headers: HEADERS, body: JSON.stringify({ error: 'Request not found' }) };
                // Read again holding all it named: another press landed it first — "already", as above (review §0.341 #4).
                if (holds(now)) return answer(409, { code: 'already', error: ALREADY_WORDS, dsr: now });
                if (isCompletedErasure(now)) return answer(409, { code: 'completedErasure', error: ERASURE_DONE_WORDS, dsr: now });
                return answer(409, { code: 'stale', error: STALE_WORDS, dsr: now });
            }
            const changed = ['subject', 'notes'].filter((k) => k in updateFields && (updateFields[k] ?? null) !== (existing[k] ?? null));   // by name, never their values
            await auditAs(orgId, userId, { action: 'dsr.updated', entityType: 'dsr', entityId: updated.id, entityName: updated.subject, detail: `${[updated.type, ...(updated.status !== existing.status ? [`${existing.status || 'open'} → ${updated.status || 'open'}`] : []), ...changed].join(' · ')}${stillHeld ? ` · ${stillHeld} record${stillHeld === 1 ? '' : 's'} here still hold${stillHeld === 1 ? 's' : ''} the address` : ''}` });

            return {
                statusCode: 200,
                headers: HEADERS,
                body: JSON.stringify({ dsr: updated, ...(stillHeld ? { stillHeld, notice: stillHeldWords(stillHeld) } : {}) }),
            };
        }

        // ── DELETE — remove a DSR record ──────────────────────────────────
        if (event.httpMethod === 'DELETE') {
            const id = event.queryStringParameters?.id;
            if (!id) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'id is required' }) };

            const [gone] = await db
                .delete(dsrQueue)
                .where(and(eq(dsrQueue.id, id), eq(dsrQueue.orgId, orgId), NOT_A_COMPLETED_ERASURE()))   // never a completed erasure (§0.341 C6)
                .returning({ id: dsrQueue.id, subject: dsrQueue.subject, type: dsrQueue.type });
            if (!gone) {
                const [held] = await db.select({ type: dsrQueue.type, status: dsrQueue.status }).from(dsrQueue).where(and(eq(dsrQueue.id, id), eq(dsrQueue.orgId, orgId))).limit(1);
                if (isCompletedErasure(held)) return answer(409, { code: 'completedErasure', error: ERASURE_DONE_WORDS });
            }
            if (gone) await auditAs(orgId, userId, { action: 'dsr.deleted', entityType: 'dsr', entityId: gone.id, entityName: gone.subject, detail: gone.type });

            return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ success: true }) };
        }

        return { statusCode: 405, headers: HEADERS, body: JSON.stringify({ error: 'Method not allowed' }) };

    } catch (err) {
        console.error('export-dsr error:', err.message);
        return { statusCode: 500, headers: HEADERS, body: serverErrorBody(err, 'export-dsr') };
    }
};
