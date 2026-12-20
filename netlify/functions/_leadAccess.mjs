// _leadAccess.mjs — which leads reach a caller, beside the read scope of their role (crmReadScope, src/utils/roles.js). The
// leads list asks it, and a claim request (lead-requests.mjs, state §0.373): a rep may ask only for a lead their list shows.
import { db } from '../../db/index.js';
import { settings as settingsTable } from '../../db/schema.js';
import { eq } from 'drizzle-orm';

// Read-side policy: may reps see unassigned leads? Admin-set, org-wide,
// default TRUE — an absent key means "never configured" and must reproduce the
// standing policy (unassigned visible to everyone), so flipping this on deploy
// changes nothing for any existing org.
//
// This flag decides what a rep is SHOWN, so a failed read must not silently pick
// a fail direction in either sense; it throws to the handler's outer catch and the
// request 500s instead of guessing.
export async function getUnassignedLeadsVisible(orgId) {
    const [row] = await db.select().from(settingsTable).where(eq(settingsTable.orgId, orgId));
    return row?.extra?.unassignedLeadsVisibleToReps ?? true;
}
