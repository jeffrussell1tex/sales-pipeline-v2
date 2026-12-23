// tests/block-types.test.mjs
//
// A time-off block's type is one of its org's (state §0.322; OPEN_ITEMS "Left by §0.321" (a) and (c)). This suite runs the
// rule (src/utils/blockTypes.js: the list as the settings GET answers it, a new type's id, a settings save's long id) and
// RUNS dispatch-schedule-blocks.mjs's create and edit on the gate engine's stand-in database (tests/gates/engine.mjs): a
// create naming no type is refused, a type named anew that the org's list lacks is refused, a type the block holds is never
// asked again. What it does to real rows runs in tests/integration/dispatch-links.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ask, load, ROOT } from './gates/engine.mjs';
import { blockTypesOf, newBlockTypeId, blockTypeIdsRefused, blockTypeIdTooLong, BLOCK_TYPE_ID_MAX, blockTypeTooLong, blockTypeUnstorable } from '../src/utils/blockTypes.js';
import { DEFAULT_SETTINGS } from '../src/utils/settingsDefaults.js';

const G = globalThis.__gates;
G.sql = true;
const handler = await load('dispatch-schedule-blocks');
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const run = async (r, role = 'Admin') => {
    let res;
    const x = await ask(async (e, c) => (res = await handler(e, c)), 'dispatch-schedule-blocks', r, role);
    let body = null;
    try { body = JSON.parse(res?.body); } catch { /* none */ }
    return { ...x, status: res?.statusCode, body, ops: [...G.ops] };
};
const DEFAULT_IDS = DEFAULT_SETTINGS.dispatchBlockTypes.map((t) => t.id);
const NOT_IN_ORG = 'That time-off type is not in your organization — pick one from the list.';

test('§0.322 the list: the saved one (an empty list is no types), else the defaults — as the settings GET answers it', () => {
    assert.deepEqual(blockTypesOf({}).map((t) => t.id), DEFAULT_IDS, 'never saved');
    assert.deepEqual(blockTypesOf({ dispatchBlockTypes: null }).map((t) => t.id), DEFAULT_IDS, 'held as null');
    assert.deepEqual(blockTypesOf(undefined).map((t) => t.id), DEFAULT_IDS, 'no settings row');
    assert.deepEqual(blockTypesOf(null).map((t) => t.id), DEFAULT_IDS);
    assert.deepEqual(blockTypesOf({ dispatchBlockTypes: [] }), [], 'none: no one can be marked unavailable');
    const own = [{ id: 'bt_x', name: 'X' }];
    assert.equal(blockTypesOf({ dispatchBlockTypes: own }), own);
    // the GET reads through it, over the seeds (a key never saved is the seed)
    const s = read('netlify/functions/settings.mjs');
    assert.ok(s.includes('                dispatchBlockTypes:   blockTypesOf(ex),'), 'the GET answers the one rule');
    assert.ok(!s.includes('ex.dispatchBlockTypes             || DEFAULT_SETTINGS.dispatchBlockTypes'), 'its own copy gone');
});

test('§0.322 a new type\'s id: bt_ and 12 hex digits — fits the column — and none the list holds', () => {
    const ids = ['11112222-3333-4444-5555-666677778888', 'aaaabbbb-cccc-dddd-eeee-ffff00001111'];
    let n = 0;
    const uuid = () => ids[n++];
    assert.equal(newBlockTypeId([], uuid), 'bt_111122223333');
    n = 0;
    assert.equal(newBlockTypeId([{ id: 'bt_111122223333' }], uuid), 'bt_aaaabbbbcccc', 'one the list holds is never given again');
    const real = newBlockTypeId(DEFAULT_SETTINGS.dispatchBlockTypes);
    assert.match(real, /^bt_[0-9a-f]{12}$/);
    assert.ok(real.length <= BLOCK_TYPE_ID_MAX, 'fits varchar(30)');
    assert.equal(BLOCK_TYPE_ID_MAX, 30);
    assert.ok(read('db/schema.ts').includes("blockType:   varchar('block_type', { length: 30 })"), 'the column the limit names');
    // the one maker: the Settings panel's Add; no whole UUID left anywhere in the app
    const panel = read('src/Tabs/settings/dispatch/DispatchBlockTypesDetail.jsx');
    assert.ok(panel.includes("setTypes(p => [...p, { id: newBlockTypeId(p), name: n, color: SWATCHES[p.length % SWATCHES.length] }]);"));
    const walk = (d) => readdirSync(d).flatMap((f) => { const p = d + '/' + f; return statSync(p).isDirectory() ? walk(p) : [p]; });
    const src = walk(fileURLToPath(new URL('src', ROOT))).filter((p) => /\.(js|jsx|mjs)$/.test(p));
    assert.ok(src.length > 100, 'the app read');
    assert.deepEqual(src.filter((p) => /'bt_' \+ crypto\.randomUUID\(\)/.test(readFileSync(p, 'utf8'))), [], "'bt_' + a whole UUID: 39 characters");
});

