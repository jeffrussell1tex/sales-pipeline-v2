// tests/bell-badges.test.mjs — the bell, the Tasks tab's counts and the task popups' memory (state §0.405, the batch plan's
// step 58; Jeff, 15 Dec: Q44 to Q47, each "A").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { dueStep, reminderStep, dueKey, reminderKey, overdueTaskCount, bellDealsOf } from '../src/utils/taskAlerts.js';
import { unreadMentions, lastNoteAt, mentionEntries } from '../src/utils/mentions.js';
import { reminderRefusal } from '../src/utils/taskForm.js';

page();
const memory = await import('../src/utils/alertMemory.js');
const ME = 'usr_me', KAREN = 'usr_k', ORG = 'org_a';
const row = (id, over = {}) => ({ id, orgId: ORG, title: id, status: 'Open', completed: false, ownerId: null, ...over });
const ids = (list) => list.map((x) => x.id);

test('BB1 the overdue count (Q44 A): mine and nobody\'s; under Viewing, that rep\'s alone; never today\'s, a done one or another org\'s', () => {
    const late = { dueDate: '2026-12-01' };
    const tasks = [row('mine', { ...late, ownerId: ME }), row('nobody', late), row('karen', { ...late, ownerId: KAREN }), row('today', { ownerId: ME, dueDate: '2026-12-22' }),
        row('done', { ...late, ownerId: ME, completed: true }), row('other', { ...late, ownerId: ME, orgId: 'org_b' })];
    const n = (over) => overdueTaskCount(tasks, { today: '2026-12-22', me: ME, org: ORG, slice: null, ...over });
    assert.deepEqual([n({}), n({ slice: KAREN }), n({ me: null })], [2, 1, 0]);
});

test('BB2 whose deals alert whom (Q45 A): a rep, their own by id; an Admin and a Manager, all; a Dispatcher, none; nobody before the profile', () => {
    const deals = [row('mine', { ownerId: ME }), row('karen', { ownerId: KAREN }), row('open'), row('other', { ownerId: ME, orgId: 'org_b' })];
    const of = (role, me = ME) => ids(bellDealsOf(deals, { role, me, org: ORG }));
    assert.deepEqual(of('User'), ['mine'], 'REGRESSION: every deal of the org alerted every member');
    assert.deepEqual([of('Admin'), of('Manager')], [['mine', 'karen', 'open'], ['mine', 'karen', 'open']]);
    assert.deepEqual([of('Dispatcher'), of('Admin', null)], [[], []]);
});

test('BB3 the popups\' memory (Q46 A): kept over a reload, forgotten by an org switch; a task given a new date or reminder alerts again', () => {
    memory.keepPopups('user_1', ORG, { dismissed: ['a|2026-12-01'] });
    assert.deepEqual(memory.keptPopups('user_1', ORG).dismissed, ['a|2026-12-01']);
    assert.equal(memory.keptPopups('user_2', ORG), null, 'another person on this browser');
    memory.keepPopups('user_1', 'org_b', { dismissed: [] });
    assert.equal(memory.keptPopups('user_1', ORG), null, 'the org switched away from is forgotten');
    localStorage.setItem('taskPopups:user_1', 'not json'); assert.equal(memory.keptPopups('user_1', ORG), null);
    const t = row('a', { ownerId: ME, dueDate: '2026-12-01' }), due = (task) => dueStep({ tasks: [task], today: '2026-12-22', nowMs: 0, me: ME, org: ORG, dismissed: [dueKey(t)], snoozed: {} }).show;
    assert.equal(due(t), null);
    assert.equal(due({ ...t, dueDate: '2026-12-20' })?.id, 'a', 'moved to a new day: it alerts for that one');
    const now = new Date(2026, 11, 22, 9, 0), r = row('r', { ownerId: ME, reminderDate: '2026-12-22', reminderTime: '09:00' });
    const { fired } = reminderStep({ tasks: [r], now, me: ME, org: ORG });
    assert.equal(reminderStep({ tasks: [r], now, me: ME, org: ORG, fired }).show, null);
    const later = { ...r, reminderTime: '10:00' };
    assert.equal(reminderStep({ tasks: [later], now: new Date(2026, 11, 22, 10, 0), me: ME, org: ORG, fired }).show, later);
});

