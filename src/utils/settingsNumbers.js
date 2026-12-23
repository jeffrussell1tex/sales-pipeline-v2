// settingsNumbers.js — the figures inside three settings (state §0.409, guide §18b223): the commission tiers, the KPI
// thresholds and the lead conversion benchmarks — and the lead scoring rules' fields (state §0.443). Each was stored as sent: a rate of 150, a blank threshold, a source whose
// Good is below its Average. A row a save names anew is asked and refused in words, naming it; one the stored list holds —
// the same figures, by value — is never asked again. The SPIFF board's own rule is spiffsRefused (spiffClaims.js).
//
// Pure: no React, no db. netlify/functions/settings.mjs and the screens that save them read it — SalesManagerTab.jsx,
// KPIThresholdsDetail.jsx, LeadConversionDetail.jsx, LeadScoringDetail.jsx; Reports reads benchmarkRowsOf. tests/settings-numbers.test.mjs runs it.
import { cleanTaxRate } from './quoteTotals.js';
import { sameStored } from './spiffClaims.js';

const isEntry = (e) => !!e && typeof e === 'object' && !Array.isArray(e);
const sameJson = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const same = (a, b) => sameStored(a, b) || sameJson(a, b);
// A number, or text that is one; a blank, a word, a list or an endless one is none (null).
const numberOf = (v) => ((typeof v === 'number' || (typeof v === 'string' && v.trim() !== '')) && Number.isFinite(Number(v)) ? Number(v) : null);
// Does the stored list hold this row — an entry alike in each of `keys`? One that is no object: the same value.
const heldIn = (stored, row, keys) => (Array.isArray(stored) ? stored : [])
    .some((s) => (isEntry(s) && isEntry(row) ? keys.every((k) => same(s[k], row[k])) : sameJson(s, row)));
// A list's first refusal: `why(row, i)` for each row the stored list does not hold. None, or empty, asks nothing; a value
// that is no list stands only as the stored one.
const listRefused = ({ sent, stored, field, keys, what, why }) => {
    if (!sent) return null;
    if (!Array.isArray(sent)) return sameJson(sent, stored) ? null : { status: 400, error: `${what} must be a list.`, field };
    for (const [i, row] of sent.entries()) {
        const error = heldIn(stored, row, keys) ? null : why(row, i);
        if (error) return { status: 400, error, field };
    }
    return null;
};

// ── The commission plan: settings.quotaData.commissionTiers, { minPercent, maxPercent, rate } ────────────────────────
// Asked only of a quotaData that is an object naming the tiers. A maximum of 999 or more, or none, is no upper end, as the
// card draws it (∞); gaps and overlaps are not asked. No figure is worked out from the tiers.
const NO_UPPER_END = 999;
const maximumOf = (v) => (v === null || v === undefined || (typeof v === 'string' && !v.trim()) ? NO_UPPER_END : numberOf(v));
const tierRefused = (tier) => {
    if (!isEntry(tier)) return 'it must have a minimum, a maximum and a rate';
    const min = numberOf(tier.minPercent), max = maximumOf(tier.maxPercent);
    if (min === null || min < 0) return 'the minimum must be a number, 0 or more';
    if (max === null || (max < NO_UPPER_END && max <= min)) return 'the maximum must be a number above the minimum';
    return cleanTaxRate(tier.rate) === null ? 'the rate must be a number from 0 to 100' : null;
};
export function commissionTiersRefused(quotaData, stored) {
    if (!isEntry(quotaData) || !Object.hasOwn(quotaData, 'commissionTiers')) return null;
    return listRefused({
        sent: quotaData.commissionTiers, stored: stored?.commissionTiers, field: 'quotaData', keys: ['minPercent', 'maxPercent', 'rate'], what: 'The commission tiers',
        why: (tier, i) => { const w = tierRefused(tier); return w && `Commission tier ${i + 1}: ${w}.`; },
    });
}

// ── The KPI thresholds: settings.kpiThresholds, { k, good, ok, poor, reverse, … } ────────────────────────────────────
// Why one row is refused, in the panel's own words, or null: a name, three numbers, in the page's order for its `reverse`.
// Held by its name, its figures and its `reverse` together — "Lower is better" turns a good order bad. Two rows of one name
// stand: pressing Duplicate twice makes them.
const KPI_FIGURES = [['good', 'Good'], ['ok', 'Ok'], ['poor', 'Poor']];
const kpiWay = (row) => (isEntry(row) ? { ...row, reverse: !!row.reverse } : row);
export function kpiRowRefused(row, stored) {
    if (heldIn(Array.isArray(stored) ? stored.map(kpiWay) : [], kpiWay(row), ['k', 'good', 'ok', 'poor', 'reverse'])) return null;
    if (!isEntry(row) || typeof row.k !== 'string' || !row.k.trim()) return 'A KPI needs a name';
    const blank = KPI_FIGURES.find(([key]) => numberOf(row[key]) === null);
    if (blank) return `${blank[1]} must be a number`;
    const [good, ok, poor] = KPI_FIGURES.map(([key]) => numberOf(row[key]));
    if (!row.reverse && !(good > ok && ok > poor)) return 'Good > Ok > Poor required';
    if (row.reverse  && !(good < ok && ok < poor)) return 'Good < Ok < Poor required (lower is better)';
    return null;
}
export const kpiThresholdsRefused = (sent, stored) => listRefused({
    sent, stored, field: 'kpiThresholds', keys: ['k', 'good', 'ok', 'poor', 'reverse'], what: 'The KPI thresholds',
    why: (row, i) => { const w = kpiRowRefused(row, stored); return w && `KPI ${typeof row?.k === 'string' && row.k.trim() ? `"${row.k.trim()}"` : i + 1}: ${w}.`; },
});

