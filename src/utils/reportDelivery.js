// reportDelivery.js — a saved report's scheduled delivery, and how a report
// result reads outside the app (state §0.135; Jeff: "Saved reports: sharing,
// scheduled email or Slack delivery, pin to dashboard"). Pure: no React, no
// db. Shared by the saved-reports endpoint (validates what a member may store),
// the hourly report-deliveries job (decides what is due, renders what is sent),
// the library card (says what a schedule means) and the tests.
//
// The schedule lives at saved_reports.config.delivery — no new column — and is
// an ALLOWLISTED shape (guide §18b37: configuration that drives a write is a
// request): cadence, hour, minute, weekday, day-of-month, timezone, the roster
// ids the email goes to, whether Slack posts. Nothing else is stored, whatever
// arrives.
//
// The time is to the minute (§0.140 — Jeff: "can we make the AT a selectable
// time where users can include any time they want"): the job runs every five
// minutes and a delivery is due from its minute for DELIVERY_WINDOW_MIN
// minutes — long enough for three runs to try, short enough that a schedule
// saved at 15:00 for 08:00 does NOT fire at 15:05 (the hourly job's
// "clock.hour === d.hour" had that property by accident; the window keeps it
// on purpose). A schedule stored before §0.140 has no minute and reads as :00.
import { chartData, formatMetric, formatKey, REPORT_PERIODS, groupsOf, cutRows } from './reportQuery.js';
import { escapeHtml as escHtml, escapeMrkdwn, cutMrkdwn, cutText } from './escapeMarkup.js';
import { dayInZone, parseLocalDate } from './dateLocal.js';

export const DELIVERY_CADENCES = Object.freeze([
    Object.freeze({ id: 'daily',   label: 'Every day' }),
    Object.freeze({ id: 'weekly',  label: 'Every week' }),
    Object.freeze({ id: 'monthly', label: 'Every month' }),
]);
export const WEEKDAYS = Object.freeze(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);
export const MAX_DELIVERY_ROWS = 25;   // what a Slack message and an email table carry; the app has the rest
export const DELIVERY_WINDOW_MIN = 15; // minutes after the scheduled time during which a run may send it (three five-minute runs)
export const DELIVERY_RUN_EVERY_MIN = 5;   // the job's cadence (netlify.toml, jobHealth.js) — the words on the dialog read it

// A template (t1-t6) is a screen of the app's own, not a definition the engine runs (state §0.364): its Deliver is not offered,
// a schedule on one is refused, and one stored before is stopped at its time with these words.
export const TEMPLATE_NOT_SENT = 'This report is a template — it opens in Reports and cannot be sent on a schedule.';

const intIn = (v, lo, hi, dflt) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : dflt; };

/** Is this an IANA zone Intl knows? ('UTC' is always fine.) */
export function isTimezone(tz) {
    if (typeof tz !== 'string' || !tz) return false;
    try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; }
}

/**
 * The stored shape, from whatever the client sent. `null` when there is no
 * delivery at all (the key absent, or not an object). The result is what the
 * endpoint writes and what the job reads — never the raw body.
 */
export function cleanDelivery(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const cadence = DELIVERY_CADENCES.some(c => c.id === raw.cadence) ? raw.cadence : 'weekly';
    const emailTo = Array.isArray(raw.emailTo) ? [...new Set(raw.emailTo.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim()))].slice(0, 50) : [];
    return {
        enabled:    raw.enabled === true,
        cadence,
        hour:       intIn(raw.hour, 0, 23, 8),
        minute:     intIn(raw.minute, 0, 59, 0),
        weekday:    intIn(raw.weekday, 0, 6, 1),
        dayOfMonth: intIn(raw.dayOfMonth, 1, 28, 1),
        timezone:   isTimezone(raw.timezone) ? raw.timezone : 'UTC',
        emailTo,
        slack:      raw.slack === true,
        // Stamped by the job, never by the client: kept when present, else null.
        // lastDeliveredAt is the last SCHEDULED send — the dedup key deliveryDue
        // reads. lastSentAt is any send, "Send now" included — the words on the
        // dialog. They were one stamp until 15 Sep: a Send now at 11:29 marked the
        // day's 12:00 schedule "already delivered this window" and it never went
        // (observed on prod, Jeff: "they do not seem to be being sent").
        // lastRunAt is the last run that TOOK a slot, sent or not (state §0.364): claimed before anything goes out.
        lastRunAt:       typeof raw.lastRunAt === 'string' ? raw.lastRunAt : null,
        lastDeliveredAt: typeof raw.lastDeliveredAt === 'string' ? raw.lastDeliveredAt : null,
        lastSentAt:      typeof raw.lastSentAt === 'string' ? raw.lastSentAt : null,
        lastError:       typeof raw.lastError === 'string' ? raw.lastError.slice(0, 300) : null,
    };
}

