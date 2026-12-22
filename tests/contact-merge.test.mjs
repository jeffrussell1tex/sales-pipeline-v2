// tests/contact-merge.test.mjs — a contact merge moves everyone's link to the contact kept (state §0.390; the batch plan's
// step 47; OPEN_ITEMS §4.2 merge-contact-lists, contact-merge-by-value, contactid-only-readers, §4.7 activities' contactIds).
//
// A merge moved a task's and an activity's contactId and a deal's contactIds, and left the lists beside them: an activity's
// contactIds and a task's chips kept the duplicate — one person two to a deal's score, the duplicate back at the next save —
// and a deal's text kept its name, so a stranger of that name read as on the deal. And it wrote the lists whole over
// whatever stood by then.
//
// The rules run on made-up rows; the endpoint runs on the gate engine's stand-in database, each statement read as drizzle
// writes it. Real rows, real races and real Undos: tests/integration/merge-undo.itest.mjs I10, I30-I32.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from './gates/engine.mjs';
import { activityMerged, taskMerged, dealMerged, dealParted, alike, recordsTouched } from '../src/utils/mergeLinks.js';
import { activityContactIds, dealCommittee, NO_NAME } from '../src/utils/dealEngagement.js';
import { primaryContactId } from '../src/utils/taskLinks.js';
import { applyPeopleOp, peopleOpOf } from '../src/utils/dealPeople.js';
import { activeDealsOf } from '../src/utils/contactDeals.js';
import { contactLogs } from '../src/utils/historyFeed.js';
import { logContactIds, contactsNamed } from '../src/utils/accountRecords.js';
import { keptRecord } from '../src/utils/pickLink.js';
import { contactName } from '../src/utils/taskLinks.js';

const G = globalThis.__gates;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const KEPT = { id: 'will', firstName: 'William', lastName: 'Stone', title: 'VP' };

test('CM1 an activity names the kept contact wherever it named the one merged away — once, its first contact beside the list; a list it never had stays none', () => {
    const of = (contactId, contactIds) => activityMerged({ id: 'a', contactId, contactIds }, 'bill', KEPT)?.new;
    assert.deepEqual(of('bill', ['bill']), { contactId: 'will', contactIds: ['will'] });
    assert.deepEqual(activityContactIds(of('bill', ['bill'])), ['will'], 'REGRESSION: one person two people to the deal\'s score');
    assert.deepEqual(of('ann', ['ann', 'bill']), { contactId: 'ann', contactIds: ['ann', 'will'] }, 'REGRESSION: named second, not moved');
    assert.deepEqual(of('bill', ['bill', 'ann', 'will']), { contactId: 'will', contactIds: ['will', 'ann'] });
    assert.deepEqual(of('bill', null), { contactId: 'will', contactIds: null });
    assert.deepEqual(of('bill', []), { contactId: 'will', contactIds: [] });
    assert.deepEqual(activityMerged({ contactId: 'bill' }, 'bill', KEPT).old, { contactId: 'bill', contactIds: null }, 'the row as stored, for its Undo');
    assert.equal(of('ann', ['ann', 'will']), undefined);
    assert.equal(of(null, undefined), undefined);
});

test('CM2 a task\'s chip becomes the kept contact\'s, under their name; two chips of one person are one, Primary when either was', () => {
    const chip = (id, name, primary, title = '') => ({ id, name, title, primary });
    const of = (contactId, contacts) => taskMerged({ id: 't', contactId, contacts }, 'bill', KEPT)?.new;
    const WILL = (primary) => chip('will', 'William Stone', primary, 'VP');
    assert.deepEqual(of('bill', [chip('bill', 'Bill Stone', true)]), { contactId: 'will', contacts: [WILL(true)] });
    assert.deepEqual(of('ann', [chip('ann', 'Ann Lee', true), chip('bill', 'Bill Stone', false)]), { contactId: 'ann', contacts: [chip('ann', 'Ann Lee', true), WILL(false)] });
    const both = of('bill', [chip('will', 'Will S', false), chip('ann', 'Ann Lee', false), chip('bill', 'Bill Stone', true)]);
    assert.deepEqual(both, { contactId: 'will', contacts: [chip('will', 'Will S', true), chip('ann', 'Ann Lee', false)] });
    assert.equal(primaryContactId(both.contacts), both.contactId, 'REGRESSION: the Primary mark lost, the task on one contact and its chips on another');
    assert.deepEqual(of('bill', [chip('bill', 'Bill Stone', true), chip('will', 'Will S', false)]).contacts, [chip('will', 'Will S', true)]);
    assert.deepEqual(of('bill', ['bill', 'ann']), { contactId: 'will', contacts: ['will', 'ann'] }, 'ids alone stay ids');
    assert.deepEqual(of('bill', ['will', 'bill']), { contactId: 'will', contacts: ['will'] });
    assert.deepEqual(of('bill', null), { contactId: 'will', contacts: null });
    assert.equal(of('ann', [chip('ann', 'Ann Lee', true)]), undefined);
    assert.equal(of('will', [chip('will', 'Will S', true)]), undefined);
});

