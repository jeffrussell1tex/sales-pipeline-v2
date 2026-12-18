// tests/owner-pickers.test.mjs (state §0.366, B12c-f; CRITIQUE §6) — the owner pickers by id, DRIVEN: each save cut from
// its hook and run against answers, as the screens send it (ownerSaveOf) and adopt its refusal (adoptedOwnerOf).
//
// Q1 "Keep edits, name owner" (Jeff, 17 Dec): a pick sends { ownerId, fromOwnerId }; an owner changed since the window
// opened answers 409 `stale` with `current: { ownerId, name }`; the window keeps the pick and every edit and takes
// `current` as the owner it opened on — the next Save gives the record to the pick, naming that owner as its from (G1).
// The Closed Lost dialog's retry does the same with its pending deal. A seeded create sends its name blank beside the id
// (A3), never the seed's name named anew.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ownerSaveOf, adoptedOwnerOf, lostMovedWords } from '../src/utils/ownerPicks.js';
import { currentOwnerOf } from '../src/utils/storage.js';
import { sentBody, shownRow, leaveOut, LEFT_OUT } from '../src/utils/leaveOut.js';
import { dealBody } from '../src/utils/dealNotes.js';
import { readRefusal, failureWords, refusalWords, heardRefusal, landedBefore, maybeSaid, writeRefusal } from '../src/utils/refusalWords.js';
import { OWNER_WORDS } from '../src/utils/ownerDecide.js';

const ROOT = new URL('../', import.meta.url);
const code = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const between = (src, from, to) => { const a = src.indexOf(from); assert.ok(a >= 0, from); const b = src.indexOf(to, a); assert.ok(b > a, to); return src.slice(a, b); };
const turns = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };
const none = () => {};
const answerOf = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const STALE = (now) => answerOf(409, { error: OWNER_WORDS.moved('opportunity', now.name), code: 'stale', field: 'ownerId', current: now });
const BOB = { ownerId: 'usr_bob', name: 'Bob Rep' };

// ── the deal window ──────────────────────────────────────────────────────────────────────────────────────────────────

const HOOK = code('src/hooks/useOpportunities.js');
const saveOf = new Function('opportunities', 'setOpportunities', 'setOppModalError', 'setOppModalSaving', 'requestOrg', 'stillOrg', 'dbFetch', 'dealBody', 'sentBody', 'shownRow', 'leaveOut', 'LEFT_OUT',
    'readRefusal', 'failureWords', 'addAudit', 'fireMentionSms', 'deps', 'console', 'maybeSaid', 'landedBefore', 'writeRefusal', 'loadOpportunities', 'currentOwnerOf',
    between(HOOK, '    const handleSave = (formData, editingOpp, activePipeline, currentUser,', '\n    };\n\n    const completeLostSave') + '\n    };\nreturn handleSave;');
const lostSaveOf = new Function('opportunities', 'setOpportunities', 'requestOrg', 'stillOrg', 'dbWrite', 'dealBody', 'sentBody', 'shownRow', 'addAudit', 'maybeSaid', 'deps', 'lostMovedWords',
    between(HOOK, '    const completeLostSave = async (', '\n    };\n') + '\n    };\nreturn completeLostSave;');

const HELD = Object.freeze({ id: 'd1', opportunityName: 'Acme renewal', account: 'Acme', stage: 'Proposal', salesRep: 'Ann Rep', ownerId: 'usr_ann', createdDate: '2026-01-01', stageChangedDate: '2026-01-01' });

// The deal window's Save as OpportunityModal builds it: the owner keys from ownerSaveOf over the pick and the owner the
// window opened on, the rest of the form as typed.
const windowBody = (form, picked, opened) => {
    const own = ownerSaveOf({ picked, opened, create: false, entity: 'opportunity' });
    return leaveOut({ ...form, ...own.set }, own.leave);
};
const dealPress = async (form, answer) => {
    const did = { bodies: [], errors: [], lost: [], sms: [] };
    const handleSave = saveOf([HELD], none, (v) => did.errors.push(v), none, () => 'org_a', () => true,
        async (u, o) => { did.bodies.push(JSON.parse(o.body)); return answer; },
        dealBody, sentBody, shownRow, leaveOut, LEFT_OUT, readRefusal, failureWords, none, (m) => did.sms.push(m.type), {}, console, maybeSaid, landedBefore, writeRefusal, none, currentOwnerOf);
    const answered = await handleSave(form, { id: HELD.id }, { id: 'pl' }, 'Ada Admin', none, (m) => did.lost.push(m));
    await turns();
    return { ...did, answered };
};

