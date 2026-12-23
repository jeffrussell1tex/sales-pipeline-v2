// tests/backup-screen.test.mjs
//
// Settings → Data → Backup & restore tells the truth and uses the stored backups (state §0.340, batch 4d, stage C; Jeff,
// 7 Dec: "Add back missing", "Remove it", "Log every export", "Age out + policy"). The page said "Automated daily
// snapshots and point-in-time restore", "Last: … by System", a Region, an Encryption and "Storage: Neon PostgreSQL" —
// none of it true; its Restore window downloaded a file under a "Notify workspace admins" box that notified no one; and
// its Download asked `backup?id=&download=1`, which the server now answers with the LIST. Here:
//   HOLDS     the page says what a snapshot holds (the 19 tables, by backupRestore.js's words), what it leaves out and
//             that it holds no credential — and none of the old claims
//   ANSWER    one reader of a restore's answer for the Import window and the Restore window (restoreAnswerOf), RUN
//   SEND      a file's restore PATCHes the file; a stored snapshot's PATCHes ?id= with no body — RUN
//   DOWNLOAD  a stored snapshot's file by a short signed link (GET ?id&link=1&zone): followed only under https://, a
//             refusal said, nothing after an org switch — RUN
//   ROWS      Restore and Download only on a stored ready snapshot; a pre-§0.340 row "No file"; an import row neither;
//             a running row past 15 minutes "Not finished"; the header's Restore opens the newest stored one
//   SCHEDULE  the form's held values drawn as themselves, disabled; Weekly's weekday; the time by the house TimeDropdown,
//             never cleared; a refusal said beside its field — RENDERED and RUN
//   WINDOWS   the Restore window: a real restore, words for what it does, RESTORE to arm, its danger button "Restore",
//             no notify box — RENDERED
//   HEALTH    "Backups running" by the org's own cadence over the newest stored ready snapshot — RUN
//   GDPR      the queue's Erasure says backups keep the person until their retention deletes them
//   POLICY    the privacy policy names Cloudflare R2, the backups' retention, the exports' (§0.342) and the Deletion bullet
//             (for Jeff's review)
// The screen is bundled by esbuild as the app builds it; storage.js (dbFetch, requestOrg, stillOrg) is handed in faked —
// no network, no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, `missing: ${a.slice(0, 80)}`); const j = s.indexOf(b, i + a.length); assert.ok(j >= 0, `missing end: ${b.slice(0, 80)}`); return s.slice(i, j); };
const count = (s, x) => s.split(x).length - 1;
const unescape = (h) => h.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

const R = await import(new URL('src/utils/backupRestore.js', ROOT).href);
const SCH = await import(new URL('src/utils/backupSchedule.js', ROOT).href);
const W = await import(new URL('src/utils/refusalWords.js', ROOT).href);
const CARDS = await import(new URL('src/utils/settingsCards.js', ROOT).href);

// The storage module the screen imports, faked: each test sets what dbFetch answers and which org is on screen.
const fake = { org: 'org_a', asked: 'org_a', calls: [], answer: null, onFetch: null };
const STORAGE = {
    dbFetch: async (url, init) => {
        fake.calls.push([url, init?.method || 'GET', init?.body]);
        if (fake.onFetch) fake.onFetch();
        const a = typeof fake.answer === 'function' ? fake.answer(url, init) : fake.answer;
        if (a instanceof Error) throw a;
        return a;
    },
    requestOrg: () => fake.asked,
    stillOrg: (o) => !!o && o === fake.org,
};
const reset = (answer) => { fake.org = 'org_a'; fake.asked = 'org_a'; fake.calls = []; fake.answer = answer; fake.onFetch = null; };
const switchOrg = () => { fake.onFetch = () => { fake.org = 'org_b'; }; };

const require = createRequire(import.meta.url);
const SCREEN = (() => {
    const out = buildSync({ stdin: { contents: "export * from './src/Tabs/settings/data/BackupDetail.jsx';", resolveDir: fileURLToPath(ROOT), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '*/utils/storage', './storage'], loader: { '.js': 'jsx' },   // ./storage: signedDownload.js's own import of it (§0.342)
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (/(\/utils\/storage|^\.\/storage)$/.test(id) ? STORAGE : require(id)), m, m.exports);
    return m.exports;
})();
const BD = read('src/Tabs/settings/data/BackupDetail.jsx');
const answerOf = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => { if (body instanceof Error) throw body; return body; } });
const render = (C, props) => unescape(renderToStaticMarkup(createElement(C, props)));

// ── HOLDS ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('HOLDS: every table in words, each by the file\'s entity key in the restore\'s order — a table added to a snapshot is named here or fails', () => {
    const keys = [...R.CRM_TABLES, ...R.DISPATCH_TABLES].map((t) => t.key);
    assert.deepEqual(Object.keys(R.TABLE_WORDS), keys, 'TABLE_WORDS names each, in order');
    assert.equal(R.HOLDS_WORDS, "deals, accounts, contacts, leads, tasks, activities, members, settings, quotes, products and pipelines; Dispatch's technicians, vehicles, equipment, service plans, customers, service locations, jobs, job line items, job status history, skipped or deferred plan visits and time off");
    for (const w of ['documents and their files', 'automations', 'saved reports', 'GDPR requests', 'audit log', 'webhooks', 'API keys', 'calendar connections', 'the backup schedule']) assert.ok(R.NOT_HELD_WORDS.includes(w), `not held: ${w}`);
    assert.equal(R.NO_CREDENTIAL_WORDS, 'no AI key, no Slack webhook, no web form token and no job status link', 'only credentials inside the 19 (the review\'s #12) — a table left out whole is said in "Not in a snapshot"');
});

test('HOLDS: the page says what is true — its title, what a snapshot holds and leaves out, no credential — and none of the old claims — RENDERED', () => {
    const html = render(SCREEN.BackupDetail, { onBack: () => {} });
    assert.ok(html.includes('Backup & restore'));
    assert.ok(html.includes("Scheduled snapshots of this workspace's records. A restore adds back what is missing — it never changes or removes a record."), 'the sub-line, before the schedule is read');
    assert.ok(html.includes(`Holds:</b> ${R.HOLDS_WORDS}.`));
    assert.ok(html.includes(`Not in a snapshot:</b> ${R.NOT_HELD_WORDS}.`));
    assert.ok(html.includes(`Never in a snapshot:</b> ${R.NO_CREDENTIAL_WORDS}.`));
    for (const old of ['point-in-time', 'System', 'Region', 'us-east-1', 'Encryption', 'AES-256', 'Neon', 'Automated daily', 'Slack handle', 'Notify workspace admins']) {
        assert.ok(!html.includes(old) && !BD.includes(old), `REGRESSION: the page claims "${old}"`);
    }
    // The sub-line names the retention once the schedule is read.
    // §0.341 (B-10): the ceiling said — the newest kept until a newer one is stored or it is 90 days old; a held retention
    // the job cannot read runs at 90.
    assert.ok(BD.includes("const keptWords = !scheduleRead ? '' : retentionReadable(schedule.retentionDays) ? `, each kept ${schedule.retentionDays} days (the newest until a newer one is stored or it is ${RETENTION_CEILING_DAYS} days old)` : `, kept ${RETENTION_CEILING_DAYS} days until a retention is picked`;"));
    assert.ok(!BD.includes("', kept until a retention is picked'"), 'REGRESSION (§0.341): "kept until a retention is picked" — the job deletes at 90');
    assert.ok(BD.includes('sub={`Scheduled snapshots of this workspace\'s records${keptWords}. A restore adds back what is missing — it never changes or removes a record.`}'));
    assert.ok(!BD.includes('updatedBy='), 'REGRESSION: "Last: … by System"');
});

