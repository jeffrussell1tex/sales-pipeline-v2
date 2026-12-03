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

// ── The settings save (state §0.324, guide §18b156) ─────────────────────────────────────────────────────────────────
// A technician, a job and a job template each hold a level by its NAME. Settings → Dispatch → Skills sends the list with
// each renamed row as { name, was } — `was` the level as stored — and the save carries every holder of the old name to
// the new one in its own batch (netlify/functions/_licenseRename.mjs), as a stage's rename carries its deals (§0.302). A
// level the save drops while a technician, an open job or a job template holds it is refused, naming them (Jeff, 2 Dec:
// "Refuse, name holders"). Every other entry is the name as text.
export const LICENSE_MAX = 50;   // dispatch_technicians.license_level and dispatch_jobs.min_license are varchar(50) (db/schema.ts)
export const LICENSES_A_LIST = 'Send the licence levels as a list.';
export const KEEP_ONE_LICENSE = 'Keep at least one licence level.';
export const LICENSE_NEEDS_NAME = 'Give each licence level a name.';
export const LICENSE_TOO_LONG = `A licence level's name is ${LICENSE_MAX} characters at most.`;
export const licenseNameTaken = (name) => `Another licence level is named "${name}".`;
export const LICENSE_NOT_SAVED = (name) => `"${name}" is not one of the licence levels as saved — load the page again.`;
export const LICENSE_ONCE = (name) => `"${name}" is renamed twice — give it one name.`;
// A level the stored list holds twice cannot be renamed: its holders hold the name, not one of the two (the second review).
export const LICENSE_SAVED_TWICE = (name) => `"${name}" is saved more than once — delete the other first, then rename it.`;
// A save that renames a level carries the job templates itself: one naming them too is refused (the review, §0.324).
export const LICENSE_RENAME_ALONE = 'Rename a licence level in a save of its own — the job templates follow it.';
// A job done or called off keeps the level it was done under: it holds no level a save may not drop.
export const CLOSED_JOB_STATUSES = Object.freeze(['completed', 'cancelled']);

const exactName = (e) => (typeof e === 'string' ? e : e && typeof e === 'object' && typeof e.name === 'string' ? e.name : '');
// The stored level an entry says it was; null: it says none (or names itself).
const wasOf = (e) => (e && typeof e === 'object' && typeof e.was === 'string' && e.was !== '' && e.was !== exactName(e) && e.was !== exactName(e).trim() ? e.was : null);
// A name as the save stores it: one the stored list holds as it is, any other with no space round it.
const storedName = (e, held) => (held.includes(exactName(e)) ? exactName(e) : exactName(e).trim());
const heldList = (held) => (Array.isArray(held) ? held.filter((h) => typeof h === 'string') : []);
const isNamed = (e) => typeof e === 'string' || (e && typeof e === 'object' && typeof e.name === 'string');
// An entry as the stored list holds it: a name by its text, any other value by itself (a list saved before these rules may
// hold one — a null, a number).
const keyOf = (v) => (typeof v === 'string' ? `s:${v}` : `v:${JSON.stringify(v ?? null)}`);

