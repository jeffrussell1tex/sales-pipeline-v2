// tests/export-schedule-runs.test.mjs
//
// The scheduled exports' job (state §0.342; OPEN_ITEMS §1 item 7.4 part 4e; Jeff, 8 Dec: "Like Backups", "Stored, emailed
// link", "At most once", "Next slot after save", "It stops", "7 days", "Its recipients", "Accept all"). The job is the
// backup job's sibling: export-schedule-runs.mjs signs a tick for ITS OWN job (_jobTrigger.mjs JOB_TRIGGERS — its own
// header and key) and hands it to export-schedule-runs-background.mjs through _jobDispatch.mjs; the background checks the
// tick, takes its own lease and runs runExportSchedules — one read across orgs (schedulesToVisit), then each org by its
// own id (exportOrg over _exportRun.mjs). Run on the gate engine (tests/gates/engine.mjs: the database, the store, Clerk
// and fetch faked) — nothing here touches a database, a bucket or a mail service.
//
// Before: the schedules saved a cadence nothing ran; a tick signed for the backup job was the only tick there was.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { ROOT, ask, load } from './gates/engine.mjs';

const G = globalThis.__gates;
const TRIG = await import(new URL('netlify/functions/_jobTrigger.mjs', ROOT).href);
const D = await import(new URL('netlify/functions/_jobDispatch.mjs', ROOT).href);
const X = await import(new URL('netlify/functions/export-schedule-runs.mjs', ROOT).href);
const E = await import(new URL('netlify/functions/_exportRun.mjs', ROOT).href);
const B = await import(new URL('netlify/functions/backup-runs.mjs', ROOT).href);
const HB = await import(new URL('netlify/functions/_heartbeat.mjs', ROOT).href);
const { SCHEDULED_JOBS } = await import(new URL('src/utils/jobHealth.js', ROOT).href);
const src = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');

const JOB = 'export-schedule-runs';
const KEY_ENV = { SETTINGS_ENCRYPTION_KEY: 'itest-only-key' };
const NOW = Date.parse('2026-12-08T03:00:00.000Z');   // a Tuesday
const tick = (sig, header, raw, extra = {}) => ({ httpMethod: 'POST', headers: sig === undefined ? {} : { [header]: sig }, body: raw, ...extra });

// ── ES-T1 the trigger, per job ────────────────────────────────────────────────────────────────────────────────────────
test("ES-T1 each job's tick is its own (§0.342 U13): its own header and a key derived for its own purpose — a backup tick at the export job, and an export tick at the backup job, is \"another job's tick\"; one job's signature under the other's header is a bad signature", () => {
    const V = TRIG.verifyTrigger;
    const C = TRIG.TRIGGER_REFUSED;
    const at = new Date(NOW).toISOString();
    const raw = JSON.stringify({ at, site: 'local' });
    const exp = TRIG.signTrigger({ at, site: 'local' }, KEY_ENV, JOB);
    const bak = TRIG.signTrigger({ at, site: 'local' }, KEY_ENV, 'backup-runs');
    assert.equal(exp.body, raw, 'the body is the backup job\'s shape: { at, site }');
    assert.equal(bak.body, raw);
    assert.notEqual(exp.signature, bak.signature, 'one body, two keys');
    // The keys: each the site's secret over its own purpose — the backup job's unchanged.
    assert.deepEqual(TRIG.triggerKey(KEY_ENV, JOB), createHmac('sha256', 'itest-only-key').update('accelerep:export-schedule-runs-trigger:v1').digest());
    assert.deepEqual(TRIG.triggerKey(KEY_ENV, 'backup-runs'), createHmac('sha256', 'itest-only-key').update('accelerep:backup-runs-trigger:v1').digest());
    assert.deepEqual(TRIG.triggerKey(KEY_ENV), TRIG.triggerKey(KEY_ENV, 'backup-runs'), 'no job named: the backup job, as before');
    assert.deepEqual(Object.keys(TRIG.JOB_TRIGGERS).sort(), ['backup-runs', JOB, 'pipeline-alerts']);   // §0.348: the hourly alerts, a third
    assert.deepEqual([TRIG.JOB_TRIGGERS['pipeline-alerts'].header, TRIG.JOB_TRIGGERS['pipeline-alerts'].purpose], ['x-pipeline-alerts-run', 'accelerep:pipeline-alerts-trigger:v1']);
    assert.deepEqual(TRIG.triggerKey(KEY_ENV, 'pipeline-alerts'), createHmac('sha256', 'itest-only-key').update('accelerep:pipeline-alerts-trigger:v1').digest());
    const ala = TRIG.signTrigger({ at, site: 'local' }, KEY_ENV, 'pipeline-alerts');
    assert.deepEqual([V(tick(ala.signature, 'x-pipeline-alerts-run', raw), KEY_ENV, NOW, JOB), V(tick(exp.signature, 'x-export-schedule-run', raw), KEY_ENV, NOW, 'pipeline-alerts'), V(tick(ala.signature, 'x-pipeline-alerts-run', raw), KEY_ENV, NOW, 'pipeline-alerts').ok],
        [{ ok: false, code: C.otherJob }, { ok: false, code: C.otherJob }, true], 'an alerts tick at the export job, an export tick at the alerts job: another job\'s; its own, run');
    assert.deepEqual([TRIG.JOB_TRIGGERS[JOB].header, TRIG.JOB_TRIGGERS['backup-runs'].header], ['x-export-schedule-run', 'x-backup-run']);
    assert.ok(Object.isFrozen(TRIG.JOB_TRIGGERS) && Object.isFrozen(TRIG.JOB_TRIGGERS[JOB]));
    // Its own tick, under its own header: run.
    assert.deepEqual(V(tick(exp.signature, 'x-export-schedule-run', raw), KEY_ENV, NOW, JOB), { ok: true, atMs: NOW, atDate: new Date(NOW), site: 'local' });
    assert.equal(V(tick(bak.signature, 'x-backup-run', raw), KEY_ENV, NOW).ok, true, 'the backup job\'s own tick still runs it');
    // Another job's header alone: said as such — both ways.
    assert.deepEqual(V(tick(bak.signature, 'x-backup-run', raw), KEY_ENV, NOW, JOB), { ok: false, code: C.otherJob });
    assert.deepEqual(V(tick(exp.signature, 'x-export-schedule-run', raw), KEY_ENV, NOW, 'backup-runs'), { ok: false, code: C.otherJob });
    assert.deepEqual(V(tick(exp.signature, 'X-Export-Schedule-Run', raw), KEY_ENV, NOW, 'backup-runs'), { ok: false, code: C.otherJob }, 'a header in any case');
    // Another job's signature under this job's header: its key is not this job's.
    assert.deepEqual(V(tick(bak.signature, 'x-export-schedule-run', raw), KEY_ENV, NOW, JOB), { ok: false, code: C.badSignature });
    assert.deepEqual(V(tick(exp.signature, 'x-backup-run', raw), KEY_ENV, NOW, 'backup-runs'), { ok: false, code: C.badSignature });
    // Both headers: this job's decides.
    assert.equal(V({ httpMethod: 'POST', headers: { 'x-backup-run': bak.signature, 'x-export-schedule-run': exp.signature }, body: raw }, KEY_ENV, NOW, JOB).ok, true);
    assert.deepEqual(V({ httpMethod: 'POST', headers: { 'x-backup-run': exp.signature, 'x-export-schedule-run': bak.signature }, body: raw }, KEY_ENV, NOW, JOB), { ok: false, code: C.badSignature });
    // Neither header: no signature; an empty other header is no other job's tick.
    assert.deepEqual(V(tick(undefined, '', raw), KEY_ENV, NOW, JOB), { ok: false, code: C.noSignature });
    assert.deepEqual(V(tick('', 'x-backup-run', raw), KEY_ENV, NOW, JOB), { ok: false, code: C.noSignature });
    assert.deepEqual(V(tick(exp.signature, 'x-export-schedule-run', raw), {}, NOW, JOB), { ok: false, code: C.noKey });
    // The rest of the checks are the backup job's, under this job's key.
    const elsewhere = JSON.stringify({ at, site: 'elsewhere' });
    assert.equal(V(tick(TRIG.signTrigger({ at, site: 'elsewhere' }, KEY_ENV, JOB).signature, 'x-export-schedule-run', elsewhere), KEY_ENV, NOW, JOB).code, C.wrongSite);
    assert.equal(V(tick(exp.signature, 'x-export-schedule-run', raw), KEY_ENV, NOW + TRIG.TRIGGER_WINDOW_MS + 1, JOB).code, C.stale);
    // A job no one registered: thrown, never a key of its own.
    for (const f of [() => TRIG.triggerKey(KEY_ENV, 'nope'), () => TRIG.signTrigger({ at, site: 'local' }, KEY_ENV, 'nope'), () => V(tick(exp.signature, 'x-export-schedule-run', raw), KEY_ENV, NOW, 'nope'), () => TRIG.backgroundPathOf('nope'), () => TRIG.triggerKey(KEY_ENV, 'toString')]) {
        assert.throws(f, /no such job/);
    }
    assert.equal(TRIG.backgroundPathOf(JOB), '/.netlify/functions/export-schedule-runs-background');
    assert.equal(TRIG.backgroundPathOf('backup-runs'), B.BACKGROUND_PATH, 'the backup job\'s path unchanged');
});

// ── ES-T2 the trigger's dispatch ──────────────────────────────────────────────────────────────────────────────────────
test("ES-T2 dispatchJob for the export job (§0.342; the backup job's dispatchRun, moved): one tick signed for THIS job, POSTed to its own background under its own header — exactly 202 dispatched; not started stamped on its own heartbeat, a 500; no answer stamped, a 200 — RUN", async () => {
    const now = new Date(NOW);
    const ENV = { JOBS_ENABLED: 'true', URL: 'https://salespipelinetracker.com/', ...KEY_ENV };
    const go = async (env, fetchFn, opts = {}) => {
        G.ops = [];
        G.rows = () => [];
        G.sql = true;
        const calls = [];
        try {
            const res = await D.dispatchJob(JOB, { env, now, timeoutMs: 8_000, fetchFn: async (url, init) => { calls.push({ url, init }); return fetchFn(url, init); }, ...opts });
            return { status: res.statusCode, body: JSON.parse(res.body), calls, stamps: G.ops.filter((o) => o.table === 'site_job_heartbeats'), ops: G.ops };
        } finally { G.sql = false; }
    };
    let x = await go({ ...ENV, JOBS_ENABLED: 'false' }, async () => ({ status: 202 }));
    assert.deepEqual([x.status, x.body, x.calls.length, x.ops.length], [200, { skipped: true, reason: 'JOBS_ENABLED is not "true" on this site' }, 0, 0]);
    x = await go(ENV, async () => ({ status: 202 }));
    assert.deepEqual([x.status, x.body, x.stamps.length], [200, { dispatched: true }, 0]);
    const [{ url, init }] = x.calls;
    assert.equal(url, 'https://salespipelinetracker.com/.netlify/functions/export-schedule-runs-background', 'its own background, never the backup job\'s');
    assert.deepEqual([init.method, init.redirect, init.signal instanceof AbortSignal], ['POST', 'manual', true]);
    assert.deepEqual(Object.keys(init.headers).sort(), ['Content-Type', 'x-export-schedule-run'], 'its own header alone');
    assert.equal(init.body, JSON.stringify({ at: now.toISOString(), site: 'salespipelinetracker.com' }));
    const sent = { httpMethod: 'POST', headers: init.headers, body: init.body };
    const env = { ...ENV, URL: 'https://salespipelinetracker.com' };
    assert.equal(TRIG.verifyTrigger(sent, env, NOW + 5_000, JOB).ok, true, 'the export background runs it');
    assert.equal(TRIG.verifyTrigger(sent, env, NOW + 5_000, 'backup-runs').code, TRIG.TRIGGER_REFUSED.otherJob, 'the backup background never does');
    // Not started: stamped on the export job's own heartbeat row.
    x = await go(ENV, async () => ({ status: 500 }));
    assert.deepEqual([x.status, x.body], [500, { dispatched: false, error: 'The background run was not started: the call was answered 500' }]);
    assert.deepEqual([x.stamps.length, x.stamps[0].kind, x.stamps[0].given.job, x.stamps[0].given.site], [1, 'insert', JOB, 'salespipelinetracker.com']);
    x = await go({ ...ENV, SETTINGS_ENCRYPTION_KEY: '' }, async () => ({ status: 202 }));
    assert.deepEqual([x.status, x.calls.length, x.stamps[0].given.job], [500, 0, JOB]);
    // No answer: "may not have started", a 200.
    x = await go(ENV, async () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); });
    assert.deepEqual([x.status, x.body, x.stamps[0].given.job], [200, { dispatched: 'unknown', error: 'The background run may not have started: no answer within 8 s' }, JOB]);
    // A job no one registered, and a call with no bound: thrown before anything.
    await assert.rejects(D.dispatchJob('nope', { env: ENV, now, timeoutMs: 8_000 }), /no such job/);
    for (const timeoutMs of [undefined, 0, -1, NaN, Infinity, '8000']) await assert.rejects(D.dispatchJob(JOB, { env: ENV, now, timeoutMs }), /no timeout/, String(timeoutMs));
    // The scheduled handler is the trigger alone, as the backup job's: no run, no heartbeat of its own.
    const s = src('netlify/functions/export-schedule-runs.mjs');
    assert.ok(s.includes('export const handler = async () => dispatchJob(EXPORT_JOB, { timeoutMs: DISPATCH_TIMEOUT_MS });'));
    assert.ok(!/import \{[^}]*withHeartbeat/.test(s) && !s.includes('withHeartbeat('), 'REGRESSION: the trigger stamped a run of its own over the background\'s');
    assert.ok(src('netlify/functions/backup-runs.mjs').includes("export const dispatchRun = (opts) => dispatchJob('backup-runs', { timeoutMs: DISPATCH_TIMEOUT_MS, ...opts });"), 'the backup job dispatches through the same code');
    assert.equal(X.EXPORT_JOB, JOB);
    // Registered as a job: every 15 minutes, on the tile, and in netlify.toml as a schedule — its background with none.
    assert.deepEqual(SCHEDULED_JOBS.find((j) => j.job === JOB), { job: JOB, label: 'Scheduled exports', cron: '*/15 * * * *', cadenceMs: 900_000 });
    const toml = src('netlify.toml');
    assert.ok(toml.includes('[functions."export-schedule-runs"]\n  schedule = "*/15 * * * *"') || /\[functions\."export-schedule-runs"\]\n\s*schedule = "\*\/15 \* \* \* \*"/.test(toml), 'scheduled every 15 minutes');
    assert.ok(!toml.includes('[functions."export-schedule-runs-background"]'), 'the background is reached by its tick alone');
});

