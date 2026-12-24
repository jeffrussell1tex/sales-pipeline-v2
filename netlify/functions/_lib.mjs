// _lib.mjs — shared helpers for Netlify functions.
import { randomUUID } from 'crypto';
import { db } from '../../db/index.js';
import { auditLog, users } from '../../db/schema.js';
import { eq, and, inArray, sql } from 'drizzle-orm';
import { bulkInsert as coreBulkInsert, bulkUpsert as coreBulkUpsert, ownerMayWrite } from './_bulk.mjs';
import { ownerColumnOf, ownerKeyFor, ownerNameKeyFor, mayMutate, OWNERSHIP_FORBIDDEN, keepsOwner } from './_ownership.mjs';
// The owner a save names, one rule (state §0.365): the pure decision, and the one compare of the name the row holds.
import { sendsHeldName } from './_ownership.mjs';
import { decideOwner, ownerReads, rowsRefusal, ambiguousWords, importBlankOf } from '../../src/utils/ownerDecide.js';
// Audit streaming (state §0.87): every row written here is delivered to the
// org's destinations after the insert. _auditStream.mjs must not import this file.
import { streamAudit } from './_auditStream.mjs';
// One name per member of an org (state §0.196) — the pure rule the screens share.
import { firstFreeName, numbered } from '../../src/utils/memberName.js';
import { faultOf, reportFault } from './_faults.mjs';

// Browser origins allowed to call the API. Kept in sync with the Clerk
// authorizedParties list in auth.mjs. Exported for the CORS follow-up; any
// origin not on this list already fails Clerk auth.
export const ALLOWED_ORIGINS = [
    'https://salespipelinetracker.com',
    'https://sales-pipeline-v2.netlify.app',
    'https://accelerep.netlify.app',
    'http://localhost:5173',
    'http://localhost:8888',
];
const PRIMARY_ORIGIN = 'https://salespipelinetracker.com';

// Echo the caller's origin only if allow-listed; otherwise the primary domain.
export function allowOrigin(event) {
    const origin = event?.headers?.origin || event?.headers?.Origin || '';
    return ALLOWED_ORIGINS.includes(origin) ? origin : PRIMARY_ORIGIN;
}

// A create's id already held in THIS org (state §0.261, docs/design/unknown-save Part 6): the record is stored — an
// earlier press of the same create landed, its answer lost — so the create's 409 says `code: 'idInUse'` beside its
// words and the screen reads it as landed (src/utils/refusalWords.js landedBefore). Asked only after the insert wrote
// nothing; another org's id gets the words alone, nothing of that row. Reads; never writes.
export async function ownIdTaken(table, id, orgId) {
    if (typeof id !== 'string' || !id || !orgId) return false;
    const [row] = await db.select({ id: table.id }).from(table).where(and(eq(table.id, id), eq(table.orgId, orgId))).limit(1);
    return !!row;
}

// Standardized 500 body: logs what failed (faultOf — never a record's values, state §0.449) with a correlation id
// and returns ONLY a generic message + that id to the client, so DB driver text
// and stack traces never leak. Returns the JSON string for use as a 500 body.
export async function serverErrorBody(err, label = 'function') {
    const requestId = randomUUID();
    console.error(`[${label}] error ${requestId}:`, faultOf(err));
    await reportFault(label, err, { request: requestId });   // the error tracker (state §0.450): off without its key
    return JSON.stringify({ error: 'Internal server error', requestId });
}

// A member's profile as a whole-profile write stores it, with the quota plans the row holds
// when the write lands (state §0.203). Since §0.406 every change to a member writes its own keys
// (profileWith below); the one whole-profile write left is a create's conflict arm (users.mjs
// upsertUser), kept as a guard: a quota save (PUT /users?quotas=true, their one writer)
// landing between a read and such a write was put back to the plans read, silently. The
// row's own key at write time, or none when it holds none; anything else — a profile that
// is no object, or none sent — is written as given. And the forecast calls likewise (state
// §0.315): PUT /users?forecast=true is their one writer, one figure at a time — a write that
// read the row before a call put the calls back as read.
export function keepQuotaPlans(profile) {
    if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return profile;
    const json = JSON.stringify(profile);
    const sent = sql`(case when ${users.profile} -> 'forecastCalls' is not null
        then jsonb_set(${json}::jsonb, '{forecastCalls}', ${users.profile} -> 'forecastCalls')
        else ${json}::jsonb - 'forecastCalls' end)`;
    return sql`(case when ${users.profile} -> 'quotaPlans' is not null
        then jsonb_set(${sent}::jsonb, '{quotaPlans}', ${users.profile} -> 'quotaPlans')
        else ${sent}::jsonb - 'quotaPlans' end)`;
}

// The profile keys a save changes, over the profile as it stands when the write lands (state §0.406 — Jeff, 15 Dec, Q10 A):
// every key it does not name is the row's own, whatever was saved since this request read it. A profile held as JSON text (a
// restore's, before §0.340) is taken as every reader reads it: its object.
export const profileWith = (keys) => sql`(case when jsonb_typeof(${users.profile}) = 'object' then ${users.profile}
    when jsonb_typeof(${users.profile}) = 'string' and (${users.profile} #>> '{}') is json object then (${users.profile} #>> '{}')::jsonb
    else '{}'::jsonb end || ${JSON.stringify(keys)}::jsonb)`;

// The name an audit row carries: as handed in (null is an answer), else the member's here, by their Clerk id (state §0.416:
// eighteen calls left the log to draw the id). None on a failed read — the row is written all the same.
const auditName = async (orgId, { userId = null, userName }) => (userName !== undefined ? userName : userId ? await getCallerName(userId, orgId) : null);

// Best-effort audit-log writer shared by entity endpoints. Never throws —
// an audit failure must not fail (or roll back the visibility of) the
// operation being audited; it is logged server-side instead.
// started: when the stream's time began, for a caller with less of it left than STREAM_MS (a restore, state §0.436).
export async function writeAudit(orgId, { action, entityType, entityId, entityName = null, detail = null, userId = null, userName, started }) {
    try {
        const named = await auditName(orgId, { userId, userName });
        const [row] = await db.insert(auditLog).values({
            id: 'audit_' + randomUUID(),
            orgId,
            action,
            entityType,
            entityId: String(entityId || ''),
            entityName,
            detail,
            userId,
            userName: named,
            timestamp: new Date(),
        }).returning();
        await streamAudit(orgId, row, { started });
    } catch (e) {
        console.warn('writeAudit error:', faultOf(e));
    }
}

