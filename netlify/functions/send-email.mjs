import { serverErrorBody } from './_lib.mjs';
// Every template escapes every value it writes into its HTML (state §0.329; guide §18b161): a member's name, a
// deal's, an account's, a stage, a task's title, a note — typed by people, read in another member's inbox. Until
// §0.329 only the customer templates (state §0.111), the quote approvals and the report delivery did; the rest wrote
// them raw. The subject is a header, read as text: left as typed, and escaped where layout() writes it into <title>.
import { escapeHtml as escHtml, escapeHtmlLines } from '../../src/utils/escapeMarkup.js';
import { mailFromAs, emailOrNull } from '../../src/utils/orgIdentity.js';
// Every link into the app a message carries (state §0.237): appLink, read by App.jsx's one reader.
import { appLink } from '../../src/utils/appLinks.js';
/**
 * send-email.mjs
 * Shared mailer utility — all email sending flows through this function.
 *
 * Setup:
 *   1. Sign up at resend.com and get an API key
 *   2. Add RESEND_API_KEY to your Netlify environment variables
 *   3. Add MAIL_FROM to your Netlify env (e.g. "Sales Pipeline <noreply@yourdomain.com>")
 *      — the sending domain must be verified in Resend
 *
 * Usage from other Netlify functions:
 *   import { sendEmail, emailTemplates } from './send-email.mjs';
 *
 *   await sendEmail({
 *     to: 'rep@company.com',
 *     ...emailTemplates.dealAssigned({ repName: 'Jane', dealName: 'Acme Corp', assignedBy: 'Admin' })
 *   });
 *
 * Or POST directly to /.netlify/functions/send-email with:
 *   { type, to, data }
 */

// ─── Resend API helper ───────────────────────────────────────────────────────

/**
 * Core send function. Call this from any Netlify function.
 * Returns { success: true } or throws with a descriptive message.
 *
 * An email to an org's customer is sent AS THE ORG (state §0.234; Jeff, 9 Nov, Q3): `fromName` shows the org's
 * name on the one verified sender address, and `replyTo` sends the customer's reply to the org — the rep who sent
 * a quote, the org's support email for a visit. Each is used only when it is well formed (src/utils/orgIdentity.js);
 * otherwise the email goes out as before rather than not at all.
 *
 * `signal` (state §0.340): an AbortSignal bounding the send — a scheduled job's (backup-runs.mjs) mail never outlasts its
 * time budget. None: unbounded, as before.
 *
 * @param {{ to: string|string[], subject: string, html: string, text?: string, fromName?: string, replyTo?: string|null, signal?: AbortSignal }} opts
 */
export async function sendEmail({ to, subject, html, text, fromName = '', replyTo = null, signal = undefined }) {
    const apiKey = process.env.RESEND_API_KEY;
    const from   = mailFromAs(process.env.MAIL_FROM || 'Sales Pipeline <noreply@salespipeline.app>', fromName);
    const reply  = emailOrNull(replyTo);

    if (!apiKey) {
        console.error('send-email: RESEND_API_KEY is not set');
        // No call made: known not sent (state §0.342 — an export's mail is sent at most once, and this one never went).
        throw Object.assign(new Error('Email service is not configured (missing API key)'), { notSent: true });
    }

    const payload = {
        from,
        to: Array.isArray(to) ? to : [to],
        subject,
        html,
        ...(text ? { text } : {}),
        ...(reply ? { reply_to: reply } : {}),
    };

    const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type':  'application/json',
        },
        body: JSON.stringify(payload),
        ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
        const body = await res.text();
        console.error('send-email: Resend API error', res.status, body);
        // The status the service answered (state §0.342): a 4xx is a refusal — known not sent; anything else may have gone.
        throw Object.assign(new Error(`Resend API returned ${res.status}: ${body}`), { status: res.status });
    }

    const result = await res.json();
    console.log('send-email: sent successfully', result.id, '→', payload.to.join(', '));
    return { success: true, id: result.id };
}

// ─── Shared layout wrapper ───────────────────────────────────────────────────

const appUrl = process.env.APP_URL || 'https://salespipelinetracker.com';

