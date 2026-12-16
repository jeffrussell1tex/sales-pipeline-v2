// importRows.js — CSV record → request body for the opportunities importer.
//
// WHY THIS IS ITS OWN MODULE
// --------------------------
// `buildOpp` lived inside a callback prop inside ModalLayer.jsx, which imports
// React, so nothing about it was reachable by `node --test`. It carried this
// comment:
//
//     "an overwrite now sends only the columns the CSV actually describes and
//      the server merges the rest"
//
// and the ten lines beneath it did the opposite. It built all thirteen columns
// unconditionally, whatever the file contained:
//
//     salesRep:           o.salesRep           || currentUser,
//     implementationCost: parseFloat(o.implementationCost) || 0,
//     nextSteps:          o.nextSteps          || '',
//
// So an overwrite reassigned the deal to whoever ran the import, zeroed the
// implementation cost, and blanked next steps, products, territory and vertical —
// none of which the file mentioned. Confirmed on dev twice: Next Steps was
// blanked by an import whose CSV has no Next Steps column, and it was the only
// one of four probes to fail, because the other three are not in the field list
// at all.
//
// The create path and the overwrite path are NOT the same record, and the
// difference is not cosmetic:
//   - CREATE fills every column, because the row does not exist and a default is
//     the best available answer.
//   - OVERWRITE fills only what the file described, because every other column
//     already has a real value and a default would destroy it.
//
// Pure and dependency-free so the split is pinned by tests/import-rows.test.mjs.

import { parseDaysInStage, backdate } from './stageClock.js';
import { toLocalDay } from './dateLocal.js';
import { probabilityOfCell } from './dealProbability.js';

// Coercions, keyed by column. Applied ONLY to keys the caller actually supplied —
// `mapCsvRows` omits unmapped fields, and that omission has to survive this step
// or it was pointless. The two halves of the contract are here and in
// src/utils/csvMapping.js; neither works alone.
// A date cell is normalised to yyyy-mm-dd when it is recognisable ("9/15/2026",
// Excel's "2026-09-15 00:00:00"); the column is varchar(20) and every reader
// appends noon to it, so a cell passed through as written made an Invalid Date
// of that deal downstream (0.60). An UNRECOGNISABLE value cannot arrive here
// from the importer any more: mapCsvRows refuses the row at Preview (0.64,
// Jeff: refuse). The pass-through below stays as the fallback for any other
// caller, because blanking would erase a real date on overwrite with nothing
// in the receipt to say so.
const csvDay = (v) => toLocalDay(v) ?? (v || '');

const CSV_COLUMNS = {
    opportunityName:    (v) => v || '',
    account:            (v) => v || '',
    salesRep:           (v) => v || '',
    stage:              (v) => v || '',
    arr:                (v) => parseFloat(v) || 0,
    implementationCost: (v) => parseFloat(v) || 0,
    forecastedCloseDate:csvDay,
    products:           (v) => v || '',
    notes:              (v) => v || '',
    nextSteps:          (v) => v || '',
    territory:          (v) => v || '',
    vertical:           (v) => v || '',
    probability:        (v) => probabilityOfCell(v).value ?? null,   // refused at Preview when it is none of these (state §0.300)
    createdDate:        csvDay,
    // Transport only. On an OVERWRITE it is passed through for the server to
    // resolve against the deal's prior stage. On a CREATE there is no prior
    // stage, so it is applied here and never sent as a column.
    daysInStage:        (v) => v,
};

// Columns a new deal always gets, even when the file is silent.
const CREATE_DEFAULTS = {
    opportunityName: '', account: '', salesRep: '', stage: '',
    arr: 0, implementationCost: 0, forecastedCloseDate: '', products: '',
    notes: '', nextSteps: '', territory: '', vertical: '', probability: null,
};

export const coerceCsvColumns = (row) => {
    const out = {};
    for (const [key, coerce] of Object.entries(CSV_COLUMNS)) {
        if (Object.prototype.hasOwnProperty.call(row || {}, key)) out[key] = coerce(row[key]);
    }
    return out;
};

/**
 * @param {Object}  row          a record from mapCsvRows — only mapped columns
 * @param {Object}  opts
 * @param {string}  [opts.existingId]  set => OVERWRITE
 * @param {string}  opts.currentUser
 * @param {string}  [opts.currentUserId]  the importer's app id (users.id)
 * @param {string}  [opts.pipelineId]  none: the server makes the deal in the org's default pipeline (state §0.297)
 * @param {string}  opts.today         ISO date, yyyy-mm-dd
 * @param {() => string} opts.newId
 */
