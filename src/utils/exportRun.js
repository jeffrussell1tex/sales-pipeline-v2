// exportRun.js — what an export run reads, leaves out, reaches and says (state §0.342; OPEN_ITEMS §1 item 7.4 part 4e;
// Jeff, 8 Dec: "Every export", "At most once", "Its recipients", "Skip the presser", "Accept all").
//
//   READ_PLAN / exportPlan   a scope's file: accounts as read; every other scope through the erasure rule every backup
//                            runs (erasedPlan, backupRestore.js), over the scope and the five person tables — an erased
//                            person and what is theirs left out, an address an active member holds kept; counts only
//                            what THIS file lost (the audit row's words, never on screen: "counted in the audit row")
//   exportRunnersOf          who a run reaches: its maker by the one guard, each recipient checked again now — an active
//                            Admin of this workspace with an address — the rest named by name, never an id; Run now's
//                            presser skipped ("Skip the presser")
//   outcomeOfSend / settleOf "At most once": a send is known not to have gone only when the mail service refused it (a
//                            4xx) or no call was made; anything else may have gone and is never sent again
//   exportRunName / exportFileName   the run's name (UTC) and its file's (the member's day)
//
// Pure: read by netlify/functions/_exportRun.mjs, export-runs.mjs and ExportDetail.jsx.
import {
    erasedPlan, erasedEmailsOf, activeAddressesOf, erasedUnreadOf, erasedUnreadWords, erasedPlanNotes,
} from './backupRestore.js';
import { EXPORT_SCOPES, RUN_FORMATS, EXPORT_RUN_STALE_MS, EXPORT_FILE_DAYS, makerOf, makerStanding, recipientStanding } from './exportSchedule.js';
import { fitWithTail, COLUMN_MAX } from './columnFit.js';
import { dayInZone } from './dateLocal.js';
import { isTimezone } from './reportDelivery.js';
import { instantOf } from './backupSchedule.js';

export const EXPORT_JOB_MAKER = 'export-job';   // export_runs.triggered_by of a slot's run (as _backupStore.mjs JOB_MAKER)
export const EXPORT_JOB_NAME = 'Export job';    // the audit row's actor
export const EXPORT_MAX_ATTEMPTS = 3;           // a slot is tried again only before its send mark (design C8)
export const MAIL_STATES = Object.freeze(['marked', 'sent', 'partial', 'unknown', 'refused']);
export const PERSON_TABLES = Object.freeze(['contacts', 'leads', 'users', 'technicians', 'customers']);
const DISPATCH_KEYS = new Set(['technicians', 'customers']);

/** What a run reads for each scope: its table, the five person tables and the org's erasures — accounts alone. */
export const READ_PLAN = Object.freeze(Object.fromEntries(EXPORT_SCOPES.map((s) => [s, Object.freeze(s === 'accounts'
    ? { tables: Object.freeze(['accounts']), erasures: false }
    : { tables: Object.freeze([...new Set([s, ...PERSON_TABLES])]), erasures: true })])));

// Run ids: Run now's is the screen's (`run_` + a UUID); a slot's is its hash (`xr_` + 24 hex, _exportRun.mjs).
export const RUN_NOW_ID_RE = /^run_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const SLOT_RUN_ID_RE = /^xr_[0-9a-f]{24}$/;
export const EXPORT_RUN_ID_RE = /^(?:run_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|xr_[0-9a-f]{24})$/;
export const EXPORT_FILE_NAME_RE = /^accelerep-export-[a-z]+-\d{4}-\d{2}-\d{2}\.(?:csv|json)$/;

/** Why a run failed, in fixed words — never an error's own text (as backupFailed's). */
export const FAILURE_WHY = Object.freeze({
    read: 'The records could not be read.',
    store: 'The file could not be stored.',
    record: 'The run could not be recorded.',
    dates: 'A date in the records could not be read.',
    setup: 'Its setup cannot run — edit the schedule.',
    deadline: 'It ran out of time — nothing was sent.',
});

// ── THE FILE ─────────────────────────────────────────────────────────────────

const sum = (rows) => (rows || []).reduce((n, [, k]) => n + k, 0);

/**
 * A scope's rows as its file holds them, from READ_PLAN's read.
 * @param {string} scope
 * @param {object} tables  { [table]: rows, dispatch: { technicians, customers }, erasures: dsr rows } — as READ_PLAN reads
 * @returns {{ rows: object[], counts: null | { people, records, fields, unread, activeKept, noAddress } }}
 * @throws when the scope is not one, or a table the plan reads is not a list — a read that failed is never "none"
 */
