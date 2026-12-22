// spiffClaims.js — a SPIFF claim's rules, the server's and the screens' alike (state §0.367; B13 and PLAN row 22; rep-deals
// ANSWERS.md Q14 A; batch-plan ANSWERS-2.md Q4 A; Jeff, 17 Dec: Q1-Q6 "(Recommended)").
//
//   Whose a claim is: its member's app id (`repId`, spiff_claims.rep_id), never the name it carries. A claim filed before the
//   column (none) is read by the name it holds, trimmed and in any case, as the endpoint compared names since §0.169 — the one
//   name compare of SPIFF claims (THE GUARD's ledger, tests/record-owner.test.mjs, `until: 'kept'`); a claim WITH an id is
//   never matched by name, so a renamed member keeps her claims and a new member taking a removed one's name gains none.
//   Who reads claims (Q4 A): an Admin and a Manager every claim of the org; a Sales Rep (stored 'User') her own; every other
//   role, and a role no rule knows, none.
//   What a claim is worth (Q4 A): worked out from the SPIFF and the deal as stored, to the cent — never what a request sends;
//   a percent SPIFF with no deal (or a deal with no ARR) stores no amount (a dash); a SPIFF the rule cannot read is refused in
//   words pointing to the SPIFF board.
//   What may change after filing (Q6 A): the status, forward only — pending to approved or rejected, approved to paid; the
//   note. The deal, the SPIFF, the member and the figures are fixed: delete the claim and file it again.
//
// Pure: no React, no db. netlify/functions/spiff-claims.mjs, the claim window (ModalLayer.jsx), App.jsx's promptSpiffClaim,
// Home's SPIFFs panel and Sales Manager's SPIFF Claims card read it; tests/spiff-claims.test.mjs runs it.
import { roundCents } from './quoteTotals.js';
import { rosterById, ownerShownOf, ownerWords } from './recordOwner.js';
import { memberChoices } from './repFilter.js';
import { ownerPicksOf, HELD_NAME } from './ownerPicks.js';

// ── Who reads claims (Q4 A) ──────────────────────────────────────────────────────────────────────────────────────────
export const CLAIM_READ_ALL = Object.freeze(['Admin', 'Manager']);
export const CLAIM_READ_OWN = Object.freeze(['User']);
// 'all', 'own' or 'none' — an allowlist: a role it does not name reads none.
export const claimReadOf = (role) => (CLAIM_READ_ALL.includes(role) ? 'all' : CLAIM_READ_OWN.includes(role) ? 'own' : 'none');

// ── Whose a claim is (Q14 A) ─────────────────────────────────────────────────────────────────────────────────────────
// The member id a claim holds: text that is not blank, else none (a claim filed before rep_id).
export const claimRepIdOf = (c) => (typeof c?.repId === 'string' && c.repId.trim() ? c.repId.trim() : null);
const nameKey = (v) => String(v ?? '').trim().toLowerCase();
// member: { id, name } — the caller as resolved, or a roster row. A member with no id owns nothing.
export function isOwnClaim(claim, member) {
    const me = typeof member?.id === 'string' && member.id ? member.id : null;
    if (!me) return false;
    const id = claimRepIdOf(claim);
    if (id) return id === me;
    const held = nameKey(claim?.repName);
    return !!held && held === nameKey(member?.name);   // HELD, kept: a claim filed before rep_id, by the name it holds
}
export const claimsOfMember = (claims, member) => (Array.isArray(claims) ? claims : []).filter((c) => isOwnClaim(c, member));
// Sales Manager's team: a claim of any of these members.
export const claimInMembers = (claim, members) => (Array.isArray(members) ? members : []).some((m) => isOwnClaim(claim, m));

// Who a claim is for, drawn (M2; guide §18b179 "whose, drawn, the owner's current name by id"): the member's current name by
// id; a former member's (an id no row holds now) the stored name, said so; a claim with no id the name it holds.
export function claimRepNameOf(claim, users) {
    const id = claimRepIdOf(claim);
    const stored = typeof claim?.repName === 'string' ? claim.repName.trim() : '';
    if (!id) return stored;
    return ownerWords(ownerShownOf({ ownerId: id, salesRep: stored }, rosterById(users), 'opportunity'));
}

