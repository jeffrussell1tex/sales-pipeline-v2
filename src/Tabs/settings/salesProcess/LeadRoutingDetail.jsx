// settings/salesProcess/LeadRoutingDetail.jsx
//
// Who a new lead goes to when an Admin or a Manager makes it in the lead window (state §0.388): one choice of three,
// `settings.leadRouting`, read through src/utils/leadRouting.js. A page of its own since §0.411 — Jeff, 22 Dec: "make a
// new section called lead routing and pout it under sales process" — for on Features & AI it stood tenth, among the
// flags that are coming soon. A Sales Rep's own lead, the web form's and an import's are never asked it.
import React, { useState, useEffect } from 'react';
import { useRegisterSave } from '../shared/useRegisterSave.js';
import { putSettings, settingsSaid, keptAfterCancel } from '../shared/saveSettings.js';
import { failureWords } from '../../../utils/refusalWords.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { T } from '../shared/tokens.js';
import { CSectionCard } from '../shared/form.jsx';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';
import { LEAD_ROUTINGS, LEAD_ROUTING_LABELS, leadRoutingMeans, leadRoutingModeOf } from '../../../utils/leadRouting.js';

export const LeadRoutingDetail = ({ settings, setSettings, onBack, setSettingsDirty, settingsSaveRef }) => {
    const [mode, setMode]     = useState(() => leadRoutingModeOf(settings));
    const [dirty, setDirty]   = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    // The tokens as this panel opened (state §0.226): every save names them, a landed save merges what it answered.
    const { opened, landed, reopen, panelStale, once } = usePanelRevs(settings, setSettings);

    // The prop's choice and its tokens together — never over an edit (state §0.411).
    const takeProp = () => { setMode(leadRoutingModeOf(settings)); setDirty(false); reopen(); };
    useEffect(() => { if (dirty) return; takeProp(); /* eslint-disable-next-line */ }, [settings?.leadRouting]);

    const pick = (v) => { if (v !== mode) { setMode(v); setDirty(true); } };
    const handleCancel = () => { takeProp(); setSaveError(keptAfterCancel); };
    // One save at a time: the leave guard's Save while this one is out shares its outcome (state §0.226).
    const handleSave = once(async () => {
        setSaving(true);
        setSaveError('');
        const patch = { leadRouting: mode };
        try {
            const answer = await putSettings(patch, opened);
            setSettings(prev => ({ ...prev, ...patch }));
            landed(answer);
            setDirty(false);
        } catch (e) {
            // Refused because another save landed first: AdminView shows the latest and says so (state §0.226).
            if (e.stale && await panelStale(e)) throw e;
            setSaveError(settingsSaid(e, (x) => `Lead routing not saved — ${failureWords(x)}`));
            setSaving(false);
            // Rethrown: the leave guard's "Save and continue" stays only on a throw.
            throw e;
        }
        setSaving(false);
    });
    React.useEffect(() => { if (setSettingsDirty) setSettingsDirty(dirty); return () => { if (setSettingsDirty) setSettingsDirty(false); }; }, [dirty]);
    useRegisterSave(settingsSaveRef, dirty, handleSave);

    return (
        <CategoryDetailChrome
            error={saveError}
            crumb="Lead routing" category="Sales process" title="Lead routing"
            subtitle="Who a new lead goes to when an Admin or Manager creates it."
            onBack={onBack} dirty={dirty} onCancel={handleCancel}
            primaryAction={handleSave} primaryLabel={saving ? 'Saving…' : 'Save changes'} saving={saving}
        >
            <CSectionCard title="New leads go to" description="Whoever makes the lead can still pick someone else for that one lead.">
                <div role="radiogroup" aria-label="Lead routing" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {LEAD_ROUTINGS.map(v => {
                        const on = v === mode;
                        return (
                            <button key={v} type="button" role="radio" aria-checked={on} onClick={() => pick(v)}
                                style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '12px 14px', textAlign: 'left', borderRadius: T.r, border: `1px solid ${on ? T.ink : T.border}`, background: on ? T.surface2 : T.surface, cursor: 'pointer', fontFamily: T.sans }}>
                                <span aria-hidden="true" style={{ width: 14, height: 14, marginTop: 2, borderRadius: '50%', flexShrink: 0, boxSizing: 'border-box', border: on ? `4px solid ${T.ink}` : `1px solid ${T.borderStrong}`, background: T.surface }}/>
                                <span style={{ minWidth: 0 }}>
                                    <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: T.ink }}>{LEAD_ROUTING_LABELS[v]}</span>
                                    <span style={{ display: 'block', fontSize: 12, color: T.inkMid, marginTop: 2, lineHeight: 1.5 }}>{leadRoutingMeans(v, settings)}</span>
                                </span>
                            </button>
                        );
                    })}
                </div>
            </CSectionCard>
            <div style={{ marginTop: 16, fontSize: 11.5, color: T.inkMuted, lineHeight: 1.6, fontFamily: T.sans }}>
                Not changed by this: a sales rep's own new lead is theirs, a lead from the web form comes in unassigned, and an import is not changed by it. Leads you already have keep their owner.
            </div>
        </CategoryDetailChrome>
    );
};
