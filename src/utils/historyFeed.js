// Activity History feed helpers — pure, testable (0.68 tier 2, batch 7).
//
// The History tab read fields no writer sets (`t.completedAt`, `t.notes`,
// `a.companyName`, `c.engagement`, `c.lastTouch`, `account.status`) and
// linked activities and tasks to an account or contact by NAME fields that do
// not exist on those rows, so anything logged on an account with no deal never
// appeared. These helpers read the columns that exist (`completedDate`,
// `description`, `accountId`, `contactId`, `contactIds`, `contacts`) and
// derive what the UI used to invent.
import { dayOf } from './reportPeriod.js';
import { todayLocal, parseLocalDate } from './dateLocal.js';
import { standsFor, survivorOf, mergeChain } from './pickLink.js';
import { statusOf } from './taskStatus.js';

/** Text into HTML: everything user-typed that is interpolated into markup — the one escape (state §0.329). */
export { escapeHtml } from './escapeMarkup.js';

/** The day a task belongs to on a timeline: done by its status → completedDate (a reopened one keeps it stored), else due, else created. */
export function taskDay(t) {
    return (statusOf(t) === 'Completed' && t?.completedDate) || t?.dueDate || t?.createdAt || '';
}

const oppLinked = (row, oppIds) => !!row?.opportunityId && !!oppIds && oppIds.has(row.opportunityId);

// Whether a row belongs to an ACCOUNT is accountRecords.js's (belongsToAccount, state §0.339): its own account, its
// deal's, or one of its contacts' — the Accounts tab's, the account rail's and Reports' one rule. linkedToAccount, here,
// left the contacts out.

/**
 * An activity or task belongs to a contact through one of the contact's deals,
 * its contactId, its contactIds list, or (tasks) its contacts list — entries
 * there are ids or {id} objects.
 */
export function linkedToContact(row, contactId, oppIds) {
    if (!row || !contactId) return false;
    if (oppLinked(row, oppIds)) return true;
    if (row.contactId === contactId) return true;
    if (Array.isArray(row.contactIds) && row.contactIds.includes(contactId)) return true;
    if (Array.isArray(row.contacts) && row.contacts.some(c => c === contactId || c?.id === contactId)) return true;
    return false;
}

/**
 * A contact's logs (state §0.363): the test a row — an activity or a task — passes when it is the contact's, as Activity
 * History's Contact history reads it — on the contact or any merged into it (pickLink.js standsFor), or on a deal naming
 * one of them. A contact since merged away reads as the one it was merged into, by the ids of its merges where the list does
 * not hold that one (mergeChain); one the list does not hold, by its own id alone. `deals` are every one the reader may read. The links are worked out here once, not per row.
 */
export function contactLogs(contactId, { contacts = [], deals = [] } = {}) {
    const id = contactId == null ? '' : String(contactId);
    const list = (Array.isArray(contacts) ? contacts : []).filter(Boolean);
    const held = list.find(c => String(c.id) === id);
    const live = survivorOf(held, list);
    const ids = live ? [...standsFor(live, list)] : held ? [...mergeChain(held, list)] : id ? [id] : [];
    const onThem = new Set((Array.isArray(deals) ? deals : []).filter(o => (Array.isArray(o?.contactIds) ? o.contactIds : []).some(c => ids.includes(c))).map(o => o.id));
    return row => ids.some(c => linkedToContact(row, c, onThem));
}

const daysBetween = (fromDay, toDay) => {
    const a = parseLocalDate(fromDay), b = parseLocalDate(toDay);
    if (!a || !b) return null;
    return Math.round((b - a) / 86400000);
};

/**
 * What the contacts table used to read off `c.lastTouch` / `c.activities` /
 * `c.engagement` (none of which exist): the last activity day, the count,
 * and a recency tier — hot ≤ 7 days, warm ≤ 30, cool ≤ 90, stale beyond,
 * none when nothing was ever logged.
 */
export function contactTouch(activities, contactId, today = todayLocal()) {
    const mine = (activities || []).filter(a => a.contactId === contactId
        || (Array.isArray(a.contactIds) && a.contactIds.includes(contactId)));
    const days = mine.map(a => dayOf(a.date || a.createdAt)).filter(Boolean).sort();
    const lastTouch = days.length ? days[days.length - 1] : '';
    const since = lastTouch ? daysBetween(lastTouch, today) : null;
    const tier = since === null ? 'none' : since <= 7 ? 'hot' : since <= 30 ? 'warm' : since <= 90 ? 'cool' : 'stale';
    return { lastTouch, count: mine.length, tier };
}

/**
 * Months the "/ mo avg" divides by. A fixed period is its own length; "all
 * time" is the span from the earliest event to today (it used to divide
 * all-time activity by 12 whatever the account's age). Never below 1.
 */
export function monthsSpanned(events, period, today = todayLocal()) {
    if (period === '1month') return 1;
    if (period === '6months') return 6;
    if (period === '1year') return 12;
    const days = (events || []).map(e => dayOf(e.date)).filter(Boolean).sort();
    if (!days.length) return 1;
    const span = daysBetween(days[0], today);
    return Math.max(1, Math.round((span ?? 0) / 30.44));
}
