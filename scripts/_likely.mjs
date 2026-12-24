// _likely.mjs — a mutant graded by its likely tests first (OPEN_ITEMS §6, recommended 4 Nov — Jeff: "apply your
// recommendation to the project rules"; built 16 Nov, Jeff: "Do option 1 harness improvements").
//
// Every mutant ran all of SUITES, about 10 s. Nearly every one is caught by a test that reads, imports or runs the
// file it changes (a sample of 100, 16 Nov: 99). So a mutant's SUITES run in parts, stopping at the first that fails:
//   1. its likely tests under SLOW_MS alone — the SUITES tests that read, import or run its file (scripts/_scope.mjs
//      filesOf), and the file itself when it is one of SUITES;
//   2. the rest of its likely tests;
//   3. the rest of SUITES.
// The parts split SUITES, each test in exactly one, in SUITES' order: a mutant no part catches has run every test once,
// as before, and is SURVIVED; one a part catches is CAUGHT, as the full run would say it — node --test runs each file in
// its own process, and the baseline proves every suite green alone as well as together (soloBaseline). A wrong guess
// costs time, never a grade. Two samples graded both ways, 16 Nov: 200 entries, every verdict the same.
//
// A run reads only the exit code: its output is not kept (stdio 'ignore'). Kept, it was held to execSync's 1 MB
// buffer, and a run that printed past it threw — read as CAUGHT. And node is started without a shell: cmd.exe stops a
// command at 8,191 characters, and the SUITES line was 5,464 (16 Nov).
//
// A mutant has HANG_MS for all its parts (OPEN_ITEMS §6, "The harness runs each mutant with no time limit"; Jeff,
// 14 Dec: batch-plan ANSWERS.md Q3, Q4). Each run goes through scripts/_bounded.mjs, which ends the run's whole process
// tree when its time is up and exits only once node has — so the run returns, and the mutant comes off the disk, only
// after nothing of the run is left. A run that timed out is HUNG: its own outcome, never CAUGHT — a test that never
// answered caught nothing — and the runners exit non-zero naming each. One whose tree was not seen to end is UNENDED,
// and the runners stop. Before this, every error was CAUGHT, and a mutant that hung its tests stalled the whole run.
import { statSync, realpathSync } from 'fs';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { filesOf } from './_scope.mjs';
import { HUNG_EXIT, UNENDED_EXIT, KILL_WAIT_MS } from './_bounded.mjs';

// A repo file by its exact name, from the repo root: Windows' disk is blind to
// case, so a word ('Users') would name users.mjs twice.
export const repoIsFile = (p) => { try { return statSync(p).isFile() && realpathSync.native(p).replace(/\\/g, '/').endsWith(`/${p}`); } catch { return false; } };

// A suite slower than this alone runs in the second part.
export const SLOW_MS = 1000;

// file → the SUITES tests that read, import or run it.
export function readersOf(suites, { isFile, read }) {
    const readers = new Map();
    for (const t of suites) {
        for (const f of filesOf(t, { isFile, read })) {
            if (!readers.has(f)) readers.set(f, new Set());
            readers.get(f).add(t);
        }
    }
    return readers;
}

export const PARTS = ['fast likely tests', 'slow likely tests', 'rest of SUITES'];

// What one run of node --test came to.
export const PASS = 'PASS';
export const FAIL = 'FAIL';
export const HUNG = 'HUNG';
export const UNENDED = 'UNENDED';
// What a mutant came to. HUNG and UNENDED are a run's and a mutant's alike.
export const CAUGHT = 'CAUGHT';
export const SURVIVED = 'SURVIVED';

// A mutant's time, all its parts together. A whole SUITES run takes about 10-20 s (6 Dec: 7,647 mutants in 5 h 29 min,
// most caught in their first part); ten minutes holds it under any load the machine has shown, and a mutant that
// takes that long has stopped.
export const HANG_MS = 10 * 60 * 1000;
// One that takes this long is named at the run's end: caught here, it may pass HANG_MS on a loaded machine (state §0.360).
export const LONG_MS = 2 * 60 * 1000;
// spawnSync's own limit on the watchdog: past its limit and its wait for the kill, with room to start and stop. It is
// reached only if the watchdog itself stops answering — read UNENDED.
export const BACKSTOP_SLACK_MS = 60_000;
const BOUNDED = fileURLToPath(new URL('./_bounded.mjs', import.meta.url));

// A mutant's SUITES in their parts, [{ name, tests }] in PARTS' order, each part's tests in SUITES' order, an empty part
// left out. soloMs: test → its time alone (soloBaseline); a test with no time counts as fast.
export function partsOf(file, { suites, readers, soloMs = new Map(), slowMs = SLOW_MS }) {
    const isLikely = (t) => t === file || !!readers.get(file)?.has(t);
    const slow = (t) => (soloMs.get(t) ?? 0) >= slowMs;
    return [
        { name: PARTS[0], tests: suites.filter((t) => isLikely(t) && !slow(t)) },
        { name: PARTS[1], tests: suites.filter((t) => isLikely(t) && slow(t)) },
        { name: PARTS[2], tests: suites.filter((t) => !isLikely(t)) },
    ].filter((p) => p.tests.length);
}

