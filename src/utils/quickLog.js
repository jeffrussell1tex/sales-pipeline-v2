// quickLog.js — what Quick log's panel may send, and how it draws a deal its list no longer offers (state §0.397; guide §18b211).
// Pure.
import { linkRefusal, HIDDEN_DEAL } from './pickLink.js';
import { contactTyped } from './taskLinks.js';

// The deal a kept draft holds that the options leave out — closed since, or gone from the list (state §0.397): what its own
// option reads, or null. The box looked empty while Log filed the call on it.
export function heldDealWords(dealId, offered, deals, labelOf) {
    if (!dealId || (offered || []).some((o) => o.id === dealId)) return null;
    const row = (deals || []).find((o) => o.id === dealId);
    return row ? `${labelOf(row)} (not in your open deals)` : HIDDEN_DEAL;
}

// What Log may not send, in words, or the contact it names (state §0.397): the notes it marks as needed, and a contact typed
// and not picked — the one contact of that name, or a refusal; it was logged with none, unsaid.
export function quickLogReady(form, contacts) {
    if (!String(form?.notes || '').trim()) return { error: 'Notes are required.' };
    if (form.contactId) return { contactId: form.contactId };   // picked: typing in the box lets it go
    const c = contactTyped(form?.contactSearch || '', contacts);
    return c.refusal ? { error: linkRefusal(c, { noun: 'contact' }) } : { contactId: c.id || '' };
}
