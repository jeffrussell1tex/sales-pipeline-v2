// What a backup's file holds and what a restore of one lands; where the file is kept (state §0.340, batch 4d; Jeff, 7 Dec:
// snapshots stored in the R2 bucket Documents uses, org-keyed, downloaded by a short signed link; no credential in a
// snapshot, a restore never lands one — Slack comes back disconnected and said; a member a restore brings back lands
// inactive with no login link; "Skip and count": an erased person is left out). The pure rules of
// src/utils/backupRestore.js, and netlify/functions/_backupStore.mjs run on the gate engine (tests/gates/engine.mjs:
// the database and the file store faked; the store's client handed in through backupStoreSeam) — nothing here touches
// a database, the network or R2. The schedule's own rules are tests/backup-schedule.test.mjs's; the tables a snapshot
// holds are tests/backup-tables.test.mjs's; the whole path on the test database is tests/integration/backups.itest.mjs's.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { ROOT, ask, load } from './gates/engine.mjs';

const R = await import(new URL('src/utils/backupRestore.js', ROOT).href);
const S = await import(new URL('netlify/functions/_backupStore.mjs', ROOT).href);
const G = globalThis.__gates;

// A store that keeps objects in a Map, records every call, and can be told to fail one kind of call.
function fakeStore({ failOn = null, keepOnDelete = false } = {}) {
    const objects = new Map();
    const calls = [];
    const client = {
        async send(cmd, opts) {
            const kind = cmd.constructor.name;
            calls.push({ kind, input: cmd.input, signal: opts?.abortSignal });
            if (failOn === kind) throw Object.assign(new Error(`${kind} failed`), { name: 'InternalError' });
            const key = cmd.input.Key;
            if (kind === 'PutObjectCommand') { objects.set(key, cmd.input.Body); return {}; }
            if (kind === 'HeadObjectCommand' || kind === 'GetObjectCommand') {
                if (!objects.has(key)) throw Object.assign(new Error('NotFound'), { name: kind === 'GetObjectCommand' ? 'NoSuchKey' : 'NotFound', $metadata: { httpStatusCode: 404 } });
                return kind === 'GetObjectCommand' ? { Body: { transformToString: async () => objects.get(key) } } : {};
            }
            if (kind === 'DeleteObjectCommand') { if (!keepOnDelete) objects.delete(key); return {}; }
            throw new Error(`unexpected ${kind}`);
        },
    };
    const signs = [];
    const sign = async (c, cmd, opts) => { signs.push({ input: cmd.input, opts }); return `https://store.test/${cmd.input.Key}?sig`; };
    return { objects, calls, client, sign, signs };
}
const useStore = (store) => { S.backupStoreSeam.client = store.client; S.backupStoreSeam.sign = store.sign; };

// ── ids and keys ──────────────────────────────────────────────────────────────

test('BS1 ids are opaque: a new one bk_ + 24 random hex, a slot\'s the sha256 of its org and slot — the same for a retry, another org\'s its own', () => {
    assert.match(S.newBackupId(), /^bk_[0-9a-f]{24}$/);
    assert.notEqual(S.newBackupId(), S.newBackupId());
    const slot = new Date('2026-12-07T03:00:00Z');
    const a = S.slotBackupId('org_a', slot);
    assert.match(a, /^bk_[0-9a-f]{24}$/);
    assert.equal(S.slotBackupId('org_a', '2026-12-07T03:00:00.000Z'), a, 'the claim of one slot is one id');
    assert.notEqual(S.slotBackupId('org_b', slot), a, 'another org\'s slot is another row');
    assert.notEqual(S.slotBackupId('org_a', new Date('2026-12-07T15:00:00Z')), a, 'another slot is another row');
    assert.throws(() => S.slotBackupId('org_a', 'not a time'));
});

test('BS2 keyOf: backups/<org>/<id>.json, built only from an org id and a snapshot id of their shapes — never a path', () => {
    assert.equal(S.keyOf('org_3Abc', 'bk_0123456789abcdef01234567'), 'backups/org_3Abc/bk_0123456789abcdef01234567.json');
    for (const [org, id] of [['org_a/../org_b', 'bk_0123456789abcdef01234567'], ['', 'bk_0123456789abcdef01234567'], ['org_a', 'bk_snap_2026_12_07_0300_abc'],
        ['org_a', '../x'], ['org_a', 'bk_0123456789ABCDEF01234567'], [null, 'bk_0123456789abcdef01234567'], ['org_a', undefined]]) {
        assert.throws(() => S.keyOf(org, id), `${org} ${id}`);
    }
    assert.ok(!S.keyOf('org_a', 'bk_0123456789abcdef01234567').startsWith('org_'), 'a document key starts with its org id: no member-minted PUT reaches backups/');
});

// ── the store ─────────────────────────────────────────────────────────────────

const ID = 'bk_0123456789abcdef01234567';
const KEY = `backups/org_a/${ID}.json`;

test('BS3 the store: put, head, get, remove and link each re-check the stored key, each call bounded by a signal', async () => {
    const st = fakeStore();
    useStore(st);
    await S.storePut('org_a', ID, '{"x":1}');
    assert.equal(st.calls[0].kind, 'PutObjectCommand');
    assert.equal(st.calls[0].input.Key, KEY);
    assert.equal(st.calls[0].input.ContentType, 'application/json');
    assert.equal(await S.storeHead('org_a', ID, KEY), true);
    assert.equal(await S.storeGet('org_a', ID, KEY), '{"x":1}');
    for (const wrong of [null, undefined, `backups/org_b/${ID}.json`, `org_a/${ID}.json`, KEY + ' ']) {
        await assert.rejects(S.storeHead('org_a', ID, wrong), /not this snapshot/, `head: ${wrong}`);
        await assert.rejects(S.storeGet('org_a', ID, wrong), /not this snapshot/, `get: ${wrong}`);
        await assert.rejects(S.storeRemove('org_a', ID, wrong), /not this snapshot/, `remove: ${wrong}`);
        await assert.rejects(S.storeLink('org_a', ID, wrong, 'Accelerep_backup_2026-12-07_21-45.json'), /not this snapshot/, `link: ${wrong}`);
    }
    assert.equal(await S.storeHead('org_b', ID, `backups/org_b/${ID}.json`), false, 'another org\'s key is another object — none here');
    assert.equal(await S.storeGet('org_b', ID, `backups/org_b/${ID}.json`), null, 'a file not stored reads as none');
    assert.ok(st.calls.every((c) => c.signal instanceof AbortSignal), 'every call to the bucket is bounded');
    const url = await S.storeLink('org_a', ID, KEY, 'Accelerep_backup_2026-12-07_21-45.json');
    assert.equal(url, `https://store.test/${KEY}?sig`);
    assert.deepEqual(st.signs[0].opts, { expiresIn: 300 }, 'a short link: 300 s');
    assert.equal(st.signs[0].input.ResponseContentDisposition, 'attachment; filename="Accelerep_backup_2026-12-07_21-45.json"');
    for (const bad of ['a"b.json', 'x.txt', '', 'a b.json', '../x.json', null]) await assert.rejects(S.storeLink('org_a', ID, KEY, bad), /not a file name/, String(bad));
    await S.storeRemove('org_a', ID, KEY);
    assert.equal(st.objects.has(KEY), false);
    await S.storeRemove('org_a', ID, KEY);   // a file already gone counts as gone
});

test('BS4 a remove is checked: a file still stored after its delete throws; a head that fails other than missing throws', async () => {
    const st = fakeStore({ keepOnDelete: true });
    useStore(st);
    await S.storePut('org_a', ID, '{}');
    await assert.rejects(S.storeRemove('org_a', ID, KEY), /still stored/);
    const down = fakeStore({ failOn: 'HeadObjectCommand' });
    useStore(down);
    await assert.rejects(S.storeHead('org_a', ID, KEY), /HeadObjectCommand failed/, 'a store that fails is never a file gone');
});

// ── the snapshot ──────────────────────────────────────────────────────────────

const ROWS = (orgId) => ({
    settings: [{ id: orgId, orgId, extra: { anthropicApiKey: 'enc:abc', aiSettings: { byokKey: 'sk-ant-x', apiKey: 'k', byokProvider: 'sk-ant-y', model: 'm' },
        slackConfig: { webhookUrl: 'https://hooks.slack.com/services/T/B/X', channel: '#sales', enabled: true }, webToLead: { enabled: true, token: 'tok_secret', source: 'Web' },
        integrationRequests: { hubspot: { at: 'x' } }, logoUrl: 'https://cdn/logo.png', teams: [{ id: 't1', name: 'East' }] }, updatedAt: '2026-12-07 21:45:00.123456' }],
    opportunities: [{ id: 'd1', orgId, stage: 'Prospecting', createdAt: '2026-12-01 10:00:00' }],
    users: [{ id: 'usr_1', orgId, email: 'pat@x.test', clerkUserId: 'user_pat', name: 'Pat' }],
    dispatch_jobs: [{ id: 'j1', orgId, publicToken: 'status_tok', jobNumber: 'J-1' }],
});

test('BS5 takeSnapshot: the org\'s tables and the org\'s completed erasures (§0.341 C4) read in ONE read-only RepeatableRead transaction, by this org alone, every date as text; the file stored compact, no credential; the row ready', async () => {
    const st = fakeStore();
    useStore(st);
    G.ops = [];
    G.sql = true;
    const rows = ROWS('org_a');
    G.rows = (op) => (op.table === 'backups' ? [{ id: ID, type: 'manual', status: 'ready', recordCount: 4, sizeBytes: 9, durationMs: 1, objectKey: KEY, createdAt: '2026-12-07 21:45:00.5' }] : rows[op.table] || []);
    const row = await S.takeSnapshot('org_a', { id: ID, type: 'manual', by: 'user_admin' });
    G.sql = false;
    assert.equal(row.id, ID);
    const all = G.ops.filter((o) => o.opts);
    assert.equal(all.length, 23, 'the 22 tables and the erasures');
    assert.ok(all.every((o) => o.opts.isolationLevel === 'RepeatableRead' && o.opts.readOnly === true), 'one read-only RepeatableRead transaction');
    // The last, after the tables (§0.341 C4): the org's COMPLETED erasures — the subject, type and status alone.
    const dsr = all.at(-1).sql();
    assert.equal(dsr.text, 'select "subject", "type", "status" from "dsr_queue" where ("dsr_queue"."org_id" = $1 and "dsr_queue"."type" = $2 and "dsr_queue"."status" = $3)');
    assert.deepEqual(dsr.params, ['org_a', 'erasure', 'completed']);
    const reads = all.slice(0, -1);
    assert.deepEqual(reads.map((o) => o.table), S.SNAPSHOT_TABLES.map(({ table }) => table[Symbol.for('drizzle:Name')]));
    for (const o of reads) {
        const q = o.sql();
        assert.match(q.text, new RegExp(`where "${o.table}"\\."org_id" = \\$1$`), `${o.table}: by org`);
        assert.deepEqual(q.params, ['org_a'], `${o.table}: this org`);
    }
    const accounts = reads.find((o) => o.table === 'accounts').sql().text;
    assert.ok(accounts.includes('"created_at"::text as "createdAt"') && accounts.includes('"archived_at"::text as "archivedAt"'), 'a date read as text, never a Date');
    assert.ok(accounts.includes('"name" as "name"'), 'every other column as it is');
    const insert = G.ops.find((o) => o.kind === 'insert' && o.table === 'backups');
    assert.equal(insert.given.status, 'running');
    assert.equal(insert.given.objectKey, KEY);
    assert.equal(insert.given.triggeredBy, 'user_admin');
    assert.ok(G.ops.includes(insert) && G.ops.indexOf(insert) < G.ops.indexOf(reads[0]), 'the row is made before the read');
    const put = st.calls.find((c) => c.kind === 'PutObjectCommand');
    assert.equal(put.input.Key, KEY);
    const json = put.input.Body;
    assert.ok(!json.includes('\n'), 'compact JSON');
    const file = JSON.parse(json);
    assert.equal(file.schema, '2.0');
    assert.equal(file.snapshotId, ID);
    assert.equal(file.orgId, 'org_a');
    assert.match(file.takenAt, /Z$/);
    assert.deepEqual(Object.keys(file.entities).sort(), ['accounts', 'activities', 'contacts', 'dispatch', 'leads', 'opportunities', 'pipelines', 'products', 'quotes', 'settings', 'tasks', 'users']);
    assert.deepEqual(Object.keys(file.entities.dispatch).sort(), ['customers', 'equipment', 'jobLineItems', 'jobStatusHistory', 'jobs', 'planVisits', 'scheduleBlocks', 'serviceLocations', 'servicePlans', 'technicians', 'vehicles']);
    for (const secret of ['enc:abc', 'sk-ant-x', 'sk-ant-y', 'hooks.slack.com', 'tok_secret', 'status_tok', 'hubspot']) assert.ok(!json.includes(secret), `no ${secret} in the file`);
    assert.equal(file.entities.settings[0].extra.logoUrl, 'https://cdn/logo.png', 'a public address is a record field, kept');
    assert.equal(file.entities.settings[0].updatedAt, '2026-12-07 21:45:00.123456', 'the date as Postgres printed it');
    assert.equal(file.entities.dispatch.jobs[0].publicToken, null);
    assert.equal(file.entities.users[0].clerkUserId, 'user_pat', 'a member\'s login is kept in the file — the restore clears it (BS9)');
    const ready = G.ops.filter((o) => o.kind === 'update' && o.table === 'backups');
    assert.equal(ready.length, 1);
    assert.equal(ready[0].given.status, 'ready');
    assert.equal(ready[0].given.recordCount, 4, 'every row the file holds, settings included');
    assert.equal(ready[0].given.sizeBytes, Buffer.byteLength(json, 'utf8'));
    assert.equal(ready[0].given.objectKey, KEY);
    assert.ok(G.ops.findIndex((o) => o.kind === 'select' && o.opts) >= 0 && G.ops.indexOf(ready[0]) > G.ops.findIndex((o) => o.kind === 'select' && o.opts), 'ready only after the read and the put');
});

test('BS6 takeSnapshot fails whole: the row set failed and the error thrown; a file already stored is removed — and a claimed slot makes no row of its own', async () => {
    const st = fakeStore({ failOn: 'PutObjectCommand' });
    useStore(st);
    G.ops = [];
    G.rows = (op) => (op.table === 'backups' ? [{ id: ID, type: 'scheduled', status: 'failed', createdAt: '2026-12-07 03:00:01' }] : []);
    const e = await S.takeSnapshot('org_a', { id: ID, type: 'scheduled', by: 'backup-job', claimed: true }).catch((x) => x);
    assert.match(e.message, /PutObjectCommand failed/);
    assert.equal(e.failedRow.id, ID, 'the failed row handed on — its audit row and mail are the job\'s');
    assert.equal(G.ops.filter((o) => o.kind === 'insert').length, 0, 'claimed: the job\'s claim made the row');
    const upd = G.ops.filter((o) => o.kind === 'update');
    assert.deepEqual(upd.map((o) => o.given.status), ['failed']);
    assert.ok(!st.calls.some((c) => c.kind === 'DeleteObjectCommand'), 'nothing stored, nothing removed');

    // The put landed, the ready write found no row: the file is removed.
    const st2 = fakeStore();
    useStore(st2);
    G.ops = [];
    G.rows = () => [];
    const e2 = await S.takeSnapshot('org_a', { id: ID }).catch((x) => x);
    assert.match(e2.message, /row is gone/);
    assert.ok(st2.calls.some((c) => c.kind === 'DeleteObjectCommand' && c.input.Key === KEY), 'a file stored for a row that failed is removed');
    assert.equal(st2.objects.size, 0);
});

// ── the credential strip ──────────────────────────────────────────────────────

test('BS7 snapshotRows: a settings row with no AI key, Slack webhook, form token or integration requests; a job with no status token; every other row as read', () => {
    const extra = { anthropicApiKey: 'enc', aiSettings: { byokKey: 'k', apiKey: 'a', anthropicApiKey: 't', byokProvider: 'sk-x', model: 'm' }, slackConfig: { webhookUrl: 'h', channel: 'c' },
        webToLead: { enabled: true, token: 't', thankYouUrl: 'https://x/thanks' }, integrationRequests: { a: 1 }, dealModel: { w: 1 }, teams: [] };
    const [s] = R.snapshotRows('settings', [{ id: 'o', extra }]);
    assert.deepEqual(s.extra, { aiSettings: { byokProvider: 'Anthropic', model: 'm' }, slackConfig: { channel: 'c' }, webToLead: { enabled: true, token: null, thankYouUrl: 'https://x/thanks' }, dealModel: { w: 1 }, teams: [] });
    assert.ok(extra.slackConfig.webhookUrl && extra.webToLead.token && extra.integrationRequests, 'the row read is never changed');
    assert.deepEqual(R.snapshotRows('settings', [{ id: 'o', extra: null }]), [{ id: 'o', extra: null }]);
    assert.deepEqual(R.snapshotRows('jobs', [{ id: 'j', publicToken: 'p', x: 1 }]), [{ id: 'j', publicToken: null, x: 1 }]);
    const deal = { id: 'd', name: 'x' };
    assert.equal(R.snapshotRows('opportunities', [deal])[0], deal);
    assert.deepEqual(R.snapshotRows('accounts', null), []);
});

test('BS8 a restored settings row: no Slack webhook, Slack disconnected — said only when the file held a connection', () => {
    assert.equal(R.fileHadSlack({ slackConfig: { webhookUrl: 'https://hooks' } }), true);
    assert.equal(R.fileHadSlack({ connectedApps: { slack: true } }), true);
    assert.equal(R.fileHadSlack({ slackConfig: { webhookUrl: '  ' }, connectedApps: { slack: false } }), false);
    assert.equal(R.fileHadSlack(null), false);
    assert.deepEqual(R.withoutSlack({ slackConfig: { webhookUrl: 'h', alerts: { a: 1 } }, connectedApps: { slack: true, hubspot: true }, x: 1 }),
        { slackConfig: { alerts: { a: 1 } }, connectedApps: { slack: false, hubspot: true }, x: 1 });
    assert.deepEqual(R.withoutSlack({ slackConfig: { webhookUrl: 'h' } }), { slackConfig: {}, connectedApps: { slack: false } });
    assert.deepEqual(R.withoutSlack({ x: 1 }), { x: 1 }, 'no Slack in the file: nothing said, nothing added');
});

// ── dates (revision 5) ────────────────────────────────────────────────────────

test('BS9 a restored date: Postgres\'s own text, or a 1.0 file\'s ISO instant with Z as UTC text; null kept; anything else the column\'s default, counted', () => {
    assert.deepEqual(R.restoredDateOf('2026-12-07 21:45:00'), { text: '2026-12-07 21:45:00' });
    assert.deepEqual(R.restoredDateOf('2026-12-07 21:45:00.123456'), { text: '2026-12-07 21:45:00.123456' });
    assert.deepEqual(R.restoredDateOf('2026-12-07T21:45:00.000Z'), { text: '2026-12-07 21:45:00' });
    assert.deepEqual(R.restoredDateOf('2026-12-07T21:45:00.120Z'), { text: '2026-12-07 21:45:00.12' });
    assert.deepEqual(R.restoredDateOf('2026-12-07T21:45:00Z'), { text: '2026-12-07 21:45:00' });
    assert.deepEqual(R.restoredDateOf(null), { none: true });
    for (const v of ['2026-12-07T21:45:00+02:00', '2026-02-30T10:00:00Z', '2026-02-30 10:00:00', '2026-12-07', 'yesterday', '', 1733600000000, {}, [], true, '2026-12-07 24:00:00', undefined]) {
        assert.deepEqual(R.restoredDateOf(v), { fellBack: true }, JSON.stringify(v));
    }
    assert.equal(R.instantOfText('2026-12-07 21:45:00'), '2026-12-07T21:45:00Z');
    assert.equal(R.instantOfText('2026-12-07 21:45:00.123456'), '2026-12-07T21:45:00.123Z');
    assert.equal(R.instantOfText('2026-12-07 21:45:00.5'), '2026-12-07T21:45:00.500Z');
    assert.equal(R.instantOfText('2026-12-07T21:45:00Z'), null, 'only the database\'s own print');
    assert.equal(R.instantOfText(null), null);
});

// ── erased people (Jeff: "Skip and count") ────────────────────────────────────

test('BS10 an erased person: a COMPLETED erasure request\'s address, any case; a contact by either address, a lead, a customer by its contact address, a member', () => {
    const erased = R.erasedEmailsOf([
        { type: 'erasure', status: 'completed', subject: '  Gone@Example.com ' },
        { type: 'erasure', status: 'in-progress', subject: 'pending@example.com' },
        { type: 'access', status: 'completed', subject: 'access@example.com' },
        { type: 'erasure', status: 'completed', subject: 'Jane Doe' },
        null,
    ]);
    assert.deepEqual([...erased], ['gone@example.com']);
    // Since §0.341 by isErased (erasedPlan's person rule): a row by any of its entity's address columns, read whole.
    const isOut = (key, rows) => rows.filter((r) => R.isErased(key, r, erased)).map((r) => r.id);
    assert.deepEqual(isOut('contacts', [{ id: 1, email: 'GONE@example.com' }, { id: 2, personalEmail: 'gone@example.com' }, { id: 3, email: 'kept@example.com' }, { id: 4, email: 'notgone@example.com' }]), [1, 2]);
    assert.deepEqual(isOut('leads', [{ id: 1, email: 'gone@example.com' }]), [1]);
    assert.deepEqual(isOut('customers', [{ id: 1, contactEmail: 'gone@example.com' }, { id: 2, email: 'gone@example.com' }]), [1], 'a customer by its contact address');
    assert.deepEqual(isOut('technicians', [{ id: 1, email: 'gone@example.com' }]), [1], 'a technician by its address');
    assert.deepEqual(isOut('users', [{ id: 1, email: 'x@y.co', profile: { personalEmail: 'gone@example.com' } }, { id: 2, email: 'x@y.co', profile: '{"personalEmail":"Gone@example.com"}' }]), [1, 2], 'a member by its personal email, its profile an object or JSON text');
    assert.deepEqual(isOut('accounts', [{ id: 1, email: 'gone@example.com' }]), [], 'an account is no person');
    // A person column read by the erasure rule's field reader, as a logged email's are (review §0.341 #1): a display name
    // around it, a list of two — each whole token, never a substring.
    assert.deepEqual(isOut('contacts', [{ id: 1, email: 'Jane Doe <gone@example.com>' }, { id: 2, email: 'notgone@example.com, kept@example.com' }]), [1], 'a contact whose address sits after a display name');
    assert.deepEqual(isOut('customers', [{ id: 1, contactEmail: 'gone@example.com, billing@example.com' }, { id: 2, contactEmail: 'billing@example.com; ap@example.com' }]), [1], 'a customer whose contact addresses are a list naming it — out whole');
    assert.deepEqual([...R.activeAddressesOf([{ active: true, email: 'Ann <a@b.co>' }])], ['a@b.co'], 'an active member\'s address read the same way');
    assert.deepEqual([{ id: 1, email: 'gone@example.com' }].filter((r) => R.isErased('contacts', r, new Set())).map((r) => r.id), [], 'none erased');
    assert.match(R.erasedWords(2), /^2 people were left out/);
    assert.match(R.erasedWords(1), /^1 person was left out/);
});

// ── §0.341: the erased skip, wider (Jeff, 8 Dec: "skipping a wider set of erased people (I will take your
// recomendation)", "Leave them out") ──────────────────────────────────────────────────────────────────────────────────
const EA = await import(new URL('src/utils/emailAddresses.js', ROOT).href);

test('BS38 the erasure reader (§0.341 C1): a Subject is one address — the whole of it, or the inside of <…> after a display name alone; lowercased; mailto: off in any case; never emailAddressesIn (it cuts o\'brien@, drops josé@ and jane@intranet)', async () => {
    for (const [s, want] of [
        ['jane@example.com', 'jane@example.com'], ['  Jane@Example.COM ', 'jane@example.com'], ["o'brien@x.com", "o'brien@x.com"],
        ['josé@x.com', 'josé@x.com'], ['jane@intranet', 'jane@intranet'], ['Jane <A@B.co>', 'a@b.co'], ['"Doe, Jane" <a@b.co>', 'a@b.co'],
        ['<a@b.co>', 'a@b.co'], ['mailto:a@b.co', 'a@b.co'], ['MAILTO:a@b.co', 'a@b.co'], ['Jane <mailto:a@b.co>', 'a@b.co'],
        ['a@b.co.', null], ['a@b.co, c@d.co', null], ['a@b.co, Jane <c@d.co>', null], ['a@b.co <c@d.co>', null], ['Ja"ne <a@b.co>', null],
        ['Jane Doe', null], ['', null], [null, null], [42, null], ['email:a@b.co', null], ['a@@b.co', null], ['a b@c.co', null],
    ]) assert.equal(EA.subjectAddress(s), want, JSON.stringify(s));
    const set = (v) => [...EA.fieldAddresses(v)].sort();
    assert.deepEqual(set('Carl <Carl@Client.test>, "Dora" <dora@other.test>; mailto:Eve@x.co'), ['carl@client.test', 'dora@other.test', 'eve@x.co']);
    assert.deepEqual(set(['a@b.co', { address: 'C@d.co' }, 5, null]), ['a@b.co', 'c@d.co'], 'a list, an entry an object read by its text fields');
    assert.deepEqual(set('["a@b.co","c@d.co"]'), ['a@b.co', 'c@d.co'], 'a list as JSON text');
    assert.deepEqual(set('billing GONE@example.com'), ['gone@example.com']);
    assert.deepEqual(set('no address here'), []);
    assert.deepEqual(set(null), []);
    // The inbound reader lives here now (one copy): it cuts o'brien@ — read by the plan's cut-form rule alone.
    assert.deepEqual(EA.emailAddressesIn("O'Brien@X.com"), ['brien@x.com']);
    const IN = await import(new URL('netlify/functions/_inboundText.mjs', ROOT).href);
    assert.equal(IN.emailAddressesIn, EA.emailAddressesIn, 'inbound re-exports the one reader');
    // A completed erasure is read by the reader; one it cannot read is counted, never matched.
    const rows = [
        { type: 'erasure', status: 'completed', subject: '  Gone@Example.com ' },
        { type: 'erasure', status: 'completed', subject: 'Gail <Gail@Example.com>' },
        { type: 'erasure', status: 'in-progress', subject: 'pending@example.com' },
        { type: 'access', status: 'completed', subject: 'access@example.com' },
        { type: 'erasure', status: 'completed', subject: 'Jane Doe' },
        { type: 'erasure', status: 'completed', subject: 'a@b.co, c@d.co' },
        null,
    ];
    assert.deepEqual([...R.erasedEmailsOf(rows)].sort(), ['gail@example.com', 'gone@example.com']);
    assert.equal(R.erasedUnreadOf(rows), 2);
    assert.equal(R.erasedUnreadWords(2), '2 completed erasure requests name no single email address — they leave no one out. An erasure\'s Subject is one address, like jane@example.com.');
    assert.equal(R.erasedUnreadWords(1), '1 completed erasure request names no single email address — it leaves no one out. An erasure\'s Subject is one address, like jane@example.com.');
});

