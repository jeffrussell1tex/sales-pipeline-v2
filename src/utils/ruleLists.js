// src/utils/ruleLists.js — the settings that hold a list of rules (state §0.409, guide §18b223): the territory rules, and
// lead scoring's fit and engagement rules. Pure: read by netlify/functions/settings.mjs and the tests.
//
// One named anew must be a list of objects: their readers run through every entry on each account and lead write. What a
// rule names is not asked — an old team rule under this key has neither a territory nor what it matches. A list the row
// already holds is never asked again: the same as stored, or with no more entries that are no rule than it holds.
const isRule = (r) => !!r && typeof r === 'object' && !Array.isArray(r);
const strays = (list) => (Array.isArray(list) ? list.filter((r) => !isRule(r)).length : 0);
const badList = (sent, stored) => sent != null && JSON.stringify(sent) !== JSON.stringify(stored)
    && (!Array.isArray(sent) || strays(sent) > strays(stored));

/** The first list of rules a save names anew that is none: { status, error, field }, else null. */
export function ruleListsRefused(data, stored) {
    const no = (what, field) => ({ status: 400, error: `${what} must be a list of rules.`, field });
    if (badList(data.assignmentRules, stored?.assignmentRules)) return no('Assignment rules', 'assignmentRules');
    for (const part of ['fit', 'engagement']) {
        if (badList(data.leadScoring?.[part]?.rules, stored?.leadScoring?.[part]?.rules)) return no(`Lead scoring's ${part} rules`, 'leadScoring');
    }
    return null;
}
