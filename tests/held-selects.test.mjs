// tests/held-selects.test.mjs
//
// THE GUARD (state §0.443, guide §18b153): every select of src draws the value it holds. A select whose value matches no option
// shows its first one, so a record read as something it was not, and the next save could write it. Each <select> and each use
// of a component that draws one stands in exactly one class:
//   - HeldSelect (src/components/ui/HeldSelect.jsx), with its words: it reads the options it really draws;
//   - a literal: the value is one of the words written here, each an option of its own;
//   - HAND_DRAWN: it draws its own held option — PROVED BY RUNNING it here with a value its list lacks;
//   - EXCEPTIONS: nothing off the list can reach it — RUN too, with what does reach it, and who writes it counted.
// A select is cut out of its file with the constants it reads and drawn by React; nothing here asks how it is written. A new
// select belongs in HeldSelect. One added by hand fails until it is in a ledger, and a ledger's entry must pass its run.
// What one screen does with a held value (its save above all) is that screen's own test's.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { parse } from '@babel/parser';
import { createElement as h, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CLERK, page } from './helpers/mounted.mjs';
import { heldAccountOption } from '../src/utils/pickLink.js';
import { cleanProductTypes } from '../src/utils/invoices.js';
import { conditionPicks, ruleListsOf } from '../src/utils/ruleChoices.js';
import { assigneeOptions } from '../src/utils/automationEvents.js';

const ROOT = fileURLToPath(new URL('../', import.meta.url)).replace(/\\/g, '/');
const FILES = readdirSync(ROOT + 'src', { recursive: true }).map((f) => f.replace(/\\/g, '/')).filter((f) => /\.jsx?$/.test(f)).sort();
const SOURCES = new Map(FILES.map((f) => [f, readFileSync(ROOT + 'src/' + f, 'utf8').replace(/\r\n/g, '\n')]));

// ── Reading a file ───────────────────────────────────────────────────────────────────────────────────────────────

// The components that draw a select for others: how often each is used, and whether a use hands it the held words.
const WRAPPERS = {
    'components/ui/HeldSelect.jsx HeldSelect': { uses: 42, held: true },
    'components/ui/OwnerSelect.jsx OwnerSelect': { uses: 6, held: true },
    'Tabs/DocumentsTab.jsx Select': { uses: 3, held: true },
    'Tabs/settings/shared/form.jsx CSelect': { uses: 3, held: true },
    'Tabs/settings/quoting/QuoteTemplatesDetail.jsx DefaultSelect': { uses: 2, held: true },
    'Tabs/settings/quoting/QuoteTemplateWindow.jsx VisibleToSelect': { uses: 2 },
    'Tabs/settings/quoting/ApprovalTiersDetail.jsx ApproverSelect': { uses: 2 },
    'Tabs/settings/people/UsersDetail.jsx RoleSelect': { uses: 3 },
    'Tabs/settings/integrations/AutomationsDetail.jsx PickValue': { uses: 2 },
};
const WRAPPER_NAMES = Object.keys(WRAPPERS).map((k) => k.split(' ')[1]);
// The wrappers whose options are their caller's: `children` passed through is read by HeldSelect as they are drawn.
const PASSES_CHILDREN = ['Tabs/DocumentsTab.jsx'];

// (A shorthand's key and an import's own name are the name beside them, written once: read once.)
const childNodes = (n) => Object.entries(n).filter(([k]) => k !== 'loc' && !/omments$/.test(k) && !(k === 'key' && n.shorthand) && k !== 'imported').flatMap(([, v]) => v).filter((v) => v && typeof v.type === 'string');
const tagOf = (n) => (n.type === 'JSXElement' ? n.openingElement.name.name : null);
const attr = (n, name) => n.openingElement.attributes.find((a) => a.name?.name === name);
const valueOf = (a) => (a?.value?.type === 'JSXExpressionContainer' ? a.value.expression : a?.value);
const inside = (n, tag) => (tagOf(n) === tag ? [n] : childNodes(n).flatMap((c) => inside(c, tag)));
const literals = (n) => (n?.type === 'StringLiteral' ? [n.value] : n?.type === 'ConditionalExpression' ? [literals(n.consequent), literals(n.alternate)].reduce((a, b) => a && b && [...a, ...b]) : null);
// What HeldSelect reads of its children (HeldSelect.jsx optionValues): anything else it cannot, and throws at the draw.
const readable = (n, own) => (n.type === 'JSXText' ? !n.value.trim() : n.type === 'JSXFragment' || tagOf(n) === 'optgroup' ? n.children.every((c) => readable(c, own))
    : n.type === 'JSXElement' ? tagOf(n) === 'option' : n.type === 'JSXExpressionContainer' ? readable(n.expression, own) : n.type === 'LogicalExpression' ? readable(n.right, own)
    : n.type === 'ConditionalExpression' ? readable(n.consequent, own) && readable(n.alternate, own) : n.type === 'CallExpression' ? n.callee.property?.name === 'map' && inside(n, 'option').length > 0
    : n.type === 'JSXEmptyExpression' || n.type === 'NullLiteral' || (n.type === 'Identifier' && n.name === 'children' && own));
