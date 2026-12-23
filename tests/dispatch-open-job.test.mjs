// tests/dispatch-open-job.test.mjs — a quote's card opens its job in Dispatch (state §0.441, guide §18b254). The tab opens on
// that job's record, takes it once and leaves the member's own view as they kept it; a job that is gone is said. And the invoices
// there (state §0.442): the due date follows the terms, and the list keeps a customer's name on a narrow screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { jobStatusLabel, JOB_STATUSES } from '../src/utils/jobChanges.js';

const APP = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
let built = null;
const app = () => (built ??= bundleOf(`export { default as DispatchTab } from './src/Tabs/DispatchTab.jsx';
    export { AppProvider } from './src/AppContext.jsx';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useState } from 'react';`));
const job = (id, more = {}) => ({ id, jobNumber: id.toUpperCase(), title: `${id} work`, status: 'unscheduled', customerId: 'c1', priority: 'normal', durationHrs: '2', crewIds: [], ...more });
const LISTS = { technicians: [], vehicles: [], equipment: [], customers: [{ id: 'c1', name: 'Acme' }], jobs: [job('j1'), job('j2', { status: 'en_route' })], blocks: [], plans: [], visits: [] };
// `asked`: the job a move named, as App holds it until the tab takes it.
// `answer(path, init)` answers a request itself, or leaves it to the lists.
const open = async (asked, view = 'queue', answer = () => undefined) => {
    page(); globalThis.Node ??= class Node {};
    window.__getClerkToken = async () => 'token'; window.scrollY = 0;
    globalThis.getComputedStyle = () => ({ paddingBottom: '0' });
    localStorage.setItem('tab:dispatch:subView', view);
    globalThis.fetch = async (url, init = {}) => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => answer(String(url).split('/functions/')[1], init) || ({ ...LISTS, scheduleBlocks: [], servicePlans: [], planVisits: [] }), text: async () => '{}', clone() { return this; } });
    const B = app(), st = { taken: 0 };
    B.setRequestOrg('org_a');
    const App = () => {
        const [dispatchDeepJob, set] = B.useState(asked), [on, setOn] = B.useState(true);
        Object.assign(st, { show: setOn, held: dispatchDeepJob });
        const ctx = { settings: { users: [] }, opportunities: [], accounts: [], addAudit() {}, userRole: 'Admin', showConfirm() {}, activeOrgId: 'org_a', isMobile: false, escapeBlocked: () => false, dispatchDeepJob, setDispatchDeepJob: (v) => { st.taken++; set(v); } };
        return createElement(B.AppProvider, { value: ctx }, on ? createElement(B.DispatchTab) : null);
    };
    const s = mount(() => createElement(App), { nodeOf: () => ({ parentElement: {}, contains: () => true, focus() {}, style: {}, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }) }) });
    await s.turns(12);
    return Object.assign(st, { s, titles: () => s.all((n) => n.type === 'input' && / work$/.test(String(n.props.value))).map((n) => n.props.value) });
};

test('DJ1 Dispatch opens on the job a quote named, takes it once, and leaves the view the member kept; with none it opens as kept', async () => {
    const st = await open('j2');
    assert.deepEqual(st.titles(), ['j2 work'], `REGRESSION: the job is not open: ${st.s.text().slice(0, 400)}`);
    assert.deepEqual([st.held, st.taken], [null, 1], 'taken once');
    assert.equal(localStorage.getItem('tab:dispatch:subView'), 'queue', 'REGRESSION: the view kept is written over');
    st.show(false); st.s.settle(); st.show(true); st.s.settle(); await st.s.turns(12);
    assert.deepEqual(st.titles(), [], 'the next visit is the member\'s own view');
    const plain = await open(null);
    assert.deepEqual([plain.titles(), plain.taken], [[], 0]);
});

test('DJ2 a job that is gone is said as that; none picked keeps the plain words', async () => {
    assert.match((await open('j_gone')).s.text(), /That job is no longer in Dispatch\./);
    const none = (await open(null, 'jobs')).s.text();
    assert.ok(/Select a job to edit\./.test(none) && !/no longer in Dispatch/.test(none), none.slice(0, 200));
});

test('DJ3 App hands the tab both, and an org switch drops a refused quote save\'s words with the last org\'s lists — never a reload of the same org', () => {
    const at = APP.indexOf('    const appContextValue = {');
    assert.ok(at >= 0 && APP.slice(at, APP.indexOf('\n    };', at)).includes('\n        dispatchDeepJob, setDispatchDeepJob,'), 'REGRESSION: the job never reaches Dispatch');
    const start = 'if (listsOrgRef.current && listsOrgRef.current !== organization.id) {', i = APP.indexOf(start);
    const block = APP.slice(i, APP.indexOf('listsOrgRef.current = organization.id;', i));
    const run = (was) => { const did = []; const scope = new Proxy({ listsOrgRef: { current: was }, organization: { id: 'org_b' }, documentsHook: { setDocuments() {} } }, { has: () => true, get: (o, k) => (k === Symbol.unscopables ? undefined : k in o ? o[k] : (...a) => { did.push([k, ...a]); }) }); new Function('scope', `with (scope) { ${block} }`)(scope); return did; };
    assert.ok(run('org_a').some(([k, v]) => k === 'setQuoteModalError' && v === null), 'REGRESSION: the last org\'s refusal over the next org\'s quotes');
    assert.deepEqual([run('org_b'), run(null)], [[], []]);
});

