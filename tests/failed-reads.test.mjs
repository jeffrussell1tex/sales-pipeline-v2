// tests/failed-reads.test.mjs (state §0.292)
// A read the server decides on that FAILS is never an answer. The caller's own lookup (_lib.mjs resolveCaller) answered a
// database error as a caller with no roster row: a create stored with no owner — any writer's to change — a rep's list
// answered short, their own record "not yours". Beside it six reads answered a failure as their default: an org's approval
// rules (a quote its own rules hold was sent without approval), territory rules, lead scoring rules, a lead's activities,
// whether a recommendation was acted on, a first sign-in's link and row — and the web form's GET a form turned off.
// The real handlers run here on the gate matrix's engine (no database, no network): the one statement rejected, every other
// answered. THE GUARD: each such request is a 500 with nothing written, sent or stored; a lookup read only for a name — after
// a write, or to show — changes nothing of the answer. The real database's half: tests/integration/failed-reads.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ROOT, ROLES, ask, functionFiles, load, shapesOf, sourceOf } from './gates/engine.mjs';
import { signTrigger } from '../netlify/functions/_jobTrigger.mjs';   // the backup job's signed tick (state §0.341 D)
import { mailsOwner } from '../netlify/functions/_dealMail.mjs';

const REQUESTS = {};
for (const n of ['crm', 'sales', 'quotes', 'dispatch', 'people', 'rest']) Object.assign(REQUESTS, (await import(`./gates/requests-${n}.mjs`)).REQUESTS);
const G = globalThis.__gates;
const PLAIN = { settings: [{ orgId: 'org_a', extra: { dispatchEnabled: true } }] };
const WRITES = new Set(['insert', 'update', 'delete', 'batch', 'execute', 'store', 'clerk', 'fetch']);
const ME = { id: 'usr_me', name: 'Me Rep' };
const DEAL = { id: 'd1', orgId: 'org_a', ownerId: 'usr_me', salesRep: 'Me Rep', stage: 'Proposal' };
// An org's own AI key, stored as the settings PUT stores it.
const ownKey = async (key, secret = 'failed-reads') => { const was = process.env.SETTINGS_ENCRYPTION_KEY; process.env.SETTINGS_ENCRYPTION_KEY = secret; try { return (await import(new URL('netlify/functions/crypto.mjs', ROOT).href)).encrypt(key); } finally { if (was === undefined) delete process.env.SETTINGS_ENCRYPTION_KEY; else process.env.SETTINGS_ENCRYPTION_KEY = was; } };
const fn = (f) => import(new URL(`netlify/functions/${f}.mjs`, ROOT).href);
const lib = await fn('_lib');
const isCaller = (op) => op.kind === 'select' && op.table === 'users' && Object.keys(op.fields || {}).sort().join() === 'id,name';
const down = () => { throw new Error('TEST lookup down'); };
const answer = (rows, op) => (typeof rows === 'function' ? rows(op) : (rows || PLAIN)[op.table]) || [];
const changing = (table, row) => (op) => (op.table !== table ? PLAIN[op.table] || [] : op.kind === 'update' ? [{ ...row, ...op.given }] : [row]);   // its update answers the row as written
const written = () => G.ops.filter((o) => WRITES.has(o.kind)).map((o) => `${o.kind} ${o.table}`).join(', ');

// One request; `fails(op)` says which statement is rejected. { status, body, wrote, hits }
async function run(handler, f, r, role, fails, rows = r.rows) {
    let hits = 0, res;
    const x = await ask(async (e, c) => (res = await handler(e, c)), f, { ...r, rows: (op) => { if (fails?.(op)) { hits++; down(); } return answer(rows, op); } }, role);
    let body = res?.body;
    try { body = JSON.parse(body); } catch { /* a page */ }
    return { status: x.status, body, wrote: written(), hits, type: res?.headers?.['Content-Type'] };
}
const is500 = (x, what) => {
    assert.ok(x.hits > 0, `${what}: the failing read was asked`);
    assert.equal(x.status, 500, `${what}: ${x.status} ${JSON.stringify(x.body)}`);
    assert.equal(x.body.error, 'Internal server error', what);
    assert.equal(x.wrote, '', `${what}: nothing written`);
};

test('_lib.mjs: a failed read of the caller throws and is not kept; no roster row is nulls; a name read to show is none', async () => {
    lib.invalidateRoster();
    G.rows = down;
    const who = { clerkUserId: 'user_me', orgId: 'org_a' };
    await assert.rejects(lib.resolveCaller('user_me', 'org_a'), /lookup down/);
    await assert.rejects(lib.getCallerId('user_me', 'org_a'), /lookup down/);
    await assert.rejects(lib.stampOwnerId({ firstName: 'A' }, 'contact', who), /lookup down/);
    // Repointed §0.369: stampOwnerIds is gone — an import's rows are decided by ownersDecided, whose blank reads the caller.
    await assert.rejects(lib.ownersDecided([{ id: 'c1', firstName: 'A' }], { entity: 'contact', ...who, create: true }), /lookup down/);
    await assert.rejects(lib.ownerIdForWrite({ suppliedName: '', ...who }), /lookup down/);
    const { contacts } = await import(new URL('db/schema.ts', ROOT).href);
    const asRep = { table: contacts, entity: 'contact', id: 'c1', orgId: 'org_a', userId: 'user_me', userRole: 'User', headers: {}, row: { ownerId: 'usr_me' } };
    await assert.rejects(lib.assertOwnership(asRep), /lookup down/);
    await assert.rejects(lib.ownerWriteFilter(asRep), /lookup down/);
    // An Admin's or Manager's writes ask no caller.
    assert.equal(await lib.assertOwnership({ ...asRep, userRole: 'Manager' }), null);
    assert.equal(await lib.ownerWriteFilter({ ...asRep, userRole: 'Admin' }), undefined);
    // A label: none — but never without its org.
    assert.equal(await lib.getCallerName('user_me', 'org_a'), null);
    await assert.rejects(lib.getCallerName('user_me', null), /orgId is required/);
    G.ops = [];
    await lib.auditAs('org_a', 'user_me', { action: 'x', entityType: 'y', entityId: 'z' });
    assert.ok(G.ops.some((o) => o.kind === 'insert' && o.table === 'audit_log'), 'the audit row is still written, by id');
    // The failure was not kept: the next read, landing, is the answer — and that one is kept.
    G.rows = { users: [ME] };
    assert.deepEqual(await lib.resolveCaller('user_me', 'org_a'), ME);
    G.rows = down;
    assert.deepEqual(await lib.resolveCaller('user_me', 'org_a'), ME, 'kept for the request');
    lib.invalidateRoster();
    G.rows = { users: [] };
    assert.deepEqual(await lib.resolveCaller('user_me', 'org_a'), { id: null, name: null }, 'no roster row in this org');
    assert.deepEqual(await lib.stampOwnerId({ firstName: 'A' }, 'contact', who), { firstName: 'A', ownerId: null, assignedRep: null }, 'a caller with no row: unassigned, as before');
    lib.invalidateRoster();
});

