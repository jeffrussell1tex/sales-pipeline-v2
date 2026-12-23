// quoteTemplates.js — an org's saved quote templates (settings.quoteTemplates): the lines one holds, who is offered it, which
// can START a quote and the lines it seeds, and what a save of the list stores (state §0.142, §0.442, guide §18b255). Pure:
// Settings → Quote templates, the Quotes tab's picker and settings.mjs ask the same functions.
//
// A template stores its products in order (`productIds`, refused for another org's and cleaned by a restore: linkIds.js) and
// beside them `lineTerms: { [productId]: { quantity, discountPct } }` — one line a product, as a quote's (quotePrices.js). It
// NEVER stores a price, a unit, a type, a name or Taxable: those are the price book's on the day the quote is started, so a
// lower price can only be the template's discount, which the approval tiers read.

import { lineTaxable, lineDiscountRefusal, lineQuantityRefusal } from './quoteTotals.js';
import { canEditCrm, canSeeAll, isAdmin } from './roles.js';
import { openingPrice } from './quotePrices.js';

const arr = (v) => (Array.isArray(v) ? v : []);
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const none = (v) => v == null || (typeof v === 'string' && v.trim() === '');
const PLAIN = /^\s*(\d+(\.\d*)?|\.\d+)\s*$/;
// A figure as a line holds it: typed plain digits as their number; anything else as it stands, for the rules to refuse.
const figure = (v) => (typeof v === 'string' && PLAIN.test(v) ? Number(v) : v);

/** A template's products in order, each once (one line a product). */
export const templateProductIds = (t) => [...new Set(arr(t?.productIds).map(str).filter(Boolean))];

/** A template's lines: [{ productId, quantity, discountPct }] — quantity 1 and discount 0 where it stores none. */
export function templateLineView(t) {
    const terms = isObject(t?.lineTerms) ? t.lineTerms : {};
    return templateProductIds(t).map((productId) => {
        const own = Object.hasOwn(terms, productId) && isObject(terms[productId]) ? terms[productId] : {};
        return { productId, quantity: none(own.quantity) ? 1 : figure(own.quantity), discountPct: none(own.discountPct) ? 0 : figure(own.discountPct) };
    });
}

/** The lines as a template stores them: { productIds, lineTerms }. */
export const templateLinesStored = (lines) => ({
    productIds: arr(lines).map((l) => l.productId),
    lineTerms: Object.fromEntries(arr(lines).map((l) => [l.productId, { quantity: none(l.quantity) ? 1 : figure(l.quantity), discountPct: none(l.discountPct) ? 0 : figure(l.discountPct) }])),
});

/**
 * The first template whose quantity or discount no quote would take, in words naming it, or null. A line the stored
 * template of that id holds is never asked again; the same figure in another template is.
 */
export function templatesRefused(sent, stored) {
    for (const t of arr(sent)) {
        if (!isObject(t)) continue;
        const held = templateLineView(arr(stored).find((s) => isObject(s) && s.id === t.id));
        const lines = templateLineView(t);
        const words = lineQuantityRefusal(lines, held) || lineDiscountRefusal(lines, held);
        if (words) return `Quote template "${str(t.name) || 'Untitled'}": ${words}`;
    }
    return null;
}

// Who a template is offered to. "My team only" was a choice nothing could hold — a template has no team — so it is offered no
// more; a stored one, like any other words not read here, is offered to Admins and Managers.
export const VISIBLE_TO = Object.freeze(['Everyone in Sales', 'Managers only', 'Admins only']);
export function templateOffered(template, role) {
    const to = str(template?.visibleTo) || VISIBLE_TO[0];
    if (to === VISIBLE_TO[0]) return canEditCrm(role);   // whoever may start a quote
    return to === VISIBLE_TO[2] ? isAdmin(role) : canSeeAll(role);
}

/** The one template marked Default, by id, or null: the first that holds the mark (an older copy could hold it too). */
export const defaultTemplateId = (templates) => arr(templates).find((t) => isObject(t) && t.isDefault === true)?.id ?? null;

const activeById = (products) => new Map(arr(products).filter((p) => p && p.id && p.active !== false).map((p) => [p.id, p]));

/**
 * The saved templates that can start a quote for `role`: an id, a name, offered to that role, and at least one product in
 * the price book now — the default first, then as stored. `missing` counts the products of it that are no longer there.
 * → [{ id, name, desc, isDefault, productIds, lineTerms, missing, products: [{ id, name, quantity, discountPct }] }]
 */