test('DRIVEN G1: the deal window\'s pick refused stale keeps every edit, takes who has it now as the owner it opened on, and the next Save gives it to the pick from that owner', async () => {
    let opened = 'usr_ann';
    const form = { ...HELD, notes: 'typed', arr: 5000 };
    const first = await dealPress(windowBody(form, 'usr_link', opened), STALE(BOB));
    assert.deepEqual([first.bodies[0].ownerId, first.bodies[0].fromOwnerId, 'salesRep' in first.bodies[0]], ['usr_link', 'usr_ann', false], 'the pick and the owner the window opened on, never a name');
    assert.deepEqual(first.answered, { current: BOB }, 'the save answers who has the deal now');
    assert.equal(first.errors[first.errors.length - 1], 'This deal\'s Sales Rep was changed to Bob Rep after you opened it, so your choice was not saved. Check the Sales Rep and save again.');
    // The window (OpportunityModal: `if (x && x.current) openedOwner.current = adoptedOwnerOf(x.current)`) keeps the pick and the edits.
    opened = adoptedOwnerOf(first.answered.current);
    const second = await dealPress(windowBody(form, 'usr_link', opened), answerOf(200, { opportunity: { ...HELD, ownerId: 'usr_link', salesRep: 'Lin Linked' } }));
    assert.deepEqual([second.bodies[0].ownerId, second.bodies[0].fromOwnerId, second.bodies[0].notes, second.bodies[0].arr], ['usr_link', 'usr_bob', 'typed', 5000], 'REGRESSION (G1): the second Save named the old from and was refused again');
    assert.deepEqual(second.sms, ['dealAssigned'], 'reassigned, by id (G8)');
    // A refusal that is no stale names no one: nothing adopted.
    const other = await dealPress(windowBody(form, 'usr_link', 'usr_ann'), answerOf(403, { error: 'Forbidden', code: 'own' }));
    assert.equal(other.answered, undefined);
    // An owner left as opened sends neither key; nobody is texted.
    const kept = await dealPress(windowBody(form, 'usr_ann', 'usr_ann'), answerOf(200, { opportunity: HELD }));
    assert.deepEqual(['ownerId' in kept.bodies[0], 'fromOwnerId' in kept.bodies[0], 'salesRep' in kept.bodies[0], kept.sms], [false, false, false, []]);
});

test('DRIVEN: the Closed Lost dialog\'s pending deal carries the owner as the window left it — both keys left out when untouched, the pick and its from when picked', async () => {
    const lost = { ...HELD, stage: 'Closed Lost' };
    const untouched = await dealPress(windowBody(lost, 'usr_ann', 'usr_ann'), answerOf(200, {}));
    assert.equal(untouched.bodies.length, 0, 'the dialog opens first');
    const pending = untouched.lost[0].pendingFormData;
    assert.deepEqual([...pending[LEFT_OUT]].filter((k) => k === 'ownerId' || k === 'salesRep').sort(), ['ownerId', 'salesRep'], 'REGRESSION: an untouched owner sent by the dialog');
    assert.deepEqual(['ownerId' in sentBody(pending), 'salesRep' in sentBody(pending)], [false, false]);
    const picked = (await dealPress(windowBody(lost, 'usr_link', 'usr_ann'), answerOf(200, {}))).lost[0].pendingFormData;
    assert.deepEqual([sentBody(picked).ownerId, sentBody(picked).fromOwnerId, 'salesRep' in sentBody(picked)], ['usr_link', 'usr_ann', false]);
});

