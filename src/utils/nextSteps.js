// src/utils/nextSteps.js — the recommendation log's timing rules (AI scoring batch 3; docs/design/deal-score/DESIGN-3.md —
// Jeff, 17 Nov, Q2: a next step is acted on when an activity is logged on the deal, or its stage moves, within 14 days).
// Pure, so recommendation-log.mjs and the suite read one rule.

import { dayInZone } from './dateLocal.js';

// How long a next step has to be acted on.
export const NEXT_STEP_DAYS = 14;
// An alert waits this long before it is judged, as it always has.
export const ALERT_WAIT_DAYS = 3;

// What the log holds and is no recommendation (state §0.422; Jeff, 15 Dec, Q64 A: "Leave them out"): the overdue-task job's
// rows and the texts of its reminders, kept so neither goes twice. Nothing judges them and the report counts none; the
// renewal ledger's rows ('renewal…') the same.
export const NOT_RECOMMENDED = Object.freeze(['taskOverdue', 'taskReminder']);

// Whether a deal's stage day falls within a window — a stored day (yyyy-mm-dd) against two instants, by the day; one with no end
// is open. The stage day is that of the screen that moved it, so each instant's is its day in the deal owner's zone (state
// §0.425): by UTC's, a move made the evening its next step was given read as made the day before. UTC's with no zone.
export function stageMovedWithin(stageDay, since, until, timezone) {
    if (typeof stageDay !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(stageDay)) return false;
    const day = stageDay.slice(0, 10);
    return day >= dayInZone(since, timezone) && (!until || day <= dayInZone(until, timezone));
}
