// The stale settings save (state §0.224 — batch 4b-3, step B; Jeff, 2 Nov: "Revision per key", "Three commits",
// "Re-read settings once", "Retry, then refuse"). A save of one settings key writes that key alone — never every key
// from its own read — and every key carries a revision token (`extra.revs`, a random string per key), set anew by
// every writer of the key. A save names the token it loaded for each key it sends (`ifRevs`); one whose token has
// moved since is refused, nothing written, and the screen reads settings again for the latest. A save naming no
// tokens at all (an old tab, a hand-made call) is accepted unchecked (Q6). Pure, so the server and the screens share
// one rule and the tests run it.

// The settings PUT's own columns: written only when a save sends them, each with a token of its own. funnelStages and
// painPoints are keys of `extra` too — their token covers their column.
export const COLUMN_KEYS = Object.freeze(['companyName', 'companyLogo', 'fiscalYearStart', 'taskTypes', 'verticalMarkets']);

// Every key a token covers: each key the settings PUT stores (settings.mjs's `const extra = {` — the test reads it)
// but integrationRequests (the server's own, Q15 — no screen sends it) and dealModel (the server's own, AI scoring
// batch 2A), and the columns.
// The keys of `extra` only the server writes: a save keeps them as stored, whatever its body names.
export const SERVER_KEYS = new Set(['integrationRequests', 'dealModel']);

export const REV_KEYS = Object.freeze([
    'quotaData', 'commissionTiers', 'spiffs', 'pipelines', 'teams', 'territories', 'verticals', 'kpiTolerances',
    'kpiTargets', 'logoUrl', 'kpiConfig', 'commissionPlan', 'products', 'aiScoringEnabled', 'aiReportPromptsEnabled',
    'leadsEnabled', 'unassignedLeadsVisibleToReps', 'unassignedDealsVisibleToReps', 'customerTypes', 'companyProfile',
    'leadConvBenchmarks', 'connectedApps', 'slackConfig', 'customerNotifications', 'webToLead', 'emailTemplates',
    'companyDisplayName', 'companyLegalName', 'companyBrandColor', 'companyAddress', 'companyCity', 'companyState',
    'companyZip', 'companyCountry', 'companyPhone', 'companySupportEmail', 'quoteHeader', 'customHolidays',
    'federalHolidays', 'approvalTiers', 'approvalRouting', 'priceBookProducts', 'productTypes', 'quoteTemplates',
    'quoteBrand', 'quoteDefaults', 'quoteBoilerplate', 'funnelStages', 'kpiThresholds', 'assignmentRules',
    'customFieldsByObject', 'customerTypeTiers', 'accountSegmentTiers', 'leadScoring', 'leadRouting', 'industries', 'buyerPersonas',
    'quotesEnabled', 'dispatchEnabled', 'repsCanUseDispatch', 'quotaPeriods', 'dispatchSkills', 'dispatchPropertyTypes',
    'dispatchCerts', 'dispatchLicenses', 'dispatchTrades', 'dispatchJobTypes', 'dispatchBlockTypes', 'dispatchVehicles',
    'dispatchEquipment', 'dispatchJobs', 'dispatchCrews', 'dispatchJobTemplates', 'featureFlags', 'aiSettings',
    'painPoints', 'competitors', 'reasonsWon', 'reasonsLost', 'anthropicApiKey',
    ...COLUMN_KEYS,
]);
const REV_KEY_SET = new Set(REV_KEYS);

// The server's words for a stale save. A screen that reads settings again says its own; these reach only an old tab
// or a hand-made call.
export const STALE_ERROR = 'These settings changed since this page loaded. Reload the page to see the latest, then make your change again.';

// The screens' words for a stale save (state §0.225 — batch 4b-3, step B-2). A screen refused as stale has read the
// latest already (J-B4) and says so; the profile page's move is owed, and its next Save changes sends it (J-B7).
/** A list's save refused: the screen now shows the latest list. `noun` names it: 'team', 'territory'. */
export const listChanged = (noun) => `The ${noun} list changed since this page loaded — it now shows the latest. Make your change again.`;
// Whether a list as stored holds an entry as a press sent it (state §0.265): the entry of that id, every key the press
// sent equal — by value, an object's keys in any order, a missing key and an undefined one alike (a stored list is JSON).
// A press refused as stale whose latest list holds what it sent, or what an earlier press of the same window sent whose
// answer proved nothing, finds that press landed — the refusal is the token it moved, never another's change.
const canon = (v) => (Array.isArray(v) ? v.map(canon)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => [k, canon(v[k])]))
        : v === undefined ? null : v);
