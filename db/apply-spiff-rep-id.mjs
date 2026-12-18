// One-shot, ADDITIVE-ONLY, idempotent DDL: a SPIFF claim's member by app id (state §0.367; B13; rep-deals ANSWERS.md
// Q14 A; Jeff, 17 Dec: "Go (Recommended)" — the test database, then the shared main by his hand, before any code names
// the column). Mirrors db/schema.ts once the batch lands. Safe on the shared Neon main branch: ALTER TABLE ... ADD COLUMN
// IF NOT EXISTS (nullable, no default — no row rewritten) and CREATE INDEX CONCURRENTLY IF NOT EXISTS (never blocks a
// writer) — no DROP, no type change, no row touched; a second run is a no-op. Code that does not know the column (dev and
// prod before the batch) is unaffected: it never names it.
//
//   spiff_claims.rep_id            text, nullable   the member the claim is for — users.id (usr_…), never a Clerk id
//   spiff_claims_org_rep_idx       (org_id, rep_id) a Sales Rep's claims read by id in her org
//
// The column is filled for new claims by the batch's code; old claims are filled on a separate go, after prod ship 2
// (Jeff, 17 Dec: "Once, after prod ship 2"), by another script. This one writes no row.
//
// Guide §18c: DATABASE FIRST, THEN CODE. The TEST database before test:int; the APP database before any code that
// names the column runs anywhere (local netlify dev included). Without --apply it only checks.
//
//     node --env-file=.env db/apply-spiff-rep-id.mjs --test --apply   (TEST database)
//     node --env-file=.env db/apply-spiff-rep-id.mjs                  (APP database: checks only)
//     node --env-file=.env db/apply-spiff-rep-id.mjs --apply          (APP database — shared by dev and production)
import { neon } from '@neondatabase/serverless';

const useTest = process.argv.includes('--test');
const apply = process.argv.includes('--apply');
const url = (useTest ? process.env.DATABASE_URL_TEST : process.env.NETLIFY_DATABASE_URL || '').trim();
if (!url) throw new Error(`${useTest ? 'DATABASE_URL_TEST' : 'NETLIFY_DATABASE_URL'} is not set — run with node --env-file=.env`);
if (!/^postgres(ql)?:\/\//.test(url)) throw new Error('the database URL does not look like a postgres URL');
const host = new URL(url).host;
// The test path never reaches the shared app database (drizzle.test.config.ts's guard, by host).
if (useTest && host.includes('ep-soft-morning')) throw new Error(`Refusing: ${host} is the SHARED APP database, not the test branch. Check DATABASE_URL_TEST.`);
console.log('target:', host, useTest ? '(TEST database)' : '(APP database — shared by dev and production)', apply ? '— APPLY' : '— checks only (no --apply)');

const sql = neon(url);
const INDEX = 'spiff_claims_org_rep_idx';

const column = async () => sql.query(`
    SELECT data_type, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'spiff_claims' AND column_name = 'rep_id'`);
const index = async () => sql.query(`
    SELECT c.relname AS name, i.indisunique AS unique, i.indisvalid AS valid, pg_get_indexdef(i.indexrelid) AS def
    FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
    WHERE i.indrelid = 'spiff_claims'::regclass AND c.relname = $1`, [INDEX]);

// ── checks (read-only) ──
const [{ n: claims }] = await sql.query('SELECT count(*)::int AS n FROM spiff_claims');
const colBefore = await column();
const idxBefore = await index();
console.log(`spiff_claims rows: ${claims} · rep_id: ${colBefore.length ? 'present' : 'absent'} · ${INDEX}: ${idxBefore.length ? `present (valid=${idxBefore[0].valid})` : 'absent'}`);
if (!apply) {
    console.log(colBefore.length && idxBefore.length && idxBefore[0].valid ? 'checks only — the column and its index are already there; nothing to do.'
        : `checks only — nothing written. --apply runs ALTER TABLE spiff_claims ADD COLUMN IF NOT EXISTS rep_id text, then CREATE INDEX CONCURRENTLY IF NOT EXISTS ${INDEX} ON spiff_claims (org_id, rep_id).`);
    process.exit(0);
}

// ── apply ──
await sql.query('ALTER TABLE "spiff_claims" ADD COLUMN IF NOT EXISTS "rep_id" text');
await sql.query(`CREATE INDEX CONCURRENTLY IF NOT EXISTS "${INDEX}" ON "spiff_claims" ("org_id", "rep_id")`);

// Read back what the database actually holds — the verification is the point. A CONCURRENTLY build that failed leaves an
// INVALID index behind; that is a failure here.
const [got] = await column();
if (!got) throw new Error('spiff_claims.rep_id is missing after the ALTER');
if (got.data_type !== 'text') throw new Error(`spiff_claims.rep_id is ${got.data_type}, not text`);
if (got.is_nullable !== 'YES') throw new Error('spiff_claims.rep_id is not nullable — the change must be additive and nullable');
if (got.column_default != null) throw new Error(`spiff_claims.rep_id has a default (${got.column_default}) — the design names none`);
console.log(`  spiff_claims.rep_id  ${got.data_type}  nullable=${got.is_nullable}`);
const [ix] = await index();
if (!ix) throw new Error(`${INDEX} is missing after the apply`);
if (ix.unique || !ix.valid) throw new Error(`${INDEX} is present but unique=${ix.unique} valid=${ix.valid} — drop it by hand and run again`);
if (!/\(org_id, rep_id\)/.test(ix.def)) throw new Error(`${INDEX} is not on (org_id, rep_id): ${ix.def}`);
console.log(`  ${INDEX}  valid=${ix.valid}  ${ix.def}`);
const [{ n: held }] = await sql.query('SELECT count(*)::int AS n FROM spiff_claims WHERE rep_id IS NOT NULL');
console.log(`claims holding a rep_id: ${held} of ${claims}`);
console.log('OK — column and index present and verified.');