const person = (id, firstName, lastName, o) => ({ id, orgId: 'org_a', firstName, lastName, title: null, managers: [], directReports: [], mergeArchived: false, mergedIntoId: null, ...o });
const ORG = [person('will', 'William', 'Stone', { title: 'VP' }), person('bill', 'Bill', 'Stone', { mergeArchived: true, mergedIntoId: 'will' }), person('ann', 'Ann', 'Lee'), person('sam', 'Sam', 'Low, Jr.')];
const BEFORE = ORG.map((c) => ({ ...c, mergeArchived: false, mergedIntoId: null }));   // as the merge reads them

test('CM3 a deal\'s ids and its text move together: one id and one entry for the person, under their name now; everyone else as written', () => {
    const of = (contactIds, contacts, kept = KEPT) => dealMerged({ id: 'd', contactIds, contacts }, 'bill', BEFORE, kept)?.new;
    assert.deepEqual(of(['bill'], 'Bill Stone (CFO)'), { contactIds: ['will'], contacts: 'William Stone (VP)' });
    assert.deepEqual(of(['will', 'bill'], 'William Stone, Bill Stone (CFO)'), { contactIds: ['will'], contacts: 'William Stone (VP)' });
    assert.deepEqual(of(['ann', 'bill', 'gone'], 'Ann Lee (Buyer), Bill Stone, Zed Nine (Owner)'), { contactIds: ['ann', 'will', 'gone'], contacts: 'Ann Lee (Buyer), William Stone (VP), Zed Nine (Owner)' });
    assert.deepEqual(of(['bill', 'sam'], 'Bill Stone, Sam Low, Jr. (GM)'), { contactIds: ['will', 'sam'], contacts: 'William Stone (VP), Sam Low, Jr. (GM)' }, 'a comma in a name');
    assert.equal(of([], 'Bill Stone'), undefined, 'named by the text alone: a name is no link');
    assert.equal(of(['ann'], 'Ann Lee'), undefined);
    assert.equal(of(null, null), undefined);
});

test('CM4 a contact kept with no name holds their place in the text as nobody, never by an address or an id', () => {
    const of = (kept) => dealMerged({ contactIds: ['bill', 'ann'], contacts: 'Bill Stone, Ann Lee' }, 'bill', BEFORE, kept).new.contacts;
    assert.equal(of({ id: 'will', firstName: null, lastName: '', title: 'VP' }), `${NO_NAME}, Ann Lee`);
    assert.equal(of({ id: 'will', firstName: null, lastName: '', title: null }), `${NO_NAME}, Ann Lee`);
});

test('CM5 after the merge a stranger of the merged-away name is not on the deal, and a viewer who holds neither record reads one person', () => {
    const deal = { id: 'd', stage: 'Discovery', contactIds: ['will', 'bill'], contacts: 'William Stone (VP), Bill Stone' };
    const after = { ...deal, ...dealMerged(deal, 'bill', BEFORE, KEPT).new };
    const stranger = person('b2', 'Bill', 'Stone');
    assert.equal(activeDealsOf(stranger, [{ ...deal, contactIds: ['will'] }]).length, 1, 'the text as it was left');
    assert.equal(activeDealsOf(stranger, [after]).length, 0, 'REGRESSION: another Bill Stone on the deal');
    assert.deepEqual(dealCommittee(after, [person('ann', 'Ann', 'Lee')], []).map((p) => p.name), ['William Stone']);
});

