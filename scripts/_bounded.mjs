// _bounded.mjs — run node over the arguments it is given, and end that run, with every process under it, once it has
// run for its limit (OPEN_ITEMS §6, "The harness runs each mutant with no time limit"; Jeff, 14 Dec: batch-plan
// ANSWERS.md Q3, Q4 — "a per-mutant timeout", "HUNG: its own outcome, never counted caught").
//
//   node scripts/_bounded.mjs <limit ms> <node arguments...>
//
// The harness runs every mutant synchronously (scripts/_mutant.mjs restores in a finally after the run returns), so
// the time limit cannot be a timer of the harness's own: it waits in spawnSync. This process is the one that waits:
// it starts node, and when the limit passes it ends node's whole process tree and waits until node has exited before
// it exits itself. So by the time the harness's spawnSync returns, nothing it started is left running, and only then
// is the mutant taken off the disk. The whole tree, because node --test runs each test file in a process of its own
// and a test may start more (a server, a tool): on Windows libuv ends a child along with its parent (a job object),
// but never one started `detached`, which taskkill /T ends too; elsewhere a process group, killed whole.
//
// Its exit code is all the harness reads:
//   0                  node exited 0 — the tests passed;
//   1                  node exited non-zero, or was ended by a signal it did not get from here — a test failed;
//   HUNG_EXIT (124)    the limit passed; node's tree was ended and node has exited;
//   UNENDED_EXIT (125) no answer to grade, and the harness stops: the limit passed and node was not seen to exit
//                      within KILL_WAIT_MS of the end being asked (something may still be running); or this process
//                      was stopped (Ctrl-C, SIGTERM, SIGHUP — node's tree ended first); or node could not be started;
//                      or it was called wrongly.
// Any other code of node's is read as 1, so 124 and 125 come from here alone. Nothing that is no test's answer reads
// as 1 — a 1 is graded CAUGHT (state §0.357, its review).
import { spawn, spawnSync } from 'child_process';

export const HUNG_EXIT = 124;
export const UNENDED_EXIT = 125;
// How long to wait for node to exit once its tree was told to end.
export const KILL_WAIT_MS = 30_000;

// The command that ends a process and everything under it: on Windows taskkill /T (the tree) /F (forced); elsewhere
// the child leads a process group of its own (spawned `detached`), and the group is sent SIGKILL.
export function endTree(pid, { platform = process.platform, run = spawnSync, kill = process.kill } = {}) {
    if (platform === 'win32') {
        const r = run('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
        return r.status === 0;
    }
    try { kill(-pid, 'SIGKILL'); return true; } catch { return false; }
}

// What node's own exit reads as: 0 stays 0; anything else, a code or a signal, is a failed test.
export const exitOf = (code) => (code === 0 ? 0 : 1);

// Run node with `args` for at most `limitMs`; settle with the exit code above. `end`, `platform`, `node` (the program
// started) and `onChild` (handed the child once started) are for the tests.
// A stop of this process (Ctrl-C at the harness, a SIGTERM) ends node's tree too, as the limit does — a child in a
// process group of its own does not hear the terminal's Ctrl-C — and exits UNENDED_EXIT: a stopped run is no answer.
export function runBounded(limitMs, args, { platform = process.platform, killWaitMs = KILL_WAIT_MS, end = endTree, node = process.execPath, onChild = () => {} } = {}) {
    return new Promise((resolve) => {
        const child = spawn(node, args, { stdio: 'inherit', env: process.env, detached: platform !== 'win32', windowsHide: true });
        onChild(child);
        let timedOut = false;
        let waiting = null;
        const stops = ['SIGINT', 'SIGTERM', 'SIGHUP'];
        const onStop = () => { end(child.pid, { platform }); process.exit(UNENDED_EXIT); };
        for (const s of stops) process.on(s, onStop);
        const done = (code) => {
            clearTimeout(limit);
            if (waiting) clearTimeout(waiting);
            for (const s of stops) process.off(s, onStop);
            resolve(code);
        };
        const limit = setTimeout(() => {
            timedOut = true;
            end(child.pid, { platform });
            waiting = setTimeout(() => done(UNENDED_EXIT), killWaitMs);
        }, limitMs);
        // node never started (EAGAIN, ENOMEM, EMFILE, no such program): no test ran, so no grade.
        child.on('error', () => done(UNENDED_EXIT));
        child.on('exit', (code) => done(timedOut ? HUNG_EXIT : exitOf(code)));
    });
}

// Run as a script (`node scripts/_bounded.mjs <limit ms> <node arguments...>`), never when imported by a test.
if (/[\\/]_bounded\.mjs$/.test(process.argv[1] || '')) {
    const limitMs = Number(process.argv[2]);
    // A usage error is no test result either: the harness stops on it (a mutant's run and the baseline alike).
    if (!Number.isFinite(limitMs) || limitMs <= 0) { console.error('_bounded.mjs: the first argument is the limit in ms'); process.exit(UNENDED_EXIT); }
    runBounded(limitMs, process.argv.slice(3)).then((code) => process.exit(code));
}
