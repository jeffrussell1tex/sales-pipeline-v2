// webToLead.js — the embeddable web-to-lead form (state §0.121). Pure: no
// React, no db, no crypto; shared by settings.mjs (the org's config, both
// halves), lead-intake.mjs (the public endpoint) and the Connected Apps card.
//
// THE MODEL. An org has ONE form, reached by ONE unguessable token that is the
// whole authority — no org id ever travels in a URL or a payload, exactly the
// public job-status rule (guide §18b35). The token is minted SERVER-SIDE in the
// settings PUT (24 random bytes, base64url) the first time the form is turned
// on, kept across every later save, and replaced only by an explicit rotate.
// A submission becomes an UNASSIGNED lead in that org — the same pool the
// claim-request flow (§0.58) and the Manager's assignment already serve — so a
// web lead is handled the way every other unowned lead is, and nothing about
// who-may-write changes for a public caller: it never names an owner.
import { escapeHtml } from './escapeMarkup.js';
import { withoutNul } from './columnFit.js';
import { readsAsAddress } from './orgIdentity.js';

export const WEB_LEAD_SOURCE = 'Web Form';

// A web-form lead's id: lead-intake.mjs makes every one `lead_web_<uuid>` — the one mark of where a lead came from that a
// member's save keeps (its source is the org's own setting and a member can type it). A rule's Slack post for such a
// lead, made by the form or by a rep's Convert, is read by Slack as written (state §0.330; Jeff, 4 Dec: "Yes, verbatim
// the whole post", "Verbatim it"); a rule's email with no To never goes to its address (state §0.343). "From outside" means made by lead-intake.mjs, known by this id alone: a lead a member
// types or imports is the org's own, whatever stranger's words it holds. No member's create, single or import, may name an id
// like this one (state §0.430; Jeff, 15 Dec, Q78: "A"); a backup's restore lands a real one by its own path.
export const WEB_LEAD_ID = 'lead_web_';
/** What a webhook's payload carries beside such a lead's event (state §0.431): its fields are a visitor's words, not a member's. */
export const WEB_FORM_MARK = Object.freeze({ from_web_form: true });
export const fromWebForm = (lead) => typeof lead?.id === 'string' && lead.id.startsWith(WEB_LEAD_ID);
export const webLeadIdRefused = (id) => (fromWebForm({ id }) ? { error: 'That lead id is kept for leads from the web form.', field: 'id' } : null);

// base64url of 24 bytes is 32 chars; the same shape as the job-status token.
export const TOKEN_RE = /^[A-Za-z0-9_-]{24,64}$/;

// What a submission may carry, with caps — a public endpoint takes nothing it
// did not ask for and nothing longer than the column holds.
export const INTAKE_FIELDS = Object.freeze([
    Object.freeze({ key: 'firstName', label: 'First name', max: 255 }),
    Object.freeze({ key: 'lastName',  label: 'Last name',  max: 255 }),
    Object.freeze({ key: 'company',   label: 'Company',    max: 255 }),
    Object.freeze({ key: 'email',     label: 'Email',      max: 255 }),
    Object.freeze({ key: 'phone',     label: 'Phone',      max: 50 }),
    Object.freeze({ key: 'message',   label: 'How can we help?', max: 4000 }),
]);

// The honeypot: a field a person never sees and a bot fills. Not in
// INTAKE_FIELDS — it is not data.
export const HONEYPOT_FIELD = 'website';

const str = (v, max) => withoutNul(typeof v === 'string' ? v : v == null ? '' : String(v)).trim().slice(0, max);

