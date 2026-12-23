// settings/data/ExportDetail.jsx
import React, { useState, useEffect, useRef } from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { useApp } from '../../../AppContext';
import { dbFetch, dbWrite, requestOrg, stillOrg } from '../../../utils/storage';
import { readRefusal, failureWords, refusalWords, heardRefusal, landedBefore, maybeSaid, writeRefusalOf, refusalError, unknownOf } from '../../../utils/refusalWords.js';
import { T } from '../shared/tokens.js';
import { todayLocal, agoWords } from '../../../utils/dateLocal';
import { runByWords } from '../../../utils/runMaker.js';   // who ran an export, by member name (state §0.337)
import { slaWordsOf } from '../../../utils/dsrSla.js';   // a GDPR request's days left, counted here (state §0.338)
import { erasureSubjectRefusal, reopenRefusal, REASON_MAX, COMPLETE_DELETES_NOTHING } from '../../../utils/dsrRules.js';   // what a request may be saved as (state §0.341)
import { DataCard, DPill, DataCrumb, DataTitle, DataBtn, DataModal, DataModalHead, DataModalFoot, FieldRefusal, HELD_VALUE, heldShown } from './shared.jsx';
import TimeDropdown from '../../../components/ui/TimeDropdown';
import { COLUMN_MAX } from '../../../utils/columnFit.js';
import { overStored, keptSaid } from '../../../utils/createResend.js';
import { subjectAddress } from '../../../utils/emailAddresses.js';
import { backupWhen } from '../../../utils/backupSchedule.js';
import { browserZone } from './BackupDetail.jsx';
import { downloadByLink } from '../../../utils/signedDownload.js';   // a run's file by a short signed link (state §0.342)
import { pressNoticeOf } from '../../../utils/pressNotice.js';
// A schedule runs (state §0.342; Jeff, 8 Dec: "Picked Admins", "Stored, emailed link", "Next slot after save", "It
// stops", "7 days", "Yes, once", "Skip the presser"): what a save may send is the server's own rule, asked first
// (exportScheduleRefusal over scheduleSaveDecided); a run's words are exportRun.js's.
import { EXPORT_SCOPES, RUN_FORMATS, EXPORT_DESTINATIONS, EXPORT_FREQUENCIES, WEEKDAYS, MONTH_DAY_MAX, EXPORT_RUN_EVERY_MIN, EXPORT_FILE_DAYS,
    NEW_EXPORT_SCHEDULE, EXPORT_SCHEDULE_FIELDS, readExportCadence, nextExportSlot, exportDueSlot, exportSlotDue, recipientStanding, recipientEligible,
    exportScheduleChanges, exportScheduleRefusal, scheduleStateOf } from '../../../utils/exportSchedule.js';
import { runStatusOf, runFileOf } from '../../../utils/exportRun.js';

// A create an earlier press landed (state §0.264, the unknown-save rule, Part 5 — a 409 `code: 'idInUse'`, this org's):
// its row as stored, read again from its list by id — null when the list could not be read or does not hold it.
const storedRowOf = async (url, listKey, id) => {
    try {
        const res = await dbFetch(url);
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        return (Array.isArray(data?.[listKey]) && data[listKey].find(r => r && r.id === id)) || null;
    } catch { return null; }
};

const FL = ({ label, children }) => (<div><label style={{ display:'block', fontSize:11.5, fontWeight:600, color:T.inkMid, marginBottom:5 }}>{label}</label>{children}</div>);
const FLm = ({ label, children }) => (<div style={{ marginBottom:14 }}><label style={{ display:'block', fontSize:11.5, fontWeight:600, color:T.inkMid, marginBottom:5 }}>{label}</label>{children}</div>);

// ── A scheduled export's window (state §0.342; Jeff, 8 Dec: "Picked Admins", "Stored, emailed link", "Next slot after
// save", "It stops", "7 days") ── at module scope, its data as props (CLAUDE.md: never a component inside another).
const selSt = { width:'100%', padding:'8px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:T.sans, outline:'none', background:T.surface, appearance:'none', cursor:'pointer' };
const inpSt = { width:'100%', padding:'8px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:T.sans, outline:'none', background:T.surface, boxSizing:'border-box' };
const scopeWords = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const MONTH_DAYS = Array.from({ length: MONTH_DAY_MAX }, (_, i) => i + 1);
const nameOfId = (roster, id) => (roster || []).find(m => m && m.id === id) || null;
// What the window holds of a schedule, beside its name: the fields an Edit may send (exportSchedule.js EXPORT_SCHEDULE_FIELDS).
// A schedule's fields as they are stored: a day its frequency has no use for is none (scheduleSaveDecided), whom it emails in no order.
const asStored = (s) => ({ ...s, weekday: s.frequency === 'Weekly' ? s.weekday ?? null : null, dayOfMonth: s.frequency === 'Monthly' ? s.dayOfMonth ?? null : null,
    recipientIds: [...(s.recipientIds || [])].sort() });
const draftOf = (s) => ({ scope: s.scope, format: s.format, destination: s.destination, frequency: s.frequency ?? null, weekday: s.weekday ?? null,
    dayOfMonth: s.dayOfMonth ?? null, timeUtc: s.timeUtc ?? null, recipientIds: Array.isArray(s.recipientIds) ? s.recipientIds : [] });
export const RUN_HINT = `It runs within about ${EXPORT_RUN_EVERY_MIN} minutes of its time. A new schedule, or one turned on again, first runs at its next time after the save — never at once; a run missed while the job was down runs once, late.`;

// When it runs: Frequency, the weekday (Weekly) or the day 1–28 (Monthly), the time in UTC by the house TimeDropdown
// (never the native time input), and the next run in the member's own time. A value the lists lack is drawn as itself, disabled.
export const ExportScheduleFields = ({ draft, onChange, held, zone, said, enabled = true }) => {
    const freqOk = EXPORT_FREQUENCIES.includes(draft.frequency);
    const weekdayOk = Number.isInteger(draft.weekday) && draft.weekday >= 0 && draft.weekday <= 6;
    const dayOk = MONTH_DAYS.includes(draft.dayOfMonth);
    const read = readExportCadence(draft);
    const next = read.cadence ? nextExportSlot(read.cadence, new Date(), null) : null;
    const nextWords = next ? backupWhen(next, zone) : null;
    return (
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:14, gridColumn:'span 2' }}>
            <FL label="Frequency">
                <select value={freqOk ? draft.frequency : HELD_VALUE} onChange={e => onChange('frequency', e.target.value)} style={selSt}>
                    {!freqOk && <option value={HELD_VALUE} disabled>{held ? `${heldShown(held)} (saved before exports ran on a schedule — pick one)` : 'None picked'}</option>}
                    {EXPORT_FREQUENCIES.map(f => <option key={f} value={f}>{f}</option>)}
                </select>
                {said('frequency')}
            </FL>
            {draft.frequency === 'Weekly' && (
                <FL label="Day of the week (UTC)">
                    <select value={weekdayOk ? String(draft.weekday) : HELD_VALUE} onChange={e => onChange('weekday', Number(e.target.value))} style={selSt}>
                        {!weekdayOk && <option value={HELD_VALUE} disabled>{draft.weekday == null ? 'No day picked' : `${heldShown(draft.weekday)} (not a day of the week)`}</option>}
                        {WEEKDAYS.map((d, i) => <option key={d} value={String(i)}>{d}</option>)}
                    </select>
                    {said('weekday')}
                </FL>
            )}
            {draft.frequency === 'Monthly' && (
                <FL label="Day of the month (UTC)">
                    <select value={dayOk ? String(draft.dayOfMonth) : HELD_VALUE} onChange={e => onChange('dayOfMonth', Number(e.target.value))} style={selSt}>
                        {!dayOk && <option value={HELD_VALUE} disabled>{draft.dayOfMonth == null ? 'No day picked' : `${heldShown(draft.dayOfMonth)} (not a day from 1 to ${MONTH_DAY_MAX})`}</option>}
                        {MONTH_DAYS.map(d => <option key={d} value={String(d)}>{d}</option>)}
                    </select>
                    {said('dayOfMonth')}
                </FL>
            )}
            <FL label="Time of day (UTC)">
                <TimeDropdown value={typeof draft.timeUtc === 'string' ? draft.timeUtc : ''} onChange={v => { if (v) onChange('timeUtc', v); }} stepMinutes={EXPORT_RUN_EVERY_MIN} clearable={false} ariaLabel="Time of day (UTC)"/>
                {said('timeUtc')}
            </FL>
            <div style={{ gridColumn:'1 / -1', fontSize:12, color:T.inkMid }}>
                {enabled === false && read.cadence ? 'Paused — it runs at its time once enabled.' : nextWords ? `Next run: ${nextWords} your time (${zone}).` : read.notes.join(' ')}
                <div style={{ marginTop:4, color:T.inkMuted }}>{RUN_HINT}</div>
            </div>
        </div>
    );
};

