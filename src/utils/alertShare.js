// alertShare.js — the hourly alert job's time (state §0.348; guide §18b178; Jeff, 9 Dec: "Fix it, own batch", "Background
// run", "Failed (500)", "Perishable first", "Say it, don't resend"). Pure: what each step may cost at worst, each org's
// share of the run, the order orgs and alerts go in, and the run's words when an org runs out.
//
// The rule: an org starts a step only while its share still holds that step's worst case, so no org's slow endpoints —
// a rule's webhook that never answers, a hung mail — ever spend another org's time. The worst cases are built from the
// sends' own bounds (jobTime.js, DELIVERY_TIMEOUT_MS) and a statement's allowance.
import { DB_STEP_MS, IDENTITY_MS, MAIL_TIMEOUT_MS, SMS_TIMEOUT_MS, SLACK_TIMEOUT_MS } from './jobTime.js';
import { DELIVERY_TIMEOUT_MS } from './outboundOutcome.js';
import { MERGE_HOPS } from './linkIds.js';

/** A Slack post to the org's channel: its settings read, then the post (sendSlackToOrg). */
export const SLACK_MS = DB_STEP_MS + SLACK_TIMEOUT_MS;

/**
 * One rule action's worst case (dispatch-automations.mjs executeAction). create_task: the account's link walked up to
 * MERGE_HOPS merges (a read each, and the first), the picked member, the name's roster, the named member, the record's
 * owner, the insert. send_email: the owner's row or the org's identity, then the mail. webhook: the one sender, 4 s in all. send_slack: a post.
 * update_field: one statement. An action of no known type is skipped with no statement.
 */
export const ACTION_MS = Object.freeze({
    create_task:  (MERGE_HOPS + 6) * DB_STEP_MS,
    send_email:   Math.max(DB_STEP_MS, IDENTITY_MS) + MAIL_TIMEOUT_MS,
    webhook:      DELIVERY_TIMEOUT_MS,
    send_slack:   SLACK_MS,
    update_field: DB_STEP_MS,
});
export const actionMs = (action) => (action && Object.prototype.hasOwnProperty.call(ACTION_MS, action.type) ? ACTION_MS[action.type] : 0);

/** A rule's chain: its actions one after another, then its run log (the insert and the count's update run together). */
export const ruleChainMs = (rule) => (Array.isArray(rule?.actions) ? rule.actions : []).reduce((sum, a) => sum + actionMs(a), 0) + DB_STEP_MS;

/**
 * The rules on one event, as the engine runs them: their read, then every rule at once — the costliest chain. Read from
 * the org's own active rules on that trigger; none costs the read alone. A rule's conditions are not asked: any rule may
 * match.
 */
export const rulesMs = (rules) => DB_STEP_MS + (Array.isArray(rules) ? rules : []).reduce((most, r) => Math.max(most, ruleChainMs(r)), 0);

/**
 * The time one event's rules have when a member's own write, or the web form, fires them (state §0.358; guide §18b182): the
 * rules' read, one action of every kind at its worst, the run log — so a rule of one of each runs whole however slow every
 * endpoint is. The request waits for it: Netlify freezes a function the moment it answers, and a synchronous one has 60 s.
 */
export const EVENT_RULES_MS = 2 * DB_STEP_MS + Object.values(ACTION_MS).reduce((sum, ms) => sum + ms, 0);

/** The rule's floor in the share: its read, one costliest action, its run log. */
export const RULE_FLOOR_MS = 2 * DB_STEP_MS + Math.max(...Object.values(ACTION_MS));

/**
 * The room an item's rules must find before the item starts: their worst case, never more than the floor. The engine asks
 * each action for its own room as it comes (dispatch-automations.mjs, its deadline), skipping in fixed words what no longer
 * fits — so an org whose rules cost more than its share still sends the alert itself, and its rules run what fits (the
 * review of §0.348: pricing every action up front stopped such an org's alerts before the rep's own mail, every hour).
 */
export const rulesGateMs = (item) => Math.min(item?.rulesMs ?? RULE_FLOOR_MS, RULE_FLOOR_MS);

/**
 * An org's turn reads its own rows again before its first item — its people and its rules, its planned deals and their
 * activities, its planned tasks — and, for a momentum candidate, its stages once: at most six statements.
 */
