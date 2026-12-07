// tests/integration/export-record.itest.mjs
// §0.337 (OPEN_ITEMS §1 item 7.4, batch 4a), against the real test database:
//   - an export the browser builds is recorded before its file is saved: audit-log.mjs POST ?export=true writes one row,
//     in the caller's org, built by the server from a checked kind, format and count — never a body's text — behind the
//     gate of the screen that makes that export; a refused body or role writes nothing;
//   - Settings → Data's export (export-runs.mjs) names its run and file by the day the screen sends, within one of the
//     server's; refuses a body naming the run and a format it does not make; writes JSON without the org's id and CSV
//     behind the byte-order mark; names who ran each run by member name, in this org only.
//   - §0.338 (batch 4b): a GDPR request's create and list answer its deadline as stored and no words of the server's,
//     the create's audit row naming the due day — the screen's day, within one of the server's, plus 30; a Pipeline
//     export record is an Admin's or a Manager's.
// Org B's rows reach no one in A, and A's export writes nothing in B.
//
// The auth mock fakes the SIGN-IN only (in-org.itest.mjs's pattern). Every handler, gate and query is the real one.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

const roles = await import('../../src/utils/roles.js');
const roleGate = await import('../../netlify/functions/_roleGate.mjs');

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            const userRole = event.headers?.['x-test-role'] || 'Admin';
            const userId = event.headers?.['x-test-user'] || `clerk_itest_exprec_${userRole}_${orgId}`;
            return { userId, orgId, userRole, managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: roleGate.requireWrite, requireRole: roleGate.requireRole,
    },
});

const auditHandler = (await import('../../netlify/functions/audit-log.mjs')).handler;
const runsHandler = (await import('../../netlify/functions/export-runs.mjs')).handler;
const dsrHandler = (await import('../../netlify/functions/export-dsr.mjs')).handler;
const { addDaysYmd } = await import('../../src/utils/invoices.js');
const { dayInZone } = await import('../../src/utils/dateLocal.js');
const { slaWordsOf } = await import('../../src/utils/dsrSla.js');
const { BYTE_ORDER_MARK } = await import('../../src/utils/csvCells.js');
const { db } = await import('../../db/index.js');
const { settings, users, accounts, auditLog, exportRuns, dsrQueue } = await import('../../db/schema.js');
const { eq, and, inArray } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

// ORG NAMESPACE: this file owns 'itest_exprec_*'.
const A = 'itest_exprec_A';
const B = 'itest_exprec_B';
const ORGS = [A, B];

const WHO = {
    admin:   { user: 'clerk_itest_exprec_admin',   role: 'Admin' },
    manager: { user: 'clerk_itest_exprec_manager', role: 'Manager' },
    rep:     { user: 'clerk_itest_exprec_rep',     role: 'User' },
    reader:  { user: 'clerk_itest_exprec_reader',  role: 'ReadOnly' },
    disp:    { user: 'clerk_itest_exprec_disp',    role: 'Dispatcher' },
    tech:    { user: 'clerk_itest_exprec_tech',    role: 'Technician' },
    gone:    { user: 'clerk_itest_exprec_gone',    role: 'Admin' },     // no member row in A
};
const call = async (handler, who, method, body, qs, org = A) => {
    const res = await handler({
        httpMethod: method,
        headers: { 'x-test-org': org, 'x-test-role': who.role, 'x-test-user': who.user, 'content-type': 'application/json' },
        body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
        queryStringParameters: qs || {},
    });
    let parsed = {};
    try { parsed = JSON.parse(res.body || '{}'); } catch { /* not JSON */ }
    return { status: res.statusCode, body: parsed };
};
const record = (who, body, org = A) => call(auditHandler, who, 'POST', body, { export: 'true' }, org);
const rowsIn = (org) => db.select().from(auditLog).where(and(eq(auditLog.orgId, org), eq(auditLog.action, 'export.download')));

