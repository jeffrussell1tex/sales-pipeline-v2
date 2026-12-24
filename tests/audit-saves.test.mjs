// tests/audit-saves.test.mjs — the audit rows of the CRM's saves (state §0.416; the batch plan's step 68, the server half).
//
// Each save's row was the browser's: sent after the answer, lost with a closed tab, naming no field, and naming whatever the
// browser said. The server writes it now, beside the write, and says which fields changed. Here the words are run
// (_audit.mjs), and the endpoints on the gate engine's stand-in database (tests/gates/engine.mjs — nothing reaches a database or
// the network).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from './gates/engine.mjs';
import { settled } from './helpers/settled.mjs';
import { updateAudit, createAudit, bulkAudit } from '../netlify/functions/_audit.mjs';

const G = globalThis.__gates;
process.env.SETTINGS_ENCRYPTION_KEY = 'a'.repeat(64);
const { invalidateRoster, writeAudit, writeAudits } = await import('../netlify/functions/_lib.mjs');
const { streamAudit, sendTestEvent, invalidateAuditStream } = await import('../netlify/functions/_auditStream.mjs');
const { encrypt } = await import('../netlify/functions/crypto.mjs');

// ── the words ────────────────────────────────────────────────────────────────

const said = (kind, before, more, opts = {}) => updateAudit(kind, before, { ...before, ...more }, { keys: Object.keys(more), role: 'User', ...opts })?.detail ?? null;

test('AS1 a save says the fields it changed, never their values; a stage, a status and an owner from → to; what it named and did not change is not said', () => {
    const deal = { id: 'd1', opportunityName: 'Renewal', stage: 'Proposal', arr: '100', nextSteps: 'Call', salesRep: 'Ann', ownerId: 'u1', accountId: 'a1', account: 'Acme', contactIds: [] };
    assert.deepEqual(updateAudit('opportunity', deal, { ...deal, arr: '250', nextSteps: '555-0100' }, { keys: ['arr', 'nextSteps', 'stage'], role: 'User', userId: 'user_1' }), {
        action: 'opportunity.updated', entityType: 'opportunity', entityId: 'd1', entityName: 'Renewal', detail: 'Updated by Sales Rep: ARR, next steps', userId: 'user_1' });
    assert.equal(said('opportunity', deal, { stage: 'Closed Won', arr: '1' }), 'Updated by Sales Rep: stage Proposal → Closed Won · ARR');
    assert.equal(said('opportunity', deal, { ownerId: 'u2', salesRep: 'Bo' }), 'Updated by Sales Rep: owner Ann → Bo');
    assert.equal(said('opportunity', deal, { ownerId: null, salesRep: '' }), 'Updated by Sales Rep: owner Ann → none');
    assert.equal(said('opportunity', deal, { ownerId: 'u2' }), 'Updated by Sales Rep: owner', 'two members of one name: no "Ann → Ann"');
    assert.equal(said('opportunity', deal, { accountId: 'a2', account: 'Beta', contactIds: ['c1'], contacts: 'Jo' }), 'Updated by Sales Rep: account, contacts', 'two columns, one field');
    for (const none of [{}, { arr: '100' }, { arr: '100', contactIds: null, notes: '' }, { updatedAt: 'x', dealScore: 3, comments: [1], stageHistory: [1] }]) assert.equal(said('opportunity', deal, none), null, JSON.stringify(none));
    for (const k of ['orgId', 'createdAt', 'updatedAt', 'createdBy', 'comments', 'stageHistory', 'closeDateHistory', 'stageChangedDate', 'leadScoreFit', 'leadScoreEngagement', 'leadScoreBucket', 'scoreBreakdown', 'scoreUpdatedAt', 'aiScore', 'dealScore', 'firstTouchDate', 'convertedAt']) assert.equal(said('lead', { id: 'l' }, { [k]: 5 }), null, k);
    assert.equal(updateAudit('opportunity', deal, deal, { keys: ['<b>made up</b>', 'constructor'] }), null, 'a made-up key is no field');
    const week = (mon) => ({ id: 't', workingHours: { mon } });
    assert.equal(updateAudit('dispatch_technician', week({ on: true, start: '08:00', end: '17:00' }), week({ on: true, end: '17:00', start: '08:00' }), { keys: ['workingHours'] }), null, 'REGRESSION: the same hours in jsonb\'s own order said as a change (state §0.445)');
    assert.ok(updateAudit('dispatch_technician', week({ on: true, start: '08:00', end: '17:00' }), week({ on: true, end: '16:00', start: '08:00' }), { keys: ['workingHours'] }));
    assert.equal(said('opportunity', deal, { arr: '1', forecastedCloseDate: '2027-01-01' }, { skip: ['forecastedCloseDate'] }), 'Updated by Sales Rep: ARR', 'a row of its own tells it');
    assert.equal(said('account', { id: 'a', name: 'Acme' }, { parentAccountId: 'p', accountTier: 'site', verticalMarket: 'Retail', accountOwner: 'Bo' }, { role: 'Admin', more: ['2 deals moved up', null] }),
        'Updated by Admin: owner none → Bo · parent account, level, vertical market · 2 deals moved up');
    assert.equal(updateAudit('account', { id: 'a', name: 'A' }, { id: 'a', name: 'A' }, { more: [null] }), null);
    assert.equal(said('contact', { id: 'c', firstName: 'Jo' }, { accountId: 'a', company: 'Acme' }), 'Updated by Sales Rep: company');
    assert.equal(said('lead', { id: 'l', status: 'New' }, { status: 'Working', estimatedARR: '5' }), 'Updated by Sales Rep: status New → Working · estimated ARR');
    const task = { id: 't', title: 'Call', status: 'Open', completed: false, completedDate: null };
    assert.equal(said('task', task, { status: 'Completed', completed: true, completedDate: '2026-12-22' }), 'Updated by Sales Rep: status Open → Completed');
    assert.equal(said('task', task, { completedDate: '2026-12-22' }), 'Updated by Sales Rep: completed date', 'a day moved alone is said');
    assert.equal(said('lead', { id: 'l', status: 'x'.repeat(200) }, { status: 'New' }), `Updated by Sales Rep: status ${'x'.repeat(60)} → New`, 'a value is cut');
});

