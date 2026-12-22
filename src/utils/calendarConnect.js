// calendarConnect.js — the browser's side of a calendar Connect (state §0.160).
//
// Every Connect button calls this, through useCalendarConnect. The start is a signed-in POST: it answers with the
// provider's consent page and sets the state's nonce as a cookie on this browser
// (netlify/functions/_oauthState.mjs), and the browser then goes to that page. Who
// connects and to which org are the server's to say, from the verified sign-in — this
// sends only the provider, the scope and where Connect was clicked. (Until §0.160 the
// four buttons put userId, orgId and userRole into the link, and the server believed
// them.)
// A Connect that did not start answers its outcome, in the shape a return is read in (calendarReturn.js), with why in
// `said`: the server's own words, that it could not be reached, or that its answer could not be read. Until §0.415 the page
// was loaded again with a reason from the callback's list, so every failure but a 403 said the server could not store
// the connection, and every 403 that only an Admin can connect. The start stores no connection, so "was not connected"
// holds whatever the answer.
import { dbFetch, requestOrg, stillOrg } from './storage';
import { readRefusal, failureWords } from './refusalWords.js';

export async function startCalendarConnect({ provider, scope, from }) {
    const askedOrg = requestOrg();
    let res = null, data = null, said = '';
    try {
        res = await dbFetch('/.netlify/functions/calendar-oauth-start', {
            method: 'POST',
            body: JSON.stringify({ provider, scope, from }),
        });
        if (res.ok) data = await res.json().catch(() => null);
        else said = await readRefusal(res);
    } catch (e) { said = failureWords(e); }
    // Answered after an organization switch: the provider's page would connect the organization left, and its words are not this one's.
    if (!stillOrg(askedOrg)) return null;
    // Only the provider's own https page — never anywhere else a reply might name.
    if (res?.ok && typeof data?.url === 'string' && data.url.startsWith('https://')) {
        window.location.assign(data.url);
        return null;
    }
    return { status: 'error', provider, scope, from, reason: null, said: said || 'Its answer could not be read.' };
}
