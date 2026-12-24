// tests/error-report.test.mjs — THE GUARD: what a failure tells the error tracker, and what never leaves (state §0.450, guide §18b262).
//   ER1  off: no key, or a key that is not Sentry's, posts nothing and listens to nothing; a test run posts nothing by default
//   ER2  clean: a record's value planted in every place an error or a request can hold one is in no report; its keys are the named ones
//   ER3  a function's 500 is reported once, waited for, and its ref is the one the member is shown
//   ER4  a scheduled job: threw, answered 500, or never finished the run before; a good run says nothing
//   ER5  every 500 a function answers is reported, or named with who does
//   ER6  the screens: a crash in each boundary, an error nothing caught; never an extension's, an offline phone's, one given up
//   ER7  dbFetch: a 5xx no function answered is reported and the caller still reads it; one in our words is not
// Pure runs on the gate engine: no database, no network, no timer.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { ROOT } from './gates/engine.mjs';
import { settled } from './helpers/settled.mjs';
import { endpointOf, reportOf, framesOf, wordsOf } from '../src/utils/errorReport.js';
import { reportFault, reportsOn, SAME_FAULT_MS } from '../netlify/functions/_faults.mjs';

const G = globalThis.__gates;
const { serverErrorBody } = await import(new URL('netlify/functions/_lib.mjs', ROOT).href);
const { withHeartbeat } = await import(new URL('netlify/functions/_heartbeat.mjs', ROOT).href);
const { dispatchJob } = await import(new URL('netlify/functions/_jobDispatch.mjs', ROOT).href);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const DSN = `https://${'ab'.repeat(16)}@o1.ingest.us.sentry.io/42`;
const PLANT = 'Zebra Roofing zoe@zebra.test';
const eventIn = (body) => { const lines = body.split('\n').map((l) => JSON.parse(l)); assert.equal(lines.length, 3); assert.deepEqual(lines[1], { type: 'event' }); return lines[2]; };
const turns = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
// The site as it runs live: its key set, and not a test run's word — with the network the suite's own.
const live = async (net, run, env = {}) => {
    const set = { VITE_SENTRY_DSN: DSN, URL: 'https://accelerep.netlify.app', NODE_TEST_CONTEXT: undefined, ...env };
    const was = Object.fromEntries(Object.keys(set).map((k) => [k, process.env[k]])), rows = G.rows;
    const put = (o) => { for (const [k, v] of Object.entries(o)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } };
    put(set); G.net = net; G.ops = [];
    try { return await run(); } finally { put(was); G.net = null; G.rows = rows; }
};

test('ER1 OFF: no key, or one that is not Sentry\'s, posts nothing; a test run posts nothing by default', async () => {
    assert.equal(endpointOf(DSN), `https://o1.ingest.us.sentry.io/api/42/envelope/?sentry_version=7&sentry_key=${'ab'.repeat(16)}`);
    const K = 'ab'.repeat(16);
    for (const bad of [undefined, '', 'x', `http://${K}@o1.ingest.us.sentry.io/42`, `https://${K}@sentry.io.example.com/42`, `https://${K}@evilsentry.io/42`, 'https://o1.ingest.us.sentry.io/42', `https://${K}@o1.ingest.us.sentry.io/`]) {
        assert.equal(endpointOf(bad), null, String(bad));
        let posts = 0;
        assert.equal(await reportFault('off', new Error('x'), { env: { VITE_SENTRY_DSN: bad }, post: async () => { posts++; return { status: 200 }; } }), false);
        assert.equal(posts, 0, `REGRESSION: a report left with the key ${bad}`);
    }
    // `netlify dev` hands this machine the dev site's variables, the key among them.
    const dev = { VITE_SENTRY_DSN: DSN, NETLIFY_DEV: 'true' }; let sentHere = 0;
    assert.deepEqual([reportsOn(dev), reportsOn({ VITE_SENTRY_DSN: DSN }), await reportFault('dev', new Error('x'), { env: dev, post: async () => { sentHere++; return { status: 200 }; } }), sentHere], [false, true, false, 0], 'REGRESSION: a local session spends the month\'s reports');
    G.ops = [];
    await reportFault('under test', new Error('x'), { env: { VITE_SENTRY_DSN: DSN, NODE_TEST_CONTEXT: 'child-v8' } });
    assert.equal(G.ops.length, 0, 'REGRESSION: a test run reaches the tracker');
});

