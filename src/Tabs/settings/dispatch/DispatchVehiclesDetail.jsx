// settings/dispatch/DispatchVehiclesDetail.jsx
//
// Vehicles and equipment are DB records, not configuration. This panel is backed
// by the dispatch_vehicles and dispatch_equipment TABLES.
//
// It previously edited settings.dispatchVehicles / settings.dispatchEquipment —
// two blobs that nothing operational read. The dispatch board's vehicle filter
// and the technician "Assigned vehicle" dropdown both read the table, so a van
// added here never appeared where a dispatcher would look for it.
//
// Two consequences of the move, both deliberate:
//   • There is no "Save changes" button. Each record is written on its own save,
//     because a whole-blob PUT clobbers concurrent edits, and equipment state
//     changes when a tech checks something out.
//   • One equipment ROW is one physical unit. "2 pressure testers" is two rows
//     sharing a category, not a qty field. That is what lets one unit be out for
//     calibration while the other stays available — a quantity cannot express it.
//     Job and template requirements therefore point at a CATEGORY.
//
// The old blob keys are left in place, untouched. Nothing reads them for
// decisions any more, but deleting live data to tidy up is not worth the risk.
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useApp } from '../../../AppContext';
import { dbFetch, requestOrg, stillOrg } from '../../../utils/storage';
import { readRefusal, failureWords, maybeSaid, writeRefusalOf, refusalError, thrownSaid, unknownOf, alreadySaid } from '../../../utils/refusalWords.js';
import { heldCreate, overStored, keptSaid } from '../../../utils/createResend.js';
import { techChanges } from '../../../utils/techChanges.js';
import { techIdsOf } from '../../../utils/vehiclePair.js';
import { COLUMN_MAX } from '../../../utils/columnFit.js';
import { planImport, importCardShows, IMPORT_UNREAD } from '../../../utils/legacyDispatchImport.js';
import { T } from '../shared/tokens.js';
import { useRecordGuard } from '../shared/useRecordGuard.js';
import { Held } from '../shared/Held.jsx';
import { CSectionCard } from '../shared/form.jsx';
import { SPTable } from '../salesProcess/shared.jsx';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';
import { useEdited } from '../shared/useEdited.js';
import HeldSelect from '../../../components/ui/HeldSelect.jsx';
import { heldWords } from '../../../utils/heldWords.js';
import { VEHICLE_TYPES, VEHICLE_STATUSES, EQUIP_STATUSES } from '../../../utils/dispatchWords.js';

const labelise = (v) => String(v || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());

// A technician a record holds, by the list as read: never a bare id, and "not in your technicians" only over a list that was
// read (state §0.443) — a held one the list lacked read as nobody's.
const techWords = (t) => `${t.firstName || ''} ${t.lastName || ''}`.trim() || 'Unnamed technician';
const heldTechWords = (techsRead) => (techsRead ? heldWords('A technician', 'not in your technicians') : 'Saved technician — not checked');
const holderWords = (id, techs, techsRead) => {
    const t = (techs || []).find(x => x.id === id);
    return t ? techWords(t) : heldTechWords(techsRead);
};

const TECHS_UNREAD = 'The technicians are still being read.';
// A unit is out while its status says so and it names a holder: one left under any other status holds nothing (state §0.446).
const isOut = (e) => e?.status === 'checked_out' && !!(e.checkedOutToId || e.checkedOutJobId);

const statusColor = (s) => ({
    available:      T.ok,
    in_use:         T.info,
    checked_out:    T.info,
    maintenance:    T.warn,
    out_of_service: T.danger,
}[s] || T.inkMuted);

const inputSt = {
    width: '100%', padding: '7px 10px', border: `1px solid ${T.borderStrong}`,
    borderRadius: T.r, fontSize: 13, fontFamily: T.sans, outline: 'none',
    boxSizing: 'border-box', background: T.surface,
};

const btnPrimary = {
    padding: '7px 14px', background: T.ink, color: '#fbf8f3', border: 'none',
    borderRadius: T.r, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans,
};

const btnGhost = {
    padding: '7px 14px', background: T.surface, border: `1px solid ${T.borderStrong}`,
    borderRadius: T.r, fontSize: 12.5, fontWeight: 600, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans,
};

// Defined at module scope. A component declared inside the panel would be a new
// type on every render, remounting these inputs and losing focus per keystroke.
const FieldRow = ({ label, children, span }) => (
    <div style={span ? { gridColumn: '1 / -1' } : undefined}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase',
            letterSpacing: 0.6, marginBottom: 5, fontFamily: T.sans }}>{label}</div>
        {children}
    </div>
);

const StatusPill = ({ status }) => (
    <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 3, fontWeight: 600,
        background: `${statusColor(status)}14`, color: statusColor(status), fontFamily: T.sans }}>
        {labelise(status)}
    </span>
);

const RowMenuButton = ({ onOpen }) => (
    <button onClick={onOpen} style={{ background: 'none', border: 'none', cursor: 'pointer',
        color: T.inkMuted, fontSize: 16, fontWeight: 700, padding: '0 2px', lineHeight: 1 }}>⋯</button>
);