// What a sent list is refused for: { status: 400, error, field } — null when it may be stored. `held`: the list as stored
// (licenseLevelsOf over the row — the defaults where none was saved). A level the stored list holds, sent as it is, is never
// asked again — as many times as the list holds it — so a list saved before these rules (one name twice in two cases, a
// long one, a blank one, an entry that is no name, an empty list) never blocks a save that leaves it be (the reviews, §0.324).
export function licensesRefused(sent, held) {
    const stored = heldList(held);
    const no = (error) => ({ status: 400, error, field: 'dispatchLicenses' });
    if (!Array.isArray(sent)) return no(LICENSES_A_LIST);
    if (!sent.length && stored.length) return no(KEEP_ONE_LICENSE);
    const left = (Array.isArray(held) ? held : []).reduce((m, h) => m.set(keyOf(h), (m.get(keyOf(h)) || 0) + 1), new Map());
    const asIs = sent.map((e) => {
        if (isNamed(e) && wasOf(e) !== null) return false;
        const k = keyOf(isNamed(e) ? exactName(e) : e);
        if (!(left.get(k) > 0)) return false;
        left.set(k, left.get(k) - 1);
        return true;
    });
    const names = new Set(sent.filter((e, i) => asIs[i]).map((e) => exactName(e).toLowerCase())), renamed = new Set();
    for (const [i, e] of sent.entries()) {
        if (asIs[i]) continue;
        if (!isNamed(e)) return no(LICENSE_NEEDS_NAME);
        const name = storedName(e, stored);
        if (!name) return no(LICENSE_NEEDS_NAME);
        if (name.length > LICENSE_MAX) return no(LICENSE_TOO_LONG);
        if (names.has(name.toLowerCase())) return no(licenseNameTaken(name));
        names.add(name.toLowerCase());
        const was = wasOf(e);
        if (was === null) continue;
        if (!stored.includes(was)) return no(LICENSE_NOT_SAVED(was));
        if (stored.indexOf(was) !== stored.lastIndexOf(was)) return no(LICENSE_SAVED_TWICE(was));
        if (renamed.has(was)) return no(LICENSE_ONCE(was));
        renamed.add(was);
    }
    return null;
}
// The list as stored: names — an entry that is none only as the stored list held it (licensesRefused lets no other by).
export const licensesToStore = (sent, held) => sent.map((e) => (isNamed(e) ? storedName(e, heldList(held)) : e));
// The renames a save makes: [{ from, to }] — every one at once (two levels may exchange names).
export const licenseRenames = (sent, held) => sent.map((e) => ({ from: wasOf(e), to: storedName(e, heldList(held)) })).filter((r) => r.from !== null);
// The stored levels a save drops: neither sent as they are nor renamed. An entry of a stored name that another entry says it
// was is a new level of that name — the old one's holders go with the rename.
export function removedLicenses(sent, held) {
    const stored = heldList(held);
    const froms = new Set(licenseRenames(sent, stored).map((r) => r.from));
    const kept = new Set(sent.filter((e) => wasOf(e) === null).map((e) => storedName(e, stored)));
    return stored.filter((h) => !kept.has(h) && !froms.has(h));
}
// A name after the renames (a held name the save does not rename stays).
export const renamedLevel = (name, renames) => renames.find((r) => r.from === name)?.to ?? name;
// The job templates after the renames — what the server's statement does to the settings row, for the app's copy.
export const templatesWithRenames = (templates, renames) => (Array.isArray(templates) ? templates : [])
    .map((t) => (t && typeof t === 'object' && typeof t.minLicense === 'string' ? { ...t, minLicense: renamedLevel(t.minLicense, renames) } : t));
// { [level]: how many } of a list of held names.
export const holdersByLevel = (names) => (names || []).reduce((n, l) => (typeof l === 'string' && l ? { ...n, [l]: (n[l] || 0) + 1 } : n), {});
// The levels a list of job templates holds, one a template — an entry that is no object, or holds no level as text, none.
export const templateLevelsOf = (templates) => (Array.isArray(templates) ? templates : [])
    .filter((t) => t && typeof t === 'object' && typeof t.minLicense === 'string').map((t) => t.minLicense);
