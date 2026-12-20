// Leads, lead requests, deals, saved reports, the recommendation log, mention texts and the duplicate look — the requests tests/gate-matrix.test.mjs asks beside the plain ones (state §0.288): the refusals
// the plain requests do not reach, each with the caller it lets through where there is one. rows: what each table answers (by its SQL name), or a function
// of the operation; env: process.env for that request alone.
const REP = 'user_crm2';                  // the caller's Clerk id; usr_crm2 on the roster
const GONE = 'user_crm2_gone';            // signed in, no row on the org's roster
const member = (id, clerkUserId, name) => ({ id, clerkUserId, orgId: 'org_a', name, email: `${id}@example.test`, role: 'User', active: true, profile: {} });
const users = [member('usr_crm2', REP, 'Rae Crm2'), member('usr_crm2_other', 'user_crm2_other', 'Olive Crm2')];
const MINE = 'usr_crm2', OTHERS = 'usr_crm2_other';
const named = (ownerId) => ({ [MINE]: 'Rae Crm2', [OTHERS]: 'Olive Crm2' }[ownerId] || null);

const lead = (ownerId) => ({ users, leads: [{ id: 'x1', orgId: 'org_a', firstName: 'Pat', lastName: 'Lee', company: 'Acme', status: 'New', score: 50, ownerId, assignedTo: named(ownerId) }] });
const deal = (ownerId) => ({ users, opportunities: [{ id: 'x1', orgId: 'org_a', opportunityName: 'Acme renewal', account: 'Acme', accountId: null, stage: 'Discovery', pipelineId: 'default', contactIds: [], stageHistory: [], comments: [], closeDateHistory: [], ownerId, salesRep: named(ownerId) }] });
// An org whose stages are its own (state §0.299): a deal is made and moved in those alone.
const ownStages = [{ id: 'org_a', orgId: 'org_a', asRead: 'the list as read', extra: { funnelStages: [{ name: 'Site visit', weight: 20 }, { name: 'Bid sent', weight: 50 }] }, funnelStages: [{ name: 'Site visit', weight: 20 }, { name: 'Bid sent', weight: 50 }], stages: [] }];
const staged = (op) => ({ users, settings: ownStages, opportunities: op.kind === 'insert' ? [{ ...deal(MINE).opportunities[0], id: 'x2' }] : [] }[op.table] || []);
const task = (ownerId) => ({ users, tasks: [{ id: 'x1', orgId: 'org_a', title: 'Call back', ownerId, assignedTo: named(ownerId) }] });
const report = (ownerId) => ({ users, saved_reports: [{ id: 'x1', orgId: 'org_a', ownerId, name: 'Won deals', source: 'opportunities', config: null, isShared: true }] });   // a report's owner is a Clerk id
// The same, on a schedule of its own (state §0.364): a Send now reads what its owner's Reports tab shows and stamps it.
const scheduled = (ownerId, config = {}, role = 'User') => ({ users: users.map((u) => ({ ...u, role })), saved_reports: [{ ...report(ownerId).saved_reports[0], source: 'Activity', filters: { where: [{ id: 'contact', op: 'eq', value: 'c1' }] }, config: { ...config, delivery: { enabled: true, cadence: 'daily', hour: 8, minute: 0, timezone: 'UTC', emailTo: ['usr_crm2'], slack: false } } }] });
const claim = (requesterId) => ({ users, lead_claim_requests: [{ id: 'x1', orgId: 'org_a', leadId: 'l1', requesterId, status: 'pending', note: null }] });
// No request of the lead yet; the insert hands back the row it wrote.
const noClaimYet = (op) => ({
    users, leads: [{ id: 'l1', orgId: 'org_a', firstName: 'Pat', lastName: 'Lee', ownerId: null, assignedTo: null }],
    lead_claim_requests: op.kind === 'insert' ? claim(MINE).lead_claim_requests : [],
}[op.table] || []);
// The deal as the check reads it, then handed to another rep before the note's write, which touches no row.
const handedOn = (op) => {
    if (op.table !== 'opportunities') return op.table === 'users' ? users : [];
    if (op.kind !== 'select') return [];
    const first = globalThis.__gates.ops.filter((o) => o.kind === 'select' && o.table === 'opportunities').length === 1;
    return deal(first ? MINE : OTHERS).opportunities;
};
// The caller's own deal as the check reads it, its owner taken off before the write, the org hiding unassigned deals from
// reps (no switch stored) — the write's own filter holds the read rule, so it touches no row (state §0.365's review).
const takenOff = (op) => {
    if (op.table !== 'opportunities') return op.table === 'users' ? users : [];
    if (op.kind !== 'select') return [];
    const first = globalThis.__gates.ops.filter((o) => o.kind === 'select' && o.table === 'opportunities').length === 1;
    return deal(first ? MINE : null).opportunities;
};
// A deal with a contact on it; the same, handed to another rep before the write (handedOn).
const withPeople = (rows) => (op) => { const r = typeof rows === 'function' ? rows(op) : rows[op.table] || []; return op.table === 'opportunities' ? r.map((d) => ({ ...d, contactIds: ['c1'] })) : r; };
const logged = { recommendation_log: [{ id: 'x1', orgId: 'org_a', repName: 'Rae Crm2', actionType: 'stale', outcome: 'pending' }] };
// The owner a save names (state §0.365): a deactivated member and an invitation, in a roster of their own so no earlier
// line's rows change; the Admin's switch that shows unassigned deals to reps.
const roster365 = [...users,
    { ...member('usr_crm2_off', 'user_crm2_off', 'Otto Crm2'), active: false, profile: { status: 'Deactivated' } },
    { ...member('usr_crm2_inv', null, 'Ivy Crm2'), active: false, profile: { status: 'Invited' } }];
