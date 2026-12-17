// date-local.test.mjs — the local-calendar date contract.
//
// isoLocal is about to have roughly two dozen callers across tasks, pipeline,
// calendar and modals. It replaces `toISOString().split('T')[0]`, which converts
// to UTC before truncating and therefore returns a date the user is not looking
// at: tomorrow's all evening west of Greenwich, yesterday's all morning east of it.
//
// A NOTE ON WHAT A TEST HERE CAN ACTUALLY SEE
// -------------------------------------------
// At UTC, isoLocal and toISOString return identical strings -- they are the same
// function there. So a suite that only asserts on OUTPUT passes just as happily
// with the bug restored, on any UTC machine. Verified: reverting isoLocal to
// toISOString was caught in Chicago and Tokyo and SURVIVED at UTC.
//
// Two things close that hole. A source assertion that this module contains no
// toISOString at all, which holds in every zone. And `inTimezone` below, which
// spawns a child process with TZ set so the suite can exercise a zone other than
// the runner's. The child reports the zone it actually adopted; if the platform
// ignored TZ the test skips with a reason rather than passing vacuously.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { isoLocal, todayLocal, parseLocalDate, toLocalDay, calendarDays, daysSince, inDaysWords, shortDayLabel } from '../src/utils/dateLocal.js';
import { activityHealth } from '../src/utils/dealHealth.js';

const MODULE_URL = new URL('../src/utils/dateLocal.js', import.meta.url).href;

// Ask a CHILD process, in a chosen timezone, what isoLocal returns for a fixed
// local wall-clock time. Node fixes its zone at startup, so a child is the only
// way to exercise a zone other than the runner's -- and without it this suite runs
// green on a UTC machine while proving nothing, because at UTC isoLocal and
// toISOString are genuinely the same function.
function inTimezone(tz, localParts) {
    const [y, mo, d, h, mi, s] = localParts;
    const script = `
import { isoLocal } from ${JSON.stringify(MODULE_URL)};
const d = new Date(${y}, ${mo}, ${d}, ${h}, ${mi}, ${s});
console.log(JSON.stringify({
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    isoLocal: isoLocal(d),
    toISOString: d.toISOString().split('T')[0],
}));`;
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        env: { ...process.env, TZ: tz },
        encoding: 'utf8',
    });
    return JSON.parse(out.trim().split('\n').pop());
}

test('a date is formatted from its LOCAL fields', () => {
    const d = new Date(2026, 7, 18, 14, 30); // 18 Aug 2026, local
    assert.equal(isoLocal(d), '2026-08-18');
});

test('months and days are zero-padded, and the month is 1-based', () => {
    assert.equal(isoLocal(new Date(2026, 0, 5, 12)), '2026-01-05');   // Jan, not 00
    assert.equal(isoLocal(new Date(2026, 11, 31, 12)), '2026-12-31'); // Dec, not 13
    assert.equal(isoLocal(new Date(2026, 8, 9, 12)), '2026-09-09');
});

test('one second past local midnight is still that day', () => {
    // Catches the UTC conversion in every zone AHEAD of UTC: local 00:00 there is
    // the previous afternoon in UTC, so toISOString returns yesterday.
    const d = new Date(2026, 7, 18, 0, 0, 1);
    assert.equal(isoLocal(d), '2026-08-18');
});

test('one second before local midnight is still that day', () => {
    // Catches every zone BEHIND UTC: local 23:59 there is already tomorrow in UTC.
    // This is the case that made todayStr roll over at 7pm Central.
    const d = new Date(2026, 7, 18, 23, 59, 59);
    assert.equal(isoLocal(d), '2026-08-18');
});

test('REGRESSION: a range ending 1ms before local midnight does not spill into the next day', () => {
    // HomeTab built its previous-week window as `new Date(weekStart)` with
    // setMilliseconds(-1) — Saturday 23:59:59.999 local. Under toISOString that
    // landed on Sunday in EVERY zone tested, so "last week" ran
    // [lastSunday .. thisSunday] inclusive, counted today twice, and skewed the
    // week-over-week delta. The two strings must differ.
    const weekStart = new Date(2026, 7, 16, 0, 0, 0, 0); // Sunday, local midnight
    const prevWeekEnd = new Date(weekStart);
    prevWeekEnd.setMilliseconds(-1);

    assert.equal(isoLocal(weekStart), '2026-08-16');
    assert.equal(isoLocal(prevWeekEnd), '2026-08-15');
    assert.notEqual(
        isoLocal(prevWeekEnd),
        isoLocal(weekStart),
        'the previous-week window must not include the current week',
    );
});

test('year boundaries do not roll the year', () => {
    assert.equal(isoLocal(new Date(2026, 11, 31, 23, 59, 59)), '2026-12-31');
    assert.equal(isoLocal(new Date(2027, 0, 1, 0, 0, 1)), '2027-01-01');
});

test('a leap day is a real date', () => {
    assert.equal(isoLocal(new Date(2028, 1, 29, 12)), '2028-02-29');
});

test('todayLocal agrees with isoLocal on the current date', () => {
    // Compared against a fresh Date rather than a frozen one: if the two ever
    // disagree, todayLocal has stopped going through isoLocal.
    assert.equal(todayLocal(), isoLocal(new Date()));
    assert.match(todayLocal(), /^\d{4}-\d{2}-\d{2}$/);
});

test('the module contains no toISOString — that is the call it exists to replace', () => {
    // Deterministic in every timezone, unlike the behavioural cases below: at UTC
    // isoLocal and toISOString return identical strings, so no assertion on OUTPUT
    // can tell them apart there. This one reads the source instead, which is why
    // reverting either function to toISOString fails on any machine rather than
    // only on machines that happen to sit off the meridian.
    const src = readFileSync(new URL('../src/utils/dateLocal.js', import.meta.url), 'utf8');
    const code = src
        .split('\n')
        .filter(line => !line.trim().startsWith('//'))
        .join('\n');
    assert.ok(
        !code.includes('toISOString'),
        'dateLocal.js must build date strings from local fields, never via UTC',
    );
});

test('a zone BEHIND UTC does not roll into tomorrow late at night', (t) => {
    // Chicago is UTC-5: local 23:59 is already 04:59 the next day in UTC, which is
    // what made todayStr flip to tomorrow every evening.
    const r = inTimezone('America/Chicago', [2026, 7, 18, 23, 59, 59]);
    if (!r.tz.includes('Chicago')) {
        t.skip(`child did not adopt TZ (reported ${r.tz}) — cannot test other zones here`);
        return;
    }
    assert.equal(r.isoLocal, '2026-08-18');
    assert.equal(r.toISOString, '2026-08-19', 'the old behaviour, kept here as the contrast');
});

test('a zone AHEAD of UTC does not fall back to yesterday in the morning', (t) => {
    // Tokyo is UTC+9: local 00:00 is 15:00 the PREVIOUS day in UTC.
    const r = inTimezone('Asia/Tokyo', [2026, 7, 18, 0, 0, 1]);
    if (!r.tz.includes('Tokyo')) {
        t.skip(`child did not adopt TZ (reported ${r.tz}) — cannot test other zones here`);
        return;
    }
    assert.equal(r.isoLocal, '2026-08-18');
    assert.equal(r.toISOString, '2026-08-17', 'the old behaviour, kept here as the contrast');
});

test('the output is always exactly ten characters, so string comparison is safe', () => {
    // Callers compare these with >= and <= against stored date strings. A
    // single-digit month would sort wrongly and the failure would be silent.
    for (const d of [
        new Date(2026, 0, 1, 12),
        new Date(2026, 8, 9, 12),
        new Date(2026, 11, 31, 12),
    ]) {
        assert.equal(isoLocal(d).length, 10);
    }
});

// ── THE READ SIDE (0.60) ─────────────────────────────────────

test('a bare day is read at LOCAL noon, never UTC midnight', () => {
    const d = parseLocalDate('2026-09-01');
    assert.equal(d.getFullYear(), 2026);
    assert.equal(d.getMonth(), 8);
    assert.equal(d.getDate(), 1);
    assert.equal(d.getHours(), 12, 'UTC midnight reads as the previous evening west of Greenwich');
});

test('REGRESSION: a full timestamp is read as-is, not noon-appended into NaN', () => {
    // createdAt arrives as an ISO instant. `+ "T12:00:00"` on it built an Invalid
    // Date and every age rendered "NaNyr" (0.59). The audit counted the shape at
    // ~140 sites; this is the one function that must never repeat it.
    const d = parseLocalDate('2026-08-18T14:30:00.000Z');
    assert.ok(d instanceof Date);
    assert.equal(d.getTime(), Date.UTC(2026, 7, 18, 14, 30));
});

test('parseLocalDate returns null, never an Invalid Date', () => {
    for (const v of [null, undefined, '', '   ', 'not a date', 'NaNyr']) {
        assert.equal(parseLocalDate(v), null, `${JSON.stringify(v)} must be null`);
    }
    assert.equal(parseLocalDate(new Date('garbage')), null);
});

test('a valid Date instance passes through unchanged', () => {
    const d = new Date(2026, 7, 18, 9, 0);
    assert.equal(parseLocalDate(d), d);
});

test('toLocalDay keeps an ISO day and strips a date-time suffix on the FILE\'s day', () => {
    assert.equal(toLocalDay('2026-09-15'), '2026-09-15');
    assert.equal(toLocalDay('2026-9-5'), '2026-09-05');
    assert.equal(toLocalDay('2026-09-15 00:00:00'), '2026-09-15', 'Excel datetime export');
    // Decoded by hand, so the day is the one written, whatever zone the runner is in.
    assert.equal(toLocalDay('2026-09-15T23:30:00Z'), '2026-09-15');
});

test('toLocalDay reads a US numeric date', () => {
    assert.equal(toLocalDay('9/15/2026'), '2026-09-15');
    assert.equal(toLocalDay('09/15/2026'), '2026-09-15');
    assert.equal(toLocalDay('9-15-2026'), '2026-09-15');
    assert.equal(toLocalDay('9/15/2026 0:00'), '2026-09-15', 'Excel m/d/yyyy h:mm');
});

test('REGRESSION: an impossible date is refused, not rolled into the next month', () => {
    // `new Date('2/30/2026')` is March 2nd. A CSV typo must not become a real day.
    assert.equal(toLocalDay('2/30/2026'), null);
    assert.equal(toLocalDay('2026-02-30'), null);
    assert.equal(toLocalDay('13/01/2026'), null, 'd/m/yyyy is not a US date; refused rather than guessed');
});

test('toLocalDay falls back to the engine parser for written-out dates', () => {
    assert.equal(toLocalDay('September 15, 2026'), '2026-09-15');
    assert.equal(toLocalDay('15 Sep 2026'), '2026-09-15');
});

test('toLocalDay refuses what is not a date', () => {
    for (const v of [null, undefined, '', '   ', 'TBD', 'Q3', '46000']) {
        assert.equal(toLocalDay(v), null, `${JSON.stringify(v)} must be null`);
    }
});

