// tests/quota-pace.test.mjs
//
// State §0.370, guide §18b184 — Actual and Pace, one health score, one Commit. Jeff (ANSWERS-2 Q7): "Can we show both
// tracks? Actual and Pace?"; 19 Dec: "First 14 days", "Behind pace", "14+ days in one stage", "One figure on both".
//
// Quota attainment was the quarter's wins over the WHOLE quarter's quota, so a rep exactly on track read 10% in week two
// and lost 25 health points for it. The health score was written out twice — Sales Manager's and the Monday digest's
// ("mirrors frontend logic") — and they had come apart: one rep read two scores on one morning. And Commit was $0 on Sales
// Manager where no call was typed, while Home showed that rep's commit deals and never the call a Manager had typed.
//
// THE GUARD: HP7 runs the two real places over one set of rows and holds them to one score.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import './gates/engine.mjs';   // the digest runs on the gate matrix's engine: no database, no network
import { currentQuarter } from '../src/utils/quarters.js';
import { currentFiscalYear } from '../src/utils/reportPeriod.js';
import { calendarDays, isoLocal, parseLocalDate } from '../src/utils/dateLocal.js';
import { laneReader, orgStages } from '../src/utils/stages.js';
import { EARLY_DAYS, BEHIND_PACE, daysGone, quotaDue, quotaDueOver, pacePctOf, paceOf, isBehindPace, paceWords, earlyWords } from '../src/utils/quotaPace.js';
import { T } from '../src/tokens.js';
import { STUCK_DAYS, HEALTH_WORDS, repHealth } from '../src/utils/repHealth.js';
import { commitOf, openCommitArr, bestCaseOf } from '../src/utils/forecastCall.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const requireHere = createRequire(import.meta.url);
const plus = (day, n) => { const d = parseLocalDate(day); d.setDate(d.getDate() + n); return isoLocal(d); };

// Q4 of FY2026, October to December: 92 days. The rep's plan 92,000 for it, so a day is 1,000.
const Q4 = { q: 4, fiscalYear: 2026, key: '2026-Q4', label: 'Q4 FY2026', from: '2026-10-01', to: '2026-12-31' };
const planOf = (quarters, months = null, year = 2026) => ({ quotaPlans: { [year]: { annual: quarters.reduce((a, b) => a + b, 0), quarters, months } } });
const REP = planOf([0, 50000, 60000, 92000]);

// ── The pace ─────────────────────────────────────────────────────────────────

test('QP1 daysGone: today counts, so the first day is 1 and the last is all of them; none before, all after; an unreadable day is none', () => {
    assert.deepEqual([daysGone(Q4, '2026-10-01'), daysGone(Q4, '2026-10-14'), daysGone(Q4, '2026-12-31')], [{ gone: 1, total: 92 }, { gone: 14, total: 92 }, { gone: 92, total: 92 }]);
    assert.deepEqual([daysGone(Q4, '2026-09-30'), daysGone(Q4, '2027-02-01')], [{ gone: 0, total: 92 }, { gone: 92, total: 92 }]);
    for (const [p, d] of [[Q4, null], [null, '2026-10-01'], [{ from: '', to: '' }, '2026-10-01']]) assert.deepEqual(daysGone(p, d), { gone: 0, total: 0 });
});

test('QP2 quotaDue: the share of the quarter\'s days gone; the whole quota on the last day; nothing before it, with no plan, or with another year\'s', () => {
    assert.equal(quotaDue(REP, Q4, '2026-10-01'), 1000, 'never a division by zero');
    assert.equal(quotaDue(REP, Q4, '2026-11-15'), 46000, 'day 46 of 92: half');
    assert.equal(quotaDue(REP, Q4, '2026-12-31'), 92000, 'the last day: Pace is the actual');
    for (const [m, p, d] of [[REP, Q4, '2026-09-30'], [{}, Q4, '2026-11-15'], [REP, { ...Q4, fiscalYear: 2025 }, '2026-11-15'], [REP, { ...Q4, q: 1, from: '2026-01-01', to: '2026-03-31' }, '2026-02-15']]) assert.equal(quotaDue(m, p, d), 0);
});

test('QP3 quotaDue by month: a ramp inside the quarter is paced by its own months — the finished ones whole, this one by days; a company by quarter, or a plan with no months, by the straight line', () => {
    const months = [0, 0, 0, 0, 0, 0, 0, 0, 0, 10000, 30000, 60000], ramp = planOf([0, 0, 0, 100000], months);
    const due = (day, opts = { byMonth: true }) => quotaDue(ramp, Q4, day, opts);
    assert.deepEqual([due('2026-10-31'), due('2026-11-15'), due('2026-11-30'), due('2026-12-31')], [10000, 25000, 40000, 100000]);
    assert.equal(due('2026-11-15', {}), 50000, 'set by quarter: half the quarter, half the quota');
    assert.equal(quotaDue(REP, Q4, '2026-11-15', { byMonth: true }), 46000, 'no months held');
    // A fiscal Q4 that runs over the year's end and through a February.
    const over = { q: 4, fiscalYear: 2026, from: '2026-12-01', to: '2027-02-28' };
    assert.deepEqual(['2026-12-31', '2027-01-31', '2027-02-14'].map((d) => quotaDue(ramp, over, d, { byMonth: true })), [10000, 40000, 70000]);
});

test('QP4 quotaDueOver: every member over every period — a year is its finished quarters whole and this one by days; pacePctOf never divides by nothing', () => {
    const year = [1, 2, 3, 4].map((q) => ({ q, fiscalYear: 2026, from: `2026-${['01', '04', '07', '10'][q - 1]}-01`, to: `2026-${['03-31', '06-30', '09-30', '12-31'][q - 1]}` }));
    assert.equal(quotaDueOver([REP, {}, REP], year, '2026-11-15'), 2 * (50000 + 60000 + 46000));
    assert.deepEqual([pacePctOf(23000, 46000), pacePctOf(0, 46000), pacePctOf(5, 0), pacePctOf(5, undefined)], [50, 0, null, null]);
});

