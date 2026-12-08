// tests/integration/restore-levels.itest.mjs
// A backup restore's licence levels (state §0.326, guide §18b158; OPEN_ITEMS "Left by §0.325" (b); Jeff, 3 Dec: "Keep it,
// say it"). Against the test database, through the real backup handler; the auth mock fakes the SIGN-IN only
// (customer-account.itest.mjs's pattern).
//   R1  a restored technician's level and an open job's minimum the org's list lacks land as filed — nothing lowered —
//       and the answer and the audit row count them, naming the levels; a closed job's level is history, not counted;
//       a row already here (this org's, or another org's id) is none of the restore's, never counted, never changed
//   R2  where the restore lands the org's settings row, the list is the file's: its job templates' minimums the list
//       lacks counted too, every template as filed
//   R3  an org with no settings row and a file with none: the product's default levels
//   R4  a restore with every level on the list says nothing of levels
//   R5  org B's rows are as seeded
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
            return { userId: `clerk_itest_rlevels_${orgId}`, orgId, userRole: 'Admin', managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: roleGate.requireWrite, requireRole: roleGate.requireRole,
    },
});
// No outbound email, text, webhook or automation.
const anyTemplate = new Proxy({}, { get: () => () => ({ subject: '', html: '', text: '' }) });
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: { sendEmail: async () => ({ success: true }), emailTemplates: anyTemplate },
});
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
const { db } = await import('../../db/index.js');
const { settings, users, dispatchTechnicians, dispatchJobs, dispatchCustomers, auditLog, backups } = await import('../../db/schema.js');
const { eq, and, inArray, desc } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

// ORG NAMESPACE: this file owns 'itest_rlevels_*' — its four orgs, every row id it writes (ids are global keys) — and ONLY
// this file writes to it (guide §18b25). Ids the handler mints (a snapshot's, an audit row's) are cleaned by org.
const A = 'itest_rlevels_A', B = 'itest_rlevels_B', C = 'itest_rlevels_C', D = 'itest_rlevels_D';
const ORGS = [A, B, C, D];
const ID = (s) => 'itest_rlevels_' + s;

// The words, written out: what the restore window shows is part of the rule.
const WHERE = 'Add the level in Settings → Dispatch → Skills & certifications, or pick another on each.';
const levelsNote = (who, verb, named) => `${who} restored ${verb} a licence level not in your licence list (${named}) — kept as filed. ${WHERE}`;

const call = async (body, org) => {
    const res = await backupFn({
        httpMethod: 'PATCH',
        headers: { 'x-test-org': org, 'content-type': 'application/json' },
        body: JSON.stringify({ orgId: org, ...body }),   // every backup names its workspace (state §0.341 C5)
        queryStringParameters: {},
    });
    let parsed = {};
    try { parsed = JSON.parse(res.body || '{}'); } catch { /* not JSON */ }
    return { status: res.statusCode, body: parsed };
};
const levelOf = async (id) => (await db.select({ l: dispatchTechnicians.licenseLevel }).from(dispatchTechnicians).where(eq(dispatchTechnicians.id, id)))[0]?.l;
const minOf = async (id) => (await db.select({ l: dispatchJobs.minLicense }).from(dispatchJobs).where(eq(dispatchJobs.id, id)))[0]?.l;
const lastRestoreDetail = async (org) => (await db.select({ detail: auditLog.detail }).from(auditLog)
    .where(and(eq(auditLog.orgId, org), eq(auditLog.action, 'backup.restored'))).orderBy(desc(auditLog.timestamp)).limit(1))[0]?.detail || '';
const levelNotes = (notes) => (notes || []).filter((n) => /licence level/.test(n));

const TABLES = [dispatchJobs, dispatchTechnicians, dispatchCustomers, auditLog, backups, users, settings];
const cleanup = async () => { for (const t of TABLES) await db.delete(t).where(inArray(t.orgId, ORGS)); };

const B_TABLES = { settings, dispatchTechnicians, dispatchJobs, dispatchCustomers };
const bRows = async () => {
    const out = {};
    for (const [name, t] of Object.entries(B_TABLES)) out[name] = (await db.select().from(t).where(eq(t.orgId, B))).sort((x, y) => x.id.localeCompare(y.id));
    return out;
};
let bSeeded;

const tech = (id, licenseLevel) => ({ id, firstName: 'Rlev', lastName: id.slice(-6), licenseLevel });
const job = (id, minLicense, status) => ({ id, customerId: ID('cust_a'), title: 'Rlevels ' + id.slice(-8), minLicense, status });

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(settings).values([
        { id: 'settings_' + A, orgId: A, extra: { dispatchEnabled: true, dispatchLicenses: ['Apprentice', 'Journeyman'] } },
        { id: 'settings_' + B, orgId: B, extra: { dispatchEnabled: true, dispatchLicenses: ['Zed'] } },
    ]);
    await db.insert(users).values([
        { id: ID('u_admin_a'), orgId: A, clerkUserId: 'clerk_itest_rlevels_' + A, name: 'Rlevels Admin', email: 'rlevels-a@itest.local', role: 'Admin', active: true },
        { id: ID('u_admin_b'), orgId: B, clerkUserId: 'clerk_itest_rlevels_' + B, name: 'Rlevels B Admin', email: 'rlevels-b@itest.local', role: 'Admin', active: true },
    ]);
    // Already here: org A's own technician on a level its list lacks, and org B's (whose id a file of A's will name).
    await db.insert(dispatchTechnicians).values([
        { ...tech(ID('t_here'), 'Ghost'), orgId: A },
        { ...tech(ID('t_b'), 'Not on A'), orgId: B },
    ]);
    await db.insert(dispatchCustomers).values([{ id: ID('cust_b'), orgId: B, name: 'Rlevels B Customer' }]);
    await db.insert(dispatchJobs).values([{ id: ID('j_b'), orgId: B, customerId: ID('cust_b'), title: 'Rlevels B job', minLicense: 'Not on A', status: 'scheduled' }]);
    bSeeded = await bRows();
});
after(async () => { await cleanup(); });

