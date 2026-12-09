// Who ran an export, as Settings → Data's Recent activity and its header say it (state §0.337; "Found by §0.337's map"
// (12), (26)): the member's name the server read in this org (export-runs.mjs runsNamed) — never the Clerk id it
// stores. A run no member made says "system"; a maker who is no member of this org now, "Unknown member"; a run whose
// maker's name could not be read (a landed run's answer, its roster read failed), "Not known" — never a Clerk id.
import { EXPORT_JOB_MAKER } from './exportRun.js';

// A scheduled run (state §0.342) is its schedule's, by the schedule's current name read by id — one since deleted said so.
export const runByWords = (r, schedules = []) => (r?.triggeredBy === EXPORT_JOB_MAKER
    ? (() => { const s = (schedules || []).find((x) => x && r.scheduleId && x.id === r.scheduleId); return s ? `Schedule "${s.name}"` : 'A schedule since deleted'; })()
    : !r?.triggeredBy ? 'system'
    : !Object.prototype.hasOwnProperty.call(r, 'byName') ? 'Not known'
    : (r.byName || 'Unknown member'));
