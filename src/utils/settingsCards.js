// settingsCards.js — what a Settings catalogue card may claim, and what the
// Workspace Health tile may count.
//
// WHY THIS IS ITS OWN MODULE
// --------------------------
// The catalogue rows in settings/catalogue.js were a design handoff: every card
// carried a hand-typed status ('ok' on 43 of 48), an invented edit history
// ("Edited 2 months ago by Admin", values that never moved), and two carried a
// permanent attention:true. The Workspace Health tile counted eight checks of
// which four were constants — "MFA enforced" false with live enrolment one
// card over, "Backups running" / "Session policy set" / "Quote branding
// configured" true — under a static "Set up SSO and enforce MFA to reach 90%+"
// (state §0.78 last paragraph, §0.81). The enrichment that made most card
// DETAILS live sat inside the card component where node --test cannot reach it.
//
// Rules, unchanged from the block this came from: use real data when available;
// null = show nothing; keep static only when the value is deterministic from
// settings. Added here: a status of 'ok' with nothing behind it is not a status
// — it becomes 'none'; a card whose detail comes from a live fetch takes its
// status and attention from the same fetch; a health check that cannot be READ
// is not in the denominator.
import { agoWords } from './dateLocal.js';
import { mfaCardOf } from './fetchStatus.js';
import { jobHealth, jobsCheck } from './jobHealth.js';
import { APP_ROLES } from './roles.js';
import { painPointCount, painPointGroups } from './painPoints.js';
import { benchmarkRowsOf } from './settingsNumbers.js';
import { plural } from './plural.js';
import { ownTemplates } from './quoteTemplates.js';
import { backupsHealthy } from './backupSchedule.js';
import { subscriptionFailing } from './webhookSubs.js';
import { pipelinesOf } from './pipelines.js';
import { LEAD_ROUTING_LABELS, leadRoutingModeOf } from './leadRouting.js';

// ── counting helpers (state §0.88) ───────────────────────────────────────────
// Every count below reads the key the card's OWN panel saves. The catalogue
// used to carry typed numbers ("12 KPIs configured", "14 industries · 47
// sub-types", "18 custom fields") that showed whenever the guard's key was
// absent — and two guards named keys no panel writes (`customFields`,
// `holidays`), so their typed counts showed always. A count the app cannot
// read is null, and null renders nothing.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const len = (v) => (Array.isArray(v) ? v.length : 0);
const countOrNull = (n, one, many) => (n > 0 ? plural(n, one, many) : null);

/** "FY starts October 1", or null when the company has never set it (every screen then reads January — quarters.js fiscalStartOf, state §0.203 — but the company did not choose it). */
export function fiscalYearDetail(fiscalYearStart) {
    const m = parseInt(fiscalYearStart, 10);
    return m >= 1 && m <= 12 ? `FY starts ${MONTHS[m - 1]} 1` : null;
}

/** Custom fields are stored per object: { accounts:[…], contacts:[…], … }. */
export function customFieldCount(byObject) {
    if (!byObject || typeof byObject !== 'object' || Array.isArray(byObject)) return 0;
    return Object.values(byObject).reduce((s, list) => s + len(list), 0);
}

/** The lead conversion benchmarks: the sources a row names, "All other sources" no source. None saved, the app's own list
 *  colors Reports (state §0.413). Said by the card and its page alike. */
export function benchmarksDetail(benchmarks) {
    if (!Array.isArray(benchmarks)) return 'App defaults';
    return plural(benchmarkRowsOf(benchmarks).filter((r) => r.source !== '_default').length, 'source');
}

/** Industries as the panel saves them: [{ k, subs:[…] }]. */
export function industriesDetail(industries) {
    const n = len(industries);
    if (!n) return null;
    const subs = industries.reduce((s, i) => s + len(i?.subs), 0);
    return `${plural(n, 'industry', 'industries')}${subs ? ` · ${plural(subs, 'sub-type')}` : ''}`;
}

