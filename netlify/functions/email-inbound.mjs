import crypto from 'crypto';
import { db } from '../../db/index.js';
import { activities, contacts, opportunities, users } from '../../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { verifyAuth } from './auth.mjs';
import { serverErrorBody, resolveCaller } from './_lib.mjs';
import { faultOf } from './_faults.mjs';
import { normaliseBodyText, htmlToText, attachmentNamesOf, notesOf, envelopeOf } from './_inboundText.mjs';
import { dayInZone } from '../../src/utils/dateLocal.js';
import { canEditCrm } from '../../src/utils/roles.js';
import { inboundContactOf, inboundDealOf } from '../../src/utils/inboundLinks.js';   // whom and which deal it is about (state §0.430)
import { checkLinks } from './_links.mjs';
import { rescoreDeals } from './_dealScore.mjs';
import { fitColumn, withoutNul } from '../../src/utils/columnFit.js';   // text the app builds, cut to its column (state §0.335)

// ── BCC email dropbox ────────────────────────────────────────────────────────
// Each org gets a unique, unguessable BCC address. A rep BCCs it on any email;
// the provider (Resend Inbound) webhooks the parsed message here, and we log it
// as an Email activity on the matching contact, their account and the one open deal
// they are on (state §0.430).
//
// Address format:  log-<orgId>-<sig>@<INBOUND_DOMAIN>
//   sig = first 16 hex chars of HMAC-SHA256(orgId, BCC_SECRET)
// Stateless: no token table; the signature both identifies and authenticates
// the org, so a guessed/forged address fails verification.
//
// Personal addresses (state §0.91, Jeff: "option 1 … I also like the from
// address attribution"):  me-<users.id>-<sig>@<INBOUND_DOMAIN>
//   sig = first 16 hex chars of HMAC-SHA256('user:' + users.id, BCC_SECRET)
// The user id (app-owned usr_<uuid>, globally unique) names BOTH the org and
// the owner: an email logged through it is inserted with ownerId = that user,
// so the rep's own visibility rule shows it to them, their managers and
// admins, and to no other rep. A deactivated user's address stops working —
// the lookup requires users.active. Any contact in the org may match (Jeff's
// option 1): a rep emailing a colleague's client still produces a true record,
// and the owner says who sent it.
// The org address stays as the shared fallback; an email through it is
// attributed by matching the From address to the org's roster (users.email),
// and is unowned when nothing matches.
//
// Endpoints:
//   GET  (Clerk-authed)  -> { address, configured, myAddress } — the org's
//                           address and the caller's personal one (null when the
//                           caller has no roster row).
//   POST (webhook)       -> verified via Svix signature (RESEND_INBOUND_SECRET)
//                           or ?secret=<INBOUND_SHARED_SECRET> for other providers.
//
// Required env vars: BCC_SECRET, INBOUND_DOMAIN, RESEND_INBOUND_SECRET
// (or INBOUND_SHARED_SECRET), and RESEND_API_KEY (to fetch the full message —
// Resend's webhook carries metadata only: no body, no header recipients).

const NOTES_MAX = 4000;

const orgSig = (orgId) =>
    crypto.createHmac('sha256', process.env.BCC_SECRET || '')
        .update(orgId).digest('hex').slice(0, 16);

const orgAddress = (orgId) =>
    `log-${orgId}-${orgSig(orgId)}@${process.env.INBOUND_DOMAIN || ''}`;

// Personal address: keyed on the app user id, in its own HMAC namespace so an
// org signature can never be replayed as a user's and vice versa.
const userSig = (userId) =>
    crypto.createHmac('sha256', process.env.BCC_SECRET || '')
        .update('user:' + userId).digest('hex').slice(0, 16);

const userAddress = (userId) =>
    `me-${userId}-${userSig(userId)}@${process.env.INBOUND_DOMAIN || ''}`;

