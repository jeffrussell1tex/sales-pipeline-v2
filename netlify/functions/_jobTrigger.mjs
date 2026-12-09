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
// Each job's own header and key purpose (state §0.342): a tick signed for one job never verifies for another. The
// backup job's stay as they were.
export const JOB_TRIGGERS = Object.freeze({
    'backup-runs': Object.freeze({ header: TRIGGER_HEADER, purpose: KEY_PURPOSE }),
    'export-schedule-runs': Object.freeze({ header: 'x-export-schedule-run', purpose: 'accelerep:export-schedule-runs-trigger:v1' }),
    'pipeline-alerts': Object.freeze({ header: 'x-pipeline-alerts-run', purpose: 'accelerep:pipeline-alerts-trigger:v1' }),   // state §0.348
});
const triggerOf = (job) => {
    const t = Object.prototype.hasOwnProperty.call(JOB_TRIGGERS, job) ? JOB_TRIGGERS[job] : null;
    if (!t) throw new Error(`_jobTrigger: no such job (${String(job).slice(0, 40)})`);
    return t;
};
/** A job's background function, by its name. */
export const backgroundPathOf = (job) => { triggerOf(job); return `/.netlify/functions/${job}-background`; };

/** The signing key, derived from the site's SETTINGS_ENCRYPTION_KEY for the job — null when the site has none. */
export function triggerKey(env, job = 'backup-runs') {
    const { purpose } = triggerOf(job);
    const secret = String(env?.SETTINGS_ENCRYPTION_KEY || '');
    if (!secret) return null;
    return createHmac('sha256', secret).update(purpose).digest();
}

const signatureOf = (key, raw) => createHmac('sha256', key).update(raw, 'utf8').digest('base64url');

/**
 * The tick's body and signature: the body built once, the signature over those exact bytes. Throws when the site has
 * no key (nothing can be signed).
 * @param {{ at: string, site: string }} tick  `at` an instant as toISOString writes it
 */
export function signTrigger({ at, site }, env = process.env, job = 'backup-runs') {
    const key = triggerKey(env, job);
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
    otherJob: "another job's tick",
});

/**
 * Whether a call is a tick this site signed: the signature over the body as sent (base64 decoded as lead-intake.mjs
 * reads one), compared in constant time after a length check; the body `{ at, site }` with `at` a string that is one
 * instant's own toISOString (no second spelling of a tick), `site` this site's, and `at` within TRIGGER_WINDOW_MS of now.
 * @returns {{ ok: true, atMs: number, atDate: Date, site: string } | { ok: false, code: string }}
 */
export function verifyTrigger(event, env = process.env, now = Date.now(), job = 'backup-runs') {
    const key = triggerKey(env, job);
    if (!key) return { ok: false, code: TRIGGER_REFUSED.noKey };
    const headers = event?.headers || {};
    const header = triggerOf(job).header;
    const headerOf = (name) => headers[name] ?? headers[name.toUpperCase()] ?? Object.entries(headers).find(([k]) => k.toLowerCase() === name)?.[1];
    const given = headerOf(header);
    if (typeof given !== 'string' || !given) {
        // Another job's header and not this one's: a tick signed for another job (state §0.342), said as such.
        const other = Object.values(JOB_TRIGGERS).some((t) => t.header !== header && typeof headerOf(t.header) === 'string' && headerOf(t.header));
        return { ok: false, code: other ? TRIGGER_REFUSED.otherJob : TRIGGER_REFUSED.noSignature };
    }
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
