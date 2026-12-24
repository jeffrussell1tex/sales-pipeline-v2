// tests/page-version.test.mjs — THE GUARD: a page of another version saves nothing, is told so once, and reads on (state §0.450; guide §18b263; Jeff, 15 Dec, Q104 A).
//   PV1  the rule: which requests are refused; which answers of the static file name another version
//   PV2  the door: the real verifyAuth, from the sign-in and from its cache; a refused sign-in keeps its own words
//   PV3  every endpoint a member writes through: 412 in words before any statement
//   PV4  the public ones are never asked
//   PV5  dbFetch names the version, tells App of a 412, and the save says it as any refusal
//   PV6  the page brought back to the front: once, only for another version, never after it was taken off
//   PV7  the notice: one, with Reload, which alone reloads — DRAWN
//   PV8  one number, one use of 412, one reader of it
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { ask, load, functionFiles, sourceOf, ROOT } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { PAGE_VERSION, PAGE_VERSION_HEADER, OLD_PAGE, OLD_PAGE_WORDS, oldPageRefusal, isOtherVersion } from '../src/utils/pageVersion.js';
import { dbFetch, dbWrite, watchPage } from '../src/utils/storage.js';
import { withReload, pressNoticeOf } from '../src/utils/pressNotice.js';

const G = globalThis.__gates, THIS = String(PAGE_VERSION), OTHER = String(PAGE_VERSION + 1), OLDER = String(PAGE_VERSION - 1);
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8').replace(/\r\n/g, '\n');
const WRITES = ['POST', 'PUT', 'PATCH', 'DELETE'];

test('PV1 the rule', () => {
    const at = (httpMethod, headers) => oldPageRefusal({ httpMethod, headers });
    for (const m of [...WRITES, undefined]) for (const v of [OTHER, OLDER, 'abc', `${THIS}, ${THIS}`]) assert.deepEqual(at(m, { 'x-page-version': v }), { error: OLD_PAGE_WORDS, status: OLD_PAGE }, `${m} ${v}`);
    assert.equal(at('PUT', { 'X-Page-Version': OTHER })?.status, 412, 'the header in either case');
    for (const m of ['GET', 'HEAD', 'OPTIONS']) assert.equal(at(m, { 'x-page-version': OTHER }), null, 'REGRESSION: a screen empties');
    for (const h of [{}, undefined, null, { 'x-page-version': '' }, { 'x-page-version': THIS }]) assert.equal(at('PUT', h), null, 'REGRESSION: a proxy that strips the header stops every save');
    assert.equal(oldPageRefusal(undefined), null);
    assert.deepEqual([{ version: PAGE_VERSION }, { version: PAGE_VERSION + 1 }, { version: PAGE_VERSION - 1 }, { version: '9' }, {}, null, '<html>'].map(isOtherVersion), [false, true, true, false, false, false, false]);
});

test('PV2 the door: a signed-in write of another version is refused, from the cache too; a read passes; no sign-in keeps its words', async () => {
    const { verifyAuth } = await import(new URL('netlify/functions/auth.mjs', ROOT).href);
    const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const jwt = `${part({ alg: 'RS256' })}.${part({ sub: 'user_me', exp: Date.now() / 1000 + 600 })}.sig`;
    const as = (httpMethod, version, more = {}) => verifyAuth({ httpMethod, headers: { authorization: `Bearer ${jwt}`, ...(version ? { 'x-page-version': version } : {}) }, ...more });
    G.verifyToken = async () => ({ sub: 'user_me', sts: 'active', o: { id: 'org_a', rol: 'member' } });
    G.rows = { users: [{ id: 'usr_me', role: 'User', active: true, orgId: 'org_a', profile: {} }] };
    try {
        assert.equal((await as('PUT', OTHER)).status, OLD_PAGE);
        G.ops = [];
        assert.equal((await as('PUT', OTHER)).error, OLD_PAGE_WORDS, 'REGRESSION: an answer from the cache is not asked');
        assert.equal(G.ops.length, 0, 'it was the cache\'s');
        for (const [m, v] of [['GET', OTHER], ['PUT', THIS], ['PUT', null]]) assert.equal((await as(m, v)).userId, 'user_me', `${m} ${v}`);
        assert.equal((await as('PUT', OTHER, { body: '{"name":"a\\u0000"}' })).status, OLD_PAGE);
        assert.equal((await verifyAuth({ httpMethod: 'PUT', headers: { 'x-page-version': OTHER } })).status, 401, 'signed out: said as that');
    } finally { G.verifyToken = null; }
});

