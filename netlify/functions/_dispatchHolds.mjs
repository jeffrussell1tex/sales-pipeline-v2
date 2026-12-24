// _dispatchHolds.mjs — what keeps a Dispatch record from a delete, and how a Dispatch write under a hold lands (state §0.446;
// moved out of dispatch-customers.mjs and dispatch-jobs.mjs). A record another record names is not deleted: the delete asks it in
// its own statement, once the row is locked, so a write that named it a moment before is seen; what kept it is counted only for the
// words. A write holds what it names (_links.mjs linksStill), so neither slips past the other.
import { db } from '../../db/index.js';
import { dispatchVehicles, dispatchTechnicians } from '../../db/schema.js';
import { and, or, eq, ne, isNotNull, exists, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { batchLost } from './_lib.mjs';

// A holder: { table, where, words: [one, many] } — the rows of the org's table that name the record.
/** The rows of the org that hold a record so: the delete's own condition, by notExists. */
export const naming = (orgId, { table, where }) => db.select({ id: table.id }).from(table).where(and(eq(table.orgId, orgId), where));
/** How many they are. */
export async function countOf(orgId, { table, where }) {
    const [{ n } = {}] = await db.select({ n: sql`count(*)::int` }).from(table).where(and(eq(table.orgId, orgId), where));
    return n || 0;
}
/** The 409 of a delete that kept its record, naming each holder there is; null when none is. `tail`: what follows from it. */
export async function keptReply(headers, what, orgId, holders, tail = 'it stays on record.') {
    const held = [];
    let total = 0;
    for (const holder of holders) {
        const n = await countOf(orgId, holder);
        if (n) held.push(`${n} ${holder.words[n === 1 ? 0 : 1]}`);
        total += n;
    }
    if (!total) return null;
    const who = held.length > 1 ? `${held.slice(0, -1).join(', ')} and ${held.at(-1)}` : held[0];
    return { statusCode: 409, headers, body: JSON.stringify({ error: `${who} ${total === 1 ? 'names' : 'name'} this ${what}, so ${tail} Nothing was deleted.`, code: 'inUse' }) };
}

/** A write under what it stands on — alone, where it stands on nothing and nothing follows it — its own rows, read at its own place. */
export const heldWrite = async (opening, write, after = []) => (opening.length || after.length ? (await db.batch([...opening, write, ...after]))[opening.length] : await write);

const SAVE_LOST = 'What this names changed while it was being saved. Nothing was saved — press Save again.';
export const DELETE_LOST = 'It changed while it was being deleted. Nothing was deleted — try again.';
/** The request judged again from the top, once — its own checks then say what is gone — and after that said. */
export async function onceMore(event, handler, headers, error) {
    if (!event.askedAgain) return await handler({ ...event, askedAgain: true });
    return { statusCode: 409, headers, body: JSON.stringify({ error, code: 'stale' }) };
}
/** …for a batch refused by what it stood on, or lost to one racing it (batchLost: nothing landed). Any other failure is thrown. */
export async function judgedAgain(lost, event, handler, headers, error = SAVE_LOST) {
    if (!batchLost(lost)) throw lost;
    return await onceMore(event, handler, headers, error);
}
/** The answer of a delete that removed nothing: what kept the record (`kept`); else, where it stands — what kept it let go before it
 * was counted — the delete judged once more, never "deleted" over a record still there; null where it is not there: done. */
export async function notDeleted(event, handler, headers, orgId, table, id, kept) {
    if (kept) return kept;
    const [stands] = await db.select({ id: table.id }).from(table).where(and(eq(table.id, id), eq(table.orgId, orgId)));
    return stands ? await onceMore(event, handler, headers, DELETE_LOST) : null;
}

const another = alias(dispatchVehicles, 'another');
/** src/utils/vehiclePair.js settledPairs in SQL, over the org's vehicles: a technician the reading rule passes over is taken off each.
 * Written before a save or a delete moves a vehicle or a technician, which made a vehicle nobody gave them theirs. Nothing drawn
 * changes by it. */
export const pairsSettled = (orgId) => {
    const vehicle = dispatchVehicles, tech = dispatchTechnicians;
    const someone = (...asked) => db.select({ id: tech.id }).from(tech).where(and(eq(tech.orgId, orgId), ...asked));
    const named = eq(tech.id, vehicle.assignedTechId);
    // …of two that name one technician the first by id counts, the ids in the order the screens sort them.
    const earlier = db.select({ id: another.id }).from(another).where(and(eq(another.orgId, orgId), eq(another.assignedTechId, vehicle.assignedTechId),
        sql`${another.id} collate "C" < ${vehicle.id} collate "C"`, notExists(someone(eq(tech.assignedVehicleId, another.id)))));
    return db.update(vehicle).set({ assignedTechId: null }).where(and(eq(vehicle.orgId, orgId), isNotNull(vehicle.assignedTechId),
        notExists(someone(named, eq(tech.assignedVehicleId, vehicle.id))),   // theirs on both rows
        or(exists(someone(eq(tech.assignedVehicleId, vehicle.id))), exists(someone(named, or(ne(tech.assignedVehicleId, ''), exists(earlier)))))));
};

// A list of ids as stored — a list, JSON text of one, or one id — compared as the ids the screen reads of it
// (jobChanges.js crewOf over the read's own parse): JSON text of nothing is none.
const coList = (co) => sql`case when jsonb_typeof(${co}) = 'array' then ${co}
    when jsonb_typeof(${co}) <> 'string' then '[]'::jsonb
    when not ((${co} #>> '{}') is json) then jsonb_build_array(${co} #>> '{}')
    when jsonb_typeof((${co} #>> '{}')::jsonb) = 'array' then (${co} #>> '{}')::jsonb
    when jsonb_typeof((${co} #>> '{}')::jsonb) = 'string' then jsonb_build_array((${co} #>> '{}')::jsonb)
    else '[]'::jsonb end`;
export const idsIn = (co) => sql`coalesce((select jsonb_agg(t.e order by t.n) from jsonb_array_elements(${coList(co)}) with ordinality as t(e, n) where jsonb_typeof(t.e) = 'string' and t.e <> '""'::jsonb), '[]'::jsonb)`;
/** That such a list holds the id. */
export const listed = (co, id) => sql`${idsIn(co)} @> ${JSON.stringify([id])}::jsonb`;
