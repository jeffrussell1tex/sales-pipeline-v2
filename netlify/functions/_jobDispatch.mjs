// _jobDispatch.mjs — a scheduled function's trigger: it hands its tick to its job's background run (state §0.341 D;
// moved here from backup-runs.mjs dispatchRun in §0.342 so the export job's trigger is the same code). Off where
// JOBS_ENABLED is not "true" — the wrapper's own words, no stamp. Else ONE instant: signed for THIS job (its own header
// and key, _jobTrigger.mjs JOB_TRIGGERS) as its ISO, handed to the stamp as a Date. Exactly 202 is Netlify taking the
// call (not that the run started or passed its check) — 200 `{ dispatched: true }`. Any other answer, a redirect, no URL
// or no key: nothing started — stamped "was not started" and a 500 (Netlify retries with a new tick). No answer (the
// timeout, a throw): stamped "may not have started" and a 200 `{ dispatched: 'unknown' }` — a 500 would buy a retry that
// signs a new tick and may start a second run (D-d). A stamp that fails is logged.
import { stampTriggerError, runBefore } from './_heartbeat.mjs';
import { signTrigger, JOB_TRIGGERS, backgroundPathOf } from './_jobTrigger.mjs';
import { jobsEnabled, siteKey } from '../../src/utils/jobHealth.js';
import { faultOf, reportFault, reportsOn } from './_faults.mjs';

/**
 * @param {string} job  a key of JOB_TRIGGERS ('backup-runs', 'export-schedule-runs', 'pipeline-alerts' — state §0.348)
 * @param {{ env?: object, fetchFn?: typeof fetch, now?: Date, timeoutMs: number }} opts
 */
export async function dispatchJob(job, { env = process.env, fetchFn = fetch, now = new Date(), timeoutMs } = {}) {
    if (!Object.prototype.hasOwnProperty.call(JOB_TRIGGERS, job)) throw new Error(`_jobDispatch: no such job (${String(job).slice(0, 40)})`);
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error('_jobDispatch: the call has no timeout.');
    if (!jobsEnabled(env)) {
        console.log(`${job}: skipped — JOBS_ENABLED is not "true" on this site`);
        return { statusCode: 200, body: JSON.stringify({ skipped: true, reason: 'JOBS_ENABLED is not "true" on this site' }) };
    }
    const site = siteKey(env);
    const stamp = async (words) => {
        const before = reportsOn() ? await runBefore(site, job, now) : null;   // read before the stamp writes over it
        try { await stampTriggerError(site, job, now, words); }
        catch (e) { console.error(`${job}@${site}: the trigger's error stamp failed —`, faultOf(e)); }
        if (before?.say) await reportFault(job, null, { title: 'Job may not have started' });
    };
    const notStarted = async (why) => {
        const error = `The background run was not started: ${why}`;
        await stamp(error);
        return { statusCode: 500, body: JSON.stringify({ dispatched: false, error }) };
    };
    const base = typeof env.URL === 'string' ? env.URL.trim().replace(/\/+$/, '') : '';
    if (!base) return notStarted('the site has no URL (URL is not set)');
    let signed;
    try { signed = signTrigger({ at: now.toISOString(), site }, env, job); }
    catch { return notStarted('no signing key (SETTINGS_ENCRYPTION_KEY is not set)'); }
    let res;
    try {
        res = await fetchFn(base + backgroundPathOf(job), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', [JOB_TRIGGERS[job].header]: signed.signature },
            body: signed.body,
            redirect: 'manual',
            signal: AbortSignal.timeout(timeoutMs),
        });
    } catch (e) {
        const why = e?.name === 'TimeoutError' || e?.name === 'AbortError' ? `no answer within ${timeoutMs / 1000} s` : `the call failed (${e?.message || 'no reason given'})`;
        const error = `The background run may not have started: ${why}`;
        await stamp(error);
        return { statusCode: 200, body: JSON.stringify({ dispatched: 'unknown', error }) };
    }
    if (res.status === 202) return { statusCode: 200, body: JSON.stringify({ dispatched: true }) };
    const redirected = res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400);
    return notStarted(redirected ? `the call was redirected (status ${res.status})` : `the call was answered ${res.status}`);
}
