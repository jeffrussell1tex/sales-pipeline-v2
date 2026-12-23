// tests/lead-convert.test.mjs
//
// A lead's Convert (state §0.253; OPEN_ITEMS §4.2 "A lead's Convert opens the deal window blank", filed by §0.252's map;
// Jeff, 16 Nov: "do 2", then "When the deal saves"). The convert set the lead's values as the deal the window edited,
// 50 ms after the window opened — and the form, taken as it mounts, never had them: the window opened blank. And it
// marked the lead Converted on the press, before any deal existed: a Cancel left a Converted lead with no deal.
//   RUN     the deal window's create and the Closed Lost dialog's create: the lead marked once the deal lands, never on a
//           refusal; its id beside the deal, never in the one shown — the server marks it with the deal and hands it back
//           (§0.373); App's markLeadConverted: that lead taken, else asked for, as the server stored it, a refusal said
//   WIRING  the convert seeds the window (newDealSeed), the window opens on it and clears it as it opens, and the
//           convert marks nothing itself
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dealBody } from '../src/utils/dealNotes.js';
import { sentBody, shownRow, leaveOut, LEFT_OUT } from '../src/utils/leaveOut.js';
import { readRefusal, failureWords, maybeSaid, landedBefore, writeRefusal } from '../src/utils/refusalWords.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const code = (src) => src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, a); const j = s.indexOf(b, i + a.length); assert.ok(j > i, b); return s.slice(i, j); };
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setImmediate(r)); };   // turns of the loop, never a timer (§0.251)
const quiet = { error: () => {}, warn: () => {}, log: () => {} };
const stateOf = (initial) => { const s = { value: initial }; s.set = (u) => { s.value = typeof u === 'function' ? u(s.value) : u; }; return s; };
const answerOf = (status, body) => ({ ok: status < 400, status, json: async () => body });

const HOOK = code(read('src/hooks/useOpportunities.js'));
const SEEDED = Object.freeze({ opportunityName: 'Ada Lane — Lane Co', account: 'Lane Co', salesRep: 'Karen Rep', arr: 1200, stage: 'Qualification', fromLeadId: 'lead_1' });

// ── RUN: the deal window's create ───────────────────────────────────────────

const handleSaveOf = () => new Function('opportunities', 'setOpportunities', 'setOppModalError', 'setOppModalSaving', 'requestOrg', 'stillOrg', 'dbFetch',
    'dealBody', 'sentBody', 'shownRow', 'readRefusal', 'failureWords', 'addAudit', 'fireMentionSms', 'deps', 'console',
    'maybeSaid', 'landedBefore', 'writeRefusal', 'loadOpportunities',   // §0.261
    `${between(HOOK, '    const handleSave = (formData, editingOpp, activePipeline, currentUser,', '\n    };\n\n    const completeLostSave')}\n    };\nreturn handleSave;`);

const create = async ({ answer, switchOrg = false, formData = SEEDED }) => {
    const opps = stateOf([]);
    const did = { order: [], bodies: [], converted: [], won: [] };
    let org = 'org_a';
    const handleSave = handleSaveOf()([], opps.set, () => {}, () => {}, () => 'org_a', (o) => o === org,
        async (url, opts) => { did.bodies.push(JSON.parse(opts.body)); if (switchOrg) org = 'org_b'; return answer; },
        dealBody, sentBody, shownRow, readRefusal, failureWords, () => {}, () => {},
        { onLeadConverted: (id, marked) => { did.order.push('converted'); did.converted.push(id); did.marked = marked; }, onDealWon: (d) => did.won.push(d) }, quiet, maybeSaid, landedBefore, writeRefusal, () => did.order.push('reread'));
    handleSave({ ...formData }, null, { id: 'pl_1' }, 'Karen Rep', (v) => { if (v === false) did.order.push('closed'); }, () => {});
    await settle();
    return { ...did, opps: opps.value };
};

