// Members, settings, SPIFF claims, reports, products, documents and what they are linked by — the requests that reach the
// statements no request of the gate matrix does (state §0.440): asked by tests/row-matrix.test.mjs alone.
import { encrypt } from '../../../netlify/functions/crypto.mjs';
const G = globalThis.__gates;
const person = (id, firstName, email) => ({ id, firstName, lastName: 'Lee', primaryEmailAddressId: 'e1', emailAddresses: [{ id: 'e1', emailAddress: email, verification: { status: 'verified' } }] });
const inClerk = (...people) => (name, a) => (name === 'getUser' ? people.find((p) => p.id === a) : name === 'getOrganizationMembershipList' ? { data: people.map((p) => ({ publicUserData: { userId: p.id } })), totalCount: people.length } : { data: [], totalCount: 0 });

const member = (id, clerkUserId, more = {}) => ({ id, clerkUserId, orgId: 'org_a', name: 'Ann Lee', email: 'ann@itest.invalid', role: 'User', active: true, profile: { status: 'Active' }, ...more });
const invited = member('usr_inv', null, { active: false, profile: { status: 'Invited' } });
const org = (extra) => [{ id: 'org_a', orgId: 'org_a', extra }];
// A table read more than once: what each select of it finds in turn (the last, from then on); `wrote`: what its writes answer.
const inTurn = (table, finds, wrote = [], rest = {}) => (op) => (op.table !== table ? rest[op.table] || [] : op.kind !== 'select' ? wrote
    : finds[Math.min(G.ops.filter((o) => o.kind === 'select' && o.table === table).length, finds.length) - 1]);
const FIRST = { method: 'GET', userId: 'user_first', qs: { me: 'true' }, clerkCall: inClerk(person('user_first', 'Ann', 'ann@itest.invalid')) };
const ABORTED = Object.assign(new Error('division by zero'), { code: '22012' });   // a batch's own check, aborting it
const SPIFF = { id: 'spf_1', name: 'Q4 push', type: 'flat', amount: 500, active: true };
const HELD_CLAIM = { id: 'clm_1', orgId: 'org_a', spiffId: 'spf_1', opportunityId: 'opp_won', repId: 'usr_me', repName: 'Ann Lee', amount: 500, status: 'pending' };
// A restore asks first which of its rows are here, by their ids alone.
const idsAlone = (op) => op.kind === 'select' && Object.keys(op.fields || {}).join() === 'id';
const OLD = { id: 'a_old', name: 'Old', accountTier: 'account', mergeArchived: true, mergedIntoId: 'a_kept' };
const R2 = { R2_ENDPOINT: 'https://r2.test', R2_BUCKET: 'b', R2_ACCESS_KEY_ID: 'k', R2_SECRET_ACCESS_KEY: 's' };
const KEY = { SETTINGS_ENCRYPTION_KEY: 'reach-people' };

