// tests/forecast-call.test.mjs
//
// The Forecast ledger's editable Commit went through updateRepField → users PUT,
// and users.mjs sanitize() carried neither `commit` nor `bestCase`, so a typed
// commit was 0 again on refresh (state §0.80, handoff item 18). It is now a
// per-quarter call in profile.forecastCalls, validated by one pure module on both
// sides (state §0.84). The same batch gave the tab's inert buttons real
// destinations, Home's quota card the quarter's own figures, and the tab an
// export (item 19). The pure cases first; the source scans pin the wiring.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanForecastCalls, forecastCallOf, withForecastCall, bestCaseOf, QUARTER_KEY_RE, forecastCallRequest, sameForecastCall, changedFigures, forecastCallWords, FORECAST_WORDS, figureToSave } from '../src/utils/forecastCall.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const KAREN = { id: 'usr_k', name: 'Karen Russell', forecastCalls: { '2026-Q4': { commit: 120000, bestCase: 180000 }, '2026-Q3': { commit: 50000 } } };

// ── the regression ───────────────────────────────────────────────────────────

test('REGRESSION: a commit is a quarter\'s call — Q4 FY2026\'s figure is not Q1 FY2027\'s', () => {
    assert.equal(forecastCallOf(KAREN, '2026-Q4').commit, 120000);
    assert.equal(forecastCallOf(KAREN, '2027-Q1').commit, null, 'the new quarter opens with no call, not last quarter\'s number');
    assert.equal(forecastCallOf(KAREN, '2026-Q3').commit, 50000);
    assert.equal(forecastCallOf(KAREN, '2026-Q3').bestCase, null);
});

test('a rep with no calls, or no rep at all, reads null — never a made-up number', () => {
    assert.deepEqual(forecastCallOf({ name: 'x' }, '2026-Q4'), { commit: null, bestCase: null });
    assert.deepEqual(forecastCallOf(null, '2026-Q4'), { commit: null, bestCase: null });
    assert.deepEqual(forecastCallOf({ forecastCalls: 'garbage' }, '2026-Q4'), { commit: null, bestCase: null });
});

// ── the validator (users.mjs sanitize runs it on every PUT) ──────────────────

test('cleanForecastCalls keeps only well-formed quarter keys and non-negative numbers', () => {
    const out = cleanForecastCalls({
        '2026-Q4': { commit: '120000', bestCase: 180000.5 },   // strings are read as numbers
        '2026-Q5': { commit: 1 },                              // no fifth quarter
        'Q4':      { commit: 1 },                              // no year
        '2026-Q1': { commit: -5, bestCase: 'abc' },            // both refused → quarter dropped
        '2026-Q2': { commit: 0 },                              // a typed 0 is a call
        '2026-Q3': 'not an object',
        '2025-Q4': null,
    });
    assert.deepEqual(out, { '2026-Q4': { commit: 120000, bestCase: 180000.5 }, '2026-Q2': { commit: 0 } });
});

test('cleanForecastCalls returns null for nothing, arrays, scalars and an emptied blob', () => {
    for (const v of [undefined, null, '', 0, 'x', [], [{ '2026-Q4': { commit: 1 } }], {}, { '2026-Q4': {} }, { '2026-Q4': { commit: null } }]) {
        assert.equal(cleanForecastCalls(v), null, JSON.stringify(v));
    }
});

test('the quarter key is quarters.js\'s: FY-Qn', () => {
    for (const k of ['2026-Q1', '2026-Q4', '1999-Q2']) assert.ok(QUARTER_KEY_RE.test(k), k);
    for (const k of ['2026-Q0', '2026-Q5', 'Q4 FY2026', '2026-q4', '26-Q4', '']) assert.ok(!QUARTER_KEY_RE.test(k), k);
});

// ── writing one quarter leaves the others alone ──────────────────────────────

test('withForecastCall sets one quarter\'s figure and carries every other quarter through', () => {
    const next = withForecastCall(KAREN, '2027-Q1', { commit: 90000 });
    assert.deepEqual(next, { '2026-Q4': { commit: 120000, bestCase: 180000 }, '2026-Q3': { commit: 50000 }, '2027-Q1': { commit: 90000 } });
    const patched = withForecastCall(KAREN, '2026-Q4', { bestCase: 200000 });
    assert.deepEqual(patched['2026-Q4'], { commit: 120000, bestCase: 200000 }, 'the other figure in the same quarter survives');
    assert.deepEqual(KAREN.forecastCalls['2026-Q4'], { commit: 120000, bestCase: 180000 }, 'the input is not mutated');
});

