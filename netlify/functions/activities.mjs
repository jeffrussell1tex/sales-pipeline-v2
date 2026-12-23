import { db } from '../../db/index.js';
import { activities, leads, settings as settingsTable } from '../../db/schema.js';
import { eq, asc, and, getTableColumns } from 'drizzle-orm';
import { verifyAuth, requireRole, canSeeAll, isReadOnly, requireWrite } from './auth.mjs';
import { isRecordId, fitRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { crmReadScope, roleLabelOf } from '../../src/utils/roles.js';
import { restoredCreated } from '../../src/utils/restoredCreated.js';
import { emailEnvelopeOf } from '../../src/utils/activityView.js';
import { createdAtTextOf, createdAtWrite } from './_restoredAt.mjs';   // a delete's Undo puts the created date back (state §0.317)
import {
    serverErrorBody, writeAudit, writeAudits, getCallerId, assertOwnership,
    ambiguousOwnerResponse, resolveCaller, rosterUserById,
    ownIdTaken, ownerWriteFilter, missedWrite,
} from './_lib.mjs';
// Who an activity is by: the member who logs it, by app id (state §0.369; BRIEF item 14).
import { activityOwnerOf } from '../../src/utils/activityOwner.js';
import { ownerColumnOf, ownerKeyFor } from './_ownership.mjs';
import { deletionAudit, updateAudit, createAudit } from './_audit.mjs';
import { scoreLead, DEFAULT_LEAD_SCORING } from './score-lead.mjs';
import { checkLinks } from './_links.mjs';
// A deal's score moves with the activities on it (AI scoring batch 2A): the deal an activity names is scored again
// after each write, and the answer hands the score back for the screens to keep.
import { rescoreDeals, scoreOrgDeals } from './_dealScore.mjs';
import { scoresSeen } from './_dealAccess.mjs';   // of the deals the caller may read (state §0.298)

// The links an activity stores, each a live row of this org when a write names it anew (state §0.199):
// its account, deal, lead and contacts — contactIds and its first, contactId, one link between them.
const ACTIVITY_LINKS = [
    { key: 'accountId', kind: 'account' },
    { key: 'opportunityId', kind: 'deal' },
    { key: 'leadId', kind: 'lead' },
    { key: 'contactIds', kind: 'contact', shape: 'many', heldFrom: ['contactIds', 'contactId'] },
    { key: 'contactId', kind: 'contact', heldFrom: ['contactId', 'contactIds'] },
];

// The From, To, Cc and Message-ID a logged email carries, as a delete's Undo sends them back (state §0.396): a restore's
// alone — sanitize leaves them out, so no other save writes one. None stays none.
const envelopeBack = (d) => {
    const e = emailEnvelopeOf(d);
    return { emailFrom: e.from || null, emailTo: d.emailTo == null ? null : e.to, emailCc: d.emailCc == null ? null : e.cc, emailMessageId: e.messageId || null };
};
// A contact list named blank is an empty one (state §0.396): read as unnamed, it became the first contact alone.
const blankContacts = (d) => { if ('contactIds' in d && (d.contactIds === '' || d.contactIds === null)) d.contactIds = []; };

async function rescoreLead(orgId, leadId) {
    if (!leadId) return;
    const [lead] = await db.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.orgId, orgId)));
    if (!lead) return;
    // A read that failed throws (state §0.292) — each caller catches it, the activity written: the lead keeps its score.
    const [srow] = await db.select().from(settingsTable).where(eq(settingsTable.orgId, orgId));
    const cfg = srow?.extra?.leadScoring || DEFAULT_LEAD_SCORING;
    if (cfg.enabled === false) return;
    const acts = await db.select().from(activities).where(and(eq(activities.orgId, orgId), eq(activities.leadId, leadId)));
    const events = acts.map(a => ({ type: a.type, at: a.date || a.createdAt }));
    const sc = scoreLead(lead, cfg, Date.now(), events);
    if (!sc) return;
    await db.update(leads).set({
        leadScoreFit: sc.leadScoreFit, leadScoreEngagement: sc.leadScoreEngagement,
        leadScoreBucket: sc.leadScoreBucket, scoreBreakdown: sc.scoreBreakdown,
        score: sc.score, scoreUpdatedAt: new Date(),
    }).where(and(eq(leads.id, leadId), eq(leads.orgId, orgId)));
}

