// settings/dispatch/DispatchPropertyTypesDetail.jsx
//
// The premises segment for a service customer — Commercial, Residential and so
// on. Previously a hardcoded four-value array in DispatchTab.
//
// NOT the same thing as Settings → Sales process → Customer types, which is the
// CRM account-tier vocabulary (SMB / Mid-Market / Enterprise / Partner). A job
// template ties to that one; a dispatch customer carries this one. They answer
// different questions and are deliberately separate lists.
//
// Ids are load-bearing: `dispatch_customers.customer_type` stores the id, so the
// four seeded ids MUST stay 'commercial' | 'residential' | 'industrial' |
// 'government' or every existing row stops resolving. Labels are free to change.
import React, { useState, useEffect } from 'react';
import { useRegisterSave } from '../shared/useRegisterSave.js';
import { useTyped } from '../shared/useTyped.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { dbFetch } from '../../../utils/storage';
import { readRefusal, failureWords } from '../../../utils/refusalWords.js';
import { putSettings, settingsSaid, keptAfterCancel } from '../shared/saveSettings.js';
import { propertyTypesOf } from '../../../utils/propertyTypes.js';
import { T } from '../shared/tokens.js';
import { CSectionCard } from '../shared/form.jsx';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';
import HeldSelect from '../../../components/ui/HeldSelect.jsx';

// The glyph set DispatchTab can actually draw. A type with no icon is a building; one off
// this list draws nothing there, so nothing here, and is kept until another is picked (state §0.443).
export const PROPERTY_ICONS = ['building', 'home', 'factory', 'gov'];

const ICON_LABEL = { building: 'Building', home: 'House', factory: 'Factory', gov: 'Civic' };

const slugify = (s) => String(s || '').trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);

const PIcon = ({ name, size = 14, color = 'currentColor' }) => {
    const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color,
        strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' };
    switch (name) {
        case 'home':    return <svg {...p}><path d="M4 11l8-7 8 7v9a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1z"/></svg>;
        case 'factory': return <svg {...p}><path d="M3 21V10l5 3V10l5 3V8l6 3v10z"/><path d="M7 17h1M12 17h1M17 17h1"/></svg>;
        case 'gov':     return <svg {...p}><path d="M3 21h18M4 21V10M20 21V10M12 3l9 5H3z"/><path d="M8 21v-7M12 21v-7M16 21v-7"/></svg>;
        case 'building': return <svg {...p}><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/></svg>;
        default:        return <span style={{ width: size, height: size }}/>;
    }
};

const inputSt = {
    width: '100%', padding: '7px 10px', border: `1px solid ${T.borderStrong}`,
    borderRadius: T.r, fontSize: 13, fontFamily: T.sans, outline: 'none',
    boxSizing: 'border-box', background: T.surface,
};

const btnGhost = {
    padding: '7px 14px', background: T.surface, border: `1px solid ${T.borderStrong}`,
    borderRadius: T.r, fontSize: 12.5, fontWeight: 600, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans,
};

// Usage that could not be read (state §0.247, docs/design/refusal-sweep Part 9): every count read 0 and every Remove
// was offered — a type still on customer records could be removed. Now no count is claimed and no Remove is offered.
const usageUnreadWords = (why) => `Usage couldn't be read (${String(why).replace(/[.\s]+$/, '')}) — reload before removing a type.`;
// A type's Remove (§0.247 review fix): one only in this draft — not among the stored types the settings prop seeded — is
// off the list as stored, so it stays removable whatever the usage read did, the customers that use it keeping it; a stored
// type needs usage read and none in use. The last type is never removable.
const typeRemovable = (id, storedIds, customersRead, countOf, total) =>
    total > 1 && (!storedIds.has(id) || (customersRead && countOf(id) === 0));
// Why a Remove is not offered: the last type, usage still loading, usage that could not be read (the reload words, only once the
// read failed), or the type in use. `unread` is null for a draft row, which never shows the usage words. `inUse`: a type only in
// this draft that customers use — off the list as stored, so it may be taken off again, and its Remove says so (state §0.446).
const removeTitleOf = (canRemove, unread, last, inUse) => (last ? 'Keep at least one property type'
    : inUse ? 'Take it off the list again — the customers that use it keep it'
    : canRemove ? 'Remove'
    : unread === 'failed' ? 'Usage not read — reload before removing a type'
    : unread === 'loading' ? 'Usage is still loading'
    : 'In use by customers — reassign them first');

