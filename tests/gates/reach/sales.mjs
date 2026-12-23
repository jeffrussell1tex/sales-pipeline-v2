// The requests that reach the deal, quote, lead request, inbound email, recommendation log and AI explanation statements no
// other request does (state §0.440) — asked by tests/row-matrix.test.mjs alone, as tests/gates/requests-sales.mjs's are by both.
import { createHmac } from 'node:crypto';
import { encrypt } from '../../../netlify/functions/crypto.mjs';

const G = globalThis.__gates;
const o = { orgId: 'org_a' };
const REP = { userId: 'user_rae' };
const RAE = { id: 'usr_rae', ...o, clerkUserId: 'user_rae', name: 'Rae Rep', email: 'rae@a.example', role: 'User', active: true, profile: { timezone: 'America/Chicago' } };
const users = [RAE];
const DEAL = { id: 'opp1', ...o, opportunityName: 'Chiller', account: 'Acme', accountId: 'acc1', site: null, stage: 'Proposal', arr: '1000', pipelineId: 'default', ownerId: 'usr_rae', salesRep: 'Rae Rep',
    contactIds: ['c1'], stageHistory: [], closeDateHistory: [], comments: [], createdDate: '2026-11-02', stageChangedDate: '2026-12-01', forecastedCloseDate: '2027-01-15' };
const deals = { users, opportunities: [DEAL] };
const daysAgo = (n) => new Date(Date.now() - n * 86400000);
// Of a table's rows, those a statement names by id.
const named = (rows, op) => rows.filter((r) => op.sql().params.includes(r.id));
// Whether the request has made a statement of this kind yet: what stands before a write, and after it.
const since = (kind) => G.ops.some((x) => x.kind === kind);
// A batch whose claim finds its row moved since it was read: the claim's 1 / 0 aborts it.
const claimAborts = () => { throw Object.assign(new Error('division by zero'), { code: '22012' }); };

const QUOTE = { id: 'q1', ...o, opportunityId: 'opp1', quoteNumber: 'Q-2026-001', version: 1, name: 'Chiller v1', status: 'Approved', lineItems: [{ id: 'l1', name: 'Chiller', quantity: 1, listPrice: 1000, discountPct: 0 }],
    dealDiscount: '0.00', taxRate: null, taxExempt: false, approvalTier: null, approvalReason: null, approvalNote: null, billingContact: 'Ann Lee <ann@acme.example>', createdBy: 'Rae Rep', stamp: '2026-11-20 10:00:00' };
const quoted = (over = {}) => ({ ...deals, quotes: [{ ...QUOTE, ...over }] });

const CLAIM = { id: 'x1', ...o, leadId: 'l1', requesterId: 'usr_rae', status: 'pending', note: null };
const LEAD = { id: 'l1', ...o, firstName: 'Pat', lastName: 'Lee', ownerId: null, assignedTo: null };
const claims = { users, leads: [LEAD], lead_claim_requests: [CLAIM] };

// Claude's answer.
const KEY = 'sk-ant-reach-sales';
const said = JSON.stringify({ headline: 'Quiet for a week', signals: [{ text: 'No activity since the demo', sentiment: 'warning' }], recommendation: 'Call Ann about the quote' });
const claude = async () => new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: said }] }), { status: 200 });
const ANN = [{ id: 'c1', ...o, firstName: 'Ann', lastName: 'Lee', mergedIntoId: 'c2', mergeArchived: true }, { id: 'c2', ...o, firstName: 'Ann', lastName: 'Lee', title: 'Buyer', email: 'ann@acme.example', accountId: 'acc1', ownerId: 'usr_rae' }];

const BCC = { INBOUND_SHARED_SECRET: 'reach-shared', BCC_SECRET: 'reach-bcc', INBOUND_DOMAIN: 'in.a.example' };
const dropbox = `log-org_a-${createHmac('sha256', BCC.BCC_SECRET).update('org_a').digest('hex').slice(0, 16)}@${BCC.INBOUND_DOMAIN}`;

// A recommendation waiting to be judged, of each kind a job or Claude logs.
const logged = (actionType) => ({ id: `rl_${actionType}`, ...o, repName: 'Rae Rep', actionType, opportunityId: 'opp1', dealName: 'Chiller', outcome: 'pending', dismissedAt: daysAgo(4) });

