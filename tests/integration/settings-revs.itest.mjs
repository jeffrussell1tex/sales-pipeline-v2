// tests/integration/settings-revs.itest.mjs
// The stale settings save (state §0.224 — batch 4b-3, step B, B-1: the server), against the real test database.
//
// Proves: a save answers the tokens of the keys it sent, the GET the same; a save naming no token for a key none holds
// lands; a stale token is refused (409, `code: 'stale'`, the keys that moved), nothing written, no audit; three tabs;
// a save landing in another's gap is never put back — the gap's save going through the real handler, so it sets its
// tokens as every save does; a stale teams list renames no one, and a write refused in the gap renames no one; after a
// removal a stale teams save is the 409, not the 404, and one holding the removal's tokens lands; a save naming no
// tokens is tried again on a fresh read (Q6, J-B15), refused only after two; a first save racing another on an org
// with no row; a retired key dropped, the server's own and the tokens kept, an older row's own stages kept (J-B3);
// Train now's model never puts back a save made while it trained, and is refused when the rules changed (J-B9); two
// saves of one key at once never both land. Since §0.409: the stored AI settings cleaned by another key's save keep
// their token; an old key a Features save moved is answered its token; a stored token that is no text is none; an older
// column of any shape reads as its list or the default. Org B's row, byte for byte, after every test.
//
// The auth mock fakes the SIGN-IN only; the handler, its role gate and its queries are the real ones.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;
// A made-up key: a save that moves an old plaintext key encrypts it (state §0.409); without one it answers 503.
process.env.SETTINGS_ENCRYPTION_KEY = 'itest-setrevs-secret';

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
            return { userId: `clerk_itest_setrevs_${userRole}_${orgId}`, orgId, userRole, managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: roleGate.requireWrite, requireRole: roleGate.requireRole,
    },
});

const { handler, putSeam } = await import('../../netlify/functions/settings.mjs');
const { removeWithLists } = await import('../../netlify/functions/_links.mjs');
const { scoreOrg } = await import('../../netlify/functions/score-leads-batch.mjs');
const { DEFAULT_LEAD_SCORING } = await import('../../src/utils/leadScoringDefaults.js');
const { DEFAULT_SETTINGS } = await import('../../src/utils/settingsDefaults.js');
const { db } = await import('../../db/index.js');
const { settings, users, leads, auditLog } = await import('../../db/schema.js');
const { eq, and, inArray, sql } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

// ORG NAMESPACE: this file owns 'itest_setrevs_*'.
const A     = 'itest_setrevs_A';      // the workspace the tabs save
const B     = 'itest_setrevs_B';      // the other org: must stay as it was
const NEW   = 'itest_setrevs_new';    // no row until a test makes one
const OLD   = 'itest_setrevs_old';    // an older row: stages and pain points in their own columns, a retired key
const TRAIN = 'itest_setrevs_train';  // Train now's org
const ORGS = [A, B, NEW, OLD, TRAIN];

const M1 = 'usr_itest_setrevs_m1', M2 = 'usr_itest_setrevs_m2', M3 = 'usr_itest_setrevs_m3', BM = 'usr_itest_setrevs_bm';
const EAST = 'team_itest_setrevs_east';
const OLD_STAGES = [{ name: 'Old Qualify', weight: 20 }, { name: 'Old Close', weight: 90 }];
const team = (name, repIds, more = {}) => ({ id: EAST, name, managerId: '', repIds, ...more });
const A_EXTRA = () => ({ teams: [team('East', [M1, M2])], territories: [], competitors: ['A Rival'], integrationRequests: { hubspot: { requestedAt: '2026-11-01T00:00:00.000Z' } } });
const B_EXTRA = { teams: [{ id: EAST, name: 'B East', managerId: '', repIds: [BM] }], competitors: ['B Rival'], revs: { teams: 'b_token', competitors: 'b_token2' } };

// Called as the runtime calls it — (event, context, callback): a retry count in the handler's own arguments would meet
// the callback (the review, 2 Nov).
const call = async (org, body, method = 'PUT') => {
    const res = await handler({
        httpMethod: method,
        headers: { 'x-test-org': org, 'x-test-role': 'Admin', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        queryStringParameters: {},
    }, {}, () => {});
    return { status: res.statusCode, body: JSON.parse(res.body || '{}') };
};
const get = async (org) => (await call(org, undefined, 'GET')).body.settings;
const rowOf = async (org) => (await db.select().from(settings).where(eq(settings.orgId, org)))[0];
const extraText = async (org) => (await db.select({ t: sql`${settings.extra}::text` }).from(settings).where(eq(settings.orgId, org)))[0]?.t ?? null;
const audits = async (org) => (await db.select({ id: auditLog.id }).from(auditLog).where(eq(auditLog.orgId, org))).length;
const teamOf = async (id) => (await db.select({ team: users.team }).from(users).where(eq(users.id, id)))[0]?.team;
let bText;
const bUntouched = async () => {
    assert.equal(await extraText(B), bText, "org B's row, byte for byte");
    assert.equal(await teamOf(BM), 'B East', "org B's member holding the same team id is never renamed");
};

const member = (id, org, name, extra = {}) => ({ id, orgId: org, clerkUserId: `clerk_${id}`, name, email: `${id}@itest.setrevs`, role: 'User', ...extra });
const seedA = async () => {
    await db.delete(settings).where(eq(settings.orgId, A));
    await db.delete(users).where(eq(users.orgId, A));
    await db.insert(settings).values({ id: A, orgId: A, companyName: 'A Corp', extra: A_EXTRA(), updatedAt: new Date() });
    await db.insert(users).values([
        member(M1, A, 'Mia Revs', { team: 'East', profile: { status: 'Active', teamId: EAST } }),
        member(M2, A, 'Max Revs', { team: 'East', profile: { status: 'Active', teamId: EAST } }),
        member(M3, A, 'Moe Revs', { profile: { status: 'Active' } }),
    ]);
};
const seedLeads = (org, n) => {
    const rows = [];
    for (let i = 0; i < n; i++) {
        rows.push({ id: `lead_${org}_${i}`, orgId: org, firstName: 'L', lastName: String(i), company: `Co ${i}`, title: i % 3 === 0 ? 'VP Operations' : 'Analyst',
            source: i % 2 ? 'Referral' : 'Web Form', status: i % 2 ? 'Converted' : 'Dead', estimatedARR: String(1000 * (i + 1)), createdAt: new Date(Date.now() - i * 86400000) });
    }
    return db.insert(leads).values(rows);
};
const scoring = (more = {}) => ({ ...DEFAULT_LEAD_SCORING, enabled: true, predictive: { enabled: true, minClosedRecords: 150, model: null }, ...more });

const cleanup = async () => {
    putSeam.beforeWrite = null;
    await db.delete(auditLog).where(inArray(auditLog.orgId, ORGS));
    await db.delete(users).where(inArray(users.orgId, ORGS));
    await db.delete(leads).where(inArray(leads.orgId, ORGS));
    await db.delete(settings).where(inArray(settings.orgId, ORGS));
};

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await seedA();
    await db.insert(settings).values([
        { id: B, orgId: B, companyName: 'B Corp', extra: B_EXTRA, updatedAt: new Date() },
        { id: OLD, orgId: OLD, stages: OLD_STAGES, painPoints: ['Old pain'], extra: { roles: [{ id: 'r4', name: 'Retired' }], competitors: ['Old Rival'] }, updatedAt: new Date() },
        { id: TRAIN, orgId: TRAIN, extra: { leadScoring: scoring(), competitors: ['T Rival'] }, updatedAt: new Date() },
    ]);
    await db.insert(users).values(member(BM, B, 'Bea Revs', { team: 'B East', profile: { status: 'Active', teamId: EAST } }));
    await seedLeads(TRAIN, 30);
    bText = await extraText(B);
});
after(cleanup);

