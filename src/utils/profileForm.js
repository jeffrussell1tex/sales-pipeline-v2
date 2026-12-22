// src/utils/profileForm.js
// The profile panel's form (AppHeader): the member's row as stored, with what they typed over it. `typed` holds only
// the fields typed in, so a profile read again while the panel is open never writes over them. The email is no field of it: it
// is the address they sign in with, changed in Clerk (state §0.407).
export const PROFILE_FIELDS = Object.freeze(['firstName', 'lastName', 'phone', 'mobile', 'title', 'emailSignature']);

// What the boxes show. A row with neither a First nor a Last (a first sign-in makes one, _lib.mjs ensureRosterRow; an
// Admin's Full name clears both) shows its name's words.
export const profileShown = (profile, typed) => {
    const words = String(profile?.name || '').trim().split(/\s+/);
    const bare = !profile?.firstName && !profile?.lastName;
    const under = { firstName: bare ? words[0] : '', lastName: bare ? words.slice(1).join(' ') : '' };
    return Object.fromEntries(PROFILE_FIELDS.map((k) => [k, typed[k] ?? (profile?.[k] || under[k] || '')]));
};

// What Save Profile sends: the fields typed in, no other. First and Last go together — the server spells the member's
// name from the two, so a Last alone on a row with no First would rename them to it.
export const profileSaveOf = (typed, shown) => {
    const named = 'firstName' in typed || 'lastName' in typed;
    return Object.fromEntries(PROFILE_FIELDS.filter((k) => k in typed || (named && (k === 'firstName' || k === 'lastName'))).map((k) => [k, shown[k]]));
};

// What is still only typed once a save of `sent` landed: a field typed in again meanwhile stays.
export const stillTyped = (typed, sent) => Object.fromEntries(Object.entries(typed).filter(([k, v]) => !(k in sent && sent[k] === v)));

// What a close keeps: a field that went out as typed in a save not known to have landed ("may have been saved") — so
// Save Profile can send it again. The rest typed goes, one typed back to what is stored too.
export const keptOnClose = (typed, unproven) => Object.fromEntries(Object.entries(typed).filter(([k, v]) => k in unproven && unproven[k] === v));
