// settings/data/FeaturesDetail.jsx
import React, { useState, useEffect } from 'react';
import { useRegisterSave } from '../shared/useRegisterSave.js';
// The save names the tokens this panel opened with; a stale refusal remounts it on the latest (state §0.226).
import { putSettings, settingsSaid, takeLatestSettings } from '../shared/saveSettings.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { PANEL_CHANGED, PANEL_CHANGED_KEY } from '../../../utils/settingsRevs.js';
import { T } from '../shared/tokens.js';
// The AI models an Admin may choose and who may ask Claude (state §0.238); the panel asks which the key can call.
import { AI_MODELS, AI_ACCESS, modelOf, fallbackOf, aiAccessOf, modelLabel, aiSettingsToSave, aiKeyState, aiKeyLine, aiKeyCheckWords, aiPromptsWords, aiScoringWords } from '../../../utils/aiModels.js';
import { dbFetch, requestOrg, stillOrg } from '../../../utils/storage';
import { DataCard, DataCrumb, DataTitle, DataBtn, DataModal, DataModalHead, DataModalFoot } from './shared.jsx';
// Who a new lead goes to from the lead window (state §0.388): a choice of three, not an on/off switch.
import { LEAD_ROUTINGS, LEAD_ROUTING_LABELS, DEFAULT_LEAD_ROUTING, leadRoutingModeOf } from '../../../utils/leadRouting.js';

const FLAG_DEFS = [
    { id:'deal-scoring',      name:'Deal scoring',           desc:'Each open deal\'s chance of winning (Win %) — its stage, its health, and what this workspace has won and lost. Settings → Deal scoring.',   beta:false, new:false, live:true  },
    { id:'account-health-scores', name:'Account health scores', desc:'Aggregate health score per account rolled up from open opportunities.',                  beta:false, new:false, live:true  },
    { id:'territory-rules',   name:'Territory rules engine', desc:'Auto-assign accounts and opportunities to territories on create/update.',                    beta:false, new:false, live:true  },
    { id:'commit-categories', name:'Commit categories',      desc:'Pipeline / Best Case / Commit / Omit forecast buckets on every opportunity.',               beta:false, new:false, live:true  },
    { id:'writing-assist',    name:'Writing assist',         desc:'AI-assisted text drafting in notes, emails, and descriptions.',                             beta:true,  new:false, live:false },
    { id:'duplicate-merge',   name:'Smart duplicate merge',  desc:'Fuzzy match on account/contact create with merge UI to resolve conflicts.',                 beta:true,  new:false, live:false },
    { id:'meeting-summaries', name:'Meeting summaries',      desc:'Auto-summarize Zoom/Teams calls and post to the related record.',                           beta:true,  new:false, live:false },
    { id:'sentiment',         name:'Email sentiment',        desc:'Score reply sentiment on incoming email threads.',                                           beta:true,  new:true,  live:false },
    { id:'forecast-roll',     name:'Forecast rollup',        desc:'Hierarchical forecast with manager overrides and commit/best-case roll-up.',                beta:false, new:false, live:false },
    // Live since §0.388 (Jeff, 21 Dec: "Features → Lead routing"): a choice of three, `settings.leadRouting`, not a flag.
    { id:'lead-routing',      name:'Lead routing',           desc:'Who a new lead goes to when an Admin or Manager makes it in the lead window. Each lead can still be reassigned there; web-form leads land unassigned, and the lead import is not changed by it.', beta:false, new:false, live:true, choice:true },
    { id:'mobile-offline',    name:'Mobile offline mode',    desc:'Cache and sync recent records on iOS/Android when offline.',                                beta:false, new:false, live:false },
    { id:'mobile-voice',      name:'Mobile voice notes',     desc:'Dictate notes on the go with auto-transcription.',                                          beta:false, new:true,  live:false },
    { id:'quote-redlines',    name:'Quote redlines',         desc:'Track legal redline rounds on quote PDFs.',                                                  beta:false, new:false, live:false },
    { id:'esign-bulk',        name:'Bulk e-sign',            desc:'Send the same agreement to many counterparties at once.',                                   beta:false, new:false, live:false },
    { id:'public-api-v2',     name:'Public API v2',          desc:'New REST + webhooks; v1 deprecation in 90 days.',                                           beta:true,  new:false, live:false },
    { id:'graphql',           name:'GraphQL endpoint',       desc:'Read-only GraphQL on top of the v2 API.',                                                   beta:true,  new:false, live:false },
    { id:'audit-streaming',   name:'Audit log streaming',    desc:'Push audit events to Splunk / Datadog / S3.',                                               beta:false, new:false, live:false },
    { id:'workflows-loops',   name:'Workflow loops',         desc:'For-each automation steps over record collections.',                                         beta:true,  new:false, live:false },
];
// The on/off flags: Lead routing is a choice of its own, counted with none of them (state §0.388).
const TOGGLE_DEFS = FLAG_DEFS.filter(f => !f.choice);

