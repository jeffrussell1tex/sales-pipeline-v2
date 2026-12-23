// tests/webhook-subs.test.mjs — THE GUARD for a webhook subscription (state §0.347; guide §18b177; OPEN_ITEMS §1 item 7.6,
// batch C; Jeff, 9 Dec: "Check where it connects", "Error, say the status", "4 s, pause after 10"):
//   WB1 what a create or an edit may write — the one rule (src/utils/webhookSubs.js subscriptionWriteOf): only what the
//       body names, an address named anew checked by checkDestination and stored as it checked it, a held one never asked.
//   WB2 how a subscription stands — subscriptionStatusOf: paused by its failures, paused, refused, failing, active, never;
//       a row recorded before §0.347 (its status alone) read by its status.
//   WB3 the record of one post — webhooks.mjs recordSetOf, as SQL: delivered clears the count (never a pause's), our own
//       lookup failure said but not counted, a counted failure counts in SQL and pauses at MAX_CONSECUTIVE_FAILURES.
//   WB4 WIRING — the endpoint, its screen and the Settings card read the one rule; one event list; no "Send test event".
//   WB5 dispatchWebhook RUN on the gate engine's stand-in database (tests/gates/engine.mjs — nothing reaches a database or
//       the network; the sender's network leg answered by G.outbound): one post per active subscription naming the event,
//       each recorded on its row, its org and the address it was sent to; a held address the rule refuses never reaches
//       the leg; the record that paused it, and only it, writes the `webhook.paused` audit row, naming the host alone.
//       Against the real database: tests/integration/webhook-subs.itest.mjs.
//   WB6 the endpoint RUN on the engine: a body that is not JSON, not an object or refused by the rule is a 400 in words,
//       nothing written; a resume's count, words and pause decided in its own SQL; a new address clears its record; the
//       PUT answers the row as stored, never the secret.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PgDialect } from 'drizzle-orm/pg-core';
import {
    WEBHOOK_EVENTS, subscriptionWriteOf, subscriptionStatusOf, subscriptionFailing, bodyRefusal, REFUSED_REMEDY, FAILING_KINDS,
    RESUMED_WORDS, DELIVERY_TERMS,
} from '../src/utils/webhookSubs.js';
import { checkDestination } from '../src/utils/outboundUrl.js';
import { MAX_CONSECUTIVE_FAILURES, DELIVERY_TIMEOUT_MS, pausedWords, outboundSentence } from '../src/utils/outboundOutcome.js';
import { COLUMN_MAX } from '../src/utils/columnFit.js';
import { ROOT } from './gates/engine.mjs';

const G = globalThis.__gates;
G.sql = true;   // each statement rendered as drizzle writes it
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, `missing: ${a}`); const j = s.indexOf(b, i + a.length); assert.ok(j >= 0, `missing: ${b}`); return s.slice(i, j); };

const OK_URL = 'https://hooks.example.com/accelerep';
const STORED = Object.freeze({ id: 'wh_1', name: 'Zapier', targetUrl: OK_URL, eventTypes: ['lead.created'], active: true });

// ── WB1 the write rule ───────────────────────────────────────────────────────
test('WB1: a create names a name, an address the rule takes (stored as it checked it) and known events, each once', () => {
    const made = subscriptionWriteOf({ name: '  Zapier  ', targetUrl: ' https://Hooks.Example.com ', eventTypes: ['lead.created', 'opportunity.won'] }, null);
    assert.deepEqual(made, { ok: true, value: { name: 'Zapier', targetUrl: 'https://hooks.example.com/', eventTypes: ['lead.created', 'opportunity.won'] } });
    const bad = (body, error) => assert.deepEqual(subscriptionWriteOf(body, null), { ok: false, status: 400, error }, JSON.stringify(body));
    const good = { name: 'Z', targetUrl: OK_URL, eventTypes: ['lead.created'] };
    bad({ ...good, name: undefined }, 'Name is required.');
    bad({ ...good, name: '   ' }, 'Name is required.');
    bad({ ...good, name: 7 }, 'Name is required.');
    bad({ ...good, name: 'x'.repeat(COLUMN_MAX['webhook_subscriptions.name'] + 1) }, 'Name can be at most 255 characters.');
    assert.equal(subscriptionWriteOf({ ...good, name: '😀'.repeat(255) }, null).ok, true, 'a character is a code point');
    for (const url of [undefined, null, '', 'http://hooks.example.com/', 'https://user:pw@hooks.example.com/', 'https://localhost/', 'https://10.0.0.1/', 'https://hooks.example.com:80/', 'https://erp.example.test/'])
        bad({ ...good, targetUrl: url }, checkDestination(url).error);
    bad({ ...good, eventTypes: [] }, 'Select at least one event.');
    bad({ ...good, eventTypes: 'lead.created' }, 'Select at least one event.');
    bad({ ...good, eventTypes: ['lead.created', 'lead.made'] }, 'Unknown event type(s): lead.made');
    bad({ ...good, eventTypes: [{ x: 1 }] }, 'Unknown event type(s): {"x":1}');
    bad({ ...good, eventTypes: ['lead.created', 'lead.created'] }, 'An event is named twice.');
    bad({ ...good, active: 'yes' }, 'Active must be true or false.');
    assert.deepEqual(subscriptionWriteOf({ ...good, active: false }, null).value, { name: 'Z', targetUrl: 'https://hooks.example.com/accelerep', eventTypes: ['lead.created'] }, 'a create starts active: its body\'s flag is not written');
    for (const body of [null, [], 'x', 3]) bad(body, 'The request body is not a JSON object.');
    assert.equal(bodyRefusal({}), null);
});

