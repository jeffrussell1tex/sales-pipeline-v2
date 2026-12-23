// THE GUARD: a restored backup's rows, as the app holds them (state §0.435, guide §18b248; Jeff, 15 Dec, Q83: "A"): what names a
// record merged into another since names that one, an account under a merged-away parent is placed again, an owner who is no
// member is cleared, a deal lands without a value the app cannot read, a list given as text is read as a list, a row with no
// id is refused, and rows whose insert's answer was lost are known for the restore's. The rules are run here on made-up rows,
// the handler on the gate engine; against the database: tests/integration/restore-merged.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROOT, ask, load } from './gates/engine.mjs';

const at = (p) => import(new URL(p, ROOT).href);
const { survivorsOf, linksFollowed, parentsFollowed, followedWords, atTopWords } = await at('src/utils/restoredLinks.js');
const { restoredDeal, dealLeftOut, dealsLeftOutWords, isNoteEntry } = await at('src/utils/restoredDeal.js');
const { ownersOffWords } = await at('src/utils/backupRestore.js');
const L = await at('netlify/functions/_links.mjs');
const schema = await at('db/schema.js');
const G = globalThis.__gates;
const backup = await load('backup');

const ACCOUNTS = [
    { id: 'kept', name: 'Kept Co', accountTier: 'account', parentAccountId: null },
    { id: 'mid', name: 'Mid Co', accountTier: 'account', mergeArchived: true, mergedIntoId: 'kept' },
    { id: 'old', name: 'Old Co', accountTier: 'account', mergeArchived: true, mergedIntoId: 'mid' },
    { id: 'site', name: 'A Site', accountTier: 'site', parentAccountId: 'kept' },
    { id: 'oldsite', name: 'Old site', accountTier: 'account', mergeArchived: true, mergedIntoId: 'site' },
    { id: 'lost', name: 'Lost', accountTier: 'account', mergeArchived: true, mergedIntoId: null },
    { id: 'loopa', name: 'La', mergeArchived: true, mergedIntoId: 'loopb' }, { id: 'loopb', name: 'Lb', mergeArchived: true, mergedIntoId: 'loopa' },
];
const CONTACTS = [
    { id: 'ann', firstName: 'Ann', lastName: 'Lee', title: 'VP' },
    { id: 'annie', firstName: 'Annie', lastName: 'Lee', mergeArchived: true, mergedIntoId: 'ann' },
    { id: 'bo', firstName: 'Bo', lastName: 'Day' },
];
const follow = (landed) => linksFollowed({ landed, accounts: ACCOUNTS, contacts: CONTACTS });
const now = (table, row) => follow({ [table]: [row] })[table][0]?.new;

test('RM1 the record a merged-away one stands for: through each merge, none for one that leads to none or round a loop', () => {
    const live = survivorsOf(ACCOUNTS);
    assert.deepEqual([...live].map(([id, r]) => [id, r.id]), [['mid', 'kept'], ['old', 'kept'], ['oldsite', 'site']]);
});

test('RM2 a deal: its account by id and name, its people with their text, each once; one merged into a site stands above it, the site its Site Name', () => {
    assert.deepEqual(now('opportunities', { id: 'd', accountId: 'old', account: 'Old Co', contactIds: ['bo', 'annie'], contacts: 'Bo Day, Annie Lee' }),
        { accountId: 'kept', account: 'Kept Co', contactIds: ['bo', 'ann'], contacts: 'Bo Day, Ann Lee (VP)' });
    assert.deepEqual(now('opportunities', { id: 'd', accountId: 'oldsite', account: 'Old site', contactIds: ['annie', 'ann'], contacts: 'Annie Lee, Ann Lee (VP)' }),
        { accountId: 'kept', account: 'Kept Co', site: 'A Site', contactIds: ['ann'], contacts: 'Ann Lee (VP)' }, 'REGRESSION: the deal stayed on the account merged away');
    const deal = (accounts, row) => linksFollowed({ landed: { opportunities: [{ id: 'd', ...row }] }, accounts, contacts: [] }).opportunities[0]?.new;
    const site = (parentAccountId) => [...ACCOUNTS.filter((a) => a.id !== 'site'), { id: 'site', name: 'A Site', accountTier: 'site', parentAccountId }];
    assert.deepEqual(deal(site('mid'), { accountId: 'oldsite', account: 'Old site' }), { accountId: 'kept', account: 'Kept Co', site: 'A Site' }, 'above it one merged away: the one kept');
    assert.deepEqual(deal(site('lost'), { accountId: 'oldsite', account: 'Old site' }), { accountId: 'site', account: 'A Site' }, 'no live account above it: the site, as the merge leaves it');
    // The merged-away one is read by its own name, whoever else has it.
    assert.equal(linksFollowed({ landed: { opportunities: [{ id: 'd', accountId: null, contactIds: ['annie'], contacts: 'Annie Lee' }] }, accounts: [], contacts: [...CONTACTS, { id: 'other', firstName: 'Annie', lastName: 'Lee' }] }).opportunities[0].new.contacts, 'Ann Lee (VP)', 'REGRESSION: a second person stands in the deal');
    // With no id, its name: one only merged-away accounts have, all of them one record now.
    assert.deepEqual(deal(ACCOUNTS, { accountId: null, account: 'Old Co' }), { account: 'Kept Co' });
    assert.deepEqual(deal(ACCOUNTS, { accountId: null, account: 'Old site' }), { accountId: 'kept', account: 'Kept Co', site: 'A Site' });
    for (const other of [{ id: 'n', name: 'Old Co' }, { id: 'n', name: 'Old Co', mergeArchived: true, mergedIntoId: 'site' }]) {
        assert.equal(deal([...ACCOUNTS, other], { accountId: null, account: 'Old Co' }), undefined, 'a name a live account has, or of two merged into two');
        assert.equal(deal([other, ...ACCOUNTS], { accountId: null, account: 'Old Co' }), undefined);
    }
    assert.deepEqual(deal([...ACCOUNTS, { id: 'n', name: 'Old Co', mergeArchived: true, mergedIntoId: 'kept' }], { accountId: null, account: 'Old Co' }), { account: 'Kept Co' }, 'two merged into one');
    assert.equal(deal(ACCOUNTS, { accountId: 'kept', account: 'Old Co' }), undefined, 'its id is its account');
    const wasOn = linksFollowed({ landed: { opportunities: [{ id: 'd', accountId: null, account: 'Old Co' }], contacts: [{ id: 'c', accountId: null, company: 'Old Co' }] }, accounts: ACCOUNTS, contacts: [], hadAccount: new Set(['d', 'c']) });
    assert.deepEqual([wasOn.opportunities, wasOn.contacts], [[], []], 'REGRESSION: one whose own account was deleted was given to another by its name');
    assert.deepEqual(follow({ opportunities: [{ id: 'd', accountId: 'kept', account: 'Kept Co', contactIds: ['bo'], contacts: 'Bo Day' }, { id: 'e', accountId: 'lost', account: 'Lost', contactIds: null }] }).opportunities, [], 'nothing to move: nothing written');
});

