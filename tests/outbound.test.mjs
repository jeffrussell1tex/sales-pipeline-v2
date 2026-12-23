// tests/outbound.test.mjs — THE GUARD for the one sender (state §0.345; OPEN_ITEMS §1 item 7.6; Jeff, 9 Dec: "Check where
// it connects", "Error, say the status", "4 s, pause after 10").
//
// netlify/functions/_outbound.mjs posts to an address a customer typed: the stored address checked again, the address it
// dials checked (the lookup Node dials through answers only checked addresses), no redirect followed, one deadline, no
// pooled socket, its ending in fixed words (src/utils/outboundOutcome.js). Most tests hand httpsNetwork a fake request
// driven by setImmediate turns and a fake timer that schedules nothing; OUT1 and OUT2 run Node's own https.request
// against a socket on this machine — a resolve answering a refused address dials nothing, and the address dialled is the
// address checked. No test reaches the internet.
import { Resolver } from 'node:dns/promises';
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { readFileSync, readdirSync } from 'node:fs';
import https from 'node:https';
import net, { isIP } from 'node:net';
import {
    httpsNetwork, checkedLookup, resolveName, resolverAnswers, postOutbound, replaceOutboundNetwork, networkDeps, NO_NETWORK, NO_LOOKUP,
    OUTBOUND_HEADER_MAX, realTimer,
} from '../netlify/functions/_outbound.mjs';
import {
    DELIVERY_TIMEOUT_MS, DNS_TRY_MS, DNS_ALIVE_MS, MAX_CONSECUTIVE_FAILURES, deliveredStatus, outboundDelivered, outboundCounted,
    outboundSaid, outboundSentence, pausedWords,
} from '../src/utils/outboundOutcome.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (src) => src.split(/\r?\n/).filter((l) => !l.trim().startsWith('//')).join('\n');
const turns = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
// A post's ending, awaited for a bounded number of turns: under a broken sender a post that never settles fails here,
// never hangs the run (node:test has no timeout of its own). A post on a socket of this machine is given more turns.
const FAKE_TURNS = 200, SOCKET_TURNS = 200000;
async function within(p, n = FAKE_TURNS) {
    let done = false, value;
    Promise.resolve(p).then((v) => { done = true; value = v; }, (e) => { done = true; value = { threw: String(e?.message ?? e) }; });
    for (let i = 0; i < n && !done; i++) await new Promise((r) => setImmediate(r));
    assert.ok(done, 'REGRESSION: a post never settled');
    return value;
}
const SECRET_TEXT = 'connect ECONNREFUSED https://u:p@10.1.2.3:443';

// A fake https.request as Node's behaves for these tests: it asks the lookup (a name), and the test drives the rest.
function fakeNet({ throws = false } = {}) {
    const n = { opts: [], lookups: [], destroyed: 0, ended: [], req: null, sock: null };
    n.request = (opts) => {
        if (throws) throw new Error(SECRET_TEXT);
        n.opts.push(opts);
        const req = new EventEmitter();
        req.destroy = () => { n.destroyed++; };
        req.end = (body) => { n.ended.push(body); };
        n.req = req;
        n.sock = new EventEmitter();
        if (!isIP(opts.hostname)) {
            opts.lookup(opts.hostname, { hints: 0, all: true }, (err, address, family) => {
                n.lookups.push({ err, address, family });
                if (err) req.emit('error', err);
            });
        }
        return req;
    };
    return n;
}
const fakeTimer = () => {
    const t = { calls: [], cleared: 0 };
    t.start = (fn, ms) => { t.calls.push({ fn, ms }); return () => { t.cleared++; }; };
    return t;
};
const answering = (list, seen = []) => async (hostname, signal) => { seen.push({ hostname, signal }); return list; };
const PUBLIC = [{ address: '8.8.8.8', family: 4 }, { address: '2606:4700::1111', family: 6 }];
const u = (s) => new URL(s);

// ── OUT1 Node's own request: a refused answer dials nothing ──────────────────