/** A schedule with nothing to send to is not a schedule. */
export function deliveryHasChannel(d) {
    return !!d && (d.slack === true || (Array.isArray(d.emailTo) && d.emailTo.length > 0));
}

/** The local wall clock in a zone: { hour, minute, weekday (0 = Sunday), day }. Falls back to UTC. */
export function localClock(now, timezone) {
    const d = now instanceof Date ? now : new Date(now);
    const tz = isTimezone(timezone) ? timezone : 'UTC';
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: 'numeric', hour12: false, weekday: 'short', day: 'numeric' }).formatToParts(d);
    const get = (t) => parts.find(p => p.type === t)?.value;
    const rawHour = parseInt(get('hour'), 10);
    const hour = rawHour === 24 ? 0 : (Number.isFinite(rawHour) ? rawHour : d.getUTCHours());
    const rawMinute = parseInt(get('minute'), 10);
    const minute = Number.isFinite(rawMinute) ? rawMinute : d.getUTCMinutes();
    const weekday = Math.max(0, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')));
    const day = parseInt(get('day'), 10) || d.getUTCDate();
    return { hour, minute, weekday, day };
}

/**
 * The day a delivery runs its report on (state §0.338, guide §18b169; "Found by §0.337's map" (24)): the delivery's own
 * day in its own zone, as a Date at that day's local noon — so runReport's period ("This fiscal year", Q1-Q4) and its
 * day counts (Days in stage, days since the last activity) read the day the schedule is due on, as deliveryDue reads
 * the hour. It was the function's clock: a delivery due on the evening of the fiscal year's last day, west of UTC,
 * counted the next year. A delivery naming no zone it can read is UTC's, as cleanDelivery stores it.
 */
export function deliveryToday(delivery, now = new Date()) {
    const d = delivery || {};
    return parseLocalDate(dayInZone(now, d.timezone));
}

