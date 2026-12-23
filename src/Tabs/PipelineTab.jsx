import React, { useState, useEffect, useRef } from 'react';
import { useLocalLayer } from '../hooks/useLocalLayer';
import { useApp } from '../AppContext';
import { useTabScope } from '../hooks/useTabScope.js';
import { canEditCrm } from '../utils/roles.js';
import { dbFetch, requestOrg, stillOrg } from '../utils/storage';
// "Score all deals": who may ask Claude, and what a deal keeps of an answer (state §0.238).
import { isoLocal, todayLocal, daysSince, calendarDays, earliestFirst } from '../utils/dateLocal';
import { defaultPipelineOf, pipelineChipsOf } from '../utils/pipelines.js';
import { stagesDrawn, laneReader } from '../utils/stages.js';
import { fiscalStartOf, currentQuarter } from '../utils/quarters';
// What the tab shows of the deals its filters leave (state §0.374): the smart views, the header, each view's rows, a stage that is gone.
import { standsOpen, inAllOpen, weightedOf, totalOf, inPreset, shownParts, openKept, partWords, partTotalWords, lostColumnIn, drawnIn, rowsOnScreen, stageFilterNote, heldStageOfView, heldStageWords, NO_MEMBER_COMMIT } from '../utils/pipelineViews.js';
import { tickedIds, hiddenTicksWords } from '../utils/tickedRows.js';
import { openStagesOf, bestCaseFallbackStages } from '../utils/stageOrder.js';
import KanbanView from '../components/KanbanView';
import FunnelView from '../components/FunnelView';
import ListView from '../components/ListView';
import { T } from '../tokens.js';
import { slicedTo, viewingNameOf, sliceSeedOf } from '../utils/viewingSlice.js';
import HeldSelect from '../components/ui/HeldSelect.jsx';
import ViewingBanner from '../components/ui/ViewingBanner.jsx';
// The Rep and Territory filters and Mine by owner id (state §0.355, B5): the rule, the Rep box's side of it, a territory's members.
import { isMineOrOpen, inMembers, memberIdOf, rosterById, ownerShownOf, ownerWords, ownerExportName } from '../utils/recordOwner.js';
import { ME, ALL, repChoices, repEntriesOf, savedRepOf, viewFiltersOf, repIdsOf, repDraftOf, heldRepWords, heldRepOfView, territoriesKnownOf, territoryIdsOf, heldTerritoryWords, repFilterNote } from '../utils/repFilter.js';

// ── Design tokens ─────────────────────────────────────────────
const stageColor = (s) => T.stages[s] || T.inkMuted;