export const REACH = {
    users: [
        { what: "an invited member's first sign-in links their row", ...FIRST, rows: inTurn('users', [[], [invited]], [member('usr_inv', 'user_first')]) },
        { what: 'a first sign-in whose row was linked meanwhile reads the one it is', ...FIRST, rows: inTurn('users', [[], [invited], [member('usr_inv', 'user_first')]]) },
        { what: "a new workspace's maker signs in first: whether it has an Admin is read", ...FIRST, orgRole: 'org:admin',
            rows: inTurn('users', [[]], [member('usr_new', 'user_first', { role: 'Admin' })]) },
        { what: 'a member pins a report on their Home', method: 'PUT', userId: 'user_pins', qs: { me: 'true' }, body: { id: 'usr_me', pinnedReports: ['rep_1'] }, rows: { users: [member('usr_me', 'user_pins')], saved_reports: [{ id: 'rep_1' }] } },
        { what: 'a member removed, and taken off the team that lists them', method: 'DELETE', qs: { id: 'usr_other' }, rows: { users: [member('usr_other', 'user_other')], settings: org({ teams: [{ id: 't1', name: 'East', repIds: ['usr_other', 'usr_me'] }] }) } },
    ],
    'users-sync': [
        { what: 'a sync with a member new here and one whose address changed in Clerk', method: 'POST', qs: {}, clerkCall: inClerk(person('user_new', 'Bo', 'bo@itest.invalid'), person('user_other', 'Ann', 'ann.new@itest.invalid')),
            rows: { users: [member('usr_other', 'user_other')] } },
    ],
    settings: [
        { what: 'a licence level nobody holds dropped: asked again in the save (state §0.446)', method: 'PUT', body: { dispatchLicenses: ['Apprentice'] }, rows: { settings: org({ dispatchLicenses: ['Apprentice', 'Lead'] }) } },
        { what: 'approval tiers that name a person', method: 'PUT', body: { approvalRouting: 'person', approvalTiers: [{ id: 't1', label: 'Any', maxDiscount: 1, approverUserId: 'usr_boss' }] }, rows: { settings: org({}), users: [member('usr_boss', 'user_boss', { role: 'Manager' })] } },
        { what: 'a team renamed, its members with it, another save of the teams landing first', method: 'PUT', body: { teams: [{ id: 't1', name: 'West' }], ifRevs: { teams: 'r1' } },
            rows: inTurn('settings', ['r1', 'r2'].map((teams) => org({ teams: [{ id: 't1', name: 'East' }], revs: { teams } }))) },
        { what: "a quote template the workspace has not: its maker is the caller, read by their own id", method: 'PUT', body: { quoteTemplates: [{ id: 'tpl_1', name: 'Starter', productIds: ['p1'], lineTerms: { p1: { quantity: 2, discountPct: 5 } } }] },
            rows: { settings: org({}), users: [member('usr_me', 'user_me')], products: [{ id: 'p1' }] } },
    ],
    'integration-requests': [
        { what: 'an app asked for in a workspace with no settings row, another Admin asking first', method: 'POST', body: { appId: 'gmail' },
            rows: inTurn('settings', [[], org({ integrationRequests: { gmail: { requestedAt: '2026-11-02T12:00:00Z', byName: 'Bo' } } })], [], { users: [member('usr_me', 'user_me')] }) },
    ],
    'spiff-claims': [
        { what: "a deal's SPIFF another claim holds already", method: 'POST', body: { id: 'clm_2', spiffId: 'spf_1', opportunityId: 'opp_won', repId: 'usr_me' },
            rows: (op) => { if (op.table === 'spiff_claims' && op.kind === 'insert') throw ABORTED; return { users: [member('usr_me', 'user_me')], settings: [{ ...org({ spiffs: [SPIFF] })[0], spiffs: [SPIFF] }], opportunities: [{ id: 'opp_won', orgId: 'org_a', stage: 'Closed Won', arr: '1000', ownerId: 'usr_me' }], spiff_claims: op.fields ? [] : [HELD_CLAIM] }[op.table] || []; } },
    ],
    'saved-reports': [
        { what: 'a report saved with a schedule to a member', method: 'POST', body: { id: 'rep_1', name: 'Wins', delivery: { enabled: true, cadence: 'weekly', emailTo: ['usr_me'] } }, rows: { users: [member('usr_me', 'user_me')], saved_reports: [{ id: 'rep_1', orgId: 'org_a', name: 'Wins', ownerId: 'user_me', config: {} }] } },
    ],
    'report-prompt': [
        { what: "a report by prompt on the org's own key: its members' names read", method: 'POST', body: { prompt: 'won deals this year' }, env: KEY,
            rows: () => org({ aiReportPromptsEnabled: true, aiSettings: { availableTo: 'All roles' }, anthropicApiKey: encrypt('sk-ant-reach-0123456789') }) },
    ],
    products: [{ what: 'a product made', method: 'POST', body: { id: 'prd_1', name: 'Widget', listPrice: '10.00' }, rows: { products: [{ id: 'prd_1', orgId: 'org_a', name: 'Widget', listPrice: '10.00' }] } }],
    'export-dsr': [{ what: 'an access request made', method: 'POST', body: { id: 'dsr_1', type: 'access', subject: 'Ann Lee' }, rows: { dsr_queue: [{ id: 'dsr_1', orgId: 'org_a', type: 'access', subject: 'Ann Lee' }] } }],
    documents: [{ what: "a new document's upload url", method: 'POST', qs: { action: 'upload-url' }, body: { documentId: 'doc_new', filename: 'a.pdf', sizeKb: 5 }, env: R2, rows: {} }],
    contacts: [{ what: "an import's Overwrite that names an owner", method: 'PUT', body: [{ id: 'c1', assignedRep: 'Ann Lee' }], rows: { users: [member('usr_me', 'user_me')], contacts: [{ id: 'c1', orgId: 'org_a', firstName: 'Bo', ownerId: 'usr_me', assignedRep: 'Ann' }] } }],
    backup: [
        { what: 'a restore of an activity with a contact and a unit held by a technician, neither of this org', method: 'PATCH', qs: {},
            body: { orgId: 'org_a', entities: { activities: [{ id: 'a9', type: 'Call', date: '2026-11-02', contactIds: ['c_gone'] }], dispatch: { equipment: [{ id: 'eq9', name: 'Lift', status: 'checked_out', checkedOutToId: 'dt_gone' }] } } },
            rows: (op) => (idsAlone(op) ? [] : { settings: org({}), activities: [{ id: 'a9', strays: 1, n: 0 }], dispatch_equipment: [{ id: 'eq9' }] }[op.table] || []) },
        { what: 'a restore of a deal and a business unit of an account merged into another since', method: 'PATCH', qs: {},
            body: { orgId: 'org_a', entities: { accounts: [{ id: 'a_kid', name: 'Kid', accountTier: 'business_unit', parentAccountId: 'a_old' }], opportunities: [{ id: 'd9', opportunityName: 'D', stage: 'Discovery', account: 'Old', accountId: 'a_old' }] } },
            rows: (op) => (op.table === 'accounts' ? (op.kind !== 'select' ? [{ id: 'a_kid' }] : idsAlone(op) ? [OLD] : [OLD, { id: 'a_kept', name: 'Kept', accountTier: 'account' }, { id: 'a_kid', name: 'Kid', accountTier: 'business_unit', parentAccountId: 'a_old' }])
                : op.table === 'opportunities' && !idsAlone(op) ? [{ id: 'd9', account: 'Old', accountId: 'a_old' }] : op.table === 'settings' ? org({}) : []) },
    ],
};
