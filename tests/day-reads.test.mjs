// day-reads.test.mjs — a day a member reads is a calendar day (state §0.427; guide §18b240): how long ago is said by one
// function, a stored day is never read through `new Date`, and a helper that reads the clock is handed the day on the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';
import { computeEngagement, leadFeatures } from '../netlify/functions/score-lead.mjs';
import { agoLabel } from '../src/utils/jobHealth.js';
import { agoWords, daysSince, earliestFirst, latestFirst, calendarDays } from '../src/utils/dateLocal.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url)).replace(/\\/g, '/');
const read = (f) => readFileSync(ROOT + f, 'utf8').replace(/\r\n/g, '\n');
const walk = (d) => readdirSync(ROOT + d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.(m?js|jsx)$/.test(e.name) ? [`${d}/${e.name}`] : []));
const SRC = walk('src'), FUNCTIONS = walk('netlify/functions');
const treeOf = (code) => parse(code, { sourceType: 'module', plugins: ['jsx'] }).program;
const each = (node, seen) => {
    if (!node || typeof node.type !== 'string') return;
    seen(node);
    for (const k of Object.keys(node)) for (const c of [node[k]].flat()) if (c && typeof c.type === 'string') each(c, seen);
};

const cut = (f, from, to) => { const s = read(f), i = s.indexOf(from); assert.ok(i >= 0 && s.indexOf(to, i) > i, from); return s.slice(i, s.indexOf(to, i)); };

// ── HOW LONG AGO ─────────────────────────────────────────────
const at = (day, hour, min = 0) => new Date(2026, 11, day, hour, min);   // December 2026, on this machine's own clock

test('DR1 how long ago: minutes, hours for the first 24, then calendar days', () => {
    const now = at(23, 9);   // Wednesday, 9 in the morning
    const said = (d, opts) => agoWords(d, now, opts);
    assert.deepEqual([said(at(23, 9, 5)), said(at(23, 8, 59)), said(at(23, 8, 1)), said(at(23, 7, 20))], ['just now', '1m ago', '59m ago', '1h ago']);
    assert.equal(said(at(22, 23)), '10h ago', 'last night, within the day');
    assert.equal(said(at(22, 8)), 'yesterday');
    assert.equal(said(at(21, 23)), '2d ago', 'REGRESSION: Monday 11 pm read "yesterday" on Wednesday morning, 34 hours on');
    assert.equal(said(at(17, 23)), '6d ago');
    assert.equal(said(at(16, 10)), 'Dec 16', 'a week off, its date');
    assert.equal(agoWords(new Date(2025, 11, 16, 10), now), 'Dec 16, 2025');
    assert.deepEqual([said(at(23, 8, 59), { long: true }), said(at(23, 8, 30), { long: true }), said(at(23, 8), { long: true }), said(at(23, 4), { long: true }), said(at(22, 8), { long: true }), said(at(20, 8), { long: true })],
        ['1 minute ago', '30 minutes ago', '1 hour ago', '5 hours ago', 'yesterday', '3 days ago']);
    assert.deepEqual([null, '', 'never'].map((v) => said(v)), ['—', '—', '—']);
    assert.equal(said(at(23, 8).toISOString()), '1h ago', 'as an audit row holds it');
    assert.equal(agoWords(new Date(Date.now() - 5000)), 'just now', 'to now, handed none');
});

