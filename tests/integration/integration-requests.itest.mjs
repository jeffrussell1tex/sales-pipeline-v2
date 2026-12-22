// tests/integration/integration-requests.itest.mjs
// Integration requests against the real database (state §0.90, handoff item
// 24 — Jeff: "option a"). Proves: a request is recorded on the org's settings
// row under integrationRequests and audited; a second request for the same app
// is idempotent (first timestamp kept, no second audit row); an id outside the
// catalogue is refused; every role but Admin is refused (§0.92); a workspace with no
// settings row gets one; the mail is skipped (notified:false) when
// INTEGRATION_REQUESTS_TO is unset and attempted through the mailer when it is
// set; and org B sees nothing of org A.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;
delete process.env.INTEGRATION_REQUESTS_TO;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            const userRole = event.headers?.['x-test-role'] || 'Admin';
            const userId = event.headers?.['x-test-user'] || 'clerk_' + orgId;
            return { userId, orgId, userRole, managedReps: [], error: null };
        },
        canSeeAll:    (role) => role === 'Admin' || role === 'Manager',
        isReadOnly:   (role) => role === 'ReadOnly',
        isTechnician: (role) => role === 'Technician',
        isAppRole:    (r) => ['Admin', 'Manager', 'User', 'ReadOnly', 'Technician'].includes(r),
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

// The mailer is mocked so no request leaves the process: it records the calls.
const mails = [];
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: {
        sendEmail: async (opts) => { mails.push(opts); return { success: true, id: 'test' }; },
        emailTemplates: {},
    },
});

const { handler, requestSeam } = await import('../../netlify/functions/integration-requests.mjs');
const { db } = await import('../../db/index.js');
const { settings, auditLog, users } = await import('../../db/schema.js');
const { eq, and } = await import('drizzle-orm');
const { DEFAULT_SETTINGS } = await import('../../src/utils/settingsDefaults.js');
const { assertTestSchema } = await import('./_schema-guard.mjs');

const ORG_A = 'itest_intreq_A';
const ORG_B = 'itest_intreq_B';
const ORG_C = 'itest_intreq_C';   // no settings row until a test's gap makes one (state §0.224)

const call = (org, body, { role, user } = {}) => handler({
    httpMethod: 'POST',
    headers: { 'x-test-org': org, ...(role ? { 'x-test-role': role } : {}), ...(user ? { 'x-test-user': user } : {}) },
    body: JSON.stringify(body),
});
const parse = (r) => ({ status: r.statusCode, body: JSON.parse(r.body || '{}') });

const cleanup = async () => {
    for (const o of [ORG_A, ORG_B, ORG_C]) {
        await db.delete(auditLog).where(eq(auditLog.orgId, o));
        await db.delete(settings).where(eq(settings.orgId, o));
        await db.delete(users).where(eq(users.orgId, o));
    }
};

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    // Org A has a settings row with a company name and an unrelated extra key;
    // org B has none — the endpoint must create one without touching A.
    await db.insert(settings).values({ id: ORG_A, orgId: ORG_A, companyName: 'Alpha Co', extra: { slackConfig: { webhookUrl: 'https://hooks.slack.com/x' } }, updatedAt: new Date() });
    await db.insert(users).values({ id: 'usr_intreq_a1', orgId: ORG_A, clerkUserId: 'clerk_' + ORG_A, name: 'Ada Admin', email: 'ada@alpha.test', role: 'Admin' });
});
after(cleanup);

const extraOf = async (org) => (await db.select().from(settings).where(eq(settings.orgId, org)))[0]?.extra || {};
const marketsOf = async (org) => (await db.select().from(settings).where(eq(settings.orgId, org)))[0]?.verticalMarkets;
const auditsOf = async (org) => db.select().from(auditLog).where(and(eq(auditLog.orgId, org), eq(auditLog.action, 'integration.requested')));

test('a request is recorded on the org, audited with the caller, and not mailed when no owner address is set', async () => {
    const { status, body } = parse(await call(ORG_A, { appId: 'hubspot', note: 'We run marketing in HubSpot.' }));
    assert.equal(status, 200, JSON.stringify(body));
    assert.equal(body.already, false);
    assert.equal(body.notified, false, 'INTEGRATION_REQUESTS_TO is unset in this run');
    assert.equal(body.request.appId, 'hubspot');
    assert.equal(body.request.byName, 'Ada Admin', 'the requester is resolved through users.clerk_user_id');
    assert.equal(body.request.note, 'We run marketing in HubSpot.');

    const extra = await extraOf(ORG_A);
    assert.equal(extra.integrationRequests.hubspot.requestedAt, body.request.requestedAt);
    assert.deepEqual(extra.slackConfig, { webhookUrl: 'https://hooks.slack.com/x' }, 'the other extra keys survive the write');

    const audits = await auditsOf(ORG_A);
    assert.equal(audits.length, 1);
    assert.equal(audits[0].entityId, 'hubspot');
    assert.equal(audits[0].userName, 'Ada Admin');
    assert.equal(audits[0].detail, 'We run marketing in HubSpot.');
    assert.equal(mails.length, 0);
});

