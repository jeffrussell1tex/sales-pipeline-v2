// _audit.mjs — what a deleted record leaves behind, and what a save says it changed (state §0.416, at the end).
//
// WHY THIS EXISTS
// ---------------
// Every entity's DELETE branch had the same shape: `clear=true` was Admin-gated
// AND audited, while the per-id delete beneath it was neither. Six endpoints,
// six single-record deletes, zero audit records. A deal, account, lead, contact,
// task or activity could be removed and leave no trace whatsoever.
//
// A hard delete destroys the audit trail's subject, so the audit record has to
// carry enough to reconstruct what was lost. `entityId` alone is useless once the
// row is gone — nothing can resolve it back to a name.
//
// Pure, no database: the endpoints all import db/index.js (TypeScript) and
// load only under `tsx`, outside the gates. Same reasoning as _bulk.mjs.
import { isDeepStrictEqual } from 'node:util';
import { roleLabelOf } from '../../src/utils/roles.js';
import { OWNER_NAME_KEYS } from '../../src/utils/recordOwner.js';

// Fields worth preserving per entity, in the order they read best. Deliberately
// short — this is a description for a human reading an audit log, not a backup.
const SNAPSHOT_FIELDS = {
    opportunity: ['account', 'stage', 'arr', 'salesRep', 'forecastedCloseDate'],
    account:     ['verticalMarket', 'city', 'state', 'accountOwner', 'phone'],
    lead:        ['company', 'status', 'email', 'assignedTo'],
    contact:     ['company', 'title', 'email', 'phone'],
    task:        ['status', 'dueDate', 'assignedTo', 'relatedTo'],
    activity:    ['type', 'date', 'relatedTo', 'createdBy'],
};

// The human-readable name of a row, per entity.
const NAME_FIELDS = {
    opportunity: ['opportunityName', 'account'],
    account:     ['name'],
    task:        ['title'],
    activity:    ['subject', 'type'],
    dispatch_block: ['title', 'blockType'],
};

export function entityName(entityType, row) {
    if (!row) return '(unknown)';
    const keys = NAME_FIELDS[entityType] || ['name'];
    // A lead is a person too (state §0.416): it read a `name` no lead has, then the company — two leads of one company, one name.
    if (['contact', 'lead', 'dispatch_technician'].includes(entityType)) {
        const full = [row.firstName, row.lastName].filter(Boolean).join(' ').trim();
        return full || (entityType === 'lead' && row.company) || row.email || '(unnamed)';
    }
    for (const k of keys) {
        const v = row[k];
        if (v !== null && v !== undefined && String(v).trim() !== '') return String(v);
    }
    return '(unnamed)';
}

/**
 * A one-line reconstruction of the deleted row.
 *
 * Values are truncated and the whole string is capped, because an audit `detail`
 * column is not a place to put a 4,000-character notes field. Empty fields are
 * omitted rather than rendered as "notes: null", which would bury the fields that
 * do carry information.
 */
export function deletionSnapshot(entityType, row) {
    if (!row) return 'no row data captured';
    const fields = SNAPSHOT_FIELDS[entityType] || [];
    const parts = [];
    for (const k of fields) {
        const v = row[k];
        if (v === null || v === undefined || String(v).trim() === '') continue;
        parts.push(`${k}=${String(v).slice(0, 60)}`);
    }
    // No outer cap. Each value is already truncated at 60 characters and there
    // are at most five snapshot fields, so a total cap could never fire — the
    // mutation harness proved it by surviving its removal. A clause that cannot
    // fire is worse than none (0A0000.3).
    return parts.length ? parts.join(' · ') : 'no populated fields';
}

/**
 * The full audit payload for a single-record delete, ready for writeAudit().
 * Built here rather than inline at six call sites so the shape cannot drift.
 */
export function deletionAudit(entityType, row, { userId = null, byRole = null } = {}) {
    const name = entityName(entityType, row);
    const who = byRole ? ` by ${byRole}` : '';
    return {
        action:     `${entityType}.deleted`,
        entityType,
        entityId:   row?.id ?? 'unknown',
        entityName: name,
        detail:     `Deleted${who}: ${name} \u2014 ${deletionSnapshot(entityType, row)}`,
        userId,
    };
}

// ── What a save changed (state §0.416, the batch plan's step 68) ─────────────
// One row per save that changed something, written by the server beside the write: the browser's own row was sent after the
// answer, so a closed tab lost it, and it never said what changed. It names the fields, never their values — a phone number or a
// note's words are not the log's to keep. A stage, a status and an owner are said from → to.

// The server's own columns: they follow a change, they are not one.
const SILENT = new Set(['id', 'orgId', 'createdAt', 'updatedAt', 'createdBy', 'comments', 'stageHistory', 'closeDateHistory', 'stageChangedDate',
    'leadScoreFit', 'leadScoreEngagement', 'leadScoreBucket', 'scoreBreakdown', 'scoreUpdatedAt', 'aiScore', 'dealScore', 'firstTouchDate', 'convertedAt']);
