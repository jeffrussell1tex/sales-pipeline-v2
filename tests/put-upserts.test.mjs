// tests/put-upserts.test.mjs — THE GUARD: a save writes only what it names (state §0.242, guide §18b125 rule 1;
// docs/design/save-cleanup Part 2d).
//
// A PUT reads the stored row in the org and updates it; an id the org does not hold is a 404 and nothing is written.
// An upsert in a PUT (insert ... onConflictDoUpdate) can write columns the body left out — the insert's values, or a
// set built from the body alone — and can CREATE a row on an unknown id. Three did (products, export-schedules,
// export-dsr) and became updates in this batch. This guard parses every function file (netlify/functions/*.mjs) and
// finds every `.insert(` and `.onConflictDoUpdate(` call, by the method block that holds it:
//   - in a PUT or PATCH block: each must be NAMED below (PUT_WRITES), with its reason and its count;
//   - in a POST block: an `.onConflictDoUpdate(` must be named (POST_UPSERTS, with its reason) — the designed create-upserts
//     of §0.201 are gone (§0.290, §0.291: a re-POST overwrote with defaults); a plain insert is a create, never asked;
//   - outside any method block (a helper): an `.onConflictDoUpdate(` must be named (HELPER_UPSERTS).
// A new one fails until it is named, with its reason; a named one that is gone fails until its name goes (no stale
// names). A method block is an `if` whose test compares to 'PUT', 'PATCH', 'POST', 'GET' or 'DELETE' (`===`), or the
// rest of a body after `if (… !== 'PUT') return` (user-role.mjs's shape). Lexical: a write a block reaches through a
// helper is the helper's entry (users.mjs upsertUser, _bulk.mjs bulkUpsert). Not proved here (the design's open
// question): whether each merged PUT upsert still CREATES on an id the org does not hold — named, not settled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';

const ROOT = new URL('../', import.meta.url);
const FN_DIR = new URL('netlify/functions/', ROOT);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const code = (src) => src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, a); const j = s.indexOf(b, i + a.length); assert.ok(j > i, b); return s.slice(i, j); };
const order = (s, ...needles) => {
    let at = -1;
    for (const n of needles) { const i = s.indexOf(n, at + 1); assert.ok(i > at, `in order: ${n}`); at = i; }
};

const METHODS = /^(PUT|PATCH|POST|GET|DELETE)$/;
const WRITES = ['insert', 'onConflictDoUpdate'];
const kids = (n) => Object.keys(n).filter((k) => !['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments'].includes(k))
    .flatMap((k) => (Array.isArray(n[k]) ? n[k] : [n[k]])).filter((v) => v && typeof v === 'object' && typeof v.type === 'string');
// The methods an `if` test compares to, with === / == (eq) or !== / != (ne).
const methodsOf = (testNode) => {
    const eq = new Set(), ne = new Set();
    const walk = (n) => {
        if (n.type === 'BinaryExpression' && ['===', '==', '!==', '!='].includes(n.operator)) {
            for (const side of [n.left, n.right]) {
                if (side.type === 'StringLiteral' && METHODS.test(side.value)) (n.operator.startsWith('!') ? ne : eq).add(side.value);
            }
        }
        kids(n).forEach(walk);
    };
    walk(testNode);
    return { eq: [...eq], ne: [...ne] };
};
const returns = (n) => n.type === 'ReturnStatement' || (n.type === 'BlockStatement' && n.body.some((x) => x.type === 'ReturnStatement'));

// Every write call in a source, with the method block that holds it ('' outside any).
function writesOf(src) {
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
    const out = [];
    const walk = (n, method) => {
        if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.property.type === 'Identifier' && WRITES.includes(n.callee.property.name)) {
            out.push({ method, kind: n.callee.property.name, line: n.loc.start.line, at: n.callee.property.start });
        }
        if (n.type === 'IfStatement') {
            const { eq } = methodsOf(n.test);
            walk(n.test, method);
            walk(n.consequent, eq.length ? eq.join('|') : method);
            if (n.alternate) walk(n.alternate, method);
            return;
        }
        if (n.type === 'BlockStatement' || n.type === 'Program') {
            let at = method;
            for (const st of n.body) {
                walk(st, at);
                // `if (event.httpMethod !== 'PUT') return …;` — what follows in this body is that method's.
                if (st.type === 'IfStatement' && !st.alternate && returns(st.consequent)) {
                    const { eq, ne } = methodsOf(st.test);
                    if (ne.length && !eq.length) at = ne.join('|');
                }
            }
            return;
        }
        kids(n).forEach((k) => walk(k, method));
    };
    walk(ast.program, '');
    return out.sort((a, b) => a.at - b.at);   // in source order: an insert before the onConflictDoUpdate chained on it
}