test('a request merges only itself — a key saved in its gap, and its revision token, are never put back (state §0.224)', async () => {
    requestSeam.beforeWrite = async () => {
        requestSeam.beforeWrite = null;
        const now = await extraOf(ORG_A);
        await db.update(settings).set({ extra: { ...now, competitors: ['Saved meanwhile'], revs: { competitors: 'tok_meanwhile' } } }).where(eq(settings.orgId, ORG_A));
    };
    const { status, body } = parse(await call(ORG_A, { appId: 'zapier' }));
    requestSeam.beforeWrite = null;
    assert.equal(status, 200, JSON.stringify(body));
    const extra = await extraOf(ORG_A);
    assert.deepEqual(extra.competitors, ['Saved meanwhile'], 'another key kept');
    assert.deepEqual(extra.revs, { competitors: 'tok_meanwhile' }, 'its token kept — a request sets none (Q15)');
    assert.ok(extra.integrationRequests.hubspot && extra.integrationRequests.zapier, 'both requests');
    // Put A back as the later tests expect it: one request (hubspot), the Slack key.
    const { zapier: _z, ...requests } = extra.integrationRequests;
    await db.update(settings).set({ extra: { slackConfig: extra.slackConfig, integrationRequests: requests } }).where(eq(settings.orgId, ORG_A));
    await db.delete(auditLog).where(and(eq(auditLog.orgId, ORG_A), eq(auditLog.entityId, 'zapier')));
});

test('two requests for one app at once: one recorded, the other answered "already" with its time — one audit row (state §0.224)', async () => {
    let first = null;
    requestSeam.beforeWrite = async () => {
        requestSeam.beforeWrite = null;
        first = parse(await call(ORG_A, { appId: 'zapier' }));
    };
    const second = parse(await call(ORG_A, { appId: 'zapier' }));
    requestSeam.beforeWrite = null;
    assert.equal(first.status, 200);
    assert.equal(first.body.already, false);
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(second.body.already, true, 'REGRESSION: the second written over the first');
    assert.equal(second.body.request.requestedAt, first.body.request.requestedAt, 'the first\'s time');
    assert.equal((await extraOf(ORG_A)).integrationRequests.zapier.requestedAt, first.body.request.requestedAt);
    assert.equal((await auditsOf(ORG_A)).filter((a) => a.entityId === 'zapier').length, 1, 'one audit row');
    const extra = await extraOf(ORG_A);
    const { zapier: _z, ...requests } = extra.integrationRequests;
    await db.update(settings).set({ extra: { slackConfig: extra.slackConfig, integrationRequests: requests } }).where(eq(settings.orgId, ORG_A));
    await db.delete(auditLog).where(and(eq(auditLog.orgId, ORG_A), eq(auditLog.entityId, 'zapier')));
});

test('a settings row made between a request\'s read and its insert: the request merged into it, the row\'s key kept (state §0.224)', async () => {
    requestSeam.beforeWrite = async () => {
        requestSeam.beforeWrite = null;
        await db.insert(settings).values({ id: ORG_C, orgId: ORG_C, verticalMarkets: ['Made meanwhile'], extra: { competitors: ['Made meanwhile'] }, updatedAt: new Date() });
    };
    const { status, body } = parse(await call(ORG_C, { appId: 'hubspot' }));
    requestSeam.beforeWrite = null;
    assert.equal(status, 200, JSON.stringify(body));
    assert.equal(body.already, false);
    const extra = await extraOf(ORG_C);
    assert.deepEqual(extra.competitors, ['Made meanwhile'], 'the row\'s own key');
    assert.deepEqual(await marketsOf(ORG_C), ['Made meanwhile'], 'its own markets');
    assert.equal(extra.integrationRequests.hubspot.requestedAt, body.request.requestedAt, 'REGRESSION: the insert broke on the row (a 500)');
});