test('WB1: an edit writes only what it names; a null is named and refused; a held address is never asked again, nor written', () => {
    assert.deepEqual(subscriptionWriteOf({ id: 'wh_1', active: false }, STORED), { ok: true, value: { active: false } });
    assert.deepEqual(subscriptionWriteOf({ id: 'wh_1' }, STORED), { ok: true, value: {} });
    assert.deepEqual(subscriptionWriteOf({ id: 'wh_1', name: ' New ' }, STORED), { ok: true, value: { name: 'New' } });
    assert.deepEqual(subscriptionWriteOf({ id: 'wh_1', name: null }, STORED), { ok: false, status: 400, error: 'Name is required.' });
    assert.deepEqual(subscriptionWriteOf({ id: 'wh_1', eventTypes: null }, STORED), { ok: false, status: 400, error: 'Select at least one event.' });
    // A held address the rule now refuses (stored before it) is never asked again: an Admin can still pause or rename it.
    const old = { ...STORED, targetUrl: 'https://localhost:3000/hook' };
    assert.deepEqual(subscriptionWriteOf({ id: 'wh_1', targetUrl: 'https://localhost:3000/hook', active: false }, old), { ok: true, value: { active: false } });
    assert.deepEqual(subscriptionWriteOf({ id: 'wh_1', targetUrl: OK_URL }, STORED), { ok: true, value: {} }, 'the same address: not written');
    assert.deepEqual(subscriptionWriteOf({ id: 'wh_1', targetUrl: 'https://HOOKS.example.com/accelerep' }, STORED), { ok: true, value: {} }, 'the same once parsed');
    assert.deepEqual(subscriptionWriteOf({ id: 'wh_1', targetUrl: 'https://other.example.com/x' }, STORED), { ok: true, value: { targetUrl: 'https://other.example.com/x' } });
    assert.deepEqual(subscriptionWriteOf({ id: 'wh_1', targetUrl: 'https://127.0.0.1/x' }, STORED), { ok: false, status: 400, error: checkDestination('https://127.0.0.1/x').error });
});

