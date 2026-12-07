// One rule for every CSV the app writes and reads (state §0.332; guide §18b164; OPEN_ITEMS "Left by §0.329" (g)).
// A spreadsheet reads a cell that starts with =, +, -, or @ — behind a space, a tab or a carriage return too, which a
// spreadsheet that trims sets aside — as a formula: "=HYPERLINK(…)" typed into the web form was a live link in the
// Admin's copy of the leads export. So such a cell is
// written with a leading apostrophe, which the spreadsheet shows as text; a number alone ("-500", "+5", "3.25") is
// written as it is, so an amount stays a number (Jeff, 4 Dec: "Leave plain numbers") — but a signed one in a row's
// first cell, which starts its line (§0.333, below; Jeff, 6 Dec: "Guard signed first cell"). Every importer reads a cell
// through cellOf, which trims it and takes that apostrophe off again (Jeff, 4 Dec: "Strip it on import"), so an
// export imports back as it was, trimmed as every imported cell is. Excel splits a .csv on its system list separator —
// a ; in much of continental Europe — so there the text after a ; inside a cell is a cell of its own, and a line break
// inside a quoted cell ends its record (read in code): a formula's start after a ;, a CR or an LF inside a cell is
// guarded too, behind an apostrophe put right after that mark, a number included, and taken off on import (§0.333;
// Jeff, 4 Dec: "Apostrophe after semicolons (Recommended)"). Never a copy of the cell rule, the quoting or a CSV parser
// in another file (THE GUARD, tests/csv-cells.test.mjs).

const FORMULA_START = /^[=+\-@]/;
const PLAIN_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;

/**
 * Whether a spreadsheet would read this text as a formula: once the whitespace around it is set aside (" =1", a tab
 * or a carriage return before "=1"), it starts with =, +, - or @ and is not a number alone. A tab before plain text
 * is plain text (§0.332's second review: the writer and this answer alike).
 */
export const readsAsFormula = (text) => {
    const core = String(text).trim();
    return FORMULA_START.test(core) && !PLAIN_NUMBER.test(core);
};

