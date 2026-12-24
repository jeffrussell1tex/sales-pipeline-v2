// _links.mjs — a link names a live row of THIS org (state §0.199 — batch 4 of OPEN_ITEMS §1 item 1;
// Jeff, 13 Oct: E1 "Listed + CRM extras", E2 "Link the survivor", E3 "Org check only", E4 "Clear stray
// links").
//
// Ids are global keys, and the writes that store a link stored whatever id they were sent — another
// org's, or one that names nothing: a contact's account and its managers and direct reports; an
// activity's account, deal, lead and contacts; a task's account, deal and contacts; a deal's contacts;
// a bulk row's parent account; a dispatch customer's account; a dispatch job's customer, location,
// account and deal. Every reader looks a stored id up in its own org, so nothing leaked (the census,
// 13 Oct: no link names another org's row). The rule is CLAUDE.md's: no write path takes another org's
// rows. What a write asks and what it stores is src/utils/linkIds.js's (pure, and run by
// tests/link-ids.test.mjs); this module reads, in this org, which of the ids asked are live rows — one
// merged away followed to the row it was merged into (E2) — and answers:
//   - a single write: 404 "That account is not in your organization — pick one from the list." (the
//     deals endpoint's words, §0.198), 400 for a value that names no record by its id;
//   - a bulk write: refused whole, 400, naming the ids, before anything is written.
// An Admin's backup restore clears, on the rows it restored, every link that names no row of this org
// (E4: clearStrayLinks) — since §0.205 a quote line's product and a member's team and pins too, since §0.212 their
// manager, since §0.221 the ids inside a settings row it lands (a team's, a territory's, a crew's, a quote template's)
// — and says how many; a bulk create clears so, after its insert, a link to one of its own rows that did not land.
// Since §0.221 a settings save's lists are checked too (checkSettingsLinks).
import { db } from '../../db/index.js';
import {
    accounts, contacts, opportunities, leads, tasks, activities, quotes, users, products, settings, savedReports,
    dispatchCustomers, dispatchServiceLocations, dispatchJobs, dispatchJobLineItems, dispatchJobStatusHistory,
    dispatchTechnicians, dispatchVehicles, dispatchEquipment, dispatchServicePlans, dispatchPlanVisits, dispatchScheduleBlocks,
} from '../../db/schema.js';
import { and, eq, getTableName, gte, inArray, isNotNull, isNull, notInArray, sql } from 'drizzle-orm';
import { MERGES, liveIds, linksAsked, linksDecided, bulkLinksAsked, bulkLinksDecided } from '../../src/utils/linkIds.js';
import { listEntryIds } from '../../src/utils/linkIds.js';
import { productIdsOf, lineProductsCleared, memberLinksCleared } from '../../src/utils/linkIds.js';
import { settingsLinksAsked, settingsLinksCleared, settingsLinkIdsByKind } from '../../src/utils/linkIds.js';
import { membersOffLists } from '../../src/utils/linkIds.js';
import { teamNamesOf } from '../../src/utils/teamMembership.js';
import { pipelinesOf, defaultPipelineOf } from '../../src/utils/pipelines.js';
import { orgStages, decideStages } from '../../src/utils/stages.js';
import { DEFAULT_SETTINGS } from '../../src/utils/settingsDefaults.js';
import { blockTypesOf } from '../../src/utils/blockTypes.js';
import { coveredJobTypesOf } from '../../src/utils/planLinks.js';
import { dayInZone } from '../../src/utils/dateLocal.js';
// The settings row's writes carry revision tokens (state §0.224 — batch 4b-3, step B).
import { revsMinted, revsOf } from '../../src/utils/settingsRevs.js';
import { mintRev, extraPatched, revUnchanged } from './_settingsRevs.mjs';
import { profileWith, memberNamesOf } from './_lib.mjs';
import { numberedHere } from '../../src/utils/memberName.js';
import { OWNER_NAME_KEYS } from '../../src/utils/recordOwner.js';
import { linksFollowed, parentsFollowed } from '../../src/utils/restoredLinks.js';
import { placeRests } from '../../src/utils/accountParent.js';
import { accountNameKey } from '../../src/utils/pickLink.js';

// The table each kind of link names — Dispatch's since §0.201; a quote line's product since §0.204 (any of the
// org's, an inactive one too: a product is only ever deactivated); a member's pinned report since §0.205 — a saved
// report of the org, any of them, a colleague's private one too: which one a viewer may open is the reader's (Home
// skips one they cannot see).
const TABLES = Object.freeze({
    account: accounts, contact: contacts, deal: opportunities, lead: leads,
    customer: dispatchCustomers, location: dispatchServiceLocations,
    technician: dispatchTechnicians, vehicle: dispatchVehicles, equipment: dispatchEquipment, plan: dispatchServicePlans, job: dispatchJobs,
    product: products,
    report: savedReports,
});
// What only the restore's clean-up names: a job's quote, a quote of the org — and a technician's login, a
// member's Clerk identity (users.clerk_user_id, never their app id: §0.201), read in clearField.
const SWEPT = Object.freeze({ ...TABLES, quote: quotes });

// The kinds read apart from TABLES (state §0.204 — "Any of this org's, refuse"): a member, any row of the org's
// members, deactivated or invited too — the users table named only where it is read (the member-names guard
// lists each place it is handed on as a value), and read fresh, not through the roster's 30-second cache, so a
// member invited a moment ago counts; and an entry of a list the org's settings row keeps (a SPIFF, an inactive
// one too; since §0.205 a team — an old plain-text team names nothing) — an entry, not a row, so never in TABLES
// or SWEPT, the columns the restore's clean-up clears (a member's team and manager it clears apart, clearMemberLinks). Every
// settings row of the org is read, with no limit (there is
// one, settings_org_id_uniq): a read that lost its org clause would take every org's list each time, never one
// row at random. Since §0.223 a service plan's visit template and covered job types: entries of the org's job templates
// and job types lists — the lists THIS org stored (no default of either is effective unsaved: the settings GET answers
// the stored list or none), so a built-in id every org's screen seeds (`jt_*`) counts only where this org saved it.
const LISTS = Object.freeze({ spiff: 'spiffs', team: 'teams', jobTemplate: 'dispatchJobTemplates', jobType: 'dispatchJobTypes', pipeline: 'pipelines', blockType: 'dispatchBlockTypes' });
// A deal's pipeline (state §0.297) is one kind of them whose list counts unsaved: an org that stored none has the one
// pipeline every screen draws (src/utils/pipelines.js pipelinesOf). The pipelines TABLE is not it: only a
// backup reads or writes that one. A time-off block's type (state §0.322) is the other: an org that saved no list has the
// defaults, as the settings GET answers them (src/utils/blockTypes.js blockTypesOf).
async function idsReadApart(kind, list, orgId) {
    if (kind === 'member') return db.select({ id: users.id }).from(users).where(and(eq(users.orgId, orgId), inArray(users.id, list)));
    if (kind === 'pipeline') { const own = new Set((await pipelinesInOrg(orgId)).map((p) => p.id)); return list.filter((id) => own.has(id)).map((id) => ({ id })); }
    if (kind === 'blockType') { const own = new Set(listEntryIds(await blockTypesInOrg(orgId))); return list.filter((id) => own.has(id)).map((id) => ({ id })); }
    const rows = await db.select({ extra: settings.extra }).from(settings).where(eq(settings.orgId, orgId));
    const held = new Set(rows.flatMap((r) => listEntryIds(r.extra?.[LISTS[kind]])));
    return list.filter((id) => held.has(id)).map((id) => ({ id }));
}

