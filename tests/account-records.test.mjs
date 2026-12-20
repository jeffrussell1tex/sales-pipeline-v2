// tests/account-records.test.mjs
//
// What belongs to an account, and how warm it is (state §0.339; OPEN_ITEMS "Found by §0.337's map" (17); Jeff, 7 Dec:
// "Account, deals, contacts", "Neither twin", "Done, up to today, any type", "Roll them up", "Every account reader",
// "Fix them", "Move them out").
//
// Before: the Accounts tab's warmth matched an account's activities by `a.company` and its tasks by `t.account` — keys
// no row carries — and its deals by their name text: a call, an email or a completed task logged on the account itself
// never warmed it ("—", cold), two accounts of one name shared each other's pipeline, a deal linked to a renamed account
// was dropped, a future-dated activity read "Today" and hot, a task reopened through its Status still counted as done,
// and a sub-account's deals and logs counted on no row. The account rail, Reports' account timeline and the Contacts
// tab's company card each had a rule of their own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    accountLinks, logContactIds, logAccountIds, belongsToAccount, taskDone, dealOpen, touchDayOf, warmthOf,
    accountStandings, logAccountName, contactsLastTouch,
} from '../src/utils/accountRecords.js';
import { bookLanes, touchFilterHolds, listOrder, exportOrder, RECENT_DAYS } from '../src/utils/accountBook.js';
import { statusOf, statusMove } from '../src/utils/taskStatus.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const once = (src, text, why = text) => assert.equal(src.split(text).length - 1, 1, `once: ${why}`);
const never = (src, text, why = text) => assert.ok(!src.includes(text), `REGRESSION: ${why}`);

const TODAY = '2026-12-07';

// An org: two accounts named Acme (UKG's twin "Shell - Port Allen" in miniature); Beacon, with an account merged into
// it (Old Co), a business unit and a site under the unit; two accounts whose parent links make a loop.
const ACCOUNTS = [
    { id: 'acc_a', name: 'Acme' },
    { id: 'acc_a2', name: 'Acme' },
    { id: 'acc_b', name: 'Beacon' },
    { id: 'acc_old', name: 'Old Co', mergeArchived: true, mergedIntoId: 'acc_b' },
    { id: 'acc_bu', name: 'Beacon - East', parentAccountId: 'acc_b', accountTier: 'business unit' },
    { id: 'acc_site', name: 'Beacon - East Plant', parentAccountId: 'acc_bu', accountTier: 'site' },
    { id: 'acc_l1', name: 'Loop One', parentAccountId: 'acc_l2' },
    { id: 'acc_l2', name: 'Loop Two', parentAccountId: 'acc_l1' },
    { id: 'acc_lone', name: 'Lone' },
    // a sub-account of Beacon's since merged into Lone: counted in neither family (the review's merged-away skip)
    { id: 'acc_oldsub', name: 'Beacon - West', parentAccountId: 'acc_b', mergeArchived: true, mergedIntoId: 'acc_lone' },
];
const DEALS = [
    { id: 'd_renamed', accountId: 'acc_b', account: 'Beacon (old name)', stage: 'Discovery', arr: '1000' },
    { id: 'd_twin', account: 'Acme', stage: 'Discovery', arr: '500' },                 // no link, a name two share
    { id: 'd_merged', accountId: 'acc_old', account: 'Old Co', stage: 'Proposal', arr: '200' },
    { id: 'd_bu', accountId: 'acc_bu', account: 'Beacon - East', stage: 'Discovery', arr: '300' },
    { id: 'd_won', accountId: 'acc_b', account: 'Beacon', stage: 'Closed Won', arr: '999' },
    { id: 'd_lost', accountId: 'acc_b', account: 'Beacon', stage: 'Closed Lost', arr: '999' },
    { id: 'd_typed', account: 'LONE', stage: 'Discovery', arr: '50' },                  // no link, one live account
];
const CONTACTS = [
    { id: 'c_linked', accountId: 'acc_b', company: 'Something else' },
    { id: 'c_unlinked', company: 'Beacon' },
    { id: 'c_twin', company: 'Acme' },
    { id: 'c_dup', accountId: 'acc_b', mergeArchived: true, mergedIntoId: 'c_linked' },
    { id: 'c_onold', accountId: 'acc_old' },
    { id: 'c_site', accountId: 'acc_site' },
];
const links = accountLinks({ accounts: ACCOUNTS, deals: DEALS, contacts: CONTACTS });
const ids = (set) => [...set].sort();

test('accountLinks: a deal stands on its link — a renamed account, a merged one on its survivor — and an unlinked deal on the ONE live account of its name, never twins ("Neither twin")', () => {
    assert.equal(links.dealAccountOf('d_renamed'), 'acc_b', 'by its link, whatever name it carries');
    assert.equal(links.dealAccountOf('d_merged'), 'acc_b', 'a deal on an account merged away stands on its survivor');
    assert.equal(links.dealAccountOf('d_twin'), '', 'two live accounts named Acme: neither');
    assert.equal(links.dealAccountOf('d_typed'), 'acc_lone', 'the one live account the name reads as, any case');
    assert.equal(links.dealAccountOf('d_bu'), 'acc_bu');
    assert.equal(links.dealAccountOf('nope'), '');
});

