// _openDeals.mjs — the open deals that keep a contact or an account from being
// deleted (state §0.178; Jeff: "Block it").
//
// The rule is the screens' own — src/utils/contactDeals.js decides what an open
// deal is and when a deal names a contact — read here over the org's deals,
// because a rep's screen holds only the deals the rep may see: a contact the rep
// owns can be on a deal the rep cannot see. contacts.mjs and accounts.mjs ask
// before they delete, and refuse with 409.
import { db } from '../../db/index.js';
import { opportunities, accounts } from '../../db/schema.js';
import { and, eq, or, ilike, isNull, notInArray, sql } from 'drizzle-orm';
import { CLOSED_STAGES } from '../../src/utils/stageOrder.js';
import { notMerged } from './_mergedDelete.mjs';
import { isOpenDeal, dealNamesContact } from '../../src/utils/contactDeals.js';
import { openDealHolding, openDealOfEvery, tiesOf } from '../../src/utils/dealHolds.js';   // the account a deal with no id holds: the screen's rule (state §0.383)

const DEAL_COLUMNS = {
    id: opportunities.id,
    opportunityName: opportunities.opportunityName,
    account: opportunities.account,
    accountId: opportunities.accountId,
    stage: opportunities.stage,
    contactIds: opportunities.contactIds,
    contacts: opportunities.contacts,
};

// ILIKE's wildcards in a name are literal characters.
const likeLiteral = (s) => String(s).replace(/[\\%_]/g, (c) => '\\' + c);

const nameOf = (c) => [c?.firstName, c?.lastName].filter(Boolean).join(' ').trim();

/** The first open deal in the org that names the contact — by id or by its legacy name — or null. */
export async function openDealNamingContact(orgId, contact) {
    const byId = sql`${opportunities.contactIds} @> ${JSON.stringify([contact.id])}::jsonb`;
    const name = nameOf(contact);
    const named = name ? or(byId, ilike(opportunities.contacts, `%${likeLiteral(name)}%`)) : byId;
    const rows = await db.select(DEAL_COLUMNS).from(opportunities).where(and(eq(opportunities.orgId, orgId), named));
    return rows.find((o) => isOpenDeal(o) && dealNamesContact(o, contact)) || null;
}

/** The first open deal in the org that names any of these contacts, or null (the org-wide clear). */
export async function openDealNamingAnyContact(orgId, contactRows) {
    if (!contactRows.length) return null;
    const rows = await db.select(DEAL_COLUMNS).from(opportunities).where(eq(opportunities.orgId, orgId));
    return rows.find((o) => isOpenDeal(o) && contactRows.some((c) => dealNamesContact(o, c))) || null;
}

/** { deal, ties }: the first open deal in the org that keeps the account — linked by its id, or, with no id, the deal
 *  accountForDeal puts on it (state §0.383: one live account of its name, never either of two) — or null; and the deals
 *  it lets go only because a twin stands (tiesOf), which the delete's batch holds (tiesStill). The org's accounts are
 *  read whole, merged-away ones too: a name only a merged-away account has leads to the account it was merged into. */
export async function openDealOfAccount(orgId, account) {
    const [rows, orgAccounts] = await Promise.all([
        db.select(DEAL_COLUMNS).from(opportunities).where(and(
            eq(opportunities.orgId, orgId),
            or(eq(opportunities.accountId, account.id), isNull(opportunities.accountId)),
        )),
        db.select({ id: accounts.id, name: accounts.name, mergeArchived: accounts.mergeArchived, mergedIntoId: accounts.mergedIntoId })
            .from(accounts).where(eq(accounts.orgId, orgId)),
    ]);
    const deal = openDealHolding(account, rows, orgAccounts);
    return { deal, ties: deal ? [] : tiesOf(account, rows, orgAccounts) };
}

