// automationEvents.js — what an automation rule can listen for, what each event
// carries, and how an action reads it (state §0.124). Pure: no React, no db;
// shared by the rules engine (netlify/functions/dispatch-automations.mjs), the
// functions that fire events (opportunities, leads, lead-intake, tasks, the
// hourly pipeline-alerts job) and the Settings → Automations panel.
//
// THE MODEL. The engine had six triggers fired from deal and lead saves, and
// the Settings panel offered two more (task.overdue, task.completed) that
// nothing ever fired. The hourly job computed the stalled-deal signals — silent,
// stuck, close date lapsed — and emailed, texted and posted them, but they
// never reached a rule, so "when a deal goes silent, create a task for the
// rep" was not expressible. Now:
//
//   - ONE vocabulary. The panel renders AUTOMATION_TRIGGERS; the engine refuses
//     a trigger that is not in it (fail closed — a typo at a call site fires
//     nothing, the slackAlertEnabled precedent). task.completed is fired by
//     tasks.mjs. task.overdue — offered for months while nothing computed it,
//     struck in §0.124 — is back since §0.132: the hourly job scans every open
//     task past its due date for an org that has a rule on it, and fires once
//     per task per week at the assignee's alert hour (the task-reminders ledger).
//   - The hourly job fires opportunity.silent / .stuck / .close_lapsed at the
//     same point it posts to Slack: once per deal per signal per week (the
//     recommendation-log dedup), at the rep's alert hour, for a deal whose rep
//     is an active user with an email — exactly the conditions under which the
//     signal itself is raised.
//   - Every event is built here, so the condition builder can offer the fields
//     an event actually carries instead of a free-text name a typo turns into
//     "never matches", and a merge field ({{account}}) in a task title or an
//     email is rendered from the same keys.
//   - A created task is LINKED to the deal (opportunityId / relatedTo) and
//     OWNED by the rep it is assigned to (ownerId resolved in the org's roster
//     by the engine — the name column alone authorizes nothing, 18b22).
//   - update_field takes an ALLOWLIST (18b34): the first cut wrote whatever
//     column name the rule named, so an Admin's own rule could set orgId and
//     move a deal into another tenant's workspace.

import { addDaysYmd, isYmd } from './invoices.js';
import { probabilityOf, probabilityOfCell } from './dealProbability.js';
import { categoryGiven, categoryOf, categoryToStore } from './stages.js';
import { escapeMrkdwn, cutMrkdwn, cutText } from './escapeMarkup.js';
import { charCount, COLUMN_MAX } from './columnFit.js';
import { oneAddress } from './orgIdentity.js';   // one address alone (state §0.343)
import { isAdmin } from './roles.js';
import { heldWords } from './heldWords.js';
import { taskOwnerOptionsOf } from './ownerPicks.js';   // the members a task may be given (state §0.366, Q4)
// A rule's webhook (state §0.346): the one address rule, and how a post ended in fixed words (state §0.345).
import { checkDestination, hostOf } from './outboundUrl.js';
import { outboundSaid, OUTBOUND_WHYS } from './outboundOutcome.js';

const str = (v, max = 500) => (typeof v === 'string' ? v : v == null ? '' : String(v)).trim().slice(0, max);
const num = (v) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

// ── The vocabulary ────────────────────────────────────────────────────────────
// kind: 'event' fires from the save itself; 'hourly' from the pipeline-alerts
// job. entity names the payload shape (see EVENT_FIELDS).
export const AUTOMATION_TRIGGERS = Object.freeze([
    Object.freeze({ value: 'opportunity.created',       label: 'Opportunity created',                          group: 'Pipeline',    kind: 'event',  entity: 'opportunity' }),
    Object.freeze({ value: 'opportunity.stage_changed', label: 'Stage changed',                                group: 'Pipeline',    kind: 'event',  entity: 'opportunity' }),
    Object.freeze({ value: 'opportunity.won',           label: 'Deal won',                                     group: 'Pipeline',    kind: 'event',  entity: 'opportunity' }),
    Object.freeze({ value: 'opportunity.lost',          label: 'Deal lost',                                    group: 'Pipeline',    kind: 'event',  entity: 'opportunity' }),
    Object.freeze({ value: 'opportunity.silent',        label: 'Deal gone silent (no activity for 14 days)',   group: 'Deal health', kind: 'hourly', entity: 'opportunity' }),
    Object.freeze({ value: 'opportunity.stuck',         label: 'Deal stuck in a stage past the average',       group: 'Deal health', kind: 'hourly', entity: 'opportunity' }),
    Object.freeze({ value: 'opportunity.close_lapsed',  label: 'Close date lapsed',                            group: 'Deal health', kind: 'hourly', entity: 'opportunity' }),
    Object.freeze({ value: 'opportunity.momentum',      label: 'Deal gaining momentum (2+ stages in 14 days)', group: 'Deal health', kind: 'hourly', entity: 'opportunity' }),
    Object.freeze({ value: 'opportunity.score_drop',    label: 'Win chance fell to Critical',                    group: 'Deal health', kind: 'hourly', entity: 'opportunity' }),
    Object.freeze({ value: 'lead.created',              label: 'Lead created',                                 group: 'Leads',       kind: 'event',  entity: 'lead' }),
    Object.freeze({ value: 'lead.converted',            label: 'Lead converted',                               group: 'Leads',       kind: 'event',  entity: 'lead' }),
    Object.freeze({ value: 'task.completed',            label: 'Task completed',                               group: 'Tasks',       kind: 'event',  entity: 'task' }),
    Object.freeze({ value: 'task.overdue',              label: 'Task overdue (past its due date)',             group: 'Tasks',       kind: 'hourly', entity: 'task' }),
]);
export const TRIGGER_GROUPS  = Object.freeze(['Pipeline', 'Deal health', 'Leads', 'Tasks']);
export const TRIGGER_VALUES  = Object.freeze(AUTOMATION_TRIGGERS.map(t => t.value));
export const HOURLY_TRIGGERS = Object.freeze(AUTOMATION_TRIGGERS.filter(t => t.kind === 'hourly').map(t => t.value));

export const triggerOf = (value) => AUTOMATION_TRIGGERS.find(t => t.value === value) || null;
export const isAutomationTrigger = (value) => TRIGGER_VALUES.includes(value);

// ── What each event carries ───────────────────────────────────────────────────
// The keys are the payload's keys (snake_case, the webhook convention) and
// double as merge fields: {{account}} in a task title reads data.account.
const F = (key, label) => Object.freeze({ key, label });
const DEAL_FIELDS = [
    F('opportunity_name',     'Deal name'),
    F('account',              'Account'),
    F('sales_rep',            'Sales rep'),
    F('stage',                'Stage'),
    F('arr',                  'ARR'),
    F('forecasted_close_date','Forecasted close date'),
    F('probability',          'Probability'),
    F('forecast_category',    'Forecast category'),
    F('vertical',             'Vertical'),
    F('territory',            'Territory'),
];
const STAGE_MOVE_FIELDS = [F('from_stage', 'Previous stage'), F('to_stage', 'New stage')];
const LEAD_FIELDS = [
    F('first_name',  'First name'),
    F('last_name',   'Last name'),
    F('company',     'Company'),
    F('email',       'Email'),
    F('phone',       'Phone'),
    F('source',      'Source'),
    F('status',      'Status'),
    F('score',       'Lead score'),
    F('assigned_to', 'Assigned to'),
];
const TASK_FIELDS = [
    F('title',          'Task title'),
    F('type',           'Task type'),
    F('priority',       'Priority'),
    F('assigned_to',    'Assigned to'),
    F('due_date',       'Due date'),
    F('opportunity_id', 'Deal id'),
    F('account_id',     'Account id'),
    F('completed_date', 'Completed on'),
];

