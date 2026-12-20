// settings/salesProcess/PipelinesDetail.jsx
import React, { useState } from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { putSettings, settingsSaid } from '../shared/saveSettings.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { STILL_SAVING } from '../../../utils/settingsRevs.js';
import { T } from '../shared/tokens.js';
import { CSectionCard } from '../shared/form.jsx';
import { LIcon } from '../shared/ui.jsx';
import { SPTable, SPDrag } from './shared.jsx';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';
import { todayLocal } from '../../../utils/dateLocal';
import { useApp } from '../../../AppContext';
import { carryDrag } from '../../../utils/dragData.js';
import { isOpenDeal } from '../../../utils/contactDeals.js';
import { pipelinesOf, entriesOf, defaultPipelineOf, pipelineCounts, withDefaultMarked, PIPELINE_COLORS } from '../../../utils/pipelines.js';

const STAGE_COLORS = {
    'Prospecting':'#e07b4a','Qualification':'#d4a847','Discovery':'#8aab5a',
    'Proposal':'#4a8abd','Negotiation':'#7a5abd','Closing':'#4aad8a',
    'Closed Won':'#4d6b3d','Closed Lost':'#9c3a2e',
};

const STAGE_TYPES = { 'Closed Won':'Won','Closed Lost':'Lost' };

