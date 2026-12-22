// tests/log-fields.test.mjs
//
// A log is read by the names a log has (state §0.339; OPEN_ITEMS "Found by §0.337's map" (17); Jeff, 7 Dec:
// "Every account reader", "Fix them").
//
// Before: the Accounts tab's warmth matched an account's completed tasks by t.account and wrote them into its feed as
// company: t.account; the Tasks tab's rows named a task's account from task.account. A task has no account — its
// link is accountId — so none ever matched, and every task's account came from its deal or nothing. The same class,
// found by the scan below: Reports' deal timeline named an activity's author from a.createdBy || a.rep — an activity's
// is author — so every row read "Rep".
//
// THE GUARD: the deal guard's parse (tests/deal-fields.test.mjs, state §0.187), over a log's names: a parse of src/
// and netlify/functions/ finds every field read off a task — off an element of a list named for tasks (tasks,
// visibleTasks, oppTasks …) in the callback that walks it, or off a variable named for one (task, editingTask …) —
// and off an activity likewise (activities, acts, oppActivities …; activity, act, lastActivity …), and checks it
// against the tasks and activities tables' columns (db/schema.ts). A name not there is a read that finds nothing,
// unless it is a fallback (another operand of the same ||/?? reads a column of the same log) or a list built by a map
// carries it. The reads left are recorded (KNOWN), each with its reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');