export const EVENT_FIELDS = Object.freeze({
    'opportunity.created':       Object.freeze([...DEAL_FIELDS]),
    'opportunity.stage_changed': Object.freeze([...DEAL_FIELDS, ...STAGE_MOVE_FIELDS]),
    'opportunity.won':           Object.freeze([...DEAL_FIELDS, ...STAGE_MOVE_FIELDS]),
    'opportunity.lost':          Object.freeze([...DEAL_FIELDS, ...STAGE_MOVE_FIELDS]),
    'opportunity.silent':        Object.freeze([...DEAL_FIELDS, F('days_silent', 'Days since last activity')]),
    'opportunity.stuck':         Object.freeze([...DEAL_FIELDS, F('days_in_stage', 'Days in stage'), F('avg_days_in_stage', 'Average days in this stage')]),
    'opportunity.close_lapsed':  Object.freeze([...DEAL_FIELDS, F('days_lapsed', 'Days past the close date')]),
    'opportunity.momentum':      Object.freeze([...DEAL_FIELDS, F('stage_count', 'Stages advanced'), F('days_since_created', 'Days since created')]),
    // The keys stay (saved automations keep working); since AI scoring batch 2C `score` is the win chance, `verdict` its band.
    'opportunity.score_drop':    Object.freeze([...DEAL_FIELDS, F('score', 'Win chance (%)'), F('verdict', 'Band')]),
    'lead.created':              Object.freeze([...LEAD_FIELDS]),
    'lead.converted':            Object.freeze([...LEAD_FIELDS]),
    'task.completed':            Object.freeze([...TASK_FIELDS]),
    'task.overdue':              Object.freeze([...TASK_FIELDS, F('days_overdue', 'Days overdue')]),
});

/** The fields a condition or a merge field can name for this trigger ([] for an unknown one). */
// Only a trigger the list names (state §0.327's review): 'constructor' or '__proto__' read off the object's prototype
// would hand back a function, and the conditions' check would throw (a 500) where it refuses in words.
export const conditionFields = (trigger) => (typeof trigger === 'string' && Object.prototype.hasOwnProperty.call(EVENT_FIELDS, trigger) ? EVENT_FIELDS[trigger] : []);

// What every event carries beside its trigger's fields (state §0.327's review): its record's id and owner — the builders
// below emit both, and the engine reads a condition on either.
export const EVENT_KEYS = Object.freeze(['id', 'owner_id']);
// The one of them the editor offers (state §0.429): whose record it is, by app id — a condition on the owner's name follows
// whoever bears it. Its value is a member's id, picked; it is compared by these alone.
export const OWNER_FIELD = F('owner_id', 'Owner');
export const OWNER_OPERATORS = Object.freeze(['eq', 'neq', 'exists']);
// The fields that hold a stage's name.
export const STAGE_FIELDS = Object.freeze(['stage', 'from_stage', 'to_stage']);
/** The fields a condition is offered on this trigger: the record's owner, and what its event carries. */
export const conditionOffers = (trigger) => (isAutomationTrigger(trigger) ? [OWNER_FIELD, ...conditionFields(trigger)] : []);
/** The operators a condition on this field is offered. */
export const operatorsFor = (field) => (field === OWNER_FIELD.key ? CONDITION_OPERATORS.filter((o) => OWNER_OPERATORS.includes(o.value)) : CONDITION_OPERATORS);

/** Does this trigger's event carry this key — a field it offers, or one every event carries? An unknown trigger carries none. */
export const conditionCarries = (trigger, key) => conditionFields(trigger).some((f) => f.key === key) || (isAutomationTrigger(trigger) && EVENT_KEYS.includes(key));

// The operators a condition names — every one the engine reads (dispatch-automations.mjs evalCondition), and only
// those: the engine reads one it does not know as a match on every event (state §0.327).
export const CONDITION_OPERATORS = Object.freeze([
    Object.freeze({ value: 'eq',       label: 'equals' }),
    Object.freeze({ value: 'neq',      label: 'does not equal' }),
    Object.freeze({ value: 'contains', label: 'contains' }),
    Object.freeze({ value: 'gt',       label: 'greater than' }),
    Object.freeze({ value: 'lt',       label: 'less than' }),
    Object.freeze({ value: 'gte',      label: 'at least' }),
    Object.freeze({ value: 'lte',      label: 'at most' }),
    Object.freeze({ value: 'exists',   label: 'is not empty' }),
]);

/** A field's label, whichever trigger carries it; its key where none does, or where two label it apart ('score': "Win
 *  chance (%)" on a deal, "Lead score" on a lead — the review); "No field" for none. */
export function fieldLabelOf(key) {
    if (key === undefined || key === null || key === '') return 'No field';
    if (key === OWNER_FIELD.key) return OWNER_FIELD.label;
    const labels = new Set(Object.values(EVENT_FIELDS).flatMap((fields) => fields.filter((x) => x.key === key).map((x) => x.label)));
    return labels.size === 1 ? [...labels][0] : String(key);
}

/** The words of a condition's field the trigger does not offer, drawn held (state §0.327): one its events still carry
 *  runs, and says so; any other cannot. */
export const heldFieldLabel = (key, trigger) => `${fieldLabelOf(key)} (${conditionCarries(trigger, key) ? 'not offered here — the rule still reads it' : 'not a field of this trigger'})`;

// A condition the engine cannot run as the editor shows it (state §0.327; Jeff, 3 Dec: "Show it, refuse save"): a field
// its trigger's events do not carry (`conditionCarries`) — the engine reads it as empty, so the rule never matches — or an operator it does
// not know. Words, or null. `held` is the stored rule's conditions under the same trigger: a field or operator one of
// them holds is never asked again.
export function conditionRefusal(cond, trigger, held = []) {
    if (!cond || typeof cond !== 'object' || Array.isArray(cond)) return 'this is not a condition — remove it';
    const kept = Array.isArray(held) ? held.filter((h) => h && typeof h === 'object') : [];
    if (!conditionCarries(trigger, cond.field) && !kept.some((h) => h.field === cond.field)) {
        return `${fieldLabelOf(cond.field)} is not a field of this trigger — pick another field or remove the condition`;
    }
    if (!CONDITION_OPERATORS.some((o) => o.value === cond.operator) && !kept.some((h) => h.operator === cond.operator)) {
        return `"${String(cond.operator ?? '')}" is not an operator — pick one`;
    }
    // An owner and a stage are picked (state §0.429): one not picked matches no record, or every one.
    if (kept.some((h) => h.field === cond.field && h.operator === cond.operator && h.value === cond.value)) return null;
    const owner = cond.field === OWNER_FIELD.key;
    if (owner && !OWNER_OPERATORS.includes(cond.operator)) return 'an owner is compared by "equals", "does not equal" or "is not empty" — pick one';
    const blank = !(typeof cond.value === 'string' && cond.value.trim());
    if (blank && ['eq', 'neq'].includes(cond.operator) && (owner || STAGE_FIELDS.includes(cond.field))) return owner ? 'pick the owner' : 'pick the stage';
    return null;
}

