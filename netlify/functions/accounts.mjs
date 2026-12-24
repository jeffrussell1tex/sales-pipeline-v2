import { db } from '../../db/index.js';
import { accounts, settings as settingsTable, opportunities, contacts } from '../../db/schema.js';
import { eq, asc, and, or, isNull, inArray, sql, getTableColumns } from 'drizzle-orm';
import { verifyAuth, requireRole, canSeeAll, isReadOnly, requireWrite } from './auth.mjs';
import { isRecordId, fitRefusal, batchRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { crmReadScope } from '../../src/utils/roles.js';
import { dealVisibleTo } from '../../src/utils/roles.js';   // the deals read rule, as the deals GET reads it (state §0.384)
import { dealReadContext } from './_dealAccess.mjs';   // what a move answers, by the deals read rule (state §0.384)
import {
    serverErrorBody, writeAudit, writeAudits, getCallerId, bulkUpsert, bulkInsert, assertOwnership,
    rekeyBulkOwners, ambiguousOwnerResponse,
    ownerDecided, ownersDecided, ownerAnswer,   // the owner a save names, one rule (state §0.365; an import's rows §0.369)
    ownIdTaken, ownerWriteFilter, missedWrite, ownerClaim, claimRefused, batchLost, stampAsRead, stampStill,
} from './_lib.mjs';
import { ownerColumnOf, mayMutate } from './_ownership.mjs';
import { deletionAudit, updateAudit, createAudit, bulkAudit } from './_audit.mjs';
import { openDealOfAccount, openDealOfAnyAccount, openDealRefusal, dealLabel, tiesStill, tieRefusal, noOpenDealOn } from './_openDeals.mjs';
import { notMerged, mergedDeleteRefusal, mergedPutRefusal, survivorSeenBy, mergedAwayIds, mergedApart, mergeMarkBack } from './_mergedDelete.mjs';   // a merged-away account is never deleted (state §0.282), nor saved over (§0.389)
import { partialRows, cellsStanding } from './_sanitize.mjs';
import { checkOf, checkPassedOf, checkNotListOf, checkOwnersOnlyOf } from '../../src/utils/importCheck.js';   // the import's owner check (state §0.369)
import { checkBulkLinks, clearStrayLinks, accountNameTwin, accountNameStill, accountNameTwins, accountNamesStill, treeLock, placeStill } from './_links.mjs';
import { NAME_TAKEN, accountNameKey, nameTakenWords, importNameTakenWords } from '../../src/utils/pickLink.js';   // one account of a name (state §0.378)
import { placeAccount, placeBulkRows, restorePlace, placeRests, liftedBelow, tierChanges, sitesMade, movedSinceDelete } from '../../src/utils/accountParent.js';
import { searchKey } from '../../src/utils/searchMatch.js';
import { restoredCreated } from '../../src/utils/restoredCreated.js';
import { createdAtTextOf } from './_restoredAt.mjs';   // a delete's created date, as text read alike under every DateStyle (state §0.383)
import { alias } from 'drizzle-orm/pg-core';   // the lift reads each sub-account as it stood, in its own statement (state §0.383)
// An account's LinkedIn address a write names anew is a web address (state §0.334; Jeff, 6 Dec: "Print windows + all
// links"): refused naming the field, nothing written, unless the row holds it as sent (linkHrefs.js linkedInRefused).
import { LINKEDIN_REFUSED, linkedInRefused } from '../../src/utils/linkHrefs.js';
import { fitColumn } from '../../src/utils/columnFit.js';   // a Settings list's name, cut to its column (state §0.335)

// Whether the caller may open an account: the GET's read rule, their own id read once.
const mayOpenOf = async ({ userId, orgId, userRole }) => {
    const scope = crmReadScope(userRole), callerId = scope === 'own' ? await getCallerId(userId, orgId) : null;
    return (twin) => scope === 'all' || (scope === 'own' && (!twin.ownerId || twin.ownerId === callerId));
};
// A name another live account of the org has (state §0.378; Jeff, 15 Dec, Q22: "A"): refused, nothing written — the
// account named, with its id, where the caller may open it (the GET's read rule), else only that one exists (Q23's words).
async function nameTakenAnswer(twin, { headers, ...caller }) {
    const canOpen = (await mayOpenOf(caller))(twin);
    return { statusCode: 409, headers, body: JSON.stringify({ error: nameTakenWords({ name: twin.name, canOpen }), code: NAME_TAKEN, field: 'name', ...(canOpen ? { id: twin.id } : {}) }) };
}
// An import's rows of a name another account has, or two of them share (state §0.447; the same answers): each refused by its row,
// [{ id, error }], the others written. Two of one request are the app's own refusal at Preview; here a request made by hand.
async function namesTakenOf(rows, caller) {
    const twins = await accountNameTwins(caller.orgId, rows);
    const mayOpen = twins.size ? await mayOpenOf(caller) : null;
    const times = new Map();
    for (const r of rows) times.set(accountNameKey(r.name), (times.get(accountNameKey(r.name)) || 0) + 1);
    return rows.filter((r) => accountNameKey(r.name)).flatMap(({ id, name }) => {
        const held = twins.get(id), open = held?.find(mayOpen);
        if (held) return [{ id, error: importNameTakenWords({ name: open?.name, canOpen: !!open }) }];
        return times.get(accountNameKey(name)) > 1 ? [{ id, error: `Two rows of this import make “${String(name).trim()}”. Keep one of them.` }] : [];
    });
}
const NAME_RACE = 'An account of this name was being saved at the same moment — try again.';
// The accounts a parent was judged on moved, merged or were re-tiered while the save was made (placeStill, state §0.395): judged
// once more on the accounts as they stand — its real refusal, or it lands — then this.
const PLACE_RACE = 'The accounts around this one changed while this was saving. Nothing was saved — try again.';
const PLACE_RACE_ROWS = 'The accounts around these rows changed while they were saving — import these rows again.';   // a parent, or a name (§0.447)
const placeRace = (headers, error = PLACE_RACE) => ({ statusCode: 409, headers, body: JSON.stringify({ error, code: 'stale' }) });

// A bulk create's parent: a live account of this org, or one of the batch's own (state §0.199). One merged
// away is refused, as the single save's placeAccount refuses it (§0.198); then the rest of the single save's
// rule, row by row — no site, no loop, the tier that fits (placeBulkRows, state §0.215).
const PARENT_LINK = [{ key: 'parentAccountId', kind: 'account', follow: false }];

// A bulk overwrite moves no account and renames none (state §0.215 — Jeff, 29 Oct, Q9: "Refuse it"): a move runs
// the parent rule, re-fits the branch and moves deals up off a site (D21, D22), and a rename carries the new name
// to the deals and contacts linked by id — the single PUT does each, after its ownership check; a batch would do
// them for rows the caller was refused. The CSV's overwrite sends neither its Parent Account nor its name
// (ModalLayer.jsx).
const BULK_MOVE = 'An overwrite never moves an account — move each one on its own page.';
const BULK_RENAME = 'An overwrite never renames an account — rename each one on its own page.';

// ── Website normalizer ────────────────────────────────────────────────────────
// Unwraps markdown links — e.g. "[www.x.com](https://www.x.com)" -> "https://www.x.com"
// — and trims whitespace so junk never lands in the DB. Normal URLs pass through
// untouched. Keeps the website field clean for display AND for domain-based
// duplicate detection (see duplicates.mjs domainOf).
const cleanWebsite = (w) => {
    if (!w || typeof w === 'object') return w || null;   // a list is no address: its column refuses it (state §0.419)
    let s = String(w).trim();
    const md = s.match(/\]\(([^)]+)\)/);   // markdown [text](href) -> href
    if (md) s = md[1].trim();
    return s || null;
};

