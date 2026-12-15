// tests/helpers/settled.mjs
//
// A promise the test expects to answer, awaited within a bound (state §0.357; OPEN_ITEMS §6, "A bare await in an older
// suite can stall the full harness run"; Jeff, 14 Dec: batch-plan ANSWERS.md Q3). On Node 24, node --test keeps a test
// that never settles alive with nothing else running — a bare await on a promise a mutant leaves pending (a `stopped()`
// reached, a `resolve()` dropped) hangs the whole run, where it should fail here, in words, as CAUGHT.
//
// settled(pr) waits SETTLE_TURNS turns of the event loop (setImmediate, never a timer — §0.251): enough for any chain of
// answers that fakes give at once. settled(pr, { withinMs }) waits by a deadline instead, read between turns, for code
// that waits on its own clock (a poll on a real interval): the turns let the timers run, and the deadline ends the wait.
// Either answers the value, rethrows the rejection, or fails "never settled".
import assert from 'node:assert/strict';

export const SETTLE_TURNS = 200;

export async function settled(pr, { turns = SETTLE_TURNS, withinMs = null } = {}) {
    let out = null;
    Promise.resolve(pr).then((v) => { out = { v }; }, (e) => { out = { e }; });
    const until = withinMs === null ? null : Date.now() + withinMs;
    for (let i = 0; !out && (until === null ? i < turns : Date.now() < until); i++) await new Promise((r) => setImmediate(r));
    if (!out) assert.fail(`REGRESSION: never settled (${until === null ? `${turns} turns` : `${withinMs} ms`}) — a bare await on it would hang node --test`);
    if ('e' in out) throw out.e;
    return out.v;
}
