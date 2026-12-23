// src/utils/quotePrices.js — a quote line's price is the price book's (state §0.441, guide §18b254; Jeff, Q87 A). Pure: the
// server (quotes.mjs, on a create and a save) and the line editor ask the same functions, so neither says what the other
// refuses. A lower price is a discount, which the approval tiers read; a price typed low was a discount no tier saw.
//
// A HELD line is never asked: one the stored lines hold — the same product, unit, type and price. So an old quote saves and
// versions as it stands, whatever the book says now, with a new quantity or a new discount too.
//
// A price not entered is none, apart from 0 (state §0.442): a quote with one, or with no products, is not submitted or sent.
import { sameShape, roundCents } from './quoteTotals.js';
import { quoteLineToJobItem, quoteDiscountJobItems, fmtMoney } from './invoices.js';

const none = (v) => v == null || (typeof v === 'string' && v.trim() === '');
const PLAIN = /^\s*[-+]?(\d+(\.\d*)?|\.\d+)\s*$/;
// A figure: a number, or plain decimal text of one — never a list, true or "0x64", which Number() reads as numbers.
const figure = (v) => ((typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && PLAIN.test(v)) ? Number(v) : null);
// The same value: none as none, else by number, else as text, else the same list or object (one stored before the rules).
const same = (v, stored) => {
    if (none(v) || none(stored)) return none(v) && none(stored);
    const a = figure(v), b = figure(stored);
    if (a !== null && b !== null) return a === b;
    return typeof v === 'object' ? sameShape(v, stored) : typeof stored !== 'object' && String(v).trim() === String(stored).trim();
};
const listOf = (v) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === 'object');
const linesOf = (v) => (Array.isArray(v) ? v : []);
const idOf = (li) => (typeof li?.productId === 'string' && li.productId.trim() ? li.productId : null);
const unitOf = (v) => (none(v) ? 'flat' : String(v).trim());
const typeOf = (v) => (none(v) ? '' : String(v).trim().replaceAll('_', '-'));
const productOf = (li, products) => listOf(products).find((p) => p.id === li?.productId) || null;
const bookPriceOf = (p) => figure(p?.listPrice) || figure(p?.price) || 0;

/** Does the book set this product's price? Not a Custom / Variable Price product's, nor one stored with none or 0: the rep types those. */
export const bookPriced = (product) => !!product && product.customPrice !== true && bookPriceOf(product) !== 0;
/** The price a new line opens at: the book's, else none — a 0 nobody typed went out as one the rep had (state §0.442). */
export const openingPrice = (product) => (bookPriced(product) ? bookPriceOf(product) : '');

const heldLine = (li, held) => listOf(held).some((s) => (idOf(s) === idOf(li)) && unitOf(s.unit) === unitOf(li.unit)
    && typeOf(s.productType) === typeOf(li.productType) && same(li.listPrice, s.listPrice));
const atBook = (li, p) => figure(li.listPrice) !== null && roundCents(figure(li.listPrice)) === roundCents(bookPriceOf(p))
    && unitOf(li.unit) === unitOf(p.unit) && typeOf(li.productType) === typeOf(p.productType || p.type);

// "a month", "an hour"; a flat or a one-time price is said alone.
const perUnit = (unit) => {
    const u = unitOf(unit);
    return /^(flat|one[-_ ]?time)$/i.test(u) ? '' : ` ${/^([aeio]|hour)/i.test(u) ? 'an' : 'a'} ${u}`;
};

/** The products whose price a write asks: those of its lines the stored ones do not hold. None, and the book is not read. */
export const productsAsked = (lines, heldLines = []) => [...new Set(listOf(lines).filter((li) => !heldLine(li, heldLines)).map(idOf).filter(Boolean))];

/**
 * The first line whose price is not the price book's, in words naming it from 1, or null. `products` are the org's as read —
 * one not among them is left to the server, which reads inactive ones too: its link check refuses another org's on a create, and
 * quotes.mjs linesRefused one the org does not hold on a save;
 * the line's own customPrice flag is never read. `heldLines`: every line the stored quote, or a new version's sources, hold.
 */
export function linePriceRefusal(lines, products, heldLines = []) {
    for (const [i, li] of linesOf(lines).entries()) {
        if (!li || typeof li !== 'object' || heldLine(li, heldLines)) continue;
        if (!idOf(li)) return `Line ${i + 1}: pick a product from the price book.`;
        const p = productOf(li, products);
        if (!p) continue;
        if (!bookPriced(p)) {
            if (none(li.listPrice) || figure(li.listPrice) !== null) continue;
            return `Line ${i + 1}: the price must be a number.`;
        }
        if (!atBook(li, p)) return `Line ${i + 1}: "${p.name || li.productName || 'This product'}" is ${fmtMoney(bookPriceOf(p))}${perUnit(p.unit)} in the price book now. For a lower price, use the discount.`;
    }
    return null;
}

