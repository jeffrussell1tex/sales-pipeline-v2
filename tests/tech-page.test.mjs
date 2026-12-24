// tests/tech-page.test.mjs
//
// State §0.445 (the batch plan's step 103) — the technician's page: what is typed on a card stays with its job wherever a refusal
// moves it, a press sends the notes typed and no others, one job's answer frees its own buttons alone, a cancelled job is no work
// ahead, and the lists are read again. The whole tab, mounted for a technician. And no native time picker is left in src/.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { A, call, CUS } from './helpers/dispatchStore.mjs';
import { open, answered, row, at, ANN } from './helpers/dispatchTab.mjs';

const NOW = new Date(2026, 8, 16, 14, 14);   // Wednesday 16 September 2026, 2:14 PM
const TODAY = '2026-09-16', BEFORE = '2026-09-15', AFTER = '2026-09-18';
const it = (name, run) => test(name, async () => {
    mock.timers.enable({ apis: ['Date'], now: NOW });
    try { await run(); } finally { mock.timers.reset(); }
});
const later = () => { let done; const p = new Promise((r) => { done = r; }); return Object.assign(p, { done }); };
const job = (id, title, date, more = {}) => at(id, title, date, '09:00', ['t1'], more);
const page = (given) => open({ role: 'Technician', techs: [ANN], ...given });
const card = (st, title) => st.s.all((n) => n.type === 'div' && n.props.style?.borderLeft?.startsWith('4px') && st.s.textOf(n).includes(title))[0];
const has = (st, title) => !!card(st, title);
const inCard = (st, title, match) => st.s.all(match, [card(st, title)])[0];
const unfold = (st, title) => { st.s.press(inCard(st, title, (n) => n.type === 'div' && n.props.onClick)); };
const btn = (st, title, words) => inCard(st, title, (n) => n.type === 'button' && st.s.textOf(n) === words);
const box = (st, title, label) => { const l = inCard(st, title, (n) => n.type === 'label' && st.s.textOf(n) === label); const all = st.s.all((n) => n.type === 'textarea', [card(st, title)]); return l && all[label === 'Notes from the field' ? 0 : 1]; };
const press = async (st, title, words, turns = 8) => { st.s.press(btn(st, title, words)); await st.s.turns(turns); };
// The page's sections, each with its jobs in order.
const sections = (st) => { const words = st.s.text(), at2 = ['Overdue', 'Today', 'Coming up', 'Your time off', 'Recently completed'].map((h) => [h, words.search(new RegExp(`${h}(?! \\w+ jobs)`))]).filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]);
    return Object.fromEntries(at2.map(([h, i], k) => [h, words.slice(i + h.length, at2[k + 1]?.[1])])); };
const holding = (st, h, ...titles) => titles.filter((t) => sections(st)[h]?.includes(t));
const alerts = (st) => st.s.all((n) => n.props.role === 'alert').map((n) => st.s.textOf(n));

