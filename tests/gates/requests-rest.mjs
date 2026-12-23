// Documents, calendars, AI, inbound email and the two public tokens — the requests tests/gate-matrix.test.mjs asks beside the plain ones (state §0.288): the refusals
// the plain requests do not reach, each with the caller it lets through where there is one. rows: what each table answers (by its SQL name), or a function
// of the operation; env: process.env for that request alone.
import { createHmac } from 'node:crypto';
import { signState, NONCE_COOKIE } from '../../netlify/functions/_oauthState.mjs';
import { signTrigger } from '../../netlify/functions/_jobTrigger.mjs';

const member = (userId, id, name) => ({ id, clerkUserId: userId, orgId: 'org_a', name, email: id + '@example.test', role: 'User', active: true });

// ── documents ────────────────────────────────────────────────────────────────
// A document's owner is a Clerk id; a Specific document lists app ids.
const doc = (over = {}) => ({ id: 'x1', orgId: 'org_a', name: 'Proposal', ext: 'pdf', category: 'Note', sizeKb: 10, ownerId: 'user_other', ownerName: 'Other Rep',
    visibilityKind: 'team', visibilityUserIds: [], version: 1, storageKey: 'org_a/x1/v1/proposal.pdf', contentType: 'application/pdf', ...over });
const PRIVATE_THEIRS = { documents: [doc({ visibilityKind: 'private' })] };
const PRIVATE_MINE   = { documents: [doc({ visibilityKind: 'private', ownerId: 'user_me', ownerName: 'Me Rep' })] };
const TEAM_THEIRS    = { documents: [doc()] };
const VERSION = { id: 'dvr_1', orgId: 'org_a', documentId: 'x1', v: 1, storageKey: 'org_a/x1/v1/proposal.pdf', sizeKb: 10, contentType: 'application/pdf' };
const SPECIFIC = (...ids) => ({ documents: [doc({ visibilityKind: 'specific', visibilityUserIds: ids })], users: [member('user_doc_rep', 'usr_doc_rep', 'Doc Rep')] });
const R2 = { R2_ENDPOINT: 'https://r2.example.test', R2_BUCKET: 'bucket', R2_ACCESS_KEY_ID: 'test', R2_SECRET_ACCESS_KEY: 'test' };
const LINK = { id: 'dlk_1', orgId: 'org_a', documentId: 'x1', recordType: 'opportunity', recordId: 'opp_1' };

const documents = [
    { what: "download: another's private document - everyone refused, an Admin too", method: 'GET', qs: { action: 'download', id: 'x1' }, rows: PRIVATE_THEIRS },
    { what: 'download: your own private document passes', method: 'GET', qs: { action: 'download', id: 'x1' }, rows: PRIVATE_MINE, env: R2 },
    { what: "download: another's document shared with other people only", method: 'GET', qs: { action: 'download', id: 'x1' }, rows: SPECIFIC('usr_other'), userId: 'user_doc_rep' },
    { what: "download: another's document shared with you passes", method: 'GET', qs: { action: 'download', id: 'x1' }, rows: SPECIFIC('usr_other', 'usr_doc_rep'), userId: 'user_doc_rep', env: R2 },
    { what: 'download: a team document passes', method: 'GET', qs: { action: 'download', id: 'x1' }, rows: TEAM_THEIRS, env: R2 },
    { what: "versions: another's private document", method: 'GET', qs: { action: 'versions', id: 'x1' }, rows: PRIVATE_THEIRS },
    { what: 'versions: your own private document passes', method: 'GET', qs: { action: 'versions', id: 'x1' }, rows: { ...PRIVATE_MINE, document_versions: [VERSION] } },

    { what: "a new version's upload url: another's private document", method: 'POST', qs: { action: 'upload-url' }, body: { documentId: 'x1', filename: 'a.pdf', kind: 'version' }, rows: PRIVATE_THEIRS },
    { what: "a new version's upload url: your own private document passes", method: 'POST', qs: { action: 'upload-url' }, body: { documentId: 'x1', filename: 'a.pdf', kind: 'version' }, rows: PRIVATE_MINE, env: R2 },
    { what: "new version: another's private document", method: 'POST', qs: { action: 'new-version' }, body: { id: 'x1', storageKey: 'org_a/x1/v2/a.pdf', sizeKb: 5 }, rows: PRIVATE_THEIRS },
    { what: 'new version: your own private document passes', method: 'POST', qs: { action: 'new-version' }, body: { id: 'x1', storageKey: 'org_a/x1/v2/a.pdf', sizeKb: 5 }, rows: PRIVATE_MINE },
    { what: "restore a version: another's private document", method: 'POST', qs: { action: 'restore-version' }, body: { id: 'x1', v: 1 }, rows: { ...PRIVATE_THEIRS, document_versions: [VERSION] } },
    { what: 'restore a version: your own private document passes', method: 'POST', qs: { action: 'restore-version' }, body: { id: 'x1', v: 1 }, rows: { ...PRIVATE_MINE, document_versions: [VERSION] } },
    { what: "link: another's private document", method: 'POST', qs: { action: 'link' }, body: { id: 'x1', links: [] }, rows: PRIVATE_THEIRS },
    { what: 'link: your own private document passes', method: 'POST', qs: { action: 'link' }, body: { id: 'x1', links: [] }, rows: PRIVATE_MINE },
    // A record the caller cannot see answers 404, as one that is not there does.
    { what: "link your own document to another rep's deal - a rep's is 404, Admin and Manager pass", method: 'POST', qs: { action: 'link' }, body: { id: 'x1', links: [{ type: 'opportunity', recordId: 'opp_1' }] }, rows: { ...PRIVATE_MINE, opportunities: [{ id: 'opp_1', orgId: 'org_a', opportunityName: 'Deal', ownerId: 'usr_other', salesRep: 'Other Rep' }] } },
    { what: "link your own document to another rep's account - a rep's is 404, Admin and Manager pass", method: 'POST', qs: { action: 'link' }, body: { id: 'x1', links: [{ type: 'account', recordId: 'acc_1' }] }, rows: { ...PRIVATE_MINE, accounts: [{ id: 'acc_1', orgId: 'org_a', name: 'Acme', ownerId: 'usr_other' }] } },
    { what: "a new document linked to another rep's deal - a rep's is 404, Admin and Manager pass", method: 'POST', body: { id: 'x2', name: 'Proposal', storageKey: 'org_a/x2/v1/proposal.pdf', links: [{ type: 'opportunity', recordId: 'opp_1' }] }, rows: (op) => ({ documents: op.kind === 'insert' ? [doc({ id: 'x2', ownerId: 'user_me' })] : [], opportunities: [{ id: 'opp_1', orgId: 'org_a', opportunityName: 'Deal', ownerId: 'usr_other', salesRep: 'Other Rep' }] }[op.table] || []) },
    { what: "edit: another's private document", method: 'PUT', body: { id: 'x1', name: 'Renamed' }, rows: PRIVATE_THEIRS },
    { what: "edit: another's team document passes (its name is any writer's)", method: 'PUT', body: { id: 'x1', name: 'Renamed' }, rows: TEAM_THEIRS },
    { what: "who sees it: another's team document - an Admin alone", method: 'PUT', body: { id: 'x1', visibility: 'private' }, rows: TEAM_THEIRS },
    { what: "who sees it, by its list alone: another's document shared with you - an Admin alone", method: 'PUT', body: { id: 'x1', visibilityUserIds: ['usr_doc_rep'] }, rows: SPECIFIC('usr_doc_rep'), userId: 'user_doc_rep' },
    { what: 'who sees it: your own document passes', method: 'PUT', body: { id: 'x1', visibility: 'private' }, rows: PRIVATE_MINE },
    { what: "unlink: another's private document", method: 'DELETE', qs: { action: 'link', linkId: 'dlk_1' }, rows: { ...PRIVATE_THEIRS, document_links: [LINK] } },
    { what: 'unlink: your own private document passes', method: 'DELETE', qs: { action: 'link', linkId: 'dlk_1' }, rows: { ...PRIVATE_MINE, document_links: [LINK] } },
    { what: "delete: another's private document - everyone, an Admin too", method: 'DELETE', qs: { id: 'x1' }, rows: PRIVATE_THEIRS },
    { what: "delete: another's team document - an Admin alone", method: 'DELETE', qs: { id: 'x1' }, rows: TEAM_THEIRS },
    { what: 'delete: your own document passes', method: 'DELETE', qs: { id: 'x1' }, rows: PRIVATE_MINE },
];