const sigMatches = (expected, given) => {
    try { return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(String(given).toLowerCase())); }
    catch { return false; }
};

// Parse "me-<users.id>-<sig>@domain" out of any recipient; verify sig; return the
// ACTIVE roster row it names, or null. The row carries the org and the owner.
// A member's own zone, as they stored it: an email is logged on the day it came to them (state §0.425).
const ZONE = sql`${users.profile}->>'timezone'`;

async function userFromRecipients(addresses) {
    for (const raw of addresses) {
        const m = String(raw || '').match(/(?:^|<|\s)me-(usr_[0-9a-fA-F-]{36})-([a-fA-F0-9]{16})@/);
        if (!m) continue;
        const [, userId, sig] = m;
        if (!sigMatches(userSig(userId), sig)) continue;
        const [row] = await db
            .select({ id: users.id, orgId: users.orgId, name: users.name, active: users.active, timezone: ZONE })
            .from(users)
            .where(eq(users.id, userId));
        if (row && row.active !== false) return row;
    }
    return null;
}

// From-address attribution for the ORG address: the sender is a roster member
// of THIS org (never another's), matched on users.email, case-insensitively.
async function ownerFromSender(orgId, fromEmail) {
    if (!fromEmail) return null;
    const rows = await db
        .select({ id: users.id, name: users.name, email: users.email, active: users.active, timezone: ZONE })
        .from(users)
        .where(eq(users.orgId, orgId));
    const hit = rows.find(u => u.active !== false && String(u.email || '').trim().toLowerCase() === fromEmail);
    return hit ? { id: hit.id, name: hit.name, timezone: hit.timezone } : null;
}

// Parse "log-<orgId>-<sig>@domain" out of any recipient; verify sig; return orgId.
function orgFromRecipients(addresses) {
    for (const raw of addresses) {
        const addr = String(raw || '').toLowerCase();
        const m = addr.match(/(?:^|<|\s)log-([a-z0-9_]+)-([a-f0-9]{16})@/i);
        if (!m) continue;
        const [, orgIdLower, sig] = m;
        // Clerk org ids are case-sensitive but our match lowercased; recompute against
        // the literal substring from the original string to preserve case.
        const orig = String(raw).match(/log-([A-Za-z0-9_]+)-([A-Fa-f0-9]{16})@/);
        const orgId = orig ? orig[1] : orgIdLower;
        if (crypto.timingSafeEqual(Buffer.from(orgSig(orgId)), Buffer.from(sig.toLowerCase()))) return orgId;
    }
    return null;
}

// Verify a Resend (Svix) webhook signature: HMAC-SHA256 over "id.timestamp.body"
// with the base64 portion of the signing secret ("whsec_...").
function verifySvix(event) {
    const secret = process.env.RESEND_INBOUND_SECRET;
    if (!secret) return false;
    const id = event.headers['svix-id'];
    const ts = event.headers['svix-timestamp'];
    const sigHeader = event.headers['svix-signature'];
    if (!id || !ts || !sigHeader) return false;
    // Reject stale timestamps (5 min window) to blunt replay.
    if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
    const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
    const expected = crypto.createHmac('sha256', key)
        .update(`${id}.${ts}.${event.body}`).digest('base64');
    return sigHeader.split(' ').some(part => {
        const candidate = part.includes(',') ? part.split(',')[1] : part;
        try {
            return candidate.length === expected.length &&
                crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(expected));
        } catch { return false; }
    });
}

const emailOnly = (s) => {
    const m = String(s || '').match(/<([^>]+)>/);
    return (m ? m[1] : String(s || '')).trim().toLowerCase();
};

// Pull every email address out of a raw header value (handles display names,
// angle brackets, and multiple comma-separated addresses).
const extractEmails = (s) =>
    (String(s || '').match(/[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}/gi) || [])
        .map(a => a.toLowerCase());