// ── ES-T3 the background function ─────────────────────────────────────────────────────────────────────────────────────
test("ES-T3 the export background (§0.342; backup-runs-background's sibling): its own job's tick checked first — each refusal a 403 with its code, a backup job's tick \"another job's tick\", nothing read or written; then the site; then its own lease; the run stamped as the export job's, its time from the tick; the lease given back whatever the run did — RUN", async () => {
    const bg = await load('export-schedule-runs-background');
    const ENV = { JOBS_ENABLED: 'true', ...KEY_ENV };
    const signed = (atMs = Date.now(), job = JOB) => TRIG.signTrigger({ at: new Date(atMs).toISOString(), site: 'local' }, KEY_ENV, job);
    const call = async (r, rows = () => [], execute = () => []) => {
        let res;
        const t = r.tick || signed();
        const x = await ask(async (e, c) => (res = await bg(e, c)), 'export-schedule-runs-background', {
            method: 'POST', env: r.env ?? ENV, body: r.body ?? t.body, headers: r.headers ?? { 'x-export-schedule-run': t.signature }, rows, execute,
        }, null);
        return { ...x, res, body: JSON.parse(res?.body || '{}'), ops: G.ops.map((o) => [o.kind, o.table]) };
    };
    const bk = signed(Date.now(), 'backup-runs');
    for (const [r, code] of [[{ env: { JOBS_ENABLED: 'true' } }, 'no key'], [{ headers: {} }, 'no signature'], [{ headers: { 'x-export-schedule-run': 'nope' } }, 'bad signature'],
        [{ tick: bk, headers: { 'x-backup-run': bk.signature } }, "another job's tick"], [{ tick: bk, headers: { 'x-export-schedule-run': bk.signature } }, 'bad signature'],
        [{ tick: signed(Date.now() - 10 * 60_000) }, 'stale'], [{ tick: signed(Date.now() + 10 * 60_000) }, 'stale']]) {
        const x = await call(r);
        assert.deepEqual([x.status, x.body.code, x.asked], [403, code, 0], code + ': refused before any statement, nothing stamped');
    }
    let x = await call({ env: KEY_ENV });
    assert.deepEqual([x.status, x.body.skipped, x.asked], [200, true, 0], 'jobs off: skipped, no lease');
    x = await call({});
    assert.deepEqual([x.status, x.body, x.ops], [200, { skipped: true, reason: 'another run holds the lease, or this tick ran' }, [['insert', 'site_job_heartbeats']]]);
    const leased = (op) => (op.table === 'site_job_heartbeats' && (op.kind === 'insert' || op.kind === 'update') ? [{ job: 'export-schedule-runs.lease' }] : []);
    const t = signed();
    G.sql = true;
    try {
        x = await call({ tick: t }, leased);
        assert.equal(x.status, 200, x.res?.body);
        assert.equal(JSON.parse(x.res.body).orgs, 0, 'the run\'s own answer: no org to visit');
        assert.deepEqual(x.ops, [['insert', 'site_job_heartbeats'], ['insert', 'site_job_heartbeats'], ['execute', ''], ['update', 'site_job_heartbeats'], ['update', 'site_job_heartbeats']],
            'the lease, the start stamp, the one read across orgs, the finish stamp, the release');
        const [lease, start, read, finish, release] = G.ops;
        assert.deepEqual([lease.given.job, start.given.job], ['export-schedule-runs.lease', JOB], 'its own lease row; the run stamped as the job the tile lists');
        assert.match(read.sql().text, /^select org_id, schedule_id, frequency/);
        assert.ok(finish.sql().params.includes(JOB));
        assert.deepEqual(release.sql().params.slice(-3), ['local', 'export-schedule-runs.lease', JSON.parse(t.body).at], 'released by its own tick');
        // A run that throws: the lease given back all the same.
        x = await call({}, leased, () => { throw new Error('db down'); });
        assert.equal(x.status, 'threw');
        assert.deepEqual(x.ops.at(-1), ['update', 'site_job_heartbeats']);
        assert.equal(G.ops.at(-1).sql().params[4], 'export-schedule-runs.lease');
        // A backup run's lease is not this job's: the two jobs never wait on each other.
        assert.equal(HB.leaseJob(JOB), 'export-schedule-runs.lease');
        assert.notEqual(HB.leaseJob(JOB), HB.leaseJob('backup-runs'));
    } finally { G.sql = false; }
    const s = src('netlify/functions/export-schedule-runs-background.mjs');
    assert.ok(s.includes('const run = async () => runExportSchedules({ started: tick.atMs, budgetMs: BACKGROUND_BUDGET_MS });'), 'its time counts from the signed tick');
    const order = ['const tick = verifyTrigger(event, process.env, Date.now(), JOB);', 'if (!jobsEnabled(process.env))', 'if (!(await takeLease(site, JOB, tick.atDate)))', 'return await withHeartbeat(JOB, run)(event, context);', 'releaseLease(site, JOB, tick.atDate)'];
    for (let i = 1; i < order.length; i++) assert.ok(s.includes(order[i - 1]) && s.indexOf(order[i - 1]) < s.indexOf(order[i]), order[i]);
    assert.ok(s.includes('const JOB = EXPORT_JOB;'));
});

// ── ES-T4 the due rule over the cross read ────────────────────────────────────────────────────────────────────────────
// The one read's rows (schedulesToVisit): a schedule's timing, or an org's flags. The SQL decides what a counted slot is
// (ES-SQL2); here, what the job makes of what it reads.
const sched = (org, id, over = {}) => ({ org_id: org, schedule_id: id, frequency: 'Daily', weekday: null, day_of_month: null, time_utc: '02:00',
    active_since: '2026-12-01 00:00:00', last_slot: null, pending: false, oldest_file: null, ...over });
const flags = (org, over = {}) => ({ org_id: org, schedule_id: null, frequency: null, weekday: null, day_of_month: null, time_utc: null,
    active_since: null, last_slot: null, pending: false, oldest_file: null, ...over });
const visit = async (rows, orgIds = null, now = new Date(NOW)) => {
    G.ops = [];
    G.rows = () => [];
    G.execute = () => rows;
    try { return await X.schedulesToVisit(orgIds, now); } finally { G.execute = null; }
};
const TODAY = new Date('2026-12-08T02:00:00.000Z');

test('ES-T4 the due rule (§0.342; Jeff: "Next slot after save", "At most once"): a slot at or before active_since is not due; a counted slot taken is not due; a slot the read does not count (a failed try with tries left, a Run now) is due again; three missed days are ONE run, the latest slot; visited due first, the oldest slot first, then files past 7 days, the oldest first', async () => {
    let v = await visit([sched('org_a', 's1', { active_since: '2026-12-08 02:30:00' })]);
    assert.deepEqual(v, [], 'saved after today\'s 02:00: the next slot is tomorrow\'s — nothing runs now');
    v = await visit([sched('org_a', 's1', { active_since: '2026-12-08 02:00:00' })]);
    assert.deepEqual(v, [], 'a slot AT active_since is not after it');
    v = await visit([sched('org_a', 's1', { active_since: '2026-12-08 01:59:59.999' })]);
    assert.deepEqual(v.map((o) => o.due.map((d) => d.slot.toISOString())), [[TODAY.toISOString()]], 'saved just before: today\'s slot runs');
    v = await visit([sched('org_a', 's1', { last_slot: '2026-12-08 02:00:00' })]);
    assert.deepEqual(v, [], 'today\'s slot counted as taken: never again');
    v = await visit([sched('org_a', 's1', { last_slot: '2026-12-07 02:00:00' })]);
    assert.deepEqual(v.map((o) => [o.orgId, o.due.map((d) => [d.scheduleId, d.slot.toISOString()])]), [['org_a', [['s1', TODAY.toISOString()]]]],
        'the last COUNTED slot yesterday — today\'s failed try with tries left, or a Run now, is not counted (the SQL\'s): due');
    v = await visit([sched('org_a', 's1', { last_slot: '2026-12-05 02:00:00' })]);
    assert.deepEqual(v[0].due.map((d) => d.slot.toISOString()), [TODAY.toISOString()], 'three missed days: one run, today\'s slot — never three');
    v = await visit([sched('org_a', 's1', { last_slot: '2026-12-09 02:00:00' })]);
    assert.deepEqual(v, [], 'a counted slot after the due one: not due');
    // Timestamps as Postgres writes them, any fraction: read as UTC.
    v = await visit([sched('org_a', 's1', { active_since: '2026-12-08 01:59:59.123456', last_slot: '2026-12-07 02:00:00' })]);
    assert.equal(v.length, 1);
    // Order: rank 0 (a due schedule, or work a run left) by the oldest due slot, nulls last, ties by org id; then rank 1
    // (files alone) by the oldest file; an org with neither is not visited.
    v = await visit([
        sched('org_g', 's9', { frequency: 'Weekly', weekday: 1, time_utc: '06:00', active_since: '2026-11-01 00:00:00' }),   // Monday 06:00: yesterday's slot
        sched('org_d', 's4', { last_slot: '2026-12-05 02:00:00' }),
        sched('org_c', 's3', { last_slot: '2026-12-07 02:00:00' }),
        sched('org_c', 's3b', { time_utc: '00:00', last_slot: '2026-12-07 00:00:00' }),
        sched('org_b', 's2', { last_slot: '2026-12-08 02:00:00' }),                  // taken
        sched('org_i', 's8', { frequency: 'Quarterly' }),                             // a cadence it cannot read: visited, so a run stops it
        flags('org_e', { pending: true }),                                            // a run left, a notice queued
        flags('org_e', { pending: 'f' }),                                             // another row of flags: the org's flags are OR'd
        flags('org_f', { oldest_file: '2026-11-25 00:00:00' }),
        flags('org_h', { oldest_file: '2026-11-20 00:00:00' }),
        flags('org_j'),                                                               // nothing: not visited
        flags('org_b', { pending: false }),
    ]);
    assert.deepEqual(v.map((o) => o.orgId), ['org_g', 'org_c', 'org_d', 'org_e', 'org_i', 'org_h', 'org_f']);
    assert.deepEqual(v[0].due.map((d) => [d.scheduleId, d.slot.toISOString()]), [['s9', '2026-12-07T06:00:00.000Z']]);
    assert.deepEqual(v[1].due.map((d) => [d.scheduleId, d.slot.toISOString()]), [['s3b', '2026-12-08T00:00:00.000Z'], ['s3', TODAY.toISOString()]], 'an org\'s schedules, the oldest slot first');
    assert.deepEqual([v[3].pending, v[3].due], [true, []]);
    assert.deepEqual(v[4].due, [{ scheduleId: 's8', slot: null }]);
    assert.deepEqual([v[5].filesAt, v[6].filesAt], [Date.parse('2026-11-20T00:00:00Z'), Date.parse('2026-11-25T00:00:00Z')]);
    // A row naming no org is no org's.
    v = await visit([sched('', 's1'), sched(null, 's1'), flags(undefined, { pending: true })]);
    assert.deepEqual(v, []);
    // Limited to some orgs: none named, nothing read.
    v = await visit([sched('org_a', 's1')], []);
    assert.deepEqual([v, G.ops.length], [[], 0]);
});

// ── ES-SQL2 the cross read ────────────────────────────────────────────────────────────────────────────────────────────
test("ES-SQL2 the job's one read across orgs, pinned (§0.342): timing and flags only — no record's column; an enabled Email schedule with a cadence, active since a save, not stopped by its maker; its last COUNTED slot (the claim's own rule: the job's rows with a slot, never a failed try with tries left, never a Run now); each org's stale run, queued notice, stranded try and file past 7 days", async () => {
    G.sql = true;
    let q;
    try {
        await visit([], null);
        q = G.ops[0].sql();
        const all = q;
        await visit([], ['org_a', 'org_b']);
        q = G.ops[0].sql();
        assert.equal(G.ops.length, 1, 'one statement');
        const text = q.text.replace(/\s+/g, ' ');
        assert.ok(text.startsWith('select org_id, schedule_id, frequency, weekday, day_of_month, time_utc, active_since, failure_kind, last_slot, pending, oldest_file from ( '), 'what it selects: nothing of a record');
        for (const part of [
            "select s.org_id, s.id as schedule_id, s.frequency, s.weekday, s.day_of_month, s.time_utc, s.active_since::text as active_since,",
            "(select max(r.slot_at) from export_runs r where r.org_id = s.org_id and r.schedule_id = s.id and (r.triggered_by = $1 and r.slot_at is not null and not (r.status = 'failed' and r.mail_state is null and coalesce(r.attempts, 0) < 3)))::text as last_slot,",
            'false as pending, null::text as oldest_file from export_schedules s',
            "where s.enabled and s.destination = 'email' and s.frequency is not null and s.active_since is not null and s.failure_kind is distinct from 'maker'",
            'union all select org_id, null, null, null, null, null, null, null,',
            "bool_or((status = 'running' and created_at < localtimestamp - interval '15 minutes') or notice_state = 'queued' or (triggered_by = $2 and status = 'failed' and mail_state is null and coalesce(attempts, 0) < 3)),",
            "(min(created_at) filter (where object_key is not null and status <> 'running' and created_at < localtimestamp - interval '7 days'))::text from export_runs group by org_id",
            ') as visited where org_id in ($3, $4) order by org_id',
        ]) assert.ok(text.includes(part), part);
        assert.deepEqual(q.params, ['export-job', 'export-job', 'org_a', 'org_b']);
        assert.ok(!/notes|recipient|email|name|object_key\b(?! is)|payload/.test(text.replace("s.destination = 'email'", '').replace('object_key is not null', '')), 'no record\'s value is read');
        assert.ok(all.text.replace(/\s+/g, ' ').endsWith(') as visited order by org_id') && all.params.length === 2, 'every org: no list');
    } finally { G.sql = false; }
    // The claim's setWhere is this rule's negation (U17): one source.
    const s = src('netlify/functions/_exportRun.mjs');
    assert.ok(s.includes("export const countedSlotRow = (r = 'export_runs') => sql`(${sql.raw(r)}.triggered_by = ${EXPORT_JOB_MAKER} and ${sql.raw(r)}.slot_at is not null and not (${sql.raw(r)}.status = 'failed' and ${sql.raw(r)}.mail_state is null and coalesce(${sql.raw(r)}.attempts, 0) < ${MAX}))`;"));
    assert.ok(s.includes("setWhere: sql`${exportRuns.status} = 'failed' and ${exportRuns.orgId} = ${orgId} and ${exportRuns.triggeredBy} = ${EXPORT_JOB_MAKER}"));
    assert.ok(s.includes('and ${exportRuns.mailState} is null and coalesce(${exportRuns.attempts}, 0) < ${MAX}`,'));
    assert.ok(src('netlify/functions/export-schedule-runs.mjs').includes('and ${countedSlotRow(\'r\')})::text as last_slot,'));
});

// ── ES-T5 the run's time ──────────────────────────────────────────────────────────────────────────────────────────────
test("ES-T5 the export job's time (§0.342): settled before the next tick; a run's worst case fits the background's budget past an org's ceiling, and a Run now's in Netlify's 60 s; the stale sweep outlasts the budget; a run with no deadline throws before any read; a due schedule with too little time is counted deferred, nothing claimed — RUN", async () => {
    const cadence = SCHEDULED_JOBS.find((j) => j.job === JOB).cadenceMs;
    assert.equal(cadence, 15 * 60_000);
    assert.ok(B.BACKGROUND_BUDGET_MS + B.HEARTBEAT_MS + B.DB_STEP_MS < cadence, 'the run, its stamps and its release settle before the next tick');
    assert.ok(E.exportRunMs(B.STORE_PUT_TIMEOUT_MS) <= B.BACKGROUND_BUDGET_MS - B.ORG_CEILING_MS, 'a slot\'s whole run fits the background\'s budget');
    assert.ok(E.exportRunMs(B.STORE_PUT_TIMEOUT_MS) > B.ORG_CEILING_MS, 'the claim waits on its whole run, not an org\'s ceiling');
    assert.ok(E.STALE_MINUTES * 60_000 >= B.BACKGROUND_BUDGET_MS, 'the stale sweep never takes a run the job still holds');
    assert.ok(E.RUN_NOW_BUDGET_MS < 60_000 && E.RUN_NOW_BUDGET_MS >= E.exportRunMs(6_000), 'a Run now\'s run fits its budget, inside Netlify\'s 60 s');
    assert.equal(E.exportRunMs(0), 5 * B.DB_STEP_MS + E.READ_MS + B.IDENTITY_TIMEOUT_MS + 2 * B.RECORD_MS + 2 * B.MAIL_TIMEOUT_MS, 'the claim, the read, the mark, the name, the mails, the settle and the notice');
    assert.equal(E.READ_MS, 10_000);
    for (const bad of [{ started: 'x' }, { started: NaN }, { budgetMs: NaN }, { budgetMs: '720000' }, { started: Infinity }]) {
        G.ops = [];
        await assert.rejects(X.runExportSchedules({ orgIds: ['org_a'], ...bad }), /the run has no deadline/, JSON.stringify(bad));
        assert.equal(G.ops.length, 0, 'nothing read');
    }
    // An org with one due schedule and too little time: counted deferred, nothing claimed or stopped.
    G.ops = [];
    G.rows = () => [];
    let { counts } = await X.exportOrg('org_a', { due: [{ scheduleId: 's1', slot: TODAY }], now: new Date(NOW), deadline: 3 * B.DB_STEP_MS + B.RECORD_MS - 1, clock: () => 0 });
    assert.deepEqual([counts.due, counts.deferred], [1, 1]);
    assert.ok(!G.ops.some((o) => o.table === 'export_schedules' || (o.kind === 'insert' && o.table === 'export_runs')), 'not read, not claimed');
    // Time for the read but not the whole run: deferred at the claim, nothing written.
    const S1 = { id: 's1', orgId: 'org_a', name: 'Daily accounts', scope: 'accounts', format: 'CSV', destination: 'email', enabled: true, cadence: 'Daily · 02:00 UTC',
        frequency: 'Daily', weekday: null, dayOfMonth: null, timeUtc: '02:00', recipientIds: ['usr_me'], createdBy: 'user_me', failureKind: null, lastError: null,
        activeSince: '2026-12-01 00:00:00', lastSlotAt: null };
    G.ops = [];
    G.rows = (op) => (op.table === 'export_schedules' ? [S1] : op.table === 'users' ? [{ id: 'usr_me', clerkUserId: 'user_me', name: 'Me Admin', role: 'Admin', active: true, email: 'me@acme-co.com' }] : []);
    ({ counts } = await X.exportOrg('org_a', { due: [{ scheduleId: 's1', slot: TODAY }], now: new Date(NOW), deadline: E.exportRunMs(B.STORE_PUT_TIMEOUT_MS) - 1, clock: () => 0, putTimeoutMs: B.STORE_PUT_TIMEOUT_MS }));
    assert.deepEqual([counts.due, counts.deferred], [1, 1]);
    assert.ok(G.ops.some((o) => o.table === 'export_schedules') && !G.ops.some((o) => o.kind === 'insert' && o.table === 'export_runs'), 'read, never claimed');
    G.ops = [];
    const id = E.slotRunId('org_a', 's1', TODAY);
    const claimed = { id, scope: 'accounts', format: 'CSV', objectKey: `exports/org_a/${id}.csv`, attempts: 1, name: 'Daily accounts · 2026-12-08 02:00 UTC', createdAt: '2026-12-08 03:00:00' };
    const plain = G.rows;
    G.rows = (op) => (op.table === 'export_runs' && op.kind === 'insert' ? [claimed] : plain(op));
    ({ counts } = await X.exportOrg('org_a', { due: [{ scheduleId: 's1', slot: TODAY }], now: new Date(NOW), deadline: E.exportRunMs(B.STORE_PUT_TIMEOUT_MS), clock: () => 0, putTimeoutMs: B.STORE_PUT_TIMEOUT_MS }));
    assert.ok(G.ops.some((o) => o.kind === 'insert' && o.table === 'export_runs'), 'with its whole run left: claimed');
    // An org started only with its ceiling left.
    G.ops = [];
    G.execute = () => [sched('org_a', 's1')];
    try {
        const r = await X.runExportSchedules({ now: new Date(NOW), started: 0, budgetMs: B.ORG_CEILING_MS - 1, clock: () => 0 });
        assert.deepEqual([r.statusCode, JSON.parse(r.body).orgsDeferred, JSON.parse(r.body).visited], [200, 1, 0]);
        assert.equal(G.ops.length, 1, 'the cross read alone');
    } finally { G.execute = null; }
});

