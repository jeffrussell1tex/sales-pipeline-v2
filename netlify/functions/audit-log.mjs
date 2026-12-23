import { db } from '../../db/index.js';
import { auditLog, dispatchJobs, dispatchTechnicians } from '../../db/schema.js';
import { desc, and, eq, or, like, inArray, notInArray, sql } from 'drizzle-orm';
import { verifyAuth, requireRole } from './auth.mjs';
import { serverErrorBody, getCallerName, memberNamesOf } from './_lib.mjs';
import { SECURITY_PREFIXES, SECURITY_ACTIONS, NOT_SECURITY } from '../../src/utils/auditTrail.js';
import { streamAudit } from './_auditStream.mjs';
import { dispatchGate } from './_dispatchGate.mjs';
import { clientAuditKind, MANY_JOBS } from './_auditClientEntries.mjs';
import { fitText, charCount } from '../../src/utils/columnFit.js';
import { exportRecordRefusal, mayExport, exportEntryOf } from './_exportAudit.mjs';
import { randomUUID } from 'crypto';

// What a Dispatch entry is about: the job or the technician, by id in this org, named from its row (state §0.416). null: this org
// holds none — the entry named any id, and any name, of any record.
async function recordOf({ action, entityType, entityId }, orgId) {
    if (action === MANY_JOBS) return { id: 'BATCH', name: 'Mass schedule' };
    if (entityType === 'dispatch_technician') {
        const [t] = await db.select({ id: dispatchTechnicians.id, firstName: dispatchTechnicians.firstName, lastName: dispatchTechnicians.lastName })
            .from(dispatchTechnicians).where(and(eq(dispatchTechnicians.id, String(entityId)), eq(dispatchTechnicians.orgId, orgId)));
        return t ? { id: t.id, name: [t.firstName, t.lastName].filter(Boolean).join(' ') } : null;
    }
    const [j] = await db.select({ id: dispatchJobs.id, jobNumber: dispatchJobs.jobNumber, title: dispatchJobs.title })
        .from(dispatchJobs).where(and(eq(dispatchJobs.id, String(entityId)), eq(dispatchJobs.orgId, orgId)));
    return j ? { id: j.id, name: [j.jobNumber, j.title].filter(Boolean).join(' · ') } : null;   // as dispatch-jobs.mjs names it
}

// The entry's words, the screen's own: one line. They are the only record of the checks a dispatcher overrode, so a cut shows.
const WORDS_MAX = 2000;
const wordsOf = (detail) => {
    const said = typeof detail === 'string' ? detail.replace(/\s+/g, ' ').trim() : '';
    return charCount(said) > WORDS_MAX ? `${fitText(said, WORDS_MAX - 1)}…` : said || null;
};

// An entry stored with its actor's Clerk id and no name (every CRM delete until state §0.416): named from this org's own members
// as it is read. The stored row stands. A failed read leaves it with none (the screens say "A member"), and the log is still handed out.
async function withNames(orgId, entries) {
    if (!entries.some((e) => e.userId && !e.userName)) return entries;
    let names = new Map();
    try { names = new Map((await memberNamesOf(orgId)).filter((m) => m.clerkUserId && m.name).map((m) => [m.clerkUserId, m.name])); }
    catch (e) { console.warn('audit-log: the members were not read:', e.message); }
    return entries.map((e) => (e.userId && !e.userName && names.has(e.userId) ? { ...e, userName: names.get(e.userId) } : e));
}