// What the guard counts, per file: "file METHOD kind" → n.
function tally(file, src) {
    const counts = new Map();
    for (const w of writesOf(src)) {
        const put = /PUT|PATCH/.test(w.method);
        const key = put ? `${file} ${w.method} ${w.kind}`
            : w.kind === 'onConflictDoUpdate' && w.method === 'POST' ? `${file} POST upsert`
            : w.kind === 'onConflictDoUpdate' && !w.method ? `${file} helper upsert`
            : null;
        if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
    return counts;
}

const MERGED = 'merged over the stored row read in the org (an upsert by id, setWhere on the org)';
// Every insert and upsert a PUT or PATCH block holds, with its count and its reason.
const PUT_WRITES = {
    'accounts.mjs PUT insert': [1, MERGED],
    'accounts.mjs PUT onConflictDoUpdate': [1, MERGED],
    'activities.mjs PUT insert': [1, MERGED],
    'activities.mjs PUT onConflictDoUpdate': [1, MERGED],
    'contacts.mjs PUT insert': [1, MERGED],
    'contacts.mjs PUT onConflictDoUpdate': [1, MERGED],
    'leads.mjs PUT insert': [1, MERGED],
    'leads.mjs PUT onConflictDoUpdate': [1, MERGED],
    'opportunities.mjs PUT insert': [1, MERGED],
    'opportunities.mjs PUT onConflictDoUpdate': [1, MERGED],
    'tasks.mjs PUT insert': [1, MERGED],
    'tasks.mjs PUT onConflictDoUpdate': [1, MERGED],
    'settings.mjs PUT insert': [1, "the org's one settings row: each key the save names merged in SQL over the stored, with its revision token (state §0.224)"],
    'settings.mjs PUT onConflictDoUpdate': [1, "the org's one settings row: each key the save names merged in SQL over the stored, with its revision token (state §0.224)"],
    'backup.mjs PUT insert': [1, "the org's one backup schedule (sched_<org>): each field the body's, else the stored, else the default (state §0.242)"],
    'backup.mjs PUT onConflictDoUpdate': [1, "the org's one backup schedule (sched_<org>): each field the body's, else the stored, else the default (state §0.242)"],
    'dashboard-configs.mjs PUT insert': [1, "a member's own dashboard (one row per member per org): the widgets list is the whole of what it stores"],
    'dashboard-configs.mjs PUT onConflictDoUpdate': [1, "a member's own dashboard (one row per member per org): the widgets list is the whole of what it stores"],
    'users.mjs PUT insert': [1, "the quota writer's audit rows (audit_log) — a member's save is update-only (upsertUser's updateOnly, state §0.202)"],
};
// The designed create-upserts (§0.201: "The create is an upsert") — a re-POST overwrote with defaults.
// Reversed in §0.290: a customer's, a location's and a job's create are creates (an id taken writes nothing, answered
// 'idInUse' in this org) — dispatch-customers.mjs holds none, and dispatch-jobs.mjs's one is a job's line item. Reversed in
// §0.291: a technician's, vehicle's, equipment unit's, time-off block's and service plan's create too. What is left is named.
const POST_UPSERTS = {
    'dispatch-jobs.mjs POST upsert': 1,          // a job's line item, by its own id in this org
    'dispatch-plan-visits.mjs POST upsert': 1,   // one decision per occurrence (org, customer, plan, due date): a second replaces the first
};
// The Dispatch creates that were upserts, by the table each inserts into (§0.290's three, §0.291's five).
const DISPATCH_CREATES = [
    ['dispatch-jobs.mjs', 'dispatchJobs'], ['dispatch-customers.mjs', 'dispatchCustomers'], ['dispatch-customers.mjs', 'dispatchServiceLocations'],
    ['dispatch-technicians.mjs', 'dispatchTechnicians'], ['dispatch-vehicles.mjs', 'dispatchVehicles'], ['dispatch-equipment.mjs', 'dispatchEquipment'],
    ['dispatch-schedule-blocks.mjs', 'dispatchScheduleBlocks'], ['dispatch-service-plans.mjs', 'dispatchServicePlans'],
];
// Upserts outside any method block, each with its reason.
const HELPER_UPSERTS = {
    '_bulk.mjs helper upsert': [1, "bulkUpsert: the bulk PUTs' rows, each over its stored row read whole in the org (partialRows, guide §18b106 rule 8)"],
    // Since §0.341 (D7): three — the start stamp, the background run's lease (its own row, `<job>.lease`) and the trigger's
    // error stamp (never over a run started after its tick); each one row per site and job.
    '_heartbeat.mjs helper upsert': [3, "a scheduled job's heartbeat, its background run's lease and its trigger's error stamp, one row per site and job — no member's save"],
    '_exportRun.mjs helper upsert': [1, "a scheduled export's slot claim (state §0.342): its id the slot's own (slotRunId); a second claim writes nothing unless the slot's row failed before its send mark, in this org, under 3 attempts — the job's own row, no member's save"],
    'backup-runs.mjs helper upsert': [1, "a scheduled slot's claim (state §0.340): its id the slot's own (slotBackupId); a second claim writes nothing unless the slot's row failed, in this org, under 3 attempts — the job's own row, no member's save"],
    'digest.mjs helper upsert': [1, "the digest's record of what it sent: one row per member and digest, the day it went for — no member's save (§0.310)"],
    'users.mjs helper upsert': [1, "upsertUser: the create's path; a PUT passes updateOnly — an update (state §0.202)"],
};

const fnFiles = () => readdirSync(FN_DIR).filter((f) => f.endsWith('.mjs')).sort();

test('THE GUARD: every insert and upsert in a PUT or PATCH block is named with its reason — none new, none stale', () => {
    const found = new Map();
    for (const f of fnFiles()) for (const [k, n] of tally(f, readFileSync(new URL(f, FN_DIR), 'utf8'))) found.set(k, n);
    const put = [...found].filter(([k]) => / (PUT|PATCH)/.test(k));
    for (const [k, n] of put) {
        assert.ok(PUT_WRITES[k], `NEW: ${k} (${n}) — a PUT writes only what it names (guide §18b125 rule 1): read the stored row in the org and update it, or name it here with its reason`);
        assert.equal(n, PUT_WRITES[k][0], `${k}: ${n} found, ${PUT_WRITES[k][0]} named`);
    }
    for (const k of Object.keys(PUT_WRITES)) assert.ok(found.has(k), `STALE: ${k} is named but no longer found — take its name out`);
    for (const [, [, why]] of Object.entries(PUT_WRITES)) assert.ok(why && why.length > 20, 'each named with its reason');
});

test('THE GUARD: the POST upserts and the helper upserts are the named ones', () => {
    const found = new Map();
    for (const f of fnFiles()) for (const [k, n] of tally(f, readFileSync(new URL(f, FN_DIR), 'utf8'))) found.set(k, n);
    const posts = Object.fromEntries([...found].filter(([k]) => k.endsWith(' POST upsert')));
    assert.deepEqual(posts, POST_UPSERTS, 'a create that upserts is named (POST_UPSERTS) — it overwrites what a re-POST leaves out');
    const helpers = Object.fromEntries([...found].filter(([k]) => k.endsWith(' helper upsert')));
    assert.deepEqual(helpers, Object.fromEntries(Object.entries(HELPER_UPSERTS).map(([k, [n]]) => [k, n])), 'an upsert outside a method block is named (HELPER_UPSERTS)');
});

test('RUN (§0.291): each of the eight Dispatch creates writes nothing over an id it finds — and one turned back into an upsert is one more than the guard names', () => {
    for (const [file, table] of DISPATCH_CREATES) {
        const src = readFileSync(new URL(file, FN_DIR), 'utf8');
        const line = `.onConflictDoNothing({ target: ${table}.id }).returning();`;
        assert.equal(src.split(line).length - 1, 1, `${file}: the create's insert, on its id alone (${table})`);
        assert.equal(src.split(`db.insert(${table})`).length - 1, 1, `${file}: one insert of ${table}`);
        const key = `${file} POST upsert`, named = POST_UPSERTS[key] || 0;
        assert.equal(tally(file, src).get(key) || 0, named, `${file}: as named`);
        const back = src.replace(line, () => `.onConflictDoUpdate({ target: ${table}.id, set: { ...row, createdAt: undefined } }).returning();`);
        assert.equal(tally(file, back).get(key), named + 1, `${file}: a guard blind to the upsert put back (${table})`);
    }
});

test('the three PUTs this batch made updates: the stored row read in the org, a 404 before anything is written, an update by id and org', () => {
    const p = code(read('netlify/functions/products.mjs'));
    const pPut = between(p, "if (event.httpMethod === 'PUT') {", "if (event.httpMethod === 'DELETE') {");
    order(pPut,
        '.where(and(eq(products.id, String(data.id)), eq(products.orgId, orgId))).limit(1);',
        "if (!stored) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Product not found in your organization' }) };",
        'const { id: _id, ...named } = sanitize(data);',
        'db.update(products).set(changes)',
        '.where(and(eq(products.id, stored.id), eq(products.orgId, orgId)))',
        "action: 'product.updated'");
    const allowed = between(p, 'const ALLOWED_FIELDS = [', '];');
    assert.ok(!allowed.includes("'createdBy'"), 'who made a product is never the body\'s');
    assert.ok(allowed.includes("'customPrice',"), 'the custom-price switch is written (Q2)');
    // The rules a product's write keeps (Q1, Q2): a list price none only for a custom-price product, which stores 0; the
    // minimum price written only when named; the maker the caller's name; a taken id a 409.
    assert.ok(p.includes("if ('listPrice' in data && priceText(data.listPrice) === undefined && !(blank(data.listPrice) && customAfter(data, storedCustom))) {"));
    assert.ok(p.includes("if (customAfter(data, storedCustom) && ('listPrice' in data || 'customPrice' in data)) out.listPrice = '0';"));
    assert.ok(p.includes("if ('minPrice' in data) out.minPrice = blank(data.minPrice) ? null : priceText(data.minPrice);"));
    const pPost = between(p, "if (event.httpMethod === 'POST') {", "if (event.httpMethod === 'PUT') {");
    order(pPost,
        "if (data.listPrice == null && data.customPrice !== true) return { statusCode: 400,",
        'const refused = productRefused(data);',
        '...pricesOf(data),',
        'createdBy: (await getCallerName(auth.userId, orgId, { fresh: true })) || null,',   // read past the cache (§0.365)
        'const [inserted] = await db.insert(products).values(payload).onConflictDoNothing({ target: products.id }).returning();',
        "if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That id is already in use.' }) };");
    assert.ok(!pPost.includes('data.createdBy'), 'the body\'s maker never read');
    assert.ok(!/minPrice:\s*data\.minPrice != null \? String\(data\.minPrice\) : null/.test(pPut), 'REGRESSION: a save that leaves the minimum price out wipes it');

    const s = code(read('netlify/functions/export-schedules.mjs'));
    const sPut = between(s, "if (event.httpMethod === 'PUT') {", "if (event.httpMethod === 'DELETE') {");
    // Moved in §0.342: sanitize is gone — scheduleSaveDecided (src/utils/exportSchedule.js) writes only what the save
    // names anew over the stored row it is handed; a refusal answered before anything is written.
    order(sPut,
        '.where(and(eq(exportSchedules.id, String(data.id)), eq(exportSchedules.orgId, orgId))).limit(1);',
        "if (!existing) return { statusCode: 404, headers: HEADERS, body: JSON.stringify({ error: 'Schedule not found' }) };",
        "const decided = scheduleSaveDecided({ method: 'PUT', body, stored: existing, caller: { clerkId: userId }, roster });",
        'if (decided.refusal) return refusedAs(decided.refusal);',
        'db.update(exportSchedules)',
        '.where(and(eq(exportSchedules.id, existing.id), eq(exportSchedules.orgId, orgId),');
    assert.ok(!s.includes('sanitize('), 'REGRESSION: a full-row builder over a partial save');
    assert.ok(s.includes("        .values({ ...decided.values, id: String(data.id), orgId, createdBy: userId, status: 'ok',"), 'the create stamps its maker');

    const d = code(read('netlify/functions/export-dsr.mjs'));
    const dPut = between(d, "if (event.httpMethod === 'PUT') {", "if (event.httpMethod === 'DELETE') {");
    order(dPut,
        '.where(and(eq(dsrQueue.id, String(data.id)), eq(dsrQueue.orgId, orgId))).limit(1);',
        "if (!existing) return { statusCode: 404, headers: HEADERS, body: JSON.stringify({ error: 'Request not found' }) };",
        'sanitize({ ...existing, ...data, createdBy: existing.createdBy })',
        // Since §0.341 (C6) only the keys it names, and a save naming subject, type or status holds what it read.
        "const updateFields = Object.fromEntries(['subject', 'type', 'status', 'notes'].filter((k) => k in data).map((k) => [k, merged[k]]));",
        "const completed = isDone && !wasDone ? { completedAt: new Date() } : wasDone && !isDone ? { completedAt: null } : {};",
        'db.update(dsrQueue)',
        '? and(eq(dsrQueue.id, existing.id), eq(dsrQueue.orgId, orgId), eq(dsrQueue.type, existing.type), eq(dsrQueue.status, existing.status), eq(dsrQueue.subject, existing.subject), NOT_A_COMPLETED_ERASURE())',
        ': and(eq(dsrQueue.id, existing.id), eq(dsrQueue.orgId, orgId)))');
    assert.ok(!/slaDeadline:|addDays|SLA_DAYS/.test(dPut), 'the SLA is the create\'s — never counted again on a save');
});

test('backup.mjs: the schedule save keeps each field the body leaves out — the failure address above all', async () => {
    const s = code(read('netlify/functions/backup.mjs'));
    const put = between(s, "if (event.httpMethod === 'PUT') {", "if (event.httpMethod === 'PATCH') {");
    // Since §0.340 each field named anew is checked first, then merged over the stored row by the one rule (backupSchedule.js).
    order(put,
        'const [stored] = await db.select().from(backupSchedule).where(eq(backupSchedule.orgId, orgId)).limit(1);',
        'const refused = scheduleRefusal(body, stored || null);',
        'const merged = scheduleMerged(body, stored || null);',
        'await db.insert(backupSchedule).values({ id: schedId, orgId, ...schedule }).onConflictDoUpdate({',
        'set: schedule,');
    assert.ok(!/notifyOnFailure:\s*notifyOnFailure \|\| ''/.test(put), 'REGRESSION: a save without the address blanks it');
    const { scheduleMerged } = await import(new URL('../src/utils/backupSchedule.js', import.meta.url).href);
    const stored = { frequency: 'Daily', timeUtc: '03:00', retentionDays: 30, notifyOnFailure: 'ops@example.test', weekday: null };
    assert.equal(scheduleMerged({ timeUtc: '04:00' }, stored).notifyOnFailure, 'ops@example.test', 'REGRESSION: a save without the address blanks it — run');
    assert.equal(scheduleMerged({ notifyOnFailure: '' }, stored).notifyOnFailure, '', 'one the body names empty is taken off');
});

// The restore's inserts (PATCH, and since §0.340 a stored snapshot's too) stand in restoreEntities, outside the method block
// the scan above reads: held here at the three they are — none writes over a row.
test("backup.mjs: the restore's inserts are its own row and the file's rows, each kept off a row already here (onConflictDoNothing) — no upsert", () => {
    const s = code(read('netlify/functions/backup.mjs'));
    const restore = between(s, 'async function restoreEntities(orgId, userId, payload, { source = null, sizeBytes = 0 } = {}) {', '\nexport const handler = ');
    assert.equal(restore.split('db.insert(').length - 1, 3, "the import's own row, a chunk and a row");
    assert.ok(restore.includes("await db.insert(backups).values({ id: snapId, orgId, type: 'import', status: 'running', recordCount: 0, sizeBytes, durationMs: 0, triggeredBy: userId });"), "the restore's own row, a new id each");
    assert.equal(restore.split('.onConflictDoNothing().returning({ id: table.id })').length - 1, 2, "the file's rows: a row already here is kept, never written over");
    assert.ok(!restore.includes('onConflictDoUpdate'), 'REGRESSION: a restore that writes over a row');
    const patch = between(s, "if (event.httpMethod === 'PATCH') {", "return { statusCode: 405");
    assert.equal(patch.split('db.insert(').length - 1, 0, 'the PATCH block itself inserts nothing — it hands the file to restoreEntities');
    assert.equal(patch.split('return await restoreEntities(orgId, userId, ').length - 1, 2, 'a stored snapshot and a file, one pipeline — awaited, so a restore that throws is the handler\'s 500 (§0.341)');
});

// ── the scan's own shape (self-tests) ────────────────────────────────────────

test('self-test: the scan finds a PUT upsert, a PATCH insert, a POST upsert and a helper upsert where they are — and nothing in an update', () => {
    const fixture = [
        "const h = async () => db.insert(t).values({}).onConflictDoUpdate({ target: t.id, set: {} });",
        "export const handler = async (event) => {",
        "    if (event.httpMethod === 'POST') { await db.insert(t).values({}); await db.insert(u).values({}).onConflictDoUpdate({ target: u.id, set: {} }); }",
        "    if (event.httpMethod === 'PUT') { await db.insert(t).values({}).onConflictDoUpdate({ target: t.id, set: {} }); }",
        "    else if (event.httpMethod === 'PATCH') { await db.insert(t).values({}); }",
        "    if (event.httpMethod === 'GET' && x) { await db.update(t).set({}); }",
        "    if (event.httpMethod === 'DELETE') { await db.update(t).set({}); }",
        "};",
    ].join('\n');
    const w = writesOf(fixture).map((x) => `${x.method || '-'} ${x.kind}`);
    assert.deepEqual(w, ['- insert', '- onConflictDoUpdate', 'POST insert', 'POST insert', 'POST onConflictDoUpdate', 'PUT insert', 'PUT onConflictDoUpdate', 'PATCH insert']);
    assert.deepEqual(Object.fromEntries(tally('fx.mjs', fixture)), {
        'fx.mjs helper upsert': 1, 'fx.mjs POST upsert': 1, 'fx.mjs PUT insert': 1, 'fx.mjs PUT onConflictDoUpdate': 1, 'fx.mjs PATCH insert': 1,
    });
    // An update-only PUT is never counted — the shape this batch moved three PUTs to.
    assert.deepEqual(writesOf("if (event.httpMethod === 'PUT') { const [s] = await db.select().from(t); await db.update(t).set({}).where(x); }"), []);
});

test('self-test: the early-return shape — `if (method !== \'PUT\') return` — makes the rest of the body a PUT block', () => {
    const fixture = [
        "export const handler = async (event) => {",
        "    if (event.httpMethod !== 'PUT') { return { statusCode: 405 }; }",
        "    await db.insert(t).values({}).onConflictDoUpdate({ target: t.id, set: {} });",
        "};",
    ].join('\n');
    assert.deepEqual(writesOf(fixture).map((x) => `${x.method} ${x.kind}`), ['PUT insert', 'PUT onConflictDoUpdate']);
    // A combined test names both methods.
    assert.deepEqual(writesOf("if (m === 'PUT' || m === 'PATCH') { await db.insert(t).values({}); }").map((x) => x.method), ['PUT|PATCH']);
    // The tally treats a PUT|PATCH block as a PUT block.
    assert.deepEqual(Object.fromEntries(tally('fx.mjs', "if (m === 'PUT' || m === 'PATCH') { await db.insert(t).values({}); }")), { 'fx.mjs PUT|PATCH insert': 1 });
});
