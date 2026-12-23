// localHour.js — whether a member's own time of day has just come (state §0.424; guide §18b238). The digest and the alert job
// run every quarter of an hour and ask it of each member: their time, HH:MM, in their zone, within the last hour of the run.
//
// Until §0.424 each job turned the member's hour into a UTC hour by a whole-hour offset and compared it with the clock's: a
// half-hour zone (India, Newfoundland) came 30 minutes late, a time's minutes were dropped, and the hour a clock change skips
// never came at all — no digest that day. Here both ends of the window are read off the wall clock, so a skipped time falls
// inside it. A repeated one is due in both its hours, on the one day: what is sent once a day is kept by its own record.
// A member's stored values are asked for as text alone: whatever else a profile holds reads as none, and never throws — one
// member's row must not stop a job that serves every org.
// Pure: no React, no db; the run's instant is handed in, never the wall clock's own.

import { isoLocal, parseLocalDate } from './dateLocal.js';

/** The window a time stays due for: four passes, each finishing what the one before could not. */
export const DUE_WITHIN_MIN = 60;
/** The time a member who set none, or one that cannot be read, is reached at. */
export const DEFAULT_TIME = '08:00';

const minuteOf = (time) => {
    const m = typeof time === 'string' ? /^(\d{1,2}):(\d{2})$/.exec(time.trim()) : null;
    return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : minuteOf(DEFAULT_TIME);
};

// The wall clock at an instant in a zone: its day and its minute of that day. A zone no one knows is UTC, as dayInZone reads it.
function wallClock(at, timezone) {
    const shape = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
    let format;
    try { format = new Intl.DateTimeFormat('en-CA', { ...shape, timeZone: typeof timezone === 'string' && timezone ? timezone : 'UTC' }); }
    catch { format = new Intl.DateTimeFormat('en-CA', { ...shape, timeZone: 'UTC' }); }
    const p = Object.fromEntries(format.formatToParts(at).map(({ type, value }) => [type, value]));
    return { day: `${p.year}-${p.month}-${p.day}`, minute: +p.hour * 60 + +p.minute };
}

/**
 * The member's own day `time` came on, if it came within the hour before `now` (a Date); else null. Near midnight the day is
 * the one the time belongs to, not the run's: a digest set for 23:45 and sent at 00:15 is that evening's.
 */
export function dueDayOf(time, timezone, now) {
    const due = minuteOf(time);
    const from = wallClock(new Date(now.getTime() - DUE_WITHIN_MIN * 60000), timezone), to = wallClock(now, timezone);
    if (from.day === to.day) return from.minute < due && due <= to.minute ? to.day : null;
    if (due <= to.minute) return to.day;
    return due > from.minute ? from.day : null;
}

/**
 * The day whose once-a-day message covers something that happened at `at`: that day while the member's time was still to come,
 * else the next. So each message covers from one day's time to the next day's, whichever pass sends it — nothing twice, nothing
 * missed, a clock change's 23 or 25 hours too.
 */
export function coveredBy(at, time, timezone) {
    const { day, minute } = wallClock(at, timezone);
    if (minute < minuteOf(time)) return day;
    const next = parseLocalDate(day);
    next.setDate(next.getDate() + 1);
    return isoLocal(next);
}