// What a drop is refused with while a technician, an open job or a job template holds what it drops — null: nothing in the
// way. A template is a holder too: each job made from it would need a level the list no longer has (the review, §0.324).
export function licensesInUseWords(removed, techs, jobs, templates = {}) {
    const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
    const said = removed.map((l) => {
        const who = [techs[l] ? many(techs[l], 'technician') : null, jobs[l] ? many(jobs[l], 'open job') : null, templates[l] ? many(templates[l], 'job template') : null].filter(Boolean);
        return who.length ? `"${l}" is held by ${who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who[who.length - 1]}` : who[0]}` : null;
    }).filter(Boolean);
    return said.length ? `${said.join('; ')}. Move them to another level first.` : null;
}

// ── A technician's level and a job's minimum, as a write names them (state §0.325, guide §18b157) ──────────────────────
// A level a write names anew is one of the org's levels, exactly as licenseFit ranks it — the technicians' and jobs'
// creates and edits, and a job template's minimum in a settings save (OPEN_ITEMS "Left by §0.324" (a); Jeff, 3 Dec: "Send
// changes + refuse", "All three"). None ('' or null) is a pick. The level the row holds is never asked again: a job done
// under a level since dropped keeps it (§0.324 drops only what no open job holds), and a row stored before these rules
// stands until a level is named anew. A listed name the columns cannot hold (a list saved before §0.324) is refused in
// words, never the database's 500.
export const LICENSE_PICK = 'Pick a licence level from the list.';
export const licenseNotListed = (name) => `"${name}" is not one of your licence levels — pick one from the list.`;
// { status: 400, error, field } — or null, when it may be stored. held: the row's level as stored (null for a create);
// levels: the org's (licenseLevelsOf — none handed in is none).
export function levelRefused(value, held, levels, field) {
    if (value == null || value === '' || value === held) return null;
    const no = (error) => ({ status: 400, error, field });
    if (typeof value !== 'string') return no(LICENSE_PICK);
    if (!(Array.isArray(levels) && levels.includes(value))) return no(licenseNotListed(value));
    if (value.length > LICENSE_MAX) return no(LICENSE_TOO_LONG);
    return null;
}
// A settings save's job templates: each one's minimum named anew, by levelRefused — held by the stored template of its id —
// against the levels as the save leaves them; the refusal names the template. What is no template, or no list, is the
// shape check's (listShapeRefused).
export function templateLevelsRefused(sent, stored, levels) {
    if (!Array.isArray(sent)) return null;
    const isTemplate = (t) => !!t && typeof t === 'object' && !Array.isArray(t);
    const heldOf = new Map((Array.isArray(stored) ? stored : []).filter((t) => isTemplate(t) && typeof t.id === 'string').map((t) => [t.id, t.minLicense]));
    for (const t of sent) {
        if (!isTemplate(t)) continue;
        const bad = levelRefused(t.minLicense, typeof t.id === 'string' ? heldOf.get(t.id) : undefined, levels, 'dispatchJobTemplates');
        if (bad) return { ...bad, error: `Job template "${t.name || 'Untitled template'}": ${bad.error}` };
    }
    return null;
}

// ── A backup restore's levels (state §0.326, guide §18b158) ────────────────────────────────────────────────────────────
// A restore lands each level as the file holds it (OPEN_ITEMS "Left by §0.325" (b); Jeff, 3 Dec: "Keep it, say it"): nothing
// lowered — a job's minimum is never dropped to any technician — and its answer and audit row count the technicians, open
// jobs and job templates it restored that hold a level the org's list (as the restore leaves it) lacks, naming the levels.
// A closed job's level is history (CLOSED_JOB_STATUSES, as a drop reads it). A level off the list blocks in the crew
// builder, naming it (§0.323) — the count says so at once, and where to fix it.
// { technicians, jobs, templates, levels } — levels: each off the list once, in that order. technicians: [{ licenseLevel }],
// jobs: [{ minLicense, status }], templates: a job template list; levels: the org's (licenseLevelsOf — none handed in is none).
export function restoredLevelsOff({ technicians, jobs, templates } = {}, levels) {
    const list = Array.isArray(levels) ? levels : [];
    const named = new Set();
    const count = (held) => held.filter((v) => typeof v === 'string' && v !== '' && !list.includes(v) && !!named.add(v)).length;
    const rows = (x) => (Array.isArray(x) ? x.filter((r) => r && typeof r === 'object') : []);
    return {
        technicians: count(rows(technicians).map((t) => t.licenseLevel)),
        jobs: count(rows(jobs).filter((j) => !CLOSED_JOB_STATUSES.includes(j.status)).map((j) => j.minLicense)),
        templates: count(templateLevelsOf(templates)),
        levels: [...named],
    };
}
const LEVELS_SAID = 5;   // the levels a note names before "and N more"
// The restore window's note — null when none holds a level off the list.
export function restoredLevelsWords(off) {
    const { technicians = 0, jobs = 0, templates = 0, levels = [] } = off || {};
    const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
    const who = [technicians ? many(technicians, 'technician') : null, jobs ? many(jobs, 'open job') : null, templates ? many(templates, 'job template') : null].filter(Boolean);
    if (!who.length) return null;
    const holders = who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who[who.length - 1]}` : who[0];
    const shown = levels.slice(0, LEVELS_SAID).map((l) => `"${l}"`).join(', ') + (levels.length > LEVELS_SAID ? ` and ${levels.length - LEVELS_SAID} more` : '');
    return `${holders} restored ${technicians + jobs + templates === 1 ? 'holds' : 'hold'} a licence level not in your licence list (${shown}) — kept as filed. Add the level in Settings → Dispatch → Skills & certifications, or pick another on each.`;
}
// The audit row's few words — '' when none.
export function restoredLevelsDetail(off) {
    const n = off ? (off.technicians || 0) + (off.jobs || 0) + (off.templates || 0) : 0;
    return n ? `${n} with a licence level not in the list` : '';
}
