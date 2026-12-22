// settings/salesProcess/PipelinesDetail.jsx
import React, { useState } from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { putSettings, settingsSaid } from '../shared/saveSettings.js';
import { failureWords } from '../../../utils/refusalWords.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { useTyped } from '../shared/useTyped.js';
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
import { pipelinesOf, entriesOf, defaultPipelineOf, pipelineCounts, withDefaultMarked, openDealsIn, moveDeals, movedWords, PIPELINE_COLORS, PIPELINE_NEEDS_NAME, pipelineNameTaken } from '../../../utils/pipelines.js';
import { orgStages } from '../../../utils/stages.js';
import { openStagesOf, stagePalette } from '../../../utils/stageOrder.js';
import { nameKey } from '../../../utils/memberName.js';
import { makeBulkClient } from '../../../utils/bulkClient.js';
import { dbFetch, requestOrg, stillOrg } from '../../../utils/storage.js';

const bulk = makeBulkClient(dbFetch);
const fieldStyle = { padding:'6px 10px', background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:T.sans, outline:'none', boxSizing:'border-box' };
const darkButton = (off) => ({ padding:'6px 14px', background: off ? T.borderStrong : T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor: off ? 'default' : 'pointer', fontFamily:T.sans });
const plainButton = { padding:'6px 10px', background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans };

