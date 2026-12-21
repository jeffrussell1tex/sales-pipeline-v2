// The created date a delete answers and its Undo's restore writes back, for accounts, contacts, tasks and activities
// (state §0.316, §0.317; Jeff, 1 Dec: "Yes, all three"; accounts.mjs reads it here since §0.383). As text, never a Date: the app's driver
// reads a `timestamp without time zone` in the function process's own time zone (state §0.91), so a date read as a
// Date and written again moved by the zone's offset.
import { sql } from 'drizzle-orm';

// A DELETE's `.returning(...)` field: the row's created date as 'YYYY-MM-DD HH24:MI:SS.US' — to_char's pattern, read
// the same under every DateStyle (`::text` printed in the session's, which restoredCreated refuses unless ISO; state
// §0.383, OPEN_ITEMS "Left by §0.316" (c)). A date it cannot print as that — before year 1, past 9999, either infinity
// (each outside those bounds) — is none (null): its Undo is dated the Undo, as a restore naming no date is, never refused whole.
export const createdAtTextOf = (table) => sql`case when ${table.createdAt} >= '0001-01-01'::timestamp and ${table.createdAt} < '10000-01-01'::timestamp then to_char(${table.createdAt}, 'YYYY-MM-DD HH24:MI:SS.US') end`;

// The insert's created date for a restore whose text `restoredCreated` took ({ text }): that text, never later than
// now (`localtimestamp`, the clock the column's `now()` default writes); none named (null), the column's default.
export const createdAtWrite = (created) => (created ? { createdAt: sql`least(${created.text}::timestamp, localtimestamp)` } : {});
