// accountGroups.js — the accounts a Settings segment or industry names (state §0.414, guide §18b228). One rule for the count
// drawn beside it and the list its View accounts opens, so the two cannot part: letter case and outer spaces aside, a name
// cut as its column cut it, a sub-type under the first industry that lists it, one text under the last segment that has it.
//
// The group carries the texts as they were counted at the press: a draft since saved or discarded opens the same accounts.
// Pure: no React.
import { asHeld } from './columnFit.js';
import { plural } from './plural.js';

const textOf = (v) => String(v ?? '').trim().toLowerCase();
const heldText = (name, column) => asHeld(name, column).toLowerCase();
export const segmentTextOf = (a) => textOf(a?.accountSegment);
export const industryTextOf = (a) => textOf(a?.verticalMarket || a?.industry);

// Each text an account may hold -> the entry it is counted under.
export function segmentIndex(tiers) {
    const index = new Map();
    for (const t of tiers || []) { const k = heldText(t?.tier, 'accounts.account_segment'); if (k) index.set(k, t.tier); }
    return index;
}
// `accounts.vertical_market` is as long as `accounts.industry`: one cut serves both.
export function industryIndex(industries) {
    const index = new Map();
    for (const ind of industries || []) for (const s of [ind?.k, ...(ind?.subs || [])]) {
        const k = heldText(s, 'accounts.industry');
        if (k && !index.has(k)) index.set(k, ind.k);
    }
    return index;
}

const groupIn = (kind, index, name) => ({ kind, name, texts: [...index].filter(([, n]) => n === name).map(([k]) => k) });
export const segmentGroup = (tiers, name) => groupIn('segment', segmentIndex(tiers), name);
export const industryGroup = (industries, name) => groupIn('industry', industryIndex(industries), name);
export const inGroup = (account, group) => group.texts.includes(group.kind === 'segment' ? segmentTextOf(account) : industryTextOf(account));
export const groupWords = (group) => (group.kind === 'segment' ? `Showing accounts in the “${group.name}” segment`
    : `Showing accounts in the “${group.name}” industry${group.texts.length > 1 ? ' and its sub-types' : ''}`);
export const accountsWords = (n) => plural(n, 'account');
