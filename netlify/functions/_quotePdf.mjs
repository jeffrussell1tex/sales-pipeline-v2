/**
 * _quotePdf.mjs — the quote PDF's layout (state §0.235): what quote-pdf.mjs draws, apart from its handler, so a unit
 * suite can render it (tests/quote-pdf-pages.test.mjs) — no database, no auth, only pdfkit and the org identity rule.
 *
 * The PDF paginates. Until §0.235 it laid one page out by fixed positions and never started another itself; pdfkit
 * starts a page for every text drawn below the page's bottom margin, so the quote number alone made a second page
 * on every quote, and a quote of ~16 lines or more, or long notes, came out as one fragment a page (a 25-line quote:
 * 31 pages). Now:
 *   - the header band (the org, the quote name, the status) on page 1 only;
 *   - a row that does not fit goes to a new page, under the table's column header drawn again;
 *   - the totals kept together — a new page whole when they do not fit;
 *   - the notes wrapped here, line by line, onto new pages as they need — never over the footer;
 *   - every page's footer: the org and the date; the quote number and version, and "Page i of N" when there are more;
 *   - nothing of the body below CONTENT_BOTTOM, and every footer text bounded (no page of its own).
 *
 * Its money (state §0.241; docs/design/sales-tax R1, R6): the quote's numbers through quoteTotals.js, the one copy —
 * what quotes.mjs stores — and the totals block's rows through quoteMoneyRows.js, the rows every quote screen draws:
 * Subtotal; Deal discount (where set); Tax (rate%) or "Tax exempt" (where the quote has a rate, or is exempt);
 * Total, with the tax — every text of it bounded to its line. A quote with no rate (every quote written before tax) prints no
 * tax row, and its Total is its total as before.
 *
 * Its lines (state §0.442) are quoteMoneyRows.js quoteDocLines', the function the email, the preview and the print copy read:
 * the price after the line's discount, to the cent; the list price and the percent only where the rep shows discounts. The page
 * ends at the Total and the notes: the average discount and the three summary figures are gone (Jeff, 23 Dec: "A").
 */

import PDFDocument from 'pdfkit';
import { contactLineOf } from '../../src/utils/orgIdentity.js';
import { dayInZone, parseLocalDate } from '../../src/utils/dateLocal.js';
import { quoteMoneyRows, quoteDocLines, dayWords } from '../../src/utils/quoteMoneyRows.js';
import { DEFAULT_PRODUCT_TYPES } from '../../src/utils/invoices.js';
import { repOf } from '../../src/utils/quoteRep.js';   // the rep a customer reads: one rule for every copy of a quote (state §0.442)
export { repOf };

// ── Colour palette (the house warm stone) ────────────────────────────────────
const COLOR = {
    nearBlack:  '#1c1917',
    cream:      '#f5f1eb',
    stone:      '#f0ece4',
    gold:       '#c8b99a',
    border:     '#ddd8cf',
    muted:      '#78716c',
    dimmed:     '#a8a29e',
    blue:       '#2563eb',
    green:      '#16a34a',
    amber:      '#d97706',
    purple:     '#7c3aed',
    red:        '#dc2626',
    white:      '#ffffff',
};

// The page (LETTER, in points) and its bands.
export const PAGE_H         = 792;
export const FOOTER_H       = 36;                        // the footer band, at the foot of every page
export const CONTENT_TOP    = 36;                        // where a continued page's body starts
export const CONTENT_BOTTOM = PAGE_H - FOOTER_H - 12;    // 744 — nothing of the body is drawn below this
export const NAME_LINES     = 3;                         // a product name prints in up to three lines, then an ellipsis
export const TITLE_LINES    = 2;                         // the quote name, in the header band: two lines, then an ellipsis
export const META_LINES     = 2;                         // a meta value (the opportunity, the rep, …): two lines, then an ellipsis

// Convert hex to [r, g, b] 0-255
function hex(h) {
    const c = h.replace('#', '');
    return [parseInt(c.slice(0,2),16), parseInt(c.slice(2,4),16), parseInt(c.slice(4,6),16)];
}