// ── WB2 how a subscription stands ────────────────────────────────────────────
test('WB2: every kind, by its stored row; the reason in fixed words; a row recorded before §0.347 read by its status', () => {
    const at = '2026-12-01T10:00:00.000Z';
    const of = (row) => subscriptionStatusOf({ ...STORED, ...row });
    assert.deepEqual(of({}), { kind: 'never', label: 'Never fired', reason: null });
    assert.deepEqual(of({ lastFiredAt: at, lastStatus: 204 }), { kind: 'active', label: 'Active', reason: null });
    // The stored subscription on the shared database (read 9 Dec, SELECT only): 404, recorded before §0.347, no words.
    assert.deepEqual(of({ lastFiredAt: '2026-09-14T00:00:00.000Z', lastStatus: 404, lastError: null, failures: null, pausedAt: null }),
        { kind: 'failing', label: 'Failing', reason: 'The endpoint answered 404' });
    assert.deepEqual(of({ lastFiredAt: at, lastStatus: 0 }), { kind: 'failing', label: 'Failing', reason: 'The last post was not answered' }, 'the old record of a post that threw');
    assert.deepEqual(of({ lastFiredAt: at, lastStatus: 302 }).reason, outboundSentence({ outcome: 'answered', status: 302 }));
    const words = outboundSentence({ outcome: 'unknown', why: 'deadline' });
    assert.deepEqual(of({ lastFiredAt: at, lastStatus: 0, lastError: words, failures: 3 }), { kind: 'failing', label: 'Failing', reason: words });
    assert.deepEqual(of({ active: false }), { kind: 'paused', label: 'Paused', reason: null });
    const paused = pausedWords(words);
    assert.deepEqual(of({ active: false, pausedAt: at, lastError: paused, failures: MAX_CONSECUTIVE_FAILURES }),
        { kind: 'paused-failing', label: 'Paused', reason: `${paused}. Resume to send again.` });
    assert.equal(of({ active: false, pausedAt: at, lastError: null }).reason, `${pausedWords('not recorded')}. Resume to send again.`);
    const refused = of({ targetUrl: 'https://192.168.1.4/hook', lastFiredAt: at, lastStatus: 200 });
    assert.deepEqual(refused, { kind: 'refused', label: 'Not sent', reason: `${checkDestination('https://192.168.1.4/hook').error} ${REFUSED_REMEDY}` });
    // Review fix: a refused address paused — by its own failures or by an Admin — is told the remedy that works, never
    // "Resume to send again" (a resume would only refuse again), and counts as not delivering.
    for (const more of [{ active: false, pausedAt: at, lastError: paused }, { active: false }])
        assert.deepEqual(of({ targetUrl: 'https://192.168.1.4/hook', ...more }), { ...refused, label: 'Paused' }, JSON.stringify(more));
    // Review fix: resumed since its last post failed — a count (0), no words — reads as sending again, never by the
    // fallback for a row recorded before §0.347 (failures none), and is not counted as failing.
    for (const lastStatus of [0, 500, 302])
        assert.deepEqual(of({ lastFiredAt: at, lastStatus, failures: 0, lastError: null, pausedAt: null }), { kind: 'resumed', label: 'Active', reason: RESUMED_WORDS });
    assert.equal(subscriptionFailing({ ...STORED, lastFiredAt: at, lastStatus: 0, failures: 0 }), false);
    assert.equal(of({ lastFiredAt: at, lastStatus: 0, failures: null }).kind, 'failing', 'a row no post has recorded on since: by its status');
    assert.equal(subscriptionStatusOf(null).kind, 'never');
    // Failing is three kinds — the screen's callout and the Settings card count the same rows.
    assert.deepEqual([...FAILING_KINDS], ['refused', 'failing', 'paused-failing']);
    assert.deepEqual([{}, { lastFiredAt: at, lastStatus: 500 }, { active: false }, { active: false, pausedAt: at }, { targetUrl: 'https://localhost/' }, { lastFiredAt: at, lastStatus: 200 }]
        .map((r) => subscriptionFailing({ ...STORED, ...r })), [false, true, false, true, true, false]);
});

// ── WB3 the record of one post, as SQL ───────────────────────────────────────
// recordSetOf is the function's own, imported over the engine's stand-in database (no statement runs in WB3).
const { recordSetOf, dispatchWebhook, handler } = await import(new URL('netlify/functions/webhooks.mjs', ROOT).href);
const dialect = new PgDialect();
const sqlOf = (v) => (v && typeof v === 'object' && 'queryChunks' in v ? dialect.sqlToQuery(v) : v);
const AT = new Date('2026-12-09T12:00:00.000Z');

test('WB3: delivered — the status recorded, the count and its words cleared unless its own failures paused it; never the flag', () => {
    const set = recordSetOf({ outcome: 'answered', status: 202 }, AT);
    assert.deepEqual(Object.keys(set).sort(), ['failures', 'lastError', 'lastFiredAt', 'lastStatus', 'updatedAt']);
    assert.deepEqual([set.lastStatus, set.lastFiredAt, set.updatedAt], [202, AT, AT]);
    const f = sqlOf(set.failures), e = sqlOf(set.lastError);
    assert.match(f.sql, /^case when \("webhook_subscriptions"\."paused_at" is not null and not "webhook_subscriptions"\."active"\) then "webhook_subscriptions"\."failures" else 0 end$/);
    assert.match(e.sql, /^case when \(.+\) then "webhook_subscriptions"\."last_error" else null end$/);
});

test('WB3: our own lookup failed — said, never counted; a pause\'s words kept', () => {
    const sent = { outcome: 'unreached', why: 'lookup' };
    const set = recordSetOf(sent, AT);
    assert.deepEqual(Object.keys(set).sort(), ['lastError', 'lastFiredAt', 'lastStatus', 'updatedAt'], 'no count, no flag, no pause');
    assert.equal(set.lastStatus, 0);
    const e = sqlOf(set.lastError);
    assert.match(e.sql, /^case when \(.+\) then "webhook_subscriptions"\."last_error" else \$1 end$/);
    assert.deepEqual(e.params, [outboundSentence(sent)]);
});

