// tests/integration/license-rename.itest.mjs
// §0.324 against the real test database (OPEN_ITEMS "Left by §0.323" (a); Jeff, 2 Dec: "Refuse, name holders"): a licence
// level renamed on Settings → Dispatch → Skills carries what holds it — the technicians, the jobs (done ones too) and the
// job templates — in the save's own batch, in that org alone, the templates' token minted anew; a level dropped while a
// technician, an open job or a job template of the org holds it is refused, naming them, nothing written; a list that is no
// list of names fitting the columns is refused, one saved before these rules standing; and a save refused in its write
// renames nothing.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

const roles = await import('../../src/utils/roles.js');
const gate  = await import('../../netlify/functions/_roleGate.mjs');

mock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, {
    namedExports: {
        verifyAuth: async (event) => {
            const orgId = event.headers?.['x-test-org'];
            if (!orgId) return { error: 'no test org', status: 401 };
            return { userId: event.headers['x-test-user'], orgId, userRole: event.headers['x-test-role'] || 'User', managedReps: [], error: null };
        },
        APP_ROLES: roles.APP_ROLES, isAppRole: roles.isAppRole,
        isAdmin: roles.isAdmin, isManager: roles.isManager, canSeeAll: roles.canSeeAll,
        isReadOnly: roles.isReadOnly, isTechnician: roles.isTechnician, isDispatcher: roles.isDispatcher,
        requireWrite: gate.requireWrite, requireRole: gate.requireRole,
    },
});

const { handler: settingsHandler, putSeam } = await import('../../netlify/functions/settings.mjs');
const { db } = await import('../../db/index.js');
const { settings, auditLog, dispatchTechnicians, dispatchJobs } = await import('../../db/schema.js');
const { eq, inArray } = await import('drizzle-orm');

// ORG NAMESPACE: this file owns 'itest_license_rename_*', and only this file writes to it.
const A = 'itest_license_rename_A', B = 'itest_license_rename_B';
const ORGS = [A, B];
const ADMIN = 'clerk_itest_license_rename_admin';
const LEVELS = ['Apprentice', 'Journeyman', 'Master', 'Lead'];
const TEMPLATES = [{ id: 'tp_fit', name: 'Fit', minLicense: 'Journeyman', crew: 2 }, { id: 'tp_big', name: 'Big', minLicense: 'Master' }, 'odd', { id: 'tp_none', name: 'None' }];
const AT = new Date('2026-03-04T05:06:07Z');

const call = async (body, { org = A, role = 'Admin' } = {}) => {
    const r = await settingsHandler({ httpMethod: 'PUT', headers: { 'x-test-org': org, 'x-test-role': role, 'x-test-user': ADMIN, 'content-type': 'application/json' },
        body: JSON.stringify(body), queryStringParameters: {} }, {}, () => {});
    return { status: r.statusCode, body: JSON.parse(r.body || '{}') };
};
const ID = (org, x) => `${org === A ? 'itest_lr_' : 'itest_lr_B_'}${x}`;
// [id, level, status]: the technicians and the jobs each org holds.
const TECHS = [['tj', 'Journeyman', 'active'], ['tj_off', 'Journeyman', 'inactive'], ['tm', 'Master', 'active'], ['tn', null, 'active']];
const JOBS = [['jj', 'Journeyman', 'unscheduled'], ['jj_done', 'Journeyman', 'completed'], ['jj_off', 'Journeyman', 'cancelled'], ['jm', 'Master', 'scheduled'], ['jn', null, 'unscheduled'], ['jl_done', 'Lead', 'completed']];