test("accountLinks: a contact belongs to its link's account — one merged away on its survivor — else the one live account its company names; a merged-away contact keeps its own", () => {
    assert.equal(links.contactAccountOf('c_linked'), 'acc_b', 'by the link, not the company text');
    assert.equal(links.contactAccountOf('c_unlinked'), 'acc_b', 'no link: the one live account its company names');
    assert.equal(links.contactAccountOf('c_twin'), '', 'a company two accounts share: none');
    assert.equal(links.contactAccountOf('c_dup'), 'acc_b', "a contact merged into another is still in the list, its account its link's");
    assert.equal(links.contactAccountOf('c_onold'), 'acc_b', 'linked to an account merged away: its survivor');
    assert.equal(links.liveOf('acc_old'), 'acc_b');
    assert.equal(links.liveOf('acc_gone'), 'acc_gone', "an id the list does not hold (another rep's, or deleted) stands for itself");
    assert.equal(links.nameOf('acc_gone'), '', 'and names nothing');
    assert.equal(links.liveOf(''), '');
    assert.equal(links.nameOf('acc_old'), 'Beacon', 'a merged-away id names its survivor');
});

test("accountLinks over the app's whole lists, merged-away rows in them: what names an account merged away stands on the one it was merged into — its deals, by link or by a name only it had, its contacts, its sub-accounts — and an Undo gives them back (the merged-away guard's resolver)", () => {
    const accounts = [
        { id: 'a_live', name: 'Resinall' },
        { id: 'a_gone', name: 'Resinall, Inc.', mergeArchived: true, mergedIntoId: 'a_live' },
        { id: 'a_plant', name: 'Resinall Plant', parentAccountId: 'a_gone' },
    ];
    const deals = [{ id: 'd_link', accountId: 'a_gone', account: 'Resinall, Inc.' }, { id: 'd_name', account: 'Resinall, Inc.' }];
    const contacts = [{ id: 'c_link', accountId: 'a_gone' }, { id: 'c_dup', accountId: 'a_live', mergeArchived: true, mergedIntoId: 'c_x' }];
    const l = accountLinks({ accounts, deals, contacts });
    assert.deepEqual([l.dealAccountOf('d_link'), l.dealAccountOf('d_name'), l.contactAccountOf('c_link'), l.contactAccountOf('c_dup')], ['a_live', 'a_live', 'a_live', 'a_live']);
    assert.deepEqual(ids(l.familyOf('a_live')), ['a_live', 'a_plant'], "the merged-away account's sub-account stands under its survivor");
    assert.equal(l.nameOf('a_gone'), 'Resinall');
    const back = accountLinks({ accounts: accounts.map((a) => (a.id === 'a_gone' ? { ...a, mergeArchived: false, mergedIntoId: null } : a)), deals, contacts });
    assert.deepEqual([back.dealAccountOf('d_link'), back.dealAccountOf('d_name'), back.contactAccountOf('c_link')], ['a_gone', 'a_gone', 'a_gone'], 'Undo: back on "Resinall, Inc."');
    assert.deepEqual(ids(back.familyOf('a_live')), ['a_live']);
});

test('accountLinks: a family is the account and every live sub-account beneath it, each once — a loop stops ("Roll them up")', () => {
    assert.deepEqual(ids(links.familyOf('acc_b')), ['acc_b', 'acc_bu', 'acc_site'], 'the unit and the site under it');
    assert.deepEqual(ids(links.familyOf('acc_b', false)), ['acc_b'], 'not rolled up: the account alone');
    assert.deepEqual(ids(links.familyOf('acc_bu')), ['acc_bu', 'acc_site']);
    assert.deepEqual(ids(links.familyOf('acc_l1')), ['acc_l1', 'acc_l2'], 'a loop: each once, and it ends');
    assert.equal(links.subCountOf('acc_b'), 2);
    assert.equal(links.subCountOf('acc_lone'), 0, "a sub-account merged into it is not its child — it went where its merge put it, under no parent");
    assert.ok(!links.familyOf('acc_b').has('acc_oldsub'), "REGRESSION: a merged-away sub-account counted in its old parent's family");
    assert.deepEqual(ids(links.familyOf('acc_old')), ['acc_b', 'acc_bu', 'acc_site'], "an id merged away reads its survivor's family");
});

test("logAccountIds: a log belongs to its own account, its deal's and its contacts' — every road, each once (\"Account, deals, contacts\")", () => {
    assert.deepEqual(ids(logAccountIds({ accountId: 'acc_b' }, links)), ['acc_b'], 'logged on the account, no deal');
    assert.deepEqual(ids(logAccountIds({ accountId: 'acc_old' }, links)), ['acc_b'], 'logged on an account since merged into it');
    assert.deepEqual(ids(logAccountIds({ opportunityId: 'd_renamed' }, links)), ['acc_b'], "on a deal linked to it by id, whatever the deal's name");
    assert.deepEqual(ids(logAccountIds({ opportunityId: 'd_twin' }, links)), [], 'on a twin-named unlinked deal: neither twin');
    assert.deepEqual(ids(logAccountIds({ contactId: 'c_unlinked' }, links)), ['acc_b'], 'a Quick Log call to a contact, no deal');
    assert.deepEqual(ids(logAccountIds({ contactIds: ['c_twin', 'c_dup'] }, links)), ['acc_b'], 'contactIds, a merged-away duplicate among them');
    assert.deepEqual(ids(logAccountIds({ contacts: [{ id: 'c_site', name: 'Ann' }] }, links)), ['acc_site'], "a task's chips, as objects");
    assert.deepEqual(ids(logAccountIds({ contacts: ['c_linked'] }, links)), ['acc_b'], "a task's chips, as ids");
    assert.deepEqual(ids(logAccountIds({ accountId: 'acc_lone', opportunityId: 'd_bu' }, links)), ['acc_bu', 'acc_lone'], 'its account and its deal apart: both');
    assert.deepEqual(ids(logAccountIds({ company: 'Beacon', companyName: 'Beacon', account: 'Beacon' }, links)), [], 'no name field is a link (no such columns)');
    assert.deepEqual(logContactIds({ contactId: 'x', contactIds: ['x', 'y'], contacts: [{ id: 'z' }, 'y', null] }), ['x', 'y', 'z']);
    assert.equal(belongsToAccount({ accountId: 'acc_site' }, 'acc_b', links), false, 'the rail and the timeline read the account alone');
    assert.equal(belongsToAccount({ accountId: 'acc_site' }, 'acc_b', links, true), true, 'rolled up: its family');
    assert.equal(belongsToAccount({ accountId: 'acc_b' }, 'acc_gone', links), false);
});

