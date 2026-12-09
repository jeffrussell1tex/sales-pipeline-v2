// exportSchedule.js — a workspace's export schedule, one rule for the server and the screen (state §0.342; OPEN_ITEMS §1
// item 7.4 part 4e; Jeff, 8 Dec: "Picked Admins", "Stored, emailed link", "Like Backups", "Next slot after save",
// "It stops", "7 days", "Accept all").
//
// A schedule runs Daily, Weekly on a picked weekday, or Monthly on a day from 1 to 28, at a time of day in UTC; its file
// is stored and the Admins it names (by app id, each checked again at every run) are emailed a link to Settings → Data.
// It first runs at its next slot strictly after the save that turned it on or moved its time (`activeSince`), never at
// once; a run missed while the job was down runs once, late — only the latest missed slot. Its maker is the Admin who
// made it or last took it over: once they are no longer an active Admin it stops at its next run, until another Admin
// saves it (taking it over) or they save it themselves once an Admin again.
//
// Pure: no React, no db, no fetch and no clock of its own — every instant is handed in. Read by:
//   export-schedules.mjs   scheduleSaveDecided (what a save may write), readExportCadence (the GET's notes),
//                          makerOf / makerStanding (the GET's labels)
//   _exportRun.mjs and the job   readExportCadence, exportDueSlot, exportSlotDue, recipientStanding, makerOf,
//                          makerStanding, exportRunRefusal
//   ExportDetail.jsx       the lists, exportScheduleChanges, scheduleSaveDecided's refusal before a send,
//                          scheduleStateOf, nextExportSlot, exportWhenWords
//
// Every slot is built from the UTC day and its UTC weekday (backupSchedule.js's primitives, shared — not copied), so no
// clock change anywhere moves it; an instant as text must name its zone, or it is never read.
import { WEEKDAYS } from './reportDelivery.js';
import { emailOrNull } from './orgIdentity.js';
import { charCount, COLUMN_MAX } from './columnFit.js';
import { isTime, isWeekday, instantOf, utcMidnightOf, backupWhen } from './backupSchedule.js';