test('REGRESSION: a cell with no year is refused, not filled in as 2001', () => {
    // The engine parser answers "Sept 15" with 2001-09-15 -- a real-looking day
    // that is wrong by a quarter century. Found while making the importer refuse
    // unreadable cells (0.64): these would have sailed past the refusal.
    for (const v of ['Sept 15', 'Sep 15', 'Oct 1', '9/15', 'September 15']) {
        assert.equal(toLocalDay(v), null, `${JSON.stringify(v)} carries no year`);
    }
});

test('a written-out date with a four-digit year still reads', () => {
    assert.equal(toLocalDay('Sept 15, 2026'), '2026-09-15');
    assert.equal(toLocalDay('15-Sep-2026'), '2026-09-15');
    assert.equal(toLocalDay('2026/09/15'), '2026-09-15');
});

test('a two-digit US year is this century, decoded by hand', () => {
    // Excel's default short date is m/d/yy. The engine read it as 2026 too, but
    // the engine is now behind a four-digit-year gate, so the shape is decoded
    // explicitly and pinned.
    assert.equal(toLocalDay('9/15/26'), '2026-09-15');
    assert.equal(toLocalDay('09/15/26 0:00'), '2026-09-15');
    assert.equal(toLocalDay('2/30/26'), null, 'impossible day is still impossible');
});

// ── THE SWEEP IS PINNED (0.60) ───────────────────────────────
// The isoLocal batch fixed 4 of 29 sites and listed the other 24 in a handoff
// that was later overwritten; the list was lost and the two sites it named as
// worst stayed live for weeks. This scan is the list that cannot be lost: every
// remaining `toISOString().split('T')[0]` / `.slice(0,10)` under src/ must be
// one of the named exceptions -- an instant, not a wall-calendar day.
// Every spelling of the cut (§0.338's review): split on 'T' or "T", slice, substr or substring to 10, after
// toISOString or toJSON, optional-chained or not.
// A split on 'T' however its first part is taken ([0], shift(), destructured), and a cut to the year, month or day
// (§0.338's second review: a month key `slice(0, 7)` is a UTC month).
const CUT_TO_DAY = /(?:split\(\s*['"]T['"]\s*\)|slice\(\s*0\s*,\s*(?:4|7|10)\s*\)|substr(?:ing)?\(\s*0\s*,\s*(?:4|7|10)\s*\))/;
const UTC_DAY = new RegExp(String.raw`to(?:ISOString|JSON)\(\)\s*\??\.\s*` + CUT_TO_DAY.source);
const ALLOWED_FILES = [
    /[\\/]stageClock\.js$/,   // backdate(): a deliberate UTC round trip on a UTC-parsed day
    /[\\/]dateLocal\.js$/,    // the header quotes the shape it replaces
];
// The five export file names (Accounts, Contacts, Audit, Users, Pipelines) were named here as exceptions until
// state §0.242 (Q6 — Jeff, 10 Nov: "Your local day"): each is now named by the member's day (todayLocal), so no
// line is excepted. A new one is a wall-calendar day like any other.
const ALLOWED_LINES = [];
const walk = (dir, out = []) => {
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p, out);
        else if (/\.(jsx?|mjs)$/.test(name)) out.push(p);
    }
    return out;
};

test('every remaining UTC-truncated day in src/ is a named exception', () => {
    const srcDir = fileURLToPath(new URL('../src/', import.meta.url));
    const offenders = [];
    for (const file of walk(srcDir)) {
        if (ALLOWED_FILES.some(re => re.test(file))) continue;
        readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, i) => {
            if (UTC_DAY.test(line) && !ALLOWED_LINES.some(re => re.test(line))) {
                offenders.push(`${file.slice(srcDir.length)}:${i + 1}`);
            }
        });
    }
    assert.deepEqual(offenders, [],
        'a wall-calendar day built via UTC -- use isoLocal/todayLocal (dateLocal.js):\n  ' + offenders.join('\n  '));
});

test('the scan still sees the shape it guards (a scan that matches nothing proves nothing)', () => {
    assert.ok(UTC_DAY.test("const today = new Date().toISOString().split('T')[0];"));
    assert.ok(UTC_DAY.test("priorFrom = prior.toISOString().slice(0,10);"));
    assert.ok(UTC_DAY.test("d.toISOString().slice(0, 10)"));
    assert.ok(UTC_DAY.test("d.toISOString().substring(0, 10)") && UTC_DAY.test('d.toJSON()?.split("T")[0]'), 'every spelling (§0.338)');
    assert.ok(!UTC_DAY.test("createdAt: new Date().toISOString()"), 'an instant is not the shape');
    assert.ok(!UTC_DAY.test("d.toISOString().slice(0, 16)"), 'a minute is not a day');
});

test('the five export file names are the member\'s day (state §0.242, Q6)', () => {
    const at = (file) => readFileSync(fileURLToPath(new URL('../' + file, import.meta.url)), 'utf8');
    assert.ok(at('src/Tabs/AccountsTab.jsx').includes('exportToCSV(`accounts-${todayLocal()}.csv`'));
    assert.ok(at('src/Tabs/ContactsTab.jsx').includes('exportToCSV(`contacts-${todayLocal()}.csv`'));
    assert.ok(at('src/Tabs/settings/audit/AuditDetail.jsx').includes('a.download = `accelerep-audit-${todayLocal()}.${ext}`;'));
    // Moved pin (§0.332): CSV alone (Jeff, 4 Dec: "CSV only").
    assert.ok(at('src/Tabs/settings/people/UsersDetail.jsx').includes('a.download = `accelerep-users-${todayLocal()}.csv`;'));
    assert.ok(at('src/Tabs/settings/salesProcess/PipelinesDetail.jsx').includes('a.download = `accelerep-pipelines-${todayLocal()}.json`;'));
});

