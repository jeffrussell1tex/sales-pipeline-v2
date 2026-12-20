// tickedRows.js — what a press on ticked rows acts on (state §0.373, §0.374; guide §18b187 rule 2; Jeff, 19 Dec: "Only
// ticked rows you can see"): Leads, Accounts, Contacts and the Pipeline read this one rule. Pure.
//
// The rows in the list on screen alone, in its order. `hidden`: how many more of the org's rows are ticked and not in it —
// one a filter, the search, the scope or a closed part of the view hides stays ticked, left as it is, and is said; one
// deleted since is none.
export function tickedIn(shown, selected, all) {
    const rows = shown.filter((r) => selected[r.id]);
    return { rows, hidden: all.filter((r) => selected[r.id]).length - rows.length };
}
export const hiddenTicksWords = (n) => (n > 0 ? `${n} more ticked, not shown here — left as ${n === 1 ? 'it is' : 'they are'}` : '');

// The same for a tab that keeps its ticks as a list of ids.
export const tickedIds = (shown, ids, all) => tickedIn(shown, Object.fromEntries(ids.map((id) => [id, true])), all);

// The header's box: every row on screen ticked, or — once they all are — every one of them unticked. A row ticked and not
// on screen keeps its tick either way.
export const allTicked = (shown, ids) => shown.length > 0 && shown.every((r) => ids.includes(r.id));
export function toggleAllShown(shown, ids) {
    const here = new Set(shown.map((r) => r.id));
    const rest = ids.filter((id) => !here.has(id));
    return allTicked(shown, ids) ? rest : [...rest, ...here];
}
