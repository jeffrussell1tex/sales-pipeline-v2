// src/utils/jobAddress.js — a job's address (state §0.445; the batch plan's step 102): when two are one place, which of a
// customer's own a typed one is, and which one a job shows. Pure: the screens, New Job's words, dispatch-jobs.mjs and the
// public status page read the same rules.

export const ADDRESS = Object.freeze(['address', 'city', 'state', 'zip']);
/** The four of a row — a stored address, or a form — trimmed, '' for none. */
export const addressOf = (row) => Object.fromEntries(ADDRESS.map((k) => [k, String(row?.[k] ?? '').trim()]));

const folded = (row) => Object.fromEntries(Object.entries(addressOf(row)).map(([k, v]) => [k, v.toLowerCase().replace(/\s+/g, ' ')]));
/** One place: the street and the city alike, case and spaces aside, the state and the ZIP alike or not given on one side. */
export const sameAddress = (a, b) => {
    const x = folded(a), y = folded(b);
    return x.address === y.address && x.city === y.city && ['state', 'zip'].every((k) => !x[k] || !y[k] || x[k] === y[k]);
};
/** The four as written, letter for letter. */
export const sameText = (a, b) => JSON.stringify(addressOf(a)) === JSON.stringify(addressOf(b));

/** The customer's own address that the typed one is — of `places`, theirs as stored — or null. It holds every state and ZIP
 * typed: a ZIP typed over an address on file with none was dropped unsaid. As written first, then the default, then the
 * oldest. */
export function placeIn(typed, places) {
    const want = addressOf(typed);
    if (!want.address) return null;
    const age = (p) => { const t = new Date(p.createdAt ?? NaN).getTime(); return Number.isNaN(t) ? Infinity : t; };
    const rank = (p) => [sameText(p, want) ? 0 : 1, p.isDefault ? 0 : 1, age(p), String(p.id)];
    return (places || [])
        .filter((p) => { const on = addressOf(p); return sameAddress(on, want) && ['state', 'zip'].every((k) => !want[k] || on[k]); })
        .sort((a, b) => {
            const x = rank(a), y = rank(b), i = x.findIndex((v, n) => v !== y[n]);
            return i < 0 ? 0 : x[i] < y[i] ? -1 : 1;
        })[0] || null;
}

/** The address a job shows, the four of ONE address: the first with a street of the job's own, its customer's service address
 * and their billing address; with no street in any, the first with a city; else four blanks. A location of another customer is
 * passed over — a job moved to another customer can still name the first one's, and the status page is public. */
export function placeShown(location, customer) {
    const c = customer || {};
    const places = [
        location && c.id && location.customerId === c.id ? location : null,
        { address: c.serviceAddress, city: c.serviceCity, state: c.serviceState, zip: c.serviceZip },
        { address: c.billingAddress, city: c.billingCity, state: c.billingState, zip: c.billingZip },
    ].map(addressOf);
    return places.find((p) => p.address) || places.find((p) => p.city) || addressOf(null);
}
/** …as one line, "street, city", or ''. */
export const shownAddress = (location, customer) => {
    const { address, city } = placeShown(location, customer);
    return [address, city].filter(Boolean).join(', ');
};
