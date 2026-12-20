// tests/column-fit.test.mjs — THE GUARD for text that fits its column (state §0.335; guide §18b166; OPEN_ITEMS §1 item
// 7.2, "Left by §0.331" (a); Jeff, 7 Dec: "All 19 text cases (Recommended)", "Cut it to fit (Recommended)", "Refuse at
// Settings save (Recommended)", "Refuse in words (Recommended)").
//
// A varchar(n) holds at most n characters, and a longer write fails whole: a 500 with no reason, a rule's run an error,
// a merge or an upload that can never land. Until §0.335 text the app built, merged or copied went in unheld — a rule's
// default task title, a contact merge's log names, a document link's record name, a quote's "<deal> v1", a report's
// "(copy)", a converted lead's deal name, an inbound sender as author, a Settings list's names copied onto members,
// accounts and claims — and two typed values were combined or capped wrong: a member's First + Last, and a rule's
// update_field value for Vertical, Territory or Team (capped at 500, each column 255).
//   RULE      charCount, fitText, fitWithTail and fitColumn run — a character as Postgres counts one, a pair never split
//   SCHEMA    every length a screen or a pure module cuts or refuses to is the column's in db/schema.ts, and every
//             COLUMN_MAX key a file of src/ names is one the module holds (the rails' maxLength among them)
//   SETTINGS  listNamesRefused: a name named anew longer than its column refused, naming the list; a held one stands
//   FIELD     updateFieldPatch and updateFieldsRefused: Vertical, Territory and Team over 255 refused, a held one stands
//   MEMBER    memberNameDecided: First + Last over 255 refused in words; a name the stored row makes is cut
//   IMPORT    the old dispatch lists' import cuts the names, types and plates it copies (it runs: a pure module)
//   SITES     each of the nineteen, and the review's own (industries, buyer personas, a quote's name at the server), is
//             cut, refused or said where it is written — pinned by scan (the endpoints import db/index.js and cannot load
//             under `npm test`, §18b23)
//   SCAN      every .values(), .set() and .onConflictDoUpdate() in netlify/functions: a value built from parts (a
//             template, a `+`, a join or concat — through `||`, `??`, `?:`, trim, case, or a name's bindings) into a
//             varchar column is fitColumn's of that very column, or named with why it fits. Its reach, stated: it reads
//             the object literals handed to the write — the object, an array of them, a `.map` arrow's, a spread of a
//             literal or of a name bound to one — and a table by its name, a name bound to it, or a module's member. A row
//             built ELSEWHERE (a sanitize(), another module's builder such as taskFromAction, a parameter) and a value
//             read off a member (`row.title`) are not seen: those sites are held by SITES, each by its own pin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import {
    charCount, fitText, fitWithTail, fitColumn, COLUMN_MAX, LIST_NAME_LIMITS, listNamesRefused, listNameTooLong,
    memberNameDecided, MEMBER_NAME_TOO_LONG,
} from '../src/utils/columnFit.js';
import { updateFieldPatch, updateFieldsRefused, STRING_FIELD_MAX, UPDATABLE_OPPORTUNITY_FIELDS } from '../src/utils/automationEvents.js';
import { plannedVehicleImports, plannedEquipmentImports } from '../src/utils/legacyDispatchImport.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
// Code without its comments: /* */ blocks, then // lines — a pin is never met in a comment.
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
// An import pinned as a whole line of code (a comment after it set aside).
const imports = (src, line) => code(src).split('\n').some((l) => l.replace(/\s+\/\/.*$/, '') === line);
const count = (s, needle) => s.split(needle).length - 1;
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, a); const j = s.indexOf(b, i + a.length); assert.ok(j > i, b); return s.slice(i, j); };
const before = (s, a, b) => assert.ok(s.includes(a) && s.includes(b) && s.indexOf(a) < s.indexOf(b), `${a} before ${b}`);
const EMOJI = '\u{1F600}';   // one character, two UTF-16 units

// ── The schema, read as text (db/schema.ts is TypeScript; `npm test` runs plain node) ──────────────────────────────────
// table const → { sql, cols: key → { sql, length } }; a varchar's length, a text column none.
function schemaTables(src) {
    const out = new Map();
    const starts = [...src.matchAll(/export const (\w+)\s*=\s*pgTable\(\s*'(\w+)'/g)].map((m) => ({ name: m[1], sql: m[2], at: m.index }));
    starts.forEach((t, i) => {
        const body = src.slice(t.at, i + 1 < starts.length ? starts[i + 1].at : src.length);
        const cols = new Map();
        for (const c of body.matchAll(/(\w+)\s*:\s*varchar\(\s*'(\w+)'\s*,\s*\{\s*length\s*:\s*(\d+)/g)) cols.set(c[1], { sql: c[2], length: Number(c[3]) });
        out.set(t.name, { sql: t.sql, cols });
    });
    return out;
}
const SCHEMA_CODE = code(read('db/schema.ts'));
const TABLES = schemaTables(SCHEMA_CODE);
const bySqlName = new Map([...TABLES.values()].flatMap((t) => [...t.cols.values()].map((c) => [`${t.sql}.${c.sql}`, c.length])));

// ── RULE ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('RULE: charCount counts characters as Postgres does — a surrogate pair is one, a lone half one', () => {
    assert.equal(charCount('abc'), 3);
    assert.equal(charCount(EMOJI + 'a'), 2);
    assert.equal(charCount('\uD83D'), 1);
    assert.equal(charCount(''), 0);
    assert.equal(charCount(null), 0);
    assert.equal(charCount(undefined), 0);
    assert.equal(charCount(12345), 5);
});

test('RULE: fitText cuts to at most max characters, never splitting a pair; null and undefined stand', () => {
    assert.equal(fitText('abcdef', 3), 'abc');
    assert.equal(fitText('abc', 3), 'abc');
    assert.equal(fitText('ab', 3), 'ab');
    assert.equal(fitText(EMOJI.repeat(4), 3), EMOJI.repeat(3));
    assert.equal(fitText('a' + EMOJI + 'b', 2), 'a' + EMOJI);
    assert.equal(fitText(EMOJI.repeat(2), 2), EMOJI.repeat(2));   // four units, two characters: fits whole
    assert.equal(fitText(null, 3), null);
    assert.equal(fitText(undefined, 3), undefined);
    assert.equal(fitText('', 3), '');
    assert.equal(fitText(1234, 2), '12');
    assert.equal(fitText('abc', 0), '');
});

test('RULE: fitWithTail keeps the whole tail and cuts the base so the two fit', () => {
    assert.equal(fitWithTail('abcdef', ' v1', 6), 'abc v1');
    assert.equal(fitWithTail('ab', ' v1', 6), 'ab v1');
    assert.equal(fitWithTail('abc', ' v1', 6), 'abc v1');
    assert.equal(charCount(fitWithTail('x'.repeat(500), ' v10', 500)), 500);
    assert.ok(fitWithTail('x'.repeat(500), ' v10', 500).endsWith(' v10'));
    assert.equal(fitWithTail(EMOJI.repeat(5), ' (copy)', 9), EMOJI.repeat(2) + ' (copy)');
    assert.equal(fitWithTail(null, ' v1', 10), ' v1');
    assert.equal(fitWithTail('abc', 'toolong', 3), 'toolong');   // a tail longer than the column: the base gives way whole
});

test('RULE: fitColumn cuts to a column\'s own length; a column with none (text) as it is', () => {
    assert.equal(fitColumn({ length: 3 }, 'abcdef'), 'abc');
    assert.equal(fitColumn({ length: 3 }, 'ab'), 'ab');
    assert.equal(fitColumn({ length: 3 }, null), null);
    assert.equal(fitColumn({}, 'abcdef'), 'abcdef');
    assert.equal(fitColumn(undefined, 'abcdef'), 'abcdef');
    assert.equal(fitColumn({ length: 0 }, 'abcdef'), 'abcdef');
    assert.equal(fitColumn({ length: 2.5 }, 'abcdef'), 'abcdef');
});

test('RULE: the guard\'s reader — code without its comments, an import as a whole line', () => {
    assert.equal(code('a\n/* x\nimport y */\nb\n// c\n  // d\ne'), 'a\n\nb\ne');
    assert.equal(imports("import { x } from './y.js';   // why", "import { x } from './y.js';"), true);
    assert.equal(imports("// import { x } from './y.js';", "import { x } from './y.js';"), false);
    assert.equal(imports("/* import { x } from './y.js'; */", "import { x } from './y.js';"), false);
    assert.equal(imports("  import { x } from './y.js';", "import { x } from './y.js';"), false, 'a whole line');
});

// ── SCHEMA ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test('SCHEMA: every COLUMN_MAX is its column\'s length in db/schema.ts', () => {
    assert.ok(bySqlName.size > 50, 'the schema read');
    // The read is whole: every table is an exported one it found, every varchar a column it read — none dropped, none
    // in another table's place (a table it did not find would put its columns under the one before).
    assert.equal(count(SCHEMA_CODE, 'pgTable('), TABLES.size, 'every pgTable( is an `export const x = pgTable(\'x\'` the read found');
    const parsed = [...TABLES.values()].reduce((n, t) => n + t.cols.size, 0);
    assert.equal(count(SCHEMA_CODE, 'varchar('), parsed, 'every varchar( is a `key: varchar(\'sql\', { length: n })` the read found');
    assert.equal(new Set([...TABLES.values()].map((t) => t.sql)).size, TABLES.size, 'no table twice');
    for (const [col, max] of Object.entries(COLUMN_MAX)) assert.equal(max, bySqlName.get(col), col);
    assert.ok(Object.isFrozen(COLUMN_MAX));
});