// ══ The run (_exportRun.mjs runScheduleExport, its sweeps and stopSchedule) ═════════════════════════════════════════════
// The design's T2, T4-T7 and T9-T11 and ES-SQL1 (s0342-design.md §5), run here beside the job they serve. A schedule of
// org_a (Daily at 02:00 UTC, the accounts, CSV) made by Me and emailing Me, Ann and Bo — three active Admins. The store
// keeps objects in a Map; the mail service answers each address as the test says. Nothing leaves the process.
const S = await import(new URL('netlify/functions/_backupStore.mjs', ROOT).href);
const { orgGaps } = await import(new URL('tests/gates/sqlOrg.mjs', ROOT).href);
const schemaAll = await import(new URL('db/schema.ts', ROOT).href);
const NAME = Symbol.for('drizzle:Name'), COLS = Symbol.for('drizzle:Columns');
const TENANTS = new Set(Object.values(schemaAll).filter((t) => t && t[NAME] && Object.values(t[COLS]).some((c) => c.name === 'org_id')).map((t) => t[NAME]));

const ME = { id: 'usr_me', clerkUserId: 'user_me', name: 'Me Admin', role: 'Admin', active: true, email: 'me@acme-co.com' };
const ANN = { id: 'usr_ann', clerkUserId: 'user_ann', name: 'Ann Admin', role: 'Admin', active: true, email: 'ann@acme-co.com' };
const BO = { id: 'usr_bo', clerkUserId: 'user_bo', name: 'Bo Admin', role: 'Admin', active: true, email: 'bo@acme-co.com' };
const SCH = { id: 's1', name: 'Daily accounts', scope: 'accounts', format: 'CSV', destination: 'email', enabled: true, cadence: 'Daily · 02:00 UTC',
    frequency: 'Daily', weekday: null, dayOfMonth: null, timeUtc: '02:00', recipientIds: ['usr_me', 'usr_ann', 'usr_bo'], createdBy: 'user_me',
    failureKind: null, lastError: null, activeSince: '2026-12-01 00:00:00', lastSlotAt: null };
const RUN_ID = 'run_00000000-0000-4000-8000-000000000001';
const ACCT = { id: 'a1', orgId: 'org_a', accountName: 'Acme', createdAt: '2026-12-01 09:30:00.123456', updatedAt: null };
const GUARD = () => Object.assign(new Error('division by zero'), { code: '22012' });