// The org's pipelines, as every screen draws them (state §0.297): the pipelines list alone, never the rest of the row (its
// key is in it). A read that fails throws — never the one pipeline of an org that stored none (guide §18b138).
export async function pipelinesInOrg(orgId) {
    const listed = await db.select({ pipelines: sql`${settings.extra}->'pipelines'` }).from(settings)
        .where(eq(settings.orgId, orgId));
    return pipelinesOf(listed.flatMap((r) => (Array.isArray(r.pipelines) ? r.pipelines : [])));
}
// The one a deal that names none is made in.
export const defaultPipelineIn = async (orgId) => defaultPipelineOf(await pipelinesInOrg(orgId)).id;

// The org's time-off types, as the settings GET answers them (state §0.322): the time-off list alone, never the rest of the
// row (its key is in it) — the saved list, else the defaults (no row, or the key never saved or held as null). A read that
// fails throws — never the defaults (guide §18b138).
export async function blockTypesInOrg(orgId) {
    const [row] = await db.select({ dispatchBlockTypes: sql`${settings.extra}->'dispatchBlockTypes'` }).from(settings)
        .where(eq(settings.orgId, orgId));
    return blockTypesOf({ dispatchBlockTypes: row?.dispatchBlockTypes });
}

// The org's deal stages, as every screen draws them (state §0.299): the saved list, else the row's old column, else the app's
// own — as funnelStagesOf (_dealScore.mjs) reads them; those two fields alone, never the rest of the row. A read that fails
// throws.
export const funnelInOrg = async (orgId) => (await funnelAsRead(orgId)).funnelStages;
// …and the stored list's text beside it — null in an org with no settings row — for the write decided by it (stagesStill).
const STAGES_TEXT = sql`concat(${settings.extra}->'funnelStages', '|', ${settings.stages})`;
async function funnelAsRead(orgId) {
    const [row] = await db.select({ funnelStages: sql`${settings.extra}->'funnelStages'`, stages: settings.stages, asRead: STAGES_TEXT }).from(settings)
        .where(eq(settings.orgId, orgId));
    const list = row?.funnelStages ?? row?.stages;
    return { funnelStages: Array.isArray(list) && list.length ? list : DEFAULT_SETTINGS.funnelStages, asRead: row?.asRead ?? null };
}
// The first statement of a batch that stores a stage named anew (state §0.376): the org's stages are still the list it was
// judged by, held for the batch — a save of the list waits for it, and this one for a save under way — else the whole batch
// aborts (1 / 0: 22012, claimRefused) and nothing lands. A deal written just after a rename was stored under the old name.
// An org with no settings row (asRead null): none still — a row made since, by a first save of the stages, aborts the batch.
// With no row to hold, the org's stages lock is taken first (stagesLock; the review, 20 Dec): a first save that renames
// a stage takes it too, so one waits for the other — and the check, its own later statement, reads what landed meanwhile.
// A write that stores no stage named anew hands none (undefined) and asks nothing.
export const stagesLock = (orgId) => db.execute(sql`select pg_advisory_xact_lock(hashtext(${`stages:${orgId}`}))`);
export const stagesStill = (orgId, asRead) => (asRead === undefined ? [] : asRead === null
    ? [stagesLock(orgId), db.execute(sql`select 1 / (case when exists (select 1 from ${settings} where ${settings.orgId} = ${orgId}) then 0 else 1 end)`)]
    : [db.execute(sql`with s as (select ${settings.id} from ${settings} where ${settings.orgId} = ${orgId} and ${STAGES_TEXT} = ${asRead} for share) select 1 / count(*) from s`)]);

// The same of any list of the settings row, by its revision token (state §0.446): each of `keys` is as `extra` — the row as the
// write's gate read it — held it, and a save of it waits. A technician was stored on a licence level dropped since the check. With no
// settings row there is nothing to hold: Dispatch is off, and its gate refused the write.
export const listsStill = (orgId, extra, keys) => (!keys.length ? []
    : [db.execute(sql`with s as (select ${settings.id} from ${settings} where ${settings.orgId} = ${orgId} and ${sql.join(keys.map((k) => revUnchanged(k, revsOf(extra)[k] ?? null)), sql` and `)} for share) select 1 / count(*) from s`)]);
// …for a licence level a write names anew, by levelRefused's own rule: none, or the one the row holds, asks nothing.
export const levelStill = (orgId, extra, value, held = null) => listsStill(orgId, extra, value == null || value === '' || value === held ? [] : ['dispatchLicenses']);

// Where the org's accounts stand (state §0.395; the batch plan's step 50). A merge, its Undo, a delete, a move and a create
// under a parent each decide on the org's accounts as read, then write: two at once could each be right and together leave an
// account under a site, or a loop. Their batches open with one lock of the org's — before a name's lock and any claim, so two
// of them queue, never deadlock — and a move, a restore or a create then asks, in a statement of its own, that every account it was
// judged on (accountParent.js placeRests) still stands as read, and that nothing else came to stand under the branch it moves:
// else the batch aborts (1 / 0: 22012, claimRefused) and nothing lands.
export const treeLock = (orgId) => db.execute(sql`select pg_advisory_xact_lock(hashtext(${`accountTree:${orgId}`}))`);
export const placeStill = (orgId, { rows, branch }) => {
    const read = JSON.stringify(rows);
    return [treeLock(orgId), db.execute(sql`with r as (select * from jsonb_to_recordset(${read}::jsonb) as r(id text, parent text, tier text, merged boolean)) select 1 / (case when (select count(*) from ${accounts}, r where ${accounts.orgId} = ${orgId} and ${accounts.id} = r.id and ${accounts.parentAccountId} is not distinct from r.parent and ${accounts.accountTier} is not distinct from r.tier and (${accounts.mergeArchived} is true) = r.merged) = ${rows.length}${branch.length
        ? sql` and not exists (select 1 from ${accounts} where ${accounts.orgId} = ${orgId} and ${inArray(accounts.parentAccountId, branch)} and ${accounts.id} not in (select r.id from r))`
        : sql``} then 1 else 0 end)`)];
};

