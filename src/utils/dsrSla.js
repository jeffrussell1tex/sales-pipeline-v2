// dsrSla.js — the days left on a GDPR request, counted by the screen (state §0.338, guide §18b169; "Found by §0.337's
// map" (38)). export-dsr.mjs worked out the words on the server: Math.round over the milliseconds to the deadline, on
// the function's clock — "Due today" from 12 hours before the deadline to 12 hours after it, "Overdue" only from then,
// and the next day read "Due today" all evening. A day count a member sees is whole calendar days (calendarDays, CLAUDE.md):
// the server sends the deadline as stored and the screen counts from today, its own day, to the deadline's day.
// The deadline is stored as its due day's noon in UTC (export-dsr.mjs), so its day is read in UTC — the day the
// create's audit row names. A request made before §0.338 (creation + 30 × 24 hours) reads by its UTC day too.
import { calendarDays, dayInZone } from './dateLocal.js';

/**
 * The SLA cell's words for a request: { text, overdue, due }.
 *   deadline  the request's slaDeadline (an instant, as the GET sends it)
 *   today     the screen's day, yyyy-mm-dd
 * `due` is the deadline's day in UTC ('' when it cannot be read, its text '—').
 */
export function slaWordsOf(deadline, today) {
    const due = dayInZone(deadline, 'UTC') || '';
    const n = due ? calendarDays(today, due) : null;
    if (n == null) return { text: '—', overdue: false, due: '' };
    if (n < 0) return { text: 'Overdue', overdue: true, due };
    if (n === 0) return { text: 'Due today', overdue: false, due };
    return { text: `${n} day${n === 1 ? '' : 's'} remaining`, overdue: false, due };
}