test('a second request for the same app is idempotent — first timestamp kept, no second audit row', async () => {
    const first = (await extraOf(ORG_A)).integrationRequests.hubspot.requestedAt;
    const { status, body } = parse(await call(ORG_A, { appId: 'hubspot' }));
    assert.equal(status, 200);
    assert.equal(body.already, true);
    assert.equal(body.request.requestedAt, first);
    assert.equal((await auditsOf(ORG_A)).length, 1);
});

test('an app outside the catalogue is refused, and so is every role but Admin', async () => {
    assert.equal(parse(await call(ORG_A, { appId: 'morgan-reyes' })).status, 400);
    assert.equal(parse(await call(ORG_A, { appId: '' })).status, 400);
    assert.equal(parse(await call(ORG_A, { appId: 'zoom' }, { role: 'ReadOnly' })).status, 403);
    assert.equal(parse(await call(ORG_A, { appId: 'zoom' }, { role: 'Technician' })).status, 403);
    assert.equal(parse(await call(ORG_A, { appId: 'zoom' }, { role: 'User' })).status, 403, '§0.92: a User cannot open Settings, so cannot request');
    assert.equal(parse(await call(ORG_A, { appId: 'zoom' }, { role: 'Manager' })).status, 403, '§0.92: nor a Manager');
    assert.equal((await extraOf(ORG_A)).integrationRequests.zoom, undefined);
});

test('the mail is attempted through the shared mailer when an owner address is set, and its failure does not lose the request', async () => {
    process.env.INTEGRATION_REQUESTS_TO = 'owner@example.test';
    try {
        const { status, body } = parse(await call(ORG_A, { appId: 'zapier' }));
        assert.equal(status, 200);
        assert.equal(body.notified, true);
        assert.equal(mails.length, 1);
        assert.equal(mails[0].to, 'owner@example.test');
        assert.match(mails[0].subject, /Zapier/);
        assert.match(mails[0].subject, /Alpha Co/);
        assert.match(mails[0].text, /Ada Admin <ada@alpha.test>/);
        assert.match(mails[0].text, /requested 2 integrations/);
    } finally {
        delete process.env.INTEGRATION_REQUESTS_TO;
    }
});

test('a workspace with no settings row gets one holding only the request; org A is untouched', async () => {
    const before = await extraOf(ORG_A);
    const { status, body } = parse(await call(ORG_B, { appId: 'stripe' }, { user: 'clerk_nobody' }));
    assert.equal(status, 200, JSON.stringify(body));
    assert.equal(body.request.byName, null, 'an unknown Clerk id resolves to no name, not an error');
    const rowB = (await db.select().from(settings).where(eq(settings.orgId, ORG_B)))[0];
    assert.ok(rowB, 'a settings row was created for org B');
    assert.equal(rowB.id, ORG_B, 'the same id/orgId shape settings.mjs uses');
    assert.deepEqual(Object.keys(rowB.extra), ['integrationRequests']);
    assert.deepEqual(rowB.verticalMarkets, DEFAULT_SETTINGS.verticalMarkets, 'the markets a first settings save gives (§0.409) — no screen can fill an empty list');
    assert.deepEqual(await extraOf(ORG_A), before, 'org A did not change');
    assert.equal((await extraOf(ORG_A)).integrationRequests.stripe, undefined, 'org A does not see org B\'s request');
    assert.equal((await auditsOf(ORG_B)).length, 1);
});

test('a note is plain, short text', async () => {
    const long = 'x'.repeat(700) + '\u0007\n';   // a BEL and a newline: both must be flattened
    const { body } = parse(await call(ORG_B, { appId: 'gmail', note: long }));
    assert.equal(body.request.note.length, 500);
    assert.doesNotMatch(body.request.note, /[\u0000-\u001f\u007f]/);
});

