// tests/account-names.test.mjs — one account of a name (state §0.378; batch plan step 44; Jeff, 15 Dec, Q22: "A" — "Refuse new
// duplicates"; guide §18b192). A create or a rename to a name another live account of the org has is refused in words, nothing
// written; pairs that stand are left as they are. THE GUARD: the accounts endpoint run with the database faked
// (tests/gates/engine.mjs), the picker and its foot mounted; the race itself runs on the real database
// (tests/integration/accounts.itest.mjs, "§0.378").
import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { NAME_TAKEN, accountNameKey, nameTwinOf, nameTakenWords, renameTwinOf, unarchived } from '../src/utils/pickLink.js';

const G = globalThis.__gates;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');

test('AN1 the rule: the same letters in any case, spaces at either end aside; live accounts only, never the row itself; the words by whether the caller may open it', () => {
    assert.deepEqual(['INEOS', ' ineos  ', 'Ineos'].map(accountNameKey), ['ineos', 'ineos', 'ineos']);
    assert.notEqual(accountNameKey('Shell - Port Allen'), accountNameKey('Shell Port Allen'), 'punctuation counts: not searchKey');
    const list = [{ id: 'a', name: 'INEOS' }, { id: 'b', name: 'Arkema', mergeArchived: true }, null];
    assert.equal(nameTwinOf(list, ' ineos ')?.id, 'a');
    assert.equal(nameTwinOf(list, 'Ineos', 'a'), null, 'its own row');
    assert.equal(nameTwinOf(list, 'arkema'), null, 'a record merged away is not live');
    assert.equal(nameTwinOf([...list, { id: 'z', name: '' }, { id: 'y', name: '  ' }], '   '), null, 'a blank name has no twin, not even an account stored with none');
    assert.equal(nameTakenWords({ name: ' INEOS ', canOpen: true }), 'An account named “INEOS” already exists — open it, or give this account another name.');
    assert.equal(nameTakenWords({ name: 'INEOS', canOpen: false }), "An account of this name exists that you can't open — ask an Admin.");
    // The rail: a new name, or one changed from the stored; a name kept, or changed in case alone on the row itself, asks nothing.
    const accounts = [{ id: 'x1', name: 'Acme' }, { id: 'a', name: 'INEOS' }];
    assert.equal(renameTwinOf({ accounts, name: 'ineos', selfId: 'x1', storedName: 'Acme' })?.id, 'a');
    assert.equal(renameTwinOf({ accounts, name: 'ACME', selfId: 'x1', storedName: 'Acme' }), null);
    assert.equal(renameTwinOf({ accounts, name: 'INEOS ', isNew: true })?.id, 'a', 'a new account');
    assert.equal(renameTwinOf({ accounts, name: 'Beta', isNew: true }), null);
    assert.equal(renameTwinOf({ accounts: [...accounts, { id: 'n9', name: 'Lane Co' }], name: 'Lane Co', selfId: 'n9', isNew: true }), null, 'a create that landed, the list read since: not its own twin');
    // A pair from before the rule (Jeff: leave them): one of it renamed in case alone, or saved with its name as stored, asks nothing.
    const pair = [{ id: 'p1', name: 'Itest Pair' }, { id: 'p2', name: 'ITEST PAIR' }];
    assert.equal(renameTwinOf({ accounts: pair, name: 'itest pair', selfId: 'p1', storedName: 'Itest Pair' }), null);
    assert.equal(renameTwinOf({ accounts: pair, name: 'Other', selfId: 'p1', storedName: 'Itest Pair' }), null);
    assert.equal(renameTwinOf({ accounts: [...pair, { id: 'x', name: 'Other' }], name: 'other ', selfId: 'p1', storedName: 'Itest Pair' })?.id, 'x');
});

// ── The endpoint ───────────────────────────────────────────────────────────────────────────────────────────────────────

