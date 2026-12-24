// export-schedule-runs-background.mjs — the scheduled exports' run, in a background function (state §0.342; the sibling
// of backup-runs-background.mjs). Netlify runs a function whose name ends "-background" for up to 15 minutes and answers
// its caller 202 at once. export-schedule-runs.mjs, scheduled every 15 minutes, signs its tick for THIS job and POSTs it
// here. In order, before anything else:
//   1. the tick (_jobTrigger.mjs verifyTrigger, this job's own header and key): else a 403 with its code — a backup
//      job's tick is "another job's tick" — no statement, no stamp (anyone can call this URL);
//   2. the site: JOBS_ENABLED not "true" — the wrapper's 200 "skipped", no lease;
//   3. the lease (_heartbeat.mjs takeLease, `export-schedule-runs.lease`): one run a tick, never two at once;
//   4. the run, stamped on the job's heartbeat (withHeartbeat 'export-schedule-runs'): runExportSchedules with its time
//      counted from the signed tick (BACKGROUND_BUDGET_MS); then the lease given back, whatever the run did.
import { withHeartbeat, takeLease, releaseLease } from './_heartbeat.mjs';
import { verifyTrigger } from './_jobTrigger.mjs';
import { runExportSchedules, EXPORT_JOB } from './export-schedule-runs.mjs';
import { BACKGROUND_BUDGET_MS } from './backup-runs.mjs';
import { jobsEnabled, siteKey } from '../../src/utils/jobHealth.js';
import { faultOf } from './_faults.mjs';

const JOB = EXPORT_JOB;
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
        const run = async () => runExportSchedules({ started: tick.atMs, budgetMs: BACKGROUND_BUDGET_MS });
        return await withHeartbeat(JOB, run)(event, context);
    } finally {
        try {
            if (!(await releaseLease(site, JOB, tick.atDate))) console.warn(`${JOB}@${site}: the lease was no longer this tick's at release`);
        } catch (e) { console.error(`${JOB}@${site}: the lease was not released — the next run waits until it is 17 minutes old —`, faultOf(e)); }
    }
};
