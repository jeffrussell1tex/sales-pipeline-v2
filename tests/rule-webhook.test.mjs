// THE GUARD (state §0.346, guide §18b176; OPEN_ITEMS §1 item 7.6, batch B): a rule's webhook posts only where the one rule
// allows, through the one sender, and says how it ended in fixed words.
//
// The map (§0.336, "Found by §0.336's map" (a)) found an automation rule's webhook posted with fetch to any address its
// rule held — http, a private or local host, a name that resolved to one — followed redirects, waited 10 s, and wrote
// fetch's own error text (which can carry the address) on the run; any Manager could set the address; a rule could hold
// any number of them. Jeff, 9 Dec: "Check where it connects", "Error, say the status", "Admin-only when named", "One per
// rule", "Hide it from Managers".
//
//   RULE    webhooksNamedAnew / webhookRoleRefused / webhookUrlsRefused / maskedWebhookUrl / ruleShownTo /
//           webhookUrlsUnmasked / webhookAuditWords / runErrorShown (src/utils/automationEvents.js).
//   SERVER  automations.mjs: a webhook address named anew is an Admin's alone (403), one per rule, the one rule's (400),
//           nothing written; a held one never asked; a Manager reads each address as its host alone, and sending that
//           back keeps the stored one; the audit row names a host, never a path; a run's old webhook line in fixed words.
//   ENGINE  dispatch-automations.mjs: posted by the one sender — an address the rule refuses never dialled; done only
//           when answered 200–299, every other ending an Error in fixed words, never the address.
//   WIRING  no fetch in the engine or the endpoint; the editor's check and words.
// It waits by setImmediate turns only (state §0.251).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, ROOT } from './gates/engine.mjs';   // its import hooks fake the database and the sender's network leg

const G = globalThis.__gates;
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8').replace(/\r\n/g, '\n');
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const AE = await import(new URL('src/utils/automationEvents.js', ROOT).href);
const H = (url) => ({ type: 'webhook', params: url === undefined ? {} : { url } });
const TASK = { type: 'create_task', params: { title: 't' } };
const PUBLIC = 'https://hooks.example.com/in/K3Y?token=s3cret';
const ADMIN_ONLY = "Fire webhook (action 1): only an Admin can set or change a webhook's endpoint URL.";

// ── RULE ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('WH1 RULE §0.346: webhooksNamedAnew — an address the stored rule does not hold, as written; n its place among all the actions', () => {
    const anew = AE.webhooksNamedAnew;
    assert.deepEqual(anew([TASK, H(PUBLIC)], []), [{ n: 2, url: PUBLIC }], 'a create holds nothing: every webhook is anew');
    assert.deepEqual(anew([TASK, H(PUBLIC)], [H(PUBLIC)]), [], 'held, moved to another place: not anew');
    assert.deepEqual(anew([H(PUBLIC + 'x')], [H(PUBLIC)]), [{ n: 1, url: PUBLIC + 'x' }], 'changed');
    assert.deepEqual(anew([H(' ' + PUBLIC)], [H(PUBLIC)]), [{ n: 1, url: ' ' + PUBLIC }], 'held means as written');
    assert.deepEqual(anew([H(42)], [H(42)]), [], 'a held value that is no text is held too');
    assert.deepEqual(anew([H()], [H()]), [], 'a held blank');
    assert.deepEqual(anew([{ type: 'send_email', params: { url: PUBLIC } }], []), [], 'only a webhook');
    for (const junk of [null, undefined, 'x', {}, 7]) {
        assert.deepEqual(anew(junk, junk), [], `actions ${String(junk)}`);
        assert.deepEqual(anew([null, 'x', 3, H(PUBLIC)], junk), [{ n: 4, url: PUBLIC }], `held ${String(junk)}`);
    }
});

test('WH2 RULE §0.346: webhookUrlsRefused — one per rule, an address named anew blank or refused by the one rule, in its words, never the address; one held never asked', () => {
    const R = AE.webhookUrlsRefused;
    assert.equal(AE.WEBHOOKS_PER_RULE, 1);
    assert.equal(R([H(PUBLIC)], []), null);
    assert.equal(R([TASK], []), null);
    const refusedAs = (actions, held, words) => {
        const r = R(actions, held);
        assert.ok(r, `refused: ${JSON.stringify(actions)}`);
        assert.equal(r.status, 400);
        assert.equal(r.field, 'actions');
        assert.equal(r.error, words);
        for (const a of actions) if (a?.params?.url && typeof a.params.url === 'string') {
            const u = a.params.url.trim();
            if (u.length > 12) assert.ok(!r.error.includes(u), 'REGRESSION: the words repeat the address');
            assert.ok(!/s3cret|pw@/.test(r.error), 'REGRESSION: a secret in the words');
        }
    };
    refusedAs([H('')], [], 'Fire webhook (action 1): an endpoint URL is required.');
    refusedAs([TASK, H('   ')], [], 'Fire webhook (action 2): an endpoint URL is required.');
    refusedAs([H()], [], 'Fire webhook (action 1): an endpoint URL is required.');
    refusedAs([H('http://hooks.example.com/x')], [], 'Fire webhook (action 1): Endpoint URL must use https://.');
    refusedAs([H('https://user:pw@hooks.example.com/x')], [], 'Fire webhook (action 1): Endpoint URL must not carry a user name or password.');
    for (const host of ['https://127.0.0.1/x', 'https://10.0.0.5/x', 'https://[::ffff:7f00:1]/x', 'https://169.254.169.254/latest'])
        refusedAs([H(host)], [], 'Fire webhook (action 1): Endpoint URL must be a public address — not a private, local or reserved one.');
    refusedAs([H('https://localhost./x')], [], 'Fire webhook (action 1): Endpoint URL must be a public host — not a local or private name.');
    refusedAs([H('https://hooksbox/x')], [], 'Fire webhook (action 1): Endpoint URL must name a full host, like hooks.example.com.');
    refusedAs([H('https://hooks.example.com:22/x')], [], 'Fire webhook (action 1): Endpoint URL must use port 443, or a port from 1024 to 65535.');
    refusedAs([H(42)], [], 'Fire webhook (action 1): Endpoint URL must be text.');
    // One per rule (Jeff: "One per rule"): a second refused, naming both; a stored rule over it keeps saving while its count does not grow.
    const two = [H(PUBLIC), TASK, H('https://b.example.com/x')];
    refusedAs(two, [], 'Fire webhook (action 3): a rule fires one webhook — this one fires one already (action 1). For a second endpoint, make another rule on the same trigger.');
    refusedAs(two, [H(PUBLIC)], 'Fire webhook (action 3): a rule fires one webhook — this one fires one already (action 1). For a second endpoint, make another rule on the same trigger.');
    assert.equal(R(two, [H(PUBLIC), H('https://b.example.com/x')]), null, 'stored with two: kept with two');
    assert.ok(R([...two, H('https://c.example.com/x')], [H(PUBLIC), H('https://b.example.com/x')]), 'stored with two: a third refused');
    // Held: never asked again — the sender refuses it at each run, said on the run.
    for (const held of ['http://hooks.example.com/x', 'https://127.0.0.1/x', '', 42]) assert.equal(R([H(held)], [H(held)]), null, `held ${held}`);
    assert.ok(R([H('https://10.0.0.6/x')], [H('https://10.0.0.5/x')]), 'changed to another refused address: asked');
});

