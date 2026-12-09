// src/utils/sendOutcome.js — a send's outcome, at most once (state §0.342; a module of its own since §0.343 — Jeff,
// 8 Dec: "Small send-outcome module"). Import-free: the rules engine reads it without the export runs' modules.
// Read by src/utils/exportRun.js (re-exported there, its callers unchanged) and netlify/functions/dispatch-automations.mjs.

/** A send's outcome: 'sent' (no error); 'refused' — known not sent; 'unknown' — it may have gone. */
export function outcomeOfSend(err) {
    if (!err) return 'sent';
    if (err.notSent === true) return 'refused';
    if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500) return 'refused';
    return 'unknown';
}
