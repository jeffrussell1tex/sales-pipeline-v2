// tests/server-days.test.mjs
//
// The server's days (state §0.338; guide §18b169; OPEN_ITEMS §1 item 7.4, batch 4b — "Found by §0.337's map" (22), (24),
// (32), (38); Jeff, 7 Dec: "Everything now"; and "Left by §0.337" (h) — Jeff, 7 Dec: "Narrow the gate").
//   ZONE       dayInZone — the day an instant falls on in a named zone, UTC for a zone no one knows; never the
//              function's own clock
//   DELIVERY   a scheduled report's period and its day counts are worked out on the delivery's own day, in its own zone
//              (report-deliveries.mjs deliverReport, Send now too) — it was the function's clock, so a delivery due on the
//              evening of the fiscal year's last day, west of UTC, counted the next year
//   GDPR       Settings → Data's GDPR queue: the days left are counted by the screen in calendar days from the deadline
//              the server sends (slaWordsOf) — the server's rounded milliseconds read "Due today" from 12 hours before the
//              deadline to 12 after; the create's audit row names the due day (the screen's day + 30), never "30 days
//              remaining"
//   PIPELINE   a Pipeline export is recorded from an Admin or a Manager alone — the roles its button is drawn for
//              (Left by §0.337 (h))
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { ROOT } from './gates/engine.mjs';

const read = (f) => readFileSync(new URL(f, ROOT), 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));   // a CRLF file read as LF
const imp = (f) => import(new URL(f, ROOT).href);
const href = (f) => new URL(f, ROOT).href;
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, `missing: ${a.slice(0, 80)}`); const j = s.indexOf(b, i + a.length); assert.ok(j >= 0, `missing end: ${b.slice(0, 80)}`); return s.slice(i, j); };
// An order pin holds its earlier line present (tests/order-pins.test.mjs): -1 is before everything.
const order = (s, ...parts) => {
    let at = -1;
    for (const p of parts) { const i = s.indexOf(p, at + 1); assert.ok(i >= 0 && i > at, `out of order or missing: ${p.slice(0, 90)}`); at = i; }
};