test('WH3 RULE §0.346: webhookRoleRefused — a webhook address named anew is an Admin\'s alone; keeping, moving, removing or a blank one never asked', () => {
    const R = AE.webhookRoleRefused;
    for (const role of ['Manager', 'User', 'Dispatcher', 'Technician', 'ReadOnly', 'Nonsense', undefined, null, 'admin', ' Admin']) {
        assert.deepEqual(R([H(PUBLIC)], [], role), { status: 403, error: ADMIN_ONLY, field: 'actions' }, `${role}: a new one`);
        assert.deepEqual(R([TASK, H(PUBLIC + 'x')], [H(PUBLIC)], role)?.error, "Fire webhook (action 2): only an Admin can set or change a webhook's endpoint URL.", `${role}: changed`);
        assert.ok(R([H(PUBLIC), H('https://b.example.com/')], [H(PUBLIC)], role), `${role}: added`);
        assert.equal(R([TASK, H(PUBLIC)], [H(PUBLIC)], role), null, `${role}: held, moved`);
        assert.equal(R([TASK], [H(PUBLIC)], role), null, `${role}: removed`);
        assert.equal(R([H('  ')], [], role), null, `${role}: a blank names no address — the URL rule refuses it`);
        assert.equal(R([TASK], [], role), null, `${role}: no webhook`);
    }
    assert.equal(R([H(PUBLIC)], [], 'Admin'), null);
    assert.equal(R([H('http://10.0.0.1/')], [], 'Admin'), null, 'the role check alone: the URL rule is its own');
});

test('WH4 RULE §0.346: a Manager reads a webhook as its host alone, and that sent back is the stored address (Jeff: "Hide it from Managers")', () => {
    const M = AE.maskedWebhookUrl;
    assert.equal(M(PUBLIC), 'https://hooks.example.com/…');
    assert.equal(M('https://hooks.example.com:8443/k?x=1#f'), 'https://hooks.example.com:8443/…', 'no path, query or fragment');
    assert.equal(M('https://u:p@hooks.example.com:8443/k'), '…', 'a user name and password: refused, so … alone');
    assert.equal(M('not a url'), '…');
    // An address the rule refuses is shown as … alone: its host could read as one that passes (the review's finding).
    for (const refused of ['https://u:p@hooks.example.com/x', 'http://hooks.example.com/x', 'https://10.0.0.1/x', 'https://hooks.example.com:22/x'])
        assert.equal(M(refused), AE.MASKED_REFUSED, refused);
    // Only text is masked: none, a blank or a value that is no text is shown as stored (the review's finding).
    for (const v of ['', '   ', undefined, null, 42, true]) assert.equal(M(v), v, String(v));
    const rule = { id: 'r', name: 'n', actions: [TASK, H(PUBLIC), { type: 'webhook', params: { url: PUBLIC, other: 1 } }] };
    const shown = AE.ruleShownTo(rule, 'Manager');
    assert.deepEqual(shown.actions.map((a) => a.params.url), [undefined, 'https://hooks.example.com/…', 'https://hooks.example.com/…']);
    assert.equal(shown.actions[2].params.other, 1, 'every other param as stored');
    assert.equal(rule.actions[1].params.url, PUBLIC, 'the stored rule untouched');
    assert.equal(AE.ruleShownTo(rule, 'Admin'), rule, 'an Admin reads it whole');
    for (const role of ['User', 'Nonsense', undefined]) assert.ok(!JSON.stringify(AE.ruleShownTo(rule, role)).includes('s3cret'), `${role}`);
    for (const junk of [null, undefined, {}, { actions: null }]) assert.equal(AE.ruleShownTo(junk, 'Manager'), junk);
    // Sent back: the stored address, each held one once, in order; anything else as sent.
    const U = AE.webhookUrlsUnmasked;
    const held = [H(PUBLIC), H('https://hooks.example.com/second')];
    assert.deepEqual(U([H('https://hooks.example.com/…'), H('https://hooks.example.com/…')], held, 'Manager').map((a) => a.params.url), [PUBLIC, 'https://hooks.example.com/second']);
    assert.deepEqual(U([H('https://hooks.example.com/…'), H('https://hooks.example.com/…'), H('https://hooks.example.com/…')], held, 'Manager').map((a) => a.params.url),
        [PUBLIC, 'https://hooks.example.com/second', 'https://hooks.example.com/…'], 'a third is no held one: as sent, then asked');
    assert.deepEqual(U([H('https://other.example.com/…')], held, 'Manager')[0].params.url, 'https://other.example.com/…');
    assert.deepEqual(U([H('https://hooks.example.com/…')], held, 'Admin')[0].params.url, 'https://hooks.example.com/…', 'an Admin read the whole address: what they send is what they meant');
    assert.deepEqual(U([H('…')], [H('not a url')], 'Manager')[0].params.url, 'not a url', 'an address that is no URL, shown "…", kept');
    assert.equal(U('x', held, 'Manager'), 'x');
    // A Manager's round trip: read, send back (as JSON carries it), no refusal, the stored value kept — an address, none,
    // a blank or a value that is no text alike (REGRESSION, the review's finding: '' sent back for none refused the save).
    for (const stored of [[H(PUBLIC)], [TASK, H()], [H(null)], [H('')], [H(42)], [H('not a url')], [H(PUBLIC), TASK]]) {
        const back = U(JSON.parse(JSON.stringify(AE.ruleShownTo({ actions: stored }, 'Manager').actions)), stored, 'Manager');
        assert.equal(AE.webhookRoleRefused(back, stored, 'Manager'), null, JSON.stringify(stored));
        assert.equal(AE.webhookUrlsRefused(back, stored), null, JSON.stringify(stored));
        assert.equal(AE.webhookSendBackRefused(back, stored, 'Manager'), null, JSON.stringify(stored));
        assert.deepEqual(back, JSON.parse(JSON.stringify(stored)), JSON.stringify(stored));
    }
    // Two stored on one host are shown alike: keeping all or none is taken; keeping some cannot say which (the review's finding).
    const R = AE.webhookSendBackRefused;
    const A2 = 'https://hooks.example.com/a', B2 = 'https://hooks.example.com/b', SHOWN = 'https://hooks.example.com/…';
    const two = [H(A2), TASK, H(B2)];
    assert.deepEqual(R([TASK, H(SHOWN)], two, 'Manager'), { status: 400, error: 'Fire webhook: this rule holds 2 webhooks to hooks.example.com, shown alike — an Admin removes one of them.', field: 'actions' });
    assert.equal(R([H(SHOWN), TASK, H(SHOWN)], two, 'Manager'), null, 'all kept');
    assert.equal(R([TASK], two, 'Manager'), null, 'none kept');
    assert.equal(R([TASK, H(SHOWN)], two, 'Admin'), null, 'an Admin reads them whole');
    assert.equal(R([TASK, H(SHOWN)], [H(A2), H('https://other.example.com/b')], 'Manager'), null, 'two hosts: each its own');
    assert.equal(R('x', two, 'Manager'), null);
});

