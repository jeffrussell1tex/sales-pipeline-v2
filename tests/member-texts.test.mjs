// The texts a member gets when a deal or a task is handed to them, or a deal of theirs moves or is won (state §0.423;
// guide §18b237): sent by the save that did it, to the owner by id, once — never of their own act, and by no request.
// Run on the gate engine: the real endpoints, the database and Twilio faked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { ask, load } from './gates/engine.mjs';

const G = globalThis.__gates;
const TWILIO = { TWILIO_ACCOUNT_SID: 'AC_test', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM_NUMBER: '+15550000000' };
const texts = (over = {}) => ({ smsNotifications: { enabled: true, mentions: true }, mobile: '555-000-0002', ...over });
const PEOPLE = () => [
    { id: 'usr_me',  orgId: 'org_a', clerkUserId: 'user_me',  name: 'Ada Admin', role: 'Admin', active: true, email: 'ada@x.test', profile: texts({ mobile: '555-000-0001' }) },
    { id: 'usr_bob', orgId: 'org_a', clerkUserId: 'user_bob', name: 'Bob Rep',   role: 'User',  active: true, email: 'bob@x.test', profile: texts() },
    { id: 'usr_cy',  orgId: 'org_a', clerkUserId: 'user_cy',  name: 'Cy Rep',    role: 'User',  active: true, email: 'cy@x.test',  profile: texts({ mobile: '555-000-0003' }) },
];
const TASK = { id: 't1', orgId: 'org_a', title: 'Call the buyer', status: 'Open', completed: false, ownerId: 'usr_me', assignedTo: 'Ada Admin' };
const DEAL = { id: 'o1', orgId: 'org_a', opportunityName: 'Renewal', account: 'Acme', stage: 'Proposal', arr: '5000', pipelineId: 'default', ownerId: 'usr_bob', salesRep: 'Bob Rep', stageHistory: [], comments: [] };

// One request, and the texts it sent. `people` is the roster; `fail` rejects a statement; `meanwhile` is what another save
// did to the row between this one's read and its write; `answer` is Twilio's.
async function press(f, { method, body, row = null, role = 'Admin', userId = 'user_me', people = PEOPLE(), fail = () => false, meanwhile = {}, answer = () => new Response('{"sid":"s"}', { status: 201 }) }) {
    const sent = [], realFetch = globalThis.fetch, was = G.sql, handler = await load(f);
    G.sql = true;
    let stored = row;
    const rows = (op) => {
        if (fail(op)) throw new Error('down');
        if (op.table === 'users') {
            // The columns asked by: a member's row by app id or Clerk id, else the org's roster.
            const params = op.kind === 'select' ? op.sql()?.params || [] : [];
            const named = people.filter((p) => params.includes(p.id) || params.includes(p.clerkUserId));
            return params.length > 1 ? named : people;
        }
        if (op.table === 'settings') return [{ orgId: 'org_a', extra: {} }];
        if (op.table === 'tasks' || op.table === 'opportunities') {
            if (op.kind === 'insert') { stored = { ...op.given, orgId: 'org_a' }; return [stored]; }
            if (op.kind === 'update' && op.given) { const plain = Object.fromEntries(Object.entries(op.given).filter(([, v]) => v === null || typeof v !== 'object' || v instanceof Date)); stored = { ...stored, ...meanwhile, ...plain }; return [stored]; }
            return stored ? [stored] : [];
        }
        return [];
    };
    globalThis.fetch = async (url, init) => {
        if (!String(url).includes('api.twilio.com')) throw new Error('no network');
        const p = new URLSearchParams(init.body);
        const text = { to: p.get('To'), body: p.get('Body'), bounded: init.signal instanceof AbortSignal, answered: false };
        sent.push(text);
        for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));   // a phone service takes its time
        text.answered = true;
        return answer();
    };
    try {
        const r = await ask(handler, f, { method, userId, qs: {}, body, rows, env: TWILIO }, role);
        assert.ok(sent.every((x) => x.answered), 'REGRESSION: the save answered before its text went — Netlify freezes what is left');
        return { ...r, sent };
    } finally { globalThis.fetch = realFetch; G.sql = was; }
}
const to = (r) => r.sent.map((t) => t.to);

