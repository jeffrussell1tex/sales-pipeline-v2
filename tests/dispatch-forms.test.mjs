// tests/dispatch-forms.test.mjs
//
// State §0.445 (the batch plan's step 103) — Dispatch's forms: typed work is asked about before anything takes its place, a form
// is held while its save is out, an answer after its view was left is said above every view, Work Schedules sends one save at a
// time and only what changed, and hours end after they start. The whole tab, mounted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { open, pickJob, saveJob, discard as take, banner, pickTime, answered, row, at, ANN, BOB, WEEK, DAY } from './helpers/dispatchTab.mjs';

const later = () => { let done; const p = new Promise((r) => { done = r; }); return Object.assign(p, { done }); };
const down = () => { throw new TypeError('Failed to fetch'); };
const shut = (st) => st.s.all((n) => n.props.inert === '').length > 0;   // held: nothing inside is pressed or typed
const tab = (st) => st.s.one((n) => n.type === 'button' && n.props.style?.borderBottom?.startsWith('2px solid') && !n.props.style.borderBottom.includes('transparent'), 'the open sub-tab');
const on = (st) => st.s.textOf(tab(st));
const pressTab = async (st, name) => { st.s.press(st.s.one((n) => n.type === 'button' && n.props.style?.borderBottom?.startsWith('2px') && st.s.textOf(n).startsWith(name), name)); await st.s.turns(4); };
const byText = (st, words, type = 'div') => st.s.all((n) => n.type === type && n.props.onClick && st.s.textOf(n).startsWith(words)).at(-1);
const near = (st) => { const d = new Date(); const iso = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; return iso(d); };

const J1 = row('j1', 'Fix boiler'), J2 = row('j2', 'Clear drain');
const PLAN = { id: 'pl1', name: 'Quarterly', active: true, cadence: 'monthly', intervalDays: 90, visitsPerYear: 4, leadDays: 30, anchorMode: 'fixed' };
const TYPES = [{ id: 'pto', name: 'Vacation' }, { id: 'sick', name: 'Sick' }];
const BLOCK = (more = {}) => ({ id: 'b1', techId: 't1', blockType: 'pto', startDate: near(), endDate: near(), allDay: true, startTime: null, endTime: null, title: null, notes: '', ...more });
const invoice = (more = {}) => ({ id: 'i1', jobId: 'j1', invoiceNumber: 'INV-7', status: 'draft', lineItems: [{ description: 'Labor', itemType: 'labor', quantity: 1, unitPrice: 50, totalPrice: 50 }], taxRate: 0, total: 50, issueDate: '2026-12-01', dueDate: '2026-12-31', paymentTerms: 'Net 30', notes: '', ...more });
const invoices = (list) => (path, { method }) => (method === 'GET' && path.startsWith('invoices') ? { invoices: list } : undefined);

// Each form with something typed: how it is opened and typed into, and what still holds the typing.
const FORMS = {
    'the Jobs editor': async (more) => { const st = await open({ view: 'jobs', jobs: [J1, J2], ...more }); await pickJob(st, 'Fix boiler'); st.s.type(st.s.field('Title *'), 'Fix the boiler'); return [st, () => st.s.field('Title *').props.value === 'Fix the boiler', 'Jobs']; },
    'an invoice’s draft': async (more) => { const st = await open({ view: 'jobs', jobs: [J1, J2], answer: invoices([invoice()]), ...more }); await pickJob(st, 'Fix boiler'); await st.s.turns(6); st.s.press(st.s.button('Edit')); st.s.type(st.s.field('Terms'), 'Net 60'); return [st, () => st.s.field('Terms').props.value === 'Net 60', 'Jobs']; },
    'a payment': async (more) => { const st = await open({ view: 'jobs', jobs: [J1, J2], answer: invoices([invoice({ status: 'issued' })]), ...more }); await pickJob(st, 'Fix boiler'); await st.s.turns(6); st.s.press(st.s.button('Mark paid')); st.s.type(st.s.labelled('Amount paid'), '20'); return [st, () => st.s.labelled('Amount paid').props.value === '20', 'Jobs']; },
    'a customer': async (more) => { const st = await open({ view: 'customers', ...more }); st.s.press(st.s.button('Edit details')); st.s.type(st.s.field('Name *'), 'Acme Two'); return [st, () => st.s.field('Name *').props.value === 'Acme Two', 'Customers']; },
    'a technician': async (more) => { const st = await open({ view: 'techs', ...more }); st.s.press(byText(st, 'Ann Lee')); st.s.type(st.s.field('First name *'), 'Anne'); return [st, () => st.s.field('First name *').props.value === 'Anne', 'Technicians']; },
    'a time off': async (more) => { const st = await open({ view: 'schedule', settings: { dispatchBlockTypes: TYPES }, blocks: [BLOCK()], ...more }); st.s.press(byText(st, 'Vacation')); st.s.type(st.s.field('Notes'), 'Dentist'); return [st, () => st.s.field('Notes').props.value === 'Dentist', 'Work Schedules']; },
    'a shift pattern': async (more) => { const st = await open({ view: 'schedule', ...more }); st.s.press(st.s.all((n) => n.type === 'span' && st.s.textOf(n) === 'Edit shift pattern')[0]); pickTime(st.s, 'Mon start', '07:00'); return [st, () => st.s.textOf(st.s.labelled('Mon start')).startsWith('7:00 AM'), 'Work Schedules']; },
};