test('RUN: the deal window\'s create sends its lead\'s id beside the deal, and hands on the lead the server marked — after the window closes', async () => {
    const r = await create({ answer: answerOf(201, { opportunity: { id: 'x' }, lead: { id: 'lead_1', status: 'Converted' } }) });
    assert.deepEqual(r.marked, { id: 'lead_1', status: 'Converted' }, 'the lead as the server marked it (§0.373)');
    assert.deepEqual(r.converted, ['lead_1'], 'REGRESSION (§0.253): the lead marked before, or without, its deal');
    assert.deepEqual(r.order, ['closed', 'converted'], 'the deal landed and the window closed first');
    assert.equal(r.bodies.length, 1);
    assert.equal(r.bodies[0].fromLeadId, 'lead_1', 'REGRESSION (§0.373): a convert whose answer was lost left its lead unmarked');
    assert.ok(r.opps.length === 1 && r.opps.every((o) => !('fromLeadId' in o)), 'never in the deal shown');
    assert.equal(r.bodies[0].opportunityName, 'Ada Lane — Lane Co');
});

test('§0.261 RUN: a second press answered that the deal is already stored landed with the first — the list read again, the lead marked; one whose answer proves nothing marks nothing', async () => {
    const again = await create({ answer: answerOf(409, { error: 'That deal id is already in use.', code: 'idInUse' }) });
    assert.deepEqual(again.converted, ['lead_1'], 'REGRESSION: a deal an earlier press made left its lead unmarked');
    assert.deepEqual(again.order, ['reread', 'closed', 'converted']);
    assert.ok(again.bodies[0].id, 'the window\'s id sent');
    assert.deepEqual((await create({ answer: answerOf(502, null) })).converted, [], 'not known: nothing marked');
    const lostAgain = await lost({ ok: false, status: 409, error: 'That deal id is already in use.', landed: true });
    assert.deepEqual(lostAgain.converted, ['reread', 'lead_1']);
    assert.deepEqual(lostAgain.out, { ok: true });
    const lostMaybe = await lost({ ok: false, status: 0, error: 'The server could not be reached.', unknown: true });
    assert.deepEqual([lostMaybe.converted, lostMaybe.out.unknown], [[], true]);
    assert.equal(lostMaybe.out.error, 'It may have been saved as Closed Lost — reload the page to see whether it was: The server could not be reached.');
});

test('RUN: a refused create, or one answered after an org switch, marks nothing; a create from no lead marks nothing', async () => {
    assert.deepEqual((await create({ answer: answerOf(409, { error: 'That deal id is already in use.' }) })).converted, []);
    assert.deepEqual((await create({ answer: answerOf(201, { opportunity: { id: 'x' } }), switchOrg: true })).converted, [], 'the org on screen changed');
    const { fromLeadId: _l, ...plain } = SEEDED;
    assert.deepEqual((await create({ answer: answerOf(201, { opportunity: { id: 'x' } }), formData: plain })).converted, []);
});

// §0.386 (Jeff, 21 Dec: "Ask and offer SPIFF"): a new deal saved as Closed Won — + New Deal, or a lead's convert — is offered the
// SPIFF claim once it lands, as an edit's is: none was.
test('§0.386 RUN: a new deal saved won is offered the SPIFF claim on the deal as stored; one not won, refused, or answered after an org switch is not', async () => {
    const stored = { id: 'x', stage: 'Closed Won', wonReason: 'Best fit' };
    const won = await create({ answer: answerOf(201, { opportunity: stored }), formData: { ...SEEDED, stage: 'Closed Won', wonReason: 'Best fit' } });
    assert.deepEqual(won.won, [stored], 'REGRESSION: a deal made won was never offered a claim');
    assert.equal(won.bodies[0].wonReason, 'Best fit', 'the reason the dialog was answered with, in the create');
    const kept = await create({ answer: answerOf(201, {}), formData: { ...SEEDED, stage: 'Closed Won' } });
    assert.deepEqual(kept.won.map((d) => [d.stage, !!d.id]), [['Closed Won', true]], 'an answer with no row: the deal as sent, by its id');
    const again = await create({ answer: answerOf(409, { error: 'That deal id is already in use.', code: 'idInUse', opportunity: stored }), formData: { ...SEEDED, stage: 'Closed Won' } });
    assert.deepEqual(again.won, [stored], 'an earlier press made it: the deal as stored');
    assert.deepEqual((await create({ answer: answerOf(201, { opportunity: { id: 'x', stage: 'Qualification' } }) })).won, [], 'not won');
    assert.deepEqual((await create({ answer: answerOf(403, { error: 'No' }), formData: { ...SEEDED, stage: 'Closed Won' } })).won, [], 'refused');
    assert.deepEqual((await create({ answer: answerOf(201, { opportunity: stored }), formData: { ...SEEDED, stage: 'Closed Won' }, switchOrg: true })).won, [], 'the org on screen changed');
});

