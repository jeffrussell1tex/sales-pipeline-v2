// src/utils/techHours.js — how many hours a technician has in a week (state §0.444; the batch plan's step 100). They were
// added up once, as Dispatch loaded, and kept on the technician: a job scheduled, moved or released since was not counted,
// a technician saved read 0 until a reload, and only the week of the day it was loaded was ever counted. Now they are counted
// when drawn, from every loaded job — never the filtered ones — for the week of the day asked about. Pure.
import { parseLocalDate, isoLocal } from './dateLocal.js';

/** The Sunday and the Saturday of the week a 'YYYY-MM-DD' day is in, as [from, to] — null for a day that cannot be read. */
export function weekOf(day) {
    const at = parseLocalDate(day);
    if (!at) return null;
    const dayAt = (n) => isoLocal(new Date(at.getFullYear(), at.getMonth(), at.getDate() - at.getDay() + n, 12));   // by the calendar: a clock change never moves it
    return [dayAt(0), dayAt(6)];
}

/**
 * A technician's hours in the week of `day`, to one decimal: every job of that week with them on its crew. A crew held on a
 * day with no time yet counts, a cancelled job does not, and a job with no length takes the two hours every reader of the
 * board takes.
 * @param {Array}  jobs    the board's jobs (DispatchTab.jsx boardJobOf), all of them
 * @param {string} techId
 * @param {string} day     'YYYY-MM-DD', any day of the week asked about
 * @param {{ except?: string }} options  except: the id of a job left out — the one being placed
 */
export function hoursInWeek(jobs, techId, day, { except } = {}) {
    const week = techId ? weekOf(day) : null;
    if (!week) return 0;
    let hours = 0;
    for (const j of Array.isArray(jobs) ? jobs : []) {
        if (!j?.scheduledDate || j.scheduledDate < week[0] || j.scheduledDate > week[1]) continue;
        if (j.status === 'cancelled' || (except && j.id === except) || !(j.assignedTechIds || []).includes(techId)) continue;
        hours += Number(j.durationHrs) || 2;
    }
    return Math.round(hours * 10) / 10;
}
