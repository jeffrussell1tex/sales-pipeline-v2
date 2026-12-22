// settings/salesProcess/PainPointsDetail.jsx
import React, { useState, useEffect, useRef } from 'react';
import { useRegisterSave } from '../shared/useRegisterSave.js';
import { useTyped } from '../shared/useTyped.js';
import { dbFetch } from '../../../utils/storage';
import { T } from '../shared/tokens.js';
import { putSettings, settingsSaid, keptAfterCancel } from '../shared/saveSettings.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { painPointGroups } from '../../../utils/painPoints.js';
import { parseCsv, readCsvFile, NOT_UTF8 } from '../../../utils/csvCells.js';   // the one CSV parser (state §0.332); a file not UTF-8 refused (§0.337)
import { planPainPointImport, painPointImportWords } from '../../../utils/painPointImport.js';   // each row by its row in the file (state §0.337)
import { CSectionCard } from '../shared/form.jsx';
import { LIcon } from '../shared/ui.jsx';
import { SPDrag } from './shared.jsx';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';

const DEFAULT_PAIN_POINTS = [
    { cat:'Cost & ROI',       items:['High TCO vs incumbent','Unpredictable renewal costs','Low ROI on current stack','Hidden implementation fees'] },
    { cat:'Efficiency',       items:['Manual data entry across tools','Reps hopping between 5+ apps','Reports take > 2 days to compile','Forecasting is a spreadsheet game'] },
    { cat:'Data & reporting', items:['Pipeline hygiene is poor','Leadership distrusts forecast','No single source of truth'] },
    { cat:'Team & adoption',  items:['Low CRM adoption','High rep turnover','Training onboarding > 30 days','Managers coach blind'] },
    { cat:'Integrations',     items:['Quote-to-cash is disjointed','Email sync is unreliable','Slack alerts are noisy'] },
    { cat:'Compliance',       items:['No audit trail','GDPR requests are manual','Field-level permissions are coarse'] },
];

const MOST_USED_PAIN_POINTS = [
    { k:'Manual data entry across tools',   n:38 },
    { k:'Forecasting is a spreadsheet game',n:31 },
    { k:'Low CRM adoption',                 n:27 },
    { k:'Reps hopping between 5+ apps',     n:24 },
    { k:'Pipeline hygiene is poor',         n:19 },
];

