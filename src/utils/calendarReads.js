// src/utils/calendarReads.js
// What a member is told of the calendars that could not be read (state §0.421). calendar-events.mjs reads each connection —
// the member's own and the company's — and names the ones that failed: { provider, scope: 'user' | 'org', reconnect }.
// `reconnect`: Google or Microsoft no longer takes the connection, or what is stored of it cannot be read; trying again
// changes nothing. A failure was logged and dropped, so a calendar nobody could read looked like a day with no meetings.
const PROVIDERS = { google: 'Google', outlook: 'Outlook' };

/** One sentence or two for each calendar that failed; null when none did (or the answer names none). */
export function failedCalendarsSaid(failed) {
    const said = (Array.isArray(failed) ? failed : []).filter((f) => f && typeof f === 'object').map((f) => {
        const own = f.scope !== 'org';
        const named = `${own ? 'Your' : "The company's"} ${PROVIDERS[f.provider] ? `${PROVIDERS[f.provider]} calendar` : 'calendar'}`;
        const next = !f.reconnect ? 'Try again in a moment.'
            // The two Google buttons connect Google alone; an Outlook calendar is put right where it was connected.
            : f.provider === 'outlook' ? (own ? 'Disconnect it and connect it again in Settings, under Connected apps.' : 'An Admin can disconnect it and connect it again in Settings, under Connected apps.')
            : own ? 'Reconnect it in your profile, on the Calendar tab.' : 'An Admin can reconnect it in Settings, under Company calendar.';
        return `${named} could not be read, so its meetings are not shown. ${next}`;
    });
    return said.length ? [...new Set(said)].join(' ') : null;
}