test('§0.322 a settings save naming a time-off type id anew that the column cannot hold is refused; one held is never asked', () => {
    const long = 'bt_' + '0123456789abcdef0123456789abcdef0123';   // 39
    const stored = { dispatchBlockTypes: [{ id: 'bt_pto', name: 'PTO' }, { id: long, name: 'Held long' }] };
    assert.deepEqual(blockTypeIdsRefused({ dispatchBlockTypes: [{ id: 'bt_' + 'x'.repeat(28), name: 'New' }] }, stored), { status: 400, error: blockTypeIdTooLong, field: 'dispatchBlockTypes' });
    assert.equal(blockTypeIdTooLong, "A time-off type's id is at most 30 characters.");
    assert.equal(blockTypeIdsRefused({ dispatchBlockTypes: [{ id: 'bt_' + 'x'.repeat(27), name: 'Thirty' }] }, stored), null, '30 fits');
    assert.equal(blockTypeIdsRefused({ dispatchBlockTypes: [{ id: long, name: 'Held long, renamed' }] }, stored), null, 'one the list holds');
    assert.equal(blockTypeIdsRefused({ companyName: 'X' }, stored), null, 'a save not naming the list');
    assert.equal(blockTypeIdsRefused({ dispatchBlockTypes: null }, stored), null, 'cleared');
    assert.equal(blockTypeIdsRefused({ dispatchBlockTypes: [null, 'x', { name: 'no id' }] }, stored), null, 'entries naming no id ask nothing');
    assert.deepEqual(blockTypeIdsRefused({ dispatchBlockTypes: [{ id: long }] }, {}).field, 'dispatchBlockTypes', 'nothing stored: every id is anew');
    // the settings PUT asks it before any write, beside the lists' links
    const s = read('netlify/functions/settings.mjs');
    const at = s.indexOf('const longTypeId = blockTypeIdsRefused(data, existingExtra);');
    assert.ok(at > 0 && at < s.indexOf('const linked = await checkSettingsLinks(data, existingExtra, orgId);'), 'asked before the links');
    assert.ok(s.includes('if (longTypeId) return { statusCode: longTypeId.status, headers, body: JSON.stringify({ error: longTypeId.error, field: longTypeId.field }) };'));
});

// ── the endpoint, run ────────────────────────────────────────────────────────
const BLOCK = { id: 'x1', orgId: 'org_a', techId: 'tech_1', blockType: 'bt_gone', startDate: '2026-12-01', endDate: '2026-12-01', allDay: true, title: null, notes: null };
// types: the org's saved list (undefined: never saved); held: the block the org holds under x1 (null: none).
const rows = ({ types, held = null } = {}) => (op) => {
    if (op.table === 'settings') return [{ orgId: 'org_a', extra: { dispatchEnabled: true }, ...(types === undefined ? {} : { dispatchBlockTypes: types }) }];
    if (op.table === 'dispatch_technicians') return [{ id: 'tech_1', orgId: 'org_a', userId: 'user_other' }];
    if (op.table === 'dispatch_schedule_blocks') {
        if (op.kind === 'select') return held ? [held] : [];
        if (op.kind === 'insert') return [{ ...op.given }];
        if (op.kind === 'update') return held ? [{ ...held, ...op.given }] : [];
    }
    return [];
};
const create = (extra = {}) => ({ id: 'x1', techId: 'tech_1', startDate: '2026-12-01', endDate: '2026-12-01', allDay: true, ...extra });
const written = (r) => r.ops.filter((o) => o.kind === 'insert' || o.kind === 'update').map((o) => o.given);

