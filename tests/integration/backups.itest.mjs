// tests/integration/backups.itest.mjs
// Real backups (state §0.340, batch 4d; Jeff, 7 Dec). Against the test database, through the real backup handler and the
// real job; the auth mock fakes the SIGN-IN only, the mailer is a recorder, and the file store is a Map handed in
// through _backupStore.mjs's seam — nothing here calls R2, Resend, Clerk or any network service.
//   K1  a manual snapshot: its file holds the tables a restore takes, this org's rows alone, no credential, every date as the database
//       prints it; its row ready with the file's count and key; the list shows it stored, with its maker's name
//   K2  the download link: this org's stored ready snapshot only (another org's id 404, a pre-4d row and a missing file
//       409 noFile, a zone Intl cannot read 400 — none writes an audit row); its audit row written BEFORE the link — a
//       link that fails leaves the row
//   K3  restore by id adds back a deleted record — its created date as the snapshot holds it — and changes no edited
//       one; its import row ready, its source the snapshot; another org's id is a 404
//   K4  a restore lands a member inactive with no login, leaves out one whose login a member here holds and an erased
//       person, never lands a Slack webhook — and says each
//   K5  the job: a due org's slot claimed once (a second run takes none), a stale running row failed and said, retention
//       keeps the newest stored snapshot (a newer restore row is none) and deletes only this org's old rows and their
//       files; a failed snapshot mailed once to the failure address, the run a 500; org B touches nothing of A; a failure
//       an earlier run did not mail is mailed on the next, once; a file that will not go is said once a day, the run a 500
//   K6  a UKG-size org (~2,400 rows): snapshot and restore by id timed
//   K11 a restore by the wider rule (§0.341 C3): the person, a customer's locations and jobs, the logs and tasks theirs
//       alone left out, a shared one trimmed; a held customer keeps its job; an active member's address never; each said
//   K12 a snapshot after an erasure is completed holds no one it names (§0.341 C4); another org's request leaves none out
//   K14 the 90-day ceiling (§0.341): an only snapshot 91 days old is past retention, overdue and deleted, said; one at
//       89 days is kept — two orgs, one row each
//   K16 a deleted plan, skipped visit and time off come back from a stored snapshot (§0.436)
//   K15 the list's counts are of every row of the org: a stored one ready, a snapshot, with a file (§0.432)
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;
// No Clerk call: an org's name is read from its settings row alone (_orgIdentity.mjs clerkOrgName needs the key).
delete process.env.CLERK_SECRET_KEY;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

const roles = await import('../../src/utils/roles.js');
const roleGate = await import('../../netlify/functions/_roleGate.mjs');

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            return { userId: `clerk_itest_backups_${orgId}`, orgId, userRole: 'Admin', managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: roleGate.requireWrite, requireRole: roleGate.requireRole,
    },
});
// The mailer records; the templates are the real ones (the failure mail's words are read back).
const sent = [];
const realMail = await import('../../netlify/functions/send-email.mjs');
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: { sendEmail: async (m) => { sent.push(m); return { success: true }; }, emailTemplates: realMail.emailTemplates },
});
const anyTemplate = new Proxy({}, { get: () => () => ({ subject: '', html: '', text: '' }) });
mock.module(new URL('../../netlify/functions/send-sms.mjs', import.meta.url).href, {
    namedExports: { sendSms: async () => ({ success: true }), smsTemplates: anyTemplate, normalizePhone: (p) => p },
});
mock.module(new URL('../../netlify/functions/webhooks.mjs', import.meta.url).href, {
    namedExports: { dispatchWebhook: async () => {} },
});
mock.module(new URL('../../netlify/functions/dispatch-automations.mjs', import.meta.url).href, {
    namedExports: { dispatchAutomations: async () => {} },
});

const { handler: backupFn } = await import('../../netlify/functions/backup.mjs');
const { runBackups } = await import('../../netlify/functions/backup-runs.mjs');
const { backupStoreSeam, keyOf, SNAPSHOT_TABLES } = await import('../../netlify/functions/_backupStore.mjs');
const { db } = await import('../../db/index.js');
const T = await import('../../db/schema.js');
const { eq, and, inArray, sql } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

// ORG NAMESPACE: this file owns 'itest_backups_*' — its orgs and every row id it writes (ids are global keys) — and ONLY
// this file writes to it (guide §18b25). Ids the handler and the job mint (snapshots', audit rows') are cleaned by org.
const A = 'itest_backups_A', B = 'itest_backups_B', C = 'itest_backups_C', U = 'itest_backups_U';
const V = 'itest_backups_V', W = 'itest_backups_W';   // K14's: one snapshot each (§0.341)
const X = 'itest_backups_X', Y = 'itest_backups_Y';   // K11's restore, K12's snapshot (§0.341)
const P0 = 'itest_backups_P';   // K16's (§0.436)
const ORGS = [A, B, C, U, V, W, X, Y, P0];
const ID = (s) => 'itest_backups_' + s;

// ── the file store: a Map, every call recorded; a key can be made to fail ─────
const objects = new Map();
const storeCalls = [];
const failKeys = new Set();
let signFails = false;
backupStoreSeam.client = {
    async send(cmd) {
        const kind = cmd.constructor.name;
        const key = cmd.input.Key;
        storeCalls.push({ kind, key });
        if (failKeys.has(key)) throw Object.assign(new Error(`store refused ${key}`), { name: 'InternalError' });
        if (kind === 'PutObjectCommand') { objects.set(key, cmd.input.Body); return {}; }
        if (kind === 'DeleteObjectCommand') { objects.delete(key); return {}; }
        if (!objects.has(key)) throw Object.assign(new Error('NotFound'), { name: kind === 'GetObjectCommand' ? 'NoSuchKey' : 'NotFound', $metadata: { httpStatusCode: 404 } });
        if (kind === 'GetObjectCommand') { const body = objects.get(key); return { Body: { transformToString: async () => body } }; }
        return {};
    },
};
backupStoreSeam.sign = async (_c, cmd, opts) => {
    if (signFails) throw new Error('signing failed');
    return `https://store.test/${cmd.input.Key}?expires=${opts.expiresIn}&cd=${encodeURIComponent(cmd.input.ResponseContentDisposition)}`;
};

const call = async (org, method, { body, qs } = {}) => {
    const res = await backupFn({
        httpMethod: method,
        headers: { 'x-test-org': org, 'content-type': 'application/json' },
        body: body === undefined ? null : typeof body === 'string' ? body : JSON.stringify(body),
        queryStringParameters: qs || {},
    });
    let parsed = {};
    try { parsed = JSON.parse(res.body || '{}'); } catch { /* not JSON */ }
    return { status: res.statusCode, body: parsed };
};
const audits = async (org, action) => db.select().from(T.auditLog).where(and(eq(T.auditLog.orgId, org), eq(T.auditLog.action, action)));
const backupRows = async (org) => db.select({ id: T.backups.id, type: T.backups.type, status: T.backups.status, objectKey: T.backups.objectKey, attempts: T.backups.attempts, recordCount: T.backups.recordCount })
    .from(T.backups).where(eq(T.backups.orgId, org));
const createdText = async (table, id) => (await db.execute(sql`select ${table.createdAt}::text as t from ${table} where ${table.id} = ${id}`)).rows[0]?.t;

const CLEAN = [...SNAPSHOT_TABLES.map((t) => t.table), T.backups, T.backupSchedule, T.auditLog, T.dsrQueue];
const cleanup = async () => { for (const t of CLEAN) await db.delete(t).where(inArray(t.orgId, ORGS)); };

