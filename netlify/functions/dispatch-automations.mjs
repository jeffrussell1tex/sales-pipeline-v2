/**
 * dispatch-automations.mjs
 *
 * Automation rules engine — called, and waited for, by other Netlify functions
 * when CRM events occur (opportunity saved, lead created, a task completed,
 * and — since state §0.124 — the hourly pipeline-alerts job's stalled-deal
 * signals: opportunity.silent / .stuck / .close_lapsed).
 *
 * Usage:
 *   import { dispatchAutomations } from './dispatch-automations.mjs';
 *   await dispatchAutomations(orgId, 'opportunity.stage_changed', dealEventData(row, { from_stage, to_stage }));
 *
 * ALWAYS AWAITED (state §0.358; guide §18b182; THE GUARD, tests/awaited-work.test.mjs): Netlify freezes a function the
 * moment it answers, so a run started and not waited for ran minutes late — its webhook "no connection within 4 s" — or
 * never (seen 15 Dec). It never throws, and it is bounded: an event's rules have EVENT_RULES_MS.
 *
 * The vocabulary, the payload builders and the action builders live in
 * src/utils/automationEvents.js (pure) — shared with the Settings panel so the
 * condition builder offers the fields an event actually carries. A trigger
 * not in that vocabulary fires NOTHING (fail closed; a typo at a call site
 * must not silently match a rule saved under another name).
 *
 * Org scoping: the rules are read by orgId, the run log and every action
 * write carry orgId, and the assignee's ownerId is resolved in THIS org. A blank
 * To is a lead's own address — never a web-form lead's (state §0.343) — else the record's owner; a blank assignee is the
 * record's owner while an active member here (state §0.305): the payload's
 * owner_id — built by the server from the stored row — read again by id in THIS
 * org, so another org's id is a miss. A picked assignee, or the member a typed
 * name finds, is read again by id too and owns the task only while active here;
 * one who is not hands it to the record's owner by that same rule, else it is
 * unassigned — said on the run either way (state §0.308; Jeff, 26 Nov: "B").
 *
 * An event from outside the org — the web form's lead, a stranger's every field, or a rep's Convert of one — is
 * dispatched with `{ outside: true }`: a rule's Slack post for it is read by Slack as written, the Admin's message too
 * (state §0.330; Jeff, 4 Dec: "Yes, verbatim the whole post", "Verbatim it"). Every other event is the org's own (a
 * member's act, or the hourly job on the org's records) and passes none: its rule message keeps the Admin's links.
 *
 * A rule's email with no To is never sent to a web-form lead's own address: skipped, said on the run, the rule's other
 * actions run (state §0.343; Jeff, 8 Dec: "Skip it, say why", "Every event, Convert too"). Every address a rule mails is
 * one address alone or the send is skipped in words; the run says whom each email was for by kind — the To typed, the
 * lead's own address, the record's owner — never the address, and each failed action in its place.
 *
 * Since state §0.428: an assignee picked by an id of no member here hands the task to the record's owner, never to whoever
 * bears the name; {{sales_rep}} and {{assigned_to}} — in a message, a condition and a webhook — are the owner's name now;
 * a rule's email to the To typed or to a lead is the org's (its name, its support email to reply to), one to the record's
 * owner the app's; an error's own text goes to the function log, the run says it in fixed words.
 */

