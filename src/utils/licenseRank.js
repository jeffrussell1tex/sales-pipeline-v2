// src/utils/licenseRank.js
//
// A technician's licence level against a job's minimum, ranked by the org's own
// list (state §0.323, guide §18b155). Settings → Dispatch → Skills keeps the
// levels as an ordered hierarchy, lowest first (its Rank column is the place +
// 1; Add puts a new level at the end, the highest). Crew scoring ranked by the
// app's four names alone (`LICENSE_ORDER`), so an org that named its own levels
// read "License too low" for every technician on every job with a minimum.
//
// A level the list does not hold — renamed or removed since the technician or
// the job was saved — cannot be ranked, so it blocks, saying which (Jeff, 2 Dec:
// "Block, name it"). The job's minimum is asked first: it blocks every
// technician alike, and the fix is on the job.
import { DEFAULT_SETTINGS } from './settingsDefaults.js';

// The org's levels, lowest first: the list it saved (an empty one stays empty),
// else the product's defaults where it saved none.
export const licenseLevelsOf = (settings) => {
    const levels = settings && typeof settings === 'object' ? settings.dispatchLicenses : null;
    return Array.isArray(levels) ? levels : DEFAULT_SETTINGS.dispatchLicenses;
};

// { ok: true } when `has` ranks at or above `needs` on `levels`; else
// { ok: false, blocker } in words. Levels not handed in are none: every minimum
// blocks (never the app's own names).
export const licenseFit = (has, needs, levels) => {
    const list = Array.isArray(levels) ? levels : [];
    const need = list.indexOf(needs);
    if (need < 0) return { ok: false, blocker: `Job needs '${needs}' — not in your licence list` };
    const at = list.indexOf(has);
    if (at < 0) return { ok: false, blocker: `License '${has}' not in your licence list` };
    return at >= need ? { ok: true } : { ok: false, blocker: `License too low · need ${needs}` };
};