// ── The lead scoring rules: settings.leadScoring, { fit: { rules }, engagement: { rules } } ─────────────────────────────
// A rule whose operator reads a field of the lead names one (state §0.443): with none it was scored on nothing at all — "not
// equals" matched every lead, "equals" none. The two that read none are 'event' and 'recency'; an operator the engine does not
// know never matches, and is not asked. A rule is held by its id and its operator, so another figure of it still saves.
const FIELD_OPS = ['matchesAny', 'in', 'equals', 'notEquals', 'gte', 'lte', 'contains', 'exists'];
const lacksField = (rule) => isEntry(rule) && FIELD_OPS.includes(rule.op) && !(typeof rule.field === 'string' && rule.field.trim());
export function leadScoringRefused(sent, stored) {
    for (const [axis, name] of [['fit', 'Fit'], ['engagement', 'Engagement']]) {
        const rules = sent?.[axis]?.rules, held = stored?.[axis]?.rules;
        if (!Array.isArray(rules)) continue;
        const heldSo = Array.isArray(held) ? held.filter(lacksField) : [];
        const at = rules.findIndex((rule) => lacksField(rule) && !heldIn(heldSo, rule, ['id', 'op']));
        if (at < 0) continue;
        const label = typeof rules[at].label === 'string' ? rules[at].label.trim() : '';
        return { status: 400, error: `${name} rule ${label ? `"${label.slice(0, 60)}"` : at + 1} reads a field of the lead, but none is picked — pick its field.`, field: 'leadScoring' };
    }
    return null;
}

// ── The lead conversion benchmarks: settings.leadConvBenchmarks, { source, good, avg, poor } ─────────────────────────
// Its rows as a screen reads them: a real list's entries with a text source — a stored value of another shape stopped
// Settings and Reports → Leads from drawing.
export const benchmarkRowsOf = (value) => (Array.isArray(value) ? value : []).filter((r) => isEntry(r) && typeof r.source === 'string');
export const benchmarkSourceKey = (source) => source.trim().toLowerCase();
// The app's own list, for a workspace that saved none: the page shows it and Reports colors by it (state §0.413) — Reports
// colored every source by 20 and 10 while the page showed these.
export const DEFAULT_LEAD_CONV_BENCHMARKS = [
    { source: 'Referral / Partner',  good: 30, avg: 15, poor: 15 },
    { source: 'Inbound',             good: 20, avg: 10, poor: 10 },
    { source: 'Trade Show',          good: 15, avg:  8, poor:  8 },
    { source: 'LinkedIn / Social',   good: 10, avg:  5, poor:  5 },
    { source: 'Cold Outreach',       good:  5, avg:  2, poor:  2 },
    { source: 'Webinar',             good: 15, avg:  8, poor:  8 },
    { source: 'Partner Referral',    good: 30, avg: 15, poor: 15 },
    { source: 'Website',             good: 20, avg: 10, poor: 10 },
    // Blended / fallback — used for any source not listed above
    { source: '_default',            good: 20, avg: 10, poor: 10 },
];
// The rows in force: the saved list's readable rows, else the app's.
export const benchmarksInForce = (value) => (Array.isArray(value) ? benchmarkRowsOf(value) : DEFAULT_LEAD_CONV_BENCHMARKS);
const BENCH_FIGURES = [['good', 'Good'], ['avg', 'Average'], ['poor', 'Poor']];
const benchmarkName = (row) => (row.source === '_default' ? 'All other sources' : row.source.trim());
const benchmarkRefused = (row, i) => {
    if (!isEntry(row) || typeof row.source !== 'string' || !row.source.trim()) return `Source ${i + 1} needs a name.`;
    const off = BENCH_FIGURES.find(([key]) => cleanTaxRate(row[key]) === null);
    if (off) return `${benchmarkName(row)}: ${off[1]} must be a number from 0 to 100.`;
    const [good, avg, poor] = BENCH_FIGURES.map(([key]) => numberOf(row[key]));
    if (good < avg) return `${benchmarkName(row)}: Good is below Average — raise Good, or lower Average.`;
    return avg < poor ? `${benchmarkName(row)}: Average is below Poor — raise Average, or lower Poor.` : null;
};
export function benchmarksRefused(sent, stored) {
    const bad = listRefused({ sent, stored, field: 'leadConvBenchmarks', keys: ['source', 'good', 'avg', 'poor'], what: 'The benchmarks', why: benchmarkRefused });
    if (bad || !Array.isArray(sent)) return bad;
    // A source is listed once, or as often as the stored list already repeats it.
    const timesIn = (list, row) => benchmarkRowsOf(list).filter((r) => benchmarkSourceKey(r.source) === benchmarkSourceKey(row.source)).length;
    const twice = benchmarkRowsOf(sent).find((row) => timesIn(sent, row) > Math.max(1, timesIn(stored, row)));
    return twice ? { status: 400, error: `${benchmarkName(twice)} is listed more than once — keep one row for it.`, field: 'leadConvBenchmarks' } : null;
}
