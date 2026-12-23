// §0.170 (Jeff: "go with your recommendation", on "save buttons") — no
// app-wide autosave: each screen saves the keys it owns, by its Save button or
// as one action; the app's copy follows a save that landed; leaving a page
// with unsaved edits asks first; the server keeps the defaults.
//
// What the autosave was (useSettings, until §0.170): a PUT of the WHOLE
// settings object on any change — every key as it was at sign-in. It put back
// whatever had been saved since by a screen with its own copy (Connected Apps,
// field visibility) or by the server (integration requests, the nightly
// lead-scoring model); every screen's save went out twice, as two audit rows
// listing the first 20 keys; and its one useful act — writing a new workspace's
// defaults — happened only through it.
//
// Run here: the REAL defaults module. Scanned: the hook, the server, the panels,
// App's guard and the Sales Manager page — tests/integration/settings-defaults
// .itest.mjs proves the server half against the database; the harness runs
// unit suites only, so each rule is pinned here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_SETTINGS, SEEDED_KEYS, settingsSeeds } from '../src/utils/settingsDefaults.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const code = (src) => src.split(/\r?\n/).filter((l) => !l.trim().startsWith('//')).join('\n');
const between = (s, start, end) => {
    const a = s.indexOf(start);
    assert.ok(a >= 0, `missing: ${start}`);
    const b = s.indexOf(end, a + start.length);
    assert.ok(b > a, `no end after: ${start}`);
    return s.slice(a, b + end.length);
};
const count = (s, needle) => s.split(needle).length - 1;
const before = (s, first, second, why) => {
    const a = s.indexOf(first), b = s.indexOf(second);
    assert.ok(a >= 0, `missing: ${first}`);
    assert.ok(b >= 0, `missing: ${second}`);
    assert.ok(a < b, why);
};

// ── the defaults, run ──────────────────────────────────────────────────────

test('settingsSeeds: the defaults that are something, a fresh copy each time', () => {
    const seeds = settingsSeeds();
    assert.deepEqual(Object.keys(seeds).sort(), [...SEEDED_KEYS].sort());
    for (const k of SEEDED_KEYS) assert.deepEqual(seeds[k], DEFAULT_SETTINGS[k], k);
    assert.deepEqual(seeds.pipelines.map((p) => p.name), ['New Business']);
    assert.equal(seeds.quotaData.commissionTiers.length, 4);
    seeds.pipelines.push({ id: 'x' });
    seeds.quotaData.commissionTiers[0].rate = 99;
    assert.equal(DEFAULT_SETTINGS.pipelines.length, 1, 'a copy — a workspace\'s edit never reaches the defaults');
    assert.equal(DEFAULT_SETTINGS.quotaData.commissionTiers[0].rate, 5);
    assert.notEqual(settingsSeeds().pipelines, settingsSeeds().pipelines, 'fresh each call');
});

test('the seeded keys: none the server defaults to empty or off anyway, none it does not store in extra', () => {
    for (const k of SEEDED_KEYS) {
        const v = DEFAULT_SETTINGS[k];
        const empty = v === false || v === '' || (Array.isArray(v) && v.length === 0);
        assert.ok(!empty, `${k}: its default is the server's own fallback`);
    }
    for (const k of ['users', 'fiscalYearStart', 'taskTypes', 'verticalMarkets', 'fieldVisibility', 'priceBookConfig']) {
        assert.ok(!SEEDED_KEYS.includes(k), `${k} is not an extra key the server seeds`);
    }
});

test('one copy of the defaults: the hook imports them and keeps none of its own', () => {
    const hook = code(read('src/hooks/useSettings.js'));
    // And the load's projection of a read (state §0.225 — settingsAsLoaded, which a take-latest shares).
    assert.ok(hook.includes("import { DEFAULT_SETTINGS, settingsAsLoaded } from '../utils/settingsDefaults.js';"));
    assert.ok(!/const DEFAULT_SETTINGS\s*=/.test(hook));
});

// ── the server keeps them ──────────────────────────────────────────────────

