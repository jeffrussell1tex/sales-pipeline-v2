// src/utils/jobTypeCategories.js
//
// A job type's category is one of the org's job categories (state §0.327, guide §18b159; Jeff, 3 Dec: "The written
// three"). Settings → Dispatch → Job categories & types kept the new-type composer on a category removed from the list,
// and Add stored its id — a type no category lists, shown under none in New Job's pickers (DispatchTab typesForCategory).
// The settings PUT asks each type's category when a save names it anew: none ('' or null — "All categories") is a pick;
// one the stored type of the same id holds is never asked again; else it is an id of the categories the save leaves
// (the list it sends, else the stored one). The first refused, as { status: 400, error, field: 'dispatchJobTypes' }, or
// null. What is no list, or no type, is listShapeRefused's (linkIds.js), not this rule's.

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

export function jobTypeCategoriesRefused(sent, stored, trades) {
    if (!Array.isArray(sent)) return null;
    const ids = new Set((Array.isArray(trades) ? trades : []).filter(isObj).map((c) => c.id));
    // Held by the pair, every stored entry's (the review): a list stored with one id twice, or with none, keeps each.
    const pair = (id, cat) => JSON.stringify([id ?? null, cat]);
    const held = new Set((Array.isArray(stored) ? stored : []).filter(isObj).map((t) => pair(t.id, t.categoryId)));
    for (const t of sent) {
        if (!isObj(t)) continue;
        const cat = t.categoryId;
        if (cat === undefined || cat === null || cat === '') continue;
        if (held.has(pair(t.id, cat))) continue;
        if (typeof cat === 'string' && ids.has(cat)) continue;
        const name = String(t.name ?? '').trim() || String(t.id ?? '');
        return { status: 400, error: `Job type "${name}": its category is not one of your job categories — pick one from the list, or All categories.`, field: 'dispatchJobTypes' };
    }
    return null;
}