test('DF1 typed work is asked about before another sub-tab takes its place: Stay keeps it, Discard and continue leaves; untouched, or the sub-tab already open, nothing is asked', async () => {
    for (const [what, type] of Object.entries(FORMS)) {
        const [st, holds, here] = await type();
        await pressTab(st, 'Job Board');
        assert.deepEqual([what, st.asked.length, st.asked[0]?.words, st.asked[0]?.labels.confirm], [what, 1, 'You have unsaved changes. Discard them?', 'Discard and continue']);
        assert.ok(holds() && on(st) === here, `${what}: Stay keeps the view and what was typed`);
        await pressTab(st, here);
        assert.ok(holds() && st.asked.length === 1, `${what}: the sub-tab already open asks and does nothing`);
        await take(st);
        assert.equal(on(st), 'Job Board', what);
        await pressTab(st, 'Queue');
        assert.deepEqual([what, st.asked.length, on(st)], [what, 1, 'Queue'], 'discarded, it asks no more');
    }
    for (const view of ['Jobs', 'Customers', 'Technicians', 'Work Schedules', 'Service Due']) {
        const st = await open({ jobs: [J1] });
        await pressTab(st, view); await pressTab(st, 'Queue');
        assert.deepEqual([st.asked, on(st)], [[], 'Queue'], `${view}, untouched`);
    }
});

test('DF2 the Jobs list asks before another job takes the editor’s place, and not for the one already open; a link that opens a job asks too', async () => {
    const [st, holds] = await FORMS['the Jobs editor']();
    await pickJob(st, 'Fix boiler');
    assert.ok(st.asked.length === 0 && holds(), 'its own row: nothing asked, nothing done');
    await pickJob(st, 'Clear drain');
    assert.ok(st.asked.length === 1 && holds(), 'kept until Discard');
    await take(st);
    assert.equal(st.s.field('Title *').props.value, 'Clear drain');
    // A link: a scheduled visit's Open job, over a reason typed for another.
    const out = await open({ view: 'due', jobs: [at('j9', 'Visit', near(), '09:00', ['t1'], { customerId: 'c2', servicePlanId: 'pl1', planDueDate: near() })], plans: [PLAN],
        customers: [{ id: 'c1', name: 'Acme', servicePlanId: 'pl1', planStartDate: near() }, { id: 'c2', name: 'Beta', servicePlanId: 'pl1', planStartDate: near() }] });
    out.s.press(out.s.all((n) => n.type === 'button' && out.s.textOf(n) === 'Skip')[0]);
    await pressTab(out, 'Queue');
    assert.deepEqual([out.asked.length, on(out)], [0, 'Queue'], 'an editor opened and empty holds nothing');
    await pressTab(out, 'Service Due');
    out.s.press(out.s.all((n) => n.type === 'button' && out.s.textOf(n) === 'Skip')[0]);
    out.s.type(out.s.one((n) => n.props.placeholder === 'Reason (optional)'), 'Away');
    out.s.press(out.s.button('Open job')); await out.s.turns(4);
    assert.deepEqual([out.asked.length, on(out).startsWith('Service Due')], [1, true]);
    assert.equal(out.s.one((n) => n.props.placeholder === 'Reason (optional)').props.value, 'Away');
    await take(out);
    assert.deepEqual([on(out), out.s.field('Title *').props.value], ['Jobs', 'Visit']);
});

