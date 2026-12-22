// quotaPace.js — how a rep's wins stand against the part of their quota due by today (state §0.370, guide §18b184).
//
// Jeff (ANSWERS-2 Q7): "Can we show both tracks? Actual and Pace?" Actual is quarterAttainment (pipelineReport.js): the
// quarter's wins over the WHOLE quarter's quota, so every rep read far behind for its first weeks. Pace is the same wins
// over what is due by `day`: 100% is on pace, and on the quarter's last day the two are one figure.
//
// What is due: the quota times the share of the quarter's days gone, today counted (day 1 of 92 is 1/92 — never a division
// by zero). A company that sets quotas by month is paced by its own months — the finished ones whole, this one by days —
// where the member's plan holds them; a ramp inside the quarter is not a straight line.
//
// Wins of nothing are 0% of any amount, so Pace alone would flag a rep on the first Monday: for the first EARLY_DAYS days
// it is shown and counts against no one (Jeff, 19 Dec: "First 14 days").
//
// The day is always handed in — the browser's, or the manager's own in the Monday digest — never read from the clock here.
// Pure: no React, no db.
import { calendarDays } from './dateLocal.js';
import { quotaPlanOf } from './quotaPlan.js';

export const EARLY_DAYS = 14;
/** Below this share of pace the best a rep's label reads is "Behind pace" (Jeff, 19 Dec). */
export const BEHIND_PACE = 50;

/** The period's days: { gone, total } — `day` counted, none before it starts, all of it once it has ended. */
export function daysGone(period, day) {
    const span = calendarDays(period?.from, period?.to), since = calendarDays(period?.from, day);
    if (span === null || since === null || span < 0) return { gone: 0, total: 0 };
    const total = span + 1;
    return { gone: Math.min(total, Math.max(0, since + 1)), total };
}

const monthStart = (from, k) => {
    const months = Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)) - 1 + k;
    return `${Math.floor(months / 12)}-${String((months % 12) + 1).padStart(2, '0')}-01`;
};

/** The part of a member's quota for fiscal quarter `period` due by `day`. `byMonth`: the company sets quotas by month. */
export function quotaDue(member, period, day, { byMonth = false } = {}) {
    const plan = quotaPlanOf(member, period?.fiscalYear);
    const quota = plan.set ? plan.quarters[period.q - 1] || 0 : 0;
    const { gone, total } = daysGone(period, day);
    if (!(quota > 0) || !gone) return 0;
    if (!byMonth || !plan.months) return quota * (gone / total);
    let due = 0, left = gone;
    for (let k = 0; k < 3 && left > 0; k++) {
        const days = calendarDays(monthStart(period.from, k), monthStart(period.from, k + 1));
        due += plan.months[3 * (period.q - 1) + k] * (Math.min(left, days) / days);
        left -= days;
    }
    return due;
}

/** What every member handed in owes over every period handed in, by `day` (a year is its four quarters). */
export const quotaDueOver = (members, periods, day, opts) =>
    members.reduce((s, m) => s + periods.reduce((t, p) => t + quotaDue(m, p, day, opts), 0), 0);

/** Wins as a whole percent of what is due; null when nothing is due — never "0%" and never a division by zero. */
export const pacePctOf = (closedArr, due) => (due > 0 ? Math.round((closedArr / due) * 100) : null);

/**
 * A member's pace for a quarter: { state, due, pacePct, early }. `state` tells a plan of 0 this quarter ('zero' — a ramp's
 * first quarter) from no plan at all ('none'); both have no percent.
 */
export function paceOf(member, closedArr, period, day, opts) {
    const plan = quotaPlanOf(member, period?.fiscalYear);
    const state = !plan.set ? 'none' : plan.quarters[period.q - 1] > 0 ? 'set' : 'zero';
    const due = quotaDue(member, period, day, opts);
    return { state, due, pacePct: pacePctOf(closedArr, due), early: daysGone(period, day).gone <= EARLY_DAYS };
}

/** The house colour a pace is drawn in, by its token's name: quiet with nothing due or in the early days (state §0.407). */
export const paceTone = (p) => (p.pacePct === null ? 'inkMuted' : p.early ? 'inkMid' : p.pacePct >= 100 ? 'ok' : p.pacePct >= 75 ? 'ink' : p.pacePct >= BEHIND_PACE ? 'warn' : 'danger');

/** Far behind, once the early days are over. */
export const isBehindPace = (pace) => !pace.early && pace.pacePct !== null && pace.pacePct < BEHIND_PACE;

/** A pace as it is read: one early deal can make 2300%, so past 200 it is "200%+" (an export writes the figure). */
export const paceWords = (pct) => (pct === null || pct === undefined ? '—' : pct > 200 ? '200%+' : `${pct}%`);

/** The early days' sentence, or '' once they are over. */
export function earlyWords(period, day) {
    const { gone, total } = daysGone(period, day);
    return gone <= EARLY_DAYS ? `Day ${gone} of ${total} — too early to judge pace, so it counts against no one until day ${EARLY_DAYS + 1}.` : '';
}