test('DRIVEN G1: the Closed Lost dialog refused stale takes who has the deal now as its pending from — its next press gives the deal to the pick', async () => {
    const lost = { ...HELD, stage: 'Closed Lost' };
    const pendingFormData = (await dealPress(windowBody(lost, 'usr_link', 'usr_ann'), answerOf(200, {}))).lost[0].pendingFormData;
    let modal = { pendingFormData, editingOpp: { id: 'd1' } };
    const setLostReasonModal = (f) => { modal = typeof f === 'function' ? f(modal) : f; };
    const press = async (answer) => {
        const sent = [];
        const lostSave = lostSaveOf([HELD], none, () => 'org_a', () => true, async (u, o) => { sent.push(JSON.parse(o.body)); return answer; }, dealBody, sentBody, shownRow, none, maybeSaid, {}, lostMovedWords);
        const said = await lostSave(modal.pendingFormData, { id: 'd1' }, 'Price', 'Budget', { id: 'pl' }, 'Ada Admin', setLostReasonModal);
        return { sent, said };
    };
    const first = await press({ ok: false, status: 409, code: 'stale', error: 'moved', current: BOB });
    assert.deepEqual([first.sent[0].ownerId, first.sent[0].fromOwnerId], ['usr_link', 'usr_ann']);
    // The dialog's own words (the review of §0.366): it has no Sales Rep to check and the window is closed — who has the
    // deal now, and what its next press does.
    assert.equal(first.said.error, 'Not saved as Closed Lost — this deal\'s Sales Rep was changed to Bob Rep after you opened it. Save again to save it as Closed Lost with the Sales Rep you chose in the deal window, or Cancel to leave the deal as it is.');
    assert.ok(!first.said.error.includes('Check the Sales Rep'), 'REGRESSION: the dialog pointed at a Sales Rep it does not have');
    assert.equal(modal.pendingFormData.fromOwnerId, 'usr_bob', 'REGRESSION (G1): the dialog\'s retry names the from it was refused on');
    const second = await press({ ok: true, status: 200, data: { opportunity: { ...HELD, stage: 'Closed Lost', ownerId: 'usr_link' } } });
    assert.deepEqual([second.sent[0].ownerId, second.sent[0].fromOwnerId], ['usr_link', 'usr_bob']);
    assert.equal(modal, null, 'landed: the dialog closes');
    // A refusal naming no one leaves the pending from as it was.
    modal = { pendingFormData, editingOpp: { id: 'd1' } };
    await press({ ok: false, status: 403, error: 'Forbidden' });
    assert.equal(modal.pendingFormData.fromOwnerId, 'usr_ann');
});

// ── the task and contact rails ───────────────────────────────────────────────────────────────────────────────────────

const hookSave = (file, start, setters) => new Function(...setters, 'requestOrg', 'stillOrg', 'dbFetch', 'sentBody', 'shownRow', 'readRefusal', 'refusalWords', 'failureWords', 'addAudit', 'console',
    'fireMentionSms', 'heardRefusal', 'landedBefore', 'maybeSaid', 'writeRefusal', 'loadContacts', 'loadTasks', 'currentOwnerOf',
    between(code(file), start, '\n    };\n') + '\n    };\nreturn ' + start.trim().split(' ')[1] + ';');
const railPress = async (kind, body, editing, answer) => {
    const did = { bodies: [], errors: [], sms: [], closed: [] };
    const quiet = { error: none, warn: none, log: none };
    const run = kind === 'task'
        ? hookSave('src/hooks/useTasks.js', '    const handleSaveTask = async (', ['setTasks', 'setTaskModalError', 'setTaskModalSaving'])
        : hookSave('src/hooks/useContacts.js', '    const handleSaveContact = async (', ['setContacts', 'setContactModalError', 'setContactModalSaving']);
    const h = run(none, (v) => did.errors.push(v), none, () => 'org_a', () => true, async (u, o) => { did.bodies.push([o.method, JSON.parse(o.body)]); return answer; },
        sentBody, shownRow, readRefusal, refusalWords, failureWords, none, quiet, (m) => did.sms.push(m.type), heardRefusal, landedBefore, maybeSaid, writeRefusal, none, none, currentOwnerOf);
    const ctx = kind === 'task' ? { editingTask: editing, setShowTaskModal: (v) => did.closed.push(v) } : { editingContact: editing, setShowContactModal: (v) => did.closed.push(v) };
    const answered = await h(body, ctx);
    return { ...did, answered };
};

test('DRIVEN (A3): a seeded task\'s create sends its Assigned To blank beside the member picked — the seed\'s name never named anew; a create naming no one sends neither', async () => {
    // The 1:1 seed (SalesManagerTab) and a deal's "+ Task" carry a name; the rail sends ownerSaveOf's create keys over it.
    const seed = { title: '1:1 with Karen', assignedTo: 'Ada Admin', ownerId: 'usr_adm' };
    const own = ownerSaveOf({ picked: 'usr_karen', opened: null, create: true, entity: 'task' });
    const r = await railPress('task', { ...seed, ...own.set }, null, answerOf(201, { task: { id: 't1', ownerId: 'usr_karen' } }));
    assert.deepEqual([r.bodies[0][0], r.bodies[0][1].assignedTo, r.bodies[0][1].ownerId], ['POST', '', 'usr_karen'], 'REGRESSION (A3): the seed\'s name sent beside another member\'s id');
    const nobody = ownerSaveOf({ picked: '', opened: null, create: true, entity: 'task' });
    const r2 = await railPress('task', { ...seed, ownerId: undefined, ...nobody.set }, null, answerOf(201, { task: { id: 't2' } }));
    assert.deepEqual([r2.bodies[0][1].assignedTo, 'ownerId' in r2.bodies[0][1]], ['', false], 'the caller\'s, the server\'s rule');
});

