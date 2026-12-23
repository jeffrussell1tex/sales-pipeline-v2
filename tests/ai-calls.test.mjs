// tests/ai-calls.test.mjs
//
// State §0.422, guide §18b236 — what the app asks of Claude, the lead model's training and the recommendation log (the
// batch plan's step 76). A report sentence Claude never answered was a 500 with no row in the log, though it had left the
// app; Train now wrote a large org's scores one after another, past its function's time; the log judged and counted the
// overdue-task job's rows as recommendations. The real handlers run here, on the gate matrix's engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ROOT, ask, load } from './gates/engine.mjs';
import { ATTEMPT_MS } from '../src/utils/aiCall.js';
import { trainNowMessage } from '../src/utils/leadScoringDefaults.js';
import { NOT_RECOMMENDED } from '../src/utils/nextSteps.js';

const G = globalThis.__gates;
const fn = (f) => import(new URL(`netlify/functions/${f}.mjs`, ROOT).href);
const KEY = { SETTINGS_ENCRYPTION_KEY: 'ai-calls' };
const sealed = async (text) => { const was = process.env.SETTINGS_ENCRYPTION_KEY; Object.assign(process.env, KEY); try { return (await fn('crypto')).encrypt(text); } finally { if (was === undefined) delete process.env.SETTINGS_ENCRYPTION_KEY; else process.env.SETTINGS_ENCRYPTION_KEY = was; } };
// One request of a function: { status, body, detail }, detail the audit row's.
const asked = async (f, r) => {
    const handler = await load(f); let res;
    await ask(async (e, c) => (res = await handler(e, c)), f, { qs: {}, ...r }, 'Admin');
    return { status: res.statusCode, body: JSON.parse(res.body || 'null'), detail: G.ops.filter((o) => o.kind === 'insert' && typeof o.given?.detail === 'string').map((o) => o.given.detail) };
};

test('AC1 a sentence Claude never answered, or not in its time, is answered and logged as one it refused is — with why, never the key — RUN', async () => {
    const row = { orgId: 'org_a', extra: { aiReportPromptsEnabled: true, anthropicApiKey: await sealed('sk-ant-own') } };
    const was = globalThis.fetch, realTimeout = AbortSignal.timeout; let sent, limit;
    const answering = async (reply) => {
        globalThis.fetch = async (url, init) => { sent = init; return reply(); };
        AbortSignal.timeout = (ms) => { limit = ms; return new AbortController().signal; };
        try { return await asked('report-prompt', { method: 'POST', body: { prompt: 'deals by stage' }, env: KEY, rows: { settings: [row], users: [] } }); } finally { globalThis.fetch = was; AbortSignal.timeout = realTimeout; }
    };
    const json = (status, body) => new Response(JSON.stringify(body), { status }), named = (name) => Object.assign(new Error('x'), { name });
    const tool = { type: 'tool_use', name: 'set_report', input: { source: 'Opportunities', name: 'Deals', dims: ['stage'], metrics: ['count'] } };
    const says = async (reply, body, why) => {
        const r = await answering(reply);
        assert.deepEqual([r.status, r.body, r.detail.length], [200, body, 1], why);
        assert.ok(r.detail[0].endsWith(` · the workspace’s key · ${why}`), r.detail[0]);
        assert.ok(!r.detail[0].includes('sk-ant'), 'never the key');
    };
    const error = (status) => ({ unavailable: true, reason: 'error', ...(status && { status }) });
    await says(() => { throw new TypeError('fetch failed'); }, error(), 'error · network: TypeError');
    await says(() => { throw named('TimeoutError'); }, error(), 'error · no answer in its time');
    await says(() => ({ ok: true, status: 200, json: async () => { throw named('TimeoutError'); } }), error(), 'error · no answer in its time');
    await says(() => ({ ok: true, status: 200, json: async () => { throw new TypeError('terminated'); } }), error(), 'error · network: TypeError');
    await says(() => json(401, { error: { type: 'authentication_error', message: 'invalid key sk-ant-own' } }), error(401), 'error · 401 authentication_error: invalid key [key]');
    await says(() => json(529, { error: { type: 'overloaded_error', message: 'Overloaded' } }), error(529), 'error · 529 overloaded_error: Overloaded');
    await says(() => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('x'); } }), { unavailable: true, reason: 'unreadable' }, 'unreadable');
    await says(() => json(200, { stop_reason: 'refusal', stop_details: { category: 'cyber' }, content: [] }), { unavailable: true, reason: 'refused' }, 'declined (cyber)');
    await says(() => json(200, { stop_reason: 'max_tokens', content: [tool] }), { unavailable: true, reason: 'unreadable' }, 'unreadable · stopped at max_tokens');
    const read = await answering(() => json(200, { stop_reason: 'tool_use', content: [tool] }));
    assert.deepEqual([read.body.readBy, read.detail[0].endsWith('· read')], ['claude', true]);
    assert.ok(sent.signal instanceof AbortSignal && limit === ATTEMPT_MS, 'REGRESSION: a request that is never answered holds the function until it is stopped');
});