/** The audit-log GET is capped at 500 rows; at the cap the count is a floor, not a total. */
export function auditEventsDetail(n) {
    if (typeof n !== 'number') return null;
    return n >= 500 ? '500+ recent events' : plural(n, 'recent event');
}

/** { status, statusDetail, attention } for one catalogue card. */
export function cardStateOf(item, settings, liveCounts = {}) {
    // ── Live badge enrichment ─────────────────────────────────────────────────
    // Rules: use real data when available; null = show nothing; keep static only
    // when the value is genuinely deterministic from settings (not counts of things
    // we don't track). Never show made-up numbers.
    let statusDetail = item.statusDetail;
    let status = item.status;
    let attention = !!item.attention;

    // ── People & Teams — from settings.users / settings.pipelines etc ─────────
    if (item.id === 'users' && settings?.users) {
        const active  = (settings.users||[]).filter(u => u.name && u.active !== false).length;
        const pending = (settings.users||[]).filter(u => u.status === 'Invited').length;
        statusDetail = `${active} user${active!==1?'s':''}${pending > 0 ? ` · ${pending} pending` : ''}`;
    }
    if (item.id === 'teams') statusDetail = countOrNull(len(settings?.teams), 'team');
    if (item.id === 'territories') statusDetail = countOrNull(len(settings?.territories), 'territory', 'territories');
    // The six roles are the code's (src/utils/roles.js) — no stored list to count (§0.171).
    if (item.id === 'roles')       statusDetail = plural(APP_ROLES.length, 'role');
    // Lead routing: the choice as it runs — Round-robin where none was saved (state §0.411).
    if (item.id === 'lead-routing') statusDetail = LEAD_ROUTING_LABELS[leadRoutingModeOf(settings)];
    // Lead visibility — show the policy actually in force, not the static text.
    // An absent key reads as the default (visible), same as the server.
    // Deals (§0.151) default the other way: an absent key reads as hidden.
    if (item.id === 'lead-visibility') {
        const leadsShown = settings?.unassignedLeadsVisibleToReps !== false;
        const dealsShown = settings?.unassignedDealsVisibleToReps === true;
        statusDetail = `Unassigned leads ${leadsShown ? 'visible' : 'hidden'} · deals ${dealsShown ? 'visible' : 'hidden'}`;
    }

    // ── Company ───────────────────────────────────────────────────────────────
    if (item.id === 'company-profile') {
        const name = String(settings?.companyDisplayName || settings?.companyName || '').trim();
        statusDetail = name || null;
    }
    if (item.id === 'fiscal-year') statusDetail = fiscalYearDetail(settings?.fiscalYearStart);
    if (item.id === 'company-calendar') {
        // The panel saves customHolidays and reads federalHolidays; there is no `holidays` key.
        statusDetail = countOrNull(len(settings?.customHolidays) + len(settings?.federalHolidays), 'holiday');
    }

    // ── Sales process ─────────────────────────────────────────────────────────
    if (item.id === 'pipelines') {
        statusDetail = plural(pipelinesOf(settings?.pipelines).length, 'pipeline');   // as its page lists them: an org that stored none has one (state §0.375)
    }
    if (item.id === 'funnel-stages')  statusDetail = countOrNull(len(settings?.funnelStages), 'stage');
    if (item.id === 'custom-fields')  statusDetail = countOrNull(customFieldCount(settings?.customFieldsByObject), 'custom field');
    // Panels that fall back to app defaults when the key is empty say so — a
    // count of the defaults would be a number the org never chose.
    if (item.id === 'kpi-settings')    statusDetail = len(settings?.kpiThresholds) ? plural(len(settings.kpiThresholds), 'KPI') : 'App defaults';
    if (item.id === 'customer-types')  statusDetail = len(settings?.customerTypeTiers) ? plural(len(settings.customerTypeTiers), 'tier') : 'App defaults';
    if (item.id === 'account-segments') statusDetail = len(settings?.accountSegmentTiers) ? plural(len(settings.accountSegmentTiers), 'tier') : 'App defaults';
    if (item.id === 'industries')      statusDetail = industriesDetail(settings?.industries) || 'App defaults';
    if (item.id === 'lead-conv-benchmarks') statusDetail = benchmarksDetail(settings?.leadConvBenchmarks);
    if (item.id === 'pain-points')     statusDetail = painPointGroups(settings?.painPoints).length ? countOrNull(painPointCount(settings?.painPoints), 'pain point') : 'App defaults';   // names, never categories (state §0.227); none of its own, the app's (§0.413)
    if (item.id === 'email-templates') statusDetail = countOrNull(len(settings?.emailTemplates), 'template');
    if (item.id === 'buyer-personas')  statusDetail = plural(len(settings?.buyerPersonas), 'persona');

    if (item.id === 'competitors') {
        const count = (settings?.competitors || []).length;
        statusDetail = `${count} competitor${count !== 1 ? 's' : ''}`;
    }
    if (item.id === 'reasons-won') {
        const count = (settings?.reasonsWon || []).length;
        statusDetail = `${count} reason${count !== 1 ? 's' : ''}`;
    }
    if (item.id === 'reasons-lost') {
        const count = (settings?.reasonsLost || []).length;
        statusDetail = `${count} reason${count !== 1 ? 's' : ''}`;
    }

    // ── Quoting ───────────────────────────────────────────────────────────────
    if (item.id === 'approval-tiers')  statusDetail = countOrNull(len(settings?.approvalTiers), 'tier');
    if (item.id === 'quote-templates') statusDetail = countOrNull(len(settings?.quoteTemplates && ownTemplates(settings.quoteTemplates)), 'template');   // the org's own (state §0.442)
    // 'price-book' claims no count: the card opens Quotes → Price Book (the products
    // table, loaded there); the stored priceBookProducts demo list is read by nothing (§0.149).
    if (item.id === 'product-types')   statusDetail = countOrNull(len(settings?.productTypes), 'type');

    // ── Features & AI — count from featureFlags in settings ─────────────────
    if (item.id === 'features') {
        const flags = settings?.featureFlags && typeof settings.featureFlags === 'object' ? settings.featureFlags : {};
        const on  = Object.values(flags).filter(Boolean).length;
        const tot = Object.keys(flags).length;
        statusDetail = tot > 0 ? `${on} of ${tot} on` : null;
    }

    // ── Security — only show what we actually know ────────────────────────────
    if (item.id === 'sso') {
        // SSO is a Clerk enterprise connection this app cannot read (§0.86); the
        // app cannot say whether SSO is in force. No status, no attention — a
        // workspace without SSO is not a fault.
        statusDetail = null; status = 'none'; attention = false;
    }
    if (item.id === 'mfa') {
        // Live from Clerk (the same fetch the detail panel makes); nothing when
        // the numbers are unknown — never the old hand-typed status text.
        const card = mfaCardOf(liveCounts.mfa);
        statusDetail = card?.detail ?? null;
        status = card?.status ?? 'none';
        attention = !!card?.attention;
    }
    if (item.id === 'session') statusDetail = null; // policy stored but no meaningful summary

    // ── Integrations — from liveCounts fetched on mount ──────────────────────
    if (item.id === 'api-keys') {
        if (liveCounts.apiKeysTotal !== undefined) {
            const a = liveCounts.apiKeysActive;
            statusDetail = a > 0 ? `${a} active key${a!==1?'s':''}` : 'No active keys';
        } else statusDetail = null;
    }
    if (item.id === 'webhooks') {
        // Status and attention from the same live counts as the detail — the
        // catalogue row carried 'partial' and attention:true regardless.
        if (liveCounts.webhooksTotal !== undefined) {
            const t = liveCounts.webhooksTotal;
            const f = liveCounts.webhooksFailing || 0;
            if (t === 0) statusDetail = 'No endpoints';
            else statusDetail = `${t} endpoint${t!==1?'s':''}${f > 0 ? ` · ${f} failing` : ''}`;
            status = f > 0 ? 'partial' : 'ok';
            attention = f > 0;
        } else { statusDetail = null; status = 'none'; attention = false; }
    }
    if (item.id === 'automations') {
        if (liveCounts.autosTotal !== undefined) {
            const a = liveCounts.autosActive;
            const t = liveCounts.autosTotal;
            if (t === 0) statusDetail = 'No rules yet';
            else statusDetail = `${a} active · ${t - a} paused`;
        } else statusDetail = null;
    }

    // ── Security — audit log real event count (the GET is capped at 500 rows,
    // so this is "recent events", never "last 30 days") ──────────────────────
    if (item.id === 'audit-log') statusDetail = auditEventsDetail(liveCounts.auditEvents);

    // ── Data — backup ─────────────────────────────────────────────────────────
    if (item.id === 'backup') {
        if (liveCounts.backupLastLabel) {
            statusDetail = `${liveCounts.backupFreq} · last: ${liveCounts.backupLastLabel}`;
        } else statusDetail = null;
    }

    // ── Data — import/export: no tracking table, show nothing rather than fake ─
    if (item.id === 'import') statusDetail = null;
    if (item.id === 'export') statusDetail = null;

    // ── Connected apps — no real connection tracking ──────────────────────────
    if (item.id === 'apps') { statusDetail = null; status = 'none'; attention = false; }

    // A green check with nothing behind it is an invented status.
    if (statusDetail == null && status === 'ok') status = 'none';
    return { status, statusDetail, attention };
}

