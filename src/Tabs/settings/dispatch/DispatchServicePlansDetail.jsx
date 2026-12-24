// settings/dispatch/DispatchServicePlansDetail.jsx
//
// Service plans are DB records in dispatch_service_plans, not a settings blob:
// they are referenced by FK from dispatch_customers.service_plan_id, and an FK
// pointing into a JSON blob has no integrity at all.
//
// A plan answers WHAT is covered, HOW OFTEN, and ON WHAT TERMS. It deliberately
// carries no crew size, duration, skills or licence — that is a job template's
// job, referenced here by visitTemplateId, so staffing rules live in one place.
//
// Per-record saves, no "Save changes" button: a whole-object PUT would clobber a
// concurrent edit, and these rows are referenced live by customers.
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useApp } from '../../../AppContext';
import { dbFetch, requestOrg, stillOrg } from '../../../utils/storage';
import { readRefusal, failureWords, maybeSaid, writeRefusalOf, refusalError, unknownOf, thrownSaid, alreadySaid } from '../../../utils/refusalWords.js';
import { heldCreate, overStored, keptSaid } from '../../../utils/createResend.js';
import { techChanges } from '../../../utils/techChanges.js';
import { T } from '../shared/tokens.js';
import { useRecordGuard } from '../shared/useRecordGuard.js';
import { Held } from '../shared/Held.jsx';
import { CSectionCard } from '../shared/form.jsx';
import { SPTable } from '../salesProcess/shared.jsx';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';
import { useEdited } from '../shared/useEdited.js';
// A legacy label's plan (state §0.223): its name and whether this org has one already — one rule with the tests.
import { labelise, legacyPlansToCreate } from '../../../utils/planLinks.js';
import { COLUMN_MAX } from '../../../utils/columnFit.js';
import HeldSelect from '../../../components/ui/HeldSelect.jsx';
import { heldWords } from '../../../utils/heldWords.js';
import { PLAN_CADENCES as CADENCES, BILLING_PERIODS } from '../../../utils/dispatchWords.js';

const templateWords = (t) => t.name || t.ctype || 'Untitled template';
const HELD_TEMPLATE = heldWords('A template', 'not in your job templates');

const cadenceLabel = (id) => (CADENCES.find(c => c.id === id) || {}).label || labelise(id);

// Same trap as the job-template numeric fields: coercing inside onChange rewrites
// the input before the next keystroke lands, so it can never be cleared.
const commitNumber = (raw, { min, max, fallback = null, integer = false }) => {
    if (raw === '' || raw == null) return fallback;
    const n = integer ? parseInt(raw, 10) : parseFloat(raw);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(Math.max(n, min), max);
};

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

// Module scope: a component declared inside the panel would be a new type on every
// render, remounting these inputs and losing focus per keystroke.
const Field = ({ label, hint, children, span }) => (
    <div style={span ? { gridColumn: '1 / -1' } : undefined}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase',
            letterSpacing: 0.6, marginBottom: 5, fontFamily: T.sans }}>{label}</div>
        {children}
        {hint && <div style={{ fontSize: 10.5, color: T.inkMuted, marginTop: 4, fontFamily: T.sans }}>{hint}</div>}
    </div>
);