// `also`: who else has the vehicle than the one the form opened on, while they still have it (state §0.446).
const VehicleForm = ({ draft, set, techs, techsRead, techsError, also, onSave, onDelete, onCancel, busy, error }) => (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <FieldRow label="Name *">
            <input maxLength={COLUMN_MAX['dispatch_vehicles.name']} value={draft.name || ''} onChange={e => set('name', e.target.value)}
                placeholder="e.g. Van 3 — HVAC" style={inputSt}/>
        </FieldRow>
        <FieldRow label="Type">
            {/* Read lower-cased, as the job templates read a class: an imported "Van" is a van. */}
            <HeldSelect value={String(draft.type || 'van').trim().toLowerCase()} held="not a vehicle type" label={labelise(draft.type)}
                onChange={e => set('type', e.target.value)} style={inputSt}>
                {VEHICLE_TYPES.map(t => <option key={t} value={t}>{labelise(t)}</option>)}
            </HeldSelect>
        </FieldRow>
        <FieldRow label="Licence plate">
            <input value={draft.licensePlate || ''} onChange={e => set('licensePlate', e.target.value)} style={inputSt}/>
        </FieldRow>
        <FieldRow label="Status">
            <HeldSelect value={draft.status || 'available'} held="not a vehicle status" label={labelise(draft.status)}
                onChange={e => set('status', e.target.value)} style={inputSt}>
                {VEHICLE_STATUSES.map(s => <option key={s} value={s}>{labelise(s)}</option>)}
            </HeldSelect>
        </FieldRow>
        <FieldRow label="Make">
            <input maxLength={COLUMN_MAX['dispatch_vehicles.make']} value={draft.make || ''} onChange={e => set('make', e.target.value)} style={inputSt}/>
        </FieldRow>
        <FieldRow label="Model">
            <input maxLength={COLUMN_MAX['dispatch_vehicles.model']} value={draft.model || ''} onChange={e => set('model', e.target.value)} style={inputSt}/>
        </FieldRow>
        <FieldRow label="Assigned technician">
            <select value={draft.assignedTechId || ''} disabled={!techsRead} title={techsRead ? undefined : techsError || TECHS_UNREAD}
                onChange={e => set('assignedTechId', e.target.value || null)} style={inputSt}>
                <option value="">— Unassigned —</option>
                {draft.assignedTechId && !(techs || []).some(t => t.id === draft.assignedTechId) && (
                    <option value={draft.assignedTechId} disabled>{heldTechWords(techsRead)}</option>
                )}
                {(techs || []).map(t => <option key={t.id} value={t.id}>{techWords(t)}</option>)}
            </select>
            {techsRead && also.length > 0 && (
                <div style={{ marginTop: 5, fontSize: 11.5, color: T.inkMid, lineHeight: 1.4, fontFamily: T.sans }}>
                    {`Also ${also.length > 1 ? 'have' : 'has'} it: ${also.join(', ')}. Picking anyone else here moves the vehicle to them alone; Unassigned takes it off everyone.`}
                </div>
            )}
        </FieldRow>
        <FieldRow label="Odometer (miles)">
            <input type="number" min="0" value={draft.odometer ?? ''}
                onChange={e => set('odometer', e.target.value)}
                onBlur={e => { const n = parseInt(e.target.value, 10); set('odometer', Number.isFinite(n) ? n : null); }}
                style={inputSt}/>
        </FieldRow>
        <FieldRow label="Notes" span>
            <textarea value={draft.notes || ''} onChange={e => set('notes', e.target.value)} rows={2}
                style={{ ...inputSt, resize: 'vertical' }}/>
        </FieldRow>
        <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 10 }}>
            <button onClick={onSave} disabled={busy} style={{ ...btnPrimary, opacity: busy ? 0.6 : 1 }}>
                {busy ? 'Saving…' : (draft._isNew ? 'Create vehicle' : 'Save vehicle')}
            </button>
            <button onClick={onCancel} disabled={busy} style={{ ...btnGhost, opacity: busy ? 0.6 : 1 }}>Cancel</button>
            {!draft._isNew && (
                <button onClick={onDelete} disabled={busy} style={{ ...btnGhost, color: T.danger, marginLeft: 'auto', opacity: busy ? 0.6 : 1 }}>Delete</button>
            )}
            {error && <span style={{ fontSize: 12, fontWeight: 600, color: T.danger, fontFamily: T.sans }}>{error}</span>}
        </div>
    </div>
);