// ── the import preview ─────────────────────────────────────────────────────────────────────────────────────────────────
test('PREVIEW: a file\'s records counted as the restore reads them — Dispatch\'s nested, a 1.0 file\'s too; taken at takenAt, else exportedAt — RUN', () => {
    const v2 = { schema: '2.0', takenAt: '2026-12-07T21:45:00.000Z', entities: { opportunities: [{}, {}], accounts: [{}], users: [], stray: [{}],
        dispatch: { jobs: [{}, {}, {}], customers: [{}], technicians: [] } } };
    assert.deepEqual(R.fileCountsOf(v2.entities), [
        { key: 'opportunities', words: 'deals', count: 2, dispatch: false },
        { key: 'accounts', words: 'accounts', count: 1, dispatch: false },
        { key: 'customers', words: 'customers', count: 1, dispatch: true },
        { key: 'jobs', words: 'jobs', count: 3, dispatch: true },
    ], 'REGRESSION: the nested Dispatch tables uncounted, or a key the restore does not take counted');
    assert.deepEqual(R.fileCountsOf({ contacts: [{}] }), [{ key: 'contacts', words: 'contacts', count: 1, dispatch: false }], 'a file with no Dispatch');
    assert.deepEqual(R.fileCountsOf(null), []);
    assert.equal(R.fileTakenAt(v2), '2026-12-07T21:45:00.000Z');
    assert.equal(R.fileTakenAt({ exportedAt: '2026-10-01T10:00:00.000Z', entities: {} }), '2026-10-01T10:00:00.000Z', 'a 1.0 file');
    assert.equal(R.fileTakenAt({ entities: {} }), null);
    const imp = between(BD, 'const ImportBackupModal = ', 'export const RestoreModal = ');
    assert.ok(imp.includes('const counts = parsed ? fileCountsOf(parsed.entities) : [];') && imp.includes('const takenAt = parsed ? fileTakenAt(parsed) : null;')
        && imp.includes('const takenWhen = takenAt ? backupWhen(takenAt, zone) : null;'), 'the window reads them, in the member\'s time');
    assert.ok(!imp.includes('Object.entries(parsed.entities)'), 'REGRESSION: the top-level keys counted — "dispatch" never, its eight tables unseen');
    assert.ok(imp.includes("{takenWhen ? `Taken ${takenWhen}` : 'The file does not say when it was taken.'}"));
});

// ── ANSWER ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('ANSWER: one reader for both windows — the restore\'s own answer shown; a refusal in its words; a crash, no answer or rows not reached may have written records — RUN', () => {
    const read = SCREEN.restoreAnswerOf;
    for (const source of ['file', 'snapshot']) {
        const again = source === 'file' ? 'Run the file again' : 'Restore the snapshot again';
        const failed = source === 'file' ? 'Import failed' : 'Restore failed';
        const NO = `No answer from the server — the restore may have written records. ${again}: a record already here is left as it is, never written twice.`;
        assert.equal(SCREEN.noAnswerWords(source), NO);
        const own = { ok: true, imported: 7, unreached: 0, errors: [], notes: ['1 member was restored inactive, with no sign-in — …'], snapId: 'bk_x' };
        assert.deepEqual(read(answerOf(200, own), own, source), { mayHaveWritten: false, result: own });
        assert.deepEqual(read(answerOf(200, { ...own, unreached: 2 }), { ...own, unreached: 2 }, source), { mayHaveWritten: true, result: { ...own, unreached: 2 } }, 'rows not reached, accepted');
        const refused = { ok: false, imported: 0, unreached: 0, errors: ['a', 'b'], notes: [] };
        assert.deepEqual(read(answerOf(500, refused), refused, source), { mayHaveWritten: false, error: `${failed} — a\nb` }, 'its errors one per line');
        assert.deepEqual(read(answerOf(500, { ...refused, errors: [] }), { ...refused, errors: [] }, source), { mayHaveWritten: false, error: failed });
        assert.deepEqual(read(answerOf(500, { ...refused, unreached: 1 }), { ...refused, unreached: 1 }, source), { mayHaveWritten: true, error: `${failed} — a\nb` });
        for (const [status, body, words] of [[409, { code: 'noFile', error: 'This snapshot was made before backups were stored — it has no file.' }, 'This snapshot was made before backups were stored — it has no file.'],
            [404, { error: 'Snapshot not found' }, 'Snapshot not found'], [403, { error: 'Admin only' }, 'Admin only'], [503, { error: 'Down' }, 'Down'], [404, { error: 'x', requestId: 'r9' }, 'x (ref r9)']]) {
            assert.deepEqual(read(answerOf(status, body), body, source), { mayHaveWritten: false, error: words }, `a refusal before the restore ran (${status}): its words, nothing written`);
        }
        const crash = { error: 'Internal server error', requestId: 'r1' };
        assert.deepEqual(read(answerOf(500, crash), crash, source), { mayHaveWritten: true, error: `Internal server error (ref r1) — the restore may have written records. ${again}: a record already here is left as it is, never written twice.` });
        for (const [res, data] of [[null, null], [answerOf(502, null), null], [answerOf(200, { ok: true }), { ok: true }], [answerOf(413, {}), {}], [answerOf(200, []), []], [answerOf(500, { error: 'x', errors: ['y'] }), { error: 'x', errors: ['y'] }]]) {
            assert.deepEqual(read(res, data, source), { mayHaveWritten: true, error: NO }, 'no answer the restore gave: it may have written records');
        }
    }
    assert.equal(count(BD, 'const saidBy = '), 1);
    assert.equal(count(BD, 'export const restoreAnswerOf = (res, data, source) => {'), 1);
    assert.equal(count(BD, 'restoreAnswerOf('), 1, 'one reader, called by the one sender');
    assert.equal(count(BD, 'await sendRestore('), 1, 'both windows send through useRestoreRun');
    assert.equal(count(BD, "await run('file', { file: parsed });"), 1);
    assert.equal(count(BD, "await run('snapshot', { id: snap.id });"), 1);
});

