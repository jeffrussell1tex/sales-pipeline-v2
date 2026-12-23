// dateLocal.js — building yyyy-mm-dd strings from the LOCAL calendar.
//
// Pure and dependency-free, so `node --test` can reach it. Same reason
// quarters.js and csvAutoMap.js are: anything that imports React or useApp is
// invisible to the gates, and a date rule that is wrong for half the planet
// should not be in the untestable half of the codebase.
//
// ── WHY THIS EXISTS ──────────────────────────────────────────
// `someDate.toISOString().split('T')[0]` converts to UTC before truncating, so
// the date it returns is not the date the user is looking at:
//
//   Chicago (UTC-5), 8pm Tue    -> "Wednesday"   (tomorrow, all evening)
//   Tokyo (UTC+9), 9am Wed      -> "Tuesday"     (yesterday, all morning)
//
// Found in 29 places in src/. The observed damage, worst first:
//
//   * SalesManagerTab coaching notes STORED tomorrow's date when written in the
//     evening. A wrong date on screen can be fixed; a wrong date in the database
//     is permanent.
//   * TaskItem compared dueDate against a "today" that rolls over at 7pm Central,
//     so tasks due today turned red as overdue that evening.
//   * HomeTab's previous-week range ended on a boundary that landed on the wrong
//     side of midnight in EVERY timezone tested, so "last week" included today and
//     the week-over-week delta was skewed.
//
// The rule: if a Date stands for a day on someone's wall calendar -- today, this
// week, the date in a form -- format it here. If it stands for an instant (an
// audit timestamp, a createdAt heading for the server) then UTC is correct and
// toISOString is the right call. The distinction is the reason this is a helper
// and not a blanket find-and-replace.
//
// Lives in its own module rather than in quarters.js, where isoLocal first landed:
// importing a general date helper from a file named "quarters" is the kind of
// misfiling that ends with someone writing a second copy.

// yyyy-mm-dd for the local calendar day this Date falls on.
export function isoLocal(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// Today, locally. The `new Date()` + isoLocal pair is the dominant shape at the
// call sites, so it gets a name -- one place to be right rather than a dozen.
// The day on the member's own screen, sent with every request (dbFetch, storage.js) and read by netlify/functions/_screenDay.mjs.
export const SCREEN_DAY_HEADER = 'X-Screen-Day';

export function todayLocal() {
    return isoLocal(new Date());
}

// The day an instant falls on in a named IANA zone, yyyy-mm-dd (state §0.338, guide §18b169): the day a function
// builds for a delivery, a member or an org whose zone it knows -- never the function's own clock, which is the
// server's zone, not theirs. A zone that cannot be read is UTC (as reportDelivery.js cleanDelivery stores one); an
// instant that cannot be read is null.
export function dayInZone(at, timezone) {
    const d = at instanceof Date ? at : (typeof at === 'number' || (typeof at === 'string' && at.trim())) ? new Date(at) : null;
    if (!d || Number.isNaN(d.getTime())) return null;
    let tz = 'UTC';
    if (typeof timezone === 'string' && timezone) {
        try { new Intl.DateTimeFormat('en-CA', { timeZone: timezone }); tz = timezone; } catch { /* a zone no one knows: UTC */ }
    }
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

// ── THE READ SIDE ────────────────────────────────────────────
// The rule above has a mirror. A yyyy-mm-dd string stands for a day on a wall
// calendar and must be read at LOCAL noon: `new Date('2026-09-01')` is UTC
// midnight, which renders as the previous evening everywhere west of Greenwich
// (TaskItem showed every due date a day early). A string that carries a time --
// createdAt, updatedAt, an audit timestamp -- is an instant and parses as-is;
// appending noon to one of those builds an Invalid Date, and every age computed
// from it renders "NaN" (LeadsTab's "NaNyr ago", 0.59). The audit that followed
// counted the `+ 'T12:00:00'` shape at ~140 sites, not the ~20 recorded: all but
// a handful feed date-only columns and are correct, but nothing guarded the
// assumption. This does. It never returns an Invalid Date -- null instead, so a
// caller can branch on it rather than propagate NaN.
export function parseLocalDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
    const s = String(v).trim();
    const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T12:00:00') : new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
}

// A day as a CSV cell might carry it, normalised to yyyy-mm-dd -- or null when
// nothing recognisable is there. The importer passed Close Date and Created Date
// through untouched, so "9/15/2026" or Excel's "2026-09-15 00:00:00" landed in a
// varchar(20) as written, and every consumer's noon-append then produced an
// Invalid Date for that deal: days-in-stage NaN, the stale flag permanently false
// (the never-stale bug arriving through the importer), the quarter bucket
// "undated". Order matters: ISO and US numeric forms are decoded by hand so a
// date-time suffix keeps the day the FILE says rather than the day UTC says, and
// an impossible date (2/30) is refused rather than rolled into March the way
// `new Date` would. Anything else goes through the engine's parser as a last
// resort; a bare run of digits does not, because `new Date('46000')` is the
// year 46000, not an Excel serial.
export function toLocalDay(v) {
    if (v == null) return null;
    const s = String(v).trim();
    if (!s || /^\d+$/.test(s)) return null;
    let m;
    if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s))) return validDay(+m[1], +m[2], +m[3]);
    if ((m = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})(?:[T ].*)?$/.exec(s))) return validDay(+m[3], +m[1], +m[2]);
    // A two-digit US year is this century: "9/15/26" is 2026 in a CRM that
    // exists in 2026, and the engine used to say the same before it was gated.
    if ((m = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2})(?:[T ].*)?$/.exec(s))) return validDay(2000 + +m[3], +m[1], +m[2]);
    // The engine fills in a MISSING year as 2001: "Sept 15", "Oct 1" and "9/15"
    // all came back as real 2001 days (0.64) -- worse than a refusal, because
    // it looks like a date. A written-out date must carry a four-digit year to
    // reach the engine at all.
    if (!/\d{4}/.test(s)) return null;
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : isoLocal(d);
}

