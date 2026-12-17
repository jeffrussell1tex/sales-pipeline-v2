// tests/integration/saved-reports.itest.mjs
// Saved reports: sharing, scheduled delivery, "Send now" (state §0.135)
// against the real test database. Proves: a rep reads their own reports and
// the shared ones and nothing else; an Admin reads the org; org B reads nothing
// of org A; a share toggle is a PARTIAL PUT that keeps the definition; an
// Admin's PUT keeps the OWNER; a stranger's PUT is 403; a schedule is stored
// in its allowlisted shape with recipients limited to THIS org's roster; a
// builder-style save (config: null) keeps the schedule; Send now runs the
// report over the OWNER's read of the org and mails the chosen member — with
// org B's deals nowhere in it — and stamps the schedule; a schedule with no
// recipients is refused, not sent. Since §0.250: who made a report is the
// server's — a create stamps the caller's member name, a save keeps the stored
// one, the GET names the maker live by THIS org's roster, a taken id is a 409.
// Since §0.364: a scheduled run takes its slot in the row before anything is mailed, its stamps merged over the schedule
// as it stands; a save keeps the job's stamps as the row holds them when it is written.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            const userRole = event.headers?.['x-test-role'] || 'User';
            const userId = event.headers?.['x-test-user'] || 'clerk_' + orgId;
            return { userId, orgId, userRole, managedReps: [], error: null };
        },
        isAppRole:    (r) => ['Admin', 'Manager', 'User', 'ReadOnly', 'Technician'].includes(r),
        isAdmin:      (role) => role === 'Admin',
        canSeeAll:    (role) => role === 'Admin' || role === 'Manager',
        isReadOnly:   (role) => role === 'ReadOnly',
        isTechnician: (role) => role === 'Technician',
        requireRole: (auth, allowedRoles, headers) => (
            allowedRoles.includes(auth?.userRole) ? null
                : { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden: insufficient role' }) }
        ),
        requireWrite: (auth, event, headers) => {
            if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(event?.httpMethod)) return null;
            if (['ReadOnly', 'Technician'].includes(auth?.userRole)) return { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden: read-only access' }) };
            return null;
        },
    },
});

// The mailer is recorded, never called; Slack reads the org's settings (none
// seeded) and answers false on its own.
const mails = [];
let onMail = null;   // what happens while a mail is on its way
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: {
        sendEmail: async (opts) => { mails.push(opts); if (onMail) await onMail(); return { success: true, id: 'test' }; },
        emailTemplates: {
            reportDelivery: (d) => ({ subject: `REPORT ${d.name} ${d.period} ${d.count}`, html: `<div>${d.tableHtml}</div>` }),
        },
    },
});

const { handler } = await import('../../netlify/functions/saved-reports.mjs');
const { deliverReport, loadReportData } = await import('../../netlify/functions/report-deliveries.mjs');
const { db } = await import('../../db/index.js');
const { savedReports, users, opportunities, auditLog } = await import('../../db/schema.js');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { eq, and } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

const ORG_A = 'itest_sr_A', ORG_B = 'itest_sr_B';
const OWNER = 'clerk_itest_sr_owner', REP = 'clerk_itest_sr_rep', ADMIN = 'clerk_itest_sr_admin';
const OWNER_ROW = 'usr_itest_sr_owner', REP_ROW = 'usr_itest_sr_rep', ADMIN_ROW = 'usr_itest_sr_admin', B_ROW = 'usr_itest_sr_b';
const R_MINE = 'rpt_itest_sr_mine', R_SHARED = 'rpt_itest_sr_shared', R_REP = 'rpt_itest_sr_rep', R_B = 'rpt_itest_sr_b';

const call = (method, org, { body, params, role, user } = {}) => handler({
    httpMethod: method,
    queryStringParameters: params || {},
    headers: { 'x-test-org': org, 'x-test-user': user || OWNER, ...(role ? { 'x-test-role': role } : {}) },
    body: body ? JSON.stringify(body) : undefined,
});
const json = (r) => JSON.parse(r.body || '{}');