test('QP5 paceOf and isBehindPace: shown from the first day, held against no one for 14, then from day 15; no plan and no quota this quarter told apart', () => {
    assert.equal(EARLY_DAYS, 14);
    assert.equal(BEHIND_PACE, 50);
    assert.deepEqual(paceOf(REP, 0, Q4, '2026-10-14'), { state: 'set', due: 14000, pacePct: 0, early: true });
    assert.deepEqual(paceOf(REP, 0, Q4, '2026-10-15'), { state: 'set', due: 15000, pacePct: 0, early: false });
    assert.deepEqual([isBehindPace(paceOf(REP, 0, Q4, '2026-10-14')), isBehindPace(paceOf(REP, 0, Q4, '2026-10-15'))], [false, true], 'Jeff, 19 Dec: "First 14 days"');
    const at = (won) => isBehindPace(paceOf(REP, won, Q4, '2026-11-15'));
    assert.deepEqual([at(22000), at(23000)], [true, false], 'below half of pace, not at it');
    const none = paceOf({}, 9, Q4, '2026-11-15'), zero = paceOf(planOf([1000, 0, 0, 0]), 9, Q4, '2026-11-15');
    assert.deepEqual([none, zero], [{ state: 'none', due: 0, pacePct: null, early: false }, { state: 'zero', due: 0, pacePct: null, early: false }]);
    assert.deepEqual([isBehindPace(none), isBehindPace(zero)], [false, false]);
    // A digest's row holds the plan in its profile, handed in as the member.
    assert.equal(paceOf(REP, 46000, Q4, '2026-11-15').pacePct, 100);
});

test('QP6 the words: a dash for none, the figure to 200, then "200%+"; the early sentence names the day and goes on day 15', () => {
    assert.deepEqual([paceWords(null), paceWords(undefined), paceWords(0), paceWords(200), paceWords(201)], ['—', '—', '0%', '200%', '200%+']);
    assert.equal(earlyWords(Q4, '2026-10-03'), 'Day 3 of 92 — too early to judge pace, so it counts against no one until day 15.');
    assert.ok(earlyWords(Q4, '2026-10-14'));
    assert.equal(earlyWords(Q4, '2026-10-15'), '');
});

// ── The health score ─────────────────────────────────────────────────────────

const DAY = '2026-11-16', ago = (n) => plus(DAY, -n);
const PACE = (pacePct, early = false, state = 'set') => ({ state, due: 1, pacePct, early });
const fresh = [{ date: DAY }];
const health = (o = {}) => repHealth({ activities: fresh, openDeals: [], tasks: [], day: DAY, attainPct: 50, pace: PACE(100), ...o });

test('HP1 silence: 10 off at 7 days, 20 at 14, 30 at 21 or with nothing logged; a log dated after today is a plan, not a touch; 7D is today and the six days before', () => {
    const at = (n) => health({ activities: [{ date: ago(n) }, { date: ago(90) }] });
    assert.deepEqual([0, 6, 7, 13, 14, 20, 21].map((n) => at(n).score), [100, 100, 90, 90, 80, 80, 70]);
    assert.equal(at(7).daysSinceAct, 7);
    const none = health({ activities: [] }), planned = health({ activities: [{ date: ago(-1) }, { date: null }] });
    assert.deepEqual([none.score, none.daysSinceAct, planned.score, planned.daysSinceAct], [70, null, 70, null]);
    assert.equal(health({ activities: [0, 6, 7, -1].map((n) => ({ date: ago(n) })) }).act7d, 2);
});

test('HP2 stuck: 14 days or more in one stage, 8 off each to 25 — no date, none; overdue: due before today, 5 off each to 20 — never done, never today', () => {
    assert.equal(STUCK_DAYS, 14);
    const stuck = (...days) => health({ openDeals: days.map((n) => ({ stageChangedDate: n === null ? null : ago(n) })) });
    assert.deepEqual([stuck(13).stuck, stuck(14).stuck, stuck(null).stuck], [0, 1, 0]);
    assert.deepEqual([stuck(14).score, stuck(14, 20, 30).score, stuck(14, 20, 30, 40).score], [92, 76, 75]);
    const late = (...tasks) => health({ tasks });
    const due = (n, more = {}) => ({ dueDate: ago(n), ...more });
    assert.deepEqual([late(due(0)).overdue, late(due(1)).overdue, late(due(1, { completed: true }), due(1, { status: 'Completed' }), { dueDate: null }).overdue], [0, 1, 0], 'REGRESSION: a task due today turned overdue at noon');
    assert.deepEqual([late(due(1)).score, late(...Array(6).fill(due(1))).score], [95, 80]);
});

test('HP3 the quota is judged by pace: 25 off below a quarter of it, 15 below half, 5 below three quarters; nothing in the early days, nor with no quota this quarter; 10 with none set', () => {
    const at = (p) => health({ pace: p }).score;
    assert.deepEqual([0, 24, 25, 49, 50, 74, 75, 300].map((n) => at(PACE(n))), [75, 75, 85, 85, 95, 95, 100, 100]);
    assert.deepEqual([at(PACE(0, true)), at(PACE(null, false, 'zero')), at(PACE(null, false, 'none')), at(PACE(null, true, 'none'))], [100, 100, 90, 90]);
    // REGRESSION: the old score read the whole quarter — a rep on pace in week five, at 38% of it, lost 15.
    assert.equal(health({ attainPct: 38, pace: PACE(100) }).score, 100);
});