// Module scope: a row component declared inside the panel would remount on every
// keystroke and lose focus. `count` is null while usage is unread: "— in use", never 0.
const TypeRow = ({ type, count, onChange, onRemove, canRemove, unread, last, inUse }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 11px',
        border: `1px solid ${T.border}`, borderRadius: T.r, marginBottom: 6, background: T.surface }}>
        <PIcon name={type.icon || 'building'} size={16} color={T.inkMid}/>
        <input value={type.label} onChange={e => onChange({ ...type, label: e.target.value })}
            style={{ ...inputSt, flex: 1, padding: '5px 8px' }}/>
        <HeldSelect value={type.icon || 'building'} held="not an icon Dispatch draws" onChange={e => onChange({ ...type, icon: e.target.value })}
            style={{ ...inputSt, width: 110, padding: '5px 8px', fontSize: 12 }}>
            {PROPERTY_ICONS.map(i => <option key={i} value={i}>{ICON_LABEL[i]}</option>)}
        </HeldSelect>
        <span style={{ fontSize: 11, color: T.inkMuted, fontFamily: 'ui-monospace,Menlo,monospace',
            minWidth: 70, textAlign: 'right' }}>
            {count == null ? '—' : count} in use
        </span>
        <span style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: 'ui-monospace,Menlo,monospace',
            minWidth: 90, textAlign: 'right' }} title="Stored on the customer record — cannot change">
            {type.id}
        </span>
        <button onClick={onRemove} disabled={!canRemove}
            title={removeTitleOf(canRemove, unread, last, inUse)}
            style={{ background: 'none', border: 'none', cursor: canRemove ? 'pointer' : 'default',
                color: canRemove ? T.danger : T.borderStrong, fontSize: 15, fontWeight: 700, padding: '0 2px' }}>×</button>
    </div>
);

