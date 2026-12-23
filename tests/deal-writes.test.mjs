// tests/deal-writes.test.mjs — what an import's Overwrite leaves as stored, the stage list a write was judged by, and the
// deals scored again after four other writes (state §0.376; batch plan step 40; guide §18b190). The races themselves run on
// the real database: tests/integration/deal-writes.itest.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from './gates/engine.mjs';
import { applyStageChanges } from '../netlify/functions/_stage.mjs';
import { bulkInsert, bulkUpsert } from '../netlify/functions/_bulk.mjs';
import { accountOfDeal } from '../src/utils/pickLink.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const LIST = [{ name: 'Lead in', weight: 10 }, { name: 'Bid sent', weight: 70 }, { name: 'Closed Won', weight: 100 }, { name: 'Closed Lost', weight: 0 }];
const G = globalThis.__gates;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');

// ── An import's Overwrite ────────────────────────────────────────────────────────────────────────────────────────────

const PRIORS = new Map([
    ['a', { id: 'a', stage: 'Lead in', probability: 10, account: 'Acme', accountId: 'acc_1', stageChangedDate: '2026-11-01' }],
    ['b', { id: 'b', stage: 'Lead in', probability: 55, account: 'Beta', accountId: 'acc_2', stageChangedDate: '2026-11-02' }],
    ['c', { id: 'c', stage: 'Closed Won', probability: 80, account: 'Cato', accountId: null, stageChangedDate: '2026-11-03' }],
]);

test('DW1 a row that moves its deal and names no probability takes the new stage\'s default, as a single save does; a rep\'s own, one the row names, and a row that moves nothing stand', () => {
    const { rows, derived } = applyStageChanges([{ id: 'a', stage: 'Bid sent' }, { id: 'b', stage: 'Bid sent' }, { id: 'c', stage: 'Bid sent' }], PRIORS, '2026-12-20', LIST);
    assert.deepEqual(rows.map((r) => r.probability), [70, 55, 70]);
    assert.deepEqual(derived, ['a', 'c'], "a rep's own that stays is not worked out: it stands as stored, whatever was typed since");
    assert.deepEqual(applyStageChanges([{ id: 'a', stage: 'Bid sent', probability: 33 }], PRIORS, '2026-12-20', LIST).rows[0].probability, 33);
    assert.equal(applyStageChanges([{ id: 'a', stage: 'Bid sent', probability: null }], PRIORS, '2026-12-20', LIST).rows[0].probability, null, 'a blank the file sends is one it names');
    const still = applyStageChanges([{ id: 'a', stage: 'Lead in' }], PRIORS, '2026-12-20', LIST);
    assert.equal('probability' in still.rows[0], false, 'no move: the batch writes none');
    const mixed = applyStageChanges([{ id: 'a', stage: 'Bid sent' }, { id: 'b', stage: 'Lead in' }], PRIORS, '2026-12-20', LIST).rows;
    assert.deepEqual(mixed.map((r) => r.probability), [70, 55], 'the batch\'s shape: the unmoved row carries its stored one');
});

test('DW2 the rows whose stored value stands, whatever was read: every cell a row leaves out, the stage of one that moves none with its clock, the account\'s id filled beside another row\'s rename', () => {
    const { standing } = applyStageChanges([
        { id: 'a', stage: 'Bid sent', nextSteps: 'Call' },
        { id: 'b', stage: 'Lead in', account: 'Gamma', accountId: null },
        { id: 'c', stage: 'Closed Won', accountId: null, daysInStage: '3' },
    ], PRIORS, '2026-12-20', LIST);
    assert.deepEqual(standing(['stage', 'stageChangedDate', 'probability', 'nextSteps', 'account', 'accountId']),
        { stage: ['b', 'c'], stageChangedDate: ['b'], probability: ['b', 'c'], nextSteps: ['b', 'c'], account: ['a', 'c'], accountId: ['a', 'c'] });
    assert.deepEqual(applyStageChanges([{ id: 'a', account: 'Acme', accountId: 'acc_1' }], PRIORS, '2026-12-20', LIST).standing(['account', 'accountId', 'stage']), { account: [], accountId: [], stage: ['a'] },
        'a row that names its account writes the pair');
});