it('TP1 a refusal that moves a card to another section keeps its words and what was typed on it; one that takes it off the page says both at the top until its Close', async () => {
    const now = job('j1', 'Boiler', AFTER, { status: 'on_site' });
    const st = await page({ jobs: [job('j1', 'Boiler', TODAY, { status: 'on_site' })], answer: (p, { method }) => (method === 'PUT' ? answered(409, { error: 'This job was moved. Nothing was saved.', code: 'stale', job: now }) : undefined) });
    unfold(st, 'Boiler');
    st.s.type(box(st, 'Boiler', 'Notes from the field'), 'Valve stuck'); st.s.type(box(st, 'Boiler', 'Completion notes'), 'Fitted');
    await press(st, 'Boiler', 'Complete job');
    assert.deepEqual(holding(st, 'Coming up', 'Boiler'), ['Boiler']);
    assert.deepEqual([box(st, 'Boiler', 'Notes from the field')?.props.value, box(st, 'Boiler', 'Completion notes')?.props.value], ['Valve stuck', 'Fitted'], 'REGRESSION: the card remounted, its notes lost');
    assert.ok(st.s.textOf(card(st, 'Boiler')).includes('This job was moved. Nothing was saved.'));
    const back = await page({ jobs: [job('j1', 'Boiler', TODAY, { status: 'on_site' })], answer: (p, { method }) => (method === 'PUT' ? answered(409, { error: 'It changed. Nothing was saved.', code: 'stale', job: job('j1', 'Boiler', TODAY, { status: 'scheduled' }) }) : undefined) });
    unfold(back, 'Boiler'); back.s.type(box(back, 'Boiler', 'Completion notes'), 'Fitted');
    await press(back, 'Boiler', 'Complete job');
    assert.equal(box(back, 'Boiler', 'Completion notes')?.props.value, 'Fitted', 'REGRESSION: put back to scheduled meanwhile, its completion notes typed and gone from view');
    for (const gone of [{ ...now, status: 'cancelled' }, { ...now, status: 'unscheduled', scheduledDate: null }]) {
        const off = await page({ jobs: [job('j1', 'Boiler', BEFORE, { status: 'on_site' })], answer: (p, { method }) => (method === 'PUT' ? answered(409, { error: 'It changed. Nothing was saved.', code: 'stale', job: gone }) : undefined) });
        unfold(off, 'Boiler'); off.s.type(box(off, 'Boiler', 'Notes from the field'), 'Valve stuck');
        await press(off, 'Boiler', 'Complete job');
        assert.ok(!has(off, 'Boiler'));
        assert.deepEqual(alerts(off), ['Boiler is no longer on your list. It changed. Nothing was saved. Your notes: Valve stuck Close'], 'REGRESSION: the words and the notes gone with the card');
        assert.equal(off.typed.current, true, 'leaving asks');
        off.s.press(off.s.button('Close'));
        assert.deepEqual([alerts(off), off.typed.current], [[], false]);
    }
});

it('TP2 a press sends a note only when typed, with what it was typed over; saved, the box shows the job’s own again and says so', async () => {
    const st = await page({ jobs: [job('j1', 'Boiler', TODAY, { status: 'on_site', techNotes: 'Old', completionNotes: 'Mine' }), job('j2', 'Drain', TODAY)] });
    const put = () => st.sent.at(-1)[2];
    unfold(st, 'Drain'); unfold(st, 'Boiler');
    assert.equal(btn(st, 'Boiler', 'Save notes').props.disabled, true, 'nothing typed');
    st.s.type(box(st, 'Boiler', 'Notes from the field'), 'Old, and new');
    assert.equal(st.typed.current, true, 'the leave guard is told');
    await press(st, 'Boiler', 'Save notes');
    assert.deepEqual(put(), { id: 'j1', techNotes: 'Old, and new', fromTechNotes: 'Old' });
    assert.ok(st.s.textOf(card(st, 'Boiler')).includes('Notes saved.'));
    assert.deepEqual([box(st, 'Boiler', 'Notes from the field').props.value, st.typed.current], ['Old, and new', false]);
    st.s.type(box(st, 'Boiler', 'Notes from the field'), 'x'); st.s.type(box(st, 'Boiler', 'Notes from the field'), 'Old, and new');
    assert.equal(st.typed.current, false, 'put back as it was: nothing typed');
    await press(st, 'Drain', 'Start travel');
    assert.deepEqual(put(), { id: 'j2', status: 'en_route' });
    await press(st, 'Boiler', 'Complete job');
    assert.deepEqual(put(), { id: 'j1', status: 'completed' }, 'REGRESSION: a Complete wrote both boxes back as the card had opened');
    const both = await page({ jobs: [job('j1', 'Boiler', TODAY, { status: 'on_site' })] });
    unfold(both, 'Boiler'); both.s.type(box(both, 'Boiler', 'Completion notes'), 'Fitted'); await press(both, 'Boiler', 'Complete job');
    assert.deepEqual(both.sent[0][2], { id: 'j1', status: 'completed', completionNotes: 'Fitted', fromCompletionNotes: '' });
});