// ── SEND ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('SEND: a file\'s restore PATCHes the file; a stored snapshot\'s PATCHes ?id= with no body (the server reads its own file); after an org switch nothing — RUN', async () => {
    const own = { ok: true, imported: 3, unreached: 0, errors: [], notes: [], snapId: 'bk_i' };
    reset(answerOf(200, own));
    assert.deepEqual(await SCREEN.sendRestore('file', { file: { entities: { products: [{ id: 'p1' }] } } }), { mayHaveWritten: false, result: own });
    assert.deepEqual(fake.calls, [['/.netlify/functions/backup', 'PATCH', '{"entities":{"products":[{"id":"p1"}]}}']]);
    reset(answerOf(200, own));
    assert.deepEqual(await SCREEN.sendRestore('snapshot', { id: 'bk_0123456789abcdef01234567' }), { mayHaveWritten: false, result: own });
    assert.deepEqual(fake.calls, [['/.netlify/functions/backup?id=bk_0123456789abcdef01234567', 'PATCH', undefined]], 'REGRESSION: the snapshot downloaded, or its file sent back up');
    reset(answerOf(200, own));
    await SCREEN.sendRestore('snapshot', { id: 'a&b=c' });
    assert.equal(fake.calls[0][0], '/.netlify/functions/backup?id=a%26b%3Dc', 'the id encoded');
    reset(new TypeError('Failed to fetch'));
    assert.deepEqual(await SCREEN.sendRestore('snapshot', { id: 'bk_1' }), { mayHaveWritten: true, error: SCREEN.noAnswerWords('snapshot') });
    reset(answerOf(200, own)); switchOrg();
    assert.equal(await SCREEN.sendRestore('snapshot', { id: 'bk_1' }), null, 'REGRESSION (state §0.175): an answer for an org switched away from');
    reset(answerOf(500, { error: 'Internal server error', requestId: 'r1' })); switchOrg();
    assert.equal(await SCREEN.sendRestore('file', { file: {} }), null);

    // The run both windows share: loading while out; its answer kept; mayHaveWritten never unset; nothing after a switch.
    const run = between(BD, '    const run = async (source, what) => {', '\n    };');
    const make = (answer, before = null) => {
        const did = [];
        const fn = new Function('setLoading', 'setError', 'setResult', 'setMayHaveWritten', 'sendRestore', 'requestOrg', 'stillOrg', 'onRan', 'answersJoined', 'result', `${run}\n    };\nreturn run;`)(
            (v) => did.push(['loading', v]), (v) => did.push(['error', v]), (v) => did.push(['result', v(null)]), (v) => did.push(['may', v]), async () => answer, () => 'org_a', () => true, () => did.push(['read again']), R.answersJoined, before);
        return { did, fn };
    };
    for (const [answer, after] of [
        [{ mayHaveWritten: false, result: own }, [['result', own]]],
        [{ mayHaveWritten: true, result: own }, [['may', true], ['result', own]]],
        [{ mayHaveWritten: true, error: 'x' }, [['may', true], ['error', 'x']]],
        [{ mayHaveWritten: false, error: 'Admin only' }, [['error', 'Admin only']]],
        [null, []],
    ]) {
        const r = make(answer);
        await r.fn('snapshot', { id: 'bk_1' });
        assert.deepEqual(r.did, [['loading', true], ['error', ''], ['loading', false], ...(answer ? [['read again']] : []), ...after], 'every answer has the page read its list again (state §0.432)');
    }
    const none = { mayHaveWritten: false, error: 'Nothing was restored — the database did not answer. Try again.' };
    for (const [before, said] of [[null, none.error], [own, 'Nothing more was restored — the database did not answer. Try again.']]) {
        const r = make(none, before);
        await r.fn('snapshot', { id: 'bk_1' });
        assert.deepEqual(r.did.at(-1), ['error', said], 'a second run that wrote nothing never denies the first');
    }
    assert.ok(!BD.includes('setMayHaveWritten(false)'), 'REGRESSION: a later run unsets it');
});

test('SEND: the windows\' one close — nothing while the restore runs; a reload once records are, or may have been, written — RUN', () => {
    const did = [];
    const realWindow = globalThis.window;
    globalThis.window = { location: { reload: () => did.push('reloaded') } };
    try {
        const close = (...a) => { did.length = 0; SCREEN.restoreClose(...a, () => did.push('closed'))(); return [...did]; };
        assert.deepEqual(close(true, null, false), [], 'while it runs: nothing closes it');
        assert.deepEqual(close(true, { imported: 4 }, true), []);
        assert.deepEqual(close(false, null, false), ['closed']);
        assert.deepEqual(close(false, { imported: 0 }, false), ['closed']);
        assert.deepEqual(close(false, { imported: 4 }, false), ['reloaded']);
        assert.deepEqual(close(false, null, true), ['reloaded']);
    } finally { globalThis.window = realWindow; }
    for (const w of [between(BD, 'const ImportBackupModal = ', 'export const RestoreModal = '), between(BD, 'export const RestoreModal = ', '// A stored snapshot\'s file')]) {
        assert.ok(w.includes('    const close = restoreClose(loading, result, mayHaveWritten, onClose);') && w.includes('    const requestClose = useLocalLayer(true, { onClose: close, busy: loading });'));
        assert.ok(w.includes("<DataBtn label={result ? 'Close' : 'Cancel'} onClick={requestClose} disabled={loading}/>"));
        assert.ok(!/=\{onClose\}/.test(w), 'REGRESSION: a close control calls onClose itself — live while the restore runs');
    }
});

// ── DOWNLOAD ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test('DOWNLOAD: the link asked with the member\'s zone, then followed — only an https link; a refusal said; nothing after a switch — RUN', async () => {
    const clicked = [];
    const realDocument = globalThis.document;
    globalThis.document = { createElement: () => { const a = { click() { clicked.push({ href: a.href, download: a.download, rel: a.rel }); }, remove() {} }; return a; }, body: { appendChild() {} } };
    try {
        const go = async (answer, { switched = false, asked = 'org_a' } = {}) => {
            reset(answer); clicked.length = 0; if (switched) switchOrg();
            const why = await SCREEN.downloadSnapshot('bk_7', asked, 'America/Chicago');
            return { why, calls: fake.calls.map((c) => c[0]), clicked: [...clicked] };
        };
        const URL1 = 'https://bucket.r2.cloudflarestorage.com/backups/org_a/bk_7.json?X-Amz-Signature=s';
        const ok = await go(answerOf(200, { url: URL1, expiresIn: 300, fileName: 'Accelerep_backup_2026-12-07_15-45.json' }));
        assert.deepEqual(ok, { why: '', calls: ['/.netlify/functions/backup?id=bk_7&link=1&zone=America%2FChicago'],
            clicked: [{ href: URL1, download: 'Accelerep_backup_2026-12-07_15-45.json', rel: 'noopener' }] });
        for (const [answer, words] of [
            [answerOf(409, { code: 'noFile', error: 'This snapshot was made before backups were stored — it has no file.' }), 'This snapshot was made before backups were stored — it has no file.'],
            [answerOf(400, { error: 'The time zone "x" could not be read — reload the page and try again.', field: 'zone' }), 'The time zone "x" could not be read — reload the page and try again.'],
            [answerOf(404, { error: 'Snapshot not found' }), 'Snapshot not found'],
            [answerOf(502, new SyntaxError('<html>')), 'The server returned 502.'],
            [new TypeError('Failed to fetch'), 'The server could not be reached.'],
            [answerOf(200, { url: 'http://bucket/x' }), 'Its download link could not be read.'],
            [answerOf(200, { url: 'javascript:alert(1)' }), 'Its download link could not be read.'],
            [answerOf(200, new SyntaxError('x')), 'Its download link could not be read.'],
        ]) {
            const r = await go(answer);
            assert.deepEqual([r.why, r.clicked], [words, []], `said, nothing followed: ${words}`);
        }
        for (const answer of [answerOf(200, { url: URL1, fileName: 'f.json' }), answerOf(403, { error: 'Admin only' }), new TypeError('Failed to fetch')]) {
            const r = await go(answer, { switched: true });
            assert.deepEqual([r.why, r.clicked], [null, []], 'REGRESSION (state §0.175): followed or said on the new org\'s screen');
        }
    } finally { globalThis.document = realDocument; }
    assert.ok(!BD.includes('download=1'), 'REGRESSION: the old download — the server answers it with the list');
    assert.ok(!BD.includes('createObjectURL') && !BD.includes('new Blob('), 'REGRESSION: the file passed through the page');
    assert.ok(!BD.includes('recordExport'), 'the server writes the download\'s audit row (backup.downloaded) — no second record from the page');
    // The table's press: asked in this org, one at a time, said until closed or cleared when that file is downloaded.
    const press = between(BD, '    const handleDownload = async (s) => {', '\n    };');
    for (const x of ['if (downloading) return;', 'const askedOrg = requestOrg();', 'setDownloading(s.id);', 'const why = await downloadSnapshot(s.id, askedOrg, zone);',
        'setDownloading(null);', 'if (!stillOrg(askedOrg)) return;',
        'if (why) setDownloadError({ id: s.id, words: `The snapshot of ${whenOf(s)} was not downloaded (${unstopped(why)}). Please try again.` });', 'else fileSaved(s.id);']) {
        assert.ok(press.includes(x), x);
    }
    assert.ok(press.includes('if (!stillOrg(askedOrg)) return;') && press.indexOf('if (!stillOrg(askedOrg)) return;') < press.indexOf('if (why) setDownloadError('));
});