test('CM5b another contact has the name of the one merged away, or of the one kept: the deal still names the kept contact once, everyone else in their place — a merge that renames the kept contact too', () => {
    const NAMESAKE = [...BEFORE, person('b2', 'Bill', 'Stone'), person('b3', 'Bill', 'Stone', { mergeArchived: true, mergedIntoId: 'ann' }), person('w2', 'William', 'Stone')];
    const of = (contactIds, contacts, kept = KEPT) => { const r = dealMerged({ contactIds, contacts }, 'bill', NAMESAKE, kept)?.new; return r && [r.contactIds, r.contacts]; };
    assert.deepEqual(of(['bill'], 'Bill Stone (CFO)'), [['will'], 'William Stone (VP)'], 'REGRESSION: the duplicate left on the deal as somebody else');
    assert.deepEqual(of(['will', 'bill'], 'William Stone, Bill Stone'), [['will'], 'William Stone (VP)']);
    assert.deepEqual(of(['bill', 'b2'], 'Bill Stone, Bill Stone (CFO)'), [['will', 'b2'], 'William Stone (VP), Bill Stone (CFO)']);
    assert.deepEqual(of(['ann', 'bill', 'gone'], 'Ann Lee (Buyer), Bill Stone, Zed Nine (Owner)'), [['ann', 'will', 'gone'], 'Ann Lee (Buyer), William Stone (VP), Zed Nine (Owner)']);
    const JR = { id: 'will', firstName: 'Will', lastName: 'Stone Sr', title: null };
    assert.deepEqual(of(['bill', 'b2', 'will', 'w2'], 'Bill Stone, Bill Stone, William Stone, William Stone', JR), [['will', 'b2', 'w2'], 'Will Stone Sr, Bill Stone, William Stone']);
    assert.deepEqual(of(['will', 'gone'], 'William Stone, Zed Nine', JR), [['will', 'gone'], 'Will Stone Sr, Zed Nine'], 'the kept contact alone, named anew');
});

test('CM6 the server\'s own operation: a request may not send it, and it adds nobody', () => {
    assert.ok(peopleOpOf({ op: 'named', contactId: 'will', label: 'X' }).error);
    assert.equal(applyPeopleOp({ contactIds: ['ann'], contacts: 'Ann Lee' }, { op: 'named', contactId: 'will', label: 'W' }, ORG), null);
    assert.equal(applyPeopleOp({ contactIds: [], contacts: 'William Stone' }, { op: 'named', contactId: 'will', label: 'W' }, ORG), null, 'by the text alone');
});

test('CM7 rows that change alike are one statement; the log\'s rows are each counted once', () => {
    const o = { contactId: 'bill', contactIds: ['bill'] }, n = { contactId: 'will', contactIds: ['will'] };
    assert.deepEqual(alike([{ id: '1', old: o, new: n }, { id: '2', old: { ...o, contactIds: null }, new: { ...n, contactIds: null } }, { id: '3', old: o, new: n }]).map((g) => g.ids), [['1', '3'], ['2']]);
    assert.deepEqual(alike(null), []);
    assert.deepEqual(recordsTouched([{ table: 'tasks', column: 'contacts', kind: 'pair', rows: [{ id: '1' }, { id: '2' }] }], (r) => r.table), { tasks: 2 });
});

// ── The endpoint ─────────────────────────────────────────────────────────────
const ME = { id: 'usr_me', clerkUserId: 'user_me', orgId: 'org_a', name: 'Me', email: 'me@itest.invalid', role: 'Admin', active: true, profile: {} };
const run = async (body, rows, execute = null) => {
    invalidateRoster();
    Object.assign(G, { ops: [], sql: true, auth: { userId: 'user_me', orgId: 'org_a', userRole: 'Admin', managedReps: [], error: null }, execute, rows: (op) => {
        return (typeof rows === 'function' ? rows(op) : rows[op.table]) || (op.table === 'users' ? [ME] : []);
    } });
    const r = await (await load('merge'))({ httpMethod: 'POST', headers: {}, queryStringParameters: {}, body: JSON.stringify(body) }, {});
    return { status: r.statusCode, body: JSON.parse(r.body), ops: G.ops };
};
const LIVE = [person('will', 'William', 'Stone', { title: 'VP' }), person('bill', 'Bill', 'Stone'), person('ann', 'Ann', 'Lee', { managers: [{ id: 'bill', name: 'Bill Stone' }] })];
const ROWS = {
    contacts: LIVE,
    tasks: [{ id: 't1', orgId: 'org_a', contactId: 'bill', contacts: [{ id: 'bill', name: 'Bill Stone', title: '', primary: true }] }],
    activities: [{ id: 'a1', orgId: 'org_a', contactId: 'ann', contactIds: ['ann', 'bill'] }, { id: 'a2', orgId: 'org_a', contactId: 'ann', contactIds: ['ann', 'bill'] }],
    opportunities: [{ id: 'd1', orgId: 'org_a', stage: 'Discovery', contactIds: ['bill'], contacts: 'Bill Stone' }],
};
const MERGE = { entityType: 'contact', survivorId: 'will', archivedId: 'bill' };
const updates = (r, table) => r.ops.filter((o) => o.table === table && o.kind === 'update');