test('DRIVEN G1: a task\'s and a contact\'s pick refused stale answers who has it now; adopted, the next Save names it as its from', async () => {
    for (const [kind, entity, editing] of [['task', 'task', { id: 't1', ownerId: 'usr_ann' }], ['contact', 'contact', { id: 'c1', ownerId: 'usr_ann' }]]) {
        let opened = 'usr_ann';
        const body = () => { const own = ownerSaveOf({ picked: 'usr_link', opened, create: false, entity }); return leaveOut({ title: 'Call back', firstName: 'Lee', ...own.set }, own.leave); };
        const first = await railPress(kind, body(), editing, answerOf(409, { error: OWNER_WORDS.moved(entity, 'Bob Rep'), code: 'stale', field: 'ownerId', current: BOB }));
        assert.deepEqual([first.bodies[0][1].ownerId, first.bodies[0][1].fromOwnerId], ['usr_link', 'usr_ann'], kind);
        assert.deepEqual(first.answered, { current: BOB }, kind);
        assert.deepEqual(first.closed, [], `${kind}: the rail stays open`);
        assert.match(first.errors[first.errors.length - 1], /was changed to Bob Rep after you opened it/);
        opened = adoptedOwnerOf(first.answered.current);
        const landedRow = kind === 'task' ? { task: { id: 't1', ownerId: 'usr_link' } } : { contact: { id: 'c1', ownerId: 'usr_link' } };
        const second = await railPress(kind, body(), editing, answerOf(200, landedRow));
        assert.deepEqual([second.bodies[0][1].ownerId, second.bodies[0][1].fromOwnerId], ['usr_link', 'usr_bob'], `${kind}: REGRESSION (G1)`);
        assert.equal(second.answered, undefined);
        if (kind === 'task') assert.deepEqual(second.sms, ['taskAssigned'], 'reassigned, by id (G8)');
        // A 409 that is no stale (an id in use, a merge) names no one.
        const other = await railPress(kind, body(), editing, answerOf(409, { error: 'Already', code: 'already' }));
        assert.equal(other.answered, undefined, kind);
    }
});

test('DRIVEN (G8): a task\'s reassignment text goes by the id sent and the id landed — never a typed name, never when the owner was not sent', async () => {
    const editing = { id: 't1', ownerId: 'usr_ann', assignedTo: 'Ann Rep' };
    const untouched = await railPress('task', leaveOut({ title: 'x', assignedTo: 'Someone Else' }, ['ownerId']), editing, answerOf(200, { task: { id: 't1', ownerId: 'usr_ann' } }));
    assert.deepEqual(untouched.sms, [], 'the owner not sent: no text');
    const same = await railPress('task', { title: 'x', ownerId: 'usr_ann', fromOwnerId: 'usr_ann' }, editing, answerOf(200, { task: { id: 't1', ownerId: 'usr_ann' } }));
    assert.deepEqual(same.sms, [], 'landed on the same member: no text');
    const cleared = await railPress('task', { title: 'x', ownerId: null, fromOwnerId: 'usr_ann' }, editing, answerOf(200, { task: { id: 't1', ownerId: null } }));
    assert.deepEqual(cleared.sms, [], 'taken off: nobody to text');
});

