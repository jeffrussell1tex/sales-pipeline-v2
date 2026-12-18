// tests/spiff-rep-id.test.mjs
//
// State §0.367 (B13; rep-deals ANSWERS.md Q14 A; Jeff, 17 Dec: "Go (Recommended)") — a SPIFF claim's member by app id
// needs spiff_claims.rep_id on BOTH databases before any code names it (guide §18c: database first, then code). This
// file pins the one script that adds it: additive and nullable, its index built CONCURRENTLY, checks only without
// --apply, the test path refusing the shared app database, every change read back. The schema's own line and the
// endpoint's use of the column ride the batch that names it, once main holds it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
// The code alone: every line comment gone, so a pin never matches a comment that quotes it.
const code = (s) => s.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
const outsideStrings = (s) => s.replace(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g, '');

test('db/apply-spiff-rep-id.mjs: one nullable text column and one index, nothing else written', () => {
    const s = code(read('db/apply-spiff-rep-id.mjs'));
    const ddl = [...s.matchAll(/await sql\.query\((['"`])((?:ALTER|CREATE|DROP|DELETE|UPDATE|INSERT|TRUNCATE)(?:(?!\1)[^\n])*)\1/g)].map((m) => m[2]);
    assert.deepEqual(ddl, [
        'ALTER TABLE "spiff_claims" ADD COLUMN IF NOT EXISTS "rep_id" text',
        'CREATE INDEX CONCURRENTLY IF NOT EXISTS "${INDEX}" ON "spiff_claims" ("org_id", "rep_id")',
    ], 'the two statements, in order — additive, idempotent, no default, no NOT NULL');
    assert.ok(s.includes("const INDEX = 'spiff_claims_org_rep_idx';"));
    assert.ok(!/\b(DROP|DELETE|UPDATE|INSERT|TRUNCATE)\b/i.test(outsideStrings(s)), 'no destructive statement outside strings');
    assert.equal((s.match(/await sql\.query\(/g) || []).length, 4, 'the two writes and two counts — no other statement awaited directly');
    assert.equal((s.match(/sql\.query\(/g) || []).length, 6, 'and the two read-only helpers (the column, the index)');
});

test('db/apply-spiff-rep-id.mjs: checks only without --apply — every read before any write, and it stops there', () => {
    const s = code(read('db/apply-spiff-rep-id.mjs'));
    const stop = s.indexOf('if (!apply) {');
    const firstWrite = s.indexOf('await sql.query(\'ALTER TABLE');
    assert.ok(stop > 0 && firstWrite > stop, 'the checks-only stop comes before the first write');
    assert.ok(s.slice(stop, firstWrite).includes('process.exit(0);'), 'and exits there');
    assert.ok(s.includes("const apply = process.argv.includes('--apply');"));
});

test('db/apply-spiff-rep-id.mjs: the test path never reaches the shared app database', () => {
    const s = code(read('db/apply-spiff-rep-id.mjs'));
    assert.ok(s.includes("const url = (useTest ? process.env.DATABASE_URL_TEST : process.env.NETLIFY_DATABASE_URL || '').trim();"));
    assert.ok(s.includes("if (useTest && host.includes('ep-soft-morning')) throw new Error("), 'the shared host refused on --test');
    assert.ok(s.includes("if (useTest && host.includes('ep-soft-morning'))") && s.indexOf("if (useTest && host.includes('ep-soft-morning'))") < s.indexOf('const sql = neon(url);'), 'before any connection');
});

test('db/apply-spiff-rep-id.mjs: what it built is read back — type, nullable, no default, a VALID non-unique index on (org_id, rep_id)', () => {
    const s = code(read('db/apply-spiff-rep-id.mjs'));
    const readBack = s.slice(s.indexOf('CREATE INDEX CONCURRENTLY'));
    for (const check of [
        "if (!got) throw new Error('spiff_claims.rep_id is missing after the ALTER');",
        "if (got.data_type !== 'text') throw",
        "if (got.is_nullable !== 'YES') throw",
        'if (got.column_default != null) throw',
        'if (!ix) throw',
        'if (ix.unique || !ix.valid) throw',   // a failed CONCURRENTLY build leaves an INVALID index: a failure here
        'if (!/\\(org_id, rep_id\\)/.test(ix.def)) throw',
    ]) assert.ok(readBack.includes(check), check);
});

test('db/schema.ts names what the script built — rep_id text, nullable, no default, and the index on (org_id, rep_id) by the same name; the integration suites refuse a test database without it (§0.367)', () => {
    const schema = read('db/schema.ts');
    const table = schema.slice(schema.indexOf("export const spiffClaims = pgTable('spiff_claims', {"), schema.indexOf(']);', schema.indexOf("export const spiffClaims = pgTable('spiff_claims', {")));
    assert.ok(table.length > 0, 'the table');
    assert.match(table, /\n    repId:\s+text\('rep_id'\),/, 'a nullable text column, no default — as the ALTER added it');
    assert.ok(!/repId:[^\n]*(notNull|default)/.test(table), 'never NOT NULL, never a default');
    const script = code(read('db/apply-spiff-rep-id.mjs'));
    const name = /const INDEX = '([^']+)';/.exec(script)[1];
    assert.ok(table.includes(`index('${name}').on(t.orgId, t.repId),`), 'the index the script built, by its name, on its columns');
    const guard = read('tests/integration/_schema-guard.mjs');
    assert.ok(guard.includes("['spiff_claims', 'rep_id'],"), 'REQUIRED names it');
});

test('this file is graded by the harness (§0.367)', () => {
    const suites = readFileSync(new URL('../scripts/mutate-import.mjs', import.meta.url), 'utf8').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/spiff-rep-id.test.mjs'), 'SUITES runs this file');
});
