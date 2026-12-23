// tests/integration/export-schedules.itest.mjs
// Export schedules run (state §0.342; OPEN_ITEMS §1 item 7.4 part 4e; Jeff, 8 Dec: "Picked Admins", "Stored, emailed link",
// "At most once", "Next slot after save", "It stops", "7 days", "Its recipients", "Yes, once", "Skip the presser"). Against
// the test database, through the real handlers and the real job; the auth mock fakes the SIGN-IN only, the mailer is a
// recorder (the real templates), and the file store is a Map handed in through _backupStore.mjs's seam — nothing here
// calls R2, Resend, Clerk or any network service. The process runs in America/Chicago: every date a file holds is the
// database's instant, never one read on this machine's clock (state §0.91).
//   X1  next slot after save: a schedule saved now runs nothing until its next time
//   X2  missed days give one run; two runs of one tick at once give one row; a second pass none ("At most once")
//   X3  the record lands before every send: the run marked and its audit row written when the first mail goes
//   X4  whom it emails: the Admins picked, checked again at the run — another org's Admin never (refused at the save,
//       skipped and named at the run), a rep never, one with no address skipped and named
//   X5  Run now: on a paused schedule too, never counted as the slot; the presser never mailed; its id held (idInUse)
//   X6  the maker stops it: said once, no mail, nothing run; another Admin's save takes it over and it runs again
//   X7  erasure across all three paths: the Download now, a Run now and a slot leave the erased person out
//   X8  one failure notice: a Run now whose file will not store fails, its recipients told once — never the presser
//   X9  retention: a file 8 days old deleted, its key cleared and said; one 6 days old kept
//   X10 isolation: org B never read, stamped, stored or mailed by A's run; A's ?link of B's run a 404, no audit row
//   X11 the file: for every scope and both formats, the bytes the drizzle path made before (rows read by the ORM, every
//       column but the org's id), its dates the database's instants
//   X16 a completed erasure reopened (§0.433): its person is in the next export and an older file is handed out again; one
//       record of who and why, in the statement that reopened it; org B's untouched; completed again it leaves them out
//   X17 a failed slot claimed again only while nothing of it may have been mailed, and under three tries
//   X15 a save writes only what it names: a server field refused, nothing written; a stamp the job writes between the
//       save's read and its write survives the save
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;
process.env.TZ = 'America/Chicago';          // a date read on this clock would be 6 hours off — the files must not be
delete process.env.CLERK_SECRET_KEY;          // an org's name from its settings row alone (_orgIdentity.mjs)

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

const roles = await import('../../src/utils/roles.js');
const roleGate = await import('../../netlify/functions/_roleGate.mjs');

// ORG NAMESPACE: this file owns 'itest_xsched_*' — its orgs and every row id it writes but the runs' (a run id is the
// screen's run_<uuid> or the job's xr_<hash>, cleaned by org) — and ONLY this file writes to it (guide §18b25).
const A = 'itest_xsched_A', B = 'itest_xsched_B';
const ORGS = [A, B];
const ID = (s) => 'itest_xsched_' + s;
const CLERK = (org, who) => `clerk_${org}_${who}`;

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            return { userId: event.headers['x-test-user'] || CLERK(orgId, 'a1'), orgId, userRole: event.headers['x-test-role'] || 'Admin', managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: roleGate.requireWrite, requireRole: roleGate.requireRole,
    },
});
// The mailer records (each mail its template's name); a hook runs before a mail is recorded (X3).
const sent = [];
let beforeSend = null;
const realMail = await import('../../netlify/functions/send-email.mjs');
const tagged = new Proxy(realMail.emailTemplates, { get: (t, k) => (typeof t[k] === 'function' ? (...a) => ({ ...t[k](...a), tpl: k }) : t[k]) });
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: { sendEmail: async (m) => { if (beforeSend) await beforeSend(m); sent.push({ to: m.to, tpl: m.tpl, subject: m.subject, html: m.html }); return { success: true }; }, emailTemplates: tagged },
});
const anyTemplate = new Proxy({}, { get: () => () => ({ subject: '', html: '', text: '' }) });
mock.module(new URL('../../netlify/functions/send-sms.mjs', import.meta.url).href, {
    namedExports: { sendSms: async () => ({ success: true }), smsTemplates: anyTemplate, normalizePhone: (p) => p },
});
mock.module(new URL('../../netlify/functions/webhooks.mjs', import.meta.url).href, { namedExports: { dispatchWebhook: async () => {} } });
mock.module(new URL('../../netlify/functions/dispatch-automations.mjs', import.meta.url).href, { namedExports: { dispatchAutomations: async () => {} } });

const { handler: schedulesFn } = await import('../../netlify/functions/export-schedules.mjs');
const { handler: runsFn } = await import('../../netlify/functions/export-runs.mjs');
const { handler: dsrFn } = await import('../../netlify/functions/export-dsr.mjs');
const { runExportSchedules, schedulesToVisit } = await import('../../netlify/functions/export-schedule-runs.mjs');
const { buildExportFile, rowsToCsv, rowsForJson, SCOPE_TABLE, sendRunNotices, claimSlot, slotRunId } = await import('../../netlify/functions/_exportRun.mjs');
const { backupStoreSeam, exportKeyOf } = await import('../../netlify/functions/_backupStore.mjs');
const { BYTE_ORDER_MARK } = await import('../../src/utils/csvCells.js');
const { db } = await import('../../db/index.js');
const T = await import('../../db/schema.js');
const { eq, and, inArray, sql, getTableColumns } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