test('AS2 a new record is told apart by what stands beside its name; one put back says so; an import is one row, naming the columns it filled', () => {
    assert.equal(createAudit('opportunity', { id: 'd', opportunityName: 'R', account: 'Acme', stage: 'Lead' }, { role: 'Manager' }).detail, 'Created by Manager: Acme · Lead');
    assert.deepEqual(createAudit('contact', { id: 'c', firstName: 'Jo', lastName: 'Lee' }, { userId: 'u' }), { action: 'contact.created', entityType: 'contact', entityId: 'c', entityName: 'Jo Lee', detail: 'Created by Sales Rep', userId: 'u' });
    const back = createAudit('task', { id: 't', title: 'Call', type: 'Call' }, { restored: true, role: 'Admin' });
    assert.deepEqual([back.action, back.detail], ['task.restored', 'Put back by Admin (Undo of a delete)']);
    assert.deepEqual(bulkAudit('account', { created: 3, asked: 4, role: 'Admin', userId: 'u' }), { action: 'account.created_bulk', entityType: 'account', entityId: 'BATCH', entityName: '3 of 4 rows', detail: 'Created by Admin in one import: 3 of 4 rows', userId: 'u' });
    assert.equal(bulkAudit('contact', { updated: 2, asked: 2, keys: ['id', 'phone', 'city', 'phone', 'accountId'], role: 'Admin' }).detail, 'Updated by Admin in one import: 2 of 2 rows · filled phone, city, company');
    assert.equal(bulkAudit('contact', { created: 0, updated: 0, asked: 2, keys: ['phone'] }), null, 'nothing landed');
    assert.equal(bulkAudit('opportunity', { updated: 2, asked: 2, keys: ['id', 'stage'], skip: ['stage'] }), null, 'only columns with rows of their own');
});

// ── the endpoints ────────────────────────────────────────────────────────────