const cleanup = async () => {
    for (const o of [ORG_A, ORG_B]) {
        await db.delete(savedReports).where(eq(savedReports.orgId, o));
        await db.delete(auditLog).where(eq(auditLog.orgId, o));   // these tests' ids repeat: a last run's rows would be counted again
        await db.delete(opportunities).where(eq(opportunities.orgId, o));
        await db.delete(users).where(eq(users.orgId, o));
    }
};

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(users).values([
        { id: OWNER_ROW, orgId: ORG_A, clerkUserId: OWNER, name: 'Owner Person', email: 'owner@itest.local', role: 'User', active: true, profile: { userType: 'User' } },
        { id: REP_ROW,   orgId: ORG_A, clerkUserId: REP,   name: 'Rep Person',   email: 'rep@itest.local',   role: 'User', active: true, profile: { userType: 'User' } },
        { id: ADMIN_ROW, orgId: ORG_A, clerkUserId: ADMIN, name: 'Admin Person', email: 'admin@itest.local', role: 'Admin', active: true, profile: { userType: 'Admin' } },
        { id: B_ROW,     orgId: ORG_B, clerkUserId: 'clerk_itest_sr_b', name: 'B Person', email: 'b@itest.local', role: 'Admin', active: true, profile: { userType: 'Admin' } },
    ]);
    await db.insert(opportunities).values([
        { id: 'opp_itest_sr_1', opportunityName: 'Owner deal 1', pipelineId: 'default', stage: 'Proposal',  salesRep: 'Owner Person', arr: '40000', ownerId: OWNER_ROW, orgId: ORG_A },
        { id: 'opp_itest_sr_2', opportunityName: 'Owner deal 2', pipelineId: 'default', stage: 'Discovery', salesRep: 'Owner Person', arr: '10000', ownerId: OWNER_ROW, orgId: ORG_A },
        { id: 'opp_itest_sr_3', opportunityName: 'Rep deal',     pipelineId: 'default', stage: 'Proposal',  salesRep: 'Rep Person',   arr: '99000', ownerId: REP_ROW,   orgId: ORG_A },
        { id: 'opp_itest_sr_b', opportunityName: 'B deal',       pipelineId: 'default', stage: 'Proposal',  salesRep: 'Org B Rep',    arr: '77000', ownerId: B_ROW,     orgId: ORG_B },
    ]);
    await db.insert(savedReports).values([
        { id: R_MINE,   orgId: ORG_A, ownerId: OWNER, ownerName: 'Owner Person', name: 'Mine',      source: 'Opportunities', dims: [{ id: 'owner' }], metrics: [{ id: 'revenue' }, { id: 'deals' }], chartType: 'bar', filters: { period: 'all' }, config: null, isShared: false },
        { id: R_SHARED, orgId: ORG_A, ownerId: OWNER, ownerName: 'Owner Person', name: 'Shared',    source: 'Opportunities', dims: [{ id: 'stage' }], metrics: [{ id: 'deals' }], chartType: 'table', filters: { period: 'all' }, config: { note: 'kept' }, isShared: true },
        { id: R_REP,    orgId: ORG_A, ownerId: REP,   ownerName: 'Rep Person',   name: 'Rep only',  source: 'Opportunities', dims: [{ id: 'owner' }], metrics: [{ id: 'revenue' }], chartType: 'bar', filters: { period: 'all' }, config: null, isShared: false },
        { id: R_B,      orgId: ORG_B, ownerId: 'clerk_itest_sr_b', ownerName: 'B Person', name: 'B report', source: 'Opportunities', dims: [], metrics: [], chartType: 'bar', filters: null, config: null, isShared: true },
    ]);
    invalidateRoster();
});
after(async () => { await cleanup(); });

test('GET: a rep reads their own and the shared; an Admin reads the org; org B reads nothing of A', async () => {
    const rep = json(await call('GET', ORG_A, { user: REP })).reports.map(r => r.id).sort();
    assert.deepEqual(rep, [R_REP, R_SHARED].sort(), 'own + shared — never another member’s unshared report');
    const owner = json(await call('GET', ORG_A, { user: OWNER })).reports.map(r => r.id).sort();
    assert.deepEqual(owner, [R_MINE, R_SHARED].sort());
    const admin = json(await call('GET', ORG_A, { user: ADMIN, role: 'Admin' })).reports.map(r => r.id).sort();
    assert.deepEqual(admin, [R_MINE, R_REP, R_SHARED].sort(), 'an Admin reads the whole org');
    const b = json(await call('GET', ORG_B, { user: 'clerk_itest_sr_b', role: 'Admin' })).reports.map(r => r.id);
    assert.deepEqual(b, [R_B], 'org B: its own row only');
});

