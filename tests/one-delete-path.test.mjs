// tests/one-delete-path.test.mjs
//
// One delete path per record, with its rules (state §0.178; Jeff: "Block it" — a
// contact or account on an open deal is not deleted; "Confirm, no Undo" — a deal;
// "add the delete to thee task rail" — a task).
//
// Before: the data hooks' delete handlers — the open-deal blocks, the confirms —
// had no callers, and the screens deleted with their own code: the Contacts tab's
// row menu deleted at once, with no confirm and no open-deal check, and its bulk
// Delete skipped the check; the Accounts tab's bulk Delete skipped it too; the
// Pipeline's Delete (N) handed the old handler the deal instead of its id and threw
// (no deal deletable since 20 Apr). Now each record's DELETE is sent from one hook
// function, every screen calls it, and contacts.mjs and accounts.mjs refuse what
// the screens keep — a rep's screen holds only the deals the rep may see.
//
// THE GUARD: a parse of every request under src that DELETEs one of the five
// records — it sits in its hook's one function, and that function has a caller.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import { layersAbove } from '../src/utils/escapeOrder.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const between = (src, from, to) => { const a = src.indexOf(from); assert.ok(a >= 0, from); const b = src.indexOf(to, a + from.length); assert.ok(b > a, to); return src.slice(a, b); };

// Each record's one delete function: where it lives.
const PATHS = {
    contacts:      ['src/hooks/useContacts.js', 'handleDeleteContacts'],
    accounts:      ['src/hooks/useAccounts.js', 'handleDeleteAccounts'],
    opportunities: ['src/hooks/useOpportunities.js', 'handleDeleteDeals'],
    activities:    ['src/hooks/useActivities.js', 'handleDeleteActivity'],
    tasks:         ['src/hooks/useTasks.js', 'handleDeleteTask'],
};
// A delete function no screen calls, and why that is allowed — none: the task rail's
// Delete calls the last one.
const NO_CALLER = {};

const srcFiles = () => {
    const out = [];
    const walk = (dir) => {
        for (const e of readdirSync(new URL(dir, ROOT), { withFileTypes: true })) {
            const p = dir + e.name;
            if (e.isDirectory()) walk(p + '/');
            else if (/\.(jsx?|mjs)$/.test(e.name)) out.push(p);
        }
    };
    walk('src/');
    return out;
};
const isFn = (n) => n && /^(ArrowFunctionExpression|FunctionExpression|FunctionDeclaration|ObjectMethod)$/.test(n.type);
const ENDPOINT = /\/\.netlify\/functions\/(contacts|accounts|opportunities|tasks|activities)\b/;

// Every DELETE request to the five endpoints, with the function it sits in (the
// outermost named one: a variable it is assigned to, or a declaration).
const deleteRequests = (file, src) => {
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
    const out = [];
    const visit = (node, anc) => {
        if (!node || typeof node.type !== 'string') return;
        if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && /^(dbFetch|dbWrite|fetch)$/.test(node.callee.name)) {
            const [u, o] = node.arguments;
            const url = u ? src.slice(u.start, u.end) : '';
            const opts = o ? src.slice(o.start, o.end) : '';
            const m = url.match(ENDPOINT);
            if (m && /method:\s*'DELETE'/.test(opts)) {
                // The handler: the outermost function assigned to a name (inside a hook or a
                // component), else the nearest declared function.
                let owner = null;
                for (const a of anc) {
                    if (a.type === 'VariableDeclarator' && a.id.type === 'Identifier' && isFn(a.init)) { owner = a.id.name; break; }
                }
                for (let i = anc.length - 1; !owner && i >= 0; i--) {
                    if (anc[i].type === 'FunctionDeclaration' && anc[i].id) owner = anc[i].id.name;
                }
                out.push({ file, line: node.loc.start.line, record: m[1], owner });
            }
        }
        for (const k of Object.keys(node)) {
            if (k === 'loc') continue;
            const v = node[k];
            if (Array.isArray(v)) v.forEach((c) => visit(c, [...anc, node])); else if (v && typeof v.type === 'string') visit(v, [...anc, node]);
        }
    };
    visit(ast.program, []);
    return out;
};

