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

import { isoLocal } from './dateLocal.js';
import { probabilityOf, probabilityOfCell } from './dealProbability.js';
import { categoryOf, categoryToStore } from './stages.js';
import { escapeMrkdwn, cutMrkdwn } from './escapeMarkup.js';
import { charCount, COLUMN_MAX } from './columnFit.js';
import { oneAddress } from './orgIdentity.js';   // one address alone (state §0.343)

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
// below emit both, the engine reads a condition on either, and the editor does not offer them (an id is no choice).
export const EVENT_KEYS = Object.freeze(['id', 'owner_id']);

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
        forecast_category:     o.forecastCategory ?? null,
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

/** The deal or lead an event is about, for a default title. */
export const eventSubject = (data) => {
    const d = data || {};
    return d.opportunity_name || d.account
        || [d.first_name, d.last_name].filter(Boolean).join(' ') || d.company
        || d.title || null;
};

// ── The create_task action ────────────────────────────────────────────────────
export const TASK_PRIORITIES = Object.freeze(['Low', 'Medium', 'High']);
// A due date is a day on a wall calendar (the dateLocal rule) — formatted
// locally, which on the server that runs the engine is UTC.
const isoDate = (d) => isoLocal(new Date(d));

/**
 * The task row a create_task action produces for this event — everything but
 * orgId and ownerId, which the engine stamps: the picker's member, or the member
 * the rule's name finds, while an active member here; else — or with no name —
 * the record's owner by app id while active, else none, said on the run (state
 * §0.305, §0.308). The engine then sets assignedTo to whoever it stamps.
 *   - title / notes are rendered with the event's merge fields
 *   - dueOffsetDays: whole days from now (0 = today); blank or negative → no due date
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
export const runPart = (s) => String(s ?? '').split(RUN_SEPARATOR).join(', ');
// A run's words, a line each, as the engine joins them; a sent mail's line is information, every other one a warning; a
// skipped action's line says so (the engine's `${type}: skipped — ${reason}`).
const MAIL_SENT_LINE = 'send_email: sent to ';
const SKIP_LINE = /^[a-z_]+: skipped — /;
export const runLines = (text) => String(text ?? '').split(RUN_SEPARATOR).map((s) => s.trim()).filter(Boolean).map((t) => ({ text: t, sent: t.startsWith(MAIL_SENT_LINE), skipped: SKIP_LINE.test(t) }));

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
// when it failed (Jeff: "Read them as Error"); every other status as stored. Nothing stored is rewritten.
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
    if (outcome === 'off') return why === 'disabled' ? 'Slack is switched off for this workspace' : 'Slack is not connected for this workspace';
    if (outcome === 'refused') {
        if (why === 'settings') return "not posted — the workspace's Slack settings could not be read";
        if (why === 'address') return 'not posted — the saved Slack address is not a Slack webhook';
        return Number.isInteger(status) ? `not posted — Slack refused it (${status})` : 'not posted — Slack refused it';
    }
    return 'may have been posted — Slack did not confirm it';
}

export function taskFromAction(action, triggerEvent, data, { now = new Date(), id } = {}) {
    const p = (action && action.params && typeof action.params === 'object') ? action.params : {};
    const d = data && typeof data === 'object' ? data : {};
    const subject = eventSubject(d);
    const title = mergedOr(str(p.title, 500), `Follow up — ${subject || triggerEvent}`, d);   // the default never merged (state §0.331)
    const offset = num(p.dueOffsetDays);
    const dueDate = offset !== null && offset >= 0 ? isoDate(now.getTime() + Math.floor(offset) * 86400000) : null;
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
        dueDate,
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

// What a condition compares for a field: a forecast category in any of its spellings is one (state §0.301) — a rule that sets
// 'Best Case' stores best_case, and one that asks for 'Best Case' means it.
export const conditionText = (field, v) => (field === 'forecast_category' ? categoryOf({ forecastCategory: v }) ?? v : v);

// ── The task action's assignee (state §0.126) ────────────────────────────────
// The panel picks the assignee from the org's roster and stores BOTH the
// user's id and their name: the engine owns the task by the id when that id
// is an ACTIVE member of the EVENT'S org (rename-proof, never ambiguous); a
// member there who is not active hands it to the record's owner while active,
// else none, said on the run (state §0.308); an id of no member here falls back
// to the name — the §0.124 contract — so a rule saved before the picker behaves
// as it did.

/** A saved name with no single roster match is kept as a `name:` value so the select never blanks a rule. */
const nameValue = (name) => 'name:' + name;

/**
 * → { value, options } for the Assign-to select: '' is the default (the record's
 * owner, by app id — state §0.305), a roster id picks that user, and a saved name
 * that matches no single active user is offered as itself, "by name".
 */
export function assigneeOptions(roster, params) {
    const rows = (Array.isArray(roster) ? roster : [])
        .filter(u => u && u.id && u.name && u.active !== false)
        .sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { sensitivity: 'base' }) || String(a.id).localeCompare(String(b.id)));
    const options = [{ value: '', label: "The record's owner (default)" }, ...rows.map(u => ({ value: u.id, label: String(u.name) }))];
    const p = params && typeof params === 'object' ? params : {};
    const id = str(p.assignedToId, 64);
    const name = str(p.assignedTo, 255);
    let value = '';
    if (id && rows.some(u => u.id === id)) value = id;
    else if (name) {
        const byName = rows.filter(u => String(u.name).trim().toLowerCase() === name.toLowerCase());
        if (byName.length === 1) value = byName[0].id;
        // Held, so drawn disabled — seen, never picked anew (state §0.320).
        else { value = nameValue(name); options.push({ value, label: `${name} (by name — ${byName.length ? 'more than one user' : 'not in the roster'})`, disabled: true }); }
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
    const text = str(message, 3000) || 'Automation fired';
    const context = cutMrkdwn([
        ruleName ? `Automation: *${mrkdwn(str(ruleName, 200))}*` : 'Automation',
        triggerLabel ? mrkdwn(str(triggerLabel, 200)) : null,
        subject ? mrkdwn(str(subject, 200)) : null,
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
