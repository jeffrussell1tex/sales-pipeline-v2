// tests/written-selects.test.mjs
//
// The selects that WROTE what they misread (state §0.327, guide §18b159; OPEN_ITEMS "Left by §0.320" (a) and (f); Jeff,
// 3 Dec: "The written three", "Show it, refuse save", "Ask before saving", "X (not in your …)").
//   - Automations: switching a rule's trigger kept its conditions; the field select drew only the new trigger's fields, so
//     a condition on Stage under a lead trigger showed as the first field while the save kept Stage — and the engine,
//     reading a field the event does not carry, never matched. An operator the engine does not know read every event as a
//     match while the select showed "equals". Now each is drawn as itself, greyed, the Save refused naming the condition,
//     and the server refuses one named anew (a field or operator the stored rule holds under its trigger stands).
//   - Approval tiers: a tier holding a role off the approving roles (a restored 'VP'), or a person by anything but a
//     member's app id, was cleared by cleanApprovalTiers on every save of the panel — and a tier with no approver needs
//     no approval, so a save of anything else opened the band. Now the role is drawn greyed and the save is refused,
//     naming the tier, on the page and on the server — never cleared.
//   - Job categories & types: removing a category left the new-type composer on its id, and Add stored it — a type no
//     category lists. Now Add takes only a listed category, the composer lets a removed one go, a type's held category is
//     drawn greyed, and the server refuses a category named anew that the list the save leaves lacks.
// And the Automations panel's other selects draw what they hold: an operator, an update's entity and field, a task's
// priority. What the writes store is run on the test database (tests/integration/written-selects.itest.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const code = (p) => read(p).split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const before = (s, a, b, why) => assert.ok(s.includes(a) && s.includes(b) && s.indexOf(a) < s.indexOf(b), why || `${a.slice(0, 70)} before ${b.slice(0, 70)}`);
const inOrder = (s, lines) => { for (let i = 1; i < lines.length; i++) before(s, lines[i - 1], lines[i]); };
const E = await import('../src/utils/automationEvents.js').catch(() => ({}));
const Q = await import('../src/utils/quoteRules.js').catch(() => ({}));
const J = await import('../src/utils/jobTypeCategories.js').catch(() => ({}));
const fn = (mod, file, name) => { assert.equal(typeof mod[name], 'function', `${file} ${name}`); return mod[name]; };

