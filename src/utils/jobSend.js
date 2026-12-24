// src/utils/jobSend.js — the one office press on a job (state §0.445; the batch plan's step 102), in place of five copies of
// the same fetch: Schedule now, Hold, Mass-schedule, a time off's return to the queue and the Jobs editor's Save. A press
// whose answer proved nothing is kept: when the next is refused because the job moved, and what stands is that very press,
// the member was told another had changed it — by their own. The job as it stands is the base then, and the press goes once
// more. No React, no list: its callers draw what it answers.
import { jobAnswerOf, pressLanded, seenIn, sentOf } from './jobChanges.js';
import { sameAddress, sameText } from './jobAddress.js';
import { writeRefusalOf, refusalError } from './refusalWords.js';

// Whether what stands is `b`, an earlier press of this member's: the job holds what it set, its address is where the visit
// goes, and all else the refused body saw is as it saw it — a press that landed beside another member's move explains nothing
// of that move, and sent again over it wrote it back.
const ownPress = (b, refused, job, location) => pressLanded(job, { id: job.id, ...sentOf(b) }, { ...seenIn(b).seen, ...seenIn(refused).seen })
    && (b.newLocation ? sameAddress(location, b.newLocation) : 'fromAddress' in b || !('fromAddress' in refused) || sameText(location, refused.fromAddress));

/**
 * @param {object} press
 *   id         the job's
 *   base       the job as its screen holds it, as stored
 *   place      its own address as the screen holds it (null for none); a press that sends no address leaves it out
 *   bodyOf     (base, place) => the body to send, or null for nothing to change. Asked again over the job as stored when the
 *              refusal was the member's own press: it must give the member's changes alone — a form's are rebased onto that
 *              job first, or a field another member changed since goes back as this form took it
 *   put        (body) => the Response (the caller's dbFetch)
 *   kept       Map of job id → the bodies whose answers proved nothing, one for the whole screen
 *   forbidden  the screen's sentence for the server's own 403
 *   still      () => whether the answer is still for the org it was asked in
 * @returns { kind: 'none' }                          nothing to change, nothing sent
 *        | { kind: 'saved', job, location, body }    landed, now or by an earlier press; `job` null when the answer could not
 *                                                    be read — `sentOf(body)` is what it holds
 *        | { kind: 'stale', job, location, words }   refused: the job moved, as it stands now
 *        | { kind: 'left' }                          the org was switched meanwhile: the answer is nobody's here
 *   `location`: the job's own address as answered; null, it has none; undefined, not known. Any other refusal, and a request
 *   that failed, is thrown (refusalError's `unknown`, or the network's own error).
 */
export async function pressJob({ id, base, place, bodyOf, put, kept, forbidden = null, still = () => true }) {
    let body = bodyOf(base, place);
    if (!body) return { kind: 'none' };
    const keep = (b) => kept.set(id, [...(kept.get(id) || []), b]);
    const saved = (job, location, sent) => { kept.delete(id); return { kind: 'saved', job, location, body: sent }; };
    let known;   // its address as the refusal said it: what a second body that names none leaves standing
    let sent = {};   // both bodies when it went twice, the later over the first: together what the job holds that the screen's copy may not
    for (let again = false; ; again = true) {
        sent = { ...sent, ...body };
        let res;
        try { res = await put(body); } catch (e) {
            if (!still()) return { kind: 'left' };
            keep(body);
            throw e;
        }
        if (res.ok) {
            const data = await res.json().catch(() => null);   // landed: an answer that cannot be read keeps the job as sent
            return still() ? saved(data?.job || null, data?.location === undefined ? known : data.location, sent) : { kind: 'left' };
        }
        const r = await writeRefusalOf(res, forbidden);
        if (!still()) return { kind: 'left' };
        const answer = jobAnswerOf(res.status, r.body, id);
        if (!answer) {
            if (!r.heard) keep(body);
            throw refusalError(r.words, r.heard);
        }
        const { job, location } = r.body;
        if (answer === 'already') return saved(job, location, sent);
        if (again || !(kept.get(id) || []).some((b) => ownPress(b, body, job, location))) return { kind: 'stale', job, location, words: r.words };
        body = bodyOf(job, location === undefined ? place : location);
        if (!body) return saved(job, location, sent);   // all of it stands already
        known = 'fromAddress' in body ? undefined : location;
    }
}