test('WH6 RULE §0.346: webhookAddressWords — the words beside the box: the rule\'s refusal of an address, and that a held one is not sent', () => {
    const W = AE.webhookAddressWords;
    assert.equal(W(PUBLIC, []), null);
    for (const v of [undefined, null, '', '   ']) assert.equal(W(v, [H(v)]), null, `blank ${v}`);
    assert.equal(W('http://hooks.example.com/x', []), 'Endpoint URL must use https://.', 'named anew: the rule\'s words');
    assert.equal(W('http://hooks.example.com/x', [H('http://hooks.example.com/x')]), "Endpoint URL must use https://. This rule's webhook is not sent until the address is changed.", 'held: not sent');
    assert.equal(W('http://hooks.example.com/x', [H('http://hooks.example.com/y')]), 'Endpoint URL must use https://.', 'another held: named anew');
    assert.equal(W('http://hooks.example.com/x', [{ type: 'send_email', params: { url: 'http://hooks.example.com/x' } }]), 'Endpoint URL must use https://.', 'only a webhook holds an address');
    assert.equal(W(42, [H(42)]), "Endpoint URL must be text. This rule's webhook is not sent until the address is changed.");
    // A Manager's editor: the held refused address shown as … says so (REGRESSION: masked to a host that passed, no words).
    const stored = [H('https://u:p@hooks.example.com/x')];
    const shown = AE.ruleShownTo({ actions: stored }, 'Manager').actions;
    assert.equal(W(shown[0].params.url, shown), "The address saved for this webhook is not one the app posts to. This rule's webhook is not sent until an Admin changes it.");
    assert.equal(W('…', []), 'Endpoint URL must start with https://.', 'typed anew: the rule\'s words');
    const back = AE.webhookUrlsUnmasked(shown, stored, 'Manager');
    assert.deepEqual(back, stored, 'sent back: the stored address');
    assert.equal(AE.webhookRoleRefused(back, stored, 'Manager'), null);
    const twoRefused = [H('http://a.example.com/x'), H('http://b.example.com/y')];
    assert.equal(AE.webhookSendBackRefused([H('…')], twoRefused, 'Manager').error, 'Fire webhook: this rule holds 2 webhooks to addresses the app does not post to, shown alike — an Admin removes one of them.');
});