// A write's conditions, judged against the stored rule (`stored`: { triggerEvent, conditions }, or none for a create):
// held only while the trigger stays the stored one. The first refused, by its place — { error, field: 'conditions' } —
// or null.
export function conditionsRefused(conditions, trigger, stored = null) {
    if (!Array.isArray(conditions)) return { error: 'Conditions must be a list.', field: 'conditions' };
    const held = stored && stored.triggerEvent === trigger && Array.isArray(stored.conditions) ? stored.conditions : [];
    for (let i = 0; i < conditions.length; i++) {
        const words = conditionRefusal(conditions[i], trigger, held);
        if (words) return { error: `Condition ${i + 1}: ${words}.`, field: 'conditions' };
    }
    return null;
}

// ── A rule's shape (state §0.429) ─────────────────────────────────────────────
// The actions the engine runs.
export const RULE_ACTIONS = Object.freeze(['create_task', 'send_email', 'webhook', 'send_slack', 'update_field']);
/**
 * A rule's save refused for what it is — its name, its trigger or its actions — on a create, or on an edit (`held`: the rule
 * as stored) for each it names: an edit asked none of it, and a rule was left with no action, or on a trigger nothing fires.
 * A trigger or an action the stored rule holds is never asked again. → { error, field } or null.
 */
export function ruleShapeRefused(data, held = null) {
    const names = (k) => !held || k in data;
    if (names('name') && !(typeof data.name === 'string' && data.name.trim())) return { error: 'Give the automation a name.', field: 'name' };
    if (names('triggerEvent') && !(typeof data.triggerEvent === 'string' && isAutomationTrigger(data.triggerEvent.trim())) && !(held && data.triggerEvent === held.triggerEvent)) return { error: 'That is not a trigger an automation runs on — pick one from the list.', field: 'triggerEvent' };
    if (!names('actions')) return null;
    if (!Array.isArray(data.actions) || !data.actions.length) return { error: 'Add at least one action.', field: 'actions' };
    const kept = new Set((Array.isArray(held?.actions) ? held.actions : []).map((a) => a?.type));
    const at = data.actions.findIndex((a) => !a || typeof a !== 'object' || !(RULE_ACTIONS.includes(a.type) || kept.has(a.type)));
    return at < 0 ? null : { error: `Action ${at + 1}: this is not something an automation can do — pick one from the list.`, field: 'actions' };
}

// What a rule is, for its editor: two members with one rule open each wrote it whole, and the second undid the first.
export const RULE_KEYS = Object.freeze(['name', 'triggerEvent', 'conditions', 'actions']);
// As it is stored: a key holding nothing is no key, their order says nothing.
const ordered = (v) => (Array.isArray(v) ? v.map(ordered) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => [k, ordered(v[k])])) : v ?? null);
export const sameRulePart = (a, b) => JSON.stringify(ordered(a)) === JSON.stringify(ordered(b));
/** Whether the rule was changed since the caller opened it: `from`, each part as they were shown it. */
export const ruleChangedSince = (from, stored, role) => {
    if (!from || typeof from !== 'object') return false;
    const shown = ruleShownTo(stored, role);
    return RULE_KEYS.some((k) => k in from && !sameRulePart(from[k], shown[k]));
};
/** What an edit sends: each part changed in the window, and the rule as it opened. `sent`: the bodies already sent on answers
 *  that proved nothing — one may have landed, so its parts go again though put back since. Null: nothing to send. */
export function ruleEditBody(rule, now, sent = []) {
    const changed = RULE_KEYS.filter((k) => !sameRulePart(now[k], rule[k]) || sent.some((b) => k in b));
    return changed.length ? { id: rule.id, ...Object.fromEntries(changed.map((k) => [k, now[k]])), from: Object.fromEntries(RULE_KEYS.map((k) => [k, rule[k] ?? null])) } : null;
}
/** Whether the rule a stale answer hands back is this window's own work: each part as it opened, or as one of those bodies
 *  asked — no one else's change, so the edit goes on from it. */
export const ownRuleWrite = (rule, sent, stored) => sent.length > 0 && RULE_KEYS.every((k) => [rule[k], ...sent.filter((b) => k in b).map((b) => (k === 'actions' ? webhookUrlsStored(b.actions, rule.actions) : b[k]))].some((v) => sameRulePart(v, stored[k])));
export const RULE_CHANGED = 'This automation was changed after you opened it, so nothing was saved. Close this window and open it again to see it as it is now.';

// ── Building an event from a row ──────────────────────────────────────────────
// Each builder reads the STORED row (drizzle camelCase) and emits the payload.
// `extra` rides on top: from_stage/to_stage on a move, the day counts on an
// hourly signal.
export function dealEventData(opp, extra = {}) {
    const o = opp || {};
    return {
        id:                    o.id ?? null,
        opportunity_name:      o.opportunityName ?? null,
        account:               o.account ?? null,
        sales_rep:             o.salesRep ?? null,
        stage:                 o.stage ?? null,
        arr:                   num(o.arr),
        forecasted_close_date: o.forecastedCloseDate ?? null,
        probability:           num(o.probability),
        forecast_category:     categoryGiven(o),
        vertical:              o.vertical ?? null,
        territory:             o.territory ?? null,
        owner_id:              o.ownerId ?? null,
        ...extra,
    };
}

export function leadEventData(lead, extra = {}) {
    const l = lead || {};
    return {
        id:          l.id ?? null,
        first_name:  l.firstName ?? null,
        last_name:   l.lastName ?? null,
        company:     l.company ?? null,
        email:       l.email ?? null,
        phone:       l.phone ?? null,
        source:      l.source ?? null,
        status:      l.status ?? null,
        score:       num(l.score),
        assigned_to: l.assignedTo ?? null,
        owner_id:    l.ownerId ?? null,
        ...extra,
    };
}

export function taskEventData(task, extra = {}) {
    const t = task || {};
    return {
        id:             t.id ?? null,
        title:          t.title ?? null,
        type:           t.type ?? null,
        priority:       t.priority ?? null,
        assigned_to:    t.assignedTo ?? null,
        due_date:       t.dueDate ?? null,
        opportunity_id: t.opportunityId ?? null,
        account_id:     t.accountId ?? null,       // its follow-up's account (state §0.339)
        completed_date: t.completedDate ?? null,
        owner_id:       t.ownerId ?? null,
        ...extra,
    };
}

// ── Merge fields ──────────────────────────────────────────────────────────────
/**
 * {{key}} → data[key]. An unknown key, or one the event does not carry, STAYS
 * VISIBLE (the emailTemplates rule): "Follow up with {{acount}}" in a task
 * title tells the Admin what went wrong; an empty string hides it.
 */
export function renderMerge(template, data) {
    const d = data && typeof data === 'object' ? data : {};
    return String(template ?? '').replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (m, key) =>
        (Object.prototype.hasOwnProperty.call(d, key) && d[key] !== null && d[key] !== undefined ? String(d[key]) : m));
}

/**
 * A rule's text, or its default (state §0.331, guide §18b163; Jeff, 4 Dec: "Fix the {{field}} leak"): the text the rule's
 * author wrote is merged — once, a value holding `{{x}}` written as it stands; a default, which splices in the record's
 * own words (a web-form visitor's name), is handed back as written and never merged. A default merged after the splice
 * read a visitor's `{{score}}` in, and a blank-To email on a lead event mailed it to them. `template` is read as `||`
 * reads it: a blank, null or missing one takes the default.
 */
export function mergedOr(template, fallback, data) {
    return template ? renderMerge(template, data) : String(fallback ?? '');
}