const SECRETS = ['hooks.slack.com/services/ITEST', 'itest_form_token', 'enc:itest', 'sk-ant-itest', 'itest_status_token', 'itest_hubspot_request'];

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(T.settings).values([
        { id: 'settings_' + A, orgId: A, extra: { companyDisplayName: 'Backups A Co', anthropicApiKey: 'enc:itest', aiSettings: { byokKey: 'sk-ant-itest' },
            slackConfig: { webhookUrl: 'https://hooks.slack.com/services/ITEST', channel: '#x' }, connectedApps: { slack: true },
            webToLead: { enabled: true, token: 'itest_form_token' }, integrationRequests: { hubspot: 'itest_hubspot_request' },
            teams: [{ id: 'team_east', name: 'East' }] } },
        { id: 'settings_' + B, orgId: B, extra: { companyDisplayName: 'Backups B Co' } },
    ]);
    await db.insert(T.users).values([
        { id: ID('u_admin_a'), orgId: A, clerkUserId: 'clerk_itest_backups_' + A, name: 'Backups Admin A', email: 'backups-a@itest.local', role: 'Admin', active: true },
        { id: ID('u_rep_a'), orgId: A, clerkUserId: 'clerk_itest_backups_rep_a', name: 'Backups Rep A', email: 'backups-rep-a@itest.local', role: 'User', active: true },
        { id: ID('u_admin_b'), orgId: B, clerkUserId: 'clerk_itest_backups_' + B, name: 'Backups Admin B', email: 'backups-b@itest.local', role: 'Admin', active: true },
    ]);
    await db.insert(T.accounts).values([
        { id: ID('acc_a1'), orgId: A, name: 'Backups A Account', ownerId: ID('u_rep_a') },
        { id: ID('acc_b1'), orgId: B, name: 'Backups B Account' },
    ]);
    await db.insert(T.contacts).values([
        { id: ID('con_a_del'), orgId: A, firstName: 'Del', lastName: 'Eted', email: 'deleted@itest.local', accountId: ID('acc_a1') },
        { id: ID('con_a_edit'), orgId: A, firstName: 'Ed', lastName: 'Ited', email: 'edited@itest.local' },
        { id: ID('con_b1'), orgId: B, firstName: 'Bee', lastName: 'Contact', email: 'b@itest.local' },
    ]);
    // A created date of its own, in the past: the restore must put it back as it was.
    await db.execute(sql`update ${T.contacts} set created_at = '2025-03-04 05:06:07.123456' where ${T.contacts.id} = ${ID('con_a_del')}`);
    await db.insert(T.dispatchCustomers).values([{ id: ID('cust_a'), orgId: A, name: 'Backups A Customer' }]);
    await db.insert(T.dispatchJobs).values([{ id: ID('job_a'), orgId: A, customerId: ID('cust_a'), title: 'Backups A job', publicToken: 'itest_status_token' }]);
});
after(async () => {
    backupStoreSeam.client = null;
    backupStoreSeam.sign = null;
    await cleanup();
});

let snapA = null;   // K1's snapshot, restored by K3

