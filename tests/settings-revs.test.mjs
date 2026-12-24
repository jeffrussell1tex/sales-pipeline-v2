// The stale settings save (state §0.224 — batch 4b-3, step B; Jeff, 2 Nov: "Revision per key", "Three commits",
// "Re-read settings once", "Retry, then refuse", "Take all Recommended"). B-1, the server: a save writes only its own
// keys, each with a revision token compared in the write itself; a stale one is refused, nothing written; every other
// writer of the row merges only its own keys and sets their tokens.
//
//   R1  the pure rules, run: tokens read, what a save says it loaded, its keys, the stale ones, what it writes
//   R2  every key a token covers is a key the PUT stores (but the server's own), plus the columns
//   R3  the PUT: the order — the early refusal straight after the read, the write's own compare, refused before the audit
//   R4  the PUT's write: the patch alone, merged in SQL, its tokens; the renames only by this save; the answers
//   R5  the SQL merge: the row as an object, tokens nested and last, the dropped keys parenthesised, no jsonb_set
//   R6  the other writers: the removal, the restore's clean-up, the restore, Train now, integration requests, the seed
//   R7  THE GUARD: every write of the settings row, in any function file, script or db script, is one named here
//   R8  the suites list holds this file
//   R9  the handler run: what a save answers and compares for a key it derived, and an old key taken nowhere (state §0.409)
//   R10 the row an integration request makes: the app's ten markets, as a first settings save's (state §0.409)
//   R11 THE GUARD: every key the PUT stores is sent by some screen's settings save, or named here with why (state §0.409)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import { ask, load } from './gates/engine.mjs';
import { DEFAULT_SETTINGS } from '../src/utils/settingsDefaults.js';
import {
    COLUMN_KEYS, REV_KEYS, STALE_ERROR, revsOf, ifRevsOf, bodyKeys, revKeysOf, staleKeys, writtenKeys, columnsSent,
    revsMinted, keysDropped, pick,
} from '../src/utils/settingsRevs.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const code = (src) => src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const inOrder = (s, ...texts) => { let at = 0; for (const x of texts) { const i = s.indexOf(x, at); if (i < 0) return x; at = i + x.length; } return true; };
const count = (s, sub) => s.split(sub).length - 1;

// ── R1 — the pure rules ───────────────────────────────────────────────────────

test('R1 — the rules, run: a stored token is text; a save names a token or null per key, or nothing (Q6); its keys; the stale ones; what it writes', () => {
    // revsOf: only text tokens, only from an object.
    assert.deepEqual(revsOf({ revs: { teams: 'a', spiffs: 7, territories: null, pipelines: 'b' } }), { teams: 'a', pipelines: 'b' });
    assert.deepEqual(revsOf({ revs: ['a'] }), {});
    assert.deepEqual(revsOf(null), {});
    assert.deepEqual(revsOf({}), {});
    // ifRevsOf: absent → unchecked (Q6); an object of tokens or nulls → checked; anything else → a 400.
    assert.deepEqual(ifRevsOf({ teams: [] }), { checked: false });
    assert.deepEqual(ifRevsOf(null), { checked: false });
    assert.deepEqual(ifRevsOf({ teams: [], ifRevs: { teams: 'a', territories: null } }), { checked: true, revs: { teams: 'a', territories: null } });
    for (const bad of [null, 'a', ['a'], { teams: 7 }, { teams: {} }, { teams: undefined }]) {
        assert.equal(ifRevsOf({ ifRevs: bad }).error, 'ifRevs must name a revision or null for each key.', JSON.stringify(bad));
    }
    // bodyKeys: a copy, without ifRevs or revs — a body never writes tokens.
    const body = { teams: [1], ifRevs: { teams: 'a' }, revs: { teams: 'forged' } };
    const data = bodyKeys(body);
    assert.deepEqual(data, { teams: [1] });
    data.approvalTiers = [];
    assert.ok(!('approvalTiers' in body), 'a copy: the approvals block never touches the caller\'s body');
    // revKeysOf: only the keys a token covers.
    assert.deepEqual(revKeysOf({ teams: [], companyName: 'x', integrationRequests: {}, junk: 1, revs: {} }), ['teams', 'companyName']);
    // staleKeys: a key the save names no token for reads as "none" — fails closed when one is stored.
    assert.deepEqual(staleKeys({ teams: 'a' }, { teams: 'a' }, ['teams']), []);
    assert.deepEqual(staleKeys({ teams: 'a' }, { teams: 'b' }, ['teams']), ['teams']);
    assert.deepEqual(staleKeys({ teams: null }, {}, ['teams']), [], 'expected none, none stored');
    assert.deepEqual(staleKeys({ teams: null }, { teams: 'b' }, ['teams']), ['teams'], 'expected none, one stored since');
    assert.deepEqual(staleKeys({}, { territories: 'b' }, ['territories']), ['territories'], 'a key left out of ifRevs is "none"');
    assert.deepEqual(staleKeys({ teams: 'a' }, { teams: 'a', spiffs: 'z' }, ['teams']), [], 'only the keys sent');
});

