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
 * the Reports tab uses (src/utils/reportQuery.js) over the OWNER's read of the
 * org — the whole org when the owner's role can see all (the server's rule for
 * a Manager, CLAUDE.md), else the owner's own rows — and sent: by email to the
 * roster members the schedule names (their addresses read from THIS org's
 * roster, never from the schedule), and/or to the workspace's Slack webhook.
 * The outcome is stamped back onto the schedule (lastSentAt for any send,
 * lastDeliveredAt for a SCHEDULED one — the dedup key — and lastError).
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
import { eq, and, inArray } from 'drizzle-orm';
import { canSeeAll } from './auth.mjs';
import { sendEmail, emailTemplates } from './send-email.mjs';
import { sendSlackToOrg } from './send-slack.mjs';
import { withHeartbeat } from './_heartbeat.mjs';
import { writeAudit } from './_lib.mjs';
import { runReport, readsContacts } from '../../src/utils/reportQuery.js';
import { fiscalStartOf } from '../../src/utils/quarters.js';
import {
    cleanDelivery, deliveryDue, deliveryHasChannel, deliveryToday, deliveryTable, deliveryHtmlTable, slackBlocksForReport, periodLabel, noAddresses,
} from '../../src/utils/reportDelivery.js';

import { isPlaceholderEmail } from '../../src/utils/orgIdentity.js';

const siteUrl = () => (process.env.APP_URL || process.env.URL || 'https://salespipelinetracker.com').replace(/\/$/, '');
const isPlaceholder = (email) => !email || isPlaceholderEmail(email);

/** The report's owner on ITS org's roster — role, app id, name, address. Null when they are gone. */
async function ownerOf(row) {
    const [u] = await db.select().from(users)
        .where(and(eq(users.orgId, row.orgId), eq(users.clerkUserId, row.ownerId)));
    return u || null;
}

/** The recipients: the schedule's roster ids resolved in THIS org, active, with a real address. */
async function recipientsOf(orgId, ids) {
    if (!ids.length) return [];
    const rows = await db.select({ id: users.id, email: users.email, active: users.active, name: users.name }).from(users)
        .where(and(eq(users.orgId, orgId), inArray(users.id, ids)));
    return rows.filter(u => u.active !== false && !isPlaceholder(u.email));
}

/**
 * The owner's read of the org, in the shapes the engine reads (the drizzle
 * rows carry the same camelCase fields the endpoints hand the tab). The contacts, under the same scope, only for a report
 * on one account or one contact (`withContacts`, state §0.363): whose a log is, is read through them.
 */
export async function loadReportData(orgId, owner, { withContacts = false } = {}) {
    const all = canSeeAll(owner?.role);
    const scoped = (table) => (all
        ? db.select().from(table).where(eq(table.orgId, orgId))
        : db.select().from(table).where(and(eq(table.orgId, orgId), eq(table.ownerId, owner.id))));
    const [opps, accts, lds, acts, srows, people] = await Promise.all([
        scoped(opportunities), scoped(accounts), scoped(leads), scoped(activities),
        db.select().from(settingsTable).where(eq(settingsTable.orgId, orgId)),
        withContacts ? scoped(contacts) : [],
    ]);
    const srow = srows[0] || null;
    return {
        opportunities: opps, accounts: accts, leads: lds, activities: acts, contacts: people,
        settings: { ...(srow?.extra || {}), fiscalYearStart: srow?.fiscalYearStart || '' },
        fiscalStart: fiscalStartOf(srow?.fiscalYearStart),
    };
}

/**
 * Run one saved report and send it where its schedule says.
 * → { ok, sent: { email: [names], slack: bool }, errors: [], rows } — by member name (state §0.298): a Send now's answer is
 *   read by the report's owner, or an Admin who pressed it, its last error by every reader of a shared report; a rep's directory carries no address (§0.193).
 */