test('SCHEMA: every COLUMN_MAX a file of src/ names is one the module holds (an unknown key reads undefined — no cut, no maxLength)', () => {
    const files = (dir) => readdirSync(new URL(dir, ROOT), { withFileTypes: true }).flatMap((d) =>
        d.isDirectory() ? files(`${dir}${d.name}/`) : /\.(js|jsx|mjs)$/.test(d.name) ? [`${dir}${d.name}`] : []);
    const named = files('src/').flatMap((f) => [...code(read(f)).matchAll(/COLUMN_MAX\[\s*(['"])([^'"]+)\1\s*\]/g)].map((m) => [f, m[2]]));
    assert.ok(named.length >= 20, `the names read (${named.length})`);
    for (const [f, key] of named) assert.ok(Object.hasOwn(COLUMN_MAX, key), `${f}: COLUMN_MAX['${key}']`);
    // WEAKENED in §0.366 (named in its build): the contact rail's Assign Rep is a member picked by id (OwnerSelect) — no
    // typed name, so no `contacts.assigned_rep` length; the scan's proof of reading the rails moves to its Buyer Persona.
    assert.ok(named.some(([f, k]) => f.endsWith('ContactRail.jsx') && k === 'contacts.buyer_persona'), 'the scan reads the rails');
    // And none is held that nothing reads: the typed contact rep's length outlived its input (§0.366), so a break of it broke nothing.
    const readKeys = new Set(named.map(([, k]) => k));
    assert.deepEqual(Object.keys(COLUMN_MAX).filter((k) => !readKeys.has(k)), [], 'REGRESSION: a length no file of src/ reads');
});

test('SCHEMA: each Settings list\'s name is held to the column it is copied into', () => {
    const into = {
        territories: ['users.territory', 'accounts.assigned_territory'],
        accountSegmentTiers: ['accounts.account_segment'],
        spiffs: ['spiff_claims.spiff_name'],
        assignmentRules: ['accounts.assigned_territory', 'accounts.assigned_rep'],
        industries: ['accounts.industry', 'accounts.vertical_market'],
        buyerPersonas: ['contacts.buyer_persona'],
        teams: ['users.territory'],
        reasonsLost: ['opportunities.lost_category'],   // §0.372: the Closed Lost dialog and the deal window pick from it
    };
    const keyed = {
        'territories.name': 'users.territory', 'accountSegmentTiers.tier': 'accounts.account_segment', 'spiffs.name': 'spiff_claims.spiff_name',
        'assignmentRules.territory': 'accounts.assigned_territory', 'assignmentRules.rep': 'accounts.assigned_rep',
        'industries.k': 'accounts.industry', 'buyerPersonas.name': 'contacts.buyer_persona', 'teams.territory': 'users.territory', 'reasonsLost.name': 'opportunities.lost_category',
    };
    assert.deepEqual(LIST_NAME_LIMITS.map((l) => `${l.list}.${l.key}`).sort(), Object.keys(keyed).sort());
    for (const l of LIST_NAME_LIMITS) {
        assert.equal(l.max, bySqlName.get(keyed[`${l.list}.${l.key}`]), `${l.list}.${l.key}`);
        assert.ok(into[l.list].every((c) => bySqlName.get(c) >= l.max), `${l.list}: no column it lands in is shorter`);
    }
    // A list whose screens read a plain-string entry as its name (`typeof t === 'string' ? t : t.name`) measures one too.
    assert.deepEqual(LIST_NAME_LIMITS.filter((l) => l.bare).map((l) => l.list).sort(), ['accountSegmentTiers', 'buyerPersonas', 'industries', 'reasonsLost', 'territories']);
    assert.ok(Object.isFrozen(LIST_NAME_LIMITS) && LIST_NAME_LIMITS.every(Object.isFrozen));
});

test('SCHEMA: the update_field lengths are the deal\'s columns — every text field a varchar holds, none left out', () => {
    // Derived, not listed: each 'string' field the engine writes (but the forecast category, held to its four words by
    // categoryToStore) whose deal column has a length.
    const deal = TABLES.get('opportunities').cols;
    const varcharFields = Object.entries(UPDATABLE_OPPORTUNITY_FIELDS).filter(([k, kind]) => kind === 'string' && k !== 'forecastCategory' && deal.has(k)).map(([k]) => k).sort();
    assert.deepEqual(Object.keys(STRING_FIELD_MAX).sort(), varcharFields);
    assert.deepEqual(varcharFields, ['team', 'territory', 'vertical']);
    for (const [k, max] of Object.entries(STRING_FIELD_MAX)) assert.equal(max, bySqlName.get(`opportunities.${k}`), k);
    assert.ok(Object.isFrozen(STRING_FIELD_MAX));
});

// ── SETTINGS ─────────────────────────────────────────────────────────────────────────────────────────────────────────
test('SETTINGS: a list name named anew longer than its column is refused, naming the list; a held one stands', () => {
    const long = (n) => 'x'.repeat(n);
    assert.equal(listNamesRefused({}, {}), null);
    assert.equal(listNamesRefused(null, null), null);
    assert.equal(listNamesRefused({ territories: [{ name: long(255) }] }, {}), null);
    assert.deepEqual(listNamesRefused({ territories: [{ name: long(256) }] }, {}),
        { status: 400, error: listNameTooLong('A territory name', 255), field: 'territories' });
    assert.equal(listNameTooLong('A territory name', 255), 'A territory name can be at most 255 characters.');
    // Held: the stored list holds that very text under the key.
    assert.equal(listNamesRefused({ territories: [{ name: long(300) }] }, { territories: [{ name: long(300) }] }), null);
    // Held under another key is not held.
    assert.ok(listNamesRefused({ assignmentRules: [{ rep: long(300) }] }, { assignmentRules: [{ territory: long(300) }] }));
    // Another list's long name is not asked when the save does not name that list.
    assert.equal(listNamesRefused({ spiffs: [] }, { territories: [{ name: long(999) }] }), null);
    // The segment's column is 100, characters not units.
    assert.equal(listNamesRefused({ accountSegmentTiers: [{ tier: EMOJI.repeat(100) }] }, {}), null);
    assert.equal(listNamesRefused({ accountSegmentTiers: [{ tier: long(101) }] }, {}).field, 'accountSegmentTiers');
    assert.equal(listNamesRefused({ spiffs: [{ name: long(500) }] }, {}), null);
    assert.equal(listNamesRefused({ spiffs: [{ name: long(501) }] }, {}).error, 'A SPIFF name can be at most 500 characters.');
    assert.equal(listNamesRefused({ assignmentRules: [{ territory: long(256) }] }, {}).error, 'An assignment rule\'s territory can be at most 255 characters.');
    assert.equal(listNamesRefused({ assignmentRules: [{ rep: long(256) }] }, {}).error, 'An assignment rule\'s rep can be at most 255 characters.');
    // Shapes that name no text are not this rule's (listShapeRefused's).
    assert.equal(listNamesRefused({ territories: [null, 7, { name: 5 }, { other: long(999) }] }, {}), null);
    assert.equal(listNamesRefused({ territories: 'nope' }, {}), null);
    // Every entry asked, not the first alone.
    assert.ok(listNamesRefused({ territories: [{ name: 'a' }, { name: long(256) }] }, {}));
    // A plain-string entry is its own name on the lists that read one so — measured, and held as a string or by key.
    assert.equal(listNamesRefused({ territories: [long(256)] }, {}).field, 'territories');
    assert.equal(listNamesRefused({ accountSegmentTiers: [long(101)] }, {}).field, 'accountSegmentTiers');
    assert.equal(listNamesRefused({ industries: [long(256)] }, {}).field, 'industries');
    assert.equal(listNamesRefused({ buyerPersonas: [long(256)] }, {}).field, 'buyerPersonas');
    assert.equal(listNamesRefused({ territories: [long(300)] }, { territories: [long(300)] }), null, 'a held string');
    assert.equal(listNamesRefused({ territories: [{ name: long(300) }] }, { territories: [long(300)] }), null, 'held as a string, sent by key');
    assert.equal(listNamesRefused({ spiffs: [long(999)] }, {}), null, 'a list read by key alone takes no string as a name');
    assert.equal(listNamesRefused({ assignmentRules: [long(999)] }, {}), null);
    // Industries by `k`, personas by `name`.
    assert.equal(listNamesRefused({ industries: [{ k: long(255), subs: [] }] }, {}), null);
    assert.deepEqual(listNamesRefused({ industries: [{ k: long(256), subs: [] }] }, {}), { status: 400, error: 'An industry name can be at most 255 characters.', field: 'industries' });
    assert.equal(listNamesRefused({ industries: [{ name: long(256) }] }, {}), null, 'an industry is named by k');
    assert.deepEqual(listNamesRefused({ buyerPersonas: [{ id: 'p1', name: long(256) }] }, {}), { status: 400, error: 'A buyer persona name can be at most 255 characters.', field: 'buyerPersonas' });
    // A team's territory, copied onto its members (the second review); its name is teamNameRefused's.
    assert.deepEqual(listNamesRefused({ teams: [{ id: 't1', name: 'A', territory: long(256) }] }, {}), { status: 400, error: 'A team\'s territory can be at most 255 characters.', field: 'teams' });
    assert.equal(listNamesRefused({ teams: [{ id: 't1', name: 'A', territory: long(255) }] }, {}), null);
    assert.equal(listNamesRefused({ teams: [{ id: 't1', name: 'B', territory: long(300) }] }, { teams: [{ id: 't1', name: 'A', territory: long(300) }] }), null, 'a held territory');
    assert.equal(listNamesRefused({ teams: [{ id: 't1', name: long(999) }] }, {}), null, 'a team\'s name is not this rule\'s');
});

// ── FIELD ────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('FIELD: an update_field value over its column is refused for Vertical, Territory and Team; Next steps keeps its cut', () => {
    for (const field of ['vertical', 'territory', 'team']) {
        assert.deepEqual(updateFieldPatch({ field, value: 'x'.repeat(255) }), { ok: true, field, value: 'x'.repeat(255) });
        const r = updateFieldPatch({ field, value: 'x'.repeat(256) });
        assert.equal(r.ok, false);
        assert.equal(r.tooLong, true);
        assert.match(r.reason, /can be at most 255 characters$/);
    }
    assert.equal(updateFieldPatch({ field: 'team', value: 'x'.repeat(256) }).reason, 'Team can be at most 255 characters');
    // A value that fits by characters is written whole — never cut by UTF-16 units (255 emoji are 510 units).
    assert.deepEqual(updateFieldPatch({ field: 'vertical', value: EMOJI.repeat(255) }), { ok: true, field: 'vertical', value: EMOJI.repeat(255) });
    assert.equal(updateFieldPatch({ field: 'team', value: '  Team A  ' }).value, 'Team A');
    assert.equal(updateFieldPatch({ field: 'team', value: '   ' }).value, null);
    assert.equal(updateFieldPatch({ field: 'vertical', value: '  ' + 'x'.repeat(255) + '  ' }).ok, true);   // trimmed, as stored
    const steps = updateFieldPatch({ field: 'nextSteps', value: 'x'.repeat(900) });
    assert.equal(steps.ok, true);
    assert.equal(steps.value.length, 500);
});

test('FIELD: updateFieldsRefused — a long value named anew refused naming the field; the stored rule\'s very value stands', () => {
    const a = (field, value) => ({ type: 'update_field', params: { field, value } });
    const long = 'v'.repeat(300);
    assert.deepEqual(updateFieldsRefused([a('vertical', long)], []),
        { status: 400, error: 'Vertical can be at most 255 characters.', field: 'actions' });
    assert.equal(updateFieldsRefused([a('vertical', long)], [a('vertical', long)]), null);
    assert.ok(updateFieldsRefused([a('vertical', long)], [a('territory', long)]), 'held under another field is not held');
    assert.ok(updateFieldsRefused([a('vertical', long + 'x')], [a('vertical', long)]), 'a changed value is asked');
    assert.equal(updateFieldsRefused([a('vertical', 'ok')], []), null);
    assert.equal(updateFieldsRefused([a('probability', 'nope')], []), null, 'another refusal is not this rule\'s');
    assert.equal(updateFieldsRefused([{ type: 'create_task', params: { title: long } }], []), null);
    assert.equal(updateFieldsRefused(null, null), null);
    assert.ok(updateFieldsRefused([a('team', 'ok'), a('team', long)], null), 'every action asked');
    // A stored action with no params, params not an object, or none at all holds nothing — and throws nothing.
    assert.ok(updateFieldsRefused([a('vertical', long)], [{ type: 'update_field' }, { type: 'update_field', params: null }, { type: 'update_field', params: 'x' }, null]));
});

// ── MEMBER ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test('MEMBER: First + Last over 255 is refused in words; a name the stored row already makes is cut', () => {
    const n = 'a'.repeat(200) + ' ' + 'b'.repeat(100);
    assert.deepEqual(memberNameDecided('Pat Lee'), { name: 'Pat Lee' });
    assert.deepEqual(memberNameDecided('x'.repeat(255)), { name: 'x'.repeat(255) });
    assert.deepEqual(memberNameDecided(n), { refused: MEMBER_NAME_TOO_LONG });
    assert.deepEqual(memberNameDecided(n, 'something else'), { refused: MEMBER_NAME_TOO_LONG });
    assert.deepEqual(memberNameDecided(n, n), { name: n.slice(0, 255) });
    assert.deepEqual(memberNameDecided(EMOJI.repeat(255)), { name: EMOJI.repeat(255) });
    assert.equal(MEMBER_NAME_TOO_LONG, 'A member\'s name can be at most 255 characters, first and last name together.');
});

// ── IMPORT ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test('IMPORT: the old dispatch lists\' names, types and plates are cut to their columns — a unit\'s number kept', () => {
    const long = 'E'.repeat(300);
    const [one] = plannedEquipmentImports([{ id: 'e1', name: long }]);
    assert.equal(one.name, 'E'.repeat(255));
    assert.equal(one.category, 'E'.repeat(100));
    const units = plannedEquipmentImports([{ id: 'e2', name: long, qty: 12 }]);
    assert.equal(units.length, 12);
    assert.equal(units[11].name, 'E'.repeat(251) + ' #12');
    assert.equal(charCount(units[11].name), 255);
    assert.equal(units[0].category, 'E'.repeat(100));
    assert.deepEqual(plannedEquipmentImports([{ id: 'e3', name: ' Ladder ', qty: 2 }]).map((r) => [r.name, r.category]), [['Ladder #1', 'Ladder'], ['Ladder #2', 'Ladder']]);
    const [v] = plannedVehicleImports([{ id: 'v1', name: 'V'.repeat(300), type: 'T'.repeat(60), plate: 'P'.repeat(40) }]);
    assert.deepEqual([v.name.length, v.type.length, v.licensePlate.length], [255, 50, 30]);
    const [plain] = plannedVehicleImports([{ id: 'v2', name: 'Van 3', kind: 'Truck' }]);
    assert.deepEqual([plain.name, plain.type, plain.licensePlate], ['Van 3', 'truck', null]);
});