test('BB4 a mention: unread until its deal is opened, never my own, by the notes\' own clock', () => {
    const note = (id, at, over = {}) => ({ id, timestamp: at, author: 'Karen Lee', authorId: KAREN, mentions: ['Pat Lee'], text: 'x', ...over });
    const deal = row('d', { opportunityName: 'Rollout', comments: [note('n1', '2026-12-01T10:00:00.000Z'), note('n2', '2026-12-02T10:00:00.000Z', { authorId: ME, author: 'Pat Lee' }), note('n3', '2026-12-03T10:00:00.000Z', { mentions: [] })] });
    const who = { me: ME, name: 'Pat Lee', org: ORG };
    const unread = unreadMentions([deal, { ...deal, id: 'x', orgId: 'org_b' }], who);
    assert.deepEqual(unread.map((m) => m.note.id), ['n1']);
    assert.deepEqual(mentionEntries(unread).map((e) => [e.opportunityId, e.message]), [['d', 'Karen Lee mentioned you on Rollout']]);
    const read = { d: lastNoteAt(deal) };
    assert.deepEqual(unreadMentions([deal], { ...who, read }), [], 'REGRESSION: the dot never cleared');
    const again = { ...deal, comments: [...deal.comments, note('n4', '2026-12-04T10:00:00.000Z')] };
    assert.deepEqual(unreadMentions([again], { ...who, read }).map((m) => m.note.id), ['n4']);
    assert.equal(lastNoteAt(null), '');
    memory.keepMentionsRead(ME, read); assert.deepEqual([memory.keptMentionsRead(ME), memory.keptMentionsRead(KAREN)], [read, {}]);
});

test('BB5 a reminder is a date and a time, not one passed; one nobody touched is never asked', () => {
    const now = new Date(2026, 11, 22, 9, 0), says = (day, time, was = {}) => reminderRefusal(was, { reminderDate: day, reminderTime: time }, now);
    assert.equal(says('2026-12-22', '09:15'), '');
    assert.equal(says('', ''), '');
    assert.match(says('2026-12-23', ''), /both a date and a time/);
    assert.match(says('', '09:15'), /both a date and a time/);
    assert.match(says('2026-12-22', '09:00'), /already passed/);
    assert.equal(says('2026-12-01', '09:00', { reminderDate: '2026-12-01', reminderTime: '09:00' }), '', 'an old one, untouched');
});

test('BB6 the header: an entry opens its task, its deal or Home, and the list closes; both counts show at once', () => {
    const B = bundleOf(`export { default as AppHeader } from './src/components/layout/AppHeader.jsx'; export { AppProvider } from './src/AppContext.jsx';`);
    const did = [], tell = (what) => (v) => did.push([what, v]), none = () => {};
    const note = (id, over) => ({ id, type: 'info', message: id, date: '2026-12-22T10:00:00.000Z', ...over });
    const ctx = { settings: {}, currentUser: 'Pat Lee', userRole: 'User', clerkUser: null, isMobile: false, accounts: [], contacts: [], opportunities: [row('d')], tasks: [], loads: { settings: { read: true }, profile: { read: true } }, myProfileHere: null, activeTab: 'home',
        setActiveTab: tell('tab'), setTaskRailId: tell('task'), setTaskRailMode: none, setQuickLogOpen: none, calendarEvents: [], fetchCalendarEvents: none, setCalConnectResult: none, setProfileTabAsk: none, activeOrgId: ORG, escapeBlocked: () => false, anyLayerOpen: () => false };
    const s = mount(() => createElement(B.AppProvider, { value: ctx }, createElement(B.AppHeader, { showNotifications: true, setShowNotifications: tell('list'), notifications: [note('a task', { taskId: 't' }), note('a deal', { opportunityId: 'd' }), note('a note')],
        setShowModal: none, setEditingOpp: (o) => did.push(['deal', o.id]), setGlobalSearch: none, setShowSearchResults: none, globalSearch: '', profileForm: {}, setProfileForm: none, overdueTaskCount: 3, mentionCount: 2 })),
    { nodeOf: () => ({ getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, width: 0 }), contains: () => false, focus() {}, children: [] }) });
    for (const words of ['a task', 'a deal', 'a note']) s.press(s.all((n) => n.props.onClick && s.textOf(n).endsWith(words)).at(-1));
    assert.deepEqual(did, [['list', false], ['task', 't'], ['list', false], ['deal', 'd'], ['list', false], ['tab', 'home']], 'REGRESSION: a task\'s entry did nothing');
    assert.deepEqual(s.all((n) => n.type === 'span' && /overdue|mention/.test(n.props.title || '')).map((n) => s.textOf(n)), ['3', '@2']);
});

