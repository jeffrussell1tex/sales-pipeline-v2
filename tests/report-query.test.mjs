// tests/report-query.test.mjs
//
// The report builder runs real queries (state §0.133). Before: the preview drew
// "open pipeline by owner" whatever the user picked, Period and Compare-to were
// labels, and a saved report could not be opened. The pure module is RUN here;
// the tab and the chart component are source scans (§18b23).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    REPORT_SOURCES, REPORT_PERIODS, REPORT_CHARTS, fieldsFor, isReportSource, resolveField, resolveDefinition,
    runReport, chartData, formatMetric, formatKey,
} from '../src/utils/reportQuery.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (src) => src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');

// ── fixtures: a small org as the tab holds it ────────────────────────────────
const TODAY = new Date(2026, 8, 14, 10);   // 14 Sep in whatever zone the suite runs in
const opps = [
    { id: 'o1', opportunityName: 'Acme HVAC',  account: 'Acme',  accountId: 'a1', ownerId: 'usr_karen', salesRep: 'Karen', stage: 'Proposal',    arr: '40000', forecastedCloseDate: '2026-10-15', createdDate: '2026-08-01', stageChangedDate: '2026-09-01', vertical: 'Manufacturing', territory: 'West', aiScore: { score: 70 } },
    { id: 'o2', opportunityName: 'Acme Roof',  account: 'Acme',  accountId: 'a1', ownerId: 'usr_karen', salesRep: 'Karen', stage: 'Closed Won',  arr: '60000', forecastedCloseDate: '2026-07-20', createdDate: '2026-05-01', wonDate: '2026-07-10', vertical: 'Manufacturing', territory: 'West' },
    { id: 'o3', opportunityName: 'Bolt Lab',   account: 'Bolt',  accountId: 'a2', ownerId: 'usr_ryan', salesRep: 'Ryan',  stage: 'Closed Lost', arr: '25000', forecastedCloseDate: '2026-06-30', createdDate: '2026-04-01', lostDate: '2026-06-28', lostCategory: 'Timing', vertical: 'Health', territory: 'Central' },
    { id: 'o4', opportunityName: 'Bolt Plant', account: 'Bolt',  accountId: 'a2', ownerId: 'usr_ryan', salesRep: 'Ryan',  stage: 'Discovery',   arr: '',      forecastedCloseDate: '',           createdDate: '2026-09-10', vertical: '', territory: 'Central' },
];
const activities = [
    { id: 'x1', type: 'Call',  date: '2026-09-02', opportunityId: 'o1', ownerId: 'usr_karen', author: 'Karen', duration: '30' },
    { id: 'x2', type: 'Email', date: '2026-09-05', opportunityId: 'o1', ownerId: 'usr_karen', author: 'Karen', duration: '5' },
    { id: 'x3', type: 'Call',  date: '2026-06-20', opportunityId: 'o3', ownerId: 'usr_ryan', author: 'Ryan',  duration: '15', outcome: 'Connected' },
];
const accounts = [
    { id: 'a1', name: 'Acme', industry: 'Manufacturing', assignedTerritory: 'West',    accountTier: 'Enterprise', createdAt: '2026-01-05T10:00:00Z' },
    { id: 'a2', name: 'Bolt', verticalMarket: 'Health',  assignedTerritory: 'Central', accountTier: '',           createdAt: '2026-03-05T10:00:00Z' },
];
const leads = [
    { id: 'l1', ownerId: 'usr_karen', assignedTo: 'Karen', source: 'Web Form', status: 'Converted', score: '80', estimatedARR: '12000', createdAt: '2026-08-20T10:00:00Z', leadScoreBucket: 'hot' },
    { id: 'l2', ownerId: 'usr_ryan', assignedTo: 'Ryan',  source: 'Web Form', status: 'New',       score: '40', estimatedARR: '3000',  createdAt: '2026-09-01T10:00:00Z', leadScoreBucket: 'warm' },
    { id: 'l3', assignedTo: '',      source: '',         status: 'Dead',      score: '',   estimatedARR: '',      createdAt: '2026-02-01T10:00:00Z' },
];
// The org's members: a record is grouped under its owner's name by id (state §0.364; tests/report-owner.test.mjs).
const settings = { users: [{ id: 'usr_karen', name: 'Karen' }, { id: 'usr_ryan', name: 'Ryan' }], fiscalYearStart: '1', funnelStages: ['Prospecting', 'Discovery', 'Proposal', 'Negotiation/Review'] };
const data = { opportunities: opps, accounts, leads, activities, settings };
const run = (def) => runReport(def, data, { today: TODAY, fiscalStart: 1 });