test('THE GUARD — every DELETE of a contact, account, deal, activity or task is sent from its hook\'s one delete function', () => {
    const all = srcFiles().flatMap((f) => deleteRequests(f, read(f)));
    const astray = all.filter((r) => !(r.file === PATHS[r.record][0] && r.owner === PATHS[r.record][1]));
    assert.deepEqual(astray.map((r) => `${r.file}:${r.line} ${r.record} in ${r.owner}`), []);
    for (const record of Object.keys(PATHS)) assert.ok(all.some((r) => r.record === record), `${record}: its DELETE found`);
});

test('THE GUARD — and every one of those functions has a caller outside its hook, unless named here with its reason', () => {
    const files = srcFiles();
    for (const [record, [hook, fn]] of Object.entries(PATHS)) {
        const called = files.filter((f) => f !== hook).some((f) => new RegExp(`\\b${fn}\\s*\\(`).test(read(f)));
        if (fn in NO_CALLER) { assert.ok(!called, `${fn} has a caller now — take it out of NO_CALLER`); continue; }
        assert.ok(called, `${record}: nothing calls ${fn}`);
    }
});

test('the guard finds the screens\' own deletes as they were (HEAD before §0.178)', () => {
    const before = `
        export default function ContactsTab() {
            const handleDeleteOne = async (contact) => {
                const r = await dbWrite(\`/.netlify/functions/contacts?id=\${contact.id}\`, { method: 'DELETE' });
            };
        }`;
    const hits = deleteRequests('src/Tabs/ContactsTab.jsx', before);
    assert.equal(hits.length, 1);
    assert.equal(hits[0].owner, 'handleDeleteOne', 'and names where it sat');
});

// ── contacts ────────────────────────────────────────────────────────────────

test('contacts: a contact on an open deal is kept and named; the rest go after a confirm, with Undo', () => {
    const src = read('src/hooks/useContacts.js');
    const fn = between(src, 'const handleDeleteContacts = (ids, opts = {}) => {', 'const handleSaveContact');
    assert.ok(fn.includes('const kept = wanted.map(c => ({ c, deal: activeDealsOf(c, deps.opportunities)[0] })).filter(k => k.deal);'));
    assert.ok(fn.includes('const going = wanted.filter(c => !kept.some(k => k.c.id === c.id));'));
    assert.ok(fn.includes('showBlockedDelete(') && fn.indexOf('showBlockedDelete(') < fn.indexOf('showConfirm('), 'all kept: refused before any confirm');
    assert.ok(fn.includes("showConfirm(`Delete ${what}? You'll have a few seconds to undo.${keptLine}`, async () => {"), 'a confirm, naming what is kept');
    assert.ok(fn.indexOf('showConfirm(') < fn.indexOf('dbWrite('), 'nothing sent before the confirm');
    // Moved pin (§0.274): no one-request clear — every Delete sends the ids pressed, an Admin's too (it wiped the org's
    // contacts another tab added since). tests/stale-deletes.test.mjs runs it.
    assert.ok(!fn.includes('clear=true') && !fn.includes('opts.admin'), 'no org-wide clear from a Delete');
    assert.equal(fn.split("method: 'DELETE'").length - 1, 1, 'one DELETE, by id');
    assert.ok(fn.includes("method: 'DELETE'") && fn.indexOf('softDelete(') > fn.lastIndexOf("method: 'DELETE'"), 'Undo once the DELETEs have landed');
    assert.ok(!src.includes('const handleDeleteContact = '), 'the old handler is gone');
});