// ── the file store: a Map, every call recorded; a key can be made to fail ─────
const objects = new Map();
const storeCalls = [];
const failKeys = new Set();
backupStoreSeam.client = {
    async send(cmd) {
        const kind = cmd.constructor.name;
        const key = cmd.input.Key;
        storeCalls.push({ kind, key });
        if (failKeys.has(key)) throw Object.assign(new Error(`store refused ${key}`), { name: 'InternalError' });
        if (kind === 'PutObjectCommand') { objects.set(key, String(cmd.input.Body)); return {}; }
        if (kind === 'DeleteObjectCommand') { objects.delete(key); return {}; }
        if (!objects.has(key)) throw Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } });
        return {};
    },
};
backupStoreSeam.sign = async (_c, cmd, opts) => `https://store.test/${cmd.input.Key}?expires=${opts.expiresIn}`;

const call = async (fn, org, method, { body, qs, user, role } = {}) => {
    const res = await fn({
        httpMethod: method,
        headers: { 'x-test-org': org, 'content-type': 'application/json', ...(user ? { 'x-test-user': user } : {}), ...(role ? { 'x-test-role': role } : {}) },
        body: body === undefined ? null : JSON.stringify(body),
        queryStringParameters: qs || {},
    });
    let parsed = {};
    try { parsed = JSON.parse(res.body || '{}'); } catch { /* not JSON */ }
    return { status: res.statusCode, body: parsed };
};
const audits = async (org, action) => db.select().from(T.auditLog).where(and(eq(T.auditLog.orgId, org), eq(T.auditLog.action, action)));
const runsOf = async (org, scheduleId) => db.select().from(T.exportRuns).where(and(eq(T.exportRuns.orgId, org), scheduleId ? eq(T.exportRuns.scheduleId, scheduleId) : undefined));
const schedOf = async (id) => (await db.select().from(T.exportSchedules).where(eq(T.exportSchedules.id, id)))[0];
const rowText = async (id) => JSON.stringify((await db.execute(sql`select to_jsonb(s)::text as t from export_schedules s where id = ${id}`)).rows?.[0]?.t ?? null);
const backdate = async (id, days) => db.execute(sql`update export_schedules set active_since = localtimestamp - ${sql.raw(`interval '${days} days'`)} where id = ${id}`);
const runJob = async (orgIds) => { const r = await runExportSchedules({ orgIds, now: new Date() }); return { status: r.statusCode, body: JSON.parse(r.body) }; };
const mailsTo = (to, tpl) => sent.filter((m) => m.to === to && (!tpl || m.tpl === tpl)).length;
const runNowId = () => `run_${randomUUID()}`;

// A Daily time whose latest slot is an hour or more before now (UTC), on the job's 15-minute step.
const pastTime = () => { const h = (new Date().getUTCHours() + 22) % 24; return `${String(h).padStart(2, '0')}:00`; };
const DAILY = () => ({ format: 'CSV', destination: 'email', frequency: 'Daily', weekday: null, dayOfMonth: null, timeUtc: pastTime() });
const mkSchedule = async (org, id, fields, user) => {
    const r = await call(schedulesFn, org, 'POST', { body: { id, name: `Xsched ${id.slice(-6)}`, scope: 'accounts', ...DAILY(), ...fields }, user });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.schedule;
};

const EMAIL = (who) => `xsched-${who}@itest.local`;
const CLEAN = [T.exportRuns, T.exportSchedules, T.auditLog, T.dsrQueue, T.users, T.settings, T.accounts, T.contacts, T.opportunities, T.tasks, T.activities, T.leads];
const cleanup = async () => { for (const t of CLEAN) await db.delete(t).where(inArray(t.orgId, ORGS)); };

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(T.settings).values([
        { id: 'settings_' + A, orgId: A, extra: { companyDisplayName: 'Xsched A Co' } },
        { id: 'settings_' + B, orgId: B, extra: { companyDisplayName: 'Xsched B Co' } },
    ]);
    await db.insert(T.users).values([
        { id: ID('u_a1'), orgId: A, clerkUserId: CLERK(A, 'a1'), name: 'Ann One', email: EMAIL('a1'), role: 'Admin', active: true },
        { id: ID('u_a2'), orgId: A, clerkUserId: CLERK(A, 'a2'), name: 'Abe Two', email: EMAIL('a2'), role: 'Admin', active: true },
        { id: ID('u_a3'), orgId: A, clerkUserId: CLERK(A, 'a3'), name: 'Ava Nomail', email: '', role: 'Admin', active: true },
        { id: ID('u_rep'), orgId: A, clerkUserId: CLERK(A, 'rep'), name: 'Karen Rep', email: EMAIL('rep'), role: 'User', active: true },
        { id: ID('u_b1'), orgId: B, clerkUserId: CLERK(B, 'a1'), name: 'Bea B', email: EMAIL('b1'), role: 'Admin', active: true },
    ]);
    await db.insert(T.accounts).values([
        { id: ID('acc_a1'), orgId: A, name: 'Xsched A Account', industry: '=SUM(A1)' },
        { id: ID('acc_b1'), orgId: B, name: 'Xsched B Account', industry: 'Retail' },
        { id: ID('acc_b2'), orgId: B, name: 'Xsched B, "quoted"', industry: null },
    ]);
    await db.insert(T.contacts).values([
        { id: ID('con_a_kept'), orgId: A, firstName: 'Kept', lastName: 'Person', email: 'kept@itest.local' },
        { id: ID('con_a_gone'), orgId: A, firstName: 'Erased', lastName: 'Person', email: 'Erased-X@itest.local' },
        { id: ID('con_b1'), orgId: B, firstName: 'Bo', lastName: 'Contact', email: 'bo@itest.local' },
    ]);
    await db.insert(T.dsrQueue).values({ id: ID('dsr_a'), orgId: A, subject: 'erased-x@itest.local', type: 'erasure', status: 'completed', slaDeadline: new Date('2027-01-01T12:00:00Z') });
    await db.insert(T.opportunities).values({ id: ID('opp_b1'), orgId: B, pipelineId: 'pl_default', stage: 'Discovery', name: 'Xsched B Deal' });
    await db.insert(T.tasks).values({ id: ID('task_b1'), orgId: B, title: 'Xsched B Task' });
    await db.insert(T.activities).values({ id: ID('act_b1'), orgId: B, type: 'Call', subject: 'Xsched B Call' });
    await db.insert(T.leads).values({ id: ID('lead_b1'), orgId: B, name: 'Xsched B Lead', email: 'lead-b@itest.local' });
});
after(async () => { await cleanup(); });

