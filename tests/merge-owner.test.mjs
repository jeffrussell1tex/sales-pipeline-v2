// tests/merge-owner.test.mjs — whose a merged record is, by id; a contact's new name on their deals; an account merge by the
// rows it read (state §0.391, guide §18b205; the batch plan's step 47, part 2).
//
// A merge read which owner was picked off the owner's name: two members of one name were not asked about, and the kept
// record's owner stayed whichever was meant; an Undo put back an owner changed since between them. A contact renamed kept
// the old name on every deal. And an account merge moved whatever stood on the record merged away by then, logging only what
// it had read: an Undo left the rest behind.
//
// The rules and both windows' own lines run on made-up rows; the endpoints run on the gate engine's stand-in database, each
// statement read as drizzle writes it. Real rows and real races: tests/integration/merge-undo.itest.mjs I33-I36.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { load } from './gates/engine.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { ownerPairOf, OWNER_NOT_OURS } from '../src/utils/mergeLinks.js';
import { companyCase, companyResolved, companyOption, ownerCase, ownerResolved } from '../src/utils/mergeWindow.js';
import { survivorRestore } from '../src/utils/mergeUndo.js';

const G = globalThis.__gates;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (s, from, to) => { const i = s.indexOf(from), j = s.indexOf(to, i + from.length); assert.ok(i >= 0 && j > i, from); return s.slice(i, j); };

// Two members of one name, one of another; a name no member has.
const TEAM = new Map([['usr_1', { id: 'usr_1', name: 'Sam Hill' }], ['usr_2', { id: 'usr_2', name: 'Sam Hill' }], ['usr_3', { id: 'usr_3', name: 'Sue Ray' }]]);
const own = (accountOwner, ownerId) => ({ id: `${accountOwner}-${ownerId}`, accountOwner, ownerId });
const pair = (accountOwner, ownerId) => ({ set: { accountOwner, ownerId } });

test('MO1 the owner a merge keeps is one of the two records\', by the id sent — two members of one name are two; a name alone (an older window) reads the kept record\'s first', () => {
    const one = own('Sam Hill', 'usr_1'), two = own('Sam Hill', 'usr_2'), sue = own('Sue Ray', 'usr_3'), none = own(null, null), typed = own('Sam Hill', null);
    const of = (sent, s, a) => ownerPairOf(sent, s, a, 'account');
    assert.deepEqual(of({ accountOwner: 'Sam Hill', ownerId: 'usr_2' }, one, two), pair('Sam Hill', 'usr_2'), 'REGRESSION: the member picked is not the owner kept');
    assert.deepEqual(of({ accountOwner: 'Sam Hill', ownerId: 'usr_1' }, one, two), pair('Sam Hill', 'usr_1'));
    assert.deepEqual(of({ accountOwner: 'Sam Hill' }, one, two), pair('Sam Hill', 'usr_1'), 'an older window');
    assert.deepEqual(of({ accountOwner: 'Sue Ray' }, one, sue), pair('Sue Ray', 'usr_3'));
    assert.deepEqual(of({ ownerId: 'usr_3' }, one, sue), pair('Sue Ray', 'usr_3'), 'the id alone brings its name');
    assert.deepEqual(of({ accountOwner: 'Anything', ownerId: 'usr_3' }, one, sue), pair('Sue Ray', 'usr_3'), 'the name is the stored one, never the one sent');
    assert.deepEqual(of({ accountOwner: 'Sam Hill', ownerId: null }, one, typed), pair('Sam Hill', null));
    assert.deepEqual(of({ accountOwner: 'Sam Hill', ownerId: null }, none, typed), pair('Sam Hill', null));
    assert.deepEqual(of({ accountOwner: 'S. Hill', ownerId: 'usr_1' }, one, own('S. Hill', 'usr_1')), pair('S. Hill', 'usr_1'), 'one member, two spellings');
    assert.deepEqual(of({ ownerId: 'usr_1' }, one, own('S. Hill', 'usr_1')), pair('Sam Hill', 'usr_1'));
    for (const v of ['', '  ', null]) assert.deepEqual(of({ accountOwner: v }, one, two), { set: { accountOwner: v, ownerId: null } }, 'no owner kept, asked by an older window');
    assert.equal(of({}, one, two), null);
    assert.equal(of(undefined, one, two), null);
    assert.equal(OWNER_NOT_OURS, 'The owner must be one of the two records being merged.');   // the member's words
    for (const sent of [{ ownerId: 'usr_9' }, { ownerId: null }, { accountOwner: 'Sue Ray' }, { accountOwner: 'Sue Ray', ownerId: 'usr_9' }]) assert.deepEqual(of(sent, one, two), { error: OWNER_NOT_OURS }, JSON.stringify(sent));
    for (const n of ['Nobody', '']) assert.deepEqual(of({ accountOwner: n, ownerId: 'usr_1' }, one, own('S. Hill', 'usr_1')), { error: OWNER_NOT_OURS }, 'an id sent never takes the owner off');
    assert.deepEqual(ownerPairOf({ assignedRep: 'Sam Hill', ownerId: 'usr_2' }, { assignedRep: 'Sam Hill', ownerId: 'usr_1' }, { assignedRep: 'Sam Hill', ownerId: 'usr_2' }, 'contact'), { set: { assignedRep: 'Sam Hill', ownerId: 'usr_2' } });
});