const ERASED = new Set(['gone@example.com']);
const planFile = () => ({
    contacts: [{ id: 'c_gone', firstName: 'Gail', lastName: 'Gone', email: 'GONE@example.com' }, { id: 'c_kept', firstName: 'Kim', lastName: 'Kept', email: 'kim@example.com' },
        { id: 'c_pers', firstName: 'Pat', lastName: 'Pers', personalEmail: 'gone@example.com' }],
    leads: [{ id: 'l_gone', firstName: 'Lee', lastName: 'Gone', email: 'gone@example.com' }, { id: 'l_kept', firstName: 'Lou', lastName: 'Kept', email: 'lou@example.com' }],
    users: [{ id: 'u_gone', name: 'Uma Gone', email: 'gone@example.com', active: false },
        { id: 'u_pers', name: 'Pia', email: 'pia@example.com', profile: JSON.stringify({ personalEmail: 'Gone@example.com' }), active: false },
        { id: 'u_kept', name: 'Kai', email: 'kai@example.com', active: true }],
    activities: [
        { id: 'a_from', emailFrom: 'Gone@Example.com', contactId: 'c_kept', contactIds: ['c_kept'] },
        { id: 'a_to', emailTo: ['x@y.co', 'gone@example.com'] },
        { id: 'a_author', author: 'gone@example.com' },
        { id: 'a_only', contactId: 'c_gone', contactIds: ['c_gone'] },
        { id: 'a_lead', leadId: 'l_gone' },
        { id: 'a_both', contactId: 'c_gone', contactIds: ['c_gone', 'c_kept'] },
        { id: 'a_plain', subject: 'Call gone@example.com', notes: 'gone@example.com' },
    ],
    tasks: [{ id: 't_only', contactId: 'c_gone', contacts: [{ id: 'c_gone', name: 'Gail Gone' }] },
        { id: 't_both', contactId: 'c_gone', contacts: [{ id: 'c_gone', name: 'Gail Gone' }, { id: 'c_kept', name: 'Kim Kept' }] },
        { id: 't_noid', contacts: [{ name: 'Gail Gone' }] }],
    opportunities: [{ id: 'o1', contactIds: ['c_gone', 'c_kept'], contacts: 'Gail Gone (CEO), Kim Kept' }],
    quotes: [{ id: 'q1', billingContact: 'Gail Gone' }, { id: 'q2', billingContact: 'billing GONE@example.com' }, { id: 'q3', billingContact: 'Kim Kept' }, { id: 'q4', billingContact: 'Uma Gone' }],
    accounts: [{ id: 'acc1', name: 'Gone Co', email: 'gone@example.com' }],
    dispatch: {
        technicians: [{ id: 'tech_gone', email: 'gone@example.com' }, { id: 'tech_kept', email: 't@example.com' }],
        customers: [{ id: 'cu_gone', contactEmail: 'gone@example.com' }, { id: 'cu_kept', contactEmail: 'k@example.com' }],
        serviceLocations: [{ id: 'sl_gone', customerId: 'cu_gone' }, { id: 'sl_kept', customerId: 'cu_kept', onSiteContact: 'gone@example.com' }],
        jobs: [{ id: 'j_gone', customerId: 'cu_gone' },
            { id: 'j_kept', customerId: 'cu_kept', customerNotifications: [{ type: 'scheduled', channel: 'email', to: 'gone@example.com', ok: true }, { type: 'scheduled', channel: 'sms', to: '+15550100', ok: true }] },
            { id: 'j_text', customerId: 'cu_kept', customerNotifications: JSON.stringify([{ channel: 'email', to: 'GONE@example.com' }]) }],
        jobLineItems: [{ id: 'li_gone', jobId: 'j_gone' }, { id: 'li_kept', jobId: 'j_kept' }],
        jobStatusHistory: [{ id: 'h_gone', jobId: 'j_gone' }],
    },
});
const idsOf = (rows) => (rows || []).map((r) => r.id);

test('BS39 erasedPlan (§0.341 C2): the person out whole — contact, lead, member, technician, Dispatch customer, by every address column; what hangs on a customer by its id; an interaction that is theirs alone; a link or address naming them cleared on a record that stays; free text, phones, member names untouched — counted', () => {
    const file = planFile();
    const before = JSON.stringify(file);
    const { entities: e, counts } = R.erasedPlan(file, ERASED);
    assert.equal(JSON.stringify(file), before, 'the file handed in is not changed');
    // (1) the person
    assert.deepEqual(idsOf(e.contacts), ['c_kept'], 'a contact by its email or personal email');
    assert.deepEqual(idsOf(e.leads), ['l_kept']);
    assert.deepEqual(idsOf(e.users), ['u_kept'], 'a member by email or profile.personalEmail (JSON text)');
    assert.deepEqual(idsOf(e.dispatch.technicians), ['tech_kept']);
    assert.deepEqual(idsOf(e.dispatch.customers), ['cu_kept']);
    assert.deepEqual(idsOf(e.accounts), ['acc1'], 'an account is no person');
    // (2) by the id it hangs on
    assert.deepEqual(idsOf(e.dispatch.serviceLocations), ['sl_kept']);
    assert.deepEqual(idsOf(e.dispatch.jobs), ['j_kept', 'j_text']);
    assert.deepEqual(idsOf(e.dispatch.jobLineItems), ['li_kept']);
    assert.deepEqual(idsOf(e.dispatch.jobStatusHistory), []);
    // (3) interactions theirs alone
    assert.deepEqual(idsOf(e.activities), ['a_both', 'a_plain'], 'from, to, author, only the contact, only the lead: out');
    assert.deepEqual(idsOf(e.tasks), ['t_both', 't_noid']);
    // (4) cleared on records that stay
    const act = e.activities.find((a) => a.id === 'a_both');
    assert.deepEqual([act.contactId, act.contactIds], [null, ['c_kept']], 'C-8: the contactId with its contactIds entry');
    const t = e.tasks.find((x) => x.id === 't_both');
    assert.deepEqual([t.contactId, t.contacts], [null, [{ id: 'c_kept', name: 'Kim Kept' }]]);
    assert.deepEqual(e.opportunities[0], { id: 'o1', contactIds: ['c_kept'], contacts: 'Kim Kept' }, 'the deal\'s id entry and its name in the text');
    assert.deepEqual(e.quotes.map((q) => q.billingContact), [null, null, 'Kim Kept', 'Uma Gone'], 'a billing contact by an erased address or an erased contact\'s full name — never a member\'s');
    assert.deepEqual(e.dispatch.jobs.find((j) => j.id === 'j_kept').customerNotifications.map((n) => n.to), [null, '+15550100'], 'an email entry\'s address cleared, an SMS phone kept');
    const jt = e.dispatch.jobs.find((j) => j.id === 'j_text').customerNotifications;
    assert.equal(typeof jt, 'string', 'a trail stored as text written back as text');
    assert.equal(JSON.parse(jt)[0].to, null);
    // (5) untouched
    assert.deepEqual(e.activities.find((a) => a.id === 'a_plain'), file.activities.find((a) => a.id === 'a_plain'));
    assert.deepEqual(e.tasks.find((x) => x.id === 't_noid'), file.tasks.find((x) => x.id === 't_noid'), 'a chip with no id');
    assert.equal(e.dispatch.serviceLocations[0].onSiteContact, 'gone@example.com', 'a location\'s on-site contact is free text');
    assert.deepEqual(counts, { people: 7, records: 10, fields: 10, unread: 0, activeKept: 0 });
    // Each row it left out or changed, by its entity and id — what the restore counts once it knows what landed (review
    // §0.341 #2): a change's fields by row.
    assert.deepEqual(R.erasedPlan(planFile(), ERASED).touched, {
        people: { contacts: ['c_gone', 'c_pers'], leads: ['l_gone'], users: ['u_gone', 'u_pers'], technicians: ['tech_gone'], customers: ['cu_gone'] },
        records: { serviceLocations: ['sl_gone'], jobs: ['j_gone'], jobLineItems: ['li_gone'], jobStatusHistory: ['h_gone'], activities: ['a_from', 'a_to', 'a_author', 'a_only', 'a_lead'], tasks: ['t_only'] },
        fields: { activities: [['a_both', 2]], tasks: [['t_both', 2]], opportunities: [['o1', 2]], quotes: [['q1', 1], ['q2', 1]], jobs: [['j_kept', 1], ['j_text', 1]] },
        unread: {},
    });
    // Nothing erased: the file as it is, nothing counted.
    const none = R.erasedPlan(planFile(), new Set());
    assert.deepEqual(none.entities, planFile());
    assert.deepEqual(none.counts, { people: 0, records: 0, fields: 0, unread: 0, activeKept: 0 });
    assert.deepEqual(none.touched, { people: {}, records: {}, fields: {}, unread: {} });
    // A kept activity naming a left-out lead and a kept contact (the §0.341 grading's survivor): the lead's id cleared,
    // the contact's kept, one field counted on that row — the record stays, never left out for the lead.
    const lk = R.erasedPlan({ contacts: planFile().contacts, leads: planFile().leads, activities: [{ id: 'a_lk', leadId: 'l_gone', contactId: 'c_kept' }] }, ERASED);
    assert.deepEqual(lk.entities.activities, [{ id: 'a_lk', leadId: null, contactId: 'c_kept' }]);
    assert.deepEqual(lk.touched.fields, { activities: [['a_lk', 1]] });
    assert.equal(lk.counts.fields, 1);
    // A record kept by its own kept link while every other link names the left-out person: an activity on a kept
    // contact whose list names only the left-out one, an activity on a kept lead and the left-out contact, a task on a
    // kept contact whose only chip is the left-out one — each stays, the left-out link cleared, never left out whole.
    const own = R.erasedPlan({
        contacts: planFile().contacts, leads: planFile().leads,
        activities: [{ id: 'a_ck', contactId: 'c_kept', contactIds: ['c_gone'] }, { id: 'a_lkept', leadId: 'l_kept', contactId: 'c_gone' }],
        tasks: [{ id: 't_ck', contactId: 'c_kept', contacts: [{ id: 'c_gone', name: 'Gail Gone' }] }],
    }, ERASED);
    assert.deepEqual(own.entities.activities, [{ id: 'a_ck', contactId: 'c_kept', contactIds: [] }, { id: 'a_lkept', leadId: 'l_kept', contactId: null }]);
    assert.deepEqual(own.entities.tasks, [{ id: 't_ck', contactId: 'c_kept', contacts: [] }]);
    assert.deepEqual(own.touched.records, {}, 'none left out');
    assert.deepEqual(own.touched.fields, { activities: [['a_ck', 1], ['a_lkept', 1]], tasks: [['t_ck', 1]] });
});

test('BS54 erasedLanded (review §0.341 #2): a restore counts what it did — a person or record left out only where this org does not hold it, a link cleared only on a row the insert wrote; a row this org already holds is counted as still here, said in words', () => {
    const touched = R.erasedPlan(planFile(), ERASED).touched;
    // Nothing held, everything written: the plan's own counts.
    const allLanded = { activities: new Set(['a_both']), tasks: new Set(['t_both']), opportunities: new Set(['o1']), quotes: new Set(['q1', 'q2']), jobs: new Set(['j_kept', 'j_text']) };
    assert.deepEqual(R.erasedLanded(touched, { held: {}, landed: allLanded }), { people: 7, records: 10, fields: 10, stayed: 0, unread: 0 });
    // Held here: the contact, an activity left out, a deal changed (so not written) — each still here, none counted done.
    const held = { contacts: new Set(['c_gone']), activities: new Set(['a_lead']), opportunities: new Set(['o1']) };
    const landed = { ...allLanded, opportunities: new Set() };
    assert.deepEqual(R.erasedLanded(touched, { held, landed }), { people: 6, records: 9, fields: 8, stayed: 3, unread: 0 });
    // A changed row neither written nor held (refused, not reached): nothing counted either way.
    assert.deepEqual(R.erasedLanded(touched, { held: {}, landed: {} }), { people: 7, records: 10, fields: 0, stayed: 0, unread: 0 });
    // An id read as text: held and landed by the id's string.
    assert.deepEqual(R.erasedLanded({ people: { contacts: [7] }, records: {}, fields: { quotes: [[8, 1]] } }, { held: { contacts: new Set(['7']) }, landed: { quotes: new Set(['8']) } }), { people: 0, records: 0, fields: 1, stayed: 1, unread: 0 });
    // A row with no id is never held, and never known written.
    assert.deepEqual(R.erasedLanded({ people: {}, records: { activities: [null] }, fields: { quotes: [[null, 1]] } }, { held: {}, landed: {} }), { people: 0, records: 1, fields: 0, stayed: 0, unread: 0 });
    assert.deepEqual(R.erasedLanded(null), { people: 0, records: 0, fields: 0, stayed: 0, unread: 0 });
    // A logged email kept for its cut address (the second review's #2): counted where it landed or is already here —
    // never one the insert refused or did not reach.
    assert.deepEqual(R.erasedLanded({ people: {}, records: {}, fields: {}, unread: { activities: ['a1', 'a2', 'a3', null] } }, { held: { activities: new Set(['a2']) }, landed: { activities: new Set(['a1']) } }),
        { people: 0, records: 0, fields: 0, stayed: 0, unread: 2 });
    // The words claim only what is known (the second review's #3): the id is here; its content was not read.
    assert.equal(R.erasedStayedWords(1), "1 record in this backup that named an erased person is already here by its id — a restore only adds what is missing, so it was left as it is; if it still names them, delete it yourself.");
    assert.equal(R.erasedStayedWords(3), "3 records in this backup that named an erased person are already here by their ids — a restore only adds what is missing, so they were left as they are; if they still name them, delete them yourself.");
    assert.deepEqual(R.erasedPlanNotes({ stayed: 2 }), [R.erasedStayedWords(2)]);
});

test('BS40 erasedPlan held (§0.341 C3): a left-out record whose id this org still holds takes nothing with it — its interactions, links and Dispatch rows stay; an active member\'s address is never left out (C6-5)', () => {
    const { entities: e, counts } = R.erasedPlan(planFile(), ERASED, { held: { contacts: new Set(['c_gone']), customers: new Set(['cu_gone']) } });
    assert.deepEqual(idsOf(e.contacts), ['c_kept'], 'the person row itself is still left out');
    assert.deepEqual(idsOf(e.activities), ['a_only', 'a_both', 'a_plain'], 'the held contact\'s own activity stays; the lead (not held) still takes its own');
    assert.deepEqual(e.activities.find((a) => a.id === 'a_both').contactIds, ['c_gone', 'c_kept'], 'nothing cleared for a held contact');
    assert.deepEqual(idsOf(e.tasks), ['t_only', 't_both', 't_noid']);
    assert.deepEqual(e.opportunities[0].contacts, 'Gail Gone (CEO), Kim Kept');
    assert.equal(e.quotes[0].billingContact, 'Gail Gone', 'a held contact\'s name stays');
    assert.equal(e.quotes[1].billingContact, null, 'an erased address is cleared whoever holds what');
    assert.deepEqual(idsOf(e.dispatch.serviceLocations), ['sl_gone', 'sl_kept']);
    assert.deepEqual(idsOf(e.dispatch.jobs), ['j_gone', 'j_kept', 'j_text']);
    assert.deepEqual(idsOf(e.dispatch.jobLineItems), ['li_gone', 'li_kept']);
    assert.equal(counts.people, 7);

    // C6-5: an address an active member holds is taken out of the erased set first — counted, nothing left out for it.
    assert.deepEqual([...R.activeAddressesOf([{ active: true, email: 'A@b.co', profile: { personalEmail: 'P@q.co' } }, { active: true, email: 'c@d.co', profile: '{"personalEmail":"e@f.co"}' }, { active: false, email: 'x@y.co' }])].sort(),
        ['a@b.co', 'c@d.co', 'e@f.co', 'p@q.co']);
    const act = R.erasedPlan(planFile(), ERASED, { active: new Set(['gone@example.com']) });
    assert.deepEqual(act.entities, planFile());
    assert.deepEqual(act.counts, { people: 0, records: 0, fields: 0, unread: 0, activeKept: 1 });
});

test('BS41 erasedPlan\'s cut form (§0.341 C2-1): an address inbound stored cut (o\'brien@ as brien@) is matched on To and Cc alone, exactly, and only when no kept person holds the cut address — else the email stays, counted unread; never on From or author', () => {
    const erased = new Set(["o'brien@x.com"]);
    const file = (extra = {}) => ({
        contacts: [{ id: 'c_ob', email: "o'brien@x.com" }, ...(extra.contacts || [])],
        activities: [{ id: 'a_to', emailTo: ['brien@x.com'] }, { id: 'a_cc', emailCc: ['z@z.co', 'brien@x.com'] }, { id: 'a_from', emailFrom: 'brien@x.com' }, { id: 'a_part', emailTo: ['obrien@x.com'] }],
    });
    let p = R.erasedPlan(file(), erased);
    assert.deepEqual(idsOf(p.entities.activities), ['a_from', 'a_part'], 'the cut form on To and Cc; never From; never a near match');
    assert.equal(p.counts.unread, 0);
    // Each left out by its cut address recorded by id, for the restore to count only what it did (review §0.341 #2).
    assert.deepEqual(p.touched.records, { activities: ['a_to', 'a_cc'] }, 'REGRESSION: an email left out for its cut address not recorded by id');
    p = R.erasedPlan(file({ contacts: [{ id: 'c_brien', email: 'brien@x.com' }] }), erased);
    assert.deepEqual(idsOf(p.entities.activities), ['a_to', 'a_cc', 'a_from', 'a_part'], 'a kept person holds the cut address: the emails stay');
    assert.equal(p.counts.unread, 2, 'and are counted unread');
    assert.deepEqual(p.touched.unread, { activities: ['a_to', 'a_cc'] }, 'by id, for the restore to count what it wrote');
    assert.match(R.erasedPlanNotes(p.counts).join(' '), /2 logged emails name an address that was cut short when received/);
    // Left out for its contact, it is not also said kept (the second review's #1).
    p = R.erasedPlan({ contacts: [{ id: 'c_ob', email: "o'brien@x.com" }, { id: 'c_brien', email: 'brien@x.com' }], activities: [{ id: 'a_only', emailTo: ['brien@x.com'], contactId: 'c_ob' }] }, erased);
    assert.deepEqual([idsOf(p.entities.activities), p.counts.records, p.counts.unread, p.touched.unread], [[], 1, 0, {}]);
    // Kept, its link to the left-out contact cleared: counted unread once.
    p = R.erasedPlan({ contacts: [{ id: 'c_ob', email: "o'brien@x.com" }, { id: 'c_brien', email: 'brien@x.com' }], activities: [{ id: 'a_two', emailTo: ['brien@x.com'], contactId: 'c_ob', contactIds: ['c_ob', 'c_brien'] }] }, erased);
    assert.deepEqual([idsOf(p.entities.activities), p.counts.unread, p.touched.unread], [['a_two'], 1, { activities: ['a_two'] }]);
});

test('BS42 erasedPlanNotes (§0.341 C7): what the plan left out, cleared and kept, in words — none when nothing', () => {
    assert.deepEqual(R.erasedPlanNotes({ people: 0, records: 0, fields: 0, unread: 0, activeKept: 0 }), []);
    assert.deepEqual(R.erasedPlanNotes({ people: 7, records: 10, fields: 1, unread: 1, activeKept: 1 }), [
        R.erasedWords(7),
        '10 records that named them were left out with them — logged emails and activities, tasks, a Dispatch customer\'s locations, jobs and plan visits, and a technician\'s time off.',
        '1 link or address naming them was cleared on a record that stays.',
        '1 logged email names an address that was cut short when received, and that a kept record also holds — it was kept.',
        '1 erased address belongs to an active member here — not left out.',
    ]);
});

// ── members (revision 1) ──────────────────────────────────────────────────────

test('BS11 a member a restore brings back: restorableMembers first; a login a member here holds is already here; an erased one left out; the rest inactive, no login, Deactivated, the team re-paired', () => {
    const roster = [{ id: 'usr_here', name: 'Here Now', email: 'here@x.test', clerkUserId: 'user_here' }];
    const rows = [
        { id: 'usr_dup', name: 'Dup', email: 'dup@x.test', clerkUserId: 'user_here' },                        // a member here holds the login
        { id: 'usr_here', name: 'Here Now', email: 'here@x.test', clerkUserId: 'user_here' },                  // the member here
        { id: 'usr_gone', name: 'Gone', email: 'Gone@x.test', clerkUserId: 'user_gone' },                     // erased
        { id: 'usr_back', name: 'Here Now', email: 'back@x.test', clerkUserId: 'user_back', active: true, team: 'Old', profile: { userType: 'Manager', teamId: 't1', status: 'Active' } },
        { id: 'usr_plain', name: 'Plain', email: 'plain@x.test', clerkUserId: null, profile: null },
    ];
    const out = R.membersLanding(roster, rows, { erased: new Set(['gone@x.test']), teamNames: new Map([['t1', 'East']]) });
    assert.equal(out.heldByLogin, 2, 'a row whose login a member here holds — the member here included — never lands with its login cleared');
    assert.equal(out.erased, 1);
    assert.deepEqual(out.rows.map((r) => r.id), ['usr_back', 'usr_plain']);
    const back = out.rows[0];
    assert.equal(back.name, 'Here Now (2)', 'a taken name numbered (restorableMembers)');
    assert.deepEqual(out.renamed, [{ id: 'usr_back', from: 'Here Now', to: 'Here Now (2)' }]);
    assert.equal(back.clerkUserId, null);
    assert.equal(back.active, false);
    assert.deepEqual(back.profile, { userType: 'Manager', teamId: 't1', status: 'Deactivated' }, 'userType kept');
    assert.equal(back.team, 'East', 'the team named as the org\'s list names its id now');
    assert.deepEqual(out.rows[1].profile, { status: 'Deactivated' });
    assert.equal(rows[3].clerkUserId, 'user_back', 'the file\'s rows are never changed');
    const noList = R.membersLanding([], [{ id: 'u1', name: 'A', email: 'a@x.test', team: 'Old', profile: { teamId: 'tX' } }]);
    assert.equal(noList.rows[0].team, 'Old', 'no list read: the name as filed');
    const gone = R.membersLanding([], [{ id: 'u1', name: 'A', email: 'a@x.test', team: 'Old', profile: { teamId: 'tX' } }], { teamNames: new Map() });
    assert.equal(gone.rows[0].team, 'Old', 'a team the list no longer holds keeps its name; the link clean-up clears the id');
    assert.match(R.membersOffWords([{ name: 'A' }, { name: 'B', role: 'User' }]), /^2 members were restored inactive, with no sign-in .*"A", "B"\.$/);
    // A profile the file gives as JSON text is read back to its object and lands Deactivated — a string has no status,
    // and users.mjs's first sign-in would link the row and switch it on. Text that is no object: the status alone.
    const text = R.membersLanding([], [
        { id: 'u2', name: 'T', email: 't@x.test', profile: JSON.stringify({ teamId: 't1', pinnedReports: ['r1'], status: 'Active' }) },
        { id: 'u3', name: 'U', email: 'u@x.test', profile: 'not json' },
        { id: 'u4', name: 'V', email: 'v@x.test', profile: '[1]' },
    ]);
    assert.deepEqual(text.rows.map((r) => r.profile), [{ teamId: 't1', pinnedReports: ['r1'], status: 'Deactivated' }, { status: 'Deactivated' }, { status: 'Deactivated' }],
        "REGRESSION: a member whose profile is text lands with no 'Deactivated' — a first sign-in by its address turns it on");
});

test('BS12 what the org no longer has, in words (an owner is cleared since §0.435: tests/restore-merged.test.mjs)', () => {
    assert.match(R.ownersOffWords(1), /^1 restored record named an owner who is not a member of this organization — it has no owner now\. Give it one\.$/);
    assert.match(R.ownersOffWords(2), /each has no owner now\. Give each one\.$/);
    assert.match(R.stagesOffWords(1), /^1 restored deal is in a stage/);
    assert.match(R.pipelinesOffWords(3), /^3 restored deals name a pipeline/);
    assert.match(R.datesFellBackWords(2), /^2 dates in the file could not be read/);
});

// ── the scheduled job's statements, read as SQL (state §0.340; the row matrix stops at its off switch) ─────────────────

const { orgGaps } = await import(new URL('tests/gates/sqlOrg.mjs', ROOT).href);
const schemaAll = await import(new URL('db/schema.ts', ROOT).href);
const NAME = Symbol.for('drizzle:Name'), COLS = Symbol.for('drizzle:Columns');
const TENANTS = new Set(Object.values(schemaAll).filter((t) => t && t[NAME] && Object.values(t[COLS]).some((c) => c.name === 'org_id')).map((t) => t[NAME]));
const B = await import(new URL('netlify/functions/backup-runs.mjs', ROOT).href);