// ── A DAY SHOWN FOR AN INSTANT IS THE MEMBER'S DAY (§0.242) ──
// Guide §18b125 rule 4. Three shapes the UTC_DAY scan above cannot see, each of which
// printed a day one out west of Greenwich every evening (or all day):
//   INSTANT_SLICE -- the first ten (or the 5th-10th) characters of an instant's string,
//     `createdAt.slice(0,10)`, `(q.updatedAt || q.createdAt || '').slice(5, 10)`,
//     `String(d.at || '').slice(0, 10)`, `dateTime.split('T')[0]`: the UTC day. Read it
//     with dayOf (reportPeriod.js), which takes an instant on the local clock.
//   DAY_AS_UTC -- a stored day handed whole to `new Date(...)` and printed with toLocale*:
//     UTC midnight, the evening before west of Greenwich, so every row read the day
//     before. Read it with parseLocalDate (local noon).
//   UTC_ZONE -- `timeZone: 'UTC'` inside a toLocale* call: a member's clock is never UTC.
// Not scanned (fixed by hand, 0.242): a noon appended to a value that may be an instant
// (`x + 'T12:00:00'` where x is createdDate || createdAt) -- not reliably one shape.
// The chain before the slice may be `||` or `??` (the review: `(a.createdAt ?? '').slice(0, 10)` slipped past), and an
// instant spliced into a template string and sliced is the same thing (TEMPLATE_SLICE).
// Each `||` / `??` segment is owned by one repeat (no whitespace two parts can share): a long chain is read in
// linear time — the lazy form backtracked exponentially (§0.338's second review: 18 terms, a minute).
const INSTANT_SLICE = /\.(?:[A-Za-z_$][\w$]*At|at|timestamp|dateTime)\b\s*(?:(?:\|\||\?\?)[^)|?]*)*(\)?)\s*\??\.\s*(?:slice\(\s*[05]\s*,\s*10\s*\)|substring\(\s*0\s*,\s*10\s*\)|split\(\s*['"]T['"]\s*\)\s*\[\s*0\s*\])/g;
const TEMPLATE_SLICE = /`\$\{[^}`]*\.(?:[A-Za-z_$][\w$]*At|at|timestamp|dateTime)\b[^}`]*\}`\s*\??\.\s*(?:slice\(\s*[05]\s*,\s*10\s*\)|substring\(\s*0\s*,\s*10\s*\)|split\(\s*['"]T['"]\s*\)\s*\[\s*0\s*\])/;
// A word before a group that is no call: the group's own value is sliced (the review: `return (q.updatedAt || '')
// .slice(0, 10)` passed as though `return` were a function giving a day).
const NOT_A_CALL = new Set(['return', 'await', 'typeof', 'void', 'case', 'in', 'of', 'new', 'delete', 'throw', 'yield', 'else', 'do', 'instanceof']);
const DAY_AS_UTC = /new Date\(\s*[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*\??\.(?:date|[a-z][\w$]*Date)\s*\)\s*\??\.\s*toLocale\w*\(/;
const UTC_ZONE = /toLocale\w*\([^)]*timeZone\s*:\s*['"]UTC['"]/;

// An instant sliced -- unless the slice reads a call's answer that is already a day
// (`dayOf(q.updatedAt || q.createdAt).slice(5, 10)`): a group closed before the slice counts
// when nothing opens it, or String(...) does (the instant as text still).
function isInstantSlice(line) {
    if (TEMPLATE_SLICE.test(line)) return true;
    for (const m of line.matchAll(INSTANT_SLICE)) {
        if (!m[1]) return true;
        let i = m.index + m[0].indexOf(')') - 1, depth = 0;
        for (; i >= 0; i--) {
            if (line[i] === ')') depth++;
            else if (line[i] === '(') { if (depth === 0) break; depth--; }
        }
        const opener = /([A-Za-z_$][\w$]*)\s*$/.exec(line.slice(0, Math.max(0, i)));
        if (!opener || opener[1] === 'String' || NOT_A_CALL.has(opener[1])) return true;
    }
    return false;
}
const isDayAsUtc = (line) => DAY_AS_UTC.test(line);
const isUtcZone = (line) => UTC_ZONE.test(line);

// The seven calendar sites read an Outlook or Google event's start the same way: `dateTime`
// as the provider sends it -- Graph's default is UTC with no Prefer header and no isAllDay
// read, so the day it names awaits a live check of an Outlook connection (the Outlook
// question, OPEN_ITEMS). Named, with their count, until that is answered.
const OUTLOOK = 'the Outlook question, OPEN_ITEMS';
const INSTANT_SLICE_EXCEPTIONS = [
    { file: /[\\/]App\.jsx$/, line: /const eventDate = ev\.start\?\.date \|\| \(ev\.start\?\.dateTime \? ev\.start\.dateTime\.split\('T'\)\[0\] : /, count: 1, why: OUTLOOK },
    { file: /[\\/]MeetingPrepPanel\.jsx$/, line: /const evDate = ev\.start\?\.date \|\| \(ev\.start\?\.dateTime \? ev\.start\.dateTime\.split\('T'\)\[0\] : ''\);/, count: 1, why: OUTLOOK },
    { file: /[\\/]HomeTab\.jsx$/, line: /^\s*const d = ev\.start\?\.date \|\| ev\.start\?\.dateTime\?\.split\('T'\)\[0\];$/, count: 3, why: OUTLOOK },
    { file: /[\\/]TasksTab\.jsx$/, line: /const d = ev\.start\?\.date \|\| ev\.start\?\.dateTime\?\.split\('T'\)\[0\]; return d === calDayStr;/, count: 1, why: OUTLOOK },
    { file: /[\\/]TasksTab\.jsx$/, line: /const evd = ev\.start\?\.date \|\| ev\.start\?\.dateTime\?\.split\('T'\)\[0\]; return evd === ds;/, count: 1, why: OUTLOOK },
];

test('a day shown for an instant in src/ is the member\'s day: the three scans, each exception named', () => {
    const srcDir = fileURLToPath(new URL('../src/', import.meta.url));
    const offenders = [];
    const used = new Map();
    for (const file of walk(srcDir)) {
        readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, i) => {
            if (line.trim().startsWith('//')) return;
            const where = `${file.slice(srcDir.length)}:${i + 1}`;
            if (isInstantSlice(line)) {
                const x = INSTANT_SLICE_EXCEPTIONS.find(x => x.file.test(file) && x.line.test(line));
                if (x) used.set(x, (used.get(x) || 0) + 1);
                else offenders.push(`${where} (an instant sliced to its UTC day -- dayOf)`);
            }
            if (isDayAsUtc(line)) offenders.push(`${where} (a stored day read as UTC midnight -- parseLocalDate)`);
            if (isUtcZone(line)) offenders.push(`${where} (timeZone 'UTC' on a member's screen)`);
        });
    }
    assert.deepEqual(offenders, [], 'a day shown for an instant, or a stored day read as UTC:\n  ' + offenders.join('\n  '));
    // Each exception names exactly the lines it was named for -- one gone is dropped, one more is a new site.
    for (const x of INSTANT_SLICE_EXCEPTIONS) assert.equal(used.get(x) || 0, x.count, `${x.file} ${x.line}: ${x.count} line(s), ${x.why}`);
});

test('the three scans still see the shapes they guard (a scan that matches nothing proves nothing)', () => {
    // Each label site the 0.242 batch replaced, as it stood.
    assert.ok(isInstantSlice("<div style={{ fontSize: 9.5 }}>{(q.updatedAt || q.createdAt || '').slice(5, 10)}</div>"), 'QuotesTab version timeline');
    assert.ok(isInstantSlice("{d.by || '—'} · {String(d.at || '').slice(0, 10) || '—'}</div>"), 'QuotesTab approvals');
    assert.ok(isInstantSlice("{selectedAccount.createdAt && <> &nbsp;·&nbsp; Customer since {selectedAccount.createdAt.slice(0,10)}</>}"), 'ReportsTab account');
    assert.ok(isInstantSlice("First touch {selectedContact.createdAt.slice(0,10)}</>}"), 'ReportsTab contact');
    assert.ok(isInstantSlice("const day = it.when.split('T')[0]; const at = row.timestamp.substring(0, 10);"), 'substring on a timestamp');
    assert.ok(isInstantSlice("const d = ev.start?.date || ev.start?.dateTime?.split('T')[0];"), 'a calendar dateTime');
    // The review's misses (10 Nov): a keyword before the group, `??`, a template string.
    assert.ok(isInstantSlice("    return (q.updatedAt || q.createdAt || '').slice(0, 10);"), 'REGRESSION: a keyword read as a call');
    assert.ok(isInstantSlice("x = await (a.createdAt || '').slice(0,10)"), 'await is no call');
    assert.ok(isInstantSlice("{(a.createdAt ?? '').slice(0, 10)}"), 'REGRESSION: ?? let through');
    assert.ok(isInstantSlice("String(d.at ?? '').slice(0, 10)"), '?? inside String');
    assert.ok(isInstantSlice("{`${a.createdAt}`.slice(0, 10)}"), 'REGRESSION: a template string let through');
    assert.ok(isDayAsUtc("const date = e.date ? new Date(e.date).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}) : '—';"), 'ReportsTab history PDF');
    assert.ok(isDayAsUtc("{new Date(job.scheduledDate).toLocaleDateString('en-US', { month: 'short' })}"), 'a scheduled day');
    assert.ok(isUtcZone("return 'yesterday, ' + d.toLocaleTimeString('en-US', { hour:'2-digit', minute:'2-digit', timeZone:'UTC' });"), 'BackupDetail');
    assert.ok(isUtcZone("x.toLocaleDateString('en-US', { timeZone: \"UTC\" })"));
    // What they must not take: a day read through dayOf or parseLocalDate, a stored day sliced, an
    // instant printed whole, a day read at noon, a zone other than UTC.
    assert.ok(!isInstantSlice("{dayOf(q.updatedAt || q.createdAt).slice(5, 10)}"), 'dayOf answers a day');
    assert.ok(!isInstantSlice("{dayOf(d.at) || '—'}"));
    assert.ok(!isInstantSlice("const close = (o.forecastedCloseDate || '').slice(0, 10);"), 'a stored day is not an instant');
    assert.ok(!isInstantSlice("createdAt: new Date().toISOString(),"));
    assert.ok(!isInstantSlice("const fmt = row.format.slice(0, 10);"), 'a word ending "at" is not the member');
    assert.ok(!isDayAsUtc("parseLocalDate(e.date)?.toLocaleDateString('en-US',{month:'short'}) || '—'"));
    assert.ok(!isDayAsUtc("new Date(t.dueDate + 'T12:00:00').toLocaleDateString()"), 'a day at noon');
    assert.ok(!isDayAsUtc("new Date(q.createdAt).toLocaleDateString()"), 'an instant printed on the local clock');
    assert.ok(!isDayAsUtc("new Date(a.date) > new Date(latest.date)"), 'two days compared alike is no label');
    assert.ok(!isUtcZone("d.toLocaleTimeString('en-US', { hour:'2-digit', minute:'2-digit' })"));
    assert.ok(!isUtcZone("d.toLocaleString('en-US', { timeZone: tz })"));
});

test('the 0.242 label sites read the member\'s day, each keeping its look (Q5)', () => {
    const at = (file) => readFileSync(fileURLToPath(new URL('../' + file, import.meta.url)), 'utf8');
    const quotes = at('src/Tabs/QuotesTab.jsx');
    assert.ok(quotes.includes("import { dayOf } from '../utils/reportPeriod';"));
    assert.ok(quotes.includes("{dayOf(q.updatedAt || q.createdAt).slice(5, 10)}</div>"), 'the version timeline: mm-dd');
    assert.ok(quotes.includes("{d.by || '—'} · {dayOf(d.at) || '—'}</div>"), 'the approvals: yyyy-mm-dd');
    const reports = at('src/Tabs/ReportsTab.jsx');
    assert.ok(reports.includes('Customer since {dayOf(selectedAccount.createdAt)}</>'));
    assert.ok(reports.includes('First touch {dayOf(selectedContact.createdAt)}</>'));
    assert.ok(reports.includes("const date = parseLocalDate(e.date)?.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}) || '—';"), 'the history PDF');
    // Unguarded by the scans (a noon appended to a createdAt instant read "Invalid Date"): pinned here.
    assert.ok(reports.includes("const openedLabel = parseLocalDate(openedRaw)?.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}) || null;"), 'the deal\'s opened day');
    assert.ok(!reports.includes("new Date(openedRaw+'T12:00:00')"), 'REGRESSION: noon appended to an instant');
    assert.ok(!/\bbyRep3\b|\brepActRows3\b/.test(reports), 'the dead rep summary is gone');
    assert.ok(!/\bgroupByDay\b/.test(at('src/Tabs/TasksTab.jsx')), 'the dead groupByDay is gone');
    const dispatch = at('src/Tabs/DispatchTab.jsx');
    assert.ok(dispatch.includes('const d = fromYmd(j.scheduledDate);'), '"hours this week" reads the job\'s day at local midnight');
    assert.ok(!dispatch.includes('new Date(j.scheduledDate)'), 'REGRESSION: a scheduled day read as UTC midnight');
});

test('America/Chicago: dayOf reads an evening instant as that evening\'s day; the UTC slice read tomorrow', (t) => {
    const script = `
import { dayOf } from ${JSON.stringify(new URL('../src/utils/reportPeriod.js', import.meta.url).href)};
import { parseLocalDate } from ${JSON.stringify(MODULE_URL)};
const evening = '2026-11-11T02:30:00.000Z';            // 20:30 on 10 Nov in Chicago
console.log(JSON.stringify({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone, out: {
    day: dayOf(evening), slice: evening.slice(0, 10), md: dayOf(evening).slice(5, 10),
    stored: parseLocalDate('2026-11-10').getDate(), utcMidnight: new Date('2026-11-10').getDate(),
} }));`;
    const r = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, TZ: 'America/Chicago' }, encoding: 'utf8' }).trim().split('\n').pop());
    if (!r.tz.includes('Chicago')) { t.skip(`child did not adopt TZ (reported ${r.tz})`); return; }
    assert.equal(r.out.day, '2026-11-10', 'the member\'s day');
    assert.equal(r.out.slice, '2026-11-11', 'the old slice: tomorrow -- the contrast');
    assert.equal(r.out.md, '11-10');
    assert.equal(r.out.stored, 10, 'a stored day at local noon is that day');
    assert.equal(r.out.utcMidnight, 9, 'new Date(day) is the evening before -- the contrast');
});

// ── COUNTING DAYS (0.240) ────────────────────────────────────
// Every day count a member sees was `Math.floor((now - new Date(day + 'T12:00:00')) /
// 86400000)`: measured from the day's NOON, so before noon a deal moved today read -1
// ("-1d ago") and every count ran one low all morning. calendarDays/daysSince count
// wall-calendar days. The cases below run in a child process per zone (Node fixes its
// zone at startup), with the "now" built from the child's own local wall clock, so the
// morning case is the same morning in every zone.

function countsIn(tz, exprs) {
    const script = `
import { calendarDays, daysSince, parseLocalDate, timelineBucket } from ${JSON.stringify(MODULE_URL)};
const out = {};
${Object.entries(exprs).map(([k, e]) => `out[${JSON.stringify(k)}] = (${e});`).join('\n')}
console.log(JSON.stringify({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone, out }));`;
    const res = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        env: { ...process.env, TZ: tz },
        encoding: 'utf8',
    });
    return JSON.parse(res.trim().split('\n').pop());
}

// The same morning and afternoon, on each child's own wall clock: 10 Nov 2026.
const AT_9 = 'new Date(2026, 10, 10, 9, 0)';
const AT_15 = 'new Date(2026, 10, 10, 15, 0)';
const OLD = (day, now) => `Math.floor((${now} - new Date('${day}' + 'T12:00:00')) / 86400000)`;

for (const [tz, marker] of [['America/Chicago', 'Chicago'], ['Asia/Tokyo', 'Tokyo'], ['UTC', 'UTC']]) {
    test(`${tz}: today is 0 and yesterday is 1, morning and afternoon`, (t) => {
        const r = countsIn(tz, {
            today9: `daysSince('2026-11-10', ${AT_9})`,
            today15: `daysSince('2026-11-10', ${AT_15})`,
            yest9: `daysSince('2026-11-09', ${AT_9})`,
            yest15: `daysSince('2026-11-09', ${AT_15})`,
            week9: `daysSince('2026-11-03', ${AT_9})`,
            oldToday9: OLD('2026-11-10', AT_9),
            oldYest9: OLD('2026-11-09', AT_9),
        });
        if (!r.tz.includes(marker)) {
            t.skip(`child did not adopt TZ (reported ${r.tz}) — cannot test other zones here`);
            return;
        }
        assert.equal(r.out.today9, 0, 'a day read at 09:00 on the day itself is today');
        assert.equal(r.out.today15, 0);
        assert.equal(r.out.yest9, 1, 'yesterday at 09:00 is one day, not zero');
        assert.equal(r.out.yest15, 1);
        assert.equal(r.out.week9, 7);
        // The old shape, kept as the contrast: -1 and 0 before noon.
        assert.equal(r.out.oldToday9, -1, 'the old count read -1 before noon');
        assert.equal(r.out.oldYest9, 0, 'the old count read yesterday as 0 before noon');
    });

    test(`${tz}: an instant counts as the LOCAL day it falls on`, (t) => {
        const r = countsIn(tz, {
            // 03:00 UTC on 10 Nov: 21:00 on the 9th in Chicago, noon on the 10th in Tokyo.
            utc3am: `daysSince('2026-11-10T03:00:00Z', ${AT_15})`,
            date: `daysSince(new Date(2026, 10, 9, 23, 59), ${AT_9})`,
            epoch: `daysSince(new Date(2026, 10, 8, 1, 0).getTime(), ${AT_9})`,
            nowSide: `calendarDays(${AT_9}, '2026-11-12')`,
        });
        if (!r.tz.includes(marker)) {
            t.skip(`child did not adopt TZ (reported ${r.tz}) — cannot test other zones here`);
            return;
        }
        assert.equal(r.out.utc3am, tz === 'America/Chicago' ? 1 : 0);
        assert.equal(r.out.date, 1, 'a Date is its local calendar day, however late in it');
        assert.equal(r.out.epoch, 2, 'an epoch number is an instant too');
        assert.equal(r.out.nowSide, 2, 'the countdown from an instant to a bare day');
    });
}

test('America/Chicago: a clock change never moves the count', (t) => {
    const r = countsIn('America/Chicago', {
        // 8 Mar 2026 is spring-forward in the US (a 23-hour day), 1 Nov 2026 fall-back.
        spring: `calendarDays('2026-03-07', '2026-03-09')`,
        fall: `calendarDays('2026-10-31', '2026-11-02')`,
        springInstants: `calendarDays(new Date(2026, 2, 8, 0, 30), new Date(2026, 2, 9, 0, 30))`,
        weekAcross: `calendarDays(parseLocalDate('2026-03-05'), parseLocalDate('2026-03-12'))`,
        oldWeekAcross: `Math.floor((parseLocalDate('2026-03-12') - parseLocalDate('2026-03-05')) / 86400000)`,
    });
    if (!r.tz.includes('Chicago')) {
        t.skip(`child did not adopt TZ (reported ${r.tz}) — cannot test other zones here`);
        return;
    }
    assert.equal(r.out.spring, 2);
    assert.equal(r.out.fall, 2);
    assert.equal(r.out.springInstants, 1, '23 hours apart, one calendar day');
    assert.equal(r.out.weekAcross, 7, 'a week across spring-forward is 7 days');
    assert.equal(r.out.oldWeekAcross, 6, 'the old floor read it 6 -- the contrast (ReportsTab stage average)');
});

test('calendarDays is signed; daysSince never reads below 0', () => {
    assert.equal(calendarDays('2026-11-10', '2026-11-11'), 1, 'tomorrow');
    assert.equal(calendarDays('2026-11-11', '2026-11-10'), -1, 'a day after "to" is negative');
    assert.equal(calendarDays('2026-11-10', '2026-11-10'), 0);
    assert.equal(daysSince('2026-11-11', '2026-11-10'), 0, 'a future day reads as today');
    assert.equal(daysSince('2026-11-01', '2026-11-10'), 9);
    assert.equal(calendarDays('2026-12-31', '2027-01-01'), 1, 'across a year');
    assert.equal(calendarDays('2028-02-28', '2028-03-01'), 2, 'across a leap day');
    assert.equal(calendarDays('2026-02-28', '2026-03-01'), 1);
});

test('daysSince counts to today by default', () => {
    assert.equal(daysSince(todayLocal()), 0);
    assert.equal(daysSince(new Date()), 0);
    const y = new Date(); y.setDate(y.getDate() - 1);
    assert.equal(daysSince(isoLocal(y)), 1);
});

test('an unreadable side is null, never NaN', () => {
    for (const v of [null, undefined, '', '   ', 'TBD', 'NaNyr', '2026-02-30', '2026-13-01', new Date('garbage'), NaN]) {
        assert.equal(calendarDays(v, '2026-11-10'), null, `${String(v)} as from`);
        assert.equal(calendarDays('2026-11-10', v), null, `${String(v)} as to`);
    }
    assert.equal(daysSince(null), null);
    assert.equal(daysSince('not a date'), null);
    assert.equal(daysSince('2026-11-09', 'garbage'), null);
});

// ── THE COUNT IS PINNED (0.240) ──────────────────────────────
// No line under src/ counts days by flooring (or ceiling) a span of 86400000 ms that
// reaches a day read at noon (`+ 'T12:00:00'`, parseLocalDate) or a value handed whole to
// `new Date(...)` on that line or the one before it -- the shapes that read -1 before noon, or a day out
// west of Greenwich. A day count a member sees goes through daysSince/calendarDays. An
// instant's age in 24-hour spans is a different thing and is named here with its reason.
const FLOORED = /Math\.(?:floor|ceil|trunc)\(/;
// Rounding a span from NOW to a day read at noon is the same shape a second way (the 0.240
// review's gap 2): right all day except within an hour of midnight after a clock change, and
// on a Kanban card it could disagree with the daysSince beside it. Rounding a span between two
// stored days is exact (historyFeed, reportQuery, planVisits ...) and is not the shape, so a
// rounded line counts only when it reads the clock: Date.now(), new Date(), now or today.
const ROUNDED = /Math\.round\(/;
const NOW_SIDE = /Date\.now\(\)|new Date\(\s*\)|\b(?:now|today)\b/;
const DAY_SPAN = /86400000|1000\s*\*\s*60\s*\*\s*60\s*\*\s*24/;
const DAY_READ = /T12:00:00|parseLocalDate\(|new Date\(\s*[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*\s*\)/;
// A floor opened at the end of the line before and closed on this one is the same count (§0.338: digest.mjs's
// `daysOverdue = Math.floor(` over `(now - new Date(t.dueDate)) / (1000 * 60 * 60 * 24)` slipped past).
const FLOOR_OPENED = /Math\.(?:floor|ceil|trunc)\(\s*$/;
// A rounding opened the line before is the rounded shape too, when the two lines read the clock (§0.338's review).
const ROUND_OPENED = /Math\.round\(\s*$/;
const isCountShape = (prev, line) => DAY_SPAN.test(line) && DAY_READ.test(prev + '\n' + line)
    && (FLOORED.test(line) || FLOOR_OPENED.test(prev) || (ROUNDED.test(line) && NOW_SIDE.test(line))
        || (ROUND_OPENED.test(prev) && NOW_SIDE.test(prev + '\n' + line)));
const COUNT_EXCEPTIONS = [
    // A lead's updatedAt is an instant (the row's last write); "not updated in 7+ days" is 7 x 24 h.
    { file: /[\\/]ReportsTab\.jsx$/, line: /new Date\(l\.updatedAt\)/ },
    // A team note's timestamp is an instant; "Nd ago" follows "Nh ago" in the same ladder of 24-hour spans.
    { file: /[\\/]OpportunityModal\.jsx$/, line: /diffDays = Math\.floor\(diffMs \/ 86400000\)/ },
    // An API key's createdAt / lastUsedAt is an instant; "today" there is "within 24 hours". Outside
    // the 0.240 batch's sites (Settings -> API keys), named here so the round scan can stand.
    { file: /[\\/]ApiKeysDetail\.jsx$/, line: /diffD = Math\.round\(\(Date\.now\(\) - d\) \/ 86400000\)/ },
];

test('every floored day count in src/ is a calendar count or a named instant age', () => {
    const srcDir = fileURLToPath(new URL('../src/', import.meta.url));
    const offenders = [];
    const used = new Set();
    for (const file of walk(srcDir)) {
        const lines = readFileSync(file, 'utf8').split(/\r?\n/);
        lines.forEach((line, i) => {
            if (line.trim().startsWith('//')) return;
            const prev = i > 0 && !lines[i - 1].trim().startsWith('//') ? lines[i - 1] : '';
            if (!isCountShape(prev, line)) return;
            const x = COUNT_EXCEPTIONS.find(x => x.file.test(file) && x.line.test(line));
            if (x) { used.add(x); return; }
            offenders.push(`${file.slice(srcDir.length)}:${i + 1}`);
        });
    }
    assert.deepEqual(offenders, [],
        'a day count measured from a day\'s noon (or UTC midnight) -- use daysSince/calendarDays (dateLocal.js):\n  ' + offenders.join('\n  '));
    // An exception that names nothing any more is dropped, not kept as a hole for the next one.
    assert.equal(used.size, COUNT_EXCEPTIONS.length, 'every named exception still names a line');
});

test('the count scan still sees the shapes it guards', () => {
    // Each shape the 0.240 batch replaced, as it stood.
    assert.ok(isCountShape('', "const days = Math.floor((Date.now() - new Date(d+'T12:00:00').getTime()) / 86400000);"));
    assert.ok(isCountShape('', "? Math.max(0, Math.floor((Date.now() - new Date(opp.stageChangedDate + 'T12:00:00').getTime()) / 86400000))"));
    assert.ok(isCountShape('', "const diff = Math.ceil((new Date(cd+'T12:00:00')-Date.now())/86400000);"));
    assert.ok(isCountShape(
        '            const stageDate = new Date(opportunity.stageChangedDate);',
        '            const daysInStage = Math.floor((now - stageDate) / (1000 * 60 * 60 * 24));'),
        'a day handed whole to new Date on the line before');
    assert.ok(isCountShape(
        "        const d = new Date(dateStr + 'T12:00:00');",
        '        const diffDays = Math.floor((now - d) / 86400000);'),
        'a noon read on the line before');
    assert.ok(isCountShape(
        '    const a = parseLocalDate(later), b = parseLocalDate(l.createdAt);',
        '    return (a && b) ? Math.max(0, Math.floor((a - b) / 86400000)) : null;'),
        'an instant to a day read at noon');
    // What it must not take: a week number from a quarter's start, an instant's minutes.
    assert.ok(!isCountShape("    const qStart = quarterStartDate(fy, q, fiscalStart);", '    const qWeek = Math.floor((today12 - qStart) / 86400000 / 7) + 1;'));
    assert.ok(!isCountShape('', "const m = Math.floor((Date.now() - new Date(h.scoredAt).getTime()) / 60000);"));
    assert.ok(!isCountShape('', 'const days = daysSince(opportunity.createdDate, today);'));
});

test('the count scan sees a day rounded against now (the 0.240 review, gap 2)', () => {
    // Each rounded shape the second sweep replaced, as it stood.
    assert.ok(isCountShape('', "    const diff = Math.round((new Date(dateStr + 'T12:00:00') - new Date()) / 86400000);"), 'a countdown from now');
    assert.ok(isCountShape('', "        ? Math.round((today - new Date(opp.stageChangedDate + 'T12:00:00')) / 86400000)"), 'an age against today');
    assert.ok(isCountShape('', "        return Math.round((Date.now() - new Date(o.stageChangedDate + 'T12:00:00').getTime()) / 86400000) <= 7;"), 'Date.now()');
    assert.ok(isCountShape('', "    const diff = Math.round((Date.now() - new Date(iso + (iso.includes('T') ? '' : 'T12:00:00')).getTime()) / 86400000);"), 'QuotesTab relDate');
    assert.ok(isCountShape('', "? Math.round((Date.now() - new Date(stageEnteredRaw+'T12:00:00'))/86400000)"), 'unspaced');
    assert.ok(isCountShape('        const d = new Date(iso);', '        const diffD = Math.round((Date.now() - d) / 86400000);'), 'a day handed whole to new Date the line before');
    // What it must not take: a rounded span between two stored days (exact), a rounded
    // instant's minutes, a rounded money figure.
    assert.ok(!isCountShape('', 'const daysBetween = (a, b) => { const x = parseLocalDate(a), y = parseLocalDate(b); return x && y ? Math.round((y - x) / 86400000) : null; };'), 'day to day is exact');
    assert.ok(!isCountShape('', "        const days = Math.round((parseLocalDate(to) - parseLocalDate(from)) / 86400000) + 1;"), 'a period length');
    assert.ok(!isCountShape("        const d   = new Date(isoString);", '        const diffMin = Math.round(diffMs / 60000);'), 'minutes');
    assert.ok(!isCountShape('', "    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';"), 'money');
});

// ── THE SERVER'S DAYS ARE GUARDED TOO (§0.338) ───────────────
// Guide §18b169. Every scan above walked src/ alone, so Settings → Data named a run by the UTC day and nothing failed
// ("Found by §0.337's map" (22), (32)). The functions tree is walked now by the same shapes — the UTC day, the three
// scans, the count — and by two the browser never needs: a calendar field read in UTC (getUTC*), and one read on the
// function's own clock (getFullYear, getMonth, getDate, getDay; a toLocaleDateString or toLocaleTimeString naming no
// timeZone). On the server that clock is the function's zone, never a member's: Netlify's is set nowhere in the repo
// and was not read; under netlify dev it is the developer's. A day the server builds is the day in a zone
// (dayInZone), the day a screen sent (moveDayOf), or a stored day read at local noon (parseLocalDate) — or a line
// named here with why, and its count: one gone is dropped, one more is a new site.
const fnDir = fileURLToPath(new URL('../netlify/functions/', import.meta.url));
const SERVER_4_2 = "OPEN_ITEMS §4.2, the server's day counts are UTC's";
const ZONE_FALLBACK = 'a zone that cannot be read falls back to UTC';
const SCREEN_DAY = "the bound a screen's day is held to (moveDayOf: within one day of the server's)";
const SERVER_UTC_DAY = [
    { file: /[\\/]ai-score\.mjs$/,        line: /^\s*const today = new Date\(\)\.toISOString\(\)\.split\('T'\)\[0\];$/, count: 1, why: SERVER_4_2 },
    { file: /[\\/]digest\.mjs$/,          line: /catch \{ return at\.toISOString\(\)\.slice\(0, 10\); \}/, count: 1, why: ZONE_FALLBACK },
    { file: /[\\/]digest\.mjs$/,          line: /const today\s+= now\.toISOString\(\)\.slice\(0, 10\);/, count: 1, why: SERVER_4_2 + ' ("Left by §0.310" (d))' },
    { file: /[\\/]email-inbound\.mjs$/,   line: /^\s*const today = new Date\(\)\.toISOString\(\)\.slice\(0, 10\);$/, count: 1, why: SERVER_4_2 },
    { file: /[\\/]export-runs\.mjs$/,     line: /moveDayOf\(data\.today, new Date\(\)\.toISOString\(\)\.slice\(0, 10\)\)/, count: 1, why: SCREEN_DAY },
    { file: /[\\/]export-dsr\.mjs$/,      line: /moveDayOf\(data\.today, new Date\(\)\.toISOString\(\)\.slice\(0, 10\)\)/, count: 1, why: SCREEN_DAY },
    { file: /[\\/]leads\.mjs$/,           line: /^\s*const today = new Date\(\)\.toISOString\(\)\.slice\(0, 10\);$/, count: 1, why: SERVER_4_2 },
    { file: /[\\/]opportunities\.mjs$/,   line: /const createdDayOf = \(d\) => \(isDay\(d\?\.createdDate\) \? d\.createdDate : new Date\(\)\.toISOString\(\)\.slice\(0, 10\)\);/, count: 1, why: SERVER_4_2 + ' (pinned as it stands by tests/five-findings.test.mjs)' },
    { file: /[\\/]opportunities\.mjs$/,   line: /const importDate = new Date\(\)\.toISOString\(\)\.slice\(0, 10\);/, count: 1, why: SERVER_4_2 },
    { file: /[\\/]opportunities\.mjs$/,   line: /^\s*const serverDay = now\.slice\(0, 10\);$/, count: 1, why: SCREEN_DAY + ' (a stage move\'s and a close-date move\'s; `now` is the instant\'s text, bound the line before)' },
    { file: /[\\/]pipeline-alerts\.mjs$/, line: /const todayStr = today\.toISOString\(\)\.split\('T'\)\[0\];/, count: 1, why: SERVER_4_2 },
    { file: /[\\/]report-prompt\.mjs$/,   line: /const today = DAY_RE\.test\(body\.today \|\| ''\) \? body\.today : new Date\(\)\.toISOString\(\)\.slice\(0, 10\);/, count: 1, why: 'a request that sends no day of its own' },
    { file: /[\\/]task-reminders\.mjs$/,  line: /^\s*return now\.toISOString\(\)\.slice\(0, 10\);$/, count: 1, why: ZONE_FALLBACK },
    { file: /[\\/]_dealScore\.mjs$/,      line: /^export const serverToday = \(now = new Date\(\)\) => now\.toISOString\(\)\.slice\(0, 10\);$/, count: 1, why: SERVER_4_2 },
    { file: /[\\/]_stage\.mjs$/,          line: /new Date\(a\)\.toISOString\(\)\.slice\(0, 10\) !== s\) return serverDay;/, count: 1, why: 'a day parsed as UTC midnight, checked by its own round trip' },
];
const UTC_FIELD = /\bgetUTC(?:FullYear|Month|Date|Day)\(/;
const CLOCK_FIELD = /\.get(?:FullYear|Month|Date|Day)\(\)/;
// A day's start set on the function's clock or UTC's — setHours(0, …) / setUTCHours(0, …) — is the same read
// (§0.338's review). An hour alone (getUTCHours against a delivery's stored UTC hour) names no day: not the shape.
const MIDNIGHT_SET = /\.set(?:UTC)?Hours\(\s*0\s*[,)]/;
// Only a Date has these: its day on the function's clock (toDateString) or in UTC (toUTCString, toGMTString).
const DAY_STRING = /\.to(?:Date|UTC|GMT)String\(/;
// Every call on a line that formats a date is read, each on its own (§0.338's second review: a second call beside a
// zoned one passed): a label naming no timeZone, dayInZone's Intl idiom copied without its zone, a toLocaleString handed
// date options or made on a Date, a Date's toString. A literal UTC zone is a UTC day all the same.
const CLOCK_LABEL = /\.toLocale(?:Date|Time)String\(/g;
const INTL_FORMAT = /new Intl\.DateTimeFormat\(/g;
const LOCALE_STRING = /\.toLocaleString\(/g;
const PLAIN_STRING = /\.toString\(\s*\)/g;
const DATE_OPTION = /\b(?:year|month|day|weekday|hour|dateStyle|timeStyle)\s*:/;
const ZONE_NAMED = /\btimeZone\s*:/;
const UTC_NAMED = /\btimeZone\s*:\s*['"](?:UTC|Etc\/UTC|GMT|Etc\/GMT)['"]/;
// A stored day read at local noon (parseLocalDate) and printed on the same clock is that day in any zone: not the shape.
const NOON_BEFORE = /parseLocalDate\([^)]*\)\s*\??$/;
// The receiver a call is made on, read back from it: `new Date(…)` or a name path. A Date by its making, by a name the
// file binds to `new Date(`, or by a name a Date goes by here (now, today, date, when, …At, …Date).
const RECEIVER = /(new Date\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*)\s*\??$/;
const DATE_NAME = /^(?:now|today|date|dt|when|[a-z][\w$]*(?:At|Date))$/;
const dateNamesIn = (text) => new Set([...text.matchAll(/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*new Date\(/g)].map(m => m[1]));
function receiverOf(before) {
    const m = RECEIVER.exec(before);
    return m ? m[1] : '';
}
const isDateReceiver = (r, names) => r.startsWith('new Date(') || DATE_NAME.test(r.split(/\??\./).pop()) || names.has(r);
// The call a match opens, read on across the lines after it until its parentheses close — an options object is often
// written over several (digest.mjs's formatter names its timeZone two lines down); a parenthesis inside quotes is text.
// `text` is the line and those after it; `open` the match's own parenthesis.
function callFrom(text, start, open) {
    let depth = 0, quote = '';
    for (let k = open; k < text.length; k++) {
        const ch = text[k];
        if (quote) { if (ch === '\\') k++; else if (ch === quote) quote = ''; continue; }
        if (ch === "'" || ch === '"') quote = ch;
        else if (ch === '(') depth++;
        else if (ch === ')' && --depth === 0) return { call: text.slice(start, k + 1), after: text.slice(k + 1) };
    }
    return { call: text.slice(start), after: '' };
}
const callsIn = (line, rest, re) => [...line.matchAll(re)].map(m => ({ before: line.slice(0, m.index), ...callFrom(rest, m.index, m.index + m[0].length - 1) }));
const isServerClock = (line, rest = line, names = new Set()) => {
    if (UTC_FIELD.test(line) || CLOCK_FIELD.test(line) || MIDNIGHT_SET.test(line) || DAY_STRING.test(line)) return true;
    const unzoned = (c) => !ZONE_NAMED.test(c.call) || UTC_NAMED.test(c.call);
    if (callsIn(line, rest, CLOCK_LABEL).some(c => !NOON_BEFORE.test(c.before) && unzoned(c))) return true;
    if (callsIn(line, rest, INTL_FORMAT).some(c => !/^\s*\.resolvedOptions\(/.test(c.after) && unzoned(c))) return true;
    if (callsIn(line, rest, LOCALE_STRING).some(c => !NOON_BEFORE.test(c.before) && unzoned(c)
        && (UTC_NAMED.test(c.call) || DATE_OPTION.test(c.call) || isDateReceiver(receiverOf(c.before), names)))) return true;
    if (callsIn(line, rest, PLAIN_STRING).some(c => { const r = receiverOf(c.before); return r.startsWith('new Date(') || names.has(r); })) return true;
    return false;
};
const SERVER_CLOCK = [
    { file: /[\\/]calendar-events\.mjs$/, line: /defaultEnd\.setDate\(defaultStart\.getDate\(\) \+ 7\);/, count: 1, why: "the calendar read's default window of instants, a week from the function's midnight — no day shown" },
    { file: /[\\/]calendar-events\.mjs$/, line: /const defaultStart = new Date\(now\); defaultStart\.setHours\(0, 0, 0, 0\);/, count: 1, why: "that window's start, the function's midnight — no day shown" },
    { file: /[\\/]digest\.mjs$/,          line: /const isMonday = now\.getUTCDay\(\) === 1;/, count: 1, why: SERVER_4_2 + ' (the Monday check, "Found by §0.337\'s map" (25))' },
    { file: /[\\/]digest\.mjs$/,          line: /Week of \$\{escHtml\(now\.toLocaleDateString\(/, count: 1, why: SERVER_4_2 + ' (the "Week of")' },
    { file: /[\\/]dispatch-jobs\.mjs$/,   line: /^\s*const year\s+= new Date\(\)\.getFullYear\(\);$/, count: 1, why: SERVER_4_2 + " (a record number's year)" },
    { file: /[\\/]invoices\.mjs$/,        line: /^\s*const year\s+= new Date\(\)\.getFullYear\(\);$/, count: 1, why: SERVER_4_2 + " (a record number's year)" },
    { file: /[\\/]quotes\.mjs$/,          line: /^\s*const year\s+= new Date\(\)\.getFullYear\(\);$/, count: 1, why: SERVER_4_2 + " (a record number's year)" },
    { file: /[\\/]holidays\.mjs$/,        line: /const year = parseInt\(event\.queryStringParameters\?\.year\) \|\| new Date\(\)\.getFullYear\(\);/, count: 1, why: 'a request that names no year (the Company calendar sends its own)' },
    { file: /[\\/]holidays\.mjs$/,        line: /^\s*const (?:mon|day)\s+= (?:MONTHS_SHORT\[)?d\.get(?:Month|Date)\(\)/, count: 2, why: "a holiday's day read at local noon, read back on the same clock" },
    { file: /[\\/]recommendation-log\.mjs$/, line: /const since\s+= new Date\(\); since\.setDate\(since\.getDate\(\) - days\);/, count: 1, why: 'a window of instants N days back — no day shown' },
    { file: /[\\/]_coaching\.mjs$/,       line: /^const isoLocal = \(d\) => `\$\{d\.getFullYear\(\)\}/, count: 1, why: SERVER_4_2 + ' (the day `_coaching` stamps)' },
    { file: /[\\/]_quotePdf\.mjs$/,       line: /const date = new Date\(\)\.toLocaleDateString\('en-US'/, count: 1, why: SERVER_4_2 + " (the quote PDF's date line)" },
];
const SERVER_COUNT = [
    { file: /[\\/]ai-score\.mjs$/,        line: /const daysSince = \(d\) => d \? Math\.floor\(\(Date\.now\(\) - new Date\(d \+ 'T12:00:00'\)/, count: 1, why: SERVER_4_2 },
    { file: /[\\/]ai-score\.mjs$/,        line: /\? Math\.floor\(\(new Date\(closeDate \+ 'T12:00:00'\)\.getTime\(\) - Date\.now\(\)\) \/ 86400000\)/, count: 1, why: SERVER_4_2 },
    { file: /[\\/]digest\.mjs$/,          line: /^\s*\(now - new Date\(t\.dueDate\)\) \/ \(1000 \* 60 \* 60 \* 24\)$/, count: 1, why: SERVER_4_2 + ' (daysOverdue)' },
    { file: /[\\/]digest\.mjs$/,          line: /Math\.floor\(\(now - new Date\((?:lastActDate|lastOppAct\.date) \+ 'T12:00:00'\)\) \/ 86400000\)/, count: 2, why: SERVER_4_2 },
    { file: /[\\/]pipeline-alerts\.mjs$/, line: /return Math\.floor\(\((?:today - new Date\(dateStr|new Date\(b) \+ 'T12:00:00'\)/, count: 2, why: SERVER_4_2 },
    { file: /[\\/]recommendation-log\.mjs$/, line: /const daysToResolve = resolved \? Math\.floor\(\(now\.getTime\(\) - new Date\(log\.dismissedAt\)\.getTime\(\)\) \/ 86400000\) : null;/, count: 1, why: "an instant's age in 24-hour spans (dismissedAt is an instant)" },
];

// A stored day handed to new Date (UTC midnight) and compared with an instant (§0.338's review: digest.mjs's week of
// activities). OPEN_ITEMS §4.2 files the same shape in src/ ("Days compared through new Date(day)"), not scanned there.
// The field a day is stored in (`date`, `…Date`, `…_date`), read by new Date or Date.parse, compared as it is or by its
// getTime() / valueOf() (§0.338's second review). A day held in a plain variable is not seen ("Left by §0.338").
const DAY_FIELD = String.raw`[A-Za-z_$][\w$]*(?:\??\.[A-Za-z_$][\w$]*)*\.(?:date|[a-z][\w$]*(?:Date|_date))`;
const DAY_READ_UTC = String.raw`(?:new Date|Date\.parse)\(\s*${DAY_FIELD}\s*\)(?:\.(?:getTime|valueOf)\(\))?`;
const DAY_COMPARED = new RegExp(String.raw`${DAY_READ_UTC}\s*[<>]=?|(?<![=>\-])[<>]=?\s*${DAY_READ_UTC}`);
const SERVER_DAY_COMPARED = [
    { file: /[\\/]digest\.mjs$/,          line: /new Date\(a\.date\) >= since7d/, count: 1, why: SERVER_4_2 + " (the digest's activities this week)" },
];
// A helper of src/utils that reads the process's clock when handed no day: right in the browser, the function's
// clock on the server (§0.338's review). Each call naming no day is named here.
const HELPER_CLOCK = (line) => /\btodayYmd\(\s*\)/.test(line)
    || (/\btaskFromAction\(/.test(line) && !/\bnow\s*[:,}]/.test(line))
    || /\bcurrentFiscalYear\(\s*(?:[^,()]|\([^()]*\))*\)/.test(line)
    || /\btodayLocal\(\s*\)|\bisoLocal\(\s*(?:new Date\(\s*\))?\s*\)/.test(line);
const SERVER_HELPER_CLOCK = [
    { file: /[\\/]invoices\.mjs$/,        line: /\btodayYmd\(\)/, count: 3, why: SERVER_4_2 + " (an invoice's issue day and paid day, stored)" },
    { file: /[\\/]dispatch-automations\.mjs$/, line: /const row = taskFromAction\(action, triggerEvent, data\);/, count: 1, why: SERVER_4_2 + " (a rule-made task's due day, stored — automationEvents.js isoDate)" },
    { file: /[\\/]users\.mjs$/,           line: /const thisYear = currentFiscalYear\(fiscalStartOf\(quotaSettings\?\.fiscalYearStart\)\);/, count: 1, why: SERVER_4_2 + " (the quota board's fiscal year)" },
];
const COMMENT_LINE = /^\s*(?:\/\/|\*|\/\*)/;
// Every line of the functions tree a scan takes, with the exception that names it (or none). `rest` is the line and
// the eleven after it, for a call whose options run on; `names` the names the file binds to `new Date(`.
function serverHits(isHit) {
    const hits = [];
    for (const file of walk(fnDir)) {
        const text = readFileSync(file, 'utf8');
        const lines = text.split(/\r?\n/);
        const names = dateNamesIn(text);
        lines.forEach((line, i) => {
            if (COMMENT_LINE.test(line)) return;
            const prev = i > 0 && !COMMENT_LINE.test(lines[i - 1]) ? lines[i - 1] : '';
            if (isHit(line, prev, lines.slice(i, i + 12).join('\n'), names)) hits.push({ file, line, where: `${file.slice(fnDir.length)}:${i + 1}` });
        });
    }
    return hits;
}
// A UTC day built in two steps: a name bound to an instant's text, then cut to its day (§0.338's review —
// opportunities.mjs's `const now = new Date().toISOString();` then `now.slice(0, 10)`).
// A binding or an assignment, its statement ended by `;`, `,` or the line's end (§0.338's second review).
const ISO_BOUND = /(?:^|[\s,;({])([A-Za-z_$][\w$]*)\s*=(?![=>])\s*[^;=\n]*?\.to(?:ISOString|JSON)\(\)\s*(?=[;,]|$)/gm;
function boundCutsIn(text) {
    const names = [...new Set([...text.matchAll(ISO_BOUND)].map(m => m[1]))];
    if (!names.length) return () => false;
    const cut = new RegExp(String.raw`\b(?:${names.join('|')})\s*\??\.\s*` + CUT_TO_DAY.source);
    return (line) => cut.test(line);
}
function boundDayHits() {
    const hits = [];
    for (const file of walk(fnDir)) {
        const text = readFileSync(file, 'utf8');
        const cuts = boundCutsIn(text);
        text.split(/\r?\n/).forEach((line, i) => {
            if (!COMMENT_LINE.test(line) && !UTC_DAY.test(line) && cuts(line)) hits.push({ file, line, where: `${file.slice(fnDir.length)}:${i + 1}` });
        });
    }
    return hits;
}
function assertNamed(hits, named, what) {
    const used = new Map();
    const offenders = [];
    for (const h of hits) {
        const x = named.find(x => x.file.test(h.file) && x.line.test(h.line));
        if (x) used.set(x, (used.get(x) || 0) + 1);
        else offenders.push(h.where);
    }
    assert.deepEqual(offenders, [], `${what} -- a day in a zone (dayInZone), the screen's day (moveDayOf) or a stored day at noon (parseLocalDate):\n  ` + offenders.join('\n  '));
    for (const x of named) assert.equal(used.get(x) || 0, x.count, `${x.file} ${x.line}: ${x.count} line(s), ${x.why}`);
}

// A chain over lines: the instant's text on one line, its cut leading the next (§0.338's second review).
const CUT_LEADS = new RegExp(String.raw`^\s*\??\.\s*` + CUT_TO_DAY.source);
const isUtcDayLine = (line, prev) => UTC_DAY.test(line) || (/\.to(?:ISOString|JSON)\(\)\s*$/.test(prev) && CUT_LEADS.test(line));

test('the server: every UTC-truncated day in netlify/functions is a named exception', () => {
    assertNamed([...serverHits((line, prev) => isUtcDayLine(line, prev)), ...boundDayHits()], SERVER_UTC_DAY, 'a day built by truncating an instant in UTC');
});

test('the server: every stored day compared as UTC midnight, and every helper call that reads the function\'s clock, is a named exception', () => {
    assertNamed(serverHits((line) => DAY_COMPARED.test(line)), SERVER_DAY_COMPARED, 'a stored day read as UTC midnight and compared with an instant');
    assertNamed(serverHits((line) => HELPER_CLOCK(line)), SERVER_HELPER_CLOCK, "a src/utils helper handed no day, on the function's clock");
});

test('the server: a day shown for an instant, a stored day read as UTC midnight, timeZone UTC — none in netlify/functions', () => {
    const hits = serverHits((line) => isInstantSlice(line) || isDayAsUtc(line) || isUtcZone(line));
    assert.deepEqual(hits.map(h => h.where), []);
});

test('the server: every calendar field read in UTC or on the function\'s own clock is a named exception', () => {
    assertNamed(serverHits((line, prev, rest, names) => isServerClock(line, rest, names)), SERVER_CLOCK, "a day read in UTC or on the function's own clock");
});

test('the server: every floored day count in netlify/functions is a named exception', () => {
    assertNamed(serverHits((line, prev) => isCountShape(prev, line)), SERVER_COUNT, 'a day count measured from a day\'s noon or UTC midnight');
});

test('the server scans still see the shapes they guard', () => {
    // Each line §0.337 and §0.338 replaced, as it stood.
    assert.ok(UTC_DAY.test("    const day        = new Date().toISOString().split('T')[0];"), 'export-runs before §0.337');
    assert.ok(isServerClock("        const validUntil = quote.validUntil ? new Date(quote.validUntil).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : null;"), 'quote-email before §0.338');
    assert.ok(isCountShape("    const d    = new Date(deadline);", '    const days = Math.round((d - now) / 86400000);'), 'export-dsr before §0.338: a deadline handed whole to new Date the line before');
    assert.ok(isCountShape('                                        const daysOverdue = Math.floor(', '                                            (now - new Date(t.dueDate)) / (1000 * 60 * 60 * 24)'), 'a floor opened the line before');
    assert.ok(isServerClock('    const y  = now.getUTCFullYear();'));
    assert.ok(isServerClock("    const isMonday = now.getUTCDay() === 1;"));
    assert.ok(isServerClock('    const year   = new Date().getFullYear();'));
    assert.ok(isServerClock("x.toLocaleTimeString('en-US', { hour: '2-digit' })"));
    // §0.338's review: the shapes the first cut missed.
    assert.ok(isServerClock("const day = new Intl.DateTimeFormat('en-CA').format(now);"), 'dayInZone\'s idiom with no zone');
    assert.ok(isServerClock("const label = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(now);"));
    assert.ok(isServerClock("const f = new Intl.DateTimeFormat('en-US', {", "const f = new Intl.DateTimeFormat('en-US', {\n    month: 'short',\n});"), 'options over lines, no zone');
    assert.ok(isServerClock("const label = now.toLocaleString('en-US', { month: 'short', day: 'numeric' });"), 'a Date variable\'s toLocaleString');
    assert.ok(isServerClock('    const start = new Date(); start.setUTCHours(0, 0, 0, 0);'), 'UTC\'s midnight');
    assert.ok(isServerClock('    const start = new Date(); start.setHours(0, 0, 0, 0);'), 'the function\'s midnight');
    for (const cut of ["new Date().toISOString().substring(0, 10)", 'new Date().toISOString().split("T")[0]', 'new Date().toJSON().slice(0, 10)',
        'new Date().toISOString()?.slice(0, 10)', 'x.toISOString().slice( 0 , 10 )', "x.toISOString().substr(0, 10)"]) {
        assert.ok(UTC_DAY.test(`const today = ${cut};`), cut);
    }
    const twoStep = boundCutsIn("const now = new Date().toISOString();\nconst serverDay = now.slice(0, 10);");
    assert.ok(twoStep('const serverDay = now.slice(0, 10);'), 'a UTC day cut from a name bound to an instant\'s text');
    assert.ok(!boundCutsIn('const rows = list.slice(0, 10);')('const rows = list.slice(0, 10);'), 'an array\'s first ten');
    assert.ok(isCountShape('    const days = Math.round(', '        (new Date(deadline) - now) / 86400000);'), 'a rounding opened the line before');
    assert.ok(DAY_COMPARED.test('const n = acts.filter(a => new Date(a.date) >= since7d).length;'), 'a stored day compared as UTC midnight');
    assert.ok(DAY_COMPARED.test('if (cutoff > new Date(t.dueDate)) n++;'));
    assert.ok(HELPER_CLOCK('const issueDate = todayYmd();') && HELPER_CLOCK('const y = currentFiscalYear(fiscalStartOf(s));') && HELPER_CLOCK('const row = taskFromAction(a, e, d);'));
    // §0.338's second review: every call on a line, a Date's own strings, a literal UTC zone, the cuts and bindings.
    assert.ok(isServerClock("const range = `${a.toLocaleDateString('en-US', { timeZone: tz })} to ${b.toLocaleDateString('en-US')}`;"), 'the second call, beside a zoned one');
    assert.ok(isServerClock("const l = `Valid until ${parseLocalDate(q.validUntil).toLocaleDateString('en-US')} (sent ${new Date().toLocaleDateString('en-US')})`;"), 'a clock label beside a noon one');
    assert.ok(isServerClock('const sent = `Sent ${now.toLocaleString()}`;'), 'a Date\'s toLocaleString, no arguments');
    assert.ok(isServerClock("const s = now.toLocaleString('en-US', DAY_OPTS);"), 'options in a variable');
    assert.ok(isServerClock('const s = new Date(Date.now()).toLocaleString();'), 'a call inside new Date');
    assert.ok(isServerClock('const s = new Date().toDateString();') && isServerClock('const s = new Date().toUTCString();'));
    assert.ok(isServerClock('const s = new Date().toString();') && isServerClock('const s = sent.toString();', 'const s = sent.toString();', new Set(['sent'])), 'a Date\'s toString, by its making or its binding');
    assert.ok(isServerClock("const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC' }).format(now);"), 'a literal UTC zone is a UTC day');
    assert.ok(isServerClock('const label = d.toLocaleDateString(\'en-US\', {', "const label = d.toLocaleDateString('en-US', {\n    timeZone: 'UTC',\n    month: 'short',\n});"), 'UTC named a line below');
    assert.ok(UTC_DAY.test('const month = new Date().toISOString().slice(0, 7);'), 'a UTC month key');
    assert.ok(UTC_DAY.test("const [today] = new Date().toISOString().split('T');") && UTC_DAY.test("const d = x.toISOString().split('T').shift();"), 'a split on T, however taken');
    assert.ok(isUtcDayLine('        .slice(0, 10);', '        .toISOString()'), 'a chain over lines');
    assert.ok(boundCutsIn('let s = new Date().toISOString()\nconst d = s.slice(0, 10)')('const d = s.slice(0, 10)'), 'a binding with no semicolon');
    assert.ok(boundCutsIn('const a = 1, s = x.toISOString(), b = 2;')('const d = s.slice(0, 10);'), 'a comma-continued binding');
    assert.ok(boundCutsIn('let s;\ns = x.toISOString();')('const d = s.slice(0, 10);'), 'an assignment after the declaration');
    assert.ok(DAY_COMPARED.test('if (new Date(t.dueDate).getTime() < now.getTime()) n++;') && DAY_COMPARED.test('if (new Date(r.due_date) < now) n++;')
        && DAY_COMPARED.test('if (Date.parse(t.dueDate) < Date.now()) n++;'), 'getTime, a snake_case column, Date.parse');
    {
        const t0 = Date.now();
        assert.ok(!isInstantSlice('const v = r.createdAt' + ' || x'.repeat(40) + ';'));
        assert.ok(Date.now() - t0 < 1000, 'REGRESSION: a long || chain backtracked exponentially (18 terms took a minute)');
        assert.ok(isInstantSlice("const d = (a.createdAt || b.updatedAt || '').slice(0, 10);"), 'the chain still read');
    }
    // What they must not take: a zone named, money, a stored day read at noon, an instant printed whole.
    assert.ok(!isServerClock("const v = parseLocalDate(q.validUntil).toLocaleDateString('en-US');"), 'a noon label alone');
    assert.ok(!isServerClock("const m = n.toLocaleString('en-US', MONEY_OPTS);"), 'a number with options in a variable');
    assert.ok(!isServerClock('const c = count.toString();'), 'a number\'s toString');
    assert.ok(!isServerClock("const l = d.toLocaleDateString('en-US', { label: ')', timeZone: tz });"), 'a parenthesis inside quotes is text');
    assert.ok(!DAY_COMPARED.test('if (new Date(a.updatedAt).getTime() < cutoff) n++;'), 'an instant compared');
    assert.ok(!UTC_DAY.test('const m = x.toISOString().slice(0, 16);'), 'a minute');
    assert.ok(!isServerClock("new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(at)"));
    assert.ok(!isServerClock("const f = new Intl.DateTimeFormat('en-US', {", "const f = new Intl.DateTimeFormat('en-US', {\n    timeZone: tz,\n    hour: 'numeric',\n});"), 'a zone named lines below');
    assert.ok(!isServerClock("const tz = new Intl.DateTimeFormat().resolvedOptions().timeZone;"), 'the zone read, no day');
    assert.ok(!isServerClock("d.toLocaleDateString('en-US', { timeZone: tz, month: 'long' })"), 'a zone named');
    assert.ok(!isServerClock("const s = now.toLocaleString('en-US', { timeZone: tz, month: 'short' });"), 'a zone named on toLocaleString');
    assert.ok(!isServerClock("return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2 });"), 'money with options');
    assert.ok(!isServerClock('const h = now.getUTCHours();'), 'an hour names no day');
    assert.ok(!isCountShape('const daysBetween = (fromStr, toStr) => Math.round(', '    (parseLocalDate(toStr) - parseLocalDate(fromStr)) / 86400000);'), 'day to day, opened the line before, is exact');
    assert.ok(!DAY_COMPARED.test('const late = (a) => new Date(a.dueDate);'), 'an arrow is no comparison');
    assert.ok(!DAY_COMPARED.test('if (new Date(a.createdAt) >= since) n++;'), 'an instant compared is not a day');
    assert.ok(!HELPER_CLOCK('const paidAt = todayYmd(now);') && !HELPER_CLOCK('const y = currentFiscalYear(fs, today);') && !HELPER_CLOCK('taskFromAction(a, e, d, { now })'), 'a day handed in');
    assert.ok(!isServerClock("return '$' + n.toLocaleString();"), 'a number');
    assert.ok(!isServerClock("const validUntil = parseLocalDate(quote.validUntil)?.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) || null;"), 'a stored day read at local noon and printed on the same clock');
    assert.ok(!isServerClock('createdAt: new Date().toISOString(),'));
    assert.ok(!FLOOR_OPENED.test('const n = Math.floor(x);'), 'a floor closed on its own line');
});

test('the scans walk both trees: src/ and netlify/functions', () => {
    const s = readFileSync(fileURLToPath(import.meta.url), 'utf8');
    assert.ok(s.includes("const fnDir = fileURLToPath(new URL('../netlify/functions/', import.meta.url));"));
    assert.ok(walk(fnDir).some(f => /[\\/]export-runs\.mjs$/.test(f)), 'the walk reaches the functions');
});

// ── THE DEAL TIMELINE'S BUCKETS (0.240) ──────────────────────
// A Sunday event left "This week" every afternoon (the week began at the current time of
// day on Sunday) and "Yesterday" was now minus 24 hours -- the wrong day for an hour after
// a clock change. timelineBucket places each event by calendar day. Run in a Chicago child
// so the clock changes are real ones: spring-forward 8 Mar 2026, fall-back 1 Nov 2026.
test('America/Chicago: the timeline buckets by calendar day', (t) => {
    const B = (day, now) => `timelineBucket(${JSON.stringify(day)}, ${now})`;
    // Old placement, kept as the contrast, exactly as ReportsTab had it.
    const OLD_BUCKET = (day, now) => `(() => { const now = ${now};
        const today = now.toDateString(); const yest = new Date(now - 86400000).toDateString();
        const thisWeekStart = new Date(now - (now.getDay() * 86400000));
        const lastMonthStart = new Date(now.getFullYear(), now.getMonth()-1, 1);
        const tomorrowStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        const d = new Date(${JSON.stringify(day)}+'T12:00:00');
        if (d >= tomorrowStart) return 'Upcoming'; if (d.toDateString() === today) return 'Today';
        if (d.toDateString() === yest) return 'Yesterday'; if (d >= thisWeekStart) return 'This week';
        if (d >= lastMonthStart) return 'Last month'; return 'Earlier'; })()`;
    const TUE_15 = 'new Date(2026, 10, 10, 15, 0)';          // Tue 10 Nov 2026, 15:00
    const TUE_9 = 'new Date(2026, 10, 10, 9, 0)';
    const SPRING_0030 = 'new Date(2026, 2, 9, 0, 30)';       // Mon 9 Mar, the night after spring-forward
    const FALL_2330 = 'new Date(2026, 10, 1, 23, 30)';       // Sun 1 Nov, the night of fall-back
    const r = countsIn('America/Chicago', {
        sunAfternoon: B('2026-11-08', TUE_15),
        sunMorning: B('2026-11-08', TUE_9),
        oldSunAfternoon: OLD_BUCKET('2026-11-08', TUE_15),
        today: B('2026-11-10', TUE_15),
        yesterday: B('2026-11-09', TUE_15),
        tomorrow: B('2026-11-11', TUE_9),
        satBefore: B('2026-11-07', TUE_15),
        firstOfMonth: B('2026-11-01', TUE_15),
        lastOfLast: B('2026-10-31', TUE_15),
        sunLastMonth: B('2026-11-29', 'new Date(2026, 11, 1, 9, 0)'),   // Tue 1 Dec
        lastMonthFirst: B('2026-10-01', TUE_15),
        lastMonthEve: B('2026-09-30', TUE_15),
        springYest: B('2026-03-08', SPRING_0030),
        oldSpringYest: OLD_BUCKET('2026-03-08', SPRING_0030),
        fallToday: B('2026-11-01', FALL_2330),
        fallYest: B('2026-10-31', FALL_2330),
        janLastMonth: B('2025-12-01', 'new Date(2026, 0, 20, 10, 0)'),
        unreadable: B('TBD', TUE_15),
        empty: B('', TUE_15),
        sunOnSun: B('2026-11-08', 'new Date(2026, 10, 8, 18, 0)'),
        satOnMon: B('2026-11-07', 'new Date(2026, 10, 9, 18, 0)'),
    });
    if (!r.tz.includes('Chicago')) {
        t.skip(`child did not adopt TZ (reported ${r.tz}) — cannot test other zones here`);
        return;
    }
    assert.equal(r.out.sunAfternoon, 'This week', "Sunday's event seen Tuesday 15:00 is this week");
    assert.equal(r.out.sunMorning, 'This week');
    assert.equal(r.out.oldSunAfternoon, 'Last month', 'the old placement dropped it -- the contrast');
    assert.equal(r.out.today, 'Today');
    assert.equal(r.out.yesterday, 'Yesterday');
    assert.equal(r.out.tomorrow, 'Upcoming', 'a future day keeps the bucket it had');
    assert.equal(r.out.satBefore, 'Earlier this month', 'REGRESSION (state §0.363): the Saturday before this week, in the same month, read "Last month"');
    assert.deepEqual([r.out.firstOfMonth, r.out.lastOfLast, r.out.sunLastMonth], ['Earlier this month', 'Last month', 'This week'], 'the first of this month, the day before it, and a week that began last month');
    assert.equal(r.out.lastMonthFirst, 'Last month');
    assert.equal(r.out.lastMonthEve, 'Earlier');
    assert.equal(r.out.springYest, 'Yesterday', 'yesterday across spring-forward is Yesterday');
    assert.equal(r.out.oldSpringYest, 'This week', 'now minus 24 h landed on Saturday -- the contrast');
    assert.equal(r.out.fallToday, 'Today', 'the 25-hour day is one day');
    assert.equal(r.out.fallYest, 'Yesterday');
    assert.equal(r.out.janLastMonth, 'Last month', 'last month across a year');
    assert.equal(r.out.unreadable, 'Earlier');
    assert.equal(r.out.empty, 'Earlier');
    assert.equal(r.out.sunOnSun, 'Today');
    assert.equal(r.out.satOnMon, 'Earlier this month', 'on Monday the week is Sunday alone, and Sunday is Yesterday');
});

// ── THE WORDS FOR A COUNT OF DAYS (0.244) ────────────────────────────────────
// The scoped run of 11 Nov: "the bell says "closing in 0 days" again" survived — the bell's words sat in App.jsx,
// where no test runs. They are inDaysWords' now, RUN here; the screens' calls are pinned by scan.
const readSrc = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('RULE (0.244): the close day reads "today", never "in 0 days"; one day is singular', () => {
    assert.equal(inDaysWords(0), 'today');
    assert.equal(inDaysWords(1), 'in 1 day');
    assert.equal(inDaysWords(2), 'in 2 days');
    assert.equal(inDaysWords(7), 'in 7 days');
});

test('WIRING (0.244): the bell\'s close reminder and the deal health\'s "Closing" say inDaysWords', () => {
    const app = readSrc('src/App.jsx');
    assert.ok(app.includes("message: `${opp.account} closing ${inDaysWords(daysToClose)}`,"), 'the bell');
    // The deal health's rules are the deal score's start since AI scoring batch 2A (src/utils/dealScore.js healthRules).
    const score = readSrc('src/utils/dealScore.js');
    assert.ok(score.includes("reason: 'Closing ' + inDaysWords(daysToClose) + ' with no activities' });"), 'the deal health');
    assert.ok(!/closing in \$\{daysToClose\}|'Closing in ' \+ daysToClose/.test(score), 'no count said by hand in the score');
    assert.ok(!/closing in \$\{daysToClose\}|'Closing in ' \+ daysToClose/.test(app), 'no count said by hand');
});

// "Tasks never says Tomorrow again" survived the same run: the Tasks tab's "Coming up" label sat in the screen.
// It is shortDayLabel's now, counted from the day it is handed — RUN here against fixed days.
test('RULE (0.244): the Coming up label — Today, Tomorrow, else the short weekday, by calendar day', () => {
    const today = '2026-11-11'; // a Wednesday
    assert.equal(shortDayLabel('2026-11-11', today), 'Today', 'today is Today, never Tomorrow');
    assert.equal(shortDayLabel('2026-11-12', today), 'Tomorrow', 'tomorrow is Tomorrow, never its weekday');
    assert.equal(shortDayLabel('2026-11-13', today), 'Fri');
    assert.equal(shortDayLabel('2026-11-10', today), 'Tue', 'yesterday is its weekday');
    assert.equal(shortDayLabel('2026-12-31', '2026-12-30'), 'Tomorrow', 'across a month');
    assert.equal(shortDayLabel('2027-01-01', '2026-12-31'), 'Tomorrow', 'across a year');
    assert.equal(shortDayLabel('not a day', today), '', 'unreadable reads blank, never "Invalid Date"');
    assert.equal(shortDayLabel(todayLocal()), 'Today', 'today by default');
});

test('WIRING (0.244): the Tasks tab draws shortDayLabel, and keeps no label of its own', () => {
    const tasks = readSrc('src/Tabs/TasksTab.jsx');
    assert.ok(tasks.includes('{shortDayLabel(t.dueDate)}'), 'the Coming up strip');
    assert.ok(!/'Tomorrow'\s*;/.test(tasks.replace(/label: 'Tomorrow'/g, '')), 'no Tomorrow worked out in the screen');
});

// "an unreadable activity day said as null days" survived the same run: the deal health's last-activity part sat in
// App.jsx. It is activityHealth's now (src/utils/dealHealth.js), RUN here.
test('RULE (0.244): the deal health\'s last activity — an unreadable day says nothing; each band its points and words', () => {
    assert.equal(activityHealth(null), null, 'unreadable: no points, no reason — never "null days"');
    assert.equal(activityHealth(undefined), null);
    assert.deepEqual(activityHealth(0), { penalty: 0, reason: 'Recent activity 0 days ago' });
    assert.deepEqual(activityHealth(1), { penalty: 0, reason: 'Recent activity 1 day ago' });
    assert.deepEqual(activityHealth(7), { penalty: 0, reason: 'Recent activity 7 days ago' });
    assert.deepEqual(activityHealth(8), { penalty: 10, reason: 'No activity in over 7 days (8 days)' });
    assert.deepEqual(activityHealth(15), { penalty: 25, reason: 'No activity in over 14 days (15 days)' });
    assert.deepEqual(activityHealth(31), { penalty: 40, reason: 'No activity in over 30 days (31 days)' });
});

test('WIRING (0.244): the deal health reads activityHealth over daysSince, and takes nothing when it answers null', () => {
    // The deal score's start since AI scoring batch 2A (src/utils/dealScore.js healthRules); App.jsx works out no health.
    const score = readSrc('src/utils/dealScore.js');
    assert.ok(score.includes('const activity = activityHealth(days.length ? daysSince(days[days.length - 1], today) : null);'), 'read through activityHealth');
    assert.ok(score.includes('if (activity) rules.push(activity);'), 'null takes nothing');
    assert.ok(!score.includes("'Recent activity ' +"), 'no activity words in the score');
    assert.ok(!readSrc('src/App.jsx').includes('calculateDealHealth'), 'no health worked out in the screen');
});