test('CM8 the merge writes each row\'s people only over the ones it read, in the org, and logs the row as it was and as it is', async () => {
    const r = await run(MERGE, ROWS);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const log = r.ops.find((o) => o.table === 'merge_log' && o.kind === 'insert').given.rewrites;
    assert.deepEqual(log.map((w) => [w.table, w.column, w.kind, w.rows.map((x) => x.id)]), [['tasks', 'contacts', 'pair', ['t1']], ['activities', 'contactIds', 'pair', ['a1', 'a2']], ['opportunities', 'contactIds', 'pair', ['d1']], ['contacts', 'managers', 'jsonbObjArray', ['ann']]]);
    assert.deepEqual(log[2].rows[0], { id: 'd1', old: { contactIds: ['bill'], contacts: 'Bill Stone' }, new: { contactIds: ['will'], contacts: 'William Stone (VP)' } });
    const [act, ...more] = updates(r, 'activities').map((o) => o.sql());
    assert.equal(more.length, 0, 'two rows alike: one statement');
    const asRead = (q, list) => /"org_id" = \$\d+/.test(q.text) && q.text.includes("coalesce(") && q.params.includes(JSON.stringify(list));
    assert.ok(asRead(act, ['ann', 'bill']) && act.params.includes('a1') && act.params.includes('a2'), act.text);
    const [deal] = updates(r, 'opportunities').map((o) => o.sql());
    assert.ok(asRead(deal, ['bill']) && /"contacts" = \$\d+\)?/.test(deal.text.split(' where ')[1]), `REGRESSION: a deal\'s people written over whatever stood: ${deal.text}`);
    const chart = updates(r, 'contacts').map((o) => o.sql()).find((q) => q.params.includes('ann'));
    assert.ok(asRead(chart, [{ id: 'bill', name: 'Bill Stone' }]), `REGRESSION: a colleague's managers written over whatever stood: ${chart.text}`);
});

test('CM9 the batch ends by asking that nothing in the org still names the record merged away — every place that can, but the pair itself', async () => {
    const r = await run(MERGE, ROWS);
    const ask = r.ops.filter((o) => o.kind === 'select' && o.table === 'contacts').map((o) => o.sql()).find((q) => q.text.includes('1 / (case when '));
    assert.ok(ask, 'REGRESSION: a link made while the merge was made stays on the record merged away');
    for (const t of ['tasks', 'activities', 'opportunities', 'contacts']) assert.match(ask.text, new RegExp(`exists \\(select 1 from "${t}" where \\("${t}"\\."org_id" = \\$\\d+ and `), t);
    for (const c of ['"tasks"."contact_id" = ', '"tasks"."contacts" @> ', '"activities"."contact_id" = ', '"activities"."contact_ids" @> ', '"managers" @> ', '"direct_reports" @> ']) assert.ok(ask.text.includes(c), c);
    assert.ok(/then 0 else 1 end\)/.test(ask.text));
    assert.deepEqual([...new Set(ask.params.filter((p) => typeof p === 'string' && p.startsWith('[')))].sort(), ['["bill"]', '[{"id":"bill"}]']);
    const gone = Object.assign(new Error('division by zero'), { code: '22012' });
    const raced = await run(MERGE, ROWS, () => { throw gone; });
    assert.deepEqual([raced.status, raced.body.error], [409, 'One of these records changed while the merge was being made. Please re-open and review again.']);
});

test('CM10 a merge that names the kept contact anew names them so on their own deals; one that keeps their name reads no more than the merged-away one\'s', async () => {
    const deals = [{ id: 'd2', orgId: 'org_a', stage: 'Discovery', contactIds: ['will', 'ann'], contacts: 'William Stone, Ann Lee' }];
    const r = await run({ ...MERGE, resolvedFields: { firstName: 'Bill', title: null } }, { ...ROWS, opportunities: deals });
    assert.equal(updates(r, 'opportunities')[0].given.contacts, 'Bill Stone, Ann Lee');
    const readOf = (x) => x.ops.find((o) => o.table === 'opportunities' && o.kind === 'select').sql().params;
    assert.ok(readOf(r).includes('["will"]'));
    assert.ok(!readOf(await run(MERGE, ROWS)).includes('["will"]'));
});