test('a blank clears the figure; a quarter with nothing left is removed; an empty blob is null', () => {
    assert.deepEqual(withForecastCall(KAREN, '2026-Q3', { commit: '' }), { '2026-Q4': { commit: 120000, bestCase: 180000 } });
    assert.equal(withForecastCall({ forecastCalls: { '2026-Q3': { commit: 1 } } }, '2026-Q3', { commit: null }), null);
    assert.deepEqual(withForecastCall({}, '2026-Q4', { commit: '75000' }), { '2026-Q4': { commit: 75000 } }, 'from nothing');
    assert.deepEqual(withForecastCall({}, '2026-Q4', { commit: -1 }), null, 'a negative is a refusal, not a 0');
});

test('withForecastCall refuses a malformed key rather than filing a call under it', () => {
    assert.throws(() => withForecastCall(KAREN, 'Q4', { commit: 1 }), /bad quarter key/);
    assert.throws(() => withForecastCall(KAREN, undefined, { commit: 1 }), /bad quarter key/);
});

// ── best case: the rep's figure, else a flagged estimate ─────────────────────

test('bestCaseOf is the rep\'s own figure when set, else 60% of open pipeline flagged as an estimate', () => {
    assert.deepEqual(bestCaseOf(KAREN, '2026-Q4', 500000), { value: 180000, estimated: false });
    assert.deepEqual(bestCaseOf(KAREN, '2026-Q3', 500000), { value: 300000, estimated: true });
    assert.deepEqual(bestCaseOf(null, '2026-Q3', '250000'), { value: 150000, estimated: true });
    assert.deepEqual(bestCaseOf({ forecastCalls: { '2026-Q3': { bestCase: 0 } } }, '2026-Q3', 500000), { value: 0, estimated: false }, 'a typed 0 is a call, not an estimate');
});

// ── the server stores it (the whole point of item 18) ────────────────────────

test('users.mjs sanitize carries forecastCalls through the shared validator', () => {
    const u = read('netlify/functions/users.mjs');
    assert.ok(u.includes("import { cleanForecastCalls } from '../../src/utils/forecastCall.js';"), 'one validator on both sides');
    assert.ok(u.includes('forecastCalls: cleanForecastCalls(data.forecastCalls),'), 'in the profile blob sanitize() rebuilds');
    // The blob is spread first by flatten(), so the key reaches the client as rep.forecastCalls.
    assert.ok(u.includes('...(row.profile || {}),'));
});

// ── the tab reads and writes per quarter ─────────────────────────────────────

const sm = read('src/Tabs/SalesManagerTab.jsx');

// Since §0.370 an unset Commit is an estimate, never $0 — the figure is RUN in tests/quota-pace.test.mjs.
test('buildRepStats reads this quarter\'s call, never the never-stored rep.commit', () => {
    assert.doesNotMatch(sm, /parseFloat\(rep\.commit\)/, 'the read of a field users.mjs never carried');
    assert.doesNotMatch(sm, /parseFloat\(rep\.bestCase\)/);
    assert.ok(sm.includes('bestCaseEstimated'), 'the estimate is flagged for the cell and the export');
});

// Moved in §0.315 (the one-figure save — OPEN_ITEMS §4.6; Jeff, 26 Oct: "Steps A and B"): each cell sends its quarter's
// one figure; the whole calls map is never sent (it put back another Manager's call). Run below.
test('the Commit and Best case cells send the quarter\'s one figure through saveForecastCall — never the rep\'s calls map', () => {
    assert.ok(sm.includes('onSave={v => { saveForecastCall(rs.rep.id, period.key, { commit: v }); setEditing(null); }} />'));
    assert.ok(sm.includes('onSave={v => { saveForecastCall(rs.rep.id, period.key, { bestCase: v }); setEditing(null); }} />'));
    assert.doesNotMatch(sm, /updateRepField/, "REGRESSION: the field's whole value sent — the rep's calls map from this tab's copy");
    assert.ok(sm.includes("await dbFetch('/.netlify/functions/users?forecast=true', {"), 'the one-figure route');
    assert.ok(sm.includes('function CallCell({ value, estimated, basis, editing, onEdit, onCancel, onSave, color })'), 'one cell component, module scope');
    assert.ok(sm.includes('function CallCell(') && sm.indexOf('function CallCell(') < sm.indexOf('function ForecastTab('), 'declared at module scope above the tab');
    assert.ok(sm.includes('period={curQ}'), 'the ledger is handed the current fiscal quarter');
});