// ── ROWS ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('ROWS: a stored ready snapshot has a file; an import row, a failed one or one made before §0.340 has none; a running row past 15 minutes is not finished — RUN', () => {
    const row = (o) => ({ id: 'bk_x', createdAt: '2026-12-07T21:45:00.000Z', type: 'manual', status: 'ready', stored: true, ...o });
    assert.equal(SCREEN.hasFile(row()), true);
    assert.equal(SCREEN.hasFile(row({ type: 'scheduled' })), true);
    assert.equal(SCREEN.hasFile(row({ stored: false })), false, 'made before backups were stored');
    assert.equal(SCREEN.hasFile(row({ type: 'import', stored: true })), false, 'REGRESSION: an import row offered as a backup');
    for (const status of ['failed', 'running', 'partial']) assert.equal(SCREEN.hasFile(row({ status })), false, status);
    assert.deepEqual(['manual', 'scheduled', 'import'].map((type) => SCREEN.typeOf({ type })), ['Manual', 'Scheduled', 'Import']);
    const t0 = Date.parse('2026-12-07T21:45:00.000Z');
    assert.deepEqual(SCREEN.statusOf(row({ status: 'running' }), t0 + 14 * 60e3), { tone: 'info', words: 'Running…' });
    assert.deepEqual(SCREEN.statusOf(row({ status: 'running' }), t0 + 16 * 60e3), { tone: 'danger', words: 'Not finished' });
    assert.deepEqual(SCREEN.statusOf(row({ status: 'partial' }), t0), { tone: 'warn', words: 'Partial' });
    assert.deepEqual(SCREEN.statusOf(row({ status: 'failed' }), t0), { tone: 'danger', words: 'Failed' });
    assert.deepEqual(SCREEN.statusOf(row(), t0), { tone: 'ok', words: 'Ready' });
    // The list's newest stored ready one is what the header's Restore opens (the list is newest first).
    const list = [row({ id: 'i', type: 'import', stored: false }), row({ id: 'f', status: 'failed' }), row({ id: 'old', stored: false }), row({ id: 'good' }), row({ id: 'older' })];
    assert.equal(list.filter(SCREEN.hasFile)[0].id, 'good');
    assert.ok(BD.includes('const stored = snapshots.filter(hasFile);') && BD.includes('const lastSnap = stored[0] || null;')
        && BD.includes('onClick={() => lastSnap && openRestore(() => setRestoreSnap(lastSnap))}/>'), 'REGRESSION: the header restores the newest row — an import\'s, or one with no file');
    // The table: Restore and Download only on a row with a file; a pre-§0.340 row "No file"; the member's own time.
    const table = between(BD, '{snapshots.map((s, i) => {', '</tbody>');
    assert.ok(table.includes('{hasFile(s) ? (') && table.includes(") : s.type !== 'import' && s.stored !== true ? (") && table.includes('>No file</span>'));
    assert.ok(table.includes('{whenOf(s)}') && BD.includes("const whenOf = (s) => backupWhen(s?.createdAt, zone) || '—';"), 'every time the member\'s own');
    assert.ok(table.includes('{s.by || \'—\'}'), 'By: the member\'s name, or the job');
    assert.ok(!table.includes('>{s.id}<'), 'a snapshot\'s id is opaque — never shown');
    assert.ok(BD.includes("{['When','Type','Size','Records','Duration','Status','By',''].map((h,i) =>"));
});

test('ROWS: an import row says its source — a file, the snapshot of its time, or a snapshot no longer in this list (the review\'s #10) — RUN', () => {
    const when = (x) => `at ${x.createdAt}`;
    const list = [{ id: 'bk_a', createdAt: 'A', type: 'scheduled' }];
    assert.equal(SCREEN.importSourceWords({ type: 'import', source: 'file' }, list, when), 'from a file');
    assert.equal(SCREEN.importSourceWords({ type: 'import', source: 'bk_a' }, list, when), 'from the snapshot of at A');
    assert.equal(SCREEN.importSourceWords({ type: 'import', source: 'bk_gone' }, list, when), 'from a snapshot no longer in this list', 'REGRESSION: "from the snapshot of —"');
    assert.equal(SCREEN.importSourceWords({ type: 'import', source: null }, list, when), null);
    assert.equal(SCREEN.importSourceWords({ type: 'manual', source: 'file' }, list, when), null, 'only an import row has a source');
    const table = between(BD, '{snapshots.map((s, i) => {', '</tbody>');
    assert.ok(table.includes('const source = importSourceWords(s, snapshots, whenOf);'));
});