const cleanup = async () => {
    for (const t of [dsrQueue, exportRuns, auditLog, accounts, users, settings]) await db.delete(t).where(inArray(t.orgId, ORGS));
};

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(settings).values([{ id: A, orgId: A, extra: {} }, { id: B, orgId: B, extra: {} }]);
    await db.insert(users).values([
        { id: 'usr_itest_exprec_admin',   orgId: A, clerkUserId: WHO.admin.user,   name: 'Ada Export',  email: 'ada@itest-exprec.local',   role: 'Admin' },
        { id: 'usr_itest_exprec_manager', orgId: A, clerkUserId: WHO.manager.user, name: 'Max Export',  email: 'max@itest-exprec.local',   role: 'Manager' },
        { id: 'usr_itest_exprec_rep',     orgId: A, clerkUserId: WHO.rep.user,     name: 'Rae Export',  email: 'rae@itest-exprec.local',   role: 'User' },
        // The same person in B under another name: A's runs never read it.
        { id: 'usr_itest_exprec_b_admin', orgId: B, clerkUserId: WHO.admin.user,   name: 'Ada In B',    email: 'ada-b@itest-exprec.local', role: 'Admin' },
        { id: 'usr_itest_exprec_b_gone',  orgId: B, clerkUserId: WHO.gone.user,    name: 'Gone In B',   email: 'gone@itest-exprec.local',  role: 'Admin' },
    ]);
    await db.insert(accounts).values([
        { id: 'acc_itest_exprec_1', orgId: A, name: 'José Ñandú' },
        { id: 'acc_itest_exprec_2', orgId: A, name: '=HYPERLINK("x")' },
        { id: 'acc_itest_exprec_b', orgId: B, name: 'B only' },
    ]);
});
after(cleanup);

test('§0.337 the record: one row in the caller\'s org, built by the server from kind, format and rows', async () => {
    const r = await record(WHO.rep, { kind: 'accounts', format: 'CSV', rows: 2 });
    assert.equal(r.status, 201);
    const rows = await rowsIn(A);
    assert.equal(rows.length, 1);
    const [row] = rows;
    assert.equal(row.orgId, A);
    assert.equal(row.entityType, 'export');
    assert.equal(row.entityId, 'accounts');
    assert.equal(row.entityName, 'Accounts export');
    assert.equal(row.detail, 'Accounts · CSV · 2 rows · made in the browser');
    assert.equal(row.userId, WHO.rep.user, 'the caller, by the server');
    assert.equal(row.userName, 'Rae Export', 'named in this org');
    assert.ok(row.id.startsWith('audit_'), 'the server\'s id');
    assert.equal((await rowsIn(B)).length, 0, 'nothing in B');
    await db.delete(auditLog).where(eq(auditLog.id, row.id));
});

test('§0.337 the record: each kind behind its screen\'s gate — a refused role writes nothing', async () => {
    const cases = [
        ['accounts', 'CSV', { admin: 201, manager: 201, rep: 201, reader: 201, disp: 201, tech: 403 }],
        ['pipeline', 'CSV', { admin: 201, manager: 201, rep: 403, reader: 403, disp: 403, tech: 403 }],   // §0.338: the tab's canSeeAll
        ['forecast', 'CSV', { admin: 201, manager: 201, rep: 403, reader: 403, disp: 403, tech: 403 }],
        ['users',    'CSV', { admin: 201, manager: 403, rep: 403, reader: 403 }],
        ['audit',    'NDJSON', { admin: 201, manager: 201, rep: 403, disp: 403 }],
    ];
    for (const [kind, format, want] of cases) {
        for (const [who, status] of Object.entries(want)) {
            const before = (await rowsIn(A)).length;
            const r = await record(WHO[who], { kind, format, rows: 1 });
            assert.equal(r.status, status, `${kind} as ${who}`);
            assert.equal((await rowsIn(A)).length, before + (status === 201 ? 1 : 0), `${kind} as ${who}: ${status === 201 ? 'one row' : 'nothing written'}`);
            if (status === 403) assert.equal(r.body.error, 'Forbidden: insufficient role');
        }
    }
    await db.delete(auditLog).where(eq(auditLog.orgId, A));
});

test('§0.337 the record: a body it does not take is a 400 in words, nothing written — its own text never stored', async () => {
    const refused = [
        [{ kind: 'everything', format: 'CSV', rows: 1 }, 'kind'],
        [{ kind: 'accounts', format: 'JSON', rows: 1 }, 'format'],
        [{ kind: 'audit', format: 'XML', rows: 1 }, 'format'],
        [{ kind: 'accounts', format: 'CSV', rows: -1 }, 'rows'],
        [{ kind: 'accounts', format: 'CSV', rows: 1.5 }, 'rows'],
        [{ kind: 'accounts', format: 'CSV', rows: '3' }, 'rows'],
        [{ kind: 'accounts', format: 'CSV', rows: 1, detail: 'I exported nothing' }, 'detail'],
        [{ kind: 'accounts', format: 'CSV', rows: 1, entityName: 'x' }, 'entityName'],
    ];
    for (const [body, field] of refused) {
        const r = await record(WHO.admin, body);
        assert.equal(r.status, 400, JSON.stringify(body));
        assert.equal(r.body.field, field);
        assert.ok(r.body.error, 'in words');
    }
    for (const raw of ['[]', '{not json', '"accounts"']) {
        const r = await record(WHO.admin, raw);
        assert.equal(r.status, 400, raw);
        assert.equal(r.body.error, 'An export record takes an object naming its kind, format and rows.');
    }
    assert.equal((await rowsIn(A)).length, 0, 'nothing written');
});