// The "Reset AI training data?" dialog came out (state §0.238 — Jeff, 9 Nov, Q4): its facts were invented ("Claude
// Sonnet 4.5", "~84,200 prompts") and "Request reset" only closed it (guide §18b64.1).

// Lead routing's row (state §0.388): the flag's name and words, and its three choices — the one stored marked. Module scope,
// data as props.
const LeadRoutingRow = ({ flag, last, value, onPick, disabled }) => (
    <div style={{ display:'flex', alignItems:'center', gap:14, padding:'12px 0', borderBottom: last ? 'none' : `1px solid ${T.border}`, flexWrap:'wrap' }}>
        <div style={{ width:30, flexShrink:0 }}/>
        <div style={{ flex:1, minWidth:220 }}>
            <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans, display:'flex', alignItems:'center', gap:6 }}>
                {flag.name}
                <span style={{ padding:'1px 6px', borderRadius:10, background:'rgba(77,107,61,0.12)', color:T.ok, fontSize:10.5, fontWeight:700 }}>Live</span>
            </div>
            <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:2, fontFamily:T.sans }}>{flag.desc}</div>
        </div>
        <div role="radiogroup" aria-label="Lead routing" style={{ display:'flex', gap:4, flexWrap:'wrap' }}>
            {LEAD_ROUTINGS.map(v => (
                <button key={v} type="button" role="radio" aria-checked={value === v} disabled={disabled} onClick={() => onPick(v)}
                    style={{ padding:'5px 10px', borderRadius:3, border:`1px solid ${value === v ? T.ink : T.border}`, background: value === v ? T.ink : T.surface, color: value === v ? '#fbf8f3' : T.inkMid, fontSize:11.5, fontWeight:600, cursor: disabled ? 'default' : 'pointer', fontFamily:T.sans }}>
                    {LEAD_ROUTING_LABELS[v]}
                </button>
            ))}
        </div>
    </div>
);

const FL = ({ label, children }) => (<div><label style={{ display:'block', fontSize:11.5, fontWeight:600, color:T.inkMid, marginBottom:5, fontFamily:T.sans }}>{label}</label>{children}</div>);

