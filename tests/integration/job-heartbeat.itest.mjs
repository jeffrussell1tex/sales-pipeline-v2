// tests/integration/job-heartbeat.itest.mjs
//
// State §0.98, handoff item 32 (per site since §0.100, item 34) — the heartbeat
// wrapper and job-status against the REAL test database (DATABASE_URL_TEST;
// db/apply-site-job-heartbeats.mjs --test first). The rows are site-wide by
// design, so this suite owns its own job names (itest_hb_*) instead of an org
// namespace (guide §18b25's intent) and deletes them before and after. The
// site is what the process's URL says, so the suite names two sites of its
// own and proves one never reads the other's row. Since §0.341 (K13) the
// backup job's lease row (`backup-runs.lease`, one per site) and its
// background function too, on SITE_A — the lease deleted after. Since §0.342 the export job's (`export-schedule-runs.lease`)
// and its background function: its own header and key, a backup tick refused, its lease its own row. Since §0.348 the
// hourly alert job's (`pipeline-alerts.lease`) likewise: an export tick refused, its lease its own row.
//
// 1) Point the db client at the test branch BEFORE anything imports db/index.ts.
// This suite was the ONE of nineteen without these lines (§0.145, 15 Sep): on
// CI, with no .env, the Neon client threw at import and the integration job was
// red on every run since 13 Sep; on a machine with .env it ran against the
// APPLICATION database — the shared main branch — deleting and writing its
// itest_hb_* rows there. tests/itest-targets-test-db.test.mjs now pins these
// two lines in every suite.
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database. See TESTING.md.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            const userRole = event.headers?.['x-test-role'] || 'Admin';
            return { userId: 'clerk_' + orgId, orgId, userRole, managedReps: [], error: null };
        },
        requireRole: (auth, allowedRoles, headers) => (
            allowedRoles.includes(auth?.userRole) ? null
                : { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden: insufficient role' }) }
        ),
    },
});

const { withHeartbeat, takeLease, releaseLease, stampTriggerError, LEASE_DEAD_MS } = await import('../../netlify/functions/_heartbeat.mjs');
const { handler: backgroundRun } = await import('../../netlify/functions/backup-runs-background.mjs');
const { handler: exportBackgroundRun } = await import('../../netlify/functions/export-schedule-runs-background.mjs');
const { handler: alertsBackgroundRun } = await import('../../netlify/functions/pipeline-alerts-background.mjs');
const { signTrigger, TRIGGER_HEADER, JOB_TRIGGERS } = await import('../../netlify/functions/_jobTrigger.mjs');
const { handler: jobStatus } = await import('../../netlify/functions/job-status.mjs');
const { db } = await import('../../db/index.js');
const { siteJobHeartbeats } = await import('../../db/schema.js');
const { and, eq, like, sql } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

// Two deployments of this suite's own. The wrapper and job-status read the
// site from process.env.URL and the flag from process.env.JOBS_ENABLED at call
// time (item 36), so a test sets both around each call and puts back whatever
// the shell had. Both suite sites are ENABLED unless a test says otherwise.
const SITE_A_URL = 'https://itest-hb-a.example.com', SITE_A = 'itest-hb-a.example.com';
const SITE_B_URL = 'https://itest-hb-b.example.com', SITE_B = 'itest-hb-b.example.com';
const onSite = async (url, fn, { enabled = true } = {}) => {
    const prev = process.env.URL, prevFlag = process.env.JOBS_ENABLED;
    process.env.URL = url;
    if (enabled) process.env.JOBS_ENABLED = 'true'; else delete process.env.JOBS_ENABLED;
    try { return await fn(); }
    finally {
        if (prev === undefined) delete process.env.URL; else process.env.URL = prev;
        if (prevFlag === undefined) delete process.env.JOBS_ENABLED; else process.env.JOBS_ENABLED = prevFlag;
    }
};

