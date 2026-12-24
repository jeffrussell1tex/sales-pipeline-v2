// vehiclePair.js — whose vehicle is whose, one rule (state §0.446).
//
// A pair is kept twice: `assignedVehicleId` on the technician (Dispatch → Technicians) and `assignedTechId` on the
// vehicle (Settings → Vehicles). A save of either now writes both; the pairs stored before then can name one side alone,
// or disagree. The technician's own row decides; the vehicle's counts only where that says nothing.
//
// Both lists are the rows as the server answers them, not the board's mapped ones. Pure: no React, no database, no imports.

// The vehicle a technician has, by id: their own, in the list or not (a held one is drawn greyed), else the first vehicle
// by id that names them and that no technician has as their own. None: null.
export const vehicleIdOf = (tech, vehicles, techs) => {
    if (tech?.assignedVehicleId) return tech.assignedVehicleId;
    if (!tech?.id) return null;
    const free = (vehicles || []).filter((v) => v.assignedTechId === tech.id && !(techs || []).some((t) => t.assignedVehicleId === v.id));
    return free.map((v) => v.id).sort()[0] ?? null;
};

// The technicians who have a vehicle, by id, in the order of `techs`. None of them, and the vehicle names someone the list
// lacks: that id alone, drawn as a held one.
export const techIdsOf = (vehicle, vehicles, techs) => {
    if (!vehicle?.id) return [];
    const ids = (techs || []).filter((t) => vehicleIdOf(t, vehicles, techs) === vehicle.id).map((t) => t.id);
    const named = vehicle.assignedTechId;
    return ids.length || !named || (techs || []).some((t) => t.id === named) ? ids : [named];
};

// The vehicles, a technician the rule above passes over taken off each: who has which stays as it was, and no later save brings one
// back — of two vehicles that named one technician, the first given to another made the second theirs. The server's saves and
// deletes write the same first (netlify/functions/_dispatchHolds.mjs pairsSettled).
export const settledPairs = (vehicles, techs) => (vehicles || []).map((v) => (v.assignedTechId && !techIdsOf(v, vehicles, techs).includes(v.assignedTechId) ? { ...v, assignedTechId: null } : v));
