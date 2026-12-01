// The created date a delete's Undo puts back (state §0.316; Jeff, 1 Dec: "Yes, restore it"). The accounts DELETE
// answers the row's created date as Postgres prints it — `created_at::text`, a `timestamp without time zone` — and an
// Admin's restore writes that text back as it is (accounts.mjs). Never a Date: the app's driver reads that column in
// the function process's own time zone (state §0.91), so a date read as a Date and written again moved by the
// zone's offset — the round trip §0.198 took out. Pure: the server's rule, run by tests/restore-created.test.mjs.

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
