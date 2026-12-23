// coaching-notes.mjs — coaching notes addressed to a person, several people, or
// a team (state §0.82, handoff item 17).
//
// WHY ITS OWN TABLE. A note used to be a row in settings.extra.coachingNotes:
// one org-wide JSON blob that every Admin settings PUT rewrote, that a Manager
// could write only through a carve-out in the settings gate (§0.79), and that a
// rep could never see — the "rep" was a free-text name parsed from "rep: text",
// with no recipient, no read state and no delivery. Addressed, per-person
// content does not belong in an org-wide settings blob.
//
// Identity: authorId and every recipient id are users.id (usr_<uuid>);
// authorId is stamped from the caller, never taken from the payload. Visibility
// is decided in _coaching.mjs (pure, unit-tested) from the same rows the
// server reads — the client never filters.
//
// Methods:
//   GET               the notes the caller may see, newest first
//   POST              create (Admin | Manager). body: { id, text, date, recipientIds? | teamId? }
//                     (the one-time legacy import branch ran on dev and prod on 3 Sep 2026
//                     and is gone — §0.83; rows it wrote carry legacy:true)
//   PUT               { id, action:'read' } — the caller marks a note they can see as read: the one write here a
//                     Read-only member, a Dispatcher or a Technician may make (state §0.371)
//   DELETE ?id=       author or Admin
import { db } from '../../db/index.js';
import { coachingNotes, users, settings } from '../../db/schema.js';
import { eq, and, desc, sql } from 'drizzle-orm';
import { verifyAuth, requireRole, requireWrite } from './auth.mjs';
import { isRecordId, fitRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { serverErrorBody, writeAudit } from './_lib.mjs';
import { ownIdTaken } from './_lib.mjs';   // a create's taken id, this org's (state §0.261)
import { noteVisibleTo, canDeleteNote, audienceOf, isDay } from './_coaching.mjs';
import { checkLinks } from './_links.mjs';
import { isAppRole } from '../../src/utils/roles.js';

// A team note's team is an entry of THIS org's teams list (state §0.221 — Q10): the house link, read from every
// settings row of the org, refused 404 naming teamId.
const NOTE_TEAM = Object.freeze([{ key: 'teamId', kind: 'team' }]);

const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const reply = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });

/** The caller's roster row (id, role, team, first-day fields) — null when not in this org's roster. */
async function callerRow(clerkUserId, orgId, userRole) {
    const [row] = await db.select().from(users)
        .where(and(eq(users.clerkUserId, clerkUserId), eq(users.orgId, orgId)));
    if (!row) return null;
    // The role that authorizes is the verified one — since §0.163 this same row's role,
    // read by verifyAuth (and cached with the token for 30 s).
    return { ...row, role: userRole };
}

