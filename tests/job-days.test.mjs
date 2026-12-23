// The digest and the alert job, each member on their own day and at their own hour (state §0.424; guide §18b238). RUN on the
// gate engine: the jobs whole, the database and the senders faked, each statement read as drizzle writes it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROOT } from './gates/engine.mjs';
import { DB_STEP_MS, MAIL_TIMEOUT_MS, SMS_TIMEOUT_MS } from '../src/utils/jobTime.js';

const G = globalThis.__gates;
const fn = (f) => import(new URL(`netlify/functions/${f}.mjs`, ROOT).href);
const { runDigest } = await fn('digest');
const PA = await fn('pipeline-alerts');
const { dealDays, scoreOrgDeals } = await fn('_dealScore');
const { rosterOf, activitiesByDeal } = await fn('_jobRoster');

const TUE = new Date('2026-11-24T08:00:00Z');
const texting = { smsNotifications: { enabled: true, digest: true }, mobile: '+15551230000' };
const member = (id, over = {}, profile = {}) => ({ id, orgId: 'org_a', role: 'User', name: id, email: `${id}@x.test`, active: true, profile: { digestTime: '08:00', timezone: 'UTC', ...profile }, ...over });
const due = (over = {}) => ({ id: 't1', orgId: 'org_a', ownerId: 'usr_a', title: 'Due today', dueDate: '2026-11-24', completed: false, ...over });
const paramsOf = (op) => op.sql?.()?.params || [];
const textIs = (op) => op.sql?.()?.text || '';

// One run of the digest. `sends` is digest_sends, kept across runs as the table keeps it: a claim lands on no row or on one
// of another day, and answers the row it wrote. `answer(kind)` is the service's; `log` what happened, in order.
async function digest(people, { now = TUE, sends = new Map(), tasks = [due()], deals = [], answer = () => 200, onMail = null, key = 're_test', ...opts } = {}) {
    const log = [], mails = [], was = { fetch: globalThis.fetch, sql: G.sql, env: { ...process.env } };
    const env = { RESEND_API_KEY: key, TWILIO_ACCOUNT_SID: 'AC_test', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM_NUMBER: '+15550000000' };
    for (const [k, v] of Object.entries(env)) { if (v === null) delete process.env[k]; else process.env[k] = v; }
    G.sql = true; G.ops = [];
    G.rows = (op) => {
        const p = paramsOf(op);
        if (op.table === 'users') return people;
        if (op.table === 'tasks') return tasks.filter((t) => p.includes(t.orgId) && (p.length < 2 || p.includes(t.ownerId)));
        if (op.table === 'opportunities') { log.push(`deals ${p.slice(1).join(' ')}`); return deals.filter((d) => p.includes(d.orgId) && (p.includes(d.ownerId) || p.includes(d.id))); }
        if (op.table !== 'digest_sends') return [];
        if (op.kind === 'select') return [...sends].filter(([k, d]) => k.startsWith(`${p[0]}|${p[1]}|`) && d === p[2]).map(([k]) => ({ kind: k.split('|')[2] }));
        if (op.kind === 'insert') {
            const { orgId, userId, kind, day } = op.given, k = [orgId, userId, kind].join('|');
            assert.match(textIs(op), /on conflict .*do update set "day" = .* where \("digest_sends"\."org_id" = \$\d+ and "digest_sends"\."day" <> \$\d+\) returning/, 'one statement, the row made or moved on from another day');
            if (sends.get(k) === day) return [];
            sends.set(k, day); log.push(`claim ${kind}`);
            return [{ day }];
        }
        assert.equal(op.kind, 'update');
        for (const [k, d] of sends) if (k.split('|').every((x) => p.includes(x)) && p.includes(d)) { sends.set(k, op.given.day); log.push(`back ${k.split('|')[2]}`); }
        return [];
    };
    globalThis.fetch = async (url, init) => {
        const text = String(url).includes('api.twilio.com'), m = text ? null : JSON.parse(init.body);
        const kind = text ? 'text' : /overdue/i.test(m.subject) ? 'overdue' : /team health/i.test(m.subject) ? 'team' : /pipeline digest/i.test(m.subject) ? 'deals' : 'tasks';
        assert.ok(init.signal instanceof AbortSignal, `${kind}: bounded`);
        log.push(text ? 'text' : `mail ${m.to[0].split('@')[0]} ${kind}`);
        for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
        onMail?.(kind);
        const status = answer(kind);
        if (status === 'none') throw Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
        if (status === 200 && m) mails.push({ to: m.to[0], kind, html: m.html, subject: m.subject });
        return new Response(status === 200 ? '{"id":"m","sid":"s"}' : 'no', { status });
    };
    try {
        const res = await runDigest({ now, ...opts });
        let body = res.body; try { body = JSON.parse(res.body); } catch { /* the words */ }
        return { status: res.statusCode, body, log, mails, sends, sent: log.filter((l) => l.startsWith('mail ')).map((l) => l.slice(5)) };
    } finally {
        globalThis.fetch = was.fetch; G.sql = was.sql;
        for (const k of Object.keys(env)) { if (was.env[k] === undefined) delete process.env[k]; else process.env[k] = was.env[k]; }
    }
}