// ── SITES ────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('SITES: the server cuts what it builds, at the write, by the column itself', () => {
    const auto = code(read('netlify/functions/dispatch-automations.mjs'));
    assert.ok(auto.includes("await db.insert(tasks).values({ ...row, title: fitColumn(tasks.title, row.title), assignedTo: fitColumn(tasks.assignedTo, row.assignedTo), ownerId,"));
    const merge = code(read('netlify/functions/merge.mjs'));
    assert.ok(read('netlify/functions/opportunities.mjs').includes('lostCategory:       fitColumn(opportunities.lostCategory, data.lostCategory) || null,'), 'a lost reason of the org\'s list (§0.372)');
    assert.ok(merge.includes('survivorName: fitColumn(mergeLog.survivorName, survName), archivedId, archivedName: fitColumn(mergeLog.archivedName, archName),'));
    const docs = code(read('netlify/functions/documents.mjs'));
    const linkRows = between(docs, 'function linkRowsOf(', '\n}');
    assert.ok(linkRows.includes('recordName: fitColumn(documentLinks.recordName, l.name || null), recordSub: fitColumn(documentLinks.recordSub, l.sub || null),'));
    const inbound = code(read('netlify/functions/email-inbound.mjs'));
    assert.ok(inbound.includes('author: fitColumn(activities.author, owner?.name || fromEmail || null),'));
    assert.equal(count(inbound, 'author:'), 1);
    const sync = code(read('netlify/functions/users-sync.mjs'));
    assert.ok(sync.includes('const territory = fitColumn(users.territory, cu.publicMetadata?.territory ?? null);'));
    assert.equal(count(sync, 'publicMetadata?.territory'), 1);
    const spiff = code(read('netlify/functions/spiff-claims.mjs'));
    // Since §0.367 a claim's every copy is the server's, built where it is filed — each cut by its column (the POST, run, in
    // tests/spiff-claims.test.mjs; the approver's on a move).
    const filed = between(spiff, 'const claim = {', '};');
    for (const cut of ['repName: fitColumn(spiffClaims.repName, member.name),', 'spiffName: fitColumn(spiffClaims.spiffName, f.spiffName),',
        'opportunityName: fitColumn(spiffClaims.opportunityName, f.opportunityName),', 'account: fitColumn(spiffClaims.account, f.account),']) assert.ok(filed.includes(cut), cut);
    assert.ok(spiff.includes('set.approvedBy = fitColumn(spiffClaims.approvedBy, await getCallerName(auth.userId, orgId, { fresh: true }));'));
    for (const [f, imp] of [
        ['dispatch-automations', "import { fitColumn } from '../../src/utils/columnFit.js';"], ['merge', "import { fitColumn } from '../../src/utils/columnFit.js';"],
        ['documents', "import { fitColumn } from '../../src/utils/columnFit.js';"], ['email-inbound', "import { fitColumn } from '../../src/utils/columnFit.js';"],
        ['users-sync', "import { fitColumn } from '../../src/utils/columnFit.js';"], ['spiff-claims', "import { fitColumn } from '../../src/utils/columnFit.js';"],
        ['accounts', "import { fitColumn } from '../../src/utils/columnFit.js';"],
        ['contacts', "import { fitColumn } from '../../src/utils/columnFit.js';"],
        ['quotes', "import { fitColumn } from '../../src/utils/columnFit.js';"],
    ]) assert.ok(imports(read(`netlify/functions/${f}.mjs`), imp), f);
    // A quote's name is the app's own: cut in the one sanitize every write goes through.
    const quotes = code(read('netlify/functions/quotes.mjs'));
    const qsan = between(quotes, 'function sanitize(data) {', '\n}');
    before(qsan, 'Object.entries(data).filter(([k]) => ALLOWED_FIELDS.includes(k))', "if ('name' in out) out.name = fitColumn(quotes.name, out.name);");
    before(qsan, "if ('name' in out) out.name = fitColumn(quotes.name, out.name);", 'return out;');
    assert.equal(count(quotes, 'sanitize('), 4, 'the POST, the PUT\'s merge and its fields — every write through it');
    // A contact's persona: the one sanitize, single and bulk.
    const con = code(read('netlify/functions/contacts.mjs'));
    assert.ok(between(con, 'const sanitize = (d) => ({', '});').includes('buyerPersona:      fitColumn(contacts.buyerPersona, d.buyerPersona || null),'));
    assert.equal(count(con, 'd.buyerPersona'), 1);
    // A service location's name is the job's address, the app's own copy (New Job, the job editor — never typed): cut at
    // the create and the save (the second review).
    assert.ok(imports(read('netlify/functions/dispatch-customers.mjs'), "import { fitColumn } from '../../src/utils/columnFit.js';"));
    const dc = code(read('netlify/functions/dispatch-customers.mjs'));
    assert.ok(dc.includes('name:          fitColumn(dispatchServiceLocations.name, data.name),'));
    before(dc, "['name','address','city','state','zip','accessNotes','locationType',", "if ('name' in updates) updates.name = fitColumn(dispatchServiceLocations.name, updates.name);");
    before(dc, "if ('name' in updates) updates.name = fitColumn(dispatchServiceLocations.name, updates.name);", '.update(dispatchServiceLocations).set(updates)');
    const dispatch = code(read('src/Tabs/DispatchTab.jsx'));
    assert.ok(dispatch.includes('name: loc.address.trim(), address: loc.address.trim(),') && dispatch.includes('id: locId, customerId, name: address, address, city,'), 'the two writers, each the address');
    // Typed into a field the server also cuts as a copy: the rail holds the member to the column (Jeff, 7 Dec: "maxLength on
    // the inputs, keep the server cut") — each rail's Typeahead hands its input the length, and the four fields name theirs.
    const accountRail = code(read('src/components/rails/AccountRail.jsx'));
    const contactRail = code(read('src/components/rails/ContactRail.jsx'));
    for (const [name, rail] of [['AccountRail', accountRail], ['ContactRail', contactRail]]) {
        const ta = between(rail, 'function Typeahead({', '\n}');
        assert.ok(ta.startsWith('function Typeahead({ value, onChange, suggestions, onSelect, placeholder, dropUp, maxLength }) {'), name);
        before(ta, 'value={safeVal}', 'maxLength={maxLength}');
        before(ta, 'maxLength={maxLength}', 'onChange={e => { onChange(e.target.value); setOpen(true); }}');
    }
    assert.ok(imports(read('src/components/rails/AccountRail.jsx'), "import { COLUMN_MAX } from '../../utils/columnFit.js';"));
    assert.ok(imports(read('src/components/rails/ContactRail.jsx'), "import { COLUMN_MAX } from '../../utils/columnFit.js';"));
    before(accountRail, 'onChange={v => setVerticalSearch(v)}', "maxLength={COLUMN_MAX['accounts.industry']}");
    before(accountRail, "maxLength={COLUMN_MAX['accounts.industry']}", '<FieldGroup label="Assign Rep">');
    assert.ok(accountRail.includes("onSelect={setRepSearch} placeholder=\"Select rep…\" dropUp maxLength={COLUMN_MAX['accounts.assigned_rep']} />"));
    assert.ok(accountRail.includes("onSelect={setTerritorySearch} placeholder=\"Select territory…\" dropUp maxLength={COLUMN_MAX['accounts.assigned_territory']} />"));
    // The fourth adds an entry to the account's customer types, a jsonb list — no varchar to fit.
    assert.equal(count(accountRail, '<Typeahead'), 4, 'the three typed fields and the customer types picker');
    assert.ok(accountRail.includes('placeholder="Add customer type…"\n                                        dropUp\n                                    />'), 'the customer types picker, a jsonb list');
    assert.equal(count(accountRail, 'maxLength={COLUMN_MAX['), 3);
    // WEAKENED in §0.366 (named in its build): the Assign Rep is no typed field any more — a member picked by id
    // (OwnerSelect), the server's own copy of the name cut as before — so its maxLength pins go; the persona's stand.
    assert.ok(contactRail.includes('<OwnerSelect options={ownerOpts} value={ownerPick} held={heldOwner} ariaLabel="Assign Rep"'), 'the Assign Rep picks a member by id');
    before(contactRail, "onChange={v => { setPersonaSearch(v); hc('buyerPersona', v); }}", "maxLength={COLUMN_MAX['contacts.buyer_persona']}");
    assert.equal(count(contactRail, '<Typeahead'), 1, 'the persona');
    assert.equal(count(contactRail, 'maxLength={COLUMN_MAX['), 1);
    // The old dispatch lists' import cuts what it copies.
    assert.ok(imports(read('src/utils/legacyDispatchImport.js'), "import { fitText, fitWithTail, COLUMN_MAX } from './columnFit.js';"));
});