// Where a plain form's post lands afterwards: an https address a browser can open, up to 500 characters; else null.
const THANK_YOU_MAX = 500;
export function thankYouUrlOf(typed) {
    const s = typeof typed === 'string' ? typed.trim() : '';
    if (s.length > THANK_YOU_MAX || !/^https:\/\/[^\s/$.?#].[^\s]*$/i.test(s)) return null;
    try { return new URL(s).hostname.includes('.') ? s : null; } catch { return null; }
}
/** The words for a thank-you page named anew that is none (state §0.430): it was dropped and nobody was told. A blank takes it off. */
export function thankYouRefused(sent, stored) {
    const typed = String(sent?.thankYouUrl ?? '').trim();
    if (!typed || typed === String(stored?.thankYouUrl ?? '').trim() || thankYouUrlOf(typed)) return null;
    if (typed.length > THANK_YOU_MAX) return `Thank-you page: this address is longer than ${THANK_YOU_MAX} characters. Use a shorter one.`;
    return 'Thank-you page: this is not a public web address that starts with https://. Type one, like https://yourcompany.com/thanks, or leave it blank.';
}

// The key a drawn form carries (state §0.430): one a page, so the same words sent twice from it are one lead.
export const FORM_KEY = 'formKey';
export const formKeyOf = (body) => { const k = body?.[FORM_KEY]; return typeof k === 'string' && /^[0-9a-f-]{36}$/i.test(k) ? k.toLowerCase() : null; };

/**
 * Normalise the org's config. Every key exists in the result; a missing or
 * malformed config is OFF with no token. `prev` is the stored config (the
 * settings PUT passes it so a save never drops the token); `mint` is the
 * server's token factory — passed ONLY by the PUT, and only called when the
 * form is on and has no token, or a rotate was asked for. The GET and the
 * client pass no mint and can therefore never create a token.
 *
 * A SAVE (a stored config or a mint passed) takes the token from the stored
 * config, a fresh mint or a rotate — NEVER from the payload (state §0.161).
 * Until then a well-formed token in the payload replaced the stored one, so an
 * Admin of any org could save another org's public token (it is in that org's
 * website embed) and receive its leads (the cross-org audit, §9). Without
 * either (the GET, the intake) `raw` IS the stored config, read as it is.
 */
export function cleanWebToLead(raw, prev = null, mint = null) {
    const src  = raw  && typeof raw  === 'object' && !Array.isArray(raw)  ? raw  : {};
    const kept = prev && typeof prev === 'object' && !Array.isArray(prev) ? prev : {};
    const enabled = src.enabled === true;
    const saving = prev !== null || typeof mint === 'function';
    const own = saving ? kept.token : src.token;
    let token = typeof own === 'string' && TOKEN_RE.test(own) ? own : null;
    if (typeof mint === 'function' && (src.rotate === true || (enabled && !token))) {
        const t = mint();
        if (typeof t === 'string' && TOKEN_RE.test(t)) token = t;
    }
    const source = str(src.source, 100) || WEB_LEAD_SOURCE;
    // Where a plain <form> post lands afterwards. https only, or nothing — a
    // redirect target that came from the submission itself would be an open
    // redirect, so it is config, never payload.
    return { enabled, token, source, thankYouUrl: thankYouUrlOf(src.thankYouUrl) };
}

/**
 * A submission, cleaned. Returns { ok: true, lead } or { ok: false, error }.
 * The lead carries only INTAKE_FIELDS (message → notes); nothing else in the
 * payload is read. A submission with no way to reach the person is refused.
 */
export function cleanIntake(body) {
    const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    if (str(b[HONEYPOT_FIELD], 10)) return { ok: false, error: 'spam', spam: true };
    const out = {};
    for (const f of INTAKE_FIELDS) out[f.key] = str(b[f.key], f.max);
    if (out.email && !readsAsAddress(out.email)) return { ok: false, error: 'That email address does not look right.' };
    if (!out.email && !out.phone) return { ok: false, error: 'Please give an email address or a phone number so we can reach you.' };
    if (!out.firstName && !out.lastName && !out.company) return { ok: false, error: 'Please tell us your name or your company.' };
    return {
        ok: true,
        lead: {
            firstName: out.firstName || null,
            lastName:  out.lastName  || null,
            company:   out.company   || null,
            email:     out.email     || null,
            phone:     out.phone     || null,
            notes:     out.message   || null,
        },
    };
}

/** The hosted form's public URL and the embed snippet, from the site origin. */
export function webToLeadLinks(origin, token) {
    const base = String(origin || '').replace(/\/+$/, '');
    if (!token) return { formUrl: null, embed: null, postUrl: null };
    const formUrl = `${base}/lead-form/${token}`;
    const postUrl = `${base}/.netlify/functions/lead-intake?t=${token}`;
    const embed = `<iframe src="${escapeHtml(formUrl)}" title="Contact us" width="100%" height="620" style="border:0;max-width:560px" loading="lazy"></iframe>`;
    return { formUrl, postUrl, embed };
}
