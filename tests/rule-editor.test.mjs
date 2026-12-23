// THE GUARD (state §0.429, guide §18b242; the batch plan's step 82): a rule as its editor shows it is the rule that is saved.
//
//   SHAPE   an edit is asked what a create is: a name, a trigger something fires, at least one action it can do
//   OWNER   a condition on whose record it is: a member of the org, picked, compared by id — never by a name
//   HELD    an edit is judged on the rule as its editor opened it; one changed since is a 409, nothing written
//   PICKED  a value the org has a list of is picked from it; one the rule holds that is off the list is drawn as itself
//   SAID    a delete is asked first; whom a blank To reaches, a first conversion and what "contains" matches are said
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';

const G = globalThis.__gates;
const url = (f) => new URL('../' + f, import.meta.url);
const AE = await import(url('src/utils/automationEvents.js').href);
const RC = await import(url('src/utils/ruleChoices.js').href);
const { renameWords, stageRowsOf, editedRow } = await import(url('src/utils/stages.js').href);
const { invalidateRoster } = await import(url('netlify/functions/_lib.mjs').href);

const TASK = Object.freeze({ type: 'create_task', params: { title: 'Call', dueOffsetDays: 1, priority: 'Medium' } });
const HOOK = (u) => ({ type: 'webhook', params: { url: u } });
const RULE = Object.freeze({ id: 'auto_1', orgId: 'org_a', name: 'Follow up', triggerEvent: 'opportunity.stage_changed', conditions: [], actions: [TASK], active: true, runCount: 3, lastRunAt: null, createdAt: null, updatedAt: null, createdBy: 'user_x' });
const KAREN = { id: 'usr_karen', orgId: 'org_a', clerkUserId: 'user_k', name: 'Karen Smith', email: 'k@org.test', role: 'User', active: true };
const LEFT = { id: 'usr_left', orgId: 'org_a', clerkUserId: 'user_l', name: 'Lee Left', email: 'l@org.test', role: 'User', active: false };

// One request to the endpoint over a database that holds `rule`. `after`: the rule as a second read finds it, the write missed.
const call = async (method, body, { rule = RULE, after, role = 'Admin' } = {}) => {
    const was = { ...G };
    invalidateRoster();
    let reads = 0;
    Object.assign(G, { ops: [], sql: true, auth: { userId: 'user_me', orgId: 'org_a', userRole: role, managedReps: [], error: null }, rows: (op) => {
        if (op.table === 'users') return op.kind === 'select' ? [KAREN, LEFT].filter((u) => op.sql().params.includes(u.id)) : [];
        if (op.table !== 'automations') return [];
        if (op.kind === 'insert') return [op.given];
        if (op.kind === 'update') return after !== undefined ? [] : rule ? [{ ...rule, ...op.given }] : [];
        reads++;
        return [reads > 1 && after !== undefined ? after : rule].filter(Boolean);
    } });
    try {
        const r = await (await load('automations'))({ httpMethod: method, headers: {}, queryStringParameters: {}, body: JSON.stringify(body) }, {});
        const ops = G.ops;
        return { status: r.statusCode, body: JSON.parse(r.body), reads, writes: ops.filter((o) => o.table === 'automations' && o.kind !== 'select'), ops };
    } finally { Object.assign(G, { rows: was.rows, ops: was.ops, auth: was.auth, sql: was.sql }); }
};
const POST = (over, opts) => call('POST', { name: 'R', triggerEvent: 'opportunity.stage_changed', actions: [TASK], ...over }, opts);
const PUT = (over, opts) => call('PUT', { id: 'auto_1', ...over }, opts);

