// Accounts, activities, contacts and tasks — the requests tests/gate-matrix.test.mjs asks beside the plain ones (state §0.288): the refusals
// the plain requests do not reach, each with the caller it lets through where there is one. rows: what each table answers (by its SQL name), or a function
// of the operation; env: process.env for that request alone.
const userId = 'user_crm1';
const users = [
    { id: 'usr_crm1', clerkUserId: userId, orgId: 'org_a', name: 'Me Rep', email: 'me@example.com', role: 'User', active: true },
];
const other = (row) => ({ ...row, ownerId: 'usr_other' });
const own = (row) => ({ ...row, ownerId: 'usr_crm1' });

const account = { id: 'x1', orgId: 'org_a', name: 'Acme', accountTier: 'account', parentAccountId: null, accountOwner: null, mergeArchived: false };
const activity = { id: 'x1', orgId: 'org_a', type: 'Call', date: '2026-11-20', subject: 'Intro call', contactIds: [], contactId: null, author: null };
const contact = { id: 'x1', orgId: 'org_a', firstName: 'Ann', lastName: 'Lee', company: null, accountId: null, assignedRep: null, managers: [], directReports: [], mergeArchived: false };
const task = { id: 'x1', orgId: 'org_a', title: 'Call Ann', dueDate: '2026-11-25', completed: false, assignedTo: null, contacts: [], contactId: null };

const requests = (table, row, change) => {
    const on = (r) => ({ users, [table]: [r] });
    return [
        { what: 'a rep saves only their own or an unassigned record: another rep\'s', method: 'PUT', body: { id: 'x1', ...change }, rows: on(other(row)), userId },
        { what: 'a rep saves only their own or an unassigned record: their own', method: 'PUT', body: { id: 'x1', ...change }, rows: on(own(row)), userId },
        { what: 'a rep deletes only their own or an unassigned record: another rep\'s', method: 'DELETE', qs: { id: 'x1' }, rows: on(other(row)), userId },
        { what: 'a rep deletes only their own or an unassigned record: their own (an account: an Admin alone)', method: 'DELETE', qs: { id: 'x1' }, rows: on(own(row)), userId },
        { what: 'the org-wide wipe is an Admin\'s alone', method: 'DELETE', qs: { clear: 'true' }, rows: on(own(row)), userId },
    ];
};

// The owner a save names (state §0.365): a deactivated member and two members of one name, after the caller (the fakes
// answer the first row as the caller).
const roster365 = [...users,
    { id: 'usr_dee', clerkUserId: 'user_dee', orgId: 'org_a', name: 'Dee Crm1', email: 'dee@example.com', role: 'User', active: false, profile: { status: 'Deactivated' } },
    { id: 'usr_twin1', clerkUserId: 'user_twin1', orgId: 'org_a', name: 'Twin Crm1', email: 't1@example.com', role: 'User', active: true },
    { id: 'usr_twin2', clerkUserId: 'user_twin2', orgId: 'org_a', name: 'Twin Crm1', email: 't2@example.com', role: 'User', active: true }];
const owners = (table, row, nameKey, create) => {
    const on = (r) => ({ users: roster365, [table]: [r] });
    return [
        { what: 'a save naming a name no member holds (§0.365)', method: 'PUT', body: { id: 'x1', [nameKey]: 'Nobody Crm1' }, rows: on(own(row)), userId },
        { what: 'a create naming a name no member holds', method: 'POST', body: { ...create, [nameKey]: 'Nobody Crm1' }, rows: { users: roster365 }, userId },
        { what: 'a save naming a deactivated member', method: 'PUT', body: { id: 'x1', [nameKey]: 'Dee Crm1' }, rows: on(own(row)), userId },
    ];
};
// A pick by id names the owner its window opened on (state §0.366, Q1 "Keep edits, name owner"): one the record no longer
// has is a 409 `stale` naming who has it now — to a role that may change it alone; a rep's refusal of another's record
// comes first, and names no one.
const picks = (table, row) => {
    const on = (r) => ({ users: roster365, [table]: [r] });
    return [
        { what: 'a pick of the owner the record has now, from one it no longer has — no move, taken (§0.366)', method: 'PUT', body: { id: 'x1', ownerId: 'usr_crm1', fromOwnerId: 'usr_twin1' }, rows: on(own(row)), userId },
        { what: 'a pick taking the owner off the caller\'s record, from an owner it no longer has (§0.366)', method: 'PUT', body: { id: 'x1', ownerId: null, fromOwnerId: 'usr_twin1' }, rows: on(own(row)), userId },
        { what: 'a pick from an owner the record no longer has, the record another\'s (§0.366)', method: 'PUT', body: { id: 'x1', ownerId: 'usr_crm1', fromOwnerId: null }, rows: on(other(row)), userId },
        { what: 'a pick taking the owner off the caller\'s record, from the owner it has (§0.366)', method: 'PUT', body: { id: 'x1', ownerId: null, fromOwnerId: 'usr_crm1' }, rows: on(own(row)), userId },
    ];
};