// ── X1, X2, X3 ────────────────────────────────────────────────────────────────
test('X1 next slot after save: a schedule saved now runs nothing until its next time', async () => {
    const s = await mkSchedule(A, ID('s_next'), { recipientIds: [ID('u_a1')] });
    assert.equal(s.enabled, true);
    const visits = await schedulesToVisit([A], new Date());
    assert.equal((visits.find((v) => v.orgId === A)?.due || []).filter((d) => d.scheduleId === ID('s_next')).length, 0, 'REGRESSION: a slot before the save is due');
    await runJob([A]);
    assert.equal((await runsOf(A, ID('s_next'))).length, 0, 'REGRESSION: a schedule ran at once on its save');
    await call(schedulesFn, A, 'DELETE', { qs: { id: ID('s_next') } });
});

test('X2/X3 missed days give ONE run; two runs of one tick give one row; the record is written before every mail; a second pass sends nothing', async () => {
    const noMail = await call(schedulesFn, A, 'POST', { body: { id: ID('s_nomail'), name: 'Xsched nomail', scope: 'accounts', ...DAILY(), recipientIds: [ID('u_a3')] } });
    assert.deepEqual([noMail.status, noMail.body.field], [400, 'recipientIds'], 'an Admin with no address refused at the save');
    const s = await mkSchedule(A, ID('s_main'), { recipientIds: [ID('u_a1'), ID('u_a2')] });
    // One who lost their address since (a write the save never saw): skipped at the run and named.
    await db.update(T.exportSchedules).set({ recipientIds: [ID('u_a1'), ID('u_a2'), ID('u_a3')] }).where(eq(T.exportSchedules.id, s.id));
    await backdate(s.id, 4);
    const checked = [];
    beforeSend = async (m) => {
        if (m.tpl !== 'exportReady') return;
        const [run] = await runsOf(A, s.id);
        const said = await audits(A, 'export.scheduled');
        checked.push([run?.mailState, said.some((a) => a.entityId === run?.id)]);
    };
    const sent0 = sent.length;
    const [r1, r2] = await Promise.all([runJob([A]), runJob([A])]);
    beforeSend = null;
    assert.deepEqual([r1.status, r2.status], [200, 200], JSON.stringify([r1.body, r2.body]));
    const rows = await runsOf(A, s.id);
    assert.equal(rows.length, 1, 'REGRESSION: one tick ran twice, or missed days ran each');
    const run = rows[0];
    assert.match(run.id, /^xr_[0-9a-f]{24}$/);
    assert.deepEqual([run.status, run.mailState, run.triggeredBy, run.attempts], ['ok', 'sent', 'export-job', 1], JSON.stringify(run));
    assert.ok(run.slotAt, 'the slot it ran');
    assert.equal(run.objectKey, exportKeyOf(A, run.id, 'CSV'));
    assert.ok(objects.get(run.objectKey)?.startsWith(BYTE_ORDER_MARK), 'its file stored');
    assert.deepEqual([mailsTo(EMAIL('a1'), 'exportReady'), mailsTo(EMAIL('a2'), 'exportReady')], [1, 1], 'each Admin picked, once');
    assert.equal(sent.slice(sent0).filter((m) => m.tpl === 'exportReady').length, 2, 'no one else — the Admin with no address skipped');
    assert.match(run.errorMsg || '', /Ava Nomail/, 'the skipped Admin named on the run');
    assert.deepEqual(checked, [['marked', true], ['marked', true]], 'REGRESSION: a mail went before the run\'s record');
    const mail = sent.find((m) => m.to === EMAIL('a1') && m.tpl === 'exportReady');
    assert.ok(mail.subject.includes('Xsched A Co') || mail.html.includes('Xsched A Co'), 'sent as the org');
    assert.ok(!mail.html.includes('=SUM') && !mail.html.includes('Xsched A Account'), 'the email holds no records — a link only');
    const sched = await schedOf(s.id);
    assert.deepEqual([sched.status, sched.failureKind], ['ok', null]);
    assert.ok(sched.lastRunAt, 'the schedule stamped');
    // At most once: the next pass finds nothing due.
    const again = await runJob([A]);
    assert.equal(again.body.due, 0);
    assert.equal((await runsOf(A, s.id)).length, 1);
    assert.equal(sent.slice(sent0).filter((m) => m.tpl === 'exportReady').length, 2, 'REGRESSION: a second pass mailed again');
});

