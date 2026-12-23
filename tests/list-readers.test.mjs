// A list a reader expects is read as one, whatever is stored or answered (state §0.409, guide §18b223). A restore, an old row
// or an outside service can hold anything where a list is meant: a territory rule that is null made every account save a 500,
// lead scoring rules that are no list lost a stranger's web-form lead, the holiday service's {} threw outside any answer.
// Each reader reads what it can and leaves the rest; the settings save refuses such a list named anew.
//
// RUNS the handlers on the gate engine's stand-in database (tests/gates/engine.mjs — nothing reaches a database or the network).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ask, load, ROOT } from './gates/engine.mjs';
import { scoreLead, computeEngagement, predictLead, DEFAULT_LEAD_SCORING } from '../netlify/functions/score-lead.mjs';

const G = globalThis.__gates;
const ME = { id: 'usr_me', name: 'Me Rep', role: 'Admin', active: true };
const run = async (f, { rows = {}, role = 'Admin', ...r }) => {
    const handler = await load(f);
    let res;
    const x = await ask(async (e, c) => (res = await handler(e, c)), f, { ...r, rows: (op) => (typeof rows === 'function' ? rows(op) : rows[op.table]) || [] }, role);
    return { status: x.status, body: JSON.parse(res?.body ?? 'null'), wrote: x.wrote, given: (kind, table) => G.ops.find((o) => o.kind === kind && o.table === table)?.given };
};
// The network, answered by the test: `answer(url)` returns { status, json } or throws.
const withFetch = async (answer, go) => {
    const real = globalThis.fetch, asked = [];
    globalThis.fetch = async (url, init) => { asked.push({ url: String(url), init }); return answer(String(url), init); };
    try { return { got: await go(), asked }; } finally { globalThis.fetch = real; }
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// ── lead scoring ─────────────────────────────────────────────────────────────
const LEAD = { title: 'CEO', source: 'Referral', status: 'Qualified', createdAt: '2026-12-01T12:00:00.000Z' };
const NOW = Date.parse('2026-12-22T12:00:00.000Z');
const RULE = { id: 'r', field: 'source', op: 'equals', value: 'Referral', points: 40, label: 'Referral' };

test('scoreLead: rules that are no list, or hold an entry that is no rule, score by the rules that are — never a throw', () => {
    for (const rules of [{}, 'abc', 7, [null], ['x', null]]) {
        const s = scoreLead(LEAD, { fit: { rules }, engagement: { rules } }, NOW, []);
        assert.deepEqual([s.leadScoreFit, s.leadScoreEngagement, s.score], [0, 0, 0], JSON.stringify(rules));
    }
    const s = scoreLead(LEAD, { fit: { rules: [null, RULE] }, engagement: { rules: ['x', RULE] } }, NOW, []);
    assert.deepEqual([s.leadScoreFit, s.leadScoreEngagement], [40, 40], 'the good rule still counts');
    assert.equal(computeEngagement(LEAD, { rules: [null, RULE] }, NOW).matched.length, 1);
});

test('scoreLead: a model missing its means, spreads or coefficients, or whose numbers make none, gives no probability, and the score stands', () => {
    const whole = { coefficients: [1, 0, 0, 0, 0], means: [0, 0, 0, 0, 0], stds: [1, 1, 1, 1, 1], bias: 0 };
    assert.equal(typeof predictLead(LEAD, [], whole, NOW), 'number');
    for (const model of [{ coefficients: [1] }, { ...whole, means: undefined }, { ...whole, stds: null }, { ...whole, coefficients: {} },
        { coefficients: [1], means: [], stds: [] }, { coefficients: [], means: [], stds: [] }, { ...whole, sourceWinRate: { Referral: 'x' }, coefficients: [0, 0, 0, 0, 1] }]) {
        assert.equal(predictLead(LEAD, [], model, NOW), null, JSON.stringify(model));
        const s = scoreLead(LEAD, { ...DEFAULT_LEAD_SCORING, predictive: { enabled: true, model } }, NOW, []);
        assert.ok(s.score > 0 && !('probability' in s.scoreBreakdown), JSON.stringify(model));
    }
});

test('scoreLead: an activity whose date is no day is passed over, and the readable one still counts', async () => {
    const rule = { id: 'c', op: 'event', event: 'Call', points: 20, decayHalfLifeDays: 30 };
    const bad = { type: 'Call', at: 'next week' }, good = { type: 'Call', at: '2026-12-22T12:00:00.000Z' };
    assert.deepEqual(computeEngagement(LEAD, { rules: [rule] }, NOW, [bad]), { score: 0, matched: [] });
    assert.equal(computeEngagement(LEAD, { rules: [rule] }, NOW, [bad, good]).score, 20);
    // A lead's save, scored by its stored activities: NaN in an integer column fails the write whole.
    const lead = { id: 'l1', orgId: 'org_a', ...LEAD, firstName: 'Lu', lastName: 'Lead', ownerId: null, assignedTo: null, score: 50 };
    const rows = (op) => (op.table === 'settings' ? [{ orgId: 'org_a', extra: { leadScoring: { engagement: { rules: [rule, RULE] } } } }] : op.table === 'users' ? [ME]
        : op.table === 'activities' ? [{ id: 'x1', orgId: 'org_a', leadId: 'l1', type: 'Call', date: 'next week' }] : op.table === 'leads' ? [op.kind === 'update' ? { ...lead, ...Object.fromEntries(Object.entries(op.given).filter(([, v]) => !v?.queryChunks)) } : lead] : []);
    const r = await run('leads', { method: 'PUT', body: { id: 'l1', phone: '5' }, rows });
    const given = r.given('update', 'leads');
    assert.deepEqual([r.status, given?.score, given?.leadScoreEngagement], [200, 40, 40], JSON.stringify(r.body));
});

test("the web form: a stranger's lead lands though the org's scoring rules cannot be read", async () => {
    const token = 'listReadersTokenAAAAAAAAAAAAAA01';
    for (const leadScoring of [{ fit: { rules: {} }, engagement: { rules: [null] } }, { ...DEFAULT_LEAD_SCORING, predictive: { enabled: true, model: { coefficients: [1] } } }]) {
        const rows = (op) => (op.table === 'settings' ? [{ orgId: 'org_a', extra: { webToLead: { enabled: true, token, source: 'Website' }, leadScoring } }] : op.table === 'leads' && op.kind === 'insert' ? [{ ...op.given }] : []);
        const r = await run('lead-intake', { method: 'POST', qs: { t: token }, headers: { 'content-type': 'application/json' }, body: { firstName: 'Ada', email: 'ada@example.com' }, rows, role: null });
        assert.equal(r.status, 201, JSON.stringify(r.body));
        assert.equal(r.given('insert', 'leads').firstName, 'Ada');
    }
});

// ── the territory rules ──────────────────────────────────────────────────────
const RULES = [null, 'x', { territory: 'East', contains: 5 }, { field: 'name', territory: 7, contains: 'west' }, { field: 'name', territory: 'Blank', contains: ' ' },
    { field: 'doNotContact', contains: 'x', territory: 'W' }, { field: 'customerTypes', contains: 'x', territory: 'W' }, { team: 'Old' }, { field: 'name', contains: 'WEST', territory: 'West', rep: 'Rae' }];

test('territory rules: one that is no rule is passed over, and the good one places the account — create, import and save', async () => {
    const stored = { id: 'a1', orgId: 'org_a', name: 'Acme West', accountTier: 'account', ownerId: 'usr_me', doNotContact: true, customerTypes: ['x'] };
    const rowsWith = (held) => (op) => (op.table === 'settings' ? [{ orgId: 'org_a', extra: { assignmentRules: RULES } }] : op.table === 'users' ? [ME]
        : op.table === 'accounts' ? (/insert|update/.test(op.kind) ? [].concat(op.given).map((g) => ({ ...stored, ...g })) : held) : []);
    const made = await run('accounts', { method: 'POST', body: { id: 'a9', name: 'New West', doNotContact: true, customerTypes: ['x'] }, rows: rowsWith([]) });
    assert.deepEqual([made.status, made.given('insert', 'accounts')?.assignedTerritory], [201, 'West'], JSON.stringify(made.body));
    const many = await run('accounts', { method: 'POST', body: [{ id: 'a9', name: 'New West', doNotContact: true }], rows: rowsWith([]) });
    assert.deepEqual([many.status, [].concat(many.given('insert', 'accounts'))[0]?.assignedTerritory], [201, 'West'], JSON.stringify(many.body));
    const saved = await run('accounts', { method: 'PUT', body: { id: 'a1', phone: '5' }, rows: rowsWith([stored]) });
    assert.deepEqual([saved.status, saved.body.account?.assignedTerritory], [200, 'West'], JSON.stringify(saved.body));
});

// ── the settings save ────────────────────────────────────────────────────────
const put = (body, extra = {}) => run('settings', { method: 'PUT', body, rows: (op) => (op.table === 'settings' ? [{ id: 's', orgId: 'org_a', extra }] : op.table === 'users' ? [ME] : []) });

test('a settings save: rules named anew that are no list of rules are refused naming the setting, nothing written', async () => {
    const lists = [{}, 'x', 5, [null], ['x'], [[]], [{ territory: 'W' }, null]];
    for (const bad of lists) {
        const a = await put({ assignmentRules: bad });
        assert.deepEqual([a.status, a.body, a.wrote], [400, { error: 'Assignment rules must be a list of rules.', field: 'assignmentRules' }, false], JSON.stringify(bad));
        for (const part of ['fit', 'engagement']) {
            const s = await put({ leadScoring: { ...DEFAULT_LEAD_SCORING, [part]: { max: 100, rules: bad } } });
            assert.deepEqual([s.status, s.body, s.wrote], [400, { error: `Lead scoring's ${part} rules must be a list of rules.`, field: 'leadScoring' }, false], `${part} ${JSON.stringify(bad)}`);
        }
    }
});

test('a settings save: good rules, none, and what the row already holds are taken', async () => {
    const old = { team: 'Old', label: 'By team' };
    for (const [body, extra] of [
        [{ assignmentRules: [{ field: 'name', contains: 'w', territory: 'West' }] }, {}],
        [{ assignmentRules: [old] }, {}],   // old team rules stored under this key: neither territory nor contains
        [{ assignmentRules: null }, {}], [{ assignmentRules: [] }, {}],
        [{ assignmentRules: {} }, { assignmentRules: {} }],
        [{ assignmentRules: [null, old] }, { assignmentRules: [null] }],   // no more such entries than it holds
        [{ leadScoring: DEFAULT_LEAD_SCORING }, {}], [{ leadScoring: null }, {}], [{ leadScoring: { enabled: false } }, {}],
        [{ leadScoring: { enabled: false, fit: { rules: {} } } }, { leadScoring: { fit: { rules: {} } } }],
        [{ leadScoring: { engagement: { rules: [RULE, null] } } }, { leadScoring: { engagement: { rules: [null] } } }],
    ]) {
        const r = await put(body, extra);
        assert.equal(r.status, 200, `${JSON.stringify(body)}: ${JSON.stringify(r.body)}`);
        assert.equal(r.wrote, true, JSON.stringify(body));
    }
    const more = await put({ assignmentRules: [null, null] }, { assignmentRules: [null] });
    assert.equal(more.status, 400, 'one more than it holds is named anew');
});

// ── the holiday service ──────────────────────────────────────────────────────
const NEW_YEAR = { date: '2026-01-01', name: "New Year's Day", types: ['Public'] }, JULY = { date: '2026-07-03', name: 'Independence Day', types: ['Public', 'Bank'] };
const holidays = (answer) => withFetch(answer, () => run('holidays', { method: 'GET', qs: { year: '2026' } }));

test('the holiday service: an answer that is no list is refused in words, and one with no holiday in it never empties the calendar', async () => {
    for (const raw of [{}, null, 'x', 7]) {
        const { got } = await holidays(() => json(raw));
        assert.deepEqual([got.status, got.body], [502, { error: 'Invalid response from holiday API' }], JSON.stringify(raw));
    }
    for (const raw of [[], [null], ['x'], [{ ...NEW_YEAR, types: ['Bank'] }], [{ ...NEW_YEAR, types: 'Public' }], [{ ...NEW_YEAR, date: 'bad' }], [{ ...NEW_YEAR, date: '2026-02-30' }], [{ ...NEW_YEAR, date: undefined }], [{ ...NEW_YEAR, date: '1/1/2026' }], [{ ...NEW_YEAR, date: '2026-01-01T00:00:00' }], [{ ...NEW_YEAR, name: ' ' }], [{ ...NEW_YEAR, name: 5 }]]) {
        const { got } = await holidays(() => json(raw));
        assert.deepEqual([got.status, got.body], [502, { error: 'The holiday service returned no public holidays for 2026.' }], JSON.stringify(raw));
    }
});

test('the holiday service: the good entries are answered in order, a bad one among them left out', async () => {
    const { got } = await holidays(() => json([JULY, null, { ...JULY, date: '2026-13-01' }, NEW_YEAR]));
    assert.deepEqual([got.status, got.body], [200, { year: 2026, holidays: [
        { date: 'Jan 1', name: "New Year's Day", source: 'US · Federal', type: 'observed' },
        { date: 'Jul 3', name: 'Independence Day', source: 'US · Federal', type: 'observed' },
    ] }]);
});

test('the holiday service is waited for 8 seconds, and one that never answers is refused in words', async () => {
    // A signal that never fires, and the time it was asked for: the test waits on no clock.
    const real = Object.getOwnPropertyDescriptor(AbortSignal, 'timeout'), limit = new AbortController().signal, waits = [];
    Object.defineProperty(AbortSignal, 'timeout', { ...real, value: (ms) => { waits.push(ms); return limit; } });
    try {
        const { got, asked } = await holidays(() => { throw new DOMException('timed out', 'TimeoutError'); });
        assert.deepEqual([got.status, got.body], [502, { error: 'Failed to reach holiday API' }]);
        assert.deepEqual(waits, [8000]);
        assert.equal(asked[0].init?.signal, limit, 'the fetch is the one bounded');
    } finally { Object.defineProperty(AbortSignal, 'timeout', real); }
});

// ── a deal's stage history, and a calendar's events ──────────────────────────
const sealed = async (text) => { process.env.SETTINGS_ENCRYPTION_KEY = 'list-readers'; try { return (await import(new URL('netlify/functions/crypto.mjs', ROOT).href)).encrypt(text); } finally { delete process.env.SETTINGS_ENCRYPTION_KEY; } };
const SECRET = { SETTINGS_ENCRYPTION_KEY: 'list-readers' };

test("a deal's stage history that is no list is told to Claude as none, and an entry that is no move left out", async () => {
    const key = await sealed('sk-own');
    const move = { prevStage: 'Discovery', stage: 'Proposal', date: '2026-12-01' };
    for (const [stageHistory, told] of [[{}, 'none'], ['x', 'none'], [['x', null, {}, ['a'], move], 'Discovery → Proposal on 2026-12-01'], [[move], 'Discovery → Proposal on 2026-12-01']]) {
        const deal = { id: 'd1', orgId: 'org_a', ownerId: 'usr_me', salesRep: 'Me Rep', stage: 'Proposal', opportunityName: 'D', arr: '100', createdDate: '2026-11-01', stageHistory };
        const rows = { opportunities: [deal], users: [ME], settings: [{ orgId: 'org_a', extra: { aiScoringEnabled: true, anthropicApiKey: key } }] };
        const { got, asked } = await withFetch(() => json({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"headline":"H","signals":[{"text":"S","sentiment":"warning"}],"recommendation":"Call"}' }] }), () => run('ai-score', { method: 'POST', body: { opportunityId: 'd1', forceRefresh: true }, env: SECRET, rows }));
        assert.equal(got.status, 200, `${JSON.stringify(stageHistory)}: ${JSON.stringify(got.body)}`);
        const prompt = JSON.parse(asked[0].init.body).messages[0].content;
        assert.ok(JSON.stringify(prompt).includes(`- Stage history: ${told}\\n`), JSON.stringify(stageHistory));
    }
});

test("a calendar: an entry that is no event is left out; an answer that is no list fails that connection alone", async () => {
    const token = await sealed('refresh');
    const rows = { user_calendar_connections: [{ id: 'c1', userId: 'user_me', orgId: 'org_a', provider: 'google', encryptedRefreshToken: token }, { id: 'c2', userId: 'user_me', orgId: 'org_a', provider: 'outlook', encryptedRefreshToken: token }] };
    const read = (google, outlook) => withFetch((url) => json(/token/.test(url) ? { access_token: 't' } : /googleapis/.test(url) ? google : outlook), () => run('calendar-events', { method: 'GET', qs: { calScope: 'user' }, env: SECRET, rows }));
    const G1 = { id: 'g1', start: { date: '2026-12-22' }, end: {} }, O1 = { id: 'o1', start: { dateTime: '2026-12-23T10:00:00' }, end: {} };
    const ids = async (...a) => { const { got } = await read(...a); return [got.status, got.body.connected, got.body.events.map((e) => e.id)]; };
    assert.deepEqual(await ids({ items: [null, G1] }, { value: ['x', O1] }), [200, true, ['g1', 'o1']]);
    // Never read as an empty calendar: the connection that failed is logged, by its provider.
    const failed = async (...a) => { const said = [], real = console.error; console.error = (...w) => said.push(w.join(' ')); try { return [await ids(...a), said.map((w) => /Failed to fetch (\w+)/.exec(w)?.[1])]; } finally { console.error = real; } };
    assert.deepEqual(await failed({ items: {} }, { value: [O1] }), [[200, true, ['o1']], ['google']]);
    assert.deepEqual(await failed({ items: [G1] }, { value: 'x' }), [[200, true, ['g1']], ['outlook']]);
    assert.deepEqual(await failed({}, {}), [[200, true, []], []]);
});