// The one question the writer and the reader both ask, of the same text: is the cell a formula once its own
// surrounding whitespace and its own leading apostrophes are set aside? So " =1" is guarded, "-5 " stays a number,
// "'=x" typed as such is written "''=x" and reads back "'=x" — and the reader, which trims, never answers otherwise
// than the writer did (§0.332's review: "-5 " was guarded on the way out and kept its apostrophe on the way in).
const guarded = (text) => readsAsFormula(text.replace(/^[\s']+/, ''));

// A row's first cell starts its line, and a ;-splitting Excel starts a field there that runs on across the commas into
// the next cell — so a signed number alone is guarded there too: "-1" then "5+cmd|…" is one field "-1,5+cmd|…", a
// formula (§0.333's review; Jeff, 6 Dec: "Guard signed first cell (Recommended)"). Every other cell keeps "Leave plain
// numbers": it starts after a comma, inside that Excel's field.
const guardedAt = (text, startsLine) => (startsLine ? FORMULA_START.test(text.replace(/^[\s']+/, '').trim()) : guarded(text));

// Inside a cell, a ;, a CR or an LF followed by =, +, - or @ — past whitespace other than a CR or an LF, apostrophes
// and double quotes (a ;-splitting Excel reads `""=1` after a ; as an empty quoted start and then the formula: §0.333's
// review), never past another of those marks (§0.333). The writer puts an apostrophe right after the mark; the reader
// takes one off by the same question, so a CRLF is guarded after its LF, never between the two, and an apostrophe of
// the member's own is kept.
const BREAK_BEFORE_FORMULA = /([;\r\n])(?=(?:[^\S\r\n]|['"])*[=+\-@])/g;
const GUARD_AFTER_BREAK = /([;\r\n])'(?=(?:[^\S\r\n]|['"])*[=+\-@])/g;

/** A value as a cell's text: nothing is empty, a date its ISO instant, an object or list its JSON, else as written. */
export function cellText(value) {
    if (value === null || value === undefined) return '';
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString();
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
}

/**
 * One CSV cell: a formula's start guarded by an apostrophe — at its start and after a ;, CR or LF in it, and a signed
 * number alone too when the cell starts its row (`startsLine`) — then quoted when it holds a quote, a comma or a line
 * break.
 */
export function csvCell(value, startsLine = false) {
    const text = cellText(value).replace(BREAK_BEFORE_FORMULA, "$1'");
    const shown = guardedAt(text, startsLine) ? `'${text}` : text;
    return /[",\r\n]/.test(shown) ? `"${shown.replace(/"/g, '""')}"` : shown;
}

/** A row of cells, comma-separated, its first cell starting the line. */
export const csvRow = (cells) => cells.map((c, i) => csvCell(c, i === 0)).join(',');

/** A whole file: its header row, then its rows, each line ended CRLF as the spreadsheets write it. */
export const csvText = (headers, rows) => [headers, ...rows].map(csvRow).join('\r\n');

/**
 * The byte-order mark every CSV file the app makes starts with (§0.337; Jeff, 7 Dec: "Every CSV file"): Excel opens a
 * UTF-8 file without one in the system code page, so "José" reads "JosÃ©". Built by its code, never typed: the
 * character itself is invisible in source. A JSON file never takes one (RFC 8259).
 */
export const BYTE_ORDER_MARK = String.fromCharCode(0xFEFF);

/** A CSV FILE: the mark, then the text (csvText). Every writer that hands a member a .csv builds it by this. */
export const csvFile = (headers, rows) => BYTE_ORDER_MARK + csvText(headers, rows);

/**
 * A file's bytes read as UTF-8, or null when they are not UTF-8 (§0.337; Jeff, 7 Dec: "Refuse in words"). A lenient
 * read puts U+FFFD where a byte is no UTF-8 — a file Excel saved in Windows' code page turned "José" into "Jos" and
 * that mark, said nowhere. Decided by the bytes, never by the text (§0.337's review): a real UTF-8 file may hold U+FFFD
 * itself — the app's own export of a name an earlier import already lost — and reads as it is. A leading byte-order
 * mark is taken off by the decoder. Every importer reads its file by readCsvFile and says NOT_UTF8 for null.
 */
export function utf8TextOf(bytes) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; }
}
export const readCsvFile = async (file) => utf8TextOf(await file.arrayBuffer());
export const NOT_UTF8 ='This file is not UTF-8, so its accented letters would be lost. In Excel, choose Save As → "CSV UTF-8 (Comma delimited)" and import that file. Nothing was imported.';

/**
 * A cell as read from a file: each apostrophe csvCell put before a formula's start taken off — after a ;, CR or LF
 * first, before the trim (a trim first would take a leading line break off and leave its guard, "\n'-5"), then at its
 * start, by the writer's question for a cell starting its row or not (`startsLine`) — and trimmed.
 */
export function cellOf(raw, startsLine = false) {
    const text = String(raw ?? '').replace(GUARD_AFTER_BREAK, '$1').trim();
    return text.startsWith("'") && guardedAt(text.slice(1), startsLine) ? text.slice(1).trim() : text;
}

/**
 * A CSV file's records: each { cells, row } — its cells read by cellOf, the first as starting its row, `row` its place
 * in the file counting a blank record (Excel's row number, so a refusal names the row to fix). A cell whose first mark (after whitespace) is a
 * quote is quoted: it may hold commas, line breaks and a doubled quote (one quote); a quote anywhere else is the
 * character itself, as a spreadsheet reads it (a stray O"Neil never swallows the rows after it), and so is a cell's
 * opening quote that never closes — read again from it as the character, never the rest of the file one cell
 * (§0.332's second review: "Acme with no closing quote took every later row). A record ends at a line break outside
 * quotes — LF, CRLF or a lone CR (a Mac CSV). A blank record is left out.
 */
export function parseCsv(text) {
    // One leading byte-order mark is no cell's (§0.337): the decoders drop it, and a pasted or hand-built text that
    // keeps one never names its first header with it — said here, not left to JS counting U+FEFF as whitespace.
    const whole = String(text ?? '');
    const src = whole.startsWith(BYTE_ORDER_MARK) ? whole.slice(1) : whole;
    const records = [];
    let cells = [];
    let cell = '';
    let raw = '';
    let quoted = false;
    let filled = false;         // the cell holds more than whitespace — kept as it grows, never by a trim of it (linear)
    let opened = null;          // where the open quote stood, and the cell and record text as they were then
    const literal = new Set();  // quotes found never to close: each the character itself
    const add = (ch) => { cell += ch; if (!filled && /\S/.test(ch)) filled = true; };
    const next = () => { cells.push(cell); cell = ''; filled = false; };
    const end = () => { next(); records.push({ cells, raw }); cells = []; raw = ''; };
    for (let i = 0; i < src.length; i++) {
        const ch = src[i];
        if (quoted) {
            if (ch === '"' && src[i + 1] === '"') { add('"'); raw += '""'; i++; }
            else if (ch === '"') { quoted = false; raw += ch; }
            else { add(ch); raw += ch; }
        } else if (ch === '"' && !filled && !literal.has(i)) { quoted = true; opened = { at: i, cell, raw }; raw += ch; }
        else if (ch === ',') { next(); raw += ch; }
        else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; end(); }
        else { add(ch); raw += ch; }
        if (quoted && i >= src.length - 1) {
            // The file ended inside quotes: that quote opened nothing. Back to it, the cell and record text as they
            // were, and on — inside quotes no cell ends, so the record's earlier cells stand; the quote, read again as
            // a character, marks the cell filled.
            literal.add(opened.at);
            ({ cell, raw } = opened);
            quoted = false;
            i = opened.at - 1;
        }
    }
    if (raw) end();
    return records
        .map((r, i) => ({ cells: r.cells.map((c, k) => cellOf(c, k === 0)), row: i + 1, blank: !r.raw.trim() }))
        .filter((r) => !r.blank)
        .map(({ cells: c, row }) => ({ cells: c, row }));
}
