// src/utils/documentLinks.js — what a document's links say (state §0.393; guide §18b207).
//
// A link stores its record's id and the name it had when it was linked. Each is drawn by its record as it stands: its name
// now; one merged into another as the record it was merged into, said on the chip, two links that lead to one record as one
// chip. A record the caller's lists do not hold keeps the stored name (Jeff, 15 Dec, Q35 A: "as the rest of the app shows
// it"); one the server withholds (a Technician's) reads "A deal you can't open", no name or id with it.
import { survivorOf, isMergeArchived, HIDDEN_ACCOUNT, HIDDEN_DEAL } from './pickLink.js';

export const CANT_OPEN = Object.freeze({
    account: HIDDEN_ACCOUNT, opportunity: HIDDEN_DEAL, contact: "A contact you can't open",
    task: "A task you can't open", activity: "An activity you can't open",
});
// Each record by its own fields, as the server names it on the link (documents.mjs LINKABLE).
export const LINK_NAME = Object.freeze({
    account: (r) => r.name,
    contact: (r) => `${r.firstName || ''} ${r.lastName || ''}`.trim(),
    opportunity: (r) => r.opportunityName || r.account,
    task: (r) => r.title,
    activity: (r) => r.subject || r.type,
});

// lists: { account, contact, opportunity, task, activity }, the caller's own. Returns links → chips, each
// { type, key, name, title, ids } — `ids` every link the chip stands for, all unlinked by its ×.
export function linkNamer(lists = {}) {
    const byId = new Map();
    const held = (type, id) => {
        if (!byId.has(type)) byId.set(type, new Map((lists[type] || []).map((r) => [r.id, r])));
        return byId.get(type).get(id) || null;
    };
    return (links) => {
        const chips = new Map();
        for (const l of links || []) {
            const cant = CANT_OPEN[l.type] || "A record you can't open";
            const rec = l.withheld ? null : held(l.type, l.recordId);
            const merged = !!rec && isMergeArchived(rec);
            const into = merged ? survivorOf(rec, lists[l.type]) : null;
            const now = into || rec;
            const nameOf = (r) => (r && LINK_NAME[l.type]?.(r)) || '';
            const name = nameOf(now) || l.name || cant;
            const said = merged ? `“${nameOf(rec) || l.name}” was merged into ${into ? `“${name}”` : `another ${l.type}`}` : '';
            const key = l.withheld ? l.id : `${l.type}:${now ? now.id : l.recordId}`;
            const chip = chips.get(key) || { type: l.type, key, name, title: '', ids: [] };
            chip.ids.push(l.id);
            chip.title = [chip.title, said].filter(Boolean).join('\n');
            chips.set(key, chip);
        }
        return [...chips.values()];
    };
}
