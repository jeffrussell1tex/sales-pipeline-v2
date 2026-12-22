// tests/owner-kept.test.mjs
//
// PROD, 9 Oct (state §0.193; Jeff: "I am in production and I cant close lost a deal. it
// is stuck here"): two members of Jeff's org read "Jeff Russell" ('Jeff Russell' and
// 'Jeff Russell   '). Every update resolved the owner name it was sent, changed or not,
// so every save of a deal naming Jeff Russell answered 409 "Ambiguous owner"; and the
// Closed Lost dialog put that refusal in the deal window, which had closed when the
// dialog opened — it sat there without a word. Jeff unblocked it by renaming the other
// member; these hold the fix:
//   KEEP     an update that names the owner the row already names, on a row with an
//            owner id, keeps that owner (keepsOwner, run here) — every update path
//            passes its stored row (THE GUARD: a parse of every ownerIdForUpdate call)
//   WORDS    the ambiguous-owner 409 says what to do and carries no member's email
//   DIALOG   the reason dialog shows a refused save, keeps the choice, sends one save at
//            a time, and closes without saving (Jeff: "Close without saving"); a new
//            deal keeps one id across retries; N no longer opens a deal window over it
// tests/integration/owner-kept.itest.mjs proves KEEP against the real endpoints.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import { keepsOwner, sendsHeldName, OWNER_NAME_COLUMNS } from '../netlify/functions/_ownership.mjs';
import { ambiguousWords } from '../src/utils/ownerDecide.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const between = (src, from, to) => { const a = src.indexOf(from); assert.ok(a >= 0, from); const b = src.indexOf(to, a + from.length); assert.ok(b > a, to); return src.slice(a, b); };
const count = (src, s) => src.split(s).length - 1;
const walk = (node, visit) => {
    if (!node || typeof node.type !== 'string') return;
    visit(node);
    for (const k of Object.keys(node)) {
        if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra') continue;
        const v = node[k];
        if (Array.isArray(v)) v.forEach((c) => walk(c, visit));
        else if (v && typeof v.type === 'string') walk(v, visit);
    }
};

const OWNER = 'usr_itest-twin';

test('KEEP: the owner named in exactly the stored text, on a row with an owner id, is kept — what every editor sends back', () => {
    assert.equal(keepsOwner({ salesRep: 'Jeff Russell', ownerId: OWNER }, { salesRep: 'Jeff Russell' }, 'opportunity'), true);
    assert.equal(keepsOwner({ salesRep: 'Jeff Russell   ', ownerId: OWNER }, { salesRep: 'Jeff Russell   ' }, 'opportunity'), true, 'the prod pair\'s spaced text, sent back as stored');
});

test('KEEP: another spelling is a pick — it resolves (and two members of one name answer 409), never keeps', () => {
    // The review (§0.193): picking the other of 'Jeff Russell' / 'Jeff Russell   ' sent the
    // other spelling, which a trimmed, any-case match KEPT — the move was silently lost.
    const stored = { salesRep: 'Jeff Russell', ownerId: OWNER };
    for (const name of ['jeff russell', '  JEFF RUSSELL   ', 'Jeff Russell   ', 'Jeff  Russell']) {
        assert.equal(keepsOwner(stored, { salesRep: name }, 'opportunity'), false, JSON.stringify(name));
    }
});

test('KEEP: a different name, a cleared name, an omitted name, or a row with no owner id is resolved as before', () => {
    const stored = { salesRep: 'Jeff Russell', ownerId: OWNER };
    assert.equal(keepsOwner(stored, { salesRep: 'Solo Rep' }, 'opportunity'), false, 'a reassignment');
    assert.equal(keepsOwner(stored, { salesRep: '' }, 'opportunity'), false, 'cleared');
    // An owned row whose name text is blank (an account saved with only its id): a save
    // that names no one either keeps it — it unassigned it (§0.193's second review).
    assert.equal(keepsOwner({ salesRep: '', ownerId: OWNER }, { salesRep: '  ' }, 'opportunity'), true, 'blank over blank keeps');
    assert.equal(keepsOwner({ accountOwner: null, ownerId: OWNER }, { accountOwner: '' }, 'account'), true);
    assert.equal(keepsOwner({ salesRep: '', ownerId: null }, { salesRep: '' }, 'opportunity'), false, '...but a row with no owner id has nothing to keep');
    assert.equal(keepsOwner(stored, { salesRep: null }, 'opportunity'), false);
    assert.equal(keepsOwner(stored, { nextSteps: 'x' }, 'opportunity'), false, 'not named: ownerIdForUpdate leaves it before this');
    assert.equal(keepsOwner({ salesRep: 'Jeff Russell', ownerId: null }, { salesRep: 'Jeff Russell' }, 'opportunity'), false, 'saved before ids: it still heals');
    assert.equal(keepsOwner({ salesRep: 'Jeff Russell', ownerId: 'user_clerk123' }, { salesRep: 'Jeff Russell' }, 'opportunity'), false, 'a Clerk id is no owner id');
    assert.equal(keepsOwner(undefined, { salesRep: 'Jeff Russell' }, 'opportunity'), false, 'no stored row');
    assert.equal(keepsOwner(stored, undefined, 'opportunity'), false);
});

