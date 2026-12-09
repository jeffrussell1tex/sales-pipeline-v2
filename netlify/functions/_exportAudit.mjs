// _exportAudit.mjs — the audit row an export the browser builds writes before its file is saved (state §0.337, guide
// §18b168; OPEN_ITEMS §1 item 7.4, "Found by §0.337's map" (8); Jeff, 7 Dec: "Log every export"). Pure: the unit suite
// runs it.
//
// Settings → Data's export is built on the server and recorded there before its file leaves (export-runs.mjs,
// recordAuditAs 'export.run' — a throwing insert, since §0.342; a scheduled run's in _exportRun.mjs).
// Three exports are built in the browser from lists the screen already holds — the tabs' Export (Accounts, Contacts,
// the Pipeline, the forecast ledger), Settings → Users → Export and the Audit log's own Export — and logged nothing.
// Each now asks audit-log.mjs (POST ?export=true) to record it first, and saves no file when the record is refused.
//
// The row is the server's whole: the body names a kind, a format and a count of rows, each checked here, and the
// entry's action, type, name and detail are built from them — never a body's text (the client entries' name and
// detail are the body's, "Found by §0.336's map" (f); this one is not). Each kind is behind the gate of the screen
// that makes it, so a role that cannot draw a list cannot record an export of it either.

import { crmReadScope, isAppRole } from '../../src/utils/roles.js';

// kind → what the row names, the formats its screen offers, and who may make it.
//   crm      the CRM lists — every role that reads them (crmReadScope: a Technician reads none)
//   roles    a list of the roles the screen is drawn for
export const EXPORT_KINDS = Object.freeze({
    accounts: Object.freeze({ label: 'Accounts',        formats: Object.freeze(['CSV']),                   gate: 'crm' }),
    contacts: Object.freeze({ label: 'Contacts',        formats: Object.freeze(['CSV']),                   gate: 'crm' }),
    pipeline: Object.freeze({ label: 'Pipeline',        formats: Object.freeze(['CSV']),                   gate: Object.freeze(['Admin', 'Manager']) }),   // the Pipeline tab's Export, drawn for canSeeAll (§0.338)
    forecast: Object.freeze({ label: 'Forecast ledger', formats: Object.freeze(['CSV']),                   gate: Object.freeze(['Admin', 'Manager']) }),   // the Sales Manager tab
    users:    Object.freeze({ label: 'Users',           formats: Object.freeze(['CSV']),                   gate: Object.freeze(['Admin']) }),              // Settings, the Admin's
    audit:    Object.freeze({ label: 'Audit log',       formats: Object.freeze(['CSV', 'JSON', 'NDJSON']), gate: Object.freeze(['Admin', 'Manager']) }),   // the audit-log GET's own gate
});

// The most rows one record names: more than any list the app loads. A count past it is no export the screens make.
export const EXPORT_ROWS_MAX = 1000000;

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * The words a body is refused in, with the field — or null when it names one export the screens make.
 * @param {unknown} body  the parsed request body
 * @returns {{ error: string, field?: string } | null}
 */
export function exportRecordRefusal(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'An export record takes an object naming its kind, format and rows.' };
    const kind = body.kind;
    if (typeof kind !== 'string' || !has(EXPORT_KINDS, kind)) return { error: `No export of the app is named "${String(kind)}".`, field: 'kind' };
    const { formats } = EXPORT_KINDS[kind];
    if (typeof body.format !== 'string' || !formats.includes(body.format)) return { error: `The ${EXPORT_KINDS[kind].label} export is made as ${formats.join(', ')}.`, field: 'format' };
    const rows = body.rows;
    if (!Number.isInteger(rows) || rows < 0 || rows > EXPORT_ROWS_MAX) return { error: 'An export record names its rows as a whole number of at least 0.', field: 'rows' };
    for (const k of Object.keys(body)) {
        if (!['kind', 'format', 'rows'].includes(k)) return { error: `An export record names only its kind, format and rows, so a request may not name "${k}".`, field: k };
    }
    return null;
}

/** Whether a role may make this kind of export — the gate of the screen that makes it. */
export function mayExport(kind, role) {
    const gate = EXPORT_KINDS[kind]?.gate;
    if (!gate || !isAppRole(role)) return false;   // the allowlist first: a role no rule knows makes none
    if (gate === 'crm') return crmReadScope(role) !== 'none';
    return gate.includes(role);
}

/** The entry's own fields, built from a body exportRecordRefusal took: never a body's text. */
export function exportEntryOf({ kind, format, rows }) {
    const { label } = EXPORT_KINDS[kind];
    return {
        action:     'export.download',
        entityType: 'export',
        entityId:   kind,
        entityName: `${label} export`,
        detail:     `${label} · ${format} · ${rows} ${rows === 1 ? 'row' : 'rows'} · made in the browser`,
    };
}