// The client bulkUpsert writes through: each statement, and each batch as it was handed over.
const col = (name, more = {}) => ({ name, notNull: false, hasDefault: false, ...more });
const TABLE = { id: col('id'), orgId: col('org_id'), ownerId: col('owner_id'), stage: col('stage'), arr: col('arr'), updatedAt: col('updated_at', { hasDefault: true }) };
const clientOf = ({ refuse = () => false } = {}) => {
    const made = { sets: [], batches: [], landed: [] };
    const statement = (rows) => ({ rows, then: (ok, no) => Promise.resolve().then(() => { made.landed.push(rows.map((r) => r.id)); return rows.map((r) => ({ id: r.id })); }).then(ok, no) });
    made.client = {
        select: () => ({ from: () => ({ where: async () => ['a', 'b'].map((id) => ({ id, ownerId: null, stage: 'x', arr: '1' })) }) }),
        insert: () => ({ values: (rows) => ({ returning: () => statement(rows), onConflictDoUpdate: (c) => { made.sets.push(c.set); return { returning: () => statement(rows) }; } }) }),
        batch: async (list) => { made.batches.push(list.map((x) => (typeof x === 'string' ? x : x.rows.map((r) => r.id)))); if (refuse(made.batches.length)) throw Object.assign(new Error('division by zero'), { cause: { code: '22012' } }); return Promise.all(list); },
    };
    return made;
};
// What a SET clause's expression says: its text, its values in place.
const textOf = (x) => (x?.queryChunks ? x.queryChunks.map(textOf).join('') : Array.isArray(x?.value) ? x.value.join('') : x?.name ? `<${x.name}>` : typeof x?.value === 'string' ? x.value : String(x));

test('DW3 the write itself keeps the stored value of a cell its row leaves out — the column alone, and only where a row of the batch does; an expression of the write\'s own stands over it', async () => {
    const m = clientOf();
    await bulkUpsert({ table: TABLE, rows: [{ id: 'a', stage: 's', arr: '2' }, { id: 'b', stage: 's', arr: '1' }], orgId: 'org_a', canSeeAll: true, client: m.client, stands: { arr: ['b'], stage: [], gone: ['a'] } });
    assert.match(textOf(m.sets[0].arr), /^\(case when jsonb_exists\(\["b"\]::jsonb, excluded\.id\) then <arr> else excluded\.arr end\)$/);
    assert.ok(!/case when/.test(textOf(m.sets[0].stage)), 'every row names it');
    assert.ok(!('gone' in m.sets[0]));
    const own = clientOf();
    await bulkUpsert({ table: TABLE, rows: [{ id: 'a', stage: 's' }], orgId: 'org_a', canSeeAll: true, client: own.client, stands: { stage: ['a'] }, extraSet: { stage: 'MINE' } });
    assert.equal(own.sets[0].stage, 'MINE');
    assert.deepEqual([m.batches, own.batches], [[], []], 'no claim: no batch');
});

test('DW4 a claim opens the batch of every chunk; refused before anything landed it is the caller\'s to decide again; refused later, the rows left say so, never isolated one by one', async () => {
    const m = clientOf();
    await bulkUpsert({ table: TABLE, rows: [{ id: 'a', stage: 's' }], orgId: 'org_a', canSeeAll: true, client: m.client, claim: () => ['claim'] });
    assert.deepEqual(m.batches, [['claim', ['a']]]);
    const none = clientOf({ refuse: () => true });
    await assert.rejects(bulkInsert({ table: { id: 'id' }, rows: [{ id: 'a' }, { id: 'b' }], orgId: 'org_a', client: none.client, claim: () => ['claim'] }), /division by zero/);
    assert.deepEqual([none.batches.length, none.landed], [1, []], 'REGRESSION: bisected, each row failed with the database\'s words');
    const later = clientOf({ refuse: (n) => n > 1 });
    const rows = Array.from({ length: 401 }, (_, i) => ({ id: `r${i}` }));
    const r = await bulkInsert({ table: { id: 'id' }, rows, orgId: 'org_a', client: later.client, claim: () => ['claim'] });
    assert.deepEqual([r.inserted, r.failed], [400, [{ id: 'r400', error: 'Your stages were changed while this was saving — import these rows again.' }]]);
});

// ── An account by its name ───────────────────────────────────────────────────────────────────────────────────────────

test('DW5 a deal with no account id stands on the account of its name, whatever spaces stand round either — as the report engine reads it', () => {
    const list = [{ id: '1', name: ' Acme Co ' }, { id: '2', name: 'Beta' }, { id: '3', name: 'Gone', mergeArchived: true, mergedIntoId: '2' }];
    for (const name of ['Acme Co', ' acme co', 'ACME CO  ']) assert.equal(accountOfDeal({ account: name }, list)?.id, '1', JSON.stringify(name));
    assert.equal(accountOfDeal({ account: 'Acme  Co' }, list), null, 'inside the name a space counts');
    assert.equal(accountOfDeal({ account: ' gone ' }, list)?.id, '2', 'one merged away: its survivor');
});

