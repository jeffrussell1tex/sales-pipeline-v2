// Shared settings save.
//
// Every settings panel used this shape:
//
//     try { await dbFetch('/.netlify/functions/settings', {...}); }
//     catch (e) { console.error('save x', e); }
//     setSaving(false); setDirty(false);
//
// which is wrong twice over. dbFetch resolves the promise for ANY response, so a
// 403 or 500 never reaches the catch — and the dirty flag is cleared regardless,
// so a failed save is indistinguishable from a successful one. After the SVR-2
// change made PUT /settings Admin-only, a non-admin's save silently did nothing
// and the panel said it had worked.
//
// This throws a readable Error on a non-2xx so callers can surface it and keep
// the panel dirty.
//
// It answers only in the org that asked (state §0.175). A save whose answer comes
// back after an org switch never settles: the panel that asked was unmounted by
// the switch, and what it would do next — copy the saved keys into the app's
// settings, roll back to its snapshot of the last org's settings, report an
// error — would land on the new org's screen. Every caller is a Settings panel,
// inside the tabs that remount on a switch, so nothing waits on it. A send that
// never reached the server is the same (state §0.226 — JB3-7c): in the org that
// asked it throws writeSettings' words for it (NETWORK_ERROR); after a switch it
// never settles.
//
// Each save names the revision token it loaded for every key it sends (state
// §0.225 — batch 4b-3, step B-2; src/utils/settingsRevs.js). The server refuses
// one whose token has moved since — another tab or another Admin saved that key
// first — with a 409 `code: 'stale'`, and writes nothing of it. putSettings
// throws that refusal with `.stale` (the keys that moved) on the Error. Called
// with no tokens at all it sends none, and the save is accepted unchecked, as
// every save was before (Q6 — the panels not converted yet). A save that lands
// answers each key's new token; the caller merges them into the app's copy with
// the values (revsAfter), so its next save names them.
//
// writeSettings is the same send for a screen that handles a refusal in line: it
// never throws, and answers dbWrite's shape and words, `stale` on a stale
// refusal. takeLatestSettings is what every stale refusal does next (J-B4): one
// read, the latest values and their tokens put in the app's copy together, the
// way the load puts them. addToSettingsList makes an addition to one list that
// no screen drafted by hand — the member invite's and import's teams (Q5):
// refused as stale, it takes the latest and makes the same addition once more on
// it; a second refusal is `twice`, and the screen says so. A list this page's copy says needs no change is read again
// before that is believed (state §0.408): addToSettingsList by itself, Assign and the profile's move by listToSend.
import { dbFetch, requestOrg, stillOrg, stopped, refusalOf, NETWORK_ERROR } from '../../../utils/storage.js';
import { withIfRevs, staleOf, revsAfter } from '../../../utils/settingsRevs.js';
import { settingsAsLoaded } from '../../../utils/settingsDefaults.js';
import { rosterNamed } from '../../../utils/teamMembership.js';
import { refusalWords, heardRefusal, maybeSaid, refusalError, failureWords } from '../../../utils/refusalWords.js';

// Since §0.264 (the unknown-save rule, Part 5 — Jeff's Q1, Q2): only the server's own refusal (a 4xx in its words) proves
// nothing was written. putSettings throws it with `unknown: false` — its words, the Admin role's sentence for its own
// 403, `.stale` for a stale one; any other answer, or none, may have saved the settings: it throws the may-have sentence
// in full (`unknown: true`, `said: true`), which a panel says as it is and the leave guard says as may-have. writeSettings
// answers `unknown` beside its words.
export const maybeSettingsError = (words) => Object.assign(new Error(maybeSaid('The settings', 'saved', words, true)), { unknown: true, said: true });
// A panel's words for a thrown save, with its own "not" sentence only for the server's own refusal: `notSaid(e)` is
// the refusal's words; a may-have error is said as it is. Since §0.411 an error the runtime raised after the answer (a
// TypeError in a landing) proves nothing either: may-have, in plain words, never the runtime's own.
const raised = (e) => e instanceof Error && e.unknown !== false && Object.getPrototypeOf(e) !== Error.prototype;
export const settingsSaid = (e, notSaid = failureWords) => {
    if (e && e.unknown === true) return e.message;
    return raised(e) ? maybeSettingsError(failureWords(e)).message : notSaid(e);
};
// What a panel's words become at Cancel: a refusal goes with the draft it was about; that a save may have landed stays — the
// values Cancel puts back may not be the stored ones (state §0.411).
const MAYBE_LEAD = maybeSettingsError('-').message.slice(0, -1);
export const keptAfterCancel = (words) => (String(words || '').startsWith(MAYBE_LEAD) ? words : '');

const SETTINGS_URL = '/.netlify/functions/settings';

