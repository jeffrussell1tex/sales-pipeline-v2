// tests/leave-out.test.mjs
//
// An edit's Save leaves out each link field nobody touched (state §0.198, the pre-ship round;
// Jeff, 12 Oct: "One rule for every link"). The pre-ship audit found an untouched field still
// sent — and what it sent overwrote what was stored: the linked account's own name brought a
// merged-away name back over a contact's Company; a task opened on a contact the caller's list
// does not hold stored a chip with no name; a screen loaded before a merge, a rename or another
// session's pick put its old copy of the link back. Every endpoint lays a PUT over the stored row,
// so a key left out keeps what is stored, and answers the row as stored.
//
// Here: src/utils/leaveOut.js, run; and THE GUARD — each of the four hooks sends an edit through
// sentBody and lists the server's row (or shownRow), and each of the four save screens leaves out
// its untouched links on an edit only, never on a new record (whose prefill is what it saves).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LEFT_OUT, leaveOut, sentBody, shownRow, sameList } from '../src/utils/leaveOut.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const code = (src) => src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const count = (s, sub) => s.split(sub).length - 1;

// ── leaveOut.js — run ───────────────────────────────────────────────────────

test('leaveOut names the keys a PUT leaves out; sentBody sends the rest; shownRow keeps all of it for the screen', () => {
    const data = { id: 'c1', phone: '555', company: 'Shell', accountId: 'k' };
    const marked = leaveOut(data, ['company', 'accountId']);
    assert.deepEqual(marked[LEFT_OUT], ['company', 'accountId']);
    assert.deepEqual(sentBody(marked), { id: 'c1', phone: '555' }, 'the untouched link is not sent: the stored one stands');
    assert.deepEqual(shownRow(marked), data, 'the hook and the screen still see the whole of it');
    assert.equal(data[LEFT_OUT], undefined, 'the data given is not changed');
    assert.equal(leaveOut(data, []), data, 'nothing to leave out: the data as it is');
    assert.equal(leaveOut(data, null), data);
    assert.deepEqual(sentBody(data), data, 'data that names nothing is sent whole');
    assert.deepEqual(leaveOut(data, ['company', 'company', '', 7, LEFT_OUT])[LEFT_OUT], ['company'], 'each key once; never the list itself, never a non-key');
    assert.equal(sentBody(null), null);
    assert.equal(shownRow(undefined), undefined);
});

test('the names ride on the data — a spread keeps them, so the Closed Lost dialog\'s later save leaves out the same keys', () => {
    const marked = leaveOut({ id: 'd1', stage: 'Closed Lost', account: 'Shell', accountId: 'k', site: 'Plant B' }, ['account', 'accountId', 'site']);
    const enriched = { ...marked, lostReason: 'Price', lostDate: '2026-10-12' };
    assert.deepEqual(sentBody({ ...enriched, id: 'd1' }), { id: 'd1', stage: 'Closed Lost', lostReason: 'Price', lostDate: '2026-10-12' });
});

test('sameList: the same values in the same order', () => {
    assert.equal(sameList(['a', 'b'], ['a', 'b']), true);
    assert.equal(sameList(['a', 'b'], ['b', 'a']), false, 'the order is the Primary');
    assert.equal(sameList(['a'], ['a', 'b']), false);
    assert.equal(sameList([], null), true, 'none is none');
    assert.equal(sameList(undefined, []), true);
});

// ── THE GUARD: the hooks ────────────────────────────────────────────────────

const HOOKS = [
    // An unreadable landed edit: the row as listed, what was sent over it (§0.381; tests/contact-rail.test.mjs CR1e).
    ['src/hooks/useContacts.js', 'contacts', 'payload', 'setContacts(prev => prev.map(c => c.id === editingContact.id ? (data.contact || { ...c, ...sentBody(payload) }) : c));'],
    ['src/hooks/useTasks.js', 'tasks', 'payload', 'setTasks(prev => prev.map(t => t.id === editingTask.id ? (data.task || { ...t, ...sentBody(payload) }) : t));'],   // unread: the row as listed (§0.397)
    ['src/hooks/useActivities.js', 'activities', 'payload', 'setActivities(prev => prev.map(a => a.id === editingActivity.id ? (data.activity || { ...a, ...sentBody(payload) }) : a));'],
    ['src/hooks/useOpportunities.js', 'opportunities', 'updatedOpp', 'setOpportunities(prev => prev.map(opp => opp.id === editingOpp.id ? (data.opportunity || shownRow(updatedOpp)) : opp));'],
];

