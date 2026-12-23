// THE GUARD: what a backup holds, table by table and credential by credential (state §0.340, batch 4d; Jeff, 7 Dec: a
// snapshot holds the tables the restore takes — 11 CRM and, since §0.436, 11 Dispatch; no credential in a snapshot, and a restore never
// lands one; "a schema-walking guard names every org table left out with its reason"; revision 9: the guard walks
// settings.mjs's extra keys and sub-keys and a wider column pattern, each named stripped or kept). A new table with an
// org_id, a new column of theirs whose name reads as a credential, or a new settings key or sub-key that does, fails here
// until it is named — in, out, stripped or kept — with its reason.
//
// The tables left out are src/utils/backupRestore.js's LEFT_OUT (the review's #12: the Backup page's "Not in a snapshot"
// line is built from the same list, so the two cannot drift). A credential named stripped is checked on BOTH sides: the
// snapshot's file (snapshotRows) and the restore — a file's restore and a stored snapshot's, each run through the real
// handler on the gate engine (no database, no store: tests/gates/engine.mjs) — and named in the page's words
// (CREDENTIALS_OFF → NO_CREDENTIAL_WORDS). The settings sub-keys are walked from the code, not from a list written here
// (the review's #18): every `<extra key>.<sub-key>` the app's source reads (member access, optional or bracketed), the AI
// panel's key fields settings.mjs scrubs (LEGACY_KEY_FIELDS), the keys the web form's one writer stores (cleanWebToLead)
// and every key of the product's defaults (settingsDefaults.js) — what it cannot see: a sub-key only ever written by an
// object literal and read nowhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ROOT, ask, load } from './gates/engine.mjs';

const schema = await import(new URL('db/schema.js', ROOT).href);
const { getTableColumns, getTableName, is } = await import('drizzle-orm');
const { PgTable } = await import('drizzle-orm/pg-core');
const R = await import(new URL('src/utils/backupRestore.js', ROOT).href);
const S = await import(new URL('netlify/functions/_backupStore.mjs', ROOT).href);
const G = globalThis.__gates;

const tables = Object.entries(schema).filter(([, t]) => is(t, PgTable));
const orgTables = tables.filter(([, t]) => getTableColumns(t).orgId);

test('BT1 the 22: eleven CRM and eleven Dispatch tables, each with an org and an id, read by the snapshot in the restore\'s order', () => {
    const named = [...R.CRM_TABLES, ...R.DISPATCH_TABLES].map((t) => t.schema);
    assert.equal(R.CRM_TABLES.length, 11);
    assert.equal(R.DISPATCH_TABLES.length, 11);
    assert.equal(new Set(named).size, 22);
    for (const n of named) {
        assert.ok(is(schema[n], PgTable), `${n} is a table of db/schema.ts`);
        const cols = getTableColumns(schema[n]);
        assert.ok(cols.orgId && cols.id, `${n}: org_id and id`);
    }
    assert.deepEqual(S.SNAPSHOT_TABLES.map((t) => t.table), named.map((n) => schema[n]), 'the snapshot reads exactly these, in this order');
    assert.deepEqual(R.CRM_TABLES.map((t) => t.key), ['opportunities', 'accounts', 'contacts', 'leads', 'tasks', 'activities', 'users', 'settings', 'quotes', 'products', 'pipelines']);
    assert.deepEqual(R.DISPATCH_TABLES.map((t) => t.key), ['technicians', 'vehicles', 'equipment', 'servicePlans', 'customers', 'serviceLocations', 'jobs', 'jobLineItems', 'jobStatusHistory', 'planVisits', 'scheduleBlocks']);
    const restore = readFileSync(new URL('netlify/functions/backup.mjs', ROOT), 'utf8');
    for (const { key, schema: n } of R.CRM_TABLES) assert.ok(restore.includes(`{ key: '${key}',`) && restore.includes(`table: ${n === 'settings' ? 'settingsTable' : n}`), `the restore takes ${key}`);
    for (const { key, schema: n } of R.DISPATCH_TABLES) assert.ok(restore.includes(`{ key: '${key}',`) && restore.includes(`table: ${n}`), `the restore takes dispatch.${key}`);
});