test('DF3 a save still out is asked about in its own words; one whose answer proved nothing is asked until a later one lands', async () => {
    const out = later(), [st, holds] = await FORMS['the Jobs editor']({ answer: (p, { method }) => (method === 'PUT' ? (st0.n++ ? undefined : out) : undefined) });
    await saveJob(st);
    await pressTab(st, 'Queue');
    assert.deepEqual([st.asked[0].words.startsWith('What you pressed here is still on its way.'), st.asked[0].labels.confirm], [true, 'Continue']);
    out.done(answered(502, {})); await st.s.turns(8);
    await pressTab(st, 'Queue');
    assert.equal(st.asked[1].words, 'Stay to check, save again, or discard what is still here and continue.');
    assert.ok(holds());
    await saveJob(st);
    await pressTab(st, 'Queue');
    assert.deepEqual([st.asked.length, on(st)], [2, 'Queue'], 'landed: nothing is left to ask about');
});
const st0 = { n: 0 };

test('DF3b a create an earlier press made, changed since: what is left is asked about as unsaved changes, no more as one that may have landed', async () => {
    const kinds = {
        'a customer': ['customers', '+ New customer', 'Name *', 'Beta', 'Beta Two', 'customer', {}],
        'a technician': ['techs', '+ New', 'First name *', 'Dee', 'Deena', 'technician', { 'Last name *': 'Fox' }],
        'a time off': ['schedule', null, 'Notes', 'Dentist', 'Doctor', 'block', {}],
    };
    for (const [what, [view, add, field, first, then, key, more]] of Object.entries(kinds)) {
        let made = null;
        const st = await open({ view, settings: { dispatchBlockTypes: TYPES }, answer: (p, { method, body }) => { if (method !== 'POST') return undefined; if (made) return answered(409, { error: 'In use.', code: 'idInUse', [key]: made }); made = { ...body, userId: null }; return answered(502, {}); } });
        if (add) st.s.press(st.s.button(add)); else st.s.press(st.s.all((n) => n.type === 'div' && n.props.style?.minWidth === 118 && n.props.onClick)[1]);
        st.s.type(st.s.field(field), first);
        for (const [f, v] of Object.entries(more)) st.s.type(st.s.field(f), v);
        const press = async () => { st.s.press(st.s.all((n) => n.type === 'button' && /^(Create |Save$)/.test(st.s.textOf(n)))[0]); await st.s.turns(10); };
        await press();
        await pressTab(st, 'Queue');
        assert.equal(st.asked[0]?.words, 'Stay to check, save again, or discard what is still here and continue.', what);
        st.s.type(st.s.field(field), then);
        await press();
        assert.ok(st.s.text().includes('was already created by an earlier press. What you changed since is in the form'), what);
        await pressTab(st, 'Queue');
        assert.equal(st.asked[1]?.words, 'You have unsaved changes. Discard them?', what);
    }
});

test('DF4 the customer, technician and invoice forms, the time off and the shift pattern are held while their save is out, their times with them', async () => {
    const press = { 'an invoice’s draft': 'Save invoice', 'a customer': 'Save changes', 'a time off': 'Save', 'a shift pattern': 'Save pattern' };
    for (const [what, save] of Object.entries(press)) {
        const out = later(), list = invoices([invoice()]);
        const [st] = await FORMS[what]({ answer: (p, init) => (init.method === 'PUT' ? out : list(p, init)) });
        assert.equal(shut(st), false, what);
        st.s.press(st.s.button(save)); await st.s.turns(4);
        assert.equal(shut(st), true, `${what}: held`);
        if (what === 'a shift pattern') assert.equal(st.s.labelled('Mon start').props.disabled, true, 'its menu hangs outside what is held');
        out.done(answered(400, { error: 'No.' })); await st.s.turns(8);
        assert.equal(shut(st), false, `${what}: free again`);
    }
});

