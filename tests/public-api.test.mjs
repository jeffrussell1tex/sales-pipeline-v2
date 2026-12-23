// tests/public-api.test.mjs — THE GUARD (state §0.437, guide §18b251; the batch plan's step 90): what an API key reads, and what
// the pages describing it say.
//
//   PA1 the page    public/api-docs.html lists every field and filter of every resource, and no other
//   PA2 pages       `page` and `limit` are whole numbers from 1, or the request is refused before any record is read
//   PA3 the deal    its pipeline, probability and forecast category as the app counts them, beside what was set on it
//   PA4 the people  every contact a log names; the owner by id, handed out and filtered on, in the key's org
//   PA5 webhooks    the page lists every event and every field it sends; a deal's pipeline is the one the app shows it in
//   PA6 the rules   a condition on probability asks what a deal with none counts at; stages that did not answer are said, never read as none
//   PA7 the panel   its snippets point at the endpoint a key opens, on this site; nothing it offers does not exist
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getTableColumns } from 'drizzle-orm';
import { load, ROOT } from './gates/engine.mjs';
import { bundleOf, page } from './helpers/mounted.mjs';
import { WEBHOOK_EVENTS, MAX_SUBSCRIPTIONS } from '../src/utils/webhookSubs.js';
import { DELIVERY_TIMEOUT_MS, MAX_CONSECUTIVE_FAILURES } from '../src/utils/outboundOutcome.js';

const G = globalThis.__gates;
G.sql = true;
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8').replace(/\r\n/g, '\n');
const DOCS = read('public/api-docs.html');
const API = read('netlify/functions/public-api.mjs');
const SCHEMA = await import(new URL('db/schema.ts', ROOT).href);
const RESOURCES = ['opportunities', 'accounts', 'contacts', 'activities', 'leads', 'tasks'];
const KEY = 'spt_live_' + 'a1'.repeat(32);
const LIST = [{ id: 'p1', name: 'One' }, { id: 'p2', name: 'Two', isDefault: true }];
const STAGES = [{ name: 'Lead in', weight: 15 }, { name: 'Demo', weight: 30 }, { name: 'Bid', weight: 60 }, { name: 'Verbal', weight: 90 }, { name: 'Closed Won', weight: 100 }, { name: 'Closed Lost', weight: 0 }];
const SETTINGS = [{ pipelines: LIST, funnelStages: STAGES, stages: null }];

// One request with a key of org_a; `row`: the one record it finds.
const get = async (qs, { row = {}, settings = SETTINGS } = {}) => {
    const was = { ops: G.ops, rows: G.rows }, error = console.error;
    G.ops = []; console.error = () => {};
    G.rows = (op) => {
        if (op.table === 'api_keys') return [{ id: 'k_' + Math.random(), orgId: 'org_a', revokedAt: null }];
        if (op.table === 'settings') { if (settings instanceof Error) throw settings; return settings; }
        return op.fields?.total ? [{ total: 1 }] : [{ ...Object.fromEntries(Object.keys(getTableColumns(SCHEMA[op.table])).map((k) => [k, null])), id: 'r1', orgId: 'org_a', ...row }];
    };
    const ops = G.ops;
    try {
        const r = await (await load('public-api'))({ httpMethod: 'GET', headers: { authorization: `Bearer ${KEY}` }, queryStringParameters: qs, path: '/', body: null }, {});
        const read = ops.filter((o) => RESOURCES.includes(o.table)).map((o) => o.sql());
        return { status: r.statusCode, body: JSON.parse(r.body), read, first: JSON.parse(r.body).data?.[0] };
    } finally { Object.assign(G, was); console.error = error; }
};
// A record with every column filled, each as the driver answers it.
const FILLED = { contactIds: ['c1'], stage: 'Demo', aiScore: { score: 70, verdict: 'Strong' }, dealScore: { score: 41, status: 'At Risk', weight: 60, scoredAt: '2026-12-01T00:00:00Z' } };
const FULL = (table) => Object.fromEntries(Object.entries(getTableColumns(SCHEMA[table])).map(([k, c]) => [k, FILLED[k]
    ?? (/Integer/.test(c.columnType) ? 5 : /Numeric/.test(c.columnType) ? '5.00' : /Boolean/.test(c.columnType) ? true : /Json/.test(c.columnType) ? ['x'] : /Timestamp/.test(c.columnType) ? new Date(0) : 'text')]));