test('PUT is a partial merge: a share toggle keeps the definition; an Admin’s PUT keeps the owner; a stranger is 403; an unknown id is 404', async () => {
    const shared = await call('PUT', ORG_A, { user: OWNER, body: { id: R_MINE, isShared: true } });
    assert.equal(shared.statusCode, 200);
    const row = json(shared).report;
    assert.equal(row.isShared, true);
    assert.deepEqual(row.dims, [{ id: 'owner' }], 'the definition survived a two-key body');
    assert.deepEqual(row.metrics, [{ id: 'revenue' }, { id: 'deals' }]);
    assert.equal(row.ownerId, OWNER);
    // the rep can now read it
    const rep = json(await call('GET', ORG_A, { user: REP })).reports.map(r => r.id);
    assert.ok(rep.includes(R_MINE), 'shared: visible to the rep now');
    // an Admin renames it — the owner stays
    const renamed = json(await call('PUT', ORG_A, { user: ADMIN, role: 'Admin', body: { id: R_MINE, name: 'Mine, renamed' } })).report;
    assert.equal(renamed.name, 'Mine, renamed');
    assert.equal(renamed.ownerId, OWNER, 'REGRESSION: the old PUT re-stamped ownerId with the caller');
    assert.equal(renamed.isShared, true, 'the share survived the rename');
    // a stranger may not
    assert.equal((await call('PUT', ORG_A, { user: REP, body: { id: R_MINE, name: 'stolen' } })).statusCode, 403);
    assert.equal((await call('PUT', ORG_A, { user: OWNER, body: { id: 'rpt_itest_sr_nope', name: 'x' } })).statusCode, 404);
    // unshare again for the tests below
    assert.equal(json(await call('PUT', ORG_A, { user: OWNER, body: { id: R_MINE, isShared: false } })).report.isShared, false);
    // org B cannot touch A's row by id
    assert.equal((await call('PUT', ORG_B, { user: 'clerk_itest_sr_b', role: 'Admin', body: { id: R_MINE, name: 'from B' } })).statusCode, 404);
});

test('a schedule is stored in its allowlisted shape; recipients outside this org’s roster are dropped; a builder-style save keeps it', async () => {
    const r = await call('PUT', ORG_A, { user: OWNER, body: { id: R_MINE, delivery: { enabled: true, cadence: 'weekly', hour: 8, weekday: 1, timezone: 'America/Chicago', emailTo: [REP_ROW, B_ROW, 'usr_nobody'], slack: false, orgId: ORG_B, lastDeliveredAt: '2020-01-01T00:00:00.000Z' } } });
    assert.equal(r.statusCode, 200);
    const d = json(r).report.config.delivery;
    assert.deepEqual(d, { enabled: true, cadence: 'weekly', hour: 8, minute: 0, weekday: 1, dayOfMonth: 1, timezone: 'America/Chicago', emailTo: [REP_ROW], slack: false, lastRunAt: null, lastDeliveredAt: null, lastSentAt: null, lastError: null },
        'the allowlisted shape (the minute since §0.140, :00 when a body has none); org B’s member and a stranger dropped; a client cannot write the job’s stamp');
    // the builder saves the report in place with config: null — the schedule stays
    const saved = json(await call('PUT', ORG_A, { user: OWNER, body: { id: R_MINE, name: 'Mine', source: 'Opportunities', dims: [{ id: 'owner' }], metrics: [{ id: 'revenue' }, { id: 'deals' }], chartType: 'bar', description: null, config: null, filters: { period: 'all' } } })).report;
    assert.equal(saved.config?.delivery?.enabled, true, 'REGRESSION: a builder save must not wipe the schedule');
    assert.deepEqual(saved.config.delivery.emailTo, [REP_ROW]);
    // and a config with its own keys merges beside it
    const merged = json(await call('PUT', ORG_A, { user: OWNER, body: { id: R_SHARED, config: { extra: 1 } } })).report;
    assert.deepEqual(merged.config, { note: 'kept', extra: 1 });
});

test('Send now runs the report over the OWNER’s read and mails the chosen member — org B’s deal nowhere — and stamps the schedule', async () => {
    mails.length = 0;
    const r = await call('POST', ORG_A, { user: OWNER, params: { action: 'deliver', id: R_MINE }, body: {} });
    assert.equal(r.statusCode, 200, r.body);
    const out = json(r);
    assert.deepEqual(out.sent, { email: ['Rep Person'], slack: false });   // by member name since §0.298 - reversed by design; the mail itself goes to the address
    assert.deepEqual(out.errors, []);
    assert.equal(out.rows, 2, 'the owner is a User: their own two deals, not the rep’s and not org B’s');
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, 'rep@itest.local');
    assert.match(mails[0].subject, /^REPORT Mine All time 2$/);
    assert.ok(mails[0].html.includes('Owner Person') && mails[0].html.includes('$50K'), 'the owner’s deals, summed');
    assert.ok(!mails[0].html.includes('Org B Rep') && !mails[0].html.includes('Rep Person'), 'nothing of org B, nothing of another rep');
    // A Send now stamps lastSentAt and NOT lastDeliveredAt — the scheduled send's dedup key
    // (15 Sep, prod: an 11:29 Send now made the 12:00 daily "already delivered this window").
    assert.ok(out.delivery.lastSentAt, 'stamped as a send');
    assert.equal(out.delivery.lastDeliveredAt, null, 'a Send now is not the scheduled delivery');
    assert.equal(out.delivery.lastError, null);
    const [row] = await db.select().from(savedReports).where(eq(savedReports.id, R_MINE));
    assert.equal(row.config.delivery.lastSentAt, out.delivery.lastSentAt, 'the stamp is on the row');
    assert.equal(row.config.delivery.lastDeliveredAt, null);
    // an Admin owner would see the whole org: the Admin's own report, sent now
    await db.insert(savedReports).values([{ id: 'rpt_itest_sr_admin', orgId: ORG_A, ownerId: ADMIN, ownerName: 'Admin Person', name: 'Org view', source: 'Opportunities', dims: [{ id: 'owner' }], metrics: [{ id: 'deals' }], chartType: 'table', filters: { period: 'all' }, config: { delivery: { enabled: true, cadence: 'daily', hour: 8, timezone: 'UTC', emailTo: [ADMIN_ROW], slack: false } }, isShared: false }]);
    mails.length = 0;
    const a = json(await call('POST', ORG_A, { user: ADMIN, role: 'Admin', params: { action: 'deliver', id: 'rpt_itest_sr_admin' }, body: {} }));
    assert.equal(a.rows, 3, 'an Admin’s report runs over the org’s three deals');
    assert.ok(mails[0].html.includes('Rep Person') && !mails[0].html.includes('Org B Rep'), 'the org, and only the org');
});

