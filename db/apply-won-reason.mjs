// One-shot, ADDITIVE-ONLY, idempotent DDL: why a deal was won (state §0.372; Jeff, 19 Dec: "Save it" — the shared database
// on Jeff's go, before any code that names the column). Mirrors db/schema.ts. Safe on the shared Neon main branch: ALTER
// TABLE ... ADD COLUMN IF NOT EXISTS, nullable, no default — no row rewritten, no DROP, no type change; a second run is a
// no-op. Code that does not know the column (dev and prod before the batch) never names it, so it is unaffected.
//
//   opportunities.won_reason   text, nullable   the reason picked from the org's "Reasons won" list, as picked
//
// Guide §18c: DATABASE FIRST, THEN CODE. The TEST database before test:int; the APP database before any code that names the
// column runs anywhere (local netlify dev included). Without --apply it only checks.
//
//     node --env-file=.env db/apply-won-reason.mjs --test --apply   (TEST database)
//     node --env-file=.env db/apply-won-reason.mjs                  (APP database: checks only)
//     node --env-file=.env db/apply-won-reason.mjs --apply          (APP database — shared by dev and production)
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
const column = async () => sql`
    SELECT data_type, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'opportunities' AND column_name = 'won_reason'`;

const before = await column();
const [{ n: deals }] = await sql`SELECT count(*)::int AS n FROM "opportunities"`;
console.log(`opportunities rows: ${deals} · won_reason: ${before.length ? `present (${before[0].data_type})` : 'absent'}`);
if (!apply) {
    console.log(before.length ? 'checks only — the column is already there; nothing to do.'
        : 'checks only — nothing written. --apply runs: ALTER TABLE "opportunities" ADD COLUMN IF NOT EXISTS "won_reason" text');
    process.exit(0);
}

await sql`ALTER TABLE "opportunities" ADD COLUMN IF NOT EXISTS "won_reason" text`;

// Read back what the database actually holds — the verification is the point.
const [got] = await column();
if (!got) throw new Error('opportunities.won_reason is missing after the ALTER');
if (got.data_type !== 'text') throw new Error(`opportunities.won_reason is ${got.data_type}, not text`);
if (got.is_nullable !== 'YES') throw new Error('opportunities.won_reason is not nullable — the change must be additive and nullable');
if (got.column_default != null) throw new Error(`opportunities.won_reason has a default (${got.column_default}) — the design names none`);
console.log(`  opportunities.won_reason  ${got.data_type}  nullable=${got.is_nullable}  default=none`);
console.log('OK — column present and verified.');
