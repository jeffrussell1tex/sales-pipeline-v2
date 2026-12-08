// backupRestore.js — what a backup's file holds, and what a restore of one lands (state §0.340, batch 4d; Jeff, 7 Dec:
// a snapshot holds the 19 tables the restore takes, no credential in it; a restore never lands one — Slack comes back
// disconnected and said; a member it brings back lands inactive with no login link, named; "Skip and count": a contact,
// lead, Dispatch customer or member whose email matches a COMPLETED erasure request of the org is left out and counted).
//
// Pure: no db, no fetch, no clock. Read by netlify/functions/_backupStore.mjs (the snapshot's tables and its credential
// strip), netlify/functions/backup.mjs (the restore's dates, members, erased people and words) and the tests
// (tests/backup-store.test.mjs, tests/backup-tables.test.mjs); src/Tabs/settings/data/BackupDetail.jsx reads the words
// (TABLE_WORDS, HOLDS_WORDS, NOT_HELD_WORDS, NO_CREDENTIAL_WORDS) and a file's preview (fileCountsOf, fileTakenAt).
import { restorableMembers } from './memberName.js';
import { restoredCreated } from './restoredCreated.js';
import { teamPaired } from './teamMembership.js';

// The file's shape version: 2.0 since §0.340 (every date as Postgres prints it, the 8 Dispatch tables nested, takenAt);
// a 1.0 file (exportedAt, dates as ISO instants with Z) is still read by the restore.
export const SNAPSHOT_SCHEMA = '2.0';

