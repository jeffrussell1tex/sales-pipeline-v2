import React from 'react';
import { useApp } from '../AppContext';
import { dbWrite, requestOrg, stillOrg } from '../utils/storage';
import { pressNoticeOf } from '../utils/pressNotice.js';
import { maybeSaid } from '../utils/refusalWords.js';
import { T } from '../tokens.js';
import { todayLocal, daysSince, calendarDays, latestFirst } from '../utils/dateLocal';
import { stagesDrawn } from '../utils/stages.js';
import { dropStageAtPoint } from '../utils/boardDrop.js';
import { columnsOf, dropStagesOf, standsOpen } from '../utils/pipelineViews.js';
import { carryDrag } from '../utils/dragData.js';
import { attachTouchDrag } from '../utils/touchDrag.js';
import { probabilityAfterMove } from '../utils/dealProbability.js';

// ── Tokens — exact match to TOKENS in mockup ─────────────────

const sc = (stage) => T.stages[stage] || T.inkMuted;

// Relative day helper matching mockup's relativeDay()
const relDay = (dateStr) => {
    if (!dateStr) return '—';
    // Signed calendar days (state §0.240), the count the card's daysSince keeps beside it.
    const diff = calendarDays(todayLocal(), dateStr);
    if (diff === null) return '—';
    if (diff === 0) return 'today';
    if (diff < 0) return `${Math.abs(diff)}d ago`;
    if (diff === 1) return 'tmrw';
    if (diff <= 14) return `${diff}d`;
    if (diff <= 60) return `${Math.round(diff / 7)}w`;
    return new Date(dateStr + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const fmtARR = (v) => {
    const n = parseFloat(v) || 0;
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + n.toLocaleString();
};

const CheckIcon = ({ size = 11 }) => (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={T.surface} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 12l5 5L20 6"/>
    </svg>
);

// ── KanbanCard — pixel-exact from PV1KanbanCard in mockup ────
function KanbanCard({ opp, isSelected, onSelect, onOpen, isDragging, activities, selectMode }) {
    const [hover, setHover] = React.useState(false);
    const { dealScoreOf } = useApp();

    // The deal's win chance, the server's (AI scoring batch 2A); none while Deal scoring is off or before it is scored.
    const win = dealScoreOf(opp);

    const daysInStage = opp.stageChangedDate
        ? daysSince(opp.stageChangedDate)   // calendar days (state §0.240): from the day's noon it ran one low
        : null;
    // A closed deal is neither stale nor overdue: the Stalled rule's own test (pipelineViews.js), on a won card the board draws (§0.385).
    const open = standsOpen(opp);
    const stale = open && daysInStage !== null && daysInStage > 14;

    const closedays = opp.forecastedCloseDate
        ? calendarDays(todayLocal(), opp.forecastedCloseDate)   // signed calendar days: overdue from the next morning (§0.240)
        : null;
    const overdue = open && closedays !== null && closedays < 0;

    // Each side by itself, not the `border` shorthand: React re-sets only what changed,
    // and a changed shorthand overwrote the stage's top edge when a card was ticked
    // (state §0.179).
    const edge = `1px solid ${isSelected ? T.ink : T.border}`;

    // Last activity date
    const oppActivities = (activities || []).filter(a => a.opportunityId === opp.id);
    const lastAct = oppActivities.length > 0
        ? oppActivities.reduce((latest, a) => (!latest || latestFirst(a.date, latest.date) < 0) ? a : latest, null)
        : null;

    return (
        <div
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            onClick={() => selectMode ? onSelect(opp.id) : onOpen(opp)}
            style={{
                background: T.surface,
                borderTop: `2px solid ${sc(opp.stage)}`,
                borderRight: edge, borderBottom: edge, borderLeft: edge,
                borderRadius: T.rMd,
                padding: '10px 11px',
                marginBottom: 8,
                cursor: 'pointer',
                position: 'relative',
                opacity: isDragging ? 0.45 : 1,
                transition: 'border-color 120ms, box-shadow 120ms, transform 120ms',
                boxShadow: hover ? '0 4px 14px -6px rgba(42,38,34,0.2)' : 'none',
                transform: hover ? 'translateY(-1px)' : 'none',
                userSelect: 'none',
                fontFamily: T.sans,
            }}>

            {/* Checkbox — in Select mode only (state §0.179; Jeff: "Only in Select mode"). It
                showed on hover for everyone and ticked a card outside Select mode, where
                nothing acts on a selection. */}
            {selectMode && (
                <div
                    onClick={e => { e.stopPropagation(); onSelect(opp.id); }}
                    style={{
                        position: 'absolute', top: 8, right: 8,
                        width: 16, height: 16, borderRadius: 3,
                        border: `1px solid ${isSelected ? T.ink : T.borderStrong}`,
                        background: isSelected ? T.ink : T.surface,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}>
                    {isSelected && <CheckIcon/>}
                </div>
            )}

            {/* Deal name — from mockup: fontSize 13, fontWeight 600, 2-line clamp */}
            <div style={{
                fontSize: 13, fontWeight: 600, color: T.ink, lineHeight: 1.3,
                paddingRight: selectMode ? 22 : 0,
                marginBottom: 2,
                textOverflow: 'ellipsis', overflow: 'hidden',
                display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
            }}>
                {opp.opportunityName || opp.account}
            </div>

            {/* Account */}
            <div style={{
                fontSize: 11, color: T.inkMuted, marginBottom: 8,
                textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap',
            }}>
                {opp.account}{opp.site ? ` · ${opp.site}` : ''}
            </div>

            {/* ARR + close date row */}
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 6 }}>
                <div style={{
                    fontSize: 14, fontWeight: 700, color: T.ink,
                    fontVariantNumeric: 'tabular-nums',
                }}>
                    {fmtARR(opp.arr)}
                </div>
                <div style={{
                    fontSize: 10,
                    color: overdue ? T.danger : T.inkMuted,
                    fontWeight: overdue ? 600 : 400,
                }}>
                    {relDay(opp.forecastedCloseDate)}
                </div>
            </div>

            {/* Bottom meta row — matches mockup: health · AI · spacer · days · lastAct */}
            <div style={{
                display: 'flex', alignItems: 'center', gap: 6,
                fontSize: 10, color: T.inkMuted,
                borderTop: `1px solid ${T.border}`, paddingTop: 6,
            }}>
                {win && <div style={{ width: 6, height: 6, borderRadius: '50%', background: T[win.tone], flexShrink: 0 }}
                    title={win.words}/>}

                <span style={{ flex: 1 }}/>

                {daysInStage !== null && (
                    <span style={{ color: stale ? T.danger : T.inkMuted, fontWeight: stale ? 600 : 400 }}>
                        {daysInStage}d
                    </span>
                )}

                {lastAct && (
                    <span style={{ color: T.inkMuted }}>
                        · {relDay(lastAct.date)}
                    </span>
                )}
            </div>
        </div>
    );
}

// A drag of a deal whose last drag is still unanswered begins from that drag's own copy: a refusal of both put back
// drag 2's start — drag 1's copy, a stage the server never stored (state §0.245, the review). Each copy names the copy
// its chain began from, and a refusal puts back that.
const dragBase = new WeakMap();   // an optimistic drag copy -> the copy its chain of drags began from

// Whether a node sits in a layer drawn over the page — a popup, a window, a backdrop: an ancestor fixed in place. A drag
// released there moves no deal behind it (state §0.312, the review).
const inFixedLayer = (node) => {
    for (let n = node; n && n !== document.body; n = n.parentElement) if (getComputedStyle(n).position === 'fixed') return true;
    return false;
};

// ── Main KanbanView ──────────────────────────────────────────
export default function KanbanView({
    pipelineFilteredOpps,
    lostColumn = false,   // the Stage filter asks for Closed Lost (state §0.374, Q13)
    kanbanDragging,
    kanbanDragOver,
    setKanbanDragging,
    setKanbanDragOver,
    handleEdit,
    selectedOpps = [],
    setSelectedOpps,
    selectMode = false,
    canEdit = false,   // canEditCrm(userRole), PipelineTab's: only a member who may change deals is offered the drag (§0.245, Q2)
}) {
    const { stages, settings, opportunities, setOpportunities, currentUser, activities, promptSpiffClaim, setPressNotices, retryLoads, askWonReason } = useApp();
    // The deals as they stand now: a drop on Closed Won is sent once its reason is answered, from the deal as it is then (state §0.386).
    const oppsNow = React.useRef(opportunities);
    oppsNow.current = opportunities;

    // `wonReason`: the Closed Won dialog's answer, undefined until it is asked; `drag`: the drag the drop ends — the one under way,
    // or the one a dialog's answer takes again.
    const handleKanbanDrop = (toStage, wonReason, drag = kanbanDragging) => {
        if (!drag || drag.fromStage === toStage) {
            setKanbanDragging(null); setKanbanDragOver(null); return;
        }
        // A drop on Closed Won asks why first (state §0.386; Jeff, 21 Dec: "Yes, ask for a reason", "Cancel puts it back"): the
        // card stays in its column while the dialog is open; Cancel moves nothing; Skip moves it with no reason; a reason picked
        // goes in the same request as the move, the SPIFF claim offered after it lands. The drop is taken again with the answer,
        // from the deal as it stands then — a deal gone, or won, since moves no more.
        if (toStage === 'Closed Won' && wonReason === undefined && askWonReason) {
            const deal = opportunities.find(o => o.id === drag.oppId);
            setKanbanDragging(null); setKanbanDragOver(null);
            if (!deal) return;
            const askedIn = requestOrg();   // an answer after an org switch moves nothing (state §0.175)
            askWonReason(deal.opportunityName || deal.account || '').then((reason) => {
                if (!stillOrg(askedIn)) return;
                if (reason === null) return;
                const now = oppsNow.current.find(o => o.id === drag.oppId);
                if (!now) return;   // gone since; one won since comes back as a drop on its own column, which moves nothing
                handleKanbanDrop(toStage, reason, { oppId: drag.oppId, fromStage: now.stage });
            });
            return;
        }
        const today = todayLocal();   // the member's day (state §0.245, docs/design/refusal-sweep 1d)
        const updatedOpp = (wonReason === undefined ? opportunities : oppsNow.current).find(o => o.id === drag.oppId);
        if (!updatedOpp) { setKanbanDragging(null); setKanbanDragOver(null); return; }   // a deal gone since: the drag ends
        const newOpp = {
            ...updatedOpp,
            stage: toStage,
            probability: probabilityAfterMove(updatedOpp, toStage, settings?.funnelStages),   // as the server's move has it (state §0.300)
            stageChangedDate: today,
            // Won today, as the server's move dates it, and won no more once moved out: the board's Closed Won column holds this
            // quarter's wins (state §0.385), so the card stays where it was dropped — a won date the deal held is never read as this one.
            wonDate: toStage === 'Closed Won' ? today : updatedOpp.stage === 'Closed Won' ? null : updatedOpp.wonDate,
            stageHistory: [
                ...(updatedOpp.stageHistory || []),
                { stage: toStage, date: today, prevStage: updatedOpp.stage, author: currentUser || '', timestamp: new Date().toISOString() },
            ],
        };
        dragBase.set(newOpp, dragBase.get(updatedOpp) ?? updatedOpp);
        setOpportunities(prev => prev.map(o => o.id === drag.oppId ? newOpp : o));
        // The drag sends what it changes — the stage, its date and its history — and nothing
        // else: the server merges a PUT over the stored row, so the rest stays as stored. It sent
        // the whole row this list holds, and a list loaded before another session's save wrote
        // that save back: a deal D22 moved up from a site went back onto the site's name with no
        // id (state §0.198; the critics, 12 Oct).
        // Not its history (state §0.236): the server appends the move to the history as stored — a list this board
        // built from its own copy dropped a move made elsewhere since. The board shows the move at once and takes the
        // deal as stored from the answer — once the org is still the one it asked in (state §0.175).
        // A refused or unsent move is said and put back (state §0.245, docs/design/refusal-sweep 1a; Jeff's Q1): the card
        // went back to nothing, and the deal window opened on the list's copy sent the refused stage with the next save.
        // Put back by identity — this drag's own copy only: a list read again since, or a later drag of the deal, keeps
        // what it holds. What it puts back is the copy this drag's chain began from (dragBase): a second drag made while
        // the first is unanswered began from the first's copy, never stored. Said in a press notice, kept until its ✕ or an
        // org switch — the toast is one slot a later toast replaces. dbWrite never throws, so the catch sees only a throw
        // in what follows a landed move.
        const askedOrg = requestOrg();
        dbWrite('/.netlify/functions/opportunities', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: newOpp.id, stage: newOpp.stage, stageChangedDate: newOpp.stageChangedDate, wonReason: wonReason || undefined }),   // a reason only when answered with one (§0.386)
        }).then(r => {
            if (!stillOrg(askedOrg)) return;
            // An answer that proves nothing keeps the card where it was dropped (state §0.261, the unknown-save rule — Jeff's Q2: an answer that proves nothing keeps the change, said as maybe).
            if (!r.ok && r.unknown) {
                setPressNotices(list => [...list, pressNoticeOf(updatedOpp.opportunityName || updatedOpp.account || 'A deal', maybeSaid('It', `moved to ${toStage}`, r.error))]);
                return;
            }
            if (!r.ok) {
                const base = dragBase.get(newOpp);   // the copy this chain of drags began from
                setOpportunities(prev => prev.map(o => (o === newOpp ? base : o)));   // this drag's copy only
                setPressNotices(list => [...list, pressNoticeOf(updatedOpp.opportunityName || updatedOpp.account || 'A deal', `Not moved to ${toStage}: ${r.error}`)]);
                if (r.field === 'stage') retryLoads?.(['settings', 'opportunities']);   // the stages changed since this tab read them (state §0.375)
                return;
            }
            const stored = r.data?.opportunity;
            if (stored) setOpportunities(prev => prev.map(o => (o.id === stored.id ? stored : o)));
            if (toStage === 'Closed Won') promptSpiffClaim?.(stored || newOpp);
        }).catch(console.error);   // a throw in what follows a landed move; dbWrite itself never throws
        setKanbanDragging(null);
        setKanbanDragOver(null);
    };

    const toggleSelect = (id) => {
        if (!setSelectedOpps) return;
        setSelectedOpps(prev =>
            prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
        );
    };

    // A column for each of the org's stages but Closed Lost, and for any other stage a deal here is in: a deal in a stage
    // off the list written into the app had no column (state §0.299). Closed Lost has one while the Stage filter asks for it
    // (state §0.374), and takes no card: a deal is lost with its reason, in its window.
    const visibleStages = columnsOf(stagesDrawn(stages, pipelineFilteredOpps), lostColumn);

    // A drop anywhere on the screen at or under the board's top lands in the column under the pointer by x (state §0.312;
    // Jeff, 30 Nov: "A user needs to be able to drag a deal anywhere on the screen and drop it in a new column and have it
    // commit"). Only a column's own box took a drop: the empty board under a short column, the gaps, the page's margins
    // and the window under the board drew the no-drop circle and sent nothing. While a deal of this board is dragged the
    // document hears the drag and reads the column (dropStageAtPoint, over the board's box and its children's — its
    // columns, in the order drawn — each clipped to the board, so a column scrolled out of view takes none); above the
    // board's top is no column, a release there a cancel; a column for a stage off the org's list takes none (§0.299); the
    // highlight follows the pointer. Never a file dragged in from outside, nor a release over a layer drawn over the page
    // (inFixedLayer): no deal moves behind a popup. The drag's end is heard on the document too (the review, §0.312).
    const boardRef = React.useRef(null);
    const dragRef = React.useRef(null);
    dragRef.current = { drawn: visibleStages, listed: dropStagesOf(stages), over: setKanbanDragOver, drop: handleKanbanDrop, end: setKanbanDragging };
    const stageUnder = React.useCallback((x, y) => {
        const el = boardRef.current;
        const layer = el && document.elementFromPoint(x, y);
        if (!el || (layer && !el.contains(layer) && inFixedLayer(layer))) return null;
        const { drawn, listed } = dragRef.current;
        return dropStageAtPoint({ x, y }, el.getBoundingClientRect(), [...el.children].map((c) => c.getBoundingClientRect()), drawn, listed);
    }, []);
    const endDrag = React.useCallback(() => { dragRef.current.over(null); dragRef.current.end(null); }, []);
    React.useEffect(() => {
        if (!kanbanDragging) return undefined;
        const stageAt = (e) => ([...(e.dataTransfer?.types || [])].includes('Files') ? null : stageUnder(e.clientX, e.clientY));
        const onOver = (e) => { const stage = stageAt(e); dragRef.current.over(stage); if (stage) e.preventDefault(); };
        const onDrop = (e) => { const stage = stageAt(e); if (!stage) return; e.preventDefault(); dragRef.current.drop(stage); };
        document.addEventListener('dragover', onOver);
        document.addEventListener('drop', onDrop);
        document.addEventListener('dragend', endDrag);
        return () => {
            document.removeEventListener('dragover', onOver);
            document.removeEventListener('drop', onDrop);
            document.removeEventListener('dragend', endDrag);
        };
    }, [kanbanDragging]);

    // A finger drags a card by a long press (state §0.374; Jeff, 15 Dec, Q14), read by the mouse's own rule: the column under
    // it by x. A drag began at the first touch, so a swipe on a card could not scroll the board, and it landed the card in the
    // column the finger began in.
    React.useEffect(() => {
        if (!canEdit || !boardRef.current) return undefined;
        return attachTouchDrag(boardRef.current, {
            cardAt: (node) => { const at = node.closest?.('[data-deal]'); return at ? { oppId: at.dataset.deal, fromStage: at.dataset.stage } : null; },
            start: (card) => dragRef.current.end(card),
            over: ({ x, y }) => dragRef.current.over(stageUnder(x, y)),
            drop: ({ x, y }) => { const stage = stageUnder(x, y); if (stage) dragRef.current.drop(stage); else endDrag(); },
            cancel: endDrag,
        });
    }, [canEdit]);

    return (
        // Matches PV1Kanban layout exactly: flex row, gap 10, padding 0 24px 24px, overflowX auto
        <div ref={boardRef} style={{
            display: 'flex',
            gap: 10,
            padding: '0 24px 24px',
            overflowX: 'auto',
            flex: 1,
            alignItems: 'flex-start',
            fontFamily: T.sans,
        }}>
            {visibleStages.map(stage => {
                const colOpps  = pipelineFilteredOpps.filter(o => o.stage === stage);
                const colTotal = colOpps.reduce((s, o) => s + (parseFloat(o.arr) || 0), 0);
                const isDragOver = kanbanDragOver === stage;

                return (
                    <div
                        key={stage}
                        // A drop is the document's, or the touch's, while a deal is dragged (above, §0.312, §0.374): a column's own as well would send a second PUT for one drop.
                        style={{ width: 200, flexShrink: 0 }}>

                        {/* Lane header — from PV1Kanban in mockup */}
                        <div style={{
                            background: isDragOver ? T.bg : T.surface2,
                            borderRadius: T.rSm,
                            padding: '8px 10px',
                            marginBottom: 8,
                            borderTop: `2px solid ${sc(stage)}`,
                            transition: 'background 120ms',
                            // Note: NO outer border on lane header — matches mockup
                        }}>
                            <div style={{
                                display: 'flex', alignItems: 'baseline',
                                justifyContent: 'space-between', marginBottom: 2,
                            }}>
                                <div style={{ fontSize: 12, fontWeight: 600, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, paddingRight: 6 }}>
                                    {stage}
                                </div>
                                <div style={{ fontSize: 10, color: T.inkMuted, fontWeight: 500, flexShrink: 0 }}>
                                    {colOpps.length}
                                </div>
                            </div>
                            <div style={{ fontSize: 11, color: T.inkMuted, fontVariantNumeric: 'tabular-nums' }}>
                                {fmtARR(colTotal)}
                            </div>
                        </div>

                        {/* Cards — each draggable, marginBottom: 8 between them */}
                        <div style={{ minHeight: 80 }}>
                            {colOpps.map(opp => (
                                <div
                                    key={opp.id}
                                    data-deal={opp.id}
                                    data-stage={stage}
                                    draggable={canEdit}
                                    // The end is heard on the card's own node (state §0.374): a card put back mid-drag is drawn anew, and the old
                                    // node's end reaches neither React nor the document — the drag state stayed, and a later drag moved that deal.
                                    onDragStart={(e) => {
                                        if (!canEdit) return;
                                        carryDrag(e, 'deal', opp.id);
                                        e.currentTarget.addEventListener('dragend', endDrag, { once: true });
                                        setKanbanDragging({ oppId: opp.id, fromStage: stage });
                                    }}
                                    style={{ WebkitTouchCallout: 'none' }}>
                                    <KanbanCard
                                        opp={opp}
                                        isSelected={selectedOpps.includes(opp.id)}
                                        onSelect={toggleSelect}
                                        onOpen={handleEdit}
                                        isDragging={kanbanDragging?.oppId === opp.id}
                                        activities={activities}
                                        selectMode={selectMode}
                                    />
                                </div>
                            ))}

                            {colOpps.length === 0 && (
                                <div style={{
                                    fontSize: 11,
                                    color: isDragOver ? T.inkMid : T.border,
                                    textAlign: 'center',
                                    padding: '20px 0',
                                    fontStyle: 'italic',
                                    transition: 'color 120ms',
                                }}>
                                    {isDragOver ? 'Drop here' : '—'}
                                </div>
                            )}
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