test('contacts: the tab\'s row menus and bulk Delete call the hook', () => {
    const src = read('src/Tabs/ContactsTab.jsx');
    // Moved pin (§0.274): no `admin` — a Delete goes by id, whoever presses it.
    assert.ok(src.includes('const handleDeleteOne = (contact) => handleDeleteContacts([contact.id]);'));
    assert.ok(!src.includes('admin: userRole'), 'the tab asks for no clear');
    assert.ok(src.includes('const ids = ticked.map(c => c.id);') && src.includes('        handleDeleteContacts(ids, {'), 'the ticked rows on screen (§0.374)');
    assert.ok(!/method:\s*'DELETE'/.test(src), 'the tab sends no DELETE of its own');
});

// ── accounts ────────────────────────────────────────────────────────────────

test('accounts: an account with an open deal is kept; its sub-accounts move to the top level and Undo puts them back', () => {
    const src = read('src/hooks/useAccounts.js');
    const fn = between(src, 'const handleDeleteAccounts = (ids, opts = {}) => {', 'const handleSaveAccount');
    assert.ok(fn.includes('const { kept, going } = keptInOrder(wanted, deps.opportunities, accounts);'), 'by id, or, with no id, the one live account of its name — the server\'s rule, judged in send order (moved in §0.383)');
    assert.ok(fn.includes('showConfirm(') && fn.indexOf('showConfirm(') < fn.indexOf('dbWrite('), 'nothing sent before the confirm');
    assert.ok(fn.includes("will move to the top level."), 'the confirm says what happens to the sub-accounts');
    assert.ok(fn.includes('setAccounts(prev => prev.map(a => (promoted.some(c => c.id === a.id) ? { ...a, parentAccountId: null } : a)));'), 'the screen promotes them as the server does');
    assert.ok(fn.includes('body: JSON.stringify({ id: c.id, parentAccountId: c.parentId, accountTier: c.tier, restore: true }),'), 'Undo puts each back under its account with the tier it had there, marked a restore (§0.198, D21)');
    assert.ok(!src.includes('const handleDeleteAccount = ') && !src.includes('const handleDeleteSubAccount'), 'the old handlers are gone');
});

test('accounts: Select and Delete are an Admin\'s — the server deletes an account for an Admin only', () => {
    const src = read('src/Tabs/AccountsTab.jsx');
    assert.ok(src.includes("const isAdmin    = userRole === 'Admin';"));
    assert.ok(src.includes('{isAdmin && selectMode && ticked.length > 0 && ('));
    assert.ok(src.includes('{isAdmin && (   // Select serves Delete alone'));
    assert.ok(src.includes('const ids = ticked.map(a => a.id);\n        handleDeleteAccounts(ids, {'), 'the ticked rows on screen (§0.374)');
    assert.ok(!/method:\s*'DELETE'/.test(src), 'the tab sends no DELETE of its own');
});

// ── deals ───────────────────────────────────────────────────────────────────

test('deals: confirmed, one DELETE each by id, no Undo — and an Admin\'s', () => {
    const src = read('src/hooks/useOpportunities.js');
    const fn = between(src, 'const handleDeleteDeals = (ids, opts = {}) => {', 'const handleSave = (');
    assert.ok(fn.includes('showConfirm(`Delete ${what}? This cannot be undone.`, async () => {'));
    assert.ok(fn.includes('showConfirm(') && fn.indexOf('showConfirm(') < fn.indexOf('dbWrite('));
    // Moved pin (§0.273): the id sent encoded.
    assert.ok(fn.includes("const r = await dbWrite(`/.netlify/functions/opportunities?id=${encodeURIComponent(o.id)}`, { method: 'DELETE' });"));
    assert.ok(!fn.includes('softDelete('), 'no Undo: a deal re-POSTed is a new deal to the server');
    const pipeline = read('src/Tabs/PipelineTab.jsx');
    assert.ok(pipeline.includes('{isAdmin && selectableView && selectMode && ticked.length > 0 && ('), 'and where rows can be ticked (§0.179)');
    assert.ok(pipeline.includes('const ids = ticked.map(o => o.id);\n        handleDeleteDeals(ids, {') && pipeline.includes('onClick={deleteTicked}'), 'the ids, not the deals');
    assert.ok(!pipeline.includes('handleDelete(opp)'), 'the deal handed over as an id');
    assert.ok(!read('src/components/FunnelView.jsx').includes('handleDelete'), 'the prop it never called');
});