// ── RUN: the Closed Lost dialog's create ────────────────────────────────────

const lostSaveOf = () => new Function('opportunities', 'setOpportunities', 'requestOrg', 'stillOrg', 'dbWrite', 'dealBody', 'sentBody', 'shownRow', 'addAudit', 'deps', 'maybeSaid', 'loadOpportunities', 'leaveOut', 'LEFT_OUT',
    `${between(HOOK, '    const completeLostSave = async (', '\n    };\n')}\n    };\nreturn completeLostSave;`);

const lost = async (answer) => {
    const opps = stateOf([]);
    const did = { bodies: [], converted: [] };
    const fn = lostSaveOf()([], opps.set, () => 'org_a', () => true,
        async (url, opts) => { did.bodies.push(JSON.parse(opts.body)); return answer; },
        dealBody, sentBody, shownRow, () => {}, { onLeadConverted: (id, marked) => { did.converted.push(id); did.marked = marked; } }, maybeSaid, () => did.converted.push('reread'), leaveOut, LEFT_OUT);
    const out = await fn({ ...SEEDED, stage: 'Closed Lost', id: 'id_new' }, null, 'Price', 'Budget', { id: 'pl_1' }, 'Karen Rep', () => {});
    return { ...did, out, opps: opps.value };
};

test('RUN: a converted lead\'s deal saved Closed Lost marks the lead once it lands; a refusal marks nothing', async () => {
    const ok = await lost({ ok: true, status: 201, error: null, data: { opportunity: { id: 'id_new' }, lead: { id: 'lead_1', status: 'Converted' } } });
    assert.deepEqual([ok.converted, ok.marked], [['lead_1'], { id: 'lead_1', status: 'Converted' }]);
    assert.ok(ok.bodies[0].fromLeadId === 'lead_1' && ok.opps.every((o) => !('fromLeadId' in o)), 'beside the deal sent, never in the one shown (§0.373)');
    assert.deepEqual(ok.out, { ok: true });
    const no = await lost({ ok: false, status: 409, error: 'Refused' });
    assert.deepEqual(no.converted, []);
    assert.equal(no.out.ok, false);
});

// ── RUN: App's markLeadConverted ────────────────────────────────────────────

const markOf = () => new Function('requestOrg', 'stillOrg', 'dbWrite', 'say', 'setLeads', 'pressNoticeOf', 'maybeSaid',
    `const setPressNotices = (f) => f([]).forEach((n) => say(n));\n${between(code(read('src/App.jsx')), '    const markLeadConverted = async (leadId, marked = null) => {', '\n    };')}\n    };\nreturn (id, marked) => markLeadConverted(id, marked);`)

const noticeOf = (title, words) => ({ title, words });
test('RUN (§0.373): markLeadConverted takes the lead the deal\'s create marked and asks nothing; another\'s is not taken', async () => {
    const leads = stateOf([{ id: 'lead_1', status: 'Qualified' }, { id: 'lead_2', status: 'New' }]);
    const sent = [];
    const mark = markOf()(() => 'org_a', () => true, async (url) => { sent.push(url); return { ok: true, data: {} }; }, () => {}, leads.set, noticeOf, maybeSaid);
    await mark('lead_1', { id: 'lead_1', status: 'Converted', convertedAt: 'x' });
    assert.deepEqual([sent, leads.value], [[], [{ id: 'lead_1', status: 'Converted', convertedAt: 'x' }, { id: 'lead_2', status: 'New' }]]);
    await mark('lead_2', { id: 'lead_9', status: 'Converted' });
    assert.equal(sent.length, 1, 'asked for itself');
});

