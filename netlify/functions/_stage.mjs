// _stage.mjs — what an import does to a deal's stage clock.
//
// WHY THIS EXISTS
// ---------------
// A CSV overwrite that moved a deal to Proposal left `stageChangedDate` alone and
// added no `stageHistory` entry, so "0 days in Proposal" was measured from the
// deal's creation and the move was invisible in the History tab. A deal moved by
// import could read as fresh indefinitely — the inverse of the `NaN > 14`
// never-stale bug, with the same consequence.
//
// THE TRAP THIS AVOIDS
// --------------------
// The obvious fix — stamp `stageChangedDate = importDate` on every overwrite — is
// worse than the bug. Re-importing the same file is normal here (the conflicts
// step is paged at 100 precisely because a same-file re-import produced 1,504
// conflicts), so a monthly refresh would reset every deal's stage clock to zero
// and nothing would ever flag as stalled again. It would also look right: every
// deal reads "2 days in stage", which is plausible, so nobody investigates.
//
// The clock therefore moves only when the stage actually changed, or when the
// file explicitly asserts a value. That is the same mapped-vs-unmapped contract
// the importer uses everywhere else (see src/utils/csvMapping.js):
//
//   | stage changed | daysInStage mapped | stageChangedDate            |
//   |---------------|--------------------|-----------------------------|
//   | yes           | yes                | importDate - days           |
//   | yes           | no                 | importDate                  |
//   | no            | yes                | importDate - days (asserted)|
//   | no            | no                 | UNTOUCHED                   |
//
// Only the server can evaluate this: the client does not know the prior stage.
//
// Pure and dependency-free — opportunities.mjs imports db/index.js and loads only
// under `tsx`, outside the gates.

// A deal cannot have entered its stage in the future. A negative value would put
// stageChangedDate ahead of today, making `days > 14` permanently false — the
// never-stale bug arriving through the front door this time.
// The two pure date helpers are shared with the client: the CREATE path derives
// stageChangedDate in the browser (no prior stage to compare against) and the
// OVERWRITE path derives it here. Two implementations of one date rule is how
// they drift, so they live in src/utils/stageClock.js and are re-exported.
export { parseDaysInStage, backdate, MAX_DAYS_IN_STAGE } from '../../src/utils/stageClock.js';
import { parseDaysInStage, backdate } from '../../src/utils/stageClock.js';
import { probabilityAfterMove } from '../../src/utils/dealProbability.js';

/**
 * Decide what an incoming import row does to one deal's stage clock and history.
 *
 * @param {Object} row     the incoming row (already narrowed to mapped columns)
 * @param {Object} prior   the stored row: { stage }
 * @param {string} importDate  yyyy-mm-dd
 * @returns {{changed:boolean, patch:Object}}  patch carries ONLY the keys to write — the stage clock; never the
 *   history, which the write appends to as stored (state §0.239: opportunities.mjs importStagesWith)
 */
export function resolveStageChange(row, prior, importDate) {
    const patch = {};
    const incomingStage = row?.stage;
    const priorStage = prior?.stage ?? null;

    // A stage is only "changed" if the file actually supplied one and it differs.
    // An unmapped Stage column must never be read as a move to undefined.
    const changed = Boolean(
        incomingStage !== undefined && incomingStage !== null && String(incomingStage).trim() !== ''
        && priorStage !== null && incomingStage !== priorStage
    );

    const days = Object.prototype.hasOwnProperty.call(row || {}, 'daysInStage')
        ? parseDaysInStage(row.daysInStage)
        : null;

    if (days !== null) {
        patch.stageChangedDate = backdate(importDate, days);
    } else if (changed) {
        patch.stageChangedDate = importDate;
    }

    // The move's history entry is not built here (state §0.239; docs/design/close-date-history, Jeff's Q4): it was the
    // list as read before the write, with this entry on the end, written whole — a single save's move landing between
    // the read and the write was written over. The write appends it to the history as stored, dated the DERIVED
    // date above (the History tab agrees with "days in stage"), its "from" the stage as stored then — and only where
    // the stage as stored still differs (opportunities.mjs importStagesWith).
    return { changed, patch };
}

// ── A single save's stage move (state §0.236; docs/design/deal-data, Jeff's Q3 "Fold it in") ──
//
// Until §0.236 the deal window, the Closed Lost dialog and the Pipeline board's drag each sent the deal's WHOLE
// stage history, built in the browser from its copy of the deal — loaded when the page opened. A tab left open
// wrote its old history back on any save and dropped a stage move made elsewhere since. Now a single PUT's body
// history and stage date are ignored; the server appends the move's entry to the history AS STORED (opportunities.mjs,
// in the write itself), as resolveStageChange does for an import.