test('§0.337 Settings → Data: the run and its file named by the day the screen sends, within one of the server\'s', async () => {
    const server = new Date().toISOString().slice(0, 10);
    const dayOff = (n) => new Date(Date.parse(server + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
    const run = async (id, today) => call(runsHandler, WHO.admin, 'POST', { id, scope: 'accounts', format: 'CSV', ...(today === undefined ? {} : { today }) });
    for (const [n, today, want] of [[1, dayOff(-1), dayOff(-1)], [2, dayOff(1), dayOff(1)], [3, dayOff(2), server], [4, '2026-02-30', server], [5, 'today', server], [6, undefined, server]]) {
        const r = await run(`run_itest_exprec_day${n}`, today);
        assert.equal(r.status, 200, String(today));
        assert.equal(r.body.run.name, `Ad-hoc · accounts · ${want}`, String(today));
        assert.equal(r.body.download.filename, `accelerep-export-accounts-${want}.csv`, String(today));
    }
});

test('§0.337 Settings → Data: a body naming the run, or a format it does not make, is a 400 — nothing run', async () => {
    const before = await db.select().from(exportRuns).where(eq(exportRuns.orgId, A));
    const named = await call(runsHandler, WHO.admin, 'POST', { id: 'run_itest_exprec_named', scope: 'accounts', format: 'CSV', name: 'x'.repeat(300) });
    assert.equal(named.status, 400);
    assert.equal(named.body.field, 'name');
    assert.equal(named.body.error, 'An export run is named by the server, so a request may not name "name".');
    const xlsx = await call(runsHandler, WHO.admin, 'POST', { id: 'run_itest_exprec_xlsx', scope: 'accounts', format: 'xlsx' });
    assert.equal(xlsx.status, 400);
    assert.equal(xlsx.body.field, 'format');
    assert.equal(xlsx.body.error, 'An export is made as CSV or JSON, not "xlsx".');
    const proto = await call(runsHandler, WHO.admin, 'POST', { id: 'run_itest_exprec_proto', scope: 'constructor', format: 'CSV' });
    assert.equal(proto.status, 400, 'a scope of the map\'s own is no table');
    const after = await db.select().from(exportRuns).where(eq(exportRuns.orgId, A));
    assert.equal(after.length, before.length, 'no run recorded');
});

test('§0.337 Settings → Data: CSV behind the byte-order mark, JSON without it and without the org\'s id; A\'s rows only', async () => {
    const csv = await call(runsHandler, WHO.admin, 'POST', { id: 'run_itest_exprec_csv', scope: 'accounts', format: 'CSV' });
    assert.equal(csv.status, 200);
    const csvText = Buffer.from(csv.body.download.data, 'base64').toString('utf8');
    assert.ok(csvText.startsWith(BYTE_ORDER_MARK + 'id,'), 'the mark, then the header');
    assert.ok(csvText.includes('José Ñandú'), 'UTF-8 kept');
    assert.ok(csvText.includes(`"'=HYPERLINK(""x"")"`), 'a formula guarded');
    assert.ok(!csvText.includes('B only'), 'never B\'s row');
    assert.ok(!/orgId/.test(csvText), 'no org id column');
    const json = await call(runsHandler, WHO.admin, 'POST', { id: 'run_itest_exprec_json', scope: 'accounts', format: 'JSON' });
    assert.equal(json.status, 200);
    const jsonText = Buffer.from(json.body.download.data, 'base64').toString('utf8');
    assert.ok(!jsonText.startsWith(BYTE_ORDER_MARK), 'JSON never takes the mark');
    const parsed = JSON.parse(jsonText);
    assert.deepEqual(parsed.map((r) => r.name).sort(), ['=HYPERLINK("x")', 'José Ñandú']);
    assert.ok(parsed.every((r) => !Object.prototype.hasOwnProperty.call(r, 'orgId')), 'no org id in JSON either');
    assert.equal(json.body.run.format, 'JSON');
});

test('§0.337 Settings → Data: who ran each run, by member name in this org — never a Clerk id, never another org\'s name', async () => {
    await db.insert(exportRuns).values({ id: 'run_itest_exprec_gone', orgId: A, scheduleId: null, name: 'Ad-hoc · accounts · 2026-12-01', scope: 'accounts', format: 'CSV', triggeredBy: WHO.gone.user, rowCount: 0, sizeBytes: 0, durationMs: 0, status: 'ok' });
    const posted = await call(runsHandler, WHO.admin, 'POST', { id: 'run_itest_exprec_by', scope: 'accounts', format: 'CSV' });
    assert.equal(posted.body.run.byName, 'Ada Export', 'the POST\'s run named in A, not "Ada In B"');
    const listed = await call(runsHandler, WHO.admin, 'GET');
    assert.equal(listed.status, 200);
    const by = Object.fromEntries(listed.body.runs.map((r) => [r.id, r.byName]));
    assert.equal(by.run_itest_exprec_by, 'Ada Export');
    assert.equal(by.run_itest_exprec_gone, null, 'a maker who is no member of A — named by no one, though B holds them');
    const inB = await call(runsHandler, WHO.admin, 'GET', undefined, undefined, B);
    assert.ok(!inB.body.runs.some((r) => r.id.startsWith('run_itest_exprec_')), 'B lists none of A\'s runs');
});

// ── §0.338 the GDPR queue: the server sends the deadline, the audit row names the due day ──
test('§0.338 GDPR request: the create answers its deadline and no words; the audit row names the screen\'s day plus 30, in A only', async () => {
    const serverDay = new Date().toISOString().slice(0, 10);
    const screenDay = addDaysYmd(serverDay, -1);   // an evening west of UTC: the screen's day, one behind the server's
    const made = await call(dsrHandler, WHO.admin, 'POST', { id: 'dsr_itest_exprec_1', subject: 'a@itest-exprec.local', type: 'access', today: screenDay });
    assert.equal(made.status, 201);
    assert.ok(made.body.dsr.slaDeadline, 'the deadline as stored');
    assert.ok(!('slaLabel' in made.body.dsr), 'no words of the server\'s');
    const far = await call(dsrHandler, WHO.admin, 'POST', { id: 'dsr_itest_exprec_2', subject: 'b@itest-exprec.local', type: 'erasure', today: '2001-01-01' });
    assert.equal(far.status, 201);
    const trail = await db.select().from(auditLog).where(and(eq(auditLog.orgId, A), eq(auditLog.action, 'dsr.created')));
    const detail = Object.fromEntries(trail.map((r) => [r.entityId, r.detail]));
    assert.equal(detail.dsr_itest_exprec_1, `access · due ${addDaysYmd(screenDay, 30)}`, 'the screen\'s day + 30');
    assert.equal(detail.dsr_itest_exprec_2, `erasure · due ${addDaysYmd(serverDay, 30)}`, 'a day further than one from the server\'s: the server\'s');
    // The deadline is the audit row's day, stored as its noon in UTC: the create's answer and the GET's read back
    // through the driver both name it, and the screen's words count to it.
    assert.equal(dayInZone(made.body.dsr.slaDeadline, 'UTC'), addDaysYmd(screenDay, 30), 'the create\'s deadline is the audit row\'s day');
    assert.equal(dayInZone(far.body.dsr.slaDeadline, 'UTC'), addDaysYmd(serverDay, 30));
    const listed = await call(dsrHandler, WHO.admin, 'GET');
    assert.equal(listed.status, 200);
    const mine = listed.body.dsrQueue.filter((r) => r.id.startsWith('dsr_itest_exprec_'));
    assert.deepEqual(mine.map((r) => r.id).sort(), ['dsr_itest_exprec_1', 'dsr_itest_exprec_2']);
    assert.ok(mine.every((r) => r.slaDeadline && !('slaLabel' in r)));
    const one = mine.find((r) => r.id === 'dsr_itest_exprec_1');
    assert.equal(dayInZone(one.slaDeadline, 'UTC'), addDaysYmd(screenDay, 30), 'stored and read back as that day');
    assert.deepEqual(slaWordsOf(one.slaDeadline, screenDay), { text: '30 days remaining', overdue: false, due: addDaysYmd(screenDay, 30) },
        'the screen that sent its day reads 30 days');
    const inB = await call(dsrHandler, WHO.admin, 'GET', undefined, undefined, B);
    assert.ok(!inB.body.dsrQueue.some((r) => r.id.startsWith('dsr_itest_exprec_')), 'B lists none of A\'s requests');
    assert.equal((await db.select().from(auditLog).where(and(eq(auditLog.orgId, B), eq(auditLog.action, 'dsr.created')))).length, 0, 'nothing written in B');
});

test('§0.338 the Pipeline export record: an Admin or a Manager, never a Sales Rep', async () => {
    const before = (await rowsIn(A)).length;
    assert.equal((await record(WHO.rep, { kind: 'pipeline', format: 'CSV', rows: 3 })).status, 403);
    assert.equal((await rowsIn(A)).length, before, 'nothing written');
    assert.equal((await record(WHO.manager, { kind: 'pipeline', format: 'CSV', rows: 3 })).status, 201);
});