// ── The live counts (state §0.247, docs/design/refusal-sweep Part 9, Q18) ────────
// AdminView read each answer's body with no ok check: a refused or failed read said "No active keys", "No endpoints",
// "No rules yet" or "0 recent events", and healthChecksOf counted "Webhooks all healthy" as passing — a Workspace
// Health score raised by a read that failed. One reader takes each settled answer, the ok check first, off a plain
// name: an answer that was refused, never came, or was not JSON is null — no count, the card blank (as MFA and the
// jobs always were), and no check in the denominator.

/** Whether the seven reads are still out: liveCountsOf sets `unread` once every answer is in (state §0.411, guide §18b225). */
export const readingOf = (liveCounts) => !Array.isArray(liveCounts?.unread);
// The card of each read, and the count it draws from — left out when the read failed.
const LIVE_CARDS = { 'api-keys': 'apiKeysTotal', webhooks: 'webhooksTotal', automations: 'autosTotal', 'audit-log': 'auditEvents', backup: 'backupChecked', mfa: 'mfa' };
/**
 * A card's words: its detail, else why it has none — its read still out or failed (the Users card's is the team's: 'read',
 * 'reading' or 'unread'), or nothing to show. "No data" stood for all three (state §0.411).
 */
export function cardWordsOf(item, { status, statusDetail }, liveCounts, team) {
    if (statusDetail) return statusDetail;
    const count = LIVE_CARDS[item.id];
    const state = item.id === 'users' ? team : count && liveCounts?.[count] === undefined ? (readingOf(liveCounts) ? 'reading' : 'unread') : 'read';
    return state === 'reading' ? 'Reading…' : state === 'unread' ? 'Could not be read' : status === 'none' ? 'No data' : null;
}

