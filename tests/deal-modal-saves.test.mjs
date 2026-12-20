// tests/deal-modal-saves.test.mjs
//
// What a deal's modal logs, deletes and notes is saved (state §0.177). ModalLayer
// handed OpportunityModal five callbacks that set the screen and sent nothing:
// an activity logged in the deal's History tab was gone on reload and one deleted
// there came back; a team note posted, edited or deleted lived on the deal on
// screen until the deal was saved — closing the modal instead lost it on reload.
// They now go through the data hooks — handleLogActivity, handleDeleteActivity,
// saveDealComments — and answer { ok, error }, which the modal shows: a failed
// save keeps the form, the draft or the edit.
//
// THE GUARD below is the class: a parse of every handler under src that sets a
// shared list — the rows the server stores — with no server call anywhere in it.
// The five were all it found among the record lists; what is left is named, each
// with its reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parse } from '@babel/parser';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const between = (src, from, to) => { const a = src.indexOf(from); assert.ok(a >= 0, from); const b = src.indexOf(to, a); assert.ok(b > a, to); return src.slice(a, b); };

// ── the five callbacks ──────────────────────────────────────────────────────

test('ModalLayer: the deal modal logs, deletes and notes through the hooks — nothing set on screen alone', () => {
    const src = read('src/components/layout/ModalLayer.jsx');
    const props = between(src, '<OpportunityModal', 'onClose={() => {');
    // Moved in §0.261 (Part 6): the form's id, kept across its presses.
    assert.ok(props.includes("onSaveActivity={(activityData) => handleLogActivity({ ...activityData, id: activityData.id || ('id_' + crypto.randomUUID()), createdAt: new Date().toISOString() })}"));   // repointed §0.369: who logs it is the server's, by id — no author sent
    assert.ok(!props.includes('author: currentUser'), 'REGRESSION (§0.369): the deal History tab sent a name as the author');
    assert.ok(props.includes('onDeleteActivity={(activityId) => handleDeleteActivity(activityId)}'));
    // Since §0.236 each is one operation the server applies (tests/deal-data.test.mjs holds the rule).
    assert.ok(props.includes("onSaveComment={(oppId, text) => saveNotes(oppId, { op: 'add', text })}"));
    assert.ok(props.includes("onEditComment={(oppId, commentId, newText) => saveNotes(oppId, { op: 'edit', id: commentId, text: newText })}"));
    assert.ok(props.includes("showConfirm('Delete this note? It cannot be undone.', () => { if (sending) sending(); saveNotes(oppId, { op: 'delete', id: commentId }).then(answer); });"));
    for (const setter of ['setActivities(', 'setOpportunities(']) assert.ok(!props.includes(setter), `${setter} in the deal modal's props`);
    const notes = between(src, 'const saveNotes = async (oppId, note) => {', 'return (');
    assert.ok(notes.includes('const r = await saveDealNote(oppId, note);'));
    assert.ok(notes.includes('if (!stillOrg(askedOrg)) return stopped();') && notes.indexOf('if (!stillOrg(askedOrg)) return stopped();') < notes.indexOf('setEditingOpp('), 'the open deal takes the notes after the org check');
    assert.ok(notes.includes('if (Array.isArray(r.comments)) setEditingOpp('), 'and only the notes the server answered');
});

