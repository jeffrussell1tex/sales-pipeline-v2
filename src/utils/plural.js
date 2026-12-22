// plural.js — a count and its noun, in one place (state §0.413, guide §18b227). Five files each held a copy of this rule,
// and most Settings pages held none: "1 pain points", "1 tiers".
//
// Deliberately small: it words the nouns the app passes, not English. It began in importReceipt.js, whose naive "${one}s"
// shipped "2 opportunitys created". No imports: the screens and the server take it.
export const pluralise = (one) => {
    if (/[^aeiou]y$/i.test(one)) return `${one.slice(0, -1)}ies`;   // opportunity -> opportunities
    if (/(s|x|z|ch|sh)$/i.test(one)) return `${one}es`;              // address -> addresses
    return `${one}s`;                                                // contact -> contacts
};
/** The noun alone, for a number drawn apart from it. None is the plural: "0 accounts". */
export const nounFor = (n, one, many = pluralise(one)) => (Number(n) === 1 ? one : many);
/** "1 deal", "2 deals". */
export const plural = (n, one, many = pluralise(one)) => `${n} ${nounFor(n, one, many)}`;