export const TURN_READS_MS = 6 * DB_STEP_MS;

/**
 * What follows a deal alert's rules: the manager's copy — their mail and their text, each only when it goes. Handed to
 * the rules as their deadline's margin, so a slow rule never spends the manager's time.
 */
export const followMs = (item) => (item?.mailsManager ? MAIL_TIMEOUT_MS : 0) + (item?.textsManager ? SMS_TIMEOUT_MS : 0);

/**
 * An item's worst case once its ledger read said it was not sent (the read is its own gate, DB_STEP_MS):
 *   a deal alert — the rep's mail and text (each only when it goes), its ledger row, the Slack post, its rules (as their
 *     gate asks: rulesGateMs), the manager's copy;
 *   an overdue task — its ledger row, then its rules (rulesGateMs);
 *   a renewal notice to a member — the mail, then its ledger row;
 *   a renewal post to the org's channel — the post, then its ledger row.
 */
export function itemCostMs(item) {
    switch (item?.kind) {
        case 'deal':
            return (item.mailsRep ? MAIL_TIMEOUT_MS : 0) + (item.textsRep ? SMS_TIMEOUT_MS : 0) + DB_STEP_MS + SLACK_MS + rulesGateMs(item) + followMs(item);
        case 'task':
            return DB_STEP_MS + rulesGateMs(item);
        case 'renewal':
            return MAIL_TIMEOUT_MS + DB_STEP_MS;
        case 'renewal-slack':
            return SLACK_MS + DB_STEP_MS;
        default:
            throw new Error(`alertShare: no cost for an item of kind ${String(item?.kind).slice(0, 20)}`);
    }
}

/**
 * The share's floor: the turn's own reads, then a deal alert with every send and one costliest rule action, after its
 * ledger read — so an org handed the floor can always say its first alert.
 */
export const ITEM_FLOOR_MS = TURN_READS_MS + DB_STEP_MS + itemCostMs({ kind: 'deal', mailsRep: true, textsRep: true, mailsManager: true, textsManager: true, rulesMs: RULE_FLOOR_MS });

/**
 * An org's share of what is left: an even split over it and every org after it, never under the floor (one alert's worst
 * case), never past what is left. An org that finishes early leaves its time to the orgs after it. With N orgs holding
 * work and N <= floor(budget / ITEM_FLOOR_MS), every org gets at least an even split of the budget, whatever the others do.
 */
export const alertShareOf = (leftMs, remaining) =>
    (remaining > 0 ? Math.min(leftMs, Math.max(Math.floor(leftMs / remaining), ITEM_FLOOR_MS)) : leftMs);

/** The orgs in the order they go: fewest planned items first, ties by id — a small org finishes under its share. */
export const orgOrder = (counts) => [...counts].sort(([a, n], [b, m]) => (n - m) || (a < b ? -1 : a > b ? 1 : 0)).map(([org]) => org);

/**
 * A deal alert's place in its org's turn (Jeff, 9 Dec: "Perishable first"): a win chance's fall into Critical first (it is
 * said only within a day of the fall), then momentum (only while the deal is 14 days old or younger), then silent, stuck
 * and lapsed — which come again at the rep's next alert hour.
 */
export const SIGNAL_RANK = Object.freeze({ scoreDrop: 0, velocity: 1, stale: 2, stuck: 2, lapsed: 2 });
export const PERISHABLE = Object.freeze(['scoreDrop', 'velocity']);
export const byRank = (items) => items.map((it, i) => [it, i]).sort(([a, i], [b, j]) => ((SIGNAL_RANK[a.signal] ?? 9) - (SIGNAL_RANK[b.signal] ?? 9)) || (i - j)).map(([it]) => it);

/** The words of a run where an org ran out (counts alone — never an org, a deal or a member). */
export function outOfTimeWords({ orgs, deals, tasks, renewals, perishable }) {
    const n = (x) => (Number.isInteger(x) && x >= 0 ? x : 0);
    return `alerts not all said for ${n(orgs)} org(s): their share of this hour's run ran out — ${n(deals)} deal alert(s), ${n(tasks)} overdue task(s) and ${n(renewals)} renewal notice(s) not examined; ${n(perishable)} of the deal alerts are win-chance falls or momentum candidates, which may not come again, and the rest come again at the next pass while it is still their alert hour, else at their next alert hour`;
}
