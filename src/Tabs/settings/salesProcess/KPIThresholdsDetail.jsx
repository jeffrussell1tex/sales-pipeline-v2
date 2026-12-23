// settings/salesProcess/KPIThresholdsDetail.jsx
import React, { useState, useEffect } from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { useRegisterSave } from '../shared/useRegisterSave.js';
import { useTyped } from '../shared/useTyped.js';
import { dbFetch } from '../../../utils/storage';
import { T } from '../shared/tokens.js';
import { putSettings, settingsSaid, keptAfterCancel } from '../shared/saveSettings.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { CSectionCard } from '../shared/form.jsx';
import HeldSelect from '../../../components/ui/HeldSelect.jsx';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';
import { kpiRowRefused, kpiThresholdsRefused } from '../../../utils/settingsNumbers.js';
import { plural } from '../../../utils/plural.js';

const DEFAULT_KPI_THRESHOLDS = [
    { k:'Quota attainment',     unit:'%',  good:100, ok:80,  poor:60,  reverse:false },
    { k:'Win rate',             unit:'%',  good:30,  ok:22,  poor:15,  reverse:false },
    { k:'Avg deal size',        unit:'$k', good:50,  ok:35,  poor:25,  reverse:false },
    { k:'Sales cycle length',   unit:'d',  good:35,  ok:50,  poor:70,  reverse:true },
    { k:'Activities per deal',  unit:'count', good:10,  ok:6,   poor:3,   reverse:false },
    { k:'Opportunity pipeline', unit:'$M', good:4,   ok:2.5, poor:1.5, reverse:false },
];

const BLANK_KPI = { k:'', unit:'%', good:80, ok:60, poor:40, reverse:false, custom:true };

