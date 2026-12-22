// src/utils/listLinks.js
//
// A value that names an entry of one of the org's settings lists by its id (state §0.410, guide §18b224): a technician's
// skills and certifications, a job's category, type and required skills, a dispatch customer's type, a product's type. Named
// anew it is an entry of the org's own list — linkIds.js's rule and words — judged by the settings the caller has read: no
// read here. What the row holds is never asked again: an id the list lost, and an entry with no id (a certification from
// before the list was the org's: { name, issuedBy, expiresAt }), whatever else of it changed.
// A list the org has not filled asks nothing: no id is on it, and rows from before the lists were the org's hold their own.
// Property types and product types are never unfilled: the defaults, and the three built in, count.
import { linksAsked, linksDecided, listEntryIds } from './linkIds.js';
import { cleanProductTypes } from './invoices.js';
import { listOf } from './jobChanges.js';
import { propertyTypesOf } from './propertyTypes.js';

const LISTS = Object.freeze({
    skill: (extra) => extra.dispatchSkills,
    certification: (extra) => extra.dispatchCerts,
    category: (extra) => extra.dispatchTrades,
    jobType: (extra) => extra.dispatchJobTypes,
    propertyType: (extra) => propertyTypesOf(extra.dispatchPropertyTypes),
    productType: (extra) => cleanProductTypes(extra.productTypes),
});
const text = (v) => JSON.stringify(v ?? null);

// { set: {} } — { set: { productType } } for one spelt the older way ('one-time'), stored as the list spells it — or
// { status, error, field }, and nothing is written. spec: linkIds.js's, a list field's shape 'many' or 'chips'; stored: the
// row as stored, or null for a create; extra: the org's settings.
export function listLinksDecided(spec, data, stored, extra) {
    const asking = spec.filter(({ key, kind }) => key in data && text(data[key]) !== text(stored?.[key]) && listEntryIds(LISTS[kind](extra)).length);
    const named = {}, held = {};
    for (const { key, shape = 'one' } of asking) {
        held[key] = shape === 'one' ? stored?.[key] : listOf(stored?.[key]);   // a list held as text too
        const had = new Set(shape === 'one' ? [] : held[key].map(text));
        named[key] = Array.isArray(data[key]) ? data[key].filter((x) => !had.has(text(x))) : data[key];
    }
    const asked = linksAsked(asking, named, held);
    if (asked.error) return asked;
    return linksDecided(asked.asks, named, ({ kind, fresh }) => {
        const own = new Set(listEntryIds(LISTS[kind](extra)));
        return new Map(fresh.map((id) => [id, kind === 'productType' ? id.replace(/-/g, '_') : id]).filter(([, id]) => own.has(id)));
    });
}

// The id an entry a row holds names: itself, or an object's own.
export const entryIdOf = (entry) => (entry && typeof entry === 'object' ? entry.id : entry);
// What a row holds that the org's list lacks now, an entry with no id among them — drawn as itself, for taking off.
export function notListed(held, list) {
    const own = new Set(listEntryIds(list));
    return listOf(held).filter((x) => x != null && x !== '' && !own.has(entryIdOf(x)));
}