// A name, a title or a subject is one line: a line break typed in the web form's name field reached a rule's mail subject (§0.428).
export const oneLine = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/** The deal or lead an event is about, for a default title — one line. */
export const eventSubject = (data) => {
    const d = data || {};
    return oneLine(d.opportunity_name) || oneLine(d.account)
        || oneLine([d.first_name, d.last_name].filter(Boolean).join(' ')) || oneLine(d.company)
        || oneLine(d.title) || null;
};

/** What a rule's email or Slack post says where its author wrote nothing: the trigger's own label and the record (state §0.428). */
export const eventWords = (triggerEvent, data) => [triggerOf(triggerEvent)?.label || triggerEvent, eventSubject(data)].filter(Boolean).join(' — ');

// The key an event carries its record's owner's name under (state §0.428): the engine hands it the member's name as it is now.
const OWNER_NAME_KEYS = { opportunity: 'sales_rep', lead: 'assigned_to', task: 'assigned_to' };
export const ownerNameKey = (triggerEvent) => OWNER_NAME_KEYS[triggerOf(triggerEvent)?.entity] || null;

// ── The create_task action ────────────────────────────────────────────────────
export const TASK_PRIORITIES = Object.freeze(['Low', 'Medium', 'High']);
/** The day a rule's task is due: so many whole days from `today`, its assignee's own (yyyy-mm-dd) — or null (state §0.425). */
export function ruleDueDay(action, today) {
    const offset = num(action?.params?.dueOffsetDays);
    const day = offset !== null && offset >= 0 ? addDaysYmd(today, Math.floor(offset)) : null;
    return isYmd(day) ? day : null;
}

/**
 * The task row a create_task action produces for this event — everything but
 * orgId and ownerId, which the engine stamps: the picker's member, or the member
 * the rule's name finds, while an active member here; else — or with no name —
 * the record's owner by app id while active, else none, said on the run (state
 * §0.305, §0.308). The engine then sets assignedTo to whoever it stamps.
 *   - title / notes are rendered with the event's merge fields
 *   - dueOffsetDays: whole days from its assignee's own today (0 = today); blank or negative → no due date (ruleDueDay)
 *   - assignedTo: the rule's name, or none — the engine then gives the task to the record's owner, by app id (state §0.305)
 *   - a deal event links the task to the deal (opportunityId AND relatedTo —
 *     the rail reads both); a task event carries the deal id it already had
 */
// The deal an event is about — a deal event's own id; a task's or a lead's
// deal (`opportunity_id`), never their own id. One rule for both actions that
// touch a deal (state §0.172): update_field read `data.id || data.opportunity_id`,
// so on a task or lead event it wrote a deal with the TASK'S id — none — and the
// run said ok.
export function dealIdOfEvent(triggerEvent, data) {
    const d = data && typeof data === 'object' ? data : {};
    return triggerOf(triggerEvent)?.entity === 'opportunity' ? (d.id || null) : (d.opportunity_id || null);
}

// Who a send_email with no To reaches (state §0.305): the rule's address; a lead's own address; else the record's owner, by app id
// (the engine reads their row in the org and asks `ownerToMail`) — never a name the record carries.
// Never a web-form lead's own address (state §0.343; Jeff, 8 Dec: "Skip it, say why", "Every event, Convert too"): on an event
// dispatched from outside — `outside`, the dispatch's own flag, as the rule's Slack post reads it — a blank To with a lead's
// address is a skip, said on the run, never the record's owner in its place; a typed To is the Admin's and is sent.
// Each recipient names its kind — whom the run says it mailed, never the address (Jeff: "Run says whom it mailed").
// → { to, kind: 'typed' | 'lead' } | { ownerId, kind: 'owner' } | { skip }.
export function mailRecipient(triggerEvent, params, data, outside = false) {
    const to = str(params?.to, 320);
    if (to) return { to, kind: 'typed' };
    const d = data && typeof data === 'object' ? data : {};
    if (triggerOf(triggerEvent)?.entity === 'lead' && str(d.email, 320)) return outside ? { skip: "a web-form lead's address is not mailed by a rule" } : { to: str(d.email, 320), kind: 'lead' };
    return d.owner_id ? { ownerId: d.owner_id, kind: 'owner' } : { skip: 'the record has no owner' };
}

// Whom a rule's email was for, said on its run by kind — never the address (state §0.343; Jeff, 8 Dec: "Run says whom it mailed").
export const MAIL_KIND_WORDS = Object.freeze({ typed: 'the To typed', lead: "the lead's own address", owner: "the record's owner" });
// Why a rule's email is not sent to the address its recipient names (state §0.343; Jeff, 8 Dec: "Check the address first"):
// said by the recipient's kind, never the address.
export const MAIL_ADDRESS_SKIPS = Object.freeze({
    typed: "the To typed is not one email address that reaches someone",
    lead:  "the lead's own address is not one email address that reaches someone",
    owner: "the record's owner's address is not one email address that reaches someone",
});
const ownKey = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
/** The one address a rule's email goes to: { to } — or { skip }, in the words above; a kind not named is skipped too. */
export function mailAddressCheck(kind, address) {
    const known = ownKey(MAIL_ADDRESS_SKIPS, kind);
    const to = known ? oneAddress(address) : null;
    return to ? { to } : { skip: known ? MAIL_ADDRESS_SKIPS[kind] : "the recipient's address is not one email address that reaches someone" };
}
// A send's line on the run: sent, or not / may have been by the send's outcome (sendOutcome.js outcomeOfSend — the one
// at-most-once rule; the engine hands it in, so this module stays the screen's too).
export function mailRunWords(kind, outcome = 'sent', status = null) {
    const whom = ownKey(MAIL_KIND_WORDS, kind) ? MAIL_KIND_WORDS[kind] : 'its recipient';
    if (outcome === 'sent') return `sent to ${whom}`;
    if (outcome === 'refused') return Number.isInteger(status) ? `not sent to ${whom} — the mail service refused it (${status})` : `not sent to ${whom} — the mail service is not set up`;
    return `may have been sent to ${whom} — the mail service did not confirm it`;
}
// A run's words are its parts joined by ' · ' (the engine's one join); a part holding the separator — a typed name in a
// skip's words — is kept one line (state §0.343; Jeff, 8 Dec: "Clean run lines").
export const RUN_SEPARATOR = ' · ';
// A rule's action the hourly alert job had no time left for in this workspace's share of the hour (state §0.348; guide
// §18b178): not started, said in its place as a skip — `${type}: skipped — ${TIME_RAN_OUT_WORDS}` — each action after it too.
export const TIME_RAN_OUT_WORDS = 'the hourly alert job\'s time for this workspace ran out';
// The same skip on an event a member's own write or the web form fired (state §0.358; guide §18b182): its rules' time is
// EVENT_RULES_MS (src/utils/alertShare.js), counted from the event.
export const EVENT_TIME_RAN_OUT_WORDS = 'the time this event\'s rules have ran out';
export const runPart = (s) => String(s ?? '').split(RUN_SEPARATOR).join(', ');
// A run's words, a line each, as the engine joins them; a sent mail's line is information, every other one a warning; a
// skipped action's line says so (the engine's `${type}: skipped — ${reason}`).
const MAIL_SENT_LINE = 'send_email: sent to ';
const SKIP_LINE = /^[a-z_]+: skipped — /;
export const runLines = (text) => storedLines(String(text ?? '').split(RUN_SEPARATOR).map((s) => s.trim()).filter(Boolean)).map((t) => ({ text: t, sent: t.startsWith(MAIL_SENT_LINE), skipped: SKIP_LINE.test(t) }));