test('§0.322 a create names a type of its org: none refused, one the list lacks refused, one it has stored', async () => {
    for (const blockType of [undefined, '', null]) {
        const r = await run({ method: 'POST', qs: {}, body: create(blockType === undefined ? {} : { blockType }), rows: rows() });
        assert.deepEqual([r.status, r.body], [400, { error: 'blockType required', field: 'blockType' }], `none (${blockType})`);
        assert.deepEqual(written(r), [], 'nothing written');
    }
    // 'pto' — the column's old default and the endpoint's — is no type of any org (the defaults are bt_pto ...)
    let r = await run({ method: 'POST', qs: {}, body: create({ blockType: 'pto' }), rows: rows() });
    assert.deepEqual([r.status, r.body], [404, { error: NOT_IN_ORG, field: 'blockType' }]);
    assert.deepEqual(written(r), []);
    r = await run({ method: 'POST', qs: {}, body: create({ blockType: 'bt_pto' }), rows: rows() });
    assert.equal(r.status, 201, 'a default, where the org saved no list');
    assert.equal(written(r)[0].blockType, 'bt_pto');
    r = await run({ method: 'POST', qs: {}, body: create({ blockType: 'bt_pto' }), rows: rows({ types: null }) });
    assert.equal(r.status, 201, 'a list held as null: the defaults');
    r = await run({ method: 'POST', qs: {}, body: create({ blockType: 'bt_pto' }), rows: rows({ types: [{ id: 'bt_own', name: 'Own' }] }) });
    assert.deepEqual([r.status, r.body?.field], [404, 'blockType'], 'the org saved its own list: a default it removed is none of its');
    r = await run({ method: 'POST', qs: {}, body: create({ blockType: 'bt_own' }), rows: rows({ types: [{ id: 'bt_own', name: 'Own' }] }) });
    assert.equal(r.status, 201);
    assert.equal(written(r)[0].blockType, 'bt_own');
    r = await run({ method: 'POST', qs: {}, body: create({ blockType: 'bt_pto' }), rows: rows({ types: [] }) });
    assert.deepEqual([r.status, r.body?.field], [404, 'blockType'], 'no types: none can be named');
    r = await run({ method: 'POST', qs: {}, body: create({ blockType: 7 }), rows: rows() });
    assert.deepEqual([r.status, r.body?.field], [400, 'blockType'], 'no text: no id');
    // the technician first, then the type: a block on another org's technician says so
    r = await run({ method: 'POST', qs: {}, body: create({ techId: 'tech_gone', blockType: 'pto' }), rows: (op) => (op.table === 'dispatch_technicians' ? [] : rows()(op)) });
    assert.deepEqual([r.status, r.body?.field], [404, 'techId']);
    // a create whose id the org holds is answered with its row before the type is asked (§0.291) — a resend of one that landed
    r = await run({ method: 'POST', qs: {}, body: create(), rows: rows({ held: BLOCK }) });
    assert.deepEqual([r.status, r.body?.code, r.body?.block?.id], [409, 'idInUse', 'x1']);
});

test('§0.322 an edit: a type named anew is one of its org\'s; the type the block holds is never asked again; none is refused', async () => {
    const held = { ...BLOCK };   // bt_gone: removed from the list since
    let r = await run({ method: 'PUT', qs: { id: 'x1' }, body: { blockType: 'bt_gone', notes: 'kept' }, rows: rows({ held }) });
    assert.equal(r.status, 200, 'the held type stands');
    assert.equal(written(r)[0].blockType, 'bt_gone');
    assert.ok(!r.ops.some((o) => o.table === 'settings' && o.kind === 'select' && o.fields && 'dispatchBlockTypes' in o.fields), 'the list not read for it');
    r = await run({ method: 'PUT', qs: { id: 'x1' }, body: { blockType: 'bt_sick' }, rows: rows({ held }) });
    assert.equal(r.status, 200, 'a default, named anew');
    assert.equal(written(r)[0].blockType, 'bt_sick');
    r = await run({ method: 'PUT', qs: { id: 'x1' }, body: { blockType: 'sick' }, rows: rows({ held }) });
    assert.deepEqual([r.status, r.body], [404, { error: NOT_IN_ORG, field: 'blockType' }]);
    assert.deepEqual(written(r), [], 'nothing written');
    for (const blockType of ['', null]) {
        r = await run({ method: 'PUT', qs: { id: 'x1' }, body: { blockType }, rows: rows({ held }) });
        assert.deepEqual([r.status, r.body], [400, { error: 'blockType required', field: 'blockType' }], `none (${blockType})`);
        assert.deepEqual(written(r), []);
    }
    r = await run({ method: 'PUT', qs: { id: 'x1' }, body: { blockType: 'bt_sick' }, rows: rows({ held: null }) });
    assert.deepEqual([r.status, r.body], [404, { error: 'Not found' }], 'no block of this org: nothing asked of the list');
    assert.deepEqual(written(r), []);
    // an edit not naming the type asks nothing of it; it reads the block once, for the days and hours it will have (since §0.439)
    r = await run({ method: 'PUT', qs: { id: 'x1' }, body: { notes: 'Back early' }, rows: rows({ held }) });
    assert.equal(r.status, 200);
    assert.equal(r.ops.filter((o) => o.table === 'dispatch_schedule_blocks' && o.kind === 'select').length, 1);
    assert.ok(!('blockType' in written(r)[0]));
});

