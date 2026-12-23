// tests/webhook-endpoints.test.mjs — THE GUARD (state §0.431, guide §18b244; the batch plan's step 84): an endpoint is edited
// where it stands, one address is one endpoint, and an event on the list is an event that is sent.
//
//   WH1 the edit    what an edit sends: the fields that differ, each beside what it was when the window opened
//   WH2 the room    one endpoint an address, 25 an organization — asked before the write and again in its own batch
//   WH3 the race    an edit over a change made since is a 409 with the endpoint as it stands, nothing written
//   WH4 the claim   a SPIFF claim filed sends spiff.claimed, once, after it is stored
//   WH5 the mark    a web-form lead's payload says its fields came from a form
//   WH6 the screen  Edit saves in place, Delete asks first, a request out holds its own row's menu
//   WH7 literals    no spelling of an address reaches the network unjudged
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { BlockList, isIP } from 'node:net';
import { urlToHttpOptions } from 'node:url';
import { ask, load, ROOT } from './gates/engine.mjs';
import { REQUESTS as PEOPLE } from './gates/requests-people.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import {
    WEBHOOK_EVENTS, MAX_SUBSCRIPTIONS, SUBSCRIPTION_CHANGED, REFUSED_REMEDY,
    subscriptionWriteOf, subscriptionTaken, subscriptionEditBody, subscriptionMoved,
} from '../src/utils/webhookSubs.js';
import { checkDestination } from '../src/utils/outboundUrl.js';

const G = globalThis.__gates;
G.sql = true;
const { dispatchWebhook } = await import(new URL('netlify/functions/webhooks.mjs', ROOT).href);
const AT = 'https://hooks.example.com/a';
const HOOK = Object.freeze({ id: 'wh_1', orgId: 'org_a', name: 'Zapier', targetUrl: AT, eventTypes: ['lead.created', 'opportunity.won'], secret: 'whsec_' + 'a'.repeat(48), active: true, failures: 0, lastError: null, pausedAt: null });
const TWIN = Object.freeze({ ...HOOK, id: 'wh_2', name: 'ERP', targetUrl: 'https://erp.example.com/hook' });

test('WH1 an edit sends the fields that differ from the endpoint as its window opened, each beside what it was; none, nothing', () => {
    const same = { name: ' Zapier ', targetUrl: 'https://HOOKS.example.com/a', eventTypes: ['opportunity.won', 'lead.created'] };
    assert.equal(subscriptionEditBody(HOOK, same), null, 'the same name, address and events, however written');
    assert.deepEqual(subscriptionEditBody(HOOK, { ...same, name: 'ERP' }), { id: 'wh_1', name: 'ERP', from: { name: 'Zapier' } });
    assert.deepEqual(subscriptionEditBody(HOOK, { ...same, targetUrl: 'https://hooks.example.com/b', eventTypes: ['lead.created'] }),
        { id: 'wh_1', targetUrl: 'https://hooks.example.com/b', eventTypes: ['lead.created'], from: { targetUrl: AT, eventTypes: ['lead.created', 'opportunity.won'] } });
    // Changed since: only a field this edit names, and not one already standing as the edit asks.
    const edit = { name: 'ERP', from: { name: 'Zapier' } };
    for (const [stored, moved] of [[{}, false], [{ name: 'Other' }, true], [{ name: 'ERP' }, false], [{ targetUrl: 'https://x.example.com/' }, false]])
        assert.equal(subscriptionMoved(edit, { ...HOOK, ...stored }), moved, JSON.stringify(stored));
    assert.equal(subscriptionMoved({ ...edit, eventTypes: ['lead.created'] }, HOOK), false, 'a field sent without what it was is judged by no one');
    // An event the list no longer has stays with the endpoint that holds it, and goes to no other.
    const old = { ...HOOK, eventTypes: ['task.overdue', 'lead.created'] };
    assert.deepEqual(subscriptionWriteOf({ eventTypes: ['task.overdue'] }, old), { ok: true, value: { eventTypes: ['task.overdue'] } });
    for (const stored of [HOOK, null]) assert.equal(subscriptionWriteOf({ name: 'Z', targetUrl: AT, eventTypes: ['task.overdue'] }, stored).error, 'Unknown event type(s): task.overdue');
    assert.ok(!WEBHOOK_EVENTS.includes('task.overdue') && /^Edit this endpoint/.test(REFUSED_REMEDY), 'the remedy is on the screen');
});