test('ER2 CLEAN: a record\'s value planted anywhere an error can hold one is in no report', async () => {
    const got = [];
    const cause = Object.assign(new Error(`duplicate key "${PLANT}"`), { name: 'NeonDbError', code: '23505', detail: PLANT, constraint: PLANT });
    const e = Object.assign(new Error(`Failed query: insert … params: ${PLANT}`), { cause, name: PLANT, body: PLANT, url: PLANT });
    await reportFault('accounts', e, { env: { VITE_SENTRY_DSN: DSN, URL: 'https://accelerep.netlify.app' }, post: async (u, i) => { got.push(i.body); return { status: 200 }; } });
    const screenErr = Object.assign(new TypeError(`"${PLANT}" is not a function`), { stack: `TypeError: "${PLANT}"\n    at Object.x [as ${PLANT}] (https://a.test/assets/i.js:1:2)\n    at ${PLANT} (https://a.test/assets/i.js:3:4)\n    at f (https://a.test/?q=${PLANT}:1:1)` });
    const frames = framesOf(screenErr.stack, 'https://a.test');
    assert.deepEqual(frames.map((f) => [f.function, f.lineno]), [['?', 3], ['Object.x', 1]], 'ours, oldest first, no name that is not one');
    got.push(reportOf({ title: 'Screen crashed', where: PLANT, said: wordsOf(screenErr), frames, method: PLANT, request: PLANT, org: PLANT, environment: PLANT, release: PLANT, platform: 'javascript' }).body);
    assert.equal(got.length, 2);
    for (const body of got) {
        assert.ok(!/zebra|zoe/i.test(body), `REGRESSION: a record's value left the site: ${body}`);
        const ev = eventIn(body);
        assert.deepEqual(Object.keys(ev).filter((k) => !['event_id', 'timestamp', 'platform', 'level', 'transaction', 'fingerprint', 'environment', 'release', 'sdk', 'tags', 'exception'].includes(k)), [], 'REGRESSION: a report holds more than the named facts');
        assert.deepEqual(ev.sdk.settings, { infer_ip: 'never' }, 'REGRESSION: the tracker may read the member\'s address off the connection');
    }
    assert.match(eventIn(got[0]).exception.values[0].value, /^accounts: NeonDbError 23505/);
    assert.equal(wordsOf(screenErr), 'TypeError, something called is not a function');
    assert.equal(wordsOf(new SyntaxError(`Unexpected token 'Z', "${PLANT}" is not valid JSON`)), 'SyntaxError');
});