test('every button on the Sales Manager tab has a handler (the batch-6 class, §0.76)', () => {
    // `[^>]*` stops at the first `>` — inside an `onClick={() => …}` that is the
    // arrow, but `onClick=` has already been seen by then, so the test still holds.
    const tags = sm.match(/<button\b[^>]*>/gs) || [];
    assert.ok(tags.length >= 24, `found ${tags.length} buttons`);
    const inert = tags.filter(t => !/\bonClick=/.test(t));
    assert.deepEqual(inert, [], 'buttons with no onClick');
});

test('Coach → / Coach / Open coaching open the note dialog addressed to that rep; Pipeline / Their pipeline view as them', () => {
    const coach = sm.match(/showCoachingNote\(\{ recipientIds: \[rs\.rep\.id\] \}\)/g) || [];
    assert.equal(coach.length, 3, 'the Forecast ledger, the Team card and the Today tab');
    // Repointed in §0.368 (A1): the press asks for the board WITH the slice — set as the move is taken, never on the leave
    // guard's Stay here (tests/viewing-slice.test.mjs VS7 runs it); by app id since §0.354 (was rs.rep.name).
    const pipe = sm.match(/setActiveTab\('pipeline', \{ viewing: rs\.rep\.id \}\)/g) || [];
    assert.equal(pipe.length, 2, 'the Team card and the Today tab');
    assert.ok(!/setViewingRep/.test(sm), 'REGRESSION (§0.368): Sales Manager sets the slice itself — before the guard asks, so Stay here left it set');
    assert.ok(!/viewing: rs\.rep\.name/.test(sm), 'REGRESSION (§0.354): the slice set by the rep\'s name');
    assert.ok(sm.includes("const scheduleOneOnOne = (rep) => {"), 'Schedule 1:1 opens a new task in the rail');
    assert.ok(sm.includes("setTaskRailId('new');") && sm.includes("setTaskRailMode('new');"));
    assert.ok(sm.includes("fn: () => scheduleOneOnOne(rs.rep)"));
    assert.ok(sm.includes('onClick={showCoachingNote}'), 'the bare "+ Add coaching note" button is unchanged');
});

test('the tab has an export: the ledger as CSV, named by the quarter, through the app\'s exportToCSV', () => {
    assert.ok(sm.includes('exportToCSV(`forecast-${period.key}.csv`,'));
    assert.ok(sm.includes("'Best case basis'"), 'the export says whether best case was called or estimated');
    assert.ok(sm.includes("['Team total',"));
    assert.ok(sm.includes("{exportingCSV === 'forecast' ? 'Exporting…' : 'Export CSV'}"));
    assert.ok(sm.includes('onClick={exportLedger}'));
});

// ── the dialog honours a preset, filtered to what the caller may address ─────

test('showCoachingNote takes a { recipientIds } preset and the dialog pre-ticks it', () => {
    const app = read('src/App.jsx');
    assert.ok(app.includes("const showCoachingNote = (preset) => setCoachingNoteModal(Array.isArray(preset?.recipientIds) ? { recipientIds: preset.recipientIds } : {});"));
    const dlg = read('src/components/modals/CoachingNoteDialog.jsx');
    assert.ok(dlg.includes('initialRecipientIds = [] }) {'));
    assert.ok(dlg.includes('const [picked, setPicked] = useState(() => new Set(initialRecipientIds));'));
    assert.ok(dlg.includes("const preset = (coachingNoteModal.recipientIds || []).filter(id => reps.some(r => r.id === id));"), 'a Manager cannot be handed a rep outside their teams');
    assert.ok(dlg.includes('initialRecipientIds={preset}'));
});

// ── Home's quota card is this quarter's ──────────────────────────────────────