// The driver hands a `timestamp without time zone` back as a Date parsed in
// LOCAL time on this machine (state §0.91's trap); ordering between two such
// Dates holds, an absolute comparison does not. For "stamped now" the column
// is read as text and parsed as the UTC it was written in.
const ms = (v) => (v instanceof Date ? v.getTime() : Date.parse(v));
const finishedUtcMs = async (site, job) => {
    const r = await db.execute(sql`select last_finished_at::text as t from site_job_heartbeats where site = ${site} and job = ${job}`);
    const t = (r.rows || r)[0]?.t;
    return t ? Date.parse(t.replace(' ', 'T') + 'Z') : null;
};

const JOB_OK = 'itest_hb_ok', JOB_500 = 'itest_hb_500', JOB_THROW = 'itest_hb_throw';
const rowOf = async (site, job) => (await db.select().from(siteJobHeartbeats).where(and(eq(siteJobHeartbeats.site, site), eq(siteJobHeartbeats.job, job))))[0];
const cleanup = async () => { await db.delete(siteJobHeartbeats).where(like(siteJobHeartbeats.job, 'itest_hb_%')); };
const status = (org, role) => jobStatus({ httpMethod: 'GET', headers: org ? { 'x-test-org': org, ...(role ? { 'x-test-role': role } : {}) } : {} });

before(async () => { await assertTestSchema(db); await cleanup(); });
after(async () => { await cleanup(); });

test('an ok run stamps start and finish for THIS site, keeps the handler\'s counts, and returns the handler\'s own result', async () => {
    const wrapped = withHeartbeat(JOB_OK, async () => ({ statusCode: 200, body: JSON.stringify({ sent: 2, skipped: 1 }) }));
    const before1 = Date.now();
    const res = await onSite(SITE_A_URL, () => wrapped({}, {}));
    assert.deepEqual(res, { statusCode: 200, body: JSON.stringify({ sent: 2, skipped: 1 }) }, 'returned exactly');
    const row = await rowOf(SITE_A, JOB_OK);
    assert.ok(row, 'the row exists, keyed by the site the process belongs to');
    assert.equal(row.site, SITE_A);
    assert.equal(row.lastStatus, 'ok');
    assert.equal(row.okCount, 1);
    assert.equal(row.errorCount, 0);
    assert.equal(row.lastError, null);
    assert.deepEqual(row.lastSummary, { sent: 2, skipped: 1 });
    assert.ok(row.lastStartedAt && row.lastFinishedAt, 'both stamps');
    assert.ok(ms(row.lastFinishedAt) >= ms(row.lastStartedAt) - 1000, 'finished after started');
    const finishedUtc = await finishedUtcMs(SITE_A, JOB_OK);
    assert.ok(finishedUtc != null && Math.abs(finishedUtc - before1) < 60000, `stamped now, in UTC (stored ${finishedUtc}, now ${before1})`);
    await onSite(SITE_A_URL, () => wrapped({}, {}));
    assert.equal((await rowOf(SITE_A, JOB_OK)).okCount, 2, 'the count is incremented in the database');
});

test('the same job on another site is its own row — a run there touches nothing of the first site\'s', async () => {
    const wrapped = withHeartbeat(JOB_OK, async () => ({ statusCode: 200, body: JSON.stringify({ sent: 9 }) }));
    await onSite(SITE_B_URL, () => wrapped({}, {}));
    const b = await rowOf(SITE_B, JOB_OK);
    assert.ok(b, 'site B has its own row');
    assert.equal(b.okCount, 1);
    assert.deepEqual(b.lastSummary, { sent: 9 });
    const a = await rowOf(SITE_A, JOB_OK);
    assert.equal(a.okCount, 2, 'REGRESSION (item 34): site A\'s count is untouched by site B\'s run');
    assert.deepEqual(a.lastSummary, { sent: 2, skipped: 1 }, 'site A\'s summary is its own last run');
});

