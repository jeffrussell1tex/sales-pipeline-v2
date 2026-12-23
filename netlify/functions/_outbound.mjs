// _outbound.mjs — the one sender: every post to an address a customer typed (state §0.345; OPEN_ITEMS §1 item 7.6;
// Jeff, 9 Dec: "Check where it connects", "4 s, pause after 10").
//
// An audit stream destination, a webhook subscription and an automation rule's webhook each post here, and nowhere else
// (THE GUARD, tests/outbound.test.mjs). What it holds to, before and during every post:
//   - the stored address is checked again by the one rule (src/utils/outboundUrl.js checkDestination) — a held address
//     saved before the rule, or under an older one, is refused here, never sent;
//   - an IP literal is checked before anything (net dials a literal without asking the lookup);
//   - a name is resolved HERE, by its own c-ares resolver, and the lookup Node dials through answers only addresses it
//     checked: one refused address in the answer refuses the post whole — the address dialled is the address checked, so a
//     name that points at a private address, or changes its answer between a check and the send, is never reached;
//   - no redirect is followed (https.request follows none; a 3xx is an answer, not a delivery);
//   - one deadline, DELIVERY_TIMEOUT_MS, over the lookup, the connect, TLS and the answer's head — the answer's body is
//     never read;
//   - no pooled socket and no proxy (agent: false), the certificate checked by the name;
//   - it never throws, and says how it ended in a few fixed endings (src/utils/outboundOutcome.js) — never the network's
//     own text, which can carry the address.
// Under `node --test` the network is never reached unless a test hands its own pieces in: a suite fakes the network leg
// (replaceOutboundNetwork) or hands httpsNetwork the pieces it means to run.
import https from 'node:https';
import { Resolver } from 'node:dns/promises';
import { isIP } from 'node:net';
import { urlToHttpOptions } from 'node:url';
import { checkDestination, addressRefused } from '../../src/utils/outboundUrl.js';
import { DELIVERY_TIMEOUT_MS, DNS_TRY_MS, DNS_ALIVE_MS } from '../../src/utils/outboundOutcome.js';

export const OUTBOUND_HEADER_MAX = 16 * 1024;
const WHY = Symbol('outbound why');                           // the one thing read off an error of ours — never its message
const fail = (why) => Object.assign(new Error('outbound'), { [WHY]: why });
const CERT_CODE = /^(ERR_TLS_|ERR_SSL_|CERT_|UNABLE_TO_|DEPTH_ZERO_|SELF_SIGNED_)/;
const NO_NAME = new Set(['ENOTFOUND', 'ENODATA']);            // the name has no address: the endpoint's fault, not ours
// The name's own servers failed it (a lame or dead name server, broken DNSSEC) or never answered: the endpoint's too,
// counted toward its pause — else a dead domain would cost every audited write its lookup, with no end (§0.345 review).
// A name nobody answered for either family is theirs only while our own resolver answers another (state §0.431): c-ares says
// ETIMEOUT for both. Anything else — our resolver refused, a bad answer, a throw — is ours, said and never counted.
const THEIRS = new Set(['ESERVFAIL', 'ETIMEOUT']);

// A resolver for one wait of `ms`: each name server is given half of it before the next is asked, and it is asked again while there
// is time. The wait itself is ended by `timed`, never by c-ares's count.
const resolverFor = (ms) => new Resolver({ timeout: ms / 2, tries: 2 });
/** Runs `ask` over the resolver and ends its lookups when the post ends, or after `ms` by our own clock — `late()` says it was the clock. */
async function timed(resolver, signal, ms, ask) {
    let late = false;
    const cancel = () => resolver.cancel();
    const clock = setTimeout(() => { late = true; cancel(); }, ms);
    signal?.addEventListener('abort', cancel, { once: true });
    try { return await ask(() => late); }
    finally { clearTimeout(clock); signal?.removeEventListener('abort', cancel); }
}