export const REACH = {
    'ai-score': [
        { what: 'Claude explains a deal: its people, one merged into another, the answer kept on the deal and its next step logged', method: 'POST', ...REP, qs: {}, body: { opportunityId: 'opp1' }, env: { SETTINGS_ENCRYPTION_KEY: 'gate-test-key' }, fetch: claude,
            rows: (op) => (op.table === 'contacts' ? named(ANN, op) : { ...deals, settings: [{ ...o, extra: { aiScoringEnabled: true, anthropicApiKey: encrypt(KEY) } }],
                activities: [{ id: 'a1', ...o, opportunityId: 'opp1', type: 'Demo', date: '2026-12-10', contactIds: ['c1'] }] }[op.table] || []) },
    ],
    'train-deal-model': [
        { what: 'Train now, while the nightly pass wrote the model first: the one it wrote is read', method: 'POST', qs: {}, rows: ({ kind, table }) => (kind === 'update' && table === 'settings' ? [] : { ...deals, settings: [{ ...o, id: 'org_a', extra: { dealModel: { n: 3, trained: false } } }] }[table] || []) },
    ],
    'score-deals-batch': [
        { what: 'the nightly pass judges what was recommended: an alert of each kind, and a next step', method: 'GET', qs: {}, env: { JOBS_ENABLED: 'true' },
            rows: { ...deals, recommendation_log: ['stale', 'stuck', 'lapsed', 'velocity', 'scoreDrop', 'next_step'].map(logged) } },
    ],
    'lead-requests': [
        { what: 'a deny, the request approved meanwhile', method: 'PUT', ...REP, body: { id: 'x1', action: 'deny' },
            rows: ({ kind, table }) => (table === 'lead_claim_requests' ? (kind === 'update' ? [] : [{ ...CLAIM, status: since('update') ? 'approved' : 'pending' }]) : claims[table] || []) },
        { what: 'an approve, the requester deactivated meanwhile', method: 'PUT', ...REP, body: { id: 'x1', action: 'approve' }, execute: claimAborts,
            rows: ({ table }) => (table === 'users' ? [{ ...RAE, active: !since('execute') }] : claims[table] || []) },
    ],
    opportunities: [
        { what: 'a deal an older save left on a site, sent another site of the name its Site Name holds', method: 'PUT', ...REP, body: { id: 'opp1', accountId: 'site2' },
            rows: (op) => (op.table === 'accounts' ? named([{ id: 'site1', ...o, name: 'Acme - Dock', accountTier: 'site', parentAccountId: 'acc1' }, { id: 'site2', ...o, name: 'Acme - Plant', accountTier: 'site', parentAccountId: 'acc2' }], op)
                : { users, opportunities: [{ ...DEAL, accountId: 'site1', account: 'Acme - Dock', site: 'Acme - Plant' }] }[op.table] || []) },
        { what: 'deals imported onto an account', method: 'POST', ...REP, qs: {}, body: [{ id: 'opp1', opportunityName: 'Chiller', accountId: 'acc1', account: 'Acme' }], rows: { ...deals, accounts: [{ id: 'acc1', ...o, name: 'Acme' }] } },
    ],
    quotes: [
        { what: "a new version of the deal's quote", method: 'POST', ...REP, body: { id: 'q2', opportunityId: 'opp1', quoteNumber: 'Q-2026-001', version: 2, name: 'Chiller v2', lineItems: QUOTE.lineItems, taxRate: null, taxExempt: false }, rows: quoted() },
        { what: 'a new version named by the quote it copies: the highest of its number, as stored', method: 'POST', ...REP, body: { id: 'q2', opportunityId: 'opp1', versionOf: 'q1' }, rows: quoted() },
        { what: 'a line on a product of the price book, at its price', method: 'PUT', ...REP, body: { id: 'q1', lineItems: [{ id: 'l1', productId: 'p1', name: 'Pump', quantity: 1, listPrice: 50 }] },
            rows: { ...quoted({ status: 'Draft' }), products: [{ id: 'p1', ...o, name: 'Pump', listPrice: '50.00', unit: null, productType: null, customPrice: false }] } },
        { what: 'a submission sent again after its first landed', method: 'PUT', ...REP, body: { id: 'q1', status: 'Pending Approval', ifStamp: '2026-11-20 09:00:00' }, rows: { ...quoted({ status: 'Pending Approval' }), audit_log: [{ id: 'al1', ...o, userId: 'user_rae', entityType: 'quote', entityId: 'q1', action: 'quote.submitted' }] } },
        { what: "an accept: the quote's value to its deal", method: 'PUT', ...REP, body: { id: 'q1', status: 'Accepted' }, rows: quoted({ status: 'Sent to Customer' }) },
        { what: 'a save of a quote another save changed meanwhile', method: 'PUT', ...REP, body: { id: 'q1', notes: 'Two weeks' }, rows: quoted({ status: 'Draft' }), execute: claimAborts },
    ],
    'quote-email': [
        { what: 'a send the mail service does not take: the quote put back as it was', method: 'POST', ...REP, body: { quoteId: 'q1' }, rows: quoted() },
        { what: 'a send of a quote changed meanwhile: no email', method: 'POST', ...REP, body: { quoteId: 'q1' }, rows: quoted(), execute: claimAborts },
    ],
    'email-inbound': [
        { what: "a rep's email to a contact on one open deal", method: 'POST', qs: { secret: BCC.INBOUND_SHARED_SECRET }, env: BCC, body: { from: RAE.email, to: ['ann@acme.example', dropbox], subject: 'The quote', text: 'Attached.', message_id: '<m1@a.example>' },
            rows: { users, contacts: [ANN[1]], accounts: [{ id: 'acc1', ...o, name: 'Acme' }], opportunities: [{ ...DEAL, contactIds: ['c2'] }], activities: [{ id: 'a1', ...o }] } },
    ],
};

// The statements of the above that find their org by something else (OTHERWISE, tests/row-matrix.test.mjs).
export const OTHERWISE = [
    ['score-deals-batch', 'opportunities', 'select "org_id" from "opportunities"', "the nightly scoring job: which orgs have deals, nothing of theirs; each org then trained, scored and judged by its own id"],
];