test('a run that answers 500 is on record as an error, with the body as the reason', async () => {
    const wrapped = withHeartbeat(JOB_500, async () => ({ statusCode: 500, body: 'profile is not defined' }));
    const res = await onSite(SITE_A_URL, () => wrapped({}, {}));
    assert.equal(res.statusCode, 500, 'the result is unchanged');
    const row = await rowOf(SITE_A, JOB_500);
    assert.equal(row.lastStatus, 'error');
    assert.equal(row.lastError, 'profile is not defined', 'REGRESSION: the April failure would have been visible from the first hour');
    assert.equal(row.errorCount, 1);
    assert.equal(row.okCount, 0);
});

test('a run that throws is stamped as an error and STILL throws', async () => {
    const wrapped = withHeartbeat(JOB_THROW, async () => { throw new Error('kaboom'); });
    await assert.rejects(() => onSite(SITE_A_URL, () => wrapped({}, {})), /kaboom/);
    const row = await rowOf(SITE_A, JOB_THROW);
    assert.equal(row.lastStatus, 'error');
    assert.equal(row.lastError, 'kaboom');
    assert.equal(row.errorCount, 1);
});

test('REGRESSION (item 36): a site whose JOBS_ENABLED is not "true" does not call the handler and stamps nothing — and job-status says enabled:false there', async () => {
    let called = 0;
    const wrapped = withHeartbeat('itest_hb_disabled', async () => { called++; return { statusCode: 200, body: 'ran' }; });
    const res = await onSite(SITE_B_URL, () => wrapped({}, {}), { enabled: false });
    assert.equal(called, 0, 'the handler never ran');
    assert.deepEqual(res, { statusCode: 200, body: JSON.stringify({ skipped: true, reason: 'JOBS_ENABLED is not "true" on this site' }) }, 'a 200 that says why');
    assert.equal(await rowOf(SITE_B, 'itest_hb_disabled'), undefined, 'no row — a disabled site leaves no heartbeat');
    const off = JSON.parse((await onSite(SITE_B_URL, () => status('itest_hb_org'), { enabled: false })).body);
    assert.equal(off.enabled, false, 'job-status reports the flag');
    assert.equal(off.site, SITE_B);
    const onAgain = await onSite(SITE_B_URL, () => wrapped({}, {}));
    assert.equal(called, 1, 'with the flag on, the same wrapper runs');
    assert.equal(onAgain.body, 'ran');
    assert.equal((await rowOf(SITE_B, 'itest_hb_disabled')).okCount, 1);
});

test('job-status: an Admin reads every row OF THIS SITE and none of another\'s; a User is 403; no session is 401; the response names the site, the flag and the server clock', async () => {
    const ok = await onSite(SITE_A_URL, () => status('itest_hb_org'));
    assert.equal(ok.statusCode, 200);
    const body = JSON.parse(ok.body);
    assert.ok(typeof body.now === 'string' && !Number.isNaN(Date.parse(body.now)));
    assert.equal(body.site, SITE_A, 'the response says which deployment it describes');
    assert.equal(body.enabled, true, 'and whether it runs its jobs (item 36)');
    const jobs = body.jobs.map(j => j.job);
    for (const j of [JOB_OK, JOB_500, JOB_THROW]) assert.ok(jobs.includes(j), j);
    assert.equal(jobs.filter(j => j === JOB_OK).length, 1, 'REGRESSION (item 34): site B\'s row for the same job is not in site A\'s answer');
    const byJob = Object.fromEntries(body.jobs.map(j => [j.job, j]));
    assert.equal(byJob[JOB_OK].okCount, 2, 'site A\'s own count, not B\'s');
    assert.equal(byJob[JOB_500].lastStatus, 'error');
    assert.ok(body.jobs.every(j => j.site === SITE_A), 'every row is this site\'s');
    // §0.166: the health, not the cross-org summary or the error text — both are
    // in the row (the stamps above read them from the database), neither leaves.
    assert.ok(body.jobs.every(j => !('lastSummary' in j) && !('lastError' in j)), 'REGRESSION (§0.166): a tenant\'s Admin reads every org\'s counts and the raw error text');
    const onB = JSON.parse((await onSite(SITE_B_URL, () => status('itest_hb_org'))).body);
    assert.equal(onB.site, SITE_B);
    const bJobs = onB.jobs.filter(j => j.job.startsWith('itest_hb_')).sort((x, y) => x.job.localeCompare(y.job));
    assert.deepEqual(bJobs.map(j => [j.job, j.okCount]), [['itest_hb_disabled', 1], [JOB_OK, 1]], 'site B sees its two rows (its ok run, and the flag test\'s enabled run) and nothing of site A\'s');
    assert.equal((await onSite(SITE_A_URL, () => status('itest_hb_org', 'User'))).statusCode, 403);
    assert.equal((await onSite(SITE_A_URL, () => status('itest_hb_org', 'Manager'))).statusCode, 403);
    assert.equal((await onSite(SITE_A_URL, () => status(null))).statusCode, 401);
});