import { db }          from '../../db/index.js';
import { automations, automationRuns, tasks, opportunities, users } from '../../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { sendEmail }   from './send-email.mjs';
import { sendSlackToOrg, slackTemplates } from './send-slack.mjs';
import { resolveOwnerId } from './_lib.mjs';
import { faultOf } from './_faults.mjs';
import { oneAddress, isPlaceholderEmail } from '../../src/utils/orgIdentity.js';
import { isOpenInvitation } from '../../src/utils/ownerPicks.js';
import { funnelInOrg, liveIdsInOrg } from './_links.mjs';
import { countedProbability } from '../../src/utils/dealProbability.js';
// Who an automation's email with no To reaches: the record's owner, by app id (state §0.305; the deal emails' rule, §0.304).
import { ownerToMail } from './_dealMail.mjs';
import {
    isAutomationTrigger, mergedOr, ruleDueDay, taskFromAction, updateFieldPatch, conditionText, eventSubject, triggerOf, dealIdOfEvent, mailRecipient,
    mailAddressCheck, mailRunWords, runPart, runStatusOf, slackRunWords, TIME_RAN_OUT_WORDS, EVENT_TIME_RAN_OUT_WORDS,
    oneLine, eventWords, ownerNameKey, actionFailedWords, RULE_FAILED_WORDS, STAGES_UNREAD_WORDS,
} from '../../src/utils/automationEvents.js';
// A run's deadline — the hourly alert job's (state §0.348), or an event's own (state §0.358): each action's worst case, priced
// by the one table the job prices a rule's chain by, and a mail's bound.
import { actionMs, EVENT_RULES_MS } from '../../src/utils/alertShare.js';
import { DB_STEP_MS, IDENTITY_MS, MAIL_TIMEOUT_MS } from '../../src/utils/jobTime.js';
import { orgIdentityWithin } from './_orgIdentity.mjs';
import { outcomeOfSend } from '../../src/utils/sendOutcome.js';   // a send known not sent, or that may have gone (state §0.342) — said on the run (§0.343)
import { escapeHtmlLines } from '../../src/utils/escapeMarkup.js';   // the one escape (state §0.329)
import { dayInZone } from '../../src/utils/dateLocal.js';
import { fitColumn } from '../../src/utils/columnFit.js';   // text the app builds, cut to its column (state §0.335)
// A rule's webhook (state §0.346): posted by the one sender, which checks the address again and dials only what it checked;
// how it ended said in fixed words — never the address, never the network's own text.
import { postOutbound } from './_outbound.mjs';
import { WEB_FORM_MARK } from '../../src/utils/webToLead.js';
import { outboundDelivered, outboundSaid } from '../../src/utils/outboundOutcome.js';

// ── Condition evaluation ──────────────────────────────────────────────────────
const ORDERS = ['gt', 'lt', 'gte', 'lte'];
// "equals" and its kin with no value ask for a deal with none set (state §0.429): never the figure it counts at.
const countsAt = (cond, data) => cond?.field === 'probability' && (ORDERS.includes(cond.operator) || (cond.operator !== 'exists' && String(cond.value ?? '').trim() !== ''))
    && Object.hasOwn(data, 'probability') && data.probability === null;
const asksCounted = (rules, data) => rules.some((r) => Array.isArray(r.conditions) && r.conditions.some((c) => countsAt(c, data)));
// UNREAD: the org's stages did not answer, which is never "no such figure" — a rule that asks it is an error on its run, said.
const UNREAD = Symbol('the stages could not be read');
const countedFor = (orgId, data) => funnelInOrg(orgId).then((stages) => countedProbability({ stage: data.stage }, stages), (e) => {
    console.warn(`dispatchAutomations: the stages of ${orgId} could not be read:`, faultOf(e));
    return UNREAD;
});
// Each condition: { field, operator, value }
// Operators: eq | neq | contains | gt | lt | gte | lte | exists
// `counted`: what a deal with no probability of its own counts at (state §0.437). It was read as 0, so "less than 30" ran for
// every one; with no such figure either, no comparison matches. "is not empty" asks the deal's own.
const evalCondition = (cond, data, counted = null) => {
    // Nothing stored is blank (state §0.429): it was read as the word "null", so "equals" with no value matched no record. A field
    // the event does not carry is not blank: it equals and contains nothing, and nor does a "contains" that names no text.
    const none = !Object.hasOwn(data, cond.field) || (cond.operator === 'contains' && cond.value == null);
    if (none && ['eq', 'contains'].includes(cond.operator)) return false;
    const raw = conditionText(cond.field, countsAt(cond, data) ? counted : data[cond.field]);
    if (raw === null && countsAt(cond, data) && ORDERS.includes(cond.operator)) return false;
    const val = conditionText(cond.field, cond.value);
    const text = (v) => String(v ?? '').toLowerCase();
    switch (cond.operator) {
        case 'eq':       return text(raw) === text(val);
        case 'neq':      return text(raw) !== text(val);
        case 'contains': return text(raw).includes(text(val));
        case 'gt':       return Number(raw) >  Number(val);
        case 'lt':       return Number(raw) <  Number(val);
        case 'gte':      return Number(raw) >= Number(val);
        case 'lte':      return Number(raw) <= Number(val);
        case 'exists':   return raw !== null && raw !== undefined && raw !== '';
        default:         return true;
    }
};