test('RE1 SHAPE: a create and an edit are refused alike — no name, a trigger nothing fires, no action, or one no automation does — nothing written; what the rule holds stands', async () => {
    const NAME = 'Give the automation a name.', TRIGGER = 'That is not a trigger an automation runs on — pick one from the list.', NONE = 'Add at least one action.';
    const cant = (n) => `Action ${n}: this is not something an automation can do — pick one from the list.`;
    for (const [over, error, field] of [
        [{ name: '  ' }, NAME, 'name'], [{ name: null }, NAME, 'name'], [{ name: 7 }, NAME, 'name'],
        [{ triggerEvent: 'opportunity.nope' }, TRIGGER, 'triggerEvent'], [{ triggerEvent: null }, TRIGGER, 'triggerEvent'], [{ triggerEvent: ['lead.created'] }, TRIGGER, 'triggerEvent'], [{ triggerEvent: 'constructor' }, TRIGGER, 'triggerEvent'],
        [{ actions: [] }, NONE, 'actions'], [{ actions: null }, NONE, 'actions'], [{ actions: 'x' }, NONE, 'actions'],
        [{ actions: [TASK, null] }, cant(2), 'actions'], [{ actions: [{ type: 'delete_deal', params: {} }] }, cant(1), 'actions'],
    ]) for (const ask of [POST, PUT]) {
        const r = await ask(over);
        assert.deepEqual([r.status, r.body, r.writes.length], [400, { error, field }, 0], `REGRESSION: ${JSON.stringify(over)} taken`);
    }
    assert.equal((await call('POST', null)).status, 400, 'no body at all');
    // Stored before this rule: a trigger retired and an action no longer done are never asked again; another is.
    const old = { ...RULE, triggerEvent: 'task.gone', actions: [{ type: 'send_fax', params: {} }] };
    assert.equal((await PUT({ name: 'New name', triggerEvent: 'task.gone', actions: [...old.actions, TASK] }, { rule: old })).status, 200);
    assert.equal((await PUT({ triggerEvent: 'task.other' }, { rule: old })).status, 400);
    const kept = await PUT({ name: ' Trimmed ' });
    assert.deepEqual([kept.status, kept.writes[0].given.name, 'actions' in kept.writes[0].given], [200, 'Trimmed', false]);
});

test('RE2 OWNER: a condition on the record\'s owner names a member of this org by id, compared by equals, does not equal or is not empty; one the rule holds is never asked again', async () => {
    const on = (value, operator = 'eq') => [{ field: 'owner_id', operator, value }];
    for (const ask of [POST, PUT]) {
        assert.ok([200, 201].includes((await ask({ conditions: on('usr_karen') })).status));
        assert.ok([200, 201].includes((await ask({ conditions: on('usr_left', 'neq') })).status), 'a member whose access is off still owns records');
        for (const left of ['', 'usr_other']) assert.ok([200, 201].includes((await ask({ conditions: on(left, 'exists') })).status), 'one picked before "is not empty" is read by nothing');
        const theirs = await ask({ conditions: on('usr_other') });
        assert.deepEqual([theirs.status, theirs.body.field, theirs.writes.length], [404, 'conditions', 0], 'REGRESSION: a member of no org here, or another\'s, compared by');
        const blank = await ask({ conditions: on(' ') });
        assert.deepEqual([blank.status, blank.body.error], [400, 'Condition 1: pick the owner.']);
        assert.match((await ask({ conditions: on('usr_karen', 'contains') })).body.error, /an owner is compared by/);
        assert.equal((await ask({ conditions: [{ field: 'to_stage', operator: 'eq', value: '' }] })).body.error, 'Condition 1: pick the stage.');
        assert.ok([200, 201].includes((await ask({ conditions: [{ field: 'territory', operator: 'eq', value: '' }] })).status), 'no territory is a thing to ask for');
    }
    const held = { ...RULE, conditions: on('usr_gone') };
    assert.equal((await PUT({ conditions: [...held.conditions, { field: 'arr', operator: 'gt', value: '5' }] }, { rule: held })).status, 200, 'the member deleted since');
    assert.equal((await PUT({ conditions: on('usr_other') }, { rule: held })).status, 404);
    assert.deepEqual(AE.conditionOffers('lead.created')[0], { key: 'owner_id', label: 'Owner' });
    assert.deepEqual(AE.conditionOffers('nope'), []);
    assert.deepEqual(AE.operatorsFor('owner_id').map((o) => o.value), ['eq', 'neq', 'exists']);
    assert.equal(AE.operatorsFor('arr'), AE.CONDITION_OPERATORS);
});

