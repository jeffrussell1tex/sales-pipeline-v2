// mentions.js — the team notes that mention the member, each unread until they open its deal (state §0.405; Jeff, 15 Dec, Q44
// A: "Wire them"). The note's words are in the deal's window alone, so the bell lists each and opens it, and opening it reads
// it. (The dot was cleared by a Tasks screen gone since April: nothing had cleared it since.) A mention is stored as a name
// (dealNotes.js mentionsIn). Pure.
import { notesOf, mayChangeNote } from './dealNotes.js';

// The deals' notes that mention `me` (their app id, `name` the one the team knows them by), never their own, in the org on
// screen, posted after what they last read of that deal (`read`: { [dealId]: a note's time }).
export function unreadMentions(deals, { me, name, org, read = {} }) {
    if (!me || !name || !org) return [];
    return (deals || []).filter((d) => d.orgId === org).flatMap((deal) => notesOf(deal.comments)
        .filter((n) => n && (n.mentions || []).includes(name) && !mayChangeNote(n, { id: me, name })
            && (n.timestamp || '') > (read[deal.id] || ''))
        .map((note) => ({ deal, note })));
}

// The time of a deal's latest note, '' for none: what a member who has the deal open has read up to — the notes' own clock.
export const lastNoteAt = (deal) => notesOf(deal?.comments).reduce((at, n) => ((n?.timestamp || '') > at ? n.timestamp : at), '');

export const mentionEntries = (mentions) => mentions.map(({ deal, note }) => ({
    id: `mention-${note.id}`, type: 'info', opportunityId: deal.id, date: note.timestamp,
    message: `${note.author || 'A teammate'} mentioned you on ${deal.opportunityName || deal.account || 'a deal'}`,
}));
