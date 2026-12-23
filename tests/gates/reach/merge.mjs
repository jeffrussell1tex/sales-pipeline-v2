// The requests that reach the merge, account, API key, coaching note, dashboard and webhook statements no other request does
// (state §0.440) — asked by tests/row-matrix.test.mjs alone.
const o = { orgId: 'org_a' };
const acct = (id, name, accountTier, parentAccountId = null, more = {}) => ({ id, ...o, name, accountTier, parentAccountId, accountOwner: null, ownerId: null, mergeArchived: false, mergedIntoId: null, ...more });
const person = (id, firstName, more = {}) => ({ id, ...o, firstName, lastName: 'Lee', company: null, accountId: null, managers: [], directReports: [], mergeArchived: false, mergedIntoId: null, ...more });
// The rows of a table, by the ids where the statement names them: a merge reads its two records each by its own.
const byId = (rows) => (op) => {
    const q = op.sql(), at = new RegExp(`"${op.table}"\\."id" (?:= |in \\()([$\\d, ]+)`).exec(q.text), ids = at && at[1].match(/\d+/g).map((n) => q.params[n - 1]);
    return (rows[op.table] || []).filter((r) => !ids || ids.includes(r.id));
};
const lost = (re) => (op) => { if (re.test(op.sql().text)) throw Object.assign(new Error('division by zero'), { code: '22012' }); return []; };
const CLAIM = /^with w as /;   // merge.mjs writesItsRow

// A business unit merged into the site that stood under it, its name kept: the site takes its place under Acme, its deal goes
// up to Acme, and a deal and a contact that stood on the site by id are renamed.
const unit = acct('a_unit', 'Acme North', 'business_unit', 'a_top'), site = acct('a_site', 'North Plant', 'site', 'a_unit');
const named = (table, oldValue, ids, onSurvivor = []) => ({ table, column: table === 'contacts' ? 'company' : 'account', kind: 'name', ids, oldValue, newValue: 'Acme North', onSurvivor });
const moved = (table, column, ids, more) => ({ table, column, kind: 'id', ids, oldValue: 'a_unit', newValue: 'a_site', ...more });
const undoing = { method: 'POST', body: { reverse: true, mergeLogId: 'mrg_1' }, rows: byId({
    merge_log: [{ id: 'mrg_1', ...o, entityType: 'account', status: 'merged', survivorId: 'a_site', survivorName: 'Acme North', archivedId: 'a_unit', archivedName: 'Acme North', resolvedFields: { name: 'Acme North' }, survivorSnapshot: site, archivedSnapshot: unit, performedBy: 'Me', rewrites: [
        moved('tasks', 'accountId', ['t1']), moved('opportunities', 'accountId', ['d1']), moved('accounts', 'parentAccountId', ['a_site'], { tiers: { a_site: 'site' } }),
        { table: 'contacts', column: 'accountId', kind: 'idPair', ids: ['c1'], oldValue: 'a_unit', newValue: 'a_site', rows: [{ id: 'c1', old: { company: 'Acme North' } }] },
        named('opportunities', 'Acme North', ['d1']), named('opportunities', 'North Plant', ['d2'], ['d2']), named('contacts', 'North Plant', ['c2'], ['c2']),
        { table: 'opportunities', column: 'accountId', kind: 'lift', ids: ['d1'], rows: [{ id: 'd1', old: { accountId: 'a_unit', account: 'Acme North', site: null } }] }] }],
    accounts: [acct('a_top', 'Acme', 'account'), { ...unit, mergeArchived: true, mergedIntoId: 'a_site' }, { ...site, name: 'Acme North', parentAccountId: 'a_top' }],
    opportunities: [{ id: 'd1', ...o, accountId: 'a_top', account: 'Acme', site: 'Acme North' }, { id: 'd2', ...o, accountId: 'a_site', account: 'Acme North' }],
    contacts: [person('c1', 'Ann', { accountId: 'a_site', company: 'Acme North' }), person('c2', 'Bo', { accountId: 'a_site', company: 'Acme North' })], tasks: [{ id: 't1', ...o, accountId: 'a_site' }] }) };

// A kept record merged into a third since.
const chained = { merge_log: [{ id: 'mrg_1', ...o, entityType: 'contact', status: 'merged', survivorId: 'c1', survivorName: 'Ann Lee', archivedId: 'c2', archivedName: 'Anne Lee', rewrites: [], resolvedFields: {}, performedBy: 'Me' }],
    contacts: [person('c1', 'Ann', { mergeArchived: true, mergedIntoId: 'c3' }), person('c2', 'Anne', { mergeArchived: true, mergedIntoId: 'c1' }), person('c3', 'Annie')] };

