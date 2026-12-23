// tests/panel-drafts.test.mjs — a settings panel's draft, from the edit to the save's answer (state §0.411, guide §18b225).
//
// Every panel that hands the leave guard a save is mounted here and pressed: held while its save is out, so nothing typed
// then is lost at the landing; a refusal in the server's words, the draft kept; Cancel back to the saved values with their
// tokens; words typed and not added told to the leave guards. An Add in a panel is a draft — only the panel's Save sends it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { REV_KEYS } from '../src/utils/settingsRevs.js';
import { bundleOf, mount, page } from './helpers/mounted.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DIR = 'src/Tabs/settings/';
const code = (f) => readFileSync(ROOT + f, 'utf8').replace(/\r\n/g, '\n');

// ── What a test presses ──────────────────────────────────────────────────────────────────────────────────────────────
const box = (s, placeholder) => s.one((n) => ['input', 'textarea'].includes(n.type) && n.props.placeholder === placeholder, placeholder);
const nth = (s, type, i = 0, kind) => s.all((n) => n.type === type && (!kind || n.props.type === kind)).at(i);
const holding = (s, value) => s.one((n) => n.type === 'input' && n.props.value === value, `an input holding ${value}`);
const press = (s, words, i = 0) => { const b = s.all((n) => n.type === 'button' && s.textOf(n) === words)[i]; assert.ok(b, `a button ${words}`); s.press(b); };
// A menu's item, a button or a pressed row: the innermost thing that says it.
const item = (s, words) => s.press(s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n).includes(words)).at(-1));
const tick = (s, i = 0) => { const n = nth(s, 'input', i, 'checkbox'); n.props.onChange({ target: { checked: !n.props.checked } }); s.settle(); };
// One entry added by the panel's own form; `n` tells a second from the first.
const adds = (form, words, placeholder, add = 'Add') => (s, n = '') => { if (form) press(s, form); s.type(s.all((x) => x.props.placeholder === placeholder)[0], words + n); press(s, add); };

// Each panel that hands the leave guard a save: one change made in it, and what it needs stored.
const TIER = [{ tier: 'Gold', hex: '#7a6a48', range: '$1M+', sla: '2h', owner: 'East', count: 0 }];
const PANELS = {
    'company/CompanyProfileDetail': { edit: (s, n = '') => s.type(box(s, 'Your company name'), 'Acme' + n) },
    'company/FiscalYearDetail': { edit: (s, n) => s.type(nth(s, 'select', 1), n ? 'quarters' : 'months') },
    'data/FeaturesDetail': { edit: (s, n) => s.type(s.one((x) => x.type === 'select' && s.textOf(x).includes('All roles')), n ? 'Admin + Manager only' : 'Admin only'), cancel: false, stored: { anthropicApiKeySet: true, anthropicApiKeyLast4: '1234' } },
    'dispatch/DispatchBlockTypesDetail': { edit: adds('', 'Leave', 'e.g. Parental leave') },
    'dispatch/DispatchCrewsDetail': { edit: adds('+ New crew', 'North', 'Crew name') },
    'dispatch/DispatchCustomerNotificationsDetail': { edit: (s, n) => press(s, n ? 'On' : 'Off') },
    'dispatch/DispatchJobTemplatesDetail': { edit: (s) => press(s, '+ New template') },
    'dispatch/DispatchJobTypesDetail': { edit: adds('', 'Cooling', 'e.g. Refrigeration') },
    'dispatch/DispatchPropertyTypesDetail': { edit: adds('', 'Farm', 'e.g. Retail', '+ Add type') },
    'dispatch/DispatchSkillsDetail': { edit: (s, n = '') => { press(s, '+ Add level'); s.type(nth(s, 'input', -1), 'Foreman' + n); } },
    'quoting/ApprovalTiersDetail': { edit: (s) => press(s, '+ Add tier') },
    'quoting/ProductTypesDetail': { edit: adds('', 'Permit', 'e.g. Equipment, Permit, Consumables') },
    'quoting/QuoteTemplatesDetail': { edit: (s, n = '') => s.type(box(s, 'None'), '7' + (n && '5')) },
    'salesProcess/AccountSegmentsDetail': { edit: adds('+ New tier', 'Silver', 'e.g. Enterprise'), stored: { accountSegmentTiers: TIER } },
    'salesProcess/BuyerPersonasDetail': { edit: (s) => { press(s, '⋯'); item(s, 'Duplicate'); } },
    'salesProcess/CustomFieldsDetail': { edit: adds('+ New field', 'Colour', 'e.g. Partner tier') },
    'salesProcess/CustomerTypesDetail': { edit: adds('+ New tier', 'Silver', 'e.g. Enterprise'), stored: { customerTypeTiers: TIER } },
    'salesProcess/EmailTemplatesDetail': { edit: (s) => press(s, '+ New template') },
    'salesProcess/FlatListDetail': { name: 'ReasonsWonDetail', edit: adds('', 'Price', 'e.g. Best price, Strong support…', '+ Add') },
    'salesProcess/FunnelStagesDetail': { edit: (s, n = '') => { press(s, '+ Add stage'); s.type(s.all((x) => x.type === 'input' && !x.props.value && x.props.type !== 'number')[0], 'Pilot' + n); } },
    'salesProcess/IndustriesDetail': { edit: adds('+ New industry', 'Farming', 'Industry name…') },
    'salesProcess/KPIThresholdsDetail': { edit: adds('+ New KPI', 'Calls a day', 'e.g. Emails per deal') },
    'salesProcess/LeadConversionDetail': { edit: adds('', 'Conference', 'Add a source (e.g. Conference)…', '+ Add source'), save: 'Save benchmarks' },
    'salesProcess/LeadRoutingDetail': { edit: (s, n) => item(s, n ? 'Whoever creates it' : 'Unassigned') },
    'salesProcess/LeadScoringDetail': { edit: (s) => tick(s) },
    'salesProcess/LeadVisibilityDetail': { edit: (s) => tick(s, 1) },
    'salesProcess/PainPointsDetail': { edit: (s) => press(s, '×') },
};
const nameOf = (file) => PANELS[file]?.name || file.split('/')[1];
// The panels with a Save of their own beside each form: no draft of a list, so nothing for the guard but what is typed.
const OTHERS = ['salesProcess/PipelinesDetail', 'company/CompanyCalendarDetail', 'dispatch/DispatchServicePlansDetail', 'dispatch/DispatchVehiclesDetail', 'data/BackupDetail', 'people/TeamsDetail', 'people/TerritoriesDetail'];

// Every token the server keeps, at one value; and the values a save named.
const tokens = (v) => Object.fromEntries([...REV_KEYS].map((k) => [k, v]));
const tokenOf = (put) => [...new Set(Object.values(put.body.ifRevs))].join();

let built = null;
const app = () => (built ??= bundleOf([...Object.keys(PANELS), ...OTHERS].map((f) => `export { ${nameOf(f)} } from './${DIR}${f}.jsx';`).join('\n')
    + `export { AppProvider } from './src/AppContext.jsx';
    export { PanelStaleContext } from './${DIR}shared/usePanelRevs.js';
    export { settingsSaid, keptAfterCancel, maybeSettingsError } from './${DIR}shared/saveSettings.js';
    export { setRequestOrg } from './src/utils/storage.js';
    export { useState } from 'react';`));

const answer = (status, body) => ({ ok: status < 300, status, headers: { get: () => null }, json: async () => body, text: async () => JSON.stringify(body), clone() { return this; } });
// One panel over the org's settings. Every settings PUT waits in `st.puts` for the test's answer; `st.latest` is what a
// GET of the settings answers. `st.dirty` is the app's unsaved flag, `st.typed.current` the typed one.
const open = (file, { stored = {}, takes = false, get = null } = {}) => {
    page();
    globalThis.Node ??= class Node {};
    globalThis.window.__getClerkToken = async () => 't';
    const B = app();
    B.setRequestOrg('org_a');
    const p = PANELS[file] || {};
    const st = { puts: [], dirty: false, typed: { current: false }, saveRef: { current: null }, took: [], sets: null, breaks: false, here: true, thrown: [], confirms: [] };
    globalThis.fetch = (url, { method = 'GET', body } = {}) => {
        if (method === 'PUT' && String(url).endsWith('/settings')) return new Promise((give) => st.puts.push({ body: JSON.parse(body), give: (status, b) => give(answer(status, b)) }));
        if (method === 'POST' && st.post) return new Promise((give) => { st.post = (status, b) => give(answer(status, b)); });
        return Promise.resolve(answer(200, get?.(String(url)) ?? {}));
    };
    const noop = () => {};
    const App = () => {
        const [settings, setSettings] = B.useState(() => ({ users: [], teams: [], territories: [], revs: tokens('r0'), ...p.stored, ...stored }));
        st.settings = settings; st.sets = setSettings;
        // A landing the page breaks on: what an error the runtime raised after the answer looks like.
        const set = (f) => { if (st.breaks) throw new TypeError("Cannot read properties of undefined (reading 'map')"); setSettings(f); };
        const ctx = { settings, setSettings: set, activeOrgId: 'org_a', userRole: 'Admin', opportunities: [], setOpportunities: noop, loadOpportunities: noop, leads: st.leads || [], accounts: [], contacts: [],
            calendarEvents: [], settingsTypedRef: st.typed, showConfirm: (words, run, danger, labels) => st.confirms.push({ words, run, labels }) };
        return createElement(B.AppProvider, { value: ctx }, createElement(B.PanelStaleContext.Provider, { value: { took: async (e, words) => { st.took.push(words); return takes; }, landed: noop } },
            st.here && createElement(B[nameOf(file)], { settings, setSettings: set, onBack: noop, setSettingsDirty: (v) => { st.dirty = v; }, settingsSaveRef: st.saveRef })));
    };
    const s = st.s = mount(() => createElement(App), { nodeOf: () => ({ offsetWidth: 200, offsetHeight: 200, contains: () => true, focus() {}, getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }) }) });
    st.save = p.save || 'Save changes';
    st.press = async (words) => { const b = s.button(words); assert.ok(!b.props.disabled, `${words} is offered`); const out = b.props.onClick({ preventDefault() {}, stopPropagation() {} }); if (out?.then) out.then(null, (e) => st.thrown.push(e)); await s.turns(6); };
    st.answer = async (status, b, i = -1) => { st.puts.at(i).give(status, b); await s.turns(12); };
    st.edit = (n) => p.edit(s, n);
    return st;
};
const landed = (st, rev = 'r1') => st.answer(200, { success: true, revs: tokens(rev) });
// The controls a hand can reach: under no box held inert.
const CONTROL = (n) => ['input', 'select', 'textarea', 'button', 'a'].includes(n.type) || ['onClick', 'onMouseDown', 'onDrop', 'onChange', 'onKeyDown'].some((k) => typeof n.props[k] === 'function');
const reached = (s) => {
    const held = new Set(s.all((n) => n.props.inert !== undefined).flatMap((n) => { assert.equal(n.props.inert, '', 'React 18 writes inert from a string alone'); return s.all(() => true, [n]); }));
    return s.all((n) => CONTROL(n) && !held.has(n));
};
const settingsPanels = () => ['company', 'data', 'dispatch', 'people', 'quoting', 'salesProcess', 'integrations', 'audit'].flatMap((d) => { try { return readdirSync(ROOT + DIR + d).filter((f) => f.endsWith('.jsx')).map((f) => `${d}/${f.slice(0, -4)}`); } catch { return []; } });

