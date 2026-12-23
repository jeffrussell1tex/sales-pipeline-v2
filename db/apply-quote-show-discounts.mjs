// One-shot, ADDITIVE-ONLY, idempotent DDL: whether a quote's customer copy shows its line discounts (state §0.442; Jeff, 23 Dec:
// "allow a rep to choose to show the discount or not"). Mirrors db/schema.ts once the batch lands. Safe on the shared Neon main
// branch: ALTER TABLE ... ADD COLUMN IF NOT EXISTS (nullable, no default — no row rewritten) — no DROP, no type change, no row
// touched, no index; a second run is a no-op. Code that does not know the column (dev and prod before the batch) is unaffected:
// it never names it.
//
//   quotes.show_discounts   boolean, nullable   true: each line's list price and percent are on the customer's copy; none or
//                                               false: the price after the discount alone (every quote written before it)
//
// Guide §18c: DATABASE FIRST, THEN CODE. The TEST database before test:int; the APP database before any code that
// names the column runs anywhere (local netlify dev included). Without --apply it only checks.
//
//     node --env-file=.env db/apply-quote-show-discounts.mjs --test --apply   (TEST database)
//     node --env-file=.env db/apply-quote-show-discounts.mjs                  (APP database: checks only)
//     node --env-file=.env db/apply-quote-show-discounts.mjs --apply          (APP database — shared by dev and production)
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
const column = async () => sql.query(`
    SELECT data_type, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'quotes' AND column_name = 'show_discounts'`);

// ── checks (read-only) ──
const [{ n: rows }] = await sql.query('SELECT count(*)::int AS n FROM quotes');
const before = await column();
console.log(`quotes rows: ${rows} · show_discounts: ${before.length ? 'present' : 'absent'}`);
if (!apply) {
    console.log(before.length ? 'checks only — the column is already there; nothing to do.'
        : 'checks only — nothing written. --apply runs ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "show_discounts" boolean.');
    process.exit(0);
}

// ── apply ──
await sql.query('ALTER TABLE "quotes" ADD COLUMN IF NOT EXISTS "show_discounts" boolean');

// Read back what the database actually holds — the verification is the point.
const [got] = await column();
if (!got) throw new Error('quotes.show_discounts is missing after the ALTER');
if (got.data_type !== 'boolean') throw new Error(`quotes.show_discounts is ${got.data_type}, not boolean`);
if (got.is_nullable !== 'YES') throw new Error('quotes.show_discounts is not nullable — the change must be additive and nullable');
if (got.column_default != null) throw new Error(`quotes.show_discounts has a default (${got.column_default}) — the design names none`);
console.log(`  quotes.show_discounts  ${got.data_type}  nullable=${got.is_nullable}`);
const [{ n: held }] = await sql.query('SELECT count(*)::int AS n FROM quotes WHERE show_discounts IS NOT NULL');
console.log(`quotes holding a value: ${held} of ${rows}`);
console.log('OK — column present and verified.');
