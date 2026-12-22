// tests/log-rails.test.mjs
//
// State §0.397, guide §18b211 — the screens that log and edit activities and tasks (the batch plan's step 51, its screens half;
// Jeff, 15 Dec, Q9: "A" — "Send only what changed"; 21 Dec: "keep fixing while I am away").
//
// An edit on the task rail or the activity rail sent every field but an untouched link from the copy it opened on: a title
// typed on a task opened before a teammate completed it put it back to Open. A task that had left the list was sent as a new
// one. Mark Complete's notes named the first contact alone. Quick log took no notes, dropped a contact typed and not picked,
// drew an empty box over the closed deal it filed on, and lost its draft to a save on another screen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { settled } from './helpers/settled.mjs';
import { sentBody } from '../src/utils/leaveOut.js';
import { taskSaveOf, untouchedTaskFields, untouchedActivityFields, TASK_GONE_SAVE_WORDS, TASK_GONE_WORDS } from '../src/utils/taskForm.js';
import { doneWhen } from '../src/utils/taskStatus.js';
import { taskDay } from '../src/utils/historyFeed.js';
import { dayOf } from '../src/utils/reportPeriod.js';
import { heldDealWords, quickLogReady } from '../src/utils/quickLog.js';
import { contactTyped } from '../src/utils/taskLinks.js';
import { HIDDEN_DEAL } from '../src/utils/pickLink.js';
import { todayLocal } from '../src/utils/dateLocal.js';

let built;
const app = () => (built ??= bundleOf(`export { default as TaskRail } from './src/components/rails/TaskRail.jsx';
    export { default as ActivityRail } from './src/components/rails/ActivityRail.jsx';
    export { default as QuickLogFab } from './src/components/layout/QuickLogFab.jsx';
    export { default as TasksTab } from './src/Tabs/TasksTab.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useTasks } from './src/hooks/useTasks.js';
    export { useActivities } from './src/hooks/useActivities.js';`));
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const ANN = { id: 'usr_ann', name: 'Ann Rep', userType: 'User', active: true, orgId: 'org_a', clerkUserId: 'user_ann' };
const ACME = Object.freeze({ id: 'a1', orgId: 'org_a', name: 'Acme', accountTier: 'account', parentAccountId: null });
const CARA = Object.freeze({ id: 'c1', orgId: 'org_a', firstName: 'Cara', lastName: 'Lee', title: 'Buyer', accountId: 'a1' });
const DAN = Object.freeze({ id: 'c2', orgId: 'org_a', firstName: 'Dan', lastName: 'Ng', title: '', accountId: 'a1' });
const DEAL = Object.freeze({ id: 'd1', orgId: 'org_a', opportunityName: 'Rollout', account: 'Acme', accountId: 'a1', stage: 'Proposal', ownerId: 'usr_ann' });
const TASK = Object.freeze({ id: 't1', orgId: 'org_a', title: 'Call back', description: 'd', type: 'Call', dueDate: '2026-12-20', dueTime: null, priority: 'Medium', status: 'Open', completed: false, completedDate: null,
    ownerId: 'usr_ann', assignedTo: 'Ann Rep', opportunityId: 'd1', accountId: 'a1', contactId: 'c1', contacts: [{ id: 'c1', name: 'Cara Lee', title: 'Buyer', primary: true }, { id: 'c2', name: 'Dan Ng', title: '', primary: false }] });
const LOG = Object.freeze({ id: 'v1', orgId: 'org_a', type: 'Email', date: '2026-12-01', subject: 's', notes: 'n', accountId: 'a1', opportunityId: 'd1', contactId: 'c1', contactIds: ['c1', 'c2'], author: 'Ann Rep', ownerId: 'usr_ann' });
const READ = Object.fromEntries(['users', 'accounts', 'contacts', 'opportunities', 'tasks', 'activities', 'settings', 'profile'].map((n) => [n, { read: true, error: false }]));
const none = () => {};

// A screen over a small model of the app's state, its saves recorded as sent. `answer`: what the save answers; none — landed.
const over = (name, over0 = {}, values = {}, nodeOf) => {
    page();
    const { AppProvider, setRequestOrg } = app();
    setRequestOrg('org_a');
    const st = { mode: 'edit', id: 't1', tasks: [TASK], open: true, editing: LOG, sent: [], logs: [], answer: null, notices: [], follow: [], done: [], ...over0 };
    const set = (k) => (v) => { st[k] = typeof v === 'function' ? v(st[k]) : v; };
    const saved = (list) => async (data, ctx) => {
        list.push(sentBody(data));
        const a = typeof st.answer === 'function' ? st.answer(data) : st.answer;
        if (a) return a;
        (ctx.setShowTaskModal || ctx.setShowActivityModal)(false);
        return { ok: true };
    };
    const screen = mount(() => createElement(AppProvider, { value: {
        tasks: st.tasks, accounts: [ACME], contacts: [CARA, DAN], opportunities: [DEAL], activities: [], settings: { users: [ANN], taskTypes: ['Call', 'Email'] }, currentUser: 'Ann Rep',
        taskRailId: st.id, setTaskRailId: set('id'), taskRailMode: st.mode, setTaskRailMode: set('mode'), railStack: [], setRailStack: none,
        contactRailId: null, setContactRailId: none, contactRailMode: 'view', setContactRailMode: none, accountRailId: null, setAccountRailId: none, accountRailMode: 'view', setAccountRailMode: none,
        editingTask: null, setEditingTask: none, handleSaveTask: saved(st.sent), handleSaveActivity: saved(name === 'TaskRail' ? st.logs : st.sent), handleDeleteTask: none,
        handleCompleteTask: async (id, to) => { st.done.push([id, to]); return { ok: true }; },
        showActivityModal: st.open, setShowActivityModal: set('open'), editingActivity: st.editing, setEditingActivity: none, activityInitialContext: null, setActivityInitialContext: none, setViewingActivity: none,
        activityModalError: null, setActivityModalError: none, activityModalSaving: false,
        setFollowUpPrompt: (v) => st.follow.push(v), setPressNotices: set('notices'), taskModalError: null, setTaskModalError: none, taskModalSaving: false,
        userRole: 'Admin', escapeBlocked: () => false, myProfile: ANN, myIdHere: 'usr_ann', activeOrgId: 'org_a', canSeeAll: true, loads: READ, ...(typeof values === 'function' ? values(st, set) : values),
    } }, createElement(app()[name])), { nodeOf });
    return Object.assign(st, { screen });
};
const typeIn = (st, label, value) => st.screen.type(st.screen.field(label), value);
const press = async (st, words) => { st.screen.press(st.screen.button(words)); await settled(st.screen.turns(5)); };
const save = (st, words = 'Save Changes') => press(st, words);

