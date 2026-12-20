// accountBook.js — the Accounts tab's lanes, its touch filter and the order its Export writes (state §0.339; Jeff,
// 7 Dec: "Fix them"). Pure: the tab draws what these decide, and a test runs them.
//
// Before: "Recent activity"'s See all opened the Hot filter — Hot needs open pipeline and a touch under 7 days, the
// lane took any touch within 7 — so it opened a different set; "Dormant" said "No recent contact or pipeline" over
// accounts with open deals; an account touched today sorted last in Recent activity (its 0 days read as 999); the
// Export wrote the rows in filter order, whatever the screen drew.

// The touch filters: every warmth, and Recent activity (a touch in the last 7 days), the lane's own set.
export const RECENT_DAYS = 7;
export const touchFilterHolds = (standing, key) => (key === 'all' ? true
    : key === 'recent' ? standing?.daysSince != null && standing.daysSince <= RECENT_DAYS
    : standing?.warmth === key);

// The Business Book's four lanes over the filtered accounts, each with its own order, and the filter its See all opens
// (null: none — the lane is not a filter of the tab).
export function bookLanes(accounts, standingOf) {
    const s = (a) => standingOf(a) || {};
    const list = Array.isArray(accounts) ? accounts : [];
    return [
        { key: 'attention', title: 'Needs attention', subtitle: 'Open pipeline, no contact in 21+ days', seeAll: null,
          accts: list.filter((a) => (s(a).activeOpps || []).length > 0 && (s(a).daysSince == null || s(a).daysSince > 21)) },
        { key: 'pipeline', title: 'Top by pipeline', subtitle: 'Your biggest open opportunities', seeAll: null,
          accts: list.filter((a) => (s(a).pipeline || 0) > 0).sort((a, b) => (s(b).pipeline || 0) - (s(a).pipeline || 0)) },
        { key: 'recent', title: 'Recent activity', subtitle: `Touched in the last ${RECENT_DAYS} days`, seeAll: 'recent',
          accts: list.filter((a) => touchFilterHolds(s(a), 'recent')).sort((a, b) => (s(a).daysSince ?? 999) - (s(b).daysSince ?? 999)) },
        { key: 'dormant', title: 'Dormant', subtitle: 'No contact in 60+ days (90+ with open pipeline)', seeAll: 'cold',
          accts: list.filter((a) => s(a).warmth === 'cold') },
    ];
}

// The accounts the Business Book draws: those in a lane — one may stand in three — in the list's order.
export function inBook(accounts, standingOf) {
    const held = new Set(bookLanes(accounts, standingOf).flatMap((lane) => lane.accts));
    return (Array.isArray(accounts) ? accounts : []).filter((a) => held.has(a));
}

// The List view's order: A–Z while the sort is the default (Signal), else the sorted order.
export function listOrder(filtered, sortedFiltered, sortField) {
    const list = Array.isArray(filtered) ? [...filtered] : [];
    if (sortField === 'warmth') return list.sort((a, b) => String(a?.name || '').localeCompare(String(b?.name || '')));
    const at = new Map((sortedFiltered || []).map((a, i) => [a, i]));
    return list.sort((a, b) => (at.get(a) ?? 0) - (at.get(b) ?? 0));
}

// The order the Export writes: the List view's in List, the sorted order in Signal and in Business Book (whose lanes
// overlap — one account can stand in three — so the file takes the tab's sort).
export const exportOrder = (view, filtered, sortedFiltered, sortField) => (view === 'list'
    ? listOrder(filtered, sortedFiltered, sortField)
    : [...(sortedFiltered || [])]);