// ── Filter Panel Modal ────────────────────────────────────────
function FilterPanel({
    open, onClose, onApply,
    allPipelines, activePipeline, setActivePipelineId,
    pipelineQuarterFilter, setPipelineQuarterFilter,
    pipelineStageFilter,   setPipelineStageFilter,
    pipelineRepFilter,     setPipelineRepFilter,
    pipelineTerritoryFilter, setPipelineTerritoryFilter,
    repOptions, users, allTerritories, knownTerritories, stages,
    getQuarter, getQuarterLabel, myIdHere,
}) {
    const [draftPipeline,   setDraftPipeline]   = useState(activePipeline?.id || null);
    const [draftTimeWindow, setDraftTimeWindow] = useState(pipelineQuarterFilter[0] || 'allTime');
    const [draftStage,      setDraftStage]      = useState(pipelineStageFilter[0]   || '__allOpen__');
    // The Rep box opens on the filter as it stands — none reads All reps, for every role (state §0.355; Jeff, 14 Dec:
    // "Open as it is, Reset to All"): it opened on Me for a rep with no filter set, so an untouched Apply narrowed the board.
    const [draftRep,        setDraftRep]        = useState(() => repDraftOf(pipelineRepFilter, myIdHere));
    const [draftTerritory,  setDraftTerritory]  = useState(pipelineTerritoryFilter[0] || '__all__');

    useEffect(() => {
        if (open) {
            setDraftPipeline(activePipeline?.id || null);
            setDraftTimeWindow(pipelineQuarterFilter[0] || 'allTime');
            setDraftStage(pipelineStageFilter[0] || '__allOpen__');
            setDraftRep(repDraftOf(pipelineRepFilter, myIdHere));
            setDraftTerritory(pipelineTerritoryFilter[0] || '__all__');
        }
    }, [open]);

    // Escape closes it as its backdrop does (state §0.230) — a filter draft, nothing sent.
    useLocalLayer(open, { onClose });

    if (!open) return null;

    // What the boxes hold that their options leave out — drawn as itself, disabled (§0.320).
    const heldRep  = heldRepWords(draftRep, repOptions, users);
    const heldTerr = heldTerritoryWords(draftTerritory, allTerritories, knownTerritories);
    const heldStage = draftStage !== '__allOpen__' && !stages.includes(draftStage);   // a saved view's, gone since (state §0.374)

    const today    = new Date();
    const currentQ = getQuarter(isoLocal(today));
    const currentQL = getQuarterLabel(currentQ, isoLocal(today));
    const qNum     = parseInt(currentQ.replace('Q', ''));
    const nextQNum = qNum < 4 ? qNum + 1 : 1;
    const nextQDate = new Date(today); nextQDate.setMonth(today.getMonth() + 3);
    const nextQL   = getQuarterLabel('Q' + nextQNum, isoLocal(nextQDate));

    const timeWindows = [
        { key: 'thisQuarter', label: 'This quarter' },
        { key: 'nextQuarter', label: 'Next quarter' },
        { key: 'thisAndNext', label: 'This + next' },
        { key: 'annual',      label: 'This year' },
        { key: 'allTime',     label: 'All time' },
    ];

    const handleApply = () => {
        if (draftPipeline && setActivePipelineId) setActivePipelineId(draftPipeline);
        // Only "All time" is the empty filter. "This quarter" used to map to []
        // as well (c25a043), so it never filtered and "All time" read back as
        // "This quarter" on reopen (Jeff, 11 Sep).
        setPipelineQuarterFilter(draftTimeWindow === 'allTime' ? [] : [draftTimeWindow]);
        setPipelineStageFilter(draftStage === '__allOpen__' ? [] : [draftStage]);
        // By id (state §0.355): Me stays Me — whoever looks, by their id here; a pick is the member's id; a held entry an
        // untouched Apply keeps.
        if (draftRep === ALL) setPipelineRepFilter([]);
        else setPipelineRepFilter([draftRep]);
        setPipelineTerritoryFilter(draftTerritory === '__all__' ? [] : [draftTerritory]);
        onApply();
        onClose();
    };

    const handleReset = () => {
        setDraftPipeline(defaultPipelineOf(allPipelines).id);
        setDraftTimeWindow('allTime');
        setDraftStage('__allOpen__');
        setDraftRep(ALL);
        setDraftTerritory('__all__');
    };

    const selStyle = {
        width: '100%', padding: '8px 10px',
        border: `1px solid ${T.border}`, borderRadius: T.rSm,
        background: T.surface, color: T.ink,
        fontSize: 13, fontFamily: T.sans, appearance: 'none',
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238a8378' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E")`,
        backgroundRepeat: 'no-repeat', backgroundPosition: 'right 10px center',
        paddingRight: 30, cursor: 'pointer', outline: 'none',
    };
    const fieldLabel = { fontSize: 11, fontWeight: 600, color: T.inkMid, marginBottom: 5, display: 'block', fontFamily: T.sans };

    return (
        <>
            <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 200 }} />
            <div style={{
                position: 'fixed', top: 60, right: 16, zIndex: 201,
                background: T.surface, border: `1px solid ${T.border}`,
                borderRadius: T.rMd, boxShadow: '0 8px 32px rgba(42,38,34,0.18)',
                width: 300, padding: '20px 20px 16px', fontFamily: T.sans, maxHeight: 'calc(100vh - 68px)', overflowY: 'auto',
            }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: T.inkMuted, marginBottom: 16 }}>
                    Filters
                </div>
                {allPipelines?.length > 1 && (
                    <div style={{ marginBottom: 14 }}>
                        <label style={fieldLabel}>Pipeline</label>
                        <select value={draftPipeline || ''} onChange={e => setDraftPipeline(e.target.value)} style={selStyle}>
                            {allPipelines.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                    </div>
                )}
                <div style={{ marginBottom: 14 }}>
                    <label style={fieldLabel}>Time window</label>
                    <HeldSelect value={draftTimeWindow} held="not a time window" onChange={e => setDraftTimeWindow(e.target.value)} style={selStyle}>
                        {timeWindows.map(tw => <option key={tw.key} value={tw.key}>{tw.label}</option>)}
                    </HeldSelect>
                </div>
                <div style={{ marginBottom: 14 }}>
                    <label style={fieldLabel}>Stage</label>
                    <select value={draftStage} onChange={e => setDraftStage(e.target.value)} style={selStyle}>
                        <option value="__allOpen__">All open stages</option>
                        {stages.filter(s => s !== 'Closed Won' && s !== 'Closed Lost').map(s => (
                            <option key={s} value={s}>{s}</option>
                        ))}
                        <option value="Closed Won">Closed Won</option>
                        <option value="Closed Lost">Closed Lost</option>
                        {heldStage && <option value={draftStage} disabled>{heldStageWords(draftStage)}</option>}
                    </select>
                </div>
                <div style={{ marginBottom: 14 }}>
                    <label style={fieldLabel}>Rep</label>
                    <select value={draftRep} onChange={e => setDraftRep(e.target.value)} style={selStyle}>
                        <option value={ME}>Me</option>
                        <option value={ALL}>All reps</option>
                        {repOptions.map(c => (
                            <option key={c.value} value={c.value}>{c.label}</option>
                        ))}
                        {heldRep && <option value={draftRep} disabled>{heldRep}</option>}
                    </select>
                </div>
                {(allTerritories.length > 0 || heldTerr) && (
                    <div style={{ marginBottom: 16 }}>
                        <label style={fieldLabel}>Territory</label>
                        <select value={draftTerritory} onChange={e => setDraftTerritory(e.target.value)} style={selStyle}>
                            <option value="__all__">All territories</option>
                            {allTerritories.map(t => <option key={t} value={t}>{t}</option>)}
                            {heldTerr && <option value={draftTerritory} disabled>{heldTerr}</option>}
                        </select>
                    </div>
                )}
                <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', paddingTop: 4, borderTop: `1px solid ${T.border}`, marginTop: 4 }}>
                    <button onClick={handleReset} style={{ padding: '7px 16px', background: 'transparent', border: `1px solid ${T.border}`, borderRadius: T.rSm, color: T.inkMid, fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: T.sans }}>Reset</button>
                    <button onClick={handleApply} style={{ padding: '7px 20px', background: T.ink, border: 'none', borderRadius: T.rSm, color: T.surface, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>Apply</button>
                </div>
            </div>
        </>
    );
}

// ── Save View Name Dialog ─────────────────────────────────────
function SaveViewDialog({ open, onSave, onClose }) {
    const [name, setName] = useState('');
    useEffect(() => { if (open) setName(''); }, [open]);
    // One close for Escape, the backdrop and Cancel (state §0.230; Jeff, 4 Nov: "All four ask"):
    // a name typed asks "Discard changes?" first. The input's own Escape closed the dialog after
    // the order's, on the same keypress — gone; the dialog's layer takes it.
    const requestClose = useLocalLayer(open, { onClose, dirty: !!name.trim() });
    if (!open) return null;
    return (
        <>
            <div onClick={requestClose} style={{ position: 'fixed', inset: 0, zIndex: 300, background: 'rgba(42,38,34,0.3)' }} />
            <div style={{
                position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
                zIndex: 301, background: T.surface, border: `1px solid ${T.border}`,
                borderRadius: T.rMd, boxShadow: '0 16px 48px rgba(42,38,34,0.2)',
                padding: '20px 24px', width: 320, fontFamily: T.sans,
            }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: T.ink, marginBottom: 12 }}>Save current view</div>
                <input
                    autoFocus
                    value={name}
                    onChange={e => setName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter' && name.trim()) onSave(name.trim()); }}
                    placeholder="View name…"
                    style={{
                        width: '100%', padding: '7px 10px', border: `1px solid ${T.border}`,
                        borderRadius: T.rSm, fontSize: 13, fontFamily: T.sans,
                        background: T.bg, color: T.ink, outline: 'none',
                        boxSizing: 'border-box', marginBottom: 14,
                    }}
                />
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                    <button onClick={requestClose} style={{ padding: '6px 14px', background: 'transparent', border: `1px solid ${T.border}`, borderRadius: T.rSm, color: T.inkMid, fontSize: 12, cursor: 'pointer', fontFamily: T.sans }}>Cancel</button>
                    <button onClick={() => name.trim() && onSave(name.trim())} disabled={!name.trim()} style={{ padding: '6px 14px', background: T.ink, border: 'none', borderRadius: T.rSm, color: T.surface, fontSize: 12, fontWeight: 600, cursor: name.trim() ? 'pointer' : 'not-allowed', fontFamily: T.sans, opacity: name.trim() ? 1 : 0.5 }}>Save</button>
                </div>
            </div>
        </>
    );
}

// ── Main PipelineTab ──────────────────────────────────────────
const fmtA = n => n >= 1e6 ? '$' + (n/1e6).toFixed(1) + 'M' : '$' + Math.round(n/1000) + 'K';

// ── Pipeline-view icon ──────
function ViewIcon({ name, active }) {
    const c = active ? T.ink : T.inkMuted;
    const p = { width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: c, strokeWidth: 1.75, strokeLinecap: 'round', strokeLinejoin: 'round' };
    switch (name) {
        case 'list':     return <svg {...p}><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>;
        case 'funnel':   return <svg {...p}><path d="M4 4h16l-6.5 8v6l-3-1.5V12L4 4z"/></svg>;
        case 'kanban':   return <svg {...p}><rect x="3" y="3" width="5" height="18" rx="1"/><rect x="10" y="3" width="5" height="12" rx="1"/><rect x="17" y="3" width="4" height="15" rx="1"/></svg>;
        case 'forecast': return <svg {...p}><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><line x1="12" y1="3" x2="12" y2="1"/></svg>;
        default: return null;
    }
}

// ── Chip button ──────
function Chip({ label, active, count, onClick, onDelete, held }) {
    // Each side by itself: a changed `border` shorthand overwrote the side set apart from it
    // when a chip turned active or back (state §0.179).
    const edge = `1px solid ${active ? T.ink : T.border}`;
    return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 0 }}>
        <button onClick={onClick} title={held || undefined} style={{
            display: 'inline-flex', alignItems: 'center', gap: 5,
            padding: '5px 10px', paddingRight: onDelete ? 7 : 10,
            borderTop: edge, borderBottom: edge, borderLeft: edge,
            borderRight: onDelete ? 'none' : edge,
            borderRadius: onDelete ? `${T.rSm}px 0 0 ${T.rSm}px` : T.rSm,
            background: active ? T.ink : 'transparent',
            color: active ? T.surface : held ? T.inkMuted : T.ink,
            fontSize: 12, fontWeight: active ? 600 : 400,
            cursor: 'pointer', fontFamily: T.sans, transition: 'all 120ms', whiteSpace: 'nowrap',
        }}>
            {label}
            {count != null && count > 0 && (
                <span style={{ fontSize: 11, fontWeight: 500, color: active ? 'rgba(255,255,255,0.75)' : T.inkMuted, marginLeft: 1 }}>{count}</span>
            )}
        </button>
        {onDelete && (
            <button onClick={onDelete} style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                width: 20, padding: '5px 0',
                borderTop: edge, borderRight: edge, borderBottom: edge,
                borderLeft: `1px solid ${active ? 'rgba(255,255,255,0.2)' : T.border}`,
                borderRadius: `0 ${T.rSm}px ${T.rSm}px 0`,
                background: active ? T.ink : 'transparent',
                color: active ? 'rgba(255,255,255,0.55)' : T.inkMuted,
                fontSize: 9, cursor: 'pointer', fontFamily: T.sans, lineHeight: 1,
            }}>✕</button>
        )}
    </div>
);
}

