/**
 * report-deliveries.mjs — a saved report, run and sent on its schedule
 * (state §0.135; Jeff: "Saved reports: sharing, scheduled email or Slack
 * delivery, pin to dashboard").
 *
 * Runs every five minutes (netlify.toml; hourly until §0.140, when the time
 * became any minute), wrapped in the heartbeat like every other scheduled
 * function — so only the site whose JOBS_ENABLED is "true" runs it, and the
 * Jobs tile says when it last did. For every saved report whose
 * config.delivery is enabled and DUE at this run in its own timezone
 * (src/utils/reportDelivery.js decides: from the scheduled minute for a short
 * window; a send inside the cadence's window is never repeated), the report
 * is RUN on the server with the same pure engine
 * the Reports tab uses (src/utils/reportQuery.js) over what the OWNER's Reports
 * tab shows them (reportScope.js, state §0.364) — and sent: by email to the
 * roster members the schedule names (their addresses read from THIS org's
 * roster, never from the schedule), and/or to the workspace's Slack webhook.
 * A scheduled run takes its slot (lastRunAt) before anything goes out, so a
 * schedule's slot is sent at most once; the outcome is stamped onto the
 * schedule after (lastSentAt for any send, lastDeliveredAt for a SCHEDULED
 * one, and lastError).
 *
 * `deliverReport` is also what the endpoint's "Send now" calls (saved-reports
 * ?action=deliver) — one path for both, like train-lead-model and the batch.
 *
 * Tenant safety: every row carries its org; the owner, the recipients, the
 * data and the settings are read BY THAT ROW'S ORG; the stamp is written by id
 * AND org.
 */
import { db } from '../../db/index.js';
import { savedReports, users, settings as settingsTable, opportunities, accounts, contacts, leads, activities } from '../../db/schema.js';
import { eq, and, or, isNull, sql } from 'drizzle-orm';
import { sendEmail, emailTemplates } from './send-email.mjs';
import { sendSlackToOrg } from './send-slack.mjs';
import { withHeartbeat } from './_heartbeat.mjs';
import { writeAudit } from './_lib.mjs';
import { faultOf } from './_faults.mjs';
import { runReport, listsReadBy } from '../../src/utils/reportQuery.js';
import { roleGateOf, reportDataIn } from '../../src/utils/reportScope.js';
import { crmReadScope, dealVisibleTo } from '../../src/utils/roles.js';
import { fiscalStartOf } from '../../src/utils/quarters.js';
import {
    cleanDelivery, deliveryDue, deliveryHasChannel, deliveryToday, deliveryTable, deliveryHtmlTable, slackBlocksForReport, periodLabel, noAddresses, TEMPLATE_NOT_SENT,
} from '../../src/utils/reportDelivery.js';

import { isPlaceholderEmail } from '../../src/utils/orgIdentity.js';
import { outcomeOfSend } from '../../src/utils/sendOutcome.js';

const siteUrl = () => (process.env.APP_URL || process.env.URL || 'https://salespipelinetracker.com').replace(/\/$/, '');
const isPlaceholder = (email) => !email || isPlaceholderEmail(email);

/** The org's members, in the shape the screens hold them (users.mjs's directory): the owner, the recipients and the names drawn. */
const rosterOf = (orgId) => db.select({
    id: users.id, name: users.name, email: users.email, active: users.active, role: users.role, team: users.team,
    clerkUserId: users.clerkUserId, teamId: sql`${users.profile}->>'teamId'`,
}).from(users).where(eq(users.orgId, orgId));

/**
 * What the owner's Reports tab runs the report over (state §0.364; Jeff, Q14: "it sends what that person's own Reports tab
 * shows them"): the lists their GETs hand them, narrowed by the tab's own rule (reportScope.js roleGateOf, reportDataIn) —
 * an Admin and a Dispatcher the org, a Manager their team and themselves, anyone else their own records by id. Only the
 * lists the report reads (`def`; none named: every one). The links are the whole lists they may read: a rep's GETs hand
 * them the unassigned accounts and contacts too, and the unassigned deals where the Admin's switch does — and no
 * colleague's. Their rows, as everywhere, are their own.
 */
