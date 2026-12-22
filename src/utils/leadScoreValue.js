// src/utils/leadScoreValue.js — a lead's score: none, or a whole number from 0 to 100 (state §0.409, guide §18b223). Pure:
// read by netlify/functions/leads.mjs and the tests.
//
// The column is an integer with no range: with lead scoring off, 500 or -3 was stored as sent, and a fraction or text was
// answered with a 500. A deal's probability is the same kind of number, read by the same rule (dealProbability.js).
import { probabilityOf } from './dealProbability.js';

export const LEAD_SCORE_REFUSED = "A lead's score is a whole number from 0 to 100, or none.";

/** What a value is: { value } — the number, or null for none — or { refused }. */
export function leadScoreOf(sent) {
    const asked = probabilityOf(sent);
    return asked.refused ? { refused: LEAD_SCORE_REFUSED } : asked;
}

/** A body's score: { error, field } when refused, else null. `stored` is the row for a save, null for a create; the score
 *  it holds is never asked again. */
export function leadScoreRefused(body, stored) {
    const sent = body?.score;
    if (stored?.score != null && String(sent).trim() === String(stored.score)) return null;
    return leadScoreOf(sent).refused ? { error: LEAD_SCORE_REFUSED, field: 'score' } : null;
}

/** The number a lead is written with: the one read; 50 for none; one it holds outside the range as it is. */
export function leadScoreToStore(score) {
    const asked = leadScoreOf(score);
    return asked.refused ? Number(score) : asked.value ?? 50;
}