test('SITES: an account\'s territory, rep and segment are cut — the sanitize and the assignment rule\'s answer', () => {
    const acc = code(read('netlify/functions/accounts.mjs'));
    const rules = between(acc, 'function applyTerritoryRules(', '\n}');
    assert.ok(rules.includes('assignedTerritory: fitColumn(accounts.assignedTerritory, rule.territory),'));
    assert.ok(rules.includes('assignedRep:       fitColumn(accounts.assignedRep, rule.rep || account.assignedRep || null),'));
    assert.ok(acc.includes('assignedRep:       fitColumn(accounts.assignedRep, d.assignedRep || null),'));
    assert.ok(acc.includes('assignedTerritory: fitColumn(accounts.assignedTerritory, d.assignedTerritory || null),'));
    assert.ok(acc.includes('accountSegment:    fitColumn(accounts.accountSegment, d.accountSegment || null),'));
    assert.ok(acc.includes('verticalMarket:    fitColumn(accounts.verticalMarket, d.verticalMarket || null),'));
    assert.ok(acc.includes('industry:          fitColumn(accounts.industry, d.industry || null),'));
    assert.equal(count(acc, 'd.assignedTerritory'), 1);
    assert.equal(count(acc, 'd.accountSegment'), 1);
    assert.equal(count(acc, 'd.verticalMarket'), 1);
    assert.equal(count(acc, 'd.industry'), 1);
});

