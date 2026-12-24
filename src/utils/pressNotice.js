// src/utils/pressNotice.js
// A press notice (state §0.245, docs/design/refusal-sweep 1a; Jeff's Q1): a refusal said where a press had no error
// place of its own — the Pipeline's stage drag, among others. Drawn bottom-left by ModalLayer, "⚠ <title> — <words>", kept until its ✕
// and cleared by an org switch (useModalState's pressNotices, useOrgBoundState) — never on a timer, never the one-slot
// toast a later toast replaces (§0.199's fifth re-check). `refused` is the task rail's notes refused (TaskRail) — built here
// too since §0.366, so the notice has one shape; none elsewhere.
export const pressNoticeOf = (title, words, refused = null) => ({ id: 'press_' + crypto.randomUUID(), title, words, refused: refused || null });

// A deal saved into a pipeline the board is not showing (state §0.387; Jeff, 21 Dec: "Add a Show button"): said here, kept
// until its ✕, or until its pipeline is shown — never the one-slot toast's 5 seconds, gone before it was read — Show opening
// the Pipeline tab on that pipeline. One at a time, as the toast was: the newest replaces any earlier one (the review: a stack
// of them covered a phone's windows). `show` names the pipeline by id; `dealId` the deal.
export const dealLabelOf = (deal) => deal?.opportunityName || deal?.account || 'The deal';
export const elsewhereNoticeOf = (deal, pipeline) => ({
    id: 'press_' + crypto.randomUUID(), title: dealLabelOf(deal), words: `is in the ${pipeline.name} pipeline.`,
    show: { pipelineId: pipeline.id, name: pipeline.name }, dealId: deal?.id || null, refused: null,
});
// The list with a deal's notice added, any earlier one taken off; a refusal stands beside it.
export const withElsewhere = (list, notice) => [...(list || []).filter((n) => !n?.show), notice];
// The list without the deal notices `gone` names — the same list when none: a deal saved back onto the pipeline shown (its
// notice untrue), every notice of a pipeline once the board shows it (by its Show, held by the leave guard or not, a chip or
// the Filter's box). A refusal is never taken off here.
export const elsewhereGoneOf = (list, gone) => {
    const kept = (list || []).filter((n) => !(n?.show && gone(n)));
    return kept.length === (list || []).length ? list : kept;
};
// Where a notice's Show goes: the pipeline it names while the org has it — its name now — else none (said, nothing to press).
export const showTargetOf = (notice, pipelines) =>
    (notice?.show ? (Array.isArray(pipelines) ? pipelines : []).find((p) => p?.id === notice.show.pipelineId) || null : null);
// Its words, the pipeline by its name now (the review: a rename left the words and the button naming two).
export const elsewhereWordsOf = (notice, pipelines) => {
    const to = showTargetOf(notice, pipelines);
    return to ? `is in the ${to.name} pipeline.` : notice?.words;
};
// Show pressed: the Pipeline tab on that pipeline, through the guarded switch (`move`, the context's setActiveTab); the
// notice goes once the board shows it (`elsewhereGoneOf`, App). → whether the move was taken.
export function pressShow(notice, pipelines, move) {
    const to = showTargetOf(notice, pipelines);
    return !!to && !!move('pipeline', { pipeline: to.id });
}

// Notes a task rail's prompt holds refused, as the member edits them (the review of §0.366): the notice the rail's close
// hands them to carries them as they stand now — none once emptied (nothing left to log). Left as it is when it holds none.
export const notesEdited = (left, notes) => {
    if (!left || !left.refused) return left || null;
    const now = String(notes ?? '').trim();
    return now ? { ...left, refused: { ...left.refused, notes: now } } : null;
};

// A page of another version (state §0.450): offered once, kept until its ✕; its Reload is the only thing that reloads.
export const withReload = (list) => ((list || []).some((n) => n?.reload) ? list : [...(list || []), {
    ...pressNoticeOf('A new version of the app is out', 'this page can no longer save. What is typed in an open form stays until you reload, so copy what you need first.'), reload: true }]);