test('Send now is refused with no recipients, for a stranger, and for org B', async () => {
    await call('PUT', ORG_A, { user: REP, body: { id: R_REP, delivery: { enabled: true, cadence: 'daily', hour: 8, timezone: 'UTC', emailTo: [], slack: false } } });
    mails.length = 0;
    const none = await call('POST', ORG_A, { user: REP, params: { action: 'deliver', id: R_REP }, body: {} });
    assert.equal(none.statusCode, 400);
    assert.match(json(none).errors[0], /no recipients/);
    assert.equal(mails.length, 0, 'nothing sent');
    assert.equal((await call('POST', ORG_A, { user: OWNER, params: { action: 'deliver', id: R_REP }, body: {} })).statusCode, 403, 'not the owner, not an Admin');
    assert.equal((await call('POST', ORG_B, { user: 'clerk_itest_sr_b', role: 'Admin', params: { action: 'deliver', id: R_MINE }, body: {} })).statusCode, 404, 'org B cannot deliver A’s report');
    assert.equal((await call('POST', ORG_A, { user: OWNER, params: { action: 'deliver' }, body: {} })).statusCode, 400, 'id required');
});

test('DELETE: a stranger is 403, org B is a no-op, the owner deletes', async () => {
    assert.equal((await call('DELETE', ORG_A, { user: REP, body: { id: R_MINE } })).statusCode, 403);
    assert.equal((await call('DELETE', ORG_B, { user: 'clerk_itest_sr_b', role: 'Admin', body: { id: R_MINE } })).statusCode, 200);
    assert.equal((await db.select().from(savedReports).where(eq(savedReports.id, R_MINE))).length, 1, 'org B’s delete touched nothing');
    assert.equal((await call('DELETE', ORG_A, { user: OWNER, body: { id: R_MINE } })).statusCode, 200);
    assert.equal((await db.select().from(savedReports).where(eq(savedReports.id, R_MINE))).length, 0);
});

