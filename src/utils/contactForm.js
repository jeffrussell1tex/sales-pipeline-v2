// contactForm.js — what an edit on the contact rail sends (state §0.381; guide §18b195; Jeff, 15 Dec, Q9: "A" — "Send only
// what changed"). Pure. The server lays a save over the contact as stored, so a field left out keeps what is stored there.
//
// Until §0.381 the rail sent every field but an untouched Company from the copy it opened on: a Phone change put back the
// notes, the title, and the managers and direct reports another member had set since.
import { untouchedKeys } from './leaveOut.js';
import { personaNamed } from './personas.js';

// The form as the rail opens on a contact (or a new one), and the two boxes typed apart from it — one seed for the open and
// for Discard. The persona box opens on the persona's name, whichever way it is stored (personas.js, §0.443).
export function contactSeedOf(src, empty = {}, personas = []) {
    const s = src || {};
    return { form: { ...empty, ...s }, companySearch: s.company || '', personaSearch: personaNamed(s.buyerPersona, personas) };
}

// The data a Save hands the hook but the Company and the owner, which their own rules decide: the form and the persona box —
// one still reading what the rail opened with is the value as stored, an id as an id.
export const contactSaveOf = (form, box = {}, seed = box) => {
    const { personaSearch = '' } = box;
    return { ...(form || {}), buyerPersona: seed?.form && personaSearch === seed.personaSearch ? seed.form.buyerPersona || '' : personaSearch };
};

// Decided elsewhere, never judged here: the id (a PUT names it), the Company and its account (contactCompany: a field nobody
// touched sends none), and the owner keys (ownerSaveOf).
const NOT_HERE = new Set(['id', 'company', 'accountId', 'ownerId', 'assignedRep', 'fromOwnerId']);

// The fields of a save that hold what the rail opened with — what an edit leaves out.
export const untouchedContactFields = (opened, saving) => untouchedKeys(opened, saving, NOT_HERE);

// An edit whose contact is no longer in the member's list (deleted, or given to another member): never sent — the rail sent
// it as a new contact with an id of its own, a second copy of the person. A merged-away contact stays in the list; its rail
// is the batch plan's step 45, next.
export const CONTACT_GONE_SAVE_WORDS = 'Not saved — this contact is no longer in your list (it may have been deleted, or given to another member). Copy anything you typed before you close.';
// A rail on a contact the list does not hold.
export const CONTACT_GONE_WORDS = "This contact isn't in your list — it may have been deleted, or it belongs to another member.";
export const HIDDEN_CONTACT = "A contact you can't open";