test('WH5 RULE §0.346: the audit words name a host, never a path or query; an old run line reads in fixed words', async () => {
    const W = AE.webhookAuditWords;
    assert.equal(W([TASK, H(PUBLIC)]), ' · webhook to hooks.example.com');
    assert.equal(W([TASK]), '');
    assert.equal(W([H(PUBLIC)], []), ' · webhook to hooks.example.com added');
    assert.equal(W([TASK], [H(PUBLIC)]), ' · webhook to hooks.example.com removed');
    assert.equal(W([H('https://b.example.com/z')], [H(PUBLIC)]), ' · webhook moved from hooks.example.com to b.example.com');
    assert.equal(W([TASK, H(PUBLIC)], [H(PUBLIC)]), '', 'kept: nothing said');
    assert.equal(W([H(PUBLIC + '2')], [H(PUBLIC)]), ' · webhook moved from hooks.example.com to hooks.example.com', 'a path changed: said, by host');
    assert.equal(W([H('https://u:p@x.example.com/k')], []).includes('u:p'), false);
    assert.equal(W([H('')], []), ' · webhook to no address added');
    const S = AE.runErrorShown;
    const kept = ['webhook: skipped — no url', 'webhook: the endpoint answered 500', 'webhook: the endpoint answered 302 — redirects are not followed',
        'webhook: not sent — the address is not allowed', 'webhook: not sent — the endpoint could not be reached', "webhook: not sent — the name's DNS servers did not answer",
        'webhook: no answer within 4 s — it may have arrived', 'webhook: the connection closed before an answer — it may have arrived', 'create_task: the record has no owner — task left unassigned'];
    for (const line of kept) assert.equal(S(line), line, line);
    for (const old of ['webhook: fetch failed', 'webhook: Failed to parse URL from https://u:pw@10.0.0.1/s3cret', 'webhook: The operation was aborted due to timeout', 'webhook: the endpoint answered 2000'])
        assert.equal(S(old), AE.WEBHOOK_OLD_LINE, old);
    // An old line whose text held the separator (joined raw before §0.343): what follows it, up to the next action's line, goes with it.
    assert.equal(S(['webhook: Failed to parse URL from hooks example.com/k', 'S3CRETKEY', 'more', 'create_task: x', 'tail'].join(AE.RUN_SEPARATOR)),
        [AE.WEBHOOK_OLD_LINE, 'create_task: x', 'tail'].join(AE.RUN_SEPARATOR), 'REGRESSION: an old line\'s tail shown as its own line');
    assert.equal(S(['evaluation failed', 'webhook: the endpoint answered 500', 'x'].join(AE.RUN_SEPARATOR)), ['evaluation failed', 'webhook: the endpoint answered 500', 'x'].join(AE.RUN_SEPARATOR), 'after a kept line nothing is dropped');
    // Every line the engine can write is shown as written: each ending the sender names (the review's finding — a hand list drifted).
    const O = await import(new URL('src/utils/outboundOutcome.js', ROOT).href);
    for (const [outcome, whys] of Object.entries(O.OUTBOUND_WHYS)) for (const why of [...whys, 'other']) {
        const line = 'webhook: ' + O.outboundSaid({ outcome, why });
        assert.equal(S(line), line, line);
    }
    assert.deepEqual(Object.keys(O.OUTBOUND_WHYS), ['refused', 'unreached', 'unknown'], 'every ending but an answer');
    for (const why of ['name', 'dns', 'lookup', 'certificate', 'connect', 'deadline']) assert.ok(O.OUTBOUND_WHYS.unreached.includes(why), why);
    assert.equal(S(['create_task: x', 'webhook: getaddrinfo ENOTFOUND 10.0.0.1'].join(AE.RUN_SEPARATOR)), ['create_task: x', AE.WEBHOOK_OLD_LINE].join(AE.RUN_SEPARATOR));
    assert.equal(AE.runStatusShown({ status: 'success', actionsExecuted: 1, error: S('webhook: fetch failed') }), 'error', 'still read as Error (§0.344)');
    for (const v of [null, undefined, '']) assert.equal(S(v), v);
});

// ── SERVER ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const handler = await load('automations');
const RUNS = [{ id: 'run_1', orgId: 'org_a', automationId: 'auto_w1', status: 'error', actionsExecuted: 0, error: 'webhook: Failed to parse URL from https://u:pw@10.0.0.1/s3cret' }];
// One request as `role`, the stored rule holding `stored` actions (none: no rule): { status, body, writes, audit }.
// `missed`: the update writes no row (the rule changed since it was read), the rule still read.
const call = async ({ method, body, role = 'Admin', stored = null, qs = {}, missed = false }) => {
    const rule = stored && { id: 'auto_w1', orgId: 'org_a', name: 'Rule', triggerEvent: 'lead.created', conditions: [], actions: stored, active: true, runCount: 0 };
    const was = { ops: G.ops, rows: G.rows, auth: G.auth };
    G.ops = [];
    G.rows = (op) => (op.table === 'automations'
        ? (op.kind === 'insert' ? [{ id: 'auto_new', ...op.given }] : op.kind === 'update' ? (rule && !missed ? [{ ...rule, ...op.given }] : []) : rule ? [rule] : [])
        : op.table === 'automation_runs' ? RUNS : []);
    G.auth = { userId: 'user_me', orgId: 'org_a', userRole: role, managedReps: [], orgRole: null, error: null };
    let res;
    try { res = await handler({ httpMethod: method, headers: {}, queryStringParameters: qs, path: '/.netlify/functions/automations', body: method === 'GET' ? null : JSON.stringify(body) }, {}); }
    finally { await new Promise((r) => setImmediate(r)); }
    const ops = G.ops;
    Object.assign(G, was);
    const writes = ops.filter((o) => ['insert', 'update', 'delete'].includes(o.kind) && o.table === 'automations');
    const audit = ops.find((o) => o.kind === 'insert' && o.given && typeof o.given.action === 'string' && o.given.action.startsWith('automation.'))?.given;
    return { status: res.statusCode, body: JSON.parse(res.body), writes, audit };
};
const NEW = (actions) => ({ name: 'R', triggerEvent: 'lead.created', actions });

