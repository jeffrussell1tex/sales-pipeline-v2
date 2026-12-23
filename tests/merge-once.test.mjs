// THE GUARD (state §0.331, guide §18b163; OPEN_ITEMS "Left by §0.330" (b); Jeff, 4 Dec: "Fix the {{field}} leak"):
// a merge field is read in once, from the text the rule's author wrote — never from a record's own words.
//
// The leak: a rule left with no subject, Slack message or task title spliced the record's name into its default text
// FIRST and then ran renderMerge over the result, so a web-form visitor who typed `{{score}}` as their name had the
// lead's fields read in — and a send_email left with no To on a lead event mailed that subject to the visitor.
//
//   RULE    renderMerge reads each field once: a value that holds `{{x}}` is written as it stands, never read again;
//           mergedOr merges the author's text and hands a default back as written.
//   TASK    taskFromAction: a blank title is the default as written; the author's title and notes merged once.
//   ENGINE  dispatchAutomations, the database, Resend and Slack faked: a rule with every text left blank, on a lead whose
//           name is `{{score}} {{email}}` — the email subject, the email body, the Slack message and the task title each
//           carry the name as typed and no field of the lead; a rule with its own text merges it once. The email on a member's
//           lead; a web-form lead's address is never mailed by a rule (§0.343 — tests/rule-mail.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import { ROOT } from './gates/engine.mjs';   // its import hooks fake the database, so the engine loads as it runs

const read = (f) => readFileSync(new URL(f, ROOT), 'utf8');
const filesUnder = (dir) => readdirSync(new URL(dir, ROOT), { recursive: true })
    .map((f) => `${dir}/${String(f).split('\\').join('/')}`)
    .filter((f) => /\.(m?js|jsx)$/.test(f) && !f.includes('node_modules'));
const TYPED = '{{score}} {{email}}';   // what a visitor types as their first name to read the lead's fields in
const LEAD = { id: 'lead_web_m1', first_name: TYPED, last_name: '{{id}}', company: null, email: 'visitor@outside.test', phone: null, source: 'Web Form', status: 'New', score: 72, assigned_to: null, owner_id: null };
const leaked = (s) => /\b72\b|visitor@outside\.test|lead_web_m1/.test(String(s));

// ── RULE ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('RULE: renderMerge reads each field once; mergedOr merges the author\'s text and hands a default back as written', async () => {
    const { renderMerge, mergedOr } = await import(new URL('src/utils/automationEvents.js', ROOT).href);
    assert.equal(renderMerge('Re: {{first_name}}', LEAD), `Re: ${TYPED}`, 'a value holding {{x}} is written as it stands');
    assert.equal(renderMerge('{{first_name}} / {{last_name}}', LEAD), `${TYPED} / {{id}}`);
    assert.equal(mergedOr('Re: {{first_name}} ({{score}})', `Automation: ${TYPED}`, LEAD), `Re: ${TYPED} (72)`, 'the author\'s text merged');
    assert.equal(mergedOr('', `Automation: ${TYPED}`, LEAD), `Automation: ${TYPED}`, 'a default handed back as written');
    for (const blank of [undefined, null, '']) assert.equal(mergedOr(blank, 'D {{score}}', LEAD), 'D {{score}}', String(blank));
    assert.equal(mergedOr('{{score}}', 'D', null), '{{score}}', 'no record: a field stays visible');
});

// ── TASK ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('TASK: a blank title is the default as written; the author\'s title and notes are merged once', async () => {
    const { taskFromAction } = await import(new URL('src/utils/automationEvents.js', ROOT).href);
    const blank = taskFromAction({ type: 'create_task', params: {} }, 'lead.created', LEAD, { id: 't1' });
    assert.equal(blank.title, `Follow up — ${TYPED} {{id}}`, 'the record\'s name as typed, no field read in');
    assert.ok(!leaked(blank.title), blank.title);
    assert.equal(blank.description, null, 'no notes of the author\'s: none — never the record\'s words');
    const own = taskFromAction({ type: 'create_task', params: { title: 'Call {{first_name}} ({{score}})', notes: 'Score {{score}}, name {{last_name}}' } }, 'lead.created', LEAD, { id: 't2' });
    assert.equal(own.title, `Call ${TYPED} (72)`);
    assert.equal(own.description, 'Score 72, name {{id}}');
});

// ── ENGINE ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const run = async (actions, data = LEAD, opts = { outside: true }) => {
    const G = globalThis.__gates;
    const { dispatchAutomations } = await import(new URL('netlify/functions/dispatch-automations.mjs', ROOT).href);
    const rule = { id: 'auto_m1', orgId: 'org_m', name: 'Web lead', triggerEvent: 'lead.created', active: true, conditions: [], actions, runCount: 0 };
    const rowsWas = G.rows, opsWas = G.ops, keyWas = process.env.RESEND_API_KEY, fetchWas = globalThis.fetch;
    G.rows = { automations: [rule], settings: [{ orgId: 'org_m', extra: { slackConfig: { webhookUrl: 'https://hooks.slack.com/services/T0/B0/X', enabled: true } } }] };
    G.ops = [];
    process.env.RESEND_API_KEY = 're_test_merge_once';
    const mails = [], posts = [];
    globalThis.fetch = async (url, init) => {
        const body = JSON.parse(init.body);
        if (String(url).includes('api.resend.com')) { mails.push(body); return { ok: true, json: async () => ({ id: 'm1' }), text: async () => '' }; }
        posts.push(body); return { ok: true, text: async () => 'ok' };
    };
    const ops = G.ops;
    try { await dispatchAutomations('org_m', 'lead.created', data, opts); }
    finally { globalThis.fetch = fetchWas; G.rows = rowsWas; G.ops = opsWas; if (keyWas === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = keyWas; }
    const tasks = ops.filter((o) => o.kind === 'insert' && o.table === 'tasks').map((o) => o.given);
    const runs = ops.filter((o) => o.kind === 'insert' && o.table === 'automation_runs').map((o) => o.given);
    return { mails, posts, tasks, runs };
};

test('ENGINE: a rule left blank — its email, Slack message and task carry the visitor\'s name as typed, no field of the lead', async () => {
    const { mails, posts, tasks, runs } = await run([
        { type: 'send_email', params: {} },
        { type: 'send_slack', params: {} },
        { type: 'create_task', params: {} },
    ]);
    // REVERSED BY DESIGN (§0.343; Jeff, 8 Dec: "Skip it, say why"): a web-form lead's address is not mailed by a rule — the
    // send skipped and said on the run. The email's §0.331 asserts run on a member's lead, below.
    assert.equal(mails.length, 0, 'a web-form lead\'s address is not mailed by a rule (§0.343)');
    assert.ok(runs[0].error.includes("send_email: skipped — a web-form lead's address is not mailed by a rule"), runs[0].error);
    assert.equal(posts.length, 1, `one Slack post: ${posts.length}`);
    assert.ok(posts[0].blocks[0].text.text.includes(`Lead created — ${TYPED} {{id}}`), posts[0].blocks[0].text.text);   // the default's words since §0.428
    assert.ok(!leaked(JSON.stringify(posts[0].blocks[0])), 'no field of the lead in the message');
    assert.equal(tasks.length, 1, `one task: ${tasks.length}`);
    assert.equal(tasks[0].title, `Follow up — ${TYPED} {{id}}`);
    assert.equal(tasks[0].description, null, 'no notes of the author\'s: none');
});