/** "08:30" for a schedule's hour and minute. */
export const timeLabel = (hour, minute = 0) => `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

// The gap under which a second send in the same window is the same send: the
// job runs every five minutes and Netlify's cron is not to the second, so
// "not within the last 20 hours" is what "once a day" means here.
const MIN_GAP_MS = { daily: 20 * 3600e3, weekly: 6 * 86400e3, monthly: 27 * 86400e3 };

/**
 * Whether a delivery fires at this run. Pure: the schedule, the clock, and
 * when it last went out. → { due, reason }
 */
export function deliveryDue(delivery, now = new Date(), lastDeliveredAt = delivery?.lastDeliveredAt) {
    const d = cleanDelivery(delivery);
    if (!d) return { due: false, reason: 'no delivery' };
    if (!d.enabled) return { due: false, reason: 'off' };
    if (!deliveryHasChannel(d)) return { due: false, reason: 'no recipients' };
    const clock = localClock(now, d.timezone);
    // Due from the scheduled minute for DELIVERY_WINDOW_MIN minutes — not before, not the rest of the day.
    const target = d.hour * 60 + d.minute;
    const local = clock.hour * 60 + clock.minute;
    if (local < target || local >= target + DELIVERY_WINDOW_MIN) return { due: false, reason: `not the time (${timeLabel(clock.hour, clock.minute)} in ${d.timezone}, wants ${timeLabel(d.hour, d.minute)})` };
    if (d.cadence === 'weekly' && clock.weekday !== d.weekday) return { due: false, reason: `not the day (${WEEKDAYS[clock.weekday]}, wants ${WEEKDAYS[d.weekday]})` };
    if (d.cadence === 'monthly' && clock.day !== d.dayOfMonth) return { due: false, reason: `not the day of month (${clock.day}, wants ${d.dayOfMonth})` };
    const last = lastDeliveredAt ? Date.parse(lastDeliveredAt) : NaN;
    const nowMs = (now instanceof Date ? now : new Date(now)).getTime();
    // A slot is taken once (state §0.364): one a run claimed that day at or after its minute is done, whatever became of the
    // send. Read off the wall clock, so a time that comes twice the night the clocks go back is one slot. A schedule moved to
    // a later time the same day is another.
    const ran = dayInZone(d.lastRunAt, d.timezone) === dayInZone(now, d.timezone) ? localClock(d.lastRunAt, d.timezone) : null;
    if (ran && ran.hour * 60 + ran.minute >= target) return { due: false, reason: 'already run at this time' };
    if (Number.isFinite(last) && nowMs - last < MIN_GAP_MS[d.cadence]) return { due: false, reason: 'already delivered this window' };
    return { due: true, reason: 'due' };
}

/** One line for the card: "Every week · Monday 08:30 America/Chicago · email to 2 · Slack". */
export function deliverySummary(delivery) {
    const d = cleanDelivery(delivery);
    if (!d) return 'Not scheduled';
    const cadence = DELIVERY_CADENCES.find(c => c.id === d.cadence)?.label || d.cadence;
    const when = d.cadence === 'weekly' ? `${WEEKDAYS[d.weekday]} ` : d.cadence === 'monthly' ? `day ${d.dayOfMonth} ` : '';
    const hour = timeLabel(d.hour, d.minute);
    const to = [];
    if (d.emailTo.length) to.push(`email to ${d.emailTo.length}`);
    if (d.slack) to.push('Slack');
    const base = `${cadence} · ${when}${hour} ${d.timezone}`;
    if (!d.enabled) return `${base} · off`;
    return `${base} · ${to.length ? to.join(' · ') : 'no recipients'}`;
}

/** The words with every email address taken out (state §0.298): a delivery's last error is read by whoever the report is shared with. */
export const noAddresses = (words) => (typeof words === 'string' ? words.replace(/[^\s<>"'(),;:]+@[^\s<>"'(),;:]+/g, 'a member') : words);

/**
 * A report result as a plain table: the dimension labels then the metric
 * labels as the header; one row per group, formatted; a total row when the
 * engine gave one. Capped at MAX_DELIVERY_ROWS with `more` saying how many the
 * app still has — of every group the engine found (groupsOf), never of the rows
 * it was handed: a delivery runs with a limit of 200, so 669 groups read "175
 * more" (state §0.353). `listed` is how many the engine handed over — what the
 * app lists too, at the same limit; the line says so when there were more.
 * An Activity report by month keeps its latest months (cutRows, state §0.363): `latest`, `part` and `undated` word the line.
 */
export function deliveryTable(result) {
    const dims = Array.isArray(result?.dims) ? result.dims : [];
    const metrics = Array.isArray(result?.metrics) ? result.metrics : [];
    const rows = Array.isArray(result?.rows) ? result.rows : [];
    const header = [...dims.map(d => d.label), ...metrics.map(m => m.label)];
    const cut = cutRows({ source: result?.source, dims }, rows, MAX_DELIVERY_ROWS);
    const body = cut.rows.map(r => [
        ...dims.map((d, i) => formatKey(d, r.keys?.[i])),
        ...metrics.map(m => formatMetric(r.values?.[m.id], m.format)),
    ]);
    const totals = result?.totals && metrics.length
        ? [...dims.map((_, i) => (i === 0 ? 'Total' : '')), ...metrics.map(m => formatMetric(result.totals[m.id], m.format))]
        : null;
    return { header, body, totals, more: Math.max(0, groupsOf(result) - body.length), listed: rows.length, groups: groupsOf(result), count: result?.count ?? rows.length,
        latest: cut.latest || result?.latest === true, part: cut.part ? formatKey(dims[0], cut.part) : '', undated: cut.undated + (result?.undated || 0) };
}

// A cell cut to its column by whole characters (state §0.329): a cut between an emoji's two halves left half of it, which
// the sender takes out (fitSlackBlocks), and every later column on the row then stood one place left. The space it
// leaves is padded like any other.
const pad = (s, n) => {
    let t = String(s ?? '');
    if (t.length > n) {
        t = t.slice(0, n);
        const last = t.charCodeAt(n - 1);
        if (last >= 0xd800 && last <= 0xdbff) t = t.slice(0, -1);
    }
    return t.padEnd(n);
};
// A cell is one line (state §0.329): a name holding a line break split its row in two in Slack's code block — misaligned,
// and cut between its halves there, as slackTableText keeps whole lines. Every other space but a space's own (a tab, a
// form feed) is one too: a tab stood one column in the count and jumped to the next tab stop in the block.
const oneLine = (cells) => cells.map(c => String(c ?? '').replace(/\s*[\r\n]+\s*/g, ' ').replace(/[^\S ]/g, ' '));
const TEXT_COLUMN = 28;   // the widest a column of it is
// One of several members of one name (recordOwner.js memberLabels) keeps the place that tells them apart: their name is cut,
// not it (state §0.364) — two rows read the same from a name of 19 letters.
const placeKept = (cell) => cell.replace(/^(.*) \(member (\d+ of \d+) of this name\)$/, (_, name, place) => `${pad(name, TEXT_COLUMN - place.length - 3).trimEnd()} (${place})`);

/**
 * The "more rows" words (state §0.353): the rows the app still has; when the engine found more groups than it lists
 * (a delivery and the app's table each list the top 200), it says how many it lists — never "in the app" for rows the
 * app does not list. Of a table that kept its latest months (state §0.363) they are the earlier ones, with any of a month
 * shown in part — named, as Home and the builder name it — and any of no day.
 */
export const moreWords = (table) => {
    const s = table.more === 1 ? '' : 's';
    const also = [table.part && `of ${table.part}`, table.undated && 'with no day'].filter(Boolean);
    const rows = !table.latest ? `${table.more} more row${s}` : also.length ? `${table.more} more row${s} (${['earlier', ...also].join(', or ')})` : `${table.more} earlier row${s}`;
    return Number.isInteger(table.groups) && Number.isInteger(table.listed) && table.groups > table.listed
        ? `${rows}; the app lists the ${table.latest ? 'latest' : 'top'} ${table.listed}` : `${rows} in the app`;
};

/** The table as monospace text, for Slack's code block (the email draws deliveryHtmlTable). */
export function deliveryText(given) {
    if (!given?.header?.length) return 'Nothing in this period.';
    const table = { ...given, header: oneLine(given.header), body: (given.body || []).map(r => oneLine(r).map(placeKept)), totals: given.totals ? oneLine(given.totals) : null };
    const cols = table.header.map((h, i) => Math.min(TEXT_COLUMN, Math.max(String(h).length, ...table.body.map(r => String(r[i] ?? '').length), ...(table.totals ? [String(table.totals[i] ?? '').length] : []))));
    const line = (cells) => cells.map((c, i) => pad(c, cols[i])).join('  ').trimEnd();
    const out = [line(table.header), line(cols.map(n => '-'.repeat(n)))];
    for (const r of table.body) out.push(line(r));
    if (table.totals) out.push(line(table.totals));
    if (table.more > 0) out.push(`… ${moreWords(table)}`);
    return out.join('\n');
}

/**
 * The period's label, from the engine's own list — and a custom range as its
 * two days ("2026-09-01 to 2026-09-15"). The first delivered custom-range
 * report (Jeff's, 15 Sep) read "All time" in the email while its rows were
 * the fortnight's: the label ignored the bounds the run used.
 */
export function periodLabel(period, from = '', to = '') {
    if (period === 'custom') return `${from || '…'} to ${to || '…'}`;
    return REPORT_PERIODS.find(p => p.value === (period || 'all'))?.label || 'All time';
}

// The table escaped for Slack's code block, whole lines only (state §0.329): an escape grows a cell, so a table that
// no longer fits keeps the lines that do and says the rest is in the app — never its totals or its "more rows" line
// dropped unsaid, never a row or an entity cut in half.
export const SLACK_TABLE_CUT = '… the rest is in the app';
export function slackTableText(text, max) {
    const lines = String(text ?? '').split('\n').map(escapeMrkdwn);
    const all = lines.join('\n');
    if (all.length <= max) return all;
    const kept = [];
    let len = 0;
    for (const l of lines) {
        const add = (kept.length ? 1 : 0) + l.length;
        if (len + add + 1 + SLACK_TABLE_CUT.length > max) break;
        kept.push(l);
        len += add;
    }
    // Not even the header line fits: as much of it as does, and no more than the words where nothing can (state §0.428).
    const room = max - SLACK_TABLE_CUT.length - 1;
    if (!kept.length) return room > 0 ? `${cutMrkdwn(lines[0], room)}\n${SLACK_TABLE_CUT}` : cutMrkdwn(SLACK_TABLE_CUT, max);
    return [...kept, SLACK_TABLE_CUT].join('\n');
}

/**
 * Slack Block Kit for a delivered report: a header, a context line, the table
 * in a code block (Slack has no tables), a button to the app.
 */
// Every field Slack parses as mrkdwn is escaped (state §0.329): the report's name, source, a custom period's days,
// its owner's name and the table's cells, in the code block too; the header is plain_text, left as typed.
export function slackBlocksForReport({ name, source, period, from = '', to = '', ownerName, table, url }) {
    const text = deliveryText(table);
    const label = periodLabel(period, from, to);
    const blocks = [
        { type: 'header', text: { type: 'plain_text', text: cutText(name || 'Report', 150), emoji: false } },
        { type: 'context', elements: [{ type: 'mrkdwn', text: `${escapeMrkdwn(source || 'Opportunities')} · ${escapeMrkdwn(label)}${ownerName ? ` · saved by ${escapeMrkdwn(ownerName)}` : ''} · ${escapeMrkdwn(table?.count ?? 0)} row${table?.count === 1 ? '' : 's'} in the period` }] },
        // A section's text is 3,000 at most: the code block's fences are six of them.
        { type: 'section', text: { type: 'mrkdwn', text: '```' + slackTableText(text, 2994) + '```' } },
    ];
    if (url) blocks.push({ type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: 'Open in Accelerep', emoji: false }, url }] });
    return { text: `${escapeMrkdwn(name || 'Report')} — ${escapeMrkdwn(source || 'Opportunities')} · ${escapeMrkdwn(label)}`, blocks };
}

/** The table as an HTML fragment for the email (every cell escaped). */
export function deliveryHtmlTable(table) {
    if (!table?.header?.length) return '<p>Nothing in this period.</p>';
    const th = table.header.map(h => `<th style="text-align:left;padding:6px 10px;border-bottom:2px solid #e5e7eb;font-size:12px;color:#4a4a6a">${escHtml(h)}</th>`).join('');
    const tr = (cells, bold = false) => `<tr>${cells.map(c => `<td style="padding:6px 10px;border-bottom:1px solid #e5e7eb;font-size:13px;${bold ? 'font-weight:700;' : ''}color:#1a1a2e">${escHtml(c)}</td>`).join('')}</tr>`;
    const rows = table.body.map(r => tr(r)).join('');
    const totals = table.totals ? tr(table.totals, true) : '';
    const more = table.more > 0 ? `<p style="font-size:12px;color:#4a4a6a">… ${escHtml(moreWords(table))}.</p>` : '';
    return `<table style="border-collapse:collapse;width:100%"><thead><tr>${th}</tr></thead><tbody>${rows}${totals}</tbody></table>${more}`;
}

// Re-exported so a caller that has a result but not the engine can still chart it.
export { chartData };
