// settings/dispatch/DispatchCrewsDetail.jsx
import React, { useState, useEffect } from 'react';
import { useRegisterSave } from '../shared/useRegisterSave.js';
import { useTyped } from '../shared/useTyped.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { dbFetch } from '../../../utils/storage';
import { readRefusal, failureWords } from '../../../utils/refusalWords.js';
import { T } from '../shared/tokens.js';
import { putSettings, settingsSaid, keptAfterCancel } from '../shared/saveSettings.js';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';
import { heldEntry, heldWords } from '../../../utils/heldWords.js';

// Each side by itself, not the `border` shorthand: a changed shorthand overwrote the crew's
// colour edge when the crew was selected (state §0.179).
const crewEdge = (selected) => `1.5px solid ${selected ? T.goldInk : T.border}`;

// A crew's stored default vehicle the vehicle list does not hold (§0.247 review fix): "not in your vehicles" only once the
// list was read — over a read that failed it is not checked, and while the read is out it is the saved one. The stored
// id stays selected and is saved as is; it is never drawn (state §0.443).
const heldVehicleLabel = (vehiclesRead, vehiclesError) => (vehiclesRead ? heldWords('A vehicle', 'not in your vehicles')
    : vehiclesError ? 'Saved vehicle — not checked' : 'Saved vehicle');
// A member the picker does not offer — inactive, or no technician here now — is on the crew until taken off (state §0.443).
const GONE_TECH = { name: heldWords('A technician', 'not in your technicians'), held: true, gone: true };
const memberWords = (u) => (u.held && !u.gone ? heldWords(u.name, 'inactive') : u.name);
// A technician's skills, the first few: one the list lacks is drawn too, in grey — as the board draws it.
const skillsOf = (u, skills, n) => (u.dispatchSkills || []).slice(0, n).map(id => skills.find(s => s.id === id) || { id, name: heldWords(heldEntry(id, 'A skill'), 'not in your skills'), color: T.inkMuted });
const initialsOf = (u) => (u.gone || !u.name ? '?' : u.name.split(' ').map(w=>w[0]).join('').slice(0,2));

const BLANK_CREW = { name: '', area: '', color: '#3a5a7a', defaultVehicle: '' };