// ── K13 (state §0.341 D): the backup job's background run holds a lease ─────────────
// A row of its own, `<job>.lease`, taken by one upsert on the real database: two runs of one tick, one taken; the same
// tick again after it was given back, refused (Netlify's retry, a replay); a later tick, taken; a lease still running,
// refused until it is LEASE_DEAD_MS old; the release only by its own tick. And the trigger's error stamp never writes
// over a run that started after its tick. The suite's own job names (itest_hb_*), its own sites.
const LEASED = 'itest_hb_lease';
const T0 = new Date('2026-12-08T10:00:00.000Z');
const plus = (d, ms) => new Date(d.getTime() + ms);
const leaseText = async (site) => {
    const r = await db.execute(sql`select last_status as s, last_started_at::text as t from site_job_heartbeats where site = ${site} and job = ${LEASED + '.lease'}`);
    return (r.rows || r)[0] || null;
};

test('K13 the lease: one of two runs of a tick takes it; the same tick again is refused after the release; a later tick takes it; a running lease is refused until it is 17 minutes old; the release is the tick\'s own', async () => {
    const both = await Promise.all([takeLease(SITE_A, LEASED, T0), takeLease(SITE_A, LEASED, T0)]);
    assert.deepEqual(both.sort(), [false, true], 'two runs of one tick at once: one lease');
    assert.deepEqual(await leaseText(SITE_A), { s: 'running', t: '2026-12-08 10:00:00' }, 'the row holds the tick as written');
    assert.equal(await takeLease(SITE_B, LEASED, T0), true, 'another site\'s lease is its own row');
    assert.equal(await releaseLease(SITE_A, LEASED, plus(T0, 1)), false, 'a release naming another tick gives back nothing');
    assert.equal((await leaseText(SITE_A)).s, 'running');
    assert.equal(await releaseLease(SITE_A, LEASED, T0), true, 'its own tick gives it back');
    assert.equal((await leaseText(SITE_A)).s, 'done');
    assert.equal(await takeLease(SITE_A, LEASED, T0), false, 'REGRESSION: the same tick again (a retry, a replay) runs no second time');
    assert.equal(await takeLease(SITE_A, LEASED, plus(T0, -60_000)), false, 'nor an older one');
    const T1 = plus(T0, 15 * 60_000);
    assert.equal(await takeLease(SITE_A, LEASED, T1), true, 'the next tick takes it');
    const T2 = plus(T1, 15 * 60_000);
    assert.equal(await takeLease(SITE_A, LEASED, T2), false, 'REGRESSION: a run still holding it 15 minutes on is not overlapped');
    assert.equal(await takeLease(SITE_A, LEASED, plus(T1, LEASE_DEAD_MS - 1)), false, 'one millisecond short of dead: still held');
    assert.equal(await takeLease(SITE_A, LEASED, plus(T1, LEASE_DEAD_MS)), true, 'a holder 17 minutes old is dead: taken');
    assert.equal(await releaseLease(SITE_A, LEASED, T1), false, 'the dead holder\'s late release gives back nothing of the new run\'s');
    assert.equal((await leaseText(SITE_A)).s, 'running');
    assert.equal((await leaseText(SITE_B)).s, 'running', 'site B untouched by all of it');
});

