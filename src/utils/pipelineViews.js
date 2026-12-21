// pipelineViews.js — what the Pipeline tab shows of the deals its filters leave (state §0.374; guide §18b188). Pure: the tab
// and its List, Funnel and Kanban draw it, tests/pipeline-views.test.mjs runs it.
import { CLOSED_STAGES, isOpenDeal } from './stageOrder.js';
import { todayLocal, daysSince, calendarDays } from './dateLocal.js';
import { isOwnedBy } from './recordOwner.js';
import { countedProbability } from './dealProbability.js';
import { groupByQuarter, quarterOf } from './quarters.js';
import { closeDayInRange } from './pipelineReport.js';

const WON = 'Closed Won';
const LOST = 'Closed Lost';
const ALL_OPEN = '__allOpen__';   // the Stage filter's "All open stages", as an old saved view may hold it
// Open by the board's rule: in neither closed stage, by its exact name.
export const standsOpen = isOpenDeal;   // the one rule (stageOrder.js, §0.377)
const revenueOf = (deal) => parseFloat(deal?.arr) || 0;
export const totalOf = (deals) => deals.reduce((sum, d) => sum + revenueOf(d), 0);

// What a deal adds to weighted revenue: its revenue by the probability it counts at (§0.300) — a closed one nothing, won or
// lost: it is no pipeline. The header left closed deals out; the List's quarters and the export's column did not.
export const weightedOf = (deal, funnelStages) => (standsOpen(deal) ? revenueOf(deal) * ((countedProbability(deal, funnelStages) ?? 0) / 100) : 0);

// ── The smart views ────────────────────────────────────────────────────────────────────────────────────────────────────
// `laneOf`: the forecast's one rule (stages.js laneReader). `memberId`: whose commit — the viewer, or the rep whose pipeline
// is viewed. "My commit" was every member's under All.
const PRESETS = {
    closing: (d) => {
        const days = standsOpen(d) && d.forecastedCloseDate ? calendarDays(todayLocal(), d.forecastedCloseDate) : null;   // signed calendar days (§0.240)
        return days !== null && days >= -14 && days <= 7;
    },
    stalled: (d) => standsOpen(d) && !!d.stageChangedDate && daysSince(d.stageChangedDate) > 14,   // as the board's stale flag
    commit: (d, { laneOf, memberId, orgId }) => laneOf(d) === 'commit' && isOwnedBy(d, memberId, { orgId }),
    recent: (d) => {
        const days = d.stageChangedDate ? daysSince(d.stageChangedDate) : null;   // an unreadable day is null, which `<= 7` would take
        return days !== null && days <= 7;
    },
};
export const inPreset = (key, deal, ctx) => (PRESETS[key] ? PRESETS[key](deal, ctx) : true);

// ── The header ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// What is shown, each kind by itself (Jeff, 15 Dec, Q12: "Describe what is shown"): open deals, then won, then lost — those
// there are. None at all: zero of what the Stage filter asks for.
const PARTS = { open: 'open', 'Closed Won': 'won', [LOST]: 'lost' };
export function shownParts(deals, stageFilter = []) {
    const part = (key, list) => ({ key, count: list.length, total: totalOf(list) });
    const parts = [part('open', deals.filter(standsOpen)), ...CLOSED_STAGES.map((s) => part(PARTS[s], deals.filter((d) => d.stage === s)))].filter((p) => p.count);
    if (parts.length) return parts;
    const closed = stageFilter.length > 0 && stageFilter.every((s) => CLOSED_STAGES.includes(s));
    return (closed ? stageFilter.map((s) => PARTS[s]) : ['open']).map((key) => part(key, []));
}
// "All open" always says its open deals, none too: the board's wins (state §0.385) never stand in for them.
export const openKept = (parts, keep) => (keep && !parts.some((p) => p.key === 'open') ? [{ key: 'open', count: 0, total: 0 }, ...parts] : parts);
export const partWords = ({ key, count }) => `${key} deal${count === 1 ? '' : 's'}`;
export const partTotalWords = ({ key }) => (key === 'open' ? 'total pipeline' : key);

