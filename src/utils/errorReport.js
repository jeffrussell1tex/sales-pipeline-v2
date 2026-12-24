// errorReport.js — what a failure of ours tells the error tracker, Sentry (state §0.450, guide §18b262; Jeff, 15 Dec, Q101 A).
//
// Each report is built here from the few facts named, never from an error or a request copied whole: what failed, our words
// for how, the place in our code, the release, the site, the org's id. Never an error's own message (it can quote a record's
// value), a body, a header, an address past its function's name, or who the member is.
// Off, nothing sent, until the site has its one key, VITE_SENTRY_DSN: read by the screens as built and by the functions as they
// run (_faults.mjs reportFault); never on this machine, which `netlify dev` hands the dev site's key. No SDK: Sentry's own collects addresses, headers, console lines and clicks until each is turned off.

/** Where a key's reports go, or null: anything but Sentry's own https address with a key and a project is off. */
export function endpointOf(dsn) {
    let u;
    try { u = new URL(String(dsn ?? '').trim()); } catch { return null; }
    const project = u.pathname.slice(1);
    if (u.protocol !== 'https:' || u.password || !/^[0-9a-f]{32}$/i.test(u.username) || !u.hostname.endsWith('.sentry.io') || !/^\d+$/.test(project)) return null;
    return `https://${u.host}/api/${project}/envelope/?sentry_version=7&sentry_key=${u.username}`;
}

const held = (v, shape) => (typeof v === 'string' && shape.test(v) ? v : undefined);

/** One report as Sentry's envelope, { key, body }; two reports of one `key` are one issue there. `said` is the caller's to keep clean. */
export function reportOf({ title, where, said = '', spot = '', frames = [], method, request, org, environment, release, platform, now = Date.now() }) {
    const place = held(where, /^[\w .-]{1,80}$/) ?? 'unknown', words = said.slice(0, 400);
    const key = [title, place, words.replace(/:\d+/g, ''), spot];   // a line number moves with every release
    const id = crypto.randomUUID().replaceAll('-', '');
    const event = {
        event_id: id, timestamp: now / 1000, platform, level: 'error', transaction: place, fingerprint: key,
        environment: held(environment, /^[\w.:-]{1,64}$/) ?? 'unknown', release: held(release, /^[\w.-]{1,64}$/),
        sdk: { name: 'app.javascript', version: '1.0.0', settings: { infer_ip: 'never' } },   // no address read off the connection
        tags: { method: held(method, /^[A-Z]{3,7}$/), request: held(request, /^[0-9a-f-]{36}$/), org: held(org, /^org_\w{1,60}$/) },
        exception: { values: [{ type: title, value: words ? `${place}: ${words}` : place, ...(frames.length ? { stacktrace: { frames } } : {}) }] },
    };
    return { key: key.join('|'), body: [{ event_id: id, sent_at: new Date(now).toISOString() }, { type: 'event' }, event].map((x) => JSON.stringify(x)).join('\n') };
}

// ── The screens ──────────────────────────────────────────────────────────────
// The engines' own sentences, said in ours: theirs can quote the value ("Acme" is not a function).
const WORDS = [
    [/^Cannot (read|set) propert|^Cannot destructure|^Cannot convert undefined|^(undefined|null) is not an object/, 'a value was missing'],
    [/ is not a (function|constructor)/, 'something called is not a function'],
    [/ is not defined$|^Can't find variable|^Cannot access .* before initialization$/, 'a name is not defined'],
    [/ is not iterable/, 'a value is not a list'],
    [/^Maximum call stack|^too much recursion/, 'a call that never ends'],
];
export function wordsOf(error) {
    const m = String(error?.message ?? ''), react = /^Minified React error #(\d{1,4});/.exec(m);
    const words = react ? `React error ${react[1]}` : WORDS.find(([shape]) => shape.test(m))?.[1];
    return [held(error?.name, /^[A-Za-z]\w{0,60}$/) ?? 'Error', words].filter(Boolean).join(', ');
}

const V8 = /^\s*at (?:(.*?) \()?(.+?):(\d+):(\d+)\)?$/, GECKO = /^(.*?)@(.+?):(\d+):(\d+)$/;
/** A stack's lines in our own bundle, oldest first as Sentry reads them; no other line, so never the message's. */
export function framesOf(stack, origin) {
    const frames = [];
    for (const line of String(stack ?? '').split('\n')) {
        const m = V8.exec(line) || GECKO.exec(line);
        if (!m || !m[2].startsWith(`${origin}/assets/`)) continue;
        const name = (m[1] || '').replace(/^(async|new) /, '').replace(/ \[as .*\]$/, '');
        frames.push({ function: held(name, /^[\w$.<>/*]{1,80}$/) ?? '?', filename: m[2].slice(origin.length), lineno: Number(m[3]), colno: Number(m[4]), in_app: true });
    }
    return frames.slice(0, 30).reverse();
}

export const PAGE_REPORTS = 10;   // a page load sends no more, and one fault once
let screen = null;

function send(facts) {
    if (!screen) return;
    try {
        const { to, orgOf, release, seen } = screen, top = facts.frames?.at(-1);
        const { key, body } = reportOf({ org: orgOf(), ...facts, spot: top ? `${top.filename} ${top.lineno} ${top.colno}` : '', environment: location.host, release, platform: 'javascript' });
        if (seen.has(key) || seen.size >= PAGE_REPORTS) return;
        seen.add(key);
        fetch(to, { method: 'POST', body, keepalive: true, credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => {});
    } catch { /* a report never adds a fault of its own */ }
}
const framesHere = (error) => framesOf(error?.stack, location.origin);

/** A screen a boundary caught. */
export function reportCrash(error, where) {
    if (screen) send({ title: 'Screen crashed', where, said: wordsOf(error), frames: framesHere(error) });
}

// An error nothing caught: only where our own code is in its stack (never an extension's), and never a request that did not
// get through — an offline phone, one given up, a file an old page asks for.
const NOT_GOT_THROUGH = /^Failed to fetch|^Load failed|^NetworkError when|^The network connection was lost|^error loading dynamically|^Importing a module script failed/i;
function uncaught(error) {
    if (typeof error?.stack !== 'string' || error.name === 'AbortError' || error.name === 'TimeoutError' || NOT_GOT_THROUGH.test(error.message)) return;
    const frames = framesHere(error);
    if (frames.length) send({ title: 'Error on a page', where: 'page', said: wordsOf(error), frames });
}

/** A 5xx that is no answer of ours (no `error` in words): the function ran out of time or crashed, and only the screen saw it. `org` is the one asked in. */
export async function reportNoAnswer(url, method, res, org) {
    if (!screen || res.status < 500) return;
    try {
        const body = await res.clone().json().catch(() => null);
        if (typeof body?.error !== 'string') send({ title: 'Function did not answer', where: /\/\.netlify\/functions\/([\w-]+)/.exec(String(url))?.[1], said: `answered ${Number(res.status)}`, method: method || 'GET', org });
    } catch { /* as above */ }
}

/** Called once, by main.jsx. Answers whether reports are on. */
export function startErrorReports({ dsn, release, orgOf }) {
    const to = /^(localhost|127\.0\.0\.1)(:|$)/.test(location.host) ? null : endpointOf(dsn);
    screen = to && { to, orgOf, release, seen: new Set() };
    if (!to) return false;
    window.addEventListener('error', (e) => uncaught(e.error));
    window.addEventListener('unhandledrejection', (e) => uncaught(e.reason));
    return true;
}
