// settings/quoting/ProductTypesDetail.jsx
//
// Product & service types (state §0.149 — Jeff: "leave it definable by admin.
// They can create the types of products and services to be associated with
// line items in the price book"). The org's own vocabulary for what a price-book
// item IS, and the job line kind — labor, part, material, fee or discount — each
// becomes when an accepted quote turns into a dispatch job. Stored in
// settings.extra.productTypes; read by the Quotes → Price Book Type select and by
// quote-to-job.mjs. The three built-ins stay (the quote maths and the PDF branch
// on their ids); their kinds are the Admin's to change.
import React, { useState } from 'react';
import { useRegisterSave } from '../shared/useRegisterSave.js';
import { useTyped } from '../shared/useTyped.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { T } from '../shared/tokens.js';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';
import { putSettings, settingsSaid, keptAfterCancel } from '../shared/saveSettings.js';
import { failureWords } from '../../../utils/refusalWords.js';
import { cleanProductTypes, BUILTIN_PRODUCT_TYPES, JOB_LINE_TYPES } from '../../../utils/invoices.js';

const KIND_LABELS = { labor: 'Labor', part: 'Part', material: 'Material', fee: 'Fee', discount: 'Discount' };
const BUILTIN_IDS = BUILTIN_PRODUCT_TYPES.map(t => t.id);

const inp = {
    width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r,
    fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, boxSizing: 'border-box', outline: 'none',
};

const newId = () => 'pt_' + crypto.randomUUID().replace(/-/g, '').slice(0, 10);