test('R1b — what a save writes: its keys the PUT stores, never integrationRequests; the key only when set, cleared or moved; the AI blob when it needs its scrub; the columns sent', () => {
    const stored = ['teams', 'spiffs', 'aiSettings', 'anthropicApiKey', 'integrationRequests', 'approvalTiers', 'approvalRouting'];
    assert.deepEqual(writtenKeys({ teams: [], junk: 1 }, stored), ['teams']);
    assert.deepEqual(writtenKeys({ integrationRequests: {} }, stored), [], 'the server\'s own (Q15)');
    assert.deepEqual(writtenKeys({ anthropicApiKey: null }, stored, { keyAction: null }), [], 'a clear of no key writes nothing');
    assert.deepEqual(writtenKeys({ anthropicApiKey: 'sk-x' }, stored, { keyAction: 'set' }), ['anthropicApiKey']);
    assert.deepEqual(writtenKeys({ spiffs: [] }, stored, { keyAction: 'migrated', aiScrubbed: true }), ['spiffs', 'anthropicApiKey', 'aiSettings']);
    assert.deepEqual(writtenKeys({ aiSettings: {} }, stored, { aiScrubbed: true }), ['aiSettings'], 'once');
    assert.deepEqual(writtenKeys({ approvalTiers: [], approvalRouting: 'role' }, stored), ['approvalTiers', 'approvalRouting'], 'the pair the approvals block fills');
    const row = { companyName: 'Acme', companyLogo: null, fiscalYearStart: '4', taskTypes: ['Call'], verticalMarkets: [], stages: ['A'], painPoints: ['P'] };
    assert.deepEqual(columnsSent({ teams: [] }, row), {}, 'a column not sent is not written');
    assert.deepEqual(columnsSent({ companyName: 'x', funnelStages: [], painPoints: [] }, row), { companyName: 'Acme', stages: ['A'], painPoints: ['P'] }, 'as the row builds them');
    assert.deepEqual(columnsSent({ fiscalYearStart: 4, taskTypes: [], verticalMarkets: [], companyLogo: '' }, row), { fiscalYearStart: '4', taskTypes: ['Call'], verticalMarkets: [], companyLogo: null });
    let n = 0;
    assert.deepEqual(revsMinted(['teams', 'teams', 'spiffs'], () => 't' + (++n)), { teams: 't1', spiffs: 't2' }, 'one each');
    assert.deepEqual(keysDropped({ teams: [], roles: {}, revs: {} }, new Set(['teams', 'revs'])), ['roles'], 'a retired key (§0.171)');
    assert.deepEqual(keysDropped(null, new Set()), []);
    assert.deepEqual(pick({ a: 1, b: 2 }, ['a', 'c']), { a: 1 });
    assert.equal(STALE_ERROR, 'These settings changed since this page loaded. Reload the page to see the latest, then make your change again.');
});

// ── R2 — the keys ─────────────────────────────────────────────────────────────

// The keys of the PUT's own list.
const putKeys = () => {
    const s = code(read('netlify/functions/settings.mjs'));
    const block = s.slice(s.indexOf('const extra = {'), s.indexOf('anthropicApiKey:  encryptedApiKey,') + 'anthropicApiKey:'.length);
    return [...block.matchAll(/^\s{16}([A-Za-z]+):/gm)].map((m) => m[1]);
};

test('R2 — every key a token covers is a key the settings PUT stores (but integrationRequests, the server\'s), and the PUT\'s own columns', () => {
    const s = code(read('netlify/functions/settings.mjs'));
    const keys = putKeys();
    assert.ok(!keys.includes('priceBookProducts'), 'the old price book list, sent and read by nothing (state §0.409)');
    // 81 since §0.287 (23 Nov): the PUT's keys as measured — at 80 one key could leave the list unseen, and a key the
    // PUT's list leaves out is reset on every save.
    assert.ok(keys.length >= 81, `the PUT's keys read: ${keys.length}`);
    assert.deepEqual([...REV_KEYS].sort(), [...keys.filter((k) => k !== 'integrationRequests' && k !== 'dealModel'), ...COLUMN_KEYS].sort());
    assert.deepEqual(COLUMN_KEYS, ['companyName', 'companyLogo', 'fiscalYearStart', 'taskTypes', 'verticalMarkets']);
    for (const k of COLUMN_KEYS) assert.match(s, new RegExp(`'${k}'\\s+in data\\s*\\?`), `${k} is a column the PUT writes when sent`);
});

// ── R3 — the PUT's order ──────────────────────────────────────────────────────

