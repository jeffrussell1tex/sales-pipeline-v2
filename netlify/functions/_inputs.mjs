// What a create or an edit takes from its body, asked one way (state §0.419; guide §18b233; THE GUARD,
// tests/create-inputs.test.mjs): an id that is an id, and values their columns hold. Pure: no database.
import { misfitOf, fieldLabel } from '../../src/utils/columnFit.js';

// NUL, the one character Postgres takes nowhere — a text, a list stored as JSON, an id looked up. JSON spells it backslash-u0000;
// a doubled backslash is a backslash itself, so the pairs are set aside first.
const NUL = String.fromCharCode(0), BACKSLASH = String.fromCharCode(92);
const holdsNul = (json) => json.includes(NUL) || json.replaceAll(BACKSLASH + BACKSLASH, '').includes(BACKSLASH + 'u0000');

/**
 * What verifyAuth answers a signed-in request holding a NUL anywhere, its body or its address: a refusal in words, naming the
 * field where the body has one — before any read, each of which it failed with a 500. Null when it holds none.
 */
export function unsavableRequest(event) {
    const body = typeof event?.body === 'string' ? event.body : '';
    if (!holdsNul(body) && !Object.values(event?.queryStringParameters || {}).some((v) => String(v ?? '').includes(NUL))) return null;
    let field;
    try { field = Object.entries(JSON.parse(body)).find(([, v]) => holdsNul(JSON.stringify(v) ?? ''))?.[0]; } catch { /* its address holds it, or it is no JSON */ }
    return { error: `${field && !/^[0-9]+$/.test(field) ? fieldLabel(field) : 'Something in this request'} has a character that cannot be saved.`, status: 400 };
}

/**
 * Whether a body's `id` names a record: text, not blank, no control character, no longer than any id the app makes. A number, a
 * list or an object was stored as its text — ['doc_a'] as another document's own file name (documents.mjs).
 */
export const isRecordId = (id) => typeof id === 'string' && id.trim() !== '' && id.length <= 255 && !/[\0-\x1f]/.test(id);

/** The 400, in words and naming the field, for a row its table cannot hold; null when it fits. */
export function fitRefusal(table, values, headers) {
    const misfit = misfitOf(table, values);
    return misfit ? { statusCode: 400, headers, body: JSON.stringify(misfit) } : null;
}

/** The 400 for an id sent twice in one batch: one row of it would land, and which is not the sender's to know. */
export function repeatRefusal(rows, headers) {
    const seen = new Set(), twice = new Set();
    for (const { id } of rows) (seen.has(id) ? twice : seen).add(id);
    return twice.size ? { statusCode: 400, headers, body: JSON.stringify({ error: 'A row id is sent twice in one batch.', field: 'id', ids: [...twice] }) } : null;
}

/** The same for a batch, asked before any of it is written: an id sent twice, or a row that does not fit, naming the rows. */
export function batchRefusal(table, rows, headers) {
    const twice = repeatRefusal(rows, headers);
    if (twice) return twice;
    const bad = rows.map((r) => ({ id: r.id, misfit: misfitOf(table, r) })).filter((r) => r.misfit);
    if (!bad.length) return null;
    const ids = bad.filter((r) => r.misfit.error === bad[0].misfit.error).map((r) => r.id);
    return { statusCode: 400, headers, body: JSON.stringify({ ...bad[0].misfit, ids }) };
}