test("WS1 a rule's conditions: a field its trigger lacks, or an operator the engine does not know, refused in words; held ones stand", () => {
    const refusal = fn(E, 'src/utils/automationEvents.js', 'conditionRefusal');
    const refused = fn(E, 'src/utils/automationEvents.js', 'conditionsRefused');
    const ops = E.CONDITION_OPERATORS;
    assert.deepEqual(ops?.map((o) => o.value), ['eq', 'neq', 'contains', 'gt', 'lt', 'gte', 'lte', 'exists'], "every operator the engine reads is offered (the editor offered six)");
    assert.deepEqual(ops.map((o) => o.label), ['equals', 'does not equal', 'contains', 'greater than', 'less than', 'at least', 'at most', 'is not empty']);
    // The engine's own list: evalCondition's cases.
    const engine = read('netlify/functions/dispatch-automations.mjs');
    for (const o of ops) assert.ok(engine.includes(`case '${o.value}':`), `the engine reads ${o.value}`);
    const lead = 'lead.created', deal = 'opportunity.stage_changed';
    assert.equal(refusal({ field: 'stage', operator: 'eq', value: 'Won' }, deal), null, "a deal trigger's own field");
    assert.equal(refusal({ field: 'stage', operator: 'eq', value: 'Won' }, lead), 'Stage is not a field of this trigger — pick another field or remove the condition',
        'REGRESSION: a trigger switched kept Stage — shown as the first field, saved as Stage, never matched');
    assert.equal(refusal({ field: 'no_such', operator: 'eq' }, lead), 'no_such is not a field of this trigger — pick another field or remove the condition', 'a field no trigger has: its key');
    assert.equal(refusal({ field: '', operator: 'eq' }, lead), 'No field is not a field of this trigger — pick another field or remove the condition');
    assert.equal(refusal({ field: 'email', operator: 'gte' }, lead), null, 'gte is the engine\'s');
    assert.equal(refusal({ field: 'email', operator: 'like' }, lead), '"like" is not an operator — pick one', 'REGRESSION: the engine read every event as a match');
    assert.equal(refusal({ field: 'email' }, lead), '"" is not an operator — pick one');
    assert.equal(refusal('stage', lead), 'this is not a condition — remove it');
    assert.equal(refusal(null, lead), 'this is not a condition — remove it');
    // Held: under the trigger the stored rule has, a field or operator one of its conditions holds is never asked again.
    assert.equal(refusal({ field: 'stage', operator: 'like' }, lead, [{ field: 'stage', operator: 'like' }]), null);
    assert.equal(refusal({ field: 'stage', operator: 'eq' }, lead, [{ field: 'other', operator: 'like' }]), 'Stage is not a field of this trigger — pick another field or remove the condition');
    assert.equal(refusal({ field: 'stage', operator: 'eq' }, lead, [null, 'x', { field: 'stage', operator: 'eq' }]), null, 'a stored entry that is no condition holds nothing, and breaks nothing');
    // The list.
    assert.equal(refused([], lead), null);
    assert.deepEqual(refused('x', lead), { error: 'Conditions must be a list.', field: 'conditions' });
    assert.deepEqual(refused(null, lead), { error: 'Conditions must be a list.', field: 'conditions' });
    assert.deepEqual(refused([{ field: 'email', operator: 'eq' }, { field: 'stage', operator: 'eq' }], lead),
        { error: 'Condition 2: Stage is not a field of this trigger — pick another field or remove the condition.', field: 'conditions' }, 'the first refused, by its place');
    const stored = { triggerEvent: lead, conditions: [{ field: 'stage', operator: 'eq', value: 'x' }] };
    assert.equal(refused([{ field: 'stage', operator: 'eq', value: 'y' }], lead, stored), null, 'held under the same trigger: stands, its value edited');
    assert.deepEqual(refused([{ field: 'stage', operator: 'eq' }], 'lead.converted', stored)?.field, 'conditions', 'a trigger changed asks every one');
    assert.deepEqual(refused([{ field: 'stage', operator: 'eq' }], lead, { triggerEvent: lead, conditions: 'x' })?.field, 'conditions', 'a stored list that is no list holds nothing');
    // The field's label, whichever trigger carries it.
    const label = fn(E, 'src/utils/automationEvents.js', 'fieldLabelOf');
    assert.equal(label('days_overdue'), 'Days overdue');
    assert.equal(label('zzz'), 'zzz');
    assert.equal(label(undefined), 'No field');
    assert.equal(label('score'), 'score', "(the review) a key two triggers label apart ('Win chance (%)', 'Lead score') is named by itself, never by the wrong one");
    // (The review) A trigger named after an Object.prototype key is a trigger of no fields — refused in words, never a throw (a 500).
    for (const t of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
        assert.deepEqual(E.conditionFields(t), [], t);
        assert.equal(refusal({ field: 'x', operator: 'eq' }, t), 'x is not a field of this trigger — pick another field or remove the condition', t);
    }
    // (The review) What every event carries — its record's id and owner, which the editor does not offer — the engine reads:
    // a condition on one runs, so it is no refusal; drawn held with words that say so. Read off the builders themselves.
    const carried = fn(E, 'src/utils/automationEvents.js', 'conditionCarries');
    assert.deepEqual(E.EVENT_KEYS, ['id', 'owner_id']);
    const built = { opportunity: E.dealEventData({}), lead: E.leadEventData({}), task: E.taskEventData({}) };
    for (const t of E.AUTOMATION_TRIGGERS) {
        const offered = E.conditionFields(t.value).map((f) => f.key);
        assert.deepEqual(Object.keys(built[t.entity]).filter((k) => !offered.includes(k)), ['id', 'owner_id'], `${t.value}: the keys its events carry that it does not offer`);
        for (const k of E.EVENT_KEYS) assert.equal(carried(t.value, k), true, `${t.value} carries ${k}`);
    }
    assert.equal(carried(deal, 'stage'), true);
    assert.equal(carried(lead, 'stage'), false);
    assert.equal(carried('no.such', 'id'), false, 'no trigger of that name fires: it carries nothing');
    assert.equal(carried('constructor', 'id'), false);
    assert.equal(refusal({ field: 'owner_id', operator: 'eq', value: 'usr_bob' }, deal), null, 'REGRESSION (the review): a rule matching its owner refused as "not a field", though it runs');
    assert.equal(refusal({ field: 'id', operator: 'exists' }, lead), null);
    assert.equal(refusal({ field: 'owner_id', operator: 'eq' }, 'no.such'), 'owner_id is not a field of this trigger — pick another field or remove the condition');
    const heldWords = fn(E, 'src/utils/automationEvents.js', 'heldFieldLabel');
    assert.equal(heldWords('owner_id', deal), 'owner_id (not offered here — the rule still reads it)');
    assert.equal(heldWords('stage', lead), 'Stage (not a field of this trigger)');
    assert.equal(heldWords(undefined, lead), 'No field (not a field of this trigger)');
});