test('useActivities: a logged activity is POSTed and shown only once the server has it', () => {
    const src = read('src/hooks/useActivities.js');
    const log = between(src, 'const handleLogActivity = async (activity) => {', 'adoptScores(r.data);');   // §0.261: a landed-before answer returns ok first
    assert.ok(log.includes("const r = await dbWrite('/.netlify/functions/activities', {"));
    assert.ok(log.includes("method: 'POST',"));
    // Moved in §0.261: an answer that proves nothing is said as maybe; one saying it is already stored landed with an earlier press.
    const refusedAt = log.indexOf("if (!r.ok) return { ok: false, error: r.unknown ? maybeSaid('The activity', 'saved', r.error) : r.error, unknown: r.unknown };");
    assert.ok(refusedAt > 0, 'a refused POST answers its error');
    assert.ok(log.indexOf('if (!r.ok && r.landed) { loadActivities(); return { ok: true }; }') > 0 && log.includes('if (!r.ok && r.landed)') && log.indexOf('if (!r.ok && r.landed)') < refusedAt, 'already stored: landed, the list read again');
    assert.ok(log.includes('setActivities(prev => [...prev, r.data?.activity || activity]);') && refusedAt < log.indexOf('setActivities(prev => [...prev, r.data?.activity || activity]);'), 'shown only after the POST landed — the row as stored (state §0.350)');
    assert.ok(src.includes('handleLogActivity,'), 'returned');
});

