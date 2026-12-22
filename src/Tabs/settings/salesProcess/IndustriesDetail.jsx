// settings/salesProcess/IndustriesDetail.jsx
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { useRegisterSave } from '../shared/useRegisterSave.js';
import { useTyped } from '../shared/useTyped.js';
import { createPortal } from 'react-dom';
import { dbFetch } from '../../../utils/storage';
import { T } from '../shared/tokens.js';
import { putSettings, settingsSaid, keptAfterCancel } from '../shared/saveSettings.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { CSectionCard } from '../shared/form.jsx';
import { SPDrag } from './shared.jsx';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';
import { useApp } from '../../../AppContext';
import { plural } from '../../../utils/plural.js';
import { unarchived } from '../../../utils/pickLink.js';
import { industryIndex, industryTextOf, industryGroup, accountsWords } from '../../../utils/accountGroups.js';   // the count and the list, one rule (state §0.414)
import { fitWithTail, COLUMN_MAX } from '../../../utils/columnFit.js';

// The defaults carried a typed `n` per industry (118, 74, 62…) that nothing
// rendered — the Distribution card counts the org's own accounts — but every
// Save deep-copied it into settings.industries. Gone since state §0.89; the
// clone below strips it from a taxonomy an org saved earlier.
const cloneIndustries = (list) => list.map(({ n, ...ind }) => ({ ...ind, subs: [...(ind.subs || [])] }));

const DEFAULT_INDUSTRIES = [
    { k:'Technology',          subs:['SaaS','Hardware','IT services','Cybersecurity','Fintech'] },
    { k:'Manufacturing',       subs:['Industrial','Consumer goods','Automotive','Aerospace'] },
    { k:'Healthcare',          subs:['Providers','Payers','Pharma','Medical devices'] },
    { k:'Financial services',  subs:['Banking','Insurance','Asset mgmt','Capital markets'] },
    { k:'Retail & CPG',        subs:['Apparel','Grocery','E-comm','Luxury'] },
    { k:'Professional services',subs:['Consulting','Legal','Accounting'] },
    { k:'Logistics',           subs:['Freight','Warehousing','Last-mile'] },
    { k:'Energy',              subs:['Oil & gas','Utilities','Renewables'] },
    { k:'Education',           subs:['K-12','Higher ed','EdTech'] },
    { k:'Government',          subs:['Federal','State & local','Defense'] },
    { k:'Real estate',         subs:['Commercial','Residential','PropTech'] },
    { k:'Media & entertainment',subs:['Publishing','Streaming','Gaming'] },
    { k:'Agriculture',         subs:['Farming','AgTech'] },
    { k:'Non-profit',          subs:['Foundations','NGOs'] },
];