// Resend's received-email `to`/`cc`/`bcc` carry the SMTP ENVELOPE recipient
// (our dropbox address) — NOT the message's header To/Cc. The real recipients
// (the contact a rep BCC'd us on) live in the parsed `headers` map. Pull them
// from the recipient-bearing headers, normalizing key case and the two header
// shapes Resend may return (object map, or array of { name, value }).
function headerAddresses(full) {
    const h = full && full.headers;
    if (!h) return [];
    const map = {};
    if (Array.isArray(h)) {
        for (const it of h) {
            const name = String((it && (it.name || it.key)) || '').toLowerCase();
            if (name) map[name] = (it && it.value) || '';
        }
    } else if (typeof h === 'object') {
        for (const k of Object.keys(h)) map[k.toLowerCase()] = h[k];
    }
    const wanted = ['to', 'cc', 'delivered-to', 'x-original-to', 'x-forwarded-to'];
    return wanted.flatMap(name => extractEmails(map[name]));
}

// A read of the provider that FAILED — it refused us, was too busy, did not answer in time, or its answer broke off — is
// not a message with nothing in it (state §0.421): the webhook is answered 503, so the provider sends it again. A read it
// answered as "no such message" stays that. The activity's id is the message's own, so a second delivery logs it once.
const READ_MS = 8_000;
class ProviderUnread extends Error {}
const isUnread = (status) => [401, 403, 408, 429].includes(status) || status >= 500;

// Last resort: if neither the structured fields nor the headers map surface a
// usable recipient, download the raw RFC822 message (signed, short-lived URL)
// and parse To/Cc out of its header block. Header parsing only — bounded work.
// null: it could not be read (state §0.421).
async function rawRecipients(full) {
    const url = full && full.raw && full.raw.download_url;
    if (!url) return [];
    try {
        const res = await fetch(url, { signal: AbortSignal.timeout(READ_MS) });
        if (!res.ok) { console.log(`email-inbound: raw download -> ${res.status}`); return isUnread(res.status) ? null : []; }
        const raw = await res.text();
        // Header block ends at the first blank line; unfold folded continuation lines.
        const headerBlock = raw.split(/\r?\n\r?\n/, 1)[0] || '';
        const unfolded = headerBlock.replace(/\r?\n[ \t]+/g, ' ');
        const addrs = [];
        for (const line of unfolded.split(/\r?\n/)) {
            const m = line.match(/^(to|cc|delivered-to|x-original-to):(.*)$/i);
            if (m) addrs.push(...extractEmails(m[2]));
        }
        return addrs;
    } catch (e) {
        console.warn('email-inbound: raw download failed:', faultOf(e));
        return null;
    }
}

// What the Received emails API returns for a real Outlook message (read back
// from a row on 8 Sep 2026, state §0.93): keys object,id,to,from,created_at,
// subject,message_id,bcc,cc,reply_to,html,html_format,text,headers,
// received_for,raw,attachments — `text` WITH its line breaks, `html` too, and
// `attachments` as [{ id, filename, content_type, content_id,
// content_disposition, size }]. The normaliser and attachmentNamesOf in
// _inboundText.mjs are written to that shape.
// Resend's email.received webhook payload contains ONLY metadata plus the SMTP
// envelope recipient in `to` (i.e. the dropbox address itself) — the real header
// To/Cc and the body are NOT included and must be fetched back by email_id via
// the Received emails API (docs: “Webhooks do not include the email body,
// headers, or attachments”). Falls back to the sent-email endpoint defensively.
async function fetchReceivedEmail(emailId) {
    const key = process.env.RESEND_API_KEY;
    if (!key || !emailId) return null;
    const get = async (endpoint, url) => {
        const res = await fetch(url, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(READ_MS) });
        if (!res.ok) {
            console.log(`email-inbound: received email ${emailId} (${endpoint}) -> ${res.status}`);
            if (isUnread(res.status)) throw new ProviderUnread(`the provider answered ${res.status}`);
            return null;
        }
        return res.json();
    };
    try {
        const fromReceiving = await get('receiving', `https://api.resend.com/emails/receiving/${emailId}`);
        if (fromReceiving) return { data: fromReceiving, endpoint: 'receiving' };
        const fromEmails = await get('emails', `https://api.resend.com/emails/${emailId}`);
        if (fromEmails) return { data: fromEmails, endpoint: 'emails' };
        return null;
    } catch (e) {
        console.warn('email-inbound: fetch of received email failed:', faultOf(e));
        throw new ProviderUnread('the received email could not be fetched', { cause: e });
    }
}