test('WB3: a counted failure counts in SQL and pauses at MAX_CONSECUTIVE_FAILURES — the limit a parameter, the words the one rule\'s', () => {
    for (const [sent, status] of [[{ outcome: 'answered', status: 500 }, 500], [{ outcome: 'answered', status: 301 }, 301], [{ outcome: 'unknown', why: 'deadline' }, 0], [{ outcome: 'refused', why: 'address' }, 0], [{ outcome: 'unreached', why: 'connect' }, 0]]) {
        const set = recordSetOf(sent, AT);
        assert.deepEqual(Object.keys(set).sort(), ['active', 'failures', 'lastError', 'lastFiredAt', 'lastStatus', 'pausedAt', 'updatedAt'], JSON.stringify(sent));
        assert.equal(set.lastStatus, status);
        assert.equal(sqlOf(set.failures).sql, 'coalesce("webhook_subscriptions"."failures", 0) + 1');
        const crossing = '("webhook_subscriptions"."active" and coalesce("webhook_subscriptions"."failures", 0) + 1 >= $1)';
        const e = sqlOf(set.lastError);
        assert.equal(e.sql, `case when ("webhook_subscriptions"."paused_at" is not null and not "webhook_subscriptions"."active") then "webhook_subscriptions"."last_error" when ${crossing} then $2 else $3 end`);
        assert.deepEqual(e.params, [MAX_CONSECUTIVE_FAILURES, pausedWords(outboundSentence(sent)), outboundSentence(sent)]);
        const a = sqlOf(set.active), p = sqlOf(set.pausedAt);
        assert.equal(a.sql, `case when ${crossing} then false else "webhook_subscriptions"."active" end`);
        assert.equal(p.sql, `case when ${crossing} then now() else "webhook_subscriptions"."paused_at" end`);
        assert.deepEqual([a.params, p.params], [[MAX_CONSECUTIVE_FAILURES], [MAX_CONSECUTIVE_FAILURES]]);
    }
});

// ── WB5 dispatchWebhook RUN ──────────────────────────────────────────────────
const ORG = 'org_a';
const subOf = (more = {}) => ({ id: 'wh_1', orgId: ORG, name: 'Zapier', targetUrl: 'https://hooks.example.com/k/s3cret?token=1', eventTypes: ['lead.created'],
    secret: 'whsec_' + 'a'.repeat(48), active: true, failures: 0, lastError: null, pausedAt: null, ...more });
const flat = (s) => s.replace(/\s+/g, ' ').trim();

async function dispatch(subs, answer, { paused = false } = {}) {
    G.ops = [];
    G.rows = (op) => {
        if (op.kind === 'select' && op.table === 'webhook_subscriptions') return subs;
        if (op.kind === 'update' && op.table === 'webhook_subscriptions') return [{ justPaused: paused }];
        return [];
    };
    const posts = [];
    G.outbound = (u, init) => { posts.push({ url: u.href, init }); return typeof answer === 'function' ? answer(u) : answer; };
    try {
        const out = await dispatchWebhook(ORG, 'lead.created', { id: 'lead_1' });
        const pick = (kind, table) => G.ops.filter((o) => o.kind === kind && o.table === table);
        return { out, posts, selects: pick('select', 'webhook_subscriptions'), updates: pick('update', 'webhook_subscriptions'), audits: pick('insert', 'audit_log') };
    } finally { G.outbound = null; G.rows = {}; }
}