// ── calendars ────────────────────────────────────────────────────────────────
const calendarConnections = [
    { what: "disconnect another member's own calendar", method: 'DELETE', qs: { id: 'x1', scope: 'user' }, rows: { user_calendar_connections: [{ id: 'x1', userId: 'user_other', orgId: 'org_a', provider: 'google' }] } },
    { what: 'disconnect your own calendar passes', method: 'DELETE', qs: { id: 'x1', scope: 'user' }, rows: { user_calendar_connections: [{ id: 'x1', userId: 'user_me', orgId: 'org_a', provider: 'google' }] } },
    { what: 'disconnect the company calendar - an Admin alone', method: 'DELETE', qs: { id: 'x1', scope: 'org' }, rows: { org_calendar_connections: [{ id: 'x1', orgId: 'org_a', provider: 'google' }] } },
];
const KEY = { SETTINGS_ENCRYPTION_KEY: 'gate-test-key' };
const GOOGLE = { ...KEY, GOOGLE_CLIENT_ID: 'test', GOOGLE_CLIENT_SECRET: 'test' };
const calendarOauthStart = [
    { what: 'connect a company calendar - an Admin alone', method: 'POST', body: { provider: 'google', scope: 'org' }, env: GOOGLE },
    { what: 'connect your own calendar passes', method: 'POST', body: { provider: 'google', scope: 'user' }, env: GOOGLE },
    { what: 'connect your own calendar on a site with no Google sign-in', method: 'POST', body: { provider: 'google', scope: 'user' }, env: KEY },
];
// The callback answers a 302 whatever it decides: the reason is in its Location (bad_state, not_admin, server_error),
// so a status alone shows none of these - the test must read headers.Location. server_error is the passing one here:
// the state was taken and the exchange then met the faked fetch.
const state = (over = {}, opts = {}) => signState({ userId: 'user_me', orgId: 'org_a', userRole: 'Admin', provider: 'google', scope: 'org', from: 'company', ...over },
    { secret: KEY.SETTINGS_ENCRYPTION_KEY, nonce: 'nonce_1', ...opts }).state;
const back = (what, st, cookie = 'nonce_1', env = GOOGLE) => ({ what, method: 'GET', qs: () => ({ code: 'c', state: st() }), headers: { cookie: NONCE_COOKIE + '=' + cookie }, env });
const calendarOauthCallback = [
    back('a state signed here, in this browser, passes (server_error: the exchange is faked)', () => state()),
    ...['Manager', 'User', 'Dispatcher', 'Technician', 'ReadOnly', 'Nonsense'].map((userRole) => back(`a company calendar by a state signed for ${userRole} (not_admin)`, () => state({ userRole }))),
    back('your own calendar by a state signed for a rep passes (server_error)', () => state({ userRole: 'User', scope: 'user' })),
    back("a state signed with another key (bad_state)", () => state({}, { secret: 'another-key' })),
    back('a state started in another browser (bad_state)', () => state(), 'nonce_2'),
    back('a state past its ten minutes (bad_state)', () => state({}, { now: Date.now() - 11 * 60 * 1000 })),
    back('no signing key on the site (bad_state)', () => state(), 'nonce_1', {}),
];

// ── AI ───────────────────────────────────────────────────────────────────────
// The passing requests stop at "no Anthropic key" (503): nothing is asked of Claude.
const deal = (ownerId) => ({ id: 'opp_1', orgId: 'org_a', opportunityName: 'Deal', ownerId, salesRep: 'Rep', stage: 'Proposal' });
const ai = (availableTo, ownerId) => ({ opportunities: [deal(ownerId)], settings: [{ orgId: 'org_a', extra: { aiScoringEnabled: true, aiSettings: { availableTo } } }], users: [member('user_ai_rep', 'usr_ai_rep', 'Ai Rep')] });
const explain = (what, rows) => ({ what, method: 'POST', body: { opportunityId: 'opp_1' }, rows, userId: 'user_ai_rep' });
const aiScore = [
    explain("another rep's deal - the rep refused, Admin and Manager pass", ai('All roles', 'usr_other')),
    explain('your own deal passes, open to All roles', ai('All roles', 'usr_ai_rep')),
    explain('AI open to Admins and Managers: the rep refused on their own deal', ai('Admin + Manager only', 'usr_ai_rep')),
    explain('AI open to Admins: a Manager refused too', ai('Admin only', 'usr_ai_rep')),
    explain('a stored choice the list does not hold reads as Admins only', ai('Everyone', 'usr_ai_rep')),
    // §0.365 (OPEN_ITEMS "Left by §0.298" (e)): the read rule — an unassigned deal the org hides from its reps is not found.
    explain('an unassigned deal the org hides from reps', ai('All roles', null)),
    explain('an unassigned deal the org shows to reps', (() => { const r = ai('All roles', null); r.settings[0].extra.unassignedDealsVisibleToReps = true; return r; })()),
];

// ── email-inbound ────────────────────────────────────────────────────────────
const HOOK = 'whsec_' + Buffer.from('gate-test-hook').toString('base64');
const mail = JSON.stringify({ type: 'email.received', data: { from: 'someone@example.test', to: ['nobody@example.test'], subject: 'Hello' } });
const svix = (body, { secret = HOOK, ts = Math.floor(Date.now() / 1000) } = {}) => ({ 'svix-id': 'msg_1', 'svix-timestamp': String(ts),
    'svix-signature': 'v1,' + createHmac('sha256', Buffer.from(secret.replace(/^whsec_/, ''), 'base64')).update(`msg_1.${ts}.${body}`).digest('base64') });
const INBOUND = { RESEND_INBOUND_SECRET: HOOK, BCC_SECRET: 'gate-test-bcc', INBOUND_DOMAIN: 'in.example.test' };
const SHARED = { INBOUND_SHARED_SECRET: 'gate-test-shared', BCC_SECRET: 'gate-test-bcc' };
const hook = (what, headers, env = INBOUND, qs = {}) => ({ what, method: 'POST', qs, body: mail, headers, env });
const sigOf = (text) => createHmac('sha256', INBOUND.BCC_SECRET).update(text).digest('hex').slice(0, 16);
const USR = 'usr_00000000-0000-4000-8000-000000000001';
const inbox = (active) => [{ ...member('user_me', USR, 'Me Rep'), email: 'rep@example.test', active }];
const logged = (what, to, users) => { const body = JSON.stringify({ type: 'email.received', data: { from: 'rep@example.test', to: [to], subject: 'Hello' } }); return { what, method: 'POST', qs: {}, body, headers: () => svix(body), env: INBOUND, rows: { users, contacts: [] } }; };
const emailInbound = [
    hook('a webhook signed by its secret passes', () => svix(mail)),
    hook('a webhook signed by another secret', () => svix(mail, { secret: 'whsec_' + Buffer.from('other').toString('base64') })),
    hook('a signature over another body', () => svix(mail + ' ')),
    hook('a signed webhook older than five minutes', () => svix(mail, { ts: Math.floor(Date.now() / 1000) - 600 })),
    hook('a site with no webhook secret refuses every signature', () => svix(mail), { BCC_SECRET: 'gate-test-bcc' }),
    hook('the shared secret in the query passes', {}, SHARED, { secret: 'gate-test-shared' }),
    hook('the wrong shared secret', {}, SHARED, { secret: 'guess' }),
    hook('no shared secret set: a query without one is no match', {}, { BCC_SECRET: 'gate-test-bcc' }),
    hook('a signed webhook while no dropbox secret is set (503)', () => svix(mail), { RESEND_INBOUND_SECRET: HOOK }),
    // The address is the second authority. Each answers 200 so the provider does not retry; the body says which:
    // 'no valid dropbox recipient' (refused) or 'no contact matched participants' (taken; no contact to log it on).
    logged('a personal address with its own signature is taken', `me-${USR}-${sigOf('user:' + USR)}@in.example.test`, inbox(true)),
    logged("a personal address signed as an org's is not", `me-${USR}-${sigOf(USR)}@in.example.test`, inbox(true)),
    logged("a deactivated member's personal address is not", `me-${USR}-${sigOf('user:' + USR)}@in.example.test`, inbox(false)),
    logged("an org's address with its own signature is taken", `log-org_a-${sigOf('org_a')}@in.example.test`, []),
    logged("an org's address with another org's signature is not", `log-org_a-${sigOf('org_b')}@in.example.test`, []),
];