export function exportPlan(scope, tables) {
    const plan = Object.prototype.hasOwnProperty.call(READ_PLAN, scope) ? READ_PLAN[scope] : null;
    if (!plan) throw new Error(`exportPlan: no such scope (${String(scope).slice(0, 40)})`);
    const t = tables || {};
    const entities = {};
    for (const key of plan.tables) {
        const rows = DISPATCH_KEYS.has(key) ? t.dispatch?.[key] : t[key];
        if (!Array.isArray(rows)) throw new Error(`exportPlan: ${key} was not read`);
        if (DISPATCH_KEYS.has(key)) (entities.dispatch ||= {})[key] = rows;
        else entities[key] = rows;
    }
    if (!plan.erasures) return { rows: entities[scope], counts: null };
    if (!Array.isArray(t.erasures)) throw new Error('exportPlan: the erasures were not read');
    const out = erasedPlan(entities, erasedEmailsOf(t.erasures), { active: activeAddressesOf(entities.users) });
    const touched = out.touched;
    return {
        rows: out.entities[scope],
        counts: {
            people: (touched.people[scope] || []).length,
            records: (touched.records[scope] || []).length,
            fields: sum(touched.fields[scope]),
            unread: (touched.unread[scope] || []).length,
            activeKept: out.counts.activeKept,
            noAddress: erasedUnreadOf(t.erasures),
        },
    };
}

/** What a run's file left out, in words — its audit row's (erasedPlanNotes, and the erasures naming no address). */
export function erasedRunWords(counts) {
    if (!counts) return [];
    const words = erasedPlanNotes(counts);
    if (Number.isInteger(counts.noAddress) && counts.noAddress > 0) words.push(erasedUnreadWords(counts.noAddress));
    return words;
}

// ── WHO A RUN REACHES ────────────────────────────────────────────────────────

const nameOf = (m) => (m && typeof m.name === 'string' && m.name.trim()) || 'A member';

/**
 * @param {object[]} roster  this org's members: { id, clerkUserId, name, role, active, email }
 * @param {{ createdBy, recipientIds }} schedule
 * @param {{ presser?: string }} [opts]  Run now's presser, by app id — not mailed
 * @returns {{ maker: { ok, name, why }, to: { id, name, email }[], skipped: { id, name, why }[] }}
 */
export function exportRunnersOf(roster, schedule, { presser = null } = {}) {
    const maker = makerOf(roster, schedule?.createdBy);
    const why = makerStanding(maker, schedule?.createdBy);
    const to = [];
    const skipped = [];
    const ids = [...new Set((Array.isArray(schedule?.recipientIds) ? schedule.recipientIds : []).filter((x) => typeof x === 'string' && x))];
    for (const id of ids) {
        const m = (roster || []).find((r) => r && r.id === id) || null;
        if (!m) { skipped.push({ id, name: 'A member no longer here', why: 'not a member of this workspace' }); continue; }
        if (presser && id === presser) { skipped.push({ id, name: nameOf(m), why: 'pressed Run now' }); continue; }
        const standing = recipientStanding(m);
        if (standing) skipped.push({ id, name: nameOf(m), why: standing });
        else to.push({ id, name: nameOf(m), email: String(m.email).trim() });
    }
    return { maker: { ok: why === null, name: maker ? nameOf(maker) : null, why }, to, skipped };
}

/** The skipped, in a run's words: "not mailed: Bo Admin (pressed Run now); …" — none, null. */
export const skippedWords = (skipped) => (Array.isArray(skipped) && skipped.length
    ? `not mailed: ${skipped.map((s) => `${s.name} (${s.why})`).join('; ')}` : null);

// ── AT MOST ONCE ─────────────────────────────────────────────────────────────

/** A send's outcome: 'sent' (no error); 'refused' — known not sent; 'unknown' — it may have gone. */
export function outcomeOfSend(err) {
    if (!err) return 'sent';
    if (err.notSent === true) return 'refused';
    if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500) return 'refused';
    return 'unknown';
}

const OUTCOME_WHY = Object.freeze({ refused: 'the mail service refused it', notTried: 'not tried — out of time', unknown: 'no answer came back' });
const listed = (os) => os.map((o) => `${o.name} (${OUTCOME_WHY[o.outcome]})`).join('; ');

/**
 * A run's settle from its sends: { status: 'ok'|'failed', mailState, words } — partly sent is sent (Jeff: "Accept all");
 * an unknown send is "may have been", never sent again.
 * @param {{ name, outcome: 'sent'|'refused'|'unknown'|'notTried' }[]} outcomes
 */
export function settleOf(outcomes) {
    const os = Array.isArray(outcomes) ? outcomes : [];
    if (!os.length) return { status: 'failed', mailState: 'refused', words: 'Not sent: no Admin to email.' };
    const sent = os.filter((o) => o.outcome === 'sent');
    const unknown = os.filter((o) => o.outcome === 'unknown');
    const not = os.filter((o) => o.outcome === 'refused' || o.outcome === 'notTried');
    if (sent.length === os.length) return { status: 'ok', mailState: 'sent', words: null };
    const parts = [];
    if (sent.length) parts.push(`Sent to ${sent.map((o) => o.name).join(', ')}.`);
    if (sent.length && not.length) parts.push(`Not sent to ${listed(not)}.`);
    if (unknown.length) parts.push(`May have been sent to ${listed(unknown)}.`);
    if (!sent.length && unknown.length && not.length) parts.push(`Not sent to ${listed(not)}.`);
    if (sent.length || unknown.length) parts.push('Not sent again.');
    if (sent.length) return { status: 'ok', mailState: 'partial', words: parts.join(' ') };
    if (unknown.length) return { status: 'failed', mailState: 'unknown', words: parts.join(' ') };
    return { status: 'failed', mailState: 'refused', words: `Not sent to ${listed(not)}.` };
}