test('TR1 a task edit sends only what changed: a title alone, never the Status, the day or the type as the rail opened', async () => {
    const st = over('TaskRail');
    typeIn(st, 'Title *', 'Call them back');
    await save(st);
    assert.deepEqual(st.sent[0], { id: 't1', title: 'Call them back' }, 'REGRESSION: a title edit sent the Status as the rail opened — a teammate\'s Complete put back to Open');
    // The Status changed: the flag and the day with it, judged from the task the rail opened on.
    const done = over('TaskRail');
    typeIn(done, 'Status', 'Completed');
    done.tasks = [{ ...TASK, status: 'Completed', completed: true, completedDate: '2026-12-02' }];
    done.screen.settle();
    await save(done);
    assert.deepEqual(done.sent[0], { id: 't1', status: 'Completed', completed: true, completedDate: todayLocal() });
    // A done task that holds no day: a title edit dates nothing.
    const legacy = over('TaskRail', { tasks: [{ ...TASK, status: 'Completed', completed: false }] });
    typeIn(legacy, 'Title *', 'x');
    await save(legacy);
    assert.deepEqual(legacy.sent[0], { id: 't1', title: 'x' });
});

test('TR2 an answer that proved nothing sends again what went out, typed back too; a refusal in words starts afresh; the hook answers which', async () => {
    const st = over('TaskRail', { answer: { unproven: true } });
    typeIn(st, 'Title *', 'B');
    typeIn(st, 'Status', 'Completed');
    await save(st);
    typeIn(st, 'Title *', 'Call back');
    typeIn(st, 'Status', 'Open');
    await save(st);
    assert.deepEqual(st.sent[1], { id: 't1', title: 'Call back', status: 'Open', completed: false, completedDate: null }, 'typed back after an answer that proved nothing: sent, so a first that landed is put back');
    // The links and the owner too: a chip taken off, the Account cleared and another owner picked, then each put back.
    const BOB = { ...ANN, id: 'usr_bob', name: 'Bob Rep' };
    const links = over('TaskRail', { answer: { unproven: true } }, { settings: { users: [ANN, BOB], taskTypes: ['Call', 'Email'] } });
    const { screen } = links, owner = (id) => screen.type(screen.labelled('Assigned To'), id);
    screen.press(screen.labelled('Remove Dan Ng')); typeIn(links, 'Account', ''); typeIn(links, 'Opportunity', ''); owner('usr_bob');
    await save(links);
    assert.deepEqual([links.sent[0].contacts.map((c) => c.id), links.sent[0].accountId, links.sent[0].opportunityId, links.sent[0].ownerId], [['c1'], '', '', 'usr_bob']);
    typeIn(links, 'Contact', 'Dan'); screen.press(screen.one((n) => n.type === 'div' && n.props.onClick && screen.textOf(n) === 'Dan Ng', 'Dan\'s row')); typeIn(links, 'Account', 'Acme'); typeIn(links, 'Opportunity', 'Rollout'); owner('usr_ann');
    await save(links);
    assert.deepEqual([links.sent[1].contacts.map((c) => c.id), links.sent[1].contactId, links.sent[1].accountId, links.sent[1].opportunityId, links.sent[1].ownerId], [['c1', 'c2'], 'c1', 'a1', 'd1', 'usr_ann'], 'REGRESSION: a link or the owner put back after an unproven answer was left out');
    // The next task on the same rail starts afresh: compared with itself, nothing of the last one's to send again.
    const T2 = { ...TASK, id: 't2', title: 'Other', description: 'e', type: 'Email', dueDate: '2026-12-28', priority: 'High', status: 'In-Process' };
    st.tasks = [TASK, T2]; st.id = 't2'; st.screen.settle();
    typeIn(st, 'Status', 'Open');
    await save(st);
    assert.deepEqual(st.sent[2], { id: 't2', status: 'Open', completed: false, completedDate: null }, 'REGRESSION: the last task opened judged this one\'s save');
    const no = over('TaskRail', { answer: { ok: false } });
    typeIn(no, 'Title *', 'B');
    await save(no);
    typeIn(no, 'Title *', 'Call back');
    await save(no);
    assert.deepEqual(no.sent[1], { id: 't1' });
});