// ── Who made a report is the server's (state §0.250, guide §18b125 rule 2; Jeff, 14 Nov: "Start the maker items") ──
test('§0.250: a create stamps the caller\'s member name (a forged maker ignored; none for a caller with no roster row); a save keeps the stored maker; the GET names the maker live, by THIS org\'s roster; a taken id is a 409 that writes nothing', async () => {
    const R_NULL = 'rpt_itest_sr_nullname', R_NEW = 'rpt_itest_sr_new', R_NOBODY = 'rpt_itest_sr_nobody';
    await db.insert(savedReports).values([{ id: R_NULL, orgId: ORG_A, ownerId: OWNER, ownerName: null, name: 'No name stored', source: 'Opportunities', dims: [], metrics: [], chartType: 'table', filters: null, config: null, isShared: true }]);
    // The same Clerk id is a member of org B under another name: org A's answers never carry it.
    await db.insert(users).values([{ id: 'usr_itest_sr_owner_b', orgId: ORG_B, clerkUserId: OWNER, name: 'Owner In B', email: 'owner-b@itest.local', role: 'User', active: true, profile: { userType: 'User' } }]);
    invalidateRoster();
    const stored = async (id) => (await db.select().from(savedReports).where(eq(savedReports.id, id)))[0];

    // A create naming a maker: the caller's member name and Clerk id are stored — never the body's.
    const made = await call('POST', ORG_A, { user: REP, body: { id: R_NEW, name: 'Made by the rep', source: 'Opportunities', dims: [], metrics: [], chartType: 'bar', ownerName: 'Mallory', ownerId: 'clerk_mallory' } });
    assert.equal(made.statusCode, 201, made.body);
    assert.deepEqual([json(made).report.ownerId, json(made).report.ownerName], [REP, 'Rep Person'], 'the answer names the caller');
    const madeRow = await stored(R_NEW);
    assert.deepEqual([madeRow.ownerId, madeRow.ownerName], [REP, 'Rep Person'], 'REGRESSION (§0.250): the create stored the body\'s maker');
    // A caller with no roster row in this org: none stored, never the body's.
    const nobody = await call('POST', ORG_A, { user: 'clerk_itest_sr_nobody', body: { id: R_NOBODY, name: 'Made by nobody', ownerName: 'Mallory' } });
    assert.equal(nobody.statusCode, 201, nobody.body);
    assert.equal((await stored(R_NOBODY)).ownerName, null, 'REGRESSION (§0.250): a roster-less caller\'s create stored the body\'s maker');
    assert.equal(json(nobody).report.ownerName, null);

    // The stamp is read in THIS org (the review's two-org gap): the answers pass through makersNamed, which would mask a
    // wrong stored name, so the STORED row is read. Nothing of either create lands in org B.
    const R_TWO_ORG = 'rpt_itest_sr_twoorg', R_B_ONLY = 'rpt_itest_sr_bonly';
    const bRowsBefore = (await db.select().from(savedReports).where(eq(savedReports.orgId, ORG_B))).map(r => r.id).sort();
    const bAuditsBefore = (await db.select().from(auditLog).where(eq(auditLog.orgId, ORG_B))).length;
    // A member of both orgs ('Owner Person' here, 'Owner In B' there) creates in org A naming a maker: org A's name stored.
    const twoOrg = await call('POST', ORG_A, { user: OWNER, body: { id: R_TWO_ORG, name: 'Made by a member of two orgs', ownerName: 'Owner In B' } });
    assert.equal(twoOrg.statusCode, 201, twoOrg.body);
    const twoOrgRow = await stored(R_TWO_ORG);
    assert.equal(twoOrgRow.orgId, ORG_A);
    assert.deepEqual([twoOrgRow.ownerId, twoOrgRow.ownerName], [OWNER, 'Owner Person'], 'REGRESSION (§0.250): a two-org member\'s create stored another org\'s name or the body\'s');
    assert.ok(!twoOrg.body.includes('Owner In B'), 'org B\'s name never in org A\'s answer');
    // A Clerk id with a row in org B only creates in org A: none stored — never their org-B name, never the body's.
    const bOnly = await call('POST', ORG_A, { user: 'clerk_itest_sr_b', body: { id: R_B_ONLY, name: 'Made by org B\'s member', ownerName: 'Mallory' } });
    assert.equal(bOnly.statusCode, 201, bOnly.body);
    const bOnlyRow = await stored(R_B_ONLY);
    assert.equal(bOnlyRow.orgId, ORG_A);
    assert.equal(bOnlyRow.ownerName, null, 'REGRESSION (§0.250): org B\'s member name stored for a create in org A');
    assert.equal(json(bOnly).report.ownerName, null);
    assert.ok(!bOnly.body.includes('B Person') && !bOnly.body.includes('Mallory'), 'neither org B\'s name nor the body\'s in the answer');
    assert.deepEqual((await db.select().from(savedReports).where(eq(savedReports.orgId, ORG_B))).map(r => r.id).sort(), bRowsBefore, 'nothing written in org B');
    assert.equal((await db.select().from(auditLog).where(eq(auditLog.orgId, ORG_B))).length, bAuditsBefore, 'no audit row in org B');

    // A save naming a maker keeps the stored one — a stored none stays none (an Admin's save never stamps the Admin).
    const adminSave = await call('PUT', ORG_A, { user: ADMIN, role: 'Admin', body: { id: R_NULL, name: 'No name stored, saved', ownerName: 'Admin Person' } });
    assert.equal(adminSave.statusCode, 200, adminSave.body);
    assert.equal((await stored(R_NULL)).ownerName, null, 'REGRESSION (§0.250): a save over a stored none took the body\'s maker');
    assert.equal(json(adminSave).report.ownerName, 'Owner Person', 'the answer names the maker by their owner id, live — not the Admin');
    const ownerSave = await call('PUT', ORG_A, { user: OWNER, body: { id: R_SHARED, ownerName: 'Mallory' } });
    assert.equal(ownerSave.statusCode, 200, ownerSave.body);
    assert.equal((await stored(R_SHARED)).ownerName, 'Owner Person', 'REGRESSION (§0.250): a save wrote the body\'s maker');

    // The GET names a renamed member by their live name, and a report stored with none by its owner's name; nothing written.
    await db.update(users).set({ name: 'Owner Renamed' }).where(eq(users.id, OWNER_ROW));
    try {
        const repView = json(await call('GET', ORG_A, { user: REP })).reports;
        const nameOf = (id) => repView.find(r => r.id === id)?.ownerName;
        assert.equal(nameOf(R_SHARED), 'Owner Renamed', 'REGRESSION (§0.250): the GET answered the stored snapshot over the live name');
        assert.equal(nameOf(R_NULL), 'Owner Renamed', 'a report stored with no maker names its owner');
        assert.equal(nameOf(R_NEW), 'Rep Person');
        assert.equal((await stored(R_SHARED)).ownerName, 'Owner Person', 'read-only: the stored name is untouched');
        assert.equal((await stored(R_NULL)).ownerName, null);
        // The Admin's whole-org read: a maker with no row here keeps the stored name (none); org B's member name never appears.
        const adminBody = (await call('GET', ORG_A, { user: ADMIN, role: 'Admin' })).body;
        assert.equal(JSON.parse(adminBody).reports.find(r => r.id === R_NOBODY)?.ownerName, null);
        assert.ok(!adminBody.includes('Owner In B') && !adminBody.includes('B Person'), 'REGRESSION: another org\'s member named in this org\'s answer');
        const bBody = (await call('GET', ORG_B, { user: 'clerk_itest_sr_b', role: 'Admin' })).body;
        assert.deepEqual(JSON.parse(bBody).reports.map(r => [r.id, r.ownerName]), [[R_B, 'B Person']]);
        assert.ok(!bBody.includes('Owner Renamed') && !bBody.includes('Rep Person'), 'org A\'s members never in org B\'s answer');
    } finally {
        await db.update(users).set({ name: 'Owner Person' }).where(eq(users.id, OWNER_ROW));
    }

    // A taken id — another org's, or this org's — is a 409 that writes nothing and audits nothing.
    const auditsOf = async () => (await db.select().from(auditLog).where(and(eq(auditLog.orgId, ORG_A), eq(auditLog.action, 'saved_report.created')))).length;
    const auditsBefore = await auditsOf();
    const beforeB = await stored(R_B);
    const taken = await call('POST', ORG_A, { user: ADMIN, role: 'Admin', body: { id: R_B, name: 'Taking B', ownerName: 'Mallory' } });
    assert.equal(taken.statusCode, 409, 'REGRESSION (§0.250): a primary-key 500 for an id another org holds');
    assert.deepEqual(json(taken), { error: 'That report id is already in use.' });
    assert.deepEqual(await stored(R_B), beforeB, 'org B\'s row unchanged');
    const ownTaken = await call('POST', ORG_A, { user: REP, body: { id: R_NEW, name: 'Again' } });
    assert.equal(ownTaken.statusCode, 409);
    assert.equal((await stored(R_NEW)).name, 'Made by the rep', 'this org\'s row unchanged');
    assert.equal(await auditsOf(), auditsBefore, 'no audit row for a create that wrote nothing');
});

