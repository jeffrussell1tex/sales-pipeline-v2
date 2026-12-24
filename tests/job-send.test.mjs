// tests/job-send.test.mjs — the one office press on a job (state §0.445; src/utils/jobSend.js), RUN over a small server that
// refuses and lands as dispatch-jobs.mjs does (its own rules: seenIn, pressLanded, movedWords): what each press answers, and
// a refusal that is about the member's own earlier press.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pressJob } from '../src/utils/jobSend.js';
import { jobChanges, scheduleFields, heldCrewFields, editorFields, rebaseDraft, seenIn, sentOf, jobHolds, pressLanded, movedWords, sameAppointment, sameCrew, sameUnits } from '../src/utils/jobChanges.js';
import { sameText, addressOf } from '../src/utils/jobAddress.js';

const JOB = { id: 'j1', title: 'Boiler', status: 'unscheduled', assignedTechId: null, coTechIds: [], scheduledDate: null, scheduledStart: null, scheduledEnd: null,
    timeSlot: 'anytime', durationMinutes: 120, crewSize: 1, priority: 'normal', assignedEquipmentIds: [], locationId: 'l1' };
const MAIN = { id: 'l1', customerId: 'c1', address: '1 Main St', city: 'Austin', state: 'TX', zip: '78701' };
const OAK = { address: '2 Oak Ave', city: 'Austin', state: 'TX', zip: '78702' };
const answerOf = (status, body) => {
    const said = structuredClone(body);   // as it stood when answered
    return { ok: status < 300, status, json: async () => { if (body === undefined) throw new SyntaxError('Unexpected token'); return said; } };
};

// The office PUT over one job and its address. `next` — how the next answers reach the screen: 'lost' (landed, the request
// threw), 'gone' (never arrived), 'page' (landed, a 502's page), 'blank' (landed, a 200 that is not JSON).
const serverOf = (job = JOB, location = MAIN) => {
    const s = { job: structuredClone(job), location: location && { ...location }, sent: [], next: [] };
    s.put = async (body) => {
        s.sent.push(structuredClone(body));
        const how = s.next.shift();
        if (how instanceof Object) return how;
        if (how === 'gone') throw new TypeError('Failed to fetch');
        const { seen, error, field } = seenIn(body);
        if (error) return answerOf(400, { error, field });
        const sets = sentOf(body), beside = () => ({ job: s.job, location: s.location });
        const moved = (seen.status !== undefined && s.job.status !== seen.status) || (seen.appointment && !sameAppointment(s.job, seen.appointment))
            || (seen.crew && !sameCrew(s.job, seen.crew)) || (seen.units && !sameUnits(s.job, { assignedEquipmentIds: seen.units }));
        const placed = !body.newLocation || sameText(body.newLocation, s.location);
        const elsewhere = 'fromAddress' in body && !(body.newLocation && placed) && !sameText(body.fromAddress, s.location);
        let answer;
        if (moved || elsewhere) {
            answer = placed && jobHolds(s.job, sets) && pressLanded(s.job, sets, seen) ? answerOf(409, { error: 'This job holds what you sent already.', code: 'already', ...beside() })
                : answerOf(409, { error: moved ? movedWords(s.job, seen) : 'This job’s address changed since this screen loaded it. Nothing was saved.', code: 'stale', ...beside() });
        } else {
            Object.assign(s.job, sets);
            if (body.newLocation) { s.location = { ...MAIN, ...body.newLocation, id: 'l2' }; s.job.locationId = 'l2'; } else if (sets.locationId === null) s.location = null;
            answer = answerOf(200, beside());
        }
        if (how === 'lost') throw new TypeError('Failed to fetch');
        return how === 'page' ? answerOf(502) : how === 'blank' ? answerOf(200) : answer;
    };
    return s;
};
// The board's presses, and the Jobs editor's Save as A1 builds it: its draft rebased onto a job that is not the one it opened.
const at = (date) => (base) => jobChanges(base, scheduleFields({ leadId: 't1', date, start: '08:00', end: '10:00', units: ['u1'] }), 'j1', { checkStatus: true });
const held = (base) => jobChanges(base, heldCrewFields(['t1']), 'j1', { checkStatus: true });
const editor = (opened, draft, typed) => (base, place) => {
    const mine = base === opened ? draft : rebaseDraft(opened, draft, base);
    const body = jobChanges(editorFields(base, base.locationId), editorFields(mine, base.locationId), 'j1', { seen: base });
    if (!typed || sameText(typed, place)) return body;
    return { id: 'j1', ...body, newLocation: addressOf(typed), fromAddress: place ? addressOf(place) : null };
};
const press = (s, kept, bodyOf, more = {}) => pressJob({ id: 'j1', base: JOB, place: MAIN, bodyOf, put: s.put, kept, ...more });

