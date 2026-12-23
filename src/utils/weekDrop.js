// weekDrop.js — what a drop on the dispatch week board means, and whether it
// is allowed (state §0.134; Jeff: "Drag-to-reschedule on the dispatch week
// grid"). Pure: no React, no db. The board hands a dragged job and the cell it
// landed on; this decides the crew after the drop, the gates that refuse it,
// and the PARTIAL body the dispatch-jobs PUT receives — only the fields that
// change, never `status`, so a held crew stays held, a scheduled job keeps its
// time, and the server's own status-history and customer-confirmation logic
// (§0.111) reads a real change.
//
// A drag is a write path, and it runs the SAME gates the crew builder's
// Schedule now runs before its PUT: rostered that day, not marked out for the
// day, inside the shift, clear of a partial-day block, not double-booked. Those
// come in through `lookup(techId)` — the board's shiftForDate / blocksOnDate /
// jobs live in DispatchTab and are injected, so the rules are testable here
// without the tab. Equipment (§0.116) and the soft eligibility blockers the
// builder confirms before overriding stay with the caller.

//
// A drop on the "Needs a crew" row takes the whole crew off (state §0.444; it was refused): `unassign`, whose confirm and
// body are the board's (jobChanges.js heldCrewFields). A drop on a place that is no cell — a technician's name, a day's
// header, the space under the rows — is read into one by dropTargetOf. Work that is under way or done is not moved, and
// no one on leave or inactive is given any.

import { blockTypeInWords } from './blockTypes.js';
import { jobStatusLabel } from './jobChanges.js';