test('RUN: markLeadConverted — the lead through the leads endpoint, as the server stored it; a refusal said, the deal kept', async () => {
    const leads = stateOf([{ id: 'lead_1', status: 'Qualified' }, { id: 'lead_2', status: 'New' }]);
    const sent = [];
    const toasts = [];
    const stored = { id: 'lead_1', status: 'Converted', convertedAt: '2026-11-16' };
    await markOf()(() => 'org_a', () => true, async (url, opts) => { sent.push([url, opts.method, JSON.parse(opts.body)]); return { ok: true, data: { lead: stored } }; },
        (t) => toasts.push(t), leads.set, noticeOf, maybeSaid)('lead_1');
    assert.deepEqual(sent, [['/.netlify/functions/leads?id=lead_1', 'PUT', { id: 'lead_1', status: 'Converted' }]], 'only the status: the server stamps convertedAt');
    assert.deepEqual(leads.value[0], stored);
    assert.equal(leads.value[1].status, 'New');
    assert.deepEqual(toasts, []);

    const before = stateOf([{ id: 'lead_1', status: 'Qualified' }]);
    await markOf()(() => 'org_a', () => true, async () => ({ ok: false, error: 'Only managers and admins can change lead assignment.' }),
        (t) => toasts.push(t), before.set, noticeOf, maybeSaid)('lead_1');
    assert.equal(before.value[0].status, 'Qualified', 'a refusal changes nothing on screen');
    assert.equal(toasts[0].title, 'The deal was saved');   // a notice that stays (§0.373)
    assert.match(toasts[0].words, /^Its lead was not marked Converted: Only managers/);
    await markOf()(() => 'org_a', () => true, async () => ({ ok: false, unknown: true, error: 'The server returned 502.' }), (t) => toasts.push(t), before.set, noticeOf, maybeSaid)('lead_1');
    assert.equal(toasts[1].words, 'Its lead may have been marked Converted — reload the page to see whether it was: The server returned 502.');

    const switched = stateOf([{ id: 'lead_1', status: 'Qualified' }]);
    const toastsAfter = [];
    await markOf()(() => 'org_a', () => false, async () => ({ ok: false, error: 'x' }), (t) => toastsAfter.push(t), switched.set, noticeOf, maybeSaid)('lead_1');
    assert.deepEqual(toastsAfter, [], 'an answer after an org switch says nothing in the new org');
});

// ── WIRING ──────────────────────────────────────────────────────────────────

test('WIRING: the convert seeds the window and marks nothing itself', () => {
    const t = code(read('src/Tabs/LeadsTab.jsx'));
    const fn = between(t, '    const openConvert = useCallback((lead) => {', '    }, [');   // convertLead asks first of a Converted one (§0.373, tests/leads-tab.test.mjs LT4)
    assert.ok(fn.includes('setNewDealSeed({ ...oppSeed, fromLeadId: normalized.id });'));
    const [e, s, o] = ['setEditingOpp(null);', 'setNewDealSeed(', 'setShowModal(true);'].map((x) => fn.indexOf(x));
    assert.ok(e >= 0 && e < s && s < o, 'the seed before the window opens (each present: an indexOf of -1 passes an order alone)');
    assert.ok(!fn.includes('Converted') && !fn.includes('saveLead('), 'REGRESSION (§0.253): the lead marked on the press');
    assert.ok(!fn.includes('setTimeout'), 'REGRESSION (§0.253): the seed set after the form was taken');
});

// The bulk Convert (one lead at a time, the rest kept selected and said) is RUN in tests/leads-tab.test.mjs LT3 since §0.373.