const PlanForm = ({ draft, set, templates, jobTypes, holders, busy, error, onSave, onDelete, onCancel }) => {
    // A cadence off the list has no days of its own: the plan keeps the interval and the visits it was stored with (state
    // §0.443) — it read as Annual, "365 days between visits".
    const cad = CADENCES.find(c => c.id === (draft.cadence || 'annual')) || { days: draft.intervalDays, visits: draft.visitsPerYear };
    const tmplMissing = !!draft.visitTemplateId && !templates.some(t => t.id === draft.visitTemplateId);
    // A covered job type the list no longer holds shows as itself, as a deleted template does (state §0.223) — unseen, it
    // was sent back on every save; a click takes it off.
    const staleTypes = (draft.coveredJobTypes || []).filter(id => !jobTypes.some(jt => jt.id === id));
    const intervalNum = parseInt(draft.intervalDays, 10);
    const customVisits = (draft.cadence === 'custom' && Number.isFinite(intervalNum) && intervalNum > 0)
        ? Math.max(1, Math.round(365 / intervalNum)) : null;
    return (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
            <Field label="Plan name *">
                <input maxLength={COLUMN_MAX['dispatch_service_plans.name']} value={draft.name || ''} onChange={e => set('name', e.target.value)}
                    placeholder="e.g. Gold PM — Quarterly" style={inputSt}/>
            </Field>
            <Field label="Status">
                <select value={draft.active === false ? 'inactive' : 'active'}
                    onChange={e => set('active', e.target.value === 'active')} style={inputSt}>
                    <option value="active">Active — can be assigned</option>
                    <option value="inactive">Inactive — existing customers keep it</option>
                </select>
            </Field>

            <Field label="Visit cadence" hint={cad.days ? `${cad.days} days between visits` : draft.cadence === 'custom' ? 'Set the interval below' : 'No interval stored — no visit falls due'}>
                <HeldSelect value={draft.cadence || 'annual'} held="not a visit cadence" label={labelise(draft.cadence)}
                    onChange={e => set('cadence', e.target.value)} style={inputSt}>
                    {CADENCES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                </HeldSelect>
            </Field>
            {/* Exactly one of these is editable. Interval and visit count must never
                contradict each other — a plan reading "quarterly, 6 visits a year"
                would schedule 4 and promise 6 — so the server derives one from the
                other and ignores any supplied visit count. Showing the derived value
                read-only keeps the form honest about which field actually decides. */}
            <Field label={draft.cadence === 'custom' ? 'Interval (days) *' : 'Visits per year'}
                hint={draft.cadence === 'custom'
                    ? `Drives when the next visit falls due${customVisits ? ` — about ${customVisits} visits a year` : ''}`
                    : 'Derived from the cadence'}>
                {draft.cadence === 'custom' ? (
                    <input type="number" min={1} max={3650} value={draft.intervalDays ?? ''}
                        onChange={e => set('intervalDays', e.target.value)}
                        onBlur={e => set('intervalDays', commitNumber(e.target.value, { min: 1, max: 3650, integer: true }))}
                        style={inputSt}/>
                ) : (
                    <div style={{ ...inputSt, background: T.bg, color: T.inkMid, display: 'flex', alignItems: 'center' }}>
                        {cad.visits ?? '—'}
                    </div>
                )}
            </Field>

            <Field label="Surface for scheduling" hint="How far ahead of the due date a visit appears in Dispatch → Service Due.">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input type="number" min={0} max={365} value={draft.leadDays ?? 14}
                        onChange={e => set('leadDays', e.target.value)}
                        onBlur={e => set('leadDays', commitNumber(e.target.value, { min: 0, max: 365, fallback: 14, integer: true }))}
                        style={{ ...inputSt, width: 90 }}/>
                    <span style={{ fontSize: 12.5, color: T.inkMid, fontFamily: T.sans }}>days before it is due</span>
                </div>
            </Field>
            <Field label="Renewal reminder" hint="How far ahead of a customer's agreement end date the renewal appears in Dispatch → Service Due and alerts Admins and Managers (state §0.110).">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <input type="number" min={0} max={365} value={draft.renewalLeadDays ?? 60}
                        onChange={e => set('renewalLeadDays', e.target.value)}
                        onBlur={e => set('renewalLeadDays', commitNumber(e.target.value, { min: 0, max: 365, fallback: 60, integer: true }))}
                        style={{ ...inputSt, width: 90 }}/>
                    <span style={{ fontSize: 12.5, color: T.inkMid, fontFamily: T.sans }}>days before the agreement ends</span>
                </div>
            </Field>
            <Field label="Interval counts from"
                hint={draft.anchorMode === 'rolling'
                    ? 'Elapsed time since the unit was actually serviced. A late visit pushes everything after it.'
                    : 'The contract grid. Four visits a year stay four even if one runs late — missed visits are counted, not skipped.'}>
                <select value={draft.anchorMode === 'rolling' ? 'rolling' : 'fixed'} onChange={e => set('anchorMode', e.target.value)} style={inputSt}>
                    <option value="fixed">Plan start date — fixed schedule</option>
                    <option value="rolling">Last completed visit — rolling</option>
                </select>
            </Field>

            <Field label="Visit job template" span
                hint="How a scheduled visit gets staffed — crew size, duration, skills, licence, equipment. Defined under Job templates.">
                <select value={draft.visitTemplateId || ''} onChange={e => set('visitTemplateId', e.target.value || null)} style={inputSt}>
                    <option value="">— No template (visits created bare) —</option>
                    {/* A template that has since been deleted must not fall through to
                        "no template": that silently drops the staffing rule on save. */}
                    {tmplMissing && <option value={draft.visitTemplateId} disabled>{HELD_TEMPLATE}</option>}
                    {templates.map(t => <option key={t.id} value={t.id}>{templateWords(t)}</option>)}
                </select>
            </Field>

            <Field label="Covered job types" span
                hint="Work of these types is covered by the plan. Anything else bills at the discount below.">
                {jobTypes.length === 0 && staleTypes.length === 0 ? (
                    <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>
                        No job types configured. Add them under Job categories &amp; types.
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {jobTypes.map(jt => {
                            const on = (draft.coveredJobTypes || []).includes(jt.id);
                            return (
                                <span key={jt.id}
                                    onClick={() => set('coveredJobTypes', on
                                        ? (draft.coveredJobTypes || []).filter(x => x !== jt.id)
                                        : [...(draft.coveredJobTypes || []), jt.id])}
                                    style={{ fontSize: 11, padding: '3px 9px', borderRadius: 8, cursor: 'pointer',
                                        background: on ? `${T.info}20` : T.surface2,
                                        border: `1px solid ${on ? T.info : T.border}`,
                                        color: on ? T.info : T.inkMuted, fontWeight: on ? 700 : 400, fontFamily: T.sans }}>
                                    {jt.name}
                                </span>
                            );
                        })}
                        {staleTypes.map(id => (
                            <span key={id} onClick={() => set('coveredJobTypes', (draft.coveredJobTypes || []).filter(x => x !== id))}
                                style={{ fontSize: 11, padding: '3px 9px', borderRadius: 8, cursor: 'pointer', background: `${T.info}20`,
                                    border: `1px dashed ${T.info}`, color: T.info, fontWeight: 700, fontFamily: T.sans }}>
                                {heldWords('A job type', 'not in your job types')}
                            </span>
                        ))}
                    </div>
                )}
            </Field>

            <Field label="Included hours / year">
                <input type="number" min={0} max={9999} step="0.5" value={draft.includedHours ?? ''}
                    onChange={e => set('includedHours', e.target.value)}
                    onBlur={e => set('includedHours', commitNumber(e.target.value, { min: 0, max: 9999 }))}
                    style={inputSt}/>
            </Field>
            <Field label="Response SLA (hours)" hint="Target time to respond to a call under this plan.">
                <input type="number" min={1} max={720} value={draft.responseHours ?? ''}
                    onChange={e => set('responseHours', e.target.value)}
                    onBlur={e => set('responseHours', commitNumber(e.target.value, { min: 1, max: 720, integer: true }))}
                    style={inputSt}/>
            </Field>

            <Field label="Price">
                <input type="number" min={0} step="0.01" value={draft.price ?? ''}
                    onChange={e => set('price', e.target.value)}
                    onBlur={e => set('price', commitNumber(e.target.value, { min: 0, max: 10000000 }))}
                    style={inputSt}/>
            </Field>
            <Field label="Billed">
                <HeldSelect value={draft.billingPeriod || 'annual'} held="not a billing period" label={labelise(draft.billingPeriod)}
                    onChange={e => set('billingPeriod', e.target.value)} style={inputSt}>
                    {BILLING_PERIODS.map(b => <option key={b} value={b}>{labelise(b)}</option>)}
                </HeldSelect>
            </Field>

            <Field label="Discount on uncovered work (%)">
                <input type="number" min={0} max={100} step="0.5" value={draft.discountPercent ?? ''}
                    onChange={e => set('discountPercent', e.target.value)}
                    onBlur={e => set('discountPercent', commitNumber(e.target.value, { min: 0, max: 100 }))}
                    style={inputSt}/>
            </Field>
            <Field label="Customers on this plan">
                <div style={{ ...inputSt, background: T.bg, color: T.inkMid, display: 'flex', alignItems: 'center' }}>
                    {draft._isNew ? '—' : `${holders} customer${holders === 1 ? '' : 's'}`}
                </div>
            </Field>

            <Field label="Description" span>
                <textarea value={draft.description || ''} onChange={e => set('description', e.target.value)} rows={2}
                    style={{ ...inputSt, resize: 'vertical' }}/>
            </Field>

            <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 10 }}>
                <button onClick={onSave} disabled={busy} style={{ ...btnPrimary, opacity: busy ? 0.6 : 1 }}>
                    {busy ? 'Saving…' : (draft._isNew ? 'Create plan' : 'Save plan')}
                </button>
                <button onClick={onCancel} disabled={busy} style={{ ...btnGhost, opacity: busy ? 0.6 : 1 }}>Cancel</button>
                {!draft._isNew && (
                    <button onClick={onDelete} disabled={busy} style={{ ...btnGhost, color: T.danger, marginLeft: 'auto', opacity: busy ? 0.6 : 1 }}>Delete</button>
                )}
                {error && <span style={{ fontSize: 12, fontWeight: 600, color: T.danger, fontFamily: T.sans }}>{error}</span>}
            </div>
        </div>
    );
};