test('K1 a manual snapshot: the 22 tables of this org alone, no credential, dates as the database prints them; the row ready; the list shows it stored, by its maker', async () => {
    const r = await call(A, 'POST');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    snapA = r.body;
    assert.match(snapA.id, /^bk_[0-9a-f]{24}$/);
    assert.equal(snapA.type, 'manual');
    assert.equal(snapA.status, 'ready');
    assert.equal(snapA.stored, true);
    assert.equal(snapA.by, 'Backups Admin A');
    assert.match(snapA.createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const json = objects.get(keyOf(A, snapA.id));
    assert.ok(json, 'the file is stored under keyOf(org, id)');
    const file = JSON.parse(json);
    assert.equal(file.schema, '2.0');
    assert.equal(file.orgId, A);
    assert.equal(Object.keys(file.entities).length + Object.keys(file.entities.dispatch).length - 1, 22, 'the 22 tables (the plans, their skipped or deferred visits and time off since §0.436)');
    const rows = [...Object.entries(file.entities).filter(([k]) => k !== 'dispatch').flatMap(([, v]) => v), ...Object.values(file.entities.dispatch).flat()];
    assert.equal(rows.length, 8, "the org's rows: its settings, 2 members, an account, 2 contacts, a customer and a job");
    assert.ok(rows.every((x) => x.orgId === A), 'this org\'s rows alone');
    assert.ok(!json.includes(B), 'nothing of org B');
    for (const s of SECRETS) assert.ok(!json.includes(s), `no credential: ${s}`);
    assert.equal(file.entities.settings[0].extra.teams[0].name, 'East', 'the rest of the settings as stored');
    const del = file.entities.contacts.find((c) => c.id === ID('con_a_del'));
    assert.equal(del.createdAt, '2025-03-04 05:06:07.123456', 'a date as the database prints it — never moved by a zone');
    const [row] = (await backupRows(A)).filter((x) => x.id === snapA.id);
    assert.equal(row.status, 'ready');
    assert.equal(row.objectKey, keyOf(A, snapA.id));
    assert.equal(row.recordCount, rows.length, 'every row the file holds');
    assert.equal((await audits(A, 'backup.created')).length, 1);
    const list = await call(A, 'GET');
    assert.equal(list.status, 200);
    const shown = list.body.snapshots.find((x) => x.id === snapA.id);
    assert.deepEqual({ type: shown.type, status: shown.status, stored: shown.stored, by: shown.by }, { type: 'manual', status: 'ready', stored: true, by: 'Backups Admin A' });
    assert.deepEqual(list.body.schedule, { frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '', saved: false });
    assert.deepEqual(list.body.scheduleNotes, []);
    const listB = await call(B, 'GET');
    assert.ok(!listB.body.snapshots.some((x) => x.id === snapA.id), 'org B never sees A\'s snapshot');
});

test('K2 the download link: this org\'s stored ready snapshot only, its audit row written first; refusals write none', async () => {
    const zoneBad = await call(A, 'GET', { qs: { id: snapA.id, link: '1', zone: 'Mars/Olympus' } });
    assert.equal(zoneBad.status, 400);
    assert.equal(zoneBad.body.field, 'zone');
    const other = await call(B, 'GET', { qs: { id: snapA.id, link: '1', zone: 'UTC' } });
    assert.equal(other.status, 404, 'another org\'s snapshot is none of B\'s');
    await db.insert(T.backups).values({ id: ID('bk_snap_old'), orgId: A, type: 'manual', status: 'ready', recordCount: 3, sizeBytes: 10, durationMs: 1 });
    const old = await call(A, 'GET', { qs: { id: ID('bk_snap_old'), link: '1', zone: 'UTC' } });
    assert.equal(old.status, 409);
    assert.equal(old.body.code, 'noFile');
    assert.equal((await audits(A, 'backup.downloaded')).length, 0, 'no refusal is recorded as a download');
    assert.equal((await audits(B, 'backup.downloaded')).length, 0);

    const ok = await call(A, 'GET', { qs: { id: snapA.id, link: '1', zone: 'America/Chicago' } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.match(ok.body.fileName, /^Accelerep_backup_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}\.json$/);
    assert.equal(ok.body.expiresIn, 300);
    assert.ok(ok.body.url.startsWith(`https://store.test/${keyOf(A, snapA.id)}?expires=300`));
    assert.ok(decodeURIComponent(ok.body.url).includes(`attachment; filename="${ok.body.fileName}"`));
    const [rec] = await audits(A, 'backup.downloaded');
    assert.equal(rec.entityId, snapA.id);
    assert.equal(rec.userName, 'Backups Admin A');

    signFails = true;
    const failed = await call(A, 'GET', { qs: { id: snapA.id, link: '1', zone: 'UTC' } });
    signFails = false;
    assert.equal(failed.status, 500);
    assert.equal((await audits(A, 'backup.downloaded')).length, 2, 'the record is written before the link — a link that failed still has its row');

    const held = objects.get(keyOf(A, snapA.id));
    objects.delete(keyOf(A, snapA.id));
    const gone = await call(A, 'GET', { qs: { id: snapA.id, link: '1', zone: 'UTC' } });
    objects.set(keyOf(A, snapA.id), held);
    assert.equal(gone.status, 409);
    assert.equal(gone.body.code, 'noFile');
    assert.equal((await audits(A, 'backup.downloaded')).length, 2, 'a file no longer stored: no record');
});

test('K3 restore by id adds back a deleted record, its created date as the snapshot holds it, and changes no edited one; its import row ready, its source the snapshot', async () => {
    const file = JSON.parse(objects.get(keyOf(A, snapA.id)));
    const filedDate = file.entities.contacts.find((c) => c.id === ID('con_a_del')).createdAt;
    await db.delete(T.contacts).where(and(eq(T.contacts.id, ID('con_a_del')), eq(T.contacts.orgId, A)));
    await db.update(T.contacts).set({ firstName: 'Edited Since' }).where(and(eq(T.contacts.id, ID('con_a_edit')), eq(T.contacts.orgId, A)));

    const other = await call(B, 'PATCH', { qs: { id: snapA.id } });
    assert.equal(other.status, 404, 'org B cannot restore A\'s snapshot');
    const r = await call(A, 'PATCH', { qs: { id: snapA.id } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.errors, []);
    assert.equal(r.body.imported, 1, 'only the record that was missing');
    const [back] = await db.select().from(T.contacts).where(eq(T.contacts.id, ID('con_a_del')));
    assert.equal(back.orgId, A);
    assert.equal(back.email, 'deleted@itest.local');
    assert.equal(await createdText(T.contacts, ID('con_a_del')), filedDate, 'the created date as the snapshot holds it');
    const [edited] = await db.select().from(T.contacts).where(eq(T.contacts.id, ID('con_a_edit')));
    assert.equal(edited.firstName, 'Edited Since', 'a record here is never changed');
    const [imp] = (await backupRows(A)).filter((x) => x.id === r.body.snapId);
    assert.deepEqual({ type: imp.type, status: imp.status, recordCount: imp.recordCount, objectKey: imp.objectKey }, { type: 'import', status: 'ready', recordCount: 1, objectKey: null });
    const list = await call(A, 'GET');
    const shown = list.body.snapshots.find((x) => x.id === r.body.snapId);
    assert.equal(shown.source, snapA.id);
    assert.equal(shown.stored, false);
    const noFile = await call(A, 'PATCH', { qs: { id: r.body.snapId } });
    assert.equal(noFile.status, 409, 'a restore\'s row has no file');
    const [rec] = await audits(A, 'backup.restored');
    assert.equal(rec.entityName, `Restore of snapshot ${snapA.id}`);
    // Org B as seeded.
    assert.equal((await db.select().from(T.contacts).where(eq(T.contacts.orgId, B))).length, 1);
});

test('K4 a restore lands a member inactive with no login and names them; leaves out a login a member here holds and an erased person; never lands a Slack webhook', async () => {
    await db.insert(T.dsrQueue).values({ id: ID('dsr_c'), orgId: C, subject: 'Erased@Itest.local', type: 'erasure', status: 'completed', slaDeadline: new Date('2027-01-01T12:00:00Z') });
    await db.insert(T.users).values({ id: ID('u_admin_c'), orgId: C, clerkUserId: 'clerk_itest_backups_' + C, name: 'Backups Admin C', email: 'backups-c@itest.local', role: 'Admin', active: true });
    const r = await call(C, 'PATCH', { body: { schema: '1.0', orgId: C, exportedAt: '2026-12-01T00:00:00.000Z', entities: {
        settings: [{ id: 'whatever', orgId: 'org_someone_else', extra: { slackConfig: { webhookUrl: 'https://hooks.slack.com/services/ITEST', channel: '#c' }, connectedApps: { slack: true }, teams: [{ id: 'team_west', name: 'West' }] } }],
        users: [
            { id: ID('u_back_c'), name: 'Back Member', email: 'back@itest.local', clerkUserId: 'clerk_itest_backups_back', role: 'User', active: true, team: 'Old West', profile: { userType: 'User', teamId: 'team_west', status: 'Active' }, createdAt: '2026-11-01T10:00:00.000Z' },
            { id: ID('u_dup_c'), name: 'Dup Login', email: 'dup@itest.local', clerkUserId: 'clerk_itest_backups_' + C, role: 'User' },
            { id: ID('u_erased_c'), name: 'Erased Member', email: 'erased@itest.local', role: 'User' },
        ],
        contacts: [{ id: ID('con_c_erased'), firstName: 'Er', lastName: 'Ased', email: 'ERASED@itest.local' }, { id: ID('con_c_kept'), firstName: 'Kept', email: 'kept@itest.local', createdAt: 'not a date' }],
        dispatch: { customers: [{ id: ID('cust_c'), name: 'Backups C Customer' }], jobs: [{ id: ID('job_c'), customerId: ID('cust_c'), title: 'Backups C job', publicToken: 'itest_status_token_c1' }] },
    } } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const [back] = await db.select().from(T.users).where(eq(T.users.id, ID('u_back_c')));
    assert.equal(back.orgId, C);
    assert.equal(back.active, false);
    assert.equal(back.clerkUserId, null);
    assert.equal(back.profile.status, 'Deactivated');
    assert.equal(back.profile.userType, 'User');
    assert.equal(back.team, 'West', 'the team named by the file\'s list, which landed');
    assert.equal(await createdText(T.users, ID('u_back_c')), '2026-11-01 10:00:00', 'a 1.0 file\'s instant read as UTC');
    assert.equal((await db.select().from(T.users).where(eq(T.users.id, ID('u_dup_c')))).length, 0, 'a login a member here holds: already here');
    assert.equal((await db.select().from(T.users).where(eq(T.users.id, ID('u_erased_c')))).length, 0);
    assert.equal((await db.select().from(T.contacts).where(eq(T.contacts.id, ID('con_c_erased')))).length, 0);
    assert.equal((await db.select().from(T.contacts).where(eq(T.contacts.id, ID('con_c_kept')))).length, 1);
    const [s] = await db.select().from(T.settings).where(eq(T.settings.orgId, C));
    assert.equal(s.id, C, 'the settings row is this org\'s');
    assert.equal(s.extra.slackConfig.webhookUrl, undefined, 'no Slack webhook lands');
    assert.equal(s.extra.connectedApps.slack, false);
    const notes = r.body.notes.join('\n');
    assert.match(notes, /1 member was restored inactive, with no sign-in .*"Back Member"/);
    assert.match(notes, /2 people were left out/, 'the erased member and the erased contact');
    assert.match(notes, /Slack must be connected again/);
    assert.match(notes, /1 date in the file could not be read/);
    assert.match(notes, /1 record in the file was already here/);
    const [rec] = await audits(C, 'backup.restored');
    assert.equal(rec.entityName, 'Restore from file');
    assert.match(rec.detail, /1 member restored inactive: Back Member/);
    assert.match(rec.detail, /2 erased left out/);
    assert.match(rec.detail, /Slack disconnected/);
    // A job's status token never lands (the review's #1/#3/#15/#19): from a file, nor from a stored snapshot whose file holds one.
    const [jobC] = await db.select().from(T.dispatchJobs).where(eq(T.dispatchJobs.id, ID('job_c')));
    assert.equal(jobC.orgId, C);
    assert.equal(jobC.publicToken, null, 'REGRESSION: a file\'s job status token landed');
    const STORED_C = 'bk_cccccccccccccccccccccccc';
    await db.insert(T.backups).values({ id: STORED_C, orgId: C, type: 'manual', status: 'ready', objectKey: keyOf(C, STORED_C) });
    objects.set(keyOf(C, STORED_C), JSON.stringify({ schema: '2.0', orgId: C, takenAt: '2026-12-07T03:00:00.000Z', entities: {
        dispatch: { jobs: [{ id: ID('job_c2'), orgId: C, customerId: ID('cust_c'), title: 'Backups C job 2', publicToken: 'itest_status_token_c2' }] } } }));
    const byId = await call(C, 'PATCH', { qs: { id: STORED_C } });
    assert.equal(byId.status, 200, JSON.stringify(byId.body));
    const [jobC2] = await db.select().from(T.dispatchJobs).where(eq(T.dispatchJobs.id, ID('job_c2')));
    assert.equal(jobC2.orgId, C);
    assert.equal(jobC2.publicToken, null, 'REGRESSION: a stored snapshot\'s job status token landed');
});

test('K5 the job: a due slot claimed once; a stale running row failed and said; retention keeps the newest stored and deletes only this org\'s old rows and files; a failed snapshot mailed once, the run a 500', async () => {
    const now = new Date();
    const hh = String(now.getUTCHours()).padStart(2, '0');
    // A: due at this hour, kept 7 days, failures mailed. B: the same, its snapshot's store refusing.
    await db.insert(T.backupSchedule).values([
        { id: 'sched_' + A, orgId: A, frequency: 'Daily', timeUtc: `${hh}:00`, retentionDays: 7, notifyOnFailure: 'ops-a@example.com' },
        { id: 'sched_' + B, orgId: B, frequency: 'Daily', timeUtc: `${hh}:00`, retentionDays: 7, notifyOnFailure: 'ops-b@example.com' },
    ]);
    // Old rows of each org, past retention: A's stored file, A's restore row; B's one stored snapshot — its newest.
    const OLD_A = 'bk_aaaaaaaaaaaaaaaaaaaaaaa1', OLD_A_IMPORT = 'bk_aaaaaaaaaaaaaaaaaaaaaaa2', OLD_B = 'bk_bbbbbbbbbbbbbbbbbbbbbbb1', STALE_A = 'bk_aaaaaaaaaaaaaaaaaaaaaaa3';
    // B's restore row, newer than its one stored snapshot (the second review's #8): no snapshot, so never "the newest stored".
    const OLD_B_IMPORT = 'bk_bbbbbbbbbbbbbbbbbbbbbbb2';
    // A restore left 'running' (the review's #6/#23): one 20 minutes old, one past retention.
    const STALE_IMPORT = 'bk_aaaaaaaaaaaaaaaaaaaaaaa4', STALE_OLD_IMPORT = 'bk_aaaaaaaaaaaaaaaaaaaaaaa5';
    await db.insert(T.backups).values([
        { id: OLD_A, orgId: A, type: 'manual', status: 'ready', objectKey: keyOf(A, OLD_A) },
        { id: OLD_A_IMPORT, orgId: A, type: 'import', status: 'ready' },
        { id: OLD_B, orgId: B, type: 'manual', status: 'ready', objectKey: keyOf(B, OLD_B) },
        { id: OLD_B_IMPORT, orgId: B, type: 'import', status: 'ready' },
        { id: STALE_A, orgId: A, type: 'manual', status: 'running', objectKey: keyOf(A, STALE_A) },
        { id: STALE_IMPORT, orgId: A, type: 'import', status: 'running' },
        { id: STALE_OLD_IMPORT, orgId: A, type: 'import', status: 'running' },
    ]);
    await db.execute(sql`update ${T.backups} set created_at = localtimestamp - interval '20 days' where ${T.backups.id} in (${OLD_A}, ${OLD_A_IMPORT}, ${OLD_B}, ${STALE_OLD_IMPORT})`);
    await db.execute(sql`update ${T.backups} set created_at = localtimestamp - interval '20 minutes' where ${T.backups.id} in (${STALE_A}, ${STALE_IMPORT})`);
    await db.execute(sql`update ${T.backups} set created_at = localtimestamp - interval '19 days' where ${T.backups.id} = ${OLD_B_IMPORT}`);
    objects.set(keyOf(A, OLD_A), '{}');
    objects.set(keyOf(B, OLD_B), '{}');
    const { slotBackupId } = await import('../../netlify/functions/_backupStore.mjs');
    const slot = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours()));
    const slotA = slotBackupId(A, slot), slotB = slotBackupId(B, slot);
    failKeys.add(keyOf(B, slotB));
    sent.length = 0;

    const run1 = await runBackups({ now, orgIds: [A, B] });
    const c1 = JSON.parse(run1.body);
    assert.equal(run1.statusCode, 500, run1.body);
    assert.equal(c1.orgsFailed, 1, 'B\'s snapshot failed; A\'s did not');
    const a1 = await backupRows(A);
    const taken = a1.find((x) => x.id === slotA);
    assert.deepEqual({ type: taken.type, status: taken.status, attempts: taken.attempts }, { type: 'scheduled', status: 'ready', attempts: 1 });
    assert.ok(objects.has(keyOf(A, slotA)));
    assert.equal(a1.find((x) => x.id === STALE_A).status, 'failed', 'a running row over 15 minutes old is failed');
    assert.equal(a1.find((x) => x.id === STALE_IMPORT)?.status, 'failed', 'REGRESSION: a restore left running is never settled (the review\'s #6/#23)');
    assert.ok(!a1.some((x) => x.id === STALE_OLD_IMPORT), 'a restore left running past retention: set failed, then aged out');
    assert.ok(!a1.some((x) => x.id === OLD_A) && !objects.has(keyOf(A, OLD_A)), 'A\'s old snapshot and its file deleted');
    assert.ok(!a1.some((x) => x.id === OLD_A_IMPORT), 'a restore\'s row ages out too');
    const b1 = await backupRows(B);
    assert.equal(b1.find((x) => x.id === slotB).status, 'failed');
    assert.ok(b1.some((x) => x.id === OLD_B) && objects.has(keyOf(B, OLD_B)), 'B\'s newest stored snapshot is never deleted, however old');
    assert.ok(!b1.some((x) => x.id === OLD_B_IMPORT), 'REGRESSION: a restore row newer than the newest stored snapshot is read as it (the second review\'s #8)');
    assert.equal(sent.length, 1, 'one failure, one mail — the manual and restore stale rows are not mailed');
    assert.deepEqual(sent[0].to, 'ops-b@example.com');
    assert.match(sent[0].subject, /^Backup failed — Backups B Co$/);
    assert.ok(sent[0].html.includes(`due at <strong>${slot.toISOString().slice(0, 10)} ${hh}:00 UTC</strong>`), 'the mail names the slot (the review\'s #7/#22)');
    assert.ok(sent[0].html.includes('It is tried again on a later run (this was try 1 of 3).'));
    assert.ok(!sent[0].html.includes('store refused'), 'no error text in the mail');
    assert.ok(sent[0].signal instanceof AbortSignal, 'the mail is bounded');
    const failedB = await audits(B, 'backup.failed');
    assert.equal(failedB.length, 1);
    assert.match(failedB[0].detail, / · failure mail queued$/);
    assert.deepEqual((await audits(B, 'backup.failure_mailed')).map((r) => r.entityId), [failedB[0].id], 'marked by its audit row, then mailed — in the run that failed (review4 #2)');
    const saidA = await audits(A, 'backup.failed');
    assert.deepEqual(saidA.map((r) => r.entityId).sort(), [STALE_A, STALE_IMPORT, STALE_OLD_IMPORT].sort(), 'each stale row said once');
    assert.equal(saidA.find((r) => r.entityId === STALE_IMPORT).entityName, 'Restore');
    assert.equal((await audits(A, 'backup.expired')).length, 1);
    const expiredB = await audits(B, 'backup.expired');
    assert.equal(expiredB.length, 1, 'of B\'s, its old restore row deleted');
    assert.match(expiredB[0].detail, /^1 backup older than 7 days deleted — taken \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC$/);
    const fileB = JSON.parse(objects.get(keyOf(A, slotA)));
    assert.ok(!JSON.stringify(fileB).includes(B), 'A\'s scheduled file holds nothing of B');

    // A second run: A's slot is taken (nothing new); B's failed slot claimed again — a second attempt, mailed once.
    sent.length = 0;
    const run2 = await runBackups({ now, orgIds: [A, B] });
    assert.equal(run2.statusCode, 500);
    assert.equal((await backupRows(A)).filter((x) => x.type === 'scheduled').length, 1, 'the slot is claimed once');
    assert.equal((await backupRows(B)).find((x) => x.id === slotB).attempts, 2);
    assert.equal(sent.length, 1);
    assert.ok(sent[0].html.includes('(this was try 2 of 3)'));
    failKeys.clear();
    sent.length = 0;
    const run3 = await runBackups({ now, orgIds: [A, B] });
    assert.equal(run3.statusCode, 200, run3.body);
    const third = (await backupRows(B)).find((x) => x.id === slotB);
    assert.deepEqual({ status: third.status, objectKey: third.objectKey, attempts: third.attempts }, { status: 'ready', objectKey: keyOf(B, slotB), attempts: 3 }, 'a third attempt, under the cap, lands');
    assert.equal(sent.length, 0);
    const run4 = await runBackups({ now, orgIds: [A, B] });
    assert.equal(JSON.parse(run4.body).taken, 0, 'nothing due');

    // The second review's #2: a failure an earlier run had no time to mail — its audit row says so — is mailed on the
    // next run, once, and marked. The second review's #1: a file past retention that will not go, and nothing deleted —
    // said once a day (the kept set unchanged), the org failed, the run a 500.
    const day = now.toISOString().slice(0, 10);
    const PENDING = ID('pending_b');
    // As a run's own failure writes it (failureRecord): the slot's row, its slot named in the words.
    await db.insert(T.auditLog).values({ id: PENDING, orgId: B, action: 'backup.failed', entityType: 'backup', entityId: slotBackupId(B, new Date(`${day}T01:00:00.000Z`)), entityName: 'Scheduled snapshot',
        detail: `Failed: ${day}T01:00Z slot · started ${day} 01:00 UTC · attempt 2 of 3 · failure mail queued`, userName: 'Backup job', timestamp: new Date() });
    const STUCK_B = 'bk_bbbbbbbbbbbbbbbbbbbbbbb3';
    await db.insert(T.backups).values({ id: STUCK_B, orgId: B, type: 'manual', status: 'ready', objectKey: keyOf(B, STUCK_B) });
    await db.execute(sql`update ${T.backups} set created_at = localtimestamp - interval '20 days' where ${T.backups.id} = ${STUCK_B}`);
    objects.set(keyOf(B, STUCK_B), '{}');
    failKeys.add(keyOf(B, STUCK_B));
    sent.length = 0;
    const run5 = await runBackups({ now, orgIds: [A, B] });
    const c5 = JSON.parse(run5.body);
    assert.equal(run5.statusCode, 500, 'REGRESSION: retention stopped on a file that will not go, the run green (the second review\'s #1)');
    assert.deepEqual({ orgsFailed: c5.orgsFailed, kept: c5.kept, expired: c5.expired, mailedLater: c5.mailedLater }, { orgsFailed: 1, kept: 1, expired: 0, mailedLater: 1 }, run5.body);
    assert.equal(sent.length, 1, 'REGRESSION: a failure no run had time to mail is never mailed (the second review\'s #2)');
    assert.equal(sent[0].to, 'ops-b@example.com');
    assert.ok(sent[0].html.includes(`due at <strong>${day} 01:00 UTC</strong>`) && sent[0].html.includes('It is tried again on a later run (this was try 2 of 3).'), sent[0].html);
    // Its mark (runs 1 and 2 marked B's own failures as they mailed them): one, naming it.
    const marks = (await audits(B, 'backup.failure_mailed')).filter((r) => r.entityId === PENDING);
    assert.deepEqual(marks.map((r) => [r.entityType, r.entityId]), [['audit', PENDING]]);
    assert.equal(marks[0].detail, `Failure mail tried — the failure of ${day} 01:00 UTC`);
    const stuck = await audits(B, 'backup.retention_failed');
    assert.equal(stuck.length, 1);
    assert.match(stuck[0].detail, /^1 backup file older than 7 days would not be removed this run · 1 file past retention still stored — taken \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC · its row is kept, and tried again on every run$/);
    assert.ok((await backupRows(B)).some((x) => x.id === STUCK_B) && objects.has(keyOf(B, STUCK_B)), 'its row and file kept');
    assert.equal((await audits(A, 'backup.retention_failed')).length + (await audits(A, 'backup.failure_mailed')).length, 0, 'nothing of B\'s said in A');
    sent.length = 0;
    const run6 = await runBackups({ now, orgIds: [A, B] });
    assert.equal(run6.statusCode, 500, 'still failing, still shown');
    assert.equal(sent.length, 0, 'mailed once');
    assert.equal((await audits(B, 'backup.retention_failed')).length, 1, 'the same files, the same day: said once');
    failKeys.clear();
    const run7 = await runBackups({ now, orgIds: [A, B] });
    assert.equal(run7.statusCode, 200, run7.body);
    assert.ok(!(await backupRows(B)).some((x) => x.id === STUCK_B) && !objects.has(keyOf(B, STUCK_B)), 'once the store takes it, it goes');
});

test('K6 a UKG-size org (~2,400 rows): its snapshot and a restore of it by id, timed', async () => {
    await db.insert(T.users).values({ id: ID('u_admin_u'), orgId: U, clerkUserId: 'clerk_itest_backups_' + U, name: 'Backups Admin U', email: 'backups-u@itest.local', role: 'Admin', active: true });
    const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));
    const accounts = many(700, (i) => ({ id: ID(`u_acc_${i}`), orgId: U, name: `Ukg-size account ${i}`, industry: 'Manufacturing', city: 'Chicago' }));
    const contacts = many(900, (i) => ({ id: ID(`u_con_${i}`), orgId: U, firstName: `First${i}`, lastName: `Last${i}`, email: `u${i}@itest.local`, accountId: ID(`u_acc_${i % 700}`) }));
    const deals = many(400, (i) => ({ id: ID(`u_deal_${i}`), orgId: U, pipelineId: 'default', stage: 'Prospecting', opportunityName: `Deal ${i}`, accountId: ID(`u_acc_${i % 700}`) }));
    const tasks = many(200, (i) => ({ id: ID(`u_task_${i}`), orgId: U, title: `Task ${i}` }));
    const activities = many(200, (i) => ({ id: ID(`u_act_${i}`), orgId: U, type: 'Call', notes: `Activity ${i}` }));
    for (const [table, rows] of [[T.accounts, accounts], [T.contacts, contacts], [T.opportunities, deals], [T.tasks, tasks], [T.activities, activities]]) {
        for (let i = 0; i < rows.length; i += 200) await db.insert(table).values(rows.slice(i, i + 200));
    }
    const seeded = accounts.length + contacts.length + deals.length + tasks.length + activities.length;
    let t0 = Date.now();
    const snap = await call(U, 'POST');
    const snapMs = Date.now() - t0;
    assert.equal(snap.status, 200, JSON.stringify(snap.body));
    assert.ok(snap.body.recordCount >= seeded, `${snap.body.recordCount} rows`);
    for (const table of [T.activities, T.tasks, T.opportunities, T.contacts, T.accounts]) await db.delete(table).where(eq(table.orgId, U));
    t0 = Date.now();
    const r = await call(U, 'PATCH', { qs: { id: snap.body.id } });
    const restoreMs = Date.now() - t0;
    assert.equal(r.status, 200, JSON.stringify(r.body).slice(0, 500));
    assert.equal(r.body.imported, seeded, 'every record added back');
    console.log(`K6 timing: ${seeded} rows seeded; snapshot ${snap.body.recordCount} rows, ${snap.body.sizeLabel}, ${snapMs} ms; restore by id ${r.body.imported} rows, ${restoreMs} ms`);
});

test('K7 the orgs visited most behind first: an org with no scheduled snapshot, then the oldest newest one (the review\'s #5) — A and B both due, A\'s newest the older (the third review\'s #4)', async () => {
    const { orgsToVisit } = await import('../../netlify/functions/backup-runs.mjs');
    // Both A's and B's newest scheduled snapshots before today's slot (both due), A's a day older than B's.
    await db.execute(sql`update ${T.backups} set created_at = localtimestamp - interval '2 days' where ${T.backups.orgId} = ${A} and ${T.backups.type} = 'scheduled'`);
    await db.execute(sql`update ${T.backups} set created_at = localtimestamp - interval '1 day' where ${T.backups.orgId} = ${B} and ${T.backups.type} = 'scheduled'`);
    // The oldest row past retention, read on Postgres (review4 #1). B (kept 7 days): a failed manual snapshot of 10 days
    // ago — 3 days past. U (no schedule: kept 30 days): K6's snapshot, its one stored ready snapshot, set 40 days back —
    // the one retention keeps, so never past it.
    const OLD_B_FAILED = 'bk_bbbbbbbbbbbbbbbbbbbbbbb4';
    await db.insert(T.backups).values({ id: OLD_B_FAILED, orgId: B, type: 'manual', status: 'failed' });
    await db.execute(sql`update ${T.backups} set created_at = localtimestamp - interval '10 days' where ${T.backups.id} = ${OLD_B_FAILED}`);
    const keptU = await db.select({ id: T.backups.id }).from(T.backups).where(and(eq(T.backups.orgId, U), eq(T.backups.status, 'ready'), sql`${T.backups.objectKey} is not null`));
    assert.equal(keptU.length, 1, 'U holds one stored ready snapshot — K6\'s');
    await db.execute(sql`update ${T.backups} set created_at = localtimestamp - interval '40 days' where ${T.backups.id} = ${keptU[0].id}`);
    const visits = await orgsToVisit([A, B, C, U]);
    assert.deepEqual(visits.map((o) => [o.orgId, o.due]), [[C, true], [U, true], [A, true], [B, true]], 'C and U never taken (by id), then A — its newest a day older than B\'s, both due');
    // B's failed row more than a day past its 7: overdue. U's 40-day snapshot is its newest stored ready one: kept, not
    // past. A's rows are inside its 7 days, C's inside 30.
    assert.deepEqual(visits.map((o) => [o.orgId, o.overdue]), [[C, false], [U, false], [A, false], [B, true]], 'REGRESSION (review4 #1): the oldest row past retention misread — or the one retention keeps counted');
});

test('K8 a swept row is set failed only with its audit row (the fourth review\'s #2): a batch whose insert fails leaves every row running, said by none and mailed to none; the next sweep fails and says both, the scheduled one mailed', async () => {
    const { backUpOrg } = await import('../../netlify/functions/backup-runs.mjs');
    await db.insert(T.backupSchedule).values({ id: 'sched_' + C, orgId: C, frequency: 'Daily', timeUtc: '03:00', retentionDays: 30, notifyOnFailure: 'ops-c@example.com' });
    const S1 = 'bk_cccccccccccccccccccccc01', S2 = 'bk_cccccccccccccccccccccc02';
    await db.insert(T.backups).values([{ id: S1, orgId: C, type: 'scheduled', status: 'running', attempts: 1 }, { id: S2, orgId: C, type: 'manual', status: 'running' }]);
    await db.execute(sql`update ${T.backups} set created_at = localtimestamp - interval '20 minutes' where ${T.backups.id} in (${S1}, ${S2})`);
    // An audit row already holding an id: the batch's own insert of that id fails — and the whole batch with it.
    const TAKEN = ID('audit_taken');
    const takenRow = () => ({ id: TAKEN, orgId: C, action: 'itest.taken', entityType: 'itest', entityId: '', entityName: '', detail: '', userName: 'itest', timestamp: new Date() });
    await db.insert(T.auditLog).values(takenRow());
    const own = Object.prototype.hasOwnProperty.call(db, 'batch');
    const realBatch = db.batch;
    db.batch = (list) => realBatch.call(db, [...list, db.insert(T.auditLog).values(takenRow())]);
    sent.length = 0;
    try {
        await assert.rejects(backUpOrg(C, { now: new Date(), data: false }), 'the batch fails, the org with it');
    } finally { if (own) db.batch = realBatch; else delete db.batch; }
    const statusOf = async () => Object.fromEntries((await backupRows(C)).filter((x) => x.id === S1 || x.id === S2).map((x) => [x.id, x.status]));
    assert.deepEqual(await statusOf(), { [S1]: 'running', [S2]: 'running' }, 'REGRESSION (review4 #2): a row set failed whose audit row — its mail\'s queue — was not written');
    assert.equal((await audits(C, 'backup.failed')).length, 0);
    assert.equal(sent.length, 0);
    // The next sweep: both failed and said together, the scheduled one's mail marked and sent.
    const out = await backUpOrg(C, { now: new Date(), data: false });
    assert.equal(out.counts.swept, 2);
    assert.deepEqual(await statusOf(), { [S1]: 'failed', [S2]: 'failed' });
    const said = await audits(C, 'backup.failed');
    assert.deepEqual(said.map((r) => r.entityId).sort(), [S1, S2].sort());
    const saidS1 = said.find((r) => r.entityId === S1);
    assert.match(saidS1.detail, /^Did not finish within 15 minutes · started \d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC · attempt 1 of 3 · failure mail queued$/);
    assert.ok(!said.find((r) => r.entityId === S2).detail.includes('failure mail queued'), 'a manual snapshot is not mailed');
    assert.deepEqual((await audits(C, 'backup.failure_mailed')).map((r) => r.entityId), [saidS1.id]);
    assert.deepEqual(sent.map((m) => m.to), ['ops-c@example.com']);
});

test('K9 orgsToVisit and the due read on Postgres (the fifth review\'s #1, #2): a stale running row, or a queued unmarked failure mail its schedule can send, marks an org pending; a slot that used its last try is taken — for the visit and for the pass', async () => {
    const { orgsToVisit, backUpOrg } = await import('../../netlify/functions/backup-runs.mjs');
    const { slotBackupId } = await import('../../netlify/functions/_backupStore.mjs');
    const { dueSlot } = await import('../../src/utils/backupSchedule.js');
    const visit = async () => Object.fromEntries((await orgsToVisit([A, B, C, U])).map((o) => [o.orgId, o]));
    const first = await visit();
    assert.deepEqual([A, B, C, U].map((o) => first[o].pending), [false, false, false, false], JSON.stringify(first));
    // A: a manual snapshot left running 20 minutes. B (ops-b): a failure whose mail is queued, no mark. U (no schedule,
    // no address): the same — nothing it could send.
    const STALE_A2 = 'bk_aaaaaaaaaaaaaaaaaaaaaa06';
    await db.insert(T.backups).values({ id: STALE_A2, orgId: A, type: 'manual', status: 'running' });
    await db.execute(sql`update ${T.backups} set created_at = localtimestamp - interval '20 minutes' where ${T.backups.id} = ${STALE_A2}`);
    const queued = (org, s) => ({ id: ID(s), orgId: org, action: 'backup.failed', entityType: 'backup', entityId: 'bk_queued', entityName: 'Scheduled snapshot',
        detail: 'Did not finish within 15 minutes · started 2026-12-08 03:00 UTC · attempt 1 of 3 · failure mail queued', userName: 'Backup job', timestamp: new Date() });
    await db.insert(T.auditLog).values([queued(B, 'queued_b'), queued(U, 'queued_u')]);
    const second = await visit();
    assert.deepEqual([A, B, C, U].map((o) => second[o].pending), [true, true, false, false], 'REGRESSION (review5 #1): a stale row or a queued mail not read across orgs');
    // U's slot (no schedule: Daily 03:00 UTC): its row failed on try 2 — still due; on its last try — taken.
    const slot = dueSlot(null, new Date());
    const SLOT_U = slotBackupId(U, slot);
    const at = `${slot.toISOString().slice(0, 10)} ${slot.toISOString().slice(11, 16)}:00`;
    await db.insert(T.backups).values({ id: SLOT_U, orgId: U, type: 'scheduled', status: 'failed', attempts: 2 });
    await db.execute(sql`update ${T.backups} set created_at = ${at}::timestamp + interval '5 minutes' where ${T.backups.id} = ${SLOT_U}`);
    assert.equal((await visit())[U].due, true, 'a failed slot under its tries is due');
    await db.update(T.backups).set({ attempts: 3 }).where(eq(T.backups.id, SLOT_U));
    assert.equal((await visit())[U].due, false, 'REGRESSION (review5 #2): a slot that used its last try read as due');
    const pass = await backUpOrg(U, { now: new Date(), data: true });
    assert.equal(pass.counts.due, 0, 'REGRESSION (review5 #2): the pass reads a slot that used its last try as due');
    const [slotRow] = (await backupRows(U)).filter((x) => x.id === SLOT_U);
    assert.deepEqual([slotRow.status, slotRow.attempts], ['failed', 3]);
});

test('K10 a sweep says and mails only the rows its update set (the sixth review\'s #1): a row that finished between the read and the batch makes Postgres refuse the guard (22012), the batch whole — nothing set failed, said or mailed; the next sweep fails and says the one still running', async () => {
    const { backUpOrg } = await import('../../netlify/functions/backup-runs.mjs');
    const S3 = 'bk_cccccccccccccccccccccc03', S4 = 'bk_cccccccccccccccccccccc04';
    await db.insert(T.backups).values([{ id: S3, orgId: C, type: 'scheduled', status: 'running', attempts: 1 }, { id: S4, orgId: C, type: 'manual', status: 'running' }]);
    await db.execute(sql`update ${T.backups} set created_at = localtimestamp - interval '20 minutes' where ${T.backups.id} in (${S3}, ${S4})`);
    const own = Object.prototype.hasOwnProperty.call(db, 'batch');
    const realBatch = db.batch;
    // S4 finishes after the sweep's read, before its batch.
    db.batch = async (list) => { await db.update(T.backups).set({ status: 'ready' }).where(and(eq(T.backups.id, S4), eq(T.backups.orgId, C))); return realBatch.call(db, list); };
    sent.length = 0;
    const warned = [];
    const realWarn = console.warn;
    console.warn = (...a) => { warned.push(a.map(String).join(' ')); };
    let out;
    try { out = await backUpOrg(C, { now: new Date(), data: false }); } finally { if (own) db.batch = realBatch; else delete db.batch; console.warn = realWarn; }
    assert.equal(out.failure, null);
    assert.equal(out.counts.swept, 0);
    assert.ok(warned.some((w) => w.includes('a row finished or went before it could be set failed')), `the refusal read as the guard's (22012) — ${warned.join(' | ')}`);
    const statusOf = async () => Object.fromEntries((await backupRows(C)).filter((x) => x.id === S3 || x.id === S4).map((x) => [x.id, x.status]));
    assert.deepEqual(await statusOf(), { [S3]: 'running', [S4]: 'ready' }, 'REGRESSION (review6 #1): a batch whose update set fewer rows than it names landed');
    assert.deepEqual((await audits(C, 'backup.failed')).filter((r) => r.entityId === S3 || r.entityId === S4), [], 'REGRESSION (review6 #1): a row said failed that its update did not set');
    assert.equal(sent.length, 0);
    // The next sweep: S3 alone, failed, said and mailed; S4 stands ready.
    const next = await backUpOrg(C, { now: new Date(), data: false });
    assert.equal(next.counts.swept, 1);
    assert.deepEqual(await statusOf(), { [S3]: 'failed', [S4]: 'ready' });
    assert.deepEqual((await audits(C, 'backup.failed')).filter((r) => r.entityId === S3 || r.entityId === S4).map((r) => r.entityId), [S3]);
    assert.deepEqual(sent.map((m) => m.to), ['ops-c@example.com']);
});

test('K11 a restore by the wider rule on Postgres (§0.341 C3; Jeff, 8 Dec: "skipping a wider set of erased people", "Leave them out"): the erased contact, lead, technician and Dispatch customers left out — a customer held here keeps its job, one not held takes its location and job; the logs and tasks theirs alone left out, a shared one trimmed; an address an active member holds never left out; an erasure naming no single address said; each counted in the answer and the audit row', async () => {
    const R = (s) => ID('x_' + s);
    await db.insert(T.users).values([
        { id: R('u_admin'), orgId: X, clerkUserId: 'clerk_itest_backups_' + X, name: 'Backups Admin X', email: 'backups-x@itest.local', role: 'Admin', active: true },
        { id: R('u_staff'), orgId: X, clerkUserId: 'clerk_itest_backups_staff_x', name: 'Staff Here', email: 'staff-x@itest.local', role: 'User', active: true },
    ]);
    await db.insert(T.dsrQueue).values([
        { id: R('dsr_gone'), orgId: X, subject: 'Gone-X@Itest.local', type: 'erasure', status: 'completed', slaDeadline: new Date('2027-01-01T12:00:00Z') },
        { id: R('dsr_staff'), orgId: X, subject: 'staff-x@itest.local', type: 'erasure', status: 'completed', slaDeadline: new Date('2027-01-01T12:00:00Z') },
        { id: R('dsr_unread'), orgId: X, subject: 'Jane Doe', type: 'erasure', status: 'completed', slaDeadline: new Date('2027-01-01T12:00:00Z') },
        { id: R('dsr_open'), orgId: X, subject: 'open-x@itest.local', type: 'erasure', status: 'in-progress', slaDeadline: new Date('2027-01-01T12:00:00Z') },
    ]);
    // A customer already here whose address is the erased one: held — the file's copy is left out, its job is not.
    await db.insert(T.dispatchCustomers).values({ id: R('cu_held'), orgId: X, name: 'Held Customer X', contactEmail: 'gone-x@itest.local' });
    const r = await call(X, 'PATCH', { body: { schema: '2.0', orgId: X, entities: {
        contacts: [
            { id: R('c_gone'), firstName: 'Gone', lastName: 'Person', email: 'gone-x@itest.local' },
            { id: R('c_kept'), firstName: 'Kept', lastName: 'Person', email: 'kept-x@itest.local' },
            { id: R('c_staff'), firstName: 'Staff', lastName: 'Contact', email: 'STAFF-X@itest.local' },
            { id: R('c_open'), firstName: 'Open', lastName: 'Request', email: 'open-x@itest.local' },
        ],
        leads: [{ id: R('l_gone'), firstName: 'Lead', lastName: 'Gone', email: 'gone-x@itest.local' }],
        activities: [
            { id: R('a_theirs'), type: 'Email', subject: 'To them', emailFrom: 'backups-x@itest.local', emailTo: ['Gone-X@itest.local'] },
            { id: R('a_alone'), type: 'Call', subject: 'Their call', contactId: R('c_gone') },
            { id: R('a_shared'), type: 'Meeting', subject: 'Both', contactIds: [R('c_gone'), R('c_kept')] },
        ],
        tasks: [
            { id: R('t_gone'), title: 'Call them', contactId: R('c_gone') },
            { id: R('t_both'), title: 'Call both', contacts: [{ id: R('c_gone'), name: 'Gone Person' }, { id: R('c_kept'), name: 'Kept Person' }] },
        ],
        dispatch: {
            technicians: [{ id: R('tech_gone'), firstName: 'Tech', lastName: 'Gone', email: 'gone-x@itest.local' }],
            customers: [
                { id: R('cu_gone'), name: 'Gone Customer X', contactEmail: 'gone-x@itest.local' },
                { id: R('cu_held'), name: 'Held Customer X', contactEmail: 'gone-x@itest.local' },
            ],
            serviceLocations: [{ id: R('loc_gone'), customerId: R('cu_gone'), name: 'Their site', address: '1 Main St', city: 'Town' }],
            jobs: [
                { id: R('job_gone'), customerId: R('cu_gone'), title: 'Their job' },
                { id: R('job_held'), customerId: R('cu_held'), title: 'The held customer\'s job' },
            ],
        },
    } } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const ids = async (table, list) => (await db.select({ id: table.id }).from(table).where(inArray(table.id, list.map(R)))).map((x) => x.id).sort();
    assert.deepEqual(await ids(T.contacts, ['c_gone', 'c_kept', 'c_staff', 'c_open']), [R('c_kept'), R('c_open'), R('c_staff')].sort(),
        'the erased contact left out; an active member\'s address and a request not completed leave no one out');
    assert.deepEqual(await ids(T.leads, ['l_gone']), []);
    assert.deepEqual(await ids(T.dispatchTechnicians, ['tech_gone']), [], 'a technician by the wider rule');
    assert.deepEqual(await ids(T.dispatchCustomers, ['cu_gone', 'cu_held']), [R('cu_held')], 'the held customer is the one stored');
    const [held] = await db.select().from(T.dispatchCustomers).where(eq(T.dispatchCustomers.id, R('cu_held')));
    assert.equal(held.orgId, X);
    assert.deepEqual(await ids(T.dispatchServiceLocations, ['loc_gone']), []);
    assert.deepEqual(await ids(T.dispatchJobs, ['job_gone', 'job_held']), [R('job_held')], 'REGRESSION: a held customer\'s job taken with the file\'s copy');
    assert.deepEqual(await ids(T.activities, ['a_theirs', 'a_alone', 'a_shared']), [R('a_shared')]);
    const [shared] = await db.select().from(T.activities).where(eq(T.activities.id, R('a_shared')));
    assert.deepEqual(shared.contactIds, [R('c_kept')], 'the shared log trimmed to the kept contact');
    assert.deepEqual(await ids(T.tasks, ['t_gone', 't_both']), [R('t_both')]);
    const [both] = await db.select().from(T.tasks).where(eq(T.tasks.id, R('t_both')));
    assert.deepEqual(both.contacts, [{ id: R('c_kept'), name: 'Kept Person' }]);
    const notes = r.body.notes;
    for (const w of [
        // The held customer is still here — never said left out, said still here (review §0.341 #2).
        '4 people were left out — each one\'s email address matches the subject of a completed erasure request in Settings → Data.',
        "1 record in this backup that named an erased person is already here by its id — a restore only adds what is missing, so it was left as it is; if it still names them, delete it yourself.",
        '5 records that named them were left out with them — logged emails and activities, tasks, a Dispatch customer\'s locations, jobs and plan visits, and a technician\'s time off.',
        '2 links or addresses naming them were cleared on a record that stays.',
        '1 erased address belongs to an active member here — not left out.',
        '1 completed erasure request names no single email address — it leaves no one out. An erasure\'s Subject is one address, like jane@example.com.',
    ]) assert.ok(notes.includes(w), `said: ${w} — ${JSON.stringify(notes)}`);
    const [rec] = await audits(X, 'backup.restored');
    for (const w of ['4 erased left out', '5 records naming them left out', '2 links to them cleared', '1 already here by id', '1 erasure request naming no single address']) {
        assert.ok(rec.detail.includes(w), `the audit row: ${w} — ${rec.detail}`);
    }
});

test('K16 a stored snapshot brings back a deleted plan, a skipped visit and a technician\'s time off as filed (state §0.436), each for its own org alone; a link into the org\'s lists it no longer has is cleared, a lost type said', async () => {
    const P = (s) => ID('p_' + s);
    await db.insert(T.settings).values({ id: 'settings_' + P0, orgId: P0, extra: { dispatchEnabled: true, dispatchJobTypes: [{ id: 'jt_1', name: 'Repair' }], dispatchJobTemplates: [{ id: 'tpl_1', name: 'Tune-up' }] } });
    await db.insert(T.dispatchTechnicians).values({ id: P('tech'), orgId: P0, firstName: 'Tee', lastName: 'One' });
    await db.insert(T.dispatchCustomers).values({ id: P('cust'), orgId: P0, name: 'Plan Customer' });
    await db.insert(T.dispatchServicePlans).values([
        { id: P('plan'), orgId: P0, name: 'Gold', visitTemplateId: 'tpl_1', coveredJobTypes: ['jt_1'] },
        { id: P('plan_b'), orgId: B, name: 'B plan' },
    ]);
    await db.insert(T.dispatchPlanVisits).values({ id: P('visit'), orgId: P0, customerId: P('cust'), planId: P('plan'), dueDate: '2026-11-02', action: 'skipped', reason: 'Away' });
    await db.insert(T.dispatchScheduleBlocks).values({ id: P('off'), orgId: P0, techId: P('tech'), blockType: 'gone_type', startDate: '2099-01-01', endDate: '2099-01-02' });
    const snap = (await call(P0, 'POST')).body;
    const file = JSON.parse(objects.get(keyOf(P0, snap.id)));
    assert.deepEqual(['servicePlans', 'planVisits', 'scheduleBlocks'].map((k) => file.entities.dispatch[k].map((x) => x.id)), [[P('plan')], [P('visit')], [P('off')]], 'this org\'s alone');
    const [was] = await db.select().from(T.dispatchPlanVisits).where(eq(T.dispatchPlanVisits.id, P('visit')));
    for (const [t, id] of [[T.dispatchPlanVisits, 'visit'], [T.dispatchScheduleBlocks, 'off'], [T.dispatchServicePlans, 'plan']]) await db.delete(t).where(and(eq(t.orgId, P0), eq(t.id, P(id))));
    await db.update(T.settings).set({ extra: { dispatchEnabled: true, dispatchJobTypes: [{ id: 'jt_1', name: 'Repair' }], dispatchJobTemplates: [{ id: 'tpl_2', name: 'Other' }] } }).where(eq(T.settings.orgId, P0));
    const r = await call(P0, 'PATCH', { qs: { id: snap.id } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([r.body.imported, r.body.unfinished, r.body.errors], [3, false, []]);
    const [plan] = await db.select().from(T.dispatchServicePlans).where(eq(T.dispatchServicePlans.id, P('plan')));
    assert.deepEqual([plan.orgId, plan.visitTemplateId, plan.coveredJobTypes], [P0, null, ['jt_1']], 'the template its list lost cleared, the job type kept');
    const [visit] = await db.select().from(T.dispatchPlanVisits).where(eq(T.dispatchPlanVisits.id, P('visit')));
    assert.deepEqual([visit.orgId, visit.dueDate, visit.action, visit.reason, visit.planId], [P0, was.dueDate, 'skipped', was.reason, P('plan')]);
    assert.equal((await db.select().from(T.dispatchScheduleBlocks).where(and(eq(T.dispatchScheduleBlocks.orgId, P0), eq(T.dispatchScheduleBlocks.id, P('off'))))).length, 1);
    for (const w of [/^1 link that named no record/, /^1 time-off entry has a reason your list no longer has/, /^1 plan visit is skipped or deferred again/]) assert.ok(r.body.notes.some((n) => w.test(n)), `${w}: ${JSON.stringify(r.body.notes)}`);
    const [other] = await db.select().from(T.dispatchServicePlans).where(eq(T.dispatchServicePlans.id, P('plan_b')));
    assert.deepEqual([other.orgId, other.name], [B, 'B plan'], 'org B as seeded');
});

test('K12 a snapshot after an erasure is completed holds no one it names (§0.341 C4; Jeff, 8 Dec: "Leave them out"): the person, a Dispatch customer and its job, and the logs theirs alone are not in the file — a shared task trimmed; the file, the answer\'s count and the audit row say how many; org B\'s request leaves nothing of A out', async () => {
    const R = (s) => ID('y_' + s);
    await db.insert(T.users).values({ id: R('u_admin'), orgId: Y, clerkUserId: 'clerk_itest_backups_' + Y, name: 'Backups Admin Y', email: 'backups-y@itest.local', role: 'Admin', active: true });
    await db.insert(T.dsrQueue).values([
        { id: R('dsr_gone'), orgId: Y, subject: 'gone-y@itest.local', type: 'erasure', status: 'completed', slaDeadline: new Date('2027-01-01T12:00:00Z') },
        // Another org's completed erasure naming Y's kept contact: Y's file keeps them.
        { id: R('dsr_b'), orgId: B, subject: 'kept-y@itest.local', type: 'erasure', status: 'completed', slaDeadline: new Date('2027-01-01T12:00:00Z') },
    ]);
    await db.insert(T.contacts).values([
        { id: R('c_gone'), orgId: Y, firstName: 'Gone', lastName: 'Why', email: 'Gone-Y@itest.local' },
        { id: R('c_kept'), orgId: Y, firstName: 'Kept', lastName: 'Why', email: 'kept-y@itest.local' },
    ]);
    await db.insert(T.activities).values({ id: R('a_gone'), orgId: Y, type: 'Call', subject: 'Their call', contactId: R('c_gone') });
    await db.insert(T.tasks).values({ id: R('t_both'), orgId: Y, title: 'Call both', contacts: [{ id: R('c_gone'), name: 'Gone Why' }, { id: R('c_kept'), name: 'Kept Why' }] });
    await db.insert(T.dispatchCustomers).values({ id: R('cu_gone'), orgId: Y, name: 'Gone Customer Y', contactEmail: 'gone-y@itest.local' });
    await db.insert(T.dispatchJobs).values({ id: R('job_gone'), orgId: Y, customerId: R('cu_gone'), title: 'Their job' });
    const snap = await call(Y, 'POST');
    assert.equal(snap.status, 200, JSON.stringify(snap.body));
    const json = objects.get(keyOf(Y, snap.body.id));
    assert.ok(json, 'stored');
    for (const s of [R('c_gone'), R('a_gone'), R('cu_gone'), R('job_gone'), 'gone-y@itest.local', 'Gone-Y@itest.local']) {
        assert.ok(!json.includes(s), `REGRESSION: the snapshot holds ${s}`);
    }
    const file = JSON.parse(json);
    assert.deepEqual(file.erasedLeftOut, { people: 2, records: 2, fields: 1, unread: 0, activeKept: 0 }, 'the contact and the customer; the log and the job; the task\'s chip');
    assert.deepEqual(file.entities.contacts.map((c) => c.id), [R('c_kept')], 'B\'s request leaves nothing of Y out');
    assert.deepEqual(file.entities.tasks[0].contacts, [{ id: R('c_kept'), name: 'Kept Why' }]);
    const [row] = await backupRows(Y);
    assert.equal(row.recordCount, 3, 'its admin, its kept contact and the trimmed task — nothing else');
    const [rec] = await audits(Y, 'backup.created');
    assert.ok(rec.detail.endsWith(' · 2 erased left out · 2 records naming them left out · 1 link to them cleared'), rec.detail);
});

test('K14 the 90-day ceiling on Postgres (§0.341; Jeff: "stay with 90 day deletion policy", "Backup ceiling now"): an org whose only stored snapshot is 91 days old is past retention and overdue, and its pass deletes it and says none was kept; one at 89 days keeps it', async () => {
    const { orgsToVisit, backUpOrg } = await import('../../netlify/functions/backup-runs.mjs');
    // Two orgs, one row each — never one org holding both (the critique's B-7): V's only stored snapshot 91 days old, W's 89.
    const SNAP_V = 'bk_0000000000000000000000f1', SNAP_W = 'bk_0000000000000000000000f2';
    for (const [org, id, days] of [[V, SNAP_V, 91], [W, SNAP_W, 89]]) {
        await db.insert(T.backups).values({ id, orgId: org, type: 'manual', status: 'ready', objectKey: keyOf(org, id), recordCount: 0 });
        await db.execute(sql`update ${T.backups} set created_at = localtimestamp - make_interval(days => ${days}::int) where ${T.backups.id} = ${id}`);
        objects.set(keyOf(org, id), '{}');
    }
    const visits = Object.fromEntries((await orgsToVisit([V, W])).map((o) => [o.orgId, o]));
    assert.equal(visits[V].overdue, true, 'REGRESSION (B-7): an only snapshot 91 days old read as kept — the ceiling not in the visit read');
    assert.equal(visits[W].overdue, false, 'an only snapshot 89 days old is the one retention keeps');
    assert.equal(visits[V].data, false, 'only backup rows: no data of its own');

    const v = await backUpOrg(V, { now: new Date(), data: false });
    assert.equal(v.failure, null);
    assert.equal(v.counts.expired, 1, 'REGRESSION (B1): the newest stored snapshot kept past 90 days');
    assert.deepEqual(await backupRows(V), [], 'its row deleted');
    assert.equal(objects.has(keyOf(V, SNAP_V)), false, 'its file removed');
    const [said] = await audits(V, 'backup.expired');
    assert.ok(said?.detail.endsWith(' · no snapshot younger than 90 days is stored — none was kept'), said?.detail);

    const w = await backUpOrg(W, { now: new Date(), data: false });
    assert.equal(w.counts.expired, 0, 'the 89-day snapshot is the newest: kept');
    assert.deepEqual((await backupRows(W)).map((r) => r.id), [SNAP_W]);
    assert.equal(objects.has(keyOf(W, SNAP_W)), true);
});

test('K15 the list answers counts of every row of the org — a stored one ready, a snapshot and with a file, as the page reads one — and of no other org\'s (§0.432)', async () => {
    const row = (id, more) => ({ id: ID('k15_' + id), orgId: W, type: 'manual', status: 'ready', objectKey: 'k15/' + id, sizeBytes: 500, recordCount: 1, ...more });
    await db.insert(T.backups).values([row('kept'), row('failed', { status: 'failed' }), row('restore', { type: 'import' }), row('nofile', { objectKey: null }), row('theirs', { orgId: V })]);
    const list = await call(W, 'GET');
    assert.deepEqual(list.body.totals, { rows: 5, stored: 2, storedBytes: 500 }, 'K14\'s, with no size, and the one kept here');
    assert.equal(list.body.snapshots.filter((s) => s.stored && s.status === 'ready' && s.type !== 'import').length, list.body.totals.stored, 'the page\'s own hasFile counts the same');
    const none = await call(Y, 'GET');
    assert.equal(typeof none.body.totals.storedBytes, 'number', 'none is 0, not empty');
});
