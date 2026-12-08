// One-shot, ADDITIVE-ONLY, idempotent DDL for stored backups (state §0.340, batch 4d — Jeff, 7 Dec: snapshots stored in
// the R2 bucket Documents uses; a scheduled job takes each org's at its saved time; Weekly on a picked weekday). Mirrors
// db/schema.ts exactly. Safe on the shared Neon main branch: ALTER TABLE ... ADD COLUMN IF NOT EXISTS, each nullable,
// no default — no DROP, no type change, no row of any table touched, and a second run is a no-op. Code that does not
// know the columns (prod before the ship) is unaffected: it never names them.
//
//   backups.object_key          varchar(300)  the stored file's key, backups/<orgId>/<id>.json; null = no file
//   backups.attempts            integer       a scheduled slot's tries — a failed slot is claimed again while under 3
//   backup_schedule.weekday     integer       Weekly's day, 0 (Sunday) .. 6 (Saturday)
//
// Guide §18c: DATABASE FIRST, THEN CODE. Run it against the TEST database before test:int, and against the APP
// database before any code that names a column runs anywhere (local netlify dev included — it reads the app database;
// drizzle's select of the whole row names every column the schema holds). Without --apply it only checks and says
// what it would do.
//
//     node --env-file=.env db/apply-backup-store.mjs --test --apply   (TEST database)
//     node --env-file=.env db/apply-backup-store.mjs                  (APP database: checks only)
//     node --env-file=.env db/apply-backup-store.mjs --apply          (APP database — shared by dev and production)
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
// table, column, data_type, character_maximum_length
const WANT = [
    ['backups', 'object_key', 'character varying', 300],
    ['backups', 'attempts', 'integer', null],
    ['backup_schedule', 'weekday', 'integer', null],
];
const columns = async () => sql`
    SELECT table_name, column_name, data_type, character_maximum_length AS len, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public' AND ((table_name = 'backups' AND column_name IN ('object_key', 'attempts'))
                                    OR (table_name = 'backup_schedule' AND column_name = 'weekday'))`;

const before = await columns();
const [{ n: backupRows }] = await sql`SELECT count(*)::int AS n FROM "backups"`;
const [{ n: scheduleRows }] = await sql`SELECT count(*)::int AS n FROM "backup_schedule"`;
console.log(`backups rows: ${backupRows} · backup_schedule rows: ${scheduleRows} · present: ${before.map((c) => `${c.table_name}.${c.column_name}`).join(', ') || 'none'}`);

// Read back what the database actually holds — the verification is the point. Read only; run on both paths.
const verify = async () => {
    const after = await columns();
    for (const [t, c, type, len] of WANT) {
        const got = after.find((x) => x.table_name === t && x.column_name === c);
        if (!got) throw new Error(`${t}.${c} is missing`);
        if (got.data_type !== type) throw new Error(`${t}.${c} is ${got.data_type}, not ${type}`);
        if ((got.len ?? null) !== len) throw new Error(`${t}.${c} has length ${got.len}, not ${len}`);
        if (got.is_nullable !== 'YES') throw new Error(`${t}.${c} is not nullable — the change must be additive and nullable`);
        if (got.column_default != null) throw new Error(`${t}.${c} has a default (${got.column_default}) — the design names none`);
        console.log(`  ${t}.${c}  ${got.data_type}${got.len ? `(${got.len})` : ''}  nullable=${got.is_nullable}  default=${got.column_default ?? ''}`);
    }
    const [{ n: keyed }] = await sql`SELECT count(*)::int AS n FROM "backups" WHERE "object_key" IS NOT NULL OR "attempts" IS NOT NULL`;
    const [{ n: dayed }] = await sql`SELECT count(*)::int AS n FROM "backup_schedule" WHERE "weekday" IS NOT NULL`;
    console.log(`backups holding an object_key or attempts: ${keyed} · schedules holding a weekday: ${dayed}`);
    console.log('OK — columns present and verified.');
};

// No process.exit on the checks-only path: on Windows an exit straight after the driver's last fetch can trip libuv's
// "UV_HANDLE_CLOSING" assertion (exit 127, seen on this script's first run, 7 Dec) — the script ends when its work does.
if (!apply) {
    if (before.length === WANT.length) { console.log('checks only — every column is already there; its shape:'); await verify(); }
    else console.log('checks only — nothing written. --apply runs three ALTER TABLE ... ADD COLUMN IF NOT EXISTS (backups.object_key varchar(300), backups.attempts integer, backup_schedule.weekday integer).');
} else {
    await sql`ALTER TABLE "backups" ADD COLUMN IF NOT EXISTS "object_key" varchar(300)`;
    await sql`ALTER TABLE "backups" ADD COLUMN IF NOT EXISTS "attempts" integer`;
    await sql`ALTER TABLE "backup_schedule" ADD COLUMN IF NOT EXISTS "weekday" integer`;
    await verify();
}
