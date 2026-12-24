// _customerNotify.mjs — tell the customer (state §0.111). Called by
// dispatch-jobs.mjs after a create or update has been written; never throws,
// never changes the response the dispatcher gets. Reads the org's switches
// (settings.extra.customerNotifications, off by default), decides what the
// change means (customerNotifications.js notificationPlan), sends by email
// (Resend) and by SMS (Twilio, only when the site has credentials), issues the
// job's public status token on first use, and appends every attempt — sent or
// not, and why not — to the job's customer_notifications trail.
//
// Tenant safety: the customer, the technician and the settings row are all
// read BY THIS JOB'S ORG; nothing here takes an id from a request body.
import { db } from '../../db/index.js';
import { dispatchJobs, dispatchCustomers, dispatchTechnicians, settings } from '../../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { randomBytes } from 'crypto';
import { sendEmail, emailTemplates } from './send-email.mjs';
import { sendSms } from './send-sms.mjs';
import { identityOfRow } from './_orgIdentity.mjs';
import { MAIL_TIMEOUT_MS, SMS_TIMEOUT_MS } from '../../src/utils/jobTime.js';   // a service that never answers holds no save (state §0.439)
import { oneAddress, contactLineOf } from '../../src/utils/orgIdentity.js';
import {
    noticeEnding, cleanCustomerNotifications, notificationPlan, channelsFor, whenText, smsText, publicStatusPath,
} from '../../src/utils/customerNotifications.js';
import { faultOf } from './_faults.mjs';

const siteUrl = () => (process.env.APP_URL || process.env.URL || 'https://salespipelinetracker.com').replace(/\/$/, '');
export const smsConfigured = () => !!(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER);
// 24 random bytes, URL-safe: the status link's whole authority. Never an id.
export const newPublicToken = () => randomBytes(24).toString('base64url');

// Who the org is to its customer (state §0.234): the Company profile, else its name in Clerk — the one rule
// (_orgIdentity.mjs), read from this job's org's row. The words' last resort stays "Your service provider".

/**
 * @param {{ orgId: string, before: object|null, after: object, actorName?: string|null }} p
 *   before/after are dispatch_jobs rows (drizzle camelCase); before is null on create.
 * → { sent: trailEntry[], token: string|null }  (sent = the entries appended by this call)
 */
