// src/utils/dayHours.js — hours whose end is after their start (state §0.445; the batch plan's step 103): a time off from
// 14:00 to 09:00 and a shift that ended before it began were stored, and blocked nothing. Asked under each Save and on the
// server. Pure.

const minutesOf = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
/** Why a start and an end, 'HH:MM', cannot be, or null. One of them alone, or neither, says nothing here. */
export const hoursRefusal = (start, end) => (start && end && minutesOf(end) <= minutesOf(start) ? 'The end time must be after the start time.' : null);

const DAYS = [['sun', 'Sunday'], ['mon', 'Monday'], ['tue', 'Tuesday'], ['wed', 'Wednesday'], ['thu', 'Thursday'], ['fri', 'Friday'], ['sat', 'Saturday']];
// A week as a value or as the JSON text of one (rows from before §0.445 hold text).
const weekOf = (v) => {
    if (typeof v === 'string') { try { return JSON.parse(v) || {}; } catch { return {}; } }
    return v || {};
};
/** Why a shift pattern cannot be saved — its first wrong day, by name — or null. A day as stored is never asked again; one left
 * out is a day off. */
export function weekRefusal(week, stored) {
    const now = weekOf(week), was = weekOf(stored);
    for (const [k, name] of DAYS) {
        const day = now[k];
        if (!day || (was[k] && day.start === was[k].start && day.end === was[k].end)) continue;
        if (!day.start || !day.end) return `${name} needs a start and an end.`;
        if (hoursRefusal(day.start, day.end)) return `${name}: the end time must be after the start time.`;
    }
    return null;
}