export async function deliverReport(row, { now = new Date(), trigger = 'schedule' } = {}) {
    const d = cleanDelivery(row?.config?.delivery);
    if (!d) return { ok: false, sent: { email: [], slack: false }, errors: ['This report has no delivery schedule.'], rows: 0 };
    if (!deliveryHasChannel(d)) return { ok: false, sent: { email: [], slack: false }, errors: ['The schedule has no recipients — pick people for the email, or turn Slack on.'], rows: 0 };
    const owner = await ownerOf(row);
    if (!owner) return { ok: false, sent: { email: [], slack: false }, errors: ['The report’s owner is not on this workspace’s roster.'], rows: 0 };

    const data = await loadReportData(row.orgId, owner, { withContacts: readsContacts(row.source, row.filters?.where) });
    const period = row.filters?.period || 'all';
    const from = row.filters?.from || '', to = row.filters?.to || '';
    // The whole saved definition runs — the period, its custom bounds and the
    // row filters (§0.139) — so the table sent is the picture the builder showed —
    // on the delivery's own day in its own zone (state §0.338), the day it is due on, each record's instant read in
    // that zone too (a zone no one knows, or none, UTC — on both sides).
    const result = runReport(
        { source: row.source, dims: Array.isArray(row.dims) ? row.dims : [], metrics: Array.isArray(row.metrics) ? row.metrics : [], period, from, to, where: row.filters?.where || [], limit: 200 },
        data, { fiscalStart: data.fiscalStart, today: deliveryToday(d, now), timezone: d.timezone || 'UTC' });
    const table = deliveryTable(result);
    const url = siteUrl();
    const sent = { email: [], slack: false };
    const errors = [];

    const recipients = await recipientsOf(row.orgId, d.emailTo);
    if (d.emailTo.length && !recipients.length) errors.push('None of the chosen recipients is an active member with an email address.');
    for (const r of recipients) {
        try {
            const tpl = emailTemplates.reportDelivery({
                name: row.name, source: row.source, period: periodLabel(period, from, to), ownerName: owner.name,
                tableHtml: deliveryHtmlTable(table), count: table.count, url, cadence: d.cadence, trigger, orgId: row.orgId,
            });
            await sendEmail({ to: r.email, ...tpl });
            sent.email.push(r.name || 'A member');
        } catch (e) { errors.push(`email to ${r.name || 'a member'}: ${noAddresses(String(e.message || e)).slice(0, 120)}`); }
    }
    if (d.slack) {
        const posted = await sendSlackToOrg(row.orgId, slackBlocksForReport({ name: row.name, source: row.source, period, from, to, ownerName: owner.name, table, url }));
        if (posted) sent.slack = true;
        else errors.push('Slack: this workspace has no Slack webhook connected, or the post failed.');
    }

    const delivered = sent.email.length > 0 || sent.slack;
    // A scheduled send stamps lastDeliveredAt (the dedup key); ANY send stamps
    // lastSentAt (the dialog's "Last sent"). A Send now must never count as the
    // day's scheduled delivery — it did until 15 Sep and a 12:00 schedule was
    // skipped as "already delivered this window" after an 11:29 Send now.
    const stamped = {
        ...d,
        lastSentAt:      delivered ? now.toISOString() : d.lastSentAt,
        lastDeliveredAt: delivered && trigger === 'schedule' ? now.toISOString() : d.lastDeliveredAt,
        lastError:       errors.length ? errors.join(' | ').slice(0, 300) : null,
    };
    await db.update(savedReports)
        .set({ config: { ...(row.config || {}), delivery: stamped }, updatedAt: new Date() })
        .where(and(eq(savedReports.id, row.id), eq(savedReports.orgId, row.orgId)));
    // A scheduled send is the JOB's event in the org's audit log, named as such
    // (§0.143); a Send now is the endpoint's, under the caller's name.
    if (trigger === 'schedule') await writeAudit(row.orgId, {
        action: delivered ? 'report_delivery.sent' : 'report_delivery.failed',
        entityType: 'report_delivery', entityId: row.id, entityName: row.name,
        detail: (delivered ? `Sent to ${[...sent.email, ...(sent.slack ? ['Slack'] : [])].join(', ')} — ${table.count} rows` : `Not sent: ${errors.join(' | ')}`).slice(0, 300),
        userId: null, userName: 'Report delivery job',
    });
    return { ok: errors.length === 0, sent, errors, rows: table.count, delivery: stamped };
}

// The run itself; `handler` is this wrapped in the heartbeat.
const run = async () => {
    const now = new Date();
    // Every org's reports in one read — the job is the one reader across
    // tenants, like the digest; each row is then handled BY ITS OWN ORG.
    const rows = await db.select().from(savedReports);
    let due = 0, sent = 0, failed = 0, threw = 0;
    for (const row of rows) {
        const d = row.config?.delivery;
        if (!d || d.enabled !== true) continue;
        const { due: isDue } = deliveryDue(d, now);
        if (!isDue) continue;
        due++;
        try {
            const r = await deliverReport(row, { now, trigger: 'schedule' });
            if (r.ok) sent++; else { failed++; console.warn(`report-deliveries: ${row.id} (${row.orgId}) — ${r.errors.join(' | ')}`); }
        } catch (e) {
            // A report whose org could not be read (its owner, recipients, data) or whose stamp could not be written
            // never stops the next; the run then answers 500 (state §0.309). A schedule refused by its own setup
            // (no recipients, Slack not connected) is its lastError, not a failure of the run. Netlify retries a 500
            // (state §0.101): a report delivered is stamped, so a retry sends it no second time — one whose stamp
            // failed after its send is sent again, as the next run inside its window would (OPEN_ITEMS §4.5).
            failed++; threw++;
            console.error(`report-deliveries: ${row.id} (${row.orgId}) threw:`, e.message);
        }
    }
    console.log(`report-deliveries: ${rows.length} reports read, ${due} due, ${sent} sent, ${failed} failed at ${now.toISOString()}`);
    const counts = { reports: rows.length, due, sent, failed, threw, at: now.toISOString() };
    if (threw) return { statusCode: 500, body: JSON.stringify({ ...counts, error: `${threw} report(s) could not be read, run or stamped` }) };
    return { statusCode: 200, body: JSON.stringify(counts) };
};

export const handler = withHeartbeat('report-deliveries', run);