// ── the two public tokens (a refusal is a 404, the same page or body either way) ─────────────────────
const T = (n) => 'gatetesttoken00000000000' + n;   // a token each: the rate limit counts by token
const form = (token, over = {}) => ({ orgId: 'org_a', companyName: 'Acme', extra: { webToLead: { enabled: true, token, ...over } } });
const json = { 'content-type': 'application/json' };
const bot = { firstName: 'A', lastName: 'B', email: 'a@example.test', website: 'http://bot.example.test' };   // the honeypot: thanked, nothing stored
const leadIntake = [
    { what: 'the form opens by its token', method: 'GET', qs: { t: T(1) }, rows: { settings: [form(T(1))] } },
    { what: 'a token no org holds', method: 'GET', qs: { t: T(2) }, rows: { settings: [] } },
    { what: 'a token two orgs hold answers for neither', method: 'GET', qs: { t: T(3) }, rows: { settings: [form(T(3)), { ...form(T(3)), orgId: 'org_b' }] } },
    { what: 'a form turned off', method: 'GET', qs: { t: T(4) }, rows: { settings: [form(T(4), { enabled: false })] } },
    { what: 'a row holding another token', method: 'GET', qs: { t: T(5) }, rows: { settings: [form(T(6))] } },
    { what: 'what is not a token', method: 'GET', qs: { t: 'short' }, rows: { settings: [form('short')] } },
    { what: 'a submission by its token passes (the honeypot: thanked, not stored)', method: 'POST', qs: { t: T(7) }, headers: json, body: bot, rows: { settings: [form(T(7))] } },
    { what: 'a submission to a form turned off', method: 'POST', qs: { t: T(8) }, headers: json, body: bot, rows: { settings: [form(T(8), { enabled: false })] } },
    { what: 'a submission stored (§0.430)', method: 'POST', qs: { t: T(9) }, headers: json, body: { ...bot, website: '' }, rows: { settings: [form(T(9))] } },
    { what: "past the org's limit, a press whose lead is here (§0.430)", method: 'POST', qs: { t: T(10) }, headers: json, body: { ...bot, website: '', formKey: '0'.repeat(8) + '-0000-4000-8000-' + '0'.repeat(12) }, rows: { settings: [form(T(10))], leads: [{ id: 'lead_web_1', n: 30 }] } },
];
const VISIT = { id: 'job_1', orgId: 'org_a', title: 'Service visit', jobNumber: 'JOB-1', status: 'scheduled', customerId: 'cus_1', publicToken: T(1) };
const DISPATCH_ON = { settings: [{ orgId: 'org_a', extra: { dispatchEnabled: true } }] };
const dispatchStatus = [
    { what: 'the page opens by its token', method: 'GET', qs: { t: T(1) }, rows: { dispatch_jobs: [VISIT], ...DISPATCH_ON } },
    { what: 'the page of an org with Dispatch off (§0.439)', method: 'GET', qs: { t: T(1) }, rows: { dispatch_jobs: [VISIT], settings: [{ orgId: 'org_a', extra: {} }] } },
    { what: 'a token no job holds', method: 'GET', qs: { t: T(2) }, rows: { dispatch_jobs: [] } },
    { what: 'what is not a token', method: 'GET', qs: { t: 'short' }, rows: { dispatch_jobs: [VISIT] } },
    { what: 'a visit finished more than two weeks ago', method: 'GET', qs: { t: T(1) }, rows: { dispatch_jobs: [{ ...VISIT, status: 'completed', actualEnd: '2020-01-01T12:00:00Z' }], ...DISPATCH_ON } },
    { what: 'a visit finished yesterday still opens', method: 'GET', qs: { t: T(1) }, rows: { dispatch_jobs: [{ ...VISIT, status: 'completed', actualEnd: new Date(Date.now() - 86400000).toISOString() }], ...DISPATCH_ON } },
];

// ai-models: the plain GET already shows its one role gate (an Admin alone); its other 401/403 is Anthropic's answer
// read, no refusal of a caller.
const prompt = (what, availableTo) => ({ what, method: 'POST', body: { prompt: 'won deals this year' }, rows: { settings: [{ orgId: 'org_a', extra: { aiReportPromptsEnabled: true, aiSettings: { availableTo } } }] } });
const reportPrompt = [
    prompt('a report by prompt: the roles AI is open to (the rest: reason role, in a 200)', 'All roles'),
    prompt('a report by prompt, AI open to Admins: the rest refused in words', 'Admin only'),
];

// A settings save whose list drops what a deal of the org is in (state §0.297, §0.299): read to be refused, an Admin's alone.
const CLOSES = [{ name: 'Closed Won', weight: 100 }, { name: 'Closed Lost', weight: 0 }];
const inUse = (stage, pipelineId) => ({ settings: [{ id: 'org_a', orgId: 'org_a', extra: { pipelines: [{ id: 'p1', name: 'One' }, { id: 'p2', name: 'Two' }], funnelStages: [{ name: 'Site visit', weight: 20 }, { name: 'Bid sent', weight: 50 }, ...CLOSES] } }], opportunities: [{ id: 'd1', orgId: 'org_a', stage, pipelineId }] });
const levelsHeld = { settings: [{ id: 'org_a', orgId: 'org_a', extra: { dispatchLicenses: ['Apprentice', 'Journeyman', 'Master', 'Lead'], dispatchJobTemplates: [{ id: 'tp1', minLicense: 'Journeyman' }] } }],
    dispatch_technicians: [{ id: 'tech_1', orgId: 'org_a', licenseLevel: 'Master', level: 'Master' }], dispatch_jobs: [{ id: 'job_1', orgId: 'org_a', minLicense: 'Master', level: 'Master', status: 'scheduled' }] };