export const listHolds = (list, entry) => !!entry && typeof entry === 'object' && entry.id != null && Array.isArray(list)
    && list.some((t) => t && t.id === entry.id && Object.keys(entry).every((k) => JSON.stringify(canon(t[k])) === JSON.stringify(canon(entry[k]))));
// The member invite and import: the invitations went out, and the team list refused their addition twice (J-B6).
export const TEAMS_CHANGED_TWICE = 'The invitations went out, but the team list changed twice while saving and does not list them yet — reload; their team is set on their row.';
// …and the members on the roster whose team is no longer on the list (state §0.408): on none, so they are named.
export const teamsGoneSaid = (members) => {
    const who = members.map((m) => m.name || m.email || 'A member');
    return who.length === 1 ? `${who[0]}'s team is no longer on the team list, so they are on none — assign them on the Teams page.`
        : `${who.slice(0, -1).join(', ')} and ${who.at(-1)} name teams no longer on the team list, so they are on none — assign them on the Teams page.`;
};
// The member profile page: the member saved, the move on the team list refused — owed to the next Save changes.
export const TEAM_MOVE_CHANGED = 'Saved, but the team list changed since this page loaded — it now shows the latest. Save changes tries the list again.';
// …and when the latest could not be read: the same, without saying the page shows it. Neither says Reload (R16b).
export const TEAM_MOVE_CHANGED_UNREAD = 'Saved, but the team list changed since this page loaded. Save changes tries the list again.';
// …when this page's copy needed no change and the latest could not be read; and when the team is gone from the list, the
// move then owed no more (state §0.408).
export const TEAM_MOVE_UNREAD = 'Saved, but the team list could not be read. Save changes tries the list again.';
export const TEAM_MOVE_GONE = 'Saved, but that team is no longer on the team list. Pick another.';

// The settings panels' words (state §0.226 — batch 4b-3, step B-3). A panel whose save was refused as stale is drawn
// again on the latest (J-B5), these words above it (JB3-1) until Back, another card, or its next save that lands.
export const PANEL_CHANGED = 'These settings changed since this page loaded — it now shows the latest. Make your change again.';
// Features: a typed API key is never kept across the latest — nor shown back (J-B12).
export const PANEL_CHANGED_KEY = PANEL_CHANGED + ' Enter the API key again.';
// Connected apps' Slack Save: a typed webhook URL is not kept across the latest either (JB3-3, state §0.229).
export const PANEL_CHANGED_WEBHOOK = PANEL_CHANGED + ' Enter the webhook URL again.';
// The leave guards, when "Save changes and continue" was refused as stale and the page took the latest (J-B11,
// verbatim)…
export const LEAVE_STALE = 'Another change landed first — the page now shows the latest. Your changes were not saved.';
// …and when an earlier part of the same save landed before the part refused (JB3-5 — the Sales Manager's drafts).
export const LEAVE_STALE_PART = 'Another change landed first — the page now shows the latest. That change was not saved; the ones saved before it stay saved.';
// Pipelines and the holiday calendar save on each click, one save at a time: a second change while one is out is
// refused with these words, never sent behind it (JB3-8, state §0.228).
export const STILL_SAVING = 'The last change is still saving — try again in a moment.';
// Edit brand handles its own stale refusal: the window stays open on the latest brand with these words (JB3-4).
export const BRAND_CHANGED = 'The brand changed since this window opened — it now shows the latest. Make your change again.';

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/** The tokens a stored `extra` holds: { key: token } — only text tokens; anything else holds none. */
export function revsOf(extra) {
    const revs = isPlain(extra) && isPlain(extra.revs) ? extra.revs : {};
    return Object.fromEntries(Object.entries(revs).filter(([, v]) => typeof v === 'string'));
}