const section = (id) => { const at = DOCS.indexOf(`<h2 id="${id}">`); assert.ok(at > 0, `the page has ${id}`); const end = DOCS.indexOf('<h2 ', at + 5); return DOCS.slice(at, end < 0 ? undefined : end); };
const rowsUnder = (html, heading) => { const at = html.indexOf(`<h3>${heading}</h3>`); assert.ok(at > 0, heading); const table = html.slice(at, html.indexOf('</table>', at)); return [...table.matchAll(/<tr><td>([^<]+)<\/td>/g)].map((m) => m[1]); };

test('PA1 the page lists the resources a key reads, and each one\'s fields and filters — every one, and no other', async () => {
    const said = (await get({ resource: 'quotes' }));
    assert.deepEqual([said.status, said.body.error], [400, `Unknown resource: "quotes". Valid values: ${RESOURCES.join(', ')}`]);
    for (const id of RESOURCES) {
        const { status, first } = await get({ resource: id });
        assert.equal(status, 200, id);
        assert.deepEqual(rowsUnder(section(id), 'Fields').sort(), Object.keys(first).sort(), `${id}: the page's fields are the answer's`);
        // Each field's type is what a full record answers, and what an empty one does.
        const types = Object.fromEntries([...section(id).matchAll(/<tr><td>(\w+)<\/td><td>([a-z| ]+)<\/td>/g)].map((m) => [m[1], m[2].split(' | ')]));
        const filled = FULL(id), required = Object.entries(getTableColumns(SCHEMA[id])).filter(([, c]) => c.notNull).map(([k]) => [k, filled[k]]);
        const full = (await get({ resource: id }, { row: filled })).first, bare = (await get({ resource: id }, { row: Object.fromEntries(required) })).first, kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
        for (const k of Object.keys(first)) {
            assert.ok(kind(full[k]) !== 'null' && types[k].includes(kind(full[k])), `${id}.${k}: the page says ${types[k].join(' or ')}, a full record answers ${kind(full[k])}`);
            assert.ok(types[k].includes(kind(bare[k])), `${id}.${k}: the page says ${types[k].join(' or ')}, one with nothing set answers ${kind(bare[k])}`);
        }
        // The filters, read off the resource's own block; each one narrows the statement by its value.
        const at = API.indexOf(`if (resource === '${id}')`), block = API.slice(at, API.indexOf("if (resource === '", at + 10) > 0 ? API.indexOf("if (resource === '", at + 10) : undefined);
        const filters = [...new Set([...block.matchAll(/params\.(\w+)/g)].map((m) => m[1]))];
        assert.deepEqual(rowsUnder(section(id), 'Filters').sort(), filters.sort(), `${id}: the page's filters are the endpoint's`);
        for (const f of filters.filter((x) => x !== 'pipeline_id')) for (const q of (await get({ resource: id, [f]: 'value x' })).read) assert.ok(q.params.includes('value x'), `${id}: ?${f}= is asked of the list and its count`);
    }
    // Nothing a key cannot reach: no other endpoint, no method but GET, no address that is not this one.
    assert.deepEqual([...new Set([...DOCS.matchAll(/\/\.netlify\/functions\/([\w-]+)/g)].map((m) => m[1]))], ['public-api']);
    assert.deepEqual([...DOCS.matchAll(/<span class="method (\w+)">/g)].map((m) => m[1]), RESOURCES.map(() => 'GET'));
    assert.ok(!/api\.accelerep\.com|OpenAPI|Postman|1,000/.test(DOCS));
    const links = [...DOCS.matchAll(/href="#([\w-]+)"/g)].map((m) => m[1]);
    for (const id of links) assert.equal(DOCS.split(`id="${id}"`).length, 2, `#${id} is on the page, once`);
});

