// The harness, scoped to a batch (Jeff, 27 Oct 2026: "each batch gets the stale check, its own entries, every older
// entry on the files it changed and every entry caught by a test file it edited; the full run before each prod ship").
// The rules are scripts/_scope.mjs's (tests/mutate-scope.test.mjs runs them); each mutant goes on and comes off as the
// full harness's do (scripts/mutate-import.mjs, through scripts/_mutant.mjs), against SUITES — its likely tests first, the
// rest only if they pass (scripts/_likely.mjs) — after a green baseline, together and each suite alone.
//
// 1. The stale check: every entry's anchor parsed against this tree — none may be missing, and each must be its file's
//    only match, the batch's own and every older one (the harness mutates the first: a batch that writes an older
//    entry's anchor again, a comment too, moves that mutant off its line — state §0.255).
// 2. The scope: the batch's own entries (any not at the base exactly — new, renamed, re-anchored or a new mutant),
//    every entry on a file the batch changed, and every entry on a file a SUITES test it edited reads, imports or runs.
// 3. The baseline, then each entry in scope: CAUGHT / SURVIVED / HUNG, and the count. A mutant has HANG_MS for all its
//    runs (scripts/_likely.mjs); one past it reads HUNG — never caught — and the run exits non-zero naming each; one
//    whose test processes were not seen to end (UNENDED) stops the run, its mutant taken off first.
//
// Run from a COPY of the repo when `netlify dev` is up in the repo (its HMR chases the rewrites); a copy has no .git, so
// name the repo for git's answers:
//   node scripts/mutate-scope.mjs [--base <rev>] [--git <repo dir>] [--list]
// --base: what the batch is measured from (default HEAD — an uncommitted batch); --list: print the scope, run nothing.
import { readFileSync } from 'fs';
import { execFileSync } from 'child_process';
import { armRestoreOnExit, withMutant } from './_mutant.mjs';
import { readersOf, partsOf, gradeParts, runSuites, runSuitesOut, soloBaseline, repoIsFile as isFile, timeWords, PARTS, CAUGHT, SURVIVED, HUNG, UNENDED, HANG_MS, LONG_MS } from './_likely.mjs';
import { parseHarness, staleCheck, staleWords, mutantOf, filesOf, scopeOf, normal } from './_scope.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const BASE = arg('--base', 'HEAD');
const GIT = arg('--git', '.');
const LIST = process.argv.includes('--list');
const git = (...a) => execFileSync('git', ['-C', GIT, ...a], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });

const H = 'scripts/mutate-import.mjs';
const { suites, mutations } = parseHarness(readFileSync(H, 'utf8'));
const base = parseHarness(git('show', `${BASE}:${H}`)).mutations;
const changedFiles = [...new Set([
    ...git('diff', '--name-only', BASE).split('\n'),
    ...git('ls-files', '--others', '--exclude-standard').split('\n'),
].map((p) => normal(p.trim())).filter(Boolean))];
const read = (p) => readFileSync(p, 'utf8');
const editedTests = changedFiles.filter((f) => suites.includes(f));
const scope = scopeOf({ mutations, base, changedFiles, editedTests, testFiles: (t) => filesOf(t, { isFile, read }) });

// 1. The stale check, over every entry.
const { stale, notUnique } = staleCheck(mutations, { isFile, read });
console.log(`Base ${BASE}; ${changedFiles.length} files changed; ${editedTests.length} SUITES test(s) edited: ${editedTests.join(', ') || 'none'}`);
console.log(`Stale check: ${mutations.length} entries; ${stale.length} stale; ${notUnique.length} not their file's only match`);
for (const line of staleWords({ stale, notUnique })) console.log(line);
console.log(`Scope: ${scope.entries.length} entries — ${scope.own} the batch's own, ${scope.changed} on files it changed, ${scope.tested} on the ${scope.testedFiles.size} files its edited tests read, import or run`);
if (LIST) {
    for (const m of scope.entries) console.log(`  [${scope.why.get(m).join(',')}]  ${m[0]}  (${m[1]})`);
    process.exit(stale.length || notUnique.length ? 1 : 0);
}
if (stale.length || notUnique.length) { console.log('Repoint those before grading anything.'); process.exit(1); }

