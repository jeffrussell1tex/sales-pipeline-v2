// The created date a delete's Undo puts back (state §0.316, accounts — Jeff, 1 Dec: "Yes, restore it"; §0.317,
// contacts, tasks and activities — Jeff, 1 Dec: "Yes, all three"). Each DELETE answers the row's created date as
// text — `to_char(created_at, 'YYYY-MM-DD HH24:MI:SS.US')` since §0.383 (_restoredAt.mjs createdAtTextOf: the same under
// every DateStyle, none for a date outside years 1-9999), of a `timestamp without time zone` — and a restore writes that text back as
// it is (accounts.mjs an Admin's; contacts.mjs, tasks.mjs and activities.mjs any role's that may delete). Never a
// Date: the app's driver reads that column in the function process's own time zone (state §0.91), so a date read as
// a Date and written again moved by the zone's offset — the round trip §0.198 took out. Pure: the server's rule and
// the Undo's body, run by tests/restore-created.test.mjs.

export const CREATED_TEXT_WORDS = 'The created date to put back is not one this app wrote — nothing was saved.';

// 'YYYY-MM-DD HH:MM:SS', then a fraction of 1 to 6 digits when the seconds are not whole — as Postgres prints one.
const STAMP_RE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})(\.\d{1,6})?$/;

const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const daysIn = (y, m) => [31, leap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

// What a restore's body names: null when it names none (undefined or null — a tab loaded before §0.316, whose
// Undo sends the delete's answer without it: the column's default, the Undo's moment, dates the row);
// { text } for a date as Postgres prints one, a real day and time; anything else { error } — never read as none,
// never cast (a malformed one cast to a timestamp is the database's error, a 500).
export function restoredCreated(value) {
    if (value === undefined || value === null) return null;
    const m = typeof value === 'string' ? STAMP_RE.exec(value) : null;
    if (!m) return { error: CREATED_TEXT_WORDS };
    const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
    if (y < 1 || mo < 1 || mo > 12 || d < 1 || d > daysIn(y, mo) || h > 23 || mi > 59 || s > 59) return { error: CREATED_TEXT_WORDS };
    return { text: value };
}

// The body a contact's, task's or activity's Undo re-posts (state §0.317): the row as the screen held it, marked a
// restore, naming the created date its delete answered — as text, the delete's own; none when the answer named none
// (a server before §0.317, or no answer read), the row then dated the Undo. A date the screen's row holds is never
// sent as one: its `createdAt` came through the driver's Date, and the server reads no `createdAt` from a body.
// A merge mark likewise (state §0.389): the one the delete answered, never the screen's.
export function restoreBody(row, answer) {
    const { createdAtText: _held, mergeArchived: _merged, mergedIntoId: _into, ...rest } = row || {};
    const text = typeof answer?.createdAtText === 'string' ? answer.createdAtText : null;
    return { ...rest, restore: true, ...(text ? { createdAtText: text } : {}), ...mergeMarkOf(answer) };
}

// The merge mark a delete answered — the record was merged away, into which — or none ({}).
export const mergeMarkOf = (answer) => (answer?.mergeArchived === true && answer.mergedIntoId ? { mergeArchived: true, mergedIntoId: answer.mergedIntoId } : {});