test("BS13 THE GUARD: one org's scheduled pass — schedule, stale sweep, due check, claim, snapshot, audit, retention — every statement held to that org, read as drizzle's SQL; every row it stores that org's", async () => {
    const st = fakeStore();
    useStore(st);
    const OLD = 'bk_00000000000000000000000a', NEWEST = 'bk_00000000000000000000000b';
    const keyFor = (id) => `backups/org_a/${id}.json`;
    st.objects.set(keyFor(OLD), '{}');
    G.ops = [];
    G.sql = true;
    let sweptOnce = false, staleRead = false;
    G.rows = (op) => {
        if (op.table === 'backup_schedule') return [{ id: 'sched_org_a', orgId: 'org_a', frequency: 'Daily', timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '', weekday: null }];
        if (op.table !== 'backups') return [];
        if (op.kind === 'select' && Object.keys(op.fields || {}).includes('attempts') && !staleRead) { staleRead = true; return [{ id: 'bk_00000000000000000000000c', type: 'manual', attempts: null, createdAt: '2026-12-08 02:00:00' }]; }   // the sweep's read: one stale row, said
        if (op.kind === 'update' && !sweptOnce) { sweptOnce = true; return [{ id: 'bk_00000000000000000000000c' }]; }   // set failed in the batch with its audit row (review4 #2)
        if (op.kind === 'update') return [{ id: 'x', type: 'scheduled', status: 'ready', recordCount: 0, sizeBytes: 2, durationMs: 1, objectKey: 'k', createdAt: '2026-12-08 04:00:00' }];
        if (op.kind === 'insert') return [{ id: 'x', attempts: 1 }];
        if (op.kind === 'delete') return [{ id: OLD }];
        return [{ id: NEWEST, objectKey: keyFor(NEWEST), createdAt: '2026-12-06 03:00:00' }, { id: OLD, objectKey: keyFor(OLD), createdAt: '2026-10-01 03:00:00' }];
    };
    const { counts, failure } = await B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: true });
    G.sql = false;
    assert.equal(failure, null);
    assert.deepEqual([counts.swept, counts.due, counts.taken, counts.expired], [1, 1, 1, 1], 'every step reached');
    const read = G.ops.filter((o) => o.sql);
    assert.equal(read.length, 35, `the statements read (${read.length}): the schedule, the sweep's read, its update, its every-set guard and its audit row (one batch; review6 #1), the due read, the claim, the 22 reads and the erasures' (§0.341 C4), the settle, retention's two reads, its delete and its audit row (one batch; review6 #2)`);
    const gaps = [];
    for (const o of read) {
        const q = o.sql();
        for (const g of orgGaps(q.text, q.params, TENANTS, 'org_a')) gaps.push(`${o.kind} ${o.table}: ${g} — ${q.text.slice(0, 160)}`);
        if (o.kind === 'insert' && TENANTS.has(o.table) && [].concat(o.given || []).some((x) => x?.orgId !== 'org_a')) gaps.push(`${o.table} (stored)`);
    }
    assert.deepEqual(gaps, [], "REGRESSION: a statement of the scheduled job not held to the org it is backing up");
    // The claim's update half: only this org's failed row, under its attempts.
    const claim = read.find((o) => o.kind === 'insert' && o.table === 'backups').sql().text;
    assert.ok(claim.includes('on conflict ("id") do update set') && / where "backups"\."status" = 'failed' and "backups"\."org_id" = \$\d+ and coalesce\("backups"\."attempts", 0\) < \$\d+ returning /.test(claim), claim);
    // Retention removed the old file, then its row by id AND org; the newest stored ready snapshot is kept.
    assert.equal(st.objects.has(keyFor(OLD)), false);
    const del = read.find((o) => o.kind === 'delete').sql();
    assert.match(del.text, /^delete from "backups" where \("backups"\."id" in \(\$1\) and "backups"\."org_id" = \$2\)/);
    assert.deepEqual(del.params.slice(0, 2), [OLD, 'org_a']);
});


test("BS14 the job's one read across orgs (orgsToVisit), named: the distinct org ids of the 22 tables, the schedules (with each one's frequency, weekday and time) and the backups, whether each holds data and each org's newest scheduled snapshot's time — ordered in the job, due first (review2 #3, BS24), then the orgs most behind (review #5); no other column of any row", async () => {
    G.ops = [];
    G.sql = true;
    await B.orgsToVisit();
    await B.orgsToVisit(['org_a', 'org_b']);
    G.sql = false;
    const [all, two] = G.ops.filter((o) => o.kind === 'execute').map((o) => o.sql());
    const PRE = 'select org_id, bool_or(data) as data, max(last_at)::text as last_at, min(oldest_at)::text as oldest_at, bool_or(stale) as stale, bool_or(queued) as queued, bool_or(hung) as hung, max(frequency) as frequency, max(weekday) as weekday, max(time_utc) as time_utc, max(retention_days) as retention_days, max(notify) as notify from (';
    const ORDER = 'group by org_id order by org_id';
    assert.ok(all.text.startsWith(PRE) && all.text.endsWith(`) as visited ${ORDER}`), all.text.slice(-120));
    const parts = all.text.slice(PRE.length, -(` as visited ${ORDER}`.length + 1)).split(' union all ');
    assert.equal(parts.length, 25, 'the 22 tables, backup_schedule, backups, audit_log');
    const TIMES = 'null::timestamp as last_at, null::timestamp as oldest_at, false as stale, false as queued, false as hung';
    const NONE = 'null::varchar as frequency, null::integer as weekday, null::varchar as time_utc, null::integer as retention_days, null::varchar as notify';
    const tables = parts.slice(0, 22).map((p) => new RegExp(`^select distinct "([a-z_]+)"\\."org_id" as org_id, true as data, ${`${TIMES}, ${NONE}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} from "([a-z_]+)"$`).exec(p));
    assert.ok(tables.every((m) => m && m[1] === m[2]), 'each part: its own org ids, that it holds data, no time, no schedule — nothing else');
    assert.deepEqual(tables.map((m) => m[1]), S.SNAPSHOT_TABLES.map(({ table }) => table[NAME]));
    assert.equal(parts[22], `select "backup_schedule"."org_id" as org_id, true as data, ${TIMES}, "backup_schedule"."frequency" as frequency, "backup_schedule"."weekday" as weekday, "backup_schedule"."time_utc" as time_utc, "backup_schedule"."retention_days" as retention_days, "backup_schedule"."notify_on_failure" as notify from "backup_schedule"`,
        'the schedule: its org holds data; its frequency, weekday and time — the slot dueSlot reads — its retention and its failure address, and nothing else of the row');
    assert.equal(parts[23], `select "backups"."org_id" as org_id, false as data, max("backups"."created_at") filter (where "backups"."type" in ('scheduled', 'automated') and ("backups"."status" <> 'failed' or coalesce("backups"."attempts", 0) >= ${B.MAX_ATTEMPTS})) as last_at, min("backups"."created_at") filter (where "backups"."status" <> 'running' and "backups"."id" is distinct from "kept"."id") as oldest_at, bool_or("backups"."status" = 'running' and "backups"."created_at" < localtimestamp - interval '15 minutes') as stale, false as queued, bool_or("backups"."type" in ('scheduled', 'automated') and "backups"."status" = 'running' and "backups"."created_at" < localtimestamp - interval '15 minutes') as hung, ${NONE} from "backups" left join (select distinct on ("backups"."org_id") "backups"."org_id" as org_id, "backups"."id" as id from "backups" where "backups"."status" = 'ready' and "backups"."type" <> 'import' and "backups"."object_key" is not null and "backups"."created_at" >= localtimestamp - interval '90 days' order by "backups"."org_id", "backups"."created_at" desc) as "kept" on "kept"."org_id" = "backups"."org_id" group by "backups"."org_id"`,
        'the backups: an org holding only these holds no data of its own; its newest scheduled snapshot that did not fail, or that used its last try (review5 #2) — the time slotIsDue reads, as backUpOrg reads it — orders the visit; its oldest row not running and not the newest stored ready snapshot younger than 90 days (§0.341, the ceiling) — the rows sweepRetention reads, less the one it keeps — puts an org past retention ahead of the rest (review4 #1); a row running past 15 minutes — the stale sweep\'s — puts it first (review5 #1)');
    assert.equal(parts[24], `select distinct "audit_log"."org_id" as org_id, false as data, ${TIMES.replace('false as queued', 'true as queued')}, ${NONE} from "audit_log" where "audit_log"."action" = $1 and "audit_log"."detail" like $2 and not exists (select 1 from "audit_log" as "mailed" where "mailed"."org_id" = "audit_log"."org_id" and "mailed"."action" = $3 and "mailed"."entity_id" = "audit_log"."id")`,
        'the audit log: an org with a failure whose mail is queued and that no mark of its own org names — step 0\'s read, across orgs — and nothing else of any row (review5 #1)');
    assert.deepEqual(all.params, ['backup.failed', '% · failure mail queued', 'backup.failure_mailed']);
    assert.ok(two.text.endsWith(`) as visited where org_id in ($4, $5) ${ORDER}`), two.text.slice(-120));
    assert.deepEqual(two.params, ['backup.failed', '% · failure mail queued', 'backup.failure_mailed', 'org_a', 'org_b']);
    assert.deepEqual(await B.orgsToVisit([]), [], 'no orgs named: none read');
    assert.deepEqual(orgGaps(all.text, all.params, TENANTS, 'org_a').length > 0, true, 'read across every org — the reason it is named here');
});

// ── the restore, run on the gate engine (the review's #17) ─────────────────────────────────────────────────────────────
const backupHandler = await load('backup');
const sentTo = (table) => G.ops.filter((o) => o.kind === 'insert' && o.table === table).flatMap((o) => [].concat(o.given || [])).map((r) => r.id);

test('BS15 a restore leaves out every erased person — a contact, a lead and a Dispatch customer at a completed erasure\'s address — none sent to the database, the three counted; the erasures read are this org\'s completed ones — RUN', async () => {
    let res;
    G.sql = true;
    await ask(async (e, c) => (res = await backupHandler(e, c)), 'backup', { method: 'PATCH', qs: {}, body: { schema: '2.0', takenAt: '2026-12-07T03:00:00.000Z', orgId: 'org_a', entities: {
        contacts: [{ id: 'c_gone', firstName: 'G', email: 'Gone@Example.com' }, { id: 'c_kept', firstName: 'K', email: 'kept@example.com' }],
        leads: [{ id: 'l_gone', name: 'L', email: ' gone@example.com ' }, { id: 'l_kept', name: 'M', email: 'other@example.com' }],
        dispatch: { customers: [{ id: 'cu_gone', name: 'Cu', contactEmail: 'GONE@example.com' }, { id: 'cu_kept', name: 'Ck', contactEmail: 'x@example.com' }] },
    } }, rows: (op) => (op.table === 'dsr_queue' ? [{ subject: 'gone@example.com', type: 'erasure', status: 'completed' }] : []) }, 'Admin');
    G.sql = false;
    assert.equal(res.statusCode, 200, res.body);
    assert.deepEqual(sentTo('contacts'), ['c_kept'], 'REGRESSION: an erased contact sent to the database');
    assert.deepEqual(sentTo('leads'), ['l_kept'], 'REGRESSION: an erased lead sent to the database');
    assert.deepEqual(sentTo('dispatch_customers'), ['cu_kept'], 'REGRESSION: an erased Dispatch customer sent to the database');
    assert.ok(JSON.parse(res.body).notes.includes(R.erasedWords(3)), res.body);
    const dsr = G.ops.find((o) => o.table === 'dsr_queue').sql();
    assert.match(dsr.text, /where \("dsr_queue"\."org_id" = \$1 and "dsr_queue"\."type" = \$2 and "dsr_queue"\."status" = \$3\)$/);
    assert.deepEqual(dsr.params, ['org_a', 'erasure', 'completed']);
    const audit = G.ops.find((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'backup.restored');
    assert.match(audit.given.detail, /3 erased left out/);
});

test('BS43 a restore applies erasedPlan (§0.341 C2-C3): every read it decides on — the erasures, the active members, the records this org still holds, the names and cut addresses of its own people — is this org\'s and made before the import row; a held record takes nothing with it, an active member\'s address leaves no one out, an erasure naming no single address is said; a failed read is a 500 with no import row — RUN', async () => {
    const file = () => ({ schema: '2.0', takenAt: '2026-12-07T03:00:00.000Z', orgId: 'org_a', entities: {
        contacts: [{ id: 'c_gone', firstName: 'Gail', lastName: 'Gone', email: 'gone@example.com' }, { id: 'c_held', firstName: 'Hal', lastName: 'Held', email: 'gone2@example.com' },
            { id: 'c_act', firstName: 'Ava', lastName: 'Act', email: 'active@example.com' }, { id: 'c_kept', firstName: 'Kim', lastName: 'Kept', email: 'kim@example.com' }],
        activities: [{ id: 'a_gone', contactId: 'c_gone', contactIds: ['c_gone'] }, { id: 'a_held', contactId: 'c_held', contactIds: ['c_held'] },
            { id: 'a_cut', emailTo: ['brien@x.com'] }],
        opportunities: [{ id: 'o1', name: 'Deal', contactIds: ['c_gone', 'c_kept'], contacts: 'Gail Gone, Kim Kept' }],
    } });
    // An insert answers the ids it was given (the database's returning), less those this org already holds (`here`).
    const rows = (fail, here = []) => (op) => {
        const { text } = op.sql();
        if (op.kind === 'insert') return [].concat(op.given || []).filter((r) => r && r.id && !here.includes(r.id)).map((r) => ({ id: r.id }));
        if (op.table === 'dsr_queue') return [{ subject: 'gone@example.com', type: 'erasure', status: 'completed' }, { subject: 'gone2@example.com', type: 'erasure', status: 'completed' },
            { subject: 'Active <active@example.com>', type: 'erasure', status: 'completed' }, { subject: "o'brien@x.com", type: 'erasure', status: 'completed' },
            { subject: 'Jane Doe', type: 'erasure', status: 'completed' }];
        if (op.kind !== 'select') return [];
        if (op.table === 'users' && /"users"\."active" = /.test(text)) return [{ email: 'Active@example.com', profile: {}, active: true }];
        if (op.table === 'contacts' && / in \(/.test(text) && /lower\(btrim/.test(text)) return /"email"\)\)/.test(text) ? [{ a: 'brien@x.com' }] : [];
        if (op.table === 'contacts' && /"contacts"\."id" in /.test(text)) { if (fail) throw new Error('the read failed'); return [{ id: 'c_held' }]; }
        if (op.table === 'contacts' && /"first_name"/.test(text)) return [{ firstName: 'Gail', lastName: 'Gone' }];
        // What the plan touched that this org holds (review §0.341 #2): by id, this org's.
        if (/"id" in \(/.test(text)) return here.filter((id) => op.sql().params.includes(id)).map((id) => ({ id }));
        return [];
    };
    let res;
    G.sql = true;
    await ask(async (e, c) => (res = await backupHandler(e, c)), 'backup', { method: 'PATCH', qs: {}, body: file(), rows: rows(false) }, 'Admin');
    G.sql = false;
    assert.equal(res.statusCode, 200, res.body);
    assert.deepEqual(sentTo('contacts'), ['c_act', 'c_kept'], 'the erased contacts left out (the held one is still here); an active member\'s address leaves no one out');
    assert.deepEqual(sentTo('activities'), ['a_held', 'a_cut'], 'the left-out contact\'s own activity with it; the held one\'s stays; a cut To a person here holds stays');
    const deal = G.ops.find((o) => o.kind === 'insert' && o.table === 'opportunities').given[0];
    assert.deepEqual([deal.contactIds, deal.contacts], [['c_kept'], 'Gail Gone, Kim Kept'], 'the id entry cleared; the name kept — a contact here has it');
    const notes = JSON.parse(res.body).notes;
    // c_held is still here: one person left out, one record still here (review §0.341 #2).
    for (const w of [R.erasedWords(1), R.erasedUnreadWords(1), R.erasedStayedWords(1)]) assert.ok(notes.includes(w), `${w} — ${res.body}`);
    assert.ok(notes.some((n) => /^1 erased address belongs to an active member here/.test(n)), res.body);
    assert.ok(notes.some((n) => /^1 logged email names an address that was cut short/.test(n)), res.body);
    // Every read it decides on is this org's, and made before the import row.
    const importAt = G.ops.findIndex((o) => o.kind === 'insert' && o.table === 'backups');
    const reads = G.ops.map((o, i) => [o, i]).filter(([o]) => o.kind === 'select' && ['dsr_queue', 'users', 'contacts', 'leads', 'dispatch_customers', 'dispatch_jobs', 'dispatch_technicians'].includes(o.table) && G.ops.indexOf(o) < importAt);
    assert.ok(reads.length >= 11, `the erasures, the active members, the held contacts, the names, seven cut-address reads: ${reads.length}`);
    for (const [o] of reads) assert.equal(o.sql().params[0], 'org_a', `${o.table}: ${o.sql().text}`);
    const held = reads.map(([o]) => o.sql()).find((q) => /"contacts"\."id" in /.test(q.text));
    assert.match(held.text, /where \("contacts"\."org_id" = \$1 and "contacts"\."id" in \(\$2, \$3\)\)$/);
    assert.deepEqual(held.params, ['org_a', 'c_gone', 'c_held']);
    const audit = G.ops.find((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'backup.restored');
    assert.match(audit.given.detail, /1 erased left out · 1 record naming them left out · 1 link to them cleared · 1 already here by id · 1 erasure request naming no single address/);
    // Every row the plan touched is asked whether this org holds it, before the import row.
    // The activities: the one left out, and the one kept for its cut address (the second review's #2 — counted kept only
    // where written or here).
    for (const [table, ids] of [['activities', ['a_gone', 'a_cut']], ['opportunities', ['o1']]]) {
        const q = G.ops.slice(0, importAt).filter((o) => o.kind === 'select' && o.table === table).map((o) => o.sql());
        assert.equal(q.length, 1, table);
        const marks = ids.map((_, i) => `\\$${i + 2}`).join(', ');
        assert.match(q[0].text, new RegExp(`where \\("${table}"\\."org_id" = \\$1 and "${table}"\\."id" in \\(${marks}\\)\\)$`), q[0].text);
        assert.deepEqual(q[0].params, ['org_a', ...ids]);
    }

    // The org already holds the activity it left out and the deal it changed: the insert skips the deal, so neither is
    // said done — each said still here.
    G.sql = true;
    await ask(async (e, c) => (res = await backupHandler(e, c)), 'backup', { method: 'PATCH', qs: {}, body: file(), rows: rows(false, ['a_gone', 'o1']) }, 'Admin');
    G.sql = false;
    assert.equal(res.statusCode, 200, res.body);
    const notes2 = JSON.parse(res.body).notes;
    assert.ok(notes2.includes(R.erasedStayedWords(3)), res.body);
    assert.ok(!notes2.some((n) => /that named them|cleared on a record/.test(n)), `REGRESSION: said done where nothing was written — ${res.body}`);
    const audit2 = G.ops.find((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'backup.restored');
    assert.match(audit2.given.detail, /1 erased left out · 3 already here by id/);
    assert.ok(!/naming them left out|to them cleared/.test(audit2.given.detail), audit2.given.detail);

    // A held read that fails: a 503, nothing written — not even the import row.
    G.sql = true;
    const failed = await ask(async (e, c) => (res = await backupHandler(e, c)), 'backup', { method: 'PATCH', qs: {}, body: file(), rows: rows(true) }, 'Admin');
    G.sql = false;
    assert.deepEqual([failed.status, failed.code], [503, 'notStarted'], res.body);
    assert.equal(G.ops.filter((o) => ['insert', 'update', 'delete', 'batch', 'execute'].includes(o.kind)).length, 0, 'REGRESSION: a restore wrote with a held read that failed');
});

test('BS44 a file from another workspace is refused (§0.341 C5; Jeff: "Refuse it"): a body naming another org, none, or no object is a 400 in words before anything is read or written — no erasure read, no import row; a stored snapshot whose file names another org is a 409 noFile, nothing written; this org\'s file restores — RUN', async () => {
    const other = 'This file is from another workspace — a restore takes only this workspace\'s own backups.';
    const none = 'This file is not a backup this app made — every backup names its workspace.';
    for (const [body, words, code] of [
        [{ schema: '2.0', orgId: 'org_b', entities: { products: [{ id: 'p9', name: 'W' }] } }, other, 'otherWorkspace'],
        [{ schema: '1.0', orgId: 'ORG_A', entities: {} }, other, 'otherWorkspace'],
        [{ schema: '2.0', entities: { products: [{ id: 'p9', name: 'W' }] } }, none, 'notABackup'],
        [{ schema: '2.0', orgId: 7, entities: {} }, none, 'notABackup'],
        ['null', none, 'notABackup'], ['[]', none, 'notABackup'], ['"x"', none, 'notABackup'], ['{}', none, 'notABackup'],
    ]) {
        let res;
        const r = await ask(async (e, c) => (res = await backupHandler(e, c)), 'backup', { method: 'PATCH', qs: {}, body, rows: () => [] }, 'Admin');
        assert.equal(r.status, 400, JSON.stringify(body));
        assert.deepEqual(JSON.parse(res.body), { code, error: words }, JSON.stringify(body));
        assert.ok(!G.ops.some((o) => o.table === 'dsr_queue' || o.table === 'backups' || ['insert', 'update', 'delete', 'batch', 'execute'].includes(o.kind)), `REGRESSION: read or wrote for ${JSON.stringify(body)}`);
    }
    // A stored snapshot's file that names another workspace: not read, nothing written.
    const row = { id: ID, orgId: 'org_a', type: 'manual', status: 'ready', objectKey: KEY, createdAt: '2026-12-07 03:00:00', stale: false, recordCount: 1, sizeBytes: 10 };
    for (const [fileOrg, want] of [['org_b', 409], [undefined, 409], ['org_a', 200]]) {
        const store = fakeStore();
        store.objects.set(KEY, JSON.stringify({ schema: '2.0', snapshotId: ID, ...(fileOrg ? { orgId: fileOrg } : {}), entities: { products: [{ id: 'p9', name: 'W' }] } }));
        useStore(store);
        let res;
        try {
            await ask(async (e, c) => (res = await backupHandler(e, c)), 'backup', { method: 'PATCH', qs: { id: ID }, rows: (op) => (op.table === 'backups' && op.kind === 'select' ? [row] : []) }, 'Admin');
        } finally { S.backupStoreSeam.client = null; S.backupStoreSeam.sign = null; }
        assert.equal(res.statusCode, want, `${fileOrg}: ${res.body}`);
        if (want === 409) {
            assert.deepEqual(JSON.parse(res.body), { code: 'noFile', error: 'This snapshot\'s file names another workspace — it is not read.' });
            assert.ok(!G.ops.some((o) => o.table === 'dsr_queue' || ['insert', 'update', 'delete', 'batch', 'execute'].includes(o.kind)), `REGRESSION: a file naming ${fileOrg} was restored`);
        }
    }
});

test('BS45 every new snapshot leaves an erased person out (§0.341 C4; Jeff: "Leave them out"): the org\'s completed erasures, read in the same transaction, run the restore\'s rule over the file — the person and what is theirs out, a link to them cleared, an active member kept — its counts in the file, the row and a manual snapshot\'s audit row; recordCount after it; a read that does not answer every statement throws; the job\'s scan across orgs never reads the GDPR queue — RUN', async () => {
    const st = fakeStore();
    useStore(st);
    const rows = {
        users: [{ id: 'usr_1', orgId: 'org_a', email: 'pat@x.test', name: 'Pat', active: true }, { id: 'usr_2', orgId: 'org_a', email: 'Kept@x.test', name: 'Kept', active: true }],
        contacts: [{ id: 'c_gone', orgId: 'org_a', firstName: 'Gail', lastName: 'Gone', email: 'gone@x.test' }, { id: 'c_kept', orgId: 'org_a', firstName: 'Kim', lastName: 'K', email: 'kim@x.test' }],
        activities: [{ id: 'a_gone', orgId: 'org_a', contactId: 'c_gone', contactIds: ['c_gone'] }, { id: 'a_both', orgId: 'org_a', contactId: 'c_kept', contactIds: ['c_gone', 'c_kept'] }],
        dsr_queue: [{ subject: 'gone@x.test', type: 'erasure', status: 'completed' }, { subject: 'kept@x.test', type: 'erasure', status: 'completed' }],
        backups: [{ id: ID, type: 'manual', status: 'ready', recordCount: 5, sizeBytes: 9, durationMs: 1, objectKey: KEY, createdAt: '2026-12-08 03:00:00' }],
        audit_log: [{ id: 'audit_1', orgId: 'org_a' }],
    };
    let res;
    G.sql = true;
    await ask(async (e, c) => (res = await backupHandler(e, c)), 'backup', { method: 'POST', qs: {}, body: {}, rows: (op) => rows[op.table] || [] }, 'Admin');
    G.sql = false;
    assert.equal(res.statusCode, 200, res.body);
    const file = JSON.parse(st.calls.find((c) => c.kind === 'PutObjectCommand').input.Body);
    assert.deepEqual(file.entities.contacts.map((c) => c.id), ['c_kept'], 'REGRESSION: an erased contact in a new snapshot');
    assert.deepEqual(file.entities.activities.map((a) => [a.id, a.contactIds]), [['a_both', ['c_kept']]], 'their own activity out; a shared one kept, their link cleared');
    assert.deepEqual(file.entities.users.map((u) => u.id), ['usr_1', 'usr_2'], 'an active member\'s address leaves no one out');
    assert.deepEqual(file.erasedLeftOut, { people: 1, records: 1, fields: 1, unread: 0, activeKept: 1 });
    const ready = G.ops.find((o) => o.kind === 'update' && o.table === 'backups');
    assert.equal(ready.given.recordCount, 4, 'counted after the plan: two members, one contact, one activity');
    const audit = G.ops.find((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'backup.created');
    assert.match(audit.given.detail, / · 1 erased left out · 1 record naming them left out · 1 link to them cleared$/);
    // Nothing erased: the file as read, its counts all none, the audit row as before.
    const plain = S.snapshotFile('org_a', ID, new Map([['contacts', rows.contacts]]), '2026-12-08T03:00:00.000Z');
    assert.deepEqual(JSON.parse(plain.json).entities.contacts.map((c) => c.id), ['c_gone', 'c_kept']);
    assert.deepEqual(plain.erasedLeftOut, { people: 0, records: 0, fields: 0, unread: 0, activeKept: 0 });
    // A read that does not answer every statement is a failed read — never none erased (state §0.292).
    const real = G.rows;
    G.ops = [];
    G.rows = () => [];
    const was = FAKE_DB.$client.transaction;
    FAKE_DB.$client.transaction = async (list, opts) => (await was(list, opts)).slice(0, S.SNAPSHOT_TABLES.length);
    try { await assert.rejects(S.readOrgTables('org_a'), /did not answer every statement/); }
    finally { FAKE_DB.$client.transaction = was; G.rows = real; }
    // The job's scan across orgs reads no GDPR row: an org with only erasure requests is not visited.
    G.ops = [];
    G.sql = true;
    await B.orgsToVisit(['org_a']);
    G.sql = false;
    assert.ok(G.ops.length > 0 && G.ops.every((o) => !/dsr_queue/.test(o.sql?.()?.text || '')), 'REGRESSION: the visit scan reads the GDPR queue');
});

// ── §0.341 C6: what a GDPR request may be saved as (export-dsr.mjs over src/utils/dsrRules.js) ──────────────────────────
const DR = await import(new URL('src/utils/dsrRules.js', ROOT).href);
const dsrHandler = await load('export-dsr');
const DSR = (over = {}) => ({ id: 'dsr_1', orgId: 'org_a', subject: 'gone@x.test', type: 'erasure', status: 'in-progress', notes: null, slaDeadline: '2026-12-30 12:00:00', completedAt: null, createdBy: 'user_me', ...over });

test('BS46 a GDPR request\'s fields (§0.341 C6, C6-3): a new one starts in progress; an erasure\'s Subject is one email address, as made and as marked completed; the type is fixed at create; a status of the two; a subject that fits — each refused in words naming the field, a field not named never asked — RUN', async () => {
    const R6 = DR.dsrFieldRefusal;
    assert.equal(R6({ type: 'access', subject: 'Jane Doe' }, null), null, 'an access request\'s Subject is any identifier');
    assert.equal(R6({ type: 'erasure', subject: 'Jane <Gone@x.test>' }, null), null);
    assert.deepEqual(R6({ type: 'erasure', subject: 'Jane Doe' }, null), { field: 'subject', error: 'Subject: "Jane Doe" — an erasure names one email address, like jane@example.com.' });
    assert.deepEqual(R6({ type: 'erasure', subject: 'a@x.test, b@x.test' }, null).field, 'subject');
    assert.deepEqual(R6({ type: 'access', subject: 'a@x.test', status: 'completed' }, null), { field: 'status', error: DR.NEW_STATUS_WORDS });
    assert.equal(R6({ type: 'access', subject: 'a@x.test', status: 'in-progress' }, null), null);
    assert.deepEqual(R6({ type: 'access', subject: 'x'.repeat(256) }, null).field, 'subject');
    assert.equal(R6({ type: 'access', subject: 'é'.repeat(255) }, null), null, 'a character is a code point');
    // A save: only what it names.
    assert.equal(R6({ id: 'dsr_1', notes: 'n' }, DSR({ subject: 'Jane Doe' })), null, 'a notes-only save never asks a held Subject');
    assert.deepEqual(R6({ id: 'dsr_1', type: 'access' }, DSR()), { field: 'type', error: DR.TYPE_FIXED_WORDS });
    assert.equal(R6({ id: 'dsr_1', type: 'erasure' }, DSR()), null, 'the same type taken');
    assert.deepEqual(R6({ id: 'dsr_1', status: 'open' }, DSR()).field, 'status');
    assert.deepEqual(R6({ id: 'dsr_1', status: 'completed' }, DSR({ subject: 'Jane Doe' })).field, 'subject', 'a held unreadable Subject refused as it is marked completed');
    assert.equal(R6({ id: 'dsr_1', status: 'completed' }, DSR({ type: 'access', subject: 'Jane Doe' })), null);
    assert.deepEqual(R6({ id: 'dsr_1', subject: '' }, DSR()), { field: 'subject', error: 'subject is required' });
    assert.equal(DR.stillHeldWords(1), '1 record here still holds this address — every new backup and every export leave it out; delete it yourself.');
    assert.equal(DR.stillHeldWords(3), '3 records here still hold this address — every new backup and every export leave them out; delete them yourself.');
    // The create on the engine: refused before anything is written.
    for (const [body, field] of [[{ id: 'dsr_9', type: 'erasure', subject: 'Jane Doe' }, 'subject'], [{ id: 'dsr_9', type: 'access', subject: 'a@x.test', status: 'completed' }, 'status']]) {
        let res;
        const r = await ask(async (e, c) => (res = await dsrHandler(e, c)), 'export-dsr', { method: 'POST', body, rows: () => [] }, 'Admin');
        assert.equal(r.status, 400, JSON.stringify(body));
        assert.equal(JSON.parse(res.body).field, field);
        assert.equal(r.wrote, false, 'REGRESSION: a refused create wrote');
    }
});

test('BS47 a GDPR request\'s save (§0.341 C6): a completed erasure stays as it is — its notes alone change, never deleted; a save naming what is stored is "already" with the request; an erasure marked completed refuses an active member\'s address and counts the records here holding it; the write holds the type and status it read; a missed one reads again — RUN', async () => {
    const put = async (body, rows) => {
        let res;
        G.sql = true;
        const r = await ask(async (e, c) => (res = await dsrHandler(e, c)), 'export-dsr', { method: 'PUT', body, rows }, 'Admin');
        G.sql = false;
        return { r, res, body: JSON.parse(res.body), ops: G.ops };
    };
    const stored = (row) => (op) => (op.table === 'dsr_queue' ? [row] : []);
    // A completed erasure: its notes alone.
    const done = DSR({ status: 'completed', completedAt: '2026-12-08 10:00:00' });
    let x = await put({ id: 'dsr_1', notes: 'Confirmed by phone' }, stored(done));
    assert.equal(x.r.status, 200, x.res.body);
    const set = x.ops.find((o) => o.kind === 'update').given;
    assert.equal(x.ops.find((o) => o.kind === 'insert' && o.table === 'audit_log').given.detail, 'erasure · notes', 'what the save changed, never a second completion');
    assert.deepEqual(Object.keys(set).sort(), ['notes', 'updatedAt'], 'C6-4: a notes-only save writes its notes alone — type, status, subject and completedAt kept');
    // What changed, by name: the move and the subject beside it; a value named as it stands is no change (§0.433).
    const landing = (row) => (op) => (op.table !== 'dsr_queue' ? [] : op.kind === 'update' ? [{ ...row, ...op.given }] : [row]);
    for (const [row, body, detail] of [[DSR({ status: 'in-progress' }), { subject: DSR().subject, notes: 'n', status: 'in-progress' }, /^erasure · notes$/],   // named and unchanged: never in the record
        [DSR({ status: 'in-progress' }), { subject: 'new@x.test', status: 'completed' }, /^erasure · in-progress → completed · subject/],
        [DSR({ type: 'access', status: 'completed' }), { status: 'completed', notes: 'new' }, /^access · notes$/]]) {
        x = await put({ id: 'dsr_1', ...body }, landing(row));
        assert.match(x.ops.find((o) => o.kind === 'insert' && o.table === 'audit_log')?.given.detail || x.res.body, detail);
    }
    for (const body of [{ id: 'dsr_1', subject: 'other@x.test' }, { id: 'dsr_1', status: 'in-progress', notes: 'x', reason: 'why' }]) {
        x = await put(body, stored(done));
        assert.deepEqual([x.r.status, x.body.code, x.body.error, x.r.wrote], [409, 'completedErasure', DR.ERASURE_DONE_WORDS, false], JSON.stringify(body));
    }
    // Nothing it names changes: an earlier press that landed — a completed erasure marked completed again too (review
    // §0.341 #4: it was completedErasure, and the screen said "was not marked complete" over a completed row).
    x = await put({ id: 'dsr_1', status: 'completed' }, stored(done));
    assert.deepEqual([x.r.status, x.body.code, x.body.error, x.body.dsr.id, x.r.wrote], [409, 'already', DR.ALREADY_WORDS, 'dsr_1', false]);
    x = await put({ id: 'dsr_1', status: 'completed', notes: done.notes }, stored(done));
    assert.equal(x.body.code, 'already', 'its notes as stored too');
    x = await put({ id: 'dsr_1', status: 'in-progress' }, stored(DSR()));
    assert.deepEqual([x.r.status, x.body.code, x.body.dsr.status, x.r.wrote], [409, 'already', 'in-progress', false]);
    // A completed erasure stored before §0.341 with a Subject that is no single address: its own status again is
    // "already", never a 400 asking for an address the completed erasure would then refuse (the second review's A3).
    x = await put({ id: 'dsr_1', status: 'completed' }, stored(DSR({ status: 'completed', subject: 'Jane Doe' })));
    assert.deepEqual([x.r.status, x.body.code, x.r.wrote], [409, 'already', false]);
    x = await put({ id: 'dsr_1', status: 'completed' }, stored(DSR({ subject: 'Jane Doe' })));
    assert.deepEqual([x.r.status, x.body.field, x.r.wrote], [400, 'subject', false], 'moving into completed still asks it');
    // Marked completed: an active member holding the address refuses it, nothing written.
    const people = (extra) => (op) => {
        if (op.table === 'dsr_queue') return op.kind === 'update' ? [DSR({ status: 'completed' })] : [DSR()];
        return extra[op.table] || [];
    };
    x = await put({ id: 'dsr_1', status: 'completed' }, people({ users: [{ email: 'Gone@x.test', profile: {}, active: true }] }));
    assert.deepEqual([x.r.status, x.body.code, x.body.error, x.r.wrote], [409, 'member', DR.memberHoldsWords('gone@x.test'), false]);
    x = await put({ id: 'dsr_1', status: 'completed' }, people({ users: [{ email: 'x@y.co', profile: '{"personalEmail":"gone@x.test"}', active: true }] }));
    assert.equal(x.body.code, 'member', 'by a personal email too');
    // Else it lands, and the records here holding it are counted — each of the five person tables, this org's.
    x = await put({ id: 'dsr_1', status: 'completed' }, people({
        users: [{ email: 'gone@x.test', profile: {}, active: false }], contacts: [{ id: 'c1', email: 'x@y.co', personalEmail: 'GONE@x.test' }, { id: 'c2', email: 'k@y.co' }],
        leads: [{ id: 'l1', email: 'gone@x.test' }], dispatch_technicians: [{ id: 't1', email: 'gone@x.test' }], dispatch_customers: [{ id: 'cu1', contactEmail: 'gone@x.test' }],
    }));
    assert.equal(x.r.status, 200, x.res.body);
    assert.deepEqual([x.body.stillHeld, x.body.notice], [5, DR.stillHeldWords(5)]);
    const updAt = x.ops.findIndex((o) => o.kind === 'update');
    const reads = x.ops.slice(0, updAt).filter((o) => o.kind === 'select' && o.table !== 'dsr_queue');   // before the write (the audit row reads its maker after)
    assert.deepEqual(reads.map((o) => o.table).sort(), ['contacts', 'dispatch_customers', 'dispatch_technicians', 'leads', 'users']);
    for (const o of reads) assert.deepEqual(o.sql().params, ['org_a'], o.table);
    const upd = x.ops.find((o) => o.kind === 'update').sql();
    assert.match(upd.text, /where \("dsr_queue"\."id" = \$\d+ and "dsr_queue"\."org_id" = \$\d+ and "dsr_queue"\."type" = \$\d+ and "dsr_queue"\."status" = \$\d+ and "dsr_queue"\."subject" = \$\d+ and not \("dsr_queue"\."type" = \$\d+ and "dsr_queue"\."status" = \$\d+\)\)/, upd.text);
    assert.ok(upd.params.includes('gone@x.test'), 'the subject it read and checked (the second review: a subject changed between the check and the write is never completed)');
    assert.ok(upd.params.includes('in-progress') && upd.params.includes('erasure'), 'the type and status as read');
    const audit = x.ops.find((o) => o.kind === 'insert' && o.table === 'audit_log');
    assert.match(audit.given.detail, /^erasure · in-progress → completed · 5 records here still hold the address$/);
    // A missed write reads again: changed since — 409 stale with the request; gone — 404.
    let n = 0;
    x = await put({ id: 'dsr_1', notes: 'x' }, (op) => (op.table !== 'dsr_queue' ? [] : op.kind === 'update' ? [] : (n++ ? [DSR({ notes: 'other' , status: 'in-progress' })] : [DSR()])));
    assert.deepEqual([x.r.status, x.body.code, x.body.dsr.notes], [409, 'stale', 'other']);
    n = 0;
    x = await put({ id: 'dsr_1', notes: 'x' }, (op) => (op.table !== 'dsr_queue' ? [] : op.kind === 'update' ? [] : (n++ ? [] : [DSR()])));
    assert.equal(x.r.status, 404);
    // Missed, and read again holding all it named — two presses at once, the other landed first: "already" with the request,
    // an erasure's or any other's (review §0.341 #4).
    for (const now of [DSR({ status: 'completed', completedAt: '2026-12-08 10:00:00' }), DSR({ type: 'access', status: 'completed' })]) {
        n = 0;
        x = await put({ id: 'dsr_1', status: 'completed' }, (op) => (op.table !== 'dsr_queue' ? [] : op.kind === 'update' ? [] : (n++ ? [now] : [DSR({ type: now.type })])));
        assert.deepEqual([x.r.status, x.body.code, x.body.error, x.body.dsr.status], [409, 'already', DR.ALREADY_WORDS, 'completed'], now.type);
        assert.ok(!x.ops.some((o) => o.kind === 'insert' && o.table === 'audit_log'), 'the guarded update matched nothing: no audit row');
    }
    // Missed, a completed erasure now that the press did not make: still completedErasure.
    n = 0;
    x = await put({ id: 'dsr_1', subject: 'new@x.test' }, (op) => (op.table !== 'dsr_queue' ? [] : op.kind === 'update' ? [] : (n++ ? [DSR({ status: 'completed' })] : [DSR()])));
    assert.deepEqual([x.r.status, x.body.code], [409, 'completedErasure']);
    // The records holding it read by the field reader (review §0.341 #1): a display name around it, a list naming it.
    x = await put({ id: 'dsr_1', status: 'completed' }, people({ contacts: [{ id: 'c1', email: 'Jane Doe <gone@x.test>' }], dispatch_customers: [{ id: 'cu1', contactEmail: 'ap@y.co, gone@x.test' }] }));
    assert.deepEqual([x.r.status, x.body.stillHeld], [200, 2]);
    x = await put({ id: 'dsr_1', status: 'completed' }, people({ users: [{ email: 'Gone <gone@x.test>', profile: {}, active: true }] }));
    assert.equal(x.body.code, 'member', "an active member's address read the same way");
    // The type is fixed at create.
    x = await put({ id: 'dsr_1', type: 'access' }, stored(DSR()));
    assert.deepEqual([x.r.status, x.body.field, x.r.wrote], [400, 'type', false]);
    // DELETE: never a completed erasure — one statement, its guard in its own WHERE; said when it kept the row.
    let res;
    G.sql = true;
    let r = await ask(async (e, c) => (res = await dsrHandler(e, c)), 'export-dsr', { method: 'DELETE', qs: { id: 'dsr_1' }, rows: (op) => (op.kind === 'delete' ? [] : op.table === 'dsr_queue' ? [done] : []) }, 'Admin');
    G.sql = false;
    assert.deepEqual([r.status, JSON.parse(res.body).error], [409, DR.ERASURE_DONE_WORDS]);
    assert.match(G.ops.find((o) => o.kind === 'delete').sql().text, /and not \("dsr_queue"\."type" = \$\d+ and "dsr_queue"\."status" = \$\d+\)\)/);
    r = await ask(async (e, c) => (res = await dsrHandler(e, c)), 'export-dsr', { method: 'DELETE', qs: { id: 'dsr_2' }, rows: (op) => (op.table === 'dsr_queue' ? [{ id: 'dsr_2', subject: 'a@x.test', type: 'access' }] : []) }, 'Admin');
    assert.equal(r.status, 200, 'any other request is deleted');
});

test('BS16 a download\'s audit row is written before its link is signed: a signing that fails answers 500 and leaves the record — RUN', async () => {
    const stored = { id: ID, orgId: 'org_a', type: 'manual', status: 'ready', objectKey: KEY, createdAt: '2026-12-07 03:00:00', stale: false, recordCount: 3, sizeBytes: 10 };
    S.backupStoreSeam.client = null;   // the engine's store: the head answers, the file is there
    for (const fails of [true, false]) {
        let signedAt = -1, res;
        S.backupStoreSeam.sign = async (_c, cmd) => { signedAt = G.ops.length; G.ops.push({ kind: 'sign', table: '' }); if (fails) throw new Error('signing failed'); return `https://store.test/${cmd.input.Key}?sig`; };
        try {
            await ask(async (e, c) => (res = await backupHandler(e, c)), 'backup', { method: 'GET', qs: { id: ID, link: '1', zone: 'UTC' },
                rows: (op) => (op.table === 'backups' ? [stored] : op.table === 'audit_log' ? [{ id: 'audit_1', orgId: 'org_a' }] : []) }, 'Admin');
        } finally { S.backupStoreSeam.sign = null; }
        assert.equal(res.statusCode, fails ? 500 : 200, res.body);
        const rec = G.ops.findIndex((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'backup.downloaded');
        assert.ok(rec >= 0, `the record was written (${fails ? 'signing failed' : 'signed'})`);
        assert.ok(signedAt > rec, 'REGRESSION: the link is signed before its audit row is written — a link handed out with no record');
        assert.equal(G.ops[rec].given.entityId, ID);
    }
});

