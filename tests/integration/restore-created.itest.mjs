// tests/integration/restore-created.itest.mjs
// A delete's Undo puts a contact, a task or an activity back with its own created date (state §0.317; OPEN_ITEMS
// §4.2, "Left by §0.316" (a) — Jeff, 1 Dec: "Yes, all three"; accounts were §0.316). Against the real test database,
// with the REAL verifyAuth and the real handlers; only the Clerk SDK is a stand-in (verifyToken reads the claims a test
// token carries).
//
// Proves, for each of the three: the single DELETE answers the row's created date as Postgres prints it
// (`createdAtText`, `created_at::text` — never a Date read back: the app's driver reads a `timestamp without time zone`
// in the process's own time zone, state §0.91); the Undo's POST — the row, marked a restore, naming that text — puts
// the row back with that date to the microsecond, an Admin's and a Sales Rep's alike (any role that may delete may
// Undo); a malformed date is refused 400 naming the field, nothing written; a restore naming none (a tab loaded before
// this deploy) is dated now, as before; a date later than now is held to now; a create not marked a restore takes no
// date from its body. Org B's rows are as seeded after org A's deletes and restores.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;
process.env.CLERK_SECRET_KEY = 'sk_test_itest_rcr_stand_in';   // verifyAuth refuses to run without one; the SDK below never uses it

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

// ORG NAMESPACE: this file owns 'itest_rcr_*' (orgs, row ids, Clerk ids, emails) — and only this file writes to it.
const ORG_A = 'itest_rcr_A';
const ORG_B = 'itest_rcr_B';
const ORGS = [ORG_A, ORG_B];

const clerkClient = {
    users: { getUser: async () => { const e = new Error('Not Found'); e.status = 404; throw e; }, getOrganizationMembershipList: async () => ({ data: [] }) },
    organizations: { getOrganizationMembershipList: async () => ({ data: [] }), getOrganizationInvitationList: async () => ({ data: [] }) },
};
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
let serial = 0;
const tokenFor = (sub, orgId, rol = 'member') =>
    `${b64({ alg: 'none' })}.${b64({ sub, o: { id: orgId, rol }, sts: 'active', exp: Math.floor(Date.now() / 1000) + 3600, n: ++serial })}.sig`;
mock.module('@clerk/backend', {
    namedExports: {
        verifyToken: async (token) => JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8')),
        createClerkClient: () => clerkClient,
    },
});

const { handler: contactsHandler } = await import('../../netlify/functions/contacts.mjs');
const { handler: tasksHandler } = await import('../../netlify/functions/tasks.mjs');
const { handler: activitiesHandler } = await import('../../netlify/functions/activities.mjs');
const { db } = await import('../../db/index.js');
const { users, contacts, tasks, activities, auditLog } = await import('../../db/schema.js');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');
const { eq, and, inArray, sql } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

const ev = (token, method, body, query) => ({
    httpMethod: method,
    headers: { authorization: 'Bearer ' + token },
    queryStringParameters: query || {},
    body: body === undefined ? undefined : JSON.stringify(body),
});
const parse = (r) => ({ status: r.statusCode, body: JSON.parse(r.body || '{}') });

const ADMIN = 'clerk_itest_rcr_admin', MGR = 'clerk_itest_rcr_mgr', REP = 'clerk_itest_rcr_rep', ADMIN_B = 'clerk_itest_rcr_admin_b';
const WHO = { [ADMIN]: 'admin', [MGR]: 'mgr', [REP]: 'rep' };
const STORED = '2025-01-02 03:04:05.678912';
const WORDS = 'The created date to put back is not one this app wrote — nothing was saved.';