test("WS2 an approval tier's approver a save would clear unseen: refused naming the tier, in either mode; what the cleaner keeps stands", () => {
    const refusal = fn(Q, 'src/utils/quoteRules.js', 'approverRefusal');
    const tier = (o) => ({ id: 't1', label: 'VP', maxDiscount: 1, ...o });
    assert.equal(refusal([tier({ approverRole: 'Manager', backupRole: 'Admin' })], 'role'), null);
    assert.equal(refusal([tier({ approverRole: null })], 'role'), null, 'none: a tier that needs no approval, chosen');
    assert.equal(refusal([tier({ approverRole: 'VP' })], 'role'), 'Tier "VP": "VP" is not a role that approves quotes — choose Manager, Admin or No approval needed.',
        'REGRESSION: cleanApprovalTiers stored none — the band then needed no approval at all');
    assert.equal(refusal([tier({ approverRole: 'manager' })], 'role'), 'Tier "VP": "manager" is not a role that approves quotes — choose Manager, Admin or No approval needed.', 'exactly, as the cleaner reads');
    assert.equal(refusal([tier({ approverRole: 'Manager', backupRole: 'CFO' })], 'role'), 'Tier "VP": the backup "CFO" is not a role that approves quotes — choose Manager, Admin or No backup.');
    assert.equal(refusal([tier({ approverRole: 'Manager', backupRole: 'Manager' })], 'role'), null, 'a backup that is the approver: no loss');
    assert.equal(refusal([tier({ approverRole: null, backupRole: 'CFO' })], 'role'), null, 'a backup with no approver: no approval needed either way');
    assert.equal(refusal([tier({ approverUserId: 'usr_1' })], 'person'), null);
    assert.equal(refusal([tier({ approverUserId: 'user_clerk1' })], 'person'), 'Tier "VP": its approver is not a member of this workspace — choose an approver, or No approval needed.');
    assert.equal(refusal([tier({ approverUserId: 'usr_1', backupUserId: 'user_clerk2' })], 'person'), 'Tier "VP": its backup is not a member of this workspace — choose a backup, or No backup.');
    // The mode's own keys only: the other mode's are dropped by design (a mode switch, the page's chooseMode).
    assert.equal(refusal([tier({ approverRole: 'VP' })], 'person'), null);
    assert.equal(refusal([tier({ approverUserId: 'junk' })], 'role'), null);
    assert.equal(refusal([tier({ approverRole: 'VP' })], null), null, 'no mode: the old free text');
    assert.equal(refusal(null, 'role'), null);
    // A tier with no label: named as the cleaner names it.
    assert.equal(refusal([{ approverRole: 'VP' }, { label: 'Top', approverRole: 'Boss' }], 'role'), 'Tier "Tier 1": "VP" is not a role that approves quotes — choose Manager, Admin or No approval needed.');
});

