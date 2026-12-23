// tests/audit-trail.test.mjs — THE GUARD of what the audit trail answers (state §0.417, guide §18b231; the batch plan's step 68).
//
// The log handed out its newest 500 rows and no way to an older one; Security health picked its lines out of those 500, so a busy
// org's role change was gone the next day; a row with no name on it drew a Clerk id. Here the one rule for who, how grave and which
// are security events is run, and the endpoints on the gate engine's stand-in database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import { load } from './gates/engine.mjs';
import { settled } from './helpers/settled.mjs';
import { actorOf, severityOf, stopsShort, WARN_ACTIONS, SECURITY_PREFIXES, SECURITY_ACTIONS, NOT_SECURITY } from '../src/utils/auditTrail.js';

const G = globalThis.__gates;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');

// Every string the functions hold, comments aside.
const FN = new URL('../netlify/functions/', import.meta.url);
const written = new Set();
for (const f of readdirSync(FN).filter((n) => n.endsWith('.mjs'))) {
    const see = (n) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) return n.forEach(see);
        if (n.type === 'StringLiteral') written.add(n.value);
        if (n.type === 'TemplateElement') for (const m of n.value.raw.matchAll(/'(export\.[a-z_]+)'/g)) written.add(m[1]);   // an action written in SQL
        for (const k of Object.keys(n)) if (k !== 'loc' && k !== 'leadingComments' && k !== 'trailingComments' && k !== 'innerComments') see(n[k]);
    };
    see(parse(readFileSync(new URL(f, FN), 'utf8'), { sourceType: 'module' }).program);
}

test('AT1 who, how grave, and whether the events held stop short of the time asked for', () => {
    assert.deepEqual([{ userName: 'Ann', userId: 'user_1' }, { userName: null, userId: 'user_1' }, { userName: '', userId: null }, null].map(actorOf), ['Ann', 'A member', 'System', 'System'], 'never an id');
    for (const a of ['export.download', 'export.run', 'export.run_now', 'export.scheduled', 'export.downloaded', 'apikey.created', 'webhook.created', 'audit_stream.created', 'user.invited', 'user.role.changed', 'audit_stream.paused', 'webhook.paused',
        'account.deleted', 'export.failed', 'EXPORT.DOWNLOAD', 'backup.retention_failed', 'apikey.revoked', 'task.cleared', 'lead.claim_denied', 'x.disabled', 'x.blocked', 'x.unauthorized', 'x.error']) assert.equal(severityOf(a), 'warn', a);
    for (const a of ['opportunity.updated', 'export.sent', 'user.updated', 'undeleted', '', null, undefined]) assert.equal(severityOf(a), 'info', String(a));
    const now = Date.parse('2026-12-22T12:00:00Z'), hour = 3600e3, at = (h) => new Date(now - h * hour).toISOString();
    const short = (more, oldest, windowMs) => stopsShort({ more, oldest, windowMs, now });
    assert.deepEqual([short(true, at(8), 24 * hour), short(true, at(30), 24 * hour), short(false, at(8), 24 * hour), short(true, at(999)), short(true, null, hour), short(undefined, at(8), 24 * hour)], [true, false, false, true, true, false]);
});

test('AT2 each action on the lists is one the server writes, and every export it writes is a warning or named', () => {
    for (const a of [...WARN_ACTIONS, ...SECURITY_ACTIONS, ...NOT_SECURITY]) assert.ok(written.has(a), `${a}: written by nothing — a dead name on the list, as \`export.bulk\` was`);
    const exports = [...written].filter((a) => /^export\.[a-z_]+$/.test(a)).sort();
    assert.ok(exports.length >= 8, 'the scan sees them');
    // A run's last status, or a clean-up: no file leaves the app by one of these.
    const NAMED = ['export.files_expired', 'export.schedule_failing', 'export.sent'];
    assert.deepEqual(exports.filter((a) => severityOf(a) !== 'warn'), NAMED, 'a new export is a warning, or is named here with why it is not (Jeff, 15 Dec, Q60 A)');
    // A member's actions, each looked at once: listed by Security health but a quota and a forecast call.
    const members = [...written].filter((a) => a !== 'users.profile' && /^users?\.[a-z_.]+$/.test(a)).sort();
    assert.deepEqual(members, ['user.cleared', 'user.created', 'user.deleted', 'user.forecast_set', 'user.invite_revoked', 'user.invited', 'user.quota_set', 'user.role.changed', 'user.updated', 'users.synced'],
        'a new one: a security event, or on NOT_SECURITY?');
    for (const p of SECURITY_PREFIXES) assert.ok([...written].some((a) => a.startsWith(p)), `${p}: nothing written starts so`);
});

