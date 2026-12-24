// tests/awaited-work.test.mjs — THE GUARD: a function waits for the work it starts (state §0.358; guide §18b182).
//
// Netlify freezes a function the moment it answers. Until §0.358 a member's own write — a new lead, a conversion, a new deal,
// a stage move, a task done — and the web form started the org's rules and answered without waiting: on the live sites the
// rule's webhook went minutes late and failed "no connection within 4 s", or the rule never ran at all (seen 15 Dec 2026). A
// local run never showed it: nothing freezes there.
//
//   AW1  no function file starts work in a statement of its own and leaves it (parsed, every file; what it may hold is named)
//   AW2  the scan finds each shape it says it finds
//   AW3  every rule dispatch and webhook dispatch is awaited where it is called
//   AW4  RUN: each write answers only after its rule ran — the endpoint it posts to answering turns later
//   AW5  RUN: an event's rules have EVENT_RULES_MS: one action of every kind at its worst runs whole, what is past it is
//        skipped in the event's own words; the job's own time keeps its words
//   AW6  the time fits the request
//   AW7  RUN: a save that fired rules answers the row as they left it
//   AW8  RUN: a deal's own mail, sent before them, is bounded
// Pure runs on the gate engine: no database, no network, no timer (turns of the event loop).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import { ROOT, load } from './gates/engine.mjs';
import { settled } from './helpers/settled.mjs';
import { ACTION_MS, EVENT_RULES_MS } from '../src/utils/alertShare.js';
import { DB_STEP_MS, IDENTITY_MS, SLACK_TIMEOUT_MS, MAIL_TIMEOUT_MS } from '../src/utils/jobTime.js';
import { DELIVERY_TIMEOUT_MS } from '../src/utils/outboundOutcome.js';
import { EVENT_TIME_RAN_OUT_WORDS, TIME_RAN_OUT_WORDS } from '../src/utils/automationEvents.js';

const G = globalThis.__gates;
const FN = new URL('netlify/functions/', ROOT);
const FILES = readdirSync(FN, { recursive: true }).map((f) => String(f).replace(/\\/g, '/')).filter((f) => /\.(mjs|js)$/.test(f)).sort();
const sourceOf = (f) => readFileSync(new URL(f, FN), 'utf8');

// ── the scan ─────────────────────────────────────────────────────────────────────────────────────────────────────────
const walk = (n, visit, parents = []) => {
    if (!n || typeof n.type !== 'string') return;
    visit(n, parents);
    for (const k of Object.keys(n)) {
        if (k === 'loc' || /Comments$/.test(k)) continue;
        for (const c of Array.isArray(n[k]) ? n[k] : [n[k]]) if (c && typeof c.type === 'string') walk(c, visit, [...parents, n]);
    }
};
const programOf = (src) => parse(src, { sourceType: 'module' }).program;
const isCall = (n) => n?.type === 'CallExpression' || n?.type === 'OptionalCallExpression';
const rootName = (n) => { let e = n; while (e && !e.name) e = e.callee || e.object; return e?.name; };
// A function that is not async and hands back a database statement (quotes.mjs syncToOpportunity: called and left, the
// statement never runs) or a call of one known by name (merge.mjs reverseAccountMerge).
const handsWork = (f, names) => {
    const work = (e) => isCall(e) && (rootName(e) === 'db' || (e.callee.type === 'Identifier' && names.has(e.callee.name)));
    if (f.body.type !== 'BlockStatement') return work(f.body);
    let gives = false;
    walk(f.body, (n, up) => { if (n.type === 'ReturnStatement' && work(n.argument) && !up.some((p) => /Function/.test(p.type))) gives = true; });
    return gives;
};
// The names any function file gives an async function, or one that hands back a statement — its own, or one it imports from a sibling.
const asyncNamesOf = (programs) => {
    const names = new Set(), named = [];
    for (const p of programs) walk(p, (n) => {
        if (n.type === 'FunctionDeclaration' && n.id) named.push([n.id.name, n]);
        if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && /Function/.test(n.init?.type || '')) named.push([n.id.name, n.init]);
    });
    // Until none is added: a helper of a helper is one too.
    for (let before = -1; before < names.size;) { before = names.size; for (const [name, f] of named) if (f.async || handsWork(f, names)) names.add(name); }
    return names;
};
// What an expression's value may be, when it is thrown away: both arms of a choice, a sequence's last, under void or !.
const arms = (e) => (!e ? [] : e.type === 'ConditionalExpression' ? [...arms(e.consequent), ...arms(e.alternate)]
    : e.type === 'LogicalExpression' ? [...arms(e.left), ...arms(e.right)]
        : e.type === 'SequenceExpression' ? e.expressions.flatMap(arms)
            : e.type === 'UnaryExpression' ? arms(e.argument) : [e]);
