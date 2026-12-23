// users-sync.mjs — Admin tool: reconcile the local users roster against Clerk.
//
// Clerk is the source of truth for who is in the org. This endpoint pulls the
// full org membership list and:
//   • CREATES a users row for any Clerk member missing from the DB — a name a
//     member already has is numbered, "Pat Smith (2)" (state §0.196)
//   • UPDATES existing rows conservatively (safe defaults):
//       - role: NEVER changed. The role is the row's, per org — what the server
//         enforces (state §0.163) — and only an Admin changes it (user-role).
//         A NEW row is a rep: an Admin is running this sync, so the org has
//         one, and only an Admin grants more. Clerk's user-level role is one
//         value for every org a person is in and is not read here at all.
//       - name: NOT synced — a Clerk name change is reported as nameDrift, for
//         the reason in the note at the update below
//       - team, territory: NEVER (state §0.222, §0.406) — Clerk's user-level
//         metadata is one value for every org a person is in
//       - quota, profile prefs, and all other DB-only fields: left untouched
//   • REPORTS db rows whose email is not in Clerk (departed/stale) — never
//     deletes or deactivates them (manual action only).
//
// Matching is by email (case-insensitive), consistent with the rest of
// users.mjs. Admin-gated. Returns a summary; writes one audit row.

import { db } from '../../db/index.js';
import { users, auditLog } from '../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { verifyAuth, requireRole } from './auth.mjs';
import { serverErrorBody, invalidateRoster, isOpenInvitationRow, clerkAddressesOf } from './_lib.mjs';
import { streamAudit } from './_auditStream.mjs';
import { randomUUID } from 'crypto';
// One name per member of an org (state §0.196).
import { firstFreeName, numbered } from '../../src/utils/memberName.js';
import { erasedAddresses } from './_memberAddress.mjs';   // no member at a completed erasure's address (state §0.406)

const newUserId = () => 'usr_' + randomUUID();

