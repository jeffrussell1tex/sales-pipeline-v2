// tests/merged-puts.test.mjs — a save of a merged-away record, and a delete's Undo of one (state §0.389; the batch plan's step 46;
// OPEN_ITEMS "Found in §0.282" (a) and (b), §4.2 undo-parent-retiered; guide §18b203).
//
// A tab loaded before a merge still listed the record merged away: its Delete was refused (§0.282) but its save was not — it
// wrote onto a row no list shows, and an account's rename there carried onto the records merged away with it. And a press
// that deleted a survivor with the record merged into it put the second back live, a duplicate whose merge could never be
// undone. And an Undo put a business unit back under a parent made a business unit since.
//
// The endpoints run with the database faked (tests/gates/engine.mjs), each statement read as drizzle writes it; the real
// database runs the same in tests/integration/merged-delete.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from './gates/engine.mjs';
import { mergedPutWords } from '../src/utils/mergedDelete.js';
import { restoreBody, mergeMarkOf } from '../src/utils/restoredCreated.js';
import { parentsFirst, restorePlace, undoOfDeletes } from '../src/utils/accountParent.js';
import { receiptFromUpdate, describeReceipt } from '../src/utils/importReceipt.js';
import { makeBulkClient } from '../src/utils/bulkClient.js';

