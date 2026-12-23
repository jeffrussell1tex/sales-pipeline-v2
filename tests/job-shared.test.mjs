// tests/job-shared.test.mjs — THE GUARD (state §0.434, guide §18b247; the batch plan's step 87): what the background jobs share.
//
//   JS1 bound    every statement ends: one the database does not answer is dropped, each on its own clock
//   JS2 helpers  the backup job writes its records, and names its org, through the shared helpers
//   JS3 graph    a job that sends alerts loads no file store
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { bundleOf } from './helpers/mounted.mjs';
import { DB_STATEMENT_MS, DB_STEP_MS } from '../src/utils/jobTime.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');

test('JS1 a statement the database does not answer is dropped at the bound, each on a clock of its own — RUN over the driver', async () => {
    const env = process.env.NETLIFY_DATABASE_URL, hadFetch = globalThis.fetch, hadTimeout = AbortSignal.timeout;
    process.env.NETLIFY_DATABASE_URL = 'postgresql://u:p@db.example.test/x';
    const asked = [], clocks = [];
    try {
        const { db, sql } = bundleOf("export { db } from './db/index.ts'; export { sql } from 'drizzle-orm';");
        AbortSignal.timeout = (ms) => { const c = new AbortController(); clocks.push({ ms, end: () => c.abort(new DOMException('The operation was aborted due to timeout', 'TimeoutError')) }); return c.signal; };
        globalThis.fetch = (url, init) => { asked.push(init); return new Promise((_, no) => init.signal.addEventListener('abort', () => no(init.signal.reason))); };
        const one = db.execute(sql`select 1`).then(() => 'answered', (e) => String(e?.cause?.message || e.message));
        const two = db.batch([db.execute(sql`select 2`)]).then(() => 'answered', (e) => String(e?.cause?.message || e.message));
        for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
        assert.deepEqual(clocks.map((c) => c.ms), [DB_STATEMENT_MS, DB_STATEMENT_MS], 'REGRESSION: a statement with no end of its own');
        assert.ok(asked.length === 2 && asked[0].signal !== asked[1].signal && asked.every((a) => a.method === 'POST'), 'a clock each');
        assert.deepEqual(asked.map((a) => a.body.match(/select \d/)[0]).sort(), ['select 1', 'select 2'], 'what the driver asked is sent as it was');
        const end = (n) => clocks[asked.findIndex((a) => a.body.includes(n))].end();
        end('select 1');
        assert.match(await one, /TimeoutError/);
        end('select 2');
        assert.match(await two, /TimeoutError/);
    } finally { globalThis.fetch = hadFetch; AbortSignal.timeout = hadTimeout; if (env === undefined) delete process.env.NETLIFY_DATABASE_URL; else process.env.NETLIFY_DATABASE_URL = env; }
    assert.ok(DB_STATEMENT_MS < 60_000 - 5_000 && DB_STATEMENT_MS > 10 * DB_STEP_MS, 'inside a request\'s 60 s, with time to answer; past any statement the app makes');
});

test('JS1 every client a function opens is bounded: the shared one, and the one of the calendar callback', () => {
    const opens = readdirSync(new URL('netlify/functions/', ROOT)).filter((f) => /\.m?js$/.test(f) && /\bneon\(|from '@neondatabase|from 'pg'/.test(read(`netlify/functions/${f}`)));
    assert.deepEqual(opens, ['calendar-oauth-callback.mjs'], 'a new client: bound its statements');
    assert.match(read('netlify/functions/calendar-oauth-callback.mjs'), /return neon\([^;]*fetchOptions: \{ signal: AbortSignal\.timeout\(20_000\) \} \}\);/);
});

test('JS2 one insert, one shape and one bounded name: the backup job keeps no copy of its own', () => {
    const src = read('netlify/functions/backup-runs.mjs');
    assert.ok(src.includes('const auditRow = (orgId, fields) => auditValues(orgId, { ...fields, userName: JOB_NAME });') && src.includes('const orgName = await orgNameWithin(orgId, IDENTITY_TIMEOUT_MS);'));
    assert.ok(!src.includes('Promise.race('), 'REGRESSION: a bound of its own beside the shared one');
});

test('JS3 the alert job and its background run load no file store', async () => {
    const { build } = await import('esbuild');
    for (const [f, want] of [['pipeline-alerts', false], ['pipeline-alerts-background', false], ['backup-runs', true]]) {
        const { metafile } = await build({ entryPoints: [fileURLToPath(new URL(`netlify/functions/${f}.mjs`, ROOT))], bundle: true, write: false, metafile: true, platform: 'node', format: 'esm', packages: 'external', logLevel: 'silent' });
        const has = Object.keys(metafile.inputs).some((p) => p.endsWith('_backupStore.mjs'));
        assert.equal(has, want, `${f}: ${has ? 'REGRESSION: it loads the backup job for a number' : 'the walk reads nothing'}`);
    }
});
