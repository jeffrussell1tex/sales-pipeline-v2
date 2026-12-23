// §0.172 (Jeff: "go with your recommendation") — finishing the cross-org audit's
// list:
//   1. The mention text: the browser named the recipient by NAME and wrote every
//      word, and any signed-in member — a read-only one included — could have
//      the org's number text any colleague anything under any name; a name two
//      members share texted whichever row came back first; the answer carried
//      the recipient's phone number.
//   2. The first sign-in linked a roster row by display name (pinned in
//      tests/org-roles.test.mjs).
//   3. The public API's activities and tasks read fields their tables do not
//      have — always undefined, so never sent — and the activities `rep` filter
//      named a column that does not exist.
//   4. An automation's update_field on a task or lead event wrote the deal whose
//      id was the TASK's — none (pinned in tests/automation-events.test.mjs).
//   5. A job's createdBy and dispatchedBy came from the body.
//   6. The customer's status page decoded its token outside the try, and a
//      finished visit's link never expired (pinned in
//      tests/customer-notifications.test.mjs).
//   7. The duplicate scan read every account and contact in the org for any
//      member, a Technician included.
//   8. A Technician read every vehicle, piece of equipment, service plan and
//      plan visit.
//
// Run here: the REAL pure rules (_dealMail.mjs ownAct, _techJobs.mjs). Scanned: the
// endpoints and hooks, for what tests/integration/audit-close.itest.mjs proves
// against the database — the mutation harness runs unit suites only, so each
// rule is pinned here as well.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ownAct } from '../netlify/functions/_dealMail.mjs';
import { techJobRefs } from '../netlify/functions/_techJobs.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const code = (src) => src.split(/\r?\n/).filter((l) => !l.trim().startsWith('//')).join('\n');
const between = (s, start, end) => {
    const a = s.indexOf(start);
    assert.ok(a >= 0, `missing: ${start}`);
    const b = s.indexOf(end, a + start.length);
    assert.ok(b > a, `no end after: ${start}`);
    return s.slice(a, b + end.length);
};
const count = (s, needle) => s.split(needle).length - 1;
const before = (s, first, second, why) => {
    const a = s.indexOf(first), b = s.indexOf(second);
    assert.ok(a >= 0, `missing: ${first}`);
    assert.ok(b >= 0, `missing: ${second}`);
    assert.ok(a < b, why);
};

// ── 1. The mention text ──────────────────────────────────────────────────────
// Sent by the save itself since §0.423, by no request: tests/member-texts.test.mjs.

test('ownAct: the record\'s owner is the caller, by app id, both known (state §0.303)', () => {
    assert.equal(ownAct('usr_a', 'usr_a'), true);
    for (const [o, c] of [['usr_a', 'usr_b'], [null, null], [undefined, undefined], ['', ''], ['usr_a', null], [null, 'usr_a'], [0, 0]]) assert.equal(ownAct(o, c), false, `${o} ${c}`);
});

// ── 3. The public API ────────────────────────────────────────────────────────

test('public API: every field a resource answers with, and every column it filters on, is a column of its table', () => {
    const schema = read('db/schema.ts');
    const api = code(read('netlify/functions/public-api.mjs'));
    const columnsOf = (name) => {
        const start = schema.indexOf(`export const ${name} = pgTable(`);
        assert.ok(start >= 0, `no table ${name}`);
        const body = schema.slice(start, schema.indexOf('\n}', start));
        return new Set([...body.matchAll(/^\s{4}([A-Za-z0-9_]+):\s/gm)].map((m) => m[1]));
    };
    for (const table of ['opportunities', 'accounts', 'contacts', 'activities', 'leads', 'tasks']) {
        const block = between(api, `if (resource === '${table}') {`, 'body: JSON.stringify(paginatedResponse(shaped, page, limit, total)),');
        const cols = columnsOf(table);
        assert.ok(cols.size > 20, `${table}: the schema parsed`);
        const reads = [...new Set([...block.matchAll(/\br\.([A-Za-z0-9_]+)/g)].map((m) => m[1]))];
        const named = [...new Set([...block.matchAll(new RegExp(`\\b${table}\\.([A-Za-z0-9_]+)`, 'g'))].map((m) => m[1]))];
        assert.ok(reads.length > 13, `${table}: the shaper parsed`);
        assert.deepEqual(reads.filter((f) => !cols.has(f)), [], `${table}: a field that is no column is always undefined, and JSON drops it`);
        assert.deepEqual(named.filter((f) => !cols.has(f)), [], `${table}: a filter on no column fails the request`);
    }
    assert.ok(api.includes('if (params.rep) conds.push(eq(activities.author, params.rep));'), 'an activity’s rep is its author');
});