test('R3 — the settings PUT: what the save loaded read off the body, the read, the early refusal, the checks, the write and its compare, a refusal before the roster and the audit', () => {
    const s = code(read('netlify/functions/settings.mjs'));
    const put = s.slice(s.indexOf("if (event.httpMethod === 'PUT') {"));
    assert.equal(inOrder(put,
        'const sent = ifRevsOf(body);',
        'if (sent.error) return { statusCode: 400, headers, body: JSON.stringify({ error: sent.error }) };',
        'const data = bodyKeys(body);',
        'const sentKeys = revKeysOf(data);',
        "const existingExtra = existing.length > 0 ? (existing[0].extra || {}) : {};",
        'const readRevs = revsOf(existingExtra);',
        'const stale = sent.checked ? staleKeys(sent.revs, readRevs, sentKeys) : [];',
        "if (stale.length) return { statusCode: 409, headers, body: JSON.stringify({ error: STALE_ERROR, code: 'stale', stale }) };",
        'data.approvalRouting = mode;',
        'for (const key of SETTINGS_LISTS) {',
        'const teamNamed =',
        'const linked = await checkSettingsLinks(data, existingExtra, orgId);',
        'const extra = {',
        'const written = writtenKeys(data, Object.keys(extra), { keyAction, aiScrubbed });',
        'const upsert = db.insert(settings)',
        'const renaming = renames.map(',
        'if (putSeam.beforeWrite) await putSeam.beforeWrite();',
        'try { [landed, ...renamedRows] = (await db.batch([...locked, upsert, ...ungiven, ...renaming, ...carrying, ...levelCarrying])).slice(locked.length); }',   // a licence level's rename too (§0.324)
        'catch (err) { if (!lostFirstInsert(err) && !batchLost(err)) throw err; }',   // a level taken as it was dropped, or a deadlock with the write that took it (§0.446)
        'if (!landed.length) {',
        'const moved = compared.filter((k) => (revsOf(now?.extra)[k] ?? null) !== (readRevs[k] ?? null));',
        'if ((!sent.checked || !moved.some((k) => sentKeys.includes(k))) && retry < 2) return handle(event, retry + 1);',
        "return { statusCode: 409, headers, body: JSON.stringify({ error: STALE_ERROR, code: 'stale', stale: moved }) };",
        'const membersRenamed = renamedRows.reduce(',
        'if (membersRenamed) invalidateRoster(orgId);',
        'await writeAudit(orgId, {',
    ), true, 'REGRESSION: the PUT\'s order — a stale list asked about, or a refused write renamed, uncached or audited');
    // The retry is counted inside, never in the runtime's arguments: it calls handler(event, context, callback) (the review).
    assert.ok(s.includes('const handle = async (event, retry) => {'), 'a retry is counted');
    assert.ok(s.includes('export const handler = (event) => handle(event, 0);'), "REGRESSION: the retry count is the runtime's callback — no save is ever tried again");
    assert.doesNotMatch(s, /export const handler = async \(event, context/, "never a third parameter on the runtime's function");
    // An org's first two saves at once: the second's insert meets the row the first made — a lost race, tried again.
    assert.ok(s.includes("const ROW_KEYS = ['settings_pkey', 'settings_org_id_uniq'];"));
    assert.ok(s.includes("const lostFirstInsert = (err) => [err, err?.cause].some((e) => e?.code === '23505'"), 'only a unique violation');
    assert.ok(s.includes("&& (ROW_KEYS.includes(e?.constraint) || ROW_KEYS.some((c) => String(e?.message || '').includes(`\"${c}\"`))));"), "only on the row's own keys — never the web form's token");
    assert.ok(s.includes('export const putSeam = { beforeWrite: null };'), 'the seam, set by no caller');
    assert.equal(count(s, 'putSeam.beforeWrite'), 2, 'read once, awaited once — nowhere set');
    // Refused in the write: the keys that moved since this read, from a fresh read — never the row's values (J-B4).
    assert.ok(s.includes("const [now] = await db.select({ extra: settings.extra }).from(settings).where(eq(settings.orgId, orgId));"), 'in this org');
    assert.doesNotMatch(put, /code: 'stale'[^}]*current/, 'a refusal carries no values (J-B4: the screen reads settings again)');
});

// ── R4 — the PUT's write ──────────────────────────────────────────────────────

test('R4 — the PUT writes the patch alone, merged in SQL, compared on the tokens it read; the renames only by this save; the answers', () => {
    const s = code(read('netlify/functions/settings.mjs'));
    assert.ok(s.includes("import { COLUMN_KEYS, STALE_ERROR, revsOf, ifRevsOf, bodyKeys, revKeysOf, staleKeys, writtenKeys, columnsSent, revsMinted, keysDropped, pick } from '../../src/utils/settingsRevs.js';"));
    assert.ok(s.includes("import { mintRev, revUnchanged, extraMerged } from './_settingsRevs.mjs';"));
    // What it writes: the scrub's own test, the keys written, a token for each, the compare over written and sent.
    assert.ok(s.includes("const aiScrubbed = !('aiSettings' in data) && JSON.stringify(scrubAiSettings(existingExtra.aiSettings) ?? null) !== JSON.stringify(existingExtra.aiSettings ?? null);"), 'REGRESSION: a stored blob\'s junk no longer scrubbed on a save (the scrub\'s own test)');
    assert.ok(s.includes('const patch = pick(extra, written);'));
    assert.ok(s.includes('const newRevs = revsMinted([...written.filter((k) => !(aiScrubbed && k === \'aiSettings\')), ...COLUMN_KEYS.filter((k) => k in data)], mintRev);'), 'a token only for what is written, but the scrub (§0.409 — R9)');
    // And the keys its licence checks read without writing them (state §0.325; tests/license-writes.test.mjs LW4).
    assert.ok(s.includes('const compared = [...new Set([...Object.keys(newRevs), ...sentKeys, ...readAlso])];'));
    assert.ok(s.includes("const dropped = keysDropped(existingExtra, new Set([...Object.keys(extra), 'revs']));"), 'a retired key dropped by the list (§0.171), never revs');
    // The write: the insert's whole new row; the update's SQL merge, compared in the same statement.
    assert.ok(s.includes('const upsert = db.insert(settings).values({ ...dbRow, extra: { ...settingsSeeds(), ...patch, revs: newRevs } }).onConflictDoUpdate({'));
    assert.ok(s.includes('setWhere: and(eq(settings.orgId, orgId), ...compared.map((k) => revUnchanged(k, readRevs[k] ?? null))),'), 'REGRESSION: a stale write lands — the compare not in the write');
    assert.ok(s.includes('set: { orgId, ...columnsSent(data, dbRow), extra: extraMerged(patch, dropped, newRevs), updatedAt: dbRow.updatedAt },'), 'REGRESSION: the whole row written from the read');
    assert.ok(s.includes('}).returning({ id: settings.id });'), 'it says whether it wrote');
    assert.doesNotMatch(s, /excluded/, 'never the insert\'s values over the row');
    assert.doesNotMatch(s, /extra:\s*dbRow\.extra/, 'REGRESSION: the whole literal written');
    // The renames: only while the list as written by THIS save names the team — its own random token.
    assert.ok(s.includes("jsonb_build_object('id', ${id}::text, 'name', ${name}::text))\n                        and ${settings.extra}->'revs'->>'teams' = ${newRevs.teams}::text)`))"), 'REGRESSION: a save refused in its write still renames its members');
    // The audit: the keys sent and written — never ifRevs, revs or integrationRequests.
    assert.ok(s.includes("const changedKeys = Object.keys(data).filter(k => k !== 'anthropicApiKey' && (written.includes(k) || COLUMN_KEYS.includes(k)));"));
    // The answers: the GET every token; the 200 those of the keys sent, never a derived key's but the key Features moved (R9b).
    assert.ok(s.includes('                revs: revsOf(row.extra),'), 'the GET answers the tokens');
    assert.ok(s.includes("body: JSON.stringify({ success: true, anthropicApiKeySet: !!encryptedApiKey, revs: pick(newRevs, [...sentKeys, ...(keyAction === 'migrated' && 'aiSettings' in data ? ['anthropicApiKey'] : [])]), ...(dealsRescored ? { dealsRescored } : {}),\n                ...(renamedStages.length ? { renamed: "), 'REGRESSION: a token answered for a value the screen does not hold');
});