test('DF5 an answer after its view was left is said above every view, naming its record, each until its own Close; none while the view stands', async () => {
    const say = { 'the Jobs editor': ['Save changes', 'J1: Saved', 'J1: No.'], 'an invoice’s draft': ['Save invoice', 'INV-7: The invoice was saved.', 'INV-7: The invoice was not saved — No.'],
        'a customer': ['Save changes', 'Acme Two: Saved.', 'Acme Two: No.'], 'a technician': ['Save', 'Anne Lee: Saved.', 'Anne Lee: No.'],
        'a time off': ['Save', 'Ann Lee’s time off: Saved.', 'Ann Lee’s time off: No.'], 'a shift pattern': ['Save pattern', 'Ann Lee’s shift pattern: Saved.', 'Ann Lee’s shift pattern: Not saved — No.'] };
    for (const [what, [save, landed, refused]] of Object.entries(say)) for (const left of [true, false]) for (const ok of [true, false]) {
        const out = later(), list = invoices([invoice()]);
        const [st] = await FORMS[what]({ answer: (p, init) => (init.method === 'PUT' ? out : list(p, init)) });
        const body = { job: { ...J1, title: 'Fix the boiler' }, invoice: invoice({ paymentTerms: 'Net 60' }), customer: { id: 'c1', name: 'Acme Two' }, technician: { ...ANN, firstName: 'Anne' }, block: BLOCK({ notes: 'Dentist' }) };
        st.s.press(st.s.all((n) => n.type === 'button' && new RegExp(`^${save}`).test(st.s.textOf(n)))[0]); await st.s.turns(4);
        if (left) { await pressTab(st, 'Queue'); await take(st); }
        out.done(ok ? answered(200, body) : answered(400, { error: 'No.' })); await st.s.turns(10);
        assert.equal(banner(st.s), !left ? '' : `${ok ? landed : refused} ${/^J1|^INV/.test(landed) ? 'Open job ' : ''}Close`, `${what}, left ${left}, landed ${ok}`);
        if (left) assert.equal(on(st), 'Queue');
    }
    // A second under the first, never over it.
    const outs = [later(), later()], [st] = await FORMS['the Jobs editor']({ answer: (p, { method }) => (method === 'PUT' ? outs[st.sent.length - 1] : undefined) });
    await saveJob(st); await pressTab(st, 'Queue'); await take(st); await pressTab(st, 'Jobs'); await pickJob(st, 'Clear drain');
    st.s.type(st.s.field('Title *'), 'Clear the drain'); await saveJob(st); await pressTab(st, 'Queue'); await take(st);
    outs[0].done(answered(400, { error: 'First.' })); await st.s.turns(8);
    outs[1].done(answered(400, { error: 'Second.' })); await st.s.turns(8);
    assert.equal(banner(st.s), 'J1: First. Open job Close J2: Second. Open job Close');
    st.s.press(st.s.all((n) => n.type === 'button' && st.s.textOf(n) === 'Close')[0]);
    assert.equal(banner(st.s), 'J2: Second. Open job Close');
    st.s.press(st.s.button('Open job')); await st.s.turns(4);
    assert.deepEqual([banner(st.s), st.s.field('Title *').props.value], ['', 'Clear drain'], 'opened, its words go');
    // Another org: nothing of the last one's.
    const gone = later(), [over] = await FORMS['a customer']({ answer: (p, { method }) => (method === 'PUT' ? gone : undefined) });
    over.s.press(over.s.button('Save changes')); await over.s.turns(4);
    over.org('org_b'); over.s.settle(); await over.s.turns(12);
    gone.done(answered(400, { error: 'No.' })); await over.s.turns(8);
    assert.equal(banner(over.s), '');
});