// An action that failed on our side — a statement the database refused, a read that did not answer — in fixed words (state
// §0.428): the run held the error's own text, a failed statement's SQL and every value it was to write. The engine logs it.
const ACTION_FAILED_WORDS = {
    create_task:  'the task could not be saved',
    send_email:   'not sent — the recipient could not be read',
    update_field: 'the deal could not be changed',
};
export const actionFailedWords = (type) => (ownKey(ACTION_FAILED_WORDS, type) ? ACTION_FAILED_WORDS[type] : 'it could not be done');
export const RULE_FAILED_WORDS = 'the rule could not be run';
// A condition on probability for a deal with none set asks its stage's own figure (state §0.437), and the stages did not answer.
export const STAGES_UNREAD_WORDS = 'not run — your stages could not be read, so its condition on probability was not checked';
// A run stored before that, or before §0.343, read the same way: a statement's text, and what a separator inside it split
// off, is those words; the mail service's own answer is its status (before §0.343 a line named no action).
const RAW_STATEMENT = /^(?:([a-z_]+): )?Failed query: /;
const RAW_MAIL = /^(?:send_email: )?Resend API returned (\d+)/;
const mailAnswerWords = (status) => `send_email: ${/^4/.test(status) ? 'not sent — the mail service refused it' : 'may have been sent — the mail service did not confirm it'} (${status})`;
function storedLines(lines) {
    const out = [];
    let inRaw = false;
    for (const l of lines) {
        const raw = RAW_STATEMENT.exec(l), mail = RAW_MAIL.exec(l);
        if (raw) { out.push(raw[1] ? `${raw[1]}: ${actionFailedWords(raw[1])}` : RULE_FAILED_WORDS); inRaw = true; continue; }
        if (mail) { out.push(mailAnswerWords(mail[1])); inRaw = true; continue; }
        if (inRaw && !ACTION_PART.test(l)) continue;
        inRaw = false;
        out.push(l);
    }
    return out;
}

// A run's status — one rule, the engine's write and the screen's reading of a stored run (state §0.344; OPEN_ITEMS "Left by
// §0.343" (m), (z); Jeff, 9 Dec: "Skipped, grey dot", "Read them the same", "Fix (m) too", "Partly done"): an action that
// failed — a throw, or one that answered an error (a webhook that never reached its endpoint) — Error; none done and one
// skipped, Skipped; some done and some skipped, Partly done; else Success. A run whose conditions were not met is stored
// Skipped by the engine before any action.
const countOf = (n) => (Number.isInteger(n) && n > 0 ? n : 0);
export function runStatusOf({ failed = false, done = 0, skipped = 0 } = {}) {
    if (failed === true) return 'error';
    if (countOf(skipped) > 0) return countOf(done) > 0 ? 'partial' : 'skipped';
    return 'success';
}
// A stored run as the screen reads it: a Success stored before §0.344 holding a skip line is read by the rule (Jeff: "Read
// them the same"), and one holding a webhook's line that is no skip reads Error — before §0.344 a webhook wrote a line only
// when it failed (Jeff: "Read them as Error"), and since §0.346 only when it was not answered 200–299 (a run the engine
// stores Error); every other status as stored. Nothing stored is rewritten.
const WEBHOOK_LINE = 'webhook: ';
export function runStatusShown(run) {
    const stored = String(run?.status ?? '');
    if (stored !== 'success') return stored;
    const lines = runLines(run.error);
    const failed = lines.some((l) => l.text.startsWith(WEBHOOK_LINE) && !l.skipped);
    return runStatusOf({ failed, done: run.actionsExecuted, skipped: lines.filter((l) => l.skipped).length });
}
const RUN_STATUS_WORDS = { success: 'Success', partial: 'Partly done', skipped: 'Skipped', error: 'Error' };
export const runStatusWords = (status) => (ownKey(RUN_STATUS_WORDS, status) ? RUN_STATUS_WORDS[status] : String(status ?? ''));

// A rule's Slack post, how it ended, in the run's words (state §0.344; Jeff, 9 Dec: "Fix it in this batch") — sendSlackToOrg's
// `said`: not connected or switched off, a skip's reason; every other ending an Error's — known not posted, or it may have
// been. An ending not said is not known.
export function slackRunWords({ outcome, why = null, status = null } = {}) {
    if (outcome === 'off') return why === 'disabled' ? 'Slack is switched off for this workspace' : why === 'alert' ? 'this alert is not one the workspace posts to Slack' : 'Slack is not connected for this workspace';
    if (outcome === 'refused') {
        if (why === 'settings') return "not posted — the workspace's Slack settings could not be read";
        if (why === 'address') return 'not posted — the saved Slack address is not a Slack webhook';
        return Number.isInteger(status) ? `not posted — Slack refused it (${status})` : 'not posted — Slack refused it';
    }
    return 'may have been posted — Slack did not confirm it';
}