// What pdfkit's built-in fonts can print of a typed text: Windows-1252 alone (state §0.442). A character outside it was written as
// bare hex, which threw every later byte of its run out of step — "Dvořák Heating" garbled the footer from the ř on, the date with
// it; 24″ printed "24 3". One outside it is its base letter (ř, r), or the plain form below, or one "?" for the character. Always
// the LAST step before a text is drawn (`put`): µ is printable, and its capital is not.
const WIN_ANSI = new Set([402, 8211, 8212, 8216, 8217, 8218, 8220, 8221, 8222, 8224, 8225, 8226, 8230, 8364, 8240, 8249, 8250, 710, 8482,
    338, 339, 732, 352, 353, 376, 381, 382]);
// The bytes 0x80-0x9F the encoding fills: text from an old Windows file holds its apostrophe as U+0092. 0x85 is a line break here.
const C1_KEPT = (c) => c === 0x80 || (c >= 0x82 && c <= 0x8C) || c === 0x8E || (c >= 0x91 && c <= 0x9C) || c === 0x9E || c === 0x9F;
const PLAIN = new Map(Object.entries({
    '″': '"', '‶': '"', '′': "'", '‵': "'", '−': '-', '‐': '-', '‑': '-', '‒': '-', '―': '-', '⁄': '/', '∕': '/',
    '≤': '<=', '≥': '>=', '≠': '!=', '≈': '~', '→': '->', '←': '<-', '№': 'No.', '℃': '°C', '℉': '°F', 'ﬁ': 'fi', 'ﬂ': 'fl',
    'μ': 'µ', 'ł': 'l', 'Ł': 'L', 'đ': 'd', 'Đ': 'D', 'ı': 'i', 'ħ': 'h', 'Ħ': 'H', 'ŧ': 't', 'Ŧ': 'T', 'ẞ': 'SS',
    // CO₂, H₂O: a subscript reads as its digit; a superscript never does (10⁴ is not 104), so it is not here.
    ...Object.fromEntries([...'₀₁₂₃₄₅₆₇₈₉'].map((c, i) => [c, String(i)])),
}));
// A pipe's size: "1⅜" is 1 3/8, never 13/8 — a space where a digit stands before it.
const FRACTIONS = new Map(Object.entries({ '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8', '⅓': '1/3', '⅔': '2/3', '⅕': '1/5', '⅖': '2/5',
    '⅗': '3/5', '⅘': '4/5', '⅙': '1/6', '⅚': '5/6' }));
export function printable(text) {
    let out = '';
    for (const ch of String(text).replace(/\t/g, '    ').replace(/[\u0085\u2028\u2029]/g, '\n').normalize('NFC')) {
        const c = ch.codePointAt(0);
        if (c === 0x0A || (c >= 0x20 && c <= 0x7E) || (c >= 0xA0 && c <= 0xFF) || C1_KEPT(c) || WIN_ANSI.has(c)) { out += ch; continue; }
        if (c < 0xA0 || /[\p{Cf}\p{M}]/u.test(ch)) continue;   // a control character; one with no width; a mark with no letter of its own
        if (FRACTIONS.has(ch)) { out += (/\d$/.test(out) ? ' ' : '') + FRACTIONS.get(ch); continue; }
        const base = ch.normalize('NFD').replace(/\p{M}/gu, '');
        out += PLAIN.get(ch) ?? (/^[A-Za-z]$/.test(base) ? base : /\p{Zs}/u.test(ch) ? ' ' : '?');
    }
    return out;
}
// In capitals, a µ left as it is: its capital reads as an M.
const capitals = (text) => String(text).replace(/[^µ]+/g, (s) => s.toUpperCase());

// The notes as the lines they print in, `width` wide in the doc's current font and size: each paragraph of the text
// wrapped where it has spaces, its own spacing and indentation kept (aligned terms stay aligned); a break eats the
// spaces it falls on; a word wider than a line broken where it must be; a blank line kept.
export function wrapLines(doc, text, width) {
    const out = [];
    const fitsIn = (s) => doc.widthOfString(s) <= width;
    for (const para of printable(String(text).replace(/\r\n?/g, '\n')).split('\n')) {
        let line = '';
        for (const tok of para.match(/ +|[^ ]+/g) || []) {
            if (fitsIn(line + tok)) { line += tok; continue; }
            if (tok.startsWith(' ')) { out.push(line); line = ''; continue; }   // the break falls on these spaces
            if (line.trim()) { out.push(line.trimEnd()); line = tok; } else line += tok;   // indentation stays with its word
            while (!fitsIn(line)) {
                let cut = line.length - 1;
                while (cut > 1 && !fitsIn(line.slice(0, cut))) cut--;
                out.push(line.slice(0, cut));
                line = line.slice(cut);
            }
        }
        out.push(line.trimEnd());
    }
    return out;
}