test('DF6 a link whose question is answered Stay is forgotten: its words stand, and the job is not opened by the next visit to Jobs', async () => {
    const out = later(), [st, holds] = await FORMS['the Jobs editor']({ answer: (p, { method }) => (method === 'PUT' ? out : undefined) });
    await saveJob(st); await pickJob(st, 'Clear drain'); await take(st);
    out.done(answered(400, { error: 'No.' })); await st.s.turns(8);
    st.s.type(st.s.field('Title *'), 'Clear the drain');
    const asked = st.asked.length;
    st.s.press(st.s.button('Open job')); await st.s.turns(4);
    assert.deepEqual([st.asked.length, st.s.field('Title *').props.value, banner(st.s)], [asked + 1, 'Clear the drain', 'J1: No. Open job Close']);
    assert.ok(!holds());
    await pressTab(st, 'Queue'); await take(st); await pressTab(st, 'Jobs');
    assert.equal(st.s.all((n) => n.type === 'label' && st.s.textOf(n) === 'Title *').length, 0, 'no job opened by itself');
});

test('DF7 two time offs at once: the second sends nothing and says why, until the last job of the first has gone back', async () => {
    const day = near(), job = at('j1', 'Fix boiler', day, '09:00', ['t1']), out = later();
    const st = await open({ view: 'schedule', settings: { dispatchBlockTypes: TYPES }, jobs: [job], blocks: [BLOCK({ id: 'b2', techId: 't2' })],
        answer: (p, { method, body }) => (method === 'POST' ? { block: body } : p.startsWith('dispatch-jobs?id=') ? out : undefined) });
    const cell = (who) => st.s.all((n) => n.type === 'div' && n.props.style?.minHeight === 62).find((n) => st.s.textOf(n).startsWith(who));
    const today = (who) => st.s.all((n) => n.type === 'div' && n.props.style?.minWidth === 118, [cell(who)])[new Date().getDay()];
    st.s.press(today('Ann')); st.s.press(st.s.button('Save'));
    st.s.press(st.s.button('Accept & re-crew')); await st.s.turns(6);
    assert.equal(st.sent.length, 2, 'the time off, and the job on its way back');
    await pressTab(st, 'Queue'); await pressTab(st, 'Work Schedules');
    const before = st.sent.length;
    st.s.press(byText(st, 'Vacation')); st.s.type(st.s.field('Notes'), 'x'); st.s.press(st.s.button('Save')); await st.s.turns(4);
    assert.equal(st.sent.length, before);
    assert.ok(st.s.text().includes('Another time-off save is still in progress. Wait for it to finish, then save.'));
    assert.ok(!st.s.text().includes('may have been'));
    out.done(answered(200, { job: { ...job, status: 'unscheduled', assignedTechId: null } })); await st.s.turns(8);
    assert.equal(on(st), 'Work Schedules', 'never moved from where they are now');
    assert.equal(banner(st.s), 'Ann Lee’s time off: Saved. 1 job went back to the queue. Close');
    st.s.press(st.s.button('Save')); await st.s.turns(6);
    assert.equal(st.sent.length, before + 1, 'free again');
});

test('DF8 still on Work Schedules, a time off whose job went back opens the queue on it', async () => {
    const day = near(), job = at('j1', 'Fix boiler', day, '09:00', ['t1']);
    const st = await open({ view: 'schedule', settings: { dispatchBlockTypes: TYPES }, jobs: [job], blocks: [BLOCK()], answer: () => undefined });
    st.s.press(byText(st, 'Vacation')); st.s.press(st.s.button('Save'));
    st.s.press(st.s.button('Accept & re-crew')); await st.s.turns(10);
    assert.deepEqual(st.sent.map(([m, p]) => `${m} ${p}`), ['PUT dispatch-jobs?id=j1'], 'nothing changed on the time off: its job alone is sent');
    assert.deepEqual([on(st), banner(st.s)], ['Queue', '']);
});

