import { db } from '../../db/index.js';
import { spiffClaims, opportunities, settings } from '../../db/schema.js';
import { eq, and, ne, or, isNull, desc, sql } from 'drizzle-orm';
import { verifyAuth, requireWrite, canSeeAll } from './auth.mjs';
import { serverErrorBody, auditAs, resolveCaller, getCallerName, rosterUserById } from './_lib.mjs';
import { ownIdTaken } from './_lib.mjs';   // a create's taken id, this org's (state §0.261)
import { dispatchWebhook } from './webhooks.mjs';   // spiff.claimed (state §0.431)
import { claimRefused, rowLock } from './_lib.mjs';   // a batch its claim aborted (22012); the row it holds meanwhile (§0.295)
import { checkLinks } from './_links.mjs';
import { isRecordId } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { notInOrg } from '../../src/utils/linkIds.js';
import { fitColumn } from '../../src/utils/columnFit.js';   // every copy a claim stores, cut to its column (state §0.335, §0.367)
// A claim's rules, the screens' too (state §0.367; src/utils/spiffClaims.js): who reads it, whose it is, what it is worth,
// how its status moves and what no save may change.
import { claimReadOf, isOwnClaim, claimFigures, claimStatusOf, claimMoveRefusal, fixedFieldRefusal, CLAIM_STATUSES, CHOOSE_MEMBER_WORDS } from '../../src/utils/spiffClaims.js';

// A claim's deal and its SPIFF (state §0.204 — Jeff, 15 Oct: "Any of this org's, refuse"): a deal of this org,
// an entry of its SPIFF list when a write names it anew. Anything else is refused, naming the field. Since §0.367 (Q5 A) a
// new claim's SPIFF is also active and its deal Closed Won (below), and an Admin's or a Manager's claim names its member —
// any member of this org, deactivated or invited too (Q14 A; DESIGN B13 "refused in words only when the id named is no
// member of this org"), asked as a link.
const CLAIM_LINKS = [{ key: 'opportunityId', kind: 'deal' }, { key: 'spiffId', kind: 'spiff' }];
const MEMBER_LINK = { key: 'repId', kind: 'member' };
const WON = 'Closed Won';

// A claim's SPIFF is blank (state §0.204) as a write would store it: text that is empty or spaces, or a value that is no
// text and reads as none — 0 and false too. Anything else is not blank: an object or a number is the link check's to refuse
// (a SPIFF that is no id is 400), never String()'s to throw on.
const blankText = (v) => (typeof v === 'string' ? !v.trim() : !v);

// A body that is no JSON, or JSON that is no object, is said in words (state §0.367) — it was the catch's 500.
const NOT_JSON = 'The claim could not be read — send it as JSON.';
const bodyOf = (event) => {
    try {
        const d = JSON.parse(event.body);
        return d && typeof d === 'object' && !Array.isArray(d) ? d : null;
    } catch { return null; }
};

// One claim for a deal and a SPIFF (state §0.295), whatever state it is in — as the claim window offers none over it. The
// screen's copy of the claims alone decided it: one that did not load, or a press a moment after another member's, filed a
// second claim, to be approved and paid twice. The create opens with these: the deal's row locked, so of two at once one
// waits for the other; then the whole batch aborts (1 / 0) while another claim of this org's holds the pair. A claim with no
// deal has nothing to claim twice. Since §0.367 no save moves a pair (Q6 A: the deal and SPIFF are fixed once filed).
const pairOf = (orgId, opportunityId, spiffId, id) => and(eq(spiffClaims.orgId, orgId), eq(spiffClaims.opportunityId, opportunityId), eq(spiffClaims.spiffId, spiffId), ne(spiffClaims.id, id));
const pairFree = (orgId, { id, opportunityId, spiffId }) => (blankText(opportunityId) ? [] : [
    rowLock(opportunities, opportunityId, orgId),
    db.execute(sql`select 1 / (case when exists (select 1 from ${spiffClaims} where ${pairOf(orgId, opportunityId, spiffId, id)}) then 0 else 1 end)`),
]);
// The deal the figures were worked out from, as read (state §0.367, Q4 A): its stage, its owner and its ARR held under the
// deal's lock — a deal moved off Closed Won, handed to another member or repriced since the read aborts the batch (1 / 0),
// nothing filed.
const dealAsRead = (orgId, deal) => db.execute(sql`select 1 / (case when exists (select 1 from ${opportunities} where ${and(
    eq(opportunities.orgId, orgId), eq(opportunities.id, deal.id), eq(opportunities.stage, deal.stage),
    sql`${opportunities.ownerId} is not distinct from ${deal.ownerId}`,
    sql`${opportunities.arr} is not distinct from cast(${deal.arr} as numeric)`,
)}) then 1 else 0 end)`);