// The 19 tables a snapshot holds and a restore takes, in the order the restore inserts them: { key } the file's entity
// key, { schema } the export of db/schema.ts. Dispatch's nest under entities.dispatch.
const entry = (key, schema) => Object.freeze({ key, schema });
export const CRM_TABLES = Object.freeze([
    entry('opportunities', 'opportunities'),
    entry('accounts', 'accounts'),
    entry('contacts', 'contacts'),
    entry('leads', 'leads'),
    entry('tasks', 'tasks'),
    entry('activities', 'activities'),
    entry('users', 'users'),
    entry('settings', 'settings'),
    entry('quotes', 'quotes'),
    entry('products', 'products'),
    entry('pipelines', 'pipelines'),
]);
export const DISPATCH_TABLES = Object.freeze([
    entry('technicians', 'dispatchTechnicians'),
    entry('vehicles', 'dispatchVehicles'),
    entry('equipment', 'dispatchEquipment'),
    entry('customers', 'dispatchCustomers'),
    entry('serviceLocations', 'dispatchServiceLocations'),
    entry('jobs', 'dispatchJobs'),
    entry('jobLineItems', 'dispatchJobLineItems'),
    entry('jobStatusHistory', 'dispatchJobStatusHistory'),
]);

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// ── What the Backup page says a snapshot holds (state §0.340, stage C; Jeff, 7 Dec) ───────────────────────────────────
// The 19 tables in the member's words, by the file's entity key — the "Holds" line and the import window's preview read
// them, so a table added to the snapshot is named on the screen or tests/backup-screen.test.mjs fails.
export const TABLE_WORDS = Object.freeze({
    opportunities: 'deals', accounts: 'accounts', contacts: 'contacts', leads: 'leads', tasks: 'tasks', activities: 'activities',
    users: 'members', settings: 'settings', quotes: 'quotes', products: 'products', pipelines: 'pipelines',
    technicians: 'technicians', vehicles: 'vehicles', equipment: 'equipment', customers: 'customers',
    serviceLocations: 'service locations', jobs: 'jobs', jobLineItems: 'job line items', jobStatusHistory: 'job status history',
});
const listed = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/** "deals, accounts, … and pipelines; Dispatch's technicians, … and job status history" — the 19, in the restore's order. */
export const HOLDS_WORDS = `${listed(CRM_TABLES.map((t) => TABLE_WORDS[t.key]))}; Dispatch's ${listed(DISPATCH_TABLES.map((t) => TABLE_WORDS[t.key]))}`;
// What a snapshot leaves out (the review's #12): every other table of db/schema.ts with an org, by its export name — why,
// and the words the page's "Not in a snapshot" line says it in (tests/backup-tables.test.mjs BT2 walks the schema: a new
// table is named here or fails). NOT_HELD_WORDS is built from it, each group once, in this order.
const HISTORY = 'the audit log and other history (automation runs, digests sent, export runs, lead requests, merges and the AI\'s recommendations)';
export const LEFT_OUT = Object.freeze({
    documents:               { words: 'documents and their files', why: 'a document\'s files live in the bucket, not in a backup; its record goes with them' },
    documentVersions:        { words: 'documents and their files', why: 'a document\'s versions — its files live in the bucket, not in a backup' },
    documentLinks:           { words: 'documents and their files', why: 'what a document is attached to — its files live in the bucket, not in a backup' },
    automations:             { words: 'automations', why: 'not one of the 19 Jeff named (7 Dec)' },
    savedReports:            { words: 'saved reports', why: 'not one of the 19 Jeff named (7 Dec)' },
    dashboardConfigs:        { words: 'dashboard layouts', why: 'a member\'s own layout; not one of the 19' },
    coachingNotes:           { words: 'coaching notes', why: 'not one of the 19 Jeff named (7 Dec)' },
    invoices:                { words: 'invoices', why: 'not one of the 19 Jeff named (7 Dec)' },
    spiffClaims:             { words: 'SPIFF claims', why: 'not one of the 19 Jeff named (7 Dec)' },
    dispatchServicePlans:    { words: 'service plans and their visits', why: 'not one of the 19; a restored plan link is cleared where the org lacks it (_links.mjs)' },
    dispatchPlanVisits:      { words: 'service plans and their visits', why: 'not one of the 19; a restored job\'s or customer\'s plan link is cleared where the org lacks it' },
    dispatchScheduleBlocks:  { words: 'schedule blocks', why: 'not one of the 19 Jeff named (7 Dec)' },
    exportSchedules:         { words: 'export schedules', why: 'not one of the 19 Jeff named (7 Dec)' },
    webhookSubscriptions:    { words: 'webhooks', why: 'holds each webhook\'s signing secret — credentials' },
    auditStreamDestinations: { words: 'the audit stream\'s destinations', why: 'holds the delivery credentials of the audit stream' },
    apiKeys:                 { words: 'API keys', why: 'credentials — a workspace\'s API keys are never in a file' },
    userCalendarConnections: { words: 'calendar connections', why: 'calendar sign-in tokens — credentials' },
    orgCalendarConnections:  { words: 'calendar connections', why: 'calendar sign-in tokens — credentials' },
    dsrQueue:                { words: 'GDPR requests', why: 'the GDPR record — it outlives every restore' },
    backupSchedule:          { words: 'the backup schedule and the backups themselves', why: 'the backups\' own configuration' },
    backups:                 { words: 'the backup schedule and the backups themselves', why: 'the backups\' own rows' },
    auditLog:                { words: HISTORY, why: 'the record of what happened — a restore never writes history' },
    automationRuns:          { words: HISTORY, why: 'a run log — history' },
    digestSends:             { words: HISTORY, why: 'a send record — history' },
    exportRuns:              { words: HISTORY, why: 'an export\'s record — history' },
    leadClaimRequests:       { words: HISTORY, why: 'requests — history' },
    mergeLog:                { words: HISTORY, why: 'a merge\'s record and its Undo — history' },
    recommendationLog:       { words: HISTORY, why: 'the AI\'s log — history' },
});
const groups = (words) => [...new Set(words)];
const listedAll = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')}, and ${xs[xs.length - 1]}`);
export const NOT_HELD_WORDS = listedAll(groups(Object.values(LEFT_OUT).map((t) => t.words)));
// The credentials inside the 19 tables that no snapshot holds and no restore lands (snapshotExtra, snapshotRows; the
// restore's ownSettings and withoutJobTokens), by where each is stored — tests/backup-tables.test.mjs BT3 and BT4 hold
// every one they strip named here, and the page's "Never in a snapshot" line is built from it. A table left out whole is
// said in "Not in a snapshot", never here.
export const CREDENTIALS_OFF = Object.freeze({
    'settings.extra.anthropicApiKey': 'AI key',
    'settings.extra.aiSettings.byokKey': 'AI key',
    'settings.extra.aiSettings.apiKey': 'AI key',
    'settings.extra.aiSettings.anthropicApiKey': 'AI key',
    'settings.extra.slackConfig.webhookUrl': 'Slack webhook',
    'settings.extra.webToLead.token': 'web form token',
    'dispatch_jobs.public_token': 'job status link',
});
export const NO_CREDENTIAL_WORDS = listed(groups(Object.values(CREDENTIALS_OFF)).map((w) => `no ${w}`));