test('SITES: a member\'s team and territory are cut; their name over 255 refused before the one-name check, on every save', () => {
    const src = read('netlify/functions/users.mjs');
    const u = code(src);
    assert.ok(imports(src, "import { fitColumn, memberNameDecided } from '../../src/utils/columnFit.js';"));
    const san = between(u, 'const sanitize = (data) => ({', '\n    });');
    assert.ok(san.includes('team:         fitColumn(users.team, data.team || null),'));
    assert.ok(san.includes('territory:    fitColumn(users.territory, data.territory || null),'));
    assert.ok(u.includes('if (newTeam) { clean.team = fitColumn(users.team, newTeam.team);'));
    assert.ok(u.includes('if (pairedTeam) { clean.team = fitColumn(users.team, pairedTeam.team);'));
    assert.equal(count(u, 'clean.team = '), 2);
    // The rule: refused unless the row as stored makes that very name.
    const rule = between(u, 'const nameTooLong = async (clean, id) => {', '\n    };');
    before(rule, 'memberNameDecided(clean.name).refused && id', 'held = sanitize(flatten(row)).name;');
    assert.ok(rule.includes('.where(and(eq(users.id, id), eq(users.orgId, orgId)))'), 'the stored row read in the org');
    before(rule, 'const decided = memberNameDecided(clean.name, held);', "if (decided.refused) return { statusCode: 400, headers, body: JSON.stringify({ error: decided.refused, field: 'name' }) };");
    assert.ok(rule.includes('clean.name = decided.name;'));
    // Each of the three saves that builds a name asks it, before its one-name check and its write.
    before(u, 'const selfTooLong = await nameTooLong(clean, data.id);', 'const selfNameTaken = nameRefusal(');
    before(u, 'if (selfTooLong) return selfTooLong;', 'const selfNameTaken = nameRefusal(');
    before(u, 'const newTooLong = await nameTooLong(clean, null);', 'const newNameTaken = nameRefusal(');
    before(u, 'if (newTooLong) return newTooLong;', 'const newNameTaken = nameRefusal(');
    before(u, 'const putTooLong = await nameTooLong(clean, data.id);', 'const putNameTaken = nameRefusal(');
    before(u, 'if (putTooLong) return putTooLong;', 'const putNameTaken = nameRefusal(');
    before(u, 'const putNameTaken = nameRefusal(', 'const result = await upsertUser(clean, { updateOnly: true });');
    assert.equal(count(u, 'await nameTooLong('), 3);
    // Every sanitize that writes a name — but the invite's, whose name is cut where it is decided (state §0.167).
    assert.equal(count(u, 'sanitize('), 5, 'the three saves, the invite, and the held name\'s own read');
    assert.ok(u.includes("const givenName = typeof invite.name === 'string' ? invite.name.trim().slice(0, 255) : '';"));
});

test('SITES: the Settings save refuses a long list name before anything is written', () => {
    const s = code(read('netlify/functions/settings.mjs'));
    assert.ok(imports(read('netlify/functions/settings.mjs'), "import { listNamesRefused } from '../../src/utils/columnFit.js';"));
    before(s, 'const teamNamed = ', 'const listNamed = listNamesRefused(data, existingExtra);');
    before(s, 'const listNamed = listNamesRefused(data, existingExtra);', 'if (listNamed) return { statusCode: listNamed.status, headers, body: JSON.stringify({ error: listNamed.error, field: listNamed.field }) };');
    before(s, 'if (listNamed) return', 'const extra = {');
    before(s, 'const existingExtra = ', 'const listNamed = ');
});