test("WS3 a job type's category named anew is one of the categories as the save leaves them; the one a type holds stands", () => {
    const refused = fn(J, 'src/utils/jobTypeCategories.js', 'jobTypeCategoriesRefused');
    const cats = [{ id: 'cat_hvac', name: 'HVAC' }, { id: 'cat_pl', name: 'Plumbing' }];
    const words = (name) => ({ status: 400, field: 'dispatchJobTypes', error: `Job type "${name}": its category is not one of your job categories — pick one from the list, or All categories.` });
    assert.equal(refused([{ id: 'jt_1', name: 'Tune-up', categoryId: 'cat_hvac' }, { id: 'jt_2', name: 'Any', categoryId: null }, { id: 'jt_3', name: 'Blank', categoryId: '' }, { id: 'jt_4', name: 'None' }], [], cats), null);
    assert.deepEqual(refused([{ id: 'jt_1', name: 'Tune-up', categoryId: 'cat_gone' }], [], cats), words('Tune-up'),
        'REGRESSION: the composer kept a removed category and Add stored it');
    assert.deepEqual(refused([{ id: 'jt_1', name: ' ', categoryId: 7 }], [], cats), words('jt_1'), 'no text: refused, named by its id');
    // Held: the stored type of its id, the same category.
    const stored = [{ id: 'jt_1', name: 'Old', categoryId: 'cat_gone' }];
    assert.equal(refused([{ id: 'jt_1', name: 'Renamed', categoryId: 'cat_gone' }], stored, cats), null, 'held: stands');
    assert.deepEqual(refused([{ id: 'jt_9', name: 'Copy', categoryId: 'cat_gone' }], stored, cats), words('Copy'), "another type's category is no hold");
    assert.deepEqual(refused([{ id: 'jt_1', name: 'Old', categoryId: 'cat_hvac' }], stored, [{ id: 'cat_pl' }]), words('Old'), 'a held one changed is named anew');
    // (The review) Held by the pair, every stored entry's: types stored with one id twice, or with none, keep their categories.
    const twice = [{ id: 'jt_x', name: 'A', categoryId: 'cat_g1' }, { id: 'jt_x', name: 'B', categoryId: 'cat_g2' }];
    assert.equal(refused(twice, twice, cats), null, 'REGRESSION (the review): an unchanged list refused — the last of an id held, the first lost');
    const idless = [{ name: 'A', categoryId: 'cat_g1' }, { name: 'B', categoryId: 'cat_g2' }];
    assert.equal(refused(idless, idless, cats), null);
    assert.deepEqual(refused([{ id: 'jt_x', name: 'A', categoryId: 'cat_g3' }], twice, cats), words('A'), 'a category no entry of its id holds is named anew');
    // What is no list is none of this rule's (the list's shape is listShapeRefused's).
    assert.equal(refused('x', [], cats), null);
    assert.equal(refused([null, 'x'], [], cats), null);
    assert.deepEqual(refused([{ id: 'jt_1', name: 'T', categoryId: 'cat_hvac' }], [], 'x'), words('T'), 'categories that are no list hold none');
});