// ── COUNTING DAYS (0.240) ────────────────────────────────────
// Every "N days ago", "in stage N days" and "closes in N days" a member sees
// counts CALENDAR days, not 24-hour spans. The old shape,
// `Math.floor((now - new Date(day + 'T12:00:00')) / 86400000)`, measured from
// local noon: before noon a deal moved today read -1 ("-1d ago"), yesterday's
// call read 0, and every count ran one low all morning. Reading a day as
// `new Date(day)` (UTC midnight) put it on the previous evening west of
// Greenwich instead -- one high each evening (from 6pm Central in winter, 7pm
// in summer). Both sides are reduced to
// their wall-calendar day and counted by Date.UTC, so a clock change (a 23- or
// 25-hour day) never moves the count.
//
// A bare yyyy-mm-dd is that calendar day, read by hand -- never through the
// engine's parser, which takes it as UTC midnight. Anything else -- a Date, an
// epoch number, a timestamp string -- is an instant and counts as the LOCAL day
// it falls on. Unreadable on either side is null, never NaN.
function dayNumber(v) {
    if (typeof v === 'number') v = new Date(v);
    if (typeof v === 'string') {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
        if (m) {
            const y = +m[1], mo = +m[2], d = +m[3];
            const t = Date.UTC(y, mo - 1, d);
            const back = new Date(t);
            return (back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d) ? t / 86400000 : null;
        }
    }
    const d = parseLocalDate(v);
    return d ? Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000 : null;
}

/** Whether a value is a day the calendar has, written yyyy-mm-dd (state §0.439): "2026-02-30" matched the shape alone. */
export const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && dayNumber(v) !== null;

// Signed whole calendar days from day `from` to day `to`: tomorrow is 1,
// yesterday -1, the same day 0. null when either side is unreadable.
export function calendarDays(from, to) {
    const a = dayNumber(from), b = dayNumber(to);
    return a == null || b == null ? null : Math.round(b - a);
}

// Whole calendar days since `day`: today 0, yesterday 1 -- never below 0, so a
// day in the future reads as today. null when unreadable.
export function daysSince(day, today = todayLocal()) {
    const n = calendarDays(day, today);
    return n == null ? null : Math.max(0, n);
}