test('§0.322 review: a type whose id its column cannot hold — on the org\'s list, as a backup restore can land it — is refused in words, before the list is read; never the database\'s 500', async () => {
    const long = 'bt_' + '0123456789abcdef0123456789abcdef0123';   // 39: the old panel's 'bt_' + a whole UUID
    const types = [{ id: 'bt_pto', name: 'PTO' }, { id: long, name: 'Training 2' }];
    const WORDS = { error: blockTypeUnstorable, field: 'blockType' };
    assert.ok(/too long/.test(blockTypeUnstorable) && /Settings → Dispatch → Time off & availability/.test(blockTypeUnstorable), 'says why, and where an Admin fixes it');
    assert.deepEqual([blockTypeTooLong(long), blockTypeTooLong('x'.repeat(30)), blockTypeTooLong('x'.repeat(31)), blockTypeTooLong(7), blockTypeTooLong(null)], [true, false, true, false, false]);
    const asked = (r) => r.ops.some((o) => o.table === 'settings' && o.kind === 'select' && o.fields && 'dispatchBlockTypes' in o.fields);
    let r = await run({ method: 'POST', qs: {}, body: create({ blockType: long }), rows: rows({ types }) });
    assert.deepEqual([r.status, r.body], [400, WORDS], 'REGRESSION — the insert reached a varchar(30) column: a 500');
    assert.deepEqual([written(r), asked(r)], [[], false]);
    r = await run({ method: 'POST', qs: {}, body: create({ blockType: 'x'.repeat(30) }), rows: rows({ types: [{ id: 'x'.repeat(30), name: 'At the limit' }] }) });
    assert.equal(r.status, 201, 'thirty characters: the column holds it');
    r = await run({ method: 'PUT', qs: { id: 'x1' }, body: { blockType: long }, rows: rows({ types, held: { ...BLOCK } }) });
    assert.deepEqual([r.status, r.body], [400, WORDS]);
    assert.deepEqual([written(r), asked(r), r.ops.some((o) => o.table === 'dispatch_schedule_blocks')], [[], false, false], 'nothing read, nothing written');
    // asked after none, so a block with no type still says so; a create that landed is still its row first (§0.291)
    const s = read('netlify/functions/dispatch-schedule-blocks.mjs');
    for (const pad of ['            ', '                ']) {
        const none = `\n${pad}if (noType(data.blockType)) return typeRequired();`, longer = `\n${pad}if (blockTypeTooLong(data.blockType)) return typeUnstorable();`;
        assert.ok(s.includes(none + longer),`${pad.length}: the length straight after none`);
    }
    r = await run({ method: 'POST', qs: {}, body: create({ blockType: long }), rows: rows({ types, held: BLOCK }) });
    assert.deepEqual([r.status, r.body?.code], [409, 'idInUse']);
});

test('§0.322 the reads are the org\'s: the block by its id in the org, the list from the org\'s settings row alone', async () => {
    const r = await run({ method: 'PUT', qs: { id: 'x1' }, body: { blockType: 'bt_sick' }, rows: rows({ held: { ...BLOCK } }) });
    const sqls = r.ops.filter((o) => o.kind === 'select' && o.sql).map((o) => o.sql()).filter(Boolean);
    const list = sqls.find((q) => q.text.includes("->'dispatchBlockTypes'"));
    assert.ok(list && /where "settings"\."org_id" = \$\d/.test(list.text) && list.params.includes('org_a'), 'the list: this org\'s row');
    const block = sqls.find((q) => q.text.includes('from "dispatch_schedule_blocks"'));
    assert.ok(block && block.text.includes('"dispatch_schedule_blocks"."org_id" = $') && block.params.includes('org_a') && block.params.includes('x1'), 'the block: by its id, in the org');
});