test('JD1 a digest is claimed for the member\'s day before its email goes: of two runs at once one alone sends it; its text follows the email', async () => {
    const one = await digest([member('usr_a', {}, texting)]);
    assert.deepEqual(one.log, ['claim taskDigest', 'mail usr_a tasks', 'text']);
    assert.deepEqual([...one.sends], [['org_a|usr_a|taskDigest', '2026-11-24']]);
    // It is claimed while the email is still on its way.
    const people = [member('usr_a')], seen = [], sends = new Map();
    await digest(people, { sends, onMail: () => seen.push([...sends]) });
    assert.deepEqual(seen, [[['org_a|usr_a|taskDigest', '2026-11-24']]]);
    // A run that read "nothing gone" just before another claimed it: its own claim lands on nothing, and it sends nothing.
    const taken = new Map([['org_a|usr_a|taskDigest', '2026-11-24']]);
    taken[Symbol.iterator] = () => [][Symbol.iterator]();   // the read misses it; the claim meets it
    const late = await digest(people, { sends: taken });
    assert.deepEqual([late.status, late.log], [200, []], 'REGRESSION: a digest another run had claimed was mailed again');
});

test('JD2 an email that did not go is given back, and said (a 500), only where the next pass could send it: no key, or "too many"', async () => {
    const again = async (first) => { const a = await digest([member('usr_a', {}, texting)], first); const b = await digest([member('usr_a', {}, texting)], { sends: a.sends }); return [a.status, a.log.at(-1), b.sent]; };
    assert.deepEqual(await again({ answer: () => 429 }), [500, 'back taskDigest', ['usr_a tasks']]);
    assert.deepEqual(await again({ key: null }), [500, 'back taskDigest', ['usr_a tasks']], 'the service not set up: nothing was asked of it');
    assert.equal((await digest([member('usr_a')], { key: null })).body.error, '0 member digest(s) and 0 team digest(s) could not be read; 1 not mailed: the email service is not set up, or is busy');
    // Refused outright, or no answer: once that day — and no text about an email that is not there.
    assert.deepEqual(await again({ answer: () => 422 }), [200, 'mail usr_a tasks', []]);
    assert.deepEqual(await again({ answer: () => 'none' }), [200, 'mail usr_a tasks', []], 'it may have gone: never twice');
    assert.deepEqual(await again({ answer: () => 503 }), [200, 'mail usr_a tasks', []]);
    // A text that fails is no failure of its digest.
    assert.deepEqual(await again({ answer: (kind) => (kind === 'text' ? 400 : 200) }), [200, 'text', []]);
    // What is given back is that member's, that digest's, that day's, in their org.
    const back = await digest([member('usr_a')], { answer: () => 429, sends: new Map([['org_a|usr_b|taskDigest', '2026-11-24'], ['org_a|usr_a|overdueTaskNudge', '2026-11-24']]) });
    assert.deepEqual([...back.sends], [['org_a|usr_b|taskDigest', '2026-11-24'], ['org_a|usr_a|overdueTaskNudge', '2026-11-24'], ['org_a|usr_a|taskDigest', '']]);
});