test('TR3 a task that left the list is said, and an edit of it is never sent as a new task', async () => {
    const st = over('TaskRail');
    typeIn(st, 'Title *', 'B');
    st.tasks = [];
    st.screen.settle();
    await settled(st.screen.turns(2));
    assert.ok(st.screen.text().includes(TASK_GONE_SAVE_WORDS));
    typeIn(st, 'Title *', 'C');
    await save(st);
    assert.deepEqual(st.sent, [], 'REGRESSION: an edit of a deleted task sent as a new one');
    const view = over('TaskRail', { mode: 'view', tasks: [] });
    assert.ok(view.screen.text().includes(TASK_GONE_WORDS));
    assert.ok(!view.screen.text().includes('Task Details') && !view.screen.text().includes('Documents'), 'its rail is that one line');
    assert.ok(!/\b(Open|Medium)\b/.test(view.screen.text()), 'no badge of a task that is not there');
    // A new task is not one that left.
    const made = over('TaskRail', { id: 'new', mode: 'new', tasks: [] });
    assert.ok(!made.screen.text().includes(TASK_GONE_SAVE_WORDS));
});

test('TR4 Mark Complete\'s notes name everyone on the task; notes whose answer proved nothing are said once; the view names them all', async () => {
    const st = over('TaskRail', { mode: 'view' });
    assert.ok(st.screen.text().includes('Cara Lee, Dan Ng'), 'REGRESSION: the view named the first contact alone');
    await press(st, '✓ Complete');
    st.screen.type(st.screen.one((n) => n.type === 'textarea'), 'Talked');
    st.answer = { ok: false, unknown: true, error: 'The activity may have been saved — reload the page to see: The server returned 502.', why: 'The server returned 502.' };
    await press(st, '✓ Mark Complete');
    assert.deepEqual([st.logs[0].contactIds, st.logs[0].contactId], [['c1', 'c2'], 'c1'], 'REGRESSION: the notes logged on the first contact alone');
    assert.ok(st.screen.text().includes('The task is completed — its notes may have been saved — reload the page to see whether they were: The server returned 502.'), st.screen.text());
    assert.ok(!st.screen.text().includes('The activity may have been saved'), 'said once, never one sentence inside another');
    // A contact the server refuses is dropped, the notes saved without them; a notice keeps them all.
    const refused = over('TaskRail', { mode: 'view' });
    await press(refused, '✓ Complete');
    refused.screen.type(refused.screen.one((n) => n.type === 'textarea'), 'Talked');
    refused.answer = (d) => (d.contactIds ? { ok: false, status: 404, field: 'contactIds', error: 'That contact no longer exists' } : null);
    await press(refused, '✓ Mark Complete');
    assert.deepEqual(refused.logs.map((l) => l.contactIds), [['c1', 'c2'], null]);
    // The rail closed while the notes were out, and they were refused: the notice's log names everyone.
    let answer;
    const away = over('TaskRail', { mode: 'view', answer: () => new Promise((r) => { answer = r; }) });
    await press(away, '✓ Complete');
    away.screen.type(away.screen.one((n) => n.type === 'textarea'), 'Talked');
    await press(away, '✓ Mark Complete');
    away.id = null; away.screen.settle();
    answer({ ok: false, error: 'Forbidden' });
    await settled(away.screen.turns(5));
    assert.deepEqual(away.notices.map((n) => [n.refused?.contactIds, n.refused?.contactId]), [[['c1', 'c2'], 'c1']], 'REGRESSION: the notice logged the notes on the first contact alone');
});

test('AR1 an activity edit sends only what changed; after an answer that proved nothing, what went out goes again', async () => {
    const st = over('ActivityRail', { answer: { ok: false, unknown: true } });
    const notes = () => st.screen.one((n) => n.type === 'textarea');
    st.screen.type(notes(), 'fixed');
    await save(st, 'Save Activity');
    assert.deepEqual(st.sent[0], { notes: 'fixed', id: 'v1' }, 'REGRESSION: a notes fix sent the date and the type as the rail opened');
    st.screen.type(notes(), 'n');
    await save(st, 'Save Activity');
    assert.deepEqual(st.sent[1], { notes: 'n', id: 'v1' });
    // The next activity on the same rail starts afresh.
    const other = over('ActivityRail', { answer: { ok: false, unknown: true } });
    other.screen.type(other.screen.one((n) => n.type === 'textarea'), 'fixed');
    await save(other, 'Save Activity');
    other.editing = { ...LOG, id: 'v2', type: 'Call', date: '2026-12-05', notes: 'm' }; other.screen.settle();
    typeIn(other, 'Activity Type', 'Email');
    await save(other, 'Save Activity');
    assert.deepEqual(other.sent[1], { type: 'Email', id: 'v2' }, 'REGRESSION: the last activity opened judged this one\'s save');
    // The links too: a contact taken off and the Company and the deal cleared, then each put back.
    const links = over('ActivityRail', { answer: { ok: false, unknown: true } });
    links.screen.press(links.screen.labelled('Remove Dan Ng')); typeIn(links, 'Company', ''); typeIn(links, 'Opportunity', '');
    await save(links, 'Save Activity');
    assert.deepEqual([links.sent[0].contactIds, links.sent[0].accountId, links.sent[0].opportunityId], [['c1'], '', '']);
    typeIn(links, 'Contacts', 'Dan Ng'); typeIn(links, 'Company', 'Acme'); typeIn(links, 'Opportunity', 'Rollout');
    await save(links, 'Save Activity');
    assert.deepEqual([links.sent[1].contactIds, links.sent[1].contactId, links.sent[1].accountId, links.sent[1].opportunityId], [['c1', 'c2'], 'c1', 'a1', 'd1'], 'REGRESSION: a link put back after an unproven answer was left out');
    const heard = over('ActivityRail', { answer: { ok: false, unknown: false } });
    heard.screen.type(heard.screen.one((n) => n.type === 'textarea'), 'fixed');
    await save(heard, 'Save Activity');
    heard.screen.type(heard.screen.one((n) => n.type === 'textarea'), 'n');
    await save(heard, 'Save Activity');
    assert.deepEqual(heard.sent[1], { id: 'v1' });
});

