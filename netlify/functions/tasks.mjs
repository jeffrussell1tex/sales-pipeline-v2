import { db } from '../../db/index.js';
import { tasks } from '../../db/schema.js';
import { eq, asc, and, sql, getTableColumns } from 'drizzle-orm';
import { verifyAuth, requireRole, canSeeAll, isReadOnly, requireWrite } from './auth.mjs';
import { isRecordId, fitRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { crmReadScope, roleLabelOf } from '../../src/utils/roles.js';
import { restoredCreated } from '../../src/utils/restoredCreated.js';
import { createdAtTextOf, createdAtWrite } from './_restoredAt.mjs';   // a delete's Undo puts the created date back (state §0.317)
import { dispatchWebhook } from './webhooks.mjs';
import { dispatchAutomations } from './dispatch-automations.mjs';
import { taskEventData } from '../../src/utils/automationEvents.js';
import { statusOf } from '../../src/utils/taskStatus.js';
import {
    serverErrorBody, writeAudit, writeAudits, getCallerId, assertOwnership,
    ambiguousOwnerResponse,
    ownerDecided, ownerAnswer,   // the owner a save names, one rule (state §0.365)
    ownIdTaken, ownerWriteFilter, missedWrite,
} from './_lib.mjs';
import { deletionAudit, updateAudit, createAudit } from './_audit.mjs';
import { checkLinks } from './_links.mjs';
import { requestDay } from './_screenDay.mjs';   // the day a task was done (state §0.425)
import { asItStands } from './_afterRules.mjs';   // the task as it stands once its rules ran (state §0.358)
import { handedOn, textTaskAssigned } from './_memberTexts.mjs';   // whom a task was handed to is texted, by the save (state §0.423)

// The links a task stores, each a live row of this org when a write names it anew (state §0.199): its
// account, deal and contacts — the chips and the Primary one, contactId, one link between them.
const TASK_LINKS = [
    { key: 'accountId', kind: 'account' },
    { key: 'opportunityId', kind: 'deal' },
    { key: 'contacts', kind: 'contact', shape: 'chips', heldFrom: ['contacts', 'contactId'] },
    { key: 'contactId', kind: 'contact', heldFrom: ['contactId', 'contacts'] },
];

// A task done for the first time: its webhook and the org's rules (state §0.124), once — an edit's first flip of the
// completed flag (claimed in its write, state §0.396), or a task made already done (state §0.339; Jeff, 7 Dec: "Add it to 4c").
async function taskCompleted(orgId, row) {
    await dispatchWebhook(orgId, 'task.completed', {
        id:             row.id,
        title:          row.title,
        type:           row.type,
        assigned_to:    row.assignedTo,
        opportunity_id: row.opportunityId,
        completed_date: row.completedDate,
    });
    // Waited for (state §0.358; guide §18b182): a run left behind is frozen with the function. Never throws; bounded.
    await dispatchAutomations(orgId, 'task.completed', taskEventData(row));
}

export const handler = async (event) => {
    const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' };
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error, ...(auth.code ? { code: auth.code } : {}) }) };
    const { userId, orgId, userRole, managedReps } = auth;
    // The day a task is dated where a request makes it done and names none — every screen names its member's own (state §0.396).
    const dayNow = () => requestDay(event);
    // What the GET below shows this caller, of one task: asked of a task read again once its rules ran (state §0.358).
    const mayReadTask = async (t) => { const scope = crmReadScope(userRole); return scope === 'all' || (scope === 'own' && (!t.ownerId || t.ownerId === await getCallerId(userId, orgId))); };

    // Server-side role enforcement: ReadOnly can never mutate, regardless of
    // what the client UI allows. Runs before any handler logic.
    // Shared write gate. Denies ReadOnly AND Technician: a technician's only
    // write capability is the field whitelist in dispatch-jobs.mjs, so they must
    // not be able to mutate CRM records. Previously this checked isReadOnly
    // alone, which would have granted a new role full write access by default.
    const forbidden = requireWrite(auth, event, headers);
    if (forbidden) return forbidden;

    const sanitize = (d) => ({
        id:            d.id,
        title:         d.title         || null,
        description:   d.description   || null,
        type:          d.type          || null,
        dueDate:       d.dueDate       || null,
        dueTime:       d.dueTime       || null,
        reminderDate:  d.reminderDate  || null,
        reminderTime:  d.reminderTime  || null,
        assignedTo:    d.assignedTo    || null,
        priority:      d.priority      || null,
        status:        statusOf(d),   // blank: Open, or Completed where the flag is set — the column holds none (state §0.396)
        completed:     d.completed     ?? false,
        completedDate: d.completedDate || null,
        opportunityId: d.opportunityId || null,
        contactId:     d.contactId     || null,
        contacts:      Array.isArray(d.contacts) ? d.contacts : null,   // a blank names none; any other non-list is refused (checkLinks)
        accountId:     d.accountId     || null,
        relatedTo:     d.relatedTo     || null,
    });

    try {
        if (event.httpMethod === 'GET') {
            let results = await db.select().from(tasks).where(eq(tasks.orgId, orgId)).orderBy(asc(tasks.dueDate));
            // What the caller may READ (src/utils/roles.js): 'all' for Admin, Manager
            // and a Dispatcher, 'none' for a Technician, 'own' for everyone else. A
            // READ scope only — canSeeAll stays the WRITE authority (guide §18b45).
            const readScope = crmReadScope(userRole);
            if (readScope === 'none') {
                results = [];
            } else if (readScope === 'own') {
                // Rep scoping. This endpoint returned every row in the org to
                // every caller until now — the client filter in App.jsx was the
                // only thing narrowing it, and a client filter is not a boundary.
                //
                // Same predicate as opportunities.mjs: unassigned is visible to
                // everyone, owned rows only to their owner. Keys on the OWNER ID,
                // never the display name — two users sharing a name saw each
                // other's records, and renaming one detached theirs (18b22).
                //
                // A caller with no roster row stays null (a failed read is a 500,
                // state §0.292) and sees only
                // unassigned rows, matching mayMutate()'s direction on writes.
                const callerId = await getCallerId(userId, orgId);
                results = results.filter(r => !r.ownerId || r.ownerId === callerId);
            }
            return { statusCode: 200, headers, body: JSON.stringify({ tasks: results }) };
        }
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body);
            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };
            // A restore's created date (state §0.317; Jeff, 1 Dec: "Yes, all three"): a POST marked a restore reads the text
            // its delete answered (`createdAtText`), as Postgres prints the column — any role that may delete a task may Undo it; a forged one dates a row it makes no later than now; any other shape refused
            // here, before anything is read or written; none named, the column's default (the Undo). A create not marked a
            // restore reads none.
            const created = data.restore === true ? restoredCreated(data.createdAtText) : null;
            if (created?.error) return { statusCode: 400, headers, body: JSON.stringify({ error: created.error, field: 'createdAtText' }) };
            // A task created with no assignee belongs to its creator; one
            // assigned from the roster picker belongs to that person.
            // Each link it names is one of this org's (state §0.199).
            const linked = await checkLinks(TASK_LINKS, data, null, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            // Its assignee by the one owner rule (state §0.365): a member named is an active member of this org, their name
            // written with the id; none named, the caller. An Undo (restore) puts back the owner it was stored with, by id.
            const owner = await ownerDecided({ entity: 'task', sent: data, orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), restore: data.restore === true });
            const refusal = ownerAnswer(owner, headers);
            if (refusal) return refusal;
            const newRow = { ...sanitize({ ...data, ...linked.set }), ...owner.write };
            if (newRow.completed && !newRow.completedDate && data.restore !== true) newRow.completedDate = dayNow();   // the day is what says it was done once (below)
            const misfit = fitRefusal(tasks, newRow, headers);
            if (misfit) return misfit;
            // An id another org holds writes nothing — answered, not crashed on the key (state §0.199).
            const [inserted] = await db.insert(tasks).values({ ...newRow, orgId, ...createdAtWrite(created) }).onConflictDoNothing({ target: tasks.id }).returning();
            // Held in THIS org: an earlier press of this create landed (state §0.261, the unknown-save rule's Part 6) — said
            // with code 'idInUse', which the screen reads as landed. Another org's id: the words alone, below.
            if (!inserted && await ownIdTaken(tasks, newRow.id, orgId)) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That task id is already in use.', code: 'idInUse' }) };
            if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That task id is already in use.' }) };
            await writeAudit(orgId, createAudit('task', inserted, { restored: data.restore === true, role: userRole, userId }));   // before the rules (state §0.416)
            if (data.restore !== true) await textTaskAssigned(inserted, { orgId, userId });   // never for an Undo: it was theirs before the delete
            // A task made already done is done for the first time (state §0.339): logged after the work, it runs what a
            // tick of Complete runs. Never a delete's Undo (`restore`: it ran when the task was done) nor a press that
            // landed before (answered above, nothing inserted); a task a rule makes is dispatch-automations', not here.
            if (inserted.completed && data.restore !== true) await taskCompleted(orgId, inserted);
            return { statusCode: 201, headers, body: JSON.stringify({ task: inserted }) };
        }
        if (event.httpMethod === 'PUT') {
            const data = JSON.parse(event.body);
            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };

            // Fetch existing so we can detect completion
            const [existing] = await db.select().from(tasks).where(and(eq(tasks.id, data.id), eq(tasks.orgId, orgId)));
            // PUT is strictly an update: unknown ids 404 instead of silently creating.
            if (!existing) {
                return { statusCode: 404, headers, body: JSON.stringify({ error: 'Task not found' }) };
            }
            // Object-level authorization: reps may only edit their own or
            // unassigned tasks. `existing` is the full row, already loaded above,
            // so no second query is issued.
            //
            // OPEN QUESTION, unchanged by this refactor: a rep completing a
            // teammate's task 403s here, the client rolls back, and the checkbox
            // flips itself off. Correct per the role matrix, arguably wrong for
            // the workflow. Recorded in CURRENT_STATE section 9; not decided.
            const forbiddenPut = await assertOwnership({
                table: tasks, entity: 'task', id: data.id, orgId, userId, userRole, headers, row: existing,
            });
            if (forbiddenPut) return forbiddenPut;
            // Each link it names anew is one of this org's; one the task already holds is not asked again
            // (state §0.199). A link to a row merged away is stored as its survivor.
            const linked = await checkLinks(TASK_LINKS, data, existing, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            Object.assign(data, linked.set);

            // The payload is sanitized OVERLAID ON THE STORED ROW (the
            // leads/users merge pattern): a key sent is applied — including an
            // explicit null — a key omitted keeps its stored value. The raw
            // sanitize(data) that stood here had an extra sting beyond the
            // column wipe: `completed ?? false` meant a partial PUT
            // UN-COMPLETED the task and nulled completedDate.
            //
            // ownerDecided below still receives the RAW body on purpose:
            // its 18b13 change-detection keys on whether the REQUEST mentioned
            // the assignee, and merging first would make every PUT look like a
            // reassignment.
            const clean = sanitize({ ...existing, ...data });
            // Reassigning a task re-keys its ownership by the one owner rule (state §0.365); a PUT that never
            // mentioned the assignee leaves it alone (18b13).
            const owner = await ownerDecided({ entity: 'task', sent: data, stored: existing, orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole) });
            const refusal = ownerAnswer(owner, headers);
            if (refusal) return refusal;
            // Only what the body names is written, with what was decided of it — its links (set above) and its owner (state §0.396):
            // the rest of the row as read would put back a teammate's Complete, or a link a merge moved, landed since.
            const written = new Set([...Object.keys(data), ...Object.keys(owner.write || {})]);
            // A blank day never empties the one stored (the review of §0.396): a screen loaded before a teammate's Complete reopens it
            // naming none, and the day is what says the task was done once.
            if (!clean.completedDate) written.delete('completedDate');
            const fields = Object.fromEntries(Object.entries({ ...clean, ...(owner.write || {}) }).filter(([k]) => k !== 'id' && written.has(k)));
            const misfit = fitRefusal(tasks, fields, headers);
            if (misfit) return misfit;
            const mine = await ownerWriteFilter({ table: tasks, entity: 'task', orgId, userId, userRole });   // only while still the caller's or nobody's (state §0.275)
            const write = db.update(tasks).set({ ...fields, updatedAt: new Date() }).where(and(eq(tasks.id, data.id), eq(tasks.orgId, orgId), mine)).returning();
            // The first completion claimed in the write's own batch, as a lead's conversion is (state §0.343, §0.396): not done, and
            // holding no day it was done — a reopened task keeps its day, so finishing it again runs nothing. Two presses at once:
            // the second's claim waits on the first's and finds the task done.
            const [claimed, [upserted]] = !existing.completed && clean.completed
                ? await db.batch([
                    db.update(tasks).set({ completed: true, completedDate: clean.completedDate || dayNow() }).where(and(eq(tasks.id, data.id), eq(tasks.orgId, orgId), mine, eq(tasks.completed, false), sql`nullif(btrim(${tasks.completedDate}), '') is null`)).returning({ id: tasks.id }),
                    write,
                ])
                : [[], await write];
            const firstDone = claimed.length > 0;
            if (!upserted) return await missedWrite({ table: tasks, id: data.id, orgId, headers, gone: { statusCode: 404, headers, body: JSON.stringify({ error: 'Task not found' }) } });

            // What it changed (state §0.416), before the rules.
            await writeAudits(orgId, userId, [updateAudit('task', existing, upserted, { keys: Object.keys(fields), role: userRole, userId })]);
            // Handed to another member by this save — a Sales Rep's hand-off too (Jeff, 15 Dec, Q69: "Yes, text them") — once.
            if (owner.write && handedOn(existing, upserted)) await textTaskAssigned(upserted, { orgId, userId });
            // Webhook: task.completed — only fires the first time completed flips to true
            if (firstDone) await taskCompleted(orgId, upserted);

            return { statusCode: 200, headers, body: JSON.stringify({ task: firstDone ? await asItStands(tasks, upserted, orgId, mayReadTask) : upserted }) };
        }
        if (event.httpMethod === 'DELETE') {
            if (event.queryStringParameters?.clear === 'true') {
                // Org-wide wipe — Admin only.
                const forbidden = requireRole(auth, ['Admin'], headers);
                if (forbidden) return forbidden;
                const deleted = await db.delete(tasks).where(eq(tasks.orgId, orgId)).returning({ id: tasks.id });
                await writeAudit(orgId, {
                    action: 'task.cleared', entityType: 'task', entityId: 'ALL',
                    entityName: 'All tasks', detail: `Cleared ${deleted.length} tasks via clear=true`, userId,
                });
                return { statusCode: 200, headers, body: JSON.stringify({ success: true, cleared: true, count: deleted.length }) };
            }
            const id = event.queryStringParameters?.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id or clear=true is required' }) };
            // Object-level authorization: reps may only delete their own or
            // unassigned tasks.
            //
            // Unlike accounts / opportunities / leads, there is NO Admin role gate
            // after this: a rep may delete a task they own. That asymmetry is
            // deliberate -- deals are closed Won/Lost rather than deleted, tasks
            // are ordinary work items -- and is preserved unchanged here.
            const forbiddenOwn = await assertOwnership({
                table: tasks, entity: 'task', id, orgId, userId, userRole, headers,
            });
            if (forbiddenOwn) return forbiddenOwn;
            // .returning() rather than a bare delete: a hard delete destroys the
            // audit trail's subject, so the row has to be captured in the same
            // statement that removes it. An id alone cannot be resolved back to a
            // name once the record is gone.
            const mine = await ownerWriteFilter({ table: tasks, entity: 'task', orgId, userId, userRole });   // only while still the caller's or nobody's (state §0.275)
            const [deletedRow] = await db.delete(tasks).where(and(eq(tasks.id, id), eq(tasks.orgId, orgId), mine))
                // the row as stored, its created date as text too — the Undo puts that back (state §0.317)
                .returning({ ...getTableColumns(tasks), createdAtText: createdAtTextOf(tasks) });
            // An unknown id used to return success:true. It deleted nothing. Nor, since §0.275, a row reassigned since the
            // check: still here, the ownership refusal (missedWrite); gone, the 404.
            if (!deletedRow) return await missedWrite({ table: tasks, id, orgId, headers, gone: { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found', code: 'gone' }) } });   // none of this id in this org: a Delete pressed after one that landed reads it as done (state §0.273)
            await writeAudit(orgId, deletionAudit('task', deletedRow, { userId, byRole: roleLabelOf(userRole) }));
            return { statusCode: 200, headers, body: JSON.stringify({ success: true, createdAtText: deletedRow.createdAtText }) };   // the Undo re-sends it (state §0.317)
        }
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    } catch (err) {
        const amb = ambiguousOwnerResponse(err, headers);
        if (amb) return amb;
        console.error('Tasks error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'tasks') };
    }
};
