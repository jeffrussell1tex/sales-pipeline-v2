// tests/audit-stream.test.mjs
//
// Audit streaming, built for real (state §0.87; Jeff's call on item 21's fourth
// panel). The pure half — what a valid destination is, the secret, the payload,
// the signature, the delivery-state rule, the list view — is pinned here; the
// source scans pin the four write sites, the endpoint's gate and scope, the
// retired settings keys, and the panel's honesty. Behaviour against the real
// database and a real receiver is tests/integration/audit-stream.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHmac } from 'node:crypto';
import {
    validateDestination, newSecret, SECRET_RE, secretHintOf,
    destinationCreatedWords, destinationRemovedWords, destinationChangeWords,
    auditPayloadOf, testPayloadOf, bodyFor, signBody, deliveryHeaders,
    nextDeliveryState, statusOf, destinationView, MAX_CONSECUTIVE_FAILURES, DELIVERY_TIMEOUT_MS, DEST_FORMATS,
} from '../netlify/functions/_auditPayload.mjs';
import { checkDestination } from '../src/utils/outboundUrl.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (src) => src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');

// ── validation ───────────────────────────────────────────────────────────────

test('a destination is https, public, credential-free, named, and in a known format', () => {
    const ok = validateDestination({ name: '  Datadog  ', url: 'https://http-intake.logs.datadoghq.com/api/v2/logs', fmt: 'ndjson' });
    assert.deepEqual(ok, { ok: true, value: { name: 'Datadog', url: 'https://http-intake.logs.datadoghq.com/api/v2/logs', fmt: 'NDJSON' } });
    assert.equal(validateDestination({ name: 'x', url: 'https://example.com/a' }).value.fmt, 'JSON', 'JSON is the default');
    for (const [input, why] of [
        [{ name: '', url: 'https://example.com' }, 'name'],
        [{ name: 'x'.repeat(121), url: 'https://example.com' }, 'name length'],
        [{ name: 'x', url: '' }, 'url'],
        [{ name: 'x', url: 'not a url' }, 'url shape'],
        [{ name: 'x', url: 'http://example.com/hook' }, 'REGRESSION: http'],
        [{ name: 'x', url: 's3://bucket/path' }, 's3 cannot be POSTed to'],
        [{ name: 'x', url: 'https://user:pw@example.com/hook' }, 'credentials'],
        [{ name: 'x', url: 'https://10.0.0.5/hook' }, 'private host'],
        [{ name: 'x', url: 'https://localhost/hook' }, 'localhost'],
        [{ name: 'x', url: 'https://example.com', fmt: 'CSV' }, 'format'],
    ]) assert.equal(validateDestination(input).ok, false, why);
});

test('AS-V1: the address is the one rule\'s, in its words — no host rule of the stream\'s own (state §0.345)', () => {
    for (const url of ['https://[::ffff:127.0.0.1]/x', 'https://[64:ff9b::a9fe:a9fe]/', 'https://localhost./x', 'https://metadata/', 'https://hooks.example.com:80/',
        'https://127.1/', 'https://2130706433/', null, 42]) {
        const v = validateDestination({ name: 'x', url });
        assert.equal(v.ok, false, String(url));
        assert.equal(v.error, checkDestination(url).error, 'the one rule\'s words');
    }
    assert.equal(validateDestination({ name: 'Splunk', url: 'https://splunk.example.com:8088/services/collector' }).ok, true, 'the Splunk preset\'s port');
    assert.equal(validateDestination(null).error, 'Destination name is required.', 'REGRESSION: a null body was a 500');
    assert.equal(validateDestination(['x']).error, 'Destination name is required.');
    assert.equal(validateDestination({ name: 42, url: 'https://example.com/' }).error, 'Destination name must be text.');
    const code = read('netlify/functions/_auditPayload.mjs');
    assert.ok(!code.includes('isPrivateHost') && code.includes('const url = checkDestination(src.url);'));
});

