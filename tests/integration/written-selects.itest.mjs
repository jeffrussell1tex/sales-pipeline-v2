// tests/integration/written-selects.itest.mjs
// §0.327 against the real test database (OPEN_ITEMS "Left by §0.320" (f); Jeff, 3 Dec: "The written three", "Show it,
// refuse save", "Ask before saving"). Three writes that stored what the screen misread:
//   - an automation whose trigger was switched kept a condition on a field its new events do not carry (the rule never
//     ran), and a condition could name an operator the engine reads as a match on every event — now refused naming the
//     condition, nothing written; a rule stored that way before stands while its trigger does; the toggle reads nothing;
//   - an approval tier holding a role off the approving roles, or a person by anything but an app id, was stored as no
//     approver — the band opened — now refused naming the tier, nothing written, never cleared;
//   - a job type's category named anew that the categories lack was stored — now refused naming the type; one a type holds
//     stands; a category dropped by another save between this one's read and write is met in the write.
// Another org's rule and settings are untouched.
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
for (const name of ['automations', 'settings']) FN[name] = (await import(`../../netlify/functions/${name}.mjs`)).handler;
const { putSeam } = await import('../../netlify/functions/settings.mjs');   // the same module the handler is: its write's seam
const { db } = await import('../../db/index.js');
const { settings, automations, auditLog } = await import('../../db/schema.js');
const { eq, inArray } = await import('drizzle-orm');

// ORG NAMESPACE: this file owns 'itest_wselects_*' — its two orgs and every row id it writes — and only this file writes
// to it (guide §18b25).
const A = 'itest_wselects_A', B = 'itest_wselects_B';
const ORGS = [A, B];
const ID = (s) => 'itest_ws_' + s;
const ADMIN = 'clerk_itest_wselects_admin';
const CATS = [{ id: 'cat_hvac', name: 'HVAC' }, { id: 'cat_pl', name: 'Plumbing' }, { id: 'cat_free', name: 'Solar' }];   // no type is on Solar
const TYPES = [{ id: 'jt_held', name: 'Held', categoryId: 'cat_gone' }, { id: 'jt_tune', name: 'Tune-up', categoryId: 'cat_hvac' }];
const TIERS = [{ id: 't1', label: 'Rep', maxDiscount: 0.1 }, { id: 't2', label: 'VP band', maxDiscount: 1, approverRole: 'VP' }];
const offField = (n, label) => `Condition ${n}: ${label} is not a field of this trigger — pick another field or remove the condition.`;
const catWords = (name) => `Job type "${name}": its category is not one of your job categories — pick one from the list, or All categories.`;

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
const rule = async (id) => (await db.select().from(automations).where(eq(automations.id, id)))[0];
const rulesOf = async (org = A) => db.select().from(automations).where(eq(automations.orgId, org));
const extra = async (org = A) => (await db.select().from(settings).where(eq(settings.orgId, org)))[0]?.extra;
const save = (body) => call('settings', 'PUT', body);
// Figures stored before §0.409 (as a restore lands them): A's own, and B's — which excuse nothing of A's.
const PUSH = (id, amount, name = 'Push') => ({ id: ID(id), name, type: 'pct', amount, active: true });
const FIGURES = {
    A: { spiffs: [PUSH('spf_held', 150)], quotaData: { commissionTiers: [{ minPercent: 0, maxPercent: 50, rate: 150 }] }, kpiThresholds: [{ k: 'Held', good: 1, ok: 2, poor: 3, reverse: false }], leadConvBenchmarks: [{ source: 'Held', good: 10, avg: 40, poor: 5 }] },
    B: { spiffs: [PUSH('spf_b', 300)], quotaData: { commissionTiers: [{ minPercent: 0, maxPercent: 50, rate: 300 }] }, kpiThresholds: [{ k: 'B only', good: 1, ok: 2, poor: 3, reverse: false }], leadConvBenchmarks: [{ source: 'B only', good: 10, avg: 40, poor: 5 }] },
};

const TABLES = [automations, auditLog, settings];
const clear = async () => { for (const t of TABLES) await db.delete(t).where(inArray(t.orgId, ORGS)); };
const bRows = async () => ({
    automations: (await rulesOf(B)).sort((x, y) => x.id.localeCompare(y.id)),
    settings: await db.select().from(settings).where(eq(settings.orgId, B)),
});
let bSeeded;

const RULE = (id, org, triggerEvent, conditions) => ({
    id: ID(id), orgId: org, name: id, triggerEvent, conditions, active: true, runCount: 0,
    actions: [{ type: 'create_task', params: { title: 'Follow up', dueOffsetDays: 1, priority: 'Medium' } }],
});

