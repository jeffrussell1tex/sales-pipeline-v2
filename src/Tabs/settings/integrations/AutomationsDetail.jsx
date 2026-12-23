// settings/integrations/AutomationsDetail.jsx
import React, { useState, useEffect } from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { dbFetch, requestOrg, stillOrg } from '../../../utils/storage';
import { readRefusal, failureWords, maybeSaid, writeRefusalOf, refusalError, unknownOf, thrownSaid } from '../../../utils/refusalWords.js';
import { T } from '../shared/tokens.js';
import AnchoredMenu from '../../../components/ui/AnchoredMenu.jsx';
import HeldSelect from '../../../components/ui/HeldSelect.jsx';
import { heldShown, heldWords as heldLabel } from '../../../utils/heldWords.js';   // the modal's own `heldWords` is a create's
import { IntCrumb, IntTitle, IntBtn, IntModal, IntModalHeader, IntModalFooter, useRowMenu } from './shared.jsx';
import { useApp } from '../../../AppContext';
// The trigger vocabulary, the fields each event carries and the merge-field
// keys are the engine's own (state §0.124): a trigger offered here is one the
// engine fires, and a condition names a field the event actually has.
import { AUTOMATION_TRIGGERS, TRIGGER_GROUPS, HOURLY_TRIGGERS, UPDATABLE_FIELD_OPTIONS, conditionFields, triggerOf, assigneeOptions, assigneeParams } from '../../../utils/automationEvents.js';
// The operators the engine reads, and a condition it cannot run as shown (state §0.327): drawn as itself, the save refused.
import { CONDITION_OPERATORS, TASK_PRIORITIES, heldFieldLabel, conditionRefusal, conditionsRefused } from '../../../utils/automationEvents.js';
import { updateFieldPatch, updateFieldsRefused, conditionOffers, operatorsFor, ruleEditBody, ownRuleWrite } from '../../../utils/automationEvents.js';
// What a value is picked from, and what the review says of a rule (state §0.429).
import { ruleListsOf, conditionPicks, conditionWords, stageMatchWords, updatePicks, updateWords, blankToWords, assigneeWords, withOperator } from '../../../utils/ruleChoices.js';
// A send_email's To is sent as typed (state §0.343): one holding a merge field, or not one address, is refused at Save, as
// the server refuses it; a run's words drawn a line each — whom a mail was for by kind.
import { mailTosRefused, runLines, runStatusShown, runStatusWords } from '../../../utils/automationEvents.js';
// A rule's webhook (state §0.346): one per rule, its address the one rule's (checkDestination), refused at Save as the
// server refuses it; a held address the rule refuses said beside the box — the engine does not post to it.
import { webhookUrlsRefused, webhookAddressWords } from '../../../utils/automationEvents.js';
import { COLUMN_MAX } from '../../../utils/columnFit.js';

const ACTION_TYPES = [
    { value:'create_task',  label:'Create task',       icon:'✅' },
    { value:'send_email',   label:'Send email',        icon:'✉️' },
    { value:'webhook',      label:'Fire webhook',      icon:'⚡' },
    { value:'send_slack',   label:'Post to Slack',     icon:'💬' },
    { value:'update_field', label:'Update field',      icon:'✏️' },
];
// A rule edited through the API before §0.429 can hold a type the app does not run.
const NOT_AN_ACTION = 'not an action a rule runs';

const fmtRunAge = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    const m = Math.round((Date.now() - d) / 60000);
    if (m < 1)    return 'just now';
    if (m < 60)   return m + 'm ago';
    if (m < 1440) return Math.round(m/60) + 'h ago';
    return d.toLocaleDateString('en-US', { month:'short', day:'numeric' });
};

// Module scope: ActionEditor reads these, and it was hoisted out of the parent
// component without them — every `style={inp}` in it threw "inp is not defined"
// the moment an automation action rendered. Shared here so both components use
// one definition rather than two that can drift.
const inp = { padding:'7px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, color:T.ink, fontFamily:T.sans, outline:'none', background:T.surface, width:'100%', boxSizing:'border-box' };
const sel = { ...inp, appearance:'none', cursor:'pointer' };

// Module scope (§16). `fields` are the event's fields — the merge fields a
// title, notes, subject or body may name as {{key}}. `only` names the inputs they fill where an action has one they do
// not: a send_email's To is sent as typed (state §0.343).
const MergeHint = ({ fields, only }) => (
    <div style={{ fontSize:11, color:T.inkMuted, marginTop:8, lineHeight:1.5 }}>
        Merge fields{only ? ` (${only} only)` : ''}: {fields.map(f => <code key={f.key} style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:10.5, marginRight:6 }}>{'{{' + f.key + '}}'}</code>)}
    </div>
);

// What a send_email's To does (state §0.343; Jeff, 8 Dec: "Say To isn't merged"): sent as typed; a blank one is mailRecipient's rule.
const TO_HELP = "Sent as typed — merge fields are not filled in the To. Left blank: on a lead trigger, the lead's own email — never a web-form lead's (that send is skipped, and the run history says why); otherwise, or when the lead has no email, the record's owner.";

// What a webhook does and where it may post (state §0.346; Jeff, 9 Dec: "Check where it connects", "Error, say the status").
const HOOK_HELP = "Posts the event's record as JSON to this address when the rule runs — on a lead trigger, a web-form lead's too, marked from_web_form. One https:// address on the public internet — no user name or password in it, port 443 or 1024–65535; a private, local or reserved address is refused, at Save and before every post. Redirects are not followed. An answer outside 200–299, or none within 4 seconds, shows as an Error in the run history. One webhook per rule. The post is not signed; to verify where a post came from, use Settings → Webhooks.";

// A value picked from the org's own list; one the rule holds that is not on it is drawn as itself (state §0.429).
const PickValue = ({ picks, label, onPick }) => (
    <select aria-label={label} value={picks.value} onChange={e => onPick(e.target.value)} style={sel}>
        {picks.options.map(o => <option key={o.value} value={o.value} disabled={!!o.disabled}>{o.label}</option>)}
    </select>
);

// The value an Update field action sets, by its field: picked, a whole number, notes, or a line typed.
const UpdateValue = ({ params, lists, onChange }) => {
    const picks = updatePicks(params, lists);
    const value = params.value ?? '', typed = e => onChange(e.target.value);
    if (picks) return <PickValue picks={picks} label="Value to set" onPick={onChange}/>;
    // One typed before as "40%" is the number the engine reads it as.
    const read = params.field === 'probability' ? updateFieldPatch(params) : null;
    if (read) return <input aria-label="Value to set" type="number" min="0" max="100" step="1" value={read.ok ? read.value : value} onChange={typed} style={inp}/>;
    if (params.field === 'nextSteps') return <textarea aria-label="Value to set" value={value} onChange={typed} rows={2} style={{ ...inp, resize:'vertical' }}/>;
    return <input aria-label="Value to set" value={value} onChange={typed} disabled={!params.field} maxLength={COLUMN_MAX[`opportunities.${params.field}`]} style={inp}/>;
};