/** The body of one Promise.allSettled answer — null when it was refused, never came, or was not JSON. */
export const answerOf = async (settled) => {
    if (!settled || settled.status !== 'fulfilled') return null;
    const res = settled.value;
    if (!res.ok) return null;
    return res.json().catch(() => null);
};

// ── One rule for an MFA answer (§0.249) ──────────────────────────────────────────────────────────────────────────
// The overview's MFA card and Health check (liveCountsOf below), Settings → Multi-factor auth (MfaDetail.jsx) and
// Settings → Users (UsersDetail.jsx: the list's MFA dots, the rail's "MFA on", Security health, the export's column) read
// clerk-mfa-status's answer ({ enrolled, total, notEnrolled: [{…}], enrolledUsers: [{…}], byRole: [{…}] }) by this one
// rule, so an answer one of them cannot read none of them draws: the two numbers and the three lists, each entry with
// the fields clerk-mfa-status.mjs always sends — a role's name (a string) and its two counts (numbers); a member's
// userId, email, name and role, each a string (the server sends '' for an email it has not, never leaves one out).
// Anything less is a read that failed — never "0/0 enrolled", "No users found", a passing check or a render crash (an
// object drawn as a React child; mfaByEmail lower-casing an email that is not a string). (The §0.249 review, round 3.)
const isMfaRole = (v) => !!v && typeof v.role === 'string' && typeof v.enrolled === 'number' && typeof v.total === 'number';
const isMfaMember = (v) => !!v && typeof v.userId === 'string' && typeof v.email === 'string' && typeof v.name === 'string' && typeof v.role === 'string';
/** True when an MFA answer has the shape the pages and the tile draw from; anything else is a read that failed. */
export const mfaAnswerRead = (d) => !!d && typeof d.total === 'number' && typeof d.enrolled === 'number'
    && Array.isArray(d.byRole) && d.byRole.every(isMfaRole)
    && Array.isArray(d.notEnrolled) && d.notEnrolled.every(isMfaMember)
    && Array.isArray(d.enrolledUsers) && d.enrolledUsers.every(isMfaMember);