test('ENGINE: a member\'s own lead (no outside) — the email\'s subject and body the default as written, to the lead\'s own address', async () => {
    const { mails } = await run([{ type: 'send_email', params: {} }], LEAD, {});
    assert.equal(mails.length, 1, `one mail: ${mails.length}`);
    assert.deepEqual(mails[0].to, ['visitor@outside.test'], 'a blank To on a member\'s lead: the lead\'s own address');
    assert.equal(mails[0].subject, `Lead created — ${TYPED} {{id}}`, 'the subject: the default as written');
    assert.ok(!leaked(mails[0].subject) && !leaked(mails[0].text), `${mails[0].subject} | ${mails[0].text}`);
    assert.equal(mails[0].text, `Lead created — ${TYPED} {{id}}`, 'the body: the default as written');
});

test('ENGINE: a rule\'s own text is merged once — the fields it names read in, the visitor\'s {{x}} left as typed', async () => {
    const { mails, posts, tasks } = await run([
        { type: 'send_email', params: { to: 'rep@org.test', subject: 'New lead {{first_name}} ({{score}})', body: 'Reach {{email}}' } },
        { type: 'send_slack', params: { message: 'Lead {{first_name}} scored {{score}}' } },
        { type: 'create_task', params: { title: 'Call {{first_name}}' } },
    ]);
    assert.equal(mails[0].subject, `New lead ${TYPED} (72)`);
    assert.equal(mails[0].text, 'Reach visitor@outside.test');
    assert.ok(posts[0].blocks[0].text.text.includes(`Lead ${TYPED} scored 72`), posts[0].blocks[0].text.text);
    assert.equal(tasks[0].title, `Call ${TYPED}`);
});

// ── WIRING ────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The expanders and what each call hands them to merge, as written — the text a rule's or a template's author wrote,
// never a string a record's words were spliced into (the map of 4 Dec: these are every expander under src/ and
// netlify/functions). A function that hands its own parameter, or what it reads off one, to an expander is an expander
// too (the reviews of 4 Dec: `renderForContact`, `taskFromAction`, the components that hand a template on, down to
// SettingsTab, which reads the org's settings itself) — found by the scan, named here with its uses: a call by its first
// argument, a component's use by the attributes (and children) that feed it, a callback by the call it is handed to. A
// new call, a changed argument, a new expander or a new wrapper is a change to name here.
const NAMES = ['renderMerge', 'mergedOr', 'renderTemplate', 'renderForContact', 'taskFromAction', 'executeAction', 'TemplatePicker', 'TemplateEditor', 'EmailTemplatesDetail', 'AdminView'];
const CALLS = {
    'src/utils/automationEvents.js': [
        'renderMerge(template)',                // mergedOr: the author's text, once
        'mergedOr(str(p.title, 500))',          // a create_task's title; its default never merged
        'renderMerge(str(p.notes, 5000))',      // a create_task's notes, the author's alone (none when blank)
    ],
    'src/utils/emailTemplates.js': [
        'renderTemplate(t.subject)',            // a rep's email template, the Admin's text
        'renderTemplate(t.body)',
    ],
    'src/Tabs/SettingsTab.jsx': [
        '<AdminView settings={settings}>',      // the org's settings, from the app (useApp) — the Admin's own stored text
    ],
    'src/Tabs/AdminView.jsx': [
        '<EmailTemplatesDetail settings={settings}>',   // its own `settings` prop, handed on
    ],
    'src/components/rails/ContactRail.jsx': [
        'templates.map(…)',                     // the picker's list, over the templates it is handed
        'renderForContact(t)',                  // the template picked, one of the org's (Settings → Email templates)
        'renderForContact(t)',                  // each template's subject in the picker
        '<TemplatePicker templates={emailTemplates}>',   // the org's templates, cleanEmailTemplates(settings.emailTemplates)
    ],
    'src/Tabs/settings/salesProcess/EmailTemplatesDetail.jsx': [
        'renderForContact(tpl)',                // the preview of the template the Admin is writing, on sample words
        '<TemplateEditor tpl={sel}>',           // the template picked in the Admin's own list
    ],
    'netlify/functions/dispatch-automations.mjs': [
        'rules.map(…)',                         // the org's own active rules for the event, read from the database
        'taskFromAction(action)',               // the rule's own action
        'mergedOr(p.subject)',                  // a send_email's subject; its default never merged
        'mergedOr(p.body)',                     // a send_email's body
        "mergedOr(String(p.message || '').trim())",   // a send_slack's message
        'executeAction(action)',                // each of the rule's own actions
    ],
};
// Every function that hands its own parameter (or what it reads off one) to an expander — what it is handed, named.
const WRAPPERS = {
    'src/utils/automationEvents.js': ['mergedOr', 'taskFromAction'],   // the author's text; the rule's action
    'src/utils/emailTemplates.js': ['renderForContact'],             // a template of the org's
    'src/Tabs/AdminView.jsx': ['AdminView'],                         // its `settings` prop, to the Email templates panel
    'src/components/rails/ContactRail.jsx': ['TemplatePicker', 'templates.map(…)'],   // its `templates` prop; the list's callback over them
    'src/Tabs/settings/salesProcess/EmailTemplatesDetail.jsx': ['TemplateEditor', 'EmailTemplatesDetail'],   // its `tpl` prop, the template being edited; the panel's `settings` prop
    'netlify/functions/dispatch-automations.mjs': ['executeAction', 'dispatchAutomations', 'rules.map(…)'],   // the rule's action; READS_STORED; each rule
};
// A wrapper whose callers hand it no text: what it merges it reads from the database by what it is handed. Not in NAMES —
// its calls are not read — and named here with the parameters that reach the text and why; a parameter more is refused.
const READS_STORED = {
    // The fourth since §0.421: the hourly job's rules, whole rows of the org as it read them in its turn (slack-verbatim holds the name).
    // The third since §0.428: its data is read beside the rules, in one Promise.all (the owner's name now), so the scan ties it to them.
    dispatchAutomations: { feeds: [1, 2, 3, 4], why: 'its org and event pick the org\'s own active rules, from the database or from the rows the hourly job read there; the text merged is the rule\'s, never what a caller hands it (its data is the record, merged into the rule\'s text)' },
};
// A `{{` token, counted where it is written (the reviews of 4 Dec): every string, template (String.raw's too) and regex
// whose text holds two opening braces however escaped; a regex — or a `RegExp(…)` of text written in pieces, a const
// read by its text, a piece not written here read as a field — that matches doubled braces round any field a merge
// syntax names and not the same words in other doubled brackets (`[{]{2}`, `\x7b`, `\{\s*\{`); one that does not
// compile; wherever each stands — a call's argument, a const, a helper, an indexOf parser. Every file is parsed — none
// skipped by a look at its text. A new one is named here: a fill's function in NAMES, any other text with why it is
// never filled.
const TOKEN_FILLS = {
    'src/utils/automationEvents.js': 2,         // renderMerge's pattern; mailTosRefused's test — a To holding one is refused, never filled (§0.343)
    'src/utils/emailTemplates.js': 1,           // renderTemplate's pattern
    'src/Tabs/settings/company/CompanyProfileDetail.jsx': 7,   // the quote header's preview, sample words into the Admin's own header (4); its help text (3)
    'src/Tabs/settings/integrations/AutomationsDetail.jsx': 5,  // the editor's placeholders and merge-field chips — written, never filled
    'src/Tabs/settings/salesProcess/EmailTemplatesDetail.jsx': 4,   // the insert button's token, its title, the body's placeholder — written, never filled
};
const astOf = (src) => parse(src, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true });
const walk = (node, visit, parent = null, key = null) => {
    if (Array.isArray(node)) { node.forEach((n) => walk(n, visit, parent, key)); return; }
    if (!node || typeof node.type !== 'string') return;
    visit(node, parent, key);
    for (const [k, v] of Object.entries(node)) if (k !== 'loc' && v && typeof v === 'object') walk(v, visit, node, k);
};
const braceToken = (s) => String(s ?? '').split('\\').join('').includes('{{');   // `\{\{`, `\{{2}` and `{{` alike
// The fields a merge syntax names — lower, upper, snake, dotted, kebab, a number, spaced — each tried in doubled braces.
const PROBES = ['{{x}}', '{{ x }}', '{{x.y}}', '{{ x.y }}', '{{X}}', '{{X_Y}}', '{{x-y}}', '{{1}}'];
const PAIRS = [['((', '))'], ['[[', ']]'], ['<<', '>>']];
// A pattern is a fill when its text holds two opening braces, or when it matches doubled braces and none of the same
// words in other doubled brackets; a fresh regex each try, its flags as written. One that does not compile is counted —
// a fill until it is named (fails closed).
const regexFill = (pattern, flags = '') => {
    if (braceToken(pattern)) return true;
    try {
        const hits = (p, pair) => { const m = new RegExp(pattern, flags).exec(p); return !!m && m[0].includes(pair); };
        return PROBES.some((p) => hits(p, '{{')) && !PROBES.some((p) => PAIRS.some(([o, c]) => hits(p.split('{{').join(o).split('}}').join(c), o)));
    } catch { return true; }
};
const piecesOf = (n) => (n?.type === 'BinaryExpression' && n.operator === '+' ? [...piecesOf(n.left), ...piecesOf(n.right)] : [n]);
// A pattern's text as written: a piece not written here (a name, a call, a template's `${}`) stands as a field, `x`.
const textOf = (n, consts) => (n?.type === 'StringLiteral' ? n.value
    : n?.type === 'TemplateLiteral' ? n.quasis.map((q, i) => (q.value.cooked ?? q.value.raw) + (i < n.expressions.length ? 'x' : '')).join('')
    : n?.type === 'TaggedTemplateExpression' ? n.quasi.quasis.map((q, i) => q.value.raw + (i < n.quasi.expressions.length ? 'x' : '')).join('')
    : n?.type === 'Identifier' && consts.has(n.name) ? textOf(consts.get(n.name), new Map())
    : 'x');
