// tests/integration/license-writes.itest.mjs
// §0.325 against the real test database (OPEN_ITEMS "Left by §0.324" (a); Jeff, 3 Dec: "Send changes + refuse", "All
// three"): a technician's licence level, a job's minimum and a job template's minimum named anew are each one of the org's
// levels — the list it saved, else the defaults — exactly; else a 400 naming the field, and nothing is written. None is a
// pick. The level a row holds is never asked again: a technician's form opened before a rename and sent whole is refused,
// one that sends only its changes lands with the rename standing; a job done under a level since dropped is edited with
// it kept. Another org's list counts for nothing, and its rows are as seeded at the end.
//
// The auth mock fakes the SIGN-IN only; every handler, gate and query is the real one.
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
            return { userId: event.headers['x-test-user'], orgId, userRole: event.headers['x-test-role'] || 'Admin', managedReps: [], error: null };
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

const FN = {};
for (const name of ['dispatch-jobs', 'dispatch-technicians', 'settings']) FN[name] = (await import(`../../netlify/functions/${name}.mjs`)).handler;
const { putSeam } = await import('../../netlify/functions/settings.mjs');   // the same module the handler is: its write's seam
const { db } = await import('../../db/index.js');
const { settings, dispatchTechnicians, dispatchCustomers, dispatchJobs, dispatchJobStatusHistory, auditLog } = await import('../../db/schema.js');
const { eq, inArray } = await import('drizzle-orm');

// ORG NAMESPACE: this file owns 'itest_license_writes_*' — its two orgs and every row id it writes — and only this file
// writes to it (guide §18b25).
const A = 'itest_license_writes_A', B = 'itest_license_writes_B';
const ORGS = [A, B];
const ID = (s) => 'itest_lw_' + s;
const ADMIN = 'clerk_itest_license_writes_admin';
const OWN = ['Rookie', 'Pro', 'Journeyman'];   // org A's own list; org B saved none (the defaults)
const TEMPLATES = [{ id: 'tp_held', name: 'Held', minLicense: 'Senior' }, { id: 'tp_pro', name: 'Pro job', minLicense: 'Pro' }];
const pick = 'is not one of your licence levels — pick one from the list.';
const words = (name) => `"${name}" ${pick}`;