/**
 * The cards' and the Health tile's live counts from AdminView's seven settled answers, in its order: API keys,
 * webhooks, automations, the audit log, backups, Clerk MFA, the scheduled jobs. A count whose answer did not come is
 * left out (undefined), never 0.
 */
export async function liveCountsOf([keysRes, webhooksRes, autosRes, auditRes, backupRes, mfaRes, jobsRes] = []) {
    const counts = {};
    let d = await answerOf(keysRes);
    // Each list required, as the webhooks' (state §0.411): an answer without it read "No active keys", "No rules yet", "0 recent events".
    if (d && Array.isArray(d.keys)) {
        const keys = d.keys;
        counts.apiKeysActive  = keys.filter(k => !k.revokedAt).length;
        counts.apiKeysTotal   = keys.length;
    }
    d = await answerOf(webhooksRes);
    // The server's answer (webhooks.mjs GET) is { webhooks: [...], supportedEvents }. It was read as `subscriptions` from
    // 11 May 2026 (0940a34) to §0.247, so the card said "No endpoints" over every org's endpoints and "Webhooks all
    // healthy" passed over a list never read (Jeff, 12 Nov: "Fix in this batch (Recommended)"). An answer without the
    // list is a read that failed, never "No endpoints".
    if (d && Array.isArray(d.webhooks)) {
        const subs = d.webhooks;
        counts.webhooksTotal   = subs.length;
        counts.webhooksActive  = subs.filter(s => s.active).length;
        // Not delivering by the one rule (state §0.347; src/utils/webhookSubs.js) — the Webhooks screen's own count.
        counts.webhooksFailing = subs.filter(subscriptionFailing).length;
    }
    d = await answerOf(autosRes);
    if (d && Array.isArray(d.automations)) {
        const autos = d.automations;
        counts.autosTotal  = autos.length;
        counts.autosActive = autos.filter(a => a.active).length;
    }
    d = await answerOf(auditRes);
    if (d && Array.isArray(d.entries)) counts.auditEvents = d.entries.length;
    d = await answerOf(backupRes);
    const snapshots = d && Array.isArray(d.snapshots) ? d.snapshots : null;
    if (snapshots) counts.backupChecked = true;   // an answer, even "no snapshots"
    // A backup is a stored ready snapshot (state §0.340): never an import row (a restore's record), a failed one or one
    // made before backups were stored. The check is the org's own cadence (backupSchedule.js backupsHealthy: the
    // newest covers the latest slot whose 2 h grace has passed — 26 h Daily, 14 h Every 12 hours, 7 days + 2 h Weekly),
    // measured on the schedule as the server answered it, the default when none is saved.
    const last = snapshots ? snapshots.find((s) => s && s.stored === true && s.status === 'ready' && s.type !== 'import') || null : null;
    if (snapshots) counts.backupHealthy = backupsHealthy(d.schedule && typeof d.schedule === 'object' ? d.schedule : null, last ? last.createdAt : null, new Date());
    if (last) {
        const diffH = Math.round((Date.now() - new Date(last.createdAt)) / 3600000);
        counts.backupLastLabel = agoWords(last.createdAt);
        counts.backupFreq = d.schedule?.frequency || 'Daily';
        counts.backupLastHours = diffH;
    }
    // Admin-only endpoint: a 403 leaves counts.mfa unset and the card blank. A landed answer is read by the page's own
    // rule (mfaAnswerRead, §0.249): one the MFA page cannot read is unread here too, never 2/3 on the card.
    d = await answerOf(mfaRes);
    if (mfaAnswerRead(d)) counts.mfa = { enrolled: d.enrolled, total: d.total };
    // Admin-only, site-wide: the four scheduled jobs' heartbeats (§0.98). The verdict is computed here from the rows,
    // against the server's clock; a 403 or a 500 leaves the check out of the denominator.
    d = await answerOf(jobsRes);
    if (d && Array.isArray(d.jobs)) counts.jobs = jobHealth(d.jobs, d.now ? new Date(d.now).getTime() : Date.now(), { enabled: d.enabled !== false });
    // The Health checks a failed read left out, by check id (§0.247; Jeff, 12 Nov: "Name the unread (Recommended)"):
    // each read whose answer did not give its check what healthChecksOf needs. Set only here, once every answer is in
    // — while the reads are out there is no list, and nothing is said unread.
    const unread = [];
    if (!(counts.mfa && typeof counts.mfa.enrolled === 'number')) unread.push('mfa');
    if (counts.webhooksTotal === undefined) unread.push('webhooks');
    if (!counts.backupChecked) unread.push('backup');
    if (!counts.jobs) unread.push('jobs');
    counts.unread = unread;
    return counts;
}