// A delete's batch statement holding the ties it was judged by (state §0.383; the review, 21 Dec: two deletes at once of
// both twins each saw the other standing, and the deal was left on none): the account and every account a tie rests on,
// live in this org, locked in id order — so two deletes of twins at once queue, never deadlock — and, for each tie, one of
// the others still standing so (by the name it was read by where it was read by name); none, and 1/0 aborts the batch,
// nothing deleted (tieRefusal says why). The batch's first statement, before the account's own claim; none with no ties.
const otherStill = (r) => (r.name === null ? sql`l.id = ${r.id}` : sql`(l.id = ${r.id} and l.name = ${r.name})`);
export const tiesStill = (orgId, id, ties) => (!ties?.length ? [] : [db.execute(sql`with l as (select ${accounts.id} as id, ${accounts.name} as name from ${accounts} where ${accounts.orgId} = ${orgId} and ${accounts.mergeArchived} is not true and ${accounts.id} in (${sql.join([id, ...new Set(ties.flatMap((t) => t.others.map((r) => r.id)))].map((x) => sql`${x}`), sql`, `)}) order by ${accounts.id} for update) select 1 / (case when ${sql.join(ties.map((t) => sql`exists (select 1 from l where ${sql.join(t.others.map(otherStill), sql` or `)})`), sql` and `)} then 1 else 0 end)`)]);

// An open deal linked to the record by its id, asked in the delete's own batch after the claim that holds its row (state
// §0.395; the batch plan's step 50): one linked between the check and the write. (A merge into the record that landed since hands
// it deals by name too: the claim holds the record's stamp, which a merge moves — stampStill.) 1/0 aborts the batch, nothing deleted. A deal is
// open by the one rule (isOpenDeal: any stage but the two closes; a stored deal always has one).
const openNow = () => notInArray(opportunities.stage, CLOSED_STAGES);
const noOpenDeal = (orgId, on) => db.execute(sql`select 1 / (case when exists (select 1 from ${opportunities} where ${and(eq(opportunities.orgId, orgId), on, openNow())}) then 0 else 1 end)`);
export const noOpenDealOn = (orgId, accountId) => noOpenDeal(orgId, eq(opportunities.accountId, accountId));
export const noOpenDealNaming = (orgId, contactId) => noOpenDeal(orgId, sql`${opportunities.contactIds} @> ${JSON.stringify([contactId])}::jsonb`);

/** After a refused delete batch: the account still standing, live, in this org, asked again — a deal keeps it now (its twin
 *  went, or a merge handed it one), the open-deal refusal; else said in words, nothing deleted. null where the
 *  account is gone or merged away into one that stands (the delete's own answers). */
export async function tieRefusal(orgId, id, headers) {
    const [still] = await db.select({ id: accounts.id, name: accounts.name }).from(accounts)
        .where(and(eq(accounts.id, id), eq(accounts.orgId, orgId), notMerged(accounts)));
    if (!still) return null;
    const { deal } = await openDealOfAccount(orgId, still);
    if (deal) return openDealRefusal(headers, `This account has an open deal ("${dealLabel(deal)}"). Close the deal, or move it to another account, before deleting.`);
    return { statusCode: 409, headers, body: JSON.stringify({ error: 'This account, or another of its name, changed while this delete was made — nothing was deleted. Try again.', code: 'stale' }) };
}

/** The first open deal in the org linked to any of these accounts, or with no id naming any of them as a name is read —
 *  case, spacing and punctuation aside, twins and merged-away ones too (dealHolds.js openDealOfEvery, state §0.383) — or
 *  null (the org-wide clear). */
export async function openDealOfAnyAccount(orgId, accountRows) {
    if (!accountRows.length) return null;
    const rows = await db.select(DEAL_COLUMNS).from(opportunities).where(eq(opportunities.orgId, orgId));
    return openDealOfEvery(accountRows, rows);
}

/** A deal as a refusal names it. */
export const dealLabel = (deal) => deal.opportunityName || deal.account || 'a deal';

/** The refusal a delete answers with when an open deal holds the record — 409. A contact's
 *  names no deal: a rep may own a contact on a deal the rep cannot see. */
export const openDealRefusal = (headers, error) => ({
    statusCode: 409,
    headers,
    body: JSON.stringify({ error }),
});