export async function loadReportData(orgId, owner, { def = null, roster = null } = {}) {
    const members = roster || await rosterOf(orgId);
    const own = crmReadScope(owner?.role) !== 'all';
    const reads = def ? listsReadBy(def) : ['opportunities', 'accounts', 'contacts', 'leads', 'activities'];
    const mine = (table) => eq(table.ownerId, owner.id);
    const list = (name, table, scope) => (!reads.includes(name) ? []
        : own ? db.select().from(table).where(and(eq(table.orgId, orgId), scope(table)))
        : db.select().from(table).where(eq(table.orgId, orgId)));
    const orOpen = (table) => or(mine(table), isNull(table.ownerId));
    const [opps, accts, people, lds, acts, srows] = await Promise.all([
        list('opportunities', opportunities, orOpen), list('accounts', accounts, orOpen), list('contacts', contacts, orOpen),
        list('leads', leads, mine), list('activities', activities, mine),
        db.select().from(settingsTable).where(eq(settingsTable.orgId, orgId)),
    ]);
    const srow = srows[0] || null;
    const extra = srow?.extra || {};
    const deals = opps.filter(o => dealVisibleTo(o, { role: owner?.role, callerId: owner?.id, unassignedVisible: extra.unassignedDealsVisibleToReps === true }));
    // No address and no sign-in id goes into a table: the engine is handed what a screen's directory holds.
    const directory = members.map(({ email: _e, clerkUserId: _c, ...m }) => m);
    const settings = { ...extra, fiscalYearStart: srow?.fiscalYearStart || '', users: directory };
    const gate = roleGateOf(owner?.role, { me: owner?.id, users: directory, teams: extra.teams });
    return {
        ...reportDataIn({ opportunities: deals, accounts: accts, contacts: people, leads: lds, activities: acts, settings }, gate, { orgId, role: owner?.role }),
        fiscalStart: fiscalStartOf(srow?.fiscalYearStart),
    };
}

// ── The slot and the stamp (state §0.364, guide §18b138 rule 4) ──────────────
const UNFINISHED = 'The last run did not finish — some of it may have been sent.';   // until the run's own stamp replaces it
const DELIVERY = sql`${savedReports.config}->'delivery'`;
/** The slot, taken before anything goes out: by id and org, and only while the schedule is the one this run read. A run that
 *  finds it changed, or another run's claim on it, sends nothing. → whether it is this run's. */
async function claimSlot(row, now) {
    const [held] = await db.update(savedReports)
        .set({ config: sql`jsonb_set(${savedReports.config}, '{delivery}', (${DELIVERY}) || ${JSON.stringify({ lastRunAt: now.toISOString(), lastError: UNFINISHED })}::jsonb)` })
        .where(and(eq(savedReports.id, row.id), eq(savedReports.orgId, row.orgId), sql`${DELIVERY} = ${JSON.stringify(row.config.delivery)}::jsonb`))
        .returning({ id: savedReports.id });
    return !!held;
}
/** How it went: the stamps alone, merged over the schedule as it stands — one changed since keeps its change, one removed
 *  stays removed. → the schedule as stored, null when there is none now. */
async function stampRun(row, stamps) {
    const [held] = await db.update(savedReports)
        .set({ config: sql`jsonb_set(${savedReports.config}, '{delivery}', (${DELIVERY}) || ${JSON.stringify(stamps)}::jsonb)`, updatedAt: new Date() })
        .where(and(eq(savedReports.id, row.id), eq(savedReports.orgId, row.orgId), sql`jsonb_typeof(${DELIVERY}) = 'object'`))
        .returning({ config: savedReports.config });
    return cleanDelivery(held?.config?.delivery);
}