// ── the scheduled job, bounded by its run's time (the review's #4, #6/#23, #7/#22) ───────────────────────────────────────
const SE = await import(new URL('netlify/functions/send-email.mjs', ROOT).href);
const old = (n) => Array.from({ length: n }, (_, i) => ({ id: `bk_${String(i + 1).padStart(24, '0')}`, createdAt: `2026-10-${String(i + 1).padStart(2, '0')} 03:00:00` }))
    .map((r) => ({ ...r, objectKey: `backups/org_a/${r.id}.json` }));
// A backups table for retention: the newest stored ready snapshot, the rows past retention (oldest first), each delete one row.
const retentionRows = (rows, { deleteFails = () => false } = {}) => {
    let deletes = 0;
    return (op) => {
        if (op.table !== 'backups') return [];
        if (op.kind === 'delete') { deletes++; if (deleteFails(deletes)) throw new Error('TEST delete down'); return [{ id: 'gone' }]; }
        if (op.kind === 'select') return Object.keys(op.fields || {}).includes('objectKey') ? rows : [{ id: 'bk_ffffffffffffffffffffffff' }];
        return [];
    };
};
const expiredAudit = () => G.ops.filter((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'backup.expired').map((o) => o.given.detail);

test('BS17 retention is bounded by the run\'s time and a cap (review #4): a slow store stops it before a row could pass the run\'s end; the audit row names exactly the snapshots deleted, and how many wait — RUN', async () => {
    const st = fakeStore();
    const send = st.client.send;
    let t = 0;
    st.client.send = async (cmd, opts) => { if (cmd.constructor.name === 'DeleteObjectCommand') t += 2000; return send(cmd, opts); };   // each delete, 2 s of the run
    useStore(st);
    const rows = old(5);
    for (const r of rows) st.objects.set(r.objectKey, '{}');
    G.ops = [];
    G.rows = retentionRows(rows);
    // Room for two rows: a row starts only while the time left covers its worst case and the audit row it then owes.
    const deadline = B.RETENTION_ROW_MS + B.RECORD_MS + 3500;
    const r = await B.sweepRetention('org_a', 30, { left: () => deadline - t });
    assert.deepEqual([r.expired, r.waiting, r.kept], [2, 3, 0], JSON.stringify(r));
    assert.deepEqual(rows.map((x) => st.objects.has(x.objectKey)), [false, false, true, true, true], 'the two oldest deleted, the rest stored');
    assert.equal(st.calls.filter((c) => c.kind === 'DeleteObjectCommand').length, 2, 'REGRESSION: a row started with no time for its worst case');
    assert.deepEqual(expiredAudit(), ['2 backups older than 30 days deleted — taken 2026-10-01 03:00 UTC and 2026-10-02 03:00 UTC · 3 more wait for the next pass']);

    // No time for one row: its two reads only — nothing deleted, nothing said, every row waits; the pass deferred (review3 #2).
    G.ops = [];
    const none = await B.sweepRetention('org_a', 30, { left: () => B.RETENTION_ROW_MS + B.RECORD_MS - 1 });
    assert.deepEqual([none.expired, none.waiting, none.deferred], [0, 5, true]);
    assert.deepEqual(G.ops.map((o) => o.kind), ['select', 'select']);
    // No time even to read: nothing asked.
    G.ops = [];
    const unread = await B.sweepRetention('org_a', 30, { left: () => 2 * B.DB_STEP_MS - 1 });
    assert.deepEqual([unread.expired, unread.deferred], [0, true]);
    assert.equal(G.ops.length, 0);
    // Nothing past retention: nothing waits, so the pass is not deferred, however little time is left (review4 #5).
    G.ops = [];
    G.rows = retentionRows([]);
    const clear = await B.sweepRetention('org_a', 30, { left: () => B.RETENTION_ROW_MS + B.RECORD_MS - 1 });
    assert.deepEqual([clear.expired, clear.waiting, clear.deferred], [0, 0, false], 'REGRESSION: an org with nothing past retention reads as deferred');

    // The cap: at most RETENTION_CAP rows a pass, oldest first.
    const many = old(B.RETENTION_CAP + 4);
    const st2 = fakeStore();
    useStore(st2);
    for (const x of many) st2.objects.set(x.objectKey, '{}');
    G.ops = [];
    G.rows = retentionRows(many);
    const capped = await B.sweepRetention('org_a', 7);
    assert.deepEqual([capped.expired, capped.waiting], [B.RETENTION_CAP, 4]);
    assert.match(expiredAudit()[0], new RegExp(`^${B.RETENTION_CAP} backups older than 7 days deleted — taken 2026-10-01 03:00 UTC, .* · 4 more wait for the next pass$`));
});

// A batch that holds its writes until every one has landed, as the database's does (one transaction): `rows` wrapped by
// `track` records each statement run inside a batch in `landed` only when the whole batch landed; one run outside any
// batch in `outside`.
const { db: FAKE_DB } = await import(new URL('db/index.js', ROOT).href);
async function withHeldBatch(f) {
    const real = FAKE_DB.batch;
    const held = { landed: [], outside: [], open: null };
    held.track = (rows) => (op) => { (held.open || held.outside).push(op); return rows(op); };
    FAKE_DB.batch = async (list) => { G.ops.push({ kind: 'batch', table: '' }); held.open = []; try { const r = await Promise.all(list); held.landed.push(...held.open); return r; } finally { held.open = null; } };
    try { return await f(held); } finally { FAKE_DB.batch = real; }
}
const writesOf = (ops) => ops.filter((o) => (o.kind === 'delete' && o.table === 'backups') || (o.kind === 'insert' && o.table === 'audit_log')).map((o) => (o.kind === 'delete' ? 'delete' : o.given.action));

test('BS17b retention\'s rows and their record are one batch (review6 #2): the files removed first; a batch that fails deletes no row and says nothing, the pass throws and the function log names the files removed; the next pass deletes the rows, their files already gone, and says them — RUN', async () => {
    const st = fakeStore();
    useStore(st);
    const rows = old(4);
    for (const r of rows) st.objects.set(r.objectKey, '{}');
    const logged = [];
    const realError = console.error;
    console.error = (...a) => { logged.push(a.map(String).join(' ')); };
    try {
        await withHeldBatch(async (held) => {
            // The rows' delete refused, then the record's insert: each fails the batch whole.
            for (const refuse of [(op) => op.kind === 'delete', (op) => op.kind === 'insert' && op.given?.action === 'backup.expired']) {
                for (const r of rows) st.objects.set(r.objectKey, '{}');
                held.landed.length = 0;
                held.outside.length = 0;
                logged.length = 0;
                G.ops = [];
                G.rows = held.track((op) => { if (op.table === 'backups' || op.table === 'audit_log') { if (refuse(op)) throw new Error('TEST batch down'); } return retentionRows(rows)(op); });
                await assert.rejects(B.sweepRetention('org_a', 30), /TEST batch down/);
                assert.deepEqual(rows.map((x) => st.objects.has(x.objectKey)), [false, false, false, false], 'the files removed first');
                assert.deepEqual([writesOf(held.landed), writesOf(held.outside)], [[], []], 'REGRESSION (review6 #2): a row deleted, or a record written, outside the batch that failed');
                assert.ok(logged.some((l) => l.includes('retention removed the files of 2026-10-01 03:00 UTC, 2026-10-02 03:00 UTC, 2026-10-03 03:00 UTC and 2026-10-04 03:00 UTC; their rows and record were not written')), `REGRESSION: the files removed are said nowhere — ${logged.join(' | ')}`);
            }
            // The next pass: the rows still there, their files gone — storeRemove reads each as removed; the rows deleted with
            // their record, in one batch.
            held.landed.length = 0;
            held.outside.length = 0;
            G.ops = [];
            G.rows = held.track(retentionRows(rows));
            const r = await B.sweepRetention('org_a', 30);
            assert.deepEqual([r.expired, r.kept], [4, 0]);
            assert.deepEqual([writesOf(held.landed), writesOf(held.outside)], [['delete', 'backup.expired'], []], 'the rows and their record landed together');
            assert.deepEqual(expiredAudit(), ['4 backups older than 30 days deleted — taken 2026-10-01 03:00 UTC, 2026-10-02 03:00 UTC, 2026-10-03 03:00 UTC and 2026-10-04 03:00 UTC']);
            assert.deepEqual(G.ops.filter((o) => o.kind === 'delete').length, 1, 'one delete for the rows');
        });
    } finally { console.error = realError; }
});

test('BS17c retention never takes a row still running (the harness\'s survivor): the old rows\' read is this org\'s rows not running, older than the retention days — a running row past them is neither removed nor deleted — RUN', async () => {
    const st = fakeStore();
    useStore(st);
    const rows = old(2);
    const RUNNING = { id: 'bk_000000000000000000000099', objectKey: 'backups/org_a/bk_000000000000000000000099.json', createdAt: '2026-09-01 03:00:00' };
    for (const r of [...rows, RUNNING]) st.objects.set(r.objectKey, '{}');
    G.ops = [];
    G.sql = true;
    const base = retentionRows(rows);
    // The fake serves the running row to an old-rows read that does not leave running rows out.
    G.rows = (op) => {
        if (op.table === 'backups' && op.kind === 'select' && Object.keys(op.fields || {}).includes('objectKey')) {
            const q = sqlOf(op);
            const leavesRunning = /"backups"\."status" <> \$(\d+)/.exec(q.text);
            return leavesRunning && q.params[Number(leavesRunning[1]) - 1] === 'running' ? rows : [RUNNING, ...rows];
        }
        return base(op);
    };
    let r;
    try { r = await B.sweepRetention('org_a', 30); } finally { G.sql = false; }
    const read = sqlOf(G.ops.find((o) => o.kind === 'select' && o.table === 'backups' && Object.keys(o.fields || {}).includes('objectKey')));
    assert.ok(read.text.includes('where ("backups"."org_id" = $1 and "backups"."status" <> $2 and "backups"."created_at" < localtimestamp - make_interval(days => $3::int))'), `REGRESSION: the old rows' read — ${read.text}`);
    assert.deepEqual(read.params.slice(0, 3), ['org_a', 'running', 30]);
    assert.equal(r.expired, 2);
    assert.equal(st.objects.has(RUNNING.objectKey), true, 'REGRESSION: a running snapshot\'s file removed by retention');
    const del = sqlOf(G.ops.find((o) => o.kind === 'delete'));
    assert.ok(!del.params.includes(RUNNING.id), 'REGRESSION: a running snapshot\'s row deleted by retention');
    assert.deepEqual(del.params.slice(0, 2), rows.map((x) => x.id));
});

const SCHED = { id: 'sched_org_a', orgId: 'org_a', frequency: 'Daily', timeUtc: '03:00', retentionDays: 30, notifyOnFailure: 'ops@example.com', weekday: null };
const SLOT = new Date('2026-12-08T03:00:00Z');
// One org's pass with its stale rows: the schedule, the stale rows the sweep reads (each whole) and its batch's update
// sets failed (each by id); nothing else stored.
function staleRows(swept) {
    return (op) => {
        if (op.table === 'backup_schedule') return [SCHED];
        if (op.table !== 'backups') return [];
        if (op.kind === 'update') return swept.map((r) => ({ id: r.id }));
        if (op.kind === 'select' && op.fields && Object.keys(op.fields).includes('attempts')) return swept;
        return [];
    };
}
const mailsOf = (f) => async () => {
    const calls = [];
    const real = SE.emailTemplates.backupFailed;
    SE.emailTemplates.backupFailed = (d) => { calls.push(d); return real(d); };
    try { await f(); } finally { SE.emailTemplates.backupFailed = real; }
    return calls;
};

test('BS18 the stale sweep takes every type — a restore\'s row too, said and never mailed (review #6/#23); a scheduled row\'s mail names its slot, found by its id, and whether it is tried again (review #7/#22) — RUN', async () => {
    useStore(fakeStore());
    const slotId = S.slotBackupId('org_a', SLOT);
    const swept = [
        { id: slotId, type: 'scheduled', attempts: 3, createdAt: '2026-12-08 03:30:04.5' },                // its third try, claimed at 03:30
        { id: 'bk_aaaaaaaaaaaaaaaaaaaaaaaa', type: 'scheduled', attempts: 1, createdAt: '2026-12-08 03:15:00' },   // no slot of this schedule
        { id: 'bk_bbbbbbbbbbbbbbbbbbbbbbbb', type: 'import', attempts: null, createdAt: '2026-12-08 02:00:00' },
    ];
    G.sql = true;
    G.ops = [];
    G.rows = staleRows(swept);
    let out;
    const mails = await mailsOf(async () => { out = await B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: false }); })();
    G.sql = false;
    assert.equal(out.counts.swept, 3);
    const update = G.ops.find((o) => o.kind === 'update' && o.table === 'backups').sql();
    const where = update.text.slice(update.text.indexOf(" where "), update.text.indexOf(" returning "));
    assert.ok(where.length > 7 && !/"type"/.test(where), `REGRESSION: the sweep leaves a type running for ever — ${update.text}`);
    assert.match(update.text, /"backups"\."org_id" = \$\d+/);
    // The update re-checks running and stale beside its ids (review2 #7): a row that finished since the read is never failed.
    assert.ok(where.includes('"backups"."id" in ($') && where.includes('"backups"."status" = $') && where.includes(`"backups"."created_at" < localtimestamp - interval '15 minutes'`), update.text);
    assert.ok(update.params.includes('running'), 'REGRESSION: the sweep fails a row that finished between its read and its write');
    // The read (review2 #5): every type, running, past 15 minutes, oldest first, as many as the room.
    const pick = G.ops.find((o) => o.kind === 'select' && o.table === 'backups' && Object.keys(o.fields || {}).includes('attempts')).sql();
    const pickWhere = pick.text.slice(pick.text.indexOf(' where '), pick.text.indexOf(' order by '));
    assert.ok(pickWhere.length > 7 && !/"type"/.test(pickWhere), `REGRESSION: the sweep's read leaves a type running for ever — ${pick.text}`);
    assert.ok(pickWhere.includes('"backups"."org_id" = $') && pickWhere.includes('"backups"."status" = $') && pickWhere.includes(`"backups"."created_at" < localtimestamp - interval '15 minutes'`), pick.text);
    assert.ok(pick.params.includes('running'));
    assert.match(pick.text, /order by "backups"\."created_at" asc limit \$\d+$/);
    assert.equal(pick.params[pick.params.length - 1], B.SWEEP_CAP, 'with time to spare, the read takes SWEEP_CAP');
    const said = G.ops.filter((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'backup.failed').map((o) => [o.given.entityId, o.given.entityName]);
    assert.deepEqual(said, [[slotId, 'Scheduled snapshot'], ['bk_aaaaaaaaaaaaaaaaaaaaaaaa', 'Scheduled snapshot'], ['bk_bbbbbbbbbbbbbbbbbbbbbbbb', 'Restore']], 'each swept row said once');
    assert.deepEqual(mails.map((m) => [m.slotWhen, m.startedWhen, m.attempt, m.maxAttempts]), [
        ['2026-12-08 03:00 UTC', '2026-12-08 03:30 UTC', 3, B.MAX_ATTEMPTS],
        [null, '2026-12-08 03:15 UTC', 1, B.MAX_ATTEMPTS],
    ], 'REGRESSION: the mail gives the try\'s claim time as the slot, or a restore\'s row is mailed');
});