// One account of a name (state §0.378; Jeff, 15 Dec, Q22: "A"; guide §18b192). A create or a rename to a name another live
// account of the org has is refused: `accountNameTwin` reads it first (a decision read — a failure throws, never "none",
// §0.292), and the write's batch opens with `accountNameStill`: the name's lock, then the check again — two creates of one
// name at once wait for each other, and the second finds the first (1 / 0: 22012, claimRefused), nothing landing. The key
// is one SQL expression for the lock and the check alike (btrim takes spaces, as accountNameKey does); "live" is not merged
// away (a delete removes the row). The row's own id never counts: a second press of a create that landed passes, and the
// insert answers idInUse. No index can hold it: dev and prod share one database, and pairs stand (INEOS / Ineos).
const nameKeySql = (v) => sql`lower(btrim(${v}))`;
export const accountNameStill = (orgId, name, selfId) => [
    db.execute(sql`select pg_advisory_xact_lock(hashtext(${`accountName:${orgId}:`} || ${nameKeySql(name)}))`),
    db.execute(sql`select 1 / (case when exists (select 1 from ${accounts} where ${accounts.orgId} = ${orgId} and ${accounts.id} <> ${selfId} and ${accounts.mergeArchived} is not true and ${nameKeySql(accounts.name)} = ${nameKeySql(name)}) then 0 else 1 end)`),
];
export async function accountNameTwin(orgId, name, selfId) {
    const rows = await db.select({ id: accounts.id, name: accounts.name, ownerId: accounts.ownerId, mergeArchived: accounts.mergeArchived }).from(accounts)
        .where(and(eq(accounts.orgId, orgId), sql`${accounts.id} <> ${selfId}`, sql`${accounts.mergeArchived} is not true`, sql`${nameKeySql(accounts.name)} = ${nameKeySql(name)}`));
    // What the SQL matched is the twin — the guard's own key, never a second one (Postgres's lower and JavaScript's differ on a
    // few letters: a row the guard counts that a JS filter dropped answered "try again" for ever). Live and not itself, again.
    return rows.find((r) => r && r.mergeArchived !== true && String(r.id) !== String(selfId)) || null;
}
// …and of an import's rows, [{ id, name }], in one read and two statements (state §0.447; Jeff, 15 Dec, Q22: "A"). The locks are
// the single save's, so an import, a create and a rename of one name wait for one another; taken in one order, so two imports
// never wait on each other. The rows are the whole list written, not the slice: a slice of a failed chunk asks again, and a row
// that landed has its own id. Counted, as placeStill: none is the usual answer.
const askedNames = (rows) => sql`jsonb_to_recordset(${JSON.stringify(rows.map(({ id, name }) => ({ id, name })))}::jsonb) as r(id text, name text)`;
export const accountNamesStill = (orgId, rows) => (!rows.length ? [] : [
    db.execute(sql`select pg_advisory_xact_lock(s.k) from (select distinct hashtext(${`accountName:${orgId}:`} || ${nameKeySql(sql`r.name`)}) as k from ${askedNames(rows)} order by k) s`),
    db.execute(sql`select 1 / (case when (select count(*) from ${accounts}, ${askedNames(rows)} where ${accounts.orgId} = ${orgId} and ${accounts.id} <> r.id and ${accounts.mergeArchived} is not true and ${nameKeySql(accounts.name)} = ${nameKeySql(sql`r.name`)}) = 0 then 1 else 0 end)`),
]);
// Map(row id → the live accounts of its name); a row with no name asks nothing.
export async function accountNameTwins(orgId, rows) {
    const named = rows.filter((r) => accountNameKey(r.name)), twins = new Map();
    if (!named.length) return twins;
    const found = await db.select({ rowId: sql`r.id`.as('rowId'), id: accounts.id, name: accounts.name, ownerId: accounts.ownerId, mergeArchived: accounts.mergeArchived }).from(accounts)
        .innerJoin(askedNames(named), and(sql`${nameKeySql(accounts.name)} = ${nameKeySql(sql`r.name`)}`, sql`${accounts.id} <> r.id`))
        .where(and(eq(accounts.orgId, orgId), sql`${accounts.mergeArchived} is not true`));
    for (const { rowId, ...twin } of found) twins.set(rowId, [...(twins.get(rowId) || []), twin]);
    return twins;
}

// The stage each deal a write sends is in (state §0.299; guide §18b142): one of its org's, in the org's spelling. A create
// that names none is made in the org's first; a save that names it blank does not name it, and the stage a deal has is
// never asked again (src/utils/stages.js decideStages). { rows } — the rows to write — or { status, error, field, ids }:
// every row refused, nothing written — and the list it was judged by, its text as read too (stagesStill). A save that names no
// stage reads none.
export async function checkStages(rows, orgId, how = {}) {
    if (!how.create && !rows.some((r) => r && typeof r === 'object' && 'stage' in r)) return { rows };
    const { funnelStages, asRead } = await funnelAsRead(orgId);
    return { ...decideStages(rows, orgStages({ funnelStages }), how), funnelStages, asRead };
}

// The live row each asked id names in this org (linkIds.js's liveIds): every row it reads — the merge walk's
// each hop too — is read in this org.
export async function liveIdsInOrg(kind, ids, orgId, { follow = true } = {}) {
    if (kind === 'member' || LISTS[kind]) return liveIds(ids, (list) => idsReadApart(kind, list, orgId));
    const table = TABLES[kind];
    const merges = MERGES.includes(kind);
    const cols = merges
        ? { id: table.id, mergeArchived: table.mergeArchived, mergedIntoId: table.mergedIntoId }
        : { id: table.id };
    const read = (list) => db.select(cols).from(table).where(and(eq(table.orgId, orgId), inArray(table.id, list)));
    return liveIds(ids, read, { merges, follow });
}

// Each ask's live ids, read in this org — one read per field asked.
async function liveOfAsks(asks, orgId) {
    const read = new Map();
    for (const ask of asks) read.set(ask, await liveIdsInOrg(ask.kind, ask.fresh, orgId, { follow: ask.follow }));
    return (ask) => read.get(ask) || new Map();
}

// One write's links, checked: { set } — the fields to store in place of those sent — or { status, error,
// field }, and nothing is written. stored: the row as stored, or null for a create.
export async function checkLinks(spec, data, stored, orgId) {
    const asked = linksAsked(spec, data, stored);
    if (asked.error) return asked;
    if (!asked.asks.length) return { set: {} };
    return linksDecided(asked.asks, data, await liveOfAsks(asked.asks, orgId));
}

// What a Dispatch write names is there when it lands (state §0.446): checkLinks only reads, and a technician, a vehicle, a unit or a
// plan deleted between it and the write was stored dangling. Every id of `kinds` the write names anew is held to the end of its
// batch — shared, so two writes may name one technician at once while its delete waits for both — and all are there, else the batch
// aborts (1 / 0: 22012, batchLost) and nothing lands. One statement a kind, in one order, as every Dispatch batch locks: the
// settings row, vehicle, technician, unit, plan, customer, address, job. A row its own batch then writes is held by stillThere.
const HOLD_ORDER = ['vehicle', 'technician', 'equipment', 'plan'];
export const namedAnew = (spec, data, stored, kind) => [...new Set((linksAsked(spec, data, stored).asks || []).filter((a) => a.kind === kind).flatMap((a) => a.fresh))];
export const linksStill = (orgId, spec, data, stored, kinds) => HOLD_ORDER.filter((kind) => kinds.includes(kind)).flatMap((kind) => {
    const ids = namedAnew(spec, data, stored, kind), table = TABLES[kind];
    return ids.length ? [db.execute(sql`with s as (select ${table.id} from ${table} where ${table.orgId} = ${orgId} and ${inArray(table.id, ids)} order by ${table.id} for share) select 1 / (case when (select count(*) from s) = ${ids.length} then 1 else 0 end)`)] : [];
});
// …and one of `keys` sent again as the row was read holding it, which nothing above asks, lands only while the row holds it still: a
// technician's delete clears the links to them, and the save beside it put the link back, naming no one. The row's lock, in its own
// place in that order; else the batch aborts, and judged again the link is one named anew.
export const linksAsHeld = (orgId, table, id, data, stored, keys) => {
    const again = keys.filter((k) => data?.[k] && data[k] === stored?.[k]);
    return again.length ? [db.execute(sql`with s as (select ${table.id} from ${table} where ${table.id} = ${id} and ${table.orgId} = ${orgId} and ${sql.join(again.map((k) => sql`${table[k]} = ${data[k]}`), sql` and `)} for update) select 1 / count(*) from s`)] : [];
};