test('AR2 the day and the type shown are the ones saved: a cleared day is asked for, one with no type says so, a contact not listed reads as the task rail says', async () => {
    const st = over('ActivityRail');
    typeIn(st, 'Date *', '');
    assert.equal(st.screen.field('Date *').props.value, '', 'REGRESSION: a cleared day showed today and saved none');
    await save(st, 'Save Activity');
    assert.deepEqual(st.sent, []);
    assert.ok(st.screen.text().includes('Pick a date.'));
    const old = over('ActivityRail', { editing: { ...LOG, type: null, date: null, contactIds: ['gone'], contactId: 'gone' } });
    assert.equal(old.screen.field('Activity Type').props.value, '');
    assert.ok(old.screen.text().includes('— No type —') && old.screen.text().includes('Contact not in your list'));
    assert.ok(old.screen.labelled('Remove Contact not in your list'), 'the × says whom the chip reads');
    old.screen.type(old.screen.one((n) => n.type === 'textarea'), 'fixed');
    await save(old, 'Save Activity');
    assert.deepEqual(old.sent[0], { notes: 'fixed', id: 'v1' }, 'one that never held a day keeps none');
    const made = over('ActivityRail', { editing: null });
    made.screen.type(made.screen.one((n) => n.type === 'textarea'), 'Talked');
    typeIn(made, 'Date *', '');
    await save(made, 'Log Activity');
    assert.deepEqual(made.sent, [], 'REGRESSION: a new activity saved with no day');
    typeIn(made, 'Date *', '2026-12-03');
    await save(made, 'Log Activity');
    assert.equal(made.sent[0].date, '2026-12-03');
});

test('AR3 a contact typed on the activity rail and not picked is the one of that name, or refused — never dropped, unsaid', async () => {
    for (const editing of [null, { ...LOG, contactIds: ['c2'], contactId: 'c2' }]) {
        const words = editing ? 'Save Activity' : 'Log Activity';
        const st = over('ActivityRail', { editing });
        st.screen.type(st.screen.one((n) => n.type === 'textarea'), 'Talked');
        typeIn(st, 'Contacts', 'Nobody Here');
        await save(st, words);
        assert.deepEqual(st.sent, [], 'REGRESSION: a contact typed and not picked dropped, unsaid');
        assert.ok(st.screen.text().includes('“Nobody Here” isn\'t a saved contact.'), st.screen.text());
        typeIn(st, 'Contacts', 'cara lee');
        await save(st, words);
        assert.deepEqual([st.sent[0].contactIds, st.sent[0].contactId], editing ? [['c2', 'c1'], 'c2'] : [['c1'], 'c1']);
    }
    // Typed on one activity, never carried to the next.
    const st = over('ActivityRail');
    typeIn(st, 'Contacts', 'Nobody Here');
    st.editing = { ...LOG, id: 'v2' }; st.screen.settle();
    assert.equal(st.screen.field('Contacts').props.value, '');
});

const FORM = { type: 'Call', notes: 'Talked', opportunityId: '', contactId: '', contactSearch: '' };
const quick = (form = {}, deals = [DEAL]) => over('QuickLogFab', { form: { ...FORM, ...form }, results: [], quickOpen: true, acts: [] }, (st, set) => ({
    activeTab: 'home', visibleAllPipelines: deals.filter((d) => d.ownerId === 'usr_ann'), opportunities: deals, allPipelines: [], addAudit: none, activities: st.acts, setActivities: set('acts'),
    quickLogOpen: st.quickOpen, setQuickLogOpen: set('quickOpen'), quickLogForm: st.form, setQuickLogForm: set('form'), quickLogContactResults: st.results, setQuickLogContactResults: set('results'),
    followUpPrompt: null, isMobile: false, setUndoToast: none, adoptDealScores: none, loadActivities: none,
}));
const posting = async (answer, run) => {
    const real = globalThis.fetch, bodies = [];
    globalThis.fetch = async (_u, o) => { bodies.push(JSON.parse(o.body)); return answer(bodies); };
    try { return await run(bodies); } finally { globalThis.fetch = real; }
};
const reply = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body), headers: new Map() });