test('RE3 the engine: the owner compared by id, and nothing stored is blank — never the word "null"', async () => {
    const { dispatchAutomations } = await import(url('netlify/functions/dispatch-automations.mjs').href);
    const ran = async (condition, data) => {
        const was = { rows: G.rows, ops: G.ops };
        invalidateRoster();
        Object.assign(G, { ops: [], rows: (op) => (op.table === 'automations' ? [{ ...RULE, conditions: [condition] }] : op.table === 'users' ? [KAREN] : []) });
        const ops = G.ops;
        try { await dispatchAutomations('org_a', RULE.triggerEvent, { id: 'opp_1', opportunity_name: 'Big', ...data }); } finally { Object.assign(G, was); }
        return ops.some((o) => o.table === 'tasks' && o.kind === 'insert');
    };
    const mine = { owner_id: 'usr_karen', sales_rep: 'Karen Before' }, nobody = { owner_id: null, forecast_category: null };
    assert.equal(await ran({ field: 'owner_id', operator: 'eq', value: 'usr_karen' }, mine), true, 'whatever name the record carries');
    assert.equal(await ran({ field: 'owner_id', operator: 'eq', value: 'usr_karen' }, nobody), false);
    assert.equal(await ran({ field: 'owner_id', operator: 'neq', value: 'usr_karen' }, mine), false);
    assert.equal(await ran({ field: 'owner_id', operator: 'exists', value: '' }, nobody), false);
    assert.equal(await ran({ field: 'forecast_category', operator: 'eq', value: '' }, nobody), true, 'REGRESSION: "Not set" matched no deal');
    assert.equal(await ran({ field: 'territory', operator: 'neq', value: '' }, nobody), false, 'REGRESSION: "has a territory" matched a deal with none');
    assert.equal(await ran({ field: 'stage', operator: 'contains', value: 'prop' }, { stage: 'Proposal' }), true);
    for (const c of [{ field: 'first_name', operator: 'eq', value: '' }, { field: 'first_name', operator: 'contains', value: '' }, { field: 'stage', operator: 'contains', value: null }])
        assert.equal(await ran(c, { stage: 'Proposal' }), false, 'REGRESSION: a condition on nothing the event carries, or for no text, ran the rule on every event');
    // Whom it names may take the task as the editor offers them: active and joined.
    const taskFor = async (row, data) => {
        const was = { rows: G.rows, ops: G.ops };
        invalidateRoster();
        Object.assign(G, { ops: [], rows: (op) => (op.table === 'automations' ? [{ ...RULE, actions: [{ type: 'create_task', params: { title: 'T', assignedToId: row.id } }] }] : op.table === 'users' ? [row] : []) });
        const ops = G.ops;
        try { await dispatchAutomations('org_a', RULE.triggerEvent, { id: 'opp_1', owner_id: null, ...data }); } finally { Object.assign(G, was); }
        return ops.find((o) => o.table === 'tasks' && o.kind === 'insert').given.ownerId;
    };
    assert.equal(await taskFor(KAREN), 'usr_karen');
    assert.equal(await taskFor({ ...KAREN, clerkUserId: null, status: 'Invited' }), null, 'REGRESSION: a task given to someone who has not joined, whom the editor says cannot take it');
});

test('RE4 an edit sends what changed and the rule as it opened; nothing changed is nothing sent; the key order of what is stored is no change', () => {
    const shown = { ...RULE, conditions: [{ field: 'arr', operator: 'gt', value: '5' }] };
    const now = { name: 'Follow up', triggerEvent: RULE.triggerEvent, conditions: [{ value: '5', field: 'arr', operator: 'gt' }], actions: [TASK] };
    assert.equal(AE.ruleEditBody(shown, now), null);
    assert.deepEqual(AE.ruleEditBody(shown, { ...now, name: 'Call them' }), { id: 'auto_1', name: 'Call them', from: { name: 'Follow up', triggerEvent: RULE.triggerEvent, conditions: shown.conditions, actions: [TASK] } });
    assert.ok(!AE.sameRulePart([1, 2], [2, 1]), 'a list\'s order is what it says');
    assert.ok(AE.sameRulePart({ url: undefined }, {}), 'a key holding nothing is no key');
    // A body whose answer proved nothing goes again though put back; what the server holds then is this window's own, or not.
    const sent = [{ id: 'auto_1', name: 'B', actions: [HOOK(' https://hooks.example.com/x ')] }];
    assert.deepEqual(Object.keys(AE.ruleEditBody(RULE, { ...now, conditions: [] }, sent)), ['id', 'name', 'actions', 'from']);
    assert.ok(AE.ownRuleWrite(RULE, sent, { ...RULE, name: 'B', actions: [HOOK('https://hooks.example.com/x')] }) && AE.ownRuleWrite(RULE, sent, RULE));
    assert.ok(!AE.ownRuleWrite(RULE, sent, { ...RULE, name: 'C' }) && !AE.ownRuleWrite(RULE, sent, { ...RULE, name: 'B', conditions: [1] }) && !AE.ownRuleWrite(RULE, [], RULE));
});

