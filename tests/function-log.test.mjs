// THE GUARD (state §0.449, guide §18b261; Jeff, 15 Dec, Q106 A): the function log holds no record's values.
//
//   FAULT   what a failure is there: its kind, code, table, column, constraint and place — never its message — RUN
//   LOG     every value a function hands to console is a fault, an id, a count or a word of the code, or named with why
//   ANSWER  every error's own text read outside the log is named with where it goes
//   RUN     a save that fails, a text and an email refused, a job that throws: nothing of the record in the log or the job's row
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import { parse } from '@babel/parser';
import { ask, load, ROOT } from './gates/engine.mjs';
import { signState, NONCE_COOKIE } from '../netlify/functions/_oauthState.mjs';

const G = globalThis.__gates;
const FNS = readdirSync(new URL('netlify/functions/', ROOT)).filter((f) => f.endsWith('.mjs'));
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8').replace(/\r\n/g, '\n');
const { faultOf, codeIn } = await import(new URL('netlify/functions/_faults.mjs', ROOT).href);
// What a run hands to the log, joined as the log joins it (Node's own warnings left out).
const heard = async (run) => {
    const was = { error: console.error, warn: console.warn, log: console.log }, lines = [];
    const take = (...a) => lines.push(a.map((x) => (typeof x === 'string' ? x : x instanceof Error ? `${x.message} ${x.stack}` : JSON.stringify(x))).join(' '));
    Object.assign(console, { error: take, warn: take, log: take });
    try { return { out: await run(), lines: lines.filter((l) => !l.startsWith('(node:')) }; } finally { Object.assign(console, was); }
};
const SECRET = /Ann|private\.example|5550123|Lee Roofing/;
// A failed statement as drizzle hands it on: the values in its message, the driver's row in `detail`.
const failed = () => Object.assign(new Error('Failed query: insert into "accounts" ("name") values ($1)\nparams: Ann Lee,ann@private.example\n    at Ann (file:///Ann.mjs:1:1)'), {
    cause: Object.assign(new Error('invalid input syntax for type integer: "Ann"'), { name: 'NeonDbError', code: '22P02', table: 'accounts', column: 'name', constraint: 'accounts_name_check', detail: 'Failing row contains (Ann Lee, ann@private.example).' }),
});

// ── FAULT ────────────────────────────────────────────────────────────────────
test('FL1 FAULT: the kind, the code, the names and the place of a failure, and nothing its message or detail holds', () => {
    const said = faultOf(failed());
    assert.match(said, /^NeonDbError 22P02 accounts name accounts_name_check at failed function-log\.test\.mjs:\d+ < /);
    assert.doesNotMatch(said, SECRET, 'a line of the message shaped as a place is not one');
    let parsed; try { JSON.parse('Ann Lee'); } catch (e) { parsed = e; }
    assert.match(faultOf(parsed), /^SyntaxError at .*function-log\.test\.mjs:\d+/);
    // The code wherever it is: the driver's own (no wrapper), a dropped connection under it, a service's status, Clerk's two.
    const bare = (e) => faultOf(e).split(' at ')[0];
    assert.deepEqual([
        bare(failed().cause),
        bare(Object.assign(new Error('Failed query'), { cause: Object.assign(new Error('Error connecting'), { name: 'NeonDbError', sourceError: new TypeError('fetch failed', { cause: Object.assign(new Error('x'), { code: 'ENOTFOUND' }) }) }) })),
        bare(Object.assign(new Error('Resend API returned 422: ann@private.example'), { status: 422 })),
        bare(Object.assign(new Error('Ann'), { status: 404, errors: [{ code: 'resource_not_found', message: 'Ann' }] })),
        bare(Object.assign(new Error('JWT is expired'), { reason: 'token-expired' })),
        bare(new Error('Ann')),
    ], ['NeonDbError 22P02 accounts name accounts_name_check', 'TypeError ENOTFOUND', 'Error 422', 'Error resource_not_found 404', 'Error token-expired', 'Error']);
    // Three places, our own alone.
    const at = (...frames) => faultOf(Object.assign(new Error('Ann'), { stack: ['Error: Ann', ...frames.map((f) => `    at ${f}`)].join('\n') }));
    assert.equal(at('q (file:///var/task/node_modules/drizzle-orm/session.js:9:1)', 'node:internal/x.js:1:1', 'async save (file:///var/task/netlify/functions/a.mjs:4:2)', 'file:///var/task/b.mjs:5:1', 'async NeonHttpPreparedQuery.execute (/var/task/a.js:12074:20)', 'async NeonHttpSession.batch (/var/task/a.js:12100:20)', 'new C (/var/task/c.js:6:1)', 'd (/var/task/d.js:7:1)'), 'Error at save a.mjs:4 < b.mjs:5 < C c.js:6');
    // A code that is no code is left out; what is no error is named by its type; a chain that loops ends.
    assert.equal(bare(Object.assign(new Error('x'), { code: 'ann@private.example', constraint: 'Lee Roofing' })), 'Error');
    assert.deepEqual([faultOf('Ann Lee'), faultOf(undefined), faultOf(null), faultOf({ code: 'access_denied' }), faultOf({ code: 'Ann Lee' })], ['thrown string', 'thrown undefined', 'thrown null', 'access_denied', '']);
    const loop = new Error('x'); loop.cause = loop;
    assert.match(faultOf(loop), /^Error at /);
    assert.deepEqual([codeIn('{"code":21211,"message":"The number +15550123 is not valid"}'), codeIn('{"name":"validation_error","message":"ann@private.example"}'), codeIn('{"name":"Ann Lee"}'), codeIn('<html>Ann'), codeIn('null')], ['21211', 'validation_error', '', '', '']);
    assert.deepEqual(['{"error":"invalid_grant","error_description":"Ann"}', '{"error":{"code":403,"status":"PERMISSION_DENIED","message":"Ann"}}', '{"error":{"code":"ErrorAccessDenied","message":"Ann"}}', '{"error":"Ann Lee"}'].map(codeIn), ['invalid_grant', 'PERMISSION_DENIED', 'ErrorAccessDenied', '']);
});

