import { db } from '../../db/index.js';
import { leads } from '../../db/schema.js';
import { eq, asc, and, sql } from 'drizzle-orm';
import { verifyAuth, canSeeAll, isReadOnly, requireRole, requireWrite } from './auth.mjs';
import { addressesRefused, addressBatchRefused } from '../../src/utils/orgIdentity.js';   // an address named anew reads as one (state §0.430)
import { isRecordId, fitRefusal, repeatRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { crmReadScope } from '../../src/utils/roles.js';
import { dispatchWebhook } from './webhooks.mjs';
import { dispatchAutomations } from './dispatch-automations.mjs';
import { leadEventData } from '../../src/utils/automationEvents.js';
import { fromWebForm, webLeadIdRefused } from '../../src/utils/webToLead.js';
import { convertedAtRefused, firstConversion } from '../../src/utils/leadConversion.js';   // the converted date is the server's (state §0.343)
import { leadScoreRefused, leadScoreToStore } from '../../src/utils/leadScoreValue.js';   // a score is a whole number 0-100, or none (state §0.409)
import { checkOf, checkPassedOf, checkNotListOf } from '../../src/utils/importCheck.js';   // the import's whole-file check (state §0.369)
import {
    serverErrorBody, writeAudit, writeAudits, getCallerId, bulkInsert, assertOwnership,
    ambiguousOwnerResponse,
    ownerDecided, ownersDecided, ownerAnswer,   // the owner a save names, one rule (state §0.365; an import's rows §0.369)
    ownIdTaken, ownerWriteFilter, missedWrite,
} from './_lib.mjs';
import { deletionAudit, updateAudit, createAudit, bulkAudit } from './_audit.mjs';
import { settings as settingsTable, activities as activitiesTable } from '../../db/schema.js';
import { requestDay } from './_screenDay.mjs';   // the day a lead was converted or first touched (state §0.425)
import { scoreLead, DEFAULT_LEAD_SCORING } from './score-lead.mjs';
import { getUnassignedLeadsVisible } from './_leadAccess.mjs';   // the org's switch, shared with the claim requests (state §0.373)

// The default rules are an org that stored none. A read that failed throws, to the
// request's 500 (state §0.292): by the defaults it stored a score the org's own rules
// never gave — one to an org that turned scoring off. So with a lead's activities.
async function getLeadScoring(orgId) {
    const [row] = await db.select().from(settingsTable).where(eq(settingsTable.orgId, orgId));
    return row?.extra?.leadScoring || DEFAULT_LEAD_SCORING;
}

async function scoreColumns(orgId, lead, cfg) {
    let events = [];
    if (lead.id) {
        const acts = await db.select().from(activitiesTable).where(and(eq(activitiesTable.orgId, orgId), eq(activitiesTable.leadId, lead.id)));
        events = acts.map(a => ({ type: a.type, at: a.date || a.createdAt }));
    }
    const sc = scoreLead(lead, cfg, Date.now(), events);
    return sc ? { ...sc, scoreUpdatedAt: new Date() } : {};
}

const ADDRESSES = [['email', 'Email']];

export const handler = async (event) => {
    const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' };
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error, ...(auth.code ? { code: auth.code } : {}) }) };
    const { userId, orgId, userRole } = auth;

    // Server-side role enforcement: ReadOnly can never mutate, regardless of
    // what the client UI allows. Runs before any handler logic.
    // Shared write gate. Denies ReadOnly AND Technician: a technician's only
    // write capability is the field whitelist in dispatch-jobs.mjs, so they must
    // not be able to mutate CRM records. Previously this checked isReadOnly
    // alone, which would have granted a new role full write access by default.
    const forbidden = requireWrite(auth, event, headers);
    if (forbidden) return forbidden;

    const sanitize = (d) => ({
        id:             d.id,
        firstName:      d.firstName    || null,
        lastName:       d.lastName     || null,
        company:        d.company      || null,
        title:          d.title        || null,
        email:          d.email        || null,
        phone:          d.phone        || null,
        source:         d.source       || null,
        status:         d.status       || 'New',
        score:          leadScoreToStore(d.score),
        estimatedARR:   d.estimatedARR ?? null,
        assignedTo:     d.assignedTo   || null,
        notes:          d.notes        || null,
        convertedAt:    d.convertedAt  || null,
        firstTouchDate: d.firstTouchDate || null,
    });

    try {
        if (event.httpMethod === 'GET') {
            let results = await db.select().from(leads).where(eq(leads.orgId, orgId)).orderBy(asc(leads.createdAt));
            // What the caller may READ (src/utils/roles.js): 'all' for Admin, Manager
            // and a Dispatcher, 'none' for a Technician, 'own' for everyone else. A
            // READ scope only — canSeeAll stays the WRITE authority (guide §18b45).
            const readScope = crmReadScope(userRole);
            if (readScope === 'none') {
                results = [];
            } else if (readScope === 'own') {
                // Visibility keys on the OWNER ID now. The display-name
                // comparison this replaces was the same string equality the
                // write path used, so a renamed user disappeared from their own
                // list and two users sharing a name saw each other's records.
                //
                // A caller with no roster row stays null (a failed read is a 500,
                // state §0.292) and sees only
                // unassigned rows — the same fail-closed direction mayMutate()
                // takes on writes.
                const callerId = await getCallerId(userId, orgId);
                // Whether the unassigned rows are visible at all is an admin
                // policy (settings.extra.unassignedLeadsVisibleToReps). The
                // strict branch guards the OWNER side with `!!l.ownerId`
                // because a bare `l.ownerId === callerId` matches null === null:
                // an unresolvable caller would receive exactly the unassigned
                // rows the toggle hides — two absences comparing equal in the
                // permissive direction, the 18b22 shape. With the guard, a null
                // caller under the strict policy sees NOTHING, which is the
                // fail-closed reading of both rules at once.
                const unassignedVisible = await getUnassignedLeadsVisible(orgId);
                results = unassignedVisible
                    ? results.filter(l => !l.ownerId || l.ownerId === callerId)
                    : results.filter(l => !!l.ownerId && l.ownerId === callerId);
            }
            return { statusCode: 200, headers, body: JSON.stringify({ leads: results }) };
        }
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body);
            // The leads import's whole-file check (state §0.369; PLAN step 31): `?check=true` runs the bulk branch's every
            // refusal and stops before its write, as the deals import's (state §0.366). A single body is never checked.
            const checking = checkOf(event) === 'true';
            if (checking && !Array.isArray(data)) return checkNotListOf(headers);

            // Bulk insert — body is an array. The CSV importer has always sent
            // one, and this branch did not exist: an array has no `.id`, so
            // every leads import fell into the single-insert guard below and
            // returned 400 'id is required' before touching the database. The
            // import had therefore never worked. Mirrors the accounts and
            // contacts POST branches (18b8).
            if (Array.isArray(data)) {
                if (data.length === 0) return { statusCode: 200, headers, body: JSON.stringify(checking ? { checked: 0 } : { leads: [], inserted: 0, failed: [] }) };
                if (data.some(d => !isRecordId(d?.id))) return { statusCode: 400, headers, body: JSON.stringify({ error: 'every row requires an id' }) };
                // One id twice is refused, as accounts and deals refuse it (state §0.419): the owner is decided by row id, so the row that landed could carry the other's.
                const twice = repeatRefusal(data, headers);
                if (twice) return twice;
                // Nor an id of the web form's, nor an email that reads as no address (state §0.430): the batch whole, its rows named.
                const formIds = data.filter(d => webLeadIdRefused(d.id));
                if (formIds.length) return { statusCode: 400, headers, body: JSON.stringify({ ...webLeadIdRefused(formIds[0].id), ids: formIds.map(d => d.id) }) };
                const strays = addressBatchRefused(data, ADDRESSES);
                if (strays) return { statusCode: 400, headers, body: JSON.stringify(strays) };
                // A lead's converted date is the server's (state §0.343): a batch naming one is refused whole, naming its rows.
                const dated = data.filter(d => convertedAtRefused(d, null));
                if (dated.length) return { statusCode: 400, headers, body: JSON.stringify({ ...convertedAtRefused(dated[0], null), ids: dated.map(d => d.id) }) };
                // Nor a score that is none (state §0.409) — asked whether scoring is on or off, so one file has one answer.
                const offScore = data.filter(d => leadScoreRefused(d, null));
                if (offScore.length) return { statusCode: 400, headers, body: JSON.stringify({ ...leadScoreRefused(offScore[0], null), ids: offScore.map(d => d.id) }) };
                // Every row's assignee by the single create's rule (state §0.369; PLAN step 31; Jeff, 18 Dec: "All four
                // imports", "Refuse whole file", "As creating one"): a name is an active, joined member of this org that one
                // member holds; a Sales Rep's rows name only herself, and her blank is hers; an Admin's or a Manager's blank
                // goes to the unassigned pool. A row naming any other refuses the file whole, each row named.
                const owners = await ownersDecided(data, { entity: 'lead', orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), gate: 'lead', create: true, labelOf: (r) => [r.firstName, r.lastName].map(x => String(x ?? '').trim()).filter(Boolean).join(' ') || r.company });
                const ownerRefusal = ownerAnswer(owners, headers);
                if (ownerRefusal) return ownerRefusal;
                if (checking) return checkPassedOf(data, headers);   // every refusal asked, nothing written (state §0.369)

                // Config read ONCE for the batch, not once per row.
                const cfgBulk = await getLeadScoring(orgId);
                const nowIso = new Date().toISOString();
                const rows = data.map(d => {
                    const clean = sanitize(d);
                    // scoreColumns() queries activities by leadId to fold
                    // engagement into the score. These ids are freshly minted by
                    // the client, so that query can only ever return zero rows —
                    // scoring inline with no events skips one DB round-trip per
                    // lead, which at 400 rows a chunk is the difference between
                    // finishing and hitting the function timeout.
                    const sc = scoreLead({ ...clean, createdAt: nowIso }, cfgBulk, Date.now(), []);
                    return { ...clean, ...(sc ? { ...sc, scoreUpdatedAt: new Date() } : {}), ...owners.decided.get(d.id).write };
                });

                // Chunked with per-row isolation by bisection — see bulkInsert
                // in _bulk.mjs (18b8). One malformed row no longer discards the
                // whole import.
                const result = await bulkInsert({ table: leads, rows, orgId });

                // Deliberately no lead.created webhook or automation dispatch on
                // this path: firing N of them inline would exceed the same time
                // budget bulkInsert is bounded by. The single-insert branch below
                // still dispatches. Bulk-import notification is a separate job —
                // see the note in ACCELEREP_CURRENT_STATE.
                await writeAudits(orgId, userId, [bulkAudit('lead', { created: result.inserted, asked: data.length, role: userRole, userId })]);   // state §0.416
                return { statusCode: 201, headers, body: JSON.stringify(result) };
            }

            // Single insert
            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };

            // The web form's ids are its own (state §0.430; Jeff, 15 Dec, Q78: "A"): they mark a stranger's words. A backup's
            // restore lands a real one by its own path.
            const stray = webLeadIdRefused(data.id) || addressesRefused(data, ADDRESSES);
            if (stray) return { statusCode: 400, headers, body: JSON.stringify(stray) };

            // §0.58 on CREATE, by the one owner rule (state §0.365, gate 'lead'): creating is not assigning — but NAMING
            // someone else on create is. A non-canSeeAll caller may create leads that are blank (→ caller-owned) or that
            // name THEMSELVES; any other name is refused 403. A canSeeAll caller whose payload MENTIONS assignedTo and
            // leaves it blank means deliberately UNASSIGNED — the request-flow pool seed; an ABSENT key keeps
            // caller-owns-what-they-create. A member named is an active member of this org, refused in words otherwise
            // (Q12 A). The bulk/import branch above asks the same rule of every row since §0.369.
            const owner = await ownerDecided({ entity: 'lead', sent: data, orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), gate: 'lead' });
            const refusal = ownerAnswer(owner, headers);
            if (refusal) return refusal;
            const datedPost = convertedAtRefused(data, null);   // the converted date is the server's (state §0.343)
            if (datedPost) return { statusCode: 400, headers, body: JSON.stringify(datedPost) };
            const scorePost = leadScoreRefused(data, null);   // a whole number 0-100, or none (state §0.409)
            if (scorePost) return { statusCode: 400, headers, body: JSON.stringify(scorePost) };

            const cleanPost = sanitize(data);
            const cfgPost = await getLeadScoring(orgId);
            const scoredPost = await scoreColumns(orgId, { ...cleanPost, createdAt: new Date().toISOString() }, cfgPost);
            const newRow = { ...cleanPost, ...scoredPost, ...owner.write };
            const misfit = fitRefusal(leads, newRow, headers);
            if (misfit) return misfit;
            // A taken id writes nothing and is answered 409 (state §0.261, the unknown-save rule's Part 6): it was a primary-key
            // 500. Held in THIS org — an earlier press of this create landed — it says code 'idInUse', read by the screen as landed.
            const [inserted] = await db.insert(leads).values({ ...newRow, orgId }).onConflictDoNothing({ target: leads.id }).returning();
            if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That lead id is already in use.', ...(await ownIdTaken(leads, newRow.id, orgId) ? { code: 'idInUse' } : {}) }) };

            await writeAudit(orgId, createAudit('lead', inserted, { role: userRole, userId }));   // before the rules, so they never lose it (state §0.416)

            // Webhook: lead.created
            await dispatchWebhook(orgId, 'lead.created', {
                id:            inserted.id,
                first_name:    inserted.firstName,
                last_name:     inserted.lastName,
                company:       inserted.company,
                email:         inserted.email,
                source:        inserted.source,
                status:        inserted.status,
                score:         inserted.score,
                estimated_arr: inserted.estimatedARR ? Number(inserted.estimatedARR) : null,
                assigned_to:   inserted.assignedTo,
            });
            // Waited for (state §0.358; guide §18b182): a run left behind is frozen with the function. Never throws; bounded.
            await dispatchAutomations(orgId, 'lead.created', leadEventData(inserted));

            return { statusCode: 201, headers, body: JSON.stringify({ lead: inserted }) };
        }
        if (event.httpMethod === 'PUT') {
            const data = JSON.parse(event.body);
            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };

            // Fetch existing so we can detect first-time conversion and first touch
            const [existing] = await db.select().from(leads).where(and(eq(leads.id, data.id), eq(leads.orgId, orgId)));
            // PUT is strictly an update: unknown ids 404 instead of silently creating.
            if (!existing) {
                return { statusCode: 404, headers, body: JSON.stringify({ error: 'Lead not found' }) };
            }
            // Object-level authorization: reps may only edit their own or
            // unassigned leads. `existing` is the full row, already loaded above,
            // so no second query is issued.
            const forbiddenPut = await assertOwnership({
                table: leads, entity: 'lead', id: data.id, orgId, userId, userRole, headers, row: existing,
            });
            if (forbiddenPut) return forbiddenPut;

            // ── Partial-update merge (the users.mjs mergeForUpdate pattern, minus
            // the blob flatten: lead rows are flat). sanitize() below REBUILDS the
            // whole row from its input and the upsert writes it with
            // set: { ...updateData } — no column-level merge anywhere. So a PUT
            // carrying a partial payload did not update those fields, it REPLACED
            // THE ROW: the client's saveLead sends { id, ...patch } (two keys for
            // a status change), which sanitized to null for firstName, lastName,
            // company, email, phone, source, notes, estimatedARR and assignedTo.
            // Overlaying the payload on the stored row gives field-present
            // semantics: a key sent is applied (including an explicit null or '',
            // which is how an assignment is cleared), a key omitted keeps its
            // stored value. This also fixes scoring on partial PUTs, which was
            // recomputing from a mostly-null row.
            //
            // ownerDecided below still receives the RAW body on purpose: its
            // 18b13 change-detection keys on whether the REQUEST mentioned
            // assignedTo, and merging first would make every PUT look like a
            // reassignment.
            const clean = sanitize({ ...existing, ...data });
            // Reassigning a lead re-keys its ownership, by the one owner rule (state §0.365); a PUT that never
            // mentioned assignedTo leaves it alone (18b13). Applied to `clean` AFTER sanitize, which would otherwise
            // not carry the column.
            // Assignment is a MANAGED action (§0.58, Jeff's call 2 Sep): only Admin/Manager may change who owns a
            // lead (gate 'lead'). Reps claim through the request flow (lead-requests.mjs), never by writing the owner.
            // assertOwnership above still governs which ROWS a rep may edit; this governs one FIELD on them. Denied
            // only on an actual CHANGE of owner by id, not on any mention of the key: a name the lead already holds is
            // never asked (a rep's ordinary edit can carry it back unchanged), and a name that names no member on an
            // unassigned lead names no one the rep may give it to — refused, never written as a label.
            const owner = await ownerDecided({ entity: 'lead', sent: data, stored: existing, orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), gate: 'lead' });
            const refusal = ownerAnswer(owner, headers);
            if (refusal) return refusal;
            // The converted date is the server's (state §0.343): a body naming any but the stored one is refused, nothing written.
            const datedPut = convertedAtRefused(data, existing);
            if (datedPut) return { statusCode: 400, headers, body: JSON.stringify(datedPut) };
            const strayPut = addressesRefused(data, ADDRESSES, existing);   // the address it holds never asked again (state §0.430)
            if (strayPut) return { statusCode: 400, headers, body: JSON.stringify(strayPut) };
            const scorePut = leadScoreRefused(data, existing);   // the score it holds never asked again (state §0.409)
            if (scorePut) return { statusCode: 400, headers, body: JSON.stringify(scorePut) };
            if (owner.write) Object.assign(clean, owner.write);
            const today = requestDay(event);

            // A lead's first conversion (state §0.343): the stored row not Converted and holding no converted date, this one
            // Converted. Only then is the date stamped. The merge carries the stored date otherwise (a body may name only that
            // one, refused above), and the write holds it in its own SQL — never cleared, never moved.
            const firstConvert = firstConversion(existing, clean);
            if (firstConvert) clean.convertedAt = today;

            // Auto-set firstTouchDate once — when the lead is first assigned or
            // status moves beyond New for the first time. Never overwrite once set.
            if (!existing?.firstTouchDate && !clean.firstTouchDate) {
                const isNowTouched = clean.assignedTo || (clean.status && clean.status !== 'New');
                if (isNowTouched) {
                    clean.firstTouchDate = today;
                }
            } else if (existing?.firstTouchDate && !clean.firstTouchDate) {
                // Preserve existing value — sanitize may have nulled it if not in payload
                clean.firstTouchDate = existing.firstTouchDate;
            }

            const cfgPut = await getLeadScoring(orgId);
            Object.assign(clean, await scoreColumns(orgId, clean, cfgPut));

            const { id, ...updateData } = clean;
            const misfit = fitRefusal(leads, updateData, headers);
            if (misfit) return misfit;
            const mine = await ownerWriteFilter({ table: leads, entity: 'lead', orgId, userId, userRole });   // only while still the caller's or nobody's (state §0.275)
            // An update alone (state §0.419): a lead deleted since the read was written again by the insert that stood here.
            const write = db.update(leads)
                .set({ ...updateData, convertedAt: sql`coalesce(nullif(btrim(${leads.convertedAt}), ''), ${updateData.convertedAt ?? null})`, updatedAt: new Date() })
                .where(and(eq(leads.id, data.id), eq(leads.orgId, orgId), mine))
                .returning();
            // The first conversion claimed in the write's own batch (state §0.343; Jeff, 8 Dec: "Close it now"): the row, in this
            // org and still the caller's or nobody's, holding no converted date and not Converted — stamped now. Two saves
            // converting one lead at once: the second's claim waits on the first's and finds the date, so lead.converted fires once.
            let upserted, claimedConversion = false;
            if (firstConvert) {
                const [claim, rows] = await db.batch([
                    db.update(leads).set({ convertedAt: today })
                        .where(and(eq(leads.id, data.id), eq(leads.orgId, orgId), mine, sql`nullif(btrim(${leads.convertedAt}), '') is null`, sql`${leads.status} is distinct from 'Converted'`))
                        .returning({ id: leads.id }),
                    write,
                ]);
                claimedConversion = claim.length > 0;
                [upserted] = rows;
            } else {
                [upserted] = await write;
            }

            // Nothing written: the lead was deleted since the read — not found; or, since §0.275, a rep's write on a
            // lead reassigned since the check: still here, the ownership refusal.
            if (!upserted) return await missedWrite({ table: leads, id: data.id, orgId, headers, gone: { statusCode: 404, headers, body: JSON.stringify({ error: 'Lead not found in your organization' }) } });

            // What it changed (state §0.416), before the rules, so they never lose it.
            await writeAudits(orgId, userId, [updateAudit('lead', existing, upserted, { keys: [...Object.keys(data), ...Object.keys(owner.write || {})], role: userRole, userId })]);

            // lead.converted — the webhook and the rules — on the lead's first conversion only (state §0.343; Jeff, 8 Dec: "File
            // all, fix re-convert now"): the save that claimed it. A lead moved out of Converted and back keeps its date and fires
            // neither again. It fired on every move into Converted while this comment said once.
            if (claimedConversion) {
                await dispatchWebhook(orgId, 'lead.converted', {
                    id:            upserted.id,
                    first_name:    upserted.firstName,
                    last_name:     upserted.lastName,
                    company:       upserted.company,
                    email:         upserted.email,
                    assigned_to:   upserted.assignedTo,
                    converted_at:  upserted.convertedAt,
                }, { outside: fromWebForm(upserted) });
                // A web-form lead's Convert: a stranger typed its fields — a rule's Slack post for it read as written (state §0.330).
                // Waited for (state §0.358; guide §18b182): a run left behind is frozen with the function. Never throws; bounded.
                await dispatchAutomations(orgId, 'lead.converted', leadEventData(upserted), { outside: fromWebForm(upserted) });
            }

            return { statusCode: 200, headers, body: JSON.stringify({ lead: upserted }) };
        }
        if (event.httpMethod === 'DELETE') {
            if (event.queryStringParameters?.clear === 'true') {
                // Org-wide wipe — Admin only.
                const forbidden = requireRole(auth, ['Admin'], headers);
                if (forbidden) return forbidden;
                const deleted = await db.delete(leads).where(eq(leads.orgId, orgId)).returning({ id: leads.id });
                await writeAudit(orgId, {
                    action: 'lead.cleared', entityType: 'lead', entityId: 'ALL',
                    entityName: 'All leads', detail: `Cleared ${deleted.length} leads via clear=true`, userId,
                });
                return { statusCode: 200, headers, body: JSON.stringify({ success: true, cleared: true, count: deleted.length }) };
            }
            const id = event.queryStringParameters?.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id or clear=true is required' }) };
            // Object-level authorization: reps may only delete their own or
            // unassigned leads.
            //
            // ORDERING IS LOAD-BEARING: this must stay ABOVE the Admin role gate.
            // Both refusals are 403 and only the body distinguishes them, so a
            // non-owner gets the ownership message and an owner gets the role
            // message. The delete gate asserts that split.
            const forbiddenOwn = await assertOwnership({
                table: leads, entity: 'lead', id, orgId, userId, userRole, headers,
            });
            if (forbiddenOwn) return forbiddenOwn;
            // Admin only. Reps close deals Won or Lost rather than deleting them,
            // and that rule was DESIGN INTENT ONLY -- this branch was ownership-
            // checked, so canSeeAll being false for a rep still let them delete
            // their own records through the API. The clear=true branch above has
            // always been gated; this one never was.
            const forbiddenDelete = requireRole(auth, ['Admin'], headers);
            if (forbiddenDelete) return forbiddenDelete;
            // .returning() rather than a bare delete: a hard delete destroys the
            // audit trail's subject, so the row has to be captured in the same
            // statement that removes it. An id alone cannot be resolved back to a
            // name once the record is gone.
            const [deletedRow] = await db.delete(leads).where(and(eq(leads.id, id), eq(leads.orgId, orgId))).returning();
            // An unknown id used to return success:true. It deleted nothing.
            // Still a 404 (it deleted nothing) — with code 'gone' since §0.271: a Delete pressed again after one that landed, its
            // answer lost, is read by the screen as done, never "Lead not deleted" over a lead that is gone.
            if (!deletedRow) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found', code: 'gone' }) };
            await writeAudit(orgId, deletionAudit('lead', deletedRow, { userId, byRole: 'Admin' }));
            return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
        }
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    } catch (err) {
        const amb = ambiguousOwnerResponse(err, headers);
        if (amb) return amb;
        console.error('Leads error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'leads') };
    }
};