test('HP4 the band: at risk below 40, wobbly below 65; above it "Behind pace" under half of pace, strong once the quota is made, else on track', () => {
    const idle = { activities: [], openDeals: [14, 14, 14, 14].map((n) => ({ stageChangedDate: ago(n) })) };   // 45 left
    assert.deepEqual([health({ ...idle, pace: PACE(60) }).score, health({ ...idle, pace: PACE(60) }).band], [40, 'wobbly']);
    assert.deepEqual([health({ ...idle, pace: PACE(40) }).score, health({ ...idle, pace: PACE(40) }).band], [30, 'risk']);
    const three = { openDeals: idle.openDeals, activities: [{ date: ago(7) }] };   // 65 left
    assert.deepEqual([health(three).score, health(three).band], [65, 'ontrack']);
    assert.equal(health({ ...three, tasks: [{ dueDate: ago(1) }] }).band, 'wobbly');
    assert.equal(health({ pace: PACE(49) }).band, 'behind', 'Jeff, 19 Dec: "Behind pace"');
    assert.equal(health({ pace: PACE(50) }).band, 'ontrack');
    assert.equal(health({ pace: PACE(0, true) }).band, 'ontrack', 'too early');
    assert.deepEqual([health({ attainPct: 100 }).band, health({ attainPct: 99 }).band, health({ attainPct: null, pace: PACE(null, false, 'none') }).band], ['strong', 'ontrack', 'ontrack']);
    assert.deepEqual(Object.keys(HEALTH_WORDS), ['strong', 'ontrack', 'behind', 'wobbly', 'risk']);
});

test('HP5 the trend reads pace: up from 80%, down below 40%, flat between, in the early days and with none', () => {
    assert.deepEqual([PACE(80), PACE(79), PACE(40), PACE(39), PACE(0, true), PACE(300, true), PACE(null)].map((p) => health({ pace: p }).trend), ['up', 'flat', 'flat', 'down', 'flat', 'flat', 'flat']);
});

// ── Commit ───────────────────────────────────────────────────────────────────

test('CO1 commitOf: the call typed, 0 too; else closed plus the open commit deals closing in the quarter, an estimate; best case never below it', () => {
    const typed = { forecastCalls: { '2026-Q4': { commit: 0 }, '2026-Q3': { commit: 9 } } };
    assert.deepEqual([commitOf(typed, '2026-Q4', 5000, 700), commitOf(typed, '2026-Q3', 5000, 700), commitOf(typed, '2026-Q2', 5000, 700), commitOf(null, '2026-Q4', 5000, 700)],
        [{ value: 0, estimated: false }, { value: 9, estimated: false }, { value: 5700, estimated: true }, { value: 5700, estimated: true }]);
    assert.deepEqual([bestCaseOf({}, '2026-Q4', 1000, 5700), bestCaseOf({}, '2026-Q4', 10000, 5700), bestCaseOf({ forecastCalls: { '2026-Q4': { bestCase: 1 } } }, '2026-Q4', 10000, 5700)],
        [{ value: 5700, estimated: true }, { value: 6000, estimated: true }, { value: 1, estimated: false }]);
});

test('CO2 openCommitArr: the deals called commit, or with no category in the last two open stages, closing within the quarter — never a closed one', () => {
    const open = orgStages({}).filter((s) => !/^Closed /.test(s.name ?? s)).map((s) => s.name ?? s), late = open.at(-1), first = open[0];
    const d = (stage, arr, day, more = {}) => ({ stage, arr, forecastedCloseDate: day, ...more });
    const deals = [d(late, '1', Q4.from), d(late, 2, Q4.to), d(late, 4, '2026-09-30'), d(late, 8, '2027-01-01'), d(first, 16, '2026-11-01'), d(first, 32, '2026-11-01', { forecastCategory: 'commit' }),
        d(late, 64, '2026-11-01', { forecastCategory: 'pipeline' }), d('Closed Won', 128, '2026-11-01', { forecastCategory: 'commit' }), { stage: late, arr: 256, closeDate: '2026-11-01' }, { stage: late, arr: 512 }, d(late, null, '2026-11-01')];
    assert.equal(openCommitArr(deals, laneReader({}), Q4), 1 + 2 + 32 + 256);
});

// ── The two places, run ──────────────────────────────────────────────────────

const CLERK = { UserButton: () => null, OrganizationSwitcher: () => null, useClerk: () => ({}), useUser: () => ({ user: null }), useAuth: () => ({}), useOrganization: () => ({}), useOrganizationList: () => ({}) };
// React, noting each button drawn while `buttons` is a list — how a test presses one.
let buttons = null;
const react = requireHere('react');
const REACT = { ...react, createElement: (type, props, ...kids) => { if (buttons && type === 'button') buttons.push({ ...props, words: kids.flat().filter((k) => typeof k === 'string').join('') }); return react.createElement(type, props, ...kids); } };
const built = (entry) => {
    const out = buildSync({ stdin: { contents: entry + " export { AppProvider } from './src/AppContext.jsx';", resolveDir: ROOT, loader: 'jsx' }, bundle: true, write: false, format: 'cjs', jsx: 'transform',
        external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' }, banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : id === 'react' ? REACT : requireHere(id)), m, m.exports);
    return m.exports;
};
const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
// Runs `fn` with the clock at `iso` — the tab reads its day from it, the digest is handed its instant.
const at = async (iso, fn) => {
    const Real = globalThis.Date, t = Real.parse(iso);
    globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(t); } static now() { return t; } };
    try { return await fn(); } finally { globalThis.Date = Real; }
};
const ORG = 'org_hp';
// Five reps, one for each band and its edges, on Monday 23 November: day 54 of the quarter's 92.
const MON = '2026-11-23';
const rep = (id, quota, over = {}) => ({ id: 'usr_' + id, orgId: ORG, name: 'Rep ' + id, role: 'User', userType: 'User', active: true, email: id + '@hp.test', profile: { ...planOf([0, 0, 0, quota]), timezone: 'UTC' }, ...over });
const REPS = [rep('onpace', 92000), rep('behind', 92000), rep('made', 10000), rep('noplan', 0, { profile: { timezone: 'UTC' } }), rep('idle', 92000)];
const deal = (id, owner, stage, arr, over = {}) => ({ id, orgId: ORG, ownerId: 'usr_' + owner, opportunityName: id, stage, arr, pipelineId: 'default', ...over });
const DEALS = [
    deal('w1', 'onpace', 'Closed Won', 54000, { wonDate: '2026-11-02', stageChangedDate: '2026-11-02' }), deal('w2', 'behind', 'Closed Won', 5400, { wonDate: '2026-11-02' }), deal('w3', 'made', 'Closed Won', 12000, { wonDate: '2026-11-02' }),
    // w1 has stood 21 days in Closed Won: a closed deal is never a stuck one.
    // Won in the quarter before: no part of this one's quota. Two lost: the team's win rate is 4 of 6, never the mean of the reps' own.
    deal('w0', 'behind', 'Closed Won', 99000, { wonDate: '2026-09-30' }), deal('l1', 'behind', 'Closed Lost', 1, { lostDate: '2026-11-03' }), deal('l2', 'behind', 'Closed Lost', 1, { lostDate: '2026-11-03' }),
    deal('s1', 'noplan', 'Proposal', 1000, { stageChangedDate: plus(MON, -14), forecastedCloseDate: '2026-12-01' }),
    ...['a', 'b', 'c', 'd'].map((k) => deal('i' + k, 'idle', 'Proposal', 1000, { stageChangedDate: plus(MON, -40) })),
];
const LOGS = [['onpace', 0], ['behind', 7], ['made', 2], ['noplan', 13], ['idle', 30]].map(([o, n]) => ({ id: 'a' + o, orgId: ORG, ownerId: 'usr_' + o, date: plus(MON, -n), type: 'Call' }));
const TASKS = [{ id: 't1', orgId: ORG, ownerId: 'usr_made', dueDate: MON, status: 'Open' }, { id: 't2', orgId: ORG, ownerId: 'usr_noplan', dueDate: plus(MON, -1), status: 'Open' }];
const HOURS = ['08:00', '15:00'];