test('the settings GET: a key never saved reads as the shared default; one saved, even as null, is the workspace\'s', () => {
    const s = code(read('netlify/functions/settings.mjs'));
    assert.ok(s.includes("import { settingsSeeds, DEFAULT_SETTINGS } from '../../src/utils/settingsDefaults.js';"));
    const get = between(s, "if (event.httpMethod === 'GET') {", '}})};');
    assert.ok(get.includes('const ex = { ...settingsSeeds(), ...(row.extra || {}) };'), 'the stored extra over the seeds');
    assert.ok(get.includes('const saved = (k) => !!row.extra && k in row.extra;'));
    for (const k of ['quotaData', 'pipelines', 'kpiConfig', 'companyProfile']) {
        assert.ok(new RegExp(`${k}:\\s+ex\\.${k}\\s+\\|\\| null,`).test(get), `${k} through the seeds`);
    }
    assert.ok(/dispatchLicenses:\s+ex\.dispatchLicenses\s+\|\| DEFAULT_SETTINGS\.dispatchLicenses,/.test(get));
    // The org's time-off types through the one rule the link check reads too (state §0.322), over the same default list.
    assert.ok(/dispatchBlockTypes:\s+blockTypesOf\(ex\),/.test(get), 'one list of block types, not a second literal');
    assert.ok(read('src/utils/blockTypes.js').includes('|| DEFAULT_SETTINGS.dispatchBlockTypes;'), 'the default list, read where the rule is');
    assert.ok(get.includes("funnelStages:     saved('funnelStages') ? (row.extra.funnelStages || row.stages || []) : (row.stages?.length ? row.stages : ex.funnelStages),"),
        'stages: an older row\'s column first');
    assert.ok(get.includes("painPoints:       saved('painPoints') ? (row.extra.painPoints || row.painPoints || []) : (row.painPoints?.length ? row.painPoints : ex.painPoints),"));
});

test('the settings PUT: a seeded key it is not sent keeps what is stored, or the default if nothing is', () => {
    const s = code(read('netlify/functions/settings.mjs'));
    const put = between(s, "if (event.httpMethod === 'PUT') {", 'anthropicApiKey:  encryptedApiKey,');
    assert.ok(put.includes('const base = { ...settingsSeeds(), ...existingExtra };'));
    for (const k of ['quotaData', 'pipelines', 'kpiConfig', 'companyProfile', 'funnelStages', 'dispatchLicenses', 'dispatchBlockTypes', 'painPoints']) {
        assert.ok(new RegExp(`${k}:\\s+'${k}'\\s+in data \\? \\(data\\.${k}\\s+\\|\\| (null|\\[\\])\\)\\s*: base\\.${k}\\s+\\|\\| (null|\\[\\]),`).test(put), `${k} falls back through base`);
        assert.ok(!put.includes(`: existingExtra.${k} `), `${k} no longer reads the stored extra alone`);
    }
    assert.ok(/verticalMarkets: 'verticalMarkets' in data \? \(data\.verticalMarkets \|\| \[\]\)\s+: \(existing\[0\]\?\.verticalMarkets \?\? DEFAULT_SETTINGS\.verticalMarkets\),/.test(s),
        'a new row takes the default markets');
});

// ── the app's copy follows the save ────────────────────────────────────────