// ── tasks ───────────────────────────────────────────────────────────────────

test('tasks: the task rail\'s Delete — a confirm, the DELETE, then Undo; a writer\'s', () => {
    const src = read('src/hooks/useTasks.js');
    const fn = between(src, 'const handleDeleteTask = (taskId, opts = {}) => {', 'Could not restore the task');
    assert.ok(fn.includes('const task = tasks.find(t => t.id === taskId);'), 'read from the list, not through an updater');
    assert.ok(!src.includes('setTasks(prev => { task ='), 'the updater read');
    assert.ok(fn.includes("showConfirm(`Delete the task \"${title}\"? You'll have a few seconds to undo.`, async () => {"));
    // Moved pin (§0.273): the id sent encoded.
    const del = fn.indexOf("const r = await dbWrite(`/.netlify/functions/tasks?id=${encodeURIComponent(taskId)}`, { method: 'DELETE' });");
    assert.ok(fn.includes('showConfirm(') && del > fn.indexOf('showConfirm('), 'the DELETE awaited, after the confirm');
    assert.ok(fn.indexOf('softDelete(') > del, 'Undo once the DELETE has landed');
    assert.match(fn, /if \(!r\.ok\) \{\s*setTasks\(prev => \(prev\.some\(t => t\.id === taskId\) \? prev : \[\.\.\.prev, task\]\)\);\s*setUndoToast\(\{ error: `Task not deleted — \$\{r\.error\}` \}\);/, 'a refused delete puts the task back and says why');
    const rail = read('src/components/rails/TaskRail.jsx');
    assert.ok(rail.includes("import { canEditCrm } from '../../utils/roles.js';"));
    assert.ok(rail.includes('{!isEditing && !isNew && task && canEditCrm(userRole) && ('), 'a writer\'s, on a saved task, in view mode');
    assert.ok(rail.includes('onClick={() => handleDeleteTask(task.id, { onConfirm: closeRail })}'), 'the rail closes once the user confirms');
});

// ── the rails' Escape ───────────────────────────────────────────────────────

test('a rail\'s Escape never closes it under the app\'s confirm or prompt — App closes those first, and the task\'s Delete asks over its rail', () => {
    // Since §0.189 a rail asks the one order — escapeBlocked('<its name>') — not a list of its
    // own (escape-order.test.mjs runs every pair); the app's dialogs sit above every rail in it.
    const dir = 'src/components/rails/';
    for (const [f, name] of [['TaskRail.jsx', 'taskRail'], ['ContactRail.jsx', 'contactRail'], ['AccountRail.jsx', 'accountRail'], ['ActivityRail.jsx', 'activityRail']]) {
        const s = read(dir + f);
        assert.ok(s.includes(`    const escapeHeld = escapeBlocked('${name}');`), `${f}: its Escape is held while a layer above it is open`);
        assert.ok(s.includes("            if (e.key !== 'Escape' || e.defaultPrevented || escapeHeld) return;"), `${f}: its listener leaves a held Escape`);
        const deps = s.slice(s.indexOf('    const escapeHeld = escapeBlocked(')).match(/\}, \[([^\]]*)\]\);/);
        assert.ok(deps && /\bescapeHeld\b/.test(deps[1]), `${f}: its listener reads the hold of the render it was made in`);
        assert.ok(layersAbove(name, { confirm: true }), `${name}: under the app's confirm`);
    }
});

// ── the server ──────────────────────────────────────────────────────────────