test('BS19 a run with too little time: a swept row is said but not mailed, and the audit row says so; a due slot is left unclaimed for the next run (review #4) — RUN', async () => {
    useStore(fakeStore());
    const slotId = S.slotBackupId('org_a', SLOT);
    let t = 0;
    const clock = () => t;
    G.ops = [];
    G.rows = staleRows([{ id: slotId, type: 'scheduled', attempts: 1, createdAt: '2026-12-08 03:00:02' }]);
    // Room to say the row, none to mail it — the due read's statement kept past the sweep (review3 #1).
    let out;
    G.sql = true;
    const mails = await mailsOf(async () => { out = await B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: true, deadline: 3 * B.DB_STEP_MS + B.RECORD_MS + 10, clock }); })();
    G.sql = false;
    const pick = G.ops.find((o) => o.kind === 'select' && o.table === 'backups' && Object.keys(o.fields || {}).includes('attempts')).sql();
    assert.equal(pick.params[pick.params.length - 1], 1, 'REGRESSION: the sweep reads more rows than the time left can say (review2 #7)');
    assert.deepEqual(mails, [], 'no time to mail');
    const [audit] = G.ops.filter((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'backup.failed');
    assert.match(audit.given.detail, / · failure mail queued$/);
    assert.equal(out.counts.notMailed, 1);
    assert.equal(out.counts.due, 1, 'the slot is due');
    assert.equal(out.counts.snapshotDeferred, 1, 'and left for the next run');
    assert.equal(G.ops.filter((o) => o.kind === 'insert' && o.table === 'backups').length, 0, 'REGRESSION: a slot claimed with no time to take it');
    // No room even to say one row: the sweep waits (the list reads such a row as failed already).
    G.ops = [];
    const none = await B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: false, deadline: B.RECORD_MS, clock });
    assert.deepEqual([none.counts.swept, none.counts.sweepDeferred], [0, 1]);
    assert.equal(G.ops.filter((o) => o.table === 'backups' && o.kind === 'update').length, 0);
});

test('BS20 the failure mail: the slot in UTC, else when the try started; tried again under the cap, the last try says so; every value escaped', () => {
    const t = SE.emailTemplates.backupFailed;
    const first = t({ orgName: 'Acme <b>Co</b>', slotWhen: '2026-12-08 03:00 UTC', startedWhen: '2026-12-08 03:00 UTC', attempt: 1, maxAttempts: 3, orgId: 'org_a' });
    assert.equal(first.subject, 'Backup failed — Acme <b>Co</b>', 'the subject is text');
    assert.ok(first.html.includes('The backup of <strong>Acme &lt;b&gt;Co&lt;/b&gt;</strong> due at <strong>2026-12-08 03:00 UTC</strong> did not finish.'), first.html);
    assert.ok(first.html.includes('It is tried again on a later run (this was try 1 of 3).'));
    assert.ok(/\/\?open=backups&amp;org=org_a">Open the backups →<\/a>/.test(first.html), 'its button opens the Backup page, in the org');
    const last = t({ orgName: 'Acme', slotWhen: '2026-12-08 03:00 UTC', startedWhen: '2026-12-08 03:30 UTC', attempt: 3, maxAttempts: 3, orgId: 'org_a' });
    assert.ok(last.html.includes('That was its last try (3 of 3) — it is not tried again; the next backup is at the next scheduled time.'), 'REGRESSION: the last try promises another');
    assert.ok(!last.html.includes('tried again on a later run'));
    const noSlot = t({ orgName: 'Acme', slotWhen: null, startedWhen: '2026-12-08 03:15 UTC', attempt: null, maxAttempts: 3, orgId: 'org_a' });
    assert.ok(noSlot.html.includes('The scheduled backup of <strong>Acme</strong> that started at <strong>2026-12-08 03:15 UTC</strong> did not finish.'));
    assert.ok(noSlot.html.includes('The schedule has changed since it was due, so it is not tried again — the next backup follows the schedule as saved now.'), 'no slot of the schedule as saved: never retried, never promised');
    assert.ok(!noSlot.html.includes('tried again on a later run'));
    const odd = t({ orgName: 'A', slotWhen: '<x-p>', startedWhen: '<y>', attempt: 2, maxAttempts: 3, orgId: 'org_a' });
    assert.ok(odd.html.includes('&lt;x-p&gt;') && !odd.html.includes('<x-p>'));
});

test('BS21 a scheduled snapshot that fails with no time left keeps its stored file for retention — never a remove the run cannot finish (review #4)', async () => {
    // A settle that answered and set no row (the row is gone): the file is the snapshot's alone — removed while the time
    // covers it.
    for (const [cleanupBy, removed] of [[2 * S.STORE_TIMEOUT_MS - 1, false], [2 * S.STORE_TIMEOUT_MS, true]]) {
        const st = fakeStore();
        useStore(st);
        G.ops = [];
        G.rows = (op) => (op.kind === 'update' && op.given?.status === 'ready' ? [] : op.kind === 'update' ? [{ id: ID, status: 'failed' }] : []);
        await assert.rejects(S.takeSnapshot('org_a', { id: ID, type: 'scheduled', claimed: true, cleanupBy, clock: () => 0 }), /the snapshot's row is gone/);
        assert.equal(st.objects.has(KEY), !removed, `cleanupBy ${cleanupBy}: the file ${removed ? 'removed' : 'left for retention'}`);
        assert.equal(st.calls.filter((c) => c.kind === 'DeleteObjectCommand').length, removed ? 1 : 0);
    }
    // A settle that threw (review6 #1): it may have landed — the row ready, naming this file — so the file is never
    // removed, however much time is left; the failed write (a manual snapshot's) only over a row still running.
    for (const settleFailed of [false, true]) {
        const st = fakeStore();
        useStore(st);
        G.ops = [];
        G.sql = true;
        G.rows = (op) => { if (op.kind === 'update' && op.given?.status === 'ready') throw new Error('TEST settle down'); return op.kind === 'update' ? [{ id: ID, status: 'failed' }] : []; };
        try {
            await assert.rejects(S.takeSnapshot('org_a', { id: ID, type: 'scheduled', claimed: true, cleanupBy: Infinity, clock: () => 0, settleFailed }), /TEST settle down/);
        } finally { G.sql = false; }
        assert.equal(st.objects.has(KEY), true, 'REGRESSION (review6 #1): a file a landed settle names, removed');
        assert.equal(st.calls.filter((c) => c.kind === 'DeleteObjectCommand').length, 0);
        const failed = G.ops.filter((o) => o.kind === 'update' && o.given?.status === 'failed');
        assert.equal(failed.length, settleFailed ? 1 : 0);
        if (settleFailed) assert.ok(/"backups"\."status" = \$\d+/.test(failed[0].sql().text) && failed[0].sql().params.includes('running'), `REGRESSION (review6 #1): a failed write over a settle that landed — ${failed[0].sql().text}`);
    }
});

// ── the second review (review4d2) ───────────────────────────────────────────────────────────────────────────────────────
// A statement's SQL as the fake is asked it (G.sql on): its text and params, for a fake that answers by its WHERE.
const sqlOf = (op) => (op.sql ? op.sql() : null) || { text: '', params: [] };
const said = (action) => G.ops.filter((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === action).map((o) => o.given);

test('BS22 retention whose files will not go is said — one row a UTC day while it lasts, naming every file past retention still stored, whatever a pass reached — and the org fails the run (review2 #1, review3 #2) — RUN', async () => {
    const rows = old(3);
    // The store refuses every delete, each refusal 6 s of the run: time for one row (the other two wait).
    const pass = async (prev, { today = '2026-12-08', deadline = B.RETENTION_ROW_MS + B.RECORD_MS + 5_000, charge = S.STORE_TIMEOUT_MS } = {}) => {
        const st = fakeStore({ failOn: 'DeleteObjectCommand' });
        let t = 0;
        const send = st.client.send;
        st.client.send = async (cmd, opts) => { if (cmd.constructor.name === 'DeleteObjectCommand') t += charge; return send(cmd, opts); };
        useStore(st);
        for (const r of rows) st.objects.set(r.objectKey, '{}');
        G.ops = [];
        G.sql = true;
        const base = retentionRows(rows);
        G.rows = (op) => (op.table === 'audit_log' && op.kind === 'select' ? prev : base(op));
        try { return await B.sweepRetention('org_a', 30, { today, left: () => deadline - t }); } finally { G.sql = false; }
    };
    const DETAIL = '1 backup file older than 30 days would not be removed this run · 3 files past retention still stored — taken 2026-10-01 03:00 UTC, 2026-10-02 03:00 UTC and 2026-10-03 03:00 UTC · their rows are kept, and tried again on every run';
    const first = await pass([]);
    assert.deepEqual([first.expired, first.kept, first.waiting, first.deferred], [0, 1, 2, false]);
    assert.deepEqual(said('backup.retention_failed').map((g) => g.detail), [DETAIL], 'REGRESSION: a pass that removed nothing is silent, or names only the files it reached');
    const read = G.ops.find((o) => o.kind === 'select' && o.table === 'audit_log').sql();
    assert.match(read.text, /^select "timestamp"::text from "audit_log" where \("audit_log"\."org_id" = \$1 and "audit_log"\."action" = \$2\) order by "audit_log"\."timestamp" desc limit \$3$/);
    assert.deepEqual(read.params, ['org_a', 'backup.retention_failed', 1]);
    assert.deepEqual(said('backup.expired'), [], 'nothing deleted: no expired row');
    // Said today already — whatever it said, however far that pass reached: no second row this day.
    await pass([{ at: '2026-12-08 00:15:02.1' }]);
    assert.deepEqual(said('backup.retention_failed'), [], 'REGRESSION: a stuck file writes a row every 15 minutes');
    await pass([{ at: '2026-12-08 01:00:00' }], { deadline: Infinity });
    assert.deepEqual(said('backup.retention_failed'), [], 'REGRESSION: a pass that reached more files writes again the same day (review3 #2)');
    // Said yesterday: said again today.
    await pass([{ at: '2026-12-07 23:59:00' }]);
    assert.equal(said('backup.retention_failed').length, 1, 'once a day');
    // No time for one row: deferred — not a pass that ran — and nothing said.
    const late = await pass([], { deadline: B.RETENTION_ROW_MS + B.RECORD_MS - 1 });
    assert.deepEqual([late.expired, late.kept, late.waiting, late.deferred], [0, 0, 3, true], 'REGRESSION: a pass that tried nothing reads as healthy (review3 #2)');
    assert.deepEqual(said('backup.retention_failed'), []);
    // A row started with just its worst case and its record left, whose failing remove overruns its bound (the harness's
    // survivor: the gate's time check): no time for the day's read and its record — neither asked; at its bound, both.
    for (const [charge, saidNow] of [[2 * S.STORE_TIMEOUT_MS + 1, false], [2 * S.STORE_TIMEOUT_MS, true]]) {   // the refused delete: one call
        const over = await pass([], { deadline: B.RETENTION_ROW_MS + B.RECORD_MS, charge });
        assert.deepEqual([over.expired, over.kept, over.waiting], [0, 1, 2]);
        assert.equal(G.ops.filter((o) => o.kind === 'select' && o.table === 'audit_log').length, saidNow ? 1 : 0, `REGRESSION: the day's retention_failed read asked with ${B.RETENTION_ROW_MS + B.RECORD_MS - charge} ms left`);
        assert.equal(said('backup.retention_failed').length, saidNow ? 1 : 0, `REGRESSION: retention_failed written with ${B.RETENTION_ROW_MS + B.RECORD_MS - charge} ms left — less than its read and record`);
    }
    // The org's pass: kept counted, nothing deleted — the org failed, so the run is a 500.
    const st = fakeStore({ failOn: 'DeleteObjectCommand' });
    useStore(st);
    for (const r of rows) st.objects.set(r.objectKey, '{}');
    const base = retentionRows(rows);
    G.rows = (op) => (op.table === 'backup_schedule' ? [{ ...SCHED, notifyOnFailure: '' }] : op.table === 'audit_log' ? [] : base(op));
    const out = await B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: false });
    assert.equal(out.counts.kept, 3);
    assert.ok(B.COUNT_KEYS.includes('kept'));
    assert.match(String(out.failure?.message), /3 backup files .* would not be removed/, 'REGRESSION: retention stopped deleting and the run answers 200');
});

test('BS23 a failure the run had no time to mail is mailed on the org\'s next visit, first, once — marked before its mail, its slot and try read from its own audit row; the read oldest first, as many as the time can mark and mail (review2 #2, review3 #3, #5) — RUN', async () => {
    useStore(fakeStore());
    const slotId = S.slotBackupId('org_a', SLOT);
    const pending = [
        { id: 'audit_p1', entityId: slotId, detail: 'Did not finish within 15 minutes · started 2026-12-08 03:00 UTC · attempt 1 of 3 · failure mail queued' },
        { id: 'audit_p2', entityId: slotId, detail: 'Failed: 2026-12-08T03:00Z slot · started 2026-12-08 03:30 UTC · attempt 3 of 3 · failure mail queued' },
        { id: 'audit_p3', entityId: 'bk_aaaaaaaaaaaaaaaaaaaaaaaa', detail: 'Did not finish within 15 minutes · started 2026-12-08 03:15 UTC · attempt 1 of 3 · failure mail queued' },
    ];
    // The fake answers the pending read by its own limit; each mail is put in G.ops where it goes, beside the marks.
    const byLimit = (op) => { const q = sqlOf(op); return pending.slice(0, q.params[q.params.length - 1]); };
    const markedAndMailed = (f) => async () => {
        const real = SE.emailTemplates.backupFailed;
        const calls = [];
        SE.emailTemplates.backupFailed = (d) => { calls.push(d); G.ops.push({ kind: 'mail', table: '', given: d }); return real(d); };
        try { await f(); } finally { SE.emailTemplates.backupFailed = real; }
        return calls;
    };
    G.ops = [];
    G.sql = true;
    const base = staleRows([]);
    G.rows = (op) => (op.table === 'audit_log' && op.kind === 'select' ? byLimit(op) : base(op));
    let out;
    const mails = await markedAndMailed(async () => { out = await B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: false }); })();
    G.sql = false;
    assert.deepEqual(mails.map((m) => [m.slotWhen, m.startedWhen, m.attempt, m.maxAttempts]), [
        ['2026-12-08 03:00 UTC', '2026-12-08 03:00 UTC', 1, B.MAX_ATTEMPTS],
        ['2026-12-08 03:00 UTC', '2026-12-08 03:30 UTC', 3, B.MAX_ATTEMPTS],
        [null, '2026-12-08 03:15 UTC', 1, B.MAX_ATTEMPTS],
    ], 'REGRESSION: a failure not mailed is never mailed');
    assert.deepEqual(said('backup.failure_mailed').map((g) => [g.entityType, g.entityId]), [['audit', 'audit_p1'], ['audit', 'audit_p2'], ['audit', 'audit_p3']], 'each marked once, by its audit row');
    assert.deepEqual(said('backup.failure_mailed').map((g) => g.detail), ['03:00', '03:30', '03:15'].map((hm) => `Failure mail tried — the failure of 2026-12-08 ${hm} UTC`));
    // Each mark before its mail (review3 #3): a mark that is lost can never send the mail again.
    const steps = G.ops.filter((o) => o.kind === 'mail' || (o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'backup.failure_mailed')).map((o) => o.kind);
    assert.deepEqual(steps, ['insert', 'mail', 'insert', 'mail', 'insert', 'mail'], 'REGRESSION: a mail sent before its mark is written');
    assert.ok(B.COUNT_KEYS.includes('mailedLater') && Number.isInteger(out.counts.mailedLater), 'counted');
    // The read: this org's failed rows marked not mailed, none marked since — its own org in the subquery too; oldest
    // first, as many as the time left can mark and mail (review3 #5).
    const ops = G.ops.filter((o) => o.kind === 'select' && o.table === 'audit_log');
    assert.equal(ops.length, 1);
    const q = ops[0].sql();
    assert.ok(q.text.includes('"audit_log"."org_id" = $1') && q.text.includes('"audit_log"."action" = $2') && q.text.includes('"audit_log"."detail" like $3'), q.text);
    assert.ok(q.text.includes('not exists (select 1 from "audit_log" as "mailed" where "mailed"."org_id" = $4 and "mailed"."action" = $5 and "mailed"."entity_id" = "audit_log"."id")'), q.text);
    assert.match(q.text, /order by "audit_log"\."timestamp" asc limit \$6$/, 'REGRESSION: the pending read is unbounded, or newest first');
    assert.deepEqual(q.params, ['org_a', 'backup.failed', '% · failure mail queued', 'org_a', 'backup.failure_mailed', B.SWEEP_CAP]);
    assert.deepEqual(orgGaps(q.text, q.params, TENANTS, 'org_a'), [], 'held to the org, the subquery too');
    // Time to mark and mail one: the read asks one, one marked, one mailed.
    G.ops = [];
    G.sql = true;
    const one = await markedAndMailed(async () => { await B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: false, deadline: B.DB_STEP_MS + B.RECORD_MS + B.MAIL_MS + 10, clock: () => 0 }); })();
    G.sql = false;
    const oneRead = G.ops.find((o) => o.kind === 'select' && o.table === 'audit_log').sql();
    assert.equal(oneRead.params[oneRead.params.length - 1], 1, 'REGRESSION: the pending read takes more than the time left can mark and mail (review3 #5)');
    assert.equal(one.length, 1);
    assert.deepEqual(said('backup.failure_mailed').map((g) => g.entityId), ['audit_p1'], 'the oldest');
    // A schedule with no address reads none; a run without the time for one mark and mail reads none.
    for (const [sched, deadline] of [[{ ...SCHED, notifyOnFailure: '' }, Infinity], [SCHED, B.DB_STEP_MS + B.MAIL_MS + B.RECORD_MS - 1]]) {
        G.ops = [];
        G.rows = (op) => (op.table === 'backup_schedule' ? [sched] : op.table === 'audit_log' ? pending : []);
        await B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: false, deadline, clock: () => 0 });
        assert.equal(G.ops.filter((o) => o.table === 'audit_log' && o.kind === 'select').length, 0);
    }
    // First on the visit (review3 #5): the pending read before the sweep's write and the slot's claim.
    G.ops = [];
    G.sql = true;
    const stale = [{ id: 'bk_aaaaaaaaaaaaaaaaaaaaaaab', type: 'manual', attempts: null, createdAt: '2026-12-08 02:00:00' }];
    const withStale = staleRows(stale);
    G.rows = (op) => (op.table === 'audit_log' && op.kind === 'select' ? byLimit(op) : op.kind === 'insert' && op.table === 'backups' ? [{ id: slotId, attempts: 1 }] : withStale(op));
    await markedAndMailed(async () => { await B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: true }); })();
    G.sql = false;
    const at = (pred) => G.ops.findIndex(pred);
    const readAt = at((o) => o.kind === 'select' && o.table === 'audit_log');
    const sweepAt = at((o) => o.kind === 'update' && o.table === 'backups');
    const claimAt = at((o) => o.kind === 'insert' && o.table === 'backups');
    assert.ok(readAt >= 0 && sweepAt >= 0 && claimAt >= 0 && readAt < sweepAt && readAt < claimAt, `REGRESSION: the pending mail waits behind the sweep or the claim — read ${readAt}, sweep ${sweepAt}, claim ${claimAt}`);
});

test('BS24 the orgs a run visits: a due slot not yet taken first, then the oldest newest snapshot, none first — a deferred Daily org ahead of a Weekly one not due (review2 #3); of two with a snapshot, the older first, due or not (review3 #4) — RUN', async () => {
    const now = new Date('2026-12-08T04:00:00Z');   // a Tuesday; the Weekly orgs' slot was Wednesday 2 Dec 03:00
    G.execute = () => [
        { org_id: 'org_d', data: true, last_at: '2026-12-07 03:00:05.12', frequency: 'Daily', weekday: null, time_utc: '03:00' },
        { org_id: 'org_e', data: true, last_at: '2026-12-06 03:00:07', frequency: 'Daily', weekday: null, time_utc: '03:00' },
        { org_id: 'org_n', data: true, last_at: null, frequency: null, weekday: null, time_utc: null },
        { org_id: 'org_w', data: true, last_at: '2026-12-03 03:00:00', frequency: 'Weekly', weekday: 3, time_utc: '03:00' },
        { org_id: 'org_v', data: true, last_at: '2026-12-02 05:00:00', frequency: 'Weekly', weekday: 3, time_utc: '03:00' },
        { org_id: 'org_x', data: false, last_at: null, frequency: null, weekday: null, time_utc: null },
    ];
    try {
        const order = await B.orgsToVisit(null, now);
        assert.deepEqual(order.map((o) => [o.orgId, o.due]), [['org_n', true], ['org_e', true], ['org_d', true], ['org_x', false], ['org_v', false], ['org_w', false]],
            'REGRESSION: a due Daily org waits behind a Weekly one that is not due, or of two with a snapshot the newer goes first');
    } finally { G.execute = null; }
});

test('BS25 retention runs on a visit whose slot was already taken — an org a pass left is swept on the next visit (review2 #6) — RUN', async () => {
    const st = fakeStore();
    useStore(st);
    const OLD_ROW = { id: 'bk_000000000000000000000001', objectKey: 'backups/org_a/bk_000000000000000000000001.json', createdAt: '2026-10-01 03:00:00' };
    st.objects.set(OLD_ROW.objectKey, '{}');
    G.ops = [];
    G.sql = true;
    G.rows = (op) => {
        if (op.table === 'backup_schedule') return [{ ...SCHED, notifyOnFailure: '' }];
        if (op.table !== 'backups') return [];
        const q = sqlOf(op);
        if (op.kind === 'delete') return [{ id: OLD_ROW.id }];
        if (q.params.includes('running') && q.text.includes('interval \'15 minutes\'')) return [];                 // the sweep: none stale
        if (Object.keys(op.fields || {}).join() === 'createdAt') return [{ createdAt: '2026-12-08 03:00:04' }];  // the slot: taken
        if (q.params.includes('ready')) return [{ id: 'bk_000000000000000000000002' }];                        // the newest stored
        if (q.text.includes('make_interval')) return [OLD_ROW];
        return [];
    };
    const out = await B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: true });
    G.sql = false;
    assert.equal(out.counts.due, 0, 'the slot was taken');
    assert.equal(out.counts.expired, 1, 'REGRESSION: retention waits for the next slot due');
    assert.equal(st.objects.has(OLD_ROW.objectKey), false);
    assert.equal(said('backup.expired').length, 1);
    assert.equal(out.counts.retentionDeferred, 0, 'a pass that ran is not deferred (review4 #5)');
    // Reached with one millisecond less than a row's worst case and its record: deferred and counted — and an org whose
    // oldest row is more than a day past retention (overdue, from orgsToVisit) fails, so the heartbeat shows it (review4 #1, #5).
    for (const overdue of [false, true]) {
        st.objects.set(OLD_ROW.objectKey, '{}');
        G.ops = [];
        G.sql = true;
        const late = await B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: true, overdue, deadline: B.RETENTION_ROW_MS + B.RECORD_MS - 1, clock: () => 0 });
        G.sql = false;
        assert.deepEqual([late.counts.expired, late.counts.retentionDeferred, late.counts.retentionWaiting], [0, 1, 1], JSON.stringify(late.counts));
        assert.equal(st.objects.has(OLD_ROW.objectKey), true);
        assert.equal(late.failure?.message ?? null, overdue ? 'retention: a backup more than a day past retention waits — this run had no time for it' : null,
            'REGRESSION (review4 #1): a backlog more than a day old that no run has time for reads as healthy — or one under a day fails');
    }
});

