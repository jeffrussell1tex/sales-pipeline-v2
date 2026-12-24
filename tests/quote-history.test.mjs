// tests/quote-history.test.mjs — a quote's history as lines (src/utils/quoteHistory.js; state §0.441, guide §18b254). An edit that
// took a quote out of Approved read "saved changes", folded into the saves beside it; a deletion a restore brought back read
// "deleted" folded as an edit; and a history cut to its newest said nothing of the rest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DISCOUNTS_MARK, HISTORY_WORDS, historyLines } from '../src/utils/quoteHistory.js';
import { CLEARED_MARK, SENT_BACK_MARK } from '../src/utils/approvalStats.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ev = (action, more = {}) => ({ action, by: 'Ada', at: '2026-12-01T10:00:00Z', detail: 'Q-1 v1', ...more });
const said = (events) => historyLines(events).map((l) => [l.actor, l.note, l.count]);

test('QH1 a run of saves by one person is one line, dated by the last; another person, or any step between, breaks it', () => {
    const lines = historyLines([ev('quote.created'), ev('quote.updated'), ev('quote.updated', { at: '2026-12-02T10:00:00Z' }), ev('quote.updated', { by: 'Bob' }), ev('quote.submitted'), ev('quote.updated')]);
    assert.deepEqual(lines.map((l) => [l.actor, l.type, l.count]), [['Ada', 'created', 1], ['Ada', 'edit', 2], ['Bob', 'edit', 1], ['Ada', 'submitted', 1], ['Ada', 'edit', 1]]);
    assert.equal(lines[1].date, '2026-12-02T10:00:00Z');
    assert.deepEqual([historyLines(null), historyLines([ev('quote.approved', { by: '' })])[0].actor], [[], 'A member']);
});

test('QH2 an edit that cleared an approval is a line of its own, never a "saved changes"; so is a move back to draft; a deletion, and an action this screen does not know', () => {
    const cleared = ev('quote.updated', { detail: `Q-1 v1 · Approved → Draft${CLEARED_MARK}` }), back = ev('quote.updated', { detail: 'Q-1 v1 · Approved → Draft' });
    assert.deepEqual(said([ev('quote.updated'), cleared, ev('quote.updated')]), [['Ada', 'saved changes', 1], ['Ada', 'changed it, which cleared the approval', 1], ['Ada', 'saved changes', 1]], 'REGRESSION: the approval lost without a word');
    assert.deepEqual(said([ev('quote.updated'), back]), [['Ada', 'saved changes', 1], ['Ada', 'moved it back to draft', 1]]);
    assert.deepEqual(said([ev('quote.updated'), ev('quote.deleted'), ev('quote.updated')]).map((l) => l[1]), ['saved changes', 'deleted this version', 'saved changes']);
    assert.deepEqual(said([ev('quote.renamed'), ev('quote.renamed')]), [['Ada', 'renamed', 1], ['Ada', 'renamed', 1]], 'never folded');
});

test('QH3 a send-back carries its note, a reminder whom it went to', () => {
    const lines = historyLines([ev('quote.sentback', { detail: `Q-1 v1${SENT_BACK_MARK}Too deep` }), ev('quote.reminded', { detail: 'Q-1 v1 · to Bob, Cy' }), ev('quote.approved')]);
    assert.deepEqual(lines.map((l) => l.detail), ['Too deep', 'to Bob, Cy', null]);
});

test('QH5 "Show discounts" turned on or off is a line of its own, saying which way — never folded into the saves beside it; an edit that cleared an approval says that first', () => {
    const on = ev('quote.updated', { detail: `Q-1 v1${DISCOUNTS_MARK.on}` }), off = ev('quote.updated', { detail: `Q-1 v1${DISCOUNTS_MARK.off}` });
    const lines = historyLines([ev('quote.updated'), on, off, ev('quote.updated')]);
    assert.deepEqual(lines.map((l) => [l.note, l.detail, l.count]), [['saved changes', null, 1], ['changed the customer’s copy', 'Discounts shown to the customer', 1], ['changed the customer’s copy', 'Discounts hidden from the customer', 1], ['saved changes', null, 1]]);
    assert.equal(historyLines([ev('quote.updated', { detail: `Q-1 v1${CLEARED_MARK}${DISCOUNTS_MARK.on}` })])[0].type, 'cleared');
});

test('QH4 every action the server records of a quote has its words, and every kind of line its look', () => {
    const dir = new URL('../netlify/functions/', import.meta.url);
    const wrote = new Set(readdirSync(dir).filter((f) => f.endsWith('.mjs')).flatMap((f) => [...read(`netlify/functions/${f}`).matchAll(/'(quote\.[a-z]+)'/g)].map((m) => m[1])));
    assert.ok(wrote.size >= 12, `${wrote.size}`);
    assert.deepEqual([...wrote].filter((a) => !HISTORY_WORDS[a]), [], 'an action drawn by its bare name');
    const tab = read('src/Tabs/QuotesTab.jsx'), meta = tab.slice(tab.indexOf('const ACTIVITY_META = {'), tab.indexOf('const QuoteActivityLog = ('));
    for (const type of new Set([...Object.values(HISTORY_WORDS).map(([t]) => t), 'cleared'])) assert.match(meta, new RegExp(`\\n    ${type}: +\\{ color`), type);
    assert.ok(tab.includes('const log = historyLines(events);') && !/function historyLines|HISTORY_WORDS = /.test(tab), 'one copy');
});