// Each of the three: its handler, its table, a row the create takes.
const KINDS = {
    contact: { handler: contactsHandler, table: contacts, url: 'contacts', row: (id) => ({ id, firstName: 'Itest', lastName: `RCR ${id}` }) },
    task: { handler: tasksHandler, table: tasks, url: 'tasks', row: (id) => ({ id, title: `Itest RCR ${id}`, status: 'Open', completed: false }) },
    activity: { handler: activitiesHandler, table: activities, url: 'activities', row: (id) => ({ id, type: 'Call', subject: `Itest RCR ${id}`, date: '2025-01-02', contactIds: [] }) },
};
const send = async (kind, who, method, body, query, org = ORG_A) => parse(await KINDS[kind].handler(ev(tokenFor(who, org), method, body, query)));
const createdTextOf = async (kind, id) => {
    const t = KINDS[kind].table;
    return (await db.select({ t: sql`${t.createdAt}::text` }).from(t).where(and(eq(t.id, id), eq(t.orgId, ORG_A))))[0]?.t ?? null;
};
// Dated now: within the hour and not later than now, read in SQL — never through a Date.
const datedNow = async (kind, id) => {
    const t = KINDS[kind].table;
    return (await db.select({ ok: sql`${t.createdAt} <= localtimestamp and ${t.createdAt} > localtimestamp - interval '1 hour'` }).from(t).where(and(eq(t.id, id), eq(t.orgId, ORG_A))))[0]?.ok;
};
// A row of this org stored long ago: made through its handler, its created date then written as text.
const seed = async (kind, id) => {
    const made = await send(kind, ADMIN, 'POST', KINDS[kind].row(id));
    assert.equal(made.status, 201, `seed ${kind} ${id}: ${JSON.stringify(made.body)}`);
    const t = KINDS[kind].table;
    await db.update(t).set({ createdAt: sql`${STORED}::timestamp`, ownerId: null }).where(and(eq(t.id, id), eq(t.orgId, ORG_A)));
};
const gone = async (kind, id) => { const t = KINDS[kind].table; await db.delete(t).where(and(eq(t.id, id), eq(t.orgId, ORG_A))); };
const snapshot = async (org) => {
    const out = {};
    // each row's id and its created date as text — the one column this change writes
    for (const [kind, { table }] of Object.entries(KINDS)) out[kind] = (await db.select({ id: table.id, t: sql`${table.createdAt}::text` }).from(table).where(eq(table.orgId, org))).map((r) => `${r.id} ${r.t}`).sort();
    return out;
};

const cleanup = async () => {
    for (const { table } of Object.values(KINDS)) await db.delete(table).where(inArray(table.orgId, ORGS));
    await db.delete(users).where(inArray(users.orgId, ORGS));
    await db.delete(auditLog).where(inArray(auditLog.orgId, ORGS));
};

let bSeed;
before(async () => {
    await assertTestSchema(db);
    await cleanup();
    const u = (id, org, clerkUserId, name, role) => ({ id, orgId: org, clerkUserId, name, email: `${id.slice(4)}@itest-rcr.local`, role, active: true, profile: { status: 'Active', userType: role } });
    await db.insert(users).values([
        u('usr_itest_rcr_admin', ORG_A, ADMIN, 'Ada RCR Admin', 'Admin'),
        u('usr_itest_rcr_mgr', ORG_A, MGR, 'Mia RCR Manager', 'Manager'),
        u('usr_itest_rcr_rep', ORG_A, REP, 'Ray RCR Rep', 'User'),
        u('usr_itest_rcr_admin_b', ORG_B, ADMIN_B, 'Bea RCR Admin', 'Admin'),
    ]);
    invalidateRoster();
    for (const kind of Object.keys(KINDS)) {
        const made = await send(kind, ADMIN_B, 'POST', KINDS[kind].row(`itest_rcr_b_${kind}`), undefined, ORG_B);
        assert.equal(made.status, 201, JSON.stringify(made.body));
    }
    bSeed = await snapshot(ORG_B);
});
after(async () => { await cleanup(); });