test('AS-V2: a PUT asks only what it names — a held address named again, in any spelling, is never asked; a new one is', () => {
    const held = { name: 'Old', url: 'https://[::ffff:7f00:1]/hook', fmt: 'JSON' };   // saved before the rule
    assert.deepEqual(validateDestination({ id: 'asd_1', name: 'New' }, held), { ok: true, value: { name: 'New' } }, 'a rename never re-asks the address');
    assert.deepEqual(validateDestination({ id: 'asd_1', url: 'https://[::ffff:127.0.0.1]/hook' }, held), { ok: true, value: {} }, 'the held address, re-sent, stands unwritten');
    assert.deepEqual(validateDestination({ id: 'asd_1', paused: true }, held), { ok: true, value: {} });
    assert.equal(validateDestination({ id: 'asd_1', url: 'https://10.0.0.5/hook' }, held).ok, false, 'a new address is asked');
    assert.deepEqual(validateDestination({ id: 'asd_1', url: 'https://Hooks.Example.com/x', fmt: 'ndjson' }, held), { ok: true, value: { url: 'https://hooks.example.com/x', fmt: 'NDJSON' } });
    assert.equal(validateDestination({ id: 'asd_1', name: '' }, held).ok, false, 'a name named blank is asked');
    const ep = code(read('netlify/functions/audit-stream.mjs'));
    assert.ok(ep.includes('const v = validateDestination(data, existing);'), 'REGRESSION: the PUT re-asks the merged row');
    assert.ok(ep.includes("return { refused: json(400, { error: 'The request body is not valid JSON.' }) };") && (ep.match(/const \{ data, refused \} = bodyOf\(event\);/g) || []).length === 2,
        'a body that is no JSON is a 400 in words, POST and PUT');
});

test('AS-S1: the panel asks the one rule before it sends, shows its hint, and says a held address it refuses on the row', () => {
    const p = code(read('src/Tabs/settings/audit/AuditDetail.jsx'));
    assert.ok(p.includes("import { checkDestination, sameDestination, DESTINATION_HELP } from '../../../utils/outboundUrl.js';"));
    const save = p.slice(p.indexOf('const handleSave = async () => {'));
    assert.ok(save.includes('const checked = checkDestination(url);') && save.indexOf('if (!checked.ok) { setErr(checked.error); return; }') >= 0
        && save.indexOf('if (!checked.ok) { setErr(checked.error); return; }') < save.indexOf('await onSave('), 'REGRESSION: the window sends an address the rule refuses');
    assert.ok(p.includes('<FL label="Endpoint URL" hint={DESTINATION_HELP}>'));
    assert.ok(p.includes("{!unknown && !checkDestination(s.url).ok && <div") && p.includes('{HELD_REFUSED}</div>}'));
    assert.ok(p.includes("const HELD_REFUSED = 'Not sent — the address is not allowed. Press Edit and give it a public https address.';"));
    assert.ok(p.includes('4 s in all, redirects not followed') && p.includes('One attempt, 4 s in all, no redirect followed, no queue'));
    assert.ok(!p.includes('4 s timeout'), 'the old words');
});