test('WS1 SERVER §0.346: a create naming a webhook — an Admin\'s alone, one per rule, an address the one rule takes; nothing written when refused', async () => {
    const mgr = await call({ method: 'POST', body: NEW([H(PUBLIC)]), role: 'Manager' });
    assert.deepEqual([mgr.status, mgr.body.error, mgr.body.field, mgr.writes.length], [403, ADMIN_ONLY, 'actions', 0], 'REGRESSION: a Manager set a webhook\'s address (Jeff: "Admin-only when named")');
    const mgrHttp = await call({ method: 'POST', body: NEW([H('http://10.0.0.5/')]), role: 'Manager' });
    assert.equal(mgrHttp.status, 403, 'the caller before the address');
    const adm = await call({ method: 'POST', body: NEW([H(PUBLIC)]) });
    assert.equal(adm.status, 201);
    assert.equal(adm.writes.length, 1);
    assert.equal(adm.body.automation.actions[0].params.url, PUBLIC, 'stored as sent, an Admin reads it whole');
    assert.equal(adm.audit.detail, 'on lead.created · 1 action · webhook to hooks.example.com', 'the host alone in the audit row');
    for (const [actions, words] of [
        [[H('http://10.0.0.5/')], 'Fire webhook (action 1): Endpoint URL must use https://.'],
        [[H('https://[::ffff:127.0.0.1]/x')], 'Fire webhook (action 1): Endpoint URL must be a public address — not a private, local or reserved one.'],
        [[H('')], 'Fire webhook (action 1): an endpoint URL is required.'],
        [[H(PUBLIC), H('https://b.example.com/')], 'Fire webhook (action 2): a rule fires one webhook — this one fires one already (action 1). For a second endpoint, make another rule on the same trigger.'],
    ]) {
        const r = await call({ method: 'POST', body: NEW(actions) });
        assert.deepEqual([r.status, r.body.error, r.writes.length], [400, words, 0], words);
    }
    // An address is stored as the one rule writes it (§0.358), never as typed; what was pasted round or inside it refused.
    const typed = await call({ method: 'POST', body: NEW([TASK, H('  HTTPS://Hooks.Example.com/x ')]) });
    assert.deepEqual([typed.status, typed.writes[0].given.actions], [201, [TASK, H('https://hooks.example.com/x')]], 'stored as parsed; every other action as sent');
    const pasted = await call({ method: 'POST', body: NEW([H('https://hooks.example.com/x Copy to clipboard')]) });
    assert.deepEqual([pasted.status, pasted.body.error, pasted.writes.length], [400, 'Fire webhook (action 1): Endpoint URL must not have a space or a line break inside it — paste the address alone.', 0], 'REGRESSION: a label pasted with the address became part of it');
    const mgrTask = await call({ method: 'POST', body: NEW([TASK]), role: 'Manager' });
    assert.equal(mgrTask.status, 201, 'a Manager keeps every other rule');
    const mgrBlank = await call({ method: 'POST', body: NEW([H('')]), role: 'Manager' });
    assert.deepEqual([mgrBlank.status, mgrBlank.writes.length], [400, 0], 'a blank names no address: the URL rule refuses it');
});

test('WS2 SERVER §0.346: an edit — a Manager keeps, moves or removes a webhook, and sends back what they were shown; changing or adding one is an Admin\'s; one held never asked', async () => {
    const shownBack = await call({ method: 'PUT', body: { id: 'auto_w1', name: 'Renamed', actions: [TASK, H('https://hooks.example.com/…')] }, role: 'Manager', stored: [H(PUBLIC)] });
    assert.equal(shownBack.status, 200, 'REGRESSION: a Manager\'s unchanged send-back read as a change');
    assert.equal(shownBack.writes[0].given.actions[1].params.url, PUBLIC, 'REGRESSION: the stored address written over by what the Manager was shown');
    assert.equal(shownBack.body.automation.actions[1].params.url, 'https://hooks.example.com/…', 'the answer masked for them too');
    assert.equal(shownBack.audit.detail, 'on lead.created · 2 actions · active', 'kept: nothing said of the webhook');
    for (const [actions, what] of [[[H(PUBLIC + 'x')], 'changed'], [[H('https://hooks.example.com/…'), H('https://b.example.com/')], 'added'], [[H('https://other.example.com/x')], 'replaced']]) {
        const r = await call({ method: 'PUT', body: { id: 'auto_w1', actions }, role: 'Manager', stored: [H(PUBLIC)] });
        assert.deepEqual([r.status, r.writes.length], [403, 0], what);
    }
    const removed = await call({ method: 'PUT', body: { id: 'auto_w1', actions: [TASK] }, role: 'Manager', stored: [H(PUBLIC)] });
    assert.equal(removed.status, 200);
    assert.equal(removed.audit.detail, 'on lead.created · 1 action · active · webhook to hooks.example.com removed');
    const toggle = await call({ method: 'PUT', body: { id: 'auto_w1', active: false }, role: 'Manager', stored: [H(PUBLIC)] });
    assert.equal(toggle.status, 200);
    const trig = await call({ method: 'PUT', body: { id: 'auto_w1', triggerEvent: 'lead.converted', conditions: [] }, role: 'Manager', stored: [H(PUBLIC)] });
    assert.equal(trig.status, 200, 'a Manager changes the trigger of a rule holding a webhook');
    // An Admin: a held address the rule refuses stands; another refused one asked.
    const heldBad = await call({ method: 'PUT', body: { id: 'auto_w1', name: 'x', actions: [H('http://10.0.0.5/'), TASK] }, stored: [H('http://10.0.0.5/')] });
    assert.equal(heldBad.status, 200);
    const otherBad = await call({ method: 'PUT', body: { id: 'auto_w1', actions: [H('http://10.0.0.6/')] }, stored: [H('http://10.0.0.5/')] });
    assert.deepEqual([otherBad.status, otherBad.body.error, otherBad.writes.length], [400, 'Fire webhook (action 1): Endpoint URL must use https://.', 0]);
    const moved = await call({ method: 'PUT', body: { id: 'auto_w1', actions: [H('https://b.example.com/x?k=s3cret')] }, stored: [H(PUBLIC)] });
    assert.equal(moved.status, 200);
    assert.equal(moved.audit.detail, 'on lead.created · 1 action · active · webhook moved from hooks.example.com to b.example.com');
    assert.equal(moved.body.automation.actions[0].params.url, 'https://b.example.com/x?k=s3cret', 'an Admin reads it whole');
    const two = await call({ method: 'PUT', body: { id: 'auto_w1', actions: [H(PUBLIC), H('https://b.example.com/')] }, stored: [H(PUBLIC)] });
    assert.deepEqual([two.status, two.writes.length], [400, 0], 'one per rule on an edit too');
    const keptTwo = await call({ method: 'PUT', body: { id: 'auto_w1', actions: [H(PUBLIC), H('https://b.example.com/')] }, stored: [H(PUBLIC), H('https://b.example.com/')] });
    assert.equal(keptTwo.status, 200, 'a rule stored with two keeps saving');
    const gone = await call({ method: 'PUT', body: { id: 'auto_w1', actions: [H(PUBLIC)] }, role: 'Manager' });
    assert.equal(gone.status, 404, 'no rule held: 404, before any check');
    // The write holds what it was judged on (the review's finding): a Manager's save of actions missed — the rule changed
    // since it was read — is a 409 `stale`; an Admin's, who may name any address, is not held so.
    const stale = await call({ method: 'PUT', body: { id: 'auto_w1', actions: [H('https://hooks.example.com/…')] }, role: 'Manager', stored: [H(PUBLIC)], missed: true });
    assert.deepEqual([stale.status, stale.body.code, stale.body.error], [409, 'stale', 'This rule changed since it was read — read it again, then save.'], 'REGRESSION: a Manager\'s save written over an Admin\'s change');
    const adminMissed = await call({ method: 'PUT', body: { id: 'auto_w1', actions: [H(PUBLIC)] }, stored: [H(PUBLIC)], missed: true });
    assert.equal(adminMissed.status, 404);
    const nameOnly = await call({ method: 'PUT', body: { id: 'auto_w1', name: 'n' }, role: 'Manager', stored: [H(PUBLIC)], missed: true });
    assert.equal(nameOnly.status, 404, 'no actions named: not held by them');
    // Two on one host, some kept: refused in words, nothing written (the review's finding).
    const twoHeld = [H('https://hooks.example.com/a'), H('https://hooks.example.com/b')];
    const some = await call({ method: 'PUT', body: { id: 'auto_w1', actions: [H('https://hooks.example.com/…')] }, role: 'Manager', stored: twoHeld });
    assert.deepEqual([some.status, some.writes.length], [400, 0]);
    const legacy = await call({ method: 'PUT', body: { id: 'auto_w1', name: 'x', actions: [TASK, { type: 'webhook', params: {} }] }, role: 'Manager', stored: [TASK, { type: 'webhook', params: {} }] });
    assert.equal(legacy.status, 200, 'REGRESSION: a rule stored with a webhook of no address could not be edited by a Manager');
});

