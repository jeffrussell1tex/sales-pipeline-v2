// tests/stale-deletes.test.mjs
//
// §0.273 (OPEN_ITEMS §4.8, §0.271's found (2); Jeff, 19 Nov: "Stale-tab CRM deletes"): a stale second tab's Delete of an
// account, contact, deal, activity or task another tab or member deleted since said "not deleted" and put the row
// back — their DELETE 404s carried no code. Each now answers 404 `code: 'gone'` (no row of that id in this org), which
// landedBefore reads as landed; each screen takes the row off and says nothing, and keeps it out of this press's Undo
// (a re-POST would bring back what someone else deleted). The id is sent encoded (a reserved character would ask for
// another id and read a live row as gone). A row its own Undo is still re-POSTing is not deleted under it: said, and
// nothing sent (src/utils/restoring.js).
//
// RUN: each real handler, built from its source with the screen's state stubbed, answered as the server answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { heardRefusal, landedBefore, maybeSaid } from '../src/utils/refusalWords.js';
import { isRestoring, undoWhileOut, stillRestoringWords } from '../src/utils/restoring.js';
import { undoOfDeletes, withTiers, withRows, parentsFirst } from '../src/utils/accountParent.js';
import { isOpenDeal, activeDealsOf } from '../src/utils/contactDeals.js';
import { keptInOrder } from '../src/utils/dealHolds.js';   // the accounts delete's guard since §0.383
import { isMergeArchived } from '../src/utils/pickLink.js';
import { restoreBody, mergeMarkOf } from '../src/utils/restoredCreated.js';   // each Undo's body since §0.317

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const between = (src, from, to) => { const a = src.indexOf(from); assert.ok(a >= 0, from); const b = src.indexOf(to, a + from.length); assert.ok(b > a, to); return src.slice(a, b); };
const turns = async (n = 6) => { for (let i = 0; i < n; i += 1) await new Promise((r) => setImmediate(r)); };

// As storage.js dbWrite answers (its rule, with the real readers): ok on a 2xx; else unknown unless a 4xx in words,
// landed on landedBefore.
const answerOf = (status, body = null) => (status >= 200 && status < 300
    ? { ok: true, status, error: null, data: body }
    : { ok: false, status, code: body?.code ?? null, error: (body && body.error) || `The server returned ${status}.`, unknown: !heardRefusal(status, body), landed: landedBefore(status, body) });   // its code too, since §0.282
const GONE = [404, { error: 'Not found', code: 'gone' }];
const NOT_FOUND = [404, { error: 'Not found' }];   // the same status with no code: still the server's own refusal

const state = (init) => { const s = { v: init }; s.set = (u) => { s.v = typeof u === 'function' ? u(s.v) : u; }; return s; };

// A handler's source → a function of the names it reads.
const build = (file, start, end, names) => {
    const fn = between(read(file), start, end).trim().replace(/;\s*$/, '');
    const body = fn.slice(fn.indexOf('=') + 1).trim();
    return (env) => new Function(...names, `return ${body};`)(...names.map((n) => env[n]));
};

// The screen around a handler: its confirm pressed at once, its toasts and Undo kept, its writes answered by `answers`
// (a URL's first match — a [status, body] pair or a promise of one).
const screen = (answers) => {
    const did = { sent: [], toasts: [], undo: null, confirms: [] };
    const env = {
        showConfirm: (msg, cb) => { did.confirms.push(msg); did.pending = cb(); },
        requestOrg: () => 'org_A', stillOrg: (o) => o === (did.org || 'org_A'),
        setUndoToast: (t) => { did.toasts.push(typeof t === 'function' ? t({}) : t); },
        softDelete: (label, now, restore) => { now(); did.undo = { label, restore }; },
        dbWrite: async (url, opts = {}) => {
            did.sent.push([opts.method || 'GET', url, opts.body ? JSON.parse(opts.body) : undefined]);
            const hit = answers.find(([m, re]) => m === (opts.method || 'GET') && re.test(url));
            const a = hit ? await hit[2] : [200, {}];
            return answerOf(a[0], a[1]);
        },
        maybeSaid, isRestoring, undoWhileOut, stillRestoringWords, restoreBody, mergeMarkOf, deps: {}, showBlockedDelete: () => { did.blocked = true; },
        isOpenDeal, keptInOrder, activeDealsOf, isMergeArchived, undoOfDeletes, withTiers, withRows, parentsFirst,
        adoptScores: () => {}, loadAccounts: () => { did.reread = (did.reread || 0) + 1; },
        loadContacts: () => { did.recontacts = (did.recontacts || 0) + 1; },   // since §0.282: a merged refusal reads the list again
    };
    return { did, env };
};
const said = (did) => did.toasts.filter((t) => t && t.error).map((t) => t.error);
const deferred = () => { let resolve; const p = new Promise((r) => { resolve = r; }); return { p, resolve }; };