test('AC2 every request to Anthropic takes its headers from the one helper: the key as Authorization: Bearer', async () => {
    const { anthropicHeaders } = await import('../src/utils/aiCall.js');
    assert.deepEqual(anthropicHeaders('sk-1'), { 'Content-Type': 'application/json', Authorization: 'Bearer sk-1', 'anthropic-version': '2023-06-01' });
    let asks = 0;
    for (const f of readdirSync(new URL('netlify/functions', ROOT)).filter((x) => x.endsWith('.mjs'))) {
        const s = readFileSync(new URL(`netlify/functions/${f}`, ROOT), 'utf8');
        assert.ok(!/['"]x-api-key['"]|anthropic-version/.test(s), `${f} writes its own headers`);
        const n = (s.match(/fetch\('https:\/\/api\.anthropic\.com/g) || []).length; asks += n;
        assert.equal((s.match(/headers: anthropicHeaders\(apiKey\),/g) || []).length, n, f);
    }
    assert.equal(asks, 3);
});

// ── The lead model ──
const LEADS = Array.from({ length: 45 }, (_, i) => ({ id: 'l' + i, orgId: 'org_a', firstName: 'A', lastName: 'B', email: i % 2 ? 'a@x.test' : '', company: i % 3 ? 'C' : '', status: i % 2 ? 'Converted' : 'Dead', source: i % 2 ? 'Web' : 'Event' }));
const RULES = { predictive: { enabled: true, minClosedRecords: 1 } };
const leadRows = (onWrite = () => [], stored = () => [{ id: 's' }], again = []) => { let reads = 0; return (op) => {
    if (op.table === 'leads') return op.kind === 'update' ? onWrite(op) : op.kind === 'select' ? LEADS : [];
    if (op.table === 'settings') return op.kind === 'update' ? stored() : op.kind === 'select' ? (reads++ ? again : [{ id: 's', extra: { leadScoring: RULES }, asRead: '{}' }]) : [];
    return [];
}; };
test('AC3 an org\'s scores are written twenty at once, each lead once and in the org; past Train now\'s time the rest wait for tonight, and it says so — RUN', async () => {
    const { scoreOrg, WRITES_AT_ONCE } = await fn('score-leads-batch');
    let live = 0, most = 0, writes = 0;
    G.ops = []; G.sql = true;
    G.rows = leadRows(async () => { writes++; most = Math.max(most, ++live); await new Promise((r) => setImmediate(r)); live--; return []; });
    const all = await scoreOrg('org_a', { force: true });
    const wrote = G.ops.filter((o) => o.kind === 'update' && o.table === 'leads').map((o) => o.sql()); G.sql = false;
    assert.deepEqual([all.leadsUpdated, all.leadsFailed, all.leadsLeft, writes, most, WRITES_AT_ONCE], [45, 0, 0, 45, 20, 20], 'REGRESSION: one lead written after another');
    assert.deepEqual([...new Set(wrote.map((s) => s.params.find((p) => /^l\d+$/.test(p))))].length, 45, 'each lead once');
    assert.ok(wrote.every((s) => s.params.includes('org_a')), 'in the org');
    // A group that fails whole: nothing more is asked. One that fails in part: the rest go on.
    G.ops = []; writes = 0; G.rows = leadRows(() => { if (++writes <= 20) throw new Error('TEST down'); return []; });
    const down = await scoreOrg('org_a', { force: true });
    assert.deepEqual([down.leadsUpdated, down.leadsFailed, down.leadsLeft, writes], [0, 20, 25, 20]);
    // Its time over after the first twenty.
    const now = Date.now;
    const timed = async (late) => { writes = 0; Date.now = () => now() + (writes >= 20 ? late : 0); try { return await asked('train-lead-model', { method: 'POST', rows: leadRows(() => { writes++; return []; }) }); } finally { Date.now = now; } };
    const late = await timed(41_000), fine = await timed(30_000);
    assert.deepEqual([late.status, late.body.ok, late.body.leadsUpdated, late.body.leadsLeft, late.body.leadsFailed], [200, true, 20, 25, 0], 'REGRESSION: the function is stopped over a model it stored');
    assert.ok(late.detail[0].endsWith('· 20 leads re-scored · 25 not re-scored yet'), late.detail[0]);
    assert.deepEqual([trainNowMessage(late.body).ok, trainNowMessage(late.body).text.endsWith("25 leads not scored again yet — press Train now again to go on, or tonight's run will.")], [true, true]);
    assert.ok(trainNowMessage({ ...late.body, leadsLeft: 1 }).text.includes('1 lead not scored'));
    assert.deepEqual([fine.body.leadsUpdated, fine.body.leadsLeft, /yet|saved/.test(fine.detail[0]), /tonight/.test(trainNowMessage(fine.body).text)], [45, 0, false, false]);
    // Some of them not saved too: the row says each.
    writes = 0; const part = await asked('train-lead-model', { method: 'POST', rows: leadRows(() => { if (++writes <= 20) throw new Error('TEST down'); return []; }) });
    assert.ok(part.detail[0].endsWith('· 0 leads re-scored · 20 could not be saved · 25 not re-scored yet'), part.detail[0]);
    // The night's own time: the org part done, and the ones never reached, are counted, and the run is not ok.
    const rows = leadRows(() => { writes++; return []; }), orgs = (op) => (op.table === 'leads' && Object.keys(op.fields || {}).join() === 'orgId' ? ['org_a', 'org_b', 'org_c'].map((orgId) => ({ orgId })) : rows(op));
    writes = 0; Date.now = () => now() + (writes >= 20 ? 25_000 : 0);
    try { const night = await asked('score-leads-batch', { method: 'POST', env: { JOBS_ENABLED: 'true' }, rows: orgs }); assert.deepEqual([night.status, night.body], [500, { ok: false, orgsProcessed: 1, leadsUpdated: 20, modelsTrained: 1, orgsFailed: 3 }], 'REGRESSION: the night is stopped with nothing said'); } finally { Date.now = now; }
});
test('AC4 rules changed while it trained: the ones that stand now are answered with their token, so the page can show and save them — RUN', async () => {
    const theirs = { predictive: { enabled: true, minClosedRecords: 99 } };
    const r = await asked('train-lead-model', { method: 'POST', rows: leadRows(undefined, () => [], [{ extra: { leadScoring: theirs, revs: { leadScoring: 't9', teams: 'x' } } }]) });
    assert.deepEqual([r.body.ok, r.body.reason, r.body.leadScoring, r.body.revs], [false, 'config-changed', theirs, { leadScoring: 't9' }], 'REGRESSION: the page keeps the old rules, and its next save is refused');
    const none = await asked('train-lead-model', { method: 'POST', rows: leadRows(undefined, () => [], [{ extra: { leadScoring: theirs } }]) });
    assert.deepEqual(none.body.revs, {});
});

test('AC5 the recommendation log: the overdue tasks\' rows and the renewal ledger\'s are listed to no one and judged by nothing — RUN', async () => {
    assert.deepEqual([...NOT_RECOMMENDED], ['taskOverdue', 'taskReminder']);
    // Each is a type its job writes: a job that renames it would have its rows listed again.
    for (const [f, t] of [['pipeline-alerts', "await logAlert(orgId, assignee.name, 'taskOverdue',"], ['task-reminders', "actionType:    'taskReminder',"]]) assert.ok(readFileSync(new URL(`netlify/functions/${f}.mjs`, ROOT), 'utf8').includes(t), f);
    const { judgePending } = await fn('recommendation-log');
    G.ops = []; G.sql = true; G.rows = () => [];
    await judgePending('org_a', null, new Date('2026-12-22T12:00:00Z'));
    const judged = G.ops.find((o) => o.table === 'recommendation_log').sql(); G.sql = false;
    assert.match(judged.text, /"action_type" not like \$\d+ and "recommendation_log"\."action_type" not in \(\$\d+, \$\d+\)/);
    assert.ok(['renewal%', 'taskOverdue', 'taskReminder', 'org_a'].every((p) => judged.params.includes(p)));
});