// The names a log has: its table's columns.
const columnsOf = (table) => {
    const s = read('db/schema.ts');
    const a = s.indexOf(`export const ${table} = pgTable('${table}', {`);
    assert.ok(a >= 0, `the ${table} table`);
    const b = s.indexOf('\n}, (t) =>', a);
    assert.ok(b > a, 'its end');
    return new Set([...s.slice(a, b).matchAll(/^ {4}(\w+): +\w+\(/gm)].map((m) => m[1]));
};

// Each kind of log: its columns, a list of them by its name, and one by its name. Not oppActs (Reports' deals with
// their activity counts): a list ending in Acts is not activities.
const KINDS = {
    task: {
        columns: columnsOf('tasks'),
        list: /^(?:tasks|[a-z]\w*Tasks(?:All|[A-Z])?)$/,
        one: /^(?:task|[a-z]\w*Task|task\w+Popup)$/,   // the two popups' too (state §0.405): `.notes` and `.account`, read there, are no task's
    },
    // Since §0.377 an account and a contact too (OPEN_ITEMS "Left by §0.339" (e), "Left by §0.337" (b)): isVip, isDnc,
    // employeeCount and a contact's role were read where no row has them.
    account: {
        columns: columnsOf('accounts'),
        list: /^(?:accounts|[a-z]\w*Accounts(?:All|[A-Z])?)$/,
        one: /^(?:account|acct|[a-z]\w*Account)$/,
    },
    contact: {
        columns: columnsOf('contacts'),
        list: /^(?:contacts|[a-z]\w*Contacts(?:All|[A-Z])?)$/,
        one: /^(?:contact|[a-z]\w*Contact)$/,
    },
    activity: {
        columns: columnsOf('activities'),
        list: /^(?:activities|acts|[a-z]\w*Activities(?:All|[A-Z])?)$/,
        one: /^(?:activity|act|[a-z]\w*(?:Activity|Act))$/,
    },
};
// The kind the parse below reads (set by logReads before each parse).
let COLUMNS, DEAL_LIST, ONE_DEAL;
const WALKS = new Set(['map', 'flatMap', 'filter', 'reduce', 'forEach', 'find', 'findIndex', 'findLast', 'some', 'every', 'sort']);

// ── The deal guard's parse (tests/deal-fields.test.mjs), as written there: `dealReads` reads the kind set above ──
const walk = (node, visit, anc = []) => {
    if (!node || typeof node.type !== 'string') return;
    visit(node, anc);
    const here = [...anc, node];
    for (const k of Object.keys(node)) {
        if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra') continue;
        const v = node[k];
        if (Array.isArray(v)) v.forEach((c) => walk(c, visit, here));
        else if (v && typeof v.type === 'string') walk(v, visit, here);
    }
};
const isField = (n) => (n.type === 'MemberExpression' || n.type === 'OptionalMemberExpression') && !n.computed && n.property.type === 'Identifier';
const isCall = (n) => !!n && (n.type === 'CallExpression' || n.type === 'OptionalCallExpression');
const isFn = (n) => !!n && (n.type === 'ArrowFunctionExpression' || n.type === 'FunctionExpression');

// The name a walked list goes by: openOpps in openOpps.filter(…).map(…), opportunities in
// (opportunities || []).filter(…), opps in this.opps.
const listName = (n) => (n.type === 'Identifier' ? n.name
    : isField(n) ? n.property.name
    : isCall(n) && isField(n.callee) ? listName(n.callee.object)
    : n.type === 'LogicalExpression' ? listName(n.left) : null);

// What a map's callback returns, when it returns an object it builds: { spread, keys } —
// spread when the object carries the element (...o), keys the names it sets.
const shapeOf = (fn) => {
    if (!isFn(fn) || !fn.params[0] || fn.params[0].type !== 'Identifier') return null;
    let obj = fn.body.type === 'ObjectExpression' ? fn.body : null;
    if (fn.body.type === 'BlockStatement') {
        const ret = [...fn.body.body].reverse().find((s) => s.type === 'ReturnStatement');
        if (ret && ret.argument && ret.argument.type === 'ObjectExpression') obj = ret.argument;
    }
    if (!obj) return null;
    const p = fn.params[0].name;
    return {
        spread: obj.properties.some((q) => q.type === 'SpreadElement' && q.argument.type === 'Identifier' && q.argument.name === p),
        keys: new Set(obj.properties.filter((q) => q.type === 'ObjectProperty' && !q.computed)
            .map((q) => (q.key.type === 'Identifier' ? q.key.name : q.key.value))),
    };
};

// A list a map built: the nearest map in its chain, or in the declaration of the name it
// goes by. null: the elements are the deals as loaded.
const builtBy = (list, decls) => {
    for (let n = list; n; ) {
        if (isCall(n) && isField(n.callee)) {
            const m = n.callee.property.name;
            if (m === 'map' || m === 'flatMap') return shapeOf(n.arguments[0]) || { notDeals: true };
            n = n.callee.object;
        } else if (n.type === 'LogicalExpression') n = n.left;
        else if (n.type === 'Identifier') {
            for (const init of decls.get(n.name) || []) { const s = builtBy(init, new Map()); if (s) return s; }
            return null;
        } else return null;
    }
    return null;
};

// The fields read off one deal — by the name it goes by, inside `scope` — that a deal does
// not have, less the names `extra` adds, the fallbacks, and the reads `skip` leaves to
// another pass.
const misses = (scope, name, extra, out, skip = () => false) => walk(scope, (m, anc) => {
    if (!isField(m) || m.object.type !== 'Identifier' || m.object.name !== name) return;
    const prop = m.property.name;
    if (COLUMNS.has(prop) || extra.has(prop) || skip(anc)) return;
    const parent = anc[anc.length - 1];
    if (isCall(parent) && parent.callee === m) return;                                 // a call: a Map's get, not a field
    if (parent && parent.type === 'AssignmentExpression' && parent.left === m) return;  // a write
    // the outermost ||/?? the read sits in: a fallback when it reads a column too
    let chain = null;
    for (let i = anc.length - 1; i >= 0; i--) {
        const q = anc[i];
        if (q.type === 'LogicalExpression' && (q.operator === '||' || q.operator === '??')) chain = q;
        else if (chain && q.type !== 'LogicalExpression') break;
    }
    let fallback = false;
    if (chain) walk(chain, (r) => { if (isField(r) && r.object.type === 'Identifier' && r.object.name === name && COLUMNS.has(r.property.name)) fallback = true; });
    if (!fallback) out.push({ line: m.loc.start.line, text: `${name}.${prop}` });
});

function dealReads(src) {
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
    const decls = new Map();
    walk(ast.program, (n) => {
        if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.init) {
            if (!decls.has(n.id.name)) decls.set(n.id.name, []);
            decls.get(n.id.name).push(n.init);
        }
    });
    const out = [];
    const walked = new Map();   // each callback over a list, and the names its elements go by there
    walk(ast.program, (n) => {
        if (!isCall(n) || !isField(n.callee) || !WALKS.has(n.callee.property.name)) return;
        const fn = n.arguments[0];
        if (!isFn(fn)) return;
        const name = listName(n.callee.object);
        if (!name || !DEAL_LIST.test(name)) return;
        const method = n.callee.property.name;
        const params = (method === 'reduce' ? [fn.params[1]] : method === 'sort' ? [fn.params[0], fn.params[1]] : [fn.params[0]])
            .filter((p) => p && p.type === 'Identifier').map((p) => p.name);
        walked.set(fn, new Set(params));
        const built = builtBy(n.callee.object, decls);
        if (built && (built.notDeals || !built.spread)) return;   // not deals
        for (const p of params) misses(fn.body, p, built ? built.keys : new Set(), out);
    });
    // one deal, by its name — less the reads inside a callback that walks a list under it
    const singles = new Set();
    walk(ast.program, (n) => { if (isField(n) && n.object.type === 'Identifier' && ONE_DEAL.test(n.object.name)) singles.add(n.object.name); });
    for (const name of singles) misses(ast.program, name, new Set(), out, (anc) => anc.some((a) => walked.get(a)?.has(name)));
    return out.sort((a, b) => a.line - b.line || a.text.localeCompare(b.text));
}