test('§0.273 restoring.js: an Undo marks its rows out until it ends, however it ends', async () => {
    const d = deferred();
    const run = undoWhileOut('task', ['t1', 't2'], async () => { await d.p; throw new Error('the POST threw'); });
    const out = run();
    assert.equal(isRestoring('task', 't1'), true);
    assert.equal(isRestoring('task', 't2'), true);
    assert.equal(isRestoring('activity', 't1'), false, 'by kind');
    d.resolve();
    await assert.rejects(out);
    assert.equal(isRestoring('task', 't1'), false, 'cleared after a throw');
    assert.equal(stillRestoringWords(['Call Acme']), 'Not deleted — "Call Acme" is still being restored by its Undo. Try again in a moment.');
    assert.equal(stillRestoringWords(['a', 'b']), 'Not deleted — 2 of them are still being restored by their Undo. Try again in a moment.');
});

test('§0.273 landedBefore: a delete\'s 404 gone is landed; the same 404 with no code is the server\'s refusal', () => {
    assert.equal(answerOf(...GONE).landed, true);
    assert.equal(answerOf(...GONE).unknown, false);
    assert.equal(answerOf(...NOT_FOUND).landed, false);
    assert.equal(answerOf(...NOT_FOUND).unknown, false);
});

// ── tasks ──
const TASK_NAMES = ['tasks', 'showConfirm', 'requestOrg', 'stillOrg', 'setTasks', 'dbWrite', 'setUndoToast', 'maybeSaid', 'softDelete', 'isRestoring', 'undoWhileOut', 'stillRestoringWords', 'restoreBody'];   // restoreBody since §0.317
const taskDelete = build('src/hooks/useTasks.js', 'const handleDeleteTask = (taskId, opts = {}) => {', '\n    // No calendar event', TASK_NAMES);
const runTask = async (answers, id = 'id_t1') => {
    const s = screen(answers);
    const tasks = state([{ id, title: 'Call Acme' }, { id: 'id_t2', title: 'Other' }]);
    const del = taskDelete({ ...s.env, tasks: tasks.v, setTasks: tasks.set });
    return { ...s, tasks, del };
};

test('§0.273 RUN tasks: a task gone already is off, nothing said, no Undo; the same 404 with no code put back and said', async () => {
    let r = await runTask([['DELETE', /tasks\?id=/, GONE]]);
    r.del('id_t1'); await r.did.pending;
    assert.deepEqual(r.tasks.v.map((t) => t.id), ['id_t2'], 'off');
    assert.deepEqual(said(r.did), [], 'nothing said');
    assert.equal(r.did.undo, null, 'no Undo — it deleted nothing; a re-POST would bring back what another deleted');
    r = await runTask([['DELETE', /tasks\?id=/, NOT_FOUND]]);
    r.del('id_t1'); await r.did.pending;
    assert.deepEqual(r.tasks.v.map((t) => t.id).sort(), ['id_t1', 'id_t2'], 'put back');
    assert.deepEqual(said(r.did), ['Task not deleted — Not found']);
});

test('§0.273 RUN tasks: the id sent encoded; a Delete while its own Undo is out sends nothing and says so', async () => {
    let r = await runTask([], 'id_a&b#c');
    r.del('id_a&b#c'); await r.did.pending;
    assert.equal(r.did.sent[0][1], '/.netlify/functions/tasks?id=id_a%26b%23c');
    const post = deferred();
    r = await runTask([['POST', /tasks$/, post.p]]);
    r.del('id_t1'); await r.did.pending;
    assert.ok(r.did.undo, 'a delete that landed offers Undo');
    const undoing = r.did.undo.restore();
    await turns();
    assert.ok(r.tasks.v.some((t) => t.id === 'id_t1'), 'the Undo puts it back before its POST answers');
    const before = r.did.sent.length;
    r.did.undo = null;
    r.del('id_t1'); await r.did.pending;
    assert.equal(r.did.sent.length, before, 'no DELETE sent under its own Undo');
    assert.deepEqual(said(r.did).slice(-1), ['Not deleted — "Call Acme" is still being restored by its Undo. Try again in a moment.']);
    assert.ok(r.tasks.v.some((t) => t.id === 'id_t1'), 'and the row stays');
    post.resolve([201, {}]); await undoing;
    r.del('id_t1'); await r.did.pending;
    assert.equal(r.did.sent.length, before + 1, 'once the Undo ends, Delete sends again');
});

// ── activities ──
const ACT_NAMES = ['activities', 'showConfirm', 'requestOrg', 'stillOrg', 'setActivities', 'dbWrite', 'setUndoToast', 'maybeSaid', 'adoptScores', 'softDelete', 'isRestoring', 'undoWhileOut', 'stillRestoringWords', 'restoreBody'];   // restoreBody since §0.317
const actDelete = build('src/hooks/useActivities.js', 'const handleDeleteActivity = (activityId) => {', '\n    // A deal\'s History tab logs an activity here', ACT_NAMES);
const runAct = async (answers, id = 'id_a1') => {
    const s = screen(answers);
    const acts = state([{ id, type: 'Call' }, { id: 'id_a2', type: 'Email' }]);
    const del = actDelete({ ...s.env, activities: acts.v, setActivities: acts.set });
    return { ...s, acts, del };
};

