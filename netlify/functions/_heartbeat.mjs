// _heartbeat.mjs — every scheduled function stamps its run (state §0.98,
// handoff item 32; per site since §0.100, handoff item 34).
//
// Origin: pipeline-alerts threw on its first deal and answered 500 every hour
// for five months (§0.95); the only record was Netlify's function log, which
// nothing in the app reads. Now a scheduled handler is wrapped:
//
//     export const handler = withHeartbeat('pipeline-alerts', run);
//
// and the site_job_heartbeats row for (this site, that job) says when it last
// started, when it last finished, whether that was ok or an error (a thrown
// error, or a status of 400+), the error text, and the counts the handler
// returned. `site` is the deployment that ran it — siteKey(process.env), the
// host of Netlify's URL — because dev and prod share one database and a row
// keyed by job alone said the job ran SOMEWHERE (item 34). Stamping never
// breaks the job: a failed stamp is logged and the run continues; the wrapper
// returns exactly what the handler returned, and throws where it threw: its
// kind, code and place alone (faultOf, state §0.449). Site-scoped, never org-scoped, by design — see the schema note.
// Since §0.103 (item 36) the wrapper is also the one gate on WHETHER a site
// runs its jobs: JOBS_ENABLED must be "true" in that site's env, else the
// handler is not called at all (both sites share the database — two runners
// meant two of every alert and digest).
import { db } from '../../db/index.js';
import { siteJobHeartbeats } from '../../db/schema.js';
import { and, eq, sql, or, lt, lte, ne, isNull } from 'drizzle-orm';
import { SCHEDULED_JOBS, finishValues, jobsEnabled, siteKey } from '../../src/utils/jobHealth.js';
import { faultOf, reportFault, reportsOn } from './_faults.mjs';

const cronOf = (job) => SCHEDULED_JOBS.find(j => j.job === job)?.cron || null;

// ── A job run in the background (state §0.341 D) ──────────────────────────────
// Its scheduled function signs the tick and hands it on (_jobTrigger.mjs); the background run holds a lease — a row of
// its own, `<job>.lease`, never the heartbeat's (the tile ignores a job it does not list) — so one tick runs once and
// two runs never overlap. Every compare is a drizzle operator on the column with a Date built here, so each instant is
// written as every stamp writes it (D-c).
export const LEASE_DEAD_MS = 17 * 60_000;   // a holder is dead by then: its tick's 2-minute window + Netlify's 15-minute limit
export const leaseJob = (job) => `${job}.lease`;

/**
 * Takes the lease for the tick `at` (a Date): one upsert, taken only where no run holds it — the last one released it
 * and started before this tick (a retry or a replay of the same tick is refused), or it is still marked running and
 * started LEASE_DEAD_MS or more before this tick (its holder is dead). Answers whether it was taken.
 */
export async function takeLease(site, job, at) {
    const now = new Date();
    const row = siteJobHeartbeats;
    const taken = await db.insert(siteJobHeartbeats)
        .values({ site, job: leaseJob(job), lastStartedAt: at, lastStatus: 'running', updatedAt: now })
        .onConflictDoUpdate({
            target: [siteJobHeartbeats.site, siteJobHeartbeats.job],
            set: { lastStartedAt: at, lastStatus: 'running', lastFinishedAt: null, updatedAt: now },
            setWhere: or(
                and(or(isNull(row.lastStatus), ne(row.lastStatus, 'running')), lt(row.lastStartedAt, at)),
                and(eq(row.lastStatus, 'running'), lte(row.lastStartedAt, new Date(at.getTime() - LEASE_DEAD_MS))),
            ),
        })
        .returning({ job: siteJobHeartbeats.job });
    return taken.length > 0;
}

/** Gives the lease back: this tick's own lease only (its start is this tick's). Answers whether it was released. */
export async function releaseLease(site, job, at) {
    const now = new Date();
    const done = await db.update(siteJobHeartbeats)
        .set({ lastStatus: 'done', lastFinishedAt: now, updatedAt: now })
        .where(and(eq(siteJobHeartbeats.site, site), eq(siteJobHeartbeats.job, leaseJob(job)), eq(siteJobHeartbeats.lastStartedAt, at)))
        .returning({ job: siteJobHeartbeats.job });
    return done.length > 0;
}

/**
 * The scheduled function could not hand its tick on (`at`, a Date): the job's heartbeat row says so — an error, its
 * words, one more error — but never over a run that started after the tick (lastStartedAt at or past it). It touches no
 * lease. Throws as its statement does; its caller logs it.
 */
