// bulkClient.js — the client half of 18b8. Chunked POST and PUT for the CSV
// importer, over an injected fetch.
//
// WHY THIS IS ITS OWN MODULE
// --------------------------
// These two helpers lived at module scope in ModalLayer.jsx, which imports React,
// so neither could be reached by `node --test` — and chunk size, accumulation
// across chunks and the never-throw contract are all invisible in the return
// value. A single request and four chunked ones respond identically. Same
// reasoning as netlify/functions/_bulk.mjs, which is the server half of exactly
// this rule and takes an injected `client` for exactly this reason.
//
// makeBulkClient takes the fetch function rather than importing dbFetch, so the
// recording stub in tests/bulk-client.test.mjs goes in through the front door: no
// module mocks, no --experimental flag, no window.

import { failureWords, refusalWords, heardRefusal } from './refusalWords.js';

export const BULK_CHUNK = 400;   // must match BULK_CHUNK in netlify/functions/_bulk.mjs

// An import cut by an org switch stops before its next chunk (state §0.175): the
// chunk would carry the new org's token and file the last org's rows in it. The
// caller hands in `stillOrg` — whether the org that started the import is still
// the org on screen; without one, nothing stops.
export const ORG_SWITCHED = 'Stopped: the organization changed before every row was sent.';

// A refused chunk is said in refusalWords' words (§0.249, docs/design/refusal-sweep Part 12): the server's, with the
// ref of its log line (serverErrorBody's requestId — what makes the Netlify function log for this exact failure
// findable), else "The server returned N.". It said "Bulk import failed (502)." — the receipt that draws it already
// says what did not save ("400 did not save."), so no prefix of its own.

// The owner names each chunk's answer says no member matched, or more than one did (_lib.mjs rekeyBulkOwners — an
// overwrite's; since §0.369 a bulk create refuses such a file whole: those rows were saved with no owner, or an overwrite kept its own) — kept across the chunks, each
// name once, for the receipt to say (state §0.216; Jeff, 29 Oct, Q11). They were dropped here, and no screen said them.
// A chunk refused after earlier chunks landed (state §0.365; CRITIQUE F2, Jeff, 17 Dec: "Say it, fix later"): a request
// is refused whole, but a file goes BULK_CHUNK rows a request — the rows of the chunks before it are already saved. The
// words say so beside the refusal; a file checked whole before any row is sent is filed (OPEN_ITEMS, B12c). "Were not" only
// where the refusal was heard (`heard`: a 4xx in the server's own words, heardRefusal) — any other answer proves nothing of
// this part, which may have saved (state §0.261, the unknown-save rule; the review of §0.365). "The rest" only where
// parts remain after this one (`more`; the recheck of §0.365): a refused last part leaves no rest to name.
export function withEarlierSaved(words, saved, heard = true, more = true) {
    if (!(saved > 0)) return words;
    const before = `The file is sent ${BULK_CHUNK} rows at a time: ${saved} row${saved === 1 ? '' : 's'} before this part ${saved === 1 ? 'was' : 'were'} already saved;`;
    if (heard) return `${words} ${before} ${more ? 'this part and the rest were not.' : 'this part was not.'}`;
    return `${words} ${before} this part may have been saved too${more ? ', and the rest were not sent' : ''}.`;
}

// The whole file checked before any row is sent (state §0.366; Jeff, 17 Dec, Q2: "Check whole file"): the deals import
// asks the server's dry run (`?check=true` on the bulk POST and PUT — every refusal the write would give, nothing
// written) for every part, the new rows and the overwrites, before the first write. A refusal stops the import with
// nothing sent, its rows named by their row in the file; an answer that proves nothing — thrown, a 5xx, a page, a
// wordless 4xx, a 200 that is not a check's — stops it too, nothing sent. A member deactivated between the check and
// the write still refuses a later part: §0.365's withEarlierSaved words stand for that (filed).
export const CHECK_UNPROVEN = 'The file could not be checked — nothing was imported. Try again.';