test('WS4 the server: each refused before anything is written, in the org, a held one never asked', () => {
    const auto = code('netlify/functions/automations.mjs');
    assert.ok(auto.includes("import { checkLinks } from './_links.mjs';"));
    assert.ok(auto.includes("import { conditionsRefused } from '../../src/utils/automationEvents.js';"));
    inOrder(auto, [
        "if (event.httpMethod === 'POST') {",
        'const conditions = data.conditions == null ? [] : data.conditions;',
        'const badConditions = conditionsRefused(conditions, data.triggerEvent.trim());',
        'if (badConditions) return { statusCode: 400, headers, body: JSON.stringify(badConditions) };',
        'const assigned = await checkLinks(RULE_LINKS, { actions: assigneesOf(data.actions) }, null, orgId);',
        'triggerEvent: data.triggerEvent.trim(),\n                conditions,\n',
        "if (event.httpMethod === 'PUT') {",
        "if (['actions', 'triggerEvent', 'conditions'].some((k) => k in data)) {",
        '[held] = await db.select({ actions: automations.actions, triggerEvent: automations.triggerEvent, conditions: automations.conditions }).from(automations)',
        ".where(and(eq(automations.orgId, orgId), eq(automations.id, data.id))).limit(1);",
        "if (!held) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };",
        "if ('actions' in data) {",
        "const badConditions = 'triggerEvent' in data || 'conditions' in data ? conditionsRefused('conditions' in data ? data.conditions : held.conditions, 'triggerEvent' in data ? data.triggerEvent : held.triggerEvent, held) : null;",
        'held) : null;\n            if (badConditions) return { statusCode: 400, headers, body: JSON.stringify(badConditions) };',
        'const updates = { updatedAt: new Date() };',
    ]);
    assert.ok(!auto.includes('conditions:   Array.isArray(data.conditions) ? data.conditions : [],'), 'REGRESSION: a create coerced any conditions it could not read to none');
    const st = code('netlify/functions/settings.mjs');
    assert.ok(st.includes("import { jobTypeCategoriesRefused } from '../../src/utils/jobTypeCategories.js';"));
    assert.ok(/import \{[^}]*\bapproverRefusal\b[^}]*\} from '\.\.\/\.\.\/src\/utils\/quoteRules\.js';/.test(st), 'settings.mjs imports approverRefusal');
    inOrder(st, [
        "return { statusCode: 400, headers, body: JSON.stringify({ error: 'Choose who approves: by role or by person.' }) };",
        "const offApprover = approverRefusal('approvalTiers' in data ? data.approvalTiers : existingExtra.approvalTiers, mode);",
        "if (offApprover) return { statusCode: 400, headers, body: JSON.stringify({ error: offApprover, field: 'approvalTiers' }) };",
        "const tiers = cleanApprovalTiers('approvalTiers' in data ? data.approvalTiers : existingExtra.approvalTiers, mode);",
    ]);
    inOrder(st, [
        'if (badTemplateLevel) return',
        "const badCategory = 'dispatchJobTypes' in data ? jobTypeCategoriesRefused(data.dispatchJobTypes, existingExtra.dispatchJobTypes, 'dispatchTrades' in data ? data.dispatchTrades : existingExtra.dispatchTrades) : null;",
        'if (badCategory) return { statusCode: badCategory.status, headers, body: JSON.stringify({ error: badCategory.error, field: badCategory.field }) };',
        'const linked = await checkSettingsLinks(data, existingExtra, orgId);',
        "...('dispatchJobTypes' in data && !('dispatchTrades' in data) ? ['dispatchTrades'] : [])",
        'const compared = [...new Set([...Object.keys(newRevs), ...sentKeys, ...readAlso])];',
    ]);
});