// ── Every panel ──────────────────────────────────────────────────────────────────────────────────────────────────────

test('PD1 every settings panel that hands over a save is in the table below — the member page alone has a rule of its own', () => {
    const registering = settingsPanels().filter((f) => /useRegisterSave\(settingsSaveRef/.test(code(`${DIR}${f}.jsx`)));
    assert.deepEqual(registering.sort(), [...Object.keys(PANELS), 'people/UsersDetail'].sort(), 'a new panel gets its line here (tests/member-page.test.mjs mounts the member page)');
});

test('PD2 while a panel\'s save is out nothing in it can be pressed or typed but the way back; refused, the draft stays with the server\'s words; Cancel drops both', async () => {
    for (const file of Object.keys(PANELS)) {
        const st = open(file), { s } = st;
        await s.turns(6);
        const start = reached(s).length;
        assert.ok(start > 2, `${file}: live as it opens`);
        st.edit(); await s.turns(2);
        assert.deepEqual([st.dirty, st.puts.length], [true, 0], `${file}: a change is unsaved, and sent by no press of its own`);
        const edited = reached(s).length;
        await st.press(st.save);
        assert.equal(st.puts.length, 1, `${file}: sent`);
        assert.equal(reached(s).length, 2, `REGRESSION: ${file}: a control is live while its save is out — what it changes goes, unsaid, when the save lands: ${reached(s).map((n) => s.textOf(n) || n.props.placeholder || n.type).join(' | ')}`);
        const boxes = () => s.all((n) => n.props['aria-busy']);
        assert.ok(boxes().length && boxes().every((n) => n.props.inert === ''), `${file}: what is held says it is busy`);
        await st.answer(400, { error: 'That name is too long.' });
        assert.equal(boxes().length, 0);
        assert.equal(reached(s).length, edited, `${file}: live again`);
        assert.deepEqual([st.dirty, st.thrown.length, st.took.length], [true, 1, 0], `${file}: the draft kept, and the leave guard told`);
        assert.ok(s.text().includes('That name is too long.'), `REGRESSION: ${file}: the refusal's words not said`);
        await st.press(st.save);
        assert.ok(!boxes().some((n) => s.textOf(n).includes('That name is too long.')), `${file}: a refusal's words are never in what is held`);
        await st.answer(400, { error: 'That name is too long.' });
        if (PANELS[file].cancel === false) continue;
        await st.press('Cancel');
        assert.deepEqual([st.dirty, s.text().includes('That name is too long.')], [false, false], `REGRESSION: ${file}: a refusal stood over the values Cancel put back`);
        assert.equal(reached(s).length, start, `${file}: as it opened`);
    }
});

test('PD3 a save that lands frees the page, clean; the next one names the token it answered', async () => {
    for (const file of Object.keys(PANELS)) {
        const st = open(file), { s } = st;
        await s.turns(6);
        st.edit(); await st.press(st.save);
        assert.equal(tokenOf(st.puts[0]), 'r0', `${file}: the token it opened with`);
        await landed(st);
        assert.deepEqual([st.dirty, st.thrown], [false, []], `${file}: landed`);
        assert.ok(reached(s).length > 2, `REGRESSION: ${file}: held for good once its save landed`);
        st.saveRef.current = null;
        st.edit(' two'); await s.turns(2);
        assert.equal(st.dirty, true, `${file}: a second change is one`);
        await st.press(st.save);
        assert.equal(st.puts.length, 2, `${file}: the second save is sent`);
        assert.equal(tokenOf(st.puts[1]), 'r1', `${file}: the token the first one answered`);
    }
});

test('PD4 an error the page raises after its save landed says the settings may have been saved, never the runtime\'s words; Cancel leaves that said', async () => {
    for (const file of Object.keys(PANELS)) {
        const st = open(file), { s } = st;
        await s.turns(6);
        st.edit(); await st.press(st.save);
        st.breaks = true;
        await landed(st);
        const text = s.text();
        assert.ok(/The settings may have been saved — reload the page to see whether they were/.test(text) && !text.includes('Cannot read'), `REGRESSION: ${file}: ${st.thrown.at(-1)?.message}`);
        assert.equal(st.dirty, true, `${file}: the draft kept`);
        if (PANELS[file].cancel === false) continue;
        await st.press('Cancel');
        assert.ok(s.text().includes('may have been saved'), `REGRESSION: ${file}: Cancel cleared that the save may have landed — the values it puts back may not be the stored ones`);
    }
});

test('PD5 Cancel after the settings were read again names the tokens of the values it shows', async () => {
    for (const file of Object.keys(PANELS)) {
        if (PANELS[file].cancel === false) continue;
        const st = open(file), { s } = st;
        await s.turns(6);
        st.edit(); await s.turns(2);
        st.sets((prev) => ({ ...prev, revs: tokens('r9') })); await s.turns(4);
        assert.equal(st.dirty, true, `${file}: the draft stands through the reload`);
        await st.press('Cancel');
        st.edit(); await s.turns(2);
        await st.press(st.save);
        assert.equal(tokenOf(st.puts[0]), 'r9', `REGRESSION: ${file}: refused as changed since, over the latest values`);
    }
});

test('PD6 a list saved, added to and saved again holds both; a press on Cancel while the save is out reaches nothing', async () => {
    const st = open('salesProcess/FlatListDetail', { stored: { reasonsWon: ['Old'] } }), { s } = st;
    st.edit(); await st.press('Save changes');
    assert.ok(!reached(s).some((n) => s.textOf(n) === 'Cancel'), 'REGRESSION: Cancel live — the page showed the old list, and the next save took the new entry off');
    await landed(st);
    s.type(box(s, 'e.g. Best price, Strong support…'), 'Speed'); press(s, '+ Add');
    await st.press('Save changes');
    assert.deepEqual(st.puts.map((p) => p.body.reasonsWon), [['Old', 'Price'], ['Old', 'Price', 'Speed']]);
});

// ── A draft and a reload ─────────────────────────────────────────────────────────────────────────────────────────────

test('PD7 Lead scoring and Lead visibility keep an edit when the settings are read again, and its token; with none they take the new values and theirs', async () => {
    const cases = {
        'salesProcess/LeadScoringDetail': { first: { leadScoring: { enabled: true, fit: { rules: [] }, engagement: { rules: [] }, buckets: { cold: [0, 40], warm: [41, 70], hot: [71, 100] } } }, on: (s) => nth(s, 'input', 0, 'checkbox').props.checked, sent: (b) => b.leadScoring.enabled },
        'salesProcess/LeadVisibilityDetail': { first: { unassignedLeadsVisibleToReps: true, unassignedDealsVisibleToReps: true }, on: (s) => nth(s, 'input', 1, 'checkbox').props.checked, sent: (b) => b.unassignedDealsVisibleToReps },
    };
    for (const [file, c] of Object.entries(cases)) {
        const off = { target: { checked: false } };
        const reload = (st, on) => { st.sets((prev) => ({ ...prev, ...(prev.leadScoring ? { leadScoring: { ...prev.leadScoring, enabled: on } } : { unassignedLeadsVisibleToReps: !prev.unassignedLeadsVisibleToReps, unassignedDealsVisibleToReps: on }), revs: tokens('r5') })); };
        const flip = (s, ev = off) => { nth(s, 'input', file.includes('Scoring') ? 0 : 1, 'checkbox').props.onChange(ev); s.settle(); };
        // An edit, then the settings again — as they were, and otherwise.
        for (const on of [true, false]) {
            const st = open(file, { stored: c.first }), { s } = st;
            flip(s);
            reload(st, on); await s.turns(3);
            assert.deepEqual([st.dirty, c.on(s)], [true, false], `REGRESSION: ${file}: a reload dropped the edit with no word`);
            await st.press('Save changes');
            assert.deepEqual([tokenOf(st.puts[0]), c.sent(st.puts[0].body)], ['r0', false], `${file}: with its own token, so another's save is never written over`);
        }
        // Nothing changed: the page follows.
        const st = open(file, { stored: c.first }), { s } = st;
        reload(st, false); await s.turns(3);
        assert.deepEqual([st.dirty, c.on(s)], [false, false], `${file}: the values read again`);
        flip(s, { target: { checked: true } });
        await st.press('Save changes');
        assert.equal(tokenOf(st.puts[0]), 'r5', `${file}: with their token`);
        // Saved, changed and saved again.
        await landed(st, 'r6');
        flip(s); await st.press('Save changes');
        assert.deepEqual([st.puts.length, tokenOf(st.puts[1]), c.sent(st.puts[1].body)], [2, 'r6', false], file);
        // Cancel after a reload shows what was read, not what the page opened with.
        const back = open(file, { stored: c.first });
        flip(back.s); reload(back, false); await back.s.turns(3);
        await back.press('Cancel');
        assert.deepEqual([back.dirty, c.on(back.s)], [false, false], `${file}: Cancel shows the settings as they stand`);
    }
});

test('PD8 a panel that seeds its draft from the settings again asks first whether it holds an edit', () => {
    const found = [];
    for (const f of settingsPanels()) {
        const s = code(`${DIR}${f}.jsx`);
        for (const m of s.matchAll(/useEffect\(\(\) => \{((?:(?!useEffect\()[\s\S])*?)\}, \[([^\]]*)\]\);/g)) {
            if (!/\bsettings\b/.test(m[2]) || !/\breopen\(|\btakeProp\(/.test(m[1])) continue;
            found.push(f);
            assert.match(m[1], /if \((?:!dirty\)|dirty\) return)/, `REGRESSION: ${f}: a reload drops the edit with no word`);
        }
    }
    assert.deepEqual(found.sort(), ['data/FeaturesDetail', 'salesProcess/LeadRoutingDetail', 'salesProcess/LeadScoringDetail', 'salesProcess/LeadVisibilityDetail'], 'the four that do');
});

test('PD9 Lead scoring is held while its model trains, and its next save names the token training answered', async () => {
    const st = open('salesProcess/LeadScoringDetail'), { s } = st;
    st.post = true;
    await st.press('Train now');
    assert.equal(reached(s).length, 2, 'REGRESSION: a rule changed while the model trained, and dropped when it answered');
    st.post(200, { ok: true, trained: true, leadScoring: { ...st.settings.leadScoring, enabled: true, fit: { rules: [] }, engagement: { rules: [] } }, revs: tokens('r7') });
    await s.turns(12);
    assert.ok(reached(s).length > 2, 'live again');
    st.edit(); await st.press('Save changes');
    assert.equal(tokenOf(st.puts[0]), 'r7');
    // Rules another Admin saved while it trained (state §0.422): shown, with their token, and the next save lands.
    const moved = open('salesProcess/LeadScoringDetail');
    moved.post = true;
    await moved.press('Train now');
    moved.post(200, { ok: false, reason: 'config-changed', leadScoring: { ...moved.settings.leadScoring, enabled: false }, revs: { leadScoring: 'r8' } });
    await moved.s.turns(12);
    assert.ok(moved.s.text().includes('Lead scoring disabled') && moved.s.text().includes('This page shows them as they are now.'), 'REGRESSION: the page keeps rules that were replaced');
    moved.edit(); await moved.press('Save changes');
    assert.equal(moved.puts[0].body.ifRevs.leadScoring, 'r8', 'REGRESSION: its next save is refused');
});

test('PD9b a model the workspace\'s key cannot call is drawn, said and never picked; unchecked, each is offered (state §0.422)', async () => {
    const drawn = async (check) => {
        const { s } = open('data/FeaturesDetail', { get: (url) => (url.includes('ai-models') ? check : null) });
        await s.turns(6);
        return s.all((n) => n.type === 'option' && /^claude-/.test(String(n.props.value))).map((o) => [o.props.value, !!o.props.disabled, s.textOf(o).includes('not available to this key')]);
    };
    const free = await drawn({ checked: false }), ids = [...new Set(free.map(([id]) => id))];
    assert.ok(ids.length >= 2 && free.length === ids.length * 2 && free.every(([, off, said]) => !off && !said), JSON.stringify(free));
    const some = await drawn({ checked: true, callable: [ids[0]] });
    assert.deepEqual(some, [...ids, ...ids].map((id) => [id, id !== ids[0], id !== ids[0]]), 'REGRESSION: a model the key cannot call can be picked');
});

// ── Text typed and not added ─────────────────────────────────────────────────────────────────────────────────────────

const PLAN = { id: 'plan_1', name: 'Gold plan', cadence: 'annual', active: true, coveredJobTypes: [], leadDays: 14, renewalLeadDays: null };
const VAN = { id: 'veh_1', name: 'Van 1', type: 'van', status: 'available' }, METER = { id: 'eq_1', name: 'Meter', category: 'Tester', status: 'available' };
const fleet = (url) => (url.includes('dispatch-vehicles') ? { vehicles: [VAN] } : url.includes('dispatch-equipment') ? { equipment: [METER] } : url.includes('service-plans') ? { plans: [PLAN] } : null);
const named = (words) => (s) => s.press(s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n) === words).at(-1));
// A template's name is typed on its card, opened by its menu's Rename; Edit opens its window (tests/quote-template-panel.test.mjs).
const templateName = (s) => {
    s.all((n) => typeof n.props.onMouseEnter === 'function' && s.textOf(n).includes('Plain')).at(-1).props.onMouseEnter(); s.settle();
    press(s, '⋯'); s.press(s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n) === 'Rename').at(-1));
};
// Each form a panel adds or renames in: how it is opened, its box, what it holds as it opens; `shut` closes it unsaved.
const FORMS = [
    ['company/CompanyCalendarDetail', { opens: (s) => press(s, '+ Add holiday'), at: (s) => box(s, 'e.g. Company offsite'), shut: 'Cancel' }],
    ['dispatch/DispatchBlockTypesDetail', { at: (s) => box(s, 'e.g. Parental leave') }],
    ['dispatch/DispatchCrewsDetail', { opens: (s) => press(s, '+ New crew'), at: (s) => box(s, 'Crew name') }],
    ['dispatch/DispatchCrewsDetail', { opens: (s) => press(s, '+ New crew'), at: (s) => box(s, 'Coverage area') }],
    ['dispatch/DispatchJobTypesDetail', { at: (s) => box(s, 'e.g. Refrigeration') }],
    ['dispatch/DispatchJobTypesDetail', { at: (s) => box(s, 'e.g. Compressor change') }],
    ['dispatch/DispatchPropertyTypesDetail', { at: (s) => box(s, 'e.g. Retail') }],
    ['dispatch/DispatchSkillsDetail', { opens: (s) => press(s, '+ Add skill'), at: (s) => box(s, 'Skill name') }],
    ['dispatch/DispatchSkillsDetail', { opens: (s) => press(s, '+ Add certification'), at: (s) => box(s, 'Cert name e.g. EPA 608') }],
    ['dispatch/DispatchServicePlansDetail', { opens: named('Gold plan'), at: (s) => holding(s, 'Gold plan'), was: 'Gold plan', shut: 'Cancel', get: fleet }],
    ['dispatch/DispatchServicePlansDetail', { opens: (s) => press(s, '+ New plan'), at: (s) => nth(s, 'input'), shut: 'Cancel', get: fleet }],
    ['dispatch/DispatchVehiclesDetail', { opens: named('Van 1'), at: (s) => holding(s, 'Van 1'), was: 'Van 1', shut: 'Cancel', get: fleet }],
    ['dispatch/DispatchVehiclesDetail', { opens: named('Meter'), at: (s) => holding(s, 'Meter'), was: 'Meter', shut: 'Cancel', get: fleet }],
    ['quoting/ApprovalTiersDetail', { opens: (s) => press(s, '10% – 20%'), at: (s) => nth(s, 'input', 0, 'number'), was: '20' }],
    ['quoting/QuoteTemplatesDetail', { opens: templateName, at: (s) => holding(s, 'Plain'), was: 'Plain' }],
    ['quoting/ProductTypesDetail', { at: (s) => box(s, 'e.g. Equipment, Permit, Consumables') }],
    ['salesProcess/AccountSegmentsDetail', { opens: (s) => press(s, '+ New tier'), at: (s) => box(s, '$250M+') }],
    ['salesProcess/AccountSegmentsDetail', { opens: (s) => { press(s, '⋯'); item(s, 'Edit tier'); }, at: (s) => holding(s, 'Gold'), was: 'Gold' }],
    ['salesProcess/CustomerTypesDetail', { opens: (s) => press(s, '+ New tier'), at: (s) => box(s, 'e.g. Enterprise') }],
    ['salesProcess/CustomerTypesDetail', { opens: (s) => { press(s, '⋯'); item(s, 'Edit tier'); }, at: (s) => holding(s, 'Gold'), was: 'Gold' }],
    ['salesProcess/CustomFieldsDetail', { opens: (s) => press(s, '+ New field'), at: (s) => box(s, 'e.g. Partner tier') }],
    ['salesProcess/CustomFieldsDetail', { opens: (s) => { press(s, '⋯'); item(s, 'Edit'); }, at: (s) => holding(s, 'Primary industry'), was: 'Primary industry' }],
    ['salesProcess/FlatListDetail', { at: (s) => box(s, 'e.g. Best price, Strong support…') }],
    ['salesProcess/IndustriesDetail', { opens: (s) => press(s, '+ New industry'), at: (s) => box(s, 'Industry name…') }],
    ['salesProcess/IndustriesDetail', { opens: (s) => { press(s, '⋯'); item(s, 'Add sub-industry…'); }, at: (s) => box(s, 'Sub-type…') }],
    ['salesProcess/IndustriesDetail', { opens: (s) => { press(s, '⋯'); item(s, 'Edit industry'); }, at: (s) => holding(s, 'Mining'), was: 'Mining' }],
    ['salesProcess/KPIThresholdsDetail', { opens: (s) => press(s, '+ New KPI'), at: (s) => box(s, 'e.g. Emails per deal') }],
    ['salesProcess/LeadConversionDetail', { at: (s) => box(s, 'Add a source (e.g. Conference)…') }],
    ['salesProcess/PainPointsDetail', { opens: (s) => press(s, '+ New category'), at: (s) => box(s, 'Category name…') }],
    ['salesProcess/PainPointsDetail', { opens: (s) => press(s, '+ Add'), at: (s) => box(s, 'Pain point description…') }],
    ['salesProcess/PipelinesDetail', { opens: (s) => press(s, '+ New pipeline'), at: (s) => box(s, 'e.g. Partner deals'), shut: 'Cancel' }],
    ['salesProcess/PipelinesDetail', { opens: (s) => { press(s, '⋯'); item(s, 'Rename'); }, at: (s) => holding(s, 'New Business'), was: 'New Business', shut: 'Cancel' }],
];
const FORM_STORED = { quoteTemplates: [{ id: 'tpl_1', name: 'Plain', tags: [], usedTimes: 0, status: 'live' }], industries: [{ k: 'Mining', subs: [] }], accountSegmentTiers: TIER, customerTypeTiers: TIER };