// Functions a member signs in to that take no write; every other must refuse one. (email-inbound's POST is the mail service's: PV4.)
const NO_WRITE = ['ai-models', 'calendar-events', 'clerk-mfa-status', 'holidays', 'job-status'];
test('PV3 every endpoint: a write of another version is a 412 in words, before any statement', async () => {
    const none = [];
    for (const f of functionFiles().filter((n) => !['auth', 'email-inbound'].includes(n) && /\bverifyAuth\(/.test(sourceOf(n)))) {
        const h = await load(f); let refused = 0;
        for (const method of WRITES) {
            let res; await ask(async (e, c) => (res = await h(e, c)), f, { method, qs: { id: 'x1' }, body: { id: 'x1' }, headers: { 'x-page-version': OTHER } }, 'Admin');
            if (res.statusCode === 405) continue;
            assert.equal(res.statusCode, OLD_PAGE, `${f} ${method}: ${res.body}`);
            assert.equal(JSON.parse(res.body).error, OLD_PAGE_WORDS, `${f} ${method}`);
            assert.equal(G.ops.length, 0, `REGRESSION: ${f} ${method} asked the database before it refused`);
            refused++;
        }
        if (!refused) none.push(f);
    }
    assert.deepEqual(none, NO_WRITE, 'a function that refuses no write of an old page: it takes none, or it does not ask verifyAuth first');
});

test('PV4 the public ones are never asked: the web form answers a page of any version', async () => {
    const h = await load('lead-intake'), said = async (headers) => { let res; await ask(async (e) => (res = await h(e)), 'lead-intake', { method: 'POST', body: {}, headers }, null); return [res.statusCode, res.body]; };
    assert.deepEqual(await said({ 'x-page-version': OTHER }), await said({}));
    for (const f of ['lead-intake', 'public-api', 'dispatch-status', 'calendar-oauth-callback', ...functionFiles().filter((n) => /withHeartbeat\(/.test(sourceOf(n)))]) assert.doesNotMatch(sourceOf(f), /\bverifyAuth\(|oldPageRefusal/, f);
});

const net = (answer) => { const seen = []; globalThis.fetch = async (url, init) => { seen.push([url, init]); return answer(url); }; return seen; };
test('PV5 dbFetch: every request names the version; a 412 is told to App and said beside its press as any refusal', async () => {
    page(); let said = 0; const off = watchPage(() => said++);
    try {
        const seen = net(() => new Response('{}'));
        await dbFetch('/x', { method: 'PUT', headers: { [PAGE_VERSION_HEADER]: '0' } });
        assert.equal(seen[0][1].headers[PAGE_VERSION_HEADER], THIS, 'over whatever the caller names');
        net(() => new Response('{"error":"x"}', { status: 409 })); await dbFetch('/x'); assert.equal(said, 0);
        net(() => new Response(JSON.stringify({ error: OLD_PAGE_WORDS }), { status: OLD_PAGE }));
        const r = await dbWrite('/x', { method: 'PUT' });
        assert.deepEqual([r.ok, r.unknown, r.landed, r.error], [false, false, false, OLD_PAGE_WORDS], 'a refusal that wrote nothing');
        assert.equal(said, 1);
    } finally { off(); }
    assert.equal((await dbFetch('/x')).status, OLD_PAGE, 'nobody watching: nothing thrown');
    assert.equal(said, 1);
});

test('PV6 back to the front: another version is said once; this one, a page of HTML, a failed read, a hidden page or a watch taken off says nothing', async () => {
    const at = page(); let said = 0; const turns = async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r)); };
    const back = async (state = 'visible') => { document.visibilityState = state; at.fire('visibilitychange'); await turns(); };
    let off = watchPage(() => said++);
    net(() => { throw new TypeError('Failed to fetch'); }); await back();
    for (const a of ['<!doctype html>', `{"version":${THIS}}`]) { net(() => new Response(a)); await back(); }
    net(() => new Response(`{"version":${OTHER}}`, { status: 404 })); await back();
    let seen = net(() => new Response(`{"version":${OTHER}}`)); await back('hidden');
    assert.deepEqual([said, seen.length], [0, 0]);
    at.fire('visibilitychange'); await back(); await back();
    assert.equal(said, 1, 'REGRESSION: said at every return');
    assert.deepEqual([seen[0][0], seen[0][1].cache], ['/page-version.json', 'no-store']);
    off(); off = watchPage(() => said++);
    document.visibilityState = 'visible'; at.fire('visibilitychange'); off(); await turns();
    assert.equal(said, 1, 'REGRESSION: said after the watch was taken off'); assert.equal(at.listening('visibilitychange'), 0);
});

