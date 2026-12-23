// backupRestore.js — what a backup's file holds, and what a restore of one lands (state §0.340, batch 4d; Jeff, 7 Dec:
// a snapshot holds the tables the restore takes, no credential in it; a restore never lands one — Slack comes back
// disconnected and said; a member it brings back lands inactive with no login link, named; "Skip and count": a contact,
// lead, Dispatch customer or member whose email matches a COMPLETED erasure request of the org is left out and counted —
// widened in §0.341 to a technician, every record that is theirs alone and every link naming them, in the restore and
// in every new snapshot: erasedPlan).
//
// Pure: no db, no fetch, no clock. Read by netlify/functions/_backupStore.mjs (the snapshot's tables and its credential
// strip), netlify/functions/backup.mjs (the restore's dates, members, erased people and words) and the tests
// (tests/backup-store.test.mjs, tests/backup-tables.test.mjs); src/Tabs/settings/data/BackupDetail.jsx reads the words
// (TABLE_WORDS, HOLDS_WORDS, NOT_HELD_WORDS, NO_CREDENTIAL_WORDS) and a file's preview (fileCountsOf, fileTakenAt).
import { restorableMembers, nameKey } from './memberName.js';
import { fitText } from './columnFit.js';
import { isAppRole, roleLabelOf } from './roles.js';
import { restoredCreated } from './restoredCreated.js';
import { teamPaired } from './teamMembership.js';
import { addressOf, subjectAddress, fieldAddresses, emailAddressesIn } from './emailAddresses.js';
import { legacyContactNames, legacyEntryNames } from './contactDeals.js';   // a deal's legacy names: the one reading (§0.341)

// The file's shape version: 2.0 since §0.340 (every date as Postgres prints it, the Dispatch tables nested, takenAt);
// a 1.0 file (exportedAt, dates as ISO instants with Z) is still read by the restore.
export const SNAPSHOT_SCHEMA = '2.0';