export const handler = async (event) => {
    const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' };
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
    const { orgId, userId, userRole } = auth;

    // The audit log is the evidence trail for every other control in the app,
    // so it is append-only, its actor fields are server-derived, and it takes
    // only the app's own entries, each behind the gate of the work it records
    // (below; state §0.191).
    try {
        if (event.httpMethod === 'GET') {
            // Reading the org's activity trail is a privileged view.
            const denied = requireRole(auth, ['Admin', 'Manager'], headers);
            if (denied) return denied;
            // One record's own last entries (state §0.407 — a member's page): asked of the trail, never looked for in the newest 500.
            const entityId = event.queryStringParameters?.entityId;
            // The org's latest security events (Settings → Users → Security health): asked of the whole trail, as one record's are.
            const security = event.queryStringParameters?.security === 'true';
            // The rows older than one the screen holds (state §0.417): by that row of this org, its time compared as stored, the id
            // breaking a tie — a batch writes several rows in one millisecond. Never an offset: rows written meanwhile move nothing.
            const before = event.queryStringParameters?.before;
            let from = null;
            if (before) {
                [from] = await db.select({ id: auditLog.id, at: sql`${auditLog.timestamp}::text` }).from(auditLog)
                    .where(and(eq(auditLog.id, String(before)), eq(auditLog.orgId, orgId))).limit(1);
                if (!from) return { statusCode: 404, headers, body: JSON.stringify({ error: 'That event is not in this audit log. Reload the page.' }) };
            }
            const page = entityId ? 5 : security ? 8 : 500;
            const read = await db.select().from(auditLog).where(and(eq(auditLog.orgId, orgId),
                entityId ? eq(auditLog.entityId, String(entityId)) : undefined,
                security ? or(...SECURITY_PREFIXES.map((p) => like(auditLog.action, `${p}%`)), inArray(auditLog.action, SECURITY_ACTIONS)) : undefined,
                security ? notInArray(auditLog.action, NOT_SECURITY) : undefined,
                from ? sql`(${auditLog.timestamp}, ${auditLog.id}) < (${from.at}::timestamp, ${from.id})` : undefined))
                .orderBy(desc(auditLog.timestamp), desc(auditLog.id)).limit(page + 1);
            // One more is read than is handed out: whether older ones stand is known, never guessed from a full page.
            const more = read.length > page;
            const entries = await withNames(orgId, read.slice(0, page));
            // A note's words an entry kept until §0.298 are an Admin's: a note to people is not every Manager's (§0.82).
            const shown = userRole === 'Admin' ? entries : entries.map((e) => (e.entityType === 'coaching_note' ? { ...e, detail: null } : e));
            return { statusCode: 200, headers, body: JSON.stringify({ entries: shown, more }) };
        }
        // An export the browser builds, recorded before its file is saved (state §0.337, guide §18b168; _exportAudit.mjs):
        // the body names a kind, a format and a count of rows, each checked; the entry is built from them alone, by the
        // server, behind the gate of the screen that makes that export. The screen saves no file unless this answers 201.
        if (event.httpMethod === 'POST' && event.queryStringParameters?.export === 'true') {
            let body = null;
            try { body = JSON.parse(event.body || ''); } catch { /* not JSON — refused below, as any body that is no object */ }
            const refused = exportRecordRefusal(body);
            if (refused) return { statusCode: 400, headers, body: JSON.stringify(refused) };
            if (!mayExport(body.kind, userRole)) return { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden: insufficient role' }) };
            const callerName = await getCallerName(userId, orgId);
            const [recorded] = await db.insert(auditLog).values({ orgId,
                id:        'audit_' + randomUUID(),
                ...exportEntryOf(body),
                userId,
                userName:  callerName || null,
                timestamp: new Date(),
            }).returning();
            await streamAudit(orgId, recorded);
            return { statusCode: 201, headers, body: JSON.stringify({ entry: recorded }) };
        }
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body);
            if (!data.action || !data.entityType || !data.entityId) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: 'Missing required fields: action, entityType, entityId' }) };
            }
            // Only Dispatch's own entries (_auditClientEntries.mjs): what a screen knows and its
            // save does not say — the crew held, the checks overridden. Every other event
            // is the server's to write as the work happens: a member could post
            // "quote.approved" for their own quote (§0.156), or "user.role" — the actor
            // is the caller's, but the event is invented — so none is taken.
            const kind = clientAuditKind(data.action, data.entityType);
            if (!kind) {
                return { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden: only the app\'s own entries are recorded here; the server records the rest as the work happens' }) };
            }
            // The gate of the work the entry records: the Dispatch module's.
            const gate = await dispatchGate(auth, event, headers);
            if (gate.response) return gate.response;
            const about = await recordOf(data, orgId);
            if (!about) return { statusCode: 404, headers, body: JSON.stringify({ error: 'That record was not found, so nothing was recorded.' }) };
            // Actor, time and the row's own id are derived server-side and the client's values are
            // ignored. Previously these were taken straight from the request body
            // (App.jsx sends a display name as userId), which let any authenticated
            // member forge entries attributing arbitrary actions to another user at
            // an arbitrary timestamp — and a log anyone can write to is not evidence.
            const callerName = await getCallerName(userId, orgId);
            const [inserted] = await db.insert(auditLog).values({ orgId,
                id:         'audit_' + randomUUID(),
                action:     data.action,
                entityType: data.entityType,
                entityId:   about.id,
                entityName: about.name || null,
                detail:     wordsOf(data.detail),
                userId,
                userName:   callerName || null,
                timestamp:  new Date(),
            }).returning();
            await streamAudit(orgId, inserted);   // state §0.87
            return { statusCode: 201, headers, body: JSON.stringify({ entry: inserted }) };
        }
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    } catch (err) {
        console.error('Audit log error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'audit-log') };
    }
};