test('PD10 text typed in an add or rename form and not added is told to the leave guards — never an open form with nothing typed, nor one shut, cancelled or gone', async () => {
    for (const [file, { opens, at, was = '', shut, get }] of FORMS) {
        const make = async (edited) => { const st = open(file, { stored: FORM_STORED, get }); await st.s.turns(8); if (edited) { st.edit(); await st.s.turns(2); } opens?.(st.s); await st.s.turns(2); return st; };
        const st = await make(), { s, typed } = st, which = `${file} ${opens ? String(opens).slice(0, 60) : ''}`;
        assert.equal(typed.current, false, `${which}: an open form is no question`);
        s.type(at(s), 'Half');
        assert.equal(typed.current, true, `REGRESSION: ${which}: what was typed is lost with no word`);
        const again = () => s.all((n) => n.type === 'input' && n.props.value === 'Half')[0];
        if (again()) { s.type(again(), was); assert.equal(typed.current, false, `${which}: as it was, no question`); }
        else assert.fail(`${which}: the box does not hold what was typed`);
        // The form's own Cancel, where it has one; then the panel's, which empties its forms with the draft.
        const cancels = (x) => x.all((n) => n.type === 'button' && x.textOf(n) === 'Cancel' && !n.props.disabled);
        if (PANELS[file]) {
            const own = await make();
            own.s.type(at(own.s), 'Half');
            const close = cancels(own.s).find((n) => n.props.style?.background === 'transparent' || n.props.style?.background === 'none');
            if (close) { own.s.press(close); assert.equal(own.typed.current, false, `REGRESSION: ${which}: asked about a form that was shut`); }
        }
        const other = await make(!shut);
        other.s.type(at(other.s), 'Half');
        assert.equal(other.typed.current, true);
        if (shut) press(other.s, shut); else other.s.press(cancels(other.s)[0]);
        await other.s.turns(4);
        assert.equal(other.typed.current, false, `REGRESSION: ${which}: asked about text that Cancel took away`);
        const gone = await make();
        gone.s.type(at(gone.s), 'Half'); gone.here = false; gone.s.settle();
        assert.equal(gone.typed.current, false, `${which}: gone with its page`);
    }
});