// A script run in a child process whose clock is `tz` (Node fixes its zone at startup); the child reports the zone it
// adopted, and a test skips with that reason rather than passing on a clock it did not get.
function inZone(tz, body) {
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', body + `
console.log(JSON.stringify({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone, out }));`], { env: { ...process.env, TZ: tz }, encoding: 'utf8' });
    return JSON.parse(out.trim().split('\n').pop());
}

const dl = await imp('src/utils/dateLocal.js');

// ── ZONE ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

test('ZONE: dayInZone is the day an instant falls on in a named zone', () => {
    const { dayInZone } = dl;
    assert.equal(typeof dayInZone, 'function', 'dateLocal.js exports dayInZone');
    const evening = '2026-11-11T02:30:00.000Z';   // 20:30 on 10 Nov in Chicago, 11:30 on 11 Nov in Tokyo
    assert.equal(dayInZone(evening, 'America/Chicago'), '2026-11-10');
    assert.equal(dayInZone(evening, 'Asia/Tokyo'), '2026-11-11');
    assert.equal(dayInZone(new Date(evening), 'America/Chicago'), '2026-11-10', 'a Date as well as its text');
    assert.equal(dayInZone(Date.parse(evening), 'America/Los_Angeles'), '2026-11-10', 'an epoch number');
    assert.equal(dayInZone('2027-01-01T01:00:00Z', 'America/Chicago'), '2026-12-31', 'the year\'s last evening');
    assert.equal(dayInZone('2026-12-31T23:30:00Z', 'Asia/Tokyo'), '2027-01-01');
});

test('ZONE: a zone no one knows, or none, is UTC; an instant no one can read is null', () => {
    const { dayInZone } = dl;
    for (const tz of ['', null, undefined, 'Mars/Olympus', 'not a zone', 42]) {
        assert.equal(dayInZone('2026-11-11T02:30:00Z', tz), '2026-11-11', String(tz));
    }
    for (const at of [null, undefined, '', 'garbage', new Date('x'), NaN]) assert.equal(dayInZone(at, 'UTC'), null, String(at));
});

test('ZONE: the day is the zone\'s whatever the function\'s own clock (a child on Chicago\'s and one on Tokyo\'s)', (t) => {
    for (const [tz, marker] of [['America/Chicago', 'Chicago'], ['Asia/Tokyo', 'Tokyo']]) {
        const r = inZone(tz, `import { dayInZone } from ${JSON.stringify(href('src/utils/dateLocal.js'))};
const out = { utc: dayInZone('2026-11-11T02:30:00Z', 'UTC'), la: dayInZone('2026-11-11T02:30:00Z', 'America/Los_Angeles') };`);
        if (!r.tz.includes(marker)) { t.skip(`child did not adopt TZ (reported ${r.tz})`); return; }
        assert.deepEqual(r.out, { utc: '2026-11-11', la: '2026-11-10' }, tz);
    }
});

test('ZONE: dateLocal.js builds the day by Intl in the zone named — no toISOString, no process clock', () => {
    const s = read('src/utils/dateLocal.js');
    const fn = between(s, 'export function dayInZone(', '\n}');
    assert.ok(!fn.includes('toISOString'), 'never an instant truncated in UTC');
    assert.ok(fn.includes("new Intl.DateTimeFormat('en-CA', { timeZone: "), 'the day in the zone named, yyyy-mm-dd');
    assert.ok(!/getFullYear|getMonth|getDate/.test(fn), 'never the function\'s own clock');
});

// ── DELIVERY ──────────────────────────────────────────────────────────────────────────────────────────────────────────

test('DELIVERY: deliveryToday is the delivery\'s own day, as a Date whose local day it is', (t) => {
    // Run on a UTC clock, as a function with no zone set: 01:00 UTC on 1 Jan is the evening of 31 Dec in Chicago.
    const r = inZone('UTC', `import { deliveryToday } from ${JSON.stringify(href('src/utils/reportDelivery.js'))};
import { isoLocal } from ${JSON.stringify(href('src/utils/dateLocal.js'))};
import { periodRange } from ${JSON.stringify(href('src/utils/reportPeriod.js'))};
const now = new Date('2027-01-01T01:00:00Z');
const chicago = deliveryToday({ timezone: 'America/Chicago' }, now);
const out = {
    chicago: isoLocal(chicago), tokyo: isoLocal(deliveryToday({ timezone: 'Asia/Tokyo' }, now)),
    none: isoLocal(deliveryToday({}, now)), bad: isoLocal(deliveryToday({ timezone: 'Nowhere/Else' }, now)),
    fy: periodRange('FY', 1, { today: chicago }), oldFy: periodRange('FY', 1, { today: now }),
};`);
    if (r.tz !== 'UTC' && r.tz !== 'Etc/UTC') { t.skip(`child did not adopt TZ (reported ${r.tz})`); return; }
    assert.equal(r.out.chicago, '2026-12-31', 'the delivery\'s day in Chicago');
    assert.equal(r.out.tokyo, '2027-01-01');
    assert.equal(r.out.none, '2027-01-01', 'a delivery naming no zone reads UTC, as cleanDelivery stores it');
    assert.equal(r.out.bad, '2027-01-01');
    assert.deepEqual(r.out.fy, { from: '2026-01-01', to: '2026-12-31' }, 'This fiscal year is the year the delivery is in');
    assert.deepEqual(r.out.oldFy, { from: '2027-01-01', to: '2027-12-31' }, 'the function\'s clock read the next year — the contrast');
});

test('DELIVERY: deliverReport runs the report on deliveryToday — the period and every day count; Send now takes the same path', () => {
    const s = read('netlify/functions/report-deliveries.mjs');
    const fn = between(s, 'export async function deliverReport(', '\n}\n');
    assert.ok(fn.includes("data, { fiscalStart: data.fiscalStart, today: deliveryToday(d, now), timezone: d.timezone || 'UTC' });"),
        'runReport\'s today is the delivery\'s day, and its records are read in the same zone');
    assert.ok(!fn.includes('today: now'), 'REGRESSION: the function\'s clock');
    order(fn, 'const d = cleanDelivery(row?.config?.delivery);', 'today: deliveryToday(d, now)');
    assert.ok(/import \{[^}]*\bdeliveryToday\b[^}]*\} from '\.\.\/\.\.\/src\/utils\/reportDelivery\.js';/.test(s));
    // Send now (saved-reports.mjs) hands deliverReport the press's instant, so the same rule holds for it.
    assert.ok(read('netlify/functions/saved-reports.mjs').includes("const result = await deliverReport(row, { now: new Date(), trigger: 'manual' });"));
    const rd = read('src/utils/reportDelivery.js');
    assert.ok(rd.includes('return parseLocalDate(dayInZone(now, d.timezone));'), 'the day in the delivery\'s zone, read at local noon');
});

test('DELIVERY: runReport reads each record in the delivery\'s zone — the period, the months, an age never below 0', (t) => {
    // A UTC clock, as a function with no zone set; the delivery is Chicago's, run at 02:00 UTC on 1 Jan (20:00 on 31 Dec there).
    const r = inZone('UTC', `import { deliveryToday } from ${JSON.stringify(href('src/utils/reportDelivery.js'))};
import { runReport } from ${JSON.stringify(href('src/utils/reportQuery.js'))};
const now = new Date('2027-01-01T02:00:00Z');
const today = deliveryToday({ timezone: 'America/Chicago' }, now);
const z = { today, timezone: 'America/Chicago' };
const data = {
    opportunities: [{ id: 'o1', stage: 'Prospecting', createdDate: '2027-01-01' }],
    accounts: [{ id: 'a1', name: 'A', createdAt: '2027-01-01T01:30:00.000Z' }],
    leads: [{ id: 'l1', createdAt: new Date('2027-01-01T01:30:00.000Z') }],
    activities: [{ id: 'x1', opportunityId: 'o2', createdAt: '2027-01-01T01:00:00.000Z' }],
};
data.opportunities.push({ id: 'o2', stage: 'Prospecting', createdDate: '2026-12-20' });
// Instants alone: o3 at 19:30 Chicago on 31 Dec, o4 at 21:00 Chicago on 29 Dec (03:00 UTC on the 30th).
const o3 = { id: 'o3', stage: 'Prospecting', createdAt: '2027-01-01T01:30:00.000Z' };
const o4 = { id: 'o4', stage: 'Prospecting', createdAt: new Date('2026-12-30T03:00:00.000Z') };
// A close day stored as typed (no offset): the day written, in any zone.
const o5 = { id: 'o5', stage: 'Prospecting', forecastedCloseDate: '1/1/2027', createdDate: '2026-12-01' };
const acts = [{ id: 'x2', createdAt: '2027-01-01T01:00:00.000Z' }];
const v = (res) => res.rows.map((x) => [x.keys, x.values]);
const out = {
    stage: v(runReport({ source: 'Opportunities', dims: [], metrics: ['days_in_stage'], period: 'all' }, { opportunities: [data.opportunities[0]] }, z)),
    since: runReport({ source: 'Opportunities', metrics: ['deals'], period: 'all', where: [{ id: 'no_activity_days', op: 'lte', value: 0 }] }, data, z).count,
    sinceBelow: runReport({ source: 'Opportunities', metrics: ['deals'], period: 'all', where: [{ id: 'no_activity_days', op: 'lte', value: -1 }] }, data, z).count,
    stageBelow: runReport({ source: 'Opportunities', metrics: ['deals'], period: 'all', where: [{ id: 'days_in_stage', op: 'lte', value: -1 }] }, data, z).count,
    oppFy: runReport({ source: 'Opportunities', metrics: ['deals'], period: 'FY' }, { opportunities: [o3] }, z).count,
    oppMonth: v(runReport({ source: 'Opportunities', dims: ['created_date'], metrics: ['deals'], period: 'all' }, { opportunities: [o3] }, z)),
    oppAge: v(runReport({ source: 'Opportunities', dims: [], metrics: ['days_in_stage'], period: 'all' }, { opportunities: [o4] }, z)),
    typedFy: runReport({ source: 'Opportunities', metrics: ['deals'], period: 'FY' }, { opportunities: [o5] }, z).count,
    actFy: runReport({ source: 'Activity', metrics: ['activities'], period: 'FY' }, { activities: acts }, z).count,
    actMonth: v(runReport({ source: 'Activity', dims: ['date'], metrics: ['activities'], period: 'all' }, { activities: acts }, z)),
    leadMonth: v(runReport({ source: 'Leads', dims: ['created_date'], metrics: ['leads'], period: 'all' }, data, z)),
    accountsFy: runReport({ source: 'Accounts', metrics: ['accounts'], period: 'FY' }, data, z).count,
    accountMonth: v(runReport({ source: 'Accounts', dims: ['created_date'], metrics: ['accounts'], period: 'all' }, data, z)),
    leadsFy: runReport({ source: 'Leads', metrics: ['leads'], period: 'FY' }, data, z).count,
    lastActivity: v(runReport({ source: 'Opportunities', dims: ['last_activity_date'], metrics: ['deals'], period: 'all', where: [{ id: 'no_activity_days', op: 'gte', value: 0 }] }, { opportunities: [data.opportunities[1]], activities: data.activities }, z)),
    noZoneFy: runReport({ source: 'Accounts', metrics: ['accounts'], period: 'FY' }, data, { today }).count,
};`);
    if (r.tz !== 'UTC' && r.tz !== 'Etc/UTC') { t.skip(`child did not adopt TZ (reported ${r.tz})`); return; }
    assert.deepEqual(r.out.stage, [[[], { days_in_stage: 0 }]], 'REGRESSION: a deal stamped with the server\'s UTC day read -1 days in a stage');
    assert.equal(r.out.since, 2, 'both deals: 0 days since their last activity (or creation)');
    assert.equal(r.out.sinceBelow, 0, 'REGRESSION: a deal created on the server\'s UTC day read -1 days since its last activity');
    assert.equal(r.out.stageBelow, 0, 'REGRESSION: the Days in current stage filter took -1');
    assert.equal(r.out.oppFy, 1, 'a deal with only its createdAt is placed in Chicago\'s FY 2026');
    assert.deepEqual(r.out.oppMonth, [[['2026-12'], { deals: 1 }]], 'its Created date month, read in the zone');
    assert.deepEqual(r.out.oppAge, [[[], { days_in_stage: 2 }]], 'created 29 Dec in Chicago: 2 days by the 31st (1 on the UTC day)');
    assert.equal(r.out.typedFy, 0, 'REGRESSION: a close day typed "1/1/2027" read as an instant — 31 Dec in Chicago, inside FY 2026');
    assert.equal(r.out.actFy, 1, 'an activity with only its createdAt, in Chicago\'s FY 2026');
    assert.deepEqual(r.out.actMonth, [[['2026-12'], { activities: 1 }]], 'its Date month, read in the zone');
    assert.deepEqual(r.out.leadMonth, [[['2026-12'], { leads: 1 }]], 'a lead\'s Created date month, read in the zone');
    assert.equal(r.out.accountsFy, 1, 'REGRESSION: an account created at 19:30 Chicago on 31 Dec fell outside Chicago\'s FY 2026');
    assert.deepEqual(r.out.accountMonth, [[['2026-12'], { accounts: 1 }]], 'its month is Chicago\'s December');
    assert.equal(r.out.leadsFy, 1, 'a lead whose createdAt is a Date, as the driver hands it');
    assert.deepEqual(r.out.lastActivity, [[['2026-12'], { deals: 1 }]], 'the last activity\'s month, read in the zone');
    assert.equal(r.out.noZoneFy, 0, 'the contrast: with no zone the instant is read on the function\'s UTC clock');
});

test('DELIVERY: only text that ends in a time with its offset is an instant — a typed day of any length is the day typed (dayOf, reportPeriod.js)', (t) => {
    const r = inZone('UTC', `
const { dayOf } = await import(${JSON.stringify(href('src/utils/reportPeriod.js'))});
const z = 'America/Chicago';
const out = {
    typed: ['1/1/2027', '2027-01-01 00:00:00', '01/01/2027 00:00', 'January 1, 2027'].map((s) => dayOf(s, z)),
    instants: ['2027-01-01T03:00:00Z', '2027-01-01T03:00:00+00:00', '2027-01-01T03:00:00.000+0000', '2027-01-01 03:00 z'].map((s) => dayOf(s, z)),
    date: dayOf(new Date('2027-01-01T03:00:00Z'), z),
    noZone: dayOf('2027-01-01T03:00:00Z'),
};`);
    if (r.tz !== 'UTC' && r.tz !== 'Etc/UTC') { t.skip(`child did not adopt TZ (reported ${r.tz})`); return; }
    assert.deepEqual(r.out.typed, ['2027-01-01', '2027-01-01', '2027-01-01', '2027-01-01'], 'REGRESSION: a typed day with no offset read as an instant in the zone — 31 Dec in Chicago');
    assert.deepEqual(r.out.instants, ['2026-12-31', '2026-12-31', '2026-12-31', '2026-12-31'], 'an instant with its offset (Z, +00:00, +0000) is read in the zone');
    assert.equal(r.out.date, '2026-12-31', 'a Date is an instant, read in the zone');
    assert.equal(r.out.noZone, '2027-01-01', 'the contrast: with no zone named, the instant on the UTC clock');
});

// ── GDPR ──────────────────────────────────────────────────────────────────────────────────────────────────────────────

test('GDPR: slaWordsOf counts calendar days from today to the deadline\'s day', async () => {
    const { slaWordsOf } = await imp('src/utils/dsrSla.js');
    // The deadline is stored as its due day's noon in UTC (export-dsr.mjs), and read back by its UTC day.
    assert.deepEqual(slaWordsOf('2026-12-07T12:00:00.000Z', '2026-12-07'), { text: 'Due today', overdue: false, due: '2026-12-07' });
    assert.deepEqual(slaWordsOf('2026-12-07T00:00:00.000Z', '2026-12-07'), { text: 'Due today', overdue: false, due: '2026-12-07' }, 'its first minute');
    assert.deepEqual(slaWordsOf('2026-12-07T23:59:00.000Z', '2026-12-07'), { text: 'Due today', overdue: false, due: '2026-12-07' }, 'its last minute');
    assert.deepEqual(slaWordsOf('2026-12-08T01:00:00.000Z', '2026-12-07'), { text: '1 day remaining', overdue: false, due: '2026-12-08' },
        'REGRESSION: 25 hours ahead rounded to 1, but 11 hours ahead past midnight rounded to 0 — "Due today" for tomorrow');
    assert.deepEqual(slaWordsOf('2027-01-06T12:00:00.000Z', '2026-12-07'), { text: '30 days remaining', overdue: false, due: '2027-01-06' });
    assert.deepEqual(slaWordsOf('2026-12-06T23:00:00.000Z', '2026-12-07'), { text: 'Overdue', overdue: true, due: '2026-12-06' },
        'REGRESSION: the day after the deadline read "Due today" until 12 hours past it');
    assert.deepEqual(slaWordsOf(null, '2026-12-07'), { text: '—', overdue: false, due: '' });
    assert.deepEqual(slaWordsOf('garbage', '2026-12-07'), { text: '—', overdue: false, due: '' });
    assert.equal(slaWordsOf(new Date('2026-12-09T12:00:00.000Z'), '2026-12-07').text, '2 days remaining', 'a Date as well as its text');
});

test('GDPR: the deadline\'s day is its UTC day on any clock — the day the audit row names', (t) => {
    const r = inZone('America/Chicago', `import { slaWordsOf } from ${JSON.stringify(href('src/utils/dsrSla.js'))};
const out = [slaWordsOf('2027-01-06T02:00:00.000Z', '2027-01-05'), slaWordsOf('2027-01-06T12:00:00.000Z', '2027-01-06')];`);
    if (r.tz !== 'America/Chicago') { t.skip(`child did not adopt TZ (reported ${r.tz})`); return; }
    assert.deepEqual(r.out[0], { text: '1 day remaining', overdue: false, due: '2027-01-06' },
        'REGRESSION: read on the local clock — 02:00 UTC is Chicago\'s 5 Jan evening, "Due today" a day early');
    assert.deepEqual(r.out[1], { text: 'Due today', overdue: false, due: '2027-01-06' });
});

test('GDPR: the server sends the deadline and no words of its own; the create\'s audit row names the due day', () => {
    const s = read('netlify/functions/export-dsr.mjs');
    assert.ok(!s.includes('slaLabel'), 'REGRESSION: the server\'s rounded count, sent on the GET, the create and the save');
    assert.ok(!s.includes('86400000'), 'no day counted in milliseconds');
    const post = between(s, "if (event.httpMethod === 'POST') {", "if (event.httpMethod === 'PUT') {");
    order(post, 'const dueDay = addDaysYmd(moveDayOf(data.today, new Date().toISOString().slice(0, 10)), SLA_DAYS);',
        "const slaDeadline = new Date(dueDay + 'T12:00:00Z');",
        'slaDeadline,',
        "detail: `${inserted.type} · due ${dueDay}`");
    assert.ok(!/\baddDays\(/.test(s), 'REGRESSION: creation + 30 × 24 hours, a UTC day apart from the audit row\'s across a clock change');
    assert.ok(!post.includes('slaLabel'));
    assert.ok(s.includes("import { moveDayOf } from './_stage.mjs';"));
    assert.ok(s.includes("import { addDaysYmd } from '../../src/utils/invoices.js';"));
    assert.ok(s.includes("            return { statusCode: 200, headers: HEADERS, body: JSON.stringify({ dsrQueue: rows }) };"), 'the rows as stored');
    assert.ok(s.includes('body: JSON.stringify({ dsr: inserted }),'), 'the create answers its row');
    assert.ok(s.includes('body: JSON.stringify({ dsr: updated, ...(stillHeld ? { stillHeld, notice: stillHeldWords(stillHeld) } : {}) }),'), 'the save answers its row (since §0.341 with the records an erasure leaves here)');
});

test('GDPR: the screen sends its day with the create and draws the words it counts', () => {
    const s = read('src/Tabs/settings/data/ExportDetail.jsx');
    assert.ok(s.includes("import { slaWordsOf } from '../../../utils/dsrSla.js';"));
    const save = between(s, 'const saveDsr = async (payload) => {', '\n    };');
    assert.ok(save.includes("dbFetch('/.netlify/functions/export-dsr', { method:'POST', body: JSON.stringify({ ...payload, today: todayLocal() }) })"),
        'the day beside the press, never in the held id');
    assert.ok(s.includes('const left = slaWordsOf(d.slaDeadline, todayLocal());'), 'the row counts its own days');
    assert.ok(s.includes("color: sla.overdue ? T.danger : T.inkMid }} title={sla.due ? `Due ${sla.due}` : undefined}>{sla.text}</td>"));
    assert.ok(!s.includes('slaLabel'), 'REGRESSION: the server\'s words drawn as sent');
});

test('GDPR: the audit row\'s due day, run — the screen\'s day plus 30 calendar days, a day the server cannot place its own', async () => {
    const { addDaysYmd } = await imp('src/utils/invoices.js');
    const { moveDayOf } = await imp('netlify/functions/_stage.mjs');
    assert.equal(addDaysYmd(moveDayOf('2026-12-07', '2026-12-08'), 30), '2027-01-06', 'an evening west of UTC: the screen\'s day');
    assert.equal(addDaysYmd(moveDayOf('2026-11-01', '2026-11-03'), 30), '2026-12-03', 'a day further than one from the server\'s: the server\'s');
    assert.equal(addDaysYmd(moveDayOf(undefined, '2026-12-08'), 30), '2027-01-07', 'none sent: the server\'s');
});

// ── QUOTE EMAIL ───────────────────────────────────────────────────────────────────────────────────────────────────────

test('QUOTE EMAIL: Valid Until is the stored day, read at local noon — never UTC midnight printed on the function\'s clock', (t) => {
    const s = read('netlify/functions/quote-email.mjs');
    assert.ok(s.includes("const validUntil = parseLocalDate(quote.validUntil)?.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) || null;"));
    assert.ok(!s.includes('new Date(quote.validUntil)'), 'REGRESSION: a stored day handed whole to new Date');
    assert.ok(s.includes("import { parseLocalDate } from '../../src/utils/dateLocal.js';"));
    const r = inZone('America/Chicago', `import { parseLocalDate } from ${JSON.stringify(href('src/utils/dateLocal.js'))};
const o = { year: 'numeric', month: 'long', day: 'numeric' };
const out = { now: parseLocalDate('2026-12-31')?.toLocaleDateString('en-US', o) || null, old: new Date('2026-12-31').toLocaleDateString('en-US', o),
    none: parseLocalDate('')?.toLocaleDateString('en-US', o) || null };`);
    if (!r.tz.includes('Chicago')) { t.skip(`child did not adopt TZ (reported ${r.tz})`); return; }
    assert.equal(r.out.now, 'December 31, 2026');
    assert.equal(r.out.old, 'December 30, 2026', 'the old read: the day before, on a clock west of UTC — the contrast');
    assert.equal(r.out.none, null);
});

// ── PIPELINE ──────────────────────────────────────────────────────────────────────────────────────────────────────────

test('PIPELINE: a Pipeline export is recorded from an Admin or a Manager alone — the roles its button is drawn for', async () => {
    const { mayExport, EXPORT_KINDS } = await imp('netlify/functions/_exportAudit.mjs');
    const ROLES = ['Admin', 'Manager', 'User', 'Dispatcher', 'Technician', 'ReadOnly', 'Nonsense', undefined];
    assert.deepEqual(ROLES.map((r) => mayExport('pipeline', r)), [true, true, false, false, false, false, false, false],
        'REGRESSION: a Sales Rep\'s own request filed a Pipeline export no screen of theirs makes');
    assert.deepEqual(EXPORT_KINDS.pipeline.gate, ['Admin', 'Manager']);
    // The button's own rule: canSeeAll, Admin or Manager (App.jsx).
    assert.ok(read('src/Tabs/PipelineTab.jsx').includes('                    {canSeeAll && (\n                        <button\n                            onClick={handleExport}'));
    assert.ok(read('src/App.jsx').includes("canSeeAll: userRole === 'Admin' || userRole === 'Manager',"));
});
