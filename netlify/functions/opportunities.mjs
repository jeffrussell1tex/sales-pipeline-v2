import { db } from '../../db/index.js';
import { opportunities, users, accounts, contacts } from '../../db/schema.js';
import { eq, asc, and, inArray, isNull, sql } from 'drizzle-orm';
import { verifyAuth, canSeeAll, isReadOnly, requireRole, requireWrite } from './auth.mjs';
import { isRecordId, fitRefusal, batchRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
// The read rule, imported directly so a suite that mocks auth.mjs still runs it.
import { dealVisibleTo } from '../../src/utils/roles.js';
import { dealReadContext, ownerAsWritten, readHeldWrite, missedDealWrite } from './_dealAccess.mjs';
import { sendEmail, emailTemplates } from './send-email.mjs';
import { dispatchWebhook } from './webhooks.mjs';
import { postDealEvents, postBulkStageMove } from './send-slack.mjs';
import { dispatchAutomations } from './dispatch-automations.mjs';
import { dealEventData } from '../../src/utils/automationEvents.js';
import {
    serverErrorBody, writeAudit, writeAudits, getCallerName, getCallerId, bulkInsert, bulkUpsert, assertOwnership,
    ambiguousOwnerResponse,
    ownerDecided, ownersDecided, ownerAnswer,   // the owner a save names, one rule (state §0.365)
    resolveCaller, memberNamesOf,
    ownIdTaken, ownerWriteFilter, claimRefused,
} from './_lib.mjs';
import { amongRows } from './_bulk.mjs';
import { ownerColumnOf, mayMutate } from './_ownership.mjs';
import { rowsWithOwners } from '../../src/utils/ownerDecide.js';
import { deletionAudit, updateAudit, createAudit, bulkAudit } from './_audit.mjs';
import { partialRows } from './_sanitize.mjs';
import { requestDay } from './_screenDay.mjs';   // the day a deal is created, imported or moved: the screen's (state §0.425)
import { applyStageChanges, moveDayOf, stageMoveOf, resolveStageChange } from './_stage.mjs';
// A deal's team notes, one operation at a time (state §0.236): the rules, shared with the deal window.
import { noteOpOf, applyNoteOp, notesOf, NOTE_WORDS } from '../../src/utils/dealNotes.js';
// Its people, one change at a time (state §0.364): the rules, shared with Reports.
import { peopleOpOf, applyPeopleOp, stillNames, PEOPLE_WORDS } from '../../src/utils/dealPeople.js';
import { contactsReadable } from '../../src/utils/quoteRecipient.js';
import { crmReadScope } from '../../src/utils/roles.js';
import { notInOrg } from '../../src/utils/linkIds.js';
// A deal's close-date history (state §0.239): the words a refusal says, and a move's from → to.
import { HISTORY_WORDS, moveWords, isDay } from '../../src/utils/dealHistory.js';
// What a create may name of those lists (state §0.252): none with anything in it.
import { createListRefused } from '../../src/utils/dealCreate.js';

// A deal's created date is the server's once the deal exists (state §0.240, finding 5; Jeff, 10 Nov: "Server-owned"):
// a create keeps a real day it names — the member's, or an import's own Created Date — else the server's day; no
// save changes it (a screen's copy filled an empty one with the day of its first edit).
import { bulkStageSummary } from '../../src/utils/slackAlerts.js';
import { bulkAccountLinks, dealLinkDecided, dealLinkAsks } from '../../src/utils/dealAccount.js';
import { searchKey } from '../../src/utils/searchMatch.js';
import { checkLinks, checkBulkLinks, defaultPipelineIn, pipelinesInOrg, checkStages, stagesStill } from './_links.mjs';
import { openDealsIn } from '../../src/utils/pipelines.js';
import { isOpenDeal } from '../../src/utils/contactDeals.js';
import { decideProbabilities, probabilityAfterMove } from '../../src/utils/dealProbability.js';
import { decideCategories } from '../../src/utils/stages.js';
// A deal's score, kept on the deal by the server after each write that can move it (AI scoring batch 2A).
import { rescoreDeals, withDealScore } from './_dealScore.mjs';
// Who a deal's email goes to: its owner, by app id (state §0.304).
import { mailsOwner, ownerToMail, ownerLabel } from './_dealMail.mjs';
import { asItStands } from './_afterRules.mjs';   // the deal as its rules left it (state §0.358)
import { handedOn, textDealAssigned, textDealMoved } from './_memberTexts.mjs';   // the owner's texts, sent by the save (state §0.423)
import { handler as leadsHandler } from './leads.mjs';   // a convert's lead, by the leads endpoint's own rules (state §0.373)
import { MAIL_TIMEOUT_MS } from '../../src/utils/jobTime.js';
import { fitColumn } from '../../src/utils/columnFit.js';

// The lead a new deal was made from, marked Converted in the deal's own request (state §0.373; guide §18b187): a convert whose
// answer was lost, or came after an org switch, left its lead as it was. Through the leads endpoint as this caller, so who may
// change the lead, the converted date and lead.converted are its own. Never rejects, and the deal is stored whatever it says:
// null where it was not marked, and the screen asks the leads endpoint itself.
async function leadMarkedConverted(event, leadId) {
    if (typeof leadId !== 'string' || !leadId) return null;
    try {
        const res = await leadsHandler({ ...event, httpMethod: 'PUT', queryStringParameters: { id: leadId }, body: JSON.stringify({ id: leadId, status: 'Converted' }) });
        return res.statusCode === 200 ? JSON.parse(res.body).lead || null : null;
    } catch (err) {
        console.error('the deal was stored; its lead was not marked Converted:', err.message);
        return null;
    }
}

// The contacts a deal names, each a live contact of this org when a write names it anew (state §0.199;
// its account is accountLink's, below). Its pipeline, one of the org's (state §0.297): a create that names none is the org's
// default one's; a save that names it blank does not name it — it was written 'default' over the stored one, a pipeline an
// org whose own ids differ does not have.
const blankPipelineOff = (d) => { if (!d || typeof d !== 'object' || !('pipelineId' in d) || d.pipelineId) return d; const { pipelineId: _blank, ...rest } = d; return rest; };
// A `?check=true` on the deals bulk saves (state §0.366): a list of rows, its every refusal, nothing written.
import { CHECK_LIST_WORDS } from '../../src/utils/importCheck.js';   // one copy of the words (state §0.369)
export { CHECK_LIST_WORDS };
const isCheck = (event) => event?.queryStringParameters?.check === 'true';
const checkPassed = (data, headers) => ({ statusCode: 200, headers, body: JSON.stringify({ checked: data.length }) });
const DEAL_LINKS = [{ key: 'contactIds', kind: 'contact', shape: 'many' }, { key: 'pipelineId', kind: 'pipeline' }];

// The stored notes still as read — the compare of a note's compare-and-set (state §0.236). jsonb equality ignores
// key order; a row that stored no list compares as SQL NULL.
const notesStill = (stored) => (stored == null
    ? isNull(opportunities.comments)
    : sql`${opportunities.comments} = ${JSON.stringify(stored)}::jsonb`);
// A deal's people still as read (state §0.364): its contact ids and its contacts text, each NULL when it stored none.
const peopleStill = (deal) => and(
    deal.contactIds == null ? isNull(opportunities.contactIds) : sql`${opportunities.contactIds} = ${JSON.stringify(deal.contactIds)}::jsonb`,
    deal.contacts == null ? isNull(opportunities.contacts) : eq(opportunities.contacts, deal.contacts));
// A stage move's entry appended to the history AS STORED, in the write itself (state §0.236) — never a list a
// body sent, never one read before the write.
const historyWith = (entry) => sql`(CASE WHEN jsonb_typeof(${opportunities.stageHistory}) = 'array' THEN ${opportunities.stageHistory} ELSE '[]'::jsonb END) || ${JSON.stringify([entry])}::jsonb`;
// A list column as stored — anything not a list (a deal from before the column, none yet) read as an empty one.
const listOf = (col) => sql`(CASE WHEN jsonb_typeof(${col}) = 'array' THEN ${col} ELSE '[]'::jsonb END)`;
// A close-date move, decided IN the write (state §0.239; docs/design/close-date-history R3, Jeff's Q1): where the date as
// stored at that moment is not the one written — a date set where there was none and a date cleared included — its
// entry is appended to the history as stored; else the history stays. In ON CONFLICT DO UPDATE a column names the row
// as stored and `excluded` the row written, so neither the move nor its "from" can come from an older read: two saves
// at once each record the date they replaced. One expression serves a single save and a whole import batch: the save is a
// plain update since §0.419, where `excluded` is no name at all, so it hands in the date it writes (`to`).
// stands (state §0.376): the rows of an import whose stored date, or stage, stands — no move of theirs.
const noneOf = (ids) => (ids?.length ? sql`NOT ${amongRows(ids)} AND ` : sql``);
const closeDatesWith = ({ day, author, authorId, now, source, stands, to = sql`excluded.forecasted_close_date` }) => sql`CASE WHEN ${noneOf(stands)}${opportunities.forecastedCloseDate} IS DISTINCT FROM ${to} THEN ${listOf(opportunities.closeDateHistory)} || jsonb_build_array(jsonb_build_object('from', ${opportunities.forecastedCloseDate}, 'to', ${to}, 'date', ${day}::text, 'timestamp', ${now}::text, 'author', ${author}::text, 'authorId', ${authorId}::text, 'source', ${source}::text)) ELSE ${opportunities.closeDateHistory} END`;
// An import's stage move, appended in the write the same way (state §0.239, Jeff's Q4 — it was the list as read, written
// whole): where the stage as stored is set and is not the one written, dated the stage clock the import derived
// (applyStageChanges), else the import's day.
const importStagesWith = ({ day, author, authorId, now, stands }) => sql`CASE WHEN ${noneOf(stands)}${opportunities.stage} IS NOT NULL AND excluded.stage IS DISTINCT FROM ${opportunities.stage} THEN ${listOf(opportunities.stageHistory)} || jsonb_build_array(jsonb_build_object('prevStage', ${opportunities.stage}, 'stage', excluded.stage, 'date', COALESCE(excluded.stage_changed_date, ${day}::text), 'timestamp', ${now}::text, 'author', ${author}::text, 'authorId', ${authorId}::text, 'source', 'import')) ELSE ${opportunities.stageHistory} END`;

// ── Email helpers ─────────────────────────────────────────────────────────────

// Default notification preferences — all instant by default
const DEFAULT_PREFS = {
    stageChanged:        { enabled: true,  mode: 'instant' },
    dealAssigned:        { enabled: true,  mode: 'instant' },
    opportunityCreated:  { enabled: true,  mode: 'instant' },
    opportunityUpdated:  { enabled: false, mode: 'digest'  },
    dealClosed:          { enabled: true,  mode: 'instant' },
    commentAdded:        { enabled: true,  mode: 'instant' },
    taskDigest:          { enabled: true,  mode: 'digest'  },
    overdueTaskNudge:    { enabled: true,  mode: 'digest'  },
};

// The deal's owner's row (email, notification prefs, active) — by app id since §0.304; before it, by display name:
//
// orgId IS REQUIRED. This lookup was unscoped, which was survivable only while
// users.email carried a GLOBAL unique constraint -- one person, one org, so a
// display name could resolve in exactly one place. Per-org rosters removed that
// guarantee: two orgs may now each employ a "John Smith", and an unscoped match
// returns an ARBITRARY one of them. This function's result is an EMAIL ADDRESS
// that maybeEmail() then sends deal names, ARR and stage changes to, so the
// failure mode is one tenant's pipeline activity delivered to another tenant's
// employee. Same defect class as the caller lookup in 18b20.3, and missed by
// that sweep for the same reason: it is an inline query, not a call to the
// shared helper, so nothing textual matched it.
//
// Since §0.304 the recipient is the deal's OWNER, by app id (`_dealMail.mjs`): by the name the deal carried, a renamed
// member's emails went to nobody or to the member who took the old name.
async function dealOwnerRow(ownerId, orgId) {
    const [row] = await db.select({ id: users.id, orgId: users.orgId, name: users.name, email: users.email, profile: users.profile, active: users.active })
        .from(users)
        .where(and(eq(users.id, ownerId), eq(users.orgId, orgId)));
    return row || null;
}

// The deal's owner by their name now, for the company's post (state §0.307). After the save has landed: a failed read is logged and
// the post says "—", never the name the deal carries in its place (guide §18b138 rule 3).
async function repLabelOf(deal, orgId) {
    if (!deal?.ownerId) return ownerLabel(deal, null, orgId);
    try { return ownerLabel(deal, await dealOwnerRow(deal.ownerId, orgId), orgId); }
    catch (err) { console.error('slack rep: the deal\'s owner could not be read:', err.message); return '—'; }
}

// Check if a notification should fire instantly for this user
function shouldSendInstant(repUser, alertType) {
    const prefs = repUser?.profile?.notificationPrefs || {};
    const pref  = prefs[alertType] || DEFAULT_PREFS[alertType] || { enabled: true, mode: 'instant' };
    return pref.enabled && pref.mode === 'instant';
}

// An instant email to the deal's owner, if they opted in — never of their own act, never to a member who is not the owner
// (state §0.304). After the save has landed: a failed read or send is logged and sends nothing, never a name in its place
// (guide §18b138 rule 3).
async function maybeEmail(deal, actorId, alertType, templateArgs, orgId) {
    if (!mailsOwner(deal, actorId)) return;
    try {
        const owner = ownerToMail(deal, await dealOwnerRow(deal.ownerId, orgId), orgId);
        if (!owner) {
            console.warn(`${alertType}: the deal's owner ${deal.ownerId} has no address to send to`);
            return;
        }
        if (!shouldSendInstant(owner, alertType)) {
            console.log(`${alertType}: owner ${owner.id} set to digest/disabled — skipping instant`);
            return;
        }
        await sendEmail({
            to: owner.email,
            ...emailTemplates[alertType]({ ...templateArgs, repName: owner.name || 'there', orgId }),   // its links name the deal's org (state §0.237)
            signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),   // sent before the webhooks and the rules: a mail service that never answers stopped them all (state §0.358)
        });
        console.log(`${alertType} email sent to owner`, owner.id);
    } catch (err) {
        console.error(`${alertType} email error:`, err.message);
    }
}