test('WS2b SERVER §0.358: an edit stores an address named anew as the one rule writes it; one the rule holds stays exactly as held, whatever it is', async () => {
    const moved = await call({ method: 'PUT', body: { id: 'auto_w1', actions: [TASK, H(' https://B.example.com')] }, stored: [H(PUBLIC)] });
    assert.deepEqual([moved.status, moved.writes[0].given.actions], [200, [TASK, H('https://b.example.com/')]]);
    // What else the action holds stays with it.
    const more = { type: 'webhook', note: 'n', params: { url: 'HTTPS://b.example.com/y', kept: 'k' } };
    const kept = await call({ method: 'PUT', body: { id: 'auto_w1', actions: [more] }, stored: [H(PUBLIC)] });
    assert.deepEqual(kept.writes[0].given.actions, [{ type: 'webhook', note: 'n', params: { url: 'https://b.example.com/y', kept: 'k' } }], 'the address alone rewritten');
    // Held from before: a raw space, another spelling, no address at all — never asked, never rewritten.
    for (const url of ['https://hooks.example.com/x Copy to clipboard', 'HTTPS://Hooks.Example.com', 'http://10.0.0.5/']) {
        const r = await call({ method: 'PUT', body: { id: 'auto_w1', name: 'Renamed', actions: [H(url)] }, stored: [H(url)] });
        assert.deepEqual([r.status, r.writes[0].given.actions], [200, [H(url)]], url);
    }
    // A rule with no webhook: its actions as sent.
    const plain = await call({ method: 'PUT', body: { id: 'auto_w1', actions: [TASK] }, stored: [TASK] });
    assert.deepEqual([plain.status, plain.writes[0].given.actions], [200, [TASK]]);
});

test('WS3 SERVER §0.346: the reads — a Manager reads every webhook as its host alone, an Admin whole; an old run line in fixed words, for both', async () => {
    const stored = [TASK, H(PUBLIC)];
    const mgr = await call({ method: 'GET', role: 'Manager', stored });
    assert.equal(mgr.status, 200);
    assert.equal(mgr.body.automations[0].actions[1].params.url, 'https://hooks.example.com/…');
    assert.ok(!JSON.stringify(mgr.body).includes('s3cret'), 'REGRESSION: a Manager read a webhook\'s key');
    const adm = await call({ method: 'GET', role: 'Admin', stored });
    assert.equal(adm.body.automations[0].actions[1].params.url, PUBLIC);
    for (const role of ['Admin', 'Manager']) {
        const runs = await call({ method: 'GET', role, qs: { runs: 'auto_w1' } });
        assert.equal(runs.body.runs[0].error, AE.WEBHOOK_OLD_LINE, role);
        assert.equal(runs.body.runs[0].status, 'error', 'every other field as stored');
    }
});

// ── ENGINE ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const { dispatchAutomations } = await import(new URL('netlify/functions/dispatch-automations.mjs', ROOT).href);
// One firing of one rule holding `actions`; the sender's network leg answers `hook(u, init)`: { runs, hooks, dialled }.
const fire = async (actions, hook = () => ({ outcome: 'answered', status: 200 })) => {
    const rule = { id: 'auto_e1', orgId: 'org_e', name: 'Rule', triggerEvent: 'lead.created', active: true, conditions: [], actions, runCount: 0 };
    const was = { ops: G.ops, rows: G.rows, outbound: G.outbound };
    const hooks = [];
    G.ops = [];
    G.rows = (op) => (op.table === 'automations' ? [rule] : []);
    G.outbound = (u, init) => { hooks.push({ url: u.href, init }); return hook(u, init); };
    try { await dispatchAutomations('org_e', 'lead.created', { id: 'lead_e1', first_name: 'Ada', email: 'ada@lead.example.com', owner_id: null }); }
    finally { await new Promise((r) => setImmediate(r)); }
    const ops = G.ops;
    Object.assign(G, was);
    return { runs: ops.filter((o) => o.kind === 'insert' && o.table === 'automation_runs').map((o) => o.given), hooks, dialled: ops.filter((o) => o.kind === 'fetch').length };
};

