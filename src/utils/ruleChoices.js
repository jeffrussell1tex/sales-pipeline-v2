// src/utils/ruleChoices.js
//
// What the Automations editor offers and says of a rule (state §0.429, guide §18b242): a condition's or an update's value is
// picked where the org has a list of them — its members, its stages, the forecast categories, its territories, teams and
// industries — and typed where it has none. What a rule holds that is not on the list is drawn as itself, disabled. Pure.
import { CONDITION_OPERATORS, OWNER_FIELD, STAGE_FIELDS, UPDATABLE_FIELD_OPTIONS, assigneeOptions, fieldLabelOf, triggerOf } from './automationEvents.js';
import { FORECAST_CATEGORIES, categoryOf, orgStages } from './stages.js';
import { taskOwnerOptionsOf } from './ownerPicks.js';
import { heldWords } from './heldWords.js';

// An industry's name is its `k` (the Industries page's own list), and one hidden there is not offered.
const namesOf = (list) => (Array.isArray(list) ? list : []).filter((x) => !x?.hidden).map((x) => String((x && typeof x === 'object' ? x.k ?? x.name : x) ?? '').trim()).filter(Boolean);
const optionsOf = (names) => [...new Set(names)].map((n) => ({ value: n, label: n }));
const CATEGORIES = FORECAST_CATEGORIES.map((c) => ({ value: c.value, label: c.label }));

/** The lists a rule's values are picked from, of the org's settings. */
export const ruleListsOf = (settings) => ({
    members: Array.isArray(settings?.users) ? settings.users : [],
    stages: orgStages(settings),
    territory: namesOf(settings?.territories), team: namesOf(settings?.teams), vertical: namesOf(settings?.industries?.length ? settings.industries : settings?.verticalMarkets),
});

// { value, options } for a select: the one of them the value is, else itself, disabled. A condition is compared in any case, its
// spaces kept; an update writes its value as it is spelled, its outer spaces off — each found here as the engine reads it.
const inAnyCase = (v) => v.toLowerCase(), asWritten = (v) => v.trim();
function held(options, value, words, read = inAnyCase) {
    const v = String(value ?? '');
    const is = options.find((o) => o.value === v) || options.find((o) => read(o.value) === read(v));
    if (is) return { value: is.value, options };
    return { value: v, options: [...options, { value: v, label: words(v), disabled: true }] };
}

/** A condition's value as a pick — { value, options } — or null where it is typed. */
export function conditionPicks(cond, lists) {
    if (cond?.operator !== 'eq' && cond?.operator !== 'neq') return null;
    if (cond.field === OWNER_FIELD.key) {
        const member = lists.members.find((u) => u?.id === cond.value);
        return held(taskOwnerOptionsOf(lists.members), cond.value, (v) => (!v ? 'Pick the owner…' : member ? heldWords(member.name, 'not an active member') : heldWords('Unknown member', 'no longer a member')));
    }
    if (STAGE_FIELDS.includes(cond.field)) return held(optionsOf(lists.stages), cond.value, (v) => (v ? heldWords(v, 'not in your stages') : 'Pick the stage…'));
    if (cond.field === 'forecast_category') return held([{ value: '', label: 'Not set' }, ...CATEGORIES], categoryOf({ forecastCategory: cond.value }), (v) => heldWords(v, 'not a forecast category — no deal has it'));
    return null;
}

/** What a "contains" on a stage picks out now: the stages change after a rule is written, a rename with it. Null for any other. */
export function stageMatchWords(cond, lists) {
    const part = String(cond?.value ?? '').toLowerCase();
    if (cond?.operator !== 'contains' || !STAGE_FIELDS.includes(cond.field) || !part) return null;
    const now = lists.stages.filter((s) => s.toLowerCase().includes(part));
    return now.length ? `Matches ${now.join(', ')} now.` : 'None of your stages has this in its name, so this never matches.';
}

const LIST_WORDS = { territory: 'not in your territories', team: 'not in your teams', vertical: 'not in your verticals' };
/** An update's value as a pick — { value, options } — or null where it is typed. */
export function updatePicks(params, lists) {
    const none = { value: '', label: 'None — clears the field' };
    if (params?.field === 'forecastCategory') return held([none, ...CATEGORIES], categoryOf({ forecastCategory: params.value }), (v) => heldWords(v, 'not a forecast category'));
    const names = ['territory', 'team', 'vertical'].includes(params?.field) ? lists[params.field] : [];
    return names.length ? held([none, ...optionsOf(names)], params.value, (v) => heldWords(v, LIST_WORDS[params.field]), asWritten) : null;
}

const saidOf = (picks, typed) => (picks ? picks.options.find((o) => o.value === picks.value)?.label : String(typed ?? ''));
/** A condition in words: "Owner equals Karen Smith". */
export function conditionWords(cond, lists) {
    const op = CONDITION_OPERATORS.find((o) => o.value === cond?.operator)?.label ?? String(cond?.operator ?? '');
    return [fieldLabelOf(cond?.field), op, cond?.operator === 'exists' ? '' : saidOf(conditionPicks(cond, lists), cond?.value)].filter(Boolean).join(' ');
}
/** An update in words: "Territory: Gulf Coast". */
export const updateWords = (params, lists) => `${UPDATABLE_FIELD_OPTIONS.find((f) => f.key === params?.field)?.label.replace(/ \(.*\)$/, '') || params?.field}: ${saidOf(updatePicks(params, lists), params?.value) || (params?.field === 'probability' ? 'no value yet' : 'none — clears the field')}`;
/** Whom a task goes to, as the Assign-to select draws them. */
export const assigneeWords = (params, lists) => { const a = assigneeOptions(lists.members, params); return a.options.find((o) => o.value === a.value).label; };

/** A condition with another operator: a value typed for the last one, that the new one's list does not have, is not a pick. */
export function withOperator(cond, operator, lists) {
    const next = { ...cond, operator }, picks = conditionPicks(cond, lists) ? null : conditionPicks(next, lists);
    return picks?.options.find((o) => o.value === picks.value)?.disabled ? { ...next, value: '' } : next;
}

/** Whom an email with no To goes to, by the rule's trigger. */
export const blankToWords = (trigger) => (triggerOf(trigger)?.entity === 'lead'
    ? "the lead's own email, else the record's owner. A web-form lead is never emailed — type an address to hear about those"
    : "the record's owner");