test('AS-A1: an audit row names a destination by its host — never its path or query, which can carry a key', () => {
    const row = { url: 'https://http-intake.logs.datadoghq.com/api/v2/logs?dd-api-key=SECRETKEY', fmt: 'NDJSON' };
    assert.equal(destinationCreatedWords(row), 'Destination http-intake.logs.datadoghq.com (NDJSON)');
    assert.equal(destinationRemovedWords(row), 'Destination http-intake.logs.datadoghq.com removed');
    const was = { name: 'A', url: 'https://a.example.com/k?key=1', fmt: 'JSON' };
    assert.equal(destinationChangeWords(was, { url: 'https://b.example.com:8443/x?key=2' }, {}), 'Destination moved from a.example.com to b.example.com:8443');
    assert.equal(destinationChangeWords(was, { url: 'https://a.example.com/other?key=3' }, {}), 'Destination endpoint changed on a.example.com');
    assert.equal(destinationChangeWords(was, { name: 'B', fmt: 'NDJSON', paused: true }, { paused: true, rotateSecret: true }), 'Destination renamed, format NDJSON, paused, secret rotated');
    assert.equal(destinationChangeWords(was, { name: 'A', fmt: 'JSON' }, {}), 'Destination edited');
    assert.equal(destinationChangeWords(was, { paused: false }, { paused: false }), 'Destination resumed');
    const ep = code(read('netlify/functions/audit-stream.mjs'));
    assert.ok(!/detail: `Destination \$\{(row|existing)\.url\}/.test(ep), 'REGRESSION: an audit row holds the whole address');
    for (const k of ['detail: destinationCreatedWords(row)', 'detail: destinationChangeWords(existing, patch, data)', 'detail: destinationRemovedWords(existing)']) assert.ok(ep.includes(k), k);
});

// ── secrets ──────────────────────────────────────────────────────────────────

test('a secret is ast_ + 48 hex, from the CSPRNG by default; the hint is its last four', () => {
    const s = newSecret();
    assert.match(s, SECRET_RE);
    assert.notEqual(newSecret(), s, 'two secrets differ');
    assert.equal(newSecret((n) => 'ab'.repeat(n)), 'ast_' + 'ab'.repeat(24));
    assert.equal(secretHintOf('ast_abcdef1234'), '1234');
});

// ── payload, body, signature, headers ────────────────────────────────────────

const ROW = { id: 'audit_1', orgId: 'org_A', action: 'opportunity.won', entityType: 'opportunity', entityId: 'opp_9', entityName: 'Beacon Metals', detail: 'ARR 120000', userId: 'usr_k', userName: 'Karen Russell', timestamp: new Date('2026-09-03T15:04:05.000Z') };

test('the payload is the audit row in snake case with the delivery id and instant, and nothing else', () => {
    const p = auditPayloadOf(ROW, { deliveryId: 'd1', sentAt: '2026-09-03T15:04:06.000Z' });
    assert.deepEqual(p, { type: 'audit', delivery_id: 'd1', sent_at: '2026-09-03T15:04:06.000Z', id: 'audit_1', org_id: 'org_A', action: 'opportunity.won', entity_type: 'opportunity', entity_id: 'opp_9', entity_name: 'Beacon Metals', detail: 'ARR 120000', actor_id: 'usr_k', actor_name: 'Karen Russell', timestamp: '2026-09-03T15:04:05.000Z' });
    const t = testPayloadOf('org_A', { id: 'asd_1', name: 'Splunk' }, { deliveryId: 'd2', sentAt: 'x' });
    assert.equal(t.type, 'audit.test');
    assert.deepEqual(t.destination, { id: 'asd_1', name: 'Splunk' });
});

test('JSON is the payload; NDJSON is the payload and one newline', () => {
    const p = { a: 1 };
    assert.equal(bodyFor(p, 'JSON'), '{"a":1}');
    assert.equal(bodyFor(p, 'NDJSON'), '{"a":1}\n');
});

test('the signature is HMAC-SHA256 over the exact body bytes, keyed by the secret — a receiver can verify it', () => {
    const body = bodyFor({ hello: 'world' }, 'NDJSON');
    const sig = signBody('ast_secret', body);
    assert.equal(sig, 'sha256=' + createHmac('sha256', 'ast_secret').update(body, 'utf8').digest('hex'));
    assert.notEqual(sig, signBody('ast_secret', body.trim()), 'the newline is part of what is signed');
    assert.notEqual(sig, signBody('ast_other', body));
});

test('the headers carry the signature, event type, delivery id and instant, with the right content type', () => {
    const h = deliveryHeaders({ signature: 'sha256=abc', deliveryId: 'd1', sentAt: 't', type: 'audit', fmt: 'NDJSON' });
    assert.equal(h['X-Accelerep-Signature'], 'sha256=abc');
    assert.equal(h['X-Accelerep-Event'], 'audit');
    assert.equal(h['X-Accelerep-Delivery'], 'd1');
    assert.equal(h['X-Accelerep-Timestamp'], 't');
    assert.equal(h['Content-Type'], 'application/x-ndjson');
    assert.equal(deliveryHeaders({ fmt: 'JSON' })['Content-Type'], 'application/json');
});

// ── the delivery-state rule ──────────────────────────────────────────────────

test('a 2xx resets failures and stamps delivery; a failure counts; the tenth pauses the destination', () => {
    const at = new Date('2026-09-03T15:00:00Z');
    const ok = nextDeliveryState({ failures: 4, deliveredCount: 7 }, { status: 202, at });
    assert.deepEqual(ok, { failures: 0, lastStatus: 202, lastError: null, lastAttemptAt: at, lastDeliveredAt: at, deliveredCount: 8, updatedAt: at });
    const fail = nextDeliveryState({ failures: 0 }, { status: 500, at });
    assert.equal(fail.failures, 1);
    assert.equal(fail.lastError, 'The endpoint answered 500', 'the one sender\'s words');
    assert.equal('paused' in fail, false, 'one failure does not pause');
    const timeout = nextDeliveryState({ failures: 3 }, { status: 0, error: 'No response within 4s', at });
    assert.equal(timeout.lastStatus, 0);
    assert.equal(timeout.lastError, 'No response within 4s');
    const tenth = nextDeliveryState({ failures: MAX_CONSECUTIVE_FAILURES - 1 }, { status: 503, at });
    assert.equal(tenth.paused, true, 'REGRESSION: a dead endpoint must stop costing every write');
    assert.match(tenth.lastError, /^Paused after 10 consecutive failures — last: The endpoint answered 503$/);
    assert.equal(MAX_CONSECUTIVE_FAILURES, 10);
    assert.equal(DELIVERY_TIMEOUT_MS, 4000);
    // Our own resolver failing is said and never counted: a fault of ours never pauses a customer's endpoint (§0.345).
    const ours = nextDeliveryState({ failures: MAX_CONSECUTIVE_FAILURES - 1 }, { status: 0, error: 'Not sent — the name could not be looked up', at, counted: false });
    assert.deepEqual(ours, { failures: MAX_CONSECUTIVE_FAILURES - 1, lastStatus: 0, lastError: 'Not sent — the name could not be looked up', lastAttemptAt: at, updatedAt: at });
    assert.equal(nextDeliveryState({ failures: 0 }, { status: 0, at }).lastError, 'No answer');
});

test('AS-R1: a held destination the address rule refuses reads Failing on the list, whatever its last attempt', () => {
    assert.equal(statusOf({ url: 'https://[::ffff:7f00:1]/', paused: false, lastAttemptAt: new Date(), lastStatus: 200 }), 'Failing');
    assert.equal(statusOf({ url: 'https://[::ffff:7f00:1]/', paused: true }), 'Paused');
    assert.equal(statusOf({ url: 'https://hooks.example.com/', paused: false, lastAttemptAt: new Date(), lastStatus: 200, lastDeliveredAt: new Date() }), 'Active');
});

test('a 3xx or 4xx is not a delivery', () => {
    for (const s of [301, 302, 400, 401, 403, 404, 429]) assert.equal(nextDeliveryState({}, { status: s, at: new Date() }).failures, 1, String(s));
});

// ── the list ─────────────────────────────────────────────────────────────────

test('the view never carries the ciphertext, and the status is computed from the row', () => {
    const row = { id: 'asd_1', secret: '0a:0b:0c', secretHint: 'beef', paused: false, lastAttemptAt: new Date(), lastStatus: 200, lastDeliveredAt: new Date() };
    const v = destinationView(row);
    assert.equal('secret' in v, false);
    assert.equal(v.secretHint, 'beef');
    assert.equal(v.status, 'Active');
    assert.equal(statusOf({ paused: true, lastStatus: 200 }), 'Paused');
    assert.equal(statusOf({ lastAttemptAt: new Date(), lastStatus: 500 }), 'Failing');
    assert.equal(statusOf({ lastAttemptAt: new Date(), lastStatus: 0 }), 'Failing');
    assert.equal(statusOf({}), 'Never delivered');
    assert.deepEqual(DEST_FORMATS, ['JSON', 'NDJSON']);
});

// ── the wiring ───────────────────────────────────────────────────────────────

test('every audit write site streams the inserted rows after the insert', () => {
    const lib = code(read('netlify/functions/_lib.mjs'));
    assert.ok(lib.includes("import { streamAudit } from './_auditStream.mjs';"));
    assert.ok(lib.includes('}).returning();\n        await streamAudit(orgId, row, { started });'), '_lib.writeAudit');   // the stream's time its caller's, where one names it (state §0.436)
    assert.ok(code(read('netlify/functions/backup.mjs')).includes("const started = Math.min(Date.now(), startedAt + RESTORE_END_MS + DELIVERY_TIMEOUT_MS - STREAM_MS);\n            await auditAs(orgId, userId, { started, action: 'backup.restored',"), 'a restore\'s post ends inside its request');
    // The rows of one save together (state §0.416): one insert, one delivery.
    assert.ok(lib.includes('auditValues(orgId, { ...f, userId, userName }))).returning();\n        await streamAudit(orgId, rows);'), '_lib.writeAudits');
    // A destination's own pause, said to the org's others (state §0.416; run in tests/audit-saves.test.mjs).
    assert.ok(code(read('netlify/functions/_auditStream.mjs')).includes('if (row && Date.now() - started + DELIVERY_TIMEOUT_MS <= STREAM_MS) await streamAudit(orgId, row, { started, except: dest.id });'), '_auditStream.mjs sayPaused');
    const users = code(read('netlify/functions/users.mjs'));
    assert.ok(users.includes("import { streamAudit } from './_auditStream.mjs';"));
    assert.ok(users.includes('}).returning();\n        if (later) later.push(row); else await streamAudit(orgId, row);'), 'users.mjs writer');
    // The invitations' rows (state §0.406): each written as it goes out, streamed together after the last.
    assert.ok(users.includes('userId, inviterName, invitedRows);') && users.includes('                await streamAudit(orgId, invitedRows);\n                return {'), 'users.mjs invitations');
    // The quota writer's rows (state §0.203): one insert for the save, its rows streamed together (§0.406).
    assert.ok(users.includes('}))).returning();\n                    await streamAudit(orgId, auditRows);'), 'users.mjs quota writer');
    const al = code(read('netlify/functions/audit-log.mjs'));
    assert.ok(al.includes('await streamAudit(orgId, inserted);'), 'audit-log POST');
    // An export's record (state §0.337): its row streamed as the client entries' are.
    assert.ok(al.includes('}).returning();\n            await streamAudit(orgId, recorded);'), 'audit-log POST ?export=true');
    const sync = code(read('netlify/functions/users-sync.mjs'));
    assert.ok(sync.includes('await streamAudit(orgId, row);'), 'users-sync');
    // The backups' own writers (state §0.340; review5 #4): a job's record and a failure's row, each streamed as returned;
    // a download's record.
    const runs = code(read('netlify/functions/backup-runs.mjs'));
    assert.ok(runs.includes("import { streamAudit } from './_auditStream.mjs';"));
    // Its one insert (review6 #1, #2): recordAudit, the failure batch and retention's batch each write through it.
    assert.ok(runs.includes('const auditInsert = (values) => db.insert(auditLog).values(values).returning();'), 'backup-runs.mjs auditInsert');
    assert.ok(runs.includes('const recordAudit = (orgId, fields) => record(orgId, { ...fields, userName: JOB_NAME });') && runs.includes("recordAudit as record } from './_lib.mjs';"), 'backup-runs.mjs recordAudit');
    assert.ok(runs.includes('await streamAudit(orgId, results.slice(2).map(([row]) => row));'), 'backup-runs.mjs failWithRecords');
    assert.ok(runs.includes('auditInsert(auditRow(orgId, { action: \'backup.expired\'') && runs.includes(']);\n        } catch (e) {') && runs.includes('        await streamAudit(orgId, said);'), 'backup-runs.mjs retention\'s record');
    const bk = code(read('netlify/functions/backup.mjs'));
    assert.ok(bk.includes('}).returning();\n                await streamAudit(orgId, recorded);'), 'backup.mjs download');
    // The record a job writes by a throwing insert (state §0.342): _lib.mjs's recordAudit, its row streamed as returned.
    assert.ok(lib.includes('    const [row] = await db.insert(auditLog).values(auditValues(orgId, fields)).returning();\n    await streamAudit(orgId, row);\n    return row;'), '_lib.recordAudit');
    // The export job's own writers (state §0.342): a run's mark and its record in one batch, its row streamed (and read back
    // by id AND org when the batch's answer was lost); every settle's CTE answers the rows it wrote, each streamed.
    const xr = code(read('netlify/functions/_exportRun.mjs'));
    assert.ok(xr.includes("import { streamAudit } from './_auditStream.mjs';"));
    assert.ok(xr.includes('            db.insert(auditLog).values(audit).returning(),\n        ]);\n        if (row) await streamAudit(orgId, row);'), '_exportRun.mjs markRun');
    assert.ok(xr.includes('        if (said) await streamAudit(orgId, said);'), '_exportRun.mjs markRun, read back');
    assert.ok(xr.includes('    const rows = rowsOf(res);\n    await streamAudit(orgId, rows);'), '_exportRun.mjs writeWithAudit');
    assert.ok(xr.includes('        await streamAudit(orgId, rowsOf(res));'), '_exportRun.mjs sweepExportFiles');
    assert.equal((xr.match(/insert into audit_log/g) || []).length, 2, '_exportRun.mjs: its two raw inserts (writeWithAudit, sweepExportFiles), each streamed above');
    // A job's create and quote -> job (state §0.445): the rows in the batch that makes the job, streamed once it landed.
    assert.ok(code(read('netlify/functions/_jobDeal.mjs')).includes('fitColumn(auditLog[k], v)])))).returning();'), '_jobDeal.mjs auditsWith');
    for (const f of ['dispatch-jobs', 'quote-to-job']) assert.ok(code(read(`netlify/functions/${f}.mjs`)).includes('await streamAudit(orgId, stored.audits);'), f);
    // Every audit_log insert in the functions directory, walked (review5 #4): each file named here with its count — a
    // new one fails until it is named, and its row streamed above. Since §0.342 _lib.mjs's two (writeAudit, recordAudit)
    // and _exportRun.mjs's markRun.
    const inserts = { '_lib.mjs': 3, '_auditStream.mjs': 1, 'users.mjs': 2, 'audit-log.mjs': 2, 'users-sync.mjs': 1, 'backup-runs.mjs': 1, 'backup.mjs': 1, '_exportRun.mjs': 1, '_jobDeal.mjs': 1 };
    const found = {};
    for (const f of readdirSync(new URL('../netlify/functions/', import.meta.url), { recursive: true }).map((x) => String(x).replace(/\\/g, '/'))) {
        if (!/\.m?[jt]s$/.test(f)) continue;
        const n = (code(read('netlify/functions/' + f)).match(/\.insert\(auditLog\)/g) || []).length;
        if (n) found[f] = n;
    }
    assert.deepEqual(found, inserts, 'REGRESSION: an audit_log insert not named here — name it with its count, and pin its stream');
});

test('the delivery module never throws, filters paused destinations, posts through the one sender, and does not import _lib', () => {
    const s = code(read('netlify/functions/_auditStream.mjs'));
    assert.ok(!s.includes("from './_lib.mjs'"), 'a cycle: _lib imports this file');
    assert.ok(s.includes(".filter(d => !d.paused && d.id !== except)"));
    assert.ok(s.includes('const sent = await postOutbound(dest.url, { headers, body });') && !/\bfetch\(/.test(s), 'REGRESSION: the stream posts around the one sender (§0.345)');
    assert.ok(s.includes('counted: outboundCounted(sent)') && s.includes('error: outboundDelivered(sent) ? null : outboundSentence(sent)'), 'fixed words, never the network\'s');
    assert.ok(s.includes('eq(auditStreamDestinations.url, dest.url)'), 'a delivery in flight across an edit records nothing on the edited row');
    assert.ok(!/>= 200 && .*< 300/.test(s), 'one rule for delivered: isDelivered');
    assert.ok(s.includes('Promise.allSettled('), 'destinations in parallel');
    assert.ok(s.includes("return { attempted: 0, delivered: 0 };"), 'the catch-all');
    assert.ok(s.includes('const secret = decrypt(dest.secret);'), 'the ciphertext is decrypted per attempt, never stored plain');
    assert.ok(s.includes('eq(auditStreamDestinations.orgId, orgId)'), 'org-scoped reads and writes');
});

test('the endpoint is Admin-only, org-scoped on every query, returns the secret once, and validates through the pure module', () => {
    const s = code(read('netlify/functions/audit-stream.mjs'));
    assert.ok(s.includes("const denied = requireRole(auth, ['Admin'], headers);"));
    assert.ok(s.includes('return json(201, { destination: destinationView(row), secret });'), 'shown once on create');
    assert.ok(s.includes('newSecret: newSecretPlain'), 'shown once on rotate');
    assert.ok(s.includes('const v = validateDestination(data);'));
    assert.ok(s.includes("json(503, { error: 'Key encryption is not available. Contact your administrator.' })"), 'the BYOK answer when the key is unset');
    // rowOf (used by test / PUT / DELETE), the GET list, the PUT update and the DELETE
    // each carry eq(orgId); the insert carries the org as a value.
    const scoped = (s.match(/eq\(auditStreamDestinations\.orgId, orgId\)/g) || []).length;
    assert.ok(scoped >= 4, `every read and write carries the org — found ${scoped}`);
    assert.ok(s.includes("id: 'asd_' + randomUUID(), orgId, ...v.value,"), 'the insert is stamped with the caller\'s org');
    assert.ok(!s.includes('destinationView(row).secret'), 'never the ciphertext');
    assert.ok(s.includes("if (!patch.paused) { patch.failures = 0; patch.lastError = null; }"), 'a resume is a fresh start');
});

test('the settings blob no longer carries the streaming keys — the table is the store', () => {
    const s = code(read('netlify/functions/settings.mjs'));
    assert.ok(!s.includes('streamingDestinations'));
    assert.ok(!s.includes('streamingGlobals'));
});

test('the schema, the DDL script and the guard agree on the table', () => {
    const schema = read('db/schema.ts');
    assert.ok(schema.includes("export const auditStreamDestinations = pgTable('audit_stream_destinations'"));
    assert.ok(schema.includes("index('audit_stream_destinations_org_id_idx').on(t.orgId)"));
    const ddl = code(read('db/apply-audit-stream.mjs'));
    assert.ok(ddl.includes('CREATE TABLE IF NOT EXISTS "audit_stream_destinations"'));
    assert.ok(!/DROP|ALTER TABLE/.test(ddl), 'additive only');
    assert.ok(read('tests/integration/_schema-guard.mjs').includes("['audit_stream_destinations', 'id']"));
});

test('the panel: real endpoint, secret shown once, real row actions, the inventions gone', () => {
    const s = code(read('src/Tabs/settings/audit/AuditDetail.jsx'));
    for (const ghost of ['SEC_AUDIT_EVENTS', 'Streaming to Splunk', '2 alerts triggered', 'retention 13 months', '12,847', 'Schedule recurring export', 'ManageAlertsModal', 'Manage alerts', 'Create alert from event', 'View delivery logs', 'Buffer & retry', 'streamingDestinations', 'streamingGlobals', 'Delivery log', 'NDJSON.gz', 's3://', "'IP'", 'Full retention window']) {
        assert.ok(!s.includes(ghost), `AuditDetail still carries "${ghost}"`);
    }
    assert.ok(s.includes("const STREAM_URL = '/.netlify/functions/audit-stream';"));
    assert.ok(s.includes('SecretRevealModal'), 'the secret is shown once with Copy');
    for (const action of ['Send test event', 'Rotate secret', 'Remove destination', 'Pause', 'Resume']) assert.ok(s.includes(action), action);
    assert.ok(s.includes('showConfirm('), 'destructive actions ask through the house dialog');
    assert.ok(!s.includes('last 500 events') && s.includes('Load older events'), 'older ones can be read (§0.417; tests/audit-log-screen.test.mjs runs it)');
    assert.ok(s.includes('Streaming to ${'), 'the badge is the live count');
});
