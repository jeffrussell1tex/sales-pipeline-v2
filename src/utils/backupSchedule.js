// backupSchedule.js — a workspace's backup schedule, one rule for the server and the screen (state §0.340, batch 4d;
// Jeff, 7 Dec: every org is backed up — no saved schedule is Daily, 03:00 UTC, kept 30 days; Daily, Weekly on a picked
// weekday, or Every 12 hours (the time and the time + 12 h); only 7/14/30/60/90 days kept, an unreadable retention
// deletes at 90 days and says so — §0.341, Jeff, 8 Dec: "stay with 90 day deletion policy", "Backup ceiling now"; a
// snapshot's time is shown in the member's own zone).
//
// Pure: no React, no db, no fetch, and no clock of its own — every instant is handed in (`now`), so the browser's clock
// and the function's are never the rule's. Read by:
//   backup.mjs PUT          scheduleRefusal (each field named anew; a field not named keeps what is stored, never asked
//                           again) and scheduleMerged (what the save stores)
//   backup.mjs GET          readSchedule's notes (a stored value the job cannot read, and what it does instead)
//   backup-runs.mjs         dueSlot and slotIsDue (which slot is due), readSchedule (retention, the failure address)
//   settingsCards.js        backupsHealthy (the "Backups running" check, measured by the org's own cadence)
//   BackupDetail.jsx        the lists, scheduleRefusal before a save, backupWhen; backup.mjs ?link builds backupFileName
//
// The schedule is UTC by Jeff's decision ("Time of day (UTC)"): a slot is built from the UTC day — the day dayInZone
// reads in 'UTC' — and its UTC weekday, so no clock change anywhere moves it. A time that names no zone ('2026-12-07
// 21:45:00', the database's own text) is never read: `new Date` would read it on the process's clock, which is the
// developer's under netlify dev and nobody's on the server. Every instant here is a Date or text with Z or an offset.
import { dayInZone } from './dateLocal.js';
import { WEEKDAYS, isTimezone } from './reportDelivery.js';
import { emailOrNull, isPlaceholderEmail } from './orgIdentity.js';