const settingsSaves = [
    { what: 'a pipelines list without one an open deal is in', method: 'PUT', body: { pipelines: [{ id: 'p1', name: 'One' }] }, rows: inUse('Proposal', 'p2') },
    { what: 'a stages list without the one a deal is in', method: 'PUT', body: { funnelStages: [{ name: 'Bid sent', weight: 50 }, ...CLOSES] }, rows: inUse('Site visit', 'p1') },
    { what: "a stages list without one of the old column's", method: 'PUT', body: { funnelStages: [{ name: 'Bid sent', weight: 50 }, ...CLOSES] }, rows: { settings: [{ id: 'org_a', orgId: 'org_a', extra: {}, stages: [{ name: 'Old one', weight: 5 }, ...CLOSES] }], opportunities: [{ id: 'd1', orgId: 'org_a', stage: 'Old one', pipelineId: 'p1' }] } },
    { what: 'a stage renamed, its deals with it', method: 'PUT', body: { funnelStages: [{ name: 'Visit', was: 'Site visit', weight: 20 }, { name: 'Bid sent', weight: 50 }, ...CLOSES] }, rows: inUse('Site visit', 'p1') },
    { what: 'a rename of a stage not saved', method: 'PUT', body: { funnelStages: [{ name: 'Visit', was: 'Nope', weight: 20 }, { name: 'Bid sent', weight: 50 }, ...CLOSES] }, rows: inUse('Site visit', 'p1') },
    { what: 'a stages list with no open stage', method: 'PUT', body: { funnelStages: CLOSES }, rows: inUse('Closed Won', 'p1') },
    // A licence level (state §0.324): a rename carries its technicians, jobs and job templates; a drop reads what holds it.
    { what: 'a licence level renamed, its holders with it', method: 'PUT', body: { dispatchLicenses: ['Apprentice', { name: 'Tech', was: 'Journeyman' }, 'Master', 'Lead'] }, rows: levelsHeld },
    { what: 'a licence level dropped while a technician and an open job hold it', method: 'PUT', body: { dispatchLicenses: ['Apprentice', 'Journeyman', 'Lead'] }, rows: levelsHeld },
    // A list's entry a record holds (state §0.410): a drop reads what holds it, and is refused.
    { what: 'a job category dropped while an open job is on it', method: 'PUT', body: { dispatchTrades: [] }, rows: { settings: [{ id: 'org_a', orgId: 'org_a', extra: { dispatchTrades: [{ id: 'cat_1', name: 'HVAC' }] } }], dispatch_jobs: [{ id: 'job_1', orgId: 'org_a', trade: 'cat_1', status: 'scheduled' }] } },
    { what: "a job template with a skill that is not the org's", method: 'PUT', body: { dispatchJobTemplates: [{ id: 'tp1', name: 'Tune', skills: ['sk_x'] }] }, rows: { settings: [{ id: 'org_a', orgId: 'org_a', extra: {} }] } },
];