// A bulk write's links, checked for the whole batch: { rows } — the rows to store — or { status: 400,
// error, field, ids }, and nothing is written. held: Map(row id → the stored row) for an overwrite;
// also: { kind, ids } — a bulk create's own new rows, live without a read for a link of their kind
// (linkIds.js's bulkLinksAsked).
export async function checkBulkLinks(spec, rows, orgId, { held = null, also = null } = {}) {
    const asked = bulkLinksAsked(spec, rows, { held, also });
    if (asked.error) return asked;
    if (!asked.asks.length) return { rows: Array.isArray(rows) ? rows : [] };
    return bulkLinksDecided(asked.asks, rows, await liveOfAsks(asked.asks, orgId));
}

// A settings save's lists, checked (state §0.221 — batch 4b-3, step A): the ids inside a team, a territory, a crew
// and a quote template name this org's members, technicians, vehicles and products (linkIds.js's SETTINGS_LINKS) —
// { set: {} }, or { status, error, field } naming the list, and nothing is written. stored: the org's settings extra
// as the save read it. Nothing is rewritten: none of these kinds is ever merged away.
export async function checkSettingsLinks(data, stored, orgId) {
    const asked = settingsLinksAsked(data, stored);
    if (asked.error) return asked;
    if (!asked.asks.length) return { set: {} };
    return linksDecided(asked.asks, data, await liveOfAsks(asked.asks, orgId));
}

// ── A team is one record (state §0.222 — batch 4b-3, step C) ──────────────────

// The org's team names by id (Q7 — a member's team is stored with the name its list gives it now): the teams list
// alone, never the rest of the row (its key is in it), from every settings row of the org (there is one).
export async function teamNamesInOrg(orgId) {
    const listed = await db.select({ teams: sql`${settings.extra}->'teams'` }).from(settings)
        .where(eq(settings.orgId, orgId));
    return teamNamesOf(listed.flatMap((r) => (Array.isArray(r.teams) ? r.teams : [])));
}

// A member's removal, and their ids off the org's team and territory lists and every other member's manager (the id and its
// name, one pair — state §0.406), in one transaction (Q9 — the member DELETE, an invitation's revoke, the Admin clear).
// removal: the statement removing them, built and not yet run. The lists are read, cleaned (linkIds.js membersOffLists) and written only while they are as read, so a settings save that
// lands between the read and the write is never put back: the write then lands nothing, and it is tried again on a
// fresh read, twice at most. Nothing to clean — no settings row, an extra that is no object, a member no list names —
// is the removal and the managers alone. { removed: the removal's own answer, lists: the lists as written ({} for none), revs: their
// new revision tokens (state §0.224 — a tab that loaded the lists before is refused its next save of them, shown the
// latest; the screen that removed the member takes these) } — or lists null and listsLeft when every try met a newer
// save: the member is removed, the lists still name them.
// beforeWrite is a test seam (tests/integration/teams.itest.mjs lands a save between the read and the write); no
// caller passes it.
export async function removeWithLists(orgId, ids, removal, { beforeWrite = null } = {}) {
    let removed = null, ran = false;
    const unmanaged = db.update(users).set({ profile: profileWith({ manager: null, managerId: null }), updatedAt: new Date() })
        .where(and(eq(users.orgId, orgId), inArray(sql`${users.profile}->>'managerId'`, ids.filter(Boolean))));
    for (let tries = 0; tries < 3; tries++) {
        const [row] = await db.select({ id: settings.id, extra: settings.extra, asRead: sql`${settings.extra}::text` }).from(settings)
            .where(eq(settings.orgId, orgId));
        const cleanable = !!row && !!row.extra && typeof row.extra === 'object' && !Array.isArray(row.extra);
        const { patch } = cleanable ? membersOffLists(row.extra, ids) : { patch: {} };
        if (!Object.keys(patch).length) {
            if (!ran) [removed] = await db.batch([removal, unmanaged]);
            return { removed, lists: {}, revs: {} };
        }
        const newRevs = revsMinted(Object.keys(patch), mintRev);
        const write = db.update(settings).set({ extra: extraPatched(patch, newRevs) })
            .where(and(eq(settings.orgId, orgId), eq(settings.id, row.id), sql`jsonb_typeof(${settings.extra}) = 'object'`,
                sql`${settings.extra}->'teams' is not distinct from (${row.asRead}::jsonb)->'teams'`,
                sql`${settings.extra}->'territories' is not distinct from (${row.asRead}::jsonb)->'territories'`))
            .returning({ id: settings.id });
        if (beforeWrite) await beforeWrite(tries);
        let landed;
        if (ran) landed = await write;
        else { [removed, , landed] = await db.batch([removal, unmanaged, write]); ran = true; }
        if (landed.length) return { removed, lists: patch, revs: newRevs };
    }
    return { removed, lists: null, listsLeft: true, revs: {} };
}

// ── The backup restore's clean-up (E4) ────────────────────────────────────────

// Every link batch 4 checks, and a deal's account (§0.198's), as the restore clears it: [table, column key,
// kind, shape, the list a mirror column repeats]. A mirror stands before its list.
const RESTORE_LINKS = [
    [contacts, 'accountId', 'account', 'one'],
    [contacts, 'managers', 'contact', 'chips'],
    [contacts, 'directReports', 'contact', 'chips'],
    [activities, 'accountId', 'account', 'one'],
    [activities, 'opportunityId', 'deal', 'one'],
    [activities, 'leadId', 'lead', 'one'],
    [activities, 'contactId', 'contact', 'one', 'contactIds'],
    [activities, 'contactIds', 'contact', 'many'],
    [tasks, 'accountId', 'account', 'one'],
    [tasks, 'opportunityId', 'deal', 'one'],
    [tasks, 'contactId', 'contact', 'one', 'contacts'],
    [tasks, 'contacts', 'contact', 'chips'],
    [accounts, 'parentAccountId', 'account', 'one'],
    // The record one merged away was merged into (state §0.435; Jeff, 15 Dec, Q83: "A").
    [accounts, 'mergedIntoId', 'account', 'one'],
    [contacts, 'mergedIntoId', 'contact', 'one'],
    [opportunities, 'accountId', 'account', 'one'],
    [opportunities, 'contactIds', 'contact', 'many'],
    [dispatchCustomers, 'accountId', 'account', 'one'],
    [dispatchJobs, 'locationId', 'location', 'one'],
    [dispatchJobs, 'accountId', 'account', 'one'],
    [dispatchJobs, 'opportunityId', 'deal', 'one'],
    // Dispatch's (batch 4b-1, §0.201): a job's crew, vehicle, units, plan, linked jobs and quote; a vehicle's
    // technician; a technician's vehicle and login; a unit's holder; a customer's plan and preferred
    // technician.
    [dispatchJobs, 'assignedTechId', 'technician', 'one'],
    [dispatchJobs, 'coTechIds', 'technician', 'many'],
    [dispatchJobs, 'assignedVehicleId', 'vehicle', 'one'],
    [dispatchJobs, 'assignedEquipmentIds', 'equipment', 'many'],
    [dispatchJobs, 'servicePlanId', 'plan', 'one'],
    [dispatchJobs, 'followUpJobId', 'job', 'one'],
    [dispatchJobs, 'parentJobId', 'job', 'one'],
    [dispatchJobs, 'quoteId', 'quote', 'one'],
    [dispatchVehicles, 'assignedTechId', 'technician', 'one'],
    [dispatchTechnicians, 'assignedVehicleId', 'vehicle', 'one'],
    [dispatchTechnicians, 'userId', 'login', 'one'],
    [dispatchEquipment, 'checkedOutToId', 'technician', 'one'],
    [dispatchEquipment, 'checkedOutJobId', 'job', 'one'],
    [dispatchCustomers, 'servicePlanId', 'plan', 'one'],
    [dispatchCustomers, 'preferredTechId', 'technician', 'one'],
];