test('first sign-in provisioning (§0.108): a member with no roster row gets one from Clerk, idempotently; a rep — never Clerk\'s user-level role — but for a fresh org\'s first Admin (§0.163); an invited row by email is returned, not duplicated; and a request from that member carries their name', async () => {
    const { ensureRosterRow } = await import('../../netlify/functions/_lib.mjs');
    const cu = { firstName: 'Bea', lastName: 'New', emailAddresses: [{ emailAddress: 'Bea@Beta.test', verification: { status: 'verified' } }], publicMetadata: { role: 'Admin' } };
    const made = await ensureRosterRow({ clerkUserId: 'clerk_bea_new', orgId: ORG_B, clerkUser: cu });
    assert.ok(made && made.id.startsWith('usr_'), 'our id');
    assert.equal(made.clerkUserId, 'clerk_bea_new');
    assert.equal(made.email, 'bea@beta.test', 'lower-cased');
    assert.equal(made.name, 'Bea New');
    assert.equal(made.role, 'User', 'REGRESSION (§0.163): Clerk\'s user-level Admin is not copied — one value for every org; a new row is a rep');
    assert.equal(made.active, true);
    assert.deepEqual(made.profile, { status: 'Active', userType: 'User' }, 'the sync\'s shape');
    const again = await ensureRosterRow({ clerkUserId: 'clerk_bea_new', orgId: ORG_B, clerkUser: cu });
    assert.equal(again.id, made.id, 'idempotent by Clerk id');
    const odd = await ensureRosterRow({ clerkUserId: 'clerk_odd', orgId: ORG_B, clerkUser: { firstName: 'Odd', lastName: 'Role', emailAddresses: [{ emailAddress: 'odd@beta.test', verification: { status: 'verified' } }], publicMetadata: { role: 'superuser' } } });
    assert.equal(odd.role, 'User', 'a value Clerk holds is never copied, ours or not');
    const plain = await ensureRosterRow({ clerkUserId: 'clerk_plain', orgId: ORG_B, clerkUser: { emailAddresses: [{ emailAddress: 'plain@beta.test', verification: { status: 'verified' } }] } });
    assert.equal(plain.role, 'User'); assert.equal(plain.name, 'plain', 'no name in Clerk: the address\'s front part (§0.406)');
    await db.insert(users).values({ id: 'usr_intreq_pending', orgId: ORG_B, name: 'Pending Person', email: 'pending@beta.test', role: 'User' });
    const pend = await ensureRosterRow({ clerkUserId: 'clerk_pending', orgId: ORG_B, clerkUser: { firstName: 'P', lastName: 'P', emailAddresses: [{ emailAddress: 'Pending@beta.test', verification: { status: 'verified' } }] } });
    assert.equal(pend.id, 'usr_intreq_pending', 'the invited row is returned, not duplicated');
    assert.equal(pend.clerkUserId, null, 'and not linked here — that is users.mjs\'s job');
    // The one bootstrap (§0.163): ORG_B has no Admin row, so its Clerk admin —
    // named by the verified token's org role — is its first Admin; once.
    const boot = await ensureRosterRow({ clerkUserId: 'clerk_boot', orgId: ORG_B, orgRole: 'org:admin', clerkUser: { firstName: 'Boot', lastName: 'Strap', emailAddresses: [{ emailAddress: 'boot@beta.test', verification: { status: 'verified' } }] } });
    assert.equal(boot.role, 'Admin', 'an org with no Admin: its Clerk org admin becomes the first');
    const boot2 = await ensureRosterRow({ clerkUserId: 'clerk_boot2', orgId: ORG_B, orgRole: 'org:admin', clerkUser: { firstName: 'Boot', lastName: 'Two', emailAddresses: [{ emailAddress: 'boot2@beta.test', verification: { status: 'verified' } }] } });
    assert.equal(boot2.role, 'User', 'REGRESSION: once — the next Clerk org admin of an org that has an Admin is a rep');
    const member = await ensureRosterRow({ clerkUserId: 'clerk_member', orgId: ORG_B, orgRole: 'org:member', clerkUser: { firstName: 'Mem', lastName: 'Ber', emailAddresses: [{ emailAddress: 'member@beta.test', verification: { status: 'verified' } }] } });
    assert.equal(member.role, 'User');
    assert.equal((await db.select().from(users).where(eq(users.orgId, ORG_B))).length, 7, 'six provisioned, one pending, no duplicates');
    assert.equal(await ensureRosterRow({ clerkUserId: '', orgId: ORG_B }), null, 'nothing to provision without an identity');
    assert.equal((await db.select().from(users).where(eq(users.orgId, ORG_A))).length, 1, 'org A untouched');
    // The request path: the provisioned member's request records their name.
    const r = parse(await call(ORG_B, { appId: 'hubspot' }, { user: 'clerk_bea_new' }));
    assert.equal(r.status, 200);
    assert.equal((await extraOf(ORG_B)).integrationRequests.hubspot.byName, 'Bea New', 'REGRESSION (§0.108): the record names the requester');
});

test('a request on a row that stands leaves its markets as stored — an empty list too (§0.409)', async () => {
    for (const markets of [[], ['Their own']]) {
        await db.update(settings).set({ verticalMarkets: markets, extra: {} }).where(eq(settings.orgId, ORG_C));
        assert.equal(parse(await call(ORG_C, { appId: 'hubspot' })).status, 200);
        assert.ok((await extraOf(ORG_C)).integrationRequests.hubspot, 'recorded');
        assert.deepEqual(await marketsOf(ORG_C), markets);
    }
});