test('X2b at most once: a slot whose run may have been sent (failed after its record) is never run or mailed again; one failed before its record is tried again', async () => {
    const s = await mkSchedule(A, ID('s_once'), { recipientIds: [ID('u_a1')] });
    await backdate(s.id, 2);
    const [{ slot }] = (await schedulesToVisit([A], new Date())).find((v) => v.orgId === A).due.filter((d) => d.scheduleId === s.id);
    const { slotRunId } = await import('../../netlify/functions/_exportRun.mjs');
    const id = slotRunId(A, s.id, slot);
    const slotText = `${slot.toISOString().slice(0, 10)} ${slot.toISOString().slice(11, 23)}`;
    const seed = (mailState) => db.execute(sql`insert into export_runs (id, org_id, schedule_id, name, scope, format, triggered_by, status, mail_state, attempts, slot_at, object_key, row_count, size_bytes, duration_ms)
        values (${id}, ${A}, ${s.id}, 'Xsched once', 'accounts', 'CSV', 'export-job', 'failed', ${mailState}, 1, ${slotText}::timestamp, ${exportKeyOf(A, id, 'CSV')}, 0, 0, 0)
        on conflict (id) do update set status = 'failed', mail_state = ${mailState}, attempts = 1`);
    await seed('unknown');
    const sent0 = sent.length;
    await runJob([A]);
    const [kept] = await runsOf(A, s.id);
    assert.deepEqual([kept.status, kept.mailState, kept.attempts], ['failed', 'unknown', 1], 'REGRESSION: a run that may have been sent was run again');
    assert.equal(sent.length, sent0, 'REGRESSION: mailed again');
    await seed(null);
    await runJob([A]);
    const [again] = await runsOf(A, s.id);
    assert.deepEqual([again.status, again.attempts, mailsTo(EMAIL('a1'), 'exportReady') > 0], ['ok', 2, true], 'a slot that failed before its record is tried again, counted');
    await call(schedulesFn, A, 'DELETE', { qs: { id: s.id } });
});

// ── X4 ────────────────────────────────────────────────────────────────────────
test('X4 whom it emails: another org\'s Admin refused at the save and never mailed at the run; a rep never', async () => {
    const other = await call(schedulesFn, A, 'POST', { body: { id: ID('s_other'), name: 'Xsched other', scope: 'accounts', ...DAILY(), recipientIds: [ID('u_a1'), ID('u_b1')] } });
    assert.equal(other.status, 400, JSON.stringify(other.body));
    assert.equal(other.body.field, 'recipientIds');
    assert.equal(await schedOf(ID('s_other')), undefined, 'nothing written');
    const rep = await call(schedulesFn, A, 'POST', { body: { id: ID('s_rep'), name: 'Xsched rep', scope: 'accounts', ...DAILY(), recipientIds: [ID('u_rep')] } });
    assert.equal(rep.status, 400);
    // A list the database holds naming B's Admin and a rep (a write before this rule): skipped, named, never mailed.
    const s = await mkSchedule(A, ID('s_held'), { recipientIds: [ID('u_a2')] });
    await db.update(T.exportSchedules).set({ recipientIds: [ID('u_a2'), ID('u_b1'), ID('u_rep')] }).where(eq(T.exportSchedules.id, s.id));
    await backdate(s.id, 2);
    const sent0 = sent.length;
    await runJob([A]);
    const [run] = await runsOf(A, s.id);
    assert.ok(run, 'it ran');
    const to = sent.slice(sent0).filter((m) => m.tpl === 'exportReady').map((m) => m.to);
    assert.deepEqual(to, [EMAIL('a2')], 'REGRESSION: another org\'s Admin or a rep mailed');
    assert.ok(!JSON.stringify(run.recipients).includes(EMAIL('b1')), 'no address stored');
    await call(schedulesFn, A, 'DELETE', { qs: { id: s.id } });
});

// ── X5 ────────────────────────────────────────────────────────────────────────
test('X5 Run now: on a paused schedule, never counted as its slot; the presser never mailed; a second press of its id is idInUse', async () => {
    const s = await mkSchedule(A, ID('s_now'), { recipientIds: [ID('u_a1'), ID('u_a2')] });
    assert.equal((await call(schedulesFn, A, 'PUT', { body: { id: s.id, enabled: false } })).status, 200);
    const runId = runNowId();
    const sent0 = sent.length;
    const r = await call(schedulesFn, A, 'POST', { qs: { run: '1' }, body: { id: s.id, runId }, user: CLERK(A, 'a1') });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.outcome, 'sent');
    assert.deepEqual([r.body.run.id, r.body.run.slotAt ?? null], [runId, null]);
    assert.ok(!('objectKey' in r.body.run), 'never a file\'s key');
    assert.deepEqual(sent.slice(sent0).filter((m) => m.tpl === 'exportReady').map((m) => m.to), [EMAIL('a2')], 'REGRESSION: the presser mailed');
    assert.equal((await audits(A, 'export.run_now')).filter((a) => a.entityId === runId).length, 1);
    const again = await call(schedulesFn, A, 'POST', { qs: { run: '1' }, body: { id: s.id, runId }, user: CLERK(A, 'a1') });
    assert.deepEqual([again.status, again.body.code], [409, 'idInUse']);
    // Enabled again: its slot is due on its own — a Run now never counts.
    assert.equal((await call(schedulesFn, A, 'PUT', { body: { id: s.id, enabled: true } })).status, 200);
    await backdate(s.id, 2);
    await runJob([A]);
    assert.equal((await runsOf(A, s.id)).filter((x) => x.triggeredBy === 'export-job').length, 1, 'REGRESSION: the Run now counted as the slot');
    const extra = await call(schedulesFn, A, 'POST', { qs: { run: '1' }, body: { id: s.id, runId: runNowId(), name: 'x' } });
    assert.deepEqual([extra.status, extra.body.field], [400, 'name']);
    await call(schedulesFn, A, 'DELETE', { qs: { id: s.id } });
});