// ── Workspace Health ─────────────────────────────────────────────────────────

/**
 * The checks the tile may count: only what can be read right now. Live-count
 * checks appear once their fetch has answered; a hidden (snoozed / dismissed)
 * attention item leaves the denominator, as before.
 */
export function healthChecksOf(settings, liveCounts = {}, isHidden = () => false) {
    const users     = settings?.users || [];
    const checks = [];
    const mfa = liveCounts.mfa;
    if (mfa && typeof mfa.total === 'number' && typeof mfa.enrolled === 'number' && !isHidden('mfa')) {
        // "MFA fully enrolled", not "MFA enforced": the app reads enrolment, never the Clerk policy.
        checks.push({ id: 'mfa', label: 'MFA fully enrolled', ok: mfa.total > 0 && mfa.enrolled >= mfa.total });
    }
    if (liveCounts.webhooksTotal !== undefined && !isHidden('webhooks')) {
        checks.push({ id: 'webhooks', label: 'Webhooks all healthy', ok: (liveCounts.webhooksFailing || 0) === 0 });
    }
    if (liveCounts.backupChecked) {
        // By the org's own cadence (state §0.340; liveCountsOf's backupHealthy): none stored, or the newest older than its
        // slot allows, is not "running".
        checks.push({ id: 'backup', label: 'Backups running', ok: liveCounts.backupHealthy === true });
    }
    if (liveCounts.jobs && !isHidden('jobs')) {
        // The four scheduled jobs' heartbeats (§0.98): ok only when every one ran on time and cleanly.
        const c = jobsCheck(liveCounts.jobs);
        if (c) checks.push(c);
    }
    // No check of the default pipeline (state §0.375): an org always has one (pipelines.js defaultPipelineOf), so it told nothing.
    // A team that was not read passes nothing (state §0.295): none of none assigned read as every member assigned.
    if (Array.isArray(settings?.users)) checks.push({ id: 'teams', label: 'Team members assigned', ok: users.filter(u => u.team).length === users.filter(u => u.name).length });
    checks.push({ id: 'quote-brand', label: 'Quote branding configured', ok: !!settings?.quoteBrand });
    return checks;
}