/** Each piece of work a statement starts and leaves: a promise's chain, a call to an async function, a database statement, a
 * fetch, a Clerk or storage client's call, a list of promises, or a callback — async, or one whose value is any of these —
 * handed to what does not wait for it (forEach, map, a timer). What is held in a name is not a statement of its own: AW3. */
const startsWork = (c, names) => {
    if (c.type === 'NewExpression') return c.callee.name === 'Promise';
    if (!isCall(c)) return false;
    const member = c.callee.property?.name, root = rootName(c);
    return (/Function/.test(c.callee.type) && c.callee.async)   // (async () => …)()
        || ['then', 'catch', 'finally'].includes(member) || (c.callee.type === 'Identifier' && names.has(c.callee.name))
        || ['db', 'fetch', 'Promise'].includes(root) || /^clerk(Client)?$/.test(root || '')
        || (member === 'send' && c.arguments.some((a) => a.type === 'NewExpression' && /Command$/.test(a.callee.name || '')))   // the storage client's
        || c.arguments.some((a) => /Function/.test(a.type) && (a.async || (a.body.type !== 'BlockStatement' && arms(a.body).some((x) => startsWork(x, names)))));
};
const leftBehind = (program, names) => {
    const out = [];
    walk(program, (n) => { if (n.type === 'ExpressionStatement') for (const c of arms(n.expression)) if (startsWork(c, names)) out.push(c); });
    return out;
};
const PROGRAMS = new Map(FILES.map((f) => [f, programOf(sourceOf(f))]));
const NAMES = asyncNamesOf(PROGRAMS.values());

// What a function may leave: a chain that answers through a callback, which what it answers waits for.
const HELD = {
    '_outbound.mjs': { n: 1, why: 'checkedLookup answers https.request through its callback: the post it belongs to is awaited, under the sender\'s deadline' },
};

test('AW1 THE GUARD §0.358: no function starts work in a statement of its own and leaves it — the function is frozen when it answers', () => {
    assert.ok(FILES.length > 100 && FILES.includes('leads.mjs') && FILES.includes('public-api.mjs'), `files read: ${FILES.length}`);
    for (const name of ['dispatchAutomations', 'dispatchWebhook', 'writeAudit', 'sendEmail', 'sendSlackToOrg', 'streamAudit']) assert.ok(NAMES.has(name), `${name} known as async`);
    const found = {};
    for (const [f, p] of PROGRAMS) for (const c of leftBehind(p, NAMES)) (found[f] ||= []).push(`${f}:${c.loc.start.line}`);
    const counts = Object.fromEntries(Object.entries(found).map(([f, l]) => [f, l.length]));
    assert.deepEqual(counts, Object.fromEntries(Object.entries(HELD).map(([f, h]) => [f, h.n])),
        `REGRESSION: work started and not awaited — await it (a job's background run aside, nothing runs after the answer): ${JSON.stringify(found)}`);
});