test('BS26 "the newest stored ready snapshot" retention keeps: ready, not a restore\'s row, a stored file — never an import row newer than it (review2 #8) — RUN', async () => {
    const st = fakeStore();
    useStore(st);
    const MANUAL = { id: 'bk_00000000000000000000000d', objectKey: 'backups/org_a/bk_00000000000000000000000d.json', createdAt: '2026-10-01 03:00:00' };
    const IMPORT = { id: 'bk_00000000000000000000000e', objectKey: null, createdAt: '2026-10-02 03:00:00' };
    st.objects.set(MANUAL.objectKey, '{}');
    G.ops = [];
    G.sql = true;
    G.rows = (op) => {
        if (op.table !== 'backups') return [];
        if (op.kind === 'delete') return [{ id: sqlOf(op).params[0] }];
        const q = sqlOf(op);
        if (q.text.includes('make_interval')) return [MANUAL, IMPORT];
        // The newest read, answered by its WHERE: the import row is newer — the manual one only for the read that leaves imports and fileless rows out.
        const keeps = q.text.includes('"backups"."type" <> $') && q.params.includes('import') && q.text.includes('"backups"."object_key" is not null') && q.params.includes('ready');
        return [{ id: keeps ? MANUAL.id : IMPORT.id }];
    };
    const r = await B.sweepRetention('org_a', 30);
    G.sql = false;
    assert.equal(st.objects.has(MANUAL.objectKey), true, 'REGRESSION: the org\'s only stored snapshot deleted — an import row read as the newest');
    assert.equal(r.expired, 1, 'the import row ages out');
    const newest = G.ops.find((o) => o.kind === 'select' && o.table === 'backups').sql();
    assert.match(newest.text, /where \("backups"\."org_id" = \$1 and "backups"\."status" = \$2 and "backups"\."type" <> \$3 and "backups"\."object_key" is not null and "backups"\."created_at" >= localtimestamp - interval '90 days'\) order by "backups"\."created_at" desc limit \$4$/, 'the newest kept only while younger than 90 days (§0.341)');
    assert.deepEqual(newest.params, ['org_a', 'ready', 'import', 1]);
});

// ── the third review (review4d3) ───────────────────────────────────────────────────────────────────────────────────────
// One org's pass on a clock, each step taking its whole allowance: a statement DB_STEP_MS, an audit row RECORD_MS (its
// delivery inside it), a mail MAIL_MS (the org's name inside it), a claim SNAPSHOT_MS (its reads, put and settle inside
// it — or, when the snapshot fails, the failed row's update in the batch with its audit row; `snapMs` a quicker one), each
// store call STORE_TIMEOUT_MS. `snapshot`: 'put' refuses the file, 'settle' answers the row's settle with no row after a
// stored put (the file's cleanup then charged by its store calls), 'settleThrow' throws from it (the file kept — review6
// #1). `retentionDays`: the schedule's as saved (45 cannot be read — review6 #3). Answers each statement by its SQL.
function slowOrg({ pending = 0, stale = 0, old: oldCount = 0, failDeletes = false, snapshot = 'ok', snapMs = B.SNAPSHOT_MS, retentionDays = 30 } = {}) {
    let t = 0, inSnap = false, owed = false;
    const st = fakeStore(failDeletes ? { failOn: 'DeleteObjectCommand' } : {});
    const oldRows = old(oldCount);
    for (const r of oldRows) st.objects.set(r.objectKey, '{}');
    const send = st.client.send;
    st.client.send = async (cmd, o) => {
        if (inSnap && snapshot === 'put' && cmd.constructor.name === 'PutObjectCommand') { inSnap = false; owed = true; throw Object.assign(new Error('TEST put refused'), { name: 'InternalError' }); }
        if (!inSnap) t += S.STORE_TIMEOUT_MS;
        return send(cmd, o);
    };
    useStore(st);
    const pendingRows = Array.from({ length: pending }, (_, i) => ({ id: `audit_p${i}`, entityId: 'bk_aaaaaaaaaaaaaaaaaaaaaaaa', detail: `Did not finish within 15 minutes · started 2026-12-08 03:0${i} UTC · attempt 1 of 3 · failure mail queued` }));
    const staleRowsOf = Array.from({ length: stale }, (_, i) => ({ id: `bk_${String(i).padStart(24, 'c')}`, type: 'scheduled', attempts: 1, createdAt: '2026-12-08 02:00:00' }));
    const BIG = new Set(['backups', 'backup_schedule', 'audit_log']);
    const rows = (op) => {
        if (inSnap) {
            if (op.kind === 'update' && op.table === 'backups') {
                inSnap = false;
                if (snapshot === 'settle') { owed = true; return []; }
                if (snapshot === 'settleThrow') { owed = true; throw new Error('TEST settle refused'); }
                return [{ id: 'bk_settled', status: 'ready' }];
            }
            return [];
        }
        // A mail's org name: its read takes its whole bound (orgNameWithin's IDENTITY_TIMEOUT_MS), charged apart from
        // MAIL_MS (review5 #5).
        if (op.table === 'settings') { t += B.IDENTITY_TIMEOUT_MS; return []; }
        if (!BIG.has(op.table)) return [];   // the audit destinations: inside the record's allowance
        const q = sqlOf(op);
        if (op.kind === 'insert' && op.table === 'backups') { t += snapMs; inSnap = true; return [{ id: S.slotBackupId('org_a', SLOT), attempts: 1, createdAt: '2026-12-08 04:00:01' }]; }
        // The failed snapshot's row, set failed in the batch with its audit row: the snapshot's allowance holds it.
        if (owed && op.kind === 'update' && op.table === 'backups') { owed = false; return [{ id: S.slotBackupId('org_a', SLOT) }]; }
        t += op.kind === 'insert' && op.table === 'audit_log' ? B.RECORD_MS : B.DB_STEP_MS;
        if (op.table === 'backup_schedule') return [{ ...SCHED, retentionDays }];
        const fields = Object.keys(op.fields || {});
        if (op.table === 'audit_log') return op.kind === 'select' && fields.includes('entityId') ? pendingRows.slice(0, q.params[q.params.length - 1]) : [];
        if (op.kind === 'update') return staleRowsOf.filter((r) => q.params.includes(r.id)).map((r) => ({ id: r.id }));
        if (op.kind === 'delete') return [{ id: q.params[0] }];
        if (fields.includes('attempts') && q.params.includes('running')) return staleRowsOf.slice(0, q.params[q.params.length - 1]);
        if (fields.join() === 'id') return [{ id: 'bk_ffffffffffffffffffffffff' }];   // the newest stored
        if (fields.includes('objectKey')) return oldRows;
        return [];                                                                     // the due read: none — due
    };
    const mailing = SE.emailTemplates.backupFailed;
    return {
        clock: () => t, rows, tick: (ms) => { t += ms; }, store: st,
        async run(f) {
            const real = SE.emailTemplates.backupFailed;
            SE.emailTemplates.backupFailed = (d) => { t += B.MAIL_TIMEOUT_MS; return mailing(d); };   // the send: its whole bound
            G.sql = true;
            try { return await f(); } finally { SE.emailTemplates.backupFailed = real; G.sql = false; }
        },
    };
}

test('BS27 the run\'s time (review3 #1, #6): the budget, the finish stamp and a start stamp fit inside Netlify\'s 30 s; an org started with any time from its ceiling to the whole budget never ends past the deadline — the steps before the due read keep its time; a run counts from the handler\'s entry and leaves an org it has no ceiling for untouched — RUN', async () => {
    assert.equal(B.HARD_LIMIT_MS, 30_000);
    assert.equal(B.BUDGET_MS, 25_000);
    // What each allowance is made of (review5 #5): a constant that no longer covers its parts fails here.
    const { DELIVERY_TIMEOUT_MS } = await import(new URL('netlify/functions/_auditPayload.mjs', ROOT).href);
    assert.equal(B.MAIL_MS, B.IDENTITY_TIMEOUT_MS + B.MAIL_TIMEOUT_MS, 'a mail: the org\'s name, then the send');
    assert.equal(B.RECORD_MS, 3 * B.DB_STEP_MS + DELIVERY_TIMEOUT_MS, 'an audit row: its insert, the destinations\' read, their delivery and its record');
    assert.equal(B.SNAPSHOT_MS, 4 * B.DB_STEP_MS + S.STORE_TIMEOUT_MS, 'a snapshot: the claim, the read, the put, the settle');
    assert.equal(B.RETENTION_ROW_MS, 2 * S.STORE_TIMEOUT_MS + B.DB_STEP_MS, 'a retention row: the file\'s delete and its check, the row\'s delete');
    assert.ok(B.BUDGET_MS + B.HEARTBEAT_MS + B.DB_STEP_MS <= B.HARD_LIMIT_MS, 'REGRESSION: the budget, the finish stamp and a start stamp pass 30 s');
    assert.equal(B.BUDGET_MS - B.SNAPSHOT_MS - B.RECORD_MS, 8_000, 'claims start in the first 8 s — the header\'s arithmetic');
    const now = new Date('2026-12-08T04:00:00Z');
    // The reviewers' two: an org started at its ceiling with a stale row; one started with 15-16 s and a mail owed.
    for (const [shape, startLeft] of [[{ stale: 1 }, B.ORG_CEILING_MS], [{ pending: 1 }, 15_000], [{ pending: 1 }, 16_000]]) {
        const o = slowOrg(shape);
        G.ops = [];
        G.rows = o.rows;
        await o.run(() => B.backUpOrg('org_a', { now, data: true, deadline: startLeft, clock: o.clock }));
        assert.ok(o.clock() <= startLeft, `REGRESSION (review3 #1): ${JSON.stringify(shape)} from ${startLeft} ms left ends ${o.clock() - startLeft} ms past the deadline`);
    }
    // Every start from the ceiling to the whole budget, every shape of work.
    // The failing snapshots too (review4 #3): its put refused; its settle refused after a stored put, the file's cleanup then
    // bounded by cleanupBy — each with a stale row to say and an address to mail (SCHED's), and each without, so the claim
    // is reached; a quick snapshot whose stored file's cleanup fits.
    const SHAPES = [{}, { pending: 3 }, { stale: 2 }, { old: 3 }, { old: 3, failDeletes: true }, { pending: 2, stale: 2, old: 3 },
        { stale: 1, snapshot: 'put' }, { stale: 1, snapshot: 'settle' }, { snapshot: 'put' }, { snapshot: 'settle' },
        { pending: 1, old: 2, snapshot: 'settle' }, { snapshot: 'settle', snapMs: 2 * B.DB_STEP_MS }, { stale: 1, snapshot: 'settle', snapMs: 2 * B.DB_STEP_MS },
        // A settle that threw (review6 #1): its file kept; a retention that cannot be read, said on a due visit (review6 #3).
        { snapshot: 'settleThrow' }, { stale: 1, snapshot: 'settleThrow', snapMs: 2 * B.DB_STEP_MS },
        { retentionDays: 45 }, { retentionDays: 45, stale: 1 }];
    const failedAt = new Set();
    let cleaned = 0, skippedSaid = 0;
    for (const data of [true, false]) {
        for (let startLeft = B.ORG_CEILING_MS; startLeft <= B.BUDGET_MS; startLeft += 250) {
            for (const shape of SHAPES) {
                const o = slowOrg(shape);
                G.ops = [];
                G.rows = o.rows;
                const out = await o.run(() => B.backUpOrg('org_a', { now, data, deadline: startLeft, clock: o.clock }));
                assert.ok(o.clock() <= startLeft, `REGRESSION: data ${data}, ${JSON.stringify(shape)} from ${startLeft} ms left ends ${o.clock() - startLeft} ms past the deadline`);
                if (shape.snapshot && out.counts.failed) failedAt.add(shape.snapshot);
                if (shape.snapshot === 'settle' && out.counts.failed && o.store.calls.some((c) => c.kind === 'DeleteObjectCommand')) cleaned++;
                if (shape.snapshot === 'settleThrow') assert.equal(o.store.calls.filter((c) => c.kind === 'DeleteObjectCommand').length, 0, 'REGRESSION (review6 #1): a file a thrown settle may name, removed');
                if (shape.retentionDays === 45) skippedSaid += said('backup.retention_skipped').length;
            }
        }
    }
    assert.deepEqual([...failedAt].sort(), ['put', 'settle', 'settleThrow'], 'each failing snapshot reached at some start — timed, not skipped');
    assert.ok(skippedSaid > 0, 'an unreadable retention said at some start — its record timed too');
    assert.ok(cleaned > 0, 'a failed snapshot\'s stored file removed at some start — its cleanup timed too');
    // The claim's gate (review4 #3): one millisecond short of a snapshot's worst case and its failure's record, refused.
    for (const [deadline, claims] of [[B.SNAPSHOT_MS + B.RECORD_MS - 1, 0], [B.SNAPSHOT_MS + B.RECORD_MS, 1]]) {
        const o = slowOrg({});
        G.ops = [];
        G.rows = o.rows;
        const out = await o.run(() => B.backUpOrg('org_a', { now, data: true, deadline, clock: () => 0 }));
        assert.equal(G.ops.filter((op) => op.kind === 'insert' && op.table === 'backups').length, claims, `REGRESSION (review4 #3): with ${deadline} ms left the slot is ${claims ? 'not ' : ''}claimed`);
        assert.equal(out.counts.snapshotDeferred, 1 - claims);
    }
    // A run: counted from \`started\` (the caller's — since §0.341 the signed tick); the orgs' read, then org_a's pass; org_b is reached with less
    // than its ceiling left — deferred, not one statement of its own.
    const o = slowOrg({ pending: 1 });
    G.ops = [];
    G.rows = o.rows;
    const started = 0;
    o.tick(B.DB_STEP_MS);   // a statement after the run's start, before runBackups is reached
    let read = 0;
    G.execute = () => { read++; o.tick(B.DB_STEP_MS); return [{ org_id: 'org_a', data: true, last_at: null }, { org_id: 'org_b', data: true, last_at: null }]; };
    let res;
    try { res = await o.run(() => B.runBackups({ now, orgIds: null, clock: o.clock, started })); } finally { G.execute = null; }
    const body = JSON.parse(res.body);
    assert.equal(read, 1);
    assert.deepEqual([body.visited, body.deferred], [1, 1], res.body);
    assert.equal(G.ops.filter((op) => op.table === 'backup_schedule').length, 1, 'REGRESSION: an org started with less than its ceiling left');
    assert.ok(o.clock() <= started + B.BUDGET_MS, `the run ends ${o.clock() - B.BUDGET_MS} ms past its budget`);
    // Counted from `started`, not from the call (review4 #4): a run that reaches runBackups 16 s after its entry has
    // 25 - 16 - 1 = 8 s left after the orgs' read — under the ceiling — and starts no org; counted from the call it would.
    const late = slowOrg({ pending: 1 });
    G.ops = [];
    G.rows = late.rows;
    late.tick(16_000);
    G.execute = () => { late.tick(B.DB_STEP_MS); return [{ org_id: 'org_a', data: true, last_at: null }, { org_id: 'org_b', data: true, last_at: null }]; };
    let lateRes;
    try { lateRes = await late.run(() => B.runBackups({ now, orgIds: null, clock: late.clock, started: 0 })); } finally { G.execute = null; }
    const lateBody = JSON.parse(lateRes.body);
    assert.deepEqual([lateBody.visited, lateBody.deferred], [0, 2], `REGRESSION (review4 #4): the run's deadline counts from the call, not from \`started\` — ${lateRes.body}`);
    assert.equal(G.ops.filter((op) => op.table === 'backup_schedule').length, 0);
    // Since §0.341 (D-4) the background hands the run the signed tick: its time counts from the tick (BS51 pins the line).
    const src = readFileSync(new URL('netlify/functions/backup-runs-background.mjs', ROOT), 'utf8');
    assert.ok(src.includes('const run = async () => runBackups({ started: tick.atMs, budgetMs: BACKGROUND_BUDGET_MS, putTimeoutMs: STORE_PUT_TIMEOUT_MS });'), 'REGRESSION (review3 #6): the deadline counts from after the start stamp');
});

test('BS28 a failure\'s row and a mail\'s mark are written by an insert that throws (review3 #3): a mark not written sends no mail and fails the org; a failure\'s row not written fails the org and the run — RUN', async () => {
    useStore(fakeStore());
    const slotId = S.slotBackupId('org_a', SLOT);
    const pending = [{ id: 'audit_p1', entityId: slotId, detail: 'Did not finish within 15 minutes · started 2026-12-08 03:00 UTC · attempt 1 of 3 · failure mail queued' }];
    const base = staleRows([]);
    const refusing = (action, rows) => (op) => {
        if (op.kind === 'insert' && op.table === 'audit_log' && op.given?.action === action) throw new Error('TEST audit insert down');
        return rows(op);
    };
    // The mark: refused — the org fails, nothing mailed, the row still unmarked for the next visit.
    G.ops = [];
    G.rows = refusing('backup.failure_mailed', (op) => (op.table === 'audit_log' && op.kind === 'select' ? pending : base(op)));
    const mails = await mailsOf(async () => {
        await assert.rejects(B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: false }), /TEST audit insert down/, 'REGRESSION: a lost mark is swallowed — the mail sent again on every visit');
    })();
    assert.deepEqual(mails, [], 'REGRESSION: the mail went before its mark');
    // The failure's row (the mail's queue, the run with no time to mail it): refused — the org fails, the run a 500.
    let t = 0;
    const clock = () => t;
    G.ops = [];
    G.rows = refusing('backup.failed', staleRows([{ id: slotId, type: 'scheduled', attempts: 1, createdAt: '2026-12-08 03:00:02' }]));
    await assert.rejects(B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: false, deadline: 2 * B.DB_STEP_MS + B.RECORD_MS + 10, clock }), /TEST audit insert down/,
        'REGRESSION: a failure no run will mail is lost without a word');
    G.execute = () => [{ org_id: 'org_a', data: false, last_at: null }];
    let res;
    try { res = await B.runBackups({ now: new Date('2026-12-08T04:00:00Z'), orgIds: null }); } finally { G.execute = null; }
    assert.equal(res.statusCode, 500, res.body);
    assert.equal(JSON.parse(res.body).orgsFailed, 1);

    // One batch (review4 #2): a failed row and its audit row — the queue its mail is read from — are written together.
    // The batch here holds its writes until every one has landed, as the database's does: a batch that fails writes none,
    // so no row is left failed without its record (each stays running for the next sweep), and nothing is mailed.
    const { db } = await import(new URL('db/index.js', ROOT).href);
    const realBatch = db.batch;
    let open = null;
    const landed = [], outside = [];
    db.batch = async (list) => { G.ops.push({ kind: 'batch', table: '' }); open = []; try { const r = await Promise.all(list); landed.push(...open); return r; } finally { open = null; } };
    const failWrites = (rows, refuse = () => false) => (op) => {
        const setFailed = op.kind === 'update' && op.table === 'backups' && op.given?.status === 'failed';
        const saidFailed = op.kind === 'insert' && op.table === 'audit_log' && op.given?.action === 'backup.failed';
        if (setFailed || saidFailed) (open || outside).push(op);
        if (refuse(op)) throw new Error('TEST audit insert down');
        return rows(op);
    };
    const now = new Date('2026-12-08T04:00:00Z');
    const two = [{ id: slotId, type: 'scheduled', attempts: 1, createdAt: '2026-12-08 03:00:02' }, { id: 'bk_aaaaaaaaaaaaaaaaaaaaaaaa', type: 'manual', attempts: null, createdAt: '2026-12-08 03:01:00' }];
    // The claim's own failure: its settle refused, so the snapshot failed — the row set failed in the batch with its record.
    const claimRows = (op) => {
        if (op.kind === 'insert' && op.table === 'backups') return [{ id: slotId, attempts: 2, createdAt: '2026-12-08 04:00:01' }];
        if (op.kind === 'update' && op.given?.status === 'ready') throw new Error('TEST settle refused');
        if (op.kind === 'update' && op.given?.status === 'failed') return [{ id: slotId }];   // still running: set failed
        return staleRows([])(op);
    };
    try {
        for (const [what, rows, data] of [['the sweep', staleRows(two), false], ['the claim', claimRows, true]]) {
            let n = 0;
            landed.length = 0;
            outside.length = 0;
            G.ops = [];
            G.rows = failWrites(rows, (op) => op.kind === 'insert' && op.given?.action === 'backup.failed' && ++n === (data ? 1 : 2));
            const refusedMails = await mailsOf(async () => { await assert.rejects(B.backUpOrg('org_a', { now, data }), /TEST audit insert down/); })();
            assert.deepEqual([landed.length, outside.length, refusedMails.length], [0, 0, 0], `REGRESSION (review4 #2): ${what} sets a row failed, or says it, outside the batch that failed — or mails it`);
            G.ops = [];
            G.rows = failWrites(rows);
            let out;
            const sentMails = await mailsOf(async () => { out = await B.backUpOrg('org_a', { now, data }); })();
            assert.deepEqual(landed.map((op) => (op.kind === 'update' ? 'failed' : op.given.entityId)), data ? ['failed', slotId] : ['failed', slotId, 'bk_aaaaaaaaaaaaaaaaaaaaaaaa'], `${what}: the rows set failed and said in one batch`);
            assert.deepEqual(outside, [], `REGRESSION (review4 #2): ${what} sets a row failed, or says it, outside a batch`);
            assert.equal(sentMails.length, 1, `${what}: the scheduled row's queued mail sent once its batch landed`);
            assert.equal(data ? out.counts.failed : out.counts.swept, data ? 1 : 2);
        }
    } finally { db.batch = realBatch; }
});

test('BS28b a failure is said and mailed only for the rows its update set (review6 #1): a guard in the same batch refuses it whole when the update set fewer than it names — nothing set, said or mailed; the claim whose settle threw (it may have landed) keeps its file and is no failure — RUN', async () => {
    const st = fakeStore();
    useStore(st);
    const slotId = S.slotBackupId('org_a', SLOT);
    const now = new Date('2026-12-08T04:00:00Z');
    const two = [{ id: slotId, type: 'scheduled', attempts: 1, createdAt: '2026-12-08 03:00:02' }, { id: 'bk_aaaaaaaaaaaaaaaaaaaaaaaa', type: 'manual', attempts: null, createdAt: '2026-12-08 03:01:00' }];
    // The guard as Postgres answers it: a division by zero when the rows failed are fewer than the ids — drizzle's error
    // carrying the code on its cause.
    const GUARD = '1 / (case when count(*) = ';
    const refusing = (op) => { if (sqlOf(op).text.includes(GUARD)) throw Object.assign(new Error('Failed query'), { cause: Object.assign(new Error('division by zero'), { code: '22012' }) }); return []; };
    const warned = [];
    const realWarn = console.warn;
    console.warn = (...a) => { warned.push(a.map(String).join(' ')); };
    G.sql = true;
    try {
        await withHeldBatch(async (held) => {
            // The sweep: one of its two rows finished between the read and the update — the update sets one.
            const sweepRows = (op) => (op.kind === 'update' && op.table === 'backups' ? [{ id: slotId }] : staleRows(two)(op));
            for (const [what, rows, data] of [['the sweep', sweepRows, false],
                // The claim: its settle threw — and landed — so its row is no longer running and the update sets none.
                ['the claim', (op) => {
                    if (op.kind === 'insert' && op.table === 'backups') return [{ id: slotId, attempts: 1, createdAt: '2026-12-08 04:00:01' }];
                    if (op.kind === 'update' && op.given?.status === 'ready') throw new Error('TEST settle answer lost');
                    if (op.kind === 'update') return [];
                    return staleRows([])(op);
                }, true]]) {
                held.landed.length = 0;
                held.outside.length = 0;
                st.calls.length = 0;
                G.ops = [];
                G.rows = held.track(rows);
                G.execute = refusing;
                let out;
                const mails = await mailsOf(async () => { out = await B.backUpOrg('org_a', { now, data }); })();
                const guard = G.ops.find((o) => o.kind === 'execute' && sqlOf(o).text.includes(GUARD));
                assert.ok(guard, `${what}: the guard asked in the batch`);
                const q = sqlOf(guard);
                assert.ok(q.text.includes('"backups"."org_id" = $') && q.text.includes(`"backups"."status" = 'failed'`) && q.params.includes('org_a') && q.params.includes(data ? 1 : 2), `${what}: the guard counts this org's failed rows against the ids it names — ${q.text} ${JSON.stringify(q.params)}`);
                assert.deepEqual([held.landed.length, writesOf(held.outside).length, mails.length], [0, 0, 0], `REGRESSION (review6 #1): ${what} sets, says or mails a row its update did not set`);
                assert.equal(out.failure, null, `${what}: no failure of the org`);
                assert.deepEqual([out.counts.swept, out.counts.failed, out.counts.notMailed], [0, 0, 0]);
                assert.ok(warned.length > 0);
                if (data) {
                    assert.equal(st.calls.filter((c) => c.kind === 'DeleteObjectCommand').length, 0, 'REGRESSION (review6 #1): the file a landed settle names, removed');
                    assert.ok(st.objects.has(`backups/org_a/${slotId}.json`));
                }
            }
            // An error not the guard's still fails the org.
            G.ops = [];
            G.rows = held.track(staleRows(two));
            G.execute = () => { throw new Error('TEST guard down'); };
            await assert.rejects(B.backUpOrg('org_a', { now, data: false }), /TEST guard down/);
        });
    } finally { G.execute = null; G.sql = false; console.warn = realWarn; }
});

