// THE GUARD (state §0.428, guide §18b241; the batch plan's step 81): what a rule does and says when it runs.
//
//   ASSIGNEE  an id picked that is no member here is never looked up by name; the task goes to the record's owner; a typed
//             name's task carries the member's name as it is now
//   OWNER     {{sales_rep}} and {{assigned_to}}, a condition on them and a webhook read the owner's name now
//   MAIL      to a typed address or a lead: from the org, answered to its support email; to the owner: the app's
//   WORDS     a fault of ours in fixed words on the run; its cause in the log, never the statement or its values
//   SLACK     the Admin's test says why it did not post; the engine's text is one line and says where it was cut
//   LINKS     every link in server markup is the app's own or a web address; nothing is spliced into a <style> or <script>
//   RENDER    every email and Slack template, each field present, absent, zero and a tag
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import { ask, load, ROOT } from './gates/engine.mjs';   // its import hooks fake the database, so the engine loads as it runs

const G = globalThis.__gates;
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8').replace(/\r\n/g, '\n');
const AE = await import(new URL('src/utils/automationEvents.js', ROOT).href);
const { dispatchAutomations } = await import(new URL('netlify/functions/dispatch-automations.mjs', ROOT).href);
const { emailTemplates } = await import(new URL('netlify/functions/send-email.mjs', ROOT).href);
const { slackTemplates } = await import(new URL('netlify/functions/send-slack.mjs', ROOT).href);
const { invalidateRoster } = await import(new URL('netlify/functions/_lib.mjs', ROOT).href);

const OLGA = { id: 'usr_olga', orgId: 'org_r', clerkUserId: 'user_olga', name: 'Olga Now', email: 'olga@org.test', active: true, role: 'User' };
const PAT = { id: 'usr_pat', orgId: 'org_r', clerkUserId: 'user_pat', name: 'Pat Picked', email: 'pat@org.test', active: true, role: 'User' };
const HOOK = 'https://hooks.slack.com/services/T0/B0/X';
const ORG = { orgId: 'org_r', extra: { companyDisplayName: 'Acme Field Co', companySupportEmail: 'help@acme.test', slackConfig: { webhookUrl: HOOK, enabled: true } } };
const DEAL = { id: 'opp_1', opportunity_name: 'Big deal', account: 'Acme', sales_rep: 'Olga Before', owner_id: 'usr_olga', stage: 'Proposal' };
const LEAD = { id: 'lead_1', first_name: 'Ann', last_name: 'Lee', email: 'ann@lead.test', assigned_to: 'Olga Before', owner_id: 'usr_olga', status: 'New' };