test('AW2 §0.358: the scan finds each shape it says it finds, and passes work that is waited for', () => {
    const names = new Set(['work']);
    const finds = (src) => leftBehind(programOf(src), names).length;
    for (const bad of ['work();', 'work().catch(() => {});', 'work().then(a, b);', 'x().finally(b);', 'void work();', 'ok && work();', 'ok ? work() : 0;', 'ok || work();', 'work() && x;', '(a, work());', '(work(), a);',
        'db.update(t).set(x);', 'db.insert(t).values(x).catch(f);', "fetch('x');", 'Promise.all([a]);', 'Promise.allSettled(list.map(work));', 'list.forEach(async (x) => { await y(x); });',
        'rows.map(async (r) => { await y(r); });', 'setTimeout(async () => { await y(); }, 0);', 'rows.forEach((r) => work(r));', 'rows.map((r) => ok && work(r));', 'clerk.users.updateUser(id, {});', 'clerkClient().users.deleteUser(id);', 'r2().send(new DeleteObjectCommand(k));',
        '(async () => { await y(); })();', 'new Promise((r) => r());', 'a?.().catch(f);', 'async function f() { if (x) work(); }']) assert.ok(finds(bad) >= 1, `missed: ${bad}`);
    for (const good of ['async function f() { await work(); }', 'async function f() { await work().catch(g); }', 'async function f() { return work(); }', 'async function f() { await Promise.all([work()]); }',
        'const p = work();', 'plain();', 'rows.forEach((r) => names.add(r));', 'clerkByEmail.set(a, b);', 'process.send(m);', 'list.forEach((x) => { y(x); });', 'async function f() { await db.update(t).set(x); }', 'map.set(a, b);']) assert.equal(finds(good), 0, `found: ${good}`);
});

test('AW2b §0.358: a helper that hands back a statement without being async is known by name', () => {
    const names = asyncNamesOf([programOf('const a = (x) => db.update(t).set(x); function b(x) { return db.insert(t).values(x); } const c = (x) => x.y(); function d() { return list.map((x) => { return db.select(x); }); } const f = (x) => e(x); const e = (x) => g(x); const g = async () => {};')]);
    assert.deepEqual([...names].sort(), ['a', 'b', 'e', 'f', 'g']);
    for (const n of ['syncToOpportunity', 'reverseAccountMerge']) assert.ok(NAMES.has(n), n);
});

test('AW3 THE GUARD §0.358: every rule dispatch and every webhook dispatch is awaited where it is called — never held in a name, handed on or left', () => {
    const calls = { dispatchAutomations: 0, dispatchWebhook: 0 };
    for (const [f, p] of PROGRAMS) walk(p, (n, parents) => {
        if (n.type !== 'Identifier' || !Object.hasOwn(calls, n.name)) return;
        const parent = parents.at(-1);
        if (parent.type === 'ImportSpecifier' || (parent.type === 'VariableDeclarator' && parent.id === n)) return;   // its import, its own declaration
        assert.ok(isCall(parent) && parent.callee === n, `${f}:${n.loc.start.line}: ${n.name} read other than by a call`);
        let up = parents.length - 2;
        // dispatchWebhook(…).catch(…), awaited, is waited for too (lead-intake.mjs).
        while (parents[up].type === 'MemberExpression' || (isCall(parents[up]) && parents[up].callee === parents[up + 1])) up--;
        assert.equal(parents[up].type, 'AwaitExpression', `REGRESSION: ${f}:${n.loc.start.line} starts ${n.name} and does not wait for it`);
        // And the function it is awaited in is one a caller waits for: a file's own, by name — never a callback, or an async
        // function made and left on the spot.
        const inFn = parents.findLastIndex((p) => /Function/.test(p.type));
        const own = parents[inFn].type === 'FunctionDeclaration' ? inFn : inFn - 2;   // its declaration; or the const's, two above
        assert.ok((parents[inFn].type === 'FunctionDeclaration' || parents[inFn - 1].type === 'VariableDeclarator') && ['Program', 'ExportNamedDeclaration'].includes(parents[own - 1].type),
            `REGRESSION: ${f}:${n.loc.start.line} awaits ${n.name} inside a callback or an inner function — who waits for that?`);
        calls[n.name]++;
    });
    assert.ok(calls.dispatchAutomations >= 12, `rule dispatches: ${calls.dispatchAutomations}`);   // six on an event, six in the hourly job
    assert.ok(calls.dispatchWebhook >= 9, `webhook dispatches: ${calls.dispatchWebhook}`);
});