export async function notifyCustomer({ orgId, before, after, actorName = null }) {
    try {
        if (!orgId || !after?.id) return { sent: [], token: after?.publicToken || null };
        const [srow] = await db.select().from(settings).where(eq(settings.orgId, orgId));
        const cfg = cleanCustomerNotifications(srow?.extra?.customerNotifications);
        const types = notificationPlan({ before, after, cfg });
        if (!types.length) return { sent: [], token: after.publicToken || null };

        const [cust] = await db.select().from(dispatchCustomers)
            .where(and(eq(dispatchCustomers.id, after.customerId), eq(dispatchCustomers.orgId, orgId)));
        if (!cust) return { sent: [], token: after.publicToken || null };
        const [tech] = after.assignedTechId
            ? await db.select().from(dispatchTechnicians)
                .where(and(eq(dispatchTechnicians.id, after.assignedTechId), eq(dispatchTechnicians.orgId, orgId)))
            : [];

        // The status link: issued once, kept for the life of the job — minted only where the job holds none, in the write
        // itself (state §0.285): two notices at once each minted one and the second wrote over the first, so the link the
        // first message carried stopped resolving. This notice sends the one the job holds — none where the job moved to another
        // customer meanwhile: the link would show the first one the second's address (state §0.439).
        let token = after.publicToken || null;
        if (cfg.statusLink && !token) {
            const [held] = await db.update(dispatchJobs).set({ publicToken: sql`coalesce(${dispatchJobs.publicToken}, ${newPublicToken()})` })
                .where(and(eq(dispatchJobs.id, after.id), eq(dispatchJobs.orgId, orgId), eq(dispatchJobs.customerId, after.customerId))).returning({ publicToken: dispatchJobs.publicToken });
            token = held?.publicToken || null;
        }
        const statusUrl = cfg.statusLink && token ? `${siteUrl()}${publicStatusPath(token)}` : null;

        const identity = await identityOfRow(orgId, srow);
        // A customer's reply reaches the org's support email (Jeff, 9 Nov, Q3); none on file, no reply is asked for.
        const replyTo = oneAddress(identity.email);   // one the mail service would refuse is none (state §0.428)
        const detail = {
            companyName:   identity.name || 'Your service provider',
            contactLine:   contactLineOf(identity),
            canReply:      !!replyTo,
            customerName:  cust.contactName || cust.name,
            jobTitle:      after.title,
            when:          whenText(after),
            techFirstName: tech?.firstName || null,
            statusUrl,
        };

        // The job as the message is about to say it (state §0.445): deleted, or moved to another customer, since it was written —
        // nothing is sent.
        const [still] = await db.select({ id: dispatchJobs.id }).from(dispatchJobs)
            .where(and(eq(dispatchJobs.id, after.id), eq(dispatchJobs.orgId, orgId), eq(dispatchJobs.customerId, after.customerId)));
        if (!still) return { sent: [], token };

        const added = [];
        const at = new Date().toISOString();
        const entry = (type, channel, to, ok, extra = {}) => added.push({ type, channel, to: to || null, at, ok, by: actorName || null, ...extra });

        for (const type of types) {
            const ch = channelsFor(type, cfg);
            if (ch.email) {
                const typed = String(cust.contactEmail || '').trim(), to = oneAddress(typed);
                if (!typed) entry(type, 'email', null, false, { error: 'no customer email on file' });
                else if (!to) entry(type, 'email', typed, false, { error: 'the customer email on file is not one email address that reaches someone' });
                else {
                    try {
                        const tpl = type === 'on_the_way'
                            ? emailTemplates.customerTechOnTheWay(detail)
                            : emailTemplates.customerAppointmentConfirmed(detail);
                        await sendEmail({ to, ...tpl, fromName: identity.name, replyTo, signal: AbortSignal.timeout(MAIL_TIMEOUT_MS) });
                        entry(type, 'email', to, true);
                    } catch (e) { console.error('customer-notify email:', faultOf(e)); entry(type, 'email', to, false, noticeEnding(e, 'email')); }
                }
            }
            if (ch.sms) {
                const to = String(cust.contactPhone || '').trim();
                if (!to) entry(type, 'sms', null, false, { error: 'no customer phone on file' });
                else if (!smsConfigured()) entry(type, 'sms', to, false, { error: 'SMS not configured on this site' });
                else {
                    try {
                        const r = await sendSms({ to, body: smsText(type, detail), signal: AbortSignal.timeout(SMS_TIMEOUT_MS) });
                        if (r && r.success === false) entry(type, 'sms', to, false, { error: 'the customer phone on file is not a phone number' });
                        else entry(type, 'sms', to, true);
                    } catch (e) { console.error('customer-notify sms:', faultOf(e)); entry(type, 'sms', to, false, noticeEnding(e, 'sms')); }
                }
            }
        }

        // Appended to the trail as stored, in the write itself (state §0.285): each notice wrote back the trail its caller's
        // write had read plus its own, so two at once on one job kept only the later's — an attempt lost from the record.
        // Stored as the list it is since §0.445; one from before, JSON text in the jsonb column, is read alike, none as empty. A
        // string whose text is no list (a restored file's, say) starts the list afresh, as the read-and-write did (the review:
        // a cast of it threw, and every later notice's record was lost).
        if (added.length) {
            const cn = dispatchJobs.customerNotifications;
            await db.update(dispatchJobs).set({ customerNotifications: sql`(case when jsonb_typeof(${cn}) = 'array' then ${cn} when jsonb_typeof(${cn}) = 'string' and (${cn} #>> '{}') is json array then (${cn} #>> '{}')::jsonb else '[]'::jsonb end) || ${JSON.stringify(added)}::jsonb` })
                .where(and(eq(dispatchJobs.id, after.id), eq(dispatchJobs.orgId, orgId)));
        }
        return { sent: added, token };
    } catch (err) {
        console.error('customer-notify:', faultOf(err));
        return { sent: [], token: after?.publicToken || null, error: faultOf(err) };
    }
}
