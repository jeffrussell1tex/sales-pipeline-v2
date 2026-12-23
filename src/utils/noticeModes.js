// src/utils/noticeModes.js — how a member is told of an alert: at once, or in the daily digest (state §0.443, guide §18b153).
// The deal emails go only for 'instant' (opportunities.mjs) and the digest only for 'digest' (digest.mjs), so another word
// stored is an alert never sent, while the profile panel drew it as Instant. A mode a save names anew is one of the two; one
// the member's row holds for that alert is never asked again, and an alert with none is left. Pure.
export const NOTICE_MODES = Object.freeze(['instant', 'digest']);

const isEntry = (e) => !!e && typeof e === 'object' && !Array.isArray(e);

/** Why `sent` alert preferences are refused — { error, field } — or null. `held`: the preferences the member's row holds. */
export function noticeModeRefused(sent, held) {
    if (!isEntry(sent)) return null;
    for (const [alert, pref] of Object.entries(sent)) {
        const mode = isEntry(pref) ? pref.mode : undefined;
        if (mode === undefined || mode === null || NOTICE_MODES.includes(mode)) continue;
        if (isEntry(held) && Object.hasOwn(held, alert) && JSON.stringify(held[alert]?.mode) === JSON.stringify(mode)) continue;
        return { error: `${typeof mode === 'string' ? `"${mode.slice(0, 40)}"` : 'That'} is not a way to be told of an alert — choose Instant or Digest.`, field: 'notificationPrefs' };
    }
    return null;
}