const EquipmentForm = ({ draft, set, categories, techs, techsRead, onSave, onDelete, onCancel, busy, error }) => (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <FieldRow label="Name *">
            <input maxLength={COLUMN_MAX['dispatch_equipment.name']} value={draft.name || ''} onChange={e => set('name', e.target.value)}
                placeholder="e.g. Pressure Tester #1" style={inputSt}/>
        </FieldRow>
        <FieldRow label="Category *">
            {/* Requirements on jobs and templates point at the category, so this is
                the field that matters operationally. Free typing is allowed, but
                existing categories are offered first to stop near-duplicates
                ("Pressure Tester" vs "Pressure tester") splitting the pool. */}
            <input list="equip-categories" maxLength={COLUMN_MAX['dispatch_equipment.category']} value={draft.category || ''}
                onChange={e => set('category', e.target.value)}
                placeholder="e.g. Pressure Tester" style={inputSt}/>
            <datalist id="equip-categories">
                {(categories || []).map(c => <option key={c} value={c}/>)}
            </datalist>
        </FieldRow>
        <FieldRow label="Serial number">
            <input value={draft.serialNumber || ''} onChange={e => set('serialNumber', e.target.value)} style={inputSt}/>
        </FieldRow>
        <FieldRow label="Asset tag">
            <input value={draft.assetTag || ''} onChange={e => set('assetTag', e.target.value)} style={inputSt}/>
        </FieldRow>
        <FieldRow label="Status">
            <HeldSelect value={draft.status || 'available'} held="not an equipment status" label={labelise(draft.status)}
                onChange={e => set('status', e.target.value)} style={inputSt}>
                {EQUIP_STATUSES.map(s => <option key={s} value={s}>{labelise(s)}</option>)}
            </HeldSelect>
        </FieldRow>
        <FieldRow label="Next calibration">
            <input type="date" value={draft.nextCalibrationDate || ''}
                onChange={e => set('nextCalibrationDate', e.target.value || null)} style={inputSt}/>
        </FieldRow>
        {draft.checkedOutToId && (
            <div style={{ gridColumn: '1 / -1', padding: '7px 10px', borderRadius: T.r,
                background: `${T.info}12`, borderLeft: `3px solid ${T.info}`, fontSize: 11.5, fontFamily: T.sans, color: T.ink }}>
                Checked out to: {holderWords(draft.checkedOutToId, techs, techsRead)}
            </div>
        )}
        <FieldRow label="Notes" span>
            <textarea value={draft.notes || ''} onChange={e => set('notes', e.target.value)} rows={2}
                style={{ ...inputSt, resize: 'vertical' }}/>
        </FieldRow>
        <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 10 }}>
            <button onClick={onSave} disabled={busy} style={{ ...btnPrimary, opacity: busy ? 0.6 : 1 }}>
                {busy ? 'Saving…' : (draft._isNew ? 'Create item' : 'Save item')}
            </button>
            <button onClick={onCancel} disabled={busy} style={{ ...btnGhost, opacity: busy ? 0.6 : 1 }}>Cancel</button>
            {!draft._isNew && (
                <button onClick={onDelete} disabled={busy} style={{ ...btnGhost, color: T.danger, marginLeft: 'auto', opacity: busy ? 0.6 : 1 }}>Delete</button>
            )}
            {error && <span style={{ fontSize: 12, fontWeight: 600, color: T.danger, fontFamily: T.sans }}>{error}</span>}
        </div>
    </div>
);

// Legacy blob → table rows: src/utils/legacyDispatchImport.js (state §0.243, Q7 "Send only
// what's missing"): the import sends only the rows the tables do not hold yet. A row made meanwhile is
// answered 'idInUse' and left as it is (state §0.291).

// The words of a refusal, with no stop of their own (a sentence follows them).
const unstopped = (why) => String(why).replace(/[.\s]+$/, '');

// The tables as they are now, read for the import's plan — never this panel's earlier load:
// another tab or member may have imported since. Throws the words of a read that failed.
const readHeld = async () => {
    let vRes, eRes;
    try {
        [vRes, eRes] = await Promise.all([
            dbFetch('/.netlify/functions/dispatch-vehicles'),
            dbFetch('/.netlify/functions/dispatch-equipment'),
        ]);
    } catch {
        throw new Error('the server could not be reached');
    }
    if (!vRes.ok) throw new Error(`the vehicles couldn't be read (${unstopped(await readRefusal(vRes))})`);
    if (!eRes.ok) throw new Error(`the equipment couldn't be read (${unstopped(await readRefusal(eRes))})`);
    try {
        const [vJson, eJson] = await Promise.all([vRes.json(), eRes.json()]);
        return { vehicles: vJson && vJson.vehicles, equipment: eJson && eJson.equipment };
    } catch {
        throw new Error("the vehicles and equipment answer couldn't be read");
    }
};