export const DAY_NAMES = Object.freeze(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']);

const hhToNum = (t) => { const [h, m] = String(t || '').split(':').map(Number); return (h || 0) + (m || 0) / 60; };

// Local parts — `new Date('2026-09-15')` parses as UTC and names the wrong day
// west of Greenwich (guide §18b26).
export const dayNameOf = (ymd) => {
    const [y, m, d] = String(ymd || '').split('-').map(Number);
    if (!y || !m || !d) return '';
    return DAY_NAMES[new Date(y, m - 1, d).getDay()];
};

// A decimal hour for readers: 8 → 8a, 13.5 → 1:30p, 12 → 12p.
export const fmtHour = (h) => {
    if (h == null || Number.isNaN(Number(h))) return '';
    const total = Math.round(Number(h) * 60);
    const hh = Math.floor(total / 60) % 24, mm = total % 60;
    const suffix = hh >= 12 ? 'p' : 'a';
    const base = hh % 12 === 0 ? 12 : hh % 12;
    return mm ? `${base}:${String(mm).padStart(2, '0')}${suffix}` : `${base}${suffix}`;
};

/**
 * The crew after a drop. A job appears in every crew member's row, so a card
 * dragged from A's row onto B's row means "B instead of A"; dropped on a row
 * whose technician is already on the crew it is a date move only; from the
 * "Needs a crew" row (no fromTechId) it takes that technician as its crew.
 * → { crew, changed, swapped: { from, to } | null }
 */
export function nextCrewAfterDrop(crew, fromTechId = null, toTechId = null) {
    const cur = Array.isArray(crew) ? crew.filter(Boolean) : [];
    if (!toTechId || cur.includes(toTechId)) return { crew: cur, changed: false, swapped: null };
    if (fromTechId && cur.includes(fromTechId)) {
        return { crew: cur.map(id => id === fromTechId ? toTechId : id), changed: true, swapped: { from: fromTechId, to: toTechId } };
    }
    return { crew: [toTechId, ...cur], changed: true, swapped: null };
}

/**
 * What a place on the week board means for the job dropped there: { toTechId, toDate, keepCrew }, as planWeekDrop takes
 * them — null for no place.
 * @param {{ kind: 'cell'|'tech'|'day'|'needsCrew', techId?: string|null, date?: string }} place
 *        cell       a technician's day, or a day of the "Needs a crew" row (techId null)
 *        tech       a technician's name: that technician, on the job's own day
 *        day        a day's header, or the empty space under the last row: that day, the crew as it is
 *        needsCrew  the "Needs a crew" label: the crew off, the day as it is
 * @param {object} job             the job dragged
 * @param {string|null} fromTechId the row it was dragged from
 * @param {string} fromDate        the day it was dragged from, for a job that holds none
 */
export function dropTargetOf(place, job, fromTechId = null, fromDate = '') {
    const ownDay = job?.scheduledDate || fromDate || '';
    switch (place?.kind) {
        case 'cell':      return { toTechId: place.techId || null, toDate: place.date, keepCrew: false };
        case 'tech':      return { toTechId: place.techId, toDate: ownDay, keepCrew: false };
        case 'day':       return { toTechId: fromTechId || null, toDate: place.date, keepCrew: true };
        case 'needsCrew': return { toTechId: null, toDate: ownDay, keepCrew: false };
        default:          return null;
    }
}

// A job a drag may move; any other is under way or done, and changes from Jobs.
const MOVABLE = ['scheduled', 'unscheduled'];
const standing = (status) => (status === 'requires_follow_up' ? 'a follow-up' : jobStatusLabel(status).toLowerCase());
// No longer on the technician's day: a cancelled job never happened, a completed one is over.
const isOver = (job) => job.status === 'cancelled' || job.status === 'completed';

const refuse = (reason) => ({ ok: false, noop: false, reason });

/**
 * @param {object} p
 * @param {object} p.job          the board's job shape: id, scheduledDate, start (decimal hour or null),
 *                                durationHrs, assignedTechIds, isBridge, status, title/customer
 * @param {string|null} p.fromTechId  the row the card was dragged from (null = the "Needs a crew" row)
 * @param {string|null} p.toTechId    the row it landed on (null = the "Needs a crew" row)
 * @param {string} p.toDate       'YYYY-MM-DD' of the cell
 * @param {boolean} p.keepCrew    a day alone was chosen (dropTargetOf): the crew stays, checked whole on the new day
 * @param {(techId: string) => ({ tech, shift, dayBlocks, rivals } | null)} p.lookup
 *        the board's read of one technician ON toDate: the row (name, status), the
 *        shift for that day (null = not rostered), the schedule blocks covering
 *        it, and the OTHER jobs on that technician that day with a placed start
 * @param {Array} p.blockTypes    settings.dispatchBlockTypes, for a block's name
 * → { ok: false, noop: true }                                  nothing changes
 * → { ok: false, noop: false, reason }                         refused, in words
 * → { ok: true, unassign: true, dateChanged, crew: [], payload: null }   the whole crew comes off, once asked: no one is checked
 * → { ok: true, unassign: false, crew, crewChanged, dateChanged, swapped, checked, payload }
 */
export function planWeekDrop({ job, fromTechId = null, toTechId = null, toDate, keepCrew = false, lookup, blockTypes = [] }) {
    if (!job || !job.id) return refuse('Nothing to move.');
    if (!toDate) return refuse('Drop the job on a day.');
    if (job.isBridge) return refuse('This is a won opportunity, not a job yet. Use "Create job" on it first.');
    const crew = Array.isArray(job.assignedTechIds) ? job.assignedTechIds.filter(Boolean) : [];
    if (fromTechId && !crew.includes(fromTechId)) return refuse('This job’s crew has changed since the board loaded — refresh and try again.');

    const unassign = !toTechId && !keepCrew && crew.length > 0;
    const next = nextCrewAfterDrop(crew, fromTechId, keepCrew ? null : toTechId);
    const dateChanged = toDate !== job.scheduledDate;
    if (!unassign && !next.changed && !dateChanged) return { ok: false, noop: true };
    if (!MOVABLE.includes(job.status || 'unscheduled')) return refuse(`This job is ${standing(job.status)} — change it from Jobs.`);
    if (unassign) return { ok: true, noop: false, unassign: true, dateChanged, crew: [], crewChanged: true, swapped: null, checked: [], payload: null };

    // Who has to be free on the target day: a new member always; the whole crew
    // when the day moves under them.
    const checked = dateChanged ? next.crew : (next.changed ? [toTechId] : []);
    const typeName = (b) => blockTypeInWords(blockTypes, b.blockType);
    for (const techId of checked) {
        const ctx = (typeof lookup === 'function' ? lookup(techId) : null) || {};
        const name = ctx.tech?.name || 'This technician';
        if (ctx.tech?.status === 'on_leave') return refuse(`${name} is on leave.`);
        if (ctx.tech?.status === 'inactive') return refuse(`${name} is inactive.`);
        if (!ctx.shift) return refuse(`${name} is not rostered on ${dayNameOf(toDate) || toDate}.`);
        const dayBlocks = Array.isArray(ctx.dayBlocks) ? ctx.dayBlocks : [];
        const allDay = dayBlocks.find(b => b.allDay !== false);
        if (allDay) return refuse(`${name} is out (${typeName(allDay)}) on ${toDate}.`);
        if (job.start != null) {
            const s = Number(job.start), e = s + (Number(job.durationHrs) || 2);
            if (s < hhToNum(ctx.shift.start) || e > hhToNum(ctx.shift.end)) {
                return refuse(`${name} works ${ctx.shift.start}–${ctx.shift.end} that day — the job runs outside their shift.`);
            }
            const partial = dayBlocks
                .filter(b => b.allDay === false && b.startTime && b.endTime)
                .find(b => s < hhToNum(b.endTime) && e > hhToNum(b.startTime));
            if (partial) return refuse(`${name} is out (${typeName(partial)}) ${partial.startTime}–${partial.endTime} that day.`);
            const rivals = Array.isArray(ctx.rivals) ? ctx.rivals : [];
            const clash = rivals.find(r => r.id !== job.id && !isOver(r) && r.start != null && Number(r.start) < e && Number(r.start) + (Number(r.durationHrs) || 2) > s);
            if (clash) return refuse(`${name} is already on ${clash.title || clash.customer || 'another job'} at ${fmtHour(clash.start)} that day.`);
        }
    }

    // Only what changes. No status: a held crew stays 'unscheduled', a
    // scheduled job stays 'scheduled' with its time; sending 'unscheduled'
    // would also release the job's reserved equipment on the server.
    const payload = { id: job.id };
    if (dateChanged) payload.scheduledDate = toDate;
    if (next.changed) { payload.assignedTechId = next.crew[0] ?? null; payload.coTechIds = next.crew.slice(1); }
    return { ok: true, noop: false, unassign: false, crew: next.crew, crewChanged: next.changed, dateChanged, swapped: next.swapped, checked, payload };
}