test('JD3 the run stops itself: a digest is started only with room for its worst case, one not reached is counted — a 500 — and the next pass sends it', async () => {
    const people = ['usr_a', 'usr_b', 'usr_c'].map((id) => member(id)), tasks = people.map((p) => due({ id: 't_' + p.id, ownerId: p.id }));
    const worst = DB_STEP_MS + MAIL_TIMEOUT_MS;
    let t = 0;
    const first = await digest(people, { tasks, clock: () => t, until: MAIL_TIMEOUT_MS + worst - 1, onMail: () => { t += MAIL_TIMEOUT_MS; } });
    assert.deepEqual([first.status, first.sent, first.body], [500, ['usr_a tasks'], { error: '0 member digest(s) and 0 team digest(s) could not be read; 2 left for the next pass: no time', membersFailed: 0, managersFailed: 0, left: 2, givenBack: 0 }]);
    assert.deepEqual([...first.sends.keys()], ['org_a|usr_a|taskDigest'], 'what was not started is not claimed');
    const next = await digest(people, { tasks, sends: first.sends, clock: () => t });
    assert.deepEqual([next.status, next.sent], [200, ['usr_b tasks', 'usr_c tasks']]);
    // With its text the worst case is the text's bound longer; room to the millisecond is room.
    const room = (until, who) => digest([who], { clock: () => 0, until }).then((r) => r.sent.length);
    assert.deepEqual([await room(worst, member('usr_a')), await room(worst - 1, member('usr_a'))], [1, 0]);
    assert.deepEqual([await room(worst + SMS_TIMEOUT_MS, member('usr_a', {}, texting)), await room(worst + SMS_TIMEOUT_MS - 1, member('usr_a', {}, texting))], [1, 0]);
    // Nor is a member's row, or an org's, read that could not be read in time: the platform would end the run before it said so.
    const monday = { now: new Date('2026-11-23T08:00:00Z'), tasks: [] }, both = [member('usr_m', { role: 'Admin' }), member('usr_r')];
    const read = () => G.ops.filter((o) => o.kind === 'select' && o.table !== 'users').length;
    const none = await digest(both, { ...monday, clock: () => 0, until: DB_STEP_MS * 4 - 1 });
    assert.deepEqual([none.status, none.body.left, none.body.membersFailed, none.body.managersFailed, read()], [500, 3, 0, 0, 0]);
    // The team digest too: not reached, before its reads or at its send, is left, not failed.
    const members = await digest(both, { ...monday, clock: () => 0, until: DB_STEP_MS * 6 - 1 });
    assert.deepEqual([members.body.left, members.body.managersFailed, G.ops.some((o) => o.table === 'activities')], [1, 0, false]);
    const late = await digest(both, { ...monday, clock: () => (G.ops.some((o) => o.table === 'activities') ? 9e9 : 0), until: DB_STEP_MS * 6 });
    assert.deepEqual([late.status, late.body.left, late.body.managersFailed, late.sent, G.ops.some((o) => o.table === 'activities')], [500, 1, 0, [], true]);
});

test('JD4 a task\'s deal is named, by its id in the member\'s org, where they may read it — the email printed the id itself', async () => {
    const deal = (id, ownerId, over = {}) => ({ id, orgId: 'org_a', ownerId, opportunityName: `Deal ${id}`, account: 'Acme', stage: 'Proposal', ...over });
    const deals = [deal('d_mine', 'usr_a'), deal('d_theirs', 'usr_b'), deal('d_bare', 'usr_a', { opportunityName: '' }), deal('d_far', 'usr_a', { orgId: 'org_z' })];
    const tasks = [due({ id: 't1', title: 'One', opportunityId: 'd_mine' }), due({ id: 't2', title: 'Two', relatedTo: 'd_theirs' }), due({ id: 't3', title: 'Three', relatedTo: 'd_bare' }), due({ id: 't4', title: 'Four', opportunityId: 'd_far' }),
        due({ id: 't5', title: 'Five', dueDate: '2026-11-20', opportunityId: 'd_mine' })];
    const named = async (role) => {
        const r = await digest([member('usr_a', { role })], { tasks, deals });
        const html = (kind) => r.mails.find((m) => m.kind === kind).html;
        assert.ok(!/d_mine|d_theirs|d_bare|d_far/.test(html('tasks').replace(/Deal d_\w+/g, '')), 'REGRESSION: a deal\'s id in the email');
        assert.equal(r.log.filter((l) => l.startsWith('deals ')).length, 1, 'one read for both emails');
        return [['Deal d_mine', 'Deal d_theirs', 'Acme', 'Deal d_far'].filter((n) => html('tasks').includes(n)), html('overdue').includes('Deal d_mine')];
    };
    assert.deepEqual(await named('User'), [['Deal d_mine', 'Acme'], true], 'a teammate\'s deal is not named to a Sales Rep; a deal with no name is its account');
    assert.deepEqual(await named('Admin'), [['Deal d_mine', 'Deal d_theirs', 'Acme'], true], 'another org\'s, never');
    // The read: the org and the ids. With no deal named, none.
    await digest([member('usr_a')], { tasks, deals });
    const op = G.ops.find((o) => o.kind === 'select' && o.table === 'opportunities');
    assert.match(textIs(op), /where \("opportunities"\."org_id" = \$1 and "opportunities"\."id" in \(\$2, \$3, \$4, \$5\)\)/);
    assert.equal((await digest([member('usr_a')], {})).log.filter((l) => l.startsWith('deals')).length, 0);
});