test('WB5: one signed post per active subscription naming the event, through the one sender; each recorded on its row, org and address', async () => {
    const r = await dispatch([subOf(), subOf({ id: 'wh_2', targetUrl: 'https://second.example.com/h', eventTypes: ['opportunity.won'] }), subOf({ id: 'wh_3', targetUrl: 'https://third.example.com/h', eventTypes: ['lead.created', 'task.completed'] })],
        { outcome: 'answered', status: 204 });
    assert.equal(r.out, undefined, 'it never throws, and answers nothing');
    assert.match(flat(r.selects[0].sql().text), /where \("webhook_subscriptions"\."org_id" = \$1 and "webhook_subscriptions"\."active" = \$2\)/);
    assert.deepEqual(r.posts.map((p) => p.url).sort(), ['https://hooks.example.com/k/s3cret?token=1', 'https://third.example.com/h']);
    const p = r.posts.find((x) => x.url.startsWith('https://hooks.'));
    assert.match(p.init.headers['X-SPT-Signature'], /^sha256=[0-9a-f]{64}$/);
    assert.equal(p.init.headers['X-SPT-Event'], 'lead.created');
    assert.deepEqual(JSON.parse(p.init.body).data, { id: 'lead_1' });
    assert.equal(r.updates.length, 2);
    for (const u of r.updates) {
        assert.equal(u.given.lastStatus, 204);
        const q = u.sql();
        assert.match(flat(q.text), /where \("webhook_subscriptions"\."id" = \$\d+ and "webhook_subscriptions"\."org_id" = \$\d+ and "webhook_subscriptions"\."target_url" = \$\d+\)/,
            'REGRESSION: a post in flight across an edit records on the edited row');
        assert.ok(q.params.includes(ORG));
    }
    assert.ok(r.updates[0].sql().params.some((v) => v === 'https://hooks.example.com/k/s3cret?token=1' || v === 'https://third.example.com/h'));
    assert.equal(r.audits.length, 0, 'nothing paused, no audit row');
});

test('WB5: a held address the rule refuses never reaches the network leg — recorded as a counted failure in fixed words', async () => {
    for (const url of ['https://127.0.0.1/hook', 'https://localhost:3000/x', 'http://hooks.example.com/']) {
        const r = await dispatch([subOf({ targetUrl: url })], { outcome: 'answered', status: 200 });
        assert.equal(r.posts.length, 0, `REGRESSION: posted to ${url}`);
        assert.equal(r.updates.length, 1);
        const g = r.updates[0].given;
        assert.equal(g.lastStatus, 0);
        assert.ok('failures' in g && 'active' in g, 'counted');
        assert.ok(r.updates[0].sql().params.includes('Not sent — the address is not allowed'));
    }
});

test('WB5: the record that paused it — and only it — writes webhook.paused, naming the host and the words, never the path or query', async () => {
    const r = await dispatch([subOf({ failures: 9 })], { outcome: 'answered', status: 500 }, { paused: true });
    assert.equal(r.audits.length, 1);
    const a = r.audits[0].given;
    assert.equal(a.action, 'webhook.paused');
    assert.equal(a.orgId, ORG);
    assert.equal(a.entityId, 'wh_1');
    assert.equal(a.userId, null, 'no member did it');
    assert.equal(a.detail, `hooks.example.com · ${pausedWords('The endpoint answered 500')}`);
    assert.ok(!JSON.stringify(a).includes('s3cret') && !JSON.stringify(a).includes('token'));
    const quiet = await dispatch([subOf({ failures: 9 })], { outcome: 'answered', status: 500 }, { paused: false });
    assert.equal(quiet.audits.length, 0, 'a record that did not cross writes none');
    const none = await dispatch([subOf({ eventTypes: ['task.completed'] })], { outcome: 'answered', status: 500 });
    assert.deepEqual([none.posts.length, none.updates.length], [0, 0], 'no subscription names the event: nothing sent, nothing recorded');
});

// ── WB6 the endpoint RUN ─────────────────────────────────────────────────────
async function send(method, body, stored = subOf(), back = null) {
    G.ops = [];
    G.auth = { userId: 'user_me', orgId: ORG, userRole: 'Admin', managedReps: [], orgRole: null, error: null };
    G.rows = (op) => {
        if (op.kind === 'select' && op.table === 'webhook_subscriptions') return stored ? [stored] : [];
        if ((op.kind === 'update' || op.kind === 'insert') && op.table === 'webhook_subscriptions') return [back || stored || {}];
        return [];
    };
    try {
        const res = await handler({ httpMethod: method, headers: {}, queryStringParameters: {}, body: typeof body === 'string' ? body : JSON.stringify(body) });
        const writes = G.ops.filter((o) => ['insert', 'update', 'delete'].includes(o.kind) && o.table === 'webhook_subscriptions');
        return { status: res.statusCode, body: JSON.parse(res.body), writes };
    } finally { G.rows = {}; }
}