// ── What a claim is worth (Q4 A) ─────────────────────────────────────────────────────────────────────────────────────
export const SPIFF_TYPES = Object.freeze(['flat', 'pct', 'multiplier']);
const MONEY_MAX = 9999999999.99;   // numeric(12,2)
const MULTIPLIER_MAX = 999.999;    // numeric(6,3)
// A SPIFF's amount as a number: none or blank reads 0 (the board makes a new SPIFF with amount ''); a number or a string of one
// as it reads; anything else (a word, a boolean, a list) is no number.
const figureOf = (v) => {
    if (v == null) return 0;
    if (typeof v === 'number') return v;
    if (typeof v === 'string') return v.trim() === '' ? 0 : Number(v);
    return NaN;
};
const textOr = (v) => (typeof v === 'string' && v.trim() ? v : null);
// The deal's ARR as stored (a numeric arrives as text), to the cent; none for no deal or no ARR.
const arrOf = (deal) => {
    if (!deal || deal.arr == null || deal.arr === '') return null;
    const n = Number(deal.arr);
    return Number.isFinite(n) ? roundCents(n) : null;
};

// { figures: { spiffType, spiffName, amount, multiplier, dealArr, opportunityName, account } } or { refused: why }.
//   flat         the SPIFF's amount, to the cent, 0 to 9,999,999,999.99
//   pct          the deal's ARR times the percent (0-100), to the cent; no deal or no ARR: no amount; a deal whose ARR is below 0
//                refused ('dealArr' — a claim's worked amount is never below 0; §0.367 review)
//   multiplier   above 0 to 999.999 as stored, to three places — rounded first, so one that rounds to 0 is refused (§0.367
//                review); the amount 0 (as every multiplier claim holds — Home and the window read it)
export function claimFigures(spiff, deal) {
    const type = spiff?.type;
    if (!SPIFF_TYPES.includes(type)) return { refused: 'type' };
    const n = figureOf(spiff.amount);
    if (!Number.isFinite(n)) return { refused: 'amount' };
    const dealArr = arrOf(deal);
    const names = {
        spiffType: type,
        spiffName: textOr(spiff.name),
        opportunityName: deal ? textOr(deal.opportunityName) || textOr(deal.account) : null,
        account: deal ? textOr(deal.account) : null,
    };
    if (type === 'flat') {
        if (n < 0 || n > MONEY_MAX) return { refused: 'amount' };
        return { figures: { ...names, amount: roundCents(n), multiplier: null, dealArr } };
    }
    if (type === 'pct') {
        if (n < 0 || n > 100) return { refused: 'percent' };
        if (dealArr != null && dealArr < 0) return { refused: 'dealArr' };
        const amount = dealArr == null ? null : roundCents((dealArr * n) / 100);
        if (amount != null && amount > MONEY_MAX) return { refused: 'amount' };
        return { figures: { ...names, amount, multiplier: null, dealArr } };
    }
    const multiplier = Math.round(n * 1000) / 1000;
    if (!(multiplier > 0) || multiplier > MULTIPLIER_MAX) return { refused: 'multiplier' };
    return { figures: { ...names, amount: 0, multiplier, dealArr } };
}

// ── The board's save (state §0.409) ──────────────────────────────────────────────────────────────────────────────────
// A SPIFF a save names anew must be one a claim can read: asked claimFigures as a claim is, a blank flat or percent amount 0
// as it reads one. Held — any stored entry of its id (or of none, as it has) with the same type and amount — it is never
// asked again; an entry that is no object, and a value that is no list, are listShapeRefused's to judge (linkIds.js).
const heldText = (v) => JSON.stringify(v ?? null);
const heldSpiff = (s, e) => !!s && typeof s === 'object' && heldText(s.id) === heldText(e.id) && heldText(s.type) === heldText(e.type)
    && (sameStored(s.amount, e.amount) || heldText(s.amount) === heldText(e.amount));
