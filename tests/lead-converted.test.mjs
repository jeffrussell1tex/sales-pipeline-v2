// THE GUARD (state §0.343, guide §18b173 rule 5; Jeff, 8 Dec: "File all, fix re-convert now", "Close it now"):
// lead.converted — the webhook and the rules — fires on a lead's first conversion only.
//
// The map (8 Dec) found the PUT fired lead.converted on every move into Converted while its comment said once: the gate
// was the stored status alone, so a lead moved out of Converted and back fired the webhook and every rule again — and a
// save naming `convertedAt: null` cleared the date the comment leaned on. Now the date is the server's: stamped on the
// first conversion — the stored row not Converted and holding no date (`firstConversion`, src/utils/leadConversion.js) —
// claimed in the write's own batch, so two saves at once fire it once; held in the write's own SQL, never cleared or
// moved; a create or save naming any but the stored one is refused in words.
//
// RUNS leads.mjs on the gate engine's stand-in database (tests/gates/engine.mjs — nothing reaches a database or the
// network). What the SQL does to real rows runs against the test database in tests/integration/leads.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ask, load, ROOT } from './gates/engine.mjs';

const G = globalThis.__gates;
G.sql = true;   // each statement rendered as drizzle writes it
const handler = await load('leads');
const LC = await import(new URL('src/utils/leadConversion.js', ROOT).href).catch(() => ({}));
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8').replace(/\r\n/g, '\n');
const count = (s, x) => s.split(x).length - 1;
const today = () => new Date().toISOString().slice(0, 10);
const WORDS = "A lead's converted date is set by the server when the lead is first converted, so a create or save may not name it.";

// A save's own update, never the claim; and what it leaves the converted date as, read from its SQL (an update alone since §0.419).
const isSave = (op) => op.kind === 'update' && Object.keys(op.given).length > 1;
const leaves = (op, stored) => {
    const { text, params } = op.sql(), at = /"converted_at" = coalesce\(nullif\(btrim\("leads"\."converted_at"\), ''\), \$(\d+)\)/.exec(text);
    assert.ok(at, text);
    return { ...op.given, convertedAt: String(stored?.convertedAt ?? '').trim() ? stored.convertedAt : params[at[1] - 1] };
};
// The leads table answers `stored` to a select, a save what it leaves, the claim `claim` (the row it claimed, or none).
const run = async ({ method = 'PUT', body, stored = null, claim = null, role = 'Admin' }) => {
    let res;
    const rows = (op) => {
        if (op.table !== 'leads') return [];
        if (op.kind === 'insert') return Array.isArray(op.given) ? op.given.map((g) => ({ ...g })) : [{ ...op.given }];
        if (isSave(op)) return stored ? [{ ...stored, ...leaves(op, stored) }] : [];
        if (op.kind === 'update') return (claim ?? (stored ? [{ id: stored.id }] : [])).map((r) => ({ ...r }));
        return stored ? [stored] : [];
    };
    const x = await ask(async (e, c) => (res = await handler(e, c)), 'leads', { method, body, rows }, role);
    let parsed = null;
    try { parsed = JSON.parse(res?.body); } catch { /* none */ }
    const ops = [...G.ops];
    const save = ops.find((o) => o.table === 'leads' && (o.kind === 'insert' || isSave(o)));
    const fired = ops.filter((o) => o.kind === 'select' && ['automations', 'webhook_subscriptions'].includes(o.table)).map((o) => o.table).sort();
    const claims = ops.filter((o) => o.kind === 'update' && o.table === 'leads' && !isSave(o));
    return { ...x, body: parsed, ops, written: save && (save.kind === 'insert' ? save.given : leaves(save, stored)), save, fired, claims };
};
const LEAD = (more = {}) => ({ id: 'l1', orgId: 'org_a', firstName: 'Lu', lastName: 'Lead', status: 'Qualified', convertedAt: null, firstTouchDate: '2026-11-01', ownerId: null, assignedTo: null, score: 50, ...more });
const FIRED = ['automations', 'webhook_subscriptions'];

