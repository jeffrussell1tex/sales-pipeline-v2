// src/utils/orgIdentity.js — who an org is on what its customers receive (state §0.234; guide §18b117;
// docs/design/quote-branding). One rule for the screen and the server: the Company profile's display name, else the
// org's own name in Clerk (Jeff, 9 Nov, Q1: "Clerk org name"); never the app's name. The address, phone and support
// email as the Company profile holds them. Pure — no fetch, no Clerk call: each side hands it what it has.

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

// A plain address: something@something.tld, no spaces or angle brackets. Anything else is not used as a reply
// address — Resend refuses a malformed reply_to, and the email would not go out — nor is either of the roster's
// placeholders (state §0.293): well formed, and they reach no one. Not one address: a recipient is `oneAddress` (§0.343).
const EMAIL_RE = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
// The roster's own two, stored where a member has no address: one added with none (users.mjs sanitize), one who signed in
// with none in Clerk (_lib.mjs ensureRosterRow).
export const isPlaceholderEmail = (v) => /@(placeholder\.local|no-email\.invalid)$/i.test(clean(v));
export const emailOrNull = (v) => { const s = clean(v); return EMAIL_RE.test(s) && !isPlaceholderEmail(s) ? s : null; };

// One address alone (state §0.343; Jeff, 8 Dec: "Check the address first") — what a send hands Resend as ONE recipient.
// emailOrNull is a reply address's check: a comma, a semicolon, `?`, `#`, `&`, `%`, an invisible character and a
// malformed host pass it. This is a plain ASCII address: a dot-atom local part — RFC 5322's atext without `!` and `%`
// (they route a mail on to another host), `?`, `#` and `&` (a link's marks) and `{` `}` (a merge field's; a To is never
// merged) — then one @ and a host of two or more labels (letters, digits, inner hyphens); its local part at most 64
// characters, the whole at most 254; never one of the roster's stand-ins. Anything else — a list, a display name, a quoted
// or bracketed part, a space, a control or invisible character, a letter outside ASCII — is not one address. Trimmed.
const ONE_ADDRESS_RE = /^[A-Za-z0-9'*+/=^_`|~$-]+(?:\.[A-Za-z0-9'*+/=^_`|~$-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/;
export const ONE_ADDRESS_MAX = 254;
export const ONE_ADDRESS_LOCAL_MAX = 64;
export const oneAddress = (v) => {
    if (typeof v !== 'string') return null;
    const s = v.trim();
    return s.length <= ONE_ADDRESS_MAX && s.indexOf('@') <= ONE_ADDRESS_LOCAL_MAX && ONE_ADDRESS_RE.test(s) && emailOrNull(s) === s ? s : null;
};

// An address a record may HOLD (state §0.430): one address by its shape — no list, space, bracket, quote, control or invisible
// character, one @, a host with a dot. Wider than `oneAddress`: a customer's own address may hold a mark or a letter the app
// does not mail to, and it is still their address. Asked where one is named anew, on the screen and the server alike; one a
// record holds is never asked again; a blank is none.
const HELD_RE = /^[^@<>"(),;:[\]\\\s\p{C}]+@[^@<>"(),;:[\]\\\s\p{C}.]+(?:\.[^@<>"(),;:[\]\\\s\p{C}.]+)+$/u;
export const readsAsAddress = (v) => typeof v === 'string' && HELD_RE.test(v.trim());
const textOf = (v) => String(v ?? '').trim();
/** The first of `fields` ([key, its name on the screen]) a write names anew that is no address: { error, field }, else null. */
export function addressesRefused(data, fields, ...held) {
    for (const [key, name] of fields) {
        const typed = textOf(data?.[key]);
        if (!typed || held.some((row) => row && textOf(row[key]) === typed) || readsAsAddress(typed)) continue;
        return { error: `${name}: this is not one email address. Type one, like name@company.com, or leave it blank.`, field: key };
    }
    return null;
}
/** The same for a batch: refused whole, naming the rows; `heldOf(id)` the row as stored. */
export function addressBatchRefused(rows, fields, heldOf = () => null) {
    const bad = rows.map((r) => ({ id: r.id, no: addressesRefused(r, fields, heldOf(r.id)) })).filter((r) => r.no);
    return bad.length ? { ...bad[0].no, ids: bad.map((r) => r.id) } : null;
}
// The support email a customer's reply goes to (state §0.430): one the mail service can reply to, or none.
export const supportEmailRefused = (typed, held) => (!textOf(typed) || textOf(typed) === textOf(held) || oneAddress(String(typed)) ? null
    : 'Support email: this is not one email address that reaches someone. Type one, like support@yourcompany.com, or leave it blank.');

/**
 * @param {{ displayName?, address?, city?, state?, zip?, phone?, supportEmail? }} profile  the Company profile
 * @param {string} [clerkOrgName]  the org's name in Clerk — used only when the profile has no display name
 * @returns {{ name: string, addressLines: string[], phone: string, email: string }}  empty strings, never the app's
 */
export function orgIdentityOf(profile, clerkOrgName = '') {
    const p = profile || {};
    const stateZip = [clean(p.state), clean(p.zip)].filter(Boolean).join(' ');
    const place = [clean(p.city), stateZip].filter(Boolean).join(', ');
    return {
        name: clean(p.displayName) || clean(clerkOrgName),
        addressLines: [clean(p.address), place].filter(Boolean),
        phone: clean(p.phone),
        email: clean(p.supportEmail),
    };
}

// The Company profile's keys as the settings GET answers them (settings.mjs — companyDisplayName already falls back
// to the company_name column there).
export const profileOfSettings = (s) => ({
    displayName: s?.companyDisplayName, address: s?.companyAddress, city: s?.companyCity, state: s?.companyState,
    zip: s?.companyZip, phone: s?.companyPhone, supportEmail: s?.companySupportEmail,
});

// The same from a stored settings row (the server): the keys live in `extra`, and the display name falls back to the
// company_name column as the GET's does.
export const profileOfRow = (row) => ({
    ...profileOfSettings(row?.extra),
    displayName: clean(row?.extra?.companyDisplayName) || clean(row?.companyName),
});

// A quote brand (settings.quoteBrand) as a LOOK only: without the name and contact line Edit brand no longer edits
// (Jeff, 9 Nov, Q2: "Remove, link out") — a brand saved before §0.234 may hold them, the app's own among them.
export const brandLook = (b) => {
    const look = { ...(b || {}) };
    delete look.companyName;
    delete look.contactLine;
    return look;
};

// The one contact line under the name: phone · email.
export const contactLineOf = (id) => [id?.phone, id?.email].map(clean).filter(Boolean).join(' · ');

// The From header for an email sent as the org (Q3): the org's name shown, the address the one verified sender's
// (MAIL_FROM, "Name <address>" or a bare address). No name: MAIL_FROM as it stands. The name loses the characters
// that would break the header — quotes, angle brackets, backslashes, line breaks — and is cut to 70.
export function mailFromAs(mailFrom, name) {
    const from = clean(mailFrom);
    const addr = (from.match(/<([^<>]+)>\s*$/) || [null, from])[1].trim();
    const shown = clean(String(name ?? '').replace(/["<>\\\r\n]/g, ' ')).slice(0, 70).trim();
    if (!shown || !addr) return from;
    return `"${shown}" <${addr}>`;
}