// The database a run meets: the schedule, the roster, the claim as the insert's RETURNING, the scope's rows.
const runRows = ({ schedule = SCH, roster = [ME, ANN, BO], claim = 'new', throwOn = () => false, notices = [], attempts = null } = {}) => {
    let noticeMarks = 0;
    return (op) => {
        if (throwOn(op)) throw new Error(`TEST ${op.kind} ${op.table} down`);
        if (op.table === 'export_schedules') return schedule ? [schedule] : [];
        if (op.table === 'users' && op.kind === 'select' && !op.opts) return roster;
        if (op.table === 'accounts') return [ACCT];
        if (op.table !== 'export_runs') return [];
        if (op.kind === 'insert') return claim === 'new' ? [{ id: op.given.id, scope: op.given.scope, format: op.given.format, objectKey: op.given.objectKey, attempts: attempts ?? op.given.attempts, name: op.given.name, createdAt: '2026-12-08 03:00:00' }] : [];
        if (op.kind === 'select' && Object.keys(op.fields || {}).join() === 'id') return claim === 'held' ? [{ id: 'held' }] : notices.map((n) => ({ id: n.id }));
        if (op.kind === 'update' && op.given?.noticeState === 'marked') return notices[noticeMarks++] ? [notices[noticeMarks - 1]] : [];
        return [];
    };
};
// A raw statement's answer: a settle or a stop changed its row (one audit row back); a guard passed (none).
const settles = (throwOn = () => false) => (op) => {
    const text = op.sql().text;
    const t = throwOn(text);
    if (t) throw t === true ? new Error('TEST statement down') : t;
    return /^with changed as/.test(text) ? [{ id: 'audit_1', orgId: 'org_a', action: 'export.x', entityType: 'export', entityId: 'x', entityName: 'x', detail: '', userId: null, userName: 'Export job', timestamp: '2026-12-08 03:00:01' }] : [];
};
// The store, recording each call in G.ops; `keep` keeps a deleted file (a delete that does not take).
function storeOf({ keep = false, failOn = null } = {}) {
    const objects = new Map();
    S.backupStoreSeam.client = {
        async send(cmd) {
            const kind = cmd.constructor.name;
            G.ops.push({ kind: 'store', table: kind, key: cmd.input.Key });
            if (failOn === kind) throw Object.assign(new Error(`${kind} failed`), { name: 'InternalError' });
            if (kind === 'PutObjectCommand') { objects.set(cmd.input.Key, cmd.input.Body); return {}; }
            if (kind === 'HeadObjectCommand') { if (!objects.has(cmd.input.Key)) throw Object.assign(new Error('NotFound'), { name: 'NotFound' }); return {}; }
            if (kind === 'DeleteObjectCommand') { if (!keep) objects.delete(cmd.input.Key); return {}; }
            throw new Error(`unexpected ${kind}`);
        },
    };
    return objects;
}
// The mail service: each address answered 200, a status, or a thrown failure (no answer came).
const ENGINE_FETCH = globalThis.fetch;
function mailOf(answer = () => 200) {
    process.env.RESEND_API_KEY = 're_test_only';
    globalThis.fetch = async (url, init) => {
        const body = JSON.parse(init.body);
        G.ops.push({ kind: 'fetch', table: '', to: body.to[0], subject: body.subject });
        const a = answer(body.to[0], body.subject);
        if (a instanceof Error) throw a;
        return { ok: a === 200, status: a, text: async () => 'x', json: async () => ({ id: 'm1' }) };
    };
}
async function inRun(f) {
    try { return await f(); } finally {
        S.backupStoreSeam.client = null;
        globalThis.fetch = ENGINE_FETCH;
        delete process.env.RESEND_API_KEY;
        G.execute = null;
        G.sql = false;
    }
}
const slotRun = (opts = {}) => E.runScheduleExport('org_a', 's1', { trigger: 'slot', slot: TODAY, now: new Date(NOW), ...opts });
const runNow = (opts = {}) => E.runScheduleExport('org_a', 's1', { trigger: 'runNow', runId: RUN_ID, by: 'user_me', byName: 'Me Admin', now: new Date(NOW), ...opts });
const at = (pred) => G.ops.findIndex(pred);
const settleOp = () => G.ops.find((o) => o.kind === 'execute' && /^with changed as \(update export_runs set status = \$/.test(o.sql().text));

test('T2 instantsOf: a date column\'s text read as its instant — any fraction to the millisecond, null kept; text it cannot read throws, its why "dates" — never a date read on the process\'s clock', () => {
    const [r] = E.instantsOf([{ createdAt: '2026-12-08 03:00:00.123456', updatedAt: null, note: '2026-12-08 03:00:00' }], ['createdAt', 'updatedAt']);
    assert.ok(r.createdAt instanceof Date);
    assert.equal(r.createdAt.toISOString(), '2026-12-08T03:00:00.123Z', 'the database\'s clock is UTC');
    assert.equal(r.updatedAt, null);
    assert.equal(r.note, '2026-12-08 03:00:00', 'a column not named is left as read');
    assert.throws(() => E.instantsOf([{ createdAt: 'yesterday' }], ['createdAt']), (e) => e.why === 'dates' && /createdAt/.test(e.message));
    assert.ok(E.dateKeysOf(schemaAll.accounts).includes('createdAt'));
});

test('T4 THE ORDER (§0.342 U7; Jeff: "At most once"): the claim, the read, the stored file, THE RECORD (the run marked with its audit row, one batch), then the mails — the settle last; a record not written sends nothing and removes the file — RUN', async () => {
    await inRun(async () => {
        const objects = storeOf();
        mailOf();
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        const r = await runNow();
        assert.deepEqual([r.outcome, r.runId], ['sent', RUN_ID]);
        const claim = at((o) => o.kind === 'insert' && o.table === 'export_runs');
        const read = at((o) => o.kind === 'select' && o.table === 'accounts' && o.opts);
        const put = at((o) => o.kind === 'store' && o.table === 'PutObjectCommand');
        const mark = at((o) => o.kind === 'update' && o.table === 'export_runs' && o.given?.mailState === 'marked');
        const audit = at((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'export.run_now');
        const mail = at((o) => o.kind === 'fetch');
        const settle = G.ops.indexOf(settleOp());
        const seq = [claim, read, put, mark, audit, mail, settle];
        assert.ok(seq.every((i) => i >= 0), JSON.stringify(seq));
        assert.ok(claim < read && read < put && put < mark && mark < audit && audit < mail && mail < settle, JSON.stringify(seq));
        assert.deepEqual(G.ops.slice(mark, audit + 2).map((o) => o.kind), ['update', 'execute', 'insert', 'batch'], 'the mark, its guard and its audit row: one batch');
        assert.match(G.ops[mark + 1].sql().text, /^select 1 \/ \(case when exists \(select 1 from export_runs where id = \$1 and org_id = \$2 and mail_state = 'marked' and status = 'running'\)/);
        assert.deepEqual(G.ops.filter((o) => o.kind === 'fetch').map((o) => o.to).sort(), ['ann@acme-co.com', 'bo@acme-co.com'], 'the presser is skipped (Jeff: "Skip the presser")');
        assert.ok(G.ops.filter((o) => o.kind === 'fetch').every((o) => o.subject === 'Export ready — Daily accounts'));
        assert.ok(objects.has(`exports/org_a/${RUN_ID}.csv`), 'the file stays stored for its link');
        const q = settleOp().sql();
        assert.ok(q.params.includes('ok') && q.params.includes('sent'), JSON.stringify(q.params));
        const row = G.ops[audit].given;
        assert.deepEqual([row.orgId, row.userId, row.userName, row.entityId], ['org_a', 'user_me', 'Me Admin', RUN_ID], 'a Run now\'s record names its presser');
        assert.match(row.detail, /^accounts · CSV · 1 row · \d+ B · emailing Ann Admin and Bo Admin/);
    });
    // THE RECORD not written: nothing sent, the file removed, the run failed in words.
    await inRun(async () => {
        const objects = storeOf();
        mailOf();
        G.ops = [];
        G.rows = runRows({ throwOn: (op) => op.kind === 'insert' && op.table === 'audit_log' && op.given?.action === 'export.run_now' });
        G.execute = settles();
        const r = await runNow();
        assert.deepEqual([r.outcome, r.words], ['failed', 'The run could not be recorded.']);
        assert.equal(at((o) => o.kind === 'fetch'), -1, 'REGRESSION: a mail went with no record of it');
        assert.ok(at((o) => o.kind === 'store' && o.table === 'DeleteObjectCommand') > at((o) => o.kind === 'store' && o.table === 'PutObjectCommand'));
        assert.equal(objects.size, 0, 'the file removed');
        const failed = G.ops.find((o) => o.kind === 'execute' && /^with changed as \(update export_runs set status = 'failed'/.test(o.sql().text)).sql();
        assert.ok(failed.params.includes('The run could not be recorded.') && failed.text.includes("and status = 'running' and mail_state is null"), 'failed only while unmarked');
    });
    // The mark's answer lost but it landed (read back by id AND org): the mails go.
    await inRun(async () => {
        storeOf();
        mailOf();
        G.ops = [];
        const plain = runRows();
        G.rows = (op) => {
            if (op.kind === 'update' && op.table === 'export_runs' && op.given?.mailState === 'marked') throw new Error('TEST answer lost');
            if (op.kind === 'select' && op.table === 'export_runs' && Object.keys(op.fields || {}).join() === 'mailState') return [{ mailState: 'marked' }];
            return plain(op);
        };
        G.execute = settles();
        const r = await runNow();
        assert.equal(r.outcome, 'sent');
        assert.equal(G.ops.filter((o) => o.kind === 'fetch').length, 2);
    });
    // The guard refused the mark (the run is no longer running and unmarked): nothing sent.
    await inRun(async () => {
        storeOf();
        mailOf();
        G.ops = [];
        G.rows = runRows();
        G.execute = settles((text) => (/^select 1 \/ \(case when exists \(select 1 from export_runs/.test(text) ? GUARD() : false));
        const r = await runNow();
        assert.deepEqual([r.outcome, at((o) => o.kind === 'fetch')], ['failed', -1]);
    });
});

test('T5 the outcomes (§0.342; Jeff: "At most once", "Its recipients"): one of three sends unanswered — ok and partial, the unknown named, never sent again; all unanswered — failed, "may have been sent", its notice queued and sent ONCE; a refusal the service said is known not sent — RUN', async () => {
    await inRun(async () => {
        storeOf();
        mailOf((to) => (to === 'bo@acme-co.com' ? 503 : 200));
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        const r = await slotRun();
        assert.equal(r.outcome, 'partial');
        assert.equal(G.ops.filter((o) => o.kind === 'fetch').length, 3, 'each address once');
        const q = settleOp().sql();
        assert.ok(q.params.includes('ok') && q.params.includes('partial'));
        const recipients = JSON.parse(q.params.find((p) => typeof p === 'string' && p.startsWith('[')));
        assert.deepEqual(recipients.map((x) => [x.id, x.outcome]), [['usr_me', 'sent'], ['usr_ann', 'sent'], ['usr_bo', 'unknown']]);
        assert.ok(q.params.includes('Sent to Me Admin, Ann Admin. May have been sent to Bo Admin (no answer came back). Not sent again.'), JSON.stringify(q.params));
        assert.ok(!q.params.includes('queued'), 'partly sent is sent: no failure notice');
        assert.ok(q.text.includes("and status = 'running' and mail_state = 'marked'"), 'settled only from its own mark');
    });
    // All unanswered: failed, may have been sent; the notice queued in the settle, marked before it is sent, sent once.
    await inRun(async () => {
        storeOf();
        mailOf(() => new TypeError('fetch failed'));
        G.ops = [];
        const notice = { id: 'xr_x', name: 'Daily accounts · 2026-12-08 02:00 UTC', scheduleId: 's1', recipients: [{ id: 'usr_me' }, { id: 'usr_ann' }, { id: 'usr_bo' }], createdAt: '2026-12-08 03:00:00', errorMsg: 'May have been sent.', mailState: 'unknown', triggeredBy: 'export-job' };
        G.rows = runRows({ notices: [notice] });
        G.execute = settles();
        const r = await slotRun();
        assert.equal(r.outcome, 'failed');
        const q = settleOp().sql();
        assert.ok(q.params.includes('failed') && q.params.includes('unknown') && q.params.includes('queued'), JSON.stringify(q.params));
        const marks = G.ops.filter((o) => o.kind === 'update' && o.given?.noticeState === 'marked');
        assert.equal(marks.length, 1, 'marked once');
        const failedMails = G.ops.filter((o) => o.kind === 'fetch' && o.subject.startsWith('Export failed'));
        assert.equal(failedMails.length, 3, 'one notice to each recipient');
        assert.ok(G.ops.includes(marks[0]) && G.ops.indexOf(marks[0]) < G.ops.indexOf(failedMails[0]), 'marked before it is sent');
        G.ops = [];
        assert.equal(await E.sendRunNotices('org_a'), 0, 'the next tick: the mark is taken');
        assert.equal(at((o) => o.kind === 'fetch'), -1);
    });
    // A 4xx the service said: known not sent.
    await inRun(async () => {
        storeOf();
        mailOf(() => 422);
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        assert.equal((await slotRun()).outcome, 'failed');
        const q = settleOp().sql();
        assert.ok(q.params.includes('refused') && !q.params.includes('unknown'), JSON.stringify(q.params));
    });
    // No mail key: no call made — known not sent.
    await inRun(async () => {
        storeOf();
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        assert.equal((await slotRun()).outcome, 'failed');
        assert.ok(settleOp().sql().params.includes('refused'));
    });
    // The settle that fails: the org fails; the run stays marked, so the stale sweep says it may have been sent — final,
    // never sent again (the claim's setWhere takes only an unmarked row, ES-SQL2).
    await inRun(async () => {
        storeOf();
        mailOf();
        G.ops = [];
        G.rows = runRows();
        G.execute = settles((text) => /^with changed as \(update export_runs set status = \$/.test(text));
        await assert.rejects(slotRun(), /TEST statement down/);
        G.ops = [];
        G.rows = (op) => (op.table === 'export_runs' && op.kind === 'select' ? [{ id: 'xr_x', scheduleId: 's1', mailState: 'marked', attempts: 1, triggeredBy: 'export-job', createdAt: '2026-12-08 02:00:00', tooOld: false }] : []);
        G.execute = settles();
        assert.equal((await E.sweepStaleRuns('org_a')).swept, 1);
        const q = G.ops.find((o) => o.kind === 'execute').sql();
        assert.ok(q.params.includes('Did not finish — it may have been sent, so it is not sent again.') && q.params.includes('queued'), JSON.stringify(q.params));
        assert.ok(q.text.includes("mail_state = case when mail_state = 'marked' then 'unknown' else mail_state end"));
        assert.ok(q.text.includes("and status = 'running' and created_at < localtimestamp - interval '15 minutes'"));
    });
});

test('T6 THE CLAIM (§0.342 U1, U17): a slot\'s id is its hash — a second claim writes nothing and runs nothing; a pause or an edit between the read and the claim rolls it back (22012); a failed slot is claimed again only before its mark, under its tries; a Run now never writes a slot — RUN', async () => {
    await inRun(async () => {
        storeOf();
        mailOf();
        G.ops = [];
        G.rows = runRows({ claim: 'held' });
        G.execute = settles();
        assert.equal((await slotRun()).outcome, 'taken');
        assert.ok(!G.ops.some((o) => (o.kind === 'select' && o.opts) || o.kind === 'store' || o.kind === 'fetch'), 'nothing read, stored or sent');
        G.ops = [];
        G.rows = runRows({ claim: 'none' });
        await assert.rejects(slotRun(), /held by no run of this schedule/);
        assert.ok(G.ops.some((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given.action === 'export.failed'), 'said');
        G.ops = [];
        G.rows = runRows();
        G.execute = settles((text) => (/^select 1 \/ \(case when exists \(select 1 from export_schedules/.test(text) ? GUARD() : false));
        assert.equal((await slotRun()).outcome, 'changed');
        assert.ok(!G.ops.some((o) => (o.kind === 'select' && o.opts) || o.kind === 'store'));
        const r = await runNow();
        assert.deepEqual([r.outcome, r.refusal.status, r.refusal.code], ['changed', 409, 'stopped']);
        G.execute = settles((text) => /^select 1 \/ \(case when exists \(select 1 from export_schedules/.test(text));
        await assert.rejects(slotRun(), /TEST statement down/, 'any other failure of the claim fails the org');
    });
    await inRun(async () => {
        storeOf();
        mailOf();
        G.sql = true;
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        await slotRun();
        const slot = G.ops.find((o) => o.kind === 'insert' && o.table === 'export_runs');
        assert.deepEqual([slot.given.id, slot.given.triggeredBy, slot.given.attempts, slot.given.orgId, slot.given.scheduleId], [E.slotRunId('org_a', 's1', TODAY), 'export-job', 1, 'org_a', 's1']);
        const q = slot.sql();
        assert.ok(q.text.includes('on conflict ("id") do update set'), q.text);
        assert.match(q.text.replace(/\s+/g, ' '), / where "export_runs"\."status" = 'failed' and "export_runs"\."org_id" = \$\d+ and "export_runs"\."triggered_by" = \$\d+ and "export_runs"\."schedule_id" = \$\d+ and "export_runs"\."slot_at" = \$\d+::timestamp and "export_runs"\."mail_state" is null and coalesce\("export_runs"\."attempts", 0\) < 3 returning /);
        const guard = G.ops.find((o) => o.kind === 'execute' && /export_schedules/.test(o.sql().text)).sql();
        assert.match(guard.text.replace(/\s+/g, ' '), /^select 1 \/ \(case when exists \(select 1 from export_schedules where id = \$1 and org_id = \$2 and enabled and destination = 'email' and active_since < \$3::timestamp and failure_kind is distinct from 'maker'\) then 1 else 0 end\) as still_due$/);
        G.ops = [];
        await runNow();
        const now = G.ops.find((o) => o.kind === 'insert' && o.table === 'export_runs');
        assert.deepEqual([now.given.id, now.given.triggeredBy, now.given.slotAt, now.given.attempts], [RUN_ID, 'user_me', null, null], 'a Run now never counts as the slot');
        assert.ok(now.sql().text.includes('on conflict ("id") do nothing'));
    });
    await inRun(async () => {
        G.ops = [];
        G.rows = runRows();
        for (const runId of ['xr_0123456789abcdef01234567', 'run_x', null, 'RUN_00000000-0000-4000-8000-000000000001']) {
            const r = await runNow({ runId });
            assert.deepEqual([r.outcome, r.refusal.status, r.refusal.field], ['refused', 400, 'runId'], String(runId));
        }
        assert.ok(!G.ops.some((o) => o.kind === 'insert'), 'nothing written');
        G.rows = runRows({ claim: 'held' });
        let r = await runNow();
        assert.deepEqual([r.refusal.status, r.refusal.code], [409, 'idInUse'], 'this org holds it: an earlier press that landed');
        G.rows = runRows({ claim: 'none' });
        r = await runNow();
        assert.deepEqual([r.refusal.status, r.refusal.code], [409, undefined], 'held by another org: no "earlier press" said');
    });
});

test('T7 "It stops" (§0.342 U5; Jeff: "It stops"): a maker no longer an active Admin stops the schedule — one statement whose audit row is written only when the stop is new; nothing claimed, no mail; once stopped, nothing runs, even with the maker an Admin again, until a save; a Run now says so — RUN', async () => {
    await inRun(async () => {
        G.sql = true;
        G.ops = [];
        G.rows = runRows({ roster: [{ ...ME, role: 'User' }, ANN, BO] });
        G.execute = settles();
        assert.equal((await slotRun()).outcome, 'stopped');
        const stops = G.ops.filter((o) => o.kind === 'execute' && /update export_schedules set status = 'failing'/.test(o.sql().text));
        assert.equal(stops.length, 1);
        const q = stops[0].sql();
        const text = q.text.replace(/\s+/g, ' ');
        assert.ok(q.params.includes('maker') && q.params.includes('Stopped: Me Admin, who made it, is no longer an Admin — it runs again once an Admin saves it.'), JSON.stringify(q.params));
        assert.ok(/and \(failure_kind is distinct from \$\d+ or last_error is distinct from \$\d+\)/.test(text), 'a stop that stands writes nothing: ' + text);
        assert.ok(/and \(failure_kind is distinct from 'maker' or \$\d+ = 'maker'\)/.test(text));
        assert.ok(text.includes('from changed'), 'its audit row only for a row the stop changed');
        assert.ok(!G.ops.some((o) => o.kind === 'insert' && o.table === 'export_runs'), 'nothing claimed');
        assert.ok(!G.ops.some((o) => o.kind === 'fetch'), 'no mail (Q5)');
        G.ops = [];
        const r = await runNow({ by: 'user_ann', byName: 'Ann Admin' });
        assert.deepEqual([r.outcome, r.refusal.status, r.refusal.code], ['stopped', 409, 'stopped']);
        assert.match(r.refusal.error, /Me Admin, who made it, is no longer an Admin\. Save it to take it over, then run it\./);
        assert.ok(!G.ops.some((o) => o.kind === 'execute' || o.kind === 'insert'), 'a Run now writes no stop');
        G.ops = [];
        G.rows = runRows({ schedule: { ...SCH, failureKind: 'maker', lastError: 'Stopped: Me Admin, who made it, is no longer an Admin — it runs again once an Admin saves it.' } });
        assert.equal((await slotRun()).outcome, 'stopped');
        assert.deepEqual(G.ops.map((o) => [o.kind, o.table]), [['select', 'export_schedules']], 'no roster read, no claim, no write');
        G.ops = [];
        G.rows = runRows({ roster: [ME, { ...ANN, active: false }, { ...BO, role: 'User' }], schedule: { ...SCH, recipientIds: ['usr_ann', 'usr_bo', 'usr_gone'] } });
        assert.equal((await slotRun()).outcome, 'noRecipients');
        const none = G.ops.find((o) => o.kind === 'execute').sql();
        assert.ok(none.params.includes('recipients') && none.params.includes('Stopped: no Admin it emails can be reached — Ann Admin (deactivated); Bo Admin (not an Admin); A member no longer here (not a member of this workspace). Pick an Admin to email.'), JSON.stringify(none.params));
    });
});

test('T9 a read that fails (§0.342; state §0.292): the roster, the scope\'s table, the person tables, the erasures — the run fails, never a file with no one left out; a slot with tries left is tried again; a file that cannot be stored sends nothing — RUN', async () => {
    await inRun(async () => {
        storeOf();
        mailOf();
        G.ops = [];
        G.rows = runRows({ throwOn: (op) => op.table === 'users' && !op.opts });
        G.execute = settles();
        await assert.rejects(slotRun(), /TEST select users down/);
        assert.ok(!G.ops.some((o) => o.kind === 'insert'), 'the roster unread: nothing claimed');
        for (const [scope, table] of [['accounts', 'accounts'], ['contacts', 'contacts'], ['contacts', 'dsr_queue'], ['leads', 'users']]) {
            G.ops = [];
            G.rows = runRows({ schedule: { ...SCH, scope }, throwOn: (op) => !!op.opts && op.table === table });
            let r = await slotRun();
            assert.deepEqual([r.outcome, r.words], ['retrying', 'The records could not be read.'], `${scope}: ${table}`);
            assert.ok(!G.ops.some((o) => o.kind === 'store' || o.kind === 'fetch'), `${scope}: ${table} — nothing stored or sent`);
            r = await runNow();
            assert.deepEqual([r.outcome, r.words], ['failed', 'The records could not be read.'], `${scope}: ${table} — a Run now is final`);
        }
        storeOf({ failOn: 'PutObjectCommand' });
        G.ops = [];
        G.rows = runRows();
        const r = await runNow();
        assert.deepEqual([r.outcome, r.words, at((o) => o.kind === 'fetch')], ['failed', 'The file could not be stored.', -1]);
    });
});

test('T10 "7 days" (§0.342; Jeff: "7 days"): this org\'s files past 7 days on the database\'s clock, oldest first, at most 25 a pass, each removed first, then the keys cleared by id AND org in one statement with its record; a file that will not go keeps its key, said once a UTC day, and the org fails — RUN', async () => {
    const old = [{ id: 'xr_000000000000000000000001', name: 'Daily accounts · 2026-11-20 02:00 UTC', format: 'CSV' }, { id: 'xr_000000000000000000000002', name: 'Daily accounts · 2026-11-21 02:00 UTC', format: 'JSON' }]
        .map((r) => ({ ...r, objectKey: `exports/org_a/${r.id}.${r.format.toLowerCase()}` }));
    await inRun(async () => {
        const objects = storeOf();
        for (const r of old) objects.set(r.objectKey, 'x');
        G.sql = true;
        G.ops = [];
        G.rows = (op) => (op.table === 'export_runs' && op.kind === 'select' ? old : []);
        G.execute = settles();
        assert.deepEqual(await E.sweepExportFiles('org_a', { today: '2026-12-08' }), { expired: 2, kept: 0, deferred: false });
        assert.equal(objects.size, 0);
        const read = G.ops.find((o) => o.kind === 'select' && o.table === 'export_runs').sql();
        assert.match(read.text, /^select "id", "name", "format", "object_key" from "export_runs" where \("export_runs"\."org_id" = \$1 and "export_runs"\."object_key" is not null and "export_runs"\."status" <> 'running' and "export_runs"\."created_at" < localtimestamp - interval '7 days'\) order by "export_runs"\."created_at" asc limit \$2$/);
        assert.deepEqual(read.params, ['org_a', 25]);
        const q = G.ops.find((o) => o.kind === 'execute').sql();
        const text = q.text.replace(/\s+/g, ' ');
        assert.ok(text.startsWith('with changed as (update export_runs set object_key = null where id in ($1, $2) and org_id = $3 and object_key is not null returning id, name)'), text);
        assert.ok(text.includes("'export.files_expired'"));
        assert.ok(q.params.includes('2 export files older than 7 days deleted — Daily accounts · 2026-11-20 02:00 UTC and Daily accounts · 2026-11-21 02:00 UTC'), JSON.stringify(q.params));
        assert.ok(at((o) => o.kind === 'store' && o.table === 'DeleteObjectCommand') < at((o) => o.kind === 'execute'), 'removed first');
    });
    await inRun(async () => {
        const objects = storeOf({ keep: true });
        for (const r of old) objects.set(r.objectKey, 'x');
        for (const [last, said] of [[null, 1], ['2026-12-07 23:59:59', 1], ['2026-12-08 00:00:01', 0]]) {
            G.ops = [];
            G.rows = (op) => (op.table === 'export_runs' && op.kind === 'select' ? old : op.table === 'audit_log' && op.kind === 'select' ? (last ? [{ at: last }] : []) : []);
            G.execute = settles();
            assert.deepEqual(await E.sweepExportFiles('org_a', { today: '2026-12-08' }), { expired: 0, kept: 2, deferred: false });
            assert.equal(at((o) => o.kind === 'execute'), -1, 'no key cleared');
            const rows = G.ops.filter((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given.action === 'export.retention_failed');
            assert.equal(rows.length, said, String(last));
            if (said) assert.equal(rows[0].given.detail, '2 export files older than 7 days would not be removed this run — kept, and tried again on every run');
        }
        G.ops = [];
        G.rows = (op) => (op.table === 'export_runs' && op.kind === 'select' && Object.keys(op.fields || {}).includes('objectKey') ? old : []);
        const { failure, counts } = await X.exportOrg('org_a', { now: new Date(NOW) });
        assert.ok(failure && /retention/.test(failure.message), 'the org fails');
        assert.deepEqual([counts.expired, counts.kept], [0, 2]);
    });
    G.ops = [];
    assert.deepEqual(await E.sweepExportFiles('org_a', { left: () => 2 * B.DB_STEP_MS - 1 }), { expired: 0, kept: 0, deferred: true });
    assert.equal(G.ops.length, 0, 'too little time: nothing read');
});

test('T11 an export\'s file is kept under exports/<org>/<run>.<ext> alone — never a document\'s key shape, never a backup\'s; every head, delete and link re-checks the stored key', async () => {
    const KEY_SHAPE = /^[^/]+\/[^/]+\/v\d+\/[A-Za-z0-9._-]+$/;   // documents.mjs's
    assert.ok(src('netlify/functions/documents.mjs').includes('const KEY_SHAPE = /^[^/]+\\/[^/]+\\/v\\d+\\/[A-Za-z0-9._-]+$/;'), 'the documents\' shape, as read here');
    for (const [id, f] of [[RUN_ID, 'CSV'], ['xr_0123456789abcdef01234567', 'JSON']]) {
        const key = S.exportKeyOf('org_a', id, f);
        assert.equal(key, `exports/org_a/${id}.${f.toLowerCase()}`);
        assert.ok(!KEY_SHAPE.test(key) && !key.startsWith('backups/'));
    }
    for (const [o, id, f] of [['org/a', RUN_ID, 'CSV'], ['org_a', 'bk_0123456789abcdef01234567', 'CSV'], ['org_a', '../x', 'CSV'], ['org_a', RUN_ID, 'csv'], ['org_a', RUN_ID, 'XLSX'], ['', RUN_ID, 'CSV']]) {
        assert.throws(() => S.exportKeyOf(o, id, f), /_backupStore\.exportKeyOf/, `${o} ${id} ${f}`);
    }
    storeOf();
    try {
        const mine = S.exportKeyOf('org_a', RUN_ID, 'CSV');
        for (const stored of [`exports/org_b/${RUN_ID}.csv`, `org_a/${RUN_ID}/v1/x.csv`, mine.replace('.csv', '.json'), null]) {
            await assert.rejects(S.exportLink('org_a', RUN_ID, 'CSV', stored, 'x.csv'), /not this export's/, String(stored));
            await assert.rejects(S.exportHead('org_a', RUN_ID, 'CSV', stored), /not this export's/);
            await assert.rejects(S.exportRemove('org_a', RUN_ID, 'CSV', stored), /not this export's/);
        }
        for (const name of ['x.txt', '../x.csv', 'a b.csv', '']) await assert.rejects(S.exportLink('org_a', RUN_ID, 'CSV', mine, name), /not a file name/);
        S.backupStoreSeam.sign = async (_c, cmd, opts) => `https://store.test/${cmd.input.Key}?ttl=${opts.expiresIn}&d=${encodeURIComponent(cmd.input.ResponseContentDisposition)}`;
        assert.equal(await S.exportLink('org_a', RUN_ID, 'CSV', mine, 'accounts-export-2026-12-08.csv'), `https://store.test/${mine}?ttl=300&d=${encodeURIComponent('attachment; filename="accounts-export-2026-12-08.csv"')}`);
    } finally { S.backupStoreSeam.client = null; S.backupStoreSeam.sign = null; }
});

test("ES-SQL1 THE GUARD: every statement of a scheduled run, a Run now, the sweeps, the notices and a stop — read as drizzle's SQL — is held to the org it runs; every row it stores that org's", async () => {
    const gaps = [];
    let read = 0;
    const check = () => {
        for (const o of G.ops.filter((x) => x.sql)) {
            const q = o.sql();
            if (/^set local statement_timeout = \d+$/.test(q.text)) continue;   // readOrgRows' lead: a SET, no rows
            read++;
            for (const g of orgGaps(q.text, q.params, TENANTS, 'org_a')) gaps.push(`${o.kind} ${o.table}: ${g} — ${q.text.slice(0, 160)}`);
            if (o.kind === 'insert' && TENANTS.has(o.table) && [].concat(o.given || []).some((x) => x?.orgId !== 'org_a')) gaps.push(`${o.table} (stored)`);
        }
    };
    await inRun(async () => {
        storeOf();
        mailOf((to) => (to === 'bo@acme-co.com' ? new TypeError('fetch failed') : 200));
        G.sql = true;
        const notice = { id: 'xr_x', name: 'Daily accounts', scheduleId: 's1', recipients: [{ id: 'usr_ann' }], createdAt: '2026-12-08 03:00:00', errorMsg: 'x', mailState: 'unknown', triggeredBy: 'export-job' };
        for (const [what, go, rows] of [
            ['a slot', () => slotRun(), runRows({ schedule: { ...SCH, scope: 'contacts' } })],
            ['a Run now', () => runNow(), runRows()],
            ['a failed read', () => slotRun(), runRows({ throwOn: (op) => !!op.opts && op.table === 'accounts' })],
            ['a stop', () => slotRun(), runRows({ roster: [{ ...ME, active: false }] })],
            ['the notices', () => E.sendRunNotices('org_a'), runRows({ notices: [notice] })],
            ['the stale sweep', () => E.sweepStaleRuns('org_a'), (op) => (op.table === 'export_runs' && op.kind === 'select' ? [{ id: 'xr_x', scheduleId: 's1', mailState: null, attempts: 3, triggeredBy: 'export-job', createdAt: '2026-12-08 02:00:00', tooOld: false }] : [])],
            ['the stranded', () => E.finalizeStrandedRuns('org_a', { now: new Date(NOW) }), () => []],
            ['retention', () => E.sweepExportFiles('org_a'), (op) => (op.table === 'export_runs' && op.kind === 'select' ? [{ id: 'xr_000000000000000000000001', name: 'n', format: 'CSV', objectKey: 'exports/org_a/xr_000000000000000000000001.csv' }] : [])],
        ]) {
            G.ops = [];
            G.rows = rows;
            G.execute = what === 'the stranded'
                ? (op) => (/^select r\.id/.test(op.sql().text) ? [{ id: 'xr_y', slot_at: '2026-12-01 02:00:00', schedule_id: null }] : settles()(op))
                : settles();
            await go();
            assert.ok(G.ops.some((o) => o.sql), what);
            check();
        }
    });
    assert.deepEqual(gaps, [], "REGRESSION: a statement of the export run not held to the org it runs");
    assert.ok(read >= 45, `the statements read (${read}) — 45 measured, §0.342`);
});

// ── ES-E1 the endpoints, pinned (§0.342 design §7, red tests step 6) ─────────────────────────────────────────────────────
// Comments are taken out first: a comment naming a call is no call.
const code = (p) => src(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const between = (s, from, to) => { const a = s.indexOf(from); const b = s.indexOf(to, a + 1); assert.ok(a >= 0 && b > a, `no "${from}" … "${to}"`); return s.slice(a, b); };
test("ES-E1 export-schedules.mjs (§0.342 §7.1): no sanitize — a save writes only what it names; the PUT's .set( names no stamp column but through failureClears; every refusal before its write; the create's maker the caller", () => {
    const s = code('netlify/functions/export-schedules.mjs');
    assert.ok(!/\bsanitize\b/.test(s), 'REGRESSION: a sanitize builder is back — a partial PUT wiped every column it left out');
    const put = between(s, "event.httpMethod === 'PUT'", "event.httpMethod === 'DELETE'");
    const set = between(put, '.set(', '.where(');
    for (const stamp of ['status', 'lastError', 'failureKind', 'lastRunAt', 'lastSlotAt', 'lastSize', 'retrying', 'createdBy', 'cadence'])
        assert.ok(!new RegExp(`\\b${stamp}\\s*:`).test(set), `REGRESSION: the PUT's .set( names "${stamp}" — a stamp is the runs' (U38)`);
    assert.ok(set.includes('...values') && set.includes('...failureClears(clears)'), "the PUT writes the decided values and the clears' CASEs alone");
    const clears = between(s, 'function failureClears(', 'function savedWords(');
    assert.ok(clears.includes('case when') && clears.includes('${exportSchedules.failureKind} in ('), 'a clear reads the kind at write time');
    // Every refusal of a write before its write.
    const post = between(s, "if (event.httpMethod === 'POST') {", "event.httpMethod === 'PUT'");
    for (const [name, body, write] of [['POST', post, '.insert(exportSchedules)'], ['PUT', put, 'db.update(exportSchedules)']]) {
        const w = body.indexOf(write);
        assert.ok(w > 0, `${name}: its write`);
        for (const refusal of ['refusedAs(NOT_AN_OBJECT)', 'if (decided.refusal) return refusedAs(decided.refusal);', 'scheduleSaveDecided(', 'rosterFor('])
            assert.ok(body.includes(refusal) && body.indexOf(refusal) < w, `REGRESSION: ${name}'s "${refusal}" after its write`);
    }
    assert.ok(post.includes('createdBy: userId') && !/createdBy:\s*(data|body)\./.test(s), "the maker is the caller's, never a body's");
    const read = between(put, 'db.select().from(exportSchedules)', '.limit(1)');
    const write = between(put, 'db.update(exportSchedules)', '.returning(');
    assert.ok(read.includes('eq(exportSchedules.orgId, orgId)') && write.includes('eq(exportSchedules.orgId, orgId)'), "REGRESSION: the PUT's read or its write is not held to the org");
    assert.ok(write.includes('eq(exportSchedules.createdBy, existing.createdBy)'), 'a takeover lands only over the maker it read');
    // A Run now names its id and run id alone, refused before the run.
    const runNow = between(s, "event.queryStringParameters?.run === '1'", "if (event.httpMethod === 'POST') {");
    assert.ok(runNow.includes("k !== 'id' && k !== 'runId'") && runNow.indexOf("k !== 'id' && k !== 'runId'") < runNow.indexOf('runScheduleExport('), 'a Run now naming more is refused before it runs');
});

test("ES-E2 the roster read is held by the org (§0.342 §7.1): one select of users, users.orgId first in its WHERE; it throws (no catch around it in a save)", () => {
    const r = between(code('netlify/functions/_exportRun.mjs'), 'export async function rosterFor(', 'const stoppedWords');
    assert.ok(r.includes('.from(users).where(and(eq(users.orgId, orgId),'), "REGRESSION: the roster read is not held to the caller's org");
    assert.ok(!r.includes('catch'), 'the roster read throws (§0.292)');
    const s = code('netlify/functions/export-schedules.mjs');
    for (const m of s.matchAll(/await rosterFor\(/g)) {
        const line = s.slice(s.lastIndexOf('\n', m.index), s.indexOf('\n', m.index));
        assert.ok(!/try\s*\{/.test(line), 'a save\'s roster read is never caught to an empty roster');
    }
});

test("ES-E3 a record before a file leaves (§0.342 U7, §7.2): the ad-hoc run's audit before download:, the Download's before exportLink(, a scheduled run's mark (its audit row) before sendEmail(", () => {
    const r = code('netlify/functions/export-runs.mjs');
    const post = r.slice(r.indexOf("event.httpMethod === 'POST'"));
    const a = post.indexOf("action: 'export.run'");
    assert.ok(a > 0 && a < post.indexOf('download: {'), "REGRESSION: the ad-hoc file is handed over before its record");
    assert.ok(post.includes('await recordAuditAs(') && post.indexOf('await recordAuditAs(') < post.indexOf('download: {') && post.includes('return answer(500, { error: NOT_RECORDED })'), 'a record not written hands over nothing');
    const link = between(r, 'params.link', 'const rows = await runsOut(');
    const d = link.indexOf("action: 'export.downloaded'");
    assert.ok(d > 0 && d < link.indexOf('exportLink('), "REGRESSION: a Download's link before its record");
    assert.ok(!/try\s*\{\s*await recordAuditAs\(orgId, userId, \{\s*action: 'export.downloaded'/.test(link), "the Download's record throws (a 500, no link)");
    const run = between(code('netlify/functions/_exportRun.mjs'), 'export async function runScheduleExport(', 'async function claimSlot(');
    const mark = run.indexOf('const marked = await markRun(ctx, file);');
    assert.ok(mark > 0 && run.includes('if (!marked) { await removeBounded(ctx); return settleFailed(ctx, \'record\', null); }'), 'a mark not written removes the file and mails no one');
    assert.ok(run.includes('sendEmail(') && mark < run.indexOf('sendEmail('), "REGRESSION: a scheduled run mails before its record");
    const markFn = between(code('netlify/functions/_exportRun.mjs'), 'async function markRun(', 'async function removeBounded(');
    assert.ok(markFn.includes('auditValues('), "the mark writes its audit row in its own batch");
});

// Found by tests/integration/export-schedules.itest.mjs X2b (§0.342's build): the stranded sweep compared the due slot's
// toISOString ("…21:00:00.000Z") with the database's slot as instantOfText reads it ("…21:00:00Z") — as text they never
// match, so every slot that failed before its record was made final at the next pass and never tried again. An instant
// is compared by its time, never its text.
test('ES-ST1 the stranded sweep compares the slot as an instant: a slot still due is never made final as "next time has come"', async () => {
    const { instantOfText } = await import('../src/utils/backupRestore.js');
    assert.notEqual(new Date('2026-12-08T21:00:00Z').toISOString(), instantOfText('2026-12-08 21:00:00'), 'the two texts differ — why the text compare was wrong');
    const fn = between(code('netlify/functions/_exportRun.mjs'), 'export async function finalizeStrandedRuns(', '\n}\n');
    assert.ok(fn.includes('due.getTime() !== Date.parse(slotIso)'), 'REGRESSION: the slot compared as text');
    assert.ok(!/toISOString\(\)\s*[!=]==/.test(fn) && !/[!=]==\s*[\w.]*toISOString\(\)/.test(fn));
});

// ══ §0.342's review (five lenses, two skeptics a finding) and the harness drafts' uncaught lines ═══════════════════════
// Each fixed red first, or pinned where the code was right and nothing held it.

test('ES-R1 a stale run older than a day is made final and gets no notice — never queued later by the stranded sweep, never claimed again (review #1, #18; Jeff: "Accept all" (4))', async () => {
    await inRun(async () => {
        const stale = (over) => [{ id: 'xr_x', scheduleId: 's1', mailState: null, attempts: 1, triggeredBy: 'export-job', createdAt: '2026-12-06 02:00:00', tooOld: true, ...over }];
        G.ops = [];
        G.rows = (op) => (op.table === 'export_runs' && op.kind === 'select' ? stale() : []);
        G.execute = settles();
        assert.equal((await E.sweepStaleRuns('org_a')).swept, 1);
        let q = G.ops.find((o) => o.kind === 'execute').sql();
        let text = q.text.replace(/\s+/g, ' ');
        assert.ok(text.includes('attempts = 3,'), 'made final: counted as the slot, never claimed or stranded again — ' + text);
        assert.ok(!q.params.includes('queued'), 'no notice');
        assert.ok(q.params.some((p) => String(p).includes('too old to notify — no failure notice sent')), JSON.stringify(q.params));
        assert.ok(!q.params.some((p) => String(p).includes('tried again')), 'never said as tried again');
        // A day old or less with a try left: tried again, its attempts as they are.
        G.ops = [];
        G.rows = (op) => (op.table === 'export_runs' && op.kind === 'select' ? stale({ tooOld: false }) : []);
        await E.sweepStaleRuns('org_a');
        q = G.ops.find((o) => o.kind === 'execute').sql();
        text = q.text.replace(/\s+/g, ' ');
        assert.ok(text.includes('attempts = attempts,') && !q.params.includes('queued'), text);
        // Final and recent: queued. A marked one too old: 'unknown', no notice, its attempts kept.
        G.ops = [];
        G.rows = (op) => (op.table === 'export_runs' && op.kind === 'select' ? stale({ tooOld: false, attempts: 3 }) : []);
        await E.sweepStaleRuns('org_a');
        assert.ok(G.ops.find((o) => o.kind === 'execute').sql().params.includes('queued'));
        G.ops = [];
        G.rows = (op) => (op.table === 'export_runs' && op.kind === 'select' ? stale({ mailState: 'marked' }) : []);
        await E.sweepStaleRuns('org_a');
        q = G.ops.find((o) => o.kind === 'execute').sql();
        assert.ok(q.text.replace(/\s+/g, ' ').includes('attempts = attempts,') && !q.params.includes('queued'));
    });
});

test('ES-R2 a slot whose cadence cannot be read stops its enabled Email schedule once, in words (U6(3)); a paused or not-Email one is left (review #2, #5)', async () => {
    await inRun(async () => {
        storeOf();
        mailOf();
        const bad = { ...SCH, frequency: 'Weekly', weekday: null, cadence: 'Weekly · ? 02:00 UTC' };
        G.ops = [];
        G.rows = runRows({ schedule: bad });
        G.execute = settles();
        assert.equal((await slotRun({ slot: new Date(NaN) })).outcome, 'setup');
        const stops = G.ops.filter((o) => o.kind === 'execute' && /update export_schedules set status = 'failing'/.test(o.sql().text));
        assert.equal(stops.length, 1, 'one stop');
        assert.ok(stops[0].sql().params.includes('setup') && stops[0].sql().params.some((p) => /^Stopped: .+/.test(String(p))), JSON.stringify(stops[0].sql().params));
        assert.ok(!G.ops.some((o) => o.kind === 'insert' || o.kind === 'store' || o.kind === 'fetch'), 'nothing claimed, stored or sent');
        for (const over of [{ enabled: false }, { destination: 'download' }]) {
            G.ops = [];
            G.rows = runRows({ schedule: { ...bad, ...over } });
            assert.equal((await slotRun({ slot: new Date(NaN) })).outcome, 'changed', JSON.stringify(over));
            assert.ok(!G.ops.some((o) => o.kind === 'execute' || o.kind === 'insert'), `${JSON.stringify(over)}: nothing written`);
        }
    });
});

test('ES-R3 a slot claimed again writes its key, format and scope anew — a key retention cleared never fails every later try; its attempts counted up (review #3)', async () => {
    await inRun(async () => {
        storeOf();
        mailOf();
        G.sql = true;
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        await slotRun();
        const text = G.ops.find((o) => o.kind === 'insert' && o.table === 'export_runs').sql().text.replace(/\s+/g, ' ');
        const set = text.slice(text.indexOf('do update set'));
        for (const x of ['"object_key" = excluded.object_key', '"format" = excluded.format', '"scope" = excluded.scope', '"attempts" = coalesce("export_runs"."attempts", 0) + 1'])
            assert.ok(set.includes(x), `${x} — ${set}`);
    });
});

test('ES-R4 the cross read: a schedule stopped for its recipients or its setup is visited after every runnable one and every stale row (U13; review #4, #17)', async () => {
    const v = await visit([
        sched('org_a', 's_stop', { failure_kind: 'recipients', last_slot: '2026-11-01 02:00:00' }),
        sched('org_a', 's_run', { frequency: 'Daily' }),
        sched('org_b', 's_b', { time_utc: '02:30' }),
        sched('org_c', 's_c', { failure_kind: 'setup' }),
    ]);
    assert.deepEqual(v.map((o) => o.orgId), ['org_a', 'org_b', 'org_c'], 'an org whose only due schedule is stopped comes after the runnable ones');
    assert.deepEqual(v[0].due.map((d) => d.scheduleId), ['s_run', 's_stop'], 'inside an org: the runnable first');
    assert.deepEqual(Object.keys(v[0].due[0]).sort(), ['scheduleId', 'slot'], 'an entry is its schedule and slot alone');
    const pending = await visit([sched('org_c', 's_c', { failure_kind: 'recipients' }), flags('org_p', { pending: true })]);
    assert.deepEqual(pending.map((o) => o.orgId), ['org_p', 'org_c'], 'a stale row or a queued notice before a stop');
    const q = src('netlify/functions/export-schedule-runs.mjs');
    assert.ok(q.includes("s.active_since::text as active_since, s.failure_kind,"), 'the cross read reads the stop\'s kind — a flag, no record');
});

test('ES-R5 a slot\'s last try is final: its notice queued, never "tried again" (review #16)', async () => {
    await inRun(async () => {
        storeOf({ failOn: 'PutObjectCommand' });
        mailOf();
        G.ops = [];
        G.rows = runRows({ attempts: 3 });
        G.execute = settles();
        const r = await slotRun();
        assert.deepEqual([r.outcome, r.words], ['failed', 'The file could not be stored.']);
        const fail = G.ops.find((o) => o.kind === 'execute' && /update export_runs set status = 'failed'/.test(o.sql().text)).sql();
        assert.ok(fail.params.includes('queued') && !fail.params.some((p) => String(p).includes('tried again')), JSON.stringify(fail.params));
        G.ops = [];
        G.rows = runRows({ attempts: 2 });
        assert.equal((await slotRun()).outcome, 'retrying', 'a try left: tried again');
    });
});

test('ES-R6 "Skip the presser": a Run now whose only standing recipient pressed it fails with no mail to them; the schedule\'s others are told (review #20)', async () => {
    await inRun(async () => {
        storeOf({ failOn: 'PutObjectCommand' });
        mailOf();
        const notice = () => ({ id: RUN_ID, name: 'Daily accounts · Run now', scheduleId: 's1', recipients: [], createdAt: '2026-12-08 03:00:00', errorMsg: 'The file could not be stored.', mailState: null, triggeredBy: 'user_me' });
        G.ops = [];
        G.rows = runRows({ schedule: { ...SCH, recipientIds: ['usr_me'] }, notices: [notice()] });
        G.execute = settles();
        assert.equal((await runNow()).outcome, 'failed');
        assert.ok(!G.ops.some((o) => o.kind === 'fetch'), 'the presser is never mailed: ' + JSON.stringify(G.ops.filter((o) => o.kind === 'fetch')));
        // The same notice on a schedule that also emails Ann: Ann told, the presser still not.
        G.ops = [];
        G.rows = runRows({ schedule: { ...SCH, recipientIds: ['usr_me', 'usr_ann'] }, notices: [notice()] });
        await E.sendRunNotices('org_a', { ids: [RUN_ID] });
        assert.deepEqual(G.ops.filter((o) => o.kind === 'fetch').map((o) => o.to), ['ann@acme-co.com']);
    });
});

test('ES-R7 the schedule\'s stamp, pinned (U5, U8): a \'maker\' stop never cleared by a settle; never over a newer run; only with its run\'s row changed (the split finding)', async () => {
    await inRun(async () => {
        storeOf();
        mailOf();
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        await slotRun();
        const text = settleOp().sql().text.replace(/\s+/g, ' ');
        for (const x of ["status = case when failure_kind = 'maker' then status else", "failure_kind = case when failure_kind = 'maker' then failure_kind else",
            "last_error = case when failure_kind = 'maker' then last_error else", 'and exists (select 1 from changed)'])
            assert.ok(text.includes(x), `${x} — ${text}`);
        assert.match(text, /and \(last_run_at is null or last_run_at <= \$\d+::timestamp\)/);
    });
});

test('ES-R8 a slot is run only while it is the one due and after the save (the run\'s own checks, not the job\'s alone)', async () => {
    await inRun(async () => {
        storeOf();
        mailOf();
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        assert.equal((await slotRun({ slot: new Date(TODAY.getTime() - 86_400_000) })).outcome, 'changed', 'yesterday\'s slot: not the one due');
        G.rows = runRows({ schedule: { ...SCH, activeSince: '2026-12-08 02:00:00' } });
        assert.equal((await slotRun()).outcome, 'changed', 'a slot AT active_since: not after the save');
        G.rows = runRows({ schedule: { ...SCH, lastSlotAt: '2026-12-08 02:00:00' } });
        assert.equal((await slotRun()).outcome, 'changed', 'counted already');
        assert.ok(!G.ops.some((o) => o.kind === 'insert' || o.kind === 'store' || o.kind === 'fetch'), 'nothing claimed');
    });
});

test('ES-R9 the time (U11): nothing leaves the app when the mark would not fit — the file removed, the try failed; a mail the time does not reach is not tried; a run\'s worst case counts its put', async () => {
    assert.equal(E.exportRunMs(7_000) - E.exportRunMs(0), 7_000, 'the put counted in the worst case');
    await inRun(async () => {
        storeOf();
        mailOf();
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        const deadline = E.exportRunMs(6_000);
        const put = () => G.ops.some((o) => o.kind === 'store' && o.table === 'PutObjectCommand');
        const lines = [], was = console.error; console.error = (...a) => lines.push(a.join(' '));
        let r;
        try { r = await slotRun({ deadline, putTimeoutMs: 6_000, clock: () => (put() ? deadline - 2 * S.STORE_TIMEOUT_MS : 0) }); } finally { console.error = was; }
        assert.equal(r.outcome, 'retrying');
        assert.ok(lines.some((l) => /^export: org org_a: run \S+ failed \(deadline\)/.test(l)), `REGRESSION: a run out of time says no why in the log (§0.449): ${lines}`);
        assert.ok(!G.ops.some((o) => o.kind === 'fetch') && G.ops.some((o) => o.kind === 'store' && o.table === 'DeleteObjectCommand'), 'nothing sent, the file removed');
        assert.ok(!G.ops.some((o) => o.kind === 'update' && o.given?.mailState === 'marked'), 'never marked');
        // Marked, then no time for a mail: none tried.
        G.ops = [];
        const marked = () => G.ops.some((o) => o.kind === 'update' && o.given?.mailState === 'marked');
        r = await slotRun({ deadline, putTimeoutMs: 6_000, clock: () => (marked() ? deadline - 1 : 0) });
        assert.ok(marked(), 'marked');
        assert.ok(!G.ops.some((o) => o.kind === 'fetch'), 'no mail tried past the time');
    });
});

test('ES-R10 a notice is marked from queued alone — sent once', async () => {
    await inRun(async () => {
        mailOf();
        G.sql = true;
        G.ops = [];
        G.rows = runRows({ notices: [{ id: 'xr_n', name: 'n', scheduleId: 's1', recipients: [{ id: 'usr_ann' }], createdAt: '2026-12-08 03:00:00', errorMsg: 'x', mailState: null, triggeredBy: 'export-job' }] });
        await E.sendRunNotices('org_a');
        const mark = G.ops.find((o) => o.kind === 'update' && o.table === 'export_runs').sql().text;
        assert.match(mark, /where \("export_runs"\."id" = \$\d+ and "export_runs"\."org_id" = \$\d+ and "export_runs"\."notice_state" = \$\d+\)/);
        assert.ok(G.ops.find((o) => o.kind === 'update' && o.table === 'export_runs').sql().params.includes('queued'));
    });
});

test('ES-R11 lines nothing held, pinned (§0.342 harness drafts): an erasure since the run refuses its link, accounts excepted; the Download\'s record awaited; active_since set on a create and on a save that turns it on; the export read\'s own statement timeout', () => {
    const r = code('netlify/functions/export-runs.mjs');
    const link = between(r, "if (params.id && params.link === '1') {", 'const url = await exportLink(');
    assert.ok(link.includes("erased: sql`(export_runs.scope <> ${'accounts'} and exists (select 1 from dsr_queue d where d.org_id = ${orgId}"), 'S1: by this org\'s erasures, an accounts file excepted');
    assert.ok(link.includes("and d.type = 'erasure' and d.status = 'completed' and (d.completed_at is null or d.completed_at > export_runs.created_at)))`,"), 'completed after THIS run (or when, not known) — the run\'s own date, named whole');
    assert.ok(link.includes("if (run.erased === true || run.erased === 't') return answer(410,") && link.indexOf("if (run.erased === true || run.erased === 't') return answer(410,") < link.indexOf('await recordAuditAs(orgId, userId, {'), 'refused before its record');
    assert.ok(link.includes('                await recordAuditAs(orgId, userId, {'), 'the record awaited — a link only after it is written');
    const s = code('netlify/functions/export-schedules.mjs');
    assert.ok(s.includes("createdBy: userId, status: 'ok', ...(decided.activate ? { activeSince: sql`localtimestamp` } : {}) })"), 'a create: active from now ("Next slot after save")');
    assert.ok(s.includes(".set({ ...values, updatedAt: new Date(), ...(activate ? { activeSince: sql`localtimestamp` } : {}), ...failureClears(clears) })"), 'a save that turns it on, or moves its cadence: active from now');
    assert.ok(code('netlify/functions/_exportRun.mjs').includes('{ erasures: plan.erasures, statementTimeoutMs: READ_MS });'), 'the read bounded by its own transaction');
    assert.ok(code('netlify/functions/_backupStore.mjs').includes("const lead = statementTimeoutMs != null ? [{ sql: `set local statement_timeout = ${statementTimeoutMs}`, params: [] }] : [];"));
});

// The class (found by X7 on the test database, 8 Dec): drizzle prints a column inside a SELECTED FIELD's sql bare
// ("created_at" — in a where it qualifies it, "export_runs"."created_at"), so a subquery over another table that has a
// column of that name reads its own. Every selected field or set value across netlify/functions whose sql holds a
// subquery over a table named in it: no column of another table interpolated whose name that table has too.
test('ES-R12 THE GUARD: no selected field\'s subquery captures a bare column (the link\'s erasure compared with its own created date)', async () => {
    const schema = await import(new URL('db/schema.ts', ROOT).href);
    const byVar = new Map(), byName = new Map();
    for (const [k, t] of Object.entries(schema)) if (t && t[NAME]) { byVar.set(k, t); byName.set(t[NAME], t); }
    const colsOf = (t) => new Set(Object.values(t[COLS]).map((c) => c.name));
    const { readdirSync } = await import('node:fs');
    const files = readdirSync(new URL('netlify/functions/', ROOT)).filter((n) => n.endsWith('.mjs')).map((n) => 'netlify/functions/' + n);
    const caught = [];
    let fields = 0;
    for (const f of files) {
        const s = src(f);
        const re = /(\w+)\s*:\s*sql`/g; let m;
        while ((m = re.exec(s))) {
            let i = m.index + m[0].length, depth = 0, out = '';
            for (; i < s.length; i++) {
                const c = s[i];
                if (depth === 0 && c === '`') break;
                if (c === '$' && s[i + 1] === '{') { depth++; out += '${'; i++; continue; }
                if (depth > 0 && c === '{') depth++;
                if (depth > 0 && c === '}') depth--;
                out += c;
            }
            if (!/\(\s*select\b/i.test(out)) continue;
            fields++;
            const inner = [...out.matchAll(/\bfrom\s+(?:\$\{(\w+)\}|"?([a-z_]+)"?)/gi)].map((x) => (x[1] ? byVar.get(x[1]) : byName.get(x[2]))).filter(Boolean);
            for (const [, v, col] of out.matchAll(/\$\{(\w+)\.(\w+)\}/g)) {
                const t = byVar.get(v);
                if (!t || !t[COLS][col]) continue;
                const name = t[COLS][col].name;
                for (const it of inner) if (it !== t && colsOf(it).has(name)) caught.push(`${f}: ${m[1]} — ${v}.${col} ("${name}") read as ${it[NAME]}.${name}`);
            }
        }
    }
    assert.deepEqual(caught, [], caught.join('\n'));
    assert.ok(fields >= 6, `the scan reads the selected fields with a subquery (${fields})`);
    // Its teeth: the shape it was.
    const was = "erased: sql`(${exportRuns.scope} <> 'accounts' and exists (select 1 from dsr_queue d where d.completed_at > ${exportRuns.createdAt}))`";
    assert.ok(/from\s+dsr_queue/.test(was) && colsOf(byName.get('dsr_queue')).has(byVar.get('exportRuns')[COLS].createdAt.name), 'the old line is one the scan names');
});

// ── §0.342 harness survivors, group A ──
// The run module (_exportRun.mjs) and the store (_backupStore.mjs): lines the harness changed with every suite still
// passing. Each test below runs the line's behaviour on the gate engine's fakes where it can — a SQL fragment the fakes
// cannot execute is pinned as drizzle prints it, and says so. Helpers are this block's own (es_ka_).
const { createHash: es_ka_createHash } = await import('node:crypto');

// While `f` runs, the bounded signal is a fake: a signal that never fires, remembered with the bound it was asked for —
// so a test reads which bound a call carried and no clock is started at all (tests/test-waits.test.mjs). The real
// method is kept by its property descriptor, never read or called, and put back after.
const es_ka_bounds = new WeakMap();
async function es_ka_bounded(f) {
    const real = Object.getOwnPropertyDescriptor(AbortSignal, 'timeout');
    Object.defineProperty(AbortSignal, 'timeout', { ...real, value: (ms) => { const sig = new AbortController().signal; es_ka_bounds.set(sig, ms); return sig; } });
    try { return await f(); } finally { Object.defineProperty(AbortSignal, 'timeout', real); }
}
// The mail service, keeping each mail whole: its address, subject, html, and the signal it was sent under with its bound.
function es_ka_mail(answer = () => 200) {
    process.env.RESEND_API_KEY = 're_test_only';
    const sent = [];
    globalThis.fetch = async (url, init) => {
        const body = JSON.parse(init.body);
        const m = { to: body.to[0], subject: body.subject, html: body.html, signal: init.signal, boundMs: init.signal ? (es_ka_bounds.get(init.signal) ?? null) : null };
        sent.push(m);
        G.ops.push({ kind: 'fetch', table: '', to: m.to, subject: m.subject });
        const a = answer(m.to, m.subject);
        if (a instanceof Error) throw a;
        return { ok: a === 200, status: a, text: async () => 'x', json: async () => ({ id: 'm1' }) };
    };
    return sent;
}
const es_ka_staleRow = (over = {}) => ({ id: 'xr_x', scheduleId: 's1', mailState: null, attempts: 1, triggeredBy: 'export-job', createdAt: '2026-12-08 02:00:00', tooOld: false, ...over });
const es_ka_stranded = (over = {}) => ({ id: 'xr_y', slot_at: '2026-12-08 02:00:00', schedule_id: 's1', enabled: true, destination: 'email', failure_kind: null,
    frequency: 'Daily', weekday: null, day_of_month: null, time_utc: '02:00', active_since: '2026-12-01 00:00:00', ...over });
const es_ka_notice = (over = {}) => ({ id: 'xr_n', name: 'Daily accounts · 2026-12-08 02:00 UTC', scheduleId: 's1', recipients: [{ id: 'usr_ann' }, { id: 'usr_bo' }],
    createdAt: '2026-12-08 03:00:00', errorMsg: 'The file could not be stored.', mailState: null, triggeredBy: 'export-job', ...over });

test('ES-KA1: a stale run is "too old to notify" after ONE day, read on the database\'s clock (§0.342 harness: §0.342 stale: a run a week old still notified)', async () => {
    // TOO_OLD_DAYS reaches the run only as an interval inside the stale sweep's select — a SQL fragment the fakes cannot
    // evaluate, so it is pinned as drizzle prints it. At 30 a week-old run would still queue its late notice.
    assert.equal(E.TOO_OLD_DAYS, 1);
    await inRun(async () => {
        G.sql = true;
        G.ops = [];
        G.rows = () => [];
        G.execute = settles();
        await E.sweepStaleRuns('org_a');
        const read = G.ops.find((o) => o.kind === 'select' && o.table === 'export_runs').sql();
        assert.ok(read.text.includes("(created_at < localtimestamp - interval '1 day')"), read.text);
        assert.ok(!/interval '(?!1 day|15 minutes)[^']*'/.test(read.text), 'no other bound: ' + read.text);
    });
});

test('ES-KA2: a Run now left running and unmarked is final at the stale sweep — its notice queued, never "tried again" (§0.342 harness: §0.342 stale: an unmarked Run now with tries \'left\' tried again (no notice) (moved by the review))', async () => {
    // A Run now has no slot and no attempts (null): nothing would ever claim it again, so "tried again" would leave its
    // recipients never told. `!slotRun` makes it final however its attempts read.
    await inRun(async () => {
        G.ops = [];
        G.rows = (op) => (op.table === 'export_runs' && op.kind === 'select' ? [es_ka_staleRow({ id: RUN_ID, triggeredBy: 'user_me', attempts: null })] : []);
        G.execute = settles();
        assert.equal((await E.sweepStaleRuns('org_a')).swept, 1);
        const q = G.ops.find((o) => o.kind === 'execute').sql();
        assert.ok(q.params.includes('queued'), 'its notice queued: ' + JSON.stringify(q.params));
        assert.ok(q.params.some((p) => String(p) === 'Did not finish before anything was sent. · failure notice queued'), JSON.stringify(q.params));
        assert.ok(!q.params.some((p) => String(p).includes('tried again')), 'never said as tried again');
        assert.ok(q.text.replace(/\s+/g, ' ').includes('attempts = attempts,'), 'its attempts left as they are (a Run now has none)');
    });
});

test('ES-KA3: an export file\'s dates are each column\'s instant, read from the database\'s text — never the text as read (§0.342 harness: §0.342 file: a date read on the process\'s clock (as text, never its instant))', async () => {
    // The read hands dates as text (`::text`, never a Date on the process's own clock); the file writes each as its
    // instant, as the driver's select handed the ad-hoc file before. Left as text, a JSON file's dates lose their zone.
    await inRun(async () => {
        G.ops = [];
        G.rows = (op) => (op.opts && op.table === 'accounts' ? [{ ...ACCT, updatedAt: '2026-12-02 23:15:00' }] : []);
        const f = await E.buildExportFile('org_a', 'accounts', 'JSON');
        const [row] = JSON.parse(f.payload);
        assert.equal(row.createdAt, '2026-12-01T09:30:00.123Z', 'the database\'s clock is UTC, to the millisecond');
        assert.equal(row.updatedAt, '2026-12-02T23:15:00.000Z');
        assert.equal(row.accountName, 'Acme');
        assert.ok(!('orgId' in row), 'every column but the org id');
        assert.deepEqual([f.rowCount, f.ext, f.contentType], [1, 'json', 'application/json']);
        // Text it cannot read fails the file ('dates') — never written as it stands.
        G.rows = (op) => (op.opts && op.table === 'accounts' ? [{ ...ACCT, createdAt: 'yesterday' }] : []);
        await assert.rejects(E.buildExportFile('org_a', 'accounts', 'JSON'), (e) => e.why === 'dates');
    });
});

test('ES-KA4: readOrgRows refuses a statement timeout that is not a whole number of milliseconds above 0 — before any statement; a good one leads the read as its SET (§0.342 harness: §0.342 store: a statement timeout of any value written into the SET)', async () => {
    // SET takes no parameter, so the bound is written into the statement as text: only a checked whole number may be.
    const entries = [{ key: 'accounts', table: E.SCOPE_TABLE.accounts }];
    await inRun(async () => {
        G.rows = () => [];
        for (const bad of [0, -1, 1.5, NaN, Infinity, '10000', '1; select 1', {}]) {
            G.ops = [];
            await assert.rejects(S.readOrgRows('org_a', entries, { statementTimeoutMs: bad }), /the statement timeout is not a whole number of milliseconds/, String(bad));
            assert.equal(G.ops.length, 0, `${String(bad)}: nothing sent`);
        }
        G.ops = [];
        await S.readOrgRows('org_a', entries, { statementTimeoutMs: 10_000 });
        assert.equal(G.ops.length, 2, 'the SET, then the table');
        assert.equal(G.ops[0].sql().text, 'set local statement_timeout = 10000');
        assert.match(G.ops[1].sql().text, /^select .* from "accounts"/);
        G.ops = [];
        await S.readOrgRows('org_a', entries, {});
        assert.ok(G.ops.length === 1 && !/statement_timeout/.test(G.ops[0].sql().text), 'none named: no SET');
    });
});

test('ES-KA5: an export\'s put carries the bound its caller names — the background run\'s longer one, never the short default (§0.342 harness: §0.342 store: an export\'s put on the short bound)', async () => {
    await inRun(async () => {
        const calls = [];
        S.backupStoreSeam.client = { async send(cmd, opts) { calls.push({ kind: cmd.constructor.name, key: cmd.input.Key, type: cmd.input.ContentType, ms: es_ka_bounds.get(opts?.abortSignal) ?? null }); return {}; } };
        await es_ka_bounded(async () => {
            await S.exportPut('org_a', RUN_ID, 'CSV', 'x', { timeoutMs: B.STORE_PUT_TIMEOUT_MS });
            await S.exportPut('org_a', RUN_ID, 'JSON', '[]');
        });
        assert.deepEqual(calls, [
            { kind: 'PutObjectCommand', key: `exports/org_a/${RUN_ID}.csv`, type: 'text/csv; charset=utf-8', ms: B.STORE_PUT_TIMEOUT_MS },
            { kind: 'PutObjectCommand', key: `exports/org_a/${RUN_ID}.json`, type: 'application/json', ms: S.STORE_TIMEOUT_MS },
        ]);
        assert.notEqual(B.STORE_PUT_TIMEOUT_MS, S.STORE_TIMEOUT_MS, 'the two bounds differ, so the test tells them apart');
        // Through a slot's run: the job's putTimeoutMs reaches the put.
        calls.length = 0;
        es_ka_mail();
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        await es_ka_bounded(() => slotRun({ putTimeoutMs: B.STORE_PUT_TIMEOUT_MS }));
        assert.deepEqual(calls.filter((c) => c.kind === 'PutObjectCommand').map((c) => c.ms), [B.STORE_PUT_TIMEOUT_MS]);
    });
});

test('ES-KA6: a slot\'s run id is the hash of its org, schedule and slot — two orgs with one schedule id and slot never share a claim (§0.342 harness: §0.342 claim: a slot\'s id not the org\'s (another org\'s id held: the claim refused))', () => {
    // Schedule ids are unique only within an org's rows as far as this hash knows; without the org in it, a second org's
    // slot would find the first's row holding its id and its claim would be refused (U1).
    const id = E.slotRunId('org_a', 's1', TODAY);
    assert.equal(id, 'xr_' + es_ka_createHash('sha256').update(`org_a|s1|${TODAY.toISOString()}`).digest('hex').slice(0, 24));
    assert.notEqual(id, E.slotRunId('org_b', 's1', TODAY), 'another org, the same schedule id and slot: its own id');
    assert.equal(E.slotRunId('org_a', 's1', TODAY.toISOString()), id, 'the slot as a Date or its ISO text: one id');
});

test('ES-KA7: a claimed run whose stored key is not its own fails before anything is read, stored or sent (§0.342 harness: §0.342 claim: a claimed run\'s key not checked against its own)', async () => {
    // Everything after the claim reads its RETURNING (U14): a key of another org, or of another format, would store or
    // later link a file that is not this run's.
    for (const [what, go, bend] of [
        ['another org\'s key', () => runNow(), (r) => ({ ...r, objectKey: r.objectKey.replace('exports/org_a/', 'exports/org_b/') })],
        ['the format changed', () => slotRun(), (r) => ({ ...r, format: 'JSON' })],
    ]) {
        await inRun(async () => {
            storeOf();
            es_ka_mail();
            G.ops = [];
            const plain = runRows();
            G.rows = (op) => (op.kind === 'insert' && op.table === 'export_runs' ? plain(op).map(bend) : plain(op));
            G.execute = settles();
            await assert.rejects(go(), /the claimed run's key is not its own/, what);
            assert.ok(!G.ops.some((o) => (o.kind === 'select' && o.opts) || o.kind === 'store' || o.kind === 'fetch'), `${what}: nothing read, stored or sent`);
        });
    }
});

test('ES-KA8: each export mail is sent under its own bound, MAIL_TIMEOUT_MS (§0.342 harness: §0.342 mails: a send unbounded)', async () => {
    // An unbounded send could hold the run past its settle; the run's worst case (exportRunMs) counts each mail as
    // MAIL_TIMEOUT_MS.
    await inRun(async () => {
        storeOf();
        const sent = es_ka_mail();
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        await es_ka_bounded(() => slotRun());
        const ready = sent.filter((m) => m.subject.startsWith('Export ready'));
        assert.equal(ready.length, 3);
        for (const m of ready) {
            assert.ok(m.signal instanceof AbortSignal, `${m.to}: sent with a signal`);
            assert.equal(m.boundMs, B.MAIL_TIMEOUT_MS, `${m.to}: bounded by MAIL_TIMEOUT_MS`);
        }
    });
});

test('ES-KA9: the export mail names the org that sent it — its Company profile, read by the org (§0.342 harness: §0.342 mails: the export mail names no org)', async () => {
    await inRun(async () => {
        storeOf();
        const sent = es_ka_mail();
        G.ops = [];
        const plain = runRows();
        G.rows = (op) => (op.table === 'settings' ? [{ orgId: 'org_a', companyName: 'Acme Holdings', extra: {} }] : plain(op));
        G.execute = settles();
        assert.equal((await runNow()).outcome, 'sent');
        const ready = sent.filter((m) => m.subject.startsWith('Export ready'));
        assert.equal(ready.length, 2);
        for (const m of ready) {
            assert.ok(m.html.includes('<strong>Acme Holdings</strong>'), `${m.to}: names the org`);
            assert.ok(!m.html.includes('your workspace'), `${m.to}: never the fallback while the org has a name`);
        }
    });
});

test('ES-KA10: a run whose sends all failed stamps its schedule failing, kind "mail", with the settle\'s words (§0.342 harness: §0.342 stamp: a send that failed stamps the schedule ok)', async () => {
    await inRun(async () => {
        storeOf();
        es_ka_mail(() => 422);
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        assert.equal((await slotRun()).outcome, 'failed');
        const q = settleOp().sql();
        assert.ok(q.text.includes('stamped as (update export_schedules'), q.text);
        assert.ok(q.params.includes('failing') && q.params.includes('mail'), 'the schedule failing for its mail: ' + JSON.stringify(q.params));
        assert.ok(!q.params.includes('ok'), 'never stamped ok: ' + JSON.stringify(q.params));
        // A good run, for contrast: stamped ok, no kind.
        es_ka_mail();
        G.ops = [];
        G.rows = runRows();
        assert.equal((await slotRun()).outcome, 'sent');
        const good = settleOp().sql();
        assert.ok(!good.params.includes('failing') && !good.params.includes('mail'), JSON.stringify(good.params));
    });
});

test('ES-KA11: a run that failed before its mark stamps its schedule failing, kind "run" (§0.342 harness: §0.342 stamp: a run that failed before its mark stamps the schedule ok)', async () => {
    await inRun(async () => {
        storeOf({ failOn: 'PutObjectCommand' });
        es_ka_mail();
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        assert.equal((await runNow()).outcome, 'failed');
        const q = G.ops.find((o) => o.kind === 'execute' && /^with changed as \(update export_runs set status = 'failed'/.test(o.sql().text)).sql();
        assert.ok(q.text.includes('stamped as (update export_schedules'), q.text);
        assert.ok(q.params.includes('failing') && q.params.includes('run'), 'the schedule failing for its run: ' + JSON.stringify(q.params));
        assert.ok(!q.params.includes('ok'), 'never stamped ok: ' + JSON.stringify(q.params));
    });
});

test('ES-KA12: a Run now\'s claim rolls back under a maker\'s stop made since its read (§0.342 harness: §0.342 Run now: claimed under a maker\'s stop)', async () => {
    // The guard is a statement the fakes cannot execute (a division by zero the database raises when a stop landed
    // between the read and the claim), so it is pinned as drizzle prints it; T6 runs its refusal (22012 → 409 stopped).
    await inRun(async () => {
        storeOf();
        es_ka_mail();
        G.sql = true;
        G.ops = [];
        G.rows = runRows();
        G.execute = settles();
        await runNow();
        const guard = G.ops.find((o) => o.kind === 'execute' && /as still_runs$/.test(o.sql().text.trim()));
        assert.ok(guard, 'the claim\'s guard ran');
        assert.match(guard.sql().text.replace(/\s+/g, ' '), /^select 1 \/ \(case when exists \(select 1 from export_schedules where id = \$1 and org_id = \$2 and failure_kind is distinct from 'maker'\) then 1 else 0 end\) as still_runs$/);
        const claim = G.ops.findIndex((o) => o.kind === 'insert' && o.table === 'export_runs');
        const batch = G.ops.findIndex((o) => o.kind === 'batch');
        assert.ok(claim >= 0 && batch > claim && G.ops.indexOf(guard) > claim && G.ops.indexOf(guard) < batch, 'the guard in the claim\'s own batch');
    });
});

test('ES-KA13: a failure notice goes only to recipients who are still active Admins with an address (§0.342 harness: §0.342 notice: a recipient no longer an active Admin notified)', async () => {
    await inRun(async () => {
        const sent = es_ka_mail();
        G.ops = [];
        G.rows = runRows({
            roster: [{ ...ME, role: 'User' }, { ...ANN, active: false }, BO, { ...ME, id: 'usr_cy', clerkUserId: 'user_cy', name: 'Cy Admin', email: '' }],
            notices: [es_ka_notice({ recipients: [{ id: 'usr_me' }, { id: 'usr_ann' }, { id: 'usr_bo' }, { id: 'usr_cy' }] })],
        });
        G.execute = settles();
        assert.equal(await E.sendRunNotices('org_a'), 1);
        assert.deepEqual(sent.map((m) => m.to), ['bo@acme-co.com'], 'not an Admin, deactivated, no address: none told');
    });
});

test('ES-KA14: a failure notice says whether the run\'s file may have been sent — unknown or partial yes, never sent no (§0.342 harness: §0.342 notice: a run that may have been sent said not sent)', async () => {
    const MAY = 'Its email may have reached some of the Admins picked — it is not sent again.';
    const NOT = 'No email of its file was sent.';
    for (const [mailState, may] of [['unknown', true], ['partial', true], [null, false], ['refused', false]]) {
        await inRun(async () => {
            const sent = es_ka_mail();
            G.ops = [];
            G.rows = runRows({ notices: [es_ka_notice({ mailState, recipients: [{ id: 'usr_ann' }] })] });
            G.execute = settles();
            await E.sendRunNotices('org_a');
            assert.equal(sent.length, 1, String(mailState));
            assert.equal(sent[0].html.includes(MAY), may, `${mailState}: says it may have been sent`);
            assert.equal(sent[0].html.includes(NOT), !may, `${mailState}: says none was sent`);
        });
    }
});

test('ES-KA15: the stranded sweep leaves a failed slot its claim can still try again — nothing written (§0.342 harness: §0.342 stranded: a failed slot still due made final (never tried again))', async () => {
    // Enabled, Email, not stopped, and still the slot due after the save: the next pass claims it again (U17), so it is
    // never made final here.
    await inRun(async () => {
        G.ops = [];
        G.rows = () => [];
        G.execute = (op) => (/^select r\.id/.test(op.sql().text) ? [es_ka_stranded()] : settles()(op));
        assert.equal(await E.finalizeStrandedRuns('org_a', { now: new Date(NOW) }), 0);
        assert.deepEqual(G.ops.map((o) => o.kind), ['execute'], 'the read alone: ' + JSON.stringify(G.ops.map((o) => o.kind)));
        // The same slot once the next one has come: made final, said.
        G.ops = [];
        assert.equal(await E.finalizeStrandedRuns('org_a', { now: new Date(NOW + 86_400_000) }), 1);
        assert.ok(G.ops[1].sql().params.includes('Not tried again — its schedule\'s next time has come since · failure notice queued'), JSON.stringify(G.ops[1].sql().params));
    });
});

test('ES-KA16: the stranded sweep makes a paused schedule\'s failed slot final, said — the claim never takes a paused one (§0.342 harness: §0.342 stranded: a paused schedule\'s failed slot left for a claim that cannot come)', async () => {
    for (const enabled of [false, 'f', null]) {
        await inRun(async () => {
            G.ops = [];
            G.rows = () => [];
            G.execute = (op) => (/^select r\.id/.test(op.sql().text) ? [es_ka_stranded({ enabled })] : settles()(op));
            assert.equal(await E.finalizeStrandedRuns('org_a', { now: new Date(NOW) }), 1, String(enabled));
            const q = G.ops.find((o) => o.kind === 'execute' && /^with changed as \(update export_runs set attempts = /.test(o.sql().text));
            assert.ok(q, `${String(enabled)}: made final`);
            assert.ok(q.sql().params.includes('Not tried again — its schedule was paused · failure notice queued'), JSON.stringify(q.sql().params));
        });
    }
});

// ── §0.342 harness survivors, group B ──
// Lines of the job, the schedule and run endpoints, the org's name for a mail and the two export mails that the suites
// ran past without any of them failing when the line was taken out. Each test runs the line's own behaviour on the gate
// engine's fakes, as the tests above do; the helpers here are this block's own (es_kb_).
const es_kb_fetches = (subject = '') => G.ops.filter((o) => o.kind === 'fetch' && String(o.subject || '').startsWith(subject));
const es_kb_due = [{ scheduleId: 's1', slot: TODAY }];
const es_kb_org = (opts = {}) => X.exportOrg('org_a', { due: es_kb_due, now: new Date(NOW), clock: () => 0, ...opts });

// The org's name in a run's mail is a label (_orgIdentity.mjs orgNameWithin): a settings read that fails is no name, and
// the run that was marked goes on to mail and settle. A read whose failure escaped would fail the run after its mark —
// no mail sent and the run left marked, so the stale sweep later says it "may have been sent".
test("ES-KB1: the org's name for a run's mail is a label — a failed read of it is '' and the marked run still mails and settles (§0.342 harness: §0.342 mails: the org's name read failing fails the run after its mark (no mail, left marked)) — RUN", async () => {
    const OI = await import(new URL('netlify/functions/_orgIdentity.mjs', ROOT).href);
    const down = (op) => { if (op.table === 'settings') throw new Error('TEST select settings down'); return []; };
    G.ops = [];
    G.rows = down;
    assert.equal(await OI.orgNameWithin('org_a', 60_000), '', 'a failed read is no name — never a throw');
    await inRun(async () => {
        storeOf();
        mailOf();
        G.ops = [];
        const plain = runRows();
        G.rows = (op) => (op.table === 'settings' ? down(op) : plain(op));
        G.execute = settles();
        const r = await slotRun();
        assert.equal(r.outcome, 'sent');
        assert.ok(G.ops.some((o) => o.kind === 'select' && o.table === 'settings'), 'the name was asked for, and its read failed');
        assert.equal(es_kb_fetches('Export ready').length, 3, 'every recipient mailed all the same');
        const q = settleOp()?.sql();
        assert.ok(q && q.params.includes('ok') && q.params.includes('sent'), 'settled from its mark');
    });
});

// exportOrg: a slot that failed with a try left is tried again on a later pass — the org is failed for it (the run a 500,
// so Netlify's retry and the log say so), never a quiet 200.
test("ES-KB2: a slot tried again fails its org — exportOrg answers the run's words as its failure, the run a 500 (§0.342 harness: §0.342 job: a slot tried again does not fail the org (a 200)) — RUN", async () => {
    await inRun(async () => {
        storeOf();
        mailOf();
        G.ops = [];
        G.rows = runRows({ throwOn: (op) => !!op.opts && op.table === 'accounts' });
        G.execute = settles();
        const { counts, failure } = await es_kb_org();
        assert.deepEqual([counts.due, counts.retrying, counts.failed], [1, 1, 0]);
        assert.ok(failure instanceof Error, 'REGRESSION: a slot tried again left its org ok');
        assert.equal(failure.message, 'The records could not be read.');
        // The whole run: the org failed, a 500.
        G.ops = [];
        G.execute = (op) => (/^select org_id, schedule_id/.test(op.sql().text) ? [sched('org_a', 's1')] : settles()(op));
        const res = await X.runExportSchedules({ now: new Date(NOW), started: 0, clock: () => 0 });
        assert.deepEqual([res.statusCode, JSON.parse(res.body).orgsFailed, JSON.parse(res.body).retrying], [500, 1, 1]);
    });
});

// exportOrg: a run's own failure (its read, store or record) on its last try is the org's failure, with the run's error;
// a run whose mails alone failed is said on the run and its notice, and leaves the org ok.
test("ES-KB3: a run's own failure on its last try fails its org with the run's error; mails that failed alone do not (§0.342 harness: §0.342 job: a run's own failure does not fail the org) — RUN", async () => {
    await inRun(async () => {
        storeOf();
        mailOf();
        G.ops = [];
        G.rows = runRows({ attempts: 3, throwOn: (op) => !!op.opts && op.table === 'accounts' });
        G.execute = settles();
        let { counts, failure } = await es_kb_org();
        assert.deepEqual([counts.due, counts.failed, counts.retrying], [1, 1, 0]);
        assert.ok(failure instanceof Error, "REGRESSION: a run's own failure left its org ok");
        assert.notEqual(failure.message, 'The records could not be read.', "the run's own error, not its words");
        // Every mail refused by the service: the run failed, the org did not.
        mailOf(() => 422);
        G.ops = [];
        G.rows = runRows();
        ({ counts, failure } = await es_kb_org());
        assert.deepEqual([counts.failed, failure], [1, null]);
    });
});

// The cross read: an org is visited by its oldest RUNNABLE due slot. A schedule stopped for its recipients or its setup
// only writes a stop — its earlier slot does not move its org ahead of another org's older runnable slot.
test("ES-KB4: an org's place is its oldest runnable slot — a stopped schedule's earlier slot does not count (§0.342 harness: §0.342 review #4: a stopped schedule's slot counted as its org's oldest)", async () => {
    const v = await visit([
        sched('org_a', 's_run', { time_utc: '02:00' }),
        sched('org_a', 's_stop', { time_utc: '00:00', failure_kind: 'recipients' }),
        sched('org_b', 's_b', { time_utc: '01:00' }),
    ]);
    assert.deepEqual(v.map((o) => o.orgId), ['org_b', 'org_a'], "REGRESSION: the stopped schedule's 00:00 slot put org_a ahead of org_b's 01:00");
    assert.deepEqual(v[1].due.map((d) => d.scheduleId), ['s_run', 's_stop']);
    // Its own setup stop counts the same way.
    const w = await visit([
        sched('org_a', 's_run', { time_utc: '02:00' }),
        sched('org_a', 's_stop', { time_utc: '00:00', failure_kind: 'setup' }),
        sched('org_b', 's_b', { time_utc: '01:00' }),
    ]);
    assert.deepEqual(w.map((o) => o.orgId), ['org_b', 'org_a']);
});

// Run now (export-schedules.mjs POST ?run=1) runs inside RUN_NOW_BUDGET_MS of its press — Netlify ends the function at
// 60 s. The clock is injected (Date.now, which the handler and the run read): the press at T0, and once the file is
// stored the budget is spent. With its deadline the run sends nothing and fails in words; with none it would mail past
// the function's end.
test("ES-KB5: a Run now runs inside its budget — once the budget is spent nothing is mailed and the run fails (§0.342 harness: §0.342 Run now: no deadline (past Netlify's 60 seconds)) — RUN", async () => {
    const h = await load('export-schedules');
    await inRun(async () => {
        storeOf();
        mailOf();
        const realNow = Date.now;
        const T0 = realNow();
        const stored = () => G.ops.some((o) => o.kind === 'store' && o.table === 'PutObjectCommand');
        let res;
        Date.now = () => (stored() ? T0 + E.RUN_NOW_BUDGET_MS : T0);
        try {
            await ask(async (e) => (res = await h(e)), 'export-schedules', { method: 'POST', qs: { run: '1' }, body: { id: 's1', runId: RUN_ID }, rows: runRows(), execute: settles() }, 'Admin');
        } finally { Date.now = realNow; }
        assert.equal(res.statusCode, 200, res.body);
        const body = JSON.parse(res.body);
        assert.equal(body.outcome, 'failed', 'REGRESSION: a Run now went on past its budget: ' + res.body);
        assert.ok(stored(), 'it got as far as its file');
        assert.equal(es_kb_fetches('Export ready').length, 0, 'nothing mailed past the budget');
        assert.ok(!G.ops.some((o) => o.kind === 'update' && o.given?.mailState === 'marked'), 'never marked');
    });
});

// A save's PUT rows: the schedule as stored, its roster, and what its update lands (a function of the op).
const es_kb_putRows = (stored, roster, updated) => (op) => {
    if (op.table === 'export_schedules' && op.kind === 'update') return updated(op);
    if (op.table === 'export_schedules') return [stored];
    if (op.table === 'users') return roster;
    return [];
};
const es_kb_put = async (body, rows) => {
    const h = await load('export-schedules');
    let res;
    await ask(async (e) => (res = await h(e)), 'export-schedules', { method: 'PUT', body, rows }, 'Admin');
    return { status: res.statusCode, body: JSON.parse(res.body) };
};

// Two Admins take over a stopped schedule at once: the update lands only over the maker it read, so the second lands
// nothing — and is told another Admin saved it just now (409 stale), never that the schedule is gone.
test("ES-KB6: the second of two takeovers at once is a 409 'stale', never a 404 (§0.342 harness: §0.342 save: two takeovers at once, the second answered 404) — RUN", async () => {
    const stored = { ...SCH, orgId: 'org_a', createdBy: 'user_gone', failureKind: 'maker', status: 'failing', recipientIds: ['usr_me'] };
    const x = await es_kb_put({ id: 's1' }, es_kb_putRows(stored, [ME], () => []));
    assert.deepEqual([x.status, x.body.code], [409, 'stale'], JSON.stringify(x.body));
    assert.match(x.body.error, /Another Admin saved this schedule just now/);
    assert.ok(G.ops.some((o) => o.kind === 'update' && o.table === 'export_schedules' && o.given?.createdBy === 'user_me'), 'it was a takeover that missed');
    assert.ok(!G.ops.some((o) => o.kind === 'insert' && o.table === 'audit_log'), 'nothing logged');
    // The same takeover landing: 200, logged.
    const y = await es_kb_put({ id: 's1' }, es_kb_putRows(stored, [ME], () => [{ id: 's1', name: SCH.name }]));
    assert.equal(y.status, 200);
});

// A save naming nothing new (the stored values, or only its id) is answered with the schedule as stored — no update, no
// audit row saying it was saved.
test("ES-KB7: a save that changes nothing writes nothing and logs nothing (§0.342 harness: §0.342 save: an untouched save written and logged) — RUN", async () => {
    const stored = { ...SCH, orgId: 'org_a', createdBy: 'user_me', recipientIds: ['usr_me'] };
    const landed = () => [{ id: 's1', name: SCH.name }];
    for (const body of [{ id: 's1' }, { id: 's1', name: SCH.name }]) {
        const x = await es_kb_put(body, es_kb_putRows(stored, [ME], landed));
        assert.equal(x.status, 200, JSON.stringify(x.body));
        assert.ok(!G.ops.some((o) => o.kind === 'update'), 'REGRESSION: an untouched save was written: ' + JSON.stringify(body));
        assert.ok(!G.ops.some((o) => o.kind === 'insert' && o.table === 'audit_log'), 'REGRESSION: an untouched save was logged: ' + JSON.stringify(body));
    }
    // A save that does change something: written and logged.
    await es_kb_put({ id: 's1', name: 'Renamed' }, es_kb_putRows(stored, [ME], landed));
    assert.ok(G.ops.some((o) => o.kind === 'update' && o.table === 'export_schedules') && G.ops.some((o) => o.kind === 'insert' && o.table === 'audit_log'));
});

// The Download of a scheduled run's file (export-runs.mjs GET ?id&link=1&zone): a link only to a file kept — stored, its
// run marked (a run never marked never offered its file: its mails never went, and the run failed before its record)
// and there in the store now. Each refusal a 409 'noFile', nothing logged and no link.
const es_kb_KEY = `exports/org_a/${RUN_ID}.csv`;
const es_kb_runRow = (over = {}) => ({ id: RUN_ID, name: 'Daily accounts · 2026-12-08 02:00 UTC', scope: 'accounts', format: 'CSV', objectKey: es_kb_KEY,
    mailState: 'sent', rowCount: 1, sizeBytes: 10, createdAt: '2026-12-08 03:00:00', expired: false, erased: false, ...over });
const es_kb_link = async (run, { keep = true } = {}) => {
    const h = await load('export-runs');
    let res;
    await inRun(async () => {
        const objects = storeOf();
        if (keep) objects.set(es_kb_KEY, 'id,name\n');
        await ask(async (e) => (res = await h(e)), 'export-runs', { method: 'GET', qs: { id: RUN_ID, link: '1', zone: 'UTC' },
            rows: (op) => (op.table === 'export_runs' && op.kind === 'select' ? [run] : []) }, 'Admin');
    });
    return { status: res.statusCode, body: JSON.parse(res.body), logged: G.ops.some((o) => o.kind === 'insert' && o.table === 'audit_log') };
};

test("ES-KB8: a run never marked offers no file — a 409 'noFile', even with its file stored (§0.342 harness: §0.342 Download: a run never marked offered its file) — RUN", async () => {
    let x = await es_kb_link(es_kb_runRow({ mailState: null }));
    assert.deepEqual([x.status, x.body.code, x.body.url, x.logged], [409, 'noFile', undefined, false], JSON.stringify(x.body));
    x = await es_kb_link(es_kb_runRow());
    assert.deepEqual([x.status, typeof x.body.url, x.logged], [200, 'string', true], 'a marked run with its file: its link, logged first');
});

test("ES-KB9: a link only to a file still stored — a run whose file is gone from the store is a 409 'noFile', nothing logged (§0.342 harness: §0.342 Download: a link to a file no longer stored) — RUN", async () => {
    const x = await es_kb_link(es_kb_runRow(), { keep: false });
    assert.deepEqual([x.status, x.body.code, x.body.url, x.logged], [409, 'noFile', undefined, false], JSON.stringify(x.body));
    assert.ok(G.ops.some((o) => o.kind === 'store' && o.table === 'HeadObjectCommand'), 'the store was asked');
});

// An ad-hoc export (export-runs.mjs POST) whose record is not written hands over nothing — and its run, already inserted
// as ok, is set failed in words, so Recent activity never shows a run that was never recorded as fine.
test("ES-KB10: an ad-hoc run whose record failed is set failed with NOT_RECORDED, by its id and org (§0.342 harness: §0.342 Download: a run whose record failed left ok) — RUN", async () => {
    const h = await load('export-runs');
    const id = 'run_00000000-0000-4000-8000-0000000000aa';
    let res;
    G.sql = true;
    try {
        await ask(async (e) => (res = await h(e)), 'export-runs', { method: 'POST', body: { id, scope: 'accounts', format: 'CSV' },
            rows: (op) => {
                if (op.table === 'audit_log' && op.kind === 'insert') throw new Error('TEST insert audit_log down');
                if (op.table === 'accounts') return [ACCT];
                if (op.table === 'export_runs' && op.kind === 'insert') return [{ id, orgId: 'org_a', name: 'Ad-hoc', status: 'ok' }];
                return [];
            } }, 'Admin');
    } finally { G.sql = false; }
    assert.equal(res.statusCode, 500, res.body);
    assert.equal(JSON.parse(res.body).error, 'Its record was not written — no file was handed over.');
    const failed = G.ops.filter((o) => o.kind === 'update' && o.table === 'export_runs');
    assert.equal(failed.length, 1, 'REGRESSION: the run whose record failed was left ok');
    assert.deepEqual(failed[0].given, { status: 'failed', errorMsg: 'Its record was not written — no file was handed over.' });
    const q = failed[0].sql();
    assert.match(q.text, /where \("export_runs"\."id" = \$\d+ and "export_runs"\."org_id" = \$\d+\)$/, q.text);
    assert.ok(q.params.includes(id) && q.params.includes('org_a'), JSON.stringify(q.params));
    const record = G.ops.findIndex((o) => o.kind === 'insert' && o.table === 'audit_log');
    assert.ok(record >= 0 && G.ops.indexOf(failed[0]) > record, 'set failed after its record failed');
});

// The two export mails (send-email.mjs), rendered: an export-ready mail says whose export it is — the org it was run in,
// for an Admin of more than one workspace; a failure notice says whether its file may already have reached the Admins.
test("ES-KB11: the export-ready mail names the org it ran in (§0.342 harness: §0.342 mail: the export-ready template drops the org's name)", async () => {
    const { emailTemplates } = await import(new URL('netlify/functions/send-email.mjs', ROOT).href);
    const m = emailTemplates.exportReady({ orgName: 'Northwind Kft', scheduleName: 'Daily accounts', scopeWords: 'accounts', format: 'CSV', rowCount: 3,
        sizeLabel: '1 KB', runWhen: '2026-12-08 02:00 UTC', runNow: false, keptDays: 7, orgId: 'org_a' });
    assert.ok(m.html.includes('The export <strong>Daily accounts</strong> of <strong>Northwind Kft</strong> ran on its schedule'), m.html);
    const none = emailTemplates.exportReady({ orgName: '', scheduleName: 'Daily accounts', runNow: true, keptDays: 7, orgId: 'org_a' });
    assert.ok(none.html.includes('of <strong>your workspace</strong> ran by Run now'), 'no name: "your workspace"');
});

test("ES-KB12: a failure notice says its email may have reached some Admins when it may have, and that none was sent only when none was (§0.342 harness: §0.342 mail: a failure notice says may-have-been-sent as never sent)", async () => {
    const { emailTemplates } = await import(new URL('netlify/functions/send-email.mjs', ROOT).href);
    const base = { orgName: 'Northwind Kft', scheduleName: 'Daily accounts', runWhen: '2026-12-08 02:00 UTC', why: 'Did not finish.', orgId: 'org_a' };
    const may = emailTemplates.exportFailed({ ...base, mayHaveBeenSent: true }).html;
    assert.ok(may.includes('Its email may have reached some of the Admins picked — it is not sent again.'), may);
    assert.ok(!may.includes('No email of its file was sent.'), 'REGRESSION: a notice that may have been sent said none was');
    const not = emailTemplates.exportFailed({ ...base, mayHaveBeenSent: false }).html;
    assert.ok(not.includes('No email of its file was sent.') && !not.includes('may have reached'));
});