test('RUN §0.343: a lead first converted fires the webhook and the rules once, its conversion claimed, and is stamped today', async () => {
    const r = await run({ body: { id: 'l1', status: 'Converted' }, stored: LEAD() });
    assert.equal(r.status, 200);
    assert.deepEqual(r.fired, FIRED);
    assert.equal(r.written.convertedAt, today());
    assert.equal(r.claims.length, 1, 'one claim');
    assert.deepEqual(r.claims[0].given, { convertedAt: today() });
    assert.ok(r.ops.some((o) => o.kind === 'batch'), 'the claim and the write in one batch');
    // The claim is the batch's first statement: the write lands only after it, in the same transaction.
    const s = read('netlify/functions/leads.mjs');
    const at = s.indexOf('const [claim, rows] = await db.batch([');
    const claimAt = s.indexOf('db.update(leads).set({ convertedAt: today })', at), writeAt = s.indexOf('                    write,\n                ]);', at);
    assert.ok(at > -1 && claimAt > at && writeAt > claimAt, 'the claim first, then the write');
});

test('RUN §0.343 REGRESSION: a lead moved out of Converted and back fires neither again and keeps its first date', async () => {
    const r = await run({ body: { id: 'l1', status: 'Converted' }, stored: LEAD({ convertedAt: '2026-11-16' }) });
    assert.equal(r.status, 200);
    assert.deepEqual(r.fired, [], 'no second lead.converted');
    assert.equal(r.written.convertedAt, '2026-11-16');
    assert.equal(r.claims.length, 0, 'nothing to claim');
});

test('RUN §0.343: stored Converted with no date — saved Converted again fires nothing; a blank stored date is none', async () => {
    const again = await run({ body: { id: 'l1', status: 'Converted', notes: 'x' }, stored: LEAD({ status: 'Converted' }) });
    assert.deepEqual([again.status, again.fired, again.claims.length], [200, [], 0]);
    const blank = await run({ body: { id: 'l1', status: 'Converted' }, stored: LEAD({ convertedAt: '  ' }) });
    assert.deepEqual([blank.status, blank.fired, blank.written.convertedAt], [200, FIRED, today()], 'a stored date of spaces is none: its first conversion');
});

test('RUN §0.343 RACE ("Close it now"): a conversion another save claimed first fires nothing here', async () => {
    const r = await run({ body: { id: 'l1', status: 'Converted' }, stored: LEAD(), claim: [] });
    assert.equal(r.status, 200);
    assert.deepEqual(r.fired, [], 'the other save fired it');
    const q = r.claims[0].sql();
    assert.match(q.text, /^update "leads" set "converted_at" = \$1 where /);
    for (const x of ['"leads"."id" = $', '"leads"."org_id" = $', `nullif(btrim("leads"."converted_at"), '') is null`, `"leads"."status" is distinct from 'Converted'`]) assert.ok(q.text.includes(x), x);
    assert.ok(q.params.includes('l1') && q.params.includes('org_a'));
    // A Sales Rep's claim carries the owner filter its write carries: a lead reassigned since the check is never stamped.
    const rep = await run({ body: { id: 'l1', status: 'Converted' }, stored: LEAD(), role: 'User' });
    assert.ok(rep.claims[0].sql().text.includes('"leads"."owner_id"'), rep.claims[0].sql().text);
});

test('RUN §0.343: a save converting nothing fires nothing and stamps nothing', async () => {
    const r = await run({ body: { id: 'l1', status: 'Working' }, stored: LEAD() });
    assert.deepEqual([r.status, r.fired, r.written.convertedAt ?? null, r.claims.length], [200, [], null, 0]);
});