export async function putSettings(payload, revs) {
    const askedOrg = requestOrg();
    let res;
    try {
        res = await dbFetch(SETTINGS_URL, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(withIfRevs(payload, revs)),
        });
    } catch {
        if (!stillOrg(askedOrg)) return stopped();
        throw maybeSettingsError(NETWORK_ERROR);   // no answer may have saved them (state §0.264)
    }
    if (!stillOrg(askedOrg)) return stopped();
    if (!res.ok) {
        // The server's words with their ref, else "The server returned N." (§0.247, docs/design/refusal-sweep Part 8) —
        // it said "HTTP N" and dropped the ref. A body that is not JSON is none; staleOf reads none as no stale refusal.
        let d = null;
        try { d = await res.json(); } catch (_) {}
        if (!stillOrg(askedOrg)) return stopped();
        const heard = heardRefusal(res.status, d);
        // The Admin role's sentence for the server's own 403 (state §0.264: a wordless 403 proves nothing — said as may-have).
        if (heard && res.status === 403) throw refusalError('You need the Admin role to change these settings.', true);
        const msg = refusalWords(res, d);
        const stale = staleOf(res.status, d);
        if (stale) throw Object.assign(new Error(msg), { stale, unknown: false });
        if (heard) throw refusalError(msg, true);
        throw maybeSettingsError(msg);
    }
    const body = await res.json().catch(() => ({}));
    if (!stillOrg(askedOrg)) return stopped();
    return body ?? {};   // a 200 holding null: the save landed (state §0.411)
}

// The same save for a screen that handles a refusal in line: it never throws.
// It answers { ok, status, error, data, revs } — dbWrite's shape, and its words
// for a refusal and for a network failure — with `stale` (the keys that moved)
// on a stale refusal; `revs` holds the tokens a landed save answered. After an
// org switch it never settles, at the send or at the body read.
export async function writeSettings(payload, revs) {
    const askedOrg = requestOrg();
    let res;
    try { res = await dbFetch(SETTINGS_URL, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(withIfRevs(payload, revs)) }); }
    catch { return stillOrg(askedOrg) ? { ok: false, status: 0, error: NETWORK_ERROR, unknown: true } : stopped(); }
    const answer = await res.json().catch(() => null);
    if (!stillOrg(askedOrg)) return stopped();
    if (res.ok) return { ok: true, status: res.status, error: null, data: answer, revs: revsAfter(null, answer?.revs) };
    const stale = staleOf(res.status, answer);
    const error = await refusalOf({ status: res.status, json: async () => answer });
    return { ok: false, status: res.status, error, unknown: !heardRefusal(res.status, answer), ...(stale ? { stale } : {}) };
}

// What a stale refusal does next (J-B4): read settings once, and put the latest
// in the app's copy — the values and their tokens as one set, the roster kept,
// as the load builds it (settingsAsLoaded), its members' teams named as the latest
// list names them (state §0.408). It answers the latest settings, or
// null when they could not be read, and then sets nothing. After an org switch
// it never settles.
export async function takeLatestSettings(setSettings) {
    const askedOrg = requestOrg();
    let data = null;
    try { const r = await dbFetch(SETTINGS_URL); data = r.ok ? await r.json() : null; } catch { data = null; }
    if (!stillOrg(askedOrg)) return stopped();
    if (!data || !data.settings) return null;
    setSettings((prev) => { const next = settingsAsLoaded(prev, data.settings); return { ...next, users: rosterNamed(next.users, data.settings.teams) }; });
    return data.settings;
}

// The list a move is made on (state §0.408): this page's copy when it changes there, else the latest — "already so" on a
// copy another tab has changed since proves nothing. { made: apply's answer, rev: that list's token, latest: the settings
// read, or null } — or { unread: true }. Never settles after an org switch.
export async function listToSend(key, apply, { list, rev, setSettings }) {
    const made = apply(list);
    if (made.changed) return { made, rev, latest: null };
    const latest = await takeLatestSettings(setSettings);
    return latest ? { made: apply(latest[key]), rev: latest.revs?.[key] ?? null, latest } : { unread: true };
}

// An addition to one settings list that no screen drafted by hand (Q5): the
// member invite's and import's teams. `apply(list)` answers { [key]: next,
// changed }, as teamsWithMembers does; `list` and `rev` are the list and its
// token from the same render. Refused as stale, it takes the latest and makes
// the same addition once more, on the latest list with its token. It answers
// { ok: true } when the addition landed, { ok: true, already: true } when the
// latest list already held it (this page's copy holding it is no proof: the latest
// is read, state §0.408) — each with `missing`, the members whose team that list
// does not have, when there are some — `twice` when the second try was refused too (the
// latest is on screen by then), or writeSettings' refusal — a 403, a 404 or the
// network is never tried again. It never throws, and never settles after an org
// switch.
export async function addToSettingsList(key, apply, { list, rev, setSettings }) {
    let held = list, token = rev ?? null;
    for (let tries = 0; tries < 2; tries++) {
        const made = apply(held);
        const missing = made?.missing ? { missing: made.missing } : {};
        if (!made?.changed && (tries > 0 || !made?.named)) return { ok: true, already: tries > 0, ...missing };
        const w = made.changed ? await writeSettings({ [key]: made[key] }, { [key]: token }) : null;
        if (w?.ok) {
            setSettings((prev) => ({ ...prev, [key]: made[key], revs: revsAfter(prev?.revs, w.revs) }));
            return { ok: true, ...missing };
        }
        if (w && !w.stale) return w;
        const latest = await takeLatestSettings(setSettings);
        if (!latest) return w ? { ok: false, status: 409, error: w.error, stale: w.stale, unknown: false } : { ok: false, status: 0, error: 'it could not be read.', unknown: false };
        held = latest[key];
        token = latest.revs?.[key] ?? null;
    }
    return { ok: false, status: 409, stale: true, twice: true, unknown: false };
}
