// Who ran an export, as Settings → Data's Recent activity and its header say it (state §0.337; "Found by §0.337's map"
// (12), (26)): the member's name the server read in this org (export-runs.mjs runsNamed) — never the Clerk id it
// stores. A run no member made says "system"; a maker who is no member of this org now, "Unknown member"; a run whose
// maker's name could not be read (a landed run's answer, its roster read failed), "Not known" — never a Clerk id.
export const runByWords = (r) => (!r?.triggeredBy ? 'system'
    : !Object.prototype.hasOwnProperty.call(r, 'byName') ? 'Not known'
    : (r.byName || 'Unknown member'));