// ── LOG ──────────────────────────────────────────────────────────────────────
const kids = (n) => Object.entries(n).filter(([k]) => !/^(loc|start|end|extra|errors|.*Comments)$/.test(k)).flatMap(([, v]) => (Array.isArray(v) ? v : [v])).filter((v) => v && typeof v.type === 'string');
// A value whose last name is one of these is an id, a count or a word of the code.
const SAFE = new Set(['id', 'orgId', 'org', 'userId', 'clerkUserId', 'ownerId', 'emailId', 'targetUserId', 'sid', 'requestId', 'ref',
    'job', 'site', 'JOB', 'EXPORT_JOB', 'kind', 'type', 'alertType', 'triggerEvent', 'provider', 'source', 'signal', 'httpMethod', 'status', 'userRole', 'rawRole', 'APP_USER_ID_PREFIX',
    'length', 'due', 'sent', 'failed', 'skipped', 'judged', 'refused', 'ours', 'unread', 'managerEmails', 'texts', 'orgsFailed', 'orgsProcessed', 'dealsUpdated', 'leadsUpdated', 'modelsTrained', 'judgeFailed']);
const CALLS = new Set(['faultOf', 'codeIn', 'getTableName', 'outcomeOfSend', 'outboundSaid', 'Date.now', 'now.toISOString', 'now.getUTCHours']);
// Named: what a file hands on under another name, and why it is no record's value.
const HELD = {
    '_exportRun.mjs': { key: 'why a run failed, a key of FAILURE_WHY' },
    '_lib.mjs': { label: 'serverErrorBody\'s, the name of the function' },
    '_links.mjs': { key: 'a column\'s name' },
    '_roleGate.mjs': { "APP_ROLES.join(' | ')": 'the six roles' },
    'ai-score.mjs': { "attempts.map((a) => `${a.model}: ${a.outcome.cause}`).join(' · ')": 'each model asked and a cause of aiCall.js' },
    'backup-runs.mjs': { taken: 'when the snapshots removed were taken' },
    'backup.mjs': { key: 'a table\'s key', label: 'a table\'s name in words', u: 'a count', left: 'a count', 'faults.get(table)': 'an SQLSTATE' },
    'calendar-oauth-callback.mjs': { 'verified.why': 'fixed words of _oauthState.mjs' },
    'digest.mjs': { label: 'the digest and the member\'s id', unreadWords: 'the run\'s counts in words' },
    'email-inbound.mjs': { endpoint: 'which of the two reads it was, a word of the code', tried: 'counts and the names of the keys and headers received' },
    'pipeline-alerts.mjs': { label: 'the alert and the deal\'s id', ended: 'outcomeOfSend\'s', summary: 'the run\'s counts in words' },
    'report-prompt.mjs': { 'failed.cause': 'a cause of aiCall.js' },
    'score-deals-batch.mjs': { started: 'a time' },
    'score-leads-batch.mjs': { i: 'a count', started: 'a time', tried: 'a count' },
};
// Every value a file hands to console that is none of the above, as written; and console used any other way.
export function logged(src, held = {}, used = new Set()) {
    const out = [], text = (n) => src.slice(n.start, n.end).replace(/\s+/g, ' ');
    const line = (n) => out.push(`${n.loc.start.line}: ${text(n).slice(0, 100)}`);
    const value = (n) => {
        if (Object.hasOwn(held, text(n))) { used.add(text(n)); return; }
        switch (n.type) {
            case 'StringLiteral': case 'NumericLiteral': return;
            case 'TemplateLiteral': n.expressions.forEach(value); return;
            case 'BinaryExpression': value(n.left); value(n.right); return;
            case 'LogicalExpression': value(n.left); value(n.right); return;
            case 'ConditionalExpression': value(n.consequent); value(n.alternate); return;
            case 'UnaryExpression': if (n.operator !== '!') line(n); return;
            case 'ObjectExpression': n.properties.forEach((p) => { if (p.type !== 'ObjectProperty') { line(p); return; } if (p.computed) value(p.key); value(p.value); }); return;
            case 'Identifier': if (!SAFE.has(n.name)) line(n); return;
            case 'MemberExpression': case 'OptionalMemberExpression': if (n.computed || !SAFE.has(n.property.name)) line(n); return;
            case 'CallExpression': if (text(n.callee) === 'JSON.stringify') n.arguments.forEach(value); else if (!CALLS.has(text(n.callee))) line(n); return;
            default: line(n);
        }
    };
    const walk = (n, up) => {
        if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && !n.callee.computed && n.callee.object.name === 'console') { n.arguments.forEach(value); return; }
        if (n.type === 'Identifier' && n.name === 'console' && !(up?.type === 'ObjectProperty' && up.key === n && !up.computed) || (n.type === 'Identifier' && ['stdout', 'stderr'].includes(n.name))) line(up ?? n);
        kids(n).forEach((k) => walk(k, n));
    };
    walk(parse(src, { sourceType: 'module' }).program);
    return out;
}
test('FL2 LOG: every value a function hands to the log is a fault, an id, a count or a word of the code — or named with why', () => {
    const found = [], stale = [];
    for (const f of FNS) {
        const used = new Set();
        found.push(...logged(read(`netlify/functions/${f}`), HELD[f], used).map((l) => `${f}:${l}`));
        stale.push(...Object.keys(HELD[f] ?? {}).filter((k) => !used.has(k)).map((k) => `${f}: ${k}`));
    }
    assert.deepEqual(found, [], 'handed to the function log: log faultOf(error), an id or a count (guide §18b261)');
    assert.deepEqual(stale, [], 'named and no longer there');
    assert.ok(FNS.length >= 130, `the walk found ${FNS.length}`);
    // What a function imports from src/ logs nothing: the two files there that do are the screens' own.
    assert.deepEqual(readdirSync(new URL('db/', ROOT)).filter((f) => /\.(ts|js)$/.test(f) && /\bconsole\b/.test(read(`db/${f}`))), [], 'the database\'s own modules log nothing');
    const src = readdirSync(new URL('src/utils/', ROOT)).filter((f) => /\bconsole\.\w+\(/.test(read(`src/utils/${f}`).replace(/^\s*\/\/.*$/gm, '')));
    assert.deepEqual(src, ['listLoads.js', 'storage.js']);
    for (const f of FNS) assert.doesNotMatch(read(`netlify/functions/${f}`), /from '\.\.\/\.\.\/src\/utils\/(listLoads|storage)\.js'/, f);
    // The scan sees each way a value has gone there.
    const seen = (code) => logged(code).length;
    for (const code of ["console.error('x', e.message)", "console.error('x', e)", 'console.error(`x ${e?.stack}`)', "console.warn('x', e?.cause?.message || e?.message)", "console.log('x ' + user.email)", "console.log(JSON.stringify({ to: a.to }))", "console.log(JSON.stringify(call.input))",
        "console.error('x', ...parts)", "p.catch(console.error)", "const { log } = console;", "console['log'](x)", 'process.stdout.write(x)', "console.log({ ...row })", "console.log(ok ? row.name : row.id)", "console.log(String(e))", 'console.log(row[k])', 'console.log({ [row.email]: 1 })']) assert.equal(seen(code) > 0, true, code);
    for (const code of ["console.error('x', faultOf(e))", "console.log(`x ${row.id} ${rows.length}`)", "console.log('x', JSON.stringify({ n: a.length }))", "console.error('x' + ok ? 'a' : 'b')"]) assert.deepEqual(logged(code), [], code);
});

// ── ANSWER ───────────────────────────────────────────────────────────────────
// An error's own text read where it is not logged: how many times in each file, and where it goes. A new one is a refusal of ours
// in fixed words, or it is faultOf's.
const TEXT = {
    '_faults.mjs': [2, 'faultOf\'s own: the places after the message, never the message'],
    '_jobDispatch.mjs': [1, 'the site\'s own call to itself: its address, no record'],
    '_lib.mjs': [3, 'an owner shared by two names, answered to the caller; Postgres\'s text read for a constraint\'s name'],
    'dispatch-automations.mjs': [5, 'a refusal of ours (`said`) and an action\'s own words for it (`reason`), on the rule\'s own run'],
    'dispatch-plan-visits.mjs': [1, 'why a visit was skipped, as the member typed it, on the org\'s own audit row'],
    'report-deliveries.mjs': [1, 'a refusal of ours, on the delivery\'s own row'],
    'settings.mjs': [1, 'a refusal of ours'],
    'train-lead-model.mjs': [1, 'our words for why no model was made, on the org\'s own audit row'],
    'users.mjs': [6, 'a refusal of ours or Clerk\'s, answered to the Admin who pressed'],
};
export function textsRead(src) {
    const out = [], text = (n) => src.slice(n.start, n.end).replace(/\s+/g, ' ');
    const name = (n) => (/^(Optional)?MemberExpression$/.test(n?.type) && !n.computed ? n.property.name : null);
    const taken = (pattern) => pattern.properties.filter((p) => ['message', 'stack', 'detail'].includes(p.key?.name)).forEach((p) => out.push(text(p)));
    const walk = (n, caught) => {
        if (n.type === 'CallExpression' && n.callee.object?.name === 'console') return;
        // A catch's error, and that of `.catch((e) => …)`; an error held by another (`x.cause`), a settled promise's (`r.reason`).
        const param = n.type === 'CatchClause' ? n.param : n.type === 'CallExpression' && name(n.callee) === 'catch' && n.arguments[0]?.params ? n.arguments[0].params[0] : null;
        if (param?.type === 'Identifier') caught = [...caught, param.name];
        const isError = (x) => (x.type === 'Identifier' && caught.includes(x.name)) || ['cause', 'reason'].includes(name(x));
        if (param?.type === 'ObjectPattern') taken(param);
        if (n.type === 'VariableDeclarator' && n.id.type === 'ObjectPattern' && n.init && isError(n.init)) taken(n.id);
        if (['message', 'stack'].includes(name(n)) || (name(n) === 'detail' && isError(n.object))) out.push(text(n));
        if (n.type === 'CallExpression' && name(n.callee) === 'toString' && isError(n.callee.object)) out.push(text(n));
        const whole = n.type === 'TemplateLiteral' ? n.expressions : n.type === 'BinaryExpression' && n.operator === '+' ? [n.left, n.right] : n.type === 'CallExpression' && /^(String|JSON\.stringify)$/.test(text(n.callee)) ? n.arguments : [];
        for (const x of whole) if (isError(x)) out.push(text(n));
        kids(n).forEach((k) => walk(k, caught));
    };
    walk(parse(src, { sourceType: 'module' }).program, []);
    return out;
}
test('FL3 ANSWER: an error\'s own text read outside the log is named with where it goes; a new one is not', () => {
    const got = Object.fromEntries(FNS.map((f) => [f, textsRead(read(`netlify/functions/${f}`)).length]).filter(([, n]) => n));
    assert.deepEqual(got, Object.fromEntries(Object.entries(TEXT).map(([f, [n]]) => [f, n])), 'an error\'s text answered or stored: say it in fixed words, or by faultOf (guide §18b261)');
    for (const code of ['x = { statusCode: 500, body: err.message }', 'row.lastError = e?.stack', 'try { a(); } catch (e) { b = String(e); }', 'try { a(); } catch (e) { b = `x ${e}`; }', "try { a(); } catch (e) { b = 'x ' + e; }",
        'p.catch((e) => { row.err = String(e); })', 'p.catch((e) => ({ body: `x ${e}` }))', 'try { a(); } catch ({ message }) { b = message; }', 'try { a(); } catch (e) { const { detail } = e; }', 'try { a(); } catch (e) { b = e.detail; }', 'b = e.cause?.detail', 'try { a(); } catch (e) { b = e.toString(); }', 'b = `x ${r.reason}`']) assert.equal(textsRead(code).length, 1, code);
    assert.deepEqual(textsRead("try { a(); } catch (e) { console.error('x', faultOf(e)); b = `x ${id}`; }"), []);
});

// ── RUN ──────────────────────────────────────────────────────────────────────
test('FL4 RUN: a save whose statement fails logs one line — the function, the answer\'s request id, the code and the place — and nothing of the record', async () => {
    const down = (op) => { if (op.kind === 'select' && op.table === 'accounts') throw failed(); return []; };
    const h = await load('accounts');
    const { out, lines } = await heard(async () => { let res; const r = await ask(async (e) => (res = await h(e)), 'accounts', { method: 'POST', body: { id: 'acc_1', name: 'Ann Lee', email: 'ann@private.example' }, rows: down }, 'Admin'); return { r, res }; });
    assert.equal(out.res.statusCode, 500);
    const { requestId, error } = JSON.parse(out.res.body);
    assert.equal(error, 'Internal server error');
    const mine = lines.filter((l) => l.startsWith('[accounts] error'));
    assert.equal(mine.length, 1, String(lines));
    assert.ok(mine[0].startsWith(`[accounts] error ${requestId}: NeonDbError 22P02 accounts name accounts_name_check at `), mine[0]);
    assert.doesNotMatch(lines.join('\n'), SECRET, 'REGRESSION: a record\'s values in the function log');
    assert.deepEqual(lines, mine, 'said once');
});

test('FL4b RUN: an email no contact was found for is logged, and answered to the mail service, by counts — never an address', async () => {
    const to = `log-org_a-${createHmac('sha256', 'b').update('org_a').digest('hex').slice(0, 16)}@in.test`, h = await load('email-inbound');
    const { out, lines } = await heard(async () => { let res; await ask(async (e) => (res = await h(e)), 'email-inbound', { method: 'POST', qs: { secret: 's' }, env: { INBOUND_SHARED_SECRET: 's', BCC_SECRET: 'b', INBOUND_DOMAIN: 'in.test' }, rows: {}, body: { from: 'lee@private.example', to: [to, 'ann@private.example'], subject: 'Ann', text: 'Ann' } }, null); return res; });
    assert.equal(out.statusCode, 200);
    assert.deepEqual([JSON.parse(out.body).matched, JSON.parse(out.body).debug.candidates > 0], [false, true]);
    assert.ok(lines.some((l) => l.startsWith('email-inbound: no match')), String(lines));
    assert.doesNotMatch(lines.join() + out.body, SECRET, 'REGRESSION: an address in the log');
});

test('FL5 RUN: an email and a text refused, sent or skipped log the service\'s code and the message\'s id, never whom it was for', async () => {
    const env = { RESEND_API_KEY: 'k', TWILIO_ACCOUNT_SID: 'a', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM_NUMBER: '+15550001111' };
    const was = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
    Object.assign(process.env, env);
    try {
        const { sendEmail } = await import(new URL('netlify/functions/send-email.mjs', ROOT).href), { sendSms } = await import(new URL('netlify/functions/send-sms.mjs', ROOT).href);
        const said = async (send, status, body) => { G.net = async () => new Response(JSON.stringify(body), { status }); return (await heard(() => send().catch((e) => e))).lines; };
        const mail = () => sendEmail({ to: 'ann@private.example', subject: 'Ann', html: 'Ann' }), text = (to) => () => sendSms({ to, body: 'Ann' });
        assert.deepEqual(await said(mail, 422, { name: 'validation_error', message: 'ann@private.example' }), ['send-email: Resend API error 422 validation_error']);
        assert.deepEqual(await said(mail, 200, { id: 're_1' }), ['send-email: sent successfully re_1']);
        assert.deepEqual(await said(text('+15555550123'), 400, { code: 21211, message: '+15555550123' }), ['send-sms: Twilio API error 400 21211']);
        assert.deepEqual(await said(text('+15555550123'), 201, { sid: 'SM1' }), ['send-sms: sent successfully SM1']);
        assert.deepEqual(await said(text('5550123'), 201, {}), ['send-sms: skipping an invalid phone number']);
    } finally { G.net = null; for (const [k, v] of Object.entries(was)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } }
});

test('FL5b RUN: a calendar service\'s refusal logs its status and its code, never its words', async () => {
    const env = { SETTINGS_ENCRYPTION_KEY: 'fl-key', GOOGLE_CLIENT_ID: 'g', GOOGLE_CLIENT_SECRET: 'g' }, was = process.env.SETTINGS_ENCRYPTION_KEY;
    process.env.SETTINGS_ENCRYPTION_KEY = env.SETTINGS_ENCRYPTION_KEY;
    let token; try { token = (await import(new URL('netlify/functions/crypto.mjs', ROOT).href)).encrypt('rt'); } finally { if (was === undefined) delete process.env.SETTINGS_ENCRYPTION_KEY; else process.env.SETTINGS_ENCRYPTION_KEY = was; }
    const rows = { user_calendar_connections: [{ id: 'c1', orgId: 'org_a', userId: 'user_me', provider: 'google', encryptedRefreshToken: token }] };
    const cookie = `${NONCE_COOKIE}=n1`, state = signState({ userId: 'user_me', orgId: 'org_a', userRole: 'Admin', provider: 'google', scope: 'user', from: 'company' }, { secret: env.SETTINGS_ENCRYPTION_KEY, nonce: 'n1' }).state;
    // What each logs where the sign-in service (or, once it let us in, the calendar) refuses.
    const said = async (f, r, tokenAnswer, answer) => { const h = await load(f); return (await heard(() => ask(h, f, { env, rows, qs: {}, ...r, fetch: async (url) => (/token/.test(String(url)) ? tokenAnswer() : answer()) }, 'User'))).lines; };
    const no = (status, body) => () => new Response(JSON.stringify(body), { status }), yes = no(200, { access_token: 'at' });
    const grant = no(400, { error: 'invalid_grant', error_description: 'ann@private.example' }), denied = no(403, { error: { code: 403, status: 'PERMISSION_DENIED', message: 'ann@private.example' } });
    const add = { method: 'POST', body: { title: 'Ann', date: '2026-12-28' } };
    for (const [f, r, t, a, want] of [
        ['calendar-events', { method: 'GET' }, grant, null, /for connection c1: Error invalid_grant 400 at /],
        ['calendar-events', { method: 'GET' }, yes, denied, /for connection c1: Error PERMISSION_DENIED 403 at /],
        ['calendar-add-event', add, grant, null, /^\[calendar-add-event\] error \S+: Error invalid_grant 400 at /],
        ['calendar-add-event', add, yes, denied, /^\[calendar-add-event\] error \S+: Error PERMISSION_DENIED 403 at /],
        ['calendar-oauth-callback', { method: 'GET', qs: { code: 'c', state }, headers: { cookie } }, no(401, { error: 'invalid_client', error_description: 'ann@private.example' }), null, /^calendar-oauth-callback error: Error invalid_client 401 at /],
    ]) {
        const lines = await said(f, r, t, a);
        assert.ok(lines.some((l) => want.test(l)), `REGRESSION: ${f} does not say why: ${lines}`);
        assert.doesNotMatch(lines.join(), SECRET, f);
    }
});

test('FL6 RUN: a job that throws is stamped, and thrown on, by its kind, code and place — never the statement\'s values', async () => {
    const { withHeartbeat } = await import(new URL('netlify/functions/_heartbeat.mjs', ROOT).href);
    const was = process.env.JOBS_ENABLED; process.env.JOBS_ENABLED = 'true';
    G.ops = []; G.rows = () => [];
    try {
        await assert.rejects(withHeartbeat('digest', async () => { throw failed(); })({}, {}), (e) => { assert.match(e.message, /^NeonDbError 22P02 accounts /); assert.doesNotMatch(`${e.stack}${JSON.stringify(e)}`, SECRET); return true; });
        const stored = G.ops.filter((o) => o.given?.lastError).map((o) => o.given.lastError);
        assert.equal(stored.length, 1);
        assert.match(stored[0], /^NeonDbError 22P02 /); assert.doesNotMatch(stored[0], SECRET, 'REGRESSION: a record\'s values on the job\'s row');
    } finally { if (was === undefined) delete process.env.JOBS_ENABLED; else process.env.JOBS_ENABLED = was; }
});

test('FL7 the suites: this file is graded by the harness', () => {
    assert.match(read('scripts/mutate-import.mjs'), /^const SUITES = '[^']*\btests\/function-log\.test\.mjs\b/m);
});