// htmlToText, the body normaliser and the attachment-name reader live in
// _inboundText.mjs (state §0.93) so they can be tested without a database.

export const handler = async (event) => {
    const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization' };
    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };

    try {
        // ── GET: return this org's dropbox address (Clerk-authed, for Settings UI) ──
        if (event.httpMethod === 'GET') {
            // verifyAuth returns { userId, orgId, ... } on success or { error, status }
            // on failure (see accounts.mjs) — not a payload object.
            const auth = await verifyAuth(event);
            if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
            // An email logged is an activity written: a role that writes none is handed no address (state §0.430).
            if (!canEditCrm(auth.userRole)) return { statusCode: 403, headers, body: JSON.stringify({ error: 'Forbidden: insufficient role' }) };
            if (!process.env.BCC_SECRET || !process.env.INBOUND_DOMAIN) {
                return { statusCode: 200, headers, body: JSON.stringify({ address: null, myAddress: null, configured: false }) };
            }
            // The caller's personal address needs their roster row (app id), which
            // resolveCaller finds through users.clerk_user_id, org-scoped. A row that could not be read is said as that
            // (`myAddressUnread`), never as no row — and the org's address, which needs no read, is handed all the same (state §0.421).
            let myAddress = null, myAddressUnread = false;
            try {
                const caller = await resolveCaller(auth.userId, auth.orgId);
                myAddress = caller?.id ? userAddress(caller.id) : null;
            } catch (e) { console.warn('email-inbound: the caller could not be read:', faultOf(e)); myAddressUnread = true; }
            return { statusCode: 200, headers, body: JSON.stringify({ address: orgAddress(auth.orgId), myAddress, ...(myAddressUnread && { myAddressUnread }), configured: true }) };
        }

        if (event.httpMethod !== 'POST') {
            return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
        }

        // ── POST: provider webhook ──
        const qs = event.queryStringParameters || {};
        const sharedOk = process.env.INBOUND_SHARED_SECRET && qs.secret === process.env.INBOUND_SHARED_SECRET;
        if (!sharedOk && !verifySvix(event)) {
            return { statusCode: 401, headers, body: JSON.stringify({ error: 'Invalid webhook signature' }) };
        }
        // No dropbox secret, no dropbox (state §0.161): with BCC_SECRET unset every
        // address's signature would be an HMAC under an empty key — computable by
        // anyone, for any org. The GET already reports this as not configured.
        if (!process.env.BCC_SECRET) {
            return { statusCode: 503, headers, body: JSON.stringify({ error: 'Inbound email is not configured' }) };
        }

        const body = JSON.parse(event.body || '{}');
        // Resend inbound shape: { type: 'email.received', data: { from, to, cc, bcc, subject, text, html } }
        // Accept a flat shape too, for other providers / manual tests.
        const mail = body.data || body;
        const from = mail.from?.email || mail.from || '';
        const toList = [].concat(mail.to || [], mail.cc || [], mail.bcc || [])
            .map(r => (r && typeof r === 'object') ? (r.email || '') : r);
        // A personal address names the org AND the owner; the org address names
        // the org, and the owner is whoever the From address matches on the roster.
        const viaUser = await userFromRecipients(toList);
        const orgId = viaUser ? viaUser.orgId : orgFromRecipients(toList);
        if (!orgId) {
            // Unknown/forged dropbox address — acknowledge so the provider doesn't retry.
            return { statusCode: 200, headers, body: JSON.stringify({ ok: true, matched: false, reason: 'no valid dropbox recipient' }) };
        }

        // The webhook's `to` was just the dropbox (envelope); fetch the full parsed
        // message for the real header To/Cc (contact matching) and the body (notes).
        const fetched = await fetchReceivedEmail(mail.email_id);
        const full = fetched?.data || null;

        const subject = String((full?.subject ?? mail.subject) || '').slice(0, 500);
        const rawText = full
            ? (full.text || htmlToText(full.html))
            : (mail.text || htmlToText(mail.html));
        // Line breaks survive (§0.93 — every run of whitespace, newlines included,
        // had been collapsed to one space, so the viewer had nothing to show).
        const text = normaliseBodyText(rawText);
        // Names only; the files are not stored. Whichever payload carried them.
        const attachmentNames = attachmentNamesOf(full ? full.attachments : mail.attachments);

        // Match a contact: prefer the real header recipients (a rep BCCs us on mail
        // addressed TO the contact), then the sender (inbound mail forwarded to the
        // dropbox). The header To/Cc are NOT in `full.to` — that's the envelope, i.e.
        // our own dropbox address — so we read `full.headers`, with a raw-MIME fallback.
        const fromEmail = emailOnly(from);
        // Our own dropbox addresses are never contact candidates. With the inbound
        // domain known, exclude by domain (a contact named me-…@theirs.com is a
        // contact); without it, by the two prefixes.
        const inboundDomain = String(process.env.INBOUND_DOMAIN || '').toLowerCase();
        const isExternal = (e) => e && !(inboundDomain ? e.endsWith('@' + inboundDomain) : /^(log|me)-/.test(e));

        // Structured fields too (defensive: tolerate string OR { email } entry shapes).
        const structured = full
            ? [].concat(full.to || [], full.cc || [], full.bcc || [])
                .map(r => (r && typeof r === 'object') ? (r.email || '') : r)
                .map(emailOnly)
            : [];

        let recipients = [
            ...headerAddresses(full),
            ...structured,
            ...toList.map(emailOnly),
        ].filter(isExternal);

        // Only download the raw message if the parsed fields yielded nothing to match.
        let usedRaw = false;
        if (recipients.length === 0 && full) {
            const raw = await rawRecipients(full);
            // Whom it was sent to was not read (state §0.421): never filed on its sender, or on nobody, for good.
            if (raw === null) throw new ProviderUnread('the raw message could not be downloaded');
            recipients = raw.filter(isExternal);
            usedRaw = true;
        }

        const candidates = [...new Set([...recipients, fromEmail].filter(Boolean))];

        const orgContacts = await db.select().from(contacts).where(eq(contacts.orgId, orgId));
        const owner = viaUser ? { id: viaUser.id, name: viaUser.name, timezone: viaUser.timezone } : await ownerFromSender(orgId, fromEmail);
        const matched = inboundContactOf(candidates, orgContacts, owner?.id);
        if (!matched) {
            // Surface what we tried so the webhook delivery log is self-diagnosing: whether the
            // full-email fetch worked and how many addresses were tried — never the addresses (state §0.449).
            const shape = full ? {
                endpoint: fetched.endpoint,
                keys: Object.keys(full),
                headerKeys: (full.headers && typeof full.headers === 'object' && !Array.isArray(full.headers))
                    ? Object.keys(full.headers)
                    : (Array.isArray(full.headers) ? 'array' : null),
                rawAvailable: !!(full.raw && full.raw.download_url), usedRaw,
            } : null;
            const tried = { fetchedFullEmail: !!full, candidates: candidates.length, orgContactCount: orgContacts.length, shape };
            console.log('email-inbound: no match', JSON.stringify(tried));
            return { statusCode: 200, headers, body: JSON.stringify({
                ok: true, matched: false, reason: 'no contact matched participants',
                debug: tried,
            }) };
        }

        // Idempotency: Resend retries failed webhook deliveries and events can be
        // replayed from the dashboard. Derive the activity's primary key
        // deterministically from (orgId + RFC Message-ID) so a duplicate delivery of
        // the SAME email collides on the existing PK instead of inserting a second
        // activity. With a Message-ID we get exact-once logging; without one (rare,
        // non-conformant senders) we fall back to a random id and accept the small
        // duplicate risk rather than dropping the activity.
        const messageId = String((full && full.message_id) || mail.message_id || '').trim();
        // The envelope for the record (item 27, state §0.105): From as the provider
        // gave it, the header To and Cc as address lists, the Message-ID — the
        // header fields when the fetched message has them, else the payload's own.
        const envelope = envelopeOf({ full, mail });
        const activityId = messageId
            ? 'id_' + crypto.createHash('sha256').update(orgId + '|' + messageId).digest('hex').slice(0, 36)
            : 'id_' + crypto.randomUUID();

        // Its links by the activities endpoint's own check (state §0.430): an account merged away is the one it was merged into,
        // one that is gone is none — a mail is never refused for a link its contact holds.
        const linked = await checkLinks([{ key: 'accountId', kind: 'account' }], { accountId: matched.accountId || null }, null, orgId);
        const deals = await db.select({ id: opportunities.id, stage: opportunities.stage, contactIds: opportunities.contactIds })
            .from(opportunities).where(and(eq(opportunities.orgId, orgId), sql`${opportunities.contactIds} @> ${JSON.stringify([matched.id])}::jsonb`));
        const opportunityId = inboundDealOf(matched.id, deals);

        const today = dayInZone(new Date(), owner?.timezone);
        const activity = {
            id: activityId,
            type: 'Email',
            date: today,
            subject: subject || null,
            notes: notesOf({ subject, body: text, attachmentNames }, NOTES_MAX) || 'Email (no body captured)',
            outcome: null,
            duration: null,
            opportunityId,
            contactId: matched.id,
            contactIds: [matched.id],
            accountId: linked.error ? null : (linked.set.accountId ?? matched.accountId) || null,
            leadId: null,
            // Owned by the rep the address or the sender names; the author is their
            // roster name so lists read like every other activity. Unowned when
            // neither matched — visible to everyone, attributed to the raw sender.
            ownerId: owner?.id || null,
            author: fitColumn(activities.author, owner?.name || fromEmail || null),   // a sender's address, cut to the column (state §0.335)
            emailFrom: envelope.from || null,
            emailTo: envelope.to,
            emailCc: envelope.cc,
            emailMessageId: envelope.messageId || null,
            createdAt: new Date(),
            orgId,
        };
        const [inserted] = await db.insert(activities).values(Object.fromEntries(Object.entries(activity).map(([k, v]) => [k, withoutNul(v)]))).onConflictDoNothing().returning();
        if (!inserted) {
            // PK collision => we already logged this exact message for this org.
            // Idempotent no-op; report success with the stable id so replays are safe.
            return { statusCode: 200, headers, body: JSON.stringify({ ok: true, matched: true, deduped: true, activityId }) };
        }

        if (opportunityId) await rescoreDeals(orgId, [opportunityId]);   // a deal's score moves with the activities on it; never throws
        return { statusCode: 200, headers, body: JSON.stringify({ ok: true, matched: true, activityId: inserted.id, ownerId: owner?.id || null }) };
    } catch (error) {
        if (error instanceof ProviderUnread) {
            console.error('email-inbound: not logged, to be sent again —', faultOf(error));
            return { statusCode: 503, headers, body: JSON.stringify({ error: 'The message could not be read from the email provider. Send it again.' }) };
        }
        return { statusCode: 500, headers, body: await serverErrorBody(error, 'email-inbound') };
    }
};