/**
 * A backup file's records by table, as the import window previews them: the 11 CRM tables at `entities`, the 8 Dispatch
 * ones nested at `entities.dispatch` — [{ key, words, count, dispatch }] for each table holding rows, in the restore's
 * order. A key the restore does not take is not counted (it is not restored).
 */
export function fileCountsOf(entities) {
    if (!isObj(entities)) return [];
    const nested = isObj(entities.dispatch) ? entities.dispatch : {};
    const out = [];
    const add = (list, from, dispatch) => {
        for (const { key } of list) {
            const rows = from[key];
            if (Array.isArray(rows) && rows.length) out.push({ key, words: TABLE_WORDS[key], count: rows.length, dispatch });
        }
    };
    add(CRM_TABLES, entities, false);
    add(DISPATCH_TABLES, nested, true);
    return out;
}

/** When a backup file was taken: a 2.0 file's takenAt, else a 1.0 file's exportedAt — the instant as the file says it, or null. */
export const fileTakenAt = (file) => {
    if (!isObj(file)) return null;
    if (typeof file.takenAt === 'string' && file.takenAt) return file.takenAt;
    return typeof file.exportedAt === 'string' && file.exportedAt ? file.exportedAt : null;
};

// A settings row's extra with no AI key in it (state §0.298): not the stored one, encrypted, nor one an earlier AI panel kept
// as typed inside aiSettings. A backup's file carries none; a restored file's is not this org's (§0.161).
export const keysOff = (extra) => {
    const { anthropicApiKey: _stored, ...rest } = extra;
    if (!rest.aiSettings || typeof rest.aiSettings !== 'object') return rest;
    const { byokKey: _k, apiKey: _a, anthropicApiKey: _t, ...ai } = rest.aiSettings;
    if (/^\s*sk-/.test(ai.byokProvider || '')) ai.byokProvider = 'Anthropic';
    return { ...rest, aiSettings: ai };
};

// A Slack config with no webhook address in it: the address IS the credential (anyone holding it posts to the channel).
const slackOff = (cfg) => { const { webhookUrl: _w, ...rest } = cfg; return rest; };

/**
 * A settings row's extra as a snapshot's file holds it (design "Snapshot"; revision 9): no AI key (keysOff), no Slack
 * webhook, no web form token, and none of integrationRequests (the server's own key). Anything that is no object is kept.
 */
export function snapshotExtra(extra) {
    if (!isObj(extra)) return extra;
    const out = keysOff(extra);
    delete out.integrationRequests;
    if (isObj(out.slackConfig)) out.slackConfig = slackOff(out.slackConfig);
    if (isObj(out.webToLead)) out.webToLead = { ...out.webToLead, token: null };
    return out;
}

/**
 * A table's rows as a snapshot's file holds them: a settings row's extra stripped (snapshotExtra), a job's public status
 * token none (the link a customer holds; a restore never lands one either). Every other row as read.
 * @param {string} key  the file's entity key (CRM_TABLES / DISPATCH_TABLES)
 */
export function snapshotRows(key, rows) {
    const list = Array.isArray(rows) ? rows : [];
    if (key === 'settings') return list.map((r) => (isObj(r) && isObj(r.extra) ? { ...r, extra: snapshotExtra(r.extra) } : r));
    if (key === 'jobs') return withoutJobTokens(list);
    return list;
}

/**
 * Jobs with no public status token (the review's #1/#3/#15/#19): the one rule for both sides — no snapshot's file holds
 * one (snapshotRows) and no restore lands one, from a file or a stored snapshot (backup.mjs restoreEntities). The token is
 * the customer's status link; a file's — an old one, or one an Admin typed — would open the job's status page.
 */
export const withoutJobTokens = (rows) => (Array.isArray(rows) ? rows : []).map((r) => (isObj(r) ? { ...r, publicToken: null } : r));

/** Whether a file's settings extra held a Slack connection: a webhook address, or Slack marked connected. */
export function fileHadSlack(extra) {
    if (!isObj(extra)) return false;
    const hook = isObj(extra.slackConfig) ? extra.slackConfig.webhookUrl : null;
    return (typeof hook === 'string' && hook.trim() !== '') || (isObj(extra.connectedApps) && extra.connectedApps.slack === true);
}

