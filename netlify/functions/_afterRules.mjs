// _afterRules.mjs — the row a save answers with once the org's rules have run (state §0.358; guide §18b182).
//
// A save that fires rules waits for them, and a rule can change the deal it ran on (update_field). Answered with the row as
// the save wrote it, the screen held the deal from before the rule and its next save — the deal window sends its whole form —
// wrote the rule's value away; and a save that landed while the rules ran was put back on the screen by the older answer. So
// the row is read again, in the org.
//
// The save has landed: a failed read is logged and answers the row as written (guide §18b138 rule 3). So does a row that is
// gone, or one the caller may no longer read — handed to another rep, by this save or since: `mayRead` is the list's own rule
// (a deal: dealVisibleTo; a task: the tasks GET's), asked of the row as it stands.
import { db } from '../../db/index.js';
import { and, eq } from 'drizzle-orm';
import { faultOf } from './_faults.mjs';

export async function asItStands(table, row, orgId, mayRead) {
    try {
        const [now] = await db.select().from(table).where(and(eq(table.id, row.id), eq(table.orgId, orgId)));
        return now && await mayRead(now) ? now : row;
    } catch (err) {
        console.error('the saved row could not be read after its rules:', faultOf(err));
        return row;
    }
}