// ── one dispatch customer for one CRM account (state §0.318) ─────────────
// A merge that would leave the survivor two customers: refused in words before anything is written — the customers read.
const mergeAccounts = [
    { id: 'x1', orgId: 'org_a', name: 'Acme', accountTier: 'account', parentAccountId: null, mergeArchived: false },
    { id: 'x2', orgId: 'org_a', name: 'Acme Co', accountTier: 'account', parentAccountId: null, mergeArchived: false },
];
const mergeContacts = ['x1', 'x2'].map((id) => ({ id, orgId: 'org_a', firstName: 'Ann', lastName: 'Lee', company: null, accountId: null, managers: [], directReports: [], mergeArchived: false }));
const merge = [
    { what: 'an account merge: each link moved by the ids read (state §0.391)', method: 'POST', body: { entityType: 'account', survivorId: 'x1', archivedId: 'x2', resolvedFields: { name: 'Acme Co' } },
        rows: { accounts: mergeAccounts, tasks: [{ id: 't1' }], contacts: [{ id: 'c1', company: 'Acme Co' }] } },
    { what: "a contact merge that moves an activity of a deal: the deal's score made again (state §0.376)", method: 'POST', body: { entityType: 'contact', survivorId: 'x1', archivedId: 'x2' },
        rows: { contacts: mergeContacts, activities: [{ id: 'a1', orgId: 'org_a', type: 'Call', date: '2026-11-02', contactId: 'x2', opportunityId: 'opp_1', dealId: 'opp_1' }], opportunities: [{ id: 'opp_1', orgId: 'org_a', opportunityName: 'Acme', stage: 'Discovery', contactIds: [] }] } },
    { what: "a contact merge's Undo: a task, a deal and a colleague put back, the kept contact's name with them (state §0.391)", method: 'POST', body: { reverse: true, mergeLogId: 'mrg_1' },
        rows: { merge_log: [{ id: 'mrg_1', orgId: 'org_a', entityType: 'contact', status: 'merged', survivorId: 'x1', survivorName: 'Bo Lee', archivedId: 'x2', archivedName: 'Ann Lee', resolvedFields: { firstName: 'Bo', lastName: 'Lee' }, survivorSnapshot: mergeContacts[0], archivedSnapshot: mergeContacts[1], performedBy: 'Me', createdAt: new Date('2026-11-02T12:00:00Z'),
                rewrites: [{ table: 'tasks', column: 'contacts', kind: 'pair', rows: [{ id: 't1', old: { contactId: 'x2', contacts: null }, new: { contactId: 'x1', contacts: null } }] }, { table: 'opportunities', column: 'contactIds', kind: 'pair', rows: [{ id: 'opp_1', old: { contactIds: ['x2'], contacts: 'Ann Lee' }, new: { contactIds: ['x1'], contacts: 'Bo Lee' } }] }, { table: 'contacts', column: 'managers', kind: 'jsonbObjArray', rows: [{ id: 'c1', old: [{ id: 'x2', name: 'Ann Lee' }], new: [{ id: 'x1', name: 'Bo Lee' }] }] }, { table: 'activities', column: 'contactId', kind: 'id', ids: ['a1'], oldValue: 'x2', newValue: 'x1' }] }],
            contacts: [{ ...mergeContacts[0], firstName: 'Bo' }, { ...mergeContacts[1], mergeArchived: true, mergedIntoId: 'x1' }], opportunities: [{ id: 'opp_1', orgId: 'org_a', opportunityName: 'Acme', stage: 'Discovery', contactIds: ['x1'], contacts: 'Bo Lee' }] } },
    { what: 'an account merge that would leave the survivor two dispatch customers - refused in words', method: 'POST',
        body: { entityType: 'account', survivorId: 'x1', archivedId: 'x2', performedBy: 'Me' },
        rows: { accounts: mergeAccounts, dispatch_customers: [{ id: 'dc1', name: 'Acme', customerNumber: 'CUST-0001' }, { id: 'dc2', name: 'Acme Co', customerNumber: 'CUST-0002' }] } },
];
// A restore of a dispatch customer: this org's customers read first, a held account left to its customer. A restore from a
// file names no id (state §0.340: `?id=` restores a stored snapshot), so each asks with no query.
const idsAlone = (op) => op.kind === 'select' && Object.keys(op.fields || {}).join() === 'id';   // which of the file's rows are here already: none (state §0.440)
const backup = [
    { what: 'a restore of a dispatch customer reads the org\'s customers first', method: 'PATCH', qs: {},
        body: { orgId: 'org_a', entities: { dispatch: { customers: [{ id: 'dc9', name: 'Acme', accountId: 'x1', customerNumber: 'CUST-0009', customerType: 'commercial', tags: [] }] } } },
        rows: { dispatch_customers: [{ id: 'dc1', accountId: 'x1' }] } },
    // A restore of a technician and a job: the org's licence list and their levels read once they land (state §0.326).
    { what: 'a restore of a technician and a job reads their licence levels against the org\'s list', method: 'PATCH', qs: {},
        body: { orgId: 'org_a', entities: { dispatch: { technicians: [{ id: 'dt9', firstName: 'Ann', lastName: 'Lee', licenseLevel: 'Senior' }], jobs: [{ id: 'dj9', customerId: 'dc1', title: 'Fix', minLicense: 'Senior', status: 'scheduled' }] } } },
        rows: (op) => ({ settings: [{ orgId: 'org_a', extra: { dispatchEnabled: true, dispatchLicenses: ['Apprentice'] } }], dispatch_technicians: idsAlone(op) ? [] : [{ id: 'dt9', licenseLevel: 'Senior' }], dispatch_jobs: idsAlone(op) ? [] : [{ id: 'dj9', minLicense: 'Senior', status: 'scheduled' }], dispatch_customers: [{ id: 'dc1' }] })[op.table] || [] },
    // A restore of a member: the org's teams list read to pair their team, each landing inactive (state §0.340, revision 1, 8).
    { what: 'a restore of a member reads the teams list to pair their team', method: 'PATCH', qs: {},
        body: { orgId: 'org_a', entities: { users: [{ id: 'usr_back', name: 'Back Member', email: 'back@itest.invalid', role: 'User', clerkUserId: 'user_back', team: 'Old', profile: { teamId: 't1' } }] } },
        rows: (op) => ({ settings: [{ orgId: 'org_a', extra: { teams: [{ id: 't1', name: 'East' }] } }], users: idsAlone(op) ? [] : [{ id: 'usr_back', orgId: 'org_a', name: 'Back Member' }] })[op.table] || [] },
    // A chunk the database did not answer: the restore goes row by row (state §0.205), each row's own insert.
    { what: 'a restore whose chunk is not answered goes row by row', method: 'PATCH', qs: {},
        body: { orgId: 'org_a', entities: { products: [{ id: 'p9', name: 'Widget', listPrice: '10.00' }] } },
        rows: (op) => { if (op.kind === 'insert' && op.table === 'products' && Array.isArray(op.given)) throw new Error('TEST the chunk not answered'); return op.table === 'products' && op.kind === 'insert' ? [{ id: 'p9' }] : op.table === 'settings' ? [{ orgId: 'org_a', extra: {} }] : []; } },
    // A restore under a completed erasure (state §0.341 C2-C3): the active members, the records it leaves out that this org
    // still holds, the names and cut addresses of its own people — each read before the import row.
    { what: 'a restore under a completed erasure reads what it leaves out first', method: 'PATCH', qs: {},
        body: { orgId: 'org_a', entities: { contacts: [{ id: 'c_g', firstName: 'Gail', lastName: 'Gone', email: "o'brien@x.com" }], activities: [{ id: 'a_g', contactId: 'c_g' }] } },
        rows: { dsr_queue: [{ subject: "o'brien@x.com", type: 'erasure', status: 'completed' }] } },
    // A restore of rows naming records merged away since (state §0.435): the org's accounts and contacts, the rows restored, each
    // link moved and an account placed again.
    { what: 'a restore of rows naming records merged away since', method: 'PATCH', qs: {},
        body: { orgId: 'org_a', entities: { accounts: [{ id: 'a_kid', name: 'Kid', accountTier: 'site', parentAccountId: 'a_old' }], opportunities: [{ id: 'd_r', opportunityName: 'D', stage: 'Discovery', accountId: 'a_old' }] } },
        rows: (op) => ({ settings: [{ orgId: 'org_a', extra: {} }], accounts: op.kind === 'insert' ? [{ id: 'a_kid' }] : [{ id: 'a_kept', name: 'Kept', accountTier: 'account' }, { id: 'a_old', name: 'Old', accountTier: 'account', mergeArchived: true, mergedIntoId: 'a_kept' }, ...(idsAlone(op) ? [] : [{ id: 'a_kid', name: 'Kid', accountTier: 'site', parentAccountId: 'a_old' }])],
            opportunities: idsAlone(op) ? [] : [{ id: 'd_r', accountId: 'a_old', account: 'Old', contactIds: null, contacts: null }] })[op.table] || [] },
    // A restored settings list naming a member by their Clerk id: asked of this org's members before it is a stray (§0.435).
    { what: 'a restore of a settings list naming a member by their Clerk id', method: 'PATCH', qs: {},
        body: { orgId: 'org_a', entities: { settings: [{ id: 's', extra: { teams: [{ id: 't1', name: 'East', repIds: ['user_ann'] }] } }] } },
        rows: (op) => ({ settings: [{ id: 'settings_org_a', orgId: 'org_a', extra: { teams: [{ id: 't1', name: 'East', repIds: ['user_ann'] }] }, asRead: '{}' }] })[op.table] || [] },
    // A restore of a plan, a visit and time off (state §0.436): what each names asked of this org's records and of its lists.
    { what: 'a restore of a service plan, a plan visit and time off', method: 'PATCH', qs: {},
        body: { orgId: 'org_a', entities: { dispatch: { servicePlans: [{ id: 'pl9', name: 'P', visitTemplateId: 'tpl_x', coveredJobTypes: ['jt1', 'jt_x'] }], planVisits: [{ id: 'pv9', customerId: 'dc1', planId: 'pl9', dueDate: '2026-01-05', action: 'skipped' }], scheduleBlocks: [{ id: 'sb9', techId: 'dt1', blockType: 'gone', startDate: '2099-01-01', endDate: '2099-01-02' }] } } },
        rows: (op) => ({ settings: [{ id: 'settings_org_a', orgId: 'org_a', extra: { dispatchEnabled: true, dispatchJobTemplates: [{ id: 'tpl1', name: 'T' }], dispatchJobTypes: [{ id: 'jt1', name: 'J' }] } }], dispatch_service_plans: op.kind === 'select' && !op.fields?.visitTemplateId ? [] : [{ id: 'pl9', visitTemplateId: 'tpl_x', coveredJobTypes: ['jt1', 'jt_x'] }],
            dispatch_plan_visits: op.kind === 'insert' ? [{ id: 'pv9' }] : [], dispatch_schedule_blocks: op.kind === 'insert' ? [{ id: 'sb9' }] : [] })[op.table] || [] },
    // A member back under a number: their restored records take the new name (state §0.436); their manager and a quote's product, neither of this org, cleared.
    { what: 'a restore of a renamed member\'s records and a quote', method: 'PATCH', qs: {},
        body: { orgId: 'org_a', entities: { users: [{ id: 'usr_b', name: 'Ann', email: 'b@itest.invalid', role: 'User' }], contacts: [{ id: 'c9', firstName: 'Bo', ownerId: 'usr_b', assignedRep: 'Ann' }], quotes: [{ id: 'q9', quoteNumber: 'Q-9', opportunityId: 'o9', lineItems: [{ productId: 'p_gone' }] }] } },
        rows: (op) => ({ settings: [{ orgId: 'org_a', extra: {} }], users: idsAlone(op) ? [] : [...(op.kind === 'insert' ? [] : [{ id: 'usr_a', orgId: 'org_a', name: 'Ann' }]), { id: 'usr_b', orgId: 'org_a', name: 'Ann (2)', kind: 'object', profile: { managerId: 'usr_gone' } }], contacts: op.kind === 'insert' ? [{ id: 'c9' }] : [], quotes: op.kind === 'insert' || op.fields?.lineItems ? [{ id: 'q9', lineItems: [{ productId: 'p_gone' }] }] : [] })[op.table] || [] },
    // A file from another workspace, or one naming none, is refused before anything is read (state §0.341 C5; Jeff, 8 Dec:
    // "Refuse it"): each a 400, no import row, no erasure read.
    { what: 'a restore of another workspace\'s file is refused', method: 'PATCH', qs: {}, body: { orgId: 'org_b', entities: { products: [{ id: 'p9', name: 'Widget' }] } } },
    { what: 'a restore of a file naming no workspace is refused', method: 'PATCH', qs: {}, body: { entities: { products: [{ id: 'p9', name: 'Widget' }] } } },
    { what: 'a restore of a file that is null is refused', method: 'PATCH', qs: {}, body: 'null' },
    { what: 'a restore of a file that is a list is refused', method: 'PATCH', qs: {}, body: '[]' },
    { what: 'a restore of a file that is text is refused', method: 'PATCH', qs: {}, body: '"x"' },
];

