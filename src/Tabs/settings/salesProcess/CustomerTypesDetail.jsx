// settings/salesProcess/CustomerTypesDetail.jsx
import React, { useState, useEffect } from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { useRegisterSave } from '../shared/useRegisterSave.js';
import { useTyped } from '../shared/useTyped.js';
import { dbFetch } from '../../../utils/storage';
import { T } from '../shared/tokens.js';
import { putSettings, settingsSaid, keptAfterCancel } from '../shared/saveSettings.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { CSectionCard } from '../shared/form.jsx';
import { SPDrag } from './shared.jsx';
import { plural } from '../../../utils/plural.js';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';

const DEFAULT_CUST_TYPES = [
    { tier:'SMB', hex:'#8a9a7a' },
    { tier:'Mid-Market', hex:'#b87333' },
    { tier:'Enterprise', hex:'#7a5a3c' },
    { tier:'Strategic', hex:'#4d6b3d' },
    { tier:'Partner', hex:'#3a5a7a' },
];


const BLANK_TIER = { tier:'', hex:'#7a6a48' };

export const CustomerTypesDetail = ({ settings, setSettings, onBack, setActiveTab, setAccountsDeepFilter, setSettingsDirty, settingsSaveRef }) => {
    const saved    = settings?.customerTypeTiers?.length ? settings.customerTypeTiers : DEFAULT_CUST_TYPES;
    const [tiers, setTiers]     = useState(() => JSON.parse(JSON.stringify(saved)));
    const [dirty, setDirty]     = useState(false);
    const [saving, setSaving]   = useState(false);
    const [saveError, setSaveError] = useState('');
    const [showAdd, setShowAdd] = useState(false);
    const [newTier, setNewTier] = useState(BLANK_TIER);
    const [addErr, setAddErr]   = useState('');

    // The saved values back, their tokens and an empty form with them (state §0.411).
    const handleCancel = () => {
        setTiers(JSON.parse(JSON.stringify(saved))); setDirty(false); setSaveError(keptAfterCancel); reopen();
        setShowAdd(false); setNewTier(BLANK_TIER); setAddErr(''); setEditingTierIdx(null); setEditingTierVal({});
    };
    // The tokens as this panel opened (state §0.226): its save sends them, a landed save merges what it answered, and a
    // save refused because another landed first remounts the panel on the latest (J-B5).
    const { opened, landed, reopen, panelStale, once } = usePanelRevs(settings, setSettings);
    const handleSave = once(async () => {
        setSaving(true);
        try {
            const answer = await putSettings({ customerTypeTiers: tiers }, opened);
            // The app's copy follows the save (state §0.170): set before it, a refused save showed anyway.
            setSettings(prev => ({ ...prev, customerTypeTiers: tiers }));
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

    const handleAddTier = () => {
        if (!newTier.tier.trim()) { setAddErr('Tier name is required.'); return; }
        setTiers(prev => [...prev, { ...newTier, count:0 }]);
        setNewTier(BLANK_TIER);
        setAddErr(''); setShowAdd(false); setDirty(true);
    };

    // Kebab state
    const [openTierKebab, setOpenTierKebab]   = useState(null); // tier index

    // Close kebab on click-outside
    React.useEffect(() => {
        if (openTierKebab === null) return;
        const handler = () => setOpenTierKebab(null);
        document.addEventListener('click', handler);
        return () => document.removeEventListener('click', handler);
    }, [openTierKebab]);
    // Escape closes a tier's ⋯ menu, the one on top only (state §0.232).
    useLocalLayer(openTierKebab !== null, { onClose: () => setOpenTierKebab(null) });
    const [editingTierIdx, setEditingTierIdx] = useState(null); // inline edit
    const [editingTierVal, setEditingTierVal] = useState({}); // { tier, range, sla, owner, hex }
    // Text typed and not added: no save sends it, so the leave guards ask about it (state §0.411).
    useTyped((showAdd && !!newTier.tier.trim())
        || (editingTierIdx !== null && Object.keys(editingTierVal).some(k => editingTierVal[k] !== (tiers[editingTierIdx]?.[k] ?? ''))));

    const handleDuplicateTier = (i) => {
        const clone = { ...tiers[i], tier: tiers[i].tier + ' (copy)', count: 0 };
        setTiers(prev => [...prev, clone]); setDirty(true); setOpenTierKebab(null);
    };
    const handleDeleteTier = (i) => {
        setTiers(prev => prev.filter((_,ri) => ri !== i)); setDirty(true); setOpenTierKebab(null);
    };
    const handleEditTierSave = (i) => {
        setTiers(prev => prev.map((t,ri) => ri===i ? { ...t, ...editingTierVal } : t));
        setEditingTierIdx(null); setEditingTierVal({}); setDirty(true);
    };

    const inpSm = { padding:'4px 8px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12, color:T.ink, fontFamily:T.sans, outline:'none', width:'100%', boxSizing:'border-box' };


    return (
        <CategoryDetailChrome error={saveError}
            crumb="Customer types" title="Customer types"
            subtitle="Account classification tags (SMB, Mid-market, Enterprise…)"
            statusDetail={plural(tiers.length, 'tier')}
            onBack={onBack} dirty={dirty} onCancel={handleCancel}
            primaryAction={handleSave} primaryLabel={saving ? 'Saving…' : 'Save changes'} saving={saving}
            rightActions={
                <div style={{ display:'flex', gap:8 }}>
                    <button onClick={() => setShowAdd(true)} style={{ padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>+ New tier</button>
                    <button onClick={handleCancel} disabled={!dirty} style={{ padding:'7px 14px', background:T.surface, color: dirty ? T.ink : T.inkMuted, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor: dirty ? 'pointer' : 'default', fontFamily:T.sans }}>Cancel</button>
                    <button onClick={handleSave} disabled={!dirty || saving} style={{ padding:'7px 14px', background: dirty ? T.ink : T.borderStrong, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor: dirty && !saving ? 'pointer' : 'default', fontFamily:T.sans }}>{saving ? 'Saving…' : 'Save changes'}</button>
                </div>
            }
        >
            <div style={{ display:'grid', gridTemplateColumns:'1fr', gap:20 }}>
                {/* Left */}
                <div>
                    {/* Add tier form */}
                    {showAdd && (
                        <div style={{ background:T.surface, border:`1px solid ${T.borderStrong}`, borderRadius:T.r+2, padding:16, marginBottom:14, boxShadow:'0 2px 12px rgba(42,38,34,0.08)' }}>
                            <div style={{ fontSize:13, fontWeight:700, color:T.ink, marginBottom:12, fontFamily:T.sans }}>New tier</div>
                            <div style={{ display:'grid', gridTemplateColumns:'1fr auto auto auto', gap:10, alignItems:'flex-end' }}>
                                {[
                                    { label:'Tier name', key:'tier', placeholder:'e.g. Enterprise' },
                                ].map(f => (
                                    <div key={f.key}>
                                        <label style={{ fontSize:11, fontWeight:600, color:T.inkMid, display:'block', marginBottom:4, fontFamily:T.sans }}>{f.label}</label>
                                        <input value={newTier[f.key]} onChange={e => setNewTier(p => ({ ...p, [f.key]:e.target.value }))} placeholder={f.placeholder}
                                            style={{ padding:'6px 10px', border:`1px solid ${f.key==='tier'&&addErr ? T.danger : T.border}`, borderRadius:T.r, fontSize:12.5, color:T.ink, fontFamily:T.sans, outline:'none', width:'100%', boxSizing:'border-box' }}/>
                                    </div>
                                ))}
                                <div>
                                    <label style={{ fontSize:11, fontWeight:600, color:T.inkMid, display:'block', marginBottom:4, fontFamily:T.sans }}>Color</label>
                                    <input type="color" value={newTier.hex} onChange={e => setNewTier(p => ({ ...p, hex:e.target.value }))}
                                        style={{ width:38, height:34, border:`1px solid ${T.border}`, borderRadius:T.r, padding:2, cursor:'pointer' }}/>
                                </div>
                                <button onClick={handleAddTier} style={{ padding:'6px 14px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans, alignSelf:'flex-end' }}>Add</button>
                                <button onClick={() => { setShowAdd(false); setAddErr(''); }} style={{ padding:'6px 10px', background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, cursor:'pointer', fontFamily:T.sans, alignSelf:'flex-end' }}>Cancel</button>
                            </div>
                            {addErr && <div style={{ fontSize:11.5, color:T.danger, marginTop:8, fontFamily:T.sans }}>{addErr}</div>}
                        </div>
                    )}

                    <CSectionCard title="Tiers" description={`The customer types offered on an account and in the Accounts filters.${settings?.customerTypeTiers?.length ? '' : ' These are examples until you save a list of your own.'}`}>
                        <div style={{ border:`1px solid ${T.border}`, borderRadius:T.r+2, overflow:'visible' }}>
                            {/* Header */}
                            <div style={{ display:'grid', gridTemplateColumns:'28px 1fr 28px', padding:'9px 14px', borderBottom:`1px solid ${T.border}`, background:T.surface2, gap:10, borderRadius:`${T.r+2}px ${T.r+2}px 0 0` }}>
                                {['','Tier',''].map((h,i) => (
                                    <div key={i} style={{ fontSize:10.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.6, textTransform:'uppercase', textAlign: i===3 ? 'right' : 'left', fontFamily:T.sans }}>{h}</div>
                                ))}
                            </div>
                            {tiers.map((t,i) => (
                                <div key={i} style={{ display:'grid', gridTemplateColumns:'28px 1fr 28px', padding:'12px 14px', gap:10, borderBottom: i<tiers.length-1 ? `1px solid ${T.border}` : 'none', alignItems:'center', background:T.surface, fontSize:13, fontFamily:T.sans, position:'relative' }}>
                                    <div><SPDrag/></div>

                                    {/* Tier name — inline edit or display */}
                                    <div>
                                        {editingTierIdx === i ? (
                                            <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                                                <input type="color" value={editingTierVal.hex||t.hex} onChange={e => setEditingTierVal(p => ({ ...p, hex:e.target.value }))}
                                                    style={{ width:24, height:24, border:`1px solid ${T.border}`, borderRadius:T.r, padding:1, cursor:'pointer', flexShrink:0 }}/>
                                                <input value={editingTierVal.tier??t.tier} onChange={e => setEditingTierVal(p => ({ ...p, tier:e.target.value }))}
                                                    autoFocus style={{ ...inpSm }} onKeyDown={e => { if (e.key==='Enter') handleEditTierSave(i); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) { setEditingTierIdx(null); setEditingTierVal({}); } }}/>
                                            </div>
                                        ) : (
                                            <span style={{ display:'inline-flex', alignItems:'center', gap:8 }}>
                                                <span style={{ width:10, height:10, background:t.hex, borderRadius:2, flexShrink:0 }}/>
                                                <b>{t.tier}</b>
                                            </span>
                                        )}
                                    </div>
                                    {/* Kebab */}
                                    <div style={{ position:'relative' }}>
                                        {editingTierIdx === i ? (
                                            <button onClick={() => handleEditTierSave(i)}
                                                style={{ background:T.ok, border:'none', color:'#fff', borderRadius:T.r, padding:'3px 8px', fontSize:11, fontWeight:700, cursor:'pointer', fontFamily:T.sans }}>✓</button>
                                        ) : (
                                            <>
                                                <button onClick={e => { e.stopPropagation(); setOpenTierKebab(openTierKebab===i ? null : i); }}
                                                    style={{ background:'none', border:'none', cursor:'pointer', color:T.inkMuted, fontSize:16, padding:0, lineHeight:1 }}>⋯</button>
                                                {openTierKebab === i && (
                                                    <div onClick={e => e.stopPropagation()}
                                                        style={{ position:'absolute', right:0, bottom:'100%', marginBottom:4, zIndex:400, background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+2, boxShadow:'0 4px 16px rgba(42,38,34,0.12)', minWidth:200 }}>
                                                        {[
                                                            { label:'Edit tier', note:'Accounts keep the name they hold', action: () => { setEditingTierIdx(i); setEditingTierVal({}); setOpenTierKebab(null); } },
                                                            { label:'Duplicate',  action: () => handleDuplicateTier(i) },
                                                            { label:'Delete', danger:true, action: () => handleDeleteTier(i) },
                                                        ].map((item, mi) => (
                                                            <button key={mi} onClick={item.action} disabled={item.disabled}
                                                                style={{ display:'block', width:'100%', padding:'9px 14px', background:'none', border:'none', borderTop: mi>0 ? `1px solid ${T.border}` : 'none', textAlign:'left', fontSize:13, color: item.disabled ? T.inkMuted : item.danger ? T.danger : T.ink, cursor: item.disabled ? 'default' : 'pointer', fontFamily:T.sans, opacity: item.disabled ? 0.5 : 1 }}
                                                                onMouseEnter={e => { if (!item.disabled) e.currentTarget.style.background = item.danger ? 'rgba(156,58,46,0.06)' : T.surface2; }}
                                                                onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                                <div>{item.label}</div>
                                                                {item.note && <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>{item.note}</div>}
                                                            </button>
                                                        ))}
                                                    </div>
                                                )}
                                            </>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </CSectionCard>
                </div>
            </div>
        </CategoryDetailChrome>
    );
};