test('BT2 THE GUARD: every other table with an org is named left out (backupRestore.js LEFT_OUT), with its reason and the words the page says it in — a new one fails here', () => {
    const inSnapshot = new Set([...R.CRM_TABLES, ...R.DISPATCH_TABLES].map((t) => t.schema));
    const left = orgTables.map(([n]) => n).filter((n) => !inSnapshot.has(n)).sort();
    assert.deepEqual(left, Object.keys(R.LEFT_OUT).sort(), 'a table with an org_id, neither in a snapshot nor named in LEFT_OUT — name it there with why and its words');
    for (const [n, { why, words }] of Object.entries(R.LEFT_OUT)) {
        assert.ok(typeof why === 'string' && why.length > 10, `${n}: a reason`);
        assert.ok(typeof words === 'string' && words.length > 3, `${n}: its words`);
        assert.ok(R.NOT_HELD_WORDS.includes(words), `REGRESSION: "Not in a snapshot" does not name ${n} ("${words}")`);
    }
    const noOrg = tables.filter(([, t]) => !getTableColumns(t).orgId).map(([n]) => n).sort();
    assert.deepEqual(noOrg, ['jobHeartbeats', 'siteJobHeartbeats'], 'the tables with no org are the jobs\' own (site-scoped)');
    // The page's credential line names only credentials inside the tables held: a whole table left out is said as left out.
    for (const w of ['API', 'calendar', 'webhook secret']) assert.ok(!R.NO_CREDENTIAL_WORDS.includes(w), `REGRESSION: "Never in a snapshot" names ${w} — a table left out, said in "Not in a snapshot"`);
    for (const w of ['webhooks', "the audit stream's destinations", 'API keys', 'calendar connections', 'documents']) assert.ok(R.NOT_HELD_WORDS.includes(w), `not held: ${w}`);
});

// ── the restore side, run (the review's #1/#3/#15/#19): the real handler on the gate engine ─────────────────────────────
const backup = await load('backup');
const ORG = 'org_a';
const SNAP = 'bk_0123456789abcdef01234567';
const KEY = `backups/${ORG}/${SNAP}.json`;
// Each credential the restore must not land, in a file — every one the snapshot strips.
const EXTRA_FULL = () => ({ anthropicApiKey: 'enc:stored', logoUrl: 'https://cdn/logo.png', integrationRequests: { hubspot: 'req' },
    slackConfig: { webhookUrl: 'https://hooks.slack.com/services/T/B/X', channel: '#c' }, connectedApps: { slack: true },
    webToLead: { enabled: true, token: 'tok_from_file_0123456789abcdef', thankYouUrl: 'https://t.example/thanks' },
    aiSettings: { byokKey: 'sk-ant-1', apiKey: 'sk-ant-2', anthropicApiKey: 'sk-ant-3', byokProvider: 'sk-ant-4', model: 'm' } });
const FILE = () => ({ schema: '2.0', takenAt: '2026-12-07T03:00:00.000Z', orgId: ORG, entities: {
    settings: [{ id: ORG, orgId: ORG, extra: EXTRA_FULL() }],
    dispatch: { jobs: [{ id: 'job_1', orgId: ORG, customerId: 'cust_1', title: 'A job', publicToken: 'status_token_from_file' }] },
} });
// A restore, by file (PATCH with the body) or of a stored snapshot (PATCH ?id=: the server reads the stored file — here a
// file that holds what no snapshot of the app's would, as a tampered or older one could): the rows each insert was handed.
async function restoreAs(how) {
    const text = JSON.stringify(FILE());
    S.backupStoreSeam.client = { send: async (cmd) => (cmd.constructor.name === 'GetObjectCommand' && cmd.input.Key === KEY ? { Body: { transformToString: async () => text } } : {}) };
    try {
        let res;
        const rows = (op) => (op.table === 'backups' && op.kind === 'select'
            ? [{ id: SNAP, orgId: ORG, type: 'manual', status: 'ready', objectKey: KEY, createdAt: '2026-12-07 03:00:00', stale: false, recordCount: 2, sizeBytes: text.length }]
            : []);
        await ask(async (e, c) => (res = await backup(e, c)), 'backup', how === 'file'
            ? { method: 'PATCH', qs: {}, body: FILE(), rows }
            : { method: 'PATCH', qs: { id: SNAP }, rows }, 'Admin');
        assert.equal(res?.statusCode, 200, `${how}: ${res?.body}`);
        const given = (table) => G.ops.filter((o) => o.kind === 'insert' && o.table === table).flatMap((o) => [].concat(o.given || []));
        return { settings: given('settings'), jobs: given('dispatch_jobs') };
    } finally { S.backupStoreSeam.client = null; }
}

// Revision 9's pattern: a column of theirs whose name reads as a credential or a login.
const CREDENTIAL = /url|webhook|token|secret|hash|key|password|encrypted|login|user_id/i;
const COLUMNS = {
    'accounts.linked_in_url': 'kept — a public profile address, a record field (a new one is checked: §0.334)',
    'users.clerk_user_id': 'kept in the file; the restore lands every member it brings back with none (membersLanding — BS11)',
    'dispatch_technicians.user_id': 'kept — a technician\'s login, a Clerk id; the restore clears one that names no member of the org (_links.mjs RESTORE_LINKS \'login\')',
    'dispatch_plan_visits.by_user_id': 'kept — the app id of the member who recorded the visit, no login',
    'dispatch_vehicles.gps_tracker_url': 'kept — the address an Admin typed for a vehicle\'s tracker page, a record field (open question: a tracker address that carries a secret would need stripping)',
    'dispatch_jobs.public_token': 'stripped — the customer\'s status link (withoutJobTokens: none in the file — snapshotRows — and none landed by a restore, a file\'s or a stored snapshot\'s)',
};