// "Nothing was imported. <the server's words> Rows N, M of the file." — the rows the refusal names (its `ids`), by
// their row in the file (`rowOfId`: id → row), each once, in order; none named, the words alone.
export function precheckWords(words, ids, rowOfId) {
    const rows = [...new Set((Array.isArray(ids) ? ids : []).map((id) => rowOfId?.get?.(id)).filter((n) => Number.isFinite(n)))].sort((a, b) => a - b);
    const named = rows.length ? ` Row${rows.length === 1 ? '' : 's'} ${rows.join(', ')} of the file.` : '';
    return `Nothing was imported. ${words}${named}`;
}

// The deals import's check: the new rows (POST) then the overwrites (PUT), each in BULK_CHUNK parts. → null when every
// part would be taken; { stopped: true } on an org switch; else { words } — nothing was sent.
export async function precheckDealImport({ checkBulk, url, newRows, overwrites, rowOfId, stillOrg }) {
    for (const [rows, method] of [[newRows, 'POST'], [overwrites, 'PUT']]) {
        if (!Array.isArray(rows) || rows.length === 0) continue;
        if (stillOrg && !stillOrg()) return { stopped: true };   // switched while the last part was checked
        const c = await checkBulk(url, rows, { method, stillOrg });
        if (c.ok) continue;
        if (c.stopped) return { stopped: true };
        return { words: c.unproven ? CHECK_UNPROVEN : precheckWords(c.error, c.ids, rowOfId) };
    }
    return null;
}

// The leads, contacts and accounts imports' check (state §0.369; PLAN step 31; Jeff, 18 Dec: "Refuse whole file"): the new
// rows asked of the bulk POST's dry run before the first write — `check` 'true' (the leads: every refusal) or 'owners'
// (the contacts and accounts: the owners, which their rows' other links wait on an earlier part for). → null when every
// part would be taken; { stopped: true } on an org switch; { words } — nothing was sent; and of the accounts, { taken } — the
// rows, by id, whose name another account has, each with why (state §0.447): left out, the rest sent.
export async function precheckImport({ checkBulk, url, rows, rowOfId, stillOrg, check = 'true' }) {
    if (!Array.isArray(rows) || rows.length === 0) return null;
    if (stillOrg && !stillOrg()) return { stopped: true };
    const c = await checkBulk(url, rows, { method: 'POST', stillOrg, check });
    if (c.ok) return c.taken?.length ? { taken: c.taken } : null;
    if (c.stopped) return { stopped: true };
    return { words: c.unproven ? CHECK_UNPROVEN : precheckWords(c.error, c.ids, rowOfId) };
}

const ownerNames = () => ({ ambiguous: new Set(), unmatched: new Set() });
const addOwners = (names, body) => {
    for (const n of Array.isArray(body?.ambiguousOwners) ? body.ambiguousOwners : []) names.ambiguous.add(n);
    for (const n of Array.isArray(body?.unmatchedOwners) ? body.unmatchedOwners : []) names.unmatched.add(n);
};
const ownersOut = (names) => ({ ambiguousOwners: [...names.ambiguous], unmatchedOwners: [...names.unmatched] });

// dbFetch returns a Response and NEVER throws on 4xx/5xx (guide 18b1), so every
// path here checks res.ok. A body that is not JSON is not an exception either —
// a proxy 502 is HTML.
const readJson = async (r) => {
    try { return await r.json(); } catch { return null; }
};

