// tests/every-pipeline.test.mjs
//
// State §0.328, guide §18b160 — OPEN_ITEMS "Left by §0.297" (a) and (d); Jeff, 3 Dec: "Every pipeline", "Include the digest".
// Home and Reports counted only the deals of the pipeline last picked under Pipeline → Filter (App.jsx's
// visibleOpportunities), named it nowhere, and set them against a rep's whole quota — a plan with no pipeline in it —
// while Sales Manager, the quota board, the digest and an emailed report counted every pipeline: one rep's quarter read
// two ways. Quick log offered the deals of that pipeline alone. Now the screens that count count every pipeline the
// caller may see (`visibleAllPipelines`); the Pipeline board alone follows the pipeline picked. And the Monday team
// digest's attainment read quota keys the users row does not have (top-level annualQuota, q1Quota…) — every rep "—",
// 10 health points off, the team insight never sent: now the quarter's wins by close day against that quarter of the
// plan, one rule with Sales Manager's (`quarterAttainment`, src/utils/pipelineReport.js). Since §0.350 (B2 of the
// rep-deals rule) Home's own figures read the member's deals by owner id from every loaded deal — every pipeline
// still, never the Viewing slice — its quota card the third `quarterAttainment` reader (EP2, EP5, EP7). Since §0.351 (B3)
// Sales Manager's rep stats read each rep's deals by owner id in the org too — the digest's input (EP2).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { quarterOf, currentQuarter, fiscalStartOf } from '../src/utils/quarters.js';
import { isoLocal } from '../src/utils/dateLocal.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const code = (p) => read(p).split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const before = (s, a, b, why) => assert.ok(s.includes(a) && s.includes(b) && s.indexOf(a) < s.indexOf(b), why || `${a.slice(0, 70)} before ${b.slice(0, 70)}`);
const inOrder = (s, lines) => { for (let i = 1; i < lines.length; i++) before(s, lines[i - 1], lines[i]); };
const R = await import('../src/utils/pipelineReport.js');

// ── The rule ─────────────────────────────────────────────────────────────────

test('EP1 quarterAttainment: the quarter\'s wins by close day, every deal handed in, against that quarter of the plan — RUN', () => {
    const qa = R.quarterAttainment;
    assert.equal(typeof qa, 'function', 'src/utils/pipelineReport.js quarterAttainment');
    const period = { q: 2, fiscalYear: 2026, from: '2026-04-01', to: '2026-06-30' };
    const plan = { quotaPlans: { 2026: { annual: 400000, quarters: [50000, 100000, 125000, 125000], months: null } } };
    const deals = [
        { stage: 'Closed Won', arr: '30000', wonDate: '2026-04-02', pipelineId: 'new' },
        { stage: 'Closed Won', arr: 20000, wonDate: '2026-06-30', pipelineId: 'expansion' },   // another pipeline counts
        { stage: 'Closed Won', arr: 99999, wonDate: '2026-03-31' },                              // the quarter before
        { stage: 'Closed Won', arr: 99999, wonDate: '2026-07-01' },                              // the quarter after
        { stage: 'Closed Lost', arr: 99999, lostDate: '2026-05-01' },
        { stage: 'Negotiation', arr: 99999, forecastedCloseDate: '2026-05-01' },
        { stage: 'Closed Won', arr: 5000, stageChangedDate: '2026-05-10' },                      // no won date: the stage change's day
        null,
    ];
    assert.deepEqual(qa(plan, deals, period), { quota: 100000, closedArr: 55000, attainPct: 55 }, 'Q2 of FY2026: 30K + 20K + 5K of 100K');
    assert.deepEqual(qa({}, deals, period), { quota: 0, closedArr: 55000, attainPct: null }, 'no plan: no attainment, never a made-up quota');
    assert.deepEqual(qa(plan, deals, { ...period, fiscalYear: 2025 }), { quota: 0, closedArr: 55000, attainPct: null }, 'another year\'s plan is never this one\'s');
    assert.deepEqual(qa(plan, null, period), { quota: 100000, closedArr: 0, attainPct: 0 });
    assert.deepEqual(qa(plan, deals, null), { quota: 0, closedArr: 0, attainPct: null }, 'no period: none');
    // A digest's row holds the plan in its profile; the old top-level keys are never read.
    assert.equal(qa({ annualQuota: 400000, q2Quota: 100000, quotaType: 'quarterly' }, deals, period).attainPct, null, 'the keys no row has');
});