// ── the fourth review (review4d4) ──────────────────────────────────────────────────────────────────────────────────────
test('BS29 retention reaches every org over successive runs (review4 #1): orgsToVisit puts the orgs with a row past retention after the due ones, the oldest first; 40 orgs at a fixed cost a statement lose their old rows run by run, and while an org more than a day past retention is not reached the run is a 500 — RUN', async () => {
    // The order, by orgsToVisit alone. Now 8 Dec 12:00 UTC: 30 days back is 8 Nov 12:00, a day more 7 Nov 12:00.
    const now = new Date('2026-12-08T12:00:00Z');
    const row = (org_id, last_at, oldest_at, retention_days = 30, data = true) => ({ org_id, data, last_at, oldest_at, frequency: 'Daily', weekday: null, time_utc: '03:00', retention_days });
    G.ops = [];
    G.execute = () => [
        row('org_r', '2026-12-08 03:00:05', null),                           // nothing past retention
        row('org_p', '2026-12-08 03:00:09', '2026-11-08 11:00:00'),          // past it by an hour: not overdue
        row('org_q', '2026-12-08 03:00:01', '2026-10-01 03:00:00'),          // past it by two months: overdue
        row('org_d', '2026-12-07 03:00:00', '2026-10-01 03:00:00'),          // due — first, whatever it holds
        row('org_k', null, '2026-11-20 03:00:00', 7, false),                // only backups rows, kept 7 days: overdue
        row('org_s', '2026-12-08 03:00:02', '2026-10-01 03:00:00', 45),      // a retention it cannot read: 90 days (§0.341) — not past
        row('org_u', '2026-12-08 03:00:04', '2026-08-01 03:00:00', 45),      // a retention it cannot read, a row past 90 days: past, overdue
        row('org_t', '2026-12-08 03:00:03', '2026-11-20 03:00:00'),          // inside its 30 days
    ];
    try {
        const order = await B.orgsToVisit(null, now);
        assert.deepEqual(order.map((o) => [o.orgId, o.due, o.overdue]), [
            ['org_d', true, true], ['org_u', false, true], ['org_q', false, true], ['org_p', false, false], ['org_k', false, true], ['org_s', false, false], ['org_t', false, false], ['org_r', false, false],
        ], 'REGRESSION (review4 #1; §0.341 B-7): an org with a row past retention — at 90 days when its retention cannot be read — waits behind orgs with nothing to delete');
    } finally { G.execute = null; }

    // Many runs over 40 orgs, each statement 80 ms, each audit row 200 ms, each store call 100 ms (review4's probe2); none
    // due, each holding one row of 1 Oct, more than a day past its 30 days. A run reaches retention for the orgs its first
    // seconds allow; the next run starts with the orgs still holding theirs.
    const N = 40, STMT = 80, AUDIT = 200, STORE = 100;
    let t = 0;
    const orgs = Array.from({ length: N }, (_, i) => `org_${String(i).padStart(3, '0')}`);
    const oldOf = (org) => ({ id: 'bk_000000000000000000000001', objectKey: `backups/${org}/bk_000000000000000000000001.json`, createdAt: '2026-10-01 03:00:00' });
    const stored = new Set(orgs.map((o) => oldOf(o).objectKey));
    S.backupStoreSeam.sign = null;
    S.backupStoreSeam.client = { async send(cmd) {
        t += STORE;
        const kind = cmd.constructor.name, key = cmd.input.Key;
        if (kind === 'HeadObjectCommand') { if (!stored.has(key)) throw Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } }); return {}; }
        if (kind === 'DeleteObjectCommand') { stored.delete(key); return {}; }
        throw new Error(`unexpected ${kind}`);
    } };
    const deleted = new Set();
    G.execute = () => { t += STMT; return orgs.map((o, i) => row(o, `2026-12-08 03:00:${String(i % 60).padStart(2, '0')}`, deleted.has(o) ? null : '2026-10-01 03:00:00')); };
    G.rows = (op) => {
        const q = sqlOf(op);
        const org = q.params.find((p) => typeof p === 'string' && p.startsWith('org_'));
        t += op.kind === 'insert' && op.table === 'audit_log' ? AUDIT : STMT;
        if (op.table === 'backup_schedule') return [{ id: `sched_${org}`, orgId: org, frequency: 'Daily', timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '', weekday: null }];
        if (op.table !== 'backups') return [];
        const fields = Object.keys(op.fields || {});
        if (op.kind === 'delete') { deleted.add(org); return [{ id: q.params[0] }]; }
        if (op.kind === 'select' && fields.join() === 'createdAt') return [{ createdAt: '2026-12-08 03:00:05' }];   // the slot: taken
        if (op.kind === 'select' && fields.includes('attempts')) return [];                                          // the sweep: none stale
        if (op.kind === 'select' && fields.join() === 'id') return [{ id: 'bk_ffffffffffffffffffffffff' }];         // the newest stored
        if (op.kind === 'select' && fields.includes('objectKey')) return deleted.has(org) ? [] : [oldOf(org)];
        return [];
    };
    const runs = [];
    G.sql = true;
    try {
        for (let n = 1; n <= 15 && (deleted.size < N || runs[runs.length - 1]?.status !== 200); n++) {
            G.ops = [];
            t = 0;
            const started = t;
            t += STMT;   // the start stamp
            const before = N - deleted.size;
            const res = await B.runBackups({ now, clock: () => t, started });
            const body = JSON.parse(res.body);
            runs.push({ status: res.statusCode, failed: body.orgsFailed, before, left: N - deleted.size, endedAt: t - started });
        }
    } finally { G.sql = false; G.execute = null; S.backupStoreSeam.client = null; }
    assert.equal(deleted.size, N, `REGRESSION (review4 #1): orgs late in the order never age out — ${JSON.stringify(runs)}`);
    assert.ok(runs.length >= 3, `more than two runs' first seconds needed — the case the order is for: ${JSON.stringify(runs)}`);
    for (const r of runs) {
        assert.ok(r.endedAt <= B.BUDGET_MS, `a run ends ${r.endedAt} ms after its entry`);
        if (r.before) assert.ok(r.left < r.before, `REGRESSION (review4 #1): a run cleared no org's retention — ${JSON.stringify(runs)}`);
        // Every org still holding its row after the run, more than a day past retention, was not reached: each a failed org.
        assert.equal(r.failed, r.left, `REGRESSION (review4 #1): a starved org's retention reads as healthy — ${JSON.stringify(r)}`);
        assert.equal(r.status, r.left ? 500 : 200, JSON.stringify(r));
    }

    // Not started for want of time: an org more than a day past retention fails; one less than a day past does not.
    G.ops = [];
    G.execute = () => [row('org_p', '2026-12-08 03:00:09', '2026-11-08 11:00:00'), row('org_q', '2026-12-08 03:00:01', '2026-10-01 03:00:00')];
    let late;
    try { late = await B.runBackups({ now, clock: () => 16_000, started: 0 }); } finally { G.execute = null; }
    const lb = JSON.parse(late.body);
    assert.deepEqual([late.statusCode, lb.visited, lb.deferred, lb.orgsFailed], [500, 0, 2, 1], late.body);
});

test('BS30 a download asked in a time zone that cannot be read is a 400 naming the zone — refused before anything is read, no link signed, no audit row written (the harness\'s survivor: zoneReadable) — RUN', async () => {
    const stored = { id: ID, orgId: 'org_a', type: 'manual', status: 'ready', objectKey: KEY, createdAt: '2026-12-07 03:00:00', stale: false, recordCount: 3, sizeBytes: 10 };
    S.backupStoreSeam.client = null;
    let signed = 0;
    S.backupStoreSeam.sign = async (_c, cmd) => { signed++; return `https://store.test/${cmd.input.Key}?sig`; };
    try {
        for (const [zone, status] of [['Not/AZone', 400], ['UTC', 200]]) {
            let res;
            signed = 0;
            G.ops = [];
            await ask(async (e, c) => (res = await backupHandler(e, c)), 'backup', { method: 'GET', qs: { id: ID, link: '1', zone },
                rows: (op) => (op.table === 'backups' ? [stored] : op.table === 'audit_log' ? [{ id: 'audit_1', orgId: 'org_a' }] : []) }, 'Admin');
            assert.equal(res.statusCode, status, `${zone}: ${res.body}`);
            if (status !== 400) { assert.equal(signed, 1, 'the readable zone: the link signed'); continue; }
            assert.equal(JSON.parse(res.body).field, 'zone', 'REGRESSION: an unreadable zone is not refused as the zone');
            assert.match(JSON.parse(res.body).error, /^The time zone .* could not be read — reload the page and try again\.$/);
            assert.equal(signed, 0, 'REGRESSION: a link signed for a zone the name cannot be built in');
            assert.equal(G.ops.filter((o) => o.kind === 'insert' && o.table === 'audit_log').length, 0, 'REGRESSION: a refused download recorded');
            assert.equal(G.ops.filter((o) => o.table === 'backups').length, 0, 'refused before the snapshot is read');
        }
    } finally { S.backupStoreSeam.sign = null; }
});