// ── PDF builder ───────────────────────────────────────────────────────────────
// `identity` is the sending org's (src/utils/orgIdentity.js): its name, address lines, phone and email. Rendered and
// read back by tests/quote-pdf-pages.test.mjs (the pages) and tests/integration/quote-branding.itest.mjs (the org).
// `quote` is the STORED quote (quote-pdf.mjs reads it by id in the caller's org, state §0.241); `inputLines` lines to
// print in place of its own — the handler passes none.
// `day` (yyyy-mm-dd): the day the footer prints — the day of the rep who asked for it (state §0.425).
// `types`: the org's product types, cleaned — a type the org added prints its own name (state §0.442).
export function buildPDF(quote, opportunity, inputLines, identity, owner = null, day = dayInZone(new Date()), types = DEFAULT_PRODUCT_TYPES) {
    return new Promise((resolve, reject) => {
        const org = identity || { name: '', addressLines: [], phone: '', email: '' };
        const doc = new PDFDocument({
            size: 'LETTER',
            margins: { top: 0, bottom: 40, left: 0, right: 0 },
            bufferPages: true,   // every page kept until the end, so each gets its footer and its "Page i of N"
            info: {
                Title:   quote.name || quote.quoteNumber || 'Quote',
                ...(org.name ? { Author: org.name } : {}),
                Subject: 'Sales Quote',
            },
        });

        const bufs = [];
        doc.on('data', d => bufs.push(d));
        doc.on('end',  () => resolve(Buffer.concat(bufs)));
        doc.on('error', reject);

        const PW = doc.page.width;   // 612
        const PH = doc.page.height;  // 792
        const ML = 48;  // margin left
        const MR = PW - 48; // margin right
        const CW = MR - ML; // content width = 516

        const { lines, totals, showDiscounts } = quoteDocLines({ ...quote, lineItems: inputLines || quote.lineItems || [] }, { types });

        // Every text goes through one of these two, but a notes line (measured, then drawn as measured): printable last, and
        // bounded by its `height` — an ellipsis past it, never a page of pdfkit's own (guide §18b118 rule 3).
        const put = (text, x, y, opts) => doc.text(printable(text), x, y, opts);
        // A figure is never cut ("12345…" is another quantity): one too wide for its place is drawn smaller, in one piece.
        const figure = (text, x, y, size, opts) => {
            let s = size;
            while (s > 3 && doc.fontSize(s).widthOfString(printable(text)) > opts.width) s -= 0.5;
            doc.fontSize(s).text(printable(text), x, y, opts);
        };

        const oppName  = opportunity ? (opportunity.opportunityName || opportunity.account || '') : '';
        const repName  = repOf(quote, opportunity, owner);

        // ── HEADER BAND (page 1) ───────────────────────────────────────────
        // The sending org's address lines, then its phone · email, under the quote name; taller when there are any.
        const contactLines = [...(org.addressLines || []), contactLineOf(org)].map(printable).filter(Boolean).slice(0, 3);
        const hasContactInfo = contactLines.length > 0;
        // The quote name in up to two lines (then an ellipsis); what its second line takes moves the contact lines and
        // the band down — at a fixed 60 a wrapped name printed over the org's address (§0.235, Karen's own quote).
        const quoteName = printable(quote.name || quote.quoteNumber || 'Sales Quote');
        doc.fontSize(18).font('Helvetica-Bold');
        const titleLineH = doc.currentLineHeight(true);
        const titleLines = Math.min(TITLE_LINES, Math.max(1, Math.round(doc.heightOfString(quoteName, { width: CW - 160 }) / titleLineH)));
        const titleExtra = (titleLines - 1) * titleLineH;
        const headerH = (hasContactInfo ? 110 : 88) + titleExtra;
        doc.rect(0, 0, PW, headerH).fill(hex(COLOR.nearBlack));

        // Gold accent bar
        doc.rect(ML, 20, 4, (hasContactInfo ? 68 : 48) + titleExtra).fill(hex(COLOR.gold));

        // The sending org's name — never the app's (state §0.234); none, no line.
        if (org.name) {
            doc.fillColor(hex(COLOR.gold)).fontSize(9).font('Helvetica-Bold');
            put(capitals(org.name), ML + 14, 22, { characterSpacing: 1.5, width: CW - 160, height: 11, ellipsis: true });
        }

        // Quote name, bounded to its lines
        doc.fillColor(hex(COLOR.cream)).fontSize(18).font('Helvetica-Bold');
        put(quoteName, ML + 14, 36, { width: CW - 160, height: titleLines * titleLineH + 1, ellipsis: true });

        // The org's address and contact below the quote name
        contactLines.forEach((line, i) => {
            doc.fillColor(hex(COLOR.dimmed)).fontSize(7.5).font('Helvetica');
            put(line, ML + 14, 60 + titleExtra + i * 11, { width: CW - 160, height: 10, ellipsis: true });
        });

        // Quote number + version top-right
        doc.fillColor(hex(COLOR.dimmed)).fontSize(8).font('Helvetica');
        put(quote.quoteNumber || '', MR - 120, 22, { width: 120, align: 'right', height: 10, ellipsis: true });
        put('Version ' + (quote.version || 1), MR - 120, 34, { width: 120, align: 'right', height: 10, ellipsis: true });

        // Status badge (top right)
        const statusColors = {
            'Draft':            { bg: COLOR.dimmed,  fg: COLOR.cream },
            'Pending Approval': { bg: COLOR.amber,   fg: COLOR.white },
            'Approved':         { bg: COLOR.green,   fg: COLOR.white },
            'Sent to Customer': { bg: COLOR.blue,    fg: COLOR.white },
            'Accepted':         { bg: COLOR.green,   fg: COLOR.white },
            'Rejected / Lost':  { bg: COLOR.red,     fg: COLOR.white },
        };
        const sc = statusColors[quote.status] || statusColors['Draft'];
        doc.roundedRect(MR - 100, 48, 100, 18, 4).fill(hex(sc.bg));
        doc.fillColor(hex(sc.fg)).fontSize(7).font('Helvetica-Bold');
        put(capitals(quote.status || 'DRAFT'), MR - 100, 53, { width: 100, align: 'center', characterSpacing: 0.8, height: 9, ellipsis: true });

        // ── META ROW ───────────────────────────────────────────────────────
        let y = headerH + 12;
        // The body's room: does `h` more fit above the footer? If not, a new page, its body from the top.
        const fits    = (h) => y + h <= CONTENT_BOTTOM;
        const newPage = () => { doc.addPage(); y = CONTENT_TOP; };

        const metaItems = [
            ['Opportunity',   oppName   || '—'],
            ['Rep',           repName   || '—'],
            ['Valid Until',   dayWords(quote.validUntil) || '—'],
            ['Payment Terms', quote.paymentTerms || '—'],
        ];
        const metaW = CW / metaItems.length;
        metaItems.forEach(([label, value], i) => {
            const x = ML + i * metaW;
            doc.fillColor(hex(COLOR.dimmed)).fontSize(7).font('Helvetica-Bold');
            put(label.toUpperCase(), x, y, { width: metaW - 8, characterSpacing: 0.8, height: 9, ellipsis: true });
            // A value in up to two lines, then an ellipsis: a third ran past the divider into the table, and a very long
            // one gave the whole body a page of pdfkit's own (§0.235 review).
            doc.fillColor(hex(COLOR.nearBlack)).fontSize(9).font('Helvetica');
            put(value, x, y + 12, { width: metaW - 8, height: META_LINES * doc.currentLineHeight(true) + 1, ellipsis: true });
        });

        // Divider
        y += 34;
        doc.moveTo(ML, y).lineTo(MR, y).lineWidth(0.5).strokeColor(hex(COLOR.border)).stroke();
        y += 12;

        // ── LINE ITEMS TABLE ───────────────────────────────────────────────
        // The columns every copy of a quote has (state §0.442), the list price and the percent only where discounts are shown. Money
        // takes 62 points at 8.5 ("-$99,999,999.99"), the largest quantity 43 ("999,999.99").
        const widths = showDiscounts
            ? [['Product', 146], ['Type', 56], ['Qty', 50], ['List Price', 74], ['Disc %', 42], ['Unit Price', 74], ['Total', 74]]
            : [['Product', 226], ['Type', 78], ['Qty', 56], ['Unit Price', 78], ['Total', 78]];
        let colX = ML;
        const cols = widths.map(([label, w], i) => { const x = colX; colX += w; return { label, x, w, align: i < 2 ? 'left' : 'right' }; });

        // The column header — at the table's top, and again atop every page its rows continue on.
        const TABLE_HEAD_H = 18;
        const tableHead = () => {
            doc.rect(ML, y, CW, TABLE_HEAD_H).fill(hex(COLOR.stone));
            cols.forEach(col => {
                doc.fillColor(hex(COLOR.muted)).fontSize(7).font('Helvetica-Bold');
                put(col.label.toUpperCase(), col.x + 4, y + 5, { width: col.w - 8, align: col.align, characterSpacing: 0.6, height: 9, ellipsis: true });
            });
            y += TABLE_HEAD_H;
        };
        tableHead();

        // Line rows
        if (lines.length === 0) {
            doc.rect(ML, y, CW, 28).fill(hex(COLOR.white));
            doc.fillColor(hex(COLOR.dimmed)).fontSize(9).font('Helvetica');
            put('No line items', ML + 4, y + 10, { width: CW - 8, align: 'center', height: 11, ellipsis: true });
            y += 28;
        } else {
            lines.forEach((item, idx) => {
                // The row is as tall as its product name (up to NAME_LINES lines, the rest cut with an ellipsis) and
                // the line under it — never a fixed height a long name runs out of: over the next row, or past the
                // floor, where pdfkit gave the name's tail a page of its own (§0.235 review).
                const name = printable(item.name);
                // Under it, what its price is for ("per month") and "Not taxed" where the quote taxes others (state §0.442): every
                // recurring line said "/mo × 12 months", one sold by the year too.
                const sub  = [item.unit, item.mark].filter(Boolean).join(' · ');
                doc.fontSize(8.5).font('Helvetica-Bold');
                const nameW = cols[0].w - 8;
                const lineH = doc.currentLineHeight(true);
                // Counted in lines: heightOfString lands a hair off a whole number of lines, and a ceil of that hair
                // grew every row by a point (§0.235's own suite caught it).
                const nameLines = Math.min(NAME_LINES, Math.max(1, Math.round(doc.heightOfString(name, { width: nameW }) / lineH)));
                const nameH = nameLines * lineH;
                const extra = (nameLines - 1) * lineH;             // what a name past its first line adds; 0 for one line
                const subAt = 16 + extra;
                const rowH  = (sub ? 28 : 22) + Math.ceil(extra);   // a one-line row as before §0.235; one with a line under its name 28
                // A row that does not fit: a new page, under the column header again.
                if (!fits(rowH)) { newPage(); tableHead(); }
                // Alternating row bg
                doc.rect(ML, y, CW, rowH).fill(hex(idx % 2 === 0 ? COLOR.white : COLOR.stone));

                // Product name, bounded to its lines
                doc.fillColor(hex(COLOR.nearBlack)).fontSize(8.5).font('Helvetica-Bold');
                put(name, cols[0].x + 4, y + 5, { width: nameW, height: nameH + 1, ellipsis: true });
                if (sub) {
                    doc.fillColor(hex(COLOR.dimmed)).fontSize(7).font('Helvetica');
                    put(sub, cols[0].x + 4, y + subAt, { width: nameW, height: 9, ellipsis: true });
                }

                // Type badge (text only, no box — keeps it clean in PDF): the org's name for it
                const type = String(totals.lines[idx].productType || '').replace('-', '_');
                const typeColor = type === 'recurring' ? COLOR.blue : type === 'service' ? COLOR.purple : COLOR.amber;
                doc.fillColor(hex(typeColor)).fontSize(7).font('Helvetica-Bold');
                put(item.type, cols[1].x + 4, y + 7, { width: cols[1].w - 4, height: 9, ellipsis: true });

                // Its figures, right-aligned in the columns after those two: the quantity the line was priced at (state §0.334),
                // the list price and the percent off where shown, the price after it, and the total — Qty x Unit Price is its Total.
                [item.qty, ...(showDiscounts ? [item.list, item.disc || '—'] : []), item.price, item.total].forEach((value, i, all) => {
                    const col = cols[i + 2];
                    const off = col.label === 'Disc %';
                    doc.fillColor(hex(off ? (item.disc ? COLOR.amber : COLOR.dimmed) : COLOR.nearBlack)).font(i === all.length - 1 ? 'Helvetica-Bold' : 'Helvetica');
                    figure(value, col.x, y + 7, 8.5, { width: col.w - 4, align: 'right', height: 11 });
                });

                y += rowH;
            });
        }

        // Table bottom border
        doc.moveTo(ML, y).lineTo(MR, y).lineWidth(0.5).strokeColor(hex(COLOR.border)).stroke();

        // ── TOTALS BLOCK — kept together ───────────────────────────────────
        const totalsX = ML + CW - 220;

        // The rows every quote screen draws (quoteMoneyRows.js): Subtotal, Deal discount, Tax or "Tax exempt", Total —
        // to the cent, so they add up.
        const totalsRows = quoteMoneyRows(totals, quote.dealDiscount).map((row) => ({
            label: row.label, value: row.value, bold: row.total === true, color: row.key === 'deal' ? COLOR.amber : null,
        }));

        // The whole block's height: the gap and the totals rows.
        const summaryH = 16 + totalsRows.reduce((h, row) => h + (row.bold ? 18 : 14), 0);
        if (!fits(summaryH)) newPage();
        y += 16;

        totalsRows.forEach(row => {
            // Each text bounded to its one line (guide §18b118 rule 3): never a second line over the next row, never a
            // page of pdfkit's own.
            doc.fillColor(hex(row.color || COLOR.muted)).fontSize(8).font(row.bold ? 'Helvetica-Bold' : 'Helvetica');
            put(row.label, totalsX, y, { width: 130, height: 10, ellipsis: true });
            doc.fillColor(hex(row.bold ? COLOR.nearBlack : COLOR.muted)).font(row.bold ? 'Helvetica-Bold' : 'Helvetica');
            figure(row.value, totalsX + 130, y, row.bold ? 11 : 8, { width: 90, align: 'right', height: row.bold ? 14 : 10 });
            y += row.bold ? 18 : 14;
        });

        // ── NOTES / TERMS — line by line, onto new pages as they need ──────
        const notesText = (quote.notes && quote.notes.trim()) ? quote.notes : null;
        if (notesText) {
            y += 14;
            doc.fontSize(8.5).font('Helvetica');
            const noteLineH = doc.currentLineHeight() + 2;
            // Blank lines before the first and after the last dropped; the first line's indentation kept, as before §0.235.
            const noteLines = wrapLines(doc, notesText.replace(/^(?:[ \t]*\r?\n)+/, '').trimEnd(), CW);
            // The heading never stands alone at a page's foot: it goes with its first line.
            if (!fits(12 + noteLineH)) newPage();
            doc.fillColor(hex(COLOR.muted)).fontSize(7.5).font('Helvetica-Bold');
            put('NOTES & TERMS', ML, y, { width: CW, characterSpacing: 0.8, height: 10, ellipsis: true });
            y += 12;
            doc.fillColor(hex(COLOR.nearBlack)).fontSize(8.5).font('Helvetica');
            for (const line of noteLines) {
                if (!fits(noteLineH)) { newPage(); doc.fillColor(hex(COLOR.nearBlack)).fontSize(8.5).font('Helvetica'); }
                // Drawn as measured, already printable (wrapLines): with a width, pdfkit's own wrapper re-measures each word with its trailing space
                // and can push a line's last word below it — over the footer (§0.235's own test caught it).
                if (line) doc.text(line, ML, y, { lineBreak: false });
                y += noteLineH;
            }
        }

        // ── FOOTER — on every page ─────────────────────────────────────────
        const footerY = PH - FOOTER_H;
        const date = parseLocalDate(day).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
        const qNum = quote.quoteNumber || '';
        const ver  = 'v' + (quote.version || 1);
        const { start, count } = doc.bufferedPageRange();
        for (let i = start; i < start + count; i++) {
            doc.switchToPage(i);
            doc.rect(0, footerY, PW, FOOTER_H).fill(hex(COLOR.stone));
            doc.moveTo(0, footerY).lineTo(PW, footerY).lineWidth(0.5).strokeColor(hex(COLOR.border)).stroke();

            // Both texts sit below the page's bottom margin: each bounded to its line, or pdfkit gives it a page.
            doc.fillColor(hex(COLOR.dimmed)).fontSize(7.5).font('Helvetica');
            put((org.name ? org.name + ' · ' : '') + date,
                    ML, footerY + 12, { width: CW / 2, height: 10, ellipsis: true });

            const pageOf = count > 1 ? ' · Page ' + (i - start + 1) + ' of ' + count : '';
            put(qNum + ' · ' + ver + pageOf, MR - CW / 2, footerY + 12, { width: CW / 2, align: 'right', height: 10, ellipsis: true });
        }

        doc.end();
    });
}