/** Whether our own resolver answers: one well-known name, asked of it for DNS_ALIVE_MS — any answer, "no such name" too, is one. */
export const resolverAnswers = (signal, resolver = resolverFor(DNS_ALIVE_MS)) => timed(resolver, signal, DNS_ALIVE_MS, async () => {
    try { await resolver.resolve4('example.com'); return true; }
    catch (e) { return NO_NAME.has(e?.code) || e?.code === 'ESERVFAIL'; }
});

/**
 * A name's addresses, by its own resolver (one per post, so a post's deadline cancels its own lookups and no other):
 * [{ address, family }], at least one, or it throws 'name' (no such name), 'dns' (the name's own servers failed it or
 * never answered) or 'lookup' (our resolver failed). One family failing leaves the other's answer; both have DNS_TRY_MS,
 * and one still unanswered then is ETIMEOUT, as c-ares would have said.
 */
export async function resolveName(hostname, signal, resolver = resolverFor(DNS_TRY_MS), answers = resolverAnswers) {
    const { addresses, codes } = await timed(resolver, signal, DNS_TRY_MS, async (late) => {
        const ask = (family) => Promise.resolve().then(() => (family === 4 ? resolver.resolve4(hostname) : resolver.resolve6(hostname)));   // a throw is a failed family
        const [v4, v6] = await Promise.allSettled([ask(4), ask(6)]);
        const of = (r, family) => (r.status === 'fulfilled' && Array.isArray(r.value) ? r.value.map((address) => ({ address, family })) : []);
        const found = [...of(v4, 4), ...of(v6, 6)];
        if (found.length) return { addresses: found };
        const code = (r) => (r.status !== 'rejected' ? 'ENODATA' : late() && r.reason?.code === 'ECANCELLED' ? 'ETIMEOUT' : String(r.reason?.code ?? ''));
        return { codes: [v4, v6].map(code) };
    });
    if (addresses) return addresses;
    if (codes.every((c) => c === 'ETIMEOUT') && !(await answers(signal))) throw fail('lookup');
    throw fail(codes.every((c) => NO_NAME.has(c)) ? 'name' : codes.every((c) => NO_NAME.has(c) || THEIRS.has(c)) ? 'dns' : 'lookup');
}

/**
 * The lookup handed to https.request: answers only addresses it checked, in the shape Node asked for ({ all: true } an
 * array; else one address and its family) — never an empty answer (net throws on one), never one after the deadline.
 */
export function checkedLookup(state, resolve, refused = addressRefused) {
    return (hostname, options, callback) => {
        Promise.resolve()
            .then(() => resolve(hostname, state.signal))
            .then((answer) => {
                if (state.done) return callback(fail('deadline'));
                const list = Array.isArray(answer) ? answer : [];
                if (list.some((a) => refused(a?.address))) return callback(fail('address'));
                const family = options?.family === 4 || options?.family === 6 ? options.family : 0;
                const pick = family ? list.filter((a) => a.family === family) : list;
                if (!pick.length) return callback(fail('name'));
                if (options?.all) return callback(null, pick.map(({ address, family: f }) => ({ address, family: f })));
                return callback(null, pick[0].address, pick[0].family);
            }, (e) => callback(state.done ? fail('deadline') : e?.[WHY] ? e : fail('lookup')))
            .catch(() => {});                                  // a throw inside net's own callback: the deadline settles the post
    };
}

export const realTimer = (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); };
// Under `node --test`, the default pieces reach no network: a suite that means to run the real ones hands them in.
export const NO_NETWORK = () => { throw fail('request'); };
export const NO_LOOKUP = () => Promise.reject(fail('lookup'));
export function networkDeps(env = process.env) {
    if (env.NODE_TEST_CONTEXT) return { request: NO_NETWORK, resolve: NO_LOOKUP, startTimer: realTimer };
    return { request: https.request, resolve: resolveName, startTimer: realTimer };
}