export function usableQuoteTemplates(templates, products, role) {
    const byId = activeById(products);
    const first = defaultTemplateId(templates);
    const out = [];
    for (const t of arr(templates)) {
        if (!isObject(t) || !templateOffered(t, role)) continue;
        const id = str(t.id), name = str(t.name);
        if (!id || !name) continue;
        const lines = templateLineView(t), kept = lines.filter((l) => byId.has(l.productId));
        if (!kept.length) continue;
        out.push({
            id, name, desc: str(t.desc), isDefault: t.id === first, ...templateLinesStored(kept), missing: lines.length - kept.length,
            products: kept.map((l) => ({ id: l.productId, name: str(byId.get(l.productId).name) || l.productId, quantity: l.quantity, discountPct: l.discountPct })),
        });
    }
    return [...out.filter((t) => t.isDefault), ...out.filter((t) => !t.isDefault)];
}

/**
 * The line items a template seeds into a new quote — the same shape the configurator's "add product" builds, one per product
 * of it in the price book now: its price, name, unit, type and Taxable are the book's (one the book does not price, the rep's to fill in), its
 * quantity and discount the template's.
 * No `_key`: that is the editor's own row name, and a clock in the body made a second press another quote (state §0.441).
 */
export function templateLineItems(template, products) {
    const byId = activeById(products);
    return templateLineView(template).filter((l) => byId.has(l.productId)).map((line) => {
        const prod = byId.get(line.productId);
        const normType = String(prod.productType || prod.type || '').replace('_', '-');
        return {
            productId:   prod.id,
            productName: prod.name,
            productType: normType,
            unit:        prod.unit || 'flat',
            listPrice:   openingPrice(prod),
            quantity:    line.quantity,
            discountPct: line.discountPct,
            customPrice: prod.customPrice === true,
            // The product's Taxable, as the configurator's add copies it (state §0.241, Q2): none is taxable.
            taxable:     lineTaxable(prod),
        };
    });
}

// The four templates the Settings page invented for an org that had saved none (until §0.442), and stored as the org's own
// with any save of that page — even of the default tax rate. One still as shipped, with no product, is nobody's: it is not
// drawn or counted, and leaves the stored list at the org's next save of its templates. One an Admin renamed is theirs.
const INVENTED = Object.freeze({ tpl1: 'SMB Starter — Annual', tpl2: 'Growth Package', tpl3: 'Enterprise — Multi-year', tpl4: 'Quick trial → paid' });
const invented = (t) => isObject(t) && Object.hasOwn(INVENTED, t.id) && INVENTED[t.id] === t.name && !templateProductIds(t).length;

/** The templates that are the org's own: what Settings draws and counts. */
export const ownTemplates = (stored) => arr(stored).filter((t) => isObject(t) && !invented(t));

// What no template holds any more: figures nothing counted, a maker the browser named (a made-up one), and a source nothing read.
const DROPPED = ['createdBy', 'createdByName', 'usedTimes', 'lastUsed', 'avgWinRate', 'status', 'systemTemplate', 'sourceTplId'];
const without = (t, keys) => Object.fromEntries(Object.entries(t).filter(([k]) => !keys.includes(k)));

/** Does this list hold a template the stored one does not? Its maker is then the caller, whom settings.mjs reads only for that. */
export const hasNewTemplate = (sent, stored) => arr(sent).some((t) => isObject(t) && !arr(stored).some((s) => isObject(s) && s.id === t.id));

/**
 * The list as it is stored. A template's maker is the server's (`createdById`, the member's app id; Jeff, Q88 A): a stored
 * one keeps its own, or none; a new one is the caller's, whatever the body says. Its terms are only those of its products, a
 * quantity and a discount each, and one template at most is the default.
 */
export function templatesToStore(sent, stored, callerId = null) {
    if (!Array.isArray(sent)) return sent || null;
    const first = sent.findIndex((t) => isObject(t) && t.isDefault === true);
    return sent.map((t, i) => {
        if (!isObject(t)) return t;
        const held = arr(stored).find((s) => isObject(s) && s.id === t.id);
        const maker = held ? held.createdById : callerId;
        const out = without(t, [...DROPPED, 'createdById', 'lineTerms']);
        if ('isDefault' in out) out.isDefault = i === first;
        if (isObject(t.lineTerms)) out.lineTerms = templateLinesStored(templateLineView(t)).lineTerms;
        if (maker) out.createdById = maker;
        return out;
    });
}

/** A copy of a template, as both Duplicates make one: its lines, description, blocks and audience — never its maker or its Default mark. */
export const copyOf = (t, { id, name }) => ({ ...without(JSON.parse(JSON.stringify(t)), [...DROPPED, 'createdById', 'isDefault']), id, name });

/** The words on the picker when the org has no template that can start a quote for this member. */
export const NO_TEMPLATES_NOTE = 'No quote templates to start from yet. When an Admin adds products to a template under Settings → Quoting → Quote templates, it appears here and a pick starts the quote with them. For now, start from scratch below.';