export { WEEKDAYS };
export const EXPORT_SCOPES = Object.freeze(['accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'leads']);
export const RUN_FORMATS = Object.freeze(['CSV', 'JSON']);
export const EXPORT_FREQUENCIES = Object.freeze(['Daily', 'Weekly', 'Monthly']);
export const MONTH_DAY_MAX = 28;
export const EXPORT_DESTINATIONS = Object.freeze(['email']);
export const CADENCE_FIELDS = Object.freeze(['frequency', 'weekday', 'dayOfMonth', 'timeUtc']);
/** What an Edit may send. `enabled` travels only in the `{ id, enabled }` body (Pause / Enable). */
export const EXPORT_SCHEDULE_FIELDS = Object.freeze(['name', 'scope', 'format', 'destination', ...CADENCE_FIELDS, 'recipientIds']);
/** The server's own: no body may name one (a 400 naming it, nothing written). */
export const EXPORT_SERVER_FIELDS = Object.freeze([
    'status', 'lastError', 'lastRunAt', 'lastSize', 'lastSlotAt', 'activeSince', 'failureKind', 'createdBy', 'cadence',
    'orgId', 'createdAt', 'updatedAt',
]);
const RUN_SET_FIELDS = Object.freeze(['status', 'lastError', 'lastRunAt', 'lastSize', 'lastSlotAt', 'failureKind']);
export const FAILURE_KINDS = Object.freeze(['maker', 'recipients', 'setup', 'run', 'mail']);
export const MAX_RECIPIENTS = 10;      // Jeff, 8 Dec: "Accept all" (1)
export const EXPORT_FILE_DAYS = 7;     // Jeff: "7 days"
export const EXPORT_RUN_EVERY_MIN = 15; // the job's tick (netlify.toml, jobHealth.js) — the words and the picker's step read it
export const EXPORT_RUN_STALE_MS = 15 * 60e3;
export const NEW_EXPORT_SCHEDULE = Object.freeze({
    scope: 'accounts', format: 'CSV', destination: 'email', frequency: 'Weekly', weekday: 1, dayOfMonth: null, timeUtc: '06:00',
});
export const HELD_CADENCE_WORDS = 'Saved before exports ran on a schedule — pick when it runs.';

const NAME_MAX = COLUMN_MAX['export_schedules.name'];
const DAY_MS = 24 * 3600e3;
const has = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const isObject = (v) => v != null && typeof v === 'object' && !Array.isArray(v);
const isMonthDay = (v) => Number.isInteger(v) && v >= 1 && v <= MONTH_DAY_MAX;
const shown = (v) => (v == null ? 'none' : typeof v === 'string' ? `"${v.replace(/\n/g, '\\n').slice(0, 60)}"` : typeof v === 'number' ? String(v) : `a ${Array.isArray(v) ? 'list' : typeof v}`);
const orList = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} or ${list[list.length - 1]}`);

// ── READING A STORED CADENCE ─────────────────────────────────────────────────

// Every field of a row's cadence that cannot be read, in order, each with its field and its words. A field the
// frequency does not use is never asked.
function cadenceFaults(row) {
    const r = row || {};
    const faults = [];
    const freq = r.frequency;
    if (!EXPORT_FREQUENCIES.includes(freq)) {
        faults.push({ field: 'frequency', words: freq == null ? 'Frequency: none picked' : `Frequency: ${shown(freq)} (not ${orList(EXPORT_FREQUENCIES)})` });
    } else if (freq === 'Weekly' && r.weekday == null) {
        faults.push({ field: 'weekday', words: 'Weekly has no day picked' });
    } else if (freq === 'Weekly' && !isWeekday(r.weekday)) {
        faults.push({ field: 'weekday', words: `Weekly's day: ${shown(r.weekday)} (not a day of the week)` });
    } else if (freq === 'Monthly' && r.dayOfMonth == null) {
        faults.push({ field: 'dayOfMonth', words: 'Monthly has no day picked' });
    } else if (freq === 'Monthly' && !isMonthDay(r.dayOfMonth)) {
        faults.push({ field: 'dayOfMonth', words: `Monthly's day: ${shown(r.dayOfMonth)} (not a day from 1 to ${MONTH_DAY_MAX})` });
    }
    if (!isTime(r.timeUtc)) faults.push({ field: 'timeUtc', words: `Time of day: ${shown(r.timeUtc)} (not a time from 00:00 to 23:59)` });
    return faults;
}

const isHeld = (r) => r != null && CADENCE_FIELDS.every((k) => r[k] == null) && typeof r.cadence === 'string' && r.cadence.trim() !== '';
const heldWords = (r) => `Saved before exports ran on a schedule (${shown(r.cadence)}) — pick when it runs.`;

/**
 * A stored row's cadence as the job reads it — never a fallback: a value it cannot read is no cadence, said in words.
 * @returns {{ cadence: {frequency, weekday, dayOfMonth, timeUtc}|null, held: boolean, notes: string[] }}
 *   held: the row was saved before exports ran on a schedule (its free-text cadence only)
 */
export function readExportCadence(row) {
    if (row == null || CADENCE_FIELDS.every((k) => row[k] == null)) {
        if (isHeld(row)) return { cadence: null, held: true, notes: [heldWords(row)] };
        return { cadence: null, held: false, notes: ['No time is picked — pick when it runs.'] };
    }
    const faults = cadenceFaults(row);
    if (faults.length) return { cadence: null, held: false, notes: faults.map((f) => `${f.words} — pick when it runs.`) };
    return {
        cadence: {
            frequency: row.frequency,
            weekday: row.frequency === 'Weekly' ? row.weekday : null,
            dayOfMonth: row.frequency === 'Monthly' ? row.dayOfMonth : null,
            timeUtc: row.timeUtc,
        },
        held: false,
        notes: [],
    };
}

/** The server's words for a cadence (export_schedules.cadence, varchar(100)): "Weekly · Mondays 06:00 UTC". */
export function exportCadenceWords(cadence) {
    if (!cadence || !EXPORT_FREQUENCIES.includes(cadence.frequency) || !isTime(cadence.timeUtc)) return null;
    if (cadence.frequency === 'Weekly') return isWeekday(cadence.weekday) ? `Weekly · ${WEEKDAYS[cadence.weekday]}s ${cadence.timeUtc} UTC` : null;
    if (cadence.frequency === 'Monthly') return isMonthDay(cadence.dayOfMonth) ? `Monthly · day ${cadence.dayOfMonth} · ${cadence.timeUtc} UTC` : null;
    return `Daily · ${cadence.timeUtc} UTC`;
}