// ── the vocabulary ───────────────────────────────────────────────────────────

test('sources, periods, charts: four sources the tab holds, six periods the tab knows, six charts the component draws — no Quotes, no heatmap, no scatter', () => {
    assert.deepEqual([...REPORT_SOURCES], ['Opportunities', 'Accounts', 'Leads', 'Activity']);
    assert.deepEqual(REPORT_PERIODS.map(p => p.value), ['all', 'FY', 'Q1', 'Q2', 'Q3', 'Q4']);
    assert.deepEqual(REPORT_CHARTS.map(c => c.id), ['bar', 'stacked', 'line', 'funnel', 'table', 'kpi']);
    for (const s of REPORT_SOURCES) {
        const f = fieldsFor(s);
        assert.ok(f.dims.length >= 3 && f.metrics.length >= 2, `${s} has fields`);
        for (const d of f.dims) assert.ok(d.id && d.label && ['text', 'month', 'stage'].includes(d.kind) && typeof d.valueOf === 'function', `${s} dim ${d.id}`);
        for (const m of f.metrics) assert.ok(m.id && m.label && ['sum', 'count', 'avg', 'median', 'distinct'].includes(m.agg) && typeof m.valueOf === 'function', `${s} metric ${m.id}`);
        for (const id of f.defaults.dims) assert.ok(f.dims.some(d => d.id === id), `${s} default dim ${id} exists`);
        for (const id of f.defaults.metrics) assert.ok(f.metrics.some(m => m.id === id), `${s} default metric ${id} exists`);
    }
    assert.equal(isReportSource('Quotes'), false, 'the tab holds no quotes — not offered');
    assert.equal(fieldsFor('Quotes'), fieldsFor('Opportunities'), 'an unknown source falls back to deals');
    const oppDims = fieldsFor('Opportunities').dims.map(d => d.id);
    for (const gone of ['competitor', 'deal_tier', 'lead_source']) assert.ok(!oppDims.includes(gone), `${gone}: no column behind it — not offered on a deal`);
});

test('resolveField: by id, by label, by the id a label made, and the two legacy ids — so a report saved before §0.133 opens', () => {
    assert.equal(resolveField('Opportunities', 'dim', { id: 'owner', label: 'Owner' }).id, 'owner');
    assert.equal(resolveField('Opportunities', 'dim', { id: 'close_date', label: 'Close date' }).id, 'close_date', 'the label-made id');
    assert.equal(resolveField('Opportunities', 'metric', { id: 'arr', label: 'Revenue' }).id, 'revenue', 'the state default of the old builder');
    assert.equal(resolveField('Opportunities', 'metric', { id: '_of_deals', label: '# of deals' }).id, 'deals', 'a label-made id with a leading underscore');
    assert.equal(resolveField('Opportunities', 'metric', { id: 'count', label: '# of deals' }).id, 'deals', 'the AI builder\'s id');
    assert.equal(resolveField('Opportunities', 'metric', 'avg_deal_size'), 'avg_deal' === resolveField('Opportunities', 'metric', 'avg_deal_size')?.id ? resolveField('Opportunities', 'metric', 'avg_deal_size') : null, 'a bare label-made id resolves by normalised label');
    assert.equal(resolveField('Opportunities', 'metric', 'avg_deal_size').id, 'avg_deal');
    assert.equal(resolveField('Opportunities', 'dim', { id: 'competitor', label: 'Competitor' }), null, 'a field with no column is dropped, not faked');
    const d = resolveDefinition({ source: 'Opportunities', dims: [{ id: 'owner' }, { id: 'competitor', label: 'Competitor' }, { id: 'owner' }], metrics: [] });
    assert.deepEqual(d.dims.map(x => x.id), ['owner'], 'dropped and de-duplicated');
    assert.deepEqual(d.metrics.map(x => x.id), ['revenue'], 'no measure → the source\'s first');
    assert.deepEqual(d.dropped.map(x => x.label), ['Competitor']);
    assert.equal(resolveDefinition({ source: 'Nope' }).source, 'Opportunities');
});

// ── the run ──────────────────────────────────────────────────────────────────