const SPIFF_WORDS = Object.freeze({
    flat: 'a flat amount must be a number from 0 to 9,999,999,999.99',
    pct: 'a percent of revenue must be a number from 0 to 100',
    multiplier: 'a multiplier must be a number above 0, up to 999.999',
});
export function spiffsRefused(sent, stored) {
    if (!Array.isArray(sent)) return null;
    const had = Array.isArray(stored) ? stored : [];
    const bad = sent.find((e) => e && typeof e === 'object' && claimFigures(e, null).refused && !had.some((s) => heldSpiff(s, e)));
    if (!bad) return null;
    const why = Object.hasOwn(SPIFF_WORDS, bad.type) ? SPIFF_WORDS[bad.type] : 'choose a type — Flat $, % Revenue or Multiplier';
    return { status: 400, error: `SPIFF "${textOr(bad.name)?.trim() || 'Unnamed'}": ${why}.`, field: 'spiffs' };
}

// ── What may change after filing (Q6 A) ──────────────────────────────────────────────────────────────────────────────
export const CLAIM_STATUSES = Object.freeze(['pending', 'approved', 'rejected', 'paid']);
export const CLAIM_MOVES = Object.freeze({ pending: Object.freeze(['approved', 'rejected']), approved: Object.freeze(['paid']) });
// A stored status as the rules read it: blank is pending (as the endpoint's `seen` has read it since §0.276).
export const claimStatusOf = (s) => (typeof s === 'string' && s.trim() ? s.trim() : 'pending');
export function claimMoveRefusal(from, to) {
    const f = claimStatusOf(from);
    return (CLAIM_MOVES[f] || []).includes(to) ? null : `A ${f} claim cannot be marked ${to}. Nothing was saved.`;
}

// Set when a claim is filed, or worked out by the app: never written by a save. A save naming one with the value stored
// (an old tab sending the claim back whole) names nothing anew and is not refused (CRITIQUE B7: a held value never asked).
const FILED = 'filed', WORKED = 'worked';
export const FIXED_CLAIM_FIELDS = Object.freeze({
    opportunityId: [FILED, 'deal'], spiffId: [FILED, 'SPIFF'], repId: [FILED, 'member'], repName: [FILED, 'member'],
    amount: [WORKED, 'amount'], multiplier: [WORKED, 'multiplier'], dealArr: [WORKED, 'deal ARR'], spiffType: [WORKED, 'SPIFF type'],
    spiffName: [WORKED, 'SPIFF name'], opportunityName: [WORKED, 'deal name'], account: [WORKED, 'account'], claimedAt: [WORKED, 'claim date'],
});
// Two values the same as a claim holds them: none and blank alike; numbers by value ("500.00" is 500); the claim date by
// instant; text trimmed. Anything else (a list, an object, a boolean) is never the same.
const blankOf = (v) => v == null || (typeof v === 'string' && !v.trim());
const numeric = (v) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v));
const timeOf = (v) => (v instanceof Date ? v.getTime() : typeof v === 'string' ? Date.parse(v) : NaN);
export function sameStored(a, b, { time = false } = {}) {
    if (blankOf(a) || blankOf(b)) return blankOf(a) && blankOf(b);
    if (time) { const ta = timeOf(a), tb = timeOf(b); return Number.isFinite(ta) && ta === tb; }
    if (numeric(a) && numeric(b)) return Number(a) === Number(b);
    return typeof a === 'string' && typeof b === 'string' && a.trim() === b.trim();
}
// The first fixed field a save names with a value other than the stored one: { field, error }, else null.
export function fixedFieldRefusal(body, stored) {
    for (const [field, [kind, label]] of Object.entries(FIXED_CLAIM_FIELDS)) {
        if (!body || !Object.hasOwn(body, field) || sameStored(body[field], stored?.[field], { time: field === 'claimedAt' })) continue;
        return {
            field,
            error: kind === FILED
                ? `A claim's ${label} is set when it is filed — delete the claim and file it again to change it.`
                : `A claim's ${label} is worked out by the app from its SPIFF and deal — it cannot be sent.`,
        };
    }
    return null;
}