// ── RUN ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const turns = async (n) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const HOOK = { type: 'webhook', params: { url: 'https://hooks.example.com/x' } };
const TOKEN = 'c'.repeat(48);
const ME = { id: 'usr_aw', clerkUserId: 'user_aw', orgId: 'org_a', name: 'Ada Admin', email: 'ada@example.test', role: 'Admin', active: true, profile: {} };
const LEAD = { id: 'id_lead_aw', orgId: 'org_a', firstName: 'Pat', lastName: 'Lee', company: 'Acme', email: 'pat@lead.example.com', status: 'New', score: 50, ownerId: null, assignedTo: null, convertedAt: null };
const DEAL = { id: 'id_deal_aw', orgId: 'org_a', opportunityName: 'Acme renewal', account: 'Acme', accountId: null, stage: 'Discovery', pipelineId: 'default', contactIds: [], stageHistory: [], comments: [], closeDateHistory: [], ownerId: null, salesRep: null, arr: '1000' };
const TASK = { id: 'id_task_aw', orgId: 'org_a', title: 'Call back', completed: false, ownerId: null, assignedTo: null, contacts: [] };
// One write, as an Admin, in an org with one rule on `trigger` whose webhook answers 25 turns later. What stood when the
// handler answered, read before anything else runs.
const write = async (file, { method, body, qs = {}, headers = {}, row, table, trigger, then = null, users = () => [ME], role = 'Admin' }) => {
    const handler = await load(file);
    const was = { ops: G.ops, rows: G.rows, auth: G.auth, outbound: G.outbound };
    const posted = [];
    G.ops = [];
    G.rows = (op) => {
        if (op.table === 'users') return users(op);
        // The read after the rules: the one whose row a suite names.
        if (then && op.table === table && op.kind === 'select' && G.ops.some((o) => o.kind === 'insert' && o.table === 'automation_runs')) return then();
        if (op.table === 'automations') {
            if (op.kind !== 'select') return [];
            return [{ id: 'auto_aw', orgId: 'org_a', name: 'Rule', triggerEvent: trigger, active: true, conditions: [], actions: [HOOK], runCount: 0 }];
        }
        if (op.table === 'settings') return [{ orgId: 'org_a', companyName: 'Acme', extra: { webToLead: { enabled: true, token: TOKEN, source: 'Website' } } }];
        if (op.table === table) return op.kind === 'insert' || op.kind === 'update' ? [{ ...row, ...plain(op.given) }] : method === 'PUT' ? [row] : [];
        return [];
    };
    G.auth = { userId: ME.clerkUserId, orgId: 'org_a', userRole: role, managedReps: [], orgRole: null, error: null };
    G.outbound = async (u, init) => { await turns(25); posted.push(JSON.parse(init.body).event); return { outcome: 'answered', status: 200 }; };
    try {
        const res = await settled(handler({ httpMethod: method, headers, queryStringParameters: qs, path: `/.netlify/functions/${file}`, body: JSON.stringify(body) }, {}));
        const stood = { status: res.statusCode, body: JSON.parse(res.body), posted: [...posted], runs: G.ops.filter((o) => o.kind === 'insert' && o.table === 'automation_runs').map((o) => [o.given.triggerEvent, o.given.status]) };
        await turns(60);   // what a handler that does not wait leaves running ends before the next write
        return stood;
    } finally { Object.assign(G, was); }
};
// A statement's given values, its SQL expressions left out (the stored history appended in the write's own SQL).
const plain = (given) => Object.fromEntries(Object.entries(given || {}).filter(([, v]) => v === null || typeof v !== 'object' || Array.isArray(v) || v instanceof Date));
const WRITES = [
    ['a lead made', 'leads', { method: 'POST', body: { id: LEAD.id, firstName: 'Pat', company: 'Acme', status: 'New' }, row: LEAD, table: 'leads', trigger: 'lead.created' }, 201],
    ['a lead converted', 'leads', { method: 'PUT', body: { id: LEAD.id, status: 'Converted' }, row: LEAD, table: 'leads', trigger: 'lead.converted' }, 200],
    ['the web form', 'lead-intake', { method: 'POST', qs: { t: TOKEN }, headers: { 'content-type': 'application/json' }, body: { firstName: 'Pat', company: 'Acme', email: 'pat@lead.example.com', message: 'Hello' }, row: LEAD, table: 'leads', trigger: 'lead.created' }, 201],
    ['a deal made', 'opportunities', { method: 'POST', body: { id: DEAL.id, opportunityName: 'Acme renewal', stage: 'Discovery' }, row: DEAL, table: 'opportunities', trigger: 'opportunity.created' }, 201],
    ['a deal moved', 'opportunities', { method: 'PUT', body: { id: DEAL.id, stage: 'Proposal' }, row: DEAL, table: 'opportunities', trigger: 'opportunity.stage_changed' }, 200],
    ['a deal won', 'opportunities', { method: 'PUT', body: { id: DEAL.id, stage: 'Closed Won' }, row: DEAL, table: 'opportunities', trigger: 'opportunity.won' }, 200],
    ['a deal lost', 'opportunities', { method: 'PUT', body: { id: DEAL.id, stage: 'Closed Lost' }, row: DEAL, table: 'opportunities', trigger: 'opportunity.lost' }, 200],
    ['a task done', 'tasks', { method: 'PUT', body: { id: TASK.id, completed: true }, row: TASK, table: 'tasks', trigger: 'task.completed' }, 200],
    ['a task made done', 'tasks', { method: 'POST', body: { id: TASK.id, title: 'Call back', completed: true }, row: TASK, table: 'tasks', trigger: 'task.completed' }, 201],
];
for (const [what, file, ask, status] of WRITES) {
    test(`AW4 RUN §0.358: ${what} — answered only once its rule ran: the webhook posted and its run written`, async () => {
        const r = await write(file, ask);
        assert.equal(r.status, status);
        assert.deepEqual([r.posted, r.runs], [[ask.trigger], [[ask.trigger, 'success']]], 'REGRESSION: the function answered with its rule still running — Netlify freezes it there');
    });
}