test("RM3 a contact's company and org chart, a task's chips, an activity's list, a job's account", () => {
    assert.deepEqual(now('contacts', { id: 'c', accountId: 'mid', company: 'Mid Co', managers: [{ id: 'annie', name: 'Annie Lee' }, { id: 'ann', name: 'Ann Lee' }], directReports: ['annie', 'bo'] }),
        { accountId: 'kept', company: 'Kept Co', managers: [{ id: 'ann', name: 'Ann Lee' }], directReports: ['ann', 'bo'] });
    assert.deepEqual(now('contacts', { id: 'c', accountId: null, company: 'Mid Co' }), { company: 'Kept Co' });
    assert.deepEqual(now('contacts', { id: 'ann', accountId: null, managers: [{ id: 'annie', name: 'Annie Lee' }], directReports: null }), { managers: [] }, 'no one is their own manager');
    const t = now('tasks', { id: 't', accountId: 'old', contactId: 'annie', contacts: [{ id: 'annie', name: 'Annie Lee', primary: true }] });
    assert.deepEqual([t.accountId, t.contactId, t.contacts.map((c) => [c.id, c.name, c.primary])], ['kept', 'ann', [['ann', 'Ann Lee', true]]]);
    const a = now('activities', { id: 'a', accountId: null, contactId: 'annie', contactIds: ['annie', 'ann', 'bo'] });
    assert.deepEqual([a.contactId, a.contactIds, 'accountId' in a], ['ann', ['ann', 'bo'], false]);
    // Named in the list alone, with no one contact or another one.
    for (const contactId of [null, 'bo']) {
        assert.deepEqual(now('tasks', { id: 't', contactId, contacts: [{ id: 'bo', name: 'Bo Day' }, { id: 'annie', name: 'Annie Lee' }] })?.contacts?.map((c) => c.id), ['bo', 'ann'], `REGRESSION: a task's second person stayed merged away (${contactId})`);
        assert.deepEqual(now('activities', { id: 'a', contactId, contactIds: ['bo', 'annie'] })?.contactIds, ['bo', 'ann']);
    }
    const move = follow({ jobs: [{ id: 'j', accountId: 'old' }] }).jobs[0];
    assert.deepEqual(move, { id: 'j', old: { accountId: 'old' }, new: { accountId: 'kept' } }, 'only what changes, with what was read');
});

