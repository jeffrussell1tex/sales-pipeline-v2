// historyEvents.js — what Reports' Activity History draws beside a log: its periods, the day and the event of a deal, whose
// each row is, and the deal owner's address (state §0.363, B10 of docs/design/rep-deals/DESIGN.md). Pure: no React, no db.
//
// The timelines dated a won or lost deal by `closedAt || closeDate || updatedAt` — two no deal has, then the last time
// anyone saved it — and the tiles beside them counted it by the day it was created, so a deal won last week and opened last
// year was on the feed and in no tile. Both read dealDayOf now.
import { dayOf } from './reportPeriod.js';
import { isoLocal } from './dateLocal.js';
import { closeDayOf } from './pipelineReport.js';
import { lossBucketOf } from './lossAnalysis.js';
import { CLOSED_STAGES } from './stageOrder.js';
import { canSeeAll } from './roles.js';
import { memberIdOf, ownerIdOf, ownerShownOf, ownerWords } from './recordOwner.js';
import { reachable } from './approvalNotices.js';

// ── the periods ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** The pills of the three sub-tabs, in order. */
export const HISTORY_PERIODS = Object.freeze([
    { value: '1month', label: '1 month', months: 1 },
    { value: '6months', label: '6 months', months: 6 },
    { value: '1year', label: '1 year', months: 12 },
    { value: 'all', label: 'All time', months: 0 },
]);
export const historyPeriodLabel = (period) => HISTORY_PERIODS.find((p) => p.value === period)?.label || 'All time';

/** The first day (yyyy-mm-dd) a period holds, today's date that many months back — its month's last day when shorter; '' for all time. */
export function historyCutoff(period, today = new Date()) {
    const months = HISTORY_PERIODS.find((p) => p.value === period)?.months || 0;
    if (!months) return '';
    const y = today.getFullYear(), m = today.getMonth() - months;
    const last = new Date(y, m + 1, 0, 12).getDate();
    return isoLocal(new Date(y, m, Math.min(today.getDate(), last), 12));
}

/** Whether a day or an instant is in the period that starts at `cutoff`: a later day too (planned); one with no day under All time alone. */
export function inHistoryPeriod(value, cutoff) {
    if (!cutoff) return true;
    const day = dayOf(value);
    return !!day && day >= cutoff;
}

// ── a deal on a timeline ─────────────────────────────────────────────────────────────────────────────────────────────
/** A deal's day: the day it closed (closeDayOf), an open one the day it was created. The event's, and the tiles'. */
export const dealDayOf = (o) => (CLOSED_STAGES.includes(o?.stage) ? closeDayOf(o) : dayOf(o?.createdDate || o?.createdAt));

const DEAL_KINDS = {
    'Closed Won':  { id: 'opp_won_',  type: 'won',  actType: 'Won' },
    'Closed Lost': { id: 'opp_lost_', type: 'lost', actType: 'Lost' },
};
/** A deal as an event of an account's or a contact's timeline; `rep` is whose it is, as drawn (whoseOf). */
export function dealEventOf(o, rep = '') {
    const kind = DEAL_KINDS[o.stage] || { id: 'opp_open_', type: 'deal', actType: 'Deal' };
    return {
        id: kind.id + o.id, date: dealDayOf(o), type: kind.type, actType: kind.actType,
        label: o.opportunityName || o.name || 'Deal',
        sub: kind.type === 'lost' ? lossBucketOf(o, '') : o.stage, rep,
        amount: parseFloat(o.arr || o.revenue || 0) || 0,
    };
}

// ── whose ────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** "by X" on a row: the member's name now, by owner id (recordOwner.js), in Q4's words; '' for nobody's. */
export function whoseOf(record, byId, entity) {
    const shown = ownerShownOf(record, byId, entity);
    return shown.kind === 'none' ? '' : ownerWords(shown);
}

/** An account's Owner: its owner id's member (guide §18b179 rule 11) — its Assign Rep, a typed name, only where it has no owner, said as that. */
export function accountOwnerWords(account, byId) {
    const shown = ownerShownOf(account, byId, 'account');
    const rep = typeof account?.assignedRep === 'string' ? account.assignedRep.trim() : '';
    return shown.kind === 'none' && rep ? `Unassigned · Assign Rep ${rep}` : ownerWords(shown);
}

// ── Email to owner ───────────────────────────────────────────────────────────────────────────────────────────────────
/** The roles whose list of members carries emails (users.mjs: its DIRECTORY_FIELDS, for every other role, has none). */
export const seesMemberEmails = canSeeAll;
export const OWNER_EMAIL_HIDDEN = "Members' emails are shown to Admins and Managers, so the owner cannot be emailed from here.";

/** Who "Email to owner" writes to — the deal's owner by id, one a mail can reach: { to, name }, else { why }. */
export function ownerMailOf(deal, byId) {
    const shown = ownerShownOf(deal, byId, 'opportunity');
    if (shown.kind === 'none') return { why: 'This deal has no owner to email.' };
    if (shown.kind !== 'member') return { why: `This deal's owner reads “${ownerWords(shown)}”, so there is nobody here to email — give the deal an owner first.` };
    const member = byId.get(memberIdOf(ownerIdOf(deal)));
    if (reachable(member)) return { to: member.email.trim(), name: shown.name };
    if (member.active === false) return { why: `${shown.name} is no longer an active member, so there is nobody to email.` };
    // The two ways an address gets there (state §0.363): the member's profile page in Settings shows it and cannot change it.
    return { why: `No email on file for ${shown.name}. They can add their Work Email in their own Profile, or an Admin can press “Sync from Clerk” in Settings → People & Teams → Users, which fills in the address they sign in with.` };
}