test('the tokens: the GET answers them; a save answers those of the keys it sent, the next GET the same; a key with none sent as null lands', async () => {
    await seedA();
    const s = await get(A);
    assert.deepEqual(s.revs, {}, 'none yet');
    const r = await call(A, { competitors: ['A Rival 2'], ifRevs: { competitors: null } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(Object.keys(r.body.revs), ['competitors'], 'only the key sent');
    assert.equal(typeof r.body.revs.competitors, 'string');
    assert.deepEqual(((await get(A)).revs || {}), r.body.revs, 'the GET answers what the save did');
    assert.equal((await call(A, { competitors: [], ifRevs: { competitors: 7 } })).status, 400, 'a token that is no text: refused');
    await bUntouched();
});

test('a stale token: 409, the keys that moved, nothing written, no audit — the save that carried the latest lands', async () => {
    await seedA();
    const first = await call(A, { competitors: ['One'], ifRevs: { competitors: null } });
    assert.equal(first.status, 200);
    const before = await extraText(A), n = await audits(A);
    const stale = await call(A, { competitors: ['Stale'], ifRevs: { competitors: null } });
    assert.equal(stale.status, 409);
    assert.deepEqual(stale.body, { error: 'These settings changed since this page loaded. Reload the page to see the latest, then make your change again.', code: 'stale', stale: ['competitors'] });
    assert.equal(await extraText(A), before, 'nothing written');
    assert.equal(await audits(A), n, 'no audit');
    const fresh = await call(A, { competitors: ['Fresh'], ifRevs: first.body.revs });
    assert.equal(fresh.status, 200);
    assert.deepEqual((await rowOf(A)).extra.competitors, ['Fresh']);
    await bUntouched();
});

test('three tabs: A saves territories, B teams — both land, neither puts back the other; a stale C saving territories is refused', async () => {
    await seedA();
    const loaded = ((await get(A)).revs || {});            // all three tabs load the same tokens
    const a = await call(A, { territories: [{ id: 'terr_itest_setrevs_n', name: 'North', ownerId: '', repIds: [] }], ifRevs: { territories: loaded.territories ?? null } });
    assert.equal(a.status, 200, JSON.stringify(a.body));
    const b = await call(A, { teams: [team('East', [M1, M2], { color: '#123456' })], ifRevs: { teams: loaded.teams ?? null } });
    assert.equal(b.status, 200, JSON.stringify(b.body));
    const c = await call(A, { territories: [], ifRevs: { territories: loaded.territories ?? null } });
    assert.equal(c.status, 409);
    assert.deepEqual(c.body.stale, ['territories']);
    const extra = (await rowOf(A)).extra;
    assert.equal(extra.territories[0].name, 'North', 'A\'s, not put back by B, not taken by C');
    assert.equal(extra.teams[0].color, '#123456', 'B\'s');
    await bUntouched();
});

test('THE SEAM: a save landing in another\'s gap is never put back; one of the same key refuses the other, nothing of it written', async () => {
    await seedA();
    // Another key in the gap: the teams save writes teams alone — the territories the gap's save wrote stay.
    let r0 = ((await get(A)).revs || {});
    putSeam.beforeWrite = async () => {
        putSeam.beforeWrite = null;
        const gap = await call(A, { territories: [{ id: 'terr_itest_setrevs_gap', name: 'Gap', ownerId: '', repIds: [] }] });
        assert.equal(gap.status, 200);
    };
    const r = await call(A, { teams: [team('East', [M1, M2], { color: '#abcdef' })], ifRevs: { teams: r0.teams ?? null } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    let extra = (await rowOf(A)).extra;
    assert.equal(extra.territories[0]?.name, 'Gap', 'REGRESSION: the save put back the territories it read');
    assert.equal(extra.teams[0].color, '#abcdef');
    // The same key in the gap: refused, nothing of it written.
    r0 = ((await get(A)).revs || {});
    putSeam.beforeWrite = async () => {
        putSeam.beforeWrite = null;
        assert.equal((await call(A, { teams: [team('East', [M1, M2], { color: '#000001' })] })).status, 200);
    };
    const n = await audits(A);
    const lost = await call(A, { teams: [team('East', [M1, M2], { color: '#000002' })], ifRevs: { teams: r0.teams } });
    assert.equal(lost.status, 409, JSON.stringify(lost.body));
    assert.deepEqual(lost.body.stale, ['teams']);
    extra = (await rowOf(A)).extra;
    assert.equal(extra.teams[0].color, '#000001', 'the gap\'s save stands');
    assert.equal(await audits(A), n + 1, 'only the gap\'s save audited');
    await bUntouched();
});

test('a stale teams list renames no one; nor a rename refused in its own write', async () => {
    await seedA();
    const r0 = ((await get(A)).revs || {});
    // Tab 1 renames East to North: its holders follow.
    const one = await call(A, { teams: [team('North', [M1, M2])], ifRevs: { teams: r0.teams ?? null } });
    assert.equal(one.status, 200, JSON.stringify(one.body));
    assert.equal(await teamOf(M1), 'North');
    // Tab 2, loaded before, saves the list naming East: refused — the holders keep North.
    const n = await audits(A);
    const two = await call(A, { teams: [team('East', [M1, M2])], ifRevs: { teams: r0.teams ?? null } });
    assert.equal(two.status, 409);
    assert.equal(await teamOf(M1), 'North', 'REGRESSION: a stale tab renamed the holders back');
    assert.equal(await teamOf(M2), 'North');
    assert.equal(await audits(A), n);
    // A rename refused in its own write: in its gap the list already names the team South, under a new token, its
    // holders not renamed — so only this save's own token keeps the refused save from renaming them (the review: a gap
    // still naming North would stop the rename by the list's content alone).
    const r1 = ((await get(A)).revs || {});
    putSeam.beforeWrite = async () => {
        putSeam.beforeWrite = null;
        const now = (await rowOf(A)).extra;
        await db.update(settings).set({ extra: { ...now, teams: [team('South', [M1, M2])], revs: { ...(now.revs || {}), teams: 'gap_token' } } })
            .where(eq(settings.orgId, A));
    };
    const m = await audits(A);
    const race = await call(A, { teams: [team('South', [M1, M2])], ifRevs: { teams: r1.teams } });
    assert.equal(race.status, 409);
    assert.equal(await teamOf(M1), 'North', 'REGRESSION: a save refused in its write renamed its members');
    assert.equal(await teamOf(M2), 'North');
    assert.equal(await audits(A), m, 'no audit of it');
    await bUntouched();
});

test('after a removal: a stale teams save is the 409 and the latest, not the 404; one holding the removal\'s tokens lands', async () => {
    await seedA();
    const r0 = ((await get(A)).revs || {});
    const done = await removeWithLists(A, [M2, `clerk_${M2}`], db.delete(users).where(and(eq(users.id, M2), eq(users.orgId, A))));
    assert.deepEqual(done.lists.teams[0].repIds, [M1]);
    // The stale tab still lists the removed member.
    const stale = await call(A, { teams: [team('East', [M1, M2], { color: '#111111' })], ifRevs: { teams: r0.teams ?? null } });
    assert.equal(stale.status, 409, 'REGRESSION: the stale tab is told "not in your organization" about a member it never picked');
    assert.deepEqual(stale.body.stale, ['teams']);
    assert.deepEqual(Object.keys(done.revs || {}), ['teams'], 'the lists it wrote, each with a new token');
    // The screen that removed the member took the answer's tokens.
    const after = await call(A, { teams: [team('East', [M1], { color: '#222222' })], ifRevs: done.revs });
    assert.equal(after.status, 200, JSON.stringify(after.body));
    await bUntouched();
});

test('a save naming no tokens (Q6): accepted unchecked — lost in its own gap, tried again on a fresh read; refused only after two more', async () => {
    await seedA();
    let fired = 0;
    putSeam.beforeWrite = async () => {
        putSeam.beforeWrite = null;
        fired++;
        assert.equal((await call(A, { competitors: ['Gap'] })).status, 200);
    };
    const r = await call(A, { competitors: ['Mine'] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(fired, 1);
    assert.deepEqual((await rowOf(A)).extra.competitors, ['Mine'], 'tried again, and landed (J-B15)');
    // Every try loses: two more, then the 409.
    let each = 0;
    const seam = async () => {
        putSeam.beforeWrite = null;
        each++;
        assert.equal((await call(A, { competitors: ['Gap ' + each] })).status, 200);
        putSeam.beforeWrite = seam;
    };
    putSeam.beforeWrite = seam;
    const lost = await call(A, { competitors: ['Never'] });
    putSeam.beforeWrite = null;
    assert.equal(each, 3, 'the first try and two more');
    assert.equal(lost.status, 409);
    assert.deepEqual((await rowOf(A)).extra.competitors, ['Gap 3']);
    await bUntouched();
});

test('a first save racing another on an org with no row: other keys both land; the same key refuses the second', async () => {
    await db.delete(settings).where(eq(settings.orgId, NEW));
    putSeam.beforeWrite = async () => {
        putSeam.beforeWrite = null;
        assert.equal((await call(NEW, { reasonsWon: ['Price'] })).status, 200);
    };
    const r = await call(NEW, { competitors: ['First'], ifRevs: { competitors: null } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    let row = await rowOf(NEW);
    assert.deepEqual(row.extra.reasonsWon, ['Price']);
    assert.deepEqual(row.extra.competitors, ['First']);
    assert.deepEqual(row.extra.pipelines, DEFAULT_SETTINGS.pipelines, 'the seeds (§0.170)');
    await db.delete(settings).where(eq(settings.orgId, NEW));
    putSeam.beforeWrite = async () => {
        putSeam.beforeWrite = null;
        assert.equal((await call(NEW, { competitors: ['Theirs'] })).status, 200);
    };
    const lost = await call(NEW, { competitors: ['Mine'], ifRevs: { competitors: null } });
    assert.equal(lost.status, 409);
    row = await rowOf(NEW);
    assert.deepEqual(row.extra.competitors, ['Theirs']);
    await bUntouched();
});

test('the patch keeps what it does not write: a retired key dropped (§0.171), the server\'s own and the tokens kept, an older row\'s own stages kept (J-B3)', async () => {
    const r = await call(OLD, { reasonsWon: ['Price'] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const row = await rowOf(OLD);
    assert.ok(!('roles' in row.extra), 'a key the PUT no longer keeps is dropped');
    assert.deepEqual(row.extra.competitors, ['Old Rival'], 'a key not sent kept');
    assert.deepEqual(row.extra.funnelStages, OLD_STAGES, 'REGRESSION (J-B3): the older row\'s own stages hidden under the default');
    assert.deepEqual(row.extra.painPoints, ['Old pain']);
    assert.deepEqual(row.stages, OLD_STAGES, 'the column untouched — not sent');
    assert.deepEqual((await get(OLD)).funnelStages, OLD_STAGES);
    // A's integration requests and tokens survive a save of another key.
    await seedA();
    const t = await call(A, { competitors: ['X'] });
    await call(A, { reasonsLost: ['Y'] });
    const a = (await rowOf(A)).extra;
    assert.equal(a.integrationRequests.hubspot.requestedAt, '2026-11-01T00:00:00.000Z', 'the server\'s own (Q15)');
    assert.equal(a.revs.competitors, t.body.revs.competitors, 'another key\'s token kept');
    assert.equal(typeof a.revs.reasonsLost, 'string');
    // A column only when sent, with its own token.
    const c = await call(A, { companyName: 'A Renamed' });
    assert.equal((await rowOf(A)).companyName, 'A Renamed');
    assert.equal(typeof c.body.revs.companyName, 'string');
    await call(A, { competitors: ['Z'] });
    assert.equal((await rowOf(A)).companyName, 'A Renamed', 'a save not sending it leaves it');
    await bUntouched();
});

test('Train now: a save made while it trained is never put back; rules changed while it trained refuse the model (J-B9)', async () => {
    // Another key saved during training: kept, and the model lands with its token.
    let r = await scoreOrg(TRAIN, { force: true, beforeWrite: async () => {
        assert.equal((await call(TRAIN, { competitors: ['During training'] })).status, 200);
    } });
    assert.equal(r.modelTrained, true, JSON.stringify({ reason: r.reason }));
    let row = await rowOf(TRAIN);
    assert.deepEqual(row.extra.competitors, ['During training'], 'REGRESSION: the model put back the extra it read before training');
    assert.ok(row.extra.leadScoring.predictive.model, 'the model stored');
    assert.equal(row.extra.revs.leadScoring, r.revs.leadScoring, 'with its token, answered');
    assert.equal(typeof row.extra.revs.competitors, 'string', 'the other key\'s token kept');
    // The rules saved during training: nothing trained, the saved rules stand.
    const saved = scoring({ predictive: { enabled: true, minClosedRecords: 99, model: null } });
    r = await scoreOrg(TRAIN, { force: true, beforeWrite: async () => {
        assert.equal((await call(TRAIN, { leadScoring: saved })).status, 200);
    } });
    assert.equal(r.modelTrained, false);
    assert.equal(r.reason, 'config-changed');
    row = await rowOf(TRAIN);
    assert.deepEqual(r.revs, { leadScoring: row.extra.revs.leadScoring }, 'the token of the rules that stand (state §0.422)');
    assert.equal(row.extra.leadScoring.predictive.minClosedRecords, 99, 'the rules as saved');
    assert.equal(row.extra.leadScoring.predictive.model, null, 'no model written over them');
    await bUntouched();
});

test('two saves of one key at once, carrying one token: never both land', async () => {
    await seedA();
    const t = ((await get(A)).revs || {}).competitors ?? null;
    const both = await Promise.all([
        call(A, { competitors: ['Left'], ifRevs: { competitors: t } }),
        call(A, { competitors: ['Right'], ifRevs: { competitors: t } }),
    ]);
    // The outcome only: which check refuses the loser (the early one or the write's) depends on how the two interleave —
    // the seam cases prove the write's compare.
    const codes = both.map((x) => x.status).sort();
    assert.deepEqual(codes, [200, 409], `exactly one lands, the other refused: ${codes}`);
    const won = both.find((x) => x.status === 200), lost = both.find((x) => x.status === 409);
    assert.equal(lost.body.code, 'stale');
    assert.deepEqual(lost.body.stale, ['competitors']);
    assert.equal((await rowOf(A)).extra.revs.competitors, won.body.revs.competitors);
    await bUntouched();
});

test('a column only when sent: one saved in another save\'s gap is never put back — the company name, and the stages column', async () => {
    await seedA();
    putSeam.beforeWrite = async () => {
        putSeam.beforeWrite = null;
        assert.equal((await call(A, { companyName: 'Gap Co', funnelStages: [{ name: 'Gap Stage', weight: 50 }, { name: 'Closed Won', weight: 100 }, { name: 'Closed Lost', weight: 0 }] })).status, 200);
    };
    const r = await call(A, { competitors: ['Mine'], ifRevs: { competitors: null } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const row = await rowOf(A);
    assert.equal(row.companyName, 'Gap Co', 'REGRESSION: the columns rewritten from the read');
    assert.deepEqual(row.stages, [{ name: 'Gap Stage', weight: 50 }, { name: 'Closed Won', weight: 100 }, { name: 'Closed Lost', weight: 0 }]);
    assert.deepEqual(row.extra.funnelStages, [{ name: 'Gap Stage', weight: 50 }, { name: 'Closed Won', weight: 100 }, { name: 'Closed Lost', weight: 0 }]);
    assert.deepEqual(row.extra.competitors, ['Mine']);
    await bUntouched();
});

test('a save whose own keys did not move, refused only by a key the server derived, is tried again and lands', async () => {
    await seedA();
    // A stored AI blob holding junk: every save scrubs it (a derived write of aiSettings, compared in the write).
    const now = (await rowOf(A)).extra;
    await db.update(settings).set({ extra: { ...now, aiSettings: { byokProvider: 'Anthropic', apiKey: 'not-a-key' } } }).where(eq(settings.orgId, A));
    putSeam.beforeWrite = async () => {
        putSeam.beforeWrite = null;
        assert.equal((await call(A, { aiSettings: { byokProvider: 'Anthropic', tone: 'brief' } })).status, 200);
    };
    const r = await call(A, { competitors: ['Mine'], ifRevs: { competitors: null } });
    assert.equal(r.status, 200, 'REGRESSION: refused for a key it never sent — the screen would throw its edit away');
    const row = await rowOf(A);
    assert.deepEqual(row.extra.competitors, ['Mine']);
    assert.deepEqual(row.extra.aiSettings, { byokProvider: 'Anthropic', tone: 'brief' }, 'the gap\'s save stands');
    await bUntouched();
});

test('a fresh org\'s first save: its GET reads every other key as before it saved, key for key', async () => {
    await db.delete(settings).where(eq(settings.orgId, NEW));
    const before = await get(NEW);
    assert.equal(before, null, 'no row');
    // What the app paints for no row: the GET of a row holding only the seeds.
    await db.insert(settings).values({ id: NEW, orgId: NEW, extra: {}, updatedAt: new Date() });
    const seededOnly = await get(NEW);
    await db.delete(settings).where(eq(settings.orgId, NEW));
    assert.equal((await call(NEW, { competitors: ['First'] })).status, 200);
    const after = await get(NEW);
    // The keys the row's extra drives: the PUT's own columns keep the insert's defaults, as before §0.224 (task types,
    // the markets — §0.170), and the company name feeds the display name.
    const COLUMNS = new Set(['companyName', 'companyLogo', 'fiscalYearStart', 'taskTypes', 'verticalMarkets', 'companyDisplayName']);
    for (const k of Object.keys(seededOnly)) {
        if (k === 'competitors' || k === 'revs' || COLUMNS.has(k)) continue;
        assert.deepEqual(after[k], seededOnly[k], `${k}: read as it was before the first save`);
    }
    assert.deepEqual(after.competitors, ['First']);
    await bUntouched();
});

// The screens' sender against the real handler (state §0.225 — batch 4b-3, step B-2; JB2-9): saveSettings.js run as a
// screen runs it, each request it makes answered by this file's handler for org A. A save carrying a token another save
// has moved throws `.stale`, nothing written; the member invite's addition, refused as stale, is made again on the
// latest list with its token and lands beside the other save; the tokens the screen then holds are the next GET's. On
// today's sender (B-1) the second argument is ignored, no `ifRevs` goes out and the save lands — the first proof fails.
test('the screens\' sender, against the handler: a stale token throws .stale; an addition refused as stale is made again on the latest list, beside the other save; the tokens held are the next GET\'s', async () => {
    await seedA();
    const { putSettings, addToSettingsList } = await import('../../src/Tabs/settings/shared/saveSettings.js');
    const { setRequestOrg } = await import('../../src/utils/storage.js');
    const { teamsWithMembers } = await import('../../src/utils/teamMembership.js');
    const { STALE_ERROR } = await import('../../src/utils/settingsRevs.js');
    const WEST = 'team_itest_setrevs_west';
    const savedWindow = globalThis.window, savedFetch = globalThis.fetch;
    globalThis.window = {};               // first: dbFetch reads window.__getClerkToken — none here, the auth mock signs in
    const asked = [];
    // The database driver queries over fetch too: only the app's own paths are the screen's requests.
    globalThis.fetch = async (url, opts = {}) => {
        if (!(typeof url === 'string' && url.startsWith('/.netlify/functions/'))) return savedFetch(url, opts);
        assert.equal(url, '/.netlify/functions/settings', 'the sender asks the settings function alone');
        const method = opts.method || 'GET';
        asked.push(method);
        const r = await call(A, opts.body === undefined ? undefined : JSON.parse(opts.body), method);
        return new Response(JSON.stringify(r.body), { status: r.status });
    };
    setRequestOrg(A);
    try {
        const loaded = await get(A);     // the screen's copy, as the app loaded it
        let copy = { ...loaded, users: ['the roster'] };
        const setSettings = (f) => { copy = f(copy); };
        // Another tab saves the teams list first: a second team.
        const other = await call(A, { teams: [team('East', [M1, M2]), { id: WEST, name: 'West', managerId: '', repIds: [] }], ifRevs: { teams: loaded.revs?.teams ?? null } });
        assert.equal(other.status, 200, JSON.stringify(other.body));
        const afterOther = await extraText(A);
        // A save naming the token this screen loaded: refused, the keys that moved on the Error, nothing written.
        await assert.rejects(putSettings({ teams: [team('East', [M1])] }, { teams: copy.revs?.teams ?? null }), (e) => {
            assert.deepEqual(e.stale, ['teams'], 'REGRESSION: no token sent, or the refusal\'s keys lost');
            assert.equal(e.message, STALE_ERROR);
            return true;
        });
        assert.equal(await extraText(A), afterOther, 'nothing written');
        // The invite's addition (Q5): M3 joins East — refused, made again on the latest list with its token, landed.
        asked.length = 0;
        const added = await addToSettingsList('teams', (l) => teamsWithMembers(l, [{ id: M3, teamId: EAST }]),
            { list: copy.teams, rev: copy.revs?.teams ?? null, setSettings });
        assert.deepEqual(added, { ok: true });
        assert.deepEqual(asked, ['PUT', 'GET', 'PUT'], 'refused, the latest read, made again');
        const stored = (await rowOf(A)).extra.teams;
        assert.deepEqual(stored.map((t) => [t.id, t.repIds]), [[EAST, [M1, M2, M3]], [WEST, []]], 'REGRESSION: the other tab\'s team taken off, or the addition lost');
        assert.deepEqual(copy.teams, stored, 'the screen holds the list as stored');
        assert.deepEqual(copy.users, ['the roster'], 'the roster kept');
        assert.deepEqual(copy.revs, (await get(A)).revs, 'REGRESSION: the tokens the screen holds are not the next GET\'s — its next save refused');
        // A save that lands answers its token: the next GET's.
        const landed = await putSettings({ competitors: ['Saved'] }, { competitors: copy.revs?.competitors ?? null });
        assert.equal(typeof landed.revs.competitors, 'string');
        assert.equal(landed.revs.competitors, (await get(A)).revs.competitors);
        await bUntouched();
    } finally {
        globalThis.window = savedWindow; globalThis.fetch = savedFetch;
        setRequestOrg(null);
    }
});

// B-3a's keys through the screens' sender (state §0.226 — batch 4b-3, step B-3a; STEP-B.md §4b §5, Integration 1-3).
// These pass on B-1's server and B-2's sender: they cover the keys B-3's panels send, they are not proof of B-3 — a
// panel's hook and handlers are proven run as written in tests/settings-saves.test.mjs. Each save is made as a panel
// makes it: `putSettings(payload, opened)`, `opened` the tokens of the copy as the panel opened, merged after a landing
// as the hook's `landed` merges them (revsAfter). 1. The Skills page's three keys, one moved by another tab: `.stale`
// names that key alone, nothing written, no audit. 2. A save holding other keys' tokens, one of them moved: only the
// payload's keys are named, and it lands. 3. Features' typed key beside a stale `aiSettings` token: refused before the
// key is read, nothing written, the stored key as it was.
test('B-3a\'s keys through the sender: a three-key save names only the key that moved; a token held for another key never refuses a save; a typed key beside a stale token is never stored', async () => {
    await seedA();
    const { putSettings } = await import('../../src/Tabs/settings/shared/saveSettings.js');
    const { setRequestOrg } = await import('../../src/utils/storage.js');
    const { STALE_ERROR, revsAfter } = await import('../../src/utils/settingsRevs.js');
    const savedWindow = globalThis.window, savedFetch = globalThis.fetch;
    globalThis.window = {};               // first: dbFetch reads window.__getClerkToken — none here, the auth mock signs in
    const sent = [];                      // the bodies the sender PUT, as the handler read them
    // The database driver queries over fetch too: only the app's own paths are the screen's requests.
    globalThis.fetch = async (url, opts = {}) => {
        if (!(typeof url === 'string' && url.startsWith('/.netlify/functions/'))) return savedFetch(url, opts);
        assert.equal(url, '/.netlify/functions/settings', 'the sender asks the settings function alone');
        const method = opts.method || 'GET';
        const body = opts.body === undefined ? undefined : JSON.parse(opts.body);
        if (method === 'PUT') sent.push(body);
        const r = await call(A, body, method);
        return new Response(JSON.stringify(r.body), { status: r.status });
    };
    setRequestOrg(A);
    try {
        // 1. Skills & certifications opens: its tokens are the copy's as loaded. Its first save lands and answers the
        // three keys' tokens, merged into what it holds.
        let opened = { ...((await get(A)).revs || {}) };
        const SKILLS = ['dispatchSkills', 'dispatchCerts', 'dispatchLicenses'];
        const first = await putSettings({
            dispatchSkills: [{ id: 'sk_itest_setrevs', name: 'Brazing', category: 'Field', color: '#7a5a3c' }],
            dispatchCerts: [{ id: 'ct_itest_setrevs', name: 'EPA 608', renewalDays: 365 }],
            dispatchLicenses: ['Apprentice', 'Journeyman'],
        }, opened);
        assert.deepEqual(Object.keys(first.revs).sort(), [...SKILLS].sort(), 'the three keys\' tokens answered');
        opened = revsAfter(opened, first.revs);
        // Another tab saves the certifications alone.
        const other = await call(A, { dispatchCerts: [{ id: 'ct_itest_setrevs_other', name: 'Other tab cert', renewalDays: 30 }], ifRevs: { dispatchCerts: opened.dispatchCerts } });
        assert.equal(other.status, 200, JSON.stringify(other.body));
        const afterOther = await extraText(A), n = await audits(A);
        // The page saves all three again with the tokens it holds: refused, naming only the key that moved.
        await assert.rejects(putSettings({
            dispatchSkills: [{ id: 'sk_itest_setrevs', name: 'Brazing (stale tab)', category: 'Field', color: '#7a5a3c' }],
            dispatchCerts: [{ id: 'ct_itest_setrevs', name: 'EPA 608 (stale tab)', renewalDays: 365 }],
            dispatchLicenses: ['Apprentice', 'Journeyman', 'Master'],
        }, opened), (e) => {
            assert.deepEqual(e.stale, ['dispatchCerts'], 'REGRESSION: the two unmoved keys refused too — the tokens a landed save answered were not the ones stored');
            assert.equal(e.message, STALE_ERROR);
            return true;
        });
        assert.deepEqual(sent.at(-1).ifRevs, Object.fromEntries(SKILLS.map((k) => [k, opened[k]])), 'each key\'s token as the page holds it');
        assert.equal(await extraText(A), afterOther, 'nothing written');
        assert.equal(await audits(A), n, 'no audit');

        // 2. A save holding other keys' tokens — the certifications' now stale — names only its own keys, and lands.
        assert.notEqual(opened.dispatchCerts, (await get(A)).revs.dispatchCerts, 'the page holds a moved token for a key it does not send');
        const skillsOnly = await putSettings({ dispatchSkills: [{ id: 'sk_itest_setrevs', name: 'Soldering', category: 'Field', color: '#7a5a3c' }] }, opened);
        assert.deepEqual(sent.at(-1).ifRevs, { dispatchSkills: opened.dispatchSkills }, 'REGRESSION: a token for a key the save does not send went with it');
        assert.deepEqual(Object.keys(skillsOnly.revs), ['dispatchSkills'], 'only the key sent');
        const stored = (await rowOf(A)).extra;
        assert.deepEqual(stored.dispatchSkills.map((s) => s.name), ['Soldering']);
        assert.deepEqual(stored.dispatchCerts.map((c) => c.name), ['Other tab cert'], 'the other tab\'s save kept');
        opened = revsAfter(opened, skillsOnly.revs);
        assert.equal(opened.dispatchSkills, (await get(A)).revs.dispatchSkills, 'the token held is the next GET\'s');

        // 3. Features opens on a row holding a key; another tab saves the AI settings; the page saves its flags and a
        // typed key with the tokens it opened with: refused, the stored key as it was.
        await db.update(settings).set({ extra: { ...(await rowOf(A)).extra, anthropicApiKey: 'aa:bb:cc' } }).where(eq(settings.orgId, A));
        const featuresOpened = { ...((await get(A)).revs || {}) };
        const aiOther = await call(A, { aiSettings: { tone: 'Other tab' }, ifRevs: { aiSettings: featuresOpened.aiSettings ?? null } });
        assert.equal(aiOther.status, 200, JSON.stringify(aiOther.body));
        const afterAi = await extraText(A), m = await audits(A);
        await assert.rejects(putSettings({ aiSettings: { tone: 'Stale tab' }, featureFlags: { itestFlag: true }, anthropicApiKey: 'sk-ant-itest-setrevs-typed' }, featuresOpened), (e) => {
            assert.deepEqual(e.stale, ['aiSettings'], 'the key that moved, alone');
            assert.equal(e.message, STALE_ERROR);
            return true;
        });
        assert.ok('anthropicApiKey' in sent.at(-1).ifRevs && 'aiSettings' in sent.at(-1).ifRevs, 'the typed key and the AI settings each named a token');
        assert.equal(await extraText(A), afterAi, 'REGRESSION: a refused save wrote something');
        assert.equal((await rowOf(A)).extra.anthropicApiKey, 'aa:bb:cc', 'REGRESSION: the typed key replaced the stored one');
        assert.equal(await audits(A), m, 'no audit');
        await bUntouched();
    } finally {
        globalThis.window = savedWindow; globalThis.fetch = savedFetch;
        setRequestOrg(null);
    }
});

// The Sales Manager's SPIFF board through the screens' sender (state §0.228 — batch 4b-3, step B-3b; STEP-B.md §4b §5,
// Integration 5). Like B-3a's above, this passes on B-1's server and B-2's sender: it covers the key the page sends, it
// is not proof of B-3b — the page's saves are proven run as written in tests/settings-saves.test.mjs. Each save is made
// as the page makes it: `writeSettings({ spiffs }, opened)`, `opened` the tokens its drafts began with — each list's
// taken from the copy as its draft began (draftTiers, draftSpiffs) — and a landed save's answered token merged into the
// copy (revsAfter), the next draft beginning with it. Landed: only the SPIFFs' token named, a moved commission plan's
// token held beside it never refusing it; the answered token the next GET's. Stale: another tab saved the board first —
// refused, `.stale` naming `spiffs` alone, nothing written, no audit; the latest taken into the page's copy
// (takeLatestSettings): the other tab's board and its token, the roster kept.
test("B-3b's spiffs through the sender: writeSettings lands with the token its draft began with, the next GET's, a moved token for another list never refusing it; refused as stale when another tab saved the board first — nothing written, the latest taken", async () => {
    await seedA();
    const { writeSettings, takeLatestSettings } = await import('../../src/Tabs/settings/shared/saveSettings.js');
    const { setRequestOrg } = await import('../../src/utils/storage.js');
    const { STALE_ERROR, revsAfter } = await import('../../src/utils/settingsRevs.js');
    const savedWindow = globalThis.window, savedFetch = globalThis.fetch;
    globalThis.window = {};               // first: dbFetch reads window.__getClerkToken — none here, the auth mock signs in
    const sent = [];                      // the bodies the sender PUT, as the handler read them
    // The database driver queries over fetch too: only the app's own paths are the screen's requests.
    globalThis.fetch = async (url, opts = {}) => {
        if (!(typeof url === 'string' && url.startsWith('/.netlify/functions/'))) return savedFetch(url, opts);
        assert.equal(url, '/.netlify/functions/settings', 'the sender asks the settings function alone');
        const method = opts.method || 'GET';
        const body = opts.body === undefined ? undefined : JSON.parse(opts.body);
        if (method === 'PUT') sent.push(body);
        const r = await call(A, body, method);
        return new Response(JSON.stringify(r.body), { status: r.status });
    };
    setRequestOrg(A);
    try {
        // The page's copy, as the app loaded it. The commission plan's draft begins, then the SPIFF board's: each takes
        // its own list's token from the copy as it begins — none stored yet, null.
        let copy = { ...(await get(A)), users: ['the roster'] };
        const setSettings = (f) => { copy = f(copy); };
        let opened = { quotaData: copy.revs?.quotaData ?? null };
        opened = { ...opened, spiffs: copy.revs?.spiffs ?? null };
        // Another tab saves the commission plan meanwhile: the token the page holds for it has moved.
        const PLAN = { commissionTiers: [{ minPercent: 0, maxPercent: 999, rate: 7 }] };
        const plan = await call(A, { quotaData: PLAN, ifRevs: { quotaData: null } });
        assert.equal(plan.status, 200, JSON.stringify(plan.body));

        // The board's save lands, naming the SPIFFs' token alone; the token it answered is the next GET's.
        const BOARD = [{ id: 'spiff_itest_setrevs_1', name: 'Q4 push', type: 'flat', amount: 500, active: true }];
        const w = await writeSettings({ spiffs: BOARD }, opened);
        assert.equal(w.ok, true, JSON.stringify(w));
        assert.deepEqual(sent.at(-1).ifRevs, { spiffs: null }, "REGRESSION: the commission plan's token went with the SPIFF board — a moved token for a list it does not send refuses it");
        assert.deepEqual(Object.keys(w.revs), ['spiffs'], 'only the key sent');
        assert.equal(w.revs.spiffs, (await get(A)).revs.spiffs, "REGRESSION: the token answered is not the next GET's — the next SPIFF draft begins with it and is refused against its own");
        const stored = (await rowOf(A)).extra;
        assert.deepEqual(stored.spiffs, BOARD);
        assert.deepEqual(stored.quotaData, PLAN, "the other tab's plan kept");
        // As the page lands it: the token merged, the board put in; the next SPIFF draft begins with the copy's token.
        setSettings((prev) => ({ ...prev, revs: revsAfter(prev.revs, w.revs) }));
        setSettings((prev) => ({ ...prev, spiffs: BOARD }));
        opened = { ...opened, spiffs: copy.revs?.spiffs ?? null };
        assert.equal(opened.spiffs, w.revs.spiffs);

        // Another tab saves the board first, with the same token.
        const THEIRS = [{ id: 'spiff_itest_setrevs_2', name: 'Other tab push', type: 'flat', amount: 50, active: true }];
        const other = await call(A, { spiffs: THEIRS, ifRevs: { spiffs: opened.spiffs } });
        assert.equal(other.status, 200, JSON.stringify(other.body));
        const afterOther = await extraText(A), n = await audits(A);
        // The page's next save names the token its draft began with: refused, the key that moved alone, nothing written.
        const mine = [...BOARD, { id: 'spiff_itest_setrevs_3', name: 'Stale tab push', type: 'flat', amount: 5, active: true }];
        const refused = await writeSettings({ spiffs: mine }, opened);
        assert.deepEqual([refused.ok, refused.status, refused.stale, refused.error], [false, 409, ['spiffs'], STALE_ERROR], 'REGRESSION: a SPIFF board saved over one another tab saved first');
        assert.deepEqual(sent.at(-1).ifRevs, { spiffs: opened.spiffs }, 'the token its draft began with');
        assert.equal(await extraText(A), afterOther, 'nothing written');
        assert.equal(await audits(A), n, 'no audit');
        // The page takes the latest: the other tab's board and its token, the roster kept.
        const latest = await takeLatestSettings(setSettings);
        assert.deepEqual(latest.spiffs, THEIRS);
        assert.deepEqual(copy.spiffs, THEIRS, "the page's copy holds the other tab's board");
        assert.deepEqual(copy.revs, (await get(A)).revs, "REGRESSION: the tokens the page holds are not the next GET's — its next SPIFF draft refused");
        assert.deepEqual(copy.users, ['the roster'], 'the roster kept');
        await bUntouched();
    } finally {
        globalThis.window = savedWindow; globalThis.fetch = savedFetch;
        setRequestOrg(null);
    }
});

// Connected apps' web form through the screens' sender (state §0.229 — batch 4b-3, step B-3c; STEP-B.md §4b §5,
// Integration 4). Like B-3a's and B-3b's above, this passes on B-1's server and B-2's sender: it covers the key the panel
// sends, it is not proof of B-3c — the panel's saves are proven run as written in tests/settings-saves.test.mjs. Each
// save is made as the panel makes it: `putSettings({ webToLead }, opened)`, `opened` the tokens of the copy as the panel
// opened, the answered token merged (landed — revsAfter), then the latest read through takeLatestSettings to learn the
// link the PUT minted and the panel reopened on its tokens — until §0.415: the PUT answers the form as it stored it, and
// the panel takes that. Turn on: the token answered is the next GET's, the link minted by the server and answered as the
// next GET holds it. New link: lands, a new link. Another tab turns the form off: this panel's save on the
// token before it is refused, `.stale` naming `webToLead` alone, nothing written, no audit.
test("B-3c's web form through the sender: Turn on answers the token the next GET holds, the minted link read back with it; New link from the reopened tokens lands; refused as stale when another tab saved the form first — nothing written", async () => {
    await seedA();
    const { putSettings, takeLatestSettings } = await import('../../src/Tabs/settings/shared/saveSettings.js');
    const { setRequestOrg } = await import('../../src/utils/storage.js');
    const { STALE_ERROR, revsAfter } = await import('../../src/utils/settingsRevs.js');
    const { cleanWebToLead, TOKEN_RE } = await import('../../src/utils/webToLead.js');
    const savedWindow = globalThis.window, savedFetch = globalThis.fetch;
    globalThis.window = {};               // first: dbFetch reads window.__getClerkToken — none here, the auth mock signs in
    const sent = [];                      // the bodies the sender PUT, as the handler read them
    // The database driver queries over fetch too: only the app's own paths are the screen's requests.
    globalThis.fetch = async (url, opts = {}) => {
        if (!(typeof url === 'string' && url.startsWith('/.netlify/functions/'))) return savedFetch(url, opts);
        assert.equal(url, '/.netlify/functions/settings', 'the sender asks the settings function alone');
        const method = opts.method || 'GET';
        const body = opts.body === undefined ? undefined : JSON.parse(opts.body);
        if (method === 'PUT') sent.push(body);
        const r = await call(A, body, method);
        return new Response(JSON.stringify(r.body), { status: r.status });
    };
    setRequestOrg(A);
    try {
        // The panel's copy, as the app loaded it; its tokens as it opened. The form is off, with no link.
        let copy = { ...(await get(A)), users: ['the roster'] };
        const setSettings = (f) => { copy = f(copy); };
        let opened = { ...(copy.revs || {}) };
        const form = cleanWebToLead(copy.webToLead);
        assert.deepEqual([form.enabled, form.token], [false, null], 'off, no link');

        // Turn on: the server mints the link; the token answered is the next GET's.
        const on = await putSettings({ webToLead: { ...form, enabled: true } }, opened);
        assert.deepEqual(sent.at(-1).ifRevs, { webToLead: opened.webToLead ?? null }, 'the web form\'s token alone, as the panel opened with it');
        assert.deepEqual(Object.keys(on.revs), ['webToLead'], 'only the key sent');
        const next = await get(A);
        assert.deepEqual(on.webToLead, next.webToLead, 'REGRESSION (state §0.415): the answer does not hold the form as stored');
        assert.equal(on.revs.webToLead, next.revs.webToLead, 'REGRESSION: the token answered is not the next GET\'s — the panel\'s next save refused against its own');
        assert.ok(next.webToLead.enabled === true && TOKEN_RE.test(next.webToLead.token), 'the link minted by the server');
        // As the panel lands it, then takes the latest and reopens on its tokens.
        setSettings((prev) => ({ ...prev, revs: revsAfter(prev.revs, on.revs) }));
        opened = revsAfter(opened, on.revs);
        const latest = await takeLatestSettings(setSettings);
        assert.ok(latest, 'the latest read');
        opened = { ...(latest.revs || {}) };
        assert.equal(copy.webToLead.token, next.webToLead.token, 'the minted link in the copy — read, never minted by the screen');
        assert.deepEqual(copy.revs, (await get(A)).revs, 'REGRESSION: the copy\'s tokens are not the next GET\'s');
        assert.deepEqual(copy.users, ['the roster'], 'the roster kept');

        // New link, from the tokens the panel reopened on: lands, a new link minted.
        const rotated = await putSettings({ webToLead: { ...cleanWebToLead(copy.webToLead), rotate: true } }, opened);
        assert.deepEqual(sent.at(-1).ifRevs, { webToLead: on.revs.webToLead }, 'the token the Turn on answered');
        const afterRotate = await get(A);
        assert.deepEqual(rotated.webToLead, afterRotate.webToLead, 'the new link in the answer (state §0.415)');
        assert.equal(rotated.revs.webToLead, afterRotate.revs.webToLead, 'the token answered, the next GET\'s');
        assert.ok(TOKEN_RE.test(afterRotate.webToLead.token) && afterRotate.webToLead.token !== next.webToLead.token, 'a new link');
        opened = revsAfter(opened, rotated.revs);

        // Another tab turns the form off; this panel's save on the token before it is refused, nothing written.
        const off = await call(A, { webToLead: { enabled: false }, ifRevs: { webToLead: opened.webToLead } });
        assert.equal(off.status, 200, JSON.stringify(off.body));
        assert.deepEqual([off.body.webToLead?.enabled, off.body.webToLead?.token], [false, afterRotate.webToLead.token], 'off, its link kept');
        const afterOff = await extraText(A), n = await audits(A);
        await assert.rejects(putSettings({ webToLead: { ...cleanWebToLead(copy.webToLead), enabled: true } }, opened), (e) => {
            assert.deepEqual(e.stale, ['webToLead'], 'REGRESSION: a web form saved over one another tab saved first');
            assert.equal(e.message, STALE_ERROR);
            return true;
        });
        assert.equal(await extraText(A), afterOff, 'nothing written');
        assert.equal(await audits(A), n, 'no audit');
        await bUntouched();
    } finally {
        globalThis.window = savedWindow; globalThis.fetch = savedFetch;
        setRequestOrg(null);
    }
});

// ── state §0.409 — a derived key's token, a token that is no text, an older column of any shape ────────────────────────

const setA = async (extra) => { await seedA(); await db.update(settings).set({ extra }).where(eq(settings.orgId, A)); };
const auditTexts = async (org) => JSON.stringify(await db.select().from(auditLog).where(eq(auditLog.orgId, org)));

test('the stored AI settings cleaned by another key\'s save keep their token: a Features panel opened before it saves', async () => {
    await setA({ aiSettings: { byokProvider: 'Anthropic', tone: 'brief', apiKey: 'not-a-key' }, revs: { aiSettings: 'tok_ai' } });
    const opened = await get(A);
    assert.deepEqual(opened.aiSettings, { byokProvider: 'Anthropic', tone: 'brief' }, 'the GET answers them cleaned already');
    const other = await call(A, { competitors: ['One'], ifRevs: { competitors: null } });
    assert.equal(other.status, 200, JSON.stringify(other.body));
    assert.deepEqual(Object.keys(other.body.revs), ['competitors']);
    const row = await rowOf(A);
    assert.deepEqual(row.extra.aiSettings, { byokProvider: 'Anthropic', tone: 'brief' }, 'cleaned');
    assert.equal(row.extra.revs.aiSettings, 'tok_ai', 'its token as it was');
    const features = await call(A, { aiSettings: { ...opened.aiSettings, tone: 'long' }, ifRevs: { aiSettings: opened.revs.aiSettings } });
    assert.equal(features.status, 200, 'REGRESSION: refused, the draft thrown away, for a change the panel already showed');
    assert.notEqual(features.body.revs.aiSettings, 'tok_ai', 'a real change: a new token');
    // Hold: that change refuses the panel still open on the first.
    const stale = await call(A, { aiSettings: { tone: 'Stale' }, ifRevs: { aiSettings: 'tok_ai' } });
    assert.equal(stale.status, 409);
    assert.deepEqual(stale.body.stale, ['aiSettings']);
    await bUntouched();
});

test('an old plaintext key: a Features save that moves it answers its token, and the panel can clear it; another key\'s save moves it and answers none', async () => {
    const key = 'sk-' + 'itestsetrevs'.repeat(2);   // made up, of a key's shape
    await setA({ aiSettings: { byokProvider: key } });
    const opened = await get(A);
    assert.equal(opened.anthropicApiKeySet, false);
    const moved = await call(A, { aiSettings: opened.aiSettings, leadsEnabled: true, ifRevs: { aiSettings: null, leadsEnabled: null } });
    assert.equal(moved.status, 200, JSON.stringify(moved.body));
    assert.equal(moved.body.anthropicApiKeySet, true);
    assert.equal(moved.body.revs.anthropicApiKey, (await get(A)).revs.anthropicApiKey, 'REGRESSION: the panel shows a key and holds no token for it');
    assert.equal(typeof moved.body.revs.anthropicApiKey, 'string');
    const seen = [JSON.stringify(moved.body), await extraText(A), await auditTexts(A)];
    const cleared = await call(A, { anthropicApiKey: null, ifRevs: { anthropicApiKey: moved.body.revs.anthropicApiKey } });
    assert.equal(cleared.status, 200, JSON.stringify(cleared.body));
    assert.equal((await rowOf(A)).extra.anthropicApiKey, null);

    await setA({ aiSettings: { byokProvider: key } });
    const other = await call(A, { competitors: ['One'], ifRevs: { competitors: null } });
    assert.equal(other.status, 200, JSON.stringify(other.body));
    assert.deepEqual(Object.keys(other.body.revs), ['competitors'], 'this screen never heard of the key');
    const row = await rowOf(A);
    assert.ok(row.extra.anthropicApiKey, 'moved');
    assert.equal(typeof row.extra.revs.anthropicApiKey, 'string', 'the move is a change: a key typed over it is refused once');
    assert.ok(!('aiSettings' in row.extra.revs), 'the blob cleaned with no token');
    seen.push(JSON.stringify(other.body), await extraText(A), await auditTexts(A));
    assert.ok(!seen.some((t) => t.includes(key)), 'the key itself: in no answer, no stored text, no audit row');
    await bUntouched();
});

test('a stored token that is no text is none: its key saves, and so does a key judged by it; a real one still refuses', async () => {
    await setA({ competitors: ['A Rival'], reasonsLost: ['Price'], revs: { competitors: 7, reasonsWon: { a: 1 }, dispatchTrades: 7, reasonsLost: 'tok' } });
    assert.deepEqual((await get(A)).revs, { reasonsLost: 'tok' });
    const own = await call(A, { competitors: ['One'], ifRevs: { competitors: null } });
    assert.equal(own.status, 200, 'REGRESSION: refused for good — a reload never clears it');
    const unchecked = await call(A, { reasonsWon: ['Fit'] });
    assert.equal(unchecked.status, 200, JSON.stringify(unchecked.body));
    const types = await call(A, { dispatchJobTypes: [{ id: 'jt_itest_setrevs', name: 'Repair' }] });
    assert.equal(types.status, 200, 'the job categories are read, never written: their odd token refuses nothing');
    const revs = (await rowOf(A)).extra.revs;
    assert.equal(revs.competitors, own.body.revs.competitors, 'text now');
    assert.equal(revs.reasonsWon, unchecked.body.revs.reasonsWon);
    assert.equal(revs.dispatchTrades, 7, 'only read: as stored');
    const before = await extraText(A);
    const stale = await call(A, { reasonsLost: ['Stale'], ifRevs: { reasonsLost: 'another' } });
    assert.equal(stale.status, 409);
    assert.equal(await extraText(A), before, 'nothing written');
    await setA({ competitors: ['A Rival'], revs: 'not an object' });
    assert.equal((await call(A, { competitors: ['Two'], ifRevs: { competitors: null } })).status, 200, 'no tokens at all');
    await bUntouched();
});

test('an older row\'s stages and pain points columns, of any shape: a list with entries is kept, anything else is the default, and the save lands (J-B3)', async () => {
    const first = async (columns) => {
        await db.delete(settings).where(eq(settings.orgId, NEW));
        await db.insert(settings).values({ id: NEW, orgId: NEW, extra: { competitors: ['Theirs'] }, updatedAt: new Date(), ...columns });
        const r = await call(NEW, { reasonsWon: ['Price'] });
        assert.equal(r.status, 200, JSON.stringify([columns, r.body]));
        const { extra } = await rowOf(NEW);
        assert.deepEqual(extra.competitors, ['Theirs']);
        return extra;
    };
    for (const [what, value] of [['an object', sql`'{}'::jsonb`], ['a word', sql`'"x"'::jsonb`], ['a number', sql`'3'::jsonb`], ['an empty list', sql`'[]'::jsonb`], ['a JSON null', sql`'null'::jsonb`], ['none', null]]) {
        const extra = await first({ stages: value, painPoints: value });
        assert.deepEqual(extra.funnelStages, DEFAULT_SETTINGS.funnelStages, `stages: ${what}`);
        assert.deepEqual(extra.painPoints, DEFAULT_SETTINGS.painPoints, `pain points: ${what}`);
    }
    const kept = await first({ stages: OLD_STAGES, painPoints: ['Old pain'] });
    assert.deepEqual(kept.funnelStages, OLD_STAGES);
    assert.deepEqual(kept.painPoints, ['Old pain']);
});

test('§0.409: rules named anew that are no list of rules are refused, the row unchanged; the same already stored is taken', async () => {
    await seedA();
    const before = await extraText(A);
    const lead = await call(A, { leadScoring: scoring({ fit: { max: 100, rules: {} } }) });
    assert.deepEqual([lead.status, lead.body.field], [400, 'leadScoring'], JSON.stringify(lead.body));
    for (const bad of [{}, [null]]) {
        const r = await call(A, { assignmentRules: bad });
        assert.deepEqual([r.status, r.body.error, r.body.field], [400, 'Assignment rules must be a list of rules.', 'assignmentRules'], JSON.stringify(bad));
    }
    assert.equal(await extraText(A), before, 'nothing written');
    // Stored before the rule (a restore, an old row): sent back as it stands, it stands; an old team rule is a rule.
    const HELD = { assignmentRules: {}, leadScoring: { enabled: true, fit: { rules: {} } } };
    await db.update(settings).set({ extra: { ...A_EXTRA(), ...HELD } }).where(eq(settings.orgId, A));
    assert.equal((await call(A, HELD)).status, 200);
    const old = await call(A, { assignmentRules: [{ team: 'Old' }] });
    assert.equal(old.status, 200, JSON.stringify(old.body));
    assert.deepEqual((await rowOf(A)).extra.assignmentRules, [{ team: 'Old' }]);
    await bUntouched();
});