// ── X6 ────────────────────────────────────────────────────────────────────────
test('X6 the maker stops it: said once, no mail, nothing run; another Admin\'s save takes it over and it runs again', async () => {
    const s = await mkSchedule(A, ID('s_maker'), { recipientIds: [ID('u_a1'), ID('u_a2')] }, CLERK(A, 'a2'));
    await backdate(s.id, 2);
    await db.update(T.users).set({ active: false }).where(eq(T.users.id, ID('u_a2')));
    try {
        const sent0 = sent.length;
        await runJob([A]);
        await runJob([A]);
        const sched = await schedOf(s.id);
        assert.deepEqual([sched.status, sched.failureKind], ['failing', 'maker']);
        assert.match(sched.lastError, /Abe Two, who made it,/);
        assert.equal((await audits(A, 'export.schedule_failing')).filter((a) => a.entityId === s.id).length, 1, 'said once while it stands');
        assert.equal((await runsOf(A, s.id)).length, 0, 'nothing run');
        assert.equal(sent.length, sent0, 'no mail');
        const now = await call(schedulesFn, A, 'POST', { qs: { run: '1' }, body: { id: s.id, runId: runNowId() } });
        assert.deepEqual([now.status, now.body.code], [409, 'stopped']);
        // Ann's save takes it over: she is its maker, the stop ended, its next slot after the save.
        const taken = await call(schedulesFn, A, 'PUT', { body: { id: s.id }, user: CLERK(A, 'a1') });
        assert.equal(taken.status, 200, JSON.stringify(taken.body));
        const after1 = await schedOf(s.id);
        assert.deepEqual([after1.createdBy, after1.status, after1.failureKind], [CLERK(A, 'a1'), 'ok', null]);
        assert.match((await audits(A, 'export_schedule.updated')).find((a) => a.entityId === s.id)?.detail || '', /now Ann One — Abe Two/);
        await backdate(s.id, 2);
        await runJob([A]);
        assert.equal((await runsOf(A, s.id)).length, 1, 'it runs again');
    } finally {
        await db.update(T.users).set({ active: true }).where(eq(T.users.id, ID('u_a2')));
        await call(schedulesFn, A, 'DELETE', { qs: { id: s.id } });
    }
});

// ── X7 ────────────────────────────────────────────────────────────────────────
test('X7 erasure across all three paths: Download now, Run now and a slot leave the erased person out', async () => {
    const names = (json) => JSON.parse(json).map((c) => c.email).sort();
    const adhoc = await call(runsFn, A, 'POST', { body: { id: runNowId(), scope: 'contacts', format: 'JSON' } });
    assert.equal(adhoc.status, 200, JSON.stringify(adhoc.body));
    assert.deepEqual(names(Buffer.from(adhoc.body.download.data, 'base64').toString('utf8')), ['kept@itest.local'], 'REGRESSION: the Download now held the erased');
    const s = await mkSchedule(A, ID('s_erase'), { scope: 'contacts', format: 'JSON', recipientIds: [ID('u_a2')] });
    const now = await call(schedulesFn, A, 'POST', { qs: { run: '1' }, body: { id: s.id, runId: runNowId() } });
    assert.equal(now.status, 200, JSON.stringify(now.body));
    const nowRun = (await runsOf(A, s.id))[0];
    assert.deepEqual(names(objects.get(nowRun.objectKey)), ['kept@itest.local'], 'REGRESSION: a Run now held the erased');
    await backdate(s.id, 2);
    await runJob([A]);
    const slotRun = (await runsOf(A, s.id)).find((r) => r.triggeredBy === 'export-job');
    assert.deepEqual(names(objects.get(slotRun.objectKey)), ['kept@itest.local'], 'REGRESSION: a slot held the erased');
    assert.match((await audits(A, 'export.scheduled')).find((a) => a.entityId === slotRun.id)?.detail || '', /erasure/i, 'what it left out said on its record');
    // S1 "Refuse it" (review #15): a file stored before an erasure was completed is not handed out — said, nothing
    // recorded; one stored after it is; an accounts file holds no person and is handed out either way.
    await db.update(T.dsrQueue).set({ completedAt: sql`localtimestamp - interval '30 days'` }).where(eq(T.dsrQueue.id, ID('dsr_a')));
    let link = await call(runsFn, A, 'GET', { qs: { id: slotRun.id, link: '1', zone: 'UTC' } });
    assert.equal(link.status, 200, 'an erasure before the run: ' + JSON.stringify(link.body));
    await db.insert(T.dsrQueue).values({ id: ID('dsr_late'), orgId: A, subject: 'late@itest.local', type: 'erasure', status: 'completed', completedAt: sql`localtimestamp`, slaDeadline: new Date('2027-01-01T12:00:00Z') });
    try {
        const said0 = (await audits(A, 'export.downloaded')).length;
        link = await call(runsFn, A, 'GET', { qs: { id: slotRun.id, link: '1', zone: 'UTC' } });
        assert.deepEqual([link.status, link.body.code], [410, 'erased'], JSON.stringify(link.body));
        assert.equal((await audits(A, 'export.downloaded')).length, said0, 'refused before its record');
        const acc = await mkSchedule(A, ID('s_erase_acc'), { scope: 'accounts', recipientIds: [ID('u_a2')] });
        assert.equal((await call(schedulesFn, A, 'POST', { qs: { run: '1' }, body: { id: acc.id, runId: runNowId() } })).status, 200);
        await db.update(T.exportRuns).set({ createdAt: sql`localtimestamp - interval '1 minute'` }).where(eq(T.exportRuns.scheduleId, acc.id));
        const [accRun] = await runsOf(A, acc.id);
        assert.equal((await call(runsFn, A, 'GET', { qs: { id: accRun.id, link: '1', zone: 'UTC' } })).status, 200, 'an accounts file, run before the erasure: handed out');
        await call(schedulesFn, A, 'DELETE', { qs: { id: acc.id } });
    } finally {
        await db.delete(T.dsrQueue).where(eq(T.dsrQueue.id, ID('dsr_late')));
        await db.update(T.dsrQueue).set({ completedAt: null }).where(eq(T.dsrQueue.id, ID('dsr_a')));
    }
    await call(schedulesFn, A, 'DELETE', { qs: { id: s.id } });
});