test('PA2 a page or a limit that is no whole number from 1 is refused in words, no record read; none, the first 50; 200 at most', async () => {
    for (const [key, values] of [['limit', ['abc', '0', '-1', '1.5', '1e3', 'NaN']], ['page', ['abc', '0', '-2', '2.5', '9999999999']]]) {
        for (const v of values) {
            const r = await get({ resource: 'leads', [key]: v });
            assert.deepEqual([r.status, r.body, r.read.length], [400, { error: `"${key}" is a whole number, 1 or more.` }, 0], `${key}=${v}`);
        }
    }
    for (const [qs, page, limit, offset] of [[{}, 1, 50, null], [{ limit: '', page: '' }, 1, 50, null], [{ limit: ' 7 ' }, 1, 7, null], [{ limit: '500', page: '3' }, 3, 200, 400], [{ limit: '9999999999' }, 1, 200, null], [{ limit: '9'.repeat(400) }, 1, 200, null]]) {
        const r = await get({ resource: 'leads', ...qs });
        assert.deepEqual([r.body.meta.page, r.body.meta.limit], [page, limit], JSON.stringify(qs));
        const list = r.read.find((q) => / limit \$/.test(q.text));
        assert.ok(list.params.includes(limit) && (offset === null || list.params.includes(offset)), 'asked of the database');
    }
    const nul = await get({ resource: 'leads', status: 'New\0' });
    assert.deepEqual([nul.status, nul.body, nul.read.length], [400, { error: '"status" holds a character that cannot be stored.' }, 0]);
    // The page's figures are the endpoint's.
    assert.ok(API.includes('const MAX_LIMIT = 200;') && DOCS.includes('The most is 200; a larger number is read as 200.'));
    assert.ok(/const RATE_LIMIT\s+= 300;/.test(API) && /const WINDOW_MS\s+= 15 \* 60 \* 1000;/.test(API) && DOCS.includes('300 requests in 15 minutes for each key.'));
});

test('PA3 a deal\'s pipeline, probability and forecast category are told as the app counts them, beside what was set on it', async () => {
    const deal = async (row) => (await get({ resource: 'opportunities' }, { row })).first;
    for (const [row, want] of [
        [{ pipelineId: 'p1', stage: 'Lead in', probability: null, forecastCategory: null }, ['p1', null, 15, null, 'pipeline']],
        [{ pipelineId: 'gone', stage: 'Lead in', probability: 0, forecastCategory: ' Best Case ' }, ['p2', 0, 0, 'best_case', 'best_case']],
        [{ pipelineId: 'p2', stage: 'Verbal', probability: 40, forecastCategory: 'At risk' }, ['p2', 40, 40, 'pipeline', 'pipeline']],
        [{ pipelineId: 'p2', stage: 'Verbal', probability: null, forecastCategory: null }, ['p2', null, 90, null, 'commit']],
        [{ pipelineId: 'p2', stage: 'Closed Won', probability: null, forecastCategory: 'commit' }, ['p2', null, 100, 'commit', null]],
        [{ pipelineId: 'p2', stage: 'No such stage', probability: null, forecastCategory: 'omit' }, ['p2', null, null, 'omit', 'omit']],
    ]) {
        const d = await deal(row);
        assert.deepEqual([d.pipeline_id, d.probability, d.counted_probability, d.forecast_category, d.counted_forecast_category], want, JSON.stringify(row));
    }
    // ?pipeline_id= answers the deals the app draws there: the default one's with every deal naming none of the org's.
    const asked = async (id) => (await get({ resource: 'opportunities', pipeline_id: id })).read.map((q) => [q.text.slice(q.text.indexOf(' where ')).replace(/ order by .*/, ''), q.params.slice(0, 5)]);
    const P = '"opportunities"."pipeline_id"', O = '"opportunities"."org_id" = $1';
    for (const [text, params] of await asked('p2')) { assert.equal(text, ` where (${O} and (${P} = $2 or ${P} not in ($3, $4)))`); assert.deepEqual(params.slice(0, 4), ['org_a', 'p2', 'p1', 'p2']); }
    for (const [text] of await asked('p1')) assert.equal(text, ` where (${O} and ${P} = $2)`);
    for (const [text] of await asked('gone')) assert.equal(text, ` where (${O} and false)`, 'a pipeline the org does not have holds no deal');
    // The lists not read: a failure, never the app's own figures as the org's.
    assert.deepEqual((({ status, body }) => [status, body])(await get({ resource: 'opportunities' }, { settings: new Error('down') })), [500, { error: 'Internal server error.' }]);
});