test('WB6: a body that is not JSON, not an object, or refused by the rule is a 400 in words — nothing written', async () => {
    for (const method of ['POST', 'PUT']) {
        for (const [body, error] of [['{oops', 'The request body is not JSON.'], ['[1]', 'The request body is not a JSON object.'], ['null', 'The request body is not a JSON object.']]) {
            const r = await send(method, body);
            assert.deepEqual([r.status, r.body.error, r.writes.length], [400, error, 0], `${method} ${body}`);
        }
    }
    for (const [body, error] of [
        [{ name: 'x', targetUrl: 'https://10.1.2.3/h', eventTypes: ['lead.created'] }, checkDestination('https://10.1.2.3/h').error],
        [{ name: 'x', targetUrl: OK_URL, eventTypes: ['nope'] }, 'Unknown event type(s): nope'],
        [{ targetUrl: OK_URL, eventTypes: ['lead.created'] }, 'Name is required.'],
    ]) {
        const r = await send('POST', body);
        assert.deepEqual([r.status, r.body.error, r.writes.length], [400, error, 0], JSON.stringify(body));
    }
    for (const [body, error] of [
        [{ active: false }, 'Webhook id is required.'],
        [{ id: 7 }, 'Webhook id is required.'],
        [{ id: 'wh_1', rotateSecret: 'yes' }, 'rotateSecret must be true, or left out.'],
        [{ id: 'wh_1', rotateSecret: false }, 'rotateSecret must be true, or left out.'],
        [{ id: 'wh_1', targetUrl: 'https://localhost/x' }, checkDestination('https://localhost/x').error],
        [{ id: 'wh_1', active: 1 }, 'Active must be true or false.'],
    ]) {
        const r = await send('PUT', body);
        assert.deepEqual([r.status, r.body.error, r.writes.length], [400, error, 0], JSON.stringify(body));
    }
    const missing = await send('PUT', { id: 'wh_9', active: false }, null);
    assert.deepEqual([missing.status, missing.writes.length], [404, 0]);
    // Review fix: a row deleted between the PUT's read and its write — the update returns none — is a 404, never audited.
    G.ops = [];
    G.auth = { userId: 'user_me', orgId: ORG, userRole: 'Admin', managedReps: [], orgRole: null, error: null };
    G.rows = (op) => (op.kind === 'select' && op.table === 'webhook_subscriptions' ? [subOf()] : []);
    try {
        const res = await handler({ httpMethod: 'PUT', headers: {}, queryStringParameters: {}, body: JSON.stringify({ id: 'wh_1', active: false }) });
        assert.deepEqual([res.statusCode, JSON.parse(res.body).error], [404, 'Webhook not found.']);
        assert.equal(G.ops.filter((o) => o.kind === 'insert' && o.table === 'audit_log').length, 0, 'nothing audited');
    } finally { G.rows = {}; }
});

test('WB6: the GET hands each row\'s count as stored — a row no post has recorded on since §0.347 is read by its status, never as resumed', async () => {
    const OLD = subOf({ failures: null, lastError: null, pausedAt: null, lastStatus: 404, lastFiredAt: new Date('2026-09-14T00:00:00.000Z') });
    const r = await send('GET', undefined, OLD);
    assert.equal(r.status, 200);
    const [row] = r.body.webhooks;
    assert.equal(row.failures, null, 'REGRESSION: a count of 0 made up for a row that holds none');
    assert.equal(row.secret, undefined);
    assert.deepEqual(subscriptionStatusOf(row), { kind: 'failing', label: 'Failing', reason: 'The endpoint answered 404' });
    const counted = await send('GET', undefined, subOf({ failures: 0, lastStatus: 500, lastFiredAt: new Date() }));
    assert.equal(counted.body.webhooks[0].failures, 0);
});

test('WB6 (review fix): a statement that fails logs fixed words and its code — never its parameters (a signing secret, an address)', () => {
    const fn = code(read('netlify/functions/webhooks.mjs'));
    assert.ok(!/console\.\w+\([^)]*err(or)?\??\.message/.test(fn), 'REGRESSION: a statement\'s message — its parameters — logged');
    assert.ok(fn.includes("serverErrorBody({ message: `a webhooks statement failed (${err?.cause?.code ?? err?.code ?? 'no code'})` }, 'webhooks')"));
    assert.ok(!fn.includes('serverErrorBody(err'), 'REGRESSION: the error handed whole to the logger');
});