// The rows of one save, together (state §0.416): one insert and one delivery, within one STREAM_MS — a save that wrote its rows
// one after another could outlast the function. An entry that is null is none. Never throws, as writeAudit.
export async function writeAudits(orgId, userId, list) {
    const due = list.filter(Boolean);
    if (!due.length) return;
    try {
        const userName = await auditName(orgId, { userId });
        const rows = await db.insert(auditLog).values(due.map((f) => auditValues(orgId, { ...f, userId, userName }))).returning();
        await streamAudit(orgId, rows);
    } catch (e) {
        console.warn('writeAudits error:', faultOf(e));
    }
}

// An audit row as the log stores it (state §0.342): one shape for writeAudit's callers that batch their insert.
export function auditValues(orgId, { action, entityType, entityId, entityName = null, detail = null, userId = null, userName = null }) {
    return {
        id: 'audit_' + randomUUID(), orgId, action, entityType, entityId: String(entityId || ''), entityName, detail,
        userId, userName, timestamp: new Date(),
    };
}

// An audit row a write depends on (state §0.342 — an export's record before its file or its mail; a backup job's mark
// before its mail): its insert THROWS, so the write it records does not go on unrecorded — never writeAudit's swallow. Its
// delivery to the org's destinations stays best-effort (streamAudit's own catch). Answers the row as stored.
export async function recordAudit(orgId, fields) {
    const [row] = await db.insert(auditLog).values(auditValues(orgId, fields)).returning();
    await streamAudit(orgId, row);
    return row;
}

// ── Audit as the caller (state §0.143) ───────────────────────────────────────
// writeAudit with the caller NAMED. The log's Actor column reads userName,
// then userId — so a row written with only the Clerk id shows "user_3AS…".
// The name lookup is scoped to the org and cached (resolveCaller); it never
// throws into the write path — an unresolvable caller is logged by id.
export async function auditAs(orgId, clerkUserId, fields) {
    let userName = null;
    try { userName = clerkUserId ? await getCallerName(clerkUserId, orgId) : null; } catch { userName = null; }
    return writeAudit(orgId, { ...fields, userId: clerkUserId || null, userName });
}

// The same, as a record a write depends on (state §0.342 — an ad-hoc export's record before its file): the insert throws;
// the caller's name is a label, none on a failure (§0.292).
export async function recordAuditAs(orgId, clerkUserId, fields) {
    let userName = null;
    try { userName = clerkUserId ? await getCallerName(clerkUserId, orgId) : null; } catch { userName = null; }
    return recordAudit(orgId, { ...fields, userId: clerkUserId || null, userName });
}

// ── Caller identity ──────────────────────────────────────────────────────────
//
// Resolves a Clerk userId to the caller's ROSTER ROW for this org: their
// permanent app id and their current display name.
//
// TWO THINGS CHANGED HERE AND BOTH MATTER.
//
// 1. The lookup is now `clerkUserId`, not `id`. `users.id` is app-owned and no
//    longer holds the Clerk identity, so matching on it would silently find
//    nothing -- and a null caller name fails CLOSED in mayMutate(), which
//    presents as "every rep is refused on every owned record" rather than as an
//    error. Fail-closed is right, but only if the lookup is right.
//
// 2. It is scoped to orgId. It never was. That was survivable only because a
//    Clerk id could appear in exactly one row -- users.email was globally
//    unique, so one person could belong to one org, full stop. Now that a
//    person can hold a roster row in several orgs, an unscoped lookup returns
//    an ARBITRARY one of them, and would authorize a write in org A using the
//    name from org B. Removing the global email constraint is what makes this
//    scoping mandatory rather than merely correct.
//
// Cached briefly per warm container since it runs on every rep-role mutation.
// A MISS -- no roster row in this org -- is nulls: the caller owns nothing. A read
// that FAILED is no miss (state §0.292): it throws, to the handler's own 500, with
// nothing written. It answered nulls too, so a create made in that moment was stored
// with no owner -- any writer's to change -- a rep's list came back short, and their
// own record read "not yours". Neither a miss nor a failure is ever taken for the
// other; a failure is not cached. getCallerName alone answers none on a failure.
//
// `{ fresh: true }` reads the row past the cache (state §0.365): every name a write STORES — a record's owner name
// stamped for its maker, a maker's or approver's name — and every decision a name keys (a rep's SPIFF claims and
// recommendation log). A member renamed in another function's warm container was stamped by their old name for up to
// 30 s (OPEN_ITEMS 4.6 create-stamps-old-name); the id half and the labels keep the cache.
const callerCache = new Map();
const CALLER_NAME_TTL_MS = 30_000;

export async function resolveCaller(clerkUserId, orgId, { fresh = false } = {}) {
    const empty = { id: null, name: null };
    if (!clerkUserId || !orgId) return empty;
    const key = `${orgId}::${clerkUserId}`;
    const cached = fresh ? undefined : callerCache.get(key);
    if (cached && Date.now() - cached.ts < CALLER_NAME_TTL_MS) return cached.caller;
    const [row] = await db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(and(eq(users.clerkUserId, clerkUserId), eq(users.orgId, orgId)));
    const caller = { id: row?.id || null, name: row?.name || null };
    // A miss is not cached (state §0.295, as verifyAuth's is not): it is the moment before users?me=true links an invited
    // row or makes one, and each warm function held its own — the lists read again after the link were still nobody's.
    if (!row) return caller;
    callerCache.set(key, { caller, ts: Date.now() });
    if (callerCache.size > 500) callerCache.delete(callerCache.keys().next().value);
    return caller;
}

