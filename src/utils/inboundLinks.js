// src/utils/inboundLinks.js — whom, and which deal, an email logged by the dropbox is about (state §0.430; guide §18b243). Pure:
// email-inbound.mjs hands in the org's own rows. The first contact of the address in whatever order the database gave them was
// taken, a merged-away one too, and no deal ever was: the email showed on no deal and counted for no deal's engagement.
import { isMergeArchived, survivorOf } from './pickLink.js';
import { isOpenDeal } from './stageOrder.js';

const key = (v) => String(v ?? '').trim().toLowerCase();
const madeAt = (c) => { const t = new Date(c.createdAt ?? 0).getTime(); return Number.isFinite(t) ? t : 0; };

/**
 * The live contact an email's people name: the first address of `addresses` that names one. Two live contacts of one address:
 * the one whose main email it is, then the member's own (`ownerId`), then the one made first. Only where no live contact holds
 * it, one merged away is the contact it was merged into (as contactOfEmail, pickLink.js); one whose survivor is gone names no one.
 */
export function inboundContactOf(addresses, contacts, ownerId = null) {
    const list = (Array.isArray(contacts) ? contacts : []).filter(Boolean);
    for (const address of addresses) {
        if (!address) continue;
        const main = (c) => key(c.email) === address, mine = (c) => !!ownerId && c.ownerId === ownerId;
        const holders = list.filter((c) => main(c) || key(c.personalEmail) === address), live = holders.filter((c) => !isMergeArchived(c));
        const [first] = (live.length ? live : holders.map((c) => survivorOf(c, list)).filter(Boolean))
            .sort((a, b) => (main(b) - main(a)) || (mine(b) - mine(a)) || (madeAt(a) - madeAt(b)) || (a.id < b.id ? -1 : 1));
        if (first) return first;
    }
    return null;
}

/** The deal it is about: the one open deal the contact is on. None or several name none — never a guess. */
export function inboundDealOf(contactId, deals) {
    const open = (Array.isArray(deals) ? deals : []).filter((d) => isOpenDeal(d) && Array.isArray(d.contactIds) && d.contactIds.includes(contactId));
    return open.length === 1 ? open[0].id : null;
}