export const PainPointsDetail = ({ settings, setSettings, onBack, setSettingsDirty, settingsSaveRef }) => {
    // Read through the one rule (state §0.227): the app's default, and an org that never saved here, hold a flat list
    // of names, which this panel read as categories and threw on.
    const stored   = painPointGroups(settings?.painPoints);
    const saved    = stored.length ? stored : DEFAULT_PAIN_POINTS;
    const [groups, setGroups]   = useState(() => JSON.parse(JSON.stringify(saved)));
    const [dirty, setDirty]     = useState(false);
    const fileInputRef = useRef(null);
    const [saving, setSaving]   = useState(false);
    const [saveError, setSaveError] = useState('');
    const [search, setSearch]   = useState('');
    const [addingCat, setAddingCat] = useState(false);
    const [newCat, setNewCat]   = useState('');
    const [addingItem, setAddingItem] = useState(null); // category name
    const [newItem, setNewItem] = useState('');
    const [importNote, setImportNote] = useState('');   // what the last import added and skipped, or why it was refused (state §0.337)

    // Text typed and not added: no save sends it, so the leave guards ask about it (state §0.411).
    useTyped((addingCat && !!newCat.trim()) || (!!addingItem && !!newItem.trim()));
    // The saved values back, their tokens and an empty form with them (state §0.411).
    const handleCancel = () => {
        setGroups(JSON.parse(JSON.stringify(saved))); setDirty(false); setSaveError(keptAfterCancel); reopen();
        setAddingCat(false); setNewCat(''); setAddingItem(null); setNewItem(''); setImportNote('');
    };
    // The tokens as this panel opened (state §0.226): its save sends them, a landed save merges what it answered, and a
    // save refused because another landed first remounts the panel on the latest (J-B5).
    const { opened, landed, reopen, panelStale, once } = usePanelRevs(settings, setSettings);
    const handleSave = once(async () => {
        setSaving(true);
        try {
            const answer = await putSettings({ painPoints: groups }, opened);
            // The app's copy follows the save (state §0.170): set before it, a refused save showed anyway.
            setSettings(prev => ({ ...prev, painPoints: groups }));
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

    const addCategory = () => {
        if (!newCat.trim()) return;
        if (groups.some(g => g.cat === newCat.trim())) return;
        setGroups(prev => [...prev, { cat: newCat.trim(), items: [] }]);
        setNewCat(''); setAddingCat(false); setDirty(true);
    };
    const addItem = (cat) => {
        if (!newItem.trim()) return;
        setGroups(prev => prev.map(g => g.cat === cat ? { ...g, items: [...g.items, newItem.trim()] } : g));
        setNewItem(''); setAddingItem(null); setDirty(true);
    };
    const removeItem = (cat, item) => {
        setGroups(prev => prev.map(g => g.cat === cat ? { ...g, items: g.items.filter(i => i !== item) } : g));
        setDirty(true);
    };

    const importCSV = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        e.target.value = '';
        // A file not UTF-8 is refused, nothing taken (state §0.337; Jeff, 7 Dec: "Refuse in words"), decided by its bytes
        // (readCsvFile). The one CSV parser (state §0.332): each row by its row in the file, a header only when it is one
        // (src/utils/painPointImport.js), what it added and what it skipped said.
        let text;
        try { text = await readCsvFile(file); } catch { setImportNote('The file could not be read.'); return; }
        if (text === null) { setImportNote(NOT_UTF8); return; }
        const records = parseCsv(text);
        if (!records.length) { setImportNote('No rows found in the CSV.'); return; }
        const plan = planPainPointImport(records, groups);
        setGroups(plan.groups);
        setImportNote(painPointImportWords(plan));
        setDirty(true);
    };

    const totalItems = groups.reduce((a,g) => a + g.items.length, 0);
    const filtered   = groups.map(g => ({
        ...g,
        items: search ? g.items.filter(item => item.toLowerCase().includes(search.toLowerCase())) : g.items,
    })).filter(g => !search || g.items.length > 0);

    return (
        <CategoryDetailChrome error={saveError}
            crumb="Pain points library" title="Pain points library"
            subtitle="Reusable customer pain point templates"
            statusDetail={`${totalItems} pain points`}
            onBack={onBack} dirty={dirty} onCancel={handleCancel}
            primaryAction={handleSave} primaryLabel={saving ? 'Saving…' : 'Save changes'} saving={saving}
            rightActions={
                <div style={{ display:'flex', gap:8 }}>
                    <button onClick={() => fileInputRef.current?.click()} style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                        <LIcon name="upload" size={13}/> Import CSV
                    </button>
                    <input ref={fileInputRef} type="file" accept=".csv,text/csv" style={{ display:'none' }} onChange={importCSV}/>
                    <button onClick={() => setAddingCat(true)} style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                        + New pain point
                    </button>
                    <button onClick={handleCancel} disabled={!dirty} style={{ padding:'7px 14px', background:T.surface, color: dirty ? T.ink : T.inkMuted, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor: dirty ? 'pointer' : 'default', fontFamily:T.sans }}>Cancel</button>
                    <button onClick={handleSave} disabled={!dirty || saving} style={{ padding:'7px 14px', background: dirty ? T.ink : T.borderStrong, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor: dirty && !saving ? 'pointer' : 'default', fontFamily:T.sans }}>{saving ? 'Saving…' : 'Save changes'}</button>
                </div>
            }
        >
            <div style={{ display:'grid', gridTemplateColumns:'1fr 340px', gap:20 }}>
                {/* Left */}
                <div>
                    {/* Search + count */}
                    <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:14 }}>
                        <div style={{ display:'flex', alignItems:'center', gap:8, padding:'6px 10px', background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, width:260 }}>
                            <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke={T.inkMuted} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
                            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search pain points…" style={{ flex:1, border:'none', outline:'none', background:'transparent', fontSize:12, color:T.ink, fontFamily:T.sans }}/>
                            {search && <button onClick={() => setSearch('')} style={{ background:'none', border:'none', color:T.inkMuted, cursor:'pointer', fontSize:13, padding:0 }}>×</button>}
                        </div>
                        <div style={{ flex:1 }}/>
                        <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>Showing {totalItems} of {totalItems} · grouped by category</span>
                    </div>

                    {importNote && (
                        <div role="status" style={{ display:'flex', alignItems:'flex-start', gap:10, marginBottom:14, padding:'9px 12px', background:'rgba(184,115,51,0.10)', border:`1px solid ${T.border}`, borderRadius:T.r, color:T.ink, fontSize:12.5, fontFamily:T.sans }}>
                            <span style={{ flex:1 }}>{importNote}</span>
                            <button onClick={() => setImportNote('')} aria-label="Close" style={{ background:'none', border:'none', color:T.inkMuted, cursor:'pointer', fontSize:13, padding:0 }}>✕</button>
                        </div>
                    )}

                    {/* New category form */}
                    {addingCat && (
                        <div style={{ display:'flex', gap:8, marginBottom:14, padding:12, background:T.surface, border:`1px solid ${T.borderStrong}`, borderRadius:T.r+2 }}>
                            <input value={newCat} onChange={e => setNewCat(e.target.value)} placeholder="Category name…" onKeyDown={e => { if (e.key==='Enter') addCategory(); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) { setAddingCat(false); setNewCat(''); } }}
                                autoFocus style={{ flex:1, padding:'6px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, color:T.ink, fontFamily:T.sans, outline:'none' }}/>
                            <button onClick={addCategory} style={{ padding:'6px 14px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>Add</button>
                            <button onClick={() => { setAddingCat(false); setNewCat(''); }} style={{ padding:'6px 10px', background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, cursor:'pointer', fontFamily:T.sans }}>Cancel</button>
                        </div>
                    )}

                    {filtered.map((g,gi) => (
                        <CSectionCard
                            key={g.cat}
                            title={`${g.cat} · ${g.items.length}`}
                            description="Drag any pain point onto an opportunity to associate it."
                            headAction={
                                <button onClick={() => { setAddingItem(g.cat); setNewItem(''); }}
                                    style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'4px 10px', background:'transparent', border:`1px solid ${T.border}`, color:T.ink, fontSize:12, fontWeight:500, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>
                                    + Add
                                </button>
                            }
                        >
                            {addingItem === g.cat && (
                                <div style={{ display:'flex', gap:8, marginBottom:10 }}>
                                    <input value={newItem} onChange={e => setNewItem(e.target.value)} placeholder="Pain point description…" onKeyDown={e => { if (e.key==='Enter') addItem(g.cat); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) { setAddingItem(null); setNewItem(''); } }}
                                        autoFocus style={{ flex:1, padding:'6px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, color:T.ink, fontFamily:T.sans, outline:'none' }}/>
                                    <button onClick={() => addItem(g.cat)} style={{ padding:'6px 14px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>Add</button>
                                    <button onClick={() => { setAddingItem(null); setNewItem(''); }} style={{ padding:'6px 10px', background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, cursor:'pointer', fontFamily:T.sans }}>Cancel</button>
                                </div>
                            )}
                            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                                {g.items.map((item, ii) => (
                                    <div key={ii} style={{ padding:'10px 12px', display:'flex', alignItems:'center', gap:10, background:T.surface2, border:`1px solid ${T.border}`, borderRadius:T.r+2 }}>
                                        <SPDrag/>
                                        <div style={{ flex:1, fontSize:12.5, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{item}</div>
                                        <button onClick={() => removeItem(g.cat, item)}
                                            style={{ background:'none', border:'none', color:T.inkMuted, cursor:'pointer', fontSize:14, padding:0, lineHeight:1, flexShrink:0 }}
                                            onMouseEnter={e => e.currentTarget.style.color = T.danger}
                                            onMouseLeave={e => e.currentTarget.style.color = T.inkMuted}>×</button>
                                    </div>
                                ))}
                            </div>
                        </CSectionCard>
                    ))}
                </div>

                {/* Right */}
                <div>
                    <div style={{ position:'sticky', top:20 }}>
                        <CSectionCard title="Most-used pain points" description="Across all open opportunities this quarter.">
                            {MOST_USED_PAIN_POINTS.map((p,i) => (
                                <div key={i} style={{ padding:'9px 0', borderBottom: i<4 ? `1px solid ${T.border}` : 'none', display:'flex', gap:10, alignItems:'center' }}>
                                    <div style={{ fontSize:12.5, color:T.ink, flex:1, fontFamily:T.sans }}>{p.k}</div>
                                    <div style={{ fontFamily:T.serif, fontStyle:'italic', fontSize:15, fontWeight:700, color:T.goldInk }}>{p.n}</div>
                                </div>
                            ))}
                        </CSectionCard>
                        <CSectionCard title="Categories" description="Reorder or hide whole categories.">
                            {groups.map((g,i) => (
                                <div key={i} style={{ padding:'8px 0', borderBottom: i<groups.length-1 ? `1px solid ${T.border}` : 'none', display:'flex', alignItems:'center', gap:10 }}>
                                    <SPDrag/>
                                    <div style={{ flex:1, fontSize:12.5, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{g.cat}</div>
                                    <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{g.items.length}</span>
                                </div>
                            ))}
                        </CSectionCard>
                    </div>
                </div>
            </div>
        </CategoryDetailChrome>
    );
};
