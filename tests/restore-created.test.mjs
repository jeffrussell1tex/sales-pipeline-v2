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
import { restoredCreated, CREATED_TEXT_WORDS, restoreBody } from '../src/utils/restoredCreated.js';

const G = globalThis.__gates;
G.sql = true;   // each statement rendered as drizzle writes it
const handler = await load('accounts');
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');

const STORED = '2025-01-02 03:04:05.678912';
// The created date as every DELETE answers it since §0.383: to_char's pattern (read alike under every DateStyle), and
// none for a date it cannot print so — infinity, before year 1, past 9999 (OPEN_ITEMS "Left by §0.316" (c)).
const CREATED_TEXT = `case when "created_at" >= '0001-01-01'::timestamp and "created_at" < '10000-01-01'::timestamp then to_char("created_at", 'YYYY-MM-DD HH24:MI:SS.US') end`;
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
    // Moved in §0.383: the text is to_char's, read alike under every DateStyle; a date it cannot print, none (CREATED_TEXT, below).
    // Moved in §0.389: its parent's tier as it stood before it (tests/merged-puts.test.mjs).
    assert.match(del.text, /, "created_at", "org_id", "updated_at", \(select p\.account_tier from "accounts" p where p\.id = "accounts"\."parent_account_id" and p\.org_id = \$\d+\), /);
    assert.ok(del.text.endsWith(', ' + CREATED_TEXT), `every column, then the created date as text: ${del.text.slice(-120)}`);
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
    const ID = "            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };\n";
    const CHECK = '            const created = data.restore === true && mayRestore ? restoredCreated(data.createdAtText) : null;\n';
    const REFUSE = "            if (created?.error) return { statusCode: 400, headers, body: JSON.stringify({ error: created.error, field: 'createdAtText' }) };\n";
    const PLACED = 'const placed = data.restore === true && mayRestore';
    assert.ok(post.includes(ID) && post.indexOf(ID) < post.indexOf(CHECK), 'read after the id check');
    assert.ok(post.includes(CHECK) && post.indexOf(CHECK) < post.indexOf(REFUSE), 'refused at once, naming the field');
    assert.ok(post.includes(REFUSE) && post.indexOf(REFUSE) < post.indexOf(PLACED), 'before the org is read');
    assert.ok(post.includes("                    ...(created ? { createdAt: sql`least(${created.text}::timestamp, localtimestamp)` } : {}), ...owner.write,\n                    ...mergeMarkBack('account', data, orgId) }   // one merged away comes back merged away, while that merge stands (state §0.389)\n                : { ...sanitize(data), accountTier"), 'written in the restore row alone, as text, held to now');   // moved in §0.365: the owner rule's write after it
    assert.equal(src.split('data.createdAtText').length - 1, 1, 'read off a body once');
    assert.equal(src.split('createdAt:').length - 1, 1, 'written once');
    assert.ok(!/data\.createdAt\b|new Date\(data\.|storedDate/.test(src), 'no Date made of a body, no round trip');
    assert.ok(src.includes("                        .returning({ ...getTableColumns(accounts), parentTier: parentTierOf(orgId), createdAtText: createdAtTextOf(accounts) }),\n"), 'the delete answers it as text — the one rule, _restoredAt.mjs (moved in §0.383)');
    assert.ok(src.includes("import { createdAtTextOf } from './_restoredAt.mjs';"), 'accounts reads the four tables\' one rule');
    assert.equal(src.split('::text`').length - 1, 0, 'no read of the column as text of its own (§0.383)');
});

// ── §0.317 (Jeff, 1 Dec: "Yes, all three"): contacts, tasks and activities — any role that may delete may Undo ──
test("§0.317 restoreBody: the row as the screen held it, marked a restore, naming the created date its delete answered — as text, the delete's own; none where the answer named none; a date the row holds never sent as one", () => {
    const row = { id: 't1', title: 'Call', createdAt: '2025-01-02T09:04:05.678Z' };
    assert.deepEqual(restoreBody(row, { success: true, createdAtText: STORED }), { ...row, restore: true, createdAtText: STORED });
    for (const answer of [undefined, null, {}, { success: true }, { createdAtText: null }, { createdAtText: 5 }, { createdAtText: '' }])
        assert.deepEqual(restoreBody(row, answer), { ...row, restore: true }, `${JSON.stringify(answer)}: no date named — the row dated the Undo`);
    assert.deepEqual(restoreBody({ ...row, createdAtText: '1999-01-01 00:00:00' }, {}), { ...row, restore: true }, "a text the row held is never re-sent — only the delete's");
    assert.deepEqual(restoreBody({ ...row, createdAtText: '1999-01-01 00:00:00' }, { createdAtText: STORED }), { ...row, restore: true, createdAtText: STORED });
    assert.deepEqual(restoreBody(undefined, { createdAtText: STORED }), { restore: true, createdAtText: STORED });
    assert.deepEqual(row, { id: 't1', title: 'Call', createdAt: '2025-01-02T09:04:05.678Z' }, 'the row itself untouched');
});