export function makeBulkClient(fetchFn) {
    if (typeof fetchFn !== 'function') {
        throw new TypeError('makeBulkClient requires a fetch function');
    }

    const report = (onProgress, offset, done, total) => {
        if (typeof onProgress === 'function') onProgress(offset + done, total);
    };

    // ── POST new records, reporting EXACTLY which ones landed ────────────────
    //
    // Never throws. Guide 18b15: an early chunk that succeeded has to reach state
    // before the failure is reported, and throwing from inside the loop discards
    // it. The caller commits `landed` first and raises second.
    const postNew = async (url, items, { onProgress, progressOffset = 0, progressTotal = items.length, stillOrg } = {}) => {
        const landed = [];
        const failed = [];
        let why = null;   // the first refused row's reason, in the server's words (state §0.420)
        const takenRows = [];   // { id, error } of each account whose name was taken since the check (state §0.447)
        const owners = ownerNames();
        // unsure (state §0.261, the unknown-save rule): the rows of the chunk whose answer proved nothing — a request that
        // threw, a 5xx, a page, a wordless 4xx — which may have saved: never counted as "did not save".
        let error = null, done = 0, unsure = 0;

        for (let i = 0; i < items.length && !error; i += BULK_CHUNK) {
            if (stillOrg && !stillOrg()) { error = ORG_SWITCHED; break; }
            const chunk = items.slice(i, i + BULK_CHUNK);
            // A chunk whose request threw (offline) ends the import with the house words, keeping what landed before it
            // (§0.249, docs/design/refusal-sweep Part 12): it threw out of the loop, so earlier chunks' rows, written
            // server-side, never reached the screen, and the importer said the raw "Failed to fetch" (18b15).
            let r;
            try { r = await fetchFn(url, { method: 'POST', body: JSON.stringify(chunk) }); } catch (e) { error = failureWords(e); unsure = chunk.length; break; }
            const body = await readJson(r);

            if (!r.ok) { error = refusalWords(r, body); if (!heardRefusal(r.status, body)) unsure = chunk.length; break; }   // the server's words with their ref, else its status (§0.249)
            addOwners(owners, body);
            why = why || (Array.isArray(body?.failed) ? body.failed.map((f) => f?.error).find((w) => typeof w === 'string' && w.trim()) : null) || null;
            for (const f of Array.isArray(body?.failed) ? body.failed : []) if (f?.code === 'nameTaken') takenRows.push({ id: f.id, error: f.error });

            if (Array.isArray(body?.insertedIds)) {
                const ids = new Set(body.insertedIds);
                for (const row of chunk) (ids.has(row.id) ? landed : failed).push(row);
            } else {
                // Older deploy with no insertedIds — fall back to the count.
                const n = body?.inserted ?? chunk.length;
                landed.push(...chunk.slice(0, n));
                failed.push(...chunk.slice(n));
            }

            done += chunk.length;
            report(onProgress, progressOffset, done, progressTotal);
        }
        // `attempted` is the caller's whole list. Rows in chunks after a fatal
        // error were never sent, and reporting only `failed` would omit them.
        return { landed, failed, error, why, takenRows, attempted: items.length, unsure, ...ownersOut(owners) };
    };

    // ── PUT overwrites, reporting exactly which ids the server accepted ──────
    //
    // Never throws — the previous version threw from inside its own loop, so a
    // failure on chunk 3 discarded the accumulated counts from chunks 1 and 2
    // even though those rows were already written server-side. That is the exact
    // shape 18b15 forbids for postNew; it was live here.
    //
    // `appliedIds` is the point of this function. bulkUpsert partitions each
    // chunk into notFound / forbidden / eligible and reports the first two as id
    // arrays, so the ids that actually took are (sent − notFound − forbidden).
    // The caller applies local state from exactly those and nothing else.
    //
    // If that derivation disagrees with the server's own `updated` count, the
    // chunk's ids are EXCLUDED rather than guessed at, and counted as a
    // discrepancy. Applying an ambiguous set is how the UI came to show records
    // that were never written; the honest answer is that this chunk's outcome is
    // unknown and a refresh will settle it.
    const putBulk = async (url, items, { onProgress, progressOffset = 0, progressTotal = items.length, stillOrg } = {}) => {
        const appliedIds = [];
        const notFound = [];
        const forbidden = [];
        const merged = [];   // merged away since the list was read — never written (state §0.389)
        const owners = ownerNames();
        let updated = 0, discrepancy = 0, error = null, done = 0, unsure = 0;   // unsure: as postNew's (§0.261)

        for (let i = 0; i < items.length && !error; i += BULK_CHUNK) {
            if (stillOrg && !stillOrg()) { error = ORG_SWITCHED; break; }
            const chunk = items.slice(i, i + BULK_CHUNK);
            let r;   // as postNew's: a chunk whose request threw ends the run, keeping what was applied (§0.249)
            try { r = await fetchFn(url, { method: 'PUT', body: JSON.stringify(chunk) }); } catch (e) { error = failureWords(e); unsure = chunk.length; break; }
            const body = await readJson(r);

            if (!r.ok) { const heard = heardRefusal(r.status, body); error = withEarlierSaved(refusalWords(r, body), updated, heard, i + BULK_CHUNK < items.length); if (!heard) unsure = chunk.length; break; }   // as postNew's (§0.249, §0.261); the rows saved before it said (§0.365)
            addOwners(owners, body);

            const chunkNotFound  = Array.isArray(body?.notFound)  ? body.notFound  : [];
            const chunkForbidden = Array.isArray(body?.forbidden) ? body.forbidden : [];
            const chunkMerged    = Array.isArray(body?.merged)    ? body.merged    : [];
            const chunkUpdated   = body?.updated || 0;

            const rejected = new Set([...chunkNotFound, ...chunkForbidden, ...chunkMerged]);
            const applied  = chunk.map(row => row.id).filter(id => !rejected.has(id));

            notFound.push(...chunkNotFound);
            forbidden.push(...chunkForbidden);
            merged.push(...chunkMerged);
            updated += chunkUpdated;

            if (applied.length === chunkUpdated) {
                appliedIds.push(...applied);
            } else {
                discrepancy += Math.abs(applied.length - chunkUpdated);
            }

            done += chunk.length;
            report(onProgress, progressOffset, done, progressTotal);
        }
        return { appliedIds, updated, notFound, forbidden, merged, discrepancy, error, attempted: items.length, unsure, ...ownersOut(owners) };
    };

    // ── The dry run: every part asked, nothing written (state §0.366) ─────────
    //
    // Never throws. → { ok: true, taken } when every part answered a check's 200 ({ checked: n } for its n rows) — taken, the
    // accounts' { id, error } of every part (state §0.447; none from a server that names none); else the first part's stop:
    // a refusal heard in the server's words { error, ids }, an answer that proves nothing { unproven }, an org switch
    // { stopped }.
    // `check`: 'true' (every refusal) or 'owners' (the owners alone — state §0.369).
    const checkBulk = async (url, items, { method = 'PUT', stillOrg, check = 'true' } = {}) => {
        const taken = [];
        for (let i = 0; i < items.length; i += BULK_CHUNK) {
            if (stillOrg && !stillOrg()) return { ok: false, stopped: true, error: ORG_SWITCHED };
            const chunk = items.slice(i, i + BULK_CHUNK);
            let r;
            try { r = await fetchFn(`${url}?check=${check === 'owners' ? 'owners' : 'true'}`, { method, body: JSON.stringify(chunk) }); } catch { return { ok: false, unproven: true }; }
            const body = await readJson(r);
            if (!r.ok) {
                if (!heardRefusal(r.status, body)) return { ok: false, unproven: true };
                return { ok: false, error: refusalWords(r, body), ids: Array.isArray(body?.ids) ? body.ids : [] };
            }
            // A 200 that is no check's answer proves nothing of the check — never read as "would be taken".
            if (body?.checked !== chunk.length) return { ok: false, unproven: true };
            if (Array.isArray(body.taken)) taken.push(...body.taken);
        }
        return { ok: true, taken };
    };

    return { postNew, putBulk, checkBulk };
}