test('RE5 HELD: a rule changed since its editor opened it is a 409 with the rule as it is, nothing written; a press sent again after a lost answer is answered; the write itself holds the rule as read', async () => {
    const from = { name: RULE.name, triggerEvent: RULE.triggerEvent, conditions: [], actions: [TASK] };
    const second = { type: 'send_slack', params: { message: 'Moved' } };
    const now = { ...RULE, actions: [TASK, second] };                       // another Admin added a Slack post
    const lost = await PUT({ from, actions: [{ ...TASK, params: { title: 'Call today' } }] }, { rule: now });
    assert.deepEqual([lost.status, lost.body.code, lost.body.error, lost.body.automation.actions, lost.writes.length], [409, 'stale', AE.RULE_CHANGED, now.actions, 0], 'REGRESSION: the second Admin\'s save undid the first\'s');
    const elsewhere = await PUT({ from, name: 'Renamed' }, { rule: now });
    assert.equal(elsewhere.status, 409, 'the whole rule is what they were editing');
    assert.equal((await PUT({ from, name: 'Renamed' })).status, 200);
    const again = await PUT({ from, actions: now.actions }, { rule: now });
    assert.deepEqual([again.status, again.writes.length, again.body.automation.actions], [200, 0, now.actions], 'REGRESSION: a save that landed, pressed again, said as someone else\'s change');
    // A Manager reads a webhook as its host: what they were shown is not a change, another host is.
    const hooked = { ...RULE, actions: [HOOK('https://hooks.example.com/in/K3Y')] };
    const shown = { ...from, actions: [HOOK('https://hooks.example.com/…')] };
    assert.equal((await PUT({ from: shown, name: 'Mine' }, { rule: hooked, role: 'Manager' })).status, 200);
    const moved = await PUT({ from: shown, name: 'Mine' }, { rule: { ...RULE, actions: [HOOK('https://b.example.com/K3Y')] }, role: 'Manager' });
    assert.deepEqual([moved.status, moved.body.automation.actions[0].params.url], [409, 'https://b.example.com/…'], 'the refusal shows them no more than the list does');
    // Changed between the read and the write.
    const raced = await PUT({ from, name: 'Renamed' }, { after: now });
    assert.deepEqual([raced.status, raced.body.code, raced.body.automation.actions], [409, 'stale', now.actions]);
    const twice = await PUT({ from, name: 'Renamed' }, { after: { ...RULE, name: 'Renamed' } });
    assert.equal(twice.status, 200, 'the other press of the same save landed first');
    assert.equal((await PUT({ from, name: 'Renamed' }, { after: null })).status, 404, 'deleted meanwhile');
    const paused = await PUT({ from, name: RULE.name, active: false }, { rule: now });
    assert.deepEqual([paused.status, paused.writes.length], [409, 0], 'REGRESSION: a pause that was not written, answered as if it were');
    // A webhook of no address, as a Manager is shown it through JSON.
    const bare = { ...RULE, actions: [{ type: 'webhook', params: {} }, TASK] };
    const seen = JSON.parse(JSON.stringify(AE.ruleShownTo(bare, 'Manager')));
    assert.equal((await PUT({ from: { ...from, actions: seen.actions }, name: 'Mine' }, { rule: bare, role: 'Manager' })).status, 200, 'REGRESSION: a rule no Manager could ever edit');
    // Each held to what was read, never to what was asked.
    const { text, params } = raced.writes[0].sql(), where = text.slice(text.indexOf(' where '));
    for (const [part, value] of [['"id" =', 'auto_1'], ['"org_id" =', 'org_a'], ['"name" =', RULE.name], ['"trigger_event" =', RULE.triggerEvent], ['"conditions" is not distinct from', '[]'], ['"actions" is not distinct from', JSON.stringify(RULE.actions)]]) {
        const at = where.slice(where.indexOf(part) + part.length).match(/^ \$(\d+)/);
        assert.ok(where.includes(part) && at, `the write does not hold ${part}`);
        assert.equal(params[at[1] - 1], value, part);
    }
});

test('RE6 a Pause reads nothing first and is not held; a rule of no org here is a 404', async () => {
    const r = await PUT({ active: false });
    assert.deepEqual([r.status, r.reads, Object.keys(r.writes[0].given).sort()], [200, 0, ['active', 'updatedAt']]);
    assert.ok(!r.writes[0].sql().text.includes('is not distinct from'));
    assert.equal((await PUT({ name: 'x' }, { rule: null })).status, 404);
});

// ── the panel, mounted ──
page();
const B = bundleOf(`export { AutomationsDetail } from './src/Tabs/settings/integrations/AutomationsDetail.jsx'; export { AppProvider } from './src/AppContext.jsx'; export { setRequestOrg } from './src/utils/storage.js';`);
const SETTINGS = { users: [KAREN, LEFT, { ...KAREN, id: 'usr_tess', clerkUserId: 'user_t', name: 'Tess Tech', role: 'Technician' }, { ...KAREN, id: 'usr_inv', clerkUserId: null, name: 'Ivy Invited', profile: { status: 'Invited' } }],
    funnelStages: [{ name: 'Lead', weight: 10 }, { name: 'Proposal', weight: 40 }, { name: 'Proposal Review', weight: 60 }], territories: [{ id: 't1', name: 'Gulf' }], teams: [], industries: [{ k: 'Refining', subs: ['Crude'] }, { k: 'Mining', subs: [], hidden: true }] };