test('WH2 one endpoint an address, 25 an organization: the rule', () => {
    const rows = [HOOK, TWIN];
    assert.equal(subscriptionTaken(rows, 'https://hooks.example.com/b'), null);
    assert.deepEqual(subscriptionTaken(rows, 'https://ERP.example.com/hook'), { status: 409, code: 'taken', field: 'targetUrl', error: '“ERP” already sends to this address. Edit that endpoint to change its events.' });
    assert.equal(subscriptionTaken(rows, TWIN.targetUrl, 'wh_2'), null, 'its own address');
    assert.equal(subscriptionTaken(rows, TWIN.targetUrl, 'wh_1')?.code, 'taken');
    const full = Array.from({ length: MAX_SUBSCRIPTIONS }, (_, i) => ({ ...HOOK, id: 'w' + i, targetUrl: `https://h${i}.example.com/` }));
    assert.equal(MAX_SUBSCRIPTIONS, 25);
    assert.equal(subscriptionTaken(full.slice(1), AT), null, 'the 25th is taken');
    assert.deepEqual(subscriptionTaken(full, AT), { status: 409, code: 'limit', error: 'Your organization already has 25 webhook endpoints, and 25 is the most it can have. Delete one you no longer use first.' });
    assert.equal(subscriptionTaken(full, AT, 'w3'), null, 'an endpoint moved to another address adds none');
});

