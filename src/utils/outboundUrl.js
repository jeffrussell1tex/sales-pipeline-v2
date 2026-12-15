// outboundUrl.js — the one rule for an address the server posts to on a customer's behalf (state §0.345; OPEN_ITEMS §1
// item 7.6; Jeff, 9 Dec: "Check where it connects", "443 or 1024–65535").
//
// An audit stream destination, a webhook subscription and an automation rule's webhook each post the org's records to
// an address someone typed. Without a rule the server is a probe of its own network: https://10.0.0.5/, the cloud's
// metadata address, a loopback service. This module is the rule, pure — no import, only the global URL — so the screens
// (Vite) and the functions read one copy:
//   checkDestination   the typed or stored address: https, no user name or password, port 443 or 1024–65535, a public
//                      host — run at a save on an address named anew (a held one never asked) and again before every send
//   addressRefused     one IP address: a literal in the address, or what the name resolved to, checked where the one
//                      sender connects (netlify/functions/_outbound.mjs) — a name that points at a private address, or
//                      changes its answer between a check and the send, is refused there
// No other file holds a private range, a local name or a second copy of either (THE GUARD, tests/outbound-url.test.mjs).

export const OUTBOUND_URL_MAX = 2048;
const LABEL = 'Endpoint URL';

// The hint under every Endpoint URL box: the audit stream's, a webhook subscription's and a rule's webhook's.
export const DESTINATION_HELP = 'One https:// address on the public internet — no user name or password in it, port 443 or 1024–65535. A private, local or reserved address is refused, at Save and before every post. Redirects are not followed.';

// Names that can only mean a private network: RFC 6761's special names, RFC 6762's mDNS and its private-use list,
// RFC 8375's home.arpa (arpa whole), ICANN's .internal, and the in-cluster names a platform's own network answers.
export const LOCAL_SUFFIXES = Object.freeze([
    'localhost', 'local', 'internal', 'arpa', 'test', 'example', 'invalid', 'onion', 'alt',
    'lan', 'home', 'corp', 'intranet', 'private', 'svc',
]);

// IPv4 ranges no post may reach: every IANA special-purpose block that is not globally reachable, multicast, and the
// reserved block (which holds the broadcast address).
const V4 = [
    ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
    ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
    ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];