export const PipelinesDetail = ({ settings, setSettings, onBack }) => {
    const { opportunities, setOpportunities, loadOpportunities } = useApp();   // the deals, read before this page is drawn (PanelGate, state §0.297)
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

    // The app's copy follows a save that landed (guide §18b63 rule 3; state §0.375): set before it, a refused change was on
    // screen until the refusal came back, and every other screen read this page's lists meanwhile. "Saving…" says one is out.
    const [sending, setSending] = useState(false);
    const persist = async (patch, label) => {
        if (inFlight.current) { setSaveError(`${label} not saved — ${STILL_SAVING}`); return false; }
        inFlight.current = true;
        setSaveError(''); setSending(true);
        try {
            const answer = await putSettings(patch, opened);
            setSettings(prev => ({ ...prev, ...patch }));
            landed(answer);
            return true;
        } catch (e) {
            // Another save landed first: AdminView takes the latest and draws this panel again on it, its words above.
            if (e.stale && await panelStale(e)) return false;
            // Only the server's own refusal says "not saved"; an answer that proves nothing shows the change and says
            // putSettings' may-have sentence (state §0.264, the unknown-save rule, Part 5). Its tokens are not moved: a next
            // change after one that landed is refused as stale, and the panel is drawn again on the latest.
            const maybe = e.unknown === true;
            if (maybe) setSettings(prev => ({ ...prev, ...patch }));
            setSaveError(settingsSaid(e, (x) => `${label} not saved — ${failureWords(x)}`));
            // The gate opens only now (state §0.228): opened before panelStale answered, a change made while
            // AdminView read the latest went out with the old tokens. A panel drawn again on the latest has a
            // gate of its own; one that has closed needs none.
            inFlight.current = false;
            // null, not false, for a change shown on an answer that proved nothing (state §0.264): a form stays open only
            // for false.
            return maybe ? null : false;
        } finally { setSending(false); }
    };
    // Pipeline drag state
    const [dragPipelineIdx, setDragPipelineIdx] = useState(null);
    const [dragOverPipelineIdx, setDragOverPipelineIdx] = useState(null);
    // A rename: the pipeline it began on, by its id, and what is typed — kept on a refusal (state §0.375).
    const [renaming, setRenaming] = useState(null);   // { id, name, error, busy: its own save is out }
    // A move of one pipeline's open deals: { from, to, busy, error }.
    const [moving, setMoving] = useState(null);
    const [movedSaid, setMovedSaid] = useState('');
    // Pipeline kebab + delete state
    const [openPipelineKebab, setOpenPipelineKebab]     = useState(null); // pipeline id
    const [confirmDeletePipeline, setConfirmDeletePipeline] = useState(null); // pipeline id
    const [blockedDeletePipeline, setBlockedDeletePipeline] = useState(null); // { id, name, reason, open }
    // The ⋯ menu closes on a mousedown outside it (state §0.232; Jeff, 4 Nov: "Fix in its batch") — and on Escape, the one
    // on top only; so do the windows. A move out holds its window open until its answer.
    React.useEffect(() => {
        const key = openPipelineKebab !== null ? 'pl-' + openPipelineKebab : null;
        if (!key) return undefined;
        const onDown = (e) => { const root = e.target && e.target.closest ? e.target.closest('[data-menu-root]') : null; if (root && root.getAttribute('data-menu-root') === key) return; setOpenPipelineKebab(null); };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [openPipelineKebab]);
    const closeMove = () => setMoving(m => (m && m.busy ? m : null));
    useLocalLayer(openPipelineKebab !== null, { onClose: () => setOpenPipelineKebab(null) });
    useLocalLayer(!!blockedDeletePipeline, { onClose: () => setBlockedDeletePipeline(null) });
    useLocalLayer(!!confirmDeletePipeline, { onClose: () => setConfirmDeletePipeline(null) });
    useLocalLayer(!!moving, { onClose: closeMove, busy: !!moving?.busy });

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

    // Every pipeline uses the organization's stages (Jeff, 15 Dec, Q17: "A"; state §0.375): the stage list each pipeline kept,
    // and the team-to-pipeline rules, were read by nothing. What an org stored of them stays as stored, drawn nowhere. The
    // selected one's open deals by stage — one in a stage off the list too, or the rows would not add up to its count.
    const listed = orgStages(settings);
    const palette = stagePalette(openStagesOf(settings));
    const byStage = held(selected.id).byStage;
    const stageRows = [...listed, ...Object.keys(byStage).filter(s => !listed.includes(s))];
    const closeOf = { 'Closed Won': 'Won', 'Closed Lost': 'Lost' };

    // ── New pipeline ──────────────────────────────────────────
    const handleAddPipeline = async () => {
        if (!newName.trim()) { setNewErr('Pipeline name is required.'); return; }
        if (pipelines.some(p => nameKey(p.name) === nameKey(newName))) { setNewErr(pipelineNameTaken(newName.trim())); return; }
        const newPipeline = {
            // Its own id, never one made from its name: two names made one id, and a name of no a-z none.
            id:        'pl_' + crypto.randomUUID(),
            name:      newName.trim(),
            color:     PIPELINE_COLORS[pipelines.length % PIPELINE_COLORS.length],
            isDefault: newDefault,
        };
        const updated = [...stored, newPipeline];
        setSaving(true);
        const ok = await saveList(updated, 'Pipeline', newDefault ? newPipeline.id : defaultOne.id);
        setSaving(false);
        // Refused — still saving, or by the server — the form keeps what was typed and the selection stays, as
        // the calendar's Add does; the words above say why (state §0.228).
        if (ok === false) return;
        setSelectedId(newPipeline.id);
        setNewName(''); setNewDefault(false); setNewErr(''); setShowNewForm(false);
    };

    // Text typed and not saved: the leave guards ask about it (state §0.411).
    useTyped((showNewForm && !!newName.trim())
        || (!!renaming && !!renaming.name.trim() && renaming.name.trim() !== pipelines.find(p => p.id === renaming.id)?.name));

    // ── Rename pipeline ───────────────────────────────────────
    const handleRename = async () => {
        if (inFlight.current) return;   // Enter pressed twice, or while another change is saving: Save is held, so is this
        const name = renaming.name.trim(), one = pipelines.find(p => p.id === renaming.id);
        if (!one || name === one.name) { setRenaming(null); return; }
        // The server's own rule (pipelinesRefused), said before anything is sent.
        const refused = !name ? PIPELINE_NEEDS_NAME : pipelines.some(p => p.id !== one.id && nameKey(p.name) === nameKey(name)) ? pipelineNameTaken(name) : '';
        if (refused) { setRenaming({ ...renaming, error: refused }); return; }
        // The entry the page draws, alone: an old list may hold two of one id, and both given one name is refused.
        const at = stored.findIndex(p => p && p.id === one.id);
        setRenaming(r => ({ ...r, busy: true }));
        const ok = await saveList(stored.map((p, i) => (i === at ? { ...p, name } : p)), 'Pipeline rename');
        // Refused, the field keeps what was typed. A rename begun since, on this card or another, stays open either way.
        setRenaming(r => (r && r.busy ? (ok === false ? { ...r, busy: false } : null) : r));
    };

    // ── Move a pipeline's open deals to another ───────────────
    const askMove = (id) => { setOpenPipelineKebab(null); setBlockedDeletePipeline(null); setMovedSaid(''); setMoving({ from: id, to: pipelines.find(p => p.id !== id)?.id, busy: false, error: '' }); };
    const handleMove = async () => {
        if (moving.busy) return;
        const { from, to } = moving, askedOrg = requestOrg();
        const deals = openDealsIn(opportunities, pipelines, from, isOpenDeal);
        setMoving(m => ({ ...m, busy: true, error: '' }));
        const out = await moveDeals(bulk, deals, { from, to }, () => stillOrg(askedOrg));
        if (!stillOrg(askedOrg)) return;   // after an org switch its answer changes nothing (state §0.175)
        const moved = new Set(out.movedIds);
        setOpportunities(prev => prev.map(d => (moved.has(d.id) ? { ...d, pipelineId: to } : d)));
        // Any deal not known to have moved: the deals are read again, so the counts are the stored ones.
        if (moved.size < deals.length) loadOpportunities();
        const words = movedWords(out, deals.length, pipelines.find(p => p.id === to)?.name);
        if (out.error || out.left) { setMoving(m => (m ? { ...m, busy: false, error: words } : m)); return; }
        setMoving(null); setMovedSaid(words);
    };

    // ── Pipeline drag-to-reorder ─────────────────────────────
    const handlePipelineDrop = async (fromIdx, toIdx) => {
        if (fromIdx === null || fromIdx === toIdx) return;   // a drag that began outside the list moves nothing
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
            setBlockedDeletePipeline({ name: pipeline.name, reason: `This pipeline has ${open} open deal${open !== 1 ? 's' : ''}. Move them to another pipeline, or close them, before deleting.`, id: pipelineId, open });
            setOpenPipelineKebab(null);
            return;
        }
        setConfirmDeletePipeline(pipelineId);
        setOpenPipelineKebab(null);
    };

    const handleConfirmDeletePipeline = async () => {
        const gone = confirmDeletePipeline;
        setConfirmDeletePipeline(null);
        // Deleted, or perhaps (null — state §0.264): the selection moves off it; refused, it stays.
        if (await saveList(stored.filter(p => !p || p.id !== gone), 'Pipeline deletion') !== false && selectedId === gone) setSelectedId(null);
    };

    // ── Export JSON ───────────────────────────────────────────
    const handleExportJSON = () => {
        const exportData = {
            exportedAt: new Date().toISOString(),
            stages: listed,
            pipelines: pipelines.map(p => ({
                id: p.id, name: p.name, isDefault: p.id === defaultOne.id,
                openDeals: held(p.id).open, openRevenue: held(p.id).value, wonDeals: held(p.id).won, lostDeals: held(p.id).lost,
            })),
        };
        const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
        const url  = URL.createObjectURL(blob);
        const a    = document.createElement('a');
        a.href     = url;
        a.download = `accelerep-pipelines-${todayLocal()}.json`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <CategoryDetailChrome
            error={saveError}
            crumb="Pipelines" title="Pipelines"
            subtitle="The organization's pipelines, and what each holds"
            statusDetail={sending ? 'Saving…' : `${pipelines.length} pipeline${pipelines.length === 1 ? '' : 's'}`}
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
                        A new pipeline uses the organization's stages, set in Funnel stages.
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
                        <div style={{ display:'flex', gap:10 }}>
                            {blockedDeletePipeline.open > 0 && <button onClick={() => askMove(blockedDeletePipeline.id)} style={darkButton(false)}>Move its open deals…</button>}
                            <button onClick={() => setBlockedDeletePipeline(null)} style={blockedDeletePipeline.open > 0 ? plainButton : darkButton(false)}>Got it</button>
                        </div>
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

            {/* Move a pipeline's open deals */}
            {moving && (
                <div style={{ position:'fixed', inset:0, background:'rgba(42,38,34,0.5)', zIndex:500, display:'flex', alignItems:'center', justifyContent:'center' }}
                    onClick={closeMove}>
                    <div onClick={e => e.stopPropagation()} style={{ background:T.surface, borderRadius:T.r+4, padding:28, maxWidth:440, width:'90%', boxShadow:'0 8px 32px rgba(42,38,34,0.2)', fontFamily:T.sans }}>
                        <div style={{ fontSize:16, fontWeight:700, color:T.ink, marginBottom:8 }}>{`Move ${held(moving.from).open} open deal${held(moving.from).open === 1 ? '' : 's'} out of "${pipelines.find(p => p.id === moving.from)?.name}"`}</div>
                        <div style={{ fontSize:13, color:T.inkMid, lineHeight:1.6, marginBottom:14 }}>Each keeps its stage, its owner and its history. Deals already won or lost stay where they are.</div>
                        <label style={{ fontSize:12, fontWeight:600, color:T.inkMid, display:'block', marginBottom:4 }} htmlFor="move-to">Move them to</label>
                        <select id="move-to" value={moving.to} disabled={moving.busy} onChange={e => { const to = e.target.value; setMoving(m => ({ ...m, to })); }} style={{ ...fieldStyle, width:'100%', marginBottom:16, cursor:'pointer' }}>
                            {pipelines.filter(p => p.id !== moving.from).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                        {moving.error && <div role="alert" style={{ fontSize:12.5, color:T.danger, lineHeight:1.5, marginBottom:14 }}>{moving.error}</div>}
                        <div style={{ display:'flex', gap:10 }}>
                            <button onClick={handleMove} disabled={moving.busy || held(moving.from).open === 0} style={darkButton(moving.busy || held(moving.from).open === 0)}>{moving.busy ? 'Moving…' : 'Move deals'}</button>
                            <button onClick={closeMove} disabled={moving.busy} style={plainButton}>{moving.error ? 'Close' : 'Cancel'}</button>
                        </div>
                    </div>
                </div>
            )}

            {movedSaid && (
                <div style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 14px', marginBottom:14, background:'rgba(77,107,61,0.08)', border:`1px solid ${T.ok}`, borderRadius:T.r, color:T.ok, fontSize:12.5, fontFamily:T.sans }}>
                    <span style={{ flex:1 }}>{movedSaid}</span>
                    <button aria-label="Close" onClick={() => setMovedSaid('')} style={{ background:'none', border:'none', color:'inherit', cursor:'pointer', fontSize:14, lineHeight:1, padding:0 }}>✕</button>
                </div>
            )}

            <div style={{ display:'grid', gridTemplateColumns:'420px 1fr', gap:20 }}>
                {/* Left: pipeline list */}
                <div>
                    <CSectionCard title="Pipelines" description="Drag to reorder. An import's new deals, and a deal that names no pipeline here, go to the default one.">
                        {pipelines.map((p,i) => (
                            // The row reaches the next card: the 10 px between two refused a drop (state §0.375).
                            <div key={p.id} style={{ paddingBottom:10 }}
                                onDragOver={e => { if (dragPipelineIdx === null) return; e.preventDefault(); setDragOverPipelineIdx(i); }}
                                onDrop={e => { if (dragPipelineIdx === null) return; e.preventDefault(); handlePipelineDrop(dragPipelineIdx, i); setDragPipelineIdx(null); setDragOverPipelineIdx(null); }}>
                            <div
                                draggable={renaming?.id !== p.id}
                                onDragStart={e => { carryDrag(e, 'pipeline', p.id); setDragPipelineIdx(i); }}
                                onDragEnd={() => { setDragPipelineIdx(null); setDragOverPipelineIdx(null); }}
                                onClick={() => setSelectedId(p.id)}
                                style={{ padding:'14px 16px', border:`1.5px solid ${selected.id===p.id ? T.goldInk : dragOverPipelineIdx===i ? T.goldInk : T.border}`, background: selected.id===p.id ? 'rgba(200,185,154,0.1)' : dragOverPipelineIdx===i ? 'rgba(200,185,154,0.06)' : T.surface, borderRadius:T.r+2, cursor:'grab', transition:'all 120ms', opacity: dragPipelineIdx===i ? 0.5 : 1 }}>
                                <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                                    <SPDrag/>
                                    {renaming?.id === p.id ? (
                                        <span style={{ display:'flex', flexWrap:'wrap', gap:6, flex:1, minWidth:0 }} onClick={e => e.stopPropagation()}>
                                            <input autoFocus aria-label={`New name of ${p.name}`} value={renaming.name} readOnly={renaming.busy === true} onChange={e => setRenaming({ ...renaming, name: e.target.value, error: '' })}
                                                onKeyDown={e => { if (e.key === 'Enter') handleRename(); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) setRenaming(null); }}
                                                style={{ ...fieldStyle, flex:'1 1 140px', minWidth:0, fontWeight:600, borderColor: renaming.error ? T.danger : T.border }}/>
                                            <button onClick={handleRename} disabled={sending} style={darkButton(sending)}>Save</button>
                                            <button onClick={() => setRenaming(null)} style={plainButton}>Cancel</button>
                                            {renaming.error && <span role="alert" style={{ flexBasis:'100%', fontSize:11.5, color:T.danger, fontFamily:T.sans }}>{renaming.error}</span>}
                                        </span>
                                    ) : <div style={{ fontSize:14, fontWeight:700, color:T.ink, fontFamily:T.sans }}>{p.name}</div>}
                                    {renaming?.id !== p.id && p.id === defaultOne.id && <span style={{ fontSize:9.5, fontWeight:700, color:T.goldInk, background:'rgba(200,185,154,0.3)', padding:'2px 6px', borderRadius:2, letterSpacing:0.3, fontFamily:T.sans }}>DEFAULT</span>}
                                    {/* A rename takes the row: beside these its field had room for a few letters. */}
                                    {renaming?.id !== p.id && <>
                                    <div style={{ flex:1 }}/>
                                    <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{held(p.id).open} open · {money(held(p.id).value)}</span>
                                    </>}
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
                                                    View deals by stage
                                                </button>
                                                <button onClick={() => { setOpenPipelineKebab(null); setRenaming({ id: p.id, name: p.name, error: '' }); }}
                                                    style={{ display:'block', width:'100%', padding:'10px 14px', background:'none', border:'none', borderTop:`1px solid ${T.border}`, textAlign:'left', fontSize:13, color:T.ink, cursor:'pointer', fontFamily:T.sans }}
                                                    onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                                    onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                    Rename
                                                </button>
                                                {pipelines.length > 1 && held(p.id).open > 0 && (
                                                <button onClick={() => askMove(p.id)}
                                                    style={{ display:'block', width:'100%', padding:'10px 14px', background:'none', border:'none', borderTop:`1px solid ${T.border}`, textAlign:'left', fontSize:13, color:T.ink, cursor:'pointer', fontFamily:T.sans }}
                                                    onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                                    onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                    Move its open deals…
                                                </button>
                                                )}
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
                                {held(p.id).strays > 0 && (
                                    <div style={{ marginTop:8, fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>
                                        Including {held(p.id).strays} open deal{held(p.id).strays === 1 ? '' : 's'} that name{held(p.id).strays === 1 ? 's' : ''} a pipeline this organization does not have.
                                    </div>
                                )}
                            </div>
                            </div>
                        ))}
                    </CSectionCard>
                </div>

                {/* Right: the selected pipeline's open deals, by the organization's stages */}
                <div>
                    <CSectionCard
                        title={`${selected.name} — open deals by stage`}
                        description="Every pipeline uses the organization's stages. Add, rename or reorder them in Funnel stages."
                    >
                        <SPTable
                            columns={[
                                { key:'stage', label:'Stage',         w:'1.6fr' },
                                { key:'prob',  label:'Default prob.', w:'120px', align:'right' },
                                { key:'type',  label:'Type',          w:'70px' },
                                { key:'open',  label:'Open deals',    w:'90px', align:'right' },
                            ]}
                            rows={stageRows.map(s => ({
                                key: s,
                                stage: <span style={{ display:'inline-flex', alignItems:'center', gap:8 }}>
                                    <span style={{ width:8, height:8, borderRadius:'50%', background: palette[s] || T.border, flexShrink:0 }}/>
                                    <b style={{ fontFamily:T.sans }}>{s}</b>
                                    {!listed.includes(s) && <span style={{ fontSize:11, color:T.inkMuted }}>not in your stages</span>}
                                </span>,
                                prob: <span style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:12 }}>{weightOf(s) !== undefined ? `${weightOf(s)}%` : '—'}</span>,
                                type: <span style={{ fontSize:12, color:T.inkMid }}>{closeOf[s] || 'Open'}</span>,
                                open: <span style={{ color:T.inkMuted }}>{closeOf[s] ? '—' : (byStage[s] || 0)}</span>,
                            }))}
                        />
                    </CSectionCard>
                </div>
            </div>
        </CategoryDetailChrome>
    );
};