// On the rows a write inserted — restored: Map(table → [ids]) — every link that names no row of this org is
// cleared: a scalar set null; a list's entries that name none dropped, the rest kept in their order (an entry
// that names no record by its id — a chip with no id, an empty one — is kept). A dispatch job's customer and a
// quote's deal cannot be cleared (both columns are required): such rows are counted, not changed — and since
// §0.201 a service location's customer, a job line item's and a status-history row's job. A field whose
// clean-up fails is named and the rest go on. An equipment unit whose holder (technician and job) it
// cleared, checked out to no one, is back on the shelf: available, no check-out time (shelfFailed: that
// update failed — the links are cleared, the units still read checked out). Answers { cleared,
// jobsWithoutCustomer, quotesWithoutDeal, locationsWithoutCustomer, lineItemsWithoutJob, historyWithoutJob,
// visitsWithoutCustomer, visitsWithoutPlan, timeOffWithoutTech, timeOffTypesOff, shelfFailed, failed }: cleared the links cleared — a list's stray entries one each, a mirror (an activity's or a task's
// contactId) only where its list does not hold the same id: the pair is one link.
// waiting (state §0.436): Map(table → ids) of the restore's own rows that did not land and still may — not reached, not sent, or
// not taken for a fault of the app's. A link to one stands, as an owner's does (clearOwners): a row already here is never
// cleaned again, so a link cleared for a record the next restore brings back was lost for good.
export async function clearStrayLinks(orgId, restored, waiting = new Map()) {
    let cleared = 0;
    let carried = 0;   // a mirror's ids its list holds: the list's clean-up counts them — or, if it fails, here
    const failed = [];
    const unheld = new Set();   // the equipment units whose holder was cleared
    let shelfFailed = false;    // and could not be put back on the shelf
    const mirrors = [];         // the rows whose one contact was cleared, its list beside it
    for (const [table, key, kind, shape, mirrorOf] of RESTORE_LINKS) {
        const ids = (restored && restored.get(table)) || [];
        if (!ids.length) continue;
        try {
            const done = await clearField(orgId, table, ids, key, kind, shape, mirrorOf, waiting);
            cleared += done.cleared;
            carried = done.mirrored;
            if (table === dispatchEquipment) for (const id of done.ids || []) unheld.add(id);
            if (mirrorOf && done.ids.length) mirrors.push([table, key, mirrorOf, done.ids]);
        } catch (e) {
            cleared += carried;
            carried = 0;
            failed.push(`${getTableName(table)}.${key}`);
            console.warn('clearStrayLinks:', getTableName(table), key, e?.cause?.message || e?.message);
        }
    }
    if (unheld.size) {
        try {
            await db.update(dispatchEquipment).set({ status: 'available', checkedOutAt: null })
                .where(and(eq(dispatchEquipment.orgId, orgId), inArray(dispatchEquipment.id, [...unheld]), eq(dispatchEquipment.status, 'checked_out'),
                    sql`coalesce(${dispatchEquipment.checkedOutToId}, '') = ''`, sql`coalesce(${dispatchEquipment.checkedOutJobId}, '') = ''`));
        } catch (e) {
            shelfFailed = true;
            console.warn('clearStrayLinks: dispatch_equipment status', e?.cause?.message || e?.message);
        }
    }
    // An activity's or a task's one contact is its list's: the primary, else the first left in it, once both are cleared (§0.435).
    for (const [table, key, listKey, ids] of mirrors) {
        if (failed.includes(`${getTableName(table)}.${listKey}`)) continue;   // a list not cleaned may hold the id just cleared
        const list = table[listKey];
        try {
            await db.update(table).set({ [key]: sql`(SELECT nullif(CASE WHEN jsonb_typeof(x.e) = 'object' THEN x.e ->> 'id' ELSE x.e #>> '{}' END, '') FROM jsonb_array_elements(${list}) WITH ORDINALITY AS x(e, i) ORDER BY coalesce(x.e ->> 'primary', '') = 'true' DESC, x.i LIMIT 1)` })
                .where(and(eq(table.orgId, orgId), inArray(table.id, ids), sql`jsonb_typeof(${list}) = 'array'`));
        } catch (e) {
            failed.push(`${getTableName(table)}.${key}`);
            console.warn('clearStrayLinks:', getTableName(table), key, 'from its list', e?.cause?.message || e?.message);
        }
    }
    // A quote line's product and a member's team, manager and pins (state §0.205; the manager since §0.212): links inside a
    // jsonb value, which clearField
    // cannot read as a column — read apart, below; counted with the links cleared, a field that fails named.
    cleared += await clearLineProducts(orgId, restored, failed, waiting);
    cleared += await clearMemberLinks(orgId, restored, failed, waiting);
    cleared += await clearSettingsLinks(orgId, restored, failed, waiting);
    cleared += await clearPlanLinks(orgId, restored, failed, waiting);
    const jobsWithoutCustomer = await countRequired(orgId, restored, dispatchJobs, 'customerId', dispatchCustomers, failed, waiting);
    const quotesWithoutDeal = await countRequired(orgId, restored, quotes, 'opportunityId', opportunities, failed, waiting);
    const locationsWithoutCustomer = await countRequired(orgId, restored, dispatchServiceLocations, 'customerId', dispatchCustomers, failed, waiting);
    const lineItemsWithoutJob = await countRequired(orgId, restored, dispatchJobLineItems, 'jobId', dispatchJobs, failed, waiting);
    const historyWithoutJob = await countRequired(orgId, restored, dispatchJobStatusHistory, 'jobId', dispatchJobs, failed, waiting);
    const visitsWithoutCustomer = await countRequired(orgId, restored, dispatchPlanVisits, 'customerId', dispatchCustomers, failed, waiting);
    const visitsWithoutPlan = await countRequired(orgId, restored, dispatchPlanVisits, 'planId', dispatchServicePlans, failed, waiting);
    const timeOffWithoutTech = await countRequired(orgId, restored, dispatchScheduleBlocks, 'techId', dispatchTechnicians, failed, waiting);
    const timeOffTypesOff = await countTypesOff(orgId, restored, failed, waiting);
    return { cleared, jobsWithoutCustomer, quotesWithoutDeal, locationsWithoutCustomer, lineItemsWithoutJob, historyWithoutJob, visitsWithoutCustomer, visitsWithoutPlan, timeOffWithoutTech, timeOffTypesOff, shelfFailed, failed };
}

// The rows a write inserted that name an owner no member of this org is: unassigned, how many (state §0.435; Jeff, 15 Dec, Q83:
// "A"). The name typed beside it stays, as filed. A member the restore brought back, inactive, is one; one of the file's it did
// not reach (waiting: ids) keeps what is theirs, so the file restored again finds them. { cleared, failed: the tables not done }.
export async function clearOwners(orgId, restored, waiting = []) {
    let cleared = 0;
    const failed = [];
    for (const table of [opportunities, accounts, contacts, leads, tasks, activities]) {
        const ids = restored.get(table) || [];
        if (!ids.length) continue;
        try {
            cleared += (await db.update(table).set({ ownerId: null })
            .where(and(eq(table.orgId, orgId), inArray(table.id, ids), isNotNull(table.ownerId), waiting.length ? notInArray(table.ownerId, waiting) : undefined,
                sql`NOT EXISTS (${db.select({ one: sql`1` }).from(users).where(and(eq(users.orgId, orgId), sql`${users.id} = ${table.ownerId}`))})`))
            .returning({ id: table.id })).length;
        } catch (e) {
            failed.push(getTableName(table));
            console.warn('clearOwners:', getTableName(table), e?.cause?.message || e?.message);
        }
    }
    return { cleared, failed };
}