test('a touch: done, up to today, any type — an activity by its date (its making day when it has none), a task by its Status ("Done, up to today, any type")', () => {
    assert.equal(touchDayOf({ date: '2026-12-01' }, 'activity', TODAY), '2026-12-01');
    assert.equal(touchDayOf({ date: TODAY }, 'activity', TODAY), TODAY);
    assert.equal(touchDayOf({ date: '2026-12-08' }, 'activity', TODAY), '', 'planned for tomorrow: not a touch');
    assert.equal(touchDayOf({ date: '', createdAt: '2026-11-20T15:00:00' }, 'activity', TODAY), '2026-11-20', 'undated: the day it was made');
    assert.equal(touchDayOf({ date: null, createdAt: null }, 'activity', TODAY), '');
    assert.equal(touchDayOf({ type: 'Note', date: '2026-12-02' }, 'activity', TODAY), '2026-12-02', 'a Note counts');
    assert.equal(touchDayOf({ status: 'Completed', completedDate: '2026-12-03', dueDate: '2026-12-10' }, 'task', TODAY), '2026-12-03');
    assert.equal(touchDayOf({ status: 'Open', completed: true, completedDate: '2026-12-03' }, 'task', TODAY), '', 'reopened through its Status: not done');
    assert.equal(touchDayOf({ completed: true, completedDate: '2026-12-03' }, 'task', TODAY), '2026-12-03', 'no status: the completed flag');
    assert.equal(touchDayOf({ status: 'Completed', dueDate: '2027-01-15' }, 'task', TODAY), '', 'done by Status, its day ahead: not a touch yet');
    assert.equal(touchDayOf({ status: 'Open', dueDate: '2026-12-01' }, 'task', TODAY), '', 'an open task is no touch');
    assert.equal(taskDone({ status: 'Completed' }), true);
    assert.equal(taskDone({ status: 'In-Process', completed: true }), false);
    assert.equal(dealOpen({ stage: 'Closed Won' }) || dealOpen({ stage: 'Closed Lost' }), false);
    assert.equal(dealOpen({ stage: 'Discovery' }), true);
});

test('warmthOf: the thresholds as they were — with open pipeline hot under 7 days, warm under 30, cool under 90; without, warm under 14, cool under 60', () => {
    assert.deepEqual([0, 6, 7, 29, 30, 89, 90, null].map((d) => warmthOf(1, d)), ['hot', 'hot', 'warm', 'warm', 'cool', 'cool', 'cold', 'cold']);
    assert.deepEqual([0, 13, 14, 59, 60, null].map((d) => warmthOf(0, d)), ['warm', 'warm', 'cool', 'cool', 'cold', 'cold']);
});

const ACTIVITIES = [
    { id: 'a_own', accountId: 'acc_b', date: '2026-11-01' },
    { id: 'a_contact', contactId: 'c_unlinked', date: '2026-11-20' },
    { id: 'a_future', accountId: 'acc_b', date: '2027-02-01' },
    { id: 'a_site', accountId: 'acc_site', date: '', createdAt: '2026-12-05T10:00:00' },
    { id: 'a_twin', opportunityId: 'd_twin', date: TODAY },
    { id: 'a_lone', accountId: 'acc_lone', date: '2026-08-01' },
];
const TASKS = [
    { id: 't_done', accountId: 'acc_a', status: 'Completed', completedDate: '2026-12-06' },
    { id: 't_reopened', accountId: 'acc_a2', status: 'Open', completed: true, completedDate: TODAY },
    { id: 't_chip', contacts: [{ id: 'c_linked' }], status: 'Completed', completedDate: '2026-11-25' },
];