test('PD11 every panel with a form of its own is in the table above, or its text is all in the draft or in a window that asks', () => {
    const told = settingsPanels().filter((f) => /\buse(?:Typed|RecordGuard)\(/.test(code(`${DIR}${f}.jsx`)) && f !== 'people/UsersDetail');
    assert.deepEqual(told.sort(), [...new Set(FORMS.map(([f]) => f)), 'data/BackupDetail', 'integrations/ConnectedAppsDetail'].sort(), 'each mounted here: the schedule in PD12; the web form\'s thank-you page in tests/connected-apps-panel.test.mjs');
});

test('PD12 a backup schedule changed and not saved is told to the leave guards; saved or cancelled it is not', async () => {
    const schedule = { frequency: 'Daily', time: '03:00', timeOfDay: '03:00', retentionDays: 30, saved: true };
    const st = open('data/BackupDetail', { get: (url) => (url.includes('backup') ? { schedule, snapshots: [], history: [] } : null) }), { s } = st;
    await s.turns(12);
    const pick = s.all((n) => n.type === 'select')[0];
    assert.ok(pick, s.text().slice(0, 900));
    assert.equal(st.typed.current, false);
    s.type(pick, 'Monthly');
    assert.equal(st.typed.current, true, 'REGRESSION: a schedule changed, lost with no word');
    await st.press('Cancel');
    assert.equal(st.typed.current, false);
});

// ── The Backup page's restore windows (state §0.432) ─────────────────────────────────────────────────────────────────
const SCHEDULE = { frequency: 'Daily', timeUtc: '03:00', retentionDays: 30, notifyOnFailure: '', saved: true };
const snapRow = (id, more) => ({ id, type: 'manual', status: 'ready', stored: true, createdAt: '2026-12-20T03:00:00.000Z', sizeBytes: 1024 * 1024, sizeLabel: '1.0 MB', recordCount: 5, by: 'Ada', ...more });
// The page over a list the test changes; each restore (PATCH) and backup (POST) waits in `st.out`. `st.reads` counts the list's reads.
const backups = async (list = { snapshots: [snapRow('bk_1')] }) => {
    const at = { list, reads: 0, fails: false };
    const st = open('data/BackupDetail', { get: () => ({ schedule: SCHEDULE, scheduleNotes: [], ...at.list }) });
    const base = globalThis.fetch;
    st.out = [];
    globalThis.window.location = { reload: () => { st.reloads = (st.reloads || 0) + 1; } };
    globalThis.fetch = (url, init = {}) => {
        const method = init.method || 'GET';
        if (method === 'GET') { at.reads++; const read = at.fails ? Promise.reject(new TypeError('Failed to fetch')) : base(url, init); return at.held ? new Promise((give) => at.held.push(async () => { give(read); await st.s.turns(12); })) : read; }
        return new Promise((give) => st.out.push({ method, url: String(url), body: init.body, give: async (status, b) => { give(answer(status, b)); await st.s.turns(12); } }));
    };
    await st.s.turns(12);
    return Object.assign(st, { at });
};
const theFile = (name, text, more = {}) => ({ name, size: 2048, arrayBuffer: async () => (typeof text === 'string' ? new TextEncoder().encode(text) : text), ...more });
const picker = (s) => s.all((n) => n.type === 'input' && n.props.type === 'file')[0];
const pick = async (s, f) => { const target = { files: [f], value: 'C:/fakepath/x.json' }; picker(s).props.onChange({ target }); await s.turns(6); return target; };
const BACKUP = (n) => JSON.stringify({ takenAt: '2026-12-20T03:00:00.000Z', entities: { accounts: Array.from({ length: n }, (_, i) => ({ id: `a${i}` })) } });

test('PD21 a restore that brought nothing back is in the list once it answers, the page not reloaded and the list alone read again', async () => {
    const st = await backups(), { s } = st;
    press(s, 'Restore from backup'); await s.turns(2);
    const goRestore = async () => { s.all((n) => n.type === 'button' && s.textOf(n) === 'Restore')[0].props.onClick(); await s.turns(2); };   // the window's, drawn before the table's
    s.type(box(s, 'RESTORE'), 'RESTORE');
    await goRestore();
    assert.equal(st.out.length, 1);
    const reads = st.at.reads;
    st.at.list = { schedule: { ...SCHEDULE, retentionDays: 7 }, snapshots: [snapRow('bk_2', { type: 'import', source: 'bk_1', recordCount: 0, stored: false }), snapRow('bk_1')] };
    await st.out[0].give(200, { ok: true, imported: 0, unreached: 0, errors: [], notes: ['5 records in the snapshot were already here'] });
    assert.equal(st.at.reads, reads + 1, 'REGRESSION: the list stood without the restore it had just recorded, until a reload by hand');
    assert.ok(s.text().includes('5 records in the snapshot were already here'), 'the window stays on its answer');
    await st.press('Close');
    assert.equal(st.reloads, undefined);
    assert.ok(s.text().includes('from the snapshot of'), s.text().slice(-600));
    assert.equal(s.all((n) => n.type === 'select')[1].props.value, '30', 'the schedule is not read again: it may hold a change');
    st.at.fails = true;
    press(s, 'Restore from backup'); await s.turns(2);
    s.type(box(s, 'RESTORE'), 'RESTORE');
    await goRestore();
    await st.out[1].give(500, { ok: false, imported: 0, unreached: 0, errors: ['accounts: 1 record could not be restored'], notes: [] });
    assert.ok(s.text().includes('The list below could not be read again. Reload the page to see it as it stands.'), 'a read that failed is said');
});

test('PD22 a schedule change not saved is asked about before a restore window opens: closing one after a restore reloads the page', async () => {
    const st = await backups(), { s } = st;
    const change = () => s.type(s.all((n) => n.type === 'select')[0], 'Every 12 hours');
    const isOpen = () => /Adds back what is missing/.test(s.text());
    press(s, 'Import from file'); await s.turns(2);
    assert.deepEqual([st.confirms.length, isOpen()], [0, true], 'nothing to lose, nothing asked');
    press(s, 'Cancel'); await s.turns(2);
    for (const how of ['Import from file', 'Restore from backup', 'Restore']) {
        change(); await s.turns(2);
        const asked = st.confirms.length;
        press(s, how); await s.turns(2);
        assert.deepEqual([st.confirms.length, isOpen()], [asked + 1, false], `REGRESSION: ${how}: opened over a change its Close would lose`);
        assert.equal(st.confirms.at(-1).words, 'The backup schedule has a change that is not saved. A restore reloads this page when it is done, and what is typed there would be lost. Discard it and go on?');
        assert.deepEqual(st.confirms.at(-1).labels, { confirm: 'Discard and go on', cancel: 'Keep editing' });
        assert.equal(st.typed.current, true, 'kept until the answer');
        st.confirms.at(-1).run(); await s.turns(4);
        assert.deepEqual([isOpen(), st.typed.current, s.all((n) => n.type === 'select')[0].props.value], [true, false, 'Daily'], `${how}: discarded, and the window opens`);
        s.all((n) => n.type === 'button' && s.textOf(n) === 'Cancel').at(-1).props.onClick(); await s.turns(2);
    }
    change(); await s.turns(2);
    await st.press('Save schedule'); await s.turns(2);
    for (const words of ['Import from file', 'Restore from backup', 'Restore']) assert.equal(s.button(words).props.disabled, true, `REGRESSION: ${words} live while the schedule's save is out`);
    await st.out.at(-1).give(502, null);
    press(s, 'Import from file'); await s.turns(2);
    assert.ok(st.confirms.at(-1).words.startsWith('The backup schedule may not have been saved. A restore reloads'), st.confirms.at(-1).words);
    await st.press('Save schedule');
    await st.out.at(-1).give(400, { error: 'The time is not one it can take.' });
    press(s, 'Import from file'); await s.turns(2);
    assert.ok(st.confirms.at(-1).words.startsWith('The backup schedule has a change that is not saved.'), 'the next answer was a refusal: it was not saved');
    // One unproven, the next landed: a change made after it is only that.
    await st.press('Save schedule'); await st.out.at(-1).give(502, null);
    await st.press('Save schedule'); await st.out.at(-1).give(200, { success: true });
    s.type(s.all((n) => n.type === 'select')[0], 'Monthly'); await s.turns(2);
    press(s, 'Import from file'); await s.turns(2);
    assert.ok(st.confirms.at(-1).words.startsWith('The backup schedule has a change that is not saved.'), st.confirms.at(-1).words);
});

test('PD21b a restore that stopped before its end says so, with no tick, and goes on from its own button in both windows — one count of every run — until one ends it; an answer that proves nothing keeps what was said', async () => {
    const part = (more) => ({ ok: true, imported: 40, unreached: 0, unfinished: true, errors: ['3 records are not restored yet'], notes: ['Slack'], ...more });
    for (const [name, opens, id] of [['Restore', async (s) => { press(s, 'Restore from backup'); await s.turns(2); s.type(box(s, 'RESTORE'), 'RESTORE'); s.all((n) => n.type === 'button' && s.textOf(n) === 'Restore')[0].props.onClick(); await s.turns(2); }, 'bk_1'],
        ['Import', async (s, st) => { press(s, 'Import from file'); await s.turns(2); await pick(s, theFile('a.json', BACKUP(3))); await st.press('Import records'); }, null]]) {
        const st = await backups(), { s } = st, done = `${name} complete`, not = `${name} not finished`, ticked = () => s.all((n) => n.type === 'div' && s.textOf(n) === '✓').length > 0;
        await opens(s, st);
        await st.out[0].give(name === 'Restore' ? 200 : 500, part(name === 'Restore' ? {} : { ok: false, imported: 0 }));
        assert.ok(s.text().includes(not) && !s.text().includes(done) && !ticked() && s.text().includes('3 records are not restored yet'), `REGRESSION: ${name}: a restore part done read as done: ${s.text().slice(0, 500)}`);
        await st.press('Restore the rest');
        assert.deepEqual([st.out[1].method, st.out[1].url === st.out[0].url, st.out[1].body === st.out[0].body], ['PATCH', true, true], 'the same restore, sent again');
        assert.ok(s.button('Close').props.disabled && s.text().includes(not), 'it stays while it runs');
        await st.out[1].give(502, null);
        assert.ok(s.text().includes('No answer from the server') && s.text().includes('Slack') && s.text().includes(not), 'the first answer stands beside it');
        await st.press('Restore the rest');
        await st.out[2].give(200, part({ imported: 3, unfinished: false, unreached: 1, errors: ['1 may not have been written'] }));
        assert.ok(!s.text().includes('No answer from the server') && s.text().includes(not), s.text().slice(0, 500));
        await st.press('Restore again');
        await st.out[3].give(200, part({ imported: 1, unfinished: false, errors: [], notes: ['1 record in the file was already here — x'] }));
        assert.ok(s.text().includes(done) && ticked() && s.text().includes(`${name === 'Restore' ? 44 : 4} records restored`) && !s.text().includes('already here — x'), s.text().slice(-500));
        assert.ok(!s.all((n) => n.type === 'button' && /^Restore (the rest|again)$/.test(s.textOf(n))).length && (id === null || st.out[0].url.includes(id)));
        await st.press('Close'); assert.equal(st.reloads, 1);
    }
});

test('PD23 a backup file is read by its bytes, the last one picked is the one restored, and none is picked while a restore runs', async () => {
    const st = await backups(), { s } = st;
    press(s, 'Import from file'); await s.turns(2);
    const words = () => s.text(), ready = () => !s.button('Import records').props.disabled;
    const target = await pick(s, theFile('a.json', BACKUP(3)));
    assert.deepEqual([ready(), target.value], [true, ''], 'the same file, mended, can be picked again');
    await pick(s, theFile('latin.json', Uint8Array.from([...new TextEncoder().encode('{"entities":{"accounts":[{"name":"Jos'), 0xe9, ...new TextEncoder().encode('"}]}}')])));
    assert.ok(!ready() && words().includes('This file is not UTF-8, so its accented letters would be lost. Choose the backup file as it was downloaded. Nothing was restored.'), 'REGRESSION: José restored as Jos and a mark');
    await pick(s, theFile('locked.json', '', { arrayBuffer: async () => { throw new Error('NotReadableError'); } }));
    assert.ok(!ready() && words().includes('The file could not be read. Choose it again.'), 'REGRESSION: a file that cannot be read said nothing');
    for (const text of ['null', '7', '{}', '{"entities":"x"}']) { await pick(s, theFile('n.json', text)); assert.ok(!ready() && words().includes('missing "entities" key'), text); }
    await pick(s, theFile('n.json', '{"entities"'));
    assert.ok(!ready() && words().includes('Could not parse file'));
    // Two reads out at once: the slower, earlier one is not the file shown.
    let late; const slow = theFile('slow.json', '', { arrayBuffer: () => new Promise((give) => { late = () => give(new TextEncoder().encode(BACKUP(900))); }) });
    await pick(s, slow); await pick(s, theFile('quick.json', BACKUP(2)));
    late(); await s.turns(6);
    assert.ok(words().includes('quick.json') && !words().includes('900'), 'REGRESSION: the slower file restored under the other one\'s name');
    await st.press('Import records');
    assert.equal(JSON.parse(st.out[0].body).entities.accounts.length, 2);
    assert.equal(picker(s).props.disabled, true);
    await pick(s, theFile('other.json', BACKUP(5)));
    assert.ok(words().includes('quick.json') && !words().includes('other.json'), 'REGRESSION: the running restore\'s answer would stand under another file\'s name');
    await st.out[0].give(400, { error: 'This backup is another workspace\'s.' });
    assert.ok(words().includes('quick.json') && words().includes('This backup is another workspace\'s.'));
    await pick(s, theFile('other.json', BACKUP(5)));
    assert.ok(words().includes('other.json') && !words().includes('another workspace\'s.'), 'free again');
});

test('PD24 a backup file over 6 MB is refused where it is picked; one near it whose answer proved nothing says it may be the size', async () => {
    const st = await backups(), { s } = st, MB = 1024 * 1024;
    const sized = (bytes) => { const empty = JSON.stringify({ entities: { accounts: [{ id: 'a', note: '' }] } }).length; return JSON.stringify({ entities: { accounts: [{ id: 'a', note: 'x'.repeat(bytes - empty) }] } }); };
    press(s, 'Import from file'); await s.turns(2);
    await pick(s, theFile('big.json', sized(6 * MB + 1)));
    assert.equal(s.button('Import records').props.disabled, true, 'REGRESSION: sent, to fail the same way each time it is run again');
    assert.ok(s.text().includes('This file is 6.1 MB. A file over 6 MB is too large to restore here, so nothing was sent. If its snapshot is still in the Snapshots table, restore it from there.'), s.text().slice(-900));
    await pick(s, theFile('fits.json', sized(6 * MB)));
    await st.press('Import records');
    await st.out[0].give(502, null);
    assert.ok(s.text().includes('never written twice. The file may also be too large to send.'));
    await st.press('Import records');
    await st.out[1].give(400, { error: 'Admin only' });
    assert.ok(!s.text().includes('too large to send'), 'refused in words: they are the reason');
    await pick(s, theFile('small.json', BACKUP(1)));
    await st.press('Import records');
    await st.out[2].give(502, null);
    assert.ok(s.text().includes('never written twice.') && !s.text().includes('too large to send'));
});

test('PD25 a workspace with more rows than are listed has its counts of every one, and is told the list is cut', async () => {
    const st = await backups({ snapshots: [snapRow('bk_1'), snapRow('bk_0')], totals: { rows: 640, stored: 612, storedBytes: 5 * 1024 * 1024 } }), { s } = st;
    assert.ok(s.text().includes('The newest 2 of 640 rows are listed; the counts above are of every one.'));
    const seen = () => [s.text().includes('612'), s.text().includes('613'), s.text().includes('5.0 MB'), s.text().includes('6.0 MB')];
    assert.deepEqual(seen(), [true, false, true, false], 'REGRESSION: the newest rows\' counts read as every one\'s');
    await st.press('Run backup now');
    await st.out[0].give(201, snapRow('bk_9'));
    assert.deepEqual(seen(), [false, true, false, true], 'the one just made is counted');
    assert.ok(s.text().includes('The newest 3 of 641 rows'));
    const all = await backups({ snapshots: [snapRow('bk_1'), snapRow('bk_0')], totals: { rows: 2, stored: 2, storedBytes: 9 } });
    assert.ok(!all.s.text().includes('rows are listed') && all.s.text().includes('2.0 MB'), 'a whole list is counted itself');
});

test('PD26 a backup made while the list was being read is counted once, and the newest read alone is drawn', async () => {
    const at2 = (rows) => ({ snapshots: rows, totals: { rows: rows.length, stored: rows.filter((r) => r.stored).length, storedBytes: 1024 * 1024 * rows.filter((r) => r.stored).length } });
    const running = snapRow('bk_9', { status: 'running', stored: false }), made = snapRow('bk_9');
    const st = await backups(at2([snapRow('bk_1')])), { s } = st;
    const reads = st.at.reads;
    const restore = async () => { press(s, 'Restore from backup'); await s.turns(2); s.type(box(s, 'RESTORE'), 'RESTORE'); s.all((n) => n.type === 'button' && s.textOf(n) === 'Restore')[0].props.onClick(); await s.turns(2); };
    // The list read again holds the row of the backup still being made: its answer adds none.
    await st.press('Run backup now');
    st.at.list = at2([running, snapRow('bk_1')]);
    await restore();
    await st.out[1].give(409, { error: 'TEST refused' });
    assert.ok(s.text().includes('Running'));
    await st.out[0].give(201, made);
    assert.ok(!s.text().includes('rows are listed'), 'REGRESSION: its row counted twice, the list said to be cut');
    assert.ok(s.text().includes('2.0 MB') && !s.text().includes('Running'));
    assert.equal(st.at.reads, reads + 1, 'no read was out: none is made again');
    // A read still out when the backup lands is an older one: read again, and never drawn over the newer.
    const late = await backups(at2([snapRow('bk_1')]));
    await late.press('Run backup now');
    late.at.list = at2([running, snapRow('bk_1')]); late.at.held = [];
    press(late.s, 'Restore from backup'); await late.s.turns(2); late.s.type(box(late.s, 'RESTORE'), 'RESTORE');
    late.s.all((n) => n.type === 'button' && late.s.textOf(n) === 'Restore')[0].props.onClick(); await late.s.turns(2);
    await late.out[1].give(409, { error: 'TEST refused' });
    late.at.list = at2([made, snapRow('bk_2', { type: 'import', stored: false, source: 'bk_1' }), snapRow('bk_1')]);
    await late.out[0].give(201, made);
    assert.equal(late.at.held.length, 2, 'REGRESSION: the list the backup was made after is not read');
    await late.at.held[1]();
    assert.ok(late.s.text().includes('from the snapshot of'), 'the newer is drawn');
    await late.at.held[0]();
    assert.ok(late.s.text().includes('from the snapshot of') && !late.s.text().includes('Running'), 'REGRESSION: an older read drawn over it');
});

// ── What a held page and a Cancel leave (state §0.411) ───────────────────────────────────────────────────────────────

// Every ⋯ of a panel, its menu opened before the Save is pressed — as Enter on Save, which no press outside the menu goes before.
const MENUS = { dispatchSkills: [{ id: 'sk_1', name: 'Weld' }], dispatchCerts: [{ id: 'cert_1', name: 'EPA 608' }], dispatchLicenses: ['Helper', 'Tech'], industries: [{ k: 'Mining', subs: [] }],
    dispatchJobTemplates: [{ id: 'tmpl_1', name: 'Tune-up' }], accountSegmentTiers: TIER, customerTypeTiers: TIER, customFieldsByObject: { Accounts: [{ label: 'Region', api: 'account.region', type: 'Text' }] } };
test('PD20 a row\'s ⋯ menu open when the save starts is shut: drawn on the page, outside what is held, its Delete was taken back at the landing with no word', async () => {
    const onPage = {};
    for (const file of Object.keys(PANELS)) {
        const make = async () => { const st = open(file, { stored: MENUS }); await st.s.turns(6); st.edit(); await st.s.turns(2); return st; };
        const dots = (s) => s.all((n) => n.type === 'button' && s.textOf(n) === '⋯');
        const many = dots((await make()).s).length;
        for (let i = 0; i < many; i++) {
            const st = await make(), { s } = st;
            // What is portaled stands at the tab's popover place, 12000; the harness draws it where it was asked for.
            const portaled = () => s.all((n) => n.props.style?.position === 'fixed' && n.props.style.zIndex === 12000);
            s.press(dots(s)[i]); await s.turns(2);
            const out = portaled().length;
            if (out) onPage[file] = (onPage[file] || 0) + 1;
            await st.press(st.save);
            assert.equal(portaled().length, 0, `REGRESSION: ${file}: its ⋯ menu ${i} is live while the save is out`);
            await landed(st);
            assert.equal(portaled().length, 0, `${file}: and stays shut`);
            assert.equal(st.dirty, false, file);
        }
    }
    assert.deepEqual(Object.keys(onPage).sort(), ['dispatch/DispatchJobTemplatesDetail', 'dispatch/DispatchSkillsDetail', 'salesProcess/CustomFieldsDetail', 'salesProcess/IndustriesDetail'], 'the four that draw one on the page');
    assert.ok(onPage['dispatch/DispatchSkillsDetail'] >= 3, 'a skill\'s, a certification\'s and a level\'s');
});

// A box a hand types in; a search is no work.
const typable = (s) => s.all((n) => (n.type === 'textarea' || (n.type === 'input' && [undefined, 'text', 'number', 'date'].includes(n.props.type))) && typeof n.props.onChange === 'function' && !/^Search/.test(n.props.placeholder || ''));
test('PD21 every box of a panel typed in is a change unsaved or text told to the leave guards; put back as it was, no question', async () => {
    for (const [file, { opens, get }] of FORMS) {
        const make = async () => { const st = open(file, { stored: { ...FORM_STORED, dispatchJobTemplates: [] }, get }); await st.s.turns(8); opens?.(st.s); await st.s.turns(2); return st; };
        const many = typable((await make()).s).length;
        assert.ok(many > 0, file);
        for (let i = 0; i < many; i++) {
            const st = await make(), { s } = st, n = typable(s)[i], was = n.props.value ?? '';
            const which = `${file} ${opens ? String(opens).slice(0, 50) : ''} box ${i} (${n.props.placeholder || n.props.type || 'text'}, ${was})`;
            s.type(n, n.props.type === 'number' ? '7' : n.props.type === 'date' ? '2027-03-04' : 'Half');
            assert.ok(st.dirty || st.typed.current, `REGRESSION: ${which}: typed in, and lost with no word`);
            if (st.dirty) continue;
            const back = typable(s)[i];
            s.type(back, String(was));
            assert.equal(st.typed.current, false, `REGRESSION: ${which}: as it opened, and asked about`);
            // Left as it stands, by Tab.
            if (get && back.props.onBlur) { typable(s)[i].props.onBlur({ target: { value: String(was) } }); s.settle(); assert.equal(st.typed.current, false, `${which}: passed through`); }
        }
    }
});

// What stands on the page: its words, every box, and how each thing is drawn.
const drawn = (s) => s.all(() => true).map((n) => [n.type, n.props.value, n.props.checked, n.props.disabled, n.props.placeholder, JSON.stringify(n.props.style)].join('|')).join('\n') + s.text();
const CSV = { arrayBuffer: async () => new TextEncoder().encode('category,pain point\nCost,Too dear\n').buffer };
const fill = async (s) => {
    const fields = () => s.all((n) => ['input', 'select', 'textarea'].includes(n.type) && typeof n.props.onChange === 'function' && !n.props.disabled && !/^Search/.test(n.props.placeholder || ''));
    for (let i = 0; i < fields().length; i++) {
        const n = fields()[i], kind = n.type === 'select' ? 'select' : n.props.type;
        const value = kind === 'select' ? s.all((o) => o.type === 'option' && !o.props.disabled, [n]).map((o) => o.props.value ?? s.textOf(o)).at(-1) : kind === 'number' ? '7' : kind === 'color' ? '#123456' : 'Half';
        n.props.onChange({ target: { value, checked: !n.props.checked, files: [CSV], style: {} } });
        await s.turns(3);
    }
};
test('PD22 Cancel puts a panel back whole: its forms opened again are as on a fresh page — no text, pick, error or note of what was dropped', async () => {
    const stored = { ...FORM_STORED, approvalRouting: 'role', leadConvBenchmarks: [{ source: 'Web', good: 30, avg: 5, poor: 5 }] };
    const forms = FORMS.filter(([f, { shut }]) => PANELS[f] && !shut), without = Object.keys(PANELS).filter((f) => PANELS[f].cancel !== false && !forms.some(([g]) => g === f)).map((f) => [f, {}]);
    for (const [file, { opens }] of [...forms, ...without]) {
        const make = async () => { const st = open(file, { stored }); await st.s.turns(6); return st; };
        const fresh = await make();
        opens?.(fresh.s); await fresh.s.turns(3);
        // Filled in; or its Add pressed on what it refuses.
        for (const how of ['filled', 'refused']) {
            const st = await make(), { s } = st;
            st.edit(); await s.turns(2);
            opens?.(s); await s.turns(2);
            if (how === 'filled') await fill(s);
            else {
                if (file.endsWith('LeadConversionDetail')) s.type(box(s, 'Add a source (e.g. Conference)…'), 'Web');
                s.all((n) => n.type === 'button' && /^(\+ )?Add( source)?$/.test(s.textOf(n))).filter((n) => !n.props.disabled).slice(0, 1).forEach((n) => s.press(n));
                await s.turns(2);
            }
            const cancel = s.all((n) => n.type === 'button' && s.textOf(n) === 'Cancel' && !n.props.disabled)[0];
            s.press(cancel); await s.turns(3);
            assert.equal(st.dirty, false, file);
            opens?.(s); await s.turns(3);
            const [a, b] = [drawn(s).split('\n'), drawn(fresh.s).split('\n')];
            assert.equal(a.find((x, i) => x !== b[i]), b.find((x, i) => x !== a[i]), `REGRESSION: ${file} (${how}) ${opens ? String(opens).slice(0, 50) : ''}: Cancel left something of what it dropped`);
        }
    }
});

test('PD23 an entry added leaves its box empty and nothing to ask about; a rename emptied is no text', async () => {
    for (const [file, placeholder, add, i = 0] of [['dispatch/DispatchJobTypesDetail', 'e.g. Refrigeration', 'Add'], ['dispatch/DispatchJobTypesDetail', 'e.g. Compressor change', 'Add', 1], ['dispatch/DispatchBlockTypesDetail', 'e.g. Parental leave', 'Add'],
        ['dispatch/DispatchPropertyTypesDetail', 'e.g. Retail', '+ Add type'], ['quoting/ProductTypesDetail', 'e.g. Equipment, Permit, Consumables', 'Add'], ['salesProcess/FlatListDetail', 'e.g. Best price, Strong support…', '+ Add'], ['salesProcess/LeadConversionDetail', 'Add a source (e.g. Conference)…', '+ Add source']]) {
        const st = open(file), { s } = st; await s.turns(4);
        s.type(box(s, placeholder), 'Half'); press(s, add, i); await s.turns(2);
        assert.deepEqual([box(s, placeholder).props.value, st.typed.current, st.dirty], ['', false, true], `REGRESSION: ${file}: ${placeholder}: asked about what was added`);
    }
    for (const [file, { opens, at, was }] of FORMS.filter(([f]) => ['salesProcess/IndustriesDetail', 'quoting/QuoteTemplatesDetail', 'salesProcess/PipelinesDetail'].includes(f))) {
        if (!was) continue;
        const st = open(file, { stored: FORM_STORED }), { s } = st; await s.turns(4);
        opens(s); s.type(at(s), '');
        assert.equal(st.typed.current, false, `REGRESSION: ${file}: an emptied name, which saves nothing, asked about`);
    }
});

test('PD24 Custom fields: a field\'s edit is its object\'s — another tab neither shows it, asks about it, nor is renamed by it', async () => {
    const st = open('salesProcess/CustomFieldsDetail'), { s } = st, tab = (words) => s.press(s.all((n) => n.type === 'div' && typeof n.props.onClick === 'function' && s.textOf(n).startsWith(words))[0]);
    await s.turns(4);
    press(s, '⋯'); item(s, 'Edit');
    tab('Contacts');
    assert.deepEqual([st.typed.current, s.all((n) => n.type === 'input' && n.props.value === 'Primary industry').length], [false, 0], 'REGRESSION: the first contact field drawn as the account field being edited');
    tab('Accounts');
    s.type(holding(s, 'Primary industry'), 'Sector');
    tab('Contacts');
    assert.equal(st.typed.current, true, 'typed, and still there');
    tab('Accounts');
    press(s, 'Save'); await st.press('Save changes');
    const sent = st.puts[0].body.customFieldsByObject;
    assert.deepEqual([sent.Accounts[0].label, sent.Accounts[0].api, sent.Contacts[0].label, sent.Accounts.length], ['Sector', 'account.primary_industry', 'LinkedIn URL', 6]);
    // A row above it deleted: the edit stays on its own field.
    const two = open('salesProcess/CustomFieldsDetail'), t = two.s; await t.turns(4);
    press(t, '⋯', 1); item(t, 'Edit'); t.type(holding(t, 'Renewal month'), 'Renews in');
    press(t, '⋯', 0); item(t, 'Delete'); press(t, 'Save');
    await two.press('Save changes');
    assert.deepEqual(two.puts[0].body.customFieldsByObject.Accounts.slice(0, 2).map((f) => f.label), ['Renews in', 'ARR tier'], 'REGRESSION: the row that moved up renamed');
    // Its type or its Required alone, changed and not saved, is told too.
    for (const change of [(x) => x.type(x.all((n) => n.type === 'select')[0], 'Date'), (x) => tick(x)]) {
        const one = open('salesProcess/CustomFieldsDetail'); await one.s.turns(4);
        press(one.s, '⋯'); item(one.s, 'Edit'); change(one.s);
        assert.equal(one.typed.current, true, 'REGRESSION: a field\'s type or Required changed, lost with no word');
    }
});

test('PD25 what a form opened with is no change: a day after Cancel, a row the server answers with nulls, ticks put back in another order, a form shut on its text', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 22, 9).getTime() });
    const cal = open('company/CompanyCalendarDetail'); await cal.s.turns(6);
    press(cal.s, '+ Add holiday'); cal.s.type(nth(cal.s, 'input', 0, 'number'), '9');
    assert.equal(cal.typed.current, true);
    press(cal.s, 'Cancel'); press(cal.s, '+ Add holiday');
    assert.equal(cal.typed.current, false, 'REGRESSION: the form opened afresh asked about');
    // As dispatch-service-plans answers a plan that names neither.
    const jobTypes = [{ id: 'jt_1', name: 'Repair' }, { id: 'jt_2', name: 'Install' }];
    const plan = open('dispatch/DispatchServicePlansDetail', { stored: { dispatchJobTypes: jobTypes }, get: (url) => (url.includes('service-plans') ? { plans: [{ ...PLAN, description: null, price: null, coveredJobTypes: ['jt_1', 'jt_2'] }] } : null) }), { s } = plan;
    await s.turns(8); named('Gold plan')(s);
    for (let i = 0; i < typable(s).length; i++) {
        const n = typable(s)[i], was = n.props.value ?? '';
        s.type(n, n.props.type === 'number' ? '7' : 'Half'); assert.equal(plan.typed.current, true);
        s.type(typable(s)[i], String(was)); assert.equal(plan.typed.current, false, `REGRESSION: box ${i} emptied again, and asked about`);
    }
    // A price stored '120.00' (Postgres numeric) put back as 120 when its box is left.
    const priced = open('dispatch/DispatchServicePlansDetail', { get: (url) => (url.includes('service-plans') ? { plans: [{ ...PLAN, price: '120.00' }] } : null) }), p = priced.s;
    await p.turns(8); named('Gold plan')(p);
    const price = () => p.one((n) => n.type === 'input' && Number(n.props.value) === 120, 'the price');
    price().props.onBlur({ target: { value: '120.00' } }); p.settle();
    assert.deepEqual([price().props.value, priced.typed.current], [120, false], 'REGRESSION: a price looked at and left asked about');
    p.type(price(), '121'); assert.equal(priced.typed.current, true);
    // A space at the end of a text is none.
    const title = () => p.one((n) => n.type === 'input' && String(n.props.value).startsWith('Gold plan'), 'the name');
    p.type(p.one((n) => n.type === 'input' && String(n.props.value) === '121', 'the price typed'), '120'); price().props.onBlur({ target: { value: '120' } }); p.settle(); p.type(title(), 'Gold plan ');
    assert.equal(priced.typed.current, false, 'REGRESSION: a space typed asked about');
    const chip = () => s.all((n) => typeof n.props.onClick === 'function' && s.textOf(n) === 'Repair')[0];
    s.press(chip()); assert.equal(plan.typed.current, true);
    s.press(chip()); assert.equal(plan.typed.current, false, 'REGRESSION: a type ticked again asked about');
    // As dispatch-vehicles and dispatch-equipment answer one with its fields empty.
    const cars = open('dispatch/DispatchVehiclesDetail', { get: (url) => (url.includes('dispatch-vehicles') ? { vehicles: [{ ...VAN, licensePlate: null, make: null, model: null, notes: null, odometer: null }] } : url.includes('dispatch-equipment') ? { equipment: [{ ...METER, serialNumber: null, assetTag: null, notes: null }] } : null) }), c = cars.s;
    await c.turns(8);
    for (const who of ['Van 1', 'Meter']) {
        named(who)(c); assert.ok(typable(c).length > 3, who);
        for (let i = 0; i < typable(c).length; i++) {
            const n = typable(c)[i], was = n.props.value ?? '';
            c.type(n, n.props.type === 'number' ? '7' : 'Half'); assert.equal(cars.typed.current, true);
            c.type(typable(c)[i], String(was)); assert.equal(cars.typed.current, false, `REGRESSION: ${who}: box ${i} as it opened, and asked about`);
        }
        press(c, 'Cancel');
    }
    const pipe = open('salesProcess/PipelinesDetail'); await pipe.s.turns(4);
    press(pipe.s, '+ New pipeline'); pipe.s.type(box(pipe.s, 'e.g. Partner deals'), 'Half');
    box(pipe.s, 'e.g. Partner deals').props.onKeyDown({ key: 'Escape', defaultPrevented: false, preventDefault() {} }); pipe.s.settle();
    assert.equal(pipe.typed.current, false, 'REGRESSION: a form shut asked about');
});

