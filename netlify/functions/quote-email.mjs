/**
 * quote-email.mjs
 *
 * Sends a quote to the customer via Resend.
 * Looks up the quote + linked opportunity + billing contact,
 * sends a branded email, updates quote status to "Sent to Customer",
 * and returns customer name/email to the frontend for the success modal.
 *
 * POST /.netlify/functions/quote-email
 * Body: { quoteId }
 *
 * Who and when (state §0.155): the CRM's writers only (requireWrite — ReadOnly, a
 * Technician and a Dispatcher are refused), and only on a deal the caller may
 * change (_dealAccess.mjs — a rep her own); the quote must be one the rules let be
 * sent (src/utils/quoteRules.js — approved, or a draft whose discount needs no
 * approval; never an accepted or a closed one). Before this, any signed-in member
 * could email any approved quote to its customer and flip it to Sent.
 */

import { db } from '../../db/index.js';
import { quotes, opportunities, contacts, users, settings } from '../../db/schema.js';
import { eq, and, sql, getTableColumns } from 'drizzle-orm';
import { verifyAuth, requireWrite } from './auth.mjs';
import { sendEmail } from './send-email.mjs';
import { serverErrorBody, auditAs, ownerWriteFilter, ownerClaim, claimRefused, rowAsRead, getCallerId } from './_lib.mjs';
import { dealAccess } from './_dealAccess.mjs';
import { getApprovalTiers } from './quotes.mjs';
import { quoteTransitionRefusal, quoteNeedsApproval } from '../../src/utils/quoteRules.js';
import { unpricedRefusal, movesForward } from '../../src/utils/quotePrices.js';
import { crmReadScope } from '../../src/utils/roles.js';
import { billingRecipientOf, contactsReadable, quoteRecipientOf } from '../../src/utils/quoteRecipient.js';
// Every value placed in the customer's email is escaped: notes, product names,
// terms and names are typed by people, and markup in them would reach the inbox.
import { esc } from '../../src/utils/customerNotifications.js';
// The email is the org's to its customer (state §0.234): its name, contact line and reply address, read from the
// caller's org and the sender's own row — never the app's name, never a link into the app (the customer has no
// account in it). Until §0.234 it was headed "Accelerep" and ended with a link to the CRM.
import { identityOfRow } from './_orgIdentity.mjs';
import { contactLineOf, isPlaceholderEmail, oneAddress } from '../../src/utils/orgIdentity.js';
// The quote's money (state §0.241; docs/design/sales-tax R1, R6): its lines and totals through the one copy
// (quoteTotals.js — what quotes.mjs stores, from the rate stored on the quote), its lines and its totals block through the rows
// every quote screen and the PDF draw (quoteMoneyRows.js), to the cent. Until §0.241 each row read li.qty and li.unitPrice,
// which no line carries: every row said Qty 1 at the list price, and the rows did not add up to the Total.
import { quoteMoneyRows, quoteDocLines, dayWords } from '../../src/utils/quoteMoneyRows.js';
import { cleanProductTypes } from '../../src/utils/invoices.js';
// Whether the mail went, by the one rule (state §0.441): refused — known not sent; unknown — it may have gone.
import { outcomeOfSend } from '../../src/utils/sendOutcome.js';
import { MAIL_TIMEOUT_MS } from '../../src/utils/jobTime.js';

