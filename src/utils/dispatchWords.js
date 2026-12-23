// src/utils/dispatchWords.js
//
// Dispatch's fixed words (state §0.443, guide §18b153): the lists a screen draws and the server holds a write to, each once.
// The server took any word that fitted, so one from a request of someone's own ('retired', '1099', 'biannual') was stored and
// every form read it as its first choice. Now a word a write names anew is one of its list; what the row holds is never asked
// again — a restore lands a row as filed, and the form draws the held word as itself (HeldSelect.jsx).
// A job's statuses are jobChanges.js's, asked there. Pure: no React, no database.
export const EMPLOYMENT_TYPES = Object.freeze(['employee', 'subcontractor']);
export const TECH_STATUSES = Object.freeze(['active', 'inactive', 'on_leave']);
export const VEHICLE_TYPES = Object.freeze(['van', 'truck', 'car', 'trailer', 'other']);
export const VEHICLE_STATUSES = Object.freeze(['available', 'in_use', 'maintenance', 'out_of_service']);
export const EQUIP_STATUSES = Object.freeze(['available', 'checked_out', 'maintenance', 'out_of_service']);
export const JOB_PRIORITIES = Object.freeze([
    { label: 'Low',       value: 'low' },
    { label: 'Normal',    value: 'normal' },
    { label: 'High',      value: 'high' },
    { label: 'Emergency', value: 'emergency' },
]);
export const TIME_SLOTS = Object.freeze([
    { label: 'Any time that day',        value: 'anytime' },
    { label: 'Morning',                  value: 'morning' },
    { label: 'Afternoon',                value: 'afternoon' },
    { label: 'Evening',                  value: 'evening' },
    { label: 'Exact time (set a start)', value: 'exact' },
]);
export const PLAN_CADENCES = Object.freeze([
    { id: 'monthly',    label: 'Monthly',       days: 30,  visits: 12 },
    { id: 'quarterly',  label: 'Quarterly',     days: 91,  visits: 4 },
    { id: 'semiannual', label: 'Twice a year',  days: 182, visits: 2 },
    { id: 'annual',     label: 'Annual',        days: 365, visits: 1 },
    { id: 'custom',     label: 'Custom',        days: null, visits: null },
]);
export const BILLING_PERIODS = Object.freeze(['monthly', 'quarterly', 'annual', 'per_visit']);
export const ANCHOR_MODES = Object.freeze(['fixed', 'rolling']);

// What each table's write is asked: the field, its words, and what a word off them is called — the held option's own words.
const asked = (key, list, not) => Object.freeze({ key, words: Object.freeze(list.map((w) => w.value ?? w.id ?? w)), not });
export const TECH_WORDS = Object.freeze([asked('employmentType', EMPLOYMENT_TYPES, 'not an employment type'), asked('status', TECH_STATUSES, 'not a technician status')]);
export const VEHICLE_WORDS = Object.freeze([asked('type', VEHICLE_TYPES, 'not a vehicle type'), asked('status', VEHICLE_STATUSES, 'not a vehicle status')]);
export const EQUIP_WORDS = Object.freeze([asked('status', EQUIP_STATUSES, 'not an equipment status')]);
export const JOB_WORDS = Object.freeze([asked('priority', JOB_PRIORITIES, 'not a job priority'), asked('timeSlot', TIME_SLOTS, 'not a time window')]);
export const PLAN_WORDS = Object.freeze([asked('cadence', PLAN_CADENCES, 'not a visit cadence'), asked('billingPeriod', BILLING_PERIODS, 'not a billing period'), asked('anchorMode', ANCHOR_MODES, 'not a way to count an interval')]);

/**
 * The first word a write names anew that its list lacks, as { error, field } — null when there is none. `stored`: the row as
 * stored, null for a create. A blank is no word: the endpoint keeps its default, as before.
 */
export function wordsRefused(spec, data, stored) {
    const off = spec.find(({ key, words }) => {
        const v = data?.[key];
        return v != null && v !== '' && v !== stored?.[key] && !words.includes(v);
    });
    if (!off) return null;
    const v = data[off.key];
    const said = typeof v === 'string' && v.length <= 50 ? `"${v}"` : 'What was sent';
    return { error: `${said} is ${off.not}. Use one of: ${off.words.join(', ')}.`, field: off.key };
}
