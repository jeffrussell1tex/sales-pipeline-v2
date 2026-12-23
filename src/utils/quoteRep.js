// src/utils/quoteRep.js — the rep a quote's customer reads: ONE rule for the PDF (_quotePdf.mjs), the customer preview and the
// print copy (state §0.442; Jeff, Q89 A). Pure. The quote email names its sender, by its own rule.
//
// The rep a customer reads is the deal's (Jeff, 16 Nov: "A"): its Sales Rep as stored; who made the quote only when the
// deal names none. Until then the PDF printed the quote's maker, so a New version a Manager or an Admin made named
// them to the customer. The maker stays on the app's own screens (the Quotes list).
// Since §0.305 the deal's owner by their name now, where the deal has one this org holds (`owner`: that member's row —
// quote-pdf.mjs reads it, the Quotes tab finds it on the team list) — a renamed owner printed the name they had.
export const repOf = (quote, opportunity, owner = null) => {
    const own = owner && opportunity?.ownerId && owner.id === opportunity.ownerId && typeof owner.name === 'string' ? owner.name.trim() : '';
    const rep = typeof opportunity?.salesRep === 'string' ? opportunity.salesRep.trim() : '';
    return own || rep || quote?.createdBy || '';
};