const G = globalThis.__gates;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const ADMIN = { userId: 'user_me', orgId: 'org_a', userRole: 'Admin', managedReps: [], error: null };
const REP = { userId: 'user_olive', orgId: 'org_a', userRole: 'User', managedReps: [], error: null };
const ME = { id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Me', email: 'me@itest.invalid', role: 'Admin', active: true, profile: {} };
const OLIVE = { id: 'usr_olive', clerkUserId: 'user_olive', orgId: 'org_a', name: 'Olive', email: 'olive@itest.invalid', role: 'User', active: true, profile: {} };
const KINDS = {
    account: { f: 'accounts', gone: (o = {}) => ({ id: 'old', orgId: 'org_a', name: 'Acme Old', accountTier: 'account', parentAccountId: null, ownerId: 'usr_olive', mergeArchived: true, mergedIntoId: 'keep', ...o }),
        keep: (o = {}) => ({ id: 'keep', orgId: 'org_a', name: 'Acme Kept', accountTier: 'account', parentAccountId: null, ownerId: 'usr_olive', mergeArchived: false, mergedIntoId: null, ...o }), change: { city: 'Dallas' }, names: ['Acme Old', 'Acme Kept'] },
    contact: { f: 'contacts', gone: (o = {}) => ({ id: 'old', orgId: 'org_a', firstName: 'Dana', lastName: 'Old', managers: [], directReports: [], ownerId: 'usr_olive', mergeArchived: true, mergedIntoId: 'keep', ...o }),
        keep: (o = {}) => ({ id: 'keep', orgId: 'org_a', firstName: 'Dana', lastName: 'Kept', managers: [], directReports: [], ownerId: 'usr_olive', mergeArchived: false, mergedIntoId: null, ...o }), change: { city: 'Dallas' }, names: ['Dana Old', 'Dana Kept'] },
};
// The table's stored rows: a read by id answers the row its own SQL names; a write the row it was handed (`wrote`: its answer).
const run = async (f, method, body, { auth = ADMIN, stored = [], execute = null, wrote, qs = {} } = {}) => {
    invalidateRoster();
    let reads = 0;
    const rowsNow = () => (typeof stored === 'function' ? stored(reads) : stored);
    Object.assign(G, { ops: [], sql: true, auth, execute, rows: (op) => {
        if (op.table === 'users') return auth === REP ? [OLIVE, ME] : [ME, OLIVE];
        if (op.table !== f) return [];
        if (op.kind === 'select') { reads++; const q = op.sql(); const ids = rowsNow().filter((r) => q.params.includes(r.id)); return /"id" (=|in) /.test(q.text) ? ids : rowsNow(); }
        if (wrote !== undefined) return wrote;
        if (op.kind === 'insert') return [Object.fromEntries(Object.entries(op.given).filter(([, v]) => !v?.queryChunks))];   // a value written in SQL is the database's to answer
        return rowsNow().filter((r) => op.sql().params.includes(r.id)).map((r) => ({ ...r, ...(op.kind === 'update' ? op.given : {}) }));
    } });
    const r = await (await load(f))({ httpMethod: method, headers: {}, queryStringParameters: qs, body: body ? JSON.stringify(body) : null }, {});
    return { status: r.statusCode, body: JSON.parse(r.body), ops: G.ops };
};
const writes = (r) => r.ops.filter((o) => ['insert', 'update', 'delete', 'batch'].includes(o.kind));

test('MP1 the words of a refused save: the record it lives on in named, two of one name told apart, a hidden one unnamed', () => {
    assert.equal(mergedPutWords('account', ' Acme Old ', 'Acme Kept'), '“Acme Old” was merged into “Acme Kept” — nothing was saved. It is part of “Acme Kept” now.');
    assert.equal(mergedPutWords('contact', 'Sam Twin', 'Sam Twin'), 'This contact was merged into another contact also named “Sam Twin” — nothing was saved. It is part of that contact now.');
    assert.equal(mergedPutWords('contact', '', 'Sam Twin'), 'This contact was merged into another contact also named “Sam Twin” — nothing was saved. It is part of that contact now.');
    assert.equal(mergedPutWords('account', 'Acme Old', ''), 'This account was merged into another account — nothing was saved.');
});

test('MP2 a save of a merged-away account or contact is refused 409 merged, nothing written — an Admin and a rep alike', async () => {
    for (const [kind, k] of Object.entries(KINDS)) for (const auth of [ADMIN, REP]) {
        const r = await run(k.f, 'PUT', { id: 'old', ...k.change }, { auth, stored: [k.gone(), k.keep()] });
        assert.deepEqual([r.status, r.body.code, r.body.mergedIntoId], [409, 'merged', 'keep'], `${kind} as ${auth.userRole}: ${JSON.stringify(r.body)}`);
        assert.equal(r.body.error, mergedPutWords(kind, ...k.names));
        assert.equal(writes(r).length, 0, `${kind}: REGRESSION: a save written onto a record no list shows`);
    }
});

test("MP3 a rep is told the record it lives on in only where they may read it; another rep's merged-away record is refused for ownership first", async () => {
    for (const [kind, k] of Object.entries(KINDS)) {
        const hidden = await run(k.f, 'PUT', { id: 'old', ...k.change }, { auth: REP, stored: [k.gone(), k.keep({ ownerId: 'usr_me' })] });
        assert.deepEqual([hidden.status, hidden.body.code, hidden.body.mergedIntoId], [409, 'merged', null], kind);
        assert.equal(hidden.body.error, mergedPutWords(kind, k.names[0], ''));
        assert.ok(!JSON.stringify(hidden.body).includes('Kept'), 'REGRESSION: a record the rep may not read named');
        const open = await run(k.f, 'PUT', { id: 'old', ...k.change }, { auth: REP, stored: [k.gone(), k.keep({ ownerId: null })] });
        assert.equal(open.body.mergedIntoId, 'keep', "nobody's is named");
        const theirs = await run(k.f, 'PUT', { id: 'old', ...k.change }, { auth: REP, stored: [k.gone({ ownerId: 'usr_me' }), k.keep()] });
        assert.deepEqual([theirs.status, theirs.body.code], [403, undefined], 'not theirs: told nothing of the merge');
        // The null === null collision: a caller with no id reads nobody's, never "their own".
        const none = await run(k.f, 'PUT', { id: 'old', ...k.change }, { auth: ADMIN, stored: [k.gone(), k.keep({ ownerId: 'usr_me' })] });
        assert.equal(none.body.mergedIntoId, 'keep', 'an Admin is told any');
    }
});

test('MP4 one whose survivor is gone still saves, as it deletes (never stranded); a live record saves; each write says not merged in its own SQL', async () => {
    for (const [kind, k] of Object.entries(KINDS)) {
        assert.equal((await run(k.f, 'PUT', { id: 'old', ...k.change }, { stored: [k.gone()] })).status, 200, `${kind}: its survivor gone`);
        const live = await run(k.f, 'PUT', { id: 'keep', ...k.change }, { stored: [k.keep()] });
        assert.equal(live.status, 200, JSON.stringify(live.body));
        const said = (live.ops.find((o) => o.kind === 'execute') || live.ops.find((o) => o.kind === 'update' && o.table === k.f)).sql();
        assert.match(said.text, /"merge_archived" is not true or not exists \(select 1 from "(accounts|contacts)" s where s\.id = /, `${kind}: ${said.text}`);
        assert.ok(said.params.includes('org_a') && said.params.includes('keep'), 'its row, in this org');
    }
});

test('MP5 merged away between the check and the write: refused as merged, not as another rep\'s; deleted since: a 404 — a contact is never written again', async () => {
    const c = KINDS.contact;
    // The first read finds it live, the write matches no row, and the re-read finds it merged away.
    const merged = await run('contacts', 'PUT', { id: 'old', ...c.change }, { stored: (n) => (n <= 1 ? [c.gone({ mergeArchived: false, mergedIntoId: null }), c.keep()] : [c.gone(), c.keep()]), wrote: [] });
    assert.deepEqual([merged.status, merged.body.code], [409, 'merged'], JSON.stringify(merged.body));
    const gone = await run('contacts', 'PUT', { id: 'old', ...c.change }, { stored: (n) => (n <= 1 ? [c.keep({ id: 'old' })] : []), wrote: [] });
    assert.equal(gone.status, 404, JSON.stringify(gone.body));
    assert.ok(!gone.ops.some((o) => o.kind === 'insert' && o.table === 'contacts'), 'REGRESSION: a deleted contact written again by an edit');
    // An account's batch opens with the claim, which aborts it whole.
    const a = KINDS.account, abort = () => { throw Object.assign(new Error('division by zero'), { cause: { code: '22012' } }); };
    for (const auth of [ADMIN, REP]) {
        const lost = await run('accounts', 'PUT', { id: 'old', ...a.change }, { auth, stored: (n) => (n <= 1 ? [a.gone({ mergeArchived: false, mergedIntoId: null }), a.keep()] : [a.gone(), a.keep()]), execute: abort });
        assert.deepEqual([lost.status, lost.body.code], [409, 'merged'], `${auth.userRole}: ${JSON.stringify(lost.body)}`);
        const away = await run('accounts', 'PUT', { id: 'old', ...a.change }, { auth, stored: (n) => (n <= 1 ? [a.keep({ id: 'old' })] : []), execute: abort });
        assert.equal(away.status, 404, `${auth.userRole}: ${JSON.stringify(away.body)}`);
        const [batch] = lost.ops.filter((o) => o.kind === 'batch');
        assert.equal(batch.list[0].kind, 'execute', 'the claim first');
    }
});

test("MP6 a delete's Undo of a lifted merged-away sub-account is let through — an Admin's alone, and only naming a parent", async () => {
    const a = KINDS.account, stored = [a.gone(), a.keep(), a.keep({ id: 'top', name: 'Top Co' })];
    const back = { id: 'old', parentAccountId: 'top', accountTier: 'business_unit', restore: true };
    const r = await run('accounts', 'PUT', back, { stored });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const claim = r.ops.find((o) => o.kind === 'execute').sql();
    assert.ok(!/merge_archived/.test(claim.text), 'its claim asks only that the row stands');
    for (const [body, auth] of [[back, REP], [{ ...back, parentAccountId: null }, ADMIN], [{ ...back, restore: 'yes' }, ADMIN]]) {
        const no = await run('accounts', 'PUT', body, { auth, stored });
        assert.deepEqual([no.status, no.body.code], [409, 'merged'], JSON.stringify([body, auth.userRole]));
    }
});

test('MP7 an import\'s Overwrite writes no merged-away row and says which; the rest land; one whose survivor is gone is written, one the caller may not save stays forbidden', async () => {
    for (const [kind, k] of Object.entries(KINDS)) {
        const live = k.keep({ id: 'live' });
        const r = await run(k.f, 'PUT', [{ id: 'old', phone: '1' }, { id: 'live', phone: '2' }], { stored: [k.gone(), k.keep(), live] });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual(r.body.merged, ['old'], kind);
        const sent = JSON.stringify(r.ops.filter((o) => o.kind === 'insert' && o.table === k.f).map((o) => o.given));
        assert.ok(sent.includes('"live"') && !sent.includes('"old"'), `${kind}: REGRESSION: an import written onto a record no list shows — ${sent}`);
        assert.deepEqual((await run(k.f, 'PUT', [{ id: 'old', phone: '1' }], { stored: [k.gone()] })).body.merged, [], 'its survivor gone');
        assert.deepEqual((await run(k.f, 'PUT', [{ id: 'old', phone: '1' }], { stored: [k.gone({ mergeArchived: false }), k.keep()] })).body.merged, [], 'one not marked is live, whatever it names');
        const theirs = await run(k.f, 'PUT', [{ id: 'old', phone: '1' }], { auth: REP, stored: [k.gone({ ownerId: 'usr_me' }), k.keep()] });
        assert.deepEqual([theirs.body.merged, theirs.body.forbidden], [[], ['old']], "another rep's: forbidden, its merge not told");
        const ask = r.ops.find((o) => o.kind === 'select' && o.table === k.f && o.fields && Object.keys(o.fields).join() === 'id' && o.sql().params.includes('keep')).sql();
        assert.ok(ask.params.includes('org_a'), 'the survivors asked in this org');
    }
});

test("MP16 a merge landing after an Overwrite's check: the write's own SQL skips the row, answered merged, never another rep's; one reassigned since stays forbidden", async () => {
    for (const [kind, k] of Object.entries(KINDS)) {
        // Live at the endpoint's read; the write skips it (no row answered); merged away in every read after.
        const after = (then) => (reads) => (reads <= 1 ? [k.gone({ mergeArchived: false, mergedIntoId: null }), k.keep()] : then);
        const race = (then, auth = ADMIN) => run(k.f, 'PUT', [{ id: 'old', phone: '1' }], { auth, stored: after(then), wrote: [] });
        const r = await race([k.gone(), k.keep()]);
        assert.deepEqual([r.status, r.body.updated, r.body.merged, r.body.forbidden], [200, 0, ['old'], []], `${kind}: REGRESSION: ${JSON.stringify(r.body)}`);
        const put = r.ops.find((o) => o.kind === 'insert' && o.table === k.f).sql().text;
        assert.match(put, /do update set[\s\S]*where \(?"\w+"\."org_id" = \$\d+ and \("\w+"\."merge_archived" is not true or not exists/, 'held in the write itself');
        const again = r.ops.filter((o) => o.kind === 'select' && o.table === k.f).map((o) => o.sql()).filter((q) => q.params.includes('old'));
        assert.ok(again.length > 2 && again.every((q) => q.params.includes('org_a')), 'read again, in this org');
        assert.deepEqual((({ merged, forbidden }) => [merged, forbidden])((await race([k.gone({ ownerId: 'usr_me' }), k.keep()], REP)).body), [[], ['old']], "another rep's since: its merge not told");
        assert.deepEqual((({ merged, forbidden }) => [merged, forbidden])((await race([k.gone()])).body), [[], ['old']], 'its survivor gone: not said as merged');
        const both = await run(k.f, 'PUT', [{ id: 'old', phone: '1' }, { id: 'o2', phone: '1' }], { stored: (n) => [k.gone(), k.keep(), n <= 1 ? k.gone({ id: 'o2', mergeArchived: false }) : k.gone({ id: 'o2' })], wrote: [] });
        assert.deepEqual([both.body.merged, both.body.forbidden], [['old', 'o2'], []], 'beside one merged away before');
    }
});

test('MP17 the read after the write failing is no failed import: what landed is answered, the row skipped forbidden', async () => {
    const quiet = console.error; console.error = () => {};
    try {
        for (const [kind, k] of Object.entries(KINDS)) {
            let wrote = false;
            const r = await run(k.f, 'PUT', [{ id: 'old', phone: '1' }], { wrote: [], stored: () => { if (G.ops.some((o) => o.kind === 'insert')) { wrote = true; throw new Error('the database went away'); } return [k.gone({ mergeArchived: false }), k.keep()]; } });
            assert.ok(wrote, 'read after the write');
            assert.deepEqual([r.status, r.body.merged, r.body.forbidden], [200, [], ['old']], kind);
        }
    } finally { console.error = quiet; }
});

test('MP8 the receipt and the sender carry them: counted out of what landed, and said', async () => {
    const r = receiptFromUpdate({ attempted: 3, updated: 2, merged: ['old'] });
    assert.equal(r.merged, 1);
    assert.match(describeReceipt({ ...r, failed: 1 }), /1 merged into another record since/);
    assert.ok(!/merged into another record/.test(describeReceipt(receiptFromUpdate({ attempted: 2, updated: 1, forbidden: ['x'] }))));
    const client = makeBulkClient(async () => ({ ok: true, status: 200, json: async () => ({ updated: 1, notFound: [], forbidden: [], merged: ['old'] }) }));
    const out = await client.putBulk('/x', [{ id: 'old' }, { id: 'live' }]);
    assert.deepEqual([out.merged, out.updated, out.discrepancy, out.appliedIds], [['old'], 1, 0, ['live']], 'REGRESSION: a row the server left unwritten shown as applied');
});

// ── A delete's Undo of a record merged away ──

test("MP9 the delete answers the merge mark as stored, and the Undo re-sends the answer's, never the screen's", async () => {
    const c = KINDS.contact;
    const r = await run('contacts', 'DELETE', null, { qs: { id: 'old' }, stored: [c.gone()] });
    assert.deepEqual([r.status, r.body.mergeArchived, r.body.mergedIntoId], [200, true, 'keep'], JSON.stringify(r.body));
    assert.deepEqual(mergeMarkOf(r.body), { mergeArchived: true, mergedIntoId: 'keep' });
    for (const none of [null, {}, { mergeArchived: true }, { mergeArchived: 'true', mergedIntoId: 'keep' }, { mergeArchived: false, mergedIntoId: 'keep' }]) assert.deepEqual(mergeMarkOf(none), {}, JSON.stringify(none));
    assert.deepEqual(restoreBody({ id: 'old', mergeArchived: true, mergedIntoId: 'stale' }, { success: true }), { id: 'old', restore: true }, "the screen's own mark dropped");
    assert.deepEqual(restoreBody({ id: 'old' }, r.body), { id: 'old', restore: true, mergeArchived: true, mergedIntoId: 'keep' });
});

test("MP10 a restore writes the mark only as this org's merge log and survivor bear it out, inside the insert; anything else comes back live", async () => {
    for (const [kind, k] of Object.entries(KINDS)) {
        const body = { ...k.gone(), restore: true };
        const r = await run(k.f, 'POST', body, { stored: [k.keep()] });
        assert.equal(r.status, 201, JSON.stringify(r.body));
        const q = r.ops.find((o) => o.kind === 'insert' && o.table === k.f).sql();
        const sub = new RegExp(`\\(select s\\.id from "${k.f}" s where s\\.id = \\$\\d+ and s\\.org_id = \\$\\d+ and exists \\(select 1 from "merge_log" l where l\\.org_id = \\$\\d+ and l\\.entity_type = \\$\\d+ and l\\.archived_id = \\$\\d+ and l\\.survivor_id = \\$\\d+ and l\\.status = 'merged'\\)\\)`, 'g');
        const said = q.text.match(sub) || [];
        assert.equal(said.length, 2, `${kind}: the mark and the id, each asked of the log — ${q.text.slice(-900)}`);
        assert.match(q.text, /'merged'\)\) is not null/, 'the mark is that the survivor stands');
        const at = [...said[0].matchAll(/\$(\d+)/g)].map((m) => q.params[m[1] - 1]);
        assert.deepEqual(at, ['keep', 'org_a', 'org_a', kind, 'old', 'keep']);
        // No restore, or no whole mark: no such statement, and no mark.
        for (const [what, sent, auth] of [['a create', { ...body, name: 'New Co', restore: undefined }, ADMIN], ['no survivor named', { ...body, mergedIntoId: null }, ADMIN], ['a mark that is no mark', { ...body, mergeArchived: 'true' }, ADMIN],
            ['an id that is no text', { ...body, mergedIntoId: 5 }, ADMIN], ...(kind === 'account' ? [["a rep's marked create", { ...body, name: 'New Co' }, REP]] : [])]) {
            const n = await run(k.f, 'POST', sent, { auth });
            const ins = n.ops.find((o) => o.kind === 'insert' && o.table === k.f);
            assert.equal(n.status, 201, `${what}: ${JSON.stringify(n.body)}`);
            assert.ok(!/merge_log/.test(ins.sql().text) && ins.given.mergeArchived === undefined && ins.given.mergedIntoId === undefined, `${kind}: ${what} — a mark written off a body`);
        }
    }
});

test('MP11 the survivor is posted back before the record merged into it, whichever was pressed first; a loop is cut and every row kept once', () => {
    const ids = (l) => parentsFirst(l).map((r) => r.id);
    assert.deepEqual(ids([{ id: 'old', mergedIntoId: 'keep' }, { id: 'keep' }]), ['keep', 'old']);
    assert.deepEqual(ids([{ id: 'old', mergedIntoId: 'keep', parentAccountId: 'p' }, { id: 'keep', parentAccountId: 'g' }, { id: 'p' }, { id: 'g' }]), ['p', 'g', 'keep', 'old']);
    assert.deepEqual(ids([{ id: 'a', mergedIntoId: 'b' }, { id: 'b', mergedIntoId: 'a' }]).sort(), ['a', 'b']);
    assert.deepEqual(ids([{ id: 'a', mergedIntoId: 'elsewhere' }]), ['a']);
});

// ── A delete's Undo under a parent whose tier changed since ──

const TREE = (tier) => [{ id: 'g', name: 'Gulf', accountTier: tier, parentAccountId: null, mergeArchived: false }];
const put = (tier, now, then) => restorePlace(TREE(now), { selfId: 'p', selfName: 'Port', parentId: 'g', tier, parentTierThen: then });

test("MP12 a parent made a business unit since the delete refuses a business unit put back under it, in words; one that still ranks below, or a parent as it was, comes back exactly", () => {
    assert.deepEqual(put('business_unit', 'business_unit', 'account'), { status: 400, error: "“Gulf” is a business unit now — “Port” can't be put back under it as a business unit." });
    assert.equal(put('site', 'business_unit', 'account').error, undefined, 'a site still ranks below');
    assert.equal(put('business_unit', 'account', 'account').error, undefined);
    assert.equal(put('business_unit', 'business_unit', 'business_unit').error, undefined, 'a legacy shape, its parent unchanged, comes back (D21)');
    for (const none of [null, undefined, '', 'nonsense', 5]) assert.equal(put('business_unit', 'business_unit', none).error, undefined, `none named, none asked: ${none}`);
    assert.equal(put('account', 'account', 'business_unit').error !== undefined, true, 'a parent moved up the same: it ranks beside it now');
});

test("MP13 the delete answers its parent's tier as it stood, and the restore is held to it", async () => {
    const child = KINDS.account.keep({ id: 'p', name: 'Port', accountTier: 'business_unit', parentAccountId: 'g' });
    const d = await run('accounts', 'DELETE', null, { qs: { id: 'p' }, stored: [child], wrote: [{ ...child, parentTier: 'account' }] });
    assert.equal(d.status, 200, JSON.stringify(d.body));
    assert.equal(d.body.deleted.parentTier, 'account');
    const stored = [KINDS.account.keep({ id: 'g', name: 'Gulf', accountTier: 'business_unit' })];
    const r = await run('accounts', 'POST', { ...d.body.deleted, restore: true }, { stored });
    assert.deepEqual([r.status, r.body.error, writes(r).length], [400, "“Gulf” is a business unit now — “Port” can't be put back under it as a business unit.", 0]);
    assert.equal((await run('accounts', 'POST', { ...d.body.deleted, parentTier: 'business_unit', restore: true }, { stored })).status, 201, 'unchanged since: back as stored');
});

test("MP14 one press over a family holds each row to its parent's tier from before the press", () => {
    const X = { id: 'x', parentAccountId: null, accountTier: 'account', parentTier: null }, P = { id: 'p', parentAccountId: null, accountTier: 'account', parentTier: null };
    const K = { id: 'k', parentAccountId: 'p', accountTier: 'business_unit', parentTier: 'account' };   // P lifted to an account by X's delete
    const lift = { id: 'p', parentAccountId: 'x', accountTier: 'business_unit' };
    const r = undoOfDeletes([{ deleted: X, children: [lift] }, { deleted: K, children: [] }]);
    assert.equal(r.deleted.find((a) => a.id === 'k').parentTier, 'business_unit', "the lifted parent's own tier: this press's lift is no change since");
    const both = undoOfDeletes([{ deleted: X, children: [lift] }, { deleted: P, children: [] }]);
    assert.deepEqual(both.deleted.find((a) => a.id === 'p'), { id: 'p', parentAccountId: 'x', accountTier: 'business_unit', parentTier: null }, 'a lifted row is posted back with its own parent: none asked');
    // Lifted by this press, then moved by another session before its own delete: posted back under the parent it had, not held to the other's tier.
    const moved = undoOfDeletes([{ deleted: X, children: [lift] }, { deleted: { ...P, parentAccountId: 'z', parentTier: 'account' }, children: [] }]);
    assert.deepEqual([moved.deleted[1].parentAccountId, moved.deleted[1].parentTier], ['x', null]);
    const old = undoOfDeletes([{ deleted: { id: 'k', parentAccountId: 'p' }, children: [] }]);
    assert.deepEqual(old.deleted, [{ id: 'k', parentAccountId: 'p' }], 'an answer with no parent tier gains none');
});

test('MP15 both rails read their list again on a merged refusal, so the rail says so and leads to the record', () => {
    assert.ok(read('src/hooks/useAccounts.js').includes("if (res.status === 409 && [NAME_TAKEN, 'merged'].includes(body?.code)) loadAccounts();"));
    assert.ok(read('src/hooks/useContacts.js').includes("if (res.status === 409 && body?.code === 'merged') loadContacts();"));
});
