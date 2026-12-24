// An id another org holds (state §0.166 — the cross-org audit's lower findings).
// Ids are global keys: a write naming one that another org holds reaches an
// org-scoped upsert that writes nothing. A document create then wrote its
// version and link rows against that org's document, a job create a
// status-history row against its job, and the other creates and PUTs crashed on
// the missing row — a 500 that told the caller the id existed elsewhere — or
// answered 200 with no record. A member's id was the client's, so a create could
// adopt one (a deleted member's personal inbound address names only the id). And
// job-status handed every org's Admin the site's cross-org counts and raw errors.
//
// tests/integration/foreign-ids.itest.mjs proves the behaviour against the
// database for a representative of each kind; this pins the rule in every place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const code = (src) => src.split(/\r?\n/).filter((l) => !l.trim().startsWith('//')).join('\n');
const fn = (name) => code(read(`netlify/functions/${name}.mjs`));

test('a new member\'s id is minted by the server — the screen sends none, and the create never adopts one', () => {
    const u = fn('users');
    assert.ok(u.includes('const clean = withRole(sanitize({ ...data, status: null, active: true, id: newUserId(), clerkUserId: null }), createRole);'), 'REGRESSION: a create adopts the id it is sent');
    assert.ok(!u.includes('data.id || newUserId()'));
    const h = code(read('src/hooks/useUserHandlers.js'));
    assert.ok(h.includes('const { id: _noClientId, ...fields } = userData;'), 'the screen sends no id');
    assert.ok(!h.includes("'usr_' + crypto.randomUUID()"), 'REGRESSION: the screen mints the id again');
    assert.ok(h.includes('const savedUser = data.user;') && h.includes('if (!savedUser || !savedUser.id) {'), 'the member is the row the server answers with');
});

test('a document create never takes over an id, and every key must be one the server issues', () => {
    const d = fn('documents');
    // Moved in §0.267: the id is read first and a taken one refused; then the document, its version 1 and its links are
    // one batch whose document insert is plain — an id taken between the read and the batch fails it whole, so the
    // version and link rows never go in for a document the create did not write.
    const create = d.slice(d.indexOf("if (!action || action === 'create') {"), d.indexOf("if (action === 'new-version') {"));
    assert.ok(!create.includes('onConflictDoUpdate') && !create.includes('onConflictDoNothing({ target: documents.id })'), 'REGRESSION: the create upserts again, or skips a taken id inside the batch');
    assert.ok(create.includes('const [taken] = await db.select({ id: documents.id }).from(documents).where(eq(documents.id, row.id));'));
    assert.ok(create.includes("if (taken) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That document id is already in use.' }) };"), 'REGRESSION: a taken id not refused');
    assert.ok(create.includes('if (taken) return') && create.indexOf('if (taken) return') < create.indexOf('made = await db.batch(['), 'refused before anything is written');
    const batch = create.slice(create.indexOf('made = await db.batch(['), create.indexOf(']);', create.indexOf('made = await db.batch([')));
    assert.ok(batch.includes('db.insert(documents).values(row),') && batch.includes('db.insert(documentVersions).values({') && batch.includes('...(linkRows.length ? [insertLinkRows(linkRows)] : []),'), 'REGRESSION: the version or the links written outside the document\'s batch');
    assert.ok(!create.includes('await db.insert(') && !create.includes('await insertLinks('), 'nothing written on its own');
    assert.ok(d.includes('const KEY_SHAPE = /^[^/]+\\/[^/]+\\/v\\d+\\/[A-Za-z0-9._-]+$/;'));
    assert.ok(d.includes('typeof key === \'string\' && key.startsWith(`${orgId}/${docId}/v${v}/`) && KEY_SHAPE.test(key);'), 'REGRESSION: any key under the prefix is taken');
    assert.ok(d.includes("if (!keyIs(storageKey, orgId, id, 1)) return"), 'a create takes version 1\'s key');
    assert.ok(d.includes("if (!keyIs(storageKey, orgId, id, v)) return"), 'a new version takes the next version\'s key');
    assert.ok(!d.includes('keyBelongsTo'));
    // The owner and each version's author are the caller's roster name — verifyAuth
    // never carried a userName, so all of them read "Unknown" (the §0.166 pane check).
    assert.ok(!d.includes('auth.userName'), 'REGRESSION: a field verifyAuth never sets decides who did it');
    assert.equal(d.split('(await getCallerName(userId, orgId, { fresh: true })) || \x27Unknown\x27').length - 1, 3, 'the create, a new version and a restore — each name stored, read past the cache (§0.365)');
});