const ActionEditor = ({ action, idx, actions, setAction, setAssignee, delAction, fields, roster, heldActions, valueLists }) => {
    // The Assign-to select's value and options from the org's roster (§0.126).
    const assignee = action.type === 'create_task' ? assigneeOptions(roster, action.params) : null;
    return (
        <div style={{ background:T.surface2, border:`1px solid ${T.border}`, borderRadius:6, padding:'14px 16px', marginBottom:10 }}>
            <div style={{ display:'flex', gap:10, alignItems:'center', marginBottom:10 }}>
                <HeldSelect value={action.type} onChange={e => setAction(idx,'type',e.target.value)} style={{ ...sel, flex:1 }} held={NOT_AN_ACTION}>
                    {ACTION_TYPES.map(a => <option key={a.value} value={a.value}>{a.icon} {a.label}</option>)}
                </HeldSelect>
                {actions.length > 1 && <button onClick={() => delAction(idx)} style={{ background:'none', border:'none', color:T.danger, cursor:'pointer', fontSize:16, padding:0 }}>×</button>}
            </div>
            {action.type === 'create_task' && (
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                    <div><label style={{ display:'block', fontSize:10.5, fontWeight:600, color:T.inkMid, marginBottom:3 }}>Task title</label>
                        <input value={action.params.title||''} onChange={e => setAction(idx,'title',e.target.value)} placeholder="e.g. Follow up with {{account}}" style={inp}/></div>
                    <div><label style={{ display:'block', fontSize:10.5, fontWeight:600, color:T.inkMid, marginBottom:3 }}>Due in (days)</label>
                        <input type="number" min="0" value={action.params.dueOffsetDays??''} onChange={e => setAction(idx,'dueOffsetDays',e.target.value === '' ? '' : Number(e.target.value))} placeholder="No due date" style={inp}/></div>
                    <div><label style={{ display:'block', fontSize:10.5, fontWeight:600, color:T.inkMid, marginBottom:3 }}>Priority</label>
                        <select value={action.params.priority||'Medium'} onChange={e => setAction(idx,'priority',e.target.value)} style={sel}>
                            {TASK_PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
                            {action.params.priority && !TASK_PRIORITIES.includes(action.params.priority) && <option value={action.params.priority} disabled>{action.params.priority} (not a task priority — tasks are made Medium)</option>}</select></div>
                    <div><label style={{ display:'block', fontSize:10.5, fontWeight:600, color:T.inkMid, marginBottom:3 }}>Assign to</label>
                        <select value={assignee.value} onChange={e => setAssignee(idx, e.target.value)} style={sel}>
                            {assignee.options.map(o => <option key={o.value} value={o.value} disabled={!!o.disabled}>{o.label}</option>)}
                        </select></div>
                    <div style={{ gridColumn:'1 / -1' }}><label style={{ display:'block', fontSize:10.5, fontWeight:600, color:T.inkMid, marginBottom:3 }}>Notes (optional)</label>
                        <textarea value={action.params.notes||''} onChange={e => setAction(idx,'notes',e.target.value)} rows={2} placeholder="e.g. {{days_silent}} days without activity on {{opportunity_name}}" style={{ ...inp, resize:'vertical' }}/></div>
                    <div style={{ gridColumn:'1 / -1' }}><MergeHint fields={fields}/></div>
                </div>
            )}
            {action.type === 'send_email' && (
                <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                    <div><label style={{ display:'block', fontSize:10.5, fontWeight:600, color:T.inkMid, marginBottom:3 }}>To (email)</label>
                        <input type="email" value={action.params.to||''} onChange={e => setAction(idx,'to',e.target.value)} placeholder="one email address, or leave blank" style={inp}/>
                        <div style={{ fontSize:11, color:T.inkMuted, marginTop:4, lineHeight:1.5 }}>{TO_HELP}</div></div>
                    <div><label style={{ display:'block', fontSize:10.5, fontWeight:600, color:T.inkMid, marginBottom:3 }}>Subject</label>
                        <input value={action.params.subject||''} onChange={e => setAction(idx,'subject',e.target.value)} style={inp}/></div>
                    <div><label style={{ display:'block', fontSize:10.5, fontWeight:600, color:T.inkMid, marginBottom:3 }}>Body</label>
                        <textarea value={action.params.body||''} onChange={e => setAction(idx,'body',e.target.value)} rows={3} style={{ ...inp, resize:'vertical' }}/></div>
                    <MergeHint fields={fields} only="Subject and Body"/>
                </div>
            )}
            {action.type === 'send_slack' && (
                <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                    <div><label style={{ display:'block', fontSize:10.5, fontWeight:600, color:T.inkMid, marginBottom:3 }}>Message</label>
                        <textarea value={action.params.message||''} onChange={e => setAction(idx,'message',e.target.value)} rows={3} placeholder="e.g. {{sales_rep}}: {{opportunity_name}} moved to {{to_stage}}" style={{ ...inp, resize:'vertical' }}/></div>
                    <div style={{ fontSize:11, color:T.inkMuted }}>Posts to the workspace's Slack webhook (Settings → Connected apps → Slack). If Slack is not connected, the action is skipped and the run history says so.</div>
                    <MergeHint fields={fields}/>
                </div>
            )}
            {action.type === 'webhook' && (
                <div><label style={{ display:'block', fontSize:10.5, fontWeight:600, color:T.inkMid, marginBottom:3 }}>Endpoint URL</label>
                    <input value={action.params.url||''} onChange={e => setAction(idx,'url',e.target.value)} placeholder="https://hooks.example.com/..." style={{ ...inp, fontFamily:'ui-monospace,Menlo,monospace', fontSize:11.5 }}/>
                    {webhookAddressWords(action.params.url, heldActions) && <div style={{ fontSize:11, color:T.danger, marginTop:4, lineHeight:1.5 }}>{webhookAddressWords(action.params.url, heldActions)}</div>}
                    <div style={{ fontSize:11, color:T.inkMuted, marginTop:4, lineHeight:1.5 }}>{HOOK_HELP}</div></div>
            )}
            {action.type === 'update_field' && (
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:8 }}>
                    <div><label style={{ display:'block', fontSize:10.5, fontWeight:600, color:T.inkMid, marginBottom:3 }}>Entity</label>
                        <select value={action.params.entity||'opportunity'} onChange={e => setAction(idx,'entity',e.target.value)} style={sel}>
                            <option value="opportunity">Opportunity</option>
                            {(action.params.entity || 'opportunity') !== 'opportunity' && <option value={action.params.entity} disabled>{action.params.entity} (not a record a rule updates)</option>}
                        </select></div>
                    <div><label style={{ display:'block', fontSize:10.5, fontWeight:600, color:T.inkMid, marginBottom:3 }}>Field</label>
                        <select value={action.params.field||''} onChange={e => { setAction(idx,'field',e.target.value); setAction(idx,'value',''); }} style={sel}>
                            <option value="">Choose a field…</option>
                            {UPDATABLE_FIELD_OPTIONS.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
                            {action.params.field && !UPDATABLE_FIELD_OPTIONS.some(f => f.key === action.params.field) && <option value={action.params.field} disabled>{action.params.field} (not a field a rule sets)</option>}
                        </select></div>
                    <div><label style={{ display:'block', fontSize:10.5, fontWeight:600, color:T.inkMid, marginBottom:3 }}>Value</label>
                        <UpdateValue params={action.params} lists={valueLists} onChange={v => setAction(idx,'value',v)}/></div>
                </div>
            )}
        </div>
    );
};