const CORS = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: CORS, body: '' };
    if (event.httpMethod !== 'POST') {
        return { statusCode: 405, headers: CORS, body: JSON.stringify({ error: 'Method not allowed' }) };
    }

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers: CORS, body: JSON.stringify({ error: auth.error }) };

    const { userId, orgId, userRole } = auth;

    // Admin only — this reconciles the whole roster.
    const forbidden = requireRole(auth, ['Admin'], CORS);
    if (forbidden) return forbidden;

    try {
        const { createClerkClient } = await import('@clerk/backend');
        const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

        // 1. Fetch all Clerk org members (paginated at 100).
        let allMembers = [];
        let offset = 0;
        const limit = 100;
        while (true) {
            const page = await clerk.organizations.getOrganizationMembershipList({ organizationId: orgId, limit, offset });
            const members = page.data || page;
            if (!members.length) break;
            allMembers = allMembers.concat(members);
            if (members.length < limit) break;
            offset += limit;
        }

        // 2. Resolve full user detail for each member (email and name live on the user).
        const readMember = (m) => clerk.users.getUser(m.publicUserData?.userId || m.userId);
        const detail = await Promise.allSettled(allMembers.map(readMember));
        // Asked for all at once, Clerk may refuse some for asking too fast: those are asked once more, one after another
        // (state §0.421).
        for (let i = 0; i < detail.length; i++) {
            if (detail[i].status !== 'fulfilled') [detail[i]] = await Promise.allSettled([readMember(allMembers[i])]);
        }
        const unread = detail.filter((d) => d.status !== 'fulfilled').length;

        // 3. Load current DB roster once. Index by Clerk id AND by email --
        //    the Clerk link is the reliable key once it exists, and email is
        //    only the fallback for a row that has not been linked yet. Matching
        //    on email alone meant a user who changed their email address in
        //    Clerk looked like a departure plus a new hire.
        const dbRows = await db.select().from(users).where(eq(users.orgId, orgId));
        const dbByEmail = new Map();
        const dbByClerkId = new Map();
        for (const r of dbRows) {
            if (r.email) dbByEmail.set(r.email.toLowerCase(), r);
            if (r.clerkUserId) dbByClerkId.set(r.clerkUserId, r);
        }
        // One name per member of an org (state §0.196): a new member whose name a
        // member here already has is numbered, "Pat Smith (2)" — nobody can be
        // asked mid-sync. Kept current through the run, a dry run included.
        const named = dbRows.map((r) => ({ id: r.id, name: r.name }));
        const erased = await erasedAddresses(orgId);

        // Dry run (?check=true): compute exactly the same reconciliation but write
        // nothing. Lets the Users screen show "N users out of sync" on load, so
        // drift is visible rather than discovered by chance.
        const dryRun = (event.queryStringParameters || {}).check === 'true';

        const summary = { created: [], updated: [], unchanged: [], skipped: [], nameDrift: [], dryRun };
        const clerkEmails = new Set();

        for (let i = 0; i < detail.length; i++) {
            const result = detail[i];
            const member = allMembers[i];
            if (result.status !== 'fulfilled') {
                summary.skipped.push({ reason: 'clerk fetch failed', memberId: member?.id || null });
                continue;
            }
            const cu = result.value;
            const clerkUserId = cu.id;
            const addresses = clerkAddressesOf(cu), email = addresses[0];
            if (!email) { summary.skipped.push({ reason: 'no email', clerkUserId }); continue; }
            for (const a of addresses) clerkEmails.add(a);

            const name = [cu.firstName, cu.lastName].filter(Boolean).join(' ') || email.split('@')[0];
            // ROLE: a new row is a rep, and an existing row's role is never
            // touched (state §0.163). The role used to be mirrored from Clerk's
            // user-level publicMetadata — one value for every org a person is in —
            // which is how a role set in one org overwrote the row in the next.
            const existing = dbByClerkId.get(clerkUserId) || addresses.map((a) => dbByEmail.get(a)).find((r) => r && !r.clerkUserId) || dbByEmail.get(email);
            // An invitation is accepted by its person's first load (users.mjs GET ?me), which links the row and turns it on.
            // Linked here it stayed off, and they were refused as turned off before that load could run (state §0.406).
            if (existing && isOpenInvitationRow(existing)) { summary.unchanged.push({ email, nameDrift: false }); continue; }
            const role = 'User';
            // No team from Clerk (state §0.222 — J2, Jeff, 2 Nov: "Stop it"), and no territory (§0.406): the user's metadata is
            // one value for every org a person is in. Both are set in this org.

            if (!existing) {
                if (erased.has(email)) { summary.skipped.push({ reason: 'erased address', email }); continue; }
                // CREATE — new roster row from Clerk. The id is ours; the Clerk
                // identity goes in its own column.
                const rowId = newUserId();
                const rowName = firstFreeName(named, numbered(name)) || rowId;
                if (!dryRun) {
                    await db.insert(users).values({
                        id:          rowId,
                        clerkUserId,
                        orgId,
                        name:        rowName,
                        email,
                        role,
                        active:      true,
                        profile:     { status: 'Active', userType: role },
                        updatedAt:   new Date(),
                    }).onConflictDoNothing();
                }
                named.push({ id: rowId, name: rowName });
                summary.created.push({ email, name: rowName, role });
                continue;
            }

            // UPDATE — safe-default reconciliation on an existing row.
            const patch = {};
            // role: never — the row's role is this org's (state §0.163).
            // email: follow Clerk once the row is linked by identity rather than
            // by address, so an address change is an update and not a departure.
            if (existing.email !== email) {
                // Held already but for its capitals: never asked again. One another member here holds is left (state §0.406): the
                // write failed the whole sync.
                const other = existing.email?.toLowerCase() !== email && dbByEmail.get(email);
                if (erased.has(email) && existing.email?.toLowerCase() !== email) summary.skipped.push({ reason: 'erased address change', email, name: existing.name });
                else if (other) summary.skipped.push({ reason: 'taken address change', email, name: existing.name });
                else patch.email = email;
            }
            // Link an unlinked row. The id is NOT touched -- that rewrite is the
            // defect this batch removes.
            if (!existing.clerkUserId) patch.clerkUserId = clerkUserId;

            // NAME IS DELIBERATELY NOT SYNCED, and this is a behaviour change.
            //
            // It used to read:  if (name && existing.name !== name) patch.name = name;
            //
            // Ownership columns across the CRM store the display NAME, so
            // rewriting users.name detaches every record that user owns -- their
            // deals vanish from their own pipeline and the server refuses their
            // deletes with a 403 that reads exactly like the gate working. An
            // Admin pressing "Sync from Clerk" fired that for every member whose
            // Clerk name differed by so much as a middle initial.
            //
            // Name sync returns in the phase that moves ownership onto ids, where
            // renaming a user is a display change and nothing more. Until then a
            // Clerk name change is REPORTED, not applied.
            // A name numbered here because another member had it, "Pat Smith (2)", is no drift (state §0.406).
            const nameDrift = !numbered(name).includes(existing.name)
                ? { email, dbName: existing.name, clerkName: name }
                : null;
            if (nameDrift) summary.nameDrift.push(nameDrift);

            if (Object.keys(patch).length === 0) {
                summary.unchanged.push({ email, nameDrift: !!nameDrift });
                continue;
            }
            patch.updatedAt = new Date();
            if (!dryRun) {
                await db.update(users).set(patch).where(and(eq(users.id, existing.id), eq(users.orgId, orgId)));
            }
            summary.updated.push({ email, changed: Object.keys(patch).filter((k) => k !== 'updatedAt') });
        }

        // 3b. The roster cache in _lib.mjs is 30s and keyed by org. This endpoint
        //     creates rows and renames nothing else does, so a sync followed
        //     immediately by an assignment could resolve against the pre-sync
        //     roster and stamp NULL — an unassigned record, editable org-wide.
        if (!dryRun && (summary.created.length || summary.updated.length)) invalidateRoster(orgId);

        // 4. Report DB rows not present in Clerk — never auto-remove. A row that
        //    is linked by clerkUserId counts as present even if its stored email
        //    is stale, which is the case email-only matching got wrong.
        const clerkIds = new Set(allMembers.map((m) => m.publicUserData?.userId || m.userId).filter(Boolean));
        const dbOnly = dbRows
            .filter((r) => !(r.clerkUserId && clerkIds.has(r.clerkUserId)))
            .filter((r) => r.email && !clerkEmails.has(r.email.toLowerCase()))
            // With a member unread their address is not known, and a row not linked yet may be theirs (state §0.421): it is
            // not said to be missing from Clerk. A linked row's id is in the list of members, read or not.
            .filter((r) => !unread || r.clerkUserId)
            // An invitation not yet accepted is not drift: its person has not
            // joined, so Clerk has no member for it yet (state §0.165).
            .filter((r) => !isOpenInvitationRow(r))
            .map((r) => ({ id: r.id, name: r.name, email: r.email }));

        // 5. Audit (best-effort). A dry run changes nothing, so it must not
        // write an audit row claiming a sync happened.
        if (!dryRun) try {
            const [row] = await db.insert(auditLog).values({
                id:         'audit_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
                orgId,
                action:     'users.synced',
                entityType: 'user',
                entityId:   'ALL',
                entityName: `Clerk sync: +${summary.created.length} / ~${summary.updated.length}`,
                userId,
                userName:   null,
                timestamp:  new Date(),
            }).returning();
            await streamAudit(orgId, row);   // state §0.87
        } catch (e) { console.warn('users-sync audit failed:', e.message); }

        return {
            statusCode: 200,
            headers: CORS,
            body: JSON.stringify({
                success: true,
                counts: {
                    clerkMembers: allMembers.length,   // the members, not their addresses (state §0.421)
                    unread,                            // members Clerk did not hand over: nothing done or said about them
                    created:      summary.created.length,
                    updated:      summary.updated.length,
                    unchanged:    summary.unchanged.length,
                    skipped:      summary.skipped.length,
                    nameDrift:    summary.nameDrift.length,
                    dbOnly:       dbOnly.length,
                },
                created:   summary.created,
                updated:   summary.updated,
                skipped:   summary.skipped,
                nameDrift: summary.nameDrift,  // reported, never applied — see the note above
                dbOnly,    // rows in Accelerep not found in Clerk — review manually
            }),
        };
    } catch (err) {
        console.error('users-sync error:', err.message);
        return { statusCode: 500, headers: CORS, body: serverErrorBody(err, 'users-sync') };
    }
};