test('PA4 every contact a log names is told, the first beside them; the owner by id is told and filtered on, in the key\'s org', async () => {
    const log = async (resource, row) => { const { first } = await get({ resource }, { row }); return [first.contact_id, first.contact_ids]; };
    assert.deepEqual(await log('activities', { contactId: 'c1', contactIds: ['c1', 'c2'] }), ['c1', ['c1', 'c2']]);
    assert.deepEqual(await log('tasks', { contactId: 'c1', contacts: [{ id: 'c3', name: 'Dana' }, 'c4'] }), ['c1', ['c1', 'c3', 'c4']]);
    assert.deepEqual(await log('tasks', { contactId: null, contacts: null }), [null, []]);
    const deal = async (contactIds) => (await get({ resource: 'opportunities' }, { row: { contactIds, accountId: 'a1' } })).first;
    assert.deepEqual([(await deal(['c1', null, 7, ''])).contact_ids, (await deal('junk')).contact_ids, (await deal(null)).account_id], [['c1'], [], 'a1']);
    for (const resource of RESOURCES) {
        const { first, read: asked } = await get({ resource, owner_id: 'usr_9' }, { row: { ownerId: 'usr_9' } });
        assert.equal(first.owner_id, 'usr_9', resource);
        assert.equal((await get({ resource })).first.owner_id, null, `${resource}: no owner is null, never left out`);
        assert.equal(asked.length, 2);
        for (const q of asked) assert.ok(q.text.includes(`"${resource}"."org_id" = $1`) && q.params[0] === 'org_a' && new RegExp(`"${resource}"."owner_id" = \\$\\d`).test(q.text) && q.params.includes('usr_9'), `${resource}: the list and its count`);
    }
});