test('QL1 a kept draft\'s deal, closed or gone since, is drawn as itself — never an empty box over the deal the log is filed on', () => {
    const label = (o) => o.opportunityName;
    assert.equal(heldDealWords('d1', [DEAL], [DEAL], label), null);
    assert.equal(heldDealWords('', [], [DEAL], label), null);
    assert.equal(heldDealWords('d1', [], [{ ...DEAL, stage: 'Closed Won' }], label), 'Rollout (not in your open deals)');
    assert.equal(heldDealWords('d1', [], [], label), HIDDEN_DEAL);
    const st = quick({ opportunityId: 'd1' }, [{ ...DEAL, stage: 'Closed Won' }]);
    const held = st.screen.all((n) => n.type === 'option' && n.props.value === 'd1');
    assert.deepEqual(held.map((n) => [st.screen.textOf(n), n.props.disabled]), [['Rollout (not in your open deals)', true]]);
    // Closed and another member's: in the lists, not in this one's view.
    const others = quick({ opportunityId: 'd1' }, [{ ...DEAL, stage: 'Closed Won', ownerId: 'usr_bob' }]);
    assert.equal(others.screen.textOf(others.screen.one((n) => n.type === 'option' && n.props.value === 'd1')), 'Rollout (not in your open deals)');
    assert.equal(quick({ opportunityId: 'd1' }).screen.all((n) => n.type === 'option' && n.props.value === 'd1').length, 1, 'an open one once');
});

test('QL2 a contact typed and not picked is the one live contact of the name, or refused; notes are asked for', async () => {
    const twin = { ...CARA, id: 'c9' };
    assert.deepEqual(quickLogReady({ ...FORM, contactSearch: 'cara lee' }, [CARA, DAN]), { contactId: 'c1' });
    assert.deepEqual(quickLogReady({ ...FORM, contactId: 'c9', contactSearch: 'Cara Lee' }, [CARA, twin]), { contactId: 'c9' }, 'the one picked, a namesake beside them');
    assert.deepEqual(quickLogReady(FORM, [CARA]), { contactId: '' });
    assert.match(quickLogReady({ ...FORM, contactSearch: 'Cara Lee' }, [CARA, twin]).error, /^More than one contact is named “Cara Lee”/);
    assert.equal(quickLogReady({ ...FORM, contactSearch: 'Cara' }, [CARA]).error, '“Cara” isn\'t a saved contact. Pick one from the list.');
    assert.match(quickLogReady({ ...FORM, contactSearch: 'Cara Lee' }, [{ ...CARA, mergeArchived: true, mergedIntoId: 'c2' }, DAN]).error, /was merged into “Dan Ng”/);
    assert.equal(contactTyped('Cara Lee', [{ ...CARA, mergeArchived: true, mergedIntoId: 'c2' }, DAN]).refusal, 'merged');
    assert.deepEqual(quickLogReady({ ...FORM, notes: '  ' }, []), { error: 'Notes are required.' });
    // One with no name is drawn, picked and typed by the email; "Unknown contact" names no one.
    const mail = { id: 'c5', orgId: 'org_a', email: 'x@y.com', accountId: 'a1' };
    assert.deepEqual(quickLogReady({ ...FORM, contactSearch: 'x@y.com' }, [CARA, mail]), { contactId: 'c5' });
    assert.ok(quickLogReady({ ...FORM, contactSearch: 'Unknown contact' }, [{ id: 'c6' }]).error);
    const drawn = quick({ contactSearch: 'x@' }); drawn.results = [mail]; drawn.screen.settle();
    drawn.screen.press(drawn.screen.all((n) => n.type === 'div' && n.props.onClick && drawn.screen.textOf(n) === 'x@y.com')[0]);
    assert.deepEqual([drawn.form.contactId, drawn.form.contactSearch], ['c5', 'x@y.com'], 'REGRESSION: picked with an empty box');
    await posting(() => reply(201, { activity: { id: 'x' } }), async (bodies) => {
        const st = quick({ contactSearch: 'Cara' });
        await press(st, 'Log Activity');
        assert.deepEqual(bodies, [], 'REGRESSION: a contact typed and not picked logged with none, unsaid');
        assert.ok(st.screen.text().includes('isn\'t a saved contact') && st.quickOpen);
        st.screen.type(st.screen.one((n) => n.type === 'input'), 'Cara Lee');
        await settled(st.screen.turns(2));
        assert.ok(!st.screen.text().includes('isn\'t a saved contact'), 'cleared as the draft changes');
        await press(st, 'Log Activity');
        assert.deepEqual([bodies[0].contactId, bodies[0].accountId], ['c1', 'a1'], 'the contact typed in full, and their account');
        assert.equal(st.quickOpen, false);
    });
});

test('QL3 while a log is out every control of the panel is held', async () => {
    let answer;
    const out = new Promise((r) => { answer = r; });
    await posting(() => out, async () => {
        const st = quick({ contactSearch: 'Cara Lee' });
        st.results = [CARA, DAN]; st.screen.settle();
        const rows = () => st.screen.all((n) => n.type === 'div' && n.props.onClick && ['Cara Lee Buyer', 'Dan Ng'].includes(st.screen.textOf(n))).length;
        assert.equal(rows(), 2, 'offered before the press');
        st.screen.press(st.screen.button('Log Activity'));
        await settled(st.screen.turns(2));
        const free = st.screen.all((n) => ['button', 'input', 'select', 'textarea'].includes(n.type) && !n.props.disabled && !n.props.readOnly && st.screen.textOf(n) !== '⚡');
        assert.deepEqual(free.map((n) => `${n.type} ${st.screen.textOf(n)}`), [], 'REGRESSION: the draft could be changed while its log was out, and the answer emptied it');
        assert.equal(rows(), 0, 'REGRESSION: the contact could be changed while the log was out');
        answer(reply(201, { activity: { id: 'x' } }));
        await settled(st.screen.turns(5));
        assert.equal(st.quickOpen, false);
    });
});