test('PV7 the notice: one, beside the others, with Reload; nothing else reloads', () => {
    const other = pressNoticeOf('A deal', 'x'), one = withReload([other]);
    assert.deepEqual([one.length, one[0], withReload(one) === one, withReload(undefined).length], [2, other, true, 1]);
    const { ModalLayer, AppProvider } = bundleOf(`export { default as ModalLayer } from './src/components/layout/ModalLayer.jsx';\nexport { AppProvider } from './src/AppContext.jsx';`);
    page(); let reloads = 0; window.location = { reload: () => reloads++ };
    const none = () => {}, app = new Proxy({ recordWait: [], tasks: [], activities: [], accounts: [], contacts: [], opportunities: [], taskDueQueue: [], taskReminderQueue: [], dismissedDueTodayAlerts: [], snoozedDueAlerts: [],
        pressNotices: one, escapeBlocked: () => false, loads: new Proxy({}, { get: () => ({ read: true }) }), settings: { users: [] }, allPipelines: [], activePipeline: { id: 'default' } },
    { get: (o, k) => (k in o ? o[k] : /^(set|handle|on|add|load|show(Undo|Confirm)|get|can)/.test(String(k)) ? none : undefined), has: () => true });
    const drawn = mount(() => createElement(AppProvider, { value: app }, createElement(ModalLayer)));
    const buttons = drawn.all((n) => n.type === 'button' && drawn.textOf(n) === 'Reload');
    assert.equal(buttons.length, 1, 'REGRESSION: told of a new version with nothing to press');
    assert.equal(reloads, 0); buttons[0].props.onClick(); assert.equal(reloads, 1);
});

test('PV8 one number, and 412 means one thing', () => {
    assert.deepEqual(JSON.parse(read('public/page-version.json')), { version: PAGE_VERSION }, 'raise both');
    const listed = [...read('src/utils/pageVersion.js').matchAll(/^\/\/ {3}(\d+) {2}§/gm)].map((m) => Number(m[1]));
    assert.deepEqual(listed, Array.from({ length: PAGE_VERSION }, (_, i) => i + 1), 'each number, once, with the batch that raised it');
    for (const f of readdirSync(new URL('netlify/functions/', ROOT))) assert.doesNotMatch(read(`netlify/functions/${f}`), /\b412\b/, f);
    const src = readdirSync(new URL('src/', ROOT), { recursive: true }).map((f) => `src/${String(f).replaceAll('\\', '/')}`).filter((f) => /\.jsx?$/.test(f));
    assert.deepEqual(src.filter((f) => /\b(OLD_PAGE|PAGE_VERSION_HEADER|X-Page-Version)\b/.test(read(f))).sort(), ['src/utils/pageVersion.js', 'src/utils/storage.js']);
    assert.ok(read('src/App.jsx').includes('    useEffect(() => (activeOrgId ? watchPage(() => setPressNotices(withReload)) : undefined), [activeOrgId, setPressNotices]);'));

});
