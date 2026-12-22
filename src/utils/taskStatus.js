// taskStatus.js — a task's Status, its completed flag and the day it was done move together (state §0.339).
//
// WHY THIS IS ITS OWN MODULE
// --------------------------
// The Tasks tab's Complete and the status toggle (useTasks.js handleCompleteTask) wrote all three; the task rail's
// Status select wrote the Status alone. A task the rail set to Completed kept `completed: false` and no completedDate,
// so the server's task.completed webhook and rules never ran for its edit (they wait on the flag's first flip, tasks.mjs),
// and the account's warmth — which reads a done task on the day it was done (accountRecords.js touchDayOf, over
// historyFeed.js taskDay) — read its due day instead: one finished early was no touch at all until that day came.
//
// THE RULE
// --------
// statusOf(task): the Status first, the completed flag only where none is set (the Tasks tab's reading).
// statusMove(stored, next, today): what a save writes for a task moved to `next` — the Status; completed while it is
// Completed; the day it was done: today when it moves into Completed (a new task saved as Completed too), the day it
// holds when it was done already — today if it holds none (a row the rail's old Status select left Completed with no
// flag and no day: its Mark Complete takes today; since §0.397 a save whose Status nobody changed moves nothing, taskForm.js) — and, moved out of Completed, the day it holds
// (a reopened task keeps the day it was done, as the toggle always did).
//
// The task.completed webhook and rules run once, when a task is first done (tasks.mjs taskCompleted): an edit's first
// flip of the flag, or a create that lands done — never a delete's Undo, marked a restore (Jeff, 7 Dec: "Add it to 4c").

import { dayOf } from './reportPeriod.js';

// When a done task stands on the Tasks tab (state §0.397): the moment of its last save while that is the day it was done, else
// that day at noon — a title fixed, or a contact merged, a week later moved it to today. One that holds no such day: its last
// save, else its due day.
export function doneWhen(t) {
    const day = t?.completedDate || '';
    if (t?.updatedAt && (!day || dayOf(t.updatedAt) === day)) return t.updatedAt;
    return day || t?.dueDate ? `${day || t.dueDate}T12:00:00` : new Date().toISOString();
}

export const statusOf = (t) => t?.status || (t?.completed ? 'Completed' : 'Open');

export function statusMove(stored, next, today) {
    const done = next === 'Completed';
    const was = !!stored && statusOf(stored) === 'Completed';
    return {
        status: next,
        completed: done,
        completedDate: done ? ((was && stored?.completedDate) || today) : (stored?.completedDate ?? null),
    };
}