export const FREQUENCIES = Object.freeze(['Daily', 'Weekly', 'Every 12 hours']);
// The days of the week, 0 = Sunday .. 6 = Saturday — a stored weekday is its index (JavaScript's and Postgres's dow).
export { WEEKDAYS };
export const RETENTIONS = Object.freeze([7, 14, 30, 60, 90]);
// The ceiling (§0.341): no snapshot outlives it — the newest stored one is kept until a newer one is stored only while it
// is younger than this, and a retention the job cannot read runs at it. The longest retention offered (a test holds it).
export const RETENTION_CEILING_DAYS = 90;
export const DEFAULT_SCHEDULE = Object.freeze({ frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' });
// The fields a schedule holds, in the order they are checked and said: the screen sends only those it changed.
export const SCHEDULE_FIELDS = Object.freeze(['frequency', 'weekday', 'timeUtc', 'retentionDays', 'notifyOnFailure']);
// The time the job has to take a slot's snapshot before the health check reads the slot as missed (revision 14).
export const HEALTH_GRACE_MS = 2 * 3600e3;

const HOUR_MS = 3600e3;
const DAY_MS = 24 * HOUR_MS;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
// An instant as text: a day, a time, and Z or an offset — nothing the process's clock would have to read.
const INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
// An IANA zone's characters: a header or a file name built from one never carries anything else.
const ZONE_RE = /^[A-Za-z0-9_+\-/]+$/;
// A list, a space, a line break or any control character: never one address.
const NOT_ONE_ADDRESS = /[\s,;\u0000-\u001f\u007f]/;
const ADDRESS_MAX = 254;

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export const isWeekday = (v) => Number.isInteger(v) && v >= 0 && v <= 6;
export const isTime = (v) => typeof v === 'string' && TIME_RE.test(v);
const isFrequency = (v) => FREQUENCIES.includes(v);

/** A retention the job can act on: one of the five, as a number. */
export const retentionReadable = (v) => typeof v === 'number' && RETENTIONS.includes(v);

/** One email address that reaches someone: no list, no space or line break, one @, not a roster placeholder. */
export const notifyAddressOk = (v) => typeof v === 'string' && v.length > 0 && v.length <= ADDRESS_MAX
    && !NOT_ONE_ADDRESS.test(v) && emailOrNull(v) === v;

// A value as the words say it: text quoted (a line break seen as \n), cut; none as "none"; a list or an object by kind.
function shown(v) {
    if (v == null || v === '') return 'none';
    if (typeof v === 'string') return JSON.stringify(v.length > 60 ? `${v.slice(0, 60)}…` : v);
    if (Array.isArray(v)) return 'a list';
    if (typeof v === 'object') return 'an object';
    return String(v);
}

const FREQUENCY_WORDS = 'not Daily, Weekly or Every 12 hours';
const RETENTION_WORDS = 'not 7, 14, 30, 60 or 90 days';

/**
 * What a save would store: each of the five fields the body names, else the stored row's value (a stored null kept),
 * else — no row saved — the default. A notify address named as null is the empty address. Only the five fields.
 * @param {object} body    the PUT's body (only the fields changed)
 * @param {object|null} stored  the org's backup_schedule row (drizzle's camelCase), or null when none is saved
 */
export function scheduleMerged(body, stored) {
    const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    const out = {};
    for (const k of SCHEDULE_FIELDS) {
        if (has(b, k)) out[k] = b[k];
        else if (stored) out[k] = has(stored, k) ? (stored[k] ?? null) : DEFAULT_SCHEDULE[k];
        else out[k] = DEFAULT_SCHEDULE[k];
    }
    if (out.notifyOnFailure == null) out.notifyOnFailure = '';
    return out;
}

/**
 * The schedule PUT's check (guide §18b159's written-selects rule; the 400's words "X (not …)"): each field the body
 * names anew is checked; a field it does not name keeps the stored value and is never asked again, a held odd value
 * included. Weekly needs a weekday 0-6 on the MERGED schedule — asked only when the save names the frequency or the
 * weekday, so a Weekly stored before the weekday column can still change only its time or retention.
 * @returns {null | { field: string, error: string }}  the first refusal, in SCHEDULE_FIELDS order; field 'schedule'
 *   when the body is no object
 */
export function scheduleRefusal(body, stored) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { field: 'schedule', error: `The schedule could not be read (${shown(body)} is not a schedule).` };
    }
    const named = (k) => has(body, k);
    if (named('frequency') && !isFrequency(body.frequency)) {
        return { field: 'frequency', error: `Frequency: ${shown(body.frequency)} (${FREQUENCY_WORDS}).` };
    }
    if (named('weekday') && body.weekday != null && !isWeekday(body.weekday)) {
        return { field: 'weekday', error: `Weekday: ${shown(body.weekday)} (not a day of the week).` };
    }
    if (named('frequency') || named('weekday')) {
        const merged = scheduleMerged(body, stored);
        if (merged.frequency === 'Weekly' && !isWeekday(merged.weekday)) {
            return { field: 'weekday', error: merged.weekday == null
                ? 'Weekly needs a day of the week — pick one.'
                : `Weekday: ${shown(merged.weekday)} (not a day of the week) — Weekly needs one; pick it.` };
        }
    }
    if (named('timeUtc') && !isTime(body.timeUtc)) {
        return { field: 'timeUtc', error: `Time of day: ${shown(body.timeUtc)} (not a time from 00:00 to 23:59).` };
    }
    if (named('retentionDays') && !retentionReadable(body.retentionDays)) {
        return { field: 'retentionDays', error: `Retention: ${shown(body.retentionDays)} (${RETENTION_WORDS}).` };
    }
    if (named('notifyOnFailure') && body.notifyOnFailure != null && body.notifyOnFailure !== '') {
        const v = body.notifyOnFailure;
        if (typeof v === 'string' && !NOT_ONE_ADDRESS.test(v) && isPlaceholderEmail(v)) {
            return { field: 'notifyOnFailure', error: `Notify on failure: ${shown(v)} (an address that reaches no one).` };
        }
        if (!notifyAddressOk(v)) {
            return { field: 'notifyOnFailure', error: `Notify on failure: ${shown(v)} (not one email address).` };
        }
    }
    return null;
}

/**
 * The schedule the job runs, from what is stored (revision 13): every value it cannot read falls back, and is said.
 *   frequency unreadable              → Daily, at its own time
 *   Weekly with no or an invalid day  → Daily, at its own time
 *   time not HH:MM 00:00-23:59        → 03:00 (any HH:MM is honoured, not only the picker's steps)
 *   retention not one of the five     → RETENTION_CEILING_DAYS: deleted at 90 days (§0.341; never null, never kept for ever)
 *   notify not one reachable address  → '' : no failure email
 * A weekday is kept only on a Weekly schedule. No saved schedule (null) is the default, with no note: it is no fallback.
 * @param {object|null} stored  the org's backup_schedule row (drizzle's camelCase), or null
 * @returns {{ schedule: { frequency, weekday, timeUtc, retentionDays, notifyOnFailure }, notes: string[], fallbacks: string[] }}
 */