// The accounts and contacts imports (state §0.369, PLAN step 31): every new row's owner checked by ?check=owners before
// anything is made, by the single saves' rule — a name for a deactivated member refused whole; no gate (a rep may name any
// member who can own records, as on the rail); one record, not a list, is no check.
const imports = (table, nameKey, create) => [
    { what: "a check of a bulk create's owners naming a deactivated member (§0.369)", method: 'POST', qs: { check: 'owners' }, body: [{ ...create, [nameKey]: 'Dee Crm1' }], rows: { users: roster365 }, userId },
    { what: "a check of a bulk create's owners naming another member by id (§0.369)", method: 'POST', qs: { check: 'owners' }, body: [{ ...create, ownerId: 'usr_twin1' }], rows: { users: roster365 }, userId },
    { what: "a check of a bulk create's owners naming a name two members hold (§0.369)", method: 'POST', qs: { check: 'owners' }, body: [{ ...create, [nameKey]: 'Twin Crm1' }], rows: { users: roster365 }, userId },
    { what: 'a check of one record, not a list (§0.369)', method: 'POST', qs: { check: 'owners' }, body: create, rows: { users: roster365 }, userId },
    // The review of §0.369: a whole-file check asked of this import, which checks its owners alone — refused, nothing written.
    { what: 'a whole-file check of a bulk create, refused (the review of §0.369)', method: 'POST', qs: { check: 'true' }, body: [create], rows: { users: roster365 }, userId },
    { what: 'a bulk create naming a deactivated member — the write the check asks (§0.369)', method: 'POST', body: [{ ...create, [nameKey]: 'Dee Crm1' }], rows: { users: roster365 }, userId },
    // "Rows with no … go to: Unassigned" (Jeff, 18 Dec: "offer the same choice on contacts and accounts imports").
    { what: 'a bulk create with Unassigned for its blank owner (§0.369)', method: 'POST', body: [{ ...create, ownerId: null }], rows: { users: roster365 }, userId },
    { what: "a check of a bulk create's owners with Unassigned for its blank owner (§0.369)", method: 'POST', qs: { check: 'owners' }, body: [{ ...create, ownerId: null }], rows: { users: roster365 }, userId },
];
// Who logged an activity is the caller, by id (state §0.369): a create naming another member, or an edit naming any owner
// but the stored one, is a 400; a delete's Undo keeps the stored owner by id, any status.
const authored = (op) => ({ users: roster365, activities: op.kind === 'insert' ? [{ ...activity, id: 'n1', ownerId: 'usr_crm1', author: 'Me Rep' }] : [] }[op.table] || []);
const authors = [
    { what: 'a create naming another member as who logged it (§0.369)', method: 'POST', body: { id: 'n1', type: 'Call', date: '2026-11-20', subject: 'Intro', ownerId: 'usr_twin1' }, rows: authored, userId },
    { what: 'a create naming the caller by id (§0.369)', method: 'POST', body: { id: 'n1', type: 'Call', date: '2026-11-20', subject: 'Intro', ownerId: 'usr_crm1' }, rows: authored, userId },
    { what: 'an edit naming another owner than the stored one (§0.369)', method: 'PUT', body: { id: 'x1', ownerId: 'usr_twin1' }, rows: { users: roster365, activities: [own(activity)] }, userId },
    { what: "a delete's Undo of an activity whose author is deactivated (§0.369)", method: 'POST', body: { id: 'n1', type: 'Call', date: '2026-11-20', subject: 'Intro', restore: true, ownerId: 'usr_dee', author: 'Dee Crm1' }, rows: authored, userId },
];

// One account of a name (state §0.378; Q22 A): a create or a rename to a name another live account has is refused, nothing
// written; a name none has lands behind its lock and check (_links.mjs accountNameStill).
const named = (op, twins) => ({ users, accounts: op.kind === 'insert' ? [{ ...own(account), id: op.given?.id || 'x1' }] : twins }[op.table] || []);
const names = [
    { what: 'a rep\'s create naming a name no live account has (§0.378)', method: 'POST', body: { id: 'n1', name: 'New Co' }, rows: (op) => named(op, []), userId },
    { what: 'a rep\'s create naming a name another live account has (§0.378)', method: 'POST', body: { id: 'n1', name: 'New Co' }, rows: (op) => named(op, [{ ...account, id: 'acc_t', name: 'new co ' }]), userId },
    { what: 'a rep\'s rename of their own account to a name no live account has (§0.378)', method: 'PUT', body: { id: 'x1', name: 'Beta' }, rows: (op) => named(op, [own(account)]), userId },
];