// Display-name half. FOR RENDERING, AUDIT AND EXPORT — nothing decides on it.
//
// Ownership compares ids (see getCallerId below and mayMutate in
// _ownership.mjs). One table names its rep and holds no owner id — a rep's
// recommendation log (recommendation-log.mjs, state §0.191) — so a rep's own row there
// is the one whose name is theirs: it decides on a name, and reads it from
// resolveCaller, which throws on a failed read. A SPIFF claim is its member's by id
// since §0.367 (spiff_claims.rep_id; one filed before it by the name it holds, the
// caller read from resolveCaller too): spiff-claims.mjs reads this label only for a
// claim's approver, a name stored beside the move. This is a label: many of its reads come after the write
// they name, so a failed read is none here, warned, and never undoes or refuses what
// it labels (Jeff, 16 Nov: "A" — a maker is shown, never checked; state §0.292).
//
// orgId is REQUIRED and throws when absent rather than defaulting to an
// unscoped query. Guide 18b19: where a lookup feeds a decision, absence must be
// an error and never a value -- a missing orgId that quietly widened the search
// is exactly the failure this rule exists to prevent.
// `opts` is resolveCaller's: `{ fresh: true }` where the name is stored (state §0.365).
export async function getCallerName(clerkUserId, orgId, opts) {
    if (!orgId) {
        throw new Error(
            '_lib.getCallerName: orgId is required. Pass the orgId from verifyAuth() -- ' +
            'an unscoped caller lookup can resolve a name from a different tenant.'
        );
    }
    try {
        return (await resolveCaller(clerkUserId, orgId, opts)).name;
    } catch (e) {
        console.warn('getCallerName: the caller could not be read:', faultOf(e));
        return null;
    }
}

// The id half — THIS is what authorization compares.
//
// Returns the caller's `users.id` (`usr_<uuid>`), or null when they have no
// roster row in this org; a read that failed throws (resolveCaller, state §0.292).
// Null fails CLOSED in mayMutate(): a caller who owns
// nothing is refused every owned record. That is the safe direction, but only
// because the lookup itself is right -- resolveCaller matches on clerkUserId and
// scopes to orgId, and getting either wrong presents as "every rep is refused
// everything" rather than as an error.
export async function getCallerId(clerkUserId, orgId) {
    if (!orgId) {
        throw new Error(
            '_lib.getCallerId: orgId is required. Pass the orgId from verifyAuth() -- ' +
            'an unscoped caller lookup can resolve an id from a different tenant.'
        );
    }
    const { id } = await resolveCaller(clerkUserId, orgId);
    return id;
}

// ── Display name -> users.id ─────────────────────────────────────────────────
//
// The one place a NAME becomes an ID. Needed because names arrive from outside:
// a CSV column, a roster picker that still sends a label, a legacy payload.
//
// AMBIGUITY IS REFUSED, NOT GUESSED. If two roster rows in one org share a
// display name, this throws a 409 that names no member (a rep reads it — state
// §0.193). No writer makes such a pair since state §0.196: every write of
// users.name decides through src/utils/memberName.js. A pair made before then,
// or by two writes racing, still meets this refusal, and the alternatives are
// both worse:
//
//   - picking the first match assigns the record to an arbitrary one of two
//     people, permanently, in a column nobody will ever re-check;
//   - stamping null creates an UNASSIGNED record, and unassigned records are
//     mutable by anyone -- a quiet authorization hole dressed as a successful
//     write.
//
// A name that matches nobody returns null, which is different: that is a genuine
// "no such owner", and the caller decides whether to leave the record unassigned
// or reject the row.
//
// Matching is trimmed and case-insensitive because CSV data is neither. The
// roster is small (tens of rows) and read once per request — a batch hands the
// one read to every row (rekeyBulkOwners, ownersDecided).
//
// Read fresh, never cached (state §0.365; OPEN_ITEMS 4.2 s0295a-roster-cache): the owner rule decides a write on a
// member's status, and a 30 s cache per warm container let a member deactivated, renamed or removed in another
// container be given records by their old row. One select per request is cheap; a read that fails throws (§0.292).
async function orgRoster(orgId) {
    return db.select({ id: users.id, name: users.name, email: users.email, active: users.active, clerkUserId: users.clerkUserId, profile: users.profile })
        .from(users).where(eq(users.orgId, orgId));
}

/**
 * The roster row (id, name, email, …) with this app id in THIS org, else null
 * (state §0.126). An id from another org is a miss, never a lookup across orgs.
 * Read fresh (orgRoster, §0.365): the account and contact restores before §0.365, and
 * importerOwners until §0.369. The automation engine read a rule's picked assignee here
 * until §0.308; it reads it fresh by id now (dispatch-automations.mjs ownerRowOf).
 */
export async function rosterUserById(id, orgId) {
    if (!orgId) throw new Error('_lib.rosterUserById: orgId is required.');
    const wanted = String(id ?? '').trim();
    if (!wanted) return null;
    return (await orgRoster(orgId)).find((u) => u.id === wanted) || null;
}

/**
 * Every member's id, name, email and Clerk id in THIS org — invited and
 * deactivated rows too, as the resolver counts them — read fresh, never through
 * the 30 s roster cache: the one-name rule (src/utils/memberName.js, state
 * §0.196) decides a write on it.
 */
export async function memberNamesOf(orgId) {
    if (!orgId) throw new Error('_lib.memberNamesOf: orgId is required.');
    return db.select({ id: users.id, name: users.name, email: users.email, clerkUserId: users.clerkUserId }).from(users).where(eq(users.orgId, orgId));
}

/**
 * The members of THIS org at an address, in any case (state §0.406): one no sign-in holds yet first, then the exact
 * spelling. The unique index reads capitals apart, so a row stored before §0.406 as "Pat@x.com" was missed by every
 * lookup of the lower-case address Clerk hands over.
 */
export async function membersAt(orgId, email) {
    if (!orgId) throw new Error('_lib.membersAt: orgId is required.');
    const at = String(email ?? '').trim().toLowerCase();
    if (!at) return [];
    const rows = await db.select().from(users).where(and(eq(users.orgId, orgId), sql`lower(${users.email}) = ${at}`));
    return rows.sort((a, b) => !!a.clerkUserId - !!b.clerkUserId || (b.email === at) - (a.email === at));
}

