// bulkClient is the client half of 18b8, and — exactly like bulkInsert — every
// property that makes it correct is invisible from the outside. You cannot tell a
// chunked PUT from a single one by looking at the return value, and you cannot
// tell "accumulated across chunks" from "threw on the first failure" without
// watching the traffic. So the fake fetch below records every request issued, and
// these tests assert on the SHAPE of the traffic.
//
// The behaviours being pinned are the ones that shipped broken:
//   - saveBulk threw from inside its own loop, discarding the counts from chunks
//     that had already been written server-side (18b15 forbids this for postNew;
//     it was live in the PUT half)
//   - the opportunities overwrite path bypassed chunking entirely, sending one
//     request for the whole file and reading the body only on failure, so
//     `updated`, `notFound` and `forbidden` were discarded and an overwrite that
//     matched zero ids rendered as success
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBulkClient, BULK_CHUNK, precheckDealImport, precheckImport, precheckWords, CHECK_UNPROVEN, ORG_SWITCHED } from '../src/utils/bulkClient.js';

// ── fake fetch ───────────────────────────────────────────────────────────────
// Records each request and replays a queued response. A response is
// { ok, status, body } and the queue is consumed in order; when it runs out the
// default responder answers.
const requests = [];
let queue = [];
let responder = null;

const fakeFetch = async (url, options) => {
    const rows = JSON.parse(options.body);
    requests.push({ url, method: options.method, ids: rows.map(r => r.id), size: rows.length });
    const spec = queue.length ? queue.shift() : responder(rows);
    return {
        ok: spec.ok !== false,
        status: spec.status || (spec.ok === false ? 500 : 200),
        json: async () => {
            if (spec.nonJson) throw new SyntaxError('Unexpected token < in JSON');
            return spec.body;
        },
    };
};

const reset = (defaultResponder) => {
    requests.length = 0;
    queue = [];
    responder = defaultResponder;
};

const rows = (n, prefix = 'r') => Array.from({ length: n }, (_, i) => ({ id: `${prefix}${i}`, name: `Row ${i}` }));

// Server behaviours worth naming.
const insertsAll   = (sent) => ({ body: { insertedIds: sent.map(r => r.id) } });
const updatesAll   = (sent) => ({ body: { updated: sent.length, notFound: [], forbidden: [] } });

const client = () => makeBulkClient(fakeFetch);

// ── construction ─────────────────────────────────────────────────────────────

test('makeBulkClient refuses a non-function fetch rather than failing at the first request', () => {
    assert.throws(() => makeBulkClient(undefined), TypeError);
    assert.throws(() => makeBulkClient({ post: true }), TypeError);
});

// ── chunking ─────────────────────────────────────────────────────────────────

test('putBulk sends 1,000 overwrites as 3 chunks of at most 400, not one request', async () => {
    reset(updatesAll);
    await client().putBulk('/x', rows(1000));
    assert.equal(requests.length, 3);
    assert.deepEqual(requests.map(r => r.size), [400, 400, 200]);
    assert.ok(requests.every(r => r.size <= BULK_CHUNK));
});

test('postNew sends 1,000 new records as 3 chunks of at most 400', async () => {
    reset(insertsAll);
    await client().postNew('/x', rows(1000));
    assert.equal(requests.length, 3);
    assert.deepEqual(requests.map(r => r.size), [400, 400, 200]);
});

test('an empty list issues no request at all', async () => {
    reset(updatesAll);
    const r = await client().putBulk('/x', []);
    assert.equal(requests.length, 0);
    assert.equal(r.attempted, 0);
    assert.equal(r.updated, 0);
});

// ── never throw, and keep what already landed ────────────────────────────────

test('putBulk does not throw when a middle chunk fails, and keeps the earlier chunks', async () => {
    reset(updatesAll);
    queue = [
        { body: { updated: 400, notFound: [], forbidden: [] } },
        { ok: false, status: 500, body: { error: 'db timeout', requestId: 'req_9' } },
    ];
    const r = await client().putBulk('/x', rows(1000));

    // The counts from chunk 1 survive — those rows are already written.
    assert.equal(r.updated, 400);
    assert.equal(r.appliedIds.length, 400);
    // Chunk 3 was never sent, so it stopped rather than continuing blindly.
    assert.equal(requests.length, 2);
    // attempted is the caller's whole list, so the shortfall is honest: 600, not 400.
    assert.equal(r.attempted, 1000);
    assert.match(r.error, /db timeout/);
    assert.match(r.error, /req_9/, 'requestId must reach the message so the function log is findable');
});

