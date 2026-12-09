// One-shot, ADDITIVE-ONLY, idempotent DDL for export schedule runs (state §0.342, OPEN_ITEMS §1 item 7.4 part 4e — Jeff,
// 8 Dec: "Picked Admins", "Stored, emailed link", "Like Backups", "Next slot after save", "It stops", "Its recipients").
// Mirrors db/schema.ts exactly. Safe on the shared Neon main branch: ALTER TABLE ... ADD COLUMN IF NOT EXISTS, each
// nullable, no default — no DROP, no type change, no row of any table touched, and a second run is a no-op. Code that
// does not know the columns (prod before the ship) is unaffected: it never names them.
//
//   export_schedules.frequency     varchar(20)   'Daily' | 'Weekly' | 'Monthly'; null = saved before §0.342 (held)
//   export_schedules.weekday       integer       Weekly's day, 0 (Sunday) .. 6 (Saturday)
//   export_schedules.day_of_month  integer       Monthly's day, 1 .. 28
//   export_schedules.time_utc      varchar(10)   'HH:MM', 00:00 .. 23:59, UTC
//   export_schedules.recipient_ids jsonb         the Admins picked, by member app id (users.id)
//   export_schedules.active_since  timestamp     only slots after it run (set on create, enable, cadence change, takeover)
//   export_schedules.failure_kind  varchar(20)   why it is failing: 'maker' | 'recipients' | 'setup' | 'run' | 'mail'
//   export_runs.object_key         varchar(300)  the stored file's key, exports/<orgId>/<runId>.<csv|json>; null = none
//   export_runs.slot_at            timestamp     the slot a scheduled run ran; null for Run now and ad-hoc
//   export_runs.attempts           integer       a slot's tries — a slot that failed before any email is tried up to 3
//   export_runs.mail_state         varchar(20)   null = no email began; 'marked' | 'sent' | 'partial' | 'unknown' | 'refused'
//   export_runs.recipients         jsonb         who the run emails and each outcome, by app id and name — no address
//   export_runs.notice_state       varchar(20)   a failure notice: null = none owed; 'queued'; 'marked' (never again)
//
// Guide §18c: DATABASE FIRST, THEN CODE. Run it against the TEST database before test:int, and against the APP
// database before any code that names a column runs anywhere (local netlify dev included — it reads the app database;
// drizzle's select of the whole row names every column the schema holds). Without --apply it only checks and says
// what it would do.
//
//     node --env-file=.env db/apply-export-schedule-runs.mjs --test --apply   (TEST database)
//     node --env-file=.env db/apply-export-schedule-runs.mjs                  (APP database: checks only)
//     node --env-file=.env db/apply-export-schedule-runs.mjs --apply          (APP database — shared by dev and production)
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
// table, column, data_type, character_maximum_length, the DDL type
const WANT = Object.freeze([
    ['export_schedules', 'frequency', 'character varying', 20, 'varchar(20)'],
    ['export_schedules', 'weekday', 'integer', null, 'integer'],
    ['export_schedules', 'day_of_month', 'integer', null, 'integer'],
    ['export_schedules', 'time_utc', 'character varying', 10, 'varchar(10)'],
    ['export_schedules', 'recipient_ids', 'jsonb', null, 'jsonb'],
    ['export_schedules', 'active_since', 'timestamp without time zone', null, 'timestamp'],
    ['export_schedules', 'failure_kind', 'character varying', 20, 'varchar(20)'],
    ['export_runs', 'object_key', 'character varying', 300, 'varchar(300)'],
    ['export_runs', 'slot_at', 'timestamp without time zone', null, 'timestamp'],
    ['export_runs', 'attempts', 'integer', null, 'integer'],
    ['export_runs', 'mail_state', 'character varying', 20, 'varchar(20)'],
    ['export_runs', 'recipients', 'jsonb', null, 'jsonb'],
    ['export_runs', 'notice_state', 'character varying', 20, 'varchar(20)'],
]);
const SCHEDULE_COLS = WANT.filter(([t]) => t === 'export_schedules').map(([, c]) => c);
const RUN_COLS = WANT.filter(([t]) => t === 'export_runs').map(([, c]) => c);
const columns = async () => sql`
    SELECT table_name, column_name, data_type, character_maximum_length AS len, is_nullable, column_default
    FROM information_schema.columns
    WHERE table_schema = 'public' AND ((table_name = 'export_schedules' AND column_name = ANY(${SCHEDULE_COLS}))
                                    OR (table_name = 'export_runs' AND column_name = ANY(${RUN_COLS})))`;

