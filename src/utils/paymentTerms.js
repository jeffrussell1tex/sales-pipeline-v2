// src/utils/paymentTerms.js — the payment terms a quote and an invoice are given (state §0.442, guide §18b255). ONE list: the
// quote editor, Settings → Quote templates' default, quotes.mjs, invoices.mjs and settings.mjs read it. Pure.
//
// The org's default was saved and read by nothing: a new quote said 'Net 30 · Annual' and an invoice with no quote 'Net 30',
// whatever an Admin had picked. The page stored its choice as 'Net-30' until §0.442, so a value is read by termsOf, never as it is.

export const PAYMENT_TERMS = Object.freeze([
    'Due on Receipt', 'Net 15', 'Net 30', 'Net 45', 'Net 60',
    'Net 15 · Annual', 'Net 30 · Annual', 'Net 30 · Monthly', 'Net 60 · Annual',
]);

// What an org that saved no default is given, as before §0.442.
export const QUOTE_TERMS_FALLBACK = 'Net 30 · Annual';
export const INVOICE_TERMS_FALLBACK = 'Net 30';

const keyOf = (v) => (typeof v === 'string' ? v.trim().replace(/^net[\s-]+/i, 'net ').replace(/\s+/g, ' ').toLowerCase() : '');

/** The listed terms a value names, whatever its case, 'Net-30' as 'Net 30'; null for anything else. */
export const termsOf = (v) => PAYMENT_TERMS.find((t) => t.toLowerCase() === keyOf(v)) || null;

/** The org's default terms (settings.extra.quoteDefaults, or the settings GET's), or null where it saved none it can read. */
export const defaultTermsOf = (quoteDefaults) => (quoteDefaults && typeof quoteDefaults === 'object' ? termsOf(quoteDefaults.paymentTerms) : null);

const blank = (v) => v == null || (typeof v === 'string' && v.trim() === '');
/**
 * Default terms a settings save names anew that are not on the list, in words, or null. `sent` and `held` are the quoteDefaults
 * blobs, as sent and as stored: none is taken, and the value the stored one holds is never asked again.
 */
export function defaultTermsRefused(sent, held) {
    const v = sent && typeof sent === 'object' ? sent.paymentTerms : undefined;
    if (blank(v) || termsOf(v)) return null;
    const stored = held && typeof held === 'object' ? held.paymentTerms : undefined;
    if (v === stored || (typeof v === 'object' && JSON.stringify(v) === JSON.stringify(stored))) return null;
    return `Default payment terms: ${typeof v === 'string' ? `"${v.trim().slice(0, 60)}" is` : 'that is'} not on the list — choose one of ${PAYMENT_TERMS.join(', ')}, or none.`;
}