const evalConditions = (conditions, data, counted) => {
    if (!Array.isArray(conditions) || conditions.length === 0) return true;
    // The stages not read: a condition that is not met without them settles it; else nothing does.
    const known = counted === UNREAD ? conditions.filter((c) => !countsAt(c, data)) : conditions;
    if (!known.every((c) => evalCondition(c, data, counted))) return false;
    if (known.length < conditions.length) throw saidError(STAGES_UNREAD_WORDS);
    return true;
};

// ── Helpers ───────────────────────────────────────────────────────────────────
// A member by app id, in THIS org, read fresh — the record's owner (state §0.305), a rule's picked assignee or the member a typed
// name finds (state §0.308): whatever their status, which the caller asks; none for an id of no member here. A failed read
// throws: the action is an error on the run, nothing sent or made in its place. Until §0.305 a blank To
// went to the member bearing the record's rep NAME: after a rename, to nobody or to whoever took the old name.
async function ownerRowOf(ownerId, orgId) {
    const [row] = await db.select({ id: users.id, orgId: users.orgId, name: users.name, email: users.email, active: users.active, timezone: sql`${users.profile}->>'timezone'`, clerkUserId: users.clerkUserId, status: sql`${users.profile}->>'status'` })
        .from(users).where(and(eq(users.id, ownerId), eq(users.orgId, orgId)));
    return row || null;
}
// May take the task a rule names them for: active, and joined, as the editor offers them (state §0.429).
const mayTake = (m) => !!m && m.active !== false && !isOpenInvitation(m);

// An error whose words are the run's; any other is a fault of ours, said by actionFailedWords (state §0.428).
const saidError = (words) => Object.assign(new Error(words), { said: true });