export const DispatchCrewsDetail = ({ settings, setSettings, onBack, setSettingsDirty, settingsSaveRef }) => {
    const saved = settings?.dispatchCrews || [];
    const skills = settings?.dispatchSkills || [];
    // Vehicles come from dispatch_vehicles, the source of truth. This previously
    // read settings.dispatchVehicles — a blob that neither the dispatch board
    // filter nor the technician record reads, so a crew's default vehicle could
    // name a van that existed nowhere else in the system.
    // A picker whose list could not be read says so beside it (state §0.247, docs/design/refusal-sweep Part 9) — it
    // stayed empty with nothing said: no vehicles to pick, and a crew's members drawn as "No members yet."
    const [vehicles, setVehicles] = useState([]);
    const [vehiclesError, setVehiclesError] = useState('');
    const [vehiclesRead, setVehiclesRead] = useState(false);
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await dbFetch('/.netlify/functions/dispatch-vehicles');
                if (!res.ok) throw new Error(await readRefusal(res));
                const data = await res.json();
                if (cancelled) return;
                setVehicles(data.vehicles || []);
                setVehiclesRead(true);
            } catch (e) {
                if (!cancelled) setVehiclesError(`The vehicles could not be read — ${failureWords(e)}`);
            }
        })();
        return () => { cancelled = true; };
    }, []);
    // Crew members come from dispatch_technicians, the source of truth. This
    // previously read settings.users.filter(u => u.dispatchEnabled) — a flag
    // nothing sets any more (and which never persisted), so the member picker
    // was always empty and no one could be added to a crew.
    const [users, setUsers] = useState([]);
    const [techsError, setTechsError] = useState('');
    const [techsRead, setTechsRead] = useState(false);
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await dbFetch('/.netlify/functions/dispatch-technicians');
                if (!res.ok) throw new Error(await readRefusal(res));
                const data = await res.json();
                if (cancelled) return;
                setUsers((data.technicians || [])
                    .map(t => ({
                        id:             t.id,
                        name:           `${t.firstName || ''} ${t.lastName || ''}`.trim() || t.email || 'Unnamed technician',
                        held:           t.status === 'inactive',
                        dispatchSkills: t.skills || [],
                        dispatchLicense: t.licenseLevel || null,
                        hoursCap:       40,
                    })));
                setTechsRead(true);
            } catch (e) {
                if (!cancelled) setTechsError(`The technicians could not be read — ${failureWords(e)}`);
            }
        })();
        return () => { cancelled = true; };
    }, []);

    const [crews, setCrews] = useState(() => JSON.parse(JSON.stringify(saved)));
    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [selectedId, setSelectedId] = useState(saved[0]?.id || null);
    const [showAddMember, setShowAddMember] = useState(false);
    const [showAdd, setShowAdd] = useState(false);
    const [newCrew, setNewCrew] = useState(BLANK_CREW);
    // Text typed and not added: no save sends it, so the leave guards ask about it (state §0.411).
    useTyped(showAdd && !!(newCrew.name.trim() || newCrew.area.trim()));
    // The tokens this panel opened with (state §0.226): its save names them, a landed save re-bases them, and a second
    // save while one is out shares the first one's outcome.
    const { opened, landed, reopen, panelStale, once } = usePanelRevs(settings, setSettings);

    const selectedCrew = crews.find(c => c.id === selectedId);

    const handleSave = once(async () => {
        setSaving(true);
        try {
            const answer = await putSettings({ dispatchCrews: crews }, opened);
            // The app's copy follows the save (state §0.170): set before it, a refused save showed anyway.
            setSettings(prev => ({ ...prev, dispatchCrews: crews }));
            landed(answer);
            setSaveError('');
            setDirty(false);
        } catch (e) {
            // Refused because another save landed first: AdminView puts the latest in a fresh panel and says so (state
            // §0.226 — J-B5). When the latest could not be read, the words below say why and the draft stays.
            if (e.stale && await panelStale(e)) throw e;
            // Keep the panel dirty: the change was not saved, or may not have been (an answer that proved nothing, said as
            // maybe — state §0.264); clearing the
            // flag here is what made a 403 look like success. putSettings' words are said as they are (§0.247; settingsSaid).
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

    React.useEffect(() => { if (setSettingsDirty) setSettingsDirty(dirty); return () => { if (setSettingsDirty) setSettingsDirty(false); }; }, [dirty]);
    useRegisterSave(settingsSaveRef, dirty, handleSave);

    const CREW_COLORS = ['#3a5a7a','#4d6b3d','#b87333','#9c3a2e','#7a6a48','#8a8378','#2a2622'];

    const addCrew = () => {
        if (!newCrew.name.trim()) return;
        const id = 'crew_' + crypto.randomUUID();
        setCrews(prev => [...prev, { id, ...newCrew, members: [], lead: null, activeJobs: 0, hoursWeek: 0 }]);
        setSelectedId(id);
        setNewCrew(BLANK_CREW);
        setShowAdd(false); setDirty(true);
    };

    const updateCrew = (field, val) => {
        setCrews(prev => prev.map(c => c.id === selectedId ? { ...c, [field]: val } : c));
        setDirty(true);
    };

    const toggleMember = (userId) => {
        setCrews(prev => prev.map(c => {
            if (c.id !== selectedId) return c;
            const members = c.members || [];
            const next = members.includes(userId) ? members.filter(m => m !== userId) : [...members, userId];
            return { ...c, members: next };
        }));
        setDirty(true);
    };

    return (
        <CategoryDetailChrome error={saveError} crumb="Crews" category="Dispatch" title="Crews"
            subtitle="Named groups of techs who work together in the field. Distinct from CRM Sales teams (which structure reps for reporting)."
            onBack={onBack} dirty={dirty}
            onCancel={() => { setCrews(JSON.parse(JSON.stringify(saved))); setDirty(false); setSaveError(keptAfterCancel); setShowAdd(false); setNewCrew(BLANK_CREW); reopen(); }}
            primaryAction={handleSave} primaryLabel={saving ? 'Saving…' : 'Save changes'} saving={saving}
            extraActions={
                <>
                    <button style={{ padding:'7px 14px', background:T.surface, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:500, color:T.inkMid, cursor:'pointer', fontFamily:T.sans }}>Import preset</button>
                    <button onClick={()=>setShowAdd(true)} style={{ padding:'7px 14px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>+ New crew</button>
                </>
            }>

            {/* Disambiguation banner */}
            <div style={{ background: `${T.info}0e`, border: `1px solid ${T.info}30`, borderRadius: T.r, padding: '10px 14px', marginBottom: 16, fontSize: 12.5, color: T.inkMid, fontFamily: T.sans }}>
                <strong style={{ color: T.ink }}>Crews ≠ Sales teams.</strong> A crew is an operational group of techs who share vehicles and coverage. Sales teams group reps for reporting and live under People & Teams. A user can belong to both.
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '280px 1fr', gap: 16 }}>
                {/* Left — crew list */}
                <div>
                    <div style={{ fontFamily: T.sans }}>
                        {crews.map(crew => (
                            <div key={crew.id} onClick={() => setSelectedId(crew.id)}
                                style={{ padding: '12px 14px', marginBottom: 6, borderRadius: T.r, cursor: 'pointer',
                                    background: T.surface, borderTop: crewEdge(selectedId === crew.id), borderRight: crewEdge(selectedId === crew.id), borderBottom: crewEdge(selectedId === crew.id),
                                    borderLeft: `4px solid ${crew.color || T.inkMuted}`,
                                    boxShadow: selectedId === crew.id ? '0 2px 8px rgba(42,38,34,0.08)' : 'none' }}>
                                <div style={{ fontSize: 13, fontWeight: 700, color: T.ink, marginBottom: 3 }}>{crew.name}</div>
                                <div style={{ fontSize: 11, color: T.inkMuted, marginBottom: 6 }}>{crew.area || 'No area set'}</div>
                                <div style={{ display: 'flex', gap: 4 }}>
                                    {(crew.members || []).slice(0, 4).map(uid => {
                                        const u = users.find(u => u.id === uid || u.name === uid) || (techsRead ? GONE_TECH : null);
                                        return u ? (
                                            <div key={uid} title={memberWords(u)} style={{ width: 22, height: 22, borderRadius: '50%', background: u.held ? T.inkMuted : T.ink, color: '#fbf8f3', fontSize: 8, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                                {initialsOf(u)}
                                            </div>
                                        ) : null;
                                    })}
                                    {(crew.members || []).length > 4 && <span style={{ fontSize: 10, color: T.inkMuted }}>+{crew.members.length - 4}</span>}
                                </div>
                                <div style={{ fontSize: 10.5, color: T.inkMuted, marginTop: 6 }}>
                                    {crew.activeJobs || 0} jobs · {crew.hoursWeek || 0}h
                                </div>
                            </div>
                        ))}
                        {showAdd ? (
                            <div style={{ padding: '10px 12px', background: T.surface, border: `1px solid ${T.borderStrong}`, borderRadius: T.r }}>
                                <input value={newCrew.name} onChange={e => setNewCrew(p => ({...p, name: e.target.value}))} placeholder="Crew name" autoFocus
                                    style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.borderStrong}`, borderRadius: T.r, fontSize: 13, fontFamily: T.sans, outline: 'none', marginBottom: 6, boxSizing: 'border-box' }}/>
                                <input value={newCrew.area} onChange={e => setNewCrew(p => ({...p, area: e.target.value}))} placeholder="Coverage area"
                                    style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.borderStrong}`, borderRadius: T.r, fontSize: 12, fontFamily: T.sans, outline: 'none', marginBottom: 8, boxSizing: 'border-box' }}/>
                                <div style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
                                    {CREW_COLORS.map(c => <div key={c} onClick={() => setNewCrew(p=>({...p,color:c}))}
                                        style={{ width: 18, height: 18, borderRadius: 3, background: c, cursor: 'pointer', outline: newCrew.color===c?`2px solid ${T.ink}`:'none', outlineOffset: 1 }}/>)}
                                </div>
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <button onClick={addCrew} style={{ flex: 1, padding: '5px 0', background: T.ink, color: '#fbf8f3', border: 'none', borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>Add</button>
                                    <button onClick={() => setShowAdd(false)} style={{ flex: 1, padding: '5px 0', background: 'transparent', color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, cursor: 'pointer', fontFamily: T.sans }}>Cancel</button>
                                </div>
                            </div>
                        ) : (
                            <button onClick={() => setShowAdd(true)}
                                style={{ width: '100%', padding: '8px 0', background: 'transparent', border: `1px dashed ${T.borderStrong}`, borderRadius: T.r, fontSize: 12.5, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans }}>
                                + New crew
                            </button>
                        )}
                    </div>
                </div>

                {/* Right — crew detail */}
                {selectedCrew ? (
                    <div>
                        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r+2, padding: '16px 18px', marginBottom: 14 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
                                <div style={{ fontSize: 16, fontWeight: 700, color: T.ink, fontFamily: T.sans }}>{selectedCrew.name}</div>
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <button onClick={() => { const clone = {...selectedCrew, id:'crew_'+Date.now(), name:selectedCrew.name+' (copy)', members:[]}; setCrews(p=>[...p,clone]); setSelectedId(clone.id); setDirty(true); }}
                                        style={{ padding: '5px 12px', background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, cursor: 'pointer', fontFamily: T.sans, color: T.ink }}>Duplicate</button>
                                    <button onClick={() => { setCrews(p=>p.filter(c=>c.id!==selectedId)); setSelectedId(crews.find(c=>c.id!==selectedId)?.id||null); setDirty(true); }}
                                        style={{ padding: '5px 12px', background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, cursor: 'pointer', fontFamily: T.sans, color: T.danger }}>Archive</button>
                                </div>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                <div>
                                    <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5, fontFamily: T.sans }}>Crew name</div>
                                    <input value={selectedCrew.name} onChange={e => updateCrew('name', e.target.value)}
                                        style={{ width: '100%', padding: '7px 10px', border: `1px solid ${T.borderStrong}`, borderRadius: T.r, fontSize: 13, fontFamily: T.sans, outline: 'none', boxSizing: 'border-box', background: T.surface }}/>
                                </div>
                                <div>
                                    <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5, fontFamily: T.sans }}>Color</div>
                                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                        {CREW_COLORS.map(c => <div key={c} onClick={() => updateCrew('color', c)}
                                            style={{ width: 22, height: 22, borderRadius: 3, background: c, cursor: 'pointer', outline: selectedCrew.color===c?`2px solid ${T.ink}`:'none', outlineOffset: 1 }}/>)}
                                    </div>
                                </div>
                                <div>
                                    <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5, fontFamily: T.sans }}>Default coverage area</div>
                                    <input value={selectedCrew.area || ''} onChange={e => updateCrew('area', e.target.value)}
                                        placeholder="e.g. Berkeley · Oakland · Alameda"
                                        style={{ width: '100%', padding: '7px 10px', border: `1px solid ${T.borderStrong}`, borderRadius: T.r, fontSize: 13, fontFamily: T.sans, outline: 'none', boxSizing: 'border-box', background: T.surface }}/>
                                </div>
                                <div>
                                    <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5, fontFamily: T.sans }}>Default vehicle</div>
                                    <select value={selectedCrew.defaultVehicle || ''} onChange={e => updateCrew('defaultVehicle', e.target.value)}
                                        style={{ width: '100%', padding: '7px 10px', border: `1px solid ${T.borderStrong}`, borderRadius: T.r, fontSize: 13, fontFamily: T.sans, outline: 'none', background: T.surface, boxSizing: 'border-box' }}>
                                        <option value="">— None —</option>
                                        {selectedCrew.defaultVehicle && !vehicles.some(v => v.id === selectedCrew.defaultVehicle) && (
                                            <option value={selectedCrew.defaultVehicle} disabled>{heldVehicleLabel(vehiclesRead, vehiclesError)}</option>
                                        )}
                                        {vehicles.map(v => <option key={v.id} value={v.id}>{v.name} ({v.type})</option>)}
                                    </select>
                                    {vehiclesError && <div role="alert" style={{ marginTop: 5, fontSize: 11.5, color: T.danger, lineHeight: 1.4, fontFamily: T.sans }}>{vehiclesError}</div>}
                                </div>
                            </div>
                        </div>

                        {/* Members card — matching design spec */}
                        {(() => {
                            const memberIds = selectedCrew.members || [];
                            const memberUsers = memberIds.map(id => users.find(u => (u.id||u.name) === id) || { ...GONE_TECH, id });
                            const nonMembers = users.filter(u => !u.held && !memberIds.includes(u.id||u.name));

                            return (
                                <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r+2, padding: '16px 18px' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                                        <div>
                                            <div style={{ fontSize: 13, fontWeight: 700, color: T.ink, fontFamily: T.sans }}>Members</div>
                                            <div style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>Techs assigned to this crew. Crew lead is starred.</div>
                                        </div>
                                        <button onClick={() => setShowAddMember(p => !p)}
                                            style={{ padding: '5px 12px', background: T.surface2, border: `1px solid ${T.borderStrong}`, borderRadius: T.r, fontSize: 12.5, fontWeight: 600, color: T.ink, cursor: 'pointer', fontFamily: T.sans }}>
                                            + Add member
                                        </button>
                                    </div>

                                    {techsError ? (
                                        <div role="alert" style={{ padding: '10px 12px', color: T.danger, fontSize: 12.5, lineHeight: 1.45, fontFamily: T.sans, border: `1px solid ${T.danger}`, borderRadius: T.r, background: 'rgba(156,58,46,0.08)' }}>
                                            {techsError}
                                        </div>
                                    ) : !techsRead ? (
                                        <div style={{ padding: '10px 12px', color: T.inkMuted, fontSize: 12.5, fontStyle: 'italic', fontFamily: T.sans }}>The technicians are still being read.</div>
                                    ) : memberUsers.length === 0 ? (
                                        <div style={{ padding: '1.5rem', textAlign: 'center', color: T.inkMuted, fontSize: 12.5, fontStyle: 'italic', fontFamily: T.sans, border: `1px dashed ${T.borderStrong}`, borderRadius: T.r }}>
                                            No members yet. Click "+ Add member" to assign techs to this crew.
                                        </div>
                                    ) : (
                                        <div style={{ border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden' }}>
                                            {/* Header */}
                                            <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 110px 100px 1.2fr 80px 28px', gap: 10, padding: '8px 12px', background: T.surface2, fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.5, fontFamily: T.sans }}>
                                                <div>Tech</div><div>Role</div><div>License</div><div>Top skills</div><div>Hours</div><div/>
                                            </div>
                                            {/* Member rows */}
                                            {memberUsers.map((u, i) => {
                                                const uid = u.id || u.name;
                                                const isLead = selectedCrew.lead === uid;
                                                const userSkills = skillsOf(u, skills, 3);
                                                const hoursUsed = u.hoursThisWeek || 0;
                                                const hoursCap  = u.hoursCap || 40;
                                                const over = hoursUsed > hoursCap;
                                                return (
                                                    <div key={uid} style={{ display: 'grid', gridTemplateColumns: '1.4fr 110px 100px 1.2fr 80px 28px', gap: 10, padding: '11px 12px', alignItems: 'center', fontSize: 12.5, fontFamily: T.sans, borderTop: i > 0 ? `1px solid ${T.border}` : 'none', background: T.surface }}>
                                                        {/* Tech name + avatar */}
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                            <div style={{ width: 30, height: 30, borderRadius: '50%', background: u.held ? T.inkMuted : T.ink, color: '#fbf8f3', fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                                                {initialsOf(u)}
                                                            </div>
                                                            <div>
                                                                <div style={{ fontWeight: 600, color: u.held ? T.inkMuted : T.ink }}>
                                                                    {memberWords(u)} {isLead && <span style={{ color: T.goldInk, fontSize: 13 }}>★</span>}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        {/* Role / make lead */}
                                                        <div>
                                                            <button onClick={() => updateCrew('lead', isLead ? null : uid)} disabled={!!u.held && !isLead}
                                                                style={{ fontSize: 11, padding: '2px 8px', borderRadius: 3,
                                                                    border: `1px solid ${isLead ? T.goldInk : T.border}`,
                                                                    background: isLead ? `${T.goldInk}14` : 'transparent',
                                                                    color: isLead ? T.goldInk : T.inkMid, cursor: u.held && !isLead ? 'default' : 'pointer', opacity: u.held && !isLead ? 0.5 : 1, fontFamily: T.sans }}>
                                                                {isLead ? 'Crew lead' : 'Tech'}
                                                            </button>
                                                        </div>
                                                        {/* License */}
                                                        <div>
                                                            <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 3, background: `${T.info}14`, color: T.info, fontWeight: 600 }}>
                                                                {u.dispatchLicense || '—'}
                                                            </span>
                                                        </div>
                                                        {/* Skills */}
                                                        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                                                            {userSkills.map(s => (
                                                                <span key={s.id} style={{ fontSize: 10, padding: '1px 6px', borderRadius: 8, background: `${s.color}14`, color: s.color, fontWeight: 600, border: `1px solid ${s.color}30` }}>{s.name}</span>
                                                            ))}
                                                            {(u.dispatchSkills||[]).length > 3 && <span style={{ fontSize: 10, color: T.inkMuted }}>+{(u.dispatchSkills||[]).length - 3}</span>}
                                                        </div>
                                                        {/* Hours bar */}
                                                        <div>
                                                            <div style={{ fontSize: 10.5, fontFamily: 'ui-monospace,Menlo,monospace', color: over ? T.danger : T.inkMid, marginBottom: 2 }}>
                                                                {hoursUsed}/{hoursCap}h
                                                            </div>
                                                            <div style={{ height: 3, background: T.surface2, borderRadius: 2, overflow: 'hidden' }}>
                                                                <div style={{ height: '100%', width: `${Math.min(hoursUsed/hoursCap,1)*100}%`, background: over ? T.danger : hoursUsed >= hoursCap*0.9 ? T.warn : T.ok }}/>
                                                            </div>
                                                        </div>
                                                        {/* Kebab — remove from crew */}
                                                        <button onClick={() => toggleMember(uid)}
                                                            title="Remove from crew"
                                                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.inkMuted, fontSize: 13, padding: 0, fontFamily: T.sans }}
                                                            onMouseEnter={e=>e.currentTarget.style.color=T.danger}
                                                            onMouseLeave={e=>e.currentTarget.style.color=T.inkMuted}>×</button>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}

                                    {/* Add member picker — inline expandable */}
                                    {showAddMember && techsRead && !techsError && (
                                        <div style={{ marginTop: 12 }}>
                                            {nonMembers.length === 0 ? (
                                                <div style={{ fontSize: 12.5, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans, padding: '8px 0' }}>All dispatch-enabled techs are already in this crew.</div>
                                            ) : (
                                                <div style={{ border: `1px solid ${T.borderStrong}`, borderRadius: T.r, overflow: 'hidden', background: T.surface }}>
                                                    <div style={{ padding: '8px 12px', background: T.surface2, fontSize: 11, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.5, fontFamily: T.sans }}>
                                                        Available techs — click to add
                                                    </div>
                                                    {nonMembers.map((u, i) => {
                                                        const userSkills = skillsOf(u, skills, 2);
                                                        return (
                                                            <div key={u.id||u.name}
                                                                onClick={() => { toggleMember(u.id||u.name); }}
                                                                style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderTop: i > 0 ? `1px solid ${T.border}` : 'none', cursor: 'pointer', transition: 'background 80ms' }}
                                                                onMouseEnter={e=>e.currentTarget.style.background=T.surface2}
                                                                onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
                                                                <div style={{ width: 30, height: 30, borderRadius: '50%', background: T.ink, color: '#fbf8f3', fontSize: 10, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                                                    {(u.name||'?').split(' ').map(w=>w[0]).join('').slice(0,2)}
                                                                </div>
                                                                <div style={{ flex: 1, minWidth: 0 }}>
                                                                    <div style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>{u.name}</div>
                                                                    <div style={{ display: 'flex', gap: 5, marginTop: 2, alignItems: 'center', flexWrap: 'wrap' }}>
                                                                        <span style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans }}>{u.dispatchLicense || '—'}</span>
                                                                        {userSkills.map(s => (
                                                                            <span key={s.id} style={{ fontSize: 10, padding: '1px 6px', borderRadius: 8, background: `${s.color}14`, color: s.color, fontWeight: 600, border: `1px solid ${s.color}30` }}>{s.name}</span>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                                <span style={{ fontSize: 12, color: T.ok, fontWeight: 700, fontFamily: T.sans, flexShrink: 0 }}>+ Add</span>
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            );
                        })()}
                    </div>
                ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r+2, color: T.inkMuted, fontSize: 13, fontStyle: 'italic', fontFamily: T.sans }}>
                        Select a crew to edit its members and settings.
                    </div>
                )}
            </div>
        </CategoryDetailChrome>
    );
};
