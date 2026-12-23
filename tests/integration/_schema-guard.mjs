// tests/integration/_schema-guard.mjs
//
// Fails ONE readable line instead of eighteen forty-line stack traces when the
// test database schema has drifted behind db/schema.ts.
//
// WHY THIS EXISTS (SESSION_HANDOFF section 5, and section 6 of the session before it)
// `test:int` targets DATABASE_URL_TEST -- a DIFFERENT Neon endpoint from the
// app's. Nothing keeps the two in step: `drizzle-kit push` runs against whichever
// config you name, and the test database is easy to forget because it has no UI
// and nobody looks at it.
//
// It has now drifted twice in two sessions. Both times the symptom was the same:
// every seeded suite died inside before() with a Postgres 42703 wrapped in the
// full Drizzle query, repeated once per test, and the actual instruction --
// "push the schema" -- appeared nowhere in several hundred lines of output.
//
// The check is deliberately CHEAP AND SPECIFIC. It asks the information schema
// whether the named columns exist. It does not compare the whole schema, because
// a full comparison is a second implementation of drizzle-kit that would drift
// on its own and start lying about a database that is fine.
//
// Add a column here when a schema change lands that the integration suites
// depend on. One line, and the next person gets a sentence instead of a wall.

import { sql } from 'drizzle-orm';

// [table, column] pairs the suites need. Newest first -- the most recently added
// column is the one most likely to be missing.
const REQUIRED = [
    ['quotes', 'show_discounts'],                    // §0.442: whether the customer's copy shows the discounts (db/apply-quote-show-discounts.mjs --test --apply)
    ['spiff_claims', 'rep_id'],                      // §0.367: a SPIFF claim's member by app id (db/apply-spiff-rep-id.mjs --test --apply)
    ['export_schedules', 'frequency'],               // §0.342: export schedule runs (db/apply-export-schedule-runs.mjs --test --apply)
    ['export_schedules', 'weekday'],                 // (same script)
    ['export_schedules', 'day_of_month'],            // (same script)
    ['export_schedules', 'time_utc'],                // (same script)
    ['export_schedules', 'recipient_ids'],           // (same script)
    ['export_schedules', 'active_since'],            // (same script)
    ['export_schedules', 'failure_kind'],            // (same script)
    ['export_runs', 'object_key'],                   // (same script)
    ['export_runs', 'slot_at'],                      // (same script)
    ['export_runs', 'attempts'],                     // (same script)
    ['export_runs', 'mail_state'],                   // (same script)
    ['export_runs', 'recipients'],                   // (same script)
    ['export_runs', 'notice_state'],                 // (same script)
    ['backups', 'object_key'],                       // §0.340: a snapshot's stored file (db/apply-backup-store.mjs --test --apply)
    ['backups', 'attempts'],                         // (same script)
    ['backup_schedule', 'weekday'],                  // (same script)
    ['digest_sends', 'day'],                         // §0.310: the digest's record of what it sent (db/apply-digest-sends.mjs --test --apply)
    ['opportunities', 'deal_score'],                 // AI scoring batch 2A: a deal's score, its chance of winning (db/apply-deal-score.mjs --test --apply)
    ['products', 'custom_price'],                    // §0.242: the Price Book's custom price (db/apply-product-custom-price.mjs --test --apply)
    ['quotes', 'tax_rate'],                          // §0.241: sales tax on quotes (db/apply-sales-tax.mjs --test --apply)
    ['quotes', 'tax_amount'],                        // (same script)
    ['quotes', 'tax_exempt'],                        // (same script)
    ['products', 'taxable'],                         // (same script)
    ['opportunities', 'close_date_history'],        // §0.239: a deal's close-date moves (db/apply-close-date-history.mjs --test --apply)
    ['invoices', 'id'],                             // §0.149: the invoice a job produces (db/apply-invoices.mjs --test)
    ['dispatch_jobs', 'quote_id'],                   // §0.149: the quote a job was made from (same script)
    ['dispatch_jobs', 'assigned_equipment_ids'],     // §0.116: the units reserved for a job at scheduling (db/apply-assigned-equipment.mjs --test)
    ['dispatch_jobs', 'public_token'],               // §0.111: the customer's status-link token and the notification trail (db/apply-customer-notifications.mjs --test)
    ['dispatch_plan_visits', 'id'],                 // §0.110: skipped/deferred plan occurrences (db/apply-plan-visits.mjs --test)
    ['dispatch_service_plans', 'renewal_lead_days'], // §0.110: how early a renewal surfaces (same script)
    ['activities', 'email_message_id'],  // §0.105: a logged email's From/To/Cc/Message-ID (db/apply-email-headers.mjs --test)
    ['site_job_heartbeats', 'site'],       // §0.100: scheduled-job heartbeats, per site (db/apply-site-job-heartbeats.mjs --test)
    ['audit_stream_destinations', 'id'],   // §0.87: audit streaming destinations (db/apply-audit-stream.mjs --test)
    ['coaching_notes', 'id'],      // §0.82: coaching notes in their own table
    ['users',          'team_joined_at'],   // §0.82: the first-day floor for team notes
    // Phase 2: ownership keys on ids. Every object-level authorization check
    // reads these, so a test database without them refuses every owned record
    // and the suites fail as 403s rather than as a missing column.
    ['accounts',      'owner_id'],
    ['contacts',      'owner_id'],
    ['opportunities', 'owner_id'],
    ['tasks',         'owner_id'],
    ['leads',         'owner_id'],
    ['activities',    'owner_id'],
    ['users', 'clerk_user_id'],   // identity split: users.id is app-owned, Clerk's id is an attribute
];

export async function assertTestSchema(db) {
    let present;
    try {
        const res = await db.execute(sql`
            SELECT table_name, column_name
              FROM information_schema.columns
             WHERE table_schema = 'public'
        `);
        const rows = Array.isArray(res) ? res : (res?.rows ?? []);
        present = new Set(rows.map((r) => `${r.table_name}.${r.column_name}`));
    } catch (e) {
        throw new Error(
            `Could not read the test database schema: ${e.message}\n` +
            `  Is DATABASE_URL_TEST set, and is that database reachable?`
        );
    }

    const missing = REQUIRED.filter(([t, c]) => !present.has(`${t}.${c}`));
    if (missing.length === 0) return;

    throw new Error(
        `\n\n  THE TEST DATABASE SCHEMA IS BEHIND db/schema.ts.\n\n` +
        `  Missing: ${missing.map(([t, c]) => `${t}.${c}`).join(', ')}\n\n` +
        `  Fix it with:\n\n` +
        `      npx drizzle-kit push --config=drizzle.test.config.ts\n\n` +
        `  That config exists because the app database and the test database are\n` +
        `  DIFFERENT Neon endpoints, and it refuses to run against the app one by\n` +
        `  host. Pushing to DATABASE_URL from the shell here does not work: under\n` +
        `  MINGW64 the node wrapper writes nothing to a pipe, so the URL captures\n` +
        `  as an empty string and drizzle-kit reports url: '' while appearing to\n` +
        `  have been overridden.\n\n` +
        `  Nothing below this line ran.\n`
    );
}