test('DF9 an edit of a time off sends what changed — its days together, its hours together — again after an answer that proved nothing; unchanged, nothing', async () => {
    const stored = BLOCK({ allDay: false, startTime: '09:10', endTime: '12:00', notes: 'Old' });
    let n = 0;
    const st = await open({ view: 'schedule', settings: { dispatchBlockTypes: TYPES }, blocks: [stored], answer: (p, { method, body }) => (method !== 'PUT' ? undefined : n++ === 1 ? answered(502, {}) : { block: { ...stored, ...body } }) });
    const edit = () => st.s.press(byText(st, 'Vacation')), save = async () => { st.s.press(st.s.button('Save')); await st.s.turns(6); };
    edit(); assert.ok(st.s.textOf(st.s.labelled('Start')).startsWith('9:10 AM'), 'a time off its steps is drawn as stored');
    await save(); assert.deepEqual([st.sent, st.s.text().includes('Edit time off')], [[], false], 'closed, nothing sent');
    edit(); st.s.type(st.s.field('Notes'), 'New'); await save();
    assert.deepEqual(st.sent[0], ['PUT', 'dispatch-schedule-blocks?id=b1', { id: 'b1', notes: 'New' }]);
    edit(); pickTime(st.s, 'End', '13:15'); await save();
    assert.deepEqual(st.sent[1][2], { id: 'b1', allDay: false, startTime: '09:10', endTime: '13:15' });
    pickTime(st.s, 'End', '12:00'); await save();
    assert.deepEqual(st.sent[2][2], { id: 'b1', allDay: false, startTime: '09:10', endTime: '12:00' }, 'put back as it was: it may have been written');
    edit(); st.s.type(st.s.field('To'), '2099-01-01'); st.s.type(st.s.field('From'), stored.startDate); await save();
    assert.deepEqual(st.sent[3][2], { id: 'b1', startDate: stored.startDate, endDate: '2099-01-01' });
});

test('DF10 deleting a time off asks first, whose and which days, and the last failure’s words go; kept, nothing is sent', async () => {
    let n = 0;
    const st = await open({ view: 'schedule', settings: { dispatchBlockTypes: TYPES }, blocks: [BLOCK({ endDate: '2099-01-08' })], answer: (p, { method }) => (method === 'DELETE' ? (n++ ? { ok: true } : answered(400, { error: 'Not now.' })) : undefined) });
    st.s.press(byText(st, 'Vacation')); st.s.type(st.s.field('From'), '2098-02-03');
    st.s.press(st.s.button('Delete')); await st.s.turns(4);
    const d = new Date(), today = `${d.getDate()} ${d.toLocaleDateString('en-US', { month: 'short' })}`;
    assert.deepEqual([st.sent, st.asked[0].words, st.asked[0].danger, st.asked[0].labels], [[], `Delete Ann Lee’s time off, ${today} to 8 Jan? This cannot be undone.`, undefined, undefined], 'the days as stored; the confirm’s own Delete');
    await take(st);
    assert.ok(st.s.text().includes('Not now.'));
    st.s.press(st.s.button('Delete')); await st.s.turns(2);
    assert.ok(!st.s.text().includes('Not now.'), 'cleared as it is asked again');
    await take(st);
    assert.ok(!st.s.text().includes('Vacation'));
});

test('DF11 hours that end before they start are refused under Save, nothing sent: a time off’s, and a shift pattern’s first wrong day — as stored they are not asked', async () => {
    const st = await open({ view: 'schedule', settings: { dispatchBlockTypes: TYPES }, blocks: [BLOCK({ allDay: false, startTime: '14:00', endTime: '09:00' })], techs: [{ ...ANN, workingHours: { ...WEEK, mon: DAY('17:00', '08:00') } }, BOB] });
    st.s.press(byText(st, 'Vacation')); st.s.type(st.s.field('Notes'), 'x'); st.s.press(st.s.button('Save')); await st.s.turns(6);
    assert.equal(st.sent.length, 1, 'held as stored');
    st.s.press(byText(st, 'Vacation')); pickTime(st.s, 'End', '10:00'); st.s.press(st.s.button('Save')); await st.s.turns(6);
    assert.deepEqual([st.sent.length, st.s.text().includes('The end time must be after the start time.')], [1, true]);
    st.s.press(st.s.button('Cancel')); await take(st);
    const pattern = (n) => st.s.press(st.s.all((x) => x.type === 'span' && st.s.textOf(x) === 'Edit shift pattern')[n]);
    pattern(0);
    pickTime(st.s, 'Tue end', '06:15'); st.s.press(st.s.button('Save pattern')); await st.s.turns(4);
    assert.deepEqual([st.sent.length, st.s.text().includes('Tuesday: the end time must be after the start time.')], [1, true], 'the day changed, not Monday as stored');
    assert.equal(st.s.all((n) => n.props['aria-label'] === 'Clear time').length, 0, 'a working day always has its hours');
});