// The rows a restore inserted for a member it could bring back only under a number ("Pat Smith (2)"): each carries the name filed
// beside their id, another member's here — which a list, an export or an import reads as theirs (state §0.436). The name follows the
// owner id, on these rows alone and only where it still reads as filed; each label's column is as long as the name's. { moved, failed: the tables not done }.
const OWNED = Object.freeze({ opportunity: opportunities, account: accounts, lead: leads, contact: contacts, task: tasks, activity: activities });
export async function ownersRenamed(orgId, restored, filed) {
    if (!(filed || []).length || !Object.values(OWNED).some((t) => restored.get(t)?.length)) return { moved: 0, failed: [] };
    let moved = 0;
    const failed = [];
    const renamed = numberedHere(await memberNamesOf(orgId), filed);
    for (const [entity, table] of renamed.length ? Object.entries(OWNED) : []) {
        const ids = restored.get(table) || [], key = OWNER_NAME_KEYS[entity];
        if (!ids.length) continue;
        try {
            const done = await db.batch(renamed.map((m) => db.update(table).set({ [key]: m.to })
                .where(and(eq(table.orgId, orgId), inArray(table.id, ids), eq(table.ownerId, m.id), sql`lower(btrim(${table[key]})) = lower(${m.from})`)).returning({ id: table.id })));
            moved += done.reduce((n, rows) => n + rows.length, 0);
        } catch (e) {
            failed.push(getTableName(table));
            console.warn('ownersRenamed:', getTableName(table), e?.cause?.code || e?.message);
        }
    }
    return { moved, failed };
}

// The rows a write inserted that name an account or a contact merged into another since (state §0.435): each link moved to the
// record it was merged into, an account under a merged-away parent placed again (src/utils/restoredLinks.js decides) — each
// row written only while it stands as read, the accounts under the org's tree lock. { followed, atTop, failed } — what was
// done stands and is counted where a later write fails; a read that fails throws. The accounts first: which are sites, and what
// stands above one, is asked of the tree as they leave it. hadAccount: linksFollowed's.
const FOLLOWED = [
    ['contacts', contacts, ['accountId', 'company', 'managers', 'directReports']],
    ['opportunities', opportunities, ['accountId', 'account', 'site', 'contactIds', 'contacts']],
    ['tasks', tasks, ['accountId', 'contactId', 'contacts']],
    ['activities', activities, ['accountId', 'contactId', 'contactIds']],
    ['jobs', dispatchJobs, ['accountId']],
];
const colsOf = (table, keys) => Object.fromEntries(['id', ...keys].map((k) => [k, table[k]]));
const heldAs = (table, values) => Object.entries(values).map(([k, v]) => (table[k].getSQLType() === 'jsonb'
    ? sql`coalesce(${table[k]}, 'null'::jsonb) = ${JSON.stringify(v ?? null)}::jsonb`
    : v == null ? isNull(table[k]) : eq(table[k], v)));
export async function followMerged(orgId, restored, hadAccount) {
    const landedIds = (table) => restored.get(table) || [];
    if (![accounts, ...FOLLOWED.map(([, table]) => table)].some((t) => landedIds(t).length)) return { followed: 0, atTop: 0, failed: false };
    const merged = await Promise.all([accounts, contacts].map((t) => db.select({ id: t.id }).from(t).where(and(eq(t.orgId, orgId), eq(t.mergeArchived, true))).limit(1)));
    if (!merged.some((rows) => rows.length)) return { followed: 0, atTop: 0, failed: false };
    const orgAccounts = await db.select(colsOf(accounts, ['name', 'parentAccountId', 'accountTier', 'mergeArchived', 'mergedIntoId'])).from(accounts).where(eq(accounts.orgId, orgId));
    const orgContacts = await db.select(colsOf(contacts, ['firstName', 'lastName', 'title', 'email', 'mergeArchived', 'mergedIntoId'])).from(contacts).where(eq(contacts.orgId, orgId));
    const landed = {};
    for (const [key, table, cols] of FOLLOWED) {
        landed[key] = landedIds(table).length ? await db.select(colsOf(table, cols)).from(table).where(and(eq(table.orgId, orgId), inArray(table.id, landedIds(table)))) : [];
    }
    const write = (table, { id, old, new: now }) => db.update(table).set(now).where(and(eq(table.orgId, orgId), eq(table.id, id), ...heldAs(table, old))).returning({ id: table.id });
    let followed = 0, atTop = 0, failed = false, tree = orgAccounts;
    const missed = (e) => { failed = true; console.warn('followMerged:', e?.cause?.message || e?.message); };
    const parents = parentsFollowed(orgAccounts, landedIds(accounts));
    if (parents.writes.length) {
        const rests = parents.writes.map((w) => placeRests(orgAccounts, { selfId: w.id, parentIds: [w.new.parentAccountId] }));
        const rows = [...new Map(rests.flatMap((r) => r.rows).map((r) => [r.id, r])).values()];
        try {
            await db.batch([...placeStill(orgId, { rows, branch: [...new Set(rests.flatMap((r) => r.branch))] }), ...parents.writes.map((w) => write(accounts, w))]);
            followed += parents.under; atTop = parents.atTop;
            const placed = new Map(parents.writes.map((w) => [w.id, w.new]));
            tree = orgAccounts.map((a) => ({ ...a, ...placed.get(a.id) }));
        } catch (e) { missed(e); }
    }
    const moves = linksFollowed({ landed, accounts: tree, contacts: orgContacts, hadAccount });
    const writes = FOLLOWED.flatMap(([key, table]) => moves[key].map((m) => write(table, m)));
    for (let i = 0; i < writes.length; i += 50) {
        try { followed += (await db.batch(writes.slice(i, i + 50))).filter((r) => r.length).length; } catch (e) { missed(e); }
    }
    return { followed, atTop, failed };
}

// What the restore still waits for, beside what this org holds: in a statement (named: an id's expression), and in a Map of live ids.
const waitsIn = (waiting, table, named) => (waiting.get(table)?.length ? sql` OR ${named} IN (SELECT jsonb_array_elements_text(${JSON.stringify(waiting.get(table))}::jsonb))` : null);
const awaited = (live, waiting, table) => { for (const id of waiting.get(table) || []) if (!live.has(id)) live.set(id, id); return live; };