test('CM11 an Undo puts every column back together, only while all are as the merge wrote them; a merge logged before moves back what it moved', async () => {
    const r = await run(MERGE, ROWS);
    const log = { ...r.ops.find((o) => o.table === 'merge_log' && o.kind === 'insert').given, status: 'merged', reversedAt: null, createdAt: new Date() };
    const gone = { ...LIVE[1], mergeArchived: true, mergedIntoId: 'will', archivedAt: new Date() };
    const undo = (l, deals = [{ id: 'd1', contactIds: ['will'], contacts: 'William Stone (VP)' }]) => run({ reverse: true, mergeLogId: l.id }, (op) => ({ merge_log: [l], contacts: [LIVE[0], gone], opportunities: op.kind === 'select' ? deals : [] }[op.table]));
    const u = await undo(log);
    assert.equal(u.status, 200, JSON.stringify(u.body));
    const deal = updates(u, 'opportunities')[0];
    assert.deepEqual([deal.given.contactIds, deal.given.contacts], [['bill'], 'Bill Stone']);
    const where = deal.sql().text.split(' where ')[1];
    assert.ok(where.includes('coalesce("opportunities"."contact_ids", ') && where.includes('"opportunities"."contacts" = ') && where.includes('"opportunities"."org_id" = '), `REGRESSION: half put back over the other half's edit: ${where}`);
    assert.equal(u.body.keptLinks, 5, 'the stand-in answers no row written: each counted once — a task, two activities, a deal, a colleague');
    const before = { ...log, id: 'mrg_old', rewrites: [{ table: 'activities', column: 'contactId', kind: 'id', ids: ['a9'], oldValue: 'bill', newValue: 'will' }, { table: 'opportunities', column: 'contactIds', kind: 'jsonbArray', rows: [{ id: 'd9', old: ['bill'], new: ['will'] }] }] };
    const o = await undo(before, [{ id: 'd9', contactIds: ['will'], contacts: 'Bill Stone' }]);
    assert.deepEqual([o.status, updates(o, 'activities')[0].given.contactId, 'contactIds' in updates(o, 'activities')[0].given, updates(o, 'opportunities')[0].given.contactIds], [200, 'bill', false, ['bill']]);
    // Read for the org's deals the log names alone; a merge that moved none reads no deal and no directory.
    const dealRead = u.ops.find((x) => x.table === 'opportunities' && x.kind === 'select').sql();
    assert.ok(dealRead.text.includes('"org_id" = ') && dealRead.params.includes('d1'));
    const none = await undo({ ...log, rewrites: log.rewrites.filter((w) => w.table === 'tasks') });
    assert.ok(!none.ops.some((x) => x.table === 'opportunities'));
    // The deal's people named anew since (§0.391): the Undo still puts the ids back, over the people as read, each as they are named now.
    const since = await undo(log, [{ id: 'd1', contactIds: ['will'], contacts: 'William Stone (CEO)' }]);
    const [w] = updates(since, 'opportunities');
    assert.deepEqual([w?.given.contactIds, w?.given.contacts], [['bill'], 'Bill Stone'], 'REGRESSION: a contact renamed after a merge, and its Undo leaves their deals on the survivor');
    assert.ok(w.sql().params.includes('William Stone (CEO)'), 'only over the people as read');
    const moved = await undo(log, [{ id: 'd1', contactIds: ['will', 'ann'], contacts: 'William Stone (VP), Ann Lee' }]);
    assert.deepEqual([updates(moved, 'opportunities').length, moved.body.keptLinks], [0, 5], 'somebody put on the deal since: kept, counted');
});