// How long ago an instant was, as every list says it (state §0.427): minutes, then hours for its first 24, then calendar
// days -- "yesterday" is yesterday, whatever the hour. Ten screens each worked the days out from the hours, so an event of
// Monday 11 pm read "yesterday" all Wednesday morning. A week off, its date, with its year when that is not this one. `long`
// spells it out. A time still ahead (a clock a little off) is just now; one that cannot be read is a dash.
export function agoWords(at, now = new Date(), { long = false } = {}) {
    const d = parseLocalDate(at);
    if (!d) return '—';
    const min = Math.floor((now - d) / 60000), days = calendarDays(d, now);
    const ago = (n, short, word) => (long ? `${n} ${word}${n === 1 ? '' : 's'} ago` : `${n}${short} ago`);
    if (min < 1) return 'just now';
    if (min < 60) return ago(min, 'm', 'minute');
    if (min < 1440 || days < 1) return ago(Math.floor(min / 60), 'h', 'hour');
    if (days === 1) return 'yesterday';
    if (days < 7) return ago(days, 'd', 'day');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}

// Two stored days in order, either way, one that is missing or cannot be read last (state §0.427). Never through
// `new Date(day)`: that is UTC midnight, the evening before in the Americas, right only while both sides are read so.
const inOrder = (a, b, way) => {
    const x = dayNumber(a), y = dayNumber(b);
    return x == null || y == null ? (x == null) - (y == null) : (x - y) * way;
};
export const earliestFirst = (a, b) => inOrder(a, b, 1);
export const latestFirst = (a, b) => inOrder(a, b, -1);

// The words for a count of days ahead -- "today", "in 1 day", "in N days" (state §0.240, §0.244): the close day
// itself reads "today", never "in 0 days". The bell's close reminder and the deal health's say it here, where a test
// runs it.
export function inDaysWords(n) {
    return n === 0 ? 'today' : `in ${n} ${n === 1 ? 'day' : 'days'}`;
}

// The Tasks tab's "Coming up" label for a due day (state §0.240, §0.244): Today, Tomorrow, else its short weekday,
// counted in calendar days from `today` -- the day's noon less today's midnight is 0.5, which Math.round took to 1,
// so today read "Tomorrow" and tomorrow its weekday. An unreadable day reads blank (it read "Invalid Date").
export function shortDayLabel(isoDay, today = todayLocal()) {
    const diff = calendarDays(today, isoDay);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    const d = parseLocalDate(isoDay);
    // A week off or more, its date: a weekday alone names the nearest one (state §0.410).
    return d ? d.toLocaleDateString('en-US', diff >= 7 ? { month: 'short', day: 'numeric' } : { weekday: 'short' }) : '';
}

// The deal timeline's bucket for a day (ReportsTab), placed by calendar day against
// `now` (a Date): a later day 'Upcoming', today 'Today', the day before 'Yesterday',
// back to this week's Sunday 'This week', back to the first of this month 'Earlier this
// month' (state §0.363: two weeks ago read 'Last month'), back to the first of last month
// 'Last month', anything older or unreadable 'Earlier'. The old placement compared the
// day's noon with instants: "this week" began at the current time of day on Sunday,
// so a Sunday event fell out of it every afternoon, and "yesterday" was now minus
// 24 hours, the wrong day for an hour after a clock change (state §0.240).
export function timelineBucket(day, now = new Date()) {
    if (!day) return 'Earlier';
    const n = calendarDays(day, now);
    if (n == null) return 'Earlier';
    if (n < 0) return 'Upcoming';
    if (n === 0) return 'Today';
    if (n === 1) return 'Yesterday';
    if (n <= now.getDay()) return 'This week';
    if (n < now.getDate()) return 'Earlier this month';
    const lastMonthStart = isoLocal(new Date(now.getFullYear(), now.getMonth() - 1, 1, 12));
    return calendarDays(lastMonthStart, day) >= 0 ? 'Last month' : 'Earlier';
}

// The parts must survive a round trip through a real Date unchanged; 2026-02-30
// comes back as March 2nd, and that difference is the rejection.
function validDay(y, mo, d) {
    const dt = new Date(y, mo - 1, d, 12);
    return (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) ? isoLocal(dt) : null;
}