const V4_RE = /^(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/;
/** A dotted quad as the URL parser and the resolver write it → its 32-bit number, else null (no leading zeros, each ≤ 255). */
export function ipv4Of(s) {
    const m = V4_RE.exec(String(s));
    if (!m) return null;
    const p = m.slice(1).map(Number);
    if (p.some((n) => n > 255)) return null;
    return ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0;
}
const V4_TABLE = V4.map(([base, len]) => [ipv4Of(base), (0xffffffff << (32 - len)) >>> 0]);
const v4Refused = (n) => V4_TABLE.some(([base, mask]) => ((n & mask) >>> 0) === base);

/** An IPv6 address (brackets and a dotted tail allowed; a zone id is not) → its eight 16-bit words, else null. */
export function ipv6Of(s) {
    let h = String(s).replace(/^\[|\]$/g, '');
    if (!h.includes(':')) return null;
    const lastColon = h.lastIndexOf(':');
    if (h.slice(lastColon + 1).includes('.')) {                   // a dotted tail: ::ffff:127.0.0.1 → ::ffff:7f00:1
        const v4 = ipv4Of(h.slice(lastColon + 1));
        if (v4 === null) return null;
        h = h.slice(0, lastColon + 1) + (v4 >>> 16).toString(16) + ':' + (v4 & 0xffff).toString(16);
    }
    const halves = h.split('::');
    if (halves.length > 2) return null;
    const words = (part) => (part === '' ? [] : part.split(':'));
    const head = words(halves[0]);
    const rest = halves.length === 2 ? words(halves[1]) : [];
    const groups = [...head, ...rest];
    if (!groups.every((g) => /^[0-9a-f]{1,4}$/i.test(g))) return null;
    let w;
    if (halves.length === 2) {
        if (groups.length > 7) return null;
        w = [...head, ...Array(8 - groups.length).fill('0'), ...rest];
    } else {
        if (groups.length !== 8) return null;
        w = head;
    }
    return w.map((g) => parseInt(g, 16));
}

// The IPv4 address an IPv6 address carries where the network may route it there: mapped ::ffff:0:0/96, compatible ::/96
// (holding :: and ::1), SIIT ::ffff:0:0:0/96, NAT64 64:ff9b::/96, 6to4 2002::/16 — judged as that IPv4.
function embeddedV4(w) {
    const zero = (from, to) => w.slice(from, to).every((x) => x === 0);
    const v4 = (hi, lo) => ((hi << 16) | lo) >>> 0;
    if (zero(0, 5) && w[5] === 0xffff) return v4(w[6], w[7]);
    if (zero(0, 6)) return v4(w[6], w[7]);
    if (zero(0, 4) && w[4] === 0xffff && w[5] === 0) return v4(w[6], w[7]);
    if (w[0] === 0x64 && w[1] === 0xff9b && zero(2, 6)) return v4(w[6], w[7]);
    if (w[0] === 0x2002) return v4(w[1], w[2]);
    return null;
}

function v6Refused(w) {
    const v4 = embeddedV4(w);
    if (v4 !== null) return v4Refused(v4);
    if ((w[0] & 0xe000) !== 0x2000) return true;                 // only global unicast, 2000::/3
    if (w[0] === 0x2001 && w[1] < 0x0200) return true;           // 2001::/23 IETF protocol assignments (Teredo inside)
    if (w[0] === 0x2001 && w[1] === 0x0db8) return true;         // 2001:db8::/32 documentation
    if (w[0] === 0x3fff && w[1] < 0x1000) return true;           // 3fff::/20 documentation
    return false;
}

/** One IP address — a literal in the address, or what a name resolved to: true when no post may connect to it. Unreadable → refused. */
export function addressRefused(address) {
    const s = String(address ?? '');
    const n = ipv4Of(s);
    if (n !== null) return v4Refused(n);
    const w = ipv6Of(s);
    if (w !== null) return v6Refused(w);
    return true;
}

/** A host name (not an IP) that cannot be a public DNS name, by its shape alone: 'invalid', 'single', 'local', else null. */
function nameRefused(hostname) {
    let h = hostname.toLowerCase();
    if (h.endsWith('.')) h = h.slice(0, -1);                     // one root dot: 'localhost.' is localhost
    if (!h || h.length > 253) return 'invalid';
    const labels = h.split('.');
    if (labels.some((l) => !l || l.length > 63)) return 'invalid';
    if (LOCAL_SUFFIXES.some((x) => h === x || h.endsWith('.' + x))) return 'local';
    if (labels.length < 2) return 'single';
    return null;
}

const portRefused = (port) => port !== '' && !(Number(port) >= 1024 && Number(port) <= 65535);

const refusal = (kind, error) => ({ ok: false, kind, error });

/**
 * The one destination rule: { ok: true, value: <the address as it is stored and sent> } or { ok: false, kind, error } in
 * words that never repeat the address. Run at a save on an address named anew, and again before every send.
 */
export function checkDestination(raw) {
    if (raw === undefined || raw === null) return refusal('required', `${LABEL} is required.`);
    if (typeof raw !== 'string') return refusal('notText', `${LABEL} must be text.`);
    const s = raw.trim();
    if (!s) return refusal('required', `${LABEL} is required.`);
    // A space, a tab or a line break inside (state §0.358): the parser encodes or drops it, so a label pasted with the address
    // became part of it and every post went elsewhere. Asked first: it is what went wrong, whatever else did.
    if (/\s/.test(s)) return refusal('space', `${LABEL} must not have a space or a line break inside it — paste the address alone.`);
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) return refusal('noScheme', `${LABEL} must start with https://.`);
    let u;
    try { u = new URL(s); } catch { return refusal('invalid', `${LABEL} is not a valid URL.`); }
    if (u.protocol !== 'https:') return refusal('scheme', `${LABEL} must use https://.`);
    if (u.username || u.password) return refusal('credentials', `${LABEL} must not carry a user name or password.`);
    if (portRefused(u.port)) return refusal('port', `${LABEL} must use port 443, or a port from 1024 to 65535.`);
    const host = u.hostname;
    if (host.startsWith('[') || ipv4Of(host) !== null) {
        if (addressRefused(host)) return refusal('host', `${LABEL} must be a public address — not a private, local or reserved one.`);
    } else {
        const why = nameRefused(host);
        if (why === 'invalid') return refusal('invalid', `${LABEL} is not a valid URL.`);
        if (why === 'single') return refusal('host', `${LABEL} must name a full host, like hooks.example.com.`);
        if (why === 'local') return refusal('host', `${LABEL} must be a public host — not a local or private name.`);
    }
    if (u.href.length > OUTBOUND_URL_MAX) return refusal('tooLong', `${LABEL} must be 2,048 characters or fewer.`);
    return { ok: true, value: u.href };
}

/** An address a save names is the held one when both read as the same text, or the same address once parsed: never asked again. */
export function sameDestination(named, held) {
    if (typeof named !== 'string' || typeof held !== 'string') return false;
    if (named.trim() === held.trim()) return true;
    // One held with a space inside is refused at every send (state §0.358): its owner's corrected address is one named anew.
    if (/\s/.test(held.trim()) && !/\s/.test(named.trim())) return false;
    try { return new URL(named.trim()).href === new URL(held.trim()).href; } catch { return false; }
}

/** The host an audit row, a log line or a screen names an address by — never its path or query, which can carry a key. */
export function hostOf(url) {
    try { return new URL(String(url)).host || 'invalid url'; } catch { return 'invalid url'; }
}
