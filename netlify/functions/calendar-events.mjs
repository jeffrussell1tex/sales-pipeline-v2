// netlify/functions/calendar-events.mjs
// Fetches Google Calendar (and eventually Outlook/Yahoo) events for the requesting user.
//
// Token resolution order:
//   1. User's personal connection in user_calendar_connections (scoped to userId + orgId)
//   2. Org-wide connection in org_calendar_connections (scoped to orgId)
//   3. Neither → returns { connected: false } so the UI can prompt the user to connect
//
// The answer: { events, connected } — and, when a connection could not be read (state §0.421), `failed`: each one's
// { provider, scope, reconnect }, never its address or the provider's words, with `read`, how many were. The events of the
// others are handed all the same; the screens say which are missing (src/utils/calendarReads.js).
//
// Query parameters:
//   timeMin    — ISO 8601 start of range (defaults to start of today)
//   timeMax    — ISO 8601 end of range (defaults to 7 days from now)
//   calScope   — 'user' | 'org' | 'all' (default: 'all' — merges both sources)

import { db } from '../../db/index.js';
import { userCalendarConnections, orgCalendarConnections } from '../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { verifyAuth } from './auth.mjs';
import { decrypt } from './crypto.mjs';
import { serverErrorBody } from './_lib.mjs';
import { faultOf, codeIn } from './_faults.mjs';

const headers = {
    'Access-Control-Allow-Origin': '*',
    'Content-Type': 'application/json',
};

// ── Token exchange helpers ────────────────────────────────────────────────────

// One provider that never answers no longer takes the whole answer with it (state §0.421).
const READ_MS = 8_000;
// The provider no longer takes this connection — its access withdrawn, or expired: only connecting again helps.
class ConnectionRefused extends Error {}
// The words each provider uses for it: the token's, then the calendar's own (a member who left its permission unticked). The
// log has the answer's status and code (faultOf, state §0.449).
const refreshRefused = (name, status, body) => Object.assign(new (/invalid_grant|interaction_required|consent_required/.test(body) ? ConnectionRefused : Error)(`${name} token refresh failed`), { status, code: codeIn(body) });
const NO_PERMISSION = /insufficientPermissions|insufficient authentication scopes|ACCESS_TOKEN_SCOPE_INSUFFICIENT|ErrorAccessDenied/i;
const eventsRefused = (name, status, body) => Object.assign(new (status === 401 || (status === 403 && NO_PERMISSION.test(body)) ? ConnectionRefused : Error)(`${name} Calendar API error`), { status, code: codeIn(body) });

async function getGoogleAccessToken(refreshToken) {
    const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id:     process.env.GOOGLE_CLIENT_ID,
            client_secret: process.env.GOOGLE_CLIENT_SECRET,
            refresh_token: refreshToken,
            grant_type:    'refresh_token',
        }),
        signal: AbortSignal.timeout(READ_MS),
    });
    if (!res.ok) {
        const body = await res.text();
        throw refreshRefused('Google', res.status, body);
    }
    const data = await res.json();
    return data.access_token;
}

async function getOutlookAccessToken(refreshToken) {
    const res = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
            client_id:     process.env.MICROSOFT_CLIENT_ID,
            client_secret: process.env.MICROSOFT_CLIENT_SECRET,
            refresh_token: refreshToken,
            grant_type:    'refresh_token',
            scope:         'https://graph.microsoft.com/Calendars.Read',
        }),
        signal: AbortSignal.timeout(READ_MS),
    });
    if (!res.ok) {
        const body = await res.text();
        throw refreshRefused('Outlook', res.status, body);
    }
    const data = await res.json();
    return data.access_token;
}

// ── Event fetch helpers ───────────────────────────────────────────────────────

// An entry of a provider's answer that is an event (state §0.409): one that is none lost every event of its connection. An
// answer that is no list still throws below, so that connection alone fails and is logged — never read as an empty calendar.
const isEvent = (ev) => !!ev && typeof ev === 'object';

async function fetchGoogleEvents(accessToken, timeMin, timeMax, source) {
    const params = new URLSearchParams({
        timeMin,
        timeMax,
        singleEvents: 'true',
        orderBy:      'startTime',
        maxResults:   '100',
    });
    const res = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params}`,
        { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(READ_MS) }
    );
    if (!res.ok) {
        const body = await res.text();
        throw eventsRefused('Google', res.status, body);
    }
    const data = await res.json();
    return (data.items || []).filter(isEvent).map((ev) => ({
        id:           ev.id,
        summary:      ev.summary || '',
        start:        ev.start,
        end:          ev.end,
        location:     ev.location || null,
        attendeeCount: ev.attendees ? ev.attendees.length : 0,
        htmlLink:     ev.htmlLink || null,
        provider:     'google',
        source,       // 'user' | 'org' — for color-coding in the UI
    }));
}

async function fetchOutlookEvents(accessToken, timeMin, timeMax, source) {
    const params = new URLSearchParams({
        startDateTime: timeMin,
        endDateTime:   timeMax,
        $orderby:      'start/dateTime',
        $top:          '100',
        $select:       'id,subject,start,end,location,attendees,webLink',
    });
    const res = await fetch(
        `https://graph.microsoft.com/v1.0/me/calendarView?${params}`,
        { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(READ_MS) }
    );
    if (!res.ok) {
        const body = await res.text();
        throw eventsRefused('Outlook', res.status, body);
    }
    const data = await res.json();
    return (data.value || []).filter(isEvent).map((ev) => ({
        id:            ev.id,
        summary:       ev.subject || '',
        start:         { dateTime: ev.start?.dateTime, timeZone: ev.start?.timeZone },
        end:           { dateTime: ev.end?.dateTime,   timeZone: ev.end?.timeZone },
        location:      ev.location?.displayName || null,
        attendeeCount: ev.attendees ? ev.attendees.length : 0,
        htmlLink:      ev.webLink || null,
        provider:      'outlook',
        source,
    }));
}