// One modal for a new rule and for editing an existing one (`rule` set): the
// same four steps, seeded from the rule, saved through the endpoint's PUT — a
// rule could only be deleted and rebuilt before (Jeff, 13 Sep). Editing lets
// every step be opened directly; a new rule still walks them in order.
const AutomationModal = ({ rule, onClose, onSaved, heldWords = '', onHeld }) => {
    const editing = !!rule;
    const roster = useApp().settings?.users || [];
    const valueLists = ruleListsOf(useApp().settings);
    const [step,    setStep]    = React.useState(1); // 1=trigger 2=conditions 3=actions 4=review
    const [name,    setName]    = React.useState(rule?.name || '');
    const [trigger, setTrigger] = React.useState(rule?.triggerEvent || 'opportunity.stage_changed');
    const [conditions, setConds] = React.useState(Array.isArray(rule?.conditions) ? rule.conditions : []); // [{field,operator,value}]
    const [actions,    setActs]  = React.useState(rule ? (Array.isArray(rule.actions) ? rule.actions : []) : [{ type:'create_task', params:{ title:'', dueOffsetDays:1, priority:'Medium' } }]);
    const [saving,  setSaving]  = React.useState(false);
    const [error,   setError]   = React.useState('');
    // A new rule's Create held after an answer that proved nothing, with its words (state §0.264, the unknown-save rule,
    // Part 5): the rule's id is the server's, so a second press could make a second rule. Held by the panel
    // (state §0.266): a window opened again keeps it, with its words, until the panel is opened again and reads the list afresh.
    const [held,    setHeldHere] = React.useState(editing ? '' : heldWords);
    const setHeld = (words) => { setHeldHere(words); if (onHeld) onHeld(words); };
    // One close for Escape, the backdrop and × (state §0.232): a rule changed since it opened asks "Discard changes?";
    // nothing while it saves.
    const [opened] = React.useState(() => JSON.stringify([name, trigger, conditions, actions]));
    // The rule as this window holds it to be stored, and the edits sent on answers that proved nothing (state §0.429).
    const edits = React.useRef({ rule, sent: [] });
    const requestClose = useLocalLayer(true, { onClose, dirty: JSON.stringify([name, trigger, conditions, actions]) !== opened, busy: saving });

    const addCond = () => setConds(p => [...p, { field: conditionFields(trigger)[0]?.key || '', operator:'eq', value:'' }]);
    const delCond = (i) => setConds(p => p.filter((_,j) => j!==i));
    const setCond = (i, k, v) => setConds(p => p.map((c,j) => j===i ? {...c,[k]:v} : c));
    const setCondOperator = (i, operator) => setConds(p => p.map((c,j) => j===i ? withOperator(c, operator, valueLists) : c));
    // Another field's value and operator are not this one's (state §0.429).
    const setCondField = (i, field) => setConds(p => p.map((c,j) => j===i ? { ...c, field, value:'', operator: operatorsFor(field).some(o => o.value === c.operator) ? c.operator : 'eq' } : c));

    const addAction = () => setActs(p => [...p, { type:'create_task', params:{ title:'', dueOffsetDays:1, priority:'Medium' } }]);
    const delAction = (i) => setActs(p => p.filter((_,j) => j!==i));
    // Switching an action's type seeds the params its inputs SHOW — an input
    // that displays a default the rule never stored is a rule that does nothing
    // (the first update_field rule on dev saved params {} and skipped as
    // "unsupported entity"; the task's due days had the same gap).
    const defaultParams = (type) => type === 'create_task' ? { title:'', dueOffsetDays:1, priority:'Medium' }
        : type === 'update_field' ? { entity:'opportunity', field:'', value:'' }
        : type === 'send_slack' ? { message:'' }
        : {};
    const setAction = (i, k, v) => setActs(p => p.map((a,j) => j===i ? (k==='type' ? { type:v, params: defaultParams(v) } : {...a, params:{...a.params,[k]:v}}) : a));
    // The assignee stores both keys at once (id and name — §0.126).
    const setAssignee = (i, v) => setActs(p => p.map((a,j) => j===i ? { ...a, params:{ ...a.params, ...assigneeParams(v, roster) } } : a));

    const steps = ['Trigger','Conditions','Actions','Review'];

    const handleSave = async () => {
        if (held) return;
        if (!name.trim()) { setError('Name is required'); return; }
        // A condition the engine cannot run as shown (state §0.327 — Jeff, 3 Dec: "Show it, refuse save"): refused naming it,
        // on the Conditions step, until it is changed or removed.
        const badConditions = conditionsRefused(conditions, trigger);
        if (badConditions) { setError(badConditions.error); setStep(2); return; }
        if (actions.length === 0) { setError('Add at least one action'); return; }
        if (actions.some(a => a.type === 'update_field' && !a.params?.field)) { setError('Update field: choose the field to set'); return; }
        const unset = actions.filter(a => a.type === 'update_field').map(a => updateFieldPatch(a.params)).find(r => !r.ok && !r.tooLong);
        if (unset) { setError(`Update field: ${unset.reason}`); return; }   // the engine's rule, said before it is saved (state §0.300): it skipped the action at every run
        // A value longer than the deal's column, the server's rule (state §0.335): one the stored rule holds stands.
        const tooLong = updateFieldsRefused(actions, editing ? rule?.actions : []);
        if (tooLong) { setError(`Update field: ${tooLong.error}`); return; }
        // A To holding a merge field, or not one address (state §0.343; Jeff, 8 Dec: "Say To isn't merged", "Refuse at Save
        // too"): the server's rule, said on the Actions step, where the To is; one the stored rule holds stands.
        const mergedTo = mailTosRefused(actions, editing ? rule?.actions : []);
        if (mergedTo) { setError(mergedTo.error); setStep(3); return; }
        // One webhook per rule, its address named anew the one rule's (state §0.346): the server's rule, said on the Actions
        // step; one the stored rule holds stands — the engine refuses it at each run, said on the run.
        const badHook = webhookUrlsRefused(actions, editing ? rule?.actions : []);
        if (badHook) { setError(badHook.error); setStep(3); return; }
        if (actions.some(a => a.type === 'send_slack' && !a.params?.message?.trim())) { setError('Post to Slack: a message is required'); return; }
        // An edit sends what changed, and the rule as it opened: one changed since is refused, never undone (state §0.429).
        const now = { name: name.trim(), triggerEvent: trigger, conditions, actions };
        let body = editing ? ruleEditBody(edits.current.rule, now, edits.current.sent) : now;
        if (!body) { onClose(); return; }
        setSaving(true); setError('');
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        try {
            for (;;) {
                if (!stillOrg(askedOrg)) break;   // each pass a write of the org it was asked in
                const res  = await dbFetch('/.netlify/functions/automations', {
                    method: editing ? 'PUT' : 'POST',
                    body: JSON.stringify(body),
                });
                // The ok check first (§0.243): a refusal reads its words (else its status), the rule's answer is parsed as
                // sent — then the org is checked, after every read, before anything is done.
                // Only the server's own refusal is "not" (state §0.264, the unknown-save rule, Part 5). A landed answer that
                // cannot be read is landed: an edit keeps the copy sent; a new rule, with no id to show, holds Create.
                const r    = res.ok ? null : await writeRefusalOf(res);
                const data = res.ok ? await res.json().catch(() => null) : null;
                if (!stillOrg(askedOrg)) return;
                const stored = r?.body?.code === 'stale' ? r.body.automation : null;
                // Changed only by this window's own earlier press, whose answer was lost: the edit goes on from there, once.
                if (stored && ownRuleWrite(edits.current.rule, edits.current.sent, stored)) {
                    edits.current = { rule: stored, sent: [] };
                    body = ruleEditBody(stored, now) || body;
                    continue;
                }
                // Changed by someone else since: the list behind shows it as it is now, the window keeps what was typed.
                if (stored && onSaved) onSaved(stored);
                if (r) throw refusalError(r.words, r.heard);
                const saved = data && data.automation;
                if (!saved && !editing) { setHeld('The automation was created, but its answer could not be read — reload the page to see it.'); return; }
                if (onSaved) onSaved(saved || { ...rule, name: name.trim(), triggerEvent: trigger, conditions, actions });
                onClose();
                return;
            }
        } catch(e) {
            // An answer that proves nothing may have saved the rule: said so, the modal kept with its steps; a new rule's
            // Create held (state §0.264, Part 5). An edit pressed again sends the same rule by id.
            const words = thrownSaid(e, 'The automation', editing ? 'saved' : 'created');
            if (unknownOf(e) && editing) edits.current.sent.push(body);
            if (unknownOf(e) && !editing) setHeld(words); else setError(words);
        } finally {
            setSaving(false);
        }
    };

    return (
        <IntModal width={680} onClose={requestClose}>
            <IntModalHeader onClose={requestClose} title={editing ? 'Edit automation' : 'New automation'} sub={editing ? `Changes apply to the next event; ${rule.runCount || 0} past run${(rule.runCount || 0) === 1 ? '' : 's'} stay as logged.` : 'Define a trigger, optional conditions, and what actions to run.'}/>
            {/* Stepper */}
            <div style={{ display:'flex', borderBottom:`1px solid ${T.border}`, padding:'0 22px', flexShrink:0 }}>
                {steps.map((s,i) => { const n=i+1, active=step===n, done=step>n; return (
                    <div key={s} onClick={() => (done || editing) && setStep(n)}
                        style={{ display:'flex', alignItems:'center', gap:7, padding:'10px 14px 10px 0', fontSize:12, fontWeight:600, cursor:(done || editing)?'pointer':'default',
                            color:active?T.ink:done?T.ok:T.inkMuted, borderBottom:active?`2px solid ${T.goldInk}`:'2px solid transparent' }}>
                        <span style={{ width:19, height:19, borderRadius:'50%', border:`1.5px solid ${active?T.goldInk:done?T.ok:T.border}`,
                            display:'inline-flex', alignItems:'center', justifyContent:'center', fontSize:10,
                            background:done?T.ok:'transparent', color:done?'#fff':active?T.goldInk:T.inkMuted }}>
                            {done?'✓':n}
                        </span>{s}
                    </div>
                );})}
            </div>
            <div style={{ flex:1, overflowY:'auto', padding:'18px 22px' }}>
                {/* Step 1: Trigger */}
                {step === 1 && (<>
                    <div style={{ marginBottom:14 }}>
                        <label style={{ display:'block', fontSize:11, fontWeight:600, color:T.inkMid, marginBottom:4 }}>Automation name</label>
                        <input maxLength={COLUMN_MAX['automations.name']} value={name} onChange={e=>{setName(e.target.value);setError('');}} placeholder="e.g. New lead → create follow-up task" style={inp} autoFocus/>
                    </div>
                    <div style={{ fontSize:11, fontWeight:600, color:T.inkMid, marginBottom:10 }}>Trigger event</div>
                    {TRIGGER_GROUPS.map(group => (
                        <div key={group} style={{ marginBottom:14 }}>
                            <div style={{ fontSize:10, fontWeight:700, color:T.inkMuted, letterSpacing:0.6, textTransform:'uppercase', marginBottom:6, fontFamily:T.sans }}>{group}</div>
                            {group === 'Leads' && (
                                <div style={{ fontSize:11.5, color:T.inkMid, marginBottom:8 }}>Lead created runs for a lead added in the app or by the web form. Imported leads run no automations and no webhooks. Lead converted fires on a lead's first conversion only — converting it again runs nothing.</div>
                            )}
                            {group === 'Tasks' && (
                                <div style={{ fontSize:11.5, color:T.inkMid, marginBottom:8 }}>Task completed fires the moment a task is ticked. Task overdue is checked every 15 minutes: a rule fires once per task per week, at the assignee's alert hour, for an open task whose due date has passed.</div>
                            )}
                            {group === 'Deal health' && (
                                <div style={{ fontSize:11.5, color:T.inkMid, marginBottom:8 }}>Checked every 15 minutes. A rule fires once per deal per signal per week, at the deal rep's alert hour — the same moment the signal is emailed and posted.</div>
                            )}
                            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:8 }}>
                                {AUTOMATION_TRIGGERS.filter(e => e.group===group).map(ev => (
                                    <div key={ev.value} onClick={() => setTrigger(ev.value)}
                                        style={{ padding:'10px 14px', border:`1.5px solid ${trigger===ev.value?T.goldInk:T.border}`,
                                            borderRadius:6, cursor:'pointer', background:trigger===ev.value?'rgba(200,185,154,0.10)':T.surface,
                                            display:'flex', alignItems:'center', gap:8 }}>
                                        <span style={{ width:8, height:8, borderRadius:'50%', background:trigger===ev.value?T.goldInk:T.border, flexShrink:0 }}/>
                                        <div>
                                            <div style={{ fontSize:12.5, fontWeight:600, color:T.ink }}>{ev.label}</div>
                                            <div style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:10, color:T.inkMuted }}>{ev.value}</div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </>)}
                {/* Step 2: Conditions */}
                {step === 2 && (<>
                    <div style={{ fontSize:13, fontWeight:600, color:T.ink, marginBottom:4 }}>Conditions <span style={{ fontSize:12, fontWeight:400, color:T.inkMuted }}>(optional — all must match)</span></div>
                    <div style={{ fontSize:12, color:T.inkMid, marginBottom:14 }}>Leave empty to run on every <code style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:11 }}>{trigger}</code> event.</div>
                    {conditions.map((c,i) => (
                        <React.Fragment key={i}>
                        <div style={{ display:'grid', gridTemplateColumns:'1fr 160px 1fr 28px', gap:8, marginBottom:8, alignItems:'center' }}>
                            <select aria-label={`Condition ${i + 1} field`} value={c.field ?? ''} onChange={e => setCondField(i, e.target.value)} style={sel}>
                                {conditionOffers(trigger).map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
                                {!conditionOffers(trigger).some(f => f.key === c.field) && <option value={String(c.field ?? '')} disabled>{heldFieldLabel(c.field, trigger)}</option>}
                            </select>
                            <select aria-label={`Condition ${i + 1} operator`} value={c.operator ?? ''} onChange={e => setCondOperator(i, e.target.value)} style={sel}>
                                {operatorsFor(c.field).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                {!operatorsFor(c.field).some(o => o.value === c.operator) && <option value={String(c.operator ?? '')} disabled>{String(c.operator ?? '') || 'None'} ({CONDITION_OPERATORS.some(o => o.value === c.operator) ? 'not for this field' : 'not an operator'})</option>}
                            </select>
                            {conditionPicks(c, valueLists)
                                ? <PickValue picks={conditionPicks(c, valueLists)} label={`Condition ${i + 1} value`} onPick={v => setCond(i,'value',v)}/>
                                : <input aria-label={`Condition ${i + 1} value`} value={c.operator==='exists' ? '' : c.value ?? ''} onChange={e => setCond(i,'value',e.target.value)} placeholder={c.operator==='exists' ? '' : 'Value'} style={inp} disabled={c.operator==='exists'}/>}
                            <button onClick={() => delCond(i)} style={{ background:'none', border:'none', color:T.danger, cursor:'pointer', fontSize:18, padding:0 }}>×</button>
                        </div>
                        {stageMatchWords(c, valueLists) && <div style={{ fontSize:11, color:T.inkMuted, margin:'-2px 0 8px' }}>{stageMatchWords(c, valueLists)}</div>}
                        </React.Fragment>
                    ))}
                    <button onClick={addCond} style={{ fontSize:12.5, fontWeight:600, color:T.info, background:'none', border:`1px dashed ${T.border}`, borderRadius:T.r, padding:'7px 14px', cursor:'pointer', fontFamily:T.sans, width:'100%', marginTop:4 }}>
                        + Add condition
                    </button>
                </>)}
                {/* Step 3: Actions */}
                {step === 3 && (<>
                    <div style={{ fontSize:13, fontWeight:600, color:T.ink, marginBottom:12 }}>Actions <span style={{ fontSize:12, fontWeight:400, color:T.inkMuted }}>(run in order)</span></div>
                    {actions.map((a,i) => <ActionEditor key={i} action={a} idx={i} actions={actions} setAction={setAction} delAction={delAction} setAssignee={setAssignee} roster={roster} fields={conditionFields(trigger)} heldActions={editing ? rule?.actions : []} valueLists={valueLists}/>)}
                    <button onClick={addAction} style={{ fontSize:12.5, fontWeight:600, color:T.info, background:'none', border:`1px dashed ${T.border}`, borderRadius:T.r, padding:'7px 14px', cursor:'pointer', fontFamily:T.sans, width:'100%' }}>
                        + Add action
                    </button>
                </>)}
                {/* Step 4: Review */}
                {step === 4 && (<>
                    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
                        <div style={{ background:T.surface2, borderRadius:6, padding:'14px 18px' }}>
                            <div style={{ fontSize:10.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.6, textTransform:'uppercase', marginBottom:8 }}>Automation</div>
                            <div style={{ fontSize:15, fontWeight:700, color:T.ink }}>{name || <span style={{ color:T.inkMuted, fontStyle:'italic' }}>Untitled</span>}</div>
                        </div>
                        <div style={{ background:T.surface2, borderRadius:6, padding:'14px 18px' }}>
                            <div style={{ fontSize:10.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.6, textTransform:'uppercase', marginBottom:8 }}>Trigger</div>
                            <div style={{ fontSize:13, fontWeight:600, color:T.ink }}>{triggerOf(trigger)?.label || trigger}{HOURLY_TRIGGERS.includes(trigger) ? ' · checked every 15 minutes' : ''}</div>
                            <span style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:11, color:T.info }}>{trigger}</span>
                        </div>
                        {conditions.length > 0 && (
                            <div style={{ background:T.surface2, borderRadius:6, padding:'14px 18px' }}>
                                <div style={{ fontSize:10.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.6, textTransform:'uppercase', marginBottom:8 }}>Conditions</div>
                                {conditions.map((c,i) => (
                                    <div key={i} style={{ fontSize:12.5, color:T.ink, marginBottom:4 }}>
                                        {conditionWords(c, valueLists)}
                                        {conditionRefusal(c, trigger) && <span style={{ color:T.danger, fontFamily:T.sans }}> — {conditionRefusal(c, trigger)}</span>}
                                    </div>
                                ))}
                            </div>
                        )}
                        <div style={{ background:T.surface2, borderRadius:6, padding:'14px 18px' }}>
                            <div style={{ fontSize:10.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.6, textTransform:'uppercase', marginBottom:8 }}>Actions ({actions.length})</div>
                            {actions.map((a,i) => (
                                <div key={i} style={{ display:'flex', alignItems:'center', gap:8, marginBottom:6 }}>
                                    <span style={{ fontSize:12, width:16, textAlign:'center' }}>{ACTION_TYPES.find(t=>t.value===a.type)?.icon||'⚡'}</span>
                                    <span style={{ fontSize:12.5, color:T.ink, fontWeight:600 }}>{ACTION_TYPES.find(t=>t.value===a.type)?.label ?? heldLabel(heldShown(a.type), NOT_AN_ACTION)}</span>
                                    {a.type==='create_task' && a.params?.title && <span style={{ fontSize:12, color:T.inkMuted }}>— "{a.params.title}"</span>}
                                    {a.type==='create_task' && <span style={{ fontSize:12, color:T.inkMuted }}>→ {assigneeWords(a.params, valueLists)}</span>}
                                    {a.type==='send_email'  && <span style={{ fontSize:12, color:T.inkMuted }}>→ {a.params?.to?.trim() || blankToWords(trigger)}</span>}
                                    {a.type==='webhook'     && a.params?.url   && <span style={{ fontSize:11, color:T.inkMuted, fontFamily:'ui-monospace,Menlo,monospace' }}>{a.params.url}</span>}
                                    {a.type==='send_slack'  && a.params?.message && <span style={{ fontSize:12, color:T.inkMuted }}>→ Slack: "{a.params.message}"</span>}
                                    {a.type==='update_field' && <span style={{ fontSize:12, color:a.params?.field ? T.inkMuted : T.danger }}>{a.params?.field ? `— ${updateWords(a.params, valueLists)}` : '— no field chosen'}</span>}
                                </div>
                            ))}
                        </div>
                    </div>
                </>)}
                {/* The message renders on WHICHEVER step raised it. It sat inside step 4
                    alone, so "Name is required" on step 1 was invisible and Next looked
                    dead (Jeff, 14 Sep: "I can't move a new automation from trigger stage
                    to conditions"). */}
                {(error || held) && <div style={{ marginTop:12, padding:'8px 12px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, fontSize:12, color:T.danger }}>{error || held}</div>}
            </div>
            <IntModalFooter>
                {step > 1 && <IntBtn label="← Back" onClick={() => setStep(s=>s-1)}/>}
                <div style={{ flex:1 }}/>
                {step < 4
                    ? <IntBtn label="Next →" primary onClick={() => { if(step===1&&!name.trim()){setError('Name is required');return;} setError(''); setStep(s=>s+1); }}/>
                    : <IntBtn label={saving?'Saving…':editing?'Save changes':'Create automation'} primary onClick={handleSave} disabled={saving || !!held}/>
                }
            </IntModalFooter>
        </IntModal>
    );
};

// The run row stores the record's ID (`triggeredBy`); the name is looked up in
// the lists the app already holds, by the trigger's entity (Jeff, 13 Sep: "fix
// the opp names in the run history"). A record since deleted, or one outside
// the caller's view, falls back to the id — never blank.
const recordName = (run, lists) => {
    const id = run?.triggeredBy;
    if (!id) return null;
    const ev = String(run.triggerEvent || '');
    if (ev.startsWith('opportunity.')) { const o = (lists?.opportunities || []).find(x => x.id === id); return o ? (o.opportunityName || o.account || id) : id; }
    if (ev.startsWith('lead.'))        { const l = (lists?.leads || []).find(x => x.id === id);         return l ? ([l.firstName, l.lastName].filter(Boolean).join(' ') || l.company || id) : id; }
    if (ev.startsWith('task.'))        { const t = (lists?.tasks || []).find(x => x.id === id);         return t ? (t.title || id) : id; }
    return id;
};

export const AutomationsDetail = ({ onBack }) => {
    const [automationList, setAutomationList] = React.useState([]);
    const [loading,        setLoading]        = React.useState(true);
    const [error,          setError]          = React.useState(null);
    const [showModal,      setShowModal]      = React.useState(false);
    // A new rule's Create held in its window, and why — kept here so the window opened again stays held (state §0.266).
    const [createHeld,     setCreateHeld]     = React.useState('');
    const [editingRule,    setEditingRule]    = React.useState(null); // the rule the modal edits; null = a new one
    const { activeMenu, setActiveMenu, menuAt, toggleMenu } = useRowMenu();
    const lists = useApp(); // opportunities / leads / tasks — to name a run's record
    const [runsFor,        setRunsFor]        = React.useState(null); // { rule, runs }
    // Escape closes the run history, as its × and backdrop do (state §0.232).
    useLocalLayer(!!runsFor, { onClose: () => setRunsFor(null) });
    const [runsLoading,    setRunsLoading]    = React.useState(false);
    const [filter,         setFilter]         = React.useState('All');

    // A list that could not be read is no "0 rules · 0 active" or "No automations yet" (state §0.247,
    // docs/design/refusal-sweep Part 9): its counts read "—" until a load lands, after the banner's Close too.
    const [loadFailed, setLoadFailed] = React.useState(false);
    // The rule the page banner speaks of (§0.247 review fix): a landed retry clears the banner only when it is about THAT
    // rule, by id — names are not unique, so two rules named alike never clear each other's words. A load's words and
    // the banner's Close leave it null.
    const errorRule = React.useRef(null);
    const load = React.useCallback(async () => {
        try {
            const res  = await dbFetch('/.netlify/functions/automations');
            if (!res.ok) throw new Error(await readRefusal(res));   // the server's words, else its status (§0.243)
            const data = await res.json();
            setAutomationList(data.automations || []);
            setLoadFailed(false);
        } catch(e) { errorRule.current = null; setError(failureWords(e)); setLoadFailed(true); }
        finally { setLoading(false); }
    }, []);

    React.useEffect(() => { load(); }, []);

    // A refused or unsent Pause / Resume or Delete puts back only its own row, by id, and says why — kept until its
    // Close (§0.247, docs/design/refusal-sweep Part 8). It reloaded the list instead: a reload that failed replaced the
    // refusal's words with its own and left the flipped or removed row standing. One request per rule at a time: a
    // Pause pressed again from the menu while the first is out sends nothing, so a put-back never undoes a later one.
    // The ref is the synchronous guard; busyIds draws it — the toggle and the menu's Pause / Resume and Delete wait,
    // titled "Saving…", while their rule's request is out (§0.247 review fix).
    const busyRules = React.useRef(new Set());
    const [busyIds, setBusyIds] = React.useState([]);
    const handleToggle = async (rule) => {
        // The menu closes on every press (§0.247 review fix) — a press while the rule's request is out sends nothing.
        setActiveMenu(null);
        if (busyRules.current.has(rule.id)) return;
        busyRules.current.add(rule.id);
        setBusyIds([...busyRules.current]);
        setAutomationList(prev => prev.map(r => r.id===rule.id ? {...r, active:!r.active} : r));
        try {
            const res = await dbFetch('/.netlify/functions/automations', {
                method: 'PUT',
                body: JSON.stringify({ id: rule.id, active: !rule.active }),
            });
            if (!res.ok) { const r = await writeRefusalOf(res); throw refusalError(r.words, r.heard); }
            // Landed is landed (§0.247 review fix): a 200 whose body is not JSON keeps the flipped flag, says nothing.
            const data = await res.json().catch(() => null);
            // The row as it is now, never the press's copy: an Edit saved while the toggle was out stands.
            setAutomationList(prev => prev.map(r => r.id===rule.id ? ((data && data.automation) || { ...r, active: !rule.active }) : r));
            // A banner about this rule is no longer true once its retry lands; one about another stands until closed.
            if (errorRule.current === rule.id) { errorRule.current = null; setError(null); }
        } catch(e) {
            errorRule.current = rule.id;
            // An answer that proves nothing may have flipped it: the flag stays as pressed, said so (state §0.264, the
            // unknown-save rule, Part 5). Only the server's own refusal puts it back.
            if (unknownOf(e)) { setError(maybeSaid(`"${rule.name}"`, rule.active ? 'paused' : 'resumed', failureWords(e))); return; }
            // Only the flag goes back, on the row as it is now (§0.247 review fix) — an Edit saved meanwhile survives.
            setAutomationList(prev => prev.map(r => r.id===rule.id ? { ...r, active: rule.active } : r));
            setError(`"${rule.name}" was not ${rule.active ? 'paused' : 'resumed'} — ${failureWords(e)}`);
        } finally { busyRules.current.delete(rule.id); setBusyIds([...busyRules.current]); }
    };

    const handleDelete = async (rule) => {
        setActiveMenu(null);
        if (busyRules.current.has(rule.id)) return;
        busyRules.current.add(rule.id);
        setBusyIds([...busyRules.current]);
        const at = Math.max(0, automationList.findIndex(r => r.id === rule.id));
        setAutomationList(prev => prev.filter(r => r.id !== rule.id));
        try {
            const res = await dbFetch(`/.netlify/functions/automations?id=${rule.id}`, { method: 'DELETE' });
            if (!res.ok) { const r = await writeRefusalOf(res); throw refusalError(r.words, r.heard); }
            if (errorRule.current === rule.id) { errorRule.current = null; setError(null); }
        } catch(e) {
            errorRule.current = rule.id;
            // An answer that proves nothing may have deleted it: the row stays off the list, said so (state §0.264, the
            // unknown-save rule, Part 5). Only the server's own refusal puts it back.
            if (unknownOf(e)) { setError(maybeSaid(`"${rule.name}"`, 'deleted', failureWords(e))); return; }
            setAutomationList(prev => (prev.some(r => r.id === rule.id) ? prev : [...prev.slice(0, at), rule, ...prev.slice(at)]));
            setError(`"${rule.name}" was not deleted — ${failureWords(e)}`);
        } finally { busyRules.current.delete(rule.id); setBusyIds([...busyRules.current]); }
    };

    // A delete is asked first (state §0.429): it took the rule and there is no way back.
    const askDelete = (rule) => {
        setActiveMenu(null);
        if (busyRules.current.has(rule.id)) return;
        lists.showConfirm(`Delete automation "${rule.name}"? It stops running at once. This cannot be undone.`, () => handleDelete(rule));
    };

    const handleViewRuns = async (rule) => {
        setActiveMenu(null);
        setRunsLoading(true);
        setRunsFor({ rule, runs: [] });
        try {
            const res  = await dbFetch(`/.netlify/functions/automations?runs=${rule.id}`);
            // A refused read is not "No runs yet" (§0.243): the history says it couldn't be opened, and why.
            if (!res.ok) throw new Error(await readRefusal(res));
            const data = await res.json();
            setRunsFor({ rule, runs: data.runs || [] });
        } catch(e) { setRunsFor({ rule, runs: [], error: failureWords(e) }); }
        finally { setRunsLoading(false); }
    };

    const activeCount  = automationList.filter(r => r.active).length;
    const failingCount = 0; // future: track error rate from runs

    const visible = automationList.filter(r => {
        if (filter === 'Active') return  r.active;
        if (filter === 'Paused') return !r.active;
        return true;
    });

    const triggerLabel = (ev) => triggerOf(ev)?.label || ev;

    return (
        <div style={{ fontFamily:T.sans }}>
            {showModal && <AutomationModal rule={editingRule} heldWords={createHeld} onHeld={setCreateHeld} onClose={() => { setShowModal(false); setEditingRule(null); }}
                onSaved={saved => setAutomationList(prev => prev.some(r => r.id === saved.id) ? prev.map(r => r.id === saved.id ? saved : r) : [saved, ...prev])}/>}

            {/* Run history slide-over */}
            {runsFor && (
                <div onClick={() => setRunsFor(null)} style={{ position:'fixed', inset:0, background:'rgba(42,38,34,0.4)', zIndex:600, display:'flex', alignItems:'flex-start', justifyContent:'flex-end' }}>
                    <div onClick={e => e.stopPropagation()} style={{ width:460, height:'100%', background:T.surface, boxShadow:'-8px 0 32px rgba(42,38,34,0.16)', display:'flex', flexDirection:'column', overflow:'hidden' }}>
                        <div style={{ padding:'16px 20px', borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                            <div>
                                <div style={{ fontSize:14, fontWeight:700, color:T.ink }}>{runsFor.rule.name}</div>
                                <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:2 }}>Run history · last 50</div>
                            </div>
                            <button onClick={() => setRunsFor(null)} style={{ background:'none', border:'none', fontSize:20, color:T.inkMuted, cursor:'pointer', padding:0 }}>×</button>
                        </div>
                        <div style={{ flex:1, overflowY:'auto', padding:'12px 0' }}>
                            {runsLoading ? (
                                <div style={{ padding:32, textAlign:'center', color:T.inkMuted, fontSize:13 }}>Loading…</div>
                            ) : runsFor.error ? (
                                <div style={{ margin:'8px 20px', padding:'10px 14px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, fontSize:12.5, color:T.danger }}>⚠ The run history couldn't be opened ({String(runsFor.error).replace(/[.\s]+$/, '')}). Close it and open it again to try again.</div>
                            ) : runsFor.runs.length === 0 ? (
                                <div style={{ padding:32, textAlign:'center', color:T.inkMuted, fontSize:13 }}>No runs yet. This automation fires when the trigger event occurs in your CRM.</div>
                            ) : runsFor.runs.map((run, i) => (
                                <div key={run.id} style={{ padding:'10px 20px', borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'center', gap:12 }}>
                                    <span style={{ width:8, height:8, borderRadius:'50%', flexShrink:0,
                                        background: ({ success: T.ok, partial: T.warn, skipped: T.inkMuted })[runStatusShown(run)] || T.danger }}/>
                                    <div style={{ flex:1, minWidth:0 }}>
                                        <div style={{ fontSize:12.5, fontWeight:600, color:T.ink }}>{runStatusWords(runStatusShown(run))}</div>
                                        {runLines(run.error).map((l, j) => <div key={j} style={{ fontSize:11, color: l.sent ? T.inkMid : T.danger, marginTop:1, overflowWrap:'anywhere' }}>{l.text}</div>)}
                                        {run.triggeredBy && <div title={run.triggeredBy} style={{ fontSize:11, color:T.inkMuted, marginTop:1 }}>Triggered by: {recordName(run, lists)}</div>}
                                    </div>
                                    <div style={{ fontSize:11, color:T.inkMuted, flexShrink:0 }}>{fmtRunAge(run.createdAt)}</div>
                                    <div style={{ fontSize:11, color:T.inkMid, flexShrink:0 }}>{run.actionsExecuted} action{run.actionsExecuted!==1?'s':''}</div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            <IntCrumb page="Automations" onBack={onBack}/>
            <IntTitle
                title="Automations"
                sub={loading ? 'Loading…' : loadFailed ? '— rules · — active' : `${automationList.length} rule${automationList.length!==1?'s':''} · ${activeCount} active`}
                actions={[
                    <IntBtn key="new" label="+ New automation" primary onClick={() => setShowModal(true)}/>,
                ]}/>

            {/* Kept until its Close (§18b123 rule 4; §0.247 Part 8), never on a timer. */}
            {error && (
                <div role="alert" style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'10px 14px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, marginBottom:16, fontSize:12.5, color:T.danger }}>
                    <span style={{ flex:1, minWidth:0 }}>{error}</span>
                    <button onClick={() => { errorRule.current = null; setError(null); }}
                        style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>
                        Close
                    </button>
                </div>
            )}

            {/* Rules table */}
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, overflow:'hidden' }}>
                <div style={{ padding:'12px 16px 10px', borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                    <div style={{ fontSize:13.5, fontWeight:700, color:T.ink }}>Rules</div>
                    <div style={{ display:'flex', gap:0, background:T.bg, border:`1px solid ${T.border}`, borderRadius:T.r+2, padding:2 }}>
                        {['All','Active','Paused'].map(f => (
                            <button key={f} onClick={() => setFilter(f)}
                                style={{ padding:'4px 10px', fontSize:12, fontWeight:600, border:'none', borderRadius:T.r, cursor:'pointer', fontFamily:T.sans, background:filter===f?T.ink:'transparent', color:filter===f?'#fbf8f3':T.inkMid }}>
                                {f}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Column headers */}
                <div style={{ display:'grid', gridTemplateColumns:'50px 1fr 180px 100px 90px 80px 36px', gap:8, padding:'8px 16px', background:T.surface2, borderBottom:`1px solid ${T.border}` }}>
                    {['ON','NAME','TRIGGER','RUNS','LAST RUN','STATUS',''].map((h,i) => (
                        <div key={i} style={{ fontSize:10, fontWeight:700, color:T.inkMuted, letterSpacing:0.6, textTransform:'uppercase', fontFamily:T.sans }}>{h}</div>
                    ))}
                </div>

                {loading ? (
                    <div style={{ padding:40, textAlign:'center', color:T.inkMuted, fontSize:13 }}>Loading automations…</div>
                ) : visible.length === 0 && loadFailed ? (
                    <div style={{ padding:40, textAlign:'center', color:T.inkMuted, fontSize:13 }}>The automations could not be read. Reload the page to try again.</div>
                ) : visible.length === 0 ? (
                    <div style={{ padding:'48px 32px', textAlign:'center', fontFamily:T.sans }}>
                        <div style={{ fontSize:28, marginBottom:10, opacity:0.3 }}>⚡</div>
                        <div style={{ fontSize:13.5, fontWeight:600, color:T.ink, marginBottom:6 }}>
                            {filter !== 'All' ? `No ${filter.toLowerCase()} automations` : 'No automations yet'}
                        </div>
                        <div style={{ fontSize:12.5, color:T.inkMuted, marginBottom:20 }}>
                            Create trigger-based rules that fire actions automatically when CRM events occur.
                        </div>
                        {filter === 'All' && (
                            <button onClick={() => setShowModal(true)}
                                style={{ padding:'8px 20px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:13, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                                + Create first automation
                            </button>
                        )}
                    </div>
                ) : visible.map((rule, i) => {
                    const isMenuOpen = activeMenu === rule.id;
                    const isBusy = busyIds.includes(rule.id);   // its Pause / Resume or Delete is out (§0.247 review fix)
                    return (
                        <div key={rule.id} style={{ display:'grid', gridTemplateColumns:'50px 1fr 180px 100px 90px 80px 36px', gap:8,
                            padding:'11px 16px', borderBottom:i<visible.length-1?`1px solid ${T.border}`:'none',
                            alignItems:'center', opacity:rule.active?1:0.65 }}>
                            {/* Active toggle */}
                            <div onClick={() => handleToggle(rule)} aria-disabled={isBusy} title={isBusy ? 'Saving…' : undefined}
                                style={{ width:30, height:18, borderRadius:9, background:rule.active?T.ok:T.border, position:'relative', cursor:isBusy?'not-allowed':'pointer', opacity:isBusy?0.5:1, transition:'background 120ms' }}>
                                <span style={{ position:'absolute', top:2, left:rule.active?14:2, width:14, height:14, borderRadius:'50%', background:'#fbf8f3', boxShadow:'0 1px 2px rgba(0,0,0,0.15)', transition:'left 100ms' }}/>
                            </div>
                            {/* Name */}
                            <div>
                                <div style={{ fontSize:13, fontWeight:600, color:T.ink }}>{rule.name}</div>
                                <div style={{ fontSize:11, color:T.inkMuted, marginTop:1 }}>
                                    {rule.conditions?.length > 0 ? `${rule.conditions.length} condition${rule.conditions.length!==1?'s':''} · ` : ''}
                                    {rule.actions?.length || 0} action{(rule.actions?.length||0)!==1?'s':''}
                                </div>
                            </div>
                            {/* Trigger */}
                            <span title={rule.triggerEvent} style={{ fontSize:11.5, color:triggerOf(rule.triggerEvent) ? T.inkMid : T.danger, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                                {triggerLabel(rule.triggerEvent)}{triggerOf(rule.triggerEvent) ? '' : ' (never fires)'}
                            </span>
                            {/* Run count */}
                            <div style={{ fontSize:12.5, color:T.inkMid }}>{rule.runCount || 0}</div>
                            {/* Last run */}
                            <div style={{ fontSize:11.5, color:T.inkMuted }}>{fmtRunAge(rule.lastRunAt)}</div>
                            {/* Status */}
                            <span style={{ display:'inline-block', padding:'2px 7px', borderRadius:10, fontSize:11, fontWeight:700,
                                background:rule.active?'rgba(77,107,61,0.12)':'rgba(138,131,120,0.12)',
                                color:rule.active?T.ok:T.inkMuted }}>
                                {rule.active ? 'Active' : 'Paused'}
                            </span>
                            {/* ⋯ menu */}
                            <div style={{ position:'relative' }}>
                                <button
                                    onClick={(e) => toggleMenu(e, rule.id)}
                                    style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', width:24, height:24,
                                        borderRadius:3, fontSize:15, fontWeight:700, border:'none', cursor:'pointer', lineHeight:1,
                                        color:isMenuOpen?T.goldInk:T.inkMuted, background:isMenuOpen?'rgba(200,185,154,0.30)':'transparent' }}>⋯</button>
                                {isMenuOpen && (
                                    <AnchoredMenu anchor={menuAt} align="right" onClose={() => setActiveMenu(null)} style={{ width:188, padding:4 }}>
                                        {[
                                            { icon:rule.active?'⏸':'▶', label:rule.active?'Pause':'Resume', fn:() => handleToggle(rule), busy:isBusy },
                                            { icon:'✏️', label:'Edit', fn:() => { setActiveMenu(null); setEditingRule(rule); setShowModal(true); } },
                                            { icon:'📋', label:'View run history', fn:() => handleViewRuns(rule) },
                                            null,
                                            { icon:'🗑', label:'Delete', fn:() => askDelete(rule), danger:true, busy:isBusy },
                                        ].map((item,idx) => item===null ? (
                                            <div key={idx} style={{ height:1, background:T.border, margin:'2px 6px' }}/>
                                        ) : (
                                            <div key={idx} onClick={item.fn} aria-disabled={!!item.busy} title={item.busy ? 'Saving…' : undefined}
                                                style={{ display:'flex', alignItems:'center', gap:8, padding:'8px 12px', borderRadius:3, cursor:item.busy?'not-allowed':'pointer', opacity:item.busy?0.5:1, color:item.danger?T.danger:T.ink }}
                                                onMouseEnter={e => e.currentTarget.style.background='rgba(200,185,154,0.10)'}
                                                onMouseLeave={e => e.currentTarget.style.background='transparent'}>
                                                <span style={{ fontSize:12, width:14, textAlign:'center' }}>{item.icon}</span>
                                                <span style={{ fontSize:12.5, fontWeight:500 }}>{item.label}</span>
                                            </div>
                                        ))}
                                    </AnchoredMenu>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>

            <div style={{ marginTop:16, padding:'12px 16px', background:'rgba(58,90,122,0.07)', borderLeft:`3px solid ${T.info}`, borderRadius:4, fontSize:12.5, color:T.inkMid }}>
                <b style={{ color:T.info }}>Triggers:</b> opportunity created / stage changed / won / lost; deal gone silent, stuck in a stage, close date lapsed, gaining momentum, AI score dropped (checked every 15 minutes, once per deal per week); lead created / converted (its first conversion only); task completed / overdue.
                Actions: create task (linked to the deal and owned by the assignee), send email, post to Slack, fire webhook, update field (forecast category, probability, next steps, vertical, territory, team). Merge fields such as {'{{account}}'} render from the event. Run history is logged per execution.
            </div>
        </div>
    );
};
