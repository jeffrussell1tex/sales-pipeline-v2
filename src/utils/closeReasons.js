// closeReasons.js — the reasons a deal was won or lost for, as the org's lists hold them (state §0.372; guide §18b186; Jeff,
// 19 Dec: "Company's own list", "Save it"). Pure: the deal window and the Closed Lost and Closed Won dialogs read one rule.
//
// Since §0.386 (Jeff, 21 Dec: "Yes, ask for a reason", "These eight") a move to Closed Won asks why, as a move to Closed Lost
// does, and the app offers eight won reasons of its own while the org's list is empty.
//
// Until §0.372 the dialog offered eight reasons written in its own file and never the org's list (Settings → Sales process →
// Reasons lost), the deal window drew that list in a select whose field nothing read, and a reason won was never stored.

// Offered while the org's lost list is empty, and only then.
export const DEFAULT_LOST_REASONS = Object.freeze(['Pricing / Budget', 'Competitor', 'No Decision / Stalled', 'Product Fit', 'Timing', 'Relationship / Trust', 'Internal Priority Change', 'Other']);

// Offered while the org's won list is empty, and only then (state §0.386).
export const DEFAULT_WON_REASONS = Object.freeze(['Product Fit', 'Price / Value', 'Relationship / Trust', 'Features / Functionality', 'Support / Service', 'Implementation Timeline', 'Competitive Advantage', 'Other']);

// A stored list as names: text alone, trimmed, each once, none blank.
const named = (list) => [...new Set((Array.isArray(list) ? list : []).filter((r) => typeof r === 'string').map((r) => r.trim()).filter(Boolean))];

export const lostReasonsOf = (settings) => { const own = named(settings?.reasonsLost); return own.length ? own : [...DEFAULT_LOST_REASONS]; };
export const wonReasonsOf = (settings) => { const own = named(settings?.reasonsWon); return own.length ? own : [...DEFAULT_WON_REASONS]; };

// Whether a save moves a deal into Closed Won, and so asks why first (state §0.386): a new deal saved won; an edit whose stage
// was pressed, landing won, from a deal the window opened on as not won. `opened` is the deal the window opened on (none for a
// new one), `stage` the one the save names, `pressed` whether this window's stage was pressed. A board drop asks on its own
// rule: from any column but Closed Won to it.
export const movesIntoWon = ({ opened, stage, pressed }) =>
    stage === 'Closed Won' && (!opened?.id || (!!pressed && opened.stage !== 'Closed Won'));

// A reason the deal holds that the list leaves out — drawn as itself, greyed (guide §18b153) — or '' where the list has it.
export const heldReason = (value, reasons) => (value && !reasons.includes(value) ? value : '');