/**
 * Clears the cached view of the `users` table for one org. Call after ANY write
 * to `users` in the same request.
 *
 * One cache is left over that table (the roster is read fresh since §0.365):
 *
 *   callerCache  orgId::clerkUserId this caller's own id and name (resolveCaller)
 *
 * It cached a MISS as `{id: null}` until §0.295 (not since: resolveCaller), and a null
 * caller id fails CLOSED in mayMutate() — so a user whose roster row was created or
 * linked moments ago owned nothing at all until the entry expired; what is left to
 * clear is a name from before a rename, and the id of a row removed or replaced since.
 * Every caller of the org is dropped together, which is why this takes an orgId and
 * not a user id.
 */
export function invalidateRoster(orgId) {
    if (!orgId) { callerCache.clear(); return; }
    const prefix = `${orgId}::`;
    for (const key of callerCache.keys()) {
        if (key.startsWith(prefix)) callerCache.delete(key);
    }
}

/**
 * An invitation not yet accepted (state §0.165): a roster row with no Clerk
 * identity whose status is Invited — the invite path stores one so, and the
 * person's first sign-in links it. Its Clerk invitation is what lets them in,
 * so removing one is REVOKING it (users.mjs); deleting the row alone left the
 * invitation live. Nor is one drift to the sync: its person has not joined.
 */
export function isOpenInvitationRow(row) {
    return !!row && !row.clerkUserId && /^invited$/i.test(row.profile?.status || '');
}

// The members a typed name names (trimmed, any case) — the one place a name is matched to members (state §0.365:
// resolveOwnerId and the owner rule's server reader, ownerDecided, both ask it).
export function membersNamed(roster, name) {
    const wanted = String(name ?? '').trim().toLowerCase();
    if (!wanted) return [];
    return (roster || []).filter((u) => String(u.name ?? '').trim().toLowerCase() === wanted);
}

// `roster`: one already read in this request (a batch reads it once); else read here.
export async function resolveOwnerId(name, orgId, roster = null) {
    if (!orgId) throw new Error('_lib.resolveOwnerId: orgId is required.');
    if (!String(name ?? '').trim()) return null;

    const matches = membersNamed(roster || await orgRoster(orgId), name);

    if (matches.length === 0) return null;
    if (matches.length > 1) {
        // The words say what to do, and carry no member's email: a rep reads this, and
        // the directory keeps addresses from reps (state §0.193). One copy: src/utils/ownerDecide.js.
        const err = new Error(ambiguousWords(matches.length, name));
        err.statusCode = 409;
        err.ambiguous = true;
        err.candidates = matches.map((m) => ({ id: m.id }));
        throw err;
    }
    return matches[0].id;
}

/**
 * The owner id to stamp on a record being created or re-assigned.
 *
 * `suppliedName` is whatever the payload called the owner -- null/absent when the
 * client said nothing. The rule:
 *
 *   a name was supplied  -> resolve it (throws on ambiguity, null on no match)
 *   nothing was supplied -> the CALLER owns what they create
 *
 * The second half is the point of Phase 2 step 3: the server already knows who
 * is calling, from the JWT. The client no longer has to have resolved its own
 * identity before a record can be created -- which is the class of bug that
 * produced importRows.js:103, where a blank Sales Rep was filled in with
 * whatever string the browser happened to be calling the current user, up to and
 * including their email address.
 */
export async function ownerIdForWrite({ suppliedName, clerkUserId, orgId }) {
    const supplied = String(suppliedName ?? '').trim();
    if (supplied) return await resolveOwnerId(supplied, orgId);
    return await getCallerId(clerkUserId, orgId);
}

// ── Stamping ownership on writes ─────────────────────────────────────────────
//
// The endpoints call these rather than assembling an ownerId themselves, for the
// reason 18b19 gives about the ownership COLUMN: a rule copied into six handlers
// is six chances to get it subtly different, and the differences are invisible
// because each one reads fine on its own.

/**
 * A single CREATE through the UI.
 *
 * A named owner is resolved; nothing named means THE CALLER OWNS WHAT THEY
 * CREATE. The server has known who is calling since the JWT was verified, so the
 * client never has to have resolved its own identity first — which is the class
 * of bug that produced `importRows.js:103`, where a blank Sales Rep was filled in
 * with whatever string the browser was calling the current user, up to and
 * including their email address.
 */
export async function stampOwnerId(row, entity, { clerkUserId, orgId }) {
    const nameKey = ownerNameKeyFor(entity);
    const supplied = String(row?.[nameKey] ?? '').trim();
    if (supplied) return { ...row, ownerId: await resolveOwnerId(supplied, orgId) };
    // Nothing named: the caller owns what they create — AND IS NAMED ON IT.
    // Item 28 (state §0.104): a contact created without naming a rep was owned
    // by its creator underneath (ownerId) and displayed as nobody's (the
    // display-name column null) — "Assigned Rep" blank in the rail, and hidden
    // from a Manager whose scoping keys on that name (isRepVisible). The owner
    // id and the display name are stamped together from ONE roster row, so the
    // two columns cannot disagree at creation. A caller with no roster row stamps
    // null for both — unassigned, as before; one whose row could not be read stores
    // nothing: resolveCaller throws (state §0.292).
    const caller = await resolveCaller(clerkUserId, orgId, { fresh: true });   // the name stored: read past the cache (§0.365)
    return { ...row, ownerId: caller.id, [nameKey]: caller.name || null };
}

// A BULK create — a CSV import — decides every row's owner by the single saves' rule since §0.369 (ownersDecided, below,
// with importBlankOf; PLAN step 31; Jeff, 18 Dec: "All four imports", "Refuse whole file"). stampOwnerIds — a name
// matching no member, or two, saved the row with no owner and said the name — and importerOwners — the importer's id
// asked apart — are gone: a file naming an owner who cannot own records is refused whole, nothing written.

/**
 * An UPDATE. Answers "should ownerId be written, and to what?"
 *
 * Returns `{ change: false }` when the payload never mentioned the owner, so a
 * partial PUT cannot blank an ownership it said nothing about (18b13).
 *
 * The result is an OBJECT rather than a bare value on purpose. The natural
 * shape here returns `undefined` for "leave it alone" and `null` for "clear it",
 * and this codebase has been bitten four times by one value carrying two
 * meanings — `users.id`, `callerName`, `users.email`, `ownerColumn`. An explicit
 * flag cannot be misread by the first caller that writes `if (x)`.
 *
 * Reads the RAW payload, never the sanitized row: `sanitize()` is a full-row
 * builder, so every owner key exists in its output whether or not the caller
 * sent one, and `nameKey in clean` is therefore always true.
 */
