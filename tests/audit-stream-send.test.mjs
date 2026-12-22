// tests/audit-stream-send.test.mjs — the audit stream's send, RUN (state §0.345; OPEN_ITEMS §1 item 7.6; Jeff, 9 Dec:
// "Check where it connects", "4 s, pause after 10").
//
// netlify/functions/_auditStream.mjs posts every audit row to the org's destinations through the one sender
// (_outbound.mjs) and records how it ended. This suite runs streamAudit and sendTestEvent on the gate engine's stand-in
// database (tests/gates/engine.mjs — nothing reaches a database or the network; the sender's network leg is the
// engine's, answered by G.outbound): a held address the rule refuses never reaches the leg and is said in fixed words;
// an answer outside 200–299 counts; our own resolver failing is said and never counted; the record is held to the org,
// the row and the address it was sent to. Against the real database: tests/integration/audit-stream.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOT } from './gates/engine.mjs';

const G = globalThis.__gates;
G.sql = true;   // each statement rendered as drizzle writes it
process.env.SETTINGS_ENCRYPTION_KEY = 'a'.repeat(64);   // the engine clears the machine's keys: this suite's own
const { encrypt } = await import(new URL('netlify/functions/crypto.mjs', ROOT).href);
const { streamAudit, sendTestEvent, invalidateAuditStream, STREAM_MS } = await import(new URL('netlify/functions/_auditStream.mjs', ROOT).href);

const ORG = 'org_a';
const destOf = (more = {}) => ({ id: 'asd_1', orgId: ORG, name: 'Datadog', url: 'https://intake.example.com/v1/logs?k=K', fmt: 'JSON',
    secret: encrypt('ast_' + 'a'.repeat(48)), secretHint: 'aaaa', paused: false, failures: 0, deliveredCount: 0, ...more });
const ROW = { id: 'audit_1', orgId: ORG, action: 'opportunity.won', entityType: 'opportunity', entityId: 'opp_1', timestamp: new Date() };
const flat = (s) => s.replace(/\s+/g, ' ').trim();

// One run: the destinations the org holds, the sender's answer; → what it returned, the posts it made, its updates.
async function run(dests, answer, call = (o) => streamAudit(o, ROW)) {
    invalidateAuditStream(ORG);
    G.ops = [];
    G.rows = (op) => (op.kind === 'select' && op.table === 'audit_stream_destinations' ? dests : []);
    const posts = [];
    G.outbound = (u, init) => { posts.push({ url: u.href, init }); return typeof answer === 'function' ? answer(u) : answer; };
    try {
        const out = await call(ORG);
        const updates = G.ops.filter((o) => o.kind === 'update' && o.table === 'audit_stream_destinations');
        return { out, posts, updates, sends: G.ops.filter((o) => o.kind === 'fetch').length };
    } finally { G.outbound = null; }
}

test('SS1: a delivery goes through the one sender, signed; 200–299 is delivered, recorded on the row it was sent to', async () => {
    const r = await run([destOf()], { outcome: 'answered', status: 204 });
    assert.deepEqual(r.out, { attempted: 1, delivered: 1 });
    assert.equal(r.posts.length, 1);
    assert.equal(r.posts[0].url, 'https://intake.example.com/v1/logs?k=K');
    assert.match(r.posts[0].init.headers['X-Accelerep-Signature'], /^sha256=[0-9a-f]{64}$/);
    assert.equal(JSON.parse(r.posts[0].init.body).action, 'opportunity.won');
    assert.equal(r.updates.length, 1);
    const u = r.updates[0];
    assert.equal(u.given.failures, 0);
    assert.equal(u.given.lastStatus, 204);
    assert.equal(u.given.deliveredCount, 1);
    const q = u.sql();
    assert.match(flat(q.text), /where \("audit_stream_destinations"\."id" = \$\d+ and "audit_stream_destinations"\."org_id" = \$\d+ and "audit_stream_destinations"\."url" = \$\d+\)/,
        'REGRESSION: a delivery in flight across an edit records on the edited row');
    for (const v of ['asd_1', ORG, 'https://intake.example.com/v1/logs?k=K']) assert.ok(q.params.includes(v), v);
});