test('CM15 a deal once its merge is undone: as it was; or, somebody on it named anew since, each under their name now in the places they had', () => {
    const gone = person('bill', 'Bill', 'Stone', { title: 'CFO', mergeArchived: true, mergedIntoId: 'will' }), will = ORG[0];
    const DIR = [will, gone, ...ORG.slice(2)];
    const pair = (ids, contacts, newIds, now) => ({ old: { contactIds: ids, contacts }, new: { contactIds: newIds, contacts: now } });
    const of = (deal, logged, kept = will, dir = DIR) => { const r = dealParted(deal, logged, gone, kept, dir); return r && [r.contactIds, r.contacts]; };
    const one = pair(['bill', 'ann'], 'Bill Stone, Ann Lee (GM)', ['will', 'ann'], 'William Stone (VP), Ann Lee (GM)');
    assert.deepEqual(of({ ...one.new }, one), [['bill', 'ann'], 'Bill Stone, Ann Lee (GM)'], 'the text as it was, an entry of its own words too');
    assert.deepEqual(of({ contactIds: ['will', 'ann'], contacts: 'William Stone (VP), Ann Lee (COO)' }, one), [['bill', 'ann'], 'Bill Stone (CFO), Ann Lee (COO)'], 'REGRESSION: a colleague retitled, and the deal stays on the survivor');
    const both = pair(['ann', 'bill', 'sam', 'will'], 'Ann Lee, Bill Stone, Sam Low, Jr., William Stone', ['ann', 'will', 'sam'], 'Ann Lee, William Stone (VP), Sam Low, Jr.');
    assert.deepEqual(of({ contactIds: ['ann', 'will', 'sam'], contacts: 'Ann Kay, William Stone (VP), Sam Low, Jr.' }, both, will, DIR.map((c) => (c.id === 'ann' ? { ...c, lastName: 'Kay' } : c))),
        [['ann', 'bill', 'sam', 'will'], 'Ann Kay, Bill Stone (CFO), Sam Low, Jr., William Stone (VP)'], 'both on it again, where they were');
    // The survivor's own deal, renamed by the merge: their name as the Undo leaves it.
    const own = pair(['will', 'ann'], 'William Stone (VP), Ann Lee', ['will', 'ann'], 'Bill Stone (VP), Ann Lee');
    assert.deepEqual(of({ contactIds: ['will', 'ann'], contacts: 'Bill Stone (VP), Ann Kay' }, own, will, DIR.map((c) => (c.id === 'will' ? { ...c, firstName: 'Bill' } : c.id === 'ann' ? { ...c, lastName: 'Kay' } : c))), [['will', 'ann'], 'William Stone (VP), Ann Kay']);
    assert.equal(of({ contactIds: ['will'], contacts: 'William Stone (VP)' }, one), null, 'somebody taken off since');
    // A merge logged before §0.390 left the text: it stays as it is, until a rename wrote the survivor's name into it.
    const old = { old: { contactIds: ['bill', 'ann'] }, new: { contactIds: ['will', 'ann'] } };
    assert.deepEqual(of({ contactIds: ['will', 'ann'], contacts: 'Bill Stone, Ann Lee' }, old), [['bill', 'ann'], 'Bill Stone, Ann Lee']);
    assert.deepEqual(of({ contactIds: ['will', 'ann'], contacts: null }, old), [['bill', 'ann'], null]);
    assert.deepEqual(of({ contactIds: ['will', 'ann'], contacts: 'William Stone (CEO), Ann Lee' }, old), [['bill', 'ann'], 'Bill Stone (CFO), Ann Lee'], 'REGRESSION: an old merge undone, three people on a deal of two');
    assert.deepEqual(of({ contactIds: ['will', 'ann'], contacts: 'William Stone (CEO), Ann Lee, Bill Stone' }, old), [['bill', 'ann'], 'Bill Stone (CFO), Ann Lee'], 'the two of them on the text, one on the deal');
    const NAMELESS = { ...will, firstName: '', lastName: '', title: 'VP' };
    assert.deepEqual(of({ contactIds: ['ann', 'will', 'sam'], contacts: 'Ann Kay, William Stone (VP), Sam Low, Jr.' }, both, NAMELESS)?.[1].split(', ').at(-1), NO_NAME, 'a kept contact with no name');
    // The operation is the server's: no request sends it.
    assert.ok(peopleOpOf({ op: 'apart', contactId: 'will', ids: [], back: [] }).error);
});

test('CM16 a person the text alone names by a comma name keeps their whole entry when another\'s name begins it', () => {
    const LOW = [person('low', 'Sam', 'Low'), person('jr', 'Sam', 'Low, Jr.'), person('ann', 'Ann', 'Lee')];
    const r = dealMerged({ contactIds: ['low', 'ann'], contacts: 'Sam Low, Ann Lee (CEO), Sam Low, Jr.' }, 'low', LOW, { ...LOW[0], title: 'VP' });
    assert.equal(r.new.contacts, 'Sam Low (VP), Ann Lee (CEO), Sam Low, Jr.', 'REGRESSION: "Jr." left as a person of its own');
});