// One field of the rows inserted, cleared of what names no row of this org: { cleared, mirrored, ids } — the
// links cleared, a mirror's ids its list holds (counted by the list's own clean-up), and a scalar's rows cleared.
async function clearField(orgId, table, ids, key, kind, shape, mirrorOf, waiting) {
    const col = table[key];
    // The row a link names, read apart from the row restored (an account's own parent, a job's own parent job):
    // its table aliased inside the sub-select, where the alias hides the table's own name from the outer row. A
    // login names a member of this org by their Clerk identity.
    const named = SWEPT[kind];
    const inOrg = kind === 'login'
        ? (expr) => sql`EXISTS (${db.select({ one: sql`1` }).from(users).where(and(eq(users.orgId, orgId), sql`${users.clerkUserId} = ${expr}`))})`
        : (expr) => {
            const here = sql`EXISTS (SELECT 1 FROM ${named} AS link_parent WHERE link_parent.id = ${expr} AND link_parent.org_id = ${orgId})`, or = waitsIn(waiting, named, expr);
            return or ? sql`(${here}${or})` : here;
        };
    if (shape === 'one') {
        // A mirror is counted only where its list does not hold the same id — read before the list is cleared.
        let mirrored = 0;
        if (mirrorOf) {
            const list = table[mirrorOf];
            const [{ n }] = await db.select({ n: sql`count(*)`.mapWith(Number) }).from(table)
                .where(and(eq(table.orgId, orgId), inArray(table.id, ids), isNotNull(col), sql`${col} <> ''`, sql`NOT ${inOrg(col)}`,
                    sql`jsonb_typeof(${list}) = 'array'`, sql`(${list} @> jsonb_build_array(${col}) OR ${list} @> jsonb_build_array(jsonb_build_object('id', ${col})))`));
            mirrored = n;
        }
        // An account whose parent is cleared stands at the top: an account (D21 — a cleared parent makes it one).
        const set = table === accounts && key === 'parentAccountId' ? { [key]: null, accountTier: 'account' } : { [key]: null };
        const done = await db.update(table).set(set)
            .where(and(eq(table.orgId, orgId), inArray(table.id, ids), isNotNull(col), sql`${col} <> ''`, sql`NOT ${inOrg(col)}`))
            .returning({ id: table.id });
        return { cleared: done.length - mirrored, mirrored, ids: done.map((r) => r.id) };
    }
    // An entry's id as src/utils/linkIds.js's heldIds reads it: a chip's id, or the entry itself.
    const el = shape === 'chips' ? sql`(CASE WHEN jsonb_typeof(e) = 'object' THEN e ->> 'id' ELSE e #>> '{}' END)` : sql`(e #>> '{}')`;
    const keep = sql`(coalesce(${el}, '') = '' OR ${inOrg(el)})`;
    const [{ strays }] = await db.select({ strays: sql`coalesce(sum((SELECT count(*) FROM jsonb_array_elements(${col}) e WHERE NOT ${keep})), 0)`.mapWith(Number) })
        .from(table).where(and(eq(table.orgId, orgId), inArray(table.id, ids), sql`jsonb_typeof(${col}) = 'array'`));
    if (!strays) return { cleared: 0, mirrored: 0 };
    await db.update(table)
        .set({ [key]: sql`(SELECT coalesce(jsonb_agg(x.e ORDER BY x.i), '[]'::jsonb) FROM jsonb_array_elements(${col}) WITH ORDINALITY AS x(e, i) WHERE ${keep})` })
        .where(and(eq(table.orgId, orgId), inArray(table.id, ids), sql`jsonb_typeof(${col}) = 'array'`,
            sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${col}) e WHERE NOT ${keep})`));
    return { cleared: strays, mirrored: 0 };
}

// The rows inserted whose required link names no row of this org — counted, never changed (a job's customer,
// a quote's deal: both columns are NOT NULL).
async function countRequired(orgId, restored, table, key, parentTable, failed, waiting) {
    const ids = (restored && restored.get(table)) || [];
    if (!ids.length) return 0;
    try {
        const or = waitsIn(waiting, parentTable, table[key]);
        const stray = await db.select({ id: table.id }).from(table)
            .where(and(eq(table.orgId, orgId), inArray(table.id, ids),
                sql`NOT EXISTS (SELECT 1 FROM ${parentTable} AS link_parent WHERE link_parent.id = ${table[key]} AND link_parent.org_id = ${orgId})`, or ? sql`NOT (false${or})` : undefined));
        return stray.length;
    } catch (e) {
        failed.push(`${getTableName(table)}.${key}`);
        console.warn('clearStrayLinks:', getTableName(table), key, e?.cause?.message || e?.message);
        return 0;
    }
}

// A restored quote's lines (state §0.205 — Jeff, 15 Oct: "Fix both in 4b-2"): a line whose product names no product of
// this org has its product cleared — the line kept, its name, price and quantity as filed, the quote's totals as filed;
// linkIds.js's lineProductsCleared decides (run by tests/member-links.test.mjs). A quote whose lines are no list is left
// as it is. Written whatever the quote's status, as every clean-up write is the restore's. One batch, all or none.
async function clearLineProducts(orgId, restored, failed, waiting) {
    const ids = (restored && restored.get(quotes)) || [];
    if (!ids.length) return 0;
    try {
        const held = await db.select({ id: quotes.id, lineItems: quotes.lineItems }).from(quotes)
            .where(and(eq(quotes.orgId, orgId), inArray(quotes.id, ids)));
        const live = awaited(await liveIdsInOrg('product', held.flatMap((q) => (Array.isArray(q.lineItems) ? productIdsOf(q.lineItems) : [])), orgId), waiting, products);
        let cleared = 0;
        const writes = [];
        for (const q of held) {
            const done = lineProductsCleared(q.lineItems, live);
            if (!done.cleared) continue;
            cleared += done.cleared;
            // Its edit stamped (§0.277): a quote save read before it is refused (rowAsRead), never writes the ids back.
            writes.push(db.update(quotes).set({ lineItems: done.lines, updatedAt: new Date() }).where(and(eq(quotes.orgId, orgId), eq(quotes.id, q.id))));
        }
        if (writes.length) await db.batch(writes);
        return cleared;
    } catch (e) {
        failed.push('quotes.lineItems');
        console.warn('clearStrayLinks:', 'quotes', 'lineItems', e?.cause?.message || e?.message);
        return 0;
    }
}

// A restored member's team and pins (state §0.205 — Jeff, 15 Oct: "a member's unknown team (with its joined date) and
// unknown pins"): a team that names no entry of this org's teams list — the list as the restore leaves it — is cleared
// with the date they joined it (the team's name kept), and a pin that names no saved report of this org is dropped, the
// rest kept in their order; and since §0.212 a manager that names no member of this org — the members as the restore
// leaves them — or the member themselves is cleared, the name kept; linkIds.js's memberLinksCleared decides. Only those
// keys are written, merged into the
// profile as stored — the quota plans and every other key kept — and only where the profile is stored as an object: its
// stored kind is read with it, and a member whose profile is stored as anything else is skipped before anything is
// counted (state §0.205 — the review: JSON text a file gave is stored as a jsonb string, which the read hands back
// parsed, an object, while the write's guard leaves it as it is — it was counted as cleared, and nothing was).
async function clearMemberLinks(orgId, restored, failed, waiting) {
    const ids = (restored && restored.get(users)) || [];
    if (!ids.length) return 0;
    try {
        const held = await db.select({ id: users.id, profile: users.profile, kind: sql`jsonb_typeof(${users.profile})` }).from(users)
            .where(and(eq(users.orgId, orgId), inArray(users.id, ids)));
        const own = (p) => (p && typeof p === 'object' && !Array.isArray(p) ? p : {});
        // While the settings row is waited for, or the org has none, no team is judged: there is no list to judge it by.
        const teamIds = held.map((m) => own(m.profile).teamId);
        const unread = waiting.has(settings) || (teamIds.some(Boolean) && !(await settingsHere(orgId)));
        const teams = unread ? new Map(teamIds.map((id) => [id, id])) : await liveIdsInOrg('team', teamIds, orgId);
        const reports = await liveIdsInOrg('report', held.flatMap((m) => (Array.isArray(own(m.profile).pinnedReports) ? own(m.profile).pinnedReports : [])), orgId);
        const members = awaited(await liveIdsInOrg('member', held.map((m) => own(m.profile).managerId), orgId), waiting, users);
        let cleared = 0;
        const writes = [];
        for (const m of held) {
            // The write's own guard, read first (state §0.205): a profile it would not write is not counted.
            if (m.kind !== 'object') continue;
            const done = memberLinksCleared(m.profile, teams, reports, members, m.id);
            if (!done.cleared) continue;
            cleared += done.cleared;
            writes.push(db.update(users).set({
                profile: sql`coalesce(${users.profile}, '{}'::jsonb) || ${JSON.stringify(done.patch)}::jsonb`,
                teamJoinedAt: 'teamId' in done.patch ? null : sql`${users.teamJoinedAt}`,
            }).where(and(eq(users.orgId, orgId), eq(users.id, m.id), sql`jsonb_typeof(${users.profile}) = 'object'`)));
        }
        if (writes.length) await db.batch(writes);
        return cleared;
    } catch (e) {
        failed.push('users.profile');
        console.warn('clearStrayLinks:', 'users', 'profile', e?.cause?.message || e?.message);
        return 0;
    }
}

// A restored service plan's links into the org's lists (state §0.436), as the plan's own save asks them: a visit template that names
// no job template is cleared, a covered job type that names no job type dropped, the rest kept in their order — each plan only as
// read. While the settings row is waited for, or the org has none, neither is judged.
const settingsHere = async (orgId) => (await db.select({ id: settings.id }).from(settings).where(eq(settings.orgId, orgId)).limit(1)).length > 0;
async function clearPlanLinks(orgId, restored, failed, waiting) {
    const ids = restored.get(dispatchServicePlans) || [];
    if (!ids.length || waiting.has(settings)) return 0;
    try {
        const plans = await db.select({ id: dispatchServicePlans.id, visitTemplateId: dispatchServicePlans.visitTemplateId, coveredJobTypes: dispatchServicePlans.coveredJobTypes })
            .from(dispatchServicePlans).where(and(eq(dispatchServicePlans.orgId, orgId), inArray(dispatchServicePlans.id, ids)));
        if (!plans.some((p) => p.visitTemplateId || coveredJobTypesOf(p.coveredJobTypes).length) || !(await settingsHere(orgId))) return 0;
        const templates = await liveIdsInOrg('jobTemplate', plans.map((p) => p.visitTemplateId), orgId);
        const types = await liveIdsInOrg('jobType', plans.flatMap((p) => coveredJobTypesOf(p.coveredJobTypes)), orgId);
        let cleared = 0;
        for (const { id, ...read } of plans) {
            const set = {}, covered = coveredJobTypesOf(read.coveredJobTypes), kept = covered.filter((t) => types.has(t));
            if (read.visitTemplateId && !templates.has(read.visitTemplateId)) set.visitTemplateId = null;
            if (kept.length < covered.length) set.coveredJobTypes = kept;
            if (!Object.keys(set).length) continue;
            const done = await db.update(dispatchServicePlans).set(set).where(and(eq(dispatchServicePlans.orgId, orgId), eq(dispatchServicePlans.id, id), ...heldAs(dispatchServicePlans, read))).returning({ id: dispatchServicePlans.id });
            if (done.length) cleared += ('visitTemplateId' in set ? 1 : 0) + covered.length - kept.length;
        }
        return cleared;
    } catch (e) {
        failed.push('dispatch_service_plans.visit_template_id, covered_job_types');
        console.warn('clearStrayLinks:', 'dispatch_service_plans', e?.cause?.code || e?.message);
        return 0;
    }
}

// The restored time off of a type the org's list lacks, counted and kept (as a licence level is, §0.326) — an entry already over
// is history: the last day still on somewhere in the world, as listHolds asks it (_listHolds.mjs).
async function countTypesOff(orgId, restored, failed, waiting) {
    const ids = restored.get(dispatchScheduleBlocks) || [];
    if (!ids.length || waiting.has(settings)) return 0;
    try {
        const rows = await db.select({ blockType: dispatchScheduleBlocks.blockType }).from(dispatchScheduleBlocks)
            .where(and(eq(dispatchScheduleBlocks.orgId, orgId), inArray(dispatchScheduleBlocks.id, ids), gte(dispatchScheduleBlocks.endDate, dayInZone(new Date(), 'Etc/GMT+12'))));
        const own = await liveIdsInOrg('blockType', rows.map((r) => r.blockType), orgId);
        return rows.filter((r) => r.blockType && !own.has(r.blockType)).length;
    } catch (e) {
        failed.push('dispatch_schedule_blocks.block_type');
        console.warn('clearStrayLinks:', 'dispatch_schedule_blocks', e?.cause?.code || e?.message);
        return 0;
    }
}

// A restored settings row's lists (state §0.221 — batch 4b-3, step A): only where the restore LANDED the org's settings
// row — a row the org already had is left as it is, byte for byte (the insert does nothing over it, so it is not in
// `restored`). In a team, a territory, a crew and a quote template, what names no member, technician, vehicle or
// product of this org — as the restore leaves them — is cleared (linkIds.js's settingsLinksCleared decides), counted
// with the links cleared. Only the lists it changed are written, merged into the row's extra as stored.
async function clearSettingsLinks(orgId, restored, failed, waiting) {
    const ids = (restored && restored.get(settings)) || [];
    if (!ids.length) return 0;
    try {
        const held = await db.select({ id: settings.id, extra: settings.extra, asRead: sql`${settings.extra}::text` }).from(settings)
            .where(and(eq(settings.orgId, orgId), inArray(settings.id, ids)));
        let cleared = 0;
        const writes = [], counts = [];
        for (const row of held) {
            const byKind = settingsLinkIdsByKind(row.extra);
            const live = new Map();
            for (const [kind, named] of byKind) live.set(kind, awaited(await liveIdsInOrg(kind, named, orgId, { follow: false }), waiting, kind === 'member' ? users : TABLES[kind]));
            // A list stored before members had app ids holds a member's Clerk id, read as that member (state §0.222, Jeff's J1):
            // it names one of this org, so it is no stray (state §0.435).
            const named = (byKind.get('member') || []).filter((id) => typeof id === 'string' && id && !live.get('member').has(id));
            if (named.length) for (const u of await db.select({ login: users.clerkUserId }).from(users).where(and(eq(users.orgId, orgId), inArray(users.clerkUserId, named)))) live.get('member').set(u.login, u.login);
            const done = settingsLinksCleared(row.extra, (kind) => live.get(kind) || new Map());
            if (!done.cleared) continue;
            counts.push(done.cleared);
            // Each list only as the restore left it, with a new token (state §0.224): a save landing since is never put
            // back — its strays then stay (Q3), and are not counted.
            const asLanded = Object.keys(done.patch).map((key) => sql`(${settings.extra}->${key}::text) is not distinct from ((${row.asRead}::jsonb)->${key}::text)`);
            writes.push(db.update(settings).set({ extra: extraPatched(done.patch, revsMinted(Object.keys(done.patch), mintRev)) })
                .where(and(eq(settings.orgId, orgId), eq(settings.id, row.id), sql`jsonb_typeof(${settings.extra}) = 'object'`, ...asLanded))
                .returning({ id: settings.id }));
        }
        if (writes.length) (await db.batch(writes)).forEach((landed, i) => { if (landed.length) cleared += counts[i]; });
        return cleared;
    } catch (e) {
        failed.push('settings.extra');
        console.warn('clearStrayLinks:', 'settings', 'extra', e?.cause?.message || e?.message);
        return 0;
    }
}
