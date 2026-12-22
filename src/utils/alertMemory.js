// alertMemory.js — what this browser keeps of a member's alerts across a reload (state §0.405; Jeff, 15 Dec, Q46: "A" —
// "Kept per member and org in the browser; an org switch still forgets").
import { safeStorage } from './storage.js';

const readKey = (key) => {
    try { const v = JSON.parse(safeStorage.getItem(key)); return v && typeof v === 'object' ? v : null; } catch { return null; }
};
const writeKey = (key, value) => safeStorage.setItem(key, JSON.stringify(value));

// The task popups dismissed and snoozed: one slot a person (their sign-in's id), naming the org it is for — so the org
// switched to writes over the last one's, and going back finds nothing.
export const keepPopups = (person, org, popups) => writeKey(`taskPopups:${person}`, { org, ...popups });
export function keptPopups(person, org) {
    const kept = readKey(`taskPopups:${person}`);
    return kept && org && kept.org === org ? kept : null;
}

// What the member has read of each deal's notes, by their app id (one an org): a switch forgets none of it.
export const keepMentionsRead = (me, read) => writeKey(`mentionsRead:${me}`, read);
export const keptMentionsRead = (me) => readKey(`mentionsRead:${me}`) || {};
