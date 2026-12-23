// The one escape for text going into markup another client reads (state §0.329; guide §18b161). Every name, deal,
// stage, note or field a member, a customer or a stranger typed is TEXT wherever the server puts it: in an email's HTML
// (its <title> too) it is escapeHtml's, in a Slack post's mrkdwn escapeMrkdwn's. Never a copy of either in another file
// (THE GUARD, tests/markup-escapes.test.mjs). A subject line, an SMS and Slack's plain_text are text already — nothing
// parses them, so nothing is escaped there.

const HTML = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Text into HTML — an element's content or a quoted attribute. Nothing (null, undefined) is none. */
export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => HTML[ch]);

/** A typed note into HTML, keeping its lines: escaped first, then each line break a <br> (guide §12b4). */
export const escapeHtmlLines = (value) => escapeHtml(value).replace(/\r?\n/g, '<br>');

const MRKDWN = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

/**
 * Text into Slack's mrkdwn: its three control characters as entities, so a "<!channel>" is no mention and a
 * "<https://…|Click>" no link (Slack: "Escaping text"). Its formatting marks (* _ ~ `) are left as typed.
 */
export const escapeMrkdwn = (value) => String(value ?? '').replace(/[&<>]/g, (ch) => MRKDWN[ch]);

// A cut never leaves half a character: an emoji is two UTF-16 units, and a lone first half is no character at all.
const wholeChars = (s) => {
    const last = s.charCodeAt(s.length - 1);
    return last >= 0xd800 && last <= 0xdbff ? s.slice(0, -1) : s;
};

/** Text cut to `max` characters, never inside a character, a "…" where it was cut (state §0.428). */
export function cutText(value, max) {
    const s = String(value ?? '');
    return s.length <= max ? s : `${wholeChars(s.slice(0, Math.max(0, max - 1)))}…`;
}

/** Escaped mrkdwn cut to `max` characters, never inside an entity or a character, a "…" where it was cut. */
export function cutMrkdwn(escaped, max) {
    const s = String(escaped ?? '');
    if (s.length <= max) return s;
    return `${wholeChars(s.slice(0, Math.max(0, max - 1))).replace(/&(?:a|am|amp|l|lt|g|gt)?$/, '')}…`;
}

// Slack's own limits on a post's text objects (Block Kit: a section's or a context's text 3,000 at most, each of a
// section's fields 2,000, a header's 150, a button's 75) — over any, Slack refuses the whole message and the alert is
// lost. An escape grows a field up to five times, so the one sender (send-slack.mjs sendSlack) fits every post to them:
// each text object cut to the limit of the place it stands — mrkdwn by cutMrkdwn, plain_text by whole characters — and
// every string made whole (a half character an earlier cut by units left, JSON would carry as a bare \u escape). A
// builder may cut more carefully first (a web-form lead's heading, a report's table by whole lines). A url is never cut.
export const SLACK_TEXT_MAX = 3000;
export const SLACK_FIELD_MAX = 2000;
export const SLACK_HEADER_MAX = 150;
export const SLACK_BUTTON_MAX = 75;

// Every half of a character standing alone taken out: a first half with no second after it, a second with no first.
const wellFormed = (s) => {
    let out = '';
    for (let i = 0; i < s.length; i += 1) {
        const c = s.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff) {
            const d = s.charCodeAt(i + 1);
            if (d >= 0xdc00 && d <= 0xdfff) { out += s[i] + s[i + 1]; i += 1; }
            continue;
        }
        if (c >= 0xdc00 && c <= 0xdfff) continue;
        out += s[i];
    }
    return out;
};

// The limit a text object holds where it stands: under a header's text, a field, a button's text, else its parent's.
const limitAt = (n, key, max) => (n.type === 'header' && key === 'text' ? SLACK_HEADER_MAX
    : key === 'fields' ? SLACK_FIELD_MAX
        : n.type === 'button' && key === 'text' ? SLACK_BUTTON_MAX
            : max);

/** A post's blocks fitted to Slack's limits; the blocks handed in are not changed. */
export function fitSlackBlocks(blocks) {
    const fit = (n, max) => {
        if (typeof n === 'string') return wellFormed(n);
        if (Array.isArray(n)) return n.map((x) => fit(x, max));
        if (!n || typeof n !== 'object') return n;
        const out = {};
        for (const [k, v] of Object.entries(n)) out[k] = fit(v, limitAt(n, k, max));
        if (n.type === 'mrkdwn' && typeof out.text === 'string') out.text = cutMrkdwn(out.text, max);
        if (n.type === 'plain_text' && typeof out.text === 'string') out.text = cutText(out.text, max);
        return out;
    };
    return fit(blocks, SLACK_TEXT_MAX);
}

/** A post's top-level text (the notification preview) made whole; anything not a string as given. */
export const fitSlackText = (text) => (typeof text === 'string' ? wellFormed(text) : text);

// Read as written (state §0.330; guide §18b162; Jeff, 4 Dec: "All but rule messages"). An escape makes a typed "<!channel>"
// or "<https://…|Click>" text, but a mrkdwn text object Slack parses by default (`verbatim: false`) still turns a bare
// URL into a link and parses some plain mentions — a web-form visitor's "https://evil.test" was a link in the org's
// channel. The one sender marks every mrkdwn text object `verbatim: true` (Slack: "it won't modify any plain-text
// content"; its formatting and a link the app writes as <url|label> still render) — unless the object says `false`,
// which only an automation rule's message on an event of the org's own does (the Admin's own links). plain_text is never
// parsed: nothing to say. The top-level text is a string, which verbatim cannot reach — escaped, as §0.329 left it.
/** A post's blocks with every mrkdwn text object verbatim unless it says false; the blocks handed in are not changed. */
export function slackVerbatim(blocks) {
    const mark = (n) => {
        if (Array.isArray(n)) return n.map(mark);
        if (!n || typeof n !== 'object') return n;
        const copy = {};
        for (const [k, v] of Object.entries(n)) copy[k] = mark(v);
        if (n.type === 'mrkdwn') copy.verbatim = n.verbatim !== false;
        return copy;
    };
    return mark(blocks);
}
