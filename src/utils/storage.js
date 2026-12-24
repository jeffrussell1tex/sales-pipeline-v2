import { heardRefusal, landedBefore } from './refusalWords.js';
import { SCREEN_DAY_HEADER, todayLocal } from './dateLocal.js';
import { reportNoAnswer } from './errorReport.js';
import { PAGE_VERSION, PAGE_VERSION_HEADER, OLD_PAGE, isOtherVersion } from './pageVersion.js';

// Safe localStorage wrapper
export const safeStorage = {
    getItem(key) { try { return localStorage.getItem(key); } catch(e) { return null; } },
    setItem(key, val) { try { localStorage.setItem(key, val); } catch(e) {} },
    removeItem(key) { try { localStorage.removeItem(key); } catch(e) {} }
};

// Waits until window.__getClerkToken is available (set by App.jsx after Clerk+org initializes)
// Polls every 100ms for up to 8 seconds, then gives up.
export const waitForToken = () => new Promise((resolve) => {
    if (typeof window.__getClerkToken === 'function') { resolve(); return; }
    let attempts = 0;
    const interval = setInterval(() => {
        attempts++;
        if (typeof window.__getClerkToken === 'function') {
            clearInterval(interval);
            resolve();
        } else if (attempts > 80) { // 8 seconds max
            clearInterval(interval);
            // Giving up here sends the caller's request WITHOUT a token — a 401.
            // Every load keys on an active org now (App.jsx activeOrgId, state
            // §0.125), so this line should never print; if it does, a caller is
            // fetching before sign-in again.
            console.warn('waitForToken: no Clerk token after 8 s — the request will go out unauthenticated (401)');
            resolve();
        }
    }, 100);
});

// The org every request is made for (state §0.173): the org on screen NOW. App.jsx
// sets it as it renders — before any effect of that render runs, a child's or
// App's own — and the token getter reads it when a request is made. The getter
// used to close over the org of the render that installed it, and App's effects
// run after its children's: in the commit that switched the org, a tab's effect
// fetched with the PREVIOUS org's token (observed: Home's pinned reports).
let requestOrgId = null;
export const setRequestOrg = (orgId) => { requestOrgId = orgId || null; };
export const requestOrg = () => requestOrgId;
// True while the org that asked is still the org on screen. A load takes
// requestOrg() when it starts and checks this when its answer lands: an answer
// for an org the user has switched away from is dropped, never shown under the
// new org's name.
export const stillOrg = (askedOrgId) => !!askedOrgId && askedOrgId === requestOrgId;
// An action cut by an org switch stops and never settles (state §0.175): what it
// would do next — set the screen, send its next request — belongs to an org no
// longer on screen, and whoever asked was remounted by the switch.
export const stopped = () => new Promise(() => {});

// A page of another version (state §0.450): App hands in what offers the reload — said at each save refused for it, and once as
// the page is brought back to the front, before anything is typed (the static file; one not read says nothing).
let sayOldPage = null;
const pageIsOld = async () => {
    try { const res = await fetch('/page-version.json', { cache: 'no-store' }); return res.ok && isOtherVersion(await res.json()); } catch { return false; }
};
export const watchPage = (say) => {
    let done = false;
    const shown = async () => {
        if (done || document.visibilityState !== 'visible' || !(await pageIsOld()) || done) return;
        done = true;
        say();
    };
    sayOldPage = say;
    document.addEventListener('visibilitychange', shown);
    return () => { done = true; if (sayOldPage === say) sayOldPage = null; document.removeEventListener('visibilitychange', shown); };
};

// Authenticated fetch — injects Clerk JWT, the page's version (guide §18b263), and the day it is here: what the server dates by "today" is this day, not UTC's
// (state §0.425).
// window.__getClerkToken is set by App.jsx after useAuth() initializes
export const dbFetch = async (url, options) => {
    const askedOrg = requestOrg();   // a report names the org asked in, not the one switched to since
    let token = '';
    try {
        if (typeof window.__getClerkToken === 'function') {
            token = await window.__getClerkToken();
        }
    } catch(e) {
        console.warn('Failed to get Clerk token:', e);
    }

    const authHeaders = token ? { 'Authorization': 'Bearer ' + token } : {};
    const mergedOptions = {
        ...options,
        headers: { 'Content-Type': 'application/json', ...(options?.headers || {}), [SCREEN_DAY_HEADER]: todayLocal(), [PAGE_VERSION_HEADER]: String(PAGE_VERSION), ...authHeaders }
    };
    return fetch(url, mergedOptions)
        .then(r => {
            if (!r.ok) console.error(`DB error ${r.status} ${r.statusText} [${options?.method || 'GET'} ${url}]`);
            if (r.status === OLD_PAGE) sayOldPage?.();
            reportNoAnswer(url, options?.method, r, askedOrg);   // a 5xx no function of ours answered (state §0.450); left to run
            return r;
        })
        .catch(err => { console.error(`Network error [${options?.method || 'GET'} ${url}]:`, err); throw err; });
};