// ── R5 — the SQL ──────────────────────────────────────────────────────────────

test('R5 — _settingsRevs.mjs: the row as an object; tokens merged nested and last; the dropped keys parenthesised; seeds under the row, an older row\'s columns first; no jsonb_set', () => {
    const s = code(read('netlify/functions/_settingsRevs.mjs'));
    assert.ok(s.includes("export const mintRev = () => randomBytes(16).toString('base64url');"), 'a random token');
    assert.ok(s.includes("const extraObj = sql`(case when jsonb_typeof(${settings.extra}) = 'object' then ${settings.extra} else '{}'::jsonb end)`;"));
    assert.ok(s.includes("sql`jsonb_build_object('revs', (case when jsonb_typeof(${settings.extra}->'revs') = 'object' then ${settings.extra}->'revs' else '{}'::jsonb end) || ${JSON.stringify(newRevs)}::jsonb)`;"), 'REGRESSION: the tokens merged at the top — other keys\' tokens wiped');
    assert.ok(s.includes("export const revUnchanged = (key, read) => sql`(case when jsonb_typeof(${settings.extra}->'revs'->${key}::text) = 'string' then ${settings.extra}->'revs'->>${key}::text end) is not distinct from ${read}::text`;"), 'none read matches none stored, and what is no text is none (§0.409)');
    assert.ok(s.includes('const kept = dropped.reduce((acc, k) => sql`(${acc} - ${k}::text)`, extraObj);'), 'each drop in its own parentheses');
    assert.ok(s.includes('return sql`((${seedsUnder()} || ${kept}) || ${JSON.stringify(patch)}::jsonb) || ${revsBumped(newRevs)}`;'), 'REGRESSION: the merge\'s order — seeds over the row, or the row over the save');
    assert.ok(s.includes('sql`(${extraObj} || ${JSON.stringify(patch)}::jsonb) || ${revsBumped(newRevs)}`;'), 'another writer: the row, its keys, their tokens');
    assert.ok(s.includes("(case when jsonb_typeof(${column}) = 'array' and ${column} <> '[]'::jsonb then ${column} else ${JSON.stringify(seeds[key])}::jsonb end)"), 'REGRESSION (J-B3): an older row\'s own stages hidden under the default');
    assert.ok(s.includes("${fromColumn(settings.stages, 'funnelStages')} || ${fromColumn(settings.painPoints, 'painPoints')}"));
    assert.doesNotMatch(s, /jsonb_array_length/, 'a length raises on what is no list (§0.409)');
    assert.doesNotMatch(s, /jsonb_set/, 'never a nested set — it writes nothing where the parent is missing');
});

// ── R6 — the other writers ────────────────────────────────────────────────────

test('R6 — every other writer merges only its keys: the removal and the restore\'s clean-up with tokens, the restore minting every token, Train now and integration requests guarded on what they read', () => {
    const l = code(read('netlify/functions/_links.mjs'));
    assert.ok(l.includes("import { revsMinted, revsOf } from '../../src/utils/settingsRevs.js';") && l.includes("import { mintRev, extraPatched, revUnchanged } from './_settingsRevs.mjs';"));
    assert.equal(count(l, 'extraPatched('), 2, 'the removal and the restore\'s clean-up');
    assert.doesNotMatch(l, /coalesce\(\$\{settings\.extra\}, '\{\}'::jsonb\) \|\|/, 'REGRESSION: a settings write with no token');
    const b = code(read('netlify/functions/backup.mjs'));
    assert.ok(b.includes("import { REV_KEYS, revsMinted } from '../../src/utils/settingsRevs.js';"));
    assert.ok(b.includes("                delete extra.anthropicApiKey;\n                extra.revs = revsMinted(REV_KEYS, mintRev);\n                return { ...r, id: orgId, extra };"), 'REGRESSION (J-B13): a file\'s tokens kept — a tab that loaded before the restore passes');
    const sl = code(read('netlify/functions/score-leads-batch.mjs'));
    assert.ok(sl.includes("import { mintRev, extraPatched } from './_settingsRevs.mjs';"));
    assert.ok(sl.includes("const newRevs = revsMinted(['leadScoring'], mintRev);"));
    const t = code(read('netlify/functions/train-lead-model.mjs'));
    assert.ok(t.includes('revs:         r.revs,'));
});

// ── R7 — THE GUARD ────────────────────────────────────────────────────────────