const clear = async () => { for (const t of [dispatchJobs, dispatchTechnicians, auditLog, settings]) await db.delete(t).where(inArray(t.orgId, ORGS)); };
const seed = async ({ levels = LEVELS } = {}) => {
    await clear();
    for (const org of ORGS) {
        await db.insert(settings).values({ id: org, orgId: org, extra: { ...(levels ? { dispatchLicenses: levels } : {}), dispatchJobTemplates: TEMPLATES, revs: { dispatchJobTemplates: 'tpl0' } } });
        await db.insert(dispatchTechnicians).values(TECHS.map(([x, level, status]) => ({ id: ID(org, x), orgId: org, firstName: x, lastName: 'Itest', licenseLevel: level, status, updatedAt: AT })));
        await db.insert(dispatchJobs).values(JOBS.map(([x, level, status]) => ({ id: ID(org, x), orgId: org, customerId: 'itest_lr_cust', title: x, minLicense: level, status, updatedAt: AT })));
    }
};
const techs = async (org = A) => Object.fromEntries((await db.select().from(dispatchTechnicians).where(eq(dispatchTechnicians.orgId, org))).map((t) => [t.id.replace(/^itest_lr_(B_)?/, ''), t.licenseLevel]));
const jobs = async (org = A) => Object.fromEntries((await db.select().from(dispatchJobs).where(eq(dispatchJobs.orgId, org))).map((j) => [j.id.replace(/^itest_lr_(B_)?/, ''), j.minLicense]));
const extra = async (org = A) => (await db.select().from(settings).where(eq(settings.orgId, org)))[0]?.extra;
const BEFORE_T = { tj: 'Journeyman', tj_off: 'Journeyman', tm: 'Master', tn: null };
const BEFORE_J = { jj: 'Journeyman', jj_done: 'Journeyman', jj_off: 'Journeyman', jm: 'Master', jn: null, jl_done: 'Lead' };
const untouched = async (why, org = A) => {
    assert.deepEqual([await techs(org), await jobs(org)], [BEFORE_T, BEFORE_J], why);
    assert.deepEqual((await extra(org)).dispatchJobTemplates, TEMPLATES, why);
};

before(clear);
after(clear);

test('a rename carries the technicians, the jobs — done ones too — and the job templates: this org alone, one audit row, the templates\' token anew', async () => {
    await seed();
    const stamp = async () => (await db.select().from(dispatchTechnicians).where(eq(dispatchTechnicians.id, ID(A, 'tj'))))[0].updatedAt.getTime();
    const stampBefore = await stamp();
    const r = await call({ dispatchLicenses: ['Apprentice', { name: ' Tech ', was: 'Journeyman' }, 'Master', 'Lead'] });
    assert.deepEqual([r.status, r.body.levelsRenamed], [200, { technicians: 2, jobs: 3, templates: true }], JSON.stringify(r.body));
    const x = await extra();
    assert.deepEqual(x.dispatchLicenses, ['Apprentice', 'Tech', 'Master', 'Lead'], 'stored as names');
    assert.deepEqual(await techs(), { ...BEFORE_T, tj: 'Tech', tj_off: 'Tech' }, 'an inactive technician too');
    assert.deepEqual(await jobs(), { ...BEFORE_J, jj: 'Tech', jj_done: 'Tech', jj_off: 'Tech' }, 'a job done or called off too: the same level, its new name');
    assert.deepEqual(x.dispatchJobTemplates, [{ ...TEMPLATES[0], minLicense: 'Tech' }, ...TEMPLATES.slice(1)], 'the rest of a template, and what is no template, stand');
    assert.ok(x.revs.dispatchJobTemplates && x.revs.dispatchJobTemplates !== 'tpl0', 'the templates\' token minted anew');
    assert.ok(!('dispatchJobTemplates' in (r.body.revs || {})), 'and not answered: the screen does not hold the server\'s value');
    assert.equal(await stamp(), stampBefore, 'nothing else of a row moves');
    await untouched('org B, of the same names, is as it was', B);
    assert.equal((await extra(B)).revs.dispatchJobTemplates, 'tpl0');
    const audits = await db.select().from(auditLog).where(eq(auditLog.orgId, A));
    assert.equal(audits.length, 1);
    assert.match(audits[0].detail, /renamed licence levels "Journeyman" to "Tech" \(2 technicians, 3 jobs, the job templates\)/);
    // A Job templates panel opened before the rename is refused once: its token moved.
    const late = await call({ dispatchJobTemplates: TEMPLATES, ifRevs: { dispatchJobTemplates: 'tpl0' } });
    assert.deepEqual([late.status, late.body.code], [409, 'stale']);
    assert.deepEqual((await extra()).dispatchJobTemplates[0].minLicense, 'Tech');
});