test('accountStandings: each row its open deals by link, rolled up, and its latest touch — the cases (17) left out', () => {
    const rows = ['acc_a', 'acc_a2', 'acc_b', 'acc_bu', 'acc_lone', 'acc_l1'];
    const s = accountStandings(rows, links, { deals: DEALS, activities: ACTIVITIES, tasks: TASKS, today: TODAY });
    const b = s.get('acc_b');
    assert.deepEqual(b.activeOpps.map((o) => o.id).sort(), ['d_bu', 'd_merged', 'd_renamed'], 'by link, a merged-away account\'s, the unit\'s; never a close');
    assert.equal(b.pipeline, 1500);
    assert.equal(b.subAccounts, 2);
    assert.equal(b.lastTouch.day, '2026-12-05', "the site's undated log, by its making day — rolled up into the parent");
    assert.equal(b.lastTouch.kind, 'activity');
    assert.equal(b.daysSince, 2);
    assert.equal(b.warmth, 'hot');
    const own = accountStandings(['acc_b'], links, { deals: DEALS, activities: ACTIVITIES, tasks: TASKS, today: TODAY, rollUp: false }).get('acc_b');
    assert.equal(own.lastTouch.day, '2026-11-25', "the account alone: a task's chip naming its contact");
    assert.equal(own.pipeline, 1200);
    assert.equal(s.get('acc_a').lastTouch.day, '2026-12-06', 'a completed task logged on the account itself');
    assert.equal(s.get('acc_a').pipeline, 0, "the twin-named unlinked deal counts on neither Acme");
    assert.equal(s.get('acc_a2').lastTouch, null, 'a task reopened through its Status is no touch, and the twin deal\'s log goes to neither');
    assert.equal(s.get('acc_a2').warmth, 'cold');
    assert.equal(s.get('acc_lone').pipeline, 50, 'an unlinked deal typed in any case, the one account of its name');
    assert.equal(s.get('acc_lone').daysSince, 128);
    assert.equal(s.get('acc_lone').warmth, 'cold', 'open pipeline, 90+ days');
    assert.equal(s.get('acc_l1').subAccounts, 1, 'a loop counted once');
    const noFuture = accountStandings(['acc_b'], links, { deals: [], activities: [ACTIVITIES[2], ACTIVITIES[0]], tasks: [], today: TODAY, rollUp: false }).get('acc_b');
    assert.equal(noFuture.lastTouch.day, '2026-11-01', 'a log dated after today never hides the real last touch');
});

test("logAccountName: Home's plate and the Tasks tab name a log's account by its links — its own, its deal's, then (asked) a contact's", () => {
    assert.equal(logAccountName({ accountId: 'acc_old' }, links, DEALS), 'Beacon');
    assert.equal(logAccountName({ opportunityId: 'd_renamed' }, links, DEALS), 'Beacon');
    assert.equal(logAccountName({ opportunityId: 'd_twin' }, links, DEALS), 'Acme', 'a deal on no account the list holds: the name it carries');
    assert.equal(logAccountName({ contactId: 'c_unlinked' }, links, DEALS), '', 'contacts only when asked');
    assert.equal(logAccountName({ contactId: 'c_unlinked' }, links, DEALS, { viaContacts: true }), 'Beacon');
    assert.equal(logAccountName({ account: 'Beacon' }, links, DEALS), '', 'no such column');
    assert.equal(logAccountName({ contactIds: ['c_twin', 'c_unlinked'] }, links, DEALS, { viaContacts: true }), 'Beacon', 'the first contact on an account the list holds');
});

// A Sales Rep's list holds their own accounts and the unassigned (accounts.mjs, the 'own' read scope); their deals,
// contacts and logs can name an account of another rep's by id (the batch's review — Karen's case).
test("an account the caller's list does not hold stands for itself: what links to it by id is read together — the Contacts card's pipeline, Meeting prep's contacts, the Tasks tab's company", () => {
    const accounts = [{ id: 'acc_mine', name: 'Mine Co' }];
    const deals = [{ id: 'd_hidden', accountId: 'acc_theirs', account: 'Theirs Inc', stage: 'Discovery', arr: '700' }];
    const contacts = [
        { id: 'c_h1', accountId: 'acc_theirs', company: 'Theirs Inc' },
        { id: 'c_h2', accountId: 'acc_theirs', company: 'Theirs' },
        { id: 'c_text', company: 'Freehand LLC' },
    ];
    const l = accountLinks({ accounts, deals, contacts });
    assert.equal(l.dealAccountOf('d_hidden'), 'acc_theirs', "the deal's link, though the list lacks it");
    assert.deepEqual([l.contactAccountOf('c_h1'), l.contactAccountOf('c_h2')], ['acc_theirs', 'acc_theirs'], 'its contacts with it (Meeting prep)');
    assert.equal(l.contactAccountOf('c_text'), '', 'a company no account has: none');
    const s = accountStandings(['acc_theirs'], l, { deals, activities: [{ contactId: 'c_h2', date: '2026-12-01' }], tasks: [], today: TODAY }).get('acc_theirs');
    assert.equal(s.pipeline, 700, "the Contacts card's Open pipe: the rep's own deal on it");
    assert.equal(s.lastTouch.day, '2026-12-01');
    assert.equal(logAccountName({ contactId: 'c_h1' }, l, deals, { viaContacts: true }), 'Theirs Inc', "the Tasks tab: no name the list holds — the contact's company as typed");
    assert.equal(logAccountName({ contactId: 'c_text' }, l, deals, { viaContacts: true }), 'Freehand LLC');
    assert.equal(logAccountName({ opportunityId: 'd_hidden' }, l, deals), 'Theirs Inc', 'a deal on it: the name the deal carries');
    assert.equal(l.contactCompanyOf('nope'), '');
});