test('EP2 one rule: Sales Manager\'s rep stats, the Monday digest and Home\'s quota card each read quarterAttainment', () => {
    const sm = code('src/Tabs/SalesManagerTab.jsx');
    assert.ok(/import \{[^}]*\bquarterAttainment\b[^}]*\} from '\.\.\/utils\/pipelineReport(\.js)?';/.test(sm), 'Sales Manager imports the rule');
    assert.ok(sm.includes('const { quota, closedArr, attainPct } = quarterAttainment(rep, allRepOpps, period);'), 'buildRepStats reads it');
    // its input since §0.351 (B3): the rep's deals by owner id in this org, as the digest hands its own in (below)
    inOrder(sm, [
        '    const theirs      = (rows) => recordsOf(rep, rows, { orgId });',
        '    const allRepOpps  = theirs(opportunities);',
        '    const { quota, closedArr, attainPct } = quarterAttainment(rep, allRepOpps, period);',
    ]);
    const dg = code('netlify/functions/digest.mjs');
    assert.ok(/import \{[^}]*\bquarterAttainment\b[^}]*\} from '\.\.\/\.\.\/src\/utils\/pipelineReport\.js';/.test(dg), 'the digest imports the rule');
    assert.ok(!/rep\.annualQuota|rep\.quotaType|rep\[q\s*\+\s*'Quota'\]/.test(dg), 'REGRESSION: the top-level quota keys no users row has');
    inOrder(dg, [
        'const allOpps = await db.select().from(opportunities).where(eq(opportunities.orgId, mgr.orgId));',
        "const [fiscalRow] = await db.select({ fiscalYearStart: settings.fiscalYearStart, quotaPeriods: sql`${settings.extra}->>'quotaPeriods'` }).from(settings).where(eq(settings.orgId, mgr.orgId)).limit(1);",
        'const period   = currentQuarter(fiscalStartOf(fiscalRow?.fiscalYearStart), parseLocalDate(day));',
        'const allRepOpps = allOpps.filter(o => o.ownerId === rep.id);',
        'const { closedArr, quota, attainPct } = quarterAttainment(rep.profile || {}, allRepOpps, period);',
    ]);
    // Home, the third reader (state §0.350): the member's own deals by owner id, every loaded deal, this fiscal quarter.
    const home = code('src/Tabs/HomeTab.jsx');
    assert.ok(/import \{[^}]*\bquarterAttainment\b[^}]*\} from '\.\.\/utils\/pipelineReport(\.js)?';/.test(home), 'Home imports the rule');
    inOrder(home, [
        '    const period       = currentQuarter(fiscalStart, now);',
        '    const myOpps         = myOwn(opportunities);',
        '    const { quota: quarterlyQuota, closedArr: myClosedWonARR, attainPct } = quarterAttainment(myUserObj, myOpps, period);',
    ]);
    // The column names the quarter it measures (to date, against the whole quarter's plan) — the org's own fiscal year.
    assert.ok(dg.includes('<th>Attainment · ${escHtml(period.label)}</th>'), 'the digest names the quarter');   // moved pin (§0.329): escaped
});

// ── The screens ──────────────────────────────────────────────────────────────

test('EP3 App: every pipeline the caller may see — the Manager narrowing, never the Viewing slice (§0.354); the board\'s pipeline cut from it', () => {
    const app = code('src/App.jsx');
    inOrder(app, [
        'const visibleAllPipelines = (opportunities || []).filter(opp => isRepVisible(opp.salesRep));',
        'const visibleOpportunities = visibleAllPipelines.filter(opp => inPipeline(opp) === activePipeline.id);',
    ]);
    assert.ok(!/\bapplyViewingFilter\b/.test(app) && !/\bviewingRep\)\s*base\b/.test(app), 'REGRESSION (§0.354): App narrows a list to the Viewing slice — Home, Reports and Quick log read it');
    assert.ok(/\n {8}visibleAllPipelines, /.test(app), 'handed to the screens (appContextValue)');
    // The whole statement, once: no pipeline cut joins it (a second .filter on its line or the next passes inOrder above).
    const whole = '    const visibleAllPipelines = (opportunities || []).filter(opp => isRepVisible(opp.salesRep));\n';
    assert.equal(app.split(whole).length - 1, 1, 'REGRESSION: visibleAllPipelines cut to one pipeline again');
    // Any cut to the pipeline picked reads it: App reads it for the board's cut, saidElsewhere's notice and, since §0.387, the
    // notice's going once its pipeline is shown (the effect's body and its deps) — no other.
    assert.ok(app.includes('        if (!to || to.id === activePipeline.id) {'), 'saidElsewhere names the pipeline picked');
    assert.ok(app.includes('setPressNotices(list => elsewhereGoneOf(list, n => n.show.pipelineId === activePipeline.id));\n    }, [activePipeline.id, setPressNotices]);'), 'a notice goes once its pipeline is shown (§0.387)');
    assert.equal((app.match(/\bactivePipeline\.id\b/g) || []).length, 4, 'REGRESSION: another cut to the pipeline picked in App.jsx — only the board\'s and the notice\'s read it');
});