test('DF12 hours saved whose answer cannot be read say so, in the dialog', async () => {
    const [st] = await FORMS['a shift pattern']({ answer: (p, { method }) => (method === 'PUT' ? answered(200, new Error('no JSON')) : undefined) });
    st.s.press(st.s.button('Save pattern')); await st.s.turns(6);
    assert.ok(st.s.text().includes('The hours were saved, but the answer couldn’t be read. Refresh to see them.'));
    assert.ok(!st.s.text().includes('Not saved') && !st.s.text().includes('may have'));
});

test('DF13 a create of an invoice refused after one that may have landed says so of this press alone; refused at first, plainly', async () => {
    const run = async (answers) => {
        const st = await open({ view: 'jobs', jobs: [J1], answer: (p, { method }) => (!p.startsWith('invoices') ? undefined : method === 'GET' ? { invoices: [] } : answers.shift()) });
        await pickJob(st, 'Fix boiler'); await st.s.turns(6);
        while (answers.length) { st.s.press(st.s.button('Create invoice')); await st.s.turns(6); }
        return st.s.all((n) => n.props.role === 'alert').map((n) => st.s.textOf(n)).join('');
    };
    const no = () => answered(409, { error: 'This job has no lines.' });
    assert.equal(await run([no()]), 'The invoice was not created — This job has no lines.');
    for (const lost of [answered(502, {}), new TypeError('Failed to fetch')]) assert.equal(await run([lost, no()]), 'The invoice was not created by this press — This job has no lines. An earlier press may have created it: reload to see.');
});

test('DF14 Service due: a second press while one is out sends nothing', async () => {
    const out = later();
    const st = await open({ view: 'due', plans: [PLAN], customers: [{ id: 'c1', name: 'Acme', servicePlanId: 'pl1', planStartDate: near() }], answer: (p, { method }) => (method === 'POST' ? out : undefined) });
    st.s.press(st.s.button('Skip')); st.s.type(st.s.one((n) => n.props.placeholder === 'Reason (optional)'), 'Away');
    const confirm = st.s.button('Confirm skip').props.onClick;
    confirm(); confirm(); await st.s.turns(4);
    assert.equal(st.sent.length, 1);
    assert.equal(st.s.button('Confirm skip').props.disabled, true);
    await pressTab(st, 'Queue'); await take(st);
    out.done(answered(400, { error: 'No.' })); await st.s.turns(6);
    assert.equal(banner(st.s), 'Acme: The visit was not skipped — No. Close', 'left meanwhile: said where they are');
});

test('DF15 what is typed while a Save is out — on that form, or on another job — is asked about as unsaved; the form as pressed as on its way', async () => {
    const SENDING = [['What you pressed here is still on its way', 'Continue']], UNSAVED = [['You have unsaved changes', 'Discard and continue']];
    for (const [field, value] of [['Title *', 'Fix the old boiler'], ['Street', '1 Elm']]) {
        const out = later(), [st] = await FORMS['the Jobs editor']({ answer: (p, { method }) => (method === 'PUT' ? out : undefined) }), { s } = st;
        const asks = async () => { const n = st.asked.length; await pressTab(st, 'Queue'); return st.asked.slice(n).map((a) => [a.words.split('.')[0], a.labels.confirm]); };
        await saveJob(st);
        assert.deepEqual(await asks(), SENDING);
        s.type(s.field(field), value);
        assert.deepEqual(await asks(), UNSAVED, `REGRESSION: ${field} typed after its Save went out, dropped as "still on its way"`);
        s.type(s.field('Title *'), 'Fix boiler'); s.type(s.field('Street'), '');
        assert.deepEqual(await asks(), UNSAVED, 'REGRESSION: put back as it was while its Save is out, and nothing asked: what was sent stays');
        await pickJob(st, 'Clear drain'); await take(st);
        assert.equal(st.typed.current, false, 'nothing typed on this one');
        s.type(s.field('Title *'), 'Clear the drain');
        assert.deepEqual(await asks(), UNSAVED, 'REGRESSION: one job’s Save out, another job’s typing dropped as on its way');
        out.done(answered(400, { error: 'No.' })); await s.turns(8);
        assert.deepEqual(await asks(), UNSAVED);
    }
});