// Whom it emails: the active Admins first (one with no address that reaches them listed as skipped until they have one);
// a held pick that is no longer one drawn after them by name — never an id — untickable anew, only unticked.
export const RecipientsPicker = ({ ids, roster, onChange, said }) => {
    const picked = new Set(ids);
    const live = (roster || []).filter(recipientEligible);
    const held = ids.filter(id => !live.some(m => m.id === id));
    const toggle = (id, on) => onChange(on ? [...ids, id] : ids.filter(x => x !== id));
    const row = (key, label, checked, disabled, onTick) => (
        <label key={key} style={{ display:'flex', alignItems:'center', gap:8, fontSize:12.5, color: disabled && !checked ? T.inkMuted : T.ink, padding:'3px 0', cursor: disabled && !checked ? 'not-allowed' : 'pointer' }}>
            <input type="checkbox" checked={checked} disabled={disabled && !checked} onChange={e => onTick(e.target.checked)}/>
            <span>{label}</span>
        </label>
    );
    return (
        <FL label="Email a link to (Admins)">
            <div style={{ maxHeight:160, overflowY:'auto', border:`1px solid ${T.border}`, borderRadius:T.r, padding:'6px 10px' }}>
                {live.length === 0 && held.length === 0 && <div style={{ fontSize:12, color:T.inkMuted }}>No active Admin in this workspace.</div>}
                {live.map(m => row(m.id, `${m.name || 'An Admin'}${recipientStanding(m) ? ' (no email — skipped until they have one)' : ''}`, picked.has(m.id), false, on => toggle(m.id, on)))}
                {held.map(id => { const m = nameOfId(roster, id); return row(id, m ? `${m.name || 'A member'} (not an active Admin now)` : 'A member no longer in this workspace', true, true, on => toggle(id, on)); })}
            </div>
            {said('recipientIds')}
        </FL>
    );
};

const NewExportModal = ({ onClose, onSave, existing, roster, me, zone }) => {
    const nameRef  = React.useRef(null);
    const meEligible = !!me && (roster || []).some(m => m && m.id === me && recipientEligible(m));
    const [draft, setDraft] = React.useState(() => (existing ? draftOf(existing) : { ...NEW_EXPORT_SCHEDULE, recipientIds: meEligible ? [me] : [] }));
    const [saving, setSaving] = React.useState(false);
    // The name is an uncontrolled field; what it holds now, for the close's question (state §0.232).
    const [nameNow, setNameNow] = React.useState(existing?.name || '');
    // A refused or unsent save, said here above the buttons and kept while the window is open (§0.245 4b, Q8); one the
    // rule refuses over a field, beside that field until its Close (guide §18b125 rule 5).
    const [saveError, setSaveError] = React.useState('');
    const [refusal, setRefusal] = React.useState(null);
    const [opened] = React.useState(() => JSON.stringify([existing?.name || '', existing ? draftOf(existing) : { ...NEW_EXPORT_SCHEDULE, recipientIds: meEligible ? [me] : [] }]));
    const requestClose = useLocalLayer(true, { onClose, dirty: JSON.stringify([nameNow, draft]) !== opened, busy: saving });
    // A new schedule's id, one for this opening of the window (state §0.264, the unknown-save rule, Part 5): every press
    // sends it, so a press after an answer that proved nothing is answered "already in use" if the first landed.
    const [newId] = React.useState(() => 'sch_' + crypto.randomUUID());
    // A frequency picked anew starts its day on the first one when none is held (Monday; the 1st) — the pick is the press.
    const set = (k, v) => { setRefusal(null); setDraft(d => ({ ...d, [k]: v,
        ...(k === 'frequency' && v === 'Weekly' && d.weekday == null ? { weekday: 1 } : {}),
        ...(k === 'frequency' && v === 'Monthly' && d.dayOfMonth == null ? { dayOfMonth: 1 } : {}) })); };
    const said = (field) => (refusal && refusal.field === field ? <FieldRefusal words={refusal.words} onClose={() => setRefusal(null)}/> : null);
    // Stopped: its maker is no longer an active Admin (a save takes it over), or the 'maker' stop stands with its maker an
    // Admin again (a save ends it, review #7) — the untouched Save sends either.
    const stopped = !!existing && (existing.failureKind === 'maker' || existing.makerStanding != null);

    const handleSave = async () => {
        const name = (nameRef.current?.value || '').trim();   // none is refused beside it, in the rule's words
        setSaveError('');
        // An edit sends only what changed (never enabled, status or cadence — U3, U29); a new one its whole draft.
        const body = existing ? { id: existing.id, ...exportScheduleChanges(existing, { name, ...draft }) } : { id: null, name, ...draft };
        if (existing && Object.keys(body).length === 1 && !stopped) { onClose(); return; }
        // The server's own rule, asked first: a refusal said beside its field, nothing sent.
        const r = exportScheduleRefusal(body, existing || null, { roster, me });
        if (r) { setRefusal(r); return; }
        setSaving(true);
        const why = await onSave(body, newId);
        setSaving(false);
        // The server's refusal over a field this window draws, beside that field (review #14); any other words above the buttons.
        if (why && typeof why === 'object' && EXPORT_SCHEDULE_FIELDS.includes(why.field)) setRefusal({ field: why.field, words: why.words });
        else if (why) setSaveError(typeof why === 'object' ? why.words : why);
        // The earlier press's schedule with what was changed since over it (state §0.433): the rest as stored.
        if (why?.draft) { setDraft(draftOf(why.draft)); setNameNow(why.draft.name); if (nameRef.current) nameRef.current.value = why.draft.name; }
    };

    const heldScope = !EXPORT_SCOPES.includes(draft.scope);
    const heldFormat = !RUN_FORMATS.includes(draft.format);
    const heldDest = !EXPORT_DESTINATIONS.includes(draft.destination);
    return (
        <DataModal onClose={requestClose}>
            <DataModalHead title={existing ? 'Edit scheduled export' : 'New scheduled export'} sub="What it exports, when it runs, and which Admins are emailed a link to its file." onClose={requestClose}/>
            <div style={{ flex:1, overflowY:'auto', padding:22 }}>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
                    <FL label="Name"><input ref={nameRef} defaultValue={existing?.name || ''} onChange={e => { setRefusal(null); setNameNow(e.target.value); }} maxLength={COLUMN_MAX['export_schedules.name']} placeholder="e.g. Weekly accounts" style={inpSt}/>{said('name')}</FL>
                    <FL label="Entity">
                        <select value={heldScope ? HELD_VALUE : draft.scope} onChange={e => set('scope', e.target.value)} style={selSt}>
                            {heldScope && <option value={HELD_VALUE} disabled>{`${heldShown(draft.scope)} (not an entity it exports)`}</option>}
                            {EXPORT_SCOPES.map(s => <option key={s} value={s}>{scopeWords(s)}</option>)}
                        </select>
                        {said('scope')}
                    </FL>
                    <FL label="Format">
                        <select value={heldFormat ? HELD_VALUE : draft.format} onChange={e => set('format', e.target.value)} style={selSt}>
                            {heldFormat && <option value={HELD_VALUE} disabled>{`${heldShown(draft.format)} (not CSV or JSON)`}</option>}
                            {RUN_FORMATS.map(f => <option key={f} value={f}>{f}</option>)}
                        </select>
                        {said('format')}
                    </FL>
                    <FL label="Destination">
                        <select value={heldDest ? HELD_VALUE : draft.destination} onChange={e => set('destination', e.target.value)} style={selSt}>
                            {heldDest && <option value={HELD_VALUE} disabled>{`${heldShown(draft.destination)} (not offered — pick Email to run it)`}</option>}
                            <option value="email">Email the Admins picked a link to this page</option>
                        </select>
                        {said('destination')}
                    </FL>
                    <ExportScheduleFields draft={draft} onChange={set} held={existing && readExportCadence(existing).held ? existing.cadence : null} zone={zone} said={said} enabled={existing ? existing.enabled === true : true}/>
                    <div style={{ gridColumn:'span 2' }}>
                        <RecipientsPicker ids={draft.recipientIds} roster={roster} onChange={v => set('recipientIds', v)} said={said}/>
                    </div>
                </div>
                <div style={{ marginTop:12, padding:'10px 12px', background:'rgba(58,90,122,0.07)', borderLeft:`3px solid ${T.info}`, borderRadius:3, fontSize:12, color:T.inkMid }}>
                    Each run's file is kept {EXPORT_FILE_DAYS} days in Recent activity below; the email holds no records — only a link to this page. People a completed GDPR erasure names are left out. A pick who is not an active Admin with an email address when it runs is skipped and named on the run.
                </div>
                {existing && (
                    <div style={{ marginTop:10, fontSize:12, color: stopped ? T.danger : T.inkMid }}>
                        {`Made by ${'makerName' in existing ? (existing.makerName || 'a member no longer here') : 'a maker not known'}. If its maker is no longer an active Admin, it stops until another Admin saves it.`}
                        {stopped && <b style={{ marginLeft:6 }}>{existing.makerStanding != null ? 'Saving makes you its maker.' : 'Saving starts it again.'}</b>}
                    </div>
                )}
            </div>
            {saveError && <div role="alert" style={{ flexShrink:0, padding:'10px 22px', background:'rgba(156,58,46,0.08)', borderTop:`1px solid ${T.border}`, fontSize:12.5, color:T.danger, fontWeight:600 }}>✕ {saveError}</div>}
            <DataModalFoot>
                <DataBtn label="Cancel" onClick={requestClose}/>
                <DataBtn label={saving ? 'Saving…' : (existing ? 'Save changes' : 'Create schedule')} primary disabled={saving} onClick={handleSave}/>
            </DataModalFoot>
        </DataModal>
    );
};