// The screens.
const require = createRequire(import.meta.url);
const built = (entry) => {
    const out = buildSync({ stdin: { contents: entry, resolveDir: fileURLToPath(ROOT), loader: 'jsx' }, bundle: true, write: false, format: 'cjs',
        jsx: 'transform', external: ['react', 'react-dom'], loader: { '.js': 'jsx' }, banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)(require, m, m.exports);
    return m.exports;
};

test("WS5 the Approval tiers: a role a tier holds off the list drawn as itself, greyed, only where held — RENDERED; the save refused before it is cleaned", () => {
    const { ApproverSelect } = built("export { ApproverSelect } from './src/Tabs/settings/quoting/ApprovalTiersDetail.jsx';");
    const html = (props) => renderToStaticMarkup(createElement(ApproverSelect, { mode: 'role', people: [], placeholder: 'No approval needed', onChange: () => {}, ...props }));
    const held = html({ value: 'VP' });
    assert.match(held, /<option value="VP" disabled="" selected="">VP \(not a role that approves\)<\/option>/, "REGRESSION: shown as 'No approval needed' while the tier needed an Admin");
    assert.match(held, /<option value="Manager">Manager<\/option>/);
    assert.ok(!html({ value: 'Manager' }).includes('not a role'), 'a listed role: no held option');
    assert.ok(!html({ value: '' }).includes('not a role'), 'none: no held option');
    assert.ok(!html({ value: '__none__', offerNone: true }).includes('not a role'), "'No approval needed' is no held role");
    const s = code('src/Tabs/settings/quoting/ApprovalTiersDetail.jsx');
    inOrder(s, [
        "if (mode === 'person' && tiers.some(t => needsChoice.has(t.id) && !t.approverUserId)) {",
        'const offApprover = approverRefusal(tiers, mode);',
        'if (offApprover) { refusedHere.current = offApprover; setSaveError(offApprover); throw new Error(offApprover); }',
        'const clean = cleanApprovalTiers(tiers, mode);',
        'const answer = await putSettings({ approvalTiers: clean, approvalRouting: mode }, opened);',
    ]);
});

test('WS6 the Automations editor: each select draws what it holds, greyed; the save refused while a condition cannot run as shown', () => {
    const s = code('src/Tabs/settings/integrations/AutomationsDetail.jsx');
    assert.ok(!/\nconst CONDITION_OPERATORS = \[/.test(s), "the engine's list, never a copy of six");
    assert.ok(/import \{[^}]*\bCONDITION_OPERATORS\b[^}]*\bconditionsRefused\b[^}]*\} from '\.\.\/\.\.\/\.\.\/utils\/automationEvents\.js';/.test(s), 'imports the rule');
    assert.ok(/import \{[^}]*\bheldFieldLabel\b[^}]*\} from '\.\.\/\.\.\/\.\.\/utils\/automationEvents\.js';/.test(s), "imports the held field's words");
    for (const x of [
        // (The review) Each select always holds a string — a condition stored with no field or operator is drawn held,
        // never left uncontrolled showing the first option (whose pick would fire no change).
        "<select value={c.field ?? ''} onChange={e => setCond(i,'field',e.target.value)} style={sel}>",
        "<select value={c.operator ?? ''} onChange={e => setCond(i,'operator',e.target.value)} style={sel}>",
        "{!conditionFields(trigger).some(f => f.key === c.field) && <option value={String(c.field ?? '')} disabled>{heldFieldLabel(c.field, trigger)}</option>}",
        "{!CONDITION_OPERATORS.some(o => o.value === c.operator) && <option value={String(c.operator ?? '')} disabled>{String(c.operator ?? '') || 'None'} (not an operator)</option>}",
        "{action.params.priority && !TASK_PRIORITIES.includes(action.params.priority) && <option value={action.params.priority} disabled>{action.params.priority} (not a task priority — tasks are made Medium)</option>}",
        "{(action.params.entity || 'opportunity') !== 'opportunity' && <option value={action.params.entity} disabled>{action.params.entity} (not a record a rule updates)</option>}",
        "{action.params.field && !UPDATABLE_FIELD_OPTIONS.some(f => f.key === action.params.field) && <option value={action.params.field} disabled>{action.params.field} (not a field a rule sets)</option>}",
        '{conditionRefusal(c, trigger) && <span style={{ color:T.danger, fontFamily:T.sans }}> — {conditionRefusal(c, trigger)}</span>}',
    ]) assert.ok(s.includes(x), x);
    inOrder(s, [
        "if (!name.trim()) { setError('Name is required'); return; }",
        'const badConditions = conditionsRefused(conditions, trigger);',
        'if (badConditions) { setError(badConditions.error); setStep(2); return; }',
        "const res  = await dbFetch('/.netlify/functions/automations', {",
    ]);
    assert.ok(s.includes('{TASK_PRIORITIES.map(p => <option key={p}>{p}</option>)}'), "the engine's priorities");
});