test('CM17 the kept contact\'s name back by an Undo is on the deals they were put on since; the deals the Undo put back are left as they are', async () => {
    const r = await run({ ...MERGE, resolvedFields: { firstName: 'Bill' } }, { ...ROWS, opportunities: [...ROWS.opportunities, { id: 'own', orgId: 'org_a', stage: 'Discovery', contactIds: ['will', 'ann'], contacts: 'William Stone, Ann Lee' }] });
    const log = { ...r.ops.find((o) => o.table === 'merge_log' && o.kind === 'insert').given, status: 'merged', reversedAt: null, createdAt: new Date() };
    const gone = { ...LIVE[1], mergeArchived: true, mergedIntoId: 'will', archivedAt: new Date() }, now = { ...LIVE[0], firstName: 'Bill', updatedAtText: 'T' };
    const DEALS = [{ id: 'd1', contactIds: ['will'], contacts: 'Bill Stone (VP)' }, { id: 'own', contactIds: ['will', 'ann'], contacts: 'Bill Stone (VP), Ann Lee (COO)' }, { id: 'since', contactIds: ['will', 'ann'], contacts: 'Bill Stone (VP), Ann Lee' }];
    const undo = (survivorLands) => run({ reverse: true, mergeLogId: log.id }, (op) => {
        if (op.table === 'merge_log') return [log];
        if (op.table === 'contacts') return op.kind === 'update' && !survivorLands ? [] : [now, gone].slice(0, op.kind === 'update' ? 1 : 2);
        if (op.table !== 'opportunities') return null;
        const p = op.sql().params;
        if (op.kind !== 'select') return [{ id: ['d1', 'own', 'since'].find((id) => p.includes(id)) }];
        return /not in/.test(op.sql().text) ? DEALS.filter((d) => !p.includes(d.id)) : DEALS.filter((d) => p.includes(d.id));
    });
    const u = await undo(true);
    assert.equal(u.status, 200, JSON.stringify(u.body));
    assert.deepEqual(updates(u, 'opportunities').map((o) => [o.given.contactIds, o.given.contacts]), [[['bill'], 'Bill Stone'], [['will', 'ann'], 'William Stone (VP), Ann Lee (COO)'], [['will', 'ann'], 'William Stone (VP), Ann Lee']], 'REGRESSION: a deal linked since names the record that is live again beside the one on it');
    // Each part of the name counts, and the deals are read only when one came back.
    const again = async (resolvedFields, current) => {
        const l = { ...(await run({ ...MERGE, resolvedFields }, ROWS)).ops.find((o) => o.table === 'merge_log' && o.kind === 'insert').given, status: 'merged', reversedAt: null, createdAt: new Date() };
        const u2 = await run({ reverse: true, mergeLogId: l.id }, (op) => (op.table === 'merge_log' ? [l] : op.table === 'contacts' ? [{ ...LIVE[0], updatedAtText: 'T', ...current }, gone].slice(0, op.kind === 'update' ? 1 : 2) : op.table === 'opportunities' && op.kind === 'select' ? [{ id: 'd1', contactIds: ['will'], contacts: 'x' }] : []));
        assert.equal(u2.status, 200, JSON.stringify(u2.body));
        return u2.ops.filter((o) => o.table === 'opportunities' && o.kind === 'select').map((o) => o.sql());
    };
    assert.equal((await again({ title: 'CEO' }, { title: 'CEO' })).length, 4, 'the title alone: the Undo\'s read, then the deals\' own, three times over one never written');
    assert.equal((await again({ lastName: 'Rock' }, { lastName: 'Rock' })).length, 4);
    assert.equal((await again({ phone: '5' }, { phone: '5' })).length, 1, 'no name came back: no deal read for one');
    const missed = await again({ title: 'CEO' }, { title: 'CEO' });
    assert.ok(!/not in/.test(missed[1].text), 'a deal the Undo did not write is not one it put back');
    const edited = await undo(false);
    assert.equal(updates(edited, 'opportunities').length, 2, 'the survivor edited meanwhile keeps the merged name, and so do their deals');
});

// ── The screens ──────────────────────────────────────────────────────────────
test('CM12 a task\'s Activity History holds an activity with anyone the task names, wherever it names them, one merged into them too — each once', () => {
    const src = read('src/components/rails/TaskRail.jsx');
    const from = src.indexOf('    const withThem = '), to = src.indexOf('.sort((a, b) =>', from);
    assert.ok(from > 0 && to > from);
    const of = new Function('task', 'activities', 'contacts', 'logContactIds', 'contactLogs', `${src.slice(from, to)}; return taskActivities.map((a) => a.id);`);
    const task = { contactId: 'ann', contacts: [{ id: 'ann', primary: true }, { id: 'will' }], opportunityId: 'd1' };
    const acts = [{ id: 'second', contactId: 'kit', contactIds: ['kit', 'ann'] }, { id: 'chip', contactId: 'will', contactIds: ['will'] }, { id: 'merged', contactId: 'bill', contactIds: ['bill'] }, { id: 'deal', opportunityId: 'd1', contactId: 'ann', contactIds: ['ann'] }, { id: 'other', contactId: 'kit', contactIds: ['kit'] }, { id: 'none' }];
    assert.deepEqual(of(task, acts, ORG, logContactIds, contactLogs), ['second', 'chip', 'merged', 'deal']);
    assert.deepEqual(of({ contactId: null, contacts: null }, acts, ORG, logContactIds, contactLogs), []);
    assert.deepEqual(of(null, acts, ORG, logContactIds, contactLogs), []);
});