// ── NAMES ────────────────────────────────────────────────────────────────────

const p2 = (n) => String(n).padStart(2, '0');

/** A run's name: "<schedule> · [Run now · ]YYYY-MM-DD HH:MM UTC", cut to export_runs.name. null for an unreadable instant. */
export function exportRunName(scheduleName, at, trigger) {
    const t = instantOf(at);
    if (!t) return null;
    const tail = ` · ${trigger === 'runNow' ? 'Run now · ' : ''}${dayInZone(t, 'UTC')} ${p2(t.getUTCHours())}:${p2(t.getUTCMinutes())} UTC`;
    return fitWithTail(String(scheduleName ?? '').trim() || 'Export', tail, COLUMN_MAX['export_runs.name']);
}

/** A file's download name in the member's day: accelerep-export-<scope>-YYYY-MM-DD.<csv|json>. null when unreadable. */
export function exportFileName(scope, format, createdAt, zone) {
    const t = instantOf(createdAt);
    const f = typeof format === 'string' ? format.toUpperCase() : null;
    if (!t || !isTimezone(zone) || !EXPORT_SCOPES.includes(scope) || !RUN_FORMATS.includes(f)) return null;
    const name = `accelerep-export-${scope}-${dayInZone(t, zone)}.${f.toLowerCase()}`;
    return EXPORT_FILE_NAME_RE.test(name) ? name : null;
}

// ── A RUN ON THE SCREEN (Settings → Data → Export, Recent activity) ──────────

const namesOf = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : []);

/** Which kind of run a row is: 'slot' (the job's, at its time), 'runNow' (an Admin's press of a schedule) or 'adhoc'. */
export function runKindOf(r) {
    if (!r) return null;
    if (r.triggeredBy === EXPORT_JOB_MAKER) return 'slot';
    return r.scheduleId ? 'runNow' : 'adhoc';
}

/**
 * A run's status in words: { label, tone: 'ok'|'info'|'warn'|'danger', words }. A run still "running" past
 * EXPORT_RUN_STALE_MS is "Not finished" — never "Running…" forever; a send that may have gone is said as maybe.
 * @param {object} r     a run as export-runs.mjs answers it
 * @param {Date|string} now
 */
export function runStatusOf(r, now) {
    const row = r || {};
    const state = (label, tone, words = null) => ({ label, tone, words });
    if (row.status === 'running') {
        const at = instantOf(row.createdAt);
        const t = instantOf(now);
        if (at && t && t.getTime() - at.getTime() > EXPORT_RUN_STALE_MS) {
            return state('Not finished', 'warn', 'It stopped before it finished — the export job settles it on its next pass.');
        }
        return state('Running…', 'info');
    }
    if (runKindOf(row) === 'adhoc') return row.status === 'failed' ? state('Failed', 'danger', row.errorMsg || null) : state('Done', 'ok');
    if (row.status === 'failed') {
        return row.mailState === 'unknown' ? state('May have been sent', 'warn', row.errorMsg || null) : state('Failed', 'danger', row.errorMsg || null);
    }
    if (row.mailState === 'partial') {
        const missed = namesOf(row.missedNames);
        const unsure = namesOf(row.unsureNames);
        return state(missed.length ? `Sent — not to ${missed.join(', ')}` : unsure.length ? `Sent — may have reached ${unsure.join(', ')}` : 'Sent — not to everyone', 'warn', row.errorMsg || null);
    }
    // A Run now whose presser was its only recipient emailed no one ("Skip the presser"): never a green Sent (review #12).
    if (Array.isArray(row.sentNames) && !row.sentNames.length) return state('Done — no one emailed', 'info', row.errorMsg || null);
    return state('Sent', 'ok', row.errorMsg || null);
}

/** A run's file on the screen: { label, download } — download only while the server says it holds one. */
export function runFileOf(r) {
    const row = r || {};
    // An ad-hoc file was handed over only by a run that finished (review #11).
    if (runKindOf(row) === 'adhoc') return { label: row.status === 'ok' ? 'Handed over' : '—', download: false };
    if (row.hasFile === true) return { label: 'Download', download: true };
    if (row.fileGone === true) return { label: `Deleted ${EXPORT_FILE_DAYS} days after its run`, download: false };
    return { label: '—', download: false };
}