test('two levels exchange names at once; a level of a renamed one\'s old name is a new one; a save renaming none writes no holder', async () => {
    await seed();
    const swap = await call({ dispatchLicenses: ['Apprentice', { name: 'Master', was: 'Journeyman' }, { name: 'Journeyman', was: 'Master' }, 'Lead'] });
    assert.deepEqual([swap.status, swap.body.levelsRenamed], [200, { technicians: 3, jobs: 4, templates: true }], JSON.stringify(swap.body));
    assert.deepEqual(await techs(), { ...BEFORE_T, tj: 'Master', tj_off: 'Master', tm: 'Journeyman' });
    assert.deepEqual(await jobs(), { ...BEFORE_J, jj: 'Master', jj_done: 'Master', jj_off: 'Master', jm: 'Journeyman' });
    assert.deepEqual((await extra()).dispatchJobTemplates.slice(0, 2).map((t) => t.minLicense), ['Master', 'Journeyman']);
    await seed();
    const anew = await call({ dispatchLicenses: ['Apprentice', { name: 'Tech', was: 'Journeyman' }, 'Journeyman', 'Master', 'Lead'] });
    assert.deepEqual([anew.status, (await techs()).tj, (await extra()).dispatchLicenses], [200, 'Tech', ['Apprentice', 'Tech', 'Journeyman', 'Master', 'Lead']]);
    await seed();
    const plain = await call({ dispatchLicenses: ['Apprentice', 'Journeyman', 'Master', 'Lead', 'Senior'] });
    assert.deepEqual([plain.status, 'levelsRenamed' in plain.body], [200, false]);
    await untouched('a level added');
    assert.equal((await extra()).revs.dispatchJobTemplates, 'tpl0', 'no rename: the templates\' token stands');
});

test('what is no list of names that fit is refused, nothing written — nor by any but an Admin', async () => {
    await seed();
    const cases = [
        ['Master', 'Send the licence levels as a list.'],
        [[], 'Keep at least one licence level.'],
        [['Master', '  '], 'Give each licence level a name.'],
        [['x'.repeat(51)], "A licence level's name is 50 characters at most."],
        [['Master', 'master'], 'Another licence level is named "master".'],
        [[{ name: 'Tech', was: 'Senior' }, 'Master'], '"Senior" is not one of the licence levels as saved — load the page again.'],
        [[{ name: 'Tech', was: 'Journeyman' }, { name: 'Boss', was: 'Journeyman' }, 'Apprentice', 'Master', 'Lead'], '"Journeyman" is renamed twice — give it one name.'],
    ];
    for (const [sent, words] of cases) {
        const r = await call({ dispatchLicenses: sent });
        assert.deepEqual([r.status, r.body.error, r.body.field], [400, words, 'dispatchLicenses'], JSON.stringify(sent));
    }
    // A rename carries the templates itself: a save naming them too is refused (the review — they were carried twice).
    const twice = await call({ dispatchLicenses: ['Apprentice', { name: 'Tech', was: 'Journeyman' }, 'Master', 'Lead'], dispatchJobTemplates: TEMPLATES });
    assert.deepEqual([twice.status, twice.body.error, twice.body.field], [400, 'Rename a licence level in a save of its own — the job templates follow it.', 'dispatchJobTemplates']);
    assert.deepEqual((await extra()).dispatchLicenses, LEVELS);
    await untouched('every refusal');
    const role = await call({ dispatchLicenses: ['Apprentice', { name: 'Tech', was: 'Journeyman' }, 'Master', 'Lead'] }, { role: 'Manager' });
    assert.equal(role.status, 403);
    await untouched('a Manager');
    assert.equal((await db.select().from(auditLog).where(eq(auditLog.orgId, A))).length, 0);
    // A list saved before these rules, sent back as it is, stands — and a Skills save beside it lands.
    await db.update(settings).set({ extra: { dispatchLicenses: ['Master', 'master', '', null], dispatchJobTemplates: TEMPLATES, revs: { dispatchJobTemplates: 'tpl0' } } }).where(eq(settings.orgId, A));
    const kept = await call({ dispatchLicenses: ['Master', 'master', '', null], dispatchSkills: [] });
    assert.deepEqual([kept.status, (await extra()).dispatchLicenses], [200, ['Master', 'master', '', null]], JSON.stringify(kept.body));
});