test('PD26 Approval tiers: Cancel drops the approvers a change of routing asked for', async () => {
    const st = open('quoting/ApprovalTiersDetail', { stored: { approvalRouting: 'person', approvalTiers: [{ id: 't1', label: 'Any', min: 0, max: 100, approverUserId: 'usr_b' }] } }), { s } = st; await s.turns(4);
    const route = (i) => { nth(s, 'input', i, 'radio').props.onChange({ target: { checked: true } }); s.settle(); };
    const asked = () => (s.text().match(/Choose an approver…/g) || []).length;
    assert.equal(asked(), 0);
    route(0); route(1);
    assert.ok(asked() > 0, s.text().slice(0, 600));
    await st.press('Cancel');
    assert.equal(asked(), 0, 'REGRESSION: tiers marked for a choice nobody asked for');
});

// ── One panel's own ──────────────────────────────────────────────────────────────────────────────────────────────────

test('PD13 Lead conversion benchmarks: its title says a change is unsaved; Save only then; Cancel puts the saved rows back', async () => {
    const bench = (source, good) => ({ source, good, avg: 5, poor: 5 });
    const st = open('salesProcess/LeadConversionDetail', { stored: { leadConvBenchmarks: [bench('Web', 30), bench('_default', 20)] } }), { s } = st;
    const chip = () => s.text().includes('● Unsaved changes');
    assert.deepEqual([chip(), s.button('Save benchmarks').props.disabled], [false, true], 'nothing changed: nothing to save');
    s.type(nth(s, 'input', 0, 'number'), '44');
    assert.deepEqual([chip(), !!s.button('Save benchmarks').props.disabled], [true, false], 'REGRESSION: a change not said');
    await st.press('Cancel');
    assert.deepEqual([chip(), nth(s, 'input', 0, 'number').props.value, st.dirty], [false, 30, false]);
    s.type(nth(s, 'input', 0, 'number'), '45'); await st.press('Save benchmarks');
    await landed(st);
    assert.deepEqual([chip(), s.button('Save benchmarks').props.disabled, st.puts[0].body.leadConvBenchmarks[0].good], [false, true, 45]);
});

