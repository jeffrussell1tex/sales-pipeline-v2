// backup-runs-background.mjs — the backup job's run, in a background function (state §0.341 D; Jeff, 8 Dec: "raise the
// time limit"). Netlify runs a function whose name ends "-background" for up to 15 minutes and answers its caller 202 at
// once. backup-runs.mjs, scheduled every 15 minutes, signs its tick and POSTs it here. In order, before anything else:
//   1. the tick (_jobTrigger.mjs verifyTrigger): signed by this site's key over the body as sent, this site's, within
//      2 minutes of its instant — else a 403 with its code, no statement, no stamp (anyone can call this URL);
//   2. the site: JOBS_ENABLED not "true" — the wrapper's 200 "skipped", no lease;
//   3. the lease (_heartbeat.mjs takeLease): one upsert, taken only where no run holds it — so a tick runs once (Netlify's
//      retry, a replay) and two runs never overlap — else a 200 "skipped", no stamp;
//   4. the run, stamped on the job's heartbeat (withHeartbeat 'backup-runs'): runBackups with its time counted from the
//      signed tick (BACKGROUND_BUDGET_MS) and a snapshot's put bounded by STORE_PUT_TIMEOUT_MS; then the lease given
//      back, whatever the run did (a release that fails is logged — the lease is then taken by the run 17 minutes on).
// The answer goes nowhere (Netlify answered the caller already); its status is the heartbeat's.
import { withHeartbeat, takeLease, releaseLease } from './_heartbeat.mjs';
import { verifyTrigger } from './_jobTrigger.mjs';
import { runBackups, BACKGROUND_BUDGET_MS, STORE_PUT_TIMEOUT_MS } from './backup-runs.mjs';
import { jobsEnabled, siteKey } from '../../src/utils/jobHealth.js';
import { faultOf } from './_faults.mjs';

const JOB = 'backup-runs';
const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const handler = async (event, context) => {
    const tick = verifyTrigger(event, process.env);
    if (!tick.ok) return json(403, { code: tick.code, error: `Forbidden: not a tick this site signed (${tick.code})` });
    if (!jobsEnabled(process.env)) return json(200, { skipped: true, reason: 'JOBS_ENABLED is not "true" on this site' });
    const site = siteKey(process.env);
    if (!(await takeLease(site, JOB, tick.atDate))) {
        return json(200, { skipped: true, reason: 'another run holds the lease, or this tick ran' });
    }
    try {
        const run = async () => runBackups({ started: tick.atMs, budgetMs: BACKGROUND_BUDGET_MS, putTimeoutMs: STORE_PUT_TIMEOUT_MS });
        return await withHeartbeat(JOB, run)(event, context);
    } finally {
        try {
            if (!(await releaseLease(site, JOB, tick.atDate))) console.warn(`${JOB}@${site}: the lease was no longer this tick's at release`);
        } catch (e) { console.error(`${JOB}@${site}: the lease was not released — the next run waits until it is 17 minutes old —`, faultOf(e)); }
    }
};