export const FeaturesDetail = ({ settings, setSettings, onBack, setSettingsDirty, settingsSaveRef }) => {
    const [flags,      setFlags]      = React.useState({});      // { [flagId]: boolean }
    const [tabViz,     setTabViz]     = React.useState({ leadsEnabled: true, quotesEnabled: true, dispatchEnabled: false, repsCanUseDispatch: false });
    const [aiSettings, setAiSettings] = React.useState({});
    const [loading,    setLoading]    = React.useState(true);
    const [saving,     setSaving]     = React.useState(false);
    const [dirty,      setDirty]      = React.useState(false);
    const [error,      setError]      = React.useState(null);
    const [filterCat,  setFilterCat]  = React.useState('All');
    // BYOK key input. This is WRITE-ONLY: the server never returns the plaintext
    // key, so this box is always empty on load and only carries a value the
    // admin just typed. `keyAction` tracks intent so an untouched box does not
    // clear a key that is already stored.
    const [apiKeyInput, setApiKeyInput] = React.useState('');
    const [keyAction,   setKeyAction]   = React.useState(null); // null | 'set' | 'clear'
    // Saves that changed the key, so the key check is asked again after each — the same key typed again changes nothing
    // else the check could see (state §0.293).
    const [keySaves,    setKeySaves]    = React.useState(0);
    // §0.141 — Claude reads the report builder's prompts (settings.aiReportPromptsEnabled).
    // Off, the builder's own reader runs and says AI assistance is available here.
    const [aiPrompts, setAiPrompts] = React.useState(false);
    // §0.188 — settings.aiScoringEnabled: since §0.257 Claude explains a deal's win chance (the deal window's
    // "Explain this deal"). Before §0.188 settings.mjs read and saved the switch, and no screen showed it — so it was
    // off in every workspace, for good.
    const [aiScoring, setAiScoring] = React.useState(false);
    // settings.leadRouting (state §0.388): Round-robin, Whoever creates it or Unassigned.
    const [leadRouting, setLeadRouting] = React.useState(DEFAULT_LEAD_ROUTING);
    // The tokens as this panel opened (state §0.226): every save names them, a landed save merges what it answered,
    // and the effect below re-takes them whenever it re-seeds the draft from the settings prop.
    const { opened, landed, reopen, panelStale, once } = usePanelRevs(settings, setSettings);


    // ── Initialise from settings prop (same pattern as all other panels) ───────
    // A workspace that never saved its AI settings (state §0.238): the list's defaults, all roles.
    const AI_DEFAULTS = {
        model: modelOf(null),
        fallback: fallbackOf(null),
        byokProvider: 'Anthropic',   // provider LABEL — never the key itself
        availableTo: aiAccessOf(null).value,
    };
    React.useEffect(() => {
        if (!settings) return;
        // Don't overwrite local state while user has unsaved changes
        if (!dirty) {
            setFlags(settings.featureFlags || {});
            setTabViz({
                leadsEnabled:   settings.leadsEnabled  !== false,
                quotesEnabled:  settings.quotesEnabled !== false,
                dispatchEnabled: settings.dispatchEnabled === true,
                repsCanUseDispatch: settings.repsCanUseDispatch === true,
            });
            setAiSettings(settings.aiSettings || AI_DEFAULTS);
            setAiPrompts(settings.aiReportPromptsEnabled === true);
            setAiScoring(settings.aiScoringEnabled === true);
            setLeadRouting(leadRoutingModeOf(settings));
            // The draft is the prop's again, so its tokens are too (state §0.226).
            reopen();
        }
        setLoading(false);
    }, [settings]);

    // ── Toggle a flag — marks dirty, saved via Save changes button ──────────────
    const handleToggle = (flagId, isLive) => {
        if (!isLive) return; // coming-soon flags are not togglable
        setFlags(prev => ({ ...prev, [flagId]: !(prev[flagId] !== false) }));
        setDirty(true);
    };

    // ── Toggle tab visibility — marks dirty, saved via Save changes button ──────
    const handleTabVizToggle = (key) => {
        setTabViz(prev => ({ ...prev, [key]: !prev[key] }));
        setDirty(true);
    };

    // ── Save all — AI settings + feature flags + tab visibility ─────────────────
    // One save at a time: a second press, or the leave guard's Save while this one is out, shares its outcome
    // (state §0.226 — JB3-10).
    const handleSaveAi = once(async () => {
        setSaving(true);
        setError(null);
        // Declared out here so the catch knows whether a typed key went with the save (J-B12).
        let payload;
        // The model, fallback and "Available to" as they run; the budget and the mock controls' fields left out (state §0.238).
        const aiSent = aiSettingsToSave(aiSettings);
        try {
            // Only include anthropicApiKey when the admin set or cleared it.
            // Omitting the field entirely tells the server to preserve the
            // stored key; sending null clears it.
            payload = {
                aiSettings: aiSent,
                featureFlags: flags,
                leadsEnabled:   tabViz.leadsEnabled,
                quotesEnabled:  tabViz.quotesEnabled,
                dispatchEnabled: tabViz.dispatchEnabled,
                repsCanUseDispatch: tabViz.repsCanUseDispatch,
                aiScoringEnabled: aiScoring,
                aiReportPromptsEnabled: aiPrompts,
                leadRouting,
            };
            if (keyAction === 'set' && apiKeyInput.trim()) payload.anthropicApiKey = apiKeyInput.trim();
            if (keyAction === 'clear')                     payload.anthropicApiKey = null;

            // Through the sender, with the tokens this panel opened with (state §0.226): after an org switch it never
            // answers (state §0.175), its network failure included, and a save another landed first is refused,
            // nothing written.
            const result = await putSettings(payload, opened);

            setSettings(prev => ({
                ...prev,
                aiSettings: aiSent,
                featureFlags: flags,
                leadsEnabled:   tabViz.leadsEnabled,
                quotesEnabled:  tabViz.quotesEnabled,
                dispatchEnabled: tabViz.dispatchEnabled,
                repsCanUseDispatch: tabViz.repsCanUseDispatch,
                aiScoringEnabled: aiScoring,
                aiReportPromptsEnabled: aiPrompts,
                leadRouting,
                // Reflect the new key state locally, as the save answered it — a save that names no key can store one too (the
                // server moves a key an older panel left in the settings blob; state §0.293). The plaintext is never held
                // in app state: a key just typed leaves its last four, a removed one none.
                anthropicApiKeySet: result.anthropicApiKeySet ?? (keyAction ? keyAction === 'set' : prev.anthropicApiKeySet),
                ...(keyAction ? { anthropicApiKeyLast4: keyAction === 'set' ? apiKeyInput.trim().slice(-4) : null } : {}),
            }));
            landed(result);
            // Drop the plaintext from component state the moment it is persisted.
            setApiKeyInput('');
            setKeyAction(null);
            if (keyAction) setKeySaves(n => n + 1);
            setDirty(false);
            // A key this panel did not show, moved by another panel's save since it opened: the answer names no token for it, so
            // the latest is read — else the next Remove or Replace would be refused as changed since (state §0.409).
            if (result.anthropicApiKeySet && !settings?.anthropicApiKeySet && !result.revs?.anthropicApiKey) await takeLatestSettings(setSettings);
        } catch (e) {
            // Refused because another save landed first (J-B5): AdminView reads the latest and remounts this panel on
            // it — the typed key gone with the old mount — and says so, asking for the key again when one was sent
            // (state §0.226 — J-B12; by the payload: 'set' with an empty box sends none).
            if (e.stale && await panelStale(e, 'anthropicApiKey' in payload ? PANEL_CHANGED_KEY : PANEL_CHANGED)) throw e;
            // The latest could not be read: the draft stays with the server's words — but never the typed key.
            if (e.stale && 'anthropicApiKey' in payload) { setApiKeyInput(''); setKeyAction(null); setError('Failed to save: ' + e.message + ' Enter the API key again.'); throw e; }
            // A save whose answer proved nothing says putSettings' may-have sentence as it is, the draft kept (state §0.264,
            // the unknown-save rule, Part 5).
            setError(settingsSaid(e, (e) => 'Failed to save: ' + e.message));
            // Rethrow for the navigation guard. `finally` still clears the spinner.
            throw e;
        } finally {
            setSaving(false);
        }
    });
    // Sync dirty state to app-level nav guard
    React.useEffect(() => { if (setSettingsDirty) setSettingsDirty(dirty); return () => { if (setSettingsDirty) setSettingsDirty(false); }; }, [dirty]);
    useRegisterSave(settingsSaveRef, dirty, handleSaveAi);

    // ── Export config ─────────────────────────────────────────
    const handleExportConfig = () => {
        // Defensive scrub: this file gets emailed and pasted around, so strip any
        // key-shaped value rather than trusting the blob to be clean.
        const safeAi = Object.fromEntries(
            Object.entries(aiSettings || {}).filter(([, v]) => !(typeof v === 'string' && /^sk-[A-Za-z0-9_-]{16,}$/.test(v.trim())))
        );
        const payload = JSON.stringify({ featureFlags: flags, aiSettings: safeAi }, null, 2);
        const blob = new Blob([payload], { type: 'application/json' });
        const url  = URL.createObjectURL(blob);
        const a    = document.createElement('a');
        a.href = url; a.download = 'accelerep-feature-config.json';
        document.body.appendChild(a); a.click();
        document.body.removeChild(a); URL.revokeObjectURL(url);
    };

    const isOn = (flagId) => flags[flagId] !== false;
    const onCount  = TOGGLE_DEFS.filter(f => isOn(f.id)).length;
    const betaOn   = TOGGLE_DEFS.filter(f => f.beta && isOn(f.id)).length;

    // Which of the models the key in use can call (state §0.238 — Jeff's decision 4): asked as the panel opens, by this
    // org's key on the server (ai-models.mjs, an Admin's). A model the key cannot call is shown and cannot be picked.
    const [keyCheck, setKeyCheck] = React.useState(null);   // null until answered; the server's answer after
    React.useEffect(() => {
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        let live = true;                 // nor after the key changed: the check asked for the key before it is no answer (state §0.293)
        const said = (data) => { if (live && stillOrg(askedOrg)) setKeyCheck(data || { checked: false, reason: 'unasked' }); };
        setKeyCheck(null);
        dbFetch('/.netlify/functions/ai-models').then(res => (res.ok ? res.json() : null)).then(said, () => said(null));
        // Asked again when a save installs, replaces or removes the workspace's own key.
        return () => { live = false; };
    }, [settings?.anthropicApiKeySet, settings?.anthropicApiKeyLast4, keySaves]);
    const uncallable = (id) => keyCheck?.checked === true && Array.isArray(keyCheck.callable) && !keyCheck.callable.includes(id);
    // The key as it stands, the server's answer first (src/utils/aiModels.js, state §0.293): nothing goes to Claude without
    // one. A boolean and a masked hint — never the key.
    const keyState = aiKeyState({ action: keyAction, set: settings?.anthropicApiKeySet, check: keyCheck });
    const { isSet: keyIsSet, notReady: keyNotReady } = keyState;
    const keyLast4 = settings?.anthropicApiKeyLast4 || null;
    const notCallable = AI_MODELS.filter(m => uncallable(m.id)).map(m => m.label);
    const keyCheckWords = aiKeyCheckWords(keyCheck, notCallable);
    const keyLine = aiKeyLine(keyState, keyLast4);
    const hintSt = { fontSize:11, color:T.inkMuted, marginTop:5, fontFamily:T.sans, lineHeight:1.45 };

    const selSt = { width:'100%', padding:'8px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:T.sans, outline:'none', background:T.surface, appearance:'none', cursor:'pointer' };
    const inpSt = { width:'100%', padding:'8px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace', outline:'none', background:T.surface, boxSizing:'border-box' };

    const CAT_FILTERS = ['All', 'Live', 'Coming soon', 'Beta'];
    const visibleFlags = FLAG_DEFS.filter(f => {
        if (filterCat === 'Live')        return f.live;
        if (filterCat === 'Coming soon') return !f.live;
        if (filterCat === 'Beta')        return f.beta;
        return true;
    });

    if (loading) return (
        <div style={{ fontFamily:T.sans }}>
            <DataCrumb page="Features & AI" onBack={onBack}/>
            <div style={{ padding:'60px 0', textAlign:'center', color:T.inkMuted, fontSize:13 }}>Loading…</div>
        </div>
    );

    return (
        <div style={{ fontFamily:T.sans }}>
            <DataCrumb page="Features & AI" onBack={onBack}/>
            <DataTitle
                title="Features & AI"
                sub="App-wide feature flags and AI controls (the model, who may use AI, your own key)"
                badge={`${onCount} of ${TOGGLE_DEFS.length} on · AI · ${modelLabel(modelOf(aiSettings))}`}
                dirty={dirty}
                actions={[
                    <DataBtn key="exp" label="Export config" onClick={handleExportConfig}/>,
                    <DataBtn key="sav" label={saving ? 'Saving…' : 'Save changes'} primary disabled={saving || !dirty} onClick={handleSaveAi}/>,
                ]}
            />

            {error && (
                <div style={{ padding:'11px 16px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, marginBottom:16, fontSize:12.5, color:T.danger }}>{error}</div>
            )}

            {betaOn > 0 && (
                <div style={{ padding:'11px 16px', background:'rgba(58,90,122,0.08)', borderLeft:`3px solid ${T.info}`, borderRadius:4, marginBottom:16, fontSize:12.5, color:T.inkMid }}>
                    <b style={{ color:T.info }}>Beta features active.</b> Workspace has {betaOn} beta flag{betaOn>1?'s':''} enabled. Behavior may change between releases.
                </div>
            )}

            {/* ── Tab visibility ── */}
            <DataCard title="Tab visibility" desc="Show or hide top-level navigation tabs for all users in this workspace.">
                {[
                    { key: 'leadsEnabled',   name: 'Leads tab',     desc: 'Show the Leads tab in the top navigation bar.' },
                    { key: 'quotesEnabled',  name: 'Quotes tab',    desc: 'Show the Quotes tab in the top navigation bar.' },
                    { key: 'dispatchEnabled', name: 'Dispatch tab',  desc: 'Show the Dispatch scheduling tab. For field-service businesses that dispatch technicians to jobs.' },
                    // Who runs Dispatch (§0.152): Admins, Managers and Dispatchers always;
                    // sales reps only when this is on. Shown only while the module is on.
                    { key: 'repsCanUseDispatch', name: 'Sales reps can use Dispatch', desc: 'Off: Admins, Managers and Dispatchers run Dispatch, and a rep sees only her quote’s job status. On: sales reps also schedule jobs and raise invoices.', onText: 'Allowed', offText: 'Not allowed' },
                ].filter(item => item.key !== 'repsCanUseDispatch' || tabViz.dispatchEnabled).map((item, i, arr) => {
                    const on = tabViz[item.key];
                    return (
                        <div key={item.key} style={{ display:'flex', alignItems:'center', gap:14, padding:'12px 0', borderBottom: i < arr.length-1 ? `1px solid ${T.border}` : 'none' }}>
                            <div onClick={() => handleTabVizToggle(item.key)}
                                style={{ width:30, height:18, borderRadius:9, background: on ? T.ok : T.border, position:'relative', flexShrink:0, cursor:'pointer', transition:'background 120ms' }}>
                                <span style={{ position:'absolute', top:2, left: on ? 14 : 2, width:14, height:14, borderRadius:'50%', background:'#fbf8f3', boxShadow:'0 1px 2px rgba(0,0,0,0.15)', transition:'left 100ms' }}/>
                            </div>
                            <div style={{ flex:1 }}>
                                <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans, display:'flex', alignItems:'center', gap:6 }}>
                                    {item.name}
                                    <span style={{ padding:'1px 6px', borderRadius:10, background:'rgba(77,107,61,0.12)', color:T.ok, fontSize:10.5, fontWeight:700 }}>Live</span>
                                </div>
                                <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:2, fontFamily:T.sans }}>{item.desc}</div>
                            </div>
                            <div style={{ fontSize:11, color:T.inkMid, fontFamily:'ui-monospace,Menlo,monospace', textAlign:'right', minWidth:80 }}>
                                {on ? (item.onText || 'Visible') : (item.offText || 'Hidden')}
                            </div>
                        </div>
                    );
                })}
            </DataCard>

            {/* ── Feature flags ── */}
            <DataCard title={`Feature flags (${onCount} / ${TOGGLE_DEFS.length} on)`} desc="Toggle workspace-wide features. Live flags take effect immediately. Coming soon flags are stored but not yet active.">
                <div style={{ display:'flex', gap:6, marginBottom:12 }}>
                    {CAT_FILTERS.map(cat => (
                        <span key={cat} onClick={() => setFilterCat(cat)}
                            style={{ padding:'4px 10px', borderRadius:3, background:filterCat===cat?T.ink:T.surface2, color:filterCat===cat?'#fbf8f3':T.inkMid, fontSize:11.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                            {cat}
                        </span>
                    ))}
                </div>
                {visibleFlags.map((flag, i) => {
                    const on = isOn(flag.id);
                    // Lead routing (state §0.388): its three choices where a flag's switch stands.
                    if (flag.choice) return (
                        <LeadRoutingRow key={flag.id} flag={flag} last={i === visibleFlags.length - 1} value={leadRouting}
                            onPick={(v) => { if (v !== leadRouting) { setLeadRouting(v); setDirty(true); } }} disabled={saving}/>
                    );
                    return (
                        <div key={flag.id} style={{ display:'flex', alignItems:'center', gap:14, padding:'12px 0', borderBottom: i < visibleFlags.length-1 ? `1px solid ${T.border}` : 'none', opacity: flag.live ? 1 : 0.72 }}>
                            {/* Toggle — disabled for coming-soon */}
                            <div onClick={() => handleToggle(flag.id, flag.live)} title={flag.live ? (on ? 'Click to disable' : 'Click to enable') : 'Coming soon'}
                                style={{ width:30, height:18, borderRadius:9, background: on ? (flag.live ? T.ok : T.border) : T.border, position:'relative', flexShrink:0, cursor: flag.live ? 'pointer' : 'not-allowed', transition:'background 120ms' }}>
                                <span style={{ position:'absolute', top:2, left: on ? 14 : 2, width:14, height:14, borderRadius:'50%', background:'#fbf8f3', boxShadow:'0 1px 2px rgba(0,0,0,0.15)', transition:'left 100ms' }}/>
                            </div>
                            <div style={{ flex:1 }}>
                                <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans, display:'flex', alignItems:'center', gap:6 }}>
                                    {flag.name}
                                    {flag.live && <span style={{ padding:'1px 6px', borderRadius:10, background:'rgba(77,107,61,0.12)', color:T.ok, fontSize:10.5, fontWeight:700 }}>Live</span>}
                                    {!flag.live && <span style={{ padding:'1px 6px', borderRadius:10, background:'rgba(138,131,120,0.12)', color:T.inkMuted, fontSize:10.5, fontWeight:700 }}>Coming soon</span>}
                                    {flag.beta && <span style={{ padding:'1px 6px', borderRadius:10, background:'rgba(58,90,122,0.10)', color:T.info, fontSize:10.5, fontWeight:700 }}>Beta</span>}
                                    {flag.new  && <span style={{ padding:'1px 6px', borderRadius:10, background:'rgba(184,115,51,0.10)', color:T.warn, fontSize:10.5, fontWeight:700 }}>New</span>}
                                </div>
                                <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:2, fontFamily:T.sans }}>{flag.desc}</div>
                            </div>
                            <div style={{ fontSize:11, color:T.inkMid, fontFamily:'ui-monospace,Menlo,monospace', textAlign:'right', minWidth:80 }}>
                                {flag.live ? (on ? 'Enabled' : 'Disabled') : '—'}
                            </div>
                        </div>
                    );
                })}
            </DataCard>

            {/* ── AI model & access (state §0.238 — Jeff, 9 Nov: decisions 2 and 4; Q1-Q3) ── */}
            <DataCard title="AI · Model & access" desc="Which Claude model explains deals, and which roles may use AI in this workspace.">
                <div style={{ display:'grid', gridTemplateColumns:'repeat(3, 1fr)', gap:16 }}>
                    <FL label="Model">
                        <select style={selSt} value={modelOf(aiSettings)} onChange={e => { setAiSettings(p => ({...p, model:e.target.value})); setDirty(true); }}>
                            {AI_MODELS.map(m => <option key={m.id} value={m.id} disabled={uncallable(m.id)}>{m.label}{uncallable(m.id) ? ' — not available to this key' : ''}</option>)}
                        </select>
                        <div style={hintSt}>{AI_MODELS.find(m => m.id === modelOf(aiSettings))?.what}</div>
                    </FL>
                    <FL label="Fallback">
                        <select style={selSt} value={fallbackOf(aiSettings)} onChange={e => { setAiSettings(p => ({...p, fallback:e.target.value})); setDirty(true); }}>
                            {AI_MODELS.map(m => <option key={m.id} value={m.id} disabled={uncallable(m.id)}>{m.label}{uncallable(m.id) ? ' — not available to this key' : ''}</option>)}
                        </select>
                        <div style={hintSt}>{fallbackOf(aiSettings) === modelOf(aiSettings)
                            ? 'Used once when the chosen model fails or is busy: the same model is asked once more.'
                            : 'Used once when the chosen model fails or is busy, so a rep still gets an explanation.'}</div>
                    </FL>
                    <FL label="Available to">
                        <select style={selSt} value={aiAccessOf(aiSettings).value} onChange={e => { setAiSettings(p => ({...p, availableTo:e.target.value})); setDirty(true); }}>
                            {AI_ACCESS.map(a => <option key={a.value} value={a.value}>{a.value}</option>)}
                        </select>
                        <div style={hintSt}>Who may ask Claude: a deal's explanation and the report builder's Ask AI. An explanation a deal already has shows to everyone who sees the deal.</div>
                    </FL>
                </div>
                <div style={{ ...hintSt, marginTop:12 }}>
                    {keyCheckWords ? keyCheckWords + ' ' : ''}Each explanation is one request to Anthropic, billed to your own key — with none installed, nothing is sent. Current prices are on Anthropic's pricing page.
                </div>
                {/* §0.141 — Claude reads report prompts. Off: the report builder's own reader
                    runs and tells members this is available. */}
                <div onClick={() => { setAiPrompts(v => !v); setDirty(true); }} role="switch" aria-checked={aiPrompts}
                    style={{ marginTop:14, border:`1px solid ${T.border}`, borderRadius:4, padding:'12px 14px', background: aiPrompts ? 'rgba(77,107,61,0.07)' : T.surface, display:'flex', alignItems:'flex-start', gap:10, cursor:'pointer' }}>
                    <span style={{ width:18, height:18, borderRadius:3, border:`1.5px solid ${aiPrompts?T.ok:T.border}`, background:aiPrompts?T.ok:'transparent', display:'inline-flex', alignItems:'center', justifyContent:'center', color:'#fbf8f3', fontSize:11, fontWeight:700, flexShrink:0, marginTop:1 }}>
                        {aiPrompts ? '✓' : ''}
                    </span>
                    <div>
                        <div style={{ fontSize:12.5, fontWeight:600, color:T.ink }}>Claude reads report prompts</div>
                        <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:2 }}>
                            {aiPromptsWords(aiPrompts, keyNotReady)}
                        </div>
                    </div>
                </div>
                {/* §0.188; since §0.257 Claude explains a deal's win chance. Off: the deal window offers no "Explain
                    this deal"; an explanation a deal already has still shows. */}
                <div onClick={() => { setAiScoring(v => !v); setDirty(true); }} role="switch" aria-checked={aiScoring}
                    style={{ marginTop:10, border:`1px solid ${T.border}`, borderRadius:4, padding:'12px 14px', background: aiScoring ? 'rgba(77,107,61,0.07)' : T.surface, display:'flex', alignItems:'flex-start', gap:10, cursor:'pointer' }}>
                    <span style={{ width:18, height:18, borderRadius:3, border:`1.5px solid ${aiScoring?T.ok:T.border}`, background:aiScoring?T.ok:'transparent', display:'inline-flex', alignItems:'center', justifyContent:'center', color:'#fbf8f3', fontSize:11, fontWeight:700, flexShrink:0, marginTop:1 }}>
                        {aiScoring ? '✓' : ''}
                    </span>
                    <div>
                        <div style={{ fontSize:12.5, fontWeight:600, color:T.ink }}>Claude explains deals</div>
                        <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:2 }}>
                            {aiScoringWords(aiScoring, keyNotReady, modelLabel(modelOf(aiSettings)))}
                        </div>
                    </div>
                </div>
            </DataCard>

            {/* ── AI · Your own key. The region, training opt-out, zero retention and PII redaction controls came out (state
                §0.238 — Jeff, 9 Nov, Q4): saved, and enforced by nothing (guide §18b64.1). ── */}
            <DataCard title="AI · Your own key" desc="This workspace's AI requests run on your own Anthropic key. With none installed, nothing is sent to Claude.">
                {/* The key — write-only input; the stored key is never sent back. Always here since §0.293: the switch that hid it
                    ("BYOK") decided nothing — a stored key was used whatever it said. */}
                    <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
                        <div style={{ display:'grid', gridTemplateColumns:'160px 1fr', gap:12, alignItems:'end' }}>
                            <FL label="Provider">
                                <select
                                    style={selSt}
                                    value={aiSettings.byokProvider || 'Anthropic'}
                                    onChange={e => { setAiSettings(p => ({ ...p, byokProvider: e.target.value })); setDirty(true); }}
                                >
                                    <option>Anthropic</option>
                                </select>
                            </FL>
                            <FL label={keyIsSet ? 'Replace API key' : 'Your Anthropic API key'}>
                                <div style={{ display:'flex', gap:8, alignItems:'center' }}>
                                    <input
                                        type="password"
                                        autoComplete="off"
                                        value={apiKeyInput}
                                        onChange={e => { setApiKeyInput(e.target.value); setKeyAction(e.target.value ? 'set' : null); setDirty(true); }}
                                        placeholder={keyIsSet ? 'Leave blank to keep the current key' : 'sk-ant-...'}
                                        style={{ flex:1, padding:'8px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace', outline:'none', background:T.surface, boxSizing:'border-box' }}
                                    />
                                    {keyIsSet && keyAction !== 'clear' && (
                                        <button
                                            onClick={() => { setApiKeyInput(''); setKeyAction('clear'); setDirty(true); }}
                                            style={{ padding:'7px 11px', fontSize:11.5, fontWeight:600, background:'transparent', color:T.danger, border:`1px solid ${T.border}`, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans, whiteSpace:'nowrap' }}
                                        >Remove key</button>
                                    )}
                                </div>
                            </FL>
                        </div>
                        <div style={{ display:'flex', alignItems:'center', gap:8, minHeight:18 }}>
                            {keyAction === 'clear' ? (
                                <span style={{ fontSize:11, color:T.danger, fontWeight:600, fontFamily:T.sans }}>
                                    Key will be removed on save · <span style={{ color:T.info, cursor:'pointer' }} onClick={() => setKeyAction(null)}>undo</span>
                                </span>
                            ) : keyAction === 'set' ? (
                                <span style={{ fontSize:11, color:T.warn, fontWeight:600, fontFamily:T.sans }}>New key will be encrypted and saved</span>
                            ) : (
                                <span style={{ fontSize:11, color:T[keyLine.tone], fontWeight: keyLine.tone === 'inkMuted' ? 400 : 600, fontFamily:T.sans }}>{keyLine.text}</span>
                            )}
                        </div>
                        <div style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>
                            Your key is encrypted with AES-256-GCM before storage. It is never logged, never returned to the browser, and never included in exports — so it cannot be displayed again once saved.
                        </div>
                    </div>
            </DataCard>

            {/* The "AI · Governance" card came out (state §0.238 — Q4): its DPA date, audit logging choice and block list were
                saved and read by nothing — every AI request is audited whatever it said — and its Reset only opened the dialog. */}
        </div>
    );
};
