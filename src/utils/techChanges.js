// src/utils/techChanges.js
//
// A technician's edit sends only what the member changed (state §0.325, guide §18b157; Jeff, 3 Dec: "Send changes +
// refuse"). Dispatch → Technicians copies the technician into its form once, when one is picked, and its Save sent the
// whole form: a form opened before another member's change and saved after, for any edit, wrote back what it had taken —
// the licence level a rename had moved (§0.324; OPEN_ITEMS "Left by §0.324" (a)), a working week set from the week view, a
// zone list the form does not show. Now the edit sends the keys whose value differs from the technician as the form took
// them — the Jobs editor's way since §0.286 (src/utils/jobChanges.js) — and the server keeps every other as stored. Pure:
// tests/license-writes.test.mjs runs it. A customer's edit too (state §0.392; guide §18b206), a
// vehicle's and a unit of equipment's since §0.420, a service plan's since §0.446.

const NONE = (v) => v == null || v === '';
// Decimals, a technician's rates and a plan's figures: the server answers '45.00' for a form's '45'.
const NUMBERS = new Set(['laborRate', 'overtimeRate', 'price', 'includedHours', 'discountPercent']);
// The server's own fields, never sent as a change: the id rides on its own; the org, the login's member, the dates are its.
const OWN = new Set(['id', 'orgId', 'memberId', 'createdAt', 'updatedAt']);

// One value of a technician's field: none is one value ('' and null and a key the row lacks); a rate by its number; a list
// or a week by its content.
export const sameTechValue = (key, a, b) => {
    if (NONE(a) && NONE(b)) return true;
    if (NUMBERS.has(key)) return !NONE(a) && !NONE(b) && Number(a) === Number(b);
    if ((a && typeof a === 'object') || (b && typeof b === 'object')) return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    return a === b;
};

// What an edit sends: the id and each field the body holds that differs from the technician as the form took them, and each
// field named in `resend` (an earlier edit's whose answer proved nothing — it may stand on the row, whatever the form took).
// No row taken (a create): the body whole.
export function techChanges(body, opened, resend = []) {
    if (!opened) return body;
    const out = { id: body.id };
    const again = new Set(Array.isArray(resend) ? resend : []);
    for (const k of Object.keys(body)) if (!OWN.has(k) && (again.has(k) || !sameTechValue(k, body[k], opened[k]))) out[k] = body[k];
    return out;
}