const res = (status, body) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body });
const open = async (rules, answer = () => null) => {
    const did = { sent: [], asked: [] };
    Object.assign(window, { __getClerkToken: async () => 't', location: { origin: 'https://x.test' } });
    B.setRequestOrg('org_a');
    globalThis.fetch = async (u, init = {}) => {
        const method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null;
        if (method !== 'GET') did.sent.push([method, String(u).split('/functions/')[1], body]);
        return answer(method, body) || res(200, method === 'GET' ? { automations: rules } : { automation: { ...rules[0], ...body } });
    };
    const ctx = { settings: SETTINGS, activeOrgId: 'org_a', showConfirm: (words, go, danger) => did.asked.push({ words, go, danger }) };
    const s = mount(() => createElement(B.AppProvider, { value: ctx }, createElement(B.AutomationsDetail, { onBack: () => {} })), { nodeOf: () => ({ offsetWidth: 180, offsetHeight: 160, contains: () => false, focus() {}, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, removeEventListener() {} }) });
    await s.turns(8);
    const click = async (words, i = 0) => { const n = s.all((x) => x.props?.onClick && s.textOf(x) === words)[i]; assert.ok(n, `no "${words}" to press`); s.press(n); await s.turns(6); };
    const menu = async (words) => { await click('⋯'); const n = s.all((x) => x.type === 'div' && x.props.onClick && s.textOf(x).endsWith(words)).at(-1); assert.ok(n, `no ${words}`); s.press(n); await s.turns(4); };
    const step = async (words) => { const n = s.all((x) => x.type === 'div' && x.props.onClick && s.textOf(x).replace(/^[\d✓]+\s*/, '') === words)[0]; assert.ok(n, `no step ${words}`); s.press(n); await s.turns(2); };
    const offered = (label) => s.all((x) => x.type === 'option', [s.labelled(label)]).map((o) => `${s.textOf(o)}${o.props.disabled ? ' ✕' : ''}`);
    return { s, did, click, menu, step, offered };
};

test('RE7 SAID: a Delete is asked first; nothing is sent, and the rule stands, until it is confirmed', async () => {
    const { s, did, menu } = await open([RULE]);
    await menu('Delete');
    assert.deepEqual([did.asked.map((a) => a.words), did.sent], [['Delete automation "Follow up"? It stops running at once. This cannot be undone.'], []], 'REGRESSION: a Delete pressed by mistake took the rule');
    assert.ok(s.text().includes('Follow up') && did.asked[0].danger !== false);
    await did.asked[0].go(); await s.turns(6);
    assert.deepEqual(did.sent.map(([m, u]) => [m, u]), [['DELETE', 'automations?id=auto_1']]);
    assert.ok(!s.text().includes('Follow up'));
});

