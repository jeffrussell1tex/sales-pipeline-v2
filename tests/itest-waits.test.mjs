// tests/itest-waits.test.mjs
//
// An integration suite that waits on the database waits by a time bound, never by a count of tries (state §0.313).
//
// WHY: §0.285's lock test (tests/integration/dispatch-race.itest.mjs) held a job's row and asked the database up to 400
// times whether the office's save waited on it. On CI, 30 Nov (the §0.312 push), none of the 400 saw it — about 8 s — and
// the integration job went red with the other 935 green; the re-run of the job was green, and locally it passed twice
// that day. Why is an open question: the job's log shows only that none of the 400 saw the save waiting. Either way a
// count of tries is a time that depends on the pooler and the connection. The wait still ends the moment the database
// answers; only its limit is a deadline, and the lock test now says, on a failure, how many checks over how long and
// what the save answered.
//
// THE GUARD: a source scan (§18b23) of every *.itest.mjs for a counted wait — a loop that runs at most a number of times
// (a literal or an ALL_CAPS constant bound, `<` or `<=`, either side of an `&&`; a `for (let x = 0; …) {`, or a `while`
// that counts in its head) and stops on something (an `&&` in its head, or a `break` or `return` in its body), whose body
// awaits anything. A loop of rounds with no stop of its own is none. A counted loop that is no wait on the database is
// named in ALLOWED with its reason. The scan is RUN below on each shape. Not read (its limits): a camelCase or member
// bound, a count starting other than 0, a `var` counter, a body with no braces, a count kept in the body or counting
// down, a `do … while` — none is a wait on the database in the suites today.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const DIR = new URL('../tests/integration/', import.meta.url);
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// Counted loops that are no wait on the database, each with its reason.
const ALLOWED = new Map([
    ['lead-intake.itest.mjs', ['for (let i = 0; i < 40; i++) {\n        last = await post(TA, { firstName: `Burst ${i}`, email: `burst${i}@example.com` });\n        if (last.statusCode === 429) break;\n    }', 'a burst of 40 submissions that stops at the rate limit\'s 429: it counts requests sent, not a wait on what the database shows']],
]);