const call = async (name, method, body, qs, { org = A, role = 'Admin' } = {}) => {
    const res = await FN[name]({
        httpMethod: method,
        headers: { 'x-test-org': org, 'x-test-role': role, 'x-test-user': ADMIN, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        queryStringParameters: qs || {},
    }, {}, () => {});
    let parsed = {};
    try { parsed = JSON.parse(res.body || '{}'); } catch { /* not JSON */ }
    return { status: res.statusCode, body: parsed };
};
const one = async (table, id) => (await db.select().from(table).where(eq(table.id, id)))[0];
const extra = async (org = A) => (await db.select().from(settings).where(eq(settings.orgId, org)))[0]?.extra;
const refused = (r, name, field, why) => assert.deepEqual([r.status, r.body], [400, { error: words(name), field }], why || name);

const TABLES = [dispatchJobStatusHistory, dispatchJobs, dispatchCustomers, dispatchTechnicians, auditLog, settings];
const clear = async () => { for (const t of TABLES) await db.delete(t).where(inArray(t.orgId, ORGS)); };
const B_TABLES = { dispatchTechnicians, dispatchJobs, settings };
const bRows = async () => {
    const out = {};
    for (const [n, t] of Object.entries(B_TABLES)) out[n] = (await db.select().from(t).where(eq(t.orgId, B))).sort((x, y) => x.id.localeCompare(y.id));
    return out;
};
let bSeeded;

before(async () => {
    await clear();
    await db.insert(settings).values([
        // The settings row's id is its org's, as the settings PUT writes it.
        { id: A, orgId: A, extra: { dispatchEnabled: true, dispatchLicenses: OWN, dispatchJobTemplates: TEMPLATES } },
        { id: B, orgId: B, extra: { dispatchEnabled: true } },
    ]);
    await db.insert(dispatchCustomers).values([{ id: ID('cu'), orgId: A, name: 'Writes Customer' }, { id: ID('cu_b'), orgId: B, name: 'B Customer' }]);
    await db.insert(dispatchTechnicians).values([
        // Held before §0.325: a level the list lacks, and one renamed below.
        { id: ID('t_old'), orgId: A, firstName: 'Old', lastName: 'Level', licenseLevel: 'Master', phone: '100' },
        { id: ID('t_jm'), orgId: A, firstName: 'Jo', lastName: 'Journey', licenseLevel: 'Journeyman', phone: '200', workingHours: { mon: { start: '08:00', end: '17:00' } } },
        { id: ID('t_b'), orgId: B, firstName: 'Bo', lastName: 'B', licenseLevel: 'Master' },
    ]);
    await db.insert(dispatchJobs).values([
        { id: ID('j_done'), orgId: A, customerId: ID('cu'), title: 'Done under Master', status: 'completed', minLicense: 'Master' },
        { id: ID('j_b'), orgId: B, customerId: ID('cu_b'), title: 'B job', minLicense: 'Master' },
    ]);
    bSeeded = await bRows();
});
after(clear);

test("a technician's level named on a create is one of the org's, exactly; none is a pick; another org's list counts for nothing", async () => {
    const make = (x, licenseLevel, org = A) => call('dispatch-technicians', 'POST', { id: ID(x), firstName: 'New', lastName: x, ...(licenseLevel === undefined ? {} : { licenseLevel }) }, undefined, { org });
    for (const [x, level] of [['n_off', 'Senior'], ['n_case', 'pro'], ['n_default', 'Master']]) {
        refused(await make(x, level), level, 'licenseLevel', `${level}: A's own list has no such level (the defaults are not A's)`);
        assert.equal(await one(dispatchTechnicians, ID(x)), undefined, 'nothing written');
    }
    const odd = await make('n_odd', 7);
    assert.deepEqual([odd.status, odd.body], [400, { error: 'Pick a licence level from the list.', field: 'licenseLevel' }]);
    let r = await make('n_pro', 'Pro');
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal((await one(dispatchTechnicians, ID('n_pro'))).licenseLevel, 'Pro');
    for (const [x, none] of [['n_none', undefined], ['n_null', null], ['n_blank', '']]) {
        r = await make(x, none);
        assert.equal(r.status, 201, `${JSON.stringify(none)}: ${JSON.stringify(r.body)}`);
    }
    // Org B saved no list: the defaults are its levels, and A's own are none of them.
    refused(await make('n_b_pro', 'Pro', B), 'Pro', 'licenseLevel');
    r = await make('n_b_master', 'Master', B);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    await db.delete(dispatchTechnicians).where(eq(dispatchTechnicians.id, ID('n_b_master')));
});

test('an edit: the level held stands, named or not; one named anew is asked; a refused edit writes none of its fields', async () => {
    const put = (x, body, org = A) => call('dispatch-technicians', 'PUT', body, { id: ID(x) }, { org });
    // 'Master' is off A's list: held, it stands — named as held, or left out.
    let r = await put('t_old', { licenseLevel: 'Master', phone: '101' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    r = await put('t_old', { phone: '102' });
    assert.deepEqual([r.status, (await one(dispatchTechnicians, ID('t_old'))).licenseLevel, (await one(dispatchTechnicians, ID('t_old'))).phone], [200, 'Master', '102']);
    // Named anew: off the list refused, nothing of the edit written.
    refused(await put('t_old', { licenseLevel: 'Senior', phone: '103' }), 'Senior', 'licenseLevel');
    assert.deepEqual([(await one(dispatchTechnicians, ID('t_old'))).licenseLevel, (await one(dispatchTechnicians, ID('t_old'))).phone], ['Master', '102'], 'nothing written');
    // Moved to a listed level, then to none: each lands — and the old level, no longer held, is asked again.
    assert.equal((await put('t_old', { licenseLevel: 'Pro' })).status, 200);
    assert.equal((await one(dispatchTechnicians, ID('t_old'))).licenseLevel, 'Pro');
    refused(await put('t_old', { licenseLevel: 'Master' }), 'Master', 'licenseLevel', 'a level once held, named again');
    assert.equal((await put('t_old', { licenseLevel: '' })).status, 200);
    assert.equal((await one(dispatchTechnicians, ID('t_old'))).licenseLevel, '');
    // Another org's technician by its id: not found, whatever level it names; B's row untouched.
    assert.equal((await put('t_b', { licenseLevel: 'Pro' })).status, 404);
});

test("a technician form opened before a rename: sent whole it is refused, the rename standing; its changes alone land", async () => {
    // The form as the screen took it: the row as the GET answers it.
    const opened = (await call('dispatch-technicians', 'GET')).body.technicians.find((t) => t.id === ID('t_jm'));
    assert.equal(opened.licenseLevel, 'Journeyman');
    // Another member renames 'Journeyman' in Settings → Dispatch → Skills (§0.324): the technician is carried.
    const renamed = await call('settings', 'PUT', { dispatchLicenses: ['Rookie', 'Pro', { name: 'Journeyperson', was: 'Journeyman' }] });
    assert.equal(renamed.status, 200, JSON.stringify(renamed.body));
    assert.equal((await one(dispatchTechnicians, ID('t_jm'))).licenseLevel, 'Journeyperson');
    // The old form, sent whole (the screen before §0.325): its old name named anew — refused, the rename stands.
    refused(await call('dispatch-technicians', 'PUT', { ...opened, phone: '201' }, { id: ID('t_jm') }), 'Journeyman', 'licenseLevel');
    let row = await one(dispatchTechnicians, ID('t_jm'));
    assert.deepEqual([row.licenseLevel, row.phone], ['Journeyperson', '200'], 'nothing written');
    // The form as it sends now: the phone alone — it lands; the level and the working week as stored.
    const r = await call('dispatch-technicians', 'PUT', { id: ID('t_jm'), phone: '201' }, { id: ID('t_jm') });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    row = await one(dispatchTechnicians, ID('t_jm'));
    assert.deepEqual([row.licenseLevel, row.phone, row.workingHours], ['Journeyperson', '201', { mon: { start: '08:00', end: '17:00' } }]);
    assert.equal(r.body.technician.licenseLevel, 'Journeyperson', 'the answer the form takes holds the new name');
});

test("a job's minimum: named on a create, one of the org's; on an office edit, the one held stands — a job done under a level since dropped too", async () => {
    const make = (x, minLicense, org = A) => call('dispatch-jobs', 'POST', { id: ID(x), customerId: org === A ? ID('cu') : ID('cu_b'), title: x, ...(minLicense === undefined ? {} : { minLicense }) }, undefined, { org });
    refused(await make('jn_off', 'Senior'), 'Senior', 'minLicense');
    refused(await make('jn_default', 'Master'), 'Master', 'minLicense', "the defaults are not A's levels");
    assert.equal(await one(dispatchJobs, ID('jn_off')), undefined, 'nothing written');
    let r = await make('jn_pro', 'Pro');
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal((await one(dispatchJobs, ID('jn_pro'))).minLicense, 'Pro');
    for (const [x, none] of [['jn_none', undefined], ['jn_null', null], ['jn_blank', '']]) {
        r = await make(x, none);
        assert.equal(r.status, 201, `${JSON.stringify(none)}: ${JSON.stringify(r.body)}`);
    }
    refused(await make('jn_b_pro', 'Pro', B), 'Pro', 'minLicense');
    assert.equal(await one(dispatchJobs, ID('jn_b_pro')), undefined, 'nothing written in B');
    // An office edit: the job done under 'Master' (off A's list) keeps it, named or not.
    const put = (x, body) => call('dispatch-jobs', 'PUT', body, { id: ID(x) });
    r = await put('j_done', { completionNotes: 'Signed off' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    r = await put('j_done', { minLicense: 'Master', techNotes: 'kept' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await one(dispatchJobs, ID('j_done'))).minLicense, 'Master');
    // Named anew: asked.
    refused(await put('jn_pro', { minLicense: 'Senior', title: 'Moved' }), 'Senior', 'minLicense');
    let row = await one(dispatchJobs, ID('jn_pro'));
    assert.deepEqual([row.minLicense, row.title], ['Pro', 'jn_pro'], 'nothing written');
    r = await put('jn_pro', { minLicense: 'Rookie' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    r = await put('jn_pro', { minLicense: null });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    row = await one(dispatchJobs, ID('jn_pro'));
    assert.equal(row.minLicense, null);
    assert.equal((await put('j_b', { minLicense: 'Pro' })).status, 404, "another org's job: not found");
});

test("a job template's minimum named anew is one of the levels as the save leaves them; a held one stands; none is a pick", async () => {
    const save = (body) => call('settings', 'PUT', body);
    const stored = (await extra()).dispatchJobTemplates;
    // As stored: 'Senior' (off the list) is held, and stands.
    let r = await save({ dispatchJobTemplates: stored });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    // A new template: none is a pick; a level the list lacks is refused, naming the template; nothing written.
    r = await save({ dispatchJobTemplates: [...stored, { id: 'tp_new', name: 'New', minLicense: '' }] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const now = (await extra()).dispatchJobTemplates;
    r = await save({ dispatchJobTemplates: [...now, { id: 'tp_bad', name: 'Bad', minLicense: 'Senior' }] });
    assert.deepEqual([r.status, r.body.error, r.body.field], [400, `Job template "Bad": ${words('Senior')}`, 'dispatchJobTemplates']);
    r = await save({ dispatchJobTemplates: now.map((t) => (t.id === 'tp_pro' ? { ...t, minLicense: 'Master' } : t)) });
    assert.deepEqual([r.status, r.body.error], [400, `Job template "Pro job": ${words('Master')}`], 'moved off the list');
    assert.deepEqual((await extra()).dispatchJobTemplates, now, 'nothing written');
    // The levels as the save leaves them: a level the same save adds is a pick.
    r = await save({ dispatchLicenses: [...(await extra()).dispatchLicenses, 'Principal'], dispatchJobTemplates: now.map((t) => (t.id === 'tp_new' ? { ...t, minLicense: 'Principal' } : t)) });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await extra()).dispatchJobTemplates.find((t) => t.id === 'tp_new').minLicense, 'Principal');
});

test('a templates save and a licence drop at once: each met in its write by what the other wrote — never a template on a level the list lost', async () => {
    // The review: each save's licence check reads the other key without writing it; the write now compares that key's token too,
    // and a save met there is tried again on a fresh read — refused there in words.
    const save = (body) => call('settings', 'PUT', body);
    const stored = (await extra()).dispatchJobTemplates;
    assert.equal((await save({ dispatchLicenses: [...(await extra()).dispatchLicenses, 'Temp'] })).status, 200);
    const withTemp = (await extra()).dispatchLicenses;
    // A template naming 'Temp' is saved while another member drops 'Temp' (no holder yet): the drop lands in between.
    let landedBetween = 0;
    putSeam.beforeWrite = async () => { putSeam.beforeWrite = null; const d = await save({ dispatchLicenses: withTemp.filter((l) => l !== 'Temp') }); assert.equal(d.status, 200, JSON.stringify(d.body)); landedBetween++; };
    let r;
    try { r = await save({ dispatchJobTemplates: [...stored, { id: 'tp_temp', name: 'Temp job', minLicense: 'Temp' }] }); } finally { putSeam.beforeWrite = null; }
    assert.equal(landedBetween, 1, 'the drop landed between the read and the write');
    assert.deepEqual([r.status, r.body.error, r.body.field], [400, `Job template "Temp job": ${words('Temp')}`, 'dispatchJobTemplates'], `REGRESSION: a template saved on a level dropped meanwhile — ${JSON.stringify(r.body)}`);
    assert.ok(!(await extra()).dispatchLicenses.includes('Temp'), 'the drop stands');
    assert.deepEqual((await extra()).dispatchJobTemplates, stored, 'no template on the dropped level');
    // The other way: 'Later' dropped while a template naming it is saved: the template lands in between; the drop is refused, naming it.
    assert.equal((await save({ dispatchLicenses: [...(await extra()).dispatchLicenses, 'Later'] })).status, 200);
    const withLater = (await extra()).dispatchLicenses;
    putSeam.beforeWrite = async () => { putSeam.beforeWrite = null; const t = await save({ dispatchJobTemplates: [...stored, { id: 'tp_later', name: 'Later job', minLicense: 'Later' }] }); assert.equal(t.status, 200, JSON.stringify(t.body)); landedBetween++; };
    try { r = await save({ dispatchLicenses: withLater.filter((l) => l !== 'Later') }); } finally { putSeam.beforeWrite = null; }
    assert.equal(landedBetween, 2, 'the template landed between the read and the write');
    assert.deepEqual([r.status, r.body.code, r.body.field], [409, 'inUse', 'dispatchLicenses'], `REGRESSION: a level dropped while a template saved meanwhile holds it — ${JSON.stringify(r.body)}`);
    assert.ok((await extra()).dispatchLicenses.includes('Later'), 'the held level stays');
    assert.equal((await extra()).dispatchJobTemplates.find((t) => t.id === 'tp_later').minLicense, 'Later');
});

test("org B's rows are as seeded", async () => {
    assert.deepEqual(await bRows(), bSeeded);
});