const ME = { id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Jo Admin', email: 'jo@acme.com', role: 'Admin', active: true };
// What an update leaves of a row, but for a column its own SQL works out.
const plain = (op) => Object.fromEntries(Object.entries(op.given).filter(([, v]) => !v?.queryChunks));
const LIVE = { accounts: ['a1', 'a2'], contacts: ['c1'], opportunities: ['d1'] };
// One request; the row its table holds, what each statement answered, the audit rows written and the statements' order.
const ask = async (f, method, body, { stored = null, role = 'Admin', qs = {}, over = null } = {}) => {
    invalidateRoster(); invalidateAuditStream();
    let now = stored;
    Object.assign(G, { ops: [], sql: true, execute: null, auth: { userId: 'user_me', orgId: 'org_a', userRole: role, managedReps: [], error: null },
        rows: (op) => {
            const own = over?.(op);
            if (own) return own;
            if (op.table === 'users') return [{ ...ME, role }];
            if (op.table === 'audit_log') return op.kind === 'insert' ? [].concat(op.given) : [];
            if (op.table === f) return op.kind === 'insert' ? [].concat(op.given).map((r) => (now = { ...now, ...r })) : op.kind === 'update' ? [now = { ...now, ...plain(op) }] : op.kind === 'delete' ? (now ? [now] : []) : now ? [now] : [];
            if (LIVE[op.table] && op.kind === 'select') return LIVE[op.table].filter((id) => op.sql().params.includes(id)).map((id) => ({ id, orgId: 'org_a', name: id, mergeArchived: false }));
            return [];
        } });
    const r = await (await load(f))({ httpMethod: method, headers: {}, queryStringParameters: qs, body: body === undefined ? null : JSON.stringify(body) }, {});
    const inserts = G.ops.filter((o) => o.kind === 'insert' && o.table === 'audit_log');
    return { status: r.statusCode, body: JSON.parse(r.body), ops: G.ops, inserts, rows: inserts.flatMap((o) => o.given).map((a) => [a.action, a.entityName, a.detail]), audits: inserts.flatMap((o) => o.given) };
};
const ok = (r) => { assert.ok(r.status < 300, JSON.stringify(r.body)); return r; };
const at = (r, pick) => r.ops.findIndex(pick);

const DEAL = { id: 'd1', orgId: 'org_a', opportunityName: 'Renewal', account: 'a1', accountId: 'a1', stage: 'Proposal', pipelineId: 'default', arr: '100', probability: 50, forecastedCloseDate: '2027-01-10', salesRep: 'Jo Admin', ownerId: 'usr_me', contactIds: [], contacts: null, comments: [], stageHistory: [], closeDateHistory: [] };
const ACC = { id: 'a1', orgId: 'org_a', name: 'Acme', accountTier: 'account', parentAccountId: null, phone: null, accountOwner: 'Jo Admin', ownerId: 'usr_me' };
const CON = { id: 'c1', orgId: 'org_a', firstName: 'Ann', lastName: 'Lee', phone: null, company: 'a1', accountId: 'a1', assignedRep: 'Jo Admin', ownerId: 'usr_me' };
const LEAD = { id: 'l1', orgId: 'org_a', firstName: 'Tia', lastName: 'Moss', company: 'Acme', status: 'New', score: 50, assignedTo: 'Jo Admin', ownerId: 'usr_me' };
const TASK = { id: 't1', orgId: 'org_a', title: 'Call', type: 'Call', dueDate: '2026-12-20', status: 'Open', completed: false, completedDate: null, assignedTo: 'Jo Admin', ownerId: 'usr_me' };
const ACT = { id: 'v1', orgId: 'org_a', type: 'Call', date: '2026-12-20', notes: 'Hi', author: 'Jo Admin', ownerId: 'usr_me', opportunityId: null };

test('AS3 each record\'s save writes one row, by the member\'s name, saying what changed; one that changed nothing writes none', async () => {
    for (const [f, stored, body, action, name, detail] of [
        ['opportunities', DEAL, { arr: 250 }, 'opportunity.updated', 'Renewal', 'Updated by Admin: ARR'],
        ['accounts', ACC, { phone: '555' }, 'account.updated', 'Acme', 'Updated by Admin: phone'],
        ['contacts', CON, { phone: '555' }, 'contact.updated', 'Ann Lee', 'Updated by Admin: phone'],
        ['leads', LEAD, { status: 'Working' }, 'lead.updated', 'Tia Moss', 'Updated by Admin: status New → Working'],
        ['tasks', TASK, { title: 'Call Ann' }, 'task.updated', 'Call Ann', 'Updated by Admin: title'],
        ['activities', ACT, { notes: 'Bye' }, 'activity.updated', null, 'Updated by Admin: notes'],
    ]) {
        const r = ok(await ask(f, 'PUT', { id: stored.id, ...body }, { stored }));
        assert.equal(r.audits.length, 1, `${f}: ${JSON.stringify(r.rows)}`);
        assert.deepEqual([r.audits[0].action, r.audits[0].detail, r.audits[0].entityId, r.audits[0].orgId, r.audits[0].userId, r.audits[0].userName], [action, detail, stored.id, 'org_a', 'user_me', 'Jo Admin']);
        if (name) assert.equal(r.audits[0].entityName, name);
        const [key] = Object.keys(body);
        const same = ok(await ask(f, 'PUT', { id: stored.id, [key]: stored[key] ?? null }, { stored }));
        assert.deepEqual(same.rows, [], `${f}: a save that changed nothing is said as one that did`);
    }
});

test('AS4 each new record writes one row; an activity logged writes none — it is itself the record; each put back by an Undo says so', async () => {
    for (const [f, body, action, detail] of [
        ['opportunities', { id: 'n1', opportunityName: 'New', account: 'a1', accountId: 'a1', stage: 'Proposal' }, 'opportunity.created', 'Created by Admin: a1 · Proposal'],
        ['accounts', { id: 'n1', name: 'Lane Co', industry: 'Retail' }, 'account.created', 'Created by Admin: Retail'],
        ['contacts', { id: 'n1', firstName: 'Bo', lastName: 'Ray' }, 'contact.created', 'Created by Admin'],
        ['leads', { id: 'n1', firstName: 'Bo', lastName: 'Ray', company: 'Acme', source: 'Web' }, 'lead.created', 'Created by Admin: Acme · Web'],
        ['tasks', { id: 'n1', title: 'Call', type: 'Call' }, 'task.created', 'Created by Admin: Call'],
    ]) assert.deepEqual(ok(await ask(f, 'POST', body)).audits.map((a) => [a.action, a.detail, a.entityId, a.userName]), [[action, detail, 'n1', 'Jo Admin']], f);
    assert.deepEqual(ok(await ask('activities', 'POST', { id: 'n1', type: 'Call', date: '2026-12-20', notes: 'Hi' })).rows, []);
    for (const [f, body, kind] of [['tasks', { id: 'n1', title: 'Call' }, 'task'], ['activities', { id: 'n1', type: 'Call', date: '2026-12-20' }, 'activity'], ['contacts', { id: 'n1', firstName: 'Bo' }, 'contact'], ['accounts', { id: 'n1', name: 'Lane Co' }, 'account']]) {
        assert.deepEqual(ok(await ask(f, 'POST', { ...body, restore: true })).audits.map((a) => [a.action, a.detail]), [[`${kind}.restored`, 'Put back by Admin (Undo of a delete)']], f);
    }
    assert.deepEqual(ok(await ask('accounts', 'POST', { id: 'n1', name: 'Lane Co', restore: true }, { role: 'Manager' })).audits.map((a) => a.action), ['account.created'], 'an account is put back by an Admin alone');
});

// The deal as its write stores it: what the statement was given, and the close-date move its SQL appends, by the time the write names.
const moving = (stored) => (op) => {
    if (op.table !== 'opportunities' || op.kind !== 'update') return null;
    const row = plain(op);
    const at = op.sql().params.find((p) => typeof p === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(p) && op.sql().text.includes('jsonb_build_object'));
    return [{ ...stored, ...row, closeDateHistory: [{ prevDate: stored.forecastedCloseDate, date: row.forecastedCloseDate, timestamp: at }] }];
};
test('AS5 a deal\'s save writes its rows together, one insert — the close date\'s own, and the other fields — before its rules run', async () => {
    const r = ok(await ask('opportunities', 'PUT', { id: 'd1', arr: 250, forecastedCloseDate: '2027-02-10' }, { stored: DEAL, over: moving(DEAL) }));
    assert.equal(r.inserts.length, 1, 'REGRESSION: a save that writes its rows one after another can outlast the function');
    assert.deepEqual(r.audits.map((a) => a.action), ['opportunity.close_date_moved', 'opportunity.updated']);
    assert.equal(r.audits[1].detail, 'Updated by Admin: ARR', 'the date its own row tells is not said twice');
    const won = ok(await ask('opportunities', 'PUT', { id: 'd1', stage: 'Closed Won' }, { stored: DEAL }));
    const row = at(won, (o) => o.table === 'audit_log'), rules = at(won, (o) => o.table === 'automations');
    assert.ok(row >= 0 && rules > row, 'REGRESSION: rules that run out of time lose the row');
    const lead = ok(await ask('leads', 'PUT', { id: 'l1', status: 'Converted' }, { stored: LEAD }));
    assert.ok(at(lead, (o) => o.table === 'audit_log') >= 0 && at(lead, (o) => o.table === 'automations') > at(lead, (o) => o.table === 'audit_log'));
    const task = ok(await ask('tasks', 'PUT', { id: 't1', status: 'Completed', completed: true, completedDate: '2026-12-22' }, { stored: TASK }));
    assert.deepEqual(task.rows, [['task.updated', 'Call', 'Updated by Admin: status Open → Completed']]);
    assert.ok(at(task, (o) => o.table === 'automations') > at(task, (o) => o.table === 'audit_log'));
});

test('AS5d a stage the save named as it was stored, moved by another since the read, is not said as this save\'s', async () => {
    const theirs = (op) => op.table === 'opportunities' && op.kind !== 'select' && [{ ...DEAL, stage: 'Negotiation/Review', arr: '250' }];
    const r = ok(await ask('opportunities', 'PUT', { id: 'd1', stage: 'Proposal', arr: 250 }, { stored: DEAL, over: theirs }));
    assert.deepEqual(r.audits.map((a) => a.detail), ['Updated by Admin: ARR'], 'REGRESSION: another member\'s move under this member\'s name');
    const own = ok(await ask('opportunities', 'PUT', { id: 'd1', stage: 'Negotiation/Review', arr: 250 }, { stored: DEAL }));
    assert.equal(own.audits[0].detail, 'Updated by Admin: stage Proposal → Negotiation/Review · ARR');
});

test('AS5b an import is one insert: a deal Overwrite\'s moves beside what it filled; a column its body made up is never said', async () => {
    const r = ok(await ask('opportunities', 'PUT', [{ id: 'd1', nextSteps: 'x', '<b>made up</b>': 1, stage: 'Closed Won', forecastedCloseDate: '2027-03-01' }], { stored: DEAL }));
    assert.equal(r.inserts.length, 1);
    assert.deepEqual(r.audits.map((a) => a.action), ['opportunity.close_dates_moved_bulk', 'opportunity.updated_bulk', 'opportunity.stage_changed_bulk']);
    assert.equal(r.audits[1].detail, 'Updated by Admin in one import: 1 of 1 rows · filled next steps');
    assert.ok(r.audits.every((a) => a.userId === 'user_me' && a.userName === 'Jo Admin'));
    for (const [f, stored] of [['accounts', ACC], ['contacts', CON]]) {
        const put = ok(await ask(f, 'PUT', [{ id: stored.id, phone: '5', '<b>made up</b>': 1 }], { stored }));
        assert.deepEqual(put.audits.map((a) => [a.entityId, a.detail]), [['BATCH', 'Updated by Admin in one import: 1 of 1 rows · filled phone']], f);
    }
    for (const [f, body] of [['opportunities', { opportunityName: 'A', account: 'a1', stage: 'Proposal' }], ['accounts', { name: 'Zed' }], ['contacts', { firstName: 'Zed' }], ['leads', { firstName: 'Zed' }]]) {
        const made = ok(await ask(f, 'POST', [{ id: 'n1', ...body }]));
        assert.deepEqual(made.audits.map((a) => [a.action.split('.')[1], a.detail]), [['created_bulk', 'Created by Admin in one import: 1 of 1 rows']], f);
    }
});

test('AS5e an import\'s row counts the rows that landed, not the rows sent; none landed, none said', async () => {
    for (const [f, a, b] of [['opportunities', { opportunityName: 'A', account: 'a1', stage: 'Proposal' }, {}], ['accounts', { name: 'Zed' }, { name: 'Yan' }], ['contacts', { firstName: 'Zed' }, {}], ['leads', { firstName: 'Zed' }, {}]]) {
        const landing = (ids) => ask(f, 'POST', [{ id: 'n1', ...a }, { id: 'n2', ...a, ...b }], { over: (op) => op.kind === 'insert' && op.table === f && [].concat(op.given).filter((r) => ids.includes(r.id)) });
        assert.deepEqual((await landing(['n1'])).audits.map((x) => x.detail), ['Created by Admin in one import: 1 of 2 rows'], f);
        assert.deepEqual((await landing([])).rows, [], f);
    }
    for (const [f, stored, body] of [['opportunities', DEAL, { nextSteps: 'x' }], ['accounts', ACC, { phone: '5' }], ['contacts', CON, { phone: '5' }]]) {
        const put = ok(await ask(f, 'PUT', [{ id: stored.id, ...body }, { id: 'gone', ...body }], { stored, over: (op) => op.kind === 'insert' && op.table === f && [].concat(op.given).filter((r) => r.id === stored.id) }));
        assert.match(put.audits[0].detail, /^Updated by Admin in one import: 1 of 2 rows · filled /, f);
    }
    assert.match(ok(await ask('accounts', 'PUT', [{ id: 'a1', name: 'Acme', phone: '5' }], { stored: ACC })).audits[0].detail, /filled phone$/, 'an Overwrite writes no name');
    // A pipeline move's own row says it; a column named as it was held is not one the file filled.
    const pipelines = [{ id: 'default', name: 'Main' }, { id: 'p2', name: 'Two' }];
    const piped = ok(await ask('opportunities', 'PUT', [{ id: 'd1', pipelineId: 'p2', nextSteps: 'x' }], { stored: DEAL, over: (op) => op.table === 'settings' && [{ orgId: 'org_a', pipelines, extra: { pipelines } }] }));
    assert.deepEqual(piped.audits.map((x) => x.detail), ['Moved 1 of 1 deal to another pipeline', 'Updated by Admin in one import: 1 of 1 rows · filled next steps']);
});

test('AS5f the row is written before what can outlast the save: a new record\'s rules, a deal\'s mail, an import\'s Slack post', async () => {
    const logged = (r, pick, what) => { const row = at(r, (o) => o.kind === 'insert' && o.table === 'audit_log'); assert.ok(row >= 0 && at(r, pick) > row, what); };
    logged(ok(await ask('leads', 'POST', { id: 'n1', firstName: 'Bo' })), (o) => o.table === 'automations', 'a lead');
    logged(ok(await ask('tasks', 'POST', { id: 'n1', title: 'Call', status: 'Completed', completed: true })), (o) => o.table === 'automations', 'a task that lands done');
    const bo = { ...ME, id: 'usr_bo', clerkUserId: 'user_bo', name: 'Bo', email: 'bo@acme.com' };
    const mailed = ok(await ask('opportunities', 'PUT', { id: 'd1', arr: 5 }, { stored: { ...DEAL, ownerId: 'usr_bo', salesRep: 'Bo' }, over: (op) => op.table === 'users' && op.kind === 'select' && op.sql().params.includes('usr_bo') && [bo] }));
    const row = at(mailed, (o) => o.table === 'audit_log'), owner = mailed.ops.findLastIndex((o) => o.table === 'users' && o.kind === 'select' && o.sql().params.includes('usr_bo'));
    assert.ok(row >= 0 && owner > row, 'the deal\'s mail');
    const slack = { slackConfig: { webhookUrl: 'https://hooks.slack.com/services/T00000000/B00000000/' + 'X'.repeat(24) } };
    logged(ok(await ask('opportunities', 'PUT', [{ id: 'd1', stage: 'Closed Won' }], { stored: DEAL, over: (op) => op.table === 'settings' && [{ orgId: 'org_a', extra: slack }] })), (o) => o.kind === 'fetch', 'the import\'s post');
});

test('AS5g a move says how many accounts under it changed level and how many deals moved up — counts, whoever may read them; a close quarter goes with its date', async () => {
    const moved = (units, deals) => { let first = true; return (op) => {
        if (op.table === 'accounts' && op.kind === 'select' && op.fields && 'parentAccountId' in op.fields) return [{ id: 'a2', name: 'Top', accountTier: 'account', parentAccountId: null, mergeArchived: false }, ACC, ...units];
        if (op.table === 'accounts' && op.kind === 'update') return 'parentAccountId' in op.given ? null : [];   // the save's own, else a tier's
        if (op.table === 'opportunities' && op.kind === 'update') { const out = first ? deals : []; first = false; return out; }
        return null;
    }; };
    const unit = (id) => ({ id, name: id, accountTier: 'business_unit', parentAccountId: 'a1', ownerId: 'usr_bo', mergeArchived: false });
    const lift = (id) => ({ id, accountId: 'a1', account: 'Acme', site: id, ownerId: 'usr_bo' });
    const go = (units, deals) => ask('accounts', 'PUT', { id: 'a1', parentAccountId: 'a2', accountTier: 'business_unit' }, { stored: ACC, role: 'User', over: moved(units, deals) });
    const one = ok(await go([unit('a3')], [lift('d1'), lift('d2')]));
    assert.equal(one.audits[0].detail, 'Updated by Sales Rep: parent account, level · 1 account under it changed level · 2 deals moved up');
    const two = ok(await go([unit('a3'), unit('a4')], [lift('d1')]));
    assert.equal(two.audits[0].detail, 'Updated by Sales Rep: parent account, level · 2 accounts under it changed level · 1 deal moved up');
    const held = { ...DEAL, closeQuarter: 'Q1 2027' };
    const dated = ok(await ask('opportunities', 'PUT', { id: 'd1', forecastedCloseDate: '2027-04-10', closeQuarter: 'Q2 2027' }, { stored: held, over: moving(held) }));
    assert.deepEqual(dated.audits.map((a) => a.action), ['opportunity.close_date_moved']);
});

test('AS5c a deal made from a lead: its row starts before the lead\'s rules, and a slow audit destination does not hold the lead', async () => {
    const r = ok(await ask('opportunities', 'POST', { id: 'n1', opportunityName: 'A', account: 'a1', accountId: 'a1', stage: 'Proposal', fromLeadId: 'l1' }, { over: (op) => (op.table === 'leads' ? [{ ...LEAD }] : null) }));
    assert.equal(r.audits[0].action, 'opportunity.created');
    assert.ok(at(r, (o) => o.table === 'automations') > at(r, (o) => o.table === 'audit_log'));
    assert.ok(at(r, (o) => o.kind === 'select' && o.table === 'leads') < at(r, (o) => o.table === 'audit_log'), 'REGRESSION: the lead waits for the log');
    assert.ok(/await marking;\n\s*await logged;/.test(readFileSync(new URL('../netlify/functions/opportunities.mjs', import.meta.url), 'utf8').replace(/\r/g, '')), 'REGRESSION: the row left behind when the save answers (guide §18b182)');
});

test('AS6 a deal\'s note taken off and its contacts changed are said, never the words; a note added is not', async () => {
    const note = { id: 'n1', text: 'secret words', author: 'Jo Admin', authorId: 'usr_me', timestamp: '2026-12-01T00:00:00Z' };
    const off = await ask('opportunities', 'PUT', { id: 'd1', note: { op: 'delete', id: 'n1' } }, { stored: { ...DEAL, comments: [note] } });
    ok(off);
    assert.deepEqual(off.rows, [['opportunity.updated', 'Renewal', 'Updated by Admin: team note deleted']]);
    assert.deepEqual(ok(await ask('opportunities', 'PUT', { id: 'd1', note: { op: 'add', text: 'Hello' } }, { stored: DEAL })).rows, []);
    const people = ok(await ask('opportunities', 'PUT', { id: 'd1', people: { op: 'add', contactIds: ['c1'] } }, { stored: DEAL, over: (op) => (op.table === 'contacts' && op.kind === 'select' ? [{ ...CON }] : null) }));
    assert.deepEqual(people.rows, [['opportunity.updated', 'Renewal', 'Updated by Admin: contacts']]);
});

test('AS7 a delete says the role as people read it', async () => {
    for (const [f, stored] of [['tasks', TASK], ['activities', ACT], ['contacts', CON]]) {
        const r = ok(await ask(f, 'DELETE', undefined, { stored, role: 'User', qs: { id: stored.id } }));
        assert.equal(r.audits.length, 1);
        assert.match(r.audits[0].detail, /by Sales Rep/, f);
    }
});

test('AS8 a caller whose name cannot be read has their save recorded all the same, by id; a write that fails never throws; none due writes none', async () => {
    invalidateRoster(); invalidateAuditStream();
    Object.assign(G, { ops: [], rows: (op) => { if (op.table === 'users') throw new Error('down'); return op.kind === 'insert' ? [].concat(op.given) : []; } });
    await writeAudits('org_a', 'user_me', [null, { action: 'a', entityType: 't', entityId: '1' }, { action: 'b', entityType: 't', entityId: '2' }]);
    const [one, ...more] = G.ops.filter((o) => o.kind === 'insert');
    assert.deepEqual([more.length, one.given.map((r) => [r.action, r.userId, r.userName, r.orgId])], [0, [['a', 'user_me', null, 'org_a'], ['b', 'user_me', null, 'org_a']]]);
    G.ops = [];
    await writeAudits('org_a', 'user_me', [null, null]);
    assert.deepEqual(G.ops, []);
    await writeAudit('org_a', { action: 'a', entityType: 't', entityId: '1', userId: 'user_me', userName: null });
    assert.ok(!G.ops.some((o) => o.table === 'users'), 'a name handed in is the answer, none too');
    // A failed statement's message lists what it was writing: the log line says its code alone.
    G.rows = () => { throw Object.assign(new Error('Failed query: insert into audit_log … params: ann@private.example'), { cause: { code: '57014' } }); };
    const warned = [], was = console.warn;
    console.warn = (...a) => warned.push(a.join(' '));
    try {
        await writeAudits('org_a', 'user_me', [{ action: 'a', entityType: 't', entityId: '1' }]);
        await writeAudit('org_a', { action: 'a', entityType: 't', entityId: '1', userName: null });
    } finally { console.warn = was; }
    assert.deepEqual(warned.filter((w) => w.startsWith('writeAudit')).map((w) => w.split(' at ')[0]), ['writeAudits error: Error 57014', 'writeAudit error: Error 57014']);
    assert.ok(!warned.join().includes('ann@private.example'), 'REGRESSION: a person\'s address in the function log');
});

// ── what a screen may still send: Dispatch's own entries ─────────────────────

test('AS9 a Dispatch entry is about a job or a technician of this org, named from its row; the id, the actor and the time are the server\'s; its words are one line, a cut shown', async () => {
    const JOB = { id: 'j1', orgId: 'org_a', jobNumber: 'J-7', title: 'Boiler' };
    const send = (body, over) => ask('audit-log', 'POST', { id: 'mine', userName: 'Someone Else', timestamp: '2001-01-01', entityName: 'Fake', ...body }, {
        over: (op) => over?.(op) || (op.table === 'settings' ? [{ orgId: 'org_a', extra: { dispatchEnabled: true } }] : op.table === 'dispatch_jobs' ? (op.sql().params.includes('j1') ? [JOB] : []) : op.table === 'dispatch_technicians' ? [{ id: 'k1', firstName: 'Tia', lastName: 'Moss' }] : null) });
    const r = await send({ action: 'dispatch.reschedule', entityType: 'dispatch_job', entityId: 'j1', detail: 'Moved\n\nto  Monday' });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const [a] = r.audits;
    assert.deepEqual([a.entityId, a.entityName, a.detail, a.userId, a.userName, a.orgId], ['j1', 'J-7 · Boiler', 'Moved to Monday', 'user_me', 'Jo Admin', 'org_a']);
    assert.match(a.id, /^audit_[0-9a-f-]{36}$/);
    assert.ok(new Date(a.timestamp).getFullYear() > 2020);
    const read = r.ops.find((o) => o.table === 'dispatch_jobs').sql();
    assert.ok(/"id" = \$\d+ and "dispatch_jobs"\."org_id" = \$\d+/.test(read.text) && read.params.includes('org_a'), read.text);
    const none = await send({ action: 'dispatch.reschedule', entityType: 'dispatch_job', entityId: 'theirs' });
    assert.deepEqual([none.status, none.audits.length, none.body.error], [404, 0, 'That record was not found, so nothing was recorded.']);
    assert.equal((await send({ action: 'dispatch.timeoff.unassign', entityType: 'dispatch_technician', entityId: 'k1' })).audits[0].entityName, 'Tia Moss');
    const many = await send({ action: 'dispatch.schedule.bulk', entityType: 'dispatch_job', entityId: 'bulk', detail: 'Mass-scheduled 4 jobs' });
    assert.deepEqual([many.audits[0].entityId, many.audits[0].entityName, many.audits[0].detail], ['BATCH', 'Mass schedule', 'Mass-scheduled 4 jobs']);
    const long = (await send({ action: 'dispatch.reschedule', entityType: 'dispatch_job', entityId: 'j1', detail: 'é'.repeat(5000) })).audits[0].detail;
    assert.deepEqual([[...long].length, long.endsWith('é…')], [2000, true]);
    assert.equal((await send({ action: 'dispatch.reschedule', entityType: 'dispatch_job', entityId: 'j1', detail: { a: 1 } })).audits[0].detail, null);
    assert.equal((await send({ action: 'update', entityType: 'account', entityId: 'a1' })).status, 403);
});

// ── a destination's own pause ────────────────────────────────────────────────

const destOf = (more = {}) => ({ id: 'asd_1', orgId: 'org_a', name: 'SIEM', url: 'https://in.example.com/v1?k=SECRET', fmt: 'JSON', secret: encrypt('ast_' + 'a'.repeat(48)), paused: false, failures: 9, deliveredCount: 0, ...more });
const stream = async (dests, answers, crossed = [{ id: 'asd_1' }], opts = undefined) => {
    invalidateAuditStream();
    const posts = [];
    Object.assign(G, { ops: [], sql: true, rows: (op) => (op.table === 'audit_stream_destinations' ? (op.kind === 'select' ? dests : crossed) : op.kind === 'insert' ? [].concat(op.given) : []),
        outbound: (u, init) => { posts.push([u.host, JSON.parse(init.body).action]); return answers(u); } });
    try { await settled(streamAudit('org_a', { id: 'x', orgId: 'org_a', action: 'account.updated', entityType: 'account', entityId: 'a1', timestamp: new Date() }, opts)); } finally { G.outbound = null; }
    return { posts, rows: G.ops.filter((o) => o.kind === 'insert').map((o) => o.given), updates: G.ops.filter((o) => o.kind === 'update').map((o) => o.sql()) };
};

test('AS10 the tenth failure in a row pauses a destination and says so, once: the host and why, never the address; sent on to the org\'s others', async () => {
    const other = destOf({ id: 'asd_2', url: 'https://ok.example.com/x', failures: 0 });
    // The list is read as it stood before the pause: the paused one is left out all the same.
    const r = await stream([destOf(), other], (u) => ({ outcome: 'answered', status: u.host === 'in.example.com' ? 500 : 200 }));
    assert.equal(r.rows.length, 1);
    const [row] = r.rows;
    assert.deepEqual([row.action, row.entityType, row.entityId, row.entityName, row.orgId, row.userId], ['audit_stream.paused', 'audit_stream', 'asd_1', 'SIEM', 'org_a', null]);
    assert.match(row.detail, /^in\.example\.com · Paused after 10 consecutive failures/);
    assert.ok(!JSON.stringify(row).includes('SECRET'), 'the address can hold a key');
    assert.deepEqual(r.posts.filter(([, action]) => action === 'audit_stream.paused'), [['ok.example.com', 'audit_stream.paused']], 'REGRESSION: a pause posted to the destination it paused');
    assert.ok(r.updates.some((q) => /"paused" = \$\d+\)? returning/.test(q.text.replace(/\s+/g, ' ')) && q.params.at(-1) === false), 'only over one not paused yet');
    assert.deepEqual((await stream([destOf()], () => ({ outcome: 'answered', status: 500 }), [])).rows, [], 'REGRESSION: two deliveries that both count the tenth failure say two pauses');
    assert.deepEqual((await stream([destOf({ failures: 3 })], () => ({ outcome: 'answered', status: 500 }))).rows, [], 'not paused: nothing to say');
    const late = await stream([destOf(), other], (u) => ({ outcome: 'answered', status: u.host === 'in.example.com' ? 500 : 200 }), undefined, { started: Date.now() - 12000 });
    assert.equal(late.rows.length, 1);
    assert.ok(!late.posts.some(([, action]) => action === 'audit_stream.paused'), 'the save\'s time is up: the pause is kept in the log, not sent on');
});

