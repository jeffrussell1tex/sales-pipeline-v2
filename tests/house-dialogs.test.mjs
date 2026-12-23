// tests/house-dialogs.test.mjs
//
// Handoff items 13 and 14: every native confirm()/prompt() replaced by the
// app's own dialogs (confirmModal, and windows of their own), and coaching
// notes persisted through settings — with a Manager allowed to write THAT key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const walk = (dir, out = []) => {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p, out);
        else if (/\.(jsx?|mjs)$/.test(name)) out.push(p);
    }
    return out;
};

// Parsed since §0.417, alert() with them (a refused choice was one; no caller could reach it): words in a string are no call.
const NATIVE = ['alert', 'confirm', 'prompt'];
const nativeIn = (src) => {
    const out = [], see = (n) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) return n.forEach(see);
        const c = /^(Optional)?CallExpression$/.test(n.type || '') ? n.callee : null;
        const name = c?.type === 'Identifier' ? c.name : /^(Optional)?MemberExpression$/.test(c?.type || '') && /^(window|globalThis|self)$/.test(c.object.name || '') ? c.property.name ?? c.property.value : null;
        if (NATIVE.includes(name)) out.push(`${name} at line ${n.loc.start.line}`);
        for (const k of Object.keys(n)) if (k !== 'loc') see(n[k]);
    };
    see(parse(src, { sourceType: 'module', plugins: ['jsx'] }).program);
    return out;
};

test('no native alert(), confirm() or prompt() survives anywhere under src/', () => {
    assert.deepEqual(nativeIn("const a = <i onClick={() => alert('x')}/>;\nwindow.confirm?.('y'); self['prompt']('z'); const s = 'alert(s)'; o.alert();"), ['alert at line 1', 'confirm at line 2', 'prompt at line 2']);
    const offenders = [];
    const files = walk(fileURLToPath(new URL('src', root)));
    assert.ok(files.length >= 365, `every source under src/ (${files.length})`);
    for (const f of files) offenders.push(...nativeIn(readFileSync(f, 'utf8')).map((x) => `${f}: ${x}`));
    assert.deepEqual(offenders, [], 'native dialogs');
});

test('the house prompt went with its last caller (Q42): nothing names it', () => {
    for (const f of walk(fileURLToPath(new URL('src', root)))) assert.ok(!/\b(showPrompt|promptModal|setPromptModal)\b/.test(readFileSync(f, 'utf8')), f);
});

