// §0.169 (Jeff: "go with your recommendation") — the in-org audit: what one
// member of an org could do to another member's work, or read of it. Eight
// findings, fixed together:
//   1. Four PUTs built a full row from the body alone (sanitize() is a full-row
//      builder). Accounts, contacts and activities: a body naming three fields
//      blanked the rest. SPIFF claims: a body naming the claim's SPIFF and rep
//      but not its status reset an approved claim to pending and blanked its
//      approval; one naming neither failed the insert's NOT NULL check, a 500.
//   2. SPIFF claims: a rep filed a claim in any rep's name, approved and paid,
//      and edited any rep's claim — who approved it and when it was paid too.
//   3. Export handed any writer every owner's rows as a file; every role read
//      the run list and the schedules.
//   4. AI scoring: any member scored any deal — a write, and the deal sent to the
//      model — a Technician and a read-only member included; and read its cached
//      score.
//   5. The Slack webhook URL, a credential, went to every member on GET.
//   6. Automations: every role read the rules and every rule's runs.
//   7. A Technician read every customer and service location, any job's line
//      items and history, and every technician's time off — and a co-tech list
//      stored as jsonb TEXT, which most rows hold, matched no co-tech.
//   8. The calendar calls sent no sign-in token: every call was refused.
// And two found in the pane check (Jeff: "Fold it in", "Strip Slack only"): the
// GDPR request queue on the Export page was every role's to read; and the
// settings autosave echoed the Slack config held since sign-in — an older copy
// over the panel's save, and, for a member promoted while the app was open, a
// copy with no webhook URL over the org's.
//
// Run here: the REAL technician rules (_techJobs.mjs, pure). Scanned: the
// endpoints, for the gates tests/integration/in-org.itest.mjs proves against
// the database — the mutation harness runs unit suites only, so each rule is
// pinned here as well.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { coTechIdsOf, techOnJob, techJobRefs } from '../netlify/functions/_techJobs.mjs';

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

// ── 7. A Technician's jobs — the real rules ──────────────────────────────────

test('coTechIdsOf: an array, the jsonb TEXT most rows hold, and nothing else', () => {
    assert.deepEqual(coTechIdsOf({ coTechIds: ['t1', 't2'] }), ['t1', 't2']);
    assert.deepEqual(coTechIdsOf({ coTechIds: '["t1","t2"]' }), ['t1', 't2'], 'what dispatch-jobs writes: JSON.stringify into a jsonb column');
    assert.deepEqual(coTechIdsOf({ co_tech_ids: ['t3'] }), ['t3'], 'a raw row');
    assert.deepEqual(coTechIdsOf({ coTechIds: 'not json' }), []);
    assert.deepEqual(coTechIdsOf({ coTechIds: '{"t1":true}' }), [], 'JSON, but not a list');
    assert.deepEqual(coTechIdsOf({ coTechIds: null }), []);
    assert.deepEqual(coTechIdsOf(null), []);
});

test('techOnJob: the lead or a co-tech — and no technician id is on no job', () => {
    const job = { assignedTechId: 'tech_lead', coTechIds: '["tech_co"]' };
    assert.equal(techOnJob(job, 'tech_lead'), true);
    assert.equal(techOnJob(job, 'tech_co'), true, 'a co-tech stored as text — the copy in dispatch-jobs matched none');
    assert.equal(techOnJob({ assignedTechId: 'x', coTechIds: ['tech_co'] }, 'tech_co'), true, 'and as an array');
    assert.equal(techOnJob(job, 'tech_other'), false);
    assert.equal(techOnJob({ assignedTechId: null, coTechIds: [] }, null), false, 'null === null is not ownership');
    assert.equal(techOnJob({ assignedTechId: undefined }, undefined), false);
    assert.equal(techOnJob({ assignedTechId: '', coTechIds: [''] }, ''), false);
});

