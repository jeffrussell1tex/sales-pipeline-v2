// tests/mutate-likely.test.mjs
//
// The harness grades a mutant by its likely tests first (OPEN_ITEMS §6; Jeff, 16 Nov: "Do option 1 harness
// improvements"): scripts/_likely.mjs's parts and verdict, run on made-up suites, and both runners pinned where they
// grade — scripts/mutate-import.mjs (every entry) and scripts/mutate-scope.mjs (a batch's).
// And within a time (Jeff, 14 Dec: batch-plan ANSWERS.md Q3, Q4): every run bounded by scripts/_bounded.mjs, a mutant's
// parts sharing HANG_MS; a run past it HUNG — never CAUGHT — its whole process tree ended before the run returns, so
// before its mutant comes off the disk; proven on a real hang below.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readersOf, partsOf, gradeParts, runSuites, runSuitesOut, runEnv, soloBaseline, repoIsFile, outcomeOf, boundedArgs, SLOW_MS, PARTS,
    PASS, FAIL, HUNG, UNENDED, CAUGHT, SURVIVED, HANG_MS, BACKSTOP_SLACK_MS } from '../scripts/_likely.mjs';
import { runBounded, endTree, exitOf, HUNG_EXIT, UNENDED_EXIT, KILL_WAIT_MS } from '../scripts/_bounded.mjs';
import { withMutant } from '../scripts/_mutant.mjs';

const BOUNDED = fileURLToPath(new URL('../scripts/_bounded.mjs', import.meta.url));

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
// Each needle a whole line of the code, comments left out, in order — a line commented out is no line (the review).
const inOrder = (lines, needles, msg) => {
    let at = -1;
    for (const n of needles) {
        const i = lines.indexOf(n, at + 1);
        assert.ok(i > at, `${msg}: "${n}" missing or out of order`);
        at = i;
    }
};
// The needles as one run of lines, nothing between them.
const together = (lines, run, msg) => {
    const i = lines.indexOf(run[0]);
    assert.ok(i >= 0, `${msg}: "${run[0]}" missing`);
    assert.deepEqual(lines.slice(i, i + run.length), run, `${msg}: these lines one after another`);
};

const SUITES = ['tests/a.test.mjs', 'tests/b.test.mjs', 'tests/c.test.mjs', 'tests/d.test.mjs', 'tests/e.test.mjs'];
const READERS = new Map([
    ['src/x.js', new Set(['tests/d.test.mjs', 'tests/b.test.mjs'])],
    ['src/y.js', new Set(['tests/e.test.mjs'])],
]);
const SOLO = new Map([['tests/a.test.mjs', 100], ['tests/b.test.mjs', 3000], ['tests/c.test.mjs', 50], ['tests/d.test.mjs', 200], ['tests/e.test.mjs', SLOW_MS]]);

test('a mutant\'s parts split SUITES: every test in exactly one, in SUITES\' order — its fast likely tests, its slow likely tests, the rest', () => {
    const parts = partsOf('src/x.js', { suites: SUITES, readers: READERS, soloMs: SOLO });
    assert.deepEqual(parts, [
        { name: PARTS[0], tests: ['tests/d.test.mjs'] },
        { name: PARTS[1], tests: ['tests/b.test.mjs'] },
        { name: PARTS[2], tests: ['tests/a.test.mjs', 'tests/c.test.mjs', 'tests/e.test.mjs'] },
    ]);
    for (const file of ['src/x.js', 'src/y.js', 'src/none.js', 'tests/c.test.mjs']) {
        const all = partsOf(file, { suites: SUITES, readers: READERS, soloMs: SOLO }).flatMap((p) => p.tests);
        assert.deepEqual([...all].sort(), [...SUITES].sort(), `${file}: every test once — REGRESSION: a part drops a test, or runs one twice`);
    }
    assert.deepEqual(partsOf('src/y.js', { suites: SUITES, readers: READERS, soloMs: SOLO }).map((p) => p.name), [PARTS[1], PARTS[2]],
        'a test as slow as SLOW_MS is slow; an empty part is left out');
    assert.deepEqual(partsOf('src/none.js', { suites: SUITES, readers: READERS, soloMs: SOLO }), [{ name: PARTS[2], tests: SUITES }],
        'a file no test reads runs the whole of SUITES, as before');
    assert.deepEqual(partsOf('tests/c.test.mjs', { suites: SUITES, readers: READERS, soloMs: SOLO })[0], { name: PARTS[0], tests: ['tests/c.test.mjs'] },
        'a mutant in a test is run by that test first');
    assert.deepEqual(partsOf('src/x.js', { suites: SUITES, readers: READERS }), [
        { name: PARTS[0], tests: ['tests/b.test.mjs', 'tests/d.test.mjs'] },
        { name: PARTS[2], tests: ['tests/a.test.mjs', 'tests/c.test.mjs', 'tests/e.test.mjs'] },
    ], 'a test with no time alone counts as fast; a part keeps SUITES\' order, never its readers\' (d before b)');
    assert.ok(SLOW_MS >= 500 && SLOW_MS <= 3000, 'slow is a second or so alone');
});

