// A job saved by hand for a won deal two customers stand for names one of them (state §0.319; OPEN_ITEMS §4.4 — Jeff,
// 1 Dec: "Check job saves on the server", "Pick one of them"). The deal's customers found by the one rule quote -> job
// reads (src/utils/dispatchCustomer.js customerForDeal), over this org's customers and accounts — every one, as quote ->
// job reads them, never a rep's narrowed lists — and the job's customer held to them (jobDealCustomer).
import { db } from '../../db/index.js';
import { opportunities, dispatchCustomers, accounts } from '../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { customerForDeal, jobDealCustomer } from '../../src/utils/dispatchCustomer.js';

// The 409's body (error, code 'dealCustomers', customers), or null. A deal of no row here answers null: checkLinks refused
// one named anew before this, and one the job already holds is never asked again.
export async function jobDealRefusal(orgId, opportunityId, customerId) {
    if (!opportunityId) return null;
    const [opp] = await db.select().from(opportunities).where(and(eq(opportunities.id, opportunityId), eq(opportunities.orgId, orgId))).limit(1);
    if (!opp) return null;
    const orgCustomers = await db.select({ id: dispatchCustomers.id, name: dispatchCustomers.name, accountId: dispatchCustomers.accountId,
        customerNumber: dispatchCustomers.customerNumber }).from(dispatchCustomers).where(eq(dispatchCustomers.orgId, orgId));
    const orgAccounts = await db.select({ id: accounts.id, name: accounts.name, mergeArchived: accounts.mergeArchived,
        mergedIntoId: accounts.mergedIntoId, parentAccountId: accounts.parentAccountId }).from(accounts).where(eq(accounts.orgId, orgId));
    return jobDealCustomer(customerForDeal(orgCustomers, opp, orgAccounts), customerId);
}