// Two columns that are one field on the screen, or a column whose name is no word.
const SAME_FIELD = {
    opportunity: { accountId: 'account', contactIds: 'contacts', arr: 'ARR' },
    account:     { parentAccountId: 'parent account', accountTier: 'level' },
    contact:     { accountId: 'company' },
    lead:        { estimatedARR: 'estimated ARR' },
    task:        { completed: 'status', contactIds: 'contacts', contactId: 'contacts' },
    activity:    { contactIds: 'contacts', contactId: 'contacts' },
};
const FROM_TO = { opportunity: 'stage', lead: 'status', task: 'status', dispatch_technician: 'status' };
// What a new record is told apart by, beside its name.
const CREATED_WITH = { opportunity: ['account', 'stage'], account: ['industry'], contact: ['company'], lead: ['company', 'source'], task: ['type'] };

const blank = (v) => v === null || v === undefined || v === '' || v === false || (Array.isArray(v) && !v.length);
const same = (a, b) => (blank(a) && blank(b)) || JSON.stringify(a) === JSON.stringify(b) || isDeepStrictEqual(a, b);   // jsonb keeps its own order of keys (state §0.445)
const shown = (v) => (blank(v) ? 'none' : [...String(v)].slice(0, 60).join(''));
// A column as a person reads it: verticalMarket -> "vertical market", opportunityId -> "opportunity".
const worded = (entityType, k) => (k === 'ownerId' || k === OWNER_NAME_KEYS[entityType] ? 'owner'
    : SAME_FIELD[entityType]?.[k] || k.replace(/Id$/, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase());

/**
 * The row of one save, or null when nothing the request named changed. `before` and `after` are both rows as the database
 * returned them. `keys`: what the request named — one the stored row does not differ on is never said, a made-up one included.
 * `skip`: a field another row of this save already tells. `more`: words of the endpoint's own ("2 deals moved up").
 */
export function updateAudit(entityType, before, after, { keys = [], skip = [], more = [], role = null, userId = null } = {}) {
    const fields = new Set();
    for (const k of new Set(keys)) {
        if (SILENT.has(k) || skip.includes(k) || same(before?.[k], after?.[k])) continue;
        if (entityType === 'task' && k === 'completedDate' && before?.completed !== after?.completed) continue;   // the day of a status move just said
        fields.add(worded(entityType, k));
    }
    const said = [];
    const fromTo = (word, key) => {
        if (key && fields.delete(word)) said.push(same(before?.[key], after?.[key]) ? word : `${word} ${shown(before?.[key])} → ${shown(after?.[key])}`);
    };
    fromTo(FROM_TO[entityType], FROM_TO[entityType]);
    fromTo('owner', OWNER_NAME_KEYS[entityType]);
    if (fields.size) said.push([...fields].join(', '));
    said.push(...more.filter(Boolean));
    if (!said.length) return null;
    return {
        action: `${entityType}.updated`, entityType, entityId: after.id, entityName: entityName(entityType, after),
        detail: `Updated by ${roleLabelOf(role)}: ${said.join(' · ')}`, userId,
    };
}

/** The row of a new record, or of one a delete's Undo put back. */
export function createAudit(entityType, row, { restored = false, role = null, userId = null } = {}) {
    const beside = (CREATED_WITH[entityType] || []).map((k) => row[k]).filter((v) => !blank(v)).map(shown);
    return {
        action: `${entityType}.${restored ? 'restored' : 'created'}`, entityType, entityId: row.id, entityName: entityName(entityType, row),
        detail: restored ? `Put back by ${roleLabelOf(role)} (Undo of a delete)` : `Created by ${roleLabelOf(role)}${beside.length ? `: ${beside.join(' · ')}` : ''}`,
        userId,
    };
}

/**
 * One row for an import's request, or null when no row of it landed — or, for an Overwrite, when it filled only columns that have
 * rows of their own. `keys`: columns the request both named and wrote, never a body's own words.
 */
export function bulkAudit(entityType, { created = 0, updated = 0, asked, keys = [], skip = [], role = null, userId = null }) {
    const n = created || updated;
    const fields = [...new Set([...keys].filter((k) => !SILENT.has(k) && !skip.includes(k)).map((k) => worded(entityType, k)))];
    if (!n || (!created && !fields.length)) return null;
    return {
        action: `${entityType}.${created ? 'created' : 'updated'}_bulk`, entityType, entityId: 'BATCH', entityName: `${n} of ${asked} rows`,
        detail: `${created ? 'Created' : 'Updated'} by ${roleLabelOf(role)} in one import: ${n} of ${asked} rows${created ? '' : ` · filled ${fields.join(', ')}`}`, userId,
    };
}
