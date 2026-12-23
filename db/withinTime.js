// withinTime.js — a request with a time of its own (state §0.436; guide §18b249). A restore can be a thousand statements in
// one request of 60 s: past it the host ends it with no answer, no record, and the links of what landed never checked. Run
// inside withinTime, each statement (db/index.ts) ends by the request's own time, and by stepMs, instead of the bound every
// other has. `time` is read as each statement goes out, so its `until` may move as the work does.
import { AsyncLocalStorage } from 'node:async_hooks';
import { DB_STATEMENT_MS } from '../src/utils/jobTime.js';

const held = new AsyncLocalStorage();
/** @param {{ until: number, stepMs: number }} time */
export const withinTime = (time, run) => held.run(time, run);
export const statementMs = () => {
    const time = held.getStore();
    return time ? Math.max(1, Math.min(time.stepMs, time.until - Date.now())) : DB_STATEMENT_MS;
};