test('nothing to change sends nothing; a press that lands answers the job and its address', async () => {
    const s = serverOf(), kept = new Map();
    assert.deepEqual(await press(s, kept, () => null), { kind: 'none' });
    assert.deepEqual(s.sent, []);
    const seen = [];
    const r = await press(s, kept, (base, place) => { seen.push([base, place]); return at('2026-12-01')(base); });
    assert.deepEqual(seen, [[JOB, MAIN]], 'built once, over the copy the screen holds');
    assert.deepEqual([r.kind, r.job.scheduledDate, r.location, s.sent.length], ['saved', '2026-12-01', MAIN, 1]);
    assert.deepEqual(r.body, s.sent[0]);
    // An address of none is null, one the answer does not name is not known.
    assert.equal((await press(serverOf(JOB, null), kept, at('2026-12-01'))).location, null);
    const old = serverOf(); old.next = [answerOf(200, { job: JOB })];
    assert.equal((await press(old, kept, held)).location, undefined);
});

test('a 2xx that cannot be read landed: no job, no address, and the body to keep', async () => {
    const s = serverOf(), kept = new Map(); s.next = ['blank'];
    const r = await press(s, kept, at('2026-12-01'));
    assert.deepEqual([r.kind, r.job, r.location, kept.size], ['saved', null, undefined, 0]);
    assert.equal(sentOf(r.body).scheduledDate, '2026-12-01');
});

test('an earlier press answered as already landed is saved, with the job as stored', async () => {
    const s = serverOf(), kept = new Map(); s.next = ['lost'];
    await assert.rejects(press(s, kept, at('2026-12-01')), TypeError);
    assert.equal(kept.get('j1').length, 1);
    const r = await press(s, kept, at('2026-12-01'));
    assert.deepEqual([r.kind, r.job.status, r.job.assignedTechId, r.location.id, s.sent.length, kept.size], ['saved', 'scheduled', 't1', 'l1', 2, 0], 'and forgets what it kept');
});

test('a refusal in the server’s words is thrown as one that wrote nothing, and is not kept; a 5xx, a page or a thrown request may have landed, and is', async () => {
    const s = serverOf(), kept = new Map();
    s.next = [answerOf(400, { error: 'No such technician.' }), answerOf(403, { error: 'Not allowed' }), answerOf(500, { error: 'Internal server error' }), 'page', 'gone', answerOf(409, { error: 'Two customers.', code: 'dealCustomers', job: JOB })];
    const bodyOf = held, thrown = async () => { try { await press(s, kept, bodyOf, { forbidden: 'Your role cannot schedule jobs.' }); } catch (e) { return [e.message, e.unknown]; } return null; };
    assert.deepEqual(await thrown(), ['No such technician.', false]);
    assert.deepEqual(await thrown(), ['Your role cannot schedule jobs.', false]);
    assert.equal(kept.size, 0);
    assert.deepEqual(await thrown(), ['Internal server error', true]);
    assert.deepEqual(await thrown(), ['The server returned 502.', true]);
    assert.deepEqual(await thrown(), ['Failed to fetch', undefined], 'the network’s own error');
    assert.equal(kept.get('j1').length, 3);
    assert.deepEqual(await thrown(), ['Two customers.', false]);
    assert.equal(kept.get('j1').length, 3, 'a refusal says nothing of the ones before it');
});