// dbFetch resolves for ANY response, including 4xx/5xx (guide §18b1). That is the
// right default for callers that want the Response, but it means a bare
//
//     dbFetch(url, { method: 'PUT', ... }).catch(err => console.error(err))
//
// swallows every server rejection: the catch only fires on a network failure, so a
// 403 or 500 is invisible and the optimistic UI state is never rolled back. Five
// such sites were live in the hooks, including the Closed Lost write, which also
// called addAudit() unconditionally — leaving the audit log asserting a deal was
// lost while the row in the database was still open.
//
// What a refused request says — dbWrite's words, and the documents hook's (state
// §0.181): a 403 is a permission sentence; otherwise the server's own error, with the
// ref of its log line when it sent one; otherwise the status. Reads the body; never
// throws.
export const refusalOf = async (res) => refusalFrom(res, await bodyOf(res));
// …from a body already read (null when it was not JSON): dbWrite reads it once, for these words and for whether the
// server itself refused (heardRefusal).
export const refusalFrom = (res, body) => {
    // The permission sentence for the server's own 403 only (state §0.264, the unknown-save rule, Part 5): a 403 with no
    // words of the server's — a gateway's — proves nothing, and is said by its status inside the may-have sentence.
    if (res.status === 403 && heardRefusal(res.status, body)) return 'You do not have permission to make this change.';
    // serverErrorBody sends { error, requestId }; surface the ref so the
    // exact Netlify function log line can be found.
    // Words that are text and not blank (§0.264: a blank `error` read as its words said nothing — a 403's among them).
    if (typeof body?.error === 'string' && body.error.trim()) return body.requestId ? `${body.error} (ref ${body.requestId})` : body.error;
    return `The server returned ${res.status}.`;
};
// …and one that never reached the server: one sentence on every screen (§0.249, docs/design/refusal-sweep Q4 — Jeff:
// "The server could not be reached." everywhere), failureWords' own for a thrown fetch. It said "Network error — the
// change was not saved." — a claim nothing checked, and a second wording for one failure.
export const NETWORK_ERROR = 'The server could not be reached.';

// dbWrite is for write paths. It resolves to { ok, status, error, data, unknown, landed } and
// NEVER throws, so a caller can roll back in one place without a try/catch around every
// call. data: what a write that landed answered — its JSON body, a save's stored row —
// or null; a list takes the server's row, not the copy it sent (state §0.198: the
// Closed Lost save).
// unknown (state §0.261, the unknown-save rule): the answer proves nothing — a request that threw, a 5xx, a page, a
// wordless answer — so the write may have landed: the screen keeps the change and says so (maybeSaid), never "Not saved".
// Only a 4xx in the server's own words (heardRefusal) is a refusal that wrote nothing. landed: a 409 saying the record
// is already stored in this org (landedBefore) — an earlier press of the same create landed.
// The owner a 409 stale names as the record's now (state §0.366): { ownerId, name } in the server's words, else null.
export const currentOwnerOf = (status, body) => {
    const c = body?.current;
    if (status !== 409 || body?.code !== 'stale' || !c || typeof c !== 'object' || !('ownerId' in c)) return null;
    return { ownerId: typeof c.ownerId === 'string' && c.ownerId ? c.ownerId : null, name: typeof c.name === 'string' && c.name.trim() ? c.name : null };
};
const bodyOf = async (res) => { try { return await res.json(); } catch { return null; } };
export const dbWrite = async (url, options) => {
    try {
        const res = await dbFetch(url, options);
        if (res.ok) return { ok: true, status: res.status, error: null, data: await bodyOf(res) };
        const body = await bodyOf(res);
        // The refusal's code too (state §0.282): a Delete refused as 'merged' reads its list again, never puts its stale row back.
        // Who has the record now (state §0.366): a pick refused because the owner changed after the window opened names them.
        const current = currentOwnerOf(res.status, body);   // named only on a stale owner's refusal
        const refused = { ok: false, status: res.status, code: body?.code ?? null, error: refusalFrom(res, body), unknown: !heardRefusal(res.status, body), landed: landedBefore(res.status, body), ...(body?.field ? { field: body.field } : {}) };
        if (refused.landed && body.opportunity) refused.stored = body.opportunity;   // the deal an earlier press made (state §0.376)
        return current ? { ...refused, current } : refused;
    } catch (err) {
        return { ok: false, status: 0, error: NETWORK_ERROR, unknown: true, landed: false };
    }
};