it('TP3 a note another technician changed: what was typed is kept, theirs shown under it, and a second press replaces it knowingly', async () => {
    let theirs = job('j1', 'Boiler', TODAY, { status: 'on_site', techNotes: 'Theirs' }), n = 0;
    const st = await page({ jobs: [job('j1', 'Boiler', TODAY, { status: 'on_site', techNotes: 'Old' })],
        answer: (p, { method, body }) => (method !== 'PUT' ? undefined : n++ ? { job: { ...theirs, techNotes: body.techNotes } } : answered(409, { error: 'The notes changed. Nothing was saved.', code: 'stale', job: theirs })) });
    unfold(st, 'Boiler'); st.s.type(box(st, 'Boiler', 'Notes from the field'), 'Mine');
    await press(st, 'Boiler', 'Save notes');
    assert.equal(box(st, 'Boiler', 'Notes from the field').props.value, 'Mine');
    assert.ok(st.s.text().includes('Now on the job: Theirs') && st.s.text().includes('The notes changed. Nothing was saved.'));
    await press(st, 'Boiler', 'Save notes');
    assert.deepEqual(st.sent.map(([, , b]) => b.fromTechNotes), ['Old', 'Theirs']);
    assert.ok(!st.s.text().includes('Now on the job'));
});

it('TP4 one job’s answer frees its own buttons alone', async () => {
    const outs = { j1: later(), j2: later() };
    const st = await page({ jobs: [job('j1', 'Boiler', TODAY), job('j2', 'Drain', TODAY)], answer: (p, { method, body }) => (method === 'PUT' ? outs[body.id] : undefined) });
    unfold(st, 'Boiler'); unfold(st, 'Drain');
    await press(st, 'Boiler', 'Start travel', 2); await press(st, 'Drain', 'Start travel', 2);
    outs.j1.done(answered(400, { error: 'No.' })); await st.s.turns(6);
    const held = (t) => st.s.all((n) => n.type === 'button' && n.props.disabled && st.s.textOf(n) !== 'Save notes', [card(st, t)]).length;
    assert.deepEqual(['Boiler', 'Drain'].map(held), [0, 1]);
    assert.equal(st.s.button('Refresh').props.disabled, true, 'nor a read over the press still out');
    outs.j2.done(answered(400, { error: 'No.' })); await st.s.turns(6);
    assert.equal(held('Drain'), 0);
});

it('TP5 a cancelled job is in Today alone, its pill saying so; the last five done are by when they ended, newest first; time off by its day, three, and how many more', async () => {
    const done = (id, title, day, actualEnd) => job(id, title, day, { status: 'completed', actualEnd });
    const off = (id, startDate) => ({ id, techId: 't1', blockType: 'pto', startDate, endDate: startDate, allDay: true });
    const st = await page({ settings: { dispatchBlockTypes: [{ id: 'pto', name: 'Vacation' }] },
        jobs: [job('c1', 'Late off', BEFORE, { status: 'cancelled' }), job('c2', 'Now off', TODAY, { status: 'cancelled' }), job('c3', 'Next off', AFTER, { status: 'cancelled' }), job('l1', 'Late on', BEFORE), job('n1', 'Next on', AFTER),
            done('d1', 'Done one', '2026-09-01', '2026-09-14T15:00:00Z'), done('d2', 'Done two', '2026-09-10', '2026-09-10T15:00:00Z'), done('d3', 'Done three', '2026-09-12', null), done('d4', 'Done four', '2026-09-09', '2026-09-09T15:00:00Z'), done('d5', 'Done five', '2026-09-08', '2026-09-08T15:00:00Z'), done('d6', 'Done six', '2026-09-15', '2026-09-07T15:00:00Z')],
        blocks: [off('b4', '2026-12-04'), off('b2', '2026-10-02'), off('b1', '2026-09-20'), off('b3', '2026-11-03'), off('b5', '2027-01-05')] });
    const all = ['Late off', 'Now off', 'Next off', 'Late on', 'Next on'];
    assert.deepEqual(['Overdue', 'Today', 'Coming up'].map((h) => holding(st, h, ...all)), [['Late on'], ['Now off'], ['Next on']]);
    assert.match(st.s.textOf(card(st, 'Now off')), /Cancelled/);
    const recent = sections(st)['Recently completed'];
    assert.deepEqual([...recent.matchAll(/Done (\w+)/g)].map((m) => m[1]), ['one', 'three', 'two', 'four', 'five']);
    assert.deepEqual([[...sections(st)['Your time off'].matchAll(/\d{4}-\d\d-\d\d/g)].map((m) => m[0]), /and 2 more/.test(sections(st)['Your time off'])], [['2026-09-20', '2026-10-02', '2026-11-03'], true]);
});