/**
 * A restored settings row's extra with no Slack connection (revision 9): the webhook never lands and Slack reads
 * disconnected. The AI keys, the web form token and the server's own keys are taken off by backup.mjs's ownSettings,
 * each by its own line.
 */
export function withoutSlack(extra) {
    if (!isObj(extra)) return extra;
    const out = { ...extra };
    if (isObj(out.slackConfig)) out.slackConfig = slackOff(out.slackConfig);
    if (fileHadSlack(extra)) out.connectedApps = { ...(isObj(out.connectedApps) ? out.connectedApps : {}), slack: false };
    return out;
}

export const SLACK_NOTE = 'Slack must be connected again — a restore never brings back its webhook. Connect it in Settings → Connected apps.';

// A 1.0 file's instant: an ISO time with Z, to the millisecond at most — as JSON writes a Date.
const ISO_Z = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,3})?Z$/;

/**
 * A date a file holds, as a restore writes it (revision 5): { text } — Postgres's own print of a `timestamp without time
 * zone` (a 2.0 file's, restoredCreated's shape), or a 1.0 file's strict ISO instant with Z turned to the same text in
 * UTC — written as `least(text::timestamp, localtimestamp)`; { none: true } for null (kept null); { fellBack: true } for
 * anything else — the column takes its default (the time of the restore, or none), and the restore counts it.
 * Never a Date: the driver reads a `timestamp without time zone` in the process's own zone (state §0.91).
 */
export function restoredDateOf(value) {
    if (value === null) return { none: true };
    const held = restoredCreated(value);
    if (held && held.text) return { text: held.text };
    const m = typeof value === 'string' ? ISO_Z.exec(value) : null;
    if (m) {
        const d = new Date(value);
        if (!Number.isNaN(d.getTime())) {
            const iso = d.toISOString();
            // The instant as given, never one Date rolled over (a 30 February).
            if (iso.slice(0, 19) === `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`) {
                const ms = iso.slice(20, 23).replace(/0+$/, '');
                const ok = restoredCreated(`${iso.slice(0, 10)} ${iso.slice(11, 19)}${ms ? `.${ms}` : ''}`);
                if (ok && ok.text) return { text: ok.text };
            }
        }
    }
    return { fellBack: true };
}

/** The text a stored time is read back as (`created_at::text`), as an ISO instant with Z — the database's clock is UTC. */
export function instantOfText(text) {
    if (typeof text !== 'string') return null;
    const ok = restoredCreated(text);
    if (!ok || !ok.text) return null;
    const [day, time] = text.split(' ');
    const [whole, frac = ''] = time.split('.');
    return `${day}T${whole}${frac ? `.${frac.slice(0, 3).padEnd(3, '0')}` : ''}Z`;
}

// ── Erased people (Jeff, 7 Dec: "Skip and count") ──────────────────────────────────────────────────────────────────────

const emailKey = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+$/.test(v);

/** The addresses of an org's COMPLETED erasure requests (dsr_queue type 'erasure', status 'completed'), lowercased. */
export function erasedEmailsOf(dsrRows) {
    const out = new Set();
    for (const r of Array.isArray(dsrRows) ? dsrRows : []) {
        if (!r || r.type !== 'erasure' || r.status !== 'completed') continue;
        const e = emailKey(r.subject);
        if (looksLikeEmail(e)) out.add(e);
    }
    return out;
}

// The columns a restore reads a person's address from, by the file's entity key.
export const ERASED_FIELDS = Object.freeze({
    contacts: Object.freeze(['email', 'personalEmail']),
    leads: Object.freeze(['email']),
    customers: Object.freeze(['contactEmail']),
    users: Object.freeze(['email']),
});

/** Whether a row names an erased person by any of its entity's address columns. */
export function isErased(key, row, erased) {
    const fields = ERASED_FIELDS[key];
    if (!fields || !isObj(row) || !erased || !erased.size) return false;
    return fields.some((f) => erased.has(emailKey(row[f])));
}

/** A table's rows with every erased person left out: { rows, skipped }. */
export function erasedSkip(key, rows, erased) {
    const list = Array.isArray(rows) ? rows : [];
    if (!ERASED_FIELDS[key] || !erased || !erased.size) return { rows: list, skipped: 0 };
    const kept = list.filter((r) => !isErased(key, r, erased));
    return { rows: kept, skipped: list.length - kept.length };
}