test("contactsLastTouch: the Contacts card of a company that is no account reads the latest done log naming one of its contacts", () => {
    const acts = [
        { contactId: 'c1', date: '2026-11-01' },
        { contactIds: ['c9', 'c2'], date: '2026-12-02' },
        { contactId: 'c1', date: '2026-11-20' },
        { contactId: 'c1', date: '2027-03-01' },
        { contactId: 'c3', date: '2026-12-06' },
    ];
    const tasks = [{ contacts: [{ id: 'c2' }], status: 'Completed', completedDate: '2026-12-04' }, { contactId: 'c1', status: 'Open', dueDate: '2026-12-05' }];
    assert.equal(contactsLastTouch(['c1', 'c2'], { activities: acts, tasks, today: TODAY }), '2026-12-04', 'the latest, wherever it is read; a planned call and an open task are none');
    assert.equal(contactsLastTouch(['c1'], { activities: acts, tasks, today: TODAY }), '2026-11-20');
    assert.equal(contactsLastTouch([], { activities: acts, tasks, today: TODAY }), '');
});

test('statusMove: a task\'s Status, its completed flag and the day it was done move together — the rail\'s Status select and the Tasks tab\'s Complete alike (the batch\'s review)', () => {
    const open = { status: 'Open', completed: false, completedDate: null, dueDate: '2026-10-01' };
    assert.deepEqual(statusMove(open, 'Completed', TODAY), { status: 'Completed', completed: true, completedDate: TODAY }, 'done today: today, not its due day');
    assert.deepEqual(statusMove(null, 'Completed', TODAY), { status: 'Completed', completed: true, completedDate: TODAY }, 'a new task saved as Completed');
    const done = { status: 'Completed', completed: true, completedDate: '2026-12-01' };
    assert.deepEqual(statusMove(done, 'Completed', TODAY), { status: 'Completed', completed: true, completedDate: '2026-12-01' }, 'saved again: the day it was done');
    assert.deepEqual(statusMove(done, 'Open', TODAY), { status: 'Open', completed: false, completedDate: '2026-12-01' }, 'reopened: not done, the day kept (the toggle\'s rule)');
    assert.deepEqual(statusMove({ ...done, completedDate: '2026-11-01', status: 'Open', completed: false }, 'Completed', TODAY).completedDate, TODAY, 'done again: today');
    assert.deepEqual(statusMove(open, 'In-Process', TODAY), { status: 'In-Process', completed: false, completedDate: null });
    // A row the rail's old Status select left: Completed, no flag, no day — its Mark Complete (or any save) takes today,
    // never the due day (the second review).
    const legacy = { status: 'Completed', completed: false, completedDate: null, dueDate: '2026-12-20' };
    assert.deepEqual(statusMove(legacy, 'Completed', TODAY), { status: 'Completed', completed: true, completedDate: TODAY });
    assert.equal(touchDayOf({ ...legacy, ...statusMove(legacy, 'Completed', TODAY) }, 'task', TODAY), TODAY, 'a touch today');
    assert.equal(statusMove({ ...legacy, completedDate: '2026-11-30' }, 'Completed', TODAY).completedDate, '2026-11-30', 'a day it holds stands');
    assert.equal(statusOf({ completed: true }), 'Completed');
    assert.equal(statusOf({ status: 'Open', completed: true }), 'Open', 'the Status first');
    // the screens: the rail's Save, and the hook's Complete and toggle
    const rail = read('src/components/rails/TaskRail.jsx');
    once(rail, "            ...statusMove(isNew ? null : task, formData.status || 'Open', todayLocal()),");
    assert.ok(rail.indexOf('            ...formData,') < rail.indexOf("            ...statusMove(isNew ? null : task") && rail.includes('            ...formData,'), 'after the form, so it decides');
    const hook = read('src/hooks/useTasks.js');
    // Moved in §0.366 (CRITIQUE G7): one move for the toggle and a named status, sent alone with the id.
    once(hook, "        const move = statusMove(current, newStatus !== undefined ? newStatus : (wasCompleted ? 'Open' : 'Completed'), today);");
    once(hook, '            body: JSON.stringify({ id: taskId, ...move }),');
});