it('TP6 the page asks for the four lists it draws, and not for the five it does not', async () => {
    const st = await page({ jobs: [] });
    assert.deepEqual(st.read.map((p) => p.split('?')[0]).sort(), ['dispatch-customers', 'dispatch-jobs', 'dispatch-schedule-blocks', 'dispatch-technicians']);
    assert.ok(st.s.text().includes('Updated 2:14 PM'));
});

it('TP7 Refresh reads the four again and draws them, what is typed kept over what it was typed over; a failure keeps the list and says so', async () => {
    let fail = null;
    const st = await page({ jobs: [job('j1', 'Boiler', TODAY, { techNotes: 'Old' })], answer: (p) => (fail && p === 'dispatch-jobs' ? fail : undefined) });
    unfold(st, 'Boiler'); st.s.type(box(st, 'Boiler', 'Notes from the field'), 'Mine');
    st.jobs[0].techNotes = 'Theirs'; st.jobs.push(job('j2', 'Drain', TODAY));
    mock.timers.setTime(NOW.getTime() + 5 * 60 * 1000);
    st.s.press(st.s.button('Refresh')); await st.s.turns(10);
    assert.deepEqual([st.read.length, has(st, 'Drain'), st.s.text().includes('Updated 2:19 PM'), box(st, 'Boiler', 'Notes from the field').props.value], [8, true, true, 'Mine']);
    await press(st, 'Boiler', 'Save notes');
    assert.equal(st.sent[0][2].fromTechNotes, 'Old', 'REGRESSION: a refresh taken for what the member saw as they typed');
    for (const [answer, words] of [[answered(500, { error: 'Database error' }), 'Not refreshed — jobs: Database error.'], [new TypeError('Failed to fetch'), 'Not refreshed — The server could not be reached.']]) {
        fail = answer;
        st.s.press(st.s.button('Refresh')); await st.s.turns(10);
        assert.deepEqual([alerts(st), has(st, 'Boiler') && has(st, 'Drain'), st.s.button('Refresh').props.disabled], [[words], true, false]);
    }
    fail = null; st.s.press(st.s.button('Refresh')); await st.s.turns(10);
    assert.deepEqual(alerts(st), []);
});

it('TP8 shown again a minute or more after its last read, the page reads by itself; sooner, hidden, or for an office role, never', async () => {
    const show = async (st, after, state = 'visible') => { mock.timers.setTime(NOW.getTime() + after * 1000); document.visibilityState = state; for (const f of document.on.visibilitychange || []) f(); await st.s.turns(10); return st.read.length; };
    const st = await page({ jobs: [] });
    assert.deepEqual([await show(st, 59), await show(st, 60, 'hidden'), await show(st, 60), await show(st, 119), await show(st, 120)], [4, 4, 8, 8, 12]);
    mock.timers.setTime(NOW.getTime());
    const office = await open({ jobs: [] }), first = office.read.length;
    assert.equal(await show(office, 600), first);
});

it('TP9 a refresh is dropped when a press went out meanwhile, or the org changed', async () => {
    const out = later(); let hold = false;
    const st = await page({ jobs: [job('j1', 'Boiler', TODAY)], answer: (p, { method }) => (hold && method === 'GET' && p === 'dispatch-jobs' ? out : undefined) });
    unfold(st, 'Boiler'); hold = true;
    st.s.press(st.s.button('Refresh')); await st.s.turns(4);
    await press(st, 'Boiler', 'Start travel');
    out.done(answered(200, { jobs: [job('j1', 'Boiler', TODAY)] })); await st.s.turns(8);
    assert.ok(btn(st, 'Boiler', 'Arrived on site') || !btn(st, 'Boiler', 'Start travel'), 'REGRESSION: the job as it stood before the press drawn over its answer');
    const gone = later(); let g = false;
    const two = await page({ jobs: [], answer: (p, { method }) => (g && method === 'GET' && p === 'dispatch-jobs' ? (g = false, gone) : undefined) });
    g = true; two.s.press(two.s.button('Refresh')); await two.s.turns(4);
    two.org('org_b'); two.s.settle(); await two.s.turns(12);
    gone.done(answered(200, { jobs: [job('jx', 'Of the org left', TODAY)] })); await two.s.turns(8);
    assert.ok(!has(two, 'Of the org left'));
});