test('AW4 RUN §0.358: a public API read has recorded its key\'s last use when it answers; a write that fails is logged, never the caller\'s', async () => {
    const handler = await load('public-api');
    const KEY = `spt_live_${'a'.repeat(64)}`;
    for (const fails of [false, true]) {
        const was = { ops: G.ops, rows: G.rows }, said = console.error;
        const logged = [];
        let landed = 0;
        G.ops = [];
        G.rows = (op) => {
            if (op.table === 'api_keys' && op.kind === 'update') return turns(25).then(() => { landed++; if (fails) throw Object.assign(new Error('connection terminated'), { code: '57P01' }); return []; });
            return op.table === 'api_keys' ? [{ id: 'key_1', orgId: 'org_a', name: 'K', scopes: ['read'], revokedAt: null }] : [{ total: 0 }];
        };
        console.error = (...w) => logged.push(w.join(' '));
        try {
            const res = await settled(handler({ httpMethod: 'GET', headers: { authorization: `Bearer ${KEY}` }, queryStringParameters: { resource: 'opportunities' }, path: '/.netlify/functions/public-api', body: null }, {}));
            assert.equal(res.statusCode, 200, 'REGRESSION: a last use not recorded refused the caller');
            assert.equal(landed, 1, 'REGRESSION: the function answered with the write still running');
            assert.deepEqual(logged.map((l) => l.split(' at ')[0]), fails ? ['lastUsedAt update failed: Error 57P01'] : []);
        } finally { Object.assign(G, was); console.error = said; }
    }
});

test('AW4 WIRING §0.358: the web form\'s Slack notice of a lead goes before its rules — it never waits for one', () => {
    const src = sourceOf('lead-intake.mjs').replace(/\r\n/g, '\n');
    const slack = 'await sendSlackToOrg(org.orgId, slackTemplates.webLead({', rules = "await dispatchAutomations(org.orgId, 'lead.created'";
    assert.ok(src.includes(slack) && src.includes(rules) && src.indexOf(slack) < src.indexOf(rules));
});

// ── the row answered ──
const AFTER = { ...DEAL, stage: 'Proposal', nextSteps: 'Send the proposal' };
// A deal moved, whose rule set its next step: read again once the rules ran. `then` answers that read.
const moved = async (then, { method = 'PUT', file = 'opportunities', row = DEAL, table = 'opportunities', body = { id: DEAL.id, stage: 'Proposal' }, trigger = 'opportunity.stage_changed', ...who } = {}) => {
    const said = console.error, logged = [];
    console.error = (...w) => logged.push(w.join(' '));
    try { return { ...await write(file, { method, body, row, table, trigger, then, ...who }), logged }; } finally { console.error = said; }
};

