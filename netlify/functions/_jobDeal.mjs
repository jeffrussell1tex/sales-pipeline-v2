// Who a job's customer is (state §0.319, §0.444): the one reader of the rule in src/utils/dispatchCustomer.js, over this org's
// customers and accounts — every one, never a rep's narrowed lists. quote -> job, New Job's create, its ask and the Jobs
// editor's save all read it here, so they cannot answer one deal two ways. And the hold a batch that MAKES a customer opens
// with: two of them at once each read no customer of the name, and made two.
import { db } from '../../db/index.js';
import { opportunities, dispatchCustomers, dispatchServiceLocations, accounts, auditLog } from '../../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { crmReadScope } from '../../src/utils/roles.js';
import { fitColumn } from '../../src/utils/columnFit.js';
import { survivorOf } from '../../src/utils/pickLink.js';
import { customerForDeal, jobDealCustomer, dealCustomerRefusal, typedCustomerRefusal } from '../../src/utils/dispatchCustomer.js';
import { ADDRESS } from '../../src/utils/jobAddress.js';
import { auditValues, getCallerId, rowLock } from './_lib.mjs';

// The org's customers as the rule reads them, in one value: any customer made, renamed, linked or deleted since changes it.
const MARK = sql`md5(string_agg(jsonb_build_array(${dispatchCustomers.id}, ${dispatchCustomers.name}, ${dispatchCustomers.accountId})::text, ',' order by ${dispatchCustomers.id}))`;

/** The org's customers and accounts, whole, and the customers' mark — read BEFORE the lists it guards, so a customer made
 * between the two reads is seen by one of them. */
export async function customerLists(orgId) {
    const [{ mark = null } = {}] = await db.select({ mark: MARK }).from(dispatchCustomers).where(eq(dispatchCustomers.orgId, orgId));
    const customers = await db.select({ id: dispatchCustomers.id, name: dispatchCustomers.name, accountId: dispatchCustomers.accountId,
        customerNumber: dispatchCustomers.customerNumber }).from(dispatchCustomers).where(eq(dispatchCustomers.orgId, orgId));
    const orgAccounts = await db.select({ id: accounts.id, name: accounts.name, mergeArchived: accounts.mergeArchived,
        mergedIntoId: accounts.mergedIntoId, parentAccountId: accounts.parentAccountId, ownerId: accounts.ownerId }).from(accounts).where(eq(accounts.orgId, orgId));
    return { mark, customers, accounts: orgAccounts };
}

/** The account of this id the org holds live, or null: a link names no other (one deleted since, or merged away). */
export const liveAccountOf = (lists, id) => (id ? lists.accounts.find((a) => a.id === id && a.mergeArchived !== true) || null : null);

/** The live account a customer links to, by its id, or null: a job moved to that customer takes it (state §0.445). */
export async function accountOfCustomer(orgId, customerId) {
    const [held] = await db.select({ accountId: dispatchCustomers.accountId }).from(dispatchCustomers).where(and(eq(dispatchCustomers.id, customerId), eq(dispatchCustomers.orgId, orgId)));
    const [account] = held?.accountId
        ? await db.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.id, held.accountId), eq(accounts.orgId, orgId), sql`${accounts.mergeArchived} is not true`)) : [];
    return account?.id ?? null;
}

/** A deal's customer (opp: its row, or null): `found` — customerForDeal's answer — with the live account a customer made for
 * the deal links to (`account`; `linkTo`, its id or null), and the lists it was read from. */
export async function customerOfDeal(orgId, opp) {
    const lists = await customerLists(orgId);
    const found = customerForDeal(lists.customers, opp, lists.accounts);
    const account = liveAccountOf(lists, found.accountId);
    return { found, linkTo: account?.id ?? null, account, lists };
}

/** The same by the deal's id, with its row; null when this org holds no such deal. */
export async function customerOfDealId(orgId, opportunityId) {
    const [opp] = await db.select().from(opportunities).where(and(eq(opportunities.id, opportunityId), eq(opportunities.orgId, orgId))).limit(1);
    return opp ? { opp, ...(await customerOfDeal(orgId, opp)) } : null;
}

// A job saved by hand for a won deal two customers stand for names one of them (state §0.319; OPEN_ITEMS §4.4 — Jeff,
// 1 Dec: "Check job saves on the server", "Pick one of them"): the 409's body (error, code 'dealCustomers', customers), or
// null. A deal of no row here answers null: checkLinks refused one named anew before this, and one the job already holds
// is never asked again.
export async function jobDealRefusal(orgId, opportunityId, customerId) {
    const whose = opportunityId ? await customerOfDealId(orgId, opportunityId) : null;
    return whose ? jobDealCustomer(whose.found, customerId) : null;
}

/** The name a customer made for a deal takes: its live account's, else the text the deal holds. */
const madeNameOf = ({ opp, account }, fallback = '') => fitColumn(dispatchCustomers.name,
    [account?.name, opp?.account, fallback, opp?.opportunityName].map((v) => String(v ?? '').trim()).find(Boolean) || 'Customer');

// Which accounts the caller may open: the accounts GET's rule (crmReadScope — a rep her own by owner id and the unassigned).
async function opensOf(auth) {
    const scope = crmReadScope(auth.userRole);
    if (scope !== 'own') return () => scope === 'all';
    const callerId = await getCallerId(auth.userId, auth.orgId);
    return (a) => !a.ownerId || a.ownerId === callerId;
}