// ── the riders ───────────────────────────────────────────────────────────────────────────────────────────────────────

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const require = createRequire(import.meta.url);
const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true }), useUser: () => ({ user: null }), useOrganization: () => ({}) };
let builtCache = null;
const built = () => {
    if (builtCache) return builtCache;
    const out = buildSync({ stdin: { contents: "export { default as UserModal } from './src/components/modals/UserModal.jsx'; export { AppProvider } from './src/AppContext.jsx';", resolveDir: fileURLToPath(ROOT), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : require(id)), m, m.exports);
    return (builtCache = m.exports);
};

test('RENDERED (rider): the member window marks Work Email only when the refusal names the email — never on a refusal of another field', () => {
    const { UserModal, AppProvider } = built();
    const draw = (errorField) => {
        const hadWindow = 'window' in globalThis;
        if (!hadWindow) globalThis.window = { innerWidth: 1280, innerHeight: 800 };
        try {
            return renderToStaticMarkup(createElement(AppProvider, { value: { settings: { users: [] }, escapeBlocked: () => false } },
                createElement(UserModal, { user: { id: 'usr_a', name: 'Ann Rep', email: 'ann@x.test' }, onClose: none, onSave: none, onDismissError: none, errorMessage: 'Not saved.', errorField })));
        } finally { if (!hadWindow) delete globalThis.window; }
    };
    const emailInput = (html) => html.slice(html.lastIndexOf('<input', html.indexOf('value="ann@x.test"')), html.indexOf('>', html.indexOf('value="ann@x.test"')) + 1);
    assert.match(emailInput(draw('email')), /border-color/, 'the email refused: marked');
    for (const f of ['name', null, undefined]) assert.doesNotMatch(emailInput(draw(f)), /border-color/, `REGRESSION: a refusal of ${f} marked the email red`);
});

test('WIRING (rider): the field a member save was refused on reaches the window — useUserHandlers keeps it, App and ModalLayer hand it on', () => {
    const h = code('src/hooks/useUserHandlers.js');
    assert.ok(h.includes('setUserModalErrorField(') && h.includes('userModalErrorField'), 'kept and returned');
    assert.ok(code('src/components/layout/ModalLayer.jsx').includes('errorField={userModalErrorField}'));
    assert.ok(code('src/App.jsx').includes('userModalErrorField'));
});

// ── The prove run's survivors (§0.366): each closed by a behaviour where one can be run, else the line read whole ──

test('§0.366 the deals import names a refused row by its row in the file: planDealImport keeps each kept row\'s file row (`_row`) — the conflict and the refused row too', async () => {
    const { planDealImport } = await import('../src/utils/importLinks.js');
    const p = planDealImport([{ opportunityName: 'A', account: 'Acme' }, { opportunityName: 'B', account: 'Nope' }, { opportunityName: 'C', account: 'Acme' }], [5, 7, 9],
        [{ id: 'acme', name: 'Acme' }], [{ id: 'd1', opportunityName: 'C', account: 'Acme', accountId: 'acme', stage: 'Lead' }]);
    assert.deepEqual(p.records.map((r) => [r.opportunityName, r._row]), [['A', 5], ['C', 9]], 'REGRESSION: a refused check named a row by its place in the send, not in the file');
    assert.deepEqual(p.refused.map((r) => r.rowNumber), [7]);
});

test('§0.366 WIRING ModalLayer: the deals import checks the whole file before its first write — a refusal throws its words with nothing sent, an org switch or a stopped check sends nothing', () => {
    const ml = code('src/components/layout/ModalLayer.jsx');
    const deals = ml.slice(ml.indexOf('onImportOpportunities={async'), ml.indexOf('onImportUsers={async'));
    const pre = 'const pre = await precheckDealImport({ checkBulk: bulk.checkBulk,';
    const stop = 'if (!stillOrg(askedOrg) || pre?.stopped) return stopped();';
    const refused = 'if (pre) throw new ImportError({ ...emptyReceipt(), failed: totalProgress, attempted: totalProgress, error: pre.words }, \'opportunity\');';
    const write = "const res = await bulk.postNew('/.netlify/functions/opportunities', oppsWithIds,";
    const put = "const ow = await bulk.putBulk('/.netlify/functions/opportunities', overwritesBuilt,";
    for (const s of [pre, stop, refused, write]) assert.ok(deals.includes(s), `REGRESSION: ${s}`);
    assert.ok(deals.includes(pre) && deals.includes(stop) && deals.includes(refused) && deals.indexOf(pre) < deals.indexOf(stop) && deals.indexOf(stop) < deals.indexOf(refused) && deals.indexOf(refused) < deals.indexOf(write), 'the check, its stop and its refusal, then the first write');
    assert.ok(deals.includes(put) && deals.indexOf(refused) < deals.indexOf(put), 'before the overwrites too');
});

test('§0.366 WIRING: the task rail\'s quick Complete bar only for a role that may edit; the contact rail\'s save flag put back on an org switch; a bulk Leads pick names the owner each row showed', () => {
    const tr = code('src/components/rails/TaskRail.jsx');
    assert.ok(tr.includes('{!isEditing && task && !task.completed && canEditCrm(userRole) && ('), 'REGRESSION: a Read Only member offered Complete and Snooze the server refuses');
    const uc = code('src/hooks/useContacts.js');
    assert.ok(uc.includes('resetContactsOnOrgSwitch: resetAllOf(resets),'), 'REGRESSION: the last org\'s save flag held the next org\'s contact rail');
    assert.ok(/const \[contactModalSaving,\s*setContactModalSaving\][^;]*useOrgBoundState\(/.test(uc), 'the flag is org-bound state, in the resets');
    const lt = code('src/Tabs/LeadsTab.jsx');
    const pick = lt.slice(lt.indexOf('    const handleRepPick = (rep) => {'), lt.indexOf('        setRepPick(null);\n    };'));
    assert.ok(pick.includes('if (lead) saveLead(id, { ownerId: rep.id, fromOwnerId: lead.ownerId ?? null });'), 'REGRESSION: a bulk pick handed on a lead assigned since, unseen');
    assert.ok(pick.includes('saveLead(repPick.leadId, { ownerId: rep.id, fromOwnerId: lead?.ownerId ?? null });'), 'one row\'s pick likewise');
});

// ── The review of §0.366: each finding held by a behaviour run, where one can be run ─────────────────────────────────

test('DRIVEN (the review of §0.366): a Leads pick or clear reads the owner each lead showed off the org\'s whole list — a lead ticked under All, the scope then Mine, is never sent from none, nor skipped', () => {
    const lt = code('src/Tabs/LeadsTab.jsx');
    const handlers = new Function('allLeads', 'leads', 'selected', 'repPick', 'saveLead', 'setSelected', 'setBulkNote', 'setRepPick',
        `${between(lt, '    const shownLead = (id) =>', '\n    const hot ')}\nreturn { handleRepPick, handleRepClear };`);
    const ALL = [{ id: 'l1', ownerId: 'usr_karen' }, { id: 'l2', ownerId: null }];
    const press = (repPick, act) => {
        const sent = [];
        // Mine: the scoped list holds none of them (Karen's lead and the pool lead were ticked under All).
        const h = handlers(ALL, [], { l1: true, l2: true, gone: true }, repPick, (id, patch) => sent.push([id, patch]), none, none, none);
        act(h);
        return sent;
    };
    assert.deepEqual(press({ mode: 'bulk' }, (h) => h.handleRepClear()),
        [['l1', { ownerId: null, fromOwnerId: 'usr_karen' }], ['l2', { ownerId: null, fromOwnerId: null }]],
        'REGRESSION: a bulk Unassign of Karen\'s lead sent from none — refused as assigned since, nobody changed it');
    assert.deepEqual(press({ mode: 'bulk' }, (h) => h.handleRepPick({ id: 'usr_bob' })),
        [['l1', { ownerId: 'usr_bob', fromOwnerId: 'usr_karen' }], ['l2', { ownerId: 'usr_bob', fromOwnerId: null }]],
        'REGRESSION: a bulk pick skipped the leads the scope no longer shows');
    assert.deepEqual(press({ leadId: 'l1' }, (h) => h.handleRepClear()), [['l1', { ownerId: null, fromOwnerId: 'usr_karen' }]], 'one row\'s clear');
    assert.deepEqual(press({ leadId: 'l1' }, (h) => h.handleRepPick({ id: 'usr_bob' })), [['l1', { ownerId: 'usr_bob', fromOwnerId: 'usr_karen' }]], 'one row\'s pick');
});

test('DRIVEN (the review of §0.366): notes refused in the task rail\'s prompt — the notice its close hands on carries them as edited since, and none once discarded or emptied', async () => {
    const { pressNoticeOf, notesEdited } = await import('../src/utils/pressNotice.js');
    const tr = code('src/components/rails/TaskRail.jsx');
    const cancelSrc = between(tr, "<button onClick={() => { setCompletionPrompt(false);", '}} disabled={completing}').slice('<button onClick={'.length) + '}';
    const editSrc = between(tr, '<textarea value={completionNotes} onChange={', '} readOnly={completing}').slice('<textarea value={completionNotes} onChange={'.length);
    const closeSrc = between(tr, '        return () => {\n            pressGen.current += 1;\n', '        };\n    }, [taskRailId, taskRailMode]);').slice('        return () => {\n'.length);
    const rail = () => {
        const s = { notices: [], leftNotes: { current: null }, notesIdRef: { current: 'id_1' }, pressGen: { current: 0 } };
        const fns = new Function('setCompletionPrompt', 'setCompletionNotes', 'notesIdRef', 'setCompletionError', 'leftNotes', 'notesEdited', 'pressGen', 'stillOrg', 'setPressNotices', 'pressNoticeOf',
            `return { cancel: ${cancelSrc}, edit: ${editSrc}, close: () => {\n${closeSrc}\n} };`)(
            none, none, s.notesIdRef, none, s.leftNotes, notesEdited, s.pressGen, (o) => o === 'org_a', (f) => { s.notices = f(s.notices); }, pressNoticeOf);
        s.refuse = () => { s.leftNotes.current = { title: 'Call Ann', words: 'The task is completed — its notes were not saved: x.', refused: { type: 'Call', notes: 'first notes', opportunityId: '', contactId: '', accountId: '' }, org: 'org_a' }; };
        return { s, ...fns };
    };
    const edited = rail();
    edited.s.refuse(); edited.edit({ target: { value: 'notes as edited ' } }); edited.close();
    assert.deepEqual(edited.s.notices.map((n) => [n.title, n.refused.notes]), [['Call Ann', 'notes as edited']], 'REGRESSION: the notice carried the notes as last sent, not as they stand');
    const discarded = rail();
    discarded.s.refuse(); discarded.cancel(); discarded.close();
    assert.deepEqual(discarded.s.notices, [], 'REGRESSION: notes the member discarded came back in a notice offering to log them');
    const emptied = rail();
    emptied.s.refuse(); emptied.edit({ target: { value: '   ' } }); emptied.close();
    assert.deepEqual(emptied.s.notices, [], 'emptied: nothing left to log');
    const none_ = rail();
    none_.edit({ target: { value: 'typed, never sent' } }); none_.close();
    assert.deepEqual(none_.s.notices, [], 'nothing refused: no notice');
    const kept = rail();
    kept.s.refuse(); kept.close();
    assert.deepEqual(kept.s.notices.map((n) => n.refused.notes), ['first notes'], 'refused and left: handed on as sent');
});

test('DRIVEN (the review of §0.366): the deals import checks the whole file first — a refusal sends nothing and names the file\'s rows; an org switch sends nothing; a check that passes sends the new rows, then the overwrites', async () => {
    const { precheckDealImport } = await import('../src/utils/bulkClient.js');
    const receipts = await import('../src/utils/importReceipt.js');
    const { buildOpportunityRow, heldAsStamped } = await import('../src/utils/importRows.js');
    const ml = code('src/components/layout/ModalLayer.jsx');
    const src = between(ml, 'onImportOpportunities={async (newOpps, overwrites = []) => {', '\n                    onImportUsers={').replace(/\}\}\s*$/, '}').slice('onImportOpportunities={'.length);
    const names = ['todayLocal', 'requestOrg', 'stillOrg', 'buildOpportunityRow', 'currentUser', 'currentUserId', 'precheckDealImport', 'bulk', 'stopped', 'ImportError',
        'emptyReceipt', 'onProgress', 'setOpportunities', 'heldAsStamped', 'receiptFromInsert', 'receiptFromUpdate', 'isClean', 'mergeReceipts', 'loadOpportunities', 'applyOverwrites', 'settle'];
    const importOf = (bulk, org) => new Function(...names, `return ${src};`)(
        () => '2026-12-17', () => 'org_a', (o) => o === org.now, buildOpportunityRow, 'Ada Admin', 'usr_adm', precheckDealImport, bulk, () => ({ stopped: true }), receipts.ImportError,
        receipts.emptyReceipt, none, none, heldAsStamped, receipts.receiptFromInsert, receipts.receiptFromUpdate, receipts.isClean, receipts.mergeReceipts, none, none,
        (r) => { if (!receipts.isClean(r)) throw new receipts.ImportError(r, 'opportunity'); return r; });
    const NEW = [{ opportunityName: 'New A', stage: 'Discovery', _row: 5 }, { opportunityName: 'New B', stage: 'Discovery', _row: 7 }];
    const OVER = [{ opportunityName: 'Held C', stage: 'Proposal', _existingId: 'd9', _row: 9 }];
    const fake = (check) => {
        const did = { checks: [], posts: 0, puts: 0 };
        return { did, bulk: {
            checkBulk: async (url, rows, { method }) => { did.checks.push([method, rows.map((r) => r.id)]); return check(method, rows); },
            postNew: async (url, rows) => { did.posts++; return { landed: rows, failed: [], inserted: rows.length, attempted: rows.length }; },
            putBulk: async (url, rows) => { did.puts++; return { updated: rows.length, notFound: [], forbidden: [], appliedIds: rows.map((r) => r.id), attempted: rows.length }; },
        } };
    };
    // A refusal of the overwrites, naming the deal of the file's row 9: nothing sent, the rows named.
    const refused = fake((method, rows) => (method === 'PUT' ? { ok: false, error: 'These rows name a deactivated member.', ids: [rows[0].id] } : { ok: true }));
    await assert.rejects(importOf(refused.bulk, { now: 'org_a' })(structuredClone(NEW), structuredClone(OVER)), (e) => {
        assert.ok(e instanceof receipts.ImportError, String(e));
        assert.equal(e.receipt.error, 'Nothing was imported. These rows name a deactivated member. Row 9 of the file.');
        return true;
    });
    assert.deepEqual([refused.did.checks.map((c) => c[0]), refused.did.posts, refused.did.puts], [['POST', 'PUT'], 0, 0], 'REGRESSION: a refused check imported anyway');
    assert.deepEqual(refused.did.checks[1][1], ['d9'], 'the overwrite checked by its deal');
    // Stopped by an org switch: nothing sent.
    const org = { now: 'org_a' };
    const switched = fake((method) => { org.now = 'org_b'; return { ok: false, stopped: true }; });
    assert.deepEqual(await importOf(switched.bulk, org)(structuredClone(NEW), structuredClone(OVER)), { stopped: true });
    assert.deepEqual([switched.did.posts, switched.did.puts], [0, 0], 'REGRESSION: a check stopped by an org switch imported anyway');
    // Passed: the very rows checked are sent — the new ones first.
    const passed = fake(() => ({ ok: true }));
    await importOf(passed.bulk, { now: 'org_a' })(structuredClone(NEW), structuredClone(OVER));
    assert.deepEqual([passed.did.checks.length, passed.did.posts, passed.did.puts], [2, 1, 1]);
});