// One request to the endpoint over `rows`; `race`: the batch's own check finds the room gone, and the rows are read again as `after`.
const send = async (method, body, { rows = [HOOK], race = false, after = rows, missed = false } = {}) => {
    const was = { ...G };
    let reads = 0;
    const mine = (op, list) => { const p = op.sql().params; return list.filter((r) => p.includes(r.id) || !list.some((x) => p.includes(x.id))); };
    Object.assign(G, { ops: [], auth: { userId: 'user_me', orgId: 'org_a', userRole: 'Admin', managedReps: [], error: null },
        execute: (op) => { if (race && /^select 1 \//.test(op.sql().text)) throw Object.assign(new Error('x'), { cause: { code: '22012' } }); return []; },
        rows: (op) => {
            if (op.table !== 'webhook_subscriptions') return [];
            if (op.kind === 'select') { reads++; return mine(op, (race && G.ops.some((o) => o.kind === 'execute')) || (missed && G.ops.some((o) => o.kind === 'update')) ? after : rows); }
            if (op.kind === 'update' && missed) return [];
            return op.kind === 'insert' ? [op.given] : [{ ...rows.find((r) => r.id === body.id), ...op.given }];
        } });
    try {
        const r = await (await load('webhooks'))({ httpMethod: method, headers: {}, queryStringParameters: {}, body: JSON.stringify(body) }, {});
        const ops = G.ops;
        return { status: r.statusCode, body: JSON.parse(r.body), reads, checks: ops.filter((o) => o.kind === 'execute').map((o) => o.sql()), batched: ops.filter((o) => o.kind === 'batch').length,
            writes: ops.filter((o) => ['insert', 'update'].includes(o.kind) && o.table === 'webhook_subscriptions'), audits: ops.filter((o) => o.table === 'audit_log').length };
    } finally { Object.assign(G, { rows: was.rows, ops: was.ops, auth: was.auth, execute: was.execute }); }
};
const NEW = { name: 'New', targetUrl: 'https://new.example.com/h', eventTypes: ['lead.created'] };
const RACED = 'Another endpoint was being saved at the same moment, so nothing was saved. Try again.';

test('WH2 the endpoint: a taken address and a full list are refused before any write; the write\'s own batch asks again, under the org\'s lock', async () => {
    const full = Array.from({ length: MAX_SUBSCRIPTIONS }, (_, i) => ({ ...HOOK, id: 'w' + i, targetUrl: `https://h${i}.example.com/` }));
    for (const [method, body, opts, want] of [
        ['POST', { ...NEW, targetUrl: 'https://HOOKS.example.com/a' }, {}, [409, 'taken', 'targetUrl']],
        ['POST', NEW, { rows: full }, [409, 'limit', undefined]],
        ['PUT', { id: 'wh_1', targetUrl: TWIN.targetUrl }, { rows: [HOOK, TWIN] }, [409, 'taken', 'targetUrl']],
    ]) {
        const r = await send(method, body, opts);
        assert.deepEqual([r.status, r.body.code, r.body.field, r.writes.length, r.checks.length, r.audits], [...want, 0, 0, 0], JSON.stringify(body));
        assert.ok(!('status' in r.body));
    }
    const made = await send('POST', NEW);
    assert.deepEqual([made.status, made.writes.length, made.batched, made.audits], [201, 1, 1, 1]);
    const moved = await send('PUT', { id: 'wh_1', targetUrl: NEW.targetUrl }, { rows: [HOOK, TWIN] });
    assert.deepEqual([moved.status, moved.writes.length, moved.batched], [200, 1, 1]);
    // The lock is the org's; the check, the org's rows at that address — a create the count too, a move every endpoint but itself.
    for (const r of [made, moved]) assert.deepEqual([r.checks[0].text, r.checks[0].params], ['select pg_advisory_xact_lock(hashtext($1))', ['webhookSubscriptions:org_a']]);
    const W = '"webhook_subscriptions"', held = `exists (select 1 from ${W} where ${W}."org_id" = $1 and ${W}."target_url" = $2`;
    assert.deepEqual([made.checks[1].text, made.checks[1].params], [`select 1 / (case when ${held}) or (select count(*) from ${W} where ${W}."org_id" = $3) >= $4 then 0 else 1 end) as ok`, ['org_a', NEW.targetUrl, 'org_a', 25]]);
    assert.deepEqual([moved.checks[1].text, moved.checks[1].params], [`select 1 / (case when ${held} and ${W}."id" <> $3) then 0 else 1 end) as ok`, ['org_a', NEW.targetUrl, 'wh_1']]);
    // A save that names no new address waits for no one.
    assert.deepEqual((({ status, checks, batched }) => [status, checks.length, batched])(await send('PUT', { id: 'wh_1', name: 'Z' }, { rows: full.concat(HOOK) })), [200, 0, 0]);
});

test('WH2 the race: the room gone between the check and the write is said as it now stands; nothing audited, no 500', async () => {
    const twin = { ...TWIN, targetUrl: NEW.targetUrl };
    for (const [method, body] of [['POST', NEW], ['PUT', { id: 'wh_1', targetUrl: NEW.targetUrl }]]) {
        const found = await send(method, body, { race: true, after: [HOOK, twin] });
        assert.deepEqual([found.status, found.body.code, found.audits], [409, 'taken', 0], method);
        const gone = await send(method, body, { race: true });
        assert.deepEqual([gone.status, gone.body, gone.audits], [409, { error: RACED }, 0], `${method}: the other endpoint already gone again`);
    }
});

test('WH3 an edit over a change made since is a 409 with the endpoint as it stands, nothing written — asked at the read, and held in the write', async () => {
    const edit = { id: 'wh_1', name: 'Mine', from: { name: 'Zapier' } };
    const read = await send('PUT', edit, { rows: [{ ...HOOK, name: 'Theirs' }] });
    assert.deepEqual([read.status, read.body.code, read.body.error, read.body.webhook.name, read.writes.length, read.audits], [409, 'stale', SUBSCRIPTION_CHANGED, 'Theirs', 0, 0]);
    assert.ok(!JSON.stringify(read.body).includes(HOOK.secret), 'never the secret');
    const wrote = await send('PUT', edit);
    assert.deepEqual([wrote.status, wrote.body.webhook.name], [200, 'Mine']);
    const w = wrote.writes[0].sql();
    assert.ok(w.text.includes(' where ("webhook_subscriptions"."id" = $3 and "webhook_subscriptions"."org_id" = $4 and "webhook_subscriptions"."name" = $5 and "webhook_subscriptions"."target_url" = $6 and "webhook_subscriptions"."event_types" = $7::jsonb) returning '), w.text);
    assert.deepEqual(w.params.slice(2), ['wh_1', 'org_a', 'Zapier', AT, JSON.stringify(HOOK.eventTypes)]);
    // An event it opened on, taken off the row since: changed, never "unknown" — while one nobody ever held still is.
    const old = { id: 'wh_1', eventTypes: ['lead.created', 'task.overdue', 'opportunity.won'], from: { eventTypes: ['lead.created', 'task.overdue'] } };
    const dropped = await send('PUT', old, { rows: [{ ...HOOK, eventTypes: ['lead.created'] }] });
    assert.deepEqual([dropped.status, dropped.body.code, dropped.body.webhook.eventTypes, dropped.writes.length], [409, 'stale', ['lead.created'], 0], 'REGRESSION: an event the window still draws said as unknown');
    const unknown = await send('PUT', { id: 'wh_1', eventTypes: ['lead.made'], from: { eventTypes: HOOK.eventTypes } });
    assert.deepEqual([unknown.status, unknown.body.error], [400, 'Unknown event type(s): lead.made']);
    for (const v of [null, 3, {}, [null]]) assert.equal((await send('PUT', { id: 'wh_1', name: v, targetUrl: v, eventTypes: v, from: { name: v, targetUrl: v, eventTypes: v } })).status < 500, true, JSON.stringify(v));
    // The write that found it changed reads it again: changed since, or gone.
    const missed = await send('PUT', edit, { missed: true, after: [{ ...HOOK, name: 'Theirs' }] });
    assert.deepEqual([missed.status, missed.body.code, missed.body.webhook.name, missed.audits], [409, 'stale', 'Theirs', 0]);
    assert.deepEqual((({ status, body }) => [status, body])(await send('PUT', edit, { missed: true, after: [] })), [404, { error: 'Webhook not found.' }]);
    // A save that names no `from` — a Pause, or a customer's own call — is written as before; one that is no object is refused.
    const pause = await send('PUT', { id: 'wh_1', active: false });
    assert.equal(pause.status, 200);
    assert.ok(!/"name" = /.test(pause.writes[0].sql().text.split(' where ')[1]));
    for (const from of [null, 'x', []]) assert.deepEqual((({ status, writes }) => [status, writes.length])(await send('PUT', { ...edit, from })), [400, 0], JSON.stringify(from));
});

// What each endpoint of the org was posted while `run` went on.
const posted = async (events, run) => {
    const out = [];
    G.outbound = (u, init) => { out.push(JSON.parse(init.body)); return { outcome: 'answered', status: 200 }; };
    try { return { answer: await run([{ ...HOOK, eventTypes: events }]), posts: out }; } finally { G.outbound = null; }
};

test('WH4 a claim filed sends spiff.claimed once, with the claim as stored; one refused or already there sends none', async () => {
    const filing = PEOPLE['spiff-claims'].find((r) => r.what === 'a rep files their own claim');
    const file = await load('spiff-claims');
    const row = { ...filing.rows.spiff_claims[0], spiffType: 'flat', opportunityName: 'Acme renewal', account: 'Acme' };
    const run = (over = {}, taken = false) => posted(['spiff.claimed'], (subs) => {
        const rows = { ...filing.rows, spiff_claims: [row], webhook_subscriptions: subs, ...over };
        return ask(file, 'spiff-claims', { ...filing, rows: taken ? (op) => (op.table === 'spiff_claims' && op.kind === 'insert' ? [] : rows[op.table] || []) : rows }, 'User');
    });
    const filed = await run();
    assert.equal(filed.answer.status, 201);
    assert.equal(filed.posts.length, 1);
    assert.deepEqual([filed.posts[0].event, filed.posts[0].org_id], ['spiff.claimed', 'org_a']);
    assert.deepEqual(filed.posts[0].data, { id: 'clm_1', spiff_id: 'spf_1', spiff_name: 'Q4 push', spiff_type: 'flat', sales_rep: 'Me Rep', opportunity_id: 'opp_won', opportunity_name: 'Acme renewal', account: 'Acme', amount: 500, multiplier: null, status: 'pending', claimed_at: '2026-11-01T12:00:00.000Z' });
    assert.ok(!('from_web_form' in filed.posts[0]));
    // As the API page says it: no amount that could be worked out is null; a multiplier's is 0 beside it.
    for (const [stored, sent] of [[{ amount: null }, { amount: null, multiplier: null }], [{ amount: '0.00', multiplier: '1.50' }, { amount: 0, multiplier: 1.5 }]]) {
        const { amount, multiplier } = (await run({ spiff_claims: [{ ...row, ...stored }] })).posts[0].data;
        assert.deepEqual({ amount, multiplier }, sent);
    }
    const already = await run({}, true);
    assert.deepEqual([already.answer.status, already.posts.length], [409, 0], 'an earlier press filed it, and sent it');
    const refused = await run({ opportunities: [{ ...filing.rows.opportunities[0], ownerId: 'usr_other' }] });
    assert.deepEqual([refused.answer.status === 201, refused.posts.length], [false, 0]);
    // Every event on the list is one a function sends (a list is not the proof: task.overdue was on it, sent by nothing).
    const { readdirSync, readFileSync } = await import('node:fs');
    const dir = new URL('netlify/functions/', ROOT), sent = new Set();
    const code = (f) => readFileSync(new URL(f, dir), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
    for (const f of readdirSync(dir)) for (const m of (f.endsWith('.mjs') && f !== 'webhooks.mjs' ? code(f) : '').matchAll(/dispatchWebhook\((?:orgId|org\.orgId), ([^{]*?), \{/g)) for (const e of m[1].matchAll(/'([a-z]+\.[a-z_]+)'/g)) sent.add(e[1]);
    assert.deepEqual([...sent].sort(), [...WEBHOOK_EVENTS].sort());
});

test('WH5 a web-form lead\'s payload says so, beside the record; no other payload does', async () => {
    const run = (opts) => posted(['lead.created'], async (subs) => { const was = G.rows; G.rows = (op) => (op.table === 'webhook_subscriptions' && op.kind === 'select' ? subs : []); try { await dispatchWebhook('org_a', 'lead.created', { id: 'l1' }, opts); } finally { G.rows = was; } });
    const [form] = (await run({ outside: true })).posts;
    assert.deepEqual([form.from_web_form, form.data], [true, { id: 'l1' }]);
    for (const opts of [undefined, {}, { outside: false }]) assert.ok(!('from_web_form' in (await run(opts)).posts[0]), JSON.stringify(opts));
    const { readFileSync } = await import('node:fs');
    const text = (f) => readFileSync(new URL(`netlify/functions/${f}.mjs`, ROOT), 'utf8');
    const callOf = (s, event) => { const i = s.indexOf(`dispatchWebhook(`, s.indexOf(event) - 60); return s.slice(i, s.indexOf('\n        ', s.indexOf('}, {', i))); };
    assert.ok(callOf(text('lead-intake'), "'lead.created'").includes('}, { outside: true })'), 'the form\'s own lead');
    assert.match(text('leads'), /dispatchWebhook\(orgId, 'lead\.converted', \{[\s\S]{0,900}?\}, \{ outside: fromWebForm\(upserted\) \}\);/);
});

// ── WH6 the screen ───────────────────────────────────────────────────────────
page();
globalThis.Node ??= class Node {};
globalThis.window.__getClerkToken = async () => 't';
const B = bundleOf(`export { WebhooksDetail } from './src/Tabs/settings/integrations/WebhooksDetail.jsx'; export { AppProvider } from './src/AppContext.jsx';
export { setRequestOrg } from './src/utils/storage.js';`);
const res = (status, body) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => { if (body === undefined) throw new SyntaxError('Unexpected token <'); return body; } });
const later = () => { let done; const p = new Promise((r) => { done = r; }); return Object.assign(p, { done }); };
const open = async (answer, { list = [HOOK, TWIN] } = {}) => {
    const did = { sent: [], reads: 0, confirms: [] };
    B.setRequestOrg('org_a');
    globalThis.fetch = async (url, init = {}) => {
        const method = init.method || 'GET';
        if (method === 'GET') { did.reads++; return res(200, { webhooks: await (typeof list === 'function' ? list(did.reads) : list) }); }
        did.sent.push([method, String(url).split('?')[1] || JSON.parse(init.body)]);
        const a = await answer(method, did.sent.at(-1)[1]);
        if (a instanceof Error) throw a;
        return a;
    };
    const s = mount(() => createElement(B.AppProvider, { value: { showConfirm: (words, go) => did.confirms.push({ words, go }), escapeBlocked: () => false } }, createElement(B.WebhooksDetail, { onBack() {} })),
        { nodeOf: () => ({ getBoundingClientRect: () => ({ top: 300, bottom: 330, left: 10, right: 210, width: 200, height: 30 }), contains: () => false, focus() {}, addEventListener() {}, removeEventListener() {}, style: {} }) });
    await s.turns(10);
    const buttons = (words) => s.all((n) => n.type === 'button' && s.textOf(n) === words);
    const rowOf = (name) => s.all((n) => n.type === 'div' && n.props.style?.gridTemplateColumns?.startsWith('1fr 200px') && s.textOf(n).startsWith(name))[0];
    const menuOf = (name) => { s.press(s.all((n) => n.type === 'button' && s.textOf(n) === '⋯', [rowOf(name)])[0]); };
    const item = (words) => s.all((n) => n.type === 'div' && 'aria-disabled' in n.props && s.textOf(n).endsWith(words) && s.textOf(n).length < words.length + 5)[0];
    return { s, did, buttons, rowOf, menuOf, item, has: (w) => s.text().includes(w),
        pick: async (words) => { s.press(item(words)); await s.turns(6); }, press: async (words) => { s.press(buttons(words)[0]); await s.turns(8); },
        box: (label) => s.field(label), tick: (ev) => s.press(s.all((n) => n.type === 'div' && n.props.onClick && s.textOf(n).replace('✓', '').trim() === ev)[0]),
        ticked: () => s.all((n) => n.type === 'div' && n.props.onClick && s.textOf(n).startsWith('✓')).map((n) => s.textOf(n).replace('✓', '').trim()) };
};

test('WH6 Edit opens on the endpoint as it is, sends only what changed, and the row shows what was stored', async () => {
    const saved = { ...HOOK, name: 'Zapier 2', targetUrl: 'https://hooks.example.com/b', secret: undefined };
    const e = await open(() => res(200, { success: true, webhook: saved }));
    e.menuOf('Zapier'); await e.pick('Edit endpoint');
    assert.deepEqual([e.box('Name').props.value, e.box('Endpoint URL').props.value, e.ticked().sort()], ['Zapier', AT, ['lead.created', 'opportunity.won']]);
    assert.ok(e.has('Its signing secret stays the same.') && e.buttons('Save')[0].props.disabled, 'nothing changed, nothing to save');
    // A bad address is said here, in the rule's words, and nothing sent.
    e.s.type(e.box('Endpoint URL'), 'https://10.0.0.5/x'); await e.press('Save');
    assert.ok(e.has(checkDestination('https://10.0.0.5/x').error) && e.did.sent.length === 0);
    e.s.type(e.box('Endpoint URL'), 'https://hooks.example.com/b');
    assert.ok(!e.has(checkDestination('https://10.0.0.5/x').error), 'typing clears it');
    e.s.type(e.box('Name'), 'Zapier 2');
    await e.press('Save');
    assert.deepEqual(e.did.sent, [['PUT', { id: 'wh_1', name: 'Zapier 2', targetUrl: 'https://hooks.example.com/b', from: { name: 'Zapier', targetUrl: AT } }]]);
    assert.ok(!e.has('Edit webhook endpoint') && e.rowOf('Zapier 2') && e.rowOf('ERP') && e.did.reads === 1);
    // Events alone; an answer that names no endpoint: the list read again.
    const t = await open(() => res(200, undefined));
    t.menuOf('Zapier'); await t.pick('Edit endpoint'); t.tick('opportunity.won'); t.tick('spiff.claimed'); await t.press('Save');
    assert.deepEqual([t.did.sent[0][1].eventTypes, t.did.reads, t.has('Edit webhook endpoint')], [['lead.created', 'spiff.claimed'], 2, false]);
});

test('WH6 a refused edit keeps the window and what was typed; one that is stale, gone or may have landed holds Save and says so', async () => {
    const edit = async (answer, list) => { const e = await open(answer, { list }); e.menuOf('Zapier'); await e.pick('Edit endpoint'); e.s.type(e.box('Name'), 'Mine'); await e.press('Save'); return e; };
    const taken = subscriptionTaken([TWIN], TWIN.targetUrl);
    const no = await edit(() => res(409, { error: taken.error, code: 'taken' }));
    assert.ok(no.has(taken.error) && no.box('Name').props.value === 'Mine' && !no.buttons('Save')[0].props.disabled && no.did.reads === 1);
    const theirs = { ...HOOK, name: 'Theirs' };
    const stale = await edit(() => res(409, { error: SUBSCRIPTION_CHANGED, code: 'stale', webhook: theirs }));
    assert.ok(stale.has(SUBSCRIPTION_CHANGED) && stale.buttons('Save')[0].props.disabled && stale.rowOf('Theirs'), 'the list behind is as it stands');
    stale.s.type(stale.box('Name'), 'Again');
    assert.ok(stale.has(SUBSCRIPTION_CHANGED) && stale.buttons('Save')[0].props.disabled, 'typing never clears why it is held');
    const gone = await edit(() => res(404, { error: 'Webhook not found.' }), (n) => (n > 1 ? [TWIN] : [HOOK, TWIN]));
    assert.ok(gone.has('Webhook not found.') && gone.buttons('Save')[0].props.disabled && !gone.rowOf('Zapier') && gone.did.reads === 2);
    const lost = await edit(() => new TypeError('Failed to fetch'));
    assert.ok(/"Zapier" may have been saved/.test(lost.s.text()) && lost.buttons('Save')[0].props.disabled && lost.did.reads === 2, lost.s.text().slice(-400));
    // Pressed twice before it is drawn off: one request. Nothing closes it meanwhile, and its boxes are held.
    const out = later(), e = await open(() => out);
    e.menuOf('Zapier'); await e.pick('Edit endpoint'); e.s.type(e.box('Name'), 'Mine'); await e.press('Save');
    assert.ok(e.buttons('Saving…')[0].props.disabled); e.s.press(e.buttons('Cancel')[0]);
    const heldBoxes = () => e.s.all((n) => n.type === 'div' && n.props['aria-busy'] && n.props.inert === '' && e.s.textOf(n).includes('Endpoint URL')).length;
    assert.equal(heldBoxes(), 1, 'REGRESSION: a change made while its save is out goes with the window');
    e.buttons('Saving…')[0].props.onClick(); await e.s.turns(4);
    assert.ok(e.has('Edit webhook endpoint') && e.did.confirms.length === 0);
    out.done(res(200, { webhook: { ...HOOK, name: 'Mine' } })); await e.s.turns(8);
    assert.equal(e.did.sent.length, 1);
    // Typed work is asked about before it goes.
    const k = await open(() => res(200, {}));
    k.menuOf('Zapier'); await k.pick('Edit endpoint'); k.s.type(k.box('Name'), 'Mine'); await k.press('Cancel');
    assert.ok(k.has('Edit webhook endpoint') && /^Discard changes\?/.test(k.did.confirms[0]?.words));
});

test('WH6 a list read begun before a Delete landed is read again, never drawn over it', async () => {
    const slow = later();
    const e = await open((m) => (m === 'PUT' ? res(200, undefined) : res(200, { success: true })), { list: (n) => (n === 2 ? slow : n > 2 ? [TWIN] : [HOOK, TWIN]) });
    e.menuOf('Zapier'); await e.pick('Edit endpoint'); e.s.type(e.box('Name'), 'Mine'); await e.press('Save');   // an answer that names no endpoint: the list read again
    assert.equal(e.did.reads, 2);
    e.menuOf('Zapier'); await e.pick('Delete endpoint'); e.did.confirms[0].go(); await e.s.turns(6);
    assert.ok(!e.rowOf('Zapier'));
    slow.done([HOOK, TWIN]); await e.s.turns(8);
    assert.deepEqual([!!e.rowOf('Zapier'), !!e.rowOf('ERP'), e.did.reads], [false, true, 3], 'REGRESSION: a deleted endpoint drawn again');
});

test('WH6 a paused endpoint is told saving does not resume it; events no longer sent are drawn as held, never offered', async () => {
    const e = await open(() => res(200, {}), { list: [{ ...HOOK, active: false, eventTypes: ['task.overdue', 'lead.created'] }, TWIN] });
    e.menuOf('Zapier'); await e.pick('Edit endpoint');
    assert.ok(e.has('This endpoint is paused. Saving does not resume it.') && e.has('No longer sent') && e.ticked().includes('task.overdue'));
    e.s.press(e.buttons('Cancel')[0]);
    e.menuOf('ERP'); await e.pick('Edit endpoint');
    assert.ok(e.has('Edit webhook endpoint') && !e.has('This endpoint is paused.') && !e.has('No longer sent'));
    e.s.press(e.buttons('Cancel')[0]); await e.press('+ New endpoint');
    assert.ok(e.has('New webhook endpoint') && !e.has('No longer sent') && e.has('SPIFFs'));
});

test('WH6 Delete asks first; two out are both dimmed, each until its own answer; its menu waits, titled "Saving…"', async () => {
    const outs = { wh_1: later(), wh_2: later() };
    const e = await open((m, q) => outs[q.split('=')[1]]);
    for (const [name, i] of [['Zapier', 0], ['ERP', 1]]) {
        e.menuOf(name); await e.pick('Delete endpoint');
        assert.equal(e.did.sent.length, i, 'nothing sent before the answer');
        assert.equal(e.did.confirms[i].words, `Delete webhook endpoint "${name}"? It stops receiving events at once. This cannot be undone.`);
        e.did.confirms[i].go(); await e.s.turns(4);
    }
    assert.deepEqual(e.did.sent, [['DELETE', 'id=wh_1'], ['DELETE', 'id=wh_2']]);
    const dim = (n) => e.rowOf(n)?.props.style.opacity;
    assert.deepEqual([dim('Zapier'), dim('ERP')], [0.5, 0.5], 'REGRESSION: a second Delete lit the first row again');
    e.menuOf('Zapier');
    for (const words of ['Edit endpoint', 'Pause', 'Delete endpoint']) {
        const { onClick, title } = e.item(words).props;
        assert.deepEqual([e.item(words).props['aria-disabled'], title, onClick], [true, 'Saving…', undefined], words);
    }
    outs.wh_2.done(res(409, { error: 'Not now.' })); await e.s.turns(6);
    assert.deepEqual([dim('Zapier'), dim('ERP'), e.has('Not now.')], [0.5, 1, true]);
    outs.wh_1.done(res(200, { success: true })); await e.s.turns(6);
    assert.deepEqual([!!e.rowOf('Zapier'), !!e.rowOf('ERP')], [false, true]);
});

// ── WH7 literals ─────────────────────────────────────────────────────────────
// What Node dials is the URL parser's host. However an IPv4 or IPv6 address is spelt, the parser writes it as one, and that one is
// judged; a host it leaves as a name is no address to any reader of numbers. Judged here by Node's own BlockList, not the rule's table.
test('WH7 no spelling of an address is dialled unjudged: 20,000 seeded ones, each refused, a public address, or a name no one reads as a number', () => {
    let seed = 84;
    const rnd = (n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor((seed / 2 ** 32) * n); };
    const pick = (list) => list[rnd(list.length)];
    const closed = new BlockList(), closed6 = new BlockList();   // apart: a list of both reads an IPv4 by the IPv6 rules too
    for (const [a, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]]) closed.addSubnet(a, bits);
    for (const [a, bits] of [['::', 8], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) closed6.addSubnet(a, bits, 'ipv6');
    const spelt = (n) => pick([String(n), '0x' + n.toString(16), '0X' + n.toString(16).toUpperCase(), '0' + n.toString(8), '00' + n.toString(8), '0x0' + n.toString(16)]);
    const wide = (s) => [...s].map((c) => (/[0-9]/.test(c) && rnd(2) ? String.fromCharCode(c.charCodeAt(0) + 0xfee0) : c)).join('');
    const escaped = (s) => [...s].map((c) => (rnd(3) ? c : '%' + c.charCodeAt(0).toString(16))).join('');
    const four = () => {
        const p = pick([[127, 0, 0, 1], [10, rnd(256), rnd(256), rnd(256)], [169, 254, 169, 254], [192, 168, rnd(256), rnd(256)], [172, 16 + rnd(16), 0, 1], [0, 0, 0, 0], [rnd(256), rnd(256), rnd(256), rnd(256)]]);
        const at = 1 + rnd(4), tail = p.slice(at - 1).reduce((a, b) => a * 256 + b, 0);   // the last part swallows the rest: 127.1, 2130706433
        return [...p.slice(0, at - 1), tail].map(spelt).join(pick(['.', '.', '。', '．'])) + pick(['', '', '.', '..']);
    };
    const six = () => '[' + pick(['::ffff:127.0.0.1', '::127.0.0.1', '::ffff:7f00:1', '0:0:0:0:0:ffff:a9fe:a9fe', '::1', '::', 'fe80::1', 'fe80::1%25eth0', 'fd00::' + rnd(9999), '64:ff9b::10.0.0.1', '2606:4700::1111', '::FFFF:0A00:0001', '0::1', '::ffff:0x7f.1']) + ']';
    const tally = { refused: 0, address: 0, name: 0 };
    for (let i = 0; i < 20000; i++) {
        const host = rnd(5) ? pick([(s) => s, wide, escaped])(four()) : six();
        const raw = `https://${host}${pick(['', ':443', ':8443'])}/x`, r = checkDestination(raw);
        if (!r.ok) { tally.refused++; continue; }
        const dialled = urlToHttpOptions(new URL(r.value)).hostname, kind = isIP(dialled);
        if (!kind) { tally.name++; assert.ok(!/(^|\.)(0x[0-9a-f]*|\d+)\.?$/i.test(dialled), `REGRESSION: a number left as a name: ${raw} → ${dialled}`); continue; }
        tally.address++;
        assert.equal(kind === 6 ? closed6.check(dialled, 'ipv6') : closed.check(dialled), false, `REGRESSION: dialled ${dialled} for ${raw}`);
    }
    assert.ok(tally.refused > 9000 && tally.address > 1000, JSON.stringify(tally));
});