test('WB6: a create stores the address as checked and starts its count; a resume decides in SQL; a new address clears the record; the PUT answers the row', async () => {
    const made = await send('POST', { name: ' Z ', targetUrl: 'https://Hooks.Example.com/a', eventTypes: ['lead.created'] }, null, subOf({ targetUrl: 'https://hooks.example.com/a' }));
    assert.equal(made.status, 201);
    const v = made.writes[0].given;
    assert.deepEqual([v.name, v.targetUrl, v.eventTypes, v.active, v.failures], ['Z', 'https://hooks.example.com/a', ['lead.created'], true, 0]);
    assert.match(made.body.secret, /^whsec_[0-9a-f]{48}$/);

    const stored = subOf({ active: false, pausedAt: new Date(), failures: 10, lastError: 'Paused…' });
    const back = subOf({ active: true, failures: 0 });
    const resume = await send('PUT', { id: 'wh_1', active: true }, stored, back);
    assert.equal(resume.status, 200);
    const g = resume.writes[0].given;
    assert.equal(g.active, true);
    assert.equal(sqlOf(g.failures).sql, 'case when "webhook_subscriptions"."active" then "webhook_subscriptions"."failures" else 0 end');
    assert.equal(sqlOf(g.lastError).sql, 'case when "webhook_subscriptions"."active" then "webhook_subscriptions"."last_error" else null end');
    assert.equal(sqlOf(g.pausedAt).sql, 'case when "webhook_subscriptions"."active" then "webhook_subscriptions"."paused_at" else null end');
    assert.deepEqual(resume.body.webhook, JSON.parse(JSON.stringify({ ...back, secret: undefined, secretMasked: back.secret.slice(0, 12) + '••••••••', orgId: undefined })));
    assert.equal(resume.body.webhook.secret, undefined);

    const pause = await send('PUT', { id: 'wh_1', active: false });
    assert.deepEqual(Object.keys(pause.writes[0].given).sort(), ['active', 'updatedAt'], 'a pause writes its flag alone');

    const moved = await send('PUT', { id: 'wh_1', targetUrl: 'https://other.example.com/x', active: true }, stored);
    const m = moved.writes[0].given;
    assert.deepEqual([m.targetUrl, m.failures, m.lastError, m.lastStatus, m.lastFiredAt, m.pausedAt], ['https://other.example.com/x', 0, null, null, null, null], 'a new address starts fresh, whatever else it names');
    const same = await send('PUT', { id: 'wh_1', targetUrl: 'https://HOOKS.example.com/k/s3cret?token=1' });
    assert.ok(!('targetUrl' in same.writes[0].given) && !('failures' in same.writes[0].given), 'the held address, named again: its record kept');
    const rotated = await send('PUT', { id: 'wh_1', rotateSecret: true });
    assert.match(rotated.body.newSecret, /^whsec_/);
    assert.equal(rotated.writes[0].given.secret, rotated.body.newSecret);
});