const STALE = (key) => ({ error: 'These settings changed since this page loaded. Reload the page to see the latest, then make your change again.', code: 'stale', stale: [key] });
test('PD14 Features: a key being removed is never asked for again, and stays marked; one typed is asked for and never kept', async () => {
    const { PANEL_CHANGED, PANEL_CHANGED_KEY } = await import('../src/utils/settingsRevs.js');
    const run = async (change, takes) => { const st = open('data/FeaturesDetail', { takes }); await st.s.turns(6); change(st.s); await st.press('Save changes'); await st.answer(409, STALE('anthropicApiKey')); return st; };
    const remove = (s) => press(s, 'Remove key'), type = (s) => s.type(nth(s, 'input', 0, 'password'), 'sk-ant-new');
    assert.deepEqual((await run(remove, true)).took, [PANEL_CHANGED], 'REGRESSION: "Enter the API key again." to an Admin removing it');
    assert.deepEqual((await run(type, true)).took, [PANEL_CHANGED_KEY]);
    const removed = await run(remove, false);
    assert.equal(removed.puts[0].body.anthropicApiKey, null);
    assert.ok(removed.s.text().includes('Key will be removed on save') && !removed.s.text().includes('Enter the API key again'), 'REGRESSION: the removal dropped, the page still reading unsaved');
    const typed = await run(type, false);
    assert.ok(typed.s.text().includes('Enter the API key again.'));
    assert.equal(nth(typed.s, 'input', 0, 'password').props.value, '');
});

