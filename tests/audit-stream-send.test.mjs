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
const { streamAudit, sendTestEvent, invalidateAuditStream } = await import(new URL('netlify/functions/_auditStream.mjs', ROOT).href);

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