test('accountBook: each lane is the set its See all opens, Dormant says what it lists, today sorts first, and the Export follows the view ("Fix them")', () => {
    const st = {
        hotA: { warmth: 'hot', daysSince: 0, pipeline: 10, activeOpps: [{}] },
        recentNoPipe: { warmth: 'warm', daysSince: 3, pipeline: 0, activeOpps: [] },
        weekOld: { warmth: 'warm', daysSince: 7, pipeline: 5, activeOpps: [{}] },
        stalePipe: { warmth: 'cold', daysSince: 100, pipeline: 20, activeOpps: [{}] },
        never: { warmth: 'cold', daysSince: null, pipeline: 0, activeOpps: [] },
        eightDays: { warmth: 'warm', daysSince: 8, pipeline: 0, activeOpps: [] },
    };
    const accts = Object.keys(st).map((k) => ({ id: k, name: k }));
    const lanes = bookLanes(accts, (a) => st[a.id]);
    const lane = (k) => lanes.find((l) => l.key === k);
    assert.deepEqual(lane('recent').accts.map((a) => a.id), ['hotA', 'recentNoPipe', 'weekOld'], 'touched today first (0 read as 999 put it last)');
    assert.equal(lane('recent').seeAll, 'recent');
    assert.deepEqual(accts.filter((a) => touchFilterHolds(st[a.id], 'recent')).map((a) => a.id).sort(), lane('recent').accts.map((a) => a.id).sort(), "See all opens the lane's own set");
    assert.equal(lane('dormant').seeAll, 'cold');
    assert.deepEqual(accts.filter((a) => touchFilterHolds(st[a.id], 'cold')).map((a) => a.id), lane('dormant').accts.map((a) => a.id));
    assert.equal(lane('dormant').subtitle, 'No contact in 60+ days (90+ with open pipeline)', 'its words: open pipeline can be dormant');
    assert.deepEqual(lane('attention').accts.map((a) => a.id), ['stalePipe']);
    assert.deepEqual(lane('pipeline').accts.map((a) => a.id), ['stalePipe', 'hotA', 'weekOld']);
    assert.equal(RECENT_DAYS, 7);
    assert.equal(touchFilterHolds(st.weekOld, 'recent'), true, '7 days: in');
    assert.equal(touchFilterHolds(st.eightDays, 'recent'), false, '8 days: out of "Last 7 days"');
    assert.equal(touchFilterHolds(st.never, 'recent'), false, 'never touched: out');
    assert.equal(touchFilterHolds(st.never, 'all'), true);
    const filtered = [{ name: 'b' }, { name: 'a' }, { name: 'c' }];
    const sorted = [filtered[2], filtered[0], filtered[1]];
    assert.deepEqual(listOrder(filtered, sorted, 'warmth').map((a) => a.name), ['a', 'b', 'c'], 'the List view: A-Z under the default sort');
    assert.deepEqual(listOrder(filtered, sorted, 'pipeline').map((a) => a.name), ['c', 'b', 'a'], 'else the sorted order');
    assert.deepEqual(exportOrder('list', filtered, sorted, 'warmth').map((a) => a.name), ['a', 'b', 'c']);
    assert.deepEqual(exportOrder('signal', filtered, sorted, 'warmth').map((a) => a.name), ['c', 'b', 'a']);
    assert.deepEqual(exportOrder('business', filtered, sorted, 'warmth').map((a) => a.name), ['c', 'b', 'a']);
});

// ── THE WIRING: every screen reads the one rule ─────────────────────────────

test('the Accounts tab: its rows, lanes, filters, sort and Export read accountStandings over accountLinks — no name field, no name match', () => {
    const tab = read('src/Tabs/AccountsTab.jsx');
    once(tab, "import { accountLinks, accountStandings } from '../utils/accountRecords.js';");
    once(tab, "import { bookLanes, inBook, touchFilterHolds, listOrder, exportOrder } from '../utils/accountBook.js';");
    once(tab, '    const links = useMemo(() => accountLinks({ accounts, deals: opportunities, contacts }), [accounts, opportunities, contacts]);');
    once(tab, '        const s = accountStandings(visibleAccounts.map(a => a.id), links, { deals: opportunities, activities, tasks });');
    once(tab, '        const rows = exportOrder(view, filtered, sortedFiltered, sortField).map(a => {');
    once(tab, "            list = list.filter(a => touchFilterHolds(warmthMap[a.id], warmthFilter));");
    for (const gone of ['getWarmth', 'mergeWithCompletedTasks', "(a.company||'')", "(t.account||'')", "(o.account||'').toLowerCase() === accName", "o.stage !== 'Closed Won'"])
        never(tab, gone, `the name rule: ${gone}`);
    never(tab, "(c.company||'').toLowerCase()", 'a contact counted by its company text');
    once(tab, '    const contactCounts = useMemo(() => contactsByAccount(contacts, accounts), [contacts, accounts]);');
});