test('a job create naming another org\'s job is refused before its status history, notice and audit', () => {
    const j = fn('dispatch-jobs');
    // Moved in §0.444: the history goes in the job's own batch, which a taken id refuses whole (tests/job-create.test.mjs runs it).
    const guard = "if (lost instanceof JobIdTaken) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That job id is already in use.' }) };", batch = j.indexOf('const answers = await db.batch([');
    const job = j.indexOf('db.insert(dispatchJobs).values(row).returning(),', batch), history = j.indexOf("db.insert(dispatchJobStatusHistory).values(statusRow(orgId, data.id, null, row.status, userId, 'Job created')),", job);
    assert.ok(batch > 0 && job > batch && history > job && history < j.indexOf(']);', job), 'REGRESSION: a stray status-history row goes in against another org\'s job');
    const said = j.indexOf("{ action: 'dispatch_job.created',", history);   // in the batch too since §0.445
    assert.ok(said > history && j.includes(guard) && j.indexOf(guard) > said && j.indexOf(guard) < j.indexOf('await notifyCustomer({ orgId, before: null, after: written,'), 'before the notice; the audit row in the batch it refuses');
});

test('a line item and a location belong to one of this org\'s jobs and customers', () => {
    const j = fn('dispatch-jobs');
    assert.ok(j.includes(".where(and(eq(dispatchJobs.id, data.jobId), eq(dispatchJobs.orgId, orgId)));"));
    assert.ok(j.includes("if (!ownJob) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Job not found' }) };"), 'REGRESSION: a line item is filed against another org\'s job');
    const c = fn('dispatch-customers');
    assert.ok(c.includes(".where(and(eq(dispatchCustomers.id, data.customerId), eq(dispatchCustomers.orgId, orgId)));"));
    assert.ok(c.includes("if (!ownCust) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Customer not found' }) };"), 'REGRESSION: a location is filed under another org\'s customer');
});

test('every dispatch create answers 409 for an id another org holds — never a crash', () => {
    // A job's line item (state §0.419): a create alone — run in tests/create-inputs.test.mjs.
    assert.ok(fn('dispatch-jobs').includes("error: 'That line item id is already in use.', ...(await ownIdTaken(dispatchJobLineItems, row.id, orgId) ? { code: 'idInUse' } : {}) }) };"));
    const cases = [
        ['dispatch-customers', 'location'], ['dispatch-customers', 'customer'],
        ['dispatch-equipment', 'equipment'], ['dispatch-schedule-blocks', 'block'], ['dispatch-service-plans', 'plan'],
        ['dispatch-technicians', 'technician'], ['dispatch-vehicles', 'vehicle'],
    ];
    for (const [file, what] of cases) {
        assert.ok(fn(file).includes(`if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That ${what} id is already in use.' }) };`),
            `REGRESSION: ${file}'s ${what} create crashes on another org's id — a 500 that says the id exists`);
    }
});

test('a PUT naming a record another org holds answers 404 — spiff claims and products now; the four strictly-update PUTs already did', () => {
    // Each pins the line that answers it. A claim is read in this org before anything else, and one it does not hold is
    // not found, for every role (state §0.204): its `if (!existing)`. Its `if (!updated)` answers only a claim deleted
    // while the save was out now (tests/sales-links.test.mjs and tests/in-org-gates.test.mjs pin it). A product is read in
    // this org before anything is written, and one it does not hold is not found (state §0.242 — the PUT is an update, no
    // longer an upsert): its `if (!stored)`; its `if (!updated)` answers only a product deleted while the save was out.
    for (const [file, v, noun, crash] of [
        ['spiff-claims', 'existing', 'Claim', "a rep's save, or one naming the claim's SPIFF or rep, reads the claim it did not find"],
        ['products', 'stored', 'Product', 'the audit reads the row the update did not write'],
    ]) {
        // Moved pin (§0.367): a claim's answers through said().
        assert.ok(fn(file).includes(file === 'spiff-claims' ? "if (!existing) return said(404, { error: 'Claim not found in your organization' });" : `if (!${v}) return { statusCode: 404, headers, body: JSON.stringify({ error: '${noun} not found in your organization' }) };`),
            `REGRESSION: ${file}'s PUT crashes on another org's record — ${crash}: a 500 that says it exists`);
    }
    // These look the record up in the org before their update, so another org's id never reaches it.
    for (const [file, noun] of [['accounts', 'Account'], ['contacts', 'Contact'], ['tasks', 'Task'], ['opportunities', 'Opportunity']]) {
        const s = fn(file);
        const early = s.indexOf(`return { statusCode: 404, headers, body: JSON.stringify({ error: '${noun} not found' }) };`);
        assert.ok(early > 0 && early < s.indexOf(`db.update(${file})`, s.indexOf("if (event.httpMethod === 'PUT') {")), `${file}'s PUT looks the record up in the org before its update`);
    }
});