test('KEEP: each entity reads its own owner-name column', () => {
    for (const [entity, col] of Object.entries(OWNER_NAME_COLUMNS)) {
        assert.equal(keepsOwner({ [col]: 'Ann Lee', ownerId: OWNER }, { [col]: 'Ann Lee' }, entity), true, entity);
        assert.equal(keepsOwner({ [col]: 'Ann Lee', ownerId: OWNER }, { [col]: 'Bo Chen' }, entity), false, entity);
    }
    // Since §0.365 keepsOwner asks the owner-id column first (sendsHeldName holds the name compare): an unregistered
    // entity throws either way, by its name.
    assert.throws(() => keepsOwner({}, {}, 'widget'), /no ownership rule registered|no display-name column registered/);
    assert.throws(() => sendsHeldName({}, {}, 'widget'), /no display-name column registered/);
});

test('HELD (state §0.365): the name the record holds — on any row, an owner id or none — is the compare keepsOwner keeps, and the owner rule reads as `held`', () => {
    for (const [entity, col] of Object.entries(OWNER_NAME_COLUMNS)) {
        assert.equal(sendsHeldName({ [col]: 'Ann Lee', ownerId: null }, { [col]: 'Ann Lee' }, entity), true, `${entity}: held with no owner id (no heal, graft 2)`);
        assert.equal(sendsHeldName({ [col]: 'Ann Lee', ownerId: OWNER }, { [col]: 'ann lee' }, entity), false, `${entity}: another spelling is named anew`);
        assert.equal(sendsHeldName({ [col]: '', ownerId: OWNER }, { [col]: '  ' }, entity), true, `${entity}: blank over blank`);
        assert.equal(sendsHeldName({ [col]: 'Ann Lee', ownerId: OWNER }, { [col]: '' }, entity), false, `${entity}: blank over a name is a clear`);
    }
    assert.equal(sendsHeldName(null, { salesRep: 'x' }, 'opportunity'), false, 'a create holds nothing');
    assert.equal(keepsOwner({ salesRep: 'Ann Lee', ownerId: null }, { salesRep: 'Ann Lee' }, 'opportunity'), false, 'keepsOwner still wants an owner id (activities heal by it)');
});

test('KEEP: ownerIdForUpdate asks it first, after the omitted-name answer', () => {
    const s = read('netlify/functions/_lib.mjs');
    const fn = between(s, 'export async function ownerIdForUpdate({ payload, entity, orgId, stored }) {', '\n}\n');
    const omitted = fn.indexOf("if (!payload || !(nameKey in payload)) return { change: false };");
    const kept = fn.indexOf('if (keepsOwner(stored, payload, entity)) return { change: false };');
    const resolved = fn.indexOf('await resolveOwnerId(supplied, orgId)');
    assert.ok(omitted > 0 && kept > omitted && resolved > kept, 'omitted, then kept, then resolved');
    assert.ok(s.includes("import { ownerColumnOf, ownerKeyFor, ownerNameKeyFor, mayMutate, OWNERSHIP_FORBIDDEN, isAppUserId, keepsOwner } from './_ownership.mjs';"));
});