// Each send names the tokens its panel opened with (`opened`, from usePanelRevs), and the tokens a landed save
// answered are merged straight after the copy is set (`landed(answer)`) — else the panel's next save is refused
// against itself (state §0.226).
const AFTER_SAVE = [
    ['salesProcess/CustomerTypesDetail.jsx',    'putSettings({ customerTypeTiers: tiers }, opened)',  'setSettings(prev => ({ ...prev, customerTypeTiers: tiers }));'],
    ['salesProcess/AccountSegmentsDetail.jsx',  'putSettings({ accountSegmentTiers: tiers }, opened)', 'setSettings(prev => ({ ...prev, accountSegmentTiers: tiers }));'],
    ['salesProcess/IndustriesDetail.jsx',       'putSettings({ industries }, opened)',                'setSettings(prev => ({ ...prev, industries }));'],
    ['salesProcess/FunnelStagesDetail.jsx',     'putSettings({ funnelStages: stages }, opened)',      'setSettings(prev => ({ ...prev, funnelStages: kept }));'],
    ['salesProcess/KPIThresholdsDetail.jsx',    'putSettings({ kpiThresholds: rows }, opened)',       'setSettings(prev => ({ ...prev, kpiThresholds: rows }));'],
    ['salesProcess/CustomFieldsDetail.jsx',     'putSettings({ customFieldsByObject: fields }, opened)', 'setSettings(prev => ({ ...prev, customFieldsByObject: fields }));'],
    ['salesProcess/PainPointsDetail.jsx',       'putSettings({ painPoints: groups }, opened)',        'setSettings(prev => ({ ...prev, painPoints: groups }));'],
    ['salesProcess/FlatListDetail.jsx',         'putSettings({ [settingsKey]: items }, opened)',      'setSettings(prev => ({ ...prev, [settingsKey]: items }));'],
    ['salesProcess/BuyerPersonasDetail.jsx',    'putSettings({ buyerPersonas: personas }, opened)',   'setSettings(prev => ({ ...prev, buyerPersonas: personas }));'],
    ['salesProcess/LeadConversionDetail.jsx',   'putSettings({ leadConvBenchmarks: rows }, opened)',  'setSettings(prev => ({ ...prev, leadConvBenchmarks: rows }));'],
    ['salesProcess/LeadScoringDetail.jsx',      'putSettings({ leadScoring: cfg }, opened)',          'setSettings(prev => ({ ...prev, leadScoring: cfg }));'],
    ['salesProcess/LeadVisibilityDetail.jsx',   'putSettings(patch, opened)',                         'setSettings(prev => ({ ...prev, ...patch }));'],
    ['salesProcess/LeadRoutingDetail.jsx',      'putSettings(patch, opened)',                         'setSettings(prev => ({ ...prev, ...patch }));'],
    ['company/CompanyProfileDetail.jsx',        'putSettings(patch, opened)',                         'setSettings(prev => ({ ...prev, ...patch }));'],
    ['company/FiscalYearDetail.jsx',            'putSettings(payload, opened)',                       'setSettings(prev => ({ ...prev, ...payload }));'],   // only what changed (state §0.203)
    // Moved in §0.324: the levels stored as names, the templates as the server carried them (tests/license-levels.test.mjs).
    ['dispatch/DispatchSkillsDetail.jsx',       'putSettings(payload, opened)',                       'setSettings(prev => ({ ...prev, ...payload, dispatchLicenses: levels, ...(renames.length ? { dispatchJobTemplates: templatesWithRenames(prev?.dispatchJobTemplates, renames) } : {}) }));'],
    ['dispatch/DispatchCrewsDetail.jsx',        'putSettings({ dispatchCrews: crews }, opened)',      'setSettings(prev => ({ ...prev, dispatchCrews: crews }));'],
    ['dispatch/DispatchJobTemplatesDetail.jsx', 'putSettings({ dispatchJobTemplates: clean }, opened)', 'setSettings(prev => ({ ...prev, dispatchJobTemplates: clean }));'],
    ['dispatch/DispatchCustomerNotificationsDetail.jsx', 'putSettings(payload, opened)',              'setSettings(prev => ({ ...prev, ...payload }));'],
    ['dispatch/DispatchPropertyTypesDetail.jsx', 'putSettings({ dispatchPropertyTypes: clean }, opened)', 'setSettings(s => ({ ...s, dispatchPropertyTypes: clean }));'],
    ['quoting/QuoteTemplatesDetail.jsx',        'putSettings({ quoteTemplates:templates, quoteDefaults:defaults, quoteBoilerplate:boilerplate }, opened)',
                                                'setSettings(prev => ({ ...prev, quoteTemplates:templates, quoteDefaults:defaults, quoteBoilerplate:boilerplate }));'],
];

test('every settings screen changes the app\'s copy only once its save has landed — never before, never a snapshot put back', () => {
    for (const [f, save, mirror] of AFTER_SAVE) {
        const s = code(read('src/Tabs/settings/' + f));
        assert.equal(count(s, mirror), 1, `${f}: the copy is set once`);
        before(s, 'await ' + save, mirror, `${f}: after the save, inside the try — a refused save showed in the app anyway`);
        assert.ok(!/let snapshot;|setSettings\(snapshot\)/.test(s), `${f}: no snapshot to put back`);
        assert.equal(count(s, 'landed(answer);'), 1, `${f}: the tokens the save answered are merged once`);
        before(s, mirror, 'landed(answer);', `${f}: the tokens the save answered follow the copy — its next save names them (state §0.226)`);
    }
});

// Fields & security mirrored what it saved until §0.171, when its grid — a
// control that hid nothing — became a page that says per-field rules are not
// available. It saves nothing now; tests/honest-panels.test.mjs pins that.

// ── the leave guard ────────────────────────────────────────────────────────

