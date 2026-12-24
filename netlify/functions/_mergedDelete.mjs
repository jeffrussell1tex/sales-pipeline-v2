// _mergedDelete.mjs — a Delete of a merged-away contact or account is refused while its merge can still be undone
// (state §0.282; OPEN_ITEMS §4.8, §0.273's found (2); Jeff, 21 Nov: "Refuse it"). A merge archives the record merged
// away (mergeArchived, mergedIntoId) and its Undo needs both records; a tab loaded before the merge still listed it, and
// its Delete removed it — the merge could never be undone. The DELETEs ask here before they write, and carry the same
// condition in the write's own SQL (notMerged); a write that missed asks here again. All reads in the caller's org.
//
// The review: once the record it was merged into is gone, the merge can never be undone — refusing then only strands
// the record (removable by an org-wide clear alone, a person's data with it): it deletes as before. A rep is told the
// survivor's name only where they may read it.
import { db } from '../../db/index.js';
import { contacts, accounts, mergeLog } from '../../db/schema.js';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { getCallerId } from './_lib.mjs';
import { faultOf } from './_faults.mjs';
import { crmReadScope } from '../../src/utils/roles.js';
import { mergedDeleteWords, mergedPutWords } from '../../src/utils/mergedDelete.js';

const nameOf = (kind, r) => (kind === 'contact' ? [r?.firstName, r?.lastName].filter(Boolean).join(' ') : r?.name) || '';

// The write's own condition: the row is not merged away (none read as not merged — a row stored before merges), or the
// record it was merged into is no longer a row of its org (that merge can never be undone).
export const notMerged = (table) => sql`(${table.mergeArchived} is not true or not exists (select 1 from ${table} s where s.id = ${table.mergedIntoId} and s.org_id = ${table.orgId}))`;

// One record of this org by id — each table read by name, so the merged-away reads guard (tests/merged-away-lists T10)
// counts what this reads.
const rowOf = (kind, id, orgId) => (kind === 'contact'
    ? db.select().from(contacts).where(and(eq(contacts.id, id), eq(contacts.orgId, orgId)))
    : db.select().from(accounts).where(and(eq(accounts.id, id), eq(accounts.orgId, orgId))));

// The refusal when the record is merged away in this org into one that still stands, else null: 409 code 'merged' in
// words naming the record it lives on in — `nameable` says whether the caller may read it (a rep: theirs or nobody's);
// when not, neither its name nor its id is said — nothing written.
export async function mergedDeleteRefusal({ kind, id, orgId, headers, nameable = () => true, words = mergedDeleteWords }) {
    const [row] = await rowOf(kind, id, orgId);
    if (!row || row.mergeArchived !== true) return null;
    const [into] = row.mergedIntoId ? await rowOf(kind, row.mergedIntoId, orgId) : [];
    if (!into) return null;
    const shown = nameable(into);
    return { statusCode: 409, headers, body: JSON.stringify({ error: words(kind, nameOf(kind, row), shown ? nameOf(kind, into) : '', { chained: into.mergeArchived === true }), code: 'merged', mergedIntoId: shown ? row.mergedIntoId : null }) };
}

// ── A save of a merged-away record, and its Undo (state §0.389; the batch plan's step 46) ────────────────────────────────

// A single save (a PUT) of a merged-away contact or account is refused as its Delete is, in a save's words: a tab loaded
// before the merge wrote onto a row no list shows — and an account's rename there carried onto the records merged away with it.
export const mergedPutRefusal = (ask) => mergedDeleteRefusal({ ...ask, words: mergedPutWords });

// Whether the caller may be told the record one was merged into: the accounts and contacts GETs' own rule — every record, or
// the caller's own by owner id and nobody's.
export async function survivorSeenBy({ userId, orgId, userRole }) {
    if (crmReadScope(userRole) === 'all') return undefined;
    const callerId = await getCallerId(userId, orgId);
    return (r) => !r.ownerId || (!!callerId && r.ownerId === callerId);
}

// An import's Overwrite: of the stored rows, the ids merged away while the record each was merged into stands in the org —
// never written, answered apart (`merged`). No row marked, nothing read.
export async function mergedAwayIds(kind, stored, orgId) {
    const away = stored.filter((r) => r.mergeArchived === true && r.mergedIntoId);
    if (!away.length) return [];
    const table = kind === 'contact' ? contacts : accounts;
    const there = await db.select({ id: table.id }).from(table).where(and(eq(table.orgId, orgId), inArray(table.id, away.map((r) => r.mergedIntoId))));
    const stands = new Set(there.map((r) => r.id));
    return away.filter((r) => stands.has(r.mergedIntoId)).map((r) => r.id);
}

// The write asks the same in its own SQL (bulkUpsert's `only`, notMerged), so a merge that landed after the read above is never
// written over; the rows it skipped come back `forbidden`. They are read once more, and one the caller may still save (`may`)
// that is merged away now is answered `merged` in its place. The rows that landed have landed: a failed read is no failed
// import — they stay `forbidden`, not saved either way.
export async function mergedApart(kind, result, merged, orgId, may) {
    if (!result.forbidden.length) return { ...result, merged };
    let late = [];
    try {
        const table = kind === 'contact' ? contacts : accounts;
        const now = await db.select({ id: table.id, ownerId: table.ownerId, mergeArchived: table.mergeArchived, mergedIntoId: table.mergedIntoId })
            .from(table).where(and(eq(table.orgId, orgId), inArray(table.id, result.forbidden)));
        late = await mergedAwayIds(kind, now.filter(may), orgId);
    } catch (err) { console.error('merged-away rows of an import not read again:', faultOf(err)); }
    return { ...result, forbidden: result.forbidden.filter((id) => !late.includes(id)), merged: [...merged, ...late] };
}

// A delete's Undo puts a merged-away record back merged away, as it was stored (D21: the restore re-sends the row as stored) —
// it came back live, a duplicate of the record it was merged into, whose merge could then never be undone. The mark is written
// only where it is true as the insert runs: a merge of this org, not undone, put this record into that one, and that one is a
// row of the org — else none, and the record comes back live, never hidden with nothing to lead to it. A body naming any other
// mark writes none. {} when the body names no mark.
export function mergeMarkBack(kind, sent, orgId) {
    const into = sent?.mergeArchived === true && typeof sent.mergedIntoId === 'string' ? sent.mergedIntoId : '';
    if (!into) return {};
    const table = kind === 'contact' ? contacts : accounts;
    const stands = sql`(select s.id from ${table} s where s.id = ${into} and s.org_id = ${orgId} and exists (select 1 from ${mergeLog} l where l.org_id = ${orgId} and l.entity_type = ${kind} and l.archived_id = ${sent.id} and l.survivor_id = ${into} and l.status = 'merged'))`;
    return { mergeArchived: sql`${stands} is not null`, mergedIntoId: stands };
}