test('THE GUARD: each hook sends an edit through sentBody — never the data whole — and lists the row the server answers', () => {
    for (const [file, fn, name, list] of HOOKS) {
        const src = code(read(file));
        assert.ok(src.includes("import { sentBody, shownRow } from '../utils/leaveOut.js';") || src.includes("import { sentBody } from '../utils/leaveOut.js';"), file);
        // A deal's edit also leaves out its notes and stage history (dealBody, state §0.236).
        const sent = fn === 'opportunities' ? `dealBody(sentBody(${name}))` : `sentBody(${name})`;
        assert.ok(src.includes(`dbFetch('/.netlify/functions/${fn}', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(${sent}) })`), `${file}: the edit's PUT`);
        assert.equal(count(src, `body: JSON.stringify(${name}) })`), 0, `${file}: REGRESSION — a PUT of the data whole sends the untouched links`);
        assert.ok(src.includes(list), `${file}: the list takes the server's row, else the data without the names`);
    }
    const opps = code(read('src/hooks/useOpportunities.js'));
    // Moved pin (state §0.245, refusal-sweep 1e): the copy shown is kept as `shown` (shownRow(updatedOpp)) for the rollback.
    assert.ok(opps.includes("const shown = shownRow(updatedOpp);   // the copy this save shows"));
    assert.ok(opps.includes("setOpportunities(prev => prev.map(opp => opp.id === editingOppRef.id ? shown : opp));\n            const r = await dbWrite('/.netlify/functions/opportunities', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dealBody(sentBody(updatedOpp))) });"),
        'the Closed Lost dialog sends the deal as the window left it — without its notes or stage history (§0.236)');
});

test('THE GUARD: each of the four save screens builds its Save through leaveOut, once; the key is leaveOut.js\'s alone', () => {
    const files = ['src/components/rails/ContactRail.jsx', 'src/components/rails/ActivityRail.jsx', 'src/components/rails/TaskRail.jsx', 'src/components/modals/OpportunityModal.jsx'];
    for (const f of files) assert.equal(count(code(read(f)), 'leaveOut({'), 1, `${f}: one Save, through leaveOut`);
    for (const f of [...files, ...HOOKS.map(([h]) => h)]) assert.equal(count(read(f), '__leftOut'), 0, `${f}: the key is leaveOut.js's alone`);
});

// ── THE GUARD: the screens — an edit only ───────────────────────────────────

test('the contact rail: an untouched Company is left out of an edit, never of a new contact', () => {
    const r = code(read('src/components/rails/ContactRail.jsx'));
    assert.ok(r.includes("import { leaveOut } from '../../utils/leaveOut.js';"));
    // Moved in §0.366: an edit leaves out the owner too, unless a member was picked (ownerSaveOf's `leave`).
    // Moved in §0.381: every untouched field is left out of an edit (tests/contact-rail.test.mjs), the Company sent again after an
    // answer that proved nothing.
    assert.ok(r.includes("        const left = isNew ? [] : [\n            ...(link.untouched && !wentOut.current.has('accountId') ? ['company', 'accountId'] : []),\n            ...own.leave,\n"));
    assert.ok(r.includes("        }, left);\n"));
    assert.ok(r.includes('await handleSaveContact(saveData, {'), 'the data as marked is what the hook sends');
});

test('Log Activity: an edit leaves out each untouched link — Company, Opportunity, the contacts as they opened', () => {
    const r = code(read('src/components/rails/ActivityRail.jsx'));
    assert.ok(r.includes("import { leaveOut, sameList } from '../../utils/leaveOut.js';"));
    assert.ok(r.includes('    const contactsSeedRef = useRef([]);'));
    assert.ok(r.includes('        setSelectedContactIds(seedContactIds);\n        contactsSeedRef.current = seedContactIds;\n'), 'taken with the seed, once, when the rail opens');
    assert.ok(r.includes(
        "        const left = editingActivity ? [\n" +
        "            ...(links.untouched.company && !again('accountId') ? ['accountId', 'company'] : []),\n" +
        "            ...(links.untouched.deal && !again('opportunityId') ? ['opportunityId'] : []),\n" +
        "            ...(sameList(contactIds, contactsSeedRef.current) && !again('contactIds') ? ['contactIds', 'contactId'] : []),\n" +
        "            'author', 'ownerId',\n" +
        "            ...untouchedActivityFields(openedForm.current, formData).filter((k) => !again(k)),\n" +
        "        ] : [];\n"));   // repointed §0.369, §0.397 (every field as it opened; RUN in tests/log-rails.test.mjs)
    assert.ok(r.includes('        }, left);\n') && r.includes('await handleSaveActivity(saveData, {'));
});

test('the task rail: an edit leaves out each untouched link — Account, Opportunity, the chips', () => {
    const r = code(read('src/components/rails/TaskRail.jsx'));
    assert.ok(r.includes("import { leaveOut } from '../../utils/leaveOut.js';"));
    assert.ok(r.includes(
        "        const left = isNew ? [] : [\n" +
        "            ...own.leave,\n" +   // the owner, unless a member was picked (§0.366)
        "            ...(links.untouched.account && !again('accountId') ? ['accountId'] : []),\n" +
        "            ...(links.untouched.deal && !again('opportunityId') ? ['opportunityId'] : []),\n" +
        "            ...(links.untouched.contacts && !again('contacts') ? ['contacts', 'contactId'] : []),\n" +
        "            ...untouchedTaskFields(openedForm.current, body).filter((k) => !again(k)),\n" +
        "        ];\n"));   // every field as it opened (§0.397; RUN in tests/log-rails.test.mjs)
    assert.ok(r.includes('        }, left);\n') && r.includes('await handleSaveTask(saveData, {'));
});