test('WIRING: the window opens on the seed — the form, the Account and Sales Rep text — and clears it as it opens', () => {
    const m = code(read('src/components/modals/OpportunityModal.jsx'));
    assert.ok(m.includes('    errorMessage, onDismissError, saving, onNewContact, madeContact, onMadeContactTaken, seed, onSeedTaken }) {'));
    assert.ok(m.includes('        const seeded = !opportunity && seed ? {'), 'only a new deal');
    assert.ok(m.includes("            arr: seed.arr || 0, fromLeadId: seed.fromLeadId || null,"));
    // Moved in §0.261: a new deal's one id is given with the blank form (Part 6), the seed over both.
    assert.ok(m.includes("            pipelineId: activePipelineId || 'default',\n            id: 'id_' + crypto.randomUUID(),\n            ...seeded,\n        };"), 'over the blank form');
    assert.ok(m.includes("useState(opportunity?.account || (!opportunity && seed?.account) || '')"));
    // Moved in §0.366: the Sales Rep is a member by id — the seed's owner when the window offers them (CRITIQUE A8).
    // Repointed in §0.368 (A1): a new deal's note is the Convert seed's, else the slice seed's words where the window does
    // not offer the viewed rep (tests/viewing-slice.test.mjs VS8); an edit's none, as before.
    assert.ok(m.includes("const start = (!opportunity && seed?.ownerId) || ownerIdOf(opportunity);") && m.includes("const [ownerNote, setOwnerNote] = useState(() => (opportunity?.id ? null\n        : seed?.ownerNote || (teamUnread ? null : sliceSeedNoteOf('deal', seed, ownerOpts, { users: settings?.users }))));"));
    assert.ok(m.includes('    useEffect(() => { if (seed && onSeedTaken) onSeedTaken(); }, [seed]);'), 'cleared as it opens, and whenever one is set while it is open, so the next new deal opens blank (the review, 16 Nov)');
    // The seeded fields themselves (the review: dropping one left every test green, though a blank form was the bug).
    assert.ok(m.includes("            opportunityName: seed.opportunityName || '', account: seed.account || '', salesRep: seed.salesRep || '',"), 'the name, account and rep');
    const ml = read('src/components/layout/ModalLayer.jsx');
    assert.ok(ml.includes('                    seed={editingOpp ? null : newDealSeed}\n                    onSeedTaken={() => setNewDealSeed(null)}'));
    const ms = read('src/hooks/useModalState.js');
    assert.ok(ms.includes('    const [newDealSeed, setNewDealSeed] = useOrgBoundState(resets, null);'), 'the org\'s — a switch drops it');
    assert.equal(read('src/App.jsx').split('        newDealSeed, setNewDealSeed,\n').length - 1, 2, 'from the modal state, into the app context');
});

test('WIRING: both creates keep the lead id out of the deal and mark the lead after the deal lands', () => {
    const save = between(HOOK, '    const handleSave = (formData,', '    const completeLostSave');
    const at = save.indexOf('            const { fromLeadId, ...enrichedNew } = enrichedData;');
    assert.ok(at > 0 && save.indexOf('const newOpp = { ...enrichedNew, id: newId, pipelineId: enrichedNew.pipelineId || activePipeline.id };', at) > at);
    const after = save.indexOf('                    if (fromLeadId) afterLanded(() => deps.onLeadConverted?.(fromLeadId, data?.lead));');
    assert.ok(save.indexOf('                    setShowModal(false); setOppModalError(null);', at) >= 0 && after > save.indexOf('                    setShowModal(false); setOppModalError(null);', at), 'after the landed deal closes the window');
    const lostFn = between(HOOK, '    const completeLostSave = async (', '\n    };\n');
    const la = lostFn.indexOf('            if (fromLeadId) deps.onLeadConverted?.(fromLeadId, r.data?.lead);');
    assert.ok(lostFn.includes('if (r.data && r.data.opportunity) setOpportunities(prev => prev.map(o => (o.id === newId') && la > lostFn.indexOf('if (r.data && r.data.opportunity) setOpportunities(prev => prev.map(o => (o.id === newId'), 'after the create is stored');
    assert.equal(HOOK.split('deps.onLeadConverted?.(fromLeadId, ').length - 1, 2, 'the two creates, never an edit');
    const app = code(read('src/App.jsx'));
    assert.ok(app.includes('        get onLeadConverted()     { return _onLeadConvertedRef.current; },') && app.includes('    _onLeadConvertedRef.current = markLeadConverted;'));
});
