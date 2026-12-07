// What Settings → Users reads of a member from Clerk (state §0.337, guide §18b168): MFA on or off and the day they
// joined this org, from clerk-mfa-status's answer, each found by the roster row's Clerk id.
//
// MFA was found by email (§0.59) — the first address Clerk lists for the person, which need not be the one the roster
// holds: a member whose first-listed address differed read "Unknown" ("Found by §0.337's map" (19)). The answer carries
// each member's Clerk id, as the row does once linked: a linked row is read by its id alone, an unlinked one (an
// invitation not yet accepted) by its email, as before.
//
// Joined is the membership's day (Jeff, 7 Dec: "Accepted the invite"): `joinedAt`, epoch ms, read as the member's own
// calendar day; a member Clerk gave none for, or no Clerk member, reads null — said "Unknown", never a guess. A row
// not yet linked is found by its email, as its MFA is (§0.337's review: it read MFA and "Unknown" side by side).

import { isoLocal } from '../../../utils/dateLocal.js';

/** Map(Clerk user id → { mfa, joinedAt, email }) from an answer mfaAnswerRead took; null for none. */
export function clerkMembersOf(mfaData) {
    if (!mfaData) return null;
    const m = new Map();
    const put = (u, mfa) => { if (u && u.userId) m.set(u.userId, { mfa, joinedAt: Number.isFinite(u.joinedAt) ? u.joinedAt : null, email: String(u.email || '').toLowerCase() }); };
    (mfaData.enrolledUsers || []).forEach(u => put(u, true));
    (mfaData.notEnrolled   || []).forEach(u => put(u, false));
    return m;
}

/** A member's MFA: true / false, or null when not known. A linked row by its Clerk id, an unlinked one by its email. */
export function mfaOfMember(u, byId, byEmail) {
    if (!byId || !byEmail || !u) return null;
    if (u.clerkUserId) return byId.get(u.clerkUserId)?.mfa ?? null;
    return byEmail.get(String(u.email || '').toLowerCase()) ?? null;
}

/** The day a member joined this org (yyyy-mm-dd, their own calendar), or null when not known. A linked row by its Clerk
 * id, an unlinked one by its email — the rule mfaOfMember reads. */
export function joinedOfMember(u, byId) {
    if (!u || !byId) return null;
    const email = String(u.email || '').toLowerCase();
    const entry = u.clerkUserId ? byId.get(u.clerkUserId)
        : (email ? [...byId.values()].find((c) => c.email === email) : null);
    const at = entry ? entry.joinedAt : null;
    return Number.isFinite(at) ? isoLocal(new Date(at)) : null;
}
