// A link built from a value a member, a customer or a stranger typed (state §0.334; guide §18b165; Jeff, 6 Dec: "Print
// windows + all links"): its scheme is the app's and the value is encoded inside it — never the value as typed. An
// email is a mailto: link whose address cannot add a recipient or a Bcc; a phone a tel: link; a web address a link only
// when it is http(s) — any other scheme (javascript:, data:, vbscript:, file:) is no link, drawn as the text typed. The
// one module: no other file under src/ writes mailto:, tel: or an href from a stored value (THE GUARD,
// tests/print-links.test.mjs). React 18 does not stop a javascript: href; this does.

// What a browser sets aside before it reads a URL's scheme (the URL Standard): a tab, LF or CR anywhere, and C0 controls
// and spaces at either end — so "java\tscript:" and " javascript:" are read as javascript:, and here too. In one pass
// each way (the review: a regex trimming the end went back over every run of spaces inside, a stored value of a long
// run freezing every screen that drew it).
const asBrowserReads = (value) => {
    const text = String(value ?? '').replace(/[\t\n\r]/g, '');
    let from = 0, to = text.length;
    while (from < to && text.charCodeAt(from) <= 0x20) from++;
    while (to > from && text.charCodeAt(to - 1) <= 0x20) to--;
    return text.slice(from, to);
};

// A scheme: a letter, then letters, digits, + and -, then a colon. A scheme may hold a dot too, but one with a dot is
// read here as a host (a website "example.com:8080"): prefixed https:// it is an ordinary link, never another scheme.
const SCHEME = /^([a-z][a-z0-9+-]*):/i;

/**
 * A web address as an href: as typed when it is http: or https: and a host follows (its two slashes), https:// before it
 * when it names no scheme (a website typed "example.com"), and null when it names any other scheme, http(s) with no two
 * slashes ("https:/x", "https:?x" — a browser reads them as a path on the app's own site) or nothing — so the screen
 * draws it as text.
 */
export function webHref(value) {
    const url = asBrowserReads(value);
    if (!url) return null;
    const scheme = SCHEME.exec(url);
    if (scheme) return /^https?:[/\\]{2}/i.test(url) ? url : null;
    return `https://${url.replace(/^[/\\]+/, '')}`;
}

/** A web address a write names anew that names a scheme other than http(s) — what the server refuses (accounts.mjs). */
export const webAddressRefused = (value) => asBrowserReads(value) !== '' && webHref(value) === null;

// An account's LinkedIn address a write names anew is a web address: one naming any scheme but http(s) — javascript:,
// data: — is refused, naming the field, nothing written; one a record holds, sent again as it stands, is never asked
// again — a save's own row, or either record of a merge (accounts.mjs, merge.mjs). The screens draw any such value as
// text (webHref).
export const LINKEDIN_REFUSED = 'The LinkedIn address must be a web address (https://…).';
export const linkedInRefused = (d, ...storedRows) => !!d && typeof d === 'object' && 'linkedInUrl' in d
    && webAddressRefused(d.linkedInUrl)
    && !storedRows.some(stored => String(d.linkedInUrl ?? '').trim() === String(stored?.linkedInUrl ?? '').trim());

/**
 * The mailto: link a member's mail client opens: the address percent-encoded but its @, so a typed "?bcc=", "&cc=" or
 * comma is part of one address, never a second recipient or a field; the subject and body URL-encoded.
 */
export function mailtoHref(to, subject, body) {
    const params = [];
    if (subject) params.push('subject=' + encodeURIComponent(subject));
    if (body)    params.push('body='    + encodeURIComponent(body));
    const address = encodeURIComponent(String(to ?? '').trim()).replace(/%40/g, '@');
    return `mailto:${address}${params.length ? '?' + params.join('&') : ''}`;
}

/** A phone number as a tel: link, encoded whole but its +; null when nothing was typed, so the screen draws no link. */
export function telHref(phone) {
    const number = String(phone ?? '').trim();
    return number ? `tel:${encodeURIComponent(number).replace(/%2B/g, '+')}` : null;
}
