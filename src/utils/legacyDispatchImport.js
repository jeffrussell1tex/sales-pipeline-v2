// src/utils/legacyDispatchImport.js
// The "Import from the old settings list" card (Settings → Dispatch → Vehicles & equipment;
// state §0.243, docs/design/save-cleanup Part 6; Jeff, 10 Nov, Q7: "Send only what's missing
// (Recommended)"). Vehicles and equipment once lived in settings.dispatchVehicles /
// settings.dispatchEquipment; the card carries those entries into the dispatch_vehicles and
// dispatch_equipment tables.
//
// Each row's id is derived from its old entry's (`imp_<id>`, an equipment unit `imp_<id>_u<n>`),
// and the two POSTs are creates (§0.291): a row the tables hold is answered 'idInUse' and left
// as it is. The import sends only the rows the tables do not hold yet, so a re-press changes
// nothing already imported. A row deleted after an import is missing again,
// so it counts again and a press makes it again (the answer's own words).
//
// What the tables hold is known only from a read that answered: with no read (a failed load,
// or one not yet answered) every row would look missing, so the plan is not known and the
// import refuses (`known: false`). Pure: the screen reads, this decides.
//
// Each name, type and plate it copies from the old lists is cut to its column (state §0.335; Jeff, 7 Dec: "Cut it to fit"):
// the old lists held any length, and a row over a column was a 500 that could never land.
import { fitText, fitWithTail, COLUMN_MAX } from './columnFit.js';

// The old vehicle list → the vehicle rows it makes (an entry with no name makes none).
export const plannedVehicleImports = (blob) => (Array.isArray(blob) ? blob : [])
    .filter(v => v && (v.name || '').trim())
    .map(v => ({
        id:           'imp_' + v.id,
        name:         fitText(v.name.trim(), COLUMN_MAX['dispatch_vehicles.name']),
        type:         fitText(String(v.type || v.kind || 'van').toLowerCase(), COLUMN_MAX['dispatch_vehicles.type']),
        licensePlate: fitText(v.plate || v.licensePlate || null, COLUMN_MAX['dispatch_vehicles.license_plate']),
        notes:        v.notes || null,
    }));

// The old equipment list → one row per physical unit: an entry with a quantity makes that many,
// all sharing its name as their category.
export const plannedEquipmentImports = (blob) => {
    const out = [];
    (Array.isArray(blob) ? blob : []).filter(e => e && (e.name || '').trim()).forEach(e => {
        const q = parseInt(e.qty, 10);
        const units = q > 0 ? q : 1;
        for (let i = 1; i <= units; i++) {
            out.push({
                id:       'imp_' + e.id + '_u' + i,
                name:     units > 1 ? fitWithTail(e.name.trim(), ` #${i}`, COLUMN_MAX['dispatch_equipment.name']) : fitText(e.name.trim(), COLUMN_MAX['dispatch_equipment.name']),
                category: fitText(e.name.trim(), COLUMN_MAX['dispatch_equipment.category']),
                notes:    e.notes || null,
            });
        }
    });
    return out;
};

const idsOf = (rows) => new Set(rows.map(r => (r && r.id) || null).filter(Boolean));

// The entries that make rows, each id's first alone: one id makes one row, so a later entry of it is never the first — its
// name goes in `repeated`, to be said (state §0.445: once the first was in the tables, both read as already imported).
const firstOfEach = (blob, repeated) => {
    const ids = new Set();
    return (Array.isArray(blob) ? blob : []).filter(e => {
        if (!e || !(e.name || '').trim()) return false;
        if (ids.has(String(e.id))) { repeated.push(e.name.trim()); return false; }
        ids.add(String(e.id));
        return true;
    });
};

// legacy: { vehicles, equipment } — the old settings lists.
// held:   { vehicles, equipment } — the tables as a read answered them, or null when no read did.
// Answers { known, vehicles, equipment, count, total, repeated }: the rows still to send (only those),
// their count, how many rows the old lists make in all, and the names of the entries that make none,
// their id an earlier entry's — held or not, never counted. Not known: nothing to send.
export const planImport = (legacy, held) => {
    const repeated = [];
    const allVehicles  = plannedVehicleImports(firstOfEach(legacy && legacy.vehicles, repeated));
    const allEquipment = plannedEquipmentImports(firstOfEach(legacy && legacy.equipment, repeated));
    const total = allVehicles.length + allEquipment.length;
    if (!held || !Array.isArray(held.vehicles) || !Array.isArray(held.equipment)) {
        return { known: false, vehicles: [], equipment: [], count: 0, total, repeated };
    }
    const heldVehicles  = idsOf(held.vehicles);
    const heldEquipment = idsOf(held.equipment);
    const vehicles  = allVehicles.filter(r => !heldVehicles.has(r.id));
    const equipment = allEquipment.filter(r => !heldEquipment.has(r.id));
    return { known: true, vehicles, equipment, count: vehicles.length + equipment.length, total, repeated };
};

// Whether the card is drawn: while rows are still to import; while the tables' read failed and the
// old lists make any row (it says what is not known); and while an import runs or its words are
// open (kept until closed). Not while the first load is still out, and never once all are in.
export const importCardShows = (plan, { importing = false, said = false, loadFailed = false } = {}) =>
    !!importing || !!said || (plan && plan.known ? plan.count > 0 : (!!loadFailed && !!plan && plan.total > 0));

// Said when the import is pressed while what the tables hold is not known.
export const IMPORT_UNREAD = "The import didn't run: the vehicles and equipment couldn't be read, so what is still to import can't be told apart from what is already in. Refresh, then try again.";