test('MO2 every pair of owners: what the window sends, the server keeps — the picked record\'s owner whole; a member\'s record is never left behind unasked', () => {
    const all = [null, '', 'Sam Hill', 'sam hill', 'Sue Ray', 'Old Name'].flatMap((n) => [null, 'usr_1', 'usr_2', 'usr_3', 'usr_gone'].map((id) => own(n, id)));
    let asked = 0, filled = 0;
    for (const s of all) for (const a of all) {
        const { kind } = ownerCase(s, a, 'account', TEAM), at = JSON.stringify([s, a]);
        assert.deepEqual(ownerResolved(s, a, 'account', 'survivor'), kind === 'fill' ? { accountOwner: a.accountOwner, ownerId: a.ownerId } : {}, at);
        const after = (pick) => { const p = ownerPairOf(ownerResolved(s, a, 'account', pick), s, a, 'account'); assert.ok(!p?.error, at); return p ? p.set : { accountOwner: s.accountOwner, ownerId: s.ownerId }; };
        assert.equal(after('archived').ownerId, kind ? a.ownerId : s.ownerId, `REGRESSION: the other's picked, another owner kept ${at}`);
        assert.equal(after('survivor').ownerId, kind === 'fill' ? a.ownerId : s.ownerId, at);
        if (a.ownerId && a.ownerId !== s.ownerId) assert.ok(kind, `REGRESSION: a member's record merged away with no question ${at}`);
        if (s.ownerId && s.ownerId === a.ownerId) assert.equal(kind, null, `one member's two records ${at}`);
        if (kind === 'conflict') asked++;
        if (kind === 'fill') filled++;
    }
    assert.ok(asked > 100 && filled > 10, `${asked} ${filled}`);
});

test('MO3 two members of one name are told apart in the question; any other owner is drawn as everywhere', () => {
    const q = ownerCase(own('Sam Hill', 'usr_1'), own('Sam Hill', 'usr_2'), 'account', TEAM);
    assert.deepEqual([q.kind, q.svShown, q.avShown], ['conflict', 'Sam Hill (member 1 of 2 of this name)', 'Sam Hill (member 2 of 2 of this name)'], 'REGRESSION: two members of one name merged with no question');
    const other = ownerCase(own('Sam Hill', 'usr_1'), own('Sue Ray', 'usr_3'), 'account', TEAM);
    assert.deepEqual([other.kind, other.svShown, other.avShown], ['conflict', 'Sam Hill', 'Sue Ray']);
    const typed = ownerCase(own('Old Name', null), own('Sam Hill', null), 'account', TEAM);
    assert.deepEqual([typed.kind, typed.svShown, typed.avShown], ['conflict', 'Old Name (not a member)', 'Sam Hill (not a member)'], 'two names, neither a member: asked');
    assert.equal(ownerCase(own('Old Name', null), own('old name ', null), 'account', TEAM).kind, null, 'one name, neither a member: no question');
    assert.equal(ownerCase(own(null, null), own('Old Name', null), 'account', TEAM).kind, 'fill', 'a name alone fills a record with none');
    // Both removed since, or a team not read: no roster tells them apart — each by the name stored and its place.
    const of = (s, a, roster, o) => { const r = ownerCase(s, a, 'account', roster, o); return [r.kind, r.svShown, r.avShown]; };
    assert.deepEqual(of(own('Sam Hill', 'usr_9'), own('Sam Hill', 'usr_8'), TEAM), ['conflict', 'Sam Hill (former member) (2 of 2)', 'Sam Hill (former member) (1 of 2)'], 'REGRESSION: one question, two answers of the same words');
    assert.deepEqual(of(own('Sam Hill', 'usr_1'), own('Sue Ray', 'usr_3'), new Map(), { unread: 'Loading the team…' }), ['conflict', 'Sam Hill (1 of 2)', 'Sue Ray (2 of 2)']);
    assert.deepEqual(of(own(null, 'usr_1'), own(null, 'usr_3'), new Map(), { unread: 'Loading the team…' }), ['conflict', 'A member (1 of 2)', 'A member (2 of 2)']);
});

// Each window's own field loop and buildResolved, run as written.
const WINDOWS = {
    account: ['src/components/modals/MergeReviewModal.jsx', 'accountOwner'],
    contact: ['src/components/modals/ContactMergeReviewModal.jsx', 'assignedRep'],
};
const windowOf = (entity, survivor, archived, choices = {}) => {
    const src = read(WINDOWS[entity][0]);
    const body = cut(src, '    const conflicts = [];', '    const onMerge = async');
    return new Function('survivor', 'archived', 'choices', 'accounts', 'roster', 'unread', 'norm', 'has', 'companyCase', 'companyResolved', 'companyOption', 'ownerCase', 'ownerResolved',
        `${cut(src, 'const FIELDS = [', '];')}];\n${body}\nreturn { conflicts, fills, resolved: buildResolved() };`)(survivor, archived, choices, [], TEAM, '',
        (v) => String(v ?? '').trim().toLowerCase(), (v) => String(v ?? '').trim() !== '', companyCase, companyResolved, companyOption, ownerCase, ownerResolved);
};

