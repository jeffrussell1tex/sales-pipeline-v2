// taskForm.js — what an edit on the task rail, and on the activity rail, sends (state §0.397; guide §18b211; Jeff, 15 Dec, Q9:
// "A" — "Send only what changed", as the account and contact rails do since §0.379 and §0.381). Pure.
//
// Until §0.397 both rails sent every field but an untouched link from the copy they opened on: a title typed on a task opened
// before a teammate completed it put it back to Open, and a notes fix put back a colleague's date.
import { untouchedKeys } from './leaveOut.js';
import { statusMove } from './taskStatus.js';

// Decided elsewhere, never judged here: the id (a PUT names it), the links (taskLinks.js, railLinks.js: a link nobody touched
// sends none) and the owner keys (ownerSaveOf; an activity's author is the server's).
const TASK_NOT_HERE = new Set(['id', 'accountId', 'opportunityId', 'contacts', 'contactId', 'ownerId', 'assignedTo', 'fromOwnerId']);
const ACTIVITY_NOT_HERE = new Set(['id', 'accountId', 'company', 'opportunityId', 'contactIds', 'contactId', 'ownerId', 'author']);
const MOVE = ['status', 'completed', 'completedDate'];

// A task's fields as its Save writes them: the form, its Status moving the flag and the day from the task the rail opened on —
// never from the list's copy of now, which a teammate may have moved since. A Status nobody changed moves nothing: a done
// task that holds no day is not dated today by a title edit.
export function taskSaveOf(opened, form, today) {
    const status = (form && form.status) || 'Open';
    if (opened && status === (opened.status || 'Open')) return { ...form };
    return { ...(form || {}), ...statusMove(opened, status, today) };
}

// The fields of a save that hold what the rail opened with — what an edit leaves out. The Status, the flag and the day are one:
// all left out, or none.
export function untouchedTaskFields(opened, saving) {
    const same = untouchedKeys(opened, saving, TASK_NOT_HERE);
    const moved = MOVE.some((k) => saving && k in saving && !same.includes(k));
    return moved ? same.filter((k) => !MOVE.includes(k)) : same;
}
export const untouchedActivityFields = (opened, saving) => untouchedKeys(opened, saving, ACTIVITY_NOT_HERE);

// The reminder's date and time as a save would store them (state §0.405; Jeff, 15 Dec, Q47: "A"): both or neither, and not
// already passed — the popup sounds at its minute alone. '' when it may be saved, or when nobody touched it.
export function reminderRefusal(opened, form, now = new Date()) {
    const of = (t) => [t?.reminderDate || '', t?.reminderTime || ''];
    const [day, time] = of(form);
    if ((!day && !time) || of(opened).join() === of(form).join()) return '';
    if (!day || !time) return 'A reminder needs both a date and a time — set the other one, or clear both.';
    return new Date(`${day}T${time}:00`) <= now ? 'That reminder time has already passed — pick a later one, or clear it.' : '';
}

// An edit whose task or activity is no longer in the member's list (deleted, or given to another member): never sent — the
// task rail sent it as a new task.
export const TASK_GONE_SAVE_WORDS = 'Not saved — this task is no longer in your list (it may have been deleted, or given to another member). Copy anything you typed before you close.';
export const TASK_GONE_WORDS = "This task isn't in your list — it may have been deleted, or it belongs to another member.";
