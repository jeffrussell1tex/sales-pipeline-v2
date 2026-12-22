// settings/company/CompanyCalendarDetail.jsx
import React, { useState, useEffect, useRef } from 'react';
import { dbFetch, dbWrite, requestOrg, stillOrg } from '../../../utils/storage';
import { putSettings, settingsSaid } from '../shared/saveSettings.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { useTyped } from '../shared/useTyped.js';
import { STILL_SAVING } from '../../../utils/settingsRevs.js';
import { readRefusal, failureWords, maybeSaid } from '../../../utils/refusalWords.js';
import { T } from '../shared/tokens.js';
import { CSectionCard, DetailPageChrome } from '../shared/form.jsx';
import { plural } from '../../../utils/plural.js';
import { LIcon } from '../shared/ui.jsx';
import { MONTHS_SHORT, MONTHS_FULL } from './constants.js';
import { useApp } from '../../../AppContext';
import { startCalendarConnect } from '../../../utils/calendarConnect.js';
import { calendarReturnMessage } from '../../../utils/calendarReturn.js';

const FEDERAL_HOLIDAYS = [
    { date:'Jan 1',  name:"New Year's Day",                source:'US · Federal', type:'observed' },
    { date:'Jan 20', name:'Martin Luther King Jr. Day',    source:'US · Federal', type:'observed' },
    { date:'Feb 17', name:"Presidents' Day",               source:'US · Federal', type:'observed' },
    { date:'May 26', name:'Memorial Day',                  source:'US · Federal', type:'observed' },
    { date:'Jun 19', name:'Juneteenth',                    source:'US · Federal', type:'observed' },
    { date:'Jul 4',  name:'Independence Day (obs.)',       source:'US · Federal', type:'observed' },
    { date:'Sep 1',  name:'Labor Day',                     source:'US · Federal', type:'observed' },
    { date:'Nov 27', name:'Thanksgiving',                  source:'US · Federal', type:'observed' },
    { date:'Dec 25', name:'Christmas Day',                 source:'US · Federal', type:'observed' },
];

// Build 12-month grid
const MonthGrid = ({ m, year, allHolidays }) => {
    const first = new Date(year, m, 1).getDay();
    const days  = new Date(year, m + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < first; i++) cells.push({ empty:true });
    for (let d = 1; d <= days; d++) {
        const dateStr = `${MONTHS_SHORT[m]} ${d}`;
        const hit = allHolidays.find(h => h.date === dateStr);
        cells.push({ d, hit });
    }
    const DAYS = ['S','M','T','W','T','F','S'];
    return (
        <div style={{ minWidth:0 }}>
            <div style={{ fontSize:10.5, fontWeight:700, color:T.ink, marginBottom:5, fontFamily:T.sans }}>{MONTHS_SHORT[m]} <span style={{ color:T.inkMuted, fontWeight:500 }}>{year}</span></div>
            <div style={{ display:'grid', gridTemplateColumns:'repeat(7,1fr)', gap:1, fontSize:9, color:T.inkMuted, marginBottom:2 }}>
                {DAYS.map((d,i) => <div key={i} style={{ textAlign:'center', padding:'1px 0', fontFamily:T.sans }}>{d}</div>)}
            </div>
            <div style={{ display:'grid', gridTemplateColumns:'repeat(7,1fr)', gap:1 }}>
                {cells.map((c,ci) => (
                    <div key={ci} style={{ aspectRatio:'1', textAlign:'center', fontSize:9.5, display:'flex', alignItems:'center', justifyContent:'center', borderRadius:2, fontFamily:T.sans,
                        color: c.hit ? (c.hit.type === 'custom' ? T.goldInk : T.ink) : T.inkMid,
                        fontWeight: c.hit ? 700 : 400,
                        background: c.hit ? (c.hit.type === 'custom' ? 'rgba(200,185,154,0.35)' : 'rgba(77,107,61,0.18)') : 'transparent',
                    }}>
                        {c.empty ? '' : c.d}
                    </div>
                ))}
            </div>
        </div>
    );
};

