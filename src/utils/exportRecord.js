// src/utils/exportRecord.js — an export the browser builds is recorded in the audit log before its file is saved (state
// §0.337, guide §18b168; Jeff, 7 Dec: "Log every export"). The tabs' Export (App.jsx exportToCSV), Settings → Users →
// Export and the Audit log's Export each ask this first, and save no file unless it answers ''. The row is the server's
// whole (netlify/functions/_exportAudit.mjs): this sends a kind, a format and a count of rows, nothing else.
//
// Anything but a 201 saves no file and is said — never a file whose record is not known, as Settings → Data's
// server-built export never hands one over before its row (§0.143). The words keep the house rule (§0.261,
// tests/unknown-save.test.mjs): only a 4xx in the server's own words says the record was refused; a thrown press or any
// other answer may have written it, and says so — pressed again, the export is recorded again (one row a press).

import { dbFetch } from './storage.js';
import { refusalWords, failureWords, heardRefusal } from './refusalWords.js';

/** The words a press says when the server refused the record in its own words — nothing written, the file not saved. */
export const notRecordedWords = (why) => `Not downloaded — the export could not be recorded in the audit log: ${why}`;
/** The words a press says when the answer proved nothing — the record may have been written, the file was not saved. */
export const maybeRecordedWords = (why) => `Not downloaded — the export may have been recorded in the audit log, but its answer did not say so: ${why}`;

/**
 * Record an export. '' when the server answered 201; else the words to say, the file not saved.
 * @param {{ kind: string, format: string, rows: number }} what
 */
export async function recordExport({ kind, format, rows }) {
    let res;
    try {
        res = await dbFetch('/.netlify/functions/audit-log?export=true', {
            method: 'POST',
            body: JSON.stringify({ kind, format, rows }),
        });
    } catch (e) {
        return maybeRecordedWords(failureWords(e));
    }
    if (res.status === 201) return '';
    // The ok check first (§0.243): an ok answer that is not the record's 201 proves nothing, its body unread.
    if (res.ok) return maybeRecordedWords(`The server returned ${res.status}.`);
    const body = await res.json().catch(() => null);
    return heardRefusal(res.status, body) ? notRecordedWords(refusalWords(res, body)) : maybeRecordedWords(refusalWords(res, body));
}