test('MO4 both windows ask which of two members, send the picked one\'s id beside the name, and say whose a fill is', () => {
    for (const [entity, [, key]] of Object.entries(WINDOWS)) {
        const rec = (name, ownerId, o) => ({ id: `${name}${ownerId}`, [key]: name, ownerId, ...o });
        const s = rec('Sam Hill', 'usr_1', { phone: '1' }), a = rec('Sam Hill', 'usr_2', { phone: '2' });
        const pick = (choices) => windowOf(entity, s, a, choices);
        assert.deepEqual(pick().conflicts.map((c) => c.key).sort(), [key, 'phone'].sort(), entity);
        assert.deepEqual(pick().resolved, {}, `${entity}: the survivor's kept — nothing sent`);
        assert.deepEqual(pick({ [key]: 'archived' }).resolved, { [key]: 'Sam Hill', ownerId: 'usr_2' }, `REGRESSION: ${entity}: the name alone sent`);
        assert.deepEqual(pick({ [key]: 'archived', phone: 'archived' }).resolved, { phone: '2', [key]: 'Sam Hill', ownerId: 'usr_2' });
        const fill = windowOf(entity, rec(null, null), rec('Old Name', 'usr_3', { phone: '2' }));
        assert.deepEqual(fill.fills.map((f) => [f.key, f.av]).sort(), [[key, 'Sue Ray'], ['phone', '2']].sort(), `${entity}: drawn by their name now`);
        assert.deepEqual(fill.resolved, { phone: '2', [key]: 'Old Name', ownerId: 'usr_3' });
    }
});

test('MO5 an Undo puts the owner back as one — the name and the id — only while both are as the merge wrote them', () => {
    for (const [entity, key] of [['account', 'accountOwner'], ['contact', 'assignedRep']]) {
        const log = { survivorName: 'Acme', survivorId: 's', archivedId: 'a', survivorSnapshot: { name: 'Acme', firstName: 'A', lastName: 'B', [key]: 'Sam Hill', ownerId: 'usr_1' }, archivedSnapshot: {}, resolvedFields: { [key]: 'Sam Hill', ownerId: 'usr_2' } };
        const back = (now, l = log) => { const { set, keptFields } = survivorRestore(entity, l, { name: 'Acme', firstName: 'A', lastName: 'B', managers: [], directReports: [], ...now }); return [set, keptFields]; };
        assert.deepEqual(back({ [key]: 'Sam Hill', ownerId: 'usr_2' }), [{ ownerId: 'usr_1' }, []], entity);
        assert.deepEqual(back({ [key]: 'Sam Hill', ownerId: 'usr_4' }), [{}, ['ownerId']], `REGRESSION: ${entity}: an owner changed since put back`);
        const sue = { ...log, resolvedFields: { [key]: 'Sue Ray', ownerId: 'usr_3' } };
        assert.deepEqual(back({ [key]: 'Sue Ray', ownerId: 'usr_3' }, sue), [{ [key]: 'Sam Hill', ownerId: 'usr_1' }, []]);
        const [set, kept] = back({ [key]: 'Sue Ray', ownerId: 'usr_5' }, sue);
        assert.deepEqual([set, kept.sort()], [{}, [key, 'ownerId'].sort()], `REGRESSION: ${entity}: half the owner put back`);
        const [renamed, keptToo] = back({ [key]: 'Sam Hill Jr', ownerId: 'usr_2' });
        assert.deepEqual([renamed, keptToo], [{}, ['ownerId']], 'the name edited, the id with it');
        const before = { ...log, resolvedFields: { [key]: 'Sue Ray' } };   // logged before §0.391: the name alone
        assert.deepEqual(back({ [key]: 'Sue Ray', ownerId: 'usr_3' }, before), [{ [key]: 'Sam Hill', ownerId: 'usr_1' }, []]);
        assert.deepEqual(back({ [key]: 'Sue Ray', ownerId: 'usr_3' }, { ...before, resolvedFields: {} }), [{}, []]);
    }
});