export const KPIThresholdsDetail = ({ settings, setSettings, onBack, setSettingsDirty, settingsSaveRef }) => {
    const saved = settings?.kpiThresholds?.length ? settings.kpiThresholds : DEFAULT_KPI_THRESHOLDS;
    const [rows, setRows]     = useState(() => JSON.parse(JSON.stringify(saved)));
    const [dirty, setDirty]   = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [errors, setErrors] = useState({});
    // The panel's own refusal goes once its rows change (state §0.409): typed, reset, removed or cancelled. The server's words,
    // or that a save may have landed, stay.
    const refusedHere = React.useRef(null);
    const refuse = (msg) => { refusedHere.current = msg; setSaveError(msg); return new Error(msg); };
    useEffect(() => { setSaveError(p => (p === refusedHere.current ? '' : p)); }, [rows]);
    // Kebab menu state
    const [openKPI, setOpenKPI]       = useState(null); // index
    const [editingUnit, setEditingUnit] = useState(null); // index — inline unit editor
    // The ⋯ menu closes on a mousedown outside it — it closed only by its own button or an item (state §0.232) — and on
    // Escape, the one on top only.
    React.useEffect(() => {
        if (openKPI === null) return undefined;
        const onDown = (e) => { const root = e.target && e.target.closest ? e.target.closest('[data-menu-root]') : null; if (root && root.getAttribute('data-menu-root') === 'kpi-' + openKPI) return; setOpenKPI(null); };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [openKPI]);
    useLocalLayer(openKPI !== null, { onClose: () => setOpenKPI(null) });
    // Add KPI form state
    const [showAdd, setShowAdd]   = useState(false);
    const [newKPI, setNewKPI]     = useState(BLANK_KPI);
    const [addErr, setAddErr]     = useState('');
    // Text typed and not added: no save sends it, so the leave guards ask about it (state §0.411).
    useTyped(showAdd && ['k', 'good', 'ok', 'poor'].some(k => String(newKPI[k]).trim() !== String(BLANK_KPI[k])));

    // The server's own rule (state §0.409): a blank threshold is refused, and a row saved as it stands is never asked again.
    const validate = (row) => kpiRowRefused(row, settings?.kpiThresholds);

    const update = (i, field, val) => {
        const n = parseFloat(val);
        const updated = rows.map((r,ri) => ri===i ? { ...r, [field]: isNaN(n) ? val : n } : r);
        setRows(updated);
        setDirty(true);
        setErrors(prev => {
            const next = { ...prev };
            const err = validate(updated[i]);
            if (err) next[i] = err; else delete next[i];
            return next;
        });
    };

    const hasErrors = Object.keys(errors).length > 0;

    // The saved values back, their tokens and an empty form with them (state §0.411).
    const handleCancel = () => {
        setRows(JSON.parse(JSON.stringify(saved))); setDirty(false); setErrors({}); setSaveError(keptAfterCancel); reopen();
        setShowAdd(false); setNewKPI(BLANK_KPI); setAddErr('');
    };
    // The tokens as this panel opened (state §0.226): its save sends them, a landed save merges what it answered, and a
    // save refused because another landed first remounts the panel on the latest (J-B5).
    const { opened, landed, reopen, panelStale, once } = usePanelRevs(settings, setSettings);
    const handleSave = once(async () => {
        if (hasErrors) {
            // Thrown, not returned (state §0.170): the leave guard's "Save and
            // continue" runs this too, and a return let it move on, the edits lost.
            throw refuse('Fix the highlighted thresholds before saving.');
        }
        // Every row, as the server asks them (state §0.409): a duplicate of a bad one was never asked.
        const refused = kpiThresholdsRefused(rows, settings?.kpiThresholds)?.error;
        if (refused) throw refuse(refused);
        setSaving(true);
        try {
            const answer = await putSettings({ kpiThresholds: rows }, opened);
            // The app's copy follows the save (state §0.170): set before it, a refused save showed anyway.
            setSettings(prev => ({ ...prev, kpiThresholds: rows }));
            landed(answer);
            setSaveError('');
            setDirty(false);
        } catch (e) {
            // Another save landed first (state §0.226): AdminView takes the latest and remounts this panel, its words above
            // it. Unread, the server's words below and the draft kept.
            if (e.stale && await panelStale(e)) throw e;
            // Keep the panel dirty: the change was not saved, or may not have been (an answer that proved nothing, said as
            // maybe — state §0.264); clearing the
            // flag here is what made a 403 look like success.
            setSaveError(settingsSaid(e));
            // Clear the spinner BEFORE rethrowing — the `setSaving(false)` after
            // this try/catch is skipped by the throw, and the panel would sit on
            // "Saving…" for the rest of the session.
            setSaving(false);
            // Rethrow so the navigation guard knows the save failed. The panel
            // already keeps itself dirty and shows the error; without this the
            // guard's `await save()` resolves and it navigates away.
            throw e;
        }
        setSaving(false);
    });
    // Sync dirty state to app-level nav guard
    React.useEffect(() => { if (setSettingsDirty) setSettingsDirty(dirty); return () => { if (setSettingsDirty) setSettingsDirty(false); }; }, [dirty]);
    useRegisterSave(settingsSaveRef, dirty, handleSave);

    // ── Kebab actions ─────────────────────────────────────────
    const handleResetToDefault = (i) => {
        const def = DEFAULT_KPI_THRESHOLDS.find(d => d.k === rows[i].k);
        if (!def) return;
        const updated = rows.map((r,ri) => ri===i ? { ...def } : r);
        setRows(updated); setDirty(true); setOpenKPI(null);
        setErrors(prev => { const next = {...prev}; delete next[i]; return next; });
    };

    const handleToggleHidden = (i) => {
        const updated = rows.map((r,ri) => ri===i ? { ...r, hidden: !r.hidden } : r);
        setRows(updated); setDirty(true); setOpenKPI(null);
    };

    const handleDuplicate = (i) => {
        const clone = { ...rows[i], k: rows[i].k + ' (copy)', custom: true };
        setRows(prev => [...prev, clone]); setDirty(true); setOpenKPI(null);
    };

    const handleRemove = (i) => {
        setRows(prev => prev.filter((_,ri) => ri !== i));
        setErrors(prev => {
            const next = {};
            Object.entries(prev).forEach(([k,v]) => { const ki = parseInt(k); if (ki < i) next[ki] = v; else if (ki > i) next[ki-1] = v; });
            return next;
        });
        setDirty(true); setOpenKPI(null);
    };

    // ── Add KPI ───────────────────────────────────────────────
    const handleAddKPI = () => {
        if (!newKPI.k.trim()) { setAddErr('KPI name is required.'); return; }
        if (rows.some(r => r.k.toLowerCase() === newKPI.k.trim().toLowerCase())) { setAddErr('A KPI with that name already exists.'); return; }
        const err = validate(newKPI);
        if (err) { setAddErr(err); return; }
        setRows(prev => [...prev, { ...newKPI, k: newKPI.k.trim() }]);
        setNewKPI(BLANK_KPI);
        setAddErr(''); setShowAdd(false); setDirty(true);
    };

    const numInp = (i, field, color) => (
        <input type="number" value={rows[i][field]} onChange={e => update(i, field, e.target.value)}
            style={{ width:64, padding:'4px 6px', fontSize:12, border:`1px solid ${errors[i] ? T.danger : T.border}`, borderRadius:T.r, background:T.surface, color, fontFamily:'ui-monospace,Menlo,monospace', textAlign:'right' }}/>
    );

    const UNITS = ['%', '$k', '$M', 'd', 'h', 'count', '$'];
    const inpSt = { padding:'6px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, color:T.ink, fontFamily:T.sans, outline:'none', background:T.surface, boxSizing:'border-box' };

    return (
        <CategoryDetailChrome error={saveError}
            crumb="KPI thresholds" title="KPI thresholds"
            subtitle="Good, ok and poor targets for your KPIs, kept for reference"
            statusDetail={plural(rows.length, 'KPI')}
            onBack={onBack} dirty={dirty && !hasErrors} onCancel={handleCancel}
            primaryAction={handleSave} primaryLabel={saving ? 'Saving…' : 'Save changes'} saving={saving}
            disablePrimary={!dirty || hasErrors || saving}
        >
            <div style={{ display:'grid', gridTemplateColumns:'1fr 360px', gap:20 }}>
                <div>
                    <CSectionCard
                        title="Core KPIs"
                        description="Your targets for each KPI, kept here for reference. Home, Sales Manager and Reports use their own colors and do not read these yet."
                        headAction={
                            <button onClick={() => { setShowAdd(v => !v); setAddErr(''); }}
                                style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'5px 11px', background: showAdd ? T.surface2 : 'transparent', border:`1px solid ${T.border}`, color:T.ink, fontSize:12, fontWeight:500, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>
                                + New KPI
                            </button>
                        }
                    >
                        {/* Add KPI inline form */}
                        {showAdd && (
                            <div style={{ padding:'12px 14px', background:T.surface2, border:`1px solid ${T.borderStrong}`, borderRadius:T.r+1, marginBottom:14 }}>
                                <div style={{ fontSize:12.5, fontWeight:700, color:T.ink, marginBottom:10, fontFamily:T.sans }}>New KPI</div>
                                <div style={{ display:'grid', gridTemplateColumns:'1fr 80px 90px 90px 90px auto auto', gap:8, alignItems:'flex-end' }}>
                                    <div>
                                        <label style={{ fontSize:10.5, fontWeight:600, color:T.inkMid, display:'block', marginBottom:3, fontFamily:T.sans }}>Name</label>
                                        <input value={newKPI.k} onChange={e => { setNewKPI(p => ({ ...p, k:e.target.value })); setAddErr(''); }}
                                            placeholder="e.g. Emails per deal"
                                            style={{ ...inpSt, width:'100%' }}
                                            onKeyDown={e => { if (e.key==='Enter') handleAddKPI(); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) { setShowAdd(false); setAddErr(''); } }}/>
                                    </div>
                                    <div>
                                        <label style={{ fontSize:10.5, fontWeight:600, color:T.inkMid, display:'block', marginBottom:3, fontFamily:T.sans }}>Unit</label>
                                        <select value={newKPI.unit} onChange={e => setNewKPI(p => ({ ...p, unit:e.target.value }))}
                                            style={{ ...inpSt, width:'100%', appearance:'none', cursor:'pointer' }}>
                                            {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                                        </select>
                                    </div>
                                    {[['Poor', 'poor', T.danger], ['Ok', 'ok', T.warn], ['Good', 'good', T.ok]].map(([lbl, field, color]) => (
                                        <div key={field}>
                                            <label style={{ fontSize:10.5, fontWeight:600, color, display:'block', marginBottom:3, fontFamily:T.sans }}>{lbl}</label>
                                            <input type="number" value={newKPI[field]}
                                                onChange={e => { setNewKPI(p => ({ ...p, [field]: parseFloat(e.target.value)||0 })); setAddErr(''); }}
                                                style={{ ...inpSt, width:'100%', fontFamily:'ui-monospace,Menlo,monospace', color, textAlign:'right' }}/>
                                        </div>
                                    ))}
                                    <button onClick={handleAddKPI}
                                        style={{ padding:'6px 14px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>Add</button>
                                    <button onClick={() => { setShowAdd(false); setAddErr(''); }}
                                        style={{ padding:'6px 10px', background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, cursor:'pointer', fontFamily:T.sans }}>Cancel</button>
                                </div>
                                <div style={{ display:'flex', alignItems:'center', gap:8, marginTop:8 }}>
                                    <input type="checkbox" id="reverse-chk" checked={newKPI.reverse} onChange={e => { setNewKPI(p => ({ ...p, reverse:e.target.checked })); setAddErr(''); }} style={{ cursor:'pointer' }}/>
                                    <label htmlFor="reverse-chk" style={{ fontSize:12, color:T.inkMid, cursor:'pointer', fontFamily:T.sans }}>Lower is better (e.g. cycle length, churn rate)</label>
                                </div>
                                {addErr && <div style={{ fontSize:11.5, color:T.danger, marginTop:6, fontFamily:T.sans }}>{addErr}</div>}
                            </div>
                        )}

                        {/* KPI table — native div so each row can have relative positioning for the popover */}
                        <div style={{ border:`1px solid ${T.border}`, borderRadius:T.r+2, overflow:'hidden' }}>
                            {/* Header */}
                            <div style={{ display:'grid', gridTemplateColumns:'1.6fr 110px 110px 110px 28px', padding:'9px 14px', borderBottom:`1px solid ${T.border}`, background:T.surface2, gap:10 }}>
                                {['KPI','Poor','Ok','Good',''].map((h,i) => (
                                    <div key={i} style={{ fontSize:10.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.6, textTransform:'uppercase', textAlign: i>0&&i<4 ? 'right' : 'left', fontFamily:T.sans }}>{h}</div>
                                ))}
                            </div>

                            {rows.map((k,i) => (
                                <div key={i} style={{ display:'grid', gridTemplateColumns:'1.6fr 110px 110px 110px 28px', padding:'12px 14px', gap:10, borderBottom: i<rows.length-1 ? `1px solid ${T.border}` : 'none', alignItems:'center', background: k.hidden ? 'rgba(138,131,120,0.06)' : T.surface, position:'relative', opacity: k.hidden ? 0.6 : 1 }}>
                                    {/* Name cell */}
                                    <div>
                                        <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                                            <b style={{ fontFamily:T.sans, color:T.ink }}>{k.k}</b>
                                            {k.custom && <span style={{ fontSize:9, fontWeight:700, color:T.goldInk, background:'rgba(200,185,154,0.25)', padding:'1px 5px', borderRadius:2, letterSpacing:0.4, fontFamily:T.sans }}>CUSTOM</span>}
                                            {k.hidden && <span style={{ fontSize:9, fontWeight:700, color:T.inkMuted, background:T.surface2, padding:'1px 5px', borderRadius:2, letterSpacing:0.4, fontFamily:T.sans }}>HIDDEN</span>}
                                        </div>
                                        {editingUnit === i ? (
                                            // Closed once the focus leaves the editor (state §0.443): on the select's own blur, a press on "Lower is
                                            // better" took the box away before the click reached it. That press moves no focus, so a browser
                                            // that gives a pressed checkbox none keeps the editor too.
                                            <div onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setEditingUnit(null); }} style={{ display:'flex', alignItems:'center', gap:5, marginTop:3 }}>
                                                <span style={{ fontSize:10.5, color:T.inkMuted, fontFamily:T.sans }}>Unit:</span>
                                                <HeldSelect value={k.unit || 'count'} held="not a KPI unit" onChange={e => { update(i,'unit',e.target.value); }}
                                                    autoFocus style={{ fontSize:11, padding:'2px 6px', border:`1px solid ${T.border}`, borderRadius:T.r, background:T.surface, color:T.ink, fontFamily:T.sans, cursor:'pointer' }}>
                                                    {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
                                                </HeldSelect>
                                                <label onMouseDown={e => e.preventDefault()} style={{ display:'inline-flex', alignItems:'center', gap:5, fontSize:10.5, color:T.inkMuted, cursor:'pointer', fontFamily:T.sans }}>
                                                    <input type="checkbox" checked={k.reverse||false} onChange={e => update(i,'reverse',e.target.checked)} style={{ cursor:'pointer' }}/>
                                                    Lower is better
                                                </label>
                                            </div>
                                        ) : (
                                            <div style={{ fontSize:10.5, color:T.inkMuted, marginTop:2, fontFamily:T.sans }}>
                                                Unit: {k.unit||'count'}{k.reverse ? ' · lower is better':''}
                                            </div>
                                        )}
                                        {errors[i] && <div style={{ fontSize:10.5, color:T.danger, marginTop:3, fontFamily:T.sans }}>⚠ {errors[i]}</div>}
                                    </div>
                                    {/* Threshold inputs */}
                                    <div style={{ textAlign:'right' }}>{numInp(i,'poor',T.danger)}</div>
                                    <div style={{ textAlign:'right' }}>{numInp(i,'ok',  T.warn)}</div>
                                    <div style={{ textAlign:'right' }}>{numInp(i,'good',T.ok)}</div>
                                    {/* Kebab */}
                                    <div style={{ position:'relative' }} data-menu-root={'kpi-' + i}>
                                        <button onClick={e => { e.stopPropagation(); setOpenKPI(openKPI===i ? null : i); setEditingUnit(null); }}
                                            style={{ background:'none', border:'none', cursor:'pointer', color:T.inkMuted, fontSize:16, padding:0, lineHeight:1 }}>⋯</button>
                                        {openKPI === i && (
                                            <div onClick={e => e.stopPropagation()}
                                                style={{ position:'absolute', right:0, top:'100%', zIndex:300, background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+2, boxShadow:'0 4px 16px rgba(42,38,34,0.12)', minWidth:200, overflow:'hidden' }}>
                                                {[
                                                    { label:'Edit unit & format', action: () => { setEditingUnit(i); setOpenKPI(null); } },
                                                    { label: k.hidden ? 'Unhide' : 'Hide', note: k.hidden ? '' : 'Dims it on this page', action: () => handleToggleHidden(i) },
                                                    { label:'Duplicate', action: () => handleDuplicate(i) },
                                                    ...(!k.custom ? [{ label:'Reset to default', action: () => handleResetToDefault(i) }] : []),
                                                    ...(k.custom ? [{ label:'Remove', action: () => handleRemove(i), danger: true }] : []),
                                                ].map((item, mi) => (
                                                    <button key={mi} onClick={item.action}
                                                        style={{ display:'block', width:'100%', padding:'9px 14px', background:'none', border:'none', borderTop: mi>0 ? `1px solid ${T.border}` : 'none', textAlign:'left', fontSize:13, color: item.danger ? T.danger : T.ink, cursor:'pointer', fontFamily:T.sans }}
                                                        onMouseEnter={e => e.currentTarget.style.background = item.danger ? 'rgba(156,58,46,0.06)' : T.surface2}
                                                        onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                        <div>{item.label}</div>
                                                        {item.note && <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>{item.note}</div>}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </CSectionCard>
                </div>

                {/* Right: the colors, and why Save is held */}
                <div>
                    <div style={{ position:'sticky', top:20 }}>
                        <CSectionCard title="Color palette" description="The app’s own colors for good, ok and poor. They are fixed.">
                            {[{ k:'Good', c:T.ok },{ k:'Ok', c:T.warn },{ k:'Poor', c:T.danger }].map((s,i) => (
                                <div key={s.k} style={{ padding:'8px 0', borderBottom: i<2 ? `1px solid ${T.border}` : 'none', display:'flex', alignItems:'center', gap:12 }}>
                                    <div style={{ width:20, height:20, background:s.c, borderRadius:T.r, flexShrink:0 }}/>
                                    <div style={{ fontSize:13, fontWeight:700, color:T.ink, fontFamily:T.sans }}>{s.k}</div>
                                </div>
                            ))}
                        </CSectionCard>
                        {hasErrors && (
                            <div style={{ padding:'12px 14px', background:'rgba(156,58,46,0.08)', border:`1px solid rgba(156,58,46,0.25)`, borderRadius:T.r+2, marginTop:10, fontSize:12.5, color:T.danger, fontFamily:T.sans, fontWeight:600 }}>
                                ⚠ Fix threshold errors before saving.
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </CategoryDetailChrome>
    );
};