// Who reads a claim (state §0.367; batch-plan ANSWERS-2 Q4 A): an Admin and a Manager every claim of the org; a Sales Rep her
// own — by her member id, a claim filed before rep_id by her name (isOwnClaim); every other role none. A claim no longer
// follows its deal for reading (§0.298's deal half): what it says is a member's pay.
const seesClaim = (role, caller, claim) => claimReadOf(role) === 'all' || (claimReadOf(role) === 'own' && isOwnClaim(claim, caller));
// The claim that holds a pair, read in this org.
const holderOf = async (orgId, { id, opportunityId, spiffId }) =>
    (await db.select().from(spiffClaims).where(pairOf(orgId, opportunityId, spiffId, id)).limit(1))[0] || null;
// …and the refusal: the claim that holds it handed back where the caller may read it, so the screen that lacked it has it;
// to a caller who may not, the pair alone (state §0.367, CRITIQUE §5 item 5) — no member, amount or status — so the window
// stops offering it.
const alreadyClaimed = (auth, caller, held, pair) => ({ statusCode: 409, headers, body: JSON.stringify({
    error: 'This SPIFF is already claimed for this deal.', code: 'claimed',
    ...(held && seesClaim(auth.userRole, caller, held) ? { spiffClaim: held } : { held: { opportunityId: pair.opportunityId, spiffId: pair.spiffId } }),
}) });

// The org's SPIFF list (state §0.367): the list alone, never the rest of the settings row (its keys are in it). A read that
// fails throws (guide §18b138).
const spiffsIn = async (orgId) => (await db.select({ spiffs: sql`${settings.extra}->'spiffs'` }).from(settings).where(eq(settings.orgId, orgId)))
    .flatMap((r) => (Array.isArray(r.spiffs) ? r.spiffs : []));
const spiffWords = (spiff) => (typeof spiff?.name === 'string' && spiff.name.trim() ? `"${spiff.name.trim()}"` : 'This SPIFF');

// A rep's write held to the member as read (state §0.276, §0.367): by id; a claim filed before rep_id by the name as read.
const sameMember = (existing) => (existing.repId == null
    ? and(isNull(spiffClaims.repId), eq(spiffClaims.repName, existing.repName))
    : eq(spiffClaims.repId, existing.repId));

// A status a manager sets names the event (§0.143); a rep's edit is an update.
const CLAIM_STATUS_ACTIONS = Object.freeze({ approved: 'spiff_claim.approved', rejected: 'spiff_claim.rejected', paid: 'spiff_claim.paid' });

