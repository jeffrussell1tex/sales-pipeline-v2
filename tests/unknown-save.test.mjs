// THE GUARD for the unknown-save rule (state §0.261, docs/design/unknown-save — Jeff, 16 Nov: "A"; 18 Nov: Q1-Q4
// "Recommended"). Only a 4xx whose body says why in the server's own words proves a write wrote nothing (heardRefusal):
// every function's 500 says "Internal server error" and about 40 write paths can answer it after they committed
// (census-D §2C), and a page, a wordless answer or a request that threw prove nothing either. Such an answer keeps the
// change on screen and says it may have been saved (maybeSaid, writeRefusal); a create keeps one id across its presses,
// and a 409 saying that id is already stored in this org (code 'idInUse', ownIdTaken) — or an action already done
// ('already') — is read as landed (landedBefore).
//
// RUN: the one test, its words, dbWrite's answer, the bulk importer's and the receipt's maybe. WIRING: every create the
// server answers 'idInUse' for asks THIS org only; every file under src/ that sends a write is swept, or named with the
// Part that sweeps it (Parts 3-5, the next batches) or with why it is exempt — a new file that writes fails until named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { settled } from './helpers/settled.mjs';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { heardRefusal, landedBefore, maybeSaid, alreadySaid, writeRefusal, failureWords, refusalWords,
    writeRefusalOf, refusalError, unknownOf, saidError, thrownSaid } from '../src/utils/refusalWords.js';
import { maybeFreedWords, notFreedWords } from '../src/utils/dispatchUnassign.js';
import { quoteTermsEditable, quoteIsHeld } from '../src/utils/quoteRules.js';
import { pressNoticeOf } from '../src/utils/pressNotice.js';
import { emptyReceipt, receiptFromInsert, receiptFromUpdate, isClean, describeReceipt, mergeReceipts } from '../src/utils/importReceipt.js';
import { makeBulkClient } from '../src/utils/bulkClient.js';

const ROOT = new URL('../', import.meta.url);
const between = (src, start, end) => { const a = src.indexOf(start); assert.ok(a >= 0, start); const b = src.indexOf(end, a + start.length); assert.ok(b > a, end); return src.slice(a, b); };
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const answerOf = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => { if (body instanceof Error) throw body; return body; } });

test('RUN: heardRefusal — only a 4xx with the server\'s own words proves nothing was written', () => {
    assert.equal(heardRefusal(400, { error: 'Name is required' }), true);
    assert.equal(heardRefusal(403, { error: 'Forbidden' }), true);
    assert.equal(heardRefusal(409, { error: 'That deal id is already in use.' }), true);
    assert.equal(heardRefusal(499, { error: 'x' }), true);
    for (const [status, body, why] of [
        [500, { error: 'Internal server error', requestId: 'r1' }, 'REGRESSION: a 500 in words read as nothing written — it can follow a commit'],
        [502, null, 'a page'], [400, {}, 'a wordless 4xx'], [400, { error: '   ' }, 'blank words'], [422, { error: 42 }, 'words that are no text'],
        [399, { error: 'x' }, 'not a 4xx'], [0, { error: 'x' }, 'no answer'], [undefined, { error: 'x' }, 'no status'], [404, null, 'no body'],
    ]) assert.equal(heardRefusal(status, body), false, why);
});

test('RUN: landedBefore — a 409 saying the record is already stored here (idInUse) or the act already done (already)', () => {
    assert.equal(landedBefore(409, { error: 'That account id is already in use.', code: 'idInUse' }), true);
    assert.equal(landedBefore(409, { error: 'This request was already approved.', code: 'already' }), true);
    assert.equal(landedBefore(409, { error: 'That account id is already in use.' }), false, 'another org\'s id: refused, never landed');
    assert.equal(landedBefore(400, { code: 'idInUse' }), false, 'only a 409');
    assert.equal(landedBefore(409, null), false);
});

test('RUN: the words — maybeSaid, writeRefusal, alreadySaid', () => {
    assert.equal(maybeSaid('The deal', 'saved', 'The server returned 502.'), 'The deal may have been saved — reload the page to see whether it was: The server returned 502.');
    assert.equal(maybeSaid('3 of 5 deals', 'deleted', 'x', true), '3 of 5 deals may have been deleted — reload the page to see whether they were: x');
    assert.equal(maybeSaid('It', 'moved to Proposal', ''), 'It may have been moved to Proposal — reload the page to see whether it was.');
    assert.deepEqual(writeRefusal(answerOf(400, null), { error: 'Name is required', requestId: 'r9' }, '"Acme"'), { words: 'Name is required (ref r9)', unknown: false });
    assert.deepEqual(writeRefusal(answerOf(500, null), { error: 'Internal server error', requestId: 'r1' }, '"Acme"'),
        { words: '"Acme" may have been saved — reload the page to see whether it was: Internal server error (ref r1)', unknown: true });
    assert.deepEqual(writeRefusal(answerOf(502, null), null, 'The calendar', 'disconnected'),
        { words: 'The calendar may have been disconnected — reload the page to see whether it was: The server returned 502.', unknown: true });
    assert.equal(alreadySaid('The note', 'saved'), 'The note was already saved by an earlier press — shown as stored.');
});

test('RUN: dbWrite answers unknown and landed — a throw, a 5xx, a page and a wordless 4xx are unknown; the server\'s own 4xx is not; idInUse is landed', async () => {
    const hadWindow = globalThis.window, hadFetch = globalThis.fetch;
    globalThis.window = { __getClerkToken: async () => 'tok' };
    const { dbWrite } = await import('../src/utils/storage.js');
    const quiet = console.error;
    console.error = () => {};
    try {
        const run = async (answer) => { globalThis.fetch = async () => { if (answer instanceof Error) throw answer; return answer; }; return dbWrite('/x', { method: 'PUT' }); };
        assert.deepEqual(await run(answerOf(400, { error: 'Bad' })), { ok: false, status: 400, code: null, error: 'Bad', unknown: false, landed: false });
        assert.deepEqual(await run(answerOf(403, { error: 'Forbidden' })), { ok: false, status: 403, code: null, error: 'You do not have permission to make this change.', unknown: false, landed: false });
        assert.deepEqual(await run(answerOf(409, { error: 'That id is already in use.', code: 'idInUse' })), { ok: false, status: 409, code: 'idInUse', error: 'That id is already in use.', unknown: false, landed: true });
        assert.deepEqual(await run(answerOf(500, { error: 'Internal server error', requestId: 'r1' })), { ok: false, status: 500, code: null, error: 'Internal server error (ref r1)', unknown: true, landed: false });
        assert.deepEqual(await run(answerOf(502, new SyntaxError('<html>'))), { ok: false, status: 502, code: null, error: 'The server returned 502.', unknown: true, landed: false });
        assert.deepEqual(await run(answerOf(400, {})), { ok: false, status: 400, code: null, error: 'The server returned 400.', unknown: true, landed: false });
        assert.deepEqual(await run(new TypeError('Failed to fetch')), { ok: false, status: 0, error: 'The server could not be reached.', unknown: true, landed: false });
        // Since §0.282 the refusal's code is handed on (a Delete refused as merged reads its list again); a throw has none.
        assert.deepEqual(await run(answerOf(409, { error: 'merged words', code: 'merged', mergedIntoId: 'c_1' })), { ok: false, status: 409, code: 'merged', error: 'merged words', unknown: false, landed: false });
        assert.equal((await run(answerOf(200, { ok: true }))).ok, true);
    } finally {
        console.error = quiet;
        globalThis.fetch = hadFetch;
        if (hadWindow === undefined) delete globalThis.window; else globalThis.window = hadWindow;
    }
});

test('RUN: the bulk importer — a chunk whose answer proves nothing counts its rows maybe, never "did not save"; the server\'s own refusal still fails them', async () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({ id: `r${i}` }));
    const post = async (answer) => makeBulkClient(async () => { if (answer instanceof Error) throw answer; return answer; }).postNew('/x', rows);
    for (const answer of [answerOf(502, new SyntaxError('<html>')), answerOf(500, { error: 'Internal server error' }), new TypeError('Failed to fetch'), answerOf(400, {})]) {
        const r = receiptFromInsert(await post(answer));
        assert.deepEqual([r.created, r.failed, r.maybe, isClean(r)], [0, 0, 5, false], 'REGRESSION: rows that may have saved counted as "did not save"');
        assert.ok(describeReceipt(r, 'contact').includes('5 may have saved — reload the page to see whether they did.'));
    }
    const refused = receiptFromInsert(await post(answerOf(400, { error: 'Bad rows' })));
    assert.deepEqual([refused.failed, refused.maybe], [5, 0], 'the server\'s own refusal wrote nothing');
    const put = await makeBulkClient(async () => answerOf(503, null)).putBulk('/x', rows);
    const up = receiptFromUpdate(put);
    assert.deepEqual([up.updated, up.failed, up.maybe], [0, 0, 5]);
    const both = mergeReceipts(receiptFromInsert({ attempted: 3, landed: [{}, {}], unsure: 1 }), { ...emptyReceipt(), attempted: 2, failed: 2 });
    assert.equal(both.attempted, both.created + both.updated + both.failed + both.unread + both.maybe, 'the receipt\'s invariant, maybe counted');
});