it('TP10 a note typed on while its Save was out is kept, over what was sent; one the server may have taken is kept too', async () => {
    const out = later();
    const st = await page({ jobs: [job('j1', 'Boiler', TODAY)], answer: (p, { method }) => (method === 'PUT' && st0.n++ === 0 ? out : undefined) });
    unfold(st, 'Boiler'); st.s.type(box(st, 'Boiler', 'Notes from the field'), 'One'); await press(st, 'Boiler', 'Save notes', 2);
    st.s.type(box(st, 'Boiler', 'Notes from the field'), 'One two');
    out.done(answered(200, { job: job('j1', 'Boiler', TODAY, { techNotes: 'One' }) })); await st.s.turns(8);
    assert.equal(box(st, 'Boiler', 'Notes from the field').props.value, 'One two');
    await press(st, 'Boiler', 'Save notes');
    assert.deepEqual(st.sent[1][2], { id: 'j1', techNotes: 'One two', fromTechNotes: 'One' });
    const lost = await page({ jobs: [job('j1', 'Boiler', TODAY)], answer: (p, { method }) => (method === 'PUT' ? new TypeError('Failed to fetch') : undefined) });
    unfold(lost, 'Boiler'); lost.s.type(box(lost, 'Boiler', 'Notes from the field'), 'One'); await press(lost, 'Boiler', 'Save notes');
    assert.equal(box(lost, 'Boiler', 'Notes from the field').props.value, 'One');
    assert.ok(lost.s.text().includes('The job may have been updated'));
});
const st0 = { n: 0 };

// The page over the real handler (tests/helpers/dispatchStore.mjs): `net` says of each press, by its count, whether its answer is
// 'lost', it 'never' got there, or what is answered in its place.
const overServer = async (net) => {
    const J = job('j1', 'Boiler', TODAY, { status: 'on_site', techNotes: '' });
    const db = { dispatch_customers: [CUS('c1', 'Acme')], dispatch_technicians: [{ ...ANN, ...A, userId: 'user_me' }], dispatch_jobs: [{ ...J, ...A }] };
    let n = 0;
    const st = await page({ jobs: [J], answer: async (p, { method, body }) => {
        if (method !== 'PUT') return undefined;
        const how = await net(++n, db);
        if (how?.json) return how;
        if (how === 'never') return new TypeError('Failed to fetch');
        const r = await call('dispatch-jobs', { method: 'PUT', qs: { id: 'j1' }, body }, { role: 'Technician', tables: db });
        if (r.status < 400) for (const o of r.ops) if (o.kind === 'update' && o.table === 'dispatch_jobs') db.dispatch_jobs = [{ ...db.dispatch_jobs[0], ...Object.fromEntries(Object.entries(o.given).filter(([, v]) => !v?.queryChunks)) }];
        return how === 'lost' ? new TypeError('Failed to fetch') : answered(r.status, r.body);
    } });
    unfold(st, 'Boiler');
    return Object.assign(st, { note: (text) => st.s.type(box(st, 'Boiler', 'Notes from the field'), text), notes: () => box(st, 'Boiler', 'Notes from the field').props.value,
        stored: () => db.dispatch_jobs[0].techNotes, words: () => st.s.textOf(card(st, 'Boiler')) });
};

it('TP12 a note whose answer was lost can be taken back, by Save notes or by Complete, whether it landed or not', async () => {
    for (const how of ['lost', 'never']) for (const by of ['Save notes', 'Complete job']) {
        const st = await overServer((n) => (n === 1 ? how : null));
        st.note('Wrong job'); await press(st, 'Boiler', 'Save notes', 14);
        st.note('');
        assert.deepEqual([btn(st, 'Boiler', 'Save notes').props.disabled, st.typed.current], [false, true], 'REGRESSION: nothing to save, and "Wrong job" on the job');
        await press(st, 'Boiler', by, 20);
        assert.deepEqual([how, by, st.stored(), st.notes(), st.typed.current], [how, by, '', '', false]);
        assert.ok(st.words().includes('Notes saved.'));
    }
});