test('the deal window: an edit leaves out an untouched Account (and its Site Name when that is as it opened) and untouched Contacts', () => {
    const m = code(read('src/components/modals/OpportunityModal.jsx'));
    assert.ok(m.includes("import { leaveOut, sameList } from '../../utils/leaveOut.js';"));
    assert.ok(m.includes("    const linksSeed = useRef({ site: opportunity?.site ?? '', contactIds: [...(opportunity?.contactIds || [])], contacts: opportunity?.contacts ?? '' }).current;"), 'taken once, with the account seed');
    assert.equal(count(m, 'linksSeed = useRef('), 1);
    assert.ok(m.includes(
        "        const accountKept = !!opportunity?.id && resolvedAccount.how === 'untouched';\n" +
        "        const left = !opportunity?.id ? [] : [\n" +
        "            ...untouchedFields(openedForm, formData),\n" +
        "            ...(accountKept ? ['account', 'accountId'] : []),\n" +
        "            ...(accountKept && (formData.site ?? '') === linksSeed.site ? ['site'] : []),\n" +
        "            ...(sameList(selectedContactIds, linksSeed.contactIds) && (formData.contacts ?? '') === linksSeed.contacts ? ['contactIds', 'contacts'] : []),\n" +
        "            ...((formData.forecastedCloseDate ?? '') === closeSeed ? ['forecastedCloseDate', 'closeQuarter'] : []),\n" +
        "        ].filter((k) => !wentOut.current.has(k));\n" +   // §0.372: one a save of unknown end sent goes again
        "        if (opportunity?.id) left.push(\n" +
        "            ...(pipelinePicked.current ? [] : ['pipelineId']),\n" +   // §0.297
        "            ...(stageTouched.current ? [] : ['stage']),\n" +   // §0.300
        "            ...(probTouched.current || stageWentOut.current ? [] : ['probability']),\n" +
        "            ...(categoryTouched.current ? [] : ['forecastCategory']),\n" +   // §0.301
        "        );\n"), "a new deal (a lead's convert has no id) leaves nothing out; a Site Name typed is sent though its Account is not — the endpoint's lift keeps a Site Name only when the account id is sent; an untouched close date (and its quarter) left out (state §0.239, Jeff's Q2)");
    // The close date the window opened with, taken once from the form as it opened — an undated deal opens on today.
    assert.ok(m.includes("    const closeSeed = useRef(formData.forecastedCloseDate ?? '').current;"));
    assert.equal(count(m, 'closeSeed = useRef('), 1);
    // Moved in §0.366: the save's answer kept — a stale refusal names who has the deal now.
    assert.ok(m.includes('        const answered = onSave(leaveOut({ ...formData, account: resolvedAccount.name, accountId: resolvedAccount.id,'));
});

test('THE GUARD (the fix review): the activities PUT keeps both contact columns as stored when the body names neither — sanitize rebuilds contactId from the list', () => {
    const s = code(read('netlify/functions/activities.mjs'));
    // Moved in §0.396: only the columns the body names are written, the two as one (tests/log-writes.test.mjs LW4 runs it).
    const pair = "            if (written.has('contactIds') || written.has('contactId')) written.add('contactIds').add('contactId');\n";
    const at = s.indexOf(pair);
    assert.ok(at > 0 && at < s.indexOf("filter(([k]) => k !== 'id' && k !== 'author' && written.has(k))"), 'before the row is built');
});

test('THE GUARD (the re-check): the activities POST reads an empty contact list beside a contactId as that one contact; the deals list is read again after a CSV that named an account', () => {
    const s = code(read('netlify/functions/activities.mjs'));
    const post = s.slice(s.indexOf("if (event.httpMethod === 'POST') {"), s.indexOf("if (event.httpMethod === 'PUT') {"));
    assert.ok(post.indexOf("if (Array.isArray(data.contactIds) && !data.contactIds.length && data.contactId) data.contactIds = [data.contactId];") >= 0
        && post.indexOf("if (Array.isArray(data.contactIds) && !data.contactIds.length && data.contactId) data.contactIds = [data.contactId];") < post.indexOf('sanitize({ ...data, ...linked.set })'), 'before the row is built — a delete\'s Undo of an older activity kept its contact');
    const m = code(read('src/components/layout/ModalLayer.jsx'));
    assert.ok(m.includes("if (ow.appliedIds.length && !overwritesBuilt.some(r => 'salesRep' in r) && overwritesBuilt.some(r => 'account' in r)) loadOpportunities();"), 'the list shows the spelling the server kept');
});