const row = (i, over = {}) => ({ id: `audit_${i}`, action: 'a.b', entityType: 'account', entityId: `e${i}`, entityName: null, detail: `d${i}`, userId: null, userName: 'Job', orgId: 'org_a', timestamp: new Date(2026, 0, 1), ...over });
const ME = { id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Jo Admin', email: 'jo@x.invalid', role: 'Admin', active: true };
const ask = async (f, method, { qs = {}, body, role = 'Admin', rows = () => [] } = {}) => {
    invalidateRoster();
    Object.assign(G, { ops: [], sql: true, execute: null, auth: { userId: 'user_me', orgId: 'org_a', userRole: role, managedReps: [], error: null }, rows });
    const r = await settled((await load(f))({ httpMethod: method, headers: {}, queryStringParameters: qs, body: body ? JSON.stringify(body) : null }, {}));
    return { status: r.statusCode, body: JSON.parse(r.body), ops: G.ops, reads: G.ops.filter((o) => o.table === 'audit_log').map((o) => o.sql()) };
};
const log = (n, over) => (op) => (op.table === 'audit_log' ? Array.from({ length: n }, (_, i) => row(i, over)) : op.table === 'users' ? [ME] : []);

test('AT3 the log is read a page at a time, and says whether older events stand', async () => {
    const full = await ask('audit-log', 'GET', { rows: log(501) });
    assert.deepEqual([full.status, full.body.entries.length, full.body.more, full.body.entries.at(-1).id], [200, 500, true, 'audit_499'], 'the one over is not handed out');
    assert.match(full.reads[0].text, /order by .*"timestamp" desc, .*"id" desc/, 'a batch writes several rows in one millisecond');
    const last = await ask('audit-log', 'GET', { rows: log(500) });
    assert.deepEqual([last.body.entries.length, last.body.more], [500, false], 'REGRESSION: a full page taken for one with more behind it');
    // An older page: from a row this org holds, its time compared as stored.
    const older = await ask('audit-log', 'GET', { qs: { before: 'audit_9' }, role: 'Manager', rows: (op) => (op.table !== 'audit_log' ? [] : op.sql().params.includes(501) ? [row(1, { entityType: 'coaching_note', detail: 'private words' }), row(2)] : [{ id: 'audit_9', at: '2026-01-01 00:00:00.123' }]) });
    assert.deepEqual([older.status, older.body.more, older.body.entries.map((e) => e.detail)], [200, false, [null, 'd2']], 'a note\'s words are an Admin\'s on every page');
    assert.equal(older.reads.length, 2);
    assert.match(older.reads[0].text, /"timestamp"::text/, 'the time as stored: a Date is cut to the millisecond, and rows of that instant are left out');
    assert.ok(older.reads.every((q) => /"org_id" = \$/.test(q.text) && q.params.includes('org_a')), 'both held to the org');
    assert.match(older.reads[1].text, /\("audit_log"\."timestamp", "audit_log"\."id"\) < \(\$\d+::timestamp, \$\d+\)/);
    assert.ok(older.reads[1].params.includes('2026-01-01 00:00:00.123') && older.reads[1].params.includes('audit_9'));
    const gone = await ask('audit-log', 'GET', { qs: { before: 'org_b_row' } });
    assert.deepEqual([gone.status, gone.body, gone.reads.length], [404, { error: 'That event is not in this audit log. Reload the page.' }, 1], 'nothing of another org\'s is read');
});

test('AT4 Security health and one record are asked of the whole trail', async () => {
    const sec = await ask('audit-log', 'GET', { qs: { security: 'true' }, rows: log(9) });
    assert.deepEqual([sec.body.entries.length, sec.body.more], [8, true]);
    const { params } = sec.reads[0];
    for (const p of ['user.%', 'settings.%', 'apikey.%', 'webhook.%', 'audit_stream.%', 'export_schedule.%', 'backup.restored', 'user.quota_set', 'org_a', 9]) assert.ok(params.includes(p), String(p));
    assert.match(sec.reads[0].text, /not in \(\$\d+, \$\d+\)/, 'a quota is no security event');
    const one = await ask('audit-log', 'GET', { qs: { entityId: 'usr_t' }, rows: log(6) });
    assert.deepEqual([one.body.entries.length, one.reads[0].params.includes('usr_t'), one.reads[0].params.includes('user.%')], [5, true, false]);
    const plain = await ask('audit-log', 'GET', { qs: { security: 'no' }, rows: log(1) });
    assert.ok(!plain.reads[0].params.includes('user.%'));
});

test('AT5 a row stored with an id and no name is named from this org\'s members as it is read; the row stands', async () => {
    const rows = (members) => (op) => (op.table === 'audit_log' ? [row(1, { userId: 'user_me', userName: null }), row(2, { userId: 'user_gone', userName: null }), row(3), row(4, { userId: 'user_me', userName: 'As Then' })] : op.table === 'users' ? members() : []);
    const named = await ask('audit-log', 'GET', { rows: rows(() => [ME, { ...ME, id: 'x', clerkUserId: null, name: 'No Login' }]) });
    assert.deepEqual(named.body.entries.map((e) => [e.userId, e.userName]), [['user_me', 'Jo Admin'], ['user_gone', null], [null, 'Job'], ['user_me', 'As Then']]);
    const members = named.ops.find((o) => o.table === 'users').sql();
    assert.ok(/"org_id" = \$1/.test(members.text) && members.params.includes('org_a'));
    assert.ok(named.ops.every((o) => o.kind === 'select'), 'nothing is rewritten');
    const failed = await ask('audit-log', 'GET', { rows: rows(() => { throw new Error('down'); }) });
    assert.deepEqual([failed.status, failed.body.entries.length, failed.body.entries[0].userName], [200, 4, null], 'the log is still handed out');
    assert.ok(!(await ask('audit-log', 'GET', { rows: log(3) })).ops.some((o) => o.table === 'users'), 'every row named: nobody is read');
});

test('AT6 a destination given a new address starts fresh; a rename, or the held address again, keeps its record', async () => {
    const HELD = { id: 'asd_1', orgId: 'org_a', name: 'SIEM', url: 'https://in.example.com/v1', fmt: 'JSON', paused: false, failures: 9, lastError: 'x', deliveredCount: 40 };
    const put = async (body) => (await ask('audit-stream', 'PUT', { body: { id: 'asd_1', ...body }, rows: (op) => (op.table === 'audit_stream_destinations' ? [{ ...HELD, ...(op.kind === 'update' ? op.given : {}) }] : op.kind === 'insert' ? [].concat(op.given) : [ME]) })).ops.find((o) => o.kind === 'update').given;
    const { updatedAt, ...moved } = await put({ url: 'https://new.example.com/v1' });
    assert.ok(updatedAt);
    assert.deepEqual(moved, { url: 'https://new.example.com/v1', failures: 0, lastError: null, lastStatus: null, lastAttemptAt: null, lastDeliveredAt: null, deliveredCount: 0 }, 'REGRESSION: "40 delivered" at an address nothing was sent to; and a paused one stays paused');
    assert.deepEqual(Object.keys(await put({ name: 'Logs' })).sort(), ['name', 'updatedAt']);
    assert.ok(!('failures' in await put({ url: 'HTTPS://in.example.com/v1', name: 'Logs' })));
});

test('AT7 a member\'s Clerk record that does not read is asked for once more; one still unread, who has MFA is not known', async () => {
    const run = async (misses) => {
        const asked = [];
        G.clerkCall = (name, a) => {
            if (name === 'getOrganizationMembershipList') return { data: ['u1', 'u2', 'u3'].map((userId) => ({ publicUserData: { userId }, createdAt: 5 })) };
            asked.push(a);
            if (a === 'u2' && asked.filter((x) => x === 'u2').length <= misses) throw new Error('429');
            return { id: a, twoFactorEnabled: a !== 'u3', firstName: a, emailAddresses: [] };
        };
        try { return { ...(await ask('clerk-mfa-status', 'GET')), asked }; } finally { delete G.clerkCall; }
    };
    const good = await run(0);
    assert.deepEqual([good.status, good.body.enrolled, good.body.total, good.asked], [200, 2, 3, ['u1', 'u2', 'u3']]);
    const again = await run(1);
    assert.deepEqual([again.status, again.body.enrolled, again.body.total, again.asked], [200, 2, 3, ['u1', 'u2', 'u3', 'u2']], 'only the one missed is asked again');
    assert.deepEqual([...again.body.enrolledUsers.map((u) => u.userId)].sort(), ['u1', 'u2']);
    const never = await run(9);
    assert.deepEqual([never.status, never.body, never.asked.length], [502, { error: 'Clerk did not answer for 1 of 3 members, so who has MFA on is not known. Try again in a minute.' }, 4], 'REGRESSION: "1/2 enrolled" over three members');
});
