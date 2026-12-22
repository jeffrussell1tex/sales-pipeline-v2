// src/utils/painPoints.js
//
// An org's pain points library (`settings.painPoints`) comes in two shapes: the app's default, and any org that has
// never saved the library in Settings, hold a flat list of names; the Settings panel saves categories,
// `[{ cat, items }]`. Every reader takes it through here (state §0.227): the panel read `g.items` of a name and threw
// on its first render, so an org on the default could not open Pain points library at all.
//
// Since state §0.413 (guide §18b227) the default, a deal's text and the count of deals are read here too: the panel fell
// back to 21 names of its own and the deal window to five, and the panel's "Most-used" figures were typed in.
import { DEFAULT_SETTINGS } from './settingsDefaults.js';
import { isOpenDeal } from './stageOrder.js';

// The category the loose names are drawn under — the deal window's name for a flat list.
export const LOOSE_PAIN_POINTS = 'Pain Points';

// The library as categories. A category keeps its name and the names it holds; every loose name goes in one category,
// `LOOSE_PAIN_POINTS` (joined to a category of that name, in any case, where the list has one). A category with no
// name gives its names to the loose ones. Anything else — a blank name, a number, null — is left out. Fresh arrays
// and objects: the caller may edit them.
export function painPointGroups(list) {
    if (!Array.isArray(list)) return [];
    const groups = [];
    const loose = [];
    const named = (s) => typeof s === 'string' && s.trim() !== '';
    for (const entry of list) {
        if (named(entry)) { loose.push(entry); continue; }
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const items = Array.isArray(entry.items) ? entry.items.filter(named) : [];
        if (!named(entry.cat)) { loose.push(...items); continue; }
        groups.push({ ...entry, items });
    }
    if (loose.length) {
        const home = groups.find((g) => g.cat.trim().toLowerCase() === LOOSE_PAIN_POINTS.toLowerCase());
        if (home) home.items.push(...loose);
        else groups.push({ cat: LOOSE_PAIN_POINTS, items: loose });
    }
    return groups;
}

// How many pain points the library holds — the names, never the categories.
export function painPointCount(list) {
    return painPointGroups(list).reduce((n, g) => n + g.items.length, 0);
}

// The library every screen draws: the org's own, else the app default's seven (Jeff, 15 Dec: Q59 A). Its own is one with a
// category or a name in it, a category with none left too. A stored [] is none: no screen can save one, and before §0.170
// any settings save wrote it.
export function painPointLibrary(list) {
    const own = painPointGroups(list);
    return own.length ? own : painPointGroups(DEFAULT_SETTINGS.painPoints);
}

const BETWEEN = ', ';   // what a deal's one text puts between two names
const keyOf = (name) => name.trim().toLowerCase();
const namesIn = (groups) => groups.flatMap((g) => g.items);

// Reads a deal's text back into its names, each as it is written there: a library name that itself holds ', ' is one
// name, the longest first; anything else ends at the next ', '.
export function painPointReader(groups) {
    const whole = [...new Set(namesIn(groups))].filter((n) => n.includes(BETWEEN)).sort((a, b) => b.length - a.length);
    return (text) => {
        const s = typeof text === 'string' ? text : '';
        const names = [];
        for (let i = 0; i < s.length;) {
            const held = whole.find((n) => s.slice(i, i + n.length).toLowerCase() === n.toLowerCase()
                && (i + n.length === s.length || s.startsWith(BETWEEN, i + n.length)));
            const next = s.indexOf(BETWEEN, i);
            const end = held ? i + held.length : next < 0 ? s.length : next;
            if (end > i) names.push(s.slice(i, end));
            i = end + BETWEEN.length;
        }
        return names;
    };
}

// How many of the org's open deals name each pain point, in every pipeline: [{ name, deals }], the most named first, then
// by name (Jeff, 15 Dec: Q58 B). A deal counts a name once, in any case; a name the library no longer holds is counted in
// the deal's own words. Maps, never an object keyed by what a member typed.
export function painPointUse(deals, { orgId, library }) {
    const read = painPointReader(library), spelt = new Map(), use = new Map();
    for (const n of namesIn(library)) if (!spelt.has(keyOf(n))) spelt.set(keyOf(n), n.trim());
    for (const d of (deals || []).filter((x) => !!orgId && x.orgId === orgId && isOpenDeal(x))) {
        const named = new Map(read(d.painPoints).filter((n) => n.trim()).map((n) => [keyOf(n), n.trim()]));
        for (const [key, name] of named) {
            const e = use.get(key) || { name: spelt.get(key) || name, deals: 0 };
            e.deals += 1;
            use.set(key, e);
        }
    }
    return [...use.values()].sort((a, b) => b.deals - a.deals || a.name.localeCompare(b.name));
}

// Why a pain point cannot take this name, or null: a comma and a space inside it reads as two on a deal. One the saved
// library holds is never asked again. Asked by the panel's Add, its import and the settings save alike.
export function painPointNameRefused(name, saved) {
    if (typeof name !== 'string' || !name.includes(BETWEEN) || namesIn(painPointGroups(saved)).includes(name)) return null;
    return `"${name}" cannot be a pain point: a deal lists its pain points with a comma and a space between them, so it would read as two. Use a dash or "and".`;
}
export function painPointsRefused(sent, saved) {
    const error = namesIn(painPointGroups(sent)).map((n) => painPointNameRefused(n, saved)).find(Boolean);
    return error ? { status: 400, error, field: 'painPoints' } : null;
}