function endingOf(e, state) {
    const why = e?.[WHY];
    if (why === 'address' || why === 'request') return { outcome: 'refused', why };
    if (why) return { outcome: 'unreached', why };              // 'name', 'lookup', 'deadline'
    if (state.handshake) return { outcome: 'unknown', why: 'reset' };
    if (CERT_CODE.test(String(e?.code ?? ''))) return { outcome: 'unreached', why: 'certificate' };
    return { outcome: 'unreached', why: 'connect' };
}

/** The network leg: one POST of `body` to the parsed address `u`. Never throws. The pieces are Node's unless a test hands its own. */
export function httpsNetwork(u, { headers = {}, body = '' } = {}, deps = {}) {
    const { request, resolve, startTimer, refused } = { ...networkDeps(), refused: addressRefused, ...deps };
    return new Promise((done) => {
        let o;
        try { o = urlToHttpOptions(u); } catch { done({ outcome: 'refused', why: 'request' }); return; }
        const host = o.hostname;
        if (isIP(host) && addressRefused(host)) { done({ outcome: 'refused', why: 'address' }); return; }
        const text = String(body ?? '');
        const ac = new AbortController();
        const state = { done: false, handshake: false, signal: ac.signal };
        let req = null;
        let stop = () => {};
        const settle = (r) => {
            if (state.done) return;
            state.done = true;
            stop();
            ac.abort();
            try { req?.destroy(); } catch { /* already gone */ }
            done(r);
        };
        stop = startTimer(() => settle(state.handshake ? { outcome: 'unknown', why: 'deadline' } : { outcome: 'unreached', why: 'deadline' }), DELIVERY_TIMEOUT_MS);
        try {
            req = request({
                protocol: 'https:', hostname: host, port: o.port || 443, path: o.path, method: 'POST',
                headers: { ...headers, 'Content-Length': Buffer.byteLength(text) },
                agent: false,
                lookup: checkedLookup(state, resolve, refused),
                maxHeaderSize: OUTBOUND_HEADER_MAX,
            });
        } catch {
            settle({ outcome: 'refused', why: 'request' });
            return;
        }
        req.on('socket', (s) => s?.once?.('secureConnect', () => { state.handshake = true; }));
        req.on('response', (res) => {
            res.on('error', () => {});
            const status = res.statusCode;
            settle({ outcome: 'answered', status });
            res.destroy();
        });
        req.on('error', (e) => settle(endingOf(e, state)));     // stays after settle: a late error never crashes
        req.on('close', () => settle(state.handshake ? { outcome: 'unknown', why: 'reset' } : { outcome: 'unreached', why: 'connect' }));
        req.end(text);
    });
}

const ENDINGS = new Set(['answered', 'refused', 'unreached', 'unknown']);
const endingRead = (r) => (r && ENDINGS.has(r.outcome) && (r.outcome !== 'answered' || Number.isInteger(r.status))
    ? (r.outcome === 'answered' ? { outcome: 'answered', status: r.status } : { outcome: r.outcome, why: String(r.why ?? '') })
    : { outcome: 'unknown', why: 'reset' });

let network = (u, init) => httpsNetwork(u, init);

/** The one sender: POST `body` with `headers` to a customer's address. → { outcome, status } or { outcome, why }; never throws. */
export async function postOutbound(url, init) {
    const { headers = {}, body = '' } = init !== null && typeof init === 'object' ? init : {};   // never a throw for what it is handed
    const checked = checkDestination(url);
    if (!checked.ok) return { outcome: 'refused', why: 'address' };
    try {
        return endingRead(await network(new URL(checked.value), { headers, body }));
    } catch {
        return { outcome: 'unknown', why: 'reset' };
    }
}

/** Tests only: the network leg a suite stands in for. Returns the one it replaced, for the suite to put back. */
export function replaceOutboundNetwork(fake) {
    const was = network;
    if (typeof fake === 'function') network = fake;
    return was;
}