test('the verdict: caught by the first part that fails, the parts after it never run; a survivor has run every part once', () => {
    const parts = partsOf('src/x.js', { suites: SUITES, readers: READERS, soloMs: SOLO });
    const ran = [];
    const failsOn = (t) => (tests) => { ran.push(tests); return tests.includes(t) ? FAIL : PASS; };
    assert.deepEqual(gradeParts(parts, failsOn('tests/d.test.mjs')), { outcome: CAUGHT, by: PARTS[0] });
    assert.equal(ran.length, 1, 'REGRESSION: a part after the one that failed still runs');
    ran.length = 0;
    assert.deepEqual(gradeParts(parts, failsOn('tests/e.test.mjs')), { outcome: CAUGHT, by: PARTS[2] }, 'a test only the rest holds still catches it');
    assert.equal(ran.length, 3);
    ran.length = 0;
    assert.deepEqual(gradeParts(parts, failsOn('tests/none.test.mjs')), { outcome: SURVIVED, by: null });
    assert.deepEqual(ran.flat().sort(), [...SUITES].sort(), 'REGRESSION: a survivor is graded on part of SUITES');
});

test('HUNG: a run past the mutant\'s time is its own outcome, never CAUGHT; the parts share one time; nothing after it runs', () => {
    const parts = partsOf('src/x.js', { suites: SUITES, readers: READERS, soloMs: SOLO });
    const ran = [];
    const answers = (...outs) => (tests, left) => { ran.push(left); return outs[ran.length - 1]; };
    assert.deepEqual(gradeParts(parts, answers(HUNG)), { outcome: HUNG, by: PARTS[0] }, 'REGRESSION: a hung run read as caught');
    assert.equal(ran.length, 1, 'nothing runs after a hang');
    ran.length = 0;
    assert.deepEqual(gradeParts(parts, answers(PASS, HUNG)), { outcome: HUNG, by: PARTS[1] });
    ran.length = 0;
    assert.deepEqual(gradeParts(parts, answers(UNENDED)), { outcome: UNENDED, by: PARTS[0] }, 'a tree not seen to end is said as such: the runners stop');
    ran.length = 0;
    assert.deepEqual(gradeParts(parts, answers(true)), { outcome: UNENDED, by: PARTS[0] }, 'REGRESSION: an answer of the old shape (true) read as caught');
    ran.length = 0;
    assert.deepEqual(gradeParts(parts, answers(undefined)), { outcome: UNENDED, by: PARTS[0] }, 'no answer read is no grade');
    // One time for all the parts: each run is handed what is left of it, and a part the time ran out before is HUNG unrun.
    let clock = 0;
    ran.length = 0;
    const slow = (tests, left) => { ran.push(left); clock += 400; return PASS; };
    assert.deepEqual(gradeParts(parts, slow, { limitMs: 1000, now: () => clock }), { outcome: SURVIVED, by: null });
    assert.deepEqual(ran, [1000, 600, 200], 'REGRESSION: each part given the whole time — three parts could take three times it');
    clock = 0;
    ran.length = 0;
    assert.deepEqual(gradeParts(parts, slow, { limitMs: 700, now: () => clock }), { outcome: HUNG, by: PARTS[2] }, 'the time ran out before the last part');
    assert.deepEqual(ran, [700, 300], 'REGRESSION: a part run with no time left');
    assert.deepEqual(gradeParts([], slow, { limitMs: 1 }), { outcome: SURVIVED, by: null });
    assert.ok(HANG_MS >= 5 * 60 * 1000 && HANG_MS <= 20 * 60 * 1000, 'minutes, many times a whole SUITES run (10-20 s)');
});