// `org`: the org whose event this is — its preferences link opens the Notifications tab there (state §0.237).
// `title` arrives as text (the subject) and is escaped here; `bodyHtml` arrives escaped.
// `notice` (state §0.340): why an address that may be no member's gets this mail, as text (escaped here) — it then stands
// in the footer for "an account on" the app and the preferences link (the backup failure address is any one address).
function layout(title, bodyHtml, { org = null, notice = null } = {}) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(title)}</title>
  <style>
    body { margin: 0; padding: 0; background: #f4f6f8; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1a1a2e; }
    .wrapper { max-width: 600px; margin: 32px auto; background: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }
    .header { background: #1a1a2e; padding: 24px 32px; }
    .header-title { color: #ffffff; font-size: 16px; font-weight: 600; margin: 0; letter-spacing: 0.5px; }
    .header-sub { color: #8b92a9; font-size: 12px; margin: 4px 0 0; }
    .body { padding: 32px; }
    .body h2 { font-size: 20px; font-weight: 700; margin: 0 0 8px; color: #1a1a2e; }
    .body p { font-size: 14px; line-height: 1.6; color: #4a4a6a; margin: 0 0 16px; }
    .detail-box { background: #f4f6f8; border-radius: 6px; padding: 16px 20px; margin: 20px 0; }
    .detail-row { display: flex; justify-content: space-between; font-size: 13px; padding: 4px 0; color: #4a4a6a; }
    .detail-label { font-weight: 600; color: #1a1a2e; min-width: 140px; }
    .btn { display: inline-block; background: #3b82f6; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-size: 14px; font-weight: 600; margin-top: 8px; }
    .badge { display: inline-block; padding: 3px 10px; border-radius: 12px; font-size: 12px; font-weight: 600; }
    .badge-green  { background: #d1fae5; color: #065f46; }
    .badge-red    { background: #fee2e2; color: #991b1b; }
    .badge-yellow { background: #fef3c7; color: #92400e; }
    .badge-blue   { background: #dbeafe; color: #1e40af; }
    .badge-gray   { background: #f3f4f6; color: #374151; }
    .task-list { list-style: none; padding: 0; margin: 16px 0; }
    .task-list li { display: flex; align-items: flex-start; gap: 10px; padding: 10px 0; border-bottom: 1px solid #e5e7eb; font-size: 13px; color: #4a4a6a; }
    .task-list li:last-child { border-bottom: none; }
    .task-icon { flex-shrink: 0; width: 20px; height: 20px; border-radius: 50%; background: #fef3c7; display: flex; align-items: center; justify-content: center; font-size: 10px; }
    .task-overdue .task-icon { background: #fee2e2; }
    .summary-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 20px 0; }
    .summary-card { background: #f4f6f8; border-radius: 6px; padding: 16px; text-align: center; }
    .summary-card .value { font-size: 24px; font-weight: 700; color: #1a1a2e; }
    .summary-card .label { font-size: 11px; color: #8b92a9; text-transform: uppercase; letter-spacing: 0.5px; margin-top: 4px; }
    .footer { background: #f4f6f8; padding: 16px 32px; border-top: 1px solid #e5e7eb; font-size: 11px; color: #8b92a9; text-align: center; }
    .footer a { color: #3b82f6; text-decoration: none; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header">
      <p class="header-title">Accelerep</p>
      <p class="header-sub">Automated notification</p>
    </div>
    <div class="body">
      ${bodyHtml}
    </div>
    <div class="footer">
      ${notice ? `<p>${escHtml(notice)}</p>` : `<p>You're receiving this because you have an account on <a href="${escHtml(appUrl)}">Accelerep</a>.</p>
      <p><a href="${escHtml(appLink(appUrl, { kind: 'notifications', org }))}">Manage notification preferences</a></p>`}
    </div>
  </div>
</body>
</html>`;
}

// The layout of an email to an org's CUSTOMER (state §0.234): headed by the org's name, closed by its name and
// contact line — never the app's name, never "an account on" the app or a link into it (the customer has neither).
// `title` (the subject), `name` and `contactLine` arrive raw and are escaped here; `bodyHtml` arrives escaped.
function customerLayout(title, bodyHtml, { name = '', contactLine = '' } = {}) {
    const foot = [name, contactLine].filter(Boolean).map(escHtml).join(' · ');
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escHtml(title)}</title>
  <style>
    body { margin: 0; padding: 0; background: #f4f6f8; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1a1a2e; }
    .wrapper { max-width: 600px; margin: 32px auto; background: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }
    .header { background: #1a1a2e; padding: 24px 32px; }
    .header-title { color: #ffffff; font-size: 16px; font-weight: 600; margin: 0; letter-spacing: 0.5px; }
    .body { padding: 32px; }
    .body h2 { font-size: 20px; font-weight: 700; margin: 0 0 8px; color: #1a1a2e; }
    .body p { font-size: 14px; line-height: 1.6; color: #4a4a6a; margin: 0 0 16px; }
    .detail-box { background: #f4f6f8; border-radius: 6px; padding: 16px 20px; margin: 20px 0; }
    .detail-row { display: flex; justify-content: space-between; font-size: 13px; padding: 4px 0; color: #4a4a6a; }
    .detail-label { font-weight: 600; color: #1a1a2e; min-width: 140px; }
    .btn { display: inline-block; background: #3b82f6; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 6px; font-size: 14px; font-weight: 600; margin-top: 8px; }
    .footer { background: #f4f6f8; padding: 16px 32px; border-top: 1px solid #e5e7eb; font-size: 11px; color: #8b92a9; text-align: center; }
  </style>
</head>
<body>
  <div class="wrapper">
    ${name ? `<div class="header"><p class="header-title">${escHtml(name)}</p></div>` : ''}
    <div class="body">
      ${bodyHtml}
    </div>
    ${foot ? `<div class="footer"><p>${foot}</p></div>` : ''}
  </div>
</body>
</html>`;
}

function stageBadge(stage) {
    const map = {
        'Closed Won':  'badge-green',
        'Closed Lost': 'badge-red',
        'Proposal':    'badge-blue',
        'Negotiation': 'badge-yellow',
    };
    // An org names its own stages (state §0.299): its own key only, never a prototype's ('constructor').
    const cls = Object.prototype.hasOwnProperty.call(map, stage) ? map[stage] : 'badge-gray';
    return `<span class="badge ${escHtml(cls)}">${escHtml(stage)}</span>`;   // a stage is the org's own name for it (state §0.329)
}

function formatCurrency(val) {
    if (val == null) return '—';
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(val);
}

// ─── Email templates ─────────────────────────────────────────────────────────

// The templates that take a field as rendered markup, written into the mail as it is (state §0.329): each built only by
// the server — the internal handler refuses them from a request, and THE GUARD holds every call's field to its one
// renderer (tests/markup-escapes.test.mjs MARKUP_ARGS).
export const MARKUP_FIELDS = Object.freeze({ reportDelivery: Object.freeze(['tableHtml']) });

export const emailTemplates = {

    // ── Quote approvals (state §0.158) — instant notices, each by its reader's own
    // switch (src/utils/approvalNotices.js). Escaped: the quote's and the account's
    // names, people's names and an approver's note are typed by people.

    /**
     * A quote waits for approval — to the tier's approver(s) when it is submitted,
     * or, with `reminder`, to the backup once the tier's SLA has passed.
     */
    quoteWaiting({ name, quoteNumber, account, dealName, discountPct, value, tierLabel, submittedBy, url, reminder = false, waitedHours = null, orgId = null }) {
        const subject = reminder
            ? `Reminder: quote ${quoteNumber} is still waiting for approval`
            : `Quote ${quoteNumber} is waiting for your approval`;
        const html = layout(subject, `
            <h2>${reminder ? 'A quote is still waiting for approval' : 'A quote is waiting for your approval'}</h2>
            <p>Hi ${escHtml(name)}, ${reminder
                ? `quote <strong>${escHtml(quoteNumber)}</strong> has waited ${escHtml(String(waitedHours ?? ''))} hours for a decision. You can approve it or send it back.`
                : `<strong>${escHtml(submittedBy)}</strong> submitted quote <strong>${escHtml(quoteNumber)}</strong> for approval.`}</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">Deal</span><span>${escHtml(dealName || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">Discount</span><span>${escHtml(String(discountPct ?? 0))}% · ${escHtml(tierLabel || '')}</span></div>
                <div class="detail-row"><span class="detail-label">Value</span><span>${escHtml(formatCurrency(value))}</span></div>
            </div>
            <a class="btn" href="${escHtml(url)}">Open the quote →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * An approver decided — to the person who submitted the quote: approved, or sent
     * back with the approver's note.
     */
    quoteDecided({ name, quoteNumber, account, dealName, decision, decidedBy, note, url, orgId = null }) {
        const approved = decision === 'approved';
        const subject = approved ? `Quote ${quoteNumber} is approved` : `Quote ${quoteNumber} was sent back`;
        const html = layout(subject, `
            <h2>${approved ? 'Your quote is approved' : 'Your quote was sent back'}</h2>
            <p>Hi ${escHtml(name)}, <strong>${escHtml(decidedBy)}</strong> ${approved ? 'approved' : 'sent back'} quote <strong>${escHtml(quoteNumber)}</strong>${approved ? ' — it can go to the customer.' : '. Change it, then submit it again.'}</p>
            ${!approved && note ? `<div class="detail-box"><div style="font-size:13px;line-height:1.5;color:#1a1a2e;white-space:pre-wrap">${escHtml(note)}</div></div>` : ''}
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">Deal</span><span>${escHtml(dealName || '—')}</span></div>
            </div>
            <a class="btn" href="${escHtml(url)}">Open the quote →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * A saved report, delivered on its schedule or by "Send now" (state §0.135).
     * The table arrives already rendered and ESCAPED (reportDelivery.js).
     * @param {{ name, source, period, ownerName, tableHtml, count, url, cadence, trigger }} d
     */
    reportDelivery({ name, source, period, ownerName, tableHtml, count, url, cadence, trigger, orgId = null }) {
        const title = name || 'Report';
        const subject = `${title} — ${source || 'Opportunities'} · ${period || 'All time'}`;
        const how = trigger === 'manual' ? 'sent now from Accelerep' : `your ${cadence || 'scheduled'} delivery`;
        const html = layout(subject, `
            <h2>${escHtml(title)}</h2>
            <p>${escHtml(source || 'Opportunities')} · ${escHtml(period || 'All time')}${ownerName ? ` · saved by ${escHtml(ownerName)}` : ''} · ${escHtml(Number(count) || 0)} row${Number(count) === 1 ? '' : 's'} in the period — ${escHtml(how)}.</p>
            ${tableHtml || '<p>Nothing in this period.</p>'}
            ${url ? `<a class="btn" href="${escHtml(url)}">Open in Accelerep →</a>` : ''}
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * To the CUSTOMER: their visit is booked, or its date/time changed (state §0.111). In the org's own layout, and
     * asking for a reply only when one reaches the org (`canReply` — its support email is the reply-to; §0.234).
     * @param {{ companyName, contactLine, canReply, customerName, jobTitle, when, techFirstName, statusUrl }} d
     */
    customerAppointmentConfirmed({ companyName, contactLine = '', canReply = false, customerName, jobTitle, when, techFirstName, statusUrl }) {
        const co = escHtml(companyName || 'Your service provider');
        const subject = `Your ${jobTitle || 'service'} visit is scheduled — ${companyName || 'confirmation'}`;
        const html = customerLayout(subject, `
            <h2>Your visit is scheduled</h2>
            <p>Hi ${escHtml(customerName || 'there')}, ${co} has scheduled your <strong>${escHtml(jobTitle || 'service')}</strong> visit.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">When</span><span>${escHtml(when)}</span></div>
                <div class="detail-row"><span class="detail-label">Technician</span><span>${escHtml(techFirstName || 'To be assigned')}</span></div>
                <div class="detail-row"><span class="detail-label">From</span><span>${co}</span></div>
            </div>
            ${statusUrl ? `<a class="btn" href="${escHtml(statusUrl)}">View visit status →</a>` : ''}
            <p style="margin-top:16px">Need to change it? ${canReply ? 'Reply to this email or call' : 'Call'} ${co}.</p>
        `, { name: companyName, contactLine });
        return { subject, html };
    },

    /**
     * To the CUSTOMER: the technician is on the way (state §0.111), in the org's own layout (§0.234).
     * @param {{ companyName, contactLine, customerName, jobTitle, when, techFirstName, statusUrl }} d
     */
    customerTechOnTheWay({ companyName, contactLine = '', customerName, jobTitle, techFirstName, statusUrl }) {
        const co = escHtml(companyName || 'Your service provider');
        const who = techFirstName ? `${techFirstName} is` : 'Your technician is';
        const subject = `${who} on the way — ${companyName || 'your service visit'}`;
        const html = customerLayout(subject, `
            <h2>${escHtml(who)} on the way</h2>
            <p>Hi ${escHtml(customerName || 'there')}, ${escHtml(who)} heading to you now for your <strong>${escHtml(jobTitle || 'service')}</strong> visit from ${co}.</p>
            ${statusUrl ? `<a class="btn" href="${escHtml(statusUrl)}">Track visit status →</a>` : ''}
        `, { name: companyName, contactLine });
        return { subject, html };
    },

    /**
     * A dispatch customer's maintenance agreement is inside its renewal window
     * or has expired (state §0.110). Sent to the org's Admins and Managers.
     * @param {{ recipientName, customerName, customerNumber, planName, expiry, daysLeft, expired }} data
     */
    agreementRenewal({ recipientName, customerName, customerNumber, planName, expiry, daysLeft, expired, orgId }) {
        const n = Math.abs(daysLeft);
        const when = expired ? `expired ${n} day${n === 1 ? '' : 's'} ago`
            : daysLeft === 0 ? 'expires today'
            : `expires in ${n} day${n === 1 ? '' : 's'}`;
        const subject = `${expired ? '🔴' : '🔔'} Maintenance agreement ${when}: ${customerName}`;
        const html = layout(subject, `
            <h2>${expired ? 'Agreement expired' : 'Agreement renewal due'}</h2>
            <p>Hi ${escHtml(recipientName)}, the maintenance agreement for <strong>${escHtml(customerName)}</strong> ${escHtml(when)}.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Customer</span><span>${escHtml(customerName)}${customerNumber ? ` · ${escHtml(customerNumber)}` : ''}</span></div>
                <div class="detail-row"><span class="detail-label">Plan</span><span>${escHtml(planName)}</span></div>
                <div class="detail-row"><span class="detail-label">Agreement ends</span><span>${escHtml(expiry)}</span></div>
            </div>
            <p>Renew it from Dispatch → Service Due, or edit the customer's agreement end date.</p>
            <a class="btn" href="${escHtml(appUrl)}">Open Dispatch →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Sent when a deal is assigned to a rep.
     * @param {{ repName, dealName, account, arr, stage, assignedBy, opportunityId }} data
     */
    dealAssigned({ repName, dealName, account, arr, stage, assignedBy, opportunityId, orgId }) {
        const subject = `Deal assigned to you: ${dealName}`;
        const html = layout(subject, `
            <h2>You've been assigned a deal</h2>
            <p>Hi ${escHtml(repName)}, <strong>${escHtml(assignedBy)}</strong> has assigned the following opportunity to you.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Deal</span><span>${escHtml(dealName)}</span></div>
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">ARR</span><span>${escHtml(formatCurrency(arr))}</span></div>
                <div class="detail-row"><span class="detail-label">Stage</span><span>${stageBadge(stage || '—')}</span></div>
            </div>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'deal', id: opportunityId, org: orgId }))}">View Deal →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Sent when a deal moves to a new stage.
     * @param {{ repName, dealName, account, arr, fromStage, toStage, changedBy, opportunityId }} data
     */
    stageChanged({ repName, dealName, account, arr, fromStage, toStage, changedBy, opportunityId, orgId }) {
        const isWon  = toStage === 'Closed Won';
        const isLost = toStage === 'Closed Lost';
        const emoji  = isWon ? '🎉' : isLost ? '' : '📋';
        const subject = `${emoji} ${dealName} moved to ${toStage}`;
        const html = layout(subject, `
            <h2>${isWon ? 'Deal closed — well done!' : isLost ? 'Deal marked as lost' : 'Deal stage updated'}</h2>
            <p>Hi ${escHtml(repName)}, <strong>${escHtml(changedBy)}</strong> updated the stage on one of your deals.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Deal</span><span>${escHtml(dealName)}</span></div>
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">ARR</span><span>${escHtml(formatCurrency(arr))}</span></div>
                <div class="detail-row"><span class="detail-label">Previous Stage</span><span>${stageBadge(fromStage)}</span></div>
                <div class="detail-row"><span class="detail-label">New Stage</span><span>${stageBadge(toStage)}</span></div>
            </div>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'deal', id: opportunityId, org: orgId }))}">View Deal →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Sent when a new opportunity is created.
     * @param {{ repName, dealName, account, arr, stage, createdBy, opportunityId }} data
     */
    opportunityCreated({ repName, dealName, account, arr, stage, createdBy, opportunityId, orgId }) {
        const subject = `New opportunity assigned: ${dealName}`;
        const html = layout(subject, `
            <h2>A new opportunity has been created</h2>
            <p>Hi ${escHtml(repName)}, <strong>${escHtml(createdBy)}</strong> created a new opportunity assigned to you.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Deal</span><span>${escHtml(dealName)}</span></div>
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">ARR</span><span>${escHtml(formatCurrency(arr))}</span></div>
                <div class="detail-row"><span class="detail-label">Stage</span><span>${stageBadge(stage || '—')}</span></div>
            </div>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'deal', id: opportunityId, org: orgId }))}">View Deal →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Sent when an opportunity is updated.
     * @param {{ repName, dealName, account, arr, stage, updatedBy, opportunityId }} data
     */
    opportunityUpdated({ repName, dealName, account, arr, stage, updatedBy, opportunityId, orgId }) {
        const subject = `Deal updated: ${dealName}`;
        const html = layout(subject, `
            <h2>An opportunity was updated</h2>
            <p>Hi ${escHtml(repName)}, <strong>${escHtml(updatedBy)}</strong> made changes to one of your deals.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Deal</span><span>${escHtml(dealName)}</span></div>
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">ARR</span><span>${escHtml(formatCurrency(arr))}</span></div>
                <div class="detail-row"><span class="detail-label">Stage</span><span>${stageBadge(stage || '—')}</span></div>
            </div>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'deal', id: opportunityId, org: orgId }))}">View Deal →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Sent when a deal is closed (won or lost).
     * @param {{ repName, dealName, account, arr, outcome, closedBy, opportunityId }} data
     */
    dealClosed({ repName, dealName, account, arr, outcome, closedBy, opportunityId, orgId }) {
        const isWon  = outcome === 'Won';
        const emoji  = isWon ? '🎉' : '📋';
        const subject = `${emoji} Deal ${isWon ? 'won' : 'lost'}: ${dealName}`;
        const html = layout(subject, `
            <h2>${isWon ? '🎉 Deal closed — well done!' : 'Deal marked as lost'}</h2>
            <p>Hi ${escHtml(repName)}, <strong>${escHtml(closedBy)}</strong> marked the following deal as <strong>Closed ${escHtml(outcome)}</strong>.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Deal</span><span>${escHtml(dealName)}</span></div>
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">ARR</span><span>${escHtml(formatCurrency(arr))}</span></div>
                <div class="detail-row"><span class="detail-label">Outcome</span><span class="badge ${isWon ? 'badge-green' : 'badge-red'}">Closed ${escHtml(outcome)}</span></div>
            </div>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'deal', id: opportunityId, org: orgId }))}">View Deal →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Sent when a comment is added to a deal.
     * @param {{ repName, dealName, account, comment, commentBy, opportunityId }} data
     */
    commentAdded({ repName, dealName, account, comment, commentBy, opportunityId, orgId }) {
        const subject = `New comment on ${dealName}`;
        const html = layout(subject, `
            <h2>New comment on your deal</h2>
            <p>Hi ${escHtml(repName)}, <strong>${escHtml(commentBy)}</strong> left a comment on one of your deals.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Deal</span><span>${escHtml(dealName)}</span></div>
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row" style="flex-direction:column; gap:4px">
                    <span class="detail-label">Comment</span>
                    <span style="color:#4a4a6a; margin-top:4px; font-style:italic">"${escapeHtmlLines(comment)}"</span>
                </div>
            </div>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'deal', id: opportunityId, org: orgId }))}">View Deal →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Daily morning digest of tasks due today (sent to individual reps).
     * @param {{ repName, tasks: Array<{ title, opportunityName, dueTime, priority }> }} data
     */
    taskDigest({ repName, tasks: taskList, orgId }) {
        const subject = `Your tasks for today (${taskList.length})`;
        const taskItems = taskList.map(t => `
            <li>
                <span class="task-icon">📌</span>
                <div>
                    <strong>${escHtml(t.title)}</strong>
                    ${t.opportunityName ? `<br><span style="color:#8b92a9">${escHtml(t.opportunityName)}</span>` : ''}
                    ${t.dueTime ? `<br><span style="color:#8b92a9">${escHtml(t.dueTime)}</span>` : ''}
                    ${t.priority === 'High' ? ' <span class="badge badge-red" style="font-size:10px">High priority</span>' : ''}
                </div>
            </li>
        `).join('');
        const html = layout(subject, `
            <h2>Good morning, ${escHtml(repName)} 👋</h2>
            <p>You have <strong>${escHtml(taskList.length)} task${taskList.length !== 1 ? 's' : ''}</strong> due today.</p>
            <ul class="task-list">${taskItems}</ul>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'tasks', org: orgId }))}">View All Tasks →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Daily nudge for overdue tasks (sent to individual reps).
     * @param {{ repName, tasks: Array<{ title, opportunityName, dueDate, daysOverdue }> }} data
     */
    overdueTaskNudge({ repName, tasks: taskList, orgId }) {
        const subject = `You have ${taskList.length} overdue task${taskList.length !== 1 ? 's' : ''}`;
        const taskItems = taskList.map(t => `
            <li class="task-overdue">
                <span class="task-icon">⚠</span>
                <div>
                    <strong>${escHtml(t.title)}</strong>
                    ${t.opportunityName ? `<br><span style="color:#8b92a9">${escHtml(t.opportunityName)}</span>` : ''}
                    <br><span style="color:#dc2626">Due ${escHtml(t.dueDate)} · ${escHtml(t.daysOverdue)} day${t.daysOverdue !== 1 ? 's' : ''} overdue</span>
                </div>
            </li>
        `).join('');
        const html = layout(subject, `
            <h2>Overdue tasks need your attention</h2>
            <p>Hi ${escHtml(repName)}, the following tasks are past their due date.</p>
            <ul class="task-list">${taskItems}</ul>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'tasks', org: orgId }))}">Resolve Tasks →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Sent to managers when a new activity is logged on one of their deals.
     * @param {{ managerName, repName, activityType, dealName, account, note, opportunityId }} data
     */
    activityLogged({ managerName, repName, activityType, dealName, account, note, opportunityId, orgId }) {
        const subject = `New activity on ${dealName}`;
        const html = layout(subject, `
            <h2>Activity logged on your deal</h2>
            <p>Hi ${escHtml(managerName)}, <strong>${escHtml(repName)}</strong> logged a new activity.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Deal</span><span>${escHtml(dealName)}</span></div>
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">Activity Type</span><span>${escHtml(activityType)}</span></div>
                ${note ? `<div class="detail-row" style="flex-direction:column; gap:4px"><span class="detail-label">Note</span><span style="color:#4a4a6a;margin-top:4px">${escapeHtmlLines(note)}</span></div>` : ''}
            </div>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'deal', id: opportunityId, org: orgId }))}">View Deal →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Weekly pipeline summary sent to managers every Monday morning.
     * @param {{ managerName, weekOf, totalArr, dealsOpen, dealsWonThisWeek, dealsLostThisWeek, arrWonThisWeek, topMovers: Array<{ name, account, fromStage, toStage, arr }> }} data
     */
    weeklyManagerSummary({ managerName, weekOf, totalArr, dealsOpen, dealsWonThisWeek, dealsLostThisWeek, arrWonThisWeek, topMovers, orgId }) {
        const subject = `Weekly pipeline summary — week of ${weekOf}`;
        const moverRows = (topMovers || []).map(d => `
            <div class="detail-row">
                <span class="detail-label">${escHtml(d.name)}</span>
                <span>${stageBadge(d.fromStage)} → ${stageBadge(d.toStage)} · ${escHtml(formatCurrency(d.arr))}</span>
            </div>
        `).join('');
        const html = layout(subject, `
            <h2>Your weekly pipeline summary</h2>
            <p>Hi ${escHtml(managerName)}, here's a snapshot of your pipeline for the week of <strong>${escHtml(weekOf)}</strong>.</p>
            <div class="summary-grid">
                <div class="summary-card"><div class="value">${escHtml(formatCurrency(totalArr))}</div><div class="label">Total Pipeline ARR</div></div>
                <div class="summary-card"><div class="value">${escHtml(dealsOpen)}</div><div class="label">Open Deals</div></div>
                <div class="summary-card"><div class="value">${escHtml(dealsWonThisWeek)}</div><div class="label">Won This Week</div></div>
                <div class="summary-card"><div class="value">${escHtml(formatCurrency(arrWonThisWeek))}</div><div class="label">ARR Won This Week</div></div>
            </div>
            ${topMovers?.length ? `
                <p style="font-weight:600; margin-bottom:8px;">Top movers this week</p>
                <div class="detail-box">${moverRows}</div>
            ` : ''}
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'pipeline', org: orgId }))}">View Full Pipeline →</a>
        `, { org: orgId });
        return { subject, html };
    },
    /**
     * Rep alert: deal has gone silent (no activity in N days).
     * @param {{ repName, dealName, account, arr, stage, daysSilent, opportunityId }} data
     */
    dealSilent({ repName, dealName, account, arr, stage, daysSilent, opportunityId, orgId }) {
        const subject = `Action needed: "${dealName}" has been silent for ${daysSilent} days`;
        const html = layout(subject, `
            <h2>This deal needs your attention</h2>
            <p>Hi ${escHtml(repName)}, <strong>${escHtml(dealName)}</strong> hasn't had any activity in <strong>${escHtml(daysSilent)} days</strong>. Deals that go silent in ${escHtml(stage)} rarely recover without outreach.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">Stage</span><span>${stageBadge(stage)}</span></div>
                <div class="detail-row"><span class="detail-label">ARR</span><span>${escHtml(formatCurrency(arr))}</span></div>
                <div class="detail-row"><span class="detail-label">Last activity</span><span>${escHtml(daysSilent)} days ago</span></div>
            </div>
            <p style="color:#92400e;background:#fef3c7;padding:12px 16px;border-radius:6px;font-size:13px;">
                <strong>Recommended action:</strong> Log a call or send a follow-up email today to keep this deal moving.
            </p>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'deal', id: opportunityId, org: orgId }))}">View Deal →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Rep alert: deal stuck in stage longer than average.
     * @param {{ repName, dealName, account, arr, stage, daysInStage, avgDays, opportunityId }} data
     */
    dealStuck({ repName, dealName, account, arr, stage, daysInStage, avgDays, opportunityId, orgId }) {
        const subject = `"${dealName}" has been in ${stage} for ${daysInStage} days`;
        const html = layout(subject, `
            <h2>Deal may be stuck</h2>
            <p>Hi ${escHtml(repName)}, <strong>${escHtml(dealName)}</strong> has been in <strong>${escHtml(stage)}</strong> for ${escHtml(daysInStage)} days — ${avgDays ? `your average for this stage is ${escHtml(avgDays)} days` : 'well above typical'}. Consider advancing it or disqualifying.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">Current stage</span><span>${stageBadge(stage)}</span></div>
                <div class="detail-row"><span class="detail-label">ARR</span><span>${escHtml(formatCurrency(arr))}</span></div>
                <div class="detail-row"><span class="detail-label">Days in stage</span><span>${escHtml(daysInStage)}d ${avgDays ? `(avg: ${escHtml(avgDays)}d)` : ''}</span></div>
            </div>
            <p style="color:#1e40af;background:#dbeafe;padding:12px 16px;border-radius:6px;font-size:13px;">
                <strong>Recommended action:</strong> Schedule a next step, advance the stage, or mark as Closed Lost to keep your pipeline accurate.
            </p>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'deal', id: opportunityId, org: orgId }))}">View Deal →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Rep alert: close date has lapsed.
     * @param {{ repName, dealName, account, arr, stage, daysLapsed, originalCloseDate, opportunityId }} data
     */
    closeDateLapsed({ repName, dealName, account, arr, stage, daysLapsed, originalCloseDate, opportunityId, orgId }) {
        const subject = `Close date lapsed: "${dealName}" was due ${daysLapsed} day${daysLapsed !== 1 ? 's' : ''} ago`;
        const html = layout(subject, `
            <h2>Close date needs updating</h2>
            <p>Hi ${escHtml(repName)}, the forecasted close date for <strong>${escHtml(dealName)}</strong> passed ${escHtml(daysLapsed)} day${daysLapsed !== 1 ? 's' : ''} ago. Please update your pipeline to keep forecasting accurate.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">Stage</span><span>${stageBadge(stage)}</span></div>
                <div class="detail-row"><span class="detail-label">ARR</span><span>${escHtml(formatCurrency(arr))}</span></div>
                <div class="detail-row"><span class="detail-label">Was due</span><span>${escHtml(originalCloseDate)} (${escHtml(daysLapsed)}d ago)</span></div>
            </div>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'deal', id: opportunityId, org: orgId }))}">Update Close Date →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Manager alert: one of their reps has an at-risk deal.
     * @param {{ managerName, repName, dealName, account, arr, stage, alertType, detail, opportunityId }} data
     */
    managerDealAlert({ managerName, repName, dealName, account, arr, stage, alertType, detail, opportunityId, orgId }) {
        // 'score-critical' had no label, so the subject read the key (AI scoring batch 2C).
        const alertLabels = { silent: 'Gone silent', stuck: 'Stuck in stage', lapsed: 'Close date lapsed', 'score-critical': 'Win chance critical' };
        const subject = `Pipeline alert: ${alertLabels[alertType] || alertType} — ${dealName} (${repName})`;
        const html = layout(subject, `
            <h2>Pipeline alert for your team</h2>
            <p>Hi ${escHtml(managerName)}, a deal on <strong>${escHtml(repName)}'s</strong> pipeline needs attention.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Rep</span><span>${escHtml(repName)}</span></div>
                <div class="detail-row"><span class="detail-label">Deal</span><span>${escHtml(dealName)}</span></div>
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">Stage</span><span>${stageBadge(stage)}</span></div>
                <div class="detail-row"><span class="detail-label">ARR</span><span>${escHtml(formatCurrency(arr))}</span></div>
                <div class="detail-row"><span class="detail-label">Alert</span><span class="badge badge-yellow">${escHtml(alertLabels[alertType] || alertType)}</span></div>
                <div class="detail-row"><span class="detail-label">Detail</span><span>${escHtml(detail)}</span></div>
            </div>
            <p style="font-size:13px;color:#4a4a6a;">Consider reaching out to ${escHtml(repName)} to coach on next steps.</p>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'deal', id: opportunityId, org: orgId }))}">View Deal →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * Rep positive alert: high-velocity deal — keep momentum.
     * @param {{ repName, dealName, account, arr, stage, stageCount, daysSinceCreated, opportunityId }} data
     */
    dealMomentum({ repName, dealName, account, arr, stage, stageCount, daysSinceCreated, opportunityId, orgId }) {
        const subject = `Great momentum: "${dealName}" is moving fast — keep it going!`;
        const html = layout(subject, `
            <h2>Keep this deal moving</h2>
            <p>Hi ${escHtml(repName)}, <strong>${escHtml(dealName)}</strong> has advanced through ${escHtml(stageCount)} stages in just ${escHtml(daysSinceCreated)} days — excellent velocity! Don't let the momentum stall.</p>
            <div class="detail-box">
                <div class="detail-row"><span class="detail-label">Account</span><span>${escHtml(account || '—')}</span></div>
                <div class="detail-row"><span class="detail-label">Current stage</span><span>${stageBadge(stage)}</span></div>
                <div class="detail-row"><span class="detail-label">ARR</span><span>${escHtml(formatCurrency(arr))}</span></div>
                <div class="detail-row"><span class="detail-label">Progression</span><span>${escHtml(stageCount)} stages in ${escHtml(daysSinceCreated)} days</span></div>
            </div>
            <p style="color:#065f46;background:#d1fae5;padding:12px 16px;border-radius:6px;font-size:13px;">
                <strong>Recommended action:</strong> Schedule the next step now to maintain velocity.
            </p>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'deal', id: opportunityId, org: orgId }))}">View Deal →</a>
        `, { org: orgId });
        return { subject, html };
    },

    /**
     * A workspace's scheduled backup did not finish (state §0.340, revision 16) — to the one failure address its Admin
     * saved, who may be no member: the org by its identity, the slot in UTC, no error text (the audit row is the record).
     * The app's home by appLink: no link kind opens Settings → Data, so the words name the way there.
     * @param {{ orgName: string, slotWhen: string, orgId: string }} data
     */
    // The slot it was due at, in UTC (backup-runs.mjs slotOfRow: a swept row's found by its id) — else when the try
    // started, its schedule changed since; whether it is tried again by its try against the cap (the review's #7/#22).
    backupFailed({ orgName, slotWhen, startedWhen, attempt, maxAttempts, orgId }) {
        const org = String(orgName || '').trim() || 'your workspace';
        const subject = `Backup failed — ${org}`;
        const counted = Number.isInteger(attempt) && attempt > 0 && Number.isInteger(maxAttempts) && maxAttempts > 0;
        const what = slotWhen
            ? `The backup of <strong>${escHtml(org)}</strong> due at <strong>${escHtml(slotWhen)}</strong> did not finish.`
            : `The scheduled backup of <strong>${escHtml(org)}</strong> that started at <strong>${escHtml(startedWhen || 'an unknown time')}</strong> did not finish.`;
        const next = !slotWhen
            ? 'The schedule has changed since it was due, so it is not tried again — the next backup follows the schedule as saved now.'
            : counted && attempt >= maxAttempts
                ? `That was its last try (${attempt} of ${maxAttempts}) — it is not tried again; the next backup is at the next scheduled time.`
                : counted ? `It is tried again on a later run (this was try ${attempt} of ${maxAttempts}).` : 'It is tried again on a later run.';
        const html = layout(subject, `
            <h2>A scheduled backup did not finish</h2>
            <p>${what} ${escHtml(next)}</p>
            <p>See Settings → Data → Backup &amp; restore for the backups taken, or run one there by hand.</p>
            <a class="btn" href="${escHtml(appLink(appUrl, { org: orgId }))}">Open Accelerep →</a>
        `, { org: orgId, notice: "You're receiving this because this address is the backup failure contact of a workspace on Accelerep." });
        return { subject, html };
    },

    // A scheduled export's file is ready (state §0.342; Jeff, 8 Dec: "Stored, emailed link") — no record in it: the
    // counts, and a link to Settings → Data where an Admin downloads it while it is kept.
    exportReady({ orgName, scheduleName, scopeWords, format, rowCount, sizeLabel, runWhen, runNow, keptDays, orgId }) {
        const org = String(orgName || '').trim() || 'your workspace';
        const name = String(scheduleName || '').trim() || 'A scheduled export';
        const subject = `Export ready — ${name}`;
        const rows = Number.isInteger(rowCount) ? `${rowCount} ${rowCount === 1 ? 'row' : 'rows'}` : 'its rows';
        const html = layout(subject, `
            <h2>An export is ready</h2>
            <p>The export <strong>${escHtml(name)}</strong> of <strong>${escHtml(org)}</strong> ran ${runNow ? 'by Run now' : 'on its schedule'} at <strong>${escHtml(runWhen || 'an unknown time')}</strong>: ${escHtml(String(scopeWords || ''))}, ${escHtml(String(format || ''))}, ${escHtml(rows)}${sizeLabel ? `, ${escHtml(sizeLabel)}` : ''}.</p>
            <p>This email holds none of its records. Download the file from Settings → Data → Export → Recent activity — it is kept there ${escHtml(String(keptDays))} days, then deleted.</p>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'exports', org: orgId }))}">Open the export →</a>
        `, { org: orgId, notice: `You're receiving this because you are picked on the scheduled export "${name}" in Settings → Data → Export of a workspace on Accelerep; an Admin can take you off it there.` });
        return { subject, html };
    },

    // A scheduled export failed for good (state §0.342; Jeff: "Its recipients", once) — fixed words, no error text, no
    // records; whether its file may have been sent is said, never sent again.
    exportFailed({ orgName, scheduleName, runWhen, why, mayHaveBeenSent, orgId }) {
        const org = String(orgName || '').trim() || 'your workspace';
        const name = String(scheduleName || '').trim() || 'A scheduled export';
        const subject = `Export failed — ${name}`;
        const html = layout(subject, `
            <h2>A scheduled export did not finish</h2>
            <p>The export <strong>${escHtml(name)}</strong> of <strong>${escHtml(org)}</strong> that started at <strong>${escHtml(runWhen || 'an unknown time')}</strong> did not finish. ${escHtml(String(why || ''))}</p>
            <p>${mayHaveBeenSent ? 'Its email may have reached some of the Admins picked — it is not sent again.' : 'No email of its file was sent.'} The next run follows the schedule as saved.</p>
            <a class="btn" href="${escHtml(appLink(appUrl, { kind: 'exports', org: orgId }))}">Open the export →</a>
        `, { org: orgId, notice: `You're receiving this because you are picked on the scheduled export "${name}" in Settings → Data → Export of a workspace on Accelerep; an Admin can take you off it there.` });
        return { subject, html };
    },
};

//
// This handler allows other parts of the app (or future scheduled functions)
// to trigger emails by POSTing to /.netlify/functions/send-email.
//
// Body shape:  { type: string, to: string, data: object }
//
// Where `type` matches a key in emailTemplates and `data` is the matching arg.

export const handler = async (event) => {
    const headers = {
        'Content-Type':                'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };

    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 204, headers, body: '' };
    }

    if (event.httpMethod !== 'POST') {
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    }

    // Internal-only: accept calls from other Netlify functions without a
    // Clerk token (they pass the shared secret instead), or from the frontend
    // with a Clerk token for user-initiated sends.
    const internalSecret = process.env.INTERNAL_API_SECRET;
    const authHeader = event.headers?.authorization || event.headers?.Authorization || '';
    const isInternal = internalSecret && authHeader === `Bearer ${internalSecret}`;

    if (!isInternal) {
        // If not an internal call, you may want to add Clerk auth here.
        // For now we restrict to internal-only to prevent email abuse.
        return { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden: use INTERNAL_API_SECRET' }) };
    }

    try {
        const { type, to, data } = JSON.parse(event.body || '{}');

        if (!type || !to || !data) {
            return { statusCode: 400, headers, body: JSON.stringify({ error: 'type, to, and data are required' }) };
        }

        // A template of its own (state §0.329): 'constructor' and the other names every object answers are none — the
        // Object function handed the body back, its html sent raw. Nor one that takes rendered markup (MARKUP_FIELDS):
        // the body's own would be sent as HTML.
        const own = typeof type === 'string' && Object.prototype.hasOwnProperty.call(emailTemplates, type);
        const templateFn = own && !Object.prototype.hasOwnProperty.call(MARKUP_FIELDS, type) ? emailTemplates[type] : null;
        if (!templateFn) {
            return {
                statusCode: 400,
                headers,
                body: JSON.stringify({
                    error: typeof type !== 'string' ? 'type must be a template name'
                        : own ? `${type} takes rendered markup — the server sends it, never a request`
                            : `Unknown template type: ${type}`,
                    available: Object.keys(emailTemplates).filter((k) => !Object.prototype.hasOwnProperty.call(MARKUP_FIELDS, k)),
                }),
            };
        }

        const { subject, html } = templateFn(data);
        const result = await sendEmail({ to, subject, html });

        return { statusCode: 200, headers, body: JSON.stringify(result) };

    } catch (err) {
        console.error('send-email handler error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'send-email') };
    }
};