test('JD5 the digest\'s day: a half-hour zone on time, a clock change with no digest lost, "days overdue" in whole days on the member\'s own', async () => {
    const at = async (iso, zone, tasks) => { const r = await digest([member('usr_a', {}, { timezone: zone })], { now: new Date(iso), tasks }); return [r.sent, [...r.sends.values()], r.mails.find((m) => m.kind === 'overdue')?.html.match(/(\d+) days? overdue/)?.[1]]; };
    // 08:00 in India is 02:30 UTC: until §0.424 it came at 03:00.
    assert.deepEqual(await at('2026-11-24T02:15:00Z', 'Asia/Kolkata', [due()]), [[], [], undefined]);
    assert.deepEqual(await at('2026-11-24T02:30:00Z', 'Asia/Kolkata', [due()]), [['usr_a tasks'], ['2026-11-24'], undefined]);
    // Yesterday's task is one day overdue at 08:00 (it was "1" by UTC's noon arithmetic only after noon); across a clock change, whole days.
    assert.deepEqual(await at('2026-11-24T08:00:00Z', 'UTC', [due({ dueDate: '2026-11-23' })]), [['usr_a overdue'], ['2026-11-24'], '1']);
    assert.deepEqual(await at('2026-03-09T13:00:00Z', 'America/Chicago', [due({ dueDate: '2026-03-07' })]), [['usr_a overdue'], ['2026-03-09'], '2']);
    // 21:00 in Honolulu is the next day in UTC: a task due today there is not overdue.
    const evening = await digest([member('usr_a', {}, { timezone: 'Pacific/Honolulu', digestTime: '21:00' })], { now: new Date('2026-11-25T07:00:00Z') });
    assert.deepEqual([evening.sent, [...evening.sends.values()]], [['usr_a tasks'], ['2026-11-24']]);
    // A task done, or with a day that cannot be read, is in neither.
    assert.deepEqual((await digest([member('usr_a')], { tasks: [due({ completed: true }), due({ dueDate: 'soon' }), due({ dueDate: null })] })).sent, []);
});

test('JD5b the pipeline digest covers from one day\'s digest time to the next, whichever pass sends it: no update twice, none missed', async () => {
    const who = member('usr_a', {}, { notificationPrefs: { opportunityUpdated: { enabled: true, mode: 'digest' } } });
    const deal = (id, at) => ({ id, orgId: 'org_a', ownerId: 'usr_a', opportunityName: id, stage: 'Proposal', updatedAt: at && new Date(at) });
    const deals = [deal('BeforeYesterdays', '2026-11-23T07:59:00Z'), deal('AfterYesterdays', '2026-11-23T08:05:00Z'), deal('JustBefore', '2026-11-24T07:59:00Z'), deal('SinceThen', '2026-11-24T08:05:00Z'), deal('Never', null)];
    const named = (r) => deals.map((d) => d.id).filter((id) => r.mails[0]?.html.includes(id));
    for (const at of ['08:00', '08:15', '08:45']) assert.deepEqual(named(await digest([who], { tasks: [], deals, now: new Date(`2026-11-24T${at}:00Z`) })), ['AfterYesterdays', 'JustBefore'], at);
    assert.deepEqual(named(await digest([who], { tasks: [], deals, now: new Date('2026-11-25T08:00:00Z') })), ['SinceThen'], 'the next day\'s');
    assert.deepEqual((await digest([who], { tasks: [], deals: [deals[3]] })).sent, [], 'nothing of today\'s: no email');
});