test('server: contacts.mjs refuses a contact on an open deal — after its gates, before the delete, naming no deal', () => {
    const src = read('netlify/functions/contacts.mjs');
    const del = between(src, "if (event.httpMethod === 'DELETE') {", "return { statusCode: 405");
    const check = del.indexOf('if (target && await openDealNamingContact(orgId, target)) {');
    assert.ok(del.includes('if (forbiddenDel) return forbiddenDel;') && check > del.indexOf('if (forbiddenDel) return forbiddenDel;'), 'after the ownership check');
    assert.ok(del.includes('const erase = db.delete(contacts)') && check < del.indexOf('const erase = db.delete(contacts)'), 'before the delete');
    assert.ok(src.includes("const ON_OPEN_DEAL = 'This contact is on an open deal. Take them off the deal, or close it, before deleting.';") && del.includes('return openDealRefusal(headers, ON_OPEN_DEAL);'), 'names no deal — a rep may not see it');
    const clear = del.indexOf('if (await openDealNamingAnyContact(orgId, everyone)) {');
    assert.ok(del.includes("const forbidden = requireRole(auth, ['Admin'], headers);") && clear > del.indexOf("const forbidden = requireRole(auth, ['Admin'], headers);") && clear < del.indexOf('const deleted = await db.delete(contacts).where(eq(contacts.orgId, orgId))'), 'the clear too');
});

test('server: accounts.mjs refuses an account with an open deal — after its gates, before the delete', () => {
    const src = read('netlify/functions/accounts.mjs');
    const del = between(src, "if (event.httpMethod === 'DELETE') {", "return { statusCode: 405");
    const check = del.indexOf('const { deal: holding = null, ties = [] } = target ? await openDealOfAccount(orgId, target) : {};');   // moved in §0.383
    assert.ok(del.includes('if (forbiddenDelete) return forbiddenDelete;') && check > del.indexOf('if (forbiddenDelete) return forbiddenDelete;'), 'after the Admin gate');
    // Moved in §0.282: the delete carries the merged-away condition.
    // Moved in §0.316: the delete names its answer's columns on its next line.
    assert.ok(del.includes('db.delete(accounts).where(and(eq(accounts.id, id), eq(accounts.orgId, orgId), notMerged(accounts)))') && check < del.indexOf('db.delete(accounts).where(and(eq(accounts.id, id), eq(accounts.orgId, orgId), notMerged(accounts)))'), 'before the delete (one write with its promotion, §0.198)');
    const clear = del.indexOf('const holding = await openDealOfAnyAccount(orgId, everyAccount);');
    assert.ok(clear > 0 && clear < del.indexOf('const deleted = await db.delete(accounts).where(eq(accounts.orgId, orgId))'), 'the clear too');
});

test('a delete\'s audit line is the server\'s — each DELETE writes <record>.deleted once the row is gone, and no screen writes its own', () => {
    for (const [file, entity] of [['contacts', 'contact'], ['accounts', 'account'], ['opportunities', 'opportunity'], ['tasks', 'task'], ['activities', 'activity']]) {
        const del = between(read(`netlify/functions/${file}.mjs`), "if (event.httpMethod === 'DELETE') {", 'return { statusCode: 405');
        // Moved pin (§0.275): a rep's three DELETEs answer a missed row through missedWrite (403 still there, 404 gone).
        const gone = Math.max(del.indexOf('if (!deletedRow) return { statusCode: 404'), del.indexOf('if (!deletedRow) return await missedWrite({'), del.indexOf('if (!deletedRow) return (await mergedDeleteRefusal('), del.indexOf('const [deletedRow] = gone;'));   // accounts since §0.282: its claim answers the miss   // awaited since §0.278 (the review); a contact's merged-away answer first since §0.282
        assert.ok(gone > 0 && del.indexOf(`deletionAudit('${entity}', deletedRow`) > gone, `${file}.mjs: its audit line, after the row is gone`);
    }
    // The hooks' own 'delete' lines ran before the answer: a refused delete was logged
    // as one, and a deleted one twice.
    assert.deepEqual(srcFiles().filter((f) => read(f).includes("addAudit('delete'")), []);
});