test('§0.273 RUN activities: gone is off, nothing said, no Undo; no code put back and said; encoded; not under its own Undo', async () => {
    let r = await runAct([['DELETE', /activities\?id=/, GONE]]);
    r.del('id_a1'); await r.did.pending;
    assert.deepEqual(r.acts.v.map((a) => a.id), ['id_a2']);
    assert.deepEqual(said(r.did), []);
    assert.equal(r.did.undo, null);
    r = await runAct([['DELETE', /activities\?id=/, NOT_FOUND]]);
    r.del('id_a1'); await r.did.pending;
    assert.ok(r.acts.v.some((a) => a.id === 'id_a1'), 'put back');
    assert.deepEqual(said(r.did), ['Activity not deleted — Not found']);
    r = await runAct([], 'id_+ %');
    r.del('id_+ %'); await r.did.pending;
    assert.equal(r.did.sent[0][1], '/.netlify/functions/activities?id=id_%2B%20%25');
    const post = deferred();
    r = await runAct([['POST', /activities$/, post.p]]);
    r.del('id_a1'); await r.did.pending;
    const undoing = r.did.undo.restore();
    await turns();
    const before = r.did.sent.length;
    r.del('id_a1'); await r.did.pending;
    assert.equal(r.did.sent.length, before, 'nothing sent under its own Undo');
    assert.deepEqual(said(r.did).slice(-1), ['Not deleted — "Call" is still being restored by its Undo. Try again in a moment.']);
    post.resolve([201, {}]); await undoing;
});

test('§0.396 RUN tasks, activities: an Undo takes the row as the server put it back — an owner gone from the org, a contact merged since — and never into another org', async () => {
    for (const [run, list, url, key, id] of [[runTask, 'tasks', /tasks$/, 'task', 'id_t1'], [runAct, 'acts', /activities$/, 'activity', 'id_a1']]) {
        const back = { id, title: 'As stored', ownerId: null, contactId: 'kept' };
        const undo = async (answer, org, meanwhile) => {
            const r = await run([['POST', url, answer]]);
            r.del(id); await r.did.pending;
            const undoing = r.did.undo.restore();
            if (meanwhile) r[list].v = r[list].v.map((x) => (x.id === id ? { ...x, ...meanwhile } : x));
            r.did.org = org;
            await undoing;
            return r[list].v.find((x) => x.id === id);
        };
        assert.deepEqual(await undo([201, { [key]: back }]), back, `REGRESSION: ${key} — the screen keeps an owner and a link the server did not store`);
        assert.equal((await undo([201, {}])).title, key === 'task' ? 'Call Acme' : undefined, 'an answer with no row keeps the screen\'s');
        assert.notDeepEqual(await undo([201, { [key]: back }], 'org_B'), back, 'another org since: left alone');
        assert.equal((await undo([201, { [key]: back }], undefined, { title: 'Edited' })).title, 'Edited', 'REGRESSION: an edit saved while the Undo was out was put back on screen');
    }
});

// ── deals (no Undo) ──
const DEAL_NAMES = ['opportunities', 'showConfirm', 'requestOrg', 'stillOrg', 'setOpportunities', 'dbWrite', 'setUndoToast', 'maybeSaid'];
const dealDelete = build('src/hooks/useOpportunities.js', 'const handleDeleteDeals = (ids, opts = {}) => {', '\n    const handleSave = (', DEAL_NAMES);
const runDeals = (answers) => {
    const s = screen(answers);
    const deals = state([{ id: 'd1', opportunityName: 'One' }, { id: 'd2', opportunityName: 'Two' }, { id: 'd&3', opportunityName: 'Three' }]);
    const del = dealDelete({ ...s.env, opportunities: deals.v, setOpportunities: deals.set });
    return { ...s, deals, del };
};

test('§0.273 RUN deals: one gone is off and unsaid; one refused with no code put back and said; ids encoded', async () => {
    const r = runDeals([['DELETE', /id=d1$/, GONE], ['DELETE', /id=d2$/, NOT_FOUND]]);
    r.del(['d1', 'd2', 'd&3']); await r.did.pending;
    assert.deepEqual(r.deals.v.map((d) => d.id), ['d2'], 'the gone one and the deleted one off; the refused one back');
    assert.deepEqual(said(r.did), ['1 of 3 deals not deleted — Not found'], 'only the refusal said');
    assert.equal(r.did.sent[2][1], '/.netlify/functions/opportunities?id=d%263');
    const g = runDeals([['DELETE', /id=/, GONE]]);
    g.del(['d1']); await g.did.pending;
    assert.deepEqual(said(g.did), [], 'a deal gone already: nothing said');
});