/**
 * What a save says it loaded: { checked: false } when the body names no `ifRevs` (Q6 — accepted unchecked);
 * { checked: true, revs } when it is an object of tokens or nulls (null: "there was none"); else { error } (a 400).
 */
export function ifRevsOf(body) {
    if (!isPlain(body) || !('ifRevs' in body)) return { checked: false };
    const sent = body.ifRevs;
    if (!isPlain(sent) || Object.values(sent).some((v) => v !== null && typeof v !== 'string')) {
        return { error: 'ifRevs must name a revision or null for each key.' };
    }
    return { checked: true, revs: { ...sent } };
}

/** The body's settings — a copy, without `ifRevs` or `revs` (a body never writes tokens). */
export function bodyKeys(body) {
    const { ifRevs: _ifRevs, revs: _revs, ...data } = isPlain(body) ? body : {};
    return data;
}

/** The keys of a save that a token covers. */
export const revKeysOf = (data) => Object.keys(isPlain(data) ? data : {}).filter((k) => REV_KEY_SET.has(k));

/** The keys whose token moved: what the save loaded (a key it names no token for: none) against what is stored. */
export const staleKeys = (ifRevs, storedRevs, keys) =>
    keys.filter((k) => ((ifRevs || {})[k] ?? null) !== ((storedRevs || {})[k] ?? null));

/**
 * The keys of `extra` this save writes: those it sent (never integrationRequests, Q15, or dealModel, AI scoring 2A; the
 * API key only when it is set, cleared or moved — keyAction), and aiSettings when the stored blob needs its scrub.
 */
export function writtenKeys(data, storedKeys, { keyAction = null, aiScrubbed = false } = {}) {
    const known = new Set(storedKeys);
    const out = Object.keys(isPlain(data) ? data : {})
        .filter((k) => known.has(k) && !SERVER_KEYS.has(k) && k !== 'anthropicApiKey');
    if (keyAction) out.push('anthropicApiKey');
    if (aiScrubbed && !out.includes('aiSettings')) out.push('aiSettings');
    return out;
}

/** The columns a save sends, as the row would store them (`row` is the PUT's built row): its column name → value. */
export function columnsSent(data, row) {
    const out = {};
    for (const k of COLUMN_KEYS) if (k in data) out[k] = row[k];
    if ('funnelStages' in data) out.stages = row.stages;
    if ('painPoints' in data) out.painPoints = row.painPoints;
    return out;
}

/** A new token for each key. `mint` makes one (the server's is random). */
export const revsMinted = (keys, mint) => Object.fromEntries([...new Set(keys)].map((k) => [k, mint()]));

/** The keys a stored `extra` holds that the save's own list does not — dropped by the write (state §0.171). */
export const keysDropped = (stored, keep) => Object.keys(isPlain(stored) ? stored : {}).filter((k) => !keep.has(k));

/** Only the keys named. */
export const pick = (obj, keys) => Object.fromEntries(keys.filter((k) => k in (obj || {})).map((k) => [k, obj[k]]));

// The screens' half (state §0.225 — batch 4b-3, step B-2): what a save sends, what a refusal names, and the tokens
// the app's copy holds after a save landed.

/**
 * The body a save sends. With no tokens named (`revs` undefined) the payload as it is — accepted unchecked (Q6: a
 * screen not converted yet). Else with `ifRevs`: for each key of the payload a token covers, the token the screen
 * loaded, or null where it holds none (`revs` null or {}: checked, every token null).
 */
export function withIfRevs(payload, revs) {
    if (revs === undefined) return payload;
    return { ...payload, ifRevs: Object.fromEntries(revKeysOf(payload).map((k) => [k, typeof revs?.[k] === 'string' ? revs[k] : null])) };
}

/** The keys a stale refusal names (a 409 with `code: 'stale'`; [] when it names none) — null for any other answer. */
export const staleOf = (status, body) => (status === 409 && body?.code === 'stale'
    ? (Array.isArray(body.stale) ? body.stale.filter((k) => typeof k === 'string') : [])
    : null);

/** The tokens held, with those a save answered set over them key by key — the held set is never replaced whole. */
export const revsAfter = (held, answered) => ({ ...revsOf({ revs: held }), ...revsOf({ revs: answered }) });