before(async () => {
    await clear();
    await db.insert(settings).values([
        // Stored before §0.327 (as a restore lands them): a tier on 'VP', a type on a category the list lacks.
        { id: A, orgId: A, extra: { approvalRouting: 'role', approvalTiers: TIERS, dispatchTrades: CATS, dispatchJobTypes: TYPES, ...FIGURES.A } },
        { id: B, orgId: B, extra: { approvalRouting: 'role', approvalTiers: TIERS, dispatchTrades: [], dispatchJobTypes: TYPES, ...FIGURES.B } },
    ]);
    await db.insert(automations).values([
        RULE('deal', A, 'opportunity.stage_changed', [{ field: 'to_stage', operator: 'eq', value: 'Won' }]),
        // Stored before §0.327: a lead rule's condition on Stage, with an operator the engine does not know.
        RULE('held', A, 'lead.created', [{ field: 'stage', operator: 'like', value: 'x' }]),
        RULE('b', B, 'opportunity.stage_changed', [{ field: 'to_stage', operator: 'eq', value: 'Won' }]),
    ]);
    bSeeded = await bRows();
});
after(clear);

test("an automation's create: a condition its trigger's events do not carry, or an operator the engine does not know, refused — nothing written", async () => {
    const make = (name, conditions) => call('automations', 'POST', { name, triggerEvent: 'lead.created', conditions, actions: [{ type: 'create_task', params: { title: 'T' } }] });
    const before = (await rulesOf()).length;
    let r = await make('off field', [{ field: 'email', operator: 'contains', value: '@' }, { field: 'stage', operator: 'eq', value: 'Won' }]);
    assert.deepEqual([r.status, r.body], [400, { error: offField(2, 'Stage'), field: 'conditions' }], 'REGRESSION: stored, and the rule never ran');
    r = await make('off op', [{ field: 'email', operator: 'like', value: '@' }]);
    assert.deepEqual([r.status, r.body], [400, { error: 'Condition 1: "like" is not an operator — pick one.', field: 'conditions' }], 'REGRESSION: the engine read every lead as a match');
    r = await make('no list', 'email');
    assert.deepEqual([r.status, r.body], [400, { error: 'Conditions must be a list.', field: 'conditions' }], 'REGRESSION: coerced to none — a rule on every event');
    assert.equal((await rulesOf()).length, before, 'nothing written');
    r = await make('fine', [{ field: 'email', operator: 'gte', value: 'a' }]);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual((await rule(r.body.automation.id)).conditions, [{ field: 'email', operator: 'gte', value: 'a' }]);
    r = await make('none', undefined);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual((await rule(r.body.automation.id)).conditions, [], 'none sent is none');
    // (The review) A trigger named after an Object.prototype key is no trigger: refused in words, never a 500.
    // The record's owner is a member of this org (§0.429): another org's, or no one's, is refused.
    r = await make('owner', [{ field: 'owner_id', operator: 'eq', value: 'usr_x' }]);
    assert.deepEqual([r.status, r.body.field], [404, 'conditions'], JSON.stringify(r.body));
    r = await make('any owner', [{ field: 'owner_id', operator: 'exists', value: '' }]);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const proto = await call('automations', 'POST', { name: 'proto', triggerEvent: 'constructor', conditions: [{ field: 'x', operator: 'eq' }], actions: [{ type: 'create_task', params: { title: 'T' } }] });
    assert.deepEqual([proto.status, proto.body], [400, { error: 'That is not a trigger an automation runs on — pick one from the list.', field: 'triggerEvent' }], `REGRESSION (the review): ${JSON.stringify(proto.body)}`);
});