// ── contacts ──
const CONTACT_NAMES = ['contacts', 'deps', 'activeDealsOf', 'showBlockedDelete', 'showConfirm', 'requestOrg', 'stillOrg', 'setContacts', 'dbWrite', 'setUndoToast', 'maybeSaid', 'softDelete', 'isRestoring', 'undoWhileOut', 'stillRestoringWords', 'loadContacts', 'restoreBody', 'mergeMarkOf', 'parentsFirst', 'withRows'];   // loadContacts since §0.282; restoreBody since §0.317; the last three since §0.389
const contactDelete = build('src/hooks/useContacts.js', 'const handleDeleteContacts = (ids, opts = {}) => {', '\n    const handleSaveContact = async', CONTACT_NAMES);
const runContacts = (answers) => {
    const s = screen(answers);
    const contacts = state([{ id: 'c1', firstName: 'Ann' }, { id: 'c2', firstName: 'Bob' }, { id: 'c3', firstName: 'Cy' }]);
    const del = contactDelete({ ...s.env, deps: { opportunities: [] }, contacts: contacts.v, setContacts: contacts.set });
    return { ...s, contacts, del };
};

// ── §0.282: a Delete refused as merged away (the review's RUN cases) ──
const MERGED = [409, { error: '“Ann” was merged into “Ann Kept” — nothing was deleted.', code: 'merged', mergedIntoId: 'cX' }];
const seq = (...as) => { let i = 0; return () => as[Math.min(i++, as.length - 1)]; };   // one answer after another

test('§0.282 RUN contacts: one refused as merged is never put back, its words said, the list read again, no Undo; in a mixed press said apart, the Undo reading the list again too', async () => {
    const r = runContacts([['DELETE', /id=c1$/, MERGED]]);
    r.del(['c1']); await r.did.pending;
    assert.ok(!r.contacts.v.some((c) => c.id === 'c1'), 'never put back as live');
    assert.deepEqual(said(r.did), ['Contact not deleted — “Ann” was merged into “Ann Kept” — nothing was deleted.']);
    assert.equal(r.did.recontacts, 1, 'the list read again');
    assert.equal(r.did.undo, null, 'nothing deleted, no Undo');
    // Mixed: c1 merged (still, sent again), c2 a heard refusal, c3 deleted — each refusal said, the merged one apart.
    const m = runContacts([['DELETE', /id=c1$/, MERGED], ['DELETE', /id=c2$/, NOT_FOUND], ['DELETE', /id=c3$/, [200, { success: true }]]]);
    m.del(['c1', 'c2', 'c3']); await m.did.pending;
    assert.deepEqual(m.contacts.v.map((c) => c.id), ['c2'], 'the heard refusal put back; the merged one not');
    assert.deepEqual(said(m.did)[0], '1 of 3 contacts not deleted — Not found 1 of 3 contacts not deleted — “Ann” was merged into “Ann Kept” — nothing was deleted.');
    assert.equal(m.did.sent.filter(([meth, u]) => meth === 'DELETE' && /id=c1$/.test(u)).length, 2, 'sent again once: this press deleted something');
    assert.equal(m.did.recontacts, 1);
    await m.did.undo.restore();
    assert.equal(m.did.recontacts, 2, 'the Undo reads the list again — later, it overtakes the press\'s own read');
});

test('§0.282 RUN contacts and accounts: one refused as merged into a record the same press deleted is sent again, and deletes — then in the Undo', async () => {
    const c = runContacts([]);
    const next = seq([409, MERGED[1]], [200, { success: true }]);
    c.env.dbWrite = async (url, opts = {}) => { c.did.sent.push([opts.method, url]); return /id=c1$/.test(url) ? answerOf(...next()) : answerOf(200, { success: true }); };
    const del = contactDelete({ ...c.env, deps: { opportunities: [] }, contacts: c.contacts.v, setContacts: c.contacts.set });
    del(['c1', 'c2']); await c.did.pending;
    assert.deepEqual(said(c.did), [], 'sent again, deleted: nothing said');
    assert.equal(c.did.undo.label, '2 contacts', 'both in the Undo');
    const a = runAccounts([]);
    const nextA = seq([409, MERGED[1]], [200, { success: true, deleted: { id: 'a2', name: 'Beta' }, children: [], retiered: [] }]);
    a.env.dbWrite = async (url, opts = {}) => { a.did.sent.push([opts.method, url]); return /id=a2$/.test(url) ? answerOf(...nextA()) : answerOf(200, { success: true, deleted: { id: 'a1', name: 'Acme' }, children: [], retiered: [] }); };
    const delA = accountDelete({ ...a.env, deps: { opportunities: [] }, accounts: a.accts.v, setAccounts: a.accts.set });
    delA(['a2', 'a1']); await a.did.pending;
    assert.deepEqual(said(a.did), []);
    assert.equal(a.did.undo.label, '2 accounts', 'both in the Undo — the retried one\'s answer taken as the others\'');
});

