// src/utils/pressNotice.js
// A press notice (state §0.245, docs/design/refusal-sweep 1a; Jeff's Q1): a refusal said where a press had no error
// place of its own — the Pipeline's stage drag, among others. Drawn bottom-left by ModalLayer, "⚠ <title> — <words>", kept until its ✕
// and cleared by an org switch (useModalState's pressNotices, useOrgBoundState) — never on a timer, never the one-slot
// toast a later toast replaces (§0.199's fifth re-check). `refused` is the task rail's notes refused (TaskRail) — built here
// too since §0.366, so the notice has one shape; none elsewhere.
export const pressNoticeOf = (title, words, refused = null) => ({ id: 'press_' + crypto.randomUUID(), title, words, refused: refused || null });

// Notes a task rail's prompt holds refused, as the member edits them (the review of §0.366): the notice the rail's close
// hands them to carries them as they stand now — none once emptied (nothing left to log). Left as it is when it holds none.
export const notesEdited = (left, notes) => {
    if (!left || !left.refused) return left || null;
    const now = String(notes ?? '').trim();
    return now ? { ...left, refused: { ...left.refused, notes: now } } : null;
};