// An import asks every row's name too (state §0.447): the row of a taken one refused by its row, the rest written behind the
// names' locks and check (_links.mjs accountNamesStill); a name taken as it wrote is judged again, once.
const imported = (twin) => (op) => ({ users, accounts: op.fields && 'rowId' in op.fields ? (twin ? [{ ...account, id: 'acc_t', name: 'New Co', ownerId: 'usr_other', rowId: 'n1' }] : []) : op.kind === 'insert' ? [].concat(op.given).map((r) => ({ id: r.id })) : [] }[op.table] || []);
const taken = (times) => (op) => { if (/^select 1 \/ \(case when \(select count\(\*\) from "accounts", jsonb/.test(op.sql().text) && globalThis.__gates.ops.filter((o) => o.kind === 'batch').length <= times) throw Object.assign(new Error('division by zero'), { code: '22012' }); return []; };
const twoRows = [{ id: 'n1', name: 'New Co' }, { id: 'n2', name: 'Beta' }];
const importNames = [
    { what: "an import one of whose rows has another rep's account's name (§0.447)", method: 'POST', body: twoRows, rows: imported(true), userId },
    { what: "a check of an import one of whose rows has another rep's account's name (§0.447)", method: 'POST', qs: { check: 'owners' }, body: twoRows, rows: imported(true), userId },
    { what: 'an import whose name was taken as it wrote, judged again (§0.447)', method: 'POST', body: twoRows, rows: imported(false), userId, execute: taken(1) },
    { what: 'an import whose name was taken as it wrote, twice (§0.447)', method: 'POST', body: twoRows, rows: imported(false), userId, execute: taken(2) },
];

// An account delete an open deal with no id lets go because a twin of its name stands (state §0.383): its batch holds the twin
// (tiesStill, the batch's first statement); a twin changed meanwhile aborts it, and the guard is asked again (tieRefusal).
const twinRows = { users, accounts: [account, { ...account, id: 'x2' }], opportunities: [{ id: 'o1', orgId: 'org_a', opportunityName: 'Acme renewal', account: 'Acme', accountId: null, stage: 'Proposal', contactIds: [], contacts: '' }] };
const twins = [
    { what: 'a delete an open deal lets go because a twin of its name stands holds the twin in its batch (§0.383)', method: 'DELETE', qs: { id: 'x1' }, rows: twinRows, userId },
    { what: 'a delete whose twin changed meanwhile is refused in words, nothing deleted (§0.383)', method: 'DELETE', qs: { id: 'x1' }, rows: twinRows, userId,
        execute: (op) => { if (/\bl\.id = /.test(op.sql().text)) throw Object.assign(new Error('division by zero'), { code: '22012' }); return []; } },
];

// A place judged on the org's accounts, asked again in the batch (state §0.395; _links.mjs placeStill): changed twice, a move, a
// create under a parent and an import are refused in words. And a contact a merge hands an open deal is kept.
const lost = (re) => (op) => { if (re.test(op.sql().text)) throw Object.assign(new Error('division by zero'), { code: '22012' }); return []; };
const places = [
    { what: 'a move whose accounts changed meanwhile (§0.395)', method: 'PUT', body: { id: 'x1', parentAccountId: 'x2' } },
    { what: 'a create under an account that changed meanwhile (§0.395)', method: 'POST', body: { id: 'n1', name: 'New Site', parentAccountId: 'x2' } },
    { what: 'an import under an account that changed meanwhile (§0.395)', method: 'POST', body: [{ id: 'n1', name: 'New Site', parentAccountId: 'x2' }] },
].map((r) => ({ ...r, rows: { users, accounts: [own(account), { ...own(account), id: 'x2', name: 'Shell' }] }, userId, execute: lost(/^with r as /) }));
const handed = [{ what: 'a delete of a contact a merge handed an open deal meanwhile (§0.395)', method: 'DELETE', qs: { id: 'x1' }, rows: (op) => ({ users, contacts: [own(contact)] }[op.table] || []), userId, execute: lost(/"contact_ids" @> /) }];

// A record merged away is never saved over (state §0.389): a stale tab's save refused 409 merged — nothing written — its
// import's Overwrite leaving it out; one whose survivor is hidden from a rep unnamed; one merged since the check refused by the
// write's own claim; and a delete's Undo puts one back merged away, the mark asked of this org's merge log in the insert.
const mergedAway = (table, row) => {
    const gone = { ...own(row), mergeArchived: true, mergedIntoId: 'x2' }, kept = { ...own(row), id: 'x2' };
    const by = (rows) => (op) => (op.table === 'users' ? users : op.table !== table ? [] : op.kind !== 'select' ? (op.kind === 'insert' ? [own(row)] : [])
        : rows.filter((r) => { const q = op.sql?.(); return !q || !/"id" (=|in) /.test(q.text) || q.params.includes(r.id); }));
    return [
        { what: "a stale tab's save of a record merged away (§0.389)", method: 'PUT', body: { id: 'x1', city: 'Dallas' }, rows: by([gone, kept]), userId },
        { what: "a stale tab's save of a record merged into another rep's (§0.389)", method: 'PUT', body: { id: 'x1', city: 'Dallas' }, rows: by([gone, { ...kept, ownerId: 'usr_other' }]), userId },
        { what: 'an Overwrite naming a record merged away (§0.389)', method: 'PUT', body: [{ id: 'x1', city: 'Dallas' }], rows: by([gone, kept]), userId },
        { what: "an Overwrite's row the write itself skipped, read again (§0.389)", method: 'PUT', body: [{ id: 'x1', city: 'Dallas' }], rows: (op) => (op.kind === 'insert' ? [] : by([own(row)])(op)), userId },
        { what: "a delete's Undo of a record merged away (§0.389)", method: 'POST', body: { ...gone, restore: true }, rows: by([kept]), userId },
    ];
};

export const REQUESTS = {
    // The accounts PUT asks the same step 5b (the review of §0.366): no screen sends an account's from today (the account
    // rail's Assign Rep is a label), but the endpoint answers it — a rep is never told who has another's account.
    accounts: [...requests('accounts', account, { city: 'Dallas' }), ...owners('accounts', account, 'accountOwner', { id: 'n1', name: 'New Co' }), ...picks('accounts', account),
        ...imports('accounts', 'accountOwner', { id: 'n1', name: 'New Co' }), ...names, ...importNames, ...twins, ...mergedAway('accounts', account), ...places],
    activities: [...requests('activities', activity, { notes: 'Left a message' }), ...authors],
    contacts: [...requests('contacts', contact, { city: 'Dallas' }), ...owners('contacts', contact, 'assignedRep', { id: 'n1', firstName: 'Bo', lastName: 'Chen' }), ...picks('contacts', contact),
        // Item 5 (OPEN_ITEMS 4.6 contacts-owner-before-check): the owner asked only after the ownership check.
        { what: "a rep naming a name two members hold on another rep's contact", method: 'PUT', body: { id: 'x1', assignedRep: 'Twin Crm1' }, rows: { users: roster365, contacts: [other(contact)] }, userId },
        // A new name on the deals they are on (state §0.391): the single save's, and an Overwrite's.
        ...[{ id: 'x1', lastName: 'Leigh' }, [{ id: 'x1', lastName: 'Leigh' }]].map((body) => ({ what: `${Array.isArray(body) ? 'an Overwrite' : 'a save'} that gives a contact another name (§0.391)`, method: 'PUT', body, userId,
            rows: (op) => ({ users, opportunities: [{ id: 'o1', contactIds: ['x1'], contacts: 'Ann Lee' }], contacts: [op.kind !== 'select' || globalThis.__gates.ops.some((o) => o.kind === 'insert' && o.table === 'contacts') ? { ...own(contact), lastName: 'Leigh' } : own(contact)] }[op.table] || []) })),
        ...imports('contacts', 'assignedRep', { id: 'n1', firstName: 'Bo', lastName: 'Chen' }), ...mergedAway('contacts', contact), ...handed],
    tasks: [...requests('tasks', task, { priority: 'High' }), ...owners('tasks', task, 'assignedTo', { id: 'n1', title: 'Call' }), ...picks('tasks', task),
        // Done for the first time (state §0.396): its claim and its write, one batch.
        { what: 'a task done for the first time (§0.396)', method: 'PUT', body: { id: 'x1', status: 'Completed', completed: true, completedDate: '2026-12-22' }, rows: { users, tasks: [own(task)] }, userId },
        // A delete's Undo: the owner it was stored with, by id, any status — never refused for being deactivated.
        { what: "a delete's Undo of a task whose owner is deactivated", method: 'POST', body: { id: 'n1', title: 'Call', restore: true, ownerId: 'usr_dee', assignedTo: 'Dee Crm1' },
            rows: (op) => ({ users: roster365, tasks: op.kind === 'insert' ? [{ ...task, id: 'n1', ownerId: 'usr_dee', assignedTo: 'Dee Crm1' }] : [] }[op.table] || []), userId }],
};