// ── WIRING: the server ──
const CREATES = [
    ['accounts', 'accounts', 'newRow.id'], ['activities', 'activities', 'newRow.id'], ['contacts', 'contacts', 'newRow.id'], ['tasks', 'tasks', 'newRow.id'],
    ['opportunities', 'opportunities', 'newRow.id'], ['saved-reports', 'savedReports', 'payload.id'], ['quotes', 'quotes', 'basePayload.id'],
    ['products', 'products', 'payload.id'], ['spiff-claims', 'spiffClaims', 'claim.id'], ['documents', 'documents', 'row.id'], ['export-runs', 'exportRuns', 'data.id'],
    ['leads', 'leads', 'newRow.id'], ['coaching-notes', 'coachingNotes', 'values.id'], ['export-dsr', 'dsrQueue', 'data.id'], ['export-schedules', 'exportSchedules', 'data.id'],
    ['lead-requests', 'leadClaimRequests', 'data.id'],
];
// Dispatch's eight (§0.290's three, §0.291's five) answer the row as stored with the code. The key its screens read, the noun its
// words say and its normaliser are each the file's own (an equipment unit's answer is 'item'); row — what the normaliser is
// handed; answer — the insert's answer; action — the one audit a create writes.
const HELD_CREATES = [
    { file: 'dispatch-jobs', name: 'heldJob', table: 'dispatchJobs', key: 'job', words: 'job', normalise: 'normaliseJob', answer: 'written', action: 'dispatch_job' },
    { file: 'dispatch-customers', name: 'heldCustomer', table: 'dispatchCustomers', key: 'customer', words: 'customer', normalise: 'normaliseCust', answer: 'inserted', action: 'dispatch_customer' },
    { file: 'dispatch-customers', name: 'heldLocation', table: 'dispatchServiceLocations', key: 'location', words: 'location', normalise: 'normaliseLoc', answer: 'inserted', action: 'dispatch_location' },
    { file: 'dispatch-technicians', name: 'heldTechnician', table: 'dispatchTechnicians', key: 'technician', words: 'technician', normalise: 'normalise', answer: 'inserted', action: 'dispatch_technician',
        row: '{ ...held, memberId }', member: '    const memberId = held ? await memberIdOf(orgId, held.userId) : null;\n' },   // the login's member, read in this org
    { file: 'dispatch-vehicles', name: 'heldVehicle', table: 'dispatchVehicles', key: 'vehicle', words: 'vehicle', normalise: 'normalise', answer: 'inserted', action: 'dispatch_vehicle' },
    { file: 'dispatch-equipment', name: 'heldEquipment', table: 'dispatchEquipment', key: 'item', words: 'equipment', normalise: 'normalise', answer: 'inserted', action: 'dispatch_equipment' },
    { file: 'dispatch-schedule-blocks', name: 'heldBlock', table: 'dispatchScheduleBlocks', key: 'block', words: 'block', normalise: 'normalise', answer: 'inserted', action: 'dispatch_block' },
    { file: 'dispatch-service-plans', name: 'heldPlan', table: 'dispatchServicePlans', key: 'plan', words: 'plan', normalise: 'normalise', answer: 'inserted', action: 'dispatch_plan' },
];
const holdsCreate = (s, { name, table, key, words, normalise, answer, action, row = 'held', member = '' }) => {
    const look = between(s, `async function ${name}(orgId, id) {`, '\n}');
    assert.ok(look.includes(`    const [held] = await db.select().from(${table}).where(and(eq(${table}.id, id), eq(${table}.orgId, orgId)));\n${member}`), `REGRESSION: ${name} asks every org — another org's row answered`);
    assert.ok(look.includes(`    return held ? { statusCode: 409, headers, body: JSON.stringify({ error: 'That ${words} id is already in use.', code: 'idInUse', ${key}: ${normalise}(${row}) }) } : null;`), `${name}: the row as stored, with the code`);
    assert.equal((look.match(/await db\./g) || []).length, 1, `${name}: one read of the row, nothing written`);
    assert.equal((look.match(/\bawait\b/g) || []).length, member ? 2 : 1, `${name}: that read, and a technician's member alone`);
    // The create: the look and its answer, the insert on its id alone, the look again, the words alone.
    const create = between(s, `const landed = await ${name}(orgId, data.id);`, `return { statusCode: 409, headers, body: JSON.stringify({ error: 'That ${words} id is already in use.' }) };`);
    assert.ok(/^const landed = await \w+\(orgId, data\.id\);\n {12,16}if \(landed\) return landed;\n/.test(create), `${name}: answered at once`);
    const wrote = create.indexOf(`.onConflictDoNothing({ target: ${table}.id }).returning();`);
    assert.ok(wrote > 0, `${name}: a taken id writes nothing`);
    const squeezed = create.slice(wrote).replace(/\s+/g, ' ');
    assert.ok(squeezed.endsWith(`if (!${answer}) { const beside = await ${name}(orgId, data.id); if (beside) return beside; } if (!${answer}) `), `${name}: nothing written — the same create beside this one, else the words alone`);
    assert.ok(!create.includes('onConflictDoUpdate'), `REGRESSION: ${name}'s create writes over the row it finds`);
    assert.equal(s.split(`await ${name}(`).length - 1, 2, `${name}: awaited at both — a failed read is a 500, never an answer`);
    assert.equal(s.split(`${name}(`).length - 1, 3, `${name}: its definition and the two`);
    // Audited as a create alone (§0.291): a press that wrote nothing is answered before it, and no create is an update any more.
    const after = between(s.slice(s.indexOf(create)), `That ${words} id is already in use.' }) };\n`, 'return { statusCode: 201,');
    assert.equal(after.split(`{ action: '${action}.created', `).length - 1, 1, `${name}: one audit, a create`);
    assert.ok(!after.includes('.updated') && !/\bprior\b/.test(after), `REGRESSION: ${name}'s create audited as an update`);
};
// Moved in §0.291: extended to the five creates that followed §0.290's three, each assert as it was; a held look's one read is the
// row's (a technician's also reads its login's member).
test('WIRING (§0.290, §0.291): a Dispatch create answers a taken id idInUse with the row as stored only for an id THIS org holds — before the write and after one that wrote nothing; another org\'s is the words alone; audited as a create alone', () => {
    assert.equal(HELD_CREATES.length, 8);
    for (const spec of HELD_CREATES) {
        const s = read(`netlify/functions/${spec.file}.mjs`);
        holdsCreate(s, spec);
        // Red with each line taken out, in memory: in the look, then in the create.
        const { name, table, key, words, normalise, answer, action, row = 'held', member } = spec;
        const look = `async function ${name}(`, create = `const landed = await ${name}(orgId, data.id);`;
        const swaps = [
            [look, `and(eq(${table}.id, id), eq(${table}.orgId, orgId))`, `eq(${table}.id, id)`],
            [look, "code: 'idInUse', ", ''], [look, `${key}: ${normalise}(${row})`, `row: ${normalise}(${row})`], [look, `${normalise}(${row})`, 'held'],
            [look, 'return held ? { statusCode: 409,', 'return held ? { statusCode: 200,'],
            [create, 'const landed = await', 'const landed ='], [create, 'if (landed) return landed;', ''],
            [create, `.onConflictDoNothing({ target: ${table}.id })`, `.onConflictDoUpdate({ target: ${table}.id, set: row })`],
            [create, `.onConflictDoNothing({ target: ${table}.id })`, '.onConflictDoNothing()'],
            [create, 'const beside = await', 'const beside ='], [create, 'if (beside) return beside;', ''],
            [create, `if (!${answer}) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That ${words} id is already in use.' }) };`, ''],
            [create, `action: '${action}.created'`, `action: prior ? '${action}.updated' : '${action}.created'`],
            ...(member ? [[look, member, '    const memberId = null;\n'], [look, row, 'held']] : []),
        ];
        for (const [from, line, without] of swaps) {
            const at = s.indexOf(from), i = s.indexOf(line, at);
            assert.ok(at > -1 && i > -1 && i - at < 9000, `${name}: ${line}`);
            assert.throws(() => holdsCreate(s.slice(0, i) + without + s.slice(i + line.length), spec), { code: 'ERR_ASSERTION' }, `${name}: a pin blind to: ${line}`);
        }
    }
});
test('WIRING (§0.291): each screen takes the stored row by the key its server answers — a key that is not the server\'s reads as a refusal, the create never taken', () => {
    const SCREENS = [
        ['src/Tabs/DispatchTab.jsx', { customer: 2, location: 2, job: 1, technician: 1, block: 1 }],
        ['src/Tabs/settings/dispatch/DispatchServicePlansDetail.jsx', { plan: 1 }],
        ['src/Tabs/settings/dispatch/DispatchVehiclesDetail.jsx', { vehicle: 1, item: 1, key: 1 }],   // key: the old list's import, handed each
    ];
    const keys = new Set(HELD_CREATES.map((c) => c.key)), taken = new Set();
    for (const [file, want] of SCREENS) {
        const s = read(file), found = {};
        for (const m of s.matchAll(/\bheldCreate\([^()]*?, (?:'(\w+)'|(key)), [\w.]+\)/g)) { const k = m[1] || m[2]; found[k] = (found[k] || 0) + 1; taken.add(k); }
        assert.deepEqual(found, want, file);
        assert.equal(s.split('heldCreate(').length - 1, Object.values(want).reduce((a, b) => a + b, 0), `${file}: each call read`);
    }
    taken.delete('key');
    assert.deepEqual([...taken].sort(), [...keys].sort(), 'each key a server answers is taken on a screen, and no other');
    const v = read('src/Tabs/settings/dispatch/DispatchVehiclesDetail.jsx');
    const imported = [...v.matchAll(/await answered\(await dbFetch\('\/\.netlify\/functions\/(dispatch-\w+)', \{\n[^\n]*\}\), '(\w+)', row\);/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(imported, HELD_CREATES.filter((c) => ['dispatch-vehicles', 'dispatch-equipment'].includes(c.file)).map((c) => [c.file, c.key]), "the import's two, each by its own server's key");
});
test('WIRING: each create answers a taken id 409 in words, and says idInUse only for an id THIS org holds (ownIdTaken by id and org)', () => {
    const lib = read('netlify/functions/_lib.mjs');
    const own = lib.slice(lib.indexOf('export async function ownIdTaken('), lib.indexOf('\n}\n', lib.indexOf('export async function ownIdTaken(')));
    assert.ok(own.includes('.where(and(eq(table.id, id), eq(table.orgId, orgId)))'), 'REGRESSION: the taken id asked of every org — another org\'s row read as this org\'s landed create');
    assert.ok(own.includes("if (typeof id !== 'string' || !id || !orgId) return false;"), 'no id or org: never landed');
    assert.ok(!/\.select\(\)|returning/.test(own), 'a yes or no — no row answered');
    for (const [file, table, idExpr] of CREATES) {
        const s = read(`netlify/functions/${file}.mjs`);
        // Moved in §0.267: a document is read first and refused (its writes are one batch, its insert plain — foreign-ids).
        if (file === 'documents') assert.ok(s.includes('if (taken && await ownIdTaken(documents, row.id, orgId))'), 'documents: a taken id refused before its batch');
        else assert.ok(s.includes(`.onConflictDoNothing({ target: ${table}.id })`), `${file}: a taken id writes nothing`);
        assert.ok(s.includes(`await ownIdTaken(${table}, ${idExpr}, orgId)`), `${file}: idInUse asked of this org's ${table}`);
        assert.ok(/import \{[^}]*\bownIdTaken\b[^}]*\} from '\.\/_lib\.mjs';/.test(s), `${file}: imports it`);
    }
    const lr = read('netlify/functions/lead-requests.mjs');
    assert.ok(lr.includes("...(existing.some(r => r.id === data.id) ? { code: 'already' } : {})"), 'a request sent again: already');
    assert.ok(lr.includes("const again = (data.action === 'approve' && request.status === 'approved') || (data.action === 'deny' && request.status === 'denied');"), 'the same answer again: already — never a deny over an approve');
    assert.ok(read('netlify/functions/quote-to-job.mjs').includes("already exists for this quote.`, code: 'already', job: existing });"));
    // Q4: a failed invitation never hands the member a raw error's text.
    const u = read('netlify/functions/users.mjs');
    assert.ok(!u.includes("err?.errors?.[0]?.message || err.message || 'Invite failed'"), 'REGRESSION: a database error\'s text said to the member');
    assert.ok(u.includes('said = `The server could not finish this invitation (ref ${ref}).`;'));
    assert.ok(u.includes("let said = typeof clerkMsg === 'string' && clerkMsg.trim() ? clerkMsg : '';"), 'REGRESSION: an error\'s own message falls through to the member');
    assert.ok(!/said = [^;\n]*err\.message/.test(u), 'REGRESSION: a raw err.message said');
});

test('RUN: a merge or its Undo answered by a wordless 4xx may have landed — said so, and the lists read again', async () => {
    const { mergeWords, undoWords } = await import('../src/utils/mergeUndo.js');
    const wordless = { ok: false, status: 404, error: 'The server returned 404.', unknown: true };
    assert.equal(mergeWords(wordless), 'The server returned 404. The merge may have been made — close this window and look under Past merges on this page.',
        'REGRESSION: a wordless 4xx said as refused');
    assert.equal(undoWords(wordless), 'The server returned 404. Reload the page to see whether the merge was undone.');
    assert.equal(mergeWords({ ok: false, status: 409, error: 'Already merged', unknown: false }), 'Already merged', 'the server\'s own refusal: its words');
    assert.equal(undoWords({ ok: false, status: 409, error: 'Already undone', unknown: false }), 'Merge not undone — Already undone');
    const hook = read('src/hooks/useMerge.js');
    assert.ok(hook.includes('if (r.ok || r.status === 0 || r.status >= 500 || r.unknown) refreshAfter(entityType);'), 'REGRESSION: an Undo that may have landed leaves the lists unread');
    assert.ok(hook.includes("if (r.status === 0 || r.status >= 500 || r.unknown) refreshAfter('account');") && hook.includes("if (r.status === 0 || r.status >= 500 || r.unknown) refreshAfter('contact');"));
});

