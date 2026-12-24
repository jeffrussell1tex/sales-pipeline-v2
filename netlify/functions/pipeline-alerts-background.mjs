// pipeline-alerts-background.mjs — the hourly alert job's run, in a background function (state §0.348; Jeff, 9 Dec:
// "Background run"; the sibling of backup-runs-background.mjs and export-schedule-runs-background.mjs). Netlify runs a
// function whose name ends "-background" for up to 15 minutes and answers its caller 202 at once. pipeline-alerts.mjs,
// scheduled every 15 minutes (Jeff, 9 Dec: "Tick every 15 min"), signs its tick for THIS job and POSTs it here. In order, before anything else:
//   1. the tick (_jobTrigger.mjs verifyTrigger, this job's own header and key): else a 403 with its code — a backup or
//      an export job's tick is "another job's tick" — no statement, no stamp (anyone can call this URL);
//   2. the site: JOBS_ENABLED not "true" — the wrapper's 200 "skipped", no lease;
//   3. the lease (_heartbeat.mjs takeLease, `pipeline-alerts.lease`): one run a tick, never two at once — so the hour
//      runs once a tick, a retry of this call refused — the next tick, 15 minutes on, is the hour's next pass;
//   4. the run, stamped on the job's heartbeat (withHeartbeat 'pipeline-alerts'): runPipelineAlerts at the tick's own
//      instant (its hour is the tick's, whenever the run starts), its time counted from the tick (BACKGROUND_BUDGET_MS),
//      each org in its own share; then the lease given back, whatever the run did.
import { withHeartbeat, takeLease, releaseLease } from './_heartbeat.mjs';
import { verifyTrigger } from './_jobTrigger.mjs';
import { runPipelineAlerts, ALERTS_JOB } from './pipeline-alerts.mjs';
import { BACKGROUND_BUDGET_MS } from '../../src/utils/jobTime.js';
import { jobsEnabled, siteKey } from '../../src/utils/jobHealth.js';
import { faultOf } from './_faults.mjs';

const JOB = ALERTS_JOB;
const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const handler = async (event, context) => {
    const tick = verifyTrigger(event, process.env, Date.now(), JOB);
    if (!tick.ok) return json(403, { code: tick.code, error: `Forbidden: not a tick this site signed (${tick.code})` });
    if (!jobsEnabled(process.env)) return json(200, { skipped: true, reason: 'JOBS_ENABLED is not "true" on this site' });
    const site = siteKey(process.env);
    if (!(await takeLease(site, JOB, tick.atDate))) {
        return json(200, { skipped: true, reason: 'another run holds the lease, or this tick ran' });
    }
    try {
        const run = async () => runPipelineAlerts({ now: tick.atDate, started: tick.atMs, budgetMs: BACKGROUND_BUDGET_MS });
        return await withHeartbeat(JOB, run)(event, context);
    } finally {
        try {
            if (!(await releaseLease(site, JOB, tick.atDate))) console.warn(`${JOB}@${site}: the lease was no longer this tick's at release`);
        } catch (e) { console.error(`${JOB}@${site}: the lease was not released — the next run waits until it is 17 minutes old —`, faultOf(e)); }
    }
};