// ── SCHEDULE ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test('SCHEDULE: held values drawn as themselves, disabled; Weekly\'s day; the time by the TimeDropdown, never cleared; a refusal beside its field — RENDERED', () => {
    const html = (sched, refusal = null) => render(SCREEN.ScheduleFields, { sched: { ...SCH.DEFAULT_SCHEDULE, ...sched }, onChange: () => {}, refusal, onCloseRefusal: () => {} });
    const daily = html({});
    assert.ok(daily.includes('<option value="Daily" selected="">Daily</option>') && daily.includes('<option value="Weekly">Weekly</option>') && daily.includes('<option value="Every 12 hours">Every 12 hours</option>'));
    assert.ok(!daily.includes('Day of the week'), 'Daily: no weekday');
    assert.ok(daily.includes('<option value="30" selected="">30 days</option>'));
    for (const n of SCH.RETENTIONS) assert.ok(daily.includes(`<option value="${n}"`), `${n} days`);
    assert.ok(daily.includes('3:00 AM') && !daily.includes('Clear time'), 'REGRESSION: the schedule\'s time can be cleared');
    assert.ok(!daily.includes('type="time"'), 'never the native time input');
    const held = html({ frequency: 'Monthly', retentionDays: 45, timeUtc: '03:10' });
    assert.ok(held.includes('<option value="__held__" disabled="" selected="">"Monthly" (not Daily, Weekly or Every 12 hours)</option>'), held);
    assert.ok(held.includes('<option value="__held__" disabled="" selected="">45 (not 7, 14, 30, 60 or 90 days)</option>'));
    assert.ok(held.includes('3:10 AM'), 'a held off-grid time drawn as itself');
    const noDay = html({ frequency: 'Weekly', weekday: null });
    assert.ok(noDay.includes('<option value="Weekly" selected="">Weekly (no day picked)</option>'));
    assert.ok(noDay.includes('<option value="__held__" disabled="" selected="">No day picked</option>'));
    assert.ok(noDay.includes('<option value="0">Sunday</option>') && noDay.includes('<option value="6">Saturday</option>'));
    const tue = html({ frequency: 'Weekly', weekday: 2 });
    assert.ok(tue.includes('<option value="2" selected="">Tuesday</option>') && tue.includes('<option value="Weekly" selected="">Weekly</option>') && !tue.includes('__held__'));
    assert.ok(html({ frequency: 'Weekly', weekday: 9 }).includes('<option value="__held__" disabled="" selected="">9 (not a day of the week)</option>'));
    const said = html({ frequency: 'Weekly', weekday: null }, { field: 'weekday', words: 'Weekly needs a day of the week — pick one.' });
    assert.ok(said.includes('Day of the week (UTC)') && said.indexOf('Day of the week (UTC)') < said.indexOf('✕ Weekly needs a day of the week — pick one.') && said.includes('✕ Weekly needs') && said.indexOf('✕ Weekly needs') < said.indexOf('Time of day (UTC)'),
        'said beside its field');
    assert.ok(said.includes('>Close</button>'), 'kept until its Close');
    assert.ok(html({}, { field: 'notifyOnFailure', words: 'Notify on failure: "a b" (not one email address).' }).includes('✕ Notify on failure: "a b" (not one email address).'));
    assert.ok(daily.includes('Notify on failure (email)') && daily.includes('type="email"'));
    assert.ok(BD.includes('onChange={v => { if (v) onChange(\'timeUtc\', v); }} clearable={false} ariaLabel="Time of day (UTC)"/>'));
    assert.ok(read('src/components/ui/TimeDropdown.jsx').includes('{hasValue && !disabled && clearable && ('));
});

test('SCHEDULE: a save sends only what changed — the weekday too; a field the server would refuse is said beside it and nothing sent; the server\'s own 400 names its field — RUN', async () => {
    const stored = { frequency: 'Daily', weekday: null, timeUtc: '03:10', retentionDays: 45, notifyOnFailure: '', saved: true };
    assert.deepEqual(SCREEN.scheduleChanges(stored, { ...stored }), {}, 'held odd values, untouched: nothing');
    assert.deepEqual(SCREEN.scheduleChanges(stored, { ...stored, frequency: 'Weekly', weekday: 3 }), { frequency: 'Weekly', weekday: 3 });
    assert.deepEqual(SCREEN.scheduleChanges(stored, { ...stored, saved: false, id: 'x' }), {}, 'never a field the form does not own');
    const fnText = between(BD, '    const handleSaveSchedule = async () => {', '\n    };') + '\n    };';
    const run = async (edited, answer, schedule = stored) => {
        const did = { sent: [], error: [], field: [], schedule: [], notes: [], dirty: [] };
        const go = new Function('schedSaving', 'scheduleRead', 'schedule', 'editSched', 'setSchedSaving', 'setSchedError', 'setSchedField', 'setSchedSaved',
            'setSchedule', 'setEditSched', 'setScheduleNotes', 'setSchedDirty', 'dbFetch', 'scheduleChanges', 'scheduleRefusal', 'readSchedule', 'setTimeout',
            'writeRefusalOf', 'refusalError', 'thrownSaid', 'unknownOf', 'noteToGuard', 'setSchedUnproven', `${fnText}\nreturn handleSaveSchedule;`)(
            false, true, schedule, edited, () => {}, (v) => did.error.push(v), (v) => did.field.push(v), () => {},
            (v) => did.schedule.push(v), () => {}, (v) => did.notes.push(v), (v) => did.dirty.push(v),
            async (url, opts) => { did.sent.push([url, opts.method, opts.body]); if (answer instanceof Error) throw answer; return answer; },
            SCREEN.scheduleChanges, SCH.scheduleRefusal, SCH.readSchedule, () => {}, W.writeRefusalOf, W.refusalError, W.thrownSaid, W.unknownOf, () => {}, () => {});
        await go();
        return did;
    };
    const ok = answerOf(200, { ok: true });
    const weeklyNoDay = await run({ ...stored, frequency: 'Weekly' }, ok);
    assert.deepEqual([weeklyNoDay.sent, weeklyNoDay.field, weeklyNoDay.error], [[], ['weekday'], ['Weekly needs a day of the week — pick one.']],
        'REGRESSION: Weekly with no day sent — the server refuses it');
    const badMail = await run({ ...stored, notifyOnFailure: 'a@x.co, b@x.co' }, ok);
    assert.deepEqual([badMail.sent, badMail.field], [[], ['notifyOnFailure']]);
    const weekly = await run({ ...stored, frequency: 'Weekly', weekday: 2 }, ok);
    assert.deepEqual(weekly.sent, [['/.netlify/functions/backup', 'PUT', '{"frequency":"Weekly","weekday":2}']], 'the weekday sent with it; the held time and retention never');
    assert.deepEqual(weekly.schedule, [{ ...stored, frequency: 'Weekly', weekday: 2, saved: true }]);
    assert.deepEqual(weekly.notes, [SCH.readSchedule({ ...stored, frequency: 'Weekly', weekday: 2 }).notes], 'the notes read again from the schedule as saved');
    assert.ok(weekly.notes[0].some((n) => n.startsWith('Retention: 45')), 'the held retention still said');
    // A schedule never saved: the default with saved false; a change sends only itself.
    const first = await run({ ...SCH.DEFAULT_SCHEDULE, saved: false, retentionDays: 14 }, ok, { ...SCH.DEFAULT_SCHEDULE, saved: false });
    assert.deepEqual(first.sent, [['/.netlify/functions/backup', 'PUT', '{"retentionDays":14}']]);
    // The server's own 400: its words, beside the field it names.
    const refused = await run({ ...stored, timeUtc: '04:00' }, answerOf(400, { error: 'Time of day: "04:00" (not a time).', field: 'timeUtc' }));
    assert.deepEqual([refused.error, refused.field], [['', 'Time of day: "04:00" (not a time).'], [null, 'timeUtc']]);
    // An answer that proves nothing: may have been saved, no field.
    const lost = await run({ ...stored, timeUtc: '04:00' }, new TypeError('Failed to fetch'));
    assert.deepEqual([lost.error, lost.field, lost.schedule], [['', 'The schedule may have been saved — reload the page to see whether it was: The server could not be reached.'], [null, null], []]);
    const page = await run({ ...stored, timeUtc: '04:00' }, answerOf(502, { error: 'x', field: 'timeUtc' }));
    assert.deepEqual(page.field, [null, null], 'a field named by an answer that is not the server\'s own refusal is not said beside it');
    // WIRING: the notes and the default said under the form.
    assert.ok(BD.includes('setScheduleNotes(Array.isArray(data.scheduleNotes) ? data.scheduleNotes.filter((n) => typeof n === \'string\') : []);'));
    assert.ok(BD.includes('No schedule has been saved, so the default applies: {DEFAULT_WORDS}.') && BD.includes('{schedule.saved === false && ('));
    assert.ok(BD.includes("const DEFAULT_WORDS = `${DEFAULT_SCHEDULE.frequency} at ${DEFAULT_SCHEDULE.timeUtc} UTC, each snapshot kept ${DEFAULT_SCHEDULE.retentionDays} days`;"));
});