/** The name a customer made for a deal takes, as the caller may read it: an account she may not open names none (the deal's own
 * text does). The ask promises it, and New Job and quote -> job store it. */
export async function madeNameFor(auth, { opp, account }, fallback = '') {
    return madeNameOf({ opp, account: account && (await opensOf(auth))(account) ? account : null }, fallback);
}

/** What a refusal of the rule answers: { error, customers | accounts } — the records it is over, each { id, name } (a
 * customer its number too). `where`: 'server' (what to change before pressing again), 'screen' (pick from the list), or
 * 'typed' (a name typed in New Job). An account the caller may not open is neither named nor its id answered. */
export async function refusalOf(auth, result, lists, where = 'server') {
    const overCustomers = result.refusal === 'many' && result.of !== 'account';
    const said = (r) => (where === 'typed' ? typedCustomerRefusal(r) : dealCustomerRefusal(r, where));
    if (overCustomers && !result.mergedAccount) return { error: said(result), customers: customersIn(result) };
    const opens = await opensOf(auth);
    const survivors = result.refusal === 'merged' ? result.matches.map((a) => survivorOf(a, lists.accounts)).filter(Boolean) : [];
    const gone = result.mergedAccount ? lists.accounts.filter((a) => String(a.name ?? '').trim() === result.mergedName) : [];
    const shown = { ...result, ...(survivors.every(opens) ? {} : { into: '' }), ...(gone.every(opens) ? {} : { mergedName: result.text }) };
    return overCustomers ? { error: said(shown), customers: customersIn(result) }
        : { error: said(shown), accounts: (result.matches || []).filter(opens).map(({ id, name }) => ({ id, name })) };
}
const customersIn = (result) => (result.matches || []).map(({ id, name, customerNumber }) => ({ id, name, customerNumber }));

/** What New Job's form shows for its deal: the one customer that stands for it, or the name one would be made under, or why
 * none can be chosen — the create's own answer, asked before the press. */
export async function dealAsk(auth, whose) {
    const { found, lists } = whose;
    const c = found.customer;
    if (c) return { customer: { id: c.id, name: c.name, customerNumber: c.customerNumber ?? null, accountId: c.accountId ?? null }, makes: null, refusal: null };
    if (found.refusal) return { customer: null, makes: null, refusal: await refusalOf(auth, found, lists, 'screen') };
    return { customer: null, makes: await madeNameFor(auth, whose), refusal: null };
}

// ── What a batch that makes or names a customer opens with (state §0.444) ────

/** One batch of an org making a customer at a time: the second waits here for the first. */
export const customersLock = (orgId) => db.execute(sql`select pg_advisory_xact_lock(hashtext(${`dispatchCustomers:${orgId}`}))`);

/** The lock, then — each a statement of its own, so it sees what the batch it waited for made — that the org's customers are
 * as they were read (`mark`), and the account the made one links to is still live. Else 1 / 0 (batchLost), nothing written. */
export const customersAsRead = (orgId, mark, accountId) => [
    customersLock(orgId),
    db.execute(sql`select 1 / (case when (select ${MARK} from ${dispatchCustomers} where ${dispatchCustomers.orgId} = ${orgId}) is not distinct from ${mark}::text then 1 else 0 end)`),
    ...(accountId ? [db.execute(sql`select 1 / (case when exists (select 1 from ${accounts} where ${accounts.id} = ${accountId} and ${accounts.orgId} = ${orgId}
        and ${accounts.mergeArchived} is not true) then 1 else 0 end)`)] : []),
];

/** A record a job names, held to the end of the batch (its delete waits), and still there — under this customer, where one
 * is named. Else 1 / 0, nothing written: a job was stored on a customer deleted since its check. */
export const stillThere = (table, id, orgId, customerId = null) => [
    rowLock(table, id, orgId),
    db.execute(sql`select 1 / (case when exists (select 1 from ${table} where ${table.id} = ${id} and ${table.orgId} = ${orgId}${customerId ? sql` and ${table.customerId} = ${customerId}` : sql``}) then 1 else 0 end)`),
];

/** An address of the org a save stands on, held likewise, and still as it was read — its customer's, its street, city, state and
 * ZIP: one corrected in between would send this job to another street (state §0.445). */
export const placeAsRead = (orgId, row) => [
    rowLock(dispatchServiceLocations, row.id, orgId),
    db.execute(sql`select 1 / (case when exists (select 1 from ${dispatchServiceLocations} where ${dispatchServiceLocations.id} = ${row.id} and ${dispatchServiceLocations.orgId} = ${orgId}
        and ${dispatchServiceLocations.customerId} = ${row.customerId} and ${sql.join(ADDRESS.map((k) => sql`${dispatchServiceLocations[k]} is not distinct from ${row[k] ?? null}::text`), sql` and `)}) then 1 else 0 end)`),
];

/** The audit rows of a batch that makes records, its last statement (state §0.445): written after the commit, one that failed
 * left a customer or a job nobody was said to have made. Each text cut to its column — here one too long would undo the rest. */
export const auditsWith = (orgId, userId, userName, list) => db.insert(auditLog).values(list.filter(Boolean).map((f) =>
    Object.fromEntries(Object.entries(auditValues(orgId, { ...f, userId, userName })).map(([k, v]) => [k, fitColumn(auditLog[k], v)])))).returning();