// ── Forecast card / lane (module scope — stable identity) ──
function ForecastCard({ opp, deps }) {
    const { dealScoreOf, setEditingOpp, setShowModal } = deps;
    // Signed calendar days (state §0.240): overdue from the next morning.
    const closedays = opp.forecastedCloseDate ? calendarDays(todayLocal(), opp.forecastedCloseDate) : null;
    const overdue   = closedays !== null && closedays < 0;
    // The deal's win chance, the server's (AI scoring batch 2A); none while Deal scoring is off or before it is scored.
    const win       = dealScoreOf(opp);
    const hColor    = win ? T[win.tone] : T.border;
    const relDay    = d => {
        if (!d) return '—';
        const diff = calendarDays(todayLocal(), d);   // an unreadable day reads as no day, not "Invalid Date"
        if (diff === null) return '—';
        if (diff === 0) return 'today';
        if (diff < 0)  return new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
        if (diff <= 14) return diff+'d';
        return new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
    };
    return (
        <div onClick={() => { setEditingOpp(opp); setShowModal(true); }}
            style={{ background: T.surface, border: `1px solid ${T.border}`, borderLeft: `3px solid ${stageColor(opp.stage)}`, borderRadius: T.rSm, padding: '9px 12px', minWidth: 200, maxWidth: 220, flexShrink: 0, cursor: 'pointer', transition: 'box-shadow 120ms', fontFamily: T.sans }}
            onMouseEnter={e => e.currentTarget.style.boxShadow = '0 4px 12px -4px rgba(42,38,34,0.15)'}
            onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}>
            <div style={{ fontSize: 12, fontWeight: 600, color: T.ink, marginBottom: 2, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>{opp.account}</div>
            <div style={{ fontSize: 10, color: T.inkMuted, marginBottom: 6, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>{opp.opportunityName || ''}</div>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: T.ink, fontVariantNumeric: 'tabular-nums' }}>{fmtA(parseFloat(opp.arr)||0)}</div>
                <div style={{ fontSize: 10, color: overdue ? T.danger : T.inkMuted, fontWeight: overdue ? 600 : 400 }}>{relDay(opp.forecastedCloseDate)}</div>
            </div>
            <div style={{ display: 'flex', gap: 6, marginTop: 6, paddingTop: 6, borderTop: `1px solid ${T.border}`, fontSize: 10, color: T.inkMuted, alignItems: 'center' }}>
                <div style={{ width: 5, height: 5, borderRadius: '50%', background: hColor }} title={win ? win.words : undefined}/>
                <span style={{ flex: 1 }}/><span style={{ color: T.inkMuted }}>{opp.stage}</span>
            </div>
        </div>
    );
}

function ForecastLane({ label, subtitle, opps, total, accent, deps }) {
    return (
    <div style={{ marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                <div style={{ width: 4, height: 16, background: accent, borderRadius: 1, flexShrink: 0 }}/>
                <div style={{ fontSize: 14, fontWeight: 700, color: T.ink, letterSpacing: -0.2, fontFamily: T.sans }}>{label}</div>
                <div style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{subtitle}</div>
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: T.ink, fontVariantNumeric: 'tabular-nums', fontFamily: T.sans }}>{fmtA(total)}</div>
        </div>
        <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
            {opps.map(o => <ForecastCard key={o.id} opp={o} deps={deps} />)}
            {opps.length === 0 && <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic', padding: '20px 0', fontFamily: T.sans }}>— nothing here —</div>}
        </div>
    </div>
);
}

export default function PipelineTab() {
    const {
        opportunities, setOpportunities,
        accounts, contacts, activities, settings,
        myIdHere, userRole, canSeeAll,
        stages, exportToCSV, exportingCSV,
        showConfirm, softDelete,
        getStageColor, getQuarter, getQuarterLabel,
        dealScoreOf,
        visibleOpportunities: allVisibleOpportunities, visibleAllPipelines, getKpiColor,
        setUndoToast, activePipeline, allPipelines,
        handleDeleteDeals, handleSave, completeLostSave,
        viewingRep, setViewingRep,
        setEditingOpp, setShowModal, setNewDealSeed,
        setActivityInitialContext, setEditingActivity, setShowActivityModal,
        setSpiffClaimContext, setShowSpiffClaimModal,
        setLostReasonModal, setCsvImportType, setShowCsvImportModal,
        setActivePipelineId, isMobile,
        activeOrgId,
    } = useApp();

    const isAdmin    = userRole === 'Admin';
    const isManager  = userRole === 'Manager';
    // Who may change CRM records (src/utils/roles.js): Admin, Manager, a rep. A
    // Dispatcher and ReadOnly view; the server's requireWrite is the boundary.
    const canEdit    = canEditCrm(userRole);

    // ── Mine/All scope (§0.52) ─────────────────────────────
    // Persisted PREFERENCE only — never data. An unrecognised stored value
    // renders as Mine (§16's unmatched-select rule). The filter keys on
    // owner id, never the display name — the rule (isMineOrOpen, state §0.355): the member's own deals and
    // the open pool, in this org; nothing while the member is not known here (the board says so).
    // Unassigned rows stay visible under Mine, matching the server's read policy.
    const [scope, setScopePersist] = useTabScope('pipeline', activeOrgId);   // kept per org (state §0.374)
    // The Viewing slice (state §0.354, Q5 A): with a rep's id set, the board is that rep's own deals by owner id in this
    // org, whatever Mine or All says (Mine on top of it read an Admin's own deals of the rep's — none), said in its banner.
    const scopedTo = (list) => viewingRep
        ? slicedTo(list, viewingRep, activeOrgId)
        : scope === 'mine'
            ? list.filter(r => isMineOrOpen(r, myIdHere, { orgId: activeOrgId }))
            : list;
    const visibleOpportunities = React.useMemo(() => scopedTo(allVisibleOpportunities), [viewingRep, activeOrgId, scope, allVisibleOpportunities, myIdHere]);
    // …and the same over every pipeline the caller may see: what the pipeline chips count (state §0.387).
    const scopedAllPipelines = React.useMemo(() => scopedTo(visibleAllPipelines), [viewingRep, activeOrgId, scope, visibleAllPipelines, myIdHere]);

    // The roster by id: whose a deal is, drawn (Q4) — its owner's current name, '(former member)', '(not a member)'.
    const roster = React.useMemo(() => rosterById(settings?.users), [settings?.users]);

    // Whose the slice is, by their current name on this org's roster.
    const viewingName = viewingRep ? viewingNameOf(viewingRep, settings?.users) : null;

    // Under a slice a new deal opens on the viewed rep by id (§0.368, A1; the deal window decides whether it offers them,
    // and says why where not); with none, no seed — a stale one cleared.
    const handleAddNew = () => { setNewDealSeed(sliceSeedOf(viewingRep, { kind: 'deal', tab: 'pipeline' })); setEditingOpp(null); setShowModal(true); };
    const handleEdit   = (opp) => { setEditingOpp(opp); setShowModal(true); };

    // ── View state ────────────────────────────────────────────
    const [pipelineView, setPipelineView] = useState(
        () => { const v = localStorage.getItem('pipelineView'); return ['table','funnel','kanban','forecast'].includes(v) ? v : 'table'; }
    );
    useEffect(() => { localStorage.setItem('pipelineView', pipelineView); }, [pipelineView]);

    const [funnelOpen,          setFunnelOpen]          = useState({});     // the Funnel's opened stages, each by its name
    const [listQuarter,         setListQuarter]         = useState(null);   // the List's quarter, once one is picked
    const [kanbanDragging,      setKanbanDragging]      = useState(null);
    const [kanbanDragOver,      setKanbanDragOver]      = useState(null);
    const [selectedOpps,        setSelectedOpps]        = useState([]);
    const [selectMode,          setSelectMode]          = useState(false);
    // ── Filter state ──────────────────────────────────────────
    const [filterOpen,              setFilterOpen]              = useState(false);
    const [pipelineQuarterFilter,   setPipelineQuarterFilter]   = useState([]);
    const [pipelineStageFilter,     setPipelineStageFilter]     = useState([]);
    const [pipelineRepFilter,       setPipelineRepFilter]       = useState([]);
    const [pipelineTerritoryFilter, setPipelineTerritoryFilter] = useState([]);

    const activeFilterCount = pipelineQuarterFilter.length + pipelineStageFilter.length +
        pipelineRepFilter.length + pipelineTerritoryFilter.length;

    // ── Saved views ───────────────────────────────────────────
    // Kept per org (state §0.173): a view names the org's reps, stages and
    // territories, and the browser held one list for every org. The tab remounts
    // on a switch, so this reads the new org's list. A list saved under the old
    // key is not shown: which org it was saved in cannot be told.
    const savedViewsKey = 'pipelineSavedViews:' + (activeOrgId || 'none');
    const [savedViews, setSavedViews] = useState(() => {
        try { const raw = localStorage.getItem(savedViewsKey); return raw ? JSON.parse(raw) : []; }
        catch { return []; }
    });
    const [saveDialogOpen, setSaveDialogOpen] = useState(false);

    const persistSavedViews = (views) => {
        setSavedViews(views);
        try { localStorage.setItem(savedViewsKey, JSON.stringify(views)); } catch { /* storage refused: the views last this visit */ }
    };

    const saveCurrentView = (name) => {
        persistSavedViews([...savedViews, {
            id: Date.now().toString(), name,
            preset: smartPreset, quarter: pipelineQuarterFilter,
            stage: pipelineStageFilter, rep: pipelineRepFilter.map(savedRepOf),
            territory: pipelineTerritoryFilter,
        }]);
        setSaveDialogOpen(false);
    };

    const deleteSavedView = (id) => persistSavedViews(savedViews.filter(v => v.id !== id));

    const applySavedView = (view) => {
        // Every filter the view holds, its rep read by id (state §0.355): an old name the one member of exactly that
        // name, else held — matching no deal, said, the view's other filters applied still (Jeff: "Match nothing, say so").
        const f = viewFiltersOf(view, settings?.users);
        setSmartPreset(f.preset);
        setPipelineQuarterFilter(f.quarter);
        setPipelineStageFilter(f.stage);
        setPipelineRepFilter(f.rep);
        setPipelineTerritoryFilter(f.territory);
    };

    // ── Smart presets ─────────────────────────────────────────
    const [smartPreset, setSmartPreset] = useState(null);

    const laneOf = laneReader(settings);   // a deal's own forecast category, else its stage (state §0.301)

    // ── Filter options ────────────────────────────────────────
    const todayDate  = new Date();
    const currentQ2  = getQuarter(isoLocal(todayDate));
    const currentQL2 = getQuarterLabel(currentQ2, isoLocal(todayDate));
    const qNum2      = parseInt(currentQ2.replace('Q', ''));
    const nextQ2     = 'Q' + (qNum2 < 4 ? qNum2 + 1 : 1);
    const nextMonth2 = new Date(todayDate); nextMonth2.setMonth(todayDate.getMonth() + 3);
    const nextQL2    = getQuarterLabel(nextQ2, isoLocal(nextMonth2));

    const timeFilterOpts = [
        { key: 'thisQuarter', label: 'This quarter', match: o => o.forecastedCloseDate && getQuarterLabel(getQuarter(o.forecastedCloseDate), o.forecastedCloseDate) === currentQL2 },
        { key: 'nextQuarter', label: 'Next quarter', match: o => o.forecastedCloseDate && getQuarterLabel(getQuarter(o.forecastedCloseDate), o.forecastedCloseDate) === nextQL2 },
        { key: 'thisAndNext', label: 'This + next',  match: o => { if (!o.forecastedCloseDate) return false; const cq = getQuarterLabel(getQuarter(o.forecastedCloseDate), o.forecastedCloseDate); return cq === currentQL2 || cq === nextQL2; } },
        { key: 'annual',      label: 'This year',    match: o => { if (!o.forecastedCloseDate) return false; const fy = currentQL2.split(' ')[0]; const cq = getQuarterLabel(getQuarter(o.forecastedCloseDate), o.forecastedCloseDate); return cq && cq.startsWith(fy); }},
        { key: 'allTime',     label: 'All time',     match: () => true },
    ];

    // The Rep box: members by id — every active rep and every member who owns a deal here, whatever their role (state
    // §0.355; Jeff, 14 Dec: "Owners of deals" — of every pipeline's deals the role sees, not the one picked); never a
    // name off a deal. The territories: the saved list's and every one a member stands in (territoriesKnownOf).
    const repOptions = canSeeAll ? repChoices(settings?.users, visibleAllPipelines, { me: myIdHere, orgId: activeOrgId }) : [];
    const knownTerritories = territoriesKnownOf(settings?.users, settings?.territories);
    const allTerritories2 = canSeeAll ? knownTerritories : [];
    // The members the filters pick, by id: the Rep filter's (Me while known; a held entry no one), the territory's.
    const repIds = repIdsOf(pipelineRepFilter, myIdHere);
    const territoryIds = territoryIdsOf(pipelineTerritoryFilter, settings?.users, settings?.territories);

    // ── Filtered opps — "All open" is the open deals, and on the desktop board this fiscal quarter's wins (state §0.385) ─
    // The board's Closed Won column held nothing and totalled $0 while "All open" stood, and a deal dropped there vanished.
    const fiscalStart = fiscalStartOf(settings?.fiscalYearStart);
    const allOpenRule = { board: pipelineView === 'kanban' && !isMobile, quarter: currentQuarter(fiscalStart) };
    // The filters, one chain: the board's deals, and each pipeline chip's count (state §0.387) — the deals it would draw there.
    const filtersKeep = (list) => list
        .filter(opp => {
            // "All open" with no stage filter and no smart view
            if (smartPreset === null && pipelineStageFilter.length === 0) {
                return inAllOpen(opp, allOpenRule);
            }
            return true;
        })
        .filter(opp => {
            if (pipelineQuarterFilter.length === 0) return true;
            return pipelineQuarterFilter.some(key => {
                const opt = timeFilterOpts.find(o => o.key === key);
                return opt && opt.match(opp);
            });
        })
        .filter(opp => {
            if (pipelineStageFilter.length === 0) return true;
            if (pipelineStageFilter.includes('__allOpen__')) return inAllOpen(opp, allOpenRule);   // an old saved view's "All open stages"
            return pipelineStageFilter.includes(opp.stage);
        })
        .filter(opp => pipelineRepFilter.length === 0 || inMembers(opp, repIds, { orgId: activeOrgId }))
        .filter(opp => pipelineTerritoryFilter.length === 0 || inMembers(opp, territoryIds, { orgId: activeOrgId }));
    const pipelineFilteredOpps = filtersKeep(visibleOpportunities);

    // What the board says while the Rep filter, or Mine, can show none of what it asks for.
    const repNote = repFilterNote(pipelineRepFilter, { me: myIdHere, users: settings?.users, mine: scope === 'mine', slice: viewingRep });

    // The smart views, over what the filters leave (state §0.374): a chip counts what pressing it shows. They read the board's
    // whole list, whatever the filters were. "My commit" is the viewer's own deals by owner id — the viewed rep's under a
    // slice, where the chip says Commit; under All it was every member's.
    const presetCtx = { laneOf, memberId: viewingRep || myIdHere, orgId: activeOrgId };
    const presetCount = (key) => pipelineFilteredOpps.filter(o => inPreset(key, o, presetCtx)).length;
    const smartFilteredOpps = smartPreset ? pipelineFilteredOpps.filter(o => inPreset(smartPreset, o, presetCtx)) : pipelineFilteredOpps;

    // The pipeline chips (state §0.387; Jeff, 21 Dec: "A row of pipeline chips" — the only way to another pipeline was the
    // Filter's box, and nothing said there was one): one per pipeline while the org has two or more, each counting the open
    // deals the board would draw there — Mine / All, the slice, the filters and the smart view as they stand. A press shows it.
    const chipDeals = filtersKeep(scopedAllPipelines);
    const pipelineChips = pipelineChipsOf(allPipelines, activePipeline.id,
        smartPreset ? chipDeals.filter(o => inPreset(smartPreset, o, presetCtx)) : chipDeals, standsOpen);

    // What the board says beside itself when it can show nothing of what is asked for.
    const notes = [repNote, stageFilterNote(pipelineStageFilter, stages, visibleOpportunities),
        smartPreset === 'commit' && !viewingRep && !memberIdOf(myIdHere) ? NO_MEMBER_COMMIT : null].filter(Boolean);

    // Each view's own share of it: the Closed Lost column only when the Stage filter asks for it (Q13); a phone draws cards alone.
    const lostColumn  = lostColumnIn(pipelineStageFilter);
    const drawn       = drawnIn(isMobile ? 'table' : pipelineView, smartFilteredOpps, { lostColumn });

    // The header describes what is shown (Jeff, 15 Dec, Q12): the deals this view draws — open deals, won, lost, each by itself — it totalled closed deals as
    // pipeline, and left a smart view out. Weighted and commit are the open deals' alone.
    const parts       = shownParts(drawn, pipelineStageFilter);
    const allOpenShown = (smartPreset === null && pipelineStageFilter.length === 0) || pipelineStageFilter.includes('__allOpen__');
    const headerParts = openKept(parts, allOpenShown);   // "0 open deals" beside this quarter's wins, never left out (§0.385)
    const commitARR   = totalOf(drawn.filter(o => laneOf(o) === 'commit'));
    const weightedARR = drawn.reduce((s, o) => s + weightedOf(o, settings?.funnelStages), 0);

    // Delete (N) acts on the ticked rows on screen alone (state §0.374, guide §18b187 rule 2; Jeff, 19 Dec: "Only ticked rows you
    // can see"): one in another quarter, a closed stage, another view or pipeline, or hidden by a filter keeps its tick, and is said.
    const { rows: ticked, hidden: hiddenTicks } = tickedIds(
        rowsOnScreen(pipelineView, smartFilteredOpps, { lostColumn, quarter: listQuarter, openStages: funnelOpen, fiscalStart }), selectedOpps, visibleAllPipelines);
    const deleteTicked = () => {
        const ids = ticked.map(o => o.id);
        handleDeleteDeals(ids, { onConfirm: () => {
            setSelectedOpps(prev => prev.filter(id => !ids.includes(id)));
            if (!hiddenTicks) setSelectMode(false);
        } });
    };

    // "Score all deals" is gone (AI scoring batch 2B — Jeff, 17 Nov, Q4: "Take it out"): the server scores every deal for
    // free (src/utils/dealScore.js), and Claude explains one deal at a time, from its window. Its listener went with it
    // (OPEN_ITEMS §4.2: nothing sent the event).

    // ── Export CSV ────────────────────────────────────────────
    const handleExport = () => {
        const headers = ['Deal', 'Account', 'Stage', 'Revenue', 'Probability', 'Weighted Revenue', 'Close Date', 'Sales Rep', 'Win %', 'Days in Stage'];
        const rows = smartFilteredOpps.map(o => {
            const win        = dealScoreOf(o);   // none while Deal scoring is off (AI scoring batch 2A)
            const daysInStage = o.stageChangedDate ? (daysSince(o.stageChangedDate) ?? '') : '';
            const weightedVal = weightedOf(o, settings?.funnelStages).toFixed(0);   // a closed deal's is 0, as the header's (state §0.374)
            return [
                o.opportunityName || o.account,
                o.account,
                o.stage,
                parseFloat(o.arr)||0,
                o.probability == null ? '' : o.probability + '%',   // none is none: 0% came back by an import as a 0 (state §0.300)
                weightedVal,
                o.forecastedCloseDate || '',
                ownerExportName(ownerShownOf(o, roster, 'opportunity')),
                win ? win.score : '',
                daysInStage,
            ];
        });
        exportToCSV('pipeline.csv', headers, rows, 'pipeline');
    };

    // ── View icons ────────────────────────────────────────────

    const views = [
        { id: 'table',    label: 'List',     icon: <ViewIcon name="list"     active={pipelineView === 'table'}    /> },
        { id: 'funnel',   label: 'Funnel',   icon: <ViewIcon name="funnel"   active={pipelineView === 'funnel'}   /> },
        { id: 'kanban',   label: 'Kanban',   icon: <ViewIcon name="kanban"   active={pipelineView === 'kanban'}   /> },
        { id: 'forecast', label: 'Forecast', icon: <ViewIcon name="forecast" active={pipelineView === 'forecast'} /> },
    ];

    // Select ticks rows in the List, Funnel and Kanban views. Forecast's lanes and a
    // phone's card list tick nothing (state §0.179; Jeff: "Hide Select there"): Select and
    // Delete (N) are not offered in Forecast, the `spt-pipeline-select` class hides them on a
    // phone (index.css), and entering Forecast leaves Select mode. (The List view's grid
    // lived here, unused, after the view moved to ListView.jsx.)
    const selectableView = pipelineView !== 'forecast';

    return (
        <div className="tab-page" style={{ fontFamily: T.sans }} onClick={() => filterOpen && false}>

            {/* ── The Viewing slice's banner (state §0.354) ────────── */}
            {viewingRep && <ViewingBanner what="pipeline" name={viewingName} onClear={() => setViewingRep(null)} />}

            {/* ── Page header ──────────────────────────────────── */}
            <div style={{ padding: '0 0 12px', display: 'flex', alignItems: 'flex-end', gap: 24 }}>
                <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 28, fontFamily: T.serif, fontStyle: 'italic', fontWeight: 300, letterSpacing: -0.8, color: T.ink, lineHeight: 1, marginBottom: 5 }}>
                        Pipeline.
                    </div>
                    <div style={{ fontSize: 12, color: T.inkMuted, lineHeight: 1.4 }}>
                        {allPipelines.length > 1 && <><span style={{ fontWeight: 600, color: T.ink }}>{activePipeline.name}</span><span style={{ margin: '0 7px', color: T.border }}>·</span></>}
                        {headerParts.map((p, i) => (
                            <React.Fragment key={p.key}>
                                {i > 0 && <span style={{ margin: '0 7px', color: T.border }}>·</span>}
                                <span style={{ fontWeight: 600, color: T.ink }}>{p.count}</span> {partWords(p)}
                                <span style={{ margin: '0 7px', color: T.border }}>·</span>
                                <span style={{ fontWeight: 600, color: T.ink }}>{fmtA(p.total)}</span> {partTotalWords(p)}
                                {p.key === 'open' && weightedARR > 0 && <>
                                    <span style={{ margin: '0 7px', color: T.border }}>·</span>
                                    <span style={{ fontWeight: 600, color: T.ink }}>{fmtA(weightedARR)}</span>
                                    <span style={{ color: T.inkMuted }}> weighted</span>
                                </>}
                                {p.key === 'open' && commitARR > 0 && <>
                                    <span style={{ margin: '0 7px', color: T.border }}>·</span>
                                    <span style={{ fontWeight: 600, color: T.ink }}>{fmtA(commitARR)}</span>
                                    <span style={{ color: T.inkMuted }}> commit</span>
                                </>}
                            </React.Fragment>
                        ))}
                    </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, position: 'relative' }}>
                    {/* Filter button */}
                    <button
                        onClick={() => setFilterOpen(o => !o)}
                        style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            padding: '6px 11px',
                            background: activeFilterCount > 0 ? T.ink : 'transparent',
                            border: `1px solid ${activeFilterCount > 0 ? T.ink : T.border}`,
                            color: activeFilterCount > 0 ? T.surface : T.ink,
                            fontSize: 12, fontWeight: 500, borderRadius: T.rSm,
                            cursor: 'pointer', fontFamily: T.sans, whiteSpace: 'nowrap', transition: 'all 120ms',
                        }}
                        onMouseEnter={e => { if (!activeFilterCount) e.currentTarget.style.background = T.surface2; }}
                        onMouseLeave={e => { if (!activeFilterCount) e.currentTarget.style.background = 'transparent'; }}>
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M4 5h16l-6 8v6l-4-2v-4L4 5z"/>
                        </svg>
                        Filter{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}
                    </button>
                    {/* Select mode + bulk delete — an Admin's: opportunities.mjs deletes a deal for
                        an Admin only. It goes through the deals hook's one delete path (state §0.178);
                        it handed the old handler the deal instead of its id and threw. Offered only
                        where rows can be ticked (selectableView, state §0.179). */}
                    {isAdmin && selectableView && selectMode && hiddenTicks > 0 && (
                        <span className="spt-pipeline-select" role="status" style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{hiddenTicksWords(hiddenTicks)}</span>
                    )}
                    {isAdmin && selectableView && selectMode && ticked.length > 0 && (
                        <button className="spt-pipeline-select"
                            onClick={deleteTicked}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', background: T.danger, border: 'none', color: '#fff', fontSize: 12, fontWeight: 600, borderRadius: T.rSm, cursor: 'pointer', fontFamily: T.sans }}>
                            Delete ({ticked.length})
                        </button>
                    )}
                    {isAdmin && selectableView && (
                        <button className="spt-pipeline-select"
                            onClick={() => { setSelectMode(m => !m); setSelectedOpps([]); }}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 11px', background: selectMode ? T.surface2 : 'transparent', border: `1px solid ${selectMode ? T.borderStrong : T.border}`, color: T.inkMid, fontSize: 12, fontWeight: selectMode ? 600 : 400, borderRadius: T.rSm, cursor: 'pointer', fontFamily: T.sans }}>
                            {selectMode ? 'Cancel' : 'Select'}
                        </button>
                    )}
                    {/* Import CSV */}
                    {canEdit && (
                        <button
                            onClick={() => { setCsvImportType('opportunities'); setShowCsvImportModal(true); }}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 11px', background: 'transparent', border: `1px solid ${T.border}`, color: T.inkMid, fontSize: 12, fontWeight: 400, borderRadius: T.rSm, cursor: 'pointer', fontFamily: T.sans }}
                            onMouseEnter={e => { e.currentTarget.style.background = T.surface2; }}
                            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10" transform="rotate(180 12 12)"/><line x1="12" y1="3" x2="12" y2="15"/>
                            </svg>
                            Import
                        </button>
                    )}
                    {/* Export CSV */}
                    {canSeeAll && (
                        <button
                            onClick={handleExport}
                            disabled={!!exportingCSV}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 11px', background: 'transparent', border: `1px solid ${T.border}`, color: T.inkMid, fontSize: 12, fontWeight: 400, borderRadius: T.rSm, cursor: exportingCSV ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: exportingCSV ? 0.5 : 1 }}
                            onMouseEnter={e => { if (!exportingCSV) e.currentTarget.style.background = T.surface2; }}
                            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
                            </svg>
                            {exportingCSV === 'pipeline' ? 'Exporting…' : 'Export'}
                        </button>
                    )}
                    {canEdit && (
                        <button onClick={handleAddNew} style={{
                            display: 'inline-flex', alignItems: 'center', gap: 6,
                            padding: '6px 12px', background: T.ink, border: 'none',
                            color: T.surface, fontSize: 12, fontWeight: 600,
                            borderRadius: T.rSm, cursor: 'pointer', fontFamily: T.sans,
                        }}>
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v14M5 12h14"/></svg>
                            New deal
                        </button>
                    )}
                    {/* Filter panel */}
                    <FilterPanel
                        open={filterOpen}
                        onClose={() => setFilterOpen(false)}
                        onApply={() => {}}
                        allPipelines={allPipelines}
                        activePipeline={activePipeline}
                        setActivePipelineId={setActivePipelineId}
                        pipelineQuarterFilter={pipelineQuarterFilter}
                        setPipelineQuarterFilter={setPipelineQuarterFilter}
                        pipelineStageFilter={pipelineStageFilter}
                        setPipelineStageFilter={setPipelineStageFilter}
                        canSeeAll={canSeeAll}
                        pipelineRepFilter={pipelineRepFilter}
                        setPipelineRepFilter={setPipelineRepFilter}
                        pipelineTerritoryFilter={pipelineTerritoryFilter}
                        setPipelineTerritoryFilter={setPipelineTerritoryFilter}
                        repOptions={repOptions}
                        users={settings?.users}
                        allTerritories={allTerritories2}
                        knownTerritories={knownTerritories}
                        stages={stagesDrawn(stages, visibleOpportunities)}
                        getQuarter={getQuarter}
                        getQuarterLabel={getQuarterLabel}
                        myIdHere={myIdHere}
                    />
                </div>
            </div>

            {/* ── Pipelines row (state §0.387) ─────────────────── */}
            {pipelineChips.length > 0 && (
                <div role="group" aria-label="Pipelines" style={{ padding: '0 0 8px', display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, letterSpacing: 0.8, textTransform: 'uppercase', fontFamily: T.sans, marginRight: 3 }}>Pipelines</span>
                    {pipelineChips.map(c => (
                        // A long name cut to fit, whole in its title (the review: a name has no length limit; a phone scrolled sideways).
                        <Chip key={c.id} active={c.active} count={c.open} onClick={() => { if (!c.active) setActivePipelineId(c.id); }}
                            label={<span title={c.name} style={{ display: 'inline-block', maxWidth: isMobile ? 160 : 260, overflow: 'hidden', textOverflow: 'ellipsis', verticalAlign: 'bottom' }}>{c.name}</span>} />
                    ))}
                </div>
            )}

            {/* ── Smart views + saved views row ────────────────── */}
            <div style={{ padding: '0 0 8px', display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, letterSpacing: 0.8, textTransform: 'uppercase', fontFamily: T.sans, marginRight: 3 }}>Smart views</span>
                <Chip label="All open"          active={smartPreset === null}      onClick={() => setSmartPreset(null)} />
                <Chip label="Closing this week" active={smartPreset === 'closing'} count={presetCount('closing')} onClick={() => setSmartPreset(smartPreset === 'closing' ? null : 'closing')} />
                <Chip label="Stalled"           active={smartPreset === 'stalled'} count={presetCount('stalled')} onClick={() => setSmartPreset(smartPreset === 'stalled' ? null : 'stalled')} />
                <Chip label={viewingRep ? 'Commit' : 'My commit'} active={smartPreset === 'commit'}  onClick={() => setSmartPreset(smartPreset === 'commit' ? null : 'commit')} />
                <Chip label="Recently touched"  active={smartPreset === 'recent'}  onClick={() => setSmartPreset(smartPreset === 'recent' ? null : 'recent')} />
                <div style={{ width: 1, height: 20, background: T.border, margin: '0 5px' }} />
                <span style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, letterSpacing: 0.8, textTransform: 'uppercase', fontFamily: T.sans, marginRight: 3 }}>Saved</span>
                {savedViews.map(v => (
                    <Chip key={v.id} label={v.name} active={false}
                        held={(w => w && `${w}: this view's Rep matches no deal`)(heldRepOfView(v.rep, settings?.users)) || heldStageOfView(v.stage, stages, visibleOpportunities)}
                        onClick={() => applySavedView(v)}
                        onDelete={(e) => { e?.stopPropagation(); deleteSavedView(v.id); }}
                    />
                ))}
                <button
                    onClick={() => setSaveDialogOpen(true)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '5px 10px', background: 'transparent', border: `1px solid ${T.border}`, color: T.inkMid, fontSize: 12, fontWeight: 500, borderRadius: T.rSm, cursor: 'pointer', fontFamily: T.sans, transition: 'all 120ms' }}
                    onMouseEnter={e => { e.currentTarget.style.background = T.surface2; e.currentTarget.style.color = T.ink; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = T.inkMid; }}>
                    + Save current
                </button>
            </div>

            {notes.map(note => <div key={note} role="status" style={{ fontSize: 12, color: T.inkMid, fontFamily: T.sans, padding: '0 0 8px' }}>{note}</div>)}

            {/* ── View switcher row ─────────────────────────────── */}
            <div style={{ display: 'flex', alignItems: 'center', borderBottom: `1px solid ${T.border}`, marginBottom: 2 }}>
                {views.map(v => {
                    const active = pipelineView === v.id;
                    return (
                        <button key={v.id}
                            onClick={() => { setPipelineView(v.id); setFunnelOpen({}); if (v.id === 'forecast') { setSelectMode(false); setSelectedOpps([]); } }}
                            style={{
                                display: 'inline-flex', alignItems: 'center', gap: 6,
                                padding: '8px 16px', border: 'none',
                                borderBottom: active ? `2px solid ${T.ink}` : '2px solid transparent',
                                background: 'transparent',
                                color: active ? T.ink : T.inkMuted,
                                fontSize: 12, fontWeight: active ? 600 : 400,
                                cursor: 'pointer', fontFamily: T.sans,
                                transition: 'color 120ms, border-color 120ms',
                                whiteSpace: 'nowrap', marginBottom: -1,
                            }}
                            onMouseEnter={e => { if (!active) e.currentTarget.style.color = T.inkMid; }}
                            onMouseLeave={e => { if (!active) e.currentTarget.style.color = T.inkMuted; }}>
                            {v.icon}
                            {v.label}
                        </button>
                    );
                })}
                <div style={{ width: 1, height: 16, background: T.border, margin: '0 10px', flexShrink: 0 }}/>
                {/* Scope segmented control — §0.52 */}
                <div style={{ display: 'inline-flex', border: `1px solid ${T.borderStrong}`, borderRadius: T.rMd, overflow: 'hidden', flexShrink: 0 }}>
                    {[{ k: 'mine', l: 'Mine' }, { k: 'all', l: 'All' }].map(s => {
                        const active = scope === s.k;
                        return (
                            <button key={s.k} onClick={() => setScopePersist(s.k)} style={{ padding: '4px 10px', fontSize: 12, fontWeight: active ? 600 : 400, background: active ? T.ink : 'transparent', color: active ? T.surface : T.inkMid, border: 'none', cursor: 'pointer', fontFamily: T.sans, transition: 'all 100ms' }}>
                                {s.l}
                            </button>
                        );
                    })}
                </div>
                <div style={{ flex: 1 }} />
                <div style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans, paddingBottom: 4 }}>
                    {`Showing ${drawn.length} of ${pipelineFilteredOpps.length}`}
                </div>
            </div>

            {/* ── Mobile card list ──────────────────────────────── */}
            <div className="spt-pipeline-mobile" style={{ padding: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                    <span style={{ fontSize: '0.6875rem', fontWeight: '700', color: T.inkMid, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{smartFilteredOpps.length} deal{smartFilteredOpps.length !== 1 ? 's' : ''}</span>
                    {/* The mobile twin of the desktop button — the same canEdit gate (§0.151). */}
                    {canEdit && <button onClick={handleAddNew} style={{ padding: '0.45rem 0.875rem', background: T.ink, color: T.surface, border: 'none', borderRadius: T.rSm, fontSize: '0.75rem', fontWeight: '600', cursor: 'pointer', fontFamily: T.sans }}>+ New Deal</button>}
                </div>
                {smartFilteredOpps.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '2rem 1rem', color: T.inkMuted, fontSize: '0.875rem' }}>No deals match the current filter.</div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
                        {smartFilteredOpps.map(opp => {
                            const win = dealScoreOf(opp);   // the server's win chance; none while Deal scoring is off
                            const healthColor = win ? T[win.tone] : T.border;
                            const sc = getStageColor(opp.stage);
                            return (
                                <div key={opp.id} className="mobile-record-card" onClick={() => { setEditingOpp(opp); setShowModal(true); }}>
                                    <div className="mobile-card-top">
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div className="mobile-card-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{opp.opportunityName || opp.account || 'Unnamed'}</div>
                                            <div className="mobile-card-sub">{opp.account}{opp.site ? ' · ' + opp.site : ''}{` · ${ownerWords(ownerShownOf(opp, roster, 'opportunity'))}`}</div>
                                        </div>
                                        <div className="mobile-card-arr">${((parseFloat(opp.arr)||0)/1000).toFixed(0)}K</div>
                                    </div>
                                    <div className="mobile-card-meta">
                                        <span style={{ background: sc.text + '22', color: sc.text, padding: '0.125rem 0.5rem', borderRadius: '999px', fontSize: '0.6875rem', fontWeight: '700' }}>{opp.stage}</span>
                                        {win && <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: healthColor, display: 'inline-block' }} />}
                                        {win && <span className="mobile-card-meta-item" style={{ color: healthColor, fontWeight: '600' }} title={win.words}>{win.percent} · {win.status}</span>}
                                        {opp.forecastedCloseDate && <span className="mobile-card-meta-item">📅 {new Date(opp.forecastedCloseDate + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* ── Desktop views ─────────────────────────────────── */}
            <div className="spt-pipeline-desktop">

                {/* ── LIST VIEW ──────────────────────────────────── */}
                {pipelineView === 'table' && (
                    <ListView
                        pipelineFilteredOpps={smartFilteredOpps}
                        handleEdit={handleEdit}
                        quarter={listQuarter}
                        setQuarter={setListQuarter}
                        selectMode={selectMode}
                        selectedOpps={selectedOpps}
                        setSelectedOpps={setSelectedOpps}
                    />
                )}

                {/* ── FUNNEL VIEW ──────────────────────────────────── */}
                {pipelineView === 'funnel' && (
                    <FunnelView
                        pipelineFilteredOpps={smartFilteredOpps}
                        openStages={funnelOpen}
                        setOpenStages={setFunnelOpen}
                        lostColumn={lostColumn}
                        handleEdit={handleEdit}
                        selectMode={selectMode}
                        selectedOpps={selectedOpps}
                        setSelectedOpps={setSelectedOpps}
                    />
                )}

                {/* ── KANBAN VIEW ───────────────────────────────────── */}
                {pipelineView === 'kanban' && (
                    <KanbanView
                        pipelineFilteredOpps={smartFilteredOpps}
                        lostColumn={lostColumn}
                        kanbanDragging={kanbanDragging}
                        kanbanDragOver={kanbanDragOver}
                        setKanbanDragging={setKanbanDragging}
                        setKanbanDragOver={setKanbanDragOver}
                        handleEdit={handleEdit}
                        selectedOpps={selectedOpps}
                        setSelectedOpps={setSelectedOpps}
                        selectMode={selectMode}
                        canEdit={canEdit}
                    />
                )}

                {/* ── FORECAST VIEW ─────────────────────────────────── */}
                {pipelineView === 'forecast' && (() => {
                    const open        = smartFilteredOpps.filter(standsOpen);
                    const commitDeals = open.filter(o => laneOf(o) === 'commit').sort((a,b) => earliestFirst(a.forecastedCloseDate, b.forecastedCloseDate));
                    const bestDeals   = open.filter(o => laneOf(o) === 'best').sort((a,b) => earliestFirst(a.forecastedCloseDate, b.forecastedCloseDate));
                    const pipeDeals   = open.filter(o => laneOf(o) === 'pipeline').sort((a,b) => earliestFirst(a.forecastedCloseDate, b.forecastedCloseDate));   // every other open deal but the omitted: one in no stage of the org's list too
                    const omitDeals   = open.filter(o => laneOf(o) === 'omit').sort((a,b) => earliestFirst(a.forecastedCloseDate, b.forecastedCloseDate));   // in the total too: drawn, never left off
                    const bestStage   = bestCaseFallbackStages(openStagesOf(settings))[0];
                    const sumARR      = arr => arr.reduce((s,o) => s + (parseFloat(o.arr)||0), 0);
                    const forecastTotalARR = totalOf(open);   // the lanes' own deals: a smart view's closed ones are no pipeline (state §0.374)

                    const weekStart    = new Date(); weekStart.setDate(weekStart.getDate() - weekStart.getDay()); weekStart.setHours(0,0,0,0);
                    const weekStartStr = isoLocal(weekStart);
                    const dealsAdvanced = visibleOpportunities.filter(o => o.stageChangedDate >= weekStartStr && !['Closed Won','Closed Lost'].includes(o.stage)).length;
                    const dealsSlipped  = visibleOpportunities.filter(o => {
                        if (!o.forecastedCloseDate) return false;
                        const prev = o.stageHistory?.find(h => h.date >= weekStartStr);
                        return prev && calendarDays(o.forecastedCloseDate, prev.date) > 0;
                    }).length;

                    const cardCtx = { dealScoreOf, setEditingOpp, setShowModal };
                    return (
                        <div style={{ paddingBottom: 20 }}>
                            <div style={{ marginBottom: 14 }}>
                                <div style={{ fontFamily: T.serif, fontSize: 26, fontStyle: 'italic', fontWeight: 300, letterSpacing: -0.8, color: T.ink, lineHeight: 1, marginBottom: 4 }}>Your quarter, at a glance.</div>
                                <div style={{ fontSize: 12, color: T.inkMuted }}>What's committed, what's likely, what's coming.</div>
                            </div>
                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 20, fontSize: 12, fontFamily: T.sans, marginBottom: 20 }}>
                                <span style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, letterSpacing: 0.8, textTransform: 'uppercase' }}>This week</span>
                                {dealsAdvanced > 0 && <span><span style={{ color: T.ok, fontWeight: 700 }}>+{dealsAdvanced}</span> <span style={{ color: T.inkMid }}>deals advanced</span></span>}
                                {dealsAdvanced > 0 && <span style={{ color: T.border }}>·</span>}
                                {dealsSlipped > 0 && <><span><span style={{ color: T.danger, fontWeight: 700 }}>{dealsSlipped}</span> <span style={{ color: T.inkMid }}>slipped</span></span><span style={{ color: T.border }}>·</span></>}
                                <span><span style={{ color: T.ink, fontWeight: 700 }}>{fmtA(forecastTotalARR)}</span> <span style={{ color: T.inkMid }}>total pipeline</span></span>
                                <div style={{ flex: 1 }}/>
                            </div>
                            <ForecastLane label="Commit"    subtitle={`${commitDeals.length} deal${commitDeals.length !== 1 ? 's' : ''} you're betting on`} opps={commitDeals} total={sumARR(commitDeals)} accent={T.ok} deps={cardCtx}/>
                            <ForecastLane label="Best case" subtitle={`${bestDeals.length} marked best case${bestStage ? ` or in ${bestStage}` : ''}`}                                               opps={bestDeals}   total={sumARR(bestDeals)}   accent={T.warn} deps={cardCtx}/>
                            <ForecastLane label="Pipeline"  subtitle={`${pipeDeals.length} in neither`}                                                   opps={pipeDeals}   total={sumARR(pipeDeals)}   accent={T.info} deps={cardCtx}/>
                            {omitDeals.length > 0 && <ForecastLane label="Omitted" subtitle={`${omitDeals.length} left out of commit and best case`} opps={omitDeals} total={sumARR(omitDeals)} accent={T.borderStrong} deps={cardCtx}/>}
                        </div>
                    );
                })()}

            </div>{/* end spt-pipeline-desktop */}

            {/* Save view dialog */}
            <SaveViewDialog
                open={saveDialogOpen}
                onSave={saveCurrentView}
                onClose={() => setSaveDialogOpen(false)}
            />

        </div>
    );
}