const literalFill = (n) => (n.type === 'StringLiteral' && braceToken(n.value))
    || (n.type === 'TemplateLiteral' && (braceToken(n.quasis.map((q) => q.value.cooked ?? '').join('')) || braceToken(n.quasis.map((q) => q.value.raw).join(''))));
const isRegExpCtor = (n) => ['NewExpression', 'CallExpression', 'OptionalCallExpression'].includes(n.type)
    && ((n.callee.type === 'Identifier' && n.callee.name === 'RegExp') || (/MemberExpression$/.test(n.callee.type) && !n.callee.computed && n.callee.property.name === 'RegExp'));
const fillAt = (n, consts = new Map()) => {
    if (literalFill(n)) return true;
    if (n.type === 'RegExpLiteral') return regexFill(n.pattern, n.flags);
    if (isRegExpCtor(n)) {
        const pieces = piecesOf(n.arguments[0]).map((p) => (p?.type === 'Identifier' && consts.has(p.name) ? consts.get(p.name) : p));
        if (pieces.some((p) => p && literalFill(p.type === 'TaggedTemplateExpression' ? p.quasi : p))) return false;   // the text that holds it is counted where it is written
        const flags = n.arguments[1] ? textOf(n.arguments[1], consts) : '';
        return regexFill(pieces.map((p) => textOf(p, consts)).join(''), flags === 'x' ? '' : flags);
    }
    return false;
};
const paramNames = (p) => (!p ? [] : p.type === 'Identifier' ? [p.name] : p.type === 'AssignmentPattern' ? paramNames(p.left)
    : p.type === 'ObjectPattern' ? p.properties.flatMap((q) => paramNames(q.value ?? q.argument)) : p.type === 'ArrayPattern' ? p.elements.flatMap(paramNames)
    : p.type === 'RestElement' ? paramNames(p.argument) : p.type === 'VariableDeclaration' ? p.declarations.flatMap((d) => paramNames(d.id)) : []);
// The names a function's body reads that it does not take as parameters — what a closure, a thunk or a lazy initializer
// carries in.
const readsOf = (fn) => {
    const own = new Set(fn.params.flatMap(paramNames));
    walk(fn.body, (n) => {   // a name it binds itself — a local, an inner callback's parameter — is its own
        if (n.type === 'VariableDeclarator') paramNames(n.id).forEach((x) => own.add(x));
        if (FUNCTIONS.includes(n.type)) { n.params.flatMap(paramNames).forEach((x) => own.add(x)); if (n.id) own.add(n.id.name); }
        if (n.type === 'CatchClause' && n.param) paramNames(n.param).forEach((x) => own.add(x));
    });
    const out = [];
    walk(fn.body, (n, p, k) => {
        if (n.type !== 'Identifier' || own.has(n.name)) return;
        if (/MemberExpression$/.test(p?.type) && k === 'property' && !p.computed) return;
        if (['ObjectProperty', 'ObjectMethod'].includes(p?.type) && k === 'key' && !p.computed) return;
        out.push(n.name);
    });
    return out;
};
const SELECTORS = ['find', 'findLast', 'filter', 'some', 'every', 'findIndex', 'findLastIndex', 'sort', 'toSorted'];   // a callback that only picks
// The names a value is read from — through members, calls (a getter handed in too), operators, templates and closures.
const rootsOf = (n) => {
    if (!n) return [];
    switch (n.type) {
        case 'Identifier': return [n.name];
        case 'MemberExpression': case 'OptionalMemberExpression': return rootsOf(n.object);
        case 'CallExpression': case 'OptionalCallExpression': case 'NewExpression': {
            const picks = /MemberExpression$/.test(n.callee.type) && SELECTORS.includes(keyName(n.callee.property));   // its test picks a row; the row is the object's
            const deps = /^use[A-Z]/.test(calleeName(n.callee) ?? '') && n.arguments.length > 1 && n.arguments.at(-1).type === 'ArrayExpression';   // a hook's deps: when it runs, never what it hands back
            return [...(picks ? [] : (deps ? n.arguments.slice(0, -1) : n.arguments).flatMap(rootsOf)),...(/MemberExpression$/.test(n.callee.type) ? rootsOf(n.callee.object) : rootsOf(n.callee))];
        }
        case 'LogicalExpression': case 'BinaryExpression': return [...rootsOf(n.left), ...rootsOf(n.right)];
        case 'ConditionalExpression': return [...rootsOf(n.consequent), ...rootsOf(n.alternate)];
        case 'TemplateLiteral': return n.expressions.flatMap(rootsOf);
        case 'TaggedTemplateExpression': return n.quasi.expressions.flatMap(rootsOf);
        case 'SequenceExpression': return n.expressions.flatMap(rootsOf);
        case 'AssignmentExpression': return rootsOf(n.right);
        case 'ArrowFunctionExpression': case 'FunctionExpression': return readsOf(n);
        case 'AwaitExpression': case 'UnaryExpression': case 'SpreadElement': case 'ParenthesizedExpression': return rootsOf(n.argument ?? n.expression);
        case 'ObjectExpression': return n.properties.flatMap((p) => rootsOf(p.value ?? p.argument));
        case 'ArrayExpression': return n.elements.flatMap(rootsOf);
        default: return [];
    }
};
const FUNCTIONS = ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'ObjectMethod', 'ClassMethod', 'ClassPrivateMethod'];
const CALL = ['CallExpression', 'OptionalCallExpression'];
const MUTATORS = ['push', 'unshift', 'splice', 'set', 'add'];   // a method that puts what it is handed into its object
const MAKERS = ['useCallback', 'memo', 'forwardRef'];           // a call that hands back the function it is handed
const keyName = (k) => (k?.type === 'Identifier' ? k.name : k?.type === 'StringLiteral' ? k.value : k?.type === 'PrivateName' ? k.id.name : null);
const calleeName = (c) => (c.type === 'Identifier' ? c.name : /MemberExpression$/.test(c.type) && !c.computed ? keyName(c.property) : null);
// What a value is bound to: a const's name, a key's, what it is assigned to; an export default's is refused ('default').
const boundName = (parent, key) => (parent?.type === 'VariableDeclarator' && key === 'init' ? parent.id.name ?? null
    : ['ObjectProperty', 'ClassProperty', 'ClassPrivateProperty'].includes(parent?.type) && key === 'value' && !parent.computed ? keyName(parent.key)
    : parent?.type === 'AssignmentExpression' && key === 'right' ? (parent.left.type === 'Identifier' ? parent.left.name : /MemberExpression$/.test(parent.left.type) && !parent.left.computed ? keyName(parent.left.property) : null)
    : parent?.type === 'ExportDefaultDeclaration' ? 'default' : null);
