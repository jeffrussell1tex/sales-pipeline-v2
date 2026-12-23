// src/utils/quoteMoneyRows.js — a quote's money as its screens say it (state §0.241; docs/design/sales-tax R6, Jeff's
// answers 10 Nov). Pure — no React, no DOM, no database; the numbers are quoteTotals.js's, the one copy (R1).
//
// The totals block every quote screen draws — the builder, the customer preview, the compare columns, the print
// copy — reads these rows: Subtotal; Deal discount (where the quote has one); Tax (rate%), or "Tax exempt"; Total.
// Money to the cent in that block, so the rows add up (the rest of the tab keeps whole dollars). A quote with no rate
// and not exempt — every quote written before tax — shows no tax row, and its Total is its total as before.
//
// quoteDocLines (state §0.442) is a quote's lines as its customer reads them: ONE function for the PDF, the email, the customer
// preview and the print copy, so the same quote never says two unit prices. The price is the price after the line's discount;
// the list price and the percent only where the rep turned "Show discounts" on for that quote (Jeff, 23 Dec: "Line by line").
//
// Also here: the tax rate as a member types it (Settings → Quotes' default, a quote's own rate), one rule for both;
// a new line's Taxable from its product (Q2: none reads taxable); and the short words a card says of a quote's tax.

import { cleanTaxRate, roundCents, lineTaxable, quoteTotals } from './quoteTotals.js';
import { fmtMoney, productTypeLabel, DEFAULT_PRODUCT_TYPES } from './invoices.js';
import { PRODUCT_UNITS } from './constants.js';
import { parseLocalDate } from './dateLocal.js';

// A percent in words: 8.25 → "8.25", 10.00 → "10".
export const pctWords = (v) => String(roundCents(Number(v) || 0));

/**
 * The money block's rows, in order: [{ key, label, value, total? }].
 *   subtotal  "Subtotal"                         the lines' totals
 *   deal      "Deal discount (5%)"               only where the quote's deal discount is not 0
 *   tax       "Tax (8.25%)" | "Tax exempt"       only where the quote has a rate, or is exempt
 *   total     "Total"                            with the tax (grandTotal) — the pre-tax total where there is none
 * `totals` is quoteTotals' answer; `dealDiscount` the quote's (a percent, "10.00" or 10).
 */
export function quoteMoneyRows(totals, dealDiscount) {
    const t = totals || {};
    const rows = [{ key: 'subtotal', label: 'Subtotal', value: fmtMoney(t.subtotal) }];
    const dd = Number(dealDiscount) || 0;
    if (dd !== 0) rows.push({ key: 'deal', label: `Deal discount (${pctWords(dd)}%)`, value: fmtMoney(-(Number(t.discountAmount) || 0)) });
    if (t.taxExempt === true) rows.push({ key: 'tax', label: 'Tax exempt', value: fmtMoney(0) });
    else if (t.taxRate != null) rows.push({ key: 'tax', label: `Tax (${pctWords(t.taxRate)}%)`, value: fmtMoney(t.taxAmount) });
    rows.push({ key: 'total', label: 'Total', value: fmtMoney(t.grandTotal), total: true });
    return rows;
}

/**
 * What a card says of a quote's tax beside its pre-tax value (the Approvals cards, Quotes in flight): null where the
 * quote has no rate and is not exempt; "Tax exempt"; else "+ $70.99 tax (8.25%)".
 */
export function quoteTaxNote(totals) {
    const t = totals || {};
    if (t.taxExempt === true) return 'Tax exempt';
    if (t.taxRate == null) return null;
    return `+ ${fmtMoney(t.taxAmount)} tax (${pctWords(t.taxRate)}%)`;
}

/** A stored day as a customer's document says it — "December 31, 2026"; text that is no day as stored; none is ''. */
export function dayWords(v) {
    const s = String(v ?? '').trim();
    return (/^\d{4}-\d{2}-\d{2}/.test(s) && parseLocalDate(s.slice(0, 10))?.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })) || s;
}

/** 'Not taxed' on a line the quote's tax leaves out — only where the quote taxes others: at no rate, 0%, or exempt, none is singled out. */
export const untaxedMark = (totals, line) => (Number(totals?.taxRate) > 0 && totals.taxExempt !== true && !lineTaxable(line) ? 'Not taxed' : '');