// ── 5. A job's attribution ───────────────────────────────────────────────────

test('dispatch-jobs: createdBy is the caller’s, kept across a re-POST; no body sets it or dispatchedBy', () => {
    const s = code(read('netlify/functions/dispatch-jobs.mjs'));
    // Reversed in §0.290: the create was an upsert that kept the prior row's maker; it is a create only — a job this org holds
    // is answered, nothing written, so its maker stays the first press's.
    const post = between(s, "'id, customerId, title required'", "if (event.httpMethod === 'PUT')");
    assert.ok(post.includes('createdBy:        userId ?? null,'), 'the caller');
    assert.ok(post.includes('dispatchedBy:     null,'), 'nothing stamps dispatchedBy');
    const heldJob = between(s, 'async function heldJob(orgId, id) {', '\n}');
    assert.ok(heldJob.includes('.from(dispatchJobs).where(and(eq(dispatchJobs.id, id), eq(dispatchJobs.orgId, orgId)));'), 'the held row, in this org');
    before(post, 'const landed = await heldJob(orgId, data.id);', 'if (landed) return landed;', 'answered by the held look');
    before(post, 'if (landed) return landed;', 'db.insert(dispatchJobs)', 'REGRESSION: a re-POST reaches the insert');
    // Moved in §0.444: plain, in the batch with its customer and address — a taken id refuses them all (tests/job-create.test.mjs runs it).
    assert.ok(post.includes('db.insert(dispatchJobs).values(row).returning(),'), 'two at once: the second writes nothing');
    assert.ok(!post.includes('onConflictDoUpdate'), 'REGRESSION: a re-POST rewrites who made the job');
    const fields = between(s, 'const scalarFields = [', '];');
    assert.ok(!/'createdBy'|'dispatchedBy'/.test(fields), 'REGRESSION: an edit rewrites who made the job');
    assert.ok(!/data\.(createdBy|dispatchedBy)/.test(s), 'REGRESSION: the body names who made it');
});

// ── 7. Duplicates ────────────────────────────────────────────────────────────

test('duplicates: the org-wide scan is the merge’s roles’; the on-create probe reads where the caller may — before any read', () => {
    const s = code(read('netlify/functions/duplicates.mjs'));
    const gate = "const denied = requireRole(auth, ['Admin', 'Manager'], headers);";
    assert.ok(s.includes(gate));
    before(s, "if (q.mode !== 'create') {", gate, 'every mode but the probe');
    before(s, 'if (denied) return denied;', 'await db.select()', 'refused before any read');
    const none = "if (scope === 'none') return { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden' }) };";
    assert.ok(s.includes('const scope = crmReadScope(auth.userRole);'));
    assert.ok(s.includes(none), 'a Technician reads no CRM record');
    before(s, none, 'await db.select()', 'refused before any read');
    assert.ok(s.includes("const readable = (r) => scope === 'all' || !r.ownerId || r.ownerId === callerId;"));
    assert.ok(s.includes('.filter(c => !c.mergeArchived && readable(c));'), 'contacts');
    assert.ok(s.includes('.filter(a => !a.mergeArchived && readable(a));'), 'accounts');
    assert.equal(count(s, 'await db.select().from('), 2, 'two reads, both narrowed');
    for (const f of ['netlify/functions/accounts.mjs', 'netlify/functions/contacts.mjs']) {
        assert.ok(code(read(f)).includes('results = results.filter(r => !r.ownerId || r.ownerId === callerId);'), `${f}: the same rule the probe follows`);
    }
    const probe = between(code(read('src/components/rails/ContactRail.jsx')), 'const checkDuplicate = async (data) => {', 'const handleSave = async () => {');
    assert.ok(probe.includes('if (!res.ok) throw new Error(await readRefusal(res));') && probe.includes('return { matches: null, unread: failureWords(e) };'), 'a refused probe never blocks a save (its notice: tests/outside-reads.test.mjs OR15)');
});