test('useActivities: a delete asks, waits for its DELETE, and offers Undo only after it landed', () => {
    const src = read('src/hooks/useActivities.js');
    const del = between(src, 'const handleDeleteActivity = (activityId) => {', 'const handleLogActivity');
    assert.ok(del.includes('const activity = activities.find(a => a.id === activityId);'), 'read from state, not through an updater');
    assert.ok(!del.includes('setActivities(prev => { activity ='), 'the updater read');
    assert.ok(del.includes("showConfirm('Delete this activity? You\\'ll have a few seconds to undo.', async () => {"));
    // Moved pin (§0.273): the id sent encoded.
    const awaitAt = del.indexOf("const r = await dbWrite(`/.netlify/functions/activities?id=${encodeURIComponent(activityId)}`, { method: 'DELETE' });");
    assert.ok(awaitAt > 0, 'the DELETE awaited');
    assert.ok(del.indexOf('softDelete(') > awaitAt, 'Undo once the DELETE has landed');
    assert.ok(del.indexOf("setUndoToast({ error: `Activity not deleted — ${r.error}` });") > awaitAt, 'a refused delete says so');
    assert.match(del, /if \(!r\.ok\) \{\s*setActivities\(prev => \(prev\.some\(a => a\.id === activityId\) \? prev : \[\.\.\.prev, activity\]\)\);/, 'and puts the row back');
});

test('App: useActivities gets the shared deps — softDelete and setUndoToast are defined in it', () => {
    const app = read('src/App.jsx');
    assert.ok(app.includes('} = useActivities(_deps);'));
    assert.ok(!app.includes('useActivities({ showConfirm'), 'handed showConfirm alone');
    for (const name of ['handleLogActivity,', 'saveDealNote,']) assert.ok(app.split(name).length - 1 >= 1, name);
});

test('useOpportunities: a note is PUT alone, one operation, and the list takes the notes the server answers — after the org check', () => {
    const src = read('src/hooks/useOpportunities.js');
    // Moved in §0.271: a delete of a note gone already returns done earlier — the save read to its end.
    const save = between(src, 'const saveDealNote = async (oppId, note) => {', '\n    };');
    assert.ok(save.includes("method: 'PUT',"));
    assert.ok(save.includes('body: JSON.stringify({ id: oppId, note }),'), 'the operation alone (state §0.236)');
    assert.ok(/if \(!stillOrg\(askedOrg\)\) return stopped\(\);   \/\/ the deal modal was remounted by the switch\r?\n        const notes = res\.ok/.test(save), 'the org checked after the answer, before its notes are read');
    assert.ok(save.includes('// the deal modal was remounted by the switch') && save.indexOf('// the deal modal was remounted by the switch') < save.indexOf('setOpportunities('), 'and before the list is set');
    assert.ok(save.includes('const notes = res.ok ? body?.opportunity?.comments : body?.comments;'), 'the notes as stored — on a refusal too');
    assert.ok(save.includes("if (!res.ok) return { ok: false, error: body?.error"), 'a refused PUT answers its error');
});

test('OpportunityModal: the History tab and the notes wait for the save — a failure keeps what was typed and says why', () => {
    const src = read('src/components/modals/OpportunityModal.jsx');
    const log = between(src, 'const logActivity = async () => {', 'Save Activity</PrimaryBtn>');
    assert.ok(log.includes('const r = await onSaveActivity('));
    assert.ok(log.includes("if (!r?.ok) { setLogState({ saving: false, error: r?.error || 'The activity was not saved.' }); return; }"), 'a failed save keeps the form');
    assert.ok(log.indexOf("if (!r?.ok) { setLogState({ saving: false, error: r?.error || 'The activity was not saved.' }); return; }") < log.indexOf("setNewActivity({ type: 'Call'"), 'the form resets only after a save');
    assert.ok(src.includes('<PrimaryBtn type="button" saving={logState.saving} onClick={logActivity}>Save Activity</PrimaryBtn>'));
    assert.ok(src.includes('{logState.error && ('));
    const post = between(src, 'const postNote = async () => {', 'const saveNoteEdit');
    assert.ok(post.includes("if (!r?.ok) { setNoteState({ saving: false, error: r?.error || 'The note was not saved.' }); return; }"), 'a failed post keeps the draft');
    assert.ok(post.indexOf("if (!r?.ok) { setNoteState({ saving: false, error: r?.error || 'The note was not saved.' }); return; }") < post.indexOf("setCommentDraft(''); setMentionQuery(null);"), 'the draft clears only after a save');
    const edit = between(src, 'const saveNoteEdit = async (commentId) => {', 'const deleteNote');
    assert.ok(edit.includes("if (!r?.ok) { setNoteState({ saving: false, error: r?.error || 'The note was not saved.' }); return; }"), 'a failed edit stays open');
    assert.ok(edit.includes('return; }') && edit.indexOf('return; }') < edit.indexOf('setEditingCommentId(null);'), 'the edit closes only after a save');
    // Moved in §0.261: a post whose answer proved nothing holds Post — its note id is the server's, never a second note.
    assert.ok(src.includes('<PrimaryBtn type="button" saving={noteState.saving} disabled={notePostHeld} onClick={postNote}>Post Note</PrimaryBtn>'));
    assert.ok(post.includes('if (!text || noteState.saving || notePostHeld || !onSaveComment) return;') && post.includes('if (r?.unknown) setNotePostHeld(true);') && post.indexOf('if (r?.unknown) setNotePostHeld(true);') < post.indexOf("if (!r?.ok) { setNoteState("), 'held before the error is said');
    assert.ok(src.includes('<PrimaryBtn type="button" saving={noteState.saving} onClick={() => saveNoteEdit(c.id)}>Save</PrimaryBtn>'));
    assert.ok(src.includes('<button type="button" onClick={() => deleteNote(c.id)} title="Delete"'));
    assert.ok(src.includes('{noteState.error && ('));
    assert.equal((src.match(/onSaveComment && onSaveComment\(/g) || []).length, 0, 'a post that never waited');
});

// ── the class ───────────────────────────────────────────────────────────────

const SHARED = new Set(['setOpportunities', 'setAccounts', 'setContacts', 'setTasks', 'setActivities', 'setCoachingNotes',
    'setDocuments', 'setQuotes', 'setProducts', 'setLeads', 'setSpiffClaims', 'setSettings']);
// A server call: a request, or a helper that sends one and answers with what it saved — since §0.222 an invitation's
// revoke too (UsersDetail.jsx revokeInvite: its answer is the lists as the server wrote them); since §0.225 the settings
// senders writeSettings and addToSettingsList, and takeLatestSettings, whose answer is the settings as the server holds
// them (src/Tabs/settings/shared/saveSettings.js).
const SERVER = /\b(dbFetch|dbWrite|putSettings|writeSettings|addToSettingsList|takeLatestSettings|fetch|postNew|putBulk|saveUser|saveExtra|setMemberActive|revokeInvite|uploadNewDocument|uploadNewVersion|handleSave\w*|handleDelete\w*|handleLog\w*|saveDeal\w*|handleMerge|undoMerge|handleContactMerge|softDelete|load[A-Z]\w*)\s*\(/;
// What sets a shared list without a request of its own, and why that is right.
const ALLOWED = [
    ['src/App.jsx', 'setOpportunities(prev => withDealScores(prev, scores))', 'an activity save\'s answer (AI scoring batch 2A): the deal scores the server worked out and wrote in that request, handed back as `dealScores` — the caller checked the answer is this org\'s'],
    ['src/App.jsx', 'setOpportunities(prev => prev.map(o => (o.id === wrote.id ? { ...o, ...wrote } : o)))', 'an accepted quote\'s answer (§0.376): what its save wrote on the deal — the revenue and the score — handed back as `deal`; useQuotes checked the answer is this org\'s'],
    ['src/hooks/useCoachingNotes.js', 'setCoachingNotes(prev => (prev.length ? [] : prev))', 'empties the list when there is no org'],
    ['src/Tabs/SalesManagerTab.jsx', 'setSettings(prev => ({...prev, __qbTerrFilter:v}))', 'a screen filter kept on the settings object, never saved'],
    ['src/Tabs/SalesManagerTab.jsx', 'setSettings(prev=>({...prev,_spiffClaimFilter:s}))', 'a screen filter kept on the settings object, never saved'],
    ['src/Tabs/settings/shared/usePanelRevs.js', 'setSettings((prev) => ({ ...prev, revs: revsAfter(prev?.revs, answer?.revs) }))', 'merges the tokens a send answered; called only straight after one'],
    ['src/Tabs/LeadsTab.jsx', 'setLeads(prev => prev.map(l => l.id === resolved.leadId ? { ...l, ownerId: resolved.requesterId, assignedTo: requester?.name || l.assignedTo } : l))', 'a claim request the server answered as approved already (§0.373): takeResolved is called only with a refusal\'s request as stored'],
    ['src/App.jsx', 'setTasks(prev => (prev.some(t => t.id === task.id) ? prev : [...prev, task]))', 'a message link\'s task (§0.237): the row the server\'s own list answered (linkedRecord fetched it), added for the rail before the list\'s load lands'],
];

const isFn = (n) => n && /^(ArrowFunctionExpression|FunctionExpression|FunctionDeclaration|ObjectMethod|ClassMethod)$/.test(n.type);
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
const screenOnly = (file, src) => {
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
    const local = new Set([...src.matchAll(/const \[\w+,\s*(set\w+)\]\s*=\s*useState/g)].map((m) => m[1]));
    const owner = /^src\/(App\.jsx|hooks\/[^/]+\.js)$/.test(file);
    const hits = [];
    const visit = (node, anc) => {
        if (!node || typeof node.type !== 'string') return;
        if ((node.type === 'CallExpression' || node.type === 'OptionalCallExpression') && node.callee.type === 'Identifier' && SHARED.has(node.callee.name)
            && (owner || !local.has(node.callee.name))) {
            const fns = anc.filter(isFn);
            const handler = fns.length >= 2 ? fns[1] : fns[0];
            if (handler && !SERVER.test(src.slice(handler.start, handler.end))) {
                hits.push({ file, line: node.loc.start.line, call: src.slice(node.start, node.end).replace(/\s+/g, ' ') });
            }
        }
        for (const k of Object.keys(node)) {
            if (k === 'loc' || k === 'start' || k === 'end') continue;
            const v = node[k];
            if (Array.isArray(v)) v.forEach((c) => c && typeof c.type === 'string' && visit(c, [...anc, node]));
            else if (v && typeof v.type === 'string') visit(v, [...anc, node]);
        }
    };
    visit(ast.program, []);
    return hits;
};

test('THE GUARD — no handler sets a shared list without a server call, unless it is named here with its reason', () => {
    const hits = srcFiles().flatMap((f) => screenOnly(f, read(f)));
    const unexplained = hits.filter((h) => !ALLOWED.some(([file, call]) => h.file === file && h.call.startsWith(call)));
    assert.deepEqual(unexplained.map((h) => `${h.file}:${h.line} ${h.call.slice(0, 90)}`), []);
    // and every allowance still names something — a stale one would excuse the next
    for (const [file, call] of ALLOWED) assert.ok(hits.some((h) => h.file === file && h.call.startsWith(call)), `stale allowance: ${file} ${call}`);
});

test('T1 — the guard sees an optional call — setAccounts?.(…) in a handler with no request (state §0.207)', () => {
    const made = 'export function useMade(deps) { const { setAccounts } = deps; const drop = (id) => { setAccounts?.(prev => prev.filter(a => a.id !== id)); }; return { drop }; }';
    assert.equal(screenOnly('src/hooks/useMade.js', made).length, 1);
    const sent = made.replace('const drop = (id) => {', 'const drop = async (id) => { await dbWrite(\'/x\', {});');
    assert.equal(screenOnly('src/hooks/useMade.js', sent).length, 0, 'a handler that sends a request is not screen-only');
});

test('the guard finds the five it was written for, as they were (HEAD before §0.177)', () => {
    const before = `
        export default function ModalLayer() {
            const { setActivities, setOpportunities, setEditingOpp, currentUser } = useApp();
            return (<OpportunityModal
                onSaveActivity={(activityData) => { const newId = 'id_' + crypto.randomUUID(); setActivities(prev => [...prev, { ...activityData, id: newId }]); }}
                onDeleteActivity={(activityId) => { setActivities(prev => prev.filter(a => a.id !== activityId)); }}
                onSaveComment={(oppId, comment) => { setOpportunities(prev => prev.map(o => o)); }}
                onEditComment={(oppId) => { setOpportunities(prev => prev.map(o => o)); }}
                onDeleteComment={(oppId) => { setOpportunities(prev => prev.map(o => o)); }}
            />);
        }`;
    assert.equal(screenOnly('src/components/layout/ModalLayer.jsx', before).length, 5);
});

// ── the Competitors box (state §0.362; Jeff, 14 Dec: Q10) ───────────────────

test('the deal window draws no Competitors box — it saved nothing, a deal has no such column — RENDERED', () => {
    const require = createRequire(import.meta.url);
    const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true }), useUser: () => ({ user: null }), useOrganization: () => ({}) };
    const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
    const out = buildSync({ stdin: { contents: "export { default as W } from './src/components/modals/OpportunityModal.jsx'; export { AppProvider } from './src/AppContext.jsx';", resolveDir: fileURLToPath(ROOT), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : require(id)), m, m.exports);
    globalThis.window ??= { innerWidth: 1400, innerHeight: 900, addEventListener() {}, removeEventListener() {} };
    const settings = { competitors: ['Acme Rival'], painPoints: [], funnelStages: [{ name: 'Proposal', weight: 50 }], users: [] };
    const deal = { id: 'd1', orgId: 'o', stage: 'Proposal', opportunityName: 'Deal', account: 'A', pipelineId: 'default' };
    const ctx = { settings, userRole: 'Admin', escapeBlocked: () => false, opportunities: [deal], accounts: [], contacts: [], tasks: [], activities: [], isMobile: false, currentUser: 'x', loads: {} };
    const t = textOf(renderToStaticMarkup(createElement(m.exports.AppProvider, { value: ctx }, createElement(m.exports.W, { opportunity: deal, settings, accounts: [], contacts: [], pipelines: [], activities: [], tasks: [], onClose() {}, onSave() {}, currentUser: 'x' }))));
    assert.ok(t.includes('Add a pain point'), t.slice(0, 600));
    assert.ok(!/competitor|Acme Rival/i.test(t), 'box drawn');
});