test('WE1 ENGINE §0.346: an address the rule refuses — held from before, or a name resolving to one — is never dialled; the run says so, never the address', async () => {
    for (const url of ['http://hooks.example.com/x', 'https://10.0.0.5/x', 'https://127.0.0.1:8443/x', 'https://[::ffff:7f00:1]/x', 'https://u:pw@hooks.example.com/s3cret', 'https://hooks.local/x', 'https://intranet/x', 42, 'not a url']) {
        const r = await fire([H(url), TASK]);
        assert.equal(r.hooks.length, 0, `REGRESSION: dialled ${url}`);
        assert.equal(r.dialled, 0, `${url}: nothing sent`);
        assert.equal(r.runs.length, 1);
        assert.equal(r.runs[0].status, 'error');
        assert.ok(r.runs[0].error.startsWith('webhook: not sent — the address is not allowed'), `${url}: ${r.runs[0].error}`);
        assert.ok(!/pw|s3cret|10\.0\.0\.5|127\.0\.0\.1|hooks\.local|intranet/.test(r.runs[0].error), `REGRESSION: the run holds the address: ${r.runs[0].error}`);
    }
    // A public name whose lookup answers a private address: the sender refuses it there (state §0.345) — said the same.
    const resolved = await fire([H(PUBLIC)], () => ({ outcome: 'refused', why: 'address' }));
    assert.equal(resolved.runs[0].error, 'webhook: not sent — the address is not allowed');
});

test('WE2 ENGINE §0.346: done only when answered 200–299; every other ending an Error in fixed words (Jeff: "Error, say the status")', async () => {
    const one = async (ending) => { const r = await fire([H(PUBLIC)], () => ending); return [r.runs[0].status, r.runs[0].actionsExecuted, r.runs[0].error]; };
    for (const status of [200, 201, 204, 299]) assert.deepEqual(await one({ outcome: 'answered', status }), ['success', 1, null], `${status}`);
    assert.deepEqual(await one({ outcome: 'answered', status: 300 }), ['error', 0, 'webhook: the endpoint answered 300 — redirects are not followed']);
    assert.deepEqual(await one({ outcome: 'answered', status: 302 }), ['error', 0, 'webhook: the endpoint answered 302 — redirects are not followed']);
    assert.deepEqual(await one({ outcome: 'answered', status: 199 }), ['error', 0, 'webhook: the endpoint answered 199']);
    assert.deepEqual(await one({ outcome: 'answered', status: 404 }), ['error', 0, 'webhook: the endpoint answered 404']);
    assert.deepEqual(await one({ outcome: 'answered', status: 503 }), ['error', 0, 'webhook: the endpoint answered 503']);
    assert.deepEqual(await one({ outcome: 'unreached', why: 'name' }), ['error', 0, 'webhook: not sent — the name was not found']);
    assert.deepEqual(await one({ outcome: 'unreached', why: 'connect' }), ['error', 0, 'webhook: not sent — the endpoint could not be reached']);
    assert.deepEqual(await one({ outcome: 'unknown', why: 'deadline' }), ['error', 0, 'webhook: no answer within 4 s — it may have arrived']);
    assert.deepEqual(await one({ outcome: 'unknown', why: 'reset' }), ['error', 0, 'webhook: the connection closed before an answer — it may have arrived']);
    // Every ending the sender names, written by the engine and shown by the run history as written (the review's finding).
    const O = await import(new URL('src/utils/outboundOutcome.js', ROOT).href);
    for (const [outcome, whys] of Object.entries(O.OUTBOUND_WHYS)) for (const why of whys) {
        const [status, , line] = await one({ outcome, why });
        assert.equal(status, 'error', `${outcome}/${why}`);
        assert.equal(line, 'webhook: ' + O.outboundSaid({ outcome, why }));
        assert.equal(AE.runErrorShown(line), line, `REGRESSION: ${line} shown as the old line`);
    }
    for (const status of [302, 500]) { const [, , line] = await one({ outcome: 'answered', status }); assert.equal(AE.runErrorShown(line), line); }
    assert.deepEqual(await one({ outcome: 'answered', status: '200', error: 'https://10.0.0.1/' }), ['error', 0, 'webhook: the connection closed before an answer — it may have arrived'], 'an ending it cannot read: not known, never its text');
    const threw = await fire([H(PUBLIC)], () => { throw new Error('connect ECONNREFUSED 10.0.0.9:443 https://u:pw@x/'); });
    assert.deepEqual([threw.runs[0].status, threw.runs[0].error], ['error', 'webhook: the connection closed before an answer — it may have arrived'], 'a throw: may have arrived, never its words');
    const next = await fire([H(PUBLIC), TASK], () => ({ outcome: 'answered', status: 500 }));
    assert.equal(next.runs[0].status, 'error');
    assert.equal(next.runs[0].actionsExecuted, 1, 'the next action still runs');
});

test('WE3 ENGINE §0.346: what is posted — the event, the org and the record, as JSON, with its headers, to the stored address, once', async () => {
    const r = await fire([H(PUBLIC)]);
    assert.equal(r.hooks.length, 1);
    assert.equal(r.hooks[0].url, PUBLIC);
    assert.deepEqual(JSON.parse(r.hooks[0].init.body), { event: 'lead.created', org_id: 'org_e', data: { id: 'lead_e1', first_name: 'Ada', email: 'ada@lead.example.com', owner_id: null } });
    assert.deepEqual(r.hooks[0].init.headers, { 'Content-Type': 'application/json', 'X-SPT-Event': 'lead.created', 'User-Agent': 'Accelerep-Automations/1.0' });
});