test('JD6 a member who asked for none of it is read no further, and what went today is not read for again', async () => {
    const off = { notificationPrefs: { taskDigest: { enabled: false }, overdueTaskNudge: { enabled: false } } };
    await digest([member('usr_a', {}, off)]);
    assert.deepEqual(G.ops.filter((o) => o.table === 'tasks').length, 0);
    await digest([member('usr_a')], { sends: new Map([['org_a|usr_a|taskDigest', '2026-11-24'], ['org_a|usr_a|overdueTaskNudge', '2026-11-24']]) });
    assert.deepEqual(G.ops.filter((o) => o.table === 'tasks').length, 0);
    // One gone, the other not: the other alone.
    const half = await digest([member('usr_a')], { tasks: [due(), due({ id: 't2', dueDate: '2026-11-20' })], sends: new Map([['org_a|usr_a|taskDigest', '2026-11-24']]) });
    assert.deepEqual(half.sent, ['usr_a overdue']);
    const kept = await digest([member('usr_a')], { tasks: [due(), due({ id: 't2', dueDate: '2026-11-20' })], sends: new Map([['org_a|usr_a|overdueTaskNudge', '2026-11-24']]) });
    assert.deepEqual(kept.sent, ['usr_a tasks']);
    // The record's read: the member's own, in their org, of that day.
    const op = G.ops.find((o) => o.kind === 'select' && o.table === 'digest_sends');
    assert.deepEqual([paramsOf(op), /"org_id" = \$1 and "digest_sends"\."user_id" = \$2 and "digest_sends"\."day" = \$3/.test(textIs(op))], [['org_a', 'usr_a', '2026-11-24'], true]);
});

// ── The alert job ────────────────────────────────────────────────────────────────────────────────────────────────────────
const person = (id, role, profile = {}, over = {}) => ({ id, orgId: 'org_a', role, name: id, email: `${id}@x.test`, active: true, profile: { alertTime: '08:00', timezone: 'UTC', ...profile }, ...over });
const acts = activitiesByDeal([]);
const planned = (who, iso, deal, people = [who]) => PA.planDeals('org_a', { opps: [{ id: 'd1', orgId: 'org_a', ownerId: who.id, opportunityName: 'Deal', stage: 'Proposal', arr: '1', createdDate: '2026-11-20', stageChangedDate: '2026-11-20', ...deal }], roster: rosterOf('org_a', people), avgDays: {}, actsByDeal: acts, rulesOf: () => 0 }, PA.hourOf(new Date(iso)));

test('JD7 each deal alert counts whole days to the rep\'s own day, at the rep\'s own hour', () => {
    const chicago = person('usr_a', 'User', { alertTime: '20:00', timezone: 'America/Chicago' });
    // 20:00 on the 24th in Chicago is 02:00 on the 25th in UTC: a deal due to close on the 24th has not lapsed.
    assert.deepEqual(planned(chicago, '2026-11-25T02:00:00Z', { forecastedCloseDate: '2026-11-24' }), []);
    const lapsed = planned(chicago, '2026-11-26T02:00:00Z', { forecastedCloseDate: '2026-11-24' });
    assert.deepEqual(lapsed.map((i) => [i.signal, i.daysLapsed]), [['lapsed', 1]], 'REGRESSION: a day more, by UTC\'s');
    // Silent and in stage since 10 November: 14 days on the 24th (silent), and 21 on 1 December (stuck) — across a clock change too.
    const since = { createdDate: '2026-11-10', stageChangedDate: '2026-11-10' };
    assert.deepEqual(planned(chicago, '2026-11-24T02:00:00Z', since).map((i) => i.signal), [], 'the 23rd there: 13 days');
    assert.deepEqual(planned(chicago, '2026-11-25T02:00:00Z', since).map((i) => [i.signal, i.daysSilent]), [['stale', 14]]);
    assert.deepEqual(planned(chicago, '2026-12-02T02:00:00Z', since).map((i) => [i.signal, i.daysSilent ?? i.daysInStage]), [['stale', 21], ['stuck', 21]]);
    const spring = { createdDate: '2026-02-23', stageChangedDate: '2026-02-23' };
    assert.deepEqual(planned(person('usr_a', 'User', { timezone: 'America/Chicago' }), '2026-03-09T13:00:00Z', spring).map((i) => i.daysSilent), [14], 'the clock change took a day');
    // The hour: a half-hour zone on time, the window an hour long; the time a member set beats their digest's.
    const india = person('usr_a', 'User', { timezone: 'Asia/Kolkata' });
    const hit = (iso, who = india) => planned(who, iso, { forecastedCloseDate: '2026-11-01' }).length;
    assert.deepEqual(['02:15', '02:30', '03:15', '03:30'].map((t) => hit(`2026-11-24T${t}:00Z`)), [0, 1, 1, 0]);
    assert.deepEqual([hit('2026-11-24T10:00:00Z', person('usr_a', 'User', { alertTime: '10:00', digestTime: '08:00' })), hit('2026-11-24T10:00:00Z', person('usr_a', 'User', { alertTime: undefined, digestTime: '10:00' })), hit('2026-11-24T08:00:00Z', person('usr_a', 'User', { alertTime: undefined }))], [1, 1, 1]);
    // A closed deal, by the one rule.
    assert.deepEqual(['Closed Won', 'Closed Lost'].map((stage) => planned(india, '2026-11-24T02:30:00Z', { stage, forecastedCloseDate: '2026-11-01' }).length), [0, 0]);
});