test('every replaced site goes through showConfirm', () => {
    assert.ok(read('src/Tabs/ReportsTab.jsx').includes('showConfirm(`Delete the saved report "${r.name}"? This cannot be undone.`, async () => {'));
    assert.ok(read('src/components/documents/DocumentRail.jsx').includes('showConfirm(`Delete "${doc.name}"? This removes the file and all its versions, and cannot be undone.`, () => {'));
    assert.ok(read('src/Tabs/DocumentsTab.jsx').includes('showConfirm(`Delete "${doc.name}"? This removes the file and all its versions, and cannot be undone.`, () => {'));
    // Since §0.232 Edit brand asks through the one close every window shares — useLocalLayer's, which asks through
    // showConfirm ("Discard changes?", tests/tab-layers.test.mjs).
    assert.ok(read('src/Tabs/settings/quoting/EditBrandModal.jsx').includes('  const close = useLocalLayer(true, { onClose, dirty, busy: saving });'));
    assert.ok(read('src/hooks/useCloseRequest.js').includes('now.showConfirm(DISCARD_MESSAGE, () => {'));
    // PriceBookDetail.jsx (two showConfirm sites) was deleted in §0.149 — the
    // Settings card now opens Quotes → Price Book, the catalog quotes draw from.
    // RolesDetail's "Rename role" prompt went with the invented roles it renamed
    // (§0.171): the page is a statement of the six real ones and renames nothing.
    assert.ok(!/\bprompt\(|\bconfirm\(/.test(read('src/Tabs/settings/people/RolesDetail.jsx')), 'no native dialog on the Roles page');
    // The coaching note moved from the house prompt to its own dialog with a
    // picker (state §0.82; tests/coaching-notes.test.mjs pins that wiring).
    const sm = read('src/Tabs/SalesManagerTab.jsx');
    assert.ok(!sm.includes("prompt('Add coaching note"));
    assert.ok(sm.includes('onClick={showCoachingNote}'));
});

test('coachingNotes is OUT of settings.mjs entirely (§0.83), and the Manager carve-out is gone (§0.82)', () => {
    const s = read('netlify/functions/settings.mjs');
    assert.doesNotMatch(s, /coachingNotes:/, 'neither half carries the key — the notes have their own table');
    assert.ok(!s.includes('managerNote'), 'no Manager may write the settings blob');
    assert.ok(s.includes("const forbidden = requireRole(auth, ['Admin'], headers);"));
});

// §0.272: a confirm's button names its own action. ModalLayer falls back to "Delete" for a danger confirm
// with no labels — right for a delete, wrong over a Void, a Rotate, a Remove or a Deactivate (Jeff, 19 Nov:
// "Void button wording"). Every showConfirm under src/ is parsed: a danger one (third argument true or left
// out) whose message is not a literal starting "Delete" or "Permanently delete" passes labels naming its
// confirm word.
test('§0.272 every danger confirm that is not a delete names its own button', async () => {
    const { parse } = await import('@babel/parser');
    const ml = read('src/components/layout/ModalLayer.jsx');
    assert.ok(ml.includes("{confirmModal.labels?.confirm || (confirmModal.danger !== false ? 'Delete' : 'Confirm')}"),
        'the premise: an unlabelled danger confirm reads "Delete"');
    assert.ok(read('src/App.jsx').includes('const showConfirm = (message, onConfirm, danger = true, labels = null) => {'),
        'the premise: danger defaults to true');
    const calls = [], offenders = [];
    for (const f of walk(fileURLToPath(new URL('src', root)))) {
        const src = readFileSync(f, 'utf8');
        if (!src.includes('showConfirm(')) continue;
        const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
        const visit = (n) => {
            if (!n || typeof n.type !== 'string') return;
            if (n.type === 'CallExpression') {
                const c = n.callee;
                const name = c.type === 'Identifier' ? c.name : (c.type === 'MemberExpression' && !c.computed ? c.property.name : null);
                if (name === 'showConfirm' && n.arguments.length) {
                    const [msg, , danger, labels] = n.arguments;
                    const where = `${f.replace(/\\/g, '/').replace(/^.*?\/src\//, 'src/')}:${n.loc.start.line}`;
                    calls.push(where);
                    const isDanger = !danger || !(danger.type === 'BooleanLiteral' && danger.value === false);
                    const head = msg.type === 'StringLiteral' ? msg.value
                        : msg.type === 'TemplateLiteral' ? msg.quasis[0].value.cooked : null;
                    const isDelete = head != null && /^(Delete|Permanently delete) /.test(head);
                    const named = labels && (labels.type === 'Identifier'
                        || (labels.type === 'ObjectExpression' && labels.properties.some(p => p.key && (p.key.name || p.key.value) === 'confirm')));
                    if (isDanger && !isDelete && !named) offenders.push(`${where}: ${src.slice(msg.start, msg.end).slice(0, 60)}`);
                }
            }
            for (const k of Object.keys(n)) {
                if (k === 'loc') continue;
                const v = n[k];
                if (Array.isArray(v)) v.forEach(visit); else if (v && typeof v === 'object') visit(v);
            }
        };
        visit(ast.program);
    }
    assert.ok(calls.length >= 35, `the scan reads every confirm (found ${calls.length})`);
    assert.deepEqual(offenders, [], 'a danger confirm that is not a delete shows "Delete" on its button');
    // The batch's own five, by their words.
    assert.ok(read('src/Tabs/DispatchTab.jsx').includes("a new invoice can be raised for this job.`, go, true, { confirm: 'Void invoice' });"));
    const audit = read('src/Tabs/settings/audit/AuditDetail.jsx');
    assert.ok(audit.includes("}, true, { confirm: 'Rotate secret' });"));
    assert.ok(audit.includes("}, true, { confirm: 'Remove' });"));
    assert.ok(read('src/Tabs/SalesManagerTab.jsx').includes("()=>removeSpiff(spiff),true,{ confirm: 'Remove' })"));
    assert.ok(read('src/hooks/useQuotes.js').includes("doDelete, true, { confirm: 'Deactivate' });"));
});