const jsxName = (n) => (n?.type === 'JSXIdentifier' ? n.name : null);
// The name an object is held by, through members alone — what a mutator, a member's assignment or Object.assign
// writes into (a call's result, `db.update(t).set(…)`, is no name's).
const baseOf = (n) => (n?.type === 'Identifier' ? [n.name] : /MemberExpression$/.test(n?.type ?? '') ? baseOf(n.object) : []);
// Does a function hand an expander what it reads off these names? Every binding read off them — a const, a destructure,
// an assignment (to a member too), a for-of's, a callback's handed them (by a method of theirs, or beside them), an object a mutator or
// Object.assign puts them in, a state a setter is handed them for — joins them, until none is new.
const hands = (fn, seeds, names, exprsOf) => {
    const from = new Set(seeds);
    const meets = (n) => rootsOf(n).some((r) => from.has(r));
    const join = (ids) => { let grew = false; for (const id of ids) if (!from.has(id)) { from.add(id); grew = true; } return grew; };
    const setters = new Map();
    walk(fn.body, (n) => {
        if (n.type === 'VariableDeclarator' && n.id.type === 'ArrayPattern' && n.id.elements[1]?.type === 'Identifier' && n.id.elements[0]
            && CALL.includes(n.init?.type) && ['useState', 'useReducer'].includes(calleeName(n.init.callee))) setters.set(n.id.elements[1].name, paramNames(n.id.elements[0]));
    });
    for (let grew = true; grew;) {
        grew = false;
        walk(fn.body, (n) => {
            if (n.type === 'VariableDeclarator' && meets(n.init)) grew = join(paramNames(n.id)) || grew;
            if (n.type === 'AssignmentExpression' && meets(n.right)) grew = join([...paramNames(n.left), ...baseOf(n.left)]) || grew;
            if ((n.type === 'ForOfStatement' || n.type === 'ForInStatement') && meets(n.right)) grew = join(paramNames(n.left)) || grew;
            if (!CALL.includes(n.type)) return;
            const m = calleeName(n.callee);
            const hook = /^use[A-Z]/.test(m ?? '');   // a hook's other arguments (its deps) are never handed to its callback
            if ((/MemberExpression$/.test(n.callee.type) && meets(n.callee.object)) || (!hook && n.arguments.some((a) => !FUNCTIONS.includes(a.type) && meets(a)))) {
                for (const a of n.arguments) if (FUNCTIONS.includes(a.type)) grew = join(a.params.flatMap(paramNames)) || grew;
            }
            if (/MemberExpression$/.test(n.callee.type) && MUTATORS.includes(m) && n.arguments.some(meets)) grew = join(baseOf(n.callee.object)) || grew;
            if (m === 'assign' && n.callee.object?.name === 'Object' && n.arguments.slice(1).some(meets)) grew = join(baseOf(n.arguments[0])) || grew;
            if (n.callee.type === 'Identifier' && setters.has(m) && n.arguments.some(meets)) grew = join(setters.get(m)) || grew;
        });
    }
    let wraps = false;
    walk(fn.body, (n) => {
        if (CALL.includes(n.type) && names.includes(calleeName(n.callee)) && meets(n.arguments[0])) wraps = true;
        if (n.type === 'JSXOpeningElement' && names.includes(jsxName(n.name)) && exprsOf(n).some(meets)) wraps = true;
    });
    return wraps;
};
// Which parameters feed it: the first's keys, one by one when it is destructured.
const fedParams = (fn, names, exprsOf) => {
    const fed = [];
    fn.params.forEach((p, i) => {
        const groups = p.type === 'ObjectPattern' ? p.properties.map((q) => [q.type === 'RestElement' ? '*' : keyName(q.key) ?? '*', paramNames(q.value ?? q.argument)]) : [['*', paramNames(p)]];
        for (const [k, ids] of groups) if (hands(fn, ids, names, exprsOf)) fed.push({ i, k });
    });
    return fed;
};
// A relative import's file, among the files read.
const resolveFrom = (file, spec, known) => {
    const at = file.split('/').slice(0, -1);
    for (const part of spec.split('/')) { if (part === '..') at.pop(); else if (part !== '.') at.push(part); }
    const p = at.join('/');
    return [p, `${p}.js`, `${p}.jsx`, `${p}.mjs`, `${p}/index.js`, `${p}/index.jsx`].find((c) => Object.hasOwn(known, c)) ?? null;
};
// Each call of an expander, as `name(its first argument as written)`, and each use of a component one as
// `<Name attr={…}>` with the attributes (and children) that feed it; each `{{` token; each function that hands an
// expander its own parameter (a callback by the call it is handed to, its other arguments as written — `xs.map(…)` —
// or, made a function by a maker, by the name it is bound to); each read of an expander's name another way.
const expanderUses = (src, { names = NAMES, fedOf = {}, file = '', defaults = {} } = {}) => {
    const calls = [];
    const strays = [];
    const wrappers = [];
    const fed = {};
    const feeds = {};
    let fills = 0;
    let jsx = false;   // a component expander used here: what it reads depends on what the other files say it reads
    let defaultName = null;
    const ast = astOf(src);
    const consts = new Map();
    const up = new Map();
    walk(ast, (n, parent, key) => {
        up.set(n, [parent, key]);
        if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && parent?.kind === 'const' && ['StringLiteral', 'TemplateLiteral', 'TaggedTemplateExpression'].includes(n.init?.type)) consts.set(n.id.name, n.init);
    });
    const cut = (a) => (a ? src.slice(a.start, a.end).split(/\s+/).join(' ') : '');   // as written, its line breaks one space (CRLF here, LF on CI)
    // What feeds a use of a component expander: the attributes its props name (all when it reads them whole, or is not
    // known here) and, when it reads its children, them.
    const feedOf = (el) => {
        const want = fed[jsxName(el.name)] ?? fedOf[jsxName(el.name)];
        const all = want === undefined || want.includes('*');
        const attrs = el.attributes.filter((a) => a.type === 'JSXSpreadAttribute' || all || want.includes(a.name?.name));
        const kids = (all || want.includes('children')) ? (up.get(el)?.[0]?.children ?? []).filter((c) => c.type !== 'JSXText' || c.value.trim()) : [];
        return {
            text: [...attrs.map(cut), ...(kids.length ? [`children={${cut({ start: kids[0].start, end: kids.at(-1).end })}}`] : [])],
            exprs: [...attrs.map((a) => (a.type === 'JSXSpreadAttribute' ? a.argument : a.value?.expression ?? a.value)), ...kids.map((c) => c.expression ?? c)],
        };
    };
    const exprsOf = (el) => feedOf(el).exprs;
    // The wrappers first: a use below reads what this file's own wrappers take.
    walk(ast, (node, parent, key) => {
        if (!FUNCTIONS.includes(node.type) || !hands(node, node.params.flatMap(paramNames), names, exprsOf)) return;
        let name = node.id?.name ?? (node.key && !node.computed ? keyName(node.key) : null) ?? boundName(parent, key);
        let at = null;
        if (!name && CALL.includes(parent?.type) && key === 'arguments') {
            let call = parent;
            while (MAKERS.includes(calleeName(call.callee)) && CALL.includes(up.get(call)?.[0]?.type) && up.get(call)[1] === 'arguments') call = up.get(call)[0];
            const [p, k] = up.get(call);
            if (MAKERS.includes(calleeName(parent.callee))) name = boundName(p, k);
            else at = `${cut(call.callee)}(${call.arguments.map((a) => (a === node ? '…' : cut(a))).join(', ')})`;
        }
        if (name === 'default') { strays.push('an export default hands an expander its parameter — name it, so its importers are read'); return; }
        if (name) {
            const params = fedParams(node, names, exprsOf);
            wrappers.push(name); fed[name] = params.map((f) => f.k); feeds[name] = [...new Set(params.map((f) => f.i + 1))];
        } else if (at) { wrappers.push(at); calls.push(at); }
        else strays.push('a function with no name hands an expander its parameter — name it');
    });
    walk(ast, (node, parent, key) => {
        if (fillAt(node, consts)) fills += 1;
        if (node.type === 'ExportDefaultDeclaration') defaultName = node.declaration.id?.name ?? (node.declaration.type === 'Identifier' ? node.declaration.name : null);
        if (node.type === 'ImportDefaultSpecifier') {
            const to = resolveFrom(file, String(parent.source.value), defaults);
            if (to && defaults[to] !== node.local.name) strays.push(`a default import of ${defaults[to]} named ${node.local.name} — import it by its name`);
        }
        if ((node.type === 'StringLiteral' && names.includes(node.value))
            || (node.type === 'TemplateLiteral' && node.expressions.length === 0 && names.includes(node.quasis[0].value.cooked))) { strays.push(`its name as a string: ${node.value ?? node.quasis[0].value.cooked}`); return; }
        if (node.type === 'JSXIdentifier' && names.includes(node.name)) {
            if (parent?.type === 'JSXOpeningElement' && key === 'name') { jsx = true; calls.push(`<${node.name}${feedOf(parent).text.map((t) => ` ${t}`).join('')}>`); }
            else if (parent?.type !== 'JSXClosingElement') strays.push(`${node.name} read other than by a use`);
            return;
        }
        if (node.type !== 'Identifier' || !names.includes(node.name)) return;
        if (/MemberExpression$/.test(parent?.type) && key === 'property' && !parent.computed) return;   // read at the member below
        if (['ObjectMethod', 'ClassMethod', 'ClassProperty'].includes(parent?.type) && key === 'key' && !parent.computed) return;   // its own definition, by its key
        if (parent?.type === 'ObjectProperty' && key === 'key' && !parent.computed && !parent.shorthand && up.get(parent)?.[0]?.type === 'ObjectExpression') return;   // an object's own key
        if (parent?.type === 'ObjectProperty' && parent.shorthand && up.get(parent)?.[0]?.type === 'ObjectPattern') return;   // `const { renderMerge } = await import(…)`: bound by its own name
        if (CALL.includes(parent?.type) && key === 'callee' && parent.type === 'CallExpression') { calls.push(`${node.name}(${cut(parent.arguments[0])})`); return; }
        if (['FunctionDeclaration', 'VariableDeclarator', 'ClassDeclaration'].includes(parent?.type) && key === 'id') return;   // its own definition
        if (parent?.type === 'ImportSpecifier' && parent.imported.name === parent.local.name) return;
        if (parent?.type === 'ImportDefaultSpecifier' || parent?.type === 'ExportDefaultDeclaration') return;   // by its own name, held to its file below
        strays.push(`${node.name} read other than by a call`);
    });
    // A method by its name: `api.fill(x)` is a call, `api.fill` read any other way a stray.
    walk(ast, (node, parent, key) => {
        if (!/MemberExpression$/.test(node.type) || node.computed || !names.includes(keyName(node.property))) return;
        if (parent?.type === 'CallExpression' && key === 'callee') calls.push(`${keyName(node.property)}(${cut(parent.arguments[0])})`);
        else if (!(parent?.type === 'AssignmentExpression' && key === 'left')) strays.push(`${keyName(node.property)} read other than by a call`);
    });
    return { calls, strays, fills, wrappers, fed, feeds, jsx, defaultName };
};
test('WIRING: every expander, every call and what it merges, every wrapper and every {{ token, as named', () => {
    const files = [...filesUnder('src'), ...filesUnder('netlify/functions')];
    assert.ok(files.length >= 388, `files read: ${files.length} — a floor at its count (273 under src, 115 under netlify/functions, 4 Dec)`);
    const srcs = files.map((f) => [f, read(f)]);   // every file parsed: an expander's own regex need hold no `{{` as text
    // A component's use is read by the attributes that feed it, and a default import by the wrapper its file exports —
    // known once every file is read: the files that use a component expander (their parse says so) read again, every
    // file when a default export changed, until none changes.
    let fedOf = {};
    let defaults = {};
    const uses = srcs.map(([f, s]) => [f, expanderUses(s, { fedOf, file: f, defaults })]);
    for (let pass = 0; ; pass += 1) {
        assert.ok(pass < 6, 'the wrappers settle');
        const next = Object.assign({}, ...uses.map(([, u]) => u.fed));
        const nextDefaults = Object.fromEntries(uses.filter(([, u]) => u.defaultName && (u.wrappers.includes(u.defaultName) || NAMES.includes(u.defaultName))).map(([f, u]) => [f, u.defaultName]));
        const all = JSON.stringify(nextDefaults) !== JSON.stringify(defaults);
        if (!all && JSON.stringify(next) === JSON.stringify(fedOf)) break;
        fedOf = next;
        defaults = nextDefaults;
        uses.forEach((at, i) => { if (all || at[1].jsx) at[1] = expanderUses(srcs[i][1], { fedOf, file: srcs[i][0], defaults }); });
    }
    assert.deepEqual(uses.filter(([, u]) => u.jsx).map(([f]) => f).sort(), ['src/Tabs/AdminView.jsx', 'src/Tabs/SettingsTab.jsx', 'src/Tabs/settings/salesProcess/EmailTemplatesDetail.jsx', 'src/components/rails/ContactRail.jsx'], 'the components\' uses are read, in the files that use them');
    const calls = {};
    const fills = {};
    const wrappers = {};
    const feeds = {};
    const named = [];
    for (const [f, u] of uses) {
        assert.deepEqual(u.strays, [], `${f}: an expander reached another way — name it`);
        if (u.calls.length) calls[f] = u.calls;
        if (u.fills) fills[f] = u.fills;
        if (u.wrappers.length) wrappers[f] = u.wrappers;
        Object.assign(feeds, u.feeds);
        named.push(...u.wrappers.filter((w) => !w.endsWith(')')));
    }
    assert.deepEqual(calls, CALLS, 'an expander call not as named — does it merge a string a record\'s words were spliced into?');
    assert.deepEqual(wrappers, WRAPPERS, 'a function hands an expander its own parameter — name it, and its calls, in NAMES and CALLS');
    assert.deepEqual(fills, TOKEN_FILLS, 'a {{ token where none is named — a new expander?');
    assert.deepEqual(named.filter((n, i) => named.indexOf(n) !== i), [], 'two wrappers of one name — a use is read by its name, so rename one');
    for (const n of named) {
        assert.ok(NAMES.includes(n) !== Object.hasOwn(READS_STORED, n), `${n} hands on what it merges: in NAMES, so its uses are read — or in READS_STORED, with why`);
        assert.deepEqual(feeds[n], NAMES.includes(n) ? [1] : READS_STORED[n].feeds, `${n}: the parameters that reach the text it merges — a NAMES wrapper's first alone, the one its uses are read by`);
    }
    const eng = read('src/utils/automationEvents.js');
    assert.equal(eng.split("    return template ? renderMerge(template, data) : String(fallback ?? '');").length, 2, 'mergedOr: the author\'s text merged, the default as written');
});