// One firing of one rule, everything it reaches faked. `rows(op)` answers a read or a write before the defaults: rows, or it throws.
const fire = async ({ trigger = 'opportunity.stage_changed', data = DEAL, actions, conditions = [], users = [OLGA, PAT], settings = [ORG], rows = () => undefined, opts }) => {
    const was = { rows: G.rows, ops: G.ops, outbound: G.outbound, fetch: globalThis.fetch, key: process.env.RESEND_API_KEY, error: console.error, warn: console.warn };
    const mails = [], posts = [], hooks = [], logged = [];
    invalidateRoster();
    G.ops = [];
    // A read by id is that member's row, as the database answers it (the fake reads no WHERE): the one whose turn it is.
    G.rows = (op) => rows(op) ?? (op.table === 'automations' ? [{ id: 'auto_r', orgId: 'org_r', name: 'Rule', triggerEvent: trigger, active: true, conditions, actions, runCount: 0 }]
        : op.table === 'users' ? users : op.table === 'settings' ? settings : op.table === 'opportunities' ? [{ id: 'opp_1' }] : []);
    G.outbound = (u, init) => { hooks.push(JSON.parse(init.body)); return { outcome: 'answered', status: 200 }; };
    process.env.RESEND_API_KEY = 're_test_rule_runs';
    console.error = (...a) => logged.push(a.map(String).join(' '));
    console.warn = (...a) => logged.push(a.map(String).join(' '));
    globalThis.fetch = async (url, init) => {
        (String(url).includes('api.resend.com') ? mails : posts).push(JSON.parse(init.body));
        return { ok: true, status: 200, text: async () => 'ok', json: async () => ({ id: 'm' }) };
    };
    const ops = G.ops;
    try { await dispatchAutomations('org_r', trigger, data, opts); }
    finally {
        Object.assign(G, { rows: was.rows, ops: was.ops, outbound: was.outbound }); globalThis.fetch = was.fetch; console.error = was.error; console.warn = was.warn;
        if (was.key === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = was.key;
        invalidateRoster();
    }
    const given = (table) => ops.filter((o) => o.kind === 'insert' && o.table === table).map((o) => o.given);
    return { mails, posts, hooks, logged, ops, task: given('tasks')[0], run: given('automation_runs')[0] };
};
const TASK = (params) => ({ type: 'create_task', params: { title: 'Call', ...params } });
const byTurn = (...turns) => (op) => (op.table === 'users' && op.fields?.timezone ? turns.shift() : undefined);   // each read of one member, in its order: the event's owner first

// ── ASSIGNEE ─────────────────────────────────────────────────────────────────
test('RR1 ASSIGNEE: an id picked that is no member here goes to the record\'s owner, whoever bears the name beside it', async () => {
    const r = await fire({ actions: [TASK({ assignedToId: 'usr_gone', assignedTo: 'Pat Picked' })], rows: byTurn([OLGA], [], [OLGA]) });
    assert.deepEqual([r.task.ownerId, r.task.assignedTo], ['usr_olga', 'Olga Now'], 'never the member of that name');
    assert.equal(r.run.error, "create_task: the rule's assignee is not a member of this workspace — task given to the record's owner");
    assert.equal(r.run.status, 'success');
    const none = await fire({ data: { ...DEAL, owner_id: null }, actions: [TASK({ assignedToId: 'usr_gone', assignedTo: 'Pat Picked' })], rows: byTurn([]) });
    assert.deepEqual([none.task.ownerId, none.task.assignedTo], [null, null]);
    assert.equal(none.run.error, "create_task: the rule's assignee is not a member of this workspace, and the record has no owner — task left unassigned");
    // The three that were right already: a member picked, one turned off, a blank pick beside a typed name.
    const picked = await fire({ actions: [TASK({ assignedToId: 'usr_pat', assignedTo: 'Old Name' })], rows: byTurn([OLGA], [PAT]) });
    assert.deepEqual([picked.task.ownerId, picked.task.assignedTo, picked.run.error], ['usr_pat', 'Pat Picked', null]);
    const off = await fire({ actions: [TASK({ assignedToId: 'usr_pat', assignedTo: 'Pat Picked' })], rows: byTurn([OLGA], [{ ...PAT, active: false }], [OLGA]) });
    assert.equal(off.run.error, "create_task: the rule's assignee is not an active member here — task given to the record's owner");
});

test('RR2 ASSIGNEE: a typed name\'s task carries the member\'s name as it stands', async () => {
    const r = await fire({ actions: [TASK({ assignedToId: ' ', assignedTo: 'pat picked' })], rows: byTurn([OLGA], [{ ...PAT, name: 'Pat Picked' }]) });
    assert.deepEqual([r.task.ownerId, r.task.assignedTo], ['usr_pat', 'Pat Picked'], 'as stored, not as typed');
});

// ── OWNER ────────────────────────────────────────────────────────────────────
test('RR3 OWNER: the owner\'s name now in a message, a condition and a webhook — by the event\'s own key', async () => {
    const all = [{ type: 'send_slack', params: { message: 'Rep {{sales_rep}}{{assigned_to}}' } }, { type: 'webhook', params: { url: 'https://hooks.example.com/r' } }];
    const now = byTurn([OLGA]);
    const deal = await fire({ actions: all, conditions: [{ field: 'sales_rep', operator: 'eq', value: 'Olga Now' }], rows: now });
    assert.ok(deal.posts[0].blocks[0].text.text.includes('Rep Olga Now'), deal.posts[0].blocks[0].text.text);
    assert.equal(deal.hooks[0].data.sales_rep, 'Olga Now');
    assert.equal(DEAL.sales_rep, 'Olga Before', 'the record handed in is not changed');
    const lead = await fire({ trigger: 'lead.created', data: LEAD, actions: all, conditions: [{ field: 'assigned_to', operator: 'eq', value: 'Olga Now' }], rows: byTurn([OLGA]) });
    assert.equal(lead.hooks[0].data.assigned_to, 'Olga Now');
    assert.ok(!('sales_rep' in lead.hooks[0].data), 'no key the event does not carry');
    const task = await fire({ trigger: 'task.completed', data: { id: 't1', title: 'T', assigned_to: 'Olga Before', owner_id: 'usr_olga' }, actions: all, rows: byTurn([OLGA]) });
    assert.equal(task.hooks[0].data.assigned_to, 'Olga Now');
    // A rule on the name the record was saved with no longer matches.
    assert.equal((await fire({ actions: all, conditions: [{ field: 'sales_rep', operator: 'eq', value: 'Olga Before' }], rows: byTurn([OLGA]) })).run.status, 'skipped');
});

test('RR4 OWNER: no owner, one of no member here, one that cannot be read — the record\'s own name, and the rule still runs', async () => {
    const hook = [{ type: 'webhook', params: { url: 'https://hooks.example.com/r' } }];
    const down = (op) => { if (op.table === 'users' && op.fields?.timezone) throw new Error('Failed query: select "email" from "users"', { cause: Object.assign(new Error('connection reset'), { code: 'ECONNRESET' }) }); };
    for (const [label, over] of [['no owner', { data: { ...DEAL, owner_id: null } }], ['no member', { rows: byTurn([]) }], ['a nameless one', { rows: byTurn([{ ...OLGA, name: null }]) }], ['unread', { rows: down }]]) {
        const r = await fire({ actions: hook, ...over });
        assert.equal(r.hooks[0]?.data.sales_rep, 'Olga Before', label);
        assert.equal(r.run.status, 'success', label);
        if (label === 'unread') assert.ok(r.logged.some((l) => l.includes('ECONNRESET')) && !r.logged.some((l) => l.includes('Failed query')), 'the cause logged, not the statement');
        if (label === 'no owner') assert.equal(r.ops.filter((o) => o.table === 'users').length, 0, 'nobody to read');
    }
});

// ── MAIL ─────────────────────────────────────────────────────────────────────
test('RR5 MAIL: to the To typed and to a lead, from the org and answered to it; to the owner, the app\'s own', async () => {
    const S = (to) => ({ type: 'send_email', params: { ...(to ? { to } : {}), subject: 'S', body: 'B' } });
    const app = (await fire({ actions: [S()] })).mails[0];
    assert.deepEqual([app.to, app.reply_to], [['olga@org.test'], undefined]);
    assert.ok(!app.from.includes('Acme'), 'a member\'s mail is the app\'s');
    for (const r of [await fire({ actions: [S('ops@co.test')] }), await fire({ trigger: 'lead.created', data: LEAD, actions: [S()] })]) {
        assert.ok(r.mails[0].from.startsWith('Acme Field Co ') || r.mails[0].from.startsWith('"Acme Field Co" '), r.mails[0].from);
        assert.equal(r.mails[0].from.match(/<[^>]+>$/)[0], app.from.match(/<[^>]+>$/)[0], 'the address we send from is one');
        assert.equal(r.mails[0].reply_to, 'help@acme.test');
    }
    // Who the org is could not be read: the mail still goes, in the app's name; the log has why, not the statement.
    const down = await fire({ actions: [S('ops@co.test')], rows: (op) => { if (op.table === 'settings') throw new Error('Failed query: select "extra"', { cause: Object.assign(new Error('connection reset'), { code: 'ECONNRESET' }) }); } });
    assert.deepEqual([down.mails[0].from, down.mails[0].reply_to, down.run.status], [app.from, undefined, 'success']);
    assert.ok(down.logged.some((l) => l.includes('ECONNRESET')) && !down.logged.some((l) => l.includes('Failed query')), String(down.logged));
    // No support email, or none that is an address: no reply address, still the org's name.
    for (const companySupportEmail of ['call us', 'help@acme.test;', 'help@acme.test.', 'mailto:help@acme.test', '']) {
        const plain = await fire({ actions: [S('ops@co.test')], settings: [{ orgId: 'org_r', extra: { companyDisplayName: 'Acme Field Co', companySupportEmail } }] });
        assert.deepEqual([plain.mails[0].from.includes('Acme Field Co'), plain.mails[0].reply_to, plain.run.status], [true, undefined, 'success'], companySupportEmail);
    }
});

test('RR6 MAIL: who the org is is waited for so long and no longer', async () => {
    const { orgIdentityWithin, orgNameWithin } = await import(new URL('netlify/functions/_orgIdentity.mjs', ROOT).href);
    const was = G.rows, warn = console.warn, timer = globalThis.setTimeout, waits = [];
    console.warn = () => {};
    globalThis.setTimeout = (go, ms, ...a) => { waits.push(ms); return timer(go, ms === 1_234 ? 20 : ms, ...a); };
    try {
        G.rows = () => new Promise(() => {});
        assert.deepEqual([await orgIdentityWithin('org_r', 1), await orgNameWithin('org_r', 1)], [null, '']);
        G.rows = () => { throw new Error('down'); };
        assert.deepEqual([await orgIdentityWithin('org_r', 1_000), await orgNameWithin('org_r', 1_000)], [null, '']);
        G.rows = () => [ORG];
        assert.deepEqual([(await orgIdentityWithin('org_r', 1_000)).email, await orgNameWithin('org_r', 1_000)], ['help@acme.test', 'Acme Field Co']);
        // A slow Clerk takes only the name: what the row said is kept.
        waits.length = 0;
        G.rows = () => [{ orgId: 'org_r', extra: { companySupportEmail: 'help@acme.test' } }];
        G.clerkCall = () => new Promise(() => {});
        assert.deepEqual([(await orgIdentityWithin('org_r', 1_234)).email, await orgNameWithin('org_r', 1_234), waits], ['help@acme.test', '', [1_234, 1_234]]);
    } finally { G.rows = was; G.clerkCall = undefined; console.warn = warn; globalThis.setTimeout = timer; }
    assert.ok(read('netlify/functions/dispatch-automations.mjs').includes('await orgIdentityWithin(orgId, IDENTITY_MS)'), 'the wait ACTION_MS prices');
});

test('RR7 MAIL: a subject and a title are one line, whatever a name holds', async () => {
    const data = { ...LEAD, first_name: 'Ann\r\nBcc: x@evil.test', last_name: '\tLee ' };
    const r = await fire({ trigger: 'lead.created', data, actions: [{ type: 'send_email', params: { to: 'ops@co.test' } }, { type: 'send_email', params: { to: 'ops@co.test', subject: 'New: {{first_name}}', body: 'one\ntwo' } }, TASK({ title: 'Call {{first_name}}' })] });
    assert.deepEqual(r.mails.map((m) => m.subject), ['Lead created — Ann Bcc: x@evil.test Lee', 'New: Ann Bcc: x@evil.test']);
    assert.equal(r.mails[1].text, 'one\ntwo', 'a body keeps its lines');
    assert.equal(r.task.title, 'Call Ann Bcc: x@evil.test');
    assert.deepEqual([AE.eventSubject({ opportunity_name: ' \n ', account: 'A\nB' }), AE.eventSubject({}), AE.eventSubject(null)], ['A B', null, null]);
    assert.deepEqual([AE.eventWords('lead.created', {}), AE.eventWords('not.a.trigger', { title: 'T' })], [AE.triggerOf('lead.created').label, 'not.a.trigger — T']);
});

// ── WORDS ────────────────────────────────────────────────────────────────────
const SQL = 'Failed query: insert into "tasks" values ($1) — params: secret@lead.test · 42';
test('RR8 WORDS: an action or a rule that failed on our side is said in fixed words; the log has the cause, not the statement', async () => {
    const fail = (table, kind) => (op) => { if (op.table === table && op.kind === kind) throw new Error(SQL, { cause: Object.assign(new Error('value too long: secret'), { code: '22001' }) }); };
    const cases = [
        [TASK({}), fail('tasks', 'insert'), 'create_task: the task could not be saved'],
        [{ type: 'update_field', params: { field: 'nextSteps', value: 'X' } }, fail('opportunities', 'update'), 'update_field: the deal could not be changed'],
        [{ type: 'send_email', params: {} }, (op) => { if (op.table === 'users') throw new Error(SQL, { cause: Object.assign(new Error('value too long: secret'), { code: '22001' }) }); }, 'send_email: not sent — the recipient could not be read'],
    ];
    for (const [action, rows, words] of cases) {
        const r = await fire({ actions: [action], rows });
        assert.deepEqual([r.run.error, r.run.status], [words, 'error']);
        assert.ok(r.logged.some((l) => l.includes('22001')), `${words}: the cause logged`);
        assert.ok(!r.logged.some((l) => l.includes('secret@lead.test') || l.includes('insert into')), `${words}: ${r.logged}`);
    }
    // One with no cause: by its kind and place alone, its own words never.
    const bare = await fire({ actions: [TASK({})], rows: (op) => { if (op.table === 'tasks') throw new Error(SQL); } });
    assert.ok(bare.logged.some((l) => /failed: Error at /.test(l)) && !bare.logged.some((l) => l.includes('secret')));
    const own = await fire({ actions: [TASK({})], rows: (op) => { if (op.table === 'tasks') throw new Error('plain fault'); } });
    assert.ok(own.logged.length > 0 && !own.logged.some((l) => l.includes('plain fault')), String(own.logged));
    assert.equal(own.run.error, 'create_task: the task could not be saved');
    // The rule's own fault, and the rules that could not be read — the second try fails too: the cause, never the statement.
    let tries = 0;
    const missed = await fire({ conditions: [{ field: 'stage', operator: 'eq', value: 'Nope' }], actions: [TASK({})], rows: (op) => { if (op.table === 'automation_runs' && tries++ === 0) throw new Error(SQL, { cause: Object.assign(new Error('value too long: secret'), { code: '22001' }) }); } });
    const unread = await fire({ actions: [TASK({})], rows: (op) => { if (op.table === 'automations') throw new Error(SQL, { cause: Object.assign(new Error('value too long: secret'), { code: '22001' }) }); } });
    assert.deepEqual([unread.run, unread.logged.length], [undefined, 2]);
    for (const r of [missed, unread]) assert.ok(r.logged.every((l) => l.includes('22001') && !l.includes('insert into') && !l.includes('secret')), String(r.logged));
    assert.ok(missed.logged.length > 0);
    // The rule itself: a condition that cannot be read.
    const rule = await fire({ conditions: [null], actions: [TASK({})] });
    assert.deepEqual([rule.run.error, rule.run.status, rule.run.actionsExecuted], [AE.RULE_FAILED_WORDS, 'error', 0]);
    assert.equal(AE.actionFailedWords('constructor'), 'it could not be done', 'never a property of the object itself');
});

test('RR9 WORDS: a run stored with a statement\'s text, or the mail service\'s answer, is read in fixed words', () => {
    const texts = (t) => AE.runLines(t).map((l) => l.text);
    assert.deepEqual(texts(`create_task: ${SQL} · and more: of it · phone: 555-0100 · send_email: sent to the To typed`), ['create_task: the task could not be saved', 'send_email: sent to the To typed'], 'what a separator inside the statement split off goes with it');
    assert.deepEqual(texts(SQL), [AE.RULE_FAILED_WORDS]);
    for (const at of ['', 'send_email: ']) {
        assert.deepEqual(texts(`${at}Resend API returned 422: {"to":"a · secret@lead.test"} · webhook: answered 404`), ['send_email: not sent — the mail service refused it (422)', 'webhook: answered 404']);
        assert.deepEqual(texts(`${at}Resend API returned 500: {}`), ['send_email: may have been sent — the mail service did not confirm it (500)']);
    }
    const plain = 'webhook: answered 404 · send_slack: skipped — Slack is not connected for this workspace · a line of no action';
    assert.deepEqual(texts(plain), plain.split(' · '), 'every other line as stored');
    assert.deepEqual([texts(null), texts('')], [[], []]);
});

test('RR10 WORDS: an alert the workspace unticked is not "not connected"', () => {
    assert.deepEqual(['alert', 'disabled', null].map((why) => AE.slackRunWords({ outcome: 'off', why })), ['this alert is not one the workspace posts to Slack', 'Slack is switched off for this workspace', 'Slack is not connected for this workspace']);
});

// ── SLACK ────────────────────────────────────────────────────────────────────
test('RR11 SLACK: the Admin\'s test says why it did not post, reads the settings once and never says "not connected" of a read that failed', async () => {
    const handler = await load('send-slack');
    const row = (slackConfig) => [{ orgId: 'org_a', extra: { companyDisplayName: 'Acme', slackConfig } }];
    const LIVE = row({ webhookUrl: HOOK });
    const go = async (body, rows, answer = { ok: true, status: 200 }) => {
        const was = globalThis.fetch, said = { posts: [] };
        globalThis.fetch = async (url, init) => { if (answer.throws) throw answer.throws; said.posts.push([url, JSON.parse(init.body).text]); return { ...answer, text: async () => 'channel_not_found secret' }; };
        const wrapped = async (e) => { const res = await handler(e, {}); said.res = [res.statusCode, JSON.parse(res.body)]; return res; };
        try { await ask(wrapped, 'send-slack', { method: 'POST', body, rows: { settings: rows } }, 'Admin'); } finally { globalThis.fetch = was; }
        said.reads = G.ops.filter((o) => o.table === 'settings').length;
        return said;
    };
    const ok = await go({ webhookUrl: null }, LIVE);
    assert.deepEqual([ok.res, ok.reads, ok.posts], [[200, { success: true }], 1, [[HOOK, slackTemplates.test({ orgName: 'Acme' }).text]]]);
    const typed = 'https://hooks.slack.com/services/T9/B9/Y';
    assert.deepEqual((await go({ webhookUrl: typed }, LIVE)).posts, [[typed, slackTemplates.test({ orgName: 'Acme' }).text]], 'the address typed, not the saved one');
    for (const [rows, words] of [[[], 'Slack is not connected for this workspace.'], [row({}), 'Slack is not connected for this workspace.'], [row({ webhookUrl: HOOK, enabled: false }), 'Slack is switched off for this workspace.']]) {
        const r = await go({ webhookUrl: null }, rows);
        assert.deepEqual([r.res, r.posts], [[400, { error: words }], []]);
    }
    const saved = await go({ webhookUrl: null }, row({ webhookUrl: 'http://hooks.slack.com/services/T/B/x' }));
    assert.deepEqual([saved.res[0], saved.posts], [400, []], 'a saved address that is no Slack webhook');
    // A refusal is a 4xx in words; anything else may have reached Slack. Slack's own text is the log's.
    assert.deepEqual((await go({ webhookUrl: null }, LIVE, { ok: false, status: 404 })).res, [424, { error: 'Slack refused the message (404). Check that the webhook is still active in Slack.' }]);
    assert.deepEqual((await go({ webhookUrl: null }, LIVE, { ok: false, status: 429 })).res, [424, { error: 'Slack is taking no more messages for the moment (429). Wait a minute and send the test again.' }]);
    // A body that names words of its own, or is no object, is refused before anything is read or posted.
    for (const field of ['text', 'blocks', 'type']) for (const value of ['x', '', null]) for (const beside of [{}, { webhookUrl: typed }]) {
        const r = await go({ ...beside, [field]: value }, LIVE);
        assert.deepEqual([r.res, r.reads, r.posts], [[400, { error: `The Slack test posts its own message, so a request may not name "${field}".`, field }], 0, []]);
    }
    for (const raw of ['[]', '[{"text":"x"}]', 'null', '"x"', '{not json']) assert.deepEqual([(await go(raw, LIVE)).res, raw], [[400, { error: 'A Slack test takes an object, naming at most a webhook URL.' }], raw]);
    for (const answer of [{ ok: false, status: 503 }, { throws: new Error('timeout secret') }]) assert.deepEqual((await go({ webhookUrl: null }, LIVE, answer)).res, [504, { error: 'Slack did not confirm the message.' }]);
    // The settings could not be read: a fault said as one — and a typed address is tested without the org's name.
    const down = () => { throw new Error('down'); };
    const was = G.rows;
    try {
        const failed = async (body) => { const said = []; const f = globalThis.fetch; globalThis.fetch = async (u, init) => { said.push(JSON.parse(init.body).text); return { ok: true, status: 200, text: async () => 'ok' }; }; try { let res; await ask(async (e) => { G.rows = down; res = await handler(e, {}); return res; }, 'send-slack', { method: 'POST', body }, 'Admin'); return [res.statusCode, said]; } finally { globalThis.fetch = f; } };
        assert.deepEqual(await failed({ webhookUrl: null }), [500, []]);
        assert.deepEqual(await failed({ webhookUrl: typed }), [200, [slackTemplates.test({ orgName: '' }).text]]);
    } finally { G.rows = was; }
});

test('RR12 SLACK: a rule\'s post is one line where a name is, and says where it was cut', () => {
    const m = AE.automationSlackMessage({ message: `Hi\n${'x'.repeat(4000)}`, ruleName: 'My\nrule', triggerLabel: 't', subject: 's'.repeat(300) });
    const text = m.blocks[0].text.text, context = m.blocks[1].elements[0].text;
    assert.deepEqual([text.length, text.slice(0, 4), text.endsWith('x…')], [3000, 'Hi\nx', true]);
    assert.ok(context.startsWith('Automation: *My rule*') && context.includes(`${'s'.repeat(199)}…`), context);
    assert.equal(AE.automationSlackMessage({ message: '  ', ruleName: '', subject: '' }).blocks[0].text.text, 'Automation fired');
    // An import into more stages than the post lists says the rest.
    const bulk = (moved) => slackTemplates.bulkStageMoved({ mover: 'Ann', moved, won: 0, total: 9, byStage: [{ to: 'A', n: 4 }, { to: 'B', n: 3 }], orgId: 'org_r' }).blocks[0].text.text;
    assert.ok(bulk(9).endsWith('*4* → A · *3* → B · *2* → other stages'), bulk(9));
    assert.ok(bulk(7).endsWith('*3* → B'), bulk(7));
});

// ── LINKS ────────────────────────────────────────────────────────────────────
const SERVER = [...readdirSync(new URL('netlify/functions/', ROOT)).filter((f) => f.endsWith('.mjs')).map((f) => `netlify/functions/${f}`),
    ...readdirSync(new URL('src/utils/', ROOT)).filter((f) => f.endsWith('.js')).map((f) => `src/utils/${f}`)];
// Every template literal of a file, each `${…}` with the text before it: { at, before, value }.
const splicesOf = (src) => {
    const out = [];
    const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) { n.forEach(walk); return; }
        if (n.type === 'TemplateLiteral') n.expressions.forEach((e, i) => out.push({ at: n.loc.start.line, before: n.quasis.slice(0, i + 1).map((q) => q.value.cooked).join('${}'), value: src.slice(e.start, e.end) }));
        for (const [k, v] of Object.entries(n)) if (k !== 'loc' && v && typeof v === 'object') walk(v);
    };
    walk(parse(src, { sourceType: 'module', plugins: ['jsx'] }).program);
    return out;
};
const LINK_AT = /\b(?:href|src|action)\s*=\s*(?:"[^"]*|'[^']*|)$/i;
const OPEN_BODY = /<(style|script)\b[^>]*>(?![\s\S]*<\/\1>)[\s\S]*$/i;
// A value a link may be: the app's own (appLink, its front page), or a web address (webHref) — escaped.
const SAFE_LINK = /^(?:escHtml|escapeHtml)\((?:appLink\([\s\S]*\)|appUrl|process\.env\.APP_URL \|\| '[^']+'|webHref\(\w+\)(?: \?\? appUrl)?)\)$/;
const NAMED = {
    'src/utils/webToLead.js': ['escapeHtml(formUrl)'],   // the web form's own address, built by the app for the Admin's embed code
    'netlify/functions/lead-intake.mjs': ['esc(token)'],   // the web form posting back to itself: a path of this site, the token one TOKEN_RE reads
    'src/utils/printWindow.js': ['style'],   // each print page's own constant CSS (tests/print-links.test.mjs holds the callers), in a page that runs no script
};
test('RR13 LINKS: every link in server markup is the app\'s own or a web address, escaped; nothing is spliced into a <style> or a <script>', () => {
    let links = 0;
    const named = {}, bad = [];
    for (const f of SERVER) {
        const src = read(f);
        if (!src.includes('<')) continue;
        for (const s of splicesOf(src)) {
            const inBody = OPEN_BODY.test(s.before), link = LINK_AT.test(s.before);
            if (link) links += 1;
            if (!inBody && (!link || SAFE_LINK.test(s.value))) continue;
            if (NAMED[f]?.includes(s.value)) { (named[f] ??= []).push(s.value); continue; }
            bad.push(`${f}:${s.at} ${inBody ? 'in a <style> or <script>' : 'a link'}: ${s.value}`);
        }
    }
    assert.deepEqual(bad, []);
    assert.deepEqual(named, NAMED, 'each name still used');
    assert.ok(links >= 34, `the links read: ${links}`);
    // What it finds, on made-up markup.
    const seen = (src) => splicesOf(src).map((s) => [LINK_AT.test(s.before), OPEN_BODY.test(s.before), SAFE_LINK.test(s.value)]);
    assert.deepEqual(seen('`<a class="btn" href="${escHtml(url)}">x</a>`'), [[true, false, false]]);
    assert.deepEqual(seen("`<img src='https://x.test/${id}'>`"), [[true, false, false]]);
    assert.deepEqual(seen('`<a href=${webHref(url)}>`'), [[true, false, false]], 'a web address left unescaped');
    assert.deepEqual(seen('`<a href="${escHtml(webHref(url))}">${name}</a>`'), [[true, false, true], [false, false, false]]);
    assert.deepEqual(seen('`<style>a{color:${c}}</style><p>${x}</p>`'), [[false, true, false], [false, false, false]]);
    assert.deepEqual(seen('`<script type="x">${j}`'), [[false, true, false]]);
});

test('RR14 LINKS: a template\'s link that is no web address is the app\'s own page, or no button', () => {
    const hrefs = (html) => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    const taking = Object.entries(emailTemplates).filter(([, t]) => /webHref\(/.test(String(t))).map(([k]) => k);
    assert.equal(taking.length, 5, `the templates handed a link: ${taking}`);
    for (const name of taking) {
        const none = hrefs(emailTemplates[name]({ orgId: 'org_r' }).html);   // with no link: the app's own, or no button
        for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'https:/x', '', null]) assert.deepEqual(hrefs(emailTemplates[name]({ url: bad, statusUrl: bad, orgId: 'org_r' }).html), none, `${name} ${bad}`);
        assert.ok(none.every((h) => /^https?:\/\/[a-z]/.test(h)), `${name}: ${none}`);
        const good = emailTemplates[name]({ url: 'https://app.test/q?a=1&b=2', statusUrl: 'https://app.test/q?a=1&b=2', orgId: 'org_r' }).html;
        assert.ok(hrefs(good).includes('https://app.test/q?a=1&amp;b=2'), `${name}: a web address is its link`);
    }
});