// ── Sanitize ──────────────────────────────────────────────────────────────────

const sanitize = (data) => ({
    id:                 data.id,
    pipelineId:         data.pipelineId         || 'default',
    opportunityName:    data.opportunityName     || null,
    account:            data.account             || null,
    accountId:          data.accountId           || null,
    site:               data.site                || null,
    salesRep:           data.salesRep            || null,
    stage:              data.stage               ?? null,   // one of the org's, checked before this runs (checkStages, state §0.299)
    arr:                data.arr                 ?? null,
    implementationCost: data.implementationCost  ?? null,
    forecastedCloseDate:data.forecastedCloseDate || null,
    closeQuarter:       data.closeQuarter        || null,
    products:           data.products            || null,
    productRevenues:    (() => {
        const r = data.productRevenues;
        if (r && typeof r === 'object' && !Array.isArray(r)) return r;
        if (typeof r === 'string') { try { return JSON.parse(r); } catch { return {}; } }
        return {};
    })(),
    unionized:          data.unionized           || null,
    painPoints:         data.painPoints          || null,
    contacts:           data.contacts            || null,
    contactIds:         data.contactIds          || [],
    notes:              data.notes               || null,
    nextSteps:          data.nextSteps           || null,
    probability:        data.probability         ?? null,
    forecastCategory:   data.forecastCategory    || null,
    vertical:           data.vertical            || null,
    territory:          data.territory           || null,
    team:               data.team                || null,
    lostReason:         data.lostReason          || null,
    lostCategory:       fitColumn(opportunities.lostCategory, data.lostCategory) || null,   // from the org's list: cut to its column (§18b166)
    lostDate:           data.lostDate            || null,
    wonDate:            data.wonDate             || null,
    wonReason:          (data.stage === 'Closed Won' && data.wonReason) || null,   // why it was won goes with the win, whichever save moves it (state §0.372)
    stageChangedDate:   data.stageChangedDate    || null,
    createdDate:        data.createdDate         || null,
    // No createdBy (state §0.250; guide §18b125 rule 2): who made a deal is the server's — the two POSTs stamp the
    // caller's member name after this runs, and no save writes it (the merged PUT and partialRows write only the keys
    // this builds), so the stored one stands.
    stageHistory:       data.stageHistory        || [],
    comments:           data.comments            || [],
    // No aiScore: a deal's AI score is ai-score.mjs's alone (state §0.188). The deal
    // window saves the deal it opened — its score too — so a save after a scoring
    // wrote the old score back over the new one.
});

// ── The deal's account ────────────────────────────────────────────────────────

// A deal keeps the account picked, by id (state §0.198; Jeff, 11 Oct: D2 "Yes, same
// batch", D13 "Check it now"). sanitize had no accountId: a deal saved from the deal
// window was linked to its account by NAME alone — both of UKG's "Shell - Port Allen"
// rows listed it — and a deal moved to another account kept its old id under the new name.
//
// A NEW link is checked here, in this org: an id the deal does not already hold must be
// one of this org's accounts — another org's, or none, is refused (§0.166's rule, 404) —
// and never a site (a deal's account is never a site, D5); the deal takes that account's
// own name, so the name shown and the id kept cannot drift. An id the deal already holds
// is never looked up again, name and all (D13): an untouched save, a site an older Save
// stored, a closed deal whose account was deleted. Read scope is not asked: the window
// offers only the caller's own list, and a rep's untouched save of a link outside it must
// still save. A new id of an account merged into another stands for the account it was
// merged into (D12, D14): a screen loaded before the merge sends the old id — a Kanban
// drag, an untouched deal-window Save — and the deal follows the merge to the survivor, in
// this org, at most MERGE_HOPS merges on; none live is the 404 a missing id gets. A walk that
// reaches the id the deal already holds is an untouched save, never re-checked (D13): the
// survivor a merge left the deal on, even one deleted or a site since — and a site whose
// account the deal holds, where a merge or a move put the deal when its account became that
// site (D22: "Move them up"), or a site whose name the deal's Site Name holds while the account
// it holds is no site — the site a D22 lift named it after, wherever that site stands now (D21
// keeps a site a site when it moves); a same-named site sent directly is kept untouched too
// (accepted, OPEN_ITEMS §4.2), and one renamed since is refused as a site (filed there). The
// deal keeps its link as stored (keep). And a save that sends no id while the deal holds one
// keeps the id and the name: no screen clears a deal's account — the deal window refuses an
// empty Account — so it is a screen loaded before the deal was linked. Its Site Name is kept
// too where the Account text it sends is not the stored one — a screen loaded before a D22 lift
// by name, which renamed the deal — and saved as sent where it is: a deal window opened from a
// list loaded before another session linked the deal under the same name, its Site Name edited
// (state §0.198; the critics, 12 Oct).
const ACCOUNT_NOT_IN_ORG = 'That account is not in your organization — pick one from the list.';
const ACCOUNT_IS_SITE = 'A site can’t be a deal’s account — pick the account it belongs to.';
const MERGE_HOPS = 5;

// A single save's link: { id, name } (the account linked — the one named, or the one it was
// merged into — and its own name), {} (the payload as sent), { keep } (the link as stored:
// the walk reached the id the deal holds; lifted, its Site Name kept too — through a site whose
// account it holds, or one whose name its Site Name holds, or no id sent under an Account text
// that is not the stored one), or { status, error }. storedId: the id the deal holds now (null
// for a new deal); storedSite, storedName: its Site Name and its account's name now.
async function accountLink(data, storedId, orgId, storedSite = null, storedName = null) {
    if (!data || !('accountId' in data)) return {};
    const id = data.accountId || null;
    if (!id && storedId) return { keep: true, lifted: 'account' in data && (data.account || null) !== (storedName || null) };
    if (!id || id === (storedId || null)) return {};
    if (typeof id !== 'string') return { status: 400, error: ACCOUNT_NOT_IN_ORG };
    let acct = null;
    const seen = new Set();
    for (let next = id; next && !seen.has(next) && seen.size <= MERGE_HOPS;) {
        if (storedId && next === storedId) return { keep: true };
        seen.add(next);
        [acct] = await db.select({
            id: accounts.id, name: accounts.name, accountTier: accounts.accountTier, parentAccountId: accounts.parentAccountId,
            mergeArchived: accounts.mergeArchived, mergedIntoId: accounts.mergedIntoId,
        }).from(accounts).where(and(eq(accounts.id, next), eq(accounts.orgId, orgId)));
        next = acct && acct.mergeArchived === true ? acct.mergedIntoId : null;
    }
    if (!acct || acct.mergeArchived === true) return { status: 404, error: ACCOUNT_NOT_IN_ORG };
    if (acct.accountTier === 'site' && storedId && acct.parentAccountId === storedId) return { keep: true, lifted: true };
    if (acct.accountTier === 'site' && storedId && storedSite && storedSite === acct.name && !(await heldSite(storedId, orgId))) return { keep: true, lifted: true };
    if (acct.accountTier === 'site') return { status: 400, error: ACCOUNT_IS_SITE };
    return { id: acct.id, name: acct.name };
}

