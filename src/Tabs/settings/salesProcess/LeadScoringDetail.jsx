// settings/salesProcess/LeadScoringDetail.jsx
import React, { useState, useEffect } from 'react';
import { useRegisterSave } from '../shared/useRegisterSave.js';
import { putSettings, settingsSaid, keptAfterCancel } from '../shared/saveSettings.js';
// The save names the tokens this panel opened with; a stale refusal remounts it on the latest (state §0.226).
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { revsAfter } from '../../../utils/settingsRevs.js';
import { T } from '../shared/tokens.js';
import { CSectionCard } from '../shared/form.jsx';
import HeldSelect from '../../../components/ui/HeldSelect.jsx';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';
import { useApp } from '../../../AppContext';
import { DEFAULT_LEAD_SCORING, isDecidedLead, trainNowMessage } from '../../../utils/leadScoringDefaults.js';
import { leadScoringRefused } from '../../../utils/settingsNumbers.js';
import { dbFetch, requestOrg, stillOrg } from '../../../utils/storage';
import { failureWords } from '../../../utils/refusalWords.js';
// Only the server's own refusal is "not"; any other answer may have written (state §0.264, the unknown-save rule, Part 5).
import { maybeSaid, writeRefusalOf, refusalError, unknownOf } from '../../../utils/refusalWords.js';

const FIELD_OPTS = [
    { v: 'title',        l: 'Title' },
    { v: 'estimatedARR', l: 'Est. ARR' },
    { v: 'source',       l: 'Source' },
    { v: 'status',       l: 'Status' },
    { v: 'company',      l: 'Company' },
];
const OP_OPTS = [
    { v: 'matchesAny', l: 'matches any of' },
    { v: 'in',         l: 'is one of' },
    { v: 'equals',     l: 'equals' },
    { v: 'notEquals',  l: 'not equals' },
    { v: 'gte',        l: '≥' },
    { v: 'lte',        l: '≤' },
    { v: 'contains',   l: 'contains' },
    { v: 'exists',     l: 'is present' },
    { v: 'event',      l: 'activity logged' },
    { v: 'recency',    l: 'recency (decays)' },
];

const inputStyle = { padding: '5px 8px', fontSize: 12.5, fontFamily: T.sans, color: T.ink, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, width: '100%', boxSizing: 'border-box' };
const dispVal = (r) => (Array.isArray(r.value) ? r.value.join(', ') : (r.value ?? ''));
const parseVal = (op, str) => {
    if (op === 'in' || op === 'matchesAny') return String(str).split(',').map(s => s.trim()).filter(Boolean);
    if (op === 'gte' || op === 'lte') return Number(str) || 0;
    return str;
};
const uid = (p) => p + '_' + Math.random().toString(36).slice(2, 8);