// The day a move is dated: the day the screen sent (the member's own calendar day, as every screen has dated a
// move) when it is a real yyyy-mm-dd within a day of the server's — else the server's. A body cannot date a move
// to any other day.
export function moveDayOf(sent, serverDay) {
    const s = String(sent ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return serverDay;
    const a = Date.parse(s + 'T00:00:00Z'), b = Date.parse(serverDay + 'T00:00:00Z');
    if (!Number.isFinite(a) || !Number.isFinite(b) || new Date(a).toISOString().slice(0, 10) !== s) return serverDay;
    return Math.abs(a - b) <= 86400000 ? s : serverDay;
}

/**
 * The entry a single save's stage move appends — or null when the body moves no stage: no stage sent, a blank
 * one, the stage it has, or a deal with no stage stored (as an import reads it).
 * @param {Object} stored  the stored row: { stage }
 * @param {Object} body    the PUT's body
 * @param {Object} at      { day: yyyy-mm-dd, author: the caller's member name, authorId: their app id, now: ISO string }
 */
export function stageMoveOf(stored, body, { day, author, authorId, now }) {
    const to = body?.stage;
    const from = stored?.stage ?? null;
    if (to === undefined || to === null || String(to).trim() === '' || from === null || to === from) return null;
    // The author's member name AND id (guide §18b119 rule 5; state §0.239), and where it was made.
    return { stage: to, date: day, prevStage: from, author: author || '', authorId: authorId ?? null, timestamp: now, source: 'deal' };
}

// The column this module DERIVES per row rather than reading from the CSV — the
// reason applyStageChanges cannot simply hand its output to partialRows (the
// batch-uniformity note below). The stage history was the second until §0.239: the
// write now appends to it as stored, and no row carries it.
const DERIVED_KEYS = ['stageChangedDate', 'probability'];

// The stored value for a derived key, used to backfill a row this import does not
// touch. NOT sanitize()'s default: sanitize is a full-row builder, so its default
// for stageChangedDate is null -- writing it over a real row is the data loss this
// backfill exists to prevent.
function storedValue(key, prior) {
    return prior?.[key] ?? null;
}

/**
 * Apply resolveStageChange across a batch. `priors` is a Map of id → stored row.
 * Returns the rows with their patches merged and `daysInStage` stripped —
 * it is a transport field, not a column.
 *
 * WHY THIS IS TWO PASSES
 * ----------------------
 * resolveStageChange is correct per row: a deal that did not move and whose file
 * asserts no daysInStage gets an EMPTY patch, so its stored clock survives. That
 * held in isolation and failed in composition.
 *
 * partialRows (see _sanitize.mjs) keeps the UNION of keys across the batch, and
 * that union is right for CSV columns -- a column is mapped or not, file-wide.
 * These two keys are not CSV columns. They are derived HERE, per row, so one deal
 * moving stage put `stageChangedDate` and `stageHistory` into the union for the
 * whole batch. Every row without a patch then went through sanitize(), which
 * emitted `stageChangedDate: null` and `stageHistory: []`, and bulkUpsert wrote
 * them.
 *
 * Observed on dev: a file containing one moved deal and one unmoved deal left the
 * unmoved deal with stageChangedDate null and its stage history erased. It had
 * never moved and the file did not mention it. In a 500-row import where 200 deals
 * move, the other 300 lose their clock and their history.
 *
 * The fix cannot be "omit the key on rows that have no patch". bulkUpsert hands a
 * whole chunk to ONE multi-row INSERT, so the rows must share a shape -- that is
 * union reason #1 in _sanitize.mjs and it still applies. So the shape stays
 * uniform and the value comes from the STORED row instead of sanitize's invented
 * default: a no-op write rather than a destructive one. Same move as backfilling
 * NOT NULL columns from the stored row in the bulkUpsert INSERT arm.
 *
 * Backfill happens ONLY when some row in the batch actually acquired the key. A
 * batch where nothing moved and nothing asserted days adds neither key, the union
 * excludes both, and nothing is written -- the untouched case, unchanged.
 *
 * `priors` must therefore carry stageChangedDate as well as stage.
 * opportunities.mjs selects the stored rows whole.
 *
 * A move whose row names no probability takes the new stage's default, as a single save's does (state §0.376;
 * dealProbability.js probabilityAfterMove, by the org's `funnelStages`): it stayed the old stage's.
 *
 * `standing(keys)` answers, for the columns the batch writes, the rows whose STORED value stands — { column: ids } —
 * the write keeps it, whatever was read (_bulk.mjs `stands`): a column the row does not name, and the stage of a row that
 * moves none. A deal moved between the import's read and its write was moved back, under the old clock's date.
 * `derived`: the rows whose probability the move worked out — the write keeps a rep's own typed since (opportunities.mjs).
 */
export function applyStageChanges(rows, priors, importDate, funnelStages = null) {
    let changedCount = 0;

    const staged = (rows || []).map((row) => {
        const prior = priors?.get?.(row.id);
        const { changed, patch } = resolveStageChange(row, prior, importDate);
        if (changed) changedCount++;
        // Only where it changes: one that stays is the stored one, and stands as stored (a rep's typed since).
        let derived = false;
        if (changed && funnelStages && !Object.hasOwn(row, 'probability')) {
            const p = probabilityAfterMove(prior, row.stage, funnelStages);
            if (p !== (prior?.probability ?? null)) { patch.probability = p; derived = true; }
        }
        const { daysInStage: _transport, ...rest } = row;
        const named = new Set(Object.keys({ ...rest, ...patch }));
        if ((row.stage ?? null) === (prior?.stage ?? null)) named.delete('stage');
        if (!named.has('account') && (rest.accountId ?? null) === (prior?.accountId ?? null)) named.delete('accountId');   // filled beside another row's (bulkAccountLinks): a pair with the name
        return { row: { ...rest, ...patch }, patch, prior, named, derived };
    });
    const standing = (keys) => Object.fromEntries(keys.map((k) => [k, staged.filter((s) => !s.named.has(k)).map((s) => s.row.id)]));

    // Which derived keys did ANY row in this batch acquire? Only those need
    // backfilling; the rest must stay absent so the stored value survives.
    const inBatch = DERIVED_KEYS.filter(
        key => staged.some(s => Object.prototype.hasOwnProperty.call(s.patch, key))
    );

    const out = staged.map(({ row, prior }) => {
        for (const key of inBatch) {
            if (!Object.prototype.hasOwnProperty.call(row, key)) {
                row[key] = storedValue(key, prior);
            }
        }
        return row;
    });

    return { rows: out, changedCount, standing, derived: staged.filter((s) => s.derived).map((s) => s.row.id) };
}
