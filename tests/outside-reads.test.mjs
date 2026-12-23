// tests/outside-reads.test.mjs
//
// State §0.421, guide §18b235 — a read outside the app, or one a write waits on, that failed (the batch plan's steps 73 and
// 74). A calendar nobody could read looked like a day with no meetings; an email the provider would not hand over was
// answered "taken" and lost; a sign-in Clerk's key service could not check was "no longer valid"; a role change Clerk could
// not be asked about was a 500; an event's rules not read once never ran. Here the real handlers and screens run, the one
// read rejected, every other answered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createElement } from 'react';
import { TokenVerificationErrorReason } from '@clerk/backend/errors';
import { ROOT, ask, load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { failedCalendarsSaid } from '../src/utils/calendarReads.js';
import { trainNowMessage } from '../src/utils/leadScoringDefaults.js';

const G = globalThis.__gates;
const fn = (f) => import(new URL(`netlify/functions/${f}.mjs`, ROOT).href);
const down = () => { throw new Error('TEST read down'); };
const ME = { id: 'usr_me', orgId: 'org_a', clerkUserId: 'user_me', name: 'Me Rep', email: 'me@x.test', role: 'Admin', active: true, profile: {} };
const answerOf = (status, b, headers = {}) => ({ ok: status < 400, status, headers: { get: (k) => headers[k] ?? null }, json: async () => b, text: async () => (typeof b === 'string' ? b : JSON.stringify(b)), clone() { return this; } });
// One request of a function: { status, body, ops }.
const asked = async (f, r, role = 'Admin') => {
    const handler = await load(f); let res;
    await ask(async (e, c) => (res = await handler(e, c)), f, { qs: {}, ...r }, role);
    return { status: res.statusCode, body: JSON.parse(res.body || 'null'), ops: G.ops, wrote: G.ops.filter((o) => ['insert', 'update', 'delete', 'batch', 'execute', 'clerk'].includes(o.kind)).map((o) => `${o.kind} ${o.table}`) };
};
const withFetch = async (fetch, run) => { const was = globalThis.fetch; globalThis.fetch = fetch; try { return await run(); } finally { globalThis.fetch = was; } };
const withClerk = async (call, run) => { G.clerkCall = call; try { return await run(); } finally { delete G.clerkCall; } };
const clerkDown = (e = new Error('TEST Clerk down')) => () => { throw e; };

// ── The calendars ──
const KEY = { SETTINGS_ENCRYPTION_KEY: 'outside-reads', GOOGLE_CLIENT_ID: 'g', GOOGLE_CLIENT_SECRET: 'g', MICROSOFT_CLIENT_ID: 'm', MICROSOFT_CLIENT_SECRET: 'm' };
const sealed = async (text) => { const was = process.env.SETTINGS_ENCRYPTION_KEY; process.env.SETTINGS_ENCRYPTION_KEY = KEY.SETTINGS_ENCRYPTION_KEY; try { return (await fn('crypto')).encrypt(text); } finally { if (was === undefined) delete process.env.SETTINGS_ENCRYPTION_KEY; else process.env.SETTINGS_ENCRYPTION_KEY = was; } };
const gEvent = (id, hour, summary) => ({ id, summary, start: { dateTime: `2026-12-22T${hour}:00:00Z` }, end: { dateTime: `2026-12-22T${hour}:30:00Z` } });
// google: what its token and its events answer; outlook likewise. A function answers itself.
const calendars = async ({ user = [], org = [], google = {}, outlook = {}, qs = {} }) => {
    const sent = [];
    const answers = { 'oauth2.googleapis.com/token': google.token, 'googleapis.com/calendar': google.events, 'login.microsoftonline.com': outlook.token, 'graph.microsoft.com': outlook.events };
    const r = await withFetch(async (url, init = {}) => {
        const u = String(url), at = Object.keys(answers).find((k) => u.includes(k));
        sent.push({ u, signal: init.signal });
        const a = answers[at] ?? (/token|microsoftonline/.test(at) ? answerOf(200, { access_token: 'at' }) : answerOf(200, { items: [], value: [] }));
        return typeof a === 'function' ? a() : a;
    }, async () => asked('calendar-events', { method: 'GET', qs, env: KEY, rows: { user_calendar_connections: user, org_calendar_connections: org } }, 'User'));
    return { ...r, sent };
};
const conn = async (id, provider, token = 'rt') => ({ id, orgId: 'org_a', userId: 'user_me', provider, calendarEmail: `${id}@secret.test`, encryptedRefreshToken: token === null ? 'not:a:token' : await sealed(token) });

test('OR1 a calendar that could not be read is named, with whether to reconnect; the others\' events still come — RUN', async () => {
    const mine = [await conn('u1', 'google')], theirs = [await conn('o1', 'outlook')];
    const meeting = { value: [{ id: 'm1', subject: 'Site visit', start: { dateTime: '2026-12-22T09:00:00' }, end: { dateTime: '2026-12-22T10:00:00' } }] };
    const fine = await calendars({ user: mine, org: theirs, google: { events: answerOf(200, { items: [gEvent('e1', 11, 'Call')] }) }, outlook: { events: answerOf(200, meeting) } });
    assert.deepEqual([fine.status, fine.body.connected, fine.body.events.map((e) => e.summary), 'failed' in fine.body, 'read' in fine.body], [200, true, ['Site visit', 'Call'], false, false]);
    assert.ok(fine.sent.length === 4 && fine.sent.every((x) => x.signal instanceof AbortSignal), 'REGRESSION: a provider that never answers holds the calendar until the request is stopped');
    // Its access withdrawn: only connecting it again helps.
    const gone = await calendars({ user: mine, org: theirs, google: { token: answerOf(400, { error: 'invalid_grant', error_description: 'u1@secret.test revoked' }) }, outlook: { events: answerOf(200, meeting) } });
    assert.deepEqual([gone.status, gone.body.connected, gone.body.events.length, gone.body.failed, gone.body.read], [200, true, 1, [{ provider: 'google', scope: 'user', reconnect: true }], 1],
        'REGRESSION: a calendar nobody could read is a day with no meetings');
    assert.ok(!/secret\.test|revoked/.test(JSON.stringify(gone.body)), 'neither its address nor the provider\'s words');
    // A provider that is down, or never answers: try again.
    for (const events of [answerOf(503, 'down'), () => { throw Object.assign(new Error('timeout'), { name: 'TimeoutError' }); }]) {
        const down503 = await calendars({ user: mine, org: theirs, google: { events: answerOf(200, { items: [gEvent('e1', 11, 'Call')] }) }, outlook: { events } });
        assert.deepEqual([down503.body.failed, down503.body.events.map((e) => e.summary), down503.body.read], [[{ provider: 'outlook', scope: 'org', reconnect: false }], ['Call'], 1]);
    }
    // None read: still a connection, never "not connected".
    const none = await calendars({ user: mine, org: theirs, google: { token: answerOf(500, 'x') }, outlook: { token: answerOf(400, { error: 'invalid_grant' }) } });
    assert.deepEqual([none.body.connected, none.body.events, none.body.read, none.body.failed.map((f) => f.reconnect)], [true, [], 0, [false, true]]);
    // The provider takes the connection and not the reading of the calendar: only reconnecting helps; a busy one, a moment.
    const said = async (provider, answers) => (await calendars({ user: [await conn('u1', provider)], [provider]: answers })).body.failed;
    const no = (reason) => answerOf(403, { error: { code: 403, errors: [{ reason }] } });
    assert.deepEqual([await said('google', { events: no('insufficientPermissions') }), await said('google', { events: answerOf(401, {}) }), await said('outlook', { events: answerOf(403, { error: { code: 'ErrorAccessDenied' } }) }), await said('outlook', { token: answerOf(400, { error: 'interaction_required' }) })].map(([f]) => f.reconnect), [true, true, true, true],
        'REGRESSION: "try again in a moment", for ever');
    assert.deepEqual([await said('google', { events: no('rateLimitExceeded') }), await said('google', { token: answerOf(429, 'slow down') })].map(([f]) => f.reconnect), [false, false]);
    // What is stored of it no longer opens: reconnect. A provider nothing reads yet is no failure.
    const bad = await calendars({ user: [await conn('u2', 'google', null), await conn('u3', 'yahoo')] });
    assert.deepEqual([bad.body.failed, bad.body.read, bad.sent.length], [[{ provider: 'google', scope: 'user', reconnect: true }], 1, 0]);
    assert.deepEqual((await calendars({})).body, { events: [], connected: false });
});
test('OR2 the connections are read at once, and an event on both calendars is shown as the member\'s own whichever answers first — RUN', async () => {
    let open; const held = new Promise((r) => { open = r; });
    const mine = [await conn('u1', 'google')], theirs = [await conn('o1', 'outlook')];
    const r = await settled(calendars({ user: mine, org: theirs, google: { token: () => held.then(() => answerOf(200, { access_token: 'at' })), events: answerOf(200, { items: [gEvent('same', 9, 'Mine')] }) },
        outlook: { token: () => { open(); return answerOf(200, { access_token: 'at' }); }, events: answerOf(200, { value: [{ id: 'same', subject: 'Theirs', start: { dateTime: '2026-12-22T09:00:00' }, end: { dateTime: '2026-12-22T10:00:00' } }] }) } }));   // the first waits on the second: read one after another, it never settles
    assert.deepEqual(r.body.events.map((e) => e.summary), ['Mine']);
});
test('OR3 the words: whose calendar, and what to do about it', () => {
    assert.equal(failedCalendarsSaid([{ provider: 'google', scope: 'user', reconnect: true }]), 'Your Google calendar could not be read, so its meetings are not shown. Reconnect it in your profile, on the Calendar tab.');
    assert.equal(failedCalendarsSaid([{ provider: 'outlook', scope: 'org', reconnect: true }]), "The company's Outlook calendar could not be read, so its meetings are not shown. An Admin can disconnect it and connect it again in Settings, under Connected apps.", 'the two Google buttons connect Google alone');
    assert.match(failedCalendarsSaid([{ provider: 'outlook', scope: 'user', reconnect: true }]), /^Your Outlook calendar .* Disconnect it and connect it again in Settings, under Connected apps\.$/);
    assert.match(failedCalendarsSaid([{ provider: 'google', scope: 'org', reconnect: true }]), /^The company's Google calendar .* An Admin can reconnect it in Settings, under Company calendar\.$/);
    const again = "The company's Google calendar could not be read, so its meetings are not shown. Try again in a moment.";
    assert.equal(failedCalendarsSaid([{ provider: 'google', scope: 'org' }, { provider: 'google', scope: 'org', reconnect: false }]), again, 'one sentence for two of a kind');
    for (const none of [undefined, null, [], 'x', [null, 'x']]) assert.equal(failedCalendarsSaid(none), null);
    assert.match(failedCalendarsSaid([{ provider: 'yahoo', scope: 'user' }]), /^Your calendar could not be read, /, 'a provider it has no name for');
});

// ── The sign-in ──
test('OR4 a token refused is a 401; a check that could not be made is a 503 — every reason the library gives, and its own words never in the answer', async () => {
    const { signInRefusal, verifyAuth } = await import(new URL('netlify/functions/auth.mjs', ROOT).href);
    const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url'), jwt = `${part({ alg: 'RS256' })}.${part({ sub: 'user_me' })}.sig`;
    const UNCHECKED = ['secret-key-invalid', 'jwk-local-missing', 'jwk-remote-failed-to-load', 'jwk-remote-invalid', 'jwk-remote-missing', 'jwk-failed-to-resolve'];
    const reasons = Object.values(TokenVerificationErrorReason);
    assert.ok(UNCHECKED.every((r) => reasons.includes(r)) && reasons.length >= 15, 'the library\'s own list');
    for (const reason of reasons) {
        const r = signInRefusal(Object.assign(new Error('kid ins_123 at https://api.clerk.com'), { reason }), jwt);
        assert.equal(r.status, UNCHECKED.includes(reason) ? 503 : 401, `REGRESSION: ${reason}`);
        assert.ok(!/ins_123|clerk\.com/.test(r.error), r.error);
    }
    assert.equal(signInRefusal(new TypeError('fetch failed'), jwt).status, 503, 'REGRESSION: a member told their sign-in is over while Clerk is down');
    // No token at all is refused whatever the library threw on the way.
    for (const bad of ['x', 'a.b.c', `${jwt}.x`, jwt.slice(0, -4)]) assert.equal(signInRefusal(new TypeError('Invalid JWT form'), bad).status, 401, bad);
    // The sign-in itself answers by it: the status, and none of the library's words.
    const was = process.env.CLERK_SECRET_KEY; process.env.CLERK_SECRET_KEY = 'sk_test';
    try {
        for (const [reason, status] of [['token-expired', 401], ['jwk-remote-failed-to-load', 503]]) {
            G.verifyToken = async () => { throw Object.assign(new Error('kid ins_123 at https://api.clerk.com'), { reason }); };
            const r = await verifyAuth({ headers: { authorization: 'Bearer ' + jwt } });
            assert.ok(r.status === status && !/ins_123|clerk\.com/.test(r.error), JSON.stringify(r));
        }
    } finally { delete G.verifyToken; if (was === undefined) delete process.env.CLERK_SECRET_KEY; else process.env.CLERK_SECRET_KEY = was; }
});

// ── Clerk ──
const members = (ids) => ids.map((id) => ({ id: 'mem_' + id, publicUserData: { userId: 'user_' + id }, role: 'org:member' }));
const clerkUser = (id) => ({ id: 'user_' + id, firstName: id, lastName: 'X', primaryEmailAddressId: 'e', emailAddresses: [{ id: 'e', emailAddress: id + '@x.test', verification: { status: 'verified' } }] });
const synced = async (fails, check = false) => {
    const tries = {};
    const row = (id, over) => ({ id: 'usr_' + id, orgId: 'org_a', name: id + ' X', email: id + '@x.test', clerkUserId: 'user_' + id, role: 'User', active: true, profile: {}, ...over });
    const r = await withClerk((name, a) => {
        if (name === 'getOrganizationMembershipList') return { data: members(['ann', 'bob']), totalCount: 2 };
        if (name === 'getUser') { tries[a] = (tries[a] || 0) + 1; if (fails(a, tries[a])) down(); return clerkUser(a.slice(5)); }
        return { data: [] };
    }, () => asked('users-sync', { method: 'POST', qs: check ? { check: 'true' } : {}, rows: { users: [row('ann'), row('bob', { clerkUserId: null, email: 'old@x.test' }), row('gone')] } }));
    return { ...r, tries };
};
test('OR5 the Clerk sync: a member not read is asked once more, then counted; while one is unread, a row not linked is not said to be missing from Clerk — RUN', async () => {
    const all = await synced(() => false);
    assert.deepEqual([all.status, all.body.counts.unread, all.body.counts.clerkMembers, all.body.dbOnly.map((x) => x.name), all.body.created.map((x) => x.email)], [200, 0, 2, ['bob X', 'gone X'], ['bob@x.test']]);
    const once = await synced((id, n) => id === 'user_bob' && n === 1);
    assert.deepEqual([once.body.counts.unread, once.tries, once.body.skipped, once.body.created.length], [0, { user_ann: 1, user_bob: 2 }, [], 1], 'REGRESSION: a member Clerk refused once is left out of the sync');
    const never = await synced((id) => id === 'user_bob');
    assert.deepEqual([never.status, never.body.counts.unread, never.body.counts.clerkMembers, never.body.dbOnly.map((x) => x.name), never.body.created, never.tries.user_bob], [200, 1, 2, ['gone X'], [], 2],
        'REGRESSION: a row whose person Clerk did not hand over said to be "not in Clerk"');
});
test('OR6 a role, an invitation or a revoke Clerk could not be asked about: a refusal in words, nothing written; a person Clerk no longer has is a 404 — RUN', async () => {
    const other = { ...ME, id: 'usr_other', clerkUserId: 'user_other', role: 'User' };
    const role = { method: 'PUT', body: { targetUserId: 'usr_other', role: 'Manager' }, rows: { users: [other] } };
    const no = await withClerk(clerkDown(), () => asked('user-role', role));
    assert.deepEqual([no.status, no.body.error, no.wrote], [424, 'Clerk could not be reached, so the role was not changed. Try again in a moment.', []]);
    const gone = await withClerk(clerkDown(Object.assign(new Error('Not Found'), { status: 404 })), () => asked('user-role', role));
    assert.deepEqual([gone.status, gone.wrote], [404, []]);
    const seen = [];
    const yes = await withClerk((name, a) => { seen.push([name, a]); return { data: [{ organization: { id: 'org_a' } }] }; }, () => asked('user-role', role));
    assert.deepEqual([yes.status, seen[0]], [200, ['getOrganizationMembershipList', { userId: 'user_other', limit: 500 }]], 'REGRESSION: a member of more than ten organizations refused');
    const invite = await withClerk(clerkDown(), () => asked('users', { method: 'POST', body: { action: 'invite', invites: [{ email: 'new@x.test', name: 'New' }] }, rows: { users: [ME] } }));
    assert.deepEqual([invite.status, invite.body.error, invite.wrote], [424, 'Clerk could not be reached, so no invitation was sent. Try again in a moment.', []], 'REGRESSION: each resend failing one by one as a duplicate');
    const NOT_REVOKED = 'Clerk could not be reached, so nothing was revoked. Try again in a moment.';
    const revoke = { method: 'POST', body: { action: 'revoke-invite', email: 'in@x.test' }, rows: { users: [] } };
    const unread = await withClerk(clerkDown(), () => asked('users', revoke));
    assert.deepEqual([unread.status, unread.body.error, unread.wrote], [424, NOT_REVOKED, []]);
    let first = 0;
    const listOnly = await withClerk(() => { if (!first++) down(); return { data: [] }; }, () => asked('users', revoke));
    assert.deepEqual([listOnly.status, listOnly.body.error], [424, NOT_REVOKED], 'REGRESSION: "no pending invitation" over a list nobody read');
    let calls = 0;
    const second = await withClerk(() => { if (calls++) down(); return { data: [] }; }, () => asked('users', revoke));
    assert.deepEqual([second.status, second.body.error, calls], [424, NOT_REVOKED, 2], 'none pending, and whether they accepted not known');
});

// ── The logged email ──
const HOOK = 'whsec_' + Buffer.from('outside').toString('base64');
const INBOX = { RESEND_INBOUND_SECRET: HOOK, BCC_SECRET: 'bcc', INBOUND_DOMAIN: 'in.test', RESEND_API_KEY: 're_test' };
const orgBox = 'log-org_a-' + createHmac('sha256', 'bcc').update('org_a').digest('hex').slice(0, 16) + '@in.test';
const inbound = async (provider, contacts = []) => {
    const body = JSON.stringify({ type: 'email.received', data: { email_id: 'em_1', from: 'rep@x.test', to: [orgBox], subject: 'Hello' } });
    const ts = Math.floor(Date.now() / 1000);
    const headers = { 'svix-id': 'msg_1', 'svix-timestamp': String(ts), 'svix-signature': 'v1,' + createHmac('sha256', Buffer.from('outside')).update('msg_1.' + ts + '.' + body).digest('base64') };
    const signals = [];
    const r = await withFetch(async (url, init = {}) => { signals.push(init.signal); return provider(String(url)); }, () => asked('email-inbound', { method: 'POST', body, headers, env: INBOX, rows: { users: [], contacts } }));
    assert.ok(signals.every((s) => s instanceof AbortSignal), 'each read bounded');
    return r;
};
test('OR7 a logged email the provider would not hand over is asked for again, never answered as taken; one it says is not there is — RUN', async () => {
    for (const status of [401, 403, 408, 429, 500, 503]) {
        const r = await inbound(() => answerOf(status, {}));
        assert.deepEqual([r.status, r.body.error, r.wrote], [503, 'The message could not be read from the email provider. Send it again.', []], `REGRESSION: ${status}: the email taken, and lost`);
    }
    assert.equal((await inbound(() => { throw new Error('timeout'); })).status, 503);
    assert.equal((await inbound(() => answerOf(404, {}))).status, 200, 'no such message: never sent again for good');
    // Its header recipients in the raw message alone: that download failing is the message unread.
    const full = (raw) => (url) => (url.includes('api.resend.com') ? answerOf(200, { id: 'em_1', to: [], headers: {}, text: 'Hi', raw: { download_url: 'https://raw.test/x' } }) : raw());
    const sender = [{ id: 'c1', orgId: 'org_a', email: 'rep@x.test', firstName: 'Rep', lastName: 'X' }];
    for (const raw of [() => answerOf(503, ''), () => { throw new Error('timeout'); }]) for (const contacts of [[], sender]) {
        const r = await inbound(full(raw), contacts);
        assert.deepEqual([r.status, r.wrote], [503, []], 'REGRESSION: filed on nobody, or on its sender, because whom it was sent to was not read');
    }
    for (const raw of [() => answerOf(404, ''), () => answerOf(200, 'To: nobody@else.test\r\n\r\nHi')]) assert.equal((await inbound(full(raw))).status, 200);
});
test('OR8 the address tab: a row that could not be read is said as that, and the org\'s address still comes — RUN', async () => {
    (await fn('_lib')).invalidateRoster();
    const get = (users) => asked('email-inbound', { method: 'GET', env: INBOX, rows: (op) => (op.table === 'users' ? users() : []) }, 'User');
    const bad = await get(down);
    assert.deepEqual([bad.status, bad.body], [200, { address: orgBox, myAddress: null, myAddressUnread: true, configured: true }]);
    const none = await get(() => []);
    assert.deepEqual(none.body, { address: orgBox, myAddress: null, configured: true }, 'no row is still no row');
    assert.match((await get(() => [ME])).body.myAddress, /^me-usr_me-[0-9a-f]{16}@in\.test$/);
});

// ── Reads a write waits on ──
test('OR9 an app requested by a member who cannot be read is not stored with no name; a customer\'s key that cannot be looked up is the site\'s failure — RUN', async () => {
    const r = await asked('integration-requests', { method: 'POST', body: { appId: 'quickbooks', note: '' }, rows: (op) => (op.table === 'users' ? down() : []) });
    assert.deepEqual([r.status, r.wrote], [500, []], JSON.stringify(r.body));
    const key = { method: 'GET', qs: { resource: 'accounts' }, headers: { authorization: 'Bearer spt_live_' + 'a1'.repeat(32) } };
    const api = await asked('public-api', { ...key, rows: (op) => (op.table === 'api_keys' ? down() : []) });
    assert.deepEqual([api.status, api.body], [500, { error: 'Internal server error.' }]);
    assert.equal((await asked('public-api', { ...key, rows: {} })).status, 401, 'no such key is still refused');
});
test('OR10 an event\'s rules not read are asked for once more; a job that read them hands its own for that, held to the org, the event and those on; the rules as they stand first — RUN', async () => {
    const { dispatchAutomations } = await fn('dispatch-automations');
    const rule = (id, over = {}) => ({ id, orgId: 'org_a', name: id, active: true, triggerEvent: 'task.overdue', conditions: [], actions: [{ type: 'create_task', params: { title: id } }], ...over });
    const fired = async (read, opts) => {
        let reads = 0; G.ops = []; G.sql = true;
        G.rows = (op) => (op.table === 'automations' && op.kind === 'select' ? read(++reads) : []);
        await dispatchAutomations('org_a', 'task.overdue', { id: 't1', title: 'T' }, opts); G.sql = false;
        return { reads, titles: G.ops.filter((o) => o.kind === 'insert' && o.table === 'tasks').map((o) => o.given.title), count: G.ops.find((o) => o.kind === 'update' && o.table === 'automations') };
    };
    const once = await fired((n) => (n === 1 ? down() : [rule('r1')]));
    assert.deepEqual([once.reads, once.titles], [2, ['r1']], 'REGRESSION: an event happens once, and its rules never ran');
    assert.match(once.count.sql().text, /"run_count" = coalesce\("automations"\."run_count", 0\) \+ 1/, 'counted where it stands: two events at once are two');
    const never = await fired(down);
    assert.deepEqual([never.reads, never.titles], [2, []], 'twice, then said');
    const handed = await fired(down, { rules: [rule('mine'), rule('off', { active: false }), rule('other', { triggerEvent: 'task.completed' }), rule('theirs', { orgId: 'org_b' })] });
    assert.deepEqual([handed.reads, handed.titles], [1, ['mine']], 'REGRESSION: another org\'s rule run on this org\'s event');
    assert.deepEqual((await fired(() => [], { rules: [rule('mine')] })).titles, [], 'REGRESSION: a rule turned off since the job began still runs');
    assert.deepEqual((await fired((n) => (n === 1 ? down() : [rule('r1')]), { rules: 'x' })).titles, ['r1'], 'no list handed: asked again');
});

test('OR17 the callers a warm function remembers: 500 of them, the oldest let go first, and nobody\'s row never kept — RUN', async () => {
    const { resolveCaller } = await fn('_lib');
    const asks = async (id, rows = [{ id: 'usr_' + id, name: id }]) => { G.ops = []; G.rows = { users: rows }; await resolveCaller('user_' + id, 'org_cache'); return G.ops.length; };
    for (let i = 0; i < 500; i++) await asks('n' + i);
    assert.equal(await asks('n499'), 0, 'remembered');
    await asks('n500');
    assert.deepEqual([await asks('n499'), await asks('n0')], [0, 1], 'REGRESSION: a warm function keeps every caller it ever read');
    assert.deepEqual([await asks('nobody', []), await asks('nobody', [])], [1, 1]);
});

// ── The lead model ──
const LEADS = Array.from({ length: 24 }, (_, i) => ({ id: 'l' + i, orgId: 'org_a', firstName: 'A', lastName: 'B', email: i % 2 ? 'a@x.test' : '', company: i % 3 ? 'C' : '', status: i % 2 ? 'Converted' : 'Dead', source: i % 2 ? 'Web' : 'Event' }));
const RULES = { predictive: { enabled: true, minClosedRecords: 1 } };
// storeModel: what the model's write answers; reread: the settings row read after it failed; leadFails(n): the nth lead write.
const leadRows = ({ storeModel = () => [{ id: 's' }], reread = () => [], leadFails = () => false, orgs = ['org_a'] } = {}) => {
    let settingsReads = 0, writes = 0;
    return (op) => {
        if (op.table === 'leads' && op.kind === 'select') return Object.keys(op.fields || {}).join() === 'orgId' ? orgs.map((orgId) => ({ orgId })) : LEADS;
        if (op.table === 'leads' && op.kind === 'update') { if (leadFails(++writes)) down(); return []; }
        if (op.table === 'settings' && op.kind === 'select') return settingsReads++ ? reread(op) : [{ id: 's', extra: { leadScoring: RULES }, asRead: '{}' }];
        if (op.table === 'settings' && op.kind === 'update') return storeModel(op);
        return [];
    };
};
// The token the model's write put on the row, as sent.
const tokenSent = () => G.ops.find((o) => o.kind === 'update' && o.table === 'settings').sql().params.map((p) => { try { return JSON.parse(p); } catch { return null; } }).find((p) => typeof p?.leadScoring === 'string').leadScoring;
const scored = async (over) => { const { scoreOrg } = await fn('score-leads-batch'); G.ops = []; G.sql = true; G.rows = leadRows(over); let r; try { r = await scoreOrg('org_a', { force: true }); } finally { G.sql = false; } return { ...r, tried: G.ops.filter((o) => o.kind === 'update' && o.table === 'leads').length }; };
test('OR11 a lead model whose write failed: landed all the same, it is trained; not, training failed and the leads scored by the rules that stand; not known, the run fails — RUN', async () => {
    const fine = await scored();
    assert.deepEqual([fine.modelTrained, fine.reason, fine.leadsUpdated, fine.leadsFailed], [true, null, 24, 0]);
    // The write's own token, read back off the row, says it landed.
    const landed = await scored({ storeModel: down, reread: () => [{ extra: { revs: { leadScoring: tokenSent() } } }] });
    assert.deepEqual([landed.modelTrained, landed.reason], [true, null], 'REGRESSION: a model that was stored said as failed');
    const not = await scored({ storeModel: down, reread: () => [{ extra: { revs: { leadScoring: 'another' } } }] });
    assert.deepEqual([not.modelTrained, not.reason, not.leadsUpdated, 'model' in not.leadScoring.predictive], [false, 'training-failed', 24, false]);
    await assert.rejects(scored({ storeModel: down, reread: down }), /the model may have been stored/);
    assert.equal(G.ops.filter((o) => o.kind === 'update' && o.table === 'leads').length, 0, 'no lead scored by a model nobody knows is there');
});
test('OR12 a lead whose score could not be written is counted, the rest scored; a whole group of them ends the org\'s run; Train now says so; the night is a 500 with its counts — RUN', async () => {
    const some = await scored({ leadFails: (n) => n % 4 === 0 });
    assert.deepEqual([some.leadsUpdated, some.leadsFailed, some.tried, some.modelTrained], [18, 6, 24, true]);
    const all = await scored({ leadFails: () => true });
    assert.deepEqual([all.leadsUpdated, all.leadsFailed, all.tried], [0, 20, 20], 'REGRESSION: a database that does not answer asked for every lead');
    const most = await scored({ leadFails: (n) => n !== 20 });
    assert.deepEqual([most.tried, most.leadsUpdated], [24, 1], 'one of the group written: the rest are asked');
    const now = await asked('train-lead-model', { method: 'POST', rows: leadRows({ leadFails: (n) => n === 1 }) });
    assert.deepEqual([now.status, now.body.ok, now.body.leadsFailed, now.body.leadsUpdated], [200, true, 1, 23]);
    const said = trainNowMessage(now.body);
    assert.deepEqual([said.ok, /Some leads' new scores could not be saved — tonight's run scores them again\.$/.test(said.text)], [false, true], said.text);
    assert.equal(trainNowMessage({ ...now.body, leadsFailed: 0 }).ok, true);
    const night = async (over) => { const r = await asked('score-leads-batch', { method: 'POST', env: { JOBS_ENABLED: 'true' }, rows: leadRows(over) }); return [r.status, r.body]; };
    assert.deepEqual(await night({}), [200, { ok: true, orgsProcessed: 1, leadsUpdated: 24, modelsTrained: 1, orgsFailed: 0 }]);
    assert.deepEqual(await night({ leadFails: (n) => n === 1 }), [500, { ok: false, orgsProcessed: 1, leadsUpdated: 23, modelsTrained: 1, orgsFailed: 1 }]);
    assert.deepEqual(await night({ storeModel: down, reread: () => [] }), [500, { ok: false, orgsProcessed: 1, leadsUpdated: 24, modelsTrained: 0, orgsFailed: 1 }], 'REGRESSION: a model not stored, and the heartbeat ok');
});

// ── The screens ──
let built;
const app = () => (built ??= bundleOf(`export { default as HomeTab } from './src/Tabs/HomeTab.jsx';
    export { default as TasksTab } from './src/Tabs/TasksTab.jsx';
    export { default as AppHeader } from './src/components/layout/AppHeader.jsx';
    export { default as ContactRail } from './src/components/rails/ContactRail.jsx';
    export { UsersDetail } from './src/Tabs/settings/people/UsersDetail.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useState } from 'react';`));
const none = () => {};
const KAREN = { id: 'usr_k', name: 'Karen Rep', firstName: 'Karen', lastName: 'Rep', userType: 'User', role: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_k', email: 'k@x.test' };
const READ = Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'settings', 'profile', 'spiffClaims', 'leads'].map((n) => [n, { read: true, error: false }]));
const screenOf = (name, over = {}, props = {}) => {
    page(); globalThis.window.__getClerkToken = async () => 't';
    const B = app(); B.setRequestOrg('org_a');
    const base = { settings: { users: [KAREN], spiffs: [], taskTypes: ['Call'], fiscalYearStart: '' }, loads: READ, activeOrgId: 'org_a', settingsOrgId: 'org_a', currentUser: 'Karen Rep', currentUserId: 'usr_k', userRole: 'User', canSeeAll: false, isMobile: false,
        myProfile: KAREN, myProfileHere: KAREN, myIdHere: 'usr_k', getStageColor: () => ({ text: '#000' }), getKpiColor: () => '#000', calendarEvents: [], calendarConnected: false, calendarLoading: false, calendarError: null, calendarPartial: null, calendarRead: true,
        allPipelines: [], activePipeline: { id: 'new', name: 'New business' }, ...Object.fromEntries(['opportunities', 'visibleAllPipelines', 'visibleOpportunities', 'tasks', 'visibleTasks', 'activities', 'accounts', 'contacts', 'leads', 'spiffClaims', 'coachingNotes', 'stages', 'railStack', 'orgMemberships'].map((k) => [k, []])) };
    const value = new Proxy({ ...base, ...over }, { get(t, k) { if (k in t) return t[k]; if (typeof k === 'string' && /^(set|handle|show|load|add|export|soft|complete|fetch|drop|retry|open)/.test(k)) return none; return undefined; } });
    return mount(() => createElement(B.AppProvider, { value }, createElement(B[name], props)), { nodeOf: () => ({ getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, width: 0 }), contains: () => false, focus() {}, scrollIntoView() {}, children: [], querySelector: () => null }) });
};
const PARTIAL = failedCalendarsSaid([{ provider: 'google', scope: 'org', reconnect: true }]);
test('OR13 Home and the Tasks calendar say which calendar could not be read, beside what the others hold, with Try again — and never "nothing", "Synced" or "0 meetings" over it — PRESSED', () => {
    let asks = 0; const fetchCalendarEvents = () => { asks++; };
    const home = (over) => screenOf('HomeTab', { calendarConnected: true, ...over }).text();
    assert.ok(home({ calendarPartial: PARTIAL }).includes(PARTIAL) && home({ calendarPartial: PARTIAL }).includes('No meetings today in the calendars that were read'), 'REGRESSION: "no meetings today" over a calendar nobody read');
    assert.ok(home({}).includes('Calendar connected — no meetings today') && home({}).includes('Nothing scheduled in the next 7 days.') && !home({}).includes('could not be read') && !home({}).includes('Try again'));
    const at = screenOf('HomeTab', { calendarConnected: true, calendarPartial: PARTIAL, fetchCalendarEvents });
    assert.ok(at.text().includes('Nothing else in the next 7 days in the calendars that were read.') && !at.text().includes('Nothing scheduled'));
    at.press(at.button('Try again')); assert.equal(asks, 1, 'the words say to: so the screen can');
    assert.ok(!home({ calendarPartial: PARTIAL, calendarLoading: true }).includes('Try again'), 'one read at a time');
    const tasks = (over) => { page(); return screenOf('TasksTab', { calendarConnected: true, ...over }); };
    const calendarOf = (s) => { s.press(s.one((n) => n.type === 'button' && /^(📅\s*)?Calendar$/.test(s.textOf(n).trim()), 'the calendar view')); return s.text(); };
    const t = tasks({ calendarPartial: PARTIAL, fetchCalendarEvents }), unread = calendarOf(t), read = calendarOf(tasks({}));
    assert.ok(unread.includes(PARTIAL) && !unread.includes('Synced') && !unread.includes('0 meeting'), 'REGRESSION: "Synced", "0 meetings", over a calendar nobody read');
    t.press(t.button('Try again')); assert.equal(asks, 2);
    assert.ok(!calendarOf(tasks({ calendarError: 'Down.' })).includes('0 meeting'));
    const d = new Date(), today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const some = calendarOf(tasks({ calendarPartial: PARTIAL, calendarEvents: [{ id: 'e1', summary: 'Standup', start: { date: today }, end: { date: today } }] }));
    assert.ok(some.includes('1 meeting') && !some.includes('0 meeting'), 'REGRESSION: a day\'s meetings that were read are left out');
    assert.ok(read.includes('Synced') && read.includes('0 meeting') && !read.includes('could not be read') && !read.includes('2m ago'), 'no time of a sync nobody recorded');
});
const headerOf = async (over, answers) => {
    const got = []; let n = 0;
    globalThis.fetch = async (url) => { got.push(String(url)); return String(url).includes('email-inbound') ? answers[Math.min(n++, answers.length - 1)] : answerOf(200, {}); };
    const s = screenOf('AppHeader', { clerkUser: { emailAddresses: [] }, ...over }, { showProfilePanel: true, setShowProfilePanel: none, profileForm: {}, setProfileForm: none, myProfile: KAREN, setMyProfile: none, notifications: [], setGlobalSearch: none, setShowSearchResults: none, setShowNotifications: none, globalSearch: '' });
    return { s, asks: () => got.filter((u) => u.includes('email-inbound')).length };
};
test('OR14 the profile panel: the calendar line, and an address that could not be read said as that, with Try again asking once more — PRESSED', async () => {
    const was = globalThis.fetch;
    try {
        const cal = await headerOf({ calendarConnected: true, calendarPartial: PARTIAL }, [answerOf(200, {})]);
        cal.s.press(cal.s.one((n) => n.type === 'button' && /Calendar$/.test(cal.s.textOf(n).trim()), 'Calendar'));
        assert.ok(cal.s.text().includes(PARTIAL) && cal.s.text().includes('No events in the next 7 days in the calendars that were read.') && !cal.s.text().includes('nothing will appear on Home'));
        const some = await headerOf({ calendarConnected: true, calendarPartial: PARTIAL, calendarEvents: [{ id: 'e1', start: { date: '2099-01-01' } }] }, [answerOf(200, {})]);
        some.s.press(some.s.one((n) => n.type === 'button' && /Calendar$/.test(some.s.textOf(n).trim()), 'Calendar'));
        assert.ok(some.s.text().includes('1 event in the next 7 days in the calendars that were read.'));
        for (const [first, words] of [[answerOf(200, { configured: true, address: orgBox, myAddress: null, myAddressUnread: true }), 'Your address could not be read just now.'], [answerOf(500, { error: 'Internal server error' }), 'Could not load your address — ']]) {
            const h = await headerOf({}, [first, answerOf(200, { configured: true, address: orgBox, myAddress: 'me-usr_k-1@in.test' })]);
            h.s.press(h.s.one((n) => n.type === 'button' && /Email logging$/.test(h.s.textOf(n).trim()), 'Email logging')); await h.s.turns(8);
            assert.ok(h.s.text().includes(words) && !h.s.text().includes('no roster row'), h.s.text().slice(0, 600));
            assert.equal(h.asks(), 1);
            h.s.press(h.s.button('Try again')); await h.s.turns(8);
            assert.ok(h.asks() === 2 && h.s.text().includes('me-usr_k-1@in.test'), 'REGRESSION: a read that failed stood until a reload');
        }
        const noRow = await headerOf({}, [answerOf(200, { configured: true, address: orgBox, myAddress: null })]);
        noRow.s.press(noRow.s.one((n) => n.type === 'button' && /Email logging$/.test(noRow.s.textOf(n).trim()), 'Email logging')); await noRow.s.turns(8);
        assert.ok(noRow.s.text().includes('no roster row') && !noRow.s.text().includes('Try again'));
    } finally { globalThis.fetch = was; }
});
test('OR15 a new contact whose duplicate check could not be made is saved, and said to be unchecked — once it is made, in the org that asked — PRESSED', async () => {
    const was = globalThis.fetch;
    const create = async (check, { made = { id: 'c_new' }, switchTo = null } = {}) => {
        const st = { sent: [], notices: [] };
        globalThis.fetch = async () => check();
        const s = screenOf('ContactRail', { contactRailId: 'new', contactRailMode: 'new', contactModalError: null, contactModalSaving: false, escapeBlocked: () => false, userRole: 'Admin', canSeeAll: true,
            setPressNotices: (f) => { st.notices = f(st.notices); }, handleSaveContact: async (d) => { st.sent.push(d.firstName); if (switchTo) app().setRequestOrg(switchTo); return made ? { made } : { unproven: true }; } });
        s.type(s.field('First Name *'), 'Eve'); s.type(s.field('Last Name *'), 'Stone');
        s.press(s.button('Create Contact')); await s.turns(10);
        app().setRequestOrg('org_a');
        return st;
    };
    try {
        for (const [check, why] of [[() => answerOf(500, { error: 'Internal server error' }), 'Internal server error'], [() => { throw new TypeError('Failed to fetch'); }, 'The server could not be reached.']]) {
            const st = await create(check);
            assert.deepEqual([st.sent, st.notices.map((n) => n.title)], [['Eve'], ['Eve Stone']], 'REGRESSION: a check not made passed for "no duplicates"');
            assert.ok(st.notices[0].words.startsWith('Saved, but it was not checked for duplicates — ') && st.notices[0].words.includes(why), st.notices[0].words);
        }
        assert.deepEqual((await create(() => answerOf(200, { duplicates: [], related: [] }))).notices, []);
        assert.deepEqual((await create(() => answerOf(500, {}), { made: null })).notices, [], 'not known to be saved: not said to be');
        assert.deepEqual((await create(() => answerOf(500, {}), { switchTo: 'org_b' })).notices, []);
    } finally { globalThis.fetch = was; }
});
test('OR16 Settings → Users: a sync with members Clerk did not hand over says how many — in its words, and beside the drift — PRESSED', async () => {
    const was = globalThis.fetch;
    const counts = { clerkMembers: 3, unread: 0, created: 0, updated: 0, unchanged: 3, skipped: 0, nameDrift: 0, dbOnly: 0 };
    const users = async (c) => {
        globalThis.fetch = async (url) => (String(url).includes('users-sync') ? answerOf(200, { success: true, counts: { ...counts, ...c } }) : answerOf(200, { users: [KAREN], invitations: [] }));
        const s = screenOf('UsersDetail', { userRole: 'Admin' }, { settings: { users: [KAREN] }, onBack() {} }); await s.turns(12); return s;
    };
    try {
        const s = await users({ unread: 2, dbOnly: 1 });
        assert.ok(s.text().includes('1 here not in Clerk · 2 not checked'), s.text().slice(0, 500));
        s.press(s.button('Reconcile')); await s.turns(12);
        assert.ok(s.text().includes('2 not checked: Clerk could not be read for them — sync again in a moment'), s.text().slice(0, 900));
        const only = (await users({ unread: 2 })).text();
        assert.ok(only.includes('Not fully checked against Clerk') && only.includes('2 not checked') && !only.includes('Out of sync'), 'REGRESSION: a check nobody could make looks like a roster in step');
        const none = (await users({})).text(); assert.ok(!none.includes('Clerk') || !/Not fully checked|Out of sync/.test(none));
        const fine = await users({ dbOnly: 1 });
        assert.ok(fine.text().includes('Out of sync with Clerk') && !fine.text().includes('not checked')); fine.press(fine.button('Reconcile')); await fine.turns(12);
        assert.ok(!fine.text().includes('not checked'));
    } finally { globalThis.fetch = was; }
});