// ── Rule table (module-scope; rows edited via onChange handlers) ──────────────
const RuleTable = ({ kind, rules, onChange }) => {
    const set = (i, patch) => onChange(rules.map((r, ri) => (ri === i ? { ...r, ...patch } : r)));
    const remove = (i) => onChange(rules.filter((_, ri) => ri !== i));
    const add = () => onChange([...rules, { id: uid(kind === 'fit' ? 'f' : 'e'), field: 'source', op: 'equals', value: '', points: 10, label: 'New rule' }]);
    return (
        <div>
            <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 110px 130px 1.3fr 70px 28px', gap: 8, padding: '0 4px 6px', fontSize: 10.5, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: T.inkMuted, fontFamily: T.sans }}>
                <div>Label</div><div>Field</div><div>Operator</div><div>Value</div><div style={{ textAlign: 'right' }}>Points</div><div/>
            </div>
            {rules.map((r, i) => {
                const isRecency = r.op === 'recency';
                const isEvent = r.op === 'event';
                return (
                    <div key={r.id} style={{ display: 'grid', gridTemplateColumns: '1.4fr 110px 130px 1.3fr 70px 28px', gap: 8, alignItems: 'center', padding: '5px 4px', borderTop: `1px solid ${T.border}` }}>
                        <input value={r.label || ''} onChange={e => set(i, { label: e.target.value })} style={inputStyle} />
                        <HeldSelect value={r.field} held="not a field offered here" none={isRecency || isEvent ? '—' : 'Pick a field…'} disabled={isRecency || isEvent} onChange={e => set(i, { field: e.target.value })} style={{ ...inputStyle, opacity: isRecency ? 0.5 : 1 }}>
                            {FIELD_OPTS.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
                        </HeldSelect>
                        <HeldSelect value={r.op} held="not an operator a rule knows" onChange={e => { const op = e.target.value; set(i, { op, value: (op === 'recency' || op === 'event') ? undefined : parseVal(op, dispVal(r)), ...(op === 'event' ? { event: r.event || '' } : {}) }); }} style={inputStyle}>
                            {OP_OPTS.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
                        </HeldSelect>
                        {isEvent ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <input value={r.event || ''} onChange={e => set(i, { event: e.target.value })} placeholder="Activity type" style={inputStyle} />
                                <input type="number" value={r.decayHalfLifeDays ?? 30} onChange={e => set(i, { decayHalfLifeDays: Number(e.target.value) || 0 })} title="half-life days" style={{ ...inputStyle, width: 54 }} />
                            </div>
                        ) : isRecency ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans, whiteSpace: 'nowrap' }}>half-life</span>
                                <input type="number" value={r.decayHalfLifeDays ?? 21} onChange={e => set(i, { decayHalfLifeDays: Number(e.target.value) || 0 })} style={{ ...inputStyle, width: 64 }} />
                                <span style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>days</span>
                            </div>
                        ) : r.op === 'exists' ? (
                            <span style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans }}>— (any value)</span>
                        ) : (
                            <input value={dispVal(r)} onChange={e => set(i, { value: parseVal(r.op, e.target.value) })} placeholder={r.op === 'in' || r.op === 'matchesAny' ? 'comma, separated' : ''} style={inputStyle} />
                        )}
                        <input type="number" value={r.points ?? 0} onChange={e => set(i, { points: Number(e.target.value) || 0 })} style={{ ...inputStyle, textAlign: 'right' }} />
                        <button onClick={() => remove(i)} title="Remove rule" style={{ background: 'none', border: 'none', color: T.inkMuted, cursor: 'pointer', fontSize: 15, lineHeight: 1, padding: 0 }}>×</button>
                    </div>
                );
            })}
            <button onClick={add} style={{ marginTop: 10, padding: '6px 12px', background: T.surface, color: T.ink, border: `1px solid ${T.borderStrong}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>+ Add rule</button>
        </div>
    );
};

export const LeadScoringDetail = ({ settings, setSettings, onBack, setSettingsDirty, settingsSaveRef }) => {
    // Progress toward the predictive threshold: how many of this org's leads are
    // decided (Converted / Dead). An Admin's context holds every lead.
    const { leads } = useApp();
    const decidedCount = (leads || []).filter(isDecidedLead).length;
    const seed = () => JSON.parse(JSON.stringify(settings?.leadScoring || DEFAULT_LEAD_SCORING));
    const [cfg, setCfg]       = useState(seed);
    const [dirty, setDirty]   = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');
    // The panel's own refusal goes once its rules change; the server's words, or that a save may have landed, stay.
    const refusedHere = React.useRef(null);
    useEffect(() => { setSaveError(p => (p === refusedHere.current ? '' : p)); }, [cfg]);
    // The tokens as this panel opened (state §0.226): every save names them, a landed save merges what it answered.
    const { opened, landed, reopen, panelStale, once } = usePanelRevs(settings, setSettings);

    // Re-seeded from the prop, the draft takes the prop's tokens with it (state §0.226) — never over an edit: a reload
    // dropped it with no word. Kept, it keeps its tokens, and its save is refused if another's landed (state §0.411).
    const takeProp = () => { setCfg(seed()); setDirty(false); reopen(); };
    useEffect(() => { if (dirty) return; takeProp(); /* eslint-disable-next-line */ }, [settings?.leadScoring]);

    const update = (patch) => { setCfg(prev => ({ ...prev, ...patch })); setDirty(true); };
    const updateFitRules = (rules) => { setCfg(prev => ({ ...prev, fit: { ...prev.fit, rules } })); setDirty(true); };
    const updateEngRules = (rules) => { setCfg(prev => ({ ...prev, engagement: { ...prev.engagement, rules } })); setDirty(true); };
    const updatePredictive = (patch) => { setCfg(prev => ({ ...prev, predictive: { ...(prev.predictive || {}), ...patch } })); setDirty(true); };
    const setBand = (which, idx, val) => {
        setCfg(prev => {
            const b = JSON.parse(JSON.stringify(prev.buckets));
            b[which][idx] = Number(val) || 0;
            // keep ranges contiguous
            b.cold = [0, Math.max(0, (b.warm[0] - 1))];
            b.hot  = [b.hot[0], 100];
            return { ...prev, buckets: b };
        });
        setDirty(true);
    };

    // Train now (state §0.132): the server runs the nightly pass for THIS org
    // with the threshold set aside, and answers with the org's saved config —
    // the model on it when trained — which becomes the settings prop, so the
    // status box below reads the server's truth. Disabled while the form is
    // dirty: training reads the SAVED config, and a stale button would lie.
    const [training, setTraining] = useState(false);
    const [trainMsg, setTrainMsg] = useState(null);
    // The ok check before the body (docs/design/refusal-sweep Part 12): a refusal says the server's words with their
    // ref, else "The server returned N." — it said "Training refused (N)", or "Unexpected token '<'" over a 502's page;
    // a failure in plain words (failureWords). An answer that landed but cannot be read is said as such: the server
    // trained (or not) and the model it made cannot be shown. After an org switch nothing is said.
    const handleTrainNow = async () => {
        setTraining(true); setTrainMsg(null);
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        try {
            const res  = await dbFetch('/.netlify/functions/train-lead-model', { method: 'POST' });
            if (!stillOrg(askedOrg)) return;
            if (!res.ok) { const r = await writeRefusalOf(res); throw refusalError(r.words, r.heard); }   // may have trained (state §0.264)
            const trained = await res.json().catch(() => null);
            if (!stillOrg(askedOrg)) return;
            if (!trained) { setTrainMsg({ ok: false, text: 'Its answer could not be read. Reload the page to see whether a model was trained.' }); return; }
            // On rules changed meanwhile, those and their token too (state §0.422): the page kept the old ones, and its next
            // save was refused.
            if ((trained.ok || trained.reason === 'config-changed') && trained.leadScoring) setSettings(prev => ({ ...prev, leadScoring: trained.leadScoring, revs: revsAfter(prev.revs, trained.revs) }));
            setTrainMsg(trainNowMessage(trained));
        } catch (e) {
            if (!stillOrg(askedOrg)) return;
            // Only the server's own refusal is "Not trained"; any other answer may have trained it (state §0.264, Part 5).
            setTrainMsg({ ok: false, text: unknownOf(e) ? maybeSaid('The model', 'trained', failureWords(e)) : `Not trained — ${failureWords(e)}` });
        } finally { setTraining(false); }
    };

    const handleCancel = () => { takeProp(); setSaveError(keptAfterCancel); };
    const handleReset  = () => { setCfg(JSON.parse(JSON.stringify(DEFAULT_LEAD_SCORING))); setDirty(true); };
    // One save at a time: the leave guard's Save while this one is out shares its outcome (state §0.226 — JB3-10).
    const handleSave   = once(async () => {
        // The server's own rule (state §0.443): a rule that reads a field and names none. Thrown, so the leave guard's "Save
        // and continue" stays.
        const refused = leadScoringRefused(cfg, settings?.leadScoring)?.error;
        if (refused) { refusedHere.current = refused; setSaveError(refused); throw new Error(refused); }
        setSaving(true);
        // Was fire-and-forget: dbFetch resolves for ANY status (guide 18b1), so a
        // 403 from the Admin-only PUT /settings cleared the dirty flag and left the
        // panel looking saved. The app's copy changes only once the save lands
        // (state §0.170) — a snapshot put back on failure also put back anything
        // else changed meanwhile.
        setSaveError('');
        try {
            const answer = await putSettings({ leadScoring: cfg }, opened);
            setSettings(prev => ({ ...prev, leadScoring: cfg }));
            landed(answer);
            setDirty(false);
        } catch (e) {
            // Refused because another save landed first: AdminView shows the latest and says so (state §0.226 — J-B5).
            if (e.stale && await panelStale(e)) throw e;
            // The server's own refusal "not saved"; any other answer putSettings' may-have sentence (state §0.264, Part 5).
            setSaveError(settingsSaid(e, (x) => `Lead scoring not saved — ${failureWords(x)}`));
            // Clear the spinner, then rethrow: the leave guard's "Save and
            // continue" runs this too, and only a throw keeps it from moving on.
            setSaving(false);
            throw e;
        }
        setSaving(false);
    });
    // Hand the leave guard this panel's unsaved state and its save (state §0.170).
    React.useEffect(() => { if (setSettingsDirty) setSettingsDirty(dirty); return () => { if (setSettingsDirty) setSettingsDirty(false); }; }, [dirty]);
    useRegisterSave(settingsSaveRef, dirty, handleSave);

    const warmMin = cfg.buckets?.warm?.[0] ?? 41;
    const hotMin  = cfg.buckets?.hot?.[0]  ?? 71;

    return (
        <CategoryDetailChrome
            error={saveError}
            crumb="Lead scoring" category="Sales process" title="Lead scoring"
            subtitle="Rule-based Fit + Engagement scoring for leads. Scores recompute on lead edits and nightly."
            onBack={onBack} dirty={dirty} onCancel={handleCancel}
            primaryAction={handleSave} primaryLabel={saving ? 'Saving…' : 'Save changes'} saving={saving || training}
        >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 20 }}>
                {/* Enabled */}
                <CSectionCard title="Scoring" description="Turn lead scoring on or off org-wide. When off, lead scores are left untouched.">
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
                        <input type="checkbox" checked={cfg.enabled !== false} onChange={e => update({ enabled: e.target.checked })} />
                        <span style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>Lead scoring {cfg.enabled !== false ? 'enabled' : 'disabled'}</span>
                    </label>
                </CSectionCard>

                {/* Fit */}
                <CSectionCard title="Fit signals" description="Intrinsic lead quality from lead fields (title seniority, deal size, source). Points sum, then normalize to 0–100.">
                    <RuleTable kind="fit" rules={cfg.fit?.rules || []} onChange={updateFitRules} />
                </CSectionCard>

                {/* Engagement */}
                <CSectionCard title="Engagement signals" description="Progression + recency. Status rules add points for how far a lead has advanced; a recency rule decays over time (half-life). Behavioral events are live: an ‘activity logged’ rule scores a Demo, Meeting, Call or Email logged against the lead, decaying by its half-life.">
                    <RuleTable kind="engagement" rules={cfg.engagement?.rules || []} onChange={updateEngRules} />
                </CSectionCard>

                {/* Buckets */}
                <CSectionCard title="Buckets" description="Thresholds applied to the higher of Fit / Engagement.">
                    <div style={{ display: 'flex', gap: 24, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                        <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5, fontFamily: T.sans }}>Warm starts at</div>
                            <input type="number" value={warmMin} onChange={e => setBand('warm', 0, e.target.value)} style={{ ...inputStyle, width: 90 }} />
                        </div>
                        <div>
                            <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5, fontFamily: T.sans }}>Hot starts at</div>
                            <input type="number" value={hotMin} onChange={e => setBand('hot', 0, e.target.value)} style={{ ...inputStyle, width: 90 }} />
                        </div>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, fontFamily: T.sans }}>
                            <span style={{ padding: '3px 9px', borderRadius: 999, background: 'rgba(201,192,176,0.25)', color: T.inkMid, fontWeight: 600 }}>Cold 0–{Math.max(0, warmMin - 1)}</span>
                            <span style={{ padding: '3px 9px', borderRadius: 999, background: 'rgba(200,154,107,0.20)', color: T.goldInk, fontWeight: 600 }}>Warm {warmMin}–{Math.max(warmMin, hotMin - 1)}</span>
                            <span style={{ padding: '3px 9px', borderRadius: 999, background: 'rgba(184,90,53,0.18)', color: T.danger, fontWeight: 600 }}>Hot {hotMin}–100</span>
                        </div>
                    </div>
                    <div style={{ marginTop: 16 }}>
                        <button onClick={handleReset} style={{ padding: '6px 12px', background: 'none', color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>Reset to defaults</button>
                    </div>
                </CSectionCard>

                <CSectionCard title="Predictive scoring" description="Per-org model that predicts each lead's conversion probability from fit, engagement, and source history. Trains nightly once enough leads are decided. Shown alongside Fit/Engagement, never replacing them.">
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 10, cursor: 'pointer', marginBottom: 14 }}>
                        <input type="checkbox" checked={cfg.predictive?.enabled === true} onChange={e => updatePredictive({ enabled: e.target.checked })} />
                        <span style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>Predictive scoring {cfg.predictive?.enabled ? 'enabled' : 'disabled'}</span>
                    </label>
                    <div style={{ marginBottom: 14 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5, fontFamily: T.sans }}>Min. decided leads to train</div>
                        <input type="number" value={cfg.predictive?.minClosedRecords ?? 150} onChange={e => updatePredictive({ minClosedRecords: Number(e.target.value) || 0 })} style={{ ...inputStyle, width: 90 }} />
                    </div>
                    <div style={{ padding: '10px 12px', background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, color: T.inkMid, fontFamily: T.sans }}>
                        {cfg.predictive?.model
                            ? <>Model trained on <b style={{ color: T.ink }}>{cfg.predictive.model.n}</b> decided leads · <b style={{ color: T.ink }}>{cfg.predictive.model.accuracy}%</b> training accuracy · last trained {cfg.predictive.model.trainedAt ? new Date(cfg.predictive.model.trainedAt).toLocaleDateString() : '—'}. A win-probability now shows on each lead.</>
                            : <>No model yet. <b style={{ color: T.ink }}>{decidedCount}</b> of <b style={{ color: T.ink }}>{cfg.predictive?.minClosedRecords ?? 150}</b> decided (Converted / Dead) leads so far{cfg.predictive?.enabled ? '' : ' — and predictive scoring is off'}. The model trains automatically on the nightly run once the threshold is met and the switch above is on.</>}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
                        <button onClick={handleTrainNow} disabled={training || dirty}
                            title={dirty ? 'Save your changes first — training reads the saved configuration' : 'Train the model now on every decided lead, whatever the threshold'}
                            style={{ padding: '6px 14px', background: (training || dirty) ? T.surface2 : T.ink, color: (training || dirty) ? T.inkMuted : T.surface, border: 'none', borderRadius: T.r, fontSize: 12, fontWeight: 700, cursor: (training || dirty) ? 'default' : 'pointer', fontFamily: T.sans }}>
                            {training ? 'Training…' : 'Train now'}
                        </button>
                        <span style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>
                            {dirty ? 'Save first — training reads the saved configuration.' : 'Runs the nightly pass for this workspace now, ignoring the threshold above (the engine still needs 20 decided leads).'}
                        </span>
                    </div>
                    {trainMsg && (
                        <div style={{ marginTop: 10, padding: '8px 12px', borderLeft: `3px solid ${trainMsg.ok ? T.ok : T.danger}`, background: trainMsg.ok ? 'rgba(77,107,61,0.08)' : 'rgba(156,58,46,0.08)', borderRadius: 4, fontSize: 12, color: T.ink, fontFamily: T.sans }}>
                            {trainMsg.text}
                        </div>
                    )}
                </CSectionCard>
            </div>
        </CategoryDetailChrome>
    );
};