// Whether the account a deal holds is a site (one an older Save stored — UKG's 6 deals on a
// site), read in this org: such a deal was not lifted through the site its Site Name names.
async function heldSite(storedId, orgId) {
    const [held] = await db.select({ accountTier: accounts.accountTier }).from(accounts).where(and(eq(accounts.id, storedId), eq(accounts.orgId, orgId)));
    return held?.accountTier === 'site';
}

// A batch's account links (state §0.216 — batch 3b; guide §18b106): each row's by the single save's rule —
// dealLinkDecided (src/utils/dealAccount.js) runs accountLink's branches, in its order — over the accounts read for the
// whole batch, in this org: every id a row names anew and every step of its merge walk, a step a read (MERGE_HOPS
// on), and the account each of those deals holds. A row whose id is merged away is stored on the account it was
// merged into, under its own name; a row naming the id its deal holds is not asked again (D13). The bulk paths asked
// only that an id was the org's — an id merged away was stored as sent, a site taken, the name kept as the row sent
// it (OPEN_ITEMS §4.7, I5). A row naming none of this org's accounts, or a site, refuses the request whole, naming
// its rows, before anything is written (the CSV import refused it at Preview). asked: (row) => whether a row is
// asked — a bulk overwrite asks only the deals the caller may save, so a refusal never tells her of an account she
// can't open; priors: the stored rows by id.
async function bulkDealLinks(rows, orgId, priors = null, asked = () => true) {
    const ask = rows.filter((r) => r && asked(r));
    const byId = new Map();
    for (let want = dealLinkAsks(ask, priors), hop = 0; want.length && hop <= MERGE_HOPS; hop++) {
        const found = await db.select({
            id: accounts.id, name: accounts.name, accountTier: accounts.accountTier, parentAccountId: accounts.parentAccountId,
            mergeArchived: accounts.mergeArchived, mergedIntoId: accounts.mergedIntoId,
        }).from(accounts).where(and(eq(accounts.orgId, orgId), inArray(accounts.id, want)));
        for (const a of found) byId.set(a.id, a);
        want = [...new Set(found.filter((a) => a.mergeArchived === true && a.mergedIntoId && !byId.has(a.mergedIntoId)).map((a) => a.mergedIntoId))];
    }
    const notInOrg = [];
    const sites = [];
    const out = rows.map((r) => {
        if (!r || !asked(r)) return r;
        const stored = priors?.get(r.id) || null;
        const link = dealLinkDecided(r, stored, byId);
        if (link.refused === 'notInOrg') { notInOrg.push(r.id); return r; }
        if (link.refused === 'site') { sites.push(r.id); return r; }
        if (link.id) return { ...r, accountId: link.id, account: link.name };
        if (link.keep) return { ...r, accountId: stored.accountId, account: stored.account, ...(link.lifted ? { site: stored.site } : {}) };
        return r;
    });
    if (notInOrg.length) return { status: 400, error: ACCOUNT_NOT_IN_ORG, field: 'accountId', ids: notInOrg };
    if (sites.length) return { status: 400, error: ACCOUNT_IS_SITE, field: 'accountId', ids: sites };
    return { rows: out };
}

// ── Handler ───────────────────────────────────────────────────────────────────

// Whether sales reps see UNASSIGNED deals (§0.151) is read in _dealAccess.mjs now,
// beside the rest of "may this caller see this deal" — the quotes ask it too (§0.155).