// ── RENDER ───────────────────────────────────────────────────────────────────
// Every field a template names, by its own parameters: each left out, null, false, zero, empty and a tag, the others standing.
const fieldsOf = (t) => {
    const src = String(t);
    let fn;
    try { fn = parse(`(${src})`).program.body[0].expression; } catch { fn = parse(`({${src}})`).program.body[0].expression.properties[0]; }   // a method
    return fn.params[0]?.type === 'ObjectPattern' ? fn.params[0].properties.map((p) => p.key.name) : assert.fail(`its fields are not read: ${src.slice(0, 60)}`);
};
const LIST = { tasks: { title: 'T', due: '2026-12-01', dealName: 'D', priority: 'High' }, topMovers: { dealName: 'D', stage: 'S', arr: 5, rep: 'R' }, byStage: { stage: 'S', count: 2, arr: 5 } };
const FULL = (k) => (LIST[k] ? [LIST[k], LIST[k]] : k === 'tableHtml' ? '<table></table>' : /^(value|count|days|arr|total|score|n[A-Z]|.*(Count|Days|Arr|Score|Value|Amount))/.test(k) ? 12 : /url$/i.test(k) ? 'https://app.test/x' : `Some ${k}`);
const VALUES = { absent: undefined, null: null, false: false, zero: 0, empty: '', tag: '<x-p>"&' };
const JUNK = /\b(?:null|undefined|NaN)\b|\[object Object\]/;
// Fields every caller hands (a deal by its name, else its account, else "Deal"): never none.
const GIVEN = new Set(['dealName', 'quoteNumber', 'customerName', 'toStage', 'weekOf', 'daysSilent', 'daysInStage', 'daysLapsed', 'daysLeft', 'alertType', 'keptDays', 'managerDealAlert.repName', 'dealStuck.stage']);
const RUNS = 1692;
test('RR15 RENDER: every email and Slack template, each field in each state, renders with no tag raw, and none it may lack as "null"', () => {
    const junk = [];
    let runs = 0;
    for (const [kind, templates] of [['email', emailTemplates], ['slack', slackTemplates]]) {
        for (const [name, t] of Object.entries(templates)) {
            const fields = fieldsOf(t);
            for (const field of fields) for (const [state, value] of Object.entries(VALUES)) {
                if (LIST[field] || field === 'tableHtml') continue;   // their entries: below
                const data = Object.fromEntries(fields.map((k) => [k, FULL(k)]));
                if (state === 'absent') delete data[field]; else data[field] = value;
                const msg = t(data);
                runs += 1;
                const out = kind === 'email' ? `${msg.subject}\n${msg.html}` : JSON.stringify(msg.blocks ?? []) + msg.text;
                const markup = kind === 'email' ? msg.html : [msg.text, ...(msg.blocks || []).flatMap((b) => [b.text, ...(b.fields || []), ...(b.elements || [])]).filter((x) => x?.type === 'mrkdwn').map((x) => x.text)].join('\n');
                assert.ok(!markup.includes('<x-p>'), `${kind} ${name}.${field} ${state}: raw`);
                if ((value === undefined || value === null) && !GIVEN.has(field) && !GIVEN.has(`${name}.${field}`) && JUNK.test(out)) junk.push(`${kind} ${name}.${field} ${state}: ${JUNK.exec(out)[0]}`);
            }
        }
    }
    // Each field of a list's entries, in each state.
    for (const [kind, templates] of [['email', emailTemplates], ['slack', slackTemplates]]) for (const [name, t] of Object.entries(templates)) {
        const fields = fieldsOf(t);
        for (const list of fields.filter((k) => LIST[k])) for (const key of Object.keys(LIST[list])) for (const [state, value] of Object.entries(VALUES)) {
            const msg = t({ ...Object.fromEntries(fields.map((k) => [k, FULL(k)])), [list]: [{ ...LIST[list], [key]: value }] });
            runs += 1;
            assert.ok(!(kind === 'email' ? msg.html : JSON.stringify(msg)).includes('<x-p>'), `${kind} ${name}.${list}.${key} ${state}: raw`);
        }
    }
    assert.ok(runs >= RUNS, `rendered: ${runs}`);
    assert.deepEqual(junk, []);
});

test('this file runs in the harness — in SUITES', () => {
    assert.match(read('scripts/mutate-import.mjs'), /^const SUITES = '[^']*\btests\/rule-runs\.test\.mjs\b/m);
});