// "per month", "per hour": the price book's own units; a flat or a one-time price is said alone, any other unit as typed.
const unitWords = (unit) => {
    const u = String(unit ?? '').trim();
    if (!u || /^(flat|one[-_ ]?time)$/i.test(u)) return '';
    return PRODUCT_UNITS.find((x) => x.value === u.toLowerCase())?.label.toLowerCase() || u;
};
const qtyWords = (q) => Number(q).toLocaleString('en-US', { maximumFractionDigits: 10 });
// The type's name; one the org no longer has is no words of a customer's ('pt_ab12cd').
const typeWords = (type, types) => {
    const words = String(productTypeLabel(type, types));
    return /^pt_/.test(words) ? '—' : words;
};

/**
 * quoteDocLines(quote, { types }) → { showDiscounts, totals, lines: [{ name, type, unit, mark, qty, list, disc, price, total }] } —
 * every value a string ready to print, money to the cent. `types` the org's product types, cleaned (cleanProductTypes). The
 * stored quote alone: no price book is asked, or a line stored with no price would show the book's while the total held 0.
 *   price  the line's price after its discount, so qty × price is its total
 *   list, disc  the list price and "15%" ('' on a line with no discount) where quote.showDiscounts is true, else both ''
 *   unit   "per month" ('' for a flat price); mark  untaxedMark's
 * The columns, the same order everywhere: Product, Type, Qty, [List Price, Disc %,] Unit Price, Total.
 */
export function quoteDocLines(quote, { types = DEFAULT_PRODUCT_TYPES } = {}) {
    const totals = quoteTotals({ lineItems: quote?.lineItems, dealDiscount: quote?.dealDiscount, taxRate: quote?.taxRate, taxExempt: quote?.taxExempt });
    const showDiscounts = quote?.showDiscounts === true;
    const lines = totals.lines.map((li) => {
        const off = Math.min(Math.max(Number(li.discountPct) || 0, 0), 100);
        return {
            name: String(li.productName || li.name || '—'),
            type: typeWords(li.productType, types),
            unit: unitWords(li.unit),
            mark: untaxedMark(totals, li),
            qty: qtyWords(li.pricedQty),
            list: showDiscounts ? fmtMoney(li.listPrice) : '',
            disc: showDiscounts && off > 0 ? `${pctWords(off)}%` : '',
            price: fmtMoney(li.netPrice),
            total: fmtMoney(li.lineTotal),
        };
    });
    return { showDiscounts, totals, lines };
}

// The words of a refused rate — the quote builder and Settings → Quotes say the same.
export const TAX_RATE_REFUSAL = 'The tax rate must be a number from 0 to 100 (up to two decimal places), or blank for no tax.';

/**
 * A tax rate as a member typed it: blank is none ({ rate: null }); a number from 0 to 100 is kept to two places
 * ({ rate: 8.25 }); anything else is refused ({ error }) — never stored as no tax without a word (the server refuses
 * a rate it cannot read, a 400 naming taxRate; the screens refuse it first, in words).
 */
export function taxRateFromInput(text) {
    const s = String(text ?? '').trim();
    if (s === '') return { rate: null };
    // Two decimal places at most, as the words say: a third (8.875) is refused, never rounded without a word — the
    // quote stores two (numeric(5,2)).
    if (!/^\d+(\.\d{1,2})?$|^\.\d{1,2}$/.test(s)) return { error: TAX_RATE_REFUSAL };
    const rate = cleanTaxRate(s);
    return rate == null ? { error: TAX_RATE_REFUSAL } : { rate };
}

// A stored rate in the input's words: none is blank; "8.25" → "8.25"; "8.00" → "8".
export const taxRateInputOf = (rate) => (rate == null || rate === '' || !Number.isFinite(Number(rate)) ? '' : pctWords(rate));

// A new line's Taxable, from its product (Q2): taxable unless the product says it is not — a product saved before tax
// (none) is taxable. The flag a line then carries is the line's own, switched on the quote.
export const productTaxable = (product) => lineTaxable(product);