// The screens that say it. A list that counts a stored DAY (daysSince, calendarDays) says its own words and stands apart.
const SAID_BY = {
    'src/Tabs/AdminView.jsx': 1, 'src/Tabs/settings/audit/AuditDetail.jsx': 1, 'src/Tabs/settings/data/ExportDetail.jsx': 1, 'src/Tabs/settings/people/UsersDetail.jsx': 1,
    'src/Tabs/TasksTab.jsx': 1, 'src/components/modals/OpportunityModal.jsx': 2, 'src/utils/settingsCards.js': 1,
};
// A day worked out of minutes or hours: 1440, 2880, 10080, or hours over 24.
const DAY_OF_A_SPAN = /\b(?:1440|2880|10080)\b|60 \* 24\b|\b(?:h|diffH|hours?|hrs) ?\/ ?24\b/;
const SPANS = {
    'src/Tabs/settings/integrations/AutomationsDetail.jsx': [1, 'hours for the first 24, then the date: no count of days'],
    'src/Tabs/settings/integrations/WebhooksDetail.jsx': [1, 'the same'],
    'src/Tabs/DispatchTab.jsx': [1, "a service plan's response time, in days when it is whole days: a length, no day"],
    'src/utils/dateLocal.js': [1, 'agoWords itself'],
};
test('DR2 THE GUARD: no screen works a day out of minutes or hours; each says how long ago through agoWords', () => {
    const calls = {}, spans = {};
    for (const f of SRC) read(f).split('\n').forEach((l) => {
        if (/^\s*(\/\/|\*)/.test(l)) return;
        const n = (l.match(/\bagoWords\(/g) || []).length; if (n && !l.includes('export function')) calls[f] = (calls[f] || 0) + n;
        if (DAY_OF_A_SPAN.test(l)) spans[f] = (spans[f] || 0) + 1;
    });
    assert.deepEqual(calls, SAID_BY);
    assert.deepEqual(spans, Object.fromEntries(Object.entries(SPANS).map(([f, [n]]) => [f, n])));
    for (const old of ["if (diffMin < 2880) return 'yesterday';", 'return `${Math.floor(mins / 1440)}d ago`;', 'if (diffMin < 60 * 24) return x;', 'const diffD = Math.round(diffH / 24);', "Math.round(diffH/24) + 'd ago'", 'return `${Math.round(h / 24)}d ago`;']) assert.ok(DAY_OF_A_SPAN.test(old), old);
});

test('DR2b an API key used last night reads "1d ago" this morning, not "today"', () => {
    const fmt = new Function('daysSince', cut('src/Tabs/settings/integrations/ApiKeysDetail.jsx', '    const fmtDate = ', '    const activeCount') + 'return fmtDate;');
    const said = (days) => fmt(() => days)('2026-01-05T23:00:00Z');
    assert.deepEqual([said(0), said(1), said(6), said(7), said(30)], ['today', '1d ago', '6d ago', '1w ago', 'Jan 5, 2026'], 'REGRESSION: the days worked out of the hours');
});

test('DR2c a job last run 60 hours ago ran two calendar days ago', () => {
    const now = at(23, 13).getTime(), H = 3600000;   // Wednesday, 1 in the afternoon
    assert.deepEqual([agoLabel(60 * H, now), agoLabel(48 * H, now), agoLabel(47 * H, now), agoLabel(90 * H, now)], ['2d ago', '2d ago', '47h ago', '4d ago'], 'REGRESSION: Monday 1 am read "3d ago"');
    assert.equal(agoLabel(72 * H), '3d ago', 'to now, handed none');
});

// ── A STORED DAY IS NEVER READ THROUGH new Date ──────────────
test('DR3 two stored days in order, either way; one missing or unreadable is last', () => {
    const days = ['2026-12-05', '', '2026-11-30', null, 'soon', '2027-01-01', '2026-12-05'];
    assert.deepEqual([...days].sort(earliestFirst), ['2026-11-30', '2026-12-05', '2026-12-05', '2027-01-01', '', null, 'soon']);
    assert.deepEqual([...days].sort(latestFirst), ['2027-01-01', '2026-12-05', '2026-12-05', '2026-11-30', '', null, 'soon']);
    assert.deepEqual([earliestFirst('2026-12-05', '2026-12-05'), earliestFirst('', null), latestFirst('2026-12-06', '2026-12-05') < 0], [0, 0, true]);
});

const DAY_NAMED = /^(?:date|[a-z]\w*Date|\w+_date|rawDate)$/;
// The values it can be, through what leaves each a day: `x || y`, `c ? x : y`, String(x), `x.slice(0, 10)`, `(x)`. A day handed on
// under another name (a parameter, a key that is no day's) is not followed: score-lead's `at` is held by DR9.
const values = (n) => (n?.type === 'LogicalExpression' ? [n.left, n.right].flatMap(values) : n?.type === 'ConditionalExpression' ? [n.consequent, n.alternate].flatMap(values) : [inside(n)]);
const inside = (n) => {
    if (/^(Logical|Conditional)Expression$/.test(n?.type)) return values(n).find((v) => isDay(v)) ?? n;
    if (n?.type === 'CallExpression' && n.callee.name === 'String') return inside(n.arguments[0]);
    if (/^(Optional)?CallExpression$/.test(n?.type) && ['slice', 'trim', 'substring'].includes(n.callee.property?.name)) return inside(n.callee.object);
    return n;
};
const isDay = (n) => /^(Optional)?MemberExpression$/.test(n?.type) && !n.computed && DAY_NAMED.test(n.property.name);
const isMade = (n) => n.type === 'NewExpression' && n.callee.name === 'Date' && n.arguments.length === 1;
const isParsed = (n) => n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.object.name === 'Date' && n.callee.property.name === 'parse';
function daysReadIn(code) {
    const tree = treeOf(code), names = new Set(), hits = [];
    each(tree, (n) => { if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && isDay(inside(n.init))) names.add(n.id.name); });
    each(tree, (n) => { if (!isMade(n) && !isParsed(n)) return; if (values(n.arguments[0]).some((v) => isDay(v) || (v?.type === 'Identifier' && names.has(v.name)))) hits.push(`${n.loc.start.line}: ${code.slice(n.start, n.end)}`); });
    return hits;
}
test('DR4 THE GUARD: a stored day is never handed to new Date or Date.parse — by its field, or by a name it was given', () => {
    for (const f of [...SRC, ...FUNCTIONS]) assert.deepEqual(daysReadIn(read(f)), [], `${f}: UTC midnight, the evening before in the Americas — parseLocalDate, calendarDays, earliestFirst or latestFirst`);
    for (const bad of ["deals.sort((a, b) => new Date(a.forecastedCloseDate || '9999') - new Date(b.forecastedCloseDate || '9999'))", 'if (new Date(prev.date) > now) n++;', 'const due = t.dueDate; if (new Date(due) < now) n++;',
        'const day = String(r.due_date).slice(0, 10); const at = Date.parse(day);', 'const d = new Date(o?.stageChangedDate ?? x);', 'new Date(x.createdAt || x.date)', 'new Date(c ? x.date : y)', 'const d = x.at || x.date; new Date(d)']) assert.ok(daysReadIn(bad).length, bad);
    for (const good of ["new Date(t.dueDate + 'T12:00:00')", 'new Date(a.createdAt)', 'const at = a.createdAt; new Date(at);', 'new Date(2026, 1, 1)', 'parseLocalDate(t.dueDate)', 'new Date(d.expiresAt)']) assert.deepEqual(daysReadIn(good), [], good);
});