// ── THE SLOTS ────────────────────────────────────────────────────────────────

const minutesOf = (timeUtc) => { const [hh, mm] = timeUtc.split(':').map(Number); return (hh * 60 + mm) * 60e3; };

// The cadence's slot in the period holding `t` (this UTC day, week or month) — at or before t, or after it.
function slotNear(c, t) {
    const dayStart = utcMidnightOf(new Date(t));
    const time = minutesOf(c.timeUtc);
    if (c.frequency === 'Weekly') {
        const today = new Date(dayStart).getUTCDay();
        return dayStart - ((today - c.weekday + 7) % 7) * DAY_MS + time;
    }
    if (c.frequency === 'Monthly') {
        const d = new Date(dayStart);
        return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), c.dayOfMonth) + time;
    }
    return dayStart + time;
}

// One period back or forward from a slot of the cadence (Date.UTC rolls a month of -1 or 12 into the next year).
function stepped(c, slot, by) {
    if (c.frequency === 'Monthly') {
        const d = new Date(slot);
        return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + by, c.dayOfMonth, d.getUTCHours(), d.getUTCMinutes());
    }
    return slot + by * (c.frequency === 'Weekly' ? 7 : 1) * DAY_MS;
}

const readCadence = (c) => (c && readExportCadence(c).cadence) || null;

/**
 * The latest slot at or before `now`, in UTC.
 * @param {object|null} cadence  readExportCadence's cadence (a row is read through it again)
 * @param {Date|string} now      an instant (text must name its zone)
 * @returns {Date|null}  null for no cadence or a `now` it cannot read
 */
export function exportDueSlot(cadence, now) {
    const c = readCadence(cadence);
    const at = instantOf(now);
    if (!c || !at) return null;
    const t = at.getTime();
    let slot = slotNear(c, t);
    if (slot > t) slot = stepped(c, slot, -1);
    return new Date(slot);
}

/**
 * Whether a slot is due ("Next slot after save", "At most once"): only a slot strictly after `activeSince`, and after
 * the schedule's last counted slot. A stamp it cannot read is not due — a doubt never sends; a schedule never turned
 * on (no activeSince) never runs by itself.
 */
export function exportSlotDue(slot, activeSince, lastSlotAt) {
    const s = instantOf(slot);
    const since = instantOf(activeSince);
    if (!s || !since || !(s.getTime() > since.getTime())) return false;
    if (lastSlotAt == null) return true;
    const last = instantOf(lastSlotAt);
    return !!last && last.getTime() < s.getTime();
}

/** The first slot strictly after `now` and strictly after `activeSince` (none given: after `now` alone). */
export function nextExportSlot(cadence, now, activeSince) {
    const c = readCadence(cadence);
    const at = instantOf(now);
    if (!c || !at) return null;
    const since = instantOf(activeSince);
    const t = Math.max(at.getTime(), since ? since.getTime() : -Infinity);
    let slot = slotNear(c, t);
    if (slot <= t) slot = stepped(c, slot, 1);
    return new Date(slot);
}

/**
 * A schedule's time in the member's words: its cadence (UTC), the next run in their zone, and the notes.
 * @returns {{ cadence: string|null, next: string|null, zone: string, notes: string[] }}  next null while paused or unreadable
 */
export function exportWhenWords(row, now, zone) {
    const read = readExportCadence(row);
    const z = backupWhen(now, zone) ? zone : 'UTC';
    const next = row?.enabled && read.cadence ? nextExportSlot(read.cadence, now, row.activeSince) : null;
    return { cadence: exportCadenceWords(read.cadence), next: next ? backupWhen(next, z) : null, zone: z, notes: read.notes };
}

// ── WHO A RUN REACHES ────────────────────────────────────────────────────────

