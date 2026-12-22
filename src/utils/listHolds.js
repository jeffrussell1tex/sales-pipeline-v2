// src/utils/listHolds.js
//
// The Settings lists whose entries a record holds (state §0.410, guide §18b224): skills, certifications, job categories,
// job types, job templates, property types, time-off types, buyer personas, product types. A save that drops an entry while
// a record of the org holds it is refused, naming what does — the record kept an id no list had, and no screen could draw
// it. Pure: the server's netlify/functions/_listHolds.mjs reads the holders and hands them here.
//
// "Dropped" is judged on the list as every reader sees it, on both sides: never-saved time-off types are the defaults and
// property types sent empty the four, so neither loses one; a product type sent with no name is dropped, as it is cleaned.
// An id the stored list already lacks is never asked about.
import { blockTypesOf } from './blockTypes.js';
import { cleanProductTypes } from './invoices.js';
import { propertyTypesOf } from './propertyTypes.js';

const isEntry = (e) => !!e && typeof e === 'object' && !Array.isArray(e);
const text = (v) => (typeof v === 'string' && v !== '' ? [v] : []);
const listed = (v) => (Array.isArray(v) ? v : []);
const byId = (e) => (isEntry(e) ? text(e.id) : []);
// A contact names its persona by name (its rail) or by id (Reports); a list saved before personas were records holds names.
const byIdOrName = (e) => (isEntry(e) ? [...text(e.id), ...text(e.name)] : text(e));
// The name a refusal says an entry by — a template with none by its account type, as its panel draws it; never by its id.
const nameOf = (e, noun) => (isEntry(e) ? [e.name, e.label, ...listed(e.ctypes), e.ctype].find((v) => typeof v === 'string' && v.trim() !== '') || `Untitled ${noun.replace('job ', '')}` : e);

// The ids a record's list holds, each once: text ids, an older entry's own id (one with none names nothing), a list stored as
// its JSON text read for the list it is.
export function idsHeldIn(value) {
    let list = value;
    if (typeof list === 'string') { try { list = JSON.parse(list); } catch { return []; } }
    return [...new Set(listed(list).flatMap((x) => (isEntry(x) ? text(x.id) : text(x))))];
}

// Each list: the word for one of its entries, the list as its readers see it (`of`), what a record holds of an entry
// (`keys`), and its holders — read of the org's rows (`rows`, a read of _listHolds.mjs), or of another list as the save
// leaves it (`list`, and the ids an entry of that holds).
const TECHS = ['technician', 'technicians'], JOBS = ['open job', 'open jobs'], TEMPLATES = ['job template', 'job templates'], PLANS = ['service plan', 'service plans'];
export const HELD_LISTS = Object.freeze({
    dispatchSkills:        { noun: 'skill', of: listed, keys: byId, holders: [{ said: TECHS, rows: 'technicianSkills' }, { said: JOBS, rows: 'jobSkills' }, { said: TEMPLATES, list: 'dispatchJobTemplates', ids: (t) => idsHeldIn(t.skills) }] },
    dispatchCerts:         { noun: 'certification', of: listed, keys: byId, holders: [{ said: TECHS, rows: 'technicianCerts' }] },
    dispatchTrades:        { noun: 'category', of: listed, keys: byId, holders: [{ said: ['job type', 'job types'], list: 'dispatchJobTypes', ids: (t) => text(t.categoryId) }, { said: JOBS, rows: 'jobTrades' }] },
    dispatchJobTypes:      { noun: 'job type', of: listed, keys: byId, holders: [{ said: PLANS, rows: 'planJobTypes' }, { said: JOBS, rows: 'jobTypes' }] },
    dispatchJobTemplates:  { noun: 'job template', of: listed, keys: byId, holders: [{ said: PLANS, rows: 'planTemplates' }] },
    dispatchPropertyTypes: { noun: 'property type', of: propertyTypesOf, keys: byId, holders: [{ said: ['customer', 'customers'], rows: 'customerTypes' }, { said: TEMPLATES, list: 'dispatchJobTemplates', ids: (t) => idsHeldIn(t.propertyTypes) }] },
    dispatchBlockTypes:    { noun: 'time-off type', of: (v) => blockTypesOf({ dispatchBlockTypes: v }), keys: byId, holders: [{ said: ['time-off entry not over yet', 'time-off entries not over yet'], rows: 'blockTypes' }] },
    buyerPersonas:         { noun: 'persona', of: listed, keys: byIdOrName, holders: [{ said: ['contact', 'contacts'], rows: 'contactPersonas' }] },
    productTypes:          { noun: 'product type', of: cleanProductTypes, keys: byId, holders: [{ said: ['active product', 'active products'], rows: 'productTypes' }] },
});