test('AS10b a failing test event of a destination paused already is recorded, and says no second pause', async () => {
    const updates = [], inserts = [];
    invalidateAuditStream();
    Object.assign(G, { ops: [], sql: true, outbound: () => ({ outcome: 'answered', status: 401 }), rows: (op) => {
        if (op.kind === 'update') { updates.push([op.given, op.sql().text]); return [{ id: 'asd_1' }]; }
        if (op.kind === 'insert') { inserts.push(op); return [].concat(op.given); }
        return [];
    } });
    try {
        const t = await settled(sendTestEvent('org_a', destOf({ paused: true, failures: 10, lastError: 'Paused after 10 consecutive failures — last: The endpoint answered 500' })));
        assert.equal(t.ok, false);
    } finally { G.outbound = null; }
    assert.equal(updates.length, 1);
    assert.equal(updates[0][0].lastStatus, 401);
    assert.match(updates[0][0].lastError, /401/);
    assert.ok(!/"paused" = \$\d+\)? *(returning|$)/.test(updates[0][1].split('where')[1].replace(/\s+/g, ' ')), 'REGRESSION: held to one not paused, the test\'s ending is lost');
    assert.deepEqual(inserts, []);
});

test('AS11 a failed read or write of a destination logs its code alone — a statement\'s message lists the address', async () => {
    const warned = [];
    const was = console.warn;
    console.warn = (...a) => warned.push(a.join(' '));
    try {
        invalidateAuditStream();
        Object.assign(G, { ops: [], outbound: () => ({ outcome: 'answered', status: 200 }), rows: (op) => { if (op.kind === 'update') throw Object.assign(new Error('Failed query: update … params: https://in.example.com/v1?k=SECRET'), { cause: { code: '57014' } }); return [destOf()]; } });
        await settled(streamAudit('org_a', { id: 'x', orgId: 'org_a', action: 'a', entityType: 't', entityId: '1', timestamp: new Date() }));
        assert.deepEqual(warned.map((w) => w.split(' at ')[0]), ['audit-stream: could not record delivery state: Error 57014']);
        assert.ok(!warned.join().includes('SECRET'));
        warned.length = 0; invalidateAuditStream();
        Object.assign(G, { ops: [], outbound: () => ({ outcome: 'answered', status: 500 }), rows: (op) => { if (op.kind === 'insert') throw Object.assign(new Error('Failed query SECRET'), { cause: { code: '57014' } }); return op.kind === 'update' ? [{ id: 'asd_1' }] : [destOf()]; } });
        await settled(streamAudit('org_a', { id: 'x', orgId: 'org_a', action: 'a', entityType: 't', entityId: '1', timestamp: new Date() }));
        assert.deepEqual(warned.map((w) => w.split(' at ')[0]), ['audit-stream: the pause was not recorded: Error 57014']);
        assert.ok(!warned.join().includes('SECRET'));
    } finally { console.warn = was; G.outbound = null; }
});