// ── WB4 WIRING ───────────────────────────────────────────────────────────────
test('WB4: the endpoint — the one sender, every save through the one rule, the record held to its address, the PUT\'s resume decided in SQL', () => {
    const fn = code(read('netlify/functions/webhooks.mjs'));
    assert.equal(fn.split('await postOutbound(sub.targetUrl, {').length - 1, 1);
    assert.ok(!/\bfetch\s*\(/.test(fn) && !fn.includes('redirect'), 'no fetch, no redirect option');
    const post = between(fn, "if (event.httpMethod === 'POST') {", "if (event.httpMethod === 'PUT') {");
    const put = between(fn, "if (event.httpMethod === 'PUT') {", "if (event.httpMethod === 'DELETE') {");
    assert.ok(post.includes('const v = subscriptionWriteOf(data, null);') && put.includes('const v = subscriptionWriteOf(data, existing);'));
    assert.ok(!/startsWith\('https:\/\/'\)/.test(fn), 'REGRESSION: the old prefix check');
    assert.ok(post.includes('targetUrl:  v.value.targetUrl,') && post.includes('failures:   0,'));
    for (const p of [post, put]) assert.ok(p.includes('const { data, error: notJson } = readBody(event);'), 'a body that is not JSON is a 400');
    assert.ok(put.includes("if (!isRecordId(data?.id))") && put.includes('if (data.rotateSecret !== undefined && data.rotateSecret !== true)'));
    assert.ok(put.includes('if (v.value.active === true) {') && put.includes('updates.failures  = sql`case when ${W.active} then ${W.failures} else 0 end`;'));
    assert.ok(put.includes("if ('targetUrl' in v.value) {") && put.includes('Object.assign(updates, { failures: 0, lastError: null, lastStatus: null, lastFiredAt: null, pausedAt: null });'));
    assert.ok(put.includes('if (v.value.active === true) {') && put.indexOf('if (v.value.active === true) {') < put.indexOf('Object.assign(updates, { failures: 0,'), 'a new address wins over a resume');
    assert.ok(put.includes('webhook: subscriptionView(row),'), 'the PUT answers the row as stored');
    const record = between(fn, 'async function recordPost(orgId, sub, sent) {', '\n}\n');
    assert.ok(record.includes('.where(and(eq(W.id, sub.id), eq(W.orgId, orgId), eq(W.targetUrl, sub.targetUrl)))'), 'held to the row, its org and the address it was sent to');
    assert.ok(record.includes(".returning({ justPaused: sql`(not ${W.active} and ${W.pausedAt} = now())` });"));
    assert.ok(record.includes("action: 'webhook.paused'") && record.includes('detail: `${hostOf(sub.targetUrl)} · ${pausedWords(outboundSentence(sent))}`'), 'its audit row names the host alone');
    assert.ok(/import \{[^}]*\bWEBHOOK_EVENTS\b[^}]*\} from '\.\.\/\.\.\/src\/utils\/webhookSubs\.js';/.test(fn));
    assert.ok(!fn.includes("'spiff.claimed'"), 'the event list is not copied here');
    // Every audit row names the address by its host alone (a path or query can carry a key).
    assert.ok(!/detail: `\$\{(data|row|existing)\.targetUrl\}/.test(fn));
});

test('WB4: one event list — the screen groups it, no other file lists the events; the screen and the card read the one status rule', () => {
    const files = [...readdirSync(new URL('src/', ROOT), { recursive: true }).map((f) => 'src/' + String(f).replace(/\\/g, '/')),
        ...readdirSync(new URL('netlify/functions/', ROOT)).map((f) => 'netlify/functions/' + f)].filter((f) => /\.(m?js|jsx)$/.test(f));
    // Read by the one event only the list and its sender name (spiff-claims.mjs; state §0.431).
    const listers = files.filter((f) => code(read(f)).includes("'spiff.claimed'"));
    assert.deepEqual(listers, ['src/utils/webhookSubs.js', 'netlify/functions/spiff-claims.mjs'], 'REGRESSION: a second copy of the event list');
    assert.deepEqual([...WEBHOOK_EVENTS], ['opportunity.created', 'opportunity.stage_changed', 'opportunity.won', 'opportunity.lost', 'lead.created', 'lead.converted', 'task.completed', 'spiff.claimed']);
    const ui = code(read('src/Tabs/settings/integrations/WebhooksDetail.jsx'));
    assert.ok(!ui.includes('Send test event'), 'REGRESSION: a menu row that does nothing');
    assert.ok(ui.includes('const EVENT_GROUPS = WEBHOOK_EVENTS.reduce('));
    assert.ok(ui.includes('const failingCount = webhooks.filter(subscriptionFailing).length;') && ui.includes('const status = subscriptionStatusOf(wh);'));
    assert.ok(ui.includes('const dest = checkDestination(url);') && ui.includes('if (!dest.ok) { setError(dest.error); return; }') && ui.includes('{DESTINATION_HELP} {DELIVERY_TERMS}'));
    // The terms are the sender's own numbers (review): no copy of 4 s or 10.
    assert.ok(DELIVERY_TERMS.includes(`within ${DELIVERY_TIMEOUT_MS / 1000} seconds`) && DELIVERY_TERMS.includes(`and ${MAX_CONSECUTIVE_FAILURES} in a row pause`));
    assert.ok(!/within 4 seconds|10 in a row/.test(ui), 'REGRESSION: the screen copies the numbers');
    // Each row draws its status word and, wrapping, its reason under the address.
    assert.ok(ui.includes('{status.reason && <div style={{ fontSize:11, color:isFailing?T.danger:T.inkMid, marginTop:3, lineHeight:1.45 }}>{status.reason}</div>}'));
    assert.ok(ui.includes('<span style={{ fontSize:12, fontWeight:700, color:STATUS_COLOR[status.kind] || T.inkMid }}>{status.label}</span>'));
    assert.ok(code(read('src/utils/settingsCards.js')).includes('counts.webhooksFailing = subs.filter(subscriptionFailing).length;'));
    // No screen decides failing by a status of its own: a subscription's lastStatus is read by the one rule alone. Every
    // src file that reads a webhooks answer or a subscription's row (jobHealth.js's lastStatus is a scheduled job's).
    const hookReaders = files.filter((f) => f.startsWith('src/') && /webhooks|webhookSubs|WebhooksDetail|subscriptionStatusOf/.test(code(read(f))));
    const readers = hookReaders.filter((f) => /\blastStatus\b/.test(code(read(f))));
    assert.deepEqual(readers, ['src/utils/webhookSubs.js'], 'REGRESSION: a second rule for a failing subscription');
    assert.ok(hookReaders.includes('src/utils/settingsCards.js') && hookReaders.includes('src/Tabs/settings/integrations/WebhooksDetail.jsx'), 'the scan reaches the readers');
});