const isDate = (n) => n?.type === 'NewExpression' && n.callee.name === 'Date';
function spokenIn(code) {
    const hits = [];
    each(treeOf(code), (n) => {
        const said = n.type === 'CallExpression' && n.callee.name === 'String' ? n.arguments : n.type === 'TemplateLiteral' ? n.expressions
            : n.type === 'BinaryExpression' && n.operator === '+' && [n.left, n.right].some((x) => x.type === 'StringLiteral' || x.type === 'TemplateLiteral') ? [n.left, n.right] : [];
        if (said.some(isDate)) hits.push(`${n.loc.start.line}: ${code.slice(n.start, n.end)}`);
    });
    return hits;
}
test('DR5 THE GUARD: no Date is turned into text by String(), a template or a +', () => {
    for (const f of [...SRC, ...FUNCTIONS]) assert.deepEqual(spokenIn(read(f)), [], `${f}: a Date's own words, on whatever clock runs it`);
    for (const bad of ['String(new Date())', 'const s = `Sent ${new Date(at)}`;', "'Sent ' + new Date()"]) assert.equal(spokenIn(bad).length, 1, bad);
    for (const good of ['String(new Date().getMonth())', '`${new Date().getTime()}`', 'new Date() - new Date(at)', '`Sent ${agoWords(at)}`']) assert.deepEqual(spokenIn(good), [], good);
});