/** null when the member is an active Admin of this workspace with an address that reaches them; else the words why. */
export function recipientStanding(member) {
    if (!member) return 'not a member of this workspace';
    if (member.active === false) return 'deactivated';
    if (member.role !== 'Admin') return 'not an Admin';
    if (!emailOrNull(member.email)) return 'has no email address that reaches them';
    return null;
}

/**
 * The schedule's maker among the org's roster: only a non-empty Clerk id matched to a member who has one — an empty
 * maker and a member with no login both read null, and null === null is never a match (CLAUDE.md's collision).
 */
export function makerOf(roster, createdBy) {
    if (typeof createdBy !== 'string' || createdBy === '') return null;
    return (roster || []).find((m) => m && m.clerkUserId === createdBy) || null;
}

/** null while the maker is an active Admin; else the words, said after their name ("Karen Smith, who made it, …"). */
export function makerStanding(member, createdBy) {
    if (typeof createdBy !== 'string' || createdBy === '') return 'has no maker on record';
    if (!member) return 'is no longer a member';
    if (member.active === false) return 'is deactivated';
    if (member.role !== 'Admin') return 'is no longer an Admin';
    return null;
}

/** What a run itself refuses, as stored: a scope, format or destination it cannot run. null when it can. */
export function exportRunRefusal(row) {
    const r = row || {};
    if (!EXPORT_SCOPES.includes(r.scope)) return { kind: 'setup', words: `Entity: ${shown(r.scope)} (not one of ${orList(EXPORT_SCOPES)}).` };
    const format = typeof r.format === 'string' ? r.format.toUpperCase() : r.format;
    if (!RUN_FORMATS.includes(format)) return { kind: 'setup', words: `Format: ${shown(r.format)} (not ${orList(RUN_FORMATS)}).` };
    if (!EXPORT_DESTINATIONS.includes(r.destination)) {
        return { kind: 'setup', words: `Destination: ${shown(r.destination)} (not offered for a schedule — edit it and pick Email).` };
    }
    return null;
}

// ── WHAT A SAVE MAY WRITE ────────────────────────────────────────────────────

const refused = (field, error) => ({ refusal: { status: 400, field, error } });
const sameIds = (a, b) => {
    const x = [...new Set(Array.isArray(a) ? a : [])].sort();
    const y = [...new Set(Array.isArray(b) ? b : [])].sort();
    return x.length === y.length && x.every((v, i) => v === y[i]);
};
const idsOf = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
const memberById = (roster, id) => (roster || []).find((m) => m && m.id === id) || null;
const nameOf = (m) => (m && typeof m.name === 'string' && m.name.trim()) || 'A member';

function serverFieldWords(k) {
    if (k === 'cadence') return 'The server words a schedule\'s cadence from Frequency, Day and Time, so a save may not name "cadence" — pick those instead.';
    if (RUN_SET_FIELDS.includes(k)) return `A schedule's "${k}" is set by its runs, so a save may not name it.`;
    return `A schedule's "${k}" is set by the server, so a save may not name it.`;
}

// A field named anew, checked and normalized: { value } or { field, error }.
function fieldChecked(k, v) {
    switch (k) {
        case 'name': {
            const n = typeof v === 'string' ? v.trim() : '';
            if (!n) return { field: k, error: 'Name: a schedule needs a name.' };
            if (charCount(n) > NAME_MAX) return { field: k, error: `Name: ${charCount(n)} characters (the most is ${NAME_MAX}).` };
            return { value: n };
        }
        case 'scope':
            return EXPORT_SCOPES.includes(v) ? { value: v } : { field: k, error: `Entity: ${shown(v)} (not one of ${orList(EXPORT_SCOPES)}).` };
        case 'format': {
            const f = typeof v === 'string' ? v.toUpperCase() : v;
            return RUN_FORMATS.includes(f) ? { value: f } : { field: k, error: `Format: ${shown(v)} (not ${orList(RUN_FORMATS)}).` };
        }
        case 'destination':
            return EXPORT_DESTINATIONS.includes(v) ? { value: v }
                : { field: k, error: `Destination: ${shown(v)} (not offered — a scheduled export is stored and its Admins emailed a link).` };
        case 'frequency':
            return EXPORT_FREQUENCIES.includes(v) ? { value: v } : { field: k, error: `Frequency: ${shown(v)} (not ${orList(EXPORT_FREQUENCIES)}).` };
        case 'weekday':
            return v === null || isWeekday(v) ? { value: v } : { field: k, error: `Day: ${shown(v)} (not a day of the week).` };
        case 'dayOfMonth':
            return v === null || isMonthDay(v) ? { value: v } : { field: k, error: `Day of the month: ${shown(v)} (not a day from 1 to ${MONTH_DAY_MAX}).` };
        case 'timeUtc':
            return isTime(v) ? { value: v } : { field: k, error: `Time of day: ${shown(v)} (not a time from 00:00 to 23:59).` };
        case 'recipientIds': {
            if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || x.trim() === '')) return { field: k, error: 'Send to: pick Admins from the list.' };
            const ids = [...new Set(v)];
            if (ids.length > MAX_RECIPIENTS) return { field: k, error: `Send to: pick at most ${MAX_RECIPIENTS} Admins.` };
            return { value: ids };
        }
        default:
            return { value: v };
    }
}