for (const kind of Object.keys(KINDS)) {
    test(`§0.317 ${kind} (red first): the DELETE answers the created date as stored, as text, and the Undo's restore naming it puts the ${kind} back with it — to the microsecond; an Admin's, a Manager's and a Sales Rep's alike`, async () => {
        for (const who of [ADMIN, MGR, REP]) {
            const id = `itest_rcr_${kind}_${WHO[who]}`;
            await seed(kind, id);
            const row = (await db.select().from(KINDS[kind].table).where(eq(KINDS[kind].table.id, id)))[0];
            const del = await send(kind, who, 'DELETE', undefined, { id });
            assert.equal(del.status, 200, `${who}: ${JSON.stringify(del.body)}`);
            assert.equal(del.body.createdAtText, STORED, `${who}: the delete answers its created date as stored, as text`);
            assert.equal(await createdTextOf(kind, id), null, 'deleted');
            // The Undo's body: the row as the screen held it, marked a restore, the text the delete answered.
            const back = await send(kind, who, 'POST', { ...row, createdAt: new Date().toISOString(), restore: true, createdAtText: del.body.createdAtText });
            assert.equal(back.status, 201, `${who}: ${JSON.stringify(back.body)}`);
            assert.equal(await createdTextOf(kind, id), STORED, `${who}: back with its own created date, not the Undo's — and never the body's createdAt`);
        }
    });

    test(`§0.317 ${kind}: the created date a restore names is bounded — any other shape refused 400 naming the field, nothing written; none named dated now; later than now held to now; a create not marked a restore takes none`, async () => {
        const id = `itest_rcr_${kind}_bounds`;
        await seed(kind, id);
        const row = (await db.select().from(KINDS[kind].table).where(eq(KINDS[kind].table.id, id)))[0];
        const del = await send(kind, REP, 'DELETE', undefined, { id });
        assert.equal(del.status, 200, JSON.stringify(del.body));
        for (const bad of ['2025-13-02 03:04:05', '2025-02-30 03:04:05', '2025-01-02T03:04:05Z', '2025-01-02 03:04:05.1234567', '', "2025-01-02 03:04:05'; select 1", 12345, {}]) {
            const r = await send(kind, REP, 'POST', { ...row, restore: true, createdAtText: bad });
            assert.deepEqual([r.status, r.body], [400, { error: WORDS, field: 'createdAtText' }], JSON.stringify(bad));
            assert.equal(await createdTextOf(kind, id), null, `${JSON.stringify(bad)}: nothing written`);
        }
        // none named — a tab loaded before this deploy sends the row unmarked, or marked with no date: dated now
        for (const body of [{ ...row }, { ...row, restore: true }, { ...row, restore: true, createdAtText: null }]) {
            const r = await send(kind, REP, 'POST', body);
            assert.equal(r.status, 201, JSON.stringify(r.body));
            assert.equal(await datedNow(kind, id), true, `${JSON.stringify(Object.keys(body))}: dated now`);
            await gone(kind, id);
        }
        // later than now: held to now
        let r = await send(kind, REP, 'POST', { ...row, restore: true, createdAtText: '2999-01-01 00:00:00' });
        assert.equal(r.status, 201, JSON.stringify(r.body));
        assert.equal(await datedNow(kind, id), true, 'held to now, not 2999');
        await gone(kind, id);
        // a create not marked a restore takes no date from its body, nor is a bad one read there
        for (const body of [{ ...row, createdAtText: STORED }, { ...row, createdAtText: 'not a date' }, { ...row, restore: 'true', createdAtText: STORED }]) {
            r = await send(kind, REP, 'POST', body);
            assert.equal(r.status, 201, JSON.stringify(r.body));
            assert.equal(await datedNow(kind, id), true, `${JSON.stringify(body.createdAtText)}: an unmarked create is dated now`);
            await gone(kind, id);
        }
    });
}

test('§0.317 org B is untouched: its rows and their created dates as seeded after org A deleted and restored all three; A can neither delete B\'s nor restore over one', async () => {
    for (const kind of Object.keys(KINDS)) {
        const r = await send(kind, ADMIN, 'DELETE', undefined, { id: `itest_rcr_b_${kind}` });
        assert.equal(r.status, 404, `${kind}: ${JSON.stringify(r.body)}`);
        assert.equal(r.body.createdAtText, undefined, `${kind}: no date of B's answered to A`);
        // A's restore naming B's id, with a date: refused (another org's id), nothing of B's written
        const back = await send(kind, ADMIN, 'POST', { ...KINDS[kind].row(`itest_rcr_b_${kind}`), restore: true, createdAtText: '2000-01-01 00:00:00' });
        assert.equal(back.status, 409, `${kind}: ${JSON.stringify(back.body)}`);
    }
    assert.deepEqual(await snapshot(ORG_B), bSeed, "org B's rows as seeded");
});