// A GDPR erasure marked completed (state §0.341 C6): the records here that hold its address read first — every person table
// of this org — and a save that missed reads the request again; a completed erasure's delete reads why it was kept.
const DSR_ROW = { id: 'x1', orgId: 'org_a', subject: 'gone@itest.invalid', type: 'erasure', status: 'in-progress', notes: null, slaDeadline: '2026-12-30 12:00:00', createdBy: 'user_me' };
const dsr = [
    { what: 'an erasure marked completed reads who holds its address, and a missed save reads the request again', method: 'PUT',
        body: { id: 'x1', status: 'completed' }, rows: (op) => (op.kind === 'update' ? [] : op.table === 'dsr_queue' ? [DSR_ROW] : []) },
    { what: 'a completed erasure reopened without saying why', method: 'PUT', body: { id: 'x1', status: 'in-progress' },   // §0.433
        rows: (op) => (op.table === 'dsr_queue' ? [{ ...DSR_ROW, status: 'completed' }] : []) },
    { what: 'a completed erasure reopened, and one that was not as read', method: 'PUT', body: { id: 'x1', status: 'in-progress', reason: 'Wrong person' },
        rows: (op) => (op.table === 'dsr_queue' ? [{ ...DSR_ROW, status: 'completed' }] : []) },
    { what: 'a completed erasure is not deleted, said', method: 'DELETE', qs: { id: 'x1' },
        rows: (op) => (op.kind === 'delete' ? [] : op.table === 'dsr_queue' ? [{ ...DSR_ROW, status: 'completed' }] : []) },
];

// ── the backup job's background run: a tick this site signed (state §0.341 D) ─────────────────────
// The scheduled trigger, with the jobs on and no URL to call, stamps that the run was not started. The background, with
// the site's key, runs only a tick signed by it, for this site, within 2 minutes of now — each refusal its own 403, no
// statement; a signed tick with the jobs on takes the lease, runs (no org here) and gives the lease back. The tick is
// made as it is asked — headers first, the body they signed after (engine.mjs) — so `at` is the ask's own now.
const KEYED = { SETTINGS_ENCRYPTION_KEY: 'gate-test-key', JOBS_ENABLED: 'true' };
// Since §0.342 each job signs with its own header and key (JOB_TRIGGERS): the HMAC made here by hand from each job's
// literal purpose, so a purpose moved in the code is seen. `as` signs as another job (its header, its key).
const TRIGGER_OF = {
    'backup-runs': { header: 'x-backup-run', purpose: 'accelerep:backup-runs-trigger:v1' },
    'export-schedule-runs': { header: 'x-export-schedule-run', purpose: 'accelerep:export-schedule-runs-trigger:v1' },
    'pipeline-alerts': { header: 'x-pipeline-alerts-run', purpose: 'accelerep:pipeline-alerts-trigger:v1' },   // §0.348
};
const ticked = (what, { shift = 0, site = 'local', raw = null, header = 'sign', env = KEYED, rows, execute, job = 'backup-runs', as = job } = {}) => {
    let body = '';
    const t = TRIGGER_OF[as];
    return {
        what, method: 'POST', env, rows, execute,
        headers: () => {
            body = raw ?? JSON.stringify({ at: new Date(Date.now() + shift).toISOString(), site });
            if (header === 'none') return {};
            const signed = header === 'other' ? signTrigger({ at: new Date().toISOString(), site: 'other' }, env, as) : null;
            return { [t.header]: signed ? signed.signature : createHmac('sha256', createHmac('sha256', env.SETTINGS_ENCRYPTION_KEY).update(t.purpose).digest()).update(body, 'utf8').digest('base64url') };
        },
        body: () => body,
    };
};
const LEASED = (op) => (op.table === 'site_job_heartbeats' && (op.kind === 'insert' || op.kind === 'update') ? [{ job: 'backup-runs.lease' }] : []);
const EXPORT_LEASED = (op) => (op.table === 'site_job_heartbeats' && (op.kind === 'insert' || op.kind === 'update') ? [{ job: 'export-schedule-runs.lease' }] : []);
const backupRunsBackground = [
    ticked('a tick this site signed runs, the lease taken and given back', { rows: LEASED }),
    ticked('a tick whose lease another run holds is skipped', { rows: () => [] }),
    ticked('a signed tick on a site whose jobs are off is skipped', { env: { SETTINGS_ENCRYPTION_KEY: 'gate-test-key' }, rows: LEASED }),
    ticked('no signature', { header: 'none' }),
    ticked('a signature over other bytes', { header: 'other' }),
    ticked('a signed body that is not a tick', { raw: 'not json' }),
    ticked("a signed tick of another site", { site: 'elsewhere' }),
    ticked('a signed tick ten minutes old', { shift: -600_000 }),
    ticked('a signed tick ten minutes ahead', { shift: 600_000 }),
    ticked("an export job's tick", { as: 'export-schedule-runs', rows: LEASED }),   // §0.342: another job's header and key
    ticked("an alerts job's tick", { as: 'pipeline-alerts', rows: LEASED }),   // §0.348
];
const backupRuns = [
    { what: 'the jobs on and no URL to call: the run was not started, stamped', method: 'POST', env: { JOBS_ENABLED: 'true', SETTINGS_ENCRYPTION_KEY: 'gate-test-key' } },
];

// ── the scheduled exports (state §0.342) ─────────────────────────────────────
// A schedule of this org, Weekly on Mondays at 06:00 UTC, made by the caller (user_me) and emailing them and Ann. Its
// runs: a Run now (the screen's id), and a slot's (the job's). The roster: the caller and Ann, active Admins.
const RUN_NOW_ID = 'run_00000000-0000-4000-8000-000000000001';
const SLOT_ID = 'xr_0123456789abcdef01234567';
const SCHED = { id: 'sch_1', orgId: 'org_a', name: 'Weekly accounts', scope: 'accounts', format: 'CSV', destination: 'email', enabled: true,
    cadence: 'Weekly · Mondays 06:00 UTC', frequency: 'Weekly', weekday: 1, dayOfMonth: null, timeUtc: '06:00', recipientIds: ['usr_me', 'usr_ann'],
    createdBy: 'user_me', failureKind: null, lastError: null, status: 'ok', activeSince: '2026-12-01 00:00:00', lastSlotAt: null };
const ADMINS = [{ ...member('user_me', 'usr_me', 'Me Admin'), role: 'Admin' }, { ...member('user_ann', 'usr_ann', 'Ann Admin'), role: 'Admin' }];
const runRow = (id, over = {}) => ({ id, orgId: 'org_a', scheduleId: 'sch_1', name: 'Weekly accounts · Run now', scope: 'accounts', format: 'CSV',
    objectKey: `exports/org_a/${id}.csv`, attempts: null, createdAt: '2026-12-08 12:00:00', mailState: 'sent', rowCount: 3, sizeBytes: 120,
    triggeredBy: 'user_me', status: 'ok', expired: false, erased: false, recipients: [], ...over });
// The tables a run reads, writes and answers: the schedule, the roster, its own run, the rest none.
const exportRows = (sched = SCHED, run = runRow(RUN_NOW_ID)) => (op) => (op.table === 'export_schedules' ? (sched ? [sched] : [])
    : op.table === 'users' ? ADMINS : op.table === 'export_runs' ? (run ? [run] : []) : []);