test('postNew does not throw when a middle chunk fails, and keeps the earlier chunks', async () => {
    reset(insertsAll);
    queue = [
        { body: { insertedIds: rows(400).map(r => r.id) } },
        { ok: false, status: 503, body: { error: 'upstream unavailable' } },
    ];
    const r = await client().postNew('/x', rows(1000));
    assert.equal(r.landed.length, 400);
    assert.equal(r.attempted, 1000);
    assert.match(r.error, /upstream unavailable/);
});

test('a non-JSON error body does not become an exception', async () => {
    reset(updatesAll);
    queue = [{ ok: false, status: 502, nonJson: true }];
    const r = await client().putBulk('/x', rows(10));
    assert.match(r.error, /502/);
    assert.equal(r.updated, 0);
});

// ── appliedIds: the ids the server actually accepted ─────────────────────────

test('appliedIds excludes notFound and forbidden ids', async () => {
    reset(() => ({ body: { updated: 3, notFound: ['r1'], forbidden: ['r4'] } }));
    const r = await client().putBulk('/x', rows(5));
    assert.deepEqual(r.appliedIds, ['r0', 'r2', 'r3']);
    assert.equal(r.notFound.length, 1);
    assert.equal(r.forbidden.length, 1);
    assert.equal(r.updated, 3);
});

test('every id rejected means nothing is applied and nothing is reported as updated', async () => {
    reset((sent) => ({ body: { updated: 0, notFound: sent.map(r => r.id), forbidden: [] } }));
    const r = await client().putBulk('/x', rows(5));
    assert.deepEqual(r.appliedIds, []);
    assert.equal(r.updated, 0);
    assert.equal(r.attempted, 5);
    // This is the case the opportunities path used to render as "3 overwritten".
    assert.equal(r.attempted - r.updated, 5);
});

test('a chunk whose count disagrees with its own id lists is excluded, not guessed at', async () => {
    // Server says 5 updated but names one as notFound — the two cannot both be
    // true for a 5-row chunk. Applying 4 ids would be a guess.
    reset(() => ({ body: { updated: 5, notFound: ['r1'], forbidden: [] } }));
    const r = await client().putBulk('/x', rows(5));
    assert.deepEqual(r.appliedIds, [], 'an inconsistent chunk contributes no ids');
    assert.equal(r.discrepancy, 1);
});

test('a discrepancy in one chunk does not poison the others', async () => {
    reset(updatesAll);
    queue = [
        { body: { updated: 400, notFound: [], forbidden: [] } },
        { body: { updated: 999, notFound: [], forbidden: [] } },   // nonsense
        { body: { updated: 200, notFound: [], forbidden: [] } },
    ];
    const r = await client().putBulk('/x', rows(1000));
    assert.equal(r.appliedIds.length, 600, 'chunks 1 and 3 still apply');
    assert.ok(r.discrepancy > 0);
    assert.equal(r.error, null, 'a discrepancy is not a transport failure');
});

test('a server that omits notFound/forbidden entirely is treated as all-applied', async () => {
    // Older deploy, or an endpoint that returns only a count.
    reset((sent) => ({ body: { updated: sent.length } }));
    const r = await client().putBulk('/x', rows(3));
    assert.deepEqual(r.appliedIds, ['r0', 'r1', 'r2']);
    assert.equal(r.discrepancy, 0);
});

// ── postNew id partitioning ──────────────────────────────────────────────────

test('postNew partitions by insertedIds, not by count', async () => {
    // r1 and r3 did not insert. A count-based fallback would wrongly claim the
    // FIRST two landed; the ids say otherwise.
    reset(() => ({ body: { insertedIds: ['r0', 'r2', 'r4'] } }));
    const r = await client().postNew('/x', rows(5));
    assert.deepEqual(r.landed.map(x => x.id), ['r0', 'r2', 'r4']);
    assert.deepEqual(r.failed.map(x => x.id), ['r1', 'r3']);
});

test('postNew falls back to the count when a deploy predates insertedIds', async () => {
    reset(() => ({ body: { inserted: 2 } }));
    const r = await client().postNew('/x', rows(3));
    assert.equal(r.landed.length, 2);
    assert.equal(r.failed.length, 1);
});

// ── progress ─────────────────────────────────────────────────────────────────

