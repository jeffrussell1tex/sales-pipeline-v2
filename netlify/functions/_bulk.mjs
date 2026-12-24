// _bulk.mjs — chunking and isolation policy for bulk writes.
//
// Deliberately free of any db import. `_lib.mjs` pulls in ../../db/index.js,
// which is TypeScript, so anything living there can only be tested under `tsx` —
// i.e. in `npm run test:int`, which needs a real database and does NOT run in the
// gates job. A rule nobody can test in CI is a rule that quietly stops holding.
// Everything here is pure policy over an injected client, so it runs under plain
// `node --test` alongside the rest of the suite.
//
// CHUNK x columns must stay under the Postgres ceiling of 65,535 bind parameters.
// 400 x ~37 = ~14,800, leaving room for the schema to roughly quadruple.
import { and, eq, inArray, sql } from 'drizzle-orm';
// The ownership POLICY lives in one place and is applied here too. Both modules
// are pure, so importing costs nothing and removes the possibility of the bulk
// path and the single-record path disagreeing -- which is exactly what happened.
import { mayMutate, isAppUserId } from './_ownership.mjs';
import { misfitOf } from '../../src/utils/columnFit.js';
import { faultOf } from './_faults.mjs';

export const BULK_CHUNK = 400;

// ── ownerMayWrite ────────────────────────────────────────────────────────────
// mayMutate, in the write's own SQL (state §0.275; OPEN_ITEMS §4.8, §0.273's found (1)): the row as it stands when
// the write runs is unassigned, or the caller's. A rep's write was checked by a read (assertOwnership, or the bulk
// path's read below) and then ran with no owner in its filter — a reassignment landing between let a rep delete or
// save over a row no longer theirs. With this in the write's WHERE (or an upsert's setWhere), a row reassigned since
// the check is touched by nothing. The same rule as mayMutate, case for case: blank or spaces only is unassigned; an
// owned row needs a caller with an app id, compared trimmed; a caller with no app id writes only unassigned rows.
// btrim trims spaces where JS trim() trims every whitespace: an owner id padded with a tab reads as owned here, and the
// write refuses where mayMutate would allow; and mayMutate compares the caller's id as given, the SQL too — so an owner
// and a caller both ending in a tab match here and not there. Neither can arise from the app (every id is 'usr_' and
// a UUID), and the write never runs alone: mayMutate's read has passed first, so the two together never allow more
// than mayMutate does. Never for an Admin or Manager (canSeeAll): the caller passes no filter.
export function ownerMayWrite(column, callerId) {
    const unassigned = sql`coalesce(btrim(${column}), '') = ''`;
    return isAppUserId(callerId) ? sql`(${unassigned} or btrim(${column}) = ${callerId})` : unassigned;
}

// ownerMayWrite narrowed by the read rule (state §0.365, the review): where the caller may not READ a row nobody owns (a
// rep whose org hides unassigned deals from reps — _dealAccess.mjs readHeldWrite), the write is held to rows that are the
// caller's own, so a row whose owner was taken off between the read rule's check and the write is touched by nothing. A
// caller with no app id writes none. The same compare as ownerMayWrite's owned arm.
export function ownerOnlyWrite(column, callerId) {
    return isAppUserId(callerId) ? sql`btrim(${column}) = ${callerId}` : sql`false`;
}

// ── bulkInsert ───────────────────────────────────────────────────────────────
// The INSERT half of the same problem. bulkUpsert fixed the PUT path last
// session; POST was still `db.insert(t).values(allRows)` — ONE statement for
// every row in the import (18b8):
//
//   - above ~1,872 accounts / ~1,771 contacts it exceeds the Postgres 65,535
//     bind-parameter ceiling and fails outright;
//   - and being one statement, it is atomic — a single bad row (an over-length
//     field, a repeated id) rolls back the entire import with nothing saved and
//     no indication of which row was at fault.
//
// `onConflictDoNothing()` did NOT mitigate that, despite the comment claiming it
// "skips duplicates instead of erroring". The only unique constraint is the id
// primary key and every id is a fresh crypto.randomUUID() from the client, so the
// clause could never fire. It is removed rather than replaced: deduping by name
// at insert time would fight the smart-merge tooling that already owns that
// decision, and a clause that cannot fire is worse than none — it reads as
// protection that was never there.
//
// ISOLATION BY BISECTION, not row-by-row.
// A failed chunk is split in half and each half retried, recursing to a single
// row. One bad row in a 400-row chunk costs ~9 extra statements instead of 400 —
// which matters because 400 round-trips at ~30ms is 12s against a 10s Netlify
// function timeout, i.e. the "safe" fallback would itself have been the outage.
//
// DEADLINE. Every path is bounded by a wall-clock budget. Whatever has landed is
// reported honestly and the remainder comes back as failed-not-attempted, so the
// client can tell the user exactly which rows to re-import. A truthful partial
// result beats a 502 that says nothing about what was written.
//
// `client` is a test seam. Chunk sizes, bisection depth and the deadline are all
// properties of the TRAFFIC, invisible in the return value — a single statement
// and four chunked ones produce an identical response. tests/bulk-insert.test.mjs
// passes a recording stub and asserts on the statements issued. It defaults to
// the real db, so no caller passes it.
export const BULK_INSERT_BUDGET_MS = 7500;   // Netlify hard-kills at 10s; leave headroom