const exportSchedules = [
    { what: 'a Run now of a schedule this org holds: stored, recorded, then its mail (refused: no mail key here), the presser skipped', method: 'POST', qs: { run: '1' }, body: { id: 'sch_1', runId: RUN_NOW_ID }, rows: exportRows() },
    { what: 'a Run now of a schedule this org does not hold', method: 'POST', qs: { run: '1' }, body: { id: 'sch_1', runId: RUN_NOW_ID }, rows: exportRows(null) },
    { what: 'a Run now of a schedule its maker no longer runs: stopped, said', method: 'POST', qs: { run: '1' }, body: { id: 'sch_1', runId: RUN_NOW_ID }, rows: exportRows({ ...SCHED, failureKind: 'maker', lastError: 'Stopped.' }) },
    { what: 'a Run now naming more than its schedule and run id', method: 'POST', qs: { run: '1' }, body: { id: 'sch_1', runId: RUN_NOW_ID, scope: 'leads' }, rows: exportRows() },
    { what: "a Run now whose id this org's run holds: an earlier press that landed", method: 'POST', qs: { run: '1' }, body: { id: 'sch_1', runId: RUN_NOW_ID },
        rows: (op) => (op.table === 'export_runs' && op.kind === 'insert' ? [] : exportRows()(op)) },
    { what: "a Run now whose record's answer was lost: read back, marked, then its mail", method: 'POST', qs: { run: '1' }, body: { id: 'sch_1', runId: RUN_NOW_ID },
        rows: (op) => { if (op.table === 'export_runs' && op.kind === 'update' && op.given?.mailState === 'marked') throw new Error('the answer was lost'); return exportRows(SCHED, runRow(RUN_NOW_ID, { mailState: 'marked' }))(op); } },
    { what: 'a create: checked, its maker the caller', method: 'POST', body: { id: 'sch_new', name: 'Daily leads', scope: 'leads', frequency: 'Daily', timeUtc: '02:00' }, rows: exportRows(SCHED, null) },
    { what: 'a create on a frequency it does not run', method: 'POST', body: { id: 'sch_new', name: 'N', scope: 'accounts', frequency: 'Quarterly', timeUtc: '06:00' }, rows: exportRows() },
    { what: 'a save naming a field the runs set', method: 'PUT', body: { id: 'sch_1', status: 'ok' }, rows: exportRows() },
    { what: 'a save of a schedule whose maker left: taken over, over the maker it read', method: 'PUT', body: { id: 'sch_1', name: 'Weekly accounts (mine)' }, userId: 'user_ann',
        rows: exportRows({ ...SCHED, createdBy: 'user_gone' }) },
];
const exportRunsAsked = [
    { what: "a scheduled run's file: recorded, then a short link", method: 'GET', qs: { id: SLOT_ID, link: '1', zone: 'UTC' }, rows: exportRows(SCHED, runRow(SLOT_ID, { triggeredBy: 'export-job' })) },
    { what: "a scheduled run's file past 7 days", method: 'GET', qs: { id: SLOT_ID, link: '1', zone: 'UTC' }, rows: exportRows(SCHED, runRow(SLOT_ID, { expired: true })) },
    { what: "a scheduled run's file after an erasure was completed: refused, no record", method: 'GET', qs: { id: SLOT_ID, link: '1', zone: 'UTC' }, rows: exportRows(SCHED, runRow(SLOT_ID, { triggeredBy: 'export-job', erased: true })) },
    { what: "a run's file in a time zone that cannot be read", method: 'GET', qs: { id: SLOT_ID, link: '1', zone: 'Mars/Base' }, rows: exportRows() },
    { what: 'a Download whose record is not written: the run failed, no file', method: 'POST', body: { id: RUN_NOW_ID, scope: 'accounts' },
        rows: (op) => { if (op.table === 'audit_log' && op.kind === 'insert') throw new Error('audit_log refused'); return exportRows(SCHED, runRow(RUN_NOW_ID))(op); } },
    { what: "a Download naming a scheduled run's id", method: 'POST', body: { id: SLOT_ID, scope: 'accounts' }, rows: exportRows() },
];
// The job: its trigger, as backup-runs'; its background, each refusal as backup's, and one pass over an org with a due
// schedule (the cross read's row) run through its mail (refused: no mail key here) and settled.
const exportScheduleRuns = [
    { what: 'the jobs on and no URL to call: the run was not started, stamped', method: 'POST', env: { JOBS_ENABLED: 'true', SETTINGS_ENCRYPTION_KEY: 'gate-test-key' } },
];
const DUE = { org_id: 'org_a', schedule_id: 'sch_1', frequency: 'Daily', weekday: null, day_of_month: null, time_utc: '00:00', active_since: '2026-01-01 00:00:00.000', last_slot: null, pending: false, oldest_file: null };
const exportScheduleRunsBackground = [
    ticked('a tick this site signed runs, the lease taken and given back', { job: 'export-schedule-runs', rows: EXPORT_LEASED }),
    ticked('a tick whose lease another run holds is skipped', { job: 'export-schedule-runs', rows: () => [] }),
    ticked('a signed tick on a site whose jobs are off is skipped', { job: 'export-schedule-runs', env: { SETTINGS_ENCRYPTION_KEY: 'gate-test-key' }, rows: EXPORT_LEASED }),
    ticked('no signature', { job: 'export-schedule-runs', header: 'none' }),
    ticked('a signature over other bytes', { job: 'export-schedule-runs', header: 'other' }),
    ticked('a signed body that is not a tick', { job: 'export-schedule-runs', raw: 'not json' }),
    ticked('a signed tick of another site', { job: 'export-schedule-runs', site: 'elsewhere' }),
    ticked('a signed tick ten minutes old', { job: 'export-schedule-runs', shift: -600_000 }),
    ticked('a signed tick ten minutes ahead', { job: 'export-schedule-runs', shift: 600_000 }),
    ticked("a backup job's tick", { job: 'export-schedule-runs', as: 'backup-runs', rows: EXPORT_LEASED }),
    ticked("an alerts job's tick", { job: 'export-schedule-runs', as: 'pipeline-alerts', rows: EXPORT_LEASED }),   // §0.348
    ticked('a due schedule run through its mail and settled; a file the store keeps past 7 days fails the org', { job: 'export-schedule-runs', execute: (op) => (/select org_id, schedule_id, frequency/.test(op.sql().text) ? [DUE] : []),
        rows: (op) => (op.table === 'site_job_heartbeats' ? EXPORT_LEASED(op) : exportRows({ ...SCHED, frequency: 'Daily', weekday: null, timeUtc: '00:00', activeSince: '2026-01-01 00:00:00' },
            runRow(SLOT_ID, { triggeredBy: 'export-job', attempts: 1, mailState: null }))(op)) }),
    ticked('a due schedule whose slot a run of its own already claimed: skipped; a file the store keeps past 7 days fails the org', { job: 'export-schedule-runs', execute: (op) => (/select org_id, schedule_id, frequency/.test(op.sql().text) ? [DUE] : []),
        rows: (op) => (op.table === 'site_job_heartbeats' ? EXPORT_LEASED(op) : op.table === 'export_runs' && op.kind === 'insert' ? []
            : exportRows({ ...SCHED, frequency: 'Daily', weekday: null, timeUtc: '00:00', activeSince: '2026-01-01 00:00:00' }, runRow(SLOT_ID, { triggeredBy: 'export-job', attempts: 1, mailState: null }))(op)) }),
];