// ── A HELPER THAT READS THE CLOCK ────────────────────────────
// Each exported function of src/utils with a parameter that falls back to the clock: right in the browser, UTC's on the server.
const CLOCK = /\b(?:todayLocal|todayYmd)\(\)|\bnew Date\(\)|\bDate\.now\(\)/;
const helpers = new Map();
for (const f of SRC.filter((x) => x.startsWith('src/utils/'))) {
    const code = read(f);
    for (const d of treeOf(code).body) {
        if (d.type !== 'ExportNamedDeclaration' || !d.declaration) continue;
        const made = d.declaration.type === 'FunctionDeclaration' ? [[d.declaration.id.name, d.declaration]] : (d.declaration.declarations || []).filter((v) => /Function/.test(v.init?.type)).map((v) => [v.id.name, v.init]);
        for (const [name, fn] of made) {
            const i = fn.params.findIndex((p) => p.type === 'AssignmentPattern' && CLOCK.test(code.slice(p.start, p.end)));
            if (i < 0) continue;
            const p = fn.params[i].left;   // a plain parameter, or the key of an options object
            const key = p.type !== 'ObjectPattern' ? null : p.properties.find((x) => x.value?.type === 'AssignmentPattern' && CLOCK.test(code.slice(x.start, x.end)))?.key.name;
            helpers.set(name, { i, key: key ?? null });
        }
    }
}
const clockCallsIn = (code) => {
    const hits = [], names = new Set();
    each(treeOf(code), (n) => { if (n.type === 'ImportDeclaration' && /src\/utils\//.test(n.source.value)) for (const s of n.specifiers) names.add(s.local.name); });
    each(treeOf(code), (n) => {
        const h = n.type === 'CallExpression' && names.has(n.callee.name) ? helpers.get(n.callee.name) : null;
        if (!h) return;
        const arg = n.arguments[h.i];
        if (arg && (!h.key || arg.type !== 'ObjectExpression' || arg.properties.some((x) => x.type === 'SpreadElement' || x.key?.name === h.key))) return;
        hits.push(n.callee.name);
    });
    return hits;
};
// Named: what reads the clock as an instant, and says no day.
const HANDED_NONE = {
    'netlify/functions/dispatch-status.mjs': ['statusLinkExpired'],   // hours since the job ended
    'netlify/functions/quotes.mjs': ['approvalTierStats'],            // the approvals of the last 90 × 24 hours
};
test('DR6 THE GUARD: on the server a helper that falls back to the clock is handed its day', () => {
    for (const name of ['daysSince', 'agoWords', 'todayYmd', 'currentFiscalYear', 'periodRange', 'deliveryToday', 'timelineBucket']) assert.ok(helpers.has(name), name);
    assert.ok(helpers.size >= 28, `the helpers seen (${helpers.size})`);
    const none = {};
    for (const f of FUNCTIONS) { const c = clockCallsIn(read(f)); if (c.length) none[f] = c; }
    assert.deepEqual(none, HANDED_NONE, "the function's clock is UTC's: hand it requestDay(event), or the member's day (dayInZone)");
    const from = (line) => clockCallsIn(`import { daysSince, periodRange } from '../../src/utils/dateLocal.js';\n${line}`);
    assert.deepEqual([from('daysSince(d.date)'), from('daysSince(d.date, day)'), from('periodRange(p, 1)'), from('periodRange(p, 1, { from })'), from('periodRange(p, 1, { today })'), from('periodRange(p, 1, opts)')],
        [['daysSince'], [], ['periodRange'], ['periodRange'], [], []]);
});

// ── THE TWO SCREENS THAT COMPARED A DAY WITH AN INSTANT ──────
test('DR7 Home’s "completed this week": a task with no day of its own counts by the member’s day of its last save', () => {
    const week = new Function('myTasks', 'weekStartStr', 'dayOf', cut('src/Tabs/HomeTab.jsx', '    const weekCompletedTasks = ', '    const stillOpenTasks') + 'return weekCompletedTasks.map((t) => t.id);');
    const dayOf = (v) => (v === '2026-12-20T03:00:00Z' ? '2026-12-19' : v || '');   // Saturday 9 pm in Chicago
    assert.deepEqual(week([{ id: 'sat', status: 'Completed', updatedAt: '2026-12-20T03:00:00Z' }, { id: 'sun', status: 'Completed', completedDate: '2026-12-20' }, { id: 'open', status: 'Open', completedDate: '2026-12-21' },
        { id: 'late', completed: true, completedDate: '2026-12-19' }, { id: 'none', completed: true }], '2026-12-20', dayOf), ['sun'], 'REGRESSION: Saturday evening counted in the week that began on Sunday');
});

test('DR8 a technician’s certification is good through the day it expires', () => {
    const certs = (dispatchCerts) => { const why = [], blockers = []; const score = new Function('tech', 'why', 'blockers', 'calendarDays', 'todayLocal', 'let score = 0;\n' + cut('src/Tabs/DispatchTab.jsx', '    // Cert currency (15pts)', '    // Hours cap (10pts)') + 'return score;')({ dispatchCerts }, why, blockers, calendarDays, () => '2026-12-22'); return [score, why, blockers]; };
    assert.deepEqual(certs([{ name: 'EPA', expiresAt: '2026-12-22' }, 'OSHA 10', { name: 'Gas' }]), [15, ['3 certs current'], []], 'REGRESSION: expired from the evening before its last day');
    assert.deepEqual(certs([{ name: 'EPA', expiresAt: '2026-12-21' }, { name: 'Gas', expiresAt: '2027-01-01' }]), [8, [], ['Expired cert · 1 need renewal']]);
    assert.deepEqual(certs([{ name: 'EPA', expiresAt: 'soon' }]), [15, ['1 cert current'], []], 'a day that cannot be read has not passed');
    assert.deepEqual(certs([]), [10, [], []]);
});

test('DR9 a lead scored on the day it was first touched: the day read at noon, an instant as it is', () => {
    const rules = { max: 100, rules: [{ id: 'r', op: 'recency', points: 100, decayHalfLifeDays: 1 }] };
    const noon = new Date(2026, 11, 22, 12).getTime(), DAY = 86400000;
    const points = (lead, now) => computeEngagement(lead, rules, now).matched[0]?.points;
    assert.deepEqual([points({ firstTouchDate: '2026-12-22' }, noon), points({ firstTouchDate: '2026-12-22' }, noon + DAY), points({ createdAt: new Date(noon - DAY).toISOString() }, noon), points({ firstTouchDate: 'soon' }, noon)],
        [100, 50, 50, undefined], 'REGRESSION: a day read as UTC midnight, hours older than it is');
    const calls = { max: 100, rules: [{ id: 'r', op: 'event', event: 'Call', points: 100, decayHalfLifeDays: 1 }] };
    const logged = (day) => computeEngagement({}, calls, noon, [{ type: 'Call', at: day }]).matched[0]?.points;
    assert.deepEqual([logged('2026-12-22'), logged('2026-12-21'), logged(new Date(noon - DAY).toISOString()), logged('soon')], [100, 50, 50, undefined], 'REGRESSION: a call of the same day scored as older than the first touch');
    const recency = (lead, now) => leadFeatures(lead, [], {}, now)[2];
    assert.deepEqual([recency({ firstTouchDate: '2026-12-22' }, noon), recency({}, noon), recency({ createdAt: new Date(noon - 30 * DAY) }, noon).toFixed(4)], [1, 0, Math.exp(-1).toFixed(4)]);
});

test('DR10 the bell counts from the last activity that has a day', () => {
    const since = new Function('oppActivities', 'daysSince', 'latestFirst', 'now', cut('src/App.jsx', '                    const daysSinceActivity = ', '                    if (daysSinceActivity > 14') + 'return daysSinceActivity;');
    const days = (...list) => since(list.map((date) => ({ date })), daysSince, latestFirst, at(22, 9));
    assert.equal(days(null, '2026-10-01', '', '2026-09-01'), 82, 'REGRESSION: one activity with no day, and the deal was never said as quiet');
    assert.deepEqual([days('2026-12-22'), days(null)], [0, null]);
});

test('DR11 this file is graded by the harness', () => {
    assert.match(read('scripts/mutate-import.mjs'), /^const SUITES = '[^']*\btests\/day-reads\.test\.mjs\b/m);
});