test('K13 the trigger\'s error stamp: a row made where none was; one more error on an older run; never over a run that started at or after its tick; never the lease', async () => {
    const JOB = 'itest_hb_trigger';
    await stampTriggerError(SITE_A, JOB, T0, 'The background run was not started: test');
    let row = await rowOf(SITE_A, JOB);
    assert.equal(row.lastStatus, 'error');
    assert.equal(row.lastError, 'The background run was not started: test');
    assert.equal(row.errorCount, 1);
    const wrapped = withHeartbeat(JOB, async () => ({ statusCode: 200, body: JSON.stringify({ ran: 1 }) }));
    await onSite(SITE_A_URL, () => wrapped({}, {}));   // a run that started now — after T0
    row = await rowOf(SITE_A, JOB);
    assert.equal(row.lastStatus, 'ok');
    await stampTriggerError(SITE_A, JOB, T0, 'late words');
    row = await rowOf(SITE_A, JOB);
    assert.equal(row.lastStatus, 'ok', 'REGRESSION: a late stamp of an older tick never writes over a run that started after it');
    assert.equal(row.errorCount, 1);
    await stampTriggerError(SITE_A, JOB, plus(new Date(), 60_000), 'The background run may not have started: test');
    row = await rowOf(SITE_A, JOB);
    assert.equal(row.lastStatus, 'error', 'a tick after the run: stamped');
    assert.equal(row.errorCount, 2);
    assert.equal(row.okCount, 1, 'the run\'s count kept');
    assert.equal(await rowOf(SITE_A, JOB + '.lease'), undefined, 'no lease row');
});

test('K13 the background function on the real database: an unsigned call is a 403 with no statement; a signed tick whose lease is held is skipped, the lease as it was; a signed tick on a site whose jobs are off is skipped before the lease', async () => {
    const KEY = 'itest-hb-trigger-key';
    const call = async (headers, body) => backgroundRun({ httpMethod: 'POST', headers, body }, {});
    const prevKey = process.env.SETTINGS_ENCRYPTION_KEY;
    process.env.SETTINGS_ENCRYPTION_KEY = KEY;
    try {
        const at = new Date(Math.floor(Date.now() / 1000) * 1000);
        const signed = signTrigger({ at: at.toISOString(), site: SITE_A }, { SETTINGS_ENCRYPTION_KEY: KEY });
        const before0 = await rowOf(SITE_A, 'backup-runs.lease');
        const unsigned = await onSite(SITE_A_URL, () => call({}, signed.body));
        assert.equal(unsigned.statusCode, 403);
        assert.equal(JSON.parse(unsigned.body).code, 'no signature');
        assert.deepEqual(await rowOf(SITE_A, 'backup-runs.lease'), before0, 'nothing written');
        // Held: this suite takes the site's lease for the tick first, so the function finds it held and runs nothing.
        assert.equal(await takeLease(SITE_A, 'backup-runs', at), true);
        const held = await onSite(SITE_A_URL, () => call({ [TRIGGER_HEADER]: signed.signature }, signed.body));
        assert.equal(held.statusCode, 200);
        assert.deepEqual(JSON.parse(held.body), { skipped: true, reason: 'another run holds the lease, or this tick ran' });
        assert.equal((await rowOf(SITE_A, 'backup-runs')), undefined, 'no run: no heartbeat stamp on this suite\'s site');
        const off = await onSite(SITE_A_URL, () => call({ [TRIGGER_HEADER]: signed.signature }, signed.body), { enabled: false });
        assert.deepEqual(JSON.parse(off.body), { skipped: true, reason: 'JOBS_ENABLED is not "true" on this site' });
        assert.equal(await releaseLease(SITE_A, 'backup-runs', at), true, 'the lease this suite took is still its own — nothing took it');
    } finally {
        if (prevKey === undefined) delete process.env.SETTINGS_ENCRYPTION_KEY; else process.env.SETTINGS_ENCRYPTION_KEY = prevKey;
        await db.delete(siteJobHeartbeats).where(and(eq(siteJobHeartbeats.site, SITE_A), eq(siteJobHeartbeats.job, 'backup-runs.lease')));
    }
});