test('DF16 "still on its way" answered once the save has ended: refused, what is typed is asked about again; landed, it goes', async () => {
    for (const [ends, asked, where] of [[{ status: 400, body: { error: 'Title is too long.' } }, 2, 'Jobs'], [{ status: 200, body: { job: { ...J1, title: 'Fix the boiler' } } }, 1, 'Queue']]) {
        const out = later(), [st] = await FORMS['the Jobs editor']({ answer: (p, { method }) => (method === 'PUT' ? out : undefined) });
        await saveJob(st); await pressTab(st, 'Queue');
        out.done(answered(ends.status, ends.body)); await st.s.turns(8);
        await take(st);
        assert.deepEqual([st.asked.length, on(st)], [asked, where], 'REGRESSION: a refused save’s form dropped by a question asked before the refusal');
        if (asked === 2) { assert.equal(st.asked[1].words, 'You have unsaved changes. Discard them?'); await take(st); assert.equal(on(st), 'Queue'); }
    }
});

test('DF17 Service due: a skip that lands leaves another row’s open editor as it is, and what is typed there meanwhile is asked about as unsaved', async () => {
    const out = later(), st = await open({ view: 'due', plans: [PLAN], customers: ['Acme', 'Beta'].map((name, i) => ({ id: `c${i + 1}`, name, servicePlanId: 'pl1', planStartDate: near() })), answer: (p, { method, body }) => (method === 'POST' ? out.then(() => ({ visit: { id: 'v1', ...body } })) : undefined) }), { s } = st;
    const skip = (i) => s.press(s.all((n) => n.type === 'button' && s.textOf(n) === 'Skip')[i]), reason = () => s.all((n) => n.props.placeholder === 'Reason (optional)')[0];
    skip(0); s.type(reason(), 'Away'); s.press(s.button('Confirm skip')); await s.turns(4);
    await pressTab(st, 'Queue');
    skip(1); s.type(reason(), 'Closed for winter');
    await pressTab(st, 'Queue');
    assert.deepEqual(st.asked.map((a) => a.labels.confirm), ['Continue', 'Discard and continue'], 'REGRESSION: a reason typed on another row dropped as "still on its way"');
    out.done(); await s.turns(8);
    assert.deepEqual([reason()?.props.value, st.typed.current], ['Closed for winter', true], 'REGRESSION: one row’s skip shut the other’s editor');
    // Refused, a reason is unsaved again, whatever else is on its way there: a deferral's Undo.
    let undone = 0;
    const d = new Date(), soon = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 3), to = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`;
    const no = await open({ view: 'due', plans: [PLAN], customers: ['Acme', 'Beta'].map((name, i) => ({ id: `c${i + 1}`, name, servicePlanId: 'pl1', planStartDate: near() })),
        answer: (p, { method }) => (method === 'POST' ? answered(400, { error: 'No.' }) : method === 'DELETE' ? (undone++, later()) : p.startsWith('dispatch-plan-visits') ? { visits: [{ id: 'v2', customerId: 'c2', planId: 'pl1', dueDate: near(), action: 'deferred', deferredTo: to }] } : undefined) });
    no.s.press(no.s.all((n) => n.type === 'button' && no.s.textOf(n) === 'Skip')[0]); no.s.type(no.s.one((n) => n.props.placeholder === 'Reason (optional)'), 'Away');
    no.s.press(no.s.button('Confirm skip')); await no.s.turns(6);
    no.s.press(no.s.one((n) => n.type === 'span' && no.s.textOf(n) === 'undo')); await no.s.turns(2);
    await pressTab(no, 'Queue');
    assert.deepEqual([undone, no.asked.map((a) => a.labels.confirm)], [1, ['Discard and continue']], 'REGRESSION: a refused skip’s reason dropped as on its way with another row’s Undo');
});