test('QL5 a second press after an answer that proved nothing leaves one row of the activity', async () => {
    await posting((bodies) => (bodies.length === 1 ? reply(502, null) : reply(201, { activity: { id: bodies[1].id, notes: 'stored' } })), async (bodies) => {
        const st = quick();
        await press(st, 'Log Activity');
        assert.deepEqual([st.acts.length, st.quickOpen], [1, true]);
        await press(st, 'Log Activity');
        assert.equal(bodies[0].id, bodies[1].id);
        assert.deepEqual(st.acts.map((a) => a.notes), ['stored'], 'REGRESSION: the activity listed twice');
    });
});

test('QL4 a save on another screen leaves Quick log\'s draft alone', () => {
    for (const f of ['src/hooks/useActivities.js', 'src/components/rails/ActivityRail.jsx', 'src/components/rails/TaskRail.jsx'])
        assert.ok(!read(f).includes('setQuickLog'), `REGRESSION: ${f} empties Quick log's draft`);
});

test('LS1 the hooks: an unreadable landed edit lists the row with what was sent over it; a 5xx and a throw answer unproven, a refusal in words does not', async () => {
    const { useTasks, useActivities, AppProvider, setRequestOrg } = app();
    setRequestOrg('org_a');
    const cases = [[useTasks, 'setTasks', 'tasks', 'handleSaveTask', TASK, 'editingTask', 'setShowTaskModal', (a) => a?.unproven], [useActivities, 'setActivities', 'activities', 'handleSaveActivity', LOG, 'editingActivity', 'setShowActivityModal', (a) => a?.unknown]];
    for (const [useHook, setter, list, press1, row, editing, close, unproven] of cases) {
        let next;
        await posting(() => (next === 'throw' ? Promise.reject(new Error('offline')) : next), async () => {
            page();
            let hook;
            const deps = { addAudit: none, setUndoToast: none, loadOpportunities: none, adoptDealScores: none };
            const Probe = () => { hook = useHook(deps); return null; };
            const screen = mount(() => createElement(AppProvider, { value: { activeOrgId: 'org_a' } }, createElement(Probe)));
            await settled(screen.turns(2));
            const listed = { ...row, notes: 'newer', status: 'Completed' };
            hook[setter]([listed]);
            screen.settle();
            const ctx = { [editing]: row, [close]: none, setFollowUpPrompt: none, opportunities: [] };
            const body = { ...row, title: 'T', subject: 'S', __leftOut: ['status', 'notes'] };
            next = { ok: true, status: 200, json: async () => { throw new SyntaxError('x'); }, text: async () => 'x', headers: new Map() };
            await hook[press1](body, ctx);
            screen.settle();
            assert.deepEqual([hook[list][0].notes, hook[list][0].status, hook[list][0].title, '__leftOut' in hook[list][0]], ['newer', 'Completed', 'T', false], `${list}: the rail's whole copy listed`);
            next = reply(502, null);
            assert.ok(unproven(await hook[press1](body, ctx)), `${list}: a 502`);
            next = 'throw';
            assert.ok(unproven(await hook[press1](body, ctx)), `${list}: a throw`);
            next = reply(403, { error: 'Forbidden' });
            assert.ok(!unproven(await hook[press1](body, ctx)), `${list}: a refusal in words`);
        });
    }
});

test('LS2 a task an earlier press stored is listed as sent until the list is read again — its rail never calls it deleted', async () => {
    const { useTasks, AppProvider, setRequestOrg } = app();
    setRequestOrg('org_a');
    await posting(() => reply(409, { code: 'idInUse', error: 'x' }), async () => {
        page();
        let hook, closed = 0;
        const Probe = () => { hook = useTasks({ addAudit: none, setUndoToast: none, loadOpportunities: none, adoptDealScores: none }); return null; };
        const screen = mount(() => createElement(AppProvider, { value: { activeOrgId: 'org_a' } }, createElement(Probe)));
        await settled(screen.turns(2));
        const real = globalThis.fetch, away = new Promise(() => {});
        globalThis.fetch = (u, o) => (o?.method === 'POST' ? real(u, o) : away);   // the reload never lands
        await hook.handleSaveTask({ id: 't9', title: 'Made' }, { editingTask: null, setShowTaskModal: () => { closed++; } });
        screen.settle();
        assert.deepEqual([closed, hook.tasks.map((t) => [t.id, t.title, t.orgId])], [1, [['t9', 'Made', 'org_a']]], 'REGRESSION: the task just made read as deleted');
    });
});

test('TF1 the rules alone: a Status, its flag and its day go together or not at all; the links and the owner are never judged here', () => {
    assert.deepEqual(taskSaveOf(TASK, { ...TASK, status: 'Completed' }, '2026-12-22').completedDate, '2026-12-22');
    assert.deepEqual(taskSaveOf(null, { title: 'x' }, '2026-12-22'), { title: 'x', status: 'Open', completed: false, completedDate: null });
    assert.deepEqual(taskSaveOf({ ...TASK, status: 'Completed', completed: true }, { ...TASK, status: 'Completed', completed: true, title: 'x' }, '2026-12-22').completedDate, null, 'a Status nobody changed dates nothing');
    const moved = untouchedTaskFields(TASK, { ...TASK, status: 'In-Process' });
    assert.ok(!moved.includes('completed') && !moved.includes('completedDate') && moved.includes('title'));
    for (const k of ['id', 'accountId', 'opportunityId', 'contacts', 'contactId', 'ownerId', 'assignedTo']) assert.ok(!untouchedTaskFields(TASK, TASK).includes(k), k);
    assert.deepEqual(untouchedActivityFields(LOG, LOG).sort(), ['date', 'notes', 'orgId', 'subject', 'type']);
});