test('AW7 RUN §0.358: a deal\'s answer is the deal as its rules left it — never the row from before them; a read that fails, a deal gone or one the caller may no longer read answers what was saved', async () => {
    const own = await moved(() => [AFTER]);
    assert.deepEqual([own.status, own.body.opportunity.nextSteps, own.body.opportunity.stage], [200, 'Send the proposal', 'Proposal'], 'REGRESSION: the screen holds the deal from before its rule, and its next save writes the rule\'s value away');
    const made = await moved(() => [{ ...AFTER, ownerId: ME.id }], { method: 'POST', body: { id: DEAL.id, opportunityName: 'Acme renewal', stage: 'Discovery' }, trigger: 'opportunity.created' });
    assert.deepEqual([made.status, made.body.opportunity.nextSteps], [201, 'Send the proposal'], 'a create\'s too (its maker\'s)');
    // Handed to another member meanwhile: an Admin reads every deal, so the deal as it stands — never the old owner put back on
    // the screen, for the next save to write over the new one.
    const handed = await moved(() => [{ ...AFTER, ownerId: 'usr_rep', salesRep: 'Ray Rep' }]);
    assert.deepEqual([handed.body.opportunity.ownerId, handed.body.opportunity.salesRep], ['usr_rep', 'Ray Rep'], 'REGRESSION: a reassignment made while the rules ran put back by the older answer');
    // A Sales Rep reads their own alone: one handed on meanwhile, or by this very save, answers what they wrote.
    const REP = { ...ME, role: 'User' }, RAY = { ...ME, id: 'usr_rep', clerkUserId: 'user_rep', name: 'Ray Rep', email: 'ray@example.test', role: 'User' };
    const mine = { ...DEAL, ownerId: ME.id, salesRep: ME.name };
    const rep = (ownerId, body = {}) => moved(() => [{ ...AFTER, ownerId }], { role: 'User', users: () => [REP, RAY], row: mine, body: { id: DEAL.id, stage: 'Proposal', ...body } });
    assert.equal((await rep(ME.id)).body.opportunity.nextSteps, 'Send the proposal', 'still theirs: as it stands');
    const gone = (await rep('usr_rep')).body.opportunity;
    assert.deepEqual([gone.ownerId, gone.nextSteps ?? null], [ME.id, null], 'REGRESSION: a deal the rep may no longer read, handed to them whole');
    // Handed on by this save: since §0.365 (Q13 A) a Sales Rep hands no deal on — refused in words, nothing written, so
    // the answer never comes to be read after its rules.
    const given = await rep('usr_rep', { salesRep: 'Ray Rep' });
    assert.deepEqual([given.status, given.body.code, given.body.opportunity], [403, 'ownerGate', undefined], 'a rep hands no deal on (§0.365)');
    for (const [what, then] of [['gone', () => []], ['unread', () => { throw Object.assign(new Error('connection terminated'), { code: '57P01' }); }]]) {
        const r = await moved(then);
        assert.deepEqual([r.status, r.body.opportunity.id, r.body.opportunity.nextSteps ?? null, r.body.opportunity.ownerId], [200, DEAL.id, null, null], what);
        assert.equal(r.logged.some((l) => l.startsWith('the saved row could not be read after its rules: Error 57P01')), what === 'unread', what);
    }
    // A save that moves no stage fires no rule: nothing is read again.
    const plainSave = await moved(() => [AFTER], { body: { id: DEAL.id, arr: 5 } });
    assert.deepEqual([plainSave.status, plainSave.posted, plainSave.body.opportunity.arr], [200, [], 5]);   // read again, the fake's stored 1000
});

