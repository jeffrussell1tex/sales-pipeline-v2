/**
 * clerk-mfa-status.mjs
 * Returns real MFA enrollment data for the org by querying Clerk's Backend API.
 *
 * GET /.netlify/functions/clerk-mfa-status
 *   → { enrolled, total, notEnrolled: [{ userId, email, name, role, joinedAt }], enrolledUsers: [...], byRole: [...] }
 *     joinedAt: the day this org's Clerk membership began — the invitation accepted — in epoch ms, or null when Clerk
 *     gave none (state §0.337; Jeff, 7 Dec: "Accepted the invite"). The membership's, never the person's: a person in
 *     two orgs joined each on its own day, and nothing of their other org is read here.
 *
 * Admin-only. Uses CLERK_SECRET_KEY (already set in Netlify env).
 * Uses createClerkClient — same pattern as auth.mjs.
 */

import { createClerkClient } from '@clerk/backend';
import { verifyAuth, APP_ROLES } from './auth.mjs';
import { serverErrorBody, clerkAddressesOf } from './_lib.mjs';
import { db } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { eq } from 'drizzle-orm';

const HEADERS = {
    'Content-Type':                 'application/json',
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: HEADERS, body: '' };
    if (event.httpMethod !== 'GET')     return { statusCode: 405, headers: HEADERS, body: JSON.stringify({ error: 'Method not allowed' }) };

    // Auth — Admin only
    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers: HEADERS, body: JSON.stringify({ error: auth.error }) };
    if (auth.userRole !== 'Admin') return { statusCode: 403, headers: HEADERS, body: JSON.stringify({ error: 'Admin role required' }) };

    const { orgId } = auth;

    const clerkSecretKey = process.env.CLERK_SECRET_KEY;
    if (!clerkSecretKey) {
        return { statusCode: 500, headers: HEADERS, body: JSON.stringify({ error: 'CLERK_SECRET_KEY not configured' }) };
    }

    try {
        const clerk = createClerkClient({ secretKey: clerkSecretKey });

        // ── Fetch all org memberships ─────────────────────────────────────────
        // Clerk paginates at 100 per page — loop until we have all members.
        let allMembers = [];
        let offset = 0;
        const limit = 100;

        while (true) {
            const page = await clerk.organizations.getOrganizationMembershipList({
                organizationId: orgId,
                limit,
                offset,
            });

            const members = page.data || page;
            if (!members.length) break;
            allMembers = allMembers.concat(members);
            if (members.length < limit) break;
            offset += limit;
        }

        // ── Fetch full user records for each member ───────────────────────────
        // We need user.totpEnabled and user.twoFactorEnabled. The ROLE is not
        // Clerk's: it is the one on each person's row in this org's roster, the
        // role the server enforces (state §0.163).
        const readUsers = (list) => Promise.allSettled(list.map(async (m) => clerk.users.getUser(m.publicUserData?.userId || m.userId)));
        const userDetails = await readUsers(allMembers);
        // A record that did not read is asked for once more; one still unread is enrollment not known (state §0.417): left out, its
        // member was no member, and "4/4 enrolled" stood over five.
        const missed = userDetails.flatMap((r, i) => (r.status === 'fulfilled' ? [] : [i]));
        if (missed.length) (await readUsers(missed.map((i) => allMembers[i]))).forEach((r, n) => { userDetails[missed[n]] = r; });
        const unread = userDetails.filter((r) => r.status !== 'fulfilled').length;
        if (unread) {
            console.error(`clerk-mfa-status: ${unread} of ${allMembers.length} member records did not read`);
            return { statusCode: 502, headers: HEADERS, body: JSON.stringify({ error: `Clerk did not answer for ${unread} of ${allMembers.length} members, so who has MFA on is not known. Try again in a minute.` }) };
        }

        const roster = await db.select({ clerkUserId: users.clerkUserId, role: users.role })
            .from(users).where(eq(users.orgId, orgId));
        const roleIn = new Map(roster.filter(r => r.clerkUserId).map(r => [r.clerkUserId, r.role]));

        // ── Build enrollment data ─────────────────────────────────────────────
        const enrolled    = [];
        const notEnrolled = [];

        userDetails.forEach((result, idx) => {
            const user   = result.value;

            // Clerk exposes MFA state via user.twoFactorEnabled (boolean)
            // and user.totpEnabled for TOTP specifically.
            const hasMfa  = user.twoFactorEnabled === true || user.totpEnabled === true;
            const email   = clerkAddressesOf(user)[0] || '';
            // This org's role, never Clerk's user-level one (one value for every
            // org) and never the org membership role (org:admin / org:member —
            // who administers the Clerk organization, a different thing).
            const role    = roleIn.get(user.id) || 'User';
            const userId  = user.id;
            const name    = [user.firstName, user.lastName].filter(Boolean).join(' ') || email;
            // The day this org's membership began (state §0.337): the membership this user's record was read for.
            const joined  = allMembers[idx]?.createdAt;
            const joinedAt = Number.isFinite(joined) ? joined : null;

            const record = { userId, email, name, role, hasMfa, joinedAt };
            if (hasMfa) enrolled.push(record);
            else        notEnrolled.push(record);
        });

        const total        = enrolled.length + notEnrolled.length;
        const enrolledCount = enrolled.length;

        // ── Enrollment by role ────────────────────────────────────────────────
        const roleMap = {};
        [...enrolled, ...notEnrolled].forEach(u => {
            if (!roleMap[u.role]) roleMap[u.role] = { role: u.role, enrolled: 0, total: 0 };
            roleMap[u.role].total++;
            if (u.hasMfa) roleMap[u.role].enrolled++;
        });

        // Role display order
        const ROLE_ORDER = APP_ROLES;
        const byRole = Object.values(roleMap).sort((a, b) => {
            const ai = ROLE_ORDER.indexOf(a.role);
            const bi = ROLE_ORDER.indexOf(b.role);
            return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
        });

        return {
            statusCode: 200,
            headers: HEADERS,
            body: JSON.stringify({
                enrolled:     enrolledCount,
                total,
                notEnrolled:  notEnrolled.map(u => ({ userId: u.userId, email: u.email, name: u.name, role: u.role, joinedAt: u.joinedAt })),
                // Per-user enrollment for the roster surfaces (§0.59): an email
                // absent from BOTH lists is genuinely unknown (not a Clerk
                // member — e.g. a pending invite), and clients render it as
                // such rather than guessing a direction.
                enrolledUsers: enrolled.map(u => ({ userId: u.userId, email: u.email, name: u.name, role: u.role, joinedAt: u.joinedAt })),
                byRole,
            }),
        };

    } catch (err) {
        console.error('clerk-mfa-status error:', err.message);
        return { statusCode: 500, headers: HEADERS, body: serverErrorBody(err, 'clerk-mfa-status') };
    }
};