// ── Action execution ──────────────────────────────────────────────────────────
const executeAction = async (action, orgId, triggerEvent, data, rule = {}, outside = false) => {
    switch (action.type) {

        case 'create_task': {
            // params: { title, notes, dueOffsetDays, assignedTo, priority, type }
            // The row is built by the pure module (rendered title, due date,
            // the deal link); ownership is stamped HERE from the org's roster.
            const row = taskFromAction(action, triggerEvent, data);
            // The task's account, as it stands in THIS org now (state §0.339): one merged away since is the one it was
            // merged into; one deleted or not of this org, none — never an id the org does not hold.
            if (row.accountId) row.accountId = (await liveIdsInOrg('account', [row.accountId], orgId)).get(row.accountId) || null;
            let ownerId = null, zone = null;   // whose task it is, and their zone
            let note = null;
            // The picker's id first (state §0.126): owned by that member when the id
            // is a member of THIS org — rename-proof, never ambiguous; an id of no member
            // here is an assignee who cannot take it, never a name to look up. Read again by
            // id, fresh: a picked member, or one a typed name finds, owns the task
            // only while active here (state §0.308).
            const pickedId = String(action.params?.assignedToId ?? '').trim();
            const byId = pickedId ? await ownerRowOf(pickedId, orgId) : null;
            let gone = null;   // why the assignee the rule names cannot take it
            if (mayTake(byId)) { ownerId = byId.id; zone = byId.timezone; row.assignedTo = byId.name; }
            else if (pickedId) gone = byId ? 'the rule\'s assignee is not an active member here' : 'the rule\'s assignee is not a member of this workspace';
            else if (row.assignedTo) {
                try {
                    const named = await resolveOwnerId(row.assignedTo, orgId);
                    const member = named ? await ownerRowOf(named, orgId) : null;
                    if (named === null) note = `no user named "${row.assignedTo}" — task left unassigned`;
                    else if (mayTake(member)) { ownerId = member.id; zone = member.timezone; row.assignedTo = member.name; }
                    else gone = `"${row.assignedTo}" is not an active member here`;
                } catch (e) {
                    if (!e?.ambiguous) throw e;
                    note = `"${row.assignedTo}" is ambiguous in this workspace — task left unowned`;
                }
            }
            // No assignee named — or the one named is not an active member here (state §0.308; Jeff, 26 Nov: "B"): the record's
            // owner, by app id, while an active member here (state §0.305); else unassigned. Said on the run either way.
            if (gone || (!byId && !row.assignedTo)) {
                row.assignedTo = null;
                const member = data.owner_id ? await ownerRowOf(data.owner_id, orgId) : null;
                if (member && member.active !== false) {
                    ownerId = member.id; zone = member.timezone; row.assignedTo = member.name;
                    if (gone) note = `${gone} — task given to the record's owner`;
                }
                else if (!data.owner_id) note = gone ? `${gone}, and the record has no owner — task left unassigned` : 'the record has no owner — task left unassigned';
                else note = gone ? `${gone}, nor is the record's owner — task left unassigned` : 'the record\'s owner is not an active member here — task left unassigned';
            }
            // Due so many days from today where the member it is for is — UTC's day for a task nobody owns (state §0.425).
            row.dueDate = ruleDueDay(action, dayInZone(new Date(), zone));
            // The title the rule built — its default with the record's own words, or the author's merged — cut to its
            // column (state §0.335): a longer one failed the insert whole, the run an error.
            await db.insert(tasks).values({ ...row, title: fitColumn(tasks.title, row.title), assignedTo: fitColumn(tasks.assignedTo, row.assignedTo), ownerId, orgId, createdAt: new Date(), updatedAt: new Date() });
            return { type: 'create_task', status: 'ok', taskId: row.id, note };
        }

        case 'send_email': {
            // params: { to, subject, body } — a blank "to" goes to a lead's own address — never a web-form lead's: an event from
            // outside is a skip, said on the run (state §0.343) — else the record's owner by app id (state §0.305).
            const p = action.params || {};
            const who = mailRecipient(triggerEvent, p, data, outside);
            if (who.skip) return { type: 'send_email', status: 'skipped', reason: who.skip };
            const member = who.to ? null : await ownerRowOf(who.ownerId, orgId);
            // An owner's address that cannot be mailed goes on to the check below, which says so (state §0.430).
            const to = who.to || ownerToMail({ ownerId: who.ownerId }, member, orgId)?.email || (member?.active === false || isPlaceholderEmail(member?.email) ? null : member?.email);
            if (!to) return { type: 'send_email', status: 'skipped', reason: !member ? 'the record\'s owner is not a member here' : member.active === false ? 'the record\'s owner is not an active member here' : 'the record\'s owner has no address to send to' };
            // One address alone, or no send (state §0.343; Jeff, 8 Dec: "Check the address first"): a list, a placeholder or a
            // malformed address is skipped in its kind's words — never handed to Resend.
            const one = mailAddressCheck(who.kind, to);
            if (one.skip) return { type: 'send_email', status: 'skipped', reason: one.skip };
            // The rule's own text merged; a default, which splices in the record's own words, never (state §0.331).
            const subject = oneLine(mergedOr(p.subject, eventWords(triggerEvent, data), data));
            const body    = mergedOr(p.body, eventWords(triggerEvent, data), data);
            // To an address of the org's choosing or a lead's: from the org, answered to it (guide §18b117). To the record's owner,
            // a member: the app's, as every member's email.
            const org = who.kind === 'owner' ? null : await orgIdentityWithin(orgId, IDENTITY_MS);
            await sendEmail({
                to: one.to,
                subject,
                html: `<p>${escapeHtmlLines(body)}</p>`,   // escaped, then its lines (state §0.329)
                text: body,
                fromName: org?.name || '',
                replyTo: oneAddress(org?.email),   // one the mail service would refuse is left off: the mail goes
                signal: AbortSignal.timeout(MAIL_TIMEOUT_MS),   // every rule's mail is bounded, as ACTION_MS prices it (the alert job's, state §0.348; an event's, §0.358)
            }).catch((e) => {
                // Whom, never the address, on the run (state §0.343). The send's own words — a refusal's body, which the sender
                // logs too, or a send that never reached the service (fetch's own failure, which it does not) — go to the
                // function log alone.
                console.error(`Automation ${rule.id} send_email failed:`, e?.message, e?.cause?.code ?? '');
                throw saidError(mailRunWords(who.kind, outcomeOfSend(e), e?.status));
            });
            return { type: 'send_email', status: 'ok', note: mailRunWords(who.kind) };
        }

        case 'webhook': {
            // params: { url } — posts the event to one address (state §0.346; Jeff, 9 Dec: "Check where it connects", "Error,
            // say the status"): through the one sender, 4 s in all, no redirect followed. Done only when answered 200–299;
            // any other ending an Error, said in fixed words. A stored address the rule refuses is never dialled.
            const p = action.params || {};
            if (p.url == null || (typeof p.url === 'string' && !p.url.trim())) return { type: 'webhook', status: 'skipped', reason: 'no url' };
            const payload = JSON.stringify({ event: triggerEvent, org_id: orgId, data, ...(outside ? WEB_FORM_MARK : {}) });   // a web-form lead's: said so (state §0.431)
            const ended = await postOutbound(p.url, {
                headers: { 'Content-Type': 'application/json', 'X-SPT-Event': triggerEvent, 'User-Agent': 'Accelerep-Automations/1.0' },
                body: payload,
            });
            if (outboundDelivered(ended)) return { type: 'webhook', status: 'ok' };
            return { type: 'webhook', status: 'error', reason: outboundSaid(ended) };
        }

        case 'send_slack': {
            // params: { message } — the workspace's Slack webhook (Settings →
            // Connected apps), rendered with the event's merge fields. No alert
            // type: the rule IS the switch; the org's webhook and its master
            // switch still gate the post, and an unconnected Slack is a skip.
            // Block Kit since §0.132: the rendered message is the section, a
            // context line names the rule, the trigger and the record, and a
            // button opens the app — the shape every other alert posts.
            const p = action.params || {};
            const message = mergedOr(String(p.message || '').trim(), eventWords(triggerEvent, data), data);   // the default never merged (state §0.331)
            const said = {};   // how the post ended (state §0.344): a skip only when Slack is not connected or switched off
            await sendSlackToOrg(orgId, slackTemplates.automation({ message, ruleName: rule.name, triggerLabel: triggerOf(triggerEvent)?.label || triggerEvent, subject: eventSubject(data), outside }), undefined, said);
            if (said.outcome === 'sent') return { type: 'send_slack', status: 'ok' };
            if (said.outcome === 'off') return { type: 'send_slack', status: 'skipped', reason: slackRunWords(said) };
            throw saidError(slackRunWords(said));   // refused, unread, or it may have been posted: the run an Error, said in its place
        }

        case 'update_field': {
            // params: { entity, field, value } — opportunities only, and only
            // the columns UPDATABLE_OPPORTUNITY_FIELDS names (18b34). The first
            // cut wrote whatever column the rule named: an Admin's own rule
            // could set orgId and hand a deal to another tenant.
            const p = action.params || {};
            // The event's DEAL (dealIdOfEvent, state §0.172) — on a task or lead
            // event, its deal; never the task's or the lead's own id, which wrote
            // no row and still said ok.
            const dealId = dealIdOfEvent(triggerEvent, data);
            if (!dealId) return { type: 'update_field', status: 'skipped', reason: 'no deal on this event' };
            const patch = updateFieldPatch(p);
            if (!patch.ok) return { type: 'update_field', status: 'skipped', reason: patch.reason };
            const written = await db.update(opportunities)
                .set({ [patch.field]: patch.value, updatedAt: new Date() })
                .where(and(eq(opportunities.id, dealId), eq(opportunities.orgId, orgId)))
                .returning({ id: opportunities.id });
            return written.length
                ? { type: 'update_field', status: 'ok' }
                : { type: 'update_field', status: 'skipped', reason: 'the deal is not in this workspace' };
        }

        default:
            return { type: action.type, status: 'skipped', reason: 'unknown action type' };
    }
};