test('runReport groups deals by owner and stage and computes every metric per group and in total; a missing value is None, a blank ARR is 0', () => {
    const r = run({ source: 'Opportunities', dims: ['owner', 'stage'], metrics: ['revenue', 'deals', 'avg_deal'] });
    assert.equal(r.count, 4); assert.equal(r.scanned, 4); assert.equal(r.period, null);
    const row = (o, s) => r.rows.find(x => x.keys[0] === o && x.keys[1] === s);
    assert.deepEqual(row('Karen', 'Proposal').values, { revenue: 40000, deals: 1, avg_deal: 40000 });
    assert.deepEqual(row('Karen', 'Closed Won').values, { revenue: 60000, deals: 1, avg_deal: 60000 });
    assert.deepEqual(row('Ryan', 'Discovery').values, { revenue: 0, deals: 1, avg_deal: 0 });
    assert.equal(r.totals.revenue, 125000); assert.equal(r.totals.deals, 4); assert.equal(r.totals.avg_deal, 31250);
    assert.equal(r.rows[0].keys[0], 'Karen', 'sorted by the first metric, descending (Karen 100K before Ryan 25K)');
    const none = run({ source: 'Opportunities', dims: ['industry'], metrics: ['deals'] });
    assert.ok(none.rows.some(x => x.keys[0] === 'None'), 'a blank vertical groups as None');
});

test('the forecast category dimension says the four by name, and a filter asks for one in any of its spellings (§0.301)', () => {
    const some = { ...data, opportunities: [['a', 'best_case'], ['b', 'Best Case'], ['c', 'commit'], ['d', null], ['e', 'At risk']].map(([id, forecastCategory]) => ({ ...opps[0], id, forecastCategory })) };
    const of = (where) => runReport({ source: 'Opportunities', dims: ['forecast_category'], metrics: ['deals'], ...(where ? { where } : {}) }, some, { today: TODAY, fiscalStart: 1 });
    assert.deepEqual(Object.fromEntries(of().rows.map((r) => [r.keys[0], r.values.deals])), { 'Best Case': 2, Commit: 1, None: 1, 'At risk': 1 });
    const counts = (op, value) => of([{ id: 'forecast_category', op, value }]).count;
    for (const v of ['best_case', 'Best Case', ' best case']) assert.deepEqual([counts('eq', v), counts('ne', v), counts('in', [v, 'COMMIT'])], [2, 3, 3], `REGRESSION: a saved report's ${v}`);
    assert.deepEqual([counts('eq', 'None'), counts('eq', 'at risk'), counts('eq', 'omit')], [1, 1, 0]);
});

test('the advanced deal metrics: days to close is the median cycle of CLOSED deals, days in stage reads open deals only, AI score averages what exists, activities count the linked rows', () => {
    const r = run({ source: 'Opportunities', dims: [], metrics: ['days_to_close', 'days_in_stage', 'ai_score', 'activities'] });
    assert.equal(r.rows.length, 1, 'no dimension: one group');
    assert.equal(r.totals.days_to_close, 79, 'median of o2 (1 May → 10 Jul, 70d) and o3 (1 Apr → 28 Jun, 88d): 79');
    assert.equal(r.totals.days_in_stage, 8.5, 'open deals only: o1 since 1 Sep (13d) and o4 since 10 Sep (4d) → 8.5');
    assert.equal(r.totals.ai_score, 70, 'only o1 carries a score');
    assert.equal(r.totals.activities, 3);
    const byDeal = run({ source: 'Opportunities', dims: ['owner'], metrics: ['activities'] });
    assert.equal(byDeal.rows.find(x => x.keys[0] === 'Karen').values.activities, 2);
    assert.equal(byDeal.rows.find(x => x.keys[0] === 'Ryan').values.activities, 1);
});

test('the date and loss dimensions: close date is the CLOSE day for a closed deal (§0.68) and the forecast for an open one, by month, in order; loss reason is the picked category', () => {
    const r = run({ source: 'Opportunities', dims: ['close_date'], metrics: ['deals'] });
    assert.deepEqual(r.rows.map(x => x.keys[0]), ['2026-06', '2026-07', '2026-10', 'None'], 'months ascending; a deal with no date last');
    assert.equal(formatKey(r.dims[0], '2026-07'), 'Jul 2026');
    const loss = run({ source: 'Opportunities', dims: ['loss_reason'], metrics: ['deals'] });
    assert.equal(loss.rows.find(x => x.keys[0] === 'Timing').values.deals, 1);
    assert.equal(loss.rows.find(x => x.keys[0] === 'Not lost').values.deals, 3);
    const last = run({ source: 'Opportunities', dims: ['last_activity_date'], metrics: ['deals'] });
    assert.equal(last.rows.find(x => x.keys[0] === '2026-09').values.deals, 1, 'o1: latest activity 5 Sep');
    assert.equal(last.rows.find(x => x.keys[0] === 'No activity').values.deals, 2, 'o2 and o4');
});