test('MT1: a task handed to a teammate texts them, once — a Sales Rep\'s hand-off too', async () => {
    const mine = { ...TASK, ownerId: 'usr_bob', assignedTo: 'Bob Rep' };
    const r = await press('tasks', { method: 'PUT', role: 'User', userId: 'user_bob', row: mine, body: { id: 't1', ownerId: 'usr_cy', fromOwnerId: 'usr_bob' } });
    assert.equal(r.status, 200);
    assert.deepEqual(to(r), ['+15550000003'], 'REGRESSION: a Sales Rep who handed a task on was refused its text (mention-sms, a 403)');
    assert.match(r.sent[0].body, /^Accelerep: Bob Rep assigned you a task — "Call the buyer"\nView: \S+open=task&id=t1&org=org_a$/);
    assert.equal(r.sent[0].bounded, true, 'the save never waits on a silent phone service');
    // The same save again: it is Cy's already.
    const again = await press('tasks', { method: 'PUT', row: { ...mine, ownerId: 'usr_cy', assignedTo: 'Cy Rep' }, body: { id: 't1', ownerId: 'usr_cy', fromOwnerId: 'usr_cy', title: 'x' } });
    assert.deepEqual([again.status, to(again)], [200, []]);
    // Their stored name put right by a save that names them: no hand-off.
    assert.deepEqual(to(await press('tasks', { method: 'PUT', row: { ...TASK, ownerId: 'usr_cy', assignedTo: 'Cy Old' }, body: { id: 't1', assignedTo: 'Cy Rep' } })), []);
    // Another field saved, the owner not named; and an owner taken off.
    assert.deepEqual(to(await press('tasks', { method: 'PUT', row: { ...TASK, ownerId: 'usr_cy', assignedTo: 'Cy Rep' }, body: { id: 't1', title: 'x' } })), []);
    assert.deepEqual(to(await press('tasks', { method: 'PUT', row: { ...TASK, ownerId: 'usr_cy', assignedTo: 'Cy Rep' }, body: { id: 't1', ownerId: null, fromOwnerId: 'usr_cy' } })), []);
});

test('MT1b: a hand-off another save made is not told as this one\'s — a task, a deal', async () => {
    const meanwhile = { ownerId: 'usr_cy' };
    assert.deepEqual(to(await press('tasks', { method: 'PUT', row: TASK, body: { id: 't1', title: 'x' }, meanwhile })), []);
    const bobs = { ...DEAL, notes: '' };
    assert.deepEqual(to(await press('opportunities', { method: 'PUT', row: bobs, body: { id: 'o1', notes: 'x' }, meanwhile })), []);
});

test('MT2: a task made for a teammate texts them; one\'s own, one already done and an Undo text nobody', async () => {
    const make = (more) => press('tasks', { method: 'POST', body: { id: 't9', title: 'Send the quote', ownerId: 'usr_bob', ...more } });
    const r = await make({});
    assert.deepEqual([r.status, to(r)], [201, ['+15550000002']]);
    assert.deepEqual(to(await make({ ownerId: 'usr_me' })), [], 'never of their own act');
    assert.deepEqual(to(await make({ completed: true, completedDate: '2026-12-22' })), [], 'nothing left to do');
    const undo = await make({ restore: true });
    assert.deepEqual([undo.status, to(undo)], [201, []], 'a delete put back: it was theirs before');
});

test('MT3: a deal of a rep\'s moved by someone else texts them, whichever screen moved it: the body is the stage alone, as a drag sends', async () => {
    const moved = await press('opportunities', { method: 'PUT', row: DEAL, body: { id: 'o1', stage: 'Negotiation/Review' } });
    assert.equal(moved.status, 200);
    assert.deepEqual(to(moved), ['+15550000002']);
    assert.match(moved.sent[0].body, /^Accelerep: "Renewal" moved Proposal → Negotiation\/Review by Ada Admin\nView: \S+open=deal&id=o1&org=org_a$/);
    const won = await press('opportunities', { method: 'PUT', row: DEAL, body: { id: 'o1', stage: 'Closed Won' } });
    assert.match(won.sent[0].body, /"Renewal" \(\$5,000\) marked Closed Won! Great work, Bob Rep!/);
    const lost = await press('opportunities', { method: 'PUT', row: DEAL, body: { id: 'o1', stage: 'Closed Lost', lostReason: 'Price' } });
    assert.match(lost.sent[0].body, /moved Proposal → Closed Lost by Ada Admin/, 'the Closed Lost dialog\'s save too');
    // Their own move, and a save that moves nothing.
    assert.deepEqual(to(await press('opportunities', { method: 'PUT', role: 'User', userId: 'user_bob', row: DEAL, body: { id: 'o1', stage: 'Closed Won' } })), []);
    assert.deepEqual(to(await press('opportunities', { method: 'PUT', row: DEAL, body: { id: 'o1', stage: 'Proposal', notes: 'x' } })), [], 'REGRESSION: a save that moved nothing told a move');
});