test('BT3 THE GUARD: every column of the 22 whose name reads as a credential is named stripped or kept, with its reason — and a stripped one is in no file and landed by no restore, by file or by id', async () => {
    const found = [];
    for (const { schema: n } of [...R.CRM_TABLES, ...R.DISPATCH_TABLES]) {
        for (const c of Object.values(getTableColumns(schema[n]))) if (CREDENTIAL.test(c.name)) found.push(`${getTableName(schema[n])}.${c.name}`);
    }
    assert.deepEqual(found.sort(), Object.keys(COLUMNS).sort(), 'a new column that reads as a credential — strip it on both sides (withoutJobTokens, or its own), or name why it is kept');
    const [job] = R.snapshotRows('jobs', [{ id: 'j', publicToken: 'p' }]);
    assert.equal(job.publicToken, null, 'the snapshot\'s file holds none');
    for (const how of ['file', 'id']) {
        const { jobs } = await restoreAs(how);
        assert.equal(jobs.length, 1, `${how}: the job was sent to the database`);
        assert.equal(jobs[0].publicToken, null, `REGRESSION (${how}): a restore lands a job's status token as the file holds it — the customer's old link, or one an Admin chose, opens the job's status page`);
        assert.equal(jobs[0].orgId, ORG);
    }
    for (const [col, why] of Object.entries(COLUMNS)) {
        if (why.startsWith('stripped')) assert.ok(R.CREDENTIALS_OFF[col], `${col}: stripped, and named in the page's "Never in a snapshot" words (CREDENTIALS_OFF)`);
    }
});

// The settings row's extra keys that read as a credential, as settings.mjs's PUT builds them (`const extra = {`).
const EXTRA = {
    anthropicApiKey: 'stripped — the stored AI key (keysOff)',
    logoUrl: 'kept — the public address of the org\'s logo',
};
// Stripped though its name does not read as one (revision 9).
const SERVER_OWN = { integrationRequests: 'stripped — the server\'s own key (settingsRevs.js SERVER_KEYS)' };
// Every sub-key the walk finds whose name reads as a credential, named.
const SUBKEYS = {
    'slackConfig.webhookUrl': 'stripped — the webhook address is the credential',
    'webToLead.token': 'stripped — the web form\'s token (none in the file; a restore lands the form off)',
    'webToLead.thankYouUrl': 'kept — a public page address the form sends to',
    'aiSettings.byokKey': 'stripped — keysOff',
    'aiSettings.apiKey': 'stripped — keysOff',
    'aiSettings.anthropicApiKey': 'stripped — keysOff',
    'dispatchJobs.publicToken': 'not a settings sub-key — the walk reads `dispatchJobs.publicToken` where it is the dispatch_jobs table\'s column (dispatch-status.mjs), stripped as dispatch_jobs.public_token (BT3)',
};
const FALSE_MATCHES = new Set(['dispatchJobs.publicToken']);

// The sub-keys the code reads or writes under each extra key (see the header): { 'key.sub': [where] }.
async function subKeysWalked(keys) {
    const out = new Map();
    const add = (p, where) => { if (!out.has(p)) out.set(p, new Set()); out.get(p).add(where); };
    const files = [];
    for (const dir of ['src', 'netlify/functions']) {
        for (const f of readdirSync(new URL(`${dir}/`, ROOT), { recursive: true })) {
            const p = `${dir}/${String(f).split('\\').join('/')}`;
            if (/\.(m?js|jsx)$/.test(p) && !p.includes('node_modules')) files.push(p);
        }
    }
    const re = new RegExp(`\\b(${keys.join('|')})\\??\\.(?:\\[['"]([^'"]+)['"]\\]|([A-Za-z_$][\\w$]*))`, 'g');
    for (const f of files) for (const m of readFileSync(new URL(f, ROOT), 'utf8').matchAll(re)) add(`${m[1]}.${m[2] || m[3]}`, f);
    const settingsSrc = readFileSync(new URL('netlify/functions/settings.mjs', ROOT), 'utf8');
    const legacy = /const LEGACY_KEY_FIELDS = \[([^\]]*)\];/.exec(settingsSrc);
    assert.ok(legacy, 'settings.mjs names the AI panel\'s key fields it scrubs (LEGACY_KEY_FIELDS)');
    for (const m of legacy[1].matchAll(/'([^']+)'/g)) add(`aiSettings.${m[1]}`, 'settings.mjs LEGACY_KEY_FIELDS');
    const { cleanWebToLead } = await import(new URL('src/utils/webToLead.js', ROOT).href);
    for (const k of Object.keys(cleanWebToLead({ enabled: true, token: 'x'.repeat(32), source: 's', thankYouUrl: 'https://t.example/' }, null, null))) add(`webToLead.${k}`, 'webToLead.js cleanWebToLead');
    const { DEFAULT_SETTINGS } = await import(new URL('src/utils/settingsDefaults.js', ROOT).href);
    const walk = (o, path) => {
        if (Array.isArray(o)) { for (const x of o) walk(x, path); return; }
        if (!o || typeof o !== 'object') return;
        for (const [k, v] of Object.entries(o)) { if (path) add(`${path}.${k}`, 'settingsDefaults.js'); walk(v, path ? `${path}.${k}` : k); }
    };
    walk(DEFAULT_SETTINGS, '');
    return out;
}