export const DispatchPropertyTypesDetail = ({ settings, setSettings, onBack, setSettingsDirty, settingsSaveRef }) => {
    const seeded = propertyTypesOf(settings?.dispatchPropertyTypes);

    const [types,  setTypes]  = useState(() => JSON.parse(JSON.stringify(seeded)));
    const [dirty,  setDirty]  = useState(false);
    const [saving, setSaving] = useState(false);
    const [error,  setError]  = useState('');
    const [newLabel, setNewLabel] = useState('');
    // Text typed and not added: no save sends it, so the leave guards ask about it (state §0.411).
    useTyped(!!newLabel.trim());
    const [customers, setCustomers] = useState([]);
    // The tokens this panel opened with (state §0.226): its save names them, a landed save re-bases them, and a second
    // save while one is out shares the first one's outcome.
    const { opened, landed, reopen, panelStale, once } = usePanelRevs(settings, setSettings);

    // Usage counts come from the customer records, so a type cannot be removed
    // out from under rows that still reference it. Until they are read no Remove is offered; a read that failed says
    // so (state §0.247) — it left every count at 0 and every Remove offered.
    const [customersRead, setCustomersRead] = useState(false);
    const [usageError, setUsageError] = useState('');
    useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await dbFetch('/.netlify/functions/dispatch-customers');
                if (!res.ok) throw new Error(await readRefusal(res));
                const data = await res.json();
                if (cancelled) return;
                setCustomers(data.customers || []);
                setCustomersRead(true);
            } catch (e) {
                if (!cancelled) setUsageError(usageUnreadWords(failureWords(e)));
            }
        })();
        return () => { cancelled = true; };
    }, []);

    useEffect(() => { if (setSettingsDirty) setSettingsDirty(dirty); return () => { if (setSettingsDirty) setSettingsDirty(false); }; }, [dirty, setSettingsDirty]);

    const countOf = (id) => customers.filter(c => (c.customerType || 'commercial') === id).length;
    // The stored types (§0.247 review fix): a type not among them is this draft's alone.
    const storedIds = new Set(seeded.map(t => t.id));

    // Types written to customer records but missing from the list — a row that
    // would otherwise render as an unresolvable value in Dispatch.
    const orphans = [...new Set(customers.map(c => c.customerType || 'commercial'))]
        .filter(id => !types.some(t => t.id === id));

    const update = (i, next) => { setTypes(p => p.map((t, j) => j === i ? next : t)); setDirty(true); };
    const remove = (i) => { setTypes(p => p.filter((_, j) => j !== i)); setDirty(true); };

    const add = (label, id) => {
        const text = (label || '').trim();
        if (!text) return;
        const newId = id || slugify(text);
        if (!newId) { setError('That name has no letters or numbers to build an id from.'); return; }
        if (types.some(t => t.id === newId)) { setError(`"${text}" already exists.`); return; }
        setTypes(p => [...p, { id: newId, label: text, icon: 'building' }]);
        setNewLabel('');
        setError('');
        setDirty(true);
    };

    const handleSave = once(async () => {
        const clean = types
            .map(t => ({ id: t.id, label: (t.label || '').trim() || t.id, icon: t.icon || 'building' }))
            .filter(t => t.id);
        // Thrown, not returned (§0.164): the leave guard's "Save changes and
        // continue" runs this too, and only a throw keeps it from moving on as
        // though a refused or failed save had saved (guide §18a10).
        if (!clean.length) { const e = new Error('Keep at least one property type.'); setError(e.message); throw e; }
        setSaving(true); setError('');
        setTypes(clean);
        try {
            const answer = await putSettings({ dispatchPropertyTypes: clean }, opened);
            // The app's copy follows the save (state §0.170): set before it, a refused save showed anyway.
            if (setSettings) setSettings(s => ({ ...s, dispatchPropertyTypes: clean }));
            landed(answer);
            setDirty(false);
        } catch (err) {
            // Refused because another save landed first: AdminView puts the latest in a fresh panel and says so (state
            // §0.226 — J-B5). When the latest could not be read, the words below say why and the draft stays.
            if (err.stale && await panelStale(err)) throw err;
            setError(settingsSaid(err));   // putSettings' words pass through; never a raw e.message (§0.247)
            throw err;
        } finally {
            setSaving(false);
        }
    });
    useRegisterSave(settingsSaveRef, dirty, handleSave);

    return (
        <CategoryDetailChrome error={error} crumb="Property types" category="Dispatch" title="Property types"
            subtitle="What kind of premises a service customer is — used to filter the Dispatch customer list and shown on the customer record."
            onBack={onBack} dirty={dirty}
            primaryAction={handleSave} primaryLabel={saving ? 'Saving…' : 'Save changes'} saving={saving} disablePrimary={saving}
            onCancel={() => { setTypes(JSON.parse(JSON.stringify(seeded))); setDirty(false); setError(keptAfterCancel); setNewLabel(''); reopen(); }}>

            <CSectionCard title="Property types"
                desc="Rename freely. The id is stored on every customer record, so it is fixed once created.">
                {usageError && (
                    <div role="alert" style={{ padding: '8px 11px', marginBottom: 8, borderRadius: T.r, background: 'rgba(156,58,46,0.08)',
                        border: `1px solid ${T.danger}`, color: T.danger, fontSize: 12.5, fontFamily: T.sans }}>{usageError}</div>
                )}
                {types.map((t, i) => (
                    <TypeRow key={t.id} type={t} count={customersRead ? countOf(t.id) : null}
                        unread={storedIds.has(t.id) && !customersRead ? (usageError ? 'failed' : 'loading') : null}
                        onChange={next => update(i, next)}
                        onRemove={() => remove(i)} last={types.length === 1}
                        inUse={!storedIds.has(t.id) && customersRead && countOf(t.id) > 0}
                        canRemove={typeRemovable(t.id, storedIds, customersRead, countOf, types.length)}/>
                ))}

                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                    <input value={newLabel} onChange={e => setNewLabel(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') add(newLabel); }}
                        placeholder="e.g. Retail" style={{ ...inputSt, flex: 1 }}/>
                    <button onClick={() => add(newLabel)} style={{ ...btnGhost, color: T.ink }}>+ Add type</button>
                </div>
                {newLabel.trim() && (
                    <div style={{ marginTop: 5, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                        Will be stored as <strong style={{ color: T.inkMid, fontFamily: 'ui-monospace,Menlo,monospace' }}>{slugify(newLabel) || '—'}</strong>
                    </div>
                )}
            </CSectionCard>

            {orphans.length > 0 && (
                <CSectionCard title="Types in use but not listed"
                    desc="These values exist on customer records but are missing from the list above, so those customers show an unresolved type in Dispatch.">
                    {orphans.map(id => (
                        <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 11px',
                            border: `1px solid ${T.warn}`, borderLeft: `3px solid ${T.warn}`, borderRadius: T.r,
                            marginBottom: 6, background: `${T.warn}0f`, fontSize: 12.5, fontFamily: T.sans, color: T.ink }}>
                            <span style={{ fontFamily: 'ui-monospace,Menlo,monospace' }}>{id}</span>
                            <span style={{ color: T.inkMuted }}>· {countOf(id)} customer{countOf(id) === 1 ? '' : 's'}</span>
                            <div style={{ flex: 1 }}/>
                            <button onClick={() => add(id.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()), id)}
                                style={{ ...btnGhost, padding: '5px 10px', fontSize: 12 }}>Add it back</button>
                        </div>
                    ))}
                </CSectionCard>
            )}
        </CategoryDetailChrome>
    );
};

export default DispatchPropertyTypesDetail;