// The Next run column (state §0.342): Paused; "— (stops)" once its maker is no longer an active Admin; "—" when it cannot
// run; a slot being tried again; a missed slot due now (it runs once, late); else its next slot in the member's time.
export const nextRunWords = (s, now, zone) => {
    if (!s || s.enabled !== true) return 'Paused';
    if (s.failureKind === 'maker' || s.makerStanding != null) return '— (stops)';
    const state = scheduleStateOf(s, now);
    const cadence = readExportCadence(s).cadence;
    if (!cadence || (!state.running && state.label !== 'Failing')) return '—';
    if (s.retrying && Number.isInteger(s.retrying.attempt)) return `Trying again on the job's next pass (attempt ${s.retrying.attempt + 1} of ${s.retrying.of})`;
    const due = exportDueSlot(cadence, now);
    if (due && exportSlotDue(due, s.activeSince, s.lastSlotAt)) return `Due now (missed ${backupWhen(due, zone)}) — runs once on the job's next pass`;
    const next = nextExportSlot(cadence, now, s.activeSince);
    return next ? backupWhen(next, zone) : '—';
};

// The runs listed with one just made at their head: the newest 20, and every one whose file is still kept (the card's own
// words; export-runs.mjs answers the same).
export const runsWith = (prev, run) => [run, ...prev.filter(r => r.id !== run.id)].filter((r, i) => i < 20 || runFileOf(r).download);

// A Run now's answer in words, for its press notice (kept until its ✕): the run as settled, by exportRun.js's words.
export const runNowWords = (data, now) => {
    if (!data || !data.run) return 'It ran — reload the page to see its run.';
    const st = runStatusOf(data.run, now);
    return `It ran: ${st.label}.${st.words ? ` ${st.words.charAt(0).toUpperCase()}${st.words.slice(1)}` : ''}`;
};