export function taskFromAction(action, triggerEvent, data, { id } = {}) {
    const p = (action && action.params && typeof action.params === 'object') ? action.params : {};
    const d = data && typeof data === 'object' ? data : {};
    const subject = eventSubject(d);
    const title = oneLine(mergedOr(str(p.title, 500), `Follow up — ${subject || triggerEvent}`, d));   // the default never merged (state §0.331)
    const assignedTo = str(p.assignedTo, 255) || null;
    const priority = TASK_PRIORITIES.includes(p.priority) ? p.priority : 'Medium';
    const dealId = dealIdOfEvent(triggerEvent, d);
    // A follow-up of a task stands on the task's account (state §0.339): a task logged on an account with no deal made
    // a follow-up on nothing — no rail, no warmth. Checked live in the org where it is written (dispatch-automations).
    return {
        id:            id || `task_auto_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title,
        description:   p.notes ? renderMerge(str(p.notes, 5000), d) : null,
        type:          str(p.type, 100) || 'Follow-up',
        status:        'Open',
        completed:     false,
        priority,
        assignedTo,
        dueDate:       null,   // ruleDueDay, once whose task it is is known (the engine)
        opportunityId: dealId,
        relatedTo:     dealId,
        accountId:     triggerOf(triggerEvent)?.entity === 'task' ? (d.account_id || null) : null,
    };
}

// ── The update_field action ───────────────────────────────────────────────────
// What a rule may write on an opportunity. NOT stage (a stage move must go
// through the endpoint: stage history, the stage clock, the Slack events),
// NOT the org, the owner or the rep (ownership is stamped from the roster,
// 18b22), NOT the money. Additive by design — add a column here, not at the
// call site.
export const UPDATABLE_OPPORTUNITY_FIELDS = Object.freeze({
    forecastCategory: 'string',
    probability:      'int',
    nextSteps:        'string',
    vertical:         'string',
    territory:        'string',
    team:             'string',
});
// What the panel offers — a SELECT over the allowlist, so a rule can never
// name a column the engine refuses (the first update_field rule saved on dev
// carried params {} — a typed field, or none, and nothing was written).
export const UPDATABLE_FIELD_OPTIONS = Object.freeze([
    Object.freeze({ key: 'forecastCategory', label: 'Forecast category (commit, best case, pipeline, omit)' }),
    Object.freeze({ key: 'probability',      label: 'Probability (a whole number, 0–100)' }),
    Object.freeze({ key: 'nextSteps',        label: 'Next steps' }),
    Object.freeze({ key: 'vertical',         label: 'Vertical' }),
    Object.freeze({ key: 'territory',        label: 'Territory' }),
    Object.freeze({ key: 'team',             label: 'Team' }),
]);

/**
 * → { ok: true, field, value } for an allowlisted field with a value the
 * column can hold; { ok: false, reason } otherwise. Never a column name the
 * rule made up.
 */
export function updateFieldPatch(params) {
    const p = params && typeof params === 'object' ? params : {};
    // Opportunities are the only entity; a rule saved without naming one means it.
    if ((p.entity || 'opportunity') !== 'opportunity') return { ok: false, reason: 'unsupported entity' };
    const field = str(p.field, 64);
    const kind = Object.prototype.hasOwnProperty.call(UPDATABLE_OPPORTUNITY_FIELDS, field) ? UPDATABLE_OPPORTUNITY_FIELDS[field] : null;
    if (!kind) return { ok: false, reason: `field "${field || '(blank)'}" cannot be set by a rule` };
    if (kind === 'int') {
        const { value } = (typeof p.value === 'string' ? probabilityOfCell : probabilityOf)(p.value);   // the one rule (state §0.300): 50.5 was rounded, a space read as 0
        if (value == null) return { ok: false, reason: `${field} must be a whole number from 0 to 100` };
        return { ok: true, field, value };
    }
    if (field === 'forecastCategory') {
        const { value } = categoryToStore(p.value);   // one of the four, as the deal window stores it (state §0.301): any word at all was stored, and counted as Pipeline
        return value === undefined ? { ok: false, reason: `${field} must be commit, best case, pipeline or omit` } : { ok: true, field, value };
    }
    // The column's own length (state §0.335; Jeff, 7 Dec: "Refuse in words"): Vertical, Territory and Team are varchar(255), and
    // a longer value failed the deal's update on every firing — the run an error, the deal unchanged. Refused here, so the
    // rule's Save says it and the engine skips a stored one with this reason; Next steps (text) keeps its cut at 500.
    const max = STRING_FIELD_MAX[field];
    const typed = typeof p.value === 'string' ? p.value.trim() : p.value == null ? '' : String(p.value).trim();
    if (max && charCount(typed) > max) return { ok: false, tooLong: true, reason: `${updatableLabelOf(field)} can be at most ${max} characters` };
    const value = max ? typed : str(p.value, 500);   // a held-to-column value is written whole, never cut by UTF-16 units
    return { ok: true, field, value: value || null };
}

// The update_field text fields a varchar holds, by its length (columnFit.js COLUMN_MAX, held to db/schema.ts by THE GUARD).
export const STRING_FIELD_MAX = Object.freeze({
    vertical:  COLUMN_MAX['opportunities.vertical'],
    territory: COLUMN_MAX['opportunities.territory'],
    team:      COLUMN_MAX['opportunities.team'],
});
const updatableLabelOf = (field) => UPDATABLE_FIELD_OPTIONS.find((o) => o.key === field)?.label || field;

/**
 * A rule's save refused for an update_field value longer than its column (state §0.335), or null: each update_field
 * action the body sends, unless the stored rule holds an update_field action of that field and that very value — one
 * stored before this rule is never asked again (the engine skips it on the run, saying why). → { status: 400, error, field }.
 */
export function updateFieldsRefused(actions, heldActions) {
    const held = new Set((Array.isArray(heldActions) ? heldActions : [])
        .filter((a) => a && a.type === 'update_field' && a.params && typeof a.params === 'object')
        .map((a) => JSON.stringify([String(a.params.field ?? ''), String(a.params.value ?? '')])));
    for (const a of Array.isArray(actions) ? actions : []) {
        if (!a || a.type !== 'update_field') continue;
        const patch = updateFieldPatch(a.params);
        if (patch.ok || !patch.tooLong) continue;
        if (held.has(JSON.stringify([String(a.params?.field ?? ''), String(a.params?.value ?? '')]))) continue;
        return { status: 400, error: patch.reason + '.', field: 'actions' };
    }
    return null;
}

/**
 * A rule's save refused for a send_email whose To is not sent as written (state §0.343; Jeff, 8 Dec: "Say To isn't
 * merged", "Refuse at Save too"), or null: the To is sent as typed — never merged, so no record's words pick whom a rule
 * mails (mailRecipient) — and it is one address alone or the send is skipped (mailAddressCheck). A To holding a merge
 * field, or one that is not one address, is refused naming the action — unless the stored rule holds a send_email of that
 * very To: one saved before this rule is never asked again (the engine skips it on the run, saying why). A blank To is
 * mailRecipient's rule. → { status: 400, error, field: 'actions' }.
 */
export function mailTosRefused(actions, heldActions) {
    const toOf = (a) => str(a.params?.to, Infinity);
    const held = new Set((Array.isArray(heldActions) ? heldActions : []).filter((a) => a && a.type === 'send_email').map(toOf));
    const list = Array.isArray(actions) ? actions : [];
    for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a || a.type !== 'send_email') continue;
        const to = toOf(a);
        if (!to || held.has(to)) continue;
        if (to.includes('{{')) return { status: 400, error: `Send email (action ${i + 1}): the To is sent as typed — merge fields are not filled in it. Type an email address, or leave the To blank.`, field: 'actions' };
        if (!oneAddress(to)) return { status: 400, error: `Send email (action ${i + 1}): the To is not one email address that reaches someone. Type one email address, or leave the To blank.`, field: 'actions' };
    }
    return null;
}

// ── A rule's webhook (state §0.346; OPEN_ITEMS §1 item 7.6, batch B; Jeff, 9 Dec: "Check where it connects", "Error, say
// the status", "Admin-only when named", "One per rule", "Hide it from Managers") ─────────────────────────────────────────
// Its address is the one rule's (checkDestination, src/utils/outboundUrl.js): asked at a save where the save names it anew,
// and again by the one sender before every post. Only an Admin names one anew; a Manager keeps everything else of a rule,
// reads its address as its host alone, and sending that back keeps the stored one. A rule fires one webhook.
export const WEBHOOKS_PER_RULE = 1;
const isHook = (a) => !!a && typeof a === 'object' && a.type === 'webhook';
const hookUrl = (a) => (a.params && typeof a.params === 'object' ? a.params.url : undefined);
const hooksOf = (list) => (Array.isArray(list) ? list : []).map((a, i) => ({ a, n: i + 1 })).filter(({ a }) => isHook(a));
const urlKey = (v) => JSON.stringify(v ?? null);
const blankUrl = (v) => v == null || (typeof v === 'string' && !v.trim());

/** The webhooks a save names anew — an address the stored rule's webhooks do not hold, as written: [{ n, url }], n its place among all the actions. */
export function webhooksNamedAnew(actions, heldActions) {
    const held = new Set(hooksOf(heldActions).map(({ a }) => urlKey(hookUrl(a))));
    return hooksOf(actions).filter(({ a }) => !held.has(urlKey(hookUrl(a)))).map(({ a, n }) => ({ n, url: hookUrl(a) }));
}

/**
 * A save refused for its caller: a webhook address named anew by anyone but an Admin (Jeff: "Admin-only when named") —
 * a blank one names no address, and keeping, moving or removing one is never asked. → { status: 403, error, field } or null.
 */
export function webhookRoleRefused(actions, heldActions, role) {
    if (isAdmin(role)) return null;
    const anew = webhooksNamedAnew(actions, heldActions).find((h) => !blankUrl(h.url));
    return anew ? { status: 403, error: `Fire webhook (action ${anew.n}): only an Admin can set or change a webhook's endpoint URL.`, field: 'actions' } : null;
}

/**
 * A save refused for its webhooks: more than WEBHOOKS_PER_RULE where the stored rule held fewer (Jeff: "One per rule" — one
 * stored before keeps saving while its count does not grow), or an address named anew that is blank or that the one rule
 * refuses, in its words — never the address. One the stored rule holds is never asked again: the sender refuses it at
 * each run, said on the run. → { status: 400, error, field: 'actions' } or null.
 */
export function webhookUrlsRefused(actions, heldActions) {
    const hooks = hooksOf(actions);
    if (hooks.length > WEBHOOKS_PER_RULE && hooks.length > hooksOf(heldActions).length) {
        return { status: 400, error: `Fire webhook (action ${hooks[WEBHOOKS_PER_RULE].n}): a rule fires one webhook — this one fires one already (action ${hooks[0].n}). For a second endpoint, make another rule on the same trigger.`, field: 'actions' };
    }
    for (const { n, url } of webhooksNamedAnew(actions, heldActions)) {
        if (blankUrl(url)) return { status: 400, error: `Fire webhook (action ${n}): an endpoint URL is required.`, field: 'actions' };
        const checked = checkDestination(url);
        if (!checked.ok) return { status: 400, error: `Fire webhook (action ${n}): ${checked.error}`, field: 'actions' };
    }
    return null;
}

/**
 * The actions as a save stores them (state §0.358): a webhook's address named anew as the one rule writes it — trimmed and
 * parsed, as an audit stream's and a subscription's are — and one the stored rule holds exactly as held. Asked after the
 * refusals above; an address the rule would refuse is left as written.
 */
export function webhookUrlsStored(actions, heldActions) {
    const anew = new Set(webhooksNamedAnew(actions, heldActions).map(({ n }) => n));
    if (!anew.size) return actions;
    return actions.map((a, i) => {
        const checked = anew.has(i + 1) ? checkDestination(hookUrl(a)) : null;
        return checked?.ok ? { ...a, params: { ...a.params, url: checked.value } } : a;
    });
}

/**
 * A webhook's address as a Manager reads it (Jeff: "Hide it from Managers"): its scheme and host — a path or a query can be
 * a key. Only an address that is text is masked: none, a blank or a value that is no text is shown as stored, so a
 * Manager's unchanged send-back is the stored value itself (the review's finding: '' sent back for none read as named anew).
 */
export function maskedWebhookUrl(url) {
    if (typeof url !== 'string' || !url.trim()) return url;
    // An address the one rule refuses is shown as … alone — its host could read as one that passes (a user name and
    // password taken off), and the editor says beside it that it is not sent (webhookAddressWords; the review's finding).
    if (!checkDestination(url).ok) return MASKED_REFUSED;
    try { const u = new URL(String(url).trim()); return `${u.protocol}//${u.host}/…`; } catch { return '…'; }
}

/** A rule as a caller reads it: an Admin's whole; anyone else's with each webhook's address masked. */
export function ruleShownTo(rule, role) {
    if (isAdmin(role) || !rule || typeof rule !== 'object' || !Array.isArray(rule.actions) || !rule.actions.some(isHook)) return rule;
    return { ...rule, actions: rule.actions.map((a) => (isHook(a) && a.params && typeof a.params === 'object' ? { ...a, params: { ...a.params, url: maskedWebhookUrl(a.params.url) } } : a)) };
}

/**
 * A save by anyone but an Admin, read back: a webhook whose address is what that caller was shown of one the stored rule
 * holds keeps the stored address (each held one once, in order) — an unchanged send-back is never a change.
 */
export function webhookUrlsUnmasked(actions, heldActions, role) {
    if (isAdmin(role) || !Array.isArray(actions)) return actions;
    const pool = hooksOf(heldActions).map(({ a }) => hookUrl(a)).filter((u) => typeof u === 'string');
    return actions.map((a) => {
        if (!isHook(a)) return a;
        const url = hookUrl(a);
        const k = pool.findIndex((h) => h !== url && maskedWebhookUrl(h) === url);
        if (k < 0) return a;
        const [stored] = pool.splice(k, 1);
        return { ...a, params: { ...a.params, url: stored } };
    });
}

/**
 * A save by anyone but an Admin refused where what they were shown cannot say which stored address they kept: the stored
 * rule holds two or more webhooks on one host (shown alike) and the save keeps some of them but not all — read back by
 * order it could keep the one they removed (the review's finding). Keeping them all, or none, is never asked; an Admin,
 * who reads them whole, never. → { status: 400, error, field: 'actions' } or null.
 */
export function webhookSendBackRefused(actions, heldActions, role) {
    if (isAdmin(role) || !Array.isArray(actions)) return null;
    const byMask = new Map();
    for (const { a } of hooksOf(heldActions)) {
        const url = hookUrl(a);
        if (typeof url !== 'string' || !url.trim()) continue;
        const m = maskedWebhookUrl(url);
        byMask.set(m, (byMask.get(m) || 0) + 1);
    }
    for (const [mask, held] of byMask) {
        if (held < 2) continue;
        const sent = hooksOf(actions).filter(({ a }) => hookUrl(a) === mask).length;
        const where = mask === MASKED_REFUSED ? 'addresses the app does not post to' : hostOf(mask);
        if (sent > 0 && sent < held) return { status: 400, error: `Fire webhook: this rule holds ${held} webhooks to ${where}, shown alike — an Admin removes one of them.`, field: 'actions' };
    }
    return null;
}

/**
 * The words beside a webhook's address in the editor: the one rule's refusal of an address that is not blank, and — where
 * the stored rule holds that very address — that the engine does not post to it. → words, or null.
 */
export const MASKED_REFUSED = '…';
export function webhookAddressWords(url, heldActions) {
    if (blankUrl(url)) return null;
    const heldHere = hooksOf(heldActions).some(({ a }) => urlKey(hookUrl(a)) === urlKey(url));
    if (url === MASKED_REFUSED && heldHere) return "The address saved for this webhook is not one the app posts to. This rule's webhook is not sent until an Admin changes it.";
    const checked = checkDestination(url);
    if (checked.ok) return null;
    return heldHere ? `${checked.error} This rule's webhook is not sent until the address is changed.` : checked.error;
}

/** A rule's audit words for its webhooks, by host alone: on a create, those it fires; on an edit, those it changed. */
export function webhookAuditWords(actions, heldActions = null) {
    const hosts = (list) => hooksOf(list).map(({ a }) => (blankUrl(hookUrl(a)) ? 'no address' : hostOf(hookUrl(a))));
    const now = hosts(actions);
    if (heldActions === null) return now.length ? ` · webhook to ${now.join(', ')}` : '';
    const was = hosts(heldActions);
    const sameUrls = JSON.stringify(hooksOf(actions).map(({ a }) => urlKey(hookUrl(a)))) === JSON.stringify(hooksOf(heldActions).map(({ a }) => urlKey(hookUrl(a))));
    if (sameUrls) return '';
    if (!was.length) return ` · webhook to ${now.join(', ')} added`;
    if (!now.length) return ` · webhook to ${was.join(', ')} removed`;
    return ` · webhook moved from ${was.join(', ')} to ${now.join(', ')}`;
}

// How a run's webhook line reads where the run is shown: the engine's own words since §0.346 as written; a line written
// before (fetch's own text — it can carry the address) in fixed words. Nothing stored is rewritten.
export const WEBHOOK_OLD_LINE = 'webhook: failed — the endpoint did not confirm it';
// Every line the engine writes for a webhook since §0.346, built from the sender's own list of endings (OUTBOUND_WHYS) so
// the two cannot drift (the review's finding): each why, an unknown why, and the words for an ending not read.
const WEBHOOK_SAID = new Set([
    'skipped — no url',
    ...Object.entries(OUTBOUND_WHYS).flatMap(([outcome, whys]) => [...whys, 'other'].map((why) => outboundSaid({ outcome, why }))),
    outboundSaid({}),
]);
const ANSWERED_SAID = /^the endpoint answered \d{3}( — redirects are not followed)?$/;
// A part that starts an action's own line. Before §0.343 the parts were joined raw, so an old webhook line's text could
// hold the separator: what follows it up to the next action's line is that same old line, and goes with it.
const ACTION_PART = new RegExp(`^(${RULE_ACTIONS.join('|')}): `);
export function runErrorShown(text) {
    if (text == null || text === '') return text;
    const out = [];
    let inOld = false;
    for (const part of String(text).split(RUN_SEPARATOR)) {
        const t = part.trim();
        if (inOld && !ACTION_PART.test(t)) continue;
        inOld = false;
        if (!t.startsWith(WEBHOOK_LINE)) { out.push(part); continue; }
        const said = t.slice(WEBHOOK_LINE.length);
        if (WEBHOOK_SAID.has(said) || ANSWERED_SAID.test(said)) { out.push(part); continue; }
        out.push(WEBHOOK_OLD_LINE);
        inOld = true;
    }
    return out.join(RUN_SEPARATOR);
}

// What a condition compares for a field: a forecast category in any of its spellings is one (state §0.301) — a rule that sets
// 'Best Case' stores best_case, and one that asks for 'Best Case' means it.
export const conditionText = (field, v) => (field === 'forecast_category' ? categoryOf({ forecastCategory: v }) ?? v : v);

// ── The task action's assignee (state §0.126) ────────────────────────────────
// The panel picks the assignee from the org's roster and stores BOTH the
// user's id and their name: the engine owns the task by the id when that id
// is an ACTIVE member of the EVENT'S org (rename-proof, never ambiguous); a
// member there who is not active hands it to the record's owner while active,
// else none, said on the run (state §0.308), and so does an id of no member here
// (state §0.428). A rule saved before the picker names its assignee by name alone.

/** A saved name with no single roster match is kept as a `name:` value so the select never blanks a rule. */
const nameValue = (name) => 'name:' + name;

/**
 * → { value, options } for the Assign-to select: '' is the default (the record's
 * owner, by app id — state §0.305), a roster id picks that user, and a saved name
 * that matches no single active user is offered as itself, "by name".
 *
 * Since §0.366 (Q4, "Screen only") the members offered are the task rail's — every
 * member who may own records named anew, active and joined, namesakes told apart
 * (ownerPicks.js taskOwnerOptionsOf): an open invitation was offered, and the run
 * handed its task on. A member the rule holds by id whom they leave out (deactivated,
 * not yet joined) is drawn under their own name, disabled — seen, never picked anew
 * (state §0.320); an untouched save keeps it.
 */
export function assigneeOptions(roster, params) {
    const all = (Array.isArray(roster) ? roster : []).filter(u => u && u.id);
    const offered = taskOwnerOptionsOf(all).map(o => ({ value: o.value, label: o.label }));
    const rows = offered.map(o => all.find(u => u.id === o.value)).filter(Boolean);
    const options = [{ value: '', label: "The record's owner (default)" }, ...offered];
    const p = params && typeof params === 'object' ? params : {};
    const id = str(p.assignedToId, 64);
    const name = str(p.assignedTo, 255);
    let value = '';
    if (id && rows.some(u => u.id === id)) value = id;
    // One the id names who is not offered, or no member at all: as itself — never whoever bears the name (state §0.429).
    else if (id) {
        const member = all.find(u => u.id === id);
        value = id;
        options.push({ value: id, label: `${String(member?.name ?? '').trim() || name || 'Someone'} (${member ? 'not an active member' : 'no longer a member'} — the task goes to the record's owner)`, disabled: true });
    }
    else if (name) {
        // Read as the engine reads it: over every member, one whose access is off too (state §0.429).
        const byName = all.filter(u => String(u.name ?? '').trim().toLowerCase() === name.toLowerCase());
        if (byName.length === 1 && rows.includes(byName[0])) value = byName[0].id;
        // Held, so drawn disabled — seen, never picked anew (state §0.320).
        else { value = nameValue(name); options.push({ value, label: byName.length === 1 ? `${name} (not an active member — the task goes to the record's owner)` : heldWords(name, byName.length ? 'more than one member has this name' : 'not in your member list'), disabled: true }); }
    }
    return { value, options };
}

/** The params a chosen select value stores: both keys, always, so a stale pair never survives a change. */
export function assigneeParams(value, roster) {
    const v = String(value ?? '');
    if (!v) return { assignedTo: '', assignedToId: '' };
    if (v.startsWith('name:')) return { assignedTo: v.slice(5), assignedToId: '' };
    const u = (Array.isArray(roster) ? roster : []).find(r => r && r.id === v);
    return u ? { assignedTo: String(u.name), assignedToId: u.id } : { assignedTo: '', assignedToId: '' };
}

// ── The send_slack action's message (state §0.132) ───────────────────────────
// §0.127 posted the Admin's rendered text alone. The pipeline alerts post
// Block Kit — a section, a context line, a button — and a rule's post now
// takes the same shape: the message is the section (the Admin's own words,
// rendered), the context line names the rule, the trigger and the record it
// fired for, and the button opens the app. `text` is the message as the
// section has it — the notification preview and the fallback for a client
// without blocks, parsed as mrkdwn like the section, so escaped like it.
// Pure, so the shape is a unit test; send-slack.mjs wraps it as a template.
// The one escape for Slack's mrkdwn (src/utils/escapeMarkup.js, state §0.329).
const mrkdwn = escapeMrkdwn;

// Read as written (state §0.330; Jeff, 4 Dec: "All but rule messages", "Yes, verbatim the whole post"): the sender marks
// every mrkdwn text object verbatim — a bare URL or a plain mention in it is text. The message section alone says
// `false` on an event of the org's own (a member's act, or the hourly job on the org's records: `outside: false`), so a
// link the Admin wrote into the rule stays a link; on an event from outside the org (`outside` — the web form's lead, or
// a rep's Convert of one, Jeff: "Verbatim it") the whole message is verbatim, the Admin's words with the visitor's. A
// call that says neither is verbatim: one that forgets is never less. The context line says nothing: verbatim always.
export function automationSlackMessage({ message, ruleName, triggerLabel, subject, appUrl, outside } = {}) {
    const text = cutText(str(message, Infinity), 3000) || 'Automation fired';
    const context = cutMrkdwn([
        ruleName ? `Automation: *${mrkdwn(cutText(oneLine(ruleName), 200))}*` : 'Automation',
        triggerLabel ? mrkdwn(cutText(oneLine(triggerLabel), 200)) : null,
        subject ? mrkdwn(cutText(oneLine(subject), 200)) : null,
    ].filter(Boolean).join(' · '), 3000);   // three escaped pieces of 200 can pass 3,000 (state §0.329)
    // Cut after its escape (state §0.329): an escape grows a '<' four times, and a section over 3,000 is refused.
    const section = cutMrkdwn(mrkdwn(text), 3000);
    const blocks = [
        { type: 'section', text: { type: 'mrkdwn', text: section, verbatim: outside !== false } },
        { type: 'context', elements: [{ type: 'mrkdwn', text: context }] },
    ];
    if (appUrl) blocks.push({ type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: 'Open Accelerep →' }, url: String(appUrl), action_id: 'open_app' }] });
    // The notification preview is mrkdwn too (state §0.329): a merge field's '<!channel>' is no mention there either.
    return { text: section, blocks };
}