// ── WINDOWS ────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('WINDOWS: the Restore window restores the snapshot — says what it does, armed by RESTORE, its danger button "Restore", no notify box — RENDERED', () => {
    const snap = { id: 'bk_0123456789abcdef01234567', createdAt: '2026-12-07T21:45:00.000Z', type: 'scheduled', status: 'ready', stored: true, recordCount: 2394, sizeLabel: '2.1 MB' };
    const html = render(SCREEN.RestoreModal, { snap, zone: 'UTC', onClose: () => {} });
    assert.ok(html.includes('Restore this snapshot?') && html.includes('The snapshot of Dec 7, 2026, 9:45 PM, into this workspace.'));
    assert.ok(html.includes('Adds back what is missing — never changes or removes a record.'));
    assert.ok(html.includes('Records this workspace has lost since the snapshot was taken come back; anything made or edited since stays as it is.'));
    assert.ok(html.includes('comes back deactivated, with no sign-in'));
    assert.ok(html.includes('Settings come back only where this workspace has none — Slack then comes back disconnected; connect it again in Settings → Connected apps. Where this workspace has its settings, Slack stays as it is.'),
        'REGRESSION: the window says Slack comes back disconnected — only true where the settings row lands (the review\'s #9/#24)');
    assert.ok(!html.includes('<li>Slack comes back disconnected'));
    // Since §0.341 (C7; Jeff, 8 Dec: "skipping a wider set of erased people", "Refuse it"): the rule as erasedPlan runs it.
    assert.ok(html.includes('A person a GDPR Erasure request marked Completed in Settings → Data names by email address — a contact, lead, Dispatch customer, technician or member — is left out, with the logged emails, activities and tasks that are theirs alone, a Dispatch customer\'s locations, jobs and plan visits, and a technician\'s time off; a link or address naming them on a record that stays is cleared. Each is counted. An address an active member here holds is never left out.'),
        'the erased rule as it runs: by email address, while Completed (§0.341)');
    assert.ok(html.includes('A file from another workspace is refused — a restore takes only this workspace\'s own backups.'), 'another workspace\'s file (§0.341 C5)');
    assert.ok(!html.includes('leaves no one out'), 'REGRESSION (§0.341): a completed erasure can no longer be deleted or reopened');
    assert.ok(html.includes('2,394') && html.includes('2.1 MB') && html.includes('Scheduled'));
    assert.ok(html.includes('to confirm') && html.includes('placeholder="RESTORE"'));
    assert.ok(/<button[^>]*disabled=""[^>]*>Restore<\/button>/.test(html), 'unarmed: disabled until RESTORE is typed');
    assert.ok(!html.includes('Notify') && !html.includes('Download') && !html.includes('>Delete<'), 'REGRESSION: the notify box, a download, or "Delete"');
    assert.ok(!html.includes(snap.id), 'the id is opaque');
    const w = between(BD, 'export const RestoreModal = ', '// A stored snapshot\'s file');
    assert.ok(w.includes("{!result && <DataBtn label={loading ? 'Restoring…' : 'Restore'} danger disabled={!ready || loading} onClick={handleRestore}/>}"));
    assert.ok(w.includes("const ready = confirm.trim().toUpperCase() === 'RESTORE';") && w.includes('if (!ready || loading) return;'));
    assert.ok(!w.includes('setNotify') && !w.includes('downloadSnapshot'), 'REGRESSION: the Restore window downloads, or keeps a box that notifies no one');
    // The Import window shows the same answer and the same rules.
    const imp = between(BD, 'const ImportBackupModal = ', 'export const RestoreModal = ');
    assert.ok(imp.includes('<RestoreRules source="file"/>'));
    const file = render(SCREEN.RestoreRules, { source: 'file' });
    assert.ok(file.includes('Records in the file that this workspace does not have are added.') && file.includes('Records not in the file are left untouched.'));
    const answered = render(SCREEN.RestoreAnswer, { result: { imported: 3, errors: ['e1'], notes: ['n1', 'n2'] }, mayHaveWritten: false, done: 'Restore complete' });
    assert.ok(answered.includes('Restore complete') && answered.includes('3 records restored into this workspace.') && answered.includes('The page reloads on Close')
        && answered.includes('<div>e1</div>') && answered.includes('<div>n1</div><div>n2</div>'));
});