// The tables a snapshot holds and a restore takes, in the order the restore inserts them: { key } the file's entity
// key, { schema } the export of db/schema.ts. Dispatch's nest under entities.dispatch; its plans, the visits skipped or
// deferred and time off since §0.436 — a plan before what names it, a visit and an entry after theirs.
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
    entry('servicePlans', 'dispatchServicePlans'),
    entry('customers', 'dispatchCustomers'),
    entry('serviceLocations', 'dispatchServiceLocations'),
    entry('jobs', 'dispatchJobs'),
    entry('jobLineItems', 'dispatchJobLineItems'),
    entry('jobStatusHistory', 'dispatchJobStatusHistory'),
    entry('planVisits', 'dispatchPlanVisits'),
    entry('scheduleBlocks', 'dispatchScheduleBlocks'),
]);

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// ── What the Backup page says a snapshot holds (state §0.340, stage C; Jeff, 7 Dec) ───────────────────────────────────
// The tables in the member's words, by the file's entity key — the "Holds" line and the import window's preview read
// them, so a table added to the snapshot is named on the screen or tests/backup-screen.test.mjs fails.
export const TABLE_WORDS = Object.freeze({
    opportunities: 'deals', accounts: 'accounts', contacts: 'contacts', leads: 'leads', tasks: 'tasks', activities: 'activities',
    users: 'members', settings: 'settings', quotes: 'quotes', products: 'products', pipelines: 'pipelines',
    technicians: 'technicians', vehicles: 'vehicles', equipment: 'equipment', servicePlans: 'service plans', customers: 'customers',
    serviceLocations: 'service locations', jobs: 'jobs', jobLineItems: 'job line items', jobStatusHistory: 'job status history',
    planVisits: 'skipped or deferred plan visits', scheduleBlocks: 'time off',
});
const listed = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
/** "deals, accounts, … and pipelines; Dispatch's technicians, … and time off" — in the restore's order. */
export const HOLDS_WORDS = `${listed(CRM_TABLES.map((t) => TABLE_WORDS[t.key]))}; Dispatch's ${listed(DISPATCH_TABLES.map((t) => TABLE_WORDS[t.key]))}`;
// What a snapshot leaves out (the review's #12): every other table of db/schema.ts with an org, by its export name — why,
// and the words the page's "Not in a snapshot" line says it in (tests/backup-tables.test.mjs BT2 walks the schema: a new
// table is named here or fails). NOT_HELD_WORDS is built from it, each group once, in this order.
const HISTORY = 'the audit log and other history (automation runs, digests sent, export runs, lead requests, merges and the AI\'s recommendations)';
export const LEFT_OUT = Object.freeze({
    documents:               { words: 'documents and their files', why: 'a document\'s files live in the bucket, not in a backup; its record goes with them' },
    documentVersions:        { words: 'documents and their files', why: 'a document\'s versions — its files live in the bucket, not in a backup' },
    documentLinks:           { words: 'documents and their files', why: 'what a document is attached to — its files live in the bucket, not in a backup' },
    automations:             { words: 'automations', why: 'not one of the tables the restore takes (Jeff, 7 Dec)' },
    savedReports:            { words: 'saved reports', why: 'not one of the tables the restore takes (Jeff, 7 Dec)' },
    dashboardConfigs:        { words: 'dashboard layouts', why: 'a member\'s own layout; not one of the tables the restore takes' },
    coachingNotes:           { words: 'coaching notes', why: 'not one of the tables the restore takes (Jeff, 7 Dec)' },
    invoices:                { words: 'invoices', why: 'not one of the tables the restore takes (Jeff, 7 Dec)' },
    spiffClaims:             { words: 'SPIFF claims', why: 'not one of the tables the restore takes (Jeff, 7 Dec)' },
    exportSchedules:         { words: 'export schedules', why: 'not one of the tables the restore takes (Jeff, 7 Dec)' },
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
// The credentials inside those tables that no snapshot holds and no restore lands (snapshotExtra, snapshotRows; the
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
 * A backup file's records by table, as the import window previews them: the CRM tables at `entities`, the Dispatch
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

// ── Erased people (Jeff, 7 Dec: "Skip and count"; widened in §0.341 — Jeff, 8 Dec: "skipping a wider set of erased
// people (I will take your recomendation)", "Leave them out") ─────────────────────────────────────────────────────────
// One rule for the restore and every new snapshot (erasedPlan): the person, every record that is theirs alone, and every
// link or address naming them on a record that stays. Addresses are read whole, never as a substring (emailAddresses.js).

// A profile given as JSON text read back to its object (a file's, or a column read as text); anything else none.
const profileOfText = (v) => {
    if (typeof v !== 'string') return {};
    try { const o = JSON.parse(v); return isObj(o) ? o : {}; } catch { return {}; }
};
const profileObj = (p) => (isObj(p) ? p : profileOfText(p));

/** The addresses of an org's COMPLETED erasure requests (dsr_queue type 'erasure', status 'completed'), lowercased. */
export function erasedEmailsOf(dsrRows) {
    const out = new Set();
    for (const r of Array.isArray(dsrRows) ? dsrRows : []) {
        if (!r || r.type !== 'erasure' || r.status !== 'completed') continue;
        const e = subjectAddress(r.subject);
        if (e) out.add(e);
    }
    return out;
}

/** How many completed erasures name no single address: they leave no one out, and are said (C1). */
export function erasedUnreadOf(dsrRows) {
    return (Array.isArray(dsrRows) ? dsrRows : []).filter((r) => r && r.type === 'erasure' && r.status === 'completed' && !subjectAddress(r.subject)).length;
}
export const erasedUnreadWords = (n) => `${n} completed erasure request${n === 1 ? '' : 's'} name${n === 1 ? 's' : ''} no single email address — ${n === 1 ? 'it leaves' : 'they leave'} no one out. An erasure's Subject is one address, like jane@example.com.`;

// The columns a person's address is read from, by the file's entity key (a member's personal email inside its profile).
export const ERASED_FIELDS = Object.freeze({
    contacts: Object.freeze(['email', 'personalEmail']),
    leads: Object.freeze(['email']),
    users: Object.freeze(['email', 'profile.personalEmail']),
    technicians: Object.freeze(['email']),
    customers: Object.freeze(['contactEmail']),
});
// Each column read by the erasure rule's field reader (fieldAddresses), as a logged email's are (review §0.341 #1): a display
// name around an address, a list of two — every whole token; a column holding a list naming an erased address puts its
// row out whole.
const personAddresses = (key, row) => ERASED_FIELDS[key]
    .flatMap((f) => [...fieldAddresses(f === 'profile.personalEmail' ? profileObj(row.profile).personalEmail : row[f])]);

/** Whether a row is an erased person, by any of its entity's address columns. */
export function isErased(key, row, erased) {
    if (!ERASED_FIELDS[key] || !isObj(row) || !erased || !erased.size) return false;
    return personAddresses(key, row).some((a) => erased.has(a));
}

/** The addresses the org's ACTIVE members hold (email, profile.personalEmail): never left out (C6-5). */
export function activeAddressesOf(users) {
    const out = new Set();
    for (const u of Array.isArray(users) ? users : []) if (isObj(u) && u.active === true) for (const a of personAddresses('users', u)) out.add(a);
    return out;
}

export const erasedWords = (n) => `${n} ${n === 1 ? 'person was' : 'people were'} left out — ${n === 1 ? 'their email address matches' : 'each one\'s email address matches'} the subject of a completed erasure request in Settings → Data.`;

// A list a row stores — an array, or one as JSON text — read for its entries, and written back as it was.
function listOf(v) {
    if (Array.isArray(v)) return { items: v, text: false };
    if (typeof v !== 'string') return null;
    try { const p = JSON.parse(v); return Array.isArray(p) ? { items: p, text: true } : null; } catch { return null; }
}
const listBack = (l, items) => (l.text ? JSON.stringify(items) : items);
const fullNameOf = (r) => `${r?.firstName || ''} ${r?.lastName || ''}`.trim().toLowerCase();

/**
 * What of a backup's entities an erasure leaves out (§0.341 C2) — the restore's and every new snapshot's one rule.
 *   (1) the person, out whole: a contact (email, personalEmail), lead (email), member (email, profile.personalEmail),
 *       technician (email), Dispatch customer (contactEmail);
 *   (2) by the id it hangs on: a left-out customer's service locations and jobs, and those jobs' line items and history; its
 *       skipped or deferred plan visits; a left-out technician's time off (§0.436);
 *   (3) a record theirs alone, out whole: an activity whose From, To, Cc or author holds an erased address (To and Cc in
 *       the form inbound cut it too — only when no kept person holds that form, else kept and counted `unread`), or that
 *       names a left-out contact or lead and no one else; a task naming a left-out contact and no other;
 *   (4) cleared on a record that stays: an activity's contactId with its contactIds entry, and its leadId; a task's
 *       contactId and chip; a deal's contactIds entry and its name in the contacts text (when no kept contact has that
 *       name); a quote's billing contact holding an erased address, or a left-out contact's or lead's full name; a job's
 *       notification entry whose `to` holds an erased address (its `to` null — a list as text written back as text);
 *   (5) not touched: members' names on records, free text, a chip with no id, a phone, the audit log, the GDPR queue.
 * A left-out record whose id this org still holds (`held`: { contacts, leads, customers, jobs, technicians } — the restore's read)
 * takes nothing with it in (2)-(4): it is still here. An address an ACTIVE member holds (`active`) is never left out.
 * `kept` (the restore's read of the org's own rows): { addresses } — the cut forms a person here holds — and { names } —
 * the full names of this org's contacts that a left-out person's name matches; both count as kept people's.
 * Pure; the entities handed in are not changed.
 * @param {object} entities  a file's entities (dispatch's nested)
 * @param {Set<string>} erased  erasedEmailsOf's addresses
 * @param {{ held?: object|null, active?: Set<string>|null, kept?: { addresses?: Set<string>, names?: Set<string> }|null }} [opts]
 * @returns {{ entities: object, counts: { people, records, fields, unread, activeKept }, left: object, outNames: string[], touched: object }}
 *   touched: each row it left out or changed, by its entity key and id — { people: { key: [id] }, records: { key: [id] },
 *   fields: { key: [[id, n]] }, unread: { activities: [id] } } — so a restore counts only what it did (erasedLanded; review
 *   §0.341 #2; the kept emails' ids since its second review);
 *   left: the ids of the contacts, leads, customers, jobs and technicians left out by (1) and (2), held or not — the ids the restore asks
 *   the org about; outNames: the full names (lowercased) of the contacts and leads left out and not held — the names it asks
 */
export function erasedPlan(entities, erased, { held = null, active = null, kept = null } = {}) {
    const counts = { people: 0, records: 0, fields: 0, unread: 0, activeKept: 0 };
    const left = { contacts: [], leads: [], customers: [], jobs: [], technicians: [] };
    const touched = { people: {}, records: {}, fields: {}, unread: {} };
    const touch = (kind, key, id) => { (touched[kind][key] ||= []).push(id ?? null); };
    const changed = (key, id, n) => { if (n) (touched.fields[key] ||= []).push([id ?? null, n]); };
    const src = isObj(entities) ? entities : {};
    const gone = new Set();
    for (const a of erased || []) { if (active && active.has(a)) counts.activeKept++; else gone.add(a); }
    if (!gone.size) return { entities: src, counts, left, outNames: [], touched };

    const e = { ...src };
    const d = isObj(src.dispatch) ? { ...src.dispatch } : null;
    if (d) e.dispatch = d;
    const rowsOf = (v) => (Array.isArray(v) ? v : null);
    const isHeld = (kind, id) => !!(held && held[kind] instanceof Set && held[kind].has(String(id)));
    // Left out AND not held: these take what is theirs with them.
    const out = { contacts: new Set(), leads: new Set(), customers: new Set(), jobs: new Set(), technicians: new Set() };
    const outContactNames = new Set(), outPersonNames = new Set();

    // (1) the person
    const personOut = (obj, key, kind) => {
        const l = rowsOf(obj[key]);
        if (!l) return;
        obj[key] = l.filter((r) => {
            if (!isErased(key, r, gone)) return true;
            counts.people++;
            touch('people', key, r.id);
            if (kind && r.id != null) left[kind].push(r.id);
            if (kind && r.id != null && !isHeld(kind, r.id)) {
                out[kind].add(r.id);
                const n = kind === 'technicians' ? '' : fullNameOf(r);   // a technician's name is no billing contact's
                if (n) { outPersonNames.add(n); if (kind === 'contacts') outContactNames.add(n); }
            }
            return false;
        });
    };
    personOut(e, 'contacts', 'contacts');
    personOut(e, 'leads', 'leads');
    personOut(e, 'users', null);
    if (d) { personOut(d, 'technicians', 'technicians'); personOut(d, 'customers', 'customers'); }

    // (2) by the id it hangs on
    if (d) {
        const hang = (key, col, parents, kind) => {
            const l = rowsOf(d[key]);
            if (!l) return;
            d[key] = l.filter((r) => {
                if (!isObj(r) || !parents.has(r[col])) return true;
                counts.records++;
                touch('records', key, r.id);
                if (kind && r.id != null) left[kind].push(r.id);
                if (kind && r.id != null && !isHeld(kind, r.id)) out[kind].add(r.id);
                return false;
            });
        };
        hang('serviceLocations', 'customerId', out.customers);
        hang('jobs', 'customerId', out.customers, 'jobs');
        hang('jobLineItems', 'jobId', out.jobs);
        hang('jobStatusHistory', 'jobId', out.jobs);
        hang('planVisits', 'customerId', out.customers);
        hang('scheduleBlocks', 'techId', out.technicians);
    }

    // Who is still here, for the rules that must not take a kept person's record.
    const keptAddresses = new Set(kept?.addresses instanceof Set ? kept.addresses : []);
    for (const [key, l] of [['contacts', e.contacts], ['leads', e.leads], ['users', e.users], ['technicians', d?.technicians], ['customers', d?.customers]]) {
        for (const r of rowsOf(l) || []) if (isObj(r)) for (const a of personAddresses(key, r)) keptAddresses.add(a);
    }
    const keptNames = new Set([...(rowsOf(e.contacts) || []).filter(isObj).map(fullNameOf).filter(Boolean), ...(kept?.names instanceof Set ? kept.names : [])]);
    const theirs = (v) => { for (const a of fieldAddresses(v)) if (gone.has(a)) return true; return false; };
    // The form inbound stored a To or Cc address in (emailAddressesIn cuts what its class does not hold): matched exactly,
    // on those two alone, and only when no kept person holds it.
    const cuts = cutFormsOf(gone);
    const cutHit = (v) => {
        const l = listOf(v);
        const r = { hit: false, unread: false };
        for (const x of l ? l.items : []) {
            const a = addressOf(typeof x === 'string' ? x : '');
            if (a && cuts.has(a)) { if (keptAddresses.has(a)) r.unread = true; else r.hit = true; }
        }
        return r;
    };

    // (3)/(4) activities
    const l = rowsOf(src.activities);
    if (l) e.activities = l.flatMap((a) => {
        if (!isObj(a)) return [a];
        if (theirs(a.emailFrom) || theirs(a.emailTo) || theirs(a.emailCc) || theirs(a.author)) { counts.records++; touch('records', 'activities', a.id); return []; }
        const to = cutHit(a.emailTo), cc = cutHit(a.emailCc);
        if (to.hit || cc.hit) { counts.records++; touch('records', 'activities', a.id); return []; }
        // Counted only where the email is kept — one left out below for its contact or lead is a record left out, never
        // also kept (the second review's #1).
        const unread = to.unread || cc.unread;
        const kept = () => { if (unread) { counts.unread++; touch('unread', 'activities', a.id); } };
        const ids = listOf(a.contactIds);
        const idList = ids ? ids.items : [];
        const outC = (id) => out.contacts.has(id);
        const outL = !!a.leadId && out.leads.has(a.leadId);
        if (!(a.contactId && outC(a.contactId)) && !idList.some(outC) && !outL) { kept(); return [a]; }
        const keptIds = idList.filter((id) => !outC(id));
        if (!keptIds.length && !(a.contactId && !outC(a.contactId)) && !(a.leadId && !outL)) { counts.records++; touch('records', 'activities', a.id); return []; }
        kept();
        const row = { ...a };
        let n = 0;
        if (a.contactId && outC(a.contactId)) { row.contactId = null; n++; }
        if (keptIds.length !== idList.length) { row.contactIds = listBack(ids, keptIds); n += idList.length - keptIds.length; }
        if (outL) { row.leadId = null; n++; }
        counts.fields += n;
        changed('activities', a.id, n);
        return [row];
    });

    // (3)/(4) tasks
    const tl = rowsOf(src.tasks);
    if (tl) e.tasks = tl.flatMap((t) => {
        if (!isObj(t)) return [t];
        const chips = listOf(t.contacts);
        const items = chips ? chips.items : [];
        const outChip = (c) => isObj(c) && c.id && out.contacts.has(c.id);
        const outId = !!t.contactId && out.contacts.has(t.contactId);
        if (!outId && !items.some(outChip)) return [t];
        const keptChips = items.filter((c) => !outChip(c));
        if (!keptChips.length && !(t.contactId && !outId)) { counts.records++; touch('records', 'tasks', t.id); return []; }
        const row = { ...t };
        let n = 0;
        if (outId) { row.contactId = null; n++; }
        if (keptChips.length !== items.length) { row.contacts = listBack(chips, keptChips); n += items.length - keptChips.length; }
        counts.fields += n;
        changed('tasks', t.id, n);
        return [row];
    });

    // (4) deals: the id entry, and the name in the legacy text (contactDeals.js dealNamesContact's reading)
    const ol = rowsOf(src.opportunities);
    if (ol) e.opportunities = ol.map((o) => {
        if (!isObj(o)) return o;
        const row = { ...o };
        let n = 0;
        const ids = listOf(o.contactIds);
        if (ids) {
            const kept = ids.items.filter((id) => !out.contacts.has(id));
            if (kept.length !== ids.items.length) { row.contactIds = listBack(ids, kept); n += ids.items.length - kept.length; }
        }
        if (typeof o.contacts === 'string' && o.contacts) {
            const parts = legacyContactNames(o);
            const named = (p) => { for (const name of outContactNames) if (!keptNames.has(name) && legacyEntryNames(p, name)) return true; return false; };
            const kept = parts.filter((p) => !named(p));
            if (kept.length !== parts.length) { row.contacts = kept.join(', '); n += parts.length - kept.length; }
        }
        counts.fields += n;
        changed('opportunities', o.id, n);
        return row;
    });

    // (4) quotes: the billing contact
    const ql = rowsOf(src.quotes);
    if (ql) e.quotes = ql.map((q) => {
        if (!isObj(q) || typeof q.billingContact !== 'string' || !q.billingContact) return q;
        const n = q.billingContact.trim().toLowerCase();
        if (theirs(q.billingContact) || (outPersonNames.has(n) && !keptNames.has(n))) { counts.fields++; changed('quotes', q.id, 1); return { ...q, billingContact: null }; }
        return q;
    });

    // (4) a job's notification trail
    if (d && rowsOf(d.jobs)) d.jobs = d.jobs.map((j) => {
        if (!isObj(j)) return j;
        const trail = listOf(j.customerNotifications);
        if (!trail) return j;
        let n = 0;
        const items = trail.items.map((x) => (isObj(x) && typeof x.to === 'string' && theirs(x.to) ? (n++, { ...x, to: null }) : x));
        if (!n) return j;
        counts.fields += n;
        changed('jobs', j.id, n);
        return { ...j, customerNotifications: listBack(trail, items) };
    });

    return { entities: e, counts, left, outNames: [...outPersonNames], touched };
}

/**
 * What a restore did of a plan (review §0.341 #2: a restore adds only what is missing — a row this org already holds is
 * not written, so it was neither left out nor cleared): a person or record left out counts only where this org does not
 * hold its id (`held`, read before the import row); a change's fields only on a row the insert wrote (`landed`); a row
 * this org already holds is `stayed` — here by its id, its content not read; a logged email kept for its cut address
 * (`unread`) only where the insert wrote it or this org holds it (the second review's #2). Ids are read as text; a row
 * with no id is never held, and never known written. Pure.
 * @param {object|null} touched  erasedPlan's
 * @param {{ held?: object, landed?: object }} [opts]  each { entity key: Set<string> }
 * @returns {{ people: number, records: number, fields: number, stayed: number, unread: number }}
 */
export function erasedLanded(touched, { held = {}, landed = {} } = {}) {
    const has = (m, key, id) => id != null && m && m[key] instanceof Set && m[key].has(String(id));
    const c = { people: 0, records: 0, fields: 0, stayed: 0, unread: 0 };
    for (const kind of ['people', 'records']) {
        for (const [key, ids] of Object.entries(touched?.[kind] || {})) for (const id of ids) { if (has(held, key, id)) c.stayed++; else c[kind]++; }
    }
    for (const [key, rows] of Object.entries(touched?.fields || {})) {
        for (const [id, n] of rows) { if (has(landed, key, id)) c.fields += n; else if (has(held, key, id)) c.stayed++; }
    }
    for (const [key, ids] of Object.entries(touched?.unread || {})) for (const id of ids) if (has(landed, key, id) || has(held, key, id)) c.unread++;
    return c;
}
export const erasedStayedWords = (n) => `${n} record${n === 1 ? ' in this backup that named an erased person is already here by its id' : 's in this backup that named an erased person are already here by their ids'} — a restore only adds what is missing, so ${n === 1 ? 'it was left as it is; if it still names them, delete it' : 'they were left as they are; if they still name them, delete them'} yourself.`;

/** The form inbound stores each address in where it differs (emailAddressesIn cuts what its class does not hold). */
export function cutFormsOf(addresses) {
    const cuts = new Set();
    for (const a of addresses || []) { const c = emailAddressesIn(a)[0]; if (c && c !== a) cuts.add(c); }
    return cuts;
}

/** What a plan left out, cleared and kept, in words — the restore's notes, a snapshot's audit row. */
export function erasedPlanNotes(c) {
    const n = (k) => (c && Number.isInteger(c[k]) ? c[k] : 0);
    const out = [];
    if (n('people')) out.push(erasedWords(n('people')));
    if (n('records')) out.push(`${n('records')} record${n('records') === 1 ? ' that named them was' : 's that named them were'} left out with them — logged emails and activities, tasks, a Dispatch customer's locations, jobs and plan visits, and a technician's time off.`);
    if (n('fields')) out.push(`${n('fields')} link${n('fields') === 1 ? ' or address naming them was' : 's or addresses naming them were'} cleared on a record that stays.`);
    if (n('unread')) out.push(`${n('unread')} logged email${n('unread') === 1 ? ' names' : 's name'} an address that was cut short when received, and that a kept record also holds — ${n('unread') === 1 ? 'it was' : 'they were'} kept.`);
    if (n('stayed')) out.push(erasedStayedWords(n('stayed')));
    if (n('activeKept')) out.push(`${n('activeKept')} erased address${n('activeKept') === 1 ? ' belongs' : 'es belong'} to an active member here — not left out.`);
    return out;
}

// ── Members (revision 1) ───────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The member rows a restore inserts (revision 1; design "backup.mjs"): restorableMembers first, with the Clerk id the
 * file holds — a row a member here holds by id, email or login goes as it is, so the insert skips it; then a row whose
 * login a member here holds is left out (already here: with its login cleared it would land as a second member); then
 * an erased person is left out; then each row lands inactive, with no login link, its profile 'Deactivated' (users.mjs's
 * first sign-in keeps such a row off), its team name re-paired from its team id where the org's list names it. Since
 * §0.436 its role is the file's when it is one of the app's, else a Sales Rep's; and one the file names as their own
 * manager has none (ownManagers: their ids) — the name beside it goes only where it is their own.
 * @param {Array} roster      this org's members: { id, name, email, clerkUserId }
 * @param {Array} rows        the file's users
 * @param {object} [opts]     { erased: Set of addresses, teamNames: Map(team id → name) | null }
 * @returns {{ rows, renamed, dropped, heldByLogin: number, erased: number, ownManagers: string[] }}
 */
export function membersLanding(roster, rows, { erased = new Set(), teamNames = null } = {}) {
    const own = restorableMembers(roster, rows);
    const logins = new Set((roster || []).map((u) => u && u.clerkUserId).filter(Boolean));
    const out = [], ownManagers = [];
    const filedName = new Map(own.renamed.map((m) => [m.id, m.from]));
    let heldByLogin = 0, erasedOut = 0;
    for (const r of own.rows) {
        if (isObj(r) && r.clerkUserId && logins.has(r.clerkUserId)) { heldByLogin++; continue; }
        if (isErased('users', r, erased)) { erasedOut++; continue; }
        if (!isObj(r)) { out.push(r); continue; }
        // A profile the file gives as JSON text is read back to its object, so it lands 'Deactivated' too — users.mjs's
        // first sign-in reads profile.status, and a string has none (it would link the row and switch it on). Any other
        // profile that is no object lands as the status alone.
        const read = isObj(r.profile) ? r.profile : profileOfText(r.profile);
        const self = !!r.id && read.managerId === r.id;
        if (self) ownManagers.push(r.id);
        const theirs = self && [r.name, filedName.get(r.id)].some((n) => n && nameKey(n) === nameKey(read.manager));
        const p = self ? { ...read, managerId: null, ...(theirs ? { manager: null } : {}) } : read;
        const paired = teamNames ? teamPaired({ teamId: p.teamId ?? null, team: r.team ?? null }, null, (id) => teamNames.get(id)) : null;
        out.push({ ...r, ...(paired ? { team: fitText(paired.team, 255) } : {}), ...(r.role === undefined ? {} : { role: isAppRole(r.role) ? r.role : 'User' }), clerkUserId: null, active: false, profile: { ...p, status: 'Deactivated' } });
    }
    return { rows: out, renamed: own.renamed, dropped: own.dropped, heldByLogin, erased: erasedOut, ownManagers };
}
export const ownManagersWords = (n) => (n === 1 ? '1 restored member was named as their own manager in the backup — that was cleared.'
    : `${n} restored members were each named as their own manager in the backup — each was cleared.`);

/** A restored member as its note and its audit row name them: with their role, unless a Sales Rep's (§0.436). */
export const memberBackShown = (u) => ({ name: u.name || u.email || u.id, role: u.role && u.role !== 'User' ? ` (${roleLabelOf(u.role)})` : '' });
export const membersOffWords = (rows) => {
    const n = rows.length;
    return `${n === 1 ? '1 member was' : `${n} members were`} restored inactive, with no sign-in — turn ${n === 1 ? 'them' : 'each'} on in Settings → Users if they should have access: ${rows.map(memberBackShown).map((m) => `"${m.name}"${m.role}`).join(', ')}.`;
};

// ── Why the database did not take a row (state §0.205; §0.436) ──────────────────────────────────────────────────────────
// The code rides the driver's error drizzle wraps (e.cause — @neondatabase/serverless sets it only on a 400, from the
// database's own answer) or the error itself. A code is five characters: a call timed out reading its answer carries the
// number 23 (a DOMException's own; state §0.435).
export const sqlStateOf = (e) => { const c = String(e?.cause?.code || e?.code || ''); return /^[0-9A-Z]{5}$/.test(c) ? c : ''; };
// A row is refused only when it held a value the driver cannot encode (a TypeError, thrown as the query is built) or the
// database refused it: a code of class 22 (a value of the wrong kind, too long, out of range), 23 (one required and missing),
// 54 (one too large) or 42 — the statement itself, such as a column the database lacks: every row of the table meets it, and
// it is the app's fault, not the file's (Jeff, 15 Dec, Q85: "A" — counted and named, no "try again"). Any other failure says
// nothing of the row and is counted not reached.
export const isRefusal = (e) => e instanceof TypeError || /^(22|23|42|54)/.test(sqlStateOf(e));
export const isAppFault = (e) => sqlStateOf(e).startsWith('42');
// No answer at all — no code, or one about the database's own state (a connection, its resources, an operator, a timeout).
export const isSilent = (e) => !(e instanceof TypeError) && /^($|08|53|57)/.test(sqlStateOf(e));
const CAUSES = Object.freeze({
    22001: 'a text is longer than its field takes', 22003: 'a number is out of range', 22021: 'a character that cannot be stored', '22P05': 'a character that cannot be stored',
    '22P02': 'a value is of the wrong kind', 22007: 'a date cannot be read', 22008: 'a date is out of range',
});
/** Why, in fixed words and never the driver's: they quote the value, a person's address among them. fieldOf: a column's name in the file. */
export function refusedCause(e, fieldOf = () => null) {
    const code = sqlStateOf(e);
    const field = code === '23502' ? fieldOf(e?.cause?.column ?? e?.column) : null;
    const why = code === '23502' ? (field ? `"${field}" is required and missing` : 'a required value is missing')
        : CAUSES[code] || (code.startsWith('54') ? 'a value is too large' : e instanceof TypeError ? 'a value is of the wrong kind' : 'the database refused it');
    return { code, why: code ? `${why} (${code})` : why };
}

// ── What a restore says of rows that did not land, or were here (state §0.205; §0.436) ───────────────────────────────────
const records = (n) => `${n} record${n === 1 ? '' : 's'}`;
/** first: { id, why } of the first row refused. */
export const refusedWords = (label, n, first) => `${label}: ${records(n)} could not be restored — ${n === 1 ? 'it has' : 'each has'} a value that cannot be stored, or lacks one that is required.${first ? ` First: ${first.id ? String(first.id).slice(0, 60) : 'one with no id'} — ${first.why}.` : ''}`;
export const appFaultWords = (label, n, code) => `${label}: ${records(n)} could not be restored — the app could not store ${n === 1 ? 'it' : 'them'}. The fault is the app's, not the file's (${code}).`;
export const alreadyWords = (n) => (n === 1
    ? '1 record in the file was already here — a record holds the same id, or a detail only one record may have, such as a number, an email or a login — and was left as it is.'
    : `${n} records in the file were already here — for each, a record holds the same id, or a detail only one record may have, such as a number, an email or a login — and were left as they are.`);
export const isAlreadyWords = (note) => / in the file (was|were) already here — /.test(note);
// The rows the database did not answer for, or did not take for a reason of its own. Only what is known is said: an insert
// that landed while its answer was lost wrote its row. Run again, a row written is already here and the rest are sent again.
export const unreachedWords = (n) => `${records(n)} may not have been written — the database did not answer, or did not take ${n === 1 ? 'it' : 'them'} for a reason of its own. Restore again: a record already here is left as it is.`;
// unsure: which of them are here could not be read, so none is said missing.
export const unsentWords = (n, why, unsure = false) => `${records(n)} ${unsure ? `${n === 1 ? 'was' : 'were'} not sent` : `${n === 1 ? 'is' : 'are'} not restored yet`} — ${why === 'time' ? 'the restore ran out of time' : 'the database stopped answering'}.${unsure ? ` ${n === 1 ? 'It' : 'Some'} may be here already.` : ''} Press Restore the rest: what is restored stays, and a record already here is left as it is.`;
// Two runs of one restore, said as one (state §0.436): what both restored; what the first said, less what the second tried again;
// the second's own. A count of what one run did stands beside the other's. `joins`: which notes a second run says again — those of the
// whole file, once; what names an erased person and was here, the first's, as the second finds the first's own rows; the emails kept
// for a cut address, the second's, which counts both; and the records already here, less those the runs before wrote.
const TRIED_AGAIN = /not restored|could not be restored|may not have been written|not sent/;
export const answersJoined = (first, then) => (!first ? then : { ...then,
    imported: first.imported + then.imported,
    errors: [...new Set([...(first.errors || []).map((e) => (e === LISTS_WAIT_WORDS && !(then.errors || []).includes(e) ? LISTS_WAITED_WORDS : e))
        .filter((e) => !TRIED_AGAIN.test(e) && e !== SCORES_WAIT_WORDS), ...(then.errors || [])])],
    ...notesJoined(first, then) });
function notesJoined(first, then) {
    const a = { ofFile: [], unread: [], already: 0, ...first.joins }, b = { ofFile: [], unread: [], stayed: [], already: 0, ...then.joins };
    const already = Math.max(a.already, b.already - first.imported);
    const unread = b.unread.length ? b.unread : a.unread;
    return { notes: [
        ...(first.notes || []).filter((n) => !isAlreadyWords(n) && !(b.unread.length && a.unread.includes(n))),
        ...(then.notes || []).filter((n) => !isAlreadyWords(n) && !b.stayed.includes(n) && !(b.ofFile.includes(n) && a.ofFile.includes(n))),
        ...(already > 0 ? [alreadyWords(already)] : []),
    ], joins: { already, ofFile: [...new Set([...a.ofFile, ...b.ofFile])], unread } };
}
export const LINKS_KEPT_WORDS = 'links: those naming a record that was not restored were kept — restore again, and they name it once it is here.';
export const LINKS_KEPT_FAULT_WORDS = 'links: those naming a record that was not restored were kept.';
export const LISTS_WAIT_WORDS = 'settings: not restored — so the teams, stages, pipelines, licence levels and other lists the restored records name were not checked.';
// Said once a later run no longer says the one above: it checks only the records it restored itself.
export const LISTS_WAITED_WORDS = 'lists: the records restored while the settings were missing were not checked against the teams, stages, pipelines, licence levels and other lists.';
// Every run scores all the org's deals, so a later run that says nothing has worked them out.
export const SCORES_WAIT_WORDS = 'deal scores: not worked out now — the nightly pass will.';

// ── What a restore says of values the org no longer has (revision 8) ───────────────────────────────────────────────────

export const datesFellBackWords = (n) => `${n} date${n === 1 ? '' : 's'} in the file could not be read — ${n === 1 ? 'it took its' : 'each took its'} field's default (the time of the restore, or none).`;
export const stagesOffWords = (n) => `${n} restored deal${n === 1 ? ' is' : 's are'} in a stage this organization no longer has — ${n === 1 ? 'it shows' : 'they show'} under that name until moved.`;
export const pipelinesOffWords = (n) => `${n} restored deal${n === 1 ? ' names' : 's name'} a pipeline this organization no longer has — ${n === 1 ? 'it counts' : 'each counts'} in the default pipeline until moved.`;
export const ownersOffWords = (n) => `${n} restored record${n === 1 ? '' : 's'} named an owner who is not a member of this organization — ${n === 1 ? 'it has' : 'each has'} no owner now. Give ${n === 1 ? 'it' : 'each'} one.`;