test('techJobRefs: the jobs, customers and locations of their own jobs only', () => {
    const jobs = [
        { id: 'j1', customerId: 'c1', locationId: 'l1', assignedTechId: 'me',    coTechIds: [] },
        { id: 'j2', customerId: 'c2', locationId: null, assignedTechId: 'other', coTechIds: '["me"]' },
        { id: 'j3', customerId: 'c3', locationId: 'l3', assignedTechId: 'other', coTechIds: '[]' },
    ];
    const r = techJobRefs(jobs, 'me');
    assert.deepEqual([...r.jobIds].sort(), ['j1', 'j2']);
    assert.deepEqual([...r.customerIds].sort(), ['c1', 'c2']);
    assert.deepEqual([...r.locationIds], ['l1'], 'a job with no location adds none');
    assert.equal(techJobRefs(jobs, null).jobIds.size, 0);
    assert.equal(techJobRefs(null, 'me').customerIds.size, 0);
});

test('one definition: dispatch-jobs reads the shared rules, its own copy is gone; the scope resolves within the org', () => {
    const jobs = code(read('netlify/functions/dispatch-jobs.mjs'));
    assert.ok(jobs.includes("import { resolveTechnicianId } from './_techScope.mjs';"));
    // Moved in §0.278: and the rule that tells a technician's missed write done (techPatchHolds).
    assert.ok(jobs.includes("import { techOnJob, techPatchHolds } from './_techJobs.mjs';"));
    assert.ok(!/const techOnJob\s*=|function techOnJob|async function resolveTechnicianId/.test(jobs), 'no local copy');
    const scope = code(read('netlify/functions/_techScope.mjs'));
    assert.ok(scope.includes('.where(and(eq(dispatchTechnicians.orgId, orgId), eq(dispatchTechnicians.userId, userId)));'), 'the caller’s row, in this org');
    assert.ok(scope.includes('if (!techId) return null;'), 'no technician row, no scope — callers refuse');
    assert.ok(scope.includes('}).from(dispatchJobs).where(eq(dispatchJobs.orgId, orgId));'), 'this org’s jobs');
    assert.ok(scope.includes('return { techId, ...techJobRefs(jobs, techId) };'));
});

test('a Technician reads a job’s line items and history only for a job they are on — 404 before the read', () => {
    const s = code(read('netlify/functions/dispatch-jobs.mjs'));
    const guard = between(s, 'const techMayReadJob = async (jobId) => {', '};');
    assert.ok(guard.includes('if (!tech) return true;'));
    assert.ok(guard.includes('.where(and(eq(dispatchJobs.id, jobId), eq(dispatchJobs.orgId, orgId)));'));
    assert.ok(guard.includes('return !!row && techOnJob(normaliseJob(row), myTechId);'));
    const refuse = "if (!(await techMayReadJob(params.jobId))) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };";
    assert.equal(count(s, refuse), 2, 'line items and history');
    const items = between(s, "if (resource === 'lineitems') {", '.from(dispatchJobLineItems)');
    assert.ok(items.includes(refuse), 'line items: refused before the read');
    const history = between(s, "if (resource === 'history') {", '.from(dispatchJobStatusHistory)');
    assert.ok(history.includes(refuse), 'history: refused before the read');
});

test('a Technician reads the customers and locations of their own jobs; no technician row, a 403', () => {
    const s = code(read('netlify/functions/dispatch-customers.mjs'));
    assert.ok(s.includes("import { techScopeOf } from './_techScope.mjs';"));
    assert.ok(s.includes("if (gate.access === 'tech') techScope = await techScopeOf(orgId, auth.userId);"));
    assert.ok(s.includes("if (gate.access === 'tech' && !techScope) {"));
    assert.ok(s.includes('const visible = techScope ? rows.filter((l) => techScope.customerIds.has(l.customerId)) : rows;'), 'locations');
    assert.ok(s.includes("return { statusCode: 200, headers, body: JSON.stringify({ locations: visible.map(normaliseLoc) }) };"));
    assert.ok(s.includes('const visible = techScope ? rows.filter((c) => techScope.customerIds.has(c.id)) : rows;'), 'customers');
    assert.ok(s.includes("return { statusCode: 200, headers, body: JSON.stringify({ customers: visible.map(normaliseCust).map((c) => (techScope ? techCustomer(c) : c)) }) };"));
});