// ── the hourly alerts (state §0.348) ─────────────────────────────────────────
// Its trigger, as the export job's; its background, each refusal as theirs, and an hour run through: a member of this org due
// at the tick's own hour — read from the tick the request signed, so the wall clock's hour never matters — with a lapsed
// deal they own and an overdue task their org's rule watches. Each org's turn reads its own rows again by its id.
const ALERTS_LEASED = (op) => (op.table === 'site_job_heartbeats' && (op.kind === 'insert' || op.kind === 'update') ? [{ job: 'pipeline-alerts.lease' }] : []);
const pipelineAlerts = [
    { what: 'the jobs on and no URL to call: the run was not started, stamped', method: 'POST', env: { JOBS_ENABLED: 'true', SETTINGS_ENCRYPTION_KEY: 'gate-test-key' } },
];
const alertsHour = (what) => {
    const t = ticked(what, { job: 'pipeline-alerts' });
    let at = null;
    const hh = () => String(at.getUTCHours()).padStart(2, '0');
    const day = (n) => new Date(at.getTime() + n * 86400000).toISOString().slice(0, 10);
    return {
        ...t,
        headers: () => { const h = t.headers(); at = new Date(JSON.parse(t.body()).at); return h; },
        rows: (op) => {
            if (op.table === 'site_job_heartbeats') return ALERTS_LEASED(op);
            if (op.kind !== 'select') return [];
            if (op.table === 'users') return [{ ...member('user_me', 'usr_me', 'Me Rep'), role: 'User', profile: { alertTime: `${hh()}:00`, timezone: 'UTC' } }];
            if (op.table === 'opportunities') return [{ id: 'opp_late', orgId: 'org_a', ownerId: 'usr_me', opportunityName: 'Late deal', stage: 'Proposal', arr: '1000', forecastedCloseDate: day(-3), createdDate: day(-40), stageChangedDate: day(-5) }];
            if (op.table === 'automations') return [{ orgId: 'org_a', triggerEvent: 'task.overdue', actions: [] }];
            if (op.table === 'tasks') return [{ id: 'task_late', orgId: 'org_a', ownerId: 'usr_me', title: 'Late task', dueDate: day(-2), completed: false }];
            return [];
        },
    };
};
const pipelineAlertsBackground = [
    ticked('a tick this site signed runs, the lease taken and given back', { job: 'pipeline-alerts', rows: ALERTS_LEASED }),
    ticked('a tick whose lease another run holds is skipped', { job: 'pipeline-alerts', rows: () => [] }),
    ticked('a signed tick on a site whose jobs are off is skipped', { job: 'pipeline-alerts', env: { SETTINGS_ENCRYPTION_KEY: 'gate-test-key' }, rows: ALERTS_LEASED }),
    ticked('no signature', { job: 'pipeline-alerts', header: 'none' }),
    ticked('a signature over other bytes', { job: 'pipeline-alerts', header: 'other' }),
    ticked('a signed body that is not a tick', { job: 'pipeline-alerts', raw: 'not json' }),
    ticked('a signed tick of another site', { job: 'pipeline-alerts', site: 'elsewhere' }),
    ticked('a signed tick ten minutes old', { job: 'pipeline-alerts', shift: -600_000 }),
    ticked('a signed tick ten minutes ahead', { job: 'pipeline-alerts', shift: 600_000 }),
    ticked("a backup job's tick", { job: 'pipeline-alerts', as: 'backup-runs', rows: ALERTS_LEASED }),
    ticked("an export job's tick", { job: 'pipeline-alerts', as: 'export-schedule-runs', rows: ALERTS_LEASED }),
    alertsHour("an hour with a lapsed deal and an overdue task of this org, its member due at the tick's hour: each read again in the org's turn, the ledger asked and written, the rules run"),
];

// ── automations (state §0.346) ─────────────────────────────────────────────────
// A webhook's address named anew is an Admin's alone; a Manager keeps the rule's, sent back as they were shown it.
const HOOK_RULE = (op) => (op.table !== 'automations' ? [] : [{ id: 'x1', orgId: 'org_a', name: 'Rule', triggerEvent: 'lead.created', conditions: [], active: true, runCount: 0,
    actions: [{ type: 'webhook', params: { url: 'https://hooks.example.com/held' } }], ...(op.kind === 'insert' || op.kind === 'update' ? op.given : {}) }]);
const automationsAsked = [
    { what: "a rule naming a webhook's endpoint anew: an Admin's alone", method: 'POST', body: { name: 'R', triggerEvent: 'lead.created', actions: [{ type: 'webhook', params: { url: 'https://hooks.example.com/new' } }] }, rows: HOOK_RULE },
    { what: "an edit sending back the rule's webhook endpoint as shown: a Manager's too", method: 'PUT', body: { id: 'x1', actions: [{ type: 'webhook', params: { url: 'https://hooks.example.com/…' } }] }, rows: HOOK_RULE },
    { what: "an edit changing the rule's webhook endpoint: an Admin's alone", method: 'PUT', body: { id: 'x1', actions: [{ type: 'webhook', params: { url: 'https://hooks.example.com/other' } }] }, rows: HOOK_RULE },
    { what: "a Manager's edit of a rule changed since it was read: stale, nothing written", method: 'PUT', body: { id: 'x1', name: 'Renamed', actions: [{ type: 'webhook', params: { url: 'https://hooks.example.com/…' } }] },
        rows: (op) => (op.kind === 'update' ? [] : HOOK_RULE(op)) },
];

// ── webhooks (state §0.431) ───────────────────────────────────────────────────
// An address another save took between the check and the write: the batch refused (22012), the org's rows read again.
const HOOKED = { id: 'x1', orgId: 'org_a', name: 'Zapier', targetUrl: 'https://hooks.example.com/held', eventTypes: ['lead.created'], secret: 'whsec_x', active: true };
const taken = (op) => { if (/^select 1 \//.test(op.sql().text)) throw Object.assign(new Error('division by zero'), { code: '22012' }); return []; };
const webhooksAsked = [
    { what: 'an endpoint made at the same moment as another: nothing saved', method: 'POST', body: { name: 'Zap', targetUrl: 'https://hooks.example.com/new', eventTypes: ['lead.created'] }, rows: {}, execute: taken },
    { what: 'an endpoint moved to an address taken at the same moment: nothing saved', method: 'PUT', body: { id: 'x1', targetUrl: 'https://hooks.example.com/new' }, rows: { webhook_subscriptions: [HOOKED] }, execute: taken },
    { what: 'an edit of an endpoint changed since it was read: stale, nothing written', method: 'PUT', body: { id: 'x1', name: 'Zap', from: { name: 'Zapier' } }, rows: (op) => (op.table === 'webhook_subscriptions' && op.kind === 'select' ? [HOOKED] : []) },
];

// ── train-lead-model (state §0.421) ──────────────────────────────────────────
// A model whose write failed is asked for again on the row before it is said not to be there.
const TRAINED_ON = Array.from({ length: 24 }, (_, i) => ({ id: 'l' + i, orgId: 'org_a', firstName: 'A', lastName: 'B', email: i % 2 ? 'a@example.test' : '', status: i % 2 ? 'Converted' : 'Dead', source: i % 2 ? 'Web' : 'Event' }));
const trainLeadModel = [
    { what: 'a model whose write failed: training failed, the leads scored by the rules that stand', method: 'POST', rows: (op) => {
        if (op.kind === 'update' && op.table === 'settings') throw new Error('TEST write down');
        return op.kind !== 'select' ? [] : op.table === 'leads' ? TRAINED_ON : op.table === 'settings' ? [{ id: 's1', orgId: 'org_a', extra: { leadScoring: { predictive: { enabled: true, minClosedRecords: 1 } } }, asRead: '{}' }] : [];
    } },
];

export const REQUESTS = {
    'train-lead-model': trainLeadModel,
    'backup-runs': backupRuns, 'backup-runs-background': backupRunsBackground,   // §0.341
    'export-schedules': exportSchedules, 'export-runs': exportRunsAsked,   // §0.342
    'export-schedule-runs': exportScheduleRuns, 'export-schedule-runs-background': exportScheduleRunsBackground,
    'pipeline-alerts': pipelineAlerts, 'pipeline-alerts-background': pipelineAlertsBackground,   // §0.348
    'report-prompt': reportPrompt, settings: settingsSaves,
    documents, 'calendar-connections': calendarConnections, 'calendar-oauth-start': calendarOauthStart, 'calendar-oauth-callback': calendarOauthCallback,
    'ai-score': aiScore, 'email-inbound': emailInbound, 'lead-intake': leadIntake, 'dispatch-status': dispatchStatus,
    merge, backup,   // §0.318
    'export-dsr': dsr,   // §0.341
    automations: automationsAsked,   // §0.346
    webhooks: webhooksAsked,   // §0.431
};