const KINDS = {
    contacts: { id: 'c_1', firstName: 'Ann', orgId: 'org_a', ownerId: null, mergeArchived: false },
    tasks: { id: 't_1', title: 'T', orgId: 'org_a', ownerId: null },
    activities: { id: 'a_1', type: 'Call', orgId: 'org_a', ownerId: null, opportunityId: null, leadId: null },
};
const HANDLERS = Object.fromEntries(await Promise.all(Object.keys(KINDS).map(async (k) => [k, await load(k)])));
const runOf = (name) => async (r, role) => {
    let res;
    const x = await ask(async (e, c) => (res = await HANDLERS[name](e, c)), name, r, role);
    let body = null;
    try { body = JSON.parse(res?.body); } catch { /* none */ }
    return { ...x, status: res?.statusCode, body, ops: [...G.ops] };
};

for (const [name, row] of Object.entries(KINDS)) {
    const run = runOf(name);
    const post = (body, role = 'User') => run({ method: 'POST', body, rows: (op) => (op.kind === 'insert' && op.table === name ? [row] : []) }, role);
    const ins = (r) => r.ops.find((o) => o.kind === 'insert' && o.table === name)?.sql();

    test(`§0.317 ${name}: the DELETE answers the created date as text — the statement's own \`created_at::text\` — for any role that may delete — RUN`, async () => {
        for (const role of ['Admin', 'Manager', 'User']) {
            const r = await run({ method: 'DELETE', qs: { id: row.id }, rows: (op) => (op.table !== name ? [] : op.kind === 'delete' ? [{ ...row, createdAtText: STORED }] : [row]) }, role);
            assert.equal(r.status, 200, `${role}: ${JSON.stringify(r.body)}`);
            assert.equal(r.body.createdAtText, STORED, `${role}: answered`);
            const del = r.ops.find((o) => o.kind === 'delete' && o.table === name).sql();
            assert.match(del.text, new RegExp(`^delete from "${name}" where \\("${name}"\\."id" = \\$1 and "${name}"\\."org_id" = \\$2`), "this org's row, by id");
            assert.ok(del.text.endsWith('"created_at", "org_id", "updated_at", ' + CREATED_TEXT), `${role}: every column, then the created date as text: ${del.text.slice(-90)}`);   // moved in §0.383
        }
    });

    test(`§0.317 ${name}: a restore — any role's — writes the text back as text, held to now; none named, or a create not marked a restore, the column's default — RUN`, async () => {
        for (const role of ['Admin', 'Manager', 'User']) {
            const r = await post({ ...row, id: row.id + 'x', restore: true, createdAtText: STORED }, role);
            assert.equal(r.status, 201, `${role}: ${JSON.stringify(r.body)}`);
            const q = ins(r);
            assert.match(q.text, /"owner_id", "created_at", "org_id", "updated_at"\) values \(.*, least\(\$\d+::timestamp, localtimestamp\), \$\d+, default\) on conflict/, `${role}: least(text::timestamp, now)`);
            assert.deepEqual(q.params.slice(-2), [STORED, 'org_a'], `${role}: the text as answered; the caller's org`);
        }
        for (const body of [{ ...row, restore: true }, { ...row, restore: true, createdAtText: null }, { ...row, createdAtText: STORED }, { ...row, restore: 'true', createdAtText: STORED },
            { ...row, createdAtText: 'not a date' }, { ...row, createdAt: STORED, restore: true }]) {
            const r = await post({ ...body, id: row.id + 'x' });
            assert.equal(r.status, 201, `${JSON.stringify(body)}: ${JSON.stringify(r.body)}`);
            const q = ins(r);
            assert.ok(!q.text.includes('::timestamp') && !q.params.includes(STORED), `${JSON.stringify(body)}: no date from the body`);
            assert.match(q.text, /"created_at", "org_id", "updated_at"\) values \(.*, default, \$\d+, default\) on conflict/, `${JSON.stringify(body)}: the column's default`);
        }
    });

    test(`§0.317 ${name}: a malformed created date on a restore is refused 400 naming the field, before anything is read or written — RUN`, async () => {
        for (const bad of ['2025-13-02 03:04:05', '2025-01-02T03:04:05Z', '', 12345, {}]) {
            const r = await post({ ...row, id: row.id + 'x', restore: true, createdAtText: bad });
            assert.deepEqual([r.status, r.body], [400, { error: CREATED_TEXT_WORDS, field: 'createdAtText' }], JSON.stringify(bad));
            assert.deepEqual(r.ops.filter((o) => ['select', 'insert', 'update', 'delete', 'execute', 'batch'].includes(o.kind)), [], `${JSON.stringify(bad)}: nothing read or written`);
        }
    });
}