const logRun = (row, delivered, detail) => writeAudit(row.orgId, {
    action: delivered ? 'report_delivery.sent' : 'report_delivery.failed',
    entityType: 'report_delivery', entityId: row.id, entityName: row.name, detail: detail.slice(0, 300),
    userId: null, userName: 'Report delivery job',
});

/**
 * Run one saved report and send it where its schedule says.
 * → { ok, sent: { email: [names], slack: bool }, errors: [], rows } — by member name (state §0.298): a Send now's answer is
 *   read by the report's owner, or an Admin who pressed it, its last error by every reader of a shared report; a rep's directory carries no address (§0.193).
 */
export async function deliverReport(row, { now = new Date(), trigger = 'schedule' } = {}) {
    const d = cleanDelivery(row?.config?.delivery);
    const refused = (words) => ({ ok: false, sent: { email: [], slack: false }, errors: [words], rows: 0 });
    if (!d) return refused('This report has no delivery schedule.');
    const scheduled = trigger === 'schedule';
    // A run the schedule asked for that cannot be: said on the schedule and in the log, once a slot — never a line only the server sees.
    const stopped = async (words) => {
        if (!scheduled) return refused(words);
        if (!await claimSlot(row, now)) return { ...refused(words), taken: true };
        await stampRun(row, { lastError: words });
        await logRun(row, false, `Not sent: ${words}`);
        return refused(words);
    };
    if (!deliveryHasChannel(d)) return refused('The schedule has no recipients — pick people for the email, or turn Slack on.');
    if (row.config.templateId) return stopped(TEMPLATE_NOT_SENT);
    const roster = await rosterOf(row.orgId);
    const owner = roster.find(u => u.clerkUserId && u.clerkUserId === row.ownerId);
    if (!owner) return stopped('The report’s owner is not on this workspace’s roster.');
    if (owner.active === false) return stopped('The report’s owner is not an active member of this workspace.');
    if (crmReadScope(owner.role) === 'none') return stopped('The report’s owner is a Technician, whose role opens no reports.');

    const period = row.filters?.period || 'all';
    const from = row.filters?.from || '', to = row.filters?.to || '';
    const def = { source: row.source, dims: Array.isArray(row.dims) ? row.dims : [], metrics: Array.isArray(row.metrics) ? row.metrics : [], period, from, to, where: row.filters?.where || [], limit: 200 };
    const data = await loadReportData(row.orgId, owner, { def, roster });
    // The whole saved definition runs — the period, its custom bounds and the
    // row filters (§0.139) — so the table sent is the picture the builder showed —
    // on the delivery's own day in its own zone (state §0.338), the day it is due on, each record's instant read in
    // that zone too (a zone no one knows, or none, UTC — on both sides).
    const result = runReport(
        def,
        data, { fiscalStart: data.fiscalStart, today: deliveryToday(d, now), timezone: d.timezone || 'UTC' });
    const table = deliveryTable(result);
    const url = siteUrl();
    const sent = { email: [], slack: false };
    const errors = [];
    let maybe = false;   // one whose send failed may have gone all the same (sendOutcome.js)
    // Everything that can fail before a send has been done: now the slot (state §0.364).
    if (scheduled && !await claimSlot(row, now)) return { ok: false, taken: true, sent, errors: ['The schedule was changed, or another run has this slot.'], rows: 0 };

    const recipients = roster.filter(u => d.emailTo.includes(u.id) && u.active !== false && !isPlaceholder(u.email));
    if (d.emailTo.length && !recipients.length) errors.push('None of the chosen recipients is an active member with an email address.');
    for (const r of recipients) {
        try {
            const tpl = emailTemplates.reportDelivery({
                name: row.name, source: row.source, period: periodLabel(period, from, to), ownerName: owner.name,
                tableHtml: deliveryHtmlTable(table), count: table.count, url, cadence: d.cadence, trigger, orgId: row.orgId,
            });
            await sendEmail({ to: r.email, ...tpl });
            sent.email.push(r.name || 'A member');
        } catch (e) { maybe ||= outcomeOfSend(e) === 'unknown'; errors.push(`email to ${r.name || 'a member'}: ${noAddresses(String(e.message || e)).slice(0, 120)}`); }
    }
    if (d.slack) {
        const how = {};
        const posted = await sendSlackToOrg(row.orgId, slackBlocksForReport({ name: row.name, source: row.source, period, from, to, ownerName: owner.name, table, url }), undefined, how);
        if (posted) sent.slack = true;
        else { maybe ||= how.outcome === 'unknown'; errors.push('Slack: this workspace has no Slack webhook connected, or the post failed.'); }
    }

    const delivered = sent.email.length > 0 || sent.slack;
    // A scheduled send stamps lastDeliveredAt (the dedup key); ANY send stamps
    // lastSentAt (the dialog's "Last sent"). A Send now must never count as the
    // day's scheduled delivery — it did until 15 Sep and a 12:00 schedule was
    // skipped as "already delivered this window" after an 11:29 Send now.
    // A run of which nothing went, and nothing may have, gives its slot back: the window's next run tries again.
    const stored = await stampRun(row, {
        ...(delivered ? { lastSentAt: now.toISOString() } : {}),
        ...(delivered && scheduled ? { lastDeliveredAt: now.toISOString() } : {}),
        ...(scheduled && !delivered && !maybe ? { lastRunAt: d.lastRunAt } : {}),
        lastError: errors.length ? errors.join(' | ').slice(0, 300) : null,
    });
    // A scheduled send is the JOB's event in the org's audit log, named as such
    // (§0.143); a Send now is the endpoint's, under the caller's name.
    if (scheduled) await logRun(row, delivered, delivered ? `Sent to ${[...sent.email, ...(sent.slack ? ['Slack'] : [])].join(', ')} — ${table.count} rows` : `Not sent: ${errors.join(' | ')}`);
    return { ok: errors.length === 0, sent, errors, rows: table.count, delivery: stored };
}