export function readSchedule(stored) {
    if (!stored || typeof stored !== 'object') return { schedule: { ...DEFAULT_SCHEDULE }, notes: [], fallbacks: [] };
    const notes = [];
    const fallbacks = [];
    const fell = (field, words) => { fallbacks.push(field); notes.push(words); };

    let frequency = stored.frequency;
    let weekday = null;
    if (!isFrequency(frequency)) {
        fell('frequency', `Frequency: ${shown(frequency)} (${FREQUENCY_WORDS}) — backed up daily until one is picked.`);
        frequency = 'Daily';
    } else if (frequency === 'Weekly') {
        if (stored.weekday == null) {
            fell('weekday', 'Weekly has no day picked — backed up daily until one is.');
            frequency = 'Daily';
        } else if (!isWeekday(stored.weekday)) {
            fell('weekday', `Weekly's day: ${shown(stored.weekday)} (not a day of the week) — backed up daily until one is picked.`);
            frequency = 'Daily';
        } else {
            weekday = stored.weekday;
        }
    }

    let timeUtc = stored.timeUtc;
    if (!isTime(timeUtc)) {
        fell('timeUtc', `Time of day: ${shown(timeUtc)} (not a time from 00:00 to 23:59) — backed up at 03:00 UTC until one is picked.`);
        timeUtc = DEFAULT_SCHEDULE.timeUtc;
    }

    let retentionDays = stored.retentionDays;
    if (!retentionReadable(retentionDays)) {
        fell('retentionDays', `Retention: ${shown(retentionDays)} (${RETENTION_WORDS}) — backups older than ${RETENTION_CEILING_DAYS} days are deleted until one is picked.`);
        retentionDays = RETENTION_CEILING_DAYS;
    }

    let notifyOnFailure = stored.notifyOnFailure ?? '';
    if (notifyOnFailure !== '' && !notifyAddressOk(notifyOnFailure)) {
        fell('notifyOnFailure', 'Notify on failure is not one email address that reaches someone — no failure email is sent until one is entered.');
        notifyOnFailure = '';
    }

    return { schedule: { frequency, weekday, timeUtc, retentionDays, notifyOnFailure }, notes, fallbacks };
}

/** The retention job's words for a held retention it cannot read (§0.341): the value as saved, never a number it keeps. */
export const retentionHeldWords = (held) => `The retention saved (${shown(held)}) is ${RETENTION_WORDS}`;

/**
 * A schedule as the audit row says it (§0.341, B-3): the schedule the job runs (readSchedule), each held value it falls
 * back on named beside what runs — never "keep 365 days" for a job that deletes at 90, nor "keep null days".
 * @param {object|null} stored  the schedule as saved (scheduleMerged's), or null
 */
export function scheduleWords(stored) {
    const { schedule: s, fallbacks } = readSchedule(stored);
    const fell = (f) => fallbacks.includes(f);
    const held = (k) => shown(stored?.[k]);
    const freq = fell('frequency') ? ` (${held('frequency')} saved is ${FREQUENCY_WORDS})`
        : fell('weekday') ? ` (Weekly saved with ${stored.weekday == null ? 'no day' : `day ${held('weekday')}`})` : '';
    const day = s.frequency === 'Weekly' && Number.isInteger(s.weekday) ? ` on ${WEEKDAYS[s.weekday]}` : '';
    const time = fell('timeUtc') ? ` (${held('timeUtc')} saved is not a time from 00:00 to 23:59)` : '';
    const keep = fell('retentionDays') ? ` (${held('retentionDays')} saved is not 7, 14, 30, 60 or 90)` : '';
    const mail = fell('notifyOnFailure') ? ' · failures not mailed (the address saved is not one that reaches someone)'
        : s.notifyOnFailure ? ' · failures mailed' : '';
    return `${s.frequency}${day}${freq} at ${s.timeUtc} UTC${time} · keep ${s.retentionDays} days${keep}${mail}`;
}

// An instant handed in: a valid Date, or text naming its zone (Z or an offset). Anything else is null.
export function instantOf(v) {
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
    if (typeof v !== 'string' || !INSTANT_RE.test(v)) return null;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
}

// The UTC day `at` falls on, as the instant of its midnight: dayInZone's day in 'UTC', read by its parts.
export function utcMidnightOf(at) {
    const [y, m, d] = dayInZone(at, 'UTC').split('-').map(Number);
    return Date.UTC(y, m - 1, d);
}

/**
 * The latest slot at or before `now`, in UTC (design "Scheduled job"; revision 13): Daily — the day's time; Weekly — the
 * picked weekday's time; Every 12 hours — the time and the time + 12 h. The schedule is read through readSchedule
 * first, so a stored value it cannot read runs on its fallback — never no slot.
 * @param {object|null} schedule  stored or read; null is the default
 * @param {Date|string} now       an instant (text must name its zone)
 * @returns {Date|null}  null only when `now` cannot be read
 */