test('the period reads the source\'s own day through the tab\'s reportPeriod: Q3 keeps the deals that closed Jul–Sep and the open ones forecast to (or created then when no forecast), and says how many were scanned', () => {
    const q3 = run({ source: 'Opportunities', dims: ['owner'], metrics: ['deals'], period: 'Q3' });
    assert.deepEqual(q3.period, { from: '2026-07-01', to: '2026-09-30' });
    assert.equal(q3.count, 2, 'o2 (Jul) and o4 (created 10 Sep, no forecast)'); assert.equal(q3.scanned, 4);
    const q4 = run({ source: 'Opportunities', dims: ['owner'], metrics: ['deals'], period: 'Q4' });
    assert.equal(q4.count, 1, 'o1 forecast 15 Oct');
    // Q11 (state §0.362): a closed deal by the day it closed, whatever its forecast — here and in an emailed report.
    const moved = opps.map((o) => ({ ...o, ...(o.id === 'o2' && { forecastedCloseDate: '2026-11-20' }), ...(o.id === 'o3' && { forecastedCloseDate: '2026-08-30' }) }));
    for (const timezone of [undefined, 'America/Chicago']) {
        const at = (period) => runReport({ source: 'Opportunities', dims: ['stage'], metrics: ['deals'], period }, { ...data, opportunities: moved }, { today: TODAY, fiscalStart: 1, timezone }).rows.map((r) => r.keys[0]).sort();
        assert.deepEqual(at('Q3'), ['Closed Won', 'Discovery'], 'REGRESSION: won in July but forecast for November left Q3, and lost in June but forecast for August was in it');
        assert.deepEqual(at('Q2'), ['Closed Lost']);
        assert.deepEqual(at('Q4'), ['Proposal']);
    }
    const fy = run({ source: 'Leads', dims: ['source'], metrics: ['leads'], period: 'FY' });
    assert.equal(fy.count, 3, 'every lead created in FY2026');
    const q1 = run({ source: 'Leads', dims: ['source'], metrics: ['leads'], period: 'Q1' });
    assert.equal(q1.count, 1, 'l3, created in Feb');
    const acts = run({ source: 'Activity', dims: ['type'], metrics: ['activities'], period: 'Q3' });
    assert.equal(acts.count, 2, 'the two September activities; the June call is Q2');
});

test('accounts, leads and activities: each source\'s dimensions and metrics read its own columns; accounts join their deals by id or by name', () => {
    const a = run({ source: 'Accounts', dims: ['industry'], metrics: ['accounts', 'revenue', 'open_pipeline', 'deals'] });
    const acme = a.rows.find(x => x.keys[0] === 'Manufacturing'), bolt = a.rows.find(x => x.keys[0] === 'Health');
    assert.deepEqual(acme.values, { accounts: 1, revenue: 60000, open_pipeline: 40000, deals: 2 });
    assert.deepEqual(bolt.values, { accounts: 1, revenue: 0, open_pipeline: 0, deals: 2 }, 'a lost and an open blank-ARR deal');
    assert.equal(a.rows.find(x => x.keys[0] === 'Health') ? 'ok' : 'missing', 'ok', 'verticalMarket stands in for industry');
    const byName = runReport({ source: 'Accounts', dims: ['tier'], metrics: ['deals'] }, { ...data, opportunities: opps.map(o => ({ ...o, accountId: null })) }, { today: TODAY, fiscalStart: 1 });
    assert.equal(byName.rows.find(x => x.keys[0] === 'Enterprise').values.deals, 2, 'joined by the account NAME when the id is missing');
    const l = run({ source: 'Leads', dims: ['source', 'status'], metrics: ['leads', 'est_arr', 'avg_score', 'converted'] });
    const web = l.rows.filter(x => x.keys[0] === 'Web Form');
    assert.equal(web.reduce((s, x) => s + x.values.leads, 0), 2);
    assert.equal(l.totals.est_arr, 15000); assert.equal(l.totals.avg_score, 60, 'the blank score is not a 0'); assert.equal(l.totals.converted, 1);
    assert.ok(l.rows.some(x => x.keys[0] === 'None' && x.keys[1] === 'Dead'));
    const act = run({ source: 'Activity', dims: ['rep', 'type'], metrics: ['activities', 'duration', 'deals_touched'] });
    assert.deepEqual(act.rows.find(x => x.keys[0] === 'Karen' && x.keys[1] === 'Call').values, { activities: 1, duration: 30, deals_touched: 1 });
    assert.equal(act.totals.deals_touched, 2, 'o1 and o3');
});