// The recipients a save names that were not on the stored list, each standing now — else the words naming them.
function newRecipientsRefusal(ids, storedIds, roster) {
    const held = new Set(idsOf(storedIds));
    const named = [];
    let missing = 0;
    for (const id of ids) {
        if (held.has(id)) continue;
        const m = memberById(roster, id);
        if (!m) { missing++; continue; }
        const why = recipientStanding(m);
        if (why) named.push(`${nameOf(m)} (${why})`);
    }
    if (missing) named.push(`${missing} pick${missing === 1 ? ' is not a member' : 's are not members'} of this workspace`);
    return named.length ? `Send to: ${named.join('; ')}.` : null;
}

// Whether a merged row can run: a readable cadence, Email, a scope and format the run takes, and ≥1 recipient standing.
// { ok } or { field, error } in the enable rule's words.
function runnable(merged, roster) {
    const read = readExportCadence(merged);
    if (!read.cadence) {
        if (read.held) return { field: 'frequency', error: 'Pick when it runs first — this schedule was saved before exports ran on a schedule.' };
        const f = cadenceFaults(merged)[0] || { field: 'frequency', words: 'No time is picked' };
        return { field: f.field, error: `Pick when it runs first — ${f.words}.` };
    }
    const setup = exportRunRefusal(merged);
    if (setup) {
        const field = !EXPORT_SCOPES.includes(merged.scope) ? 'scope' : !RUN_FORMATS.includes(String(merged.format).toUpperCase()) ? 'format' : 'destination';
        return { field, error: setup.words };
    }
    const ids = idsOf(merged.recipientIds);
    const standing = ids.filter((id) => recipientStanding(memberById(roster, id)) === null);
    if (!standing.length) {
        const whys = ids.map((id) => {
            const m = memberById(roster, id);
            return m ? `${nameOf(m)} (${recipientStanding(m)})` : 'a member no longer in this workspace';
        });
        return { field: 'recipientIds', error: whys.length ? `Pick an Admin to email — ${whys.join('; ')}.` : 'Pick an Admin to email.' };
    }
    return { ok: true };
}

/**
 * The endpoint's whole rule for a create (POST) or a save (PUT), pure.
 * @param {{ method: string, body: any, stored: object|null, caller: { clerkId: string }, roster: object[] }} a
 *   roster: this org's members read for the save — { id, clerkUserId, name, role, active, email }
 * @returns {{ refusal: {status, field, error} } | { values: object, activate: boolean, takeover: boolean, clears: string[] }}
 *   values: only what the save writes (a value as stored is never written); createdBy only on a takeover;
 *   activate: set active_since now; clears: the failure kinds this save resolves (the SQL clears only the kind it finds)
 */
