// One-shot, ADDITIVE-ONLY, idempotent DDL for a webhook subscription's delivery state (state §0.347 — OPEN_ITEMS §1
// item 7.6, batch C; Jeff, 9 Dec: "4 s, pause after 10"). Mirrors db/schema.ts `webhookSubscriptions` exactly: three
// nullable columns with no default — `failures` (the failed posts in a row the sender counted), `last_error` (the last
// ending not delivered, in fixed words) and `paused_at` (when its own failures paused it). Safe on the shared Neon main
// branch: ALTER TABLE ... ADD COLUMN IF NOT EXISTS of nullable columns — no DROP, no rewrite, no row touched, and a
// second run is a no-op. Code that does not know the columns (prod before the ship) is unaffected.
//
// Guide §18c: DATABASE FIRST, THEN CODE. Run it against the TEST database before test:int, and against the APP
// database before any code that names a column runs anywhere (local netlify dev included — it reads the app database;
// drizzle's select of the whole row names every column the schema holds, and dispatchWebhook selects the whole row).
// Without --apply it only checks and says what it would do.
//
//     node --env-file=.env db/apply-webhook-failures.mjs --test --apply   (TEST database)
//     node --env-file=.env db/apply-webhook-failures.mjs                  (APP database: checks only)
//     node --env-file=.env db/apply-webhook-failures.mjs --apply          (APP database — shared by dev and production)
//
// (Not drizzle-kit push: it diffs the WHOLE schema against a database also touched by hand — apply-coaching-notes.mjs.)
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
// column, data_type, the DDL type
const WANT = Object.freeze([
    ['failures', 'integer', 'integer'],
    ['last_error', 'text', 'text'],
    ['paused_at', 'timestamp without time zone', 'timestamp'],
]);
const COLS = WANT.map(([c]) => c);
const columns = async () => sql`
    SELECT column_name, data_type, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'webhook_subscriptions' AND column_name = ANY(${COLS})`;

const before = await columns();
const [{ n: rows }] = await sql`SELECT count(*)::int AS n FROM "webhook_subscriptions"`;
console.log(`webhook_subscriptions rows: ${rows} · present: ${before.map((c) => c.column_name).join(', ') || 'none'}`);

// Read back what the database actually holds — the verification is the point. Read only; run on both paths.
const verify = async () => {
    const after = await columns();
    for (const [c, type] of WANT) {
        const got = after.find((x) => x.column_name === c);
        if (!got) throw new Error(`webhook_subscriptions.${c} is missing`);
        if (got.data_type !== type) throw new Error(`webhook_subscriptions.${c} is ${got.data_type}, not ${type}`);
        if (got.is_nullable !== 'YES') throw new Error(`webhook_subscriptions.${c} is not nullable — the change must be additive and nullable`);
        if (got.column_default != null) throw new Error(`webhook_subscriptions.${c} has a default (${got.column_default}) — the design names none`);
        console.log(`  webhook_subscriptions.${c}  ${got.data_type}  nullable=${got.is_nullable}  default=${got.column_default ?? ''}`);
    }
    const [{ n: holding }] = await sql`SELECT count(*)::int AS n FROM "webhook_subscriptions" WHERE "failures" IS NOT NULL OR "last_error" IS NOT NULL OR "paused_at" IS NOT NULL`;
    console.log(`subscriptions holding a new value: ${holding}`);
    console.log('OK — columns present and verified.');
};

// No process.exit on the checks-only path: on Windows an exit straight after the driver's last fetch can trip libuv's
// "UV_HANDLE_CLOSING" assertion (apply-export-schedule-runs.mjs) — the script ends when its work does.
if (!apply) {
    if (before.length === WANT.length) { console.log('checks only — every column is already there; its shape:'); await verify(); }
    else console.log(`checks only — nothing written. --apply runs ${WANT.length} ALTER TABLE ... ADD COLUMN IF NOT EXISTS (${WANT.map(([c, , ddl]) => `webhook_subscriptions.${c} ${ddl}`).join(', ')}).`);
} else {
    await sql`ALTER TABLE "webhook_subscriptions" ADD COLUMN IF NOT EXISTS "failures" integer`;
    await sql`ALTER TABLE "webhook_subscriptions" ADD COLUMN IF NOT EXISTS "last_error" text`;
    await sql`ALTER TABLE "webhook_subscriptions" ADD COLUMN IF NOT EXISTS "paused_at" timestamp`;
    await verify();
}