// ── §0.342: the export job's background run holds a lease of its own ─────────
test('the export job\'s background function: unsigned 403; a backup tick refused, nothing written; a held lease skipped, the lease as it was; the backup lease never touched', async () => {
    const KEY = 'itest-hb-trigger-key';
    const EXPORT_HEADER = JOB_TRIGGERS['export-schedule-runs'].header;
    const call = async (headers, body) => exportBackgroundRun({ httpMethod: 'POST', headers, body }, {});
    const prevKey = process.env.SETTINGS_ENCRYPTION_KEY;
    process.env.SETTINGS_ENCRYPTION_KEY = KEY;
    try {
        const at = new Date(Math.floor(Date.now() / 1000) * 1000);
        const signed = signTrigger({ at: at.toISOString(), site: SITE_A }, { SETTINGS_ENCRYPTION_KEY: KEY }, 'export-schedule-runs');
        const unsigned = await onSite(SITE_A_URL, () => call({}, signed.body));
        assert.deepEqual([unsigned.statusCode, JSON.parse(unsigned.body).code], [403, 'no signature']);
        // A backup tick, at the export function: refused, by its own code — never run as an export.
        const backupTick = signTrigger({ at: at.toISOString(), site: SITE_A }, { SETTINGS_ENCRYPTION_KEY: KEY });
        const other = await onSite(SITE_A_URL, () => call({ [TRIGGER_HEADER]: backupTick.signature }, backupTick.body));
        assert.equal(other.statusCode, 403);
        assert.equal(await rowOf(SITE_A, 'export-schedule-runs.lease'), undefined, 'nothing written');
        // Held: the lease taken first, so the function finds it held and runs nothing.
        assert.equal(await takeLease(SITE_A, 'export-schedule-runs', at), true);
        const before0 = await rowOf(SITE_A, 'export-schedule-runs.lease');
        const held = await onSite(SITE_A_URL, () => call({ [EXPORT_HEADER]: signed.signature }, signed.body));
        assert.equal(held.statusCode, 200);
        assert.deepEqual(JSON.parse(held.body), { skipped: true, reason: 'another run holds the lease, or this tick ran' });
        assert.deepEqual(await rowOf(SITE_A, 'export-schedule-runs.lease'), before0, 'the lease as it was');
        assert.equal(await rowOf(SITE_A, 'export-schedule-runs'), undefined, 'no run: no heartbeat stamp');
        assert.equal(await rowOf(SITE_A, 'backup-runs.lease'), undefined, 'the backup job\'s lease is its own row — never touched');
        const off = await onSite(SITE_A_URL, () => call({ [EXPORT_HEADER]: signed.signature }, signed.body), { enabled: false });
        assert.deepEqual(JSON.parse(off.body), { skipped: true, reason: 'JOBS_ENABLED is not "true" on this site' });
        assert.equal(await releaseLease(SITE_A, 'export-schedule-runs', at), true, 'the lease this suite took is still its own');
    } finally {
        if (prevKey === undefined) delete process.env.SETTINGS_ENCRYPTION_KEY; else process.env.SETTINGS_ENCRYPTION_KEY = prevKey;
        await db.delete(siteJobHeartbeats).where(and(eq(siteJobHeartbeats.site, SITE_A), eq(siteJobHeartbeats.job, 'export-schedule-runs.lease')));
    }
});