// ── X16, X17 ──────────────────────────────────────────────────────────────────
test('X16 a completed erasure reopened: its person is exported again, one record of who and why, no other org\'s; completed again, left out again', async () => {
    const people = async () => {
        const r = await call(runsFn, A, 'POST', { body: { id: runNowId(), scope: 'contacts', format: 'JSON' } });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        return JSON.parse(Buffer.from(r.body.download.data, 'base64').toString('utf8')).map((c) => c.email).sort();
    };
    const dsrOf = async (id) => (await db.execute(sql`select status, completed_at::text as at from dsr_queue where id = ${id}`)).rows[0];
    await db.insert(T.dsrQueue).values({ id: ID('dsr_b'), orgId: B, subject: 'erased-x@itest.local', type: 'erasure', status: 'completed', completedAt: sql`localtimestamp`, slaDeadline: new Date('2027-01-01T12:00:00Z') });
    assert.deepEqual(await people(), ['kept@itest.local']);
    // A file made before the erasure was completed is refused while it stands completed.
    const s = await mkSchedule(A, ID('s_reopen'), { scope: 'contacts', format: 'JSON', recipientIds: [ID('u_a2')] });
    assert.equal((await call(schedulesFn, A, 'POST', { qs: { run: '1' }, body: { id: s.id, runId: runNowId() } })).status, 200);
    const [run] = await runsOf(A, s.id);
    await db.update(T.exportRuns).set({ createdAt: sql`localtimestamp - interval '1 minute'` }).where(eq(T.exportRuns.id, run.id));
    await db.update(T.dsrQueue).set({ completedAt: sql`localtimestamp` }).where(eq(T.dsrQueue.id, ID('dsr_a')));
    const link = () => call(runsFn, A, 'GET', { qs: { id: run.id, link: '1', zone: 'UTC' } });
    assert.deepEqual([(await link()).status, (await link()).body.code], [410, 'erased']);
    // Another org's request is not there to reopen; a rep may not.
    const other = await call(dsrFn, A, 'PUT', { body: { id: ID('dsr_b'), status: 'in-progress', reason: 'x' } });
    assert.equal(other.status, 404, JSON.stringify(other.body));
    assert.equal((await call(dsrFn, A, 'PUT', { body: { id: ID('dsr_a'), status: 'in-progress', reason: 'x' }, role: 'User' })).status, 403);
    assert.deepEqual([(await dsrOf(ID('dsr_a'))).status, (await audits(A, 'dsr.reopened')).length], ['completed', 0]);
    const why = 'é'.repeat(500);
    const r = await call(dsrFn, A, 'PUT', { body: { id: ID('dsr_a'), status: 'in-progress', reason: why } });
    assert.deepEqual([r.status, r.body.dsr?.status, r.body.dsr?.completedAt], [200, 'in-progress', null], JSON.stringify(r.body));
    assert.deepEqual(await dsrOf(ID('dsr_a')), { status: 'in-progress', at: null });
    assert.equal((await dsrOf(ID('dsr_b'))).status, 'completed', 'org B\'s stands');
    const said = await audits(A, 'dsr.reopened');
    assert.deepEqual(said.map((a) => [a.entityId, a.userId, a.userName, a.detail]), [[ID('dsr_a'), CLERK(A, 'a1'), 'Ann One', `erasure · completed → in-progress · why: ${why}`]]);
    assert.equal((await audits(B, 'dsr.reopened')).length, 0);
    const twice = await call(dsrFn, A, 'PUT', { body: { id: ID('dsr_a'), status: 'in-progress', reason: 'x' } });
    assert.deepEqual([twice.status, twice.body.code, (await audits(A, 'dsr.reopened')).length], [409, 'already', 1]);
    assert.deepEqual(await people(), ['Erased-X@itest.local', 'kept@itest.local'], 'REGRESSION: still left out');
    assert.equal((await link()).status, 200, 'the older file is handed out again');
    const again = await call(dsrFn, A, 'PUT', { body: { id: ID('dsr_a'), status: 'completed' } });
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.deepEqual([await people(), (await link()).status], [['kept@itest.local'], 410]);
    await call(schedulesFn, A, 'DELETE', { qs: { id: s.id } });
});

test('X17 a failed slot is claimed again only while nothing of it may have been mailed, and under three tries', async () => {
    const s = await mkSchedule(A, ID('s_claim'), { recipientIds: [ID('u_a1')] });
    await backdate(s.id, 2);
    const [{ slot }] = (await schedulesToVisit([A], new Date())).find((v) => v.orgId === A).due.filter((d) => d.scheduleId === s.id);
    const first = await claimSlot(A, s, slot, []);
    assert.deepEqual([first.row?.id, first.row?.attempts], [slotRunId(A, s.id, slot), 1]);
    assert.deepEqual(await claimSlot(A, s, slot, []), { row: null }, 'while it runs');
    for (const [mailState, attempts, want] of [['unknown', 1, null], ['refused', 1, null], ['partial', 1, null], ['marked', 1, null], [null, 3, null], [null, 1, 2], [null, 2, 3]]) {
        await db.update(T.exportRuns).set({ status: 'failed', mailState, attempts }).where(eq(T.exportRuns.id, first.row.id));
        assert.equal((await claimSlot(A, s, slot, [])).row?.attempts ?? null, want, `${mailState} after ${attempts}`);
    }
    assert.equal((await runsOf(A, s.id)).length, 1);
    await call(schedulesFn, A, 'DELETE', { qs: { id: s.id } });
});

