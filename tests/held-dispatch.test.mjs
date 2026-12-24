// tests/held-dispatch.test.mjs — Dispatch says what a record holds that its lists lack (state §0.443, guide §18b153). A form drew
// such a value as its first option: a technician 'retired' read "Active", a job awaiting a follow-up "Unscheduled", and the page
// around it named a crew, a customer or a unit by a bare id, or not at all. Each is drawn as itself, disabled, and an untouched
// Save sends none of it. Every screen here is mounted and read as drawn.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { blockTypeInWords, blockTypeLabel } from '../src/utils/blockTypes.js';
import { planWeekDrop } from '../src/utils/weekDrop.js';

page(); globalThis.Node ??= class Node {};
globalThis.window.__getClerkToken = async () => 't';
globalThis.getComputedStyle ??= () => ({ paddingBottom: '0' });
const TAB = readFileSync(new URL('../src/Tabs/DispatchTab.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const B = bundleOf(`${TAB.replaceAll("from '../", "from './src/").replaceAll("from './settings", "from './src/Tabs/settings")}
export { TechniciansView, JobsView, ScheduleView, CustomersView, CrewBuilderView, BoardView, UnassignedCard, WeekBoardView, ServiceDueView, TechnicianView, unitLabel, scoreTech, boardJobOf, buildWonBridgeJobs };
export { setRequestOrg } from './src/utils/storage.js';`);
B.setRequestOrg('org_a');
const noop = () => {};
const json = (status, b) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b), clone() { return this; } });

// A view mounted: { screen, sent } — sent: each write's body. The answer holds the row as sent, under each name a view reads.
const shown = (view, props, row = {}) => {
    const sent = [];
    globalThis.fetch = async (url, init = {}) => {
        if (!init.method || init.method === 'GET') return json(200, { locations: [], lineItems: [], invoices: [] });
        const body = JSON.parse(init.body); sent.push(body);
        const stored = { ...row, ...body };
        return json(200, { technician: stored, job: stored, customer: stored });
    };
    return { sent, screen: mount(() => h(B[view], { onSaved: noop, onSaid: noop, showConfirm: noop, confirmDiscard: noop, ...props })) };
};
const pick = async (screen, words) => { screen.press(screen.all((n) => n.type === 'div' && n.props.onClick && screen.textOf(n).includes(words)).at(-1)); await screen.turns(6); };
const save = async (screen) => { screen.press(screen.all((n) => n.type === 'button' && /^Save/.test(screen.textOf(n)))[0]); await screen.turns(12); };
// What a member sees chosen: the option of the select's value, in words, and whether it can be picked anew.
const chosen = (screen, sel) => { const on = screen.all((n) => n.type === 'option', [sel]).filter((o) => String(o.props.value) === String(sel.props.value)); assert.equal(on.length, 1, `${on.length} options stand for ${sel.props.value}`); return [screen.textOf(on[0]), !!on[0].props.disabled]; };
const choices = (screen, sel) => screen.all((n) => n.type === 'option' && !n.props.disabled, [sel]).map((o) => o.props.value);

// ── Technicians ──────────────────────────────────────────────────────────────

const TECH = { id: 't1', firstName: 'Ana', lastName: 'Field', status: 'active', employmentType: 'employee', skills: [], certifications: [], workingHours: {} };
const technician = async (more, props = {}) => {
    const row = { ...TECH, ...more };
    const v = shown('TechniciansView', { techsRaw: [row], users: [{ id: 'usr_1', name: 'Kim Lee' }], vehicles: [{ id: 'v1', name: 'Van 1' }], skills: [], certs: [], licenseLevels: [], ...props }, row);
    await pick(v.screen, 'Ana Field');
    return v;
};

test('HD1 a technician\'s employment, status and vehicle off their lists are drawn as themselves; an untouched Save sends none', async () => {
    const { screen, sent } = await technician({ employmentType: '1099', status: 'retired', assignedVehicleId: 'v_gone' });
    assert.deepEqual(chosen(screen, screen.field('Employment')), ['1099 (not an employment type)', true]);
    assert.deepEqual(chosen(screen, screen.field('Status')), ['Retired (not a technician status)', true]);
    assert.deepEqual(chosen(screen, screen.field('Assigned vehicle')), ['A vehicle (not in your vehicles)', true]);
    assert.deepEqual(choices(screen, screen.field('Status')), ['active', 'inactive', 'on_leave']);
    await save(screen);
    assert.deepEqual(sent, [{ id: 't1' }], 'untouched: nothing of the three');
    screen.type(screen.field('Status'), 'on_leave');
    assert.deepEqual(chosen(screen, screen.field('Status')), ['On leave', false]);
    await save(screen);
    assert.deepEqual(sent.at(-1), { id: 't1', status: 'on_leave' });
    const plain = await technician({ assignedVehicleId: 'v1' });
    assert.deepEqual(['Employment', 'Status', 'Assigned vehicle'].map((f) => chosen(plain.screen, plain.screen.field(f))), [['Employee', false], ['Active', false], ['Van 1', false]]);
});

test('HD2 a technician linked to a member this page has not loaded is not "No login"', async () => {
    const { screen, sent } = await technician({ userId: 'user_clerk', memberId: 'usr_new' });
    assert.deepEqual(chosen(screen, screen.field('Linked app user')), ['A member (not in your member list)', true]);
    assert.match(screen.text(), /Signs in to the app as a member who is not in the member list this page loaded\./);
    assert.ok(!screen.text().includes('Schedulable without an app login'), 'REGRESSION: the words say they have no login');
    await save(screen);
    assert.deepEqual(sent, [{ id: 't1' }]);
    const known = await technician({ userId: 'user_clerk', memberId: 'usr_1' });
    assert.deepEqual(chosen(known.screen, known.screen.field('Linked app user')), ['Kim Lee', false]);
    const stray = await technician({ userId: 'user_clerk', memberId: null });
    assert.deepEqual(chosen(stray.screen, stray.screen.field('Linked app user')), ['Unknown login — no member of this organization has it', true]);
});

// ── Jobs ─────────────────────────────────────────────────────────────────────

const JOB = { id: 'j1', title: 'Tune-up', status: 'unscheduled', priority: 'normal', timeSlot: 'anytime', needSkills: [], durationMinutes: 120, crewSize: 1 };
const jobs = (rows) => shown('JobsView', { jobsRaw: rows, customers: [], techs: [], skills: [], licenseLevels: [], categories: [], jobTypes: [], kept: new Map() }, rows[0]);

test('HD3 a job\'s status, priority and time window off their lists are drawn as themselves; an untouched Save sends none', async () => {
    const { screen, sent } = jobs([{ ...JOB, status: 'requires_follow_up', priority: 'asap', timeSlot: 'dawn' }]);
    await pick(screen, 'Tune-up');
    assert.deepEqual(chosen(screen, screen.field('Status')), ['Requires follow up (not one to pick here)', true]);
    assert.ok(!choices(screen, screen.field('Status')).includes('requires_follow_up'), 'never one to pick');
    assert.deepEqual(chosen(screen, screen.field('Priority')), ['Asap (not a job priority)', true]);
    assert.deepEqual(chosen(screen, screen.field('Time window')), ['dawn (not a time window)', true]);
    await save(screen);
    assert.deepEqual(sent, [], 'nothing changed: nothing sent');
    const odd = jobs([{ ...JOB, status: 'on_hold', priority: 'urgent' }]);
    await pick(odd.screen, 'Tune-up');
    assert.deepEqual(chosen(odd.screen, odd.screen.field('Status')), ['On hold (not a job status)', true]);
    assert.deepEqual(chosen(odd.screen, odd.screen.field('Priority')), ['Emergency', false], 'an old word the app translates is no held value');
    assert.deepEqual(chosen(odd.screen, odd.screen.field('Time window')), ['Any time that day', false]);
});

test('HD4 the Jobs list\'s status filter finds a job in any status one holds', () => {
    const { screen } = jobs([{ ...JOB, status: 'requires_follow_up' }, { ...JOB, id: 'j2', title: 'Fresh one' }]);
    const filter = () => screen.all((n) => n.type === 'select' && screen.textOf(n).includes('All statuses'))[0];
    assert.deepEqual(choices(screen, filter()), ['all', 'unscheduled', 'scheduled', 'en_route', 'on_site', 'paused', 'completed', 'cancelled', 'requires_follow_up']);
    screen.type(filter(), 'requires_follow_up');
    const listed = screen.all((n) => n.type === 'div' && n.props.onClick).map(screen.textOf).join(' ');
    assert.ok(listed.includes('Tune-up') && !listed.includes('Fresh one'), listed);
    const none = jobs([JOB]);
    assert.ok(!choices(none.screen, none.screen.all((n) => n.type === 'select' && none.screen.textOf(n).includes('All statuses'))[0]).includes('requires_follow_up'), 'offered only where a job has it');
});

// ── Customers ────────────────────────────────────────────────────────────────

const PLANS = [{ id: 'p1', name: 'Gold PM', active: true, cadence: 'annual' }, { id: 'p2', name: 'Old PM', active: false, cadence: 'annual' }, { id: 'p3', name: 'Other old', active: false, cadence: 'annual' }];
const TECHS = [{ id: 't1', name: 'Ana Field', status: 'active' }, { id: 't2', name: 'Bob Smith', status: 'on_leave' }, { id: 't3', name: 'Cy Gone', status: 'inactive' }];
const TYPES = [{ id: 'commercial', label: 'Commercial' }, { id: 'farm', label: 'Farm', unlisted: true }];
const customer = async (more, props = {}) => {
    const row = { id: 'c1', name: 'Acme', customerType: 'commercial', ...more };
    const v = shown('CustomersView', { customers: [row], accounts: [], techs: TECHS, jobs: [], plans: PLANS, planVisits: [], propertyTypes: TYPES, onScheduleJob: noop, onGoToDue: noop, ...props }, row);
    await v.screen.turns(6);
    return { ...v, edit: () => v.screen.press(v.screen.button('Edit details')) };
};

test('HD5 a customer\'s inactive plan and a preferred technician who is not active are drawn, never to pick anew', async () => {
    const { screen, sent, edit } = await customer({ servicePlanId: 'p2', preferredTechId: 't2' });
    edit();
    const plan = screen.field('Service plan'), tech = screen.field('Preferred technician');
    assert.deepEqual([chosen(screen, plan), chosen(screen, tech)], [['Old PM (inactive)', true], ['Bob Smith (On leave)', true]]);
    assert.deepEqual([choices(screen, plan), choices(screen, tech)], [['', 'p1'], ['', 't1']]);
    await save(screen);
    assert.ok(sent.every((b) => !('servicePlanId' in b) && !('preferredTechId' in b)), JSON.stringify(sent));
    const live = await customer({ servicePlanId: 'p1', preferredTechId: 't1' }); live.edit();
    assert.deepEqual([chosen(live.screen, live.screen.field('Service plan')), chosen(live.screen, live.screen.field('Preferred technician'))], [['Gold PM', false], ['Ana Field', false]]);
});

test('HD6 a customer\'s plan, technician and type their lists lack are said in one family of words, never "Deleted" or an id', async () => {
    const { screen, edit } = await customer({ servicePlanId: 'p_gone', preferredTechId: 't_gone', customerType: 'farm' });
    // The rail, the row and the contract card: a customer on a plan is never "No plan".
    const rail = screen.text();
    assert.ok(rail.includes('A plan (not in your service plans)') && rail.includes('Farm (not in your property types)'), rail);
    assert.ok(!rail.includes('No service contract'), 'REGRESSION: a customer on a plan read as having none');
    edit();
    assert.deepEqual(chosen(screen, screen.field('Service plan')), ['A plan (not in your service plans)', true]);
    assert.deepEqual(chosen(screen, screen.field('Preferred technician')), ['A technician (not in your technicians)', true]);
    assert.deepEqual(chosen(screen, screen.field('Customer type')), ['Farm (not in your property types)', true]);
    assert.ok(!/_gone|Deleted|Unlisted|Unknown/.test(screen.text()), screen.text());
    const bare = await customer({});
    assert.ok(bare.screen.text().includes('No service contract') && !bare.screen.text().includes('not in your'));
});

test('HD7 the customer rail\'s row for a plan the list lacks finds its customers; "No plan" does not', async () => {
    const rows = [{ id: 'c1', name: 'Acme', customerType: 'commercial', servicePlanId: 'p_gone' }, { id: 'c2', name: 'Bolt', customerType: 'commercial' }];
    const v = await customer({}, { customers: rows });
    const names = () => { const t = v.screen.text(); return t.match(/(\d) of 2 · sorted by renewal/)?.[1]; };
    const row = (words) => v.screen.all((n) => n.props.onClick && v.screen.textOf(n).startsWith(words)).at(-1);
    v.screen.press(row('A plan (not in your service plans)'));
    assert.equal(names(), '1');
    v.screen.press(row('A plan (not in your service plans)'));
    v.screen.press(row('No plan'));
    assert.equal(names(), '1');
});

test('HD8 a customer\'s work names who is on it: the crew\'s lead, one the list lacks in words, nobody as Unassigned', async () => {
    const at = (id, title, crew) => B.boardJobOf({ ...JOB, id, title, customerId: 'c1', scheduledDate: '2099-01-02', scheduledStart: '09:00', status: 'scheduled', assignedTechId: crew[0] || null, coTechIds: crew.slice(1) }, []);
    const { screen } = await customer({}, { jobs: [at('j1', 'First', ['t1', 't2']), at('j2', 'Second', ['t_gone']), at('j3', 'Third', [])] });
    const text = screen.text();
    assert.deepEqual(text.match(/Jan 2 · .*?(?= Second| Third| Recent)/g), ['Jan 2 · Ana Field', 'Jan 2 · A technician (not in your technicians)', 'Jan 2 · Unassigned'], text);
});

// ── The crew builder and the boards ──────────────────────────────────────────

const SKILLS = [{ id: 'sk_gas', name: 'Gas line', color: '#333' }];
const crewTech = (id, name, more = {}) => ({ id, name, status: 'active', dispatchSkills: [], dispatchCerts: [], workingHours: {}, hoursCap: 40, avatarInitials: 'XX', ...more });
const builder = (raw, props = {}) => {
    const job = B.boardJobOf({ ...JOB, ...raw }, [{ id: 'c1', name: 'Acme', preferredTechId: props.preferred || null }]);
    return shown('CrewBuilderView', { jobs: [job], techs: [], allTechs: [], skills: SKILLS, equipUnits: [], vehicles: [], blocks: [], blockTypes: [], licenses: [], selectedJobId: 'j1',
        kept: new Map(), onSelectJob: noop, onBack: noop, onScheduled: noop, onHeld: noop, onAdopt: noop, onCreateBridgeJob: noop, onOpenJob: noop, ...props }, { ...JOB, ...raw });
};

test('HD9 a held crew the filter hides is named by name, in the builder and in what a hold hands the Audit log; one gone is said', async () => {
    const ann = crewTech('t1', 'Ann Lee', { workingHours: { fri: { start: '08:00', end: '17:00' } } }), bob = crewTech('t2', 'Bob Ray');
    const held = [], placed = [];
    const { screen } = builder({ customerId: 'c1', assignedTechId: 't2', coTechIds: ['t_gone'], crewSize: 3, scheduledDate: '2099-01-02', scheduledStart: '09:00' }, { techs: [ann], allTechs: [ann, bob], onHeld: (o) => held.push(o), onScheduled: (o) => placed.push(o) });
    await screen.turns(4);
    assert.ok(screen.text().includes('Bob Ray') && screen.text().includes('A technician (not in your technicians)') && !/\bt2\b|t_gone/.test(screen.text()), screen.text());
    // The names a write hands up: the crew as it was, the hidden one too.
    const crew = ['Bob Ray', 'A technician (not in your technicians)', 'Ann Lee'];
    screen.press(screen.button('Override'));
    screen.press(screen.button('Override and assign'));
    screen.press(screen.button('Wait for group schedule'));
    await screen.turns(12);
    assert.deepEqual(held.map((o) => o.crewNames), [crew], screen.text());
    // Moved in §0.444: a crew holding a technician who is gone is not scheduled — Schedule now passed them over; said, nothing sent.
    screen.press(screen.button('Schedule now'));
    await screen.turns(12);
    assert.deepEqual(placed, []);
    assert.ok(screen.text().includes('A technician (not in your technicians) is on this job’s crew. Take the crew off and choose again.'), screen.text());
    // One the filter hides is judged as anyone else, and named in what the placing hands up.
    const rostered = { workingHours: { fri: { start: '08:00', end: '17:00' } } }, hidden = crewTech('t2', 'Bob Ray', rostered);
    const two = builder({ customerId: 'c1', assignedTechId: 't2', coTechIds: ['t1'], crewSize: 2, scheduledDate: '2099-01-02', scheduledStart: '09:00' }, { techs: [ann], allTechs: [ann, hidden], onScheduled: (o) => placed.push(o) });
    await two.screen.turns(4);
    two.screen.press(two.screen.button('Schedule now'));
    await two.screen.turns(12);
    assert.deepEqual(placed.map((o) => o.crewNames), [['Bob Ray', 'Ann Lee']], two.screen.text());
});

test('HD10 a skill a job needs that the org\'s list lacks is drawn on the queue, the builder and the board — it blocks everyone', () => {
    const words = 'hvac_install (not in your skills)';
    const { screen } = builder({ customerId: 'c1', needSkills: ['sk_gas', 'hvac_install'] });
    assert.equal(screen.text().split(words).length - 1, 2, 'the queue card and the builder\'s Required');
    const card = shown('UnassignedCard', { job: { id: 'j1', customer: 'Acme', priority: 'normal', window: 'TBD', needSkills: ['hvac_install'], crewSize: 1, durationHrs: 1 }, skills: SKILLS, onClick: noop });
    assert.ok(card.screen.text().includes(words), card.screen.text());
    const board = shown('BoardView', { jobs: [], techs: [crewTech('t1', 'Ann Lee', { dispatchSkills: ['sk_gas', 'hvac_install'] })], skills: SKILLS, blocks: [], blockTypes: [], dateStr: '2026-12-23', onJobClick: noop });
    assert.ok(board.screen.text().includes(`Gas line · ${words}`), board.screen.text());
    // One the list holds with no name is not one it lacks.
    const bare = shown('UnassignedCard', { job: { id: 'j1', customer: 'Acme', priority: 'normal', window: 'TBD', needSkills: ['sk_1'], crewSize: 1, durationHrs: 1 }, skills: [{ id: 'sk_1', name: '' }], onClick: noop }).screen.text();
    assert.ok(bare.includes('A skill with no name') && !bare.includes('not in your'), bare);
});

test('HD10b an id the org\'s Settings made is no word: a removed skill, certification, job category or job type is a plain noun, wherever it shows', async () => {
    const { screen } = builder({ customerId: 'c1', needSkills: ['sk_1734'] });
    assert.ok(screen.text().includes('A skill (not in your skills)'), screen.text());
    const tech = (await technician({ skills: ['sk_1734'], certifications: ['cert_9', { id: 'cert_8' }, { id: 'cert_7', name: 'OSHA' }] })).screen;
    const chips = tech.all((n) => n.props.role === 'checkbox' && tech.textOf(n).includes('not in your')).map((n) => tech.textOf(n).replace(/\s+/g, ' ').trim());
    assert.deepEqual(chips, ['✓ A skill (not in your skills)', '✓ A certification (not in your certifications)', '✓ A certification (not in your certifications)', '✓ OSHA (not in your certifications)']);
    const row = { id: 'j1', title: 'Tune-up', status: 'unscheduled', priority: 'normal', trade: 'cat_9', jobType: 'jt_9', needSkills: ['sk_1734'], durationMinutes: 60, crewSize: 1 };
    const job = shown('JobsView', { jobsRaw: [row], customers: [], techs: [], skills: SKILLS, licenseLevels: [], categories: [], jobTypes: [] }, row).screen;
    await pick(job, 'Tune-up');
    assert.deepEqual(chosen(job, job.field('Job category')), ['A job category (not in your job categories)', true]);
    assert.deepEqual(chosen(job, job.field('Job type')), ['A job type (not in your job types)', true]);
    for (const s of [screen, tech, job]) assert.ok(!/sk_1734|cert_[789]|cat_9|jt_9/.test(s.text()), s.text());
});

test('HD10c a won deal\'s row takes its job template\'s priority as New Job does: an old word translated, one that is none of ours normal', () => {
    const priorities = (priority) => B.buildWonBridgeJobs({ opportunities: [{ id: 'o1', stage: 'Closed Won', account: 'Acme', accountId: 'a1' }], jobs: [], customers: [], accounts: [{ id: 'a1', name: 'Acme', customerTypes: ['Farm'] }],
        templates: [{ id: 't1', name: 'Tune', ctypes: ['Farm'], propertyTypes: [], priority }] })[0];
    assert.equal(priorities('high').templateId, 't1', 'the template stands for the deal');
    assert.deepEqual(['high', 'urgent', 'whenever', ''].map((p) => priorities(p).priority), ['high', 'emergency', 'normal', 'normal']);
});

test('HD11 a preferred technician, a vehicle and a reserved unit no list holds are said, never by id', async () => {
    const { screen } = builder({ customerId: 'c1', equipmentIds: ['Ladder'], assignedEquipmentIds: ['e_gone'] }, { preferred: 't_gone', techs: [crewTech('t1', 'Ann Lee', { vehicle: 'v_gone' })], allTechs: [crewTech('t1', 'Ann Lee', { vehicle: 'v_gone' })] });
    const text = screen.text();
    assert.ok(text.includes('reserved: A unit (not in your equipment)'), text);
    assert.ok(text.includes('A vehicle (not in your vehicles)') && text.includes('A technician (not in your technicians)'), text);
    assert.ok(!/_gone|Unknown/.test(text), text);
    assert.deepEqual([B.unitLabel('e1', [{ id: 'e1', name: 'Lift', assetTag: 'A7' }]), B.unitLabel('e_gone', [])], ['Lift (A7)', 'A unit (not in your equipment)']);
    const row = { id: 'j1', title: 'Tune-up', status: 'scheduled', priority: 'normal', needSkills: [], durationMinutes: 60, crewSize: 1, assignedEquipmentIds: ['e_gone', 'e1'] };
    const job = shown('JobsView', { jobsRaw: [row], customers: [], techs: [], skills: SKILLS, licenseLevels: [], categories: [], jobTypes: [], equipment: [{ id: 'e1', name: 'Lift', assetTag: 'A7' }] }, row).screen;
    await pick(job, 'Tune-up');
    assert.ok(job.text().includes('A unit (not in your equipment), Lift (A7)') && !job.text().includes('e_gone'), job.text());
});

// ── Time off ─────────────────────────────────────────────────────────────────

const BLOCK = { id: 'b1', techId: 't1', blockType: 'bt_gone', startDate: '2026-12-23', endDate: '2026-12-23', allDay: true };
const PTO = [{ id: 'bt_pto', name: 'PTO', color: '#333' }];
const OFF = 'Time off (not in your time-off types)';

test('HD12 one label for a block\'s reason: a type by name, none as Time off, one the list lost said so', () => {
    assert.deepEqual([blockTypeLabel(PTO, 'bt_pto'), blockTypeLabel(PTO, ''), blockTypeLabel(PTO, null), blockTypeLabel([{ id: 'x' }], 'x'), blockTypeLabel(PTO, 'bt_gone'), blockTypeLabel(null, 'bt_gone')],
        ['PTO', 'Time off', 'Time off', 'Time off', OFF, OFF]);
    assert.deepEqual([blockTypeInWords(PTO, 'bt_pto'), blockTypeInWords(PTO, ''), blockTypeInWords(PTO, 'bt_gone')], ['PTO', 'time off', 'a type not in your time-off types']);
});

test('HD13 every screen that names a block says the same of a type the list lost', () => {
    const anchor = new Date(2026, 11, 23, 12), said = {};
    const schedule = shown('ScheduleView', { techsRaw: [TECH], jobs: [], blocks: [BLOCK], blockTypes: PTO, anchor, onPrev: noop, onNext: noop, onToday: noop, onSaveBlock: noop, onDeleteBlock: noop, onSaveHours: noop }).screen;
    said.schedules = schedule.text();
    schedule.press(schedule.all((n) => n.props.onClick && schedule.textOf(n).includes(OFF)).at(-1));
    assert.deepEqual(chosen(schedule, schedule.field('Reason')), [OFF, true], 'its edit form');
    assert.deepEqual(choices(schedule, schedule.field('Reason')), ['bt_pto']);
    said.board = shown('BoardView', { jobs: [], techs: [crewTech('t1', 'Ann Lee')], skills: [], blocks: [BLOCK], blockTypes: PTO, dateStr: '2026-12-23', onJobClick: noop }).screen.text();
    said.week = shown('WeekBoardView', { jobs: [], techs: [crewTech('t1', 'Ann Lee')], skills: [], blocks: [BLOCK], blockTypes: PTO, anchor, onJobClick: noop, onMove: noop, onDismiss: noop }).screen.text();
    said.technician = shown('TechnicianView', { jobs: [], customers: [], blocks: [{ ...BLOCK, startDate: '2099-01-01', endDate: '2099-01-02' }], blockTypes: PTO, myTech: TECH, onUpdate: noop }).screen.text();
    for (const [where, text] of Object.entries(said)) assert.ok(text.includes(OFF) && !text.includes('bt_gone') && !text.includes('Unlisted'), `${where}: ${text}`);
    assert.deepEqual(B.scoreTech(crewTech('t1', 'Ann Lee', { workingHours: { wed: { start: '08:00', end: '17:00' } } }), { id: 'j1', needSkills: [] }, [], [], { blocks: [BLOCK], blockTypes: PTO, dateStr: '2026-12-23' })
        .blockers.filter((b) => b.startsWith('Off')), [`Off · ${OFF}`], 'the scorer');
});

test('HD14 a refusal over time off names it in the sentence: a drop on the week board, Schedule now in the builder', async () => {
    const job = { id: 'j1', assignedTechIds: ['t1'], start: 9, durationHrs: 1, scheduledDate: '2026-12-22', status: 'scheduled', _raw: {} };
    const drop = (blockType) => planWeekDrop({ job, fromTechId: 't1', toTechId: 't1', toDate: '2026-12-23', blockTypes: PTO,
        lookup: () => ({ tech: { id: 't1', name: 'Ann Lee' }, shift: { start: '08:00', end: '17:00' }, dayBlocks: [{ blockType, allDay: true }], rivals: [] }) }).reason;
    assert.deepEqual([drop('bt_pto'), drop('bt_gone')], ['Ann Lee is out (PTO) on 2026-12-23.', 'Ann Lee is out (a type not in your time-off types) on 2026-12-23.']);
    const ann = crewTech('t1', 'Ann Lee', { workingHours: { fri: { start: '08:00', end: '17:00' } } });
    const { screen, sent } = builder({ customerId: 'c1', assignedTechId: 't1', scheduledDate: '2099-01-02', scheduledStart: '09:00' }, { techs: [ann], allTechs: [ann], blockTypes: PTO,
        blocks: [{ ...BLOCK, startDate: '2099-01-02', endDate: '2099-01-02', allDay: false, startTime: '08:00', endTime: '12:00' }] });
    screen.press(screen.button('Schedule now'));
    await screen.turns(6);
    assert.ok(screen.text().includes('Ann Lee is out (a type not in your time-off types) 08:00–12:00 that day.'), screen.text());
    assert.deepEqual(sent, []);
});

// ── Service due ──────────────────────────────────────────────────────────────

test('HD15 a skipped visit whose customer and plan are gone says both', () => {
    const { screen } = shown('ServiceDueView', { rows: [], renewals: [], today: '2026-12-23', onStart: noop, onOpenJob: noop, onOpenCustomer: noop, onSkip: noop, onDefer: noop, onUndo: noop, onRenew: noop, onCloseActionError: noop,
        exceptions: [{ visit: { id: 'v1', customerId: 'c_gone', planId: 'p_gone', dueDate: '2026-12-01', action: 'skipped' }, customer: null, plan: null }] });
    screen.press(screen.all((n) => n.type === 'button' && /skipped or deferred/.test(screen.textOf(n)))[0]);
    assert.ok(screen.text().includes('A customer (not in your customers) · A plan (not in your service plans)') && !screen.text().includes('_gone'), screen.text());
});