test('a level dropped while a technician, an open job or a job template of this org holds it is refused, naming them; a done job, another org\'s holder, or none, is no hold', async () => {
    await seed();
    const held = await call({ dispatchLicenses: ['Apprentice', 'Master', 'Lead'] });
    assert.deepEqual([held.status, held.body.code, held.body.field, held.body.error], [409, 'inUse', 'dispatchLicenses',
        '"Journeyman" is held by 2 technicians, 1 open job and 1 job template. Move them to another level first.']);
    const both = await call({ dispatchLicenses: ['Apprentice', 'Lead'] });
    assert.equal(both.body.error, '"Journeyman" is held by 2 technicians, 1 open job and 1 job template; "Master" is held by 1 technician, 1 open job and 1 job template. Move them to another level first.');
    assert.deepEqual((await extra()).dispatchLicenses, LEVELS, 'nothing written');
    await untouched('a refused drop');
    // 'Lead' is held by a completed job alone: it may go, and the job keeps the name it was done under.
    const done = await call({ dispatchLicenses: ['Apprentice', 'Journeyman', 'Master'] });
    assert.deepEqual([done.status, (await jobs()).jl_done, (await extra()).dispatchLicenses], [200, 'Lead', ['Apprentice', 'Journeyman', 'Master']]);
    // A's technician and open job moved off 'Master' by hand: its job template still holds it (the review).
    await db.update(dispatchTechnicians).set({ licenseLevel: 'Lead' }).where(eq(dispatchTechnicians.id, ID(A, 'tm')));
    await db.update(dispatchJobs).set({ minLicense: 'Apprentice' }).where(eq(dispatchJobs.id, ID(A, 'jm')));
    const tpl = await call({ dispatchLicenses: ['Apprentice', 'Journeyman'] });
    assert.deepEqual([tpl.status, tpl.body.code, tpl.body.error], [409, 'inUse', '"Master" is held by 1 job template. Move them to another level first.']);
    assert.deepEqual((await extra()).dispatchLicenses, ['Apprentice', 'Journeyman', 'Master']);
    // The templates as the save leaves them: one moving it off 'Master' drops it — while org B's technicians hold 'Master'.
    const moved = TEMPLATES.map((t) => (t && t.minLicense === 'Master' ? { ...t, minLicense: 'Journeyman' } : t));
    const other = await call({ dispatchLicenses: ['Apprentice', 'Journeyman'], dispatchJobTemplates: moved });
    assert.deepEqual([other.status, (await extra()).dispatchLicenses, (await extra()).dispatchJobTemplates, (await techs(B)).tm], [200, ['Apprentice', 'Journeyman'], moved, 'Master'], JSON.stringify(other.body));
});

test('a save refused as stale, or one that loses its race, renames nothing', async () => {
    await seed();
    const first = await call({ dispatchLicenses: LEVELS, ifRevs: { dispatchLicenses: null } });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    const RENAME = ['Apprentice', { name: 'Tech', was: 'Journeyman' }, 'Master', 'Lead'];
    const stale = await call({ dispatchLicenses: RENAME, ifRevs: { dispatchLicenses: null } });
    assert.deepEqual([stale.status, stale.body.code], [409, 'stale']);
    await untouched('a stale save');
    putSeam.beforeWrite = async () => { putSeam.beforeWrite = null; assert.equal((await call({ dispatchLicenses: LEVELS })).status, 200); };
    const lost = await call({ dispatchLicenses: RENAME, ifRevs: { dispatchLicenses: first.body.revs.dispatchLicenses } });
    putSeam.beforeWrite = null;
    assert.deepEqual([lost.status, lost.body.code], [409, 'stale']);
    await untouched('a save that lost its race');
    assert.equal((await db.select().from(auditLog).where(eq(auditLog.orgId, A))).filter((a) => /renamed licence/.test(a.detail || '')).length, 0);
});

test("an org that saved no list renames the app's own levels, its holders with them", async () => {
    await seed({ levels: null });
    const r = await call({ dispatchLicenses: ['Apprentice', { name: 'Tech', was: 'Journeyman' }, 'Master', 'Lead'] });
    assert.deepEqual([r.status, (await techs()).tj, (await jobs()).jj, (await extra()).dispatchLicenses], [200, 'Tech', 'Tech', ['Apprentice', 'Tech', 'Master', 'Lead']], JSON.stringify(r.body));
    await seed({ levels: null });
    const drop = await call({ dispatchLicenses: ['Apprentice', 'Journeyman', 'Lead'] });
    assert.deepEqual([drop.status, drop.body.code], [409, 'inUse'], "the defaults' holders hold");
});