/**
 * The lines as they would be sent: one named anew, of a product the book prices, at the book's price, unit and type; every other
 * as it stands. A line held with no price, whose product the book has priced since, takes the book's too (state §0.442): it was
 * held blank, with no box to type one in.
 */
export function pricedLines(lines, products, heldLines = []) {
    const list = linesOf(lines);
    const out = list.map((li) => {
        const p = li && typeof li === 'object' ? productOf(li, products) : null;
        if (!bookPriced(p) || atBook(li, p) || (heldLine(li, heldLines) && !none(li.listPrice))) return li;
        return { ...li, listPrice: bookPriceOf(p), unit: unitOf(p.unit), productType: typeOf(p.productType || p.type) };
    });
    return out.some((li, i) => li !== list[i]) ? out : list;
}

const PRICED_AT_NOTHING = (v) => none(v) || !Number.isFinite(Number(v));   // text that is no number is priced at 0 too

/**
 * Why a quote's lines cannot go out (state §0.442; Jeff, 23 Dec: "Stop both"), in words, or null: no products, or the first line
 * with no price yet — both went to the customer at $0, and an accept set the deal's value to $0. A 0 typed is a price. Asked on a
 * move forward of a quote the customer does not hold — submitted, approved, sent, accepted from Approved — never on a save.
 */
export function unpricedRefusal(lineItems) {
    const lines = linesOf(lineItems);
    if (!lines.length) return 'This quote has no products yet — add one before it goes out.';
    const at = lines.findIndex((li) => PRICED_AT_NOTHING(li?.listPrice));
    if (at < 0) return null;
    return `Line ${at + 1}: ${lines[at]?.productName ? `"${lines[at].productName}"` : 'this product'} has no price yet — enter one before the quote goes out.`;
}
/** Is this move one unpricedRefusal is asked on? */
export const movesForward = (from, to) => (from || 'Draft') !== to && (['Pending Approval', 'Approved', 'Sent to Customer'].includes(to) || (to === 'Accepted' && from === 'Approved'));

/**
 * A product on more lines than any ONE of `heldLists` holds it (the stored quote's lines; one list for each version of a new
 * version's number, never all of them together: v1 and v2 with one line each would let v3 hold two). Words naming the later line, or null.
 */
export function repeatedProductRefusal(lines, heldLists = []) {
    const count = (list, id) => listOf(list).filter((li) => idOf(li) === id).length;
    const seen = new Map();
    for (const [i, li] of linesOf(lines).entries()) {
        const id = idOf(li);
        if (!id) continue;
        const n = (seen.get(id) || 0) + 1;
        seen.set(id, n);
        if (n > 1 && n > Math.max(0, ...linesOf(heldLists).map((list) => count(list, id)))) {
            return `Line ${i + 1}: ${li.productName ? `"${li.productName}"` : 'this product'} is on this quote already — change that line instead.`;
        }
    }
    return null;
}

/** The largest money one line of the job this quote becomes can hold, either side of 0 (dispatch_job_line_items: ten digits, two of them cents). */
export const LINE_MONEY_MAX = 99999999.99;
const past = (row) => (Math.abs(Number(row.unitPrice)) > LINE_MONEY_MAX ? ['price', Number(row.unitPrice)]
    : Math.abs(Number(row.totalPrice)) > LINE_MONEY_MAX ? ['total', Number(row.totalPrice)] : null);
const jobRowsOf = (terms) => {
    const lines = linesOf(terms?.lineItems).map((li, i) => quoteLineToJobItem(li, i));
    return { lines, discounts: quoteDiscountJobItems(lines, terms, lines.length) };
};

/**
 * What the job could not hold of this quote's money, by the job's own rows (quoteLineToJobItem, quoteDiscountJobItems):
 * { words, field: 'lineItems' | 'dealDiscount' } for the first row past it, or null. An accepted quote is final, so one past it
 * could never become a job. `heldTerms`: the stored quote, or a new version's sources. A line one of them holds — product, price,
 * quantity and discount — stands; a deal discount too, where that quote's own was past it already.
 */
export function lineMoneyRefusal(terms, heldTerms = []) {
    const { lines, discounts } = jobRowsOf(terms), held = listOf(heldTerms);
    for (const [i, row] of lines.entries()) {
        const over = past(row);
        if (!over) continue;
        const li = terms.lineItems[i];
        if (held.some((t) => listOf(t.lineItems).some((s) => idOf(s) === idOf(li) && same(li.listPrice, s.listPrice)
            && same(li.quantity, s.quantity) && same(li.discountPct, s.discountPct)))) continue;
        return { words: `Line ${i + 1}: its ${over[0]} can be ${over[1] > 0 ? 'at most ' : 'no less than -'}${fmtMoney(LINE_MONEY_MAX)}.`, field: 'lineItems' };
    }
    if (discounts.some(past) && !held.some((t) => same(terms.dealDiscount, t.dealDiscount) && jobRowsOf(t).discounts.some(past))) {
        return { words: `The deal discount can take at most ${fmtMoney(LINE_MONEY_MAX)} off.`, field: 'dealDiscount' };
    }
    return null;
}