const INVOICE = { id: 'i1', invoiceNumber: 'INV-1', jobId: 'j1', customerId: 'c1', status: 'draft', issueDate: '2026-12-01', dueDate: '2026-12-31', paymentTerms: 'Net 30', taxRate: '0', lineItems: [{ description: 'Work', quantity: 1, unitPrice: 10, totalPrice: 10 }], subtotal: '10', taxAmount: '0', total: '10' };
test('DJ5 a draft invoice\'s due date follows its terms and issue date, worked out from the invoice as opened; one typed by hand, or that the terms never gave, stays', async () => {
    const editing = async (more = {}) => {
        const sent = [];
        const st = await open('j1', 'queue', (path, init) => { if (!path.startsWith('invoices')) return undefined; if (init.method === 'PUT') { sent.push(JSON.parse(init.body)); return { invoice: { ...INVOICE, ...sent.at(-1) } }; } return { invoices: [{ ...INVOICE, ...more }] }; });
        await st.s.turns(20);
        const s = st.s, button = (label) => s.all((n) => n.type === 'button' && s.textOf(n) === label)[0];
        s.press(button('Edit'));
        return { due: () => s.field('Due date').props.value, type: (label, v) => s.type(s.field(label), v), save: async () => { s.press(button('Save invoice')); await s.turns(8); return sent.at(-1); } };
    };
    const a = await editing();
    for (const typed of ['Net', 'Net 6', 'Net 60']) a.type('Terms', typed);
    assert.equal(a.due(), '2027-01-30', 'REGRESSION: the due date of the last terms, or of a keystroke on the way');
    a.type('Issue date', '2026-12-11');
    assert.equal(a.due(), '2027-02-09');
    const body = await a.save();
    assert.deepEqual([body.dueDate, body.issueDate, body.paymentTerms, 'dueEdited' in body], ['2027-02-09', '2026-12-11', 'Net 60', false]);
    const own = await editing();
    own.type('Due date', '2027-03-01'); own.type('Terms', 'Net 60'); own.type('Issue date', '2026-12-11');
    assert.equal(own.due(), '2027-03-01', 'REGRESSION: a due date typed by hand written over');
    const agreed = await editing({ dueDate: '2027-01-15' });
    for (const typed of ['Net 45', 'Net 60']) agreed.type('Terms', typed);   // Net 45 gives that very day: still not what the invoice held it by
    assert.equal(agreed.due(), '2027-01-15', 'one the terms never gave');
    const none = await editing();
    none.type('Terms', 'As agreed');
    assert.equal(none.due(), '');
    assert.equal((await none.save()).dueDate, null);
});

test('DJ6 the Invoices list: one set of columns for the heading and the rows, no narrower than they need, the card scrolling; a long customer name is cut with its whole in a tooltip', async () => {
    const st = await open(null, 'invoices', (path) => (path.startsWith('invoices') ? { invoices: [INVOICE] } : undefined)), s = st.s;
    await s.turns(20);
    const grids = s.all((n) => n.type === 'div' && n.props.style?.gridTemplateColumns?.startsWith('130px'));
    assert.equal(grids.length, 2);
    const columns = grids[0].props.style.gridTemplateColumns;
    assert.equal(grids[1].props.style.gridTemplateColumns, columns);
    assert.match(columns, /minmax\(150px, 1fr\)/, "REGRESSION: the customer's name squeezed to nothing");
    const box = s.all((n) => n.type === 'div' && n.children.includes(grids[0])).at(-1), card = s.all((n) => n.type === 'div' && n.children.includes(box)).at(-1);
    const { gap, padding } = grids[1].props.style, widths = [...columns.matchAll(/(\d+)px/g)].map((m) => Number(m[1]));
    assert.equal(box.props.style.minWidth, widths.reduce((a, b) => a + b, 0) + gap * (widths.length - 1) + 2 * Number(padding.split(' ')[1].replace('px', '')), 'every column, gap and padding');
    assert.equal(card.props.style.overflowX, 'auto', 'REGRESSION: the Status column runs off the card');
    const name = s.all((n) => n.type === 'span' && n.props.title === 'Acme')[0];
    assert.deepEqual([s.textOf(name), name.props.style.overflow, name.props.style.textOverflow, name.props.style.whiteSpace], ['Acme', 'hidden', 'ellipsis', 'nowrap']);
});

test('DJ4 a job\'s status reads in words, one rule for Dispatch and the quote\'s card', () => {
    assert.deepEqual(['en_route', 'requires_follow_up', 'completed', '', null].map(jobStatusLabel), ['En route', 'Requires follow up', 'Completed', '', '']);
    for (const s of JOB_STATUSES) assert.ok(!jobStatusLabel(s).includes('_'));
});