// ── the fifth review (review4d5) ───────────────────────────────────────────────────────────────────────────────────────
test('BS31 an org with work a run left — a stale running row, or a queued failure mail its schedule can send — is visited first, with the due ones (review5 #1); behind many orgs it is started and swept on the next run — RUN', async () => {
    const now = new Date('2026-12-08T12:00:00Z');
    const row = (org_id, last_at, { stale = false, queued = false, notify = '', schedule = true } = {}) => ({ org_id, data: true, last_at, oldest_at: null, stale, queued,
        ...(schedule ? { frequency: 'Daily', weekday: null, time_utc: '03:00', retention_days: 30, notify } : { frequency: null, weekday: null, time_utc: null, retention_days: null, notify: null }) });
    G.ops = [];
    G.execute = () => [
        row('org_a', '2026-12-08 03:00:01'),
        row('org_s', '2026-12-08 03:00:09', { stale: true }),                                  // a row left running
        row('org_m', '2026-12-08 03:00:08', { queued: true, notify: 'ops@example.com' }),      // a queued mail it can send
        row('org_n', '2026-12-08 03:00:02', { queued: true, notify: '' }),                     // queued, no address
        row('org_x', '2026-12-08 03:00:03', { queued: true, notify: 'not an address' }),       // queued, an address that reaches no one
        row('org_y', '2026-12-08 03:00:04', { queued: true, schedule: false }),                // queued, no schedule saved
    ];
    try {
        const order = await B.orgsToVisit(null, now);
        assert.deepEqual(order.map((o) => [o.orgId, o.pending]), [['org_m', true], ['org_s', true], ['org_a', false], ['org_n', false], ['org_x', false], ['org_y', false]],
            'REGRESSION (review5 #1): work a run left waits behind every org with nothing to do');
    } finally { G.execute = null; }

    // A run over 60 orgs with nothing to do, each statement 80 ms, each audit row 200 ms; org_zzz's slot row was left
    // running by a run Netlify ended — its newest snapshot the newest of all, so the plain order puts it last.
    const STMT = 80, AUDIT = 200;
    let t = 0;
    const orgs = [...Array.from({ length: 60 }, (_, i) => `org_${String(i).padStart(3, '0')}`), 'org_zzz'];
    const STUCK = { id: 'bk_dddddddddddddddddddddddd', type: 'scheduled', attempts: 1, createdAt: '2026-12-08 03:00:01' };
    G.execute = () => { t += STMT; return orgs.map((o, i) => row(o, o === 'org_zzz' ? '2026-12-08 03:00:59' : `2026-12-08 03:00:${String(i % 59).padStart(2, '0')}`, { stale: o === 'org_zzz' })); };
    G.rows = (op) => {
        const q = sqlOf(op);
        const org = q.params.find((p) => typeof p === 'string' && p.startsWith('org_'));
        t += op.kind === 'insert' && op.table === 'audit_log' ? AUDIT : STMT;
        if (op.table === 'backup_schedule') return [{ id: `sched_${org}`, orgId: org, frequency: 'Daily', timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '', weekday: null }];
        if (op.table !== 'backups') return [];
        const fields = Object.keys(op.fields || {});
        if (op.kind === 'update') return [{ id: STUCK.id }];
        if (op.kind === 'select' && fields.includes('attempts')) return org === 'org_zzz' ? [STUCK] : [];   // the sweep's read
        if (op.kind === 'select' && fields.join() === 'createdAt') return [{ createdAt: '2026-12-08 03:00:05' }];   // the slot: taken
        if (op.kind === 'select' && fields.join() === 'id') return [{ id: 'bk_ffffffffffffffffffffffff' }];
        return [];
    };
    G.ops = [];
    G.sql = true;
    let res;
    try { t = 0; t += STMT; res = await B.runBackups({ now, clock: () => t, started: 0 }); } finally { G.sql = false; G.execute = null; }
    const body = JSON.parse(res.body);
    assert.ok(body.deferred > 0, `the case: a run that cannot start every org — ${res.body}`);
    assert.equal(body.swept, 1, `REGRESSION (review5 #1): the row left running is not swept — ${res.body}`);
    const failed = G.ops.filter((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'backup.failed');
    assert.deepEqual(failed.map((o) => [o.given.orgId, o.given.entityId]), [['org_zzz', STUCK.id]]);
    const setFailed = G.ops.find((o) => o.kind === 'update' && o.table === 'backups' && o.given?.status === 'failed');
    assert.ok(setFailed && setFailed.sql().params.includes('org_zzz'));
});

test('BS32 a slot that used its last try is taken (review5 #2): the due read counts a failed scheduled row at MAX_ATTEMPTS as covering its slot — not due, nothing claimed; one under its tries is still due — RUN', async () => {
    useStore(fakeStore());
    const now = new Date('2026-12-08T04:00:00Z');
    for (const [attempts, due] of [[B.MAX_ATTEMPTS, 0], [B.MAX_ATTEMPTS - 1, 1]]) {
        G.ops = [];
        G.sql = true;
        G.rows = (op) => {
            if (op.table === 'backup_schedule') return [{ ...SCHED, notifyOnFailure: '' }];
            if (op.table !== 'backups' || op.kind !== 'select' || Object.keys(op.fields || {}).join() !== 'createdAt') return [];
            // The due read, answered by its WHERE: the slot's row failed at 03:40 on try `attempts` — covered only by the
            // clause that takes a row at its last try.
            const q = sqlOf(op);
            const m = /coalesce\("backups"\."attempts", 0\) >= \$(\d+)/.exec(q.text);
            return m && attempts >= q.params[Number(m[1]) - 1] ? [{ createdAt: '2026-12-08 03:40:00' }] : [];
        };
        let out;
        try { out = await B.backUpOrg('org_a', { now, data: true }); } finally { G.sql = false; }
        assert.equal(out.counts.due, due, `REGRESSION (review5 #2): a slot at try ${attempts} of ${B.MAX_ATTEMPTS} read as ${due ? 'taken' : 'due'}`);
        assert.equal(G.ops.filter((o) => o.kind === 'insert' && o.table === 'backups').length, due);
    }
});

test('BS33 retention\'s record is written by an insert that throws (review5 #3): a deletion whose audit row is not written fails the org and the run, what it deleted named in the function log — RUN', async () => {
    const st = fakeStore();
    useStore(st);
    const rows = old(2);
    for (const r of rows) st.objects.set(r.objectKey, '{}');
    const base = retentionRows(rows);
    G.rows = (op) => {
        if (op.kind === 'insert' && op.table === 'audit_log' && op.given?.action === 'backup.expired') throw new Error('TEST audit insert down');
        if (op.table === 'backup_schedule') return [{ ...SCHED, notifyOnFailure: '' }];
        if (op.kind === 'select' && Object.keys(op.fields || {}).includes('attempts')) return [];   // the sweep: none stale
        return base(op);
    };
    const logged = [];
    const realError = console.error;
    console.error = (...a) => { logged.push(a.map(String).join(' ')); };
    try {
        G.ops = [];
        await assert.rejects(B.sweepRetention('org_a', 30), /TEST audit insert down/, 'REGRESSION (review5 #3): a deletion unrecorded and the pass healthy');
        assert.deepEqual(rows.map((x) => st.objects.has(x.objectKey)), [false, false], 'the files went');
        assert.ok(logged.some((l) => l.includes('retention removed the files of 2026-10-01 03:00 UTC and 2026-10-02 03:00 UTC; their rows and record were not written')), `REGRESSION: what was removed is said nowhere — ${logged.join(' | ')}`);
        // The org's pass and the run: failed, a 500.
        for (const r of rows) st.objects.set(r.objectKey, '{}');
        G.ops = [];
        G.execute = () => [{ org_id: 'org_a', data: false, last_at: null }];
        let res;
        try { res = await B.runBackups({ now: new Date('2026-12-08T04:00:00Z'), orgIds: null }); } finally { G.execute = null; }
        assert.equal(res.statusCode, 500, res.body);
        assert.equal(JSON.parse(res.body).orgsFailed, 1);
    } finally { console.error = realError; }
});

test('BS34 every audit row a pass writes is the visited org\'s and is streamed to that org\'s destinations — a queued mail\'s mark, a swept row\'s failure and mark, a failed claim\'s failure and mark, retention\'s record (review5 #4) — RUN', async () => {
    const AS = await import(new URL('netlify/functions/_auditStream.mjs', ROOT).href);
    AS.invalidateAuditStream('org_a');
    const st = fakeStore();
    useStore(st);
    const slotId = S.slotBackupId('org_a', SLOT);
    const [OLD_ROW] = old(1);
    st.objects.set(OLD_ROW.objectKey, '{}');
    const DEST = { id: 'asd_a', orgId: 'org_a', url: 'https://hooks.test/a', secret: 'not-a-secret', paused: false, fmt: 'JSON' };
    const pending = [{ id: 'audit_p1', entityId: 'bk_aaaaaaaaaaaaaaaaaaaaaaaa', detail: 'Did not finish within 15 minutes · started 2026-12-08 03:00 UTC · attempt 1 of 3 · failure mail queued' }];
    const stale = [{ id: 'bk_cccccccccccccccccccccccc', type: 'scheduled', attempts: 1, createdAt: '2026-12-08 03:20:00' }];
    G.ops = [];
    G.sql = true;
    G.rows = (op) => {
        if (op.table === 'audit_stream_destinations') return op.kind === 'select' ? [DEST] : [];
        if (op.table === 'backup_schedule') return [SCHED];
        // Each audit row answered as stored: what the insert gave, so the stream has a row to send.
        if (op.table === 'audit_log') return op.kind === 'insert' ? [{ ...op.given }] : Object.keys(op.fields || {}).includes('entityId') ? pending : [];
        if (op.table !== 'backups') return [];
        const fields = Object.keys(op.fields || {});
        if (op.kind === 'update' && op.given?.status === 'ready') throw new Error('TEST settle refused');   // the claim's snapshot fails
        if (op.kind === 'update') return [{ id: 'bk_set_failed' }];
        if (op.kind === 'insert') return [{ id: slotId, attempts: 1, createdAt: '2026-12-08 04:00:01' }];
        if (op.kind === 'delete') return [{ id: OLD_ROW.id }];
        if (fields.includes('attempts')) return stale;
        if (fields.includes('objectKey')) return [OLD_ROW];
        if (fields.join() === 'id') return [{ id: 'bk_ffffffffffffffffffffffff' }];
        return [];   // the due read: none — due
    };
    let out;
    try { out = await B.backUpOrg('org_a', { now: new Date('2026-12-08T04:00:00Z'), data: true }); } finally { G.sql = false; }
    assert.equal(out.failure?.message, 'TEST settle refused');
    const inserts = G.ops.filter((o) => o.kind === 'insert' && o.table === 'audit_log');
    assert.deepEqual(inserts.map((o) => o.given.action).sort(), ['backup.expired', 'backup.failed', 'backup.failed', 'backup.failure_mailed', 'backup.failure_mailed', 'backup.failure_mailed'], 'every kind of row the pass writes');
    assert.ok(inserts.every((o) => o.given.orgId === 'org_a'), 'REGRESSION (review5 #4): an audit row stored under another org');
    // Each row streamed: a delivery recorded on org_a's destination for each, after a read of org_a's destinations alone.
    const delivered = G.ops.filter((o) => o.kind === 'update' && o.table === 'audit_stream_destinations');
    assert.equal(delivered.length, inserts.length, 'REGRESSION (review5 #4): an audit row the pass wrote is not streamed');
    const gaps = [];
    for (const o of G.ops.filter((x) => x.table === 'audit_stream_destinations')) { const q = o.sql(); for (const g of orgGaps(q.text, q.params, TENANTS, 'org_a')) gaps.push(`${o.kind}: ${g}`); }
    assert.deepEqual(gaps, [], 'REGRESSION (review5 #4): a row streamed to another org\'s destinations');
    assert.ok(delivered.every((o) => o.sql().params.includes('org_a') && o.sql().params.includes('asd_a')));
    AS.invalidateAuditStream('org_a');
});

test('BS35 a retention that cannot be read is said on a visit whose slot is due, once — not on a visit whose slot was taken, nor with no time for its record; an org with no data of its own on each visit (review6 #3) — RUN', async () => {
    useStore(fakeStore());
    const now = new Date('2026-12-08T04:00:00Z');
    // A schedule whose retention is 45 days (not one of the five); the claim taken by another run, so the visit's own
    // work is the due read and retention.
    const rowsOf = (newest) => (op) => {
        if (op.table === 'backup_schedule') return [{ ...SCHED, retentionDays: 45 }];
        if (op.table !== 'backups') return [];
        if (op.kind === 'select' && Object.keys(op.fields || {}).join() === 'createdAt') return newest;   // the due read
        return [];
    };
    for (const [what, newest, data, deadline, n] of [
        ['a due visit', [], true, Infinity, 1],
        ['a visit whose slot was taken', [{ createdAt: '2026-12-08 03:00:05' }], true, Infinity, 0],
        ['a due visit with no time for the record', [], true, B.RECORD_MS - 1, 0],
        ['an org with no data of its own', [{ createdAt: '2026-12-08 03:00:05' }], false, Infinity, 1],
    ]) {
        G.ops = [];
        G.rows = rowsOf(newest);
        const { counts, failure } = await B.backUpOrg('org_a', { now, data, deadline, clock: () => 0 });
        assert.equal(failure, null);
        assert.equal(counts.retentionSkipped, 1, what);
        assert.equal(counts.due, data && !newest.length ? 1 : 0, what);
        const rows = said('backup.retention_skipped');
        assert.equal(rows.length, n, `REGRESSION (review6 #3): ${what} — ${rows.length} retention_skipped rows`);
        if (n) assert.ok(rows[0].orgId === 'org_a' && rows[0].detail === 'The retention saved (45) is not 7, 14, 30, 60 or 90 days — backups older than 90 days are deleted until one is picked. Pick one in Settings → Data → Backup & restore.', JSON.stringify(rows[0]));
        assert.equal(G.ops.filter((o) => o.kind === 'delete').length, 0, 'nothing deleted');
    }
});

test('BS37 the schedule\'s audit row says the schedule the job runs (§0.341, B-3): a save keeping a held retention of 365 says "keep 90 days (365 saved …)", never "keep 365 days" — RUN', async () => {
    let res;
    G.ops = [];
    await ask(async (e, c) => (res = await backupHandler(e, c)), 'backup', { method: 'PUT', qs: {}, body: { timeUtc: '04:00' },
        rows: (op) => (op.table === 'backup_schedule' && op.kind === 'select'
            ? [{ id: 'sched_org_a', orgId: 'org_a', frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 365, notifyOnFailure: '' }] : []) }, 'Admin');
    assert.equal(res.statusCode, 200, res.body);
    const [row] = said('backup.schedule_set');
    assert.equal(row?.detail, 'Daily at 04:00 UTC · keep 90 days (365 saved is not 7, 14, 30, 60 or 90)', 'REGRESSION (B-3): the audit row says a retention the job does not keep');
});

test('BS36 the 90-day ceiling (§0.341; Jeff: "stay with 90 day deletion policy", "Backup ceiling now"): the newest stored snapshot is kept only while younger than 90 days — older, it is deleted with the rest and the record says none was kept; a due visit whose snapshot was deferred keeps it that visit; a retention the job cannot read deletes at 90 and is said first; a retention that is not a whole 1-90 throws — RUN', async () => {
    const OLD = { id: 'bk_0000000000000000000000a1', objectKey: 'backups/org_a/bk_0000000000000000000000a1.json', createdAt: '2026-08-01 03:00:00' };
    const answer = (op) => {
        if (op.table !== 'backups') return [];
        if (op.kind === 'delete') return [{ id: sqlOf(op).params[0] }];
        const q = sqlOf(op);
        if (q.text.includes('make_interval')) return [OLD];
        // The newest read: OLD is the org's newest stored — but 129 days old: only a read with no ceiling finds it.
        return q.text.includes("interval '90 days'") ? [] : [{ id: OLD.id }];
    };
    const run = async (days, opts = {}) => {
        const st = fakeStore();
        useStore(st);
        st.objects.set(OLD.objectKey, '{}');
        G.ops = [];
        G.sql = true;
        G.rows = answer;
        try { return { r: await B.sweepRetention('org_a', days, opts), st }; } finally { G.sql = false; }
    };

    let { r, st } = await run(30);
    assert.equal(r.expired, 1, 'REGRESSION (§0.341 B1): the newest stored snapshot kept for ever — 129 days old');
    assert.equal(st.objects.has(OLD.objectKey), false, 'its file removed');
    let rec = said('backup.expired');
    assert.equal(rec.length, 1);
    assert.equal(rec[0].detail, '1 backup older than 30 days deleted — taken 2026-08-01 03:00 UTC · no snapshot younger than 90 days is stored — none was kept', 'B-9: the record says the ceiling took the last one');

    ({ r, st } = await run(30, { keepNewest: true }));
    assert.equal(r.expired, 0, 'B4: a due visit whose snapshot was deferred keeps the newest that visit');
    assert.equal(st.objects.has(OLD.objectKey), true);

    // An unreadable retention (45 held): 90 days, said before the sweep — and the same pass deletes past 90 (B-13).
    ({ r, st } = await run(90, { unread: { held: 45 } }));
    rec = said('backup.retention_skipped');
    assert.equal(rec.length, 1);
    assert.equal(rec[0].detail, 'The retention saved (45) is not 7, 14, 30, 60 or 90 days — backups older than 90 days are deleted until one is picked. Pick one in Settings → Data → Backup & restore.');
    assert.equal(r.expired, 1, 'an unreadable retention deletes at 90 days');
    assert.ok(G.ops.findIndex((o) => o.kind === 'insert' && o.table === 'audit_log') >= 0 && G.ops.findIndex((o) => o.kind === 'insert' && o.table === 'audit_log') < G.ops.findIndex((o) => o.kind === 'delete'), 'said first');
    ({ r } = await run(90, { unread: { held: 45 }, sayUnread: false }));
    assert.equal(said('backup.retention_skipped').length, 0, 'not said on a visit that does not say it — still deleted at 90');
    assert.equal(r.expired, 1);

    // Fail closed: a retention that is not a whole number of days from 1 to 90 is no retention the job runs.
    for (const bad of [null, undefined, 0, -1, 91, 365, 30.5, '30', NaN]) {
        await assert.rejects(B.sweepRetention('org_a', bad), /retention: /, String(bad));
    }
});

// ── the background run (§0.341 D; Jeff, 8 Dec: "raise the time limit") ───────────────────────────────────────────────────
const TRIG = await import(new URL('netlify/functions/_jobTrigger.mjs', ROOT).href);
const HB = await import(new URL('netlify/functions/_heartbeat.mjs', ROOT).href);
const { createHmac } = await import('node:crypto');
const KEY_ENV = { SETTINGS_ENCRYPTION_KEY: 'itest-only-key' };
const signRaw = (raw, env = KEY_ENV) => createHmac('sha256', TRIG.triggerKey(env)).update(raw, 'utf8').digest('base64url');
const tickEvent = (raw, sig, extra = {}) => ({ httpMethod: 'POST', headers: sig === undefined ? {} : { 'x-backup-run': sig }, body: raw, ...extra });
const NOW = Date.parse('2026-12-08T03:00:00.000Z');

test('BS48 the trigger (§0.341 D1, D-b, D-d): off where JOBS_ENABLED is not "true"; else one tick signed and POSTed — exactly 202 is dispatched; any other answer, a redirect, no URL or no key "was not started", stamped, a 500; no answer "may not have started", stamped, a 200 — RUN', async () => {
    const now = new Date(NOW);
    const ENV = { JOBS_ENABLED: 'true', URL: 'https://salespipelinetracker.com/', ...KEY_ENV };
    const SITE = 'salespipelinetracker.com';
    const go = async (env, fetchFn) => {
        G.ops = [];
        G.rows = () => [];
        G.sql = true;
        const calls = [];
        const res = await B.dispatchRun({ env, now, fetchFn: async (url, init) => { calls.push({ url, init }); return fetchFn(url, init); } });
        G.sql = false;
        const stamps = G.ops.filter((o) => o.table === 'site_job_heartbeats');
        return { status: res.statusCode, body: JSON.parse(res.body), calls, stamps, ops: G.ops };
    };
    // Off: the wrapper's words, nothing read, written or called.
    let x = await go({ ...ENV, JOBS_ENABLED: 'false' }, async () => ({ status: 202 }));
    assert.deepEqual([x.status, x.body, x.calls.length, x.ops.length], [200, { skipped: true, reason: 'JOBS_ENABLED is not "true" on this site' }, 0, 0]);
    // Dispatched: the request named exactly (D-b), its tick one this site verifies; no stamp.
    x = await go(ENV, async () => ({ status: 202 }));
    assert.deepEqual([x.status, x.body, x.stamps.length], [200, { dispatched: true }, 0]);
    const [{ url, init }] = x.calls;
    assert.equal(url, 'https://salespipelinetracker.com/.netlify/functions/backup-runs-background', 'the site\'s own URL, its trailing slash taken off');
    assert.equal(init.method, 'POST');
    assert.equal(init.redirect, 'manual', 'a redirect is never followed');
    assert.ok(init.signal instanceof AbortSignal, 'bounded');
    assert.deepEqual(Object.keys(init.headers).sort(), ['Content-Type', 'x-backup-run']);
    assert.equal(init.headers['Content-Type'], 'application/json');
    assert.equal(init.body, JSON.stringify({ at: now.toISOString(), site: SITE }), 'the body as signed, built once');
    const v = TRIG.verifyTrigger(tickEvent(init.body, init.headers['x-backup-run']), ENV, NOW + 5_000);
    assert.deepEqual([v.ok, v.atMs, v.site], [true, NOW, SITE], 'the background verifies the tick as sent');
    // Not started: stamped with its words, a 500 — Netlify retries with a new tick.
    const notStarted = [
        [{ ...ENV, URL: '' }, null, 'the site has no URL (URL is not set)'],
        [{ ...ENV, SETTINGS_ENCRYPTION_KEY: '' }, null, 'no signing key (SETTINGS_ENCRYPTION_KEY is not set)'],
        [ENV, { status: 500 }, 'the call was answered 500'],
        [ENV, { status: 200 }, 'the call was answered 200'],
        [ENV, { status: 302 }, 'the call was redirected (status 302)'],
        [ENV, { status: 0, type: 'opaqueredirect' }, 'the call was redirected (status 0)'],
    ];
    for (const [env, answer, why] of notStarted) {
        x = await go(env, async () => answer);
        const error = 'The background run was not started: ' + why;
        assert.deepEqual([x.status, x.body], [500, { dispatched: false, error }], why);
        assert.equal(x.calls.length, answer ? 1 : 0, why + ': called only with a URL and a key');
        assert.equal(x.stamps.length, 1, why);
        const st = x.stamps[0];
        assert.equal(st.kind, 'insert');
        assert.deepEqual([st.given.site, st.given.job, st.given.lastStatus, st.given.lastError, st.given.errorCount, st.given.lastFinishedAt?.toISOString()],
            [env.URL ? SITE : 'local', 'backup-runs', 'error', error, 1, now.toISOString()], why);
        const q = st.sql();
        assert.match(q.text, /on conflict \("site","job"\) do update set .*"error_count" = "site_job_heartbeats"\."error_count" \+ 1.* where \("site_job_heartbeats"\."last_started_at" is null or "site_job_heartbeats"\."last_started_at" < \$\d+\)$/, q.text);
        assert.ok(q.params.includes(now.toISOString()) && now.toISOString().endsWith('Z'), 'D-c: the tick as ISO text, ending in Z');
    }
    // No answer: "may not have started", a 200 — a retry would sign a new tick and may start a second run (D-d).
    for (const [thrown, why] of [[Object.assign(new Error('timed out'), { name: 'TimeoutError' }), 'no answer within 8 s'], [Object.assign(new Error('aborted'), { name: 'AbortError' }), 'no answer within 8 s'], [new Error('socket hang up'), 'the call failed (socket hang up)']]) {
        x = await go(ENV, async () => { throw thrown; });
        const error = 'The background run may not have started: ' + why;
        assert.deepEqual([x.status, x.body, x.stamps.length, x.stamps[0].given.lastError], [200, { dispatched: 'unknown', error }, 1, error], why);
    }
    // A stamp that fails is logged: the answer stands.
    G.ops = [];
    G.rows = (op) => { if (op.table === 'site_job_heartbeats') throw new Error('db down'); return []; };
    const r = await B.dispatchRun({ env: ENV, now, fetchFn: async () => ({ status: 503 }) });
    assert.deepEqual([r.statusCode, JSON.parse(r.body).error], [500, 'The background run was not started: the call was answered 503']);
    // The scheduled handler is the trigger: no run of its own, no heartbeat of its own.
    const src = readFileSync(new URL('netlify/functions/backup-runs.mjs', ROOT), 'utf8');
    assert.ok(src.includes('export const handler = async () => dispatchRun();'));
    assert.ok(!/import \{[^}]*withHeartbeat/.test(src) && !src.includes('withHeartbeat('), 'REGRESSION (§0.341): the trigger stamped a run of its own over the background\'s');
    assert.equal(B.DISPATCH_TIMEOUT_MS, 8_000);
});

test('BS49 verifyTrigger (§0.341 D3, D-a, D-b): each check with its own code — no key, no signature, a bad signature, a body that is no tick, another site\'s, a tick outside 2 minutes either way; a base64 body as sent passes; the key derived, never the site\'s own', () => {
    const V = TRIG.verifyTrigger;
    const C = TRIG.TRIGGER_REFUSED;
    const at = new Date(NOW).toISOString();
    const good = JSON.stringify({ at, site: 'local' });
    assert.deepEqual(V(tickEvent(good, signRaw(good)), KEY_ENV, NOW), { ok: true, atMs: NOW, atDate: new Date(NOW), site: 'local' });
    assert.deepEqual(V(tickEvent(good, signRaw(good)), {}, NOW), { ok: false, code: C.noKey }, 'a site with no key runs no tick');
    assert.deepEqual(V(tickEvent(good, signRaw(good)), { SETTINGS_ENCRYPTION_KEY: '' }, NOW), { ok: false, code: C.noKey });
    assert.deepEqual(V(tickEvent(good, undefined), KEY_ENV, NOW), { ok: false, code: C.noSignature });
    assert.deepEqual(V(tickEvent(good, ''), KEY_ENV, NOW), { ok: false, code: C.noSignature });
    assert.deepEqual(V({ httpMethod: 'POST', body: good }, KEY_ENV, NOW), { ok: false, code: C.noSignature }, 'no headers at all');
    assert.deepEqual(V(tickEvent(good, signRaw(good, { SETTINGS_ENCRYPTION_KEY: 'another' })), KEY_ENV, NOW), { ok: false, code: C.badSignature }, 'another site\'s key');
    assert.deepEqual(V(tickEvent(good, signRaw(good) + 'x'), KEY_ENV, NOW), { ok: false, code: C.badSignature }, 'a length that differs');
    assert.deepEqual(V(tickEvent(good + ' ', signRaw(good)), KEY_ENV, NOW), { ok: false, code: C.badSignature }, 'the bytes as sent, not as parsed');
    const raw = createHmac('sha256', 'itest-only-key').update(good, 'utf8').digest('base64url');
    assert.deepEqual(V(tickEvent(good, raw), KEY_ENV, NOW), { ok: false, code: C.badSignature }, 'the site\'s key as it stands signs nothing: the key is derived');
    assert.deepEqual(V({ ...tickEvent(good, undefined), headers: { 'X-Backup-Run': signRaw(good) } }, KEY_ENV, NOW).ok, true, 'a header in any case');
    for (const [body, why] of [['not json', 'not JSON'], ['[]', 'a list'], ['null', 'null'], [JSON.stringify({ site: 'local' }), 'no at'],
        [JSON.stringify({ at: NOW, site: 'local' }), 'at a number'], [JSON.stringify({ at: 'soon', site: 'local' }), 'at no time'],
        [JSON.stringify({ at: '2026-12-08T03:00:00Z', site: 'local' }), 'a second spelling of the tick'], [JSON.stringify({ at: '2026-12-08T03:00:00.000+00:00', site: 'local' }), 'an offset'],
        [JSON.stringify({ at: '2026-02-31T03:00:00.000Z', site: 'local' }), 'no such day']]) {
        assert.deepEqual(V(tickEvent(body, signRaw(body)), KEY_ENV, NOW), { ok: false, code: C.badBody }, why);
    }
    for (const site of ['salespipelinetracker.com', '', undefined]) {
        const body = JSON.stringify({ at, site });
        assert.deepEqual(V(tickEvent(body, signRaw(body)), KEY_ENV, NOW), { ok: false, code: C.wrongSite }, String(site));
    }
    const prod = JSON.stringify({ at, site: 'salespipelinetracker.com' });
    assert.equal(V(tickEvent(prod, signRaw(prod)), { ...KEY_ENV, URL: 'https://salespipelinetracker.com' }, NOW).ok, true, 'the site is the URL\'s host');
    for (const [skew, ok] of [[-120_000, true], [120_000, true], [-120_001, false], [120_001, false], [-3600_000, false]]) {
        assert.deepEqual(V(tickEvent(good, signRaw(good)), KEY_ENV, NOW - skew).ok, ok, 'now ' + skew + ' ms from the tick');
        if (!ok) assert.equal(V(tickEvent(good, signRaw(good)), KEY_ENV, NOW - skew).code, C.stale);
    }
    assert.equal(V(tickEvent(good, signRaw(good)), KEY_ENV, NaN).code, C.stale, 'a clock it cannot read refuses');
    assert.equal(V(tickEvent(Buffer.from(good).toString('base64'), signRaw(good), { isBase64Encoded: true }), KEY_ENV, NOW).ok, true, 'D-b: a body Netlify hands base64 is read as sent');
    // signTrigger: the body built once, signed over those bytes; nothing signed without a key.
    const t = TRIG.signTrigger({ at, site: 'local' }, KEY_ENV);
    assert.deepEqual(t, { body: good, signature: signRaw(good) });
    assert.throws(() => TRIG.signTrigger({ at, site: 'local' }, {}), /SETTINGS_ENCRYPTION_KEY is not set/);
    assert.equal(TRIG.TRIGGER_WINDOW_MS, 120_000);
    assert.equal(TRIG.TRIGGER_HEADER, 'x-backup-run');
});

test('BS50 the lease, its release and the trigger\'s stamp, as SQL (§0.341 D2, D3, D-c): one upsert of the job\'s own lease row, taken only where the last run released it before this tick or its holder is dead; released by this tick alone; the stamp never over a run started since — each instant a Date, ISO text ending in Z — RUN', async () => {
    const at = new Date(NOW);
    G.ops = [];
    G.sql = true;
    G.rows = (op) => (op.kind === 'insert' || op.kind === 'update' ? [{ job: 'backup-runs.lease' }] : []);
    assert.equal(await HB.takeLease('local', 'backup-runs', at), true);
    assert.equal(await HB.releaseLease('local', 'backup-runs', at), true);
    G.rows = () => [];
    assert.equal(await HB.takeLease('local', 'backup-runs', at), false, 'no row back: another run holds it, or this tick ran');
    assert.equal(await HB.releaseLease('local', 'backup-runs', at), false, 'no longer this tick\'s');
    G.sql = false;
    const [take, release] = G.ops.map((o) => ({ ...o, q: o.sql() }));
    assert.equal(take.table, 'site_job_heartbeats');
    assert.deepEqual([take.given.site, take.given.job, take.given.lastStatus, take.given.lastStartedAt.toISOString()], ['local', 'backup-runs.lease', 'running', at.toISOString()], 'its own row: never the heartbeat\'s');
    assert.match(take.q.text, /on conflict \("site","job"\) do update set .* where \(\(\("site_job_heartbeats"\."last_status" is null or "site_job_heartbeats"\."last_status" <> \$\d+\) and "site_job_heartbeats"\."last_started_at" < \$\d+\) or \("site_job_heartbeats"\."last_status" = \$\d+ and "site_job_heartbeats"\."last_started_at" <= \$\d+\)\) returning "job"$/, take.q.text);
    const dead = new Date(NOW - HB.LEASE_DEAD_MS).toISOString();
    assert.ok(take.q.params.includes(at.toISOString()) && take.q.params.includes(dead), 'D-c: the tick and its 17-minute bound, built in JS: ' + JSON.stringify(take.q.params));
    assert.ok(take.q.params.filter((p) => typeof p === 'string' && /^\d{4}-/.test(p)).every((p) => p.endsWith('Z')));
    assert.ok(!/localtimestamp|now\(\)/.test(take.q.text), 'never the database\'s clock');
    assert.match(release.q.text, /^update "site_job_heartbeats" set "last_finished_at" = \$1, "last_status" = \$2, "updated_at" = \$3 where \("site_job_heartbeats"\."site" = \$4 and "site_job_heartbeats"\."job" = \$5 and "site_job_heartbeats"\."last_started_at" = \$6\) returning "job"$/, release.q.text);
    assert.deepEqual([release.q.params[1], release.q.params[3], release.q.params[4], release.q.params[5]], ['done', 'local', 'backup-runs.lease', at.toISOString()], 'its own tick\'s lease alone');
    assert.equal(HB.LEASE_DEAD_MS, 17 * 60_000);
    assert.equal(HB.leaseJob('backup-runs'), 'backup-runs.lease');
    // The lease row is no job the tile lists: ignored by the verdict.
    const { jobHealth, SCHEDULED_JOBS } = await import(new URL('src/utils/jobHealth.js', ROOT).href);
    assert.ok(!SCHEDULED_JOBS.some((j) => j.job === 'backup-runs.lease'));
    assert.deepEqual(jobHealth([{ job: 'backup-runs.lease', lastStatus: 'running', lastStartedAt: at }], NOW).map((j) => j.status), SCHEDULED_JOBS.map(() => 'never'));
});

test('BS51 the background function (§0.341 D3): the tick checked first — each refusal a 403 with its code, nothing read or written; then the site; then the lease — not taken, nothing stamped; taken, the run stamped as the job\'s, its time from the tick; the lease given back whatever the run did — RUN', async () => {
    const bg = await load('backup-runs-background');
    const ENV = { JOBS_ENABLED: 'true', ...KEY_ENV };
    const signed = (atMs = Date.now()) => TRIG.signTrigger({ at: new Date(atMs).toISOString(), site: 'local' }, KEY_ENV);
    const call = async (r, rows = () => [], execute = () => []) => {
        let res;
        const t = r.tick || signed();
        const x = await ask(async (e, c) => (res = await bg(e, c)), 'backup-runs-background', {
            method: 'POST', env: r.env ?? ENV, body: r.body ?? t.body, headers: r.headers ?? { 'x-backup-run': t.signature }, rows, execute,
        }, null);
        return { ...x, res, body: JSON.parse(res?.body || '{}'), ops: G.ops.map((o) => [o.kind, o.table]) };
    };
    const t = signed();
    for (const [r, code] of [[{ env: { JOBS_ENABLED: 'true' } }, 'no key'], [{ headers: {} }, 'no signature'], [{ headers: { 'x-backup-run': 'nope' } }, 'bad signature'],
        [{ tick: signed(Date.now() - 10 * 60_000) }, 'stale'], [{ tick: signed(Date.now() + 10 * 60_000) }, 'stale'],
        [{ body: JSON.stringify({ at: 'x', site: 'local' }), headers: { 'x-backup-run': signRaw(JSON.stringify({ at: 'x', site: 'local' })) } }, 'bad body'],
        [{ body: JSON.stringify({ at: new Date().toISOString(), site: 'elsewhere' }), headers: { 'x-backup-run': signRaw(JSON.stringify({ at: new Date().toISOString(), site: 'elsewhere' })) } }, 'wrong site']]) {
        const x = await call(r);
        assert.deepEqual([x.status, x.body.code, x.asked], [403, code, 0], code + ': refused before any statement, nothing stamped');
    }
    // A tick this site signed, on a site whose jobs are off: skipped, no lease.
    let x = await call({ env: KEY_ENV });
    assert.deepEqual([x.status, x.body.skipped, x.asked], [200, true, 0]);
    // The lease not taken: skipped, its one statement, no stamp.
    x = await call({});
    assert.deepEqual([x.status, x.body, x.ops], [200, { skipped: true, reason: 'another run holds the lease, or this tick ran' }, [['insert', 'site_job_heartbeats']]]);
    // Taken: the job's start stamp, its run, its finish stamp, then the lease given back — by this tick.
    const leased = (op) => (op.table === 'site_job_heartbeats' && (op.kind === 'insert' || op.kind === 'update') ? [{ job: 'backup-runs.lease' }] : []);
    G.sql = true;
    x = await call({ tick: t }, leased);
    assert.equal(x.status, 200, x.res?.body);
    assert.deepEqual(JSON.parse(x.res.body).orgs, 0, 'the run\'s own answer');
    assert.deepEqual(x.ops, [['insert', 'site_job_heartbeats'], ['insert', 'site_job_heartbeats'], ['execute', ''], ['update', 'site_job_heartbeats'], ['update', 'site_job_heartbeats']],
        'the lease, the start stamp, the run, the finish stamp, the release');
    const [lease, start, , finish, release] = G.ops;
    assert.equal(lease.given.job, 'backup-runs.lease');
    assert.equal(start.given.job, 'backup-runs', 'the run is stamped as the job the tile lists');
    assert.equal(finish.sql().params.includes('backup-runs'), true);
    assert.deepEqual(release.sql().params.slice(-3), ['local', 'backup-runs.lease', JSON.parse(t.body).at], 'released by its own tick');
    // A run that throws: the lease is given back all the same, the throw the heartbeat's.
    x = await call({}, leased, () => { throw new Error('db down'); });
    assert.equal(x.status, 'threw');
    assert.deepEqual(x.ops.at(-1), ['update', 'site_job_heartbeats'], 'released after a throw');
    assert.equal(G.ops.at(-1).sql().params[4], 'backup-runs.lease');
    // A release that fails is logged: the run's answer stands.
    x = await call({}, (op) => { if (op.kind === 'update' && op.table === 'site_job_heartbeats' && op.sql().params.includes('backup-runs.lease')) throw new Error('db down'); return leased(op); });
    assert.equal(x.status, 200);
    G.sql = false;
    // The run's time counts from the signed tick, with the background's budget and put bound (D-4).
    const src = readFileSync(new URL('netlify/functions/backup-runs-background.mjs', ROOT), 'utf8');
    assert.ok(src.includes('const run = async () => runBackups({ started: tick.atMs, budgetMs: BACKGROUND_BUDGET_MS, putTimeoutMs: STORE_PUT_TIMEOUT_MS });'));
    const order = ['const tick = verifyTrigger(event, process.env);', 'if (!jobsEnabled(process.env))', 'if (!(await takeLease(site, JOB, tick.atDate)))', 'return await withHeartbeat(JOB, run)(event, context);', 'releaseLease(site, JOB, tick.atDate)'];
    for (let i = 1; i < order.length; i++) assert.ok(src.includes(order[i - 1]) && src.indexOf(order[i - 1]) < src.indexOf(order[i]), order[i]);
});

test('BS52 the background\'s time (§0.341 D4, D-a): settled before the next tick; a dead holder\'s lease outlasts its window and Netlify\'s limit; the stale sweep outlasts the budget; a claim needs a minute\'s put; a run with no deadline throws; the put\'s bound reaches the store — RUN', async () => {
    const { SCHEDULED_JOBS } = await import(new URL('src/utils/jobHealth.js', ROOT).href);
    const cadence = SCHEDULED_JOBS.find((j) => j.job === 'backup-runs').cadenceMs;
    assert.equal(cadence, 15 * 60_000);
    assert.equal(B.BACKGROUND_BUDGET_MS, 720_000);
    assert.equal(B.BACKGROUND_HARD_LIMIT_MS, 900_000);
    assert.equal(B.STORE_PUT_TIMEOUT_MS, 60_000);
    assert.ok(B.BACKGROUND_BUDGET_MS + B.HEARTBEAT_MS + B.DB_STEP_MS < cadence, 'the run, its stamps and its release settle before the next tick');
    assert.ok(HB.LEASE_DEAD_MS >= TRIG.TRIGGER_WINDOW_MS + B.BACKGROUND_HARD_LIMIT_MS, 'a holder still marked running is dead by then');
    assert.ok(15 * 60_000 >= B.BACKGROUND_BUDGET_MS, 'the stale sweep never takes a claim the run still holds');
    assert.ok(B.BACKGROUND_BUDGET_MS + TRIG.TRIGGER_WINDOW_MS <= B.BACKGROUND_HARD_LIMIT_MS, 'the budget, counted from the tick, ends before Netlify ends the function');
    assert.equal(B.snapshotMs(B.STORE_PUT_TIMEOUT_MS), 64_000);
    assert.equal(B.SNAPSHOT_MS, B.snapshotMs(S.STORE_TIMEOUT_MS), 'the scheduled numbers unchanged');
    for (const bad of [{ started: 'x' }, { started: NaN }, { budgetMs: NaN }, { budgetMs: '720000' }, { started: Infinity }]) {
        G.ops = [];
        await assert.rejects(B.runBackups({ orgIds: [], ...bad }), /the run has no deadline/, JSON.stringify(bad));
        assert.equal(G.ops.length, 0, 'nothing read');
    }
    // A due slot with 30 s left: claimed on the 6 s put, deferred on the background's minute.
    const now = new Date('2026-12-08T04:00:00Z');
    for (const [putTimeoutMs, claims] of [[undefined, 1], [S.STORE_TIMEOUT_MS, 1], [B.STORE_PUT_TIMEOUT_MS, 0]]) {
        G.ops = [];
        G.rows = () => [];
        const { counts } = await B.backUpOrg('org_a', { now, data: true, deadline: 30_000, clock: () => 0, ...(putTimeoutMs ? { putTimeoutMs } : {}) });
        assert.equal(counts.due, 1);
        assert.equal(G.ops.filter((o) => o.kind === 'insert' && o.table === 'backups').length, claims, String(putTimeoutMs));
        assert.equal(counts.snapshotDeferred, 1 - claims);
    }
    // The bound reaches the store's put (and only the put).
    const seen = [];
    const realTimeout = AbortSignal.timeout;
    const store = fakeStore();
    useStore(store);
    AbortSignal.timeout = (ms) => { seen.push(ms); return realTimeout.call(AbortSignal, ms); };
    try {
        await S.storePut('org_a', 'bk_0123456789abcdef01234567', '{}', { timeoutMs: B.STORE_PUT_TIMEOUT_MS });
        await S.storePut('org_a', 'bk_0123456789abcdef01234568', '{}');
        await S.storeHead('org_a', 'bk_0123456789abcdef01234567', S.keyOf('org_a', 'bk_0123456789abcdef01234567'));
    } finally { AbortSignal.timeout = realTimeout; }
    assert.deepEqual(seen, [60_000, S.STORE_TIMEOUT_MS, S.STORE_TIMEOUT_MS]);
    const store_ = readFileSync(new URL('netlify/functions/_backupStore.mjs', ROOT), 'utf8');
    assert.ok(store_.includes('        await storePut(orgId, id, json, { timeoutMs: putTimeoutMs });'), 'takeSnapshot hands its bound to the put');
    const runs = readFileSync(new URL('netlify/functions/backup-runs.mjs', ROOT), 'utf8');
    assert.ok(runs.includes('claimed: true, cleanupBy: deadline - RECORD_MS, clock, settleFailed: false, putTimeoutMs });'), 'the claim hands it to takeSnapshot');
    assert.ok(runs.includes('const { counts, failure } = await backUpOrg(orgId, { now, data, overdue, deadline, clock, putTimeoutMs });'), 'the run hands it to each org');
});

test('BS53 the order within the due (§0.341 D5): an org whose own scheduled claim hung goes after the due orgs with none — still before an org with only rows past retention — RUN', async () => {
    const now = new Date('2026-12-08T04:00:00Z');
    G.ops = [];
    G.execute = () => [
        { org_id: 'org_a_hung', data: true, stale: true, hung: true },
        { org_id: 'org_b_due', data: true },
        { org_id: 'org_c_past', data: false, oldest_at: '2026-01-01 00:00:00' },
        { org_id: 'org_d_hung_t', data: true, stale: 't', hung: 't' },
        { org_id: 'org_e_stale', data: true, stale: true, hung: false, last_at: '2026-12-08 03:00:05' },
    ];
    try {
        const visits = await B.orgsToVisit(null, now);
        assert.deepEqual(visits.map((v) => v.orgId), ['org_b_due', 'org_e_stale', 'org_a_hung', 'org_d_hung_t', 'org_c_past']);
    } finally { G.execute = null; }
});
