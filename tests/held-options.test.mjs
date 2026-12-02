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
// former approver, the Automations' Assign-to by name); two are kept live, an open question filed for Jeff (OPEN_ITEMS,
// Left by §0.320): an inactive service plan or technician a customer holds, drawn "(inactive)" among the active ones
// (DispatchTab.jsx's plan list and `prefOptions`) — a record of the org, which leaves the list once another is picked.
// Nor a select that draws no escape option at all (guide §16's first bug) — those are filed too.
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

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const SRC = fileURLToPath(new URL('src/', ROOT));
const walk = (d) => readdirSync(d, { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : /\.jsx?$/.test(e.name) ? [join(d, e.name)] : []);

// Options drawn under a condition that are a real choice, not a held value — each with how many times its file draws it
// so, and why. A new one of the same tag is not covered by its name: the count says so.
const CHOICES = new Map([
    ['src/Tabs/DispatchTab.jsx <option value="">', { n: 1, why: "time off with no block types defined: the select's one option, standing for none (the form's own 'pto' fallback under it is filed — OPEN_ITEMS, Left by §0.320)" }],
    ['src/Tabs/settings/quoting/ApprovalTiersDetail.jsx <option value={NONE}>', { n: 1, why: "'No approval needed' — offered where a tier may need none, a value to pick" }],
]);

// Every held-value option the app draws as a tag, by file and opening tag — a new one joins this list, a removed one leaves it.
const HELD = [
    'src/components/modals/UserModal.jsx <option value={formData.userType} disabled>',
    'src/Tabs/DispatchTab.jsx <option value={draft.accountId} disabled>',
    'src/Tabs/DispatchTab.jsx <option value={draft.customerType} disabled>',
    'src/Tabs/DispatchTab.jsx <option value={draft.servicePlanId} disabled>',
    'src/Tabs/DispatchTab.jsx <option value={draft.preferredTechId} disabled>',
    'src/Tabs/DispatchTab.jsx <option value="__held__" disabled>',
    'src/Tabs/QuotesTab.jsx <option value={form.productType} disabled>',
    'src/Tabs/settings/dispatch/DispatchCrewsDetail.jsx <option value={selectedCrew.defaultVehicle} disabled>',
    'src/Tabs/settings/dispatch/DispatchJobTemplatesDetail.jsx <option value={String(selected.vehicleType).toLowerCase()} disabled>',
    'src/Tabs/settings/dispatch/DispatchServicePlansDetail.jsx <option value={draft.visitTemplateId} disabled>',
    'src/Tabs/settings/people/UsersDetail.jsx <option value={value || \'\'} disabled>',
    'src/Tabs/settings/people/UsersDetail.jsx <option value={HELD_TEAM} disabled>',
    'src/Tabs/settings/people/UsersDetail.jsx <option value={form.territory} disabled>',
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
    const labelise = new Function(`return (${body('const labelise = (v) => {', '\n};').slice('const labelise = '.length)});`)();
    const DEFAULTS = [{ id: 'residential', label: 'Residential' }, { id: 'commercial', label: 'Commercial' }, { id: 'industrial', label: 'Industrial' }];
    const propertyTypesFor = new Function('DEFAULT_PROPERTY_TYPES', 'labelise',
        `return (${body('const propertyTypesFor = (settings, customers) => {', '\n};').slice('const propertyTypesFor = '.length)});`)(DEFAULTS, labelise);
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
    assert.deepEqual(byDefault.map(t => [t.id, !!t.unlisted]), [['residential', false], ['commercial', false], ['industrial', false], ['farm', true]],
        'an org with no list of its own: the defaults; a customer with no type counts as commercial (listed)');
    assert.equal(drawsHeld({ customerType: 'industrial' }, byDefault), false, 'a default type, the defaults listed: its own option');
    assert.equal(drawsHeld({ customerType: 'farm' }, byDefault), true);

    assert.ok(d.includes("(propertyTypes || []).filter(t => !t.unlisted).map(t => <option key={t.id} value={t.id}>{t.label}</option>)"),
        'the options still leave out the unlisted types — never a choice');
    assert.ok(d.includes('<option value={draft.customerType} disabled>Unlisted type ({draft.customerType})</option>'));
});

test('§0.320 the job template\'s Required vehicle: its value read as its test and the fleet\'s options read it — lower-cased', () => {
    const s = read('src/Tabs/settings/dispatch/DispatchJobTemplatesDetail.jsx');
    const sel = "<select value={String(selected.vehicleType||'').toLowerCase()} onChange={e=>updateTemplate('vehicleType',e.target.value)}";
    const held = "{selected.vehicleType && !vehicleTypes.includes(String(selected.vehicleType).toLowerCase()) && (";
    const opt = '<option value={String(selected.vehicleType).toLowerCase()} disabled>{heldClassLabel(selected.vehicleType, fleetError)}</option>';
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
    assert.match(holding, /<option value="usr_f" disabled="" selected="">Fay Former — no longer an approver<\/option>/, 'the select holding them: themself, selected, disabled');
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
    const roster = [{ id: 'usr_b', name: 'Bob Rep' }, { id: 'usr_d1', name: 'Dup Rep' }, { id: 'usr_d2', name: 'dup rep' }];
    const legacy = assigneeOptions(roster, { assignedTo: 'Nobody Here' });
    assert.deepEqual(legacy.options.at(-1), { value: 'name:Nobody Here', label: 'Nobody Here (by name — not in the roster)', disabled: true });
    assert.equal(assigneeOptions(roster, { assignedTo: 'Dup Rep' }).options.at(-1).disabled, true, 'more than one user: held too');
    for (const o of assigneeOptions(roster, { assignedTo: 'Bob Rep' }).options) assert.ok(!o.disabled, `a member and the default stay choices: ${o.label}`);
    const s = read('src/Tabs/settings/integrations/AutomationsDetail.jsx');
    assert.ok(s.includes('{assignee.options.map(o => <option key={o.value} value={o.value} disabled={!!o.disabled}>{o.label}</option>)}'), 'the select draws it disabled');
});