test('PD15 a save answered 200 with no body has landed: nothing is said against it', async () => {
    const st = open('data/FeaturesDetail'), { s } = st;
    await s.turns(6);
    st.edit(); await st.press('Save changes');
    await st.answer(200, null);
    assert.deepEqual([st.dirty, st.thrown, /Failed to save|may have been/.test(s.text())], [false, [], false], 'REGRESSION: a landed save said to have failed');
});

test('PD16 a panel\'s words for a failure: a refusal the server\'s, an unproven answer and an error the runtime raised may-have, never the runtime\'s own', () => {
    const { settingsSaid, keptAfterCancel, maybeSettingsError } = app(), not = (e) => `Not saved — ${e.message}`;
    const MAYBE = 'The settings may have been saved — reload the page to see whether they were: ';
    assert.equal(settingsSaid(maybeSettingsError('The server returned 502.'), not), `${MAYBE}The server returned 502.`);
    assert.equal(settingsSaid(Object.assign(new Error('Too long.'), { unknown: false })), 'Too long.');
    assert.equal(settingsSaid(new Error('Keep one type.'), not), 'Not saved — Keep one type.', 'a panel\'s own refusal');
    for (const [e, words] of [[new TypeError("Cannot read properties of null (reading 'revs')"), 'The server could not be reached.'], [new SyntaxError('Unexpected token <'), 'Its answer could not be read.']]) {
        const said = settingsSaid(e, not);
        assert.ok(said.startsWith(MAYBE) && !said.includes(e.message), said);
        assert.ok(said.endsWith(words) || said.length > MAYBE.length, said);
        assert.equal(keptAfterCancel(said), said);
    }
    assert.deepEqual([keptAfterCancel('Too long.'), keptAfterCancel(''), keptAfterCancel(undefined)], ['', '', '']);
});