// ── §0.348: the hourly alert job's background run holds a lease of its own ──
test('the alert job\'s background function: unsigned 403; an export tick refused, nothing written; a held lease skipped, the lease as it was; the other jobs\' leases never touched', async () => {
    const KEY = 'itest-hb-trigger-key';
    const ALERTS_HEADER = JOB_TRIGGERS['pipeline-alerts'].header;
    const call = async (headers, body) => alertsBackgroundRun({ httpMethod: 'POST', headers, body }, {});
    const prevKey = process.env.SETTINGS_ENCRYPTION_KEY;
    process.env.SETTINGS_ENCRYPTION_KEY = KEY;
    try {
        const at = new Date(Math.floor(Date.now() / 1000) * 1000);
        const signed = signTrigger({ at: at.toISOString(), site: SITE_A }, { SETTINGS_ENCRYPTION_KEY: KEY }, 'pipeline-alerts');
        const unsigned = await onSite(SITE_A_URL, () => call({}, signed.body));
        assert.deepEqual([unsigned.statusCode, JSON.parse(unsigned.body).code], [403, 'no signature']);
        // An export tick, at the alerts function: refused, by its own code — never run as the alerts.
        const exportTick = signTrigger({ at: at.toISOString(), site: SITE_A }, { SETTINGS_ENCRYPTION_KEY: KEY }, 'export-schedule-runs');
        const other = await onSite(SITE_A_URL, () => call({ [JOB_TRIGGERS['export-schedule-runs'].header]: exportTick.signature }, exportTick.body));
        assert.equal(other.statusCode, 403);
        assert.equal(await rowOf(SITE_A, 'pipeline-alerts.lease'), undefined, 'nothing written');
        // Held: the lease taken first, so the function finds it held and runs nothing.
        assert.equal(await takeLease(SITE_A, 'pipeline-alerts', at), true);
        const before0 = await rowOf(SITE_A, 'pipeline-alerts.lease');
        const held = await onSite(SITE_A_URL, () => call({ [ALERTS_HEADER]: signed.signature }, signed.body));
        assert.equal(held.statusCode, 200);
        assert.deepEqual(JSON.parse(held.body), { skipped: true, reason: 'another run holds the lease, or this tick ran' });
        assert.deepEqual(await rowOf(SITE_A, 'pipeline-alerts.lease'), before0, 'the lease as it was');
        assert.equal(await rowOf(SITE_A, 'pipeline-alerts'), undefined, 'no run: no heartbeat stamp');
        assert.equal(await rowOf(SITE_A, 'backup-runs.lease'), undefined, 'the backup job\'s lease is its own row — never touched');
        assert.equal(await rowOf(SITE_A, 'export-schedule-runs.lease'), undefined, 'the export job\'s lease is its own row — never touched');
        const off = await onSite(SITE_A_URL, () => call({ [ALERTS_HEADER]: signed.signature }, signed.body), { enabled: false });
        assert.deepEqual(JSON.parse(off.body), { skipped: true, reason: 'JOBS_ENABLED is not "true" on this site' });
        assert.equal(await releaseLease(SITE_A, 'pipeline-alerts', at), true, 'the lease this suite took is still its own');
    } finally {
        if (prevKey === undefined) delete process.env.SETTINGS_ENCRYPTION_KEY; else process.env.SETTINGS_ENCRYPTION_KEY = prevKey;
        await db.delete(siteJobHeartbeats).where(and(eq(siteJobHeartbeats.site, SITE_A), eq(siteJobHeartbeats.job, 'pipeline-alerts.lease')));
    }
});