export function buildOpportunityRow(row, { existingId = null, currentUser = '', currentUserId = '', pipelineId = null, today = '', newId } = {}) {
    const fromCsv = coerceCsvColumns(row);

    // OVERWRITE: the id, and strictly what the file described. Anything else is
    // already correct in the database and the endpoint merges it (18b13).
    if (existingId) {
        // createdDate is provenance, not content. A file that happens to carry a
        // Created Date column must not rewrite when the deal was created.
        // daysInStage stays: only the server knows the prior stage.
        const { createdDate: _drop, ...rest } = fromCsv;
        return { id: existingId, ...rest };
    }

    // CREATE: fill everything.
    const { daysInStage, ...csvColumns } = fromCsv;
    const merged = { ...CREATE_DEFAULTS, ...csvColumns };
    merged.opportunityName = merged.opportunityName || merged.account || 'Imported Deal';
    // A blank Sales Rep is the importer's, by id (state §0.216; Jeff, 29 Oct, Q11: "Importer, by id"): their app id
    // goes as `ownerId` with no name, and the server stamps the member's name with it (_lib.mjs importerOwners)
    // — the importer's NAME, resolved by name, left the deal unowned where another member shared it.
    // A member with no row here has no id (the import waits for the profile, §0.296): the name, as before.
    const byImporter = !merged.salesRep && !!currentUserId;
    merged.salesRep        = merged.salesRep        || (byImporter ? '' : currentUser);
    // A blank Stage is sent blank: the server makes the deal in the org's first stage (state §0.299).

    // A past win or loss closed on the file's Close Date (state §0.362): named as its won or lost date, or every figure
    // reads it as closed the day it was imported. A file that gives Days in Stage has said the day; one to come is none.
    const daysGiven = parseDaysInStage(daysInStage);
    const fileClose = daysGiven === null ? toLocalDay(merged.forecastedCloseDate) : null;
    const closedKey = fileClose && today && fileClose <= today ? { 'Closed Won': 'wonDate', 'Closed Lost': 'lostDate' }[merged.stage] : null;

    return {
        id: typeof newId === 'function' ? newId() : undefined,
        ...(pipelineId ? { pipelineId } : {}),   // none named: the server makes it in the org's default (state §0.297)
        ...merged,
        ...(byImporter ? { ownerId: currentUserId } : {}),
        createdDate: fromCsv.createdDate || today,
        // No createdBy (state §0.250): who made an imported deal is the server's — the importer's member name.
        // The deal entered its stage in this system today. Leaving it unset
        // rendered "NaNd" in the funnel and made `stale = NaN > 14` permanently
        // false, so an imported deal could never flag as stalled.
        // A new deal entered its stage today unless the file says otherwise.
        // Leaving it unset rendered "NaNd" in the funnel and made
        // `stale = NaN > 14` permanently false, so an imported deal could never
        // flag as stalled (0A0000.8).
        stageChangedDate: backdate(today, daysGiven || 0),
        ...(closedKey ? { [closedKey]: fileClose } : {}),
        stageHistory: [],
        comments:     [],
        contactIds:   [],
    };
}

/**
 * A new contact the CSV import makes is the importer's, by id (state §0.217; Jeff, 30 Oct: "Imported contacts become
 * the owners"), as a deal's blank Sales Rep is (Q11): their app id goes as `ownerId` with no name, and the server
 * stamps the member's name with it (_lib.mjs importerOwners). A row naming a rep keeps it; with no row here
 * there is no id, and the contact is saved with no owner, as before. An overwrite never comes here: it keeps its owner.
 * @param {Object} row               a contact the import sends new
 * @param {string} [currentUserId]   the importer's app id (users.id)
 */
export function newContactRow(row, currentUserId = '') {
    const byImporter = !String(row?.assignedRep ?? '').trim() && !!currentUserId;
    return byImporter ? { ...row, ownerId: currentUserId } : row;
}

/**
 * The rows an import sent the importer's id with and no name, as the server stored them: that id with the importer's
 * own name — the name the server stamps is the member's (users.name), which is `currentUser` whenever the profile,
 * and so the id, is known. Until the read-back lands, or if it fails, the app's copy held a blank name, and a save
 * of one (a contact's rail sends `assignedRep` as it holds it) unassigned the record (the review of §0.217).
 * @param {Object[]} rows            the rows the server took (bulkClient's `landed`)
 * @param {string}   nameKey         'assignedRep' (contacts) or 'salesRep' (deals)
 * @param {string}   [currentUserId] the importer's app id
 * @param {string}   [currentUser]   the importer's name
 */
export function heldAsStamped(rows, nameKey, currentUserId = '', currentUser = '') {
    if (!currentUserId || !String(currentUser).trim()) return rows;
    return rows.map((r) => (r.ownerId === currentUserId && !String(r[nameKey] ?? '').trim() ? { ...r, [nameKey]: currentUser } : r));
}
