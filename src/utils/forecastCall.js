// forecastCall.js — a rep's forecast call (Commit, Best case) for ONE fiscal quarter.
//
// WHY THIS IS ITS OWN MODULE
// --------------------------
// The Forecast ledger's Commit cell wrote `rep.commit` through updateRepField →
// users PUT, and users.mjs sanitize() carried neither `commit` nor `bestCase` in
// a column or in the profile blob, so a typed commit was 0 again on refresh
// (state §0.80, handoff item 18). One number per rep was the wrong shape anyway:
// a commit is a quarter's call, so a figure typed in Q4 FY2026 must not still
// read as the commit in Q1 FY2027 — it is keyed by quarter here and never resets
// by accident, only by the calendar.
//
// Storage: users.profile.forecastCalls = { '2026-Q4': { commit: 120000, bestCase: 180000 }, … }
// keyed by quarters.js's quarter key (`${fiscalYear}-Q${q}`). Pure and
// dependency-free: users.mjs validates an incoming blob with cleanForecastCalls
// and the tab reads and writes through the same helpers, so one function decides
// the shape on both sides (the _stage.mjs / stageClock.js arrangement).

export const QUARTER_KEY_RE = /^\d{4}-Q[1-4]$/;

// A money figure or null. Blank means "no call"; a negative or unreadable value
// is refused rather than stored as 0, so a bad payload cannot look like a call.
const money = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = typeof v === 'number' ? v : parseFloat(v);
    return Number.isFinite(n) && n >= 0 ? n : null;
};

/**
 * Validate a stored or incoming forecastCalls blob. Malformed quarter keys, and
 * negative or non-numeric figures, are dropped; a quarter left with no figure is
 * dropped; an empty result is null (the column's "never called" value).
 */
export function cleanForecastCalls(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
    const out = {};
    for (const [key, call] of Object.entries(input)) {
        if (!QUARTER_KEY_RE.test(key) || !call || typeof call !== 'object' || Array.isArray(call)) continue;
        const commit = money(call.commit), bestCase = money(call.bestCase);
        if (commit === null && bestCase === null) continue;
        out[key] = {};
        if (commit !== null) out[key].commit = commit;
        if (bestCase !== null) out[key].bestCase = bestCase;
    }
    return Object.keys(out).length ? out : null;
}

/** The call for one quarter: { commit, bestCase }, each a number, or null when never set. */
export function forecastCallOf(rep, quarterKey) {
    const calls = cleanForecastCalls(rep?.forecastCalls);
    const c = calls?.[quarterKey] || {};
    return { commit: c.commit ?? null, bestCase: c.bestCase ?? null };
}

/**
 * A new forecastCalls blob with `patch` ({ commit?, bestCase? }) applied to ONE
 * quarter; every other quarter is carried through untouched. A blank figure in
 * the patch clears that figure; a quarter left empty is removed; an empty blob
 * is null. Throws on a malformed key — a caller that has no quarter has no
 * business writing a call.
 */
export function withForecastCall(rep, quarterKey, patch) {
    if (!QUARTER_KEY_RE.test(String(quarterKey || ''))) throw new Error(`forecastCall: bad quarter key ${quarterKey}`);
    const calls = cleanForecastCalls(rep?.forecastCalls) || {};
    const next = { ...(calls[quarterKey] || {}) };
    for (const k of ['commit', 'bestCase']) {
        if (!patch || !(k in patch)) continue;
        const v = money(patch[k]);
        if (v === null) delete next[k]; else next[k] = v;
    }
    const out = { ...calls };
    if (Object.keys(next).length) out[quarterKey] = next; else delete out[quarterKey];
    return Object.keys(out).length ? out : null;
}

/**
 * Commit for the quarter — one figure on Home and Sales Manager (state §0.370; Jeff, 19 Dec: "One figure on both"): the
 * call typed for the rep, else what their deals say — closed this quarter plus the open commit deals closing in it —
 * flagged as an estimate. It is the whole quarter's total, wins included. An unset Commit read $0 on Sales Manager while
 * Home showed the rep's commit deals. A typed 0 is a call.
 */
export function commitOf(rep, quarterKey, closedArr, openCommitArr) {
    const { commit } = forecastCallOf(rep, quarterKey);
    if (commit !== null) return { value: commit, estimated: false };
    return { value: closedArr + openCommitArr, estimated: true };
}

/** The open deals handed in that count as commit (`laneOf`, stages.js laneReader) and close within the period. */
export const openCommitArr = (deals, laneOf, period) => deals.reduce((s, o) => {
    const day = o.forecastedCloseDate || o.closeDate || '';
    return laneOf(o) === 'commit' && day >= period.from && day <= period.to ? s + (parseFloat(o.arr) || 0) : s;
}, 0);