test('CM13 a task\'s and an activity\'s records read as the ones kept; the activity\'s dialog names everyone on it', () => {
    const rail = read('src/components/rails/TaskRail.jsx');
    // Moved in §0.397: the view names everyone on the task, each once.
    const from = rail.indexOf('    // Everyone it names, each once'), to = rail.indexOf('    // A link the caller', from);
    assert.ok(from > 0 && to > from);
    const draws = new Function('task', 'contacts', 'accounts', 'keptRecord', 'contactsNamed', `${rail.slice(from, to)}; return [relContacts, relAccount?.id ?? null];`);
    const related = (t, c, a, k) => draws(t, c, a, k, contactsNamed);
    assert.equal(contactsNamed({ contactId: 'bill' }, [{ id: 'bill', firstName: 'Bill', mergeArchived: true, mergedIntoId: 'will' }, { id: 'will', firstName: 'William', lastName: 'Stone' }]), 'William Stone');
    const ACC = [{ id: 'new', name: 'New' }, { id: 'old', name: 'Old', mergeArchived: true, mergedIntoId: 'new' }, { id: 'lost', name: 'Lost', mergeArchived: true, mergedIntoId: 'nowhere' }];
    assert.deepEqual(related({ contactId: 'bill', accountId: 'old' }, ORG, ACC, keptRecord), ['William Stone', 'new']);
    assert.deepEqual(related({ contactId: 'ann', accountId: 'lost' }, ORG, ACC, keptRecord), ['Ann Lee', 'lost'], 'one whose survivor the list lacks as itself');
    assert.deepEqual(related({ contactId: 'bill', contacts: [{ id: 'bill', name: 'Bill S', primary: true }, { id: 'ann', name: 'Annie' }, { id: 'will', name: 'Will' }, { id: 'gone', name: 'Pat Gone' }, { id: 'lost2' }] }, ORG, ACC, keptRecord)[0],
        'William Stone, Ann Lee, Pat Gone, Contact not in your list', 'REGRESSION (§0.397): the view named the first contact alone; each once, by name now, one not listed said');
    assert.deepEqual(related({}, ORG, ACC, keptRecord), ['', null]);
    assert.deepEqual([keptRecord('bill', ORG)?.id, keptRecord('gone', ORG), keptRecord(null, undefined)], ['will', null, null]);
    const dlg = read('src/components/modals/ActivityDetailDialog.jsx');
    const at = dlg.indexOf('    const contactName = '), end = dlg.indexOf('    const opp = ', at);
    const shown = new Function('a', 'contacts', 'accounts', 'keptRecord', 'logContactIds', 'nameOfContact', `${dlg.slice(at, end)}; return [contactName, accountName];`);
    const draw = (a) => shown(a, ORG, ACC, keptRecord, logContactIds, contactName);
    assert.deepEqual(draw({ contactId: 'bill', contactIds: ['bill', 'ann', 'will'], accountId: 'old' }), ['William Stone, Ann Lee', 'New']);
    assert.deepEqual(draw({ contactId: 'gone', contactIds: ['gone'] }), ['', '']);
});

test('CM14 the merge window counts what the merge moves: an activity or task naming the contact second, once', () => {
    const src = read('src/components/modals/ContactMergeReviewModal.jsx');
    const from = src.indexOf('        const liveContacts = unarchived(contacts);'), to = src.indexOf('    }, [opportunities, activities, tasks, contacts, aId, bId]);', from);
    const countsFor = new Function('unarchived', 'contacts', 'opportunities', 'activities', 'tasks', 'aId', 'bId', 'logContactIds', src.slice(from, to))((l) => l, LIVE, ROWS.opportunities, ROWS.activities, [...ROWS.tasks, { id: 't2', contactId: 'ann', contacts: [{ id: 'ann', primary: true }, { id: 'bill' }] }], 'will', 'bill', logContactIds);
    const c = countsFor({ id: 'bill' });
    assert.deepEqual([c.opps, c.activities, c.tasks, c.orgChart, c.total], [1, 2, 2, 1, 6]);
    assert.equal(countsFor({ id: 'will' }).total, 0);
});
