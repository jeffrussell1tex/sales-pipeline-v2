// _jobTrigger.mjs — the signed tick a scheduled function hands its background run (state §0.341 D; Jeff, 8 Dec: "raise
// the time limit"). Netlify ends a scheduled function at 30 s and a background function at 15 minutes; a background
// function is reached by its URL, so anyone could call it. The scheduled function (backup-runs.mjs) signs the tick it
// was started for — `{ at, site }`, `at` one instant written as toISOString — with a key derived from the site's own
// SETTINGS_ENCRYPTION_KEY, and the background (backup-runs-background.mjs) runs only a call that carries that signature
// over those exact bytes, for this site, within TRIGGER_WINDOW_MS of `at` (the future too). Each refusal is its own code,
// before any statement. No org data: a tick names a site and an instant.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { siteKey } from '../../src/utils/jobHealth.js';

export const TRIGGER_HEADER = 'x-backup-run';
export const TRIGGER_WINDOW_MS = 120_000;   // a tick is run only within 2 minutes of its instant, either way
// What the key is derived for: the site's encryption key is never used as it stands.
const KEY_PURPOSE = 'accelerep:backup-runs-trigger:v1';

/** The signing key, derived from the site's SETTINGS_ENCRYPTION_KEY — null when the site has none. */
export function triggerKey(env) {
    const secret = String(env?.SETTINGS_ENCRYPTION_KEY || '');
    if (!secret) return null;
    return createHmac('sha256', secret).update(KEY_PURPOSE).digest();
}

const signatureOf = (key, raw) => createHmac('sha256', key).update(raw, 'utf8').digest('base64url');

/**
 * The tick's body and signature: the body built once, the signature over those exact bytes. Throws when the site has
 * no key (nothing can be signed).
 * @param {{ at: string, site: string }} tick  `at` an instant as toISOString writes it
 */
export function signTrigger({ at, site }, env = process.env) {
    const key = triggerKey(env);
    if (!key) throw new Error('_jobTrigger.signTrigger: SETTINGS_ENCRYPTION_KEY is not set — a tick cannot be signed.');
    const body = JSON.stringify({ at, site });
    return { body, signature: signatureOf(key, body) };
}

/** The refusals, each its own code (tests/backup-store.test.mjs BS49; the gate matrix's aimed requests). */
export const TRIGGER_REFUSED = Object.freeze({
    noKey: 'no key',
    noSignature: 'no signature',
    badSignature: 'bad signature',
    badBody: 'bad body',
    wrongSite: 'wrong site',
    stale: 'stale',
});

/**
 * Whether a call is a tick this site signed: the signature over the body as sent (base64 decoded as lead-intake.mjs
 * reads one), compared in constant time after a length check; the body `{ at, site }` with `at` a string that is one
 * instant's own toISOString (no second spelling of a tick), `site` this site's, and `at` within TRIGGER_WINDOW_MS of now.
 * @returns {{ ok: true, atMs: number, atDate: Date, site: string } | { ok: false, code: string }}
 */
export function verifyTrigger(event, env = process.env, now = Date.now()) {
    const key = triggerKey(env);
    if (!key) return { ok: false, code: TRIGGER_REFUSED.noKey };
    const headers = event?.headers || {};
    const given = headers[TRIGGER_HEADER] ?? headers[TRIGGER_HEADER.toUpperCase()] ?? Object.entries(headers).find(([k]) => k.toLowerCase() === TRIGGER_HEADER)?.[1];
    if (typeof given !== 'string' || !given) return { ok: false, code: TRIGGER_REFUSED.noSignature };
    const raw = event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : String(event.body || '');
    const want = Buffer.from(signatureOf(key, raw), 'utf8');
    const got = Buffer.from(given, 'utf8');
    if (got.length !== want.length || !timingSafeEqual(got, want)) return { ok: false, code: TRIGGER_REFUSED.badSignature };
    let tick;
    try { tick = JSON.parse(raw); } catch { return { ok: false, code: TRIGGER_REFUSED.badBody }; }
    if (!tick || typeof tick !== 'object' || Array.isArray(tick) || typeof tick.at !== 'string') return { ok: false, code: TRIGGER_REFUSED.badBody };
    const atMs = Date.parse(tick.at);
    if (!Number.isFinite(atMs) || new Date(atMs).toISOString() !== tick.at) return { ok: false, code: TRIGGER_REFUSED.badBody };
    if (typeof tick.site !== 'string' || tick.site !== siteKey(env)) return { ok: false, code: TRIGGER_REFUSED.wrongSite };
    if (!(Math.abs(now - atMs) <= TRIGGER_WINDOW_MS)) return { ok: false, code: TRIGGER_REFUSED.stale };
    return { ok: true, atMs, atDate: new Date(atMs), site: tick.site };
}