test("a trigger switched asks every condition anew; a rule stored that way before stands while its trigger does; the toggle reads nothing", async () => {
    const put = (body, org = A) => call('automations', 'PUT', body, undefined, { org });
    // The deal rule's condition is on New stage: a switch to a lead trigger, its conditions as the editor kept them.
    let r = await put({ id: ID('deal'), name: 'deal', triggerEvent: 'lead.created', conditions: [{ field: 'to_stage', operator: 'eq', value: 'Won' }] });
    assert.deepEqual([r.status, r.body], [400, { error: offField(1, 'New stage'), field: 'conditions' }], 'REGRESSION: the switch kept a condition the new events lack');
    r = await put({ id: ID('deal'), triggerEvent: 'lead.created' });
    assert.deepEqual([r.status, r.body.field], [400, 'conditions'], 'the trigger alone: the stored conditions judged under it');
    assert.deepEqual([(await rule(ID('deal'))).triggerEvent, (await rule(ID('deal'))).name], ['opportunity.stage_changed', 'deal'], 'nothing written');
    r = await put({ id: ID('deal'), triggerEvent: 'lead.created', conditions: [] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([(await rule(ID('deal'))).triggerEvent, (await rule(ID('deal'))).conditions], ['lead.created', []]);
    // Stored before the check: edited as it is, its value changed, under its own trigger.
    r = await put({ id: ID('held'), name: 'held renamed', triggerEvent: 'lead.created', conditions: [{ field: 'stage', operator: 'like', value: 'y' }] });
    assert.equal(r.status, 200, `held: stands — ${JSON.stringify(r.body)}`);
    assert.deepEqual((await rule(ID('held'))).conditions, [{ field: 'stage', operator: 'like', value: 'y' }]);
    // A second condition on the held field is held too; a field it does not hold is asked.
    r = await put({ id: ID('held'), conditions: [{ field: 'stage', operator: 'like', value: 'y' }, { field: 'stage', operator: 'eq', value: 'z' }, { field: 'owner', operator: 'eq' }] });
    assert.deepEqual([r.status, r.body.error], [400, offField(3, 'owner')]);
    // The toggle: no trigger, no conditions — lands, the held condition kept.
    r = await put({ id: ID('held'), active: false });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([(await rule(ID('held'))).active, (await rule(ID('held'))).conditions[0].operator], [false, 'like']);
    // Another org's rule by its id: not found, nothing read or written of it.
    r = await put({ id: ID('b'), triggerEvent: 'lead.created', conditions: [] });
    assert.equal(r.status, 404, JSON.stringify(r.body));
    r = await put({ id: ID('nope'), conditions: [] });
    assert.equal(r.status, 404);
});

test("an approval tier's role off the approving roles: refused naming the tier, never stored as none — a mode saved alone too", async () => {
    const VP = 'Tier "VP band": "VP" is not a role that approves quotes — choose Manager, Admin or No approval needed.';
    let r = await save({ approvalRouting: 'role', approvalTiers: TIERS });
    assert.deepEqual([r.status, r.body.error, r.body.field], [400, VP, 'approvalTiers'], 'REGRESSION: stored with no approver — the band needed none');
    r = await save({ approvalRouting: 'role' });
    assert.deepEqual([r.status, r.body.error], [400, VP], 'the stored tiers, judged by the mode saved');
    assert.deepEqual((await extra()).approvalTiers, TIERS, 'nothing written');
    r = await save({ approvalRouting: 'role', approvalTiers: [TIERS[0], { ...TIERS[1], approverRole: 'Manager', backupRole: 'CFO' }] });
    assert.deepEqual([r.status, r.body.error], [400, 'Tier "VP band": the backup "CFO" is not a role that approves quotes — choose Manager, Admin or No backup.']);
    r = await save({ approvalRouting: 'person', approvalTiers: [TIERS[0], { id: 't2', label: 'VP band', maxDiscount: 1, approverUserId: 'user_clerk_not_app' }] });
    assert.deepEqual([r.status, r.body.error], [400, 'Tier "VP band": its approver is not a member of this workspace — choose an approver, or No approval needed.']);
    assert.deepEqual([(await extra()).approvalRouting, (await extra()).approvalTiers], ['role', TIERS], 'nothing written');
    // Chosen: lands as chosen; the backup equal to the approver dropped as before.
    r = await save({ approvalRouting: 'role', approvalTiers: [TIERS[0], { ...TIERS[1], approverRole: 'Admin', backupRole: 'Admin' }] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual((await extra()).approvalTiers.map((t) => [t.id, t.approverRole, t.backupRole]), [['t1', null, null], ['t2', 'Admin', null]]);
});

test("a job type's category named anew is one of the categories the save leaves; the one a type holds stands; a drop met in the write", async () => {
    let r = await save({ dispatchTrades: CATS, dispatchJobTypes: [...TYPES, { id: 'jt_new', name: 'New', categoryId: 'cat_gone' }] });
    assert.deepEqual([r.status, r.body], [400, { error: catWords('New'), field: 'dispatchJobTypes' }], 'REGRESSION: the composer kept a removed category and Add stored it');
    // A new type on a category this save removes: no category, in its own words — before the drop itself is judged, which
    // Tune-up, holding it, refuses since §0.410 (list-holds.itest.mjs; the page nulls them as it removes one).
    r = await save({ dispatchTrades: [CATS[1]], dispatchJobTypes: [...TYPES, { id: 'jt_coil', name: 'Coil', categoryId: 'cat_hvac' }] });
    assert.deepEqual([r.status, r.body.error], [400, catWords('Coil')], 'a category this save removes is no category');
    assert.deepEqual([(await extra()).dispatchTrades, (await extra()).dispatchJobTypes], [CATS, TYPES], 'nothing written');
    r = await save({ dispatchJobTypes: [{ ...TYPES[0], name: 'Held renamed' }, TYPES[1], { id: 'jt_pl', name: 'Leak', categoryId: 'cat_pl' }, { id: 'jt_any', name: 'Any', categoryId: null }] });
    assert.equal(r.status, 200, `held stands, listed ones land — ${JSON.stringify(r.body)}`);
    assert.deepEqual((await extra()).dispatchJobTypes.map((t) => [t.id, t.categoryId]), [['jt_held', 'cat_gone'], ['jt_tune', 'cat_hvac'], ['jt_pl', 'cat_pl'], ['jt_any', null]]);
    // A types-alone save naming Solar, while another member drops Solar between its read and its write: the write
    // compares the categories' token, and the save, read again, is refused — never a type left on a dropped category.
    const typesNow = (await extra()).dispatchJobTypes;
    let between = 0;
    putSeam.beforeWrite = async () => { putSeam.beforeWrite = null; const d = await save({ dispatchTrades: CATS.slice(0, 2) }); assert.equal(d.status, 200, JSON.stringify(d.body)); between++; };
    try { r = await save({ dispatchJobTypes: [...typesNow, { id: 'jt_pl2', name: 'Panels', categoryId: 'cat_free' }] }); } finally { putSeam.beforeWrite = null; }
    assert.equal(between, 1, 'the drop landed between the read and the write');
    assert.deepEqual([r.status, r.body.error], [400, catWords('Panels')], `REGRESSION: a type saved on a category dropped meanwhile — ${JSON.stringify(r.body)}`);
    assert.ok(!(await extra()).dispatchJobTypes.some((t) => t.id === 'jt_pl2'), 'not written');
});

test("a SPIFF's, a commission tier's, a KPI's or a benchmark's figures out of range: refused, the row unchanged; this org's stored ones stand beside a good edit, another org's excuse nothing (state §0.409)", async () => {
    const figures = async () => { const x = await extra(); return Object.fromEntries(Object.keys(FIGURES.A).map((k) => [k, x[k]])); };
    const bad = [
        [{ spiffs: [PUSH('spf_held', 200)] }, 'SPIFF "Push": a percent of revenue must be a number from 0 to 100.', 'spiffs'],
        [{ quotaData: { commissionTiers: [{ minPercent: 50, maxPercent: 20, rate: 5 }] } }, 'Commission tier 1: the maximum must be a number above the minimum.', 'quotaData'],
        [{ kpiThresholds: [{ ...FIGURES.A.kpiThresholds[0], reverse: true, poor: '' }] }, 'KPI "Held": Poor must be a number.', 'kpiThresholds'],
        [{ leadConvBenchmarks: [...FIGURES.A.leadConvBenchmarks, { source: 'held', good: 9, avg: 5, poor: 1 }] }, 'Held is listed more than once — keep one row for it.', 'leadConvBenchmarks'],
        // Org B's stored rows, named by org A: read as new.
        [{ spiffs: FIGURES.B.spiffs }, 'SPIFF "Push": a percent of revenue must be a number from 0 to 100.', 'spiffs'],
        [{ quotaData: FIGURES.B.quotaData }, 'Commission tier 1: the rate must be a number from 0 to 100.', 'quotaData'],
        [{ kpiThresholds: FIGURES.B.kpiThresholds }, 'KPI "B only": Good > Ok > Poor required.', 'kpiThresholds'],
        [{ leadConvBenchmarks: FIGURES.B.leadConvBenchmarks }, 'B only: Good is below Average — raise Good, or lower Average.', 'leadConvBenchmarks'],
    ];
    for (const [body, error, field] of bad) {
        const r = await save(body);
        assert.deepEqual([r.status, r.body], [400, { error, field }], JSON.stringify(body));
    }
    assert.deepEqual(await figures(), FIGURES.A, 'nothing written');
    const next = {
        spiffs: [PUSH('spf_held', 150, 'Push renamed'), PUSH('spf_new', 5, 'New')],
        quotaData: { commissionTiers: [...FIGURES.A.quotaData.commissionTiers, { minPercent: 50, maxPercent: 999, rate: 8 }] },
        kpiThresholds: [{ ...FIGURES.A.kpiThresholds[0], unit: 'd' }, { k: 'New', good: 3, ok: 2, poor: 1, reverse: false }],
        leadConvBenchmarks: [...FIGURES.A.leadConvBenchmarks, { source: 'New', good: 9, avg: 5, poor: 1 }],
    };
    const r = await save(next);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(await figures(), next);
});

test("org B's rows are as seeded", async () => {
    assert.deepEqual(await bRows(), bSeeded);
});