export function dueSlot(schedule, now) {
    const at = instantOf(now);
    if (!at) return null;
    const s = readSchedule(schedule).schedule;
    const [, hh, mm] = TIME_RE.exec(s.timeUtc);
    const dayStart = utcMidnightOf(at);
    const atTime = (dayIndex) => dayStart + dayIndex * DAY_MS + (Number(hh) * 60 + Number(mm)) * 60e3;
    const t = at.getTime();
    if (s.frequency === 'Weekly') {
        const today = new Date(dayStart).getUTCDay();
        let back = (today - s.weekday + 7) % 7;
        if (atTime(-back) > t) back += 7;
        return new Date(atTime(-back));
    }
    const offsets = s.frequency === 'Every 12 hours' ? [0, 12 * HOUR_MS] : [0];
    let best = null;
    for (const dayIndex of [0, -1]) {
        for (const off of offsets) {
            const slot = atTime(dayIndex) + off;
            if (slot <= t && (best == null || slot > best)) best = slot;
        }
    }
    return new Date(best);
}

/**
 * Whether a slot is due: true while no scheduled snapshot of the org exists at or after it (revision 13 — a schedule
 * changed to an earlier time catches up once, by design). A newest snapshot that cannot be read proves nothing, so the
 * slot is due; the slot's claim (its id is the slot's hash) keeps a second run from taking it twice.
 * @param {Date|string} slot  dueSlot's answer
 * @param {Date|string|null} newestScheduledCreatedAt  the org's newest scheduled snapshot's createdAt (an instant), or null
 */
export function slotIsDue(slot, newestScheduledCreatedAt) {
    const s = instantOf(slot);
    if (!s) return false;
    const newest = instantOf(newestScheduledCreatedAt);
    return !newest || newest.getTime() < s.getTime();
}

/**
 * The Settings "Backups running" check (revision 14): the newest stored ready snapshot covers the latest slot whose
 * 2 h grace has passed — the same as being no older than its own slot plus one cadence plus 2 h (26 h Daily, 14 h
 * Every 12 hours, 7 days + 2 h Weekly). A held value the job cannot read is measured by its fallback.
 * @returns {boolean}  false when nothing is stored, or `now` or the snapshot's time cannot be read
 */
export function backupsHealthy(schedule, newestStoredReadyAt, now) {
    const at = instantOf(now);
    const newest = instantOf(newestStoredReadyAt);
    if (!at || !newest) return false;
    const owed = dueSlot(schedule, new Date(at.getTime() - HEALTH_GRACE_MS));
    return newest.getTime() >= owed.getTime();
}

// The zone a member's screen names, when Intl can read it and it holds only a zone's characters; else null.
const zoneOf = (tz) => (typeof tz === 'string' && ZONE_RE.test(tz) && isTimezone(tz) ? tz : null);

// The wall clock's parts of an instant in a zone, hour 0-23.
function clockIn(at, zone) {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
    const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
    const hour = Number(get('hour')) % 24;
    return { hour, minute: Number(get('minute')) };
}

/**
 * A snapshot's download name in the member's zone (revision 15): Accelerep_backup_YYYY-MM-DD_HH-MM.json — the app's
 * name as Jeff spells it (state §0.197, tests/app-name.test.mjs), and only characters documents.mjs's safeName keeps,
 * so the screen's name and the header's agree.
 * @param {Date|string} createdAt  the snapshot's instant (text must name its zone)
 * @param {string} timeZone        an IANA zone
 * @returns {string|null}  null for a zone Intl cannot read (the server answers 400) or an instant that cannot be read
 */
export function backupFileName(createdAt, timeZone) {
    const at = instantOf(createdAt);
    const zone = zoneOf(timeZone);
    if (!at || !zone) return null;
    const { hour, minute } = clockIn(at, zone);
    const p = (n) => String(n).padStart(2, '0');
    return `Accelerep_backup_${dayInZone(at, zone)}_${p(hour)}-${p(minute)}.json`;
}

/**
 * A snapshot's time in words for the table and the banners, in the member's own zone: "Dec 7, 2026, 9:45 PM".
 * @returns {string|null}  null for a zone Intl cannot read or an instant that cannot be read
 */
export function backupWhen(createdAt, timeZone) {
    const at = instantOf(createdAt);
    const zone = zoneOf(timeZone);
    if (!at || !zone) return null;
    const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: zone, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
    }).formatToParts(at);
    const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
    return `${get('month')} ${get('day')}, ${get('year')}, ${get('hour')}:${get('minute')} ${get('dayPeriod').toUpperCase()}`;
}