// ── 8. A Technician's dispatch reads — the real rule, then the four reads ────

test('techJobRefs: the vehicle, reserved units and plan their own jobs carry — a reservation stored as JSON text reads too; a KIND reaches no unit', () => {
    const jobs = [
        { id: 'j1', assignedTechId: 'me', coTechIds: [], assignedVehicleId: 'v1', equipmentIds: '["Lift"]', assignedEquipmentIds: '["e1","e2"]', servicePlanId: 'p1' },
        { id: 'j2', assignedTechId: 'other', coTechIds: '["me"]', assignedVehicleId: null, assignedEquipmentIds: ['e3'], servicePlanId: null },
        { id: 'j3', assignedTechId: 'other', coTechIds: [], assignedVehicleId: 'v3', assignedEquipmentIds: '["e9"]', servicePlanId: 'p3' },
    ];
    const r = techJobRefs(jobs, 'me');
    assert.deepEqual([...r.vehicleIds], ['v1']);
    assert.deepEqual([...r.reservedEquipmentIds].sort(), ['e1', 'e2', 'e3']);
    assert.ok(!r.reservedEquipmentIds.has('Lift'), 'equipmentIds is the KINDS a job needs, not units');
    assert.deepEqual([...r.servicePlanIds], ['p1']);
    const none = techJobRefs(jobs, null);
    assert.equal(none.vehicleIds.size + none.reservedEquipmentIds.size + none.servicePlanIds.size, 0, 'no technician id is on no job');
    const scope = code(read('netlify/functions/_techScope.mjs'));
    for (const col of ['assignedVehicleId', 'assignedEquipmentIds', 'servicePlanId']) {
        assert.match(scope, new RegExp(`${col}:\\s+dispatchJobs\\.${col},`), `the scope reads ${col}`);
    }
});

test('a Technician reads the vehicles, equipment, plans and plan visits their jobs reach; no technician row, a 403 — before the read', () => {
    const SCOPE = "const tech = gate.access === 'tech' ? await techScopeOf(orgId, auth.userId) : null;";
    const NO_ROW = "if (gate.access === 'tech' && !tech) return { statusCode: 403, headers, body: JSON.stringify({ error: 'No technician record is linked to your account.' }) };";
    for (const [file, narrowed, answer] of [
        ['netlify/functions/dispatch-equipment.mjs',
            '? rows.filter((e) => e.checkedOutToId === tech.techId || tech.jobIds.has(e.checkedOutJobId) || tech.reservedEquipmentIds.has(e.id))',
            'JSON.stringify({ equipment: visible.map(normalise).map((e) => (tech ? techUnit(e) : e)) })'],
        ['netlify/functions/dispatch-vehicles.mjs',
            '? rows.filter((v) => v.assignedTechId === tech.techId || tech.vehicleIds.has(v.id))',
            'JSON.stringify({ vehicles: visible.map(normalise) })'],
        ['netlify/functions/dispatch-service-plans.mjs',
            'const visible = tech ? rows.filter((p) => tech.servicePlanIds.has(p.id)) : rows;',
            'JSON.stringify({ plans: visible.map(normalise).map((p) => (tech ? techPlan(p) : p)) })'],
        ['netlify/functions/dispatch-plan-visits.mjs',
            'const visible = tech ? rows.filter((v) => tech.customerIds.has(v.customerId)) : rows;',
            'JSON.stringify({ visits: visible.map(normalise) })'],
    ]) {
        const s = code(read(file));
        assert.ok(s.includes("import { techScopeOf } from './_techScope.mjs';"), file);
        const get = between(s, "if (event.httpMethod === 'GET') {", answer);
        assert.ok(get.includes(SCOPE), `${file}: the caller’s own scope`);
        assert.ok(get.includes(NO_ROW), `${file}: no technician row, nothing`);
        assert.ok(get.includes(narrowed), `${file}: narrowed to their jobs`);
        before(get, NO_ROW, 'await db.select()', `${file}: refused before the read`);
    }
});