// ── One connection ────────────────────────────────────────────────────────────

// Yahoo uses CalDAV — to be implemented in a future iteration: read by nothing yet, so no failure.
const READERS = {
    google:  async (token, ...range) => fetchGoogleEvents(await getGoogleAccessToken(token), ...range),
    outlook: async (token, ...range) => fetchOutlookEvents(await getOutlookAccessToken(token), ...range),
};

/** { events } of one connection, or { failed } — one that errors never fails the rest. */
async function readConnection(row, source, timeMin, timeMax) {
    const failed = (reconnect) => ({ failed: { provider: row.provider, scope: source, reconnect } });
    const read = Object.hasOwn(READERS, row.provider) ? READERS[row.provider] : null;
    if (!read) return { events: [] };
    const refreshToken = decrypt(row.encryptedRefreshToken);
    if (!refreshToken) { console.error(`The stored ${row.provider} ${source} connection ${row.id} cannot be read`); return failed(true); }
    try { return { events: await read(refreshToken, timeMin, timeMax, source) }; }
    catch (err) {
        console.error(`Failed to fetch ${row.provider} ${source} events for connection ${row.id}:`, faultOf(err));
        return failed(err instanceof ConnectionRefused);
    }
}

// ── Main handler ──────────────────────────────────────────────────────────────

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
    if (event.httpMethod !== 'GET') {
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    }

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
    const { userId, orgId } = auth;

    // Parse time range
    const now = new Date();
    const defaultStart = new Date(now); defaultStart.setHours(0, 0, 0, 0);
    const defaultEnd   = new Date(defaultStart); defaultEnd.setDate(defaultStart.getDate() + 7);

    const timeMin  = event.queryStringParameters?.timeMin  || defaultStart.toISOString();
    const timeMax  = event.queryStringParameters?.timeMax  || defaultEnd.toISOString();
    const calScope = event.queryStringParameters?.calScope || 'all';

    try {
        // The member's own first: an event on both is shown as theirs (the de-duplication below keeps the first).
        const asked = [];

        // ── 1. Personal connections ───────────────────────────────────────────
        if (calScope === 'user' || calScope === 'all') {
            const userRows = await db
                .select()
                .from(userCalendarConnections)
                .where(
                    and(
                        eq(userCalendarConnections.userId, userId),
                        eq(userCalendarConnections.orgId, orgId)
                    )
                );
            asked.push(...userRows.map((row) => [row, 'user']));
        }

        // ── 2. Org connections ────────────────────────────────────────────────
        if (calScope === 'org' || calScope === 'all') {
            const orgRows = await db
                .select()
                .from(orgCalendarConnections)
                .where(eq(orgCalendarConnections.orgId, orgId));
            asked.push(...orgRows.map((row) => [row, 'org']));
        }

        const answers = await Promise.all(asked.map(([row, source]) => readConnection(row, source, timeMin, timeMax)));
        const allEvents = answers.flatMap((a) => a.events || []);
        const failed = answers.flatMap((a) => a.failed || []);

        // ── 3. No connections at all ──────────────────────────────────────────
        if (asked.length === 0) {
            const userRows = await db
                .select({ id: userCalendarConnections.id })
                .from(userCalendarConnections)
                .where(
                    and(
                        eq(userCalendarConnections.userId, userId),
                        eq(userCalendarConnections.orgId, orgId)
                    )
                );
            const orgRows = await db
                .select({ id: orgCalendarConnections.id })
                .from(orgCalendarConnections)
                .where(eq(orgCalendarConnections.orgId, orgId));

            if (userRows.length === 0 && orgRows.length === 0) {
                return {
                    statusCode: 200,
                    headers,
                    body: JSON.stringify({ events: [], connected: false }),
                };
            }
        }

        // De-duplicate by event id (same event may appear from both user + org calendar)
        const seen = new Set();
        const dedupedEvents = allEvents.filter((ev) => {
            if (seen.has(ev.id)) return false;
            seen.add(ev.id);
            return true;
        });

        // Sort chronologically
        dedupedEvents.sort((a, b) => {
            const aTime = a.start?.dateTime || a.start?.date || '';
            const bTime = b.start?.dateTime || b.start?.date || '';
            return aTime.localeCompare(bTime);
        });

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({ events: dedupedEvents, connected: true, ...(failed.length && { failed, read: answers.length - failed.length }) }),
        };

    } catch (err) {
        return { statusCode: 500, headers, body: await serverErrorBody(err, 'calendar-events') };
    }
};