// ── The endpoints ────────────────────────────────────────────────────────────
const ME = { id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Me', email: 'me@itest.invalid', role: 'Admin', active: true, profile: {} };
const ask = async (f, method, body, rows, { execute = null, role = 'Admin' } = {}) => {
    invalidateRoster();
    Object.assign(G, { ops: [], sql: true, auth: { userId: 'user_me', orgId: 'org_a', userRole: role, managedReps: [], error: null }, execute, rows: (op) => (typeof rows === 'function' ? rows(op) : rows[op.table]) || (op.table === 'users' ? [{ ...ME, role }] : []) });
    const r = await (await load(f))({ httpMethod: method, headers: {}, queryStringParameters: {}, body: JSON.stringify(body) }, {});
    return { status: r.statusCode, body: JSON.parse(r.body), ops: G.ops };
};
const writes = (r, table) => r.ops.filter((o) => o.table === table && o.kind === 'update');
const account = (id, name, o) => ({ id, orgId: 'org_a', name, accountTier: 'account', parentAccountId: null, mergeArchived: false, ...o });
const ACCOUNTS = [account('s', 'Acme', { accountOwner: 'Sam Hill', ownerId: 'usr_1' }), account('a', 'Acme Co', { accountOwner: 'Sam Hill', ownerId: 'usr_2' })];
const MERGE = { entityType: 'account', survivorId: 's', archivedId: 'a' };
const TABLES = { tasks: 'tasks', activities: 'activities', dispatch_customers: 'dispatchCustomers', dispatch_jobs: 'dispatchJobs', opportunities: 'opportunities' };
const byId = (list) => (op) => { const q = op.sql(); return / where \(?"\w+"\."id" = /.test(q.text) ? list.filter((x) => q.params.includes(x.id)) : list; };   // the row asked for, else the org's
const linked = (op) => {
    if (op.table === 'accounts') return byId(ACCOUNTS)(op);
    if (op.kind !== 'select') return [];
    const q = op.sql?.();
    if (op.table === 'dispatch_customers' && q?.text.includes(' in (')) return [];   // the one-customer check
    if (TABLES[op.table] && q?.text.includes('"account_id" = ')) return [{ id: `${op.table}_1` }];
    if (op.table === 'opportunities' && q?.text.includes('"account" = ')) return [{ id: 'named_1' }];
    if (op.table === 'contacts' && q?.text.includes('"company" = ')) return [{ id: 'worker_1' }];
    return [];
};

test('MO6 both merges write the picked member\'s id beside the name, log both, and refuse an owner neither record has', async () => {
    const PEOPLE = [{ id: 's', orgId: 'org_a', firstName: 'Bo', lastName: 'Chen', assignedRep: 'Sam Hill', ownerId: 'usr_1', managers: [], directReports: [], mergeArchived: false }];
    PEOPLE.push({ ...PEOPLE[0], id: 'a', ownerId: 'usr_2' });
    for (const [entityType, key, rows] of [['account', 'accountOwner', linked], ['contact', 'assignedRep', (op) => op.table === 'contacts' && byId(PEOPLE)(op)]]) {
        const send = (resolvedFields) => ask('merge', 'POST', { ...MERGE, entityType, resolvedFields }, rows);
        const r = await send({ [key]: 'Sam Hill', ownerId: 'usr_2' });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        const kept = writes(r, `${entityType}s`).find((o) => key in o.given).given;
        assert.deepEqual([kept[key], kept.ownerId], ['Sam Hill', 'usr_2'], `REGRESSION: ${entityType}: the other member's record kept by the wrong one`);
        const log = r.ops.find((o) => o.table === 'merge_log' && o.kind === 'insert').given.resolvedFields;
        assert.deepEqual([log[key], log.ownerId], ['Sam Hill', 'usr_2'], 'logged, so an Undo puts both back');
        const bad = await send({ ownerId: 'usr_9' });
        assert.deepEqual([bad.status, bad.body.error, bad.ops.some((o) => o.kind === 'batch')], [400, OWNER_NOT_OURS, false]);
        const same = await send({});
        assert.ok(writes(same, `${entityType}s`).every((o) => !('ownerId' in o.given)), 'nothing sent: the survivor\'s stands');
    }
});

test('MO7 an account merge moves the rows it read and logged, each still on the record merged away — never whatever stands there by then', async () => {
    const r = await ask('merge', 'POST', MERGE, linked);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const log = r.ops.find((o) => o.table === 'merge_log' && o.kind === 'insert').given.rewrites;
    for (const [table, name] of Object.entries(TABLES)) {
        const q = writes(r, table)[0].sql(), where = q.text.split(' where ')[1];
        assert.deepEqual(log.find((w) => w.table === name && w.kind === 'id').ids, [`${table}_1`]);
        assert.ok(where.includes(`"${table}"."org_id" = `) && where.includes(`"${table}"."id" in (`) && where.includes(`"${table}"."account_id" = `), `REGRESSION: ${table}: a row linked since moved with no line in the log: ${where}`);
        assert.ok(q.params.includes(`${table}_1`) && q.params.includes('a'), table);
    }
    const [, renamed] = writes(r, 'opportunities'), named = writes(r, 'contacts').find((o) => !('accountId' in o.given));
    for (const [op, id] of [[renamed, 'named_1'], [named, 'worker_1']]) assert.ok(op.sql().params.includes(id) && / in \(/.test(op.sql().text), `REGRESSION: renamed by the name alone: ${op.sql().text}`);
    const quiet = await ask('merge', 'POST', MERGE, (op) => op.table === 'accounts' && linked(op));
    assert.equal(quiet.status, 200);
    assert.match(writes(quiet, 'tasks')[0].sql().text, /\(false and /, 'nothing read there: nothing moved');
});

test('MO8 the batch asks that nothing in the org is left on the record merged away, or under the name it took — else the merge is refused, nothing written', async () => {
    const r = await ask('merge', 'POST', MERGE, linked);
    const q = r.ops.filter((o) => o.kind === 'select' && o.table === 'accounts').map((o) => o.sql()).find((x) => x.text.includes('"tasks"'));
    assert.ok(q && q.text.includes('1 / (case when '), 'REGRESSION: a row linked while the merge was made stays on the record merged away');
    for (const t of [...Object.keys(TABLES), 'contacts']) assert.ok(q.text.includes(`exists (select 1 from "${t}" where ("${t}"."org_id" = `) && q.text.includes(`"${t}"."account_id" = `), t);
    assert.ok(q.text.includes('"opportunities"."account" in (') && q.text.includes('"contacts"."company" in ('));
    assert.ok(q.params.includes('Acme Co'));
    // Only the merge's own rows: another account of the same name keeps its deals and contacts, and refuses nothing.
    for (const col of ['"opportunities"."account"', '"contacts"."company"']) assert.match(q.text, new RegExp(`${col.replace(/\./g, '\\.')} in \\([^)]*\\) and \\(\\(*"\\w+"\\."account_id"`), `REGRESSION: a twin's rows refuse the merge for good: ${q.text}`);
    const batch = r.ops.find((o) => o.kind === 'batch').list, at = batch.findIndex((o) => o?.sql?.()?.text === q.text);
    assert.ok(batch.slice(0, at).some((o) => o.table === 'contacts' && o.kind === 'update'), 'asked after the moves and the renames');
    // The name the record merged away gives the survivor is no name left behind.
    const taken = await ask('merge', 'POST', { ...MERGE, resolvedFields: { name: 'Acme Co' } }, linked);
    const own2 = taken.ops.filter((o) => o.kind === 'select' && o.table === 'accounts').map((o) => o.sql()).find((x) => x.text.includes('"tasks"'));
    const [, list] = /"opportunities"."account" in \(([^)]*)\)/.exec(own2.text);
    assert.deepEqual(list.split(', ').map((p) => own2.params[Number(p.slice(1)) - 1]), ['Acme'], 'REGRESSION: a merge that keeps the other\'s name refuses itself');
});

test('MO15 an account merge moves the draft invoices alone; those sent, paid or void are counted, said and left (Jeff, 15 Dec, Q38 A; state §0.394); the Undo moves back only one still a draft', async () => {
    const INVOICES = [['d', 'draft', 'org_a'], ['sent', 'issued', 'org_a'], ['paid', 'paid', 'org_a'], ['b', 'draft', 'org_b'], ['b2', 'issued', 'org_b']];
    // The rows each read asks for, by its own text: the org and account named, the status compared.
    const read1 = (op) => { const { text, params } = op.sql(), at = (re) => { const m = re.exec(text); return m ? params[Number(m[1]) - 1] : null; };
        const org = at(/"invoices"."org_id" = \$(\d+)/), is = at(/"invoices"."status" = \$(\d+)/), not = at(/"invoices"."status" <> \$(\d+)/);
        assert.equal(at(/"invoices"."account_id" = \$(\d+)/), 'a');
        return INVOICES.filter(([, s, o]) => (!org || o === org) && (!is || s === is) && (!not || s !== not)).map(([id]) => ({ id })); };
    const rows = (op) => (op.table === 'invoices' && op.kind === 'select' ? read1(op) : linked(op));
    const r = await ask('merge', 'POST', MERGE, rows);
    assert.deepEqual([r.status, r.body.invoicesLeft, r.body.rewriteSummary.invoices], [200, 2, 1], JSON.stringify(r.body));
    const row = r.ops.find((o) => o.table === 'merge_log' && o.kind === 'insert').given, moved = row.rewrites.find((w) => w.table === 'invoices');
    assert.deepEqual([moved.kind, moved.column, moved.ids, moved.oldValue, moved.newValue], ['id', 'accountId', ['d'], 'a', 's']);
    const [w, ...more] = writes(r, 'invoices'), q = w.sql(), where = q.text.split(' where ')[1];
    assert.deepEqual([more.length, w.given.accountId], [0, 's']);
    for (const c of ['"org_id" = ', '"id" in (', '"account_id" = ', '"status" = ']) assert.ok(where.includes('"invoices".' + c), `REGRESSION: one sent as the merge was made moved, or another's: ${where}`);
    assert.ok(['d', 'a', 'draft', 'org_a'].every((p) => q.params.includes(p)));
    // Its batch asks last that no draft is left there; one past draft refuses nothing.
    const end = r.ops.filter((o) => o.kind === 'select' && o.table === 'accounts').map((o) => o.sql()).find((x) => x.text.includes('"tasks"'));
    assert.match(end.text, /exists \(select 1 from "invoices" where \("invoices"\."org_id" = \$\d+ and \("invoices"\."account_id" = \$\d+ and \("invoices"\."status" = \$\d+ or "invoices"\."id" in \((\$\d+)\)\)\)\)/, 'REGRESSION: a draft made while they were merged is left behind, one sent meanwhile is counted as moved, or one sent before refuses the merge');
    assert.equal(end.params[Number(/"invoices"\."id" in \(\$(\d+)\)/.exec(end.text)[1]) - 1], 'd');
    const said = (x) => x.ops.find((o) => o.table === 'audit_log' && o.kind === 'insert').given.detail;
    assert.ok(said(r).includes(' · 2 sent, paid or void invoices stay on the account merged away · undo '), said(r));
    const none = await ask('merge', 'POST', MERGE, (op) => (op.table === 'invoices' ? [] : linked(op)));
    assert.deepEqual([none.body.invoicesLeft, /invoice/.test(said(none))], [0, false]);

    const log = { ...row, status: 'merged', reversedAt: null, createdAt: new Date() };
    const gone = { ...ACCOUNTS[1], mergeArchived: true, mergedIntoId: 's', archivedAt: new Date() };
    const u = await ask('merge', 'POST', { reverse: true, mergeLogId: log.id }, (op) => (op.table === 'merge_log' ? [log] : op.table === 'accounts' ? byId([ACCOUNTS[0], gone])(op) : []));
    assert.equal(u.status, 200, JSON.stringify(u.body));
    const back = writes(u, 'invoices');
    assert.deepEqual([back.length, back[0].given.accountId], [1, 'a']);
    assert.ok(back[0].sql().text.split(' where ')[1].includes('"invoices"."status" = ') && back[0].sql().params.includes('draft'), 'REGRESSION: an invoice sent since the merge is moved off the account it was sent under');
    assert.ok(!writes(u, 'tasks')[0].sql().text.includes('"status" = '), 'the rest as before');
});

const person = (id, firstName, lastName, o) => ({ id, orgId: 'org_a', firstName, lastName, title: null, email: null, company: null, accountId: null, assignedRep: null, ownerId: null, managers: [], directReports: [], mergeArchived: false, mergedIntoId: null, ...o });
const PEOPLE = [person('bo', 'Bo', 'Chen', { title: 'Buyer' }), person('ann', 'Ann', 'Lee'), person('bo2', 'Bo', 'Chen')];
const DEALS = [
    { id: 'open', stage: 'Discovery', contactIds: ['ann', 'bo'], contacts: 'Ann Lee (GM), Bo Chen (Buyer)' },
    { id: 'won', stage: 'Closed Won', contactIds: ['bo'], contacts: 'Bo Chen' },
    { id: 'twin', stage: 'Discovery', contactIds: ['bo2', 'bo'], contacts: 'Bo Chen, Bo Chen (Buyer)' },
];
// The store after the save: the row written is the row read since.
const saved = (after) => (op) => {
    const landed = G.ops.some((o) => o.table === 'contacts' && o.kind !== 'select');
    if (op.table === 'opportunities') return op.kind === 'select' ? DEALS : [{ id: 'written' }];
    if (op.table !== 'contacts') return null;
    const now = PEOPLE.map((c) => (landed && after[c.id]) || c);
    if (op.kind !== 'select') return Object.values(after);
    const params = op.sql().params;
    return /"id" (=|in) /.test(op.sql().text) ? now.filter((c) => params.includes(c.id)) : now;
};

test('MO9 a contact\'s new name or title is on every deal that holds them, open or closed — their own entry alone, over the people as read; the answer says so', async () => {
    const after = { bo: { ...PEOPLE[0], firstName: 'Robert', title: 'VP' } };
    const r = await ask('contacts', 'PUT', { id: 'bo', firstName: 'Robert', title: 'VP' }, saved(after));
    assert.deepEqual([r.status, r.body.renamed], [200, true], JSON.stringify(r.body));
    const deals = writes(r, 'opportunities');
    assert.deepEqual(deals.map((o) => [o.given.contactIds, o.given.contacts]), [
        [['ann', 'bo'], 'Ann Lee (GM), Robert Chen (VP)'], [['bo'], 'Robert Chen (VP)'], [['bo2', 'bo'], 'Bo Chen, Robert Chen (VP)']], 'REGRESSION: the old name left on their deals');
    const where = deals[0].sql().text.split(' where ')[1];
    assert.ok(where.includes('"opportunities"."org_id" = ') && where.includes('coalesce("opportunities"."contact_ids"') && where.includes('"opportunities"."contacts" = '), `REGRESSION: written over people changed since: ${where}`);
    assert.ok(deals.every((o) => Object.keys(o.given).sort().join() === 'contactIds,contacts'), 'the people alone');
    const title = await ask('contacts', 'PUT', { id: 'bo', title: 'VP' }, saved({ bo: { ...PEOPLE[0], title: 'VP' } }));
    assert.deepEqual([title.body.renamed, writes(title, 'opportunities')[1]?.given.contacts], [true, 'Bo Chen (VP)'], 'a title alone');
    const find = r.ops.find((o) => o.table === 'opportunities' && o.kind === 'select').sql();
    assert.ok(find.text.includes('"org_id" = ') && find.params.includes('["bo"]'));
});

test('MO13 a deal whose people changed while the rename was written is read again and named; one that keeps changing is let go after three, said in the log', async () => {
    const after = { bo: { ...PEOPLE[0], firstName: 'Robert' } };
    const racing = (misses) => { let turn = 0; return (op) => {
        if (op.table !== 'opportunities') return saved(after)(op);
        if (op.kind !== 'select') return op.sql().params.includes('won') && turn <= misses ? [] : [{ id: 'written' }];
        turn++;
        return turn === 1 ? DEALS : [{ id: 'won', contactIds: ['bo', 'ann'], contacts: 'Bo Chen, Ann Lee' }];
    }; };
    const said = console.error; const heard = []; console.error = (...a) => heard.push(a);
    try {
        const r = await ask('contacts', 'PUT', { id: 'bo', firstName: 'Robert' }, racing(1));
        const w = writes(r, 'opportunities');
        assert.deepEqual([w.length, w.at(-1).given.contacts, heard.length], [4, 'Robert Chen (Buyer), Ann Lee', 0], 'REGRESSION: two people of a deal renamed at once, one keeps the old name for good');
        const again = r.ops.filter((o) => o.table === 'opportunities' && o.kind === 'select')[1].sql();
        assert.ok(again.params.includes('won') && !again.params.includes('open') && again.text.includes('"org_id" = '), 'the missed one alone, in the org');
        const never = await ask('contacts', 'PUT', { id: 'bo', firstName: 'Robert' }, racing(9));
        assert.deepEqual([never.status, never.body.renamed, writes(never, 'opportunities').length, heard.length], [200, true, 5, 1]);
    } finally { console.error = said; }
});

test('MO14 a contact named anew is said renamed whatever deal holds them — none, or one already in line; a deal whose text is blank is written over that blank; a record merged into them keeps its own place', async () => {
    const after = { bo: { ...PEOPLE[0], firstName: 'Robert' } };
    const on = (deals, saves = after) => (op) => (op.table === 'opportunities' ? (op.kind === 'select' ? deals : [{ id: 'written' }]) : saved(saves)(op));
    const put = (deals) => ask('contacts', 'PUT', { id: 'bo', firstName: 'Robert' }, on(deals));
    const none = await put([]);
    assert.deepEqual([none.body.renamed, writes(none, 'opportunities').length], [true, 0], 'the screen reads its deals again: a rep is never told whether one it cannot read holds them');
    const inLine = await put([{ id: 'ok', contactIds: ['bo'], contacts: 'Robert Chen (Buyer)' }]);
    assert.deepEqual([inLine.body.renamed, writes(inLine, 'opportunities').length], [true, 0]);
    const blank = await put([{ id: 'blank', contactIds: ['bo'], contacts: null }]);
    const [w] = writes(blank, 'opportunities');
    assert.equal(w.given.contacts, 'Robert Chen (Buyer)');
    assert.match(w.sql().text, /"contacts" is null/, 'REGRESSION: a blank text matches no write, and the name is never carried');
    // One merged into a renamed contact before their deals' ids moved (§0.390) stays the id the deal stores.
    const DUP = person('dup', 'Bobby', 'Chen', { mergeArchived: true, mergedIntoId: 'bo' });
    const two = { bo: { ...PEOPLE[0], firstName: 'Robert' }, ann: { ...PEOPLE[1], title: 'CEO' } };
    const held = await ask('contacts', 'PUT', [{ id: 'bo', firstName: 'Robert' }, { id: 'ann', title: 'CEO' }], async (op) => {
        const rows = on([{ id: 'old', contactIds: ['ann', 'dup'], contacts: 'Ann Lee, Bobby Chen' }], two)(op);
        return op.table === 'contacts' && op.fields && 'mergedIntoId' in op.fields && rows ? [...rows, DUP] : rows;
    });
    assert.deepEqual(writes(held, 'opportunities').map((o) => [o.given.contactIds, o.given.contacts]), [[['ann', 'dup'], 'Ann Lee (CEO), Bobby Chen']]);
    const cols = Object.keys(blank.ops.find((o) => o.table === 'contacts' && o.kind === 'select' && o.fields && 'mergedIntoId' in o.fields)?.fields || {}).sort();
    assert.deepEqual(cols, ['firstName', 'id', 'lastName', 'mergeArchived', 'mergedIntoId', 'title'], 'what a deal\'s people are read against');
});

test('MO10 a save that names them as before reads and writes no deal; a failure there never fails the save', async () => {
    const quiet = await ask('contacts', 'PUT', { id: 'bo', phone: '9', firstName: 'Bo' }, saved({ bo: { ...PEOPLE[0], phone: '9' } }));
    assert.deepEqual([quiet.status, quiet.body.renamed, quiet.ops.some((o) => o.table === 'opportunities')], [200, false, false]);
    const said = console.error; const heard = []; console.error = (...a) => heard.push(a);
    try {
        const after = { bo: { ...PEOPLE[0], lastName: 'Cheng' } };
        const down = await ask('contacts', 'PUT', { id: 'bo', lastName: 'Cheng' }, (op) => { if (op.table === 'opportunities') throw new Error('down'); return saved(after)(op); });
        assert.deepEqual([down.status, down.body.renamed, down.body.contact.lastName], [200, true, 'Cheng'], 'REGRESSION: a contact saved, said not saved');
        assert.equal(heard.length, 1);
        const blind = await ask('contacts', 'PUT', [{ id: 'bo', lastName: 'Cheng' }], (op) => { if (op.table === 'contacts' && op.kind === 'select' && G.ops.some((o) => o.table === 'contacts' && o.kind === 'insert') && op.sql().text.includes('"org_id"') && !op.fields) throw new Error('down'); return saved(after)(op); });
        assert.deepEqual([blind.status, heard.length], [200, 2], 'an import whose contacts landed, said not saved');
    } finally { console.error = said; }
});

test('MO11 an import\'s Overwrite that renames two of a deal\'s people names both; a file with no name in it reads no deal', async () => {
    const after = { bo: { ...PEOPLE[0], lastName: 'Cheng' }, ann: { ...PEOPLE[1], firstName: 'Anne', title: 'CEO' } };
    const r = await ask('contacts', 'PUT', [{ id: 'bo', lastName: 'Cheng' }, { id: 'ann', firstName: 'Anne', title: 'CEO' }], saved(after));
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual(writes(r, 'opportunities').map((o) => o.given.contacts), ['Anne Lee (CEO), Bo Cheng (Buyer)', 'Bo Cheng (Buyer)', 'Bo Chen, Bo Cheng (Buyer)']);
    const asked = r.ops.find((o) => o.table === 'opportunities' && o.kind === 'select').sql().text;
    assert.match(asked, /contact_ids" @> .*? or .*?contact_ids" @> /, `REGRESSION: only a deal both are on is read: ${asked}`);
    for (const part of [{ firstName: 'Robert' }, { title: 'VP' }]) {
        const alone = await ask('contacts', 'PUT', [{ id: 'bo', ...part }], saved({ bo: { ...PEOPLE[0], ...part } }));
        assert.equal(writes(alone, 'opportunities').length, 3, `REGRESSION: a file naming ${Object.keys(part)} alone leaves the deals`);
    }
    const none = await ask('contacts', 'PUT', [{ id: 'bo', phone: '9' }], saved({ bo: { ...PEOPLE[0], phone: '9' } }));
    assert.deepEqual([none.status, none.ops.some((o) => o.table === 'opportunities')], [200, false]);
});

// ── The screens ──────────────────────────────────────────────────────────────
test('MO12 the deals are read again after a contact is named anew — or a landed save whose answer cannot be read — and not after any other save', async () => {
    const { useContacts, AppProvider, setRequestOrg } = await bundleOf(`export { AppProvider } from './src/AppContext.jsx';
        export { setRequestOrg } from './src/utils/storage.js';
        export { useContacts } from './src/hooks/useContacts.js';`);
    page();
    setRequestOrg('org_a');
    const realFetch = globalThis.fetch;
    let hook, reads = 0, answer = '';
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => JSON.parse(answer), text: async () => answer, headers: new Map() });
    try {
        const deps = { addAudit: () => {}, setUndoToast: () => {}, reloadDeals: () => { reads++; } };
        const Probe = () => { hook = useContacts(deps); return null; };
        const screen = mount(() => createElement(AppProvider, { value: { activeOrgId: 'org_a' } }, createElement(Probe)));
        await settled(screen.turns(2));
        const save = async (a) => { answer = a; reads = 0; await settled(hook.handleSaveContact({ ...PEOPLE[0] }, { editingContact: PEOPLE[0], setShowContactModal: () => {} })); return reads; };
        assert.equal(await save(JSON.stringify({ contact: PEOPLE[0], renamed: true })), 1, 'REGRESSION: the deals on screen keep the old name');
        assert.equal(await save(JSON.stringify({ contact: PEOPLE[0], renamed: false })), 0);
        assert.equal(await save('not json'), 1);
    } finally { globalThis.fetch = realFetch; }
    // The import's Overwrite, its own line run as written.
    const line = read('src/components/layout/ModalLayer.jsx').split('\n').find((l) => l.includes("['firstName', 'lastName', 'title'].some"));
    const after = (rows, appliedIds) => { let n = 0; new Function('ow', 'overwritesWithIds', 'loadOpportunities', line)({ appliedIds }, rows, () => { n++; }); return n; };
    assert.deepEqual([after([{ id: 'bo', title: 'VP' }], ['bo']), after([{ id: 'bo', phone: '9' }], ['bo']), after([{ id: 'bo', title: 'VP' }], [])], [1, 0, 0]);
});
