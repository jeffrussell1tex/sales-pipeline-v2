// src/utils/buyingCommittee.js — who the deal's Contacts tab offers to add.
//
// "Add to buying committee" (OpportunityModal's ContactEngagementTab) is a
// SEARCH: nothing is offered until the rep types. Jeff, 1 Oct 2026: the tab
// "should only show the contacts associated with the opportunity that the rep
// has associated and it should have the search for adding more. It should not
// show a list of all contacts". Its filter read `!search || …`, so an empty box
// matched every contact and the tab opened on the whole list above the deal's
// own. The edit form's picker in the same file already waited for a keystroke;
// this is that rule, in one place a test can run (state §0.154).
//
// Offered: a contact whose name or company contains the search (any case) and
// who is not already on the deal. `linked` is the form's names ("First Last
// (Title)" from the modal, "First Last" from Reports), so "already on the deal"
// compares whole names — the old prefix test hid "Dana Whit" once "Dana
// Whitaker" was linked. The deal's people are its ids (dealEngagement.js, §0.192).
// A contact merged into another is never offered (state §0.198, D12: "Yes, hide
// them"); one already on the deal keeps its chip.
import { isMergeArchived } from './pickLink.js';
import { rankMatches, searchKey } from './searchMatch.js';

const nameOf = (c) => `${c?.firstName || ''} ${c?.lastName || ''}`.trim();

export function contactsToAdd(contacts, search, linked) {
    if (!searchKey(search)) return [];
    const taken = (Array.isArray(linked) ? linked : []).map(s => String(s).split(' (')[0].trim().toLowerCase());
    const offered = (Array.isArray(contacts) ? contacts : []).filter(c => {
        const name = nameOf(c);
        if (!name) return false;
        if (isMergeArchived(c)) return false;
        return !taken.includes(name.toLowerCase());
    });
    return rankMatches(offered, search, nameOf, (c) => [c.company]);
}