test('a run reads only the exit code, bounded, with no shell and no output kept; the baseline\'s output is read whole', () => {
    const calls = [];
    const statusOf = { 'tests/red.test.mjs': 1, 'tests/hang.test.mjs': HUNG_EXIT, 'tests/unended.test.mjs': UNENDED_EXIT, 'tests/odd.test.mjs': 3 };
    const spawn = (cmd, args, opts) => {
        calls.push({ cmd, args, opts });
        const t = args.at(-1);
        if (t === 'tests/gone.test.mjs') return { status: null, signal: 'SIGTERM', error: Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' }), stdout: '', stderr: '' };
        if (t === 'tests/big.test.mjs') return { status: null, error: Object.assign(new Error('too much'), { code: 'ENOBUFS' }), stdout: 'x', stderr: '' };
        return { status: statusOf[t] ?? 0, stdout: t === 'tests/red.test.mjs' ? 'not ok 1 - red\n' : 'ok\n', stderr: '' };
    };
    assert.equal(runSuites(['tests/a.test.mjs', 'tests/b.test.mjs'], 5000, { spawn }), PASS);
    assert.equal(runSuites(['tests/red.test.mjs'], 5000, { spawn }), FAIL);
    assert.equal(runSuites(['tests/hang.test.mjs'], 5000, { spawn }), HUNG, 'REGRESSION: a hung run read as a failed test — CAUGHT');
    assert.equal(runSuites(['tests/unended.test.mjs'], 5000, { spawn }), UNENDED);
    assert.equal(runSuites(['tests/odd.test.mjs'], 5000, { spawn }), FAIL, 'any other code a failed test');
    assert.equal(runSuites(['tests/gone.test.mjs'], 5000, { spawn }), UNENDED, 'the backstop ran out: nothing known of what is left');
    assert.equal(calls[0].cmd, process.execPath, 'node itself — REGRESSION: a shell, whose command line stops at 8,191 characters on Windows');
    assert.deepEqual(calls[0].args, [BOUNDED, '5000', '--test', 'tests/a.test.mjs', 'tests/b.test.mjs'], 'REGRESSION: a run with no time limit — through the watchdog, its limit first');
    assert.deepEqual(boundedArgs(['t'], 1.2), [BOUNDED, '2', '--test', 't'], 'a whole ms, never 0');
    assert.deepEqual(boundedArgs(['t'], 0), [BOUNDED, '1', '--test', 't']);
    assert.equal(calls[0].opts.stdio, 'ignore', 'REGRESSION: output kept in a buffer that, overrun, reads as CAUGHT');
    assert.ok(!('maxBuffer' in calls[0].opts) && !('shell' in calls[0].opts));
    assert.equal(calls[0].opts.timeout, 5000 + KILL_WAIT_MS + BACKSTOP_SLACK_MS, 'the backstop past the watchdog\'s own limit and its wait for the kill');
    assert.ok(calls.every((c) => c.opts.env && !('NODE_TEST_CONTEXT' in c.opts.env)), 'REGRESSION: a run under a test runner\'s context exits 0 over a failure');
    assert.deepEqual(runEnv({ A: '1', NODE_TEST_CONTEXT: 'child-v8' }), { A: '1' });
    assert.equal(runSuites(['tests/a.test.mjs'], undefined, { spawn }), PASS);
    assert.equal(calls.at(-1).args[1], String(HANG_MS), 'the mutant\'s time when none is named');
    assert.deepEqual(runSuitesOut(['tests/a.test.mjs'], 5000, { spawn }), { red: false, outcome: PASS, out: 'ok\n' });
    assert.deepEqual(runSuitesOut(['tests/red.test.mjs'], 5000, { spawn }), { red: true, outcome: FAIL, out: 'not ok 1 - red\n' });
    assert.equal(calls.at(-1).opts.stdio, 'pipe');
    assert.ok(calls.at(-1).opts.maxBuffer >= 64 * 1024 * 1024, 'the baseline keeps its whole output (execSync\'s default is 1 MB)');
    const hung = runSuitesOut(['tests/hang.test.mjs'], 120000, { spawn });
    assert.equal(hung.red, true, 'REGRESSION: a baseline that hung read green');
    assert.equal(hung.outcome, HUNG);
    assert.match(hung.out, /did not finish in 2 min — HUNG/);
    assert.deepEqual(runSuitesOut(['tests/big.test.mjs'], 5000, { spawn }), { red: true, outcome: FAIL, out: 'x\n(output past 64 MB)' });
    for (const [r, o] of [[{ status: 0 }, PASS], [{ status: 1 }, FAIL], [{ status: 2 }, FAIL], [{ status: HUNG_EXIT }, HUNG], [{ status: UNENDED_EXIT }, UNENDED],
        [{ status: null }, UNENDED], [{ status: 0, error: new Error('x') }, UNENDED], [undefined, UNENDED]]) assert.equal(outcomeOf(r), o, JSON.stringify(r));
});

test('the baseline alone: each suite run by itself, timed, the red ones named, the hung ones said', () => {
    let clock = 0;
    const calls = [];
    const run = (tests) => {
        calls.push(tests);
        clock += tests[0] === 'tests/b.test.mjs' ? 1500 : 10;
        return { 'tests/c.test.mjs': FAIL, 'tests/d.test.mjs': HUNG, 'tests/e.test.mjs': UNENDED }[tests[0]] ?? PASS;
    };
    const { soloMs, red, hung } = soloBaseline(SUITES, { run, now: () => clock });
    assert.deepEqual(calls, SUITES.map((t) => [t]), 'REGRESSION: a suite proven green in company, not alone');
    assert.deepEqual(red, ['tests/c.test.mjs', 'tests/d.test.mjs', 'tests/e.test.mjs'], 'REGRESSION: a suite that hung alone read green');
    assert.deepEqual(hung, ['tests/d.test.mjs', 'tests/e.test.mjs']);
    assert.equal(soloMs.size, SUITES.length);
    assert.equal(soloMs.get('tests/b.test.mjs'), 1500);
    assert.equal(soloMs.get('tests/a.test.mjs'), 10);
});

test('a file\'s readers: the SUITES tests that read, import or run it (scripts/_scope.mjs filesOf); a repo file by its exact name', () => {
    const tree = {
        'tests/a.test.mjs': "import { f } from '../src/x.js';\n",
        'tests/b.test.mjs': "const s = read('src/y.js');\n",
        'src/x.js': "import { g } from './y.js';\n",
        'src/y.js': 'export const g = 1;\n',
    };
    const readers = readersOf(['tests/a.test.mjs', 'tests/b.test.mjs'], { isFile: (p) => p in tree, read: (p) => tree[p] });
    assert.deepEqual([...readers.get('src/x.js')], ['tests/a.test.mjs']);
    assert.deepEqual([...readers.get('src/y.js')].sort(), ['tests/a.test.mjs', 'tests/b.test.mjs'], 'what the import imports, and what a test reads');
    assert.equal(repoIsFile('scripts/_likely.mjs'), true);
    assert.equal(repoIsFile('scripts/_LIKELY.mjs'), false, 'REGRESSION: Windows\' case-blind disk names a file by another case');
    assert.equal(repoIsFile('scripts'), false, 'a folder is no file');
});

test('a real run: node over the files named, its exit code read — a passing file green, a failing one red, the baseline\'s words kept', () => {
    const dir = mkdtempSync(join(tmpdir(), 'likely-'));
    try {
        const pass = join(dir, 'pass.test.mjs'), fail = join(dir, 'fail.test.mjs');
        writeFileSync(pass, "import { test } from 'node:test';\ntest('passes', () => {});\n");
        writeFileSync(fail, "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('fails on purpose', () => { assert.equal(1, 2); });\n");
        assert.equal(runSuites([pass]), PASS);
        assert.equal(runSuites([fail]), FAIL);
        assert.equal(runSuites([pass, fail]), FAIL, 'REGRESSION: a file named is not run');
        const out = runSuitesOut([fail]);
        assert.equal(out.red, true);
        assert.match(out.out, /fails on purpose/, 'the red baseline\'s words, to name the failing test');
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

// A test that never ends: its own process kept alive by a live handle, and a process of its own under it (a server a
// suite starts, say) — each writes its pid, and runs until it is ended. On Windows that process is started `detached`:
// libuv ends an attached child along with its parent (a job object), so only a detached one tells a watchdog that ends
// the whole tree (taskkill /T) from one that ends node --test alone, or answers before it ends anything (the review,
// measured: attached, both left nothing running; detached, the one without /T left it). Elsewhere it stays in the group.
const HANGS = (pids) => [
    "import { test } from 'node:test';",
    "import { appendFileSync } from 'node:fs';",
    "import { spawn } from 'node:child_process';",
    `const PIDS = ${JSON.stringify(pids)};`,
    "test('never answers', async () => {",
    "    const kid = spawn(process.execPath, ['-e', \"require('fs').appendFileSync(\" + JSON.stringify(PIDS) + \", process.pid + '\\\\n'); setInterval(() => {}, 1000);\"], { stdio: 'ignore', detached: process.platform === 'win32' });",
    "    appendFileSync(PIDS, process.pid + '\\n');",
    "    setInterval(() => {}, 1000);",
    "    await new Promise(() => {});",
    "    kid.kill();",
    "});",
    '',
].join('\n');
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const pidsIn = (file) => (existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(Number) : []);
const ended = (pids) => pids.every((p) => !alive(p));
// Whatever a run left (a harness mutant of scripts/_bounded.mjs can stop it ending the tree), ended before the test ends.
const sweep = (file) => { for (const p of pidsIn(file)) if (alive(p)) { try { process.kill(p); } catch { /* gone */ } } };

test('a real hang: HUNG at its time, the whole process tree ended before the run returns — the test\'s process and the one under it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'likely-hang-'));
    try {
        const pids = join(dir, 'pids.txt');
        const hang = join(dir, 'hang.test.mjs');
        writeFileSync(hang, HANGS(pids));
        const t0 = process.hrtime.bigint();
        assert.equal(runSuites([hang], 3000), HUNG, 'REGRESSION: a hung run read as caught, or never returned');
        const ms = Number(process.hrtime.bigint() - t0) / 1e6;
        assert.ok(ms >= 2900, `ended at its time, not before (${Math.round(ms)} ms)`);
        const seen = pidsIn(pids);
        assert.equal(seen.length, 2, `both processes started and said so: ${seen}`);
        assert.ok(ended(seen), `REGRESSION: a process of the hung run still running when the run returned — a mutant would come off under it (${seen.filter(alive)})`);
        const out = runSuitesOut([hang], 3000);
        assert.equal(out.red, true, 'a baseline that hangs is red');
        assert.equal(out.outcome, HUNG);
        assert.match(out.out, /\(the run did not finish in 3 s — HUNG\)/);
        assert.ok(ended(pidsIn(pids)), 'the baseline\'s hung tree ended too');
    } finally { sweep(join(dir, 'pids.txt')); rmSync(dir, { recursive: true, force: true }); }
});

test('a real hang under a mutant: the file is put back only after the run\'s processes are gone, and the verdict is HUNG', () => {
    const dir = mkdtempSync(join(tmpdir(), 'likely-mutant-'));
    try {
        const pids = join(dir, 'pids.txt');
        const target = join(dir, 'target.js');
        const hang = join(dir, 'hang.test.mjs');
        writeFileSync(target, 'export const x = 1;\n');
        writeFileSync(hang, HANGS(pids));
        let aliveAtRestore = null;
        const verdict = withMutant(target, 'export const x = 2;\n', () => {
            const v = gradeParts([{ name: PARTS[0], tests: [hang] }, { name: PARTS[2], tests: [hang] }], runSuites, { limitMs: 3000 });
            aliveAtRestore = pidsIn(pids).filter(alive);
            return v;
        });
        assert.deepEqual(verdict, { outcome: HUNG, by: PARTS[0] }, 'REGRESSION: HUNG counted CAUGHT, or the next part run with no time left');
        assert.deepEqual(aliveAtRestore, [], 'REGRESSION: the mutant came off while the hung run\'s processes still ran');
        assert.equal(pidsIn(pids).length, 2);
        assert.equal(readFileSync(target, 'utf8'), 'export const x = 1;\n', 'the file put back');
    } finally { sweep(join(dir, 'pids.txt')); rmSync(dir, { recursive: true, force: true }); }
});

test('the watchdog (scripts/_bounded.mjs): node\'s own exit is 0 or 1, 124 and 125 its own; the tree ended by taskkill /T on Windows, by its group elsewhere; no answer is 125, never 1', async () => {
    assert.equal(exitOf(0), 0);
    for (const c of [1, 2, 124, 125, null]) assert.equal(exitOf(c), 1, `node's ${c} is a failed test — never read as hung`);
    assert.equal(HUNG_EXIT, 124);
    assert.equal(UNENDED_EXIT, 125);
    const runs = [];
    assert.equal(endTree(4242, { platform: 'win32', run: (cmd, args, opts) => { runs.push({ cmd, args, opts }); return { status: 0 }; } }), true);
    assert.deepEqual(runs[0].cmd, 'taskkill');
    assert.deepEqual(runs[0].args, ['/pid', '4242', '/T', '/F'], 'REGRESSION: node --test ended alone — a process started detached under it left running');
    assert.equal(endTree(4242, { platform: 'win32', run: () => ({ status: 128 }) }), false);
    const kills = [];
    assert.equal(endTree(4242, { platform: 'linux', kill: (pid, sig) => kills.push([pid, sig]) }), true);
    assert.deepEqual(kills, [[-4242, 'SIGKILL']], 'the process group, never the pid alone');
    assert.equal(endTree(4242, { platform: 'linux', kill: () => { throw new Error('ESRCH'); } }), false);
    // A tree not seen to end in its wait reads 125: the end asked does nothing here, then the real one ends it — in a
    // finally, so a mutant that fails the assert leaves no child holding this file open (the review: it hung the run).
    let child = null;
    try {
        const code = await runBounded(200, ['-e', 'setInterval(() => {}, 1000)'], { killWaitMs: 300, end: () => true, onChild: (c) => { child = c; } });
        assert.equal(code, UNENDED_EXIT, 'REGRESSION: a run whose tree was not seen to end read as hung — the mutant would come off under it');
    } finally {
        if (child && child.exitCode === null && child.signalCode === null) { const gone = new Promise((r) => child.once('exit', r)); endTree(child.pid); await gone; }
    }
    assert.equal(await runBounded(60000, ['-e', 'process.exit(3)']), 1, 'node\'s 3 a failed test');
    assert.equal(await runBounded(60000, ['-e', '']), 0);
    // node that never started: no test ran — 125, never the 1 a failed test is (the review).
    assert.equal(await runBounded(60000, [], { node: join(tmpdir(), 'no-such-node-here.exe') }), UNENDED_EXIT, 'REGRESSION: a run that never started graded CAUGHT');
    // Called wrongly: 125.
    const usage = spawnSync(process.execPath, [BOUNDED, 'soon', '-e', ''], { stdio: 'ignore' });
    assert.equal(usage.status, UNENDED_EXIT, 'REGRESSION: a watchdog called wrongly read as a failed test');
    assert.equal(outcomeOf(usage), UNENDED);
});

test('the watchdog stopped (Ctrl-C, SIGTERM): node\'s tree ended first, and 125 — a stopped run is no answer, never CAUGHT', () => {
    // A process of its own: the stop is emitted in it, as the terminal's Ctrl-C reaches it, and it exits.
    const script = [
        `import { runBounded } from ${JSON.stringify(pathToFileURL(BOUNDED).href)};`,
        "runBounded(60000, ['-e', 'setInterval(() => {}, 1000)'], { onChild: (c) => { console.log(c.pid); c.once('spawn', () => setImmediate(() => process.emit('SIGINT'))); } })",
        '    .then((code) => process.exit(code));',
    ].join('\n');
    const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8', timeout: 60000 });
    const pid = Number(r.stdout.trim());
    try {
        assert.equal(r.status, UNENDED_EXIT, `REGRESSION: a stopped watchdog read as a failed test — the mutant graded CAUGHT (${r.status} ${r.stderr})`);
        assert.equal(outcomeOf(r), UNENDED);
        assert.ok(pid > 0 && !alive(pid), 'node\'s tree ended before the watchdog went');
    } finally { if (pid > 0 && alive(pid)) process.kill(pid); }
});

// A runner's code as lines, trimmed, comments left out (scripts/mutate-import.mjs: the runner after its entries, which
// quote runner lines; its imports from its head).
const runnerOf = (p) => {
    const s = read(p);
    const tail = p === 'scripts/mutate-import.mjs' ? s.slice(s.indexOf('\n];\n')) : s;
    const head = p === 'scripts/mutate-import.mjs' ? s.slice(0, s.indexOf('const mutations = [')) : s;
    const lines = (t) => t.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//'));
    return { head: lines(head), code: lines(tail) };
};
const GRADE = (call) => [
    'const verdict = withMutant(file, mutantOf(original, from, to), () => {',
    `const v = gradeParts(partsOf(${call}), runSuites);`,
    'if (v.outcome === CAUGHT) caughtBy[v.by]++;',
    'return v;',
    '});',
];
// After each mutant: its outcome said, a survivor counted, a hang named, an UNENDED tree the end of the run.
const AFTER = [
    'console.log(`${verdict.outcome}  ${name}`);',
    'if (verdict.outcome === SURVIVED) survived++;',
    'if (Date.now() - begun >= LONG_MS) long.push(`${name}  (${timeWords(Date.now() - begun)}, ${file})`);',
    "if (verdict.outcome === HUNG || verdict.outcome === UNENDED) hung.push(`${name}  (${verdict.outcome}, in the ${verdict.by})`);",
    'if (verdict.outcome === UNENDED) {',
];
const LAST = [
    "if (long.length) console.log(`${long.length} took ${timeWords(LONG_MS)} or more — on a loaded machine such a one reads HUNG:\\n  ${long.join('\\n  ')}`);",
    "if (hung.length) console.log(`${hung.length} HUNG — past ${HANG_MS / 60000} min, never counted caught; each its own commit's to fix:\\n  ${hung.join('\\n  ')}`);",
    'process.exit(survived || hung.length ? 1 : 0);',
];

test('mutate-import.mjs (every entry): the baseline together, then alone, then "green", then the readers, before the first mutant; each mutant graded by its parts alone', () => {
    const { head, code } = runnerOf('scripts/mutate-import.mjs');
    assert.ok(head.includes("import { readersOf, partsOf, gradeParts, runSuites, runSuitesOut, soloBaseline, repoIsFile, timeWords, PARTS, CAUGHT, SURVIVED, HUNG, UNENDED, HANG_MS, LONG_MS } from './_likely.mjs';"));
    inOrder(code, [
        "const SUITE_LIST = SUITES.split(' ');",
        'const baseline = runSuitesOut(SUITE_LIST);',
        'if (baseline.red) {',
        'process.exit(1);',
        'const solo = soloBaseline(SUITE_LIST);',
        'if (solo.red.length) {',
        'process.exit(1);',
        "console.log('Baseline: green.');",
        "const READERS = readersOf(SUITE_LIST, { isFile: repoIsFile, read });",
        'armRestoreOnExit();   // no exit path leaves a mutant on disk (§0.102)',
        'const caughtBy = Object.fromEntries(PARTS.map((p) => [p, 0]));',
        'for (const [name, file, from, to] of mutations) {',
        ...GRADE('file, { suites: SUITE_LIST, readers: READERS, soloMs: solo.soloMs }'),
        ...AFTER,
        'process.exit(1);',
        'console.log(`\\n${mutations.length - survived - hung.length}/${mutations.length} mutations caught.`);',
        "console.log(`Caught by: ${PARTS.map((p) => `${caughtBy[p]} the ${p}`).join(' · ')}.`);",
        ...LAST,
    ], 'mutate-import.mjs');
    together(code, GRADE('file, { suites: SUITE_LIST, readers: READERS, soloMs: solo.soloMs }'), 'mutate-import.mjs: the mutant\'s verdict is its parts\' — REGRESSION: graded again on SUITES whole');
    together(code, AFTER, 'mutate-import.mjs: each outcome said and counted — REGRESSION: a hang counted caught, or left unnamed');
    together(code, LAST, 'mutate-import.mjs: a hang named, and the run red — REGRESSION: a run with a hang exits 0');
    assert.ok(code.includes('const hung = [];'));
    assert.equal(code.filter((l) => l === "console.log('Baseline: green.');").length, 1, '"Baseline: green." once, after both baselines');
    assert.ok(!code.some((l) => /\bexecSync\b/.test(l)), 'REGRESSION: a mutant run through a shell, its output kept');
});

test('mutate-scope.mjs (a batch\'s): the same order — the baseline together and alone, "green", the readers, then each mutant by its parts alone', () => {
    const { code } = runnerOf('scripts/mutate-scope.mjs');
    assert.ok(code.includes("import { readersOf, partsOf, gradeParts, runSuites, runSuitesOut, soloBaseline, repoIsFile as isFile, timeWords, PARTS, CAUGHT, SURVIVED, HUNG, UNENDED, HANG_MS, LONG_MS } from './_likely.mjs';"));
    inOrder(code, [
        'const baseline = runSuitesOut(suites);',
        'if (baseline.red) {',
        'process.exit(1);',
        'const solo = soloBaseline(suites);',
        'if (solo.red.length) {',
        'process.exit(1);',
        "console.log('Baseline: green.');",
        'const readers = readersOf(suites, { isFile, read });',
        'armRestoreOnExit();',
        'const caughtBy = Object.fromEntries(PARTS.map((p) => [p, 0]));',
        'for (const [name, file, from, to] of scope.entries) {',
        ...GRADE('file, { suites, readers, soloMs: solo.soloMs }'),
        ...AFTER,
        'process.exit(1);',
        'const caught = scope.entries.length - survived - hung.length;',
        "console.log(`Caught by: ${PARTS.map((p) => `${caughtBy[p]} the ${p}`).join(' · ')}.`);",
        ...LAST,
    ], 'mutate-scope.mjs');
    together(code, GRADE('file, { suites, readers, soloMs: solo.soloMs }'), 'mutate-scope.mjs: the mutant\'s verdict is its parts\'');
    together(code, AFTER, 'mutate-scope.mjs: each outcome said and counted');
    together(code, LAST, 'mutate-scope.mjs: a hang named, and the run red');
    assert.ok(code.includes('const hung = [];'));
    assert.equal(code.filter((l) => l === "console.log('Baseline: green.');").length, 1, '"Baseline: green." once, after both baselines');
    assert.ok(!code.some((l) => /\bexecSync\b/.test(l)), 'REGRESSION: a mutant run through a shell, its output kept');
    const likely = runnerOf('scripts/_likely.mjs').code;
    assert.ok(!likely.some((l) => /\bexecSync\b/.test(l)), 'REGRESSION: _likely.mjs runs node through a shell');
    assert.ok(!likely.some((l) => /\bexecFileSync\b/.test(l)), 'REGRESSION: _likely.mjs runs node with no time limit');
});

test('the suites: this file is graded by the harness', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/mutate-likely.test.mjs'), 'SUITES runs this file');
});