// The fields read off a log of this kind that a log of it does not have.
function logReads(src, kind) {
    ({ columns: COLUMNS, list: DEAL_LIST, one: ONE_DEAL } = KINDS[kind]);
    return dealReads(src);
}

// The reads left, each recorded with its reason. A key is the file, the kind and the read.
const KNOWN = new Map([
    ['src/Tabs/TasksTab.jsx task task.accountName', "the Tasks tab's row is handed a feed item, built with the account it names (logAccountName, state §0.339), not a task as loaded"],
    // Named for an account or a contact, built as something else (§0.377):
    ['src/components/layout/ModalLayer.jsx contact c._row', "a contact import's row, carrying the file's row number it was read from (importLinks.js)"],
    ['src/components/modals/OpportunityModal.jsx account resolvedAccount.error', "resolveDealAccount's answer, not an account"],
    ['src/components/modals/OpportunityModal.jsx account resolvedAccount.how', "resolveDealAccount's answer, not an account"],
    ['src/components/modals/OpportunityModal.jsx account resolvedAccount.site', "resolveDealAccount's answer, not an account"],
    ['src/components/modals/OpportunityModal.jsx contact primaryContact.name', "a buying-committee entry (dealCommittee), built with the name it shows"],
    ['src/components/modals/OpportunityModal.jsx contact madeContact.contact', "the contact rail's hand-off: { contact, forDeal }"],
    ['src/components/modals/OpportunityModal.jsx contact madeContact.forDeal', "the contact rail's hand-off: { contact, forDeal }"],
    ['src/components/rails/TaskRail.jsx contact c.primary', "a task's contact chip (taskLinks.js contactChip), built with primary"],
    ['src/Tabs/AccountsTab.jsx account drawerAccount.account', "the drawer's state: { account, subs }"],
    ['src/Tabs/AccountsTab.jsx account drawerAccount.subs', "the drawer's state: { account, subs }"],
    ['src/utils/taskLinks.js account account.text', "the task rail's account field: { text, id }"],
]);

const files = (() => {
    const out = [];
    const dir = (d) => {
        for (const e of readdirSync(new URL(d, ROOT), { withFileTypes: true })) {
            if (e.isDirectory()) { if (e.name !== 'node_modules') dir(`${d}${e.name}/`); }
            else if (/\.(jsx?|mjs)$/.test(e.name)) out.push(`${d}${e.name}`);
        }
    };
    dir('src/'); dir('netlify/functions/');
    return out;
})();

test('the names an account and a contact have: their tables, read from the schema (§0.377)', () => {
    for (const c of ['id', 'name', 'doNotContact', 'totalEmployees', 'customerTypes', 'parentAccountId', 'ownerId']) assert.ok(KINDS.account.columns.has(c), `an account's ${c}`);
    for (const c of ['isVip', 'isDnc', 'employeeCount', 'customerType', 'parentId', 'csm']) assert.ok(!KINDS.account.columns.has(c), `an account has no ${c}`);
    for (const c of ['id', 'firstName', 'title', 'doNotContact', 'buyerPersona', 'accountId']) assert.ok(KINDS.contact.columns.has(c), `a contact's ${c}`);
    for (const c of ['isVip', 'isDnc', 'role']) assert.ok(!KINDS.contact.columns.has(c), `a contact has no ${c}`);
    // A fallback to a column passes the guard; a contact's role is held here as well: the company pane read c.title || c.role.
    assert.ok(!read('src/Tabs/ContactsTab.jsx').includes('c.role'), 'REGRESSION: a contact has no role');
});

test('the names a log has: the tasks and activities tables, read from the schema', () => {
    for (const c of ['id', 'title', 'status', 'completed', 'completedDate', 'dueDate', 'opportunityId', 'contactId', 'contacts', 'accountId', 'ownerId', 'createdAt'])
        assert.ok(KINDS.task.columns.has(c), `a task's ${c}`);
    for (const c of ['account', 'company', 'accountName']) assert.ok(!KINDS.task.columns.has(c), `a task has no ${c}`);
    for (const c of ['id', 'type', 'date', 'subject', 'notes', 'opportunityId', 'contactId', 'contactIds', 'accountId', 'author', 'ownerId', 'createdAt'])
        assert.ok(KINDS.activity.columns.has(c), `an activity's ${c}`);
    for (const c of ['company', 'account', 'createdBy', 'rep']) assert.ok(!KINDS.activity.columns.has(c), `an activity has no ${c}`);
});