// ── Territory auto-assign ─────────────────────────────────────────────────────
// Reads assignmentRules from settings and returns territory/rep assignment if a rule matches.
// Rule shape: { field: 'industry'|'verticalMarket'|'name', contains: string, territory: string, rep?: string }
// First matching rule wins. Only runs if 'territory-rules' flag is enabled (default: true).
//
// Split into load + apply so the bulk path can read the rules ONCE for the whole
// import rather than once per row. The bulk POST previously skipped territory
// assignment altogether — every CSV-imported account landed unassigned while an
// identical account created through the UI got a territory, which reads as the
// rules being broken rather than as an import gap.
//
// A read that failed throws (state §0.292): taken for no rules, it stored the account
// with no territory, and nothing applies them later.
async function loadTerritoryRules(orgId) {
    const rows = await db.select().from(settingsTable).where(eq(settingsTable.orgId, orgId));
    if (!rows.length) return null;
    const rules = rows[0].extra?.assignmentRules;
    if (!Array.isArray(rules) || rules.length === 0) return null;
    const featureFlags = rows[0].extra?.featureFlags || {};
    if (featureFlags['territory-rules'] === false) return null;
    return rules;
}

const isText = (v) => typeof v === 'string' && v.trim() !== '';
function applyTerritoryRules(rules, account) {
    if (!rules || account.assignedTerritory) return null;   // already assigned, do not override
    for (const rule of rules) {
        // A rule that is none, or that names no territory or text, is passed over, and only a field that is text is read
        // (state §0.409): one such stored rule made every account write a 500.
        if (!isText(rule?.territory) || !isText(rule.contains)) continue;
        const held = account[rule.field];
        const haystack = isText(held) ? held.toLowerCase() : '';
        if (haystack.includes(rule.contains.toLowerCase())) {
            // The rule's territory and rep as Settings holds them, cut to the account's columns (state §0.335): a longer
            // one stored before the Settings save asked failed every create its rule matched.
            return {
                assignedTerritory: fitColumn(accounts.assignedTerritory, rule.territory),
                assignedRep:       fitColumn(accounts.assignedRep, rule.rep || account.assignedRep || null),
            };
        }
    }
    return null;
}

async function resolveTerritory(orgId, account) {
    if (account.assignedTerritory) return null; // already assigned, do not override
    return applyTerritoryRules(await loadTerritoryRules(orgId), account);
}

// What a move answers is what its caller may read — the answer alone, never where the account stands, so it sits
// outside the parent rule below (state §0.384; OPEN_ITEMS "Left by §0.298" (d)): it re-tiers the
// accounts below the moved one and lifts the deals off any it made a site, whoever owns them — written all the same —
// and answered the accounts by the accounts read rule (every one, or unassigned and the caller's own by owner id, as the
// GET), the deals by the deals read rule (dealVisibleTo, as the deals GET). Read before the write: no read follows it.
const moveSeenBy = async (auth, tree) => {
    const scope = crmReadScope(auth.userRole);
    const callerId = scope === 'own' ? await getCallerId(auth.userId, auth.orgId) : null;
    const owners = new Map(tree.map((a) => [a.id, a.ownerId || null]));
    const ctx = await dealReadContext(auth);
    return {
        account: (r) => scope === 'all' || (scope === 'own' && (!owners.get(r.id) || owners.get(r.id) === callerId)),
        deal: (d) => dealVisibleTo(d, ctx),
    };
};

// ── An account's parent and tier (state §0.198; Jeff, 11 Oct — D3: "No self, no loops, no
// sites"; D18: "Yes, make them 'account'"; D21: "Keep what fits") ──────────────────────────
// The rule is the account rail's own (src/utils/accountParent.js placeAccount), run on THIS
// org's rows: a parent another org holds is not found — the 404 a missing one gets, so
// nothing leaks — and never on the caller's read scope: a rep keeps a parent she can't open
// (D1, D16). A bulk create's rows are placed by the same rule (placeBulkRows, state §0.215); a bulk overwrite
// moves no account (BULK_MOVE).
const orgTreeOf = (orgId) => db.select({
    id: accounts.id, name: accounts.name, parentAccountId: accounts.parentAccountId,
    accountTier: accounts.accountTier, mergeArchived: accounts.mergeArchived,
    ownerId: accounts.ownerId,   // whose each is: a move answers only the re-tiered accounts its caller may read (state §0.384)
}).from(accounts).where(eq(accounts.orgId, orgId));


// Each account's tier as the rule re-fitted it — the accounts under a moved one (D21) — for
// this org's rows only, one update a tier: the statements, which the move they follow sends in
// its own db.batch — all or nothing, as merge.mjs writes (neon-http has no interactive
// transaction). Written one by one after the move had committed, a failure between left a
// business unit under a business unit while the screen said the save had failed. A delete's
// tiers are its own (below): each keyed to the rows as they stand when it runs.
function tierWrites(orgId, changes) {
    return [...new Set(changes.map((c) => c.accountTier))].map((tier) => {
        const ids = changes.filter((c) => c.accountTier === tier).map((c) => c.id);
        return db.update(accounts).set({ accountTier: tier }).where(and(eq(accounts.orgId, orgId), inArray(accounts.id, ids)));
    });
}

// An account below a deleted account's lifted sub-account stands where its tier was worked out
// (accountParent.js liftedBelow) while its parent is chain[0], that one's parent chain[1], … the
// last the account the delete removes — read in the statement itself, a subquery of this org's
// rows a level (state §0.198; the critics, 12 Oct: a delete wrote tiers worked out from a read
// another session's write had made stale).
const standsOn = (orgId, [parentId, ...up]) => and(eq(accounts.parentAccountId, parentId), up.length
    ? inArray(accounts.parentAccountId, db.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.orgId, orgId), eq(accounts.id, parentId), standsOn(orgId, up))))
    : undefined);

// D22 (Jeff, 11 Oct: "Move them up"): a move moves up the deals it would leave on a site — by
// id; by name only where no other live account has the name. When a move makes an account a
// site (accountParent.js sitesMade), the deals on it — by its id, or by its name where a deal
// has no id and no other live account has the name (UKG's twins: neither's by name) — move up to
// the account it then stands under, under that account's name, Site Name the site: this
// org's deals only, in the move's own db.batch, each answering with the deal as written (the
// screen takes them). An account edit has no Undo: moving the account back does not move its
// deals back.
// Both names as they stand when the write runs, the account's own save first in its batch (state §0.395): one renamed since the
// read left the deals under its old name.
const nameNow = (orgId, id) => sql`(select ${accounts.name} from ${accounts} where ${accounts.id} = ${id} and ${accounts.orgId} = ${orgId})`;
const dealLifts = (orgId, made) => made.map((s) => db.update(opportunities)
    .set({ accountId: s.parentId, account: nameNow(orgId, s.parentId), site: nameNow(orgId, s.id), updatedAt: new Date() })
    .where(and(eq(opportunities.orgId, orgId), s.alone
        ? or(eq(opportunities.accountId, s.id), and(isNull(opportunities.accountId), eq(opportunities.account, s.storedName)))
        : eq(opportunities.accountId, s.id)))
    .returning({ id: opportunities.id, accountId: opportunities.accountId, account: opportunities.account, site: opportunities.site, ownerId: opportunities.ownerId, salesRep: opportunities.salesRep }));   // whose: the answer is the caller's to read (state §0.384)

// The tier the deleted account's own parent has as the delete runs, beside the row it answers (state §0.389): its Undo is held
// to it (accountParent.js restorePlace). The deleted row's column named by its table — a RETURNING prints a bare one, which
// inside the subquery would be the parent's own.
const parentTierOf = (orgId) => sql`(select p.account_tier from ${accounts} p where p.id = "accounts"."parent_account_id" and p.org_id = ${orgId})`;

// A parent placeAccount refused: the rail shows the error (useAccounts reads data.error).
const refusedPlace = (placed, headers) => ({ statusCode: placed.status, headers, body: JSON.stringify({ error: placed.error }) });