export function scheduleSaveDecided({ method, body, stored, caller, roster }) {
    if (!isObject(body)) return refused('schedule', 'A schedule save must be a JSON object.');
    for (const k of EXPORT_SERVER_FIELDS) if (has(body, k)) return refused(k, serverFieldWords(k));
    const isCreate = method === 'POST';
    const before = isCreate ? null : (stored || {});
    if (has(body, 'enabled') && typeof body.enabled !== 'boolean') return refused('enabled', `Enabled: ${shown(body.enabled)} (not on or off).`);
    const namedKeys = EXPORT_SCHEDULE_FIELDS.filter((k) => has(body, k));
    if (!isCreate && has(body, 'enabled') && namedKeys.length) {
        return refused('enabled', 'Turn a schedule on or off with Pause / Enable — save its other changes on their own.');
    }

    // Each field named anew: checked, normalized; one as stored is never asked again and writes nothing.
    const values = {};
    for (const k of namedKeys) {
        const v = body[k];
        if (before && (k === 'recipientIds' ? sameIds(v, before[k]) : v === before[k])) continue;
        const c = fieldChecked(k, v);
        if (c.error) return refused(c.field, c.error);
        if (before && (k === 'recipientIds' ? sameIds(c.value, before[k]) : c.value === before[k])) continue;
        values[k] = c.value;
    }
    if (has(values, 'recipientIds')) {
        const words = newRecipientsRefusal(values.recipientIds, before?.recipientIds, roster);
        if (words) return refused('recipientIds', words);
    }

    let merged;
    if (isCreate) {
        for (const k of ['name', 'scope']) if (!has(values, k)) return refused(k, k === 'name' ? 'Name: a schedule needs a name.' : 'Entity: pick what it exports.');
        if (!has(values, 'frequency')) return refused('frequency', 'Frequency: pick Daily, Weekly or Monthly.');
        if (!has(values, 'timeUtc')) return refused('timeUtc', 'Time of day: pick when it runs.');
        const me = makerOf(roster, caller?.clerkId);   // the caller as a member, by the maker's one guard
        merged = {
            format: 'CSV', destination: 'email', weekday: null, dayOfMonth: null,
            recipientIds: me ? [me.id] : [],
            ...values,
            enabled: body.enabled !== false,
        };
    } else {
        merged = { ...before, ...values };
        if (has(body, 'enabled')) merged.enabled = body.enabled;
    }

    // The cadence: a frequency named nulls what it does not use; whenever a cadence field is named, the merged cadence
    // must read; the server words it.
    const cadenceNamed = CADENCE_FIELDS.some((k) => has(values, k));
    if (cadenceNamed) {
        if (merged.frequency === 'Daily') { merged.weekday = null; merged.dayOfMonth = null; }
        if (merged.frequency === 'Weekly') merged.dayOfMonth = null;
        if (merged.frequency === 'Monthly') merged.weekday = null;
        if (merged.frequency == null && before && isHeld(before)) {
            return refused('frequency', `Pick a frequency too — this schedule was saved before exports ran on a schedule (${shown(before.cadence)}).`);
        }
        const f = cadenceFaults(merged)[0];
        if (f) return refused(f.field, `${f.words}.`);
        // Each as the merged cadence holds it — one the frequency does not use, named or not, never written (review #8).
        for (const k of ['weekday', 'dayOfMonth']) { if (isCreate || merged[k] !== before[k]) values[k] = merged[k]; else delete values[k]; }
        const words = exportCadenceWords(merged);
        if (isCreate || words !== before.cadence) values.cadence = words;
    }
    if (isCreate) {
        for (const k of ['format', 'destination', 'recipientIds']) values[k] = merged[k];
        values.enabled = merged.enabled;
    } else if (has(body, 'enabled') && body.enabled !== (before.enabled === true)) {
        values.enabled = body.enabled;
    }

    // The maker: another Admin's landed save of a schedule whose maker is not standing takes it over ("It stops", until
    // another Admin saves it); the maker's own save once an Admin again ends the stop.
    const maker = isCreate ? null : makerOf(roster, before.createdBy);
    const standing = isCreate ? null : makerStanding(maker, before.createdBy);
    const callerIsMaker = !isCreate && typeof caller?.clerkId === 'string' && caller.clerkId !== '' && caller.clerkId === before.createdBy;
    const takeover = !isCreate && standing !== null && !callerIsMaker && typeof caller?.clerkId === 'string' && caller.clerkId !== '';
    // Its maker an active Admin again: any Admin's landed save ends the 'maker' stop, the maker kept (review #6; design
    // C19: "A PUT by any Admin while failure_kind = maker clears it").
    const makerBack = !isCreate && standing === null && before.failureKind === 'maker';
    if (takeover) values.createdBy = caller.clerkId;

    // The enable rule (U24): asked only of a save that turns it on, or whose named run fields leave it enabled.
    const turnsOn = merged.enabled === true && (isCreate || takeover || makerBack || (has(values, 'enabled') && values.enabled === true));
    const runNamed = ['scope', 'format', 'destination', 'recipientIds', ...CADENCE_FIELDS].some((k) => has(values, k));
    if (turnsOn || (merged.enabled === true && runNamed)) {
        const r = runnable(merged, roster);
        if (r.error) return refused(r.field, r.error);
    }

    const activate = merged.enabled === true && (isCreate || turnsOn || cadenceNamed && has(values, 'cadence') || takeover || makerBack);
    const clears = [];
    if (takeover || makerBack) clears.push('maker');
    if ((runNamed || (has(values, 'enabled') && values.enabled === true)) && !runnable(merged, roster).error) clears.push('recipients', 'setup');
    return { values, activate: !!activate, takeover, clears };
}