export const PipelinesDetail = ({ settings, setSettings, onBack }) => {
    const { opportunities } = useApp();   // the deals, read before this page is drawn (PanelGate, state §0.297)
    const [selectedId, setSelectedId]   = useState(null);   // none picked: the default one's
    const [showNewForm, setShowNewForm] = useState(false);
    const [newName, setNewName]         = useState('');
    const [newDefault, setNewDefault]   = useState(false);
    const [newErr, setNewErr]           = useState('');
    const [saving, setSaving]           = useState(false);
    // Every save here was `await dbFetch(...)` inside a catch that only logged.
    // dbFetch resolves for ANY response (guide 18b1), so the catch fires on a
    // network failure only — and PUT /settings has been Admin-only since SVR-2,
    // so a non-admin's 403 landed in the success path. The panel updated on
    // screen, nothing reached the database, and it reverted on reload.
    //
    // CategoryDetailChrome already renders an `error` prop; this panel simply
    // never passed one.
    const [saveError, setSaveError] = useState('');

    // The tokens as this panel opened (state §0.228): each save sends them, a landed save merges what it answered,
    // and a save refused because another landed first remounts the panel on the latest (J-B5).
    const { opened, landed, panelStale } = usePanelRevs(settings, setSettings);
    // One save at a time (JB3-8, state §0.228). Each click builds its change from this render's lists and saves at
    // once, so a second change sent while the first is out would name the tokens the first is about to move, and be
    // refused by it. It is refused here instead, nothing sent. The gate opens again when a refusal comes back and
    // AdminView did not take the latest for it (a panel drawn again on the latest has a gate of its own), or once
    // a landed save's merged tokens are in this render (the effect below) — never sooner, or the next click would
    // still build on the render before the landing (critic A8).
    const inFlight = React.useRef(false);
    React.useEffect(() => { inFlight.current = false; }, [opened]);

    // Optimistic update, then revert on failure so what is on screen always
    // matches what is stored. putSettings throws a readable Error on non-2xx.
    // The revert puts back only the keys this save sent, as this render held
    // them (state §0.228) — never the tokens, and never the whole copy as it
    // was before the send.
    const persist = async (patch, label) => {
        if (inFlight.current) { setSaveError(`${label} not saved — ${STILL_SAVING}`); return false; }
        inFlight.current = true;
        const held = Object.fromEntries(Object.keys(patch).map(k => [k, settings?.[k]]));
        setSettings(prev => ({ ...prev, ...patch }));
        setSaveError('');
        try {
            const answer = await putSettings(patch, opened);
            landed(answer);
            return true;
        } catch (e) {
            // Another save landed first: AdminView takes the latest and draws this
            // panel again on it, its words above — the optimistic change went with
            // the old copy, nothing to put back. Unread, the revert and the
            // server's words below.
            if (e.stale && await panelStale(e)) return false;
            // Only the server's own refusal puts the held keys back and says "not saved"; an answer that proves nothing
            // keeps the change on screen and says putSettings' may-have sentence (state §0.264, the unknown-save rule,
            // Part 5). Its tokens are not moved: a next change after one that landed is refused as stale, and the panel
            // is drawn again on the latest.
            const maybe = e.unknown === true;
            if (!maybe) setSettings(prev => ({ ...prev, ...held }));
            setSaveError(settingsSaid(e, (x) => `${label} not saved — ${x.message}`));
            // The gate opens only now (state §0.228): opened before panelStale answered, a change made while
            // AdminView read the latest went out with the old tokens. A panel drawn again on the latest has a
            // gate of its own; one that has closed needs none.
            inFlight.current = false;
            // null, not false, for a change kept on an answer that proved nothing (state §0.264): a caller that puts
            // back more than the keys (the deletion's selection) does so only for false.
            return maybe ? null : false;
        }
    };
    const [editingTeam, setEditingTeam] = useState(null);
    const [showAddStage, setShowAddStage] = useState(false);
    const [newStageName, setNewStageName] = useState('');
    const [newStageType, setNewStageType] = useState('Open');
    const [stageErr, setStageErr]         = useState('');
    // Pipeline drag state
    const [dragPipelineIdx, setDragPipelineIdx] = useState(null);
    const [dragOverPipelineIdx, setDragOverPipelineIdx] = useState(null);
    // Stage drag state
    const [dragStageIdx, setDragStageIdx] = useState(null);
    const [dragOverStageIdx, setDragOverStageIdx] = useState(null);
    // Stage kebab state
    const [openKebab, setOpenKebab]       = useState(null); // stage name
    const [renamingStage, setRenamingStage] = useState(null); // stage name
    const [renameVal, setRenameVal]         = useState('');
    const [confirmDelete, setConfirmDelete] = useState(null); // stage name
    // Pipeline kebab + delete state
    const [openPipelineKebab, setOpenPipelineKebab]     = useState(null); // pipeline id
    const [confirmDeletePipeline, setConfirmDeletePipeline] = useState(null); // pipeline id
    const [blockedDeletePipeline, setBlockedDeletePipeline] = useState(null); // { name, reason }
    // The two ⋯ menus close on a mousedown outside them — they closed only by their own button or an item, so two stayed
    // open (state §0.232; Jeff, 4 Nov: "Fix in its batch") — and on Escape, the one on top only; so do the two windows.
    React.useEffect(() => {
        const key = openPipelineKebab !== null ? 'pl-' + openPipelineKebab : openKebab !== null ? 'st-' + openKebab : null;
        if (!key) return undefined;
        const onDown = (e) => { const root = e.target && e.target.closest ? e.target.closest('[data-menu-root]') : null; if (root && root.getAttribute('data-menu-root') === key) return; setOpenPipelineKebab(null); setOpenKebab(null); setConfirmDelete(null); };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [openPipelineKebab, openKebab]);
    useLocalLayer(openPipelineKebab !== null, { onClose: () => setOpenPipelineKebab(null) });
    useLocalLayer(openKebab !== null, { onClose: () => { setOpenKebab(null); setConfirmDelete(null); } });
    useLocalLayer(!!blockedDeletePipeline, { onClose: () => setBlockedDeletePipeline(null) });
    useLocalLayer(!!confirmDeletePipeline, { onClose: () => setConfirmDeletePipeline(null) });

    // The org's pipelines as every screen draws them, and what each holds, counted from the deals (state §0.297;
    // src/utils/pipelines.js). Until then this page drew three made-up pipelines for an org with none — the next click
    // saved them, and every deal of the org was in a pipeline it no longer had — and decided a delete by a number typed in.
    const pipelines = pipelinesOf(settings?.pipelines);
    const defaultOne = defaultPipelineOf(pipelines);
    const selected  = pipelines.find(p => p.id === selectedId) || defaultOne;
    const counts = pipelineCounts(opportunities, pipelines, isOpenDeal);
    const held = (id) => counts.get(id) || { open: 0, value: 0, won: 0, lost: 0, strays: 0, byStage: {} };
    const closedOf = (id) => held(id).won + held(id).lost;
    // What a save writes: the stored list with its change — an entry this page does not draw stays as it is — its default
    // marked on one, so a drag never moves it. An org that stored none: the one it has.
    const stored = entriesOf(settings?.pipelines).length ? settings.pipelines : pipelines;
    const saveList = (list, label, defaultId = defaultOne.id) => persist({ pipelines: withDefaultMarked(list, defaultId) }, label);
    const weightOf = (name) => (settings?.funnelStages || []).find(s => s && s.name === name)?.weight;
    const money = (n) => `$${Math.round(n).toLocaleString()}`;

    // Which team goes with which pipeline, where the org saved any: read by nothing yet. Five made-up teams were drawn where it
    // had none, and one Edit saved them — into the key the territory rules share (accounts.mjs); an org's territory rules were drawn as teams.
    const assignmentRules = (settings?.assignmentRules || []).filter(r => r && r.team && r.defaultPipeline);

    // ── New pipeline ──────────────────────────────────────────
    const handleAddPipeline = async () => {
        if (!newName.trim()) { setNewErr('Pipeline name is required.'); return; }
        if (pipelines.some(p => p.name.toLowerCase() === newName.trim().toLowerCase())) {
            setNewErr('A pipeline with that name already exists.'); return;
        }
        const newPipeline = {
            // Its own id, never one made from its name: two names made one id, and a name of no a-z none.
            id:        'pl_' + crypto.randomUUID(),
            name:      newName.trim(),
            color:     PIPELINE_COLORS[pipelines.length % PIPELINE_COLORS.length],
            isDefault: newDefault,
            stages:    (settings?.funnelStages || []).map(s => s && s.name).filter(Boolean),
        };
        const updated = [...stored, newPipeline];
        setSaving(true);
        const ok = await saveList(updated, 'Pipeline', newDefault ? newPipeline.id : defaultOne.id);
        setSaving(false);
        // Refused — still saving, or by the server — the form keeps what was typed and the selection stays, as
        // the calendar's Add does; the words above say why (state §0.228).
        if (!ok) return;
        setSelectedId(newPipeline.id);
        setNewName(''); setNewDefault(false); setNewErr(''); setShowNewForm(false);
    };

    // ── Assignment rule edit ──────────────────────────────────
    const handleAssignmentChange = async (teamName, newPipelineName) => {
        const updated = (settings?.assignmentRules || []).map(r =>
            r && r.team === teamName ? { ...r, defaultPipeline: newPipelineName } : r
        );
        setEditingTeam(null);
        await persist({ assignmentRules: updated }, 'Assignment rule');
    };

    // ── Add stage to selected pipeline ───────────────────────
    const handleAddStage = async () => {
        if (!newStageName.trim()) { setStageErr('Stage name is required.'); return; }
        const currentStages = selected?.stages || [];
        if (currentStages.some(s => s.toLowerCase() === newStageName.trim().toLowerCase())) {
            setStageErr('A stage with that name already exists in this pipeline.'); return;
        }
        // Insert before terminal stages (Closed Won / Closed Lost)
        const terminals = currentStages.filter(s => STAGE_TYPES[s]);
        const opens     = currentStages.filter(s => !STAGE_TYPES[s]);
        const newStage  = newStageName.trim();
        const updatedStages = newStageType === 'Open'
            ? [...opens, newStage, ...terminals]
            : [...opens, ...terminals.filter(s => STAGE_TYPES[s] !== newStageType), newStage, ...terminals.filter(s => STAGE_TYPES[s] === newStageType)];

        const updatedPipelines = stored.map(p =>
            p && p.id === selected.id ? { ...p, stages: updatedStages } : p
        );
        // Refused — still saving, or by the server — the form keeps what was typed (state §0.228).
        const ok = await saveList(updatedPipelines, 'Stage');
        if (!ok) return;
        setNewStageName(''); setNewStageType('Open'); setStageErr(''); setShowAddStage(false);
    };

    // ── Pipeline drag-to-reorder ─────────────────────────────
    const handlePipelineDrop = async (fromIdx, toIdx) => {
        if (fromIdx === null || fromIdx === toIdx) return;   // a drag that began on the other list, or outside the page, moves nothing
        // The places are the ones drawn; the entries, the stored ones.
        const order = pipelines.map(p => p.id);
        const [moved] = order.splice(fromIdx, 1);
        order.splice(toIdx, 0, moved);
        const at = (p) => { const i = order.indexOf(p && p.id); return i < 0 ? order.length : i; };
        const reordered = [...stored].sort((a, b) => at(a) - at(b));
        await saveList(reordered, 'Pipeline order');
    };

    // ── Delete pipeline ──────────────────────────────────────
    const handleDeletePipeline = (pipelineId) => {
        const pipeline = pipelines.find(p => p.id === pipelineId);
        if (!pipeline) return;
        if (pipelines.length === 1) {
            setBlockedDeletePipeline({ name: pipeline.name, reason: 'This is the only pipeline. Add another before deleting it.' });
            setOpenPipelineKebab(null);
            return;
        }
        if (pipeline.id === defaultOne.id) {
            setBlockedDeletePipeline({ name: pipeline.name, reason: 'This is the default pipeline. Set another pipeline as default before deleting it.' });
            setOpenPipelineKebab(null);
            return;
        }
        const open = held(pipelineId).open;
        if (open > 0) {
            setBlockedDeletePipeline({ name: pipeline.name, reason: `This pipeline has ${open} open deal${open !== 1 ? 's' : ''}. Move them to another pipeline, or close them, before deleting.` });
            setOpenPipelineKebab(null);
            return;
        }
        setConfirmDeletePipeline(pipelineId);
        setOpenPipelineKebab(null);
    };

    const handleConfirmDeletePipeline = async () => {
        const updated = stored.filter(p => !p || p.id !== confirmDeletePipeline);
        const wasSelected = selectedId === confirmDeletePipeline;
        setConfirmDeletePipeline(null);
        if (wasSelected) setSelectedId(updated[0]?.id || null);
        // Restore the selection too if the delete did not land, or the panel shows
        // a different pipeline than the one still in the database. A deletion that may have landed (null — state
        // §0.264) keeps the pipeline off the list, and so the selection as moved.
        if (await saveList(updated, 'Pipeline deletion') === false && wasSelected) {
            setSelectedId(confirmDeletePipeline);
        }
    };

    // ── Export JSON ───────────────────────────────────────────
    const handleExportJSON = () => {
        const exportData = {
            exportedAt: new Date().toISOString(),
            pipelines: pipelines.map(p => ({
                id: p.id, name: p.name, isDefault: p.id === defaultOne.id, stages: p.stages,
                openDeals: held(p.id).open, openRevenue: held(p.id).value, wonDeals: held(p.id).won, lostDeals: held(p.id).lost,
            })),
            assignmentRules,
        };
        const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
        const url  = URL.createObjectURL(blob);
        const a    = document.createElement('a');
        a.href     = url;
        a.download = `accelerep-pipelines-${todayLocal()}.json`;
        a.click();
        URL.revokeObjectURL(url);
    };

    // ── Stage drag-to-reorder ─────────────────────────────────
    const handleStageDrop = async (fromIdx, toIdx) => {
        if (fromIdx === null || fromIdx === toIdx) return;   // a drag that began on the other list, or outside the page, moves nothing
        const stages = [...(selected?.stages || [])];
        const [moved] = stages.splice(fromIdx, 1);
        stages.splice(toIdx, 0, moved);
        const updatedPipelines = stored.map(p =>
            p && p.id === selected.id ? { ...p, stages } : p
        );
        await saveList(updatedPipelines, 'Stage order');
    };

    // ── Stage rename ──────────────────────────────────────────
    const handleRenameStage = async () => {
        if (!renameVal.trim() || renameVal.trim() === renamingStage) { setRenamingStage(null); return; }
        const stages = (selected?.stages || []).map(s => s === renamingStage ? renameVal.trim() : s);
        const updatedPipelines = stored.map(p =>
            p && p.id === selected.id ? { ...p, stages } : p
        );
        setRenamingStage(null); setRenameVal(''); setOpenKebab(null);
        await saveList(updatedPipelines, 'Stage rename');
    };

    // ── Stage delete ──────────────────────────────────────────
    const handleDeleteStage = async (stageName) => {
        const stages = (selected?.stages || []).filter(s => s !== stageName);
        const updatedPipelines = stored.map(p =>
            p && p.id === selected.id ? { ...p, stages } : p
        );
        setConfirmDelete(null); setOpenKebab(null);
        await saveList(updatedPipelines, 'Stage deletion');
    };

    const selStyle = { padding:'4px 8px', fontSize:12, border:`1px solid ${T.border}`, borderRadius:T.r, background:T.surface, color:T.ink, fontFamily:T.sans, cursor:'pointer', outline:'none' };

    return (
        <CategoryDetailChrome
            error={saveError}
            crumb="Pipelines" title="Pipelines"
            subtitle="Manage multiple pipelines and their stages"
            statusDetail={`${pipelines.length} pipelines · ${pipelines.reduce((a,p) => a + (p.stages?.length||0), 0)} stages`}
            onBack={onBack} dirty={false}
            rightActions={
                <div style={{ display:'flex', gap:8 }}>
                    <button onClick={handleExportJSON} style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}
                        onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                        onMouseLeave={e => e.currentTarget.style.background = T.surface}>
                        <LIcon name="download" size={13}/> Export JSON
                    </button>
                    <button onClick={() => { setShowNewForm(v => !v); setNewErr(''); }}
                        style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'7px 14px', background: showNewForm ? T.surface2 : T.ink, color: showNewForm ? T.ink : '#fbf8f3', border: showNewForm ? `1px solid ${T.borderStrong}` : 'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                        + New pipeline
                    </button>
                </div>
            }
        >
            {/* New pipeline inline form */}
            {showNewForm && (
                <div style={{ background:T.surface, border:`1px solid ${T.borderStrong}`, borderRadius:T.r+2, padding:16, marginBottom:16, boxShadow:'0 2px 12px rgba(42,38,34,0.08)' }}>
                    <div style={{ fontSize:13, fontWeight:700, color:T.ink, marginBottom:12, fontFamily:T.sans }}>New pipeline</div>
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 180px auto auto', gap:10, alignItems:'flex-end' }}>
                        <div>
                            <label style={{ fontSize:11, fontWeight:600, color:T.inkMid, display:'block', marginBottom:4, fontFamily:T.sans }}>Pipeline name</label>
                            <input value={newName} onChange={e => { setNewName(e.target.value); setNewErr(''); }}
                                placeholder="e.g. Partner deals"
                                onKeyDown={e => { if (e.key==='Enter') handleAddPipeline(); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) { setShowNewForm(false); setNewErr(''); } }}
                                autoFocus
                                style={{ padding:'7px 10px', background:T.surface, border:`1px solid ${newErr ? T.danger : T.border}`, borderRadius:T.r, fontSize:12.5, color:T.ink, fontFamily:T.sans, outline:'none', width:'100%', boxSizing:'border-box' }}/>
                        </div>
                        <div style={{ display:'flex', alignItems:'center', gap:8, paddingBottom:2 }}>
                            <input type="checkbox" id="new-default-chk" checked={newDefault} onChange={e => setNewDefault(e.target.checked)} style={{ cursor:'pointer' }}/>
                            <label htmlFor="new-default-chk" style={{ fontSize:12.5, color:T.ink, cursor:'pointer', fontFamily:T.sans, whiteSpace:'nowrap' }}>Set as default</label>
                        </div>
                        <button onClick={handleAddPipeline} disabled={saving}
                            style={{ padding:'7px 16px', background: saving ? T.borderStrong : T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor: saving ? 'default' : 'pointer', fontFamily:T.sans }}>
                            {saving ? 'Saving…' : 'Create'}
                        </button>
                        <button onClick={() => { setShowNewForm(false); setNewName(''); setNewErr(''); }}
                            style={{ padding:'7px 12px', background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                            Cancel
                        </button>
                    </div>
                    {newErr && <div style={{ fontSize:11.5, color:T.danger, marginTop:8, fontFamily:T.sans }}>{newErr}</div>}
                    <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:newErr ? 4 : 8, fontFamily:T.sans }}>
                        A new pipeline starts with the organization's funnel stages.
                    </div>
                </div>
            )}

            {/* Blocked-delete modal */}
            {blockedDeletePipeline && (
                <div style={{ position:'fixed', inset:0, background:'rgba(42,38,34,0.5)', zIndex:500, display:'flex', alignItems:'center', justifyContent:'center' }}
                    onClick={() => setBlockedDeletePipeline(null)}>
                    <div onClick={e => e.stopPropagation()} style={{ background:T.surface, borderRadius:T.r+4, padding:28, maxWidth:400, width:'90%', boxShadow:'0 8px 32px rgba(42,38,34,0.2)', fontFamily:T.sans }}>
                        <div style={{ fontSize:16, fontWeight:700, color:T.ink, marginBottom:8 }}>Cannot delete "{blockedDeletePipeline.name}"</div>
                        <div style={{ fontSize:13, color:T.inkMid, lineHeight:1.6, marginBottom:20 }}>{blockedDeletePipeline.reason}</div>
                        <button onClick={() => setBlockedDeletePipeline(null)}
                            style={{ padding:'8px 20px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:13, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                            Got it
                        </button>
                    </div>
                </div>
            )}

            {/* Confirm-delete modal */}
            {confirmDeletePipeline && (() => {
                const p = pipelines.find(pp => pp.id === confirmDeletePipeline);
                return (
                    <div style={{ position:'fixed', inset:0, background:'rgba(42,38,34,0.5)', zIndex:500, display:'flex', alignItems:'center', justifyContent:'center' }}
                        onClick={() => setConfirmDeletePipeline(null)}>
                        <div onClick={e => e.stopPropagation()} style={{ background:T.surface, borderRadius:T.r+4, padding:28, maxWidth:400, width:'90%', boxShadow:'0 8px 32px rgba(42,38,34,0.2)', fontFamily:T.sans }}>
                            <div style={{ fontSize:16, fontWeight:700, color:T.ink, marginBottom:8 }}>Delete "{p?.name}"?</div>
                            <div style={{ fontSize:13, color:T.inkMid, lineHeight:1.6, marginBottom:20 }}>
                                This pipeline has no open deals.{closedOf(p?.id) > 0 ? ` Its ${closedOf(p.id)} closed deal${closedOf(p.id) === 1 ? '' : 's'} will count in "${defaultOne.name}".` : ''} This action cannot be undone.
                            </div>
                            <div style={{ display:'flex', gap:10 }}>
                                <button onClick={handleConfirmDeletePipeline}
                                    style={{ padding:'8px 20px', background:T.danger, color:'#fff', border:'none', borderRadius:T.r, fontSize:13, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                                    Delete pipeline
                                </button>
                                <button onClick={() => setConfirmDeletePipeline(null)}
                                    style={{ padding:'8px 20px', background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                                    Cancel
                                </button>
                            </div>
                        </div>
                    </div>
                );
            })()}

            <div style={{ display:'grid', gridTemplateColumns:'420px 1fr', gap:20 }}>
                {/* Left: pipeline list */}
                <div>
                    <CSectionCard title="Pipelines" description="Drag to reorder. An import's new deals, and a deal that names no pipeline here, go to the default one.">
                        {pipelines.map((p,i) => (
                            <div key={p.id}
                                draggable
                                onDragStart={e => { carryDrag(e, 'pipeline', p.id); setDragPipelineIdx(i); }}
                                onDragOver={e => { e.preventDefault(); setDragOverPipelineIdx(i); }}
                                onDragEnd={() => { setDragPipelineIdx(null); setDragOverPipelineIdx(null); }}
                                onDrop={e => { e.preventDefault(); handlePipelineDrop(dragPipelineIdx, i); setDragPipelineIdx(null); setDragOverPipelineIdx(null); }}
                                onClick={() => setSelectedId(p.id)}
                                style={{ padding:'14px 16px', border:`1.5px solid ${selected.id===p.id ? T.goldInk : dragOverPipelineIdx===i ? T.goldInk : T.border}`, background: selected.id===p.id ? 'rgba(200,185,154,0.1)' : dragOverPipelineIdx===i ? 'rgba(200,185,154,0.06)' : T.surface, borderRadius:T.r+2, marginBottom:10, cursor:'grab', transition:'all 120ms', opacity: dragPipelineIdx===i ? 0.5 : 1 }}>
                                <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:10 }}>
                                    <SPDrag/>
                                    <div style={{ fontSize:14, fontWeight:700, color:T.ink, fontFamily:T.sans }}>{p.name}</div>
                                    {p.id === defaultOne.id && <span style={{ fontSize:9.5, fontWeight:700, color:T.goldInk, background:'rgba(200,185,154,0.3)', padding:'2px 6px', borderRadius:2, letterSpacing:0.3, fontFamily:T.sans }}>DEFAULT</span>}
                                    <div style={{ flex:1 }}/>
                                    <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{held(p.id).open} open · {money(held(p.id).value)}</span>
                                    {/* Pipeline kebab */}
                                    <div style={{ position:'relative' }} data-menu-root={'pl-' + p.id} onClick={e => e.stopPropagation()}>
                                        <button onClick={() => setOpenPipelineKebab(openPipelineKebab===p.id ? null : p.id)}
                                            style={{ background:'none', border:'none', cursor:'pointer', color:T.inkMuted, fontSize:16, padding:'0 2px', lineHeight:1 }}>⋯</button>
                                        {openPipelineKebab === p.id && (
                                            <div style={{ position:'absolute', right:0, top:'100%', zIndex:300, background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+2, boxShadow:'0 4px 16px rgba(42,38,34,0.12)', minWidth:160, overflow:'hidden' }}>
                                                <button onClick={() => { setSelectedId(p.id); setOpenPipelineKebab(null); }}
                                                    style={{ display:'block', width:'100%', padding:'10px 14px', background:'none', border:'none', textAlign:'left', fontSize:13, color:T.ink, cursor:'pointer', fontFamily:T.sans }}
                                                    onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                                    onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                    View stages
                                                </button>
                                                {p.id !== defaultOne.id && (
                                                    <button onClick={async () => {
                                                        setOpenPipelineKebab(null);
                                                        await saveList(stored, 'Default pipeline', p.id);
                                                    }}
                                                        style={{ display:'block', width:'100%', padding:'10px 14px', background:'none', border:'none', borderTop:`1px solid ${T.border}`, textAlign:'left', fontSize:13, color:T.ink, cursor:'pointer', fontFamily:T.sans }}
                                                        onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                                        onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                        Set as default
                                                    </button>
                                                )}
                                                <button onClick={() => handleDeletePipeline(p.id)}
                                                    style={{ display:'block', width:'100%', padding:'10px 14px', background:'none', border:'none', borderTop:`1px solid ${T.border}`, textAlign:'left', fontSize:13, color:T.danger, cursor:'pointer', fontFamily:T.sans }}
                                                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(156,58,46,0.06)'}
                                                    onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                    Delete pipeline
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div style={{ display:'flex', gap:2 }}>
                                    {(p.stages||[]).map((s,si) => (
                                        <div key={si} style={{ flex:1, padding:'5px 4px', fontSize:9.5, fontWeight:600, background: STAGE_COLORS[s] ? `${STAGE_COLORS[s]}22` : T.surface2, color:STAGE_COLORS[s]||T.inkMid, borderTop:`2px solid ${STAGE_COLORS[s]||T.border}`, textAlign:'center', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', fontFamily:T.sans }}>
                                            {s}
                                        </div>
                                    ))}
                                </div>
                                {held(p.id).strays > 0 && (
                                    <div style={{ marginTop:8, fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>
                                        Including {held(p.id).strays} open deal{held(p.id).strays === 1 ? '' : 's'} that name{held(p.id).strays === 1 ? 's' : ''} a pipeline this organization does not have.
                                    </div>
                                )}
                            </div>
                        ))}
                    </CSectionCard>
                </div>

                {/* Right: selected pipeline stages + assignment */}
                <div>
                    <CSectionCard
                        title={`${selected?.name} — stages`}
                        description="Kept with the pipeline for reference. Deals move through the organization's own stages, in Funnel stages."
                        headAction={
                            <button onClick={() => { setShowAddStage(v => !v); setStageErr(''); setNewStageName(''); }}
                                style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'5px 11px', background: showAddStage ? T.surface2 : 'transparent', border:`1px solid ${T.border}`, color:T.ink, fontSize:12, fontWeight:500, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>
                                + Add stage
                            </button>
                        }
                    >
                        {/* Add stage inline form */}
                        {showAddStage && (
                            <div style={{ display:'grid', gridTemplateColumns:'1fr 120px auto auto', gap:8, alignItems:'flex-end', padding:'10px 12px', background:T.surface2, border:`1px solid ${T.borderStrong}`, borderRadius:T.r+1, marginBottom:12 }}>
                                <div>
                                    <label style={{ fontSize:10.5, fontWeight:600, color:T.inkMid, display:'block', marginBottom:3, fontFamily:T.sans }}>Stage name</label>
                                    <input value={newStageName} onChange={e => { setNewStageName(e.target.value); setStageErr(''); }}
                                        placeholder="e.g. Due diligence"
                                        autoFocus
                                        onKeyDown={e => { if (e.key==='Enter') handleAddStage(); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) { setShowAddStage(false); setStageErr(''); } }}
                                        style={{ padding:'6px 10px', background:T.surface, border:`1px solid ${stageErr ? T.danger : T.border}`, borderRadius:T.r, fontSize:12.5, color:T.ink, fontFamily:T.sans, outline:'none', width:'100%', boxSizing:'border-box' }}/>
                                    {stageErr && <div style={{ fontSize:10.5, color:T.danger, marginTop:3, fontFamily:T.sans }}>{stageErr}</div>}
                                </div>
                                <div>
                                    <label style={{ fontSize:10.5, fontWeight:600, color:T.inkMid, display:'block', marginBottom:3, fontFamily:T.sans }}>Type</label>
                                    <select value={newStageType} onChange={e => setNewStageType(e.target.value)} style={{ ...selStyle, width:'100%' }}>
                                        <option>Open</option>
                                        <option>Won</option>
                                        <option>Lost</option>
                                    </select>
                                </div>
                                <button onClick={handleAddStage}
                                    style={{ padding:'6px 14px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                                    Add
                                </button>
                                <button onClick={() => { setShowAddStage(false); setStageErr(''); setNewStageName(''); }}
                                    style={{ padding:'6px 10px', background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, cursor:'pointer', fontFamily:T.sans }}>
                                    Cancel
                                </button>
                            </div>
                        )}
                        {/* Stage table with drag + kebab */}
                        <div style={{ border:`1px solid ${T.border}`, borderRadius:T.r+2, overflow:'hidden' }}>
                            {/* Header */}
                            <div style={{ display:'grid', gridTemplateColumns:'28px 1.6fr 120px 90px 90px 28px', padding:'9px 14px', borderBottom:`1px solid ${T.border}`, background:T.surface2, gap:10 }}>
                                {['','Stage','Default prob.','Type','Open deals',''].map((h,i) => (
                                    <div key={i} style={{ fontSize:10.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.6, textTransform:'uppercase', textAlign: i>=2&&i<=4 ? 'right' : 'left', fontFamily:T.sans }}>{h}</div>
                                ))}
                            </div>
                            {(selected?.stages||[]).map((s,i) => (
                                <div key={s}
                                    draggable
                                    onDragStart={e => { carryDrag(e, 'stage', s); setDragStageIdx(i); }}
                                    onDragOver={e => { e.preventDefault(); setDragOverStageIdx(i); }}
                                    onDragEnd={() => { setDragStageIdx(null); setDragOverStageIdx(null); }}
                                    onDrop={e => { e.preventDefault(); handleStageDrop(dragStageIdx, i); setDragStageIdx(null); setDragOverStageIdx(null); }}
                                    style={{ display:'grid', gridTemplateColumns:'28px 1.6fr 120px 90px 90px 28px', padding:'11px 14px', gap:10, borderBottom: i<(selected?.stages||[]).length-1 ? `1px solid ${T.border}` : 'none', alignItems:'center', background: dragOverStageIdx===i ? 'rgba(200,185,154,0.06)' : T.surface, opacity: dragStageIdx===i ? 0.4 : 1, cursor:'grab', position:'relative', transition:'background 80ms', fontSize:13, fontFamily:T.sans }}>
                                    <div style={{ cursor:'grab', color:T.inkMuted, fontSize:14, letterSpacing:-2 }}>⋮⋮</div>
                                    <div>
                                        {renamingStage === s ? (
                                            <input autoFocus value={renameVal} onChange={e => setRenameVal(e.target.value)}
                                                onKeyDown={e => { if (e.key==='Enter') handleRenameStage(); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) { setRenamingStage(null); setRenameVal(''); } }}
                                                onBlur={handleRenameStage}
                                                style={{ padding:'3px 8px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans, outline:'none', width:'90%' }}/>
                                        ) : (
                                            <span style={{ display:'inline-flex', alignItems:'center', gap:8 }}>
                                                <span style={{ width:8, height:8, borderRadius:'50%', background:STAGE_COLORS[s]||T.border, display:'inline-block', flexShrink:0 }}/>
                                                <b style={{ fontFamily:T.sans }}>{s}</b>
                                            </span>
                                        )}
                                    </div>
                                    <div style={{ textAlign:'right' }}><span style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:12 }}>{weightOf(s) !== undefined ? `${weightOf(s)}%` : '—'}</span></div>
                                    <div style={{ textAlign:'right' }}><span style={{ fontSize:12, color: STAGE_TYPES[s]==='Won' ? T.ok : STAGE_TYPES[s]==='Lost' ? T.danger : T.inkMid, fontFamily:T.sans }}>{STAGE_TYPES[s]||'Open'}</span></div>
                                    <div style={{ textAlign:'right' }}><span style={{ color:T.inkMuted, fontFamily:T.sans }}>{STAGE_TYPES[s] ? '—' : (held(selected.id).byStage[s] || 0)}</span></div>
                                    {/* Kebab */}
                                    <div style={{ position:'relative' }} data-menu-root={'st-' + s}>
                                        <button onClick={e => { e.stopPropagation(); setOpenKebab(openKebab===s ? null : s); setConfirmDelete(null); setRenamingStage(null); }}
                                            style={{ background:'none', border:'none', cursor:'pointer', color:T.inkMuted, fontSize:16, padding:0, lineHeight:1, fontFamily:T.sans }}>⋯</button>
                                        {openKebab === s && (
                                            <div onClick={e => e.stopPropagation()}
                                                style={{ position:'absolute', right:0, top:'100%', zIndex:200, background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+2, boxShadow:'0 4px 16px rgba(42,38,34,0.12)', minWidth:140, overflow:'hidden' }}>
                                                {confirmDelete === s ? (
                                                    <div style={{ padding:'12px 14px' }}>
                                                        <div style={{ fontSize:12, color:T.ink, marginBottom:8, fontFamily:T.sans }}>Delete <b>{s}</b>?</div>
                                                        <div style={{ display:'flex', gap:6 }}>
                                                            <button onClick={() => handleDeleteStage(s)}
                                                                style={{ flex:1, padding:'5px 0', background:T.danger, color:'#fff', border:'none', borderRadius:T.r, fontSize:12, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>Delete</button>
                                                            <button onClick={() => setConfirmDelete(null)}
                                                                style={{ flex:1, padding:'5px 0', background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12, cursor:'pointer', fontFamily:T.sans }}>Cancel</button>
                                                        </div>
                                                    </div>
                                                ) : (
                                                    <>
                                                        <button onClick={() => { setRenamingStage(s); setRenameVal(s); setOpenKebab(null); }}
                                                            style={{ display:'block', width:'100%', padding:'10px 14px', background:'none', border:'none', textAlign:'left', fontSize:13, color:T.ink, cursor:'pointer', fontFamily:T.sans }}
                                                            onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                                            onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                            Rename
                                                        </button>
                                                        <button onClick={() => setConfirmDelete(s)}
                                                            style={{ display:'block', width:'100%', padding:'10px 14px', background:'none', border:'none', borderTop:`1px solid ${T.border}`, textAlign:'left', fontSize:13, color:T.danger, cursor:'pointer', fontFamily:T.sans }}
                                                            onMouseEnter={e => e.currentTarget.style.background = 'rgba(156,58,46,0.06)'}
                                                            onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                            Delete stage
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </CSectionCard>

                    {assignmentRules.length > 0 && <CSectionCard title="Assignment rules" description="Which teams and pipelines are paired. Nothing reads it yet.">
                        <SPTable
                            columns={[
                                { key:'team',    label:'Team',    w:'2fr' },
                                { key:'members', label:'Members', w:'100px', align:'right' },
                                { key:'default', label:'Default', w:'200px' },
                                { key:'edit',    label:'',        w:'50px', align:'right' },
                            ]}
                            rows={assignmentRules.map(r => ({
                                team:    <span style={{ fontFamily:T.sans, fontWeight:500, color:T.ink }}>{r.team}</span>,
                                members: <span style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:12 }}>{r.members}</span>,
                                default: editingTeam === r.team ? (
                                    <select autoFocus value={r.defaultPipeline}
                                        onChange={e => handleAssignmentChange(r.team, e.target.value)}
                                        onBlur={() => setEditingTeam(null)}
                                        style={selStyle}>
                                        {pipelines.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
                                    </select>
                                ) : (
                                    <span style={{ fontSize:12, color:T.inkMid, fontFamily:T.sans }}>{r.defaultPipeline}</span>
                                ),
                                edit: <button onClick={e => { e.stopPropagation(); setEditingTeam(r.team); }}
                                    style={{ background:'none', border:'none', color:T.goldInk, fontWeight:600, cursor:'pointer', fontSize:12, fontFamily:T.sans, padding:0 }}>
                                    {editingTeam === r.team ? 'Done' : 'Edit'}
                                </button>,
                            }))}
                        />
                    </CSectionCard>}
                </div>
            </div>
        </CategoryDetailChrome>
    );
};