test('THE GUARD: every update\'s owner call passes the stored row it loaded (ownerDecided since §0.365; an activity\'s activityOwnerOf since §0.369)', () => {
    const dir = new URL('netlify/functions/', ROOT);
    const calls = [];
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.mjs') && n !== '_lib.mjs')) {
        const src = read(`netlify/functions/${f}`);
        if (!src.includes('ownerIdForUpdate(') && !src.includes('ownerDecided(') && !src.includes('activityOwnerOf(')) continue;
        walk(parse(src, { sourceType: 'module' }), (n) => {
            // Repointed §0.369: an activity's author by id (activityOwnerOf) — its create names no stored row, its edit the one it loaded.
            if (n.callee?.type === 'Identifier' && n.callee.name === 'ownerIdForUpdate' && n.type === 'CallExpression') { calls.push(`${f} ownerIdForUpdate`); return; }
            if (n.type === 'CallExpression' && n.callee.type === 'Identifier' && (n.callee.name === 'activityOwnerOf' || n.callee.name === 'ownerDecided')) {
                const arg = n.arguments[0];
                const stored = arg?.type === 'ObjectExpression' && arg.properties.find((p) => p.key?.name === 'stored');
                // A create names no stored row (ownerDecided's own default, null): counted apart.
                if (!stored) { calls.push(`${f} create`); return; }
                calls.push(`${f} ${stored ? src.slice(stored.value.start, stored.value.end) : '(none)'}`);
            }
        });
    }
    assert.deepEqual(calls.sort(), [
        'accounts.mjs create', 'accounts.mjs prior', 'activities.mjs create', 'activities.mjs target', 'contacts.mjs create', 'contacts.mjs target',
        'leads.mjs create', 'leads.mjs existing', 'opportunities.mjs create', 'opportunities.mjs existing', 'tasks.mjs create', 'tasks.mjs existing',
    ]);
    // ...and each name is the full stored row that file loaded (select() of the table, by id and org).
    for (const [f, v, table] of [['accounts', 'prior', 'accounts'], ['activities', 'target', 'activities'], ['contacts', 'target', 'contacts'],
        ['leads', 'existing', 'leads'], ['opportunities', 'existing', 'opportunities'], ['tasks', 'existing', 'tasks']]) {
        const src = read(`netlify/functions/${f}.mjs`);
        assert.ok(src.includes(`const [${v}] = await db.select().from(${table}).where(and(eq(${table}.id, data.id), eq(${table}.orgId, orgId)));`), `${f}: ${v} is the stored row`);
    }
});

test('THE GUARD finds the shape as it was', () => {
    const src = "await ownerIdForUpdate({ payload: data, entity: 'opportunity', orgId });";
    let stored = 'unseen';
    walk(parse(src, { sourceType: 'module', allowAwaitOutsideFunction: true }), (n) => {
        if (n.type === 'CallExpression' && n.callee.name === 'ownerIdForUpdate') stored = n.arguments[0].properties.find((p) => p.key?.name === 'stored') ? 'passed' : '(none)';
    });
    assert.equal(stored, '(none)');
});

test('WORDS: the ambiguous-owner 409 says what to do, and carries no member\'s email', () => {
    const s = read('netlify/functions/_lib.mjs');
    const fn = between(s, 'export async function resolveOwnerId(name, orgId, roster = null) {', '\n}\n');
    // Moved in §0.365: one copy of the words, src/utils/ownerDecide.js ambiguousWords — the resolver's and the owner rule's.
    assert.ok(fn.includes('const err = new Error(ambiguousWords(matches.length, name));'));
    assert.equal(ambiguousWords(2, '  Jeff Russell '), '2 members of this organization are named "Jeff Russell", so the app cannot tell which one is meant. An Admin can rename one of them in Settings → Users; then choose the right person on this record and save again.');
    assert.ok(fn.includes('err.candidates = matches.map((m) => ({ id: m.id }));'));
    assert.ok(!fn.includes('m.email'), 'no email in the words or the candidates');
});

