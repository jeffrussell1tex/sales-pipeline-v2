// closeReasons.js — the reasons a deal was won or lost for, as the org's lists hold them (state §0.372; guide §18b186; Jeff,
// 19 Dec: "Company's own list", "Save it"). Pure: the deal window and the Closed Lost dialog read one rule.
//
// Until §0.372 the dialog offered eight reasons written in its own file and never the org's list (Settings → Sales process →
// Reasons lost), the deal window drew that list in a select whose field nothing read, and a reason won was never stored.

// Offered while the org's lost list is empty, and only then.
export const DEFAULT_LOST_REASONS = Object.freeze(['Pricing / Budget', 'Competitor', 'No Decision / Stalled', 'Product Fit', 'Timing', 'Relationship / Trust', 'Internal Priority Change', 'Other']);

// A stored list as names: text alone, trimmed, each once, none blank.
const named = (list) => [...new Set((Array.isArray(list) ? list : []).filter((r) => typeof r === 'string').map((r) => r.trim()).filter(Boolean))];

export const lostReasonsOf = (settings) => { const own = named(settings?.reasonsLost); return own.length ? own : [...DEFAULT_LOST_REASONS]; };
export const wonReasonsOf = (settings) => named(settings?.reasonsWon);   // none of the app's own: no list, no field

// A reason the deal holds that the list leaves out — drawn as itself, greyed (guide §18b153) — or '' where the list has it.
export const heldReason = (value, reasons) => (value && !reasons.includes(value) ? value : '');