test('BB8 a task popup says the task\'s account, by its id, and its words, bounded', () => {
    const { default: TaskAlertText } = bundleOf("export { default } from './src/components/ui/TaskAlertText.jsx';");
    const accounts = [{ id: 'a1', name: 'Acme', mergeArchived: true, mergedInto: 'a2' }, { id: 'a2', name: 'Acme Corp' }];
    const says = (task) => { const s = mount(() => createElement(TaskAlertText, { task, accounts })); return [s.text(), s.all((n) => n.props.style?.maxHeight && n.props.style.overflowY === 'auto').length]; };
    const [text, bounded] = says({ id: 't', accountId: 'a2', description: 'Bring the\nquote' });
    assert.ok(text.includes('Acme Corp') && text.includes('Bring the'), text);
    assert.equal(bounded, 1, 'a long one scrolls in its box');
    assert.equal(says({ id: 't' })[0].trim(), '');
    const layer = readFileSync(new URL('../src/components/layout/ModalLayer.jsx', import.meta.url), 'utf8');
    for (const v of ['taskReminderPopup', 'taskDuePopup']) assert.ok(layer.includes(`<TaskAlertText task={${v}} accounts={accounts} />`), v);
});

test('BB7 App: a member\'s first draw holds what this browser kept — a reminder open at the reload waits as a snooze run out; nothing is written before the profile; a deal opened reads its mentions', () => {
    const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const from = '    const takeKeptAlerts = (org, me) => {', to = "    // Load the current user's own profile";
    assert.ok(app.includes(from) && app.indexOf(to) > app.indexOf(from));
    assert.equal(app.split('takeKeptAlerts(meOrgId, data.user.id);').length - 1, 1, 'REGRESSION: what the browser kept is never taken');
    assert.ok(app.includes('unreadMentions(opportunities, { me: currentUserId, name: currentUser, org: activeOrgId, read: mentionsRead })'), 'a mention is stored as a name');
    assert.ok(app.includes('bellDealsOf(visibleAllPipelines, { role: userRole, me: currentUserId, org: activeOrgId }).forEach(opp => {'), 'the bell walks the deals BB2 runs');
    for (const s of ['overdueTaskCount={overdueCount}\n                mentionCount={myMentions.length}\n', '<TasksBadges overdue={overdueCount} mentions={myMentions.length} />', 'mentionEntries(myMentions)']) assert.ok(app.includes(s), s);
    const React = bundleOf("export { useState, useEffect } from 'react';");
    const names = ['mentionsRead', 'dismissedDueTodayAlerts', 'snoozedDueAlerts', 'dismissedReminders', 'snoozedReminders'];
    const start = () => {
        const it = {};
        const App = () => {
            const given = { React, clerkUser: { id: 'user_1' }, activeOrgId: ORG, taskReminderPopup: it.open || null, taskReminderQueue: [], lastNoteAt, reminderKey, ...memory };
            for (const n of names) { const [v, set] = React.useState(/snoozed|mentions/.test(n) ? {} : []); given[n] = v; given['set' + n[0].toUpperCase() + n.slice(1)] = set; it[n] = v; }
            const [me, setMe] = React.useState(null), [deal, setDeal] = React.useState(null);
            Object.assign(given, { roleKnown: !!me, currentUserId: me, showModal: !!deal, editingOpp: deal });
            Object.assign(it, { setMe, setDeal, set: given, take: new Function(...Object.keys(given), app.slice(app.indexOf(from), app.indexOf(to)) + 'return takeKeptAlerts;')(...Object.values(given)) });
            return null;
        };
        it.s = mount(() => createElement(App));
        it.profile = () => { it.take(ORG, ME); it.setMe(ME); it.s.settle(); };
        return it;
    };
    localStorage.removeItem('taskPopups:user_1'); localStorage.removeItem('mentionsRead:' + ME);
    const a = start();
    assert.equal(memory.keptPopups('user_1', ORG), null, 'nothing written before the profile');
    a.profile(); a.set.setDismissedDueTodayAlerts(['a|2026-12-01']); a.open = { id: 'r', reminderDate: '2026-12-22', reminderTime: '9:00 AM' }; a.s.settle();
    a.setDeal({ id: 'd', comments: [{ id: 'n', timestamp: '2026-12-01T10:00:00.000Z' }] }); a.s.settle();
    const b = start(); b.profile();
    assert.deepEqual([b.dismissedDueTodayAlerts, b.snoozedReminders, b.mentionsRead], [['a|2026-12-01'], { 'r|2026-12-22 9:00 AM': 0 }, { d: '2026-12-01T10:00:00.000Z' }]);
});