test('DIALOG: the Closed Lost save answers the dialog — refused, it says why and rolls back only its deal; a new deal keeps one id', () => {
    const h = read('src/hooks/useOpportunities.js');
    // Moved in §0.261: the deal window's own id (given when it opened, Part 6), else one given here.
    assert.ok(h.includes("setLostReasonModal({ pendingFormData: (editingOpp && editingOpp.id) ? enrichedData : { ...enrichedData, id: enrichedData.id || ('id_' + crypto.randomUUID()) }, editingOpp });"), 'the id given once, when the dialog opens');
    const fn = between(h, 'const completeLostSave = async (', '\n    };\n');
    assert.ok(!fn.includes('setOppModalError('), 'never to the closed deal window');
    assert.ok(fn.includes('if (editingOppRef && editingOppRef.id) {'), 'a seeded deal with no id is new');
    assert.equal(count(fn, 'return { ok: false, error: `Not saved as Closed Lost — ${r.error}` };'), 2);
    // The edit branch: the stored deal taken before the optimistic write, put back before it answers.
    // Moved pins (state §0.245, docs/design/refusal-sweep 1e): the optimistic copy is kept as `shown`, and the rollback
    // puts back only it, by identity — a list read again since (an org away and back) keeps what it holds.
    const cap = fn.indexOf('const before = opportunities.find(o => o.id === editingOppRef.id);');
    const opt = fn.indexOf('setOpportunities(prev => prev.map(opp => opp.id === editingOppRef.id ? shown : opp));');
    const rb = fn.indexOf('setOpportunities(prev => prev.map(o => (o === shown && before ? before : o)));');
    const kept = fn.indexOf('const shown = shownRow(updatedOpp);');
    assert.ok(cap >= 0 && kept > cap && kept < opt, 'the copy shown is the one put back');
    const ret = fn.indexOf('return { ok: false, error: `Not saved as Closed Lost');
    assert.ok(cap >= 0 && opt > cap, 'the stored deal is taken before the optimistic write');
    assert.ok(rb > opt && rb < ret, 'rolled back before it answers');
    // The new-deal branch: a refused deal leaves the board before it answers (a retry re-adds it).
    const post = fn.slice(fn.indexOf("const newId = formData.id || ('id_' + crypto.randomUUID());"));
    const prb = post.indexOf('setOpportunities(prev => prev.filter(o => o.id !== newId));');
    assert.ok(prb > 0 && prb < post.indexOf('return { ok: false, error: `Not saved as Closed Lost — ${r.error}` };'), 'a refused new deal leaves the board');
    assert.ok(fn.includes("const newId = formData.id || ('id_' + crypto.randomUUID());"), 'a retry is the same deal');
    assert.equal(count(fn, 'if (!stillOrg(askedOrg)) return stopped();'), 2);
    assert.ok(fn.includes('setLostReasonModal(null);\n        return { ok: true };'), 'closed only once stored');
});

test('DIALOG: the reason dialog shows the refusal, keeps the choice, sends one save, and closes without saving', () => {
    const m = read('src/components/modals/LostReasonModal.jsx');
    assert.ok(m.includes('export default function LostReasonModal({ oppName, onSave, onSkip, onCancel, reasons = DEFAULT_LOST_REASONS }) {'));
    assert.ok(m.includes('const inFlight = useRef(false);'));
    assert.ok(m.includes('if (inFlight.current) return;\n        inFlight.current = true; setBusy(true); setRefusal(\'\');'), 'one save at a time');
    assert.ok(m.includes("try { r = await save(); } catch { r = { ok: false, error: 'The change was not saved. Try again.' }; }"), 'a thrown save never locks the dialog');
    assert.ok(m.includes('if (r && !r.ok) { inFlight.current = false; setRefusal(r.error); setBusy(false); }'));
    assert.ok(m.includes('const skip = () => send(() => onSkip());'), 'Skip, × and Escape go through the lock and the refusal');
    assert.ok(m.includes('const leave = () => { if (inFlight.current) return; if (refusal) onCancel(); else skip(); };'));
    // Held, too, while another window is drawn over it (state §0.252).
    assert.ok(m.includes("useEscapeLayer(true, leave, () => escapeBlocked('draggable') || !onTop());"));
    assert.ok(m.includes('<button type="button" onClick={leave} aria-label="Close"'));
    const banner = between(m, '{refusal && (', '{/* Footer actions');
    assert.ok(banner.includes('role="alert"') && banner.includes('{refusal}') && banner.includes('onClick={onCancel}') && banner.includes('Close without saving'));
    assert.ok(m.includes('onClick={() => send(() => onSave(category, notes.trim()))} disabled={!category || busy}'));
    assert.ok(m.includes('<button type="button" onClick={skip} disabled={busy}'));
    assert.ok(!m.includes('onClick={onSkip}'), 'every exit goes through send or leave');
    const layer = read('src/components/layout/ModalLayer.jsx');
    assert.ok(layer.includes('onCancel={() => setLostReasonModal(null)}'));
});