// ── HEALTH ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('HEALTH: "Backups running" reads the newest stored ready snapshot by the org\'s own cadence — never an import row, a failed one or one with no file — RUN', async () => {
    const settled = (body) => ({ status: 'fulfilled', value: answerOf(200, body) });
    const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
    const counts = async (body) => CARDS.liveCountsOf([undefined, undefined, undefined, undefined, settled(body)]);
    const daily = { frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '', saved: false };
    const fresh = await counts({ snapshots: [{ createdAt: ago(1), type: 'manual', status: 'ready', stored: true }], schedule: daily });
    assert.deepEqual([fresh.backupChecked, fresh.backupHealthy, fresh.backupFreq], [true, true, 'Daily']);
    const shadowed = await counts({ snapshots: [
        { createdAt: ago(1), type: 'import', status: 'ready', stored: false },
        { createdAt: ago(2), type: 'manual', status: 'failed', stored: true },
        { createdAt: ago(3), type: 'manual', status: 'ready', stored: false },
        { createdAt: ago(40), type: 'scheduled', status: 'ready', stored: true },
    ], schedule: daily });
    assert.equal(shadowed.backupHealthy, false, 'REGRESSION: an import, a failed or a fileless row read as a backup');
    assert.equal(shadowed.backupLastHours, 40, 'the card names the newest stored one');
    const weekly = { ...daily, frequency: 'Weekly', weekday: new Date(Date.now() - 3 * 86400e3).getUTCDay(), saved: true };
    assert.equal((await counts({ snapshots: [{ createdAt: ago(2 * 24), type: 'scheduled', status: 'ready', stored: true }], schedule: weekly })).backupHealthy, true, 'Weekly: taken two days ago, after the slot of its weekday — on time');
    assert.equal((await counts({ snapshots: [{ createdAt: ago(2 * 24), type: 'scheduled', status: 'ready', stored: true }], schedule: daily })).backupHealthy, false, 'the same snapshot on a Daily schedule is late');
    assert.equal((await counts({ snapshots: [{ createdAt: ago(9 * 24), type: 'scheduled', status: 'ready', stored: true }], schedule: weekly })).backupHealthy, false, 'nine days old is not');
    const none = await counts({ snapshots: [] , schedule: daily });
    assert.deepEqual([none.backupChecked, none.backupHealthy], [true, false]);
    assert.deepEqual(CARDS.healthChecksOf({}, { backupChecked: true, backupHealthy: true }).find((c) => c.id === 'backup'), { id: 'backup', label: 'Backups running', ok: true });
    assert.equal(CARDS.healthChecksOf({}, { backupChecked: true, backupHealthy: false, backupLastHours: 1 }).find((c) => c.id === 'backup').ok, false, 'hours alone pass nothing');
    assert.equal(CARDS.healthChecksOf({}, { backupHealthy: true }).find((c) => c.id === 'backup'), undefined, 'no answer, no check');
    const cat = read('src/Tabs/settings/catalogue.js').split('\n').find((l) => l.includes("id:'backup'"));
    assert.ok(cat.includes("desc:'Scheduled snapshots of your records; a restore adds back what is missing'") && !/point-in-time|daily/i.test(cat));
});

// ── GDPR ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('GDPR: an Erasure says backups keep the person until their retention deletes them — on a pass of the job once older than it — and what every new backup and every restore leave out once Completed, by one email address; a completed erasure stays as it is (§0.341 C7)', () => {
    const ex = read('src/Tabs/settings/data/ExportDetail.jsx');
    const words = ex.match(/^export const ERASURE_BACKUP_WORDS = '((?:[^'\\]|\\.)*)';$/m)?.[1].replace(/\\'/g, "'");
    assert.equal(words, 'Backups already taken keep this person until the backup retention deletes them (Settings → Data → Backup & restore: 7, 14, 30, 60 or 90 days — each is deleted on a pass of the backup job once it is older than that, the newest kept until a newer one is stored or it is 90 days old; a deletion that fails is tried again on every pass). '
        + 'An export file a run stored before then keeps them until it is deleted, 7 days after its run, and is not handed out once this request is marked Completed (an Accounts file excepted — it names no person). '
        + 'Once this request is marked Completed, every new backup, every restore and every export from this page (a scheduled run, a Run now, a Download now) leave out each contact, lead, Dispatch customer, technician and member whose email address is its Subject — '
        + 'with the logged emails, activities and tasks that are theirs alone, a Dispatch customer\'s locations, jobs and plan visits, and a technician\'s time off — and clear a link or address naming them on a record that stays; '
        + 'while an active member holds the address, nothing holding it is left out. So log the person\'s email address as the Subject — one address, like jane@example.com. '
        + 'A completed erasure cannot be edited or deleted; an Admin can reopen it with a reason.');
    for (const old of ['no backup is deleted', 'no longer leaves them out']) assert.ok(!ex.includes(old), `REGRESSION (§0.341): "${old}"`);
    // F1 (§0.341 C6): Mark complete deletes nothing — said on the queue and on the press.
    assert.ok(ex.includes("title={d.type === 'erasure' ? COMPLETE_DELETES_NOTHING : undefined}"));
    for (const old of ['7 to 90 days', 'never brings them back']) assert.ok(!ex.includes(old), `REGRESSION: "${old}" (the review's #8/#20, #21)`);
    assert.ok(ex.includes("{type === 'erasure' && <div style={{ marginTop:6, fontSize:12, color:T.inkMid }}>{ERASURE_BACKUP_WORDS}</div>}"), 'the new request\'s window, for an Erasure');
    assert.ok(ex.includes('desc={`Data Subject Requests — respond within 30 days per GDPR Art. 15–17. Erasure: ${ERASURE_BACKUP_WORDS} ${COMPLETE_DELETES_NOTHING}`}'), 'the queue');
    // The Backup page's Snapshots card: a snapshot taken before the erasure still holds them (Jeff, 8 Dec: "Say it in words").
    const bd = read('src/Tabs/settings/data/BackupDetail.jsx');
    assert.ok(bd.includes("export const SNAPSHOT_ERASURE_WORDS = 'A snapshot taken before a GDPR erasure was marked Completed still holds that person — its Download is the file as it was taken; a restore of it leaves them out. One taken while it was Completed stays without them, even if the request is reopened.';"));
    assert.ok(bd.includes('desc={`Newest first, in your time (${zone}). A stored snapshot can be downloaded or restored. ${SNAPSHOT_ERASURE_WORDS}`}>'));
});