// Every write of the settings row, by file, and why it is safe: each merges only its keys and sets their tokens.
const WRITERS = {
    'netlify/functions/settings.mjs': { insert: 1, update: 0, why: 'the PUT: the patch, compared on its tokens in the write (R3, R4)' },
    'netlify/functions/_links.mjs': { insert: 0, update: 2, why: 'removeWithLists and clearSettingsLinks: extraPatched, guarded on what they read (R6)' },
    'netlify/functions/score-leads-batch.mjs': { insert: 0, update: 1, why: 'scoreOrg: the rules alone, guarded on them as read (train-now.test.mjs)' },
    'netlify/functions/_dealScore.mjs': { insert: 0, update: 1, why: 'scoreOrgDeals: dealModel alone, guarded on it as read; no token — no screen saves the key (deal-score-server.test.mjs)' },
    'netlify/functions/_licenseRename.mjs': { insert: 0, update: 1, why: "a renamed licence level's job templates and their token, in the PUT's batch, only while the levels' token is the save's (license-levels.test.mjs, §0.324)" },
    'netlify/functions/_stageRename.mjs': { insert: 0, update: 1, why: "a renamed stage's key of dealModel, in the PUT's batch, only while its token is the save's; no token — no screen saves the key (stages.test.mjs)" },
    'netlify/functions/integration-requests.mjs': { insert: 1, update: 1, why: 'one request merged while none is stored; no token — no screen saves the key, Q15 (connected-apps.test.mjs)' },
    'scripts/seed-qa-org.mjs': { insert: 0, update: 1, why: 'the keys it adds, while missing, with tokens (qa-seed.test.mjs)' },
};
// The restore writes the row through upsertChunked, named here: its ownSettings mints every token (R6).
const BY_HAND = { 'netlify/functions/backup.mjs': 'ownSettings: every key a new token, never the file\'s' };

const filesIn = (dir, keep) => readdirSync(new URL(dir, ROOT)).filter(keep).map((f) => dir + f);
// The local names a file gives the settings table: an import from the schema (aliased or not), or the schema module's.
function settingsNames(src) {
    const names = new Set();
    for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*'[./]*db\/schema\.js'/g)) {
        for (const part of m[1].split(',')) {
            const [orig, alias] = part.trim().split(/\s+as\s+/);
            if (orig === 'settings') names.add(alias || orig);
        }
    }
    for (const m of src.matchAll(/const\s+(\w+)\s*=\s*await import\('[./]*db\/schema\.js'\)/g)) names.add(m[1] + '.settings');
    return names;
}
const writesOf = (src, names, verb) => [...names].reduce((n, name) => n + count(src, `.${verb}(${name})`), 0);

test('R7 — THE GUARD: every write of the settings row — in any function file, script or db script — is one named, merging only its keys with their tokens', () => {
    const files = [
        ...filesIn('netlify/functions/', (f) => f.endsWith('.mjs')),
        ...filesIn('scripts/', (f) => f.endsWith('.mjs') && !f.startsWith('mutate-')),
        ...filesIn('db/', (f) => f.endsWith('.mjs')),
    ];
    let seen = 0;
    for (const f of files) {
        const src = code(read(f));
        const names = settingsNames(src);
        const got = { insert: writesOf(src, names, 'insert'), update: writesOf(src, names, 'update') };
        if (!got.insert && !got.update) continue;
        seen += 1;
        assert.ok(f in WRITERS, `${f} writes the settings row (${JSON.stringify(got)}) — merge only its keys, set their tokens, and name it here (state §0.224)`);
        assert.deepEqual(got, { insert: WRITERS[f].insert, update: WRITERS[f].update }, `${f}: ${WRITERS[f].why}`);
    }
    assert.equal(seen, Object.keys(WRITERS).length, 'every named writer still writes');
    for (const f of Object.keys(BY_HAND)) assert.ok(read(f).includes('extra.revs = revsMinted(REV_KEYS, mintRev);'), `${f}: ${BY_HAND[f]}`);
    // The guard's own reading, on made-up files.
    assert.deepEqual([...settingsNames("import { users, settings as settingsTable } from '../../db/schema.js';")], ['settingsTable']);
    assert.deepEqual([...settingsNames("import { settings } from '../../db/schema.js';")], ['settings']);
    assert.deepEqual([...settingsNames("const S = await import('../db/schema.js');")], ['S.settings']);
    assert.equal(writesOf('db.update(settingsTable).set({})', new Set(['settingsTable']), 'update'), 1);
    assert.equal(writesOf('db.update(users).set({})', new Set(['settings']), 'update'), 0);
});

// ── R8 ────────────────────────────────────────────────────────────────────────

test('R8 — the suites: this file is graded by the harness; the integration suite runs in test:int', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/settings-revs.test.mjs'), 'SUITES runs this file');
    assert.ok(JSON.parse(read('package.json')).scripts['test:int'].includes('tests/integration/settings-revs.itest.mjs'), 'test:int runs the integration suite');
});

// ── R9 — the handler, run (state §0.409) ─────────────────────────────────────