test('RUN §0.343: a save naming a converted date other than the stored one is refused in words, nothing written', async () => {
    for (const [body, stored] of [
        [{ id: 'l1', status: 'Qualified', convertedAt: null }, LEAD({ status: 'Converted', convertedAt: '2026-11-16' })],
        [{ id: 'l1', convertedAt: '2027-01-01' }, LEAD({ status: 'Converted', convertedAt: '2026-11-16' })],
        [{ id: 'l1', status: 'Converted', convertedAt: null }, LEAD({ convertedAt: '2026-11-16' })],
        [{ id: 'l1', status: 'Converted', convertedAt: '2026-01-01' }, LEAD()],
    ]) {
        const r = await run({ body, stored });
        assert.deepEqual([r.status, r.body, r.wrote], [400, { error: WORDS, field: 'convertedAt' }, false], JSON.stringify(body));
    }
});

test('RUN §0.343: the stored date named again is taken; none when none is stored is taken', async () => {
    const held = await run({ body: { id: 'l1', status: 'Converted', convertedAt: '2026-11-16' }, stored: LEAD({ convertedAt: '2026-11-16' }) });
    assert.deepEqual([held.status, held.fired, held.written.convertedAt], [200, [], '2026-11-16']);
    const none = await run({ body: { id: 'l1', notes: 'n', convertedAt: null }, stored: LEAD() });
    assert.deepEqual([none.status, none.written.convertedAt ?? null], [200, null]);
    const empty = await run({ body: { id: 'l1', notes: 'n', convertedAt: '' }, stored: LEAD() });
    assert.equal(empty.status, 200);
});

test('RUN §0.343: a create naming a converted date is refused — single, and a batch whole naming its rows', async () => {
    const one = await run({ method: 'POST', body: { id: 'l9', status: 'New', convertedAt: '2026-01-01' } });
    assert.deepEqual([one.status, one.body, one.wrote], [400, { error: WORDS, field: 'convertedAt' }, false]);
    const many = await run({ method: 'POST', body: [{ id: 'a' }, { id: 'b', convertedAt: '2026-01-01' }, { id: 'c', convertedAt: '2026-02-02' }] });
    assert.deepEqual([many.status, many.body, many.wrote], [400, { error: WORDS, field: 'convertedAt', ids: ['b', 'c'] }, false]);
    const nulled = await run({ method: 'POST', body: { id: 'l8', convertedAt: null } });
    assert.equal(nulled.status, 201);
});

test('RUN §0.343: the write holds a stored date in its own SQL', async () => {
    const r = await run({ body: { id: 'l1', notes: 'n' }, stored: LEAD({ convertedAt: '2026-11-16' }) });
    assert.match(r.save.sql().text, /"converted_at" = coalesce\(nullif\(btrim\("leads"\."converted_at"\), ''\), \$\d+\)/);
});

test('PURE §0.343: convertedAtRefused and firstConversion', () => {
    const { convertedAtRefused: R, firstConversion: F, CONVERTED_AT_WORDS } = LC;
    assert.equal(CONVERTED_AT_WORDS, WORDS);
    const no = { error: WORDS, field: 'convertedAt' };
    for (const [body, stored, want] of [
        [{}, { convertedAt: '2026-11-16' }, null],
        [{ convertedAt: null }, { convertedAt: '2026-11-16' }, no],
        [{ convertedAt: '2026-11-16' }, { convertedAt: '2026-11-16' }, null],
        [{ convertedAt: '' }, { convertedAt: null }, null],
        [{ convertedAt: '  ' }, { convertedAt: '' }, null],
        [{ convertedAt: null }, null, null],
        [{ convertedAt: '2026-01-01' }, null, no],
        [{ convertedAt: 'x' }, { convertedAt: null }, no],
        [{ convertedAt: 'x' }, { convertedAt: 'x' }, null],
        [null, null, null],
        ['s', null, null],
    ]) assert.deepEqual(R(body, stored), want, JSON.stringify([body, stored]));
    for (const [stored, written, want] of [
        [{ status: 'Qualified', convertedAt: null }, { status: 'Converted' }, true],
        [{ status: 'Qualified', convertedAt: '2026-11-16' }, { status: 'Converted' }, false],
        [{ status: 'Converted', convertedAt: null }, { status: 'Converted' }, false],
        [{ status: 'New', convertedAt: '  ' }, { status: 'Converted' }, true],
        [{ status: 'New', convertedAt: null }, { status: 'Working' }, false],
        [null, { status: 'Converted' }, false],
        [{ status: 'New' }, null, false],
    ]) assert.equal(F(stored, written), want, JSON.stringify([stored, written]));
});