export const DispatchVehiclesDetail = ({ settings, onBack, setSettingsDirty }) => {
    const { showConfirm } = useApp();
    const [vehicles,  setVehicles]  = useState([]);
    const [equipment, setEquipment] = useState([]);
    const [techs,     setTechs]     = useState([]);
    const [loading,   setLoading]   = useState(true);
    const [loadError, setLoadError] = useState('');
    // The technicians are read apart from the fleet (§0.243): their refusal is said as its own and fails
    // neither the vehicles and equipment nor the import, which plans by those two alone.
    const [techsError, setTechsError] = useState('');
    const [techsRead,  setTechsRead]  = useState(false);   // the last read of them landed: only then is one "not in your technicians"
    // True once the tables have answered a load; false until then and after one fails.
    // The import's plan counts against them only when they did (Q7).
    const [fleetLoaded, setFleetLoaded] = useState(false);

    const [vDraft, setVDraft] = useState(null);
    const [eDraft, setEDraft] = useState(null);
    // What each form was last filled from: its edits are measured against that (useEdited.js, state §0.411).
    const [vFrom, setVFrom] = useState(null);
    const [eFrom, setEFrom] = useState(null);
    // Taken from the list: a field an earlier press sent, its answer proving nothing, is measured against the row again, as
    // Dispatch's own forms do — sent once more, it put an old value over what is stored.
    // A vehicle's technician is who has it (src/utils/vehiclePair.js, state §0.446), whichever screen gave it to them: in the draft
    // and in what it is measured against alike, so a form nobody touched sends none.
    const openVehicle = (raw) => { const rec = { ...raw, assignedTechId: techIdsOf(raw, vehicles, techs)[0] ?? null }; delete unsure.current[rec.id]; setVDraft(rec); setVFrom(rec); setVError(''); };
    const openEquipment = (rec) => { delete unsure.current[rec.id]; setEDraft(rec); setEFrom(rec); setEError(''); };
    const [vBusy,  setVBusy]  = useState(false);   // each card its own: one's press out never frees, or holds, the other's form
    const [eBusy,  setEBusy]  = useState(false);
    // Text typed and not saved: the leave guards ask about it (state §0.411).
    const vEdited = useEdited(vDraft, vFrom), eEdited = useEdited(eDraft, eFrom);
    const noteToGuard = useRecordGuard([[vDraft && vFrom, vEdited, vBusy], [eDraft && eFrom, eEdited, eBusy]]);
    const [vError, setVError] = useState('');
    const [eError, setEError] = useState('');
    // A create answered with the record an earlier press made, standing otherwise now: said, until its Close (§0.291).
    const [vSaid, setVSaid] = useState('');
    const [eSaid, setESaid] = useState('');
    // A new record's bodies whose answer proved nothing, by its id (state §0.291): any may be the one stored.
    const unproven = useRef({});
    // An edit sends only what was changed in its form (state §0.420; guide §18b157): it sent the whole record as the form took it,
    // so a form opened before another member's change put the old technician, status or odometer back. The fields of an edit
    // whose answer proved nothing, by its record's id: sent again though they read as the form took them.
    const unsure = useRef({});
    const keepSentEdit = (id, sent) => { unsure.current[id] = [...new Set([...(unsure.current[id] || []), ...Object.keys(sent)])]; };
    const keepSentNew = (body) => { if (body) (unproven.current[body.id] = unproven.current[body.id] || []).push(body); };

    const [importing,    setImporting]    = useState(false);
    const [importResult, setImportResult] = useState('');
    const [importError,  setImportError]  = useState('');   // kept until closed

    const legacyVehicles  = settings?.dispatchVehicles  || [];
    const legacyEquipment = settings?.dispatchEquipment || [];

    const loadSeq = useRef(0);   // two reads can be out at once (each card's save reads the fleet again): the last asked is the one shown
    const load = useCallback(async () => {
        const seq = ++loadSeq.current;
        setLoading(true);
        setLoadError('');
        setTechsError('');
        try {
            const [vRes, eRes, tRes] = await Promise.all([
                dbFetch('/.netlify/functions/dispatch-vehicles'),
                dbFetch('/.netlify/functions/dispatch-equipment'),
                dbFetch('/.netlify/functions/dispatch-technicians'),
            ]);
            if (seq !== loadSeq.current) return;
            // The technicians first, apart (§0.243): a refusal of theirs failed the whole load, so the
            // import card blamed the vehicles and equipment and refused an import that could run.
            // Their names stay as last read; the words say why they may be missing.
            if (!tRes.ok) {
                const why = unstopped(await readRefusal(tRes));
                if (seq !== loadSeq.current) return;
                setTechsError(`The technicians couldn't be read (${why}), so who is assigned to what may not show. Refresh to try again.`);
                setTechsRead(false);
            } else {
                const tJson = await tRes.json().catch(() => null);
                if (seq !== loadSeq.current) return;
                if (tJson) setTechs(tJson.technicians || []);
                setTechsRead(!!tJson);
                if (!tJson) setTechsError("The technicians' answer couldn't be read, so who is assigned to what may not show. Refresh to try again.");
            }
            // dbFetch returns a Response and does not throw on 4xx/5xx. Reading
            // `.vehicles` off an error body would fall through `|| []` and render
            // as an empty fleet — a failure indistinguishable from no data.
            // A refusal says the server's words, else its status (§0.243) — it said "Failed to load vehicles (403)".
            if (!vRes.ok) throw new Error(`The vehicles couldn't be read (${unstopped(await readRefusal(vRes))}).`);
            if (!eRes.ok) throw new Error(`The equipment couldn't be read (${unstopped(await readRefusal(eRes))}).`);
            const [vJson, eJson] = await Promise.all([vRes.json(), eRes.json()]);
            if (seq !== loadSeq.current) return;
            setVehicles(vJson.vehicles    || []);
            setEquipment(eJson.equipment  || []);
            setFleetLoaded(true);
        } catch (err) {
            if (seq !== loadSeq.current) return;
            setLoadError(failureWords(err));   // plain words — never "Failed to fetch" or a parse error's (§0.247)
            setFleetLoaded(false);
        }
        setLoading(false);
    }, []);

    useEffect(() => { load(); }, [load]);

    // This panel writes each record on its own save, so it has no unsaved-changes
    // state. Clear the shared flag explicitly — inheriting a stale `true` from a
    // previously open panel would arm a navigation guard with nothing to save.
    useEffect(() => {
        if (setSettingsDirty) setSettingsDirty(false);
        return () => { if (setSettingsDirty) setSettingsDirty(false); };
    }, [setSettingsDirty]);

    const categories = [...new Set(equipment.map(e => (e.category || '').trim()).filter(Boolean))].sort();
    const techName = (id) => (id ? holderWords(id, techs, techsRead) : '—');
    const heldBy = (v) => techIdsOf(v, vehicles, techs);
    const loaded = (list, draft) => list.find(x => x.id === draft.id);
    const alsoHas = (ids) => (ids.includes(vFrom.assignedTechId) ? ids.filter(id => id !== vFrom.assignedTechId).map(techName) : []);

    // ── Vehicle writes ───────────────────────────────────────────────────────
    const saveVehicle = async () => {
        if (!vDraft) return;
        if (!(vDraft.name || '').trim()) { setVError('Name is required.'); return; }
        setVBusy(true); setVError(''); setVSaid('');
        let sentNew = null, sentEdit = null;
        try {
            const body = { ...vDraft, name: vDraft.name.trim() };
            delete body._isNew;
            if (vDraft._isNew) sentNew = body;
            else sentEdit = techChanges(body, vFrom, unsure.current[vDraft.id]);
            const url = vDraft._isNew
                ? '/.netlify/functions/dispatch-vehicles'
                : '/.netlify/functions/dispatch-vehicles?id=' + encodeURIComponent(vDraft.id);
            const res = await dbFetch(url, {
                method: vDraft._isNew ? 'POST' : 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(sentEdit || body),
            });
            // The ok check first (§0.243): the server's words, else its status — never "HTTP N".
            // The role's sentence only for the server's own 403 (state §0.264, the unknown-save rule, Part 5).
            if (!res.ok) {
                const r = await writeRefusalOf(res, 'Your role cannot change vehicles.');
                const held = sentNew ? heldCreate(res.status, r.body, 'vehicle', vDraft.id) : null;
                if (!held) throw refusalError(r.words, r.heard);
                // An earlier press of this create landed (state §0.291): what was changed since is an edit of it, to save.
                const bodies = unproven.current[vDraft.id] || [];
                const shown = overStored(body, held, bodies);
                delete unproven.current[vDraft.id];
                setVehicles(prev => [...prev.filter(x => x.id !== held.id), held]);   // shown though the read after it fails
                await load();
                if (shown.mine.length) { setVFrom(held); setVDraft(d => (d && d.id === held.id ? overStored({ ...d, name: (d.name || '').trim() }, held, bodies).draft : d)); setVError(keptSaid('The vehicle')); setVBusy(false); return; }
                if (shown.differs) setVSaid(alreadySaid('The vehicle', 'created'));
                setVDraft(null); setVBusy(false); return;
            }
            delete unproven.current[vDraft.id];
            delete unsure.current[vDraft.id];
            await load();
            setVDraft(null);
        } catch (err) {
            // An answer that proves nothing may have saved it: said so, the draft kept with its id — a press again is answered
            // with the vehicle it made (state §0.264, the unknown-save rule, Part 5; §0.291).
            if (unknownOf(err)) { keepSentNew(sentNew); if (sentEdit) keepSentEdit(vDraft.id, sentEdit); }
            noteToGuard(unknownOf(err) ? 'unknown' : true, vFrom);
            setVError(thrownSaid(err, 'The vehicle', 'saved'));
        }
        setVBusy(false);
    };

    // Asked first, once its guards have passed — they read the record as loaded, never the draft (state §0.446).
    const deleteVehicle = () => {
        if (!vDraft || vDraft._isNew || vBusy) return;
        if (heldBy(loaded(vehicles, vDraft)).length) { setVError('Unassign the technician before deleting this vehicle.'); return; }
        showConfirm(`Delete the vehicle "${vFrom.name}"? This cannot be undone.`, sendVehicleDelete);
    };
    const sendVehicleDelete = async () => {
        setVBusy(true); setVError('');
        try {
            const res = await dbFetch('/.netlify/functions/dispatch-vehicles?id=' + encodeURIComponent(vDraft.id), { method: 'DELETE' });
            // A 403 keeps the role's sentence (Q13); any other refusal the server's words, else its status — never
            // "HTTP N" (§0.247 Part 8).
            if (!res.ok) { const r = await writeRefusalOf(res, 'Your role cannot delete vehicles.'); throw refusalError(r.words, r.heard); }
            await load();
            setVDraft(null); noteToGuard('deleted');
        } catch (err) {
            noteToGuard(unknownOf(err) ? 'delete-unknown' : 'delete-refused');
            setVError(thrownSaid(err, 'The vehicle', 'deleted'));   // maybe (state §0.264, the unknown-save rule, Part 5)
        }
        setVBusy(false);
    };

    // ── Equipment writes ─────────────────────────────────────────────────────
    const saveEquipment = async () => {
        if (!eDraft) return;
        if (!(eDraft.name || '').trim())     { setEError('Name is required.'); return; }
        if (!(eDraft.category || '').trim()) { setEError('Category is required — job requirements point at it.'); return; }
        setEBusy(true); setEError(''); setESaid('');
        let sentNew = null, sentEdit = null;
        try {
            const body = { ...eDraft, name: eDraft.name.trim(), category: eDraft.category.trim() };
            delete body._isNew;
            if (eDraft._isNew) sentNew = body;
            else sentEdit = techChanges(body, eFrom, unsure.current[eDraft.id]);
            const url = eDraft._isNew
                ? '/.netlify/functions/dispatch-equipment'
                : '/.netlify/functions/dispatch-equipment?id=' + encodeURIComponent(eDraft.id);
            const res = await dbFetch(url, {
                method: eDraft._isNew ? 'POST' : 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(sentEdit || body),
            });
            // The ok check first (§0.243): the server's words, else its status — never "HTTP N".
            // The role's sentence only for the server's own 403 (state §0.264, the unknown-save rule, Part 5).
            if (!res.ok) {
                const r = await writeRefusalOf(res, 'Your role cannot change equipment.');
                const held = sentNew ? heldCreate(res.status, r.body, 'item', eDraft.id) : null;
                if (!held) throw refusalError(r.words, r.heard);
                // An earlier press of this create landed (state §0.291): what was changed since is an edit of it, to save.
                const bodies = unproven.current[eDraft.id] || [];
                const shown = overStored(body, held, bodies);
                delete unproven.current[eDraft.id];
                setEquipment(prev => [...prev.filter(x => x.id !== held.id), held]);
                await load();
                if (shown.mine.length) { setEFrom(held); setEDraft(d => (d && d.id === held.id ? overStored({ ...d, name: (d.name || '').trim(), category: (d.category || '').trim() }, held, bodies).draft : d)); setEError(keptSaid('The equipment')); setEBusy(false); return; }
                if (shown.differs) setESaid(alreadySaid('The equipment', 'created'));
                setEDraft(null); setEBusy(false); return;
            }
            delete unproven.current[eDraft.id];
            delete unsure.current[eDraft.id];
            await load();
            setEDraft(null);
        } catch (err) {
            // An answer that proves nothing may have saved it: said so, the draft kept with its id (state §0.264, Part 5; §0.291).
            if (unknownOf(err)) { keepSentNew(sentNew); if (sentEdit) keepSentEdit(eDraft.id, sentEdit); }
            noteToGuard(unknownOf(err) ? 'unknown' : true, eFrom);
            setEError(thrownSaid(err, 'The equipment', 'saved'));
        }
        setEBusy(false);
    };

    const deleteEquipment = () => {
        if (!eDraft || eDraft._isNew || eBusy) return;
        if (isOut(loaded(equipment, eDraft))) { setEError('This item is checked out. Set its status to Available, save, then delete it.'); return; }
        showConfirm(`Delete the equipment item "${eFrom.name}"? This cannot be undone.`, sendEquipmentDelete);
    };
    const sendEquipmentDelete = async () => {
        setEBusy(true); setEError('');
        try {
            const res = await dbFetch('/.netlify/functions/dispatch-equipment?id=' + encodeURIComponent(eDraft.id), { method: 'DELETE' });
            // A 403 keeps the role's sentence (Q13); any other refusal the server's words, else its status (§0.247).
            if (!res.ok) { const r = await writeRefusalOf(res, 'Your role cannot delete equipment.'); throw refusalError(r.words, r.heard); }
            await load();
            setEDraft(null); noteToGuard('deleted');
        } catch (err) {
            noteToGuard(unknownOf(err) ? 'delete-unknown' : 'delete-refused');
            setEError(thrownSaid(err, 'The equipment', 'deleted'));   // maybe (state §0.264, the unknown-save rule, Part 5)
        }
        setEBusy(false);
    };

    // ── One-time import from the retired settings blobs ──────────────────────
    // Only what the tables do not hold yet is sent (Q7). A row made meanwhile is answered with itself and left as it is (§0.291);
    // two entries of the old list with one id are said — the second never is the first, in the tables or not (§0.445).
    // With no answered load, every row would look missing — it refuses and says so.
    const runImport = async () => {
        if (loadError || !fleetLoaded) { setImportError(IMPORT_UNREAD); return; }
        setImporting(true); setImportResult(''); setImportError('');
        const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
        let plan;
        try {
            plan = planImport({ vehicles: legacyVehicles, equipment: legacyEquipment }, await readHeld());
        } catch (err) {
            if (!stillOrg(askedOrg)) return;
            setImportError(`The import didn't run: ${unstopped(failureWords(err))}. Refresh, then try again.`);
            setImporting(false);
            return;
        }
        if (!stillOrg(askedOrg)) return;
        if (!plan.known) { setImportError(IMPORT_UNREAD); setImporting(false); return; }
        // A row the server refused was not imported; a row whose answer proved nothing may have been, said apart (state
        // §0.264, the unknown-save rule, Part 5; guide §18b134 rule 11) — a press again re-reads the tables first.
        let ok = 0, already = 0; const failed = []; const maybe = [];
        const answered = async (res, key, row) => {
            if (res.ok) { ok++; return; }
            const r = await writeRefusalOf(res);
            if (heldCreate(res.status, r.body, key, row.id)) { already++; return; }
            (r.heard ? failed : maybe).push(`${row.name}: ${unstopped(r.words)}`);
        };
        for (const row of plan.vehicles) {
            if (!stillOrg(askedOrg)) return;   // the next POST would carry the new org's token
            try {
                await answered(await dbFetch('/.netlify/functions/dispatch-vehicles', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row) }), 'vehicle', row);
            } catch { maybe.push(`${row.name}: the server could not be reached`); }
        }
        for (const row of plan.equipment) {
            if (!stillOrg(askedOrg)) return;
            try {
                await answered(await dbFetch('/.netlify/functions/dispatch-equipment', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row) }), 'item', row);
            } catch { maybe.push(`${row.name}: the server could not be reached`); }
        }
        for (const name of plan.repeated) failed.push(`${name}: another entry of the old list has the same id`);
        await load();
        if (!stillOrg(askedOrg)) return;
        if (failed.length || maybe.length) {
            const listed = (rows) => `${rows.slice(0, 3).join('; ')}${rows.length > 3 ? '…' : ''}`;
            setImportError((plan.count ? `Imported ${ok} of ${plan.count}.` : 'Nothing else was missing.')
                + (already ? ` ${already} already in the tables.` : '')
                + (failed.length ? ` ${failed.length} not imported — ${listed(failed)}.` : '')
                + (maybe.length ? ` ${maybeSaid(`${maybe.length} record${maybe.length === 1 ? '' : 's'}`, 'imported', listed(maybe), maybe.length > 1)}.` : ''));
        } else {
            setImportResult(plan.count === 0
                ? 'Nothing was missing: every entry of the old list is already in the tables.'
                : `Imported ${ok} record${ok === 1 ? '' : 's'}.${already ? ` ${already} already in the tables.` : ''}`);
        }
        setImporting(false);
    };

    // What the card counts: the rows still to import, against the tables as last loaded —
    // not known (and nothing counted) until a load answered, or after one failed.
    const importPlan = planImport({ vehicles: legacyVehicles, equipment: legacyEquipment },
        fleetLoaded && !loadError ? { vehicles, equipment } : null);
    const showImport = importCardShows(importPlan,
        { importing, said: !!(importResult || importError), loadFailed: !!loadError });
    const closeImportWords = () => { setImportResult(''); setImportError(''); };

    // Rows under a Refresh that failed are an earlier read's (state §0.446).
    const oldRows = loadError && (vehicles.length || equipment.length) ? 'What is below is from the last time it was read.' : '';
    return (
        <CategoryDetailChrome error={[loadError, techsError, oldRows].filter(Boolean).join(' ')} crumb="Vehicles & equipment" category="Dispatch" title="Vehicles & equipment"
            subtitle="Your fleet and tool inventory. Each equipment row is one physical unit; jobs require a category, and scheduling counts the units actually available."
            onBack={onBack}
            rightActions={
                <button onClick={load} disabled={loading} style={btnGhost}>{loading ? 'Loading…' : 'Refresh'}</button>
            }>

            {showImport && (
                <CSectionCard title="Import from the old settings list"
                    desc="Vehicles and equipment used to live in workspace settings, where nothing operational read them.">
                    <div style={{ fontSize: 12.5, fontFamily: T.sans, color: T.inkMid, lineHeight: 1.6 }}>
                        {!importPlan.known ? (
                            <>The vehicles and equipment couldn't be read, so what the old list still has to import can't be counted. Refresh to try again.</>
                        ) : importPlan.count > 0 ? (
                            <>
                                Creates <strong style={{ color: T.ink }}>{importPlan.vehicles.length} vehicle(s)</strong> and{' '}
                                <strong style={{ color: T.ink }}>{importPlan.equipment.length} equipment unit(s)</strong> — the old list's entries not in the tables yet.
                                An item with a quantity becomes that many units, all sharing one category.
                                A vehicle or unit already in the tables is never sent again, so nothing changed since is overwritten;
                                one deleted after an import counts here again. Nothing is deleted from the old list.
                            </>
                        ) : (
                            <>Every entry of the old list is in the tables.</>
                        )}
                    </div>
                    <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
                        {importPlan.count > 0 && (
                            <button onClick={runImport} disabled={importing || loading || !importPlan.known}
                                style={{ ...btnPrimary, opacity: importing || loading || !importPlan.known ? 0.6 : 1 }}>
                                {importing ? 'Importing…' : 'Import now'}
                            </button>
                        )}
                        {importResult && <span style={{ fontSize: 12, fontFamily: T.sans, color: T.inkMid }}>{importResult}</span>}
                        {importError && <span style={{ fontSize: 12, fontWeight: 600, fontFamily: T.sans, color: T.danger, flex: 1, minWidth: 0 }}>{importError}</span>}
                        {(importResult || importError) && !importing && (
                            <button onClick={closeImportWords}
                                style={{ fontSize: 11, color: T.inkMid, background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, fontFamily: T.sans, padding: 0 }}>
                                Close
                            </button>
                        )}
                    </div>
                </CSectionCard>
            )}

            {/* ── Vehicles ─────────────────────────────────────────────────── */}
            <CSectionCard title="Vehicles" desc="Read by the dispatch board filter and the technician record.">
                <SPTable columns={[
                    { key: 'name',   label: 'Vehicle',     w: '1.4fr' },
                    { key: 'type',   label: 'Type',        w: '100px' },
                    { key: 'plate',  label: 'Plate',       w: '110px' },
                    { key: 'tech',   label: 'Assigned to', w: '1fr' },
                    { key: 'status', label: 'Status',      w: '120px' },
                    { key: 'more',   label: '',            w: '28px' },
                ]} rows={vehicles.map(v => ({
                    name:   <span style={{ fontWeight: 600, color: T.ink, cursor: 'pointer' }}
                                onClick={() => { if (vBusy) return; openVehicle({ ...v }); }}>{v.name}</span>,
                    type:   <span style={{ fontSize: 12, color: T.inkMid }}>{labelise(v.type)}</span>,
                    plate:  <span style={{ fontSize: 12, color: T.inkMuted, fontFamily: 'ui-monospace,Menlo,monospace' }}>{v.licensePlate || '—'}</span>,
                    tech:   <span style={{ fontSize: 12, color: T.inkMid }}>{heldBy(v).map(techName).join(', ') || '—'}</span>,
                    status: <StatusPill status={v.status || 'available'}/>,
                    more:   <RowMenuButton onOpen={() => { if (vBusy) return; openVehicle({ ...v }); }}/>,
                }))}/>
                {vehicles.length === 0 && !loading && !loadError && (
                    <div style={{ padding: '14px 2px', fontSize: 12.5, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>
                        No vehicles yet.
                    </div>
                )}
                {vSaid && (
                    <div role="status" style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 12, padding: '8px 12px', background: T.surface2,
                        border: `1px solid ${T.border}`, borderRadius: 4, fontSize: 12, fontFamily: T.sans, color: T.ink }}>
                        <span style={{ flex: 1, minWidth: 0 }}>{vSaid}</span>
                        <button onClick={() => setVSaid('')}
                            style={{ fontSize: 11, color: T.inkMid, background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, fontFamily: T.sans, padding: 0 }}>
                            Close
                        </button>
                    </div>
                )}
                {vDraft ? (
                    <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${T.border}` }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: T.ink, marginBottom: 12, fontFamily: T.sans }}>
                            {vDraft._isNew ? 'New vehicle' : vDraft.name}
                        </div>
                        <Held saving={vBusy}><VehicleForm draft={vDraft} techs={techs} techsRead={techsRead} techsError={techsError} busy={vBusy} error={vError}
                            also={alsoHas(heldBy(loaded(vehicles, vDraft)))}
                            set={(k, val) => setVDraft(d => ({ ...d, [k]: val }))}
                            onSave={saveVehicle} onDelete={deleteVehicle}
                            onCancel={() => { if (vBusy) return; setVDraft(null); setVError(''); }}/></Held>
                    </div>
                ) : (
                    <button onClick={() => { openVehicle({ id: 'veh_' + crypto.randomUUID(), _isNew: true, name: '', type: 'van', status: 'available', licensePlate: null, make: null, model: null, assignedTechId: null, odometer: null, notes: null }); }}
                        style={{ ...btnGhost, marginTop: 12, color: T.ink }}>+ Add vehicle</button>
                )}
            </CSectionCard>

            {/* ── Equipment ────────────────────────────────────────────────── */}
            <CSectionCard title="Equipment"
                desc="One row per physical unit. Jobs and job templates require a category; scheduling blocks when every available unit in that category is committed to an overlapping job.">
                {categories.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                        {categories.map(c => {
                            const units = equipment.filter(e => (e.category || '').trim() === c);
                            const free  = units.filter(e => (e.status || 'available') === 'available').length;
                            return (
                                <span key={c} style={{ fontSize: 11, padding: '3px 9px', borderRadius: 8,
                                    background: T.surface2, border: `1px solid ${T.border}`, color: T.inkMid, fontFamily: T.sans }}>
                                    {c}
                                    <span style={{ marginLeft: 6, fontFamily: 'ui-monospace,Menlo,monospace',
                                        color: free === 0 ? T.danger : T.inkMuted }}>{free}/{units.length}</span>
                                </span>
                            );
                        })}
                    </div>
                )}
                <SPTable columns={[
                    { key: 'name',   label: 'Item',        w: '1.4fr' },
                    { key: 'cat',    label: 'Category',    w: '1fr' },
                    { key: 'serial', label: 'Serial',      w: '120px' },
                    { key: 'out',    label: 'Checked out', w: '1fr' },
                    { key: 'status', label: 'Status',      w: '120px' },
                    { key: 'more',   label: '',            w: '28px' },
                ]} rows={equipment.map(e => ({
                    name:   <span style={{ fontWeight: 600, color: T.ink, cursor: 'pointer' }}
                                onClick={() => { if (eBusy) return; openEquipment({ ...e }); }}>{e.name}</span>,
                    cat:    <span style={{ fontSize: 12, color: T.inkMid }}>{e.category || '—'}</span>,
                    serial: <span style={{ fontSize: 12, color: T.inkMuted, fontFamily: 'ui-monospace,Menlo,monospace' }}>{e.serialNumber || '—'}</span>,
                    out:    <span style={{ fontSize: 12, color: T.inkMid }}>{techName(e.checkedOutToId)}</span>,
                    status: <StatusPill status={e.status || 'available'}/>,
                    more:   <RowMenuButton onOpen={() => { if (eBusy) return; openEquipment({ ...e }); }}/>,
                }))}/>
                {equipment.length === 0 && !loading && !loadError && (
                    <div style={{ padding: '14px 2px', fontSize: 12.5, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>
                        No equipment yet.
                    </div>
                )}
                {eSaid && (
                    <div role="status" style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 12, padding: '8px 12px', background: T.surface2,
                        border: `1px solid ${T.border}`, borderRadius: 4, fontSize: 12, fontFamily: T.sans, color: T.ink }}>
                        <span style={{ flex: 1, minWidth: 0 }}>{eSaid}</span>
                        <button onClick={() => setESaid('')}
                            style={{ fontSize: 11, color: T.inkMid, background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, fontFamily: T.sans, padding: 0 }}>
                            Close
                        </button>
                    </div>
                )}
                {eDraft ? (
                    <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${T.border}` }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: T.ink, marginBottom: 12, fontFamily: T.sans }}>
                            {eDraft._isNew ? 'New equipment item' : eDraft.name}
                        </div>
                        <Held saving={eBusy}><EquipmentForm draft={eDraft} categories={categories} techs={techs} techsRead={techsRead} busy={eBusy} error={eError}
                            set={(k, val) => setEDraft(d => ({ ...d, [k]: val }))}
                            onSave={saveEquipment} onDelete={deleteEquipment}
                            onCancel={() => { if (eBusy) return; setEDraft(null); setEError(''); }}/></Held>
                    </div>
                ) : (
                    <button onClick={() => { openEquipment({ id: 'eq_' + crypto.randomUUID(), _isNew: true, name: '', category: '', status: 'available', serialNumber: null, assetTag: null, nextCalibrationDate: null, checkedOutToId: null, notes: null }); }}
                        style={{ ...btnGhost, marginTop: 12, color: T.ink }}>+ Add item</button>
                )}
            </CSectionCard>
        </CategoryDetailChrome>
    );
};

export default DispatchVehiclesDetail;