test('EP3b Quick log names a deal\'s pipeline where the org has more than one — two of one name in two pipelines told apart', () => {
    const { quickLogDealLabel } = built("export { quickLogDealLabel } from './src/components/layout/QuickLogFab.jsx';");
    const two = [{ id: 'new', name: 'New business' }, { id: 'exp', name: 'Expansion' }];
    assert.equal(quickLogDealLabel({ opportunityName: 'Acme', pipelineId: 'exp' }, two), 'Acme · Expansion');
    assert.equal(quickLogDealLabel({ opportunityName: 'Acme', pipelineId: 'gone' }, two), 'Acme · New business', 'a pipeline the org lacks counts in its default');
    assert.equal(quickLogDealLabel({ account: 'Acme Co' }, two), 'Acme Co · New business');
    assert.equal(quickLogDealLabel({ opportunityName: 'Acme', pipelineId: 'exp' }, [two[0]]), 'Acme', 'one pipeline: the name alone');
    assert.equal(quickLogDealLabel({ opportunityName: 'Acme' }, undefined), 'Acme');
    assert.equal(quickLogDealLabel({ opportunityName: 'Acme', pipelineId: 'exp' }, [two[0], two[0]]), 'Acme', 'the list as the app reads it: one id is one pipeline');
    assert.equal(quickLogDealLabel({ opportunityName: 'Acme', pipelineId: 'b' }, [{ id: 'a', name: 'A' }, { id: 'b' }]), 'Acme · Unnamed pipeline', 'a pipeline with no name');
    assert.equal(quickLogDealLabel({ pipelineId: 'exp' }, two), 'Unnamed · Expansion', 'a deal with no name');
    assert.equal(quickLogDealLabel({}, [two[0]]), 'Unnamed');
    const ql = code('src/components/layout/QuickLogFab.jsx');
    assert.ok(ql.includes('    const dealLabel = quickLogDealLabeller(allPipelines);'), 'one labeller a render');
    assert.ok(ql.includes('<option key={o.id} value={o.id}>{dealLabel(o)}</option>'), 'the select draws it');
});

test('EP4 only the Pipeline board reads the pipeline picked: every other reader counts every pipeline (a scan of src/)', () => {
    const { readdirSync, statSync } = require('node:fs');
    const files = [];
    const walk = (d) => { for (const f of readdirSync(d)) { const p = d + '/' + f; if (statSync(p).isDirectory()) walk(p); else if (/\.(jsx?|mjs)$/.test(f)) files.push(p); } };
    walk(fileURLToPath(new URL('src', ROOT)).replace(/\\/g, '/'));
    const readers = files.filter((p) => /\bvisibleOpportunities\b/.test(code(p.slice(p.indexOf('/src/') + 1)))).map((p) => p.slice(p.indexOf('/src/') + 1)).sort();
    assert.deepEqual(readers, ['src/App.jsx', 'src/Tabs/PipelineTab.jsx'],
        'REGRESSION: a screen besides the Pipeline board counts only the pipeline picked under Pipeline → Filter, unnamed');
    for (const f of ['src/Tabs/HomeTab.jsx', 'src/Tabs/ReportsTab.jsx', 'src/components/layout/QuickLogFab.jsx']) assert.ok(code(f).includes('visibleAllPipelines'), f);
    const rp = code('src/Tabs/ReportsTab.jsx');
    assert.ok(rp.includes('const reportsOpps       = recordsIn(visibleAllPipelines, scopeIds, inThisOrg);'), 'Reports: every figure from every pipeline');
    const ql = code('src/components/layout/QuickLogFab.jsx');
    assert.ok(ql.includes("const openDeals = (visibleAllPipelines || []).filter(o => o.stage !== 'Closed Won' && o.stage !== 'Closed Lost');") && ql.includes('{openDeals.map(o => ('), 'Quick log offers every pipeline\'s open deals (Left by §0.297 (d))');
});