test("Reports' deal timeline names an activity's author by the name an activity has", () => {
    const src = read('src/Tabs/ReportsTab.jsx');
    // Since §0.363 its author's name now, by owner id, else the author as stored (whoseOf; run in tests/history-screen.test.mjs).
    assert.equal(src.split("                        who: whoseOf(a, byId, 'activity'),").length - 1, 1, 'the author');
    assert.ok(!src.includes('a.createdBy || a.rep'), 'REGRESSION: a.createdBy || a.rep — no activity has either; every row read "Rep"');
});

test('THE GUARD: every field read off a task, an activity, an account or a contact is a field it has — or a fallback, or recorded', () => {
    assert.ok(files.length > 347, `the tree was read (${files.length} files)`);
    const found = [];
    for (const f of files) {
        const src = read(f);
        for (const kind of Object.keys(KINDS)) for (const m of logReads(src, kind)) found.push({ ...m, kind, file: f });
    }
    const unknown = found.filter((m) => !KNOWN.has(`${m.file} ${m.kind} ${m.text}`)).map((m) => `${m.file}:${m.line} ${m.kind} ${m.text}`);
    assert.deepEqual(unknown, [], "a read that finds nothing: read the name the record has (db/schema.ts: tasks, activities, accounts, contacts)");
    for (const k of KNOWN.keys()) assert.ok(found.some((m) => `${m.file} ${m.kind} ${m.text}` === k), `${k}: no longer read — take it off KNOWN`);
});

test('the guard finds the shapes as they were (state §0.339), and leaves a fallback, a built list and a call alone', () => {
    const hits = (src, kind) => logReads(src, kind).map((m) => m.text);
    // The Accounts tab's completed tasks (AccountsTab.jsx, mergeWithCompletedTasks, before §0.339)
    assert.deepEqual(hits([
        'const completedTasks = (tasks || [])',
        "    .filter(t => t.completed || t.status === 'Completed')",
        "    .filter(t => (t.account||'').toLowerCase() === accName || (t.opportunityId && oppIds.includes(t.opportunityId)))",
        "    .map(t => ({ id: t.id, date: t.completedDate || t.dueDate || '', company: t.account || accName }));",
    ].join('\n'), 'task'), ['t.account', 't.account']);
    // The Tasks tab's row (TasksTab.jsx, before §0.339): the deal's name, else the task's — a task has none
    assert.deepEqual(hits("const account = opp?.account || task.account || '';", 'task'), ['task.account']);
    // The two task popups (ModalLayer.jsx), before §0.405
    assert.deepEqual(hits('const a = taskDuePopup.account, b = taskReminderPopup.notes, c = taskDuePopup.description;', 'task'), ['taskDuePopup.account', 'taskReminderPopup.notes']);
    // Reports' deal timeline, before §0.339
    assert.deepEqual(hits("oppActivities.map(a => ({ id: a.id, who: a.createdBy || a.rep || 'Rep' }))", 'activity'), ['a.createdBy', 'a.rep']);
    assert.deepEqual(hits("const n = lastActivity.company;", 'activity'), ['lastActivity.company']);
    // left alone
    assert.deepEqual(hits("activities.filter(a => (a.company || a.accountId) === id)", 'activity'), [], 'a fallback to a column');
    assert.deepEqual(hits("tasks.filter(t => t.accountId === id && t.status === 'Completed')", 'task'), []);
    assert.deepEqual(hits("const feed = tasks.map(t => ({ ...t, accountName: 'x' })); feed.map(t => t.accountName)", 'task'), [], 'not named for tasks');
    assert.deepEqual(hits("const openTasks = tasks.map(t => ({ ...t, accountName: 'x' })); openTasks.map(t => t.accountName + t.bogus)", 'task'), ['t.bogus'], 'a built list carries what it adds, and nothing else');
    assert.deepEqual(hits("const oppActs = opps.map(o => ({ ...o, actCount: 1 })); oppActs.map(o => o.arr)", 'activity'), [], "Reports' deals with their activity counts are not activities");
    assert.deepEqual(hits("byTask.get(id); task.done = true;", 'task'), [], 'a call, a write');
});