// ── The claim window (B13) ───────────────────────────────────────────────────────────────────────────────────────────
// Who a claim may be filed for, offered (CRITIQUE §5 item 2): active, joined Admins, Managers and Sales Reps (Q4 A — no
// other role reads its claims), by app id, namesakes told apart. It opens on the deal's owner (Q14 A); one not offered is
// drawn as itself, disabled (§0.320) — sent untouched only while their row exists (a deactivated or invited member, another
// role; M8): a former member, a name no member holds, or no owner opens on none, and each press asks for a member.
// { options: [{ value, label }], held: { value, label } | null, opened: value }
const mayReadClaims = (u) => claimReadOf(u?.userType ?? u?.role) !== 'none';
export function claimRepOptionsOf(users, deal) {
    const options = memberChoices(ownerPicksOf(users, { keep: mayReadClaims }));
    const shown = ownerShownOf(deal, rosterById(users), 'opportunity');
    if (shown.kind === 'none') return { options, held: null, opened: '' };
    if (shown.kind === 'named') return { options, held: { value: HELD_NAME, label: `${shown.name} (not a member) — choose who this claim is for` }, opened: HELD_NAME };
    if (options.some((o) => o.value === shown.id)) return { options, held: null, opened: shown.id };
    if (shown.kind === 'former') return { options, held: { value: shown.id, label: `${ownerWords(shown)} — no longer a member; choose who this claim is for` }, opened: shown.id };
    return { options, held: { value: shown.id, label: `${shown.name} — the deal's owner, kept as it is` }, opened: shown.id };
}
// A picked or opened value a press may send: a member whose row this org holds.
export const claimRepSendable = (value, users) => typeof value === 'string' && !!value && value !== HELD_NAME && rosterById(users).has(value);
export const CHOOSE_MEMBER_WORDS = 'Choose the member this claim is for.';

// What the window sends (Q4 A): the claim's id, its SPIFF and its deal — and, for an Admin or a Manager, the member by id.
// No figure, no name, no status, no time: the server works those out and stamps them.
export const claimBodyOf = ({ id, spiffId, opportunityId, repId }) => ({
    id, spiffId, ...(opportunityId ? { opportunityId } : {}), ...(repId ? { repId } : {}),
});
// One claim id per deal, SPIFF and member (§0.261): the same press resends the same id; a member changed after an answer
// that proved nothing is a new claim, never taken as landed for the other member.
export const claimKeyOf = (opportunityId, spiffId, repId) => `${opportunityId}|${spiffId}|${repId || 'me'}`;
// A pair the server said is held by a claim this member cannot read (the 409 `claimed` with `held`), kept for the session.
export const heldPairKey = (opportunityId, spiffId) => `${opportunityId}|${spiffId}`;
// The active SPIFFs left to claim on a deal: none of the caller's claims on it, nor a pair the server said is held.
export function claimableSpiffsOf(spiffs, claims, opportunityId, heldPairs) {
    const claimed = new Set((Array.isArray(claims) ? claims : []).filter((c) => c?.opportunityId === opportunityId).map((c) => c.spiffId));
    const held = new Set(Array.isArray(heldPairs) ? heldPairs : []);
    return (Array.isArray(spiffs) ? spiffs : []).filter((s) => s && s.active && !claimed.has(s.id) && !held.has(heldPairKey(opportunityId, s.id)));
}
// ── Home's card (state §0.412; Jeff, 22 Dec: "two buttons at the bottom that say approved and rejected") ────────────────
// A member's claims as the card lists them, each list newest filed first (one with no readable date last): approved — a paid
// claim with them, for it was approved first — rejected, and waiting: every other one, so a status no rule knows is never hidden.
// By the day filed, all three: a claim stores no time it was rejected.
const filedAt = (c) => { const t = timeOf(c.claimedAt); return Number.isFinite(t) ? t : -Infinity; };
export function claimListsOf(claims) {
    const out = { waiting: [], approved: [], rejected: [] };
    const rows = (Array.isArray(claims) ? claims : []).filter((c) => c && typeof c === 'object');
    rows.sort((a, b) => { const x = filedAt(a), y = filedAt(b); return x === y ? 0 : y > x ? 1 : -1; });
    for (const c of rows) {
        const s = claimStatusOf(c.status);
        out[s === 'approved' || s === 'paid' ? 'approved' : s === 'rejected' ? 'rejected' : 'waiting'].push(c);
    }
    return out;
}

// Whether a deal's Closed Won save offers the window (Q5 A, M7): an Admin or a Manager any deal; a Sales Rep only her own, by
// owner id; any other role none — every press would be refused.
export function mayOfferClaim(opp, { role, me }) {
    if (CLAIM_READ_ALL.includes(role)) return true;
    if (role !== 'User') return false;
    return !!opp?.ownerId && typeof me === 'string' && !!me && opp.ownerId === me;
}
