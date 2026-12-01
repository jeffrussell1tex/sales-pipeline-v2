// tests/restore-created.test.mjs
//
// A delete's Undo puts an account back with its own created date (state §0.316; OPEN_ITEMS §4.2 — Jeff, 1 Dec: "Yes,
// restore it"). The accounts DELETE answers the row's created date as Postgres prints it (`created_at::text`, beside
// the row as `createdAtText`); an Admin's marked restore writes that text back as text (`::timestamp`), held to now —
// never through a Date: the app's driver reads a `timestamp without time zone` in the function process's own time
// zone (state §0.91), so a date read as a Date and written again moved by the zone's offset (§0.198 took that round
// trip out). This suite runs the rule (src/utils/restoredCreated.js) and RUNS accounts.mjs's DELETE and POST on the
// gate engine's stand-in database (tests/gates/engine.mjs — nothing reaches a database or the network), the SQL as
// drizzle writes it. What the SQL does to real rows runs against the test database in
// tests/integration/accounts.itest.mjs ("§0.316 —", and "§0.198 — H2, J6 and K3").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ask, load, ROOT } from './gates/engine.mjs';
import { restoredCreated, CREATED_TEXT_WORDS } from '../src/utils/restoredCreated.js';

const G = globalThis.__gates;
G.sql = true;   // each statement rendered as drizzle writes it
const handler = await load('accounts');
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');

const STORED = '2025-01-02 03:04:05.678912';
const ACME = { id: 'acc_1', name: 'Acme', orgId: 'org_a', ownerId: null, accountOwner: null, mergeArchived: false, parentAccountId: null, accountTier: 'account' };
const run = async (r, role) => {
    let res;
    const x = await ask(async (e, c) => (res = await handler(e, c)), 'accounts', r, role);
    let body = null;
    try { body = JSON.parse(res?.body); } catch { /* none */ }
    return { ...x, status: res?.statusCode, body, ops: [...G.ops] };
};
const post = (body, role = 'Admin') => run({ method: 'POST', body, rows: (op) => (op.kind === 'insert' ? [ACME] : []) }, role);
const insertOf = (r) => r.ops.find((o) => o.kind === 'insert' && o.table === 'accounts')?.sql();

test('§0.316 the rule: a date as Postgres prints a `timestamp without time zone` — a real day and time, a fraction of 1 to 6 digits or none — is taken as it is; none named (undefined, null) is none; anything else is refused in words, never read as none', () => {
    for (const ok of [STORED, '2025-01-02 03:04:05', '2024-02-29 23:59:59', '2000-02-29 00:00:00.5', '1999-12-31 23:59:59.999999', '0001-01-01 00:00:00'])
        assert.deepEqual(restoredCreated(ok), { text: ok }, ok);
    for (const none of [undefined, null]) assert.equal(restoredCreated(none), null, String(none));
    for (const bad of ['2025-13-02 03:04:05', '2025-00-02 03:04:05', '2025-02-30 03:04:05', '2023-02-29 03:04:05', '1900-02-29 00:00:00', '2025-04-31 00:00:00',
        '2025-01-00 03:04:05', '2025-01-02 24:00:00', '2025-01-02 23:60:00', '2025-01-02 23:59:60', '0000-01-01 00:00:00',
        '2025-01-02T03:04:05', '2025-01-02T03:04:05Z', '2025-01-02 03:04:05Z', '2025-01-02 03:04:05+00', '2025-01-02 03:04:05.1234567', '2025-01-02 03:04:05.',
        '2025-01-02', '25-01-02 03:04:05', '2025-1-2 3:4:5', '', ' 2025-01-02 03:04:05', '2025-01-02 03:04:05 ', "2025-01-02 03:04:05'; select 1",
        12345, 0, true, false, {}, [], [STORED], new Date(0)])
        assert.deepEqual(restoredCreated(bad), { error: CREATED_TEXT_WORDS }, JSON.stringify(bad));
    assert.equal(CREATED_TEXT_WORDS, 'The created date to put back is not one this app wrote — nothing was saved.');
});

test("§0.316 the DELETE answers the row as stored and its created date as text, beside it — the statement's own `created_at::text`, never a Date read back — RUN", async () => {
    const r = await run({ method: 'DELETE', qs: { id: 'acc_1' }, rows: (op) => (op.table !== 'accounts' ? [] : op.kind === 'delete' ? [{ ...ACME, createdAtText: STORED }] : [ACME]) }, 'Admin');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.deleted.createdAtText, STORED, 'answered with the row');
    const del = r.ops.find((o) => o.kind === 'delete' && o.table === 'accounts').sql();
    assert.match(del.text, /^delete from "accounts" where \("accounts"\."id" = \$1 and "accounts"\."org_id" = \$2 and /, "this org's row, by id");
    assert.ok(del.text.endsWith(', "created_at", "org_id", "updated_at", "created_at"::text'), `every column, then the created date as text: ${del.text.slice(-120)}`);
});