test('JD8 an overdue task is one past its day on the assignee\'s own; the count its rule is handed is whole days', () => {
    const chicago = person('usr_a', 'User', { alertTime: '20:00', timezone: 'America/Chicago' });
    const plan = (iso, over = {}) => PA.planTasks('org_a', { tasks: [{ id: 't1', orgId: 'org_a', ownerId: 'usr_a', title: 'T', dueDate: '2026-11-24', completed: false, ...over }], roster: rosterOf('org_a', [chicago]), rulesOf: () => 0 }, PA.hourOf(new Date(iso))).map((i) => i.daysOverdue);
    assert.deepEqual(plan('2026-11-25T02:00:00Z'), [], 'REGRESSION: due today, called overdue by UTC\'s day');
    assert.deepEqual(plan('2026-11-26T02:00:00Z'), [1]);
    assert.deepEqual(plan('2026-11-26T03:00:00Z'), [], 'past the hour');
    assert.deepEqual([plan('2026-11-26T02:00:00Z', { dueDate: null }), plan('2026-11-26T02:00:00Z', { dueDate: 'soon' })], [[], []]);
});

test('JD9 a renewal notice is planned for an Admin or a Manager who asks for it (Q65 A), its days to their own day; the org\'s post at any hour, to UTC\'s', () => {
    const cust = { id: 'c1', orgId: 'org_a', name: 'Cust', serviceAgreement: 'Gold', agreementExpiry: '2026-11-25' };
    const plan = (users, iso = '2026-11-25T02:00:00Z', customers = [cust]) => PA.planRenewals('org_a', { customers, plans: [], users }, PA.hourOf(new Date(iso)));
    const at20 = { alertTime: '20:00', timezone: 'America/Chicago' }, off = { notificationPrefs: { agreementRenewal: { enabled: false } } };
    const items = plan([person('usr_m', 'Manager', at20), person('usr_off', 'Admin', { ...at20, ...off }), person('usr_rep', 'User', at20), person('usr_early', 'Admin'), person('usr_far', 'Admin', at20, { orgId: 'org_z' })]);
    assert.deepEqual(items.map((i) => [i.kind, i.u?.id, i.dedupe.who, i.detail.daysLeft]), [['renewal', 'usr_m', 'usr_m', 1], ['renewal-slack', undefined, '__org__', 0]],
        'one who turned the notice off is not planned: nothing is kept of it, so turning it on brings it');
    assert.deepEqual([items[0].detail.customerName, items[0].detail.planName, items[0].detail.expired, items[0].signal, items[0].asOpp.id], ['Cust', 'Gold', false, 'Agreement expiring — ends 2026-11-25', 'c1']);
    assert.deepEqual(plan([], '2026-11-25T02:00:00Z', [{ ...cust, orgId: 'org_z' }]), [], 'another org\'s customer');
});