export const IndustriesDetail = ({ settings, setSettings, onBack, setActiveTab, setSettingsDirty, settingsSaveRef }) => {
    const saved = settings?.industries?.length ? settings.industries : DEFAULT_INDUSTRIES;
    const [industries, setIndustries] = useState(() => cloneIndustries(saved));
    const [dirty, setDirty]     = useState(false);
    const [saving, setSaving]   = useState(false);
    const [saveError, setSaveError] = useState('');
    const [expanded, setExpanded] = useState({});
    const [addingSubTo, setAddingSubTo] = useState(null);
    const [newSub, setNewSub]   = useState('');
    const [showAddInd, setShowAddInd] = useState(false);
    const [newInd, setNewInd]   = useState('');
    const [dragIdx, setDragIdx] = useState(null);
    const [overIdx, setOverIdx] = useState(null);
    const [openIndKebab, setOpenIndKebab]     = useState(null); // industry key

    // The saved values back, their tokens and an empty form with them (state §0.411).
    const handleCancel = () => {
        setIndustries(cloneIndustries(saved)); setDirty(false); setSaveError(keptAfterCancel); reopen();
        setShowAddInd(false); setNewInd(''); setAddingSubTo(null); setNewSub(''); setRenamingInd(null); setRenameIndVal('');
    };
    // The tokens as this panel opened (state §0.226): its save sends them, a landed save merges what it answered, and a
    // save refused because another landed first remounts the panel on the latest (J-B5).
    const { opened, landed, reopen, panelStale, once } = usePanelRevs(settings, setSettings);
    const handleSave = once(async () => {
        setSaving(true); setOpenIndKebab(null);   // drawn on the page, outside what is held (state §0.411)
        try {
            const answer = await putSettings({ industries }, opened);
            // The app's copy follows the save (state §0.170): set before it, a refused save showed anyway.
            setSettings(prev => ({ ...prev, industries }));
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
            // Clear the spinner, then rethrow: the leave guard's "Save and
            // continue" runs this too, and only a throw keeps it from moving on.
            setSaving(false);
            throw e;
        }
        setSaving(false);
    });
    // Hand the leave guard this panel's unsaved state and its save (state §0.170).
    React.useEffect(() => { if (setSettingsDirty) setSettingsDirty(dirty); return () => { if (setSettingsDirty) setSettingsDirty(false); }; }, [dirty]);
    useRegisterSave(settingsSaveRef, dirty, handleSave);

    // Industry kebab state
    const [kebabPos, setKebabPos]             = useState(null);
    const kebabMenuRef = useRef(null);
    const [renamingInd,  setRenamingInd]      = useState(null); // industry key
    const [renameIndVal, setRenameIndVal]     = useState('');
    // Text typed and not added: no save sends it, so the leave guards ask about it (state §0.411).
    useTyped((showAddInd && !!newInd.trim()) || (!!addingSubTo && !!newSub.trim()) || (!!renamingInd && !!renameIndVal.trim() && renameIndVal.trim() !== renamingInd));

    // Close kebab on click-outside, scroll or resize — but not on an event inside it (its own scrollbar).
    // A resize's target is the window, which `contains` refuses: the node check comes first (state §0.212).
    React.useEffect(() => {
        if (openIndKebab === null) return;
        const handler = (e) => {
            if (kebabMenuRef.current && e && e.target instanceof Node && kebabMenuRef.current.contains(e.target)) return;
            setOpenIndKebab(null);
        };
        document.addEventListener('click', handler);
        window.addEventListener('scroll', handler, true);
        window.addEventListener('resize', handler);
        return () => {
            document.removeEventListener('click', handler);
            window.removeEventListener('scroll', handler, true);
            window.removeEventListener('resize', handler);
        };
    }, [openIndKebab]);
    // A popover in the one Escape order (state §0.232), portaled at its place's 12000 (it was 1000).
    useLocalLayer(openIndKebab !== null && !!kebabPos, { onClose: () => setOpenIndKebab(null), place: 'tabPopover' });

    const addSub = (indKey) => {
        if (!newSub.trim()) return;
        setIndustries(prev => prev.map(ind => ind.k === indKey ? { ...ind, subs: [...ind.subs, newSub.trim()] } : ind));
        setNewSub(''); setAddingSubTo(null); setDirty(true);
    };
    const removeSub = (indKey, sub) => {
        setIndustries(prev => prev.map(ind => ind.k === indKey ? { ...ind, subs: ind.subs.filter(s => s !== sub) } : ind));
        setDirty(true);
    };
    const addIndustry = () => {
        if (!newInd.trim()) return;
        setIndustries(prev => [...prev, { k: newInd.trim(), subs:[] }]);
        setNewInd(''); setShowAddInd(false); setDirty(true);
    };

    // Kebab actions
    const handleRenameInd = (indKey) => {
        if (!renameIndVal.trim() || renameIndVal.trim() === indKey) { setRenamingInd(null); return; }
        setIndustries(prev => prev.map(ind => ind.k === indKey ? { ...ind, k: renameIndVal.trim() } : ind));
        setRenamingInd(null); setRenameIndVal(''); setDirty(true);
    };
    const handleDuplicateInd = (ind) => {
        const clone = { ...ind, k: fitWithTail(ind.k, ' (copy)', COLUMN_MAX['accounts.industry']) };   // fits the column its copies go to (state §0.335)
        setIndustries(prev => [...prev, clone]); setDirty(true); setOpenIndKebab(null);
    };
    const handleInsertAbove = (i) => {
        const blank = { k: 'New industry', subs: [] };
        setIndustries(prev => { const next = [...prev]; next.splice(i, 0, blank); return next; });
        setDirty(true); setOpenIndKebab(null);
    };
    const handleInsertBelow = (i) => {
        const blank = { k: 'New industry', subs: [] };
        setIndustries(prev => { const next = [...prev]; next.splice(i + 1, 0, blank); return next; });
        setDirty(true); setOpenIndKebab(null);
    };
    const handleToggleHidden = (indKey) => {
        setIndustries(prev => prev.map(ind => ind.k === indKey ? { ...ind, hidden: !ind.hidden } : ind));
        setDirty(true); setOpenIndKebab(null);
    };
    const handleDeleteInd = (indKey) => {
        setIndustries(prev => prev.filter(ind => ind.k !== indKey));
        setDirty(true); setOpenIndKebab(null);
    };

    const moveIndustry = (from, to) => {
        if (from === null || to === null || from === to || from < 0 || to < 0) return;
        setIndustries(prev => {
            const next = [...prev];
            const [m] = next.splice(from, 1);
            next.splice(to, 0, m);
            return next;
        });
        setDirty(true);
    };

    const { accounts = [] } = useApp();
    // The live accounts (state §0.210): one merged into another is counted nowhere, as no list shows it.
    const live = useMemo(() => unarchived(accounts), [accounts]);
    const counts = useMemo(() => {
        const index = industryIndex(industries), c = {};
        for (const a of live) {
            if (a.parentAccountId) continue;
            const name = index.get(industryTextOf(a));
            if (name) c[name] = (c[name] || 0) + 1;
        }
        return c;
    }, [live, industries]);
    const topLevelCount = live.filter(a => !a.parentAccountId).length;
    const totalAccounts = topLevelCount || 1;
    const categorized = Object.values(counts).reduce((a, n) => a + n, 0);
    const distItems = [...industries].map(ind => ({ k: ind.k, n: counts[ind.k] || 0 })).sort((a, b) => b.n - a.n);
    const totalSubs = industries.reduce((a,i) => a+i.subs.length, 0);

    return (
        <CategoryDetailChrome error={saveError}
            crumb="Industries" title="Industries"
            subtitle="Primary and sub-industry taxonomy"
            statusDetail={`${plural(industries.length, 'industry')} · ${plural(totalSubs, 'sub-type')}`}
            onBack={onBack} dirty={dirty} onCancel={handleCancel}
            primaryAction={handleSave} primaryLabel={saving ? 'Saving…' : 'Save changes'} saving={saving}
            rightActions={
                <div style={{ display:'flex', gap:8 }}>
                    <button onClick={() => setShowAddInd(true)} style={{ padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>+ New industry</button>
                    <button onClick={handleCancel} disabled={!dirty} style={{ padding:'7px 14px', background:T.surface, color: dirty ? T.ink : T.inkMuted, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor: dirty ? 'pointer' : 'default', fontFamily:T.sans }}>Cancel</button>
                    <button onClick={handleSave} disabled={!dirty || saving} style={{ padding:'7px 14px', background: dirty ? T.ink : T.borderStrong, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor: dirty && !saving ? 'pointer' : 'default', fontFamily:T.sans }}>{saving ? 'Saving…' : 'Save changes'}</button>
                </div>
            }
        >
            <div style={{ display:'grid', gridTemplateColumns:'1fr 340px', gap:20 }}>
                {/* Left */}
                <div>
                    <CSectionCard title="Industry taxonomy" description={`Primary industries are suggested as an account’s Industry is typed; none is required. An account that holds a sub-industry counts under its primary.${settings?.industries?.length ? '' : ' These are examples until you save a list of your own; until then an account is offered the app’s own list.'}`}>
                        {/* Add industry form */}
                        {showAddInd && (
                            <div style={{ display:'flex', gap:8, marginBottom:12 }}>
                                <input value={newInd} onChange={e => setNewInd(e.target.value)} placeholder="Industry name…" autoFocus
                                    onKeyDown={e => { if (e.key==='Enter') addIndustry(); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) { setShowAddInd(false); setNewInd(''); } }}
                                    style={{ flex:1, padding:'6px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, color:T.ink, fontFamily:T.sans, outline:'none' }}/>
                                <button onClick={addIndustry} style={{ padding:'6px 14px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>Add</button>
                                <button onClick={() => { setShowAddInd(false); setNewInd(''); }} style={{ padding:'6px 10px', background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, cursor:'pointer', fontFamily:T.sans }}>Cancel</button>
                            </div>
                        )}

                        <div style={{ border:`1px solid ${T.border}`, borderRadius:T.r+2, background:T.surface, overflow:'hidden' }}>
                            {industries.map((ind,i) => {
                                const isExp = expanded[ind.k];
                                return (
                                    <div key={ind.k} onDragOver={e => { if (dragIdx !== null) { e.preventDefault(); setOverIdx(i); } }} onDrop={e => { e.preventDefault(); moveIndustry(dragIdx, i); setDragIdx(null); setOverIdx(null); }} style={{ borderBottom: i<industries.length-1 ? `1px solid ${T.border}` : 'none', opacity: dragIdx===i ? 0.4 : 1, boxShadow: (overIdx===i && dragIdx!==null && dragIdx!==i) ? `inset 0 2px 0 ${T.goldInk}` : 'none', transition:'box-shadow 80ms, opacity 80ms' }}>
                                        {/* Row header */}
                                        <div style={{ padding:'10px 14px', display:'flex', alignItems:'center', gap:10, opacity: ind.hidden ? 0.5 : 1 }}>
                                            <span draggable onDragStart={e => { setDragIdx(i); e.dataTransfer.effectAllowed='move'; try { e.dataTransfer.setData('text/plain', String(i)); } catch(_) {} }} onDragEnd={() => { setDragIdx(null); setOverIdx(null); }} style={{ cursor:'grab', display:'inline-flex', alignItems:'center' }}><SPDrag/></span>
                                            <span onClick={() => setExpanded(p => ({ ...p, [ind.k]: !isExp }))}
                                                style={{ fontSize:11, color:T.inkMuted, cursor:'pointer', transform: isExp ? 'rotate(0deg)' : 'rotate(-90deg)', display:'inline-block', transition:'transform 120ms', userSelect:'none' }}>▾</span>

                                            {/* Industry name — inline rename or display */}
                                            {renamingInd === ind.k ? (
                                                <input autoFocus value={renameIndVal}
                                                    onChange={e => setRenameIndVal(e.target.value)}
                                                    onKeyDown={e => { if (e.key==='Enter') handleRenameInd(ind.k); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) { setRenamingInd(null); setRenameIndVal(''); } }}
                                                    onBlur={() => handleRenameInd(ind.k)}
                                                    style={{ flex:1, padding:'3px 8px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans, outline:'none' }}/>
                                            ) : (
                                                <div style={{ flex:1, fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans }}>
                                                    {ind.k}
                                                    {ind.hidden && <span style={{ marginLeft:8, fontSize:9, fontWeight:700, color:T.inkMuted, background:T.surface2, padding:'1px 5px', borderRadius:2, letterSpacing:0.4, fontFamily:T.sans }}>HIDDEN</span>}
                                                </div>
                                            )}

                                            <span style={{ fontSize:11, color:T.inkMuted, marginRight:10, fontFamily:T.sans }}>{plural(ind.subs.length, 'sub-type')}</span>


                                            {/* Kebab */}
                                            <div style={{ position:'relative', marginLeft:8 }} onClick={e => e.stopPropagation()}>
                                                <button onClick={(e) => {
                                                        if (openIndKebab === ind.k) { setOpenIndKebab(null); return; }
                                                        const r = e.currentTarget.getBoundingClientRect();
                                                        const MENU_W = 224;
                                                        const below = window.innerHeight - r.bottom, above = r.top;
                                                        const openUp = below < 300 && above > below;
                                                        const left = Math.max(8, Math.min(r.right - MENU_W, window.innerWidth - MENU_W - 8));
                                                        setKebabPos(openUp
                                                            ? { left, bottom: window.innerHeight - r.top + 4, maxHeight: above - 16 }
                                                            : { left, top: r.bottom + 4, maxHeight: below - 16 });
                                                        setOpenIndKebab(ind.k);
                                                    }}
                                                    style={{ background:'none', border:'none', cursor:'pointer', color:T.inkMuted, fontSize:16, padding:0, lineHeight:1 }}>⋯</button>
                                                {openIndKebab === ind.k && kebabPos && createPortal(
                                                    <div ref={kebabMenuRef} onClick={e => e.stopPropagation()} style={{ position:'fixed', left:kebabPos.left, ...(kebabPos.top != null ? { top:kebabPos.top } : { bottom:kebabPos.bottom }), zIndex:12000, width:224, maxHeight:kebabPos.maxHeight, overflowY:'auto', background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+2, boxShadow:'0 10px 30px rgba(42,38,34,0.20)' }}>

                                                        {/* Edit */}
                                                        {[
                                                            { label:'Edit industry', sub:'Rename it. Accounts keep the name they hold', action:() => { setRenamingInd(ind.k); setRenameIndVal(ind.k); setOpenIndKebab(null); } },
                                                            { label:'Duplicate', sub:'Clone with sub-types', action:() => handleDuplicateInd(ind) },
                                                            { label:'Move…', sub:'Drag the handle to reorder', action:() => setOpenIndKebab(null), muted:true },
                                                        ].map((item,mi) => (
                                                            <button key={mi} onClick={item.action}
                                                                style={{ display:'block', width:'100%', padding:'9px 14px', background:'none', border:'none', borderTop: mi>0 ? `1px solid ${T.border}` : 'none', textAlign:'left', cursor: item.muted ? 'default' : 'pointer', fontFamily:T.sans }}
                                                                onMouseEnter={e => { if (!item.muted) e.currentTarget.style.background = T.surface2; }}
                                                                onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                                <div style={{ fontSize:13, color: item.muted ? T.inkMuted : T.ink }}>{item.label}</div>
                                                                {item.sub && <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>{item.sub}</div>}
                                                            </button>
                                                        ))}

                                                        {/* Add New group */}
                                                        <div style={{ padding:'5px 14px 3px', fontSize:10, fontWeight:700, color:T.inkMuted, letterSpacing:0.7, textTransform:'uppercase', borderTop:`1px solid ${T.border}`, background:T.surface2, fontFamily:T.sans }}>Add new</div>
                                                        {[
                                                            { label:'Insert industry above', sub:`New industry above ${ind.k}`, action:() => handleInsertAbove(i) },
                                                            { label:'Insert industry below', sub:`New industry below ${ind.k}`, action:() => handleInsertBelow(i) },
                                                            { label:'Add sub-industry…', sub:`Add a sub-type to ${ind.k}`, action:() => { setAddingSubTo(ind.k); setNewSub(''); setExpanded(p => ({ ...p, [ind.k]: true })); setOpenIndKebab(null); } },
                                                        ].map((item,mi) => (
                                                            <button key={mi} onClick={item.action}
                                                                style={{ display:'block', width:'100%', padding:'9px 14px', background:'none', border:'none', borderTop:`1px solid ${T.border}`, textAlign:'left', cursor: item.muted ? 'default' : 'pointer', fontFamily:T.sans }}
                                                                onMouseEnter={e => { if (!item.muted) e.currentTarget.style.background = T.surface2; }}
                                                                onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                                <div style={{ fontSize:13, color: item.muted ? T.inkMuted : T.ink }}>{item.label}</div>
                                                                {item.sub && <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>{item.sub}</div>}
                                                            </button>
                                                        ))}

                                                        {/* Apply to accounts group */}
                                                        <div style={{ padding:'5px 14px 3px', fontSize:10, fontWeight:700, color:T.inkMuted, letterSpacing:0.7, textTransform:'uppercase', borderTop:`1px solid ${T.border}`, background:T.surface2, fontFamily:T.sans }}>Apply to accounts</div>
                                                        {[
                                                            counts[ind.k]
                                                                ? { label:'View accounts', sub: accountsWords(counts[ind.k]), action:() => { setOpenIndKebab(null); setActiveTab('accounts', { accounts: industryGroup(industries, ind.k) }); } }
                                                                : { label:'View accounts', sub:'No accounts in this industry', action:() => setOpenIndKebab(null), muted:true },
                                                        ].map((item,mi) => (
                                                            <button key={mi} onClick={item.action}
                                                                style={{ display:'block', width:'100%', padding:'9px 14px', background:'none', border:'none', borderTop:`1px solid ${T.border}`, textAlign:'left', cursor: item.muted ? 'default' : 'pointer', fontFamily:T.sans }}
                                                                onMouseEnter={e => { if (!item.muted) e.currentTarget.style.background = T.surface2; }}
                                                                onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                                <div style={{ fontSize:13, color: item.muted ? T.inkMuted : T.ink }}>{item.label}</div>
                                                                {item.sub && <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>{item.sub}</div>}
                                                            </button>
                                                        ))}

                                                        {/* Visibility group */}
                                                        <div style={{ padding:'5px 14px 3px', fontSize:10, fontWeight:700, color:T.inkMuted, letterSpacing:0.7, textTransform:'uppercase', borderTop:`1px solid ${T.border}`, background:T.surface2, fontFamily:T.sans }}>Visibility</div>
                                                        <button onClick={() => handleToggleHidden(ind.k)}
                                                            style={{ display:'block', width:'100%', padding:'9px 14px', background:'none', border:'none', borderTop:`1px solid ${T.border}`, textAlign:'left', cursor:'pointer', fontFamily:T.sans }}
                                                            onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                                            onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                            <div style={{ fontSize:13, color:T.ink }}>{ind.hidden ? 'Suggest on accounts' : 'Stop suggesting'}</div>
                                                            <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>Accounts that have it keep it</div>
                                                        </button>
                                                        <button onClick={() => handleDeleteInd(ind.k)}
                                                            style={{ display:'block', width:'100%', padding:'9px 14px', background:'none', border:'none', borderTop:`1px solid ${T.border}`, textAlign:'left', cursor:'pointer', fontFamily:T.sans }}
                                                            onMouseEnter={e => e.currentTarget.style.background = 'rgba(156,58,46,0.06)'}
                                                            onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                            <div style={{ fontSize:13, color:T.danger }}>Delete industry</div>
                                                            <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>No longer suggested. Accounts that have it keep it</div>
                                                        </button>
                                                    </div>
                                                , document.body)}
                                            </div>
                                        </div>
                                        {/* Sub-industries */}
                                        <div style={{ padding:'0 14px 10px 52px', display:'flex', flexWrap:'wrap', gap:6 }}>
                                            {ind.subs.map((s,si) => (
                                                <span key={si} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'3px 9px', fontSize:11.5, color:T.inkMid, background:T.surface2, border:`1px solid ${T.border}`, borderRadius:12 }}>
                                                    {s}
                                                    <button onClick={() => removeSub(ind.k, s)} style={{ background:'none', border:'none', color:T.inkMuted, cursor:'pointer', fontSize:12, padding:0, lineHeight:1 }}
                                                        onMouseEnter={e => e.currentTarget.style.color = T.danger}
                                                        onMouseLeave={e => e.currentTarget.style.color = T.inkMuted}>×</button>
                                                </span>
                                            ))}
                                            {addingSubTo === ind.k ? (
                                                <span style={{ display:'inline-flex', alignItems:'center', gap:5 }}>
                                                    <input value={newSub} onChange={e => setNewSub(e.target.value)} placeholder="Sub-type…" autoFocus
                                                        onKeyDown={e => { if (e.key==='Enter') addSub(ind.k); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) { setAddingSubTo(null); setNewSub(''); } }}
                                                        style={{ width:120, padding:'3px 8px', border:`1px solid ${T.border}`, borderRadius:10, fontSize:11.5, color:T.ink, fontFamily:T.sans, outline:'none' }}/>
                                                    <button onClick={() => addSub(ind.k)} style={{ fontSize:11.5, fontWeight:600, color:T.goldInk, background:'none', border:'none', cursor:'pointer', fontFamily:T.sans }}>Add</button>
                                                    <button onClick={() => { setAddingSubTo(null); setNewSub(''); }} style={{ fontSize:11.5, color:T.inkMuted, background:'none', border:'none', cursor:'pointer', fontFamily:T.sans }}>Cancel</button>
                                                </span>
                                            ) : (
                                                <span onClick={() => { setAddingSubTo(ind.k); setNewSub(''); }}
                                                    style={{ padding:'3px 9px', fontSize:11.5, color:T.goldInk, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>+ Add</span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </CSectionCard>
                </div>

                {/* Right — distribution */}
                <div>
                    <div style={{ position:'sticky', top:20 }}>
                        <CSectionCard title="Distribution" description="Accounts per primary industry.">
                            {distItems.map((ind,i) => {
                                const n = ind.n;
                                const pct = (n / totalAccounts) * 100;
                                return (
                                    <div key={ind.k} style={{ padding:'6px 0', borderBottom: i<distItems.length-1 ? `1px solid ${T.border}` : 'none' }}>
                                        <div style={{ display:'flex', alignItems:'center', gap:8, fontSize:12, marginBottom:4 }}>
                                            <span style={{ flex:1, color: n>0 ? T.ink : T.inkMuted, fontWeight:500, fontFamily:T.sans }}>{ind.k}</span>
                                            <span style={{ fontFamily:'ui-monospace,Menlo,monospace', color:T.inkMid, fontSize:11 }}>{n}</span>
                                            <span style={{ width:42, textAlign:'right', fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{pct.toFixed(1)}%</span>
                                        </div>
                                        <div style={{ height:4, background:T.surface2, borderRadius:1 }}>
                                            <div style={{ width:`${Math.min(100, pct)}%`, height:'100%', background:T.goldInk, opacity:0.7, borderRadius:1 }}/>
                                        </div>
                                    </div>
                                );
                            })}
                            <div style={{ marginTop:10, paddingTop:8, borderTop:`1px solid ${T.border}`, fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>
                                {categorized} of {plural(topLevelCount, 'account')} matched to a primary industry
                            </div>
                        </CSectionCard>
                    </div>
                </div>
            </div>
        </CategoryDetailChrome>
    );
};