test('PD17 a team or territory window whose page breaks after its save landed says it may have been saved, never the runtime\'s words', async () => {
    for (const [file, opens, placeholder, save, said] of [['people/TeamsDetail', 'New team', 'e.g. SMB West', 'Create team', 'The team'], ['people/TerritoriesDetail', 'New territory', 'e.g. NAM West', 'Save', 'The territory']]) {
        const st = open(file), { s } = st;
        await s.turns(6);
        press(s, opens); s.type(box(s, placeholder), 'West');
        await st.press(save);
        assert.equal(st.puts.length, 1, file);
        st.breaks = true;
        await landed(st);
        const text = s.text();
        assert.ok(text.includes(`${said} may have been saved`) && !text.includes('Cannot read'), `REGRESSION: ${file}: ${text.slice(-400)}`);
        assert.equal(box(s, placeholder).props.value, 'West', 'the window stays, what was typed in it');
    }
});

test('PD18 a new pipeline refused keeps the form and its question; landed, there is none', async () => {
    const st = open('salesProcess/PipelinesDetail'), { s } = st;
    await s.turns(6);
    press(s, '+ New pipeline'); s.type(box(s, 'e.g. Partner deals'), 'Partners');
    await st.press('Create');
    await st.answer(400, { error: 'That name is taken.' });
    assert.ok(s.text().includes('That name is taken.'));
    assert.equal(st.typed.current, true);
    await st.press('Create');
    await landed(st);
    assert.equal(st.typed.current, false, 'REGRESSION: asked about a pipeline already made');
});

test('PD19 one record\'s form opened after another\'s is measured by its own record', async () => {
    const st = open('dispatch/DispatchVehiclesDetail', { get: fleet }), { s } = st;
    await s.turns(8);
    named('Van 1')(s); s.type(holding(s, 'Van 1'), 'Half');
    assert.equal(st.typed.current, true);
    press(s, 'Cancel'); press(s, '+ Add vehicle');
    assert.equal(st.typed.current, false, 'REGRESSION: a new form nobody typed in asked about');
    named('Van 1')(s);
    assert.equal(st.typed.current, false);
});