test('a Technician reads their own time off — the clause is added before any techId the caller names', () => {
    const s = code(read('netlify/functions/dispatch-schedule-blocks.mjs'));
    assert.ok(s.includes("import { resolveTechnicianId } from './_techScope.mjs';"));
    const own = between(s, "if (gate.access === 'tech') {", 'clauses.push(eq(dispatchScheduleBlocks.techId, myTechId));');
    assert.ok(own.includes('const myTechId = await resolveTechnicianId(orgId, userId);'));
    assert.ok(own.includes("if (!myTechId) return { statusCode: 403, headers, body: JSON.stringify({ error: 'No technician record is linked to your account.' }) };"));
    before(s, 'clauses.push(eq(dispatchScheduleBlocks.techId, myTechId));', 'if (params.techId) clauses.push(eq(dispatchScheduleBlocks.techId, params.techId));',
        'ANDed with a named techId — naming another technician reads nothing');
});

// ── 2. SPIFF claims ──────────────────────────────────────────────────────────

test('SPIFF POST: a rep’s claim is filed for her by her member id and roster name, pending, nothing approved or paid (moved pin, §0.367)', () => {
    const s = code(read('netlify/functions/spiff-claims.mjs'));
    assert.ok(s.includes("import { serverErrorBody, auditAs, resolveCaller, getCallerName, rosterUserById } from './_lib.mjs';"));
    const post = between(s, "if (event.httpMethod === 'POST') {", '.returning()]);');   // the batch's last statement (§0.295)
    const rep = between(post, 'if (isRep) {', '} else if (blankText(data.repId)) {');
    assert.ok(rep.includes('caller = await resolveCaller(auth.userId, orgId, { fresh: true });'));   // read past the cache (§0.365)
    assert.ok(rep.includes("if (!caller.id || blankText(caller.name)) return said(403, { error: 'Your account is not on this organization\\'s team list.' });"), 'no roster row, or no name, no claim');
    const built = between(post, 'const claim = {', '};');
    assert.ok(built.includes('repId: member.id, repName: fitColumn(spiffClaims.repName, member.name),'), 'the member by id, her name now beside it');
    assert.ok(built.includes("status: 'pending', note: data.note || null, claimedAt: new Date(), approvedAt: null, approvedBy: null, paidAt: null,"), 'filed pending, the time the server\'s');
    assert.ok(post.includes('.values(claim)'), 'the built claim is the one written');
    assert.ok(!post.includes('sanitize('), 'never the body as sent');
});

test('SPIFF PUT: over the stored claim; a rep edits her own, while pending, and never its approval or payment (moved pin, §0.367)', () => {
    const s = code(read('netlify/functions/spiff-claims.mjs'));
    const put = between(s, "if (event.httpMethod === 'PUT') {", '.returning();');
    assert.ok(put.includes('.where(and(eq(spiffClaims.id, data.id), eq(spiffClaims.orgId, orgId)));'), 'the stored claim, in this org');
    const rep = between(put, 'if (isRep) {', 'const fixed = fixedFieldRefusal(data, existing);');
    before(put, '.where(and(eq(spiffClaims.id, data.id), eq(spiffClaims.orgId, orgId)));', "if (!existing) return said(404, { error: 'Claim not found in your organization' });", 'after the stored claim is read');
    before(put, "if (!existing) return said(404, { error: 'Claim not found in your organization' });", 'if (isRep) {', "every role's 404, before the rep's block");
    assert.ok(!rep.includes('if (!existing)'), "not the rep's alone");
    assert.ok(rep.includes("if (!isOwnClaim(existing, caller)) return said(403, { error: 'You can only edit your own claims.' });"), 'her own claim, by id');
    assert.ok(rep.includes("if (claimStatusOf(existing.status) !== 'pending') return said(403, { error: 'A claim can only be edited while it is pending.' });"), 'while pending');
    // A rep never sets a status but pending (the cappr 403, before the stored claim is read).
    before(put, "if (['approved','rejected','paid'].includes(data.status) && !managesClaims) {", 'const [existing] = await db.select().from(spiffClaims)');
    assert.ok(!s.includes('const clean = sanitize('), 'the full-row build is gone — a save sets only what it names');
    assert.ok(s.includes('            if (!updated) {\n') && s.includes("                if (!now) return said(404, { error: 'Claim not found in your organization' });\n"));   // the claim read again, gone first
});