// ── X8 ────────────────────────────────────────────────────────────────────────
test('X8 one failure notice: a Run now whose file will not store fails; its recipients told once, never the presser', async () => {
    const s = await mkSchedule(A, ID('s_fail'), { recipientIds: [ID('u_a1'), ID('u_a2')] });
    const runId = runNowId();
    failKeys.add(exportKeyOf(A, runId, 'CSV'));
    try {
        const sent0 = sent.length;
        const r = await call(schedulesFn, A, 'POST', { qs: { run: '1' }, body: { id: s.id, runId }, user: CLERK(A, 'a1') });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.outcome, 'failed');
        const [run] = await runsOf(A, s.id);
        assert.deepEqual([run.status, run.mailState, run.noticeState], ['failed', null, 'marked']);
        assert.deepEqual(sent.slice(sent0).map((m) => [m.to, m.tpl]), [[EMAIL('a2'), 'exportFailed']], 'REGRESSION: no notice, more than one, or the presser');
        assert.equal(await sendRunNotices(A), 0, 'nothing queued again');
        assert.equal(sent.length, sent0 + 1, 'REGRESSION: a notice sent twice');
        const sched = await schedOf(s.id);
        assert.deepEqual([sched.status, sched.failureKind], ['failing', 'run']);
    } finally {
        failKeys.clear();
        await call(schedulesFn, A, 'DELETE', { qs: { id: s.id } });
    }
});

// ── X9 ────────────────────────────────────────────────────────────────────────
test('X9 retention: a file 8 days old deleted, its key cleared and said; one 6 days old kept', async () => {
    const old = runNowId(), young = runNowId();
    for (const [id, days] of [[old, 8], [young, 6]]) {
        const key = exportKeyOf(A, id, 'CSV');
        objects.set(key, 'x');
        await db.insert(T.exportRuns).values({ id, orgId: A, scheduleId: null, name: `Xsched ${days} days`, scope: 'accounts', format: 'CSV', triggeredBy: CLERK(A, 'a1'),
            status: 'ok', mailState: 'sent', objectKey: key, rowCount: 1, sizeBytes: 1, durationMs: 1 });
        await db.execute(sql`update export_runs set created_at = localtimestamp - ${sql.raw(`interval '${days} days'`)} where id = ${id}`);
    }
    const r = await runJob([A]);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const byId = Object.fromEntries((await db.select().from(T.exportRuns).where(inArray(T.exportRuns.id, [old, young]))).map((x) => [x.id, x]));
    assert.deepEqual([byId[old].objectKey, objects.has(exportKeyOf(A, old, 'CSV'))], [null, false], 'the 8-day file gone, its key cleared');
    assert.deepEqual([byId[young].objectKey, objects.has(exportKeyOf(A, young, 'CSV'))], [exportKeyOf(A, young, 'CSV'), true], 'the 6-day file kept');
    assert.match((await audits(A, 'export.files_expired')).at(-1)?.detail || '', /Xsched 8 days/);
    const link = await call(runsFn, A, 'GET', { qs: { id: old, link: '1', zone: 'UTC' } });
    assert.deepEqual([link.status, link.body.code], [409, 'noFile'], 'a file past 7 days is not handed out — its key is gone');
});

// ── X10 ───────────────────────────────────────────────────────────────────────
test('X10 isolation: A\'s run never reads, stamps, stores or mails B; A\'s link of B\'s run a 404, no record', async () => {
    const sb = await mkSchedule(B, ID('s_b'), { recipientIds: [ID('u_b1')] }, CLERK(B, 'a1'));
    await backdate(sb.id, 2);
    const bBefore = await rowText(sb.id);
    const sent0 = sent.length, store0 = storeCalls.length;
    await runJob([A]);
    assert.equal(await rowText(sb.id), bBefore, 'REGRESSION: A\'s run stamped B');
    assert.equal((await runsOf(B)).length, 0);
    assert.ok(!sent.slice(sent0).some((m) => m.to === EMAIL('b1')), 'B never mailed');
    assert.ok(!storeCalls.slice(store0).some((c) => c.key.includes(B)), 'B\'s files never touched');
    await runJob([B]);
    const [bRun] = await runsOf(B, sb.id);
    assert.ok(bRun, 'B\'s own run');
    assert.ok(!objects.get(bRun.objectKey).includes('Xsched A Account'), 'B\'s file holds none of A');
    const before0 = (await audits(A, 'export.downloaded')).length + (await audits(B, 'export.downloaded')).length;
    const cross = await call(runsFn, A, 'GET', { qs: { id: bRun.id, link: '1', zone: 'UTC' } });
    assert.equal(cross.status, 404);
    assert.equal((await audits(A, 'export.downloaded')).length + (await audits(B, 'export.downloaded')).length, before0, 'no record');
    const own = await call(runsFn, B, 'GET', { qs: { id: bRun.id, link: '1', zone: 'America/Chicago' } }, );
    assert.equal(own.status, 200, JSON.stringify(own.body));
    assert.ok(own.body.url.includes(bRun.objectKey));
    const rep = await call(runsFn, B, 'GET', { qs: { id: bRun.id, link: '1', zone: 'UTC' }, role: 'User' });
    assert.equal(rep.status, 403, 'an Admin\'s alone');
});