test('PA5 the page lists every webhook event and every field it sends', () => {
    // What each event sends, read from the call that sends it.
    const sent = new Map();
    for (const f of ['opportunities', 'leads', 'tasks', 'spiff-claims', 'lead-intake']) {
        const src = read(`netlify/functions/${f}.mjs`);
        const base = src.includes('const webhookBase = {') ? src.slice(src.indexOf('const webhookBase = {'), src.indexOf('};', src.indexOf('const webhookBase = {'))) : '';
        for (const m of src.matchAll(/dispatchWebhook\((?:org\.)?orgId, '([\w.]+)', (\{[^}]*\})/g)) {
            const keys = [...`${m[2].includes('...webhookBase') ? base : ''}${m[2]}`.replace('const webhookBase = {', '{').matchAll(/(?:^|[{,\n])\s*(\w+):/g)].map((k) => k[1]).sort();
            if (sent.has(m[1])) assert.deepEqual(keys, sent.get(m[1]), `${m[1]}: every sender sends the same fields`);
            sent.set(m[1], keys);
        }
    }
    assert.deepEqual([...sent.keys()].sort(), [...WEBHOOK_EVENTS].sort());
    const table = DOCS.slice(DOCS.indexOf('<h3 id="wh-events">'), DOCS.indexOf('</table>', DOCS.indexOf('<h3 id="wh-events">')));
    const listed = new Map([...table.matchAll(/<tr><td><span class="tag tag-event">([\w.]+)<\/span><\/td><td>.*?<\/td><td>(.*?)<\/td><\/tr>/g)].map((m) => [m[1], [...m[2].matchAll(/<code>(\w+)<\/code>/g)].map((k) => k[1]).sort()]));
    assert.deepEqual(Object.fromEntries(listed), Object.fromEntries(sent));
    // Its figures are the sender's.
    for (const x of [`up to ${MAX_SUBSCRIPTIONS}, one for each address`, `within ${DELIVERY_TIMEOUT_MS / 1000} seconds`, `After ${MAX_CONSECUTIVE_FAILURES} failed deliveries in a row`, 'X-SPT-Signature', 'X-SPT-Event', 'from_web_form']) assert.ok(section('webhooks').includes(x), x);
});

test('PA5 a deal\'s event names the pipeline the app shows it in; as stored where the list cannot be read, and the event still goes', async () => {
    const { dispatchWebhook } = await import(new URL('netlify/functions/webhooks.mjs', ROOT).href);
    const SUB = { id: 'wh_1', orgId: 'org_a', name: 'Z', targetUrl: 'https://hooks.example.com/a', eventTypes: ['opportunity.won', 'lead.created'], secret: 'whsec_1', active: true, failures: 0 };
    const fire = async (type, data, settings = SETTINGS) => {
        const was = { ops: G.ops, rows: G.rows, outbound: G.outbound }, posts = [];
        let reads = 0;
        Object.assign(G, { ops: [], rows: (op) => { if (op.table !== 'settings') return op.table === 'webhook_subscriptions' ? [SUB] : []; reads++; if (settings instanceof Error) throw settings; return settings; },
            outbound: (u, init) => { posts.push(JSON.parse(init.body)); return { outcome: 'answered', status: 200 }; } });
        try { await dispatchWebhook('org_a', type, data); } finally { Object.assign(G, was); }
        return [posts.map((p) => p.data), reads];
    };
    assert.deepEqual(await fire('opportunity.won', { id: 'd', pipeline_id: 'gone' }), [[{ id: 'd', pipeline_id: 'p2' }], 1]);
    assert.deepEqual(await fire('opportunity.won', { id: 'd', pipeline_id: 'p1' }), [[{ id: 'd', pipeline_id: 'p1' }], 1]);
    assert.deepEqual(await fire('opportunity.won', { id: 'd', pipeline_id: 'gone' }, new Error('down')), [[{ id: 'd', pipeline_id: 'gone' }], 1]);
    assert.deepEqual(await fire('lead.created', { id: 'l' }), [[{ id: 'l' }], 0], 'an event with no pipeline reads no list');
    assert.deepEqual(await fire('opportunity.lost', { id: 'd', pipeline_id: 'gone' }), [[], 0], 'nor does one no endpoint asked for');
});

test('PA6 a rule\'s condition on probability asks what a deal with none counts at — its stage\'s own; with no such figure, or no list read, no comparison matches', async () => {
    const { dispatchAutomations } = await import(new URL('netlify/functions/dispatch-automations.mjs', ROOT).href);
    const { dealEventData, STAGES_UNREAD_WORDS } = await import(new URL('src/utils/automationEvents.js', ROOT).href);
    const ran = async (deal, conditions, settings = SETTINGS, opts = {}) => {
        const was = { ops: G.ops, rows: G.rows }, warn = console.warn;
        console.warn = () => {};
        G.ops = [];
        G.rows = async (op) => {
            if (op.table === 'automations' && ran.held) await ran.held();
            if (op.table === 'automations') return [{ id: 'a1', orgId: 'org_a', name: 'R', triggerEvent: 'opportunity.stage_changed', active: true, conditions, actions: [{ type: 'update_field', params: { entity: 'opportunity', field: 'nextSteps', value: 'x' } }] }];
            if (op.table === 'settings') { const s = typeof settings === 'function' ? settings() : settings; if (s instanceof Error) throw s; return s; }
            return op.table === 'opportunities' ? [{ id: 'd1' }] : [];
        };
        const ops = G.ops;
        try { await dispatchAutomations('org_a', 'opportunity.stage_changed', dealEventData({ id: 'd1', stage: 'Verbal', probability: null, ...deal }), opts); }
        finally { Object.assign(G, was); console.warn = warn; }
        ran.logged = ops.filter((o) => o.kind === 'insert' && o.table === 'automation_runs').map((o) => [o.given.status, o.given.error ?? null]);
        return [ops.some((o) => o.kind === 'update' && o.table === 'opportunities'), ops.filter((o) => o.table === 'settings').length];
    };
    const is = (operator, value) => [{ field: 'probability', operator, value }];
    for (const [why, deal, conditions, want] of [
        ['REGRESSION: a deal with none ran every "less than"', {}, is('lt', '30'), [false, 1]],
        ['at least', {}, is('gte', '90'), [true, 1]], ['at most', {}, is('lte', '90'), [true, 1]], ['greater than', {}, is('gt', '90'), [false, 1]], ['equals', {}, is('eq', '90'), [true, 1]],
        ['its own stands', { probability: 20 }, is('lt', '30'), [true, 0]], ['zero is its own', { probability: 0 }, is('lt', '30'), [true, 0]],
        ['"equals" with no value asks for one with none set', {}, is('eq', ''), [true, 1]], ['"is not empty" asks the deal\'s own', {}, is('exists', ''), [false, 1]],
        ['no such stage', { stage: 'Old one' }, is('lt', '30'), [false, 1]], ['no such stage, at least', { stage: 'Old one' }, is('gte', '0'), [false, 1]],
        ['another field asks nothing of it', {}, [{ field: 'stage', operator: 'eq', value: 'Verbal' }], [true, 1]],
        ['a category in any spelling', { forecastCategory: ' Best-Case ' }, [{ field: 'forecast_category', operator: 'eq', value: 'best_case' }], [true, 1]],
        ['a word that is none of the four is told as it counts', { forecastCategory: 'At risk' }, [{ field: 'forecast_category', operator: 'eq', value: 'pipeline' }], [true, 1]],
    ]) assert.deepEqual(await ran(deal, conditions), want, why);
    // The stages not read: asked once more, and then the run says so — an error, never "not met", whatever the operator.
    const down = new Error('down'), once = () => { let n = 0; return () => (n++ ? SETTINGS : down); };
    for (const op of ['gte', 'lt', 'eq', 'neq', 'contains']) {
        assert.deepEqual(await ran({}, is(op, '7'), down), [false, 2], `REGRESSION: "${op}" was answered over stages that were not read`);
        assert.deepEqual(ran.logged, [['error', STAGES_UNREAD_WORDS]], op);
    }
    assert.deepEqual([await ran({}, is('gte', '90'), once()), ran.logged], [[true, 2], [['success', null]]], 'the second try answered');
    // A condition that is not met without them settles it; a rule that asks nothing of them runs, and asks no second time.
    const stage = (value) => ({ field: 'stage', operator: 'eq', value });
    for (const list of [[...is('gte', '0'), stage('Demo')], [stage('Demo'), ...is('gte', '0')]]) assert.deepEqual([await ran({}, list, down), ran.logged], [[false, 2], [['skipped', null]]]);
    assert.deepEqual([await ran({}, [stage('Verbal')], down), ran.logged], [[true, 1], [['success', null]]]);
    // Rules handed in, as the hourly job does: none that asks it, no read; one changed since that does, read then.
    const handed = (conditions, triggerEvent = 'opportunity.stage_changed') => ({ rules: [{ id: 'a1', orgId: 'org_a', triggerEvent, active: true, conditions, actions: [] }] });
    assert.deepEqual(await ran({}, [stage('Verbal')], SETTINGS, handed(is('gte', '90'), 'opportunity.stuck')), [true, 0], 'another event\'s rule');
    assert.deepEqual(await ran({}, [stage('Verbal')], SETTINGS, handed([stage('Verbal')])), [true, 0]);
    assert.deepEqual(await ran({}, is('gte', '90'), SETTINGS, handed([stage('Verbal')])), [true, 1]);
    assert.deepEqual(await ran({}, is('gte', '90'), SETTINGS, handed(is('gte', '90'))), [true, 1]);
    // Asked beside the rules, never after them: no action waits a read its time does not price (guide §18b178).
    let beside = false;
    ran.held = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); beside = G.ops.some((o) => o.table === 'settings'); };
    try { assert.deepEqual(await ran({}, is('gte', '90')), [true, 1]); } finally { ran.held = null; }
    assert.equal(beside, true, 'the stages are read while the rules are');
});