test('server: _openDeals.mjs reads the org\'s deals with the screens\' own rule', () => {
    const src = read('netlify/functions/_openDeals.mjs');
    assert.ok(src.includes("import { isOpenDeal, dealNamesContact } from '../../src/utils/contactDeals.js';"), 'one rule for the screen and the server');
    assert.ok(src.includes('return rows.find((o) => isOpenDeal(o) && dealNamesContact(o, contact)) || null;'));
    assert.ok(src.includes('const rows = await db.select(DEAL_COLUMNS).from(opportunities).where(and(eq(opportunities.orgId, orgId), named));'), 'this org\'s deals only');
    // Moved in §0.383: a deal with no id is read whole in the org and placed by the screen's rule (dealHolds.js), the org's accounts beside it.
    assert.ok(src.includes('or(eq(opportunities.accountId, account.id), isNull(opportunities.accountId)),'));
    assert.ok(src.includes('.from(accounts).where(eq(accounts.orgId, orgId)),'), 'this org\'s accounts only');
    assert.ok(src.includes('const deal = openDealHolding(account, rows, orgAccounts);') && src.includes('return { deal, ties: deal ? [] : tiesOf(account, rows, orgAccounts) };'));
    assert.ok(src.includes("const likeLiteral = (s) => String(s).replace(/[\\\\%_]/g, (c) => '\\\\' + c);"), 'a name\'s % and _ are literal');
});

// §0.287 review (23 Nov): every org-wide wipe (`?clear=true`) opens with its own Admin gate. The six CRM endpoints hold
// the wipe inside their DELETE, under a request-wide `const forbidden = requireWrite(...)` that a Sales Rep or Manager
// passes (users.mjs's stands under an Admin/Manager check, with no outer `forbidden`; it is read here the same way): deleting the wipe's inner `const forbidden = requireRole(auth, ['Admin'], headers);` leaves its
// `if (forbidden) return forbidden;` reading the outer one, and the whole org's rows open to every member who may write.
// The review measured it: deleting the gate line in accounts, deals, activities, leads or tasks passed all 2,864 unit tests
// (contacts' had one pin, an order pin that passed with the gate gone — tests/order-pins.test.mjs). Here each wipe's first
// two statements are the gate and its return, read straight after the branch opens — never a match elsewhere in the file.
test('§0.287 review: every org-wide wipe (?clear=true) under netlify/functions/ opens with its own Admin gate and its return, before anything it reads or deletes', () => {
    const dir = new URL('netlify/functions/', ROOT);
    const wipes = [];
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.mjs'))) {
        const lines = read(`netlify/functions/${f}`).split(/\r?\n/);
        lines.forEach((l, i) => {
            if (!/^\s*if \((?:event\.queryStringParameters\?\.)?clear === 'true'\) \{$/.test(l)) return;
            const next = lines.slice(i + 1).map((x) => x.trim()).filter((x) => x && !x.startsWith('//')).slice(0, 2);
            wipes.push(f);
            assert.deepEqual(next, ["const forbidden = requireRole(auth, ['Admin'], headers);", 'if (forbidden) return forbidden;'],
                `REGRESSION: ${f}:${i + 1} — the org-wide wipe does not open with its own Admin gate; a request-wide \`forbidden\` would stand in for it`);
        });
    }
    assert.deepEqual(wipes.sort(), ['accounts.mjs', 'activities.mjs', 'contacts.mjs', 'leads.mjs', 'opportunities.mjs', 'tasks.mjs', 'users.mjs'],
        'the seven org-wide wipes, each read — a new one is read here too; one gone, take it out');
});

test('a checkout is LF on every machine — a pin over several lines failed on a Windows one', () => {
    const rules = read('.gitattributes').split(/\r?\n/);
    for (const ext of ['mjs', 'js', 'jsx', 'ts']) assert.ok(rules.includes(`*.${ext} text eol=lf`), ext);
});