// ── What each view draws ───────────────────────────────────────────────────────────────────────────────────────────────
// The Closed Lost column: only when the Stage filter asks for it (Jeff, Q13). No card is dropped into it — a deal is lost
// with its reason, in its window.
export const lostColumnIn = (stageFilter) => stageFilter.includes(LOST);
export const columnsOf = (drawn, lostColumn) => drawn.filter((s) => s !== LOST || lostColumn);
export const dropStagesOf = (stages) => stages.filter((s) => s !== LOST);

// The deals a view has a place for: the Forecast's lanes hold open ones, the Funnel and the board no lost one without its column.
export function drawnIn(view, deals, { lostColumn = false } = {}) {
    if (view === 'forecast') return deals.filter(standsOpen);
    return view === 'table' || lostColumn ? deals : deals.filter((d) => d.stage !== LOST);
}

// ── "All open stages" ──────────────────────────────────────────────────────────────────────────────────────────────────
// The tab's default — no smart view, the Stage filter "All open stages" — is the open deals, and on the desktop board the
// deals won this fiscal quarter (state §0.385; Jeff, 20 Dec: "This quarter's wins"): the Closed Won column the board always
// draws held nothing and totalled $0, and a deal dropped there vanished. A win's quarter is the one rule Sales Manager, Home
// and Reports count by — its close day (`closeDayOf`: the won date, else the day it moved) inside the quarter handed in,
// `currentQuarter` of the org's fiscal start. The List, the Funnel, the Forecast and a phone keep the open deals alone.
export const wonThisQuarter = (deal, quarter) => deal?.stage === WON && !!quarter && closeDayInRange(deal, quarter.from, quarter.to);
export const inAllOpen = (deal, { board = false, quarter = null } = {}) => standsOpen(deal) || (board && wonThisQuarter(deal, quarter));

// The List's quarters, and the one open: the one picked while it has deals, else this quarter, else the first.
export function quarterShown(deals, picked, fiscalStart) {
    const groups = groupByQuarter(deals, fiscalStart);
    const currentKey = quarterOf(todayLocal(), fiscalStart)?.key ?? null;
    const of = (key) => groups.find((g) => g.key === key);
    return { groups, currentKey, group: of(picked) || of(currentKey) || groups[0] || null };
}

// The rows on screen that can be ticked — what Delete (N) acts on (tickedRows.js): the open quarter's in the List, the
// opened stages' in the Funnel, every card on the board.
export function rowsOnScreen(view, deals, { lostColumn, quarter, openStages, fiscalStart }) {
    if (view === 'table') return quarterShown(deals, quarter, fiscalStart).group?.opps ?? [];
    const drawn = drawnIn(view, deals, { lostColumn });
    return view === 'funnel' ? drawn.filter((d) => openStages[d.stage]) : view === 'kanban' ? drawn : [];
}

// ── A stage the filter holds and the org no longer has ─────────────────────────────────────────────────────────────────
// On the list, or a deal here is in it: it can be filtered by. Any other — a saved view's, dropped since — is held: drawn as
// itself, disabled (§0.320), matching no deal, and said.
export const heldStagesOf = (filter, stages, deals) => (Array.isArray(filter) ? filter : [])
    .filter((s) => s !== ALL_OPEN && !stages.includes(s) && !deals.some((d) => d.stage === s));
export const heldStageWords = (stage) => `${stage} (not in your stages)`;
// Held whole: nothing the filter names can match.
const allHeld = (filter, stages, deals) => { const held = heldStagesOf(filter, stages, deals); return held.length > 0 && held.length === filter.length ? held[0] : null; };
export function stageFilterNote(filter, stages, deals) {
    const s = allHeld(filter, stages, deals);
    return s && `No stage is named "${s}", so this filter's Stage matches no deal — pick the stage again.`;
}
export function heldStageOfView(filter, stages, deals) {
    const s = allHeld(filter, stages, deals);
    return s && `${heldStageWords(s)}: this view's Stage matches no deal`;
}
export const NO_MEMBER_COMMIT = 'You have no member record in this organization, so "My commit" shows no deal.';
