// Who a new lead goes to when an Admin or a Manager makes it in the lead window (state §0.388; Jeff, 21 Dec: "All three",
// "Features → Lead routing", "The lead window only", "Admins only"). One setting of the org's, `settings.leadRouting`:
//   roundRobin  the round-robin of the members who may own a lead (src/utils/ownerPicks.js leadRoutingOf) — the default,
//               as every lead window chose before there was a setting;
//   me          the member making it;
//   unassigned  the pool the reps may request from.
// The window's own "Reassign manually" and "Leave unassigned" still pick for the one lead. A Sales Rep's new lead is
// hers whatever this says (the server's rule); the web form's leads land unassigned and the lead import's blank owner
// keeps its own rule (an Admin's or a Manager's the pool, a Sales Rep's hers) — this setting reaches neither (Jeff: "The lead window only"). Pure: the settings endpoint,
// the Features panel and the lead window share it, and the tests run it.

export const LEAD_ROUTINGS = Object.freeze(['roundRobin', 'me', 'unassigned']);
export const DEFAULT_LEAD_ROUTING = 'roundRobin';

// What each is called on the Features panel and in the lead window.
export const LEAD_ROUTING_LABELS = Object.freeze({
    roundRobin: 'Round-robin',
    me: 'Whoever creates it',
    unassigned: 'Unassigned',
});

// A stored value as it runs: one of the three, else the default — a workspace that never saved one, or a value off the list.
export const cleanLeadRouting = (v) => (LEAD_ROUTINGS.includes(v) ? v : DEFAULT_LEAD_ROUTING);
export const leadRoutingModeOf = (settings) => cleanLeadRouting(settings?.leadRouting);

// A save naming the setting names one of the three, else the server refuses it in words, nothing written.
export const LEAD_ROUTING_REFUSAL = 'Lead routing is Round-robin, Whoever creates it, or Unassigned.';
export const leadRoutingRefused = (v) => (LEAD_ROUTINGS.includes(v) ? null : LEAD_ROUTING_REFUSAL);

// The lead window's owner for a caller who may assign (an Admin or a Manager): their own pick first — a member's id, or
// "Leave unassigned" — else the setting's. Answers { id, unassigned, how }:
//   id          the member's app id the save names (ownerId), or null;
//   unassigned  the lead goes to the pool (the save names no member — the server's explicit pool seed for this caller);
//   how         'manual' (their pick), 'setting' (Whoever creates it, or Unassigned), 'auto' (the round-robin's pick),
//               'none' (round-robin with no member to give it to — unassigned, as before there was a setting);
//   noMe        Whoever creates it, but the caller has no member row in this org: unassigned, and said.
export function routedOwnerOf(mode, { manual = null, manualUnassigned = false, routing = null, myId = null } = {}) {
    if (manualUnassigned) return { id: null, unassigned: true, how: 'manual' };
    if (manual) return { id: manual, unassigned: false, how: 'manual' };
    const m = cleanLeadRouting(mode);
    if (m === 'unassigned') return { id: null, unassigned: true, how: 'setting' };
    if (m === 'me') return myId ? { id: myId, unassigned: false, how: 'setting' } : { id: null, unassigned: true, how: 'setting', noMe: true };
    const auto = routing?.assignee?.value || null;
    return auto ? { id: auto, unassigned: false, how: 'auto' } : { id: null, unassigned: false, how: 'none' };
}

// The line under the owner in the lead window, naming where the pick came from.
export function routedOwnerWords(mode, owned, routing) {
    if (!owned) return null;   // a pick of the window's own: no words, as it falls through below
    if (owned.noMe) return 'Lead routing is Whoever creates it, but you are not a member of this workspace yet — this lead will be unassigned.';
    if (owned.how === 'setting') return owned.unassigned
        ? 'Lead routing: Unassigned (set by an Admin, Settings → Features). Goes to the unassigned pool — reps can request it, or distribute it later.'
        : 'Lead routing: Whoever creates it (set by an Admin, Settings → Features).';
    if (owned.how === 'auto' && routing) return `${routing.rule} · position ${routing.rrPos}/${routing.total} · ${routing.load} active lead${routing.load !== 1 ? 's' : ''}`;
    return null;
}