/**
 * An event's data with its record's owner named as they are now (state §0.428): the record carries the name its owner had
 * when it was last saved. A label: an owner who is no member here, or one that cannot be read, leaves the record's own.
 */
const withOwnerName = async (orgId, triggerEvent, payload) => {
    const key = ownerNameKey(triggerEvent);
    if (!key || !payload.owner_id) return payload;
    try {
        const owner = await ownerRowOf(payload.owner_id, orgId);
        return owner?.name ? { ...payload, [key]: owner.name } : payload;
    } catch (e) {
        console.warn(`dispatchAutomations: the owner's name could not be read for ${triggerEvent} in ${orgId}:`, faultOf(e));
        return payload;
    }
};

// ── Main export ───────────────────────────────────────────────────────────────
/**
 * The rules an event runs, as they stand now (state §0.421) — one an Admin turned off a minute ago does not run. An event
 * happens once, and a rule not read then never runs for it: a read that fails falls back on the rules its caller read (the
 * alert job, which writes its ledger row before its rules run and never comes back for them), else is asked once more.
 */
const rulesFor = async (orgId, triggerEvent, handed) => {
    const read = () => db
        .select()
        .from(automations)
        .where(and(
            eq(automations.orgId, orgId),
            eq(automations.active, true),
            eq(automations.triggerEvent, triggerEvent),
        ));
    try { return await read(); }
    catch (e) {
        console.warn(`dispatchAutomations: the rules of ${orgId} on ${triggerEvent} could not be read:`, faultOf(e));
        if (Array.isArray(handed)) return handed.filter((r) => r.orgId === orgId && r.active && r.triggerEvent === triggerEvent);
        return await read();
    }
};