test('OUT1: Node\'s https.request asks our lookup with all: true; an answer holding a refused address dials nothing', async () => {
    let conns = 0;
    const srv = net.createServer((s) => { conns++; s.destroy(); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const port = srv.address().port;
    const asked = [], options = [], passed = [];
    // Whatever the lookup passes on is dialled HERE, on the local socket — never the internet, even when a broken lookup
    // passes a public address on — and recorded: a passed answer is the regression, a connection its proof.
    const LOCAL = [{ address: '127.0.0.1', family: 4 }];
    const request = (opts, ...rest) => {
        const l = opts.lookup;
        opts.lookup = (h, o, cb) => { options.push(o); return l(h, o, (err, a) => (err ? cb(err) : (passed.push(a), o?.all ? cb(null, LOCAL) : cb(null, '127.0.0.1', 4)))); };
        return https.request(opts, ...rest);
    };
    try {
        for (const answer of [[{ address: '127.0.0.1', family: 4 }], [{ address: '8.8.8.8', family: 4 }, { address: '127.0.0.1', family: 4 }],
            [{ address: '::ffff:7f00:1', family: 6 }], [{ address: '169.254.169.254', family: 4 }]]) {
            const t = fakeTimer();
            const r = await within(httpsNetwork(u(`https://receiver.invalid:${port}/hook`), { body: 'x' }, { request, resolve: answering(answer, asked), startTimer: t.start }), SOCKET_TURNS);
            assert.deepEqual(r, { outcome: 'refused', why: 'address' }, JSON.stringify(answer));
            assert.equal(t.cleared, 1, 'the deadline is cleared when it settles');
        }
        assert.deepEqual(passed, [], 'REGRESSION (finding (b)): a name resolving to a private address was passed to the dial');
        assert.equal(conns, 0, 'REGRESSION (finding (b)): a name resolving to a private address was dialled');
        assert.ok(asked.every((a) => a.hostname === 'receiver.invalid'));
        assert.ok(options.length >= 4 && options.every((o) => o.all === true), 'this Node asks the lookup for every address');
    } finally { srv.close(); }
});

// ── OUT2 the address dialled is the address checked ──────────────────────────

test('OUT2: what the lookup hands Node is what it checked — with the check off, the one connection lands on that address', async () => {
    let conns = 0;
    const srv = net.createServer((s) => { conns++; s.destroy(); });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    try {
        const t = fakeTimer();
        const request = (opts, ...rest) => { if (typeof opts.lookup !== 'function') throw new Error('no checked lookup'); return https.request(opts, ...rest); };
        const r = await within(httpsNetwork(u(`https://receiver.invalid:${srv.address().port}/hook`), { body: 'x' },
            { request, resolve: answering([{ address: '127.0.0.1', family: 4 }]), refused: () => false, startTimer: t.start }), SOCKET_TURNS);
        assert.equal(conns, 1, 'the checked address was dialled, once');
        assert.deepEqual(r, { outcome: 'unreached', why: 'connect' }, 'closed before TLS: known not delivered');
    } finally { srv.close(); }
});

// ── OUT3 checkedLookup ───────────────────────────────────────────────────────

test('OUT3: the lookup refuses a whole answer for one refused address, answers in the shape asked, never empty, never late', async () => {
    const ask = (answer, options, state = { done: false }) => within(new Promise((done) => {
        let sync = true;
        checkedLookup(state, async () => answer)('h.example.com', options, (err, address, family) => done({ err, address, family, sync }));
        sync = false;
    }));
    for (const a of [[{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }], [{ address: '10.0.0.1', family: 4 }],
        [{ address: 'nonsense', family: 4 }]]) {
        const r = await ask(a, { all: true });
        assert.ok(r.err, JSON.stringify(a));
        assert.equal(r.address, undefined);
        assert.equal(r.sync, false, 'called back later, never inside the call');
    }
    assert.deepEqual((await ask(PUBLIC, { all: true })).address, PUBLIC);
    const one = await ask(PUBLIC, {});
    assert.deepEqual([one.address, one.family], ['8.8.8.8', 4]);
    assert.deepEqual((await ask(PUBLIC, { all: true, family: 6 })).address, [PUBLIC[1]]);
    for (const empty of [[], null, undefined, [{ address: '8.8.8.8', family: 4 }]]) {
        const r = await ask(empty, { all: true, family: empty?.length ? 6 : 0 });
        assert.ok(r.err && r.address === undefined, 'REGRESSION: an empty answer reaches net');
    }
    const late = await ask(PUBLIC, { all: true }, { done: true });
    assert.ok(late.err && late.address === undefined, 'REGRESSION: a lookup answering after the deadline was dialled');
});

// ── OUT4 an IP literal is checked before anything ────────────────────────────

test('OUT4: an IP literal is refused before a request is made; a public one is dialled by its literal, no lookup', async () => {
    for (const s of ['https://[::ffff:7f00:1]/', 'https://10.0.0.5/', 'https://[fd00::1]:8443/']) {
        const n = fakeNet(), seen = [], t = fakeTimer();
        assert.deepEqual(await within(httpsNetwork(u(s), {}, { request: n.request, resolve: answering(PUBLIC, seen), startTimer: t.start })), { outcome: 'refused', why: 'address' });
        assert.equal(n.opts.length, 0, `REGRESSION: an IP literal dialled unchecked: ${s}`);
        assert.equal(t.calls.length, 0, 'no timer for a refused literal');
    }
    const n = fakeNet(), seen = [], t = fakeTimer();
    const p = httpsNetwork(u('https://8.8.8.8/x'), {}, { request: n.request, resolve: answering(PUBLIC, seen), startTimer: t.start });
    await turns();
    assert.equal(n.opts[0].hostname, '8.8.8.8');
    assert.equal(seen.length, 0);
    n.req.emit('response', Object.assign(new EventEmitter(), { statusCode: 204, destroy() {} }));
    assert.deepEqual(await within(p), { outcome: 'answered', status: 204 });
});

// ── OUT5 one deadline over the whole post ────────────────────────────────────

test('OUT5: one timer of DELIVERY_TIMEOUT_MS, before the lookup; before the handshake it is not sent, after it may have arrived', async () => {
    assert.equal(DELIVERY_TIMEOUT_MS, 4000);
    for (const shook of [false, true]) {
        const n = fakeNet(), t = fakeTimer();
        let signal = null;
        const resolve = (h, s) => { signal = s; return new Promise(() => {}); };   // never answers
        const p = httpsNetwork(u('https://hooks.example.com/x'), {}, { request: n.request, resolve, startTimer: t.start });
        await turns();
        assert.equal(t.calls.length, 1);
        assert.equal(t.calls[0].ms, DELIVERY_TIMEOUT_MS, 'REGRESSION: the deadline moved');
        if (shook) { n.req.emit('socket', n.sock); n.sock.emit('secureConnect'); }
        t.calls[0].fn();
        assert.deepEqual(await within(p), shook ? { outcome: 'unknown', why: 'deadline' } : { outcome: 'unreached', why: 'deadline' });
        assert.equal(n.destroyed, 1, 'the request is destroyed');
        assert.equal(signal.aborted, true, 'the lookup is cancelled');
        assert.equal(t.cleared, 1);
        n.req.emit('error', new Error(SECRET_TEXT));   // a late error after settle: heard, never thrown
    }
});

// ── OUT6 a redirect is an answer, never followed ─────────────────────────────

test('OUT6: a 302 is answered 302 — one request, its body never read, not delivered, said as not followed', async () => {
    const n = fakeNet(), t = fakeTimer();
    const p = httpsNetwork(u('https://hooks.example.com/x'), { body: 'b' }, { request: n.request, resolve: answering(PUBLIC), startTimer: t.start });
    await turns();
    let destroyed = 0;
    const res = Object.assign(new EventEmitter(), { statusCode: 302, headers: { location: 'https://10.0.0.5/' }, destroy() { destroyed++; } });
    n.req.emit('socket', n.sock); n.sock.emit('secureConnect');
    n.req.emit('response', res);
    const r = await within(p);
    assert.deepEqual(r, { outcome: 'answered', status: 302 });
    assert.equal(outboundDelivered(r), false, 'REGRESSION: a 3xx counted as delivered');
    assert.equal(n.opts.length, 1, 'no second request');
    assert.equal(destroyed, 1, 'the answer\'s body is never read');
    assert.equal(outboundSaid(r), 'the endpoint answered 302 — redirects are not followed');
});

// ── OUT7 how a failure is read — never its own words ─────────────────────────

test('OUT7: a refused connection, a bad certificate and a reset after the handshake each read as one ending, never the error\'s text', async () => {
    const cases = [
        [{ code: 'ECONNREFUSED' }, false, { outcome: 'unreached', why: 'connect' }],
        [{ code: 'CERT_HAS_EXPIRED' }, false, { outcome: 'unreached', why: 'certificate' }],
        [{ code: 'ERR_TLS_CERT_ALTNAME_INVALID' }, false, { outcome: 'unreached', why: 'certificate' }],
        [{ code: 'DEPTH_ZERO_SELF_SIGNED_CERT' }, false, { outcome: 'unreached', why: 'certificate' }],
        [{ code: 'ECONNRESET' }, true, { outcome: 'unknown', why: 'reset' }],
    ];
    for (const [fields, shook, want] of cases) {
        const n = fakeNet(), t = fakeTimer();
        const p = httpsNetwork(u('https://hooks.example.com/x'), {}, { request: n.request, resolve: answering(PUBLIC), startTimer: t.start });
        await turns();
        n.req.emit('socket', n.sock);
        if (shook) n.sock.emit('secureConnect');
        n.req.emit('error', Object.assign(new Error(SECRET_TEXT), fields));
        const r = await within(p);
        assert.deepEqual(r, want, fields.code);
        assert.ok(!JSON.stringify(r).includes('10.1.2.3') && !outboundSaid(r).includes('ECONN'), 'REGRESSION: the network\'s own words kept');
    }
    // A close with no answer: before the handshake known not sent, after it may have arrived.
    for (const [shook, want] of [[false, { outcome: 'unreached', why: 'connect' }], [true, { outcome: 'unknown', why: 'reset' }]]) {
        const n = fakeNet(), t = fakeTimer();
        const p = httpsNetwork(u('https://hooks.example.com/x'), {}, { request: n.request, resolve: answering(PUBLIC), startTimer: t.start });
        await turns();
        n.req.emit('socket', n.sock);
        if (shook) n.sock.emit('secureConnect');
        n.req.emit('close');
        assert.deepEqual(await within(p), want);
    }
});

// ── OUT8 it never throws ─────────────────────────────────────────────────────

test('OUT8: a request that throws, a lookup that fails, a name with no address, and a network leg that throws each end in words', async () => {
    const t = fakeTimer();
    assert.deepEqual(await within(httpsNetwork(u('https://hooks.example.com/x'), {}, { request: fakeNet({ throws: true }).request, resolve: answering(PUBLIC), startTimer: t.start })),
        { outcome: 'refused', why: 'request' });
    assert.equal(t.cleared, 1);
    for (const [resolve, want] of [[() => Promise.reject(new Error(SECRET_TEXT)), { outcome: 'unreached', why: 'lookup' }],
        [answering([]), { outcome: 'unreached', why: 'name' }]]) {
        const n = fakeNet();
        assert.deepEqual(await within(httpsNetwork(u('https://hooks.example.com/x'), {}, { request: n.request, resolve, startTimer: fakeTimer().start })), want);
    }
    const was = replaceOutboundNetwork(async () => { throw new Error(SECRET_TEXT); });
    try {
        assert.deepEqual(await postOutbound('https://hooks.example.com/x', {}), { outcome: 'unknown', why: 'reset' });
        replaceOutboundNetwork(async () => ({ outcome: 'answered', status: 'nope', error: SECRET_TEXT }));
        assert.deepEqual(await postOutbound('https://hooks.example.com/x', {}), { outcome: 'unknown', why: 'reset' }, 'an ending it cannot read');
        replaceOutboundNetwork(async (url, init) => ({ outcome: 'answered', status: init && typeof init === 'object' && init.body === '' ? 200 : 500 }));
        for (const init of [null, undefined, 'text', 42]) assert.deepEqual(await postOutbound('https://hooks.example.com/x', init), { outcome: 'answered', status: 200 }, `never a throw for ${init}`);
        replaceOutboundNetwork(async () => ({ outcome: 'unreached', why: 'connect', error: SECRET_TEXT }));
        assert.deepEqual(await postOutbound('https://hooks.example.com/x', {}), { outcome: 'unreached', why: 'connect' }, 'only the ending is kept');
    } finally { replaceOutboundNetwork(was); }
});

// ── OUT9 the request it makes ────────────────────────────────────────────────

test('OUT9: a POST with no pooled socket, the length of the body in bytes, the path and port of the address, the headers as given', async () => {
    const n = fakeNet(), t = fakeTimer();
    const body = '{"name":"Zoë — 日本"}';
    const p = httpsNetwork(u('https://hooks.example.com:8443/a/b?k=v#frag'), { headers: { 'Content-Type': 'application/json', 'X-Sig': 's' }, body },
        { request: n.request, resolve: answering(PUBLIC), startTimer: t.start });
    await turns();
    const o = n.opts[0];
    assert.equal(o.method, 'POST');
    assert.equal(o.agent, false, 'REGRESSION: a pooled socket can carry an address checked for another post');
    assert.equal(o.maxHeaderSize, OUTBOUND_HEADER_MAX);
    assert.equal(OUTBOUND_HEADER_MAX, 16384);
    assert.equal(o.hostname, 'hooks.example.com', 'the certificate is checked by the name');
    assert.equal(o.port, 8443);
    assert.equal(o.path, '/a/b?k=v');
    assert.deepEqual(o.headers, { 'Content-Type': 'application/json', 'X-Sig': 's', 'Content-Length': Buffer.byteLength(body) });
    assert.ok(!('rejectUnauthorized' in o) && !('proxyEnv' in o));
    assert.deepEqual(n.ended, [body]);
    n.req.emit('response', Object.assign(new EventEmitter(), { statusCode: 200, destroy() {} }));
    assert.deepEqual(await within(p), { outcome: 'answered', status: 200 });
    const n2 = fakeNet();
    const p2 = httpsNetwork(u('https://hooks.example.com/'), {}, { request: n2.request, resolve: answering(PUBLIC), startTimer: fakeTimer().start });
    await turns();
    assert.equal(n2.opts[0].port, 443);
    n2.req.emit('close');
    await within(p2);
});

// ── OUT10 the resolver ───────────────────────────────────────────────────────

test('OUT10: resolveName asks both families, keeps what answered, says no-such-name apart from a failed lookup, and cancels on abort', async () => {
    const R = (v4, v6) => ({ cancelled: 0, resolve4: v4, resolve6: v6, cancel() { this.cancelled++; } });
    const no = (code) => () => Promise.reject(Object.assign(new Error(SECRET_TEXT), { code }));
    assert.deepEqual(await resolveName('h', null, R(async () => ['8.8.8.8'], no('ENODATA'))), [{ address: '8.8.8.8', family: 4 }]);
    assert.deepEqual(await resolveName('h', null, R(no('ETIMEOUT'), async () => ['2606:4700::1111'])), [{ address: '2606:4700::1111', family: 6 }]);
    assert.deepEqual(await resolveName('h', null, R(async () => ['8.8.8.8'], async () => ['::1'])), [{ address: '8.8.8.8', family: 4 }, { address: '::1', family: 6 }],
        'every answer is handed on — the lookup refuses the whole for one');
    const whyOf = async (r, alive = true) => { try { await resolveName('h', null, r, async () => alive); return 'no throw'; } catch (e) { return outboundSaid({ outcome: 'unreached', why: Object.getOwnPropertySymbols(e).map((k) => e[k])[0] }); } };
    assert.equal(await whyOf(R(no('ENOTFOUND'), no('ENODATA'))), 'not sent — the name was not found');
    // The name's own servers failing it, or never answering, is the endpoint's — counted; only our resolver's is ours (§0.345 review).
    for (const [a, b] of [['ESERVFAIL', 'ESERVFAIL'], ['ETIMEOUT', 'ETIMEOUT'], ['ENOTFOUND', 'ESERVFAIL'], ['ETIMEOUT', 'ENODATA']])
        assert.equal(await whyOf(R(no(a), no(b))), "not sent — the name's DNS servers did not answer", `${a}/${b}`);
    // Neither family answered: c-ares says so when our own resolver is down too. Then it is ours — said, never counted (state §0.431).
    assert.equal(await whyOf(R(no('ETIMEOUT'), no('ETIMEOUT')), false), 'not sent — the name could not be looked up', 'REGRESSION: our own time-out counted against the endpoint');
    for (const [a, b] of [['ESERVFAIL', 'ESERVFAIL'], ['ETIMEOUT', 'ENODATA'], ['ETIMEOUT', 'ESERVFAIL']])
        assert.equal(await whyOf(R(no(a), no(b)), false), "not sent — the name's DNS servers did not answer", `${a}/${b}: our resolver answered one of them`);
    for (const [r, want] of [[async () => ['93.184.215.14'], true], [no('ENOTFOUND'), true], [no('ESERVFAIL'), true], [no('ETIMEOUT'), false], [no('ECONNREFUSED'), false], [no(undefined), false]])
        assert.equal(await resolverAnswers(null, { resolve4: r, cancel() {} }), want);
    const ask = [], hung = { cancelled: 0, resolve4: (n) => { ask.push(n); return new Promise((_, stop) => { hung.stop = stop; }); }, cancel() { this.cancelled++; this.stop(Object.assign(new Error('x'), { code: 'ECANCELLED' })); } };
    const up = new AbortController(), asked = resolverAnswers(up.signal, hung);
    up.abort();
    assert.deepEqual([await within(asked), hung.cancelled, ask], [false, 1, ['example.com']], 'the post\'s deadline ends it');
    assert.ok(DNS_TRY_MS + DNS_ALIVE_MS < DELIVERY_TIMEOUT_MS, 'both waits end inside the post\'s own');
    for (const [a, b] of [['EREFUSED', 'EREFUSED'], ['ECONNREFUSED', 'ECONNREFUSED'], ['EBADRESP', 'ENOTFOUND'], ['ESERVFAIL', 'EREFUSED'], [undefined, undefined]])
        assert.equal(await whyOf(R(no(a), no(b))), 'not sent — the name could not be looked up', `${a}/${b}`);
    assert.equal(await whyOf(R(() => { throw new Error(SECRET_TEXT); }, async () => [])), 'not sent — the name could not be looked up', 'a resolver that throws');
    assert.equal(await whyOf(R(async () => [], async () => [])), 'not sent — the name was not found');
    const ac = new AbortController();
    const stops = [], waits = () => new Promise((_, stop) => stops.push(() => stop(Object.assign(new Error('x'), { code: 'ECANCELLED' }))));
    const r = { cancelled: 0, resolve4: waits, resolve6: waits, cancel() { this.cancelled++; stops.splice(0).forEach((s) => s()); } };
    const ended = within(resolveName('h', ac.signal, r));
    await turns(1);
    ac.abort();
    assert.equal(r.cancelled, 1, 'REGRESSION: a post\'s deadline leaves its lookup running');
    assert.deepEqual(await ended, { threw: 'outbound' });
});

// The sender as it stands — its own resolvers, its own second look — with Node's Resolver answering nothing until it is cancelled, as two
// silent name servers do for longer than a whole post: c-ares gives each of them the wait in turn (state §0.431, its review).
test('OUT10 the clock: a name nobody answers ends at 2 s by our own clock, then our resolver is asked for 1 s; every lookup ended', async () => {
    const proto = Resolver.prototype, was = { resolve4: proto.resolve4, resolve6: proto.resolve6, cancel: proto.cancel };
    const cancelled = () => Object.assign(new Error('x'), { code: 'ECANCELLED' });
    const run = async (alive) => {
        const asked = [], out = new Map();
        const hold = function (name) { asked.push(name); return alive && name === 'example.com' ? Promise.resolve(['93.184.215.14']) : new Promise((_, stop) => out.set(this, [...(out.get(this) || []), stop])); };
        Object.assign(proto, { resolve4: hold, resolve6: hold, cancel() { const held = out.get(this) || []; out.delete(this); held.forEach((stop) => stop(cancelled())); } });
        mock.timers.enable({ apis: ['setTimeout'] });
        try {
            let end = null;
            resolveName('hooks.example.com', new AbortController().signal).then(() => { end = 'found'; }, (e) => { end = outboundSaid({ outcome: 'unreached', why: Object.getOwnPropertySymbols(e).map((k) => e[k])[0] }); });
            await turns(); mock.timers.tick(DNS_TRY_MS - 1); await turns();
            assert.deepEqual(asked, ['hooks.example.com', 'hooks.example.com'], 'both families, and the second look not yet');
            mock.timers.tick(1); await turns();
            assert.deepEqual(asked.slice(2), ['example.com'], 'REGRESSION: our own resolver never asked');
            if (!alive) { mock.timers.tick(DNS_ALIVE_MS - 1); await turns(); assert.equal(end, null); mock.timers.tick(1); await turns(); }
            assert.equal(out.size, 0, 'no lookup left running');
            return end;
        } finally { mock.timers.reset(); Object.assign(proto, was); }
    };
    assert.equal(await run(false), 'not sent — the name could not be looked up', 'REGRESSION: our own outage counted against the endpoint');
    assert.equal(await run(true), "not sent — the name's DNS servers did not answer");
    assert.deepEqual([DNS_TRY_MS, DNS_ALIVE_MS], [2000, 1000]);
    // Half the wait to a name server, so a second one is asked inside it.
    assert.ok(code(read('netlify/functions/_outbound.mjs')).includes('new Resolver({ timeout: ms / 2, tries: 2 })'));
});

// ── OUT11 a held address is checked again at the send ────────────────────────

test('OUT11: postOutbound refuses a stored address the rule refuses before the network leg; a public one reaches it once, parsed', async () => {
    const calls = [];
    const was = replaceOutboundNetwork(async (url, init) => { calls.push({ url, init }); return { outcome: 'answered', status: 202 }; });
    try {
        for (const s of ['http://hooks.example.com/x', 'https://u:p@hooks.example.com/', 'https://10.0.0.5/', 'https://[::ffff:7f00:1]/',
            'https://localhost./', 'https://metadata/', 'https://hooks.example.com:80/', null, 42, ''])
            assert.deepEqual(await postOutbound(s, { body: 'x' }), { outcome: 'refused', why: 'address' }, String(s));
        assert.equal(calls.length, 0, 'REGRESSION (finding (a)): a held address the rule refuses was sent');
        assert.deepEqual(await postOutbound(' https://Hooks.Example.com/x ', { headers: { a: 'b' }, body: 'x' }), { outcome: 'answered', status: 202 });
        assert.equal(calls.length, 1);
        assert.ok(calls[0].url instanceof URL && calls[0].url.href === 'https://hooks.example.com/x');
        assert.deepEqual(calls[0].init, { headers: { a: 'b' }, body: 'x' });
    } finally { replaceOutboundNetwork(was); }
    assert.equal(replaceOutboundNetwork(was), was, 'put back as it was');
});

// ── OUT12 the words ──────────────────────────────────────────────────────────

test('OUT12: every ending in its words; delivered is 200–299 alone; our own resolver\'s failure never counts toward a pause', () => {
    const W = [
        [{ outcome: 'answered', status: 200 }, 'delivered'],
        [{ outcome: 'answered', status: 299 }, 'delivered'],
        [{ outcome: 'answered', status: 199 }, 'the endpoint answered 199'],
        [{ outcome: 'answered', status: 300 }, 'the endpoint answered 300 — redirects are not followed'],
        [{ outcome: 'answered', status: 399 }, 'the endpoint answered 399 — redirects are not followed'],
        [{ outcome: 'answered', status: 400 }, 'the endpoint answered 400'],
        [{ outcome: 'answered', status: 500 }, 'the endpoint answered 500'],
        [{ outcome: 'refused', why: 'address' }, 'not sent — the address is not allowed'],
        [{ outcome: 'refused', why: 'request' }, 'not sent — the request could not be made'],
        [{ outcome: 'unreached', why: 'name' }, 'not sent — the name was not found'],
        [{ outcome: 'unreached', why: 'dns' }, "not sent — the name's DNS servers did not answer"],
        [{ outcome: 'unreached', why: 'lookup' }, 'not sent — the name could not be looked up'],
        [{ outcome: 'unreached', why: 'certificate' }, "not sent — the endpoint's certificate was not accepted"],
        [{ outcome: 'unreached', why: 'deadline' }, 'not sent — no connection within 4 s'],
        [{ outcome: 'unreached', why: 'connect' }, 'not sent — the endpoint could not be reached'],
        [{ outcome: 'unreached', why: 'toString' }, 'not sent — the endpoint could not be reached'],
        [{ outcome: 'unknown', why: 'deadline' }, 'no answer within 4 s — it may have arrived'],
        [{ outcome: 'unknown', why: 'reset' }, 'the connection closed before an answer — it may have arrived'],
        [{}, 'no answer'], [null, 'no answer'], [{ outcome: 'answered' }, 'no answer'],
    ];
    for (const [r, words] of W) {
        assert.equal(outboundSaid(r), words, JSON.stringify(r));
        assert.ok(!/[{}]|http|:/.test(words));
    }
    assert.equal(outboundSentence({ outcome: 'answered', status: 503 }), 'The endpoint answered 503');
    assert.equal(outboundSentence({ outcome: 'refused', why: 'address' }), 'Not sent — the address is not allowed');
    assert.equal(deliveredStatus(200) && deliveredStatus(299) && !deliveredStatus(300) && !deliveredStatus(199) && !deliveredStatus('200'), true);
    assert.equal(outboundCounted({ outcome: 'unreached', why: 'lookup' }), false, 'a fault of ours never pauses a customer\'s endpoint');
    for (const r of [{ outcome: 'unreached', why: 'name' }, { outcome: 'unreached', why: 'dns' }, { outcome: 'unreached', why: 'connect' }, { outcome: 'refused', why: 'address' },
        { outcome: 'answered', status: 500 }, { outcome: 'unknown', why: 'reset' }]) assert.equal(outboundCounted(r), true, JSON.stringify(r));
    assert.equal(outboundCounted({ outcome: 'answered', status: 200 }), false);
    assert.equal(MAX_CONSECUTIVE_FAILURES, 10);
    assert.equal(pausedWords('The endpoint answered 500'), 'Paused after 10 consecutive failures — last: The endpoint answered 500');
});

// ── OUT13 one sender, and it fails closed under test ─────────────────────────

test('OUT13: under node --test the default network is refused; the sender reads no redirect and keeps no error text; it alone dials', () => {
    if (process.env.NODE_TEST_CONTEXT) {
        const d = networkDeps();
        assert.equal(d.request, NO_NETWORK, 'REGRESSION: a test run can reach the network by default');
        assert.equal(d.resolve, NO_LOOKUP);
    }
    const own = code(read('netlify/functions/_outbound.mjs'));
    for (const bad of [/location/i, /rejectUnauthorized/, /\.message\b/, /\bfetch\(/, /proxyEnv/])
        assert.ok(!bad.test(own), `REGRESSION: the sender holds ${bad}`);
    assert.ok(own.includes('agent: false,') && own.includes('res.destroy();'));
    const walk = (dir) => readdirSync(new URL('../' + dir, import.meta.url), { recursive: true }).map((x) => dir + String(x).replace(/\\/g, '/'))
        .filter((f) => /\.(m?js|jsx)$/.test(f));
    const files = [...walk('netlify/functions/'), ...walk('src/')];
    // Every way to load a module that opens a connection: imported, imported later, or required — by any of its names.
    const NET = "(node:)?(https|http|http2|dns|dns\\/promises|net|tls|dgram|undici)";
    const DIAL = new RegExp(`(from\\s*['"]${NET}['"]|import\\s*\\(\\s*['"]${NET}['"]|require\\s*\\(\\s*['"]${NET}['"]|createRequire)`);
    for (const probe of ["import https from 'node:https';", "const h = await import('https');", "const d = require('node:dns');", "import x from 'http2';", "createRequire(import.meta.url)"])
        assert.ok(DIAL.test(probe), probe);
    const dialers = files.filter((f) => DIAL.test(code(read(f))));
    assert.deepEqual(dialers, ['netlify/functions/_outbound.mjs'], 'REGRESSION: a second way out to a customer\'s address');
    const swappers = files.filter((f) => f !== 'netlify/functions/_outbound.mjs' && code(read(f)).includes('replaceOutboundNetwork'));
    assert.deepEqual(swappers, [], 'only a test replaces the network leg');
    // The posts moved onto it so far (§0.345): the audit stream. A rule's webhook and a subscription follow (§0.346, §0.347).
    const stream = code(read('netlify/functions/_auditStream.mjs'));
    assert.ok(stream.includes('await postOutbound(dest.url, { headers, body })'), 'REGRESSION: the audit stream posts around the one sender');
    for (const f of ['netlify/functions/_auditStream.mjs', 'netlify/functions/audit-stream.mjs', 'netlify/functions/_auditPayload.mjs'])
        assert.ok(!/\bfetch\s*\(/.test(code(read(f))), `REGRESSION: ${f} reads a destination's address and holds a fetch`);
    // Since §0.347 a subscription posts through it too: one post per subscription, no fetch in its function.
    const hooks = code(read('netlify/functions/webhooks.mjs'));
    assert.equal(hooks.split('await postOutbound(sub.targetUrl, {').length - 1, 1, 'REGRESSION: a subscription posts around the one sender');
    assert.ok(!/\bfetch\s*\(/.test(hooks), 'REGRESSION: webhooks.mjs holds a fetch');
});

// ── OUT14 the live pieces ────────────────────────────────────────────────────

test('OUT14: outside a test run the sender\'s pieces are Node\'s own; the deadline fires at DELIVERY_TIMEOUT_MS, and settling stops it', () => {
    const live = networkDeps({});
    assert.equal(live.request, https.request, 'REGRESSION: the live request is not Node\'s');
    assert.equal(live.resolve, resolveName, 'REGRESSION: the live lookup is not the checked resolver');
    assert.equal(live.startTimer, realTimer);
    const testRun = networkDeps({ NODE_TEST_CONTEXT: 'child-v8' });
    assert.equal(testRun.request, NO_NETWORK);
    assert.equal(testRun.resolve, NO_LOOKUP);
    // The clock faked by node:test's mock.timers — realTimer's own timer driven, never waited on.
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
        let fired = 0;
        realTimer(() => { fired++; }, DELIVERY_TIMEOUT_MS);
        mock.timers.tick(DELIVERY_TIMEOUT_MS - 1);
        assert.equal(fired, 0, 'not before the deadline');
        mock.timers.tick(1);
        assert.equal(fired, 1, 'at the deadline');
        const stop = realTimer(() => { fired++; }, DELIVERY_TIMEOUT_MS);
        stop();
        mock.timers.tick(DELIVERY_TIMEOUT_MS * 2);
        assert.equal(fired, 1, 'a settled post stops its deadline');
    } finally { mock.timers.reset(); }
});
