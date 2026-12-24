// netlify/functions/_contactNames.mjs — a contact's new name on the deals they are on (state §0.391; the batch plan's step 47).
//
// A deal's contacts text holds each person as "Name (Title)" beside their id. A save that gave a contact another name or
// title left it on every deal: a member who does not hold the contact read the old name, and another live contact of that
// name read as on the deal. An account's rename has always carried its deals (accounts.mjs); this is the contact's.
import { db } from '../../db/index.js';
import { contacts, opportunities } from '../../db/schema.js';
import { and, eq, inArray, isNull, notInArray, or, sql } from 'drizzle-orm';
import { contactLabel } from '../../src/utils/taskLinks.js';
import { dealMerged } from '../../src/utils/mergeLinks.js';
import { faultOf } from './_faults.mjs';

const shown = (c) => JSON.stringify([contactLabel(c), c?.title || '']);
const asRead = (col, v) => (v == null ? isNull(col) : eq(col, v));
const listAsRead = (col, v) => sql`coalesce(${col}, 'null'::jsonb) = ${JSON.stringify(v ?? null)}::jsonb`;

// The org's contacts as a deal's people are read against them, merged-away ones too.
export const directoryOf = (orgId) => db.select({ id: contacts.id, firstName: contacts.firstName, lastName: contacts.lastName, title: contacts.title, mergeArchived: contacts.mergeArchived, mergedIntoId: contacts.mergedIntoId })
    .from(contacts).where(eq(contacts.orgId, orgId));

// changes: [{ before, after }], each contact as stored before a save of this org and after it. Every deal of the org that
// holds one by id, open and closed, takes their name now — their own entry alone, read under the names as they were, one
// contact after another — over the people as read: a deal whose contacts changed meanwhile — another person on it renamed
// at the same moment — is read again, three times in all. except: the deals a merge's Undo has just put back. Answers
// whether any contact shows another name now, whatever deal holds them: a rep is never told of a deal they cannot read.
// The contacts are saved by now, so a failure here is logged and answered as renamed, never as a save that failed.
export async function renameOnDeals(orgId, changes, { except = [] } = {}) {
    const moved = changes.filter(({ before, after }) => before && after && shown(before) !== shown(after));
    if (!moved.length) return false;
    try {
        const holding = or(...moved.map(({ after }) => sql`${opportunities.contactIds} @> ${JSON.stringify([after.id])}::jsonb`));
        let which = except.length ? notInArray(opportunities.id, except) : undefined;
        for (let turn = 0; turn < 3; turn++) {
            const deals = await db.select({ id: opportunities.id, contactIds: opportunities.contactIds, contacts: opportunities.contacts })
                .from(opportunities).where(and(eq(opportunities.orgId, orgId), holding, which));
            if (!deals.length) return true;
            const people = await directoryOf(orgId);
            const names = new Map(moved.map(({ before }) => [before.id, before]));   // each as the deals' texts still name them
            const now = new Map(deals.map((d) => [d.id, { ...d }]));
            for (const { after } of moved) {
                const directory = people.map((c) => names.get(c.id) || c);
                for (const d of now.values()) {
                    const next = (d.contactIds || []).includes(after.id) ? dealMerged(d, after.id, directory, after) : null;
                    if (next) Object.assign(d, next.new);
                }
                names.set(after.id, after);
            }
            const changed = deals.filter((d) => (now.get(d.id).contacts ?? null) !== (d.contacts ?? null));
            if (!changed.length) return true;
            const done = await db.batch(changed.map((d) => db.update(opportunities)
                .set({ contactIds: now.get(d.id).contactIds, contacts: now.get(d.id).contacts })
                .where(and(eq(opportunities.id, d.id), eq(opportunities.orgId, orgId), listAsRead(opportunities.contactIds, d.contactIds), asRead(opportunities.contacts, d.contacts)))
                .returning({ id: opportunities.id })));
            const missed = changed.filter((d, i) => !done[i].length).map((d) => d.id);
            if (!missed.length) return true;
            which = inArray(opportunities.id, missed);
        }
        console.error('renameOnDeals: a deal whose contacts kept changing keeps the old name');
    } catch (err) {
        console.error('renameOnDeals: a contact\'s deals keep the old name', faultOf(err));
    }
    return true;
}

// An import's Overwrite: each contact the file may have renamed, stored as it was before, against the row as it stands now.
export async function renameFromFile(orgId, before) {
    if (!before.length) return false;
    let rows;
    try {
        rows = await db.select().from(contacts).where(and(eq(contacts.orgId, orgId), inArray(contacts.id, before.map((c) => c.id))));
    } catch (err) {
        console.error('renameFromFile: the contacts were saved; their deals keep the old names', faultOf(err));
        return true;
    }
    const was = new Map(before.map((c) => [c.id, c]));
    return renameOnDeals(orgId, rows.map((after) => ({ before: was.get(after.id), after })));
}