// 2–3. The baseline, then the scope.
console.log(`Baseline: running the ${suites.length} suites unmutated...`);
const baseline = runSuitesOut(suites);
if (baseline.red) {
    console.error('\nBASELINE IS RED — refusing to run mutations.\n');
    const fails = baseline.out.split(/\r?\n/).filter((l) => /^(not ok|✖|# fail)/.test(l.trim()));
    console.error(fails.length ? fails.join('\n') : baseline.out.slice(-2000));
    if (baseline.outcome === HUNG || baseline.outcome === UNENDED) console.error(`The suites did not finish unmutated in ${HANG_MS / 60000} min (${baseline.outcome}) — a test hangs with no mutant on.`);
    process.exit(1);
}
// Each suite alone too, timed — a mutant runs its likely tests first (scripts/_likely.mjs).
const solo = soloBaseline(suites);
if (solo.red.length) {
    console.error(`\nBASELINE IS RED ALONE — refusing to run mutations. Green together, red alone:\n${solo.red.map((t) => (solo.hung.includes(t) ? `${t} (did not finish in ${HANG_MS / 60000} min)` : t)).join('\n')}`);
    process.exit(1);
}
console.log('Baseline: green.');
console.log(`Baseline: each of the ${solo.soloMs.size} suites green alone too.`);
console.log(`Each mutant has ${HANG_MS / 60000} min for its runs; one past it reads HUNG, never caught, and the run exits non-zero.\n`);
const readers = readersOf(suites, { isFile, read });
armRestoreOnExit();
let survived = 0;
const hung = [];
const long = [];
const caughtBy = Object.fromEntries(PARTS.map((p) => [p, 0]));
for (const [name, file, from, to] of scope.entries) {
    const original = readFileSync(file, 'utf8');
    const begun = Date.now();
    const verdict = withMutant(file, mutantOf(original, from, to), () => {
        const v = gradeParts(partsOf(file, { suites, readers, soloMs: solo.soloMs }), runSuites);
        if (v.outcome === CAUGHT) caughtBy[v.by]++;
        return v;
    });
    console.log(`${verdict.outcome}  ${name}`);
    if (verdict.outcome === SURVIVED) survived++;
    if (Date.now() - begun >= LONG_MS) long.push(`${name}  (${timeWords(Date.now() - begun)}, ${file})`);
    if (verdict.outcome === HUNG || verdict.outcome === UNENDED) hung.push(`${name}  (${verdict.outcome}, in the ${verdict.by})`);
    if (verdict.outcome === UNENDED) {
        console.error(`\nSTOPPED at "${name}": its run gave no answer to grade — its processes were not seen to end after its time ran out, or the run was stopped, could not be started or could not be read. Its mutant is off the disk (git status says); look for node processes still running before running again.`);
        console.error(`Hung so far (${hung.length}):\n  ${hung.join('\n  ')}`);
        process.exit(1);
    }
}
const caught = scope.entries.length - survived - hung.length;
console.log(`\n${caught}/${scope.entries.length} mutations caught (scoped: ${scope.own} own, ${scope.changed} changed-file, ${scope.tested} edited-test; 0 stale of ${mutations.length}).`);
console.log(`Caught by: ${PARTS.map((p) => `${caughtBy[p]} the ${p}`).join(' · ')}.`);
if (long.length) console.log(`${long.length} took ${timeWords(LONG_MS)} or more — on a loaded machine such a one reads HUNG:\n  ${long.join('\n  ')}`);
if (hung.length) console.log(`${hung.length} HUNG — past ${HANG_MS / 60000} min, never counted caught; each its own commit's to fix:\n  ${hung.join('\n  ')}`);
process.exit(survived || hung.length ? 1 : 0);