test('SPIFF: a claim is a member’s by her id — one filed before rep_id by her name, trimmed, any case, never an empty name (moved pin, §0.367)', async () => {
    const { isOwnClaim } = await import('../src/utils/spiffClaims.js');
    const me = { id: 'usr_1', name: 'Karen Rep' };
    assert.equal(isOwnClaim({ repId: 'usr_1', repName: 'Someone Else' }, me), true, 'by id, whatever name it holds');
    assert.equal(isOwnClaim({ repId: 'usr_2', repName: 'Karen Rep' }, me), false, 'another member of her name holds none of hers');
    assert.equal(isOwnClaim({ repId: null, repName: '  karen rep ' }, me), true, 'a claim with no id by her name, trimmed, any case');
    assert.equal(isOwnClaim({ repId: null, repName: '' }, { id: 'usr_1', name: '' }), false, 'an empty name matches nothing');
    assert.equal(isOwnClaim({ repId: null, repName: 'Karen Rep' }, { id: null, name: 'Karen Rep' }), false, 'a member with no id owns nothing');
    // The two that decide on a member read it from resolveCaller — a failed read throws (§0.292); the approver's name alone is a label.
    const s = code(read('netlify/functions/spiff-claims.mjs'));
    // Re-pinned in §0.367 review (tests-2): getCallerName's note, reworded — the recommendation log decides on a name, a claim
    // reads this label only for its approver.
    const lib = read('netlify/functions/_lib.mjs').replace(/\r\n/g, '\n');   // CRLF on disk in a checkout: the two-line pins below read LF
    assert.ok(lib.includes('FOR RENDERING, AUDIT AND EXPORT — nothing decides on it.') && lib.includes('it decides on a name, and reads it from\n// resolveCaller')
        && lib.includes("spiff-claims.mjs reads this label only for a\n// claim's approver"), 'getCallerName’s note names the one that decides on a name, and the claim’s approver as a label');
    assert.equal((s.match(/getCallerName\(/g) || []).length, 1, 'one label: the approver');
    assert.ok(s.includes('set.approvedBy = fitColumn(spiffClaims.approvedBy, await getCallerName(auth.userId, orgId, { fresh: true }));'));
});

// ── 3. Export ────────────────────────────────────────────────────────────────

test('export: an Admin’s — the runs, the run list and the schedules, before anything is read', () => {
    const runs = code(read('netlify/functions/export-runs.mjs'));
    assert.ok(runs.includes("import { verifyAuth, requireRole }"));
    assert.ok(!runs.includes('requireWrite'), 'the writer gate is gone — every writer could export');
    before(runs, "const forbidden = requireRole(auth, ['Admin'], HEADERS);", "if (event.httpMethod === 'GET') {", 'the run list is gated too');
    const sched = code(read('netlify/functions/export-schedules.mjs'));
    assert.equal(count(sched, "const forbidden = requireRole(auth, ['Admin'], HEADERS);"), 1, 'one gate, for every method');
    before(sched, "const forbidden = requireRole(auth, ['Admin'], HEADERS);", "if (event.httpMethod === 'GET') {", 'the schedules read is gated');
    // Found in the pane check, folded in (Jeff: "Fold it in"): the GDPR queue on the same page.
    const dsr = code(read('netlify/functions/export-dsr.mjs'));
    assert.equal(count(dsr, "const forbidden = requireRole(auth, ['Admin'], HEADERS);"), 1, 'one gate, for every method');
    before(dsr, "const forbidden = requireRole(auth, ['Admin'], HEADERS);", "if (event.httpMethod === 'GET') {", 'the GDPR queue read is gated');
});

// ── The settings autosave (found in the §0.169 pane check; gone in §0.170) ──

test('no settings PUT echoes the Slack config — the autosave that did is gone (§0.170)', () => {
    // §0.169 left the Slack config out of the autosave; §0.170 took the autosave
    // out: the hook loads, and the Connected Apps panel alone writes Slack.
    const s = code(read('src/hooks/useSettings.js'));
    assert.ok(!/dbWrite|method:\s*'PUT'|slackConfig/.test(s), 'the hook writes nothing, the Slack config least of all');
    // A key the PUT is not sent, the server keeps — the merge half is unchanged.
    const server = code(read('netlify/functions/settings.mjs'));
    assert.ok(server.includes("slackConfig:    'slackConfig'    in data ? (data.slackConfig    || {}) : existingExtra.slackConfig    || {},"));
});

// ── 4. AI scoring ────────────────────────────────────────────────────────────

test('AI scoring: a writer, on a deal they may edit — asked before the key, the switch and the cached score', () => {
    const s = code(read('netlify/functions/ai-score.mjs'));
    assert.ok(s.includes("import { verifyAuth, requireWrite } from './auth.mjs';"));
    assert.ok(s.includes("import { serverErrorBody, auditAs, assertOwnership } from './_lib.mjs';"));
    before(s, 'const forbidden = requireWrite(auth, event, headers);', 'try {', 'roles that write no CRM record are refused first');
    const own = 'const notYours = await assertOwnership({ table: opportunities, entity: \'opportunity\', id: opportunityId, orgId, userId: auth.userId, userRole: auth.userRole, headers, row: opp });';
    assert.ok(s.includes(own));
    assert.ok(s.includes('if (notYours) return notYours;'));
    before(s, own, 'const { apiKey, keyProblem } = resolveAnthropicKey(orgSettingsRow?.extra);', 'before the key');
    before(s, own, 'const aiEnabled = orgSettingsRow?.extra?.aiScoringEnabled ?? false;', 'before the switch');
    before(s, own, 'const cached = opp.aiScore;', 'before a cached score is returned');
});

// ── 5. The Slack webhook ─────────────────────────────────────────────────────

test('settings GET: the Slack webhook URL is an Admin’s; everyone else reads the rest of the config', () => {
    const s = code(read('netlify/functions/settings.mjs'));
    assert.ok(s.includes('slackConfig:    isAdmin(userRole) ? (row.extra?.slackConfig || {}) : withoutWebhookUrl(row.extra?.slackConfig),'));
    // Ends at its return — `cfg || {};` holds a `};` of its own.
    const fn = between(s, 'const withoutWebhookUrl = (cfg) => {', 'return rest;');
    assert.ok(fn.includes('const { webhookUrl: _webhookUrl, ...rest } = cfg || {};'), 'the URL, and only the URL, is left out');
});

// ── 6. Automations ───────────────────────────────────────────────────────────

test('automations: read by the roles that manage them — one gate, before both reads', () => {
    const s = code(read('netlify/functions/automations.mjs'));
    assert.equal(count(s, "const forbidden = requireRole(auth, ['Admin', 'Manager'], headers);"), 1);
    before(s, "const forbidden = requireRole(auth, ['Admin', 'Manager'], headers);", "if (event.httpMethod === 'GET' && event.queryStringParameters?.runs) {", 'the run history');
    before(s, "const forbidden = requireRole(auth, ['Admin', 'Manager'], headers);", '.from(automations)', 'the rules');
});

// ── 8. The calendar ──────────────────────────────────────────────────────────

// Since §0.246 (docs/design/refusal-sweep 7c; Jeff's Q16, "Remove it") no screen adds a calendar event: Quick Log's
// box, fireCalendarEvent, handleAddTaskToCalendar and fireActivityCalendarEvent are gone, and with them this test's
// counts of their calls (two in useTasks.js, one in useActivities.js) — RETIRED, named in the state section. What
// stands: a call that comes back sends the sign-in token, never a bare fetch (held here over the hooks that had them);
// tests/refusal-sweep.test.mjs Part 7c holds that no src file reads addToCalendar and that no caller of
// calendar-add-event has a catch that only logs.
test('calendar: no bare fetch of calendar-add-event in the hooks that had one, and no save-time add (§0.246)', () => {
    for (const f of ['src/hooks/useTasks.js', 'src/hooks/useActivities.js']) {
        const s = code(read(f));
        assert.equal(count(s.replaceAll('dbFetch(', 'DBFETCH('), "fetch('/.netlify/functions/calendar-add-event'"), 0, `${f}: no bare fetch`);
        assert.equal(count(s, 'addToCalendar'), 0, `${f}: no save-time calendar add (§0.246)`);
    }
});