test('§0.282 RUN accounts: one refused as merged is never put back, its words said, the list read again; the Undo of a mixed press reads it again too', async () => {
    const r = runAccounts([['DELETE', /id=a2$/, MERGED]]);
    r.del(['a2']); await r.did.pending;
    assert.ok(!r.accts.v.some((a) => a.id === 'a2'), 'never put back as live');
    assert.deepEqual(said(r.did), ['Account not deleted — “Ann” was merged into “Ann Kept” — nothing was deleted.']);
    assert.equal(r.did.reread, 1, 'the list read again');
    assert.equal(r.did.undo, null);
    const m = runAccounts([['DELETE', /id=a2$/, MERGED], ['DELETE', /id=a1$/, [200, { success: true, deleted: { id: 'a1', name: 'Acme' }, children: [], retiered: [] }]]]);
    m.del(['a1', 'a2']); await m.did.pending;
    assert.equal(m.did.sent.filter(([meth, u]) => meth === 'DELETE' && /id=a2$/.test(u)).length, 2, 'sent again once');
    assert.equal(m.did.reread, 1);
    await m.did.undo.restore();
    assert.equal(m.did.reread, 2, 'the Undo reads the list again');
});


test('§0.273 RUN contacts: one gone is off, unsaid, and out of the Undo — the Undo re-POSTs only what this press deleted', async () => {
    const r = runContacts([['DELETE', /id=c1$/, GONE]]);
    r.del(['c1', 'c2']); await r.did.pending;
    assert.deepEqual(r.contacts.v.map((c) => c.id), ['c3']);
    assert.deepEqual(said(r.did), []);
    assert.equal(r.did.undo.label, 'Contact "Bob"', 'the Undo names the one deleted');
    await r.did.undo.restore();
    const posts = r.did.sent.filter(([m]) => m === 'POST');
    assert.deepEqual(posts.map(([, , b]) => b.id), ['c2'], 'never the one another deleted');
    assert.deepEqual(r.contacts.v.map((c) => c.id).sort(), ['c2', 'c3']);
    const all = runContacts([['DELETE', /id=/, GONE]]);
    all.del(['c1']); await all.did.pending;
    assert.equal(all.did.undo, null, 'every one gone already: no Undo');
    assert.deepEqual(said(all.did), []);
    const plain = runContacts([['DELETE', /id=c1$/, NOT_FOUND]]);
    plain.del(['c1']); await plain.did.pending;
    assert.deepEqual(said(plain.did), ['Contact not deleted — Not found'], 'no code: the refusal, put back');
    assert.ok(plain.contacts.v.some((c) => c.id === 'c1'));
});

test('§0.273 RUN contacts: a Delete while their own Undo is out sends nothing and says so', async () => {
    const post = deferred();
    const r = runContacts([['POST', /contacts$/, post.p]]);
    r.del(['c1']); await r.did.pending;
    const undoing = r.did.undo.restore();
    await turns();
    const before = r.did.sent.length;
    r.del(['c1', 'c2']); await r.did.pending;
    assert.equal(r.did.sent.length, before, 'nothing sent');
    assert.deepEqual(said(r.did).slice(-1), ['Not deleted — "Ann" is still being restored by its Undo. Try again in a moment.']);
    post.resolve([201, {}]); await undoing;
});

// ── accounts ──
const ACCOUNT_NAMES = ['accounts', 'deps', 'keptInOrder', 'showBlockedDelete', 'isMergeArchived', 'showConfirm', 'requestOrg', 'stillOrg', 'setAccounts', 'dbWrite', 'undoOfDeletes', 'withTiers', 'setUndoToast', 'maybeSaid', 'softDelete', 'parentsFirst', 'withRows', 'loadAccounts', 'isRestoring', 'undoWhileOut', 'stillRestoringWords'];
const accountDelete = build('src/hooks/useAccounts.js', 'const handleDeleteAccounts = (ids, opts = {}) => {', '\n    const handleSaveAccount = async', ACCOUNT_NAMES);
test('§0.383 RUN accounts: two twins of an open deal\'s name ticked together — the first goes, the second is then the one account of the name and is kept, said in the confirm; only the first sent', async () => {
    const s = screen([['DELETE', /id=t1$/, [200, { success: true, deleted: { id: 't1', name: 'Zenith' }, children: [], retiered: [] }]]]);
    const accts = state([{ id: 't1', name: 'Zenith' }, { id: 't2', name: 'zenith ' }, { id: 'a2', name: 'Beta' }]);
    const del = accountDelete({ ...s.env, deps: { opportunities: [{ id: 'o1', opportunityName: 'Zenith renewal', account: 'Zenith', accountId: null, stage: 'Proposal' }] }, accounts: accts.v, setAccounts: accts.set });
    del(['t1', 't2']); await s.did.pending;
    assert.equal(s.did.confirms.length, 1);
    assert.match(s.did.confirms[0], /^Delete "Zenith"\?/, 'one account goes');
    assert.match(s.did.confirms[0], /Kept — open deals: zenith \.$/, 'the twin left keeps the deal, as the server will answer');
    assert.deepEqual(s.did.sent.filter(([m]) => m === 'DELETE').map(([, u]) => u), ['/.netlify/functions/accounts?id=t1'], 'never the second');
    assert.deepEqual(accts.v.map((a) => a.id).sort(), ['a2', 't2']);
    const one = screen([]);
    const solo = state([{ id: 't1', name: 'Zenith' }]);
    accountDelete({ ...one.env, deps: { opportunities: [{ id: 'o1', account: 'Zenith', accountId: null, stage: 'Proposal' }] }, accounts: solo.v, setAccounts: solo.set })(['t1']);
    assert.equal(one.did.blocked, true, 'the one account of the name: blocked, nothing confirmed');
    assert.equal(one.did.confirms.length, 0);
});

