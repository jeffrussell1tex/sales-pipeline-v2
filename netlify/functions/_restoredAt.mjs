// The created date a delete answers and its Undo's restore writes back, for contacts, tasks and activities (state
// §0.317; Jeff, 1 Dec: "Yes, all three" — accounts.mjs holds its own, §0.316). As text, never a Date: the app's driver
// reads a `timestamp without time zone` in the function process's own time zone (state §0.91), so a date read as a
// Date and written again moved by the zone's offset.
import { sql } from 'drizzle-orm';

// A DELETE's `.returning(...)` field: the row's created date as Postgres prints it.
export const createdAtTextOf = (table) => sql`${table.createdAt}::text`;

// The insert's created date for a restore whose text `restoredCreated` took ({ text }): that text, never later than
// now (`localtimestamp`, the clock the column's `now()` default writes); none named (null), the column's default.
export const createdAtWrite = (created) => (created ? { createdAt: sql`least(${created.text}::timestamp, localtimestamp)` } : {});