// The names an expression reads; one bound inside it counts too, which only reaches for a constant it does not need.
const namesIn = (n) => (n.type === 'Identifier' ? [n.name] : n.type === 'JSXIdentifier' ? [n.name]
    : (n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression') && !n.computed ? namesIn(n.object)
    : n.type === 'ObjectProperty' && !n.computed ? namesIn(n.value) : n.type === 'JSXAttribute' ? (n.value ? namesIn(n.value) : []) : childNodes(n).flatMap(namesIn));
const boundBy = (id) => (id.type === 'Identifier' ? [id.name] : id.type === 'ArrayPattern' ? id.elements.filter(Boolean).flatMap(boundBy) : id.type === 'ObjectPattern' ? id.properties.flatMap((p) => boundBy(p.value ?? p.argument)) : id.type === 'AssignmentPattern' ? boundBy(id.left) : []);

const isWord = (n) => /^(String|Numeric|Null)Literal$/.test(n.type), hookOf = (n) => n?.type === 'CallExpression' && (n.callee.property ?? n.callee).name?.startsWith('use');
/** A value as its record holds it: a name or a member, or that and a word for none. A name worked out in a const beside it is
 *  what the const is; one the component is handed, or a hook answers, is its own. */
function asHeld(n, up) {
    if (n?.type === 'MemberExpression' || n?.type === 'OptionalMemberExpression') return n.object.type === 'Identifier' || asHeld(n.object, up);
    if (n?.type === 'LogicalExpression') return n.operator !== '&&' && isWord(n.right) && asHeld(n.left, up);
    if (n?.type !== 'Identifier') return false;
    const d = up.filter((b) => b.type === 'BlockStatement').flatMap((b) => b.body).filter((x) => x.type === 'VariableDeclaration').flatMap((x) => x.declarations).findLast((x) => boundBy(x.id).includes(n.name));
    return !d || hookOf(d.init) || (d.id.type === 'Identifier' && asHeld(d.init, up));
}

/** Every select of a file, its class and its faults; the components it declares that are one; and every name it calls or hands on. */
function readFile(file, source) {
    const ast = parse(source, { sourceType: 'module', plugins: ['jsx'] }).program, text = (n) => source.slice(n.start, n.end).replace(/\s+/g, ' ');
    const out = { selects: [], drawers: [], faults: [], ast };
    const walk = (n, up) => {
        const tag = tagOf(n), at = `${file}:${n.loc.start.line}`;
        if (n.type === 'CallExpression' && /createElement$/.test(text(n.callee)) && n.arguments[0]?.value === 'select') out.faults.push(`${at} a select made by createElement`);
        if (tag === 'option' && !attr(n, 'value')) out.faults.push(`${at} an <option> with no value: its words are its value`);
        if (tag === 'select' || WRAPPER_NAMES.includes(tag)) {
            const value = valueOf(attr(n, 'value')), words = literals(value), above = up.at(-1);
            const own = inside(n, 'option').filter((o) => n.children.includes(o)).map((o) => valueOf(attr(o, 'value'))?.value);
            const cls = tag !== 'select' ? tag : words && words.every((w) => own.includes(w)) ? 'literal' : 'run';
            if (tag === 'select' && !value) out.faults.push(`${at} a select with no value of its own`);
            const wrapper = Object.entries(WRAPPERS).find(([k]) => k.split(' ')[1] === tag)?.[1];
            if (wrapper?.held && !(attr(n, 'held')?.value && valueOf(attr(n, 'held')).value !== '')) out.faults.push(`${at} <${tag}> with no held words`);
            if (tag === 'HeldSelect' && !n.children.every((c) => readable(c, PASSES_CHILDREN.includes(file)))) out.faults.push(`${at} <HeldSelect> with a child it cannot read`);
            // A value rewritten to a word of the list before it is asked is a value never drawn: every one that is not plainly what
            // the record holds is run, as a hand-drawn one is.
            const maps = !!wrapper?.held && !asHeld(value, up);
            const drawn = above?.type === 'LogicalExpression' && above.right === n ? above : n;   // the condition it is drawn under goes with it
            out.selects.push({ file, line: n.loc.start.line, key: `${file} {${value ? (value.type === 'StringLiteral' ? JSON.stringify(value.value) : text(value)) : ''}}`, cls, runs: cls === 'run' || maps, node: n, drawn, up, source });
        }
        const made = n.type === 'VariableDeclarator' && /^(Arrow|)Function/.test(n.init?.type ?? '') ? [n.id.name, n.init.body] : n.type === 'FunctionDeclaration' && n.id ? [n.id.name, n.body] : null;
        if (made && /^[A-Z]/.test(made[0])) {
            const roots = made[1].type === 'BlockStatement' ? made[1].body.filter((s) => s.type === 'ReturnStatement').map((s) => s.argument) : [made[1]];
            if (roots.some((r) => ['select', 'HeldSelect'].includes(r && tagOf(r)))) out.drawers.push(`${file} ${made[0]}`);
        }
        for (const c of childNodes(n)) walk(c, [...up, n]);
    };
    walk(ast, []);
    return out;
}

/** How often a file names a setter — or, asked `setX.key`, how many of its calls can write that key: one naming it, or a whole form. */
function writers(ast, name) {
    const [setter, key] = name.split('.');
    const all = (n, is) => [...(is(n) ? [n] : []), ...childNodes(n).flatMap((c) => all(c, is))];
    if (!key) return all(ast, (n) => n.type === 'Identifier' && n.name === setter).length;
    return all(ast, (n) => n.type === 'CallExpression' && n.callee.name === setter).filter(({ arguments: [a] }) => {
        const own = a && /Function/.test(a.type) ? a.params[0]?.name : null, objects = a ? all(a, (n) => n.type === 'ObjectExpression') : [];
        return !objects.length || objects.some((o) => o.properties.some((p) => (p.type === 'SpreadElement' ? p.argument.name !== own : p.computed || p.key.name === key)));
    }).length;
}

// ── Drawing one ──────────────────────────────────────────────────────────────────────────────────────────────────

// A select cut out as a component of its own: its value and its options as written, the constants of the functions around it that
// they read, and `given` for the rest. A name neither holds fails the draw, so a renamed list is never read as an empty one.
function cut(select, given) {
    const { node, drawn, up, source } = select, src = (n) => source.slice(n.start, n.end), taken = [];
    const kept = node.openingElement.attributes.filter((a) => ['value', 'held', 'label', 'none', 'options', 'opts', 'blank'].includes(a.name?.name));
    const wanted = [...kept, ...node.children, ...(drawn === node ? [] : [drawn.left])].flatMap(namesIn);
    const consts = up.filter((n) => n.type === 'BlockStatement').flatMap((b) => b.body).filter((s) => s.type === 'VariableDeclaration').flatMap((s) => s.declarations.filter((d) => d.init));
    for (let i = 0; i < wanted.length; i++) {
        const d = given.includes(wanted[i]) ? null : consts.findLast((c) => boundBy(c.id).includes(wanted[i]));
        if (d && !taken.includes(d) && !boundBy(d.id).some((b) => given.includes(b))) { taken.push(d); wanted.push(...namesIn(d.init)); }
    }
    const tag = tagOf(node), jsx = `<${tag} readOnly ${kept.map(src).join(' ')}>${node.children.map(src).join('')}</${tag}>`;
    return `({ ${given.join(', ')} }) => { ${taken.sort((a, b) => a.start - b.start).map((d) => `const ${src(d)};`).join('\n')}
        return (<>{${drawn === node ? jsx : `${src(drawn.left)} ${drawn.operator} (${jsx})`}}</>); }`;
}

/** The selects asked for, drawn: { [key]: component }. Each file is built once, as it stands, with its cuts beside it. */
async function drawnBy(cuts) {
    const byFile = Map.groupBy(cuts, (c) => c.select.file);
    const names = [...byFile.keys()];
    const files = { name: 'cuts', setup: (b) => {
        b.onResolve({ filter: /^made:/ }, ({ path }) => ({ path: ROOT + 'src/' + path.slice(5), namespace: 'file' }));
        b.onLoad({ filter: /\.jsx?$/ }, ({ path }) => {
            const file = path.replace(/\\/g, '/').slice((ROOT + 'src/').length), mine = path.replace(/\\/g, '/').startsWith(ROOT + 'src/') && byFile.get(file);
            return mine ? { contents: `${mine[0].select.source}\nexport const __cuts = [${mine.map((c) => cut(c.select, c.given)).join(',\n')}];`, loader: 'jsx' } : null;
        });
    } };
    const out = await build({ stdin: { contents: names.map((f, i) => `export { __cuts as f${i} } from 'made:${f}';`).join('\n'), resolveDir: ROOT }, bundle: true, write: false, format: 'cjs', jsx: 'transform',
        external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' }, banner: { js: 'const React = require("react");' }, define: { 'import.meta.env': '{}' }, logLevel: 'silent', plugins: [files] });
    const m = { exports: {} }, own = createRequire(import.meta.url);
    page();
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : own(id)), m, m.exports);
    return Object.fromEntries(names.flatMap((f, i) => byFile.get(f).map((c, j) => [c.key, m.exports[`f${i}`][j]])));
}

const unescape = (s) => s.replace(/&(lt|gt|quot|#x27|amp);/g, (_, e) => ({ lt: '<', gt: '>', quot: '"', '#x27': "'", amp: '&' })[e]);
/** What the browser shows: every option, and whether it is the one chosen. Null: the select is not drawn at all. */
const optionsOf = (html) => (html.includes('<select') ? [...html.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map(([, a, words]) => ({
    value: unescape(a.match(/ value="([^"]*)"/)?.[1] ?? ''), off: / disabled=""/.test(a), on: / selected=""/.test(a), words: unescape(words) })) : null);
const show = (C, given) => optionsOf(renderToStaticMarkup(h(Fragment, null, h(C, given))));

/** Why a drawn select does not stand for a value its list lacks: '' when it does. `words`: what is said where the value is not. */
function heldFault(options, probe, words) {
    const on = (options ?? []).filter((o) => o.on);
    if (on.length !== 1) return `${on.length} options stand for ${JSON.stringify(probe)}`;
    if (!on[0].off) return `it reads "${on[0].words}", a choice`;
    if (options.some((o) => !o.off && o.value === on[0].value)) return 'its held value is one of its choices too';
    return on[0].words.includes(words ?? String(probe)) ? '' : `it says "${on[0].words}"`;
}
/** Why a drawn select does not land on one of its choices: '' when it does, or is not drawn. */
function landsFault(options) {
    if (!options) return '';
    const on = options.filter((o) => o.on);
    return on.length !== 1 ? `${on.length} options stand for it` : on[0].off ? `it is held: "${on[0].words}"` : '';
}

// ── The ledgers ──────────────────────────────────────────────────────────────────────────────────────────────────

const list = (...ids) => ids.map((id) => ({ id, name: id, label: id, value: id }));
const MEMBERS = [{ id: 'usr_1', name: 'Kim', orgId: 'org_a', active: true, userType: 'User', role: 'User' }];
const V = 'zz';
// [the select, what it is handed for a value, a value its list holds, the words where the value itself is not said]
const HAND_DRAWN = {
    'components/ui/HeldSelect.jsx {v}': [(v) => ({ value: v, held: 'not here', label: undefined, none: '', children: h('option', { value: 'a' }, 'A') }), 'a'],
    'components/ui/OwnerSelect.jsx {v}': [(v) => ({ value: v, options: list('u1'), blank: null, held: v === 'u1' ? null : { value: v, label: v } }), 'u1'],
    'components/layout/QuickLogFab.jsx {quickLogForm.opportunityId}': [(v) => ({ quickLogForm: { opportunityId: v }, openDeals: list('o1'), opportunities: list('o1'), allPipelines: [] }), 'o1', 'deal'],
    "components/modals/OpportunityModal.jsx {formData.lostCategory || ''}": [(v) => ({ formData: { lostCategory: v }, settings: { reasonsLost: ['Price'] } }), 'Price'],
    "components/modals/OpportunityModal.jsx {formData.wonReason || ''}": [(v) => ({ formData: { wonReason: v }, settings: { reasonsWon: ['Price'] } }), 'Price'],
    'components/layout/ModalLayer.jsx {repPick}': [(v) => ({ picksMember: true, spiffClaimContext: {}, settings: { users: MEMBERS }, opp: { id: 'o1', ownerId: v } }), 'usr_1', 'member'],
    "components/modals/CsvImportModal.jsx {blankShown ?? ''}": [(v) => ({ blankPick: v, importType: 'contacts', blankRecords: [], users: MEMBERS, myIdHere: 'usr_1', activeOrgId: 'org_a', canSeeAll: true, teamUnread: null }), 'usr_1', 'member'],
    'components/rails/AccountRail.jsx {segmentDrawn(formData.accountSegment, segments)}': [(v) => ({ formData: { accountSegment: v }, settings: { accountSegmentTiers: ['SMB'] } }), 'SMB'],
    'components/rails/AccountRail.jsx {yearEndMonth(formData.fiscalYearEnd) || formData.fiscalYearEnd}': [(v) => ({ formData: { fiscalYearEnd: v } }), 'June'],
    "components/rails/ActivityRail.jsx {formData.type || ''}": [(v) => ({ formData: { type: v }, taskTypes: ['Call'] }), 'Call'],
    "components/rails/TaskRail.jsx {formData.type || ''}": [(v) => ({ formData: { type: v }, taskTypes: ['Call'] }), 'Call'],
    'components/rails/TaskRail.jsx {completionType}': [(v) => ({ completionType: v, taskTypes: ['Call'] }), 'Call'],
    'Tabs/AccountsTab.jsx {segmentDrawn(accountSegment, segments)}': [(v) => ({ accountSegment: v, segments: ['SMB'] }), 'SMB'],
    'Tabs/AccountsTab.jsx {owner}': [(v) => ({ owner: v, ownerChoices: list('u1'), settings: {} }), 'u1', 'member'],
    'Tabs/AccountsTab.jsx {assignRep}': [(v) => ({ assignRep: v, assignRepChoices: ['Kim'] }), 'Kim'],
    "Tabs/DispatchTab.jsx {draft.accountId || ''}": [(v) => ({ draft: { id: 'c1', accountId: v }, accounts: list('a1'), customers: [], accountsById: new Map(), takenBy: new Map(), heldLink: heldAccountOption(v, list('a1')) }), 'a1', 'ccount'],
    "Tabs/DispatchTab.jsx {draft.customerType || 'commercial'}": [(v) => ({ draft: { customerType: v }, propertyTypes: [...list('farm'), { id: V, label: V, unlisted: true }] }), 'farm', 'Zz'],
    "Tabs/DispatchTab.jsx {draft.servicePlanId || ''}": [(v) => ({ draft: { servicePlanId: v }, plans: list('p1') }), 'p1', 'A plan'],
    "Tabs/DispatchTab.jsx {draft.licenseLevel || ''}": [(v) => ({ draft: { licenseLevel: v }, licenseLevels: ['Tech'] }), 'Tech'],
    "Tabs/DispatchTab.jsx {draft.trade || ''}": [(v) => ({ draft: { trade: v }, categories: list('hvac') }), 'hvac'],
    "Tabs/DispatchTab.jsx {draft.jobType || ''}": [(v) => ({ draft: { jobType: v }, jobTypes: list('fix') }), 'fix'],
    "Tabs/DispatchTab.jsx {draft.minLicense || ''}": [(v) => ({ draft: { minLicense: v }, licenseLevels: ['Tech'] }), 'Tech'],
    "Tabs/DispatchTab.jsx {newJobForm.minLicense || ''}": [(v) => ({ newJobForm: { minLicense: v }, licLevels: ['Tech'] }), 'Tech'],
    "Tabs/DispatchTab.jsx {draft.memberId || (draft.userId ? '__held__' : '')}": [(v) => ({ draft: { memberId: v }, users: list('usr_1') }), 'usr_1', 'A member'],
    'Tabs/DispatchTab.jsx {normalisePriority(draft.priority)}': [(v) => ({ draft: { priority: v } }), 'high', 'Zz'],
    'Tabs/DispatchTab.jsx {editing.blockType}': [(v) => ({ editing: { blockType: v }, blockTypes: list('pto') }), 'pto', 'Time off'],
    "Tabs/DispatchTab.jsx {draft.scheduledStart ? 'exact' : (draft.timeSlot && (draft.timeSlot !== 'exact' || !selected?.scheduledStart) ? draft.timeSlot : 'anytime')}": [(v) => ({ draft: { timeSlot: v }, selected: {} }), 'morning'],
    'Tabs/PipelineTab.jsx {draftStage}': [(v) => ({ draftStage: v, stages: ['Lead'] }), 'Lead'],
    'Tabs/PipelineTab.jsx {draftRep}': [(v) => ({ draftRep: v, repOptions: list('u1'), users: [] }), 'u1', 'member'],
    'Tabs/PipelineTab.jsx {draftTerritory}': [(v) => ({ draftTerritory: v, allTerritories: ['East'], knownTerritories: ['East'] }), 'East'],
    'Tabs/QuotesTab.jsx {paymentTerms}': [(v) => ({ paymentTerms: v }), 'Net 30'],
    'Tabs/QuotesTab.jsx {productTypeListed(form.productType, typeOpts)?.id ?? form.productType}': [(v) => ({ form: { productType: v }, settings: { productTypes: [{ id: 'svc', name: 'Service' }] } }), 'svc'],
    "Tabs/SalesManagerTab.jsx {spiff.type ?? ''}": [(v) => ({ spiff: { type: v } }), 'flat'],
    'Tabs/settings/data/BackupDetail.jsx {freqHeld ? HELD_VALUE : freq}': [(v) => ({ sched: { frequency: v } }), 'Daily'],
    'Tabs/settings/data/BackupDetail.jsx {dayOk ? String(sched.weekday) : HELD_VALUE}': [(v) => ({ sched: { weekday: v } }), 1],
    'Tabs/settings/data/BackupDetail.jsx {retHeld ? HELD_VALUE : String(sched.retentionDays)}': [(v) => ({ sched: { retentionDays: v } }), 30],
    'Tabs/settings/data/ExportDetail.jsx {freqOk ? draft.frequency : HELD_VALUE}': [(v) => ({ draft: { frequency: v }, held: v }), 'Daily'],
    'Tabs/settings/data/ExportDetail.jsx {weekdayOk ? String(draft.weekday) : HELD_VALUE}': [(v) => ({ draft: { weekday: v } }), 1],
    'Tabs/settings/data/ExportDetail.jsx {dayOk ? String(draft.dayOfMonth) : HELD_VALUE}': [(v) => ({ draft: { dayOfMonth: v } }), 1],
    'Tabs/settings/data/ExportDetail.jsx {heldScope ? HELD_VALUE : draft.scope}': [(v) => ({ draft: { scope: v } }), 'accounts'],
    'Tabs/settings/data/ExportDetail.jsx {heldFormat ? HELD_VALUE : draft.format}': [(v) => ({ draft: { format: v } }), 'CSV'],
    'Tabs/settings/data/ExportDetail.jsx {heldDest ? HELD_VALUE : draft.destination}': [(v) => ({ draft: { destination: v } }), 'email'],
    "Tabs/settings/dispatch/DispatchCrewsDetail.jsx {selectedCrew.defaultVehicle || ''}": [(v) => ({ selectedCrew: { defaultVehicle: v }, vehicles: list('v1'), vehiclesRead: true, vehiclesError: '' }), 'v1', 'A vehicle'],
    "Tabs/settings/dispatch/DispatchJobTemplatesDetail.jsx {selected.minLicense||''}": [(v) => ({ selected: { minLicense: v }, licenses: ['Tech'] }), 'Tech'],
    "Tabs/settings/dispatch/DispatchJobTemplatesDetail.jsx {String(selected.vehicleType||'').toLowerCase()}": [(v) => ({ selected: { vehicleType: v }, vehicleTypes: ['van'], fleet: [], fleetError: '', fleetRead: true }), 'Van', 'Zz'],
    'Tabs/settings/dispatch/DispatchJobTemplatesDetail.jsx {normPrio(selected.priority)}': [(v) => ({ selected: { priority: v } }), 'high', 'Zz'],
    "Tabs/settings/dispatch/DispatchJobTypesDetail.jsx {t.categoryId || ''}": [(v) => ({ t: { categoryId: v }, cats: list('hvac') }), 'hvac'],
    "Tabs/settings/dispatch/DispatchServicePlansDetail.jsx {draft.visitTemplateId || ''}": [(v) => ({ draft: { visitTemplateId: v }, templates: list('t1') }), 't1', 'A template'],
    "Tabs/settings/dispatch/DispatchVehiclesDetail.jsx {String(draft.type || 'van').trim().toLowerCase()}": [(v) => ({ draft: { type: v } }), 'Van', 'Zz'],
    "Tabs/settings/dispatch/DispatchVehiclesDetail.jsx {draft.assignedTechId || ''}": [(v) => ({ draft: { assignedTechId: v }, techs: list('t1'), techsRead: true }), 't1', 'A technician'],
    'Tabs/settings/integrations/AutomationsDetail.jsx {picks.value}': [(v) => ({ picks: conditionPicks({ field: 'stage', operator: 'eq', value: v }, ruleListsOf({ funnelStages: [{ name: 'Lead', weight: 10 }] })) }), 'Lead'],
    "Tabs/settings/integrations/AutomationsDetail.jsx {action.params.priority||'Medium'}": [(v) => ({ action: { params: { priority: v } } }), 'High'],
    'Tabs/settings/integrations/AutomationsDetail.jsx {assignee.value}': [(v) => ({ assignee: assigneeOptions([{ id: 'usr_1', name: 'Kim', active: true, userType: 'User', clerkUserId: 'user_1' }], { assignedToId: v }) }), 'usr_1', 'Someone (no longer a member'],
    "Tabs/settings/integrations/AutomationsDetail.jsx {action.params.entity||'opportunity'}": [(v) => ({ action: { params: { entity: v } } }), 'opportunity'],
    "Tabs/settings/integrations/AutomationsDetail.jsx {action.params.field||''}": [(v) => ({ action: { params: { field: v } } }), 'vertical'],
    "Tabs/settings/integrations/AutomationsDetail.jsx {c.field ?? ''}": [(v) => ({ c: { field: v }, trigger: 'opportunity.stage_changed' }), 'stage'],
    "Tabs/settings/integrations/AutomationsDetail.jsx {c.operator ?? ''}": [(v) => ({ c: { field: 'stage', operator: v } }), 'eq'],
    'Tabs/settings/people/TeamsDetail.jsx {managers.find(u => namesMember(managerId, u))?.id ?? managerId}': [(v) => ({ managerId: v, managers: list('u1'), heldManager: null }), 'u1', 'Unknown member'],
    'Tabs/settings/people/TerritoriesDetail.jsx {ownerOf(ownerId, owners)?.id ?? ownerId}': [(v) => ({ ownerId: v, owners: list('u1'), settings: { users: list('u1') }, territory: {} }), 'u1', 'member'],
    "Tabs/settings/people/UsersDetail.jsx {value || ''}": [(v) => ({ value: v }), 'Admin'],
    "Tabs/settings/people/UsersDetail.jsx {teamHeld ? HELD_TEAM : (form.teamId || '')}": [(v) => ({ form: { teamId: v }, settings: { teams: list('t1') } }), 't1', 'A team'],
    "Tabs/settings/people/UsersDetail.jsx {form.territory||''}": [(v) => ({ form: { territory: v }, settings: { territories: [{ name: 'East' }] } }), 'East'],
    "Tabs/settings/quoting/ApprovalTiersDetail.jsx {value || ''}": [(v) => ({ mode: 'role', value: v, people: [], placeholder: '', offerNone: true, exclude: null }), 'Admin'],
    'Tabs/settings/quoting/QuoteTemplatesDetail.jsx {v}': [(v) => ({ value: v, v, opts: ['a'], unset: 'None', held: 'not here' }), 'a'],
    'Tabs/settings/quoting/QuoteTemplatesDetail.jsx {termsOf(defaults.paymentTerms) || defaults.paymentTerms}': [(v) => ({ defaults: { paymentTerms: v } }), 'net 30'],
    'Tabs/settings/quoting/QuoteTemplateWindow.jsx {v}': [(v) => ({ value: v }), 'Everyone in Sales'],
};

// What a stored value can be that no list holds: a reader answers one of its choices for every one.
const JUNK = ['zz', '', null, undefined, 7, {}, []];
// `given`: what the select is handed; a state left out of it is drawn from its own first value. `values`: what can reach it.
// `also`: a value its list holds, for a select no junk draws. `writes`: how often its file names who writes it (`setX.key`: the calls that can write that key; `file setX`: a writer in the file that hands the value in) — a new writer is read, and
// its count raised, by whoever adds it. Every `why` says who writes it, or which reader answers for it.
const read = (given, why, writes = {}, also = []) => ({ kind: 'read', given, values: [...JUNK, ...also], why, writes });
const state = (given, writes, why) => ({ kind: 'state', given: () => given, values: [null], why, writes });
// A state of the app's own (useModalState.js), as it starts.
const modalStart = (name) => Number(SOURCES.get('hooks/useModalState.js').match(new RegExp(`\\[${name}, *\\w+\\] *= useOrgBoundState\\(resets, (\\d+)\\)`))[1]);
const NEW_JOB = (extra = {}) => ({ settings: {}, vehicles: [], vehicleTypes: ['van'], opportunities: [], ...extra });
const EXCEPTIONS = {
    'components/layout/ModalLayer.jsx {taskReminderSnoozeH}': state({ taskReminderSnoozeH: modalStart('taskReminderSnoozeH') }, { setTaskReminderSnoozeH: 2 }, 'this select alone sets it'),
    'components/layout/ModalLayer.jsx {taskReminderSnoozeM}': state({ taskReminderSnoozeM: modalStart('taskReminderSnoozeM') }, { setTaskReminderSnoozeM: 2 }, 'this select alone sets it'),
    'components/layout/ModalLayer.jsx {taskDueSnoozeH}': state({ taskDueSnoozeH: modalStart('taskDueSnoozeH') }, { setTaskDueSnoozeH: 2 }, 'this select alone sets it'),
    'components/layout/ModalLayer.jsx {taskDueSnoozeM}': state({ taskDueSnoozeM: modalStart('taskDueSnoozeM') }, { setTaskDueSnoozeM: 2 }, 'this select alone sets it'),
    'components/modals/CoachingNoteDialog.jsx {teamId}': state({ teams: list('t1') }, { setTeamId: 2 }, 'the first of the teams it is handed; the dialog mounts anew'),
    'components/modals/CsvImportModal.jsx {c.action}': state({ c: { action: 'skip' } }, { setConflictAction: 2, setConflicts: 6 }, "the import's plan starts every conflict at skip (importLinks.js, userImport.js)"),
    "components/modals/ImportWindow.jsx {mapping[field.key] !== undefined ? mapping[field.key] : ''}": state({ field: { key: 'name' }, headers: ['Name'], firstRow: ['Acme'], mapping: {}, confidence: {} },
        { onPick: 2, 'components/modals/CsvImportModal.jsx setFieldMapping': 3, 'components/modals/LeadImportModal.jsx setFieldMapping': 3 }, "each file's own columns, matched as it is read by the window that hands them in"),
    'components/modals/OpportunityModal.jsx {newActivity.type}': state({ newActivity: { type: 'Call' } }, { 'setNewActivity.type': 2 }, 'the History tab\'s draft starts at Call, here and after a save'),
    "components/modals/UserModal.jsx {formData.prefix || ''}": state({}, { 'setFormData.prefix': 2 }, 'a new member only: no stored row opens in this window'),
    "components/modals/UserModal.jsx {formData.userType || 'User'}": state({}, { 'setFormData.userType': 3 }, 'a new member only: no stored row opens in this window'),
    'Tabs/AccountsTab.jsx {hasPipe}': state({ currentFilters: {} }, { setHasPipe: 4 }, "the tab's own filters, set by this panel alone and kept nowhere"),
    "Tabs/DispatchTab.jsx {JOB_LINE_TYPES.includes(l.itemType) ? l.itemType : 'part'}": read((v) => ({ l: { itemType: v } }), 'cleanInvoiceLines reads every other word as a part too, so what is drawn is what is billed'),
    'Tabs/DispatchTab.jsx {filter}': state({}, { setFilter: 2 }, 'all, until picked here'),
    "Tabs/DispatchTab.jsx {appliedTemplate ? appliedTemplate.id : ''}": state(NEW_JOB(), { setAppliedTemplate: 9 }, "each names a template found on the org's list in the same press"),
    'Tabs/DispatchTab.jsx {newJobForm.trade}': state(NEW_JOB(), { 'setNewJobForm.trade': 10 }, 'New Job starts empty and nothing stored opens in it; a template sets no category'),
    'Tabs/DispatchTab.jsx {newJobForm.jobType}': state(NEW_JOB(), { 'setNewJobForm.jobType': 11 }, 'the same; a category picked anew drops a type it does not offer'),
    'Tabs/DispatchTab.jsx {newJobForm.priority}': state(NEW_JOB(), { 'setNewJobForm.priority': 10 }, "normal, or a template's through templatePriority, which drops a word that is none of ours"),
    "Tabs/DispatchTab.jsx {newJobForm.requiredVehicleType || ''}": state(NEW_JOB(), { 'setNewJobForm.requiredVehicleType': 10 }, "a template's only while the fleet has the class (applyJobTemplate)"),
    'Tabs/DispatchTab.jsx {newJobForm.opportunityId}': state(NEW_JOB(), { 'setNewJobForm.opportunityId': 10 }, 'a won deal of the list, from its own row; the form covers every way to move the deal'),
    "Tabs/PipelineTab.jsx {draftPipeline || ''}": state({ allPipelines: list('p1'), activePipeline: { id: 'p1' } }, { setDraftPipeline: 4 }, "the pipeline on screen, read by defaultPipelineOf where the one kept is gone"),
    'Tabs/QuotesTab.jsx {sortBy}': state({}, { setSortBy: 2 }, 'name, until picked here'),
    'Tabs/QuotesTab.jsx {form.category}': { kind: 'derived', given: (v) => ({ form: { category: v }, products: [{ id: 'p', category: v }], settings: {} }), values: ['zz'], why: "the choices are read off the products, the one edited among them", writes: {} },
    'Tabs/ReportsTab.jsx {reportsRep}': read((v) => ({ repPick: v, rAllReps: list('u1') }), 'pickIn (reportScope.js) answers none for one the choices lack, and none draws no select', {}, ['u1']),
    'Tabs/ReportsTab.jsx {reportsTeam}': read((v) => ({ teamPick: v, rAllTeams: list('t1') }), 'pickIn, the same', {}, ['t1']),
    'Tabs/ReportsTab.jsx {reportsTerritory}': read((v) => ({ territoryPick: v, rAllTerritories: list('East') }), 'pickIn, the same', {}, ['East']),
    'Tabs/ReportsTab.jsx {reportTimePeriod}': state({ fy: 2027 }, { setReportTimePeriod: 2 }, 'all, until picked here'),
    'Tabs/ReportsTab.jsx {reportCompareTo}': state({}, { setReportCompareTo: 2 }, 'the previous quarter, until picked here'),
    'Tabs/ReportsTab.jsx {fieldId}': state({ filters: [{ id: 'f', label: 'F', ops: ['eq'] }] }, { setFieldId: 3 }, "the source's first filter, set again whenever the source changes"),
    'Tabs/ReportsTab.jsx {op}': state({ filters: [{ id: 'f', label: 'F', ops: ['eq'] }], f: { ops: ['eq'] } }, { setOp: 4 }, "the filter's first operator, set again with the filter"),
    "Tabs/ReportsTab.jsx {value || f.options[0]?.value || ''}": state({ f: { kind: 'choice', options: list('a') } }, { setValue: 7 }, "the filter's first choice, set again with the filter"),
    'Tabs/ReportsTab.jsx {draft.cadence}': read((v) => ({ report: { config: { delivery: { cadence: v } } }, currentUserId: 'u' }), 'cleanDelivery, which the delivery runs by too'),
    'Tabs/ReportsTab.jsx {draft.weekday}': read((v) => ({ report: { config: { delivery: { cadence: 'weekly', weekday: v } } }, currentUserId: 'u' }), 'cleanDelivery, which the delivery runs by too'),
    'Tabs/ReportsTab.jsx {draft.dayOfMonth}': read((v) => ({ report: { config: { delivery: { cadence: 'monthly', dayOfMonth: v } } }, currentUserId: 'u' }), 'cleanDelivery, which the delivery runs by too'),
    'Tabs/ReportsTab.jsx {repIdSC}': read((v) => ({ selectedRepSC: v, myIdHere: v, repChoicesSC: list('u1') }), 'the scorecard is of the one named here: a member it lacks falls to the first, on the select and in its figures alike'),
    'Tabs/ReportsTab.jsx {builderPeriod}': state({}, { setBuilderPeriod: 4 }, "all; a saved report's is one of REPORT_PERIODS or all (openSavedReport), a prompt's the prompt reader's"),
    'Tabs/ReportsTab.jsx {selectedRep}': state({ named: [], canSeeAll: true }, { setSelectedRep: 2 }, 'all reps, until picked here'),
    'Tabs/ReportsTab.jsx {days}': state({}, { setDays: 2 }, '30, until picked here'),
    'Tabs/SalesManagerTab.jsx {planYear}': state({ planYear: 2027, thisYear: 2027 }, { setQuotaYear: 6 }, "this fiscal year, until one of the years offered is picked"),
    'Tabs/settings/company/CompanyCalendarDetail.jsx {formMonth}': state({ now: new Date(2026, 11, 23) }, { setFormMonth: 3 }, 'this month; a holiday is added here, never opened again'),
    "Tabs/settings/company/FiscalYearDetail.jsx {startMonth === null ? '' : String(startMonth)}": read((v) => ({ settings: { fiscalYearStart: v } }), 'fiscalYearDetail: a start that is no month is one never set, on every screen'),
    'Tabs/settings/company/FiscalYearDetail.jsx {periods}': read((v) => ({ settings: { quotaPeriods: v } }), 'cleanQuotaPeriods, which the quota board reads by too'),
    'Tabs/settings/data/ExportDetail.jsx {adHocScope}': state({}, { setAdHocScope: 2 }, 'accounts, until picked here'),
    'Tabs/settings/data/ExportDetail.jsx {adHocFmt}': state({}, { setAdHocFmt: 2 }, 'CSV, until picked here'),
    'Tabs/settings/data/ExportDetail.jsx {type}': state({}, { setType: 2 }, 'an access request, until picked here'),
    'Tabs/settings/data/FeaturesDetail.jsx {modelOf(aiSettings)}': read((v) => ({ aiSettings: { model: v } }), 'modelOf: the model an AI request asks for is read by it too'),
    'Tabs/settings/data/FeaturesDetail.jsx {fallbackOf(aiSettings)}': read((v) => ({ aiSettings: { fallback: v } }), 'fallbackOf: an AI request falls back by it too'),
    'Tabs/settings/data/FeaturesDetail.jsx {aiAccessOf(aiSettings).value}': read((v) => ({ aiSettings: { availableTo: v } }), 'aiAccessOf: who may use AI is decided by it too (mayUseAi)'),
    'Tabs/settings/dispatch/DispatchJobTypesDetail.jsx {newType.categoryId}': state({ cats: [] }, { 'setNewType.categoryId': 4 }, 'All categories; a category removed leaves it (removeCat)'),
    'Tabs/settings/dispatch/DispatchSkillsDetail.jsx {newSkill.category}': state({}, { 'setNewSkill.category': 3 }, 'a new skill starts at Field; a stored one\'s category is not opened here'),
    'Tabs/settings/people/UsersDetail.jsx {expiry}': state({}, { setExpiry: 2 }, '7 days, until picked here'),
    'Tabs/settings/people/UsersDetail.jsx {statusFilter}': state({}, { setStatusFilter: 2 }, 'All, until picked here'),
    'Tabs/settings/people/UsersDetail.jsx {roleFilter}': state({}, { setRoleFilter: 2 }, 'All, until picked here'),
    'Tabs/settings/quoting/ProductTypesDetail.jsx {t.lineKind}': read((v) => ({ t: cleanProductTypes([{ id: 'x', name: 'X', lineKind: v }])[0] }), 'the panel opens on cleanProductTypes, as the settings save stores them', { cleanProductTypes: 4 }),
    'Tabs/settings/quoting/ProductTypesDetail.jsx {newKind}': state({}, { setNewKind: 3 }, 'part, until picked here'),
    'Tabs/settings/salesProcess/CustomFieldsDetail.jsx {newType}': state({}, { setNewType: 4 }, 'Text, until picked here'),
    'Tabs/settings/salesProcess/KPIThresholdsDetail.jsx {newKPI.unit}': state({}, { 'setNewKPI.unit': 4 }, 'a new KPI starts from BLANK_KPI, here and after an add'),
    'Tabs/settings/salesProcess/PipelinesDetail.jsx {moving.to}': state({ moving: { from: 'a', to: 'b' }, pipelines: list('a', 'b') }, { 'setMoving.to': 4 }, 'askMove opens on the first other pipeline; the list cannot change under the open window'),
};

// ── The guard ────────────────────────────────────────────────────────────────────────────────────────────────────

// Selects made up here: the first two of each kind are right, every other is wrong in one way.
const MADE = `const LIST = ['a', 'b'];
const pass = (v) => v || 'a', clean = (v) => (LIST.includes(v) ? v : 'a');
export const Held = ({ value }) => <div><select value={value}>{value && !LIST.includes(value) && <option value={value} disabled>{value} (not here)</option>}{LIST.map((x) => <option key={x} value={x}>{x}</option>)}</select></div>;
export const Mapped = ({ mapped }) => <div><select value={mapped}>{LIST.map((x) => <option key={x} value={x}>{x}</option>)}</select></div>;
export const Placeholder = ({ place }) => <div><select value={place}><option value="" disabled>Pick one</option><option value="a">A</option></select></div>;
export const Other = ({ mine, theirs }) => <div><select value={mine}>{!LIST.includes(theirs) && <option value={theirs} disabled>{theirs}</option>}<option value="a">A</option></select></div>;
export const Live = ({ live }) => <div><select value={live}>{!LIST.includes(live) && <option value={live}>{live}</option>}<option value="a">A</option></select></div>;
export const Mute = ({ mute }) => <div><select value={mute}>{!LIST.includes(mute) && <option value={mute} disabled>Something</option>}<option value="a">A</option></select></div>;
export const Beside = ({ beside }) => <div><select value={beside}>{LIST.map((x) => <option key={x} value={x}>{x}</option>)}</select><select value="a">{!LIST.includes(beside) && <option value={beside} disabled>{beside}</option>}<option value="a">A</option></select></div>;
export const Reads = ({ stored }) => { const v = clean(stored); return <div><select value={v}><option value="a">A</option><option value="b">B</option></select></div>; };
export const Passes = ({ odd }) => { const w = pass(odd); return <div><select value={w}><option value="a">A</option><option value="b">B</option></select></div>; };
export const Lost = ({ lost }) => <div><select value={lost}>{gone.map((x) => <option key={x} value={x}>{x}</option>)}</select></div>;
// <select value={commented}></select>
`;
const cutsOf = (rows, file, source) => rows.flatMap(([key, given]) => readFile(file, source).selects.filter((s) => s.key === key).map((select) => ({ key, select, given: Object.keys(given('zz')) })));
const MADE_ROWS = [['value', 'value'], ['mapped', 'mapped'], ['place', 'place'], ['mine', 'mine'], ['live', 'live'], ['mute', 'mute'], ['beside', 'beside'], ['v', 'stored'], ['w', 'odd'], ['lost', 'lost']]
    .map(([expr, prop]) => [`made.jsx {${expr}}`, (v) => ({ [prop]: v, ...(expr === 'mine' ? { theirs: 'gone' } : {}) })]);

let read0, selects, drawn;
const LEDGERS = { ...HAND_DRAWN, ...EXCEPTIONS };
const givenOf = (key) => (HAND_DRAWN[key] ? HAND_DRAWN[key][0] : EXCEPTIONS[key].given);
before(async () => {
    read0 = new Map([...SOURCES].map(([f, s]) => [f, readFile(f, s)]));
    selects = [...read0.values()].flatMap((r) => r.selects);
    const cuts = selects.filter((s) => s.runs && LEDGERS[s.key]).map((select) => ({ key: select.key, select, given: Object.keys(givenOf(select.key)('zz')) }));
    drawn = await drawnBy([...cuts, ...cutsOf(MADE_ROWS, 'made.jsx', MADE)]);
});
/** A draw's fault in words, a name the cut could not find among them. */
const faultOf = (key, given, judge) => { try { return judge(show(drawn[key], given)); } catch (e) { return String(e.message).split('\n')[0]; } };

test('HS1 THE GUARD: every select of src stands in one class, and every option carries its value', () => {
    assert.deepEqual([...read0.values()].flatMap((r) => r.faults), []);
    const run = selects.filter((s) => s.runs).map((s) => s.key);
    assert.deepEqual(run.filter((k, i) => run.indexOf(k) !== i), [], 'two selects of one file read alike: tell them apart, or one goes unproved');
    assert.deepEqual(selects.filter((s) => s.runs && !LEDGERS[s.key]).map((s) => `${s.file}:${s.line} ${s.key}`), [], 'a select that draws no held value: use HeldSelect (src/components/ui/HeldSelect.jsx)');
    assert.deepEqual(Object.keys(LEDGERS).filter((k) => !run.includes(k)), [], 'a ledger names a select that is gone');
    assert.deepEqual(Object.keys(HAND_DRAWN).filter((k) => EXCEPTIONS[k]), []);
    // The scan sees every one: the counts as they stand, each class by itself.
    const count = (cls) => selects.filter((s) => s.cls === cls).length;
    assert.deepEqual({ literal: count('literal'), run: count('run'), held: count('HeldSelect'), hand: Object.keys(HAND_DRAWN).length, exceptions: Object.keys(EXCEPTIONS).length }, { literal: 5, run: 108, held: 42, hand: 66, exceptions: 57 });
});

test('HS2 every hand-drawn select draws a value its list lacks as itself, disabled, and a listed one as its choice — RUN', () => {
    const faults = Object.entries(HAND_DRAWN).flatMap(([key, [given, listed, words]]) => [
        [`off the list: ${faultOf(key, given(V), (o) => heldFault(o, V, words))}`, `listed: ${faultOf(key, given(listed), (o) => (o ? landsFault(o) : 'not drawn'))}`],
    ].flat().filter((f) => !f.endsWith(': ')).map((f) => `${key} — ${f}`));
    assert.deepEqual(faults, []);
});

test('HS3 every exception lands on one of its choices whatever can reach it — RUN — and its writers are the ones counted', () => {
    const faults = Object.entries(EXCEPTIONS).flatMap(([key, { kind, given, values, why, writes }]) => {
        const out = values.map((v) => [v, faultOf(key, given(v), landsFault)]).filter(([, f]) => f).map(([v, f]) => `${JSON.stringify(v)}: ${f}`);
        if (!values.some((v) => { try { return show(drawn[key], given(v)); } catch { return false; } })) out.push('never drawn');
        for (const [name, n] of Object.entries(writes)) { const now = writers(read0.get((name.includes(' ') ? name : key).split(' ')[0]).ast, name.split(' ').at(-1)); if (now !== n) out.push(`${name} ${now} times, not ${n}: read the new writer`); }
        if (kind === 'state' && !Object.keys(writes).length) out.push('a state with no writer counted');
        if (!why || /no screen writes/i.test(why)) out.push('a why that names no writer or reader: a restore or a request can write it');
        return out.map((f) => `${key} — ${f}`);
    });
    assert.deepEqual(faults, []);
});

test('HS4 the components that draw a select for others are these, each used this often', () => {
    assert.deepEqual([...read0.values()].flatMap((r) => r.drawers).sort(), Object.keys(WRAPPERS).sort());
    assert.deepEqual(Object.fromEntries(Object.keys(WRAPPERS).map((k) => [k, selects.filter((s) => s.cls === k.split(' ')[1]).length])), Object.fromEntries(Object.entries(WRAPPERS).map(([k, w]) => [k, w.uses])));
});

test('HS5 HeldSelect: what its options lack is itself, disabled; what they hold is theirs, however they are written', async () => {
    const key = 'components/ui/HeldSelect.jsx {v}';
    const opt = (value, words = String(value)) => h('option', { key: value, value }, words);
    const at = (value, children, more = {}) => show(drawn[key], { value, children, held: 'not in your things', label: undefined, none: '— Choose —', ...more }).filter((o) => o.on).map((o) => [o.value, o.words, o.off]);
    assert.deepEqual(at('zz', [opt('a')]), [['zz', 'zz (not in your things)', true]]);
    assert.deepEqual(at('zz', [opt('a')], { label: 'A thing' }), [['zz', 'A thing (not in your things)', true]]);
    assert.deepEqual(at('a', [opt('a'), opt('b')]), [['a', 'a', false]]);
    assert.deepEqual(at(7, [opt(7, 'Seven')]), [['7', 'Seven', false]], 'a number is its own option');
    assert.deepEqual(at('b', h(Fragment, null, opt('a'), h('optgroup', { label: 'G' }, opt('b')))), [['b', 'b', false]], 'inside a fragment and a group');
    assert.deepEqual(at('A', [opt('a')]), [['A', 'A (not in your things)', true]], 'never matched loosely');
    for (const none of ['', null, undefined]) assert.deepEqual([at(none, [opt('a')]), at(none, [opt('', 'None'), opt('a')])], [[['', '— Choose —', true]], [['', 'None', false]]]);
    assert.throws(() => at('a', h('div', null, opt('a'))), /option/, 'a child it cannot read is no empty list');
    assert.deepEqual(at('zz', [null, false, opt('a')]), [['zz', 'zz (not in your things)', true]]);
});

test('HS6 the guard fails what it is for: selects made up, each wrong in one way', () => {
    const held = (expr, prop = expr, more = {}) => faultOf(`made.jsx {${expr}}`, { [prop]: V, ...more }, (o) => heldFault(o, V));
    assert.equal(held('value'), '', 'the right one passes');
    assert.equal(held('mapped'), '0 options stand for "zz"');
    assert.equal(held('place'), '0 options stand for "zz"', 'a disabled placeholder is no held value');
    assert.equal(held('mine', 'mine', { theirs: 'gone' }), '0 options stand for "zz"', 'nor one drawn for another value');
    assert.equal(held('beside'), '0 options stand for "zz"', 'nor one inside another select');
    assert.equal(held('live'), 'it reads "zz", a choice');
    assert.equal(held('mute'), 'it says "Something"');
    assert.equal(held('lost'), 'gone is not defined', 'a list renamed is no empty list');
    const lands = (expr, prop) => JUNK.map((v) => faultOf(`made.jsx {${expr}}`, { [prop]: v }, landsFault)).filter(Boolean).length;
    assert.deepEqual([lands('v', 'stored'), lands('w', 'odd') > 0], [0, true], 'a reader that hands its input back is no reader');

    const faults = (jsx, file = 'made.jsx') => readFile(file, `const X = () => <div>${jsx}</div>;`).faults.map((f) => f.replace(/^\S+ /, ''));
    assert.deepEqual(faults('<select value={x}><option>A</option></select>'), ['an <option> with no value: its words are its value']);
    assert.deepEqual(faults('<select onChange={f}><option value="a">A</option></select>'), ['a select with no value of its own']);
    assert.deepEqual(faults('{React.createElement("select", { value })}'), ['a select made by createElement']);
    for (const none of ['', ' held=""']) assert.deepEqual(faults(`<HeldSelect value={x}${none}><option value="a">A</option></HeldSelect>`), ['<HeldSelect> with no held words']);
    for (const kid of ['{children}', '{rows}', '<Row/>', '{rows.map(rowOf)}']) assert.deepEqual(faults(`<HeldSelect value={x} held="not here">${kid}</HeldSelect>`), ['<HeldSelect> with a child it cannot read'], kid);
    assert.deepEqual(faults('<HeldSelect value={x} held="not here">{children}</HeldSelect>', PASSES_CHILDREN[0]), []);
    assert.deepEqual(faults('<HeldSelect value={x} held="not here"><><option value="">None</option></>{on && <option value="b">B</option>}{on ? null : rows.map((r) => <option key={r} value={r}>{r}</option>)}</HeldSelect>'), []);

    const classes = (jsx) => readFile('made.jsx', `const X = () => <div>${jsx}</div>;`).selects.map((s) => [s.cls, s.runs]);
    assert.deepEqual(classes("<select value={on ? 'a' : 'b'}><option value=\"a\">A</option><option value=\"b\">B</option></select>"), [['literal', false]]);
    assert.deepEqual(classes("<select value={on ? 'a' : 'c'}><option value=\"a\">A</option><option value=\"b\">B</option></select>"), [['run', true]], 'a word written that is no option');
    assert.deepEqual(classes('<select value="a">{on && <option value="a">A</option>}</select>'), [['run', true]], 'an option only sometimes there');
    assert.deepEqual(classes("<HeldSelect value={LIST.includes(x) ? x : 'a'} held=\"not here\"><option value=\"a\">A</option></HeldSelect>"), [['HeldSelect', true]], 'a value put on the list before it is asked');
    // Every wrapper that draws a held value, and every way a value is put on the list on its way in.
    const runs = (value, above = '', tag = 'HeldSelect') => readFile('made.jsx', `const X = ({ x, form }) => { ${above} return <div><${tag} value={${value}} held="not here"/></div>; };`).selects[0].runs;
    for (const tag of Object.keys(WRAPPERS).filter((k) => WRAPPERS[k].held).map((k) => k.split(' ')[1])) assert.deepEqual([runs("LIST.includes(x) ? x : 'a'", '', tag), runs('x', '', tag)], [true, false], tag);
    for (const put of ['known(form.x)', "(LIST.includes(x) && x) || 'a'", "(LIST.includes(x) ? x : null) || 'a'", 'known(x)?.id ?? x', 'known(x).id', "x || (on ? 'a' : 'b')"]) assert.equal(runs(put), true, put);
    for (const [put, above] of [['v', 'const v = known(x);'], ["v || ''", "const v = LIST.includes(x) ? x : 'a';"], ['v', 'const { value: v } = known(x);']]) assert.equal(runs(put, above), true, above);
    for (const [plain, above] of [['form.x'], ["form.x || 'a'"], ["x ?? ''"], ['v', "const [v, setV] = useState('');"], ['v', "const v = form.x || '';"]]) assert.equal(runs(plain, above), false, plain);
    assert.equal(readFile('made.jsx', MADE).selects.some((s) => s.key.includes('commented')), false);
    assert.deepEqual(readFile('made.jsx', 'export const Pick = ({ v }) => <select value={v}/>; function Bare() { return <HeldSelect value={v} held="x"/>; }').drawers, ['made.jsx Pick', 'made.jsx Bare']);

    const calls = (code, name) => writers(readFile('made.jsx', code).ast, name);
    assert.equal(calls("const [a, setA] = useState(''); setA('x'); const b = <Row onPick={setA}/>;", 'setA'), 3, 'one handed on is a writer too');
    assert.deepEqual([["setF((f) => ({ ...f, k: 1 }))", 1], ["setF((f) => ({ ...f, j: 1 }))", 0], ['setF(row)', 1], ['setF({ ...row, j: 1 })', 1], ['setF((f) => ({ ...f, [name]: 1 }))', 1]].map(([code]) => calls(code, 'setF.k')), [1, 0, 1, 1, 1]);
});