test('WE4 ENGINE §0.346: a blank address is a skip, never dialled', async () => {
    for (const p of [{}, { url: '' }, { url: '   ' }, { url: null }]) {
        const r = await fire([{ type: 'webhook', params: p }]);
        assert.deepEqual([r.runs[0].status, r.runs[0].error, r.hooks.length, r.dialled], ['skipped', 'webhook: skipped — no url', 0, 0], JSON.stringify(p));
    }
    const none = await fire([{ type: 'webhook' }]);
    assert.deepEqual([none.runs[0].status, none.hooks.length], ['skipped', 0]);
});

// ── WIRING ────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('WIRING §0.346: the engine and the endpoint post through the one sender alone; the checks in order; the editor\'s check and words', () => {
    const engine = code(read('netlify/functions/dispatch-automations.mjs'));
    assert.ok(!/\bfetch\s*\(/.test(engine), 'REGRESSION: the engine posts around the one sender');
    assert.ok(engine.includes("import { postOutbound } from './_outbound.mjs';"));
    const hookCase = engine.slice(engine.indexOf("case 'webhook': {"), engine.indexOf("case 'send_slack': {"));
    // The sender holds the webhook's time; the engine's one bound of its own is a rule's mail (§0.348, every event's since §0.358), in send_email.
    const mailCase = engine.slice(engine.indexOf("case 'send_email': {"), engine.indexOf("case 'webhook': {"));
    assert.ok(!hookCase.includes('AbortSignal.timeout') && engine.split('AbortSignal.timeout').length - 1 === 1 && mailCase.includes('signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),'), 'the sender holds the time');
    assert.ok(hookCase.length > 100 && !/\.message\b/.test(hookCase), 'REGRESSION: the network\'s own words on the run');
    assert.ok(hookCase.includes('if (outboundDelivered(ended)) return { type: \'webhook\', status: \'ok\' };'));
    assert.ok(hookCase.includes("return { type: 'webhook', status: 'error', reason: outboundSaid(ended) };"));
    const ep = code(read('netlify/functions/automations.mjs'));
    assert.ok(!/\bfetch\s*\(/.test(ep));
    const post = ep.slice(ep.indexOf("if (event.httpMethod === 'POST')"), ep.indexOf("if (event.httpMethod === 'PUT')"));
    const put = ep.slice(ep.indexOf("if (event.httpMethod === 'PUT')"), ep.indexOf("if (event.httpMethod === 'DELETE')"));
    const at = (s, x) => { const i = s.indexOf(x); assert.ok(i >= 0, x); return i; };
    assert.ok(at(post, 'webhookRoleRefused(data.actions, [], userRole)') < at(post, 'webhookUrlsRefused(data.actions, [])'), 'the caller first');
    assert.ok(at(post, 'webhookUrlsRefused(data.actions, [])') < at(post, 'db.insert(automations)'));
    assert.ok(at(put, 'webhookSendBackRefused(data.actions, held.actions, userRole)') < at(put, 'data.actions = webhookUrlsUnmasked(data.actions, held.actions, userRole);'));
    assert.ok(at(put, 'data.actions = webhookUrlsUnmasked(data.actions, held.actions, userRole);') < at(put, 'webhookRoleRefused(data.actions, held.actions, userRole)'), 'what they were shown read back first');
    assert.ok(put.includes("const judged = 'actions' in data && !isAdmin(userRole);"));
    assert.ok(put.includes('? and(eq(automations.id, data.id), eq(automations.orgId, orgId), sql`${automations.actions} is not distinct from ${JSON.stringify(held.actions ?? null)}::jsonb`)'), 'the write holds the actions it was judged on');
    assert.ok(at(put, 'webhookRoleRefused(data.actions, held.actions, userRole)') < at(put, 'webhookUrlsRefused(data.actions, held.actions)'));
    assert.ok(at(put, 'webhookUrlsRefused(data.actions, held.actions)') < at(put, '.update(automations)'));
    assert.ok(ep.includes('JSON.stringify({ automations: rules.map((r) => ruleShownTo(r, userRole)) })'));
    assert.ok(ep.includes('JSON.stringify({ automation: ruleShownTo(updated, userRole) })'));
    assert.ok(ep.includes('JSON.stringify({ automation: ruleShownTo(inserted, userRole) })'));
    assert.ok(ep.includes('runs: runs.map((r) => ({ ...r, error: runErrorShown(r.error) }))'));
    const ui = code(read('src/Tabs/settings/integrations/AutomationsDetail.jsx'));
    assert.ok(ui.includes('        const badHook = webhookUrlsRefused(actions, editing ? rule?.actions : []);\n        if (badHook) { setError(badHook.error); setStep(3); return; }'));
    assert.ok(read('src/Tabs/settings/integrations/AutomationsDetail.jsx').includes(`const HOOK_HELP = "Posts the event's record as JSON to this address when the rule runs — on a lead trigger, a web-form lead's too. One https:// address on the public internet — no user name or password in it, port 443 or 1024–65535; a private, local or reserved address is refused, at Save and before every post. Redirects are not followed. An answer outside 200–299, or none within 4 seconds, shows as an Error in the run history. One webhook per rule. The post is not signed; to verify where a post came from, use Settings → Webhooks.";`));
    assert.ok(ui.includes('{webhookAddressWords(action.params.url, heldActions) && <div style={{ fontSize:11, color:T.danger, marginTop:4, lineHeight:1.5 }}>{webhookAddressWords(action.params.url, heldActions)}</div>}'), 'the words beside the box, WH6\'s');
    assert.ok(!ui.includes('checkDestination'), 'the editor asks the one module, never the rule a second way');
});