export const erasedWords = (n) => `${n} ${n === 1 ? 'person was' : 'people were'} left out — ${n === 1 ? 'their email address matches' : 'each one\'s email address matches'} the subject of a completed erasure request in Settings → Data.`;

// ── Members (revision 1) ───────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The member rows a restore inserts (revision 1; design "backup.mjs"): restorableMembers first, with the Clerk id the
 * file holds — a row a member here holds by id, email or login goes as it is, so the insert skips it; then a row whose
 * login a member here holds is left out (already here: with its login cleared it would land as a second member); then
 * an erased person is left out; then each row lands inactive, with no login link, its profile 'Deactivated' (users.mjs's
 * first sign-in keeps such a row off), its team name re-paired from its team id where the org's list names it.
 * @param {Array} roster      this org's members: { id, name, email, clerkUserId }
 * @param {Array} rows        the file's users
 * @param {object} [opts]     { erased: Set of addresses, teamNames: Map(team id → name) | null }
 * @returns {{ rows, renamed, dropped, heldByLogin: number, erased: number }}
 */
const profileOfText = (v) => {
    if (typeof v !== 'string') return {};
    try { const o = JSON.parse(v); return isObj(o) ? o : {}; } catch { return {}; }
};

export function membersLanding(roster, rows, { erased = new Set(), teamNames = null } = {}) {
    const own = restorableMembers(roster, rows);
    const logins = new Set((roster || []).map((u) => u && u.clerkUserId).filter(Boolean));
    const out = [];
    let heldByLogin = 0, erasedOut = 0;
    for (const r of own.rows) {
        if (isObj(r) && r.clerkUserId && logins.has(r.clerkUserId)) { heldByLogin++; continue; }
        if (isErased('users', r, erased)) { erasedOut++; continue; }
        if (!isObj(r)) { out.push(r); continue; }
        // A profile the file gives as JSON text is read back to its object, so it lands 'Deactivated' too — users.mjs's
        // first sign-in reads profile.status, and a string has none (it would link the row and switch it on). Any other
        // profile that is no object lands as the status alone.
        const p = isObj(r.profile) ? r.profile : profileOfText(r.profile);
        const paired = teamNames ? teamPaired({ teamId: p.teamId ?? null, team: r.team ?? null }, null, (id) => teamNames.get(id)) : null;
        out.push({ ...r, ...(paired ? { team: paired.team } : {}), clerkUserId: null, active: false, profile: { ...p, status: 'Deactivated' } });
    }
    return { rows: out, renamed: own.renamed, dropped: own.dropped, heldByLogin, erased: erasedOut };
}

export const membersOffWords = (names) => {
    const n = names.length;
    return `${n === 1 ? '1 member was' : `${n} members were`} restored inactive, with no sign-in — turn ${n === 1 ? 'them' : 'each'} on in Settings → Users if they should have access: ${names.map((s) => `"${s}"`).join(', ')}.`;
};

// ── What a restore says of values the org no longer has (revision 8) ───────────────────────────────────────────────────

export const datesFellBackWords = (n) => `${n} date${n === 1 ? '' : 's'} in the file could not be read — ${n === 1 ? 'it took its' : 'each took its'} field's default (the time of the restore, or none).`;
export const stagesOffWords = (n) => `${n} restored deal${n === 1 ? ' is' : 's are'} in a stage this organization no longer has — ${n === 1 ? 'it shows' : 'they show'} under that name until moved.`;
export const pipelinesOffWords = (n) => `${n} restored deal${n === 1 ? ' names' : 's name'} a pipeline this organization no longer has — ${n === 1 ? 'it counts' : 'each counts'} in the default pipeline until moved.`;
export const ownersOffWords = (n) => `${n} restored record${n === 1 ? ' names' : 's name'} an owner who is not a member of this organization — give ${n === 1 ? 'it' : 'each'} an owner.`;

// The file's entity keys whose rows carry an owner id (the six Tier 1 tables, _ownership.mjs OWNER_ID_COLUMNS).
export const OWNED_KEYS = Object.freeze(['opportunities', 'accounts', 'contacts', 'leads', 'tasks', 'activities']);

/** The landed rows naming an owner (ownerId) no member here holds: a count. */
export function ownersOff(landedByKey, memberIds) {
    let n = 0;
    for (const key of OWNED_KEYS) for (const r of landedByKey.get(key) || []) if (isObj(r) && r.ownerId && !memberIds.has(r.ownerId)) n++;
    return n;
}