test('RULE: the email templates read each field once too — a contact\'s {{x}} written as it stands', async () => {
    const { renderTemplate, renderForContact } = await import(new URL('src/utils/emailTemplates.js', ROOT).href);
    const ctx = { firstName: '{{repPhone}}', lastName: '{{repEmail}}', repPhone: '555-0100', repEmail: 'rep@org.test', company: '{{companyName}}', companyName: 'Org' };
    assert.equal(renderTemplate('Hi {{firstName}} {{lastName}}', ctx), 'Hi {{repPhone}} {{repEmail}}');
    assert.deepEqual(renderForContact({ subject: 'For {{firstName}} at {{company}}', body: '{{firstName}} — {{repPhone}}' }, ctx), { subject: 'For {{repPhone}} at {{companyName}}', body: '{{repPhone}} — 555-0100' });
});

// Each branch of the scan decides one case below — removed, that case fails (the third, fourth and fifth reviews of 4 Dec: 79 of 79).
test('WIRING: the scan itself, on made-up sources', () => {
    const B = String.fromCharCode(92);   // a backslash, written so no tool between here and the file can fold it
    const re = (s) => s.split('~').join(B);   // `~` stands for a backslash in these made-up sources
    const fails = [];
    const check = (label, fn) => { try { fn(); } catch (e) { fails.push(`${label}: ${e.message.split('\n')[0]}`); } };
    check('calls', () => {
        const u = expanderUses("import { renderMerge, mergedOr } from './a.js';\nconst a = mergedOr(p.subject, `D ${n}`, d);\nconst b = renderMerge(`Hi ${name}`, d);");
        assert.deepEqual(u.calls, ['mergedOr(p.subject)', 'renderMerge(`Hi ${name}`)'], 'each call with its first argument as written');
        assert.deepEqual([u.fills, u.strays, u.wrappers], [0, [], []]);
    });
    for (const [label, bad] of [
        ['aliased', 'const m = renderMerge; m(x, d);'],
        ['renamed import', "import { renderMerge as rm } from './a.js'; rm(x, d);"],
        ['handed along', 'list.map(mergedOr);'],
        ['by a string', "const f = mod['renderTemplate'];"],
        ['by a template string', 'const f = mod[`renderTemplate`]; f(x);'],
        ['an optional call', 'renderMerge?.(x, d);'],
        ['a method read uncalled', 'const g = api.renderMerge; g(x, d);'],
        ['a component handed along', 'const C = TemplatePicker;'],
        ['a component by a member tag', 'const v = <ui.TemplatePicker templates={t} />;'],
        ['a function with no name', '(function (t, d) { return renderMerge(t, d); })(x, d);'],
        ['a renamed destructure', 'const { renderMerge: rm } = mod; rm(x, d);'],
        ['an export default with no name', 'export default (t, d) => renderMerge(t.subject, d);'],
        ['an export default made by a maker', 'export default memo((p) => renderMerge(p.t, d));'],
    ]) check(`stray: ${label}`, () => assert.ok(expanderUses(bad).strays.length >= 1, label));
    check('a default import by its name', () => {
        const at = { file: 'src/a/b.jsx', defaults: { 'src/a/Picker.jsx': 'TemplatePicker' } };
        assert.ok(expanderUses("import Picker from './Picker';\nconst v = <Picker templates={t} />;", at).strays.length >= 1, 'renamed');
        assert.deepEqual(expanderUses("import TemplatePicker from './Picker.jsx';\nconst v = <TemplatePicker templates={t} />;", at).strays, [], 'by its name');
        assert.deepEqual([expanderUses('const TemplatePicker = () => null;\nexport default TemplatePicker;').strays, expanderUses('export default function TemplateEditor() { return null; }').defaultName], [[], 'TemplateEditor']);
    });
    check('own definitions', () => assert.deepEqual([
        expanderUses('function renderMerge(t, d) { return t; }').strays,
        expanderUses('const executeAction = async (a) => a;').strays,
        expanderUses('const api = { renderMerge(t, d) { return t; } }; class K { mergedOr(t) { return t; } }').strays,
        expanderUses('const TemplateEditor = ({ tpl }) => <div>{tpl.name}</div>; const v = <TemplateEditor tpl={t}></TemplateEditor>;').strays,
    ], [[], [], [], []]));
    check('a method call', () => { const u = expanderUses('api.renderMerge(rule.subject, d);'); assert.deepEqual([u.calls, u.strays], [['renderMerge(rule.subject)'], []]); });
    // A wrapper: a function handing an expander its own parameter, or what it reads off one — however it reads it.
    for (const [label, src, want] of [
        ['a const', 'export function fill(tpl, d) { const t = tpl || {}; return renderMerge(t.subject, d); }', ['fill']],
        ['a destructured parameter', 'const fill = ({ action }, d) => mergedOr(action.params.subject, "D", d);', ['fill']],
        ['a destructured const', 'export function fillSubj(tpl, ctx) { const { subject } = tpl; return renderTemplate(subject, ctx); }', ['fillSubj']],
        ['an array destructure', 'function w(list, d) { const [first] = list; return renderMerge(first, d); }', ['w']],
        ['a for-of', 'function w(ts, c) { const out = []; for (const t of ts) out.push(renderForContact(t, c)); return out; }', ['w']],
        ['an assignment', 'function w(tpl, d) { let s; if (tpl) s = tpl.subject; return renderMerge(s, d); }', ['w']],
        ['a getter handed in', 'function fill(get, d) { return renderMerge(get(), d); }', ['fill']],
        ['a template of it', 'function w(tpl, d) { return renderMerge(`${tpl}`, d); }', ['w']],
        ['an object of it', 'function w(tpl, d) { return renderMerge({ t: tpl.subject }.t, d); }', ['w']],
        ['an array of it', 'function w(tpl, d) { return renderMerge([tpl][0], d); }', ['w']],
        ['read in two steps, the later first', 'function w(tpl, d) { let a; let b; const go = () => renderMerge(a, d); a = b; b = tpl.subject; return go(); }', ['w']],
        ['through a method call', 'function w(t, d) { return api.renderMerge(t, d); }', ['w']],
        ['an object method', 'const api = { fill(t, d) { return renderMerge(t, d); } };', ['fill']],
        ['a class method', 'class F { fill(t, d) { return renderMerge(t, d); } }', ['fill']],
        ['an object property', 'const api = { fill: (t, d) => renderMerge(t, d) };', ['fill']],
        ['assigned to a member', 'module.exports.fill = function (t, d) { return renderMerge(t, d); };', ['fill']],
        ['an export default by its name', 'export default function fillSubject(t, d) { return renderMerge(t.subject, d); }', ['fillSubject']],
        ['a callback, by the call it is handed to', 'function fillAll(ts, c) { return ts.map((t) => renderForContact(t, c)); }', ['fillAll', 'ts.map(…)']],
        ['a callback, with the call\'s other arguments', 'function all(ts, c) { return Array.from(ts, (t) => renderForContact(t, c)); }', ['all', 'Array.from(ts, …)']],
        ['a callback a maker makes a function, by its name', 'const fill = useCallback((tpl) => renderForContact(tpl, c), [c]);', ['fill']],
        ['a component a maker makes', 'const Preview = React.memo(({ tpl, ctx }) => renderForContact(tpl, ctx));', ['Preview']],
        ['makers nested', 'const P = memo(forwardRef((props, ref) => renderMerge(props.t, d)));', ['P']],
        ['a lazy initializer', 'const Q = ({ template, ctx }) => { const [draft] = useState(() => template); return renderForContact(draft, ctx); };', ['Q']],
        ['a thunk', 'function w(tpl, d) { const get = () => tpl.subject; return renderMerge(get(), d); }', ['w']],
        ['a state its setter is handed', 'const Q = ({ template, c }) => { const [draft, setDraft] = useState(null); useEffect(() => { setDraft(template); }, [template]); return renderForContact(draft, c); };', ['Q']],
        ['a member assigned', 'function w(tpl, d) { const p = {}; p.subject = tpl.subject; return renderMerge(p.subject, d); }', ['w']],
        ['Object.assign', 'function w(tpl, d) { const p = {}; Object.assign(p, tpl); return renderMerge(p.subject, d); }', ['w']],
        ['a mutator', 'function w(tpl, d) { const xs = []; xs.push(tpl); return renderMerge(xs[0], d); }', ['w']],
        ['a tagged template of it', 'function w(tpl, d) { return renderMerge(tag`${tpl}`, d); }', ['w']],
        ['a sequence', 'function w(tpl, d) { return renderMerge((0, tpl), d); }', ['w']],
        ['an assignment as a value', 'function w(tpl, d) { let x; return renderMerge(x = tpl, d); }', ['w']],
        ['its data handed on, not its template', 'function f(x) { return renderMerge(RULE.subject, x); }', []],
        ['a closure\'s own parameter', 'function w(x, d) { const g = (x) => x + 1; return renderMerge(g(1), d); }', []],
        ['a closure reading a key of the same name', 'function w(subject, d) { const f = () => RULE.subject; return renderMerge(f(), d); }', []],
        ['a closure writing a key of the same name', 'function w(subject, d) { const f = () => ({ subject: 1 }); return renderMerge(f().subject, d); }', []],
        ['a closure\'s own local of the same name', 'function w(tpl, d) { const label = () => { const tpl = RULE.subject; return tpl; }; return renderMerge(label(), d); }', []],
        ['a closure\'s inner callback\'s parameter of the same name', 'function w(t, d) { const first = () => RULES.map((t) => t.subject)[0]; return renderMerge(first(), d); }', []],
        ['a hook\'s deps hand its callback nothing', 'const Q = ({ ctx }) => { const f = useCallback((t) => renderMerge(t, d), [ctx]); return f(RULE); };', ['f']],
        ['a hook\'s deps are not what it hands back', 'const Q = ({ ctx }) => { const x = useMemo(() => RULE.subject, [ctx]); return renderMerge(x, d); };', []],
        ['what a call hands back is no name\'s', 'async function w(org, d) { await db.update(leads).set({ at: d.at }); const rows = await db.select().from(rules).where(eq(rules.orgId, org)); return renderMerge(rows[0].subject, d); }', ['w']],
    ])check(`wrapper: ${label}`, () => assert.deepEqual(expanderUses(src).wrappers, want, label));
    check('a wrapper\'s parameters by position', () => assert.deepEqual(expanderUses('function w(d, tpl) { return renderMerge(tpl, d); }').feeds, { w: [2] }));
    check('a record\'s words put into the template feed it', () => assert.deepEqual(expanderUses('function w(action, ev, data) { const p = { ...action.params }; if (!p.notes) p.notes = data.name; return renderMerge(p.notes, data); }').feeds, { w: [1, 3] }));
    check('a row picked by a test is the list\'s', () => assert.deepEqual(expanderUses('function w(id, ts, d) { const t = ts.find((x) => x.id === id); return renderMerge(t.subject, d); }').feeds, { w: [2] }));
    check('a row picked by a named test is the list\'s', () => assert.deepEqual(expanderUses('function w(id, ts, rec, d) { const fits = (x) => x.kind === rec.kind; const t = ts.filter(fits)[0]; return renderMerge(t.subject, d); }').feeds, { w: [2] }));
    check('a write\'s data is not the rows read after it', () => assert.deepEqual(expanderUses('async function w(org, d) { await db.update(leads).set({ at: d.at }); const rows = await db.select().from(rules).where(eq(rules.orgId, org)); const x = {}; Object.assign(db.insert(log), d); log.push(d); cache.get(rules).seen = d.at; return renderMerge(rows[0].subject, d); }').feeds, { w: [1] }));
    check('a callback named the same on any line ending', () => {
        const lf = 'function fillAll(ts, c) {\n    return ts\n        .map((t) => renderForContact(t, c));\n}';
        const a = expanderUses(lf);
        const b = expanderUses(lf.split('\n').join('\r\n'));
        assert.deepEqual([a.wrappers, a.calls], [['fillAll', 'ts .map(…)'], ['ts .map(…)', 'renderForContact(t)']]);
        assert.deepEqual([b.wrappers, b.calls], [a.wrappers, a.calls]);
    });
    check('a destructured import by its own name', () => {
        const u = expanderUses("const { renderMerge } = await import('./a.js'); renderMerge(t.subject, d);");
        assert.deepEqual([u.calls, u.strays], [['renderMerge(t.subject)'], []]);
    });
    // A component: its use is a call, the attributes that feed it named; a component handing one its own prop is one too.
    check('a component', () => {
        const names = [...NAMES, 'P', 'Q'];
        const src = 'const P = ({ templates, ctx }) => templates.map((t) => renderForContact(t, ctx));\nconst Q = ({ list }) => <P templates={list} ctx={c} onPick={go} />;';
        const u = expanderUses(src, { names });
        assert.deepEqual(u.wrappers, ['P', 'templates.map(…)', 'Q']);
        assert.deepEqual(u.calls, ['templates.map(…)', 'renderForContact(t)', '<P templates={list}>']);
        assert.deepEqual(u.fed, { P: ['templates'], Q: ['list'] });
        const spliced = expanderUses('const Q = ({ c }) => <P templates={[{ subject: `Re: ${c.name}` }]} ctx={c} />;', { names, fedOf: { P: ['templates'] } });
        assert.deepEqual(spliced.calls, ['<P templates={[{ subject: `Re: ${c.name}` }]}>'], 'a spliced prop is a changed call');
        const own = expanderUses('const P = ({ templates }) => templates.map((t) => renderForContact(t, c));\nconst v = <P templates={a} ctx={b} />;', { names, fedOf: { P: ['*'] } });
        assert.deepEqual(own.calls.at(-1), '<P templates={a}>', 'its own file\'s definition first');
        const kids = expanderUses('const Prev = ({ children, ctx }) => renderForContact(children, ctx);\nconst v = <Prev ctx={c}>{tpl}</Prev>;', { names: [...NAMES, 'Prev'] });
        assert.deepEqual([kids.wrappers, kids.calls], [['Prev'], ['renderForContact(children)', '<Prev children={{tpl}}>']], 'its children, when it reads them');
    });
    // Each `{{` token shape the reviews of 4 Dec found, counted once — wherever it is written.
    for (const [label, src] of [
        ['a regex', 's.replace(/~{~{x~}~}/g, f);'],
        ['a regex in a named const', 'const MERGE = /~{~{~s*(~w+)~s*~}~}/g; s.replace(MERGE, f);'],
        ['a regex with its braces unescaped', 's.replace(/{{(~w+)}}/g, f);'],
        ['a regex by count', 's.replace(/~{{2}(~w+)~}{2}/g, f);'],
        ['a regex by class', 's.replace(/[{]{2}(~w+)[}]{2}/g, f);'],
        ['a regex by hex', 's.replace(/~x7b~x7b(~w+)~x7d~x7d/g, f);'],
        ['a regex with a space between', 's.replace(/~{~s*~{(~w+)~}~s*~}/g, f);'],
        ['a regex in a matchAll', 'for (const m of s.matchAll(/~{~{(~w+)~}~}/g)) out.push(m);'],
        ['a regex for capitals', 's.replace(/[{]{2}([A-Z_]+)[}]{2}/g, f);'],
        ['a regex for a number', 's.replace(/[{]{2}(~d+)[}]{2}/g, f);'],
        ['a lookaround', 's.match(/(?<=~{~{)~w+(?=~}~})/g);'],
        ['new RegExp of text', "s.replace(new RegExp('~~{~~{(~~w+)~~}~~}', 'g'), f);"],
        ['RegExp of joined text', "const R = RegExp('~~{' + '~~{(~~w+)~~}~~}');"],
        ['RegExp through globalThis', "new globalThis.RegExp('~~{' + '~~{x');"],
        ['RegExp of String.raw', 'new RegExp(String.raw`~{~{(~w+)~}~}`);'],
        ['RegExp of String.raw by class', 'new RegExp(String.raw`[{]{2}x[}]{2}`);'],
        ['RegExp per key', "const tok = (k) => new RegExp('[{]{2}~~s*' + k + '~~s*[}]{2}', 'g');"],
        ['RegExp per key in a template', 'const tok = (k) => new RegExp(`~~{~~s*~~{~~s*${k}~~s*~~}~~s*~~}`);'],
        ['RegExp of a const by class', "const P = '[{]{2}(~~w+)[}]{2}'; s.replace(new RegExp(P, 'g'), f);"],
        ['RegExp by its flag', "new RegExp('[{]{2}~~p{L}[}]{2}', 'u');"],
        ['RegExp by a flag in a const', "const F = 'u'; new RegExp('[{]{2}~~p{L}[}]{2}', F);"],
        ['RegExp that does not compile', "new RegExp('[{]{2}(' + k);"],
        ['a pattern in a const string', "const P = '~~{~~{(~~w+)~~}~~}'; s.replace(new RegExp(P, 'g'), f);"],
        ['a token in a const', "const OPEN = '{{'; t.split(OPEN);"],
        ['a token built in a helper', 'const tok = (k) => `{{${k}}}`; s.replaceAll(tok(k), v);'],
        ['a String.raw whose escape does not cook', 'const t = String.raw`{{x}}~xZZ`;'],
        ['an indexOf parser', "const at = t.indexOf('{{'); t.slice(at + 2);"],
        ['through .apply', "String.prototype.replaceAll.apply(t, ['{{x}}', v]);"],
        ['an optional chain', "t?.replaceAll('{{x}}', v);"],
        ['a file with no {{ as text', 'export const fillFields = (t, d) => String(t).replace(/~{~{(~w+)~}~}/g, (m, k) => d[k] ?? m);'],
    ]) check(`fill: ${label}`, () => assert.equal(expanderUses(re(src)).fills, 1, label));
    for (const [label, src] of [
        ['a single brace', "s.replace(/~{x~}/g, y); s.split('{');"],
        ['a class of every symbol', 's.replace(/[^a-z0-9]+/g, f);'],
        ['a regex-escape class', 's.replace(/[.*+?^${}()|[~]~~]/g, f);'],
        ['a pattern not written', 'new RegExp(name);'],
        ['a word by name', "new RegExp('~~b' + n + '~~b', 'i');"],
        ['either bracket, read fresh each try', 's.replace(/^[{(]{2}x[})]{2}$/g, f);'],
        ['the flag left off', "new RegExp('[{]{2}~~p{L}[}]{2}');"],
        ['JSX style', 'const a = <div style={{ color: c }} />;'],
    ]) check(`no fill: ${label}`, () => assert.equal(expanderUses(re(src)).fills, 0, label));
    assert.deepEqual(fails, []);
});

test('WIRING: this file runs in the harness — in SUITES', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/merge-once.test.mjs'), 'SUITES runs this file');
});