// ── WIRING: the screens ──
const srcFiles = (dir = 'src') => readdirSync(new URL(`${dir}/`, ROOT)).flatMap((n) => {
    const p = `${dir}/${n}`;
    return statSync(new URL(p, ROOT)).isDirectory() ? srcFiles(p) : (/\.(jsx?|mjs)$/.test(n) ? [p] : []);
});
const WRITES = /dbWrite\(|method: ?['"](POST|PUT|PATCH|DELETE)['"]/;
const RULE = /\.unknown\b|heardRefusal|writeRefusal|maybeSaid|recordRefusal|ownRefusal|destRefusedOwn/;
// Swept: each write's failure path reads whether its answer proved nothing (§0.261 Part 2, and the four places that had
// the maybe rule before it).
const SWEPT = ['src/App.jsx', 'src/components/KanbanView.jsx', 'src/components/layout/AppHeader.jsx', 'src/components/layout/ModalLayer.jsx',
    'src/components/layout/QuickLogFab.jsx', 'src/components/modals/LeadModal.jsx', 'src/components/modals/OpportunityModal.jsx', 'src/components/rails/AccountPicker.jsx',
    'src/hooks/useAccounts.js', 'src/hooks/useActivities.js', 'src/hooks/useCoachingNotes.js', 'src/hooks/useContacts.js', 'src/hooks/useDocuments.js',
    'src/hooks/useMerge.js', 'src/hooks/useOpportunities.js', 'src/hooks/useTasks.js', 'src/hooks/useUserHandlers.js', 'src/utils/bulkClient.js',
    'src/utils/documentsStorage.js', 'src/utils/storage.js', 'src/Tabs/TasksTab.jsx', 'src/Tabs/settings/audit/AuditDetail.jsx',
    // §0.337: the export record — a 4xx in the server's words "could not be recorded", any other answer "may have been".
    'src/utils/exportRecord.js',
    // Part 3 (state §0.262): Leads, Quotes (and its hook), Reports, the Sales Manager's three throws.
    'src/Tabs/LeadsTab.jsx', 'src/Tabs/QuotesTab.jsx', 'src/Tabs/ReportsTab.jsx', 'src/Tabs/SalesManagerTab.jsx', 'src/hooks/useQuotes.js',
    // Part 4 (state §0.263): Dispatch.
    'src/Tabs/DispatchTab.jsx',
    // Part 5 (state §0.264): Settings and its senders.
    'src/Tabs/settings/company/CompanyCalendarDetail.jsx',
    'src/Tabs/settings/data/BackupDetail.jsx',
    'src/Tabs/settings/data/ExportDetail.jsx',
    'src/Tabs/settings/dispatch/DispatchServicePlansDetail.jsx',
    'src/Tabs/settings/dispatch/DispatchVehiclesDetail.jsx',
    'src/Tabs/settings/integrations/ApiKeysDetail.jsx',
    'src/Tabs/settings/integrations/AutomationsDetail.jsx',
    'src/Tabs/settings/integrations/ConnectedAppsDetail.jsx',
    'src/Tabs/settings/integrations/WebhooksDetail.jsx',
    'src/Tabs/settings/people/TeamsDetail.jsx',
    'src/Tabs/settings/people/TerritoriesDetail.jsx',
    'src/Tabs/settings/people/UsersDetail.jsx',
    'src/Tabs/settings/salesProcess/DealScoringDetail.jsx',
    'src/Tabs/settings/salesProcess/LeadScoringDetail.jsx',
    'src/Tabs/settings/shared/saveSettings.js'];
// Every Part swept: Part 3 in §0.262, Part 4 in §0.263, Part 5 in §0.264.
// Part 5 swept in §0.264: no file is pending.
const PENDING = {};
const EXEMPT = {
    'src/utils/calendarConnect.js': 'starts the OAuth hand-off: calendar-oauth-start stores no connection (census-A row 66), so "not connected" holds whatever its answer',
};

test('THE GUARD: every file under src/ that sends a write is swept, named with the Part that sweeps it, or exempt with its reason', () => {
    const writers = srcFiles().filter((f) => WRITES.test(read(f))).sort();
    const named = new Set([...SWEPT, ...Object.keys(PENDING), ...Object.keys(EXEMPT)]);
    assert.deepEqual(writers.filter((f) => !named.has(f)), [], 'a file sends a write and is not named — sweep it (heardRefusal / writeRefusal / maybeSaid) or name it here with its Part');
    assert.deepEqual([...named].filter((f) => !writers.includes(f)), [], 'a name here sends no write any more — take it out');
    for (const f of SWEPT) assert.ok(RULE.test(read(f)), `${f}: swept, but reads no answer that proves nothing`);
    assert.deepEqual(Object.keys(PENDING), [], 'every Part is swept (§0.264)');
    assert.ok(writers.length >= 44, `the census's files (${writers.length})`);
});

test('WIRING: a create keeps its id across presses — the rails, the deal window, the History tab, Quick Log, the coaching note, the SPIFF claim, the lead, the picker, the task notes', () => {
    assert.ok(read('src/components/rails/AccountRail.jsx').includes("setFormData(accountRailId === 'new' ? { ...seed.form, id: 'id_' + crypto.randomUUID() } : seed.form);"));
    assert.ok(read('src/components/rails/ContactRail.jsx').includes("setFormData(isNew ? { ...seed.form, id: 'id_' + crypto.randomUUID() } : seed.form);"))   // repointed §0.381;
    assert.ok(read('src/components/rails/ActivityRail.jsx').includes("{ ...EMPTY_ACTIVITY, date: today(), id: 'id_' + crypto.randomUUID(), ...ctx }"));
    assert.ok(read('src/components/modals/OpportunityModal.jsx').includes("            id: 'id_' + crypto.randomUUID(),\n            ...seeded,"));
    assert.ok(read('src/hooks/useAccounts.js').split("const newId = formData.id || ('id_' + crypto.randomUUID());").length === 3, 'both account creates');
    assert.ok(read('src/hooks/useContacts.js').includes("const newId = contactData.id || ('id_' + crypto.randomUUID());"));
    assert.ok(read('src/hooks/useActivities.js').includes("const newId = activityData.id || ('id_' + crypto.randomUUID());"));
    assert.ok(read('src/hooks/useOpportunities.js').includes("const newId = enrichedData.id || ('id_' + crypto.randomUUID());"));
    assert.ok(read('src/components/layout/QuickLogFab.jsx').includes("id: draftIdRef.current || (draftIdRef.current = 'id_' + crypto.randomUUID()),"));
    assert.ok(read('src/components/modals/CoachingNoteDialog.jsx').includes('if (!noteIdRef.current) noteIdRef.current = newNoteId();'));
    assert.ok(read('src/components/layout/ModalLayer.jsx').includes("id: spiffClaimIds.current[claimKey] || (spiffClaimIds.current[claimKey] = 'claim_' + crypto.randomUUID()),"));
    assert.ok(read('src/components/modals/LeadModal.jsx').includes("id:          leadIdRef.current || (leadIdRef.current = 'id_' + crypto.randomUUID()),"));
    assert.ok(read('src/components/rails/AccountPicker.jsx').includes("id: madeIds.current[name] || (madeIds.current[name] = 'id_' + crypto.randomUUID())"));
    assert.ok(read('src/components/rails/TaskRail.jsx').includes("id:            notesIdRef.current || (notesIdRef.current = 'id_' + crypto.randomUUID()),"));
    // A post's note id is the server's: an answer that proved nothing holds Post — never a second note.
    const m = read('src/components/modals/OpportunityModal.jsx');
    assert.ok(m.includes('if (r?.unknown) setNotePostHeld(true);') && m.includes('disabled={notePostHeld} onClick={postNote}'));
    // Rows that may have saved offer no second Import (their ids were that run's).
    assert.ok(read('src/components/modals/CsvImportModal.jsx').includes("{!clean && !r.maybe && <button style={secBtn} onClick={() => setStep('preview')}>← Back</button>}"));
});


// ── Part 3 (state §0.262): Leads, Quotes, Reports, the Sales Manager ──
// Each handler extracted as written and run over stubs. The Reports, Leads-request, quote-window, Create-job and Sales
// Manager cases run in tests/refusal-sweep.test.mjs (moved there with their Part); these are the ones no test ran.
const stateOf = (v) => { const st = { value: v }; st.set = (x) => { st.value = typeof x === 'function' ? x(st.value) : x; }; return st; };
const LEADS = 'src/Tabs/LeadsTab.jsx';
const leadSave = () => new Function('useRef', 'useCallback', 'requestOrg', 'stillOrg', 'setLeads', 'dbWrite', 'say', 'maybeSaid',
    `const sayClaim = (id, words) => say({ error: words });\n${between(read(LEADS), '    const assigns = useRef(', '\n    }, [setLeads, sayClaim]);')}\n    }, [setLeads, sayClaim]);\nreturn saveLead;`);   // a press notice since §0.373

test('RUN (Part 3): a lead change refused in the server\'s own words puts back only its own row\'s fields — a bulk press\'s other rows that landed stay; one whose answer proves nothing is kept and said as maybe', async () => {
    const run = (answers, org = { now: 'org_a' }) => {
        const leads = stateOf([{ id: 'l1', status: 'New', assignee: '', ownerId: null }, { id: 'l2', status: 'New', assignee: '', ownerId: null }]);
        const toasts = [];
        const gates = {};
        const dbWrite = (url) => new Promise((resolve) => { const id = url.split('id=')[1]; const mine = Array.isArray(answers[id]) ? answers[id].shift() : answers[id]; gates[id] = () => resolve(mine); (gates.all ??= []).push(gates[id]); });
        const save = leadSave()((v) => ({ current: v }), (fn) => fn, () => 'org_a', (o) => o === org.now, leads.set, dbWrite, (t) => toasts.push(t), maybeSaid);
        return { leads, toasts, gates, save, org };
    };
    const HEARD = { ok: false, status: 403, error: 'Only a manager can assign leads.', unknown: false };
    const LOST = { ok: false, status: 0, error: 'The server could not be reached.', unknown: true };
    // A bulk press: l1 and l2 out together; l2 lands, then l1 is refused. (By id since §0.366: the member and the owner
    // the press saw; the owner the press saw is the request's, never written on the row.)
    const bulk = run({ l1: HEARD, l2: { ok: true, status: 200 } });
    const a = bulk.save('l1', { status: 'Working', ownerId: 'usr_karen', fromOwnerId: null });
    const b = bulk.save('l2', { status: 'Working', ownerId: 'usr_karen', fromOwnerId: null });
    bulk.gates.l2(); await b;
    bulk.gates.l1(); await a;
    assert.deepEqual(bulk.leads.value, [{ id: 'l1', status: 'New', assignee: '', ownerId: null }, { id: 'l2', status: 'Working', assignee: '', ownerId: 'usr_karen' }],
        'REGRESSION: the whole list put back as it stood before the press — the other row that landed undone (census-B L1)');
    assert.deepEqual(bulk.toasts, [{ error: 'Not saved: Only a manager can assign leads.' }]);
    // No answer: kept, said as maybe.
    const lost = run({ l1: LOST });
    const c = lost.save('l1', { status: 'Working' });
    lost.gates.l1(); await c;
    assert.equal(lost.leads.value[0].status, 'Working', 'REGRESSION: a change that may have landed put back');
    assert.deepEqual(lost.toasts, [{ error: 'The lead may have been saved — reload the page to see whether it was: The server could not be reached.' }]);
    // Changed again since the press: the refusal leaves the newer value.
    const later = run({ l1: HEARD });
    const d = later.save('l1', { status: 'Working' });
    later.leads.set((prev) => prev.map((l) => (l.id === 'l1' ? { ...l, status: 'Lost' } : l)));
    later.gates.l1(); await d;
    assert.equal(later.leads.value[0].status, 'Lost', 'REGRESSION: a refusal put back over a newer change to its row');
    // An assign names the member by id (state §0.366); the lead is theirs by the id the server answers, and the row takes
    // the owner and the name it stored (state §0.361) — the newest press answered draws.
    const owned = (id, name = null) => ({ ok: true, status: 200, data: { lead: { id: 'l1', ownerId: id, assignedTo: name, status: 'Old' } } });
    const KAREN = { ownerId: 'usr_karen', fromOwnerId: null }, BOB = { ownerId: 'usr_bob', fromOwnerId: null };
    const given = run({ l1: owned('usr_karen', 'Karen') });
    const g = given.save('l1', KAREN);
    given.gates.l1(); await g;
    assert.deepEqual(given.leads.value[0], { id: 'l1', status: 'New', assignee: '', ownerId: 'usr_karen', assignedTo: 'Karen' }, 'REGRESSION: the lead kept the owner it had, so Reports counted it as theirs until a reload');
    assert.ok(!('fromOwnerId' in given.leads.value[0]), 'REGRESSION: the owner the press saw written on the row (CRITIQUE A9)');
    const none = run({ l1: owned(null) });
    none.leads.set((prev) => prev.map((l) => ({ ...l, ownerId: 'usr_old' })));
    const no = none.save('l1', { ownerId: 'usr_gone', fromOwnerId: 'usr_old' });
    none.gates.l1(); await settled(no);
    assert.equal(none.leads.value[0].ownerId, null, 'the server\'s answer stands: nobody\'s, never the id pressed');
    // Two assigns out at once: the newest answered stands, whichever answer comes first.
    const CLEAR = { ownerId: null, fromOwnerId: 'usr_karen' };
    const two = async (answers, presses, order) => {
        const q = run({ l1: answers });
        q.leads.set((prev) => prev.map((l) => ({ ...l, ownerId: null, assignedTo: '' })));
        const outs = presses.map((p) => q.save('l1', p));
        for (const i of order) { q.gates.all[i](); await settled(outs[i]); }
        const { ownerId, assignedTo } = q.leads.value[0];
        return [assignedTo, ownerId];
    };
    assert.deepEqual(await two([owned('usr_karen', 'Karen'), owned('usr_bob', 'Bob')], [KAREN, BOB], [0, 1]), ['Bob', 'usr_bob']);
    assert.deepEqual(await two([owned('usr_karen', 'Karen'), owned('usr_bob', 'Bob')], [KAREN, BOB], [1, 0]), ['Bob', 'usr_bob'], 'an older answer, late');
    // The owner AND the name her landed answer stored (the review of §0.366: the owner alone came back, under the name the
    // row had before — '' — so the row named no one beside her id).
    assert.deepEqual(await two([owned('usr_karen', 'Karen'), HEARD], [KAREN, BOB], [0, 1]), ['Karen', 'usr_karen'], 'REGRESSION: the owner put back without the name her answer stored — hers on the server, nobody\'s name here');
    assert.deepEqual(await two([owned('usr_karen', 'Karen'), HEARD], [KAREN, CLEAR], [0, 1]), ['Karen', 'usr_karen'], 'a Clear refused after hers landed: hers, by her stored name');
    assert.deepEqual(await two([HEARD], [CLEAR], [0]), ['', null]);
    // An older answer, late, is no longer whose the lead is: Bob's landed, Karen's earlier one arrives after it, then a Clear
    // is refused — Bob, by the name his answer stored.
    assert.deepEqual(await two([owned('usr_karen', 'Karen'), owned('usr_bob', 'Bob'), HEARD], [KAREN, BOB, { ownerId: null, fromOwnerId: 'usr_bob' }], [1, 0, 2]), ['Bob', 'usr_bob'],
        'REGRESSION: an older answer taken over a newer one — the owner put back under no name');
    // The list read again under an assign (a read begun before it): the newest press's answer draws over it.
    const read0 = run({ l1: owned('usr_karen', 'Karen') });
    const rd = read0.save('l1', KAREN);
    read0.leads.set(() => [{ id: 'l1', status: 'New', assignedTo: 'Bob', ownerId: 'usr_bob' }]);
    read0.gates.l1(); await settled(rd);
    assert.deepEqual(read0.leads.value, [{ id: 'l1', status: 'New', assignedTo: 'Karen', ownerId: 'usr_karen' }], 'REGRESSION: one rep\'s name over another\'s id');
    const mid = run({ l1: [owned('usr_karen', 'Karen'), owned('usr_bob', 'Bob')] });
    const m1 = mid.save('l1', KAREN), m2 = mid.save('l1', BOB);
    mid.gates.all[0](); await settled(m1);
    assert.equal(mid.leads.value[0].ownerId, 'usr_bob', 'the earlier press answered: the later one still shows');
    mid.gates.all[1](); await settled(m2);
    assert.deepEqual([mid.leads.value[0].assignedTo, mid.leads.value[0].ownerId], ['Bob', 'usr_bob']);
    const kept = run({ l1: HEARD });
    kept.leads.set((prev) => prev.map((l) => ({ ...l, assignedTo: 'Karen', ownerId: 'usr_karen' })));
    const k = kept.save('l1', CLEAR);
    assert.equal(kept.leads.value[0].ownerId, null);
    kept.gates.l1(); await settled(k);
    assert.equal(kept.leads.value[0].ownerId, 'usr_karen', 'a Clear refused: hers still');
    const moved = run({ l1: owned('usr_karen') });
    const mv = moved.save('l1', { status: 'Working' });
    moved.gates.l1(); await mv;
    assert.equal(moved.leads.value[0].ownerId, null, 'a save that names no member moves none');
    const gone = run({ l1: owned('usr_karen') });
    const go = gone.save('l1', KAREN);
    gone.org.now = 'org_b'; gone.gates.l1(); await go;
    assert.ok(!('assignedTo' in gone.leads.value[0]), 'after an org switch: nothing');
    // Assigned by someone else after the list loaded (state §0.366, Q1): the row takes who has it now and says so, the
    // second press sends what it now shows; Auto-assign's quiet press leaves the words to its own tally.
    const STALE = { ok: false, status: 409, code: 'stale', error: 'This lead\'s assignee was changed to Bob Rep after you opened it, so your choice was not saved. Check the assignee and save again.', unknown: false, current: { ownerId: 'usr_bob', name: 'Bob Rep' } };
    const st = run({ l1: STALE });
    const sp = st.save('l1', KAREN);
    st.gates.l1();
    assert.deepEqual(await sp, { ok: false, id: 'l1', stale: true, error: STALE.error });
    assert.deepEqual([st.leads.value[0].ownerId, st.leads.value[0].assignedTo], ['usr_bob', 'Bob Rep'], 'REGRESSION: a stale refusal put back the owner the list loaded with');
    assert.deepEqual(st.toasts, [{ error: `Not saved: ${STALE.error}` }]);
    const quietStale = run({ l1: STALE });
    const qp = quietStale.save('l1', KAREN, { quiet: 'stale' });
    quietStale.gates.l1(); await qp;
    assert.deepEqual([quietStale.toasts, quietStale.leads.value[0].ownerId], [[], 'usr_bob'], 'Auto-assign\'s tally says it, once');
    // An older press refused stale while a newer one is out: the row keeps the newer pick (the newest press alone adopts
    // who has it now) — REGRESSION: Bob drawn over Karen's pick, still out.
    const older = run({ l1: [STALE, owned('usr_karen', 'Karen')] });
    const o1 = older.save('l1', { ownerId: 'usr_cat', fromOwnerId: null }), o2 = older.save('l1', KAREN);
    older.gates.all[0](); await settled(o1);
    assert.equal(older.leads.value[0].ownerId, 'usr_karen', 'REGRESSION: an older press\'s stale answer drawn over the newer pick');
    older.gates.all[1](); await settled(o2);
    assert.deepEqual([older.leads.value[0].ownerId, older.leads.value[0].assignedTo], ['usr_karen', 'Karen']);
    // A Clear refused after a later assign landed: the row keeps the assign's owner, never the one before the Clear.
    const cleared = run({ l1: [HEARD, owned('usr_bob', 'Bob')] });
    cleared.leads.set((prev) => prev.map((l) => ({ ...l, assignedTo: 'Karen', ownerId: 'usr_karen' })));
    const c1 = cleared.save('l1', CLEAR), c2 = cleared.save('l1', BOB);
    cleared.gates.all[1](); await settled(c2);
    cleared.gates.all[0](); await settled(c1);
    assert.equal(cleared.leads.value[0].ownerId, 'usr_bob', 'REGRESSION: a refused Clear put back Karen over the assign that landed since');
    // After an org switch: nothing.
    const sw = run({ l1: HEARD });
    const e = sw.save('l1', { status: 'Working' });
    sw.org.now = 'org_b';
    sw.gates.l1(); await e;
    assert.deepEqual(sw.toasts, []);
});

test('RUN (§0.361): Auto-assign all deals the pool round robin once — held until every save answers; the Cockpit keeps the lead picked, its picker its own', async () => {
    const s = read(LEADS).replace(/\r\n/g, '\n');
    const head = '<button disabled={empty || busy} onClick={';   // onTally takes the answers since §0.373 (tests/leads-tab.test.mjs LT5)
    const press = new Function('busy', 'pool', 'reps', 'setBusy', 'onSaveLead', 'requestOrg', 'stillOrg', 'onTally', `return ${between(s, head, '} style={{ marginTop:10').slice(head.length)};`);
    const sent = []; const held = []; const gates = []; const tallies = [];
    const pool = ['l1', 'l2', 'l3'].map((id) => ({ id }));
    const REPS = [{ id: 'usr_a', name: 'Ann' }, { id: 'usr_b', name: 'Bob' }];
    // By id since §0.366: the member, and the owner the pool showed — none — each a quiet press.
    const save = (id, patch, opts) => { sent.push([id, patch.ownerId, patch.fromOwnerId, opts?.quiet]); return new Promise((r) => gates.push(r)); };
    const done = press(false, pool, REPS, (v) => held.push(v), save, () => 'org_a', () => true, (...t) => tallies.push(t))();
    assert.deepEqual([sent, held], [[['l1', 'usr_a', null, true], ['l2', 'usr_b', null, true], ['l3', 'usr_a', null, true]], [true]]);
    gates[0]({ ok: true }); gates[1]({ ok: false, stale: true });
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setImmediate(r));
    assert.deepEqual(held, [true], 'REGRESSION: let go while a save was out — a second press deals the rest to other reps');
    gates[2]({ ok: true });
    for (let i = 0; i < 5; i += 1) await new Promise((r) => setImmediate(r));
    assert.deepEqual(held, [true, false], 'then offered again');
    await settled(done);
    assert.deepEqual(tallies, [[[{ ok: true }, { ok: false, stale: true }, { ok: true }]]], 'the answers handed on once, whole');
    await settled(press(true, pool, REPS, (v) => held.push(v), save, () => 'org_a', () => true, (...t) => tallies.push(t))());
    assert.deepEqual([sent.length, held.length], [3, 2], 'a press while one is out sends nothing');
    // After an org switch: nothing.
    const quietRun = async (answers, still) => { const out = []; const g = []; const p = press(false, pool, REPS, () => {}, () => new Promise((r) => g.push(r)), () => 'org_a', still, (...t) => out.push(t))(); g.forEach((r, i) => r(answers[i])); await settled(p); return out; };
    assert.deepEqual(await quietRun([{ ok: false, stale: true }, { ok: true }, { ok: true }], () => false), [], 'REGRESSION: the tally said in the org switched to');
    assert.ok(s.includes("{busy ? 'Assigning…' : 'Auto-assign all'}"));
    for (const line of ['    const [distributing, setDistributing] = useState(false);', 'busy={distributing} setBusy={setDistributing}', '                        distributing={distributing}\n                        setDistributing={setDistributing}\n'])
        assert.equal(s.split(line).length, 2, 'held by the tab, not the panel the Cockpit unmounts: ' + line);
    // The pane: the lead picked, though it left the scope's list; a picker never outlives its lead.
    const selected = new Function('leads', 'allLeads', 'selectedId', 'sorted', `${between(s, '    const selected = ', '\n')}\nreturn selected;`);
    const X = { id: 'x' }, Y = { id: 'y' };
    assert.equal(selected([Y], [X, Y], 'x', [Y]), X, 'REGRESSION: the next press landed on another lead');
    assert.deepEqual([selected([Y], [Y], 'gone', [Y]), selected([], [], null, [])], [Y, null]);
    assert.ok(s.includes("<CockpitDetail key={selected?.id || 'none'} lead={selected}") && s.includes('key={scope /* Mine or All opens on its own top lead, never the one left from the other */}\n                        leads={leads}\n                        allLeads={allLeads}\n                        reps={ownerReps /* its one use: the lead\'s assign picker (state §0.365\'s review) */}\n                        saveLead={saveLead}\n                        convertLead={convertLead}\n                        logActivity={logActivity}\n                        showConfirm={showConfirm}\n                        canEdit={canEdit}\n                        canAssign={canSeeAll}'));
});

test('RUN (Part 3): a lead Delete — the server\'s own refusal "Lead not deleted"; any other answer may have deleted it, the row kept', async () => {
    const del = new Function('useCallback', 'requestOrg', 'stillOrg', 'dbWrite', 'setLeads', 'say', 'maybeSaid',
        `const sayClaim = (id, words) => say({ error: words });\n${between(read(LEADS), '    const deleteLead = useCallback(', '\n    }, [setLeads, sayClaim]);')}\n    }, [setLeads, sayClaim]);\nreturn deleteLead;`);
    for (const [answer, toast, rows] of [
        [{ ok: false, status: 403, error: 'Only an Admin can delete leads.', unknown: false }, 'Not deleted: Only an Admin can delete leads.', 1],
        [{ ok: false, status: 502, error: 'The server returned 502.', unknown: true }, 'The lead may have been deleted — reload the page to see whether it was: The server returned 502.', 1],
        [{ ok: true, status: 200 }, null, 0],
    ]) {
        const leads = stateOf([{ id: 'l1' }]);
        const toasts = [];
        await del((fn) => fn, () => 'o', () => true, async () => answer, leads.set, (t) => toasts.push(t), maybeSaid)('l1');
        assert.deepEqual([toasts, leads.value.length], [toast ? [{ error: toast }] : [], rows], toast || 'deleted');
    }
});

const QUOTES_HOOK = 'src/hooks/useQuotes.js';
const QUOTES_TAB = 'src/Tabs/QuotesTab.jsx';
test('RUN (Part 3): a product Delete answers what happened, and the Price Book says it — the server\'s own refusal "Not deleted", any other answer or none that it may have been; it said nothing', async () => {
    const hook = new Function('useCallback', 'setProducts', 'requestOrg', 'stillOrg', 'dbFetch', 'failureWords', 'refusalWords', 'heardRefusal',
        `${between(read(QUOTES_HOOK), '    const handleDeleteProduct = useCallback(', '\n    }, []);')}\n    }, []);\nreturn handleDeleteProduct;`);
    const run = async (answer, { switchOrg = false } = {}) => {
        const products = stateOf([{ id: 'p1', name: 'Widget', active: true }]);
        const org = { now: 'org_a' };
        const fetch = async () => { if (switchOrg) org.now = 'org_b'; if (answer instanceof Error) throw answer; return answer; };
        const r = await hook((fn) => fn, products.set, () => 'org_a', (o) => o === org.now, fetch, failureWords, refusalWords, heardRefusal)('p1');
        return { r, products: products.value };
    };
    assert.deepEqual((await run(answerOf(403, { error: 'Only an Admin can change the Price Book.' }))).r, { ok: false, error: 'Only an Admin can change the Price Book.', unknown: false });
    assert.deepEqual((await run(answerOf(502, new SyntaxError('x')))).r, { ok: false, error: 'The server returned 502.', unknown: true });
    assert.deepEqual((await run(new TypeError('Failed to fetch'))).r, { ok: false, error: 'The server could not be reached.', unknown: true });
    const done = await run(answerOf(200, {}));
    assert.deepEqual([done.r, done.products[0].active], [{ ok: true }, false]);
    assert.deepEqual((await run(answerOf(403, { error: 'x' }), { switchOrg: true })).r, { ok: false, quiet: true });
    // The Price Book's press notice, titled by the product.
    const local = new Function('handleDeleteProduct', 'products', 'setPressNotices', 'pressNoticeOf', 'maybeSaid',
        `${between(read(QUOTES_TAB), '    const handleDeleteProductLocal = async (id) => {', '\n    };')}\n    };\nreturn handleDeleteProductLocal;`);
    for (const [answer, words] of [
        [{ ok: false, error: 'Only an Admin can change the Price Book.', unknown: false }, 'Not deleted: Only an Admin can change the Price Book.'],
        [{ ok: false, error: 'The server returned 502.', unknown: true }, 'It may have been deleted — reload the page to see whether it was: The server returned 502.'],
        [{ ok: true }, null], [{ ok: false, quiet: true }, null],
    ]) {
        const notices = stateOf([]);
        await local(async () => answer, [{ id: 'p1', name: 'Widget' }], notices.set, pressNoticeOf, maybeSaid)('p1');
        assert.deepEqual(notices.value.map((n) => [n.title, n.words]), words ? [['Widget', words]] : [], words || 'nothing said');
    }
});

test('RUN (Part 6): a new quote or version keeps its id after an answer that proved nothing — the same body pressed again sends it; saved or refused in the server\'s own words, the id goes', async () => {
    const make = new Function('heldQuoteIds', 'genQuoteId', 'handleSaveQuote',
        `${between(read(QUOTES_TAB), '    const createQuote = async (body) => {', '\n    };')}\n    };\nreturn createQuote;`);
    const held = { current: {} };
    let n = 0;
    const sent = [];
    const answers = [];
    const create = make(held, () => 'q_' + (n++), async (payload, editing, { onFailure }) => {
        sent.push(payload.id);
        const a = answers.shift();
        if (a.saved) return a.saved;
        onFailure(a);
        return null;
    });
    const BODY = { name: 'Acme v1', opportunityId: 'd1', version: 1 };
    answers.push({ words: 'The quote may have been saved — reload the page to see whether it was: The server returned 502.', unknown: true }, { saved: { id: 'q_0' } });
    assert.equal(await create(BODY), null);
    assert.deepEqual(await create({ ...BODY }), { saved: { id: 'q_0' }, id: 'q_0' });
    assert.deepEqual(sent, ['q_0', 'q_0'], 'REGRESSION: a fresh id per press — a lost answer\'s retry makes a second quote');
    assert.deepEqual(held.current, {}, 'saved: the id given up');
    answers.push({ words: 'A copied line names no product of this organization.', unknown: false }, { words: 'x', unknown: true }, { words: 'x', unknown: true });
    await create(BODY);
    await create(BODY);
    await create({ ...BODY, name: 'Acme v2' });
    assert.deepEqual(sent.slice(2), ['q_1', 'q_2', 'q_3'], 'after the server\'s own refusal a fresh id; another body its own');
    // The line editor's words: the hook's — the server's own refusal "Not saved", any other its may-have sentence.
    // Moved in §0.280: the save is made on the quote as the editor opened it; a stale refusal holds the editor open.
    const editorHeld = [];
    const lines = (a, b, c) => linesOf(a, b, c, quoteTermsEditable, quoteIsHeld);   // the review: its next step by the quote's status
    const linesOf = new Function('setSaving', 'handleSaveQuote', 'setEditorHeld', 'quoteTermsEditable', 'quoteIsHeld',
        `${between(read(QUOTES_TAB), '    const handleSaveLineItems   = async (payload, opened) => {', '\n    };')}\n    };\nreturn handleSaveLineItems;`);
    for (const [failure, words] of [[{ words: 'Approved quotes are locked.', unknown: false }, 'Not saved — Approved quotes are locked.'],
        [{ words: 'The quote may have been saved — reload the page to see whether it was: x', unknown: true }, 'The quote may have been saved — reload the page to see whether it was: x']]) {
        await assert.rejects(lines(() => {}, async (p, e, { onFailure }) => { onFailure(failure); return null; }, (id) => editorHeld.push(id))({ id: 'q_1' }, { id: 'q_1' }), { message: words });
    }
    assert.deepEqual(editorHeld, [], 'a refusal that is not stale holds nothing');
    // A stale refusal (state §0.280): the server's words, how to go on, and the editor editorHeld open on its quote.
    await assert.rejects(lines(() => {}, async (p, e, { onFailure }) => { onFailure({ words: 'This quote changed since it was opened — it is Approved now. Nothing was saved.', unknown: false, stale: true }); return null; }, (id) => editorHeld.push(id))({ id: 'q_1' }, { id: 'q_1' }),
        { message: 'Not saved — This quote changed since it was opened — it is Approved now. Nothing was saved. Close the editor and open it again to edit the quote as it stands.' });
    assert.deepEqual(editorHeld, ['q_1']);
});

test('RUN (Part 3): a saved report\'s Delete — the server\'s own refusal "Report not deleted"; any other answer may have deleted it, the card kept', async () => {
    const del = new Function('showConfirm', 'dbWrite', 'setLibError', 'setSavedReportsList', 'maybeSaid',
        `${between(read('src/Tabs/ReportsTab.jsx'), '    const confirmDelete = (r) => showConfirm(', '\n    });')}\n    });\nreturn confirmDelete;`);
    for (const [answer, said, left] of [
        [{ ok: false, status: 403, error: 'You do not have permission to make this change.', unknown: false }, 'Report not deleted — You do not have permission to make this change.', 2],
        [{ ok: false, status: 0, error: 'The server could not be reached.', unknown: true }, 'The report may have been deleted — reload the page to see whether it was: The server could not be reached.', 2],
        [{ ok: true, status: 200 }, null, 1],
    ]) {
        const list = stateOf([{ id: 'rpt_a', name: 'A' }, { id: 'rpt_b', name: 'B' }]);
        const words = [];
        let pressed = null;
        del((msg, fn) => { pressed = fn(); }, async () => answer, (w) => words.push(w), list.set, maybeSaid)({ id: 'rpt_a', name: 'A' });
        await pressed;
        assert.deepEqual([words, list.value.length], [said ? [said] : [], left], said || 'deleted');
    }
});

test('WIRING (Part 3): the Sales Manager\'s three throws say may-have; the quote and product forms send their ids; each Part 3 file names its may-have words', () => {
    const sm = read('src/Tabs/SalesManagerTab.jsx');
    // Moved in §0.371: the call's own line; a save another module sent judged on its `unknown`.
    assert.ok(sm.includes("say('forecast', key, maybe(failureWords(err)));"), 'a forecast call that never answered');
    assert.ok(sm.includes("w.unknown ? maybeSaid(`The ${label}`, 'saved', w.error.trim(), true)"), 'the tiers and SPIFFs that never answered');
    assert.ok(sm.includes('const noteNotDeleted = (r) => (!r.unknown'), 'a coaching note Delete that never answered');
    const tab = read(QUOTES_TAB);
    assert.ok(tab.includes("const openNew  = () => { newProductId.current = 'prod_' + crypto.randomUUID(); setForm(EMPTY); setEditing('new'); setError(null); };"));
    assert.ok(tab.includes('await onSave(stored ? { ...changes, id: stored.id } : { ...changes, id: newProductId.current }, stored);'));
    const hook = read(QUOTES_HOOK);
    assert.ok(hook.includes(": { ...formData, id: formData.id || ('qt_' + crypto.randomUUID()) };") && hook.includes(": { ...formData, id: formData.id || ('prod_' + crypto.randomUUID()) };"), 'a create keeps its caller\'s id');
    // Moved in §0.271: the quote's reads a move made already too (a send back that landed — code 'already').
    assert.ok(hook.includes("if (landedBefore(res.status, refused) && (!isEdit || refused.code === 'already')) {") && hook.includes('if (!isEdit && landedBefore(res.status, refused)) {'), 'the quote and the product read an earlier press that landed');
    const reports = read('src/Tabs/ReportsTab.jsx');
    assert.equal((reports.match(/const heldReportIds = React\.useRef\(\{\}\);/g) || []).length, 2, 'the library and Activity history');
    assert.equal((reports.match(/if \(!\(held && landedBefore\(res\.status, refused\)\)\) throw Object\.assign/g) || []).length, 2);
});


// ── Part 4 (state §0.263): Dispatch ──
// The helpers every Dispatch write reads its refusal through (refusalWords.js) and the banner's words for jobs that may
// have been returned to the queue (dispatchUnassign.js) run here. The handlers themselves run extracted in
// tests/refusal-sweep.test.mjs, beside their Part 6 and Part 11 runners: the crew builder, customer, technician, job record
// (and its new address's one id), invoice panel (a create's 409 naming the invoice adopts it), time off (the unassign
// loop's notFreed and maybeFreed), Service due, Renew, Undo, New Job (its held ids), the mass schedule, the shift
// pattern, the job card and the week move (kept as sent) — the tests named "§0.263 Part 4" there, and those moved.
test('RUN (Part 4): writeRefusalOf — the body read once; heard only for a 4xx in words; the role\'s sentence only for the server\'s own 403', async () => {
    let reads = 0;
    const once = (status, body) => ({ ok: false, status, json: async () => { if (reads++) throw new TypeError('Body is unusable'); if (body instanceof Error) throw body; return body; } });
    const run = async (status, body, role) => { reads = 0; const r = await writeRefusalOf(once(status, body), role); assert.equal(reads, 1, 'the body read once'); return r; };
    const ROLE = 'Your role cannot edit jobs.';
    assert.deepEqual(await run(403, { error: 'Forbidden' }, ROLE), { body: { error: 'Forbidden' }, heard: true, words: ROLE });
    assert.deepEqual(await run(403, { error: 'Forbidden', requestId: 'r1' }), { body: { error: 'Forbidden', requestId: 'r1' }, heard: true, words: 'Forbidden (ref r1)' }, 'no role: the server\'s words');
    assert.deepEqual(await run(409, { error: 'Changed since.' }, ROLE), { body: { error: 'Changed since.' }, heard: true, words: 'Changed since.' }, 'a 4xx that is no 403 keeps its words, never the role\'s');
    assert.deepEqual(await run(403, {}, ROLE), { body: {}, heard: false, words: 'The server returned 403.' }, 'REGRESSION: a wordless 403 said as the role\'s — it proves nothing');
    assert.deepEqual(await run(500, { error: 'Internal server error', requestId: 'r2' }, ROLE), { body: { error: 'Internal server error', requestId: 'r2' }, heard: false, words: 'Internal server error (ref r2)' },
        'REGRESSION: a 500 in words read as nothing written');
    assert.deepEqual(await run(502, new SyntaxError('<html>')), { body: null, heard: false, words: 'The server returned 502.' }, 'a page: no body');
    assert.deepEqual(await run(400, { error: '  ' }), { body: { error: '  ' }, heard: false, words: 'The server returned 400.' }, 'blank words: not heard');
});

test('RUN (Part 4): refusalError, unknownOf, saidError, thrownSaid — a catch says the server\'s own refusal and words said in full as they are, anything else as maybe', () => {
    const heard = refusalError('Name is required', true);
    const lost = refusalError('Internal server error (ref r1)', false);
    for (const e of [heard, lost]) assert.ok(e instanceof Error && Object.getPrototypeOf(e) === Error.prototype, 'a plain Error: failureWords says its message');
    assert.deepEqual([heard.message, heard.unknown, unknownOf(heard), failureWords(heard)], ['Name is required', false, false, 'Name is required']);
    assert.deepEqual([lost.unknown, unknownOf(lost)], [true, true]);
    for (const e of [new Error('x'), new TypeError('Failed to fetch'), new SyntaxError('<'), null, undefined, {}, { unknown: undefined }]) {
        assert.equal(unknownOf(e), true, 'REGRESSION: an error that does not say read as nothing written');
    }
    const unread = "The time off was saved, but its answer couldn't be read. Refresh to see it.";
    const said = saidError(unread);
    assert.deepEqual([said.message, said.said, Object.getPrototypeOf(said) === Error.prototype], [unread, true, true]);
    assert.equal(thrownSaid(heard, 'The job', 'saved'), 'Name is required', 'the server\'s own refusal: its words alone');
    assert.equal(thrownSaid(lost, 'The job', 'saved'), 'The job may have been saved — reload the page to see whether it was: Internal server error (ref r1)');
    assert.equal(thrownSaid(new TypeError('Failed to fetch'), 'The time off', 'deleted'),
        'The time off may have been deleted — reload the page to see whether it was: The server could not be reached.', 'REGRESSION: a thrown fetch said as refused');
    assert.equal(thrownSaid(new SyntaxError("Unexpected token '<'"), 'It', 'scheduled'), 'It may have been scheduled — reload the page to see whether it was: Its answer could not be read.');
    assert.equal(thrownSaid(new Error('Forbidden'), 'The job', 'updated'), 'The job may have been updated — reload the page to see whether it was: Forbidden',
        'an error that does not say whether the server refused it: maybe');
    assert.equal(thrownSaid(said, 'The time off', 'saved'), unread, 'said in full: never wrapped again');
    assert.equal(thrownSaid(saidError(maybeSaid('The address', 'saved', 'x')), 'The job', 'saved'), maybeSaid('The address', 'saved', 'x'), 'a may-have sentence built where it was known: as built');
    assert.equal(thrownSaid(lost, 'The working hours', 'saved', true), 'The working hours may have been saved — reload the page to see whether they were: Internal server error (ref r1)');
    assert.equal(thrownSaid(new TypeError('Failed to fetch'), 'The job'), 'The job may have been saved — reload the page to see whether it was: The server could not be reached.', 'the verb: saved');
});

test('RUN (Part 4): maybeFreedWords — each job that may have been returned to the queue, by name and why; one, many, none; never "not returned"', () => {
    const jobs = [{ id: 'job_1', title: 'Boiler service', customer: 'Acme' }, { id: 'job_2', title: '', customer: 'Gutter clean' }];
    const one = maybeFreedWords([{ id: 'job_1', words: 'The server could not be reached.' }], jobs);
    assert.equal(one, 'One job may have been returned to the queue — reload the page to see whether it was: Boiler service: The server could not be reached.');
    const three = maybeFreedWords([{ id: 'job_2', words: 'The server returned 502.' }, { id: 'job_9', words: 'Internal server error (ref r1)..' }, { id: 'job_1', words: '' }], jobs);
    assert.equal(three, '3 jobs may have been returned to the queue — reload the page to see whether they were: '
        + 'Gutter clean: The server returned 502; job_9: Internal server error (ref r1); Boiler service: no answer.', 'a job by its title, its customer, else its id; one full stop');
    assert.equal(maybeFreedWords([{ id: 'job_1', words: 'x' }], null), 'One job may have been returned to the queue — reload the page to see whether it was: job_1: x.');
    assert.equal(maybeFreedWords([], jobs), '');
    assert.equal(maybeFreedWords(undefined, jobs), '');
    for (const w of [one, three]) assert.ok(!/not returned|still assigned/.test(w), 'REGRESSION: a job that may have been returned said as still assigned');
    // The banner says both when both happened: the server's own refusals by notFreedWords, the rest by maybeFreedWords.
    assert.ok(notFreedWords([{ id: 'job_1', words: 'Forbidden' }], jobs, 'Ann Lee', 2).includes('was not returned to the queue'));
});

test('WIRING (Part 4): Dispatch\'s creates keep their ids — New Job\'s customer, address and job, held by what each sends; the job record\'s new address, per job', () => {
    const d = read('src/Tabs/DispatchTab.jsx');
    assert.equal((d.match(/const heldNewJobIds = useRef\(\{\}\);/g) || []).length, 1);
    // Moved in §0.290: the three ask their id through askHeld (run below) — held by its key, given up only where no earlier
    // press may have landed.
    assert.ok(d.includes("const custHeld = askHeld(custKey, () => 'dcust_' + crypto.randomUUID());\n                const newCustId = custHeld.id;"));
    assert.ok(d.includes("const locAsk = askHeld(locHeld, () => 'dloc_' + crypto.randomUUID());\n                const locId = locAsk.id;"));
    assert.ok(d.includes("const jobAsk = askHeld(jobKey, () => 'djob_' + crypto.randomUUID());\n            const jobId = payload.id = jobAsk.id;"));
    assert.equal(d.split('askHeld(').length - 1, 3, 'the three creates');
    for (const [ask, heard] of [['custHeld', 'cheard'], ['locAsk', 'lr.heard'], ['jobAsk', 'jheard']]) {
        const refused = `if (${heard}) ${ask}.giveUp();`, landed = `${ask}.landed();`;
        assert.deepEqual([d.split(refused).length - 1, d.split(`${ask}.giveUp(`).length - 1, d.split(landed).length - 1], [1, 1, 1], `${ask}: given up on the server's own refusal alone, let go once landed`);
        assert.ok(d.includes(refused) && d.indexOf(refused) < d.indexOf(landed), `${ask}: a refusal throws before it is let go`);
    }
    assert.ok(d.includes('const custKey = `cust|${custLabel}|${custAccountId}`;') && d.includes('const locHeld = `loc|${locKey}`;')
        // Moved in §0.290: the payload is made with no id, and takes its own after the key.
        && d.includes("            const payload = {\n                id:              null,\n") && d.includes('const jobKey = `job|${JSON.stringify(payload)}`;\n            const jobAsk = askHeld(jobKey,'), 'keyed by what each create sends');
    assert.equal((d.match(/const newLocIds = useRef\(\{\}\);/g) || []).length, 1);
    assert.ok(d.includes("const locId = loc.id || newLocIds.current[draft.id] || (newLocIds.current[draft.id] = 'dloc_' + crypto.randomUUID());"));
    // Moved in §0.290: and only while the editor still shows that job.
    assert.ok(d.includes('if (stillOrg(askedOrg) && opened.current?.id === draft.id) { delete newLocIds.current[draft.id]; setLoc(l => (l ? { ...l, id: locationId } : l)); }'), 'a landed address is the form\'s: a second Save PUTs it');
    // §0.290: an address a press may have made keeps its id through a later press's refusal, and one an earlier press made is taken.
    const jobs = between(d, '    const maybeLocIds = useRef(new Set());', "            subject = 'The job';\n");
    let at = -1;
    for (const line of ['const mayBe = maybeLocIds.current.has(locId);', 'if (!loc.id) maybeLocIds.current.add(locId);', "let lres = await sendAddress(loc.id ? 'PUT' : 'POST');",
        "held = loc.id ? null : heldCreate(lres.status, r.body, 'location', locId);", 'if (!held) {', 'if (r.heard && !mayBe) { delete newLocIds.current[draft.id]; maybeLocIds.current.delete(locId); }',
        "throw saidError(r.heard ? `The address was not saved — ${r.words}` : maybeSaid('The address', 'saved', r.words));", 'if (stillOrg(askedOrg) && opened.current?.id === draft.id) { delete newLocIds.current[draft.id];']) {
        const i = jobs.indexOf(line, at + 1);
        assert.ok(i > at, `in order: ${line}`);
        at = i;
    }
});

test('RUN (§0.290): askHeld — a create keeps its id by what it sends; the server\'s refusal of the first press gives it up, one after a press that may have landed does not (a 401 on the second press and the third made a second job); landed lets it go', () => {
    const src = between(read('src/Tabs/DispatchTab.jsx'), '    const heldNewJobIds = useRef({});', '    // A create answered with a record');
    const probe = (text) => {
        let n = 0;
        const { askHeld, held, maybe } = new Function('useRef', `${text}\nreturn { askHeld, held: heldNewJobIds, maybe: maybeNewJobIds };`)((v) => ({ current: v }));
        const ask = (key) => askHeld(key, () => `id${++n}`);
        const out = [];
        let a = ask('k'); a.giveUp(); out.push([a.id, { ...held.current }, maybe.current.size]);   // refused at once: nothing made
        a = ask('k'); out.push(a.id);                                        // a new id; its answer proves nothing
        a = ask('k'); a.giveUp(); out.push([a.id, { ...held.current }]);      // the second press refused: the first may have landed
        a = ask('k'); out.push(a.id);                                        // the third: the same create
        out.push(ask('other').id);                                           // what it sends changed: another create
        a.landed(); out.push([{ ...held.current }, [...maybe.current]]);      // landed: let go
        a = ask('k'); a.giveUp(); out.push([a.id, { ...held.current }]);      // the next create's first refusal gives it up
        return out;
    };
    const RIGHT = [['id1', {}, 0], 'id2', ['id2', { k: 'id2' }], 'id2', 'id3', [{ other: 'id3' }, ['id3']], ['id4', { other: 'id3' }]];
    assert.deepEqual(probe(src), RIGHT);
    // Red with each line taken out, in memory.
    const giveUp = 'if (!mayBe) { delete heldNewJobIds.current[key]; maybeNewJobIds.current.delete(id); }', landed = 'landed: () => { delete heldNewJobIds.current[key]; maybeNewJobIds.current.delete(id); }';
    for (const [line, without] of [
        ['const mayBe = maybeNewJobIds.current.has(id);', 'const mayBe = false;'], ['maybeNewJobIds.current.add(id);', ''],
        ['heldNewJobIds.current[key] || (heldNewJobIds.current[key] = make())', '(heldNewJobIds.current[key] = make())'],
        [giveUp, ''], [giveUp, 'if (!mayBe) { delete heldNewJobIds.current[key]; }'], [giveUp, 'if (!mayBe) { maybeNewJobIds.current.delete(id); }'],
        [landed, 'landed: () => {}'], [landed, 'landed: () => { delete heldNewJobIds.current[key]; }'],
    ]) {
        assert.equal(src.split(line).length - 1, 1, line);
        assert.notDeepEqual(probe(src.replace(line, () => without)), RIGHT, `a probe blind to: ${line}`);
    }
});

// ── Part 5 (state §0.264): Settings ──
// The shared sender's halves run in tests/settings-saves.test.mjs (S3: putSettings' may-have error and its 403 split,
// settingsSaid, writeSettings' and addToSettingsList's `unknown`; S6/S7, S10, S11: the territory window, Assign, the
// optimistic panels, Edit brand and both leave guards' 'unknown', with LeaveGuardModal's words); the team window and its
// member loops in tests/team-membership.test.mjs (C6); the profile page in tests/member-profile-save.test.mjs (R5u-R7u);
// the backup, Export toggles and the three creates in tests/refusals-said.test.mjs. These are the ones no test ran.
test('RUN (Part 5): refusalFrom — the permission sentence only for the server\'s own 403; a wordless 403 (a gateway\'s) says its status, through dbWrite too', async () => {
    const { refusalFrom, refusalOf } = await import('../src/utils/storage.js');
    assert.equal(refusalFrom({ status: 403 }, { error: 'Forbidden' }), 'You do not have permission to make this change.');
    assert.equal(refusalFrom({ status: 403 }, {}), 'The server returned 403.', 'REGRESSION (§0.264): a 403 with no words said as the server\'s permission refusal');
    assert.equal(refusalFrom({ status: 403 }, null), 'The server returned 403.', 'a page');
    assert.equal(await refusalOf(answerOf(403, new SyntaxError('<html>'))), 'The server returned 403.');
    assert.equal(await refusalOf(answerOf(403, { error: 'Admins only' })), 'You do not have permission to make this change.');
    const hadWindow = globalThis.window, hadFetch = globalThis.fetch, quiet = console.error;
    globalThis.window = { __getClerkToken: async () => 'tok' };
    console.error = () => {};
    try {
        const { dbWrite } = await import('../src/utils/storage.js');
        globalThis.fetch = async () => answerOf(403, {});
        assert.deepEqual(await dbWrite('/x', { method: 'DELETE' }), { ok: false, status: 403, code: null, error: 'The server returned 403.', unknown: true, landed: false });
        globalThis.fetch = async () => answerOf(403, new SyntaxError('<html>'));
        assert.deepEqual(await dbWrite('/x', { method: 'DELETE' }), { ok: false, status: 403, code: null, error: 'The server returned 403.', unknown: true, landed: false });
    } finally {
        console.error = quiet;
        globalThis.fetch = hadFetch;
        if (hadWindow === undefined) delete globalThis.window; else globalThis.window = hadWindow;
    }
});

const EXPORT = 'src/Tabs/settings/data/ExportDetail.jsx';
const { keptSaid, overStored } = await import('../src/utils/createResend.js');
const storedRowOfSrc = () => { const s = read(EXPORT); const a = s.indexOf('const storedRowOf = async (url, listKey, id) => {'); const b = s.indexOf('const asStored = (s) => ({'); return s.slice(a, s.indexOf('\n};', a) + 3) + '\n' + s.slice(b, s.indexOf('});', b) + 3); };
test('RUN (Part 5): a new export schedule and a GDPR request keep their window\'s id — a 500 or no answer says it may have been saved, the window open; the press again answered "already in use" reads the row as stored and closes; the server\'s own refusal "not saved"', async () => {
    const fnText = between(read(EXPORT), '    const saveSchedule = async (payload, newId) => {', '\n    const saveDsr = async (payload) => {');
    const dsrText = between(read(EXPORT), '    const saveDsr = async (payload) => {', '\n    // ── ad-hoc export');
    const run = async (handler, answers, payload, newId, schedules = []) => {
        const st = { sent: [], schedules: stateOf(schedules), dsr: stateOf([]), closed: 0 };
        const dbFetch = async (url, opts) => {
            st.sent.push([url, opts?.method || 'GET', opts?.body ? JSON.parse(opts.body) : undefined]);
            const a = answers.shift();
            if (a instanceof Error) throw a;
            return a;
        };
        const make = new Function('dbFetch', 'schedules', 'setSchedules', 'setDsrItems', 'setShowModal', 'setEditingSched', 'setShowDsrModal',
            'maybeSaid', 'failureWords', 'landedBefore', 'heardRefusal', 'refusalWords', 'crypto', 'todayLocal', 'overStored', 'keptSaid', 'errorSched', 'setActionError', 'unproven', 'unprovenScheds',
            `${storedRowOfSrc()}\nreturn (${handler.trim().replace(/^const \w+ = /, '').replace(/;\s*$/, '')});`);
        const h = make(dbFetch, schedules, st.schedules.set, st.dsr.set, () => { st.closed++; }, () => {}, () => { st.closed++; },
            maybeSaid, failureWords, landedBefore, heardRefusal, refusalWords, { randomUUID: () => 'MINTED' }, () => '2026-12-07',   // the screen's day (§0.338)
            overStored, keptSaid, { current: null }, () => {}, () => {}, { current: {} });
        st.why = await h(payload, newId);
        return st;
    };
    const P = () => ({ id: null, name: 'Weekly', scope: 'accounts', format: 'CSV', cadence: 'Weekly', destination: 'download', enabled: true, status: 'ok' });
    // A 500: may have been saved — the window's id sent, the window kept open.
    const lost = await run(fnText, [answerOf(500, { error: 'Internal server error' })], P(), 'sch_WINDOW');
    assert.equal(lost.why, 'The schedule may have been saved — reload the page to see whether it was: Internal server error');
    assert.deepEqual([lost.sent[0][1], lost.sent[0][2].id, lost.closed], ['POST', 'sch_WINDOW', 0], 'REGRESSION: a new schedule minted its id on the press');
    const offline = await run(fnText, [new TypeError('Failed to fetch')], P(), 'sch_WINDOW');
    assert.equal(offline.why, 'The schedule may have been saved — reload the page to see whether it was: The server could not be reached.');
    // The press again: "already in use" in this org — the row as stored, read again, the window closed.
    const STORED = { ...P(), id: 'sch_WINDOW' };
    const again = await run(fnText, [answerOf(409, { error: 'That id is already in use.', code: 'idInUse' }), answerOf(200, { schedules: [{ id: 'x' }, STORED] })], P(), 'sch_WINDOW');
    assert.deepEqual([again.why, again.closed, again.schedules.value], ['', 1, [STORED]], 'REGRESSION: an earlier press that landed said as refused, or listed twice');
    assert.deepEqual(again.sent.map(([u, m]) => [u, m]), [['/.netlify/functions/export-schedules', 'POST'], ['/.netlify/functions/export-schedules', 'GET']]);
    const unreadAgain = await run(fnText, [answerOf(409, { error: 'That id is already in use.', code: 'idInUse' }), answerOf(500, {})], P(), 'sch_WINDOW');
    assert.deepEqual([unreadAgain.why, unreadAgain.closed], ['The schedule was saved by an earlier press, but it could not be read again — reload the page to see it. Anything you changed since that press is not saved.', 0]);
    // The server's own refusal: "not saved", in its words.
    const refused = await run(fnText, [answerOf(400, { error: 'name is required' })], P(), 'sch_WINDOW');
    assert.deepEqual([refused.why, refused.closed], ['The schedule was not saved — name is required', 0]);
    // An edit's 409 is no earlier press: said as refused, never read again.
    const edit = await run(fnText, [answerOf(409, { error: 'That id is already in use.', code: 'idInUse' })], { ...P(), id: 'sch_1' }, 'sch_WINDOW', [{ id: 'sch_1' }]);
    assert.deepEqual([edit.why, edit.sent.length, edit.sent[0][1]], ['The schedule was not saved — That id is already in use.', 1, 'PUT']);
    // Landed, its answer unread: read again.
    const landed = await run(fnText, [answerOf(201, new SyntaxError('<html>')), answerOf(200, { schedules: [STORED] })], P(), 'sch_WINDOW');
    assert.deepEqual([landed.why, landed.closed, landed.schedules.value.map((s) => s.id)], ['', 1, ['sch_WINDOW']]);

    // A GDPR request: the window's id; a 502 may have; the press again reads it as stored; landed unread, read again.
    const D = () => ({ id: 'dsr_WINDOW', subject: 'a@x.test', type: 'access', notes: null });
    const dLost = await run(dsrText, [answerOf(502, new SyntaxError('<html>'))], D());
    assert.deepEqual([dLost.why, dLost.sent[0][2].id, dLost.closed], ['The request may have been saved — reload the page to see whether it was: The server returned 502.', 'dsr_WINDOW', 0]);
    const DROW = { ...D(), status: 'open' };
    const dAgain = await run(dsrText, [answerOf(409, { error: 'That id is already in use.', code: 'idInUse' }), answerOf(200, { dsrQueue: [DROW] })], D());
    assert.deepEqual([dAgain.why, dAgain.closed, dAgain.dsr.value], ['', 1, [DROW]]);
    const dUnread = await run(dsrText, [answerOf(201, new SyntaxError('<html>')), answerOf(200, { dsrQueue: [DROW] })], D());
    assert.deepEqual([dUnread.why, dUnread.dsr.value], ['', [DROW]], 'landed, its answer unread: the request as stored, read again');
    const dRefused = await run(dsrText, [answerOf(403, { error: 'Admin only' })], D());
    assert.deepEqual([dRefused.why, dRefused.closed], ['The request was not saved — Admin only', 0]);
    // The windows mint their id once per opening.
    const s = read(EXPORT);
    assert.equal((s.match(/const \[newId\] = React\.useState\(\(\) => 'sch_' \+ crypto\.randomUUID\(\)\);/g) || []).length, 1, 'the schedule window');
    assert.equal((s.match(/const \[newId\] = React\.useState\(\(\) => 'dsr_' \+ crypto\.randomUUID\(\)\);/g) || []).length, 1, 'the request window');
    assert.ok(s.includes("const why = await onSave({ id: newId, subject: subject.trim(), type, notes: notes.trim() || null });"));
    // Moved in §0.342: the window sends its draft (an edit's changes alone), with its opening's id.
    assert.ok(s.includes('const why = await onSave(body, newId);'));
});

test('RUN (Part 5): an ad-hoc export keeps its run\'s id after an answer that proved nothing — the same export pressed again sends it, and "already in use" says it ran; another export, a landed one or the server\'s own refusal gives the id up', async () => {
    const fnText = between(read(EXPORT), '    const handleAdHoc = async () => {', '\n    // ── update DSR status');
    const heldRunIds = { current: {} };
    let minted = 0;
    const run = async (answers, scope = 'accounts') => {
        const st = { sent: [], said: [], runs: stateOf([]) };
        const dbFetch = async (url, opts) => {
            st.sent.push([url, opts?.method || 'GET', opts?.body ? JSON.parse(opts.body) : undefined]);
            const a = answers.shift();
            if (a instanceof Error) throw a;
            return a;
        };
        const make = new Function('requestOrg', 'stillOrg', 'setAdhocLoading', 'setAdhocError', 'adHocScope', 'adHocFmt', 'heldRunIds', 'dbFetch', 'setRuns',
            'maybeSaid', 'failureWords', 'landedBefore', 'heardRefusal', 'refusalWords', 'crypto', 'todayLocal',
            `return (${fnText.trim().replace(/^const handleAdHoc = /, '').replace(/;\s*$/, '')});`);
        await make(() => 'org_a', (o) => o === 'org_a', () => {}, (v) => { if (v) st.said.push(v); }, scope, 'CSV', heldRunIds, dbFetch, st.runs.set,
            maybeSaid, failureWords, landedBefore, heardRefusal, refusalWords, { randomUUID: () => `R${++minted}` }, () => '2026-12-07')();
        return st;
    };
    const first = await run([new TypeError('Failed to fetch')]);
    assert.deepEqual(first.said, ['The export may have been run — reload the page to see whether it was: The server could not be reached.']);
    const id = first.sent[0][2].id;
    assert.equal(id, 'run_R1');
    // §0.337: the member's day rides beside the press, never in the held key — pressed again it is the same run.
    assert.equal(first.sent[0][2].today, '2026-12-07', 'the screen sends its day');
    const lost = await run([answerOf(504, {})]);
    assert.equal(lost.sent[0][2].id, id, 'REGRESSION: the same export pressed again after an answer that proved nothing mints a new run');
    assert.deepEqual(lost.said, ['The export may have been run — reload the page to see whether it was: The server returned 504.']);
    const other = await run([answerOf(400, { error: 'Unknown scope.' })], 'contacts');
    assert.notEqual(other.sent[0][2].id, id, 'another export is another run');
    assert.deepEqual(other.said, ['Unknown scope.'], 'the server\'s own refusal: its words');
    const already = await run([answerOf(409, { error: 'That id is already in use.', code: 'idInUse' }), answerOf(200, { runs: [{ id }] })]);
    assert.deepEqual([already.sent[0][2].id, already.sent[1][1], already.runs.value, already.said],
        [id, 'GET', [{ id }], ['The export was already run by an earlier press, but its file was not downloaded here — press Download now for a new one.']]);
    const fresh = await run([answerOf(400, { error: 'Unknown scope.' })]);
    assert.notEqual(fresh.sent[0][2].id, id, 'after "already in use" the id is given up');
    assert.deepEqual(fresh.said, ['Unknown scope.']);
    // A landed run whose answer cannot be read is a run made, its file not here.
    const unread = await run([answerOf(201, new SyntaxError('<html>'))]);
    assert.deepEqual(unread.said, ['The export ran, but its file could not be read — press Download now for a new one.']);
});

test('WIRING (Part 5): a Settings press whose id is the server\'s is held after an answer that proved nothing; a window\'s new entry keeps one id per opening', () => {
    const at = (f) => read(`src/Tabs/settings/${f}`);
    const backup = at('data/BackupDetail.jsx');
    assert.ok(backup.includes('if (runningBackup || backupHeld) return;') && backup.includes('disabled={runningBackup || backupHeld}')
        && backup.includes('if (!e?.said && unknownOf(e)) setBackupHeld(true);'), 'Run backup now');
    const keys = at('integrations/ApiKeysDetail.jsx');
    // Moved in §0.266: setHeld takes the words, sets the window's hold and hands them to the panel.
    assert.ok(keys.includes('if (unknownOf(e)) setHeld(words); else setError(words);') && keys.includes("disabled={!name.trim() || held}"), 'Create key');
    const hooks = at('integrations/WebhooksDetail.jsx');
    assert.ok(hooks.includes('if (unknownOf(e)) setHeld(words); else setError(words);') && hooks.includes('disabled={saving||held||!name.trim()||!url.trim()}'), 'Create endpoint');
    const rules = at('integrations/AutomationsDetail.jsx');
    assert.ok(rules.includes('if (unknownOf(e) && !editing) setHeld(words); else setError(words);') && rules.includes('disabled={saving || !!held}'), 'Create automation');
    const users = at('people/UsersDetail.jsx');
    assert.ok(users.includes('disabled={saving || held || readyCount === 0}') && users.includes('if (busyEmail || heldResends.has(e.email)) return;'), 'Send invites, Resend');
    const teams = at('people/TeamsDetail.jsx');
    assert.ok(teams.includes('if (!isEdit && !newTeamId.current) newTeamId.current = `team_${Date.now()}`;') && teams.includes('const id = isEdit ? team.id : newTeamId.current;'), 'a new team');
    const terrs = at('people/TerritoriesDetail.jsx');
    // Moved in §0.265: the new territory is the press's patch, built onto a list by withPress.
    assert.ok(terrs.includes("if (mode === 'new' && !newTerrId.current) newTerrId.current = `terr_${Date.now()}`;") && terrs.includes('patch = { id:newTerrId.current,'), 'a new territory');
});

test('RUN (Part 5): the company calendar\'s Disconnect — the server\'s own refusal "Calendar not disconnected"; any other answer, or none, may have disconnected it; the list read again only once it landed', async () => {
    const run = new Function('setCalError', 'dbWrite', 'maybeSaid', 'loadOrgCals', 'setOrgCals', 'requestOrg', 'stillOrg', 'orgCals', 'calendarGone',
        `${between(read('src/Tabs/settings/company/CompanyCalendarDetail.jsx'), '    const disconnectCorporateCalendar = async (id) => {', '\n    };')}\n    };\nreturn disconnectCorporateCalendar;`);
    for (const [answer, said, loads] of [
        [{ ok: false, status: 403, error: 'You do not have permission to make this change.', unknown: false }, 'Calendar not disconnected — You do not have permission to make this change.', 0],
        [{ ok: false, status: 502, error: 'The server returned 502.', unknown: true }, 'The calendar may have been disconnected — reload the page to see whether it was: The server returned 502.', 0],
        [{ ok: false, status: 0, error: 'The server could not be reached.', unknown: true }, 'The calendar may have been disconnected — reload the page to see whether it was: The server could not be reached.', 0],
        [{ ok: true, status: 200 }, '', 1],
    ]) {
        const errs = [], sent = [];
        let reads = 0, rows = [{ id: 'cal_1' }, { id: 'cal_2' }];
        await run((v) => errs.push(v), async (url, opts) => { sent.push([url, opts.method]); return answer; }, maybeSaid, () => { reads += 1; }, (f) => { rows = f(rows); }, () => 'org_a', () => true, rows, () => {})('cal_1');
        assert.deepEqual(rows.map((r) => r.id), loads ? ['cal_2'] : ['cal_1', 'cal_2'], 'the row goes once it landed, and only then (state §0.415)');
        assert.deepEqual([errs[errs.length - 1], reads], [said, loads], said || 'landed');
        assert.deepEqual(sent, [['/.netlify/functions/calendar-connections?id=cal_1&scope=org', 'DELETE']]);
    }
});