export const ProductTypesDetail = ({ settings, setSettings, onBack, setSettingsDirty, settingsSaveRef }) => {
    const [types,   setTypes]   = useState(() => cleanProductTypes(settings?.productTypes));
    const [newName, setNewName] = useState('');
    const [newKind, setNewKind] = useState('part');
    // Text typed and not added: no save sends it, so the leave guards ask about it (state §0.411).
    useTyped(!!newName.trim());
    const [dirty,   setDirty]   = useState(false);
    const [saving,  setSaving]  = useState(false);
    const [error,   setError]   = useState('');
    // The tokens this panel opened with (state §0.226): its save names them, a landed save re-bases them, and a second
    // save while one is out shares the first one's outcome.
    const { opened, landed, reopen, panelStale, once } = usePanelRevs(settings, setSettings);

    const touch = () => { setDirty(true); setSettingsDirty && setSettingsDirty(true); };

    const add = () => {
        const n = newName.trim();
        if (!n) return;
        if (types.some(t => t.name.toLowerCase() === n.toLowerCase())) { setError('That type already exists.'); return; }
        setTypes(p => [...p, { id: newId(), name: n, lineKind: newKind }]);
        setNewName(''); setError(''); touch();
    };
    const setKind = (id, lineKind) => { setTypes(p => p.map(t => t.id === id ? { ...t, lineKind } : t)); touch(); };
    const setName = (id, name)     => { setTypes(p => p.map(t => t.id === id ? { ...t, name } : t)); touch(); };
    const remove  = (id)           => { setTypes(p => p.filter(t => t.id !== id)); touch(); };

    const handleSave = once(async () => {
        setSaving(true); setError('');
        try {
            const payload = { productTypes: cleanProductTypes(types) };
            const answer = await putSettings(payload, opened);
            setSettings(prev => ({ ...prev, ...payload }));
            landed(answer);
            setTypes(payload.productTypes);
            setDirty(false);
            setSettingsDirty && setSettingsDirty(false);
        } catch (e) {
            // Refused because another save landed first: AdminView puts the latest in a fresh panel and says so (state
            // §0.226 — J-B5). When the latest could not be read, the words below say why and the draft stays.
            if (e.stale && await panelStale(e)) throw e;
            // Surfaced, never swallowed — a failed PUT must not look like a save. "Could not save" only for the server's own
            // refusal; an answer that proves nothing says it may have saved (state §0.264, the unknown-save rule, Part 5).
            setError(settingsSaid(e, (e) => 'Could not save: ' + failureWords(e)));
            throw e;
        } finally {
            setSaving(false);
        }
    });

    useRegisterSave(settingsSaveRef, dirty, handleSave);

    return (
        <CategoryDetailChrome
            crumb="Product & service types"
            category="Quoting"
            title="Product & service types"
            subtitle="What a price-book item is, and the kind of line it becomes on a job made from an accepted quote."
            onBack={onBack}
            dirty={dirty}
            onCancel={() => {
                setTypes(cleanProductTypes(settings?.productTypes)); setDirty(false); setError(keptAfterCancel);
                setNewName(''); setNewKind('part'); reopen();   // an empty form, and the saved values' tokens (state §0.411)
                setSettingsDirty && setSettingsDirty(false);   // App's unsaved flag too: touch() set it (state §0.226)
            }}
            primaryAction={handleSave}
            primaryLabel={saving ? 'Saving…' : 'Save changes'} saving={saving}
        >
            {error && (
                <div role="alert" style={{ padding: '8px 12px', marginBottom: 12, borderRadius: T.r,
                    background: `${T.danger}12`, color: T.danger, fontSize: 12.5, fontWeight: 600, fontFamily: T.sans }}>
                    {error}
                </div>
            )}

            <div style={{ maxWidth: 560 }}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 150px 28px', gap: 8, marginBottom: 4, fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.5, fontFamily: T.sans }}>
                    <span>Type</span><span>Job line kind</span><span/>
                </div>
                {types.map(t => {
                    const builtin = BUILTIN_IDS.includes(t.id);
                    return (
                        <div key={t.id} style={{ display: 'grid', gridTemplateColumns: '1fr 150px 28px', gap: 8, alignItems: 'center', padding: '7px 0',
                            borderBottom: `1px solid ${T.border}` }}>
                            {builtin ? (
                                <div style={{ ...inp, padding: '6px 8px', background: T.surface2, color: T.inkMid }} title="A built-in type — the quote maths depend on it">{t.name}</div>
                            ) : (
                                <input value={t.name} onChange={e => setName(t.id, e.target.value)} style={{ ...inp, padding: '6px 8px' }} aria-label={`${t.name || 'Type'} name`}/>
                            )}
                            <select value={t.lineKind} onChange={e => setKind(t.id, e.target.value)} style={{ ...inp, padding: '6px 8px' }} aria-label={`${t.name || 'Type'} line kind`}>
                                {JOB_LINE_TYPES.map(k => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
                            </select>
                            {builtin ? <span/> : (
                                <button onClick={() => remove(t.id)} aria-label={`Remove ${t.name}`}
                                    style={{ background: 'none', border: 'none', color: T.danger, cursor: 'pointer', fontSize: 15, lineHeight: 1, padding: '0 4px' }}>×</button>
                            )}
                        </div>
                    );
                })}

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 150px auto', gap: 8, marginTop: 12 }}>
                    <input value={newName} onChange={e => setNewName(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') add(); }}
                        placeholder="e.g. Equipment, Permit, Consumables" style={{ ...inp, padding: '6px 8px' }} aria-label="New type name"/>
                    <select value={newKind} onChange={e => setNewKind(e.target.value)} style={{ ...inp, padding: '6px 8px' }} aria-label="New type line kind">
                        {JOB_LINE_TYPES.map(k => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
                    </select>
                    <button onClick={add}
                        style={{ padding: '6px 14px', background: T.ink, color: T.surface, border: 'none',
                            borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                        Add
                    </button>
                </div>

                <div style={{ marginTop: 10, fontSize: 11, color: T.inkMuted, fontFamily: T.sans, lineHeight: 1.5 }}>
                    Each product in Quotes → Price Book carries one of these types. When a quote is accepted and becomes a job, every line takes its
                    type's kind. Recurring, One-time and Service are built in — a recurring product's monthly price is annualised on the quote — and
                    stay; their kinds are yours to change. A type can’t be removed while an active product carries it; an inactive one keeps it, and its lines
                    become parts until retyped.
                </div>

                {dirty && (
                    <div style={{ marginTop: 14, fontSize: 11.5, color: T.warn, fontWeight: 600, fontFamily: T.sans }}>
                        Unsaved changes — click Save changes to persist.
                    </div>
                )}
            </div>
        </CategoryDetailChrome>
    );
};

export default ProductTypesDetail;