const WIRED = [
    ['salesProcess/CustomerTypesDetail.jsx', 'customer-types'],
    ['salesProcess/AccountSegmentsDetail.jsx', 'account-segments'],
    ['salesProcess/IndustriesDetail.jsx', 'industries'],
    ['salesProcess/LeadScoringDetail.jsx', 'lead-scoring'],
    ['salesProcess/LeadVisibilityDetail.jsx', 'lead-visibility'],
    ['salesProcess/LeadRoutingDetail.jsx', 'lead-routing'],
    ['salesProcess/LeadConversionDetail.jsx', 'lead-conv-benchmarks'],
    ['quoting/QuoteTemplatesDetail.jsx', 'quote-templates'],
    ['quoting/ApprovalTiersDetail.jsx', 'approval-tiers'],
];
// (Fields & security was wired in §0.170 and left in §0.171: it saves nothing.)

test('the screens §0.170 wired hand the leave guard their unsaved state and a save that throws when it does not save', () => {
    const av = code(read('src/Tabs/AdminView.jsx'));
    for (const [f, id] of WIRED) {
        const s = code(read('src/Tabs/settings/' + f));
        assert.ok(s.includes('React.useEffect(() => { if (setSettingsDirty) setSettingsDirty(dirty); return () => { if (setSettingsDirty) setSettingsDirty(false); }; }, [dirty]);'), `${f}: the dirty flag`);
        assert.ok(s.includes('useRegisterSave(settingsSaveRef, dirty, handleSave);'), `${f}: the save`);
        assert.ok(/throw e;/.test(between(s, 'const handleSave', 'useRegisterSave(')), `${f}: a failed save throws — the guard must not move on`);
        const mount = av.split('\n').find((l) => l.includes(`if (id === '${id}')`) && l.includes('return <'));
        assert.ok(mount && mount.includes('setSettingsDirty={setSettingsDirty} settingsSaveRef={settingsSaveRef}'), `AdminView hands ${id} the flag and the slot`);
    }
    for (const id of ['competitors', 'reasons-won', 'reasons-lost']) {
        const mount = av.split('\n').find((l) => l.includes(`if (id === '${id}')`));
        assert.ok(mount.includes('setSettingsDirty={setSettingsDirty} settingsSaveRef={settingsSaveRef}'), `${id}: the panel had the guard code; AdminView never passed it the props`);
    }
    const lc = code(read('src/Tabs/settings/salesProcess/LeadConversionDetail.jsx'));
    assert.ok(lc.includes('const [dirty, setDirty] = useState(false);'), 'Lead conversion knows it has unsaved edits');
    assert.equal(count(lc, 'setDirty(true);'), 4, 'each edit, add, remove and reset');
});