test('progress is reported per chunk against the caller-supplied total, with an offset', async () => {
    reset(updatesAll);
    const seen = [];
    await client().putBulk('/x', rows(900), {
        onProgress: (done, total) => seen.push([done, total]),
        progressOffset: 100,
        progressTotal: 1000,
    });
    assert.deepEqual(seen, [[500, 1000], [900, 1000], [1000, 1000]]);
});

test('a failing chunk stops reporting progress rather than reporting completion', async () => {
    reset(updatesAll);
    queue = [
        { body: { updated: 400, notFound: [], forbidden: [] } },
        { ok: false, status: 500, body: { error: 'boom' } },
    ];
    const seen = [];
    await client().putBulk('/x', rows(1000), { onProgress: (d, t) => seen.push([d, t]) });
    assert.deepEqual(seen, [[400, 1000]], 'progress must not tick for a chunk that failed');
});

// ── method ───────────────────────────────────────────────────────────────────

test('postNew POSTs and putBulk PUTs', async () => {
    reset(insertsAll);
    await client().postNew('/x', rows(1));
    assert.equal(requests[0].method, 'POST');
    reset(updatesAll);
    await client().putBulk('/x', rows(1));
    assert.equal(requests[0].method, 'PUT');
});

// ── the dry run (state §0.366, Q2 "Check whole file") ──────────────────────
// The deals import asks every part, the new rows and the overwrites, with `?check=true` before the first write: the
// server answers { checked: n } for a part it would take whole, or the write's own refusal, nothing written.

const checks = (sent) => ({ body: { checked: sent.length } });

test('checkBulk asks every part with ?check=true, in BULK_CHUNK parts, by the method named — and nothing else', async () => {
    reset(checks);
    assert.deepEqual(await client().checkBulk('/.netlify/functions/opportunities', rows(1000), { method: 'POST' }), { ok: true, taken: [] });
    assert.deepEqual(requests.map((r) => [r.url, r.method, r.size]), [
        ['/.netlify/functions/opportunities?check=true', 'POST', 400], ['/.netlify/functions/opportunities?check=true', 'POST', 400], ['/.netlify/functions/opportunities?check=true', 'POST', 200]]);
    reset(checks);
    await client().checkBulk('/x', rows(1));
    assert.equal(requests[0].method, 'PUT', 'a PUT unless named');
});

test('checkBulk and postNew hand on the accounts whose name is taken, over every part — the check\'s list, and a write\'s failed rows of that code alone (state §0.447)', async () => {
    reset((sent) => ({ body: { checked: sent.length, taken: [{ id: sent[0].id, error: 'Taken.' }] } }));
    const taken = [{ id: 'r0', error: 'Taken.' }, { id: 'r400', error: 'Taken.' }];
    assert.deepEqual(await client().checkBulk('/accounts', rows(500), { method: 'POST', check: 'owners' }), { ok: true, taken });
    assert.deepEqual(await precheckImport({ checkBulk: client().checkBulk, url: '/accounts', rows: rows(500), check: 'owners' }), { taken });
    reset(checks);
    assert.equal(await precheckImport({ checkBulk: client().checkBulk, url: '/accounts', rows: rows(2), check: 'owners' }), null, 'none named: nothing to leave out');
    reset((sent) => ({ body: { insertedIds: sent.slice(2).map((r) => r.id), failed: [{ id: sent[0].id, error: 'Taken.', code: 'nameTaken' }, { id: sent[1].id, error: 'Too long.' }] } }));
    const r = await client().postNew('/accounts', rows(500));
    assert.deepEqual([r.takenRows, r.failed.map((x) => x.id)], [taken, ['r0', 'r1', 'r400', 'r401']]);
});

test('checkBulk: a refusal heard in the server\'s words stops at its part, naming its ids; the parts after are never asked', async () => {
    reset(checks);
    queue = [{ body: { checked: 400 } }, { ok: false, status: 400, body: { error: 'Karen Russell is not an active member here.', ids: ['r401', 'r405'] } }];
    const c = await client().checkBulk('/x', rows(1000), { method: 'PUT' });
    assert.deepEqual(c, { ok: false, error: 'Karen Russell is not an active member here.', ids: ['r401', 'r405'] });
    assert.equal(requests.length, 2, 'the third part never asked');
    reset(checks);
    queue = [{ ok: false, status: 409, body: { error: 'Two members are named Pat.' } }];
    assert.deepEqual(await client().checkBulk('/x', rows(3)), { ok: false, error: 'Two members are named Pat.', ids: [] }, 'no ids: the words alone');
});