test('DRIVEN (the review of §0.366): Auto-assign\'s tally is one notice in words, and it reaches the panel — TriageView hands the tab\'s sayTally to DistributePanel', async () => {
    const { pressNoticeOf } = await import('../src/utils/pressNotice.js');
    const { autoAssignTallyWords } = await import('../src/utils/ownerPicks.js');
    const lt = code('src/Tabs/LeadsTab.jsx');
    const sayOf = new Function('useCallback', 'setPressNotices', 'pressNoticeOf', 'autoAssignTallyWords',
        `${between(lt, '    const sayTally = useCallback(', '\n    }, [setPressNotices]);')}\n    }, [setPressNotices]);\nreturn sayTally;`);
    const said = (done, moved) => { let list = []; sayOf((f) => f, (f) => { list = f(list); }, pressNoticeOf, autoAssignTallyWords)(done, moved); return list.map((n) => [n.title, n.words]); };
    assert.deepEqual(said(2, 1), [['Auto-assign', '2 leads assigned. 1 had been assigned by someone else after this list loaded — left as it is.']]);
    assert.deepEqual(said(1, 3), [['Auto-assign', '1 lead assigned. 3 had been assigned by someone else after this list loaded — left as they are.']]);
    // The wiring, read as the code's own JSX: the tab's sayTally to TriageView, TriageView's onTally to the panel.
    const { parse } = await import('@babel/parser');
    const ast = parse(readFileSync(new URL('src/Tabs/LeadsTab.jsx', ROOT), 'utf8'), { sourceType: 'module', plugins: ['jsx'] });
    const handed = {};
    const walk = (n) => {
        if (!n || typeof n.type !== 'string') return;
        if (n.type === 'JSXOpeningElement' && n.name?.name) {
            const a = n.attributes.find((x) => x.type === 'JSXAttribute' && x.name?.name === 'onTally');
            (handed[n.name.name] ??= []).push(a?.value?.expression?.name ?? null);
        }
        for (const k of Object.keys(n)) { const v = n[k]; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v); }
    };
    walk(ast.program);
    assert.deepEqual(handed.DistributePanel, ['onTally'], 'REGRESSION: the panel drew no tally — its onTally dropped');
    assert.ok(handed.TriageView?.length >= 1 && handed.TriageView.every((x) => x === 'sayTally'), `REGRESSION: TriageView handed no tally — ${JSON.stringify(handed.TriageView)}`);
});