const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const said = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });
const changedSince = (status) => said(409, { error: `This claim is ${claimStatusOf(status)} now — it changed since it was loaded. Nothing was saved; reload to see it.` });

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error, ...(auth.code ? { code: auth.code } : {}) }) };
    const { orgId, userRole } = auth;

    // An Admin's or a Manager's: any member's claim, its approval and its delete. Every other writer is a Sales Rep.
    const managesClaims = canSeeAll(userRole);

    // POST (claim submission) had no role check at all — approve/reject and
    // delete were already gated below.
    const forbidden = requireWrite(auth, event, headers);
    if (forbidden) return forbidden;

    try {
        // ── GET: the claims of this org the caller may read (Q4 A) ───────────
        if (event.httpMethod === 'GET') {
            const reads = claimReadOf(userRole);
            // A role that reads no claim reads none, and nothing is asked of the database.
            if (reads === 'none') return said(200, { spiffClaims: [] });
            if (reads === 'all') {
                const rows = await db.select().from(spiffClaims).where(eq(spiffClaims.orgId, orgId)).orderBy(desc(spiffClaims.claimedAt));
                return said(200, { spiffClaims: rows });
            }
            const caller = await resolveCaller(auth.userId, orgId, { fresh: true });   // decided on: a failed read throws (state §0.292)
            if (!caller.id) return said(200, { spiffClaims: [] });
            // Hers by id, in SQL (spiff_claims_org_rep_idx); a claim with no id read by her name below.
            const rows = await db.select().from(spiffClaims)
                .where(and(eq(spiffClaims.orgId, orgId), or(eq(spiffClaims.repId, caller.id), isNull(spiffClaims.repId))))
                .orderBy(desc(spiffClaims.claimedAt));
            return said(200, { spiffClaims: rows.filter((c) => isOwnClaim(c, caller)) });
        }

        // ── POST: file a new claim ───────────────────────────────────────────
        if (event.httpMethod === 'POST') {
            const data = bodyOf(event);
            if (!data) return said(400, { error: NOT_JSON });
            // A SPIFF of spaces is none (state §0.204), as no SPIFF is. Who the claim is for is no longer the body's name.
            if (!isRecordId(data?.id) || blankText(data.spiffId)) return said(400, { error: 'A claim names its id and its SPIFF.' });
            if (data.note != null && typeof data.note !== 'string') return said(400, { error: 'A claim\'s note is text.', field: 'note' });
            // Whose it is (state §0.367; Q14 A). A Sales Rep's: her own, by her member id and her roster name now — a body's
            // repId or repName is not read (she files for no one else). A row with no name here is no member to file for
            // (the NOT NULL rep_name; CRITIQUE A1).
            const isRep = !managesClaims;
            let caller = null;
            if (isRep) {
                caller = await resolveCaller(auth.userId, orgId, { fresh: true });   // decided on: a failed read throws (state §0.292)
                if (!caller.id || blankText(caller.name)) return said(403, { error: 'Your account is not on this organization\'s team list.' });
            } else if (blankText(data.repId)) {
                // An Admin's or a Manager's names the member, by id — chosen in the window, the deal's owner offered first.
                return said(400, { error: CHOOSE_MEMBER_WORDS, field: 'repId' });
            }
            // Its deal, its SPIFF and its member are this org's (CLAIM_LINKS, the member link), asked as named: no deal asks
            // nothing.
            const named = { opportunityId: data.opportunityId, spiffId: data.spiffId, ...(isRep ? {} : { repId: data.repId }) };
            const linked = await checkLinks(isRep ? CLAIM_LINKS : [...CLAIM_LINKS, MEMBER_LINK], named, null, orgId);
            if (linked.error) return said(linked.status, { error: linked.error, field: linked.field });
            const asked = { ...named, ...linked.set };
            let member = caller;
            if (!isRep) {
                const row = await rosterUserById(asked.repId, orgId);   // in this org, read fresh
                if (!row) return said(404, { error: notInOrg('member'), field: 'repId' });
                if (blankText(row.name)) return said(400, { error: 'That member has no name yet — an Admin can name them in Settings → Users.', field: 'repId' });
                member = { id: row.id, name: row.name };
            }
            // The SPIFF as the org's list holds it (Q5 A): a new claim names an active one. A claim filed on a SPIFF made
            // inactive since is still approved, rejected or paid — only a new filing is refused.
            const spiff = (await spiffsIn(orgId)).find((s) => s && typeof s === 'object' && s.id === asked.spiffId);
            if (!spiff) return said(404, { error: notInOrg('spiff'), field: 'spiffId' });
            if (spiff.active !== true) return said(400, { code: 'inactive', field: 'spiffId', error: `${spiffWords(spiff)} is not active — only an active SPIFF can be claimed. An Admin can turn it back on on the SPIFF board.` });
            // The deal as stored (Q5 A): a Sales Rep's own by owner id — an unowned deal is no one's — then won. An Admin or a
            // Manager files on any won deal of the org, for any member. A rep's deal is asked as hers first (§0.367 review): the
            // words that name a deal's stage are said only of her own, so another member's deal tells her nothing of where it stands.
            let deal = null;
            if (!blankText(asked.opportunityId)) {
                [deal] = await db.select({ id: opportunities.id, stage: opportunities.stage, arr: opportunities.arr, ownerId: opportunities.ownerId, opportunityName: opportunities.opportunityName, account: opportunities.account })
                    .from(opportunities).where(and(eq(opportunities.id, asked.opportunityId), eq(opportunities.orgId, orgId)));
                if (!deal) return said(404, { error: notInOrg('deal'), field: 'opportunityId' });
                if (isRep && !(deal.ownerId && deal.ownerId === caller.id)) return said(403, { code: 'notYourDeal', field: 'opportunityId', error: 'You can claim a SPIFF only on a deal that is yours — a manager can file this claim for you.' });
                if (deal.stage !== WON) return said(400, { code: 'notWon', field: 'opportunityId', error: `A SPIFF is claimed on a won deal — this deal is in ${deal.stage || 'no stage'}.` });
            }
            // What it is worth is the server's (Q4 A), from the SPIFF and the deal as stored — the body's figures, names and
            // times are not read. A SPIFF the rule cannot read is refused, pointing to the board.
            const worked = claimFigures(spiff, deal);
            // A percent of a deal whose ARR is below 0 would be a claim below 0 — said of the deal, not the SPIFF (§0.367 review).
            if (worked.refused === 'dealArr') return said(400, { code: 'dealArr', field: 'opportunityId', error: `${spiffWords(spiff)} is a percent of the deal's ARR, and this deal's ARR is below $0 — fix the deal's ARR and claim again. Nothing was filed.` });
            if (worked.refused) return said(400, { code: 'spiffAmount', field: 'spiffId', error: `${spiffWords(spiff)} has no amount the app can work out — an Admin can fix it on the SPIFF board.` });
            const f = worked.figures;
            // Filed pending, by every role (state §0.169, §0.367): nothing approved or paid on it; its time the server's.
            const claim = {
                id: data.id, orgId, spiffId: asked.spiffId, opportunityId: deal ? deal.id : null,
                repId: member.id, repName: fitColumn(spiffClaims.repName, member.name),
                spiffName: fitColumn(spiffClaims.spiffName, f.spiffName), spiffType: f.spiffType,
                opportunityName: fitColumn(spiffClaims.opportunityName, f.opportunityName), account: fitColumn(spiffClaims.account, f.account),
                amount: f.amount, multiplier: f.multiplier, dealArr: f.dealArr,
                status: 'pending', note: data.note || null, claimedAt: new Date(), approvedAt: null, approvedBy: null, paidAt: null,
            };
            // An id another org holds writes nothing — answered, not crashed on the key (state §0.204).
            // Its deal's SPIFF claimed already is refused, nothing written (state §0.295) — after the same press sent again,
            // whose own claim holds it: that one landed (idInUse, below). The deal changed since the figures were read: said.
            let inserted;
            try {
                const done = await db.batch([...pairFree(orgId, claim), ...(deal ? [dealAsRead(orgId, deal)] : []), db.insert(spiffClaims)
                    .values(claim)
                    .onConflictDoNothing({ target: spiffClaims.id }).returning()]);
                [inserted] = done.at(-1);
            } catch (e) {
                if (!claimRefused(e)) throw e;
                if (!(await ownIdTaken(spiffClaims, claim.id, orgId))) {
                    const held = await holderOf(orgId, claim);
                    if (held) return alreadyClaimed(auth, caller, held, claim);
                    return said(409, { code: 'stale', error: 'This deal changed while the claim was being filed — reload it and claim again. Nothing was filed.' });
                }
            }
            // Held in THIS org: an earlier press of this create landed (state §0.261, the unknown-save rule's Part 6) — said
            // with code 'idInUse', which the screen reads as landed. Another org's id: the words alone, below.
            if (!inserted && await ownIdTaken(spiffClaims, claim.id, orgId)) return said(409, { error: 'That claim id is already in use.', code: 'idInUse' });
            if (!inserted) return said(409, { error: 'That claim id is already in use.' });
            await auditAs(orgId, auth.userId, { action: 'spiff_claim.submitted', entityType: 'spiff_claim', entityId: inserted.id, entityName: `${inserted.repName} · ${inserted.spiffName || inserted.spiffId}`, detail: `${inserted.account || inserted.opportunityName || ''}${inserted.amount != null ? ` · $${Number(inserted.amount).toLocaleString()}` : ''}`.trim() || null });
            // Webhook: spiff.claimed (state §0.431; Jeff, 15 Dec, Q79: "A") — once, for the claim this request filed.
            await dispatchWebhook(orgId, 'spiff.claimed', {
                id:               inserted.id,
                spiff_id:         inserted.spiffId,
                spiff_name:       inserted.spiffName,
                spiff_type:       inserted.spiffType,
                sales_rep:        inserted.repName,
                opportunity_id:   inserted.opportunityId,
                opportunity_name: inserted.opportunityName,
                account:          inserted.account,
                amount:           inserted.amount == null ? null : Number(inserted.amount),
                multiplier:       inserted.multiplier == null ? null : Number(inserted.multiplier),
                status:           inserted.status,
                claimed_at:       inserted.claimedAt,
            });
            return said(201, { spiffClaim: inserted });
        }

        // ── PUT: a claim's status (forward only) or its note ─────────────────
        if (event.httpMethod === 'PUT') {
            const data = bodyOf(event);
            if (!data) return said(400, { error: NOT_JSON });
            // A claim id is text (state §0.204), as a member's is.
            if (!isRecordId(data?.id)) return said(400, { error: 'id required' });
            // A status is one of the four (state §0.367) — any text was stored, one too long a 500.
            if (Object.hasOwn(data, 'status') && !CLAIM_STATUSES.includes(data.status)) return said(400, { error: 'A claim\'s status is pending, approved, rejected or paid.', field: 'status' });
            // Only managers/admins can change status to approved/rejected/paid
            if (['approved','rejected','paid'].includes(data.status) && !managesClaims) {
                return said(403, { error: 'Only managers and admins can approve or reject claims' });
            }
            if (Object.hasOwn(data, 'note') && data.note != null && typeof data.note !== 'string') return said(400, { error: 'A claim\'s note is text.', field: 'note' });
            const [existing] = await db.select().from(spiffClaims)
                .where(and(eq(spiffClaims.id, data.id), eq(spiffClaims.orgId, orgId)));
            // A claim this org does not hold is not found, for every role (state §0.204 — "(1) and (2) now"): a
            // manager's save of an unknown id created a claim.
            if (!existing) return said(404, { error: 'Claim not found in your organization' });
            // The status a screen saw (state §0.276), held in the write below: a status is text.
            if (Object.hasOwn(data, 'fromStatus') && typeof data.fromStatus !== 'string') return said(400, { error: 'fromStatus is the status the claim was seen in.', field: 'fromStatus' });
            const isRep = !managesClaims;
            let caller = null;
            if (isRep) {
                // A rep edits their own claim — by her member id; one filed before rep_id by her name (state §0.367) —
                // while it is pending; its approval and payment are a manager's (state §0.169).
                caller = await resolveCaller(auth.userId, orgId, { fresh: true });   // decided on: a failed read throws (state §0.292)
                if (!isOwnClaim(existing, caller)) return said(403, { error: 'You can only edit your own claims.' });
                if (claimStatusOf(existing.status) !== 'pending') return said(403, { error: 'A claim can only be edited while it is pending.' });
            }
            // Set when it is filed, or worked out by the app (Q6 A): a save naming one anew is refused — delete the claim and
            // file it again. One sent back as stored names nothing anew. No save writes the deal, the SPIFF or the member, so a
            // claim stored with either blank is still approved and noted (the whitespace 500).
            const fixed = fixedFieldRefusal(data, existing);
            if (fixed) return said(400, fixed);
            const from = claimStatusOf(existing.status);
            // A move decided on a screen's copy (state §0.276): the status it saw, sent as fromStatus — one moved since is said.
            if (Object.hasOwn(data, 'fromStatus') && claimStatusOf(data.fromStatus) !== from) return changedSince(existing.status);
            // Forward only (Q6 A): pending to approved or rejected, approved to paid — a rejection stands (delete it instead).
            const moves = Object.hasOwn(data, 'status') && data.status !== from;
            if (moves) {
                const refusal = claimMoveRefusal(from, data.status);
                if (refusal) return said(409, { code: 'move', error: refusal });
            }
            const notes = Object.hasOwn(data, 'note');
            if (!moves && !notes) return said(400, { error: 'Nothing to save on this claim.' });
            // The server's stamps (Q6 A): the time and the approver — a body's approvedAt, approvedBy and paidAt are not read.
            // The approver's name is a label (getCallerName — none on a failed read; there is no approver-id column).
            const set = { updatedAt: new Date() };
            if (notes) set.note = data.note || null;
            if (moves) {
                set.status = data.status;
                if (data.status === 'approved' || data.status === 'rejected') {
                    set.approvedAt = new Date();
                    set.approvedBy = fitColumn(spiffClaims.approvedBy, await getCallerName(auth.userId, orgId, { fresh: true }));
                }
                if (data.status === 'paid') set.paidAt = new Date();
            }
            // A rep's write lands only while the claim is as the check read it (state §0.276): its member and its status as
            // read — by id, a claim filed before rep_id by the name as read — so a claim approved, or another member's, since
            // is touched by nothing. None for an Admin or Manager.
            const stillTheirs = isRep ? and(sameMember(existing), eq(spiffClaims.status, existing.status)) : undefined;
            // Every move holds the status it moves from, in its write (state §0.276, §0.367): a claim approved, rejected or
            // paid since is not moved again, nor a second press after the first landed.
            const seen = moves ? sql`coalesce(nullif(${spiffClaims.status}, ''), 'pending') = ${from}` : undefined;
            const [updated] = await db.update(spiffClaims).set(set)
                .where(and(eq(spiffClaims.orgId, orgId), eq(spiffClaims.id, existing.id), stillTheirs, seen))
                .returning();
            if (!updated) {
                // Touched nothing: the claim as it stands now decides (state §0.276), nothing written — gone: the 404; for
                // a rep, approved or another member's since the check: the check's own words; else it changed since it was
                // read: said, with what it is. No save moves a pair, so its status is what changed.
                const [now] = await db.select().from(spiffClaims).where(and(eq(spiffClaims.id, existing.id), eq(spiffClaims.orgId, orgId)));
                if (!now) return said(404, { error: 'Claim not found in your organization' });
                if (isRep && claimStatusOf(now.status) !== 'pending') return said(403, { error: 'A claim can only be edited while it is pending.' });
                if (isRep && !isOwnClaim(now, caller)) return said(403, { error: 'You can only edit your own claims.' });
                return changedSince(now.status);
            }
            await auditAs(orgId, auth.userId, { action: (moves && CLAIM_STATUS_ACTIONS[data.status]) || 'spiff_claim.updated', entityType: 'spiff_claim', entityId: updated.id, entityName: `${updated.repName} · ${updated.spiffName || updated.spiffId}`, detail: `${updated.status || 'pending'}${updated.amount != null ? ` · $${Number(updated.amount).toLocaleString()}` : ''}` });
            return said(200, { spiffClaim: updated });
        }

        // ── DELETE: remove a claim (managers/admins only) ─────────────────────
        if (event.httpMethod === 'DELETE') {
            if (!managesClaims) {
                return { statusCode: 403, headers, body: JSON.stringify({ error: 'Only managers and admins can delete claims' }) };
            }
            const id = event.queryStringParameters?.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
            const [gone] = await db.delete(spiffClaims).where(and(eq(spiffClaims.id, id), eq(spiffClaims.orgId, orgId))).returning({ id: spiffClaims.id, repName: spiffClaims.repName, spiffName: spiffClaims.spiffName, spiffId: spiffClaims.spiffId, status: spiffClaims.status });
            if (gone) await auditAs(orgId, auth.userId, { action: 'spiff_claim.deleted', entityType: 'spiff_claim', entityId: gone.id, entityName: `${gone.repName} · ${gone.spiffName || gone.spiffId}`, detail: `was ${gone.status || 'pending'}` });
            return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
        }

        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

    } catch (err) {
        console.error('spiff-claims error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'spiff-claims') };
    }
};