const before = await columns();
const [{ n: scheduleRows }] = await sql`SELECT count(*)::int AS n FROM "export_schedules"`;
const [{ n: runRows }] = await sql`SELECT count(*)::int AS n FROM "export_runs"`;
console.log(`export_schedules rows: ${scheduleRows} · export_runs rows: ${runRows} · present: ${before.map((c) => `${c.table_name}.${c.column_name}`).join(', ') || 'none'}`);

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
    const [{ n: scheduled }] = await sql`SELECT count(*)::int AS n FROM "export_schedules" WHERE "frequency" IS NOT NULL OR "weekday" IS NOT NULL OR "day_of_month" IS NOT NULL OR "time_utc" IS NOT NULL OR "recipient_ids" IS NOT NULL OR "active_since" IS NOT NULL OR "failure_kind" IS NOT NULL`;
    const [{ n: ran }] = await sql`SELECT count(*)::int AS n FROM "export_runs" WHERE "object_key" IS NOT NULL OR "slot_at" IS NOT NULL OR "attempts" IS NOT NULL OR "mail_state" IS NOT NULL OR "recipients" IS NOT NULL OR "notice_state" IS NOT NULL`;
    console.log(`schedules holding a new value: ${scheduled} · runs holding a new value: ${ran}`);
    console.log('OK — columns present and verified.');
};

// No process.exit on the checks-only path: on Windows an exit straight after the driver's last fetch can trip libuv's
// "UV_HANDLE_CLOSING" assertion (exit 127, seen on apply-backup-store.mjs's first run, 7 Dec) — the script ends when
// its work does.
if (!apply) {
    if (before.length === WANT.length) { console.log('checks only — every column is already there; its shape:'); await verify(); }
    else console.log(`checks only — nothing written. --apply runs ${WANT.length} ALTER TABLE ... ADD COLUMN IF NOT EXISTS (${WANT.map(([t, c, , , ddl]) => `${t}.${c} ${ddl}`).join(', ')}).`);
} else {
    await sql`ALTER TABLE "export_schedules" ADD COLUMN IF NOT EXISTS "frequency" varchar(20)`;
    await sql`ALTER TABLE "export_schedules" ADD COLUMN IF NOT EXISTS "weekday" integer`;
    await sql`ALTER TABLE "export_schedules" ADD COLUMN IF NOT EXISTS "day_of_month" integer`;
    await sql`ALTER TABLE "export_schedules" ADD COLUMN IF NOT EXISTS "time_utc" varchar(10)`;
    await sql`ALTER TABLE "export_schedules" ADD COLUMN IF NOT EXISTS "recipient_ids" jsonb`;
    await sql`ALTER TABLE "export_schedules" ADD COLUMN IF NOT EXISTS "active_since" timestamp`;
    await sql`ALTER TABLE "export_schedules" ADD COLUMN IF NOT EXISTS "failure_kind" varchar(20)`;
    await sql`ALTER TABLE "export_runs" ADD COLUMN IF NOT EXISTS "object_key" varchar(300)`;
    await sql`ALTER TABLE "export_runs" ADD COLUMN IF NOT EXISTS "slot_at" timestamp`;
    await sql`ALTER TABLE "export_runs" ADD COLUMN IF NOT EXISTS "attempts" integer`;
    await sql`ALTER TABLE "export_runs" ADD COLUMN IF NOT EXISTS "mail_state" varchar(20)`;
    await sql`ALTER TABLE "export_runs" ADD COLUMN IF NOT EXISTS "recipients" jsonb`;
    await sql`ALTER TABLE "export_runs" ADD COLUMN IF NOT EXISTS "notice_state" varchar(20)`;
    await verify();
}
