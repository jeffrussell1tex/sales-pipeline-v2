// A lead's score is a whole number from 0 to 100, or none (state §0.409, guide §18b223). The column is an integer with no
// range: with lead scoring off, leads.mjs stored 500 or -3 as sent, and answered a fraction or text with a 500; an import's
// 0 became 50. Asked of the single create, the bulk create (and its ?check=true) and the save, where a value the lead
// already holds is never asked again.
//
// RUNS leads.mjs on the gate engine's stand-in database (tests/gates/engine.mjs — nothing reaches a database or the network).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ask, load, ROOT } from './gates/engine.mjs';
import { planLeadImport } from '../src/utils/leadImport.js';

const G = globalThis.__gates;
const handler = await load('leads');
const V = await import(new URL('src/utils/leadScoreValue.js', ROOT).href).catch(() => ({}));
const WORDS = "A lead's score is a whole number from 0 to 100, or none.";
const NO = { error: WORDS, field: 'score' };
const ME = { id: 'usr_me', name: 'Me Rep', role: 'User', active: true };

const run = async ({ method = 'POST', body, stored = null, role = 'Admin', qs, scoring = { enabled: false } }) => {
    let res;
    const rows = (op) => {
        if (op.table === 'settings') return [{ orgId: 'org_a', extra: { leadScoring: scoring } }];
        if (op.table === 'users') return [ME];
        if (op.table !== 'leads') return [];
        if (op.kind === 'insert') return Array.isArray(op.given) ? op.given.map((g) => ({ ...g })) : [{ ...op.given }];
        return stored ? [op.kind === 'update' ? { ...stored, ...Object.fromEntries(Object.entries(op.given).filter(([, v]) => !v?.queryChunks)) } : stored] : [];
    };
    const x = await ask(async (e, c) => (res = await handler(e, c)), 'leads', { method, body, rows, ...(qs ? { qs } : {}) }, role);
    return { status: x.status, body: JSON.parse(res.body), wrote: x.wrote, given: G.ops.find((o) => o.kind === (method === 'PUT' ? 'update' : 'insert') && o.table === 'leads')?.given };
};
const LEAD = (more = {}) => ({ id: 'l1', orgId: 'org_a', firstName: 'Lu', lastName: 'Lead', status: 'New', ownerId: null, assignedTo: null, score: 50, ...more });

test('a create naming a score that is none is refused in words, nothing written — whether lead scoring is on or off', async () => {
    for (const scoring of [{ enabled: false }, { enabled: true }]) for (const score of [500, -3, 101, 12.5, 'abc', '-1', true, [7], {}]) {
        const r = await run({ body: { id: 'l9', lastName: 'A', score }, scoring });
        assert.deepEqual([r.status, r.body, r.wrote], [400, NO, false], JSON.stringify(score));
    }
});

test('a create naming none is stored at 50, and the number read is the number written', async () => {
    for (const [sent, kept] of [[undefined, 50], [null, 50], ['', 50], ['  ', 50], ['70', 70], [' 70 ', 70], [0, 0], ['0', 0], [100, 100]]) {
        const r = await run({ body: { id: 'l9', lastName: 'A', score: sent } });
        assert.deepEqual([r.status, r.given?.score], [201, kept], JSON.stringify(sent));
    }
});

test('an import with one such row is refused whole, its row named — the check asks the same', async () => {
    const body = [{ id: 'a', lastName: 'A', score: 10 }, { id: 'b', lastName: 'B', score: 500 }, { id: 'c', lastName: 'C', score: 'x' }];
    for (const qs of [{}, { check: 'true' }]) {
        const r = await run({ body, qs });
        assert.deepEqual([r.status, r.body, r.wrote], [400, { ...NO, ids: ['b', 'c'] }, false], JSON.stringify(qs));
    }
    const good = await run({ body: [{ id: 'a', lastName: 'A', score: '10' }, { id: 'b', lastName: 'B' }], qs: {} });
    assert.equal(good.status, 201, JSON.stringify(good.body));
    assert.deepEqual(good.given.map((g) => g.score), [10, 50]);
});

test('a save: a new score is asked, the one the lead holds never; one left out stays', async () => {
    const odd = LEAD({ score: 500 });
    for (const [body, kept] of [[{ id: 'l1', phone: '5', score: 500 }, 500], [{ id: 'l1', phone: '5', score: '500' }, 500], [{ id: 'l1', phone: '5' }, 500], [{ id: 'l1', score: '70' }, 70]]) {
        const r = await run({ method: 'PUT', body, stored: odd });
        assert.deepEqual([r.status, r.given?.score], [200, kept], JSON.stringify(body));
    }
    for (const score of [501, -1, 0.5, 'abc']) {
        const r = await run({ method: 'PUT', body: { id: 'l1', phone: '5', score }, stored: odd });
        assert.deepEqual([r.status, r.body, r.wrote], [400, NO, false], JSON.stringify(score));
    }
});

test("a rep's save on another's lead is the ownership refusal, never the score's", async () => {
    const r = await run({ method: 'PUT', body: { id: 'l1', score: 500 }, stored: LEAD({ ownerId: 'usr_other', assignedTo: 'Other' }), role: 'User' });
    assert.equal(r.status, 403);
    assert.notEqual(r.body.error, WORDS);
    assert.equal(r.wrote, false);
});

test("an import file's 0 stays 0; blank, unreadable or a fraction below 1 is 50; a number out of range is held to 0-100", () => {
    const rows = ['0', '', 'abc', '150', '-4', '72', '0.0', '0%', '0.85', '0.4', '0,85', '-0.5', '72.6'].map((s, i) => ({ cells: ['A' + i, s], row: i + 2 }));
    assert.deepEqual(planLeadImport(rows, { firstName: 0, score: 1 }).leads.map((l) => l.score), [0, 50, 50, 100, 0, 72, 0, 0, 50, 50, 50, 50, 72]);
    assert.equal(planLeadImport([{ cells: ['A'], row: 2 }], { firstName: 0 }).leads[0].score, 50, 'no score column');
});

test('PURE: what a lead score is, and what a body is refused for', () => {
    assert.equal(V.LEAD_SCORE_REFUSED, WORDS);
    assert.deepEqual([V.leadScoreOf(' 7 '), V.leadScoreOf(null), V.leadScoreOf('1.0')], [{ value: 7 }, { value: null }, { refused: WORDS }]);
    assert.equal(V.leadScoreRefused({ phone: '5' }, null), null, 'left out');
    assert.equal(V.leadScoreRefused({ score: 500 }, { score: 500 }), null, 'held');
    assert.deepEqual(V.leadScoreRefused({ score: 500 }, { score: null }), NO);
});
