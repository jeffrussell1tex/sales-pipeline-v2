// src/utils/leadImport.js — what the lead import makes of a file's rows (state §0.337, guide §18b168; "Found by §0.337's
// map" (1), (2)). Pure: the unit suite runs it.
//
// Each row is named by its row in the file — parseCsv's `row`, Excel's row number, counting a blank line — never by its
// place among the rows kept: a file with a blank line, or a row of empty cells, above a refused row named the wrong one
// ("Row 4" for the file's row 6). A duplicate email was skipped with nothing said, counted on a tile that also counted
// rows missing a name ("Skipped (dupes)"); each is named now, with its row and the email, and counted on its own.

import { addressCellRefusal, amountOfCell, cellRefusal } from './importCells.js';

export const LEAD_STATUSES = ['New', 'Contacted', 'Qualified', 'Working', 'Converted', 'Dead'];
export const LEAD_SOURCES  = ['Web Form', 'LinkedIn', 'Trade Show', 'Referral', 'CSV Import', 'Cold List', 'Email', 'Other'];

/** The rows of a parsed file under its header: each { cells, row }, a row of empty cells left out. */
export const leadRowsOf = (records) => (records || []).slice(1).filter((r) => r.cells.some((c) => c));

/**
 * The leads a file makes, and every row it leaves out, by its row in the file.
 * @param {{ cells: string[], row: number }[]} rows   leadRowsOf's
 * @param {Object} fieldMapping   field key → the column's index
 * @param {Object[]} existingLeads   the org's leads as the screen holds them
 * @returns {{ leads: Object[], added: number, missingName: string[], duplicates: string[], refused: string[], errors: string[] }}
 */
export function planLeadImport(rows, fieldMapping, existingLeads = []) {
    const known = new Set(existingLeads.map((l) => String(l.email || '').toLowerCase()).filter(Boolean));
    const firstRowOf = new Map();   // an email this file holds → the row that brings it in
    const leads = [];
    const missingName = [];
    const duplicates = [];
    const refused = [];   // a cell its column cannot hold, or no amount (state §0.420)
    const errors = [];   // every row left out, in the file's order
    (rows || []).forEach(({ cells, row }, i) => {
        const get = (key) => {
            const idx = fieldMapping[key];
            return idx !== undefined ? String(cells[idx] || '').trim() : '';
        };
        const firstName = get('firstName');
        const lastName = get('lastName');
        if (!firstName && !lastName) { const w = `Row ${row}: missing first and last name`; missingName.push(w); errors.push(w); return; }

        const mapped = Object.fromEntries(Object.keys(fieldMapping).map((k) => [k, get(k)]));
        const cellOf = cellRefusal('leads', mapped) || addressCellRefusal('leads', mapped);
        if (cellOf) { const w = `Row ${row}: ${cellOf.field} “${cellOf.value}” — ${cellOf.why}`; refused.push(w); errors.push(w); return; }

        const shown = get('email');
        const email = shown.toLowerCase();
        if (email && firstRowOf.has(email)) { const w = `Row ${row}: repeats row ${firstRowOf.get(email)}'s email (${shown})`; duplicates.push(w); errors.push(w); return; }
        if (email && known.has(email)) { const w = `Row ${row}: already a lead (${shown})`; duplicates.push(w); errors.push(w); return; }

        // A 0 is a 0 (state §0.409); blank or unreadable is 50, and so is a fraction below 1, which is no score.
        const cell = get('score');
        const rawScore = parseInt(cell);
        const cutToZero = rawScore === 0 && parseFloat(cell.replace(',', '.')) !== 0;
        const score = Number.isNaN(rawScore) || cutToZero ? 50 : Math.min(100, Math.max(0, rawScore));
        const estARR = amountOfCell(get('estimatedARR')).value ?? 0;
        const rawStatus = get('status');
        const status = LEAD_STATUSES.includes(rawStatus) ? rawStatus : 'New';
        const rawSource = get('source');
        const source = LEAD_SOURCES.includes(rawSource) ? rawSource : (rawSource || 'CSV Import');

        const id = 'lead_' + crypto.randomUUID() + '_' + i;
        leads.push({ id, firstName, lastName, company: get('company'), title: get('title'),
            email: shown, phone: get('phone'), source, status, score,
            estimatedARR: estARR, assignedTo: get('assignedTo'), notes: get('notes'),
            _row: row });   // its row in the file, never sent — the import's check names a refused row by it (state §0.369)
        if (email) firstRowOf.set(email, row);
    });
    return { leads, added: leads.length, missingName, duplicates, refused, errors };
}

const REFUSED_SHOWN = 200;   // as the other imports' refused rows
/** The rows left out as drawn: every refused one first — only its words say which cell to fix — then `most` of the others. */
export function leftOutLines({ refused = [], errors = [] }, most) {
    const lines = [...refused.slice(0, REFUSED_SHOWN), ...errors.filter((e) => !refused.includes(e)).slice(0, most)];
    return { lines, more: errors.length - lines.length };
}

/**
 * Text pasted into the lead import, read only on its button (state §0.337; "Found by §0.337's map" (37)): it was
 * parsed at each keystroke once it held a comma and a line break. '' when it may be read as CSV; else the words to say.
 */
export function pastedTextRefusal(text) {
    const t = String(text ?? '');
    if (!t.trim()) return 'Paste the CSV text first.';
    // Read by its header line (§0.337's review): a spreadsheet's copy holds tabs between its cells and may hold a comma
    // inside one ("Acme, Inc."), which a whole-text check let through to be split on that comma.
    const header = t.split(/\r?\n/).find((l) => l.trim()) || '';
    if (header.includes('\t') && !header.includes(',')) return 'This text is separated by tabs, as a spreadsheet copies it. Save the sheet as "CSV UTF-8 (Comma delimited)" and upload that file, or paste comma-separated text.';
    return '';
}