test('WIRING §0.343: both lead.converted dispatches stand under the one first-conversion gate; the old gate and its comment gone', () => {
    const raw = read('netlify/functions/leads.mjs');
    const s = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
    const gate = 'if (claimedConversion) {';
    assert.equal(count(s, gate), 1);
    for (const x of ["await dispatchWebhook(orgId, 'lead.converted', {", "dispatchAutomations(orgId, 'lead.converted', leadEventData(upserted), { outside: fromWebForm(upserted) })"]) {
        assert.ok(s.includes(gate) && s.includes(x) && s.indexOf(gate) < s.indexOf(x), x);
        assert.equal(count(s, x), 1, x);
    }
    assert.ok(s.includes('const firstConvert = firstConversion(existing, clean);') && s.indexOf('const firstConvert = firstConversion(existing, clean);') < s.indexOf(gate));
    assert.ok(!s.includes('wasConverted'));
    assert.ok(!raw.includes('only fires the first time status flips to Converted'));
    assert.equal(count(s, 'convertedAtRefused('), 4, 'the batch (its rows and its answer), the single create, the PUT');
    assert.equal(count(s, "'lead.converted'"), 2, 'the webhook and the rules — nowhere else');
});

test('THE GUARD §0.343: every function naming a lead\'s converted date is named; lead.converted fired by leads.mjs alone', () => {
    const dir = new URL('netlify/functions/', ROOT);
    const files = readdirSync(dir).filter((n) => n.endsWith('.mjs'));
    assert.deepEqual(files.filter((f) => /convertedAt|converted_at/.test(read(`netlify/functions/${f}`))).sort(), ['_audit.mjs', 'leads.mjs', 'public-api.mjs'],
        'leads.mjs writes it (the server\'s alone); public-api.mjs reads it; _audit.mjs leaves it out of a save\'s words (§0.416)');
    // Moved in §0.347: the event list lives in src/utils/webhookSubs.js (the endpoint, its screen and the API page read it).
    assert.deepEqual(files.filter((f) => read(`netlify/functions/${f}`).includes("'lead.converted'")).sort(), ['leads.mjs'],
        'fired by leads.mjs alone');
    assert.equal(count(read('src/utils/webhookSubs.js'), "'lead.converted'"), 1, 'the event list names it once');
});

test('API PAGE §0.343 (amendment #12, review #2): the leads section says what the endpoint does — the date the server\'s, the event once, the PUT an update', () => {
    const docs = read('public/api-docs.html');
    for (const x of [
        'Converting a lead (setting <code>status: "Converted"</code>) for the first time sets <code>convertedAt</code>; it is the server\'s — never cleared or moved.</p>',
        '<tr><td>convertedAt</td><td>string</td><td>Set by the server to the day (UTC) the lead is first converted; never cleared or moved. A create or save naming another value is refused (400, <code>field: "convertedAt"</code>).</td></tr>',
        '<p>Updates the lead with this <code>id</code>. A lead this organization does not hold is a <code>404</code>: a PUT never creates a lead (create one with POST); fields left out keep their stored values. Setting <code>status: "Converted"</code> for the first time sets <code>convertedAt</code> and fires the <code>lead.converted</code> webhook — once per lead: a lead moved out of Converted and back fires it no more.</p>',
        '<td>A lead\'s status is first set to "Converted" (once per lead).</td>',
    ]) assert.equal(count(docs, x), 1, x);
    for (const old of ['auto-sets <code>convertedAt</code>', 'Auto-set to today when', 'auto-populates <code>convertedAt</code>']) assert.equal(count(docs, old), 0, old);
});

test('this file runs in the harness — in SUITES', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/lead-converted.test.mjs'), 'SUITES runs this file');
});