test('checkBulk: an answer that proves nothing is never "would be taken" — thrown, a 5xx, a page, a wordless 4xx, a 200 that is no check\'s', async () => {
    const unproven = { ok: false, unproven: true };
    for (const spec of [{ ok: false, status: 500, body: { error: 'Internal server error' } }, { ok: false, status: 502, nonJson: true },
        { ok: false, status: 400, body: {} }, { body: { updated: 3, notFound: [], forbidden: [] } }, { body: { checked: 2 } }, { body: null }]) {
        reset(checks);
        queue = [spec];
        assert.deepEqual(await client().checkBulk('/x', rows(3)), unproven, JSON.stringify(spec));
    }
    // An old server (before §0.366) answers ?check=true as the write itself: its 200 holds no `checked` — unproven.
    reset(updatesAll);
    assert.deepEqual(await client().checkBulk('/x', rows(3)), unproven, 'a write\'s answer is no check\'s');
    const thrower = makeBulkClient(async () => { throw new TypeError('Failed to fetch'); });
    assert.deepEqual(await thrower.checkBulk('/x', rows(3)), unproven, 'thrown');
});

test('checkBulk: an org switch before a part stops it, that part never sent', async () => {
    reset(checks);
    let asked = 0;
    const c = await client().checkBulk('/x', rows(900), { stillOrg: () => (asked++ < 2) });
    assert.deepEqual(c, { ok: false, stopped: true, error: ORG_SWITCHED });
    assert.equal(requests.length, 2, 'two parts asked, the third stopped');
});

test('precheckWords: "Nothing was imported." with the server\'s words and the rows the refusal names, by their row in the file, each once, in order', () => {
    const rowOfId = new Map([['a', 7], ['b', 3], ['c', 3]]);
    assert.equal(precheckWords('No such member.', ['a', 'b', 'c', 'zz'], rowOfId), 'Nothing was imported. No such member. Rows 3, 7 of the file.');
    assert.equal(precheckWords('No such member.', ['a'], rowOfId), 'Nothing was imported. No such member. Row 7 of the file.');
    assert.equal(precheckWords('No such member.', [], rowOfId), 'Nothing was imported. No such member.');
    assert.equal(precheckWords('No such member.', undefined, undefined), 'Nothing was imported. No such member.');
});

test('precheckDealImport: the new rows (POST) then the overwrites (PUT); the first stop answers, the rest never asked; every part taken answers null', async () => {
    const asked = [];
    const fake = (answers) => async (url, rs, { method }) => { asked.push([url, method, rs.length]); return answers.shift() ?? { ok: true }; };
    const rowOfId = new Map([['n1', 2], ['o1', 5]]);
    assert.equal(await precheckDealImport({ checkBulk: fake([]), url: '/o', newRows: rows(2), overwrites: rows(1), rowOfId }), null);
    assert.deepEqual(asked, [['/o', 'POST', 2], ['/o', 'PUT', 1]]);
    asked.length = 0;
    assert.deepEqual(await precheckDealImport({ checkBulk: fake([{ ok: false, error: 'No.', ids: ['n1'] }]), url: '/o', newRows: rows(2), overwrites: rows(1), rowOfId }),
        { words: 'Nothing was imported. No. Row 2 of the file.' });
    assert.deepEqual(asked, [['/o', 'POST', 2]], 'a refused new part: the overwrites never asked');
    asked.length = 0;
    assert.deepEqual(await precheckDealImport({ checkBulk: fake([{ ok: true }, { ok: false, unproven: true }]), url: '/o', newRows: rows(2), overwrites: rows(1), rowOfId }), { words: CHECK_UNPROVEN });
    asked.length = 0;
    assert.equal(await precheckDealImport({ checkBulk: fake([]), url: '/o', newRows: [], overwrites: rows(1), rowOfId }), null);
    assert.deepEqual(asked, [['/o', 'PUT', 1]], 'no new rows: no POST asked');
    asked.length = 0;
    assert.deepEqual(await precheckDealImport({ checkBulk: fake([{ ok: false, stopped: true }]), url: '/o', newRows: rows(1), overwrites: [], rowOfId }), { stopped: true });
    asked.length = 0;
    let n = 0;
    assert.deepEqual(await precheckDealImport({ checkBulk: fake([]), url: '/o', newRows: rows(1), overwrites: rows(1), rowOfId, stillOrg: () => n++ < 1 }), { stopped: true }, 'switched after the new rows were checked');
    assert.deepEqual(asked, [['/o', 'POST', 1]]);
});