const runAccounts = (answers) => {
    const s = screen(answers);
    const accts = state([{ id: 'a1', name: 'Acme' }, { id: 'a2', name: 'Beta' }, { id: 'a1s', name: 'Acme Site', parentAccountId: 'a1', accountTier: 'site' }]);
    const del = accountDelete({ ...s.env, deps: { opportunities: [] }, accounts: accts.v, setAccounts: accts.set });
    return { ...s, accts, del };
};

test('§0.273 RUN accounts: one gone is off, unsaid, out of the Undo, and the list read again (its delete lifted its sub-accounts)', async () => {
    const r = runAccounts([['DELETE', /id=a1$/, GONE], ['DELETE', /id=a2$/, [200, { success: true, deleted: { id: 'a2', name: 'Beta' }, children: [], retiered: [] }]]]);
    r.del(['a1', 'a2']); await r.did.pending;
    assert.ok(!r.accts.v.some((a) => a.id === 'a1' || a.id === 'a2'), 'both off');
    assert.deepEqual(said(r.did), []);
    assert.equal(r.did.reread, 1, 'the list read again: the sub-accounts another delete lifted, as the server has them');
    assert.equal(r.did.undo.label, 'Account "Beta"', 'the Undo names only the one deleted');
    await r.did.undo.restore();
    assert.deepEqual(r.did.sent.filter(([m]) => m === 'POST').map(([, , b]) => b.id), ['a2'], 'never the one another deleted');
    assert.equal(r.did.reread, 2, 'the Undo ends with a read of its own: the press\'s read, answering after the Undo put its rows back, is overtaken (the review, §0.273)');
    const all = runAccounts([['DELETE', /id=/, GONE]]);
    all.del(['a2']); await all.did.pending;
    assert.equal(all.did.undo, null, 'every one gone already: no Undo, no "0 accounts" toast');
    assert.deepEqual(said(all.did), []);
    const plain = runAccounts([['DELETE', /id=a2$/, NOT_FOUND]]);
    plain.del(['a2']); await plain.did.pending;
    assert.deepEqual(said(plain.did), ['Account not deleted — Not found'], 'no code: the refusal, put back');
    assert.ok(plain.accts.v.some((a) => a.id === 'a2'));
    assert.equal(plain.did.reread, undefined, 'and no read again');
});

test('§0.273 RUN accounts: a Delete while their own Undo is out sends nothing and says so', async () => {
    const post = deferred();
    const r = runAccounts([['DELETE', /id=a2$/, [200, { success: true, deleted: { id: 'a2', name: 'Beta' }, children: [], retiered: [] }]], ['POST', /accounts$/, post.p]]);
    r.del(['a2']); await r.did.pending;
    const undoing = r.did.undo.restore();
    await turns();
    const before = r.did.sent.length;
    r.del(['a2']); await r.did.pending;
    assert.equal(r.did.sent.length, before, 'nothing sent');
    assert.deepEqual(said(r.did).slice(-1), ['Not deleted — "Beta" is still being restored by its Undo. Try again in a moment.']);
    post.resolve([201, { account: { id: 'a2', name: 'Beta' } }]); await undoing;
});

// ── the servers ──
test('§0.273 THE CLASS: each of the five DELETEs answers its 404 `gone`; no PUT 404 says it', () => {
    // Moved pin (§0.275): contacts, activities and tasks hand theirs to missedWrite as `gone` — the same answer.
    const del404 = "statusCode: 404, headers, body: JSON.stringify({ error: 'Not found', code: 'gone' })";
    // Moved in §0.282: accounts' second is now its claim's miss with the row gone (the post-batch 404 it made unreachable, removed).
    for (const [f, n] of [['accounts', 2], ['contacts', 1], ['opportunities', 1], ['activities', 1], ['tasks', 1]]) {
        const src = read(`netlify/functions/${f}.mjs`);
        const del = between(src, "if (event.httpMethod === 'DELETE') {", "return { statusCode: 405");
        assert.equal(del.split(del404).length - 1, n, `${f}: each DELETE 404 says gone`);
        assert.equal(src.split("code: 'gone'").length - 1, n, `${f}: only the DELETE's — a PUT's 404 is an edit of a row gone, never landed`);
        assert.ok(!/statusCode: 404, headers, body: JSON\.stringify\(\{ error: 'Not found' \}\)/.test(del), `${f}: no DELETE 404 left without its code`);
    }
    // A missing row reaches the accounts and deals 404 only for an Admin: assertOwnership answers null for it, and the
    // role gate stands between (a rep's is a 403, never read as gone). The order is load-bearing.
    for (const f of ['accounts', 'opportunities']) {
        const del = between(read(`netlify/functions/${f}.mjs`), "if (event.httpMethod === 'DELETE') {", 'return { statusCode: 405');
        // The single delete's own gate, after its owner check: the wipe above it holds one of the same words (§0.418).
        const own = del.indexOf('await assertOwnership({');
        const gate = del.indexOf("requireRole(auth, ['Admin'], headers);", own);
        assert.ok(own > 0 && gate > own && gate < del.indexOf("code: 'gone'"), `${f}: the Admin gate before the gone 404`);
    }
});