// Three reads of the caller the gate matrix's requests do not reach: who decides a claim request, whose a bulk overwrite's
// moves are, and the caller's own inbound address.
const MORE = {
    'lead-requests': [{ method: 'PUT', what: 'decide', body: { id: 'r1', action: 'deny' }, rows: { lead_claim_requests: [{ id: 'r1', orgId: 'org_a', leadId: 'l1', requesterId: 'usr_me', status: 'pending' }], leads: [{ id: 'l1', orgId: 'org_a' }], users: [ME] } }],
    // A create and a settings save naming a pipeline of the org (state §0.297): the matrix's made-up ones are refused before the caller is read.
    settings: [{ method: 'PUT', what: 'pipelines', body: { pipelines: [{ id: 'default', name: 'New Business' }] } }],
    opportunities: [{ method: 'POST', what: 'its pipeline', body: { id: 'x1', pipelineId: 'default' } }, { method: 'PUT', what: 'bulk overwrite', body: [{ id: 'd1', stage: 'Proposal' }], rows: { opportunities: [DEAL], users: [ME] } },
        // And naming a probability it takes (state §0.300): the matrix's made-up one is refused before the caller is read.
        { method: 'PUT', what: 'its probability', body: { id: 'd1', probability: 50 }, rows: { opportunities: [DEAL], users: [ME] } }],
    // Which claims a rep is answered turns on who they are (state §0.298).
    'spiff-claims': [{ method: 'GET', what: 'claims', qs: {}, rows: { spiff_claims: [{ id: 'c1', orgId: 'org_a', opportunityId: 'd1', spiffId: 'sp', repName: ME.name }], opportunities: [DEAL], users: [ME] } }],
    // A save that changes nothing writes no audit row, so reads no name (state §0.439): one that changes something.
    'dispatch-technicians': [{ method: 'PUT', what: 'a new phone', body: { phone: '555-0100' }, rows: changing('dispatch_technicians', { id: 'x1', orgId: 'org_a', firstName: 'Ana', lastName: 'Field' }) }],
    'dispatch-schedule-blocks': [{ method: 'PUT', what: 'a new title', body: { title: 'Holiday' }, rows: changing('dispatch_schedule_blocks', { id: 'x1', orgId: 'org_a', techId: 't1', blockType: 'bt_pto', startDate: '2026-12-01', endDate: '2026-12-01', allDay: true }) }],
    'email-inbound': [{ method: 'GET', what: 'my address', env: { BCC_SECRET: 'test', INBOUND_DOMAIN: 'in.test' }, rows: { users: [ME] } }],
    // A manual snapshot stored and settled (state §0.340): the maker's name is read after, for its row's label alone.
    backup: [{ method: 'POST', what: 'a snapshot stored', rows: { backups: [{ id: 'bk_0123456789abcdef01234567', orgId: 'org_a', type: 'manual', status: 'ready', recordCount: 0, sizeBytes: 10, createdAt: '2026-12-08 12:00:00', createdBy: 'user_me', objectKey: 'backups/org_a/bk_0123456789abcdef01234567.json' }] } }],
};
// Every function, as every role, with every request the gate matrix knows: where the caller's read fails the request is
// refused whole — or that read was for a name alone, and the answer and the writes are as with it.
test('THE GUARD: a request whose caller cannot be read is a 500 with nothing written, or read the caller only for a name', async () => {
    let asked = 0, refused = 0;
    const bad = [], threw = new Set(), named = new Set();
    const isRefused = (x) => x.status === 500 && x.wrote === '' && x.body?.error === 'Internal server error';
    for (const f of functionFiles()) {
        const handler = await load(f);
        if (!handler) continue;
        const all = [...(MORE[f] || []), ...['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((method) => ({ method })), ...(REQUESTS[f] || []), ...shapesOf(sourceOf(f))];
        for (const r of all) for (const role of ROLES) {
            const without = await run(handler, f, r, role, isCaller);
            if (!without.hits) continue;
            asked++;
            const rows = r.rows;
            const landing = (op) => { const got = answer(rows, op); return isCaller(op) && !got.length ? [ME] : got; };
            let withIt = null;
            const asWith = async () => (withIt ??= await run(handler, f, r, role, null, landing));
            // The first read alone failing, the next landing: a check that took the failure for an answer is not hidden by the next.
            let n = 0;
            const first = await run(handler, f, r, role, (op) => isCaller(op) && n++ === 0, landing);
            if (!isRefused(first)) { const w = await asWith(); if (w.status !== first.status || w.wrote !== first.wrote) bad.push(`${f} ${r.method} as ${role}${r.what ? ` (${r.what})` : ''}, the first read alone: ${first.status} [${first.wrote}], with the caller read ${w.status} [${w.wrote}]`); }
            if (isRefused(without)) { refused++; threw.add(`${f} ${r.method}`); if (!isRefused(first)) bad.push(`${f} ${r.method} as ${role}${r.what ? ` (${r.what})` : ''}: refused with every read failing, not with the first alone`); continue; }
            await asWith();
            named.add(`${f} ${r.method}`);
            if (withIt.status !== without.status || withIt.wrote !== without.wrote) bad.push(`${f} ${r.method} as ${role}${r.what ? ` (${r.what})` : ''}: ${without.status} [${without.wrote}], with the caller read ${withIt.status} [${withIt.wrote}]`);
        }
    }
    assert.deepEqual(bad, []);
    // Each function and method whose requests were refused, and each whose read was for a name alone (an audit row's, a
    // maker's, a notice's): one leaving the first list answers a failed read as something else.
    assert.deepEqual([...threw].sort(), methodsOf(EXPECT_THREW));
    assert.deepEqual([...named].sort(), methodsOf(EXPECT_NAMED));
    assert.ok(asked >= 1562, `${asked} requests read the caller`);   // 1486 -> 1562 in §0.342, measured (its export requests)
    assert.ok(refused >= 1066, `${refused} of them were refused`);
});
test('THE GUARD: no read of the caller is caught where it is asked — getCallerName is the one that answers none', () => {
    const CAUGHT = /\b(resolveCaller|getCallerId|stampOwnerIds?|assertOwnership|ownerWriteFilter|ownerIdForWrite|dealReadContext|dealAccess|repScopeOf)\((?:[^()]|\([^()]*\))*\)\s*\.(catch|then)\(/;
    assert.ok(CAUGHT.test('const a = await getCallerId(userId, orgId).catch(() => null);'));
    assert.deepEqual(readdirSync(new URL('netlify/functions/', ROOT)).filter((n) => n.endsWith('.mjs') && CAUGHT.test(readFileSync(new URL('netlify/functions/' + n, ROOT), 'utf8'))), []);
});

// The fake database reads no WHERE: each of these reads is this org's, by its text.
test("WIRING: each read that decides is this org's alone, and the caller's is kept for 30 seconds", () => {
    const holds = (f, ...lines) => { const s = sourceOf(f).split('\r\n').join('\n'); for (const l of lines) assert.ok(s.includes(l), `REGRESSION (§0.292): ${f}: ${l}`); };
    holds('_lib', '        .where(and(eq(users.clerkUserId, clerkUserId), eq(users.orgId, orgId)));\n    const caller = { id: row?.id || null, name: row?.name || null };\n', '    if (!row) return caller;\n    callerCache.set(key, { caller, ts: Date.now() });\n',
        '    if (cached && Date.now() - cached.ts < CALLER_NAME_TTL_MS) return cached.caller;\n', 'const CALLER_NAME_TTL_MS = 30_000;');
    const ROW = '.from(settingsTable).where(eq(settingsTable.orgId, orgId));\n';
    holds('quotes', `export async function getApprovalTiers(orgId) {\n    const rows = await db.select()${ROW}`);
    holds('accounts', `async function loadTerritoryRules(orgId) {\n    const rows = await db.select()${ROW}`);
    holds('leads', `async function getLeadScoring(orgId) {\n    const [row] = await db.select()${ROW}`, '        const acts = await db.select().from(activitiesTable).where(and(eq(activitiesTable.orgId, orgId), eq(activitiesTable.leadId, lead.id)));\n');
    holds('activities', `    const [srow] = await db.select()${ROW}`, '    const acts = await db.select().from(activities).where(and(eq(activities.orgId, orgId), eq(activities.leadId, leadId)));\n');
    holds('users', "                        const [theirs] = await db.select().from(users)\n                            .where(and(eq(users.clerkUserId, userId), eq(users.orgId, orgId)));\n                        if (!theirs) throw linkErr;\n                        row = theirs;\n");
});

const methodsOf = (list) => list.flatMap((x) => x.split(' ').slice(1).map((m) => `${x.split(' ')[0]} ${m}`)).sort();
const EXPECT_THREW = [
    'accounts DELETE GET POST PUT', 'activities DELETE GET POST PUT', 'ai-score POST', 'contacts DELETE GET POST PUT',
    'dispatch-jobs GET POST PUT',   // §0.444: whether they may read the deal a job names, or New Job asks of
    'dispatch-plan-visits POST', 'documents DELETE GET PATCH POST PUT', 'duplicates GET',
    'lead-requests DELETE GET POST PUT', 'leads DELETE GET POST PUT', 'opportunities DELETE GET POST PUT',
    'quote-email POST', 'quote-pdf POST', 'quote-to-job GET POST', 'quotes GET POST PUT', 'recommendation-log GET',
    'spiff-claims GET POST PUT', 'tasks DELETE GET POST PUT', 'users PUT',
];
const EXPECT_NAMED = [
    // §0.421: their own address, said to be unread beside the org's (tests/outside-reads.test.mjs OR8).
    'email-inbound GET',
    // §0.416: every audit row carries its member's name — read, and none on a failure.
    'accounts DELETE POST', 'activities DELETE POST', 'coaching-notes DELETE POST', 'contacts DELETE POST PUT', 'leads DELETE POST', 'tasks DELETE POST',
    'api-keys POST', 'audit-log POST', 'automations POST PUT', 'backup PATCH POST PUT', 'quote-pdf POST', 'calendar-connections DELETE', 'dispatch-customers DELETE POST PUT',
    'dispatch-equipment DELETE POST PUT', 'dispatch-jobs DELETE POST PUT', 'dispatch-plan-visits DELETE',
    'dispatch-schedule-blocks DELETE POST PUT', 'dispatch-service-plans DELETE POST PUT', 'dispatch-technicians DELETE POST PUT',
    'dispatch-vehicles DELETE POST PUT', 'export-dsr PUT', 'export-runs GET POST', 'export-schedules POST PUT', 'invoices DELETE POST PUT', 'merge POST', 'opportunities DELETE POST', 'quote-to-job POST',
    'quotes POST PUT', 'saved-reports DELETE POST PUT', 'settings PUT', 'spiff-claims POST PUT',
    'train-deal-model POST', 'train-lead-model POST', 'user-role PUT', 'users DELETE POST PUT',
];

const SETTINGS_ROW = (op) => op.kind === 'select' && op.table === 'settings' && !op.fields;
const QUOTE = { id: 'q1', orgId: 'org_a', opportunityId: 'd1', quoteNumber: 'Q-1', version: 1, name: 'Q', status: 'Draft', dealDiscount: '8', lineItems: [{ id: 'l1', name: 'Work', listPrice: 1000, quantity: 1 }], billingContact: 'buyer@test.local', stamp: 's' };
const TIERS = [{ maxDiscount: 0.05, label: 'Rep', approver: null }, { maxDiscount: 1, label: 'Boss', approver: 'Boss', approverRole: 'Admin' }];
const quoteRows = (status) => ({ quotes: [{ ...QUOTE, status }], opportunities: [DEAL], users: [ME], settings: [{ orgId: 'org_a', extra: { approvalTiers: TIERS } }] });

test("an org's approval rules that cannot be read are never the default rules: no quote sent, marked sent or approved by them, and no numbers", async () => {
    const quotes = await load('quotes'), email = await load('quote-email');
    const first = () => { let n = 0; return (op) => SETTINGS_ROW(op) && n++ === 0; };
    is500(await run(email, 'quote-email', { method: 'POST', body: { quoteId: 'q1' } }, 'Admin', first(), quoteRows('Draft')), 'email');
    const held = await run(email, 'quote-email', { method: 'POST', body: { quoteId: 'q1' } }, 'Admin', null, quoteRows('Draft'));
    assert.equal(held.status, 422, 'the rules read: held for approval');
    is500(await run(quotes, 'quotes', { method: 'PUT', body: { id: 'q1', status: 'Sent to Customer' } }, 'Admin', first(), quoteRows('Draft')), 'mark sent');
    is500(await run(quotes, 'quotes', { method: 'PUT', body: { id: 'q1', status: 'Approved' } }, 'Manager', first(), quoteRows('Pending Approval')), 'approve');
    is500(await run(quotes, 'quotes', { method: 'GET', qs: { approvalStats: 'true' } }, 'Admin', first(), quoteRows('Draft')), 'the numbers');
    const { getApprovalTiers } = await fn('quotes');
    const { DEFAULT_QUOTE_APPROVAL_TIERS } = await import(new URL('src/utils/quoteRules.js', ROOT).href);
    for (const rows of [[], [{ extra: null }], [{ extra: { approvalTiers: [] } }]]) { G.rows = { settings: rows }; assert.equal(await getApprovalTiers('org_a'), DEFAULT_QUOTE_APPROVAL_TIERS, 'an org that stored none'); }
    G.rows = { settings: [{ extra: { approvalTiers: TIERS } }] };
    assert.equal(await getApprovalTiers('org_a'), TIERS);
});

test("a submitted, approved or sent-back quote's actor is read before the save: a failed read refuses it, nothing written", async () => {
    const quotes = await load('quotes');
    const submit = { method: 'PUT', body: { id: 'q1', status: 'Pending Approval' } };
    is500(await run(quotes, 'quotes', submit, 'Admin', isCaller, quoteRows('Draft')), 'submit');
    // A save that tells nobody reads the caller for its audit row's name alone: it lands.
    const plain = await run(quotes, 'quotes', { method: 'PUT', body: { id: 'q1', notes: 'n' } }, 'Admin', isCaller, quoteRows('Draft'));
    assert.equal(plain.status, 200, JSON.stringify(plain.body));
    assert.equal(plain.wrote.includes('update quotes'), true, plain.wrote);
});

test('an account whose territory rules cannot be read is not stored with no territory', async () => {
    const accounts = await load('accounts');
    const first = () => { let n = 0; return (op) => SETTINGS_ROW(op) && n++ === 0; };
    const rows = { users: [ME], accounts: [{ id: 'a1', orgId: 'org_a', name: 'West', accountTier: 'account', ownerId: 'usr_me' }] };
    for (const [what, r] of [['single', { method: 'POST', body: { id: 'a9', name: 'West New' } }], ['bulk', { method: 'POST', body: [{ id: 'a9', name: 'West New' }] }], ['save', { method: 'PUT', body: { id: 'a1', name: 'West', phone: '5' } }]]) {
        is500(await run(accounts, 'accounts', r, 'Admin', first(), rows), what);
    }
});

test('territory rules that are read: applied, none when the org turned them off or stored none', async () => {
    const accounts = await load('accounts');
    const made = async (extra) => { await run(accounts, 'accounts', { method: 'POST', body: { id: 'a9', name: 'West New' } }, 'Admin', null, { users: [ME], settings: [{ orgId: 'org_a', extra }] }); return G.ops.find((o) => o.kind === 'insert' && o.table === 'accounts')?.given?.assignedTerritory ?? null; };
    const assignmentRules = [{ field: 'name', contains: 'west', territory: 'West' }];
    assert.equal(await made({ assignmentRules }), 'West');
    assert.equal(await made({ assignmentRules, featureFlags: { 'territory-rules': false } }), null);
    assert.equal(await made({}), null);
});

test("a lead is never scored by the default rules, or as having no activity, when the org's rules or its activities cannot be read", async () => {
    const leads = await load('leads'), activities = await load('activities');
    const LEAD = { id: 'l1', orgId: 'org_a', firstName: 'A', lastName: 'B', company: 'C', ownerId: 'usr_me', status: 'New' };
    const rows = { users: [ME], leads: [LEAD], activities: [] };
    const ACTS = (op) => op.kind === 'select' && op.table === 'activities' && !op.fields;
    for (const [what, r, fails] of [
        ['create', { method: 'POST', body: { id: 'l9', firstName: 'A', lastName: 'B' } }, SETTINGS_ROW],
        ['bulk', { method: 'POST', body: [{ id: 'l9', firstName: 'A', lastName: 'B' }] }, SETTINGS_ROW],
        ['save', { method: 'PUT', body: { id: 'l1', phone: '5' } }, SETTINGS_ROW],
        ['save, its activities', { method: 'PUT', body: { id: 'l1', phone: '5' } }, ACTS],
    ]) is500(await run(leads, 'leads', r, 'Admin', fails, rows), what);
    // The org's own rules, read: the lead scored by them, its activity counted — and not at all when scoring is off.
    const engagement = async (acts, extra) => { await run(leads, 'leads', { method: 'PUT', body: { id: 'l1', phone: '5' } }, 'Admin', null, { ...rows, activities: acts, settings: [{ orgId: 'org_a', extra }] }); return G.ops.find((o) => /insert|update/.test(o.kind) && o.table === 'leads')?.given; };
    const none = await engagement([], {}), one = await engagement([{ type: 'Meeting', date: new Date().toISOString().slice(0, 10) }], {});
    assert.ok(one.leadScoreEngagement > none.leadScoreEngagement, `${one.leadScoreEngagement} > ${none.leadScoreEngagement}`);
    // The activity itself has landed: it answers as made, edited or deleted, and its lead is not written — the org's rules
    // unread, its activities unread, or scoring off.
    const ACT = { id: 'x9', leadId: 'l1', ownerId: 'usr_me', type: 'Call', notes: 'n' };
    const press = { POST: [{ method: 'POST', body: ACT }, 201, 'insert activities'], PUT: [{ method: 'PUT', body: { ...ACT, notes: 'n2' } }, 200, 'update activities'], DELETE: [{ method: 'DELETE', qs: { id: 'x9' } }, 200, 'delete activities'] };
    const ofLead = (op) => ACTS(op) && G.ops.some((o) => o.table === 'activities' && /insert|update|delete/.test(o.kind));   // the read that follows the write
    for (const [m, [r, status, wrote]] of Object.entries(press)) {
        for (const [what, fails, extra] of [['rules', SETTINGS_ROW, {}], ['activities', ofLead, {}], ['off', null, { leadScoring: { enabled: false } }], ['read', null, {}]]) {
            const x = await run(activities, 'activities', r, 'Admin', fails, { ...rows, activities: [ACT], settings: [{ orgId: 'org_a', extra }] });
            if (fails) assert.ok(x.hits > 0, `${m} ${what}`);
            assert.equal(x.status, status, `${m} ${what}: ${JSON.stringify(x.body)}`);
            assert.ok(x.wrote.includes(wrote), `${m} ${what}: ${x.wrote}`);
            assert.equal(/update leads/.test(x.wrote), what === 'read', `${m} ${what}: ${x.wrote}`);
        }
    }
});

test('the nightly lead scoring: an org whose rules cannot be read is left as it is and counted, the next org scored, the run a 500', async () => {
    const { scoreOrg } = await fn('score-leads-batch');
    const LEAD = { id: 'l1', orgId: 'org_a', firstName: 'A', lastName: 'B', email: 'a@test.local', status: 'New' };
    const orgs = (op) => Object.keys(op.fields || {}).join() === 'orgId';
    const OFF = [{ id: 's', extra: { leadScoring: { enabled: false } }, asRead: '{}' }];
    const rowsWith = (failAt) => { let n = 0; return (op) => {
        if (op.table === 'leads') return orgs(op) ? [{ orgId: 'org_1' }, { orgId: 'org_2' }, { orgId: 'org_3' }] : [LEAD];
        if (op.kind === 'select' && op.table === 'settings') { n++; if (n === failAt) down(); if (n === 3) return OFF; }   // the third org turned scoring off
        return [];
    }; };
    G.rows = rowsWith(1); G.ops = [];
    await assert.rejects(scoreOrg('org_1'), /lookup down/);
    assert.equal(G.ops.filter((o) => o.kind === 'update').length, 0, 'no lead scored');
    const handler = await load('score-leads-batch');
    const night = async (failAt) => { let res; await ask(async (e, c) => (res = await handler(e, c)), 'score-leads-batch', { method: 'POST', env: { JOBS_ENABLED: 'true' }, rows: rowsWith(failAt) }, 'Admin'); return { status: res.statusCode, body: JSON.parse(res.body), leads: G.ops.filter((o) => o.kind === 'update' && o.table === 'leads').length }; };
    const bad = await night(1);
    assert.equal(bad.status, 500, JSON.stringify(bad.body));
    assert.deepEqual([bad.body.ok, bad.body.orgsProcessed, bad.body.orgsFailed, bad.body.leadsUpdated, bad.leads], [false, 1, 1, 1, 1], 'the second org scored');
    const good = await night(0);
    assert.deepEqual([good.status, good.body.ok, good.body.orgsProcessed, good.body.orgsFailed, good.body.leadsUpdated, good.leads], [200, true, 2, 0, 2, 2]);
    // An org's activities that cannot be read are never none.
    G.ops = []; G.rows = (op) => (op.table === 'activities' ? down() : op.table === 'leads' ? [LEAD] : []);
    await assert.rejects(scoreOrg('org_1'), /lookup down/);
    assert.equal(G.ops.filter((o) => o.kind === 'update').length, 0);
});

test('the hourly quote reminders: an org that cannot be read is counted and left, the orgs after it reminded, the run a 500 (state §0.309)', async () => {
    const handler = await load('quote-reminders');
    const now = Date.now();
    // Two orgs, each with one quote waiting past its tier's SLA (15% — the defaults' 8 h tier), submitted 10 h ago; org_1's
    // second quote waits 1 h — not due.
    const Q = [{ id: 'q1', orgId: 'org_1' }, { id: 'q1b', orgId: 'org_1' }, { id: 'q2', orgId: 'org_2' }].map((q) => ({ ...q, status: 'Pending Approval', quoteNumber: q.id.toUpperCase(), version: 1, lineItems: [{ listPrice: 100, discountPct: 15 }], dealDiscount: 0 }));
    const rowsWith = (failAt, what) => { let n = 0; return (op) => {
        if (op.kind === 'select' && op.table === what) { n++; if (failAt === 'all' || n === failAt) down(); }
        if (op.table === 'quotes') return Q;
        if (op.table === 'audit_log' && op.kind === 'select') return Q.map((q) => ({ entityId: q.id, action: 'quote.submitted', timestamp: new Date(now - (q.id === 'q1b' ? 1 : 10) * 3600000) }));
        if (op.table === 'users') return [{ id: 'usr_m', name: 'Mo Manager', email: 'mo@test.local', role: 'Manager', active: true }];
        return [];
    }; };
    const hour = async (failAt, what = 'settings') => {
        let res;
        await ask(async (e, c) => (res = await handler(e, c)), 'quote-reminders', { method: 'POST', env: { JOBS_ENABLED: 'true' }, rows: rowsWith(failAt, what) }, 'Admin');
        const recorded = G.ops.filter((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'quote.reminded').map((o) => o.given.entityId);
        return { status: res?.statusCode, body: JSON.parse(res?.body || '{}'), recorded };
    };
    for (const what of ['settings', 'audit_log', 'users', 'opportunities']) {
        const first = await hour(1, what);
        assert.equal(first.status, 500, `${what}: ${JSON.stringify(first.body)}`);
        assert.deepEqual([first.body.orgs, first.body.reminded, first.body.orgsFailed, first.recorded], [2, 1, 1, ['q2']], `${what}: the first org's read failed — the second reminded`);
        assert.equal(first.body.error, '1 org(s) could not be read — their quotes wait for the next hour', what);
        const second = await hour(2, what);
        assert.equal(second.status, 500, what);
        assert.deepEqual([second.body.reminded, second.body.orgsFailed, second.recorded, second.body.error], [1, 1, ['q1'], '1 org(s) could not be read — their quotes wait for the next hour'], `${what}: the second org's read failed — the first reminded`);
        const neither = await hour('all', what);
        assert.equal(neither.status, 500, what);
        assert.deepEqual([neither.body.orgs, neither.body.reminded, neither.body.orgsFailed, neither.recorded, neither.body.error], [2, 0, 2, [], '2 org(s) could not be read — their quotes wait for the next hour'], `${what}: both orgs failed — counted, each`);
    }
    const good = await hour(0);
    assert.equal(good.status, 200, JSON.stringify(good.body));
    // Every count, as the run kept it (the engine sends no email: each send refused, none counted).
    assert.deepEqual(good.body, { orgs: 2, waiting: 3, reminded: 2, emails: 0, notDue: 1, orgsFailed: 0 });
    assert.deepEqual(good.recorded, ['q1', 'q2']);
});

test('the backups: an org whose schedule cannot be read is counted and left, the other backed up, the run a 500 (state §0.340; the review\'s #16)', async () => {
    // Since §0.341 (D) the job runs in its background function, on a tick this site signed, holding the lease.
    const handler = await load('backup-runs-background');
    const KEY = { SETTINGS_ENCRYPTION_KEY: 'failed-reads-only' };
    // Two orgs holding data, each on a Daily 03:00 schedule with no snapshot yet — both due on any run.
    const rowsWith = (failAt) => { let n = 0; return (op) => {
        if (op.table === 'site_job_heartbeats') return [{ job: 'backup-runs.lease' }];   // the lease taken, released
        if (op.kind === 'select' && op.table === 'backup_schedule') { n++; if (failAt === 'all' || n === failAt) down(); }
        if (op.table === 'backup_schedule') return [{ orgId: 'org_x', frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '' }];
        if (op.table !== 'backups') return [];
        if (op.kind === 'insert') return [{ id: 'bk_claimed', attempts: 1 }];
        if (op.kind === 'update') return [{ id: 'bk_claimed', type: 'scheduled', status: 'ready', recordCount: 0, sizeBytes: 2, durationMs: 1, objectKey: 'k', createdAt: '2026-12-08 03:00:00' }];
        return [];
    }; };
    const run = async (failAt) => {
        let res;
        const tick = signTrigger({ at: new Date().toISOString(), site: 'local' }, KEY);
        await ask(async (e, c) => (res = await handler(e, c)), 'backup-runs-background', { method: 'POST', env: { JOBS_ENABLED: 'true', ...KEY }, rows: rowsWith(failAt),
            body: tick.body, headers: { 'x-backup-run': tick.signature },
            execute: () => [{ org_id: 'org_1', data: true }, { org_id: 'org_2', data: true }] }, 'Admin');
        const claimed = G.ops.filter((o) => o.kind === 'insert' && o.table === 'backups').map((o) => o.given?.orgId);
        return { status: res?.statusCode, body: JSON.parse(res?.body || '{}'), claimed };
    };
    const first = await run(1);
    assert.equal(first.status, 500, JSON.stringify(first.body));
    assert.deepEqual([first.body.orgs, first.body.orgsFailed, first.body.taken, first.claimed], [2, 1, 1, ['org_2']], 'the first org\'s schedule unread — the second backed up');
    assert.equal(first.body.error, '1 org(s) failed — each is tried again on the next run');
    const second = await run(2);
    assert.deepEqual([second.status, second.body.orgsFailed, second.body.taken, second.claimed], [500, 1, 1, ['org_1']], 'the second org\'s unread — the first backed up');
    const neither = await run('all');
    assert.deepEqual([neither.status, neither.body.orgsFailed, neither.body.taken, neither.claimed], [500, 2, 0, []], 'both unread — each counted, nothing claimed');
    const good = await run(0);
    assert.deepEqual([good.status, good.body.orgsFailed, good.body.taken, good.claimed], [200, 0, 2, ['org_1', 'org_2']], JSON.stringify(good.body));
});

test('the scheduled exports: an org whose schedule cannot be read is counted and left, the other run, the run a 500; a schedule whose own setup refuses it is said on it, the run a 200 (state §0.342, ES-F1)', async () => {
    // The job runs in its background function, on a tick this site signed for IT, holding its own lease.
    const handler = await load('export-schedule-runs-background');
    const KEY = { SETTINGS_ENCRYPTION_KEY: 'failed-reads-only' };
    const ADMIN = { id: 'usr_me', clerkUserId: 'user_me', name: 'Me Admin', role: 'Admin', active: true, email: 'me@acme-co.com' };
    // Two orgs, each with a Daily 00:00 UTC schedule never run — both due on any run.
    const rowsWith = (failAt, over = {}) => { let n = 0; return (op) => {
        if (op.table === 'site_job_heartbeats') return [{ job: 'export-schedule-runs.lease' }];   // the lease taken, released
        if (op.kind === 'select' && op.table === 'export_schedules' && op.fields?.createdBy) { n++; if (failAt === 'all' || n === failAt) down(); }
        if (op.table === 'export_schedules') return [{ id: 's1', name: 'Daily accounts', scope: 'accounts', format: 'CSV', destination: 'email', enabled: true,
            cadence: 'Daily · 00:00 UTC', frequency: 'Daily', weekday: null, dayOfMonth: null, timeUtc: '00:00', recipientIds: ['usr_me'], createdBy: 'user_me',
            failureKind: null, lastError: null, activeSince: '2026-01-01 00:00:00', lastSlotAt: null, ...over }];
        if (op.table === 'users' && op.kind === 'select') return [ADMIN];
        if (op.table === 'export_runs' && op.kind === 'insert') return [{ id: op.given.id, scope: op.given.scope, format: op.given.format, objectKey: op.given.objectKey, attempts: 1, name: op.given.name, createdAt: '2026-12-08 00:00:01' }];
        return [];
    }; };
    const due = (org) => ({ org_id: org, schedule_id: `s_${org}`, frequency: 'Daily', weekday: null, day_of_month: null, time_utc: '00:00', active_since: '2026-01-01 00:00:00', last_slot: null, pending: false, oldest_file: null });
    const run = async (failAt, over) => {
        let res;
        const tick = signTrigger({ at: new Date().toISOString(), site: 'local' }, KEY, 'export-schedule-runs');
        await ask(async (e, c) => (res = await handler(e, c)), 'export-schedule-runs-background', { method: 'POST', env: { JOBS_ENABLED: 'true', ...KEY }, rows: rowsWith(failAt, over),
            body: tick.body, headers: { 'x-export-schedule-run': tick.signature },
            execute: (op) => (/^select org_id, schedule_id, frequency/.test(op.sql().text) ? [due('org_1'), due('org_2')] : []) }, 'Admin');
        const claimed = G.ops.filter((o) => o.kind === 'insert' && o.table === 'export_runs').map((o) => o.given?.orgId);
        const stopped = G.ops.filter((o) => o.kind === 'execute' && /update export_schedules set status = 'failing'/.test(o.sql().text)).length;
        return { status: res?.statusCode, body: JSON.parse(res?.body || '{}'), claimed, stopped };
    };
    const first = await run(1);
    assert.equal(first.status, 500, JSON.stringify(first.body));
    assert.deepEqual([first.body.orgs, first.body.orgsFailed, first.claimed], [2, 1, ['org_2']], 'the first org\'s schedule unread — the second run');
    assert.equal(first.body.error, '1 org(s) failed — each is tried again on the next run');
    const second = await run(2);
    assert.deepEqual([second.status, second.body.orgsFailed, second.claimed], [500, 1, ['org_1']], 'the second org\'s unread — the first run');
    const neither = await run('all');
    assert.deepEqual([neither.status, neither.body.orgsFailed, neither.claimed], [500, 2, []], 'both unread — each counted, nothing claimed');
    // Run, the mail refused (no mail key here): said on the run and the schedule — never the org's failure.
    const good = await run(0);
    assert.deepEqual([good.status, good.body.orgsFailed, good.body.failed, good.claimed], [200, 0, 2, ['org_1', 'org_2']], JSON.stringify(good.body));
    // A setup the schedule itself refuses: stopped and said on it — a 200, nothing claimed.
    const setup = await run(0, { scope: 'quotes' });
    assert.deepEqual([setup.status, setup.body.orgsFailed, setup.body.setup, setup.claimed, setup.stopped], [200, 0, 2, [], 2], JSON.stringify(setup.body));
});

test('the report deliveries: a report that cannot be run is counted, the reports after it sent, the run a 500; one its own setup refuses is its error, the run a 200 (state §0.309)', async () => {
    const handler = await load('report-deliveries');
    // The job reads its own clock: a schedule due now, in a zone where now is far from midnight (a schedule's window does not
    // wrap the day — at 23:59 UTC a run a moment later would find it not due).
    const t = new Date(), timezone = t.getUTCHours() >= 2 && t.getUTCHours() <= 21 ? 'UTC' : 'Asia/Tokyo';
    const { hour, minute } = (await import(new URL('src/utils/reportDelivery.js', ROOT).href)).localClock(t, timezone);
    const delivery = { enabled: true, cadence: 'daily', hour, minute, timezone, emailTo: ['usr_o'] };
    const R = ['r1', 'r2'].map((id, i) => ({ id, orgId: 'org_' + (i + 1), ownerId: 'user_o', name: id, source: 'Opportunities', dims: [{ id: 'owner' }], metrics: [{ id: 'deals' }], filters: {}, config: { delivery } }));
    const OWNER = { id: 'usr_o', clerkUserId: 'user_o', role: 'Admin', name: 'Owner', email: 'o@test.local', active: true };
    const run = async (failAt, what) => {
        let n = 0, res;
        await ask(async (e, c) => (res = await handler(e, c)), 'report-deliveries', { method: 'POST', env: { JOBS_ENABLED: 'true' }, rows: (op) => {
            const hit = what === 'stamp' ? op.kind === 'update' && op.table === 'saved_reports' : op.kind === 'select' && op.table === what;
            if (hit) { n++; if (failAt === 'all' || n === failAt) down(); }
            if (op.table === 'saved_reports') return op.kind === 'select' ? R : [R[0]];   // an update answers its row: the slot taken, the stamp written
            return op.table === 'users' ? [OWNER] : [];
        } }, 'Admin');
        const body = JSON.parse(res.body);
        delete body.at;
        return { status: res.statusCode, body, stamped: G.ops.filter((o) => o.kind === 'update' && o.table === 'saved_reports').length, audited: G.ops.filter((o) => o.kind === 'insert' && o.table === 'audit_log').length };
    };
    // Each report (state §0.364): the org's roster, its deals and settings, then its slot (an update) and its stamp (another).
    for (const [failAt, what, stamped] of [[1, 'users', 1], [2, 'users', 1], [1, 'opportunities', 1], [1, 'settings', 1], ['all', 'users', 0]]) {
        const x = await run(failAt, what);
        const threw = 2 - stamped;
        assert.equal(x.status, 500, failAt + ' ' + what + ': ' + JSON.stringify(x.body));
        assert.deepEqual(x.body, { reports: 2, due: 2, sent: 0, failed: 2, taken: 0, threw, error: threw + ' report(s) could not be read, run or stamped' }, failAt + ' ' + what);
        assert.deepEqual([x.stamped, x.audited], [2 * stamped, stamped], failAt + ' ' + what + ': the other report ran, was stamped and logged');
    }
    // A stamp that cannot be written: that report counted, the next stamped and logged.
    // #1 the first report's slot: nothing sent, so the next run tries it; #2 its stamp.
    for (const [failAt, updates] of [[1, 3], [2, 4]]) {
        const unstamped = await run(failAt, 'stamp');
        assert.equal(unstamped.status, 500);
        assert.deepEqual([unstamped.body, unstamped.stamped, unstamped.audited], [{ reports: 2, due: 2, sent: 0, failed: 2, taken: 0, threw: 1, error: '1 report(s) could not be read, run or stamped' }, updates, 1]);
    }
    // Nothing failed: the run is fine — each send refused is the schedule's own error, stamped and logged.
    const fine = await run(0, 'users');
    assert.deepEqual([fine.status, fine.body, fine.stamped, fine.audited], [200, { reports: 2, due: 2, sent: 0, failed: 2, taken: 0, threw: 0 }, 4, 2]);
});

test('the hourly digest: what went is recorded for the member\'s own day, so a retry of a 500 mails no one twice; a member whose rows cannot be read is counted and left, the members after them served, in any org; a team digest likewise (state §0.310)', async () => {
    const { runDigest } = await fn('digest');
    const member = (id, orgId, role, profile = {}) => ({ id, orgId, role, name: id, email: id + '@test.local', active: true, profile: { digestTime: '08:00', timezone: 'UTC', ...profile } });
    const deals = { notificationPrefs: { opportunityUpdated: { enabled: true, mode: 'digest' } } };
    const TUE = new Date('2026-11-24T08:00:00Z'), WED = new Date('2026-11-25T08:00:00Z'), MON = new Date('2026-11-23T08:00:00Z');
    // A run: every member's tasks (one due today, one overdue) and deals (one updated an hour ago) answered; the record kept in
    // 'store' (org|member|kind → day) across runs, as the table keeps it; 'fails(op, n)' rejects a statement; 'refused' are the
    // addresses whose mail the service refuses, 'answer' its status.
    const run = async (now, people, store, { fails = () => false, refused = [], answer = 422, tasks = null } = {}) => {
        const sent = [], counts = {}, realFetch = globalThis.fetch, was = G.sql;
        G.ops = []; G.sql = true;
        G.rows = (op) => {
            counts[op.kind + ' ' + op.table] = (counts[op.kind + ' ' + op.table] || 0) + 1;
            if (fails(op, counts[op.kind + ' ' + op.table])) down();
            const today = now.toISOString().slice(0, 10);
            if (op.table === 'users') return people;
            if (op.table === 'tasks') return tasks || [{ id: 't1', title: 'Due', dueDate: today, completed: false }, { id: 't2', title: 'Late', dueDate: '2026-11-01', completed: false }];
            if (op.table === 'opportunities') return [{ id: 'o1', opportunityName: 'Deal', stage: 'Proposal', updatedAt: new Date(now.getTime() - 3600000) }];
            if (op.table === 'digest_sends' && op.kind === 'select') { const [org, who, day] = op.sql().params; return [...store].filter(([k, d]) => k.startsWith(`${org}|${who}|`) && d === day).map(([k]) => ({ kind: k.split('|')[2] })); }
            if (op.table === 'digest_sends' && op.kind === 'insert') {
                const key = [op.given.orgId, op.given.userId, op.given.kind].join('|');
                // A row already there takes the day only if the statement's conflict update sets it, and only where its own
                // condition holds — as the database would; a row it did not write is not returned.
                const { text } = op.sql();
                if (store.has(key) && !/do update set .*"day" = /.test(text)) return [];
                if (store.get(key) === op.given.day && /"day" <> \$/.test(text)) return [];
                store.set(key, op.given.day);
                return [{ day: op.given.day }];
            }
            if (op.table === 'digest_sends' && op.kind === 'update') {
                const p = op.sql().params;
                for (const [k, d] of store) if (k.split('|').every((x) => p.includes(x)) && p.includes(d)) store.set(k, op.given.day);
                return [];
            }
            return [];
        };
        globalThis.fetch = async (url, init) => {
            if (String(url).includes('api.twilio.com')) { sent.push('text ' + new URLSearchParams(init.body).get('To')); return new Response('{"sid":"s"}', { status: 201, headers: { 'Content-Type': 'application/json' } }); }
            const m = JSON.parse(init.body);
            if (refused.includes(m.to[0])) return new Response('no', { status: answer });
            const kind = /Weekly team health/.test(m.subject) ? 'team' : /pipeline digest/.test(m.subject) ? 'deals' : /overdue/i.test(m.subject) ? 'overdue' : 'tasks';
            sent.push(m.to[0].split('@')[0] + ' ' + kind);
            mails.push({ to: m.to[0], kind, html: m.html });
            return new Response('{"id":"m"}', { status: 200, headers: { 'Content-Type': 'application/json' } });
        };
        process.env.RESEND_API_KEY = 're_test';
        Object.assign(process.env, { TWILIO_ACCOUNT_SID: 'AC_test', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM_NUMBER: '+15550000000' });
        try {
            const res = await runDigest({ now });
            let body = res.body;
            try { body = JSON.parse(res.body); } catch { /* the words */ }
            return { status: res.statusCode, body, sent: sent.sort() };
        } finally { globalThis.fetch = realFetch; G.sql = was; for (const k of ['RESEND_API_KEY', 'TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER']) delete process.env[k]; }
    };
    const mails = [];
    const said = (m, t) => ({ error: m + ' member digest(s) and ' + t + ' team digest(s) could not be read', membersFailed: m, managersFailed: t, left: 0, givenBack: 0 });
    const all = (ids) => ids.flatMap((id) => [id + ' deals', id + ' overdue', id + ' tasks']).sort();
    const TWO = [member('usr_a', 'org_1', 'User', deals), member('usr_b', 'org_2', 'User', deals)];

    // A clean run: every digest sent and recorded for the member's day; the same hour again (a retry) sends none; the next day, all.
    let store = new Map();
    assert.deepEqual(await run(TUE, TWO, store), { status: 200, body: 'Digest complete', sent: all(['usr_a', 'usr_b']) });
    assert.deepEqual([...store].sort(), ['org_1|usr_a|opportunityDigest', 'org_1|usr_a|overdueTaskNudge', 'org_1|usr_a|taskDigest', 'org_2|usr_b|opportunityDigest', 'org_2|usr_b|overdueTaskNudge', 'org_2|usr_b|taskDigest'].map((k) => [k, '2026-11-24']));
    assert.deepEqual(await run(TUE, TWO, store), { status: 200, body: 'Digest complete', sent: [] }, 'REGRESSION (§0.310): the same hour again mailed every member twice');
    assert.deepEqual((await run(WED, TWO, store)).sent, all(['usr_a', 'usr_b']), 'a new day: each digest again');
    assert.ok([...store.values()].every((d) => d === '2026-11-25'), 'REGRESSION (§0.310): the second day kept the first day\'s row');
    assert.deepEqual((await run(WED, TWO, store)).sent, [], 'and a retry of the second day sends none');

    // One member's read fails: counted and left, the other served; the retry serves that one alone.
    for (const [what, n] of [['select tasks', 1], ['select opportunities', 1], ['select digest_sends', 1], ['insert digest_sends', 1], ['insert digest_sends', 2]]) {
        store = new Map();
        const first = await run(TUE, TWO, store, { fails: (op, k) => op.kind + ' ' + op.table === what && k === n });
        assert.deepEqual([first.status, first.body], [500, said(1, 0)], what + ' #' + n);
        assert.ok(first.sent.filter((x) => x.startsWith('usr_b')).length === 3, what + ' #' + n + ': the next member served — ' + first.sent);
        const retry = await run(TUE, TWO, store);
        assert.deepEqual([retry.status, retry.body], [200, 'Digest complete'], what + ' #' + n + ': the retry');
        assert.deepEqual([...first.sent, ...retry.sent].sort(), all(['usr_a', 'usr_b']), what + ' #' + n + ': across the run and its retry, each digest once');
    }
    // Both members' reads fail: both counted.
    assert.deepEqual((await run(TUE, TWO, new Map(), { fails: (op) => op.table === 'tasks' })).body, said(2, 0));
    // A record that cannot be written: nothing is sent on it (state §0.424: it was, and went again a pass later).
    assert.deepEqual((await run(TUE, TWO, new Map(), { fails: (op) => op.kind === 'insert' && op.table === 'digest_sends' })).sent, [], 'REGRESSION (§0.424): a digest no record holds was mailed');
    const texting = [member('usr_s', 'org_1', 'User', { mobile: '+15551230000', smsNotifications: { enabled: true, digest: true } })];
    assert.deepEqual((await run(TUE, texting, new Map())).sent, ['text +15551230000', 'text +15551230000', 'usr_s overdue', 'usr_s tasks'], 'a text after each email');
    // A send the mail service refuses outright is no failure of the run. Refused outright, it would be refused every pass: once a day
    // (state §0.424). "Too many requests" (429) is given back: the next pass sends it.
    store = new Map();
    const refusedRun = await run(TUE, TWO, store, { refused: ['usr_a@test.local'] });
    assert.deepEqual([refusedRun.status, refusedRun.sent], [200, all(['usr_b'])]);
    assert.deepEqual((await run(TUE, TWO, store)).sent, [], 'REGRESSION (§0.424): refused outright, asked again each pass');
    store = new Map();
    const busy = await run(TUE, TWO, store, { refused: ['usr_a@test.local'], answer: 429 });
    assert.deepEqual([busy.status, busy.sent, (await run(TUE, TWO, store)).sent], [500, all(['usr_b']), all(['usr_a'])], 'said, and the next pass sends it');
    // A digest time that is no string is no time: the default, 08:00 — it never throws.
    assert.deepEqual(await run(TUE, [member('usr_n', 'org_1', 'User', { digestTime: 8 }), member('usr_o', 'org_1', 'User', { digestTime: { at: 8 } }), member('usr_a', 'org_1', 'User')], new Map()),
        { status: 200, body: 'Digest complete', sent: ['usr_a overdue', 'usr_a tasks', 'usr_n overdue', 'usr_n tasks', 'usr_o overdue', 'usr_o tasks'] }, 'REGRESSION (§0.310): a digest time that is no string ended the run for everyone after it');
    // The member's own day: Tokyo's 08:00 is 23:00 UTC the day before — recorded for Tokyo's date.
    store = new Map(); mails.length = 0;
    await run(new Date('2026-11-23T23:00:00Z'), [member('usr_t', 'org_1', 'User', { timezone: 'Asia/Tokyo' })], store,
        { tasks: [{ id: 't1', title: 'Due Tokyo Tuesday', dueDate: '2026-11-24', completed: false }, { id: 't2', title: 'Due Tokyo Monday', dueDate: '2026-11-23', completed: false }] });
    assert.deepEqual([...store.values()], ['2026-11-24', '2026-11-24']);
    const tokyo = (kind) => mails.find((m) => m.kind === kind)?.html || '';
    assert.ok(tokyo('tasks').includes('Due Tokyo Tuesday') && !tokyo('tasks').includes('Due Tokyo Monday'), 'REGRESSION (§0.310): due today by the UTC date — Tokyo was sent yesterday\'s tasks as today\'s');
    assert.ok(tokyo('overdue').includes('Due Tokyo Monday') && !tokyo('overdue').includes('Due Tokyo Tuesday'), 'overdue by the member\'s own date');

    // A Monday: two Admins of two orgs, each with a rep. Each team digest recorded; a retry sends none.
    const FOUR = [member('usr_m1', 'org_1', 'Admin'), member('usr_r1', 'org_1', 'User'), member('usr_m2', 'org_2', 'Admin'), member('usr_r2', 'org_2', 'User')];
    const team = (out) => out.sent.filter((x) => x.endsWith(' team'));
    store = new Map();
    const monday = await run(MON, FOUR, store);
    assert.deepEqual([monday.status, team(monday)], [200, ['usr_m1 team', 'usr_m2 team']]);
    assert.equal(store.get('org_1|usr_m1|managerTeamDigest'), '2026-11-23');
    assert.equal(store.get('org_2|usr_m2|managerTeamDigest'), '2026-11-23');
    assert.deepEqual(team(await run(MON, FOUR, store)), [], 'REGRESSION (§0.310): a retry sent the team digests again');
    // A team digest whose record or reads fail before its send: counted, the other Admin's sent; the retry sends the one left.
    // §0.328: the org's fiscal start, read for each team digest — a failed one counted, never January.
    for (const [what, n] of [['select opportunities', 1], ['select activities', 1], ['select opportunities', 2], ['select settings', 1], ['select settings', 2]]) {
        store = new Map();
        const first = await run(MON, FOUR, store, { fails: (op, k) => op.kind + ' ' + op.table === what && k === n });
        assert.deepEqual([first.status, first.body], [500, said(0, 1)], what + ' #' + n);
        assert.equal(team(first).length, 1, what + ' #' + n + ': the other Admin\'s sent');
        assert.deepEqual([...team(first), ...team(await run(MON, FOUR, store))].sort(), ['usr_m1 team', 'usr_m2 team'], what + ' #' + n + ': each once across the retry');
    }
    // The team digest's record read, failing: counted (the members' record reads come first — four members, one each).
    const teamRecord = await run(MON, FOUR, new Map(), { fails: (op, k) => op.kind === 'select' && op.table === 'digest_sends' && k === 5 });
    assert.deepEqual([teamRecord.status, teamRecord.body, team(teamRecord).length], [500, said(0, 1), 1]);
    // A team digest the mail service refuses is no failed read: the run fine, and once that day (state §0.424).
    store = new Map();
    const refusedTeam = await run(MON, FOUR, store, { refused: ['usr_m1@test.local'] });
    assert.deepEqual([refusedTeam.status, team(refusedTeam)], [200, ['usr_m2 team']]);
    assert.deepEqual(team(await run(MON, FOUR, store)), []);
    // Both halves at once: counted apart.
    assert.deepEqual((await run(MON, FOUR, new Map(), { fails: (op) => op.table === 'tasks' })).body, said(4, 2));
    // An Admin whose digest time is no string: the default, 08:00 — never a throw.
    const odd = (digestTime) => [{ ...FOUR[0], profile: { ...FOUR[0].profile, digestTime } }, ...FOUR.slice(1)];
    assert.deepEqual(team(await run(MON, odd(8), new Map())), ['usr_m1 team', 'usr_m2 team']);
    const objectTime = await run(MON, odd({ at: 8 }), new Map());
    assert.deepEqual([objectTime.status, team(objectTime)], [200, ['usr_m1 team', 'usr_m2 team']], 'REGRESSION (§0.310): a manager\'s digest time that is no string ended the run for every manager after them');
    // The team digest's Monday is the Admin's own (state §0.424: it was UTC's): Tokyo's 05:00 on Monday is Sunday 20:00 UTC.
    const tokyoTeam = [member('usr_mt', 'org_3', 'Admin', { timezone: 'Asia/Tokyo', digestTime: '05:00' }), member('usr_rt', 'org_3', 'User')];
    store = new Map();
    assert.deepEqual(team(await run(new Date('2026-11-22T20:00:00Z'), tokyoTeam, store)), ['usr_mt team']);
    assert.equal(store.get('org_3|usr_mt|managerTeamDigest'), '2026-11-23', 'the Admin\'s own date, not the run\'s UTC date');
    assert.deepEqual(team(await run(new Date('2026-11-23T20:00:00Z'), tokyoTeam, new Map())), [], 'REGRESSION (§0.424): Tuesday in Tokyo');
});

test('the hourly alerts: the overdue and renewal scans say a read that failed, the renewal scan settles each org on its own, the run a 500; an alert time that is no string never throws (state §0.311)', async () => {
    const { runPipelineAlerts } = await fn('pipeline-alerts');
    const NOW = new Date('2026-11-24T08:00:00Z'), soon = '2026-12-04';
    const admin = (id, orgId, profile = {}) => ({ id, orgId, role: 'Admin', name: id, email: id + '@test.local', active: true, profile: { alertTime: '08:00', timezone: 'UTC', ...profile } });
    const customer = (id, orgId) => ({ id, orgId, name: 'Customer ' + id, serviceAgreement: 'Gold', agreementExpiry: soon });
    // A run on the gate matrix's engine: 'people' the roster, 'fails(op, n)' rejects a statement; the renewal Slack dedupe
    // read is asked once per customer whose org's pass got that far — its org read off drizzle's own SQL.
    const run = async (people, { fails = () => false, customers = [customer('c1', 'org_1'), customer('c2', 'org_2')], plans = [], overdue = true, deals = [], tasks = [] } = {}) => {
        const counts = {}, slackAsked = [], was = G.sql;
        G.ops = []; G.sql = true;
        G.rows = (op) => {
            const k = op.kind + ' ' + op.table; counts[k] = (counts[k] || 0) + 1;
            if (fails(op, counts[k])) down();
            if (op.table === 'users') return people;
            // The rules: the scan's read of every org's task.overdue rules, then (§0.348) each org's own in its turn.
            if (op.table === 'automations' && op.kind === 'select') return overdue ? [{ orgId: 'org_1', triggerEvent: 'task.overdue', actions: [] }] : [];
            if (op.table === 'tasks') return tasks;
            if (op.table === 'opportunities') return deals;
            if (op.table === 'dispatch_customers') return customers;
            if (op.table === 'dispatch_service_plans') return plans;
            if (op.table === 'recommendation_log' && op.kind === 'select') { const p = op.sql()?.params || []; if (p.includes('__org__')) slackAsked.push(p[0]); return []; }
            return [];
        };
        try {
            const res = await runPipelineAlerts({ now: NOW });
            let body = res.body;
            try { body = JSON.parse(res.body); } catch { /* the words */ }
            return { status: res.statusCode, body, slackAsked: slackAsked.sort() };
        } finally { G.sql = was; }
    };
    const TWO = [admin('usr_a', 'org_1'), admin('usr_b', 'org_2')];
    const fine = await run(TWO);
    assert.deepEqual([fine.status, fine.body.error, fine.slackAsked], [200, undefined, ['org_1', 'org_2']], 'nothing failed: both orgs\' renewals said');
    // The overdue scan's reads — every org's, at once — failing: said, the run a 500; the renewals still said.
    const OVERDUE = "the overdue-task scan could not read the rules or the tasks: no org's overdue rules ran";
    // §0.348: the scan's rules read is the first; each org's turn reads its own after.
    for (const what of ['select automations', 'select tasks']) {
        const x = await run(TWO, { fails: (op, n) => op.kind + ' ' + op.table === what && n === 1 });
        assert.deepEqual([x.status, x.body.error, x.slackAsked], [500, OVERDUE, ['org_1', 'org_2']], 'REGRESSION (§0.311): ' + what + ' failed under a 200');
    }
    // §0.348: one org's turn whose own rows cannot be read again — said, counted; the other org's renewals said.
    const turn = await run(TWO, { fails: (op, n) => op.kind + ' ' + op.table === 'select automations' && n === 2 });
    assert.deepEqual([turn.status, turn.body.error, turn.slackAsked.length], [500, 'alerts not all said for 1 org(s): their rows could not be read again in their turn', 1], 'REGRESSION (§0.348): a failed turn of one org stopped another org');
    // The renewal scan's reads of every org's customers or plans failing: said, the run a 500.
    const RENEWALS = "the renewal scan could not read the customers or the plans: no org's renewals were said";
    for (const what of ['select dispatch_customers', 'select dispatch_service_plans']) {
        const x = await run(TWO, { fails: (op) => op.kind + ' ' + op.table === what });
        assert.deepEqual([x.status, x.body.error, x.slackAsked], [500, RENEWALS, []], 'REGRESSION (§0.311): ' + what + ' failed under a 200');
    }
    // One org's renewal pass failing (here: a plan whose notice days cannot be read as a number) — counted, the next org said.
    const badPlan = (orgId) => ({ id: 'p_' + orgId, orgId, name: 'Plan', renewalLeadDays: { toString() { throw new Error('TEST unreadable notice days'); } } });
    const onPlan = (id, orgId) => ({ ...customer(id, orgId), servicePlanId: 'p_' + orgId });
    const oneOrg = await run(TWO, { overdue: false, customers: [onPlan('c1', 'org_1'), customer('c2', 'org_2')], plans: [badPlan('org_1')] });
    assert.deepEqual([oneOrg.status, oneOrg.body.error, oneOrg.slackAsked], [500, 'renewals not said for 1 org(s): their pass failed', ['org_2']], 'REGRESSION (§0.311): one org\'s renewals stopped every org after it');
    // Two failures at once — the overdue scan's read and both orgs' renewal passes — each said, in order, joined (the order of
    // all four words is held by agreement-renewals.test.mjs's source pin; a failed customers read leaves no org's pass to fail).
    const all = await run(TWO, { customers: [onPlan('c1', 'org_1'), onPlan('c2', 'org_2')], plans: [badPlan('org_1'), badPlan('org_2')], fails: (op, n) => op.kind + ' ' + op.table === 'select tasks' && n === 1 });
    assert.deepEqual([all.status, all.body.error], [500, OVERDUE + '; renewals not said for 2 org(s): their pass failed']);
    // An alert time that is no string is no time — the default, 08:00 — and never throws, in the deal loop or the scans: a member's
    // row that cannot be read as words ended their org's alerts (until §0.424, their org's renewals).
    for (const alertTime of [8, { at: 8 }, { toString() { throw new Error('TEST unreadable alert time'); } }]) {
        const x = await run([admin('usr_a', 'org_1', { alertTime }), admin('usr_b', 'org_2')], { deals: [{ id: 'd1', orgId: 'org_1', ownerId: 'usr_a', salesRep: 'usr_a', opportunityName: 'Deal', stage: 'Proposal', arr: '1000', forecastedCloseDate: '2026-11-01' }],
            tasks: [{ id: 't1', orgId: 'org_1', ownerId: 'usr_a', title: 'Late task', dueDate: '2026-11-01', completed: false }] });
        assert.deepEqual([x.status, x.body.error, x.slackAsked, x.body.overdueFired], [200, undefined, ['org_1', 'org_2'], 1], 'REGRESSION (§0.311): an alert time that is no string — ' + JSON.stringify(alertTime));
    }
});

test('rules an Admin changed while the model trained, and that cannot be read again, are never the replaced ones', async () => {
    const { scoreOrg } = await fn('score-leads-batch');
    const decided = Array.from({ length: 24 }, (_, i) => ({ id: 'l' + i, orgId: 'org_a', firstName: 'A', lastName: 'B', email: i % 2 ? 'a@test.local' : '', company: i % 3 ? 'C' : '', status: i % 2 ? 'Converted' : 'Dead', source: i % 2 ? 'Web' : 'Event' }));
    const cfg = { predictive: { enabled: true, minClosedRecords: 1 } };
    const train = async (again, opts) => {
        let reads = 0;
        G.ops = [];
        // The write lands on nothing: the rules moved. The second read is the one that says to what.
        G.rows = (op) => (op.table === 'leads' && op.kind === 'select' ? decided : op.table === 'settings' && op.kind === 'select' ? (reads++ ? again() : [{ id: 's', extra: { leadScoring: cfg }, asRead: '{}' }]) : []);
        const r = await scoreOrg('org_a', opts);
        return [r, G.ops.filter((o) => o.kind === 'update' && o.table === 'leads').length, reads];
    };
    for (const opts of [{}, { force: true }]) {   // the night's, and an Admin's Train now
        const [r, scored, reads] = await train(() => [{ extra: { leadScoring: { enabled: false } } }], opts);
        assert.deepEqual([r.reason, r.modelTrained, scored, reads], ['config-changed', false, 0, 2], 'read again: scoring turned off, no lead scored');
        await assert.rejects(train(down, opts), /lookup down/);
        assert.equal(G.ops.filter((o) => o.kind === 'update' && o.table === 'leads').length, 0, 'no lead scored by the replaced rules');
    }
});

test('a recommendation whose outcome cannot be read stays pending; read and not acted on it is ignored', async () => {
    const { judgePending } = await fn('recommendation-log');
    const now = new Date('2026-11-23T12:00:00Z');
    const LOG = { id: 'r1', orgId: 'org_a', repName: 'Me Rep', actionType: 'stuck', opportunityId: 'd1', dismissedAt: new Date('2026-11-18T12:00:00Z') };
    const judge = async (deal) => { G.ops = []; G.rows = (op) => (op.table === 'recommendation_log' && op.kind === 'select' ? [LOG] : op.table === 'opportunities' ? deal() : []); return [await judgePending('org_a', null, now), written()]; };
    await assert.rejects(judge(down), (e) => e.message === '1 of 1 recommendations could not be judged' && e.cause?.message === 'TEST lookup down');
    assert.equal(written(), '', 'nothing written');
    assert.deepEqual(await judge(() => [{ stageChangedDate: '2026-11-01' }]), [[{ id: 'r1', outcome: 'ignored' }], 'update recommendation_log']);
    assert.deepEqual(await judge(() => [{ stageChangedDate: '2026-11-22' }]), [[{ id: 'r1', outcome: 'resolved' }], 'update recommendation_log']);
    // One that fails leaves the rest judged and kept, and is said: the request a 500, the night's pass counted.
    let n = 0;
    G.ops = []; G.rows = (op) => (op.table === 'recommendation_log' && op.kind === 'select' ? [LOG, { ...LOG, id: 'r2' }] : op.table === 'opportunities' ? (n++ ? [{ stageChangedDate: '2026-11-22' }] : down()) : []);
    await assert.rejects(judgePending('org_a', null, now), /1 of 2 recommendations/);
    assert.equal(written(), 'update recommendation_log', 'the other is kept');
    // Every kind's every read.
    for (const actionType of ['stale', 'stuck', 'lapsed', 'velocity', 'next_step', 'scoreDrop']) {
        const log = { ...LOG, actionType, dismissedAt: new Date('2026-11-01T12:00:00Z') };
        const reads = async (failAt) => { let k = 0; G.ops = []; G.rows = (op) => { if (op.kind !== 'select') return []; if (op.table === 'recommendation_log') return [log]; if (k++ === failAt) down(); return []; }; const out = await judgePending('org_a', null, now).then((v) => v, (e) => e.message); return [out, k]; };
        const [out, count] = await reads(-1);
        assert.deepEqual(out, [{ id: 'r1', outcome: 'ignored' }], actionType);
        assert.ok(count >= 1, actionType);
        for (let k = 0; k < count; k++) { const [failed] = await reads(k); assert.match(String(failed), /1 of 1 recommendations/, `${actionType}, read ${k + 1}`); assert.equal(written(), '', actionType); }
    }
    // A verdict that could not be kept is not answered as kept; a row not yet due is none.
    G.rows = (op) => (op.table === 'recommendation_log' ? (op.kind === 'select' ? [LOG] : down()) : [{ stageChangedDate: '2026-11-22' }]);
    await assert.rejects(judgePending('org_a', null, now), /1 of 1 recommendations/);
    G.rows = (op) => (op.table === 'recommendation_log' ? [{ ...LOG, dismissedAt: new Date('2026-11-23T11:00:00Z') }] : []);
    assert.deepEqual(await judgePending('org_a', null, now), []);
});

test("a first sign-in: a link that does not land is a 500 — unless the identity's own row is there by now; a roster read that fails is never 'no profile'", async () => {
    const { ensureRosterRow } = lib;
    G.rows = down;
    await assert.rejects(ensureRosterRow({ clerkUserId: 'user_me', orgId: 'org_a', clerkUser: { emailAddresses: [] } }), /lookup down/);
    const users = await load('users');
    const r = { method: 'GET', qs: { me: 'true' } };
    is500(await run(users, 'users', r, 'User', (op) => op.kind === 'select' && op.table === 'users', {}), 'the first lookup');
    // The Clerk identity is read, no row holds it, and an invited row holds its address: the link is written.
    const INVITED = { id: 'usr_inv', orgId: 'org_a', name: 'Invited', email: 'new@test.local', clerkUserId: null, role: 'User', active: false, profile: { status: 'Invited' } };
    const THEIRS = { ...INVITED, id: 'usr_sync', clerkUserId: 'user_me' };
    const signIn = async (after, link) => {
        let selects = 0, res;
        G.clerkUser = { id: 'user_me', emailAddresses: [{ emailAddress: 'new@test.local', verification: { status: 'verified' } }] };
        const rows = (op) => {
            if (op.kind === 'update') return link();
            if (op.table !== 'users') return [];
            return [[], [INVITED]][selects++] || after();
        };
        try { await ask(async (e, c) => (res = await users(e, c)), 'users', { ...r, rows }, 'User'); } finally { delete G.clerkUser; }
        return { status: res.statusCode, body: JSON.parse(res.body) };
    };
    const landed = await signIn(() => [], () => [{ ...INVITED, clerkUserId: 'user_me', active: true }]);
    assert.deepEqual([landed.status, landed.body.user.id, landed.body.user.clerkUserId], [200, 'usr_inv', 'user_me']);
    const meanwhile = await signIn(() => [THEIRS], down);
    assert.deepEqual([meanwhile.status, meanwhile.body.user.id], [200, 'usr_sync'], "the identity's own row, made meanwhile");
    const off = await signIn(() => [{ ...THEIRS, active: false, profile: { status: 'Deactivated' } }], down);
    assert.deepEqual([off.status, off.body.code], [403, 'deactivated'], 'their own row, turned off');
    assert.equal((await signIn(() => [], down)).status, 500, 'not landed');
    assert.equal((await signIn(down, down)).status, 500, 'and not known');
    // Nothing matched: the row is made; a roster read that fails on the way is a 500, never a profile of none.
    let n = 0;
    G.clerkUser = { id: 'user_me', emailAddresses: [{ emailAddress: 'none@test.local', verification: { status: 'verified' } }] };
    try { assert.equal((await run(users, 'users', r, 'User', (op) => op.kind === 'select' && op.table === 'users' && ++n > 2, {})).status, 500); } finally { delete G.clerkUser; }
    assert.ok(n > 2);
    // Each of the provisioning's own reads, one at a time: the row by Clerk id, by email, the names, and the row a racing
    // request made when the insert gave way. None is taken for "no such row".
    const clerkUser = { emailAddresses: [{ emailAddress: 'none@test.local', verification: { status: 'verified' } }] };
    const provision = async (failAt, clerk = clerkUser) => { let k = 0; G.ops = []; G.rows = (op) => { if (op.kind !== 'select' || op.table !== 'users') return []; if (++k === failAt) down(); return []; }; const out = await ensureRosterRow({ clerkUserId: 'user_me', orgId: 'org_a', clerkUser: clerk }).then((v) => v, (e) => e.message); return [out, written(), k]; };
    assert.deepEqual(await provision(0), [null, 'insert users', 4], 'four reads, the insert having given way');
    for (const [k, wrote] of [[1, ''], [2, ''], [3, ''], [4, 'insert users']]) assert.deepEqual((await provision(k)).slice(0, 2), ['TEST lookup down', wrote], `read ${k}`);
    // Clerk unreadable: no row is made of nothing read.
    G.clerkUser = { then: (_, no) => no(new Error('Clerk down')) };
    try { assert.deepEqual((await provision(0, null)).slice(0, 2), [null, '']); } finally { delete G.clerkUser; }
});

test("a win chance that could not be worked out just now is said so — never last night's, explained and kept as the one that stands", async () => {
    const { rescoreDeals } = await fn('_dealScore');
    const ai = await load('ai-score');
    const deal = { ...DEAL, opportunityName: 'D', arr: '100', dealScore: { score: 62, status: 'Healthy' } };
    const rows = { opportunities: [deal], users: [ME], activities: [], settings: [{ orgId: 'org_a', extra: { aiScoringEnabled: true, anthropicApiKey: await ownKey('test') } }] };
    const env = { SETTINGS_ENCRYPTION_KEY: 'failed-reads' };
    const x = await run(ai, 'ai-score', { method: 'POST', body: { opportunityId: 'd1' }, env }, 'Admin', (op) => op.kind === 'select' && op.table === 'activities', rows);
    assert.ok(x.hits > 0);
    assert.deepEqual([x.status, x.body.code, x.wrote], [503, 'no_win_chance', ''], JSON.stringify(x.body));
    // A save that has landed still never fails for its score.
    G.rows = down;
    assert.deepEqual(await rescoreDeals('org_a', ['d1']), {});
    await assert.rejects(rescoreDeals('org_a', ['d1'], { orThrow: true }), /lookup down/);
});

test('a deal made by its own rep tells them nothing, by owner id; made for another it does; its maker unread stores nothing', async () => {
    const src = sourceOf('opportunities');
    const line = src.match(/await maybeEmail\(inserted, creatorId, 'opportunityCreated', \{/g) || [];
    assert.equal(line.length, 1);
    // Run (mailsOwner, state §0.304): a deal with no owner tells no one — by name it told the member it named (reversed by design).
    assert.deepEqual([mailsOwner({ salesRep: 'Me', ownerId: 'usr_me' }, 'usr_me'), mailsOwner({ salesRep: 'Other', ownerId: 'usr_o' }, 'usr_me'), mailsOwner({ salesRep: 'Other', ownerId: null }, null), mailsOwner({ salesRep: null, ownerId: null }, 'usr_me')], [false, true, false, false]);
    const deals = await load('opportunities');
    const x = await run(deals, 'opportunities', { method: 'POST', body: { id: 'd9', opportunityName: 'N', account: 'A', stage: 'Proposal', salesRep: 'Me Rep' } }, 'User', isCaller, { users: [{ ...ME, active: true }], accounts: [{ id: 'a1', orgId: 'org_a', name: 'A' }] });
    is500(x, 'the maker unread');
});

test("the app's profile load: asked once more after a failure, then said — never a silent 'no profile'; a turned-off member never asked again", async () => {
    const { readMyProfile } = await import(new URL('src/utils/myProfileLoad.js', ROOT).href);
    const answer = (status, body) => ({ ok: status < 400, status, json: async () => { if (body === undefined) throw new SyntaxError('<'); return body; } });
    const go = async (...answers) => { let asked = 0; const out = await readMyProfile(async () => { const a = answers[asked++]; if (a instanceof Error) throw a; return a; }).then((v) => v, (e) => e.message); return [out, asked]; };
    const user = { user: { id: 'usr_me' } };
    assert.deepEqual(await go(answer(200, user)), [user, 1]);
    assert.deepEqual(await go(answer(500, { error: 'Internal server error', requestId: 'r' }), answer(200, user)), [user, 2]);
    assert.deepEqual(await go(new TypeError('Failed to fetch'), answer(200, user)), [user, 2]);
    assert.deepEqual(await go(answer(500, { error: 'Internal server error', requestId: 'r' }), answer(500, { error: 'Internal server error', requestId: 'r2' })), ['Internal server error (ref r2)', 2]);
    assert.deepEqual(await go(answer(502), answer(502)), ['The server returned 502.', 2]);
    assert.deepEqual(await go(answer(200), answer(200, user)), [user, 2], 'a 200 that cannot be read is asked again');
    const off = answer(500, { error: 'x', code: 'deactivated' });
    assert.deepEqual(await go(off, off), ['x', 2], 'a refusal alone turns a member off');
    const { failureWords } = await import(new URL('src/utils/refusalWords.js', ROOT).href);
    const words = async (a) => failureWords(await readMyProfile(async () => { if (a instanceof Error) throw a; return a; }).catch((e) => e));
    assert.deepEqual([await words(answer(500, { error: 'Internal server error' })), await words(new TypeError('Failed to fetch'))], ['Internal server error', 'The server could not be reached.']);
    // Another load on screen by then: not asked again (it would ask for that org), nothing answered.
    let n = 0;
    assert.equal(await readMyProfile(async () => { n++; return answer(500, {}); }, () => false), null);
    assert.equal(n, 1);
    assert.deepEqual(await go(answer(403, { error: 'x', code: 'deactivated' })), [{ deactivated: true }, 1]);
    assert.deepEqual(await go(answer(403, { error: 'Not a member.' }), answer(403, { error: 'Not a member.' })), ['Not a member.', 2]);
    const app = readFileSync(new URL('src/App.jsx', ROOT), 'utf8').split('\r\n').join('\n');
    // Reversed in §0.296: no notice of its own — the load reports as a list's does, and the banner and what waits say it
    // (tests/list-loads.test.mjs RUNS it: its count, its org, its words).
    assert.ok(app.includes("return readMyProfile(() => dbFetch('/.netlify/functions/users?me=true'), meStill)\n            .then(data => {\n                if (!stillOrg(meOrgId)) return;\n"));
    const auth = async (a) => readMyProfile(async () => a).catch((e) => !!e.auth);
    assert.deepEqual([await auth(answer(401, {})), await auth(answer(403, { error: 'x' })), await auth(answer(500, {}))], [true, true, false], 'a refused sign-in is said as one');
});

test("the web form: an org that cannot be read is 'something went wrong', never a form turned off", async () => {
    const intake = await load('lead-intake');
    const ask1 = (fails) => run(intake, 'lead-intake', { method: 'GET', qs: { t: 'wf_failedreads0123456789abcdef' } }, null, fails, { settings: [] });
    const bad = await ask1((op) => op.table === 'settings');
    assert.equal(bad.status, 500);
    assert.match(String(bad.body), /Something went wrong/);
    assert.match(bad.type, /text\/html/);
    const post = await run(intake, 'lead-intake', { method: 'POST', qs: { t: 'wf_failedreads0123456789abcdef' }, headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'lastName=A' }, null, (op) => op.table === 'settings', { settings: [] });
    assert.deepEqual([post.status, /Something went wrong/.test(String(post.body)), /text\/html/.test(post.type)], [500, true, true], 'a submission too');
    const off = await ask1(null);
    assert.equal(off.status, 404);
    assert.match(String(off.body), /This form is not available/);
});