test('a refusal on the guard\'s path throws, not returns: Approval tiers and KPI thresholds', () => {
    const at = code(read('src/Tabs/settings/quoting/ApprovalTiersDetail.jsx'));
    const refusal = between(at, "if (mode === 'person' && tiers.some(t => needsChoice.has(t.id) && !t.approverUserId)) {", 'throw e;');
    assert.ok(!refusal.includes('return;'));
    const kpi = code(read('src/Tabs/settings/salesProcess/KPIThresholdsDetail.jsx'));
    assert.ok(!kpi.includes('if (hasErrors) return;'), 'a silent return let the guard move on, the invalid edits lost');
    assert.ok(/if \(hasErrors\) \{\s*throw refuse\('Fix the highlighted thresholds before saving\.'\);/.test(kpi));
});

test('one dialog: the shared LeaveGuardModal, in AdminView and App', () => {
    const av = code(read('src/Tabs/AdminView.jsx'));
    assert.ok(av.includes("import { LeaveGuardModal } from './settings/shared/LeaveGuardModal.jsx';"));
    assert.ok(!/const LeaveGuardModal\s*=/.test(av), 'no copy of its own');
    const app = code(read('src/App.jsx'));
    assert.ok(app.includes("import { LeaveGuardModal } from './Tabs/settings/shared/LeaveGuardModal.jsx';"));
    assert.ok(/<LeaveGuardModal saving=\{navGuardSaving\} failed=\{navGuardFailed \|\| \(!navGuardSaving && guardNote\)\}\s+canSave=\{!!settingsSaveRef\.current\} unsaved=\{leavesWork\(settingsDirtyRef, settingsTypedRef\)\}/.test(app));
});

test('every way out of a tab asks first on a page with unsaved edits — the guard nothing called is wired', () => {
    const app = code(read('src/App.jsx'));
    assert.ok(!app.includes('handleNavClick'), 'the uncalled guard is gone');
    // Repointed in §0.368 (A1): a move may carry the Viewing slice (pendingMoveOf), held while the guard asks, taken by arrive.
    const nav = between(app, 'const navigateTo = React.useCallback((tab, opts) => {', '}, [activeTab, arrive]);');
    assert.ok(nav.includes("if ((activeTab === 'settings' || activeTab === 'salesManager' || activeTab === 'quotes') && leavesWork(settingsDirtyRef, settingsTypedRef) && tab !== activeTab) {"), 'Settings, the Sales Manager page and Quotes (§0.441)');
    assert.ok(nav.includes('return false;') && nav.includes('return true;'));
    assert.ok(nav.includes('setPendingNavTab(move);') && nav.includes('arrive(move);'), 'the move held while the guard asks, else taken at once');
    assert.ok(app.includes('navigateToRef.current = navigateTo;'));
    assert.ok(app.includes('activeTab, setActiveTab: navigateTo,'), 'the context hands every consumer the guarded switch — the header\'s tabs, search, in-page links');
    for (const tab of ['home', 'pipeline', 'tasks', 'accounts', 'contacts', 'leads', 'quotes', 'dispatch', 'documents', 'reports', 'salesManager', 'settings']) {
        assert.ok(app.includes(`onClick={() => navigateTo('${tab}')}`), `the nav's ${tab}`);
        assert.ok(!app.includes(`onClick={() => setActiveTab('${tab}')}`), `${tab}: no unguarded nav button`);
    }
    for (const tab of ['home', 'pipeline', 'tasks', 'accounts', 'contacts', 'leads', 'quotes', 'reports']) {
        assert.ok(app.includes(`e.preventDefault(); navigateToRef.current('${tab}'); break;`), `the shortcut to ${tab}`);
    }
    assert.ok(app.includes("if (navigateToRef.current('pipeline')) setTimeout(() => { if (!stillOrg(askedOrg)) return; setNewDealSeed(sliceSeedOf(sliceNowRef.current.rep, { kind: 'deal', tab: 'pipeline' })); setEditingOpp(null); setShowModal(true); }, 100);"),
        'the new deal opens only once the pipeline is open — not over the dialog — and only in the org it was asked in (§0.175)');
    const save = between(app, 'const navGuardSave = React.useCallback(async () => {', '}, [pendingNavTab, arrive]);');
    // Moved in §0.264 (the unknown-save rule, Part 5): a save whose answer proved nothing (`unknown: true`) keeps the
    // dialog too, marked 'unknown' — LeaveGuardModal says it may have gone through.
    assert.ok(/try \{\s*await save\(\);\s*\} catch \(e\) \{\s*if \(!stillOrg\(askedOrg\)\) return;\s*setNavGuardSaving\(false\);\s*setNavGuardFailed\(guardFailureOf\(e\)\);\s*return;/.test(save),
        'a save that throws keeps the dialog — one refused as stale, the latest taken, says so (state §0.226 — J-B11); one whose answer proved nothing says it may have saved (state §0.264)');
});

// ── the Sales Manager's Administration page ────────────────────────────────

test('Sales Manager: quotas, the commission plan and the SPIFF board are drafts until their card\'s Save', () => {
    const s = code(read('src/Tabs/SalesManagerTab.jsx'));
    assert.ok(!/onBlur=\{[^}]*save(Tiers|Spiffs)/.test(s) && !/commit(Tiers|Spiffs|Annual)|applyTiers|applySpiffs/.test(s), 'nothing saves on blur or as typed');
    const row = between(s, 'function QuotaRow(', '\n}\n');
    assert.ok(!/updateRepField|dbFetch|onBlur/.test(row), 'a quota input saves nothing');
    assert.ok(s.includes('    const rowOf = (u) => quotaDraftRow(u, planYear, breakdown, quotaDrafts[u.id]);'), 'a row shows the draft, else the year\'s plan (state §0.203)');
    for (const [label, save, cancel] of [['Save quotas', 'saveQuotas', 'cancelQuotas'], ['Save plan', 'saveCommission', 'cancelCommission'], ['Save SPIFFs', 'saveSpiffBoard', 'cancelSpiffBoard']]) {
        assert.ok(s.includes(`<DraftActions label="${label}" busy={busy} onSave={${save}} onCancel={${cancel}}/>`), label);
    }
    assert.ok(s.includes("{canEditIncentives && <button onClick={()=>editSpiffs([...spiffList,{id:'spiff_'+Date.now(),name:'',amount:'',type:'flat',condition:'',active:true}])}"),
        '"+ Add SPIFF" adds to the draft — it put a blank, active $0 SPIFF live');
    assert.ok(s.includes("if (spiffsDraft.some(sp => !String(sp.name || '').trim())) throw refuseCard('spiffs', 'give every SPIFF a name.');"), 'a SPIFF goes live only with a name');
    assert.ok(s.includes('            if (check) throw refuseCard(\'quotas\', quotaRefusal(rep.name, planYear, check, quotaBreakdown));'),
        'whole dollars that add up to the year — refused before anything is saved (state §0.203)');
});

test('Sales Manager: the drafts are the page\'s — kept across sub-tabs, dropped on an org switch, saved by the leave guard', () => {
    const s = code(read('src/Tabs/SalesManagerTab.jsx'));
    const page = s.slice(s.indexOf('export default function SalesManagerTab'));
    assert.ok(page.includes('const [quotaDrafts, setQuotaDrafts] = useState({});'));
    assert.ok(page.includes('useEffect(() => { setQuotaDrafts({}); setTiersDraft(null); setSpiffsDraft(null); setCardWords({}); setSaveState({ status: \'idle\', msg: \'\' }); setSaid([]); }, [activeOrgId]);'),
        'one org\'s drafts never go out with the next org\'s token');
    assert.ok(page.includes('useRegisterSave(settingsSaveRef, adminDirty, saveAdminDrafts);'));
    assert.ok(page.includes("useEffect(() => { if (setSettingsDirty) setSettingsDirty(adminDirty); return () => { if (setSettingsDirty) setSettingsDirty(false); }; }, [adminDirty]);"));
    const all = between(page, 'const saveAdminDrafts = async () => {', '};');
    assert.ok(all.includes('await saveQuotas();') && all.includes('await saveCommission();') && all.includes('await saveSpiffBoard();'));
    assert.ok(/const how = await saveExtra\(\{ quotaData \}, 'commission tiers'\);\s*if \(how !== true\) throw notSaved\(/.test(page), 'a refused save throws');
    // Moved in §0.249 (the refusal sweep, Part 12): the refusal read inside the ok check, its words with their ref.
    // Moved in §0.249 (review fixes, last pass, F4): the server's own refusal (ownRefusal) refused, any other answer "may have been saved".
    assert.ok(page.includes("            throw ownRefusal(res.status, refused) ? refuse(refusalWords(res, refused)) : unsure(`The quotas may have been saved — reload the page to see whether they were: ${refusalWords(res, refused)}`);"), 'a refused quota save throws');
});

test('Sales Manager: a rep is read from state, not out of a state updater — the save was skipped when React ran it later', () => {
    const s = code(read('src/Tabs/SalesManagerTab.jsx'));
    const upd = between(s, 'const sendForecastCall = async (askedOrg, userId, quarter, patch) => {', 'return true;');   // moved in §0.371 (one sender)
    assert.ok(upd.includes('const rep = (settings.users || []).find(u => u.id === userId);'));
    assert.ok(!/let updatedUser|updatedUser = updatedUsers/.test(s), 'no value smuggled out of an updater');
    before(upd, 'const answer = await res.json().catch(() => null);', 'setSettings(prev =>', 'the copy follows the save');
    assert.ok(!upd.includes('...rep'), "REGRESSION: a forecast call re-sends the rep's whole cached row (state §0.205)");
    assert.ok(!s.includes('setAllQuotaMode'), 'the Annual / Quarterly switch is gone: a plan per fiscal year, one checked save (state §0.203)');
});

// ── one word for saving ────────────────────────────────────────────────────

test('the record forms say Save, not Update', () => {
    const opp = read('src/components/modals/OpportunityModal.jsx');
    assert.equal(count(opp, '>Update<'), 0);
    assert.equal(count(opp, "opportunity ? 'Update'"), 0);
    assert.equal(count(opp, "onClick={() => onUpdate && onUpdate()}>Save</PrimaryBtn>"), 3, 'the three detail tabs submit the deal');
    assert.ok(opp.includes("{saving ? 'Saving…' : opportunity ? 'Save' : 'Create'}"));
    assert.ok(read('src/components/modals/UserModal.jsx').includes("{saving ? 'Saving…' : 'Create'}"));
});