/** Counts and the one sentence under them — naming what failed, never a static pitch. */
export function healthSummaryOf(checks) {
    const list = Array.isArray(checks) ? checks : [];
    const total = list.length;
    const ok = list.filter(c => c.ok).length;
    const failing = list.filter(c => !c.ok).map(c => c.label);
    const pct = total ? Math.round((ok / total) * 100) : 0;
    const sentence = !total ? 'Nothing can be checked yet.'
        : failing.length === 0 ? 'Every check that can be read is passing.'
        : `Not passing: ${failing.join(', ')}.`;
    return { ok, total, pct, failing, sentence };
}

// ── The checks that could not be read (§0.247; Jeff, 12 Nov: "Name the unread (Recommended)") ─────────────────────
// A read that failed leaves its check out of the denominator, so the score went UP (Accelerep QA: 43% "3 of 7 checks
// passing" to 67% "2 of 3") and Needs attention said "All checks passing ✓". The score still counts only the checks
// that were read; the tile now says how many could not be read and names them, and never says every check passes while
// one is unread. A check that does not apply is not unread: one snoozed or dismissed (hidden as healthChecksOf hides
// it), or one whose reads are still out (no list yet).
const UNREAD_CHECKS = [
    // [check id, its label as healthChecksOf names it, hidden by isHidden as there]
    ['mfa', 'MFA fully enrolled', true],
    ['webhooks', 'Webhooks all healthy', true],
    ['backup', 'Backups running', false],
    ['jobs', 'Scheduled jobs', true],   // the jobs check's label names its verdict; unread there is none
    ['teams', 'Team members assigned', false],   // the team was not read (state §0.295)
];

/** The Health checks a failed read left out — [{ id, label }] in the tile's order; none while the reads are out. */
export function unreadChecksOf(liveCounts = {}, isHidden = () => false) {
    const unread = Array.isArray(liveCounts?.unread) ? liveCounts.unread : [];
    return UNREAD_CHECKS
        .filter(([id, , hideable]) => unread.includes(id) && !(hideable && isHidden(id)))
        .map(([id, label]) => ({ id, label }));
}

/** "3 checks could not be read: MFA fully enrolled, Backups running, Scheduled jobs." — empty when every check was read. */
export function unreadSentenceOf(unread) {
    const list = Array.isArray(unread) ? unread : [];
    if (!list.length) return '';
    return `${list.length === 1 ? '1 check' : `${list.length} checks`} could not be read: ${list.map((c) => c.label).join(', ')}.`;
}

/**
 * Needs attention's words when no visible item needs it — { words, ok }: ok draws them green. With every check read,
 * today's words exactly; with any unread, never "All checks passing"; with the reads still out, only that (state §0.411).
 */
export function allClearOf(hiddenCount = 0, unreadCount = 0, reading = false) {
    if (reading) return { ok: false, words: 'Reading the checks…' };
    const unread = `${unreadCount === 1 ? '1 check' : `${unreadCount} checks`} could not be read`;
    if (unreadCount > 0) {
        return { ok: false, words: hiddenCount > 0
            ? `No visible check that was read needs attention — ${hiddenCount} hidden, ${unread}.`
            : `No check that was read needs attention — ${unread}.` };
    }
    if (hiddenCount > 0) return { ok: false, words: `All visible checks passing — ${hiddenCount} hidden.` };
    return { ok: true, words: 'All checks passing ✓' };
}