export const handler = async (event) => {
    const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' };
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error, ...(auth.code ? { code: auth.code } : {}) }) };
    const { userId, orgId, userRole, managedReps } = auth;

    // Server-side role enforcement: ReadOnly can never mutate, regardless of
    // what the client UI allows. Runs before any handler logic.
    // Shared write gate. Denies ReadOnly AND Technician: a technician's only
    // write capability is the field whitelist in dispatch-jobs.mjs, so they must
    // not be able to mutate CRM records. Previously this checked isReadOnly
    // alone, which would have granted a new role full write access by default.
    const forbidden = requireWrite(auth, event, headers);
    if (forbidden) return forbidden;

    const sanitize = (d) => {
        // contactIds is the source of truth (multi-contact); contactId is kept as the
        // primary/first mirror for back-compat with any singular reader. A legacy
        // payload sending only contactId is migrated forward into the array here.
        const contactIds = Array.isArray(d.contactIds)
            ? [...new Set(d.contactIds.filter(Boolean))]
            : (d.contactId ? [d.contactId] : []);
        return {
            id:            d.id,
            type:          d.type          || null,
            date:          d.date          || null,
            subject:       d.subject       || null,
            notes:         d.notes         || null,
            outcome:       d.outcome       || null,
            duration:      d.duration      ?? null,
            opportunityId: d.opportunityId || null,
            contactId:     contactIds[0]   || null,
            contactIds,
            accountId:     d.accountId     || null,
            leadId:        d.leadId        || null,
            author:        d.author        || null,
        };
    };

    try {
        if (event.httpMethod === 'GET') {
            let results = await db.select().from(activities).where(eq(activities.orgId, orgId)).orderBy(asc(activities.date));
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
            return { statusCode: 200, headers, body: JSON.stringify({ activities: results }) };
        }
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body);
            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };
            // A restore's created date (state §0.317; Jeff, 1 Dec: "Yes, all three"): a POST marked a restore reads the text
            // its delete answered (`createdAtText`), as Postgres prints the column — any role that may delete an activity may Undo it; a forged one dates a row it makes no later than now; any other shape refused
            // here, before anything is read or written; none named, the column's default (the Undo). A create not marked a
            // restore reads none.
            const created = data.restore === true ? restoredCreated(data.createdAtText) : null;
            if (created?.error) return { statusCode: 400, headers, body: JSON.stringify({ error: created.error, field: 'createdAtText' }) };
            blankContacts(data);
            // An older activity holds its one contact in contactId with an empty list, and a delete's
            // Undo re-posts it as the list read it: that is the one contact, not none — sanitize builds
            // contactId from the list (§0.198, the re-check). A PUT that sends an empty list still clears.
            if (Array.isArray(data.contactIds) && !data.contactIds.length && data.contactId) data.contactIds = [data.contactId];
            // Each link it names is one of this org's (state §0.199).
            const linked = await checkLinks(ACTIVITY_LINKS, data, null, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            // Its author by app id (state §0.369): the caller, their roster name with it — never the body's author text; a
            // body naming another member's id refused, nothing written. A delete's Undo keeps the owner stored, by id in THIS
            // org (restoreOwner.js's rule, as a contact's).
            const restoring = data.restore === true;
            const sentOwner = String(data.ownerId ?? '').trim();
            const owner = activityOwnerOf({
                sent: data, restore: restoring,
                caller: restoring ? null : await resolveCaller(userId, orgId, { fresh: true }),   // decided on: a failed read throws (§0.292)
                member: restoring && sentOwner ? await rosterUserById(sentOwner, orgId) : null,
            });
            if (owner.refused) return { statusCode: owner.refused.status, headers, body: JSON.stringify({ error: owner.refused.error, field: owner.refused.field }) };
            const newRow = { ...sanitize({ ...data, ...linked.set }), ...owner.write, ...(restoring ? envelopeBack(data) : {}) };
            const misfit = fitRefusal(activities, newRow, headers);
            if (misfit) return misfit;
            // An id another org holds writes nothing — answered, not crashed on the key (state §0.199).
            const [inserted] = await db.insert(activities).values({ ...newRow, orgId, ...createdAtWrite(created) }).onConflictDoNothing({ target: activities.id }).returning();
            // Held in THIS org: an earlier press of this create landed (state §0.261, the unknown-save rule's Part 6) — said
            // with code 'idInUse', which the screen reads as landed. Another org's id: the words alone, below.
            if (!inserted && await ownIdTaken(activities, newRow.id, orgId)) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That activity id is already in use.', code: 'idInUse' }) };
            if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That activity id is already in use.' }) };
            // One put back is said (state §0.416); one logged is not — it is itself a dated, authored record, the most written of all.
            if (restoring) await writeAudit(orgId, createAudit('activity', inserted, { restored: true, role: userRole, userId }));
            if (inserted.leadId) { try { await rescoreLead(orgId, inserted.leadId); } catch (e) { console.warn('lead rescore (post) failed:', e.message); } }
            return { statusCode: 201, headers, body: JSON.stringify({ activity: inserted, dealScores: await scoresSeen(auth, await rescoreDeals(orgId, [inserted.opportunityId])) }) };
        }
        if (event.httpMethod === 'PUT') {
            const data = JSON.parse(event.body);
            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };
            blankContacts(data);
            // PUT is strictly an update: unknown ids 404 instead of silently creating.
            // The stored row is read whole and the update built over it (state
            // §0.169): sanitize() builds a FULL row, so a body naming three fields
            // blanked the rest (CLAUDE.md; leads, opportunities and tasks merge the
            // same way).
            const [target] = await db.select().from(activities).where(and(eq(activities.id, data.id), eq(activities.orgId, orgId)));
            if (!target) {
                return { statusCode: 404, headers, body: JSON.stringify({ error: 'Activity not found' }) };
            }
            // A body naming only the legacy single contactId means that contact: the
            // stored contactIds must not override it in the merge.
            const base = ('contactId' in data && !('contactIds' in data)) ? { ...target, contactIds: undefined } : target;
            // Object-level authorization. Previously selected activities.repName,
            // which is not a column on this table -- the column is `author`. As
            // with contacts.createdBy, db.select({ owner: undefined }) THREW, so
            // a rep editing any activity got a 500 rather than an answer.
            const forbiddenPut = await assertOwnership({
                table: activities, entity: 'activity', id: data.id, orgId, userId, userRole, headers, row: target,
            });
            if (forbiddenPut) return forbiddenPut;
            // Each link it names anew is one of this org's; one the activity already holds is not asked
            // again (state §0.199). A link to a row merged away is stored as its survivor — rebuilt
            // through sanitize, which derives contactId from the list.
            const linked = await checkLinks(ACTIVITY_LINKS, data, target, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            const clean = sanitize({ ...base, ...data, ...linked.set });
            // Who logged it never changes (state §0.369): the body's author text is not read — the stored author stands —
            // and an owner id naming another member is refused, nothing written.
            const keptOwner = activityOwnerOf({ sent: data, stored: target });
            if (keptOwner.refused) return { statusCode: keptOwner.refused.status, headers, body: JSON.stringify({ error: keptOwner.refused.error, field: keptOwner.refused.field }) };
            // Only what the body names is written (state §0.396): the rest of the row as read would put back what a teammate's save, or a
            // merge, wrote since. The contacts are one pair: a body naming neither column keeps both as stored — sanitize
            // rebuilds contactId from the list, and an older activity holds its one contact in contactId with an empty list
            // (§0.198's pre-ship round) — one naming either writes both.
            const written = new Set(Object.keys(data));
            if (written.has('contactIds') || written.has('contactId')) written.add('contactIds').add('contactId');
            const fields = Object.fromEntries(Object.entries(clean).filter(([k]) => k !== 'id' && k !== 'author' && written.has(k)));
            const misfit = fitRefusal(activities, fields, headers);
            if (misfit) return misfit;
            const mine = await ownerWriteFilter({ table: activities, entity: 'activity', orgId, userId, userRole });   // only while still the caller's or nobody's (state §0.275)
            const [upserted] = await db.update(activities).set({ ...fields, updatedAt: new Date() })
                .where(and(eq(activities.id, data.id), eq(activities.orgId, orgId), mine)).returning();
            if (!upserted) return await missedWrite({ table: activities, id: data.id, orgId, headers, gone: { statusCode: 404, headers, body: JSON.stringify({ error: 'Activity not found in your organization' }) } });
            await writeAudits(orgId, userId, [updateAudit('activity', target, upserted, { keys: Object.keys(fields), role: userRole, userId })]);   // what it changed (state §0.416)
            if (upserted.leadId) { try { await rescoreLead(orgId, upserted.leadId); } catch (e) { console.warn('lead rescore (put) failed:', e.message); } }
            // The deal it names now, and the one it named before when the edit moved it.
            return { statusCode: 200, headers, body: JSON.stringify({ activity: upserted, dealScores: await scoresSeen(auth, await rescoreDeals(orgId, [upserted.opportunityId, target.opportunityId])) }) };
        }
        if (event.httpMethod === 'DELETE') {
            if (event.queryStringParameters?.clear === 'true') {
                // Org-wide wipe — Admin only.
                const forbidden = requireRole(auth, ['Admin'], headers);
                if (forbidden) return forbidden;
                const deleted = await db.delete(activities).where(eq(activities.orgId, orgId)).returning({ id: activities.id });
                await writeAudit(orgId, {
                    action: 'activity.cleared', entityType: 'activity', entityId: 'ALL',
                    entityName: 'All activities', detail: `Cleared ${deleted.length} activities via clear=true`, userId,
                });
                // Every deal's score reads its activities (state §0.376). The clear has landed: a failure is the night's to catch up.
                try { await scoreOrgDeals(orgId, { train: false }); } catch (e) { console.warn('deal scores not kept after a clear:', e.message); }
                return { statusCode: 200, headers, body: JSON.stringify({ success: true, cleared: true, count: deleted.length }) };
            }
            const id = event.queryStringParameters?.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id or clear=true is required' }) };
            const [delActy] = await db.select({ leadId: activities.leadId, [ownerKeyFor('activity')]: ownerColumnOf(activities, 'activity') })
                .from(activities).where(and(eq(activities.id, id), eq(activities.orgId, orgId)));
            // Object-level authorization: reps may only delete their own or
            // unassigned activities. Same repName fault as the PUT above.
            const forbiddenDel = await assertOwnership({
                table: activities, entity: 'activity', id, orgId, userId, userRole, headers, row: delActy,
            });
            if (forbiddenDel) return forbiddenDel;
            // .returning() rather than a bare delete: a hard delete destroys the
            // audit trail's subject, so the row has to be captured in the same
            // statement that removes it. An id alone cannot be resolved back to a
            // name once the record is gone.
            const mine = await ownerWriteFilter({ table: activities, entity: 'activity', orgId, userId, userRole });   // only while still the caller's or nobody's (state §0.275)
            const [deletedRow] = await db.delete(activities).where(and(eq(activities.id, id), eq(activities.orgId, orgId), mine))
                // the row as stored, its created date as text too — the Undo puts that back (state §0.317)
                .returning({ ...getTableColumns(activities), createdAtText: createdAtTextOf(activities) });
            // An unknown id used to return success:true. It deleted nothing. Nor, since §0.275, a row reassigned since the
            // check: still here, the ownership refusal (missedWrite); gone, the 404.
            if (!deletedRow) return await missedWrite({ table: activities, id, orgId, headers, gone: { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found', code: 'gone' }) } });   // none of this id in this org: a Delete pressed after one that landed reads it as done (state §0.273)
            await writeAudit(orgId, deletionAudit('activity', deletedRow, { userId, byRole: roleLabelOf(userRole) }));
            if (delActy?.leadId) { try { await rescoreLead(orgId, delActy.leadId); } catch (e) { console.warn('lead rescore (del) failed:', e.message); } }
            return { statusCode: 200, headers, body: JSON.stringify({ success: true, createdAtText: deletedRow.createdAtText, dealScores: await scoresSeen(auth, await rescoreDeals(orgId, [deletedRow.opportunityId])) }) };   // the Undo re-sends createdAtText (state §0.317)
        }
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    } catch (err) {
        const amb = ambiguousOwnerResponse(err, headers);
        if (amb) return amb;
        console.error('Activities error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'activities') };
    }
};