// `claim` (state §0.376): the statements each write's batch opens with — what the rows were decided by, still so. Refused
// (1 / 0: 22012), nothing of that batch lands: thrown while none has landed, for the caller to decide again; else said on
// the rows left, in `claimWords` (the stages' unless the caller hands its own — the accounts import, state §0.395).
const CLAIM_REFUSED = 'Your stages were changed while this was saving — import these rows again.';
const claimLost = (claim, err) => !!claim && String(err?.cause?.code || err?.code || '') === '22012';
const landing = async (client, claim, statement) => (claim ? (await client.batch([...claim(), statement])).at(-1) : statement);

export async function bulkInsert({ table, rows, orgId, budgetMs = BULK_INSERT_BUDGET_MS, client, claim = null, claimWords = CLAIM_REFUSED }) {
    if (!Array.isArray(rows) || rows.length === 0) {
        return { inserted: 0, insertedIds: [], failed: [], timedOut: false };
    }

    const deadline = Date.now() + budgetMs;
    const insertedIds = [];
    const failed = [];
    let timedOut = false;

    // orgId is stamped here and never taken from the payload, so a caller cannot
    // write into another tenant by putting an orgId in the CSV.
    // A row its table cannot hold is said in words and never sent (state §0.419): the rest land, as they did.
    const stamped = [];
    for (const r of rows) {
        const misfit = misfitOf(table, r);
        if (misfit) failed.push({ id: r.id ?? null, error: misfit.error, field: misfit.field });
        else stamped.push({ ...r, orgId });
    }

    const attempt = async (slice) => {
        if (slice.length === 0) return;
        if (Date.now() > deadline) {
            timedOut = true;
            for (const r of slice) failed.push({ id: r.id ?? null, error: 'Not attempted — the import exceeded its time budget.' });
            return;
        }
        try {
            const done = await landing(client, claim, client.insert(table).values(slice).returning({ id: table.id }));
            for (const d of done) insertedIds.push(d.id);
        } catch (err) {
            if (claimLost(claim, err)) {
                if (!insertedIds.length) throw err;
                for (const r of slice) failed.push({ id: r.id ?? null, error: claimWords });
                return;
            }
            if (slice.length === 1) {
                // The message is the driver's own and can carry column values: its kind and code are logged
                // (faultOf, state §0.449), and it is answered in the app's words alone (state §0.419).
                console.error('bulkInsert row failed', slice[0]?.id, faultOf(err));
                failed.push({ id: slice[0]?.id ?? null, error: String(err?.cause?.code || err?.code || '') === '23505' ? 'That id is already in use.' : 'This row could not be saved.' });
                return;
            }
            const mid = Math.floor(slice.length / 2);
            await attempt(slice.slice(0, mid));
            await attempt(slice.slice(mid));
        }
    };

    for (let i = 0; i < stamped.length; i += BULK_CHUNK) {
        await attempt(stamped.slice(i, i + BULK_CHUNK));
    }

    return { inserted: insertedIds.length, insertedIds, failed, timedOut };
}

// ── bulkUpsert ───────────────────────────────────────────────────────────────
// The UPDATE half. Moved here from _lib.mjs after it shipped a 500 that no test
// in the gates job could have caught, for the reason given at the top of this
// file: _lib.mjs imports db/index.js, which is TypeScript.
//
// Contract, unchanged:
//  - PUT is strictly an update. Rows whose id is not already present in this org
//    come back as `notFound`; the upsert half can never create a record.
//  - `setWhere` pins org_id, so an id belonging to another tenant is not updated
//    even if it were guessed.
//  - ownership is resolved once for the whole batch rather than per row.
//  - CHUNK x columns stays under the 65,535 bind-parameter ceiling.
export const BULK_IMMUTABLE = new Set(['id', 'orgId', 'createdAt']);