test('PA7 the panel\'s snippets name the endpoint a key opens, on this site; its links are sections of the page; it offers nothing that does not exist', () => {
    page();
    window.location = { origin: 'https://crm.example.com' };
    const { apiSnippets } = bundleOf("export * from './src/Tabs/settings/integrations/ApiKeysDetail.jsx';");
    const snippets = apiSnippets('YOUR_KEY');
    assert.deepEqual(Object.keys(snippets), ['cURL', 'JS', 'Python']);
    for (const [lang, s] of Object.entries(snippets)) assert.ok(s.includes('https://crm.example.com/.netlify/functions/public-api?resource=opportunities') && s.includes('Bearer YOUR_KEY'), lang);
    const src = read('src/Tabs/settings/integrations/ApiKeysDetail.jsx');
    const tags = [...src.slice(src.indexOf('const DOCS_SECTIONS = ['), src.indexOf('];', src.indexOf('const DOCS_SECTIONS = ['))).matchAll(/tag:'([\w-]+)'/g)].map((m) => m[1]);
    assert.deepEqual(tags, [...RESOURCES, 'webhooks']);
    for (const t of tags) assert.ok(DOCS.includes(`<h2 id="${t}">`), t);
    assert.ok(!/api\.accelerep\.com|OpenAPI|Postman|Changelog|SDK|spt_test_|req\/min|ALL_SCOPES|setEnv/.test(src));
    assert.ok(src.includes('Rate limit: 300 requests in 15 minutes for each key.'));
    // The other panel's links into the page.
    for (const m of read('src/Tabs/settings/integrations/WebhooksDetail.jsx').matchAll(/\/api-docs\.html#([\w-]+)/g)) assert.ok(DOCS.includes(`id="${m[1]}"`), m[1]);
});