test('SS2: a held address the rule refuses never reaches the network leg — said in fixed words, counted, the tenth pausing it', async () => {
    for (const url of ['http://127.0.0.1:8080/hook', 'https://[::ffff:7f00:1]/hook', 'https://localhost./x', 'https://metadata/']) {
        const r = await run([destOf({ url, failures: 9 })], { outcome: 'answered', status: 200 });
        assert.equal(r.sends, 0, `REGRESSION (finding (a)): a held private address was posted to: ${url}`);
        assert.deepEqual(r.out, { attempted: 1, delivered: 0 });
        const g = r.updates[0].given;
        assert.equal(g.lastStatus, 0);
        assert.equal(g.failures, 10);
        assert.equal(g.paused, true);
        assert.equal(g.lastError, 'Paused after 10 consecutive failures — last: Not sent — the address is not allowed');
    }
});

test('SS3: every ending in the one sender\'s words; a 3xx is not delivered; our own resolver failing is said and never counted', async () => {
    for (const [answer, words, failures] of [
        [{ outcome: 'answered', status: 500 }, 'The endpoint answered 500', 4],
        [{ outcome: 'answered', status: 302 }, 'The endpoint answered 302 — redirects are not followed', 4],
        [{ outcome: 'unreached', why: 'connect' }, 'Not sent — the endpoint could not be reached', 4],
        [{ outcome: 'unknown', why: 'deadline' }, 'No answer within 4 s — it may have arrived', 4],
        [{ outcome: 'unreached', why: 'dns' }, "Not sent — the name's DNS servers did not answer", 4],
        [{ outcome: 'unreached', why: 'lookup' }, 'Not sent — the name could not be looked up', 3],
    ]) {
        const r = await run([destOf({ failures: 3 })], answer);
        const g = r.updates[0].given;
        assert.equal(g.lastError, words, JSON.stringify(answer));
        assert.equal(g.failures, failures, `counted: ${JSON.stringify(answer)}`);
        assert.equal(g.lastStatus, answer.outcome === 'answered' ? answer.status : 0);
        assert.deepEqual(r.out, { attempted: 1, delivered: 0 });
    }
});

test('SS4: a paused destination is never posted to; two destinations each get their own post and record', async () => {
    const r = await run([destOf({ paused: true }), destOf({ id: 'asd_2', url: 'https://second.example.com/hook' })], (u) => ({ outcome: 'answered', status: u.hostname === 'second.example.com' ? 200 : 500 }));
    assert.deepEqual(r.posts.map((p) => p.url), ['https://second.example.com/hook']);
    assert.deepEqual(r.out, { attempted: 1, delivered: 1 });
});

test('SS5: the test event reports the sender\'s ending — a redirect not ok, in its words; a held refused address never sent', async () => {
    const one = await run([], { outcome: 'answered', status: 302 }, (o) => sendTestEvent(o, destOf()));
    assert.deepEqual(one.out, { ok: false, status: 302, error: 'The endpoint answered 302 — redirects are not followed' });
    const ok = await run([], { outcome: 'answered', status: 200 }, (o) => sendTestEvent(o, destOf()));
    assert.deepEqual(ok.out, { ok: true, status: 200, error: null });
    const held = await run([], { outcome: 'answered', status: 200 }, (o) => sendTestEvent(o, destOf({ url: 'https://10.0.0.5/' })));
    assert.equal(held.sends, 0);
    assert.deepEqual(held.out, { ok: false, status: 0, error: 'Not sent — the address is not allowed' });
});

// ── Several rows at once (state §0.406): a save of many rows never outlasts the function ──
const ROWS = (n) => Array.from({ length: n }, (_, i) => ({ ...ROW, id: `audit_${i}` }));

test('SS6: the rows of one save go together — a post each, signed as one row\'s is, ten at a time, one record of them all', async () => {
    let out = 0, most = 0;
    const ids = [];
    const r = await run([destOf({ failures: 3, deliveredCount: 7 })], async () => { most = Math.max(most, ++out); await null; out--; return { outcome: 'answered', status: 200 }; }, (o) => streamAudit(o, ROWS(25)));
    for (const p of r.posts) {
        const body = JSON.parse(p.init.body);
        ids.push(body.id);
        assert.equal(body.delivery_id, p.init.headers['X-Accelerep-Delivery']);
        assert.match(p.init.headers['X-Accelerep-Signature'], /^sha256=[0-9a-f]{64}$/);
    }
    assert.deepEqual(ids, ROWS(25).map((x) => x.id), 'every row, once, in order');
    assert.equal(new Set(r.posts.map((p) => p.init.headers['X-Accelerep-Delivery'])).size, 25, 'a delivery id each');
    assert.ok(most > 1 && most <= 10, `${most} at once`);
    assert.deepEqual(r.out, { attempted: 25, delivered: 25 });
    assert.equal(r.updates.length, 1);
    assert.deepEqual([r.updates[0].given.failures, r.updates[0].given.deliveredCount, r.updates[0].given.lastError], [0, 32, null]);
});