/** The fields an Edit changed — only those; recipients compared as a set; never `enabled` or a server field. */
export function exportScheduleChanges(stored, edited) {
    const out = {};
    const s = stored || {};
    for (const k of EXPORT_SCHEDULE_FIELDS) {
        if (!has(edited, k)) continue;
        if (k === 'recipientIds' ? sameIds(edited[k], s[k]) : (edited[k] ?? null) === (s[k] ?? null)) continue;
        out[k] = edited[k];
    }
    return out;
}

/**
 * A schedule's state on the screen (U20). The GET's makerName / makerStanding are read first: absent (the label read
 * failed) is never Active.
 * @returns {{ label: string, running: boolean, tone: 'ok'|'muted'|'warn'|'danger', words: string|null }}
 */
export function scheduleStateOf(s, now) {
    void now;
    const row = s || {};
    const state = (label, tone, words = null, running = false) => ({ label, running, tone, words });
    if (row.enabled !== true) return state('Paused', 'muted');
    if (row.failureKind === 'maker') return state('Stopped', 'danger', row.lastError || null);
    if (!has(row, 'makerStanding')) return state('Maker not known', 'warn', 'Who made it could not be read — reload to see whether it runs.');
    if (row.makerStanding != null) {
        const who = row.makerName ? `${row.makerName}, who made it,` : 'It';
        return state('Stops at its next run', 'danger', `${who} ${row.makerStanding} — save it to take it over.`);
    }
    const read = readExportCadence(row);
    const setup = exportRunRefusal(row);
    if (!read.cadence || setup) return state('Not running', 'warn', read.notes.concat(setup ? [setup.words] : []).join(' '));
    if (row.status === 'failing' || row.failureKind) return state('Failing', 'danger', row.lastError || null);
    return state('Active', 'ok', null, true);
}

// ── THE SCREEN ───────────────────────────────────────────────────────────────

/** A member the picker offers anew: an active Admin of this workspace (one with no address that reaches them is listed,
 *  said as skipped until they have one). */
export const recipientEligible = (m) => !!m && m.active !== false && m.role === 'Admin' && typeof m.id === 'string' && m.id !== '';

/**
 * What the server would refuse of a save, asked before it is sent — by the server's own rule (scheduleSaveDecided),
 * over the roster the screen holds: { field, words } or null.
 * @param {object} body     what the save sends (an edit: its changes and its id)
 * @param {object|null} stored  the schedule as read (null for a new one)
 * @param {{ roster: object[], me: string|null }} o  me: the caller's app id
 */
export function exportScheduleRefusal(body, stored, { roster = [], me = null } = {}) {
    const self = (roster || []).find((m) => m && typeof me === 'string' && me !== '' && m.id === me) || null;
    const clerkId = self ? self.clerkUserId : null;   // the caller's login, the maker's one guard reads it (makerOf)
    const { id: _id, ...rest } = body || {};
    const d = scheduleSaveDecided({
        method: stored ? 'PUT' : 'POST', body: rest, stored: stored || null, caller: { clerkId: typeof clerkId === 'string' ? clerkId : '' }, roster,
    });
    return d.refusal ? { field: d.refusal.field, words: d.refusal.error } : null;
}