// The body of a loop whose `{` ends at `from`: read to its own closing brace.
const bodyFrom = (src, from) => {
    let depth = 1, i = from;
    while (i < src.length && depth) { const c = src[i++]; if (c === '{') depth++; else if (c === '}') depth--; }
    return { body: src.slice(from, i - 1), end: i };
};
const BOUND = String.raw`(?:\d+|[A-Z_][A-Z0-9_]*)`;
export function countedWaits(src) {
    const out = [];
    const heads = [
        // for (let i = 0; <cond with i < N or i <= N>; ...) {
        ...[...src.matchAll(/for \(let (\w+) = 0;([^;]*);[^)]*\)\s*\{/g)].filter((m) => new RegExp(String.raw`\b${m[1]}\s*<=?\s*${BOUND}\b`).test(m[2])).map((m) => ({ m, cond: m[2] })),
        // while (<cond with n++ < N, ++n <= N>) {
        ...[...src.matchAll(/while \(([^{]*)\)\s*\{/g)].filter((m) => new RegExp(String.raw`(\w+\+\+|\+\+\w+)\s*<=?\s*${BOUND}\b`).test(m[1])).map((m) => ({ m, cond: m[1] })),
    ];
    for (const { m, cond } of heads) {
        const { body, end } = bodyFrom(src, m.index + m[0].length);
        const stops = /&&/.test(cond) || /\b(break|return)\b/.test(body);
        if (stops && /\bawait\b/.test(body)) out.push({ at: src.slice(0, m.index).split('\n').length, text: src.slice(m.index, end) });
    }
    return out.sort((a, b) => a.at - b.at);
}

test('RUN: the scan finds a counted wait in each shape, and passes a deadline, rounds and a loop that awaits nothing', () => {
    const q = 'const { rows } = await holder.query(`select 1`);';
    const found = (s) => countedWaits(s).length;
    // Each shape of a counted wait (the review, §0.313).
    for (const [name, s] of [
        ['the old loop', `for (let i = 0; i < 400 && !waiting; i++) { ${q} waiting = rows[0].n; }`],
        ['through a helper', 'for (let i = 0; i < 400 && !done; i++) { done = (await jobOf(id)).status === \'x\'; }'],
        ['a break', `for (let i = 0; i < 400; i++) { ${q} if (rows[0].n) break; }`],
        ['a return', `for (let i = 0; i < 400; i++) { ${q} if (rows[0].n) return; }`],
        ['the condition first', `for (let i = 0; !waiting && i < 400; i++) { ${q} }`],
        ['a named bound', `for (let i = 0; i < MAX_TRIES && !waiting; i++) { ${q} }`],
        ['<=', `for (let i = 0; i <= 400 && !waiting; i++) { ${q} }`],
        ['a counting while', `while (!waiting && n++ < 400) { ${q} }`],
        ['a while counted first', `while (++n <= 400 && !waiting) { ${q} }`],
        ['a query not named', 'for (let i = 0; i < 9 && !seen; i++) { if (x) { y(); } seen = (await c.query(`select 1`)).rows.length; }'],
    ]) assert.equal(found(s), 1, name);
    // None of this.
    for (const [name, s] of [
        ['a deadline', `const until = Date.now() + 60000;\nwhile (!waiting && Date.now() < until) { ${q} }`],
        ['rounds of a race (spiff-double.itest.mjs)', 'for (let i = 0; i < 4; i++) { await clear(); const pairs = (await db.select().from(t)).map((c) => c.id); }'],
        ['a counted loop that awaits nothing', 'for (let i = 0; i < 3 && ok; i++) { rows.push(i); }'],
        ['a seeding loop', 'for (let i = 0; i < 12; i++) await db.insert(t).values({ id: i });'],
    ]) assert.equal(found(s), 0, name);
    // A loop's body is read to its own end: a query after it is not its.
    assert.equal(found('for (let i = 0; i < 3 && ok; i++) { rows.push(i); }\nawait db.select().from(t);'), 0, 'REGRESSION (§0.313 review): the body read past its brace');
    assert.equal(found('for (let i = 0; i < 3 && ok; i++) { if (a) { b(); } }\nfor (let j = 0; j < 2; j++) { await c(); }'), 0, 'nested braces, then another loop of rounds');
});

test('THE GUARD (§0.313): no integration suite waits on the database by a count of tries', () => {
    const suites = readdirSync(DIR).filter((f) => f.endsWith('.itest.mjs')).sort();
    assert.ok(suites.length >= 116, `the suites, found ${suites.length}`);
    const found = suites.flatMap((f) => countedWaits(readFileSync(new URL(f, DIR), 'utf8').replace(/\r\n/g, '\n'))
        .filter((w) => !(ALLOWED.has(f) && w.text === ALLOWED.get(f)[0])).map((w) => `${f}:${w.at}`));
    assert.deepEqual(found, [], 'REGRESSION (§0.313): a wait on the database bounded by a count of tries — bound it by a deadline, or name it in ALLOWED with its reason');
    // Each loop named is there, as named (a named one that changed is asked again).
    for (const [f, [text]] of ALLOWED) assert.ok(read('../tests/integration/' + f).includes(text), `${f}: the loop ALLOWED names is gone or changed`);
});

test('§0.285\'s lock test waits by a deadline, leaves the moment the database or the save answers, and says what it saw', () => {
    const s = read('../tests/integration/dispatch-race.itest.mjs');
    for (const x of [
        '        pending.then(() => { settled = true; }, () => { settled = true; });\n',
        '        const until = Date.now() + 60000;\n        while (!waiting && !settled && Date.now() < until) {\n',
        'const { rows } = await holder.query(`select count(*) filter (where pg_backend_pid() = any(pg_blocking_pids(pid)))::int as n,',   // beside it, what it saw of the save (§0.439)
        "filter (where pid <> pg_backend_pid() and query like 'with \"replaced\" as%') as saves from pg_stat_activity`);",
        '            waiting = rows[0].n;\n            seen = rows[0].saves || seen;\n            polls++;\n        }\n        waited = Date.now() - began;\n        await holder.query(\'commit\');\n',
        "    assert.ok(waiting > 0, `the save reached the lock (the database shows it waiting) — ${polls} checks over ${waited} ms; the save answered ${res.statusCode}: ${String(res.body).slice(0, 300)}; office saves the database showed: ${JSON.stringify(seen)}`);",
    ]) assert.ok(s.includes(x), x);
});

test('the suites: this file is graded by the harness', () => {
    const suites = read('../scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/itest-waits.test.mjs'), 'SUITES runs this file');
});
