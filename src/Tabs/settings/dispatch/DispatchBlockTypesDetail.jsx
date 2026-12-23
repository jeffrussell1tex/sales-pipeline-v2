// settings/dispatch/DispatchBlockTypesDetail.jsx
//
// Reasons a technician is unavailable — PTO, sick, training, jury duty. Stored in
// settings.extra.dispatchBlockTypes and referenced by dispatch_schedule_blocks.
// Admin-managed like job categories, skills and licence levels, so an org can use
// its own vocabulary rather than a hardcoded list.
import React, { useState } from 'react';
import { useRegisterSave } from '../shared/useRegisterSave.js';
import { useTyped } from '../shared/useTyped.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { T } from '../shared/tokens.js';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';
import { putSettings, settingsSaid, keptAfterCancel } from '../shared/saveSettings.js';
import { failureWords } from '../../../utils/refusalWords.js';
import { newBlockTypeId, blockTypeLabel } from '../../../utils/blockTypes.js';

const SWATCHES = ['#4d6b3d', '#9c3a2e', '#3a5a7a', '#b87333', '#7a6a48', '#5a544c', '#8a8378'];

const inp = {
    width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r,
    fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, boxSizing: 'border-box', outline: 'none',
};

export const DispatchBlockTypesDetail = ({ settings, setSettings, onBack, setSettingsDirty, settingsSaveRef }) => {
    const [types,  setTypes]  = useState(() => JSON.parse(JSON.stringify(settings?.dispatchBlockTypes || [])));
    const [newName, setNewName] = useState('');
    // Text typed and not added: no save sends it, so the leave guards ask about it (state §0.411).
    useTyped(!!newName.trim());
    const [dirty,  setDirty]  = useState(false);
    const [saving, setSaving] = useState(false);
    const [error,  setError]  = useState('');
    // The tokens this panel opened with (state §0.226): its save names them, a landed save re-bases them, and a second
    // save while one is out shares the first one's outcome.
    const { opened, landed, reopen, panelStale, once } = usePanelRevs(settings, setSettings);

    const touch = () => { setDirty(true); setSettingsDirty && setSettingsDirty(true); };

    const add = () => {
        const n = newName.trim();
        if (!n) return;
        if (types.some(t => t.name.toLowerCase() === n.toLowerCase())) { setError('That type already exists.'); return; }
        // A short id (state §0.322): 'bt_' and a whole UUID was 39 characters, and a block's type column holds 30 — time off
        // on such a type was refused by the database.
        setTypes(p => [...p, { id: newBlockTypeId(p), name: n, color: SWATCHES[p.length % SWATCHES.length] }]);
        setNewName(''); setError(''); touch();
    };

    const handleSave = once(async () => {
        setSaving(true); setError('');
        try {
            const payload = { dispatchBlockTypes: types };
            // Through the shared sender (state §0.226): it names the tokens this panel opened with, throws a refusal (a
            // stale one carrying .stale), and after an org switch never answers (state §0.175).
            const answer = await putSettings(payload, opened);
            setSettings(prev => ({ ...prev, ...payload }));
            landed(answer);
            setDirty(false);
            setSettingsDirty && setSettingsDirty(false);
        } catch (e) {
            // Refused because another save landed first: AdminView puts the latest in a fresh panel and says so (state
            // §0.226 — J-B5). When the latest could not be read, the words below say why and the draft stays.
            if (e.stale && await panelStale(e)) throw e;
            // Surfaced, never swallowed — a failed PUT must not look like a save. "Could not save" only for the server's own
            // refusal; an answer that proves nothing says it may have saved (state §0.264, the unknown-save rule, Part 5).
            setError(settingsSaid(e, (e) => 'Could not save: ' + failureWords(e)));
            // Rethrow for the navigation guard. `finally` still clears the
            // spinner, so no extra cleanup is needed here.
            throw e;
        } finally {
            setSaving(false);
        }
    });

    useRegisterSave(settingsSaveRef, dirty, handleSave);

    return (
        <CategoryDetailChrome
            crumb="Time off & availability"
            category="Dispatch"
            title="Time off & availability types"
            subtitle="Reasons a technician is unavailable. These appear when marking someone out on the Schedule tab."
            onBack={onBack}
            dirty={dirty}
            onCancel={() => {
                setTypes(JSON.parse(JSON.stringify(settings?.dispatchBlockTypes || [])));
                setDirty(false); setError(keptAfterCancel);
                setNewName(''); reopen();   // an empty form, and the saved values' tokens (state §0.411)
                setSettingsDirty && setSettingsDirty(false);   // App's unsaved flag too: touch() set it (state §0.226)
            }}
            primaryAction={handleSave}
            primaryLabel={saving ? 'Saving…' : 'Save changes'} saving={saving}
        >
            {error && (
                <div style={{ padding: '8px 12px', marginBottom: 12, borderRadius: T.r,
                    background: `${T.danger}12`, color: T.danger, fontSize: 12.5, fontWeight: 600, fontFamily: T.sans }}>
                    {error}
                </div>
            )}

            <div style={{ maxWidth: 520 }}>
                {types.length === 0 && (
                    <div style={{ fontSize: 12.5, color: T.inkMuted, fontFamily: T.sans, padding: '8px 0' }}>
                        No types defined — technicians cannot be marked unavailable until you add at least one.
                    </div>
                )}

                {types.map(t => (
                    <div key={t.id} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '7px 0',
                        borderBottom: `1px solid ${T.border}` }}>
                        <input value={t.name}
                            onChange={e => { setTypes(p => p.map(x => x.id === t.id ? { ...x, name: e.target.value } : x)); touch(); }}
                            style={{ ...inp, padding: '6px 8px' }}/>
                        <div style={{ display: 'flex', gap: 3 }}>
                            {SWATCHES.map(c => (
                                <span key={c}
                                    onClick={() => { setTypes(p => p.map(x => x.id === t.id ? { ...x, color: c } : x)); touch(); }}
                                    title={c}
                                    style={{ width: 16, height: 16, borderRadius: 3, background: c, cursor: 'pointer',
                                        border: t.color === c ? `2px solid ${T.ink}` : `1px solid ${T.border}`,
                                        boxSizing: 'border-box' }}/>
                            ))}
                        </div>
                        <button onClick={() => { setTypes(p => p.filter(x => x.id !== t.id)); touch(); }}
                            style={{ background: 'none', border: 'none', color: T.danger, cursor: 'pointer',
                                fontSize: 15, lineHeight: 1, padding: '0 4px' }}>×</button>
                    </div>
                ))}

                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                    <input value={newName} onChange={e => setNewName(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') add(); }}
                        placeholder="e.g. Parental leave" style={{ ...inp, padding: '6px 8px' }}/>
                    <button onClick={add}
                        style={{ padding: '6px 14px', background: T.ink, color: T.surface, border: 'none',
                            borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                        Add
                    </button>
                </div>

                <div style={{ marginTop: 10, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                    A type can’t be removed while time off that isn’t over yet uses it. Past entries stay, shown as “{blockTypeLabel([], 'gone')}” in Work Schedules.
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

export default DispatchBlockTypesDetail;