test('DEAL WINDOW: a refused save is drawn inside the window, over it — and the window closes clean into the reason dialog', () => {
    // It was a fixed overlay at z 9999 under a window at 10000 and up: a refused deal save
    // said nothing on a desktop — the other half of the 9 Oct report (§0.193's review).
    const m = read('src/components/modals/OpportunityModal.jsx');
    const box = m.indexOf('{errorMessage && (');
    const container = m.indexOf('{/* Modal container */}');
    const header = m.indexOf('{/* ── Header bar');
    assert.ok(container > 0 && box > container && header > box, 'a child of the window container, before its header — drawn by the window');
    // Fixed, so it covers and centres on the screen — the window can be wider than a phone, or dragged.
    assert.ok(m.includes("<div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.45)' }}"));
    assert.ok(!m.includes("position: 'fixed', inset: 0, zIndex: 9999"));
    assert.equal(count(m, '{/* Modal container */}'), 1);
    const h = read('src/hooks/useOpportunities.js');
    assert.ok(h.includes("            setOppModalError(null); setOppModalSaving(false);   // the deal window closes clean, as its onClose does\n            setShowModal(false);"));
    // Escape over the message dismisses it, not the window and its form; the handler sees the error. Since §0.252
    // the window takes its own Escape (it was App's, which closed it mid-save): the message first, then the close.
    const esc = between(m, "    const escapeHeld = escapeBlocked('draggable');", 'document.addEventListener');
    assert.ok(esc.includes('if (errorMessage) { onDismissError(); return; }'));
    assert.ok(esc.indexOf('if (errorMessage) { onDismissError(); return; }') < esc.indexOf('closeDeal();'), 'the message, before the window');
    assert.ok(m.includes('    }, [escapeHeld, errorMessage, onDismissError, onTop, closeDeal]);'), 'the listener reads the message of its render');
    const a = read('src/App.jsx');
    assert.ok(!a.includes('if (showModal && oppModalError)') && !a.includes('if (showModal) { setShowModal(false);'), 'App closes the deal window no more');
    // Nor does App's handler read the deal or user window's flags, or the deal's error, since §0.252: none in its deps.
    assert.ok(a.includes('    }, [showActivityModal, viewingActivity, lostReasonModal,\n'));
});

test('DEAL WINDOW: a new rep is put in once, by id — not in every deal window opened after (state §0.193; §0.366: by id)', () => {
    const m = read('src/components/modals/OpportunityModal.jsx');
    const fx = between(m, "// The member '+ New Rep' made, picked by id once", '}, [lastCreatedRepId]);');
    assert.ok(fx.includes('if (onLastCreatedRepUsed) onLastCreatedRepUsed();'));
    assert.ok(fx.includes('setOwnerPick(lastCreatedRepId);'), 'the id picked, never a name');
    assert.ok(m.includes('onAddRep, lastCreatedRepId, onLastCreatedRepUsed,'));
    assert.ok(read('src/hooks/useUserHandlers.js').includes('setLastCreatedRepId(savedUser.id);'));
    assert.ok(!m.includes('lastCreatedAccountName'), 'the created-account name the deal window took is gone with the branch that set it (D8)');
    assert.ok(read('src/components/layout/ModalLayer.jsx').includes('onLastCreatedRepUsed={() => setLastCreatedRepId(null)}'));
});

test('IMPORT: an overwrite that named owners reads the moved owner ids back', () => {
    const l = read('src/components/layout/ModalLayer.jsx');
    assert.ok(l.includes("if (ow.merged.length || (ow.appliedIds.length && overwritesWithIds.some(r => 'assignedRep' in r))) loadContacts();"));
    assert.ok(l.includes("if (ow.merged.length || (ow.appliedIds.length && overwritesWithIds.some(r => 'accountOwner' in r))) loadAccounts();"));
    assert.ok(l.includes("if (ow.appliedIds.length && overwritesBuilt.some(r => 'salesRep' in r)) loadOpportunities();"));
});