/**
 * Best case for the quarter: the rep's own figure when they have set one, else
 * the ledger's long-standing estimate of 60% of open pipeline — flagged, so the
 * cell and the export can say which it is. A typed 0 is a call, not an estimate.
 * The estimate is never below `floor` — the higher of Commit and the quarter's wins, which the pipeline no longer holds (§0.370).
 */
export function bestCaseOf(rep, quarterKey, pipelineArr, floor = 0) {
    const { bestCase } = forecastCallOf(rep, quarterKey);
    if (bestCase !== null) return { value: bestCase, estimated: false };
    return { value: Math.max((parseFloat(pipelineArr) || 0) * 0.6, floor), estimated: true };
}

// ── The one-figure save (state §0.315) ───────────────────────────────────────
// A call is saved one figure at a time: PUT /users?forecast=true, { id, quarter, commit?, bestCase? } — the server
// merges the figures it names into the stored calls (users.mjs), as ?quotas=true merges one year (OPEN_ITEMS §4.6; the
// profile batch's Q3, Jeff, 26 Oct: "Steps A and B"). The tab sent the rep's whole calls map from its copy, so one
// Manager's call put back another's quarter, or this quarter's other figure.

export const FORECAST_FIGURES = Object.freeze(['commit', 'bestCase']);
export const FORECAST_WORDS = Object.freeze({
    quarter: 'Name the quarter this call is for.',
    none: 'Name the figure to save — Commit or Best case.',
    figure: 'A forecast figure is a number of 0 or more, or blank to clear it.',
});
const FIGURE_LABEL = { commit: 'Commit', bestCase: 'Best case' };
// A figure sent as text is a decimal number, as the cell's number box gives it ("2500.5", "1e5") — never hex ("0x10"),
// "Infinity" or a number with words after it.
const DECIMAL_RE = /^\s*(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/;

/**
 * A one-figure save's request, read: { quarter, figures } — each figure the body names, a number of 0 or more, or null
 * to clear it ('' or null) — else { error, field }. A figure is refused, never read as a clear: a negative, a text that
 * is not wholly a number ("12abc"), true, an object — so a bad request cannot look like a cleared call.
 */
export function forecastCallRequest(body) {
    const quarter = body?.quarter;
    if (typeof quarter !== 'string' || !QUARTER_KEY_RE.test(quarter)) return { error: FORECAST_WORDS.quarter, field: 'quarter' };
    const named = FORECAST_FIGURES.filter((k) => Object.prototype.hasOwnProperty.call(body, k));
    if (!named.length) return { error: FORECAST_WORDS.none };   // no field: neither figure is the one at fault
    const figures = {};
    for (const k of named) {
        const v = body[k];
        if (v === null || v === '') { figures[k] = null; continue; }
        const n = typeof v === 'number' ? v : typeof v === 'string' && DECIMAL_RE.test(v) ? Number(v) : NaN;
        if (!Number.isFinite(n) || n < 0) return { error: FORECAST_WORDS.figure, field: k };
        figures[k] = n;
    }
    return { quarter, figures };
}

/**
 * What a Commit or Best case cell saves when it loses focus: the text typed, or undefined for nothing — when it is the
 * figure the cell opened with (a click in and out re-sent the tab's copy, so a call another Manager made since was put
 * back, and an unset Commit, shown as 0, was stored as a call of 0), or when the browser holds text its number box
 * cannot read (`validity.badInput` — the value it gives is '', which would clear the call). `again`: typed while a save of
 * this figure is out or may have landed — the cell still draws the figure before it, so one typed back to that is a change.
 */
export function figureToSave(typed, start, badInput = false, again = false) {
    if (badInput) return undefined;
    const text = typed == null ? '' : String(typed);
    return !again && text === (start == null ? '' : String(start)) ? undefined : text;
}

/** True when every figure named already stands as stored (a repeat: nothing to write). */
export function sameForecastCall(storedCalls, quarter, figures) {
    const stored = forecastCallOf({ forecastCalls: storedCalls }, quarter);
    return Object.entries(figures).every(([k, v]) => stored[k] === v);
}

/** The figures named that differ from the stored call — what the audit row says changed (never "cleared" for none). */
export function changedFigures(storedCalls, quarter, figures) {
    const stored = forecastCallOf({ forecastCalls: storedCalls }, quarter);
    return Object.fromEntries(Object.entries(figures).filter(([k, v]) => stored[k] !== v));
}

/** The audit row's words: "Rae Rep — 2026-Q3 Commit $12,000.50, Best case cleared". */
export function forecastCallWords(name, quarter, figures) {
    const money = (n) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
    const parts = FORECAST_FIGURES.filter((k) => k in figures).map((k) => `${FIGURE_LABEL[k]} ${figures[k] === null ? 'cleared' : money(figures[k])}`);
    return `${name} — ${quarter} ${parts.join(', ')}`;
}