test('a job another member moved is stale, as it stands, in the server’s words — sent once', async () => {
    const s = serverOf({ ...JOB, status: 'scheduled', scheduledDate: '2026-12-09' }), kept = new Map();
    const r = await press(s, kept, at('2026-12-01'));
    assert.deepEqual([r.kind, r.job.scheduledDate, r.location.id, r.words, s.sent.length],
        ['stale', '2026-12-09', 'l1', 'This job is scheduled now — it changed since this screen loaded it. Nothing was saved.', 1]);
});

test('the member’s own press landed unheard, then another: taken as the base and sent once more — never "it changed"', async () => {
    for (const how of ['lost', 'page']) {
        const s = serverOf(), kept = new Map(); s.next = [how];
        await assert.rejects(press(s, kept, at('2026-12-01')));
        // The screen still holds the job as it was: the member picks another day.
        const r = await press(s, kept, at('2026-12-02'));
        assert.equal(r.kind, 'saved', 'REGRESSION: refused as changed since, by the member’s own press');
        assert.deepEqual([r.job.scheduledDate, s.job.scheduledDate, s.sent.length, kept.size], ['2026-12-02', '2026-12-02', 3, 0]);
        assert.equal(s.sent[2].fromStatus, 'scheduled');
        assert.equal(s.sent[2].fromAppointment.scheduledDate, '2026-12-01', 'over the job as stored');
        // What was sent, both times together: what the job holds that the screen's copy does not, were the answer unread.
        assert.deepEqual([r.body.assignedTechId, r.body.scheduledDate], ['t1', '2026-12-02']);
    }
});

test('a press that landed and one that never arrived: the job stands as the first left it, and the third is sent over that', async () => {
    const s = serverOf(), kept = new Map(); s.next = ['lost', 'gone'];
    await assert.rejects(press(s, kept, held));
    await assert.rejects(press(s, kept, at('2026-12-01')));
    const r = await press(s, kept, at('2026-12-02'));
    assert.deepEqual([r.kind, s.job.scheduledDate, s.sent.length], ['saved', '2026-12-02', 4]);
});

test('nothing left to change over the job as stored: saved, nothing more sent', async () => {
    const s = serverOf(), kept = new Map(); s.next = ['lost'];
    await assert.rejects(press(s, kept, at('2026-12-01')));
    const once = (base) => (base === JOB ? at('2026-12-02')(base) : null);
    const r = await press(s, kept, once);
    assert.deepEqual([r.kind, r.job.scheduledDate, s.sent.length, kept.size], ['saved', '2026-12-01', 2, 0]);
});

test('refused again on the second sending: stale, and no third', async () => {
    const s = serverOf(), kept = new Map(); s.next = ['lost'];
    await assert.rejects(press(s, kept, at('2026-12-01')));
    let sent = 0;
    const put = async (body) => {
        const res = await s.put(body);
        if (++sent === 1) Object.assign(s.job, { status: 'en_route' });   // the technician starts travel between the two
        return res;
    };
    const r = await press(s, kept, at('2026-12-02'), { put });
    assert.deepEqual([r.kind, r.words, r.job.status, sent], ['stale', 'This job is en route now — it changed since this screen loaded it. Nothing was saved.', 'en_route', 2]);
    // Refused each time with the job as the member's own press left it: still twice, never a loop.
    const mine = structuredClone(s.job); mine.status = 'scheduled';
    let asked = 0;
    const refuses = async () => { if (++asked > 5) throw new Error('sent on and on'); return answerOf(409, { error: 'Moved.', code: 'stale', job: mine, location: MAIN }); };
    const again = new Map([['j1', [at('2026-12-01')(JOB)]]]);
    assert.deepEqual([(await press(s, again, at('2026-12-02'), { put: refuses })).kind, asked], ['stale', 2]);
});