export async function ownerIdForUpdate({ payload, entity, orgId, stored }) {
    const nameKey = ownerNameKeyFor(entity);
    if (!payload || !(nameKey in payload)) return { change: false };
    // The name the row already holds, on a row with an owner id: its owner is kept,
    // never resolved again (state §0.193) — a save that reassigns nothing is never
    // refused for a name two members share, and never moves the record after a rename.
    if (keepsOwner(stored, payload, entity)) return { change: false };
    const supplied = String(payload[nameKey] ?? '').trim();
    if (!supplied) return { change: true, ownerId: null };      // explicitly cleared
    return { change: true, ownerId: await resolveOwnerId(supplied, orgId) };
}

/**
 * A bulk overwrite's owner ids (state §0.193). bulkUpsert writes the columns it is
 * given and resolves no name, and no sanitize() carries ownerId: a CSV overwrite that
 * changed a deal's Sales Rep wrote the name and left the old owner id. Until §0.193
 * the next whole-row save resolved the name and healed it; now an unchanged name
 * KEEPS its owner (keepsOwner), so the name and the id must move together here.
 *
 * When the batch names the owner (partialRows gives every row the batch's keys),
 * every row carries an owner id: the stored one where the name is the stored text,
 * else the name resolved — a cleared name unassigns, a name no member holds
 * unassigns and is reported, an ambiguous name keeps the stored owner and is
 * reported. Read in this org only; a row not found keeps no id (bulkUpsert skips it).
 */
export async function rekeyBulkOwners(rows, entity, { table, orgId }) {
    if (!orgId) throw new Error('_lib.rekeyBulkOwners: orgId is required.');
    const nameKey = ownerNameKeyFor(entity);
    const idKey = ownerKeyFor(entity);
    if (!Array.isArray(rows) || !rows.some((r) => r && nameKey in r)) return { rows, ambiguousOwners: [], unmatchedOwners: [] };
    const stored = await db.select({ id: table.id, name: table[nameKey], ownerId: table[idKey] }).from(table)
        .where(and(eq(table.orgId, orgId), inArray(table.id, rows.map((r) => r.id))));
    const priors = new Map(stored.map((s) => [s.id, { [nameKey]: s.name, [idKey]: s.ownerId }]));
    const roster = await orgRoster(orgId);   // read once for the batch (§0.365)
    const ambiguous = new Set();
    const unmatched = new Set();
    const out = [];
    for (const row of rows) {
        const prior = priors.get(row.id) || null;
        const kept = prior ? (prior[idKey] ?? null) : null;
        let ownerId = kept;
        let held = false;   // an ambiguous name: the row keeps its stored name AND id, never one without the other
        if (nameKey in row && !keepsOwner(prior, row, entity)) {
            const supplied = String(row[nameKey] ?? '').trim();
            if (!supplied) ownerId = null;
            else {
                try {
                    ownerId = await resolveOwnerId(supplied, orgId, roster);
                    if (ownerId === null) unmatched.add(supplied);
                } catch (err) {
                    if (!err?.ambiguous) throw err;
                    ambiguous.add(supplied);
                    ownerId = kept;
                    held = true;
                }
            }
        }
        out.push(held && prior
            ? { ...row, [nameKey]: prior[nameKey], [idKey]: kept }
            : { ...row, [idKey]: ownerId });
    }
    return { rows: out, ambiguousOwners: [...ambiguous], unmatchedOwners: [...unmatched] };
}

// ── The owner a save names (state §0.365; guide §18b179 rule 16) ─────────────────────
//
// The server half of src/utils/ownerDecide.js: this org's roster read fresh, the caller read fresh, and the two
// compares of text the rule takes as answers — the name the row holds (sendsHeldName) and the members a typed name
// names (membersNamed). Every single create and save of a deal, task, lead, contact and account, and every row of the
// deals bulk save, asks here; the rule answers what to write or a refusal in words, nothing written.

// A roster row as the rule reads it. `active` is a boolean on every row (users.active is not null): a select that left it
// out would read every member active, so its absence throws (the 18b20 shape bulkUpsert refuses; CRITIQUE F4).
export function asMember(row) {
    if (typeof row?.active !== 'boolean') {
        throw new Error(`_lib.asMember: the roster row '${row?.id}' came back without its active flag — refusing to read a member's status as active.`);
    }
    return { id: row.id, name: row.name ?? null, active: row.active, invited: isOpenInvitationRow(row) };
}

const ownerAsk = ({ entity, sent, stored, canSeeAll, gate, restore, blank }) => ({
    entity, sent: sent && typeof sent === 'object' ? sent : {}, stored: stored || null,
    canSeeAll: !!canSeeAll, gate: gate || null, restore: !!restore, blank: blank === 'none' ? 'none' : 'caller',
    held: !!stored && sendsHeldName(stored, sent, entity),
});
const typedName = (sent, entity) => {
    const nameKey = ownerNameKeyFor(entity);
    return sent && Object.prototype.hasOwnProperty.call(sent, nameKey) ? String(sent[nameKey] ?? '').trim() : '';
};

/**
 * One save's owner: { write } or { refused } (src/utils/ownerDecide.js decideOwner). `sent` is the RAW body, `stored` the
 * row as read in this org (an update) or null (a create); `restore` a delete's Undo (the owner as stored, by id).
 */
export async function ownerDecided({ entity, sent, stored = null, orgId, clerkUserId, canSeeAll = false, gate = null, restore = false }) {
    if (!orgId) throw new Error('_lib.ownerDecided: orgId is required.');
    const ask = ownerAsk({ entity, sent, stored, canSeeAll, gate, restore });
    const need = ownerReads(ask);
    const roster = need.members ? await orgRoster(orgId) : [];
    const typed = typedName(ask.sent, entity);
    return decideOwner({
        ...ask,
        members: roster.map(asMember),
        matches: typed ? membersNamed(roster, typed).map(asMember) : [],
        caller: need.caller ? await resolveCaller(clerkUserId, orgId, { fresh: true }) : null,
    });
}