test("R1 a restored technician's level and an open job's minimum the list lacks land as filed and are counted, naming the levels; a closed job's not counted; a row already here is none of the restore's", async () => {
    const r = await call({ entities: {
        settings: [{ id: 'any', orgId: A, extra: { dispatchLicenses: ['Anything'] } }],   // A has a row: left as it is
        dispatch: {
            technicians: [tech(ID('t_on'), 'Journeyman'), tech(ID('t_off'), 'Master II'), tech(ID('t_none'), null), tech(ID('t_here'), 'Ghost'), tech(ID('t_b'), 'Not on A')],
            customers: [{ id: ID('cust_a'), name: 'Rlevels A Customer' }],
            jobs: [job(ID('j_open_off'), 'Senior', 'scheduled'), job(ID('j_done_off'), 'Senior', 'completed'), job(ID('j_cancel_off'), 'Elder', 'cancelled'), job(ID('j_open_on'), 'Apprentice', 'unscheduled'), job(ID('j_open_none'), null, 'unscheduled')],
        },
    } }, A);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.body.errors, [], JSON.stringify(r.body));
    assert.deepEqual(levelNotes(r.body.notes), [levelsNote('1 technician and 1 open job', 'hold', '"Master II", "Senior"')],
        'REGRESSION (red first): the levels landed unsaid; the closed jobs\' "Senior" and "Elder", the row already here (Ghost) and org B\'s (Not on A) not counted');
    // Landed as filed — nothing lowered.
    assert.equal(await levelOf(ID('t_off')), 'Master II');
    assert.equal(await minOf(ID('j_open_off')), 'Senior', "a job's minimum never dropped to any technician");
    assert.equal(await minOf(ID('j_done_off')), 'Senior');
    assert.equal(await levelOf(ID('t_on')), 'Journeyman');
    // The audit row carries it: the window's answer is never stored.
    assert.match(await lastRestoreDetail(A), / · 2 with a licence level not in the list/);
    // A's settings row as it was: the list the restore asks against is the org's.
    const [a] = await db.select({ extra: settings.extra }).from(settings).where(eq(settings.orgId, A));
    assert.deepEqual(a.extra.dispatchLicenses, ['Apprentice', 'Journeyman']);
});

test("R2 where the restore lands the org's settings row, the list is the file's: its job templates' minimums the list lacks counted too, each as filed", async () => {
    const TEMPLATES = [
        { id: ID('tpl_off'), name: 'Off list', minLicense: 'Lv9' },
        { id: ID('tpl_on'), name: 'On list', minLicense: 'Lv1' },
        { id: ID('tpl_none'), name: 'No minimum', minLicense: '' },
    ];
    const r = await call({ entities: {
        settings: [{ id: 'any', orgId: C, extra: { dispatchEnabled: true, dispatchLicenses: ['Lv1', 'Lv2'], dispatchJobTemplates: TEMPLATES } }],
        dispatch: { technicians: [tech(ID('c_t_off'), 'Apprentice'), tech(ID('c_t_on'), 'Lv2')] },
    } }, C);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(levelNotes(r.body.notes), [levelsNote('1 technician and 1 job template', 'hold', '"Apprentice", "Lv9"')],
        "the file's list, not the product's defaults: 'Apprentice' is off it");
    const [c] = await db.select({ extra: settings.extra }).from(settings).where(eq(settings.orgId, C));
    assert.deepEqual(c.extra.dispatchJobTemplates, TEMPLATES, 'every template as filed');
    assert.equal(await levelOf(ID('c_t_off')), 'Apprentice');
});

test('R3 an org with no settings row and a file with none: the product\'s default levels', async () => {
    const r = await call({ entities: { dispatch: { technicians: [tech(ID('d_t_def'), 'Journeyman'), tech(ID('d_t_off'), 'Senior')] } } }, D);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(levelNotes(r.body.notes), [levelsNote('1 technician', 'holds', '"Senior"')], "'Journeyman' is a default level");
});

test('R4 a restore with every level on the list says nothing of levels', async () => {
    const r = await call({ entities: { dispatch: { technicians: [tech(ID('t_on2'), 'Apprentice'), tech(ID('t_none2'), '')] } } }, A);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(levelNotes(r.body.notes), []);
    assert.doesNotMatch(await lastRestoreDetail(A), /licence level/);
});

test("R5 org B's rows are as seeded", async () => {
    assert.deepEqual(await bRows(), bSeeded);
});