test('TT1 a done task stands on the day it was done, never the day it was last saved', () => {
    const at = '2026-12-20T18:00:00.000Z';
    assert.equal(doneWhen({ completedDate: '2026-12-20', updatedAt: at }), at, 'saved that day: its clock');
    assert.equal(doneWhen({ completedDate: '2026-12-02', updatedAt: at }), '2026-12-02T12:00:00', 'REGRESSION: a title fixed weeks later moved it to today');
    assert.equal(doneWhen({ completedDate: null, updatedAt: at, dueDate: '2026-12-01' }), at);
    assert.equal(doneWhen({ dueDate: '2026-12-01' }), '2026-12-01T12:00:00');
    const tab = read('src/Tabs/TasksTab.jsx');
    assert.ok(tab.includes("source: 'task-completed', when: doneWhen(t) }));"));
    const clock = new Function('fmtClock', 'dayOf', `${tab.slice(tab.indexOf('const doneClock = '), tab.indexOf(';', tab.indexOf('const doneClock = ')) + 1)}\nreturn doneClock;`)((v) => `at ${v}`, dayOf);
    assert.deepEqual([clock({ when: at, updatedAt: at }), clock({ when: '2026-12-02T12:00:00', updatedAt: at }), clock({})], [`at ${at}`, '', '']);
    // A logged activity: its clock while it was last saved on its own day.
    assert.deepEqual([clock({ when: '2026-12-20T12:00:00', updatedAt: at }), clock({ when: '2026-12-01T12:00:00', updatedAt: at })], [`at ${at}`, '']);
    assert.ok(tab.includes('        ? doneClock(task)\n'), 'the row reads it');
    // The deal window's History stands it on the same day.
    const om = read('src/components/modals/OpportunityModal.jsx');
    assert.ok(om.includes("label: statusOf(t) === 'Completed' ? 'Task · done' : 'Task',\n            date: taskDay(t),"), 'REGRESSION: a done task dated by its due day');
    assert.equal(taskDay({ status: 'Completed', dueDate: '2026-12-30', completedDate: '2026-12-22' }), '2026-12-22');
});

test('the task rail\'s reminder (Q47 A): one half without the other is refused; both go, and only they', async () => {
    const st = over('TaskRail', {}, {}, () => ({ getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, width: 0 }), contains: () => false, focus() {}, scrollIntoView() {}, children: [], querySelector: () => null }));
    typeIn(st, 'Reminder Date', '2099-01-05');
    await save(st);
    assert.deepEqual(st.sent, []);
    assert.ok(st.screen.text().includes('A reminder needs both a date and a time'));
    st.screen.labelled('Reminder time').props.onMouseDown({ preventDefault() {}, stopPropagation() {} }); st.screen.settle();
    st.screen.press(st.screen.one((n) => n.props.role === 'option' && st.screen.textOf(n) === '9:15 AM', '9:15 AM'));
    await save(st);
    assert.equal(st.sent.length, 1); assert.deepEqual([st.sent[0].reminderDate, st.sent[0].reminderTime, 'dueDate' in st.sent[0]], ['2099-01-05', '09:15', false]);
});

// ── The Tasks tab's own words (state §0.410; Jeff, 22 Dec, on the browser check) ──
const dayFrom = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const tasksTab = ({ tasks = [], activities = [], range = 'all', scope = 'all' } = {}) => {
    page();
    localStorage.setItem('tab:tasks:range', range); localStorage.setItem('tab:tasks:subView', 'list'); localStorage.setItem('tab:tasks:scope', scope);
    const { AppProvider, TasksTab } = app();
    const value = new Proxy({ tasks, visibleTasks: tasks, activities, accounts: [ACME], contacts: [CARA], opportunities: [DEAL], visibleOpportunities: [DEAL], settings: { users: [ANN], taskTypes: ['Call'] }, loads: READ,
        activeOrgId: 'org_a', userRole: 'Admin', canSeeAll: true, isMobile: false, currentUser: 'Ann Rep', currentUserId: 'usr_ann', myIdHere: 'usr_ann', myProfile: ANN, viewingRep: null, calendarEvents: [], calendarConnected: false,
        calendarError: null, calendarLoading: false, calendarRead: true, taskRailId: null, taskRailMode: null },
    { get(t, k) { if (k in t) return t[k]; if (typeof k === 'string' && /^(set|handle|show|load|add|export|soft|complete|fetch)/.test(k)) return none; return undefined; } });
    return mount(() => createElement(AppProvider, { value }, createElement(TasksTab)));
};
const taskOn = (id, more) => ({ ...TASK, id, title: id, contacts: [], contactId: null, opportunityId: null, accountId: null, ...more });
const doneOn = (id, day) => taskOn(id, { status: 'Completed', completed: true, completedDate: day });