/**
 * A bulk save's owners (the deals bulk PUT; since §0.369 the four bulk POST imports, `create: true`): each row `mayAsk`
 * passes decided against its stored row (`priors`; a create none), the roster and the caller read once. A create's row
 * naming no owner is decided by importBlankOf (the importer's, or none). Answers { decided: Map(id → decision), refused }
 * — `refused` the batch's refusal (rowsRefusal: the first kind by OWNER_REFUSAL_ORDER, every row of it named by its
 * record, `ids` beside the words), else null. A row the caller may not save is not asked: bulkUpsert answers it, and no
 * refusal tells of a deal she cannot open.
 */
export async function ownersDecided(rows, { entity, orgId, clerkUserId, canSeeAll = false, gate = null, priors, mayAsk, labelOf, create = false }) {
    if (!orgId) throw new Error('_lib.ownersDecided: orgId is required.');
    const asks = (rows || []).filter((r) => r && (!mayAsk || mayAsk(r)))
        .map((r) => ({ row: r, ask: ownerAsk({ entity, sent: r, stored: priors?.get?.(r.id) || null, canSeeAll, gate, blank: create ? importBlankOf(entity, r, !!canSeeAll) : 'caller' }) }));
    const needs = asks.map(({ ask }) => ownerReads(ask));
    const roster = needs.some((n) => n.members) ? await orgRoster(orgId) : [];
    const members = roster.map(asMember);
    const caller = needs.some((n) => n.caller) ? await resolveCaller(clerkUserId, orgId, { fresh: true }) : null;
    const decided = new Map();
    const refusedRows = [];
    for (const { row, ask } of asks) {
        const typed = typedName(ask.sent, entity);
        const d = decideOwner({ ...ask, members, matches: typed ? membersNamed(roster, typed).map(asMember) : [], caller });
        decided.set(row.id, d);
        if (d.refused) refusedRows.push({ id: row.id, refused: d.refused, label: labelOf ? labelOf(row) : row.id });
    }
    return { decided, refused: rowsRefusal(refusedRows, entity) };
}

// A refusal as the answer, nothing written; null when the owner may be written (one decision or a batch's).
export function ownerAnswer(decision, headers) {
    const r = decision?.refused;
    if (!r) return null;
    const { status, ...body } = r;
    return { statusCode: status, headers, body: JSON.stringify(body) };
}

/**
 * Turns an ambiguous-owner error into a 409 the client can act on.
 *
 * Returns null for any other error so the caller falls through to its own 500.
 * Without this the collision surfaces as "Internal server error" plus a
 * correlation id, and the one thing the user needs to know — that two people in
 * their organization share a display name — is only in the server log.
 */
export function ambiguousOwnerResponse(err, headers) {
    if (!err?.ambiguous) return null;
    return {
        statusCode: err.statusCode || 409,
        headers,
        body: JSON.stringify({ error: err.message, ambiguous: true, candidates: err.candidates || [] }),
    };
}

// ── Sequential record numbers ────────────────────────────────────────────────
// CUST-0001 / JOB-2026-0042 / Q-2026-001 are all generated by reading the current
// maximum and adding one. That is two statements with a gap between them, so two
// concurrent requests can read the same maximum and both write the same number.
//
// The unique indexes in schema.ts turn that silent duplicate into a Postgres
// unique_violation (SQLSTATE 23505). This helper is the other half: it retries,
// so the loser of the race simply takes the next number instead of erroring.
//
// Only 23505 is retried. Any other failure is a real error and is rethrown
// immediately rather than being retried into a timeout.
const isUniqueViolation = (err) =>
    err?.code === '23505' ||
    err?.cause?.code === '23505' ||
    /duplicate key value violates unique constraint/i.test(err?.message || '');

// One customer for one CRM account (state §0.318): the index under it, and a unique violation of an index told apart by
// its name — the driver's `constraint`, else its message (settings.mjs's lostFirstInsert reads one the same way).
export const CUSTOMER_ACCOUNT_INDEX = 'dispatch_customers_org_account_uq';
export const violatesIndex = (err, name) => [err, err?.cause].some((e) => e?.code === '23505'
    && (e?.constraint === name || String(e?.message || '').includes(`"${name}"`)));

export async function withNumberRetry(attempt, { tries = 5, label = 'record number' } = {}) {
    let lastErr;
    for (let i = 0; i < tries; i++) {
        try {
            return await attempt(i);
        } catch (err) {
            // A customer's account another customer holds is no number taken: never retried — its write says it (§0.318).
            if (!isUniqueViolation(err) || violatesIndex(err, CUSTOMER_ACCOUNT_INDEX)) throw err;
            lastErr = err;
            // Small jittered backoff so simultaneous callers do not re-collide in
            // lockstep on the retry.
            await new Promise(r => setTimeout(r, 10 + Math.floor(Math.random() * 40)));
        }
    }
    const e = new Error(`Could not assign a unique ${label} after ${tries} attempts. Please try again.`);
    e.cause = lastErr;
    throw e;
}

// ── Bulk upsert ───────────────────────────────────────────────────────────────
// Shared by the array branch of PUT on contacts.mjs and accounts.mjs, used by
// the CSV importer's "overwrite" path.
//
// WHY THIS EXISTS
// The importer previously issued ONE PUT PER RECORD — `saveAll` in ModalLayer,
// CONCURRENCY 3, BATCH_SIZE 50, 100ms between batches. Re-importing a 1,504-row
// contacts file meant ~500 sequential round-trips: 75 seconds to 2.5 minutes of
// a frozen tab. Meanwhile the POST path did the opposite and crammed every row
// into ONE statement, which breaks above the Postgres 65,535 bind-parameter
// ceiling (accounts: 35 columns -> 1,872 rows). Neither extreme is right.
//
// (bulkUpsert itself now lives in _bulk.mjs; this note stays with the callers.)
//
// A server-side loop of single-row upserts was rejected: ~30ms per Neon HTTP
// statement x 200 rows overruns Netlify's 10s function timeout. This emits one
// multi-row INSERT ... ON CONFLICT DO UPDATE per chunk, using `excluded.<col>`
// so each row updates with ITS OWN values — a plain `set: {...row}` would apply
// the first row's values to every row in the chunk.
//
// SAFETY
//  - ids are filtered against rows that already exist IN THIS ORG, so the insert
//    half can never create a record: PUT stays strictly an update, matching the
//    single-record path's 404-on-unknown-id contract.
//  - `setWhere` pins org_id, so an id belonging to another tenant is not updated
//    even if it were guessed.
//  - ownership is resolved once for the whole batch rather than per row.
//  - CHUNK x columns must stay under 65,535. 400 x ~37 = ~14,800, which leaves
//    room for the schema to roughly quadruple before this needs revisiting.

