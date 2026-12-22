// _listHolds.mjs — who holds an entry a settings save drops (state §0.410; guide §18b224): the reads of src/utils/listHolds.js's
// holders. Each by the org — the seeded ids (cat_hvac, bt_pto, commercial) are the same text in every one — and only when the
// save drops something. A list column is counted here, never in SQL: some rows hold the list as text. A read that fails throws.
import { db } from '../../db/index.js';
import { dispatchTechnicians, dispatchJobs, dispatchServicePlans, dispatchCustomers, dispatchScheduleBlocks, contacts, products } from '../../db/schema.js';
import { and, eq, gte, inArray, notInArray, sql } from 'drizzle-orm';
import { HELD_LISTS, dropWords, idsHeldIn } from '../../src/utils/listHolds.js';
import { CLOSED_JOB_STATUSES } from '../../src/utils/licenseRank.js';
import { dayInZone } from '../../src/utils/dateLocal.js';

// A read of one table's column in the org; `more`: which of its rows can hold one.
const rowsOf = (table, column, more) => (orgId, ids) => db.select({ held: column }).from(table).where(and(eq(table.orgId, orgId), ...more(ids)));
const open = () => notInArray(dispatchJobs.status, CLOSED_JOB_STATUSES);
const LISTS = {
    technicianSkills: rowsOf(dispatchTechnicians, dispatchTechnicians.skills, () => []),
    technicianCerts:  rowsOf(dispatchTechnicians, dispatchTechnicians.certifications, () => []),
    jobSkills:        rowsOf(dispatchJobs, dispatchJobs.needSkills, () => [open()]),
    planJobTypes:     rowsOf(dispatchServicePlans, dispatchServicePlans.coveredJobTypes, () => []),
};
const ONE = {
    jobTrades:        rowsOf(dispatchJobs, dispatchJobs.trade, (ids) => [inArray(dispatchJobs.trade, ids), open()]),
    jobTypes:         rowsOf(dispatchJobs, dispatchJobs.jobType, (ids) => [inArray(dispatchJobs.jobType, ids), open()]),
    planTemplates:    rowsOf(dispatchServicePlans, dispatchServicePlans.visitTemplateId, (ids) => [inArray(dispatchServicePlans.visitTemplateId, ids)]),
    customerTypes:    rowsOf(dispatchCustomers, dispatchCustomers.customerType, (ids) => [inArray(dispatchCustomers.customerType, ids)]),
    // Time off that is over holds nothing: its last day is before today everywhere (UTC-12, the last zone to leave a day).
    blockTypes:       rowsOf(dispatchScheduleBlocks, dispatchScheduleBlocks.blockType, (ids) => [inArray(dispatchScheduleBlocks.blockType, ids), gte(dispatchScheduleBlocks.endDate, dayInZone(new Date(), 'Etc/GMT+12'))]),
    // The live contacts, as the personas page counts them (state §0.210).
    contactPersonas:  rowsOf(contacts, contacts.buyerPersona, (ids) => [inArray(contacts.buyerPersona, ids), sql`${contacts.mergeArchived} is not true`]),
    productTypes:     rowsOf(products, products.productType, (ids) => [inArray(products.productType, ids), eq(products.active, true)]),
};

/** The first list a save drops a held entry of: { status: 409, error, code: 'inUse', field } — or null. */
export async function dropsRefused(dropped, data, stored, orgId) {
    for (const drop of dropped) {
        const held = {};
        for (const { rows } of HELD_LISTS[drop.key].holders) {
            if (!rows) continue;
            const read = await (LISTS[rows] || ONE[rows])(orgId, [...drop.gone.keys()]);
            held[rows] = read.map((r) => (LISTS[rows] ? idsHeldIn(r.held) : [r.held]));
        }
        const error = dropWords(drop, data, stored, (rows) => held[rows]);
        if (error) return { status: 409, error, code: 'inUse', field: drop.key };
    }
    return null;
}