const shown = [{ id: 'org_a', orgId: 'org_a', extra: { unassignedDealsVisibleToReps: true } }];
const deal365 = (ownerId, more = {}) => ({ ...deal(ownerId), users: roster365, ...more });
const ghost = { ...deal(null), settings: shown, opportunities: [{ ...deal(null).opportunities[0], salesRep: 'Ghost Rep' }] };
// A create in the default pipeline; the insert hands back the row it wrote.
const made365 = (op) => ({ users: roster365, opportunities: op.kind === 'insert' ? [{ ...deal(MINE).opportunities[0], id: 'x2' }] : [] }[op.table] || []);
const lead365 = (ownerId) => ({ ...lead(ownerId), users: roster365 });
// A request whose requester has since been deactivated, or never joined (F7(a)); the requester first (the fakes answer the first row).
const claimBy = (requesterId) => ({ users: [...roster365.filter((u) => u.id === requesterId), ...roster365.filter((u) => u.id !== requesterId)], lead_claim_requests: claim(requesterId).lead_claim_requests, leads: [{ id: 'l1', orgId: 'org_a', firstName: 'Pat', lastName: 'Lee', ownerId: null, assignedTo: null }] });

export const REQUESTS = {
    leads: [
        { what: "a create naming another member is a manager's", method: 'POST', userId: REP, body: { id: 'n1', company: 'Acme', assignedTo: 'Olive Crm2' }, rows: lead(OTHERS) },
        { what: 'a create naming a name nobody holds, by a caller on no roster (none is not none)', method: 'POST', userId: GONE, body: { id: 'n1', company: 'Acme', assignedTo: 'Nobody Crm2' }, rows: { leads: lead(null).leads } },
        { what: 'a create naming the caller is theirs to make', method: 'POST', userId: REP, body: { id: 'n1', company: 'Acme', assignedTo: 'Rae Crm2' }, rows: lead(MINE) },
        { what: "a save of another rep's lead", method: 'PUT', userId: REP, body: { id: 'x1', title: 'COO' }, rows: lead(OTHERS) },
        { what: "a save of the caller's own lead, its owner sent unchanged", method: 'PUT', userId: REP, body: { id: 'x1', title: 'COO', assignedTo: 'Rae Crm2' }, rows: lead(MINE) },
        { what: "a rep converting their own lead — its first conversion, claimed in the write's batch (state §0.343)", method: 'PUT', userId: REP, body: { id: 'x1', status: 'Converted' }, rows: lead(MINE) },
        { what: 'a rep giving up their own lead (the owner changes)', method: 'PUT', userId: REP, body: { id: 'x1', assignedTo: '' }, rows: lead(MINE) },
        { what: 'a rep naming a name nobody holds on an unassigned lead (only the name changes)', method: 'PUT', userId: REP, body: { id: 'x1', assignedTo: 'Nobody Crm2' }, rows: lead(null) },
        { what: "the org-wide wipe is an Admin's", method: 'DELETE', userId: REP, qs: { clear: 'true' }, rows: lead(MINE) },
        { what: "a delete of another rep's lead (the owner words)", method: 'DELETE', userId: REP, rows: lead(OTHERS) },
        { what: "a delete of the caller's own lead is still an Admin's (the role words)", method: 'DELETE', userId: REP, rows: lead(MINE) },
        { what: 'a create naming a deactivated member (§0.365)', method: 'POST', userId: REP, body: { id: 'n1', company: 'Acme', assignedTo: 'Otto Crm2' }, rows: lead365(null) },
        // §0.366 (Q1): a pick by id names the owner its window opened on — one the lead no longer has is a 409 `stale`
        // naming who has it now, to a role that may assign it; a rep's reassignment refusal comes first, naming no one.
        { what: 'a pick of the owner the lead has now, from one it no longer has — no move, taken (§0.366)', method: 'PUT', userId: REP, body: { id: 'x1', ownerId: MINE, fromOwnerId: OTHERS }, rows: lead365(MINE) },
        { what: 'a pick taking the caller\'s lead off, from an owner it no longer has (§0.366)', method: 'PUT', userId: REP, body: { id: 'x1', ownerId: null, fromOwnerId: OTHERS }, rows: lead365(MINE) },
        { what: 'an assign from none, the lead assigned since to another (§0.366, Auto-assign)', method: 'PUT', userId: REP, body: { id: 'x1', ownerId: MINE, fromOwnerId: null }, rows: lead365(OTHERS) },
        { what: 'an assign from none, the lead still unassigned (§0.366)', method: 'PUT', userId: REP, body: { id: 'x1', ownerId: OTHERS, fromOwnerId: null }, rows: lead365(null) },
        // §0.369 (PLAN step 31): the leads import on the single saves' rule — every row checked by ?check=true first, a rep's
        // row naming another member refused whole (lgrows), a blank a rep's own and an Admin's or a Manager's unassigned.
        { what: 'a check of a bulk create naming another member (§0.369)', method: 'POST', userId: REP, qs: { check: 'true' }, body: [{ id: 'n1', company: 'Acme', assignedTo: 'Olive Crm2' }], rows: { users: roster365 } },
        { what: 'a check of one lead, not a list (§0.369)', method: 'POST', userId: REP, qs: { check: 'true' }, body: { id: 'n1', company: 'Acme' }, rows: { users: roster365 } },
        { what: 'a check of a bulk create with a blank owner (§0.369)', method: 'POST', userId: REP, qs: { check: 'true' }, body: [{ id: 'n1', company: 'Acme' }], rows: { users: roster365 } },
        { what: 'a bulk create naming another member — the write the check asks (§0.369)', method: 'POST', userId: REP, body: [{ id: 'n1', company: 'Acme', assignedTo: 'Olive Crm2' }], rows: { users: roster365 } },
        { what: 'a bulk create with a blank owner (§0.369)', method: 'POST', userId: REP, body: [{ id: 'n1', company: 'Acme' }], rows: { users: roster365 } },
        { what: 'a bulk create naming an invitation (§0.369)', method: 'POST', userId: REP, body: [{ id: 'n1', company: 'Acme', ownerId: 'usr_crm2_inv' }], rows: { users: roster365 } },
    ],
    'lead-requests': [
        { what: 'a request by a caller on no roster', method: 'POST', userId: GONE, body: { id: 'x1', leadId: 'l1' }, rows: { leads: [{ id: 'l1', orgId: 'org_a', ownerId: null }] } },
        { what: 'a request by a member for an unassigned lead', method: 'POST', userId: REP, body: { id: 'x1', leadId: 'l1' }, rows: noClaimYet },
        { what: "a cancel of another rep's request", method: 'DELETE', userId: REP, rows: claim(OTHERS) },
        { what: "a cancel of the caller's own request", method: 'DELETE', userId: REP, rows: claim(MINE) },
        { what: 'a cancel by a caller on no roster', method: 'DELETE', userId: GONE, rows: { lead_claim_requests: claim(OTHERS).lead_claim_requests } },
        { what: "an approve of a request whose requester was deactivated since (§0.365, F7(a))", method: 'PUT', userId: REP, body: { id: 'x1', action: 'approve' }, rows: claimBy('usr_crm2_off') },
        { what: "an approve of a request whose requester has not joined (an invitation)", method: 'PUT', userId: REP, body: { id: 'x1', action: 'approve' }, rows: claimBy('usr_crm2_inv') },
    ],
    opportunities: [
        { what: "a save of another rep's deal", method: 'PUT', userId: REP, body: { id: 'x1', nextSteps: 'Call' }, rows: deal(OTHERS) },
        { what: "a save of the caller's own deal", method: 'PUT', userId: REP, body: { id: 'x1', nextSteps: 'Call' }, rows: deal(MINE) },
        { what: 'a save of an unassigned deal', method: 'PUT', userId: REP, body: { id: 'x1', nextSteps: 'Call' }, rows: deal(null) },
        { what: "a team note on another rep's deal", method: 'PUT', userId: REP, body: { id: 'x1', note: { op: 'add', text: 'Hello' } }, rows: deal(OTHERS) },
        { what: "a contact taken off another rep's deal", method: 'PUT', userId: REP, body: { id: 'x1', people: { op: 'remove', contactId: 'c1' } }, rows: withPeople(deal(OTHERS)) },
        { what: "a contact taken off a deal reassigned since the check", method: 'PUT', userId: REP, body: { id: 'x1', people: { op: 'remove', contactId: 'c1' } }, rows: withPeople(handedOn), afterWrite: 'its write names the owner, so it touches no row; the deal is read again and refused' },
        { what: "a create in a stage of the org's own", method: 'POST', userId: REP, body: { id: 'x2', opportunityName: 'New', stage: 'bid SENT', pipelineId: 'default' }, rows: staged },
        { what: "a create an earlier press made: the caller's own, as stored (state §0.376)", method: 'POST', userId: REP, body: { id: 'x1', opportunityName: 'Acme renewal', pipelineId: 'default' }, rows: (op) => (op.kind === 'insert' ? [] : deal(MINE)[op.table] || []) },
        { what: 'a create in a stage the org has not', method: 'POST', userId: REP, body: { id: 'x2', opportunityName: 'New', stage: 'Proposal', pipelineId: 'default' }, rows: staged },
        { what: 'a save onto a stage the org has not', method: 'PUT', userId: REP, body: { id: 'x1', stage: 'Proposal' }, rows: { ...deal(MINE), settings: ownStages } },
        { what: "a team note on a deal reassigned since the check", method: 'PUT', userId: REP, body: { id: 'x1', note: { op: 'add', text: 'Hello' } }, rows: handedOn, afterWrite: 'its write names the owner, so it touches no row; the deal is read again and refused' },
        { what: 'a save of an owned deal by a caller on no roster', method: 'PUT', userId: GONE, body: { id: 'x1', nextSteps: 'Call' }, rows: { opportunities: deal(OTHERS).opportunities } },
        { what: "the org-wide wipe is an Admin's", method: 'DELETE', userId: REP, qs: { clear: 'true' }, rows: deal(MINE) },
        { what: "a delete of another rep's deal (the owner words)", method: 'DELETE', userId: REP, rows: deal(OTHERS) },
        { what: "a delete of the caller's own deal is still an Admin's (the role words)", method: 'DELETE', userId: REP, rows: deal(MINE) },
        // §0.365: the read rule (an unassigned deal the org hides is not found to a rep) and the owner a save names (Q12 A, Q13 A).
        { what: 'a save of an unassigned deal the org shows to reps', method: 'PUT', userId: REP, body: { id: 'x1', nextSteps: 'Call' }, rows: { ...deal(null), settings: shown } },
        { what: 'a team note on an unassigned deal the org hides from reps', method: 'PUT', userId: REP, body: { id: 'x1', note: { op: 'add', text: 'Hello' } }, rows: deal(null) },
        { what: 'a rep hands their own deal to another member', method: 'PUT', userId: REP, body: { id: 'x1', salesRep: 'Olive Crm2' }, rows: deal365(MINE) },
        { what: 'a rep takes the owner off their own deal', method: 'PUT', userId: REP, body: { id: 'x1', ownerId: null }, rows: deal365(MINE) },
        { what: 'a rep names themselves on an unassigned deal they can see', method: 'PUT', userId: REP, body: { id: 'x1', salesRep: 'Rae Crm2' }, rows: deal365(null, { settings: shown }) },
        { what: 'a create naming another member', method: 'POST', userId: REP, body: { id: 'x2', opportunityName: 'New', salesRep: 'Olive Crm2', pipelineId: 'default' }, rows: made365 },
        { what: 'a bulk save handing a deal on', method: 'PUT', userId: REP, body: [{ id: 'x1', salesRep: 'Olive Crm2' }], rows: deal365(MINE) },
        { what: "a save naming an id no member here holds (another org's)", method: 'PUT', userId: REP, body: { id: 'x1', ownerId: 'usr_elsewhere' }, rows: deal365(MINE) },
        { what: 'a save naming a deactivated member', method: 'PUT', userId: REP, body: { id: 'x1', salesRep: 'Otto Crm2' }, rows: deal365(MINE) },
        { what: 'a save naming an invited member by id', method: 'PUT', userId: REP, body: { id: 'x1', ownerId: 'usr_crm2_inv' }, rows: deal365(MINE) },
        { what: 'a save naming a name no member holds', method: 'PUT', userId: REP, body: { id: 'x1', salesRep: 'Nobody Crm2' }, rows: deal365(MINE) },
        { what: 'a bulk save naming a name no member holds', method: 'PUT', userId: REP, body: [{ id: 'x1', salesRep: 'Nobody Crm2' }], rows: deal365(MINE) },
        { what: 'a save keeping a name no member holds, the deal unowned (the 33)', method: 'PUT', userId: REP, body: { id: 'x1', nextSteps: 'Call', salesRep: 'Ghost Rep' }, rows: ghost },
        { what: "a save naming one member's id and another's name (a stale window)", method: 'PUT', userId: REP, body: { id: 'x1', ownerId: 'usr_crm2_other', salesRep: 'Rae Crm2' }, rows: deal365(null, { settings: shown }) },
        { what: 'a bulk save naming herself on an unassigned deal the org hides (not found)', method: 'PUT', userId: REP, body: [{ id: 'x1', salesRep: 'Rae Crm2' }], rows: deal365(null) },
        // §0.365's review: the read rule in the write's own filter — the owner taken off between the check and the write.
        { what: "a save of the caller's own deal whose owner is taken off before its write, where the org hides unassigned deals", method: 'PUT', userId: REP, body: { id: 'x1', nextSteps: 'Call' }, rows: takenOff, afterWrite: 'its write holds the read rule, so it touches no row; the deal is read again and is not found to her' },
        { what: "a team note on the caller's own deal whose owner is taken off before its write, where the org hides unassigned deals", method: 'PUT', userId: REP, body: { id: 'x1', note: { op: 'add', text: 'Hello' } }, rows: takenOff, afterWrite: 'its write holds the read rule, so it touches no row; the deal is read again and is not found to her' },
        { what: "a contact taken off the caller's own deal whose owner is taken off before its write, where the org hides unassigned deals", method: 'PUT', userId: REP, body: { id: 'x1', people: { op: 'remove', contactId: 'c1' } }, rows: withPeople(takenOff), afterWrite: 'its write holds the read rule, so it touches no row; the deal is read again and is not found to her' },
        // §0.366 (Q1): a pick by id names the owner its window opened on — one the deal no longer has is a 409 `stale` with
        // who has it now, to a role that may give it; a rep's own gate (dgate) and the ownership refusal come first.
        { what: 'a pick of the owner the deal has now, from one it no longer has — no move, taken (§0.366)', method: 'PUT', userId: REP, body: { id: 'x1', ownerId: MINE, fromOwnerId: OTHERS }, rows: deal365(MINE) },
        { what: 'a pick handing the caller\'s deal on, from an owner it no longer has (§0.366)', method: 'PUT', userId: REP, body: { id: 'x1', ownerId: OTHERS, fromOwnerId: null }, rows: deal365(MINE) },
        { what: 'a pick from an owner the deal no longer has, the deal another\'s (§0.366)', method: 'PUT', userId: REP, body: { id: 'x1', ownerId: MINE, fromOwnerId: null }, rows: deal365(OTHERS) },
        { what: 'a pick handing the caller\'s deal on, from the owner it has (§0.366)', method: 'PUT', userId: REP, body: { id: 'x1', ownerId: OTHERS, fromOwnerId: MINE }, rows: deal365(MINE) },
        // §0.366 (Q2 "Check whole file"): the deals import asks every part with ?check=true before the first write — the
        // write's own answer, nothing written; a single body is no import's (400).
        { what: 'a check of a bulk save handing a deal on (§0.366)', method: 'PUT', userId: REP, qs: { check: 'true' }, body: [{ id: 'x1', salesRep: 'Olive Crm2' }], rows: deal365(MINE) },
        { what: 'a check of a bulk save that would be taken (§0.366)', method: 'PUT', userId: REP, qs: { check: 'true' }, body: [{ id: 'x1', nextSteps: 'Call' }], rows: deal365(MINE) },
        { what: 'a check of one deal, not a list (§0.366)', method: 'PUT', userId: REP, qs: { check: 'true' }, body: { id: 'x1', nextSteps: 'Call' }, rows: deal365(MINE) },
        { what: 'a check of a bulk create naming another member (§0.366)', method: 'POST', userId: REP, qs: { check: 'true' }, body: [{ id: 'x2', opportunityName: 'New', salesRep: 'Olive Crm2', pipelineId: 'default' }], rows: made365 },
        { what: 'a check of a bulk create of the caller\'s own (§0.366)', method: 'POST', userId: REP, qs: { check: 'true' }, body: [{ id: 'x2', opportunityName: 'New', pipelineId: 'default' }], rows: made365 },
        { what: 'a check of one create, not a list (§0.366)', method: 'POST', userId: REP, qs: { check: 'true' }, body: { id: 'x2', opportunityName: 'New', pipelineId: 'default' }, rows: made365 },
        // The write the check above asks, the same body: answered alike — the check is the write's answer, never its own.
        // Since §0.369 the bulk create is the single saves' rule (ownersDecided, create: true): a rep's row naming another
        // member is refused whole (dnew), where importerOwners took it (OPEN_ITEMS "Left by §0.365" (d)).
        { what: 'a bulk create naming another member — the write the check asks (§0.366)', method: 'POST', userId: REP, body: [{ id: 'x2', opportunityName: 'New', salesRep: 'Olive Crm2', pipelineId: 'default' }], rows: made365 },
        // §0.369 (PLAN step 31; Jeff, 18 Dec: "Pick on the import"): "Rows with no Sales Rep go to:" Unassigned — a null owner id
        // beside a blank Sales Rep — an Admin's or a Manager's; a member by id; a name for a deactivated member refused whole.
        { what: 'a bulk create with Unassigned for its blank Sales Rep (§0.369)', method: 'POST', userId: REP, body: [{ id: 'x2', opportunityName: 'New', ownerId: null, pipelineId: 'default' }], rows: made365 },
        { what: 'a check of a bulk create with Unassigned for its blank Sales Rep (§0.369)', method: 'POST', userId: REP, qs: { check: 'true' }, body: [{ id: 'x2', opportunityName: 'New', ownerId: null, pipelineId: 'default' }], rows: made365 },
        { what: 'a bulk create naming another member by id (§0.369)', method: 'POST', userId: REP, body: [{ id: 'x2', opportunityName: 'New', ownerId: OTHERS, pipelineId: 'default' }], rows: made365 },
        { what: 'a bulk create naming the caller by id (§0.369)', method: 'POST', userId: REP, body: [{ id: 'x2', opportunityName: 'New', ownerId: MINE, pipelineId: 'default' }], rows: made365 },
        { what: 'a check of a bulk create naming a deactivated member (§0.369)', method: 'POST', userId: REP, qs: { check: 'true' }, body: [{ id: 'x2', opportunityName: 'New', salesRep: 'Otto Crm2', pipelineId: 'default' }], rows: made365 },
    ],
    'saved-reports': [
        { what: "sending another member's report", method: 'POST', userId: REP, qs: { action: 'deliver', id: 'x1' }, rows: report('user_crm2_other') },
        { what: "sending the caller's own report (here: it has no schedule, a 400)", method: 'POST', userId: REP, qs: { action: 'deliver', id: 'x1' }, rows: report(REP) },
        { what: "sending the caller's own scheduled report (here: no mail service, a 400)", method: 'POST', userId: REP, qs: { action: 'deliver', id: 'x1' }, rows: scheduled(REP) },
        { what: 'the same, its owner an Admin on the roster: the whole org read', method: 'POST', userId: REP, qs: { action: 'deliver', id: 'x1' }, rows: scheduled(REP, {}, 'Admin') },
        { what: 'a schedule turned on for a template', method: 'PUT', userId: REP, body: { id: 'x1', delivery: { enabled: true, slack: true } }, rows: scheduled(REP, { templateId: 't3' }) },
        { what: 'a template made with a schedule', method: 'POST', userId: REP, qs: {}, body: { id: 'x2', config: { templateId: 't3' }, delivery: { enabled: true, slack: true } }, rows: { users } },
        { what: "a save of another member's report", method: 'PUT', userId: REP, body: { id: 'x1', name: 'Lost deals' }, rows: report('user_crm2_other') },
        { what: "a save of the caller's own report", method: 'PUT', userId: REP, body: { id: 'x1', name: 'Lost deals' }, rows: report(REP) },
        { what: "a delete of another member's report", method: 'DELETE', userId: REP, rows: report('user_crm2_other') },
        { what: "a delete of the caller's own report", method: 'DELETE', userId: REP, rows: report(REP) },
    ],
    'recommendation-log': [
        { what: 'a log row by a caller on no roster', method: 'POST', userId: GONE, body: { id: 'x1', repName: 'Rae Crm2', actionType: 'stale' }, rows: logged },
        { what: 'a log row by a member', method: 'POST', userId: REP, body: { id: 'x1', repName: 'Rae Crm2', actionType: 'stale' }, rows: { users, ...logged } },
    ],
    'mention-sms': [
        { what: "a text about another rep's deal", method: 'POST', userId: REP, body: { type: 'dealAssigned', recordId: 'x1' }, rows: deal(OTHERS) },
        { what: "a text about the caller's own deal (skipped, a 200)", method: 'POST', userId: REP, body: { type: 'dealAssigned', recordId: 'x1' }, rows: deal(MINE) },
        { what: "a text about another rep's task", method: 'POST', userId: REP, body: { type: 'taskAssigned', recordId: 'x1' }, rows: task(OTHERS) },
        { what: "a text about the caller's own task (skipped, a 200)", method: 'POST', userId: REP, body: { type: 'taskAssigned', recordId: 'x1' }, rows: task(MINE) },
    ],
    duplicates: [
        { what: 'the on-create look is for those who may read the CRM (a Technician, none)', method: 'GET', userId: REP, qs: { mode: 'create', entityType: 'account', name: 'Acme' }, rows: { users, accounts: [{ id: 'a1', orgId: 'org_a', name: 'Acme', ownerId: OTHERS }] } },
    ],
};