export const CompanyCalendarDetail = ({ settings, setSettings, onBack }) => {
    const { userRole, calConnectResult, setCalConnectResult } = useApp();
    const isAdmin = userRole === 'Admin';
    const [orgCals, setOrgCals]       = useState([]);
    const [orgCalsLoading, setOcl]    = useState(false);
    // Every write below discarded its Response. dbFetch resolves for ANY status
    // (guide 18b1), and PUT /settings is Admin-only since SVR-2, so a non-admin's
    // 403 landed in the success path: the holiday appeared in the list, nothing
    // reached the database, and it vanished on reload.
    const [calError, setCalError] = useState('');
    // The tokens as this panel opened (state §0.228): each save sends them, a landed save merges what it answered, and
    // a save refused because another landed first remounts the panel on the latest (J-B5).
    const { opened, landed, panelStale } = usePanelRevs(settings, setSettings);
    // One save at a time (JB3-8, J-B10): Add, Delete and Sync share this gate. A change while a save is out is refused
    // with STILL_SAVING, never sent behind it — it would name the token the save out is about to move, and be refused
    // against its own. A refusal opens the gate once AdminView has not taken the latest for it (a panel drawn again
    // on the latest has a gate of its own); a save that lands opens it only on the render that holds its tokens
    // (`opened` moved), so the next save names them (state §0.228).
    const inFlight = useRef(false);
    const [sending, setSending] = useState(false);   // an Add or a Delete is out: "Saving…", and the × held (state §0.375)
    useEffect(() => { inFlight.current = false; }, [opened]);

    // The app's copy follows a save that landed (guide §18b63 rule 3; state §0.375), so the list never shows a holiday the
    // database refused. A stale refusal: the panel is drawn again on the latest. An answer that proves nothing shows the
    // change and says it may have been saved, answering 'unknown' (state §0.264, the unknown-save rule, Part 5).
    const persistHolidays = async (patch, label) => {
        if (inFlight.current) { setCalError(`${label} not saved — ${STILL_SAVING}`); return false; }
        inFlight.current = true;
        setCalError(''); setSending(true);
        try {
            const answer = await putSettings(patch, opened);
            setSettings(prev => ({ ...prev, ...patch }));
            landed(answer);
            return true;
        } catch (e) {
            if (e.stale && await panelStale(e)) return false;
            const unknown = e.unknown === true;
            if (unknown) setSettings(prev => ({ ...prev, ...patch }));
            setCalError(settingsSaid(e, (e) => `${label} not saved — ${failureWords(e)}`));   // putSettings' words pass through (§0.247)
            // The gate opens only now (state §0.228): opened before panelStale answered, a change made while
            // AdminView read the latest went out with the old tokens.
            inFlight.current = false;
            return unknown ? 'unknown' : false;
        } finally { setSending(false); }
    };

    // A read that failed is no "No corporate calendar connected." (state §0.247, Part 9): it read the body with no ok
    // check, and a refusal or a 502's page read as none. Its words are its own state — never calError, which the holiday
    // saves and the disconnect clear — kept until its Close; a good read clears them. `orgCalsUnread` holds that the
    // last read failed, so the empty words stay away after the Close too, until a read lands.
    const [orgCalsError, setOrgCalsError]   = useState('');
    const [orgCalsUnread, setOrgCalsUnread] = useState(false);
    const loadOrgCals = async () => {
        setOcl(true);
        try {
            const res = await dbFetch('/.netlify/functions/calendar-connections');
            if (!res.ok) throw new Error(await readRefusal(res));
            const data = await res.json();
            setOrgCals(data.orgConnections || []);
            setOrgCalsUnread(false);
            setOrgCalsError('');
        } catch (e) {
            console.error('load org calendars', e);
            setOrgCalsUnread(true);
            setOrgCalsError(`Corporate calendars could not be read — ${failureWords(e)}`);
        }
        setOcl(false);
    };
    useEffect(() => { loadOrgCals(); /* eslint-disable-next-line */ }, []);

    // calendarConnect.js (state §0.160): the server checks the Admin, from the sign-in.
    const connectCorporateCalendar = () => startCalendarConnect({ provider: 'google', scope: 'org', from: 'company' });
    // The outcome of a Connect that started here (state §0.97): shown once, cleared when the panel closes.
    useEffect(() => () => { if (calConnectResult) setCalConnectResult(null); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    const disconnectCorporateCalendar = async (id) => {
        setCalError('');
        // The server requires isAdmin for scope=org. A non-admin used to see the
        // calendar disappear from the list on the next load and reappear after.
        const r = await dbWrite(`/.netlify/functions/calendar-connections?id=${encodeURIComponent(id)}&scope=org`, { method: 'DELETE' });
        // Only the server's own refusal is "not disconnected"; any other answer may have disconnected it (state §0.264, the
        // unknown-save rule, Part 5).
        // Gone already (state §0.271): an earlier Disconnect landed — done, the list read again.
        if (!r.ok && !r.landed) { setCalError(r.unknown ? maybeSaid('The calendar', 'disconnected', r.error) : `Calendar not disconnected — ${r.error}`); return; }
        loadOrgCals();
    };

    const now = new Date();
    const [year, setYear]         = useState(now.getFullYear());
    const [showForm, setShowForm] = useState(false);
    const [saving, setSaving]     = useState(false);
    const [formMonth, setFormMonth] = useState(String(now.getMonth()));
    const [formDay,   setFormDay]   = useState(String(now.getDate()));
    const [formName,  setFormName]  = useState('');
    // Text typed and not saved: the leave guards ask about it (state §0.411).
    const dayWas = useRef(formDay);   // the day the form opened with
    useTyped(showForm && (!!formName.trim() || formDay !== dayWas.current));
    const [formError, setFormError] = useState('');
    const [syncing, setSyncing]     = useState(false);
    const [syncMsg, setSyncMsg]     = useState('');

    const handleSync = async () => {
        // The gate is taken before the holidays GET (state §0.228): an Add or Delete meanwhile is refused, and the two
        // keys this sends are not moved under it.
        // Said on the red line under the Sync button, kept until its Close or the next Sync (state §0.246, Q11).
        if (inFlight.current) { setSyncMsg(`Not synced — ${STILL_SAVING}`); return; }
        inFlight.current = true;
        setSyncing(true);
        setSyncMsg('');
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        let sent = false;   // the holidays not read: nothing was saved, so nothing may have been (state §0.411)
        try {
            const res  = await dbFetch(`/.netlify/functions/holidays?year=${year}`);
            // The ok check before the body (state §0.246): a 502's page said "Unexpected token '<'"; a refusal says the
            // server's words with their ref, else "The server returned N.".
            const why  = res.ok ? '' : await readRefusal(res);
            const data = res.ok ? await res.json() : null;
            if (!stillOrg(askedOrg)) { inFlight.current = false; return; }
            if (why) throw new Error(why);
            if (!data || !data.holidays) throw new Error('No holidays in response');
            // Merge: keep custom holidays, replace all observed/federal entries with fresh API data
            const fresh = data.holidays; // observed entries from API
            const preserved = customHolidays; // user-added custom entries survive
            const merged = [...fresh, ...preserved].sort((a, b) => {
                const toMs = s => { try { return new Date(`${s} ${year}`).getTime(); } catch { return 0; } };
                return toMs(a.date) - toMs(b.date);
            });
            // Store fresh federal list separately so FEDERAL_HOLIDAYS const stays in sync
            // putSettings throws on non-2xx, so this reaches the catch below. The
            // old bare dbFetch did not, and a rejected save still reported
            // "✓ Synced N federal holidays".
            const patch = { customHolidays: preserved, federalHolidays: fresh };
            sent = true;
            try {
                const answer = await putSettings(patch, opened);
                setSettings(prev => ({ ...prev, ...patch }));   // the copy follows the save (state §0.375)
                landed(answer);
            } catch (e) {
                // The gate stays shut while AdminView reads the latest (state §0.228); not taken, the refusal goes
                // on to the catch below, which opens it.
                if (e.stale && await panelStale(e)) return;
                // An answer that proves nothing shows the synced lists (state §0.264, the unknown-save rule, Part 5).
                if (e.unknown === true) setSettings(prev => ({ ...prev, ...patch }));
                throw e;
            }
            // The success's timer clears only its own words, never a later failure (Q10).
            const done = `✓ Synced ${fresh.length} federal holidays for ${year}`;
            setSyncMsg(done);
            setTimeout(() => setSyncMsg(m => (m === done ? '' : m)), 4000);
        } catch (err) {
            inFlight.current = false;   // the GET failed or the save was refused: the gate opens at once
            // An answer that could not be read after an org switch (a 200's page, not JSON) says nothing (state §0.175).
            if (!stillOrg(askedOrg)) return;
            console.error('sync holidays error', err);
            // The house words, kept until its Close or the next Sync — never on a timer (state §0.246, Q11).
            // A save whose answer proved nothing says putSettings' may-have sentence as it is (state §0.264, Part 5).
            const notSynced = (e) => `Failed to sync — ${failureWords(e)}`;
            setSyncMsg(sent ? settingsSaid(err, notSynced) : notSynced(err));
        }
        setSyncing(false);
    };

    const customHolidays = settings?.customHolidays || [];
    const federalHolidays = settings?.federalHolidays?.length ? settings.federalHolidays : FEDERAL_HOLIDAYS;
    const allHolidays    = [...federalHolidays, ...customHolidays].sort((a, b) => {
        const toDate = s => { try { return new Date(`${s} ${year}`); } catch { return new Date(0); } };
        return toDate(a.date) - toDate(b.date);
    });

    const resetForm = () => { setFormName(''); setFormMonth(String(now.getMonth())); setFormDay('1'); dayWas.current = '1'; setFormError(''); setShowForm(false); };

    const handleAddHoliday = async () => {
        if (!formName.trim()) { setFormError('Name is required.'); return; }
        const day = parseInt(formDay);
        const month = parseInt(formMonth);
        if (!day || day < 1 || day > 31) { setFormError('Enter a valid day.'); return; }
        const dateStr = `${MONTHS_SHORT[month]} ${day}`;
        const newHoliday = { date: dateStr, name: formName.trim(), source: 'Custom', type: 'custom' };
        const updated = [...customHolidays, newHoliday];
        setSaving(true);
        const ok = await persistHolidays({ customHolidays: updated }, 'Holiday');
        setSaving(false);
        // Refused: keep the form open so the entry is not lost. 'unknown' closes it too (state §0.264, the unknown-save
        // rule, Part 5): the holiday stays on the list as sent, and a second Save would add it twice.
        if (ok) resetForm();
    };

    const handleDeleteHoliday = async (holiday) => {
        const updated = customHolidays.filter(h => !(h.date === holiday.date && h.name === holiday.name));
        await persistHolidays({ customHolidays: updated }, 'Holiday deletion');
    };

    const fedCount    = federalHolidays.length;
    const customCount = allHolidays.filter(h => h.type === 'custom').length;
    const inpStyle    = { padding:'7px 10px', background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, color:T.ink, fontFamily:T.sans, outline:'none', width:'100%', boxSizing:'border-box' };
    const selStyle    = { ...inpStyle, appearance:'none', cursor:'pointer',
        backgroundImage:`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238a8378' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E")`,
        backgroundRepeat:'no-repeat', backgroundPosition:'right 8px center', paddingRight:26 };

    return (
        <DetailPageChrome
            crumb="Company calendar" title="Company calendar"
            subtitle="Shared org-wide holidays and events"
            statusDetail={sending ? 'Saving…' : `${plural(allHolidays.length, 'holiday')} · ${year}`}
            onBack={onBack} dirty={false} onCancel={onBack} disablePrimary={true}
            primaryAction={() => {}} primaryLabel=""
            rightActions={
                <button onClick={() => { setShowForm(v => !v); }}
                    style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'7px 14px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                    + Add holiday
                </button>
            }
        >
            {/* A failed write must be visible here, not only in the console.
                DetailPageChrome has no error prop. A refused change never reached the list;
                one whose answer proved nothing is shown, and said so (state §0.264). */}
            {calError && (
                <div style={{ padding:'10px 14px', marginBottom:14, background:'rgba(156,58,46,0.08)',
                    border:`1px solid ${T.danger}`, borderRadius:T.r, color:T.danger,
                    fontSize:12.5, fontFamily:T.sans }}>
                    {calError}
                </div>
            )}
            {calConnectResult && calConnectResult.from === 'company' && (
                <div style={{ padding:'10px 14px', marginBottom:14,
                    background: calConnectResult.status === 'success' ? 'rgba(77,107,61,0.08)' : 'rgba(156,58,46,0.08)',
                    border:`1px solid ${calConnectResult.status === 'success' ? T.ok : T.danger}`, borderRadius:T.r,
                    color: calConnectResult.status === 'success' ? T.ok : T.danger, fontSize:12.5, fontFamily:T.sans }}>
                    {calendarReturnMessage(calConnectResult)}
                </div>
            )}

            {/* Add holiday inline form */}
            {showForm && (
                <div style={{ background:T.surface, border:`1px solid ${T.borderStrong}`, borderRadius:T.r+2, padding:16, marginBottom:14, boxShadow:'0 2px 12px rgba(42,38,34,0.1)' }}>
                    <div style={{ fontSize:13, fontWeight:700, color:T.ink, marginBottom:12, fontFamily:T.sans }}>Add custom holiday</div>
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 80px 1fr auto auto', gap:10, alignItems:'flex-end' }}>
                        <div>
                            <label style={{ fontSize:11, fontWeight:600, color:T.inkMid, display:'block', marginBottom:4, fontFamily:T.sans }}>Month</label>
                            <select value={formMonth} onChange={e => setFormMonth(e.target.value)} style={selStyle}>
                                {MONTHS_FULL.map((m,i) => <option key={i} value={String(i)}>{m}</option>)}
                            </select>
                        </div>
                        <div>
                            <label style={{ fontSize:11, fontWeight:600, color:T.inkMid, display:'block', marginBottom:4, fontFamily:T.sans }}>Day</label>
                            <input type="number" min="1" max="31" value={formDay} onChange={e => { setFormDay(e.target.value); setFormError(''); }} style={inpStyle}/>
                        </div>
                        <div>
                            <label style={{ fontSize:11, fontWeight:600, color:T.inkMid, display:'block', marginBottom:4, fontFamily:T.sans }}>Name</label>
                            <input type="text" placeholder="e.g. Company offsite" value={formName} onChange={e => { setFormName(e.target.value); setFormError(''); }}
                                style={inpStyle} onKeyDown={e => { if (e.key === 'Enter') handleAddHoliday(); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) resetForm(); }}/>
                        </div>
                        <button onClick={handleAddHoliday} disabled={saving}
                            style={{ padding:'7px 16px', background: saving ? T.borderStrong : T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor: saving ? 'default' : 'pointer', fontFamily:T.sans, whiteSpace:'nowrap', alignSelf:'flex-end' }}>
                            {saving ? 'Saving…' : 'Save'}
                        </button>
                        <button onClick={resetForm}
                            style={{ padding:'7px 12px', background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans, alignSelf:'flex-end' }}>
                            Cancel
                        </button>
                    </div>
                    {formError && <div style={{ fontSize:11.5, color:T.danger, marginTop:8, fontFamily:T.sans }}>{formError}</div>}
                </div>
            )}

            {/* Year strip */}
            <div style={{ display:'flex', alignItems:'center', gap:14, marginBottom:14, padding:'12px 16px', background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, flexWrap:'wrap' }}>
                <div style={{ display:'inline-flex', background:T.surface2, border:`1px solid ${T.border}`, borderRadius:20, padding:2 }}>
                    {[year-1, year, year+1].map(y => (
                        <div key={y} onClick={() => setYear(y)} style={{ padding:'5px 14px', fontSize:12.5, fontWeight:600, cursor:'pointer', borderRadius:20, fontFamily:T.sans,
                            color: y === year ? '#fbf8f3' : T.inkMid,
                            background: y === year ? T.ink : 'transparent' }}>{y}</div>
                    ))}
                </div>
                <div style={{ width:1, height:20, background:T.border }}/>
                <div style={{ display:'flex', gap:18 }}>
                    {[{ k:'Total holidays', v:String(allHolidays.length), c:T.ink },{ k:'Federal (US)', v:String(fedCount), c:T.ok },{ k:'Custom', v:String(customCount), c:T.goldInk }].map((s,i) => (
                        <div key={i}>
                            <div style={{ fontSize:10, fontWeight:600, color:T.inkMuted, letterSpacing:0.5, textTransform:'uppercase', fontFamily:T.sans }}>{s.k}</div>
                            <div style={{ fontSize:15, fontWeight:700, color:s.c, fontFamily:T.serif, fontStyle:'italic' }}>{s.v}</div>
                        </div>
                    ))}
                </div>
                <div style={{ flex:1 }}/>
                <div style={{ display:'flex', flexDirection:'column', alignItems:'flex-end', gap:4 }}>
                    <button onClick={handleSync} disabled={syncing}
                        style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'7px 14px', background: syncing ? T.borderStrong : T.surface, color: syncing ? T.inkMuted : T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor: syncing ? 'default' : 'pointer', fontFamily:T.sans, transition:'all 120ms' }}>
                        <LIcon name="refresh" size={13} color={syncing ? T.inkMuted : T.ink}/> {syncing ? 'Syncing…' : 'Sync federal holidays'}
                    </button>
                    {syncMsg && <div role={syncMsg.startsWith('✓') ? undefined : 'alert'} style={{ display:'flex', alignItems:'center', gap:8, fontSize:11, color: syncMsg.startsWith('✓') ? T.ok : T.danger, fontFamily:T.sans, fontWeight:600 }}>{syncMsg}{!syncMsg.startsWith('✓') && <button onClick={() => setSyncMsg('')} style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>Close</button>}</div>}
                </div>
            </div>

            <CSectionCard title="Corporate calendar (Google)" description="Connect a shared company Google calendar. Its events appear on every user's Home calendar alongside their own — each user can toggle Mine / Corporate / Both.">
                {orgCals.length > 0 ? (
                    <div>
                        {orgCals.map(c => (
                            <div key={c.id} style={{ display:'flex', alignItems:'center', gap:12, padding:'10px 0', borderBottom:`1px solid ${T.border}` }}>
                                <div style={{ width:34, height:34, borderRadius:T.r, background:'#fff', border:`1px solid ${T.border}`, display:'flex', alignItems:'center', justifyContent:'center', fontSize:13, fontWeight:700, color:'#4285f4' }}>G</div>
                                <div style={{ flex:1, minWidth:0 }}>
                                    <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{c.calendarEmail || 'Google calendar'}</div>
                                    <div style={{ fontSize:11.5, color:T.inkMuted, fontFamily:T.sans }}>Corporate · connected{c.connectedAt ? ' ' + new Date(c.connectedAt).toLocaleDateString() : ''}</div>
                                </div>
                                {isAdmin && (
                                    <button onClick={() => disconnectCorporateCalendar(c.id)} style={{ padding:'5px 10px', fontSize:11, fontWeight:600, background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>Disconnect</button>
                                )}
                            </div>
                        ))}
                    </div>
                ) : !orgCalsUnread && (
                    <div style={{ fontSize:13, color:T.inkMid, fontFamily:T.sans }}>
                        {orgCalsLoading ? 'Loading…' : 'No corporate calendar connected. Events from a connected company calendar show on every user’s Home calendar.'}
                    </div>
                )}
                {orgCalsError && (
                    <div role="alert" style={{ display:'flex', alignItems:'flex-start', gap:12, marginTop: orgCals.length > 0 ? 10 : 0, padding:'10px 14px', background:'rgba(156,58,46,0.08)', border:`1px solid ${T.danger}`, borderRadius:T.r, color:T.danger, fontSize:12.5, fontFamily:T.sans }}>
                        <span style={{ flex:1, minWidth:0 }}>{orgCalsError}</span>
                        <button onClick={() => setOrgCalsError('')} style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>Close</button>
                    </div>
                )}
                {isAdmin && (
                    <button onClick={connectCorporateCalendar} style={{ marginTop:14, display:'inline-flex', alignItems:'center', gap:6, padding:'7px 14px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                        <LIcon name="calendar" size={13}/> {orgCals.length > 0 ? 'Connect another corporate calendar' : 'Connect corporate Google calendar'}
                    </button>
                )}
                {!isAdmin && <div style={{ marginTop:10, fontSize:11.5, color:T.inkMuted, fontFamily:T.sans }}>Only an admin can connect or disconnect the corporate calendar.</div>}
            </CSectionCard>

            <div style={{ display:'grid', gridTemplateColumns:'1fr 440px', gap:20 }}>
                {/* Calendar grid */}
                <CSectionCard title={`Calendar ${year}`} description="Federal holidays auto-sync from the US holiday list. Custom entries are highlighted in gold.">
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:14 }}>
                        {Array.from({ length:12 }).map((_,m) => <MonthGrid key={m} m={m} year={year} allHolidays={allHolidays}/>)}
                    </div>
                    <div style={{ marginTop:14, display:'flex', gap:18, fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>
                        <span style={{ display:'inline-flex', alignItems:'center', gap:5 }}>
                            <span style={{ width:10, height:10, background:'rgba(77,107,61,0.4)', borderRadius:2, display:'inline-block' }}/>Observed holiday
                        </span>
                        <span style={{ display:'inline-flex', alignItems:'center', gap:5 }}>
                            <span style={{ width:10, height:10, background:'rgba(200,185,154,0.7)', borderRadius:2, display:'inline-block' }}/>Custom company event
                        </span>
                    </div>
                </CSectionCard>

                <div>
                    {/* Holiday list */}
                    <CSectionCard title="Holidays & events" description={null}>
                        <div style={{ maxHeight:520, overflowY:'auto', border:`1px solid ${T.border}`, borderRadius:T.r }}>
                            {allHolidays.length === 0 && (
                                <div style={{ padding:'2rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>No holidays yet.</div>
                            )}
                            {allHolidays.map((h,i) => (
                                <div key={`${h.date}-${h.name}`} style={{ padding:'10px 12px', display:'flex', alignItems:'center', gap:10, borderBottom: i < allHolidays.length-1 ? `1px solid ${T.border}` : 'none', background: h.type === 'custom' ? 'rgba(200,185,154,0.08)' : T.surface }}>
                                    <div style={{ width:46, fontFamily:T.serif, fontStyle:'italic', fontSize:13, fontWeight:700, color:T.ink, flexShrink:0 }}>{h.date}</div>
                                    <div style={{ flex:1, minWidth:0 }}>
                                        <div style={{ fontSize:12.5, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{h.name}</div>
                                        <div style={{ fontSize:10.5, color:T.inkMuted, marginTop:1, fontFamily:T.sans }}>{h.source}</div>
                                    </div>
                                    {h.type === 'custom' ? (
                                        <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                                            <span style={{ fontSize:9.5, fontWeight:700, color:T.goldInk, background:'rgba(200,185,154,0.35)', padding:'2px 6px', borderRadius:2, letterSpacing:0.3, fontFamily:T.sans }}>CUSTOM</span>
                                            <button onClick={() => handleDeleteHoliday(h)} title="Remove" disabled={sending || syncing}
                                                style={{ background:'none', border:'none', cursor: sending || syncing ? 'default' : 'pointer', opacity: sending || syncing ? 0.4 : 1, color:T.inkMuted, fontSize:15, lineHeight:1, padding:'0 2px', fontFamily:T.sans }}
                                                onMouseEnter={e => e.currentTarget.style.color = T.danger}
                                                onMouseLeave={e => e.currentTarget.style.color = T.inkMuted}>×</button>
                                        </div>
                                    ) : (
                                        <LIcon name="lock" size={12} color={T.inkMuted}/>
                                    )}
                                </div>
                            ))}
                        </div>
                    </CSectionCard>

                    {/* Connected sources */}
                    <CSectionCard title="Connected holiday sources" description="Auto-populate federal holidays by region. Manually added custom events stay on top.">
                        {[
                            { name:'United States · Federal',  on:true,  count:'9 holidays' },
                            { name:'Canada · Federal',         on:false, count:'—' },
                            { name:'United Kingdom · Bank',    on:false, count:'—' },
                            { name:`Google Calendar · ${settings?.companySupportEmail || 'holidays@accelerep.com'}`, on:!!(settings?.googleCalendarConnected), count: settings?.googleCalendarConnected ? 'Synced recently' : '—' },
                        ].map((s,i) => (
                            <div key={i} style={{ padding:'10px 12px', display:'flex', alignItems:'center', gap:10, borderBottom: i < 3 ? `1px solid ${T.border}` : 'none' }}>
                                <div style={{ width:8, height:8, borderRadius:'50%', background: s.on ? T.ok : T.border, flexShrink:0 }}/>
                                <div style={{ flex:1, fontSize:12.5, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{s.name}</div>
                                <div style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{s.count}</div>
                                <span style={{ fontSize:11, fontWeight:600, color: s.on ? T.inkMid : T.goldInk, cursor:'pointer', fontFamily:T.sans }}>{s.on ? 'Disconnect' : 'Connect'}</span>
                            </div>
                        ))}
                    </CSectionCard>
                </div>
            </div>
        </DetailPageChrome>
    );
};