test('MT4: a deal handed to a rep, or made for one, texts them', async () => {
    const handed = await press('opportunities', { method: 'PUT', row: DEAL, body: { id: 'o1', ownerId: 'usr_cy', fromOwnerId: 'usr_bob' } });
    assert.deepEqual([handed.status, to(handed)], [200, ['+15550000003']]);
    assert.match(handed.sent[0].body, /^Accelerep: Ada Admin assigned you "Renewal" \(Acme\)/);
    // Handed over and moved in one save: one text, the hand-off's.
    const both = await press('opportunities', { method: 'PUT', row: DEAL, body: { id: 'o1', ownerId: 'usr_cy', fromOwnerId: 'usr_bob', stage: 'Closed Won' } });
    assert.deepEqual([both.status, to(both)], [200, ['+15550000003']], 'REGRESSION: one save told the new owner twice');
    assert.match(both.sent[0].body, /assigned you "Renewal"/);
    const made = await press('opportunities', { method: 'POST', body: { id: 'o9', opportunityName: 'New', stage: 'Proposal', ownerId: 'usr_bob' } });
    assert.deepEqual([made.status, to(made)], [201, ['+15550000002']]);
    const own = await press('opportunities', { method: 'POST', role: 'User', userId: 'user_bob', body: { id: 'o9', opportunityName: 'New', stage: 'Proposal' } });
    assert.deepEqual([own.status, to(own)], [201, []]);
});

test('MT5: only a member who asked for texts, is active and has a number that reads', async () => {
    const bobIs = (over) => PEOPLE().map((p) => (p.id === 'usr_bob' ? { ...p, ...over } : p));
    const moved = (people) => press('opportunities', { method: 'PUT', row: DEAL, people, body: { id: 'o1', stage: 'Closed Won' } });
    for (const [why, over] of [
        ['texts off', { profile: texts({ smsNotifications: { enabled: false, mentions: true } }) }],
        ['this kind off', { profile: texts({ smsNotifications: { enabled: true, mentions: false } }) }],
        ['no number', { profile: texts({ mobile: null }) }],
        ['a number that does not read', { profile: texts({ mobile: '12' }) }],
        ['deactivated', { active: false }],
    ]) {
        const r = await moved(bobIs(over));
        assert.deepEqual([why, r.status, to(r)], [why, 200, []]);
    }
    assert.deepEqual(to(await moved(bobIs({ profile: texts({ mobile: null, phone: '(555) 000-0009' }) }))), ['+15550000009'], 'the office phone where there is no mobile');
    assert.deepEqual(to(await moved(PEOPLE().filter((p) => p.id !== 'usr_bob'))), [], 'an owner who is no member here');
});

test('MT6: the save stands whatever becomes of its text', async () => {
    const down = await press('opportunities', { method: 'PUT', row: DEAL, body: { id: 'o1', stage: 'Closed Won' }, answer: () => { throw new Error('no answer'); } });
    assert.deepEqual([down.status, down.sent.length], [200, 1]);
    // Who handed it on could not be read after the task landed: nobody is texted blind.
    let landed = false;
    const blind = await press('tasks', { method: 'PUT', row: TASK, body: { id: 't1', ownerId: 'usr_bob', fromOwnerId: 'usr_me' },
        fail: (op) => { if (op.table === 'tasks' && op.kind === 'update') landed = true; return landed && op.table === 'users' && op.sql()?.params.includes('user_me'); } });
    assert.deepEqual([blind.status, to(blind)], [200, []]);
});

test('MT7 (THE GUARD): no request sends a text — the saves do, and nothing in the browser asks for one', () => {
    assert.equal(existsSync(new URL('../netlify/functions/mention-sms.mjs', import.meta.url)), false);
    const dir = new URL('../netlify/functions/', import.meta.url);
    const senders = readdirSync(dir).filter((f) => f.endsWith('.mjs') && /\bsendSms\(/.test(readFileSync(new URL(f, dir), 'utf8').replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ''))).sort();
    assert.deepEqual(senders, SENDERS);
    for (const f of ['useTasks.js', 'useOpportunities.js']) assert.doesNotMatch(readFileSync(new URL('../src/hooks/' + f, import.meta.url), 'utf8'), /[sS]ms/, f);
});
// A dispatch customer's visit, a member's deal or task, and three jobs; send-sms.mjs is the sender itself.
const SENDERS = ['_customerNotify.mjs', '_memberTexts.mjs', 'digest.mjs', 'pipeline-alerts.mjs', 'send-sms.mjs', 'task-reminders.mjs'];