export async function stampTriggerError(site, job, at, words) {
    const now = new Date();
    await db.insert(siteJobHeartbeats)
        .values({ site, job, schedule: cronOf(job), lastFinishedAt: at, lastStatus: 'error', lastError: words, errorCount: 1, updatedAt: now })
        .onConflictDoUpdate({
            target: [siteJobHeartbeats.site, siteJobHeartbeats.job],
            set: { lastFinishedAt: at, lastStatus: 'error', lastError: words, errorCount: sql`${siteJobHeartbeats.errorCount} + 1`, updatedAt: now },
            setWhere: or(isNull(siteJobHeartbeats.lastStartedAt), lt(siteJobHeartbeats.lastStartedAt, at)),
        });
}

async function stampStart(site, job, at) {
    await db.insert(siteJobHeartbeats)
        .values({ site, job, schedule: cronOf(job), lastStartedAt: at, lastStatus: 'running', updatedAt: at })
        .onConflictDoUpdate({ target: [siteJobHeartbeats.site, siteJobHeartbeats.job], set: { schedule: cronOf(job), lastStartedAt: at, lastStatus: 'running', updatedAt: at } });
}

async function stampFinish(site, job, at, { ok, error, summary }) {
    await db.update(siteJobHeartbeats)
        .set({
            lastFinishedAt: at,
            lastStatus: ok ? 'ok' : 'error',
            lastError: error,
            lastSummary: summary,
            okCount:    ok ? sql`${siteJobHeartbeats.okCount} + 1` : siteJobHeartbeats.okCount,
            errorCount: ok ? siteJobHeartbeats.errorCount : sql`${siteJobHeartbeats.errorCount} + 1`,
            updatedAt: at,
        })
        .where(and(eq(siteJobHeartbeats.site, site), eq(siteJobHeartbeats.job, job)));
}

// The run before this one, read only where reports are on (state §0.450): `died`, it never said it finished — its time limit,
// or a finish that could not be stamped (runs of one job never overlap); `say`, a fault now is to be reported: the first
// after a good run, then one an hour, so a job that fails each minute leaves the month's reports for the rest. A tick that
// started nothing moves only the finish (_jobDispatch.mjs, which asks this too), so the hour is the later of the two.
const HOUR_MS = 3_600_000;
export async function runBefore(site, job, at) {
    try {
        const [was] = await db.select({ status: siteJobHeartbeats.lastStatus, started: siteJobHeartbeats.lastStartedAt, finished: siteJobHeartbeats.lastFinishedAt })
            .from(siteJobHeartbeats).where(and(eq(siteJobHeartbeats.site, site), eq(siteJobHeartbeats.job, job))).limit(1);
        const started = was?.started?.getTime() ?? 0, finished = was?.finished?.getTime() ?? 0, died = was?.status === 'running';
        const first = died ? started - finished < 1.5 * SCHEDULED_JOBS.find((j) => j.job === job)?.cadenceMs : was?.status !== 'error';
        return { died, say: first || Math.floor(Math.max(started, finished) / HOUR_MS) !== Math.floor(at.getTime() / HOUR_MS) };
    } catch { return { died: false, say: true }; }
}

export function withHeartbeat(job, run) {
    if (typeof job !== 'string' || !job) throw new Error('withHeartbeat: a job name is required');
    if (typeof run !== 'function') throw new Error('withHeartbeat: a handler is required');
    return async (event, context) => {
        const site = siteKey(process.env);   // read per run: the deployment this process belongs to
        // Item 36 (state §0.103): dev and prod share one database, so only the site
        // whose JOBS_ENABLED is "true" runs the job at all. Anywhere else: no run,
        // no stamp, a 200 that says so — the tile reads "not enabled on this site".
        if (!jobsEnabled(process.env)) {
            console.log(`heartbeat(${job}@${site}): skipped — JOBS_ENABLED is not "true" on this site`);
            return { statusCode: 200, body: JSON.stringify({ skipped: true, reason: 'JOBS_ENABLED is not "true" on this site' }) };
        }
        const startedAt = new Date();
        const before = reportsOn() ? await runBefore(site, job, startedAt) : null;
        if (before?.died && before.say) await reportFault(job, null, { title: 'Job never finished' });   // before the run: one that ends the same way reports nothing after
        try { await stampStart(site, job, startedAt); } catch (e) { console.error(`heartbeat(${job}@${site}): start stamp failed:`, faultOf(e)); }
        let res, thrown = null;
        try { res = await run(event, context, { startedAt }); }   // a job may count its time from here (backup-runs)
        catch (err) { thrown = new Error(faultOf(err)); }   // stamped on the row and logged by the platform as it leaves: never a record's values (state §0.449)
        const fin = finishValues(res, thrown);
        try { await stampFinish(site, job, new Date(), fin); } catch (e) { console.error(`heartbeat(${job}@${site}): finish stamp failed:`, faultOf(e)); }
        if (before?.say && !fin.ok) await reportFault(job, null, { title: 'Job failed', said: thrown ? fin.error : `answered ${res?.statusCode}` });   // a throw's words are faultOf's; a 500's body is not sent
        if (thrown) throw thrown;
        return res;
    };
}