test('RE8 PICKED: an owner, a stage, a category, a territory are picked from the org\'s own lists; another field starts its own value; the save sends the ids', async () => {
    const { s, did, menu, step, offered, click } = await open([RULE]);
    await menu('Edit'); await step('Conditions'); await click('+ Add condition');
    s.type(s.labelled('Condition 1 field'), 'arr'); s.type(s.labelled('Condition 1 operator'), 'gt'); s.type(s.labelled('Condition 1 value'), '500');
    s.type(s.labelled('Condition 1 field'), 'owner_id');
    assert.deepEqual([s.labelled('Condition 1 operator').props.value, s.labelled('Condition 1 value').props.value], ['eq', ''], 'REGRESSION: the last field\'s value kept under another');
    assert.deepEqual(offered('Condition 1 operator'), ['equals', 'does not equal', 'is not empty']);
    assert.deepEqual(offered('Condition 1 value'), ['Karen Smith', 'Tess Tech', 'Pick the owner… ✕'], 'who may own a record: active and joined');
    s.type(s.labelled('Condition 1 value'), 'usr_karen');
    await click('+ Add condition');
    s.type(s.labelled('Condition 2 field'), 'stage');
    assert.deepEqual(offered('Condition 2 value'), ['Lead', 'Proposal', 'Proposal Review', 'Closed Won', 'Closed Lost', 'Pick the stage… ✕']);
    s.type(s.labelled('Condition 2 operator'), 'contains'); s.type(s.labelled('Condition 2 value'), 'propo');
    assert.ok(s.text().includes('Matches Proposal, Proposal Review now.'));
    s.type(s.labelled('Condition 2 operator'), 'neq');
    assert.equal(s.labelled('Condition 2 value').props.value, '', 'REGRESSION: "propo" kept as a stage no deal is in');
    s.type(s.labelled('Condition 2 value'), 'Lead'); s.type(s.labelled('Condition 2 operator'), 'eq'); assert.equal(s.labelled('Condition 2 value').props.value, 'Lead');
    s.type(s.labelled('Condition 2 operator'), 'contains'); s.type(s.labelled('Condition 2 value'), 'demo');
    assert.ok(s.text().includes('None of your stages has this in its name, so this never matches.'));
    s.type(s.labelled('Condition 2 field'), 'forecast_category'); s.type(s.labelled('Condition 2 operator'), 'eq');
    assert.deepEqual(offered('Condition 2 value').slice(0, 3), ['Not set', 'Commit', 'Best Case']);
    s.type(s.labelled('Condition 2 value'), 'commit');
    await step('Actions'); await click('+ Add action');
    const kinds = s.all((n) => n.type === 'select' && s.all((o) => o.type === 'option' && o.props.value === 'update_field', [n]).length);
    s.type(kinds[1], 'update_field');
    s.type(s.field('Field'), 'forecastCategory');
    assert.equal(s.labelled('Value to set').type, 'select'); s.type(s.labelled('Value to set'), 'commit');
    s.type(s.field('Field'), 'probability');
    assert.deepEqual([s.labelled('Value to set').props.type, s.labelled('Value to set').props.value], ['number', ''], 'REGRESSION: "commit" left as a probability');
    s.type(s.field('Field'), 'nextSteps'); assert.equal(s.labelled('Value to set').type, 'textarea');
    s.type(s.field('Field'), 'team'); assert.equal(s.labelled('Value to set').type, 'input', 'an org with no teams types one');
    s.type(s.field('Field'), 'vertical'); assert.deepEqual(offered('Value to set'), ['None — clears the field', 'Refining'], 'REGRESSION: the org\'s industries typed by hand');
    s.type(s.field('Field'), 'territory');
    assert.deepEqual(offered('Value to set'), ['None — clears the field', 'Gulf']); s.type(s.labelled('Value to set'), 'Gulf');
    await step('Review');
    for (const words of ['Owner equals Karen Smith', 'Forecast category equals Commit', 'Territory: Gulf']) assert.ok(s.text().includes(words), `${words} — ${s.text()}`);
    await click('Save changes');
    const [, , body] = did.sent[0];
    assert.deepEqual([body.conditions, body.actions[1], 'name' in body, body.from.actions], [[{ field: 'owner_id', operator: 'eq', value: 'usr_karen' }, { field: 'forecast_category', operator: 'eq', value: 'commit' }],
        { type: 'update_field', params: { entity: 'opportunity', field: 'territory', value: 'Gulf' } }, false, [TASK]]);
});