export const DispatchServicePlansDetail = ({ settings, onBack, setSettingsDirty }) => {
    const { showConfirm } = useApp();
    const [plans,     setPlans]     = useState([]);
    const [customers, setCustomers] = useState([]);
    const [loading,   setLoading]   = useState(true);
    const [loadError, setLoadError] = useState('');
    const [draft,     setDraft]     = useState(null);
    const [from,      setFrom]      = useState(null);   // what the form was last filled from: its edits are measured against that (useEdited.js, state §0.411)
    // A plan with no reminder of its own is drawn as 60: opened as that, so the box passed through is no change (state §0.446).
    const openPlan = (raw) => { const rec = { ...raw, renewalLeadDays: raw.renewalLeadDays ?? 60 }; delete unsure.current[rec.id]; setDraft(rec); setFrom(rec); setError(''); };
    const [busy,      setBusy]      = useState(false);
    const [error,     setError]     = useState('');
    // Text typed and not saved: the leave guards ask about it (state §0.411).
    const noteToGuard = useRecordGuard([[draft && from, useEdited(draft, from, { renewalLeadDays: 60 }), busy]]);   // none is drawn as 60
    // A create answered with the plan an earlier press made, standing otherwise now: said, until its Close (§0.291).
    const [saidPlan,  setSaidPlan]  = useState('');
    // A new record's bodies whose answer proved nothing, by its id (state §0.291): any may be the one stored.
    const unproven = useRef({});
    const keepSentNew = (body) => { if (body) (unproven.current[body.id] = unproven.current[body.id] || []).push(body); };
    // An edit sends only what was changed in its form, and again the fields of one whose answer proved nothing (state §0.446; guide
    // §18b157), as Vehicles & equipment does: a form opened before another member's change put the old price or terms back.
    const unsure = useRef({});
    const keepSentEdit = (id, sent) => { unsure.current[id] = [...new Set([...(unsure.current[id] || []), ...Object.keys(sent)])]; };

    const [seeding, setSeeding] = useState(false);
    const [seedMsg, setSeedMsg] = useState('');

    // Only an entry with an id of its own can be a plan's template (state §0.223: one without sent its text as the id).
    const templates = (settings?.dispatchJobTemplates || []).filter(t => t && t.id);
    const jobTypes  = (settings?.dispatchJobTypes || []).filter(t => t && t.id);

    const load = useCallback(async () => {
        setLoading(true); setLoadError('');
        try {
            const [pRes, cRes] = await Promise.all([
                dbFetch('/.netlify/functions/dispatch-service-plans'),
                dbFetch('/.netlify/functions/dispatch-customers'),
            ]);
            // dbFetch returns a Response and does not throw on 4xx/5xx. Reading
            // `.plans` off an error body falls through `|| []` and renders as
            // "no plans yet" — a failure indistinguishable from empty.
            // Each refusal in the server's words, with their ref (state §0.248, docs/design/refusal-sweep Part 11) — it
            // said the status alone; a page that was no JSON says "Its answer could not be read." (failureWords) — it
            // said "Unexpected token '<'".
            const bad = [['plans', pRes], ['customers', cRes]].filter(([, r]) => !r.ok);
            if (bad.length) {
                const said = await Promise.all(bad.map(async ([n, r]) => `${n}: ${(await readRefusal(r)).replace(/[.\s]+$/, '')}`));
                throw new Error(`${said.join('; ')}.`);
            }
            const [pJson, cJson] = await Promise.all([pRes.json(), cRes.json()]);
            setPlans(pJson.plans || []);
            setCustomers(cJson.customers || []);
        } catch (err) {
            setLoadError(`Service plans did not load — ${failureWords(err)}`);
        }
        setLoading(false);
    }, []);

    useEffect(() => { load(); }, [load]);

    // Per-record saves, so there is no unsaved-changes state. Clear the shared flag
    // rather than inheriting a stale `true` from a previously open panel.
    useEffect(() => {
        if (setSettingsDirty) setSettingsDirty(false);
        return () => { if (setSettingsDirty) setSettingsDirty(false); };
    }, [setSettingsDirty]);

    const holdersOf = (planId) => customers.filter(c => c.servicePlanId === planId).length;

    // Customers still carrying only the legacy `serviceAgreement` string.
    const legacyTiers = [...new Set(customers
        .filter(c => !c.servicePlanId && c.serviceAgreement && c.serviceAgreement !== 'none')
        .map(c => String(c.serviceAgreement).trim()))].sort();

    const save = async () => {
        if (!draft) return;
        if (!(draft.name || '').trim()) { setError('Plan name is required.'); return; }
        if (draft.cadence === 'custom' && !draft.intervalDays) { setError('A custom cadence needs an interval in days.'); return; }
        setBusy(true); setError(''); setSaidPlan('');
        let sentNew = null, sentEdit = null;
        try {
            const body = { ...draft, name: draft.name.trim() };
            delete body._isNew;
            if (draft._isNew) sentNew = body;
            else sentEdit = techChanges(body, from, unsure.current[draft.id]);
            // A cadence and its days are one choice: either changed, both go.
            if (sentEdit && ('cadence' in sentEdit || 'intervalDays' in sentEdit)) Object.assign(sentEdit, { cadence: body.cadence, intervalDays: body.intervalDays });
            const url = draft._isNew
                ? '/.netlify/functions/dispatch-service-plans'
                : '/.netlify/functions/dispatch-service-plans?id=' + encodeURIComponent(draft.id);
            const res = await dbFetch(url, {
                method: draft._isNew ? 'POST' : 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(sentEdit || body),
            });
            // The ok check first, the house words; a 403 the role's sentence (state §0.248, Q13) — it said "HTTP N".
            // The role's sentence only for the server's own 403 (state §0.264, the unknown-save rule, Part 5).
            if (!res.ok) {
                const r = await writeRefusalOf(res, 'Your role cannot change service plans.');
                const held = sentNew ? heldCreate(res.status, r.body, 'plan', draft.id) : null;
                if (!held) throw refusalError(r.words, r.heard);
                // An earlier press of this create landed (state §0.291): what was changed since is an edit of it, to save.
                const bodies = unproven.current[draft.id] || [];
                // The interval as the server stores it: a named cadence's own days, whatever was typed under Custom before it.
                const asStored = (b) => ({ ...b, intervalDays: b.cadence === 'custom' ? b.intervalDays : CADENCES.find(c => c.id === b.cadence)?.days ?? null });
                const shown = overStored(asStored(body), held, bodies.map(asStored));
                delete unproven.current[draft.id];
                setPlans(prev => [...prev.filter(x => x.id !== held.id), held]);   // shown though the read after it fails
                await load();
                if (shown.mine.length) { setFrom(held); setDraft(d => (d && d.id === held.id ? overStored(asStored({ ...d, name: (d.name || '').trim() }), held, bodies.map(asStored)).draft : d)); setError(keptSaid('The plan')); setBusy(false); return; }
                if (shown.differs) setSaidPlan(alreadySaid('The plan', 'created'));
                setDraft(null); setBusy(false); return;
            }
            delete unproven.current[draft.id];
            await load();
            setDraft(null);
        // An answer that proves nothing may have saved it: said so, the draft kept with its id — a press again is answered
        // with the plan it made (state §0.264, the unknown-save rule, Part 5; §0.291).
        } catch (err) { if (unknownOf(err)) { keepSentNew(sentNew); if (sentEdit) keepSentEdit(draft.id, sentEdit); } noteToGuard(unknownOf(err) ? 'unknown' : true, from); setError(thrownSaid(err, 'The plan', 'saved')); }
        setBusy(false);
    };

    const remove = () => {
        if (!draft || draft._isNew || busy) return;
        showConfirm(`Delete the plan "${from.name}"? This cannot be undone.`, sendDelete);
    };
    const sendDelete = async () => {
        setBusy(true); setError('');
        try {
            const res = await dbFetch('/.netlify/functions/dispatch-service-plans?id=' + encodeURIComponent(draft.id), { method: 'DELETE' });
            // 409 carries the real reason (what still names the plan) — surfacing
            // "HTTP 409" instead would hide the one thing the admin needs to know. The ok check first, the server's
            // words with their ref (state §0.248, Part 11); a 403 the role's sentence (Q13).
            if (!res.ok) { const r = await writeRefusalOf(res, 'Your role cannot delete service plans.'); throw refusalError(r.words, r.heard); }
            await load();
            setDraft(null); noteToGuard('deleted');
        } catch (err) { noteToGuard(unknownOf(err) ? 'delete-unknown' : 'delete-refused'); setError(thrownSaid(err, 'The plan', 'deleted')); }   // maybe (state §0.264, the unknown-save rule, Part 5)
        setBusy(false);
    };

    // Creates a plan for each legacy label no plan of this org stands for — by its name, case and spaces aside, or the id
    // the button gave it before (state §0.223 — Q12, JD1; legacyPlansToCreate) — read from the server at the press, so a
    // plan made since in another tab counts. Each gets a random id, as "+ New plan" does: the old id, made from the label,
    // was global — a re-press overwrote every seeded plan's terms, and another org's seed of the label refused this one's.
    // It does NOT assign customers — that stays a deliberate per-customer choice.
    const seedFromLegacy = async () => {
        setSeeding(true); setSeedMsg('');
        const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
        let todo;
        try {
            const res = await dbFetch('/.netlify/functions/dispatch-service-plans');
            // The ok check first, the house words (state §0.248, Part 11): the server's with their ref — it said "HTTP N".
            if (!res.ok) {
                const why = await readRefusal(res);
                if (!stillOrg(askedOrg)) return;
                throw new Error(why);
            }
            const data = await res.json().catch(() => null);
            if (!stillOrg(askedOrg)) return;
            // Fails closed (the review, 2 Nov): an answer that is no list of plans is no "this org has none" — read so, every
            // label would get a second plan beside the one it has.
            if (!data || !Array.isArray(data.plans)) throw new Error('the answer held no list of plans');
            todo = legacyPlansToCreate(legacyTiers, data.plans);
        } catch (err) {
            if (!stillOrg(askedOrg)) return;   // a failure after an org switch says nothing (state §0.175)
            setSeedMsg(`Nothing created — the plans could not be read: ${failureWords(err)}`); setSeeding(false); return;
        }
        // A row the server refused failed; a row whose answer proved nothing may have been created, said apart (state §0.264,
        // the unknown-save rule, Part 5; guide §18b134 rule 11) — a press again re-reads the plans by name first.
        let ok = 0; const failed = []; const maybe = [];
        for (const { tier, name } of todo.create) {
            if (!stillOrg(askedOrg)) return;   // the next POST would carry the new org's token
            const row = {
                id:      'plan_' + crypto.randomUUID(),
                name,
                cadence: 'annual',
                description: `Created from the legacy "${tier}" service agreement. Review the cadence and terms.`,
                active:  true,
            };
            try {
                const res = await dbFetch('/.netlify/functions/dispatch-service-plans', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row) });
                if (!res.ok) { const r = await writeRefusalOf(res); throw refusalError(r.words, r.heard); }   // the ok check first, the house words (state §0.248)
                ok++;
            } catch (err) { (unknownOf(err) ? maybe : failed).push(`${tier}: ${failureWords(err)}`); }
        }
        if (!stillOrg(askedOrg)) return;
        await load();
        const had = todo.existing ? ` ${todo.existing} already had one — left as ${todo.existing === 1 ? 'it was' : 'they were'}.` : '';
        const maybeWords = maybe.length ? ` ${maybeSaid(`${maybe.length} plan${maybe.length === 1 ? '' : 's'}`, 'created', maybe.join('; '), maybe.length > 1)}` : '';
        setSeedMsg(failed.length || maybe.length
            // The failed list ends with one full stop before a may-have sentence (§0.264) — never "…required 2 plans may have…".
            ? `Created ${ok}.${had}${failed.length ? ` ${failed.length} failed — ${failed.join('; ').replace(/\.+$/, '')}${maybe.length ? '.' : ''}` : ''}${maybeWords}`
            : `Created ${ok} plan${ok === 1 ? '' : 's'}.${had} Assign customers to them from Dispatch → Customers.`);
        setSeeding(false);
    };
    // The labels still needing a plan, as the screen holds the plans now — the button's count.
    const legacyToCreate = legacyPlansToCreate(legacyTiers, plans).create.length;

    return (
        <CategoryDetailChrome error={loadError && plans.length ? `${loadError} What is below is from the last time it was read.` : loadError} crumb="Service plans" category="Dispatch" title="Service plans"
            subtitle="Maintenance and service agreements — what is covered, how often visits fall due, and on what terms. Customers are assigned a plan from Dispatch → Customers."
            onBack={onBack}
            rightActions={<button onClick={load} disabled={loading} style={btnGhost}>{loading ? 'Loading…' : 'Refresh'}</button>}>

            {legacyTiers.length > 0 && (
                <CSectionCard title="Legacy service agreements"
                    desc="Before plans existed, coverage was a text label on the customer. These labels are still in use and are not attached to any plan.">
                    <div style={{ fontSize: 12.5, fontFamily: T.sans, color: T.inkMid, lineHeight: 1.6 }}>
                        Found on customers: <strong style={{ color: T.ink }}>{legacyTiers.map(labelise).join(', ')}</strong>.
                        Creating a plan per label gives you somewhere to assign them; the labels themselves are left alone,
                        and a label this organization already has a plan of that name for is skipped. Customers are <strong style={{ color: T.ink }}>not</strong> reassigned
                        automatically — that stays a per-customer decision.
                    </div>
                    <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 12 }}>
                        <button onClick={seedFromLegacy} disabled={seeding || legacyToCreate === 0} style={{ ...btnPrimary, opacity: seeding || legacyToCreate === 0 ? 0.6 : 1 }}>
                            {seeding ? 'Creating…' : legacyToCreate === 0 ? 'Each label has a plan' : `Create ${legacyToCreate} plan${legacyToCreate === 1 ? '' : 's'}`}
                        </button>
                        {seedMsg && <span style={{ fontSize: 12, fontFamily: T.sans, color: T.inkMid }}>{seedMsg}</span>}
                    </div>
                </CSectionCard>
            )}

            <CSectionCard title="Plans" desc="A plan defines coverage and cadence. Staffing comes from the linked job template.">
                <SPTable columns={[
                    { key: 'name',    label: 'Plan',      w: '1.6fr' },
                    { key: 'cadence', label: 'Cadence',   w: '120px' },
                    { key: 'visits',  label: 'Visits/yr', w: '90px' },
                    { key: 'lead',    label: 'Surfaces',  w: '100px' },
                    { key: 'tmpl',    label: 'Visit template', w: '1.2fr' },
                    { key: 'price',   label: 'Price',     w: '110px' },
                    { key: 'holders', label: 'Customers', w: '100px' },
                    { key: 'status',  label: 'Status',    w: '90px' },
                ]} rows={plans.map(p => ({
                    name:    <span style={{ fontWeight: 600, color: T.info, cursor: 'pointer', textDecoration: 'underline',
                                 textDecorationStyle: 'dotted', textUnderlineOffset: 3 }}
                                 onClick={() => { if (busy) return; openPlan({ ...p }); }}>{p.name}</span>,
                    cadence: <span style={{ fontSize: 12, color: T.inkMid }}>{cadenceLabel(p.cadence)}</span>,
                    visits:  <span style={{ fontSize: 12, color: T.inkMuted, fontFamily: 'ui-monospace,Menlo,monospace' }}>{p.visitsPerYear ?? '—'}</span>,
                    lead:    <span style={{ fontSize: 12, color: T.inkMid }} title={p.anchorMode === 'rolling' ? 'Rolling from last completed visit' : 'Fixed contract grid'}>
                                 {(p.leadDays ?? 14)}d early{p.anchorMode === 'rolling' ? ' · rolling' : ''} · renew {(p.renewalLeadDays ?? 60)}d out
                             </span>,
                    tmpl:    <span style={{ fontSize: 12, color: T.inkMid }}>
                                 {p.visitTemplateId
                                     ? templates.filter(t => t.id === p.visitTemplateId).map(templateWords)[0] ?? HELD_TEMPLATE
                                     : '—'}
                             </span>,
                    price:   <span style={{ fontSize: 12, color: T.inkMid, fontFamily: 'ui-monospace,Menlo,monospace' }}>
                                 {p.price != null ? `${p.price} / ${labelise(p.billingPeriod || 'annual')}` : '—'}
                             </span>,
                    holders: <span style={{ fontSize: 12, color: T.inkMuted, fontFamily: 'ui-monospace,Menlo,monospace' }}>{holdersOf(p.id)}</span>,
                    status:  <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 3, fontWeight: 600,
                                 background: p.active === false ? `${T.inkMuted}14` : `${T.ok}14`,
                                 color: p.active === false ? T.inkMuted : T.ok }}>{p.active === false ? 'Inactive' : 'Active'}</span>,
                }))}/>
                {/* Only over a read that landed (§0.248, the pane check): never "none" under "Service plans did not load". */}
                {plans.length === 0 && !loading && !loadError && (
                    <div style={{ padding: '14px 2px', fontSize: 12.5, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>
                        No service plans yet.
                    </div>
                )}

                {saidPlan && (
                    <div role="status" style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginTop: 12, padding: '8px 12px', background: T.surface2,
                        border: `1px solid ${T.border}`, borderRadius: 4, fontSize: 12, fontFamily: T.sans, color: T.ink }}>
                        <span style={{ flex: 1, minWidth: 0 }}>{saidPlan}</span>
                        <button onClick={() => setSaidPlan('')}
                            style={{ fontSize: 11, color: T.inkMid, background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, fontFamily: T.sans, padding: 0 }}>
                            Close
                        </button>
                    </div>
                )}
                {draft ? (
                    <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${T.border}` }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: T.ink, marginBottom: 12, fontFamily: T.sans }}>
                            {draft._isNew ? 'New service plan' : draft.name}
                        </div>
                        <Held saving={busy}><PlanForm draft={draft} templates={templates} jobTypes={jobTypes}
                            holders={draft._isNew ? 0 : holdersOf(draft.id)} busy={busy} error={error}
                            set={(k, v) => setDraft(d => ({ ...d, [k]: v }))}
                            onSave={save} onDelete={remove}
                            onCancel={() => { if (busy) return; setDraft(null); setError(''); }}/></Held>
                    </div>
                ) : (
                    <button onClick={() => { openPlan({ id: 'plan_' + crypto.randomUUID(), _isNew: true, name: '', cadence: 'annual', active: true, coveredJobTypes: [], leadDays: 14, renewalLeadDays: 60, anchorMode: 'fixed', description: null, visitTemplateId: null, includedHours: null, responseHours: null, price: null, billingPeriod: 'annual', discountPercent: null }); }}
                        style={{ ...btnGhost, marginTop: 12, color: T.ink }}>+ New plan</button>
                )}
            </CSectionCard>
        </CategoryDetailChrome>
    );
};

export default DispatchServicePlansDetail;