const ADMIN = { userId: 'user_me', orgId: 'org_a', userRole: 'Admin', managedReps: [], error: null };
const REP = { userId: 'user_olive', orgId: 'org_a', userRole: 'User', managedReps: [], error: null };
const ME = { id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Me', email: 'me@itest.invalid', role: 'Admin', active: true, profile: {} };
const OLIVE = { id: 'usr_olive', clerkUserId: 'user_olive', orgId: 'org_a', name: 'Olive', email: 'olive@itest.invalid', role: 'User', active: true, profile: {} };
const INEOS = { id: 'acc_ineos', orgId: 'org_a', name: 'INEOS', ownerId: 'usr_olive', mergeArchived: false };
const ACME = { id: 'x1', orgId: 'org_a', name: 'Acme', ownerId: 'usr_me', mergeArchived: false, accountTier: 'account' };
// The twin read names these four columns alone (orgTreeOf, the parent rule's read, names mergeArchived beside a tier).
const isTwinRead = (op) => op.kind === 'select' && op.table === 'accounts' && !!op.fields && Object.keys(op.fields).sort().join() === 'id,mergeArchived,name,ownerId';
// rows: what a read of the accounts answers ({ twins, prior }); the insert answers the row it was handed.
const run = async (method, body, { auth = ADMIN, twins = [INEOS], prior = [ACME], execute = null, users = auth === REP ? [OLIVE, ME] : [ME, OLIVE], inserted } = {}) => {
    invalidateRoster();
    const twinsOf = typeof twins === 'function' ? twins : () => twins;
    let reads = 0;
    Object.assign(G, { ops: [], sql: true, auth, execute, rows: (op) => {
        if (op.table === 'users') return users;
        if (op.table !== 'accounts') return [];
        if (op.kind === 'insert') return inserted ?? [{ ...op.given, id: op.given?.id }];
        if (isTwinRead(op)) return twinsOf(++reads);
        return prior;
    } });
    const r = await (await load('accounts'))({ httpMethod: method, headers: {}, queryStringParameters: {}, body: JSON.stringify(body) }, {});
    return { status: r.statusCode, body: JSON.parse(r.body), ops: G.ops };
};
const batches = (r) => r.ops.filter((o) => o.kind === 'batch');
const inserts = (r) => r.ops.filter((o) => o.kind === 'insert' && o.table === 'accounts');
const twinReads = (r) => r.ops.filter(isTwinRead).length;
const guardOnly = (op) => { if (/is not true/.test(op.sql().text)) throw Object.assign(new Error('division by zero'), { cause: { code: '22012' } }); return []; };

test('AN2 a create naming a name another live account has: refused in words, nothing written — the account named, with its id, to a caller who may open it; to a rep who may not, only that one exists', async () => {
    const admin = await run('POST', { id: 'n1', name: 'Ineos', accountTier: 'account' });
    assert.deepEqual([admin.status, admin.body], [409, { error: 'An account named “INEOS” already exists — open it, or give this account another name.', code: NAME_TAKEN, field: 'name', id: 'acc_ineos' }]);
    assert.deepEqual([inserts(admin).length, batches(admin).length], [0, 0], 'REGRESSION: a second INEOS stored');
    const rep = await run('POST', { id: 'n1', name: ' ineos ' }, { auth: REP, twins: [{ ...INEOS, ownerId: 'usr_me' }] });
    assert.deepEqual([rep.status, rep.body], [409, { error: "An account of this name exists that you can't open — ask an Admin.", code: NAME_TAKEN, field: 'name' }]);
    assert.ok(!JSON.stringify(rep.body).includes('INEOS'), 'the hidden account is not named');
    const open = await run('POST', { id: 'n1', name: 'Ineos' }, { auth: REP, twins: [{ ...INEOS, ownerId: null }] });
    assert.equal(open.body.id, 'acc_ineos', 'an unassigned account a rep may open is named');
    const hers = await run('POST', { id: 'n1', name: 'Ineos' }, { auth: REP, twins: [INEOS] });
    assert.deepEqual([hers.body.id, hers.body.error], ['acc_ineos', 'An account named “INEOS” already exists — open it, or give this account another name.'], 'her own account is named to her');
});

test('AN3 a name no live account has lands: the batch opens with the name\'s lock and its check, then the insert; a merged-away twin, a blank name and an Admin\'s restore ask nothing of it', async () => {
    const r = await run('POST', { id: 'n1', name: 'Arkema' }, { twins: [{ ...INEOS, name: 'Arkema', mergeArchived: true }] });
    assert.equal(r.status, 201);
    const [b] = batches(r);
    assert.equal(b.list.length, 3);
    const [lock, guard] = b.list.slice(0, 2).map((op) => op.sql());
    assert.match(lock.text, /pg_advisory_xact_lock\(hashtext\(\$1 \|\| lower\(btrim\(\$2\)\)\)\)/);
    assert.deepEqual(lock.params, ['accountName:org_a:', 'Arkema']);
    for (const bit of ['"org_id" = $1', '"id" <> $2', '"merge_archived" is not true', 'lower(btrim("accounts"."name")) = lower(btrim($3))']) assert.ok(guard.text.includes(bit), bit);
    assert.deepEqual(guard.params, ['org_a', 'n1', 'Arkema']);
    assert.equal(b.list[2].kind, 'insert', 'the insert last');
    const read = r.ops.find(isTwinRead).sql();
    for (const bit of ['"accounts"."org_id" = $1', '"accounts"."id" <> $2', '"accounts"."merge_archived" is not true', 'lower(btrim("accounts"."name")) = lower(btrim($3))']) assert.ok(read.text.includes(bit), `the twin read: ${bit}`);
    assert.deepEqual(read.params, ['org_a', 'n1', 'Arkema'], 'the read asks by the guard\'s own key, in this org');
    for (const name of ['', null, '  ']) {
        const blank = await run('POST', { id: 'n2', name });
        assert.deepEqual([blank.status, twinReads(blank), batches(blank).length], [201, 0, 0], `a create naming none (${JSON.stringify(name)}: stored Unnamed Account, or as sent) asks nothing`);
    }
    const restored = await run('POST', { id: 'n3', name: 'Ineos', restore: true });
    assert.deepEqual([restored.status, twinReads(restored)], [201, 0], "a delete's Undo puts its row back as stored");
});

test('AN4 a second press of a create that landed passes its own name and is answered idInUse; a refusal for the owner reads no name', async () => {
    const again = await run('POST', { id: 'n1', name: 'Arkema' }, { twins: [{ ...INEOS, id: 'n1', name: 'Arkema' }], prior: [{ id: 'n1', orgId: 'org_a' }], inserted: [] });
    assert.deepEqual([again.status, again.body.code], [409, 'idInUse']);
    const owner = await run('POST', { id: 'n1', name: 'Ineos', accountOwner: 'Nobody Here' });
    assert.deepEqual([owner.status, twinReads(owner)], [400, 0]);
});

test('AN5 a create whose name was taken between the read and the write: refused, the account that took it named; none found, tried once more, then refused in words', async () => {
    const taken = await run('POST', { id: 'n1', name: 'Ineos' }, { twins: (n) => (n === 1 ? [] : [INEOS]), execute: guardOnly });
    assert.deepEqual([taken.status, taken.body.code, taken.body.id], [409, NAME_TAKEN, 'acc_ineos']);
    const race = await run('POST', { id: 'n1', name: 'Ineos' }, { twins: [], execute: guardOnly });
    assert.deepEqual([race.status, race.body], [409, { error: 'An account of this name was being saved at the same moment — try again.', code: NAME_TAKEN, field: 'name' }]);
    assert.equal(batches(race).length, 2, 'once more, then refused');
});

test('AN6 a rename to a name another live account has is refused, nothing written; a name kept, changed in case alone, or left out asks nothing; a new name\'s batch opens with its lock and check', async () => {
    const taken = await run('PUT', { id: 'x1', name: 'Ineos' });
    assert.deepEqual([taken.status, taken.body.code, batches(taken).length], [409, NAME_TAKEN, 0]);
    for (const body of [{ id: 'x1', name: 'ACME' }, { id: 'x1', city: 'Dallas' }]) {
        const r = await run('PUT', body);
        assert.deepEqual([r.status, twinReads(r), batches(r)[0].list.map((op) => op.kind)], [200, 0, ['execute', 'insert']], `${JSON.stringify(body)}: the claim (state §0.389), then the account — no name's guard`);
    }
    for (const name of ['', null]) {
        const blank = await run('PUT', { id: 'x1', name }, { twins: [{ ...INEOS, name: 'Unnamed Account' }] });
        assert.deepEqual([blank.status, twinReads(blank)], [200, 0], `a rename to none (${JSON.stringify(name)}) is stored Unnamed Account, as a create naming none, and asks nothing`);
    }
    const beta = await run('PUT', { id: 'x1', name: 'Beta' }, { twins: [] });
    assert.equal(beta.status, 200);
    const [b] = batches(beta);
    assert.deepEqual(b.list.map((op) => op.kind), ['execute', 'execute', 'execute', 'insert'], "the name's lock and check, the claim (every role's since §0.389), the account");
    assert.match(b.list[1].sql().text, /"merge_archived" is not true/);
    assert.deepEqual([b.list[0].sql().params, b.list[1].sql().params], [['accountName:org_a:', 'Beta'], ['org_a', 'x1', 'Beta']], 'the new name, and the row\'s own id set aside');
    const rep = await run('PUT', { id: 'x1', name: 'Beta' }, { auth: REP, twins: [], prior: [{ ...ACME, ownerId: 'usr_olive' }] });
    assert.deepEqual(batches(rep)[0].list.map((op) => op.kind).slice(0, 4), ['execute', 'execute', 'execute', 'insert'], "the name's lock and check, then the owner claim, then the account");
});

test('AN7 a rename whose guard aborted asks the name again: a twin found is refused; none, tried once more, then refused in words — never the ownership 403; a rep on another\'s row is refused for ownership first', async () => {
    const race = await run('PUT', { id: 'x1', name: 'Beta' }, { twins: [], execute: guardOnly });
    assert.deepEqual([race.status, race.body.code, batches(race).length], [409, NAME_TAKEN, 2], 'REGRESSION: a name abort answered as a missed write (403)');
    const taken = await run('PUT', { id: 'x1', name: 'Ineos' }, { twins: (n) => (n === 1 ? [] : [INEOS]), execute: guardOnly });
    assert.deepEqual([taken.status, taken.body.id], [409, 'acc_ineos']);
    const claimOnly = (op) => { if (/^with c as/.test(op.sql().text)) throw Object.assign(new Error('division by zero'), { cause: { code: '22012' } }); return []; };
    const lost = await run('PUT', { id: 'x1', name: 'Beta' }, { auth: REP, twins: [], prior: [{ ...ACME, ownerId: 'usr_olive' }], execute: claimOnly });
    assert.deepEqual([lost.status, lost.body.code, batches(lost).length], [403, undefined, 2], 'REGRESSION: a rep\'s claim refused beside a name asked answered as the name — asked again, then the claim\'s own answer');
    const other = await run('PUT', { id: 'x1', name: 'Ineos' }, { auth: REP });
    assert.deepEqual([other.status, twinReads(other)], [403, 0], 'a rep learns nothing of a name on a row they may not save');
});

// ── The picker ─────────────────────────────────────────────────────────────────────────────────────────────────────────

let built;
const app = () => (built ??= bundleOf(`export { default as AccountPicker } from './src/components/rails/AccountPicker.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';`));
const answer = (status, body) => ({ ok: status < 300, status, statusText: '', json: async () => body });
const picker = ({ value, accounts = [{ id: 'a1', name: 'Pane Shell Chemical', orgId: 'org_a' }], allowCreate = true, reply }) => {
    page();
    const { AccountPicker, AppProvider, setRequestOrg } = app();
    setRequestOrg('org_a');
    const did = { errors: [], picked: [], audits: [], reloads: 0, sent: [], listed: [] };
    globalThis.fetch = async (u, o) => { did.sent.push(JSON.parse(o.body)); return reply(JSON.parse(o.body)); };
    const ctx = { accounts, setAccounts: (f) => did.listed.push(typeof f === 'function' ? f([]) : f), loadAccounts: () => { did.reloads++; }, addAudit: (...a) => did.audits.push(a),
        settings: { users: [] }, myIdHere: 'usr_k', activeOrgId: 'org_a', currentUser: 'Karen Rep', userRole: 'User' };
    const screen = mount(() => createElement(AppProvider, { value: ctx }, createElement(AccountPicker, { value, allowCreate, onChange() {}, onSelectAccount: (a) => did.picked.push(a.name), onError: (e) => did.errors.push(e) })));
    screen.type(screen.one((n) => n.type === 'input', 'the field'), value);   // the field opens its list as typed
    return { screen, did, create: () => screen.press(screen.one((n) => n.props?.onClick && /as a new account/.test(screen.textOf(n)) && !n.children.some((c) => typeof c !== 'string' && c.props?.onClick), 'Create')) };
};

test('AN8 the picker\'s Create: a name another rep\'s account has is refused in the server\'s words, nothing picked, the list read again; a create that lands writes its audit row', async () => {
    const words = "An account of this name exists that you can't open — ask an Admin.";
    const refused = picker({ value: 'Ineos', reply: () => answer(409, { error: words, code: NAME_TAKEN, field: 'name' }) });
    refused.create();
    await settled(refused.screen.turns());
    assert.deepEqual([refused.did.errors.at(-1), refused.did.picked, refused.did.reloads, refused.did.audits], [`Couldn't create account "Ineos". ${words}`, [], 1, []]);
    const other = picker({ value: 'Ineos', reply: () => answer(400, { error: 'No.', field: 'name' }) });
    other.create();
    await settled(other.screen.turns());
    assert.deepEqual([other.did.reloads, other.did.errors.at(-1)], [0, `Couldn't create account "Ineos". No.`], 'another refusal reads nothing again');
    const landed = picker({ value: 'Lane Co', reply: (b) => answer(201, { account: { ...b, orgId: 'org_a' } }) });
    landed.create();
    await settled(landed.screen.turns());
    assert.deepEqual([landed.did.picked, landed.did.audits.map((a) => [a[0], a[1], a[3], a[4]])], [['Lane Co'], [['create', 'account', 'Lane Co', '']]]);
    assert.equal(landed.did.audits[0][2], landed.did.sent[0].id, 'the id it sent');
});

test('AN9 with Create off, a name a listed row matches shows the row and no refusal beside it; a name nothing matches says it is no saved account', () => {
    const partial = picker({ value: 'pane shell chem', allowCreate: false, reply: () => answer(500, {}) });
    assert.ok(partial.screen.text().includes('Pane Shell Chemical'), 'the row');
    assert.ok(!partial.screen.text().includes("isn't a saved account"), 'REGRESSION: the refusal beside the row it matches');
    assert.ok(picker({ value: 'zzz', allowCreate: false, reply: () => answer(500, {}) }).screen.text().includes("isn't a saved account"));
    const offered = picker({ value: 'pane shell chem', reply: () => answer(500, {}) });
    assert.ok(/None of these — create/.test(offered.screen.text()), 'with Create on, unchanged');
});

// ── The rail's Save: its twin lines cut from AccountRail and RUN as written ─────────────────────────────────────────────

test('AN10 the rail: a new account whose name a listed account has shows that account in the warning box, Open existing and no Create anyway, nothing sent; a rename to one is said in the bar; asked before the near-name warning and the send', async () => {
    const { readFileSync } = await import('node:fs');
    const rail = readFileSync(new URL('../src/components/rails/AccountRail.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const from = rail.indexOf('        const nameSent = isNew');   // asked only of a name the save sends since §0.379 (tests/account-rail.test.mjs AR1g)
    const { untouchedAccountFields } = await import('../src/utils/accountForm.js');
    const to = rail.indexOf('\n', rail.indexOf('        if (nameTwin) {', from));
    assert.ok(from > 0 && to > from);
    assert.ok(to < rail.indexOf('        if (isNew && !dupWarning) {') && to < rail.indexOf('const answered = await handleSaveAccount('), 'before the near-name warning and the send');
    const run = (isNew, name, account = { id: 'x1', name: 'Acme' }) => {
        const did = { warn: null, error: null, passed: false };
        new Function('renameTwinOf', 'nameTakenWords', 'unarchived', 'accounts', 'saveData', 'isNew', 'account', 'formData', 'setDupWarning', 'setSaveError', 'did',
            'wentOut', 'untouchedAccountFields', 'openedSave', 'body', `${rail.slice(from, to)}\ndid.passed = true;`)(
            renameTwinOf, nameTakenWords, unarchived, [{ id: 'x1', name: 'Acme' }, { id: 'a', name: 'INEOS' }, { id: 'g', name: 'Gone', mergeArchived: true }, { id: 'n9', name: 'Landed' }], { name }, isNew, isNew ? null : account, { id: 'n9' }, (w) => { did.warn = w; }, (e) => { did.error = e; }, did,
            { current: new Set() }, untouchedAccountFields, { current: isNew ? null : { name: account.name } }, { name });
        return did;
    };
    const made = run(true, ' ineos');
    assert.deepEqual([made.warn?.map((d) => [d.id, d.taken]), made.passed], [[['a', true]], false]);
    const renamed = run(false, 'Ineos');
    assert.deepEqual([renamed.error, renamed.warn, renamed.passed], ['An account named “INEOS” already exists — open it, or give this account another name.', null, false]);
    assert.equal(run(false, 'ACME').passed, true, 'its own name in another case');
    assert.equal(run(true, 'Beta').passed, true);
    assert.equal(run(true, 'gone').passed, true, 'a record merged away is not live');
    assert.equal(run(true, 'Landed').passed, true, 'a create that landed, the list read since, is not its own twin');
    // The box: a taken name says so and offers no Create anyway.
    const box = rail.slice(rail.indexOf('{/* Duplicate warning */}'), rail.indexOf('Cancel\n', rail.indexOf('{/* Duplicate warning */}')));
    assert.ok(box.includes('{dupWarning.some((d) => d.taken) ? `⚠ ${nameTakenWords({ name: dupWarning[0].name, canOpen: true })}`'));
    assert.ok(box.includes('{!dupWarning.some((d) => d.taken) && <button onClick={() => { setDupWarning(null); handleSave(); }}') && box.includes('Create anyway\n                            </button>}'));
});