// ── every sender ──
test('§0.273 WIRING: every DELETE to the five CRM functions under src/ sends its id encoded', () => {
    const walk = (dir, out = []) => {
        for (const name of readdirSync(dir)) {
            const p = join(dir, name);
            if (statSync(p).isDirectory()) walk(p, out); else if (/\.(jsx?|mjs)$/.test(name)) out.push(p);
        }
        return out;
    };
    const sends = [], raw = [];
    for (const f of walk(fileURLToPath(new URL('src', ROOT)))) {
        for (const line of readFileSync(f, 'utf8').split('\n')) {
            if (!/functions\/(accounts|contacts|opportunities|activities|tasks)\?id=\$\{/.test(line) || !line.includes("method: 'DELETE'")) continue;
            sends.push(line.trim());
            if (!/\?id=\$\{encodeURIComponent\(/.test(line)) raw.push(`${f}: ${line.trim()}`);
        }
    }
    assert.equal(sends.length, 5, 'one sender each (tests/one-delete-path.test.mjs THE GUARD)');
    assert.deepEqual(raw, [], 'an id sent raw: a reserved character would ask for another id, and a live row would read as gone');
    // Each screen reads landed: the row off, kept out of the Undo.
    const hooks = {
        'src/hooks/useAccounts.js': 'if (!r.ok && r.landed) { goneBefore = true; continue; }',
        'src/hooks/useContacts.js': 'if (!r.ok && r.landed) { goneIds.push(c.id); continue; }',
        'src/hooks/useOpportunities.js': 'if (!r.ok && !r.landed) failed.push({ o, error: r.error, unknown: r.unknown });',
        'src/hooks/useActivities.js': 'if (!r.ok && r.landed) return;',
        'src/hooks/useTasks.js': 'if (!r.ok && r.landed) return;',
    };
    for (const [f, line] of Object.entries(hooks)) assert.ok(read(f).includes(line), `${f} reads landed`);
});

// ── §0.274: no org-wide clear from a contacts Delete ──
test('§0.274 RUN contacts: an Admin\'s Delete of every contact the list holds sends one DELETE per id — never the org-wide clear, which wiped contacts another tab added since', async () => {
    const r = runContacts([]);
    r.del(['c1', 'c2', 'c3'], { admin: true });   // what the tab sent an Admin's press with before §0.274: ignored now
    await r.did.pending;
    assert.deepEqual(r.did.sent.filter(([m]) => m === 'DELETE').map(([, u]) => u),
        ['/.netlify/functions/contacts?id=c1', '/.netlify/functions/contacts?id=c2', '/.netlify/functions/contacts?id=c3']);
    assert.ok(!r.did.sent.some(([, u]) => u.includes('clear=true')), 'no clear');
    assert.equal(r.did.undo.label, '3 contacts');
});

// ── §0.317 (Jeff, 1 Dec: "Yes, all three"): each Undo names the created date its delete answered ──
test('§0.317 RUN: a task\'s, an activity\'s and each contact\'s Undo re-posts the row marked a restore, naming the created date its own delete answered (as text) — none where the answer named none; never the row\'s own date', async () => {
    const STORED = '2025-01-02 03:04:05.678912';
    const posts = (did) => did.sent.filter(([m]) => m === 'POST').map(([, u, b]) => [u, b]);
    // a task
    let t = await runTask([['DELETE', /tasks\?id=/, [200, { success: true, createdAtText: STORED }]]]);
    t.del('id_t1'); await t.did.pending;
    await t.did.undo.restore();
    assert.deepEqual(posts(t.did), [['/.netlify/functions/tasks', { id: 'id_t1', title: 'Call Acme', restore: true, createdAtText: STORED }]]);
    t = await runTask([['DELETE', /tasks\?id=/, [200, { success: true }]]]);
    t.del('id_t1'); await t.did.pending;
    await t.did.undo.restore();
    assert.deepEqual(posts(t.did), [['/.netlify/functions/tasks', { id: 'id_t1', title: 'Call Acme', restore: true }]], 'an answer naming none: no date sent — the row dated the Undo');
    // an activity
    let a = await runAct([['DELETE', /activities\?id=/, [200, { success: true, createdAtText: STORED, dealScores: [] }]]]);
    a.del('id_a1'); await a.did.pending;
    await a.did.undo.restore();
    assert.deepEqual(posts(a.did), [['/.netlify/functions/activities', { id: 'id_a1', type: 'Call', restore: true, createdAtText: STORED }]]);
    a = await runAct([['DELETE', /activities\?id=/, [200, {}]]]);
    a.del('id_a1'); await a.did.pending;
    await a.did.undo.restore();
    assert.deepEqual(posts(a.did), [['/.netlify/functions/activities', { id: 'id_a1', type: 'Call', restore: true }]]);
    // contacts: each by its own delete's answer; one gone already is in no Undo
    const c = runContacts([['DELETE', /id=c1/, [200, { success: true, createdAtText: STORED }]], ['DELETE', /id=c2/, [200, { success: true, createdAtText: '2024-02-29 23:59:59' }]], ['DELETE', /id=c3/, GONE]]);
    c.del(['c1', 'c2', 'c3']); await c.did.pending;
    await c.did.undo.restore();
    assert.deepEqual(posts(c.did), [
        ['/.netlify/functions/contacts', { id: 'c1', firstName: 'Ann', restore: true, createdAtText: STORED }],
        ['/.netlify/functions/contacts', { id: 'c2', firstName: 'Bob', restore: true, createdAtText: '2024-02-29 23:59:59' }],
    ], 'each its own date; the one gone already not re-posted');
});

test('§0.389 RUN contacts: a contact deleted with the one it was merged into goes back marked merged away, after that one — each row shown as the server wrote it', async () => {
    // c1 merged into c2 in another tab: this screen's c1 carries no mark. Pressed first, refused, sent again once c2 is gone.
    const c = runContacts([]), drawn = [];
    const next = seq([409, MERGED[1]], [200, { success: true, mergeArchived: true, mergedIntoId: 'c2' }]);
    c.env.dbWrite = async (url, opts = {}) => {
        const body = opts.body ? JSON.parse(opts.body) : undefined;
        c.did.sent.push([opts.method, url, body]);
        if (opts.method === 'POST') return answerOf(201, { contact: { id: body.id, firstName: 'As stored', mergeArchived: body.mergeArchived === true } });
        return /id=c1$/.test(url) ? answerOf(...next()) : answerOf(200, { success: true, mergeArchived: false, mergedIntoId: null });
    };
    const del = contactDelete({ ...c.env, deps: { opportunities: [] }, contacts: c.contacts.v, setContacts: (f) => { c.contacts.set(f); drawn.push(c.contacts.v.find((r) => r.id === 'c1')); } });
    del(['c1', 'c2']); await c.did.pending;
    drawn.length = 0;
    await c.did.undo.restore();
    assert.deepEqual(c.did.sent.filter(([m]) => m === 'POST').map(([, , b]) => [b.id, b.mergeArchived, b.mergedIntoId]), [['c2', undefined, undefined], ['c1', true, 'c2']], 'REGRESSION: back live, or before the contact it was merged into');
    assert.ok(drawn.length > 1 && drawn.every((r) => r?.mergeArchived === true), 'never drawn as live while the Undo runs');
    assert.deepEqual(c.contacts.v.filter((r) => ['c1', 'c2'].includes(r.id)).map((r) => [r.id, r.firstName, r.mergeArchived]).sort(), [['c1', 'As stored', true], ['c2', 'As stored', false]]);
});

test('§0.317 RUN contacts: one refused as merged into a contact the same press deleted, sent again and deleted — its Undo names the created date its SECOND delete answered, each row its own', async () => {
    const c = runContacts([]);
    const next = seq([409, MERGED[1]], [200, { success: true, createdAtText: '2023-05-06 07:08:09.1' }]);
    c.env.dbWrite = async (url, opts = {}) => {
        c.did.sent.push([opts.method, url, opts.body ? JSON.parse(opts.body) : undefined]);
        if (opts.method === 'POST') return answerOf(201, {});
        return /id=c1$/.test(url) ? answerOf(...next()) : answerOf(200, { success: true, createdAtText: '2024-02-29 23:59:59' });
    };
    const del = contactDelete({ ...c.env, deps: { opportunities: [] }, contacts: c.contacts.v, setContacts: c.contacts.set });
    del(['c1', 'c2']); await c.did.pending;
    assert.equal(c.did.undo.label, '2 contacts');
    await c.did.undo.restore();
    assert.deepEqual(c.did.sent.filter(([m]) => m === 'POST').map(([, , b]) => [b.id, b.createdAtText]),
        [['c1', '2023-05-06 07:08:09.1'], ['c2', '2024-02-29 23:59:59']], "the retried one's own second answer; never the first refusal's, never another row's");
});