test('RE9 what a rule holds that is off the list is drawn as itself, disabled, and saved as it was; an assignee gone is never drawn as a namesake', () => {
    const lists = RC.ruleListsOf(SETTINGS);
    const last = (p) => p.options.at(-1);
    assert.deepEqual(last(RC.conditionPicks({ field: 'owner_id', operator: 'eq', value: 'usr_left' }, lists)), { value: 'usr_left', label: 'Lee Left (not an active member)', disabled: true });
    assert.equal(last(RC.conditionPicks({ field: 'owner_id', operator: 'eq', value: 'usr_gone' }, lists)).label, 'Unknown member (no longer a member)');
    assert.deepEqual(last(RC.conditionPicks({ field: 'stage', operator: 'neq', value: 'Old stage' }, lists)), { value: 'Old stage', label: 'Old stage (not in your stages)', disabled: true });
    assert.equal(RC.conditionPicks({ field: 'stage', operator: 'eq', value: 'proposal' }, lists).value, 'Proposal', 'the engine reads it in any case');
    assert.equal(RC.conditionPicks({ field: 'forecast_category', operator: 'eq', value: 'Best Case' }, lists).options.length, 5);
    assert.equal(RC.conditionPicks({ field: 'arr', operator: 'eq', value: '5' }, lists), null);
    assert.equal(RC.conditionPicks({ field: 'stage', operator: 'contains', value: 'x' }, lists), null);
    assert.equal(last(RC.conditionPicks({ field: 'stage', operator: 'eq', value: 'Proposal ' }, lists)).disabled, true, 'REGRESSION: "Proposal " drawn as a stage it never matches');
    assert.deepEqual(last(RC.updatePicks({ field: 'vertical', value: 'Mining' }, lists)), { value: 'Mining', label: 'Mining (not in your verticals)', disabled: true });
    assert.equal(last(RC.updatePicks({ field: 'territory', value: 'gulf' }, lists)).label, 'gulf (not in your territories)', 'REGRESSION: "gulf" is written on the deal, shown as Gulf');
    assert.equal(RC.updatePicks({ field: 'territory', value: ' Gulf ' }, lists).value, 'Gulf', 'written without its spaces');
    assert.deepEqual(RC.ruleListsOf({ industries: [], verticalMarkets: ['Energy'] }).vertical, ['Energy']);
    assert.equal(RC.updatePicks({ field: 'team', value: 'East' }, lists), null);
    assert.equal(last(RC.updatePicks({ field: 'team', value: 'East' }, { ...lists, team: ['West'] })).label, 'East (not in your teams)', 'each list by its own name');
    assert.equal(RC.updateWords({ field: 'probability', value: '' }, lists), 'Probability: no value yet');
    assert.equal(RC.updateWords({ field: 'territory', value: '' }, lists), 'Territory: None — clears the field');
    assert.equal(RC.conditionWords({ field: 'owner_id', operator: 'exists', value: 'usr_left' }, lists), 'Owner is not empty');
    assert.equal(RC.withOperator({ field: 'stage', operator: 'eq', value: 'Old stage' }, 'neq', lists).value, 'Old stage', 'a held pick stands under another operator');
    const twin = [{ ...KAREN, id: 'usr_new' }];
    const gone = AE.assigneeOptions(twin, { assignedToId: 'usr_karen', assignedTo: 'Karen Smith' });
    assert.deepEqual([gone.value, last(gone).disabled], ['usr_karen', true], 'REGRESSION: the new Karen Smith drawn as the assignee');
    assert.match(last(gone).label, /^Karen Smith \(no longer a member/);
    const words = (p, members = SETTINGS.users) => RC.assigneeWords(p, { members });
    assert.deepEqual([words({}), words({ assignedToId: 'usr_karen', assignedTo: 'Karen Old' })], ["The record's owner (default)", 'Karen Smith']);
    assert.match(words({ assignedTo: 'lee left' }), /^lee left \(not an active member/);
    assert.match(words({ assignedTo: 'Karen Smith' }, [KAREN, { ...LEFT, name: 'Karen Smith' }]), /more than one member has this name/, 'the engine counts one whose access is off');
    assert.match(last(AE.assigneeOptions([], { assignedToId: 'usr_x' })).label, /^Someone \(/);
});

test('RE10 a rule changed since its window opened: the words, the window kept, the list behind it as it is now; an edit that changed nothing sends nothing', async () => {
    const now = { ...RULE, name: 'Follow up (Ann\'s)' };
    const { s, did, menu, step, click } = await open([RULE], (m) => (m === 'PUT' ? res(409, { error: AE.RULE_CHANGED, code: 'stale', automation: now }) : null));
    await menu('Edit'); s.type(s.all((n) => n.type === 'input')[0], 'Mine'); await step('Review'); await click('Save changes');
    assert.ok(s.text().includes(AE.RULE_CHANGED) && s.text().includes('Edit automation'));
    assert.ok(s.text().includes('Follow up (Ann\'s)'), 'REGRESSION: opened again from the old copy, it is refused for ever');
    const same = await open([RULE]);
    await same.menu('Edit'); await same.step('Review'); await same.click('Save changes');
    assert.deepEqual(same.did.sent, []);
    assert.ok(!same.s.text().includes('Edit automation') && did.sent.length === 1);
});

test('RE10b a save whose answer was lost, that landed: put back, it is sent; another edit goes on from it; someone else\'s change is still a refusal', async () => {
    // The server as it is: one rule, held to what each request opened with. The first answer is lost.
    const world = async () => {
        const at = { rule: { ...RULE }, lose: true };
        const w = await open([RULE], (method, body) => {
            if (method !== 'PUT') return null;
            const { id, from, ...asked } = body;
            const same = Object.keys(from).every((k) => AE.sameRulePart(from[k], at.rule[k]));
            if (!same && !Object.keys(asked).every((k) => AE.sameRulePart(asked[k], at.rule[k]))) return res(409, { error: AE.RULE_CHANGED, code: 'stale', automation: at.rule });
            Object.assign(at.rule, asked);
            if (at.lose) { at.lose = false; return res(502, {}); }
            return res(200, { automation: { ...at.rule } });
        });
        await w.menu('Edit');
        const name = (v) => w.s.type(w.s.all((n) => n.type === 'input')[0], v);
        name('B'); await w.step('Review'); await w.click('Save changes');
        assert.ok(w.s.text().includes('may have been saved') && at.rule.name === 'B');
        await w.step('Trigger');
        return { ...w, at, name, open: () => w.s.text().includes('Edit automation') };
    };
    const back = await world();
    back.name(RULE.name); await back.step('Review'); await back.click('Save changes');
    assert.deepEqual([back.at.rule.name, back.open()], [RULE.name, false], 'REGRESSION: closed as saved, the server keeping what was taken back');
    const more = await world();
    more.name('C'); await more.step('Review'); await more.click('Save changes');
    assert.deepEqual([more.at.rule.name, more.open()], ['C', false], 'REGRESSION: their own press said as someone else\'s change');
    const theirs = await world();
    theirs.at.rule.actions = [TASK, TASK];
    theirs.name('C'); await theirs.step('Review'); await theirs.click('Save changes');
    assert.deepEqual([theirs.at.rule.name, theirs.open(), theirs.s.text().includes(AE.RULE_CHANGED)], ['B', true, true]);
});

test('RE10c what a rule holds is what its window shows: no action added to one that has none, no due date it lacks, "40%" as 40, an operator not for the field', async () => {
    const none = await open([{ ...RULE, actions: [] }]);
    await none.menu('Edit'); await none.step('Review'); await none.click('Save changes');
    assert.ok(none.s.text().includes('Add at least one action') && !none.did.sent.length, 'REGRESSION: a task on every event nobody asked for');
    const held = await open([{ ...RULE, conditions: [{ field: 'owner_id', operator: 'contains', value: 'x' }, { field: 'stage', operator: 'like', value: 'x' }],
        actions: [{ type: 'create_task', params: { title: 'T', assignedToId: 'usr_left', assignedTo: 'Lee Left' } }, { type: 'update_field', params: { field: 'probability', value: '40%' } }] }]);
    await held.menu('Edit'); await held.step('Conditions');
    assert.deepEqual([held.offered('Condition 1 operator').at(-1), held.offered('Condition 2 operator').at(-1)], ['contains ( not for this field ) ✕', 'like ( not an operator ) ✕']);
    await held.step('Actions');
    assert.deepEqual([held.s.field('Due in (days)').props.value, held.s.labelled('Value to set').props.value], ['', 40]);
    held.s.type(held.s.field('Due in (days)'), '3'); assert.equal(held.s.field('Due in (days)').props.value, 3);
    held.s.type(held.s.field('Due in (days)'), ''); assert.equal(held.s.field('Due in (days)').props.value, '');
    await held.step('Review');
    assert.ok(held.s.text().includes('→ Lee Left (not an active member'), 'REGRESSION: the review names them as if the task were theirs');
});

test('RE11 SAID: a blank To, a first conversion, a "contains" a rename leaves', async () => {
    const { s, menu, step } = await open([{ ...RULE, triggerEvent: 'lead.created', actions: [{ type: 'send_email', params: { to: ' ' } }] }]);
    assert.ok(s.text().includes('lead created / converted (its first conversion only)'));
    await menu('Edit');
    assert.ok(s.text().includes('Lead converted fires on a lead\'s first conversion only'));
    await step('Review');
    assert.ok(s.text().includes('→ the lead\'s own email, else the record\'s owner. A web-form lead is never emailed — type an address to hear about those'));
    assert.equal(RC.blankToWords('opportunity.won'), 'the record\'s owner');
    const rows = stageRowsOf(SETTINGS.funnelStages), named = (i, name) => { const next = editedRow(rows, rows[i].key, 'name', name); return renameWords(next[i], {}, next); };
    assert.equal(named(1, 'Quote'), 'Renames "Proposal". An automation asking for a stage that contains "Proposal" is not changed: another stage\'s name has it too');
    assert.equal(named(0, 'New'), 'Renames "Lead"');
    assert.equal(named(0, 'Review'), 'Renames "Lead". An automation asking for a stage that contains "Lead" is not changed: "Review" is in another stage\'s name too, so check that automation after saving', 'REGRESSION: the old name blamed');
});

test('RE12 the harness runs this suite', () => {
    assert.match(readFileSync(url('scripts/mutate-import.mjs'), 'utf8'), /^const SUITES = '[^']*\btests\/rule-editor\.test\.mjs\b/m);
});