test('RM4 an account under a merged-away parent: under the one kept where the rule lets it, else at the top, what is under it with it', () => {
    const rows = [...ACCOUNTS,
        { id: 'k1', name: 'K1', accountTier: 'site', parentAccountId: 'old' }, { id: 'k2', name: 'K2', accountTier: 'business_unit', parentAccountId: 'oldsite' },
        { id: 'k3', name: 'K3', accountTier: 'site', parentAccountId: 'k2' }, { id: 'k4', name: 'K4', accountTier: 'site', parentAccountId: 'old', mergeArchived: true, mergedIntoId: 'kept' },
        { id: 'k5', name: 'K5', accountTier: 'site', parentAccountId: 'lost' }, { id: 'here', name: 'Here', accountTier: 'site', parentAccountId: 'old' }];
    const p = parentsFollowed(rows, ['k1', 'k2', 'k3', 'k4', 'k5']);
    assert.deepEqual([p.under, p.atTop], [1, 2]);
    const w = Object.fromEntries(p.writes.map((x) => [x.id, x.new]));
    assert.deepEqual(w.k1, { parentAccountId: 'kept' });
    assert.deepEqual([w.k2, w.k5].map((x) => [x.parentAccountId, x.accountTier]), [[null, 'account'], [null, 'account']]);
    assert.ok(!('k3' in w) && !('k4' in w) && !('here' in w), 'one under a live parent, one merged away itself and one not restored: as they are');
    // A unit under one merged into a unit would be a site there, one the restore made: at the top, an account.
    const unit = parentsFollowed([{ id: 'top', name: 'Top', accountTier: 'account' }, { id: 'bu', name: 'BU', accountTier: 'business_unit', parentAccountId: 'top' },
        { id: 'gone', name: 'Gone', accountTier: 'account', mergeArchived: true, mergedIntoId: 'bu' }, { id: 'k', name: 'K', accountTier: 'business_unit', parentAccountId: 'gone' }], ['k']);
    assert.deepEqual([unit.writes[0].new, unit.under, unit.atTop], [{ parentAccountId: null, accountTier: 'account' }, 0, 1], 'REGRESSION: a restored unit became a site under its deals');
    // Its parent was merged into the account itself: it stands where that parent stood (the review of §0.435).
    const own = (unit) => parentsFollowed([{ id: 'g', name: 'Group', accountTier: 'account' }, { id: 'gone', name: 'Gone', accountTier: 'account', mergeArchived: true, mergedIntoId: 'g' },
        { id: 'u', name: 'Unit', accountTier: 'business_unit', mergeArchived: true, mergedIntoId: 'x', ...unit }, { id: 'x', name: 'X', accountTier: 'site', parentAccountId: 'u' }], ['x']);
    assert.deepEqual(own({ parentAccountId: 'g' }), { writes: [{ id: 'x', old: { parentAccountId: 'u' }, new: { parentAccountId: 'g' } }], under: 1, atTop: 0 });
    assert.equal(own({ parentAccountId: 'gone' }).writes[0].new.parentAccountId, 'g');
    assert.deepEqual(own({ parentAccountId: null }).writes[0].new, { parentAccountId: null, accountTier: 'account' });
    assert.equal(own({ parentAccountId: 'x' }).atTop, 1, 'a loop ends');
    assert.deepEqual(parentsFollowed(ACCOUNTS, ['kept', 'nothere']), { writes: [], under: 0, atTop: 0 });
});

test('RM5 a deal lands without what the app cannot read, and says it did', () => {
    const NOTE = { id: 'n', text: 'Hi', author: 'Ann', authorId: null, timestamp: '2026-12-01T10:00:00.000Z', mentions: [] };
    const read = (row) => { const r = restoredDeal({ id: 'd', ...row }); return [r.probability, r.forecastCategory, r.comments, dealLeftOut(row)]; };
    assert.deepEqual(read({ probability: 45.5, forecastCategory: 'Best Case', comments: [NOTE, 'x', { id: ' ', text: 'a' }, { id: 'm', text: ' ' }] }), [null, 'best_case', [NOTE], true]);
    assert.deepEqual(read({ probability: 900 }), [null, undefined, undefined, true]);
    assert.deepEqual(read({ forecastCategory: 'someday' }), [undefined, null, undefined, true]);
    assert.deepEqual(read({ comments: 'junk' }), [undefined, undefined, [], true]);
    assert.deepEqual(read({ probability: 40, forecastCategory: 'commit', comments: [NOTE] }), [40, 'commit', [NOTE], false]);
    assert.deepEqual(read({ probability: null, forecastCategory: null, comments: null }), [null, null, [], false], 'none is none, nothing left out');
    assert.deepEqual(['comments', 'probability', 'forecastCategory'].filter((k) => k in restoredDeal({ id: 'd' })), [], 'a file without a key gives none');
    assert.equal(restoredDeal(null), null);
    // Its histories entry by entry, its close as the app spells it, no score of the file's (dealHistory.js restoredHistories).
    const STAGE = { stage: 'Discovery', date: '2026-12-01', prevStage: 'Qualification', author: 'Ann', timestamp: '2026-12-01T10:00:00.000Z' };
    const landed = restoredDeal({ id: 'd', stage: 'closed won', dealScore: 99, stageHistory: ['junk', STAGE], closeDateHistory: ['junk'] });
    assert.deepEqual([landed.stage, 'dealScore' in landed, landed.stageHistory, landed.closeDateHistory], ['Closed Won', false, [STAGE], []], 'REGRESSION: the file\'s histories, score or spelling landed');
    assert.ok(isNoteEntry({ ...NOTE, author: 'x'.repeat(255) }), 'a name as long as a member may have');
    for (const bad of [{ mentions: 'x' }, { timestamp: 5 }, { author: 7 }, { authorId: 'user_clerk' }]) assert.equal(isNoteEntry({ ...NOTE, ...bad }), false, JSON.stringify(bad));
});

