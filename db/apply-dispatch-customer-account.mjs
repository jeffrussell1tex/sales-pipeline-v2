// One-shot, ADDITIVE-ONLY, idempotent DDL: one dispatch customer for one CRM account, in each org (state §0.318;
// OPEN_ITEMS §4.4 — Jeff, 1 Dec: "Block duplicate customers"). Mirrors db/schema.ts `dispatch_customers_org_account_uq`.
// Safe on the shared Neon main branch: CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS only — no DROP, no ALTER, no row
// touched; a second run is a no-op.
//
// WHY. dispatch-customers.mjs asked for another customer of the account before its insert, with no index under it, so
// two creates at one instant could both pass; a merge and a backup restore could put a second customer on an account.
// The code refuses each in words; this index makes a second one impossible under any of them.
//
// It REFUSES to build an index the data would break: it counts, read-only, the accounts each org has two or more
// customers on, and stops on any. It prints counts per org (the org id cut short), never a name, an id or a customer.
// A blank account ('') is no link — the index leaves it out, as it leaves out none. Without --apply it only checks.
//
// THE ORDER — the exception to guide §18c's "database first, then code" (state §0.318; the review): the APP database is
// shared by dev AND production, and production's code (master, before §0.318) has no answer for this index — its
// customer create and quote -> job retry the index's refusal as a number and answer 500, its merge answers 500, and its
// restore skips a customer silently. So: (1) ship §0.318 to production first (master); (2) then this script, checks only,
// against the APP database; (3) then --apply, on Jeff's word. The code here copes with the index absent and present.
// The TEST database may take it at any time.
//
//     node --env-file=.env db/apply-dispatch-customer-account.mjs --test --apply   (TEST database)
//     node --env-file=.env db/apply-dispatch-customer-account.mjs                  (APP database: checks only)
//     node --env-file=.env db/apply-dispatch-customer-account.mjs --apply          (APP database — shared by dev and production)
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
const INDEX_NAME = 'dispatch_customers_org_account_uq';
const DDL = `CREATE UNIQUE INDEX CONCURRENTLY IF NOT EXISTS ${INDEX_NAME} ON dispatch_customers (org_id, account_id) WHERE account_id IS NOT NULL AND account_id <> ''`;

const indexesNow = async () => sql.query(`
    SELECT c.relname AS name, i.indisunique AS unique, i.indisvalid AS valid, pg_get_indexdef(i.indexrelid) AS def
    FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid
    WHERE i.indrelid = 'dispatch_customers'::regclass ORDER BY c.relname`);

// ── checks (read-only) ──
const [{ n: rows }] = await sql.query('SELECT count(*)::int AS n FROM dispatch_customers');
const [{ n: linked }] = await sql.query("SELECT count(*)::int AS n FROM dispatch_customers WHERE account_id IS NOT NULL AND account_id <> ''");
const [{ n: blank }] = await sql.query("SELECT count(*)::int AS n FROM dispatch_customers WHERE account_id = ''");
const dup = await sql.query(`
    SELECT left(org_id, 12) AS org, count(*)::int AS accounts, sum(n)::int AS customers
    FROM (SELECT org_id, account_id, count(*) AS n FROM dispatch_customers
          WHERE account_id IS NOT NULL AND account_id <> '' GROUP BY org_id, account_id HAVING count(*) > 1) d
    GROUP BY org_id ORDER BY 1`);
console.log(`dispatch customers: ${rows} · linked to an account: ${linked} · a blank account (no link): ${blank}`);
console.log(`accounts with two or more customers: ${dup.length ? dup.map((d) => `${d.org}… ${d.accounts} account(s), ${d.customers} customers`).join('; ') : 'none'}`);
console.log('indexes before:');
for (const i of await indexesNow()) console.log(`  ${i.name}  unique=${i.unique} valid=${i.valid}`);
if (dup.length) throw new Error('duplicates present — refusing to build a unique index over them. Nothing written.');
if (!apply) { console.log('checks only — nothing written. Pass --apply to build the index.'); process.exit(0); }

// ── apply ──
await sql.query(DDL);

// Read back what the database actually holds — the verification is the point. A CONCURRENTLY build that failed
// leaves an INVALID index behind; that is a failure here.
const after = await indexesNow();
console.log('indexes after:');
for (const i of after) console.log(`  ${i.name}  unique=${i.unique} valid=${i.valid}  ${i.def}`);
const got = after.find((i) => i.name === INDEX_NAME);
if (!got) throw new Error(`${INDEX_NAME} is missing after the apply`);
if (!got.unique || !got.valid) throw new Error(`${INDEX_NAME} is present but unique=${got.unique} valid=${got.valid} — drop it by hand and run again`);
if (!/\(org_id, account_id\) WHERE \(\(account_id IS NOT NULL\) AND \(account_id <> ''::text\)\)/.test(got.def)) throw new Error(`${INDEX_NAME} is present with another definition: ${got.def}`);
console.log(`OK — ${INDEX_NAME} present, unique, valid and verified.`);