// Both bulk helpers live in _bulk.mjs so they are testable without a database —
// see the note at the top of that file. These bind the real client; callers pass
// none and keep importing from _lib.mjs.
export const bulkInsert = (args) => coreBulkInsert({ client: db, ...args });

// bulkUpsert moved here from _lib.mjs after it shipped a 500 that no CI test
// could have caught: its INSERT arm must satisfy every NOT NULL column even when
// the row already exists, and a partial payload cannot. See the NOT NULL backfill
// in _bulk.mjs.
export const bulkUpsert = (args) => coreBulkUpsert({ client: db, ...args });


// Admin and Manager see and mutate everything. Duplicated from auth.mjs rather
// than imported: auth.mjs is replaced wholesale by mock.module in the
// integration tests, and importing it here would drag the stub's completeness
// into every consumer of _lib.
const canSeeAllRole = (role) => role === 'Admin' || role === 'Manager';

// ── assertOwnership ──────────────────────────────────────────────────────────
//
// The query half of _ownership.mjs. It lives here rather than there because it
// needs db, and _ownership.mjs is kept pure so the gates and `npm test` can
// import it without tsx.
//
// Returns a ready-to-return 403 when the caller may not mutate the row, or null
// when they may. Replaces the six hand-copied lines in every mutating branch:
//
//     const forbidden = await assertOwnership({
//         table: contacts, entity: 'contact', id, orgId, userId, userRole, headers,
//     });
//     if (forbidden) return forbidden;
//
// `row` is an optimisation, not a shortcut. Branches that have ALREADY loaded
// the record pass it and no second query is issued; the policy applied is
// identical either way.
//
// A row that does not exist returns null — "not forbidden" — because 404 is the
// caller's answer to give after its own delete or update reports nothing
// touched. Answering 403 here would tell an unauthorized caller which ids exist.
export async function assertOwnership({ table, entity, id, orgId, userId, userRole, headers, row = undefined }) {
    if (canSeeAllRole(userRole)) return null;

    // Resolves the registry against the real table, and throws BY NAME if the
    // registered property is not on it — the guard contacts.createdBy needed.
    // This is now the OWNER ID column; the display name is not consulted.
    const column = ownerColumnOf(table, entity);

    let ownerId;
    if (row !== undefined) {
        if (!row) return null;
        ownerId = row[ownerKeyFor(entity)];
    } else {
        const [target] = await db.select({ ownerId: column }).from(table)
            .where(and(eq(table.id, id), eq(table.orgId, orgId)));
        if (!target) return null;
        ownerId = target.ownerId;
    }

    const callerId = await getCallerId(userId, orgId);
    if (mayMutate({ ownerId, callerId, canSeeAll: false })) return null;

    return { statusCode: 403, headers, body: JSON.stringify({ error: OWNERSHIP_FORBIDDEN }) };
}

// ── The write's own half (state §0.275) ──────────────────────────────────────
//
// assertOwnership answers from a read; the write ran after it with no owner in its filter, so a reassignment landing
// between (an Admin or Manager moving the row to another rep) let a rep delete or save over a row no longer theirs
// (OPEN_ITEMS §4.8, §0.273's found (1); the census of 20 Nov: every write the check gates). Each such write now carries
// this in its own WHERE — or an upsert in its setWhere, or a batch in its claim — so the row is touched only while it
// is still the caller's or nobody's: mayMutate, in SQL (ownerMayWrite, _bulk.mjs). undefined for an Admin or Manager
// (drizzle's and() drops it): ownership does not apply to them. Read after assertOwnership has passed, so a caller
// it refused never reaches it.
export async function ownerWriteFilter({ table, entity, orgId, userId, userRole }) {
    if (canSeeAllRole(userRole)) return undefined;
    return ownerMayWrite(ownerColumnOf(table, entity), await getCallerId(userId, orgId));
}

// A gated write that touched no row (state §0.275): the row as it stands now decides. Still in this org — another's
// since the check: the ownership refusal, as assertOwnership gives it. Gone: `gone`, the caller's own not-found answer
// (a delete's 404 `code: 'gone'`). A single PUT is an upsert (but the contacts one, an update since state §0.389): a row deleted since its read has no conflict, so its
// insert arm writes it again (OPEN_ITEMS §4.8, §0.273's found (3)) and its `gone` fires only for an id another org
// holds — the accounts PUT alone refuses that, by its claim.
export async function missedWrite({ table, id, orgId, headers, gone }) {
    const [row] = await db.select({ id: table.id }).from(table).where(and(eq(table.id, id), eq(table.orgId, orgId)));
    return row ? { statusCode: 403, headers, body: JSON.stringify({ error: OWNERSHIP_FORBIDDEN }) } : gone;
}

// A batch's first statement when a rep's write is more than one statement (state §0.275; the accounts PUT — its deal
// lifts and tier writes ride with the account): the row, in this org, still the caller's or nobody's, locked for the
// rest of the batch — else the whole batch aborts (1 / 0: 22012) and nothing of it lands, as a merge's claim does
// (merge.mjs writesItsRow). `filter` is ownerWriteFilter's; no claim when it is undefined (an Admin or Manager).
export const ownerClaim = (table, id, orgId, filter) => (filter === undefined ? [] : [db.execute(sql`with c as (select ${table.id} from ${table} where ${table.id} = ${id} and ${table.orgId} = ${orgId} and ${filter} for update) select 1 / count(*) from c`)]);

// A row as read, by its last edit as text (state §0.277; as a merge's claim — merge.mjs stamped): a batch's first
// statement when what it writes was decided on a read — the row, in this org, unchanged since, locked for the batch —
// else the whole batch aborts (1 / 0: 22012). `stamp` is the read's `${table.updatedAt}::text`.
export const stampAsRead = (table) => sql`${table.updatedAt}::text`;   // the column a read names it by
export const stampStill = (table, stamp) => sql`${table.updatedAt}::text is not distinct from ${stamp ?? null}`;   // …as one condition of a claim (state §0.395)
export const rowAsRead = (table, id, orgId, stamp) => db.execute(sql`with c as (select ${table.id} from ${table} where ${table.id} = ${id} and ${table.orgId} = ${orgId} and ${table.updatedAt}::text = ${stamp} for update) select 1 / count(*) from c`);