test('SITES: a rule\'s save refuses a long update_field value — the create anew, the edit unless held; the editor says it', () => {
    const a = code(read('netlify/functions/automations.mjs'));
    const post = between(a, "if (event.httpMethod === 'POST') {", 'db.insert(automations)');
    assert.ok(post.includes('const tooLong = updateFieldsRefused(data.actions, []);'));
    assert.ok(post.includes('if (tooLong) return { statusCode: tooLong.status, headers, body: JSON.stringify({ error: tooLong.error, field: tooLong.field }) };'));
    const put = between(a, "if ('actions' in data) {", 'const updates = {');
    assert.ok(put.includes('const tooLong = updateFieldsRefused(data.actions, held.actions);'));
    assert.ok(put.includes('if (tooLong) return { statusCode: tooLong.status, headers, body: JSON.stringify({ error: tooLong.error, field: tooLong.field }) };'));
    const ed = code(read('src/Tabs/settings/integrations/AutomationsDetail.jsx'));
    const save = between(ed, 'const handleSave = async () => {', 'setSaving(true);');
    assert.ok(save.includes('.find(r => !r.ok && !r.tooLong);'));
    assert.ok(save.includes('const tooLong = updateFieldsRefused(actions, editing ? rule?.actions : []);'));
    assert.ok(save.includes('if (tooLong) { setError(`Update field: ${tooLong.error}`); return; }'));
    // The engine skips a stored long value with its reason, never writing it.
    const eng = code(read('netlify/functions/dispatch-automations.mjs'));
    before(eng, "if (!patch.ok) return { type: 'update_field', status: 'skipped', reason: patch.reason };", '.set({ [patch.field]: patch.value, updatedAt: new Date() })');
});

test('SITES: a name a screen builds fits its column — a quote\'s version, a report\'s and a segment\'s copy, a lead\'s deal', () => {
    const q = code(read('src/Tabs/QuotesTab.jsx'));
    assert.ok(q.includes("name: fitWithTail(opp?.opportunityName || opp?.account || 'Quote', ' v1', COLUMN_MAX['quotes.name']),"));
    assert.ok(q.includes("name: fitWithTail((source.name || '').replace(/\\s+v\\d+$/, ''), ' v' + (maxV + 1), COLUMN_MAX['quotes.name']),"));
    assert.equal(count(q, "' v' +") + count(q, "' v1'"), 2, 'the two tails, each inside fitWithTail');
    const r = code(read('src/Tabs/ReportsTab.jsx'));
    assert.ok(r.includes("handleSaveReport({ name: fitWithTail(r.src.name, ' (copy)', COLUMN_MAX['saved_reports.name']),"));
    assert.equal(count(r, "' (copy)'"), 1);
    const l = code(read('src/Tabs/LeadsTab.jsx'));
    assert.ok(l.includes("opportunityName: fitText([normalized.first, normalized.last].filter(Boolean).join(' ') + (normalized.company ? ' — ' + normalized.company : ''), COLUMN_MAX['opportunities.opportunity_name']),"));
    const seg = code(read('src/Tabs/settings/salesProcess/AccountSegmentsDetail.jsx'));
    assert.ok(seg.includes("tier: fitWithTail(tiers[i].tier, ' (copy)', COLUMN_MAX['accounts.account_segment']), count: 0 };"));
    assert.equal(count(seg, "' (copy)'"), 1);
    const ind = code(read('src/Tabs/settings/salesProcess/IndustriesDetail.jsx'));
    assert.ok(ind.includes("const clone = { ...ind, k: fitWithTail(ind.k, ' (copy)', COLUMN_MAX['accounts.industry']) };"));
    assert.equal(count(ind, "' (copy)'"), 1);
    const per = code(read('src/Tabs/settings/salesProcess/BuyerPersonasDetail.jsx'));
    assert.ok(per.includes("name: fitWithTail(p.name, ' (copy)', COLUMN_MAX['contacts.buyer_persona']) };"));
    assert.equal(count(per, "' (copy)'"), 1);
    for (const f of ['src/Tabs/settings/salesProcess/IndustriesDetail.jsx', 'src/Tabs/settings/salesProcess/BuyerPersonasDetail.jsx', 'src/Tabs/settings/salesProcess/AccountSegmentsDetail.jsx']) {
        assert.ok(imports(read(f), "import { fitWithTail, COLUMN_MAX } from '../../../utils/columnFit.js';"), f);
    }
});

// ── SCAN ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Named: a built value that fits by construction, with why. Held by file and table.column; each must still be found.
const NAMED = {
    'netlify/functions/export-runs.mjs exportRuns.name': 'its built half is "Ad-hoc · <scope> · <date>", the scope one of SCOPE_TABLE\'s keys (refused otherwise) — a few dozen characters; the other half is the name the screen sends (OPEN_ITEMS "Left by §0.335")',
    'netlify/functions/_lib.mjs users.email': 'the fallback "<Clerk id>@no-email.invalid" — a Clerk user id is 32 characters; the other half is Clerk\'s address',
};