// ── The slot and the stamps, in the row (state §0.364, guide §18b138 rule 4) ─────────────────────────────────────────
const NOW = new Date('2026-12-16T14:02:00.000Z'), ISO = NOW.toISOString();
const DAILY = { enabled: true, cadence: 'daily', hour: 14, minute: 0, weekday: 1, dayOfMonth: 1, timezone: 'UTC', emailTo: [REP_ROW], slack: false, lastRunAt: null, lastDeliveredAt: null, lastSentAt: null, lastError: null };
let made = 0;
const scheduledReport = async (delivery = {}, { orgId = ORG_A, ownerId = OWNER } = {}) => {
    const id = `rpt_itest_sr_slot_${++made}`;
    const [row] = await db.insert(savedReports).values({ id, orgId, ownerId, ownerName: null, name: `Slot ${made}`, source: 'Opportunities', dims: [{ id: 'owner' }], metrics: [{ id: 'deals' }], chartType: 'table', filters: { period: 'all' }, config: { note: 'kept', delivery: { ...DAILY, ...delivery } }, isShared: false }).returning();
    return row;
};
const configOf = async (id) => (await db.select().from(savedReports).where(eq(savedReports.id, id)))[0].config;
// Runs `doing` between a save's read of the report and its write: the next update of the table waits for it.
const beforeItsWrite = async (doing, run) => {
    const real = db.update;
    db.update = function (table) {
        db.update = real;
        const set = real.call(db, table);
        return { set: (v) => { const where = set.set(v); return { where: (w) => ({ returning: async (f) => { await doing(); return f ? where.where(w).returning(f) : where.where(w).returning(); } }) }; } };
    };
    try { return await run(); } finally { db.update = real; }
};

test('§0.364 two runs at once over one report: one takes the slot and mails, the other sends nothing; org B\'s report of the same schedule is untouched', async () => {
    const row = await scheduledReport(), theirs = await scheduledReport({}, { orgId: ORG_B, ownerId: 'clerk_itest_sr_b' });
    mails.length = 0;
    const runs = await Promise.all([deliverReport(row, { now: NOW }), deliverReport(row, { now: NOW })]);
    assert.deepEqual([runs.filter(r => r.ok).length, runs.filter(r => r.taken).length, mails.length], [1, 1, 1], JSON.stringify(runs));
    const after = await configOf(row.id);
    assert.deepEqual(after, { note: 'kept', delivery: { ...DAILY, lastRunAt: ISO, lastDeliveredAt: ISO, lastSentAt: ISO } });
    assert.deepEqual(await configOf(theirs.id), theirs.config, 'org B\'s row as it was');
    // The same row handed in under org B's id takes nothing.
    assert.equal((await deliverReport({ ...theirs, orgId: ORG_A, ownerId: OWNER }, { now: NOW })).taken, true);
    assert.deepEqual(await configOf(theirs.id), theirs.config, 'REGRESSION: a slot taken across orgs');
});