test('ER3 A FUNCTION\'S 500: reported before the answer goes, once in five minutes, its ref the member\'s; a tracker that is down changes nothing', async () => {
    const bodies = []; let let_go;
    await live((u, i) => { bodies.push(i.body); assert.ok(i.signal instanceof AbortSignal, 'REGRESSION: a tracker that never answers holds the function to its limit'); return new Promise((r) => { let_go = () => r({ status: 200 }); }); }, async () => {
        let answered = null;
        const p = serverErrorBody(new Error('boom'), 'er3').then((b) => { answered = JSON.parse(b); });
        await turns();
        assert.equal(answered, null, 'REGRESSION (guide §18b182): the function answers, and is frozen, before its report has gone');
        let_go(); await settled(p);
        assert.equal(answered.error, 'Internal server error');
        const ev = eventIn(bodies[0]);
        assert.equal(ev.tags.request, answered.requestId, 'REGRESSION: the ref the member reads out is not the report\'s');
        assert.deepEqual([ev.exception.values[0].type, ev.transaction, ev.environment], ['Function failed', 'er3', 'accelerep.netlify.app']);
    });
    let tries = 0; const down = (now, where) => reportFault(where, null, { env: { VITE_SENTRY_DSN: DSN }, now, post: async () => { tries++; throw new TypeError('fetch failed'); } });
    assert.equal(await settled(down(1e11, 'er3 down')), false, 'never thrown');
    await down(1e11 + SAME_FAULT_MS - 1, 'er3 other'); assert.equal(tries, 1, 'REGRESSION: every failing request waits for a tracker that is down');
    await down(1e11 + SAME_FAULT_MS, 'er3 other'); assert.equal(tries, 2);
    let n = 0; const env = { VITE_SENTRY_DSN: DSN }, post = async () => { n++; return { status: n === 3 ? 429 : 200 }; };
    const at = (now, where = 'er3 same') => reportFault(where, null, { said: 'x', env, post, now });
    await at(1e12); await at(1e12 + SAME_FAULT_MS - 1);
    assert.equal(n, 1, 'one fault, once in five minutes');
    await at(1e12 + SAME_FAULT_MS); assert.equal(n, 2);
    await at(1e12 + SAME_FAULT_MS, 'er3 third'); await at(1e12 + SAME_FAULT_MS + 1, 'er3 fourth');
    const keyAt = (said, spot = '') => reportOf({ title: 'Function failed', where: 'x', said, spot, platform: 'node' }).key;
    assert.equal(keyAt('Error at saveIt a.mjs:5'), keyAt('Error at saveIt a.mjs:9'), 'REGRESSION: every release makes the same fault a new issue, and an email');
    assert.equal(n, 3, 'REGRESSION: Sentry said to wait and was asked again');
});

test('ER4 A JOB: threw, answered 500, or the run before never finished; a good run says nothing', async () => {
    const run = async (handler, was, job = 'digest') => {
        const said = [];
        await live(async (u, i) => { said.push(eventIn(i.body).exception.values[0]); return { status: 200 }; }, async () => {
            G.rows = (op) => (op.table === 'site_job_heartbeats' && op.kind === 'select' ? [typeof was === 'string' ? { lastStatus: was } : was] : []);
            await settled(withHeartbeat(job, handler)({}, {}).catch(() => {}));
        }, { JOBS_ENABLED: 'true' });
        return said.map((v) => `${v.type} · ${v.value}`);
    };
    assert.deepEqual(await run(async () => ({ statusCode: 200, body: '{}' }), 'ok'), []);
    assert.deepEqual(await run(async () => ({ statusCode: 500, body: JSON.stringify({ error: PLANT }) }), 'ok'), ['Job failed · digest: answered 500']);
    const threw = await run(async () => { throw new RangeError(PLANT); }, 'error');
    assert.equal(threw.length, 1); assert.match(threw[0], /^Job failed · digest: RangeError at .*error-report\.test\.mjs:\d+/, 'the fault\'s own place, not the wrapper\'s'); assert.ok(!threw[0].includes('Zebra'));
    assert.deepEqual(await run(async () => ({ statusCode: 200, body: '{}' }), 'running'), ['Job never finished · digest']);
    // A job of each minute: its first fault is said, the next within the hour are not, then one an hour.
    const now = Math.floor(Date.now() / 3_600_000) * 3_600_000 + 1_800_000, min = 60_000, row = (lastStatus, start, finish) => ({ lastStatus, lastStartedAt: new Date(now - start), lastFinishedAt: new Date(now - finish) });
    const good = async () => ({ statusCode: 200, body: '{}' }), bad = async () => ({ statusCode: 500, body: '' });
    mock.timers.enable({ apis: ['Date'], now });
    try {
        const quiet = 'REGRESSION: a job failing each minute uses up the month\'s reports';
        assert.deepEqual(await run(good, row('running', min, 3 * min - 3000), 'task-reminders'), [], quiet);   // before the one below: said once, the five minutes would hide it
        assert.deepEqual(await run(good, row('running', min, 2 * min - 3000), 'task-reminders'), ['Job never finished · task-reminders']);
        assert.deepEqual(await run(bad, row('error', min, min - 3000), 'task-reminders'), [], quiet);
        assert.deepEqual(await run(bad, row('ok', min, min - 3000), 'task-reminders'), ['Job failed · task-reminders: answered 500']);
        assert.deepEqual(await run(bad, row('error', 40 * min, 40 * min), 'quote-reminders'), ['Job failed · quote-reminders: answered 500'], 'the hour before');
        // A background job's trigger that starts nothing (no signing key): each quarter hour, its row's finish moved and its start not.
        const told = []; let last = null;
        await live(async (u, i) => { told.push(eventIn(i.body).exception.values[0].type); return { status: 200 }; }, async () => {
            const hour = Math.floor(now / 3_600_000) * 3_600_000;
            for (let t = 0; t < 8; t++) {
                const at = hour + t * 15 * min; mock.timers.setTime(at);
                G.rows = (op) => (op.table === 'site_job_heartbeats' && op.kind === 'select' ? [last ? { lastStatus: 'error', lastStartedAt: new Date(now - 900 * min), lastFinishedAt: new Date(last) } : { lastStatus: 'ok', lastStartedAt: new Date(hour - 15 * min), lastFinishedAt: new Date(hour - 14 * min) }] : []);
                assert.equal((await dispatchJob('backup-runs', { env: { JOBS_ENABLED: 'true', URL: 'https://accelerep.netlify.app' }, now: new Date(at), timeoutMs: 1000 })).statusCode, 500);
                last = at;
            }
        });
        assert.deepEqual(told, ['Job may not have started', 'Job may not have started'], quiet);
    } finally { mock.timers.reset(); }
});