test('another member’s change is never taken as the member’s own', async () => {
    // The first press never arrived; another member scheduled the job.
    let s = serverOf(), kept = new Map(); s.next = ['gone'];
    await assert.rejects(press(s, kept, at('2026-12-01')));
    Object.assign(s.job, { status: 'scheduled', scheduledDate: '2026-12-09', assignedTechId: 't7' });
    assert.deepEqual([(await press(s, kept, at('2026-12-02'))).kind, s.sent.length, s.job.assignedTechId], ['stale', 2, 't7']);
    // It landed, and another member moved the job on since.
    s = serverOf(); kept = new Map(); s.next = ['lost'];
    await assert.rejects(press(s, kept, at('2026-12-01')));
    Object.assign(s.job, { scheduledDate: '2026-12-09' });
    assert.deepEqual([(await press(s, kept, at('2026-12-02'))).kind, s.job.scheduledDate], ['stale', '2026-12-09']);
    // It landed on another field, and explains nothing of the move that refused the next.
    s = serverOf(); kept = new Map(); s.next = ['lost'];
    await assert.rejects(press(s, kept, editor(JOB, { ...JOB, title: 'Mine' })));
    Object.assign(s.job, { status: 'cancelled' });
    const r = await press(s, kept, editor(JOB, { ...JOB, title: 'Mine', status: 'scheduled' }));
    assert.deepEqual([r.kind, s.job.status, s.sent.length], ['stale', 'cancelled', 2], 'REGRESSION: a job another member cancelled, scheduled over them');
});

test('an address: the member’s own, landed unheard, is the base of the next; another member’s is not', async () => {
    let s = serverOf(), kept = new Map(); s.next = ['lost'];
    await assert.rejects(press(s, kept, editor(JOB, JOB, OAK)));
    const FIR = { ...OAK, address: '3 Fir Ln' };
    let r = await press(s, kept, editor(JOB, JOB, FIR));
    assert.deepEqual([r.kind, r.location.address, s.sent.length, s.sent[2].fromAddress], ['saved', '3 Fir Ln', 3, OAK]);
    // Another member's address since.
    s = serverOf(); kept = new Map(); s.next = ['lost'];
    await assert.rejects(press(s, kept, editor(JOB, JOB, OAK)));
    s.location = { ...MAIN, address: '9 Elm St' };
    r = await press(s, kept, editor(JOB, JOB, FIR));
    assert.deepEqual([r.kind, r.location.address, s.location.address], ['stale', '9 Elm St', '9 Elm St']);
    // The title landed; the address is another member's.
    s = serverOf(); kept = new Map(); s.next = ['lost'];
    await assert.rejects(press(s, kept, editor(JOB, { ...JOB, title: 'Mine' })));
    s.location = { ...MAIN, address: '9 Elm St' };
    assert.deepEqual([(await press(s, kept, editor(JOB, { ...JOB, title: 'Mine 2' }, FIR))).kind, s.location.address, s.job.title], ['stale', '9 Elm St', 'Mine'], 'REGRESSION: another member’s address written over');
    // Cleared by the member, landed unheard; then one typed.
    s = serverOf(); kept = new Map(); s.next = ['lost'];
    await assert.rejects(press(s, kept, () => ({ id: 'j1', locationId: null, fromAddress: addressOf(MAIN) })));
    r = await press(s, kept, editor(JOB, JOB, OAK));
    assert.deepEqual([r.kind, s.location.address, s.sent[2].fromAddress], ['saved', '2 Oak Ave', null]);
});

test('an org switched while a request was out: nobody’s answer, whatever it was, and nothing kept', async () => {
    for (const how of [undefined, 'blank', 'gone', 'page', answerOf(409, { error: 'Moved.', code: 'stale', job: JOB }), answerOf(400, { error: 'No.' })]) {
        const s = serverOf(), kept = new Map(); s.next = [how];
        assert.deepEqual(await press(s, kept, held, { still: () => false }), { kind: 'left' });
        assert.deepEqual([s.sent.length, kept.size], [1, 0]);
    }
});

test('a refusal about another job is a refusal, never this job’s move', async () => {
    const s = serverOf(); s.next = [answerOf(409, { error: 'Moved.', code: 'stale', job: { ...JOB, id: 'j9' } })];
    await assert.rejects(press(s, new Map(), held), (e) => e.message === 'Moved.' && e.unknown === false);
});