test('SS7: a dead destination costs one round — paused at the tenth failure, the rest not sent; one that answers some is never paused by the round', async () => {
    const dead = await run([destOf()], { outcome: 'unknown', why: 'deadline' }, (o) => streamAudit(o, ROWS(40)));
    assert.equal(dead.posts.length, 10, 'REGRESSION: a hanging destination is waited on row after row');
    assert.deepEqual([dead.updates.length, dead.updates[0].given.paused, dead.updates[0].given.lastError], [1, true, 'Paused after 10 consecutive failures — last: No answer within 4 s — it may have arrived']);
    let n = 0;
    const some = await run([destOf({ failures: 5 })], () => ({ outcome: 'answered', status: ++n % 2 ? 500 : 200 }), (o) => streamAudit(o, ROWS(10)));
    const g = some.updates[0].given;
    assert.deepEqual([g.paused, g.failures, g.deliveredCount, g.lastError], [undefined, 1, 5, 'The endpoint answered 500'], 'REGRESSION: an endpoint that answered is paused as dead');
});

test('SS7b: an endpoint that asks for time (429) has the rows it turned away again after a second — never paused as dead, none lost', async (t) => {
    t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1_000_000 });
    const over = async (p) => { let ended = false; p.finally(() => { ended = true; }); for (let i = 0; i < 4000 && !ended; i++) { await new Promise(setImmediate); if (i % 20 === 19) t.mock.timers.tick(250); } assert.ok(ended, 'it ended'); return p; };
    let n = 0;
    const busy = await over(run([destOf()], () => ({ outcome: 'answered', status: ++n > 5 && n <= 20 ? 429 : 200 }), (o) => streamAudit(o, ROWS(20))));
    const g = busy.updates[0].given, ids = new Set(busy.posts.map((p) => JSON.parse(p.init.body).id));
    assert.deepEqual([g.paused, g.failures, g.deliveredCount, busy.out.delivered, ids.size], [undefined, 0, 20, 20, 20], 'REGRESSION: a save of many rows pauses a live destination and loses its rows');
    const all = await over(run([destOf()], { outcome: 'answered', status: 429 }, (o) => streamAudit(o, ROWS(10))));
    assert.equal(all.updates[0].given.paused, undefined, 'asked to slow down is not down');
    assert.match(all.updates[0].given.lastError, /^10 of 10 events of one save were not sent/);
});

test('SS7c: a destination removed, paused or re-pointed while a save of many rows is out gets no later round at the old address', async () => {
    const NEW = 'https://new.example.com/v1/logs';
    for (const [now, urls] of [[[], []], [[destOf({ paused: true })], []], [[destOf({ url: NEW })], [NEW]]]) {
        let held = [destOf()], n = 0;
        const r = await run(held, () => { if (++n === 10) held.splice(0, held.length, ...now); return { outcome: 'answered', status: 200 }; }, (o) => streamAudit(o, ROWS(30)));
        assert.deepEqual([r.posts.length, [...new Set(r.posts.slice(10).map((p) => p.url))]], [urls.length ? 30 : 10, urls], 'REGRESSION: rows sent on to an address taken off');
        assert.equal(r.updates[0].given.lastError ?? null, null, 'nothing timed out');
    }
});

test('SS8: a round starts only while it can end within STREAM_MS — the rows left are said on the destination', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
    let posts = 0;
    const slow = await run([destOf()], () => { if (++posts % 10 === 0) t.mock.timers.setTime(1_000_000 + (posts / 10) * 3_900); return { outcome: 'answered', status: 200 }; }, (o) => streamAudit(o, ROWS(500)));
    assert.ok(STREAM_MS <= 12_000, 'inside a synchronous function\'s 60 s, beside the save itself');
    assert.equal(slow.posts.length, 30, 'three rounds: at 0, 3.9 and 7.8 s; the next could end after 12 s');
    assert.equal(slow.updates[0].given.lastError, '470 of 500 events of one save were not sent — the time ran out');
    assert.equal(slow.updates[0].given.paused, undefined);
});