const require = createRequire(import.meta.url);
const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true }) };
const built = (entry) => {
    const out = buildSync({ stdin: { contents: entry, resolveDir: fileURLToPath(ROOT), loader: 'jsx' }, bundle: true, write: false, format: 'cjs',
        jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' }, banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : require(id)), m, m.exports);
    return m.exports;
};

test('EP5 Home\'s quota card counts a deal of hers won this quarter in a pipeline not picked — and none she does not own — RENDERED', () => {
    const { HomeTab, AppProvider } = built("export { default as HomeTab } from './src/Tabs/HomeTab.jsx'; export { AppProvider } from './src/AppContext.jsx';");
    const today = isoLocal(new Date());
    const fs = fiscalStartOf('');
    const cur = quarterOf(today, fs);
    const cq = currentQuarter(fs);
    const quarters = [0, 0, 0, 0]; quarters[cur.q - 1] = 100000;
    const me = { id: 'usr_me', name: 'Rae Rep', quotaPlans: { [cur.fiscalYear]: { annual: 100000, quarters, months: null } } };
    const won = { id: 'opp_exp', orgId: 'org_a', ownerId: 'usr_me', opportunityName: 'Expansion win', account: 'Acme', salesRep: 'Rae Rep', stage: 'Closed Won', arr: 40000, wonDate: cq.from, pipelineId: 'expansion' };
    // Her name on both, neither hers (state §0.350, Q1): another member's, and nobody's.
    const theirs = { ...won, id: 'opp_theirs', ownerId: 'usr_other', arr: 7000 };
    const nobodys = { ...won, id: 'opp_nobody', ownerId: null, arr: 9000 };
    const deals = [won, theirs, nobodys];
    const ctx = {
        opportunities: deals, visibleAllPipelines: deals, visibleOpportunities: [],   // the board's pipeline holds none of it
        accounts: [], contacts: [], tasks: [], activities: [], leads: [], visibleTasks: [], spiffClaims: [], coachingNotes: [], calendarEvents: [],
        settings: { fiscalYearStart: '', users: [] }, stages: [], allPipelines: [{ id: 'new', name: 'New business' }, { id: 'expansion', name: 'Expansion' }],
        activePipeline: { id: 'new', name: 'New business' },
        currentUser: 'Rae Rep', currentUserId: 'usr_me', userRole: 'User', canSeeAll: false, isMobile: false,
        myProfile: me, myProfileHere: me, myIdHere: 'usr_me', settingsOrgId: 'org_a', activeOrgId: 'org_a',
        loads: {}, getStageColor: () => '#000', getKpiColor: () => '#000', setPressNotices: () => {}, setActiveTab: () => {},
    };
    const html = renderToStaticMarkup(createElement(AppProvider, { value: ctx }, createElement(HomeTab)));
    assert.ok(html.includes('of $100K'), 'the quarter\'s quota is drawn');
    assert.ok(html.includes('$40K'), 'REGRESSION: the quota card read $0 — the win was in a pipeline other than the one picked under Pipeline → Filter');
    assert.match(html, /Closed 40%/, 'closed 40% of the quarter');
    assert.ok(!html.includes('$47K') && !html.includes('$49K') && !html.includes('$56K'), 'another member\'s deal named for her, and an unassigned one, count for nobody (Q1)');
});

test('EP7 the docs say what Home reads (DESIGN.md B2: the wording pinned) — its own figures by owner id, the third quarterAttainment reader', () => {
    const flat = (f) => read(f).replace(/\r\n/g, '\n').replace(/\n\s*/g, ' ');
    const claude = flat('CLAUDE.md');
    assert.ok(claude.includes("Reports and Quick log read `visibleAllPipelines` (Home its pinned reports and deal links; Home's own figures the member's deals by owner id from every loaded deal, §0.350)"), 'CLAUDE.md: who reads visibleAllPipelines');
    assert.ok(claude.includes("`quarterAttainment` (pipelineReport.js) — Sales Manager's, the Monday digest's and Home's quota card"), 'CLAUDE.md: the three readers');
    const guide = flat('docs/ACCELEREP_CODING_GUIDE.md');
    assert.ok(guide.includes("Reports and Quick log read it, and Home its pinned reports and deal links; Home's own figures read the member's deals by owner id from every loaded deal, never through the slice"), 'guide §18b160 rule 1');
    assert.ok(guide.includes("Sales Manager's rep stats, the Monday team digest and Home's quota card read it"), 'guide §18b160 rule 2');
    assert.ok(!claude.includes('Home, Reports and Quick log read') && !guide.includes('Home, Reports and Quick log read'), 'the old wording gone');
});

test('EP6 SUITES: this file runs in the harness', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/every-pipeline.test.mjs'), 'SUITES runs this file');
});
