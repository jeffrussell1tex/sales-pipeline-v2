// settings/company/CompanyProfileDetail.jsx
import React, { useState, useEffect } from 'react';
import { useRegisterSave } from '../shared/useRegisterSave.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { dbFetch } from '../../../utils/storage';
import { putSettings, settingsSaid, keptAfterCancel } from '../shared/saveSettings.js';
import { T } from '../shared/tokens.js';
import { CField, CInput, CTextarea, CSelect, CSectionCard, DetailPageChrome } from '../shared/form.jsx';
import { useOrganization } from '@clerk/clerk-react';
import { orgIdentityOf, contactLineOf } from '../../../utils/orgIdentity.js';
import { parseLocalDate, todayLocal } from '../../../utils/dateLocal.js';

export const CompanyProfileDetail = ({ settings, setSettings, onBack, setSettingsDirty, settingsSaveRef }) => {
    const saved = {
        displayName:   settings?.companyDisplayName  || settings?.companyName || '',
        legalName:     settings?.companyLegalName    || '',
        brandColor:    settings?.companyBrandColor   || T.goldInk,
        address:       settings?.companyAddress      || '',
        city:          settings?.companyCity         || '',
        state:         settings?.companyState        || '',
        zip:           settings?.companyZip          || '',
        country:       settings?.companyCountry      || '',   // none chosen is none: it opened on, and saved, a country nobody picked (state §0.443)
        phone:         settings?.companyPhone        || '',
        supportEmail:  settings?.companySupportEmail || '',
        quoteHeader:   settings?.quoteHeader         || '',
    };
    const [form, setForm]   = useState({ ...saved });
    const [dirty, setDirty] = useState(false);
    const [saveError, setSaveError] = useState('');
    const [saving, setSaving] = useState(false);
    // The tokens this panel opened with (state §0.226): its save names them, a landed save re-bases them, and a second
    // save while one is out shares the first one's outcome.
    const { opened, landed, reopen, panelStale, once } = usePanelRevs(settings, setSettings);

    const set = (k, v) => { setForm(p => ({ ...p, [k]: v })); setDirty(true); };
    const handleCancel = () => { setForm({ ...saved }); setDirty(false); setSaveError(keptAfterCancel); reopen(); };   // the saved values, and their tokens (state §0.411)
    const handleSave = once(async () => {
        setSaving(true);
        const patch = {
            companyDisplayName:  form.displayName,
            companyLegalName:    form.legalName,
            companyBrandColor:   form.brandColor,
            companyAddress:      form.address,
            companyCity:         form.city,
            companyState:        form.state,
            companyZip:          form.zip,
            companyCountry:      form.country,
            companyPhone:        form.phone,
            companySupportEmail: form.supportEmail,
            quoteHeader:         form.quoteHeader,
        };
        try {
            // Was a bare dbFetch with no res.ok check, then setDirty(false) OUTSIDE
            // the try — a 403 cleared the flag and looked like a successful save.
            const answer = await putSettings(patch, opened);
            // The app's copy follows the save (state §0.170): set before it, a refused save showed anyway.
            setSettings(prev => ({ ...prev, ...patch }));
            landed(answer);
            setSaveError('');
            setDirty(false);
        } catch (e) {
            // Refused because another save landed first: AdminView puts the latest in a fresh panel and says so (state
            // §0.226 — J-B5). When the latest could not be read, the words below say why and the draft stays.
            if (e.stale && await panelStale(e)) throw e;
            setSaveError(settingsSaid(e));
            setSaving(false);
            throw e;
        }
        setSaving(false);
    });
    // Sync dirty state to app-level nav guard
    React.useEffect(() => { if (setSettingsDirty) setSettingsDirty(dirty); return () => { if (setSettingsDirty) setSettingsDirty(false); }; }, [dirty]);
    useRegisterSave(settingsSaveRef, dirty, handleSave);

    // The preview says who the org is as every customer's document does (state §0.442): the one rule, over what is typed — the
    // company_name column, else the name in Clerk, where no display name is.
    const { organization } = useOrganization();
    const org = orgIdentityOf({ ...form, displayName: form.displayName.trim() || settings?.companyName }, organization?.name);
    const contact = contactLineOf(org);

    const COUNTRIES = [{ value:'', label:'— Not set —' }, ...['United States','Canada','United Kingdom','Australia','Germany','France','Other'].map(c => ({ value:c, label:c }))];

    return (
        <DetailPageChrome
            error={saveError}
            crumb="Company profile" title="Company profile"
            subtitle="Your name, address, phone and support email — printed on your quotes and your customers' emails"
            statusDetail="Complete"
            onBack={onBack} dirty={dirty} onCancel={handleCancel}
            primaryAction={handleSave} primaryLabel={saving ? 'Saving…' : 'Save changes'} saving={saving}
        >
            <div style={{ display:'grid', gridTemplateColumns:'1fr 420px', gap:20 }}>
                {/* LEFT */}
                <div>
                    {/* What this page says is what prints (state §0.234): the name, address, phone and support email reach
                        a customer's quote, PDF and emails; the colour and the quote header are saved, not yet printed. */}
                    <CSectionCard title="Brand" description="Your display name prints on every quote, its PDF and the emails your customers receive.">
                        <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                            <CField label="Brand color" hint="Saved for your quote brand — not yet printed on quotes.">
                                <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                                    <input type="color" value={form.brandColor} onChange={e => set('brandColor', e.target.value)}
                                        style={{ width:34, height:34, padding:2, border:`1px solid ${T.border}`, borderRadius:T.r, cursor:'pointer', background:'none' }}/>
                                    <CInput value={form.brandColor} onChange={v => set('brandColor', v)} mono/>
                                </div>
                            </CField>
                            <CField label="Display name" hint="Prints on your quotes and your customers' emails. Left empty, your organization's name is used.">
                                <CInput value={form.displayName} onChange={v => set('displayName', v)} placeholder="Your company name"/>
                            </CField>
                            <CField label="Legal name" hint="Full legal entity name for contracts and invoices.">
                                <CInput value={form.legalName} onChange={v => set('legalName', v)} placeholder="Legal entity name"/>
                            </CField>
                        </div>
                    </CSectionCard>

                    <CSectionCard title="Address & contact" description="Printed under your name on quotes and their PDFs. The phone and support email also close your customers' emails, and a customer's reply to a visit email goes to the support email.">
                        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
                            <div style={{ gridColumn:'1 / 3' }}>
                                <CField label="Street address"><CInput value={form.address} onChange={v => set('address', v)} placeholder="123 Main St, Suite 100"/></CField>
                            </div>
                            <CField label="City"><CInput value={form.city} onChange={v => set('city', v)}/></CField>
                            <CField label="State / Region"><CInput value={form.state} onChange={v => set('state', v)}/></CField>
                            <CField label="ZIP / Postal code"><CInput value={form.zip} onChange={v => set('zip', v)}/></CField>
                            <CField label="Country"><CSelect held="not in the country list" value={form.country} onChange={v => set('country', v)} options={COUNTRIES}/></CField>
                            <CField label="Main phone"><CInput value={form.phone} onChange={v => set('phone', v)} placeholder="+1 (555) 000-0000"/></CField>
                            <CField label="Support email"><CInput value={form.supportEmail} onChange={v => set('supportEmail', v)} placeholder="support@yourcompany.com"/></CField>
                        </div>
                    </CSectionCard>

                    <CSectionCard
                        title="Default quote header"
                        description="Saved for your quote brand — not yet printed on quotes or their PDFs."
                        headAction={<span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>Supports {'{{rep.name}}'}, {'{{account.name}}'}, {'{{quote.number}}'}</span>}
                    >
                        <CTextarea value={form.quoteHeader} onChange={v => set('quoteHeader', v)} rows={5}/>
                    </CSectionCard>
                </div>

                {/* RIGHT — live PDF preview */}
                <div>
                    <div style={{ position:'sticky', top:20, background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, overflow:'hidden' }}>
                        <div style={{ padding:'10px 14px', borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'center', justifyContent:'space-between', background:T.surface2 }}>
                            <span style={{ fontSize:11, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.8, fontFamily:T.sans }}>Live preview · Quote PDF</span>
                            <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>Updates as you type</span>
                        </div>
                        <div style={{ padding:14, background:'#d9d2c1' }}>
                            <div style={{ background:'#fff', boxShadow:'0 2px 10px rgba(0,0,0,0.08)', borderRadius:2, padding:24, fontFamily:T.serif }}>
                                <div style={{ display:'flex', alignItems:'flex-start', gap:14, paddingBottom:14, borderBottom:`1px solid ${T.borderStrong}` }}>
                                    <div style={{ flex:1 }}>
                                        <div style={{ fontSize:15, fontWeight:700, color:T.ink, letterSpacing:-0.2 }}>{org.name}</div>
                                        <div style={{ fontSize:10, color:T.inkMid, lineHeight:1.5, fontFamily:T.sans, marginTop:2 }}>
                                            {[...org.addressLines, contact].filter(Boolean).map((line, i) => <div key={i}>{line}</div>)}
                                        </div>
                                    </div>
                                    <div style={{ textAlign:'right' }}>
                                        <div style={{ fontSize:9, fontFamily:T.sans, color:T.inkMuted, letterSpacing:1, fontWeight:600 }}>QUOTE</div>
                                        <div style={{ fontSize:13, fontWeight:700, color:T.ink, fontFamily:T.serif }}>Q-2026-0001</div>
                                    </div>
                                </div>
                                <div style={{ marginTop:16, display:'flex', flexDirection:'column', gap:4 }}>
                                    {[80,60,75,50,65].map((w,i) => <div key={i} style={{ height:6, width:`${w}%`, background:T.border, borderRadius:1 }}/>)}
                                </div>
                                <div style={{ marginTop:16, paddingTop:10, borderTop:`1px solid ${T.border}`, display:'flex', justifyContent:'space-between', fontSize:10, color:T.inkMuted, fontFamily:T.sans }}>
                                    <span>{[org.name, parseLocalDate(todayLocal()).toLocaleDateString('en-US', { month:'long', day:'numeric', year:'numeric' })].filter(Boolean).join(' · ')}</span>
                                    <span>Q-2026-0001 · v1</span>
                                </div>
                            </div>
                            {/* What the page saves and no quote prints: as typed, apart from the document. */}
                            <div style={{ marginTop:12, padding:12, background:T.surface, borderRadius:2, fontSize:11.5, color:T.inkMid, lineHeight:1.55, fontFamily:T.sans }}>
                                <div style={{ fontWeight:600, color:T.ink, display:'flex', alignItems:'center', gap:6, marginBottom:4 }}>
                                    <span style={{ width:12, height:12, borderRadius:2, background:form.brandColor || T.goldInk, flexShrink:0 }}/>Brand color and quote header: saved, not printed yet
                                </div>
                                {form.quoteHeader ? <div style={{ whiteSpace:'pre-wrap' }}>{form.quoteHeader}</div> : <em style={{ color:T.inkMuted }}>No quote header set.</em>}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </DetailPageChrome>
    );
};