test("§0.316 an Admin's marked restore writes the text back as text, held to now; a restore naming none is dated by the column's default (the Undo) — RUN", async () => {
    const r = await post({ ...ACME, id: 'acc_9', createdAtText: STORED, restore: true });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const ins = insertOf(r);
    assert.match(ins.text, /"owner_id", "created_at", "org_id", "updated_at"\) values \(.*, \$30, least\(\$31::timestamp, localtimestamp\), \$32, default\) on conflict/, 'least(text::timestamp, now) — the last-edited time the default (the Undo)');
    assert.deepEqual(ins.params.slice(-2), [STORED, 'org_a'], "the text as the delete answered it; the caller's org");
    for (const none of [undefined, null]) {
        const n = await post({ ...ACME, id: 'acc_9', createdAtText: none, restore: true });
        assert.equal(n.status, 201, String(none));
        assert.match(insertOf(n).text, /"owner_id", "created_at", "org_id", "updated_at"\) values \(.*, \$30, default, \$31, default\) on conflict/, `${none}: the column's default`);
    }
});

test("§0.316 a malformed created date on an Admin's restore is refused 400 naming the field, before anything is read or written — RUN", async () => {
    for (const bad of ['2025-13-02 03:04:05', '2025-01-02T03:04:05Z', '', 12345, {}]) {
        const r = await post({ ...ACME, id: 'acc_9', createdAtText: bad, restore: true });
        assert.deepEqual([r.status, r.body], [400, { error: CREATED_TEXT_WORDS, field: 'createdAtText' }], JSON.stringify(bad));
        assert.deepEqual(r.ops.filter((o) => ['select', 'insert', 'update', 'delete', 'execute', 'batch'].includes(o.kind)), [], `${JSON.stringify(bad)}: nothing read or written`);
    }
});

test("§0.316 no other create takes a created date from its body — a Manager's or a rep's marked one (the mark is an Admin's), an Admin's unmarked one; nor is a malformed one read there — RUN", async () => {
    const unmarked = { ...ACME, id: 'acc_9', createdAtText: STORED };
    for (const [body, role] of [[{ ...unmarked, restore: true }, 'Manager'], [{ ...unmarked, restore: true }, 'User'], [unmarked, 'Admin'], [{ ...unmarked, restore: 'true' }, 'Admin'],
        [{ ...unmarked, createdAtText: 'not a date', restore: true }, 'Manager'], [{ ...unmarked, createdAtText: 'not a date' }, 'Admin'], [{ ...ACME, id: 'acc_9', createdAt: STORED, restore: true }, 'Admin']]) {   // the last: a restore naming the date under the row's own key — not read
        const r = await post(body, role);
        assert.equal(r.status, 201, `${role} ${JSON.stringify(body)}: ${JSON.stringify(r.body)}`);
        const ins = insertOf(r);
        assert.ok(!ins.text.includes('::timestamp') && !ins.params.includes(STORED), `${role} ${JSON.stringify(body)}: no date from the body`);
        assert.match(ins.text, /"created_at", "org_id", "updated_at"\) values \(.*, default, \$\d+, default\) on conflict/, `${role}: the column's default`);
    }
});

test('§0.316 the source: the date read off a body in one place — after the id check, under the Admin restore alone — written back only in the restore row; the DELETE the one reader of the column as text; the old Date round trip gone (accounts.mjs)', () => {
    const src = read('netlify/functions/accounts.mjs');
    assert.ok(src.includes("import { eq, asc, and, or, isNull, inArray, sql, getTableColumns } from 'drizzle-orm';"));
    assert.ok(src.includes("import { restoredCreated } from '../../src/utils/restoredCreated.js';\n"));
    const post = src.slice(src.indexOf('// Single insert'), src.indexOf("if (event.httpMethod === 'PUT') {"));
    const ID = "            if (!data.id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };\n";
    const CHECK = '            const created = data.restore === true && mayRestore ? restoredCreated(data.createdAtText) : null;\n';
    const REFUSE = "            if (created?.error) return { statusCode: 400, headers, body: JSON.stringify({ error: created.error, field: 'createdAtText' }) };\n";
    const PLACED = 'const placed = data.restore === true && mayRestore';
    assert.ok(post.includes(ID) && post.indexOf(ID) < post.indexOf(CHECK), 'read after the id check');
    assert.ok(post.includes(CHECK) && post.indexOf(CHECK) < post.indexOf(REFUSE), 'refused at once, naming the field');
    assert.ok(post.includes(REFUSE) && post.indexOf(REFUSE) < post.indexOf(PLACED), 'before the org is read');
    assert.ok(post.includes("                    ...(created ? { createdAt: sql`least(${created.text}::timestamp, localtimestamp)` } : {}) }\n                : await stampOwnerId("), 'written in the restore row alone, as text, held to now');
    assert.equal(src.split('data.createdAtText').length - 1, 1, 'read off a body once');
    assert.equal(src.split('createdAt:').length - 1, 1, 'written once');
    assert.ok(!/data\.createdAt\b|new Date\(data\.|storedDate/.test(src), 'no Date made of a body, no round trip');
    assert.ok(src.includes("                        .returning({ ...getTableColumns(accounts), createdAtText: sql`${accounts.createdAt}::text` }),\n"), 'the delete answers it as text');
    assert.equal(src.split('::text`').length - 1, 1, 'the one read of the column as text');
});