test('§0.364 a schedule changed after the run read it is not sent on; one changed or removed while its mail is out keeps the change, the rest of the config whole', async () => {
    const moved = await scheduledReport();
    assert.equal((await call('PUT', ORG_A, { user: OWNER, body: { id: moved.id, delivery: { ...DAILY, hour: 20 } } })).statusCode, 200);
    mails.length = 0;
    const r = await deliverReport(moved, { now: NOW });
    assert.deepEqual([r.taken, mails.length, (await configOf(moved.id)).delivery.hour], [true, 0, 20]);
    try {
        const changed = await scheduledReport();
        onMail = async () => { onMail = null; assert.equal((await call('PUT', ORG_A, { user: OWNER, body: { id: changed.id, delivery: { ...DAILY, hour: 9 } } })).statusCode, 200); };
        assert.equal((await deliverReport(changed, { now: NOW })).ok, true);
        const d = (await configOf(changed.id)).delivery;
        assert.deepEqual([d.hour, d.lastRunAt, d.lastSentAt, d.lastError], [9, ISO, ISO, null], 'REGRESSION: the stamp put the schedule back as the run read it');
        const removed = await scheduledReport();
        onMail = async () => { onMail = null; assert.equal((await call('PUT', ORG_A, { user: OWNER, body: { id: removed.id, delivery: null } })).statusCode, 200); };
        assert.equal((await deliverReport(removed, { now: NOW })).ok, true);
        assert.deepEqual(await configOf(removed.id), { note: 'kept' }, 'REGRESSION: a stamp over a schedule removed emptied the config');
    } finally { onMail = null; }
});

test('§0.364 a save that read the report before the job took its slot, or before it stamped it, puts back neither', async () => {
    const row = await scheduledReport();
    mails.length = 0;
    const saved = await beforeItsWrite(async () => { assert.equal((await deliverReport(row, { now: NOW })).ok, true); }, () => call('PUT', ORG_A, { user: OWNER, body: { id: row.id, name: 'Renamed' } }));
    assert.equal(saved.statusCode, 200, saved.body);
    const after = await configOf(row.id);
    assert.deepEqual([after.note, after.delivery.lastRunAt, after.delivery.lastDeliveredAt, after.delivery.lastSentAt, after.delivery.lastError], ['kept', ISO, ISO, ISO, null], 'REGRESSION: the slot given back, so the report went twice');
    assert.equal(mails.length, 1);
    // Read while the run was out ("did not finish"), written once it had finished.
    const out = await scheduledReport({ lastRunAt: ISO, lastError: 'The last run did not finish — some of it may have been sent.' });
    const late = await beforeItsWrite(
        () => db.update(savedReports).set({ config: { ...out.config, delivery: { ...out.config.delivery, lastSentAt: ISO, lastError: null } } }).where(eq(savedReports.id, out.id)),
        () => call('PUT', ORG_A, { user: OWNER, body: { id: out.id, isShared: true } }));
    assert.equal(late.statusCode, 200, late.body);
    const d = (await configOf(out.id)).delivery;
    assert.deepEqual([d.lastError, d.lastSentAt], [null, ISO], 'REGRESSION: a report that went says it did not finish');
    // Words stored before §0.298 with an address in them are answered without it by any save, and stored without it by one of the schedule.
    const old = await scheduledReport({ lastError: 'email to rep@itest.local: refused' });
    const renamed = await call('PUT', ORG_A, { user: OWNER, body: { id: old.id, name: 'Renamed' } });
    assert.ok(json(renamed).report.config.delivery.lastError && !renamed.body.includes('@'), renamed.body);
    await call('PUT', ORG_A, { user: OWNER, body: { id: old.id, delivery: { ...DAILY, hour: 9 } } });
    const words = (await configOf(old.id)).delivery.lastError;
    assert.ok(typeof words === 'string' && !words.includes('@'), words);
});