test('BULK AND MERGE: a writer that changes the owner name moves the owner id with it', () => {
    const lib = read('netlify/functions/_lib.mjs');
    const fn = between(lib, 'export async function rekeyBulkOwners(rows, entity, { table, orgId }) {', '\n}\n');
    assert.ok(fn.includes('.where(and(eq(table.orgId, orgId), inArray(table.id, rows.map((r) => r.id))));'), 'this org only');
    assert.ok(fn.includes('if (nameKey in row && !keepsOwner(prior, row, entity)) {'), 'the stored text keeps');
    assert.ok(fn.includes('ambiguous.add(supplied);\n                    ownerId = kept;\n                    held = true;'), 'an ambiguous name keeps the stored owner');
    assert.ok(fn.includes('? { ...row, [nameKey]: prior[nameKey], [idKey]: kept }'), '...and the stored NAME with it — never one without the other');
    assert.ok(fn.includes('if (ownerId === null) unmatched.add(supplied);'));
    assert.ok(fn.includes('out.push(held && prior') && fn.includes(': { ...row, [idKey]: ownerId });'), 'every row carries the column (bulkUpsert sets the union of keys)');
    for (const [f, entity, table, rows] of [['accounts', 'account', 'accounts', 'partialRows(asSent, sanitize, new Map(stored.map(r => [r.id, r])))'], ['contacts', 'contact', 'contacts', 'partialRows(linked.rows, sanitize, storedById)']]) {
        const s = read(`netlify/functions/${f}.mjs`);
        assert.ok(s.includes(`const keyed = await rekeyBulkOwners(${rows}, '${entity}', { table: ${table}, orgId });`), f);
        assert.ok(s.includes('rows: keyed.rows,'), `${f}: the keyed rows are written`);
        assert.ok(s.includes('ambiguousOwners: keyed.ambiguousOwners, unmatchedOwners: keyed.unmatchedOwners'), `${f}: and reported`);
    }
    // The deals bulk save since §0.365: each row's owner by the single save's rule (ownersDecided), the pair put back by
    // rowsWithOwners, the receipt's keys kept; a row the caller cannot read is not written (F3).
    const deals = read('netlify/functions/opportunities.mjs');
    assert.ok(deals.includes("const keyed = rowsWithOwners(partialRows(staged.rows, sanitize, priors), owners.decided, priors, 'opportunity');"), 'opportunities');
    assert.ok(deals.includes('rows: keyed.rows.filter(r => !hidden.has(r.id)),'), 'opportunities: the keyed rows the caller may read are written');
    assert.ok(deals.includes('ambiguousOwners: keyed.ambiguousOwners, unmatchedOwners: keyed.unmatchedOwners'), 'opportunities: and reported');
    const merge = read('netlify/functions/merge.mjs');
    const pick = between(merge, 'const mergedOwnerId = (key, resolved, surv, arch) => {', '\n};\n');
    assert.ok(pick.includes("if (!name.trim()) return { ownerId: null };"));
    assert.ok(pick.includes("if (name === String(surv[key] ?? '')) return { ownerId: surv.ownerId ?? null };"));
    assert.ok(pick.includes("if (name === String(arch[key] ?? '')) return { ownerId: arch.ownerId ?? null };"));
    assert.ok(pick.includes("return { error: 'The owner must be one of the two records being merged.' };"), 'neither record\'s: refused');
    assert.ok(merge.includes("const owner = 'accountOwner' in resolved ? mergedOwnerId('accountOwner', resolved, surv, arch) : null;"));
    assert.ok(merge.includes("const owner = 'assignedRep' in resolved ? mergedOwnerId('assignedRep', resolved, surv, arch) : null;"));
    assert.equal(count(merge, "if (owner?.error) return { statusCode: 400, headers, body: JSON.stringify({ error: owner.error }) };"), 2);
    assert.equal(count(merge, 'if (owner) survSet.ownerId = owner.ownerId;'), 2);
    // An undo (state §0.207, src/utils/mergeUndo.js survivorRestore): the owner id back with the owner name, from a
    // snapshot that holds one — an account's owner, a contact's rep.
    const mu = read('src/utils/mergeUndo.js');
    assert.ok(mu.includes("    const ownerKey = entityType === 'contact' ? 'assignedRep' : 'accountOwner';"), 'a contact undo: its rep');
    assert.ok(mu.includes("    if (ownerKey in set && 'ownerId' in snap) set.ownerId = snap.ownerId ?? null;"), 'an account undo and a contact undo');
});

test('DIALOG: the number and letter shortcuts wait while the dialog is open', () => {
    const a = read('src/App.jsx');
    // Since §0.230 every layer holds them — the dialog is the deal window's ('draggable' in the order),
    // read at key time (tests/tab-layers.test.mjs runs the rule).
    assert.ok(a.includes('            const anyModalOpen = anyLayerOpen();'));
    assert.ok(a.includes('}, [showActivityModal, viewingActivity, lostReasonModal,'), 'and the handler sees it change');
});

test('the suites: this file is graded by the harness; the endpoints\' integration test runs', () => {
    // The SUITES value itself, never the whole harness: a comment there naming this file met the old pin (§0.204 review P1).
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/owner-kept.test.mjs'), 'SUITES runs this file');
    assert.ok(JSON.parse(read('package.json')).scripts['test:int'].includes('tests/integration/owner-kept.itest.mjs'));
});