// One run of the alert job: the ledger rows written, and what the service was asked.
async function alerts(tables, { now = TUE, status = () => 200, key = 're_test' } = {}) {
    const mails = [], was = { fetch: globalThis.fetch, sql: G.sql, key: process.env.RESEND_API_KEY };
    process.env.RESEND_API_KEY = key; G.sql = true; G.ops = [];
    G.rows = (op) => (op.kind === 'select' ? (tables[op.table] || []).filter((r) => { const orgs = paramsOf(op).filter((x) => /^org_/.test(String(x))); return !orgs.length || orgs.includes(r.orgId); }) : []);
    globalThis.fetch = async (_url, init) => { const to = JSON.parse(init.body).to[0]; mails.push(to); const s = status(to); return new Response(s === 200 ? '{"id":"m"}' : 'no', { status: s }); };
    try {
        const res = await PA.runPipelineAlerts({ now, clock: () => 0, started: 0 });
        return { status: res.statusCode, body: JSON.parse(res.body), mails, ledger: G.ops.filter((o) => o.kind === 'insert' && o.table === 'recommendation_log').map((o) => `${o.given.actionType} ${o.given.opportunityId}`),
            reads: (table) => G.ops.filter((o) => o.kind === 'select' && o.table === table).map((o) => paramsOf(o).filter((x) => /^org_/.test(String(x)))) };
    } finally { globalThis.fetch = was.fetch; G.sql = was.sql; if (was.key === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = was.key; }
}

test('JD10 a renewal notice the service refuses is recorded and counted, not asked again every pass; "too many" is', async () => {
    const tables = { users: [person('usr_m', 'Admin')], dispatch_customers: [{ id: 'c1', orgId: 'org_a', name: 'Cust', serviceAgreement: 'Gold', agreementExpiry: '2026-12-01' }] };
    const run = async (s, key) => { const r = await alerts(tables, { status: () => s, key }); return [r.status, r.mails.length, r.body.emailsSent, r.body.emailsRefused, r.ledger]; };
    assert.deepEqual(await run(200), [200, 1, 1, 0, ['renewal c1']]);
    assert.deepEqual(await run(422), [200, 1, 0, 1, ['renewal c1']]);
    assert.deepEqual(await run(429), [200, 1, 0, 0, []]);
    assert.deepEqual(await run(503), [200, 1, 0, 0, []], 'no answer worth the name: the next pass tries');
    assert.deepEqual(await run(200, ''), [200, 0, 0, 0, []], 'REGRESSION: the email service not set up was kept as said, for a week');
});

test('JD11 the alert job reads the deals, activities and tasks only of an org where it is someone\'s hour', async () => {
    const deal = (orgId, ownerId) => ({ id: 'd_' + orgId, orgId, ownerId, opportunityName: 'Deal', stage: 'Proposal', arr: '1', forecastedCloseDate: '2026-11-01', createdDate: '2026-11-20', stageChangedDate: '2026-11-20' });
    const rule = (orgId) => ({ id: 'r_' + orgId, orgId, name: 'R', triggerEvent: 'task.overdue', active: true, conditions: [], actions: [] });
    const tables = { users: [person('usr_a', 'User'), person('usr_b', 'User', { alertTime: '15:00' }, { orgId: 'org_b' }), person('usr_c', 'User', {}, { orgId: 'org_c', active: false })],
        opportunities: [deal('org_a', 'usr_a'), deal('org_b', 'usr_b'), deal('org_c', 'usr_c')], automations: [rule('org_a'), rule('org_b')] };
    const r = await alerts(tables);
    assert.deepEqual([r.status, r.ledger, r.mails], [200, ['lapsed d_org_a'], ['usr_a@x.test']]);
    for (const t of ['opportunities', 'activities', 'tasks']) assert.ok(r.reads(t).length > 0 && r.reads(t).every((orgs) => orgs.join() === 'org_a'), `${t}: ${JSON.stringify(r.reads(t))}`);
    // Nobody's hour: none of them read.
    const quiet = await alerts(tables, { now: new Date('2026-11-24T03:00:00Z') });
    assert.deepEqual([quiet.status, quiet.reads('opportunities'), quiet.reads('activities'), quiet.reads('tasks')], [200, [], [], []]);
});

// ── The score's day ──────────────────────────────────────────────────────────────────────────────────────────────────────
test('JD12 a deal\'s score counts its days to its owner\'s own day, read in the org; no owner, or no zone, is UTC\'s', async () => {
    const late = new Date('2026-11-25T02:00:00Z');   // the 24th in Chicago
    G.sql = true; G.ops = []; G.rows = (op) => (op.table === 'users' ? [{ id: 'usr_a', timezone: 'America/Chicago' }, { id: 'usr_b', timezone: null }] : []);
    const day = await dealDays('org_a', [{ ownerId: 'usr_a' }, { ownerId: 'usr_b' }, { ownerId: null }, { ownerId: 'usr_a' }], late);
    assert.deepEqual([day({ ownerId: 'usr_a' }), day({ ownerId: 'usr_b' }), day({ ownerId: null }), day({ ownerId: 'usr_gone' })], ['2026-11-24', '2026-11-25', '2026-11-25', '2026-11-25']);
    assert.deepEqual([paramsOf(G.ops[0]), /"org_id" = \$\d+ and "users"\."id" in/.test(textIs(G.ops[0]))], [['org_a', 'usr_a', 'usr_b'], true]);
    // The nightly pass writes what is read the day after: 06:00 UTC on Wednesday is Tuesday 22:00 in Los Angeles, and it scores
    // Wednesday. East of UTC the owner's own day is the later one. No other caller asks for it.
    G.rows = (op) => (op.table === 'users' ? [{ id: 'usr_la', timezone: 'America/Los_Angeles' }, { id: 'usr_akl', timezone: 'Pacific/Auckland' }] : []);
    const people = [{ ownerId: 'usr_la' }, { ownerId: 'usr_akl' }], six = new Date('2026-11-25T06:00:00Z');
    const of = async (opts) => people.map(await dealDays('org_a', people, six, opts));
    assert.deepEqual([await of({ ahead: true }), await of()], [['2026-11-25', '2026-11-25'], ['2026-11-24', '2026-11-25']], 'REGRESSION: every west-coast score a day short, all day');
    const noon = new Date('2026-11-25T12:00:00Z');
    assert.deepEqual(people.map(await dealDays('org_a', people, noon, { ahead: true })), ['2026-11-25', '2026-11-26']);
    const scored = async (opts) => {
        const deal = { id: 'd1', orgId: 'org_a', ownerId: 'usr_la', stage: 'Proposal', arr: '1', createdDate: '2026-11-20', stageChangedDate: '2026-11-20', forecastedCloseDate: '2026-11-24', dealScore: null };
        G.rows = (op) => ({ users: [{ id: 'usr_la', timezone: 'America/Los_Angeles' }], opportunities: op.kind === 'select' ? [{ ...deal }] : [], settings: op.kind === 'select' ? [{ id: 's', extra: {} }] : [] }[op.table] || []);
        G.ops = [];
        await scoreOrgDeals('org_a', { train: false, now: six, ...opts });
        return JSON.stringify(G.ops.filter((o) => o.kind === 'update' && o.table === 'opportunities').map((o) => paramsOf(o)));
    };
    assert.deepEqual([/overdue|past/i.test(await scored({ ahead: true })), /overdue|past/i.test(await scored({}))], [true, false], 'the close date of the 24th has passed on the 25th');
    G.ops = [];
    (await dealDays('org_a', [{ ownerId: null }], late));
    assert.equal(G.ops.length, 0, 'no owner: nothing to read');
    G.sql = false;
});

test('JD12b a task\'s reminder is texted at its minute of the member\'s own day, on that day alone', async () => {
    const { runTaskReminders } = await fn('task-reminders');
    const was = { fetch: globalThis.fetch, env: { ...process.env } };
    Object.assign(process.env, { TWILIO_ACCOUNT_SID: 'AC_test', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM_NUMBER: '+15550000000' });
    const of = (id, zone) => member(id, { smsNotifications: { enabled: true, taskReminders: true }, mobile: '+15551230000' }, { timezone: zone });
    const people = [of('usr_tok', 'Asia/Tokyo'), of('usr_la', 'America/Los_Angeles')];
    const task = (ownerId, dueDate, dueTime) => due({ id: `${ownerId} ${dueDate}`, title: `${ownerId} ${dueDate}`, ownerId, dueDate, dueTime });
    // 23:30 UTC on Tuesday is Wednesday 08:30 in Tokyo and Tuesday 15:30 in Los Angeles; 01:30 UTC on Wednesday is still Tuesday 17:30 there.
    const tasks = ['2026-11-24', '2026-11-25'].flatMap((d) => [task('usr_tok', d, '08:30'), task('usr_la', d, '17:30')]);
    const texts = [];
    G.rows = (op) => ({ users: people, tasks }[op.table] || []);
    globalThis.fetch = async (url, init) => { texts.push(new URLSearchParams(init.body).get('Body')); return new Response('{"sid":"s"}', { status: 201 }); };
    try {
        for (const at of ['2026-11-24T23:30:00Z', '2026-11-25T01:30:00Z']) await runTaskReminders({ now: new Date(at) });
        assert.deepEqual(texts.map((t) => tasks.filter((x) => t.includes(x.title)).map((x) => x.id)), [['usr_tok 2026-11-25'], ['usr_la 2026-11-24']]);
    } finally {
        globalThis.fetch = was.fetch;
        for (const k of ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER']) { if (was.env[k] === undefined) delete process.env[k]; else process.env[k] = was.env[k]; }
    }
});

test('JD13 this file is graded by the harness', () => {
    const suites = readFileSync(new URL('scripts/mutate-import.mjs', ROOT), 'utf8').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    for (const f of ['tests/job-days.test.mjs', 'tests/local-hour.test.mjs']) assert.ok(suites.includes(f), f);
});