// Every 500 a function answers: through serverErrorBody (awaited), beside a reportFault, or here with who reports it.
const SAID_ELSEWHERE = {
    'backup-runs.mjs': [1, 'the background run\'s, under withHeartbeat'], 'export-schedule-runs.mjs': [1, 'the background run\'s, under withHeartbeat'],
    'pipeline-alerts.mjs': [2, 'the background run\'s, under withHeartbeat'], 'digest.mjs': [2, 'withHeartbeat'], 'quote-reminders.mjs': [1, 'withHeartbeat'],
    'report-deliveries.mjs': [1, 'withHeartbeat'], 'score-deals-batch.mjs': [1, 'withHeartbeat'], 'score-leads-batch.mjs': [1, 'withHeartbeat'], 'task-reminders.mjs': [1, 'withHeartbeat'],
    '_jobDispatch.mjs': [1, 'its stamp, one line up, reports it'], 'lead-intake.mjs': [1, 'wentWrong, the page: each of its two callers reports first'],
    'clerk-mfa-status.mjs': [1, 'a key the site lacks: no fault of a request'], 'user-role.mjs': [1, 'a write that touched no row, said in words'], 'users.mjs': [1, 'an insert that answered no row, said in words'],
};
test('ER5 THE GUARD: every 500 is reported or named, and every serverErrorBody is waited for', () => {
    const open = {}, unwaited = [];
    for (const f of readdirSync(new URL('netlify/functions/', ROOT)).filter((x) => x.endsWith('.mjs'))) {
        const lines = read(`netlify/functions/${f}`).split('\n').filter((l) => !/^\s*\/\//.test(l));
        lines.forEach((l, i) => {
            if (/statusCode: 500\b/.test(l) && !/serverErrorBody\(/.test(`${l}${lines[i + 1]}${lines[i + 2]}`) && !/await reportFault\(/.test(lines.slice(Math.max(0, i - 3), i).join(''))) open[f] = (open[f] || 0) + 1;
            if (/serverErrorBody\(/.test(l) && !/await serverErrorBody\(|export async function serverErrorBody\(/.test(l)) unwaited.push(`${f}: ${l.trim()}`);
        });
    }
    assert.deepEqual(unwaited, [], 'REGRESSION: a 500 whose body is a promise');
    assert.deepEqual(open, Object.fromEntries(Object.entries(SAID_ELSEWHERE).map(([f, [n]]) => [f, n])), 'a 500 nobody is told of: report it (_faults.mjs reportFault) or name it here');
    assert.ok(read('netlify/functions/_jobDispatch.mjs').includes("        if (before?.say) await reportFault(job, null, { title: 'Job may not have started' });"));
    assert.equal(read('netlify/functions/lead-intake.mjs').split("await reportFault('lead-intake', err);").length - 1, 2);
});

// The boundaries as they ship, bundled with the reporter they import.
const built = buildSync({
    stdin: { contents: ['RootBoundary', 'ErrorBoundary', 'LayerBoundary'].map((b) => `export { default as ${b} } from './src/components/${b}.jsx';`).join('\n') + "\nexport * from './src/utils/errorReport.js';", resolveDir: fileURLToPath(ROOT), loader: 'js' },
    bundle: true, write: false, format: 'esm', jsx: 'automatic', external: ['react', 'react/jsx-runtime'],
}).outputFiles[0].text.replace(/from "(react(?:\/jsx-runtime)?)"/g, (_, p) => `from "${import.meta.resolve(p)}"`);
const SCREEN = await import(`data:text/javascript,${encodeURIComponent(built)}`);
const HOST = 'https://accelerep.netlify.app';
const page = (S, dsn = DSN, host = 'accelerep.netlify.app', orgOf = () => 'org_a') => {
    const got = [], on = {};
    globalThis.location = { host, origin: HOST };
    globalThis.window = { addEventListener: (k, f) => { on[k] = f; } };
    globalThis.fetch = async (u, i) => { got.push({ u, i, ev: eventIn(i.body) }); return {}; };
    return { got, on, started: S.startErrorReports({ dsn, release: 'c0ffee', orgOf }) };
};
const thrown = (line, name = 'TypeError', message = "Cannot read properties of undefined (reading 'zoe')") => Object.assign(new Error(message), { name, stack: `${name}: ${message}\n    at Xe (${HOST}/assets/index-A.js:${line}:9)` });

test('ER6 THE SCREENS: each boundary\'s crash and an error nothing caught, once each; noise never', () => {
    const off = page(SCREEN, '');
    assert.equal(off.started, false); assert.deepEqual(off.on, {});
    new SCREEN.ErrorBoundary({ tabName: 'Reports' }).componentDidCatch(thrown(1), { componentStack: '' });
    assert.equal(off.got.length, 0, 'REGRESSION: a report with no key set');
    for (const here of ['localhost:8888', '127.0.0.1:5173', 'localhost']) assert.equal(page(SCREEN, DSN, here).started, false, `REGRESSION: ${here} reports with the dev site's key`);
    const { got, on, started } = page(SCREEN);
    assert.equal(started, true);
    for (const [B, props] of [['RootBoundary', {}], ['ErrorBoundary', { tabName: 'Reports' }], ['LayerBoundary', {}]]) {
        const b = new SCREEN[B](props); b.setState = () => {};
        b.componentDidCatch(thrown(1), { componentStack: '' }); b.componentDidCatch(thrown(1), { componentStack: '' });
    }
    assert.deepEqual(got.map((g) => g.ev.exception.values[0].value), ['the whole app', 'Reports', 'a panel or window'].map((w) => `${w}: TypeError, a value was missing`));
    assert.deepEqual([got[0].ev.release, got[0].ev.tags.org, got[0].ev.environment], ['c0ffee', 'org_a', 'accelerep.netlify.app']);
    assert.deepEqual([got[0].i.credentials, got[0].i.referrerPolicy, got[0].i.headers], ['omit', 'no-referrer', undefined], 'no cookie, no page address, no header that asks for a preflight');
    on.error({ error: thrown(2) }); on.unhandledrejection({ reason: thrown(3) });
    assert.equal(got.length, 5);
    on.unhandledrejection({ reason: thrown(4, 'TypeError', 'Failed to fetch') }); on.unhandledrejection({ reason: thrown(5, 'AbortError', 'The user aborted a request.') });
    on.error({ error: Object.assign(new Error('x'), { stack: 'Error: x\n    at a (chrome-extension://abc/a.js:1:1)' }) }); on.error({ error: null }); on.unhandledrejection({ reason: PLANT });
    assert.equal(got.length, 5, 'REGRESSION: an extension, an offline phone or a request given up is reported');
    on.unhandledrejection({ reason: thrown(6, 'TypeError', 'x.refetch is not a function') });
    assert.equal(got.length, 6, 'a fault of ours that only names a fetch');
    for (let i = 10; i < 30; i++) on.error({ error: thrown(i) });
    assert.equal(got.length, SCREEN.PAGE_REPORTS, 'a page load sends no more');
});

test('ER7 DBFETCH: a 5xx no function of ours answered is reported, by the function\'s name alone, and the caller still reads it', async () => {
    const S = await import('../src/utils/errorReport.js'), { dbFetch, setRequestOrg, requestOrg } = await import('../src/utils/storage.js');
    const { got } = page(S, DSN, undefined, requestOrg), post = globalThis.fetch;
    const as = async (status, body) => { globalThis.fetch = async (u, i) => (String(u).startsWith('/') ? new Response(body, { status }) : post(u, i)); const r = await dbFetch(`/.netlify/functions/accounts?q=${encodeURIComponent(PLANT)}`, { method: 'PUT' }); const text = await r.text(); await turns(); return text; };
    try {
        assert.equal(await as(504, '<html>Inactivity Timeout</html>'), '<html>Inactivity Timeout</html>', 'the caller\'s copy');
        assert.deepEqual(got.map((g) => [g.ev.exception.values[0].type, g.ev.exception.values[0].value, g.ev.tags.method]), [['Function did not answer', 'accounts: answered 504', 'PUT']]);
        assert.ok(!/zebra/i.test(got[0].i.body), 'REGRESSION: the address past the function\'s name');
        await as(500, '{"error":"Internal server error","requestId":"x"}'); await as(503, '{"error":"Clerk could not be reached."}'); await as(409, '<html>'); await as(200, '{}');
        assert.equal(got.length, 1, 'REGRESSION: a refusal, or a 500 the function reported itself, is reported by the screen');
        await as(502, '{"errorType":"Runtime.ImportModuleError","errorMessage":"Zebra"}');
        assert.equal(got.at(-1).ev.exception.values[0].value, 'accounts: answered 502', 'a function that crashed before our code ran');
        setRequestOrg('org_asked');
        globalThis.fetch = async (u, i) => { if (!String(u).startsWith('/')) return post(u, i); setRequestOrg('org_next'); return new Response('', { status: 504 }); };
        await dbFetch('/.netlify/functions/quotes', { method: 'PUT' }); await turns();
        assert.equal(got.at(-1).ev.tags.org, 'org_asked', 'REGRESSION: the report names the org switched to while the request was out');
    } finally { setRequestOrg(null); S.startErrorReports({ dsn: '' }); }
    const main = read('src/main.jsx');
    assert.ok(main.includes('startErrorReports({ dsn: import.meta.env.VITE_SENTRY_DSN, release: import.meta.env.VITE_RELEASE, orgOf: requestOrg });'));
    assert.ok(main.includes('startErrorReports({') && main.indexOf('startErrorReports({') < main.indexOf('ReactDOM.createRoot('), 'on before the first screen is drawn');
    assert.ok(read('netlify.toml').includes('command = "VITE_RELEASE=$COMMIT_REF npm run build"'));
});
