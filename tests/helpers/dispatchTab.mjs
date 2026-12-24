// tests/helpers/dispatchTab.mjs — the whole Dispatch tab mounted over a fake server that keeps the jobs and the addresses it is
// sent (state §0.444, moved here from tests/dispatch-board.test.mjs in §0.445): its load answered, an office PUT written as sent,
// every write kept in `st.sent`. A test that reads the board sets the clock first (mock.timers, the Date alone).
import { createElement } from 'react';
import { bundleOf, mount, page } from './mounted.mjs';
import { sentOf } from '../../src/utils/jobChanges.js';

let built = null;
export const app = () => (built ??= bundleOf(`export { default as DispatchTab } from './src/Tabs/DispatchTab.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useState } from 'react';`));

export const DAY = (start = '08:00', end = '17:00') => ({ start, end });
export const WEEK = { mon: DAY(), tue: DAY(), wed: DAY(), thu: DAY(), fri: DAY() };
export const tech = (id, firstName, lastName, more = {}) => ({ id, firstName, lastName, status: 'active', workingHours: WEEK, skills: [], certifications: [], ...more });
export const ANN = tech('t1', 'Ann', 'Lee'), BOB = tech('t2', 'Bob', 'Ray'), CAL = tech('t3', 'Cal', 'Fox');
export const row = (id, title, more = {}) => ({ id, jobNumber: id.toUpperCase(), title, status: 'unscheduled', customerId: 'c1', priority: 'normal', durationMinutes: 120, crewSize: 1, needSkills: [], equipmentIds: [],
    assignedTechId: null, coTechIds: [], scheduledDate: null, scheduledStart: null, scheduledEnd: null, timeSlot: 'anytime', assignedEquipmentIds: [], ...more });
export const at = (id, title, date, start, crew, more = {}) => { const h = Number(start.slice(0, 2)) + 2; return row(id, title, { status: 'scheduled', scheduledDate: date, scheduledStart: start, scheduledEnd: `${String(h).padStart(2, '0')}:00`,
    timeSlot: 'exact', assignedTechId: crew[0] || null, coTechIds: crew.slice(1), ...more }); };
export const answered = (status, body) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => { if (body instanceof Error) throw body; return body; }, text: async () => '', clone() { return this; } });

/** The tab, drawn. `answer(path, init, st)` answers a request itself: a body, answered(…), or an Error the network threw. */
export const open = async ({ jobs = [], locations = [], techs = [ANN, BOB], customers = [{ id: 'c1', name: 'Acme' }], blocks = [], settings = {}, range = 'week', view = 'board', accounts = [], opportunities = [], plans = [], equipment = [], role = 'Admin', answer = () => undefined } = {}) => {
    page(); globalThis.Node ??= class Node {};
    window.__getClerkToken = async () => 'token'; window.scrollY = 0;
    globalThis.getComputedStyle = () => ({ paddingBottom: '0' });
    localStorage.setItem('tab:dispatch:subView', view);
    localStorage.setItem('tab:dispatch:boardRange', range);
    const st = { sent: [], read: [], audit: [], asked: [], dirty: { current: false }, typed: { current: false }, jobs: jobs.map((j) => ({ ...j })), locations: locations.map((l) => ({ ...l })) };
    globalThis.fetch = async (url, init = {}) => {
        const path = String(url).split('/functions/')[1] || String(url), method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null;
        if (method !== 'GET') st.sent.push([method, path, body]); else st.read.push(path);
        const own = await answer(path, { ...init, method, body }, st);
        if (own instanceof Error) throw own;
        if (own) return own.json ? own : answered(200, own);
        if (method === 'PUT' && path.startsWith('dispatch-jobs?id=')) {
            const i = st.jobs.findIndex((j) => j.id === body.id), { newLocation } = body;
            st.jobs[i] = { ...st.jobs[i], ...sentOf(body) };
            // An address sent with the job (state §0.445): a row of its own, the job on it, answered beside it.
            if (newLocation) {
                const made = { id: `dloc_${st.locations.length + 1}`, customerId: st.jobs[i].customerId, name: newLocation.address, ...newLocation };
                st.locations.push(made); st.jobs[i].locationId = made.id;
            }
            const named = newLocation || 'locationId' in body;
            return answered(200, { job: st.jobs[i], ...(named ? { location: st.locations.find((l) => l.id === st.jobs[i].locationId) || null } : {}) });
        }
        return answered(200, { technicians: techs, vehicles: [], equipment, customers, jobs: [...st.jobs], locations: [...st.locations], blocks, plans, visits: [] });
    };
    const B = app();
    B.setRequestOrg('org_a');
    const App = () => {
        const [on, setOn] = B.useState('org_a');
        Object.assign(st, { org: (id) => { B.setRequestOrg(id); setOn(id); } });
        const ctx = { settings: { users: [], ...settings }, opportunities, accounts, addAudit: (...a) => st.audit.push(a), userRole: role, showConfirm: (words, go, danger, labels) => st.asked.push({ words, go, danger, labels }),
            activeOrgId: on, isMobile: false, escapeBlocked: () => false, dispatchDeepJob: null, setDispatchDeepJob() {}, settingsDirtyRef: st.dirty, settingsTypedRef: st.typed };
        return createElement(B.AppProvider, { value: ctx }, createElement(B.DispatchTab, { key: on }));
    };
    const s = mount(() => createElement(App), { nodeOf: () => ({ parentElement: {}, contains: () => true, focus() {}, style: {}, children: [], addEventListener() {}, removeEventListener() {},
        getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }) }) });
    await s.turns(12);
    return Object.assign(st, { s });
};

// The Jobs editor (state §0.445): a sub-tab opened, a job picked in its list, its form read, its Save pressed.
export const goTo = async (st, tab) => { st.s.press(st.s.one((n) => n.type === 'button' && st.s.textOf(n).startsWith(tab), tab)); await st.s.turns(4); };
export const pickJob = async (st, title) => { st.s.press(st.s.all((n) => n.type === 'div' && n.props.onClick && st.s.textOf(n).startsWith(title))[0]); await st.s.turns(4); };
/** "You have unsaved changes": its own button pressed. */
export const discard = async (st) => { st.asked.at(-1).go(); await st.s.turns(6); };
export const editing = async (title, given) => { const st = await open({ view: 'jobs', ...given }); await pickJob(st, title); return st; };
export const saveJob = async (st) => { st.s.press(st.s.button('Save changes')); await st.s.turns(10); };
export const fourOf = (s) => ['Street', 'City *', 'State', 'Zip'].map((l) => s.field(l).props.value);
export const statusOf = (s) => { const box = s.one((n) => n.type === 'div' && n.children.some((c) => c.type === 'button' && /^(Save changes|Saving…)$/.test(s.textOf(c))), 'the Save’s row'); return box.children.filter((c) => c.type === 'span').map((c) => s.textOf(c)).join(' '); };
export const banner = (s) => s.all((n) => n.props.role === 'status').map((n) => s.textOf(n)).join(' ');
/** A time picked in the house dropdown by its name, 'HH:MM' — '' clears it. */
export const pickTime = (s, name, value) => {
    const box = () => s.one((n) => n.type === 'button' && n.props['aria-label'] === name, name), down = (n) => { n.props.onMouseDown({ preventDefault() {}, stopPropagation() {} }); s.settle(); };
    if (!value) { const off = s.all((n) => n.props['aria-label'] === 'Clear time', [box()])[0]; if (off) down(off); return; }
    down(box());
    const [h, m] = value.split(':').map(Number);
    s.press(s.one((n) => n.props.role === 'option' && s.textOf(n) === `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`, value));
};