// ── X11 ───────────────────────────────────────────────────────────────────────
// The ORM reads a `timestamp without time zone` on this process's clock (state §0.91): on Netlify's UTC the drizzle path's
// dates were the database's; here, in America/Chicago, they are 6 hours off. So the drizzle path's rows are compared
// with each date taken from the database's own text — the instants the file must hold on any clock.
const asStored = async (table, rows) => {
    const cols = Object.entries(getTableColumns(table)).filter(([, c]) => c.dataType === 'date');
    const res = await db.execute(sql`select to_jsonb(t) as j from ${table} t where t.org_id = ${B}`);
    const stored = new Map((res.rows || res).map(({ j }) => [j.id, j]));
    return rows.map((r) => { const j = stored.get(r.id); const out = { ...r }; for (const [k, c] of cols) out[k] = j[c.name] == null ? null : new Date(j[c.name] + 'Z'); return out; });
};
test('X11 the file: every scope, both formats — the drizzle path\'s bytes, each date the database\'s instant; the database\'s clock is UTC', async () => {
    const [{ db: dbNow }] = (await db.execute(sql`select localtimestamp::text as db`)).rows;
    assert.ok(Math.abs(Date.parse(dbNow.replace(' ', 'T') + 'Z') - Date.now()) < 120_000, `the database's clock is UTC: ${dbNow}`);
    const lines = (s) => s.replace(BYTE_ORDER_MARK, '').split('\r\n').filter(Boolean);
    for (const scope of Object.keys(SCOPE_TABLE)) {
        const table = SCOPE_TABLE[scope];
        const drizzleRows = await asStored(table, await db.select().from(table).where(eq(table.orgId, B)));
        assert.ok(drizzleRows.length > 0, `${scope}: seeded`);
        const csv = await buildExportFile(B, scope, 'CSV');
        const want = rowsToCsv(drizzleRows);
        const [gotHead, ...gotBody] = lines(csv.payload);
        const [wantHead, ...wantBody] = lines(want);
        assert.equal(gotHead, wantHead, `${scope}: the columns`);
        assert.deepEqual(gotBody.sort(), wantBody.sort(), `${scope}: the CSV rows`);
        assert.ok(csv.payload.startsWith(BYTE_ORDER_MARK));
        const json = await buildExportFile(B, scope, 'JSON');
        const byId = (xs) => [...xs].sort((a, b) => (a.id < b.id ? -1 : 1));
        assert.deepEqual(byId(JSON.parse(json.payload)), byId(JSON.parse(JSON.stringify(rowsForJson(drizzleRows)))), `${scope}: the JSON rows`);
        assert.ok(!json.payload.includes('"orgId"'), 'never the org\'s id');
    }
    const [{ t }] = (await db.execute(sql`select created_at::text as t from accounts where id = ${ID('acc_b1')}`)).rows;
    const file = JSON.parse((await buildExportFile(B, 'accounts', 'JSON')).payload);
    assert.equal(file.find((r) => r.id === ID('acc_b1')).createdAt, new Date(t.replace(' ', 'T') + 'Z').toISOString(), 'REGRESSION: a date read on this machine\'s clock');
    // A formula in a cell is written behind its guard (csvCells.js).
    assert.ok((await buildExportFile(A, 'accounts', 'CSV')).payload.includes("'=SUM(A1)"));
});

// ── X15 ───────────────────────────────────────────────────────────────────────
test('X15 a save writes only what it names: a server field refused, nothing written; the job\'s stamp between its read and write survives', async () => {
    const s = await mkSchedule(A, ID('s_stamp'), { recipientIds: [ID('u_a1')] });
    const was = await rowText(s.id);
    for (const body of [{ id: s.id, status: 'ok' }, { id: s.id, lastRunAt: '2026-01-01T00:00:00Z' }, { id: s.id, createdBy: 'Mallory' }, { id: s.id, cadence: 'daily' }, { id: s.id, frequency: 'Hourly' }]) {
        const r = await call(schedulesFn, A, 'PUT', { body });
        assert.equal(r.status, 400, `${JSON.stringify(body)} → ${JSON.stringify(r.body)}`);
        assert.equal(await rowText(s.id), was, 'nothing written');
    }
    // The job stamps the schedule while the rename is between its read and its write.
    const realUpdate = db.update;
    db.update = function (table) {
        db.update = realUpdate;
        const q = realUpdate.call(db, table);
        const set0 = q.set.bind(q);
        q.set = (v) => {
            const w = set0(v); const where0 = w.where.bind(w);
            w.where = (c) => {
                const r = where0(c); const ret0 = r.returning.bind(r);
                r.returning = (f) => {
                    const rr = ret0(f); const then0 = rr.then.bind(rr);
                    rr.then = (ok, no) => db.execute(sql`update export_schedules set last_run_at = localtimestamp, last_size = '9 KB', status = 'failing', failure_kind = 'run', last_error = 'The job failed just now.' where id = ${s.id}`)
                        .then(() => then0(ok, no), no);
                    return rr;
                };
                return r;
            };
            return w;
        };
        return q;
    };
    try {
        const r = await call(schedulesFn, A, 'PUT', { body: { id: s.id, name: 'Xsched renamed' } });
        assert.equal(r.status, 200, JSON.stringify(r.body));
    } finally { db.update = realUpdate; }
    const after1 = await schedOf(s.id);
    assert.equal(after1.name, 'Xsched renamed');
    assert.deepEqual([after1.status, after1.failureKind, after1.lastError, after1.lastSize], ['failing', 'run', 'The job failed just now.', '9 KB'], 'REGRESSION: the save wrote the stamp it read');
    assert.ok(after1.lastRunAt, 'the job\'s stamp stands');
    await call(schedulesFn, A, 'DELETE', { qs: { id: s.id } });
});
