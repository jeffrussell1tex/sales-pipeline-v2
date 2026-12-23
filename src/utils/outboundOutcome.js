// outboundOutcome.js — how a post to a customer's address ended, in fixed words (state §0.345; OPEN_ITEMS §1 item 7.6;
// Jeff, 9 Dec: "Error, say the status", "4 s, pause after 10").
//
// The one sender (netlify/functions/_outbound.mjs) answers one of four endings, and never throws:
//   answered    the endpoint answered — `status`, any, a 3xx too: a redirect is never followed
//   refused     known not sent, nothing left the server — `why`: 'address' (the rule refused it, or what its name
//               resolved to) or 'request' (the request could not be made)
//   unreached   known not delivered: it failed before the TLS handshake, and no byte of a request can be read before
//               that — `why`: 'name' (no such name), 'dns' (the name's own servers failed it or never answered),
//               'lookup' (our resolver failed), 'certificate', 'connect', 'deadline'
//   unknown     after the handshake, before an answer: it may have arrived — `why`: 'deadline' or 'reset'
// Every word said of one comes from here: never the address, an address it resolved to, or the network's own text (it
// can carry the address, a user name and a password). Pure, no import, so a screen reads the same words.

export const DELIVERY_TIMEOUT_MS = 4000;        // one post, all of it: the lookup, the connect, TLS and the answer's head
export const DNS_TRY_MS = 2000;                 // one name's lookup, both families, by our own clock: c-ares counts its tries for each name server, so two silent ones outlast the post (state §0.431)
export const DNS_ALIVE_MS = 1000;               // whether our own resolver answers at all, asked once a name never answered (state §0.431)
export const MAX_CONSECUTIVE_FAILURES = 10;     // then a destination pauses itself
const SECONDS = DELIVERY_TIMEOUT_MS / 1000;

/** A status the endpoint answered that is a delivery: 200–299 alone. */
export const deliveredStatus = (status) => Number.isInteger(status) && status >= 200 && status < 300;
/** A post that was delivered: answered, 200–299. */
export const outboundDelivered = (r) => r?.outcome === 'answered' && deliveredStatus(r.status);
/** A failure that counts toward a destination's pause: every one but our own resolver's — a fault of ours never pauses a customer's endpoint. */
export const outboundCounted = (r) => !outboundDelivered(r) && !(r?.outcome === 'unreached' && r?.why === 'lookup');

const UNREACHED = Object.freeze({
    name: 'not sent — the name was not found',
    dns: "not sent — the name's DNS servers did not answer",
    lookup: 'not sent — the name could not be looked up',
    certificate: "not sent — the endpoint's certificate was not accepted",
    deadline: `not sent — no connection within ${SECONDS} s`,
});

/** Every `why` each ending can carry, as the sender answers them — what a reader of the words walks (the run history's). */
export const OUTBOUND_WHYS = Object.freeze({
    refused: Object.freeze(['address', 'request']),
    unreached: Object.freeze([...Object.keys(UNREACHED), 'connect']),
    unknown: Object.freeze(['deadline', 'reset']),
});

/** How a post ended, lower case, for a rule's run line ("webhook: …"). */
export function outboundSaid(r) {
    const o = r?.outcome;
    const why = r?.why;
    if (o === 'answered' && Number.isInteger(r.status)) {
        if (deliveredStatus(r.status)) return 'delivered';
        return r.status >= 300 && r.status < 400
            ? `the endpoint answered ${r.status} — redirects are not followed`
            : `the endpoint answered ${r.status}`;
    }
    if (o === 'refused') return why === 'request' ? 'not sent — the request could not be made' : 'not sent — the address is not allowed';
    if (o === 'unreached') return Object.hasOwn(UNREACHED, why) ? UNREACHED[why] : 'not sent — the endpoint could not be reached';
    if (o === 'unknown') return why === 'deadline' ? `no answer within ${SECONDS} s — it may have arrived` : 'the connection closed before an answer — it may have arrived';
    return 'no answer';
}

/** The same words as a sentence, for a destination's stored last error. */
export function outboundSentence(r) {
    const s = outboundSaid(r);
    return s.charAt(0).toUpperCase() + s.slice(1);
}

/** A destination that paused itself, and why. */
export const pausedWords = (reason) => `Paused after ${MAX_CONSECUTIVE_FAILURES} consecutive failures — last: ${reason}`;