// A list as a save leaves it: what it sends — empty where that is none, as the settings PUT stores it — else the stored one.
const leaves = (key, data, stored) => (key in data ? data[key] || [] : stored?.[key]);

// The entries a save drops: [{ key, gone }] — gone: Map(what a record holds of it → the name it is said by).
export function listsDropped(data, stored) {
    return Object.entries(HELD_LISTS).filter(([key]) => key in data).map(([key, { of, keys, noun }]) => {
        const kept = new Set(of(data[key] || []).flatMap(keys));
        const gone = new Map();
        for (const e of of(stored?.[key])) for (const k of keys(e)) if (!kept.has(k) && !gone.has(k)) gone.set(k, nameOf(e, noun));
        return { key, gone };
    }).filter((d) => d.gone.size);
}

// The settings lists a save is judged by without sending them, whose tokens its write compares: the job types and templates a
// drop counted, the skills and property types a template's were judged by.
export function listsJudgedBy(data, dropped) {
    const by = dropped.flatMap(({ key }) => HELD_LISTS[key].holders.map((h) => h.list).filter(Boolean));
    if ('dispatchJobTemplates' in data) by.push(...TEMPLATE_LISTS.map((l) => l.key));
    return [...new Set(by)].filter((key) => !(key in data));
}

// What a drop is refused with — null: nothing holds what it drops. held(rows): the ids each record of that read holds.
export function dropWords({ key, gone }, data, stored, held) {
    const { noun, holders } = HELD_LISTS[key];
    const who = new Map([...new Set(gone.values())].map((name) => [name, []]));
    for (const h of holders) {
        const counts = new Map();
        for (const ids of h.list ? listed(leaves(h.list, data, stored)).filter(isEntry).map(h.ids) : held(h.rows)) {
            for (const name of new Set(ids.filter((id) => gone.has(id)).map((id) => gone.get(id)))) counts.set(name, (counts.get(name) || 0) + 1);
        }
        for (const [name, n] of counts) who.get(name).push([n, `${n} ${h.said[n === 1 ? 0 : 1]}`]);
    }
    const said = [...who].filter(([, w]) => w.length);
    if (!said.length) return null;
    // A persona in the words its own menu says it by; it can be archived in place of deleted.
    if (key === 'buyerPersonas') return `${said.map(([name, [[n, w]]]) => `${w} still ${n === 1 ? 'uses' : 'use'} "${name}"`).join('; ')}. Give them another persona first.`;
    const all = (w) => (w.length > 1 ? `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : w[0]);
    return `${said.map(([name, w]) => `"${name}" is held by ${all(w.map((x) => x[1]))}`).join('; ')}. Move them to another ${noun} first, or press Cancel to keep it.`;
}

// ── A job template's skills and property types ─────────────────────────────────────────────────────────────────────────
// One a template names anew is one of the org's, the list as the save leaves it. One the stored templates hold in that field,
// on any of them, is never asked again: a copy of a template holding a skill since removed is a new template with it.
const TEMPLATE_LISTS = [{ field: 'skills', key: 'dispatchSkills' }, { field: 'propertyTypes', key: 'dispatchPropertyTypes' }];
const namedIn = (v) => (Array.isArray(v) ? v : [v]).filter((x) => x != null && x !== '');
// { status: 404, error, field } — or null.
export function templateListsRefused(data, stored) {
    if (!Array.isArray(data.dispatchJobTemplates)) return null;
    for (const { field, key } of TEMPLATE_LISTS) {
        const { of, keys, noun } = HELD_LISTS[key];
        const has = new Set(of(leaves(key, data, stored)).flatMap(keys));
        const held = new Set(listed(stored?.dispatchJobTemplates).filter(isEntry).flatMap((t) => namedIn(t[field])).map((x) => JSON.stringify(x)));
        const bad = data.dispatchJobTemplates.filter(isEntry).find((t) => namedIn(t[field]).some((x) => !has.has(x) && !held.has(JSON.stringify(x))));
        if (bad) return { status: 404, error: `Job template "${bad.name || 'Untitled template'}": a ${noun} it names is not in your list any more. Reload the page to see the list as it stands, then pick again.`, field: 'dispatchJobTemplates' };
    }
    return null;
}