test('LR30 "done this week" counts the tasks done this week, never every task ever done nor a log — RENDERED', () => {
    const old = [doneOn('Old one', dayFrom(-30)), doneOn('Older one', dayFrom(-60))];
    const logs = [{ ...LOG, id: 'l1', date: dayFrom(0) }];
    const t = tasksTab({ tasks: [...old, doneOn('Done today', dayFrom(0))], activities: logs }).text();
    assert.ok(t.includes('1 done this week'), `REGRESSION (§0.410): every completed task and every log said to be this week's: ${/\d+ done this week/.exec(t)}`);
    assert.ok(tasksTab({ tasks: old, activities: logs }).text().includes('0 done this week'), 'none done this week: 0');
});

test('LR31 "See all" beside Coming up shows every task to come, past the four drawn and past the range picked — PRESSED', () => {
    const six = [40, 41, 42, 43, 44, 45].map((n) => taskOn(`Far ${n}`, { dueDate: dayFrom(n) }));
    const all = tasksTab({ tasks: six });
    assert.ok(all.text().includes('Far 43') && !all.text().includes('Far 44'), 'four rows until it is pressed');
    all.press(all.button('See all 6 →'));
    for (const n of [40, 41, 42, 43, 44, 45]) assert.ok(all.text().includes(`Far ${n}`), `REGRESSION (§0.410): "See all" did nothing: Far ${n} not drawn`);
    all.press(all.button('Show fewer'));
    assert.ok(!all.text().includes('Far 44'), 'and four again');
    // Outside the range: none is drawn under This week, and the button is still there to reach them.
    const week = tasksTab({ tasks: six, range: 'week' });
    assert.ok(week.text().includes('none this week') && !week.text().includes('Far 40'), 'none of them is this week\'s');
    week.press(week.button('See all 6 →'));
    assert.ok(week.text().includes('6 in all') && week.text().includes('Far 45'), 'REGRESSION (§0.410): tasks past the range cannot be reached from Coming up');
    // A day more than a week off is said by its date: a weekday alone names the nearest one.
    const far = new Date(dayFrom(40) + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    assert.ok(week.text().includes(far), `${far} — a task 40 days off read as a weekday alone`);
    // In order of their days however they were read, and only what Mine and the search let through.
    const mixed = [taskOn('Later', { dueDate: dayFrom(50) }), taskOn('Sooner', { dueDate: dayFrom(41) }), taskOn('Bobs', { dueDate: dayFrom(42), ownerId: 'usr_bob', assignedTo: 'Bob' })];
    const mine = tasksTab({ tasks: mixed, range: 'week', scope: 'mine' });
    mine.press(mine.button('See all 2 →'));
    assert.ok(!mine.text().includes('Bobs') && mine.text().indexOf('Sooner') > 0 && mine.text().indexOf('Sooner') < mine.text().indexOf('Later'), 'Mine: hers alone, the soonest first');
    const found = tasksTab({ tasks: mixed, range: 'week' });
    found.type(found.one((n) => n.type === 'input' && n.props.placeholder?.startsWith('Account, contact'), 'search'), 'Sooner');
    found.press(found.button('See all 1 →'));
    assert.ok(found.text().includes('Sooner') && !found.text().includes('Later'), 'and the search holds');
    // Nothing more to show: no button that does nothing.
    const one = tasksTab({ tasks: [taskOn('Only one', { dueDate: dayFrom(40) })] });
    assert.ok(one.text().includes('Only one') && !one.text().includes('See all'), 'no "See all" where all are drawn');
});

test('LR32 one task and one activity are said as one — RENDERED', () => {
    const one = tasksTab({ tasks: [doneOn('Done today', dayFrom(0))], activities: [{ ...LOG, id: 'l1', date: dayFrom(0) }] }).text();
    assert.ok(one.includes('1 task completed') && one.includes('1 activity logged'), 'REGRESSION (§0.410): "1 activities logged"');
    const two = tasksTab({ tasks: [doneOn('A', dayFrom(0)), doneOn('B', dayFrom(0))], activities: [{ ...LOG, id: 'l1', date: dayFrom(0) }, { ...LOG, id: 'l2', date: dayFrom(0) }] }).text();
    assert.ok(two.includes('2 tasks completed') && two.includes('2 activities logged'), 'and two as two');
});

test('LR33 the task panel\'s status can be read on its dark header: every status at 4.5 to 1 or more — MEASURED as drawn', () => {
    const INK = [42, 38, 34];
    const rgb = (c) => (c.startsWith('#') ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : c.match(/[\d.]+/g).map(Number));
    const lum = (c) => c.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0);
    const ratio = (fg, bg) => { const [r, g, b, a = 1] = rgb(bg); const under = [r, g, b].map((v, i) => v * a + INK[i] * (1 - a)); const [x, y] = [lum(rgb(fg)), lum(under)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    for (const status of ['Open', 'In-Process', 'Completed']) {
        const st = over('TaskRail', { mode: 'view', tasks: [{ ...TASK, status, completed: status === 'Completed' }] });
        const pill = st.screen.all((n) => n.type === 'span' && st.screen.textOf(n) === status && n.props.style?.borderRadius === 999)[0];
        assert.ok(pill, `${status}: the panel says its status`);
        const got = ratio(pill.props.style.color, pill.props.style.background);
        assert.ok(got >= 4.5, `REGRESSION (§0.410): ${status} is dark on dark (${got.toFixed(2)} to 1)`);
    }
});