it('TP13 a note put back while its Save is out is still to be sent when that lands; refused in words, nothing is left typed', async () => {
    let out = later();
    const st = await overServer((n) => (n === 1 ? out : null));
    st.note('Wrong job'); await press(st, 'Boiler', 'Save notes', 2); st.note(''); out.done(); await st.s.turns(14);
    assert.deepEqual([st.stored(), st.notes(), btn(st, 'Boiler', 'Save notes').props.disabled, st.typed.current], ['Wrong job', '', false, true], 'REGRESSION: the note put back is on the job, and in the box');
    await press(st, 'Boiler', 'Save notes', 14);
    assert.equal(st.stored(), '');
    out = later();
    const no = await overServer(() => out);
    no.note('Wrong job'); await press(no, 'Boiler', 'Save notes', 2); no.note(''); out.done(answered(400, { error: 'Too long.' })); await no.s.turns(10);
    assert.ok(no.words().includes('Too long.'));
    assert.deepEqual([no.notes(), btn(no, 'Boiler', 'Save notes').props.disabled, no.typed.current], ['', true, false]);
    // Refused after one that may have landed: still to be taken back.
    const after = await overServer((n) => (n === 1 ? 'lost' : n === 2 ? answered(400, { error: 'Too long.' }) : null));
    after.note('Wrong job'); await press(after, 'Boiler', 'Save notes', 14); after.note('Wrong job, too'); await press(after, 'Boiler', 'Save notes', 14);
    after.note(''); await press(after, 'Boiler', 'Save notes', 20);
    assert.equal(after.stored(), '', 'REGRESSION: the earlier press forgotten with the refused one');
});

it('TP14 their own earlier press is not another member’s: typed on after answers that were lost, the note is saved; a co-technician’s written between is still said', async () => {
    const st = await overServer((n) => (n <= 2 ? 'lost' : null));
    for (const text of ['Valve stuck', 'Valve stuck, replaced', 'Valve stuck, replaced, tested']) { st.note(text); await press(st, 'Boiler', 'Save notes', 20); }
    assert.equal(st.stored(), 'Valve stuck, replaced, tested', 'REGRESSION: refused as another member’s change — their own');
    assert.ok(st.words().includes('Notes saved.') && !st.words().includes('Another member'));
    const co = await overServer((n, db) => { if (n === 2) db.dispatch_jobs = [{ ...db.dispatch_jobs[0], techNotes: 'Bob: mine' }]; return n === 1 ? 'lost' : null; });
    co.note('Valve stuck'); await press(co, 'Boiler', 'Save notes', 14); co.note('Valve stuck, replaced'); await press(co, 'Boiler', 'Save notes', 20);
    assert.deepEqual([co.stored(), co.notes(), co.sent.length], ['Bob: mine', 'Valve stuck, replaced', 2], 'REGRESSION: a co-technician’s note written over');
    assert.ok(co.words().includes('Another member changed the notes on this job.') && co.words().includes('Now on the job: Bob: mine'));
    // Refused by their own press, the org left meanwhile: the second request is not sent into the other org.
    const gone = await overServer((n) => { if (n === 2) { gone.org('org_b'); gone.s.settle(); } return n === 1 ? 'lost' : null; });
    gone.note('Valve stuck'); await press(gone, 'Boiler', 'Save notes', 14); gone.note('Valve stuck, replaced'); await press(gone, 'Boiler', 'Save notes', 20);
    assert.equal(gone.sent.length, 2);
});

test('TP11 no native time picker is left in src/: a time of day is picked in the house dropdown', () => {
    const SRC = new URL('../src/', import.meta.url), found = [];
    const files = readdirSync(SRC, { recursive: true }).map((f) => String(f).replace(/\\/g, '/')).filter((f) => /\.jsx?$/.test(f));
    assert.ok(files.length > 200);
    for (const f of files) readFileSync(new URL(f, SRC), 'utf8').split(/\r?\n/).forEach((l, i) => { if (/type=\{?["']time["']/.test(l) && !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)) found.push(`${f}:${i + 1}`); });
    assert.deepEqual(found, []);
});