test('§0.364 a rename, a share or a config save that read the report before its schedule was taken off, turned off or moved leaves it so; a row with no config, or no schedule in it, saves rightly', async () => {
    const put = (id, body) => call('PUT', ORG_A, { user: OWNER, body: { id, ...body } });
    const SAVES = [[{ name: 'Renamed' }, {}], [{ isShared: true }, {}], [{ config: null }, {}], [{ config: { extra: 1, delivery: DAILY } }, { extra: 1 }]];
    for (const [save, keys] of SAVES) for (const delivery of [null, { ...DAILY, enabled: false }, { ...DAILY, hour: 20 }]) {
        const row = await scheduledReport({ lastRunAt: ISO, lastSentAt: ISO });
        const late = await beforeItsWrite(async () => { assert.equal((await put(row.id, { delivery })).statusCode, 200); }, () => put(row.id, save));
        assert.equal(late.statusCode, 200, late.body);
        const want = { note: 'kept', ...keys, ...(delivery ? { delivery: { ...delivery, lastRunAt: ISO, lastSentAt: ISO } } : {}) };
        assert.deepEqual([await configOf(row.id), json(late).report.config], [want, want], `REGRESSION: ${JSON.stringify(save)} put the schedule back`);
    }
    // No config at all, and one that holds no schedule: the keys a save names are stored, a schedule set on it too.
    for (const [config, rest] of [[null, {}], [{ note: 'kept' }, { note: 'kept' }]]) {
        const { id } = await scheduledReport();
        await db.update(savedReports).set({ config }).where(eq(savedReports.id, id));
        const after = async (body) => { const r = await put(id, body); assert.equal(r.statusCode, 200, r.body); return configOf(id); };
        assert.deepEqual(await after({ name: 'Renamed' }), config);
        assert.deepEqual(await after({ config: { extra: 1 } }), { ...rest, extra: 1 });
        assert.deepEqual(await after({ delivery: DAILY }), { ...rest, extra: 1, delivery: DAILY });
        assert.deepEqual(await after({ config: { extra: 2 } }), { ...rest, extra: 2, delivery: DAILY });
    }
});

test('§0.364 a scheduled run over a report nobody can have: said on its schedule and in the log, once a slot; a template\'s schedule is refused', async () => {
    const gone = await scheduledReport({}, { ownerId: 'clerk_itest_sr_gone' });
    mails.length = 0;
    const r = await deliverReport(gone, { now: NOW });
    assert.deepEqual([r.ok, !!r.taken, mails.length], [false, false, 0]);
    const d = (await configOf(gone.id)).delivery;
    assert.deepEqual([d.lastRunAt, d.lastSentAt, d.lastError], [ISO, null, r.errors[0]]);
    const logged = await db.select().from(auditLog).where(and(eq(auditLog.orgId, ORG_A), eq(auditLog.entityId, gone.id)));
    assert.deepEqual(logged.map(l => l.action), ['report_delivery.failed']);
    const refused = await call('POST', ORG_A, { user: OWNER, body: { id: 'rpt_itest_sr_template', name: 'T', config: { templateId: 't3' }, delivery: DAILY } });
    assert.deepEqual([refused.statusCode, json(refused).field], [400, 'delivery']);
    assert.equal((await db.select().from(savedReports).where(eq(savedReports.id, 'rpt_itest_sr_template'))).length, 0, 'nothing written');
});

test('§0.364 a Manager\'s report holds their team and themselves; an unassigned deal is a rep\'s only where the Admin\'s switch says, and no one else\'s org is read', async () => {
    const member = (id, role, team) => ({ id, orgId: ORG_A, clerkUserId: 'clerk_' + id, name: id, email: `${id}@itest.local`, role, active: true, team: 'West', profile: { userType: role, teamId: team } });
    await db.insert(users).values([member('usr_itest_sr_mgr', 'Manager', 't_w'), member('usr_itest_sr_west', 'User', 't_w')]);
    await db.insert(opportunities).values([
        { id: 'opp_itest_sr_west', opportunityName: 'West deal', pipelineId: 'default', stage: 'Proposal', salesRep: 'Old Name', arr: '5', ownerId: 'usr_itest_sr_west', orgId: ORG_A },
        { id: 'opp_itest_sr_none', opportunityName: 'Nobody\'s', pipelineId: 'default', stage: 'Proposal', salesRep: 'usr_itest_sr_mgr', arr: '7', ownerId: null, orgId: ORG_A },
    ]);
    const [mgr] = await db.select().from(users).where(eq(users.id, 'usr_itest_sr_mgr'));
    const [rep] = await db.select().from(users).where(eq(users.id, 'usr_itest_sr_west'));
    const managers = await loadReportData(ORG_A, mgr), reps = await loadReportData(ORG_A, rep);
    assert.deepEqual(managers.opportunities.map(o => o.id), ['opp_itest_sr_west'], 'REGRESSION: the whole org in a Manager\'s email');
    assert.deepEqual([reps.opportunities.map(o => o.id), reps.linkDeals.map(o => o.id)], [['opp_itest_sr_west'], ['opp_itest_sr_west']], 'the switch is off: the unassigned deal is not theirs to see');
    for (const data of [managers, reps]) assert.ok([...data.linkDeals, ...data.accounts, ...data.leads, ...data.activities].every(x => x.orgId === ORG_A));
});