// Columns the INSERT arm cannot omit: NOT NULL with no database default.
//
// This is the crux of the 500. `INSERT ... ON CONFLICT DO UPDATE` is an INSERT
// first: Postgres forms the candidate tuple and checks its constraints BEFORE it
// resolves the conflict and switches to the update. So every NOT NULL column
// without a default must be present in the values -- even for a row that already
// exists and will only ever be updated.
//
// `opportunities.pipelineId` is exactly that, and once partial rows stopped
// sending it (correctly -- a CSV does not describe which pipeline a deal is in),
// every bulk overwrite 500'd on a NOT NULL violation.
//
// The fix is NOT to send it back as a value the caller invented. It is to
// backfill it FROM THE ROW THAT ALREADY EXISTS, and to keep it out of the SET
// clause, so the tuple can form and the update still writes only what the caller
// supplied.
const requiredColumns = (table) =>
    Object.keys(table).filter((k) => {
        const c = table[k];
        return c && c.name && c.notNull && !c.hasDefault && !BULK_IMMUTABLE.has(k);
    });

// OWNERSHIP KEYS ON IDS. `ownerColumn` is the table's `ownerId` column and
// `callerId` is the caller's `users.id`, both resolved by the endpoint through
// _ownership.mjs and _lib.mjs. The previous parameter was `callerName` and
// compared display names, which meant a renamed user lost every row they owned
// and two users sharing a name shared each other's.
//
// `canSeeAll` is an EXPLICIT parameter and defaults to false.
//
// It used to be encoded as `callerName === null`, with the comment "callerName
// null means the caller may edit everything (canSeeAll role)". But null is also
// what the caller resolver returns when it CANNOT IDENTIFY the caller, so one
// value carried two opposite meanings -- "trusted, skip the check" and "unknown,
// check nothing is possible" -- and the permissive one won:
//
//     if (callerName !== null && prior.owner && prior.owner !== callerName)
//
// An unidentifiable caller skipped the branch entirely and could overwrite every
// owned row in the org. Unreachable while every caller resolved to a name; the
// identity split made it reachable, and an integration test caught it live.
//
// This is the same defect as `ownerColumn: undefined` documented at the top of
// _ownership.mjs -- a falsy value read as "no restriction" by the guard. Guide
// 18b19: where a lookup feeds an authorization decision, absence must be an
// error or a refusal, never a permission.
//
// The default is false, so a caller that forgets to pass it refuses Admins on
// the bulk path rather than authorizing everyone. That is visible and annoying;
// the other direction is silent and unbounded.
// Whether the row a batch writes is one of these, in its SET clause.
export const amongRows = (ids) => sql`jsonb_exists(${JSON.stringify(ids)}::jsonb, excluded.id)`;
export async function bulkUpsert({ table, rows, orgId, ownerColumn = null, callerId = null, canSeeAll = false, client, extraSet = null, stands = null, claim = null, only = null }) {
    const db = client;
    if (!Array.isArray(rows) || rows.length === 0) return { updated: 0, notFound: [], forbidden: [] };

    const ids = rows.map(r => r.id).filter(Boolean);
    if (ids.length !== rows.length) {
        const err = new Error('every row in a bulk update requires an id');
        err.statusCode = 400;
        throw err;
    }

    // One query establishes existence, ownership AND the NOT NULL backfill for
    // the whole batch. Reading the required columns here is what lets a partial
    // payload through without inventing values for the columns it omits.
    const required = requiredColumns(table);
    const projection = { id: table.id };
    if (ownerColumn) projection.ownerId = ownerColumn;
    for (const k of required) projection[k] = table[k];

    const existing = await db.select(projection).from(table)
        .where(and(eq(table.orgId, orgId), inArray(table.id, ids)));
    const byId = new Map(existing.map(r => [r.id, r]));

    const notFound = [];
    const forbidden = [];
    const eligible = [];
    for (const row of rows) {
        const prior = byId.get(row.id);
        if (!prior) { notFound.push(row.id); continue; }
        // One policy, shared with assertOwnership. An unassigned row is mutable
        // by anyone; an owned row needs a caller whose id matches it; a caller
        // with no roster row owns nothing and is refused.
        //
        // Ownership compares IDS now, not display names. Passing a name here
        // would compare a name against a usr_<uuid> -- two non-null strings that
        // can never be equal -- and every owned row in every batch would be
        // refused. mayMutate warns rather than silently refusing, precisely so
        // that mistake is visible instead of looking like the gate working.
        // A projection that did not come back is a BUG, not an answer.
        //
        //   undefined  the SELECT never returned the column
        //   null       the row is genuinely unowned
        //
        // Those resolved identically until now, and the permissive one won: an
        // undefined ownerId read as "unassigned" and made every owned row in the
        // batch writable by anyone. That is 18b20 inside the function 18b20 was
        // written about, and it is not hypothetical -- a stale test fixture
        // projecting the OLD key produced exactly this and three security tests
        // went green-to-red only because they asserted the outcome directly.
        if (ownerColumn && !('ownerId' in prior)) {
            throw new Error(
                `bulkUpsert: an ownerColumn was supplied but the projection returned no ownerId for row '${prior.id}'. ` +
                `Refusing to treat a missing projection as an unowned record.`
            );
        }
        if (!mayMutate({ ownerId: prior.ownerId, callerId, canSeeAll })) {
            forbidden.push(row.id); continue;
        }
        eligible.push(row);
    }
    if (eligible.length === 0) return { updated: 0, notFound, forbidden };

    // The SET clause is derived from the columns the CALLER supplied, before any
    // backfill. That is what makes a partial PUT non-destructive (18b13): a
    // column the payload never mentioned is never written.
    const cols = [...new Set(eligible.flatMap(Object.keys))]
        .filter(k => !BULK_IMMUTABLE.has(k) && table[k]?.name);
    const set = Object.fromEntries(cols.map(k => [k, sql`excluded.${sql.identifier(table[k].name)}`]));
    // A cell its row does not name was filled from the row as READ (partialRows): the stored one stands in the write itself
    // (state §0.376) — one changed since the read was written back. stands: { column: the ids of such rows }.
    for (const [k, idsOf] of Object.entries(stands || {})) if (set[k] && idsOf.length) set[k] = sql`(case when ${amongRows(idsOf)} then ${table[k]} else ${set[k]} end)`;
    // A column the write itself works out from the row as stored — a deal's stage and close-date moves (state
    // §0.239): one expression for the batch, each row's own values read in it (the row as stored, `excluded`).
    for (const [k, expr] of Object.entries(extraSet || {})) if (table[k]?.name) set[k] = expr;
    set.updatedAt = sql`now()`;

    // Backfill runs only on the VALUES, never on SET. These columns exist solely
    // so the candidate tuple can be formed; the ON CONFLICT branch discards them.
    const backfill = (row) => {
        const prior = byId.get(row.id);
        const out = { ...row, orgId };
        for (const k of required) {
            if (!(k in out) && prior && prior[k] !== undefined) out[k] = prior[k];
        }
        return out;
    };

    // A rep's rows are written only while still theirs or nobody's (state §0.275): the read above is the check, and
    // a row reassigned since is touched by nothing — counted forbidden, as the read would have found it.
    // `only`: the endpoint's own condition on the stored row, held in the same place (a record merged away since — state §0.389).
    const mine = (ownerColumn && !canSeeAll) ? ownerMayWrite(ownerColumn, callerId) : undefined;
    let updated = 0;
    const written = new Set();
    const statementOf = (chunk) => db.insert(table).values(chunk)
        .onConflictDoUpdate({ target: table.id, setWhere: and(eq(table.orgId, orgId), mine, only ?? undefined), set })
        .returning({ id: table.id });
    const chunks = [];
    for (let i = 0; i < eligible.length; i += BULK_CHUNK) chunks.push(eligible.slice(i, i + BULK_CHUNK).map(backfill));
    // Under a claim every chunk rides one batch (state §0.376): the rows land together or not at all — a claim refused after a
    // chunk landed would leave rows written that the request then reports as never sent.
    const claims = claim ? claim() : [];
    const answers = [];
    if (claims.length) answers.push(...(await db.batch([...claims, ...chunks.map(statementOf)])).slice(claims.length));
    else for (const chunk of chunks) answers.push(await statementOf(chunk));
    for (const done of answers) {
        updated += done.length;
        for (const d of done) written.add(d.id);
    }
    for (const row of eligible) if (!written.has(row.id)) forbidden.push(row.id);
    return { updated, notFound, forbidden };
}
