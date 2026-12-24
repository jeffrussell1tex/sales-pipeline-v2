// _dealAccess.mjs — may this caller READ a deal, and may they CHANGE it? And so
// everything that belongs to one: its quotes, a quote's email, the job a quote
// became (state §0.155, guide §18b48). The deals list and the quote endpoints ask
// here, so a quote is never visible, or writable, where its deal is not.
//
//   read   dealVisibleTo (src/utils/roles.js) — the deals list's rule, imported
//          directly so a suite that mocks auth.mjs still runs the real one
//   write  read AND _ownership.mjs's mayMutate — the owner, an unassigned deal, or
//          the write authority (canSeeAll: Admin, Manager). The role gate
//          (requireWrite) still runs first in every endpoint; this is the object half.
import { db } from '../../db/index.js';
import { opportunities, settings as settingsTable } from '../../db/schema.js';
import { eq, and, inArray } from 'drizzle-orm';
import { crmReadScope, canSeeAll, dealVisibleTo } from '../../src/utils/roles.js';
import { mayMutate, ownerColumnOf } from './_ownership.mjs';
import { getCallerId, missedWrite } from './_lib.mjs';
import { faultOf } from './_faults.mjs';
import { ownerOnlyWrite } from './_bulk.mjs';

// Whether unassigned deals reach a rep — an Admin's switch (Settings → Lead & deal
// visibility), OFF when the key is absent (Jeff: "Reps should only see their own
// deals", §0.151). Like the leads read, a failed read throws to the caller's 500
// rather than picking a direction — this decides what a rep is SHOWN.
export async function getUnassignedDealsVisible(orgId) {
    const [row] = await db.select({ extra: settingsTable.extra }).from(settingsTable).where(eq(settingsTable.orgId, orgId)).limit(1);
    return row?.extra?.unassignedDealsVisibleToReps ?? false;
}

// What dealVisibleTo needs to know about the caller. The two reads happen only for
// a caller whose scope is their own rows; a whole-org reader needs neither. A
// caller with no roster row resolves to null and owns nothing — the fail-closed
// direction mayMutate() takes for writes; a read that failed throws to the caller's
// 500, as the switch's does (state §0.292).
export async function dealReadContext(auth) {
    const own = crmReadScope(auth.userRole) === 'own';
    return {
        role: auth.userRole,
        managedReps: Array.isArray(auth.managedReps) ? auth.managedReps : [],
        callerId: own ? await getCallerId(auth.userId, auth.orgId) : null,
        unassignedVisible: own ? await getUnassignedDealsVisible(auth.orgId) : false,
    };
}

// A deal's owner as the write rule reads it (_ownership.mjs mayMutate trims; state §0.365): an owner id of spaces is
// nobody's, one padded with spaces its member's. A save asks the read rule of the deal so read, never refusing as hidden
// a deal the write rule lets the caller change (tests/integration/owner-race.itest.mjs: blank, padded).
export const ownerAsWritten = (deal) => (deal ? { ...deal, ownerId: String(deal.ownerId ?? '').trim() || null } : deal);

// The read rule in a deal's write's own SQL (state §0.365, the review; OPEN_ITEMS "Left by §0.298" (e)): `mine` is
// ownerWriteFilter's (§0.275) — the caller's or nobody's, undefined for a caller the whole org's. The read rule was asked
// once, of the deal read before the write; a deal whose owner an Admin took off between that check and the write still
// matched the write rule, and was written and answered whole to a rep whose org hides unassigned deals from reps. Where
// her read context hides them, the filter is narrowed to her own deals (ownerOnlyWrite); anywhere else it stands as given.
export async function readHeldWrite(auth, mine) {
    if (mine === undefined) return undefined;
    const ctx = await dealReadContext(auth);
    if (crmReadScope(auth.userRole) !== 'own' || ctx.unassignedVisible === true) return mine;
    return ownerOnlyWrite(ownerColumnOf(opportunities, 'opportunity'), ctx.callerId);
}

// A deal's save that touched no row (state §0.275), answered as the checks before it answer: a deal still in this org that
// the write rule takes and the read rule hides — its owner taken off since, where the org hides unassigned deals from her —
// is not found (readHeldWrite held the write from it; the review of §0.365); else missedWrite's (403 another's, `gone`).
export async function missedDealWrite({ auth, id, headers, gone }) {
    const [now] = await db.select({ id: opportunities.id, ownerId: opportunities.ownerId, salesRep: opportunities.salesRep })
        .from(opportunities)
        .where(and(eq(opportunities.id, String(id)), eq(opportunities.orgId, auth.orgId)));
    if (now && !canSeeAll(auth.userRole)) {
        const ctx = await dealReadContext(auth);
        const callerId = ctx.callerId ?? await getCallerId(auth.userId, auth.orgId);
        if (mayMutate({ ownerId: now.ownerId, callerId }) && !dealVisibleTo(ownerAsWritten(now), ctx)) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Opportunity not found' }) };
    }
    return await missedWrite({ table: opportunities, id, orgId: auth.orgId, headers, gone });
}

// Of these deals, the ones of this org the caller may read (state §0.298): their ids. Asked for what hangs on a
// deal: a score an activity's write hands back (scoresSeen), answered only where its deal is; a SPIFF claim (spiff-claims.mjs
// claimsSeen), answered to a rep where its deal is or it is their own. One read of the deals named, none for none.
export async function readableDealIds(auth, ids) {
    const asked = [...new Set((ids || []).filter((id) => typeof id === 'string' && id))];
    if (!asked.length || crmReadScope(auth.userRole) === 'none') return new Set();
    const rows = await db.select({ id: opportunities.id, ownerId: opportunities.ownerId, salesRep: opportunities.salesRep })
        .from(opportunities)
        .where(and(inArray(opportunities.id, asked), eq(opportunities.orgId, auth.orgId)));
    const ctx = await dealReadContext(auth);
    return new Set(rows.filter((d) => dealVisibleTo(d, ctx)).map((d) => d.id));
}
// The scores a write handed back, of the deals the caller may read: an activity may name any deal of the org, and its score
// says how that deal stands. Read after the write landed: one that fails answers none, never a 500 over it (guide §18b138).
export async function scoresSeen(auth, scores) {
    const ids = Object.keys(scores || {});
    if (!ids.length) return {};
    try {
        const seen = await readableDealIds(auth, ids);
        return Object.fromEntries(ids.filter((id) => seen.has(id)).map((id) => [id, scores[id]]));
    } catch (e) {
        console.warn('deal scores not handed back:', faultOf(e));
        return {};
    }
}

// One deal, in this org: { deal, canRead, canWrite }. A deal that is not this
// org's — or does not exist — is neither, and the caller answers 404 rather than
// telling a probe it exists.
export async function dealAccess(auth, opportunityId) {
    const none = { deal: null, canRead: false, canWrite: false };
    if (!opportunityId) return none;
    const [deal] = await db.select({ id: opportunities.id, ownerId: opportunities.ownerId, salesRep: opportunities.salesRep })
        .from(opportunities)
        .where(and(eq(opportunities.id, String(opportunityId)), eq(opportunities.orgId, auth.orgId)))
        .limit(1);
    if (!deal) return none;
    const ctx = await dealReadContext(auth);
    const canRead = dealVisibleTo(deal, ctx);
    if (!canRead) return { deal, canRead, canWrite: false };
    if (canSeeAll(auth.userRole)) return { deal, canRead, canWrite: true };
    const callerId = ctx.callerId ?? await getCallerId(auth.userId, auth.orgId);
    return { deal, canRead, canWrite: mayMutate({ ownerId: deal.ownerId, callerId }) };
}