const G = globalThis.__gates;   // the gate matrix's engine: no database, no network
// One settings save by an Admin over a row holding `extra`: the answer, the row the save would store, the tokens it compares.
async function saved(extra, body, env) {
    const handler = await load('settings');
    let res;
    const rows = (op) => (op.table !== 'settings' ? [] : op.kind === 'insert' ? [{ id: 'org_a' }] : [{ id: 'org_a', orgId: 'org_a', extra }]);
    G.sql = true;
    let asked, sent = null, wrote;
    try {
        asked = await ask(async (e, c) => (res = await handler(e, c)), 'settings', { method: 'PUT', body, rows, env }, 'Admin');
        wrote = G.ops.find((o) => o.kind === 'insert' && o.table === 'settings');
        sent = wrote?.sql() || null;
    } finally { G.sql = false; }
    const where = sent ? sent.text.slice(sent.text.lastIndexOf(' where ')) : '';
    const compared = Object.fromEntries([...where.matchAll(/\$(\d+)::text(?: end)?\) is not distinct from \$(\d+)::text/g)].map((m) => [sent.params[m[1] - 1], sent.params[m[2] - 1]]));
    return { status: asked.status, body: JSON.parse(res.body), stored: wrote?.given.extra, compared, audit: JSON.stringify(G.ops.filter((o) => o.table === 'audit_log').map((o) => o.given)) };
}