const responseHeaders = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 204, headers: responseHeaders, body: '' };
    }
    if (event.httpMethod !== 'POST') {
        return { statusCode: 405, headers: responseHeaders, body: JSON.stringify({ error: 'Method not allowed' }) };
    }

    const auth = await verifyAuth(event);
    if (auth.error) {
        return { statusCode: auth.status || 401, headers: responseHeaders, body: JSON.stringify({ error: auth.error }) };
    }
    // Sending a quote changes it (status, sentAt) and writes to a customer: the
    // CRM's writers only.
    const forbidden = requireWrite(auth, event, responseHeaders);
    if (forbidden) return forbidden;

    const { orgId, userId } = auth;

    let body;
    try {
        body = JSON.parse(event.body || '{}');
    } catch {
        return { statusCode: 400, headers: responseHeaders, body: JSON.stringify({ error: 'Invalid JSON' }) };
    }

    const { quoteId } = body;
    if (!quoteId) {
        return { statusCode: 400, headers: responseHeaders, body: JSON.stringify({ error: 'quoteId is required' }) };
    }

    try {
        // ── 1. Load quote ─────────────────────────────────────────────────────
        // Read with its last edit as text (state §0.277): the send is claimed on the quote as read — its lines, its terms
        // and its recipient are what the email says, and the send rule was decided on them.
        const [read] = await db.select({ ...getTableColumns(quotes), stamp: sql`${quotes.updatedAt}::text` }).from(quotes)
            .where(and(eq(quotes.id, quoteId), eq(quotes.orgId, orgId)));
        const stamp = read?.stamp;
        const quote = read ? (({ stamp: _stamp, ...row }) => row)(read) : null;

        if (!quote) {
            return { statusCode: 404, headers: responseHeaders, body: JSON.stringify({ error: 'Quote not found' }) };
        }
        // Its deal decides who may send it — as it decides who may change it.
        const access = await dealAccess(auth, quote.opportunityId);
        if (!access.canRead) {
            return { statusCode: 404, headers: responseHeaders, body: JSON.stringify({ error: 'Quote not found' }) };
        }
        if (!access.canWrite) {
            return { statusCode: 403, headers: responseHeaders, body: JSON.stringify({ error: 'Forbidden: you can only send quotes on your own or unassigned deals' }) };
        }
        const refusal = quoteTransitionRefusal({
            from: quote.status, to: 'Sent to Customer', role: auth.userRole,
            needsApproval: quoteNeedsApproval(quote, await getApprovalTiers(orgId)),
        });
        if (refusal) {
            return { statusCode: 422, headers: responseHeaders, body: JSON.stringify({ error: refusal }) };
        }
        // No price yet, or no products (state §0.442): nothing goes out at $0. One the customer holds already may be sent again.
        const unpriced = movesForward(quote.status, 'Sent to Customer') ? unpricedRefusal(quote.lineItems) : null;
        if (unpriced) return { statusCode: 422, headers: responseHeaders, body: JSON.stringify({ error: unpriced }) };

        // ── 2. Load linked opportunity ────────────────────────────────────────
        const [opp] = quote.opportunityId
            ? await db.select().from(opportunities)
                .where(and(eq(opportunities.id, quote.opportunityId), eq(opportunities.orgId, orgId)))
            : [null];

        // ── 3. Resolve customer email & name ──────────────────────────────────
        // Priority: billingContact field → primary contact on opp → account name fallback
        let customerEmail = null;
        let customerName = null;

        const billing = billingRecipientOf(quote.billingContact);
        if (billing?.refused) {
            return { statusCode: 422, headers: responseHeaders, body: JSON.stringify({ error: 'This quote’s billing contact is not one email address that reaches someone, so nothing was sent.' }) };
        }
        if (billing) { customerEmail = billing.email; customerName = billing.name; }

        // Fall back to the deal's primary contact by the Quotes tab's rule, run over the org's live contacts — and only one
        // the caller may read, as the contacts GET would answer them, with an address that reaches someone (state §0.314;
        // src/utils/quoteRecipient.js). Else no recipient: the no-recipient 422 below, the same words whatever the reason. It took the text's first name over every contact of the org: a rep's request mailed, and answered with, a
        // contact their lists withhold.
        if (!customerEmail && opp) {
            const scope = crmReadScope(auth.userRole);
            const callerId = scope === 'own' ? await getCallerId(userId, orgId) : null;
            const orgContacts = await db.select().from(contacts).where(eq(contacts.orgId, orgId));
            const to = quoteRecipientOf(opp, orgContacts, contactsReadable(orgContacts, scope, callerId));
            if (to?.refused) return { statusCode: 422, headers: responseHeaders, body: JSON.stringify({ error: `The email address on file for ${to.name || 'the deal’s primary contact'} is not one the app can send to, so nothing was sent. Change it on the contact, then send the quote again.` }) };
            if (to) { customerEmail = to.email; customerName = to.name; }
        }

        // Final fallback: use account name, no email
        const accountName = opp?.account || opp?.opportunityName || quote.name || 'Customer';
        if (!customerName) customerName = accountName;

        if (!customerEmail) {
            return {
                statusCode: 422,
                headers: responseHeaders,
                body: JSON.stringify({
                    error: 'No customer email found. Add an email address to the deal’s primary contact, then send the quote again.',
                }),
            };
        }

        // ── 4. Format quote summary for email ─────────────────────────────────
        // The org's settings row, read once: who it is to its customer, and its product types' names. A read that fails throws.
        const [settingsRow] = await db.select().from(settings).where(eq(settings.orgId, orgId)).limit(1);
        // Its lines as every copy of a quote says them (quoteDocLines, state §0.442): the price after the line's discount, so a
        // row's Qty × Unit Price is its Total; the list price and the percent only where the rep shows discounts.
        const { lines, totals, showDiscounts } = quoteDocLines(quote, { types: cleanProductTypes(settingsRow?.extra?.productTypes) });
        const under = (li) => [li.unit, li.mark].filter(Boolean).join(' · ');   // "per month · Not taxed"
        const lineRows = lines.map(li => `
            <tr>
                <td style="padding: 8px 6px; font-size: 13px; color: #44403c; text-align: left; border-bottom: 1px solid #f0ece4;">${esc(li.name)}${under(li) ? `<div style="font-size: 11px; color: #a8a29e;">${esc(under(li))}</div>` : ''}</td>
                <td style="padding: 8px 6px; font-size: 13px; color: #44403c; text-align: left; border-bottom: 1px solid #f0ece4;">${esc(li.type)}</td>
                <td style="padding: 8px 6px; font-size: 13px; color: #44403c; text-align: right; border-bottom: 1px solid #f0ece4;">${esc(li.qty)}</td>
                ${showDiscounts ? `<td style="padding: 8px 6px; font-size: 13px; color: #44403c; text-align: right; border-bottom: 1px solid #f0ece4;">${esc(li.list)}</td>
                <td style="padding: 8px 6px; font-size: 13px; color: #44403c; text-align: right; border-bottom: 1px solid #f0ece4;">${esc(li.disc || '—')}</td>` : ''}
                <td style="padding: 8px 6px; font-size: 13px; color: #44403c; text-align: right; border-bottom: 1px solid #f0ece4;">${esc(li.price)}</td>
                <td style="padding: 8px 6px; font-size: 13px; font-weight: 600; color: #1c1917; text-align: right; border-bottom: 1px solid #f0ece4;">${esc(li.total)}</td>
            </tr>
        `).join('');

        // The totals block: Subtotal; Deal discount (where set); Tax (rate%) or "Tax exempt"; Total, with the tax.
        const moneyRows = quoteMoneyRows(totals, quote.dealDiscount).map(r => r.total
            ? `<div style="text-align:right;font-size:16px;font-weight:700;color:#1c1917;padding:8px 12px;border-top:2px solid #1c1917;">${esc(r.label)}: ${esc(r.value)}</div>`
            : `<div style="text-align:right;font-size:13px;color:#57534e;padding:2px 12px;">${esc(r.label)}: ${esc(r.value)}</div>`).join('');
        const quoteNum = quote.quoteNumber || quote.id;
        const validUntil = dayWords(quote.validUntil);   // the stored day as itself, at any function clock (state §0.338)

        // ── 4b. Sender signature ──────────────────────────────────────────────
        // Read server-side from the sender's own profile rather than accepted from
        // the client: a signature is attacker-controlled text going into a
        // customer's inbox, so the client must not be able to choose it for
        // somebody else, or inject markup. Looked up by the CLERK id — `userId` is
        // the Clerk id, and comparing it to users.id (usr_…) never matched, so no
        // signature ever went out (§0.155).
        // The same row gives the customer's reply its address: the rep who sends the quote (Jeff, 9 Nov, Q3). A sender with
        // none usable is told one must be added, and nothing is sent (state §0.293 — Jeff, 23 Nov: "give an alert that an
        // email address must be added"): the customer's reply would reach no one. A read that fails is the handler's 500,
        // nothing sent (guide §18b138) — it says nothing about the address; a signature never set blocks no quote.
        const [senderRow] = await db.select({ profile: users.profile, email: users.email })
            .from(users).where(and(eq(users.clerkUserId, userId), eq(users.orgId, orgId))).limit(1);
        const replyTo = oneAddress(senderRow?.email);
        const signsIn = String(senderRow?.email ?? '').trim();
        if (!replyTo && signsIn && !isPlaceholderEmail(signsIn)) {
            return { statusCode: 422, headers: responseHeaders, body: JSON.stringify({ error: 'The email address you sign in with is not one a reply can be sent to, so the customer could not reply to you. Change it in your profile, with “Change sign-in email”, then send the quote again. Nothing was sent.', field: 'email' }) };
        }
        if (!replyTo) {
            return { statusCode: 422, headers: responseHeaders, body: JSON.stringify({ error: 'Your profile has no email address, so the customer could not reply to you. An email address must be added to your profile before this quote can be sent. Nothing was sent.', field: 'email' }) };
        }
        let signatureHtml = '';
        const raw = (senderRow.profile || {}).emailSignature;
        if (raw && String(raw).trim()) {
            signatureHtml = `
      <div style="margin-top:28px;padding-top:18px;border-top:1px solid #e8e3da;font-size:13px;color:#57534e;line-height:1.6;white-space:pre-line;">${esc(raw)}</div>`;
        }

        // Who sends it: the caller's org (_orgIdentity.mjs — the Company profile, else its name in Clerk).
        const org = await identityOfRow(orgId, settingsRow);
        const orgFoot = [org.name, contactLineOf(org)].filter(Boolean).map(esc).join(' · ');

        const emailHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Quote ${esc(quoteNum)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f1;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1c1917;">
  <div style="max-width:600px;margin:40px auto;background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
    <div style="background:#1c1917;padding:28px 36px;">
      ${org.name ? `<p style="color:#f5f1eb;font-size:18px;font-weight:700;margin:0;">${esc(org.name)}</p>` : ''}
      <p style="color:#a8a29e;font-size:12px;margin:${org.name ? '4px' : '0'} 0 0;">Quote for your review</p>
    </div>
    <div style="padding:36px;">
      <h2 style="font-size:22px;font-weight:700;margin:0 0 8px;color:#1c1917;">Hi ${esc(customerName)},</h2>
      <p style="font-size:14px;line-height:1.7;color:#57534e;margin:0 0 24px;">
        Please find your quote below. If you have any questions, don't hesitate to reach out.
      </p>

      <div style="background:#f8f6f3;border:1px solid #e8e3da;border-radius:8px;padding:16px 20px;margin-bottom:24px;">
        <div style="display:flex;justify-content:space-between;font-size:13px;padding:4px 0;color:#57534e;">
          <span style="font-weight:600;color:#1c1917;">Quote Number</span><span>${esc(quoteNum)}</span>
        </div>
        ${opp ? `<div style="display:flex;justify-content:space-between;font-size:13px;padding:4px 0;color:#57534e;"><span style="font-weight:600;color:#1c1917;">Company</span><span>${esc(accountName)}</span></div>` : ''}
        ${validUntil ? `<div style="display:flex;justify-content:space-between;font-size:13px;padding:4px 0;color:#57534e;"><span style="font-weight:600;color:#1c1917;">Valid Until</span><span>${esc(validUntil)}</span></div>` : ''}
        ${quote.paymentTerms ? `<div style="display:flex;justify-content:space-between;font-size:13px;padding:4px 0;color:#57534e;"><span style="font-weight:600;color:#1c1917;">Payment Terms</span><span>${esc(quote.paymentTerms)}</span></div>` : ''}
      </div>

      ${lineRows ? `
      <div style="overflow-x:auto;margin-bottom:16px;"><table style="width:100%;border-collapse:collapse;">
        <thead>
          <tr style="background:#1c1917;">
            <th style="padding:8px 6px;font-size:11px;font-weight:700;color:#f5f1eb;text-align:left;text-transform:uppercase;letter-spacing:0.05em;">Product</th>
            <th style="padding:8px 6px;font-size:11px;font-weight:700;color:#f5f1eb;text-align:left;text-transform:uppercase;letter-spacing:0.05em;">Type</th>
            <th style="padding:8px 6px;font-size:11px;font-weight:700;color:#f5f1eb;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Qty</th>
            ${showDiscounts ? `<th style="padding:8px 6px;font-size:11px;font-weight:700;color:#f5f1eb;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">List Price</th>
            <th style="padding:8px 6px;font-size:11px;font-weight:700;color:#f5f1eb;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Disc %</th>` : ''}
            <th style="padding:8px 6px;font-size:11px;font-weight:700;color:#f5f1eb;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Unit Price</th>
            <th style="padding:8px 6px;font-size:11px;font-weight:700;color:#f5f1eb;text-align:right;text-transform:uppercase;letter-spacing:0.05em;">Total</th>
          </tr>
        </thead>
        <tbody>${lineRows}</tbody>
      </table></div>
      ${moneyRows}` : ''}

      ${String(quote.notes ?? '').trim() ? `<div style="margin-top:20px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;padding:14px 18px;font-size:13px;color:#92400e;line-height:1.6;white-space:pre-line;"><strong>Notes:</strong> ${esc(String(quote.notes).trim())}</div>` : ''}

      ${signatureHtml || `
      <p style="margin-top:28px;font-size:13px;color:#a8a29e;">
        This quote was prepared for you by your account representative. Please reply to this email with any questions.
      </p>`}
    </div>
    ${orgFoot ? `<div style="background:#f8f6f3;padding:18px 36px;border-top:1px solid #e8e3da;font-size:11px;color:#a8a29e;text-align:center;">
      <p style="margin:0;">${orgFoot}</p>
    </div>` : ''}
  </div>
</body>
</html>`;

        // ── 5. The send claimed, BEFORE the email (state §0.277) ──────────────
        // An email cannot be taken back: the quote moves to Sent first, in one batch that lands only while the quote is
        // as read — its status, lines, terms and recipient, which the email carries (the review: a Draft edited since kept
        // its status, and was marked Sent holding terms no one approved while the customer got the old ones) — and its
        // deal still the caller's or nobody's: the quote locked first, then the deal, as the save locks them (one order —
        // the review: opposite orders deadlocked). Changed, sent by a press in flight with this one, or a deal handed to
        // another rep since: no email, nothing written, said. A sent quote sent again later is a resend the rules allow.
        const dealMine = await ownerWriteFilter({ table: opportunities, entity: 'opportunity', orgId, userId, userRole: auth.userRole });
        const sentAt = new Date();
        const claim = ownerClaim(opportunities, quote.opportunityId, orgId, dealMine);
        let claimed = null;
        try {
            const done = await db.batch([rowAsRead(quotes, quoteId, orgId, stamp), ...claim, db.update(quotes)
                .set({ status: 'Sent to Customer', sentAt, updatedAt: sentAt })
                .where(and(eq(quotes.id, quoteId), eq(quotes.orgId, orgId)))
                .returning({ id: quotes.id })]);
            [claimed] = done[done.length - 1];
        } catch (e) {
            if (!claimRefused(e)) throw e;
        }
        if (!claimed) {
            const [now] = await db.select({ status: quotes.status }).from(quotes).where(and(eq(quotes.id, quoteId), eq(quotes.orgId, orgId)));
            const nowAccess = now ? await dealAccess(auth, quote.opportunityId) : null;
            if (!now || !nowAccess.canRead) return { statusCode: 404, headers: responseHeaders, body: JSON.stringify({ error: 'Quote not found' }) };
            if (!nowAccess.canWrite) return { statusCode: 403, headers: responseHeaders, body: JSON.stringify({ error: 'Forbidden: you can only send quotes on your own or unassigned deals' }) };
            // Marked sent by a press in flight with this one (the review): code 'already'. No email is claimed (state §0.441): the
            // Quotes tab's Send marks a quote and mails nothing, and another send may still be refused.
            if (now.status === 'Sent to Customer') return { statusCode: 409, headers: responseHeaders, body: JSON.stringify({ error: 'This quote was marked sent while this press was under way, so this press sent no email. Its activity shows what went.', code: 'already' }) };
            return { statusCode: 409, headers: responseHeaders, body: JSON.stringify({ error: `This quote is ${now.status || 'Draft'} now — it changed since it was opened. Nothing was sent.` }) };
        }

        // ── 6. Send email ─────────────────────────────────────────────────────
        // What became of it is outcomeOfSend's (state §0.441). Refused, nothing went: the quote goes back as it was (state §0.277)
        // — only while it still holds this send's mark. Anything else may be in the customer's inbox: it stays sent, its lines
        // locked, and the record says the service did not confirm it — it was put back, and the rep changed what they had read.
        try {
            await sendEmail({
                to: customerEmail,
                subject: `Your Quote ${quoteNum}${accountName ? ` — ${accountName}` : ''}`,
                html: emailHtml,
                fromName: org.name,
                replyTo,
                signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),
            });
        } catch (e) {
            console.error('quote-email: the send was not confirmed:', e.message);
            if (outcomeOfSend(e) !== 'refused') {
                await auditAs(orgId, userId, { action: 'quote.sent', entityType: 'quote', entityId: quoteId, entityName: quoteNum, detail: `To ${customerEmail} · ${accountName} · the mail service did not confirm the email, so it may have gone` });
                return { statusCode: 504, headers: responseHeaders, body: JSON.stringify({ error: 'The email may have been sent — the mail service did not confirm it. The quote is marked sent; check with the customer before sending it again.' }) };
            }
            const back = await db.update(quotes)
                .set({ status: quote.status, sentAt: quote.sentAt ?? null, updatedAt: new Date() })
                .where(and(eq(quotes.id, quoteId), eq(quotes.orgId, orgId), eq(quotes.status, 'Sent to Customer'), eq(quotes.sentAt, sentAt)))
                .returning({ id: quotes.id })
                .catch((undo) => { console.error('quote-email: the send failed and the quote could not be put back —', undo.message); return []; });
            const why = e.notSent ? 'The app could not hand it to the mail service.' : e.status === 429 ? 'The mail service is taking no more messages for the moment; try again in a minute.' 
                : e.status === 400 || e.status === 422 ? 'The mail service refused it; check the customer’s email address.' : 'The mail service refused it.';
            return { statusCode: 424, headers: responseHeaders, body: JSON.stringify({ error: `The email was not sent. ${why}${back.length ? '' : ' The quote may still show as sent.'}` }) };
        }
        // A quote left the app for a customer's inbox (§0.143).
        await auditAs(orgId, userId, { action: 'quote.emailed', entityType: 'quote', entityId: quoteId, entityName: quoteNum, detail: `To ${customerEmail} · ${accountName}` });

        return {
            statusCode: 200,
            headers: responseHeaders,
            body: JSON.stringify({
                success: true,
                customerName,
                customerEmail,
                quoteNumber: quoteNum,
            }),
        };

    } catch (err) {
        console.error('quote-email error:', err.message);
        return { statusCode: 500, headers: responseHeaders, body: serverErrorBody(err, 'quote-email') };
    }
};
