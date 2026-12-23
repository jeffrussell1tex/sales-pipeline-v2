// tests/maker-quotes.test.mjs — who made a quote is the server's (state §0.250, guide §18b125 rule 2; OPEN_ITEMS §4.6,
// the maker items — Jeff, 14 Nov: "Start the maker items", all Recommended).
// A create stamps the caller's member name from this org's roster (getCallerName), none when it names none — never a
// body's; a New version is a create, so its maker is whoever made that version; a save keeps the stored one; the
// allowlist leaves the maker out; the screens send none; the API page says the server sets it.
// RUN (§18b23 — quotes.mjs imports db/index.js and cannot load under `npm test`): the allowlist and sanitize, the
// create's basePayload and the save's merged row and payload are lifted out of quotes.mjs AS WRITTEN and run on a
// forged body. WIRING by scan: the POST's exact stamp, no body's maker read anywhere in the file, the screens' two
// creates, the API page. The handler against a real database: tests/integration/quotes-access.itest.mjs (MAKER).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fitColumn, COLUMN_MAX } from '../src/utils/columnFit.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const code = (src) => src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, a); const j = s.indexOf(b, i + a.length); assert.ok(j > i, b); return s.slice(i, j); };
const inner = (s, a, b) => between(s, a, b).slice(a.length);
const count = (s, needle) => s.split(needle).length - 1;
const order = (s, ...needles) => {
    let at = -1;
    for (const n of needles) { const i = s.indexOf(n, at + 1); assert.ok(i > at, `in order: ${n}`); at = i; }
};
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

const SRC = read('netlify/functions/quotes.mjs');
const POST = between(SRC, "if (event.httpMethod === 'POST') {", "if (event.httpMethod === 'PUT') {");
const PUT = between(SRC, "if (event.httpMethod === 'PUT') {", "if (event.httpMethod === 'DELETE') {");
const STAMP = 'createdBy: (await getCallerName(auth.userId, orgId, { fresh: true })) || null,';   // the name stored, read past the cache (§0.365)

// The file's own allowlist and sanitize, run.
const sanitizeOf = () => {
    const list = between(SRC, 'const ALLOWED_FIELDS = [', '];') + '];';
    const fn = between(SRC, 'function sanitize(data) {', '\n}\n') + '\n}';
    // Moved (§0.335): the sanitize cuts a quote's name to its column — it runs with fitColumn and the column's length.
    return new Function('fitColumn', 'quotes', `${list}\n${fn}\nreturn sanitize;`)(fitColumn, { name: { length: COLUMN_MAX['quotes.name'] } });
};
const FORGED = Object.freeze({ id: 'q_1', opportunityId: 'opp_1', name: 'Q v1', createdBy: 'Mallory', notes: 'n' });

// ── the allowlist, RUN ───────────────────────────────────────────────────────

test('the allowlist leaves the maker out: sanitize drops a body\'s createdBy and keeps what a quote writes', () => {
    const sanitize = sanitizeOf();
    const out = sanitize({ ...FORGED });
    assert.ok(!('createdBy' in out), 'REGRESSION: the body names the maker');
    assert.deepEqual(out, { id: 'q_1', opportunityId: 'opp_1', name: 'Q v1', notes: 'n' });
    assert.equal(sanitize({ name: 'n'.repeat(600) }).name, 'n'.repeat(500), 'a name over its column is cut (§0.335)');
    assert.ok(!('name' in sanitize({ notes: 'n' })), 'a body naming no name gets none');
    const allowed = code(between(SRC, 'const ALLOWED_FIELDS = [', '];'));
    assert.ok(!allowed.includes("'createdBy'"), 'who made a quote is never the body\'s');
    assert.ok(allowed.includes("'notes', 'approvalNote', 'approvalTier', 'approvalReason',"), 'the line it left');
    assert.ok(SRC.includes("    // createdBy is NOT here (guide §18b125 rule 2): who made a quote is the server's, stamped by the POST."));
});

// ── the create, RUN ──────────────────────────────────────────────────────────

const basePayloadOf = () => {
    const body = inner(POST, 'const basePayload = {', '\n            };');
    return new AsyncFunction('sanitize', 'data', 'orgId', 'access', 'lineItems', 'totals', 'taxRate', 'taxExempt', 'paymentTerms', 'dealDiscount', 'getCallerName', 'auth',
        `return {${body}\n};`);
};
const runCreate = async (rosterName, data = { ...FORGED }) => {
    const asked = [];
    const getCallerName = async (clerkUserId, orgId) => { asked.push([clerkUserId, orgId]); return rosterName; };
    const payload = await basePayloadOf()(sanitizeOf(), data, 'org_A', { deal: { id: 'opp_1' } }, [], {}, null, null, null, 0, getCallerName, { userId: 'clerk_caller' });
    return { payload, asked };
};

test('a create stamps the caller\'s member name from this org\'s roster — never the body\'s, none when the roster names none', async () => {
    const named = await runCreate('Rep Person');
    assert.equal(named.payload.createdBy, 'Rep Person', 'the roster\'s name');
    assert.deepEqual(named.asked, [['clerk_caller', 'org_A']], 'asked once, by the caller\'s Clerk id in THIS org');
    const none = await runCreate(null);
    assert.equal(none.payload.createdBy, null, 'REGRESSION: the create takes the body\'s maker when the roster names none');
    const blank = await runCreate('');
    assert.equal(blank.payload.createdBy, null, 'a blank name is none');
    const v2 = await runCreate('Manager Person', { ...FORGED, version: 2, quoteNumber: 'Q-2026-001', createdBy: 'Rep Person' });
    assert.equal(v2.payload.createdBy, 'Manager Person', 'a New version is a create: its maker is whoever made it, not the copy\'s');
});