test('the Accounts tab draws no component defined inside another ("Move them out")', () => {
    const tab = read('src/Tabs/AccountsTab.jsx');
    const body = tab.slice(tab.indexOf('export default function AccountsTab('));
    // Any PascalCase name bound on an indented line — inside the tab's function or any of the module's components —
    // is a component type made anew each render (an ALL-CAPS constant is not one).
    assert.deepEqual([...tab.matchAll(/\n[ \t]+(?:const|let|var|function)\s+([A-Z][a-z]\w*)\s*(?:=|\()/g)].map((m) => m[1]), [],
        'REGRESSION: a component declared inside another — each keystroke in the search box drew every row again');
    assert.deepEqual([...'\nfunction Lane() {\n    const LaneHeader = () => null;\n    const MAX = 3;\n}'.matchAll(/\n[ \t]+(?:const|let|var|function)\s+([A-Z][a-z]\w*)\s*(?:=|\()/g)].map((m) => m[1]),
        ['LaneHeader'], 'the scan finds one inside a module-scope component');
    for (const top of ['function AccountTable(', 'function BusinessBookView(', 'function EmptyState(', 'function TableColumnHeader(', 'function Lane('])
        once(tab, top, `${top} at module scope`);
    once(body, "            {view === 'list'     && <AccountTable rows={listOrder(filtered, sortedFiltered, sortField)} {...tableProps} />}");
    once(body, "            {view === 'signal'   && <AccountTable rows={sortedFiltered} {...tableProps} />}");
    once(body, "            {view === 'business' && <BusinessBookView filtered={filtered} warmthMap={warmthMap} empty={empty} laneProps={laneProps} />}");
});

test('the account rail, Reports\' timeline, the Contacts company card, Home, the Tasks tab and Meeting prep read the same rule', () => {
    const rail = read('src/components/rails/AccountRail.jsx');
    once(rail, "import { accountLinks, belongsToAccount, dealOpen } from '../../utils/accountRecords.js';");
    once(rail, '        return (activities || []).filter(a => belongsToAccount(a, account.id, links))');
    never(rail, "const closed = ['closed won','closed lost','won','lost'];", 'its own closed set');
    never(rail, 'o.account === account.name', 'a deal matched by name');
    // Its Open Opportunities, the line run as written: Beacon's open deals by link, its own (no roll-up), no close.
    const OPEN = '    const openOpps = (opportunities || []).filter(o => !!liveId && dealOpen(o) && links.dealAccountOf(o.id) === liveId);';
    once(rail, OPEN);
    const openOpps = new Function('opportunities', 'liveId', 'dealOpen', 'links', `${OPEN}\nreturn openOpps;`)(DEALS, 'acc_b', dealOpen, links);
    assert.deepEqual(openOpps.map((o) => o.id).sort(), ['d_merged', 'd_renamed'], "REGRESSION: a closed deal, a sub-account's or another account's under the rail's Open Opportunities");
    const reports = read('src/Tabs/ReportsTab.jsx');
    once(reports, '            if (!belongsToAccount(a, selectedAccount.id, links)) return;');
    once(reports, '            if (!belongsToAccount(t, selectedAccount.id, links)) return;');
    never(reports, 'linkedToAccount(', 'the timeline\'s own rule (no contacts)');
    const contactsTab = read('src/Tabs/ContactsTab.jsx');
    never(contactsTab, 'getAccountRollup', 'the name rollup');
    never(contactsTab, "(a.company||'').toLowerCase() === coName", 'a name field');
    once(contactsTab, '        const s = accountStandings([activeCompany.accountId], links, { deals: opportunities, activities, tasks });');
    // The Company view's groups, the memo run as written: by the account each contact belongs to — twins apart, a
    // contact linked to its account under it whatever it typed, another rep's account by its id, named as typed.
    const a = contactsTab.indexOf('    const companyList = useMemo(() => {');
    const b = contactsTab.indexOf('    }, [sorted, contactsSortBy, links]);', a);
    assert.ok(a > 0 && b > a, 'the Company view memo');
    once(contactsTab, "            const key = accountId ? `acc:${accountId}` : `co:${name}`;");
    // A card is picked by its key — two of one name are two cards — and one that is no account reads its contacts' logs.
    once(contactsTab, '        ? companyList.find(c => c.key === selectedCompany) || companyList[0]');
    assert.equal(contactsTab.split('setSelectedCompany(co.key)').length - 1, 1, 'a click stores the key');
    assert.equal(contactsTab.split('setSelectedCompany(companyList[0].key)').length - 1, 2, 'the auto-select stores the key');
    never(contactsTab, 'c.name === selectedCompany', 'a card picked by its name');
    once(contactsTab, '        return contactsLastTouch(activeCompany.contacts.map(c => c.id), { activities, tasks }) || null;');
    const memo = contactsTab.slice(a, b) + '    }, [sorted, contactsSortBy, links]);\nreturn companyList;';
    const sorted = [
        { id: 'c_linked', accountId: 'acc_b', company: 'Something else' },
        { id: 'c_unlinked', company: 'Beacon' },
        { id: 'c_twin', company: 'Acme' },
        { id: 'c_free', company: 'Freehand LLC' },
        { id: 'c_theirs', accountId: 'acc_theirs', company: 'Theirs Inc' },
    ];
    const l = accountLinks({ accounts: ACCOUNTS, deals: DEALS, contacts: sorted });
    const got = new Function('useMemo', 'contactsSortBy', 'sorted', 'links', memo)((f) => f(), 'company', sorted, l);
    assert.deepEqual(got.map((g) => [g.key, g.name, g.contacts.map((c) => c.id)]), [
        ['co:Acme', 'Acme', ['c_twin']],
        ['acc:acc_b', 'Beacon', ['c_linked', 'c_unlinked']],
        ['co:Freehand LLC', 'Freehand LLC', ['c_free']],
        ['acc:acc_theirs', 'Theirs Inc', ['c_theirs']],
    ], 'REGRESSION: the Company view groups by the company text — a linked contact apart from its account, twins one card');
    never(read('src/App.jsx'), 'getAccountRollup', 'the name rollup');
    never(read('src/hooks/useAccounts.js'), 'getAccountRollup', 'its stub');
    const home = read('src/Tabs/HomeTab.jsx');
    never(home, "t.account || ''", 'no such column');
    assert.equal(home.split("            sub:       [t.type, taskAccount(t)].filter(Boolean).join(' · ') || 'Task',").length - 1, 2, 'the overdue and today lines');
    once(home, '    const taskAccount = (t) => logAccountName(t, plateLinks, opportunities, { viaContacts: true });');
    const tasks = read('src/Tabs/TasksTab.jsx');
    assert.deepEqual(tasks.match(/\b(?:task|item|it|t|a)\.account\b(?!\w)/g), null, 'REGRESSION: a task\'s or activity\'s `account` — no such column');
    assert.equal(tasks.split('accountName: named(').length - 1, 3, 'every feed item named by the one rule: open tasks, done tasks, logs');
    // The feed's namer, run as written: a log on a contact alone names that contact's account, else its company as
    // typed (the Tasks tab's reading before §0.339); one on a deal names the deal's account.
    const NAMED = '        const named = (row) => logAccountName(row, links, opportunities, { viaContacts: true });';
    once(tasks, NAMED);
    const named = new Function('logAccountName', 'links', 'opportunities', `${NAMED}\nreturn named;`)(logAccountName, links, DEALS);
    assert.equal(named({ id: 't1', contactId: 'c_linked' }), 'Beacon', "REGRESSION: a contact's log names no account in the Tasks tab");
    assert.equal(named({ id: 't2', contacts: ['c_twin'] }), 'Acme', "REGRESSION: a contact on no one account loses its company as typed");
    assert.equal(named({ id: 't3', opportunityId: 'd_renamed' }), 'Beacon', "a deal's log names the deal's account");
    const prep = read('src/components/layout/MeetingPrepPanel.jsx');
    never(prep, "a.name?.toLowerCase() === (matchedOpp.account || '').toLowerCase()", 'the first account of the name');
    never(prep, "c.company?.toLowerCase() === (matchedOpp.account || '').toLowerCase()", 'contacts by company text');
});

test('an account says of itself what its columns hold (§0.377): its size as stored, a whole number grouped; a contact or an account flagged Do Not Contact by its column, true alone', async () => {
    const { employeesShown, flaggedDoNotContact } = await import('../src/utils/accountFacts.js');
    assert.deepEqual(['', '  ', null, undefined].map((totalEmployees) => employeesShown({ totalEmployees })), [null, null, null, null]);
    assert.deepEqual([employeesShown({ totalEmployees: '250' }), employeesShown({ totalEmployees: ' 1200 ' }), employeesShown({ totalEmployees: 1200 })], ['250', (1200).toLocaleString(), (1200).toLocaleString()]);
    assert.deepEqual([employeesShown({ totalEmployees: '50-100' }), employeesShown({ totalEmployees: '1e3' })], ['50-100', '1e3'], 'free text as stored — never NaN');
    assert.deepEqual([employeesShown(null), employeesShown({ employeeCount: 50 })], [null, null], 'a name no account has is not read');
    assert.deepEqual([{ doNotContact: true }, { doNotContact: 'true' }, { doNotContact: false }, { isDnc: true }, null].map(flaggedDoNotContact), [true, false, false, false, false]);
    // The calendar's Log meeting (App.jsx, wired in PLAN step 118) reaches its account through its deal: no companyName.
    const app = read('src/App.jsx'), a = app.indexOf('const handleLogFromCalendar'), b = app.indexOf('\n    };', a);
    assert.ok(a >= 0 && b > a, 'the function');
    assert.ok(!app.slice(a, b).includes('companyName:'), 'REGRESSION: companyName is no column of an activity');
});

test("Quick Log stores the account its deal stands on, else its contact's — one the list holds, live — and only columns; a rule's follow-up task carries its task's account", () => {
    const fab = read('src/components/layout/QuickLogFab.jsx');
    for (const k of ['companyName:', 'salesRep:', 'opportunityName:']) never(fab, `                                    ${k}`, `${k} is no column — the server drops it`);
    // Its lines, run as written: a deleted account's id (a contact or a closed deal can still carry one) is never sent —
    // the server refuses it, 404, and the log with it (the second review).
    const LINES = [
        '                                const links = accountLinks({ accounts, deals: opportunities, contacts });',
        '                                const held = (id) => (id && links.nameOf(id) ? id : null);',
        '                                const dealAccount = links.dealAccountOf(quickLogForm.opportunityId);',
    ];
    const ACC = '                                    accountId: dealAccount ? held(dealAccount) : held(links.contactAccountOf(quickLogForm.contactId)),';
    for (const l of [...LINES, ACC]) once(fab, l);
    const accountOf = (form) => new Function('accountLinks', 'accounts', 'opportunities', 'contacts', 'quickLogForm',
        `${LINES.join('\n')}\nreturn ({ ${ACC.trim().replace(/,$/, '')} }).accountId;`)(accountLinks,
        [{ id: 'acc_live', name: 'Live' }, { id: 'acc_c', name: 'Contact Co' }],
        [{ id: 'd_live', accountId: 'acc_live' }, { id: 'd_gone', accountId: 'acc_deleted' }],
        [{ id: 'c_gone', accountId: 'acc_deleted' }, { id: 'c_live', accountId: 'acc_c' }], form);
    assert.equal(accountOf({ opportunityId: 'd_live', contactId: 'c_live' }), 'acc_live', "the deal's account first");
    assert.equal(accountOf({ opportunityId: '', contactId: 'c_live' }), 'acc_c', "no deal: the contact's");
    assert.equal(accountOf({ opportunityId: '', contactId: 'c_gone' }), null, "REGRESSION: a deleted account's id sent — the log refused whole");
    assert.equal(accountOf({ opportunityId: 'd_gone', contactId: 'c_live' }), null, "a deal on an account the list lacks: none, never the contact's other account");
    assert.equal(accountOf({ opportunityId: '', contactId: '' }), null);
    once(fab, '                                if (rq.ok && rq.data?.activity?.id === newActivity.id) setActivities(prev => (prev || []).map(a => (a.id === newActivity.id ? rq.data.activity : a)));',
        'the row as stored takes the place of the one drawn');
    const ev = read('src/utils/automationEvents.js');
    once(ev, '        account_id:     t.accountId ?? null,');
    once(ev, "        accountId:     triggerOf(triggerEvent)?.entity === 'task' ? (d.account_id || null) : null,");
    const disp = read('netlify/functions/dispatch-automations.mjs');
    once(disp, "            if (row.accountId) row.accountId = (await liveIdsInOrg('account', [row.accountId], orgId)).get(row.accountId) || null;");
});