test("WS7 Job categories & types: Add takes only a listed category; a removed one leaves the composer; a type's held category drawn greyed", () => {
    const s = code('src/Tabs/settings/dispatch/DispatchJobTypesDetail.jsx');
    assert.ok(s.includes("setTypes(p => [...p, { id: uid('jt'), name: n, categoryId: cats.some(c => c.id === newType.categoryId) ? newType.categoryId : null }]);"),
        'REGRESSION: Add stored the composer\'s category whatever the list held');
    inOrder(s, [
        'const removeCat = (id) => {',
        'setTypes(p => p.map(t => t.categoryId === id ? { ...t, categoryId: null } : t));',
        "setNewType(p => (p.categoryId === id ? { ...p, categoryId: '' } : p));\n        touch();\n    };",
    ]);
    assert.ok(s.includes("{t.categoryId && !cats.some(c => c.id === t.categoryId) && <option value={t.categoryId} disabled>{t.categoryId} (not in your job categories)</option>}"));
    // This suite grades the batch's harness entries: it is in SUITES.
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/written-selects.test.mjs'), 'SUITES runs this file');
});

// §0.342 (design §8, WS8): an export schedule's window writes what its selects hold — its save asks the server's own rule
// first (exportScheduleRefusal over scheduleSaveDecided), naming the field; a held value an untouched Save leaves out is
// never asked (the server's "a value as stored is never asked again").
test('WS8 the export schedule window: its save asks the server\'s rule before it sends; a value named anew off the list refused naming its field; a held one untouched never asked', async () => {
    const X = await import('../src/utils/exportSchedule.js');
    const s = code('src/Tabs/settings/data/ExportDetail.jsx');
    inOrder(s, ['    const handleSave = async () => {', 'const r = exportScheduleRefusal(body, existing || null, { roster, me });', 'if (r) { setRefusal(r); return; }', 'const why = await onSave(body, newId);']);
    const ME = [{ id: 'usr_me', clerkUserId: 'user_me', name: 'Ann', role: 'Admin', active: true, email: 'ann@example.test' }];
    const HELD = { id: 'sch_1', name: 'Old', scope: 'quotes', format: 'csv', destination: 'webhook', frequency: null, weekday: null, dayOfMonth: null, timeUtc: null,
        cadence: 'Weekly · Fridays 22:00 UTC', recipientIds: [], enabled: false, createdBy: 'user_me' };
    assert.equal(X.exportScheduleRefusal({ id: 'sch_1', name: 'Renamed' }, HELD, { roster: ME, me: 'usr_me' }), null, 'a held value untouched is never asked');
    assert.deepEqual(X.exportScheduleRefusal({ id: 'sch_1', destination: 'download' }, HELD, { roster: ME, me: 'usr_me' }),
        { field: 'destination', words: 'Destination: "download" (not offered — a scheduled export is stored and its Admins emailed a link).' });
    assert.deepEqual(X.exportScheduleRefusal({ id: 'sch_1', scope: 'quotes2' }, HELD, { roster: ME, me: 'usr_me' }).field, 'scope');
    assert.deepEqual(X.exportScheduleRefusal({ id: 'sch_1', frequency: 'Hourly' }, HELD, { roster: ME, me: 'usr_me' }).field, 'frequency');
});