// The verdict: { outcome, by } — CAUGHT by the first part that failed; HUNG (or UNENDED) by the part whose run ran out
// of the mutant's time, or the part the time ran out before; SURVIVED, by null, when every part passed in time. The
// parts after the one that decides are never run. run(tests, limitMs) → PASS, FAIL, HUNG or UNENDED; each part is
// given what is left of limitMs.
export function gradeParts(parts, run, { limitMs = HANG_MS, now = Date.now } = {}) {
    const deadline = now() + limitMs;
    for (const p of parts) {
        const left = deadline - now();
        if (left <= 0) return { outcome: HUNG, by: p.name };
        const o = run(p.tests, left);
        if (o === FAIL) return { outcome: CAUGHT, by: p.name };
        if (o === HUNG || o === UNENDED) return { outcome: o, by: p.name };
        if (o !== PASS) return { outcome: UNENDED, by: p.name };   // no answer read is no grade: the run stops
    }
    return { outcome: SURVIVED, by: null };
}

// The environment a run gets: this process's, less NODE_TEST_CONTEXT — set, as under a node --test of its own, it makes
// the run report to a parent that is not there and exit 0 over a failing test (tests/mutate-likely.test.mjs's real run).
export function runEnv(env = process.env) {
    const out = { ...env };
    delete out.NODE_TEST_CONTEXT;
    return out;
}

// node's arguments for a bounded run of the tests, and spawnSync's options but stdio.
export const boundedArgs = (tests, limitMs) => [BOUNDED, String(Math.max(1, Math.ceil(limitMs))), '--test', ...tests];
// A time in words: minutes from a minute up, else seconds.
export const timeWords = (ms) => (ms >= 60000 ? `${Math.round(ms / 60000)} min` : `${Math.round(ms / 1000)} s`);
const backstopOf = (limitMs) => Math.ceil(limitMs) + KILL_WAIT_MS + BACKSTOP_SLACK_MS;

// What the watchdog's exit reads as (scripts/_bounded.mjs): 0 PASS; HUNG_EXIT HUNG; UNENDED_EXIT UNENDED; any other code
// FAIL. No exit code at all — spawnSync's backstop ran out, the watchdog was killed, or it never started — is UNENDED:
// nothing is known of what it left running.
export function outcomeOf(r) {
    if (!r || r.error || r.status === null || r.status === undefined) return UNENDED;
    if (r.status === 0) return PASS;
    if (r.status === HUNG_EXIT) return HUNG;
    if (r.status === UNENDED_EXIT) return UNENDED;
    return FAIL;
}

// node --test over the tests, bounded: PASS, FAIL, HUNG or UNENDED. Only the exit code is read.
export function runSuites(tests, limitMs = HANG_MS, { spawn = spawnSync } = {}) {
    return outcomeOf(spawn(process.execPath, boundedArgs(tests, limitMs), { stdio: 'ignore', env: runEnv(), windowsHide: true, timeout: backstopOf(limitMs) }));
}

// The baseline's run, bounded, its output kept for its red report: the whole of it, however long (64 MB).
// { red, outcome, out } — red unless PASS.
export function runSuitesOut(tests, limitMs = HANG_MS, { spawn = spawnSync } = {}) {
    const r = spawn(process.execPath, boundedArgs(tests, limitMs), { stdio: 'pipe', maxBuffer: 64 * 1024 * 1024, env: runEnv(), windowsHide: true, timeout: backstopOf(limitMs) });
    const outcome = r?.error?.code === 'ENOBUFS' ? FAIL : outcomeOf(r);
    const said = outcome === HUNG || outcome === UNENDED ? `\n(the run did not finish in ${timeWords(limitMs)} — ${outcome})` : '';
    return { red: outcome !== PASS, outcome, out: `${r?.stdout || ''}${r?.stderr || ''}${r?.error?.code === 'ENOBUFS' ? '\n(output past 64 MB)' : ''}${said}` };
}

// Each suite alone, timed: { soloMs, red, hung } — red the suites that do not pass alone, hung those of them that ran
// out of time. A suite red alone would grade its part CAUGHT whatever the mutant; the runners refuse to grade then, as
// on a red baseline.
export function soloBaseline(suites, { run = runSuites, now = Date.now } = {}) {
    const soloMs = new Map();
    const red = [];
    const hung = [];
    for (const t of suites) {
        const at = now();
        const o = run([t]);
        if (o !== PASS) red.push(t);
        if (o === HUNG || o === UNENDED) hung.push(t);
        soloMs.set(t, now() - at);
    }
    return { soloMs, red, hung };
}