// ── The endpoints, run with the database faked (tests/gates/engine.mjs) ──────────────────────────────────────────────

const ADMIN = { userId: 'user_me', orgId: 'org_a', userRole: 'Admin', managedReps: [], error: null };
const users = [{ id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Me', email: 'me@itest.invalid', role: 'Admin', active: true, profile: {} },
    { id: 'usr_olive', clerkUserId: 'user_olive', orgId: 'org_a', name: 'Olive', email: 'olive@itest.invalid', role: 'User', active: true, profile: {} }];
const run = async (f, method, body, rows, { auth = ADMIN, execute = null, qs = {} } = {}) => {
    invalidateRoster();
    Object.assign(G, { ops: [], sql: true, auth, execute, rows: (op) => (typeof rows === 'function' ? rows(op) : rows[op.table]) || (op.table === 'users' ? users : []) });
    const r = await (await load(f))({ httpMethod: method, headers: {}, queryStringParameters: qs, body: body ? JSON.stringify(body) : null }, {});
    return { status: r.statusCode, body: JSON.parse(r.body), ops: G.ops };
};
const scored = (r) => r.ops.filter((o) => o.table === 'opportunities' && o.kind === 'update' && o.given && 'dealScore' in o.given).length;
const STAGES = [{ id: 'org_a', orgId: 'org_a', asRead: 'as read', extra: { funnelStages: LIST }, funnelStages: LIST, stages: [] }];
const DEAL = { id: 'd1', orgId: 'org_a', opportunityName: 'Deal', account: 'Acme', accountId: null, stage: 'Lead in', pipelineId: 'default', arr: '1000.00', ownerId: 'usr_me', salesRep: 'Me', contactIds: [], stageHistory: [], comments: [], closeDateHistory: [], dealScore: null };
const CALL = { id: 'a1', orgId: 'org_a', type: 'Call', date: '2026-11-02', contactId: 'x2', opportunityId: 'd1' };

test('DW6 a write refused because the stages moved under it is decided again once, on the list as it stands; moved again it says so in words and stores nothing', async () => {
    const rows = (op) => ({ settings: STAGES, opportunities: op.kind === 'insert' ? [DEAL] : [] }[op.table]);
    const racing = (times) => { let n = 0; return () => { if (n++ < times) throw Object.assign(new Error('x'), { cause: { code: '22012' } }); return []; }; };
    const create = (times) => run('opportunities', 'POST', { id: 'd1', opportunityName: 'Deal', stage: 'Bid sent', pipelineId: 'default' }, rows, { execute: racing(times) });
    assert.deepEqual([(await create(0)).status, (await create(1)).status], [201, 201]);
    const twice = await create(2);
    assert.deepEqual([twice.status, twice.body], [409, { error: 'Your stages were changed while this was saving. Nothing was saved — try again.', field: 'stage' }]);
    const moved = await run('opportunities', 'PUT', { id: 'd1', stage: 'Bid sent' }, { settings: STAGES, opportunities: [DEAL] }, { execute: racing(2) });
    assert.equal(moved.status, 409, 'a single save that moves one');
    const still = await run('opportunities', 'PUT', { id: 'd1', nextSteps: 'Call' }, { settings: STAGES, opportunities: [DEAL] }, { execute: racing(9) });
    assert.equal(still.status, 200, 'one that moves none asks nothing of the list');
    const bulk = (row, times) => run('opportunities', 'PUT', [{ id: 'd1', ...row }], { settings: STAGES, opportunities: [DEAL] }, { execute: racing(times) });
    assert.deepEqual([(await bulk({ stage: 'Bid sent' }, 2)).status, (await bulk({ stage: 'Bid sent' }, 1)).status, (await bulk({ nextSteps: 'x' }, 9)).status], [409, 200, 200]);
    const many = await run('opportunities', 'POST', [{ id: 'd1', opportunityName: 'Deal', stage: 'Bid sent', pipelineId: 'default' }], (op) => ({ settings: STAGES, opportunities: [] }[op.table]), { execute: racing(2) });
    assert.equal(many.status, 409, 'an import\'s new deals');
});

test('DW7 a create an earlier press made answers the deal as stored where the caller may read it — its pipeline is said from that; one she may not read, the refusal alone', async () => {
    const held = { ...DEAL, pipelineId: 'pl_2' };
    const rep = { ...ADMIN, userRole: 'User' };
    const press = (stored, auth) => run('opportunities', 'POST', { id: 'd1', opportunityName: 'Deal', pipelineId: 'default' }, (op) => ({ settings: STAGES, opportunities: op.kind === 'insert' ? [] : [stored] }[op.table]), { auth });
    const mine = await press(held, rep);
    assert.deepEqual([mine.status, mine.body.code, mine.body.opportunity?.pipelineId], [409, 'idInUse', 'pl_2']);
    const theirs = await press({ ...held, ownerId: 'usr_other', salesRep: 'Other' }, rep);
    assert.deepEqual([theirs.status, theirs.body], [409, { error: 'That deal id is already in use.', code: 'idInUse' }]);
});

test('DW8 an accepted quote scores its deal again and hands back the revenue and the score it stored; any other save of a quote neither', async () => {
    const quote = { id: 'q1', orgId: 'org_a', opportunityId: 'd1', quoteNumber: 'Q-1', version: 1, status: 'Sent to Customer', lineItems: [{ id: 'l1', name: 'Work', listPrice: 500, quantity: 2 }] };
    const rows = { quotes: [quote], opportunities: [DEAL], settings: STAGES };
    const r = await run('quotes', 'PUT', { id: 'q1', status: 'Accepted' }, rows);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([r.body.deal.id, r.body.deal.arr, scored(r)], ['d1', '1000.00', 1]);
    assert.ok(Number.isFinite(r.body.deal.dealScore?.score), 'scored');
    const other = await run('quotes', 'PUT', { id: 'q1', status: 'Negotiating' }, rows);
    assert.deepEqual([other.status, 'deal' in other.body, scored(other)], [200, false, 0]);
});

test('DW9 a contact merge scores the deals whose activities it gave another contact; one that moves none scores none; a failure never fails the merge', async () => {
    const person = (id) => ({ id, orgId: 'org_a', firstName: 'Ann', lastName: 'Lee', company: null, accountId: null, managers: [], directReports: [], mergeArchived: false });
    const body = { entityType: 'contact', survivorId: 'x1', archivedId: 'x2' };
    const rows = { contacts: [person('x1'), person('x2')], opportunities: [DEAL], settings: STAGES };
    const r = await run('merge', 'POST', body, { ...rows, activities: [CALL] });
    assert.deepEqual([r.status, scored(r)], [200, 1], JSON.stringify(r.body));
    assert.equal(scored(await run('merge', 'POST', body, rows)), 0);
    let reads = 0;
    const failing = await run('merge', 'POST', body, (op) => { if (op.table === 'activities' && op.kind === 'select' && reads++ > 0) throw new Error('read failed'); return { ...rows, activities: [CALL] }[op.table]; });
    assert.equal(failing.status, 200, 'REGRESSION: a merge that landed answered as failed');
});

test('DW10 an Admin\'s clear of every activity scores the org\'s deals again; the clear stands when that fails', async () => {
    const rows = { opportunities: [DEAL], settings: STAGES };
    const r = await run('activities', 'DELETE', null, rows, { qs: { clear: 'true' } });
    assert.deepEqual([r.status, r.body.cleared, scored(r)], [200, true, 1]);
    const failing = await run('activities', 'DELETE', null, (op) => { if (op.table === 'opportunities') throw new Error('read failed'); return rows[op.table]; }, { qs: { clear: 'true' } });
    assert.deepEqual([failing.status, failing.body.cleared], [200, true]);
});

test('DW11 a save of the stages that changes a weight scores the org\'s deals again and says how many; one that changes none scores none', async () => {
    const save = (list) => run('settings', 'PUT', { funnelStages: list }, (op) => ({ settings: STAGES, opportunities: [DEAL] }[op.table]));
    const r = await save(LIST.map((s) => (s.name === 'Lead in' ? { ...s, weight: 45 } : s)));
    assert.deepEqual([r.status, r.body.dealsRescored, scored(r)], [200, 1, 1], JSON.stringify(r.body));
    const same = await save(LIST);
    assert.deepEqual([same.status, 'dealsRescored' in same.body, scored(same)], [200, false, 0]);
});

test('DW12 a saved list with no open stage of its own scores as every screen draws it: the app\'s open stages, the org\'s own closes', async () => {
    const { funnelStagesOf, scoredStagesOf } = await import('../netlify/functions/_dealScore.mjs');
    const { DEFAULT_SETTINGS } = await import('../src/utils/settingsDefaults.js');
    const closes = [{ name: 'Closed Won', weight: 95 }, { name: 'Closed Lost', weight: 5 }];
    const open = DEFAULT_SETTINGS.funnelStages.filter((s) => !/^Closed (Won|Lost)$/.test(s.name));
    assert.deepEqual(scoredStagesOf({ extra: { funnelStages: closes } }), [...open, ...closes]);
    assert.deepEqual(scoredStagesOf({ extra: { funnelStages: LIST } }), LIST);
    assert.deepEqual(scoredStagesOf({ extra: { funnelStages: [{ name: '  ' }, ...closes] } }).slice(0, open.length), open, 'a blank name is no stage');
    assert.deepEqual(funnelStagesOf({ extra: { funnelStages: closes } }), closes, 'what a save of the stages is checked against is the list as stored');
});

test('DW14 an Overwrite\'s own write keeps what each row leaves out — the owner pair on a row whose owner was not decided anew, a cell another row names, the stage clock beside a stage that stands, a rep\'s own probability', async () => {
    const two = { settings: STAGES, opportunities: [DEAL, { ...DEAL, id: 'd2' }] };
    const r = await run('opportunities', 'PUT', [{ id: 'd1', salesRep: 'Olive', stage: 'Bid sent' }, { id: 'd2', nextSteps: 'Call', stage: 'Lead in', daysInStage: '3' }], two);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const w = r.ops.find((o) => o.table === 'opportunities' && o.kind === 'insert').sql();
    const at = (col) => w.text.slice(w.text.indexOf(`"${col}" = `, w.text.indexOf('do update set')));
    const holds = (col, ids) => { const m = /^"[a-z_]+" = \(case when jsonb_exists\(\$(\d+)::jsonb, excluded\.id\)/.exec(at(col)); return !!m && w.params[m[1] - 1] === JSON.stringify(ids); };
    assert.ok(holds('owner_id', ['d2']) && holds('sales_rep', ['d2']), 'REGRESSION: the owner as read written back on the row that names none');
    assert.ok(holds('next_steps', ['d1']), 'a cell the other row names');
    assert.ok(holds('stage_changed_date', []) && at('stage_changed_date').includes('"opportunities"."stage" is distinct from excluded.stage) then "opportunities"."stage_changed_date"'), 'the clock beside a stage that stands');
    assert.ok(at('probability').includes('"opportunities"."stage" is not distinct from (') && at('probability').includes('"opportunities"."probability"::text is distinct from'), 'a rep\'s own typed since, on the stage as read');
    assert.ok(at('won_reason').startsWith('"won_reason" = (case when (case when jsonb_exists('), 'why it was won follows the stage it ends in');
    const named = await run('opportunities', 'PUT', [{ id: 'd1', stage: 'Bid sent', wonReason: 'Price' }, { id: 'd2', nextSteps: 'Call' }], two);
    const n = named.ops.find((o) => o.table === 'opportunities' && o.kind === 'insert').sql();
    const won = n.text.slice(n.text.indexOf('"won_reason" = ', n.text.indexOf('do update set')));
    assert.ok(/^"won_reason" = \(case when \(case when jsonb_exists\(\$\d+::jsonb, excluded\.id\) then "opportunities"\."stage" else excluded\.stage end\) = 'Closed Won' then \(case when jsonb_exists\(\$\d+::jsonb, excluded\.id\) then "opportunities"\."won_reason" else excluded\.won_reason end\) end\)/.test(won), won.slice(0, 300));
    const plain = await run('opportunities', 'PUT', [{ id: 'd1', salesRep: 'Olive' }, { id: 'd2', nextSteps: 'Call' }], two);
    const p = plain.ops.find((o) => o.table === 'opportunities' && o.kind === 'insert').sql().text;
    assert.ok(!p.includes('"stage_changed_date" =') && !p.includes('"won_reason" =') && !p.includes('"probability" ='), 'no stage named: none of the three written');
});

test('DW15 the claim asks the list as read, held for the batch, in this org alone; with no settings row, that there is still none; an Overwrite past one chunk rides one batch', async () => {
    const { DEFAULT_SETTINGS } = await import('../src/utils/settingsDefaults.js');
    const create = async (rows, stage = 'Lead in') => (await run('opportunities', 'POST', { id: 'd1', opportunityName: 'Deal', stage, pipelineId: 'default' }, rows)).ops.filter((o) => o.kind === 'execute').map((o) => o.sql());
    const made = (settings) => (op) => ({ settings, opportunities: op.kind === 'insert' ? [DEAL] : [] }[op.table]);
    const [held, ...more] = await create(made(STAGES));
    assert.equal(more.length, 0, 'a settings row is held: no lock beside it');
    assert.match(held.text, /^with s as \(select "settings"\."id" from "settings" where "settings"\."org_id" = \$1 and concat\("settings"\."extra"->'funnelStages', '\|', "settings"\."stages"\) = \$2 for share\) select 1 \/ count\(\*\) from s$/);
    assert.deepEqual(held.params, ['org_a', 'as read']);
    const [lock, none] = await create(made([]), DEFAULT_SETTINGS.funnelStages[0].name);
    assert.deepEqual([lock?.text, lock?.params], ['select pg_advisory_xact_lock(hashtext($1))', ['stages:org_a']], 'REGRESSION: no row to hold, and no lock first');
    assert.equal(none.text, 'select 1 / (case when exists (select 1 from "settings" where "settings"."org_id" = $1) then 0 else 1 end)');
    assert.deepEqual(none.params, ['org_a']);
    const m = clientOf();
    await bulkUpsert({ table: TABLE, rows: Array.from({ length: 401 }, (_, i) => ({ id: `r${i}`, stage: 's' })), orgId: 'org_a', canSeeAll: true, client: { ...m.client, select: () => ({ from: () => ({ where: async () => Array.from({ length: 401 }, (_, i) => ({ id: `r${i}`, ownerId: null, stage: 'x' })) }) }) }, claim: () => ['claim'] });
    assert.deepEqual(m.batches.map((b) => b.map((x) => (Array.isArray(x) ? x.length : x))), [['claim', 400, 1]], 'REGRESSION: a chunk landed before the claim was refused');
});

test('DW16 the deal an earlier press made, read only for the words: a read that fails leaves the answer the earlier press\'s', async () => {
    let reads = 0;
    const r = await run('opportunities', 'POST', { id: 'd1', opportunityName: 'Deal', pipelineId: 'default' }, (op) => {
        if (op.table === 'opportunities' && op.kind === 'select' && !op.fields) { reads++; throw new Error('read failed'); }
        return { settings: STAGES, opportunities: op.kind === 'insert' ? [] : [DEAL] }[op.table];
    });
    assert.deepEqual([r.status, r.body, reads], [409, { error: 'That deal id is already in use.', code: 'idInUse' }, 1]);
});

test('DW17 a deal scored again reads a list with no open stage as the screens draw it — after an accept, and in the org\'s pass after a clear', async () => {
    const { DEFAULT_SETTINGS } = await import('../src/utils/settingsDefaults.js');
    const open = DEFAULT_SETTINGS.funnelStages.find((s) => !/^Closed /.test(s.name));
    const closesOnly = [{ id: 'org_a', orgId: 'org_a', extra: { funnelStages: [{ name: 'Closed Won', weight: 100 }, { name: 'Closed Lost', weight: 0 }] }, funnelStages: null, stages: [] }];
    const deal = { ...DEAL, stage: open.name };
    const quote = { id: 'q1', orgId: 'org_a', opportunityId: 'd1', quoteNumber: 'Q-1', version: 1, status: 'Sent to Customer', lineItems: [{ id: 'l1', name: 'Work', listPrice: 500, quantity: 2 }] };
    const accepted = await run('quotes', 'PUT', { id: 'q1', status: 'Accepted' }, { quotes: [quote], opportunities: [deal], settings: closesOnly });
    assert.equal(accepted.body.deal?.dealScore?.weight, open.weight, JSON.stringify(accepted.body.deal));
    const cleared = await run('activities', 'DELETE', null, { opportunities: [deal], settings: closesOnly }, { qs: { clear: 'true' } });
    const kept = cleared.ops.filter((o) => o.table === 'opportunities' && o.kind === 'update').map((o) => o.sql()).find((q) => q?.text.includes('"deal_score" = '));
    assert.ok(kept?.params.some((p) => typeof p === 'string' && p.startsWith('{') && JSON.parse(p).weight === open.weight), JSON.stringify(kept?.params));
});

test('DW18 a contact merge\'s Undo scores again the deals whose activities go back; the save of the stages scores after its audit row, and an order alone scores none', async () => {
    const person = (id, more = {}) => ({ id, orgId: 'org_a', firstName: 'Ann', lastName: 'Lee', company: null, accountId: null, managers: [], directReports: [], mergeArchived: false, ...more });
    const base = { opportunities: [DEAL], settings: STAGES };
    const merged = await run('merge', 'POST', { entityType: 'contact', survivorId: 'x1', archivedId: 'x2' }, { ...base, contacts: [person('x1'), person('x2')], activities: [CALL] });
    const log = merged.ops.find((o) => o.table === 'merge_log' && o.kind === 'insert')?.given;
    assert.ok(log?.rewrites?.some((w) => w.table === 'activities'), JSON.stringify(log));
    const later = { ...log, orgId: 'org_a', status: 'done', reversedAt: null, createdAt: new Date() };
    const archived = person('x2', { mergeArchived: true, mergedIntoId: 'x1', archivedAt: new Date() });
    const undo = await run('merge', 'POST', { reverse: true, mergeLogId: log.id }, (op) => ({ ...base, merge_log: [later], contacts: op.kind === 'select' ? [person('x1'), archived] : [person('x1')], activities: [{ ...CALL, contactId: 'x1' }] }[op.table]));
    assert.deepEqual([undo.status, scored(undo)], [200, 1], JSON.stringify(undo.body));
    const save = (list) => run('settings', 'PUT', { funnelStages: list }, (op) => ({ settings: STAGES, opportunities: [DEAL] }[op.table]));
    const r = await save(LIST.map((s) => (s.name === 'Lead in' ? { ...s, weight: 45 } : s)));
    const audit = r.ops.findIndex((o) => o.table === 'audit_log' && o.kind === 'insert'), first = r.ops.findIndex((o) => o.table === 'opportunities' && o.kind === 'update');
    assert.ok(audit >= 0 && first > audit, `the audit row at ${audit}, the first score at ${first}`);
    assert.equal(scored(await save([...LIST].reverse())), 0, 'an order alone');
});

test('DW19 a Sales Rep\'s blank Sales Rep keeps the owner pair as stored in the write; a save renaming a stage takes the stages lock first, one that renames none takes none', async () => {
    const REP = { ...ADMIN, userId: 'user_olive', userRole: 'User' };
    const mine = { ...DEAL, ownerId: 'usr_olive', salesRep: 'Olive' };
    const r = await run('opportunities', 'PUT', [{ id: 'd1', salesRep: '' }, { id: 'd2', nextSteps: 'Call' }], { settings: STAGES, opportunities: [mine, { ...mine, id: 'd2' }], users: [users[1], users[0]] }, { auth: REP }); // the fake answers every read of users whole: the caller first
    assert.deepEqual([r.status, r.body.updated], [200, 2], JSON.stringify(r.body));
    const w = r.ops.find((o) => o.table === 'opportunities' && o.kind === 'insert').sql();
    const at = (col) => w.text.slice(w.text.indexOf(`"${col}" = `, w.text.indexOf('do update set')));
    const m = /^"owner_id" = \(case when jsonb_exists\(\$(\d+)::jsonb, excluded\.id\)/.exec(at('owner_id'));
    assert.deepEqual(m && JSON.parse(w.params[m[1] - 1]), ['d1', 'd2'], 'REGRESSION: the owner as read written back over the blank');
    const save = async (list) => ((await run('settings', 'PUT', { funnelStages: list }, (op) => ({ settings: STAGES, opportunities: [DEAL] }[op.table]))).ops.find((o) => o.kind === 'batch')?.list || []).map((o) => o?.sql()?.text || '');
    const renamed = await save(LIST.map((s) => (s.name === 'Lead in' ? { ...s, name: 'Lead found', was: 'Lead in' } : s)));
    const lockAt = renamed.indexOf('select pg_advisory_xact_lock(hashtext($1))'), upsertAt = renamed.findIndex((t) => t.startsWith('insert into "settings"'));
    assert.ok(lockAt >= 0 && upsertAt > lockAt, `the lock at ${lockAt}, the save at ${upsertAt}`);
    assert.ok(!(await save(LIST.map((s) => (s.name === 'Lead in' ? { ...s, weight: 45 } : s)))).some((t) => t.includes('pg_advisory_xact_lock')), 'no rename, no lock');
});

// ── The screens ──────────────────────────────────────────────────────────────────────────────────────────────────────

test('DW20 a forecast category named anew is one of the four, in any spelling, or none — at every write, single or import; one the deal holds is never asked again; refused in words, nothing written — RUN', async () => {
    const held = { ...DEAL, forecastCategory: 'gut feel' };
    const rows = (op) => ({ settings: STAGES, opportunities: op.kind === 'insert' ? [].concat(op.given) : [held] }[op.table]);
    const NEW = { id: 'd9', opportunityName: 'New', stage: 'Bid sent', pipelineId: 'default' };
    const stored = (r) => r.ops.filter((o) => o.table === 'opportunities' && (o.kind === 'insert' || o.kind === 'update') && o.given && (Array.isArray(o.given) || 'forecastCategory' in o.given)).map((o) => [].concat(o.given)[0].forecastCategory)[0];
    const wrote = (r) => r.ops.some((o) => o.table === 'opportunities' && (o.kind === 'insert' || o.kind === 'update'));
    for (const [method, body, one] of [['POST', NEW, true], ['POST', [NEW], false], ['PUT', { id: 'd1' }, true], ['PUT', [{ id: 'd1' }], false]]) {
        const say = `${method} ${one ? 'one' : 'many'}`;
        const send = (forecastCategory) => run('opportunities', method, one ? { ...body, forecastCategory } : body.map((b) => ({ ...b, forecastCategory })), method === 'POST' ? (op) => (op.table === 'opportunities' && op.kind !== 'insert' ? [] : rows(op)) : rows);
        const bad = await send('someday');
        assert.deepEqual([bad.status, bad.body.error, bad.body.field, wrote(bad)], [400, "A deal's forecast category is commit, best case, pipeline or omit, or none.", 'forecastCategory', false], `REGRESSION: ${say}: any word was stored, and counted as Pipeline`);
        if (!one) assert.deepEqual(bad.body.ids, [body[0].id], say);
        const good = await send('Best Case');
        assert.ok(good.status < 300, `${say}: ${good.status} ${JSON.stringify(good.body)}`);
        assert.equal(stored(good), 'best_case', `${say}: as the app stores it`);
        assert.equal(stored(await send('')), null, `${say}: none`);
        if (method === 'PUT') assert.ok((await send('gut feel')).status < 300, `${say}: the stored word is not asked again`);
    }
    // Another rep's deal is asked of nothing: a refusal naming it would say it exists.
    const hers = await run('opportunities', 'PUT', [{ id: 'd1', forecastCategory: 'someday' }], { settings: STAGES, opportunities: [{ ...held, ownerId: 'usr_olive', salesRep: 'Olive' }], users: [{ ...users[0], role: 'User' }, users[1]] }, { auth: { ...ADMIN, userRole: 'User' } });
    assert.ok(!JSON.stringify(hers.body).includes('forecast category'), JSON.stringify(hers.body));
    assert.equal(wrote(hers), false);
});

test('DW13 the screens take what these answers say: the deal an earlier press made, the one a quote wrote on, the deals scored again', () => {
    const hook = read('src/hooks/useOpportunities.js'), quotes = read('src/hooks/useQuotes.js'), app = read('src/App.jsx'), page = read('src/Tabs/settings/salesProcess/FunnelStagesDetail.jsx');
    assert.ok(hook.includes('stored = body?.opportunity || null;') && hook.includes('if (data || stored) deps.onDealElsewhere?.(stored || data.opportunity || keptNew);'));
    assert.ok(read('src/utils/storage.js').includes('if (refused.landed && body.opportunity) refused.stored = body.opportunity;'));
    assert.ok(quotes.includes('if (data.deal) deps.adoptDeal?.(data.deal);') && app.includes('get adoptDeal()           { return _adoptDealRef.current; },'));
    const adopt = /_adoptDealRef\.current = (\(wrote\) => .*);\n/.exec(app)[1];
    let list = [{ id: 'd1', arr: '5', name: 'kept' }, { id: 'd2' }];
    new Function('setOpportunities', `return ${adopt};`)((f) => { list = f(list); })({ id: 'd1', arr: '1000', dealScore: { score: 61 } });
    assert.deepEqual(list, [{ id: 'd1', arr: '1000', name: 'kept', dealScore: { score: 61 } }, { id: 'd2' }]);
    assert.ok(page.includes('if (answer?.dealsRescored) loadOpportunities();'));
    assert.ok(quotes.includes("if (isEdit && stored.status === 'Accepted') deps.reloadDeals?.();") && quotes.includes("if (stale && refused.quote.status === 'Accepted') deps.reloadDeals?.();"), 'an accept whose answer was lost');
    assert.ok(app.includes('get reloadDeals()         { return _reloadDealsRef.current; },') && app.includes('_reloadDealsRef.current = loadOpportunities;'));
});
