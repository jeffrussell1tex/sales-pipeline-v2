// src/utils/leadLists.js — what the Leads tab's lists show, and what a press on the ticked rows says (state §0.373; guide
// §18b187; PLAN step 35). Pure: LeadsTab.jsx draws it, tests/leads-tab.test.mjs runs it. A lead here is the tab's own shape
// (LeadsTab norm): first, last, company, title, score, status, ownerId.

// The three groups above Triage's table, each with the filter its "See all" sets: the group itself, never the chip nearest to
// it (Hot counts Converted and Dead leads too, New the assigned ones). Working is its chip exactly.
export const LEAD_GROUPS = Object.freeze([
    Object.freeze({ k: 'call', title: 'Call today', subtitle: 'Score 70+ — highest-intent leads in play' }),
    Object.freeze({ k: 'touch', title: 'Needs first touch', subtitle: 'New leads not yet assigned' }),
    Object.freeze({ k: 'working', title: 'Working', subtitle: 'Active conversations — keep the ball moving' }),
]);

// The one reading of each filter: the chips, the groups and the table.
const HOLDS = {
    all: () => true,
    hot: (l) => l.score >= 70,
    new: (l) => l.status === 'New',
    working: (l) => l.status === 'Working',
    unassigned: (l) => !l.ownerId,
    call: (l) => l.score >= 70 && l.status !== 'Converted' && l.status !== 'Dead',
    touch: (l) => l.status === 'New' && !l.ownerId,
};
export const inLeadFilter = (k, lead) => (HOLDS[k] || HOLDS.all)(lead);

// The table's heading under a filter.
export const leadListTitle = (k) => ({ hot: 'Hot leads', new: 'New leads', unassigned: 'Unassigned leads' })[k]
    || LEAD_GROUPS.find((g) => g.k === k)?.title || 'All leads';

// A lead a search finds — Triage's and the Cockpit's one rule: its name, company or title.
export const leadFound = (lead, search) => {
    const q = String(search ?? '').trim().toLowerCase();
    return !q || [lead.first, lead.last, lead.company, lead.title].join(' ').toLowerCase().includes(q);
};

// The ticked rows a press acts on: those in the list on screen, in its order (Jeff, 19 Dec: "Only ticked rows you can see").
// `hidden`: how many more of the org's leads are ticked and not in it — left as they are, and said; one deleted since is none.
export function tickedIn(shown, selected, all) {
    const rows = shown.filter((l) => selected[l.id]);
    return { rows, hidden: all.filter((l) => selected[l.id]).length - rows.length };
}
export const hiddenTicksWords = (n) => (n > 0 ? `${n} more ticked, not shown here — left as ${n === 1 ? 'it is' : 'they are'}` : '');

// What a bulk Convert says: one deal window opens at a time (state §0.253). `rest`: the rows that can still convert;
// `converted`: the ticked rows that are Converted already — apart, never counted among those left to convert.
export function bulkConvertWords(rest, converted) {
    const left = rest > 0 ? `Opened a deal for 1 of ${rest + 1} — the other ${rest === 1 ? 'stays selected; convert it' : `${rest} stay selected; convert each`} after this one.` : '';
    const done = converted > 0 ? `${converted} selected ${converted === 1 ? 'is' : 'are'} Converted already.` : '';
    return [left, done].filter(Boolean).join(' ');
}

// What a press on several leads says of those that did not land: one notice, each reason with the leads it was given for — a
// reason can name one lead's new owner. `answers`: saveLead's, each failure with its lead's `name`. '' when every one landed.
const namesOf = (list) => (list.length > 5 ? [...list.slice(0, 5), `${list.length - 5} more`] : list).join(', ');
const reasonsOf = (list) => [...new Set(list.map((a) => a.error))]
    .map((e) => `${namesOf(list.filter((a) => a.error === e).map((a) => a.name || 'A lead'))}: ${/[.!?]$/.test(e) ? e : `${e}.`}`).join(' ');
export function bulkRefusedWords(answers) {
    const list = answers.filter(Boolean);
    const refused = list.filter((a) => !a.ok && !a.unknown), unsure = list.filter((a) => a.unknown);
    const of = (n) => `${n} of ${list.length} leads`;
    return [
        refused.length ? `${of(refused.length)} not saved. ${reasonsOf(refused)}` : '',
        unsure.length ? `${of(unsure.length)} may have been saved — reload the page to see whether they were. ${reasonsOf(unsure)}` : '',
    ].filter(Boolean).join(' ');
}

export const CONVERT_AGAIN_WORDS = 'This lead is already converted. Open another deal from it?';   // Jeff, 19 Dec: "Ask first"