const walk = (n, parents, fn) => {
    if (!n || typeof n.type !== 'string') return;
    fn(n, parents);
    const ps = [...parents, n];
    for (const k of Object.keys(n)) {
        if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra') continue;
        const v = n[k];
        if (Array.isArray(v)) v.forEach((c) => walk(c, ps, fn));
        else if (v && typeof v.type === 'string') walk(v, ps, fn);
    }
};
const memberName = (callee) => (callee?.type === 'MemberExpression' || callee?.type === 'OptionalMemberExpression') && !callee.computed ? callee.property?.name : null;
const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'ObjectMethod', 'ClassMethod']);
// The names a parameter pattern binds (`a`, `{ a, b: c }`, `[a]`, `a = 1`, `...a`).
function patternNames(p, out = []) {
    if (!p) return out;
    if (p.type === 'Identifier') out.push(p.name);
    else if (p.type === 'AssignmentPattern') patternNames(p.left, out);
    else if (p.type === 'RestElement') patternNames(p.argument, out);
    else if (p.type === 'ObjectPattern') p.properties.forEach((q) => patternNames(q.type === 'RestElement' ? q : q.value, out));
    else if (p.type === 'ArrayPattern') p.elements.forEach((q) => patternNames(q, out));
    return out;
}
// One binding of a name, in the nearest enclosing block that declares it — with the parents of that block, the scope its
// value is read in — or null (not known, never held) when a nearer function's parameter binds the name instead.
function bindingOf(name, parents) {
    for (let i = parents.length - 1; i >= 0; i--) {
        const p = parents[i];
        if (FUNCTIONS.has(p.type) && p.params.some((q) => patternNames(q).includes(name))) return null;
        // A program's or a block's statements (a function's body is a block, itself a parent), or a switch case's.
        const stmts = Array.isArray(p.body) ? p.body : Array.isArray(p.consequent) ? p.consequent : null;
        if (!stmts) continue;
        for (const s of stmts) {
            if (s.type !== 'VariableDeclaration') continue;
            const d = s.declarations.find((x) => x.id.type === 'Identifier' && x.id.name === name);
            if (d) return d.init ? { init: d.init, ps: parents.slice(0, i + 1) } : null;
        }
    }
    return null;
}
// A name followed through its bindings (a few hops: `const t = a + b; const u = t;`), else the value as it is — each hop
// read where its declaration stands, never where it is used (an inner name of the same spelling is another binding).
function resolved(v, parents) {
    let ps = parents;
    for (let hop = 0; hop < 5 && v?.type === 'Identifier'; hop++) {
        const b = bindingOf(v.name, ps);
        if (!b) break;
        v = b.init;
        ps = b.ps;
    }
    return { v, ps };
}
// The table a .values(…), .set(…) or .onConflictDoUpdate(…) writes: insert(T) or update(T) down the callee chain — T a
// table's name, a name bound to one (`const T = tasks`), or a member of a module (`schema.tasks`).
function tableOf(call, parents) {
    let c = call.callee.object;
    while (c) {
        if (c.type === 'CallExpression' || c.type === 'OptionalCallExpression') {
            if (['insert', 'update'].includes(memberName(c.callee))) {
                let t = c.arguments[0];
                if (t?.type === 'Identifier') t = resolved(t, parents).v;
                if (t?.type === 'Identifier') return t.name;
                if ((t?.type === 'MemberExpression' || t?.type === 'OptionalMemberExpression') && !t.computed) return t.property.name;
                return null;
            }
            c = c.callee.object;
        } else if (c.type === 'MemberExpression' || c.type === 'OptionalMemberExpression') c = c.object;
        else if (c.type === 'AwaitExpression') c = c.argument;
        else break;
    }
    return null;
}
// The object literals a write is handed: the object itself, each spread of an object (a literal, a bound one, either side
// of a `?:` or `&&`), each element of an array, and each object an arrow inside `.map(…)` returns.
// Each object is read once (a spread that names its own holder ends there), its values in its own declaration's scope.
function objectsOf(start, from, out = [], seen = new Set()) {
    const { v, ps: parents } = resolved(start, from);
    if (!v || seen.has(v)) return out;
    seen.add(v);
    if (v.type === 'ObjectExpression') {
        out.push({ obj: v, ps: parents });
        for (const p of v.properties) if (p.type === 'SpreadElement') objectsOf(p.argument, parents, out, seen);
    } else if (v.type === 'ArrayExpression') v.elements.forEach((e) => objectsOf(e?.type === 'SpreadElement' ? e.argument : e, parents, out, seen));
    else if (v.type === 'ConditionalExpression') { objectsOf(v.consequent, parents, out, seen); objectsOf(v.alternate, parents, out, seen); }
    else if (v.type === 'LogicalExpression') { objectsOf(v.left, parents, out, seen); objectsOf(v.right, parents, out, seen); }
    else if ((v.type === 'CallExpression' || v.type === 'OptionalCallExpression') && memberName(v.callee) === 'map') {
        const fn = v.arguments[0];
        if (fn?.type === 'ArrowFunctionExpression') {
            if (fn.body.type !== 'BlockStatement') objectsOf(fn.body, [...parents, fn], out, seen);
            else for (const s of fn.body.body) if (s.type === 'ReturnStatement') objectsOf(s.argument, [...parents, fn, fn.body], out, seen);
        }
    }
    return out;
}
// A value built from parts: a template with a value in it, a `+`, a join or concat — through `||`, `??`, `?:`, trim, case.
function built(v) {
    if (!v) return false;
    if (v.type === 'TemplateLiteral') return v.expressions.length > 0;
    if (v.type === 'BinaryExpression') return v.operator === '+';
    if (v.type === 'LogicalExpression') return built(v.left) || built(v.right);
    if (v.type === 'ConditionalExpression') return built(v.consequent) || built(v.alternate);
    if (v.type === 'CallExpression' || v.type === 'OptionalCallExpression') {
        const m = memberName(v.callee);
        if (m === 'join' || m === 'concat') return true;
        if (['trim', 'trimStart', 'trimEnd', 'toLowerCase', 'toUpperCase'].includes(m)) return built(v.callee.object);
    }
    return false;
}
// fitColumn(<table>.<key>, …) of this very column.
const fitOf = (v) => (v?.type === 'CallExpression' && v.callee.type === 'Identifier' && v.callee.name === 'fitColumn' ? v.arguments[0] : null);
const sameColumn = (arg, table, key) => arg?.type === 'MemberExpression' && !arg.computed && arg.object.type === 'Identifier' && arg.object.name === table && arg.property.name === key;

// → [{ at: 'file:line', site: 'file table.key', why }] for one file's source.
function scanSource(file, src, tables = TABLES) {
    const out = [];
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
    walk(ast.program, [], (n, parents) => {
        if (n.type !== 'CallExpression' && n.type !== 'OptionalCallExpression') return;
        const m = memberName(n.callee);
        if (!['values', 'set', 'onConflictDoUpdate'].includes(m)) return;
        const table = tableOf(n, parents);
        if (!table || !tables.has(table)) return;
        const cols = tables.get(table).cols;
        let handed = n.arguments[0], scope = parents;
        if (m === 'onConflictDoUpdate') {
            const { v: cfg, ps: cfgPs } = resolved(handed, parents);
            const set = cfg?.type === 'ObjectExpression' ? cfg.properties.find((p) => p.type === 'ObjectProperty' && !p.computed && (p.key.name === 'set' || p.key.value === 'set')) : null;
            handed = set ? set.value : null;
            scope = cfgPs;
        }
        for (const { obj, ps } of objectsOf(handed, scope)) {
            for (const p of obj.properties) {
                if (p.type !== 'ObjectProperty' || p.computed) continue;
                const key = p.key.type === 'Identifier' ? p.key.name : p.key.value;
                if (!cols.has(key)) continue;
                const { v } = resolved(p.value, ps);
                const site = `${file} ${table}.${key}`;
                const fit = fitOf(v);
                if (fit) {
                    if (!sameColumn(fit, table, key)) out.push({ at: `${file}:${p.loc.start.line}`, site, why: 'wrong column' });
                    continue;
                }
                if (built(v)) out.push({ at: `${file}:${p.loc.start.line}`, site, why: 'built' });
            }
        }
    });
    return out;
}
const functionFiles = () => readdirSync(new URL('netlify/functions', ROOT)).filter((f) => f.endsWith('.mjs')).map((f) => `netlify/functions/${f}`);

test('SCAN: every built value a function writes into a varchar column is fitColumn\'s of that column, or named', () => {
    const found = functionFiles().flatMap((f) => scanSource(f, read(f)));
    const unheld = found.filter((h) => !(h.why === 'built' && NAMED[h.site]));
    assert.deepEqual(unheld.map((h) => `${h.at} ${h.site} ${h.why}`), []);
    for (const site of Object.keys(NAMED)) assert.ok(found.some((h) => h.site === site), `named, still found: ${site}`);
    for (const why of Object.values(NAMED)) assert.ok(why.length > 40, 'each named with its reason');
});