export const ExportDetail = ({ onBack }) => {
    // dbFetch is imported at the top of this file from ../utils/storage
    const [schedules,  setSchedules]  = React.useState([]);
    const [runs,       setRuns]       = React.useState([]);
    const [dsrItems,   setDsrItems]   = React.useState([]);
    const [loading,    setLoading]    = React.useState(true);
    const [error,      setError]      = React.useState(null);
    const [showModal,  setShowModal]  = React.useState(false);
    const [showDsrModal, setShowDsrModal] = React.useState(false);
    const [adHocScope, setAdHocScope] = React.useState('accounts');
    const [adHocFmt,   setAdHocFmt]   = React.useState('CSV');
    const [adhocLoading, setAdhocLoading] = React.useState(false);
    const [adhocError,   setAdhocError]   = React.useState(null);
    const [editingSched, setEditingSched] = React.useState(null); // schedule being edited
    // A refused Pause / Enable or Mark complete (§0.243's second fix round), or Delete (§0.245 4a): what was not done and
    // why, kept until closed (§18b123 rule 4) — the row went back and nothing said why.
    const [actionError,  setActionError]  = React.useState('');
    // What an erasure marked complete left here (state §0.341 C6): the records that still hold its address, kept until closed.
    const [dsrNotice,    setDsrNotice]    = React.useState('');
    const [reopening,    setReopening]    = React.useState(null);   // the completed erasure whose Reopen window is up
    const busyDsrs = React.useRef(new Set());   // requests whose Mark complete is out, and the same drawn
    const [busyDsrIds, setBusyDsrIds] = React.useState([]);
    const unprovenScheds = React.useRef({});   // by a new schedule's id: each body sent whose answer proved nothing (createResend.js)
    const unproven = (body) => { (unprovenScheds.current[body.id] ||= []).push(body); };
    // The schedule the banner speaks of (§0.247 review fix): a landed retry or Delete clears the banner only when it is
    // about THAT schedule, by id — names are not unique, so two schedules named alike never clear each other's words. A
    // Mark complete's words and the banner's Close leave it null.
    const errorSched = React.useRef(null);
    // One request per schedule at a time (§0.247 review fix): a Pause / Enable or Delete pressed while its schedule's
    // request is out sends nothing, so a put-back never undoes a later press. The ref is the synchronous guard; busyIds
    // draws it — the row's Pause / Enable and Delete wait, titled "Saving…", while its request is out.
    const busyScheds = React.useRef(new Set());
    const [busyIds, setBusyIds] = React.useState([]);
    // The team (read before this panel is drawn — listLoads.js PANEL_LISTS export) and the caller, by app id (state §0.342).
    const { settings, currentUserId, showConfirm, setPressNotices } = useApp();
    const roster = settings?.users || [];
    const me = currentUserId || null;
    const [zone] = React.useState(browserZone);
    // A run's file not downloaded ({ id, words }): kept until closed, or until THAT run's file is downloaded.
    const [downloadError, setDownloadError] = React.useState(null);
    const downloading = React.useRef(null);
    const [downloadingId, setDownloadingId] = React.useState(null);   // the same, drawn

    // ── load all three endpoints on mount ─────────────────────
    React.useEffect(() => {
        let cancelled = false;
        const load = async () => {
            try {
                const [schRes, runRes, dsrRes] = await Promise.all([
                    dbFetch('/.netlify/functions/export-schedules'),
                    dbFetch('/.netlify/functions/export-runs'),
                    dbFetch('/.netlify/functions/export-dsr'),
                ]);
                if (cancelled) return;
                // The ok checks first (§0.243): a refusal says which list and the server's words, else its status — the
                // bodies read before them said "Unexpected token '<'" for a page that was not JSON.
                if (!schRes.ok)  throw new Error(`Failed to load schedules: ${await readRefusal(schRes)}`);
                if (!runRes.ok)  throw new Error(`Failed to load runs: ${await readRefusal(runRes)}`);
                if (!dsrRes.ok)  throw new Error(`Failed to load DSR queue: ${await readRefusal(dsrRes)}`);
                const [schData, runData, dsrData] = await Promise.all([
                    schRes.json(), runRes.json(), dsrRes.json(),
                ]);
                setSchedules(schData.schedules || []);
                setRuns(runData.runs || []);
                setDsrItems(dsrData.dsrQueue || []);
            } catch (e) {
                // Plain words (§0.247, docs/design/refusal-sweep Part 8): a refusal's as thrown above, never "Failed to
                // fetch" or a parse error's "Unexpected token '<'".
                if (!cancelled) setError(failureWords(e));
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        load();
        return () => { cancelled = true; };
    }, []);

    const now        = new Date();
    const failing    = schedules.filter(s => scheduleStateOf(s, now).tone === 'danger');
    const runningCount = schedules.filter(s => scheduleStateOf(s, now).running).length;
    const openDsr    = dsrItems.filter(d => d.status !== 'completed').length;
    const th         = { padding:'9px 12px', fontSize:10, fontWeight:700, letterSpacing:0.6, textTransform:'uppercase', color:T.inkMuted, fontFamily:T.sans, textAlign:'left' };

    // ── toggle schedule enabled/disabled ──────────────────────
    const handleToggle = async (sched) => {
        if (busyScheds.current.has(sched.id)) return;
        busyScheds.current.add(sched.id);
        setBusyIds([...busyScheds.current]);
        setSchedules(prev => prev.map(s => s.id === sched.id ? { ...s, enabled: !sched.enabled } : s));
        try {
            // The flag alone (§0.247 review fix): the PUT merges what a save names over the stored row (export-schedules.mjs,
            // §0.242). The whole screen copy it sent wrote back over an Edit saved while the toggle was out.
            const res  = await dbFetch('/.netlify/functions/export-schedules', { method:'PUT', body: JSON.stringify({ id: sched.id, enabled: !sched.enabled }) });
            // The server's words, else its status (§0.243); whether they are its own refusal (state §0.264, Part 5).
            if (!res.ok) { const r = await writeRefusalOf(res); throw refusalError(r.words, r.heard); }
            // Landed is landed (§0.247 review fix): a 200 whose body is not JSON keeps the change and says nothing.
            const data = await res.json().catch(() => null);
            // The row as it is now, never the press's copy: an Edit saved while the toggle was out stands.
            setSchedules(prev => prev.map(s => s.id === sched.id ? ((data && data.schedule) || { ...s, enabled: !sched.enabled }) : s));
            // A banner about this schedule is no longer true once its retry lands (the re-check, 10 Nov); one about
            // another row stands until closed — by id, never by name (§0.247 review fix).
            if (errorSched.current === sched.id) { errorSched.current = null; setActionError(''); }
        } catch (e) {
            // Only the flag goes back, on the row as it is now (§0.247 review fix) — an Edit saved meanwhile survives —
            // and only on the server's own refusal: an answer that proves nothing keeps it, said as maybe (state §0.264,
            // the unknown-save rule, Part 5).
            const unknown = unknownOf(e);
            if (!unknown) setSchedules(prev => prev.map(s => s.id === sched.id ? { ...s, enabled: sched.enabled } : s));
            errorSched.current = sched.id;
            setActionError(unknown ? maybeSaid(`"${sched.name}"`, sched.enabled ? 'paused' : 'enabled', failureWords(e))
                : `"${sched.name}" was not ${sched.enabled ? 'paused' : 'enabled'} — ${failureWords(e)}`);
        } finally { busyScheds.current.delete(sched.id); setBusyIds([...busyScheds.current]); }
    };

    // ── Pause / Enable, asked first (state §0.342 U23, U29) ──
    // An Enable that could not run says why and sends nothing (the server's own rule); a press over a schedule whose maker
    // is no longer an active Admin takes it over — asked first, naming its own button. Then handleToggle's flag alone.
    const askToggle = (sched) => {
        if (busyScheds.current.has(sched.id)) return;
        if (!sched.enabled) {
            const r = exportScheduleRefusal({ id: sched.id, enabled: true }, sched, { roster, me });
            if (r) { errorSched.current = sched.id; setActionError(`"${sched.name}" was not enabled — ${r.words}`); return; }
        }
        if (sched.makerStanding != null) {
            showConfirm(`${sched.makerName ? `${sched.makerName}, who made "${sched.name}",` : `The maker of "${sched.name}"`} ${sched.makerStanding}. ${sched.enabled ? 'Pausing' : 'Enabling'} it makes you its maker.`,
                () => handleToggle(sched), false, { confirm: sched.enabled ? 'Pause and take over' : 'Enable and take over' });
            return;
        }
        handleToggle(sched);
    };

    // ── delete schedule ───────────────────────────────────────
    const handleDeleteSched = async (sched) => {
        // Optimistic removal, put back if the delete does not land (dbWrite never throws: a refusal in its words, a
        // request that never left in NETWORK_ERROR's). Said on the panel's banner, kept until closed (§0.245,
        // docs/design/refusal-sweep 4a) — never the load's `error`, which replaced the whole page with a red box. Only
        // its own row is put back, where it stood: a Pause or a new schedule that landed meanwhile stands. One request per
        // schedule at a time, with its Pause / Enable (§0.247 review fix).
        if (busyScheds.current.has(sched.id)) return;
        busyScheds.current.add(sched.id);
        setBusyIds([...busyScheds.current]);
        const at = Math.max(0, schedules.findIndex(s => s.id === sched.id));
        setSchedules(prev => prev.filter(s => s.id !== sched.id));
        try {
            const r = await dbWrite(`/.netlify/functions/export-schedules?id=${encodeURIComponent(sched.id)}`, { method:'DELETE' });
            // A banner about this schedule goes once it is deleted — by id, never by name (§0.247 review fix).
            if (r.ok) { if (errorSched.current === sched.id) { errorSched.current = null; setActionError(''); } return; }
            // An answer that proves nothing keeps it off the list, said as maybe (state §0.264, the unknown-save rule, Part 5).
            if (r.unknown) { errorSched.current = sched.id; setActionError(maybeSaid(`"${sched.name}"`, 'deleted', r.error)); return; }
            setSchedules(prev => (prev.some(s => s.id === sched.id) ? prev : [...prev.slice(0, at), sched, ...prev.slice(at)]));
            errorSched.current = sched.id;
            setActionError(`"${sched.name}" was not deleted — ${r.error}`);
        } finally { busyScheds.current.delete(sched.id); setBusyIds([...busyScheds.current]); }
    };

    // Nothing puts one back, so its Delete asks first (state §0.433).
    const askDelete = (sched) => {
        if (busyScheds.current.has(sched.id)) return;
        showConfirm(`Delete the scheduled export "${sched.name}"? It will not run again. Files it already made stay in Recent activity until 7 days after their run. This cannot be undone.`, () => handleDeleteSched(sched));
    };

    // ── save a schedule / a GDPR request (the two windows' onSave) ──
    // Each answers '' when it landed (the window closed) or the words why not, which its window draws above its buttons
    // and keeps open (§0.245, docs/design/refusal-sweep 4b, Q8) — never window.alert, which said "Save failed: Failed to
    // fetch" over whatever screen was open by then.
    // Since §0.264 (the unknown-save rule, Part 5): only the server's own refusal is "not saved"; any other answer — a
    // thrown fetch, a 5xx, a page — may have saved it, said so with the window open as typed. A new one sends its window's
    // id (one per opening), so a press after one that landed is answered "already in use" for this org (409 `code:
    // 'idInUse'`): the row read again from the list and the window closed as saved. A landed answer that cannot be read is
    // saved.
    const saveSchedule = async (payload, newId) => {
        const isEdit = !!payload.id && schedules.find(s => s.id === payload.id);
        const method = isEdit ? 'PUT' : 'POST';
        if (!isEdit) payload.id = newId || ('sch_' + crypto.randomUUID());
        let res;
        try { res = await dbFetch('/.netlify/functions/export-schedules', { method, body: JSON.stringify(payload) }); }
        catch (e) { if (!isEdit) unproven(payload); return maybeSaid('The schedule', 'saved', failureWords(e)); }
        if (!res.ok) {
            const refused = await res.json().catch(() => null);
            if (!isEdit && landedBefore(res.status, refused)) {
                const stored = await storedRowOf('/.netlify/functions/export-schedules', 'schedules', payload.id);
                if (!stored) return 'The schedule was saved by an earlier press, but it could not be read again — reload the page to see it. Anything you changed since that press is not saved.';
                setSchedules(prev => (prev.some(s => s.id === stored.id) ? prev.map(s => (s.id === stored.id ? stored : s)) : [stored, ...prev]));
                // What was changed between the presses is not in it: the window goes on as that schedule's Edit (state §0.433).
                // Another Admin's change since is no change of this window's: it stands as stored.
                const shown = overStored(asStored(payload), asStored(stored), (unprovenScheds.current[payload.id] || []).map(asStored));
                if (shown.mine.length) { setEditingSched(stored); return { words: keptSaid('The schedule'), draft: shown.draft }; }
                setShowModal(false); setEditingSched(null);
                return '';
            }
            if (!heardRefusal(res.status, refused)) { if (!isEdit) unproven(payload); return maybeSaid('The schedule', 'saved', refusalWords(res, refused)); }
            const words = `The schedule was not saved — ${refusalWords(res, refused)}`;
            return typeof refused?.field === 'string' ? { words, field: refused.field } : words;
        }
        const data = await res.json().catch(() => null);
        // The row as stored — read again when the answer has none (export-schedules.mjs scheduleAfter): what was sent says
        // nothing of whether it runs, and was drawn as a paused one (state §0.433).
        const row = data?.schedule || await storedRowOf('/.netlify/functions/export-schedules', 'schedules', payload.id);
        if (!row) return 'The schedule was saved, but it could not be read again — reload the page to see it.';
        setSchedules(prev => (prev.some(s => s.id === row.id) ? prev.map(s => (s.id === row.id ? row : s)) : [row, ...prev]));
        setShowModal(false); setEditingSched(null);
        return '';
    };
    const saveDsr = async (payload) => {
        if (!payload.id) payload.id = 'dsr_' + crypto.randomUUID();   // the window sends its own, one per opening (state §0.264)
        let res;
        // The screen's day beside the press (state §0.338), never in the held id: the audit row names the due day from it.
        try { res = await dbFetch('/.netlify/functions/export-dsr', { method:'POST', body: JSON.stringify({ ...payload, today: todayLocal() }) }); }
        catch (e) { return maybeSaid('The request', 'saved', failureWords(e)); }
        let row = null, before = false;
        if (!res.ok) {
            const refused = await res.json().catch(() => null);
            before = landedBefore(res.status, refused);
            if (!before) {
                return heardRefusal(res.status, refused) ? `The request was not saved — ${refusalWords(res, refused)}` : maybeSaid('The request', 'saved', refusalWords(res, refused));
            }
        } else row = (await res.json().catch(() => null))?.dsr || null;
        // An earlier press landed, or this one did with an answer that cannot be read: the request as stored, read again.
        if (!row) row = await storedRowOf('/.netlify/functions/export-dsr', 'dsrQueue', payload.id);
        if (!row) return `The request was saved${before ? ' by an earlier press' : ''}, but it could not be read again — reload the page to see it.${before ? ' Anything you changed since that press is not saved.' : ''}`;
        setDsrItems(prev => (prev.some(d => d.id === row.id) ? prev : [row, ...prev]));
        if (before && ['subject', 'type', 'notes'].some(k => (payload[k] ?? null) !== (row[k] ?? null))) {
            errorSched.current = null;
            setActionError(`The request for ${row.subject} was already saved by an earlier press — shown as stored. What you changed since was not saved.`);
        }
        setShowDsrModal(false);
        return '';
    };

    // ── ad-hoc export ─────────────────────────────────────────
    // A run keeps its id once an answer proved nothing (state §0.264, the unknown-save rule, Part 5; ReportsTab's
    // heldReportIds): the same export pressed again — its body as sent but for the id — sends that id, and the server's
    // "already in use" for this org (409 `code: 'idInUse'`) is the earlier press landed: the runs read again, and said that
    // its file was not downloaded here. Another body, a landed answer or the server's own refusal gives the id up.
    const heldRunIds = React.useRef({});
    const handleAdHoc = async () => {
        // After an org switch its answer saves no file and says nothing (state §0.175; §0.247 Part 8): the old org's
        // export was saved to disk on the new org's screen.
        const askedOrg = requestOrg();
        setAdhocLoading(true);
        setAdhocError(null);
        const body = { scope: adHocScope, format: adHocFmt };
        const key  = JSON.stringify(body);
        const held = heldRunIds.current[key];
        const id   = held || ('run_' + crypto.randomUUID());
        try {
            let res;
            try {
                res = await dbFetch('/.netlify/functions/export-runs', {
                    method: 'POST',
                    // The member's day beside it, never in the held key (state §0.337; Jeff, 7 Dec: "Screen sends its day"):
                    // a press thrown before midnight and pressed again after it keeps its id — one run, one file.
                    body: JSON.stringify({ id, ...body, today: todayLocal() }),
                });
            } catch (e) {
                heldRunIds.current[key] = id;
                if (stillOrg(askedOrg)) setAdhocError(maybeSaid('The export', 'run', failureWords(e)));
                return;
            }
            if (!res.ok) {   // the ok check first (§0.243): its words, else its status
                const refused = await res.json().catch(() => null);
                if (held && landedBefore(res.status, refused)) {
                    delete heldRunIds.current[key];
                    const runRes = await dbFetch('/.netlify/functions/export-runs').catch(() => null);
                    const runData = runRes && runRes.ok ? await runRes.json().catch(() => null) : null;
                    if (!stillOrg(askedOrg)) return;
                    if (Array.isArray(runData?.runs)) setRuns(runData.runs);
                    setAdhocError('The export was already run by an earlier press, but its file was not downloaded here — press Download now for a new one.');
                    return;
                }
                if (heardRefusal(res.status, refused)) delete heldRunIds.current[key];
                else heldRunIds.current[key] = id;
                if (stillOrg(askedOrg)) setAdhocError(heardRefusal(res.status, refused) ? refusalWords(res, refused) : maybeSaid('The export', 'run', refusalWords(res, refused)));
                return;
            }
            delete heldRunIds.current[key];
            // Landed is landed (state §0.264): an answer that cannot be read is a run made whose file never came.
            const data = await res.json().catch(() => null);
            if (!stillOrg(askedOrg)) return;
            if (!data || !data.download) { setAdhocError('The export ran, but its file could not be read — press Download now for a new one.'); return; }

            // Trigger browser download from base64 payload
            const dl  = data.download;
            const bin = atob(dl.data);
            const arr = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
            const blob = new Blob([arr], { type: dl.contentType });
            const url  = URL.createObjectURL(blob);
            const a    = document.createElement('a');
            a.href     = url;
            a.download = dl.filename;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            // Add run to recent list
            if (data.run) setRuns(prev => runsWith(prev, data.run));
        } catch (e) {
            // Only after the run landed (its answer read above): its file could not be made here (state §0.264, Part 5).
            if (stillOrg(askedOrg)) setAdhocError(`The export ran, but its file could not be saved — ${failureWords(e)}`);
        } finally {
            setAdhocLoading(false);
        }
    };

    // ── update DSR status ─────────────────────────────────────
    const handleDsrStatus = async (dsr, newStatus) => {
        let adopted = false;   // the server handed back the request as stored: nothing to put back (state §0.341)
        // The request as stored, when the server hands it back with its refusal (state §0.341 C6-1, C6-2): it was changed
        // since, or it is a completed erasure — shown as it stands; true for 'already', an earlier press that landed, which
        // is said as nothing.
        const keptAsStored = (r) => {
            const stored = r.heard && r.body && r.body.dsr && r.body.dsr.id === dsr.id ? r.body.dsr : null;
            if (!stored) return false;
            adopted = true;
            setDsrItems(prev => prev.map(d => d.id === dsr.id ? stored : d));
            return r.body.code === 'already';
        };
        // The status alone on the row as it now stands (state §0.266): never the row as it was pressed over a later change.
        setDsrItems(prev => prev.map(d => d.id === dsr.id ? { ...d, status: newStatus } : d));
        try {
            // The change alone (state §0.266): the PUT merges what it names over the stored request (export-dsr.mjs, §0.242),
            // so the row as this screen last read it is never written back.
            const res  = await dbFetch('/.netlify/functions/export-dsr', { method:'PUT', body: JSON.stringify({ id: dsr.id, status: newStatus }) });
            // Whether the refusal is the server's own (state §0.264, the unknown-save rule, Part 5).
            if (!res.ok) { const r = await writeRefusalOf(res); if (!keptAsStored(r)) throw refusalError(r.words, r.heard); }
            else {
                const data = await res.json().catch(() => null);   // landed is landed (state §0.264): kept as sent
                setDsrItems(prev => prev.map(d => d.id === dsr.id ? ((data && data.dsr) || { ...d, status: newStatus }) : d));
                if (data && typeof data.notice === 'string' && data.notice) setDsrNotice(`Request ${dsr.id}: ${data.notice}`);
            }
            setActionError(prev => (prev.startsWith(`Request ${dsr.id} was not `) || prev.startsWith(`Request ${dsr.id} may have been `) ? '' : prev));
        } catch (e) {
            // Put back only on the server's own refusal; an answer that proves nothing keeps the change, said as maybe
            // (state §0.264, the unknown-save rule, Part 5).
            const unknown = unknownOf(e);
            const done = newStatus === 'completed' ? 'marked complete' : 'updated';
            // Put back only what this press changed, its status, and only while the row still shows it (state §0.266, guide
            // §18b134 rule 6): never the whole row as it was pressed over a later change.
            if (!unknown && !adopted) setDsrItems(prev => prev.map(d => d.id === dsr.id && d.status === newStatus ? { ...d, status: dsr.status } : d));
            errorSched.current = null;   // these words speak of a request, no schedule (§0.247 review fix)
            setActionError(unknown ? maybeSaid(`Request ${dsr.id}`, done, failureWords(e)) : `Request ${dsr.id} was not ${done} — ${failureWords(e)}`);
        }
    };

    // An erasure marked complete leaves its person out of every new backup, restore and export: asked first (state §0.433).
    const askDsrComplete = (d) => {
        if (busyDsrs.current.has(d.id)) return;
        if (d.type !== 'erasure') { completeDsr(d); return; }
        showConfirm(`Mark the erasure request for ${d.subject} complete? Every new backup, restore and export will leave this person out. It deletes nothing: delete the person's records yourself. An Admin can reopen it with a reason.`,
            () => completeDsr(d), false, { confirm: 'Mark complete' });
    };
    // Its Reopen waits for its answer: one sent before it landed read the request as still in progress, and was lost.
    const completeDsr = async (d) => {
        if (busyDsrs.current.has(d.id)) return;
        busyDsrs.current.add(d.id);
        setBusyDsrIds([...busyDsrs.current]);
        try { await handleDsrStatus(d, 'completed'); }
        finally { busyDsrs.current.delete(d.id); setBusyDsrIds([...busyDsrs.current]); }
    };
    // Another completed erasure naming the same address leaves its person out whether this one is reopened or not.
    const alsoErases = (dsr) => dsrItems.find(d => d.id !== dsr.id && d.type === 'erasure' && d.status === 'completed' && subjectAddress(d.subject) === subjectAddress(dsr.subject)) || null;
    // A completed erasure put back to In progress, with why (state §0.433; Jeff, 15 Dec, Q81: "A"). Answers '' when it is, else
    // the words, which its window says and keeps open.
    const reopenDsr = async (dsr, reason) => {
        const askedOrg = requestOrg();
        let res;
        try { res = await dbFetch('/.netlify/functions/export-dsr', { method:'PUT', body: JSON.stringify({ id: dsr.id, status: 'in-progress', reason }) }); }
        catch (e) { return maybeSaid('The request', 'reopened', failureWords(e)); }
        const show = (row) => setDsrItems(prev => prev.map(d => (d.id === dsr.id ? row : d)));
        if (!res.ok) {
            const refused = await res.json().catch(() => null);
            if (!stillOrg(askedOrg)) return '';
            if (refused?.dsr?.id === dsr.id) show(refused.dsr);   // as it stands now
            if (refused?.code !== 'already') {
                return heardRefusal(res.status, refused) ? `The request was not reopened — ${refusalWords(res, refused)}` : maybeSaid('The request', 'reopened', refusalWords(res, refused));
            }
        } else {
            const row = (await res.json().catch(() => null))?.dsr;
            if (!stillOrg(askedOrg)) return '';
            show(row?.id === dsr.id ? row : { ...dsr, status: 'in-progress', completedAt: null });
        }
        if (!alsoErases(dsr)) setDsrNotice(prev => (prev.startsWith(`Request ${dsr.id}: `) ? '' : prev));   // what it left out is back in
        setActionError(prev => (prev.startsWith(`Request ${dsr.id} was not `) || prev.startsWith(`Request ${dsr.id} may have been `) ? '' : prev));   // how it stands is known
        setReopening(null);
        return '';
    };

    // ── Run now (state §0.342; Jeff: "Yes, once", "Skip the presser") ──
    // The schedule's run, now, on the server (export-schedules.mjs ?run=1, { id, runId } alone) — on a paused schedule too,
    // never counted as its slot. One request per schedule at a time, with its Pause / Enable, Edit and Delete. Its run id is
    // kept once an answer proved nothing (state §0.264, Part 5): the press again sends it, and the server's "already in
    // use" for this org (409 'idInUse') is that earlier press, which ran. Said in a press notice kept until its ✕; after an
    // org switch, nothing (state §0.175).
    const heldRunNow = React.useRef({});
    const handleRunNow = async (sched) => {
        if (busyScheds.current.has(sched.id)) return;
        const askedOrg = requestOrg();
        busyScheds.current.add(sched.id);
        setBusyIds([...busyScheds.current]);
        const runId = heldRunNow.current[sched.id] || ('run_' + crypto.randomUUID());
        const say = (words) => setPressNotices(list => [...list, pressNoticeOf(`Run now — "${sched.name}"`, words)]);
        try {
            let res;
            try { res = await dbFetch('/.netlify/functions/export-schedules?run=1', { method:'POST', body: JSON.stringify({ id: sched.id, runId }) }); }
            catch (e) { heldRunNow.current[sched.id] = runId; if (stillOrg(askedOrg)) say(maybeSaid('It', 'run', failureWords(e))); return; }
            if (!res.ok) {
                const refused = await res.json().catch(() => null);
                if (landedBefore(res.status, refused)) {
                    delete heldRunNow.current[sched.id];
                    const runRes = await dbFetch('/.netlify/functions/export-runs').catch(() => null);
                    const runData = runRes && runRes.ok ? await runRes.json().catch(() => null) : null;
                    if (!stillOrg(askedOrg)) return;
                    if (Array.isArray(runData?.runs)) setRuns(runData.runs);
                    say('It already ran from an earlier press — see Recent activity.');
                    return;
                }
                if (heardRefusal(res.status, refused)) delete heldRunNow.current[sched.id];
                else heldRunNow.current[sched.id] = runId;
                if (stillOrg(askedOrg)) say(heardRefusal(res.status, refused) ? `It did not run — ${refusalWords(res, refused)}` : maybeSaid('It', 'run', refusalWords(res, refused)));
                return;
            }
            delete heldRunNow.current[sched.id];
            const data = await res.json().catch(() => null);   // landed is landed (state §0.264)
            if (!stillOrg(askedOrg)) return;
            if (data?.run) setRuns(prev => runsWith(prev, data.run));
            if (data?.schedule) setSchedules(prev => prev.map(s => (s.id === sched.id ? data.schedule : s)));
            say(runNowWords(data, new Date()));
        } finally { busyScheds.current.delete(sched.id); setBusyIds([...busyScheds.current]); }
    };

    // ── a run's Download (state §0.342) ──
    // A scheduled run's stored file by a short signed link (export-runs.mjs ?link=1: the server writes the audit row
    // first), followed only when https, after the org check (signedDownload.js). One at a time.
    const handleDownload = async (r) => {
        if (downloading.current) return;
        downloading.current = r.id;
        setDownloadingId(r.id);
        const askedOrg = requestOrg();
        try {
            const why = await downloadByLink(`/.netlify/functions/export-runs?id=${encodeURIComponent(r.id)}&link=1&zone=${encodeURIComponent(zone)}`, askedOrg);
            if (why === null) return;
            if (why) setDownloadError({ id: r.id, words: `"${r.name}" was not downloaded — ${why}` });
            else setDownloadError(b => (b && b.id === r.id ? null : b));
        } finally { downloading.current = null; setDownloadingId(null); }
    };

    // ── format helpers ────────────────────────────────────────
    const fmtTs = (iso) => agoWords(iso);

    const fmtSize = (bytes) => {
        if (!bytes || bytes === 0) return '—';
        if (bytes < 1024)        return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    };

    if (loading) return (
        <div style={{ fontFamily:T.sans }}>
            <DataCrumb page="Export" onBack={onBack}/>
            <div style={{ padding:'60px 0', textAlign:'center', color:T.inkMuted, fontSize:13 }}>Loading export data…</div>
        </div>
    );

    if (error) return (
        <div style={{ fontFamily:T.sans }}>
            <DataCrumb page="Export" onBack={onBack}/>
            <div style={{ padding:'12px 16px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, fontSize:13, color:T.danger }}>⚠ Export couldn't be opened ({String(error).replace(/[.\s]+$/, '')}). Reload the page to try again.</div>
        </div>
    );

    return (
        <div style={{ fontFamily:T.sans }}>
            {showModal    && <NewExportModal onClose={() => { setShowModal(false); setEditingSched(null); }} existing={editingSched} onSave={saveSchedule} roster={roster} me={me} zone={zone}/>}
            {showDsrModal && <NewDsrModal onClose={() => setShowDsrModal(false)} onSave={saveDsr}/>}
            {reopening && <ReopenDsrModal key={reopening.id} dsr={reopening} also={alsoErases(reopening)} onClose={() => setReopening(null)} onSave={reopenDsr}/>}

            <DataCrumb page="Export" onBack={onBack}/>
            <DataTitle
                title="Export"
                sub="Scheduled and ad-hoc exports; GDPR data subject requests"
                badge={`${runningCount} running schedule${runningCount !== 1 ? 's' : ''} · ${openDsr} open DSR`}
                updatedBy={runs[0] ? runByWords(runs[0], schedules) : null}
                updatedAt={runs[0] ? fmtTs(runs[0].createdAt) : null}
                actions={[
                    <DataBtn key="new" label="+ New scheduled export" primary onClick={() => { setEditingSched(null); setShowModal(true); }}/>,
                ]}
            />

            {/* A refused Pause / Enable, Mark complete (§0.243) or Delete (§0.245): kept until closed, never on a timer. */}
            {actionError && (
                <div role="alert" style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'10px 16px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, marginBottom:16, fontSize:12.5, color:T.danger, fontWeight:600 }}>
                    <span style={{ flex:1, minWidth:0 }}>✕ {actionError}</span>
                    <button onClick={() => { errorSched.current = null; setActionError(''); }}
                        style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>
                        Close
                    </button>
                </div>
            )}

            {/* Every schedule failing or stopped (state §0.342): each named, with why. */}
            {failing.length > 0 && (
                <div role="alert" style={{ padding:'11px 16px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, marginBottom:16, fontSize:13 }}>
                    {failing.map(f => { const st = scheduleStateOf(f, now); return (
                        <div key={f.id} style={{ marginBottom:4 }}>
                            <b style={{ color:T.danger }}>"{f.name}" — {st.label}.</b>
                            <span style={{ color:T.inkMid, marginLeft:6 }}>Last run: {fmtTs(f.lastRunAt)}. {st.words || f.lastError || ''}</span>
                        </div>
                    ); })}
                </div>
            )}

            {/* ── Ad-hoc export panel ── */}
            <DataCard title="Ad-hoc export" desc="Download a one-time export of any entity directly to your browser. People a completed GDPR erasure names are left out.">
                <div style={{ display:'flex', gap:12, alignItems:'flex-end', flexWrap:'wrap' }}>
                    <div>
                        <label style={{ display:'block', fontSize:11.5, fontWeight:600, color:T.inkMid, marginBottom:5 }}>Entity</label>
                        <select value={adHocScope} onChange={e => setAdHocScope(e.target.value)}
                            style={{ padding:'7px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:T.sans, outline:'none', background:T.surface, appearance:'none', minWidth:180, cursor:'pointer' }}>
                            {EXPORT_SCOPES.map(s => <option key={s} value={s}>{scopeWords(s)}</option>)}
                        </select>
                    </div>
                    <div>
                        <label style={{ display:'block', fontSize:11.5, fontWeight:600, color:T.inkMid, marginBottom:5 }}>Format</label>
                        <select value={adHocFmt} onChange={e => setAdHocFmt(e.target.value)}
                            style={{ padding:'7px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:T.sans, outline:'none', background:T.surface, appearance:'none', minWidth:100, cursor:'pointer' }}>
                            <option value="CSV">CSV</option>
                            <option value="JSON">JSON</option>
                        </select>
                    </div>
                    <DataBtn label={adhocLoading ? 'Exporting…' : '↓ Download now'} primary disabled={adhocLoading} onClick={handleAdHoc}/>
                </div>
                {adhocError && (
                    <div role="alert" style={{ display:'flex', alignItems:'flex-start', gap:12, marginTop:10, fontSize:12, color:T.danger, fontWeight:600 }}>
                        <span style={{ flex:1, minWidth:0 }}>{adhocError}</span>
                        <button onClick={() => setAdhocError(null)} style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>Close</button>
                    </div>
                )}
            </DataCard>

            {/* ── Scheduled exports table ── */}
            <DataCard
                title={`Scheduled exports (${schedules.length})`}
                desc={`Each runs at its time (UTC) and on Run now; its file is kept here ${EXPORT_FILE_DAYS} days and the Admins picked are emailed a link to this page. Times in your time (${zone}).`}
                headAction={<DataBtn label="+ New" onClick={() => { setEditingSched(null); setShowModal(true); }}/>}
            >
                {schedules.length === 0 ? (
                    <div style={{ padding:'24px 0', textAlign:'center', fontSize:12.5, color:T.inkMuted }}>
                        No schedules yet. Create one to get started.
                    </div>
                ) : (
                    <div style={{ overflowX:'auto' }}>
                        <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12.5, fontFamily:T.sans }}>
                            <thead><tr style={{ background:T.surface2 }}>{['Name','Entity','When it runs','Email to','Format','Last run','Next run','Status',''].map((h,i) => <th key={i} style={th}>{h}</th>)}</tr></thead>
                            <tbody>
                                {schedules.map((s,i) => {
                                    const st = scheduleStateOf(s, now);
                                    const read = readExportCadence(s);
                                    const to = (Array.isArray(s.recipientIds) ? s.recipientIds : []).map(id => roster.find(m => m && m.id === id)?.name || 'A member no longer here');
                                    const isBusy = busyIds.includes(s.id);   // its Pause / Enable, Run now or Delete is out (§0.247 review fix; §0.342 U33)
                                    const busyLink = { cursor:isBusy?'not-allowed':'pointer', opacity:isBusy?0.5:1 };
                                    return (
                                        <tr key={s.id} style={{ borderBottom: i < schedules.length-1 ? `1px solid ${T.border}` : 'none', opacity: s.enabled ? 1 : 0.62 }}>
                                            <td style={{ padding:'10px 12px', fontWeight:600 }}>{s.name}</td>
                                            <td style={{ padding:'10px 12px', fontSize:12, color:T.inkMid }}>{s.scope}</td>
                                            <td style={{ padding:'10px 12px', fontFamily:'ui-monospace,Menlo,monospace', fontSize:11 }} title={read.notes.join(' ') || undefined}>{s.cadence || '—'}</td>
                                            <td style={{ padding:'10px 12px', fontSize:12, maxWidth:200, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }} title={to.join(', ') || undefined}>{to.length ? to.join(', ') : 'No one'}</td>
                                            <td style={{ padding:'10px 12px' }}><DPill tone="neutral">{s.format}</DPill></td>
                                            <td style={{ padding:'10px 12px', color:T.inkMid, fontSize:12 }}>{s.lastRunAt ? fmtTs(s.lastRunAt) : '—'}{s.lastSize ? ' · ' + s.lastSize : ''}</td>
                                            <td style={{ padding:'10px 12px', color:T.inkMid, fontSize:12 }}>{nextRunWords(s, now, zone)}</td>
                                            <td style={{ padding:'10px 12px' }} title={st.words || undefined}><DPill tone={st.tone === 'muted' ? 'neutral' : st.tone}>{st.label}</DPill></td>
                                            <td style={{ padding:'10px 12px' }}>
                                                <div style={{ display:'flex', gap:8, justifyContent:'flex-end' }}>
                                                    <span onClick={() => handleRunNow(s)} style={{ fontSize:11, color:T.info, fontWeight:600, ...busyLink }} aria-disabled={isBusy}
                                                        title={isBusy ? 'Saving…' : s.enabled ? 'Runs once now; its next scheduled run is unchanged' : 'Runs once now; the schedule stays paused'}>Run now</span>
                                                    <span onClick={() => askToggle(s)} style={{ fontSize:11, color:T.info, fontWeight:600, ...busyLink }} aria-disabled={isBusy} title={isBusy ? 'Saving…' : undefined}>
                                                        {s.enabled ? 'Pause' : 'Enable'}
                                                    </span>
                                                    <span onClick={() => { if (!busyScheds.current.has(s.id)) { setEditingSched(s); setShowModal(true); } }} style={{ fontSize:11, color:T.info, fontWeight:600, ...busyLink }} aria-disabled={isBusy} title={isBusy ? 'Saving…' : undefined}>Edit</span>
                                                    <span onClick={() => askDelete(s)} style={{ fontSize:11, color:T.danger, cursor:isBusy?'not-allowed':'pointer', opacity:isBusy?0.5:1, fontWeight:600 }} aria-disabled={isBusy} title={isBusy ? 'Saving…' : undefined}>Delete</span>
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </DataCard>

            {/* ── Recent runs ── */}
            <DataCard title="Recent activity" desc={`Ad-hoc and scheduled runs — the newest 20, and every run whose file is still kept. A scheduled run's file can be downloaded here for ${EXPORT_FILE_DAYS} days.`}>
                {downloadError && (
                    <div role="alert" style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'10px 14px', marginBottom:12, background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, fontSize:12.5, color:T.danger, fontWeight:600 }}>
                        <span style={{ flex:1, minWidth:0 }}>✕ {downloadError.words}</span>
                        <button onClick={() => setDownloadError(null)} style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>Close</button>
                    </div>
                )}
                {runs.length === 0 ? (
                    <div style={{ padding:'24px 0', textAlign:'center', fontSize:12.5, color:T.inkMuted }}>No export runs yet.</div>
                ) : (
                    <div style={{ overflowX:'auto' }}>
                    <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12.5, fontFamily:T.sans }}>
                        <thead><tr style={{ background:T.surface2 }}>{['When','Name','By','Status','Rows','Format','Size','Duration','File'].map((h,i) => <th key={i} style={th}>{h}</th>)}</tr></thead>
                        <tbody>
                            {runs.map((r,i) => { const st = runStatusOf(r, now); const file = runFileOf(r); return (
                                <tr key={r.id} style={{ borderBottom: i < runs.length-1 ? `1px solid ${T.border}` : 'none' }}>
                                    <td style={{ padding:'10px 12px', color:T.inkMuted }}>{fmtTs(r.createdAt)}</td>
                                    <td style={{ padding:'10px 12px', fontWeight:500 }}>{r.name}</td>
                                    <td style={{ padding:'10px 12px', fontFamily:'ui-monospace,Menlo,monospace', fontSize:11 }}>{runByWords(r, schedules)}</td>
                                    <td style={{ padding:'10px 12px' }} title={st.words || undefined}><DPill tone={st.tone}>{st.label}</DPill></td>
                                    <td style={{ padding:'10px 12px', fontFamily:'ui-monospace,Menlo,monospace', fontSize:11.5 }}>{(r.rowCount || 0).toLocaleString()}</td>
                                    <td style={{ padding:'10px 12px' }}><DPill tone="neutral">{r.format}</DPill></td>
                                    <td style={{ padding:'10px 12px', fontFamily:'ui-monospace,Menlo,monospace', fontSize:11.5 }}>{fmtSize(r.sizeBytes)}</td>
                                    <td style={{ padding:'10px 12px', fontFamily:'ui-monospace,Menlo,monospace', fontSize:11 }}>{r.durationMs ? r.durationMs + 'ms' : '—'}</td>
                                    <td style={{ padding:'10px 12px', fontSize:11.5 }}>
                                        {file.download
                                            ? <span onClick={() => handleDownload(r)} aria-disabled={!!downloadingId} style={{ color:T.info, cursor: downloadingId ? 'not-allowed' : 'pointer', opacity: downloadingId ? 0.5 : 1, fontWeight:600 }}>{downloadingId === r.id ? 'Downloading…' : 'Download'}</span>
                                            : <span style={{ color:T.inkMuted }}>{file.label}</span>}
                                    </td>
                                </tr>
                            ); })}
                        </tbody>
                    </table>
                    </div>
                )}
            </DataCard>

            {/* ── GDPR / DSR queue ── */}
            <DataCard
                title={`GDPR / DSR queue (${openDsr} open)`}
                desc={`Data Subject Requests — respond within 30 days per GDPR Art. 15–17. Erasure: ${ERASURE_BACKUP_WORDS} ${COMPLETE_DELETES_NOTHING}`}
                headAction={<DataBtn label="+ New DSR" onClick={() => setShowDsrModal(true)}/>}
            >
                {dsrNotice && (
                    <div role="status" style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'10px 14px', marginBottom:12, background:T.surface2, borderLeft:`3px solid ${T.inkMid}`, borderRadius:4, fontSize:12.5, color:T.ink }}>
                        <span style={{ flex:1, minWidth:0 }}>{dsrNotice}</span>
                        <button onClick={() => setDsrNotice('')} aria-label="Close" style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>✕</button>
                    </div>
                )}
                {dsrItems.length === 0 ? (
                    <div style={{ padding:'24px 0', textAlign:'center', fontSize:12.5, color:T.inkMuted }}>No DSR requests on record.</div>
                ) : (
                    <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12.5, fontFamily:T.sans }}>
                        <thead><tr style={{ background:T.surface2 }}>{['Ticket','Subject','Type','Submitted','SLA','Status',''].map((h,i) => <th key={i} style={th}>{h}</th>)}</tr></thead>
                        <tbody>
                            {dsrItems.map((d,i) => { const left = slaWordsOf(d.slaDeadline, todayLocal()); const sla = d.status === 'completed' ? { ...left, text: 'Done', overdue: false } : left; return (
                                <tr key={d.id} style={{ borderBottom: i < dsrItems.length-1 ? `1px solid ${T.border}` : 'none' }}>
                                    <td style={{ padding:'10px 12px', fontFamily:'ui-monospace,Menlo,monospace', fontSize:11.5 }}>{d.id}</td>
                                    <td style={{ padding:'10px 12px', fontFamily:'ui-monospace,Menlo,monospace', fontSize:11.5 }}>{d.subject}</td>
                                    <td style={{ padding:'10px 12px' }}><DPill tone={d.type === 'erasure' ? 'danger' : 'neutral'}>{d.type === 'erasure' ? 'Erasure' : 'Access'}</DPill></td>
                                    <td style={{ padding:'10px 12px', color:T.inkMid }}>{fmtTs(d.createdAt)}</td>
                                    <td style={{ padding:'10px 12px', fontFamily:'ui-monospace,Menlo,monospace', fontSize:11, color: sla.overdue ? T.danger : T.inkMid }} title={sla.due ? `Due ${sla.due}` : undefined}>{sla.text}</td>
                                    <td style={{ padding:'10px 12px' }}><DPill tone={d.status === 'completed' ? 'ok' : 'info'}>{d.status === 'completed' ? 'Completed' : 'In progress'}</DPill></td>
                                    <td style={{ padding:'10px 12px', textAlign:'right' }}>
                                        {d.status !== 'completed' && (
                                            <span onClick={() => askDsrComplete(d)} title={d.type === 'erasure' ? COMPLETE_DELETES_NOTHING : undefined} style={{ fontSize:11, color:T.ok, cursor:'pointer', fontWeight:600 }}>Mark complete</span>
                                        )}
                                        {d.status === 'completed' && d.type === 'erasure' && !erasureSubjectRefusal(d.subject) && (   // one naming no address left no one out, and could not be completed again
                                            <button onClick={() => setReopening(d)} disabled={busyDsrIds.includes(d.id)} title={busyDsrIds.includes(d.id) ? 'Saving…' : undefined} style={{ fontSize:11, color:T.info, background:'none', border:'none', padding:0, cursor: busyDsrIds.includes(d.id) ? 'not-allowed' : 'pointer', opacity: busyDsrIds.includes(d.id) ? 0.5 : 1, fontWeight:600, fontFamily:T.sans }}>Reopen</button>
                                        )}
                                    </td>
                                </tr>
                            ); })}
                        </tbody>
                    </table>
                )}
            </DataCard>
        </div>
    );
};

// What an erasure means for the backups (state §0.340; Jeff, 7 Dec: "Age out + policy"; since §0.341 — Jeff, 8 Dec: "stay
// with 90 day deletion policy", "skipping a wider set of erased people", "Leave them out"): a snapshot already taken keeps
// the person until the backup retention deletes it, on a pass of the job (review §0.341 #5); once the request is completed, every new backup
// and every restore leave them out by the one rule (backupRestore.js erasedPlan), and the request stays as it is.
export const ERASURE_BACKUP_WORDS = 'Backups already taken keep this person until the backup retention deletes them (Settings → Data → Backup & restore: 7, 14, 30, 60 or 90 days — each is deleted on a pass of the backup job once it is older than that, the newest kept until a newer one is stored or it is 90 days old; a deletion that fails is tried again on every pass). An export file a run stored before then keeps them until it is deleted, 7 days after its run, and is not handed out once this request is marked Completed (an Accounts file excepted — it names no person). Once this request is marked Completed, every new backup, every restore and every export from this page (a scheduled run, a Run now, a Download now) leave out each contact, lead, Dispatch customer, technician and member whose email address is its Subject — with the logged emails, activities and tasks that are theirs alone, a Dispatch customer\'s locations, jobs and plan visits, and a technician\'s time off — and clear a link or address naming them on a record that stays; while an active member holds the address, nothing holding it is left out. So log the person\'s email address as the Subject — one address, like jane@example.com. A completed erasure cannot be edited or deleted; an Admin can reopen it with a reason.';

// A completed erasure reopened: what that brings back, and why it is done (state §0.433).
const ReopenDsrModal = ({ dsr, also, onClose, onSave }) => {
    const [reason, setReason] = React.useState('');
    const [saving, setSaving] = React.useState(false);
    const [saveError, setSaveError] = React.useState('');
    const requestClose = useLocalLayer(true, { onClose, dirty: !!reason.trim(), busy: saving });
    const handleSave = async () => {
        if (saving) return;
        const unsaid = reopenRefusal({ reason });
        if (unsaid) { setSaveError(unsaid.error); return; }
        setSaveError('');
        setSaving(true);
        const why = await onSave(dsr, reason.trim());
        setSaving(false);
        if (why) setSaveError(why);
    };
    return (
        <DataModal width={520} onClose={requestClose}>
            <DataModalHead title="Reopen this erasure?" sub={dsr.subject} onClose={requestClose}/>
            <div style={{ flex:1, overflowY:'auto', padding:22, fontSize:13, color:T.ink, lineHeight:1.5 }}>
                <div style={{ marginBottom:14 }}>It goes back to In progress. {also ? `This person stays left out until request ${also.id}, which names the same address, is reopened too.` : 'New backups, restores and exports will include the records holding this address again.'} Backups taken while it was Completed stay without them. If you restore an older backup, it can bring back their deleted records. Reopening does not add or delete anything now.</div>
                <FLm label="Why is it being reopened? (your name, the time and this reason are kept in the audit log)">
                    <textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={REASON_MAX} rows={3} readOnly={saving} style={{ ...inpSt, resize:'vertical' }}/>
                </FLm>
            </div>
            {saveError && <div role="alert" style={{ flexShrink:0, padding:'10px 22px', background:'rgba(156,58,46,0.08)', borderTop:`1px solid ${T.border}`, fontSize:12.5, color:T.danger, fontWeight:600 }}>✕ {saveError}</div>}
            <DataModalFoot>
                <DataBtn label="Cancel" disabled={saving} onClick={requestClose}/>
                <DataBtn label={saving ? 'Reopening…' : 'Reopen request'} primary disabled={saving} onClick={handleSave}/>
            </DataModalFoot>
        </DataModal>
    );
};

const NewDsrModal = ({ onClose, onSave }) => {
    const [subject, setSubject] = React.useState('');
    const [type,    setType]    = React.useState('access');
    const [notes,   setNotes]   = React.useState('');
    const [saving,  setSaving]  = React.useState(false);
    // A refused or unsent save, said here above the buttons and kept while the window is open (§0.245 4b, Q8).
    const [saveError, setSaveError] = React.useState('');
    const requestClose = useLocalLayer(true, { onClose, dirty: !!(subject.trim() || notes.trim()) || type !== 'access', busy: saving });
    // The request's id, one for this opening of the window (state §0.264, the unknown-save rule, Part 5): a press after an
    // answer that proved nothing sends it again, never a second request.
    const [newId] = React.useState(() => 'dsr_' + crypto.randomUUID());
    const inpStyle = { width:'100%', padding:'8px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:T.sans, outline:'none', background:T.surface, boxSizing:'border-box' };
    const handleSave = async () => {
        if (!subject.trim()) return;
        // An erasure's Subject is one email address (state §0.341 C6): refused here in the server's words, nothing sent.
        const unread = type === 'erasure' ? erasureSubjectRefusal(subject.trim()) : null;
        if (unread) { setSaveError(unread); return; }
        setSaveError('');
        setSaving(true);
        const why = await onSave({ id: newId, subject: subject.trim(), type, notes: notes.trim() || null });
        setSaving(false);
        if (why) setSaveError(why);
    };
    return (
        <DataModal onClose={requestClose}>
            <DataModalHead title="New DSR request" sub="Log a GDPR Data Subject Request. 30-day SLA starts today." onClose={requestClose}/>
            <div style={{ flex:1, overflowY:'auto', padding:22 }}>
                <FLm label="Subject (email or identifier)"><input maxLength={COLUMN_MAX['dsr_queue.subject']} value={subject} onChange={e => setSubject(e.target.value)} placeholder="user@example.com" style={inpStyle}/></FLm>
                <FLm label="Request type">
                    <select value={type} onChange={e => setType(e.target.value)} style={{ ...inpStyle, appearance:'none', cursor:'pointer' }}>
                        <option value="access">Access — provide a copy of their data</option>
                        <option value="erasure">Erasure — delete all their data (Right to be forgotten)</option>
                    </select>
                    {type === 'erasure' && <div style={{ marginTop:6, fontSize:12, color:T.inkMid }}>{ERASURE_BACKUP_WORDS}</div>}
                </FLm>
                <FLm label="Notes (optional)"><textarea value={notes} onChange={e => setNotes(e.target.value)} rows={3} placeholder="Any context…" style={{ ...inpStyle, resize:'vertical' }}/></FLm>
            </div>
            {saveError && <div role="alert" style={{ flexShrink:0, padding:'10px 22px', background:'rgba(156,58,46,0.08)', borderTop:`1px solid ${T.border}`, fontSize:12.5, color:T.danger, fontWeight:600 }}>✕ {saveError}</div>}
            <DataModalFoot>
                <DataBtn label="Cancel" onClick={requestClose}/>
                <DataBtn label={saving ? 'Saving…' : 'Create request'} primary disabled={!subject.trim() || saving} onClick={handleSave}/>
            </DataModalFoot>
        </DataModal>
    );
};