test('§0.317 the source: each of the three reads the date off a restore once — after the id check, before any read — writes it once, through createdAtWrite, and answers it from its delete; _restoredAt.mjs holds the two SQL pieces', () => {
    const at = read('netlify/functions/_restoredAt.mjs');
    assert.ok(at.includes("export const createdAtTextOf = (table) => sql`case when ${table.createdAt} >= '0001-01-01'::timestamp and ${table.createdAt} < '10000-01-01'::timestamp then to_char(${table.createdAt}, 'YYYY-MM-DD HH24:MI:SS.US') end`;"), 'the text the column prints, alike under every DateStyle; a date out of that shape none (moved in §0.383)');
    assert.ok(at.includes('export const createdAtWrite = (created) => (created ? { createdAt: sql`least(${created.text}::timestamp, localtimestamp)` } : {});'), 'written as text, held to now');
    for (const name of ['contacts', 'tasks', 'activities']) {
        const src = read(`netlify/functions/${name}.mjs`);
        assert.ok(src.includes("import { restoredCreated } from '../../src/utils/restoredCreated.js';\n"), name);
        assert.ok(src.includes("import { createdAtTextOf, createdAtWrite } from './_restoredAt.mjs';"), name);
        const post = src.slice(src.indexOf("if (event.httpMethod === 'POST') {"), src.indexOf("if (event.httpMethod === 'PUT') {"));
        const ID = "            if (!isRecordId(data?.id)) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };\n";
        const CHECK = '            const created = data.restore === true ? restoredCreated(data.createdAtText) : null;\n';
        const REFUSE = "            if (created?.error) return { statusCode: 400, headers, body: JSON.stringify({ error: created.error, field: 'createdAtText' }) };\n";
        assert.ok(post.includes(ID) && post.lastIndexOf(ID) < post.indexOf(CHECK), `${name}: read after the single create's id check`);
        assert.ok(post.includes(CHECK) && post.indexOf(CHECK) < post.indexOf(REFUSE), `${name}: refused at once, naming the field`);
        assert.ok(post.includes(REFUSE) && post.indexOf(REFUSE) < post.indexOf('const linked = await checkLinks('), `${name}: before any read`);
        assert.ok(post.includes(`await db.insert(${name}).values({ ...newRow, orgId, ...createdAtWrite(created)${name === 'contacts' ? ", ...(data.restore === true ? mergeMarkBack('contact', data, orgId) : {})" : ''} })`), `${name}: written in the insert`);
        assert.equal(src.split('data.createdAtText').length - 1, 1, `${name}: read off a body once`);
        assert.equal(src.split('createdAtWrite(').length - 1, 1, `${name}: written once`);
        assert.ok(!/data\.createdAt\b|new Date\(data\./.test(src), `${name}: no Date made of a body`);
        assert.ok(src.includes(`.returning({ ...getTableColumns(${name}), createdAtText: createdAtTextOf(${name}) });`), `${name}: the delete answers it as text`);
        assert.ok(src.includes('JSON.stringify({ success: true, createdAtText: deletedRow.createdAtText'), `${name}: and hands it to the screen`);
    }
});