/** settings.extra.teams for the org — [{ id, name, managerId, repIds }] or []. */
async function teamsOf(orgId) {
    const [row] = await db.select({ extra: settings.extra }).from(settings)
        .where(eq(settings.orgId, orgId)).orderBy(desc(settings.updatedAt)).limit(1);
    const teams = row?.extra?.teams;
    return Array.isArray(teams) ? teams : [];
}

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return reply(auth.status || 401, { error: auth.error });
    const { userId, orgId, userRole } = auth;

    // "Mark read", the PUT's one action, is any member's (state §0.371; Jeff, 19 Dec: "Yes, mark read only"): it writes the
    // caller's own stamp and nothing else. A team note stood unread for good before a member whose role writes nothing.
    const markingRead = event.httpMethod === 'PUT' && isAppRole(userRole);
    const forbidden = markingRead ? null : requireWrite(auth, event, headers);
    if (forbidden) return forbidden;

    try {
        const me = await callerRow(userId, orgId, userRole);

        if (event.httpMethod === 'GET') {
            // An unresolvable caller sees nothing — noteVisibleTo refuses a null id (18b22).
            if (!me) return reply(200, { coachingNotes: [] });
            const [rows, teams] = await Promise.all([
                db.select().from(coachingNotes).where(eq(coachingNotes.orgId, orgId)).orderBy(desc(coachingNotes.createdAt)),
                teamsOf(orgId),
            ]);
            return reply(200, { coachingNotes: rows.filter(n => noteVisibleTo(n, me, teams)) });
        }

        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body || '{}');
            const forbiddenRole = requireRole(auth, ['Admin', 'Manager'], headers);
            if (forbiddenRole) return forbiddenRole;
            if (!me) return reply(403, { error: 'Your account is not in this organization\'s roster.' });

            if (!isRecordId(data?.id)) return reply(400, { error: 'id is required' });
            if (data.text != null && typeof data.text !== 'string') return reply(400, { error: 'The note must be text.' });
            const text = String(data.text ?? '').trim();
            if (!text) return reply(400, { error: 'The note is empty.' });
            if (!isDay(data.date)) return reply(400, { error: 'date must be yyyy-mm-dd (the author\'s local day)' });
            const audience = audienceOf(data);
            if (!audience.ok) return reply(400, { error: audience.error });

            // Recipients must be roster rows of THIS org; a team must exist in this org's settings.
            if (audience.recipientIds.length) {
                const rows = await db.select({ id: users.id }).from(users).where(eq(users.orgId, orgId));
                const known = new Set(rows.map(r => r.id));
                const unknown = audience.recipientIds.filter(id => !known.has(id));
                if (unknown.length) return reply(400, { error: `Unknown recipient${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}` });
            }
            if (audience.teamId) {
                const team = await checkLinks(NOTE_TEAM, { teamId: audience.teamId }, null, orgId);
                if (team.status) return reply(team.status, { error: team.error, field: team.field });
            }

            const values = {
                id:           data.id,
                orgId,
                authorId:     me.id,                                                    // server-stamped, never the payload
                authorName:   me.name,
                text,
                date:         data.date,
                recipientIds: audience.recipientIds,
                teamId:       audience.teamId,
                readBy:       {},
            };
            const misfit = fitRefusal(coachingNotes, values, headers);
            if (misfit) return misfit;
            // A taken id writes nothing and is answered 409 (state §0.261, the unknown-save rule's Part 6): it was a primary-key
            // 500. Held in THIS org — an earlier press of this create landed — it says code 'idInUse', read by the screen as landed.
            const [inserted] = await db.insert(coachingNotes).values(values).onConflictDoNothing({ target: coachingNotes.id }).returning();
            if (!inserted) return reply(409, { error: 'That note id is already in use.', ...(await ownIdTaken(coachingNotes, values.id, orgId) ? { code: 'idInUse' } : {}) });
            await writeAudit(orgId, {
                action: 'coaching_note.created', entityType: 'coaching_note', entityId: inserted.id,
                entityName: audience.teamId ? `team ${audience.teamId}` : `${audience.recipientIds.length} recipient(s)`,
                // Never the note's words (state §0.298): the audit log is every Manager's, and goes to the org's destinations; a
                // note to people is its author's, its recipients' and Admins' (§0.82).
                detail: null, userId,
            });
            return reply(201, { coachingNote: inserted });
        }

        if (event.httpMethod === 'PUT') {
            const data = JSON.parse(event.body || '{}');
            if (!isRecordId(data?.id) || data.action !== 'read') return reply(400, { error: 'id and action "read" are required' });
            if (!me) return reply(403, { error: 'Your account is not in this organization\'s roster.' });
            const [note] = await db.select().from(coachingNotes)
                .where(and(eq(coachingNotes.id, data.id), eq(coachingNotes.orgId, orgId)));
            if (!note) return reply(404, { error: 'Not found' });
            const teams = await teamsOf(orgId);
            if (!noteVisibleTo(note, me, teams)) return reply(404, { error: 'Not found' });   // not 403: do not confirm the note exists
            // The caller's own stamp, merged into the marks the row holds when the write lands (state §0.371): the map was
            // written whole from the read above, so of two members marking one note at once the first lost their mark.
            const at = new Date();
            const [updated] = await db.update(coachingNotes)
                .set({
                    readBy: sql`(case when jsonb_typeof(${coachingNotes.readBy}) = 'object' then ${coachingNotes.readBy} else '{}'::jsonb end) || jsonb_build_object(${me.id}::text, ${at.toISOString()}::text)`,
                    updatedAt: at,
                })
                .where(and(eq(coachingNotes.id, data.id), eq(coachingNotes.orgId, orgId))).returning();
            if (!updated) return reply(404, { error: 'Not found' });   // deleted since the read
            return reply(200, { coachingNote: updated });
        }

        if (event.httpMethod === 'DELETE') {
            const id = event.queryStringParameters?.id;
            if (!id) return reply(400, { error: 'id is required' });
            if (!me) return reply(403, { error: 'Your account is not in this organization\'s roster.' });
            const [note] = await db.select().from(coachingNotes)
                .where(and(eq(coachingNotes.id, id), eq(coachingNotes.orgId, orgId)));
            // Already gone (state §0.271): an earlier press landed though its answer was lost — said with code 'gone', which the
            // screen reads as done (landedBefore), never "not deleted" over a row that is gone.
            if (!note) return reply(404, { error: 'Not found', code: 'gone' });
            if (!canDeleteNote(note, me)) return reply(403, { error: 'Only the note\'s author or an Admin can delete it.' });
            await db.delete(coachingNotes).where(and(eq(coachingNotes.id, id), eq(coachingNotes.orgId, orgId)));
            await writeAudit(orgId, { action: 'coaching_note.deleted', entityType: 'coaching_note', entityId: id, entityName: null, detail: null, userId });
            return reply(200, { success: true });
        }

        return reply(405, { error: 'Method not allowed' });
    } catch (err) {
        console.error('coaching-notes error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'coaching-notes') };
    }
};