// Tried once more on a fresh read where the org's stages were saved between its read of them and its write (stagesStill):
// nothing of it had landed — or, of an overwrite past one chunk, rows a second write leaves as they are. A stage the list no longer has is then refused in words, as any other.
const underStages = async (orgId, asRead, write) => (await db.batch([...stagesStill(orgId, asRead), write])).at(-1);
const STAGES_MOVED = 'Your stages were changed while this was saving. Nothing was saved — try again.';
export const handler = async (event) => {
    const headers = {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    };

    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 204, headers, body: '' };
    }
    // The day a new deal was created: the day it names when that is a real day (state §0.240), else the screen's (§0.425).
    const createdDayOf = (d) => (isDay(d?.createdDate) ? d.createdDate : requestDay(event));

    const auth = await verifyAuth(event);
    if (auth.error) {
        return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error, ...(auth.code ? { code: auth.code } : {}) }) };
    }
    const { userId, orgId, userRole } = auth;
    // What the GET below shows this caller, of one deal: asked of a deal read again once its rules ran (state §0.358).
    const mayReadDeal = async (d) => dealVisibleTo(d, await dealReadContext(auth));

    // Server-side role enforcement: ReadOnly can never mutate, regardless of
    // what the client UI allows. Runs before any handler logic.
    // Shared write gate. Denies ReadOnly AND Technician: a technician's only
    // write capability is the field whitelist in dispatch-jobs.mjs, so they must
    // not be able to mutate CRM records. Previously this checked isReadOnly
    // alone, which would have granted a new role full write access by default.
    const forbidden = requireWrite(auth, event, headers);
    if (forbidden) return forbidden;

    try {
        // ── GET ───────────────────────────────────────────────────────────────
        if (event.httpMethod === 'GET') {
            let results = await db.select().from(opportunities).where(eq(opportunities.orgId, orgId)).orderBy(asc(opportunities.createdAt));
            // What reaches the caller is dealVisibleTo (src/utils/roles.js) — ONE rule
            // for deals and everything that belongs to one: a quote, its email, the job
            // it became (§0.155, guide §18b48). A Technician reads none; a rep (and
            // ReadOnly) her own deals by OWNER ID, the unassigned ones only where the
            // Admin's switch allows (OFF when absent, §0.151); Admin, Manager and a
            // Dispatcher the org, a Manager narrowed to the reps named in their own users
            // row's managedReps (_callerRole.mjs; still by NAME; no row holds one — Q11 A). A READ scope only — canSeeAll stays the WRITE authority (§18b45).
            //
            // What the rule carries (roles.js): visibility once compared DISPLAY NAMES;
            // the identity split broke that lookup and every rep saw only the
            // unassigned deals; then a renamed rep vanished from her own pipeline and
            // two reps sharing a name saw each other's. It keys on ids, and a caller
            // with no roster row owns nothing; a failed read is a 500 (state §0.292).
            const ctx = await dealReadContext(auth);
            results = results.filter(o => dealVisibleTo(o, ctx));
            return { statusCode: 200, headers, body: JSON.stringify({ opportunities: results }) };
        }

        // ── POST (create) ─────────────────────────────────────────────────────
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body);
            // The deals CSV import's whole-file check (state §0.366; OPEN_ITEMS "Left by §0.365" (f); Jeff, 17 Dec, Q2 "Check
            // whole file"): `?check=true` runs the bulk branch's every refusal, in its own place and order, and stops before
            // its first write — one code path, so the check answers what the write would. A single body is never checked.
            const checking = isCheck(event);
            if (checking && !Array.isArray(data)) return { statusCode: 400, headers, body: JSON.stringify({ error: CHECK_LIST_WORDS }) };
            // Bulk insert — body is an array
            if (Array.isArray(data)) {
                if (data.length === 0) return { statusCode: 200, headers, body: JSON.stringify(checking ? { checked: 0 } : { opportunities: [], inserted: 0, failed: [] }) };
                if (data.some(d => !isRecordId(d?.id))) return { statusCode: 400, headers, body: JSON.stringify({ error: 'every row requires an id' }) };
                // One row per deal: a row sent twice could land either copy (state §0.216, as the accounts bulk create).
                if (new Set(data.map(d => d.id)).size !== data.length) return { statusCode: 400, headers, body: JSON.stringify({ error: 'A row id is sent twice in one batch.' }) };
                // A new deal's lists start empty (state §0.252; guide §18b119 rule 2): a row naming an entry in its notes,
                // stage history or close-date history refuses the batch, before any read — the import sends them empty. The
                // answer names the first such list, in its words, and every row naming that one — whatever else it names.
                const listRows = data.filter(d => createListRefused(d));
                const firstList = listRows.length ? createListRefused(listRows[0]) : null;
                if (firstList) return { statusCode: 400, headers, body: JSON.stringify({ ...firstList, ids: listRows.filter(d => createListRefused({ [firstList.field]: d[firstList.field] })).map(d => d.id) }) };
                // Each row's account by the single save's rule (bulkDealLinks, above): its own name with it.
                const linked = await bulkDealLinks(data, orgId);
                if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field, ids: linked.ids }) };
                const people = await checkBulkLinks(DEAL_LINKS, linked.rows, orgId);
                if (people.error) return { statusCode: people.status, headers, body: JSON.stringify({ error: people.error, field: people.field, ids: people.ids }) };
                if (people.rows.some(r => !r.pipelineId)) { const own = await defaultPipelineIn(orgId); people.rows = people.rows.map(r => (r.pipelineId ? r : { ...r, pipelineId: own })); }
                const inStages = await checkStages(people.rows, orgId, { create: true });   // each row's stage, one of the org's (state §0.299)
                if (inStages.error) return { statusCode: inStages.status, headers, body: JSON.stringify({ error: inStages.error, field: inStages.field, ids: inStages.ids }) };
                people.rows = inStages.rows;
                const likely = decideProbabilities(people.rows);   // each row's probability, a whole 0-100 or none (state §0.300)
                if (likely.error) return { statusCode: likely.status, headers, body: JSON.stringify({ error: likely.error, field: likely.field, ids: likely.ids }) };
                people.rows = likely.rows;
                const lanes = decideCategories(people.rows);   // each row's forecast category, one of the four or none (state §0.435)
                if (lanes.error) return { statusCode: lanes.status, headers, body: JSON.stringify({ error: lanes.error, field: lanes.field, ids: lanes.ids }) };
                people.rows = lanes.rows;
                // Every row's owner by the single saves' rule (state §0.369; PLAN step 31; Jeff, 18 Dec: "All four imports",
                // "Refuse whole file"): a Sales Rep named is an active, joined member of this org, by id or by a name one
                // member holds; a Sales Rep's rows name only herself. A blank Sales Rep is the importer's by id — or, where the
                // row sends `ownerId: null` (the screen's "Rows with no Sales Rep go to: Unassigned", "Pick on the import"),
                // none, an Admin's or a Manager's alone. A row naming any other refuses the file whole, each row named.
                const owners = await ownersDecided(data, { entity: 'opportunity', orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), gate: 'deal', create: true, labelOf: (r) => r.opportunityName });
                const ownerRefusal = ownerAnswer(owners, headers);
                if (ownerRefusal) return ownerRefusal;
                if (checking) return checkPassed(data, headers);   // every refusal asked, nothing written (state §0.366)
                // Same unbatched single statement as accounts/contacts — the
                // handoff named two files, this is the third. See bulkInsert in
                // _lib.mjs (18b8).
                // Each row written with the owner decided for it (both columns, from one roster row).
                const owned = { rows: people.rows.map(d => ({ ...sanitize({ ...d, createdDate: createdDayOf(d) }), ...owners.decided.get(d.id).write })) };
                // Who made each deal is the importer (state §0.250; guide §18b125 rule 2): their member name on every row,
                // never the row's own; none when the importer is no member of this org.
                const maker = await getCallerName(userId, orgId, { fresh: true });   // stored: read past the cache (§0.365)
                owned.rows = owned.rows.map(r => ({ ...r, createdBy: maker || null }));
                const result = await bulkInsert({ table: opportunities, rows: owned.rows, orgId, claim: () => stagesStill(orgId, inStages.asRead) });
                // Each deal written scored (AI scoring batch 2A); the screens reload the deals after an import.
                await rescoreDeals(orgId, result.insertedIds);
                await writeAudits(orgId, userId, [bulkAudit('opportunity', { created: result.inserted, asked: data.length, role: userRole, userId })]);   // state §0.416
                return { statusCode: 201, headers, body: JSON.stringify(result) };
            }
            // Single insert
            if (!isRecordId(data?.id)) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };
            }
            // Nor a single create (state §0.252): the deal window and the Closed Lost dialog send the lists empty.
            const listNamed = createListRefused(data);
            if (listNamed) return { statusCode: 400, headers, body: JSON.stringify(listNamed) };
            const link = await accountLink(data, null, orgId);
            if (link.error) return { statusCode: link.status, headers, body: JSON.stringify({ error: link.error }) };
            const people = await checkLinks(DEAL_LINKS, data, null, orgId);
            if (people.error) return { statusCode: people.status, headers, body: JSON.stringify({ error: people.error, field: people.field }) };
            if (!data.pipelineId) data.pipelineId = await defaultPipelineIn(orgId);   // the org's default (state §0.297)
            const inStage = await checkStages([data], orgId, { create: true });   // its stage, one of the org's (state §0.299)
            if (inStage.error) return { statusCode: inStage.status, headers, body: JSON.stringify({ error: inStage.error, field: inStage.field }) };
            data.stage = inStage.rows[0].stage;
            const likely = decideProbabilities([data]);   // its probability, a whole 0-100 or none (state §0.300)
            if (likely.error) return { statusCode: likely.status, headers, body: JSON.stringify({ error: likely.error, field: likely.field }) };
            data.probability = likely.rows[0].probability ?? null;
            const lane = decideCategories([data]);   // its forecast category, one of the four or none (state §0.435)
            if (lane.error) return { statusCode: lane.status, headers, body: JSON.stringify({ error: lane.error, field: lane.field }) };
            data.forecastCategory = lane.rows[0].forecastCategory ?? null;
            const named = { ...data, ...people.set };
            const dated = { ...named, createdDate: createdDayOf(named) };
            // Its owner by the one rule (state §0.365; Q12 A, Q13 A): an id or a name named is an active member of this org,
            // their own name written with the id; a Sales Rep's deal names only themselves, blank theirs; refused in words,
            // nothing inserted.
            const owner = await ownerDecided({ entity: 'opportunity', sent: data, orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), gate: 'deal' });
            const refusal = ownerAnswer(owner, headers);
            if (refusal) return refusal;
            const newRow = { ...sanitize(link.id ? { ...dated, account: link.name, accountId: link.id } : dated), ...owner.write };
            // Who made it is the server's (state §0.250; guide §18b125 rule 2): the caller's member name, read before the
            // insert — never a body's; none when the caller is no member of this org.
            const { id: creatorId, name: creatorName } = await resolveCaller(userId, orgId, { fresh: true });   // decided on below: a failed read throws (state §0.292)
            Object.assign(newRow, { createdBy: creatorName || null });
            const misfit = fitRefusal(opportunities, newRow, headers);
            if (misfit) return misfit;
            // An id another org holds writes nothing — answered, not crashed on the key (state §0.199).
            const [inserted] = await underStages(orgId, inStage.asRead, db.insert(opportunities).values({ ...newRow, orgId }).onConflictDoNothing({ target: opportunities.id }).returning());
            // Held in THIS org: an earlier press of this create landed (state §0.261, the unknown-save rule's Part 6) — said
            // with code 'idInUse', which the screen reads as landed. Another org's id: the words alone, below.
            // With the deal as stored where the caller may read it (state §0.376): the screen says which pipeline it is in.
            if (!inserted && await ownIdTaken(opportunities, newRow.id, orgId)) {
                // Only for the words: a read that fails leaves it out, and the answer is still the earlier press's.
                let seen = null;
                try {
                    const [held] = await db.select().from(opportunities).where(and(eq(opportunities.id, newRow.id), eq(opportunities.orgId, orgId)));
                    if (held && await mayReadDeal(ownerAsWritten(held))) seen = held;
                } catch (e) { console.warn('the deal an earlier press made was not read:', e.message); }
                return { statusCode: 409, headers, body: JSON.stringify({ error: 'That deal id is already in use.', code: 'idInUse', ...(seen ? { opportunity: seen } : {}) }) };
            }
            if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That deal id is already in use.' }) };
            // Its lead, where it was made from one (state §0.373) — beside the deal's own mail and rules, awaited with them: each
            // one's rules may take EVENT_RULES_MS, and the request has 60 s.
            const marking = leadMarkedConverted(event, data.fromLeadId);
            // Its audit row, started beside them and awaited below (state §0.416): a slow audit destination never holds the lead's.
            const logged = writeAudit(orgId, createAudit('opportunity', inserted, { role: userRole, userId }));   // never throws

            // Email: new opportunity created — notify the assigned rep only if
            // SOMEONE ELSE created it.
            //
            // This compared `inserted.salesRep !== userId`: a display name against
            // a Clerk user id. Those can never be equal, so the guard never
            // suppressed anything and a rep creating their own deal always emailed
            // themselves about it. Pre-existing (userId has always been Clerk's),
            // and the same category as the two GET filters -- a name compared to
            // an id -- so it is fixed in the same pass. (creatorName is read before the insert since state §0.250.)
            // By owner id since state §0.292: by name, a name that could not be read was someone else's, and the rep was
            // told of their own deal. To its owner, by app id, since §0.304.
            const texted = textDealAssigned(inserted, { orgId, userId });   // beside the email, awaited after it: it never throws (state §0.423)
            await maybeEmail(inserted, creatorId, 'opportunityCreated', {
                    dealName:      inserted.opportunityName || 'New Deal',
                    account:       inserted.account,
                    arr:           inserted.arr,
                    stage:         inserted.stage,
                    createdBy:     creatorName || 'Someone',   // a member's name, never the Clerk id (state §0.240, finding 3)
                    opportunityId: inserted.id,
                }, orgId);
            await texted;

            // Webhook: opportunity.created
            await dispatchWebhook(orgId, 'opportunity.created', {
                id:               inserted.id,
                opportunity_name: inserted.opportunityName,
                account:          inserted.account,
                sales_rep:        inserted.salesRep,
                stage:            inserted.stage,
                arr:              inserted.arr ? Number(inserted.arr) : null,
                pipeline_id:      inserted.pipelineId,
                created_date:     inserted.createdDate,
            });
            // Waited for (state §0.358; guide §18b182): a run left behind is frozen with the function. Never throws; bounded.
            await dispatchAutomations(orgId, 'opportunity.created', dealEventData(inserted));
            const lead = await marking;
            await logged;

            // The new deal scored, and handed back with its score (AI scoring batch 2A).
            const scores = await rescoreDeals(orgId, [inserted.id]);
            return { statusCode: 201, headers, body: JSON.stringify({ opportunity: withDealScore(await asItStands(opportunities, inserted, orgId, mayReadDeal), scores), ...(lead ? { lead } : {}) }) };
        }

        // ── PUT (update) ──────────────────────────────────────────────────────
        if (event.httpMethod === 'PUT') {
            const data = JSON.parse(event.body);
            // The whole-file check (state §0.366; Q2 "Check whole file"), as the POST's: the bulk branch's refusals alone.
            const checking = isCheck(event);
            if (checking && !Array.isArray(data)) return { statusCode: 400, headers, body: JSON.stringify({ error: CHECK_LIST_WORDS }) };

            // Bulk update — body is an array. accounts.mjs and contacts.mjs both
            // grew this branch last session; opportunities did not, so the CSV
            // importer's overwrite path (ModalLayer sends an array here) hit
            // `!data.id` on an Array and 400'd every single time. Overwriting
            // opportunities by import has never once worked.
            if (Array.isArray(data)) {
                if (data.length === 0) return { statusCode: 200, headers, body: JSON.stringify(checking ? { checked: 0 } : { updated: 0, notFound: [], forbidden: [] }) };
                if (data.some(d => !isRecordId(d?.id))) return { statusCode: 400, headers, body: JSON.stringify({ error: 'every row requires an id' }) };
                // No row writes a deal's notes or its stage history (state §0.236): the notes go one at a time
                // (below), the history is the server's (applyStageChanges). An import's overwrite sends neither.
                if (data.some(d => d && ('comments' in d || 'stageHistory' in d))) return { statusCode: 400, headers, body: JSON.stringify({ error: NOTE_WORDS.wholeList }) };
                // Nor its close-date history (state §0.239): the write appends each move.
                if (data.some(d => d && 'closeDateHistory' in d)) return { statusCode: 400, headers, body: JSON.stringify({ error: HISTORY_WORDS.wholeList }) };
                // Nor its created date (state §0.240): a row's is left out, so each keeps its stored one (partialRows).
                for (const d of data) if (d && typeof d === 'object') delete d.createdDate;
                // Reps may only overwrite their own or unassigned deals — the same
                // check the single-record path applies below, resolved once for
                // the batch.
                //
                // Resolved UNCONDITIONALLY. The retired ternary
                // (`canSeeAll(userRole) ? null : ...`) made a null callerName mean
                // "trusted Admin" as well as "unidentifiable", which is the
                // conflation 18b20 exists to end. canSeeAll is explicit below.
                const callerId = await getCallerId(userId, orgId);

                // Stage clock and history. Only the server can resolve these: the
                // client does not know a deal's prior stage. One SELECT for the
                // batch, not one per row.
                //
                // An import that moved a deal used to leave stageChangedDate alone
                // and add no history entry, so the move was invisible in History
                // and "0 days in Proposal" was measured from the deal's creation.
                // Stamping the date unconditionally would be worse -- see _stage.mjs
                // for why a same-file re-import must not reset every clock.
                const importDate = requestDay(event);
                // The stored rows WHOLE (state §0.216): stageChangedDate, stage and stageHistory —
                // applyStageChanges backfills the derived columns of untouched rows
                // from the STORED values when any row in the batch moves; drop one
                // and the backfill writes null (see _stage.mjs) — the account link's
                // accountId, account and site, the owner the link check asks about,
                // and every column partialRows fills a row's left-out key from.
                const priorRows = await db
                    .select()
                    .from(opportunities)
                    .where(and(eq(opportunities.orgId, orgId), inArray(opportunities.id, data.map(d => d.id))));
                const priors = new Map(priorRows.map(r => [r.id, r]));
                data.splice(0, data.length, ...data.map(blankPipelineOff));   // a blank pipeline is not named (state §0.297): the stored one
                // Each stage a row names anew is one of the org's, a blank one not named (state §0.299) — a row the caller may
                // not save, or that this org does not hold, refuses nothing: bulkUpsert answers it.
                const mayName = (r) => priors.has(r.id) && mayMutate({ ownerId: priors.get(r.id).ownerId, callerId, canSeeAll: canSeeAll(userRole) });
                // A deal the caller cannot read is not found (state §0.365; CRITIQUE F3): an unassigned deal the org hides from
                // its reps is neither asked nor written — the single save's read rule (mayReadDeal), one read for the batch.
                // Asked after the write rule, as the single save asks it (D12): another rep's deal is still answered forbidden.
                const readCtx = canSeeAll(userRole) ? null : await dealReadContext(auth);
                const hidden = new Set(readCtx ? priorRows.filter((p) => mayName(p) && !dealVisibleTo(ownerAsWritten(p), readCtx)).map((p) => p.id) : []);
                // Each row's owner by the single save's rule (state §0.365; Q12 A, Q13 A, D8): any refusal refuses the request
                // whole, nothing written, its rows named by their deals — asked only of rows the caller may save and read.
                const owners = await ownersDecided(data, { entity: 'opportunity', orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), gate: 'deal', priors, mayAsk: (r) => mayName(r) && !hidden.has(r.id), labelOf: (r) => priors.get(r.id)?.opportunityName });
                const refusal = ownerAnswer(owners, headers);
                if (refusal) return refusal;
                // A hidden deal is asked of nothing, as an id of no deal (the review of §0.365): a refusal naming it told her it exists.
                const mayNameSeen = (r) => mayName(r) && !hidden.has(r.id);
                const inStages = await checkStages(data, orgId, { priors, mayAsk: mayNameSeen });
                if (inStages.error) return { statusCode: inStages.status, headers, body: JSON.stringify({ error: inStages.error, field: inStages.field, ids: inStages.ids }) };
                data.splice(0, data.length, ...inStages.rows);
                // Each probability a row names anew, a whole 0-100 or none (state §0.300); refused as the stages are.
                const likely = decideProbabilities(data, { priors, mayAsk: mayNameSeen });
                if (likely.error) return { statusCode: likely.status, headers, body: JSON.stringify({ error: likely.error, field: likely.field, ids: likely.ids }) };
                data.splice(0, data.length, ...likely.rows);
                const lanes = decideCategories(data, { priors, mayAsk: mayNameSeen });   // each forecast category named anew (state §0.435)
                if (lanes.error) return { statusCode: lanes.status, headers, body: JSON.stringify({ error: lanes.error, field: lanes.field, ids: lanes.ids }) };
                data.splice(0, data.length, ...lanes.rows);
                // Each row's account by the single save's rule (bulkDealLinks, above); one a deal already holds is not
                // asked again. Only a deal the caller may save is asked: one she may not is answered forbidden by
                // bulkUpsert whatever it names, so a refusal never tells her of an account she can't open.
                // A row no deal of this org stores yet is asked too: nothing of another rep's to tell, and its link is still
                // checked should the deal be written before bulkUpsert reads it (the review of 3b).
                // A hidden deal is asked here as an id of no deal is — its stored link not read (the review of §0.365).
                const seen = new Map([...priors].filter(([id]) => !hidden.has(id)));
                const mayAsk = (r) => !seen.has(r.id) || mayMutate({ ownerId: seen.get(r.id).ownerId, callerId, canSeeAll: canSeeAll(userRole) });
                const linked = await bulkDealLinks(data, orgId, seen, mayAsk);
                if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field, ids: linked.ids }) };
                data.splice(0, data.length, ...linked.rows);   // the rows as linked: an id merged away, its survivor, by name
                // Each contact a row names anew is one of this org's; one the deal already holds is not
                // asked again (state §0.199).
                const people = await checkBulkLinks(DEAL_LINKS, data, orgId, { held: seen });
                if (people.error) return { statusCode: people.status, headers, body: JSON.stringify({ error: people.error, field: people.field, ids: people.ids }) };
                data.splice(0, data.length, ...people.rows);   // the rows as checked: a merged-away contact, its survivor
                // A move of a pipeline's open deals (state §0.375) names the pipeline each was counted in: one moved or closed
                // since that screen read it is left as it is, answered as not found. The word is no column.
                const leaving = data.filter(r => r.fromPipeline && mayNameSeen(r));
                const list = leaving.length ? await pipelinesInOrg(orgId) : [];
                for (const r of leaving) if (!openDealsIn([priors.get(r.id)], list, r.fromPipeline, isOpenDeal).length) hidden.add(r.id);
                for (const r of data) delete r.fromPipeline;
                // A row that sends an Account name and no id unlinks its deal when the name is not
                // the one stored, as a single save does (below) — and the batch's other rows keep
                // the ids their deals hold (bulkAccountLinks, src/utils/dealAccount.js).
                const staged = applyStageChanges(bulkAccountLinks(data, priors), priors, importDate, inStages.funnelStages);
                    // partialRows, not sanitize() alone. sanitize() is a FULL-ROW
                    // builder -- it expands a payload rather than filtering one --
                    // and bulkUpsert derives its SET clause from the keys supplied,
                    // so feeding it a sanitized row wrote every column. A CSV
                    // overwrite carrying fourteen columns wrote all forty, blanking
                    // stage history, Team Notes and linked contacts with the empty
                    // arrays sanitize had just invented. 18b13: the fix belongs
                    // here, in the endpoint. The previous one was in the caller and
                    // sanitize put the columns straight back.
                // The owner id moves with the owner name (state §0.193): each pair as decided above (§0.365), else as stored.
                // A key one row leaves out (a blank cell, Q14) is filled from its stored row, never written empty.
                const keyed = rowsWithOwners(partialRows(staged.rows, sanitize, priors), owners.decided, priors, 'opportunity');
                // The batch's stage and close-date moves, each appended in the write to the history as stored (state
                // §0.239): only where the batch writes the stage or the close date — a row the file leaves alone carries
                // its stored value, and makes no entry.
                const sentKeys = new Set(keyed.rows.flatMap(r => Object.keys(r)));
                // The stored value of a cell its row does not name stands, whatever was read (state §0.376); the owner's two stand
                // together, on every row whose owner was not decided anew above (a held name, a blank cell beside another's).
                const stands = staged.standing([...sentKeys].filter(k => !['id', 'ownerId', 'salesRep'].includes(k)));
                // A decision that writes no owner id (a Sales Rep's blank, which keeps the stored name) decides no owner either.
                const undecided = keyed.rows.filter(r => !Object.hasOwn(owners.decided.get(r.id)?.write || {}, 'ownerId')).map(r => r.id);
                for (const k of ['ownerId', 'salesRep']) if (sentKeys.has(k)) stands[k] = undecided;
                // A value as this request read it, for the write to compare with the row as stored.
                const readAs = (key, ids) => sql`(${JSON.stringify(Object.fromEntries(ids.map((id) => [id, priors.get(id)?.[key] == null ? null : String(priors.get(id)[key])])))}::jsonb ->> excluded.id)`;
                const importer = await resolveCaller(userId, orgId, { fresh: true });   // the author stored: read past the cache (§0.365)
                const movedAt = { day: importDate, author: importer.name || '', authorId: importer.id ?? null, now: new Date().toISOString() };
                // Asked of the rows it may write alone (state §0.419): one deleted since, or another rep's, is bulkUpsert's to answer.
                const misfit = batchRefusal(opportunities, keyed.rows.filter(mayNameSeen), headers);
                if (misfit) return misfit;
                if (checking) return checkPassed(data, headers);   // every refusal asked, nothing written (state §0.366)
                const result = await bulkUpsert({
                    table: opportunities,
                    rows: keyed.rows.filter(r => !hidden.has(r.id)),
                    orgId,
                    // Through the registry, never named at the call site (18b19).
                    ownerColumn: ownerColumnOf(opportunities, 'opportunity'),
                    stands,
                    claim: sentKeys.has('stage') ? () => stagesStill(orgId, inStages.asRead) : null,
                    callerId,
                    canSeeAll: canSeeAll(userRole),
                    extraSet: {
                        ...(sentKeys.has('stage') ? { stageHistory: importStagesWith({ ...movedAt, stands: stands.stage }) } : {}),
                        // Why a deal was won goes with the win here too (state §0.372): kept only where the deal ends Closed Won — its
                        // stage as stored where that stands (§0.376) — the reason a row names, else the stored one.
                        ...(sentKeys.has('stage') ? { wonReason: sql`(case when (case when ${amongRows(stands.stage)} then ${opportunities.stage} else excluded.stage end) = 'Closed Won' then ${sentKeys.has('wonReason') ? sql`(case when ${amongRows(stands.wonReason)} then ${opportunities.wonReason} else excluded.won_reason end)` : opportunities.wonReason} end)` } : {}),
                        // The stage clock goes with the stage (state §0.376): where the stored stage stands and is not the one the row
                        // was judged by, its clock stands too.
                        ...(sentKeys.has('stageChangedDate') ? { stageChangedDate: sql`(case when ${amongRows(stands.stageChangedDate)} or (${amongRows(stands.stage || [])} and ${opportunities.stage} is distinct from excluded.stage) then ${opportunities.stageChangedDate} else excluded.stage_changed_date end)` } : {}),
                        // A probability a move worked out: a rep's own typed since stands — the stage as read, the probability not.
                        ...(sentKeys.has('probability') ? { probability: sql`(case when ${amongRows(stands.probability)} or (${amongRows(staged.derived)} and ${opportunities.stage} is not distinct from ${readAs('stage', staged.derived)} and ${opportunities.probability}::text is distinct from ${readAs('probability', staged.derived)}) then ${opportunities.probability} else excluded.probability end)` } : {}),
                        ...(sentKeys.has('forecastedCloseDate') ? { closeDateHistory: closeDatesWith({ ...movedAt, source: 'import', stands: stands.forecastedCloseDate }) } : {}),
                    },
                });
                result.notFound = [...(result.notFound || []), ...keyed.rows.filter(r => hidden.has(r.id)).map(r => r.id)];   // F3: as a deal of no org's
                // One audit record for the batch's close-date moves (Jeff's Q4): the rows written whose date is not the
                // one read — a row refused or not found is not counted.
                const unwritten = new Set([...(result.notFound || []), ...(result.forbidden || [])].map(x => (x && typeof x === 'object' ? x.id : x)));
                const movedIn = (key) => keyed.rows.filter(r => key in r && priors.has(r.id) && !unwritten.has(r.id) && (priors.get(r.id)[key] ?? null) !== (r[key] ?? null)).length;
                const said = [];   // the batch's audit rows, written together below (state §0.416)
                const closeMoved = movedIn('forecastedCloseDate');
                if (closeMoved > 0) {
                    said.push({
                        action: 'opportunity.close_dates_moved_bulk', entityType: 'opportunity', entityId: 'BATCH',
                        entityName: `${closeMoved} deals`,
                        detail: `CSV import moved the close date of ${closeMoved} of ${data.length} deals`,
                    });
                }
                // One for the batch's moves to another pipeline too (Settings → Pipelines' "Move its open deals", state §0.375).
                const pipeMoved = movedIn('pipelineId');
                if (pipeMoved > 0) {
                    said.push({
                        action: 'opportunity.pipeline_moved_bulk', entityType: 'opportunity', entityId: 'BATCH',
                        entityName: `${pipeMoved} deal${pipeMoved === 1 ? '' : 's'}`,
                        detail: `Moved ${pipeMoved} of ${data.length} deal${data.length === 1 ? '' : 's'} to another pipeline`,
                    });
                }
                // The other columns the file filled: the two above and the stage, below, have rows of their own. Only a key its rows
                // name and the write wrote — never a body's own words.
                said.push(bulkAudit('opportunity', { updated: result.updated, asked: data.length, keys: data.flatMap((d) => Object.keys(d)).filter((k) => sentKeys.has(k)),
                    skip: ['stage', 'pipelineId', 'forecastedCloseDate', 'closeQuarter'], role: userRole, userId }));
                // One audit record for the batch, not one per deal. A 500-row
                // import moving 200 deals is one action by one person. Its moves are the rows written (state §0.275, the
                // review): a row refused or not found — one reassigned since its read among them — moved nothing, and
                // is neither counted nor posted, by the import's own rule (resolveStageChange).
                const movedRows = staged.rows.filter(r => !unwritten.has(r.id) && resolveStageChange(r, priors.get(r.id), importDate).changed);
                if (movedRows.length > 0) {
                    said.push({
                        action: 'opportunity.stage_changed_bulk', entityType: 'opportunity', entityId: 'BATCH',
                        entityName: `${movedRows.length} deals`,
                        detail: `CSV import moved ${movedRows.length} of ${data.length} deals to a new stage`,
                    });
                }
                await writeAudits(orgId, userId, said);
                if (movedRows.length > 0) {
                    // One Slack post for the batch too (state §0.106) — under the org's
                    // 'stageChanged' switch, never one post per deal. Never throws.
                    await postBulkStageMove(orgId, { summary: bulkStageSummary(movedRows, priors), total: data.length, mover: await getCallerName(userId, orgId) });
                }
                // Each deal written scored again (AI scoring batch 2A); a row refused or not found is not.
                await rescoreDeals(orgId, keyed.rows.map(r => r.id).filter(id => !unwritten.has(id)));
                return { statusCode: 200, headers, body: JSON.stringify({ ...result, stageChanged: movedRows.length, ambiguousOwners: keyed.ambiguousOwners, unmatchedOwners: keyed.unmatchedOwners }) };
            }

            if (!isRecordId(data?.id)) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };
            }

            // Fetch existing record before update so we can detect changes
            const [existing] = await db.select().from(opportunities).where(and(eq(opportunities.id, data.id), eq(opportunities.orgId, orgId)));
            // PUT is strictly an update: unknown ids 404 instead of silently
            // creating (upsert-as-create allowed bypassing POST semantics).
            if (!existing) {
                return { statusCode: 404, headers, body: JSON.stringify({ error: 'Opportunity not found' }) };
            }
            // Object-level authorization: reps may only edit their own or
            // unassigned deals. `existing` is the full row, already loaded, so no
            // second query is issued.
            const forbiddenPut = await assertOwnership({
                table: opportunities, entity: 'opportunity', id: data.id, orgId, userId, userRole, headers, row: existing,
            });
            if (forbiddenPut) return forbiddenPut;
            // The read rule too (state §0.365; OPEN_ITEMS "Left by §0.298" (e)): a deal the caller cannot read is not found —
            // a rep's unassigned deal where the org hides them (dealVisibleTo), its save, its note and its people alike.
            if (!(await mayReadDeal(ownerAsWritten(existing)))) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Opportunity not found' }) };

            // ── A team note: one operation on the notes as stored (state §0.236; Jeff's Q1, Q2) ──
            // { id, note: { op: 'add', text } | { op: 'edit', id, text } | { op: 'delete', id } }, alone. The server
            // stamps the author (the caller's member name and id), the time and the note's id; only its author edits
            // or deletes it. Applied by compare-and-set against the list as read — a write that meets a list moved
            // since reads it again and applies the operation to that — so two posts at once both land, and nothing
            // is ever written back whole. A refusal answers the notes as stored, for the screen to show.
            if ('note' in data) {
                if (Object.keys(data).some(k => k !== 'id' && k !== 'note')) return { statusCode: 400, headers, body: JSON.stringify({ error: NOTE_WORDS.alone }) };
                const op = noteOpOf(data.note);
                if (op.error) return { statusCode: 400, headers, body: JSON.stringify({ error: op.error }) };
                const me = await resolveCaller(userId, orgId, { fresh: true });   // the author stored (§0.365)
                const names = (await memberNamesOf(orgId)).map(u => u.name).filter(Boolean);
                const mine = await readHeldWrite(auth, await ownerWriteFilter({ table: opportunities, entity: 'opportunity', orgId, userId, userRole }));   // only while still the caller's or nobody's (state §0.275), and one she may read (§0.365)
                let stored = existing;
                for (let attempt = 0; attempt < 3; attempt++) {
                    const applied = applyNoteOp(stored.comments, op, { me, now: new Date().toISOString(), newId: 'note_' + crypto.randomUUID(), names });
                    if (applied.error) return { statusCode: applied.status, headers, body: JSON.stringify({ error: applied.error, ...(applied.code ? { code: applied.code } : {}), comments: notesOf(stored.comments) }) };
                    const [written] = await db.update(opportunities)
                        .set({ comments: applied.list, updatedAt: new Date() })
                        .where(and(eq(opportunities.id, data.id), eq(opportunities.orgId, orgId), notesStill(stored.comments), mine))
                        .returning();
                    if (written) {
                        // A note taken off is the one change of the notes that leaves no trace (state §0.416): said, never its words.
                        if (op.op === 'delete') await writeAudit(orgId, updateAudit('opportunity', stored, written, { more: ['team note deleted'], role: userRole, userId }));
                        // The deal's rep hears of a note by someone else (the "new note" email, as before §0.236).
                        // By its author's app id (state §0.304): a name was compared with the name the deal carries.
                        if (op.op === 'add') {
                            await maybeEmail(written, applied.note.authorId, 'commentAdded', {
                                dealName:      written.opportunityName || 'Deal',
                                account:       written.account,
                                comment:       applied.note.text || '',
                                commentBy:     applied.note.author || 'Someone',
                                opportunityId: written.id,
                            }, orgId);
                        }
                        return { statusCode: 200, headers, body: JSON.stringify({ opportunity: written, note: applied.note }) };
                    }
                    [stored] = await db.select().from(opportunities).where(and(eq(opportunities.id, data.id), eq(opportunities.orgId, orgId)));
                    if (!stored) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Opportunity not found' }) };
                    // A deal reassigned since the check (state §0.275): the write above touched nothing — refused as
                    // assertOwnership refuses, never tried again; one she may no longer read, not found (§0.365).
                    const refusedNow = await assertOwnership({ table: opportunities, entity: 'opportunity', id: data.id, orgId, userId, userRole, headers, row: stored });
                    if (refusedNow) return refusedNow;
                    if (!(await mayReadDeal(ownerAsWritten(stored)))) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Opportunity not found' }) };
                }
                return { statusCode: 409, headers, body: JSON.stringify({ error: NOTE_WORDS.busy, comments: notesOf(stored.comments) }) };
            }
            // ── The deal's people: one operation on them as stored (state §0.364; guide §18b119) ──
            // { id, people: { op: 'add', contactIds } | { op: 'remove', contactId } | { op: 'remove', name } }, alone. An id
            // added is a live contact of this org — one merged away, the contact it was merged into; a name is taken off only
            // where no id accounts for it; the text moves with the ids. Compare-and-set against both as read; a change already
            // made answers the deal as it stands. A contact the caller's own list withholds (a rep's: a colleague's) is refused as
            // one not in the org is, and never named to them by what their change writes.
            if ('people' in data) {
                if (Object.keys(data).some(k => k !== 'id' && k !== 'people')) return { statusCode: 400, headers, body: JSON.stringify({ error: PEOPLE_WORDS.alone }) };
                const op = peopleOpOf(data.people);
                if (op.error) return { statusCode: 400, headers, body: JSON.stringify({ error: op.error }) };
                const me = await resolveCaller(userId, orgId);
                const mine = await readHeldWrite(auth, await ownerWriteFilter({ table: opportunities, entity: 'opportunity', orgId, userId, userRole }));   // only while still the caller's or nobody's (state §0.275), and one she may read (§0.365)
                let stored = existing;
                for (let attempt = 0; attempt < 3; attempt++) {
                    const links = op.op === 'add' ? await checkLinks(DEAL_LINKS, { contactIds: op.contactIds }, stored, orgId) : { set: {} };
                    if (links.error) return { statusCode: links.status, headers, body: JSON.stringify({ error: links.error, field: links.field }) };
                    // The org's contacts, the merged-away ones too: they name who is on the deal, and follow a merge to whom it kept.
                    const directory = await db.select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, title: contacts.title, mergedIntoId: contacts.mergedIntoId, ownerId: contacts.ownerId })
                        .from(contacts).where(eq(contacts.orgId, orgId));
                    const readable = new Set(contactsReadable(directory, crmReadScope(userRole), me.id));
                    const now = applyPeopleOp(stored, { ...op, ...links.set }, directory.map(c => ({ ...c, unread: !readable.has(c) })));
                    if (now?.unread) return { statusCode: 404, headers, body: JSON.stringify({ error: notInOrg('contact'), field: 'contactIds' }) };
                    if (!now && stillNames(stored, op)) return { statusCode: 409, headers, body: JSON.stringify({ error: PEOPLE_WORDS.linked }) };
                    if (!now) return { statusCode: 200, headers, body: JSON.stringify({ opportunity: stored }) };
                    const [written] = await db.update(opportunities)
                        .set({ contactIds: now.contactIds, contacts: now.contacts, updatedAt: new Date() })
                        .where(and(eq(opportunities.id, data.id), eq(opportunities.orgId, orgId), peopleStill(stored), mine))
                        .returning();
                    if (written) {
                        await writeAudits(orgId, userId, [updateAudit('opportunity', stored, written, { keys: ['contactIds', 'contacts'], role: userRole, userId })]);
                        // The "updated" email, as this change sent it before §0.364 (to the deal's owner, never of their own act).
                        await maybeEmail(written, me.id, 'opportunityUpdated', {
                            dealName:      written.opportunityName || 'Deal',
                            account:       written.account,
                            arr:           written.arr,
                            stage:         written.stage,
                            updatedBy:     me.name || 'Someone',
                            opportunityId: written.id,
                        }, orgId);
                        return { statusCode: 200, headers, body: JSON.stringify({ opportunity: written }) };
                    }
                    [stored] = await db.select().from(opportunities).where(and(eq(opportunities.id, data.id), eq(opportunities.orgId, orgId)));
                    if (!stored) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Opportunity not found' }) };
                    // Reassigned since the check (state §0.275): refused as assertOwnership refuses, never tried again; one she
                    // may no longer read, not found (§0.365).
                    const refusedNow = await assertOwnership({ table: opportunities, entity: 'opportunity', id: data.id, orgId, userId, userRole, headers, row: stored });
                    if (refusedNow) return refusedNow;
                    if (!(await mayReadDeal(ownerAsWritten(stored)))) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Opportunity not found' }) };
                }
                return { statusCode: 409, headers, body: JSON.stringify({ error: PEOPLE_WORDS.busy }) };
            }
            // A whole notes list is never written (state §0.236): a screen's list is its copy, and a copy older than
            // the stored list erased the notes posted since.
            if ('comments' in data) return { statusCode: 400, headers, body: JSON.stringify({ error: NOTE_WORDS.wholeList }) };
            // Nor its close-date history (state §0.239): the write appends each move, below.
            if ('closeDateHistory' in data) return { statusCode: 400, headers, body: JSON.stringify({ error: HISTORY_WORDS.wholeList }) };
            // The stage history and its date are the server's (state §0.236; Jeff's Q3): a body's are never written.
            // A move — a stage sent that is not the stored one — appends its entry to the history as stored, in the
            // write below, dated the member's day where it is within a day of the server's.
            const sentDay = data.stageChangedDate;
            // The day the member moved the close date (state §0.239), as the stage's: theirs within a day of the server's.
            const sentCloseDay = data.closeDateMovedOn;
            delete data.stageHistory;
            delete data.stageChangedDate;
            delete data.closeDateMovedOn;
            delete data.createdDate;   // the server's once the deal exists (state §0.240): the stored one kept
            // Its stage (state §0.299): one named anew is the org's, in its spelling — before the move is read from it; the
            // one the deal has is never asked, a blank one not named.
            const inStage = await checkStages([data], orgId, { priors: new Map([[data.id, existing]]) });
            if (inStage.error) return { statusCode: inStage.status, headers, body: JSON.stringify({ error: inStage.error, field: inStage.field }) };
            if ('stage' in inStage.rows[0]) data.stage = inStage.rows[0].stage; else delete data.stage;
            // Its probability (state §0.300): a whole 0-100 or none; what the deal holds is never asked again.
            const likely = decideProbabilities([data], { priors: new Map([[data.id, existing]]) });
            if (likely.error) return { statusCode: likely.status, headers, body: JSON.stringify({ error: likely.error, field: likely.field }) };
            if (likely.rows[0].probability !== undefined) data.probability = likely.rows[0].probability; else delete data.probability;
            const lane = decideCategories([data], { priors: new Map([[data.id, existing]]) });   // its forecast category, named anew (state §0.435)
            if (lane.error) return { statusCode: lane.status, headers, body: JSON.stringify({ error: lane.error, field: lane.field }) };
            if (lane.rows[0].forecastCategory !== undefined) data.forecastCategory = lane.rows[0].forecastCategory; else delete data.forecastCategory;
            const me = await resolveCaller(userId, orgId, { fresh: true });   // the mover stored in the histories (§0.365)
            const now = new Date().toISOString();
            const serverDay = requestDay(event);
            const move = stageMoveOf(existing, data, {
                day: moveDayOf(sentDay, serverDay),
                author: me.name || '', authorId: me.id ?? null,
                now,
            });
            // A save that names the close date may move it; one that does not keeps it as stored — never the copy read
            // above (state §0.239, Jeff's Q2: the deal window leaves an untouched date out).
            const closeNamed = 'forecastedCloseDate' in data;
            const link = await accountLink(data, existing.accountId, orgId, existing.site, existing.account);
            if (link.error) return { statusCode: link.status, headers, body: JSON.stringify({ error: link.error }) };
            // Each contact it names anew is one of this org's; one the deal already holds is not asked
            // again (state §0.199).
            if ('pipelineId' in data && !data.pipelineId) delete data.pipelineId;   // a blank pipeline is not named (state §0.297): the stored one
            const people = await checkLinks(DEAL_LINKS, data, existing, orgId);
            if (people.error) return { statusCode: people.status, headers, body: JSON.stringify({ error: people.error, field: people.field }) };
            Object.assign(data, people.set);
            const previousStage    = existing?.stage    || null;

            // The payload is sanitized OVERLAID ON THE STORED ROW (the
            // leads/users merge pattern): a key sent is applied — including an
            // explicit null — a key omitted keeps its stored value. The raw
            // sanitize(data) that stood here was the fourth face of the same
            // wipe: a partial PUT nulled every absent column, emptied
            // stageHistory and comments, and reset pipelineId to 'default'.
            // The bulk branch above already merges via partialRows; this is the
            // single-record equivalent.
            //
            // ownerDecided below still receives the RAW body on purpose:
            // its 18b13 change-detection keys on whether the REQUEST mentioned
            // salesRep, and merging first would make every PUT look like a
            // reassignment.
            const clean = sanitize({ ...existing, ...data });
            // The deal's account (accountLink): a new id brings its account's own name — one
            // merged away, the account it was merged into; an id that leads back to the one the
            // deal holds (a screen loaded before a merge or a move), and a save sending no id while
            // the deal holds one, keep the link as stored (its Site Name with it where accountLink
            // says lifted); a name sent without an id key that reads as another name (searchKey —
            // not another case or spacing, which the pickers and a CSV's duplicate rule read as the
            // same) is no longer the linked account's, and the id goes with it.
            if (link.id) { clean.accountId = link.id; clean.account = link.name; }
            else if (link.keep) { clean.accountId = existing.accountId; clean.account = existing.account; if (link.lifted) clean.site = existing.site; }
            else if ('account' in data && !('accountId' in data) && searchKey(clean.account || '') !== searchKey(existing.account || '')) clean.accountId = null;
            else if ('account' in data && !('accountId' in data) && existing.accountId) clean.account = existing.account;   // the same name in another case or spacing, on a linked deal: the account's own spelling, as stored
            // Reassigning a deal re-keys its ownership by the one rule (state §0.365): an id or a name new on the deal is an
            // active member of this org, their name written with the id; a name the deal holds is never asked; a Sales Rep
            // names only themselves (blank keeps it). A PUT that never mentioned the owner leaves it alone (18b13).
            const owner = await ownerDecided({ entity: 'opportunity', sent: data, stored: existing, orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), gate: 'deal' });
            const refusal = ownerAnswer(owner, headers);
            if (refusal) return refusal;
            if (owner.write) Object.assign(clean, owner.write);
            if (move) { clean.stageChangedDate = move.date; clean.stageHistory = [...notesOf(existing.stageHistory), move]; }
            // A move that names no probability takes the new stage's default where the deal stood on the old one's, or on none
            // (state §0.300) — the board's, as the deal window's: a won deal dragged there read the old stage's.
            if (move && !('probability' in data)) clean.probability = probabilityAfterMove(existing, move.stage, inStage.funnelStages);
            // The won date follows the stage (state §0.240; the review): a move into Closed Won is dated by the move unless
            // the save names a real day of its own (not the one stored — a window's copy of an earlier win); a move out of
            // Closed Won clears it, so a deal reopened on the board and won again is never dated by its first win.
            if (move && move.stage === 'Closed Won') clean.wonDate = (isDay(data.wonDate) && data.wonDate !== existing.wonDate) ? data.wonDate : move.date;
            else if (move && existing.stage === 'Closed Won') clean.wonDate = null;
            // The notes and the history are never in the update (state §0.236): a note posted, or a move appended,
            // between this request's read and its write would be written over. A move appends in SQL, to what is stored.
            const { id, comments: _notes, stageHistory: _history, ...updateData } = clean;
            // A save that moves no stage writes none, nor what follows one (state §0.302): a stage renamed, or a move landed, since the
            // read stands whole — never the new stage beside the old one's dates.
            if (!move) for (const k of ['stage', 'stageChangedDate', 'wonDate', 'wonReason', 'lostReason', 'lostCategory', 'lostDate', 'probability']) if (k === 'stage' || k === 'stageChangedDate' || !(k in data)) delete updateData[k];
            // Nor its contacts, where the body names none (state §0.364): one added or taken off since the read stands.
            for (const k of ['contactIds', 'contacts']) if (!(k in data)) delete updateData[k];
            if (!closeNamed) { delete updateData.forecastedCloseDate; if (!('closeQuarter' in data)) delete updateData.closeQuarter; }
            const misfit = fitRefusal(opportunities, updateData, headers);
            if (misfit) return misfit;
            // An update alone (state §0.419): a deal deleted between its read and its write was written again, with no owner, by the insert that stood here.
            const mine = await readHeldWrite(auth, await ownerWriteFilter({ table: opportunities, entity: 'opportunity', orgId, userId, userRole }));   // only while still the caller's or nobody's (state §0.275), and one she may read (§0.365)
            const [upserted] = await underStages(orgId, move ? inStage.asRead : undefined, db.update(opportunities)
                .set({
                    ...updateData,
                    ...(move ? { stageHistory: historyWith(move) } : {}),
                    ...(closeNamed ? { closeDateHistory: closeDatesWith({ day: moveDayOf(sentCloseDay, serverDay), author: me.name || '', authorId: me.id ?? null, now, source: 'deal', to: sql`${updateData.forecastedCloseDate ?? null}::text` }) } : {}),
                    updatedAt: new Date(),
                })
                .where(and(eq(opportunities.id, data.id), eq(opportunities.orgId, orgId), mine))
                .returning());
            // A rep's save on a deal reassigned since the check wrote nothing (state §0.275): the ownership refusal — or, its
            // owner taken off where she may not read it, not found (§0.365).
            if (!upserted) return await missedDealWrite({ auth, id: data.id, headers, gone: { statusCode: 404, headers, body: JSON.stringify({ error: 'Opportunity not found' }) } });
            // The move this write made, by its time (Jeff's Q4): one audit row, from → to.
            const said = [];
            const closeMoves = Array.isArray(upserted?.closeDateHistory) ? upserted.closeDateHistory : [];
            const closeMove = closeNamed ? closeMoves[closeMoves.length - 1] : null;
            if (closeMove && closeMove.timestamp === now) {
                said.push({
                    action: 'opportunity.close_date_moved', entityType: 'opportunity', entityId: upserted.id,
                    entityName: upserted.opportunityName || upserted.account || upserted.id,
                    detail: moveWords(closeMove),
                });
            }
            // The other fields it changed, beside it (state §0.416): one insert and one delivery for the save, before the mail and the
            // rules, so neither can lose it. Only what this save wrote: a stage it named as stored, moved by another since, is theirs.
            said.push(updateAudit('opportunity', existing, upserted, { keys: [...Object.keys(data), ...Object.keys(owner.write || {})].filter((k) => k in updateData),
                skip: said.length ? ['forecastedCloseDate', 'closeQuarter'] : [], role: userRole, userId }));
            await writeAudits(orgId, userId, said);

            const stageChanged = !!move && upserted.stage !== previousStage;   // this save's own move: one renamed, or moved by another, since the read is not (state §0.302)
            // Who acted, by their member name — never the Clerk id, which the emails printed (state §0.240, finding 3);
            // "Someone" for a caller with no member row, as the texts and Slack say. The deal's owner is told, by app id,
            // never of their own move (Jeff, 10 Nov: "Skip own moves") — maybeEmail's `mailsOwner` (state §0.304).
            const actedBy = me.name || 'Someone';

            // The owner's text, started beside the email and awaited after it (state §0.423): the deal handed to them by this
            // save, else its move — whichever screen made it, a drag and the Closed Lost dialog too, as the emails. One text a
            // save: a deal handed over and moved at once is told as handed over, never "Great work" on another's win.
            const texted = owner.write && handedOn(existing, upserted) ? textDealAssigned(upserted, { orgId, userId })
                : stageChanged && textDealMoved(upserted, previousStage, { orgId, userId });

            // Email: stage changed (or deal closed)
            if (stageChanged) {
                const isClosedWon  = upserted.stage === 'Closed Won';
                const isClosedLost = upserted.stage === 'Closed Lost';

                if (isClosedWon || isClosedLost) {
                    await maybeEmail(upserted, me.id, 'dealClosed', {
                        dealName:      upserted.opportunityName || 'Deal',
                        account:       upserted.account,
                        arr:           upserted.arr,
                        outcome:       isClosedWon ? 'Won' : 'Lost',
                        closedBy:      actedBy,
                        opportunityId: upserted.id,
                    }, orgId);
                } else {
                    await maybeEmail(upserted, me.id, 'stageChanged', {
                        dealName:      upserted.opportunityName || 'Deal',
                        account:       upserted.account,
                        arr:           upserted.arr,
                        fromStage:     previousStage,
                        toStage:       upserted.stage,
                        changedBy:     actedBy,
                        opportunityId: upserted.id,
                    }, orgId);
                }
            }

            // Email: general update — only if no stage change, to avoid double-emailing. A note is never part of
            // this save (state §0.236): the "new note" email is the note branch's, above.
            if (!stageChanged) {
                await maybeEmail(upserted, me.id, 'opportunityUpdated', {
                    dealName:      upserted.opportunityName || 'Deal',
                    account:       upserted.account,
                    arr:           upserted.arr,
                    stage:         upserted.stage,
                    updatedBy:     actedBy,
                    opportunityId: upserted.id,
                }, orgId);
            }

            await texted;

            // Webhooks: fire based on what changed
            const webhookBase = {
                id:               upserted.id,
                opportunity_name: upserted.opportunityName,
                account:          upserted.account,
                sales_rep:        upserted.salesRep,
                stage:            upserted.stage,
                arr:              upserted.arr ? Number(upserted.arr) : null,
                pipeline_id:      upserted.pipelineId,
            };
            if (stageChanged) {
                if (upserted.stage === 'Closed Won') {
                    await dispatchWebhook(orgId, 'opportunity.won', { ...webhookBase, won_date: upserted.wonDate });
                } else if (upserted.stage === 'Closed Lost') {
                    await dispatchWebhook(orgId, 'opportunity.lost', { ...webhookBase, lost_reason: upserted.lostReason, lost_date: upserted.lostDate });
                } else {
                    await dispatchWebhook(orgId, 'opportunity.stage_changed', { ...webhookBase, from_stage: previousStage, to_stage: upserted.stage });
                }
                // The company's Slack post — stage changed, or closed won — the
                // moment it happens, per the org's selection; never the rep's
                // preferences (state §0.99, item 33). Never throws; 4 s cap.
                await postDealEvents(orgId, { before: { stage: previousStage }, after: upserted, mover: await getCallerName(userId, orgId), rep: await repLabelOf(upserted, orgId) });
                const autoEvt = upserted.stage === 'Closed Won' ? 'opportunity.won' : upserted.stage === 'Closed Lost' ? 'opportunity.lost' : 'opportunity.stage_changed';
                // Waited for (state §0.358; guide §18b182): a run left behind is frozen with the function. Never throws; bounded.
                await dispatchAutomations(orgId, autoEvt, dealEventData(upserted, { from_stage: previousStage, to_stage: upserted.stage }));
            }

            // The deal scored again, and handed back with its score (AI scoring batch 2A).
            const scores = await rescoreDeals(orgId, [upserted.id]);
            return { statusCode: 200, headers, body: JSON.stringify({ opportunity: withDealScore(stageChanged ? await asItStands(opportunities, upserted, orgId, mayReadDeal) : upserted, scores) }) };
        }

        // ── DELETE ────────────────────────────────────────────────────────────
        if (event.httpMethod === 'DELETE') {
            const clear = event.queryStringParameters?.clear;
            if (clear === 'true') {
                // Org-wide wipe — Admin only. Any lesser role gets 403 before any delete runs.
                const forbidden = requireRole(auth, ['Admin'], headers);
                if (forbidden) return forbidden;
                const deleted = await db.delete(opportunities).where(eq(opportunities.orgId, orgId)).returning({ id: opportunities.id });
                await writeAudit(orgId, {
                    action: 'opportunity.cleared', entityType: 'opportunity', entityId: 'ALL',
                    entityName: 'All opportunities', detail: `Cleared ${deleted.length} opportunities via clear=true`, userId,
                });
                return { statusCode: 200, headers, body: JSON.stringify({ success: true, cleared: true, count: deleted.length }) };
            }
            const id = event.queryStringParameters?.id;
            if (!id) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: 'id or clear=true is required' }) };
            }
            // Object-level authorization: reps may only delete their own or
            // unassigned deals.
            //
            // ORDERING IS LOAD-BEARING: this must stay ABOVE the Admin role gate.
            // Both refusals are 403 and only the body distinguishes them, so a
            // non-owner gets the ownership message and an owner gets the role
            // message. The delete gate asserts that split.
            const forbiddenOwn = await assertOwnership({
                table: opportunities, entity: 'opportunity', id, orgId, userId, userRole, headers,
            });
            if (forbiddenOwn) return forbiddenOwn;
            // Admin only. Reps close deals Won or Lost rather than deleting them,
            // and that rule was DESIGN INTENT ONLY -- this branch was ownership-
            // checked, so canSeeAll being false for a rep still let them delete
            // their own records through the API. The clear=true branch above has
            // always been gated; this one never was.
            const forbiddenDelete = requireRole(auth, ['Admin'], headers);
            if (forbiddenDelete) return forbiddenDelete;
            // .returning() rather than a bare delete: a hard delete destroys the
            // audit trail's subject, so the row has to be captured in the same
            // statement that removes it. An id alone cannot be resolved back to a
            // name once the record is gone.
            const [deletedRow] = await db.delete(opportunities).where(and(eq(opportunities.id, id), eq(opportunities.orgId, orgId))).returning();
            // An unknown id used to return success:true. It deleted nothing.
            if (!deletedRow) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found', code: 'gone' }) };   // none of this id in this org: a Delete pressed after one that landed reads it as done (state §0.273)
            await writeAudit(orgId, deletionAudit('opportunity', deletedRow, { userId, byRole: 'Admin' }));
            return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
        }

        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

    } catch (err) {
        if (claimRefused(err)) return event.stagesAgain ? { statusCode: 409, headers, body: JSON.stringify({ error: STAGES_MOVED, field: 'stage' }) } : handler({ ...event, stagesAgain: true });
        const amb = ambiguousOwnerResponse(err, headers);
        if (amb) return amb;
        console.error('Opportunities function error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'opportunities') };
    }
};