test('RM6 the words, one and many', () => {
    assert.equal(followedWords(1), '1 restored record named an account or a contact merged into another since — it names the one it was merged into now.');
    assert.equal(followedWords(2), '2 restored records named an account or a contact merged into another since — each names the one it was merged into now.');
    assert.equal(atTopWords(1), "1 restored account stood under an account merged away since, and can't stand under the one it was merged into — it is at the top level now.");
    assert.equal(dealsLeftOutWords(1), '1 restored deal held a probability, a forecast category or a team note this app cannot read — it was left out, and the deal restored without it.');
});

test("RM15 an activity's and a task's one contact, cleared, is its list's primary or first again: this org's cleared rows alone; none cleared, none asked — RUN", async () => {
    const run = async (cleared) => {
        G.ops = []; G.sql = true;
        G.rows = (op) => (op.fields && 'n' in op.fields ? [{ n: 0 }] : op.fields && 'strays' in op.fields ? [{ strays: 0 }] : op.kind === 'update' && 'contactId' in op.given && op.given.contactId === null ? cleared.map((id) => ({ id })) : []);
        try { return await L.clearStrayLinks('org_a', new Map([[schema.activities, ['a1', 'a2']], [schema.tasks, ['t1']]])); } finally { G.sql = false; }
    };
    assert.deepEqual((await run(['r1'])).failed, []);
    const ops = G.ops.filter((o) => o.kind === 'update' && o.given.contactId).map((o) => [o.table, o.sql()]);
    assert.deepEqual(ops.map(([t]) => t), ['activities', 'tasks']);
    assert.match(ops[0][1].text, /set "contact_id" = \(SELECT nullif\(.* FROM jsonb_array_elements\("activities"\."contact_ids"\) .*ORDER BY coalesce\(x\.e ->> 'primary', ''\) = 'true' DESC, x\.i LIMIT 1\) where \("activities"\."org_id" = \$\d+ and "activities"\."id" in \(\$\d+\) and /);
    assert.deepEqual(ops[0][1].params.slice(-2), ['org_a', 'r1']);
    const lists = G.ops.findLastIndex((o) => o.fields && 'strays' in o.fields);
    assert.ok(lists >= 0 && lists < G.ops.findIndex((o) => o.kind === 'update' && o.given.contactId), 'once the lists are cleared');
    await run([]);
    assert.equal(G.ops.filter((o) => o.kind === 'update' && o.given.contactId).length, 0);
    // A list whose own clean-up failed may hold the id just cleared: it gives none back.
    G.ops = []; G.sql = true;
    G.rows = (op) => { if (op.table === 'activities' && op.fields && 'strays' in op.fields) throw new Error('no'); return op.fields && 'n' in op.fields ? [{ n: 1 }] : op.fields && 'strays' in op.fields ? [{ strays: 0 }] : op.kind === 'update' && op.given.contactId === null ? [{ id: 'r1' }] : []; };
    try { assert.deepEqual((await L.clearStrayLinks('org_a', new Map([[schema.activities, ['a1']], [schema.tasks, ['t1']]]))).failed, ['activities.contactIds']); } finally { G.sql = false; }
    assert.deepEqual(G.ops.filter((o) => o.kind === 'update' && o.given.contactId).map((o) => o.table), ['tasks'], 'REGRESSION: the stray id was written back');
});

// ── the handler, on the gate engine ────────────────────────────────────────────────────────────────────────────────────
// An insert answers the ids it was given, a count of strays none; every other read what `rows` says, else none.
const restore = async (entities, rows = () => null, status = 200) => {
    let res;
    G.sql = true;
    await ask(async (e, c) => (res = await backup(e, c)), 'backup', { method: 'PATCH', qs: {}, body: { schema: '2.0', orgId: 'org_a', entities },
        rows: (op) => rows(op) ?? (op.kind === 'insert' ? [].concat(op.given || []).map((r) => ({ id: r.id })) : op.fields && 'strays' in op.fields ? [{ strays: 0 }] : []) }, 'Admin');
    G.sql = false;
    assert.equal(res.statusCode, status, res.body);
    return JSON.parse(res.body);
};
const sent = (table) => G.ops.filter((o) => o.kind === 'insert' && o.table === table).flatMap((o) => [].concat(o.given));
const importRow = () => G.ops.findLast((o) => o.kind === 'update' && o.table === 'backups').given;
const audit = () => G.ops.find((o) => o.kind === 'insert' && o.table === 'audit_log' && o.given?.action === 'backup.restored').given.detail;

test('RM7 lists are sent as lists, given as lists or as text — before the erasure reads them; text that is no list stays text — RUN', async () => {
    const r = await restore({
        activities: [{ id: 'a1', type: 'Email', emailTo: JSON.stringify(['gone@example.com']) }],
        settings: [{ id: 'x', extra: JSON.stringify({ dispatchLicenses: ['One'] }) }],
        dispatch: { technicians: [{ id: 't1', firstName: 'T', skills: ['hvac'], workingHours: { mon: 1 } }, { id: 't2', firstName: 'U', skills: '["hvac"]', certifications: 'EPA', notes: '["a note"]' }] },
    }, (op) => (op.table === 'dsr_queue' ? [{ subject: 'gone@example.com', type: 'erasure', status: 'completed' }] : null));
    const [t1, t2] = sent('dispatch_technicians');
    assert.deepEqual([t1.skills, t1.workingHours, t2.skills, t2.certifications, t2.notes], [['hvac'], { mon: 1 }, ['hvac'], 'EPA', '["a note"]'], 'REGRESSION: a list was stored as its text');
    assert.deepEqual(sent('settings')[0].extra.dispatchLicenses, ['One']);
    assert.ok(!JSON.stringify(sent('activities')).includes('gone@example.com'), 'REGRESSION: an erased address given as text went back in');
    assert.deepEqual(r.errors, []);
});

test('RM8 a row with no id is refused and said, none sent — RUN', async () => {
    const r = await restore({ contacts: [{ id: '', firstName: 'A' }, { firstName: 'B' }, { id: 7, firstName: 'C' }, { id: 'c1', firstName: 'D' }], leads: [{ id: ' ', firstName: 'L' }] });
    assert.deepEqual([sent('contacts').map((c) => c.id), sent('leads')], [['c1'], []]);
    assert.equal(r.imported, 1);
    assert.equal(r.errors.length, 2);
    assert.match(r.errors[0], /^contacts: 3 records could not be restored/);
});

test("RM9 an insert whose answer was lost: the rows it wrote are counted, cleaned and scored as the restore's; one here before is not — RUN", async () => {
    const lost = (written) => {
        let tried = false;
        return (op) => {
            if (op.table !== 'opportunities') return null;
            if (op.kind === 'insert') { tried = true; if ([].concat(op.given).length > 1) throw new Error('fetch failed'); return [].concat(op.given).filter((r) => r.id === 'd1' && written.includes('d1')).map((r) => ({ id: r.id })); }
            if (op.kind === 'select' && op.fields && Object.keys(op.fields).join() === 'id') return (tried ? written : ['d_here']).filter((id) => op.sql().params.includes(id)).map((id) => ({ id }));
            return null;
        };
    };
    const deals = ['d1', 'd2', 'd_here'].map((id) => ({ id, opportunityName: id, stage: 'Discovery', probability: id === 'd_here' ? 40 : 900 }));
    const r = await restore({ opportunities: deals }, lost(['d1', 'd2', 'd_here']));
    assert.deepEqual([r.imported, r.unreached, r.errors], [2, 0, []], 'REGRESSION: one was said to be already here — and the one an answer named is counted once');
    assert.ok(r.notes.includes(dealsLeftOutWords(2)), 'and they are read as restored');
    assert.match(audit(), /2 deals with a value left out/);
    const cleaned = G.ops.findIndex((o) => o.kind === 'update' && o.table === 'opportunities' && o.given.ownerId === null);
    assert.ok(cleaned >= 0 && G.ops.findLastIndex((o) => o.kind === 'select' && o.table === 'opportunities' && !(o.fields && Object.keys(o.fields).join() === 'id')) > cleaned, "and the org's deals are read to be scored, last");
    const owners = G.ops.find((o) => o.kind === 'update' && o.table === 'opportunities' && o.given.ownerId === null).sql();
    assert.ok(owners.params.includes('d1') && owners.params.includes('d2') && !owners.params.includes('d_here'), 'only what this restore wrote is cleaned');
    const twice = await restore({ opportunities: [deals[1], deals[1]] }, lost(['d2']));
    assert.deepEqual([twice.imported, twice.notes.filter((n) => /already/.test(n)).length], [1, 1], 'REGRESSION: a row the file holds twice was counted twice');
    const none = await restore({ opportunities: deals }, lost(['d_here']));
    assert.equal(none.imported, 0, 'nothing written: nothing counted');
    const calm = await restore({ opportunities: deals });
    assert.equal(calm.imported, 3);
    assert.equal(G.ops.filter((o) => o.kind === 'select' && o.table === 'opportunities' && o.fields && Object.keys(o.fields).join() === 'id' && / in \(/.test(o.sql().text)).length, 1, 'every answer came: not read again');
});

test("RM9b a call timed out while its answer was read carries the number 23: no answer, never the database's refusal of the row — RUN", async () => {
    const late = Object.assign(new Error('Failed query'), { cause: new DOMException('timed out', 'TimeoutError') });
    assert.equal(late.cause.code, 23, 'the number a Postgres code of class 23 starts with');
    const file = { leads: [{ id: 'l1', firstName: 'A' }] };
    const r = await restore(file, (op) => { if (op.table === 'leads' && op.kind === 'insert') throw late; return null; }, 500);
    assert.deepEqual([r.unreached, r.errors.filter((e) => /^leads:/.test(e))], [1, []], 'REGRESSION: it was called the file\'s fault');
    const refused = await restore(file, (op) => { if (op.table === 'leads' && op.kind === 'insert') throw Object.assign(new Error('x'), { cause: { code: '23502' } }); return null; }, 500);
    assert.deepEqual([refused.unreached, refused.errors.length], [0, 1]);
});

test("RM11b the file's members the restore did not reach keep what is theirs, so the file restored again finds them; any other owner is cleared — RUN", async () => {
    const file = { users: [{ id: 'usr_x', name: 'Xan', email: 'x@itest.invalid' }, { id: 'usr_y', name: 'Yve', email: 'y@itest.invalid' }], contacts: [{ id: 'c1', firstName: 'A', ownerId: 'usr_x' }] };
    const cleared = () => G.ops.find((o) => o.kind === 'update' && o.given?.ownerId === null).sql();
    const SAID = /^owners: what the members not restored own still names them/;
    const deaf = await restore(file, (op) => { if (op.table !== 'users' || op.kind !== 'insert') return null; const rows = [].concat(op.given); if (rows.some((r) => r.id === 'usr_x')) throw new Error('timeout'); return rows.map((r) => ({ id: r.id })); });
    assert.match(cleared().text, /"contacts"\."owner_id" not in \(\$\d+\)/);
    assert.ok(cleared().params.includes('usr_x') && !cleared().params.includes('usr_y'), 'REGRESSION: the owner was erased, and no later restore put it back');
    assert.ok(deaf.errors.some((e) => SAID.test(e)), JSON.stringify(deaf.errors));
    // One that is here after all is not waited for, and not said so.
    const landed = await restore(file, (op) => { if (op.table !== 'users') return null; if (op.kind === 'insert') throw new Error('timeout'); return op.kind === 'select' && op.fields && Object.keys(op.fields).join() === 'id' ? ['usr_x', 'usr_y'].filter((id) => op.sql().params.includes(id)).map((id) => ({ id })) : null; });
    assert.ok(!landed.errors.some((e) => SAID.test(e)) && !/ not in \(/.test(cleared().text), JSON.stringify(landed.errors));
    const unread = await restore(file, (op) => { if (op.table === 'users' && op.kind === 'select' && op.fields && 'name' in op.fields) throw new Error('no'); return null; });
    assert.ok(unread.errors.some((e) => /^users: not restored/.test(e)), JSON.stringify(unread.errors));
    assert.ok(cleared().params.includes('usr_x') && cleared().params.includes('usr_y'));
    const calm = await restore(file);
    assert.ok(!/ not in \(/.test(cleared().text) && !calm.errors.some((e) => SAID.test(e)), 'every member settled');
});

test('RM10 rows that never got an answer and are not here are said not reached; a read that fails changes nothing — RUN', async () => {
    const deaf = (readFails) => (op) => {
        if (op.table !== 'leads') return null;
        if (op.kind === 'insert') throw new Error('fetch failed');
        if (readFails && op.kind === 'select') throw new Error('the read failed');
        return op.kind === 'select' && op.sql().params.includes('l1') && G.ops.some((o) => o.kind === 'insert' && o.table === 'leads') ? [{ id: 'l1' }] : null;
    };
    const leads = ['l1', 'l2', 'l3'].map((id) => ({ id, firstName: id }));
    const some = await restore({ leads }, deaf(false));
    assert.deepEqual([some.imported, some.unreached], [1, 2]);
    const r = await restore({ leads }, deaf(true), 500);
    assert.deepEqual([r.imported, r.unreached], [0, 3], 'the counts as the answers gave them');
});

test("RM11 owners: this org's restored rows whose owner no member of this org is, their owner alone cleared; said and logged; a failure said — RUN", async () => {
    const rows = (fail) => (op) => {
        if (op.kind !== 'update' || op.given?.ownerId !== null) return null;
        if (fail) throw new Error('no');
        return op.table === 'contacts' ? [{ id: 'c1' }] : op.table === 'tasks' ? [{ id: 't1' }] : [];
    };
    const file = { contacts: [{ id: 'c1', firstName: 'A', ownerId: 'usr_x' }], tasks: [{ id: 't1', title: 'T', ownerId: 'usr_x' }] };
    const r = await restore(file, rows(false));
    assert.ok(r.notes.includes(ownersOffWords(2)), JSON.stringify(r));
    assert.match(audit(), /2 records with an owner not in this org, unassigned/);
    const ops = G.ops.filter((o) => o.kind === 'update' && o.given?.ownerId === null);
    assert.deepEqual(ops.map((o) => [o.table, Object.keys(o.given)]), [['contacts', ['ownerId']], ['tasks', ['ownerId']]]);
    const OWNED = ['opportunities', 'accounts', 'contacts', 'leads', 'tasks', 'activities'];
    await restore(Object.fromEntries(OWNED.map((k) => [k, [{ id: `${k}_1`, ownerId: 'usr_x' }]])));
    assert.deepEqual(G.ops.filter((o) => o.kind === 'update' && o.given && 'ownerId' in o.given && Object.keys(o.given).length === 1).map((o) => o.table).sort(), [...OWNED].sort(), 'REGRESSION: an owned table left with an owner no one is');
    const q = ops[0].sql();
    assert.match(q.text, /where \("contacts"\."org_id" = \$2 and "contacts"\."id" in \(\$3\) and "contacts"\."owner_id" is not null and NOT EXISTS \(\(?select 1 from "users" where \("users"\."org_id" = \$4 and "users"\."id" = "contacts"\."owner_id"\)\)?\)\)/);
    assert.deepEqual(q.params, [null, 'org_a', 'c1', 'org_a']);
    const failed = await restore(file, rows(true));
    assert.ok(failed.errors.includes('owners: not checked on contacts, tasks — the restore stands, each owner there as the file had it.'), JSON.stringify(failed.errors));
    const half = await restore(file, (op) => { if (op.table === 'tasks' && op.kind === 'update' && op.given?.ownerId === null) throw new Error('no'); return rows(false)(op); });
    assert.ok(half.notes.includes(ownersOffWords(1)) && half.errors.some((e) => /^owners: not checked on tasks/.test(e)), 'REGRESSION: owners cleared before a failure were not said');
    assert.equal(importRow().status, 'partial');
});

test("RM12 followMerged reads this org alone, writes only what still stands as read, the accounts under the tree lock; none merged, nothing more read — RUN", async () => {
    const run = async (restored, tables, fails, gone) => {
        G.ops = []; G.sql = true;
        G.rows = (op) => { if (op.kind === 'update' && op.table === fails) throw new Error('no'); return answer(op, tables); };
        const answer = (op) => (op.kind === 'update' ? (gone && op.sql().params.includes(gone) ? [] : [{ id: 'x' }]) : (tables[op.table] || []).filter((r) => !/merge_archived" = /.test(op.sql().text) || r.mergeArchived));
        try { return await L.followMerged('org_a', new Map(restored)); } finally { G.sql = false; }
    };
    const db = { accounts: [...ACCOUNTS, { id: 'k1', name: 'K1', accountTier: 'site', parentAccountId: 'old' }], contacts: CONTACTS,
        opportunities: [{ id: 'd', accountId: 'old', account: 'Old Co', contactIds: ['annie'], contacts: 'Annie Lee' }] };
    const got = await run([[schema.opportunities, ['d']], [schema.accounts, ['k1']]], db);
    assert.deepEqual(got, { followed: 2, atTop: 0, failed: false });
    for (const o of G.ops.filter((x) => x.sql && x.kind !== 'execute')) assert.ok(o.sql().params.includes('org_a'), o.sql().text);
    const deal = G.ops.find((o) => o.kind === 'update' && o.table === 'opportunities').sql();
    assert.match(deal.text, /where \("opportunities"\."org_id" = \$\d+ and "opportunities"\."id" = \$\d+ and "opportunities"\."account_id" = \$\d+ and "opportunities"\."account" = \$\d+ and coalesce\("opportunities"\."contact_ids", 'null'::jsonb\) = \$\d+::jsonb and "opportunities"\."contacts" = \$\d+\)/);
    const batch = G.ops.filter((o) => o.kind === 'batch')[0].list;
    assert.ok(batch.length >= 3 && batch.at(-1)?.table === 'accounts' && batch.at(-1).kind === 'update', "the tree's lock and check open the accounts' batch");
    // Every table whose rows name one: each is read and written.
    const each = { contacts: [{ id: 'c9', accountId: 'old', company: 'Old Co' }], opportunities: db.opportunities, tasks: [{ id: 't', accountId: 'old' }], activities: [{ id: 'a', accountId: 'old' }], dispatch_jobs: [{ id: 'j', accountId: 'old' }] };
    const restoredAll = [[schema.contacts, ['c9']], [schema.opportunities, ['d']], [schema.tasks, ['t']], [schema.activities, ['a']], [schema.dispatchJobs, ['j']]];
    const all = await run(restoredAll, { ...db, ...each, contacts: [...each.contacts, ...CONTACTS] });
    assert.deepEqual([all.followed, G.ops.filter((o) => o.kind === 'update').map((o) => o.table).sort()], [5, Object.keys(each).sort()], 'REGRESSION: a table is not followed');
    // More rows than one batch; one changed meanwhile is written by no one and not counted.
    const many = Array.from({ length: 51 }, (_, i) => ({ id: `j${i}`, accountId: 'old' }));
    const last = await run([[schema.dispatchJobs, many.map((j) => j.id)]], { ...db, dispatch_jobs: many }, null, 'j7');
    assert.deepEqual([last.followed, G.ops.filter((o) => o.kind === 'batch').length], [50, 2]);
    // The accounts first: a parent merged into its own site, restored under it, is no site once placed — its deals stand on it.
    const tree = (parentAccountId) => [{ id: 'g', name: 'Group', accountTier: 'account' }, { id: 'p', name: 'P', accountTier: 'account', parentAccountId, mergeArchived: true, mergedIntoId: 's' }, { id: 's', name: 'S', accountTier: 'site', parentAccountId: 'p' }];
    const onP = async (parentAccountId, fails) => {
        await run([[schema.opportunities, ['d']], [schema.accounts, ['s']]], { accounts: tree(parentAccountId), contacts: [], opportunities: [{ id: 'd', accountId: 'p', account: 'P', site: 'Bay 2' }] }, fails);
        return G.ops.find((o) => o.kind === 'update' && o.table === 'opportunities').given;
    };
    assert.deepEqual(await onP(null), { accountId: 's', account: 'S' }, 'REGRESSION: its Site Name was written over with its own account');
    assert.deepEqual(await onP('g'), { accountId: 'g', account: 'Group', site: 'S' }, 'under the group still a site: lifted, as the merge lifts one');
    assert.deepEqual(await onP('g', 'accounts'), { accountId: 's', account: 'S', site: 'S' }, 'not placed: judged on the tree as it stands');
    // A deal lifted off a site: every column it writes was read, so its old Site Name is the one compared.
    await run([[schema.opportunities, ['s']]], { ...db, opportunities: [{ id: 's', accountId: 'oldsite', account: 'Old site', site: 'Bay 2', contactIds: null, contacts: null }] });
    const lift = G.ops.find((o) => o.kind === 'update' && o.table === 'opportunities'), read = G.ops.find((o) => o.kind === 'select' && o.table === 'opportunities').fields;
    assert.ok(lift.sql().params.includes('Bay 2'));
    assert.deepEqual(Object.keys(lift.given).filter((k) => !(k in read)), []);
    // One part failing leaves the other's count standing (the review of §0.435).
    const failing = (table) => run([[schema.opportunities, ['d']], [schema.accounts, ['k1']]], db, table);
    assert.deepEqual(await failing('accounts'), { followed: 1, atTop: 0, failed: true });
    assert.deepEqual(await failing('opportunities'), { followed: 1, atTop: 0, failed: true });
    const none = await run([[schema.opportunities, ['d']]], { ...db, accounts: [ACCOUNTS[0]], contacts: [CONTACTS[0]] });
    assert.deepEqual([none, G.ops.length], [{ followed: 0, atTop: 0, failed: false }, 2]);
    assert.deepEqual([await run([], db), G.ops.length], [{ followed: 0, atTop: 0, failed: false }, 0]);
});

test('RM13 a Dispatch customer goes to the account its own was merged into, before its insert; the followed are said, logged; a failure said — RUN', async () => {
    const rows = (fail) => (op) => {
        if (op.table === 'accounts' && op.kind === 'select') {
            if (fail && op.fields && 'accountTier' in op.fields) throw new Error('no');
            return ACCOUNTS;
        }
        return null;
    };
    const file = { dispatch: { customers: [{ id: 'cu1', name: 'Cu', accountId: 'old' }, { id: 'cu2', name: 'Cv', accountId: 'mid' }, { id: 'cu3', name: 'Cw', accountId: 'site' }], jobs: [{ id: 'j1', customerId: 'cu1', title: 'J' }] } };
    const r = await restore(file, rows(false));
    assert.deepEqual(sent('dispatch_customers').map((c) => c.accountId), ['kept', null, 'site'], 'one customer to an account: the second lands with none');
    assert.ok(r.notes.includes(followedWords(1)), JSON.stringify(r.notes));
    assert.match(audit(), /1 moved to a record merged into/);
    const TREE = [...ACCOUNTS, { id: 'k5', name: 'K5', accountTier: 'site', parentAccountId: 'lost' }];
    const top = await restore({ accounts: [{ id: 'k5', name: 'K5', accountTier: 'site', parentAccountId: 'lost' }] }, (op) => (op.table === 'accounts' && op.kind === 'select' && op.fields && 'accountTier' in op.fields ? TREE : op.table === 'accounts' && op.kind === 'select' && /merge_archived" = /.test(op.sql().text) ? [{ id: 'lost' }] : null));
    assert.ok(top.notes.includes(atTopWords(1)), JSON.stringify([top.notes, top.errors]));
    assert.match(audit(), /1 account at the top level, the parent merged away/);
    await restore({ opportunities: [{ id: 'd1', opportunityName: 'D', stage: 'Discovery', accountId: 'dead', account: 'Old Co' }, { id: 'd2', opportunityName: 'E', stage: 'Discovery', account: 'Old Co' }] }, (op) => (op.table === 'opportunities' && op.kind === 'select' && op.fields && 'contactIds' in op.fields && 'site' in op.fields ? ['d1', 'd2'].map((id) => ({ id, accountId: null, account: 'Old Co', site: null, contactIds: null, contacts: null })) : rows(false)(op)));
    assert.deepEqual(G.ops.filter((o) => o.kind === 'update' && o.table === 'opportunities' && o.given.account).map((o) => o.sql().params.includes('d2')), [true], 'the one the file gave no account alone');
    const failed = await restore(file, rows(true));
    assert.ok(failed.errors.some((e) => /^links: those to a record merged into another since were not all moved — the restore stands/.test(e)), JSON.stringify(failed.errors));
});

test("RM14 a restored settings list keeps a member it names by their Clerk id — asked of this org — and drops an id no one has — RUN", async () => {
    const extra = { teams: [{ id: 'tm', name: 'East', repIds: ['user_ann', 'user_nobody', 'usr_1'] }] };
    let written = null;
    await restore({ settings: [{ id: 'x', extra }] }, (op) => {
        if (op.table === 'settings' && op.kind === 'select' && G.ops.some((o) => o.kind === 'insert' && o.table === 'settings')) return [{ id: 'settings_org_a', extra, asRead: JSON.stringify(extra) }];
        if (op.table === 'settings' && op.kind === 'update') { written = op; return [{ id: 'settings_org_a' }]; }
        if (op.table !== 'users' || op.kind !== 'select') return null;
        const q = op.sql();
        if (/"clerk_user_id" in \(/.test(q.text)) { assert.ok(q.params.includes('org_a') && !q.params.includes('usr_1'), q.text); return [{ clerkUserId: 'user_ann' }]; }
        return q.params.includes('usr_1') ? [{ id: 'usr_1' }] : null;
    });
    assert.ok(written, 'the unknown id was cleared');
    const q = written.sql().params[0];
    assert.ok(q.includes('user_ann') && q.includes('usr_1') && !q.includes('user_nobody'), q);
});