export const handler = async (event) => {
    const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' };
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error, ...(auth.code ? { code: auth.code } : {}) }) };
    const { userId, orgId, userRole, managedReps } = auth;

    // Server-side role enforcement: ReadOnly can never mutate, regardless of
    // what the client UI allows. Runs before any handler logic.
    // Shared write gate. Denies ReadOnly AND Technician: a technician's only
    // write capability is the field whitelist in dispatch-jobs.mjs, so they must
    // not be able to mutate CRM records. Previously this checked isReadOnly
    // alone, which would have granted a new role full write access by default.
    const forbidden = requireWrite(auth, event, headers);
    if (forbidden) return forbidden;
    // The restore mark (a delete's Undo, below) is honoured for an Admin alone: only an Admin
    // deletes (the DELETE's role gate), so only an Admin's Undo sends it. Anyone else's marked
    // write is an ordinary save — the parent rule, the tier that fits, D22's deals moved up — as
    // if it carried no mark (state §0.198; the critics, 12 Oct: a rep's forged mark put an
    // account under a site and stored any tier).
    const mayRestore = userRole === 'Admin';
    // A write whose batch aborted with a name asked (accountNameStill): the account that took the name meanwhile, refused in
    // its words; none found (it went again, or the abort was a rep's claim riding the same batch), the request once more —
    // its ownership check first — then the claim's own answer where it has one (`orElse`), else refused in words.
    const nameLost = async (name, selfId, orElse = null) => {
        const twin = await accountNameTwin(orgId, name, selfId);
        if (twin) return nameTakenAnswer(twin, { userId, orgId, userRole, headers });
        if (!event.nameAgain) return handler({ ...event, nameAgain: true });
        return (orElse && await orElse()) || { statusCode: 409, headers, body: JSON.stringify({ error: NAME_RACE, code: NAME_TAKEN, field: 'name' }) };
    };

    const sanitize = (d) => ({
        id:                d.id,
        name:              d.name              || 'Unnamed Account',
        verticalMarket:    fitColumn(accounts.verticalMarket, d.verticalMarket || null),   // an industry's name, cut to its column (§0.335)
        industry:          fitColumn(accounts.industry, d.industry || null),
        address:           d.address           || null,
        address2:          d.address2          || null,
        city:              d.city              || null,
        state:             d.state             || null,
        zip:               d.zip               || null,
        country:           d.country           || null,
        website:           cleanWebsite(d.website),
        phone:             d.phone             || null,
        accountOwner:      d.accountOwner      || null,
        // A territory's, a rep's and a segment's name as a Settings list gave it, cut to the column (state §0.335).
        assignedRep:       fitColumn(accounts.assignedRep, d.assignedRep || null),
        assignedTerritory: fitColumn(accounts.assignedTerritory, d.assignedTerritory || null),
        parentAccountId:   d.parentAccountId   || null,   // no legacy `parentId`: the parent stored is the parent checked (§0.199)
        accountTier:       d.accountTier       || (d.parentAccountId ? 'business_unit' : 'account'),
        notes:             d.notes             || null,
        doNotContact:      d.doNotContact      === true ? true : false,
        customerTypes:     Array.isArray(d.customerTypes) ? d.customerTypes : [],
        accountSegment:    fitColumn(accounts.accountSegment, d.accountSegment || null),
        // Account Details tab fields
        description:       d.description       || null,
        totalEmployees:    d.totalEmployees     || null,
        annualRevenue:     d.annualRevenue      || null,
        fiscalYearEnd:     d.fiscalYearEnd      || null,
        foundedYear:       d.foundedYear        || null,
        linkedInUrl:       d.linkedInUrl        || null,
        sicCode:           d.sicCode            || null,
        naicsCode:         d.naicsCode          || null,
    });

    try {
        if (event.httpMethod === 'GET') {
            let results = await db.select().from(accounts).where(eq(accounts.orgId, orgId)).orderBy(asc(accounts.name));
            // What the caller may READ (src/utils/roles.js): 'all' for Admin, Manager
            // and a Dispatcher, 'none' for a Technician, 'own' for everyone else. A
            // READ scope only — canSeeAll stays the WRITE authority (guide §18b45).
            const readScope = crmReadScope(userRole);
            if (readScope === 'none') {
                results = [];
            } else if (readScope === 'own') {
                // Rep scoping. This endpoint returned every row in the org to
                // every caller until now — the client filter in App.jsx was the
                // only thing narrowing it, and a client filter is not a boundary.
                //
                // Same predicate as opportunities.mjs: unassigned is visible to
                // everyone, owned rows only to their owner. Keys on the OWNER ID,
                // never the display name — two users sharing a name saw each
                // other's records, and renaming one detached theirs (18b22).
                //
                // A caller with no roster row stays null (a failed read is a 500,
                // state §0.292) and sees only
                // unassigned rows, matching mayMutate()'s direction on writes.
                const callerId = await getCallerId(userId, orgId);
                results = results.filter(r => !r.ownerId || r.ownerId === callerId);
            }
            return { statusCode: 200, headers, body: JSON.stringify({ accounts: results }) };
        }
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body);
            // The accounts import's owner check (state §0.369; PLAN step 31): `?check=owners` decides every row's owner, below,
            // and stops — a row's Parent Account may be a row of the file an earlier level makes, asked at the write. A
            // whole-file check (`?check=true`) is refused here, never taken as a write (the review of §0.369).
            const check = checkOf(event);
            if (check === 'true') return checkOwnersOnlyOf(headers);
            const checking = check === 'owners';
            if (checking && !Array.isArray(data)) return checkNotListOf(headers);
            // Bulk insert — body is an array
            if (Array.isArray(data)) {
                if (data.length === 0) return { statusCode: 200, headers, body: JSON.stringify(checking ? { checked: 0, taken: [] } : { accounts: [], inserted: 0, failed: [] }) };
                if (data.some(d => !isRecordId(d?.id))) return { statusCode: 400, headers, body: JSON.stringify({ error: 'every row requires an id' }) };
                // Every row's owner by the single create's rule, first (state §0.369; PLAN step 31; Jeff, 18 Dec: "All four
                // imports", "Refuse whole file"): an Account Owner named, or an owner by id, is an active, joined member of this
                // org that one member holds. A blank goes where the import's "Rows with no Account Owner go to:" says — the
                // importer by id (the default), a member by id, or an Admin's or a Manager's Unassigned sent as a null id; a row
                // asking nothing (no ownerId key — no screen sends one) an Admin's or a Manager's none, a Sales Rep's her own
                // (importBlankOf). A row naming any other refuses the file whole, each row named — before anything is read or
                // written.
                const owners = await ownersDecided(data, { entity: 'account', orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), create: true, labelOf: (r) => r.name });
                const ownerRefusal = ownerAnswer(owners, headers);
                if (ownerRefusal) return ownerRefusal;
                // The owners asked, then the names (state §0.447): the rows of a taken one said, nothing written (state §0.369).
                if (checking) return checkPassedOf(data, headers, { taken: await namesTakenOf(data, auth) });
                // A parent among the batch's own new rows needs no read; an id this org already holds is no new
                // row (its insert will not land), so a parent naming it is asked as any parent is (state §0.199).
                const batchIds = data.map(d => d.id);
                // An id twice in one batch is refused: the rule places one row of an id, and the insert, splitting a
                // failed chunk, could land the other — under a site (the review of 3a).
                const repeated = [...new Set(batchIds.filter((id, k) => batchIds.indexOf(id) !== k))];
                if (repeated.length) return { statusCode: 400, headers, body: JSON.stringify({ error: 'A row id is sent twice in one batch.', field: 'id', ids: repeated }) };
                // A LinkedIn address that is no web address refuses the batch, naming its rows (state §0.334).
                const badLinks = data.filter(d => linkedInRefused(d, null)).map(d => d.id);
                if (badLinks.length) return { statusCode: 400, headers, body: JSON.stringify({ error: LINKEDIN_REFUSED, field: 'linkedInUrl', ids: badLinks }) };
                const taken = new Set((await db.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.orgId, orgId), inArray(accounts.id, batchIds)))).map(r => r.id));
                const newIds = new Set(batchIds.filter(id => !taken.has(id)));
                const parents = await checkBulkLinks(PARENT_LINK, data, orgId, { also: { kind: 'account', ids: newIds } });
                if (parents.error) return { statusCode: parents.status, headers, body: JSON.stringify({ error: parents.error, field: parents.field, ids: parents.ids }) };
                // Each new row placed by the single save's rule, over this org's accounts and the batch's own rows:
                // no site, no loop, the tier that fits (state §0.215) — any row refused refuses the request, naming
                // its rows; with no parent named, nothing is read: each is a top-level account.
                const tree = data.some(d => d.parentAccountId) ? await orgTreeOf(orgId) : [];
                const placed = placeBulkRows(tree, data, newIds);
                if (placed.error) return { statusCode: placed.status, headers, body: JSON.stringify({ error: placed.error, field: 'parentAccountId', ids: placed.ids }) };
                // Rules read once for the batch, not once per row.
                const rules = await loadTerritoryRules(orgId);
                // A row of a name an account has is refused in words, by its row, and the rest land (state §0.447).
                const namesRefused = (await namesTakenOf(data, auth)).map((r) => ({ ...r, code: NAME_TAKEN, field: 'name' }));
                const refusedIds = new Set(namesRefused.map((r) => r.id)), kept = data.filter((d) => !refusedIds.has(d.id));
                const rows = kept.map(d => {
                    const clean = { ...sanitize(d), ...(placed.tiers.has(d.id) ? { accountTier: placed.tiers.get(d.id) } : {}) };
                    return { ...clean, ...(applyTerritoryRules(rules, clean) || {}), ...owners.decided.get(d.id).write };
                });
                // Chunked with per-row isolation by bisection — see bulkInsert in
                // _lib.mjs (18b8). One malformed row no longer discards the import.
                // The org's accounts its rows stand under, still as they were judged on, in each chunk's own batch (state §0.395);
                // then its names, still no other account's (state §0.447).
                const rests = placeRests(tree, { parentIds: kept.map(d => d.parentAccountId).filter(Boolean) });
                const named = kept.filter((d) => accountNameKey(d.name));
                const held = () => [...(rests.rows.length ? placeStill(orgId, rests) : []), ...accountNamesStill(orgId, named)];
                let result;
                try {
                    result = await bulkInsert({ table: accounts, rows, orgId, ...(rests.rows.length || named.length ? { claim: held, claimWords: PLACE_RACE_ROWS } : {}) });
                } catch (e) {
                    if (!claimRefused(e)) throw e;   // none has landed: the rows are judged again, once
                    return event.placeAgain ? placeRace(headers, PLACE_RACE_ROWS) : handler({ ...event, placeAgain: true });
                }
                result.failed.unshift(...namesRefused);
                // A row of the batch that did not land leaves no link to it: a parent naming one is cleared
                // (state §0.199 — the batch's own rows were counted live).
                if (result.failed.length) {
                    const swept = await clearStrayLinks(orgId, new Map([[accounts, result.insertedIds]]));
                    result.linksCleared = swept.cleared;
                    if (swept.failed.length) result.linksNotChecked = swept.failed;   // said, not left silent
                }
                await writeAudits(orgId, userId, [bulkAudit('account', { created: result.inserted, asked: data.length, role: userRole, userId })]);   // state §0.416
                return { statusCode: 201, headers, body: JSON.stringify(result) };
            }
            // Single insert
            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };
            // A LinkedIn address that is no web address (state §0.334) — a create holds none, so every one is asked; an
            // Admin's restore (a delete's Undo, the stored row back) keeps what it files, as a backup restore does (the
            // review: an account holding one could not come back).
            if (!(data.restore === true && mayRestore) && linkedInRefused(data, null)) return { statusCode: 400, headers, body: JSON.stringify({ error: LINKEDIN_REFUSED, field: 'linkedInUrl' }) };
            // A restore's created date (state §0.316): an Admin's marked restore alone reads one off its body — the text
            // the delete answered (`createdAtText`, createdAtTextOf's — state §0.383); any other shape refused here, before
            // anything is read or written. An ordinary create — a Manager's marked one too — reads none.
            const created = data.restore === true && mayRestore ? restoredCreated(data.createdAtText) : null;
            if (created?.error) return { statusCode: 400, headers, body: JSON.stringify({ error: created.error, field: 'createdAtText' }) };
            // Its parent, if it names one, is an account of this org it may stand under, and its
            // tier is the one the body asks for where that fits under the parent, else the lowest
            // above it (state §0.198; D3, D21); with no parent nothing is read: a top-level
            // account. A delete's Undo posts the stored row back marked a restore (D21: "Undo puts
            // the stored tiers back") — an Admin's alone (mayRestore): its parent and tier exactly
            // as stored, checked only that the tier is one the rule knows, that the parent is a
            // live account of THIS org, no site, under which no loop forms, and that no account
            // under it would not rank below it (restorePlace, over the org's rows whatever the
            // parent); its owner as stored — the stored owner id where it is a member of THIS
            // org, else none, never the caller, so a blank owner stays unassigned; an owner id it
            // drops (another org's, or a member gone since) takes the owner's name with it, since
            // an unassigned row shows no owner; and no territory rule (the server critic, 12 Oct:
            // the create's stamp made the Admin who pressed Undo the owner of an unassigned
            // account, and every rep lost it from their list; the critics, 12 Oct: a restore kept
            // the name of an owner whose id it dropped). Its created date is put back as the delete
            // answered it — as text, written back as text (`::timestamp`), never through a Date: the
            // app's driver reads a `timestamp without time zone` in the function process's own time
            // zone (state §0.91), so a date read as a Date and written again moved by that zone's
            // offset (§0.198 took that round trip out; state §0.316, Jeff, 1 Dec: "Yes, restore it").
            // A date later than now is held to now. A restore naming none (a tab loaded before
            // §0.316) is dated the Undo, the column's default. Its last-edited time is the Undo's
            // (OPEN_ITEMS §4.2).
            const asked = sanitize(data);
            const tree = asked.parentAccountId || (data.restore === true && mayRestore) ? await orgTreeOf(orgId) : [];
            const placed = data.restore === true && mayRestore
                ? restorePlace(tree, { selfId: asked.id, selfName: asked.name, parentId: asked.parentAccountId, tier: asked.accountTier, parentTierThen: data.parentTier })   // the parent's tier as the delete answered it (state §0.389)
                : placeAccount(tree, { selfId: asked.id, selfName: asked.name, parentId: asked.parentAccountId, tier: data.accountTier });
            if (placed.error) return refusedPlace(placed, headers);
            const territoryAssign = data.restore === true && mayRestore ? null : await resolveTerritory(orgId, sanitize(data));
            // The caller owns what they create unless the payload names someone else — an active member of this org, by
            // the one owner rule (state §0.365); a restore keeps the owner it was stored with, by id, any status, its
            // name dropped with an id it drops (the rule's restore step, restoreOwner.js — the inline copy that stood
            // here is gone, one rule).
            const owner = await ownerDecided({ entity: 'account', sent: data, orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), restore: data.restore === true && mayRestore });
            const refusal = ownerAnswer(owner, headers);
            if (refusal) return refusal;
            // A name another live account has is refused (state §0.378), after every refusal above, so a create refused for
            // its owner or its place reads no name. A create naming none (stored 'Unnamed Account') and an Admin's restore (a
            // delete's Undo: the stored row back, as LinkedIn above) are not asked.
            const nameAsked = !(data.restore === true && mayRestore) && !!accountNameKey(asked.name) && !!accountNameKey(data.name);
            if (nameAsked) {
                const twin = await accountNameTwin(orgId, asked.name, asked.id);
                if (twin) return await nameTakenAnswer(twin, { userId, orgId, userRole, headers });
            }
            const nameHeld = nameAsked ? accountNameStill(orgId, asked.name, asked.id) : [];
            // Under a parent: the accounts it was judged on, still so (state §0.395). The org's lock first, before the name's.
            const placeHeld = asked.parentAccountId ? placeStill(orgId, placeRests(tree, { selfId: asked.id, parentIds: [asked.parentAccountId] })) : [];
            const newRow = data.restore === true && mayRestore
                ? { ...sanitize(data), accountTier: placed.tiers.get(asked.id),
                    ...(created ? { createdAt: sql`least(${created.text}::timestamp, localtimestamp)` } : {}), ...owner.write,
                    ...mergeMarkBack('account', data, orgId) }   // one merged away comes back merged away, while that merge stands (state §0.389)
                : { ...sanitize(data), accountTier: placed.tiers.get(asked.id), ...(territoryAssign || {}), ...owner.write };
            const misfit = fitRefusal(accounts, newRow, headers);
            if (misfit) return misfit;
            // An id another org holds writes nothing — answered, not crashed on the key (state §0.199).
            // A name asked rides the write's batch behind its lock and check (accountNameStill): one taken meanwhile aborts it.
            const insertRow = db.insert(accounts).values({ ...newRow, orgId }).onConflictDoNothing({ target: accounts.id }).returning();
            let inserted;
            try {
                [inserted] = nameHeld.length || placeHeld.length ? (await db.batch([...placeHeld, ...nameHeld, insertRow])).at(-1) : await insertRow;
            } catch (e) {
                if (!batchLost(e)) throw e;
                if (nameHeld.length) return await nameLost(asked.name, asked.id, placeHeld.length ? () => placeRace(headers) : null);
                return event.placeAgain ? placeRace(headers) : await handler({ ...event, placeAgain: true });
            }
            // Held in THIS org: an earlier press of this create landed (state §0.261, the unknown-save rule's Part 6) — said
            // with code 'idInUse', which the screen reads as landed. Another org's id: the words alone, below.
            if (!inserted && await ownIdTaken(accounts, newRow.id, orgId)) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That account id is already in use.', code: 'idInUse' }) };
            if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That account id is already in use.' }) };
            await writeAudit(orgId, createAudit('account', inserted, { restored: data.restore === true && mayRestore, role: userRole, userId }));   // state §0.416
            return { statusCode: 201, headers, body: JSON.stringify({ account: inserted }) };
        }
        if (event.httpMethod === 'PUT') {
            const data = JSON.parse(event.body);
            // Bulk update — body is an array. Used by the CSV importer's
            // "overwrite" path, which previously issued one PUT per record.
            // See bulkUpsert in _bulk.mjs for the chunking and safety notes.
            if (Array.isArray(data)) {
                if (data.length === 0) return { statusCode: 200, headers, body: JSON.stringify({ updated: 0, notFound: [], forbidden: [] }) };
                if (data.some(d => !isRecordId(d?.id))) return { statusCode: 400, headers, body: JSON.stringify({ error: 'every row requires an id' }) };
                // Reps may only overwrite their own or unassigned records,
                // resolved once here rather than per row.
                //
                // The caller is resolved UNCONDITIONALLY. This used to be
                // `canSeeAll(userRole) ? null : await getCallerName(...)`, which
                // is the shape 18b20 is about: it made a null callerName carry
                // "trusted Admin" as well as "could not identify the caller".
                // canSeeAll is an explicit parameter now, so the ternary bought
                // one cached lookup and kept a retired hazard in the source.
                const callerId = await getCallerId(userId, orgId);
                    // partialRows, not sanitize() alone. sanitize() is a FULL-ROW
                    // builder -- it expands a payload rather than filtering one --
                    // and bulkUpsert derives its SET clause from the keys supplied,
                    // so feeding it a sanitized row wrote every column. A CSV
                    // overwrite carrying fourteen columns wrote all forty, blanking
                    // stage history, Team Notes and linked contacts with the empty
                    // arrays sanitize had just invented. 18b13: the fix belongs
                    // here, in the endpoint. The previous one was in the caller and
                    // sanitize put the columns straight back.
                // The owner id moves with the owner name (state §0.193).
                // No row moves or renames its account (state §0.215, Q9): a row naming a parent is refused, and so is
                // one whose name is not its account's (searchKey — case, spacing and punctuation); a name that reads
                // as its account's is stored in the account's own spelling, and a tier sent is not stored — the
                // stored one stands, as the single PUT keeps it when the parent does not change.
                const moving = data.filter(d => 'parentAccountId' in d).map(d => d.id);
                if (moving.length) return { statusCode: 400, headers, body: JSON.stringify({ error: BULK_MOVE, field: 'parentAccountId', ids: moving }) };
                // Only a row the caller may save is asked about its name: one she may not is answered forbidden by
                // bulkUpsert whatever it says, so a refusal never tells her the name of an account she can't open.
                // The stored rows are read whole: a key one row leaves out (a blank cell, Q14 — state §0.216) is filled
                // from its stored row by partialRows, never written empty.
                const stored = await db.select()
                    .from(accounts).where(and(eq(accounts.orgId, orgId), inArray(accounts.id, data.map(d => d.id))));
                const may = (r) => mayMutate({ ownerId: r.ownerId, callerId, canSeeAll: canSeeAll(userRole) });
                const storedName = new Map(stored.filter(may).map(r => [r.id, r.name || '']));
                // One merged away since the importer's list was read is not written — onto a row no list shows (state §0.389):
                // answered apart, `merged`; one the caller may not save stays `forbidden`, by bulkUpsert.
                const merged = await mergedAwayIds('account', stored.filter(r => storedName.has(r.id)), orgId);
                const renaming = data.filter(d => 'name' in d && storedName.has(d.id) && searchKey(d.name) !== searchKey(storedName.get(d.id))).map(d => d.id);
                if (renaming.length) return { statusCode: 400, headers, body: JSON.stringify({ error: BULK_RENAME, field: 'name', ids: renaming }) };
                // A LinkedIn address that is no web address (state §0.334), asked as the name is — of a row the caller
                // may save, one its stored row holds never asked again.
                const storedLink = new Map(stored.filter(r => storedName.has(r.id)).map(r => [r.id, r]));
                const badLinks = data.filter(d => storedLink.has(d.id) && linkedInRefused(d, storedLink.get(d.id))).map(d => d.id);
                if (badLinks.length) return { statusCode: 400, headers, body: JSON.stringify({ error: LINKEDIN_REFUSED, field: 'linkedInUrl', ids: badLinks }) };
                // Once any row sends a name, every row the caller may save carries its own: partialRows writes the union of
                // the keys sent, and a row without one would be stored 'Unnamed Account' (the review of 3a).
                const anyName = data.some(d => 'name' in d);
                const asSent = data.filter(d => !merged.includes(d.id)).map(({ accountTier: _tier, ...d }) => (anyName && storedName.has(d.id) ? { ...d, name: storedName.get(d.id) } : d));
                const keyed = await rekeyBulkOwners(partialRows(asSent, sanitize, new Map(stored.map(r => [r.id, r]))), 'account', { table: accounts, orgId });
                const misfit = batchRefusal(accounts, keyed.rows.filter(r => storedName.has(r.id)), headers);
                if (misfit) return misfit;
                const result = await bulkUpsert({
                    table: accounts,
                    rows: keyed.rows,
                    orgId,
                    // Through the registry, never named here. A column named at
                    // the call site is a column nothing checks against the real
                    // schema -- that is how contacts.createdBy survived, and
                    // bulkUpsert's `if (ownerColumn)` turns a wrong name into a
                    // silent org-wide write bypass rather than an error (18b19).
                    ownerColumn: ownerColumnOf(accounts, 'account'),
                    callerId,
                    canSeeAll: canSeeAll(userRole),
                    only: notMerged(accounts),   // one merged away since the read above (state §0.389)
                    // The cells a row does not name stand as stored (state §0.395), and its name whatever it says: an import renames nothing.
                    stands: { ...cellsStanding(data, { ownerName: 'accountOwner', ownerId: 'ownerId' }), name: data.map(d => d.id) },
                });
                await writeAudits(orgId, userId, [bulkAudit('account', { updated: result.updated, asked: data.length, keys: keyed.rows.flatMap((r) => Object.keys(r)),
                    skip: ['name', 'parentAccountId', 'accountTier'], role: userRole, userId })]);   // it writes none of the three (state §0.416)
                return { statusCode: 200, headers, body: JSON.stringify({ ...(await mergedApart('account', result, merged, orgId, may)), ambiguousOwners: keyed.ambiguousOwners, unmatchedOwners: keyed.unmatchedOwners }) };
            }
            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };
            // Read the stored row first: a rename is detected and cascaded below, and
            // the update is built over it (state §0.169). sanitize() builds a FULL
            // row, so a body naming three fields blanked the rest — and an unset
            // territory let the rules reassign one (CLAUDE.md; leads, opportunities
            // and tasks merge the same way).
            const [prior] = await db.select().from(accounts).where(and(eq(accounts.id, data.id), eq(accounts.orgId, orgId)));
            // PUT is strictly an update: unknown ids 404 instead of silently creating.
            if (!prior) {
                return { statusCode: 404, headers, body: JSON.stringify({ error: 'Account not found' }) };
            }
            const clean = sanitize({ ...prior, ...data });
            const { id, ...updateData } = clean;
            // Object-level authorization: reps may only edit their own or
            // unassigned accounts. `prior` is the full row, already loaded above,
            // so passing it means no second query -- the policy applied is
            // identical either way.
            const forbiddenPut = await assertOwnership({
                table: accounts, entity: 'account', id: clean.id, orgId, userId, userRole, headers, row: prior,
            });
            if (forbiddenPut) return forbiddenPut;
            // One merged away is never saved over (state §0.389; the batch plan's step 46): a tab loaded before the merge wrote
            // onto a row no list shows, and its rename carried onto the records merged away with it. Refused 409 'merged' in
            // words naming the account it lives on in, where the caller may read that one; the batch below opens with a claim
            // on it not merged. A delete's Undo (`marked`) is let through: the delete lifts a merged-away sub-account with the
            // rest, and its Undo puts that one's parent back too.
            const marked = data.restore === true && mayRestore && data.parentAccountId;
            const mergedAway = async () => (marked ? null : mergedPutRefusal({ kind: 'account', id: data.id, orgId, headers, nameable: await survivorSeenBy(auth) }));
            const mergedNow = prior.mergeArchived === true ? await mergedAway() : null;
            if (mergedNow) return mergedNow;
            // A LinkedIn address that is no web address (state §0.334), after the ownership check: one the row holds is
            // never asked again.
            if (linkedInRefused(data, prior)) return { statusCode: 400, headers, body: JSON.stringify({ error: LINKEDIN_REFUSED, field: 'linkedInUrl' }) };
            // A move (state §0.198; D3, D21): a parent this write names that is not the one stored
            // is an account of this org it may stand under, and the tiers are re-fitted — its own
            // stored one if it fits there, else the body's if it fits, else the lowest above the
            // new parent (a cleared parent: an account), so a screen loaded before another
            // session's move cannot re-tier it; every account under it keeps what still fits.
            // Refused when any would sit below a site. An account the move makes a site hands its
            // deals up to the account it then stands under (D22, dealLifts). A parent the write
            // leaves as stored is not asked about again — a field nobody touched keeps its link
            // (D1), even one from before this rule — and the tier stays as stored, whatever the
            // body says: a screen loaded before another session's move sends the old tier. A
            // delete's Undo marks its re-saves a restore: the parent and tier as stored, exactly,
            // checked only for the tier, the org, a site and loops — nothing re-fitted, no deal
            // moved (D21) — honoured for an Admin's write alone (mayRestore), and only when the
            // body names a parent: the Undo always does, and a mark that names none is an ordinary
            // save, the stored tier kept (the critics, 12 Oct: it turned any top-level account into
            // a site). Only a row whose stored parent is none is put back — what a delete lifts: one
            // that has a parent now (moved by another session since the delete, or never lifted) is
            // refused (409, movedSinceDelete), never run as a move (the behaviour critic, 12 Oct:
            // as a move it overrode that session's move, and D22 could move every deal of the row
            // up, open or closed, its Site Name overwritten). It is
            // refused (restorePlace, 400) over an account under it that would not rank below the
            // tier put back — a sub-account another session added since the delete. It moves no
            // deal: a deal on the account stays where it is — one on a site before the delete
            // (UKG's deals on sites stay until changed by hand), and one linked onto the lifted
            // account between the delete and its Undo, which the Undo then puts back on a site
            // (OPEN_ITEMS §4.2, D22's edges; the critics, 12 Oct: a re-save placed as a move moved
            // every deal of the site up, open or closed, its Site Name overwritten). A restore
            // taken meets no territory rule, as the Undo's POST meets none: the row comes back as
            // stored. After the ownership check: a caller who may not save learns nothing.
            let retiered = [];
            let made = [];
            let seen = null;   // what the caller may read of what the move writes beside the account (state §0.384)
            const moving = !!marked || (clean.parentAccountId || null) !== (prior.parentAccountId || null);
            const tree = moving ? await orgTreeOf(orgId) : [];
            // Moved since the delete, as read above or since (state §0.395): that move stands.
            if (marked && (prior.parentAccountId || tree.find((a) => a.id === clean.id)?.parentAccountId)) return refusedPlace({ status: 409, error: movedSinceDelete(clean.name) }, headers);
            const restored = marked
                ? restorePlace(tree, { selfId: clean.id, selfName: clean.name, parentId: clean.parentAccountId, tier: clean.accountTier })
                : null;
            if (restored) {
                if (restored.error) return refusedPlace(restored, headers);
            } else if (moving) {
                const placed = placeAccount(tree, { selfId: clean.id, selfName: clean.name, parentId: clean.parentAccountId, tier: data.accountTier, branch: true });
                if (placed.error) return refusedPlace(placed, headers);
                clean.accountTier = placed.tiers.get(clean.id);
                retiered = tierChanges(tree, placed.tiers, clean.id);
                made = sitesMade(tree, placed.tiers, { selfId: clean.id, parentId: clean.parentAccountId });
                if (retiered.length || made.length) seen = await moveSeenBy(auth, tree);
            } else {
                clean.accountTier = sanitize(prior).accountTier;
            }
            const territoryAssignPut = restored ? null : await resolveTerritory(orgId, clean);
            const mergedPut = { ...clean, ...(territoryAssignPut || {}) };
            // Re-key ownership only when the payload actually mentioned the owner, by the one owner rule (state §0.365).
            // A partial PUT that says nothing about it must not blank it (18b13).
            const owner = await ownerDecided({ entity: 'account', sent: data, stored: prior, orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole) });
            const refusal = ownerAnswer(owner, headers);
            if (refusal) return refusal;
            if (owner.write) Object.assign(mergedPut, owner.write);
            // A rename to a name another live account has (state §0.378), after the ownership check and every refusal above: a
            // name the body leaves out, names blank (stored 'Unnamed Account', as a create naming none, which asks nothing), or names
            // as stored (in any case or spacing — a pair that stands keeps standing), asks nothing.
            const nameAsked = 'name' in data && !!accountNameKey(data.name) && accountNameKey(mergedPut.name) !== accountNameKey(prior.name);
            if (nameAsked) {
                const twin = await accountNameTwin(orgId, mergedPut.name, prior.id);
                if (twin) return await nameTakenAnswer(twin, { userId, orgId, userRole, headers });
            }
            const nameHeld = nameAsked ? accountNameStill(orgId, mergedPut.name, prior.id) : [];
            // What it writes: the keys the body names, the owner and the territory decided above, and a move's parent and tier — never
            // the rest of the row as read (state §0.395; guide §18b125): a phone number saved as another member moved, renamed or
            // merged the account put its old parent, tier and name back. A tier the body names without a move is not stored.
            const placeKeys = ['parentAccountId', 'accountTier'];
            const written = new Set([...Object.keys(data), ...Object.keys(territoryAssignPut || {}), ...Object.keys(owner.write || {})].filter((k) => !placeKeys.includes(k)));
            const updateDataMerged = Object.fromEntries(Object.entries(mergedPut).filter(([k]) => k !== 'id' && (written.has(k) || (moving && placeKeys.includes(k)))));
            const misfit = fitRefusal(accounts, updateDataMerged, headers);
            if (misfit) return misfit;
            // One write: the account; the deals of any account the move made a site, moved up
            // (D22); the accounts under a moved one, with the tiers the move gave them (D17, D21).
            // Only while still the caller's or nobody's (state §0.275), and not merged away (state §0.389): every role's batch
            // opens with its claim on the account — reassigned, merged away or deleted since the check, the whole batch
            // aborts: no deal lifted, no tier moved, nothing saved, no deleted account written again.
            const mine = await ownerWriteFilter({ table: accounts, entity: 'account', orgId, userId, userRole });
            const holds = and(mine, marked ? eq(accounts.orgId, orgId) : notMerged(accounts));
            const claim = ownerClaim(accounts, data.id, orgId, holds);
            const missedPut = async () => (await mergedAway()) || await missedWrite({ table: accounts, id: data.id, orgId, headers, gone: { statusCode: 404, headers, body: JSON.stringify({ error: 'Account not found' }) } });
            // The accounts a move or a restore was judged on, still so in its batch (state §0.395).
            const placeHeld = moving ? placeStill(orgId, placeRests(tree, { selfId: clean.id, parentIds: [clean.parentAccountId] })) : [];
            // A move whose accounts changed meanwhile, or a save lost to a write racing it: in its own words while the account is
            // still the caller's to save, else as any missed save (merged away, another member's now, gone).
            const placeLost = async () => {
                const [still] = await db.select({ id: accounts.id }).from(accounts).where(and(eq(accounts.id, data.id), eq(accounts.orgId, orgId), holds));
                return still ? placeRace(headers) : await missedPut();
            };
            let wrote;
            try {
                wrote = await db.batch([
                    ...placeHeld,
                    ...nameHeld,
                    ...claim,
                    db.update(accounts).set({ ...updateDataMerged, updatedAt: new Date() })
                        .where(and(eq(accounts.id, data.id), eq(accounts.orgId, orgId)))   // the claim holds the row for the batch (§0.275); an update alone since §0.419
                        .returning(),
                    ...dealLifts(orgId, made),
                    ...tierWrites(orgId, retiered),
                ]);
            } catch (e) {
                if (!batchLost(e)) throw e;
                const raced = placeHeld.length > 0 || !claimRefused(e);
                // The name's guard, or the claim. A row still there is another member's now for a rep alone (missedPut): an Admin's
                // or a Manager's is asked only whether it was merged away, else the name's words.
                if (nameHeld.length) return await nameLost(mergedPut.name, prior.id, raced ? placeLost : mine === undefined ? mergedAway : missedPut);
                if (!raced) return await missedPut();
                return event.placeAgain ? await placeLost() : await handler({ ...event, placeAgain: true });
            }
            const [[upserted], ...lifts] = wrote.slice(placeHeld.length + nameHeld.length + claim.length);
            if (!upserted) return await missedPut();
            const liftedDeals = lifts.slice(0, made.length).flat().filter((d) => seen?.deal(d))
                .map(({ id, accountId, account, site }) => ({ id, accountId, account, site }));   // the caller's to read, as the screen takes it (state §0.384)
            // Cascade rename: opportunities.account and contacts.company are denormalized
            // display labels keyed by accountId. Keep them in sync so a rename never
            // leaves stale names anywhere in the UI or reports.
            let renamed = false;
            if (prior && upserted && prior.name !== upserted.name) {
                await db.update(opportunities).set({ account: upserted.name })
                    .where(and(eq(opportunities.accountId, upserted.id), eq(opportunities.orgId, orgId)));
                await db.update(contacts).set({ company: upserted.name })
                    .where(and(eq(contacts.accountId, upserted.id), eq(contacts.orgId, orgId)));
                renamed = true;
            }
            // What it changed (state §0.416). What a move wrote beside the account is a count, never a name: the log's readers are an
            // Admin and a Manager, and each account's own row is its own.
            const count = (n, one, many) => (n ? `${n} ${n === 1 ? one : many}` : null);
            await writeAudits(orgId, userId, [updateAudit('account', prior, upserted, { keys: Object.keys(updateDataMerged), role: userRole, userId, more: [
                count(retiered.length, 'account under it changed level', 'accounts under it changed level'),
                count(lifts.slice(0, made.length).flat().length, 'deal moved up', 'deals moved up')] })]);
            return { statusCode: 200, headers, body: JSON.stringify({ account: upserted, renamed, retiered: retiered.filter((r) => seen?.account(r)), liftedDeals }) };
        }
        if (event.httpMethod === 'DELETE') {
            if (event.queryStringParameters?.clear === 'true') {
                // Org-wide wipe — Admin only, scoped to this org.
                const forbidden = requireRole(auth, ['Admin'], headers);
                if (forbidden) return forbidden;
                // An account with an open deal is kept (state §0.178): the wipe is refused while any is.
                const everyAccount = await db.select({ id: accounts.id, name: accounts.name }).from(accounts).where(eq(accounts.orgId, orgId));
                const holding = await openDealOfAnyAccount(orgId, everyAccount);
                if (holding) {
                    return openDealRefusal(headers, `Accounts with open deals cannot be cleared — "${dealLabel(holding)}" is open. Close the deals, or move them, first.`);
                }
                const deleted = await db.delete(accounts).where(eq(accounts.orgId, orgId)).returning({ id: accounts.id });
                await writeAudit(orgId, {
                    action: 'account.cleared', entityType: 'account', entityId: 'ALL',
                    entityName: 'All accounts', detail: `Cleared ${deleted.length} accounts via clear=true`, userId,
                });
                return { statusCode: 200, headers, body: JSON.stringify({ success: true, cleared: true, count: deleted.length }) };
            }
            const id = event.queryStringParameters?.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id or clear=true is required' }) };
            // Object-level authorization: reps may only delete their own or
            // unassigned accounts.
            //
            // ORDERING IS LOAD-BEARING. This runs BEFORE the Admin role gate
            // below, and must keep doing so: both refusals are 403 and the BODY
            // is the only way to tell them apart, so a rep who does not own the
            // row gets the ownership message while a rep who does own it gets the
            // role message. FIXTURE_MANIFEST's delete gate asserts exactly that
            // split. Reordering these two silently collapses six distinct
            // outcomes into one.
            const forbiddenOwn = await assertOwnership({
                table: accounts, entity: 'account', id, orgId, userId, userRole, headers,
            });
            if (forbiddenOwn) return forbiddenOwn;
            // Admin only. Reps close deals Won or Lost rather than deleting them,
            // and that rule was DESIGN INTENT ONLY -- this branch was ownership-
            // checked, so canSeeAll being false for a rep still let them delete
            // their own records through the API. The clear=true branch above has
            // always been gated; this one never was.
            const forbiddenDelete = requireRole(auth, ['Admin'], headers);
            if (forbiddenDelete) return forbiddenDelete;
            // An account merged away is kept (state §0.282; OPEN_ITEMS §4.8, §0.273's found (2); Jeff, 21 Nov: "Refuse it"): a tab
            // loaded before the merge still lists it, and deleting it ended the merge's Undo for good. Refused 409 'merged' in
            // words naming the account it lives on in; the batch below opens with a claim on it not merged.
            const mergedAway = await mergedDeleteRefusal({ kind: 'account', id, orgId, headers });
            if (mergedAway) return mergedAway;
            // An account with an open deal is kept (state §0.178; Jeff: "Block it"). Its
            // sub-accounts are not deleted with it — they are promoted below — so its own
            // deals are what hold it.
            const [target] = await db.select({ id: accounts.id, name: accounts.name, stamp: stampAsRead(accounts) })
                .from(accounts).where(and(eq(accounts.id, id), eq(accounts.orgId, orgId)));
            // ...and the deals it lets go only because a twin of its name stands, which the batch holds (state §0.383)
            const { deal: holding = null, ties = [] } = target ? await openDealOfAccount(orgId, target) : {};
            if (holding) {
                return openDealRefusal(headers, `This account has an open deal ("${dealLabel(holding)}"). Close the deal, or move it to another account, before deleting.`);
            }
            // An unknown id used to return success:true. It deleted nothing — and now
            // nothing is written for it.
            if (!target) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found', code: 'gone' }) };   // none of this id in this org: a Delete pressed after one that landed reads it as done (state §0.273)

            // Its sub-accounts are lifted to the top level (below): each becomes an account, and
            // the accounts under them keep what still fits (state §0.198; Jeff, 11 Oct, D18: "Yes,
            // make them 'account'"; D21). Only a row stored before the rule can need a new tier
            // below them (a misfit); those are worked out from this org's rows, read first.
            const tree = await orgTreeOf(orgId);
            const below = liftedBelow(tree, id);

            // ONE write (db.batch, all or nothing, as merge.mjs writes), every statement keyed to
            // the rows as they stand when it runs, not as read above (the critics, 12 Oct: when
            // another session's delete landed between the read and the write, this one wrote the
            // tiers it had read onto rows moved since, and answered 404): the delete; each account
            // below a lifted one re-fitted while it still stands there (standsOn); then the lift
            // itself — one update of every row that still names the deleted account as its parent:
            // the top level, an account (D18) — answering each row it lifted as it stood before, its
            // parent and its tier, which the answer hands the delete's Undo to put back exactly (a
            // restore), not the screen's copy of it. The lift is its own answer (state §0.383;
            // OPEN_ITEMS §4.2 "A delete's batch can miss a sub-account"): a separate read of the
            // sub-accounts ahead of it missed one added between the two, lifted and never put back.
            // A delete that takes nothing — another session's came first, and lifted them itself —
            // writes nothing.
            // Written apart, a failure between left the children under a deleted parent with their
            // old tiers while the screen counted the delete as failed (the server critic, 12 Oct).
            //
            // .returning() rather than a bare delete: a hard delete destroys the
            // audit trail's subject, so the row has to be captured in the same
            // statement that removes it. An id alone cannot be resolved back to a
            // name once the record is gone.
            //
            // The promotion used to run ABOVE the role gate, which made an attempt
            // destructive on its own: a rep who could not delete an account still
            // detached every sub-account under it, permanently, and left no trace.
            // The audit write sits below the gate the request never reached, so
            // there was no record that anything had happened, and parentAccountId
            // is not recoverable from the surviving row. Confirmed on dev
            // 24 Aug 2026 -- see 0.24 and FIXTURE_MANIFEST step 15.
            //
            // Promotion is a CONSEQUENCE of a deletion, so it is conditional on one:
            // a 403 and a 404 both return before reaching this, and it runs after the
            // delete in the same batch, so it stands or falls with it.
            // It opens with a claim (state §0.282): the account, in this org, still not merged away, locked for the batch —
            // merged or gone since the check, the batch aborts and nothing of it lands (the lift included).
            // And as it was read (its stamp, state §0.395): a merge into it that landed since handed it that one's deals, a deal
            // with no account id by its name alone — asked again below.
            const claim = ownerClaim(accounts, id, orgId, and(notMerged(accounts), stampStill(accounts, target.stamp)));
            const held = tiesStill(orgId, id, ties);   // a twin a deal was let go by, still standing so (state §0.383)
            // The org's tree lock first (state §0.395), and past the claim no open deal linked to it by id since the check.
            const opening = [treeLock(orgId), ...held, ...claim, noOpenDealOn(orgId, id)];
            const stood = alias(accounts, 'stood');   // each lifted row as it stood when the lift began (its old parent and tier)
            let batched;
            try {
                batched = await db.batch([...opening,
                    // the row as stored, its created date as text too — the Undo puts that back (state §0.316, §0.383) — and its
                    // parent's tier as it stood, which the Undo is held to (state §0.389)
                    db.delete(accounts).where(and(eq(accounts.id, id), eq(accounts.orgId, orgId), notMerged(accounts)))
                        .returning({ ...getTableColumns(accounts), parentTier: parentTierOf(orgId), createdAtText: createdAtTextOf(accounts) }),
                    ...below.map((b) => db.update(accounts).set({ accountTier: b.accountTier })
                        .where(and(eq(accounts.orgId, orgId), eq(accounts.id, b.id), standsOn(orgId, b.chain)))
                        .returning({ id: accounts.id, accountTier: accounts.accountTier })),
                    db.update(accounts)
                        .set({ parentAccountId: null, accountTier: 'account' })
                        .from(stood)
                        .where(and(eq(stood.id, accounts.id), eq(stood.orgId, orgId), eq(accounts.parentAccountId, id), eq(accounts.orgId, orgId)))   // both rows this org's in their own SQL (THE GUARD, tests/row-matrix.test.mjs)
                        .returning({ id: accounts.id, parentAccountId: stood.parentAccountId, accountTier: stood.accountTier }),
                ]);
            } catch (e) {
                if (!batchLost(e)) throw e;
                // A twin a deal was let go by changed meanwhile (state §0.383), or a merge handed it an open deal (§0.395): asked
                // again, the deal's refusal or words.
                const tie = await tieRefusal(orgId, id, headers);
                if (tie) return tie;
                // Merged since the check: refused as merged; else gone (another session's delete came first): the 404.
                return (await mergedDeleteRefusal({ kind: 'account', id, orgId, headers })) || { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found', code: 'gone' }) };
            }
            const [gone, ...written] = batched.slice(opening.length);
            // each sub-account the lift took, as it stood before: what the Undo puts back is what was lifted (state §0.383)
            const children = written[written.length - 1];
            // Past its claim the row is locked as it stood and the delete takes it (state §0.282, the review): gone before the
            // write (another session's delete) or merged since, the claim aborted the batch — the catch's answer above.
            const [deletedRow] = gone;
            // What the delete wrote, for the screen: each sub-account it lifted that was not an
            // account, and each account below whose tier it changed.
            const retiered = [...children.filter((c) => c.accountTier !== 'account').map((c) => ({ id: c.id, accountTier: 'account' })), ...written.slice(0, -1).flat()];

            // Record the detachment. A deletion that silently restructured other
            // rows is exactly the shape this defect had; the count belongs in the
            // audit entry rather than only in the deleted row's snapshot.
            const audit = deletionAudit('account', deletedRow, { userId, byRole: 'Admin' });
            if (children.length > 0) {
                audit.detail += ` \u2014 ${children.length} sub-account${children.length === 1 ? '' : 's'} promoted to top level`;
            }
            await writeAudit(orgId, audit);
            // The deleted row as it was stored (its created date as text beside it, `createdAtText` — state §0.316), and
            // each sub-account it lifted as it was stored before (its parent, its tier): the Undo re-sends exactly these
            // (state §0.198).
            return { statusCode: 200, headers, body: JSON.stringify({ success: true, deleted: deletedRow, children, promoted: children.length, retiered }) };
        }
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    } catch (err) {
        const amb = ambiguousOwnerResponse(err, headers);
        if (amb) return amb;
        console.error('Accounts error:', err.message);
        console.error('Accounts error stack:', err.stack);
        console.error('Accounts error detail:', JSON.stringify({ method: event.httpMethod, body: event.body?.slice(0, 500) }));
        return { statusCode: 500, headers, body: serverErrorBody(err, 'accounts') };
    }
};
