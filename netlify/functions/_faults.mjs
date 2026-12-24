// What a failure is in the function log (state §0.449, guide §18b261; Jeff, 15 Dec, Q106 A): its kind, the code, the table,
// column and constraint it names, and where in our code it was thrown — never its message. A failed statement's message is
// the statement and its values, the database's and JSON.parse's quote a value, a mail or text service's an address.
import { siteKey } from '../../src/utils/jobHealth.js';
import { endpointOf, reportOf } from '../../src/utils/errorReport.js';

const word = (v) => (/^[\w.:-]{1,64}$/.test(v ?? '') ? String(v) : '');

// `    at async saveIt (file:///…/accounts.mjs:512:9)` → "saveIt accounts.mjs:512": our own frames alone, read after the
// message, so no line of a message is taken for one. A deployed function is one bundle, so drizzle's are known by name there.
const FRAME = /^\s+at (?:async )?(?:(?:new )?([\w$.<>]+) (?:\[as [\w$]+\] )?\()?[^()]*?([\w.-]+\.\w+):(\d+):\d+\)?$/;
function placesOf(e) {
    const stack = String(e.stack ?? ''), message = String(e.message ?? ''), from = stack.indexOf(message);
    if (from < 0) return [];
    return stack.slice(from + message.length).split('\n').filter((l) => !/node:|node_modules|NeonHttp/.test(l)).map((l) => FRAME.exec(l)).filter(Boolean)
        .slice(0, 3).map(([, fn, file, line]) => `${fn ? `${fn} ` : ''}${file}:${line}`);
}

export function faultOf(e) {
    if (!e || typeof e !== 'object') return `thrown ${e === null ? 'null' : typeof e}`;
    const chain = [];   // the error, what drizzle wrapped, what the driver met
    for (let x = e; x && typeof x === 'object' && chain.length < 5; x = x.cause ?? x.sourceError) chain.push(x);
    const first = (of) => chain.map((x) => word(of(x))).find(Boolean);
    const kind = chain.map((x) => word(x.name)).filter((n) => n && n !== 'Error').pop() || (e instanceof Error ? 'Error' : '');
    const said = [kind, first((x) => x.errors?.[0]?.code ?? x.code ?? x.reason), first((x) => x.status), first((x) => x.table), first((x) => x.column), first((x) => x.constraint)];
    const places = chain.map(placesOf).find((p) => p.length);
    return `${said.filter(Boolean).join(' ')}${places ? ` at ${places.join(' < ')}` : ''}`;
}

// The code in a service's JSON answer (Twilio's `code`, Resend's `name`, a sign-in's `error`, Google's `error.status`,
// Microsoft's `error.code`), or ''; its message quotes the number or the address.
export const codeIn = (text) => { try { const j = JSON.parse(text), e = j?.error; return word(j?.code ?? j?.name ?? (typeof e === 'string' ? e : e?.status ?? e?.code)); } catch { return ''; } };

// ── The error tracker (state §0.450, guide §18b262) ──────────────────────────
const REPORT_MS = 2_000;                    // no function waits longer for it
export const SAME_FAULT_MS = 5 * 60_000;    // one running copy says one fault once in five minutes
const sent = new Map();
let quietUntil = 0;                         // Sentry said to wait, or was not reached
// Where this site's reports go, or null: no key, or `netlify dev`, which hands this machine the dev site's.
const trackerOf = (env) => (env.NETLIFY_DEV ? null : endpointOf(env.VITE_SENTRY_DSN));
/** Whether this site has its key. */
export const reportsOn = (env = process.env) => !!trackerOf(env);

/** Tells the tracker of a failure: awaited, ended at REPORT_MS, never throws. Answers whether it was taken. `said` is the caller's to keep clean. */
export async function reportFault(where, error, { title = 'Function failed', said, request, env = process.env, post, now = Date.now() } = {}) {
    try {
        const to = trackerOf(env);
        if (!to || now < quietUntil || (!post && env.NODE_TEST_CONTEXT)) return false;   // a test run reaches no network by default
        const { key, body } = reportOf({ title, where, said: said ?? (error ? faultOf(error) : ''), request, environment: siteKey(env), platform: 'node', now });
        if (now - (sent.get(key) ?? -Infinity) < SAME_FAULT_MS) return false;
        sent.set(key, now);
        const res = await (post ?? fetch)(to, { method: 'POST', body, headers: { 'Content-Type': 'application/x-sentry-envelope' }, redirect: 'manual', signal: AbortSignal.timeout(REPORT_MS) });
        if (res.status === 429) quietUntil = now + SAME_FAULT_MS;
        await res.body?.cancel();
        return res.status === 200;
    } catch {
        quietUntil = now + SAME_FAULT_MS;   // one request waits for a tracker that is down, not each
        return false;
    }
}