export const dispatchAutomations = async (orgId, triggerEvent, data, opts) => {
    try {
        const outside = !!(opts && opts.outside);   // an event from outside the org (state §0.330)
        // A deadline, on `clock`: the hourly alert job hands its org's share of the hour (state §0.348; guide §18b178); every
        // event's dispatch hands none and has EVENT_RULES_MS from here (state §0.358; guide §18b182), as its request waits for
        // it. An action starts only while its worst case and the run log it owes fit before it; else it, and every action of
        // the rule after it, is a skip said in its place.
        const clock = opts && typeof opts.clock === 'function' ? opts.clock : Date.now;
        const handed = !!opts && Number.isFinite(opts.deadline);
        const deadline = handed ? opts.deadline : clock() + EVENT_RULES_MS;
        const lateWords = handed ? TIME_RAN_OUT_WORDS : EVENT_TIME_RAN_OUT_WORDS;
        if (!orgId) { console.warn('dispatchAutomations: no orgId — nothing fired'); return; }
        if (!isAutomationTrigger(triggerEvent)) {
            console.warn(`dispatchAutomations: "${triggerEvent}" is not an automation trigger — nothing fired`);
            return;
        }
        // All active automations of this org that subscribe to this event, and the event with its owner's name now — read together
        // — and, for a deal with no probability of its own, the figure it counts at: beside them, so no action waits a read that
        // alertShare.js does not price (state §0.437). Rules handed in that do not ask it read nothing.
        const event = data && typeof data === 'object' ? data : {}, handedRules = opts && opts.rules;
        const none = Object.hasOwn(event, 'probability') && event.probability === null;
        const [rules, payload, first] = await Promise.all([
            rulesFor(orgId, triggerEvent, opts && opts.rules),
            withOwnerName(orgId, triggerEvent, event),
            none && (!Array.isArray(handedRules) || asksCounted(handedRules.filter((r) => r?.triggerEvent === triggerEvent), event)) ? countedFor(orgId, event) : UNREAD,
        ]);

        if (rules.length === 0) return;
        // Not read, and a rule asks it: once more, as the rules are — an event happens once.
        const counted = first === UNREAD && asksCounted(rules, event) ? await countedFor(orgId, event) : first;

        // Evaluate and execute each matching rule in parallel
        await Promise.allSettled(rules.map(async (rule) => {
            const runId = 'run_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
            // The run's status is one rule, read from what its actions did (state §0.344): a failure, how many were done,
            // how many skipped.
            let failed = false;
            let actionsExecuted = 0;
            let skipped = 0;
            let errorMsg = null;
            const notes = [];

            try {
                // Check conditions
                const conditions = Array.isArray(rule.conditions) ? rule.conditions : [];
                if (!evalConditions(conditions, payload, counted)) {
                    // Conditions not met — log as skipped
                    await db.insert(automationRuns).values({
                        id:               runId,
                        orgId,
                        automationId:     rule.id,
                        automationName:   rule.name,
                        triggerEvent,
                        triggeredBy:      payload.id || null,
                        status:           'skipped',
                        actionsExecuted:  0,
                        createdAt:        new Date(),
                    });
                    return;
                }

                // Execute actions in sequence
                const actions = Array.isArray(rule.actions) ? rule.actions : [];
                let outOfTime = false;
                for (const action of actions) {
                    if (outOfTime || deadline - clock() < actionMs(action) + DB_STEP_MS) {
                        outOfTime = true;
                        skipped++;
                        notes.push(`${action?.type}: skipped — ${lateWords}`);
                        continue;
                    }
                    try {
                        const result = await executeAction(action, orgId, triggerEvent, payload, rule, outside);
                        if (result?.status === 'ok') actionsExecuted++;
                        if (result?.status === 'skipped') { skipped++; notes.push(`${result.type}: skipped — ${result.reason}`); }
                        if (result?.status === 'error')   { failed = true; notes.push(`${result.type}: ${result.reason}`); }   // a webhook not answered 200–299: an error (§0.344 (m), §0.346)
                        if (result?.note)                 notes.push(`${result.type}: ${result.note}`);
                    } catch (e) {
                        console.error(`Automation ${rule.id} action ${action.type} failed:`, faultOf(e));
                        notes.push(`${action.type}: ${e?.said ? e.message : actionFailedWords(action.type)}`);   // each failed action said in its place — never written over by the next (state §0.343)
                        failed = true;
                    }
                }
            } catch (e) {
                failed = true;
                errorMsg = e?.said ? e.message : RULE_FAILED_WORDS;
                console.error(`Automation ${rule.id} evaluation error:`, faultOf(e));
            }

            // Write run log and bump runCount — both in THIS org.
            // A line each, a part holding the separator kept one line (state §0.343; Jeff, 8 Dec: "Clean run lines").
            const detail = [errorMsg, ...notes].filter(Boolean).map(runPart).join(' · ') || null;
            const status = runStatusOf({ failed, done: actionsExecuted, skipped });
            await Promise.allSettled([
                db.insert(automationRuns).values({
                    id:               runId,
                    orgId,
                    automationId:     rule.id,
                    automationName:   rule.name,
                    triggerEvent,
                    triggeredBy:      payload.id || null,
                    status,
                    actionsExecuted,
                    error:            detail,
                    createdAt:        new Date(),
                }),
                db.update(automations)
                    .set({ runCount: sql`coalesce(${automations.runCount}, 0) + 1`, lastRunAt: new Date(), updatedAt: new Date() })
                    .where(and(eq(automations.id, rule.id), eq(automations.orgId, orgId))),
            ]);
        }));
    } catch (e) {
        // Never throw — automations must not break the calling function
        console.error('dispatchAutomations fatal error:', faultOf(e));
    }
};