test('R9 — a save that cleans the stored AI settings gives them no new token: another tab holds that very value — and still compares the one it read', async () => {
    const junk = { byokProvider: 'Anthropic', tone: 'brief', apiKey: 'not-a-key' };
    const r = await saved({ aiSettings: junk, revs: { aiSettings: 'tok_ai', competitors: 'tok_c' } }, { competitors: ['One'], ifRevs: { competitors: 'tok_c' } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(r.stored.aiSettings, { byokProvider: 'Anthropic', tone: 'brief' }, 'cleaned');
    assert.deepEqual(Object.keys(r.stored.revs), ['competitors'], 'REGRESSION: a new token for a value every open Features panel already shows — its next save refused');
    assert.deepEqual(r.compared, { competitors: 'tok_c', aiSettings: 'tok_ai' }, 'REGRESSION: written unguarded — AI settings saved in the gap put back');
    assert.deepEqual(r.body.revs, r.stored.revs, 'answered: the key sent');
    // The AI settings a save sends are a change: a token of their own, answered.
    const own = await saved({ aiSettings: junk, revs: { aiSettings: 'tok_ai' } }, { aiSettings: { byokProvider: 'Anthropic' }, ifRevs: { aiSettings: 'tok_ai' } });
    assert.equal(own.status, 200, JSON.stringify(own.body));
    assert.equal(typeof own.stored.revs.aiSettings, 'string');
    assert.deepEqual(own.body.revs, own.stored.revs);
});

test('R9b — an old plaintext key moved by a Features save: its new token answered, so the panel can clear the key it now shows; by any other save, never', async () => {
    const env = { SETTINGS_ENCRYPTION_KEY: 'settings-revs-only' }, key = 'sk-' + 'a'.repeat(24);
    const old = { aiSettings: { byokProvider: key } };
    const features = await saved(old, { aiSettings: { byokProvider: 'Anthropic' }, leadsEnabled: true, ifRevs: { aiSettings: null, leadsEnabled: null } }, env);
    assert.equal(features.status, 200, JSON.stringify(features.body));
    assert.equal(features.body.anthropicApiKeySet, true);
    assert.equal(typeof features.stored.revs.anthropicApiKey, 'string');
    assert.deepEqual(features.body.revs, features.stored.revs, 'REGRESSION: the moved key\'s token kept from the panel that shows the key');
    const other = await saved(old, { competitors: ['One'], ifRevs: { competitors: null } }, env);
    assert.equal(other.status, 200, JSON.stringify(other.body));
    assert.ok(other.stored.anthropicApiKey, 'moved');
    assert.deepEqual(Object.keys(other.stored.revs).sort(), ['anthropicApiKey', 'competitors'], 'the move is a change: a new token');
    assert.deepEqual(Object.keys(other.body.revs), ['competitors'], 'REGRESSION: a token answered to a screen that never heard of the key');
    for (const r of [features, other]) assert.ok(![r.body, r.stored, r.audit].some((x) => JSON.stringify(x).includes(key)), 'the key itself: in no answer, no stored value, no audit row');
});

test('R9c — the old price book list: a body naming it stores nothing of it, and it takes no token', async () => {
    const r = await saved({ priceBookProducts: [{ id: 'old' }] }, { priceBookProducts: [{ id: 'x' }], competitors: ['One'] });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(!('priceBookProducts' in r.stored) && !('priceBookProducts' in r.stored.revs) && !('priceBookProducts' in r.compared));
});

// ── R10 — the row an integration request makes (state §0.409) ─────────────────

test('R10 — a workspace whose first write is an integration request gets the ten markets a first settings save gives it; a row it has keeps its own', async () => {
    const handler = await load('integration-requests');
    const request = (row) => ask(handler, 'integration-requests', { method: 'POST', body: { appId: 'hubspot' },
        rows: (op) => (op.table !== 'settings' ? [] : op.kind === 'select' ? (row ? [row] : []) : [{ id: 'org_a' }]) }, 'Admin');
    assert.equal((await request(null)).status, 200);
    const made = G.ops.find((o) => o.kind === 'insert' && o.table === 'settings').given;
    assert.deepEqual(made.verticalMarkets, DEFAULT_SETTINGS.verticalMarkets, 'REGRESSION: no markets — a team\'s Vertical is a text box, and no screen can fill the list');
    assert.equal(DEFAULT_SETTINGS.verticalMarkets.length, 10);
    assert.deepEqual(Object.keys(made.extra), ['integrationRequests'], 'its extra: the request alone');
    assert.equal(made.orgId, 'org_a');
    for (const verticalMarkets of [[], ['Their own']]) {
        assert.equal((await request({ id: 'org_a', orgId: 'org_a', verticalMarkets, extra: {} })).status, 200);
        const writes = G.ops.filter((o) => o.table === 'settings' && o.kind !== 'select');
        assert.deepEqual(writes.map((o) => [o.kind, Object.keys(o.given).sort().join()]), [['update', 'extra,updatedAt']], 'a row that stands: the request alone');
    }
});

// ── R11 — THE GUARD: who sends each key (state §0.409) ────────────────────────

// What the screens' settings saves send, read from their source: the object handed to putSettings or writeSettings (its
// keys, a shorthand, a computed name given as a JSX prop), a name bound to one, its `name.key = `, a parameter through its
// callers, what Object.assign adds to either — and addToSettingsList's own key. A payload it cannot read is said, never passed
// over: one handed to another function, a function that saves its parameter handed on, a sender under another name.
const SENDERS = ['putSettings', 'writeSettings', 'addToSettingsList'];
function keysSent(src) {
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] }).program;
    const all = [];
    const walk = (n, up) => {
        if (!n || typeof n.type !== 'string') return;
        const here = { n, up };
        all.push(here);
        for (const k of Object.keys(n)) if (k !== 'loc' && !/Comments$/.test(k)) for (const c of [n[k]].flat()) if (c && typeof c.type === 'string') walk(c, here);
    };
    walk(ast, null);
    const isFn = (n) => /Function/.test(n.type);
    const isCall = (n) => n.type === 'CallExpression' || n.type === 'OptionalCallExpression';
    const isName = (n, name) => n?.type === 'Identifier' && n.name === name;
    const scopesOf = (at) => { const out = []; for (let x = at; x; x = x.up) if (isFn(x.n) || x.n === ast) out.push(x); return out; };
    const fnOf = (at) => scopesOf(at.up)[0].n;
    const keys = new Set(), unread = [], seen = new Set();
    const resolve = (n, at) => {
        if (n && seen.has(n)) return;   // read already: `p = { ...p, a }`
        seen.add(n);
        const lost = () => unread.push(n ? src.slice(n.start, n.end).slice(0, 80) : 'nothing');
        if (n?.type === 'ObjectExpression') {
            for (const p of n.properties) {
                if (p.type === 'SpreadElement') resolve(p.argument, at);
                else if (!p.computed) keys.add(p.key.name ?? p.key.value);
                else {
                    const given = all.filter((x) => x.n.type === 'JSXAttribute' && x.n.name.name === p.key.name).map((x) => x.n.value?.expression ?? x.n.value);
                    if (given.length && given.every((v) => v?.type === 'StringLiteral')) given.forEach((v) => keys.add(v.value)); else lost();
                }
            }
            return;
        }
        if (n?.type !== 'Identifier') return void lost();
        for (const scope of scopesOf(at)) {
            const inside = all.filter((x) => scopesOf(x).includes(scope));
            const added = () => {   // what is put on it after
                for (const x of inside) {
                    if (x.n.type === 'AssignmentExpression' && x.n.left.type === 'MemberExpression' && isName(x.n.left.object, n.name)) { if (x.n.left.computed) lost(); else keys.add(x.n.left.property.name); }
                    if (!isCall(x.n) || SENDERS.includes(x.n.callee.name) || !x.n.arguments.some((a) => isName(a, n.name))) continue;
                    const by = src.slice(x.n.callee.start, x.n.callee.end);
                    if (by !== 'Object.assign') { if (by !== 'Object.keys') lost(); } else if (isName(x.n.arguments[0], n.name)) x.n.arguments.slice(1).forEach((a) => resolve(a, x));
                }
            };
            const nth = (scope.n.params || []).findIndex((p) => p.type === 'Identifier' && p.name === n.name);
            if (nth >= 0) {   // a parameter: what each caller hands in
                const name = scope.up.n.type === 'VariableDeclarator' ? scope.up.n.id.name : scope.n.id?.name;
                const calls = all.filter((x) => isCall(x.n) && x.n.callee.name === name);
                const handedOn = all.some((x) => isName(x.n, name) && x.n !== scope.n.id && x.up.n.id !== x.n && !(isCall(x.up.n) && x.up.n.callee === x.n));
                if (!name || !calls.length || handedOn) return void lost();
                added();
                return void calls.forEach((x) => resolve(x.n.arguments[nth], x));
            }
            const bound = all.filter((x) => x.n.type === 'VariableDeclarator' && x.n.id.name === n.name && fnOf(x) === scope.n);
            if (!bound.length) continue;
            const given = [...bound.filter((x) => x.n.init).map((x) => [x.n.init, x]), ...inside.filter((x) => x.n.type === 'AssignmentExpression' && x.n.left.name === n.name).map((x) => [x.n.right, x])];
            if (!given.length) return void lost();
            given.forEach(([v, x]) => resolve(v, x));
            return void added();
        }
        lost();
    };
    let saves = 0;
    for (const x of all) {
        if (x.n.type === 'Identifier' && SENDERS.includes(x.n.name) && !(isCall(x.up.n) && x.up.n.callee === x.n) && !(x.up.n.type === 'ImportSpecifier' && x.up.n.local.name === x.up.n.imported.name)) unread.push(`${x.n.name}, by another name`);
        if (!isCall(x.n) || !SENDERS.includes(x.n.callee.name)) continue;
        saves += 1;
        const [first] = x.n.arguments;
        if (x.n.callee.name !== 'addToSettingsList') resolve(first, x);
        else if (first?.type === 'StringLiteral') keys.add(first.value);
        else unread.push('addToSettingsList of no name');
    }
    return { keys: [...keys].sort(), unread, saves };
}