test('SCAN: the scan itself — what it holds and what it does not, on made-up sources, one rule a case', () => {
    const T = new Map([
        ['tasks', { sql: 'tasks', cols: new Map([['title', { sql: 'title', length: 500 }], ['assignedTo', { sql: 'assigned_to', length: 255 }]]) }],
        ['notes', { sql: 'notes', cols: new Map() }],
    ]);
    const scan = (src) => scanSource('made-up.mjs', src, T).map((h) => `${h.site.split(' ')[1]} ${h.why}`);
    assert.deepEqual(scan('db.insert(tasks).values({ title: `Follow up — ${s}` });'), ['tasks.title built'], 'a template');
    assert.deepEqual(scan('db.insert(tasks).values({ title: a + b });'), ['tasks.title built'], 'a +');
    assert.deepEqual(scan('db.insert(tasks).values({ title: [a, b].join(" ") });'), ['tasks.title built'], 'a join');
    assert.deepEqual(scan('db.insert(tasks).values({ title: a.concat(b) });'), ['tasks.title built'], 'a concat');
    assert.deepEqual(scan('db.insert(tasks).values({ title: x || `${a} b` });'), ['tasks.title built'], 'through ||');
    assert.deepEqual(scan('db.insert(tasks).values({ title: x ? (a + b) : null });'), ['tasks.title built'], 'through ?:');
    assert.deepEqual(scan('db.insert(tasks).values({ title: (a + b).trim() });'), ['tasks.title built'], 'through trim');
    assert.deepEqual(scan('const t = a + b; db.insert(tasks).values({ title: t });'), ['tasks.title built'], 'one binding');
    assert.deepEqual(scan('const row = { title: a + b }; db.insert(tasks).values(row);'), ['tasks.title built'], 'the object by its binding');
    assert.deepEqual(scan('async function f() { await db.update(tasks).set({ assignedTo: `${a}` }).where(x); }'), ['tasks.assignedTo built'], 'an update');
    assert.deepEqual(scan('db.insert(tasks).values({ title: fitColumn(tasks.assignedTo, a + b) });'), ['tasks.title wrong column'], 'another column\'s length');
    assert.deepEqual(scan('db.insert(tasks).values({ title: fitColumn(notes.title, a + b) });'), ['tasks.title wrong column'], 'another table\'s');
    assert.deepEqual(scan('const t = fitColumn(tasks.title, a + b); db.insert(tasks).values({ title: t });'), [], 'held by its binding');
    assert.deepEqual(scan('db.insert(tasks).values({ title: fitColumn(tasks.title, a + b) });'), [], 'held');
    assert.deepEqual(scan('db.insert(tasks).values({ title: a, assignedTo: "x" });'), [], 'a value as it came, a literal');
    assert.deepEqual(scan('db.insert(notes).values({ body: a + b });'), [], 'a text column');
    assert.deepEqual(scan('db.insert(other).values({ title: a + b });'), [], 'no table the schema knows');
    // built(): each branch, one case.
    assert.deepEqual(scan('db.insert(tasks).values({ title: `plain` });'), [], 'a template with no value in it');
    assert.deepEqual(scan('db.insert(tasks).values({ title: a - b });'), [], 'another operator');
    assert.deepEqual(scan('db.insert(tasks).values({ title: `${a} b` || x });'), ['tasks.title built'], 'the left of ||');
    assert.deepEqual(scan('db.insert(tasks).values({ title: x ?? a + b });'), ['tasks.title built'], 'through ??');
    assert.deepEqual(scan('db.insert(tasks).values({ title: x ? null : a + b });'), ['tasks.title built'], 'a ?: alternate');
    for (const m of ['trimStart', 'trimEnd', 'toLowerCase', 'toUpperCase']) {
        assert.deepEqual(scan(`db.insert(tasks).values({ title: (a + b).${m}() });`), ['tasks.title built'], m);
    }
    assert.deepEqual(scan('db.insert(tasks).values({ title: x.trim() });'), [], 'a trim of a value as it came');
    assert.deepEqual(scan('db.insert(tasks).values({ title: [a, b]?.join(" ") });'), ['tasks.title built'], 'an optional call');
    assert.deepEqual(scan('db.insert(tasks).values({ title: x.slice(0, 9) });'), [], 'another call');
    // The write: each shape the scan reads, one case.
    assert.deepEqual(scan('db?.insert(tasks).values({ title: a + b });'), ['tasks.title built'], 'an optional chain');
    assert.deepEqual(scan('(await db.insert(tasks)).values({ title: a + b });'), ['tasks.title built'], 'an awaited chain');
    assert.deepEqual(scan('const T = tasks; db.insert(T).values({ title: a + b });'), ['tasks.title built'], 'a table by a name bound to it');
    assert.deepEqual(scan('db.insert(schema.tasks).values({ title: a + b });'), ['tasks.title built'], 'a table as a module\'s member');
    assert.deepEqual(scan('db.insert(tasks).values([{ title: a + b }]);'), ['tasks.title built'], 'an array of rows');
    assert.deepEqual(scan('db.insert(tasks).values(xs.map((x) => ({ title: x + "!" })));'), ['tasks.title built'], 'rows a .map arrow returns');
    assert.deepEqual(scan('db.insert(tasks).values(xs.map((x) => { const t = x + "!"; return { title: t }; }));'), ['tasks.title built'], 'a .map arrow\'s block, its own binding');
    assert.deepEqual(scan('const extra = { title: a + b }; db.insert(tasks).values({ id, ...extra });'), ['tasks.title built'], 'a spread of a bound object');
    assert.deepEqual(scan('db.insert(tasks).values({ id, ...(c ? { title: a + b } : {}) });'), ['tasks.title built'], 'a spread under ?:');
    assert.deepEqual(scan('db.insert(tasks).values({ id, ...(c && { title: a + b }) });'), ['tasks.title built'], 'a spread under &&');
    assert.deepEqual(scan('db.insert(tasks).values({ id }).onConflictDoUpdate({ target: tasks.id, set: { title: a + b } });'), ['tasks.title built'], 'an upsert\'s set');
    assert.deepEqual(scan('db.insert(tasks).values({ \'title\': a + b });'), ['tasks.title built'], 'a quoted key');
    assert.deepEqual(scan('db.insert(tasks).values({ [title]: a + b });'), [], 'a computed key is not read');
    assert.deepEqual(scan('db.insert(tasks).values({ title: fitColumn(tasks[\'title\'], a + b) });'), ['tasks.title wrong column'], 'a computed column is not the column');
    // Bindings: each place a name is found, one case.
    assert.deepEqual(scan('const t = a + b; const u = t; db.insert(tasks).values({ title: u });'), ['tasks.title built'], 'two hops');
    assert.deepEqual(scan('function f() { const t = a + b; db.insert(tasks).values({ title: t }); }'), ['tasks.title built'], 'a function body');
    assert.deepEqual(scan('switch (k) { case 1: const t = a + b; db.insert(tasks).values({ title: t }); }'), ['tasks.title built'], 'a switch case');
    assert.deepEqual(scan('const t = a + b; function g(t) { db.insert(tasks).values({ title: t }); }'), [], 'a parameter is not the outer name');
    assert.deepEqual(scan('const t = fitColumn(tasks.title, x); function g({ t }) { db.insert(tasks).values({ title: `${t}!` }); }'), ['tasks.title built'], 'a destructured parameter');
    assert.deepEqual(scan('const t = fitColumn(tasks.title, a + b); const g = (t) => db.insert(tasks).values({ title: t + "!" });'), ['tasks.title built'], 'a shadowed name is never held by the outer fit');
    // A bound object's values are read where it is declared, never where it is used (the second review).
    assert.deepEqual(scan('const title = `Follow up — ${n}`; const row = { id, title }; async function save(x) { const title = fitColumn(tasks.title, x); await db.insert(tasks).values(row); }'),
        ['tasks.title built'], 'an inner name of the same spelling is not the object\'s');
    assert.deepEqual(scan('const title = fitColumn(tasks.title, x); const row = { title }; function g() { const title = a + b; return db.insert(tasks).values(row); }'),
        [], 'and holds as declared');
    assert.deepEqual(scan('const extra = { a: 1 }; const row = { ...extra }; function g() { const extra = { ...row, title: a + b }; return db.insert(tasks).values(row); }'),
        [], 'a spread read in its own scope: no cycle, the inner extra never the row\'s');
    assert.deepEqual(scan('const row = { ...row2, title: a + b }; const row2 = { ...row }; db.insert(tasks).values(row);'),
        ['tasks.title built'], 'a spread that names its own holder ends, each object read once');
    // Each remaining rule, one case (the guard's own rules taken out in turn — six had none).
    assert.deepEqual(scan('db.insert(tasks).values({ title: fitColumn(tasks[title], a + b) });'), ['tasks.title wrong column'], 'a computed column by a name is not the column');
    assert.deepEqual(scan('db.insert(tasks)?.x.values({ title: a + b });'), ['tasks.title built'], 'an optional member in the chain');
    assert.deepEqual(scan('const t = a + b; function g({ t }) { db.insert(tasks).values({ title: t }); }'), [], 'a destructured parameter is not the outer name');
    assert.deepEqual(scan('const t = a + b; const cfg = { target: tasks.id, set: { title: t } }; function g() { const t = fitColumn(tasks.title, x); db.insert(tasks).values({ id }).onConflictDoUpdate(cfg); }'),
        ['tasks.title built'], 'an upsert\'s bound set read where it is declared');
});