// A row locked for the rest of the batch, and nothing asked of it (state §0.295): of two batches that open with it the
// second waits for the first, so what its next statement reads is what the first left. A row not there locks nothing.
export const rowLock = (table, id, orgId) => db.execute(sql`select ${table.id} from ${table} where ${table.id} = ${id} and ${table.orgId} = ${orgId} for update`);

// Whether a batch was refused by its claim (ownerClaim) — the code the abort carries, on the error or its cause.
export const claimRefused = (e) => String(e?.cause?.code || e?.code || '') === '22012';

// …or lost to a write racing it: a stricter isolation level's conflict (40001) or a deadlock (40P01). Nothing landed either
// way, as a merge's batch reads them (merge.mjs mergeBatch) — an account's save and its delete answered a 500 (state §0.395).
export const batchLost = (e) => claimRefused(e) || ['40001', '40P01'].includes(String(e?.cause?.code || e?.code || ''));

// A person's addresses in Clerk, in lower case (state §0.406): the primary first — Clerk names it by id and promises no
// order — then the others they have verified, one of which an invitation may have gone to.
export const clerkAddressesOf = (cu) => {
    const all = cu?.emailAddresses || [];
    const verified = (e) => e.verification?.status === 'verified';   // one typed and never verified is nobody's word (state §0.407)
    const primary = all.find((e) => e.id && e.id === cu.primaryEmailAddressId) || all.find(verified);
    const rest = all.filter((e) => e !== primary && verified(e));
    return [...new Set([primary, ...rest].map((e) => String(e?.emailAddress || '').trim().toLowerCase()).filter(Boolean))];
};

// ── First sign-in provisioning (state §0.108) ────────────────────────────────
//
// Origin: the production workspace had NO roster rows at all — nothing created
// one until an Admin pressed Sync in Settings — so its Admin's integration
// request recorded no name and everything they created was unowned (an
// unresolvable caller stamps null, §18b20). Now a signed-in member of an org
// with no roster row gets one, from Clerk's own record, in the shape
// users-sync.mjs creates: our usr_ id, the Clerk id in its own column, a rep's
// role (below), profile { status, userType }.
//
// THE ROLE OF A NEW ROW (state §0.163, guide §18b56). Never Clerk's user-level
// role: that is one value for every org a person is in, and a fresh org's row
// taking it carried an Admin of one org into the next. A rep — except the one
// bootstrap: in an org with NO Admin row at all, a caller the verified token
// names this org's Clerk admin (`orgRole` 'org:admin' — who administers the
// Clerk organization) becomes its first Admin. After that only an Admin grants
// a role (user-role.mjs).
//
// Idempotent: an existing row by Clerk id, else an UNLINKED row by email in
// this org, is returned untouched — LINKING a pending (invited) row to a Clerk
// identity stays users.mjs's job. A row by email linked to another identity is
// that member's: null, and no new row (state §0.173). `clerkUser` may be handed in by a caller that has
// already fetched it; otherwise it is fetched. Null when Clerk cannot be read; a
// roster read or write that fails throws (state §0.292) — null there told the caller
// they have no profile, and what they then made was nobody's.
export async function ensureRosterRow({ clerkUserId, orgId, clerkUser, orgRole } = {}) {
    if (!clerkUserId || !orgId) return null;
    try {
        const [byId] = await db.select().from(users).where(and(eq(users.clerkUserId, clerkUserId), eq(users.orgId, orgId)));
        if (byId) return byId;
        let cu = clerkUser;
        if (!cu) {
            try {
                const { createClerkClient } = await import('@clerk/backend');
                cu = await createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY }).users.getUser(clerkUserId);
            } catch (e) {
                console.warn('_lib.ensureRosterRow: Clerk could not be read:', faultOf(e));
                return null;
            }
        }
        const email = clerkAddressesOf(cu)[0] || '';
        if (email) {
            const [byEmail] = await membersAt(orgId, email);
            // An invited row (unlinked) is handed back for users.mjs ?me=true to
            // link. One already linked is ANOTHER identity's — the address moved to
            // a new Clerk user — and is never handed to this one (state §0.173): no
            // row, and no new one either (the address is that member's in this org
            // until their row follows Clerk or is removed; the insert would collide on it anyway).
            if (byEmail) return byEmail.clerkUserId ? null : byEmail;
        }
        let role = 'User';
        if (orgRole === 'org:admin') {
            const [anAdmin] = await db.select({ id: users.id }).from(users)
                .where(and(eq(users.orgId, orgId), eq(users.role, 'Admin'))).limit(1);
            if (!anAdmin) role = 'Admin';
        }
        // One name per member of an org (state §0.196): nobody can be asked at a
        // first sign-in, so a name a member here already has is numbered, "Pat Smith (2)". No name in Clerk: the
        // address's front part, as the sync and a no-name invitation (state §0.406) — the whole address stood in every picker.
        const clerkName = ((cu?.firstName || '') + ' ' + (cu?.lastName || '')).trim();
        const name = firstFreeName(await memberNamesOf(orgId), numbered(clerkName || email.split('@')[0] || clerkUserId)) || clerkUserId;
        const [row] = await db.insert(users).values({
            id: 'usr_' + randomUUID(), clerkUserId, orgId, name, email: email || `${clerkUserId}@no-email.invalid`, role,
            active: true, profile: { status: 'Active', userType: role }, updatedAt: new Date(),
        }).onConflictDoNothing().returning();
        invalidateRoster(orgId);
        if (row) { console.log(`_lib.ensureRosterRow: provisioned ${row.id} for ${clerkUserId} in ${orgId}`); return row; }
        const [raced] = await db.select().from(users).where(and(eq(users.clerkUserId, clerkUserId), eq(users.orgId, orgId)));
        return raced || null;
    } catch (e) {
        console.warn('_lib.ensureRosterRow:', faultOf(e));
        throw e;
    }
}