// The keys no screen saves, and why each is still stored. A new one is dropped from both halves of settings.mjs and from
// REV_KEYS, or named here.
const NOBODY_SENDS = {
    integrationRequests: "the server's own (Q15): integration-requests.mjs",
    dealModel: "the server's own: _dealScore.mjs",
    // Read by nothing: kept until Jeff says (state §0.409, OPEN_ITEMS) — a key taken off the list is deleted from each row at its next save.
    commissionTiers: 'unused: the tiers are quotaData.commissionTiers', kpiTolerances: 'unused', kpiTargets: 'unused',
    commissionPlan: 'unused', logoUrl: 'unused', products: 'unused: the Price Book is the products table',
    companyProfile: 'unused: the seeds alone write it', verticals: 'unused: a fallback of the team window never reached',
    dispatchJobs: 'unused: the jobs are a table',
    // Saved by no screen, read by one.
    kpiConfig: "the seeds write it; getKpiColor (App.jsx) reads it", customerTypes: 'an older list: AccountRail, AccountsTab and the job templates page read it',
    assignmentRules: 'no page since §0.375: an account create still reads it', dispatchVehicles: "the vehicles page's import card reads it",
    dispatchEquipment: "the vehicles page's import card and the job templates page read it",
    // Columns.
    companyName: "the company's fallback name (orgIdentity.js)", companyLogo: 'unused, a column: left', taskTypes: 'the task and activity rails read it',
    verticalMarkets: 'the account rail and the team window read it',
};
const SRC = [];
(function under(dir) { for (const e of readdirSync(new URL(dir, ROOT), { withFileTypes: true })) { if (e.isDirectory()) under(dir + e.name + '/'); else if (/\.jsx?$/.test(e.name)) SRC.push(dir + e.name); } })('src/');

test('R11 — THE GUARD: every key the settings PUT stores is sent by some screen\'s save, or is named with why it is kept; every key a screen sends is one the PUT stores', () => {
    const sent = new Map();
    let saves = 0;
    for (const f of SRC) {
        const src = read(f);
        if (f === 'src/Tabs/settings/shared/saveSettings.js' || !SENDERS.some((n) => src.includes(n))) continue;
        const r = keysSent(src);
        assert.deepEqual(r.unread, [], `${f}: a settings save whose keys cannot be read here — hand the sender an object, or teach keysSent its shape`);
        saves += r.saves;
        for (const k of r.keys) sent.set(k, f);
    }
    assert.ok(saves >= 45, `the settings saves read: ${saves}`);
    const stored = [...new Set([...putKeys(), ...COLUMN_KEYS])];
    for (const k of stored) assert.ok(sent.has(k) !== (k in NOBODY_SENDS), sent.has(k) ? `${k}: ${sent.get(k)} sends it — take it off NOBODY_SENDS` : `${k}: stored, tokened and tested, and no screen sends it — drop it, or name why it stays (state §0.409)`);
    for (const k of Object.keys(NOBODY_SENDS)) assert.ok(stored.includes(k), `${k}: named, and no longer stored`);
    for (const [k, f] of sent) assert.ok(stored.includes(k), `${f} saves ${k}, which the settings PUT does not store: the save says it landed and the value is gone`);
    // The guard's own reading, on made-up files.
    const reads = (src) => { const r = keysSent(src); return [r.keys.join(), r.unread.length]; };
    assert.deepEqual(reads('const f = () => { const teams = 1; putSettings({ teams, "spiffs": 2 }, r); };'), ['spiffs,teams', 0]);
    assert.deepEqual(reads('const f = () => { let p; p = { a: 1 }; if (x) p.b = 2; return putSettings(p); }; const g = () => { const p = { c: 1 }; };'), ['a,b', 0], 'the name in its own function');
    assert.deepEqual(reads('const C = ({ key }) => { const persist = async (patch, l) => { await writeSettings(patch, o); }; persist({ a: 1 }); return persist({ ...{ b: 1 } }); };'), ['a,b', 0]);
    assert.deepEqual(reads('const F = ({ settingsKey }) => putSettings({ [settingsKey]: 1 }); const A = () => <F settingsKey="won" />; const B = () => <F settingsKey="lost" />;'), ['lost,won', 0]);
    assert.deepEqual(reads("addToSettingsList('teams', apply);"), ['teams', 0]);
    assert.deepEqual(reads('import { putSettings } from "x"; const f = () => { const p = { a: 1 }; Object.assign(p, { b: 1 }, c && { d: 1 }); putSettings?.(p); };'), ['a,b', 1], 'Object.assign read, but the part it cannot');
    assert.deepEqual(reads('const f = (p) => { p.b = 1; Object.assign(p, { c: 1 }); putSettings(p); }; f?.({ a: 1 });'), ['a,b,c', 0], 'a parameter added to');
    assert.deepEqual(reads('const f = () => { let p = { a: 1 }; p = { ...p, b: 1 }; putSettings(p); };'), ['a,b', 0], 'a payload built on itself');
    for (const bad of ['putSettings(build());', 'const f = (p) => putSettings(p);', 'putSettings({ [k]: 1 });', 'const f = () => { const p = {}; p[k] = 1; putSettings(p); };',
        'const f = () => { const p = { a: 1 }; addMore(p); putSettings(p); };', 'const f = (p) => putSettings(p); f({ a: 1 }); const A = () => <B onSave={f} />;',
        'const F = ({ k }) => putSettings({ [k]: 1 }); const A = () => <F k="won" />; const B = () => <F k={other} />;',
        'import { putSettings as send } from "x"; send({ a: 1 });', 'const send = putSettings; send({ a: 1 });', 'S.putSettings({ a: 1 });']) assert.equal(reads(bad)[1], 1, bad);
});