test('an Activity report by month cut to a limit keeps its latest months, in order, and says so; a month the cut would split is left out whole, rows with no day are set aside and counted; every other report keeps its top (state §0.363)', () => {
    const log = (date, type, more) => ({ id: `${date}${type}`, type, date, ...more });
    const day = (i) => `${2025 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}-09`;   // 20 months, Jan 2025 to Aug 2026
    const acts = Array.from({ length: 20 }, (_, i) => log(day(i), 'Call'));
    const cut = (activities, limit, dims = ['date'], source = 'Activity') => { const r = runReport({ source, dims, metrics: ['activities'], limit }, { ...data, activities }, { today: TODAY, fiscalStart: 1 }); return { keys: r.rows.map(x => x.keys.join(' ')), said: r.warnings, groups: r.groups, undated: r.undated }; };
    const r = cut(acts, 8);
    assert.deepEqual(r.keys, ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08'], 'REGRESSION: it stopped at the oldest eight');
    assert.deepEqual([r.said, r.groups, r.undated], [['Showing the latest 8 of 20 groups.'], 20, 0]);
    assert.deepEqual([cut(acts, 20).keys.length, cut(acts, 20).said], [20, []], 'nothing left out: nothing said');

    // By type too: two a month, and a limit that falls inside May.
    const two = acts.flatMap((a) => [a, log(a.date, 'Email')]);
    const t = cut(two, 7, ['date', 'type']);
    assert.deepEqual(t.keys, ['2026-06 Call', '2026-06 Email', '2026-07 Call', '2026-07 Email', '2026-08 Call', '2026-08 Email'], 'REGRESSION: May with part of its types, drawn as if whole');
    assert.deepEqual(t.said, ['Showing the latest 6 of 40 groups.']);
    assert.deepEqual(cut(two, 8, ['date', 'type']).keys.length, 8, 'a cut between two months drops none');
    // The latest month alone is more than the limit: its last rows, said to be a part of it.
    const busy = [...acts, ...['Demo', 'Email', 'Note', 'Visit'].map((type) => log(day(19), type))];
    const b = cut(busy, 3, ['date', 'type']);
    assert.deepEqual([b.keys, b.said], [['2026-08 Email', '2026-08 Note', '2026-08 Visit'], ['Showing the latest 3 of 24 groups — Aug 2026 in part.']]);
    // On the 1st: one group this month, nine in the last — a card of eight rows drew one. Under half of what fits: July in part, named.
    const types = ['Call', 'Demo', 'Email', 'Follow-up', 'Meeting', 'Note', 'Other', 'Proposal Sent', 'Visit'];
    const first = [...types.map((type) => log('2026-07-30', type)), log('2026-08-01', 'Call')];
    const f = cut(first, 8, ['date', 'type']);
    assert.deepEqual([f.keys, f.said], [[...types.slice(2).map((type) => `2026-07 ${type}`), '2026-08 Call'], ['Showing the latest 8 of 10 groups — Jul 2026 in part.']], 'REGRESSION: a card of one row');
    assert.deepEqual(cut([...first, ...['Demo', 'Email', 'Note'].map((type) => log('2026-08-01', type))], 8, ['date', 'type']).keys, ['2026-08 Call', '2026-08 Demo', '2026-08 Email', '2026-08 Note'], 'half of what fits: whole months alone');
    // Whatever order the rows came in (a delivery's query, the app's list): the same rows, in the same order.
    assert.deepEqual(cut([...first].reverse(), 8, ['date', 'type']), f, 'REGRESSION: an email and Home show other rows of one month');

    // Logs with no day sort last: never the latest.
    const none = [...acts, log('', 'Call'), log('', 'Email')];
    const n = cut(none, 7, ['date', 'type']);
    assert.deepEqual([n.keys.length, n.keys.at(-1), n.undated, n.said], [7, '2026-08 Call', 2, ['Showing the latest 7 of 22 groups. 2 with no day left out.']], 'REGRESSION: rows with no day counted as the latest');
    assert.equal(cut(none, 30, ['date', 'type']).keys.at(-1).startsWith('None'), true, 'uncut, they are drawn');
    assert.deepEqual(cut([acts[0], ...types.map((type) => log('', type))], 8, ['date', 'type']), { keys: ['2025-01 Call'], said: ['Showing the latest 1 of 10 groups. 9 with no day left out.'], groups: 10, undated: 9 }, 'a whole month is no part of one');
    const bare = [log('', 'Call'), log('', 'Email'), log('', 'Note')];
    assert.deepEqual([cut(bare, 2, ['date', 'type']).keys.length, cut(bare, 2, ['date', 'type']).said], [2, ['Showing the top 2 of 3 groups.']], 'no month at all');
    // The month second, and deals by close month: as they were.
    assert.deepEqual(cut(two, 3, ['type', 'date']).said, ['Showing the top 3 of 40 groups.']);
    const deals = Array.from({ length: 5 }, (_, i) => ({ id: `d${i}`, stage: 'Proposal', arr: '1', forecastedCloseDate: `2026-0${i + 1}-10`, createdDate: '2026-01-01' }));
    const o = runReport({ source: 'Opportunities', dims: ['close_date'], metrics: ['deals'], limit: 2 }, { ...data, opportunities: deals }, { today: TODAY, fiscalStart: 1 });
    assert.deepEqual([o.rows.map(x => x.keys[0]), o.warnings], [['2026-01', '2026-02'], ['Showing the top 2 of 5 groups.']]);
});

test('limit and warnings: the top N groups with a note; a dropped field is named; the stage dimension sorts in the org\'s stage order with the closes last', () => {
    const r = run({ source: 'Opportunities', dims: ['owner', 'stage'], metrics: ['deals'], limit: 2 });
    assert.equal(r.rows.length, 2);
    assert.match(r.warnings[0], /Showing the top 2 of 4 groups/);
    const dropped = run({ source: 'Opportunities', dims: [{ id: 'competitor', label: 'Competitor' }, 'stage'], metrics: ['deals'] });
    assert.match(dropped.warnings[0], /1 field this report was saved with no longer exists for Opportunities: Competitor/);
    const stages = run({ source: 'Opportunities', dims: ['stage'], metrics: ['deals'] });
    assert.deepEqual(stages.rows.map(x => x.keys[0]), ['Discovery', 'Proposal', 'Closed Won', 'Closed Lost']);
});

// ── the chart shapes ─────────────────────────────────────────────────────────

test('chartData: bar, stacked (two dims), line (a month dim), funnel (the stage dim), table, kpi — and a named fallback when the definition cannot support the chart', () => {
    const two = run({ source: 'Opportunities', dims: ['owner', 'stage'], metrics: ['revenue'] });
    const bar = chartData(two, 'bar');
    assert.equal(bar.kind, 'bar'); assert.equal(bar.fallbackFrom, null);
    assert.match(bar.note, /Grouped by Owner only/);
    const st = chartData(two, 'stacked');
    assert.equal(st.kind, 'stacked'); assert.deepEqual(st.labels, ['Karen', 'Ryan']);
    assert.deepEqual(st.series.map(s => s.name).sort(), ['Closed Lost', 'Closed Won', 'Discovery', 'Proposal']);
    const one = run({ source: 'Opportunities', dims: ['owner'], metrics: ['revenue'] });
    const stFall = chartData(one, 'stacked');
    assert.equal(stFall.kind, 'bar'); assert.equal(stFall.fallbackFrom, 'stacked'); assert.match(stFall.note, /needs two dimensions/);
    const lineFall = chartData(one, 'line');
    assert.equal(lineFall.kind, 'bar'); assert.match(lineFall.note, /needs a date dimension/);
    const months = run({ source: 'Opportunities', dims: ['close_date'], metrics: ['deals'] });
    const line = chartData(months, 'line');
    assert.equal(line.kind, 'line'); assert.deepEqual(line.labels, ['Jun 2026', 'Jul 2026', 'Oct 2026', 'None']);
    const funnel = chartData(run({ source: 'Opportunities', dims: ['stage'], metrics: ['deals'] }), 'funnel');
    assert.equal(funnel.kind, 'funnel'); assert.deepEqual(funnel.labels, ['Discovery', 'Proposal', 'Closed Won', 'Closed Lost']);
    assert.equal(chartData(one, 'funnel').fallbackFrom, 'funnel');
    const table = chartData(two, 'table');
    assert.equal(table.kind, 'table'); assert.equal(table.rows.length, 4); assert.deepEqual(table.rows[0].cells, ['Karen', 'Closed Won']);
    const kpi = chartData(run({ source: 'Opportunities', dims: [], metrics: ['revenue', 'deals'] }), 'kpi');
    assert.deepEqual(kpi.cards.map(c => c.label), ['Revenue', '# of deals']);
    assert.equal(chartData(run({ source: 'Opportunities', dims: [], metrics: ['revenue'] }), 'bar').fallbackFrom, 'bar', 'no dimension → the totals, and it says so');
    assert.equal(chartData(one, 'heatmap').kind, 'table', 'a chart the component never drew (an old saved report) is a table');
});

test('formatMetric: money short, days, scores, integers and one decimal; a null is a dash', () => {
    assert.equal(formatMetric(1250000, 'money'), '$1.3M'); assert.equal(formatMetric(40000, 'money'), '$40K'); assert.equal(formatMetric(950, 'money'), '$950');
    assert.equal(formatMetric(73.6, 'days'), '74d'); assert.equal(formatMetric(70, 'score'), '70');
    assert.equal(formatMetric(4, 'int'), '4'); assert.equal(formatMetric(8.5, 'int'), '8.5');
    assert.equal(formatMetric(null, 'money'), '—'); assert.equal(formatMetric(NaN, 'int'), '—');
});

// ── the tab and the chart (scans) ────────────────────────────────────────────

test('the builder is wired to the engine: sources and charts from the module, fields per source, Update runs the query, the preview is ReportChart, the period is a real select, the decorative controls are gone', () => {
    const s = code(read('src/Tabs/ReportsTab.jsx'));
    assert.ok(s.includes("import { REPORT_SOURCES, REPORT_PERIODS, REPORT_CHARTS, fieldsFor, filtersFor, whereLabel, runReport, groupsOf, historyReportOf } from '../utils/reportQuery.js';"));   // the filters since §0.139
    assert.ok(s.includes("import ReportChart from '../components/ReportChart.jsx';"));
    assert.ok(s.includes('        const SOURCES = REPORT_SOURCES;') && s.includes('        const CHART_TYPES = REPORT_CHARTS;'));
    assert.ok(!s.includes("'Quotes'") && !s.includes("id:'heatmap'"), 'no source the tab does not hold, no chart the component does not draw');
    assert.ok(s.includes('    const runBuilder = () => runReport(builderDefinition(), builderData(), { fiscalStart: fiscalStartOf(settings?.fiscalYearStart) });'));
    assert.ok(s.includes("<UpdateBtn dirty={builderDirty} onPress={()=>{setBuilderResult(runBuilder());setBuilderDirty(false);setBuilderRendered(true);}}/>"), 'Update preview RUNS the query');
    assert.match(s, /const UpdateBtn = \(\{dirty, onPress\}\) => \(\s*<button onClick=\{onPress\}/, 'the button presses it');
    assert.ok(s.includes('<ReportChart result={builderResult} chartType={builderChart}/>'));
    assert.ok(s.includes('            const fields = fieldsFor(builderSource);'), 'the fields are the source\'s');
    assert.ok(s.includes("setBuilderDims([...builderDims,{id:d.id,label:d.label,kind:'dim'}])") && s.includes("setBuilderMetrics([...builderMetrics,{id:m.id,label:m.label,kind:'metric'}])"), 'chips store the engine\'s ids');
    assert.ok(s.includes("<select value={builderPeriod} onChange={e=>{ setBuilderPeriod(e.target.value); setBuilderDirty(true); }}"), 'the period is a real control');
    assert.ok(!s.includes('+ Add filter') && !s.includes('Previous quarter <span') && !s.includes("builderTab==='Format'"), 'the labels with nothing behind them are gone');
    assert.ok(s.includes("<TabStrip tabs={['Data','Filters','Chart']} active={builderTab} onChange={setBuilderTab}\n"));
    assert.ok(!s.includes("<TabStrip tabs={['Data','Filters','Chart','Format']}"));
});

test('a saved report OPENS into the builder and saves back to its own row; the name is an input outside the inline header; the leads reach the builder', () => {
    const s = code(read('src/Tabs/ReportsTab.jsx'));
    assert.ok(s.includes('    const openSavedReport = (r) => {'));
    // Since §0.135 the card is a module-scope LibraryCard whose onOpen is the
    // library's openCard — a template report opens its template, any other
    // opens INTO the builder.
    assert.ok(s.includes("const openCard = (r) => { if (r.config?.templateId) setActiveTemplate(r.config.templateId); else openSavedReport(r); };"), 'the library card opens a builder report');
    assert.ok(s.includes("onOpen={openCard} onPin={togglePin} onShare={toggleShare} onDeliver={openDelivery} onDelete={confirmDelete}/>"), 'and the card is wired to it');
    assert.ok(!s.includes('opening it is not wired yet'));
    assert.ok(s.includes("        setEditingReportId(r.id);") && s.includes("        setBuilderResult(runReport({ source: src, dims, metrics, period, from, to, where, limit: chart === 'table' ? 200 : 12 }, builderData(), { fiscalStart: fiscalStartOf(settings?.fiscalYearStart) }));"), 'opening runs the saved definition (the filters and the custom bounds with it since §0.139)');
    assert.ok(s.includes("                method: existingId ? 'PUT' : 'POST',"), 'a reopened report saves in place');
    assert.ok(s.includes("onSave={()=>handleSaveReport({ id: editingReportId, name: builderName.trim() || 'Untitled report', source:builderSource, dims:builderDims, metrics:builderMetrics, chartType:builderChart, filters:{ period: builderPeriod, from: builderPeriod==='custom' ? builderFrom : '', to: builderPeriod==='custom' ? builderTo : '', where: builderWhere },"), 'the save carries the id, the name, the period and (§0.139) the filters');
    // Moved pin (§0.250): an answer with no row merges over the row in the list (its maker and schedule kept) —
    // tests/maker-reports.test.mjs runs it.
    assert.ok(s.includes('setSavedReportsList(prev => prev.some(r => r.id === saved.id) ? prev.map(r => r.id === saved.id ? (listed || keptInPlace(r)) : r) : [listed || saved, ...prev]);'), 'the library updates in place');
    assert.ok(s.includes('<input value={builderName} onChange={e=>setBuilderName(e.target.value)} placeholder="Name this report" aria-label="Report name"'), 'the name input');
    const header = s.slice(s.indexOf('\nconst BuilderHeader = ('), s.indexOf('\nfunction SavedReportsTab('));
    assert.ok(header.length > 800 && header.length < 6000, 'the header slice is bounded');
    assert.ok(!header.includes('<input'), 'REGRESSION: a form control in the header: the name is typed outside it');
    assert.ok(s.includes('function SavedReportsTab({ showConfirm, accounts = [], reportData, reportsOpps, reportsTimedActivities, activities, sellers = [], scopeMembers = [], settings, currentUser, savedReportsList: savedReportsListProp, setSavedReportsList: setSavedReportsListProp, savedReportsUnread = \'\', onReadSavedAgain, linkDeals = [], contacts = [], gateIds }) {'));
    assert.ok(s.includes('    const builderData = () => reportData;'), 'the lists it runs over are the rule\'s, the sliced leads among them, never the raw arrays (tests/report-scope.test.mjs runs them)');
    assert.ok(!s.includes("setBuilderTab('data')"), 'the tab key is Data — a lowercase key showed no tab');
});

test('ReportChart draws every kind the engine names, at module scope, from the shared tokens', () => {
    const s = code(read('src/components/ReportChart.jsx'));
    assert.ok(s.includes("import { T } from '../tokens.js';"));
    assert.ok(s.includes("import { chartData, formatMetric } from '../utils/reportQuery.js';"));
    for (const k of ['kpi', 'table', 'stacked', 'line', 'funnel']) assert.ok(s.includes(`c.kind === '${k}'`), k);
    assert.ok(s.includes('export default function ReportChart({ result, chartType }) {'));
    assert.ok(s.includes('<Note text={c.note} />'), 'a fallback is said on screen');
    assert.ok(!/function ReportChart[\s\S]*const [A-Z]\w* = \(/.test(s), 'no component declared inside the component');
});
