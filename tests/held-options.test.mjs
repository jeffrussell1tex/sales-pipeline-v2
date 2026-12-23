// tests/held-options.test.mjs
//
// A value a select holds that its list leaves out is drawn as itself, DISABLED — seen, never picked anew (state §0.320;
// OPEN_ITEMS §4.4 "Dispatch's escape options for a stale value are enabled where guide §18b24.3 says disabled" — Jeff,
// 2 Dec: "Grey them out"; guide §16, §18b24.3, §18b101 rule 4). The role selects and §0.209's Linked CRM account drew
// theirs disabled; Dispatch's customer type, service plan, preferred technician and technician login, a crew's default
// vehicle, a job template's required vehicle, a service plan's visit template, the Price Book's product type, the
// Approval tiers' former approver and the Automations' Assign-to by name drew theirs as live choices. An untouched Save
// keeps the stored value either way (react-dom matches a controlled select's value before it looks at `disabled` —
// §0.209 stands on it): what changes is the open list.
//
// The customer type's escape option was never drawn: propertyTypesFor lists a type still on a customer as one of the
// types (`unlisted: true`), so the select's own test found it there, while the options leave it out — React then shows
// the first type (guide §16's bug). Its test now asks only the types the select lists. The job template's Required
// vehicle asked its test lower-cased and matched its value as stored — a stored "Van" drew neither (the review): the
// select now reads its value lower-cased, as its test and the fleet's options do.
//
// THE GUARD: every option drawn under a condition (`&&`, `||`, `?`, `:`, a fragment), kept in a name, or returned (`=`,
// `=>`, `return`) — or drawn straight after one such option or inside such an <optgroup> — and not one of a list's mapped
// options (keyed, straight after `=>` or `return` inside a `.map(`), carries a bare `disabled` attribute — unless named in
// CHOICES, as many times as it is drawn, with why it is a real choice. Comments are read as blanks. What a scan of tags
// cannot see: a held value built as DATA and drawn through a list's map. Two are greyed and RUN below (the Approval tiers'
// former approver, the Automations' Assign-to by name), and since §0.443 the two that were left live: an inactive service
// plan or technician a customer holds, drawn "(inactive)" among the active ones (RUN in tests/held-dispatch.test.mjs).
//
// This file keeps the options themselves: that an escape option is disabled, and each of §0.320's runs. That EVERY select of
// src draws what it holds — one with no escape option at all among them (guide §16's first bug), which a scan of options cannot
// see — is tests/held-selects.test.mjs, since §0.443: a select stands in HeldSelect (src/components/ui/HeldSelect.jsx), whose
// one held option is drawn there, or in a ledger there that is run. HELD below shrinks as a select moves to HeldSelect.
//
// §0.321 (OPEN_ITEMS, Left by §0.320 (a) — the four of those that WROTE what they misread): New Job's Min License
// started every job at 'Journeyman' with no None, so where the org's list has no Journeyman it showed the first level
// and sent 'Journeyman' (Jeff, 2 Dec: "None" — a job starts with no minimum, as the job editor's); time off with no
// types defined sent 'pto' under "No types defined" (now refused in words, as Settings says); the task rail's
// completion showed the org's first type for a task whose type the list lacks while its notes logged the task's own;
// and a territory's Assign owner showed "— Unassigned —" for an owner not on the roster, and its untouched Save wrote
// 'Unassigned' over the owner's name and status. Each now draws what it holds, disabled — RUN below. Its review found two
// more of the same: the task form's Type showed "— Select type —" for a task QuickLogFab's + Add Task opens as
// 'Follow-up', and the activity rail's Type showed 'Call' for one a lead card's Schedule opens as 'Schedule' — each
// saved the type unseen. And a territory owner held by their Clerk id is read as that member on the page, in the select
// and in the press, as TeamsDetail's Manager is (state §0.222).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { assigneeOptions } from '../src/utils/automationEvents.js';
import { propertyTypesOf } from '../src/utils/propertyTypes.js';
import { newJobBody } from '../src/utils/newJobBody.js';
import { jobStatusLabel } from '../src/utils/jobChanges.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const SRC = fileURLToPath(new URL('src/', ROOT));
const walk = (d) => readdirSync(d, { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : /\.jsx?$/.test(e.name) ? [join(d, e.name)] : []);

// Options drawn under a condition that are a real choice, not a held value — each with how many times its file draws it
// so, and why. A new one of the same tag is not covered by its name: the count says so.
const CHOICES = new Map([
    ['src/Tabs/DispatchTab.jsx <option value="">', { n: 1, why: "time off with no block types defined: the select's one option, standing for none — a Save on it is refused in words (§0.321; it sent 'pto')" }],
    ['src/Tabs/settings/quoting/ApprovalTiersDetail.jsx <option value={NONE}>', { n: 1, why: "'No approval needed' — offered where a tier may need none, a value to pick" }],
    ['src/components/ui/OwnerSelect.jsx <option value="">', { n: 1, why: "the owner pickers' offered none (Unassigned / Me) — drawn only where the screen hands its words, a value to pick (state §0.366)" }],
]);

// Every held-value option the app draws as a tag, by file and opening tag — a new one joins this list, a removed one leaves it.
const HELD = [
    "src/Tabs/SalesManagerTab.jsx <option value={spiff.type ?? ''} disabled>",   // a SPIFF's type off the three, or none (§0.409)
    // the owner pickers (state §0.366): a value of '' where no none is offered draws a disabled placeholder (CRITIQUE A1),
    // and an owner the options leave out is drawn as itself (§0.320)
    'src/components/ui/OwnerSelect.jsx <option value="" disabled>',
    'src/components/ui/HeldSelect.jsx <option value={v} disabled>',   // the shared select: every value its own options lack (§0.443)
    'src/components/ui/OwnerSelect.jsx <option value={held.value} disabled>',
    'src/components/modals/OpportunityModal.jsx <option value={held} disabled>',   // why it was lost, why it was won (§0.372)
    'src/components/modals/OpportunityModal.jsx <option value={held} disabled>',
    'src/Tabs/DispatchTab.jsx <option value={draft.accountId} disabled>',
    'src/Tabs/DispatchTab.jsx <option value={draft.customerType} disabled>',
    'src/Tabs/DispatchTab.jsx <option value={draft.servicePlanId} disabled>',
    'src/Tabs/DispatchTab.jsx <option value={draft.trade} disabled>',
    'src/Tabs/DispatchTab.jsx <option value="__held__" disabled>',
    'src/Tabs/AccountsTab.jsx <option value={owner} disabled>',   // an Owner off the choices: a member who owns none here now, an id no member holds (§0.356)
    'src/Tabs/AccountsTab.jsx <option value={assignRep} disabled>',   // an Assign Rep no account holds now (§0.356)
    'src/Tabs/PipelineTab.jsx <option value={draftRep} disabled>',   // a saved view's rep no member holds, or a member off the choices (§0.355)
    'src/Tabs/PipelineTab.jsx <option value={draftStage} disabled>',   // a saved view's stage the org no longer has and no deal is in (§0.374)
    'src/Tabs/PipelineTab.jsx <option value={draftTerritory} disabled>',   // a saved view's territory off the box: the org's on a Sales Rep's box (it offers none), or one the org no longer has (§0.355)
    'src/Tabs/QuotesTab.jsx <option value={paymentTerms} disabled>',   // a quote's payment terms off the list (§0.442)
    'src/Tabs/settings/dispatch/DispatchCrewsDetail.jsx <option value={selectedCrew.defaultVehicle} disabled>',
    'src/Tabs/settings/dispatch/DispatchJobTemplatesDetail.jsx <option value={String(selected.vehicleType).toLowerCase()} disabled>',
    'src/Tabs/settings/dispatch/DispatchServicePlansDetail.jsx <option value={draft.visitTemplateId} disabled>',
    'src/Tabs/settings/dispatch/DispatchVehiclesDetail.jsx <option value={draft.assignedTechId} disabled>',   // a vehicle's technician off the list, or over a list not read (§0.443)
    'src/Tabs/settings/people/UsersDetail.jsx <option value={value || \'\'} disabled>',
    'src/Tabs/settings/people/UsersDetail.jsx <option value={HELD_TEAM} disabled>',
    'src/Tabs/settings/people/UsersDetail.jsx <option value={form.territory} disabled>',
    // §0.321: four selects that drew no escape option and WROTE what they misread (OPEN_ITEMS, Left by §0.320 (a))
    'src/Tabs/DispatchTab.jsx <option value={newJobForm.minLicense} disabled>',
    'src/Tabs/DispatchTab.jsx <option value={editing.blockType} disabled>',
    'src/Tabs/DispatchTab.jsx <option value="" disabled>',
    'src/components/rails/TaskRail.jsx <option value={completionType} disabled>',
    'src/Tabs/settings/people/TerritoriesDetail.jsx <option value={ownerId} disabled>',
    // §0.321's review: two more that wrote it — a task QuickLogFab opens as 'Follow-up', an activity a lead's Schedule opens
    'src/components/rails/TaskRail.jsx <option value={formData.type} disabled>',
    'src/components/rails/ActivityRail.jsx <option value={formData.type} disabled>',
    'src/components/rails/ActivityRail.jsx <option value="" disabled>',   // one logged with no type (§0.397): it showed 'Call' and saved none
    'src/components/layout/QuickLogFab.jsx <option value={quickLogForm.opportunityId} disabled>',   // a kept draft's deal, closed or gone since (§0.397)
    // §0.325: the three licence selects (Left by §0.320 (a)) — a technician's level, a job's and a job template's minimum
    'src/Tabs/DispatchTab.jsx <option value={draft.jobType} disabled>',
    'src/Tabs/DispatchTab.jsx <option value={draft.licenseLevel} disabled>',
    'src/Tabs/DispatchTab.jsx <option value={draft.minLicense} disabled>',
    'src/Tabs/settings/dispatch/DispatchJobTemplatesDetail.jsx <option value={selected.minLicense} disabled>',
    // §0.327: the written three (Left by §0.320 (f)) and the Automations panel's other selects — a condition's field and
    // operator, an update's entity and field, a task's priority; an approval tier's role; a job type's category
    "src/Tabs/settings/integrations/AutomationsDetail.jsx <option value={String(c.field ?? '')} disabled>",
    "src/Tabs/settings/integrations/AutomationsDetail.jsx <option value={String(c.operator ?? '')} disabled>",
    'src/Tabs/settings/integrations/AutomationsDetail.jsx <option value={action.params.entity} disabled>',
    'src/Tabs/settings/integrations/AutomationsDetail.jsx <option value={action.params.field} disabled>',
    'src/Tabs/settings/integrations/AutomationsDetail.jsx <option value={action.params.priority} disabled>',
    'src/Tabs/settings/quoting/ApprovalTiersDetail.jsx <option value={value} disabled>',
    'src/Tabs/settings/quoting/QuoteTemplateWindow.jsx <option value={v} disabled>',      // §0.442: an audience no rule holds ("My team only")
    'src/Tabs/settings/quoting/QuoteTemplatesDetail.jsx <option value={v} disabled>',     // §0.442: a default off its list
    'src/Tabs/settings/dispatch/DispatchJobTypesDetail.jsx <option value={t.categoryId} disabled>',
    // §0.340: the backup schedule's three selects — a frequency, a weekday and a retention the lists lack, drawn as
    // themselves and never sent unless changed (tests/backup-screen.test.mjs SCHEDULE renders each)
    'src/Tabs/settings/data/BackupDetail.jsx <option value={HELD_VALUE} disabled>',
    'src/Tabs/settings/data/BackupDetail.jsx <option value={HELD_VALUE} disabled>',
    'src/Tabs/settings/data/BackupDetail.jsx <option value={HELD_VALUE} disabled>',
    // §0.342: an export schedule's six selects — an entity, format, destination, frequency, weekday and day of the month the
    // lists lack (a schedule saved before exports ran on one), drawn as themselves; an untouched Save sends {} (export-screen)
    'src/Tabs/settings/data/ExportDetail.jsx <option value={HELD_VALUE} disabled>',
    'src/Tabs/settings/data/ExportDetail.jsx <option value={HELD_VALUE} disabled>',
    'src/Tabs/settings/data/ExportDetail.jsx <option value={HELD_VALUE} disabled>',
    'src/Tabs/settings/data/ExportDetail.jsx <option value={HELD_VALUE} disabled>',
    'src/Tabs/settings/data/ExportDetail.jsx <option value={HELD_VALUE} disabled>',
    'src/Tabs/settings/data/ExportDetail.jsx <option value={HELD_VALUE} disabled>',
];

const MAPPED = /(=>|\breturn)\s*\(?\s*$/;
const DRAWN_FOR = /(&&|\|\||\?|:|=|=>|\breturn|<>)\s*\(?\s*$/;
// The attribute itself, bare or `={true}` — a quoted value read as empty first, so a title's words are no attribute.
const BARE_DISABLED_ATTR = /\sdisabled(=\{true\})?(?=\s|>|\/>)/;
const bareDisabled = (tag) => BARE_DISABLED_ATTR.test(tag.replace(/"[^"]*"|'[^']*'/g, '""'));
const blank = (c) => c.replace(/[^\n]/g, ' ');
const scanText = (s) => {
    // comments read as blanks, their lines kept: block comments (a JSX one with its braces), and a line comment after a
    // line's start or a space (never a URL's `://`)
    const t = s.replace(/\r\n/g, '\n').replace(/\{\/\*[\s\S]*?\*\/\}/g, blank).replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|[ \t])\/\/[^\n]*/gm, blank);
    const out = [];
    const re = /<(option|optgroup)\b[^>]*>/g;
    let m, prev = null;                                                // the tag just before, and whether it was drawn for a value
    while ((m = re.exec(t))) {
        const before = t.slice(0, m.index);
        const after = prev && /^\s*$/.test(t.slice(prev.end, m.index).replace(/<\/option>/, ''));   // straight after it
        let drawn;
        if (/\bkey=/.test(m[0]) && MAPPED.test(before) && /\.(flatMap|map)\(/.test(before.slice(-600))) drawn = false;   // a list's own mapped option
        else drawn = DRAWN_FOR.test(before) || !!(after && prev.drawn);   // under a condition, or straight after one that was
        if (m[1] === 'option' && drawn) out.push({ tag: m[0], line: before.split('\n').length });
        prev = { end: m.index + m[0].length + (m[1] === 'option' ? (t.slice(m.index + m[0].length).match(/^[^<]*<\/option>/)?.[0].length || 0) : 0), drawn };
    }
    return out;
};
const scan = () => walk(SRC).flatMap(f => scanText(readFileSync(f, 'utf8'))
    .map(o => ({ at: `src/${relative(SRC, f).replace(/\\/g, '/')} ${o.tag}`, line: o.line })));

test('THE GUARD: every option drawn for a held value is disabled — seen, never picked anew (guide §18b24.3)', () => {
    const found = scan();
    const live = found.filter(o => !bareDisabled(o.at) && !CHOICES.has(o.at));
    assert.deepEqual(live.map(o => `${o.at} (line ${o.line})`), [], 'a held value drawn as a live choice — add `disabled`, or name it in CHOICES with why it is a real choice');
    for (const [c, { n }] of CHOICES) assert.equal(found.filter(o => o.at === c).length, n, `CHOICES names ${c} ${n} time(s) — a new one is not covered by its name, a gone one leaves it`);
    assert.deepEqual(found.filter(o => !CHOICES.has(o.at)).map(o => o.at).sort(), [...HELD].sort(),
        'the held-value options the app draws — each disabled; a new one is added to HELD, a removed one taken off');
});

test('THE GUARD reads what it claims: the shapes a held option can take are seen; a mapped list option is not', () => {
    const tags = (src) => scanText(src).map(o => o.tag);
    assert.deepEqual(tags('{held && <option value={x}>X</option>}'), ['<option value={x}>']);
    assert.deepEqual(tags('{held && (\n    {/* a comment */}\n    <option value={x}>X</option>)}'), ['<option value={x}>'], 'a comment between the condition and the tag');
    assert.deepEqual(tags('{held && <option key="h" value={x}>X</option>}'), ['<option key="h" value={x}>'], 'a keyed option under a condition is no list\'s');
    assert.deepEqual(tags('{held || <option value={x}>X</option>}'), ['<option value={x}>']);
    assert.deepEqual(tags('{a ? <option value={x}>X</option> : null}'), ['<option value={x}>']);
    assert.deepEqual(tags('{held && <>\n<option value={x}>X</option></>}'), ['<option value={x}>'], 'a fragment');
    assert.deepEqual(tags('const Held = ({ v }) => (<option value={v}>V</option>);'), ['<option value={v}>'], 'a component returning one');
    assert.deepEqual(tags('{xs.map(x => <option key={x.id} value={x.id}>{x.n}</option>)}'), [], 'a list\'s own option');
    assert.deepEqual(tags('{xs.map(x => { return <option key={x} value={x}>{x}</option>; })}'), []);
    assert.deepEqual(tags('<select><option value="">None</option></select>'), [], 'a fixed option');
    assert.deepEqual(tags('<select><option value="">None</option>\n<option value="a">A</option></select>'), [], 'fixed options one after another');
    // the second review's shapes
    assert.deepEqual(tags('{held && (\n    // a note\n    <option value={x}>X</option>)}'), ['<option value={x}>'], 'a line comment between');
    assert.deepEqual(tags('{held && /* a note */ <option value={x}>X</option>}'), ['<option value={x}>'], 'a block comment between');
    assert.deepEqual(tags('{held && <>\n<option value="">-</option>\n<option value={x}>X</option></>}'), ['<option value="">', '<option value={x}>'], 'a held option after another in a conditional fragment');
    assert.deepEqual(tags('{held && <optgroup label="Held">\n<option value={x}>X</option></optgroup>}'), ['<option value={x}>'], 'inside a conditional optgroup');
    assert.deepEqual(tags('<optgroup label="All">{xs.map(x => <option key={x} value={x}>{x}</option>)}</optgroup>'), [], 'a list inside a fixed optgroup');
    assert.deepEqual(tags('const Held = ({ v }) => <option key="h" value={v}>V</option>;'), ['<option key="h" value={v}>'], 'a keyed option a component returns is no list\'s');
    assert.deepEqual(tags('const u = "http://x"; {held && <option value={x}>X</option>}'), ['<option value={x}>'], 'a URL is no comment');
    for (const [tag, ok] of [['<option value={x} disabled>', true], ['<option disabled value={x}>', true], ['<option value={x} disabled={true}>', true],
        ['<option value={x} disabled={false}>', false], ['<option value={x} disabled={!held}>', false], ['<option value={x}>', false],
        ['<option value={x} title="not disabled here">', false], ['<option title="disabled" value={x}>', false]]) {
        assert.equal(bareDisabled(`f ${tag}`), ok, tag);
    }
});

test('§0.320 the customer type: a type removed from settings, still on this customer, is drawn as itself — not the first type', () => {
    const d = read('src/Tabs/DispatchTab.jsx');
    const body = (start, end) => {
        const i = d.indexOf(start);
        assert.ok(i >= 0, start);
        return d.slice(i, d.indexOf(end, i) + end.length - 1);   // the closing brace, not its ';'
    };
    assert.ok(d.includes('const labelise = jobStatusLabel;'));   // moved in §0.441: the one rule, jobChanges.js's
    const labelise = jobStatusLabel;
    const propertyTypesFor = new Function('propertyTypesOf', 'labelise',
        `return (${body('const propertyTypesFor = (settings, customers) => {', '\n};').slice('const propertyTypesFor = '.length)});`)(propertyTypesOf, labelise);
    const cond = d.match(/\{([^{}]*?)\s*&&\s*\(\s*<option value=\{draft\.customerType\}/);
    assert.ok(cond, 'the customer type select draws its held value under one condition');
    const drawsHeld = new Function('draft', 'propertyTypes', `return !!(${cond[1]});`);

    const settings = { dispatchPropertyTypes: [{ id: 'residential', label: 'Residential' }, { id: 'commercial', label: 'Commercial' }] };
    const customers = [{ id: 'c1', customerType: 'farm' }, { id: 'c2', customerType: 'commercial' }, { id: 'c3', customerType: 'industrial' }];
    const types = propertyTypesFor(settings, customers);
    assert.deepEqual(types.map(t => [t.id, !!t.unlisted]), [['residential', false], ['commercial', false], ['farm', true], ['industrial', true]],
        "the org's own list, then each type still on a customer, unlisted — never the defaults when the org has its own");
    assert.equal(drawsHeld({ customerType: 'farm' }, types), true, 'a customer on a removed type: drawn as itself (it was not — the rail\'s entry hid it)');
    assert.equal(drawsHeld({ customerType: 'industrial' }, types), true, 'a default type the org does not list: drawn as itself');
    assert.equal(drawsHeld({ customerType: 'commercial' }, types), false, 'a listed type: its own option');
    assert.equal(drawsHeld({ customerType: 'farm' }, [...types, { id: 'farm', label: 'Farm' }]), false, 'a type settings lists again: its own option');
    assert.equal(drawsHeld({ customerType: '' }, types), false);

    const byDefault = propertyTypesFor({}, [{ id: 'c1', customerType: 'farm' }, { id: 'c4' }]);
    assert.deepEqual(byDefault.map(t => [t.id, !!t.unlisted]), [['commercial', false], ['residential', false], ['industrial', false], ['government', false], ['farm', true]],
        'an org with no list of its own: the defaults; a customer with no type counts as commercial (listed)');
    assert.equal(drawsHeld({ customerType: 'industrial' }, byDefault), false, 'a default type, the defaults listed: its own option');
    assert.equal(drawsHeld({ customerType: 'farm' }, byDefault), true);

    assert.ok(d.includes("(propertyTypes || []).filter(t => !t.unlisted).map(t => <option key={t.id} value={t.id}>{t.label}</option>)"),
        'the options still leave out the unlisted types — never a choice');
    assert.ok(d.includes('<option value={draft.customerType} disabled>{heldWords(labelise(draft.customerType), NOT_A_TYPE)}</option>'));
});

test('§0.320 the job template\'s Required vehicle: its value read as its test and the fleet\'s options read it — lower-cased', () => {
    const s = read('src/Tabs/settings/dispatch/DispatchJobTemplatesDetail.jsx');
    const sel = "<select value={String(selected.vehicleType||'').toLowerCase()} onChange={e=>updateTemplate('vehicleType',e.target.value)}";
    const held = "{selected.vehicleType && !vehicleTypes.includes(String(selected.vehicleType).toLowerCase()) && (";
    const opt = '<option value={String(selected.vehicleType).toLowerCase()} disabled>{heldClassLabel(selected.vehicleType, fleetError, fleetRead)}</option>';
    const fleet = "() => [...new Set(fleet.map(v => (v.type || '').trim().toLowerCase()).filter(Boolean))].sort(),";
    for (const x of [sel, held, opt, fleet]) assert.ok(s.includes(x), x);
    assert.ok(s.includes(sel) && s.indexOf(sel) < s.indexOf(held) && s.includes(held) && s.indexOf(held) < s.indexOf(opt),'the select, its held test, its held option — in order');
    assert.ok(!s.includes("<select value={selected.vehicleType||''}"), 'REGRESSION: a stored "Van" matched against the fleet\'s "van" — "Any vehicle" shown');
});

// The two held values built as data and drawn through a list's map — beyond the scan of tags, so RUN.
const require = createRequire(import.meta.url);
const built = (entry) => {
    const out = buildSync({ stdin: { contents: entry, resolveDir: fileURLToPath(ROOT), loader: 'jsx' }, bundle: true, write: false, format: 'cjs',
        jsx: 'transform', external: ['react', 'react-dom'], loader: { '.js': 'jsx' }, banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)(require, m, m.exports);
    return m.exports;
};

test('§0.320 the Approval tiers: a former approver a tier holds is drawn only in the select that holds them, disabled — RENDERED', () => {
    const { ApproverSelect } = built("export { ApproverSelect } from './src/Tabs/settings/quoting/ApprovalTiersDetail.jsx';");
    const people = [{ id: 'usr_a', name: 'Ann Admin', eligible: true }, { id: 'usr_m', name: 'Max Manager', eligible: true }, { id: 'usr_f', name: 'Fay Former', eligible: false }];
    const html = (props) => renderToStaticMarkup(createElement(ApproverSelect, { mode: 'person', people, placeholder: 'Choose an approver…', onChange: () => {}, ...props }));
    const holding = html({ value: 'usr_f' });
    assert.match(holding, /<option value="usr_f" disabled="" selected="">Fay Former \(not an active Admin or Manager\)<\/option>/, 'the select holding them: themself, selected, disabled');
    assert.match(holding, /<option value="usr_a">Ann Admin<\/option>/, 'an approver: a live choice');
    assert.doesNotMatch(holding, /<option value="usr_a"[^>]*disabled/);
    const other = html({ value: 'usr_a' });
    assert.ok(!other.includes('usr_f'), 'another tier\'s select: not offered at all (it was — a live choice the server refuses)');
    assert.ok(other.includes('<option value="usr_a" selected="">Ann Admin</option>'), 'an approver a tier holds: selected, a live choice — never greyed (the second review)');
    assert.ok(other.includes('<option value="usr_m">Max Manager</option>'));
    assert.ok(!html({ value: 'usr_f', exclude: 'usr_f' }).includes('"usr_f"'), 'the approver a backup select excludes stays excluded');
    assert.ok(!html({ value: '' }).includes('usr_f'), 'an empty select: not offered');
});

test('§0.320 the Automations\' Assign-to: a name no single active member has is kept as itself, disabled', () => {
    const roster = [{ id: 'usr_b', name: 'Bob Rep', active: true }, { id: 'usr_d1', name: 'Dup Rep', active: true }, { id: 'usr_d2', name: 'dup rep', active: true }, { id: 'usr_x', name: 'Gone Rep', active: false }, { id: 'usr_i', name: 'Ivy Invited', active: true, status: 'Invited' }];
    // §0.366 (Q4): a member the rule holds by id whom the owner pickers leave out — deactivated, or not yet joined — is
    // drawn under their own name, disabled, and stays the value; never offered as a choice.
    for (const held of ['usr_x', 'usr_i']) {
        const h = assigneeOptions(roster, { assignedToId: held, assignedTo: 'Stale Name' });
        assert.equal(h.value, held, 'the held member stays the value');
        assert.deepEqual(h.options.filter(o => o.value === held), [{ value: held, label: `${roster.find(u => u.id === held).name} (not an active member — the task goes to the record's owner)`, disabled: true }]);
        assert.equal(assigneeOptions(roster, {}).options.some(o => o.value === held), false, 'not offered to a rule that holds none');
    }
    const legacy = assigneeOptions(roster, { assignedTo: 'Nobody Here' });
    assert.deepEqual(legacy.options.at(-1), { value: 'name:Nobody Here', label: 'Nobody Here (not in your member list)', disabled: true });
    assert.equal(assigneeOptions(roster, { assignedTo: 'Dup Rep' }).options.at(-1).disabled, true, 'more than one user: held too');
    for (const o of assigneeOptions(roster, { assignedTo: 'Bob Rep' }).options) assert.ok(!o.disabled, `a member and the default stay choices: ${o.label}`);
    const s = read('src/Tabs/settings/integrations/AutomationsDetail.jsx');
    assert.ok(s.includes('{assignee.options.map(o => <option key={o.value} value={o.value} disabled={!!o.disabled}>{o.label}</option>)}'), 'the select draws it disabled');
});

// ── §0.321: the four selects that wrote what they misread ────────────────────────────────────────────────────────────

// A select's own text, from its opening tag to its close.
const selectOf = (src, open) => {
    const i = src.indexOf(open);
    assert.ok(i >= 0, open);
    return src.slice(i, src.indexOf('</select>', i));
};
// The condition a held option is drawn under, as code to run.
const heldCondOf = (sel, optionOpen, ...params) => {
    const esc = optionOpen.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = sel.match(new RegExp(`\\{([^{}]*?)\\s*&&\\s*\\(?\\s*${esc}`));
    assert.ok(m, `the condition over ${optionOpen}`);
    return new Function(...params, `return !!(${m[1]});`);
};

test('§0.321 New Job\'s Min License: a job starts with none, None is a choice, a level the list lost is drawn as itself', () => {
    const d = read('src/Tabs/DispatchTab.jsx');
    const i = d.indexOf('    const EMPTY_JOB = {');
    assert.ok(i >= 0, 'EMPTY_JOB');
    const EMPTY_JOB = new Function(`return (${d.slice(i + '    const EMPTY_JOB = '.length, d.indexOf('};\n', i) + 1)});`)();
    assert.equal(EMPTY_JOB.customer, '', 'the form read whole');
    assert.equal(EMPTY_JOB.minLicense, '', "REGRESSION: every job began at 'Journeyman' — sent while the select showed the org's first level where its list has none (Jeff, 2 Dec: \"None\")");

    const sel = selectOf(d, "<select value={newJobForm.minLicense || ''}");
    const none = '<option value="">— None —</option>';
    const held = '<option value={newJobForm.minLicense} disabled>{newJobForm.minLicense} (not in your licence list)</option>';
    const list = '{licLevels.map(l => <option key={l} value={l}>{l}</option>)}';
    assert.ok(sel.includes(none) && sel.indexOf(none) < sel.indexOf(held) && sel.includes(held) && sel.indexOf(held) < sel.indexOf(list),
        'None, a held level, the org\'s levels — in order');
    const drawsHeld = heldCondOf(sel, '<option value={newJobForm.minLicense} disabled>', 'newJobForm', 'licLevels');
    const levels = ['Apprentice', 'Senior', 'Master'];
    assert.equal(drawsHeld({ minLicense: 'Journeyman' }, levels), true, 'a level the list lost: drawn as itself');
    assert.equal(drawsHeld({ minLicense: 'Senior' }, levels), false, 'a listed level: its own option');
    assert.equal(drawsHeld({ minLicense: '' }, levels), false, 'none: None');
    // Moved in §0.323: the org's levels read by the one rule (licenseLevelsOf, src/utils/licenseRank.js; tests/license-rank.test.mjs).
    assert.ok(d.includes('    const licLevels = licenseLevelsOf(settings);'), "the levels the condition asks are the org's (the second review)");

    // Moved in §0.444: read off the body New Job sends; the board's row is the job as stored.
    assert.equal(newJobBody({ ...EMPTY_JOB, customer: 'Acme', title: 'x' }, { customers: [], accounts: [], jobId: 'j' }).body.minLicense, null, 'the job sends none as null');
});

test('§0.321 time off: no reason is refused in words, never sent as \'pto\'; a type the list lost is drawn as itself', () => {
    const d = read('src/Tabs/DispatchTab.jsx');
    assert.ok(d.includes("        blockType: (blockTypes || [])[0]?.id || '',\n"), "a new time off: the org's first type, else none");
    assert.ok(!d.includes("[0]?.id || 'pto'"), "REGRESSION: 'pto' sent under \"No types defined\" — a type the org never had");

    const fn = d.match(/^const timeOffTypeRefusal = (\(blockTypes\) => [\s\S]*?\));$/m);
    assert.ok(fn, 'timeOffTypeRefusal at module scope');
    const refusal = new Function(`return ${fn[1]};`)();
    assert.match(refusal([]), /^No time-off types are defined — an Admin adds one in Settings → Dispatch → Time off & availability/);
    assert.equal(refusal(undefined), refusal([]));
    assert.equal(refusal([{ id: 'bt_pto', name: 'PTO' }]), 'Pick a reason for this time off.');

    const open = '    const submit = async () => {\n        if (!editing) return;\n';
    const ask = '        if (!editing.blockType) { setErr(timeOffTypeRefusal(blockTypes)); return; }\n';
    assert.ok(d.includes(open + ask), 'Save asks it first');
    const sub = d.slice(d.indexOf(open));
    assert.ok(sub.includes(ask) && sub.indexOf(ask) < sub.indexOf('onSaveBlock('), 'before anything is sent');

    const sel = selectOf(d, '<select value={editing.blockType}');
    const types = [{ id: 'bt_pto', name: 'PTO' }, { id: 'bt_sick', name: 'Sick' }];
    // the dialog's own typeOf, over the types (the second review: a typeOf the test made itself let a broken one pass)
    const typeOfLine = d.match(/^    const typeOf = (\(id\) => \(blockTypes \|\| \[\]\)\.find\(t => t\.id === id\) \|\| null);$/m);
    assert.ok(typeOfLine, "ScheduleView's typeOf, by id");
    const typeOf = new Function('blockTypes', `return ${typeOfLine[1]};`)(types);
    const drawsHeld = heldCondOf(sel, '<option value={editing.blockType} disabled>', 'editing', 'typeOf');
    assert.equal(drawsHeld({ blockType: 'pto' }, typeOf), true, "a type the list lost ('pto': the defaults are bt_pto…): drawn as itself — it showed the first type");
    assert.equal(drawsHeld({ blockType: 'bt_sick' }, typeOf), false);
    assert.equal(drawsHeld({ blockType: 'PTO' }, typeOf), true, 'by id, never by name');
    assert.equal(drawsHeld({ blockType: '' }, typeOf), false);
    const drawsPick = heldCondOf(sel, '<option value="" disabled>', 'editing', 'blockTypes');
    assert.equal(drawsPick({ blockType: '' }, types), true, 'none held while the org has types: said — the first type is a pick');
    assert.equal(drawsPick({ blockType: '' }, [types[0]]), true, 'one type defined: still said — else the only type shows and cannot be chosen (the second review)');
    assert.equal(drawsPick({ blockType: '' }, []), false, 'none defined: "No types defined" stands for none');
    assert.equal(drawsPick({ blockType: 'bt_pto' }, types), false);
    const noTypes = '{(blockTypes || []).length === 0 && <option value="">No types defined</option>}';
    const heldOpt = '<option value={editing.blockType} disabled>{blockTypeLabel(blockTypes, editing.blockType)}</option>';
    const list = '{(blockTypes || []).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}';
    assert.ok(sel.includes(noTypes) && sel.indexOf(noTypes) < sel.indexOf(heldOpt) && sel.includes(heldOpt) && sel.indexOf(heldOpt) < sel.indexOf(list), 'in order');
});

test('§0.321 a task\'s completion: the task\'s own type, when the org\'s list lacks it, is drawn as itself — the type its notes log', () => {
    const s = read('src/components/rails/TaskRail.jsx');
    const sel = selectOf(s, '<select value={completionType}');
    const drawsHeld = heldCondOf(sel, '<option value={completionType} disabled>', 'completionType', 'taskTypes');
    const types = ['Call', 'Meeting', 'Email'];
    assert.equal(drawsHeld('Follow-up', types), true, "REGRESSION: a 'Follow-up' task showed 'Call' while its notes logged 'Follow-up'");
    assert.equal(drawsHeld('Meeting', types), false);
    assert.equal(drawsHeld('', types), false);
    assert.equal(drawsHeld('Call', ['Meeting', 'Email']), true, "the prompt's own 'Call' fallback, in an org without it: held too (the second review)");
    const heldOpt = '<option value={completionType} disabled>{completionType} (not in your task types)</option>';
    const list = '{taskTypes.map(tt => <option key={tt} value={tt}>{tt}</option>)}';
    assert.ok(sel.includes(heldOpt) && sel.indexOf(heldOpt) < sel.indexOf(list) && sel.includes(list), 'the held type, then the list its condition asks');
    assert.ok(s.includes("    const taskTypes  = settings?.taskTypes || ['Call', 'Meeting', 'Email', 'Demo', 'Follow-up'];"));
    assert.ok(s.includes("        setCompletionType(task.type || (settings?.taskTypes?.[0]) || 'Call');"), 'it opens on the task\'s own type');
    assert.ok(s.includes("                type:          completionType || task.type || 'Call',"), 'and its notes log what the select holds');
});

test('§0.321 (its review) the task form\'s and the activity rail\'s Type: a type the record holds that the org\'s list lacks is drawn as itself', () => {
    const types = ['Call', 'Meeting', 'Email'];
    const task = read('src/components/rails/TaskRail.jsx');
    const tsel = selectOf(task, "<select value={formData.type || ''} onChange={e => hc('type', e.target.value)}");
    const tDraws = heldCondOf(tsel, '<option value={formData.type} disabled>', 'formData', 'taskTypes');
    assert.equal(tDraws({ type: 'Follow-up' }, types), true, "REGRESSION: QuickLogFab's + Add Task opened a 'Follow-up' task under \"— Select type —\" and Save wrote 'Follow-up'");
    assert.equal(tDraws({ type: 'Call' }, types), false);
    assert.equal(tDraws({ type: '' }, types), false, 'none: "— Select type —" stands for it');
    const none = '<option value="">— Select type —</option>';
    const tHeld = '<option value={formData.type} disabled>{formData.type} (not in your task types)</option>';
    const list = '{taskTypes.map(tt => <option key={tt} value={tt}>{tt}</option>)}';
    assert.ok(tsel.includes(none) && tsel.indexOf(none) < tsel.indexOf(tHeld) && tsel.includes(tHeld) && tsel.indexOf(tHeld) < tsel.indexOf(list), 'in order');
    assert.ok(read('src/components/layout/QuickLogFab.jsx').includes("type: 'Follow-up', dueDate:"), 'the opener this answers');

    const act = read('src/components/rails/ActivityRail.jsx');
    const asel = selectOf(act, "<select value={formData.type || ''} onChange={e => hc('type', e.target.value)}");
    const aDraws = heldCondOf(asel, '<option value={formData.type} disabled>', 'formData', 'taskTypes');
    assert.equal(aDraws({ type: 'Schedule' }, types), true, "REGRESSION: a lead card's Schedule opened under 'Call' and Save wrote 'Schedule'");
    assert.equal(aDraws({ type: 'Email' }, types), false);
    assert.equal(aDraws({ type: '' }, types), false);
    assert.equal(aDraws({ type: 'Call' }, ['Meeting', 'Email']), true, "a new activity opens at 'Call': an org without it sees it held (the second review)");
    assert.equal(tDraws({ type: 'Call' }, ['Meeting', 'Email']), true);
    const aHeld = '<option value={formData.type} disabled>{formData.type} (not in your task types)</option>';
    assert.ok(asel.includes(aHeld) && asel.indexOf(aHeld) < asel.indexOf(list) && asel.includes(list), 'the held type, then the list its condition asks');
    assert.ok(act.includes("    const taskTypes   = settings?.taskTypes || ['Call', 'Meeting', 'Email', 'Demo', 'Follow-up'];"));
});

test('§0.321 a territory\'s Assign owner: an owner not on the roster is drawn as itself; an untouched Save keeps their name and status', async () => {
    const { ownerOf, heldOwnerLabel, ownerPatchOf } = await import('../src/utils/territoryOwner.js');
    const users = [{ id: 'usr_a', name: 'Ann Rep', clerkUserId: 'user_ann' }, { id: 'usr_n', name: '', clerkUserId: 'user_n' }];
    const terr = (ownerId, owner, status) => ({ id: 't1', name: 'West', ownerId, owner, status, ownerInit: 'OL' });

    // one rule reads the owner: a member with a name, by app id or Clerk id (§0.222)
    assert.equal(ownerOf('usr_a', users)?.id, 'usr_a');
    assert.equal(ownerOf('user_ann', users)?.id, 'usr_a', 'a Clerk id read as that member');
    assert.equal(ownerOf('usr_n', users), null, 'a member with no name: not the list\'s');
    assert.equal(ownerOf('user_n', users), null);
    assert.equal(ownerOf('usr_gone', users), null);
    assert.equal(ownerOf('', users), null);
    assert.equal(ownerOf('usr_a', undefined), null, 'no roster read');

    assert.equal(heldOwnerLabel('usr_a', terr('usr_a', 'Ann Rep', 'Active'), users), '', 'a member the list draws');
    assert.equal(heldOwnerLabel('user_ann', terr('user_ann', 'Ann', 'Active'), users), '', 'a member held by Clerk id: their own option, never a second one (as TeamsDetail\'s Manager)');
    assert.equal(heldOwnerLabel('', terr('', 'Unassigned', 'Unassigned'), users), '', 'none');
    assert.equal(heldOwnerLabel('usr_n', terr('usr_n', 'Old Name', 'Active'), users), 'Old Name (not in your member list)', 'a member with no name: the stored name');
    assert.equal(heldOwnerLabel('user_n', terr('user_n', 'Old Name', 'Active'), users), 'Old Name (not in your member list)');
    assert.equal(heldOwnerLabel('usr_gone', terr('usr_gone', 'Old Name', 'Active'), users), 'Old Name (not in your member list)', 'an id no member has');
    assert.equal(heldOwnerLabel('usr_gone', terr('usr_gone', 'Unassigned', 'Unassigned'), users), 'Unknown member (no longer a member)');
    assert.equal(heldOwnerLabel('usr_gone', terr('usr_gone', undefined, undefined), users), 'Unknown member (no longer a member)');
    assert.equal(heldOwnerLabel('usr_gone', terr('usr_gone', 'X', 'Active'), undefined), 'X (not in your member list)', 'no roster read');
    assert.equal(heldOwnerLabel('usr_other', terr('usr_gone', 'Old Name', 'Active'), users), 'Unknown member (no longer a member)', 'the stored name is said only for the owner stored');

    assert.deepEqual(ownerPatchOf('usr_gone', terr('usr_gone', 'Old Name', 'Active'), users), { ownerId: 'usr_gone' },
        "REGRESSION: an untouched Save wrote 'Unassigned' over the owner's name and status while the territory kept the id");
    assert.deepEqual(ownerPatchOf('usr_n', terr('usr_n', 'Old Name', 'Active'), users), { ownerId: 'usr_n' });
    assert.deepEqual(ownerPatchOf('usr_gone', terr('usr_gone', 'Old Name', 'Active'), undefined), { ownerId: 'usr_gone' }, 'no roster read: kept');
    assert.deepEqual(ownerPatchOf('usr_a', terr('usr_gone', 'Old Name', 'Active'), users), { ownerId: 'usr_a', ownerInit: 'AN', owner: 'Ann Rep', status: 'Active' }, 'a member picked');
    assert.deepEqual(ownerPatchOf('user_ann', terr('user_ann', 'Ann', 'Active'), users), { ownerId: 'user_ann', ownerInit: 'AN', owner: 'Ann Rep', status: 'Active' },
        'a Clerk id read as that member, their name now — the id never rewritten');
    const unassigned = { ownerId: '', ownerInit: null, owner: 'Unassigned', status: 'Unassigned' };
    assert.deepEqual(ownerPatchOf('', terr('usr_gone', 'Old Name', 'Active'), users), unassigned, 'Unassigned picked');
    assert.deepEqual(ownerPatchOf('', terr('', 'Unassigned', 'Unassigned'), users), unassigned);
    assert.deepEqual(ownerPatchOf('usr_other', terr('usr_gone', 'Old Name', 'Active'), users), { ...unassigned, ownerId: 'usr_other' },
        'an id the territory does not hold, no member\'s: never its stored name');

    const t = read('src/Tabs/settings/people/TerritoriesDetail.jsx');
    assert.ok(t.includes('                patch = ownerPatchOf(ownerId, territory, settings.users);'), 'the press writes ownerPatchOf');
    assert.ok(!t.includes('allUsers.find(u => u.id === ownerId)'), 'REGRESSION: the owner looked up in the named list alone');
    assert.ok(!t.includes('allUsers.find(u => u.id === tr.ownerId)'), 'REGRESSION: the page\'s row read by app id alone — a Clerk-id owner not found');
    assert.ok(t.includes('            const u = ownerOf(tr.ownerId, allUsers);'), 'the page\'s row reads the owner by the one rule');
    assert.ok(t.includes('    const heldOwner = heldOwnerLabel(ownerId, territory, settings.users);'));
    const sel = selectOf(t, '<select value={ownerOf(ownerId, owners)?.id ?? ownerId}');
    const noOwner = '<option value="">— Unassigned —</option>';
    const heldOpt = '{heldOwner && <option value={ownerId} disabled>{heldOwner}</option>}';
    assert.ok(sel.includes(noOwner) && sel.indexOf(noOwner) < sel.indexOf(heldOpt) && sel.includes(heldOpt) && sel.indexOf(heldOpt) < sel.indexOf('{owners.map(u =>'), 'in order');
});