test('BT4 THE GUARD: every settings key, and every sub-key the code reads or writes, that reads as a credential is named stripped or kept — and a stripped one is in no file and landed by no restore, by file or by id', async () => {
    const src = readFileSync(new URL('netlify/functions/settings.mjs', ROOT), 'utf8');
    const start = src.indexOf('            const extra = {');
    assert.ok(start > 0, 'settings.mjs builds its extra');
    const block = src.slice(start, src.indexOf('\n            };', start));
    const keys = [...block.matchAll(/^\s{16}([A-Za-z]\w*):/gm)].map((m) => m[1]);
    assert.ok(keys.length > 60, `the keys read (${keys.length})`);
    assert.deepEqual(keys.filter((k) => CREDENTIAL.test(k)).sort(), Object.keys(EXTRA).sort(), 'a new settings key that reads as a credential — strip it in snapshotExtra and the restore, or name why it is kept');
    for (const k of ['slackConfig', 'webToLead', 'aiSettings']) assert.ok(keys.includes(k), `${k} is a key settings.mjs writes`);

    // The walk: every sub-key whose name reads as a credential is named — and every name here is one the walk finds.
    const walked = await subKeysWalked(keys);
    assert.ok(walked.size > 50, `the sub-keys walked (${walked.size})`);
    const credentialLike = [...walked.keys()].filter((p) => CREDENTIAL.test(p.slice(p.indexOf('.') + 1))).sort();
    assert.deepEqual(credentialLike, Object.keys(SUBKEYS).sort(), 'a settings sub-key that reads as a credential — strip it in snapshotExtra and the restore, or name why it is kept');

    // The snapshot's side.
    const extra = EXTRA_FULL();
    const out = R.snapshotExtra(extra);
    const named = [...Object.entries(EXTRA), ...Object.entries(SERVER_OWN), ...Object.entries(SUBKEYS)].filter(([p]) => !FALSE_MATCHES.has(p));
    const valueAt = (o, path) => { const [a, b] = path.split('.'); return b ? o?.[a]?.[b] : o?.[a]; };
    for (const [path, why] of named) {
        if (why.startsWith('stripped')) assert.ok(valueAt(out, path) == null, `${path} stripped from the file`);
        else assert.equal(valueAt(out, path), valueAt(extra, path), `${path} kept`);
    }
    // The restore's side: a file's, and a stored snapshot's (the server's own read of a file that holds them).
    for (const how of ['file', 'id']) {
        const { settings } = await restoreAs(how);
        assert.equal(settings.length, 1, `${how}: the settings row was sent`);
        const landed = settings[0].extra;
        assert.equal(settings[0].id, ORG, 'the row is this org\'s');
        for (const [path, why] of named) {
            if (why.startsWith('stripped')) assert.ok(valueAt(landed, path) == null, `REGRESSION (${how}): a restore lands ${path}`);
        }
        assert.equal(landed.connectedApps.slack, false, `${how}: Slack reads disconnected`);
        assert.equal(landed.webToLead.enabled, false, `${how}: the web form lands off`);
        assert.equal(landed.logoUrl, 'https://cdn/logo.png', `${how}: a public address is kept`);
    }
    for (const [path, why] of named) {
        if (why.startsWith('stripped') && path !== 'integrationRequests') assert.ok(R.CREDENTIALS_OFF[`settings.extra.${path}`], `${path}: named in the page's "Never in a snapshot" words (CREDENTIALS_OFF)`);
    }
    // Every credential the page names is one this guard holds to both sides.
    const held = new Set([...Object.keys(COLUMNS), ...named.map(([p]) => `settings.extra.${p}`)]);
    for (const k of Object.keys(R.CREDENTIALS_OFF)) assert.ok(held.has(k), `${k}: named on the page, held here`);
});