test('the create\'s stamp by scan: the exact line, after the body\'s spread, before the insert; the body\'s maker never read', () => {
    const post = code(POST);
    assert.equal(count(post, STAMP), 1);
    order(post,
        'const basePayload = {',
        '...sanitize(data),',
        STAMP,
        'const done = await db.batch([...claim, db.insert(quotes).values({ ...basePayload, quoteNumber }).onConflictDoNothing({ target: quotes.id }).returning(STAMPED())]);');   // moved pin (§0.277): behind the deal's claim; §0.280: answered with its stamp
    assert.ok(!/data\.createdBy|data\[['"]createdBy['"]\]/.test(code(SRC)), 'REGRESSION: quotes.mjs reads a body\'s maker');
});

// ── the save, RUN ────────────────────────────────────────────────────────────

test('a save keeps the stored maker: the merged row names the stored one and the update never names the column', () => {
    const sanitize = sanitizeOf();
    const mergedBody = inner(PUT, 'const merged = {', '\n            };');
    const existing = { id: 'q_1', orgId: 'org_A', opportunityId: 'opp_1', version: 1, createdBy: 'Rep Person', approvalTier: null, approvalReason: null, approvalNote: null, notes: 'old' };
    const data = { id: 'q_1', createdBy: 'Mallory', notes: 'new' };
    const merged = new Function('existing', 'sanitize', 'data', `return {${mergedBody}\n};`)(existing, sanitize, data);
    assert.equal(merged.createdBy, 'Rep Person', 'the merge holds the stored maker');
    assert.equal(merged.notes, 'new');
    const fields = between(PUT, 'const { id: _id, ...fields } = sanitize(merged);', 'const [updated]');
    const payloadBody = inner(fields, 'const payload = {', '\n            };');
    const { id: _id, ...named } = sanitize(merged);
    const payload = new Function('fields', 'lineItems', 'totals', 'merged', 'to', 'stamps', 'data',
        `return {${payloadBody}\n};`)(named, [], {}, merged, 'Draft', {}, data);
    assert.ok(!('createdBy' in payload), 'REGRESSION: a save writes a maker (the stored row\'s one stands untouched)');
    assert.equal(payload.notes, 'new');
});

test('the save by scan: merged over the stored row with the stored maker; the update is by id and org; no insert', () => {
    const put = code(PUT);
    assert.ok(put.includes('id: existing.id, opportunityId: existing.opportunityId, version: existing.version, createdBy: existing.createdBy,'));
    order(put,
        'const merged = {',
        '...existing, ...sanitize(data),',
        'createdBy: existing.createdBy,',
        'const { id: _id, ...fields } = sanitize(merged);',
        'db.update(quotes).set(payload).where(and(eq(quotes.id, existing.id), eq(quotes.orgId, orgId))).returning(STAMPED()),');   // moved pin (§0.277): the batch's last statement, behind the quote's and the deal's claims; §0.280: answered with its stamp
    assert.ok(!/\.insert\(quotes\)|onConflictDoUpdate/.test(put), 'a save never creates');
    assert.ok(!/createdBy:(?!\s*existing\.createdBy,)/.test(put), 'no other maker in the save');
});

// ── the screens ──────────────────────────────────────────────────────────────

test('the Quotes tab sends no maker: New quote and New version leave it to the server; the Approvals card reads the stored one', () => {
    const tab = code(read('src/Tabs/QuotesTab.jsx'));
    // Moved in §0.262 (the unknown-save rule, Part 6): each create sends its payload through createQuote, which adds only the id.
    const newQuote = between(tab, 'const handleNewQuoteForOpp = async (oppId, template = null) => {', 'const made = await createQuote(payload);');
    // Moved in §0.441: a new version is the server's copy — its body names the deal and the version it copies, no more.
    const newVersion = between(tab, 'const handleNewVersion = async () => {', '\n    };');
    assert.ok(newVersion.includes('const made = await createQuote({ opportunityId: source.opportunityId, versionOf: source.id });') && !newVersion.includes('payload'), 'New version: its body');
    assert.ok(between(tab, 'const createQuote = async (body) => {', '\n    };').includes('const saved = await handleSaveQuote({ ...body, id }, null, { onFailure: (f) => { failure = f; } });'), 'createQuote adds the id alone');
    for (const [name, block] of [['New quote', newQuote], ['New version', newVersion]]) {
        if (name === 'New quote') assert.ok(block.includes('const payload = {') && block.includes("status: 'Draft',"), `${name}: its payload`);
        assert.ok(!/createdBy/.test(block), `REGRESSION: ${name} sends a maker`);
        // The two creates only: the viewer's name was read here only to send it as the maker (elsewhere in the tab a
        // read of it is no maker's business).
        assert.ok(!/\bcurrentUser\b/.test(block), `${name}: the viewer's name is not read (it was only sent as the maker)`);
    }
    assert.ok(!/\bcreatedBy\s*:/.test(tab), 'no screen in the tab names a maker');
    assert.ok(tab.includes("{q.createdBy || '—'}"), 'the Approvals card shows the stored maker, never the viewer');
    const raw = read('src/Tabs/QuotesTab.jsx');
    assert.ok(raw.includes("                // No createdBy: who made it is the server's (guide §18b125 rule 2)"));
});