const G = globalThis.__gates;
async function digestAt(hour, { deals = DEALS, day = MON, extra = null, at: instant = null, zone = 'UTC', reps = REPS } = {}) {
    const { runDigest } = await import(new URL('../netlify/functions/digest.mjs', import.meta.url).href);
    const boss = rep('boss', 0, { name: 'Ada Admin', role: 'Admin', userType: 'Admin', profile: { timezone: zone, digestTime: hour, notificationPrefs: {} } });
    const mails = [], was = { fetch: globalThis.fetch, sql: G.sql, key: process.env.RESEND_API_KEY };
    G.ops = []; G.sql = true;
    G.rows = (op) => ({ users: [boss, ...reps.map((r) => ({ ...r, profile: { ...r.profile, digestTime: '03:00' } }))], opportunities: deals, tasks: TASKS, activities: LOGS, settings: [{ orgId: ORG, fiscalYearStart: '1', quotaPeriods: extra }], digest_sends: op.kind === 'insert' ? [{ day }] : [] }[op.table] || []);   // a digest claimed (§0.424)
    globalThis.fetch = async (_url, init) => { mails.push(JSON.parse(init.body)); return new Response('{"id":"m"}', { status: 200, headers: { 'Content-Type': 'application/json' } }); };
    process.env.RESEND_API_KEY = 're_test';
    try { const res = await runDigest({ now: new Date(instant || `${day}T${hour}:00Z`) }); assert.equal(res.statusCode, 200, res.body); }
    finally { globalThis.fetch = was.fetch; G.sql = was.sql; if (was.key === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = was.key; }
    const mail = mails.find((m) => /Weekly team health/.test(m.subject));
    assert.ok(mail, 'the team digest went');
    const rows = mail.html.split('<tbody>')[1].split('</tbody>')[0].split('<tr>').slice(1).map((r) => r.split('<td').slice(1).map((c) => textOf('<td' + c).trim()));
    return { subject: mail.subject, html: mail.html, text: textOf(mail.html), by: Object.fromEntries(rows.map((r) => [r[0].replace('Rep ', ''), r])) };
}
const roster = REPS.map(({ profile, ...u }) => ({ ...u, ...profile }));

test('HP7 THE GUARD one rep, one score: Sales Manager and the Monday email, run over the same rows at two hours of the day, agree on the score, the word, the stuck deals, the wins of the quarter, Pace and the week\'s activity', async () => {
    const { buildRepStats } = built("export { buildRepStats } from './src/Tabs/SalesManagerTab.jsx';");
    for (const hour of HOURS) {
        const { by } = await digestAt(hour);
        await at(`${MON}T${hour}:00`, () => {
            const period = currentQuarter(1);
            assert.equal(period.key, '2026-Q4');
            for (const r of roster) {
                const s = buildRepStats(r, DEALS, LOGS, TASKS, period, ORG, { laneOf: laneReader({}), byMonth: false });
                const word = HEALTH_WORDS[s.band] + (s.stuck ? ` · ${s.stuck} stuck` : '');
                const [, score, status, , , attain, pace, week] = by[r.id.slice(4)];
                assert.deepEqual([score, status, attain, pace, week], [String(s.score), word, s.attainPct === null ? '—' : s.attainPct + '%', paceWords(s.pace.pacePct), `${s.act7d} this week`], `${r.id} at ${hour}`);
            }
        });
        // And what each is, so two copies wrong alike do not pass.
        assert.deepEqual(Object.fromEntries(Object.entries(by).map(([k, r]) => [k, [r[1], r[2], r[5], r[6]]])), {
            onpace: ['100', 'On track', '59%', '100%'], behind: ['65', 'Behind pace', '6%', '10%'], made: ['100', 'Strong', '120%', '200%+'],
            noplan: ['67', 'On track · 1 stuck', '—', '—'], idle: ['20', 'At risk · 4 stuck', '0%', '0%'],
        });
    }
});

// ── The Monday email ─────────────────────────────────────────────────────────

test('DG1 the team digest: its team figures are sums, its words one set with the scores, Pace beside Attainment and said; in the early days nothing is judged by it', async () => {
    const { subject, text } = await digestAt('08:00');
    assert.ok(subject.includes('1 rep at risk · '), subject);
    assert.ok(text.includes('Attainment · Q4 FY2026 Pace Activity') && text.includes(" 1 At risk ") && text.includes("Pace is wins against the part due by today"), text.slice(0, 900));
    // 4 won of 6 closed. The reps' own rates are 100%, 50% and 100%: their mean read 83%.
    assert.match(text, /win rate[^.]* 67%/i);
    // 54,000 + 5,400 + 12,000 of 286,000; due 54/92 of it.
    assert.ok(text.includes('Team is at 25% of its Q4 FY2026 quota, 43% of pace — behind where the quarter should be today.'), text);
    const early = await digestAt('08:00', { day: '2026-10-05', deals: [] });
    assert.ok(early.text.includes('Team is at 0% of its Q4 FY2026 quota. Day 5 of 92 — too early to judge pace, so it counts against no one until day 15.'), early.text);
    assert.deepEqual(early.by.onpace.slice(1, 3), ['70', 'On track'], 'REGRESSION: no win on the first Monday lost 25 points');
    assert.ok(text.includes(' 2 Activities this week'), 'the rows\' own, summed: onpace and made');
    // The score's colour: green is never a rep behind pace.
    const { html } = await digestAt('08:00');
    const colour = (who) => html.split('<tr>').find((r) => r.includes(`>Rep ${who}</td>`)).match(/color:(#[0-9A-F]{6});font-weight:700/)[1];
    assert.deepEqual(['onpace', 'made', 'behind', 'idle'].map(colour), ['#639922', '#639922', '#BA7517', '#E24B4A']);
    // On pace is 100% of it: 99% is behind, and a figure past 200 is said as such.
    const won = async (arr) => (await digestAt('08:00', { reps: [REPS[0]], deals: [deal('w', 'onpace', 'Closed Won', arr, { wonDate: '2026-11-02' })] })).text;
    assert.ok((await won(53460)).includes('99% of pace — behind where the quarter should be today.'));
    assert.ok((await won(54000)).includes('100% of pace — on pace for the quarter.'));
    assert.ok((await won(540000)).includes(' 200%+ of pace — on pace for the quarter.'));
    const ahead = await digestAt('08:00', { deals: [deal('w', 'onpace', 'Closed Won', 200000, { wonDate: '2026-11-02' })] });
    assert.ok(ahead.text.includes('✅ Team is at 70% of its Q4 FY2026 quota, 119% of pace — on pace for the quarter.'), ahead.text);
});

test('DG2 the digest is judged on the manager\'s own day, and a company by month by its months', async () => {
    // Tokyo's Monday 08:00 is Sunday 23:00 UTC: the same Monday, so the same figures — a task due Sunday is overdue there, and
    // the quarter's days are Monday's. (Until §0.424 the Monday was UTC's too: this email went on Tokyo's Tuesday.)
    // A rep whose zone is not known is judged on the manager's day.
    const noZone = REPS.map((r) => ({ ...r, profile: { ...r.profile, timezone: undefined } }));
    const utc = await digestAt('08:00'), tokyo = await digestAt('08:00', { at: plus(MON, -1) + 'T23:00:00Z', zone: 'Asia/Tokyo', reps: noZone });
    assert.deepEqual(tokyo.by, utc.by, 'REGRESSION: the scores counted days in UTC');
    assert.ok(/Week of November 23, 2026/.test(tokyo.text), tokyo.text.slice(0, 200));
    // A rep's overdue tasks are judged on the rep's own day (Jeff, 15 Dec, Q66 B): in Honolulu it is still Sunday, and a task
    // due Sunday is not late yet.
    const away = REPS.map((r) => (r.id === 'usr_noplan' ? { ...r, profile: { ...r.profile, timezone: 'Pacific/Honolulu' } } : r));
    const late = await digestAt('08:00', { reps: away });
    assert.ok(Number(late.by.noplan[1]) > Number(utc.by.noplan[1]), `${late.by.noplan[1]} against ${utc.by.noplan[1]}`);
    assert.deepEqual({ ...late.by, noplan: 0 }, { ...utc.by, noplan: 0 }, 'every other rep the same');
    const months = [0, 0, 0, 0, 0, 0, 0, 0, 0, 10000, 30000, 52000];
    const ramp = { reps: [rep('onpace', 0, { profile: { ...planOf([0, 0, 0, 92000], months), timezone: 'UTC' } })] };
    assert.equal((await digestAt('08:00', { ...ramp, extra: 'months' })).by.onpace[6], '164%');
    assert.equal((await digestAt('08:00', ramp)).by.onpace[6], '100%');
});

// ── The screens, drawn ───────────────────────────────────────────────────────

const base = (extra = {}) => ({
    settings: { users: roster, teams: [], territories: [], fiscalYearStart: '1' }, setSettings: () => {}, opportunities: DEALS, visibleAllPipelines: DEALS, visibleOpportunities: [], activities: LOGS, tasks: TASKS, visibleTasks: TASKS,
    currentUser: 'Ada Admin', userRole: 'Admin', currentUserId: 'usr_boss', myIdHere: 'usr_boss', activeOrgId: ORG, settingsOrgId: ORG, coachingNotes: [], spiffClaims: [], isMobile: false, loads: {},
    accounts: [], contacts: [], leads: [], calendarEvents: [], stages: [], allPipelines: [{ id: 'default', name: 'New Business' }], activePipeline: { id: 'default', name: 'New Business' },
    activeTab: 'salesManager', setActiveTab: () => {}, setViewingRep: () => {}, setMyProfile: () => {}, ...extra,
});
const drawn = (mod, name, ctx, subTab) => {
    const was = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => (subTab && k === 'tab:salesmgr:subTab' ? subTab : null), setItem: () => {}, removeItem: () => {} };
    try { return renderToStaticMarkup(createElement(mod.AppProvider, { value: ctx }, createElement(mod[name]))); }
    finally { if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; }
};
const SM = built("export { default as SalesManagerTab } from './src/Tabs/SalesManagerTab.jsx';");
const manager = (subTab, ctx = {}, when = MON + 'T09:00:00') => at(when, () => textOf(drawn(SM, 'SalesManagerTab', base(ctx), subTab)));

test('SM1 Sales Manager drawn: Attainment and Pace side by side on Forecast, Team and Today, the team from its sums; an unset Commit an estimate that says so, a typed one the call', async () => {
    const f = await manager('forecast');
    assert.ok(f.includes('$71K of $286K 25% · 43% of pace'), f);
    assert.ok(f.includes('Commit call $71K includes estimates'), f);
    assert.ok(f.includes('Pipeline Attain Pace Health') && f.includes('Rep onpace AE $92K $54K $54K est. $54K est. $0 59% 100% ↑') && f.includes('Rep noplan AE — $0 $0 est. $600 est. $1K — — —') && f.includes('Team Total $286K $71K $71K $74K $5K 25% 43% '), f);
    assert.ok(!f.includes('too early to judge'));
    const typed = await manager('forecast', { settings: { ...base().settings, users: roster.map((u) => ({ ...u, forecastCalls: { '2026-Q4': { commit: 60000, bestCase: 70000 } } })) } });
    assert.ok(typed.includes('Rep onpace AE $92K $54K $60K $70K $0 59%') && !typed.includes('includes estimates') && !/ est\. /.test(typed), typed);
    const t = await manager('team');
    assert.ok(t.includes('Closed $71K of $286K · 25% · 43% of pace · commit $71K est. 3 on track 1 behind pace 1 at risk'), t);
    assert.ok(t.includes('BEHIND PACE ↓ Attainment 6% Pace 10% $5K closed $5K commit est.') && t.includes('STRONG + Attainment 120% Pace 200%+'), t);
    const d = await manager('audit');
    assert.ok(d.includes('One rep at risk') && d.includes('0% of quota · 0% of pace · 4 stuck deals'), d);
    assert.ok(/Gap to Quota \$215K after commit · /.test(d), d);
    assert.ok(/Rep onpace \$54K closed · 1 activities · on track/.test(d) && !/Rep noplan \$0 closed/.test(d), 'a win to celebrate is one: ' + d);
    assert.ok(d.includes('Team Commit $71K of $286K quota · includes estimates'), d);
    assert.ok(d.includes('Stuck Deals 5 $5K at stake'), 'the score\'s own 14 days: s1, on its 14th, is one of them — ' + d);
    // A commit over the quota leaves no gap — it read as a negative one.
    const over = await manager('audit', { settings: { ...base().settings, users: roster.map((u) => ({ ...u, forecastCalls: { '2026-Q4': { commit: 900000 } } })) } });
    assert.ok(/Gap to Quota \$0 after commit · /.test(over), over);
});

test('SM4 the ledger\'s export: each figure under its own heading, the Commit\'s basis and the Pace among them, the team\'s row as long', async () => {
    const files = [];
    buttons = [];
    await manager('forecast', { exportToCSV: (...a) => files.push(a), settings: { ...base().settings, users: [{ ...roster[0], forecastCalls: { '2026-Q4': { commit: 69000 } } }, roster[1]] } });
    const press = buttons.filter((b) => /export/i.test(b.words + (b.title || '')));
    buttons = null;
    assert.equal(press.length, 1, 'one Export button');
    press[0].onClick();
    const [[name, head, rows]] = files;
    assert.equal(name, 'forecast-2026-Q4.csv');
    assert.ok(rows.length === 3 && rows.every((r) => r.length === head.length), JSON.stringify(rows));
    const cell = (who, h) => { assert.ok(head.includes(h), h); return rows.find((r) => r[0] === who)[head.indexOf(h)]; };
    const of = (who) => ['Quota', 'Closed', 'Commit', 'Commit basis', 'Best case', 'Attainment %', 'Pace %', 'Health', 'Stuck deals'].map((h) => cell(who, h));
    assert.deepEqual(of('Rep onpace'), [92000, 54000, 69000, 'rep call', 69000, 59, 100, 'ON TRACK →', 0]);
    assert.deepEqual(of('Rep behind'), [92000, 5400, 5400, 'estimate (closed plus open commit deals closing this quarter)', 5400, 6, 10, 'BEHIND PACE ↓', 0]);
    assert.deepEqual(of('Team total'), [184000, 59400, 74400, '', 74400, 32, 55, '', '']);
});

test('SM3 an old Commit typed below the wins hides none of them, and no card says all is well over a rep behind pace', async () => {
    const low = { settings: { ...base().settings, users: roster.map((u) => ({ ...u, forecastCalls: { '2026-Q4': { commit: 1000 } } })) } };
    const d = await manager('audit', low);
    assert.ok(d.includes('Team Commit $5K of $286K quota Gap to Quota $213K after commit'), 'the wins that passed the call, and the calls of the two with none: ' + d);
    assert.ok((await manager('forecast', low)).includes('Rep onpace AE $92K $54K $1K $54K est. $0 59%'), 'best case never below what is closed');
    const [, behind, , noplan] = roster;
    const one = (users) => ({ settings: { ...base().settings, users }, activities: [{ ...LOGS[0], ownerId: 'usr_behind' }], opportunities: [deal('w', 'behind', 'Closed Won', 5400, { wonDate: '2026-11-02' })] });
    const t = await manager('team', one([behind]));
    assert.ok(t.includes('1 behind pace') && t.includes('10% of pace this quarter') && !t.includes('team is healthy'), t);
    const today = await manager('audit', one([behind]));
    assert.ok(today.includes('Reps at Risk 0 1 behind pace '), 'the tile says it too: ' + today);
    assert.ok(today.includes('1 behind pace, none at risk.') && !today.includes('No reps need attention today'), today);
    const well = { ...one([noplan]), activities: [{ ...LOGS[0], ownerId: 'usr_noplan' }], opportunities: [deal('w', 'noplan', 'Closed Won', 5400, { wonDate: '2026-11-02' })] };
    assert.ok((await manager('audit', well)).includes('No reps need attention today.') && (await manager('team', well)).includes('team is healthy'));
});

// onpace: a late-stage deal closing this quarter, and one in the next. behind: an early-stage deal called commit. idle's is another rep's.
const COMMITS = [...DEALS, deal('c1', 'onpace', 'Negotiation/Review', 20000, { forecastedCloseDate: '2026-12-10', stageChangedDate: MON }), deal('c2', 'onpace', 'Negotiation/Review', 3000, { forecastedCloseDate: '2027-01-10', stageChangedDate: MON }),
    deal('c3', 'behind', 'Qualification', 7000, { forecastCategory: 'commit', forecastedCloseDate: '2026-12-31', stageChangedDate: MON })];
test('CO3 an unset Commit carries the rep\'s own open commit deals, on Sales Manager and on Home alike — never another rep\'s, never next quarter\'s, the late stages the org\'s own', async () => {
    const own = [{ name: 'Intro', weight: 10 }, { name: 'Fit', weight: 30 }, { name: 'Paper', weight: 60 }, { name: 'Signature', weight: 90 }];
    const renamed = COMMITS.map((o) => (o.stage === 'Negotiation/Review' ? { ...o, stage: 'Signature' } : o));
    for (const [ctx, said] of [[{ opportunities: COMMITS, visibleAllPipelines: COMMITS }, 'the app\'s stages'], [{ opportunities: renamed, visibleAllPipelines: renamed, settings: { ...base().settings, funnelStages: own } }, 'an org\'s own']]) {
        const f = await manager('forecast', ctx);
        assert.ok(f.includes('Rep onpace AE $92K $54K $74K est. $74K est. $23K 59%') && f.includes('Rep behind AE $92K $5K $12K est. $12K est. $7K 6%'), said + ': ' + f);
        assert.ok((await manager('team', ctx)).includes(' · commit $98K est. '), said);
        const h = await home(roster[0], ctx);
        assert.ok(h.includes('$54K of $92K Closed 59% Commit $74K · 80% est.'), said + ': ' + h);
    }
});

test('SM5 the colours say what the figures do: a pace below three quarters warns, below half alarms, and in the first 14 days neither; each estimate says how it is made', async () => {
    // The rep's Pace and the team's: the cells in that weight, less the team's Attainment between them, which is plain.
    const pace = async (won, when = MON, ctx = {}) => {
        const html = await at(when + 'T09:00:00', () => drawn(SM, 'SalesManagerTab', base({ settings: { ...base().settings, users: [roster[0]] }, opportunities: won ? [deal('w', 'onpace', 'Closed Won', won, { wonDate: when })] : [], ...ctx }), 'forecast'));
        return { html, colours: [...html.matchAll(/text-align:right;font-size:13px;font-weight:700;color:(#[0-9a-f]{6})">(?:[0-9]+%|—)</g)].map((m) => m[1]).filter((_, i, all) => i === 0 || i === all.length - 1), team: html.match(/color:(#[0-9a-f]{6})[^>]*">· (?:<!-- -->)?[0-9]+%/)?.[1] };
    };
    for (const [won, c] of [[54000, T.ok], [40500, T.ink], [40000, T.warn], [27000, T.warn], [26000, T.danger], [0, T.danger]]) {
        const p = await pace(won);
        assert.deepEqual([p.colours, p.team], [[c, c], c], `${won} won`);
    }
    const early = await pace(0, '2026-10-05');
    assert.deepEqual([early.colours, early.team], [[T.inkMid, T.inkMid], T.inkMid], 'REGRESSION: every rep red on the first Monday');
    assert.deepEqual((await pace(0, MON, { settings: { ...base().settings, users: [roster[3]] } })).colours, [T.inkMuted, T.inkMuted], 'nothing due, nothing said');
    const { html } = await pace(54000);
    assert.ok(/title="[^"]*closed plus open commit deals closing this quarter[^"]*"[^]*title="[^"]*60% of open pipeline, or Commit or Closed when higher/.test(html), 'Commit, then Best case');
    const team = await at(MON + 'T09:00:00', () => drawn(SM, 'SalesManagerTab', base(), 'team'));
    const chip = (word) => team.slice(0, team.indexOf(word)).match(/color:(#[0-9a-f]{6})[^#]*$/)?.[1];
    assert.deepEqual([chip('BEHIND PACE ↓'), chip('ON TRACK →'), chip('AT RISK ↓')], [T.warn, T.ok, T.danger]);
});

test('SM6 a rep at risk whose plan has no quota this quarter is said so, not "no quota set"', async () => {
    const ramp = { ...roster[4], ...planOf([5000, 0, 0, 0]) };
    const said = async (u) => manager('audit', { settings: { ...base().settings, users: [u] }, tasks: [0, 1, 2, 3].map((n) => ({ id: 'q' + n, orgId: ORG, ownerId: u.id, dueDate: '2026-11-01', status: 'Open' })) });
    assert.ok((await said(ramp)).includes('no quota this quarter · 4 stuck deals'), await said(ramp));
    assert.ok((await said({ ...ramp, quotaPlans: {} })).includes('no quota set · 4 stuck deals'));
});

test('SM2 the first 14 days: nobody is behind for having won nothing, and the tab says why; a company by month is paced by its months', async () => {
    const early = { opportunities: [], activities: LOGS.map((a) => ({ ...a, date: '2026-10-05' })), tasks: [] };
    const f = await manager('forecast', early, '2026-10-05T09:00:00');
    assert.ok(f.includes('Day 5 of 92 — too early to judge pace, so it counts against no one until day 15.'), f);
    const t = await manager('team', early, '2026-10-05T09:00:00');
    assert.ok(t.includes('5 on track') && !/behind pace|wobbly|at risk/i.test(t.slice(0, t.indexOf('Coaching red flags') + 1 || undefined)), t);
    const later = await manager('team', { ...early, activities: LOGS.map((a) => ({ ...a, date: '2026-10-15' })) }, '2026-10-15T09:00:00');
    assert.ok(later.includes('1 on track') && later.includes('4 behind pace'), 'day 15: the four with a quota — ' + later);
    const months = [0, 0, 0, 0, 0, 0, 0, 0, 0, 10000, 30000, 52000], byMonth = planOf([0, 0, 0, 92000], months).quotaPlans;
    const ramp = (quotaPeriods) => manager('forecast', { opportunities: [DEALS[0]], settings: { ...base().settings, quotaPeriods, users: [{ ...roster[0], quotaPlans: byMonth }] } });
    assert.ok((await ramp('months')).includes('59% 164% ↑'), '54K over 10K and 23 of November\'s 30 days of 30K');
    assert.ok((await ramp('quarters')).includes('59% 100% ↑'));
});

const HOME = built("export { default as HomeTab } from './src/Tabs/HomeTab.jsx';");
const home = (me, ctx = {}, when = MON + 'T09:00:00') => at(when, () => textOf(drawn(HOME, 'HomeTab', base({ currentUser: me.name, userRole: me.role, currentUserId: me.id, myIdHere: me.id, myProfileHere: me, myProfile: me, activeTab: 'home', ...ctx }))));

test('HM1 Home\'s Commit is Sales Manager\'s: the call a Manager typed, else closed plus open commit, said as an estimate; a quarter with no quota in a plan is not "No quota set"', async () => {
    const [onpace, , , noplan] = roster;
    const h = await home(onpace);
    assert.ok(h.includes('$54K of $92K Closed 59% Commit $54K · 59% est.'), h);
    const typed = await home({ ...onpace, forecastCalls: { '2026-Q4': { commit: 69000 }, '2026-Q3': { commit: 1 } } });
    assert.ok(typed.includes('Closed 59% Commit $69K · 75%') && !typed.includes('75% est.'), 'REGRESSION: the call typed for a rep never reached them — ' + typed);
    const none = await home(noplan);
    assert.ok(none.includes('No quota set') && none.includes('Closed — Commit $0 est.'), none);
    const ramp = await home({ ...noplan, ...planOf([5000, 0, 0, 0]) });
    assert.ok(ramp.includes('No quota this quarter') && !ramp.includes('No quota set'), ramp);
});

test('HM2 the quota card is left out for a member no quota can be set for — no Sales Rep, no deal of theirs here, no plan held — and waits, never hides, while that is not known', async () => {
    const boss = { id: 'usr_boss', orgId: ORG, name: 'Ada Admin', role: 'Admin', userType: 'Admin' };
    const has = (t) => /No quota set|No quota this quarter|of \$\d+K? Closed| … Closed/.test(t);
    assert.ok(!has(await home(boss)), 'an Admin with no deal');
    assert.ok(has(await home(boss, { opportunities: [...DEALS, deal('b1', 'boss', 'Proposal', 10)] })), 'one who owns a deal');
    assert.ok(has(await home({ ...boss, ...planOf([0, 0, 0, 1000]) })), 'one who holds a plan');
    assert.ok(has(await home({ ...roster[3], role: 'User' }, { opportunities: [] })), 'a Sales Rep');
    assert.ok(has(await home(boss, { myProfileHere: null })), 'not known yet');
});

test('RP1 Reports\' Quota pacing card says the pace beside the year\'s attainment: the finished quarters whole, this one by its days', async () => {
    const REPORTS = built("export { default as ReportsTab } from './src/Tabs/ReportsTab.jsx';");
    const was = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => (k === 'tab:reports:subTab' ? 'custom' : null), setItem: () => {}, removeItem: () => {} };
    try {
        // FY quota 100K: 46K due by 15 November of it on Q4 alone, 8K of Q1 whole.
        const one = { ...roster[0], ...planOf([8000, 0, 0, 92000]) };
        const ctxOf = (settings) => base({ activeTab: 'reports', settings: { ...base().settings, users: [one], ...settings }, opportunities: [deal('r1', 'onpace', 'Closed Won', 27000, { wonDate: '2026-11-02' })], visibleAllPipelines: [deal('r1', 'onpace', 'Closed Won', 27000, { wonDate: '2026-11-02' })],
            getQuarter: () => 'Q4', getQuarterLabel: () => 'Q4', getStageColor: () => '#000', exportToCSV: () => {}, visibleAccounts: [], visibleContacts: [], setViewingAccount: () => {}, showConfirm: () => {}, myProfileHere: null });
        const draw = (settings = {}) => at('2026-11-15T09:00:00', () => textOf(renderToStaticMarkup(createElement(REPORTS.AppProvider, { value: ctxOf(settings) }, createElement(REPORTS.ReportsTab)))));
        const t = await draw();
        assert.ok(t.includes('$27K of $100K FY2026 quota · 50% of pace'), t.slice(t.indexOf('Quota pacing') - 200, t.indexOf('Quota pacing') + 300));
        // By month: 8K, October's 10K whole and 15 of November's 30 days of 30K. From April: October opens the third quarter.
        const months = [8000, 0, 0, 0, 0, 0, 0, 0, 0, 10000, 30000, 52000];
        assert.ok((await draw({ quotaPeriods: 'months', users: [{ ...one, ...planOf([8000, 0, 0, 92000], months) }] })).includes(' · 82% of pace'));
        const april = currentFiscalYear(4, new Date('2026-11-15T09:00:00'));
        const a = await draw({ fiscalYearStart: '4', users: [{ ...one, ...planOf([8000, 0, 92000, 0], null, april) }] });
        assert.ok(a.includes(`$27K of $100K FY${april} quota · 50% of pace`), a.slice(a.indexOf('Quota pacing') - 200, a.indexOf('Quota pacing') + 300));
    } finally { if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; }
});