export const REACH = {
    merge: [
        { what: 'a merge into a site: its deal, and the SPIFF claim on it, go up to the account above', method: 'POST', body: { entityType: 'account', survivorId: 'a_site', archivedId: 'a_dup' },
            rows: byId({ accounts: [acct('a_top', 'Acme', 'account'), acct('a_site', 'North Plant', 'site', 'a_top'), acct('a_dup', 'N. Plant', 'site', 'a_top')],
                opportunities: [{ id: 'd1', ...o, accountId: 'a_dup', account: 'N. Plant' }], spiff_claims: [{ id: 's1', ...o, account: 'N. Plant', opportunityId: 'd1' }] }) },
        { what: 'a merge of an account with one under it, changed meanwhile (409)', method: 'POST', body: { entityType: 'account', survivorId: 'a1', archivedId: 'a2' }, execute: lost(CLAIM),
            rows: byId({ accounts: [acct('a1', 'Acme', 'account'), acct('a2', 'Acme Co', 'account'), acct('a3', 'Acme West', 'business_unit', 'a2')] }) },
        { what: "a contact merge taking the other's Company, that account merged away since, and a colleague who reports to them", method: 'POST',
            body: { entityType: 'contact', survivorId: 'c1', archivedId: 'c2', resolvedFields: { accountId: 'a_old', company: 'Acme Co' } },
            rows: byId({ contacts: [person('c1', 'Ann'), person('c2', 'Anne', { accountId: 'a_old', company: 'Acme Co' }), person('c3', 'Bo', { managers: [{ id: 'c2', name: 'Anne Lee' }] })],
                accounts: [acct('a1', 'Acme', 'account'), acct('a_old', 'Acme Co', 'account', null, { mergeArchived: true, mergedIntoId: 'a1' })] }) },
        { what: "an account merge's Undo: its links, its deal moved up, its place and its name put back", ...undoing },
        { what: "an account merge's Undo, the records changed meanwhile (409)", ...undoing, execute: lost(CLAIM) },
        { what: 'an Undo of a merge whose kept record was merged into another since (409)', method: 'POST', body: { reverse: true, mergeLogId: 'mrg_1' }, rows: byId(chained) },
        { what: 'the past merges, one whose kept record was merged into another since', method: 'GET', qs: { entityType: 'contact' }, rows: byId(chained) },
    ],
    accounts: [
        { what: 'a rename: its deals and contacts take the name', method: 'PUT', body: { id: 'a1', name: 'Acme Energy' }, rows: (op) => (op.table === 'accounts' ? [acct('a1', op.kind === 'update' ? 'Acme Energy' : 'Acme', 'account')] : []) },
        { what: 'a move under another account: the one below it made a site, its deals moved up', method: 'PUT', body: { id: 'a1', parentAccountId: 'a_top' },
            rows: byId({ accounts: [acct('a1', 'Acme West', 'account'), acct('a_top', 'Acme', 'account'), acct('a2', 'West Plant', 'business_unit', 'a1')] }) },
        { what: 'a delete that lifts an account with one below it of a tier stored before the rule', method: 'DELETE', qs: { id: 'a1' },
            rows: byId({ accounts: [acct('a1', 'Acme', 'account'), acct('a2', 'Acme West', 'business_unit', 'a1'), acct('a3', 'West Plant', 'account', 'a2')] }) },
    ],
    'api-keys': [{ what: 'a key in use revoked', method: 'DELETE', qs: { id: 'k1' }, rows: { api_keys: [{ id: 'k1', ...o, name: 'Zapier', keyPrefix: 'spt_live_a1b2c3d', scopes: ['read'], revokedAt: null }] } }],
    'audit-stream': [{ what: 'a destination made', method: 'POST', qs: {}, body: { name: 'SIEM', url: 'https://logs.example.com/in', fmt: 'JSON' }, env: { SETTINGS_ENCRYPTION_KEY: 'gate-test-key' },
        rows: { audit_stream_destinations: [{ id: 'asd_1', ...o, name: 'SIEM', url: 'https://logs.example.com/in', fmt: 'JSON' }] } }],
    'coaching-notes': [{ what: 'a note to a member: the recipients read in the org', method: 'POST', qs: {}, body: { id: 'cn_3', text: 'Good call.', date: '2026-11-20', recipientIds: ['usr_other'] },
        rows: { users: [{ id: 'usr_me', ...o, clerkUserId: 'user_me', name: 'Me Rep', role: 'Manager', active: true }, { id: 'usr_other', ...o, name: 'Other Rep', role: 'User', active: true }], coaching_notes: [{ id: 'cn_3', ...o, authorId: 'usr_me', text: 'Good call.', date: '2026-11-20', recipientIds: ['usr_other'], teamId: null }] } }],
    'dashboard-configs': [{ what: "a member's own Home layout saved", method: 'PUT', body: { widgets: [{ id: 'quota' }] } }],
    // webhooks.mjs, by the save it posts for: the post's own ending recorded on the endpoint.
    leads: [{ what: 'a lead made in an org with an endpoint for it', method: 'POST', qs: {}, body: { id: 'n1', company: 'Acme' },
        rows: { users: [{ id: 'usr_me', ...o, clerkUserId: 'user_me', name: 'Me Rep', role: 'User', active: true }], leads: [{ id: 'n1', ...o, company: 'Acme', status: 'New', ownerId: 'usr_me', assignedTo: 'Me Rep' }],
            webhook_subscriptions: [{ id: 'wh_1', ...o, name: 'Zapier', targetUrl: 'https://hooks.example.com/held', eventTypes: ['lead.created'], secret: 'whsec_x', active: true, failures: 0 }] } }],
};
