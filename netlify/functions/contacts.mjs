import { db } from '../../db/index.js';
import { contacts } from '../../db/schema.js';
import { eq, asc, and, inArray, getTableColumns } from 'drizzle-orm';
import { verifyAuth, requireRole, canSeeAll, isReadOnly, requireWrite } from './auth.mjs';
import { isRecordId, fitRefusal, batchRefusal, repeatRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { crmReadScope, roleLabelOf } from '../../src/utils/roles.js';
import { restoredCreated } from '../../src/utils/restoredCreated.js';
import { addressesRefused, addressBatchRefused } from '../../src/utils/orgIdentity.js';   // an address named anew reads as one (state §0.430)
import { createdAtTextOf, createdAtWrite } from './_restoredAt.mjs';   // a delete's Undo puts the created date back (state §0.317)
import {
    serverErrorBody, writeAudit, writeAudits, getCallerId, bulkUpsert, bulkInsert, assertOwnership,
    rekeyBulkOwners, ambiguousOwnerResponse,
    ownerDecided, ownersDecided, ownerAnswer,   // the owner a save names, one rule (state §0.365; an import's rows §0.369)
    ownIdTaken, ownerWriteFilter, missedWrite, ownerClaim, batchLost, stampAsRead, stampStill,
} from './_lib.mjs';
import { ownerColumnOf, mayMutate } from './_ownership.mjs';
import { deletionAudit, updateAudit, createAudit, bulkAudit } from './_audit.mjs';
import { openDealNamingContact, openDealNamingAnyContact, openDealRefusal, noOpenDealNaming } from './_openDeals.mjs';
import { notMerged, mergedDeleteRefusal, mergedPutRefusal, survivorSeenBy, mergedAwayIds, mergedApart, mergeMarkBack } from './_mergedDelete.mjs';   // a merged-away contact is never deleted (state §0.282), nor saved over (§0.389)
import { renameOnDeals, renameFromFile } from './_contactNames.mjs';   // a new name on the deals they are on (state §0.391)
import { partialRows, cellsStanding } from './_sanitize.mjs';
import { fitColumn } from '../../src/utils/columnFit.js';
import { checkLinks, checkBulkLinks, clearStrayLinks } from './_links.mjs';
import { checkOf, checkPassedOf, checkNotListOf, checkOwnersOnlyOf } from '../../src/utils/importCheck.js';   // the import's owner check (state §0.369)

// The links a contact stores, each a live row of this org when a write names it anew (state §0.199):
// its account, and the contacts on its org chart.
const CONTACT_LINKS = [
    { key: 'accountId', kind: 'account' },
    { key: 'managers', kind: 'contact', shape: 'chips' },
    { key: 'directReports', kind: 'contact', shape: 'chips' },
];

// The addresses a contact holds (state §0.430): one named anew reads as one address; one it holds is never asked again.
const ADDRESSES = [['email', 'Email'], ['personalEmail', 'Email 2']];

const ON_OPEN_DEAL = 'This contact is on an open deal. Take them off the deal, or close it, before deleting.';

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

    const sanitize = (d) => ({
        id:                d.id,
        prefix:            d.prefix            || null,
        firstName:         d.firstName         || null,
        middleName:        d.middleName        || null,
        lastName:          d.lastName          || null,
        suffix:            d.suffix            || null,
        nickName:          d.nickName          || null,
        title:             d.title             || null,
        company:           d.company           || null,
        accountId:         d.accountId         || null,
        department:        d.department        || null,
        workLocation:      d.workLocation      || null,
        email:             d.email             || null,
        personalEmail:     d.personalEmail     || null,
        phone:             d.phone             || null,
        mobile:            d.mobile            || null,
        address:           d.address           || null,
        address2:          d.address2          || null,
        city:              d.city              || null,
        state:             d.state             || null,
        zip:               d.zip               || null,
        country:           d.country           || null,
        managers:          d.managers          || [],
        directReports:     d.directReports     || [],
        assistantName:     d.assistantName     || null,
        homeAddress:       d.homeAddress       || null,
        notes:             d.notes             || null,
        assignedRep:       d.assignedRep       || null,
        assignedTerritory: d.assignedTerritory || null,
        doNotContact:      d.doNotContact === true ? true : false,
        buyerPersona:      fitColumn(contacts.buyerPersona, d.buyerPersona || null),   // a persona's name, cut to its column (§0.335)
    });

    try {
        if (event.httpMethod === 'GET') {
            let results = await db.select().from(contacts).where(eq(contacts.orgId, orgId)).orderBy(asc(contacts.lastName));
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
            return { statusCode: 200, headers, body: JSON.stringify({ contacts: results }) };
        }
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body);
            // The contacts import's owner check (state §0.369; PLAN step 31): `?check=owners` decides every row's owner, below,
            // and stops — the rows name companies the import makes first, so their links are asked at the write. A whole-file
            // check (`?check=true`) is refused here, never taken as a write (the review of §0.369).
            const check = checkOf(event);
            if (check === 'true') return checkOwnersOnlyOf(headers);
            const checking = check === 'owners';
            if (checking && !Array.isArray(data)) return checkNotListOf(headers);
            // Bulk insert — body is an array
            if (Array.isArray(data)) {
                if (data.length === 0) return { statusCode: 200, headers, body: JSON.stringify(checking ? { checked: 0 } : { contacts: [], inserted: 0, failed: [] }) };
                if (data.some(d => !isRecordId(d?.id))) return { statusCode: 400, headers, body: JSON.stringify({ error: 'every row requires an id' }) };
                // One id twice is refused, as accounts and deals refuse it (state §0.419): the owner is decided by row id, so the row that landed could carry the other's.
                const twice = repeatRefusal(data, headers);
                if (twice) return twice;
                // Every row's owner by the single create's rule, first (state §0.369; PLAN step 31; Jeff, 18 Dec: "All four
                // imports", "Refuse whole file"): an Assign Rep named, or an owner by id, is an active, joined member of this
                // org that one member holds. A blank goes where the import's "New contacts go to:" says — the importer by id
                // (the default), a member by id, or an Admin's or a Manager's Unassigned sent as a null id; a row asking nothing
                // the importer's (importBlankOf). A row naming any other refuses the file whole, each row named — before anything
                // is read or written.
                const owners = await ownersDecided(data, { entity: 'contact', orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), create: true, labelOf: (r) => [r.firstName, r.lastName].map(x => String(x ?? '').trim()).filter(Boolean).join(' ') || r.email });
                const ownerRefusal = ownerAnswer(owners, headers);
                if (ownerRefusal) return ownerRefusal;
                if (checking) return checkPassedOf(data, headers);   // the owners asked, nothing written (state §0.369)
                const strays = addressBatchRefused(data, ADDRESSES);
                if (strays) return { statusCode: 400, headers, body: JSON.stringify(strays) };
                // Chunked with per-row isolation by bisection — see bulkInsert in
                // _lib.mjs (18b8). The removed onConflictDoNothing() could never
                // fire: the only unique constraint is the id primary key and every
                // id is a fresh randomUUID from the client.
                // Each link a row names is one of this org's — the batch's own new contacts too, on one
                // another's org chart, and only there (state §0.199): an id this org already holds is no new
                // row (its insert will not land), so a link to it is asked as any link is. A batch naming a
                // stray is refused whole.
                const batchIds = data.map(d => d.id);
                const taken = new Set((await db.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.orgId, orgId), inArray(contacts.id, batchIds)))).map(r => r.id));
                const linked = await checkBulkLinks(CONTACT_LINKS, data, orgId, { also: { kind: 'contact', ids: new Set(batchIds.filter(id => !taken.has(id))) } });
                if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field, ids: linked.ids }) };
                // Each row written with the owner decided for it, above (both columns, from one roster row).
                const owned = { rows: linked.rows.map(d => ({ ...sanitize(d), ...owners.decided.get(d.id).write })) };
                const result = await bulkInsert({ table: contacts, rows: owned.rows, orgId });
                // A row of the batch that did not land leaves no link to it: an org-chart entry naming one is
                // cleared (state §0.199 — the batch's own rows were counted live).
                if (result.failed.length) {
                    const swept = await clearStrayLinks(orgId, new Map([[contacts, result.insertedIds]]));
                    result.linksCleared = swept.cleared;
                    if (swept.failed.length) result.linksNotChecked = swept.failed;   // said, not left silent
                }
                await writeAudits(orgId, userId, [bulkAudit('contact', { created: result.inserted, asked: data.length, role: userRole, userId })]);   // state §0.416
                return { statusCode: 201, headers, body: JSON.stringify(result) };
            }
            // Single insert
            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };
            // A restore's created date (state §0.317; Jeff, 1 Dec: "Yes, all three"): a POST marked a restore reads the text
            // its delete answered (`createdAtText`), as Postgres prints the column — any role that may delete a contact may Undo it, as the owner mark is; a forged one dates a row it makes no later than now; any other shape refused
            // here, before anything is read or written; none named, the column's default (the Undo). A create not marked a
            // restore reads none.
            const created = data.restore === true ? restoredCreated(data.createdAtText) : null;
            if (created?.error) return { statusCode: 400, headers, body: JSON.stringify({ error: created.error, field: 'createdAtText' }) };
            const stray = data.restore === true ? null : addressesRefused(data, ADDRESSES);   // an Undo puts back what was held
            if (stray) return { statusCode: 400, headers, body: JSON.stringify(stray) };
            // Each link it names is one of this org's (state §0.199).
            const linked = await checkLinks(CONTACT_LINKS, data, null, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            // Its owner by the one owner rule (state §0.365). A delete's Undo marks its POST a restore (state §0.236;
            // Jeff's Q4 "Any role, by id"): the owner it was stored with, by id — a member of THIS org, any status, else
            // none and the name with it — never the caller, never a name looked up again (the rule's restore step,
            // restoreOwner.js). For any role that may delete a contact (reps delete their own and unassigned ones); a
            // forged mark is filed (OPEN_ITEMS, Left by §0.365). A create names an active member of this org, or none:
            // the caller.
            const owner = await ownerDecided({ entity: 'contact', sent: data, orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), restore: data.restore === true });
            const refusal = ownerAnswer(owner, headers);
            if (refusal) return refusal;
            const newRow = { ...sanitize({ ...data, ...linked.set }), ...owner.write };
            const misfit = fitRefusal(contacts, newRow, headers);
            if (misfit) return misfit;
            // An id another org holds writes nothing — answered, not crashed on the key (state §0.199). A restore of one merged
            // away comes back merged away while that merge stands (mergeMarkBack, state §0.389) — a mark no merge made is not written.
            const [inserted] = await db.insert(contacts).values({ ...newRow, orgId, ...createdAtWrite(created), ...(data.restore === true ? mergeMarkBack('contact', data, orgId) : {}) }).onConflictDoNothing({ target: contacts.id }).returning();
            // Held in THIS org: an earlier press of this create landed (state §0.261, the unknown-save rule's Part 6) — said
            // with code 'idInUse', which the screen reads as landed. Another org's id: the words alone, below.
            if (!inserted && await ownIdTaken(contacts, newRow.id, orgId)) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That contact id is already in use.', code: 'idInUse' }) };
            if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That contact id is already in use.' }) };
            await writeAudit(orgId, createAudit('contact', inserted, { restored: data.restore === true, role: userRole, userId }));   // state §0.416
            return { statusCode: 201, headers, body: JSON.stringify({ contact: inserted }) };
        }
        if (event.httpMethod === 'PUT') {
            const data = JSON.parse(event.body);
            // Bulk update — body is an array. Used by the CSV importer's
            // "overwrite" path, which previously issued one PUT per record.
            // See bulkUpsert in _bulk.mjs for the chunking and safety notes.
            if (Array.isArray(data)) {
                if (data.length === 0) return { statusCode: 200, headers, body: JSON.stringify({ updated: 0, notFound: [], forbidden: [] }) };
                if (data.some(d => !isRecordId(d?.id))) return { statusCode: 400, headers, body: JSON.stringify({ error: 'every row requires an id' }) };
                // Reps may only overwrite their own or unassigned records. Resolved
                // once here rather than per row; null means "may edit everything".
                // Resolved unconditionally; canSeeAll is an explicit parameter
                // below. The retired ternary made a null caller mean both
                // "trusted Admin" and "unidentifiable" (18b20).
                const callerId = await getCallerId(userId, orgId);
                    // partialRows, not sanitize() alone. sanitize() is a FULL-ROW
                    // builder -- it expands a payload rather than filtering one --
                    // and bulkUpsert derives its SET clause from the keys supplied,
                    // so feeding it a sanitized row wrote every column. A CSV
                    // overwrite carrying fourteen columns wrote all forty, blanking
                    // stage history, Team Notes and linked contacts with the empty
                    // arrays sanitize had just invented. 18b13: the fix belongs
                    // here, in the endpoint. The previous one was in the caller and
                    // sanitize put the columns straight back.
                // The owner id moves with the owner name (state §0.193).
                // Each link a row names anew is one of this org's; one a contact already holds is not
                // asked again (state §0.199). The stored rows are read whole: a key one row leaves out (a blank
                // cell, Q14 — state §0.216) is filled from its stored row, never written empty.
                const stored = await db.select()
                    .from(contacts).where(and(eq(contacts.orgId, orgId), inArray(contacts.id, data.map(d => d.id))));
                const storedById = new Map(stored.map(r => [r.id, r]));
                // One merged away since the importer's list was read is not written — onto a row no list shows (state §0.389):
                // answered apart, `merged`; one the caller may not save stays `forbidden`, below.
                const may = (r) => mayMutate({ ownerId: r.ownerId, callerId, canSeeAll: canSeeAll(userRole) });
                const merged = await mergedAwayIds('contact', stored.filter(may), orgId);
                const strays = addressBatchRefused(data.filter(d => storedById.has(d.id) && may(storedById.get(d.id))), ADDRESSES, (id) => storedById.get(id));
                if (strays) return { statusCode: 400, headers, body: JSON.stringify(strays) };
                const linked = await checkBulkLinks(CONTACT_LINKS, data.filter(d => !merged.includes(d.id)), orgId, { held: storedById });
                if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field, ids: linked.ids }) };
                const keyed = await rekeyBulkOwners(partialRows(linked.rows, sanitize, storedById), 'contact', { table: contacts, orgId });
                const misfit = batchRefusal(contacts, keyed.rows.filter(r => storedById.has(r.id) && may(storedById.get(r.id))), headers);
                if (misfit) return misfit;
                const result = await bulkUpsert({
                    table: contacts,
                    rows: keyed.rows,
                    orgId,
                    // Was `contacts.createdBy` -- a property that does not exist on
                    // this table. bulkUpsert does `if (ownerColumn)`, so undefined
                    // silently removed the owner from the projection and the
                    // forbidden branch could never fire: every rep could overwrite
                    // every contact in the org. Resolved through the registry now,
                    // which throws by name rather than degrading to "no owner".
                    ownerColumn: ownerColumnOf(contacts, 'contact'),
                    callerId,
                    canSeeAll: canSeeAll(userRole),
                    only: notMerged(contacts),   // one merged away since the read above (state §0.389)
                    stands: cellsStanding(linked.rows, { ownerName: 'assignedRep', ownerId: 'ownerId' }),   // a cell a row does not name, as stored (state §0.395)
                });
                // A name or title the file fills, on their deals too (state §0.391).
                const refilled = new Set(data.filter(d => ['firstName', 'lastName', 'title'].some(k => k in d)).map(d => d.id));
                await renameFromFile(orgId, stored.filter(r => refilled.has(r.id)));
                await writeAudits(orgId, userId, [bulkAudit('contact', { updated: result.updated, asked: data.length, keys: keyed.rows.flatMap((r) => Object.keys(r)), role: userRole, userId })]);   // state §0.416
                return { statusCode: 200, headers, body: JSON.stringify({ ...(await mergedApart('contact', result, merged, orgId, may)), ambiguousOwners: keyed.ambiguousOwners, unmatchedOwners: keyed.unmatchedOwners }) };
            }
            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };
            // PUT is strictly an update: unknown ids 404 instead of silently creating.
            // The stored row is read whole and the update built over it (state
            // §0.169): sanitize() builds a FULL row, so a body naming three fields
            // blanked the rest (CLAUDE.md; leads, opportunities and tasks merge the
            // same way).
            const [target] = await db.select().from(contacts).where(and(eq(contacts.id, data.id), eq(contacts.orgId, orgId)));
            if (!target) {
                return { statusCode: 404, headers, body: JSON.stringify({ error: 'Contact not found' }) };
            }
            // Object-level authorization. Previously selected contacts.createdBy,
            // which does not exist -- db.select({ owner: undefined }) THREW, so a
            // rep editing any contact got a 500 rather than an answer. Asked FIRST (state §0.365; OPEN_ITEMS 4.6
            // contacts-owner-before-check): the owner was decided before it, so a rep's save of another's contact
            // naming a name two members share answered the 409 naming them instead of "not yours".
            const forbiddenPut = await assertOwnership({
                table: contacts, entity: 'contact', id: data.id, orgId, userId, userRole, headers, row: target,
            });
            if (forbiddenPut) return forbiddenPut;
            // One merged away is never saved over (state §0.389; the batch plan's step 46): a tab loaded before the merge wrote
            // onto a row no list shows. Refused 409 'merged' in words naming the contact it lives on in, where the caller may
            // read that one; asked again in the write's own SQL (notMerged) and on a miss.
            const mergedAway = async () => mergedPutRefusal({ kind: 'contact', id: data.id, orgId, headers, nameable: await survivorSeenBy(auth) });
            const mergedNow = target.mergeArchived === true ? await mergedAway() : null;
            if (mergedNow) return mergedNow;
            const stray = addressesRefused(data, ADDRESSES, target);
            if (stray) return { statusCode: 400, headers, body: JSON.stringify(stray) };
            // Reassigning a contact re-keys its ownership by the one owner rule (state §0.365); a PUT that never
            // mentioned the rep leaves it alone (18b13).
            const owner = await ownerDecided({ entity: 'contact', sent: data, stored: target, orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole) });
            const refusal = ownerAnswer(owner, headers);
            if (refusal) return refusal;
            const clean = sanitize({ ...target, ...data });
            if (owner.write) Object.assign(clean, owner.write);
            // Each link it names anew is one of this org's; one the contact already holds is not asked
            // again (state §0.199).
            const linked = await checkLinks(CONTACT_LINKS, data, target, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            Object.assign(clean, linked.set);
            // Only the keys the body names (a link decided is one of them) and the owner decided are written (state §0.395; guide §18b125): the rest of the row as
            // read put a contact back on the account another member had just merged away, or under their old name.
            const written = new Set([...Object.keys(data), ...Object.keys(owner.write || {})]);
            const updateData = Object.fromEntries(Object.entries(clean).filter(([k]) => k !== 'id' && written.has(k)));
            const misfit = fitRefusal(contacts, updateData, headers);
            if (misfit) return misfit;
            const mine = await ownerWriteFilter({ table: contacts, entity: 'contact', orgId, userId, userRole });   // only while still the caller's or nobody's (state §0.275)
            // An update, never an upsert (state §0.389): a contact deleted since the read is a 404, not written again.
            const [upserted] = await db.update(contacts).set({ ...updateData, updatedAt: new Date() })
                .where(and(eq(contacts.id, data.id), eq(contacts.orgId, orgId), mine, notMerged(contacts)))
                .returning();
            if (!upserted) return (await mergedAway()) || await missedWrite({ table: contacts, id: data.id, orgId, headers, gone: { statusCode: 404, headers, body: JSON.stringify({ error: 'Contact not found' }) } });
            // Their new name or title on every deal they are on (state §0.391), as an account's rename: the screen reads its deals again.
            const renamed = await renameOnDeals(orgId, [{ before: target, after: upserted }]);
            await writeAudits(orgId, userId, [updateAudit('contact', target, upserted, { keys: Object.keys(updateData), role: userRole, userId })]);   // what it changed (state §0.416)
            return { statusCode: 200, headers, body: JSON.stringify({ contact: upserted, renamed }) };
        }
        if (event.httpMethod === 'DELETE') {
            if (event.queryStringParameters?.clear === 'true') {
                // Org-wide wipe — Admin only, for a direct request. No screen sends it since §0.274: every contacts Delete
                // goes by id, an Admin's too (it wiped contacts another tab added since, past the Undo).
                const forbidden = requireRole(auth, ['Admin'], headers);
                if (forbidden) return forbidden;
                // A contact on an open deal is kept (state §0.178): the wipe is refused while any is.
                const everyone = await db.select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName })
                    .from(contacts).where(eq(contacts.orgId, orgId));
                if (await openDealNamingAnyContact(orgId, everyone)) {
                    return openDealRefusal(headers, 'Contacts on open deals cannot be cleared. Take them off their deals, or close the deals, first.');
                }
                const deleted = await db.delete(contacts).where(eq(contacts.orgId, orgId)).returning({ id: contacts.id });
                await writeAudit(orgId, {
                    action: 'contact.cleared', entityType: 'contact', entityId: 'ALL',
                    entityName: 'All contacts', detail: `Cleared ${deleted.length} contacts via clear=true`, userId,
                });
                return { statusCode: 200, headers, body: JSON.stringify({ success: true, cleared: true, count: deleted.length }) };
            }
            const id = event.queryStringParameters?.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id or clear=true is required' }) };
            // Object-level authorization: reps may only delete their own or
            // unassigned contacts. Same createdBy fault as the PUT above -- this
            // branch 500'd for every rep, for as long as it has existed.
            const forbiddenDel = await assertOwnership({
                table: contacts, entity: 'contact', id, orgId, userId, userRole, headers,
            });
            if (forbiddenDel) return forbiddenDel;
            // A contact merged away is kept (state §0.282; OPEN_ITEMS §4.8, §0.273's found (2); Jeff, 21 Nov: "Refuse it"): a tab
            // loaded before the merge still lists it, and deleting it ended the merge's Undo for good. Refused 409 'merged' in
            // words naming the contact it lives on in; asked again in the delete's own SQL (notMerged) and on a miss.
            // A rep is told the contact it lives on in only where they may read it — theirs or nobody's (the review).
            const nameable = await survivorSeenBy(auth);
            const mergedAway = await mergedDeleteRefusal({ kind: 'contact', id, orgId, headers, nameable });
            if (mergedAway) return mergedAway;
            // A contact on an open deal is kept (state §0.178; Jeff: "Block it") — the deal
            // would name a contact that is gone. Asked here as well as on the screen: a rep's
            // screen holds only the deals the rep may see, so the refusal names no deal.
            const [target] = await db.select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, stamp: stampAsRead(contacts) })
                .from(contacts).where(and(eq(contacts.id, id), eq(contacts.orgId, orgId)));
            if (target && await openDealNamingContact(orgId, target)) {
                return openDealRefusal(headers, ON_OPEN_DEAL);
            }
            // .returning() rather than a bare delete: a hard delete destroys the
            // audit trail's subject, so the row has to be captured in the same
            // statement that removes it. An id alone cannot be resolved back to a
            // name once the record is gone.
            const mine = await ownerWriteFilter({ table: contacts, entity: 'contact', orgId, userId, userRole });   // only while still the caller's or nobody's (state §0.275)
            // One batch (state §0.395): the contact held as read — a merge into them that landed since the check handed them that one's
            // deals — still the caller's to delete and not merged away; then no open deal naming them by id since; then the delete.
            const held = [...ownerClaim(contacts, id, orgId, and(mine, notMerged(contacts), stampStill(contacts, target?.stamp))), noOpenDealNaming(orgId, id)];
            const erase = db.delete(contacts).where(and(eq(contacts.id, id), eq(contacts.orgId, orgId), mine, notMerged(contacts)))
                // the row as stored, its created date as text too — the Undo puts that back (state §0.317)
                .returning({ ...getTableColumns(contacts), createdAtText: createdAtTextOf(contacts) });
            let deletedRow = null;
            try {
                [deletedRow] = (await db.batch([...held, erase])).at(-1);
            } catch (e) {
                if (!batchLost(e)) throw e;
                const [now] = await db.select().from(contacts).where(and(eq(contacts.id, id), eq(contacts.orgId, orgId), mine, notMerged(contacts)));
                if (now) {   // still the caller's to delete: the deal a merge handed them, else in words; not, the answers below
                    if (await openDealNamingContact(orgId, now)) return openDealRefusal(headers, ON_OPEN_DEAL);
                    return { statusCode: 409, headers, body: JSON.stringify({ error: 'This contact changed while this delete was made — nothing was deleted. Try again.', code: 'stale' }) };
                }
            }
            // An unknown id used to return success:true. It deleted nothing. Nor, since §0.275, a row reassigned since the
            // check: still here, the ownership refusal (missedWrite); gone, the 404.
            if (!deletedRow) return (await mergedDeleteRefusal({ kind: 'contact', id, orgId, headers, nameable })) || await missedWrite({ table: contacts, id, orgId, headers, gone: { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found', code: 'gone' }) } });   // merged since the check (state §0.282): refused as merged   // none of this id in this org: a Delete pressed after one that landed reads it as done (state §0.273)
            await writeAudit(orgId, deletionAudit('contact', deletedRow, { userId, byRole: roleLabelOf(userRole) }));
            return { statusCode: 200, headers, body: JSON.stringify({ success: true, createdAtText: deletedRow.createdAtText, mergeArchived: deletedRow.mergeArchived, mergedIntoId: deletedRow.mergedIntoId }) };   // the Undo re-sends them (state §0.317, §0.389)
        }
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    } catch (err) {
        const amb = ambiguousOwnerResponse(err, headers);
        if (amb) return amb;
        console.error('Contacts error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'contacts') };
    }
};