// The run itself; `handler` is this wrapped in the heartbeat.
const run = async () => {
    const now = new Date();
    // Every org's reports in one read — the job is the one reader across
    // tenants, like the digest; each row is then handled BY ITS OWN ORG.
    const rows = await db.select().from(savedReports);
    let due = 0, sent = 0, failed = 0, threw = 0, taken = 0;
    for (const row of rows) {
        const d = row.config?.delivery;
        if (!d || d.enabled !== true) continue;
        const { due: isDue } = deliveryDue(d, now);
        if (!isDue) continue;
        due++;
        try {
            const r = await deliverReport(row, { now, trigger: 'schedule' });
            if (r.ok) sent++; else if (r.taken) taken++; else { failed++; console.warn(`report-deliveries: ${row.id} (${row.orgId}) — ${r.errors.length} problem(s), on the report's last error`); }
        } catch (e) {
            // A report whose org could not be read (its owner, recipients, data) or whose stamp could not be written
            // never stops the next; the run then answers 500 (state §0.309). A schedule refused by its own setup
            // (no recipients, Slack not connected) is its lastError, not a failure of the run. Netlify retries a 500
            // (state §0.101): a report that reached its sends holds its slot, so a retry sends it no second time, its
            // stamp written or not (state §0.364); one whose reads failed holds none and is tried again.
            failed++; threw++;
            console.error(`report-deliveries: ${row.id} (${row.orgId}) threw:`, faultOf(e));
        }
    }
    console.log(`report-deliveries: ${rows.length} reports read, ${due} due, ${sent} sent, ${failed} failed at ${now.toISOString()}`);
    const counts = { reports: rows.length, due, sent, failed, taken, threw, at: now.toISOString() };
    if (threw) return { statusCode: 500, body: JSON.stringify({ ...counts, error: `${threw} report(s) could not be read, run or stamped` }) };
    return { statusCode: 200, body: JSON.stringify(counts) };
};

export const handler = withHeartbeat('report-deliveries', run);