// The GDPR queue's press and window (§0.341 C6; the grading's survivors): Mark complete shows a request the server hands
// back as stored — "already" said as nothing, any other refusal said and never put back over it; a landed completion
// says the records still holding the address; a new erasure whose Subject names no single address is refused in words,
// nothing sent. RUN: each handler extracted from the screen and run.
test('GDPR: Mark complete adopts the request the server hands back — "already" said as nothing, a completed erasure or a stale row said and shown as stored; the records still holding the address said; a new erasure naming no single address refused before it is sent — RUN (§0.341 C6)', async () => {
    const ex = read('src/Tabs/settings/data/ExportDetail.jsx');
    const D = await import(new URL('src/utils/dsrRules.js', ROOT).href);
    const press = between(ex, '    const handleDsrStatus = async (dsr, newStatus) => {', '\n    };') + '\n    };';
    const answerOf = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
    const run = async (answer) => {
        const st = { dsr: [{ id: 'dsr_1', type: 'erasure', subject: 'gone@example.com', status: 'in-progress', notes: null }], said: [], notices: [] };
        const h = new Function('setDsrItems', 'dbFetch', 'setDsrNotice', 'setActionError', 'errorSched', 'writeRefusalOf', 'refusalError', 'unknownOf', 'maybeSaid', 'failureWords',
            `${press}\nreturn handleDsrStatus;`)(
            (f) => { st.dsr = f(st.dsr); }, async () => answer, (v) => st.notices.push(v),
            (v) => { if (typeof v !== 'function') st.said.push(v); }, { current: null },
            W.writeRefusalOf, W.refusalError, W.unknownOf, W.maybeSaid, W.failureWords);
        await h(st.dsr[0], 'completed');
        return st;
    };
    const STORED = { id: 'dsr_1', type: 'erasure', subject: 'gone@example.com', status: 'completed', notes: 'done by Kai' };
    // "already": an earlier press landed — the request as stored, nothing said.
    const already = await run(answerOf(409, { error: D.ALREADY_WORDS, code: 'already', dsr: STORED }));
    assert.deepEqual(already.dsr, [STORED], 'REGRESSION: an earlier press that landed not shown as stored');
    assert.deepEqual(already.said, [], 'REGRESSION: "already" said as a refusal');
    // A completed erasure (or a row changed since): shown as stored, its words said — never put back over it.
    const done = await run(answerOf(409, { error: D.ERASURE_DONE_WORDS, code: 'completedErasure', dsr: STORED }));
    assert.deepEqual(done.dsr, [STORED], 'REGRESSION: the request as stored not shown, or put back over it');
    assert.deepEqual(done.said, [`Request dsr_1 was not marked complete — ${D.ERASURE_DONE_WORDS}`]);
    // A body naming another request is not this row: refused, put back, said.
    const other = await run(answerOf(409, { error: D.STALE_WORDS, code: 'stale', dsr: { ...STORED, id: 'dsr_9' } }));
    assert.deepEqual(other.dsr.map((d) => d.status), ['in-progress'], 'put back');
    assert.deepEqual(other.said, [`Request dsr_1 was not marked complete — ${D.STALE_WORDS}`]);
    // Landed with the records here still holding the address: said, kept until closed.
    const held = await run(answerOf(200, { dsr: STORED, notice: D.stillHeldWords(3) }));
    assert.deepEqual(held.dsr, [STORED]);
    assert.deepEqual(held.notices, [`Request dsr_1: ${D.stillHeldWords(3)}`], 'REGRESSION: the records still holding the address unsaid');
    assert.deepEqual((await run(answerOf(200, { dsr: STORED, notice: '' }))).notices, [], 'no records still holding it: nothing said');
    // The new request's window: an erasure whose Subject names no single address is refused here, in the server's words.
    const save = between(ex, '    const handleSave = async () => {\n        if (!subject.trim()) return;', '\n    };') + '\n    };';
    const saveRun = async (subject, type) => {
        const st = { errors: [], sent: [] };
        const h = new Function('subject', 'type', 'notes', 'newId', 'setSaveError', 'setSaving', 'onSave', 'erasureSubjectRefusal', `${save}\nreturn handleSave;`)(
            subject, type, '', 'dsr_new', (v) => st.errors.push(v), () => {}, async (body) => { st.sent.push(body); return null; }, D.erasureSubjectRefusal);
        await h();
        return st;
    };
    const refused = await saveRun('Jane Doe', 'erasure');
    assert.deepEqual(refused.sent, [], 'REGRESSION: an erasure naming no address sent');
    assert.deepEqual(refused.errors, [D.erasureSubjectRefusal('Jane Doe')]);
    assert.deepEqual((await saveRun('Jane <jane@example.com>', 'erasure')).sent, [{ id: 'dsr_new', subject: 'Jane <jane@example.com>', type: 'erasure', notes: null }], 'one address: sent');
    assert.deepEqual((await saveRun('Jane Doe', 'access')).sent.length, 1, 'an access request names any subject');
});

// ── POLICY (for Jeff's review) ─────────────────────────────────────────────────────────────────────────────────────────
test('POLICY: the privacy policy names Cloudflare R2 among the sub-processors, the backups\' and the exports\' retention in §6 and the Deletion bullet; its date moved', () => {
    const p = read('public/privacy-policy.html');
    assert.ok(p.includes('<div class="hero-date">Effective Date: December 8, 2026</div>'));
    const subs = between(p, '<h3>5.1 Sub-Processors & Service Providers</h3>', '<h3>5.2');
    // Moved pin (§0.342): R2 holds the scheduled export files too.
    assert.ok(subs.includes('<strong>Cloudflare</strong> — R2 object storage that holds the documents you upload, your organization\'s backups and its scheduled export files.'));
    const s6 = between(p, '<div class="section" id="s6">', '<!-- 7 -->');
    assert.ok(s6.includes('7, 14, 30, 60 or 90 days (30 by default)') && s6.includes('A snapshot contains no passwords, API keys or other credentials.'));
    // §0.341 (Jeff, 8 Dec: "stay with 90 day deletion policy", "Backup ceiling now"; B-1): the mechanism as the job runs it.
    assert.ok(s6.includes('Each snapshot is deleted by the backup job, which runs every 15 minutes, on a pass after the snapshot is older than the retention period your organization\'s Admin chooses — 7, 14, 30, 60 or 90 days (30 by default). '
        + 'The newest snapshot is kept until a newer one is stored, and is deleted the same way once it is older than 90 days. '
        + 'If the retention period saved is not one of those, snapshots are deleted once they are older than 90 days. '
        + 'A deletion that fails is tried again on every pass and recorded in your organization\'s audit log.'), 'the ceiling in §6 (§0.341)');
    for (const old of ['no snapshot is deleted until one is chosen', 'the newest snapshot is kept until a newer one replaces it']) assert.ok(!s6.includes(old), `REGRESSION (§0.341): §6 says "${old}"`);
    // Since §0.341 (C7): every new backup and every restore, by the wider rule; the 90-day ceiling.
    assert.ok(p.includes('<li><strong>Deletion:</strong> Request that we delete your personal data, subject to legal retention requirements. Data already copied into a backup snapshot stays in that snapshot until it is deleted under your organization\'s backup retention period (see Backups in section 6: each snapshot is deleted on a pass of the backup job after it is older than that period — the newest kept until a newer one is stored or it is 90 days old — and a deletion that fails is tried again on every pass). '
        + 'Once your organization marks an erasure request completed, every new backup, every restore and every export leave out the contacts, leads, field-service customers and technicians, and members whose email address is that request\'s subject (unless an active member of your organization holds that address, when nothing holding it is left out), with the logged emails, activities and tasks that are theirs alone, and clear a link naming you on a record that stays. '
        + 'An export file the Service stored before then keeps that data until it is deleted, 7 days after its run, and is no longer handed out (an export of accounts, which names no person, excepted). '
        + 'Other records that mention you by name or in free text remain until your organization deletes them.</li>'), 'moved pin (§0.342): every export leaves them out; an older file is not handed out');
    // §0.342 (Jeff, 8 Dec: "Stored, emailed link", "7 days", "Every export", "Refuse it", "Keep direct download"): the exports' retention in §6.
    assert.ok(s6.includes('An export made at once is handed to the Admin\'s browser and is not kept by the Service. Each scheduled run\'s file is kept by the Service for 7 days and is then deleted by the export job')
        && s6.includes('emailed a link to the Service, never the file or any of its records'), 'the exports in §6 (§0.342)');
    assert.ok(!p.includes('other records that mention you may come back'), 'REGRESSION (§0.341): the restore-only words');
    for (const old of ['(at most 90 days)', 'a restore never brings that data back', 'no snapshot is kept more than 90 days', 'none is kept past 90 days']) assert.ok(!p.includes(old), `REGRESSION: the policy says "${old}" (the review's #8/#20, #21)`);
    assert.ok(p.includes('If you cancel or terminate your account, we will delete your data within 90 days unless we are legally required to retain it longer.'), 'the cancellation promise as it stood — not changed here');
});

test('WIRING: this file runs in the harness — in SUITES', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/backup-screen.test.mjs'), 'SUITES runs this file');
});