test('AW7 RUN §0.358: a task done answers the task as it stands once its rules ran — reopened meanwhile, it is open', async () => {
    const T = { method: 'PUT', file: 'tasks', row: TASK, table: 'tasks', body: { id: TASK.id, completed: true }, trigger: 'task.completed' };
    assert.equal((await moved(() => [{ ...TASK, completed: false }], T)).body.task.completed, false, 'REGRESSION: the late answer put a reopened task back to Completed');
    assert.equal((await moved(() => [], T)).body.task.completed, true, 'gone: what was saved');
    const REP = { role: 'User', users: () => [{ ...ME, role: 'User' }], row: { ...TASK, ownerId: ME.id } };
    const as = async (ownerId) => (await moved(() => [{ ...TASK, completed: false, ownerId }], { ...T, ...REP })).body.task.completed;
    assert.deepEqual([await as(ME.id), await as(null), await as('usr_other')], [false, false, true], 'a Sales Rep: theirs or nobody\'s as it stands; another\'s, what they saved');
});

test('AW8 RUN §0.358: a deal\'s own mail is bounded — it goes before the webhooks and the rules, so one never answered stopped them all', async () => {
    const was = globalThis.fetch, key = process.env.RESEND_API_KEY, bounds = [];
    process.env.RESEND_API_KEY = 're_test_awaited';
    globalThis.fetch = async (url, init) => { bounds.push(init.signal instanceof AbortSignal); return { ok: true, status: 200, json: async () => ({ id: 'm_1' }), text: async () => 'ok' }; };
    const said = console.log;
    console.log = () => {};
    try {
        const OTHER = { ...ME, id: 'usr_rep', clerkUserId: 'user_rep', name: 'Ray Rep', email: 'ray@example.test', role: 'User' };
        const theirs = { ...DEAL, ownerId: 'usr_rep', salesRep: 'Ray Rep' };
        // Every read of a member that names its columns is the owner's own row.
        const r = await write('opportunities', { method: 'PUT', body: { id: DEAL.id, stage: 'Proposal' }, row: theirs, table: 'opportunities', trigger: 'opportunity.stage_changed', users: (op) => (op.fields?.profile && !op.fields.role ? [OTHER] : [ME, OTHER]) });
        assert.equal(r.status, 200);
        assert.deepEqual([bounds, r.posted], [[true], ['opportunity.stage_changed']]);
        // How long, read in the code: a bound of an hour is a signal too.
        assert.equal(readFileSync(new URL('../netlify/functions/opportunities.mjs', import.meta.url), 'utf8').split('signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),').length, 2);
    } finally { globalThis.fetch = was; console.log = said; if (key === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = key; }
});

// ── an event's time ──────────────────────────────────────────────────────────────────────────────────────────────────
const { dispatchAutomations } = await import(new URL('netlify/functions/dispatch-automations.mjs', ROOT).href);
const ALL = {
    create_task: { type: 'create_task', params: { title: 'Call' } },
    send_email: { type: 'send_email', params: { to: 'ops@example.test', subject: 'S', body: 'B' } },
    webhook: HOOK,
    send_slack: { type: 'send_slack', params: { message: 'Hi' } },
    update_field: { type: 'update_field', params: { field: 'nextSteps', value: 'X' } },
};
// One firing on a clock that moves only as each step takes its worst case.
const timed = async (actions, opts = {}) => {
    let t = 1_000_000;
    const was = { ops: G.ops, rows: G.rows, outbound: G.outbound, fetch: globalThis.fetch, key: process.env.RESEND_API_KEY };
    const signals = [], readers = actions.map((a) => a.type).filter((x) => x === 'send_email' || x === 'send_slack');
    G.ops = [];
    G.rows = (op) => {
        if (op.table === 'automations' && op.kind === 'select') { t += DB_STEP_MS; return [{ id: 'auto_t', orgId: 'org_a', name: 'R', triggerEvent: 'opportunity.won', active: true, conditions: [], actions, runCount: 0 }]; }
        if (op.table === 'tasks' && op.kind === 'insert') t += ACTION_MS.create_task;
        // A mail reads the org's identity first (§0.428); Slack, not connected, its read alone — taken at the whole post's worst.
        if (op.table === 'settings') t += readers.shift() === 'send_email' ? IDENTITY_MS : ACTION_MS.send_slack;
        if (op.table === 'opportunities' && op.kind === 'update') { t += ACTION_MS.update_field; return [{ id: 'opp_1' }]; }
        return [];
    };
    G.outbound = () => { t += ACTION_MS.webhook; return { outcome: 'answered', status: 200 }; };
    process.env.RESEND_API_KEY = 're_test_awaited';
    globalThis.fetch = async (url, init) => { t += MAIL_TIMEOUT_MS; signals.push(init.signal instanceof AbortSignal); return { ok: true, status: 200, json: async () => ({ id: 'm_1' }), text: async () => 'ok' }; };
    try {
        await settled(dispatchAutomations('org_a', 'opportunity.won', { id: 'opp_1', name: 'Deal', owner_id: null }, { clock: () => t, ...opts }));
        const run = G.ops.find((o) => o.kind === 'insert' && o.table === 'automation_runs').given;
        return { run, took: t - 1_000_000, signals };
    } finally {
        Object.assign(G, { ops: was.ops, rows: was.rows, outbound: was.outbound });
        globalThis.fetch = was.fetch;
        if (was.key === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = was.key;
    }
};

test('AW5 RUN §0.358: an event\'s rules have time for one action of every kind at its worst; what is past it is skipped in the event\'s own words', async () => {
    assert.deepEqual(Object.keys(ALL).sort(), Object.keys(ACTION_MS).sort(), 'one of every kind the engine prices');
    for (const order of [Object.values(ALL), Object.values(ALL).reverse()]) {
        const whole = await timed(order);
        assert.ok(!whole.run.error.includes(EVENT_TIME_RAN_OUT_WORDS), `REGRESSION: a rule of one of each was cut short: ${whole.run.error}`);
        assert.equal(whole.run.actionsExecuted, 4, 'all but Slack, which is not connected here');
        assert.equal(whole.took, EVENT_RULES_MS - DB_STEP_MS, 'the read and every worst case: the run log\'s step is what is left');
        assert.deepEqual(whole.signals, [true], 'its mail bounded, as it is priced');
    }
    // One more: no room — said in its place, and so is each after it, though the last would fit.
    const past = await timed([...Object.values(ALL), HOOK, ALL.update_field]);
    assert.equal(past.run.actionsExecuted, 4);
    assert.ok(past.run.error.endsWith(`webhook: skipped — ${EVENT_TIME_RAN_OUT_WORDS} · update_field: skipped — ${EVENT_TIME_RAN_OUT_WORDS}`), past.run.error);
    // A time handed in is the hourly job's: its own words.
    const job = await timed([HOOK], { deadline: 1_000_000 + 3_000 });
    assert.equal(job.run.error, `webhook: skipped — ${TIME_RAN_OUT_WORDS}`);
    // A time that is no number is none handed: the event's own, never no bound and never no time.
    for (const deadline of [NaN, undefined, null, 'soon', Infinity]) assert.equal((await timed([HOOK], { deadline })).run.status, 'success', String(deadline));
    assert.notEqual(EVENT_TIME_RAN_OUT_WORDS, TIME_RAN_OUT_WORDS);
    assert.ok(!/hour|workspace|org_|usr_|@/.test(EVENT_TIME_RAN_OUT_WORDS), 'nothing of the hourly job, or of the org');
});

test('AW6 §0.358: the time an event\'s rules have leaves the request the rest of a synchronous function\'s 60 s', () => {
    assert.equal(EVENT_RULES_MS, 2 * DB_STEP_MS + Object.values(ACTION_MS).reduce((a, b) => a + b, 0));
    // What a deal's save waits on beside its rules, each bounded by its sender: the owner's mail, the subscriptions' posts, the
    // company's Slack post, the audit stream's. What is left is its statements' — about seventeen on a move that changes the
    // close date too, a few milliseconds each; DB_STEP_MS is an allowance for one, not a bound on it.
    const sends = EVENT_RULES_MS + MAIL_TIMEOUT_MS + ACTION_MS.webhook + SLACK_TIMEOUT_MS + DELIVERY_TIMEOUT_MS;
    assert.ok(60_000 - sends >= 13_000, `${60_000 - sends} ms left`);   // 14 -> 13 s, §0.428: a rule's mail reads who the org is
});
