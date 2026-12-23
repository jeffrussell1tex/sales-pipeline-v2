// repHealth.js — a rep's health score is one rule (state §0.370, guide §18b184). Sales Manager and the Monday team digest
// each had a copy ("mirrors frontend logic") and they had come apart: the email counted a deal idle by its last logged
// activity and Sales Manager by its days in stage, one counted days in UTC and the other by the clock's hour (a task due
// today turned overdue at noon), and their labels were two sets of words — one rep, two scores.
//
// The rows handed in are the member's own already (by owner id, in their org — recordOwner.js); this file asks whose of
// nothing. `day` is the day it is judged on: the browser's, or the manager's own; `overdueDay` the one their tasks are overdue
// by, where it is another (the Monday digest's: the rep's own; state §0.424). It returns figures and a band, never a
// colour or markup — each screen draws its own.
// Pure: no React, no db.
import { calendarDays } from './dateLocal.js';
import { isBehindPace } from './quotaPace.js';

/** Days in one stage that make an open deal stuck (Jeff, 19 Dec: "14+ days in one stage", both places). */
export const STUCK_DAYS = 14;

/** The bands, best first, in the words both places use. */
export const HEALTH_WORDS = Object.freeze({ strong: 'Strong', ontrack: 'On track', behind: 'Behind pace', wobbly: 'Wobbly', risk: 'At risk' });

// What the quota takes off, by pace: none set 10; none this quarter, nothing due yet, or the early days 0.
function quotaPoints({ state, pacePct, early }) {
    if (state === 'none') return 10;
    if (early || pacePct === null) return 0;
    return pacePct < 25 ? 25 : pacePct < 50 ? 15 : pacePct < 75 ? 5 : 0;
}

/**
 * { score, band, trend, daysSinceAct, act7d, stuck, overdue } for one member on `day`. `pace` is paceOf's, `attainPct`
 * quarterAttainment's: a quota made is read off the whole quarter, everything else about the quota off the pace.
 */
export function repHealth({ activities, openDeals, tasks, day, overdueDay = day, attainPct, pace }) {
    // Days since each logged touch — one dated after `day` is a plan, not a touch.
    const ages = activities.map((a) => calendarDays(a.date, day)).filter((n) => n !== null && n >= 0);
    const daysSinceAct = ages.length ? ages.reduce((a, b) => Math.min(a, b)) : null;
    const act7d = ages.filter((n) => n < 7).length;   // today and the six days before it
    const stuck = openDeals.filter((o) => (calendarDays(o.stageChangedDate, day) ?? 0) >= STUCK_DAYS).length;
    const overdue = tasks.filter((t) => !t.completed && t.status !== 'Completed' && (calendarDays(t.dueDate, overdueDay) ?? 0) > 0).length;

    let score = 100;
    if (daysSinceAct === null || daysSinceAct >= 21) score -= 30;
    else if (daysSinceAct >= 14) score -= 20;
    else if (daysSinceAct >= 7) score -= 10;
    score -= Math.min(25, stuck * 8);
    score -= Math.min(20, overdue * 5);
    score -= quotaPoints(pace);

    const band = score < 40 ? 'risk' : score < 65 ? 'wobbly' : isBehindPace(pace) ? 'behind' : attainPct >= 100 ? 'strong' : 'ontrack';
    const judged = !pace.early && pace.pacePct !== null;
    const trend = judged && pace.pacePct >= 80 ? 'up' : judged && pace.pacePct < 40 ? 'down' : 'flat';
    return { score, band, trend, daysSinceAct, act7d, stuck, overdue };
}