test('Home: the quota is the quarter\'s own figure and closed is won by close day inside it — not annual ÷ 4 against every win ever', () => {
    const home = read('src/Tabs/HomeTab.jsx');
    assert.ok(home.includes("import { quarterAttainment } from '../utils/pipelineReport';"), 'the rule Sales Manager and the digest read (state §0.350)');
    assert.ok(home.includes("import { laneReader } from '../utils/stages.js';"));
    assert.ok(home.includes('quarterAttainment(myUserObj, myOpps, period);'), 'this quarter of THIS fiscal year\'s plan (state §0.203), won by close day inside it — one rule (§0.350)');
    assert.ok(home.includes('    const period       = currentQuarter(fiscalStart, now);'), 'the fiscal quarter, as Sales Manager reads it');
    assert.ok(home.includes('    const myUserObj      = myProfileHere;'), 'the member\'s own row for this org — a rep\'s member list is names only, so the card read $0');
    assert.doesNotMatch(home, /myAnnualQuota\s*\/\s*4/, 'annual ÷ 4 (a quarterly plan read $0)');
    assert.doesNotMatch(home, /\['Negotiation','Closing'/, 'a typed stage list naming stages no deal is in');
    assert.ok(home.includes('const laneOf         = laneReader(settings);'));
    // Commit is Sales Manager's figure since §0.370 (commitOf, openCommitArr — RUN in tests/quota-pace.test.mjs).
    assert.equal((home.match(/const quarterStart = /g) || []).length, 1, 'one window, not two');
    assert.ok(home.includes('const qLabel = todayQk ? `Q${todayQk.q} FY${todayQk.fiscalYear}` : `Q${quarter}`;'), 'the card is labelled with the quarter it measures');
    assert.doesNotMatch(home, /getQuarterLabel\(q, opp\.forecastedCloseDate\)/, 'the first-forecast-bucket label');
});

// ── The one-figure save (state §0.315) ───────────────────────────────────────
// OPEN_ITEMS §4.6; the profile batch's Q3 (Jeff, 26 Oct: "Steps A and B"): PUT /users?forecast=true merges one quarter's
// named figure into the stored calls. Its request is read here; the server branch runs in tests/forecast-save.test.mjs,
// and against the test database in tests/integration/forecast-calls.itest.mjs.

test('§0.315 forecastCallRequest: a quarter and the figures it names — a number of 0 or more, or blank / null to clear — else the words and the field — RUN', () => {
    const ok = (body, figures) => assert.deepEqual(forecastCallRequest(body), { quarter: body.quarter, figures }, JSON.stringify(body));
    ok({ quarter: '2026-Q4', commit: 120000 }, { commit: 120000 });
    ok({ quarter: '2026-Q4', bestCase: '2500.5' }, { bestCase: 2500.5 });
    ok({ quarter: '2026-Q4', commit: 0 }, { commit: 0 });
    ok({ quarter: '2026-Q4', commit: '0' }, { commit: 0 });
    ok({ quarter: '2026-Q4', commit: '1e5' }, { commit: 100000 });
    ok({ quarter: '2026-Q4', commit: ' 12 ' }, { commit: 12 });
    ok({ quarter: '2026-Q4', commit: '.5' }, { commit: 0.5 });
    ok({ quarter: '2026-Q4', commit: '' }, { commit: null });
    ok({ quarter: '2026-Q4', bestCase: null }, { bestCase: null });
    ok({ quarter: '2026-Q4', commit: 5, bestCase: '' }, { commit: 5, bestCase: null });
    ok({ quarter: '2026-Q4', commit: 5, forecastCalls: { x: 1 }, id: 'u' }, { commit: 5 });   // only the two figures are read
    const no = (body, field, words) => assert.deepEqual(forecastCallRequest(body), { error: words, field }, JSON.stringify(body));
    for (const quarter of [undefined, '', '2026-Q5', '2026-Q0', 'Q4', '26-Q4', '2026-q4', ' 2026-Q4', 2026, null]) no({ quarter, commit: 1 }, 'quarter', FORECAST_WORDS.quarter);
    no({ quarter: '2026-Q4' }, 'commit', FORECAST_WORDS.none);
    no({ quarter: '2026-Q4', commitX: 1 }, 'commit', FORECAST_WORDS.none);
    for (const v of [-1, '-1', 'abc', '12abc', '0x10', 'Infinity', Infinity, NaN, true, false, {}, [], [5], ' ', '1.2.3', '1e'])
        no({ quarter: '2026-Q4', commit: v }, 'commit', FORECAST_WORDS.figure);
    no({ quarter: '2026-Q4', commit: 5, bestCase: -2 }, 'bestCase', FORECAST_WORDS.figure);
    assert.deepEqual(forecastCallRequest(null), { error: FORECAST_WORDS.quarter, field: 'quarter' }, 'no body');
    assert.deepEqual(FORECAST_WORDS, {
        quarter: 'Name the quarter this call is for.',
        none: 'Name the figure to save — Commit or Best case.',
        figure: 'A forecast figure is a number of 0 or more, or blank to clear it.',
    });
});

test('§0.315 sameForecastCall: a repeat is every figure named already standing as stored — a clear of none is a repeat — RUN', () => {
    const stored = { '2026-Q4': { commit: 120000, bestCase: 180000 }, '2026-Q3': { commit: 50000 } };
    assert.equal(sameForecastCall(stored, '2026-Q4', { commit: 120000 }), true);
    assert.equal(sameForecastCall(stored, '2026-Q4', { commit: 120000, bestCase: 180000 }), true);
    assert.equal(sameForecastCall(stored, '2026-Q4', { commit: 120001 }), false);
    assert.equal(sameForecastCall(stored, '2026-Q4', { commit: 120000, bestCase: null }), false, 'one figure of two differs');
    assert.equal(sameForecastCall(stored, '2026-Q3', { bestCase: null }), true, 'a clear of a figure the quarter lacks');
    assert.equal(sameForecastCall(stored, '2027-Q1', { commit: null }), true, 'a clear of a quarter with no call');
    assert.equal(sameForecastCall(stored, '2027-Q1', { commit: 0 }), false, 'a typed 0 is a call');
    assert.equal(sameForecastCall(null, '2026-Q4', { commit: null }), true, 'no calls');
    assert.equal(sameForecastCall('x', '2026-Q4', { commit: 1 }), false, 'calls that are no object');
});

test('§0.315 changedFigures: the audit row says only what changed — never a figure "cleared" that the quarter never held — RUN', () => {
    const stored = { '2026-Q3': { commit: 12000 } };
    assert.deepEqual(changedFigures(stored, '2026-Q3', { commit: 12000.5, bestCase: null }), { commit: 12000.5 }, 'REGRESSION: "Best case cleared" for a Best case never set');
    assert.deepEqual(changedFigures(stored, '2026-Q3', { commit: null, bestCase: 5 }), { commit: null, bestCase: 5 });
    assert.deepEqual(changedFigures(stored, '2026-Q3', { commit: 12000 }), {});
    assert.deepEqual(changedFigures(null, '2026-Q4', { commit: 0 }), { commit: 0 });
});

test('§0.315 forecastCallWords: the audit row names the rep, the quarter and each figure, cents only where there are some — RUN', () => {
    assert.equal(forecastCallWords('Rae Rep', '2026-Q3', { commit: 12000 }), 'Rae Rep — 2026-Q3 Commit $12,000');
    assert.equal(forecastCallWords('Rae Rep', '2026-Q3', { commit: 12000.5, bestCase: null }), 'Rae Rep — 2026-Q3 Commit $12,000.50, Best case cleared');
    assert.equal(forecastCallWords('Rae Rep', '2026-Q3', { bestCase: 0 }), 'Rae Rep — 2026-Q3 Best case $0');
    assert.equal(forecastCallWords('Rae Rep', '2026-Q3', { bestCase: 1.239, commit: null }), 'Rae Rep — 2026-Q3 Commit cleared, Best case $1.24', 'Commit first, as the ledger');
});

test('§0.315 figureToSave: a cell left as it opened saves nothing — never the tab\'s copy sent again, never an unset Commit stored as 0 — nor text the number box cannot read; any change is the text typed — RUN', () => {
    assert.equal(figureToSave('50000', 50000), undefined, "REGRESSION: a click in and out re-sends the tab's copy over another Manager's call");
    assert.equal(figureToSave('0', 0), undefined, 'an unset Commit shows 0: leaving it stores no call of 0');
    assert.equal(figureToSave('', ''), undefined, 'an unset Best case (the estimate) left blank');
    assert.equal(figureToSave('2500.5', 2500.5), undefined);
    assert.equal(figureToSave('', '', true), undefined, "REGRESSION: text the box cannot read ('12abc' in Firefox) reaches the server as '' — a clear");
    assert.equal(figureToSave('', 50000, true), undefined, 'the stored call kept');
    assert.equal(figureToSave('60000', 50000), '60000');
    assert.equal(figureToSave('', 50000), '', 'blank clears a call that was set');
    assert.equal(figureToSave('0', ''), '0', 'a typed 0 over the estimate is a call');
    assert.equal(figureToSave('5', null), '5');
    const cell = sm.slice(sm.indexOf('function CallCell('), sm.indexOf('\nfunction ', sm.indexOf('function CallCell(') + 10));
    assert.ok(cell.includes("const typed = figureToSave(e.target.value, estimated ? '' : value, e.target.validity?.badInput); if (typed === undefined) { onCancel(); return; } onSave(typed);"),
        'the cell saves only what figureToSave hands it, from the figure it opened with');
    assert.ok(cell.includes("defaultValue={estimated ? '' : value}"), 'the figure it opened with is the one it shows');
});

// The tab's save, sliced from the file and run on stand-ins: the body it hands saveUser, and the copy it keeps.
const SAVE_CALL = '    const saveForecastCall = async (userId, quarterKey, patch) => {';
const saveCallOf = ({ users, landed = true, switchOrg = false, me = null }) => {
    const did = { sent: [], state: { users }, me };
    const org = { now: 'org_a' };
    const fn = new Function('requestOrg', 'stillOrg', 'settings', 'saveUser', 'setSettings', 'withForecastCall', 'myIdHere', 'setMyProfile',
        `${sm.slice(sm.indexOf(SAVE_CALL), sm.indexOf('\n    };', sm.indexOf(SAVE_CALL)))}\n    };\nreturn saveForecastCall;`);
    did.run = fn(() => org.now, (o) => o === org.now, { users },
        async (...a) => { did.sent.push(a); if (switchOrg) org.now = 'org_b'; return landed; },
        (f) => { did.state = f(did.state); }, withForecastCall, me?.id ?? null, (f) => { did.me = f(did.me); });
    return did;
};

test('§0.315 the tab\'s saveForecastCall: sends the quarter\'s one figure — never the calls map — and takes it onto the rep as state holds them when it lands; a refusal or an org switch keeps the copy — RUN', async () => {
    assert.ok(sm.includes(SAVE_CALL), 'the save, at module scope of the tab component');
    const rae = { id: 'usr_r', name: 'Rae Rep', team: 'East', forecastCalls: { '2026-Q1': { commit: 50000, bestCase: 80000 } } };
    const d = saveCallOf({ users: [rae, { id: 'usr_x', name: 'Rex' }] });
    // Another Manager's call reached this tab's copy after it rendered (a reload, say): the save keeps it.
    d.state = { users: [{ ...rae, forecastCalls: { ...rae.forecastCalls, '2026-Q2': { commit: 1000 } } }, { id: 'usr_x', name: 'Rex' }] };
    assert.equal(await d.run('usr_r', '2026-Q1', { bestCase: '90000' }), true);
    assert.deepEqual(d.sent, [[{ id: 'usr_r', quarter: '2026-Q1', bestCase: '90000' }, 'forecast call', 'Rae Rep']], "REGRESSION: the rep's whole calls map sent — another Manager's call put back");
    assert.deepEqual(d.state.users[0].forecastCalls, { '2026-Q1': { commit: 50000, bestCase: 90000 }, '2026-Q2': { commit: 1000 } }, 'the figure onto the copy as state holds it');
    assert.deepEqual(d.state.users[1], { id: 'usr_x', name: 'Rex' }, 'no other member touched');
    const cleared = saveCallOf({ users: [rae] });
    assert.equal(await cleared.run('usr_r', '2026-Q1', { commit: '' }), true);
    assert.deepEqual(cleared.state.users[0].forecastCalls, { '2026-Q1': { bestCase: 80000 } }, 'blank clears its figure on the copy');
    for (const [opts, why] of [[{ landed: false }, 'refused'], [{ switchOrg: true }, 'answered after an org switch']]) {
        const x = saveCallOf({ users: [rae], ...opts });
        assert.equal(await x.run('usr_r', '2026-Q1', { commit: 1 }), false, why);
        assert.deepEqual(x.state.users[0], rae, `${why}: the copy as it was`);
    }
    // The caller's own call is on Home's quota card, which reads their own profile (state §0.370): theirs alone, once it lands.
    const own = saveCallOf({ users: [rae], me: rae }), other = saveCallOf({ users: [rae], me: { id: 'usr_m', name: 'Max' } }), missed = saveCallOf({ users: [rae], me: rae, landed: false });
    for (const x of [own, other, missed]) await x.run('usr_r', '2026-Q2', { commit: '7000' });
    assert.deepEqual(own.me.forecastCalls, { ...rae.forecastCalls, '2026-Q2': { commit: 7000 } }, "REGRESSION: Home's card kept the old Commit until a reload");
    assert.deepEqual([other.me, missed.me], [{ id: 'usr_m', name: 'Max' }, rae], "never another member's call, never one that did not land");
    const none = saveCallOf({ users: [rae] });
    assert.equal(await none.run('usr_gone', '2026-Q1', { commit: 1 }), false, 'a rep no longer on the list');
    assert.deepEqual(none.sent, [], 'nothing sent for them');
});
