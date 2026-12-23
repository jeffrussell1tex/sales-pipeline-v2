// tests/integration/scheduled-job-orgs.itest.mjs
//
// State §0.159, guide §18b52 — the scheduled jobs against the REAL test database
// (DATABASE_URL_TEST), with every sender recording instead of sending. Two orgs
// share every display name — "Karen Russell", "Maya Manager", "Avery Admin" —
// and the team name "Enterprise"; org A has a SECOND "Karen Russell" too. Until
// §0.159 pipeline-alerts resolved a deal's rep with `userByName[name]` (the last
// row of ANY org won), took a manager from every org's managedReps and team
// names, and averaged every org's stage history; the Monday team digest listed
// every org's reps; task-reminders texted a member every task whose assignee
// carried their name, in any org. Proves, for each job, that every message goes
// to the record's OWNER (by app user id) and that org's manager, that nothing
// about one org reaches the other, and that one org's rows (its stage history,
// an activity naming the other org's deal) change nothing in the other's alerts.
//
// The jobs read every org's rows (pipeline-alerts acts on the suite's own orgs alone since §0.348: `orgIds`), so the suite runs them at its own instant — a
// Monday (the team digest's day), 14:00 UTC, never more than a day ahead of the
// clock — and its members are due at 14:00 UTC; every other suite's member
// defaults to 08:00, so no other org's row is acted on in these runs.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database. See TESTING.md.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

// The senders record instead of sending. A template hands back what it was
// given (`detail`) so a test reads which deal, which task, which average.
const mails = [], texts = [], posts = [], fired = [];
let onMail = null;   // a test's hook on each mail (§0.348: the run's clock moved by a slow org's mail)
const tpl = (kind) => (detail) => ({ subject: kind, html: `<p>${kind}</p>`, detail: { kind, ...detail } });
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: {
        sendEmail: async (opts) => { mails.push(opts); onMail?.(opts); return { success: true, id: 'itest' }; },
        emailTemplates: Object.fromEntries(['dealSilent', 'dealStuck', 'closeDateLapsed', 'dealMomentum', 'managerDealAlert', 'agreementRenewal', 'taskDigest', 'overdueTaskNudge']
            .map(k => [k, tpl(k)])),
    },
});
mock.module(new URL('../../netlify/functions/send-sms.mjs', import.meta.url).href, {
    namedExports: {
        sendSms: async (opts) => { texts.push(opts); return { success: true, sid: 'SMitest' }; },
        smsTemplates: {
            dealSilent: (d) => `dealSilent ${d.dealName}`, dealStuck: (d) => `dealStuck ${d.dealName}`,
            closeDateLapsed: (d) => `closeDateLapsed ${d.dealName}`, managerDealAlert: (d) => `managerDealAlert ${d.dealName}`,
            digestSummary: (d) => `digestSummary ${d.repName}`, taskReminder: (d) => `TASK ${d.taskTitle}`,
        },
        normalizePhone: (p) => p || null,
    },
});
// Slack answers "not posted" — so the renewal pass, which reads every org's
// customers whatever the hour, writes no ledger row for any org.
mock.module(new URL('../../netlify/functions/send-slack.mjs', import.meta.url).href, {
    namedExports: {
        sendSlackToOrg: async (orgId, msg, type) => { posts.push({ orgId, msg, type }); return false; },
        slackTemplates: Object.fromEntries(['dealSilent', 'dealStuck', 'closeDateLapsed', 'dealMomentum', 'scoreDrop', 'agreementRenewal']
            .map(k => [k, (d) => ({ text: k, detail: d })])),
    },
});
mock.module(new URL('../../netlify/functions/dispatch-automations.mjs', import.meta.url).href, {
    namedExports: { dispatchAutomations: async (orgId, trigger, data) => { fired.push({ orgId, trigger, data }); } },
});

// An org's stage list that cannot be read (state §0.303): that org's momentum is not said; the run goes on and answers 500 at
// the end.
const links = await import('../../netlify/functions/_links.mjs');
let listFails = false;
mock.module(new URL('../../netlify/functions/_links.mjs', import.meta.url).href, {
    namedExports: { ...links, funnelInOrg: async (org) => { if (listFails && org === ORG_FAIL) throw new Error('itest: the stage list read failed'); return links.funnelInOrg(org); } },
});
const ORG_FAIL = 'itest_alerts_A';

const { runPipelineAlerts } = await import('../../netlify/functions/pipeline-alerts.mjs');
const { runDigest } = await import('../../netlify/functions/digest.mjs');
const { runTaskReminders } = await import('../../netlify/functions/task-reminders.mjs');
const { db } = await import('../../db/index.js');
const { users, opportunities, activities, tasks, automations, recommendationLog, settings, digestSends } = await import('../../db/schema.js');
const { inArray } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');

const ORG_A = 'itest_alerts_A', ORG_B = 'itest_alerts_B';
const ORGS = [ORG_A, ORG_B];

// The instant: the most recent Monday, 14:00 UTC.
const NOW = (() => { const d = new Date(); d.setUTCHours(14, 0, 0, 0); while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() - 1); return d; })();
const day = (n) => new Date(NOW.getTime() + n * 86400000).toISOString().slice(0, 10);

const DOMAIN_A = '@itest-alerts-a.local', DOMAIN_B = '@itest-alerts-b.local';
const PHONE_A = '+15550100001', PHONE_B = '+15550100002', PHONE_ED = '+15550100003';
const due = { timezone: 'UTC', digestTime: '14:00' };
const dealDigest = { notificationPrefs: { stageChanged: { enabled: true, mode: 'digest' } } };
const member = (org, key, name, role, team, profile = {}) => ({
    id: `usr_itest_alerts_${org === ORG_A ? 'a' : 'b'}_${key}`, orgId: org, name, role, team,
    email: `${key}${org === ORG_A ? DOMAIN_A : DOMAIN_B}`, active: true, profile: { ...due, ...profile },
});
// Org A first, org B after: a lookup that lets the last row of any org win
// resolves org A's names to org B's people.
// A team as the app stores it since §0.222: an entry of the org's teams list (settings.extra.teams), its id on each
// member's profile with its name beside it. The team digest reads a Manager's team by that id, the stored name only where
// a member holds none (§0.351, Sales Manager's rule): org A's Dana holds the name alone, so she is on Maya's team only by
// org A's own teams list, read in org A; org B's Bram likewise by org B's list — so a read in the wrong org, or none,
// leaves one of them out.
const TEAM_A_ENT = 'team_itest_alerts_a_ent', TEAM_A_MID = 'team_itest_alerts_a_mid', TEAM_B_ENT = 'team_itest_alerts_b_ent';
const A_KAREN  = member(ORG_A, 'karen',  'Karen Russell', 'User',    'Enterprise', { ...dealDigest, mobile: PHONE_A, smsNotifications: { enabled: true, taskReminders: true }, teamId: TEAM_A_ENT });
const A_KAREN2 = member(ORG_A, 'karen2', 'Karen Russell', 'User',    'Midmarket',  { ...dealDigest, teamId: TEAM_A_MID });
const A_DANA   = member(ORG_A, 'dana',   'Dana Diaz',     'User',    'Enterprise');
const A_MAYA   = member(ORG_A, 'maya',   'Maya Manager',  'Manager', 'Enterprise', { managedReps: ['Karen Russell'], teamId: TEAM_A_ENT });
const A_AVERY  = member(ORG_A, 'avery',  'Avery Admin',   'Admin',   null);
const B_KAREN  = member(ORG_B, 'karen',  'Karen Russell', 'User',    'Enterprise', { ...dealDigest, mobile: PHONE_B, smsNotifications: { enabled: true, taskReminders: true }, teamId: TEAM_B_ENT });
const B_BRAM   = member(ORG_B, 'bram',   'Bram Bravo',    'User',    'Enterprise');
const B_MAYA   = member(ORG_B, 'maya',   'Maya Manager',  'Manager', 'Enterprise', { managedReps: ['Karen Russell'], teamId: TEAM_B_ENT });
const B_AVERY  = member(ORG_B, 'avery',  'Avery Admin',   'Admin',   null);
// A Manager of org A whose address is a placeholder (§0.306): mailed nothing — no alert, no digest — though she leads the
// Midmarket team (Karen-two) and has a task due today; her deal is still logged, posted and handed to the rules.
const A_PIA    = { ...member(ORG_A, 'pia', 'Pia Placeholder', 'Manager', 'Midmarket', { teamId: TEAM_A_MID }), email: 'pia@placeholder.local' };
// A Dispatcher of org A stored with no address at all (§0.307): the overdue rule and the task text ask none — a job asks an address
// only of the email it sends.
const A_ED     = { ...member(ORG_A, 'ed', 'Ed Noaddress', 'Dispatcher', null, { mobile: PHONE_ED, smsNotifications: { enabled: true, taskReminders: true } }), email: '' };
const MEMBERS = [A_KAREN, A_KAREN2, A_DANA, A_MAYA, A_AVERY, B_KAREN, B_BRAM, B_MAYA, B_AVERY, A_PIA, A_ED];

// Every org-A record is named "Alpha …", every org-B record "Bravo …": a message
// to one org that names the other's is the leak, whatever the people are called.
const deal = (id, org, owner, name, f) => ({
    id: `opp_itest_alerts_${id}`, orgId: org, pipelineId: 'itest_alerts_pipe', opportunityName: name,
    account: org === ORG_A ? 'Alpha Account' : 'Bravo Account', salesRep: owner.name, ownerId: owner.id, ...f,
});
const DEALS = [
    // Lapsed close date: the rep, and the manager always (by managedReps).
    deal('a_lapsed', ORG_A, A_KAREN, 'Alpha Lapsed Deal', { stage: 'Proposal', arr: '50000', forecastedCloseDate: day(-10), createdDate: day(-40), stageChangedDate: day(-5) }),
    // Stuck: 25 days in Qualification against org A's OWN average (5 days) — the
    // manager too, at three times it. Org B's 300-day history must not lift it.
    deal('a_stuck', ORG_A, A_KAREN, 'Alpha Stuck Deal', { stage: 'Qualification', arr: '40000', createdDate: day(-60), stageChangedDate: day(-25) }),
    // Silent 30 days in org A; org B logs an activity against this deal's id yesterday.
    deal('a_silent', ORG_A, A_KAREN, 'Alpha Silent Deal', { stage: 'Discovery', arr: '30000', createdDate: day(-60), stageChangedDate: day(-10) }),
    // A rep whose manager is found by TEAM ("Enterprise" — org B's Manager is on one too).
    deal('a_team', ORG_A, A_DANA, 'Alpha Team Deal', { stage: 'Proposal', arr: '20000', forecastedCloseDate: day(-7), createdDate: day(-40), stageChangedDate: day(-5) }),
    // The second Karen Russell's deal: no signal of its own.
    deal('a_karen2', ORG_A, A_KAREN2, 'Alpha Karen-two Deal', { stage: 'Proposal', arr: '10000', forecastedCloseDate: day(30), createdDate: day(-40), stageChangedDate: day(-5) }),
    // Org A's history: Qualification took 5 days. The histories are fixed dates:
    // the job's daysBetween reads LOCAL noon, so a span across one DST change is an
    // hour short off UTC — these spans cross none, or both (net zero).
    deal('a_won', ORG_A, A_KAREN, 'Alpha Won Deal', { stage: 'Closed Won', arr: '70000', createdDate: '2026-06-01', wonDate: '2026-06-20', stageHistory: [{ stage: 'Proposal', prevStage: 'Qualification', date: '2026-06-06' }] }),
    deal('b_lapsed', ORG_B, B_KAREN, 'Bravo Lapsed Deal', { stage: 'Proposal', arr: '55000', forecastedCloseDate: day(-10), createdDate: day(-40), stageChangedDate: day(-5) }),
    // 25 days in Qualification against org B's average (300 days): not stuck.
    deal('b_slow', ORG_B, B_KAREN, 'Bravo Slow Deal', { stage: 'Qualification', arr: '45000', createdDate: day(-60), stageChangedDate: day(-25) }),
    // Org B's history: Qualification took 300 days.
    // The owner by app id (§0.306): a deal owned and carrying no Sales Rep name is alerted; one carrying a name its owner no
    // longer has greets them by the name they have; a placeholder owner's deal mails no one.
    deal('a_noname',   ORG_A, A_DANA, 'Alpha No-name Deal', { salesRep: null, stage: 'Proposal', arr: '0', forecastedCloseDate: day(-10), createdDate: day(-40), stageChangedDate: day(-5) }),
    deal('a_dana_old', ORG_A, A_DANA, 'Alpha Dana-old Deal', { salesRep: 'Dana Oldname', stage: 'Proposal', arr: '0', forecastedCloseDate: day(-10), createdDate: day(-40), stageChangedDate: day(-5) }),
    deal('a_pia',      ORG_A, A_PIA, 'Alpha Pia Deal', { stage: 'Proposal', arr: '0', forecastedCloseDate: day(-10), createdDate: day(-40), stageChangedDate: day(-5) }),
    // Momentum (§0.303): a new deal moved twice is said, but not in the org's own last two open stages — org A's list is its
    // own (Lead in, Demo, Bid, Signed), org B has none and the app's (Negotiation/Review, Contracts).
    deal('a_mom_late',  ORG_A, A_DANA, 'Alpha Fast Signed',   { stage: 'Signed',    arr: '0', createdDate: day(-5), stageChangedDate: day(-1), stageHistory: [{ stage: 'Demo', prevStage: 'Lead in', date: day(-4) }, { stage: 'Signed', prevStage: 'Demo', date: day(-1) }] }),
    deal('a_mom_early', ORG_A, A_DANA, 'Alpha Fast Demo',     { stage: 'Demo',      arr: '0', createdDate: day(-5), stageChangedDate: day(-1), stageHistory: [{ stage: 'Demo', prevStage: 'Lead in', date: day(-4) }, { stage: 'Demo', prevStage: 'Bid', date: day(-1) }] }),
    deal('b_mom_late',  ORG_B, B_BRAM, 'Bravo Fast Contracts', { stage: 'Contracts', arr: '0', createdDate: day(-5), stageChangedDate: day(-1), stageHistory: [{ stage: 'Proposal', prevStage: 'Discovery', date: day(-4) }, { stage: 'Contracts', prevStage: 'Proposal', date: day(-1) }] }),
    deal('b_mom_early', ORG_B, B_BRAM, 'Bravo Fast Proposal',  { stage: 'Proposal',  arr: '0', createdDate: day(-5), stageChangedDate: day(-1), stageHistory: [{ stage: 'Discovery', prevStage: 'Qualification', date: day(-4) }, { stage: 'Proposal', prevStage: 'Discovery', date: day(-1) }] }),
    deal('b_won', ORG_B, B_BRAM, 'Bravo Won Deal', { stage: 'Closed Won', arr: '99000', createdDate: '2025-02-01', wonDate: '2025-12-15', stageHistory: [{ stage: 'Proposal', prevStage: 'Qualification', date: '2025-11-28' }] }),
];
const dealId = (k) => `opp_itest_alerts_${k}`;
const act = (id, org, dealKey, date) => ({ id: `act_itest_alerts_${id}`, orgId: org, type: 'Call', date, subject: 'itest', opportunityId: dealId(dealKey) });
const ACTS = [
    ...['a_lapsed', 'a_stuck', 'a_team', 'a_karen2', 'b_lapsed', 'b_slow', 'a_noname', 'a_dana_old', 'a_pia'].map(k => act(k, k.startsWith('a_') ? ORG_A : ORG_B, k, day(-2))),
    act('a_silent', ORG_A, 'a_silent', day(-30)),
    act('b_names_a_silent', ORG_B, 'a_silent', day(-1)),
];
const task = (id, org, owner, title, f) => ({
    id: `task_itest_alerts_${id}`, orgId: org, title, assignedTo: owner.name, ownerId: owner.id, status: 'Open', completed: false, ...f,
});
const TASKS = [
    task('a_overdue', ORG_A, A_KAREN,  'Alpha overdue call',   { dueDate: day(-3) }),
    task('a_ed_overdue', ORG_A, A_ED,  'Alpha Ed overdue',     { dueDate: day(-3) }),
    task('a_ed_2pm',  ORG_A, A_ED,     'Alpha Ed 2pm',         { dueDate: day(0), dueTime: '14:00' }),
    task('a_today',   ORG_A, A_KAREN,  'Alpha due today',      { dueDate: day(0) }),
    task('a_2pm',     ORG_A, A_KAREN,  'Alpha 2pm call',       { dueDate: day(0), dueTime: '14:00' }),
    task('a_karen2',  ORG_A, A_KAREN2, 'Alpha Karen-two task', { dueDate: day(0) }),
    task('a_pia',     ORG_A, A_PIA,    'Alpha Pia task',       { dueDate: day(0) }),
    task('b_overdue', ORG_B, B_KAREN,  'Bravo overdue call',   { dueDate: day(-3) }),
    task('b_today',   ORG_B, B_KAREN,  'Bravo due today',      { dueDate: day(0) }),
    task('b_2pm',     ORG_B, B_KAREN,  'Bravo 2pm call',       { dueDate: day(0), dueTime: '14:00' }),
];
// Both orgs have a task.overdue rule, so the hourly scan reads both orgs' tasks.
const RULES = ORGS.map(org => ({ id: `auto_itest_alerts_${org}`, orgId: org, name: 'Overdue nudge', triggerEvent: 'task.overdue', active: true }));

const cleanup = async () => {
    for (const t of [recommendationLog, automations, tasks, activities, opportunities, users, settings, digestSends]) {
        await db.delete(t).where(inArray(t.orgId, ORGS));
    }
};

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(users).values(MEMBERS);
    // Updated ten hours before the run: inside the day a digest covers, from yesterday's time to today's (state §0.424).
    await db.insert(opportunities).values(DEALS.map((d) => ({ ...d, updatedAt: new Date(NOW.getTime() - 10 * 3600000) })));
    await db.insert(activities).values(ACTS);
    await db.insert(tasks).values(TASKS);
    await db.insert(automations).values(RULES);
    // Org B's row holds its teams list alone: no stage list, so the alert job reads the app's (the stages column's [] —
    // as with no row), and no fiscal start, so January.
    await db.insert(settings).values({ id: ORG_B, orgId: ORG_B, extra: { teams: [{ id: TEAM_B_ENT, name: 'Enterprise' }] } });
    await db.insert(settings).values({ id: ORG_A, orgId: ORG_A, extra: { teams: [{ id: TEAM_A_ENT, name: 'Enterprise' }, { id: TEAM_A_MID, name: 'Midmarket' }], funnelStages: [{ name: 'Lead in', weight: 10 }, { name: 'Demo', weight: 30 }, { name: 'Bid', weight: 60 }, { name: 'Signed', weight: 90 }, { name: 'Closed Won', weight: 100 }, { name: 'Closed Lost', weight: 0 }] } });
});

after(async () => { await cleanup(); });

const reset = () => { mails.length = 0; texts.length = 0; posts.length = 0; fired.length = 0; };
const isA = (to) => String(to).endsWith(DOMAIN_A) || to === PHONE_A;
const isB = (to) => String(to).endsWith(DOMAIN_B) || to === PHONE_B;
const ours = (list) => list.filter(m => isA(m.to) || isB(m.to));
// What each of our addresses received, as "kind: deal" lines, sorted.
const received = (list) => {
    const out = {};
    for (const m of ours(list)) (out[m.to] = out[m.to] || []).push(`${m.detail?.kind || m.subject}: ${m.detail?.dealName || ''}`);
    for (const k of Object.keys(out)) out[k].sort();
    return out;
};
// No message to one org names anything of the other's.
const assertNothingCrosses = (list) => {
    for (const m of ours(list)) {
        const text = JSON.stringify(m);
        if (isA(m.to)) assert.ok(!/Bravo/.test(text), `${m.to} (org A) received org B's data: ${text.slice(0, 300)}`);
        if (isB(m.to)) assert.ok(!/Alpha|Dana Diaz/.test(text), `${m.to} (org B) received org A's data: ${text.slice(0, 300)}`);
    }
};
const sorted = (a) => [...a].sort();

// ── pipeline-alerts ──────────────────────────────────────────────────────────

let alertMails = [], alertPosts = [], alertFired = [];

test('pipeline-alerts: an org\'s stage list that cannot be read says no momentum of that org — never the app\'s list in its place; every other alert and org goes on, the run a 500 counting it', async () => {
    reset();
    listFails = true;
    let r;
    try { r = await runPipelineAlerts({ now: NOW, orgIds: ORGS }); } finally { listFails = false; }
    assert.equal(r.statusCode, 500, r.body);
    assert.match(JSON.parse(r.body).error, /momentum not judged for 1 org\(s\)/);
    const said = received(mails);
    assert.deepEqual([said[A_DANA.email], said[B_BRAM.email]], [['closeDateLapsed: Alpha Dana-old Deal', 'closeDateLapsed: Alpha No-name Deal', 'closeDateLapsed: Alpha Team Deal'], ['dealMomentum: Bravo Fast Proposal']], 'org A\'s momentum alone is not said');
    assert.ok(said[A_KAREN.email].includes('dealStuck: Alpha Stuck Deal'), 'its other alerts are');
    assert.equal(fired.filter(f => f.trigger === 'task.overdue' && ORGS.includes(f.orgId)).length, 3, 'the overdue scan runs');
    // The run after it, its list read: what was said is not said again; org A's momentum now is.
    reset();
    const again = await runPipelineAlerts({ now: NOW, orgIds: ORGS });
    assert.equal(again.statusCode, 200, again.body);
    assert.deepEqual(received(mails), { [A_DANA.email]: ['dealMomentum: Alpha Fast Demo'] });
    // Cleared, so the next test runs as the first of the hour.
    await db.delete(recommendationLog).where(inArray(recommendationLog.orgId, ORGS));
});

test('pipeline-alerts: each deal\'s alerts go to its OWNER and that org\'s manager — never to the other org\'s Karen Russell or Maya Manager', async () => {
    reset();
    const r = await runPipelineAlerts({ now: NOW, orgIds: ORGS });
    assert.equal(r.statusCode, 200, r.body);
    alertMails = [...mails]; alertPosts = [...posts]; alertFired = [...fired];
    assert.deepEqual(received(alertMails), {
        [A_KAREN.email]: ['closeDateLapsed: Alpha Lapsed Deal', 'dealSilent: Alpha Silent Deal', 'dealStuck: Alpha Stuck Deal'],
        [A_DANA.email]:  ['closeDateLapsed: Alpha Dana-old Deal', 'closeDateLapsed: Alpha No-name Deal', 'closeDateLapsed: Alpha Team Deal', 'dealMomentum: Alpha Fast Demo'],
        [A_MAYA.email]:  ['managerDealAlert: Alpha Dana-old Deal', 'managerDealAlert: Alpha Lapsed Deal', 'managerDealAlert: Alpha No-name Deal', 'managerDealAlert: Alpha Silent Deal', 'managerDealAlert: Alpha Stuck Deal', 'managerDealAlert: Alpha Team Deal'],
        [B_KAREN.email]: ['closeDateLapsed: Bravo Lapsed Deal'],
        [B_BRAM.email]:  ['dealMomentum: Bravo Fast Proposal'],
        [B_MAYA.email]:  ['managerDealAlert: Bravo Lapsed Deal'],
    }, 'REGRESSION (§0.159; §0.303: momentum by each org\'s own last two open stages — org A\'s Signed deal was said): by display name, one org\'s Karen Russell was skipped and a Manager could be sent the other org\'s deal');
    assertNothingCrosses(alertMails);
    // Greeted by the owner's name now, never the name the deal carries (§0.306).
    assert.equal(ours(alertMails).find(m => m.detail?.kind === 'closeDateLapsed' && m.detail.dealName === 'Alpha Dana-old Deal').detail.repName, 'Dana Diaz');
    assert.ok(!JSON.stringify(alertMails).includes('pia@placeholder.local'), 'REGRESSION: a placeholder address mailed — her own deal, or its copy to her as Midmarket\'s manager');
});

test('pipeline-alerts: a stage\'s average is the org\'s own — org B\'s 300-day history neither silences org A\'s stuck deal nor is lowered by org A\'s', () => {
    const stuck = ours(alertMails).filter(m => m.detail?.kind === 'dealStuck');
    assert.deepEqual(stuck.map(m => [m.to, m.detail.dealName, m.detail.avgDays]), [[A_KAREN.email, 'Alpha Stuck Deal', 5]],
        'org A\'s own average (5 days) — averaged with org B\'s it was 153, and the deal was never stuck; Bravo Slow Deal stays under org B\'s 300');
    const copy = ours(alertMails).find(m => m.detail?.kind === 'managerDealAlert' && m.detail.dealName === 'Alpha Stuck Deal');
    assert.equal(copy.detail.alertType, 'stuck');
    assert.match(copy.detail.detail, /\(avg 5d\)$/, 'the manager copy prints the org\'s own average');
});

test('pipeline-alerts: an activity org B logs against org A\'s deal id does not make the deal look worked', () => {
    const silent = ours(alertMails).find(m => m.detail?.kind === 'dealSilent');
    assert.ok(silent, 'REGRESSION (§0.159): with every org\'s activities matched by deal id alone, org B\'s call yesterday hid 30 silent days');
    assert.equal(silent.detail.dealName, 'Alpha Silent Deal');
    assert.ok(silent.detail.daysSilent >= 29, `silent since org A's own last activity (${silent.detail.daysSilent} days)`);
});

test('pipeline-alerts: the company\'s Slack post, the rules engine and the ledger each carry a deal in its own org', async () => {
    const mine = alertPosts.filter(p => ORGS.includes(p.orgId));
    assert.deepEqual(sorted(mine.map(p => `${p.orgId} ${p.type}: ${p.msg.detail.dealName}`)), sorted([
        `${ORG_A} closeLapsed: Alpha Lapsed Deal`, `${ORG_A} dealStuck: Alpha Stuck Deal`, `${ORG_A} dealSilent: Alpha Silent Deal`,
        `${ORG_A} closeLapsed: Alpha Team Deal`, `${ORG_B} closeLapsed: Bravo Lapsed Deal`,
        `${ORG_A} closeLapsed: Alpha No-name Deal`, `${ORG_A} closeLapsed: Alpha Dana-old Deal`,
        // A placeholder owner's deal is still posted, handed to the rules and logged — only her email is not sent (§0.306).
        `${ORG_A} closeLapsed: Alpha Pia Deal`,
        `${ORG_A} dealMomentum: Alpha Fast Demo`, `${ORG_B} dealMomentum: Bravo Fast Proposal`,
    ]));
    const ids = { [ORG_A]: new Set([...DEALS, ...TASKS].filter(r => r.orgId === ORG_A).map(r => r.id)), [ORG_B]: new Set([...DEALS, ...TASKS].filter(r => r.orgId === ORG_B).map(r => r.id)) };
    const rules = alertFired.filter(f => ORGS.includes(f.orgId));
    for (const f of rules) assert.ok(ids[f.orgId].has(f.data.id), `${f.trigger} fired in ${f.orgId} for ${f.data.id}, a record of another org`);
    assert.deepEqual(sorted(rules.map(f => `${f.orgId} ${f.trigger} ${f.data.id}`)), sorted([
        `${ORG_A} opportunity.close_lapsed ${dealId('a_lapsed')}`, `${ORG_A} opportunity.stuck ${dealId('a_stuck')}`,
        `${ORG_A} opportunity.silent ${dealId('a_silent')}`, `${ORG_A} opportunity.close_lapsed ${dealId('a_team')}`,
        `${ORG_B} opportunity.close_lapsed ${dealId('b_lapsed')}`,
        `${ORG_A} opportunity.close_lapsed ${dealId('a_noname')}`, `${ORG_A} opportunity.close_lapsed ${dealId('a_dana_old')}`,
        `${ORG_A} opportunity.close_lapsed ${dealId('a_pia')}`,
        `${ORG_A} opportunity.momentum ${dealId('a_mom_early')}`, `${ORG_B} opportunity.momentum ${dealId('b_mom_early')}`,
        `${ORG_A} task.overdue task_itest_alerts_a_overdue`, `${ORG_B} task.overdue task_itest_alerts_b_overdue`,
        `${ORG_A} task.overdue task_itest_alerts_a_ed_overdue`,
    ]));
    const ledger = await db.select().from(recommendationLog).where(inArray(recommendationLog.orgId, ORGS));
    for (const row of ledger) assert.ok(ids[row.orgId].has(row.opportunityId), `ledger row in ${row.orgId} names ${row.opportunityId}`);
    assert.equal(ledger.length, 13, 'eight deal signals and two overdue tasks in org A; two deal signals and one overdue task in org B');
    assert.ok(ledger.some(l => l.opportunityId === dealId('a_pia') && l.repName === 'Pia Placeholder'), 'REGRESSION (§0.306): a deal whose owner has no address was skipped whole');
});

test('pipeline-alerts: an overdue task fires its OWN org\'s rule for its owner — both orgs\', though both assignees are called Karen Russell', () => {
    const overdue = alertFired.filter(f => ORGS.includes(f.orgId) && f.trigger === 'task.overdue');
    assert.deepEqual(sorted(overdue.map(f => `${f.orgId} ${f.data.title} ${f.data.owner_id}`)), sorted([
        `${ORG_A} Alpha overdue call ${A_KAREN.id}`, `${ORG_B} Bravo overdue call ${B_KAREN.id}`,
        `${ORG_A} Alpha Ed overdue ${A_ED.id}`,
    ]), 'REGRESSION (§0.159): userByName["Karen Russell"] belonged to one org, and the other org\'s overdue task was skipped; (§0.307) a member with no address had no rule fired');
});

test('pipeline-alerts (§0.348): an org whose share runs out stops for the hour, counted, the run a 500 — the other org\'s alerts all said', async () => {
    // Org B has the fewer items, so it goes first, with half the run. Its first mail takes all but half a second of that
    // half: the clock is the run's own, handed in. Org B stops there — its lapsed deal and its overdue task not examined —
    // and org A, after it, gets every alert the full run gave it.
    await db.delete(recommendationLog).where(inArray(recommendationLog.orgId, ORGS));
    reset();
    let t = 0, slowed = false;
    onMail = (opts) => { if (!slowed && isB(opts.to)) { slowed = true; t += 359_500; } };
    let r;
    try { r = await runPipelineAlerts({ now: NOW, orgIds: ORGS, clock: () => t, started: 0, budgetMs: 720_000 }); } finally { onMail = null; }
    assert.equal(r.statusCode, 500, r.body);
    const body = JSON.parse(r.body);
    assert.match(body.error, /^alerts not all said for 1 org\(s\): their share of this hour's run ran out — 1 deal alert\(s\), 1 overdue task\(s\) and 0 renewal notice\(s\) not examined; 0 of the deal alerts/);
    assert.deepEqual([body.orgs, body.orgsOutOfTime, body.orgsNotStarted, body.notExamined], [2, 1, 0, { deals: 1, tasks: 1, renewals: 0, perishable: 0 }]);
    const said = received(mails);
    const full = received(alertMails);
    for (const who of [A_KAREN, A_DANA, A_MAYA]) assert.deepEqual(said[who.email], full[who.email], `${who.email}: every alert of org A said`);
    assert.deepEqual([said[B_BRAM.email], said[B_KAREN.email], said[B_MAYA.email]], [['dealMomentum: Bravo Fast Proposal'], undefined, undefined], 'org B: its first alert (perishable first), then nothing');
    assert.deepEqual(sorted(fired.filter(f => ORGS.includes(f.orgId) && f.trigger === 'task.overdue').map(f => f.orgId)), [ORG_A, ORG_A], 'org A\'s overdue rules fired; org B\'s not reached');
    await db.delete(recommendationLog).where(inArray(recommendationLog.orgId, ORGS));
});

// ── digest ───────────────────────────────────────────────────────────────────

let digestMails = [];
const titles = (to, kind) => sorted((digestMails.find(m => m.to === to && m.detail?.kind === kind)?.detail.tasks || []).map(t => t.title));
const dealDigestOf = (to) => digestMails.find(m => m.to === to && m.subject.startsWith('Your daily pipeline digest'));
const teamDigestOf = (to) => digestMails.filter(m => m.to === to && m.subject.startsWith('Weekly team health'));
const repsTracked = (html) => Number((html.match(/<div class="stat-val">(\d+)<\/div><div class="stat-lbl">Reps tracked/) || [])[1]);

test('digest: a member\'s daily digest lists the tasks and deals they OWN — not those of another member with the same name, in either org', async () => {
    reset();
    const r = await runDigest({ now: NOW });
    assert.equal(r.statusCode, 200, r.body);
    digestMails = [...mails];
    assert.deepEqual(titles(A_KAREN.email, 'taskDigest'), ['Alpha 2pm call', 'Alpha due today'], 'REGRESSION (§0.159): by name, the other Karen Russell\'s task was in this digest too');
    assert.deepEqual(titles(A_KAREN2.email, 'taskDigest'), ['Alpha Karen-two task']);
    assert.deepEqual(titles(B_KAREN.email, 'taskDigest'), ['Bravo 2pm call', 'Bravo due today']);
    assert.deepEqual(titles(A_KAREN.email, 'overdueTaskNudge'), ['Alpha overdue call']);
    assert.deepEqual(titles(B_KAREN.email, 'overdueTaskNudge'), ['Bravo overdue call']);
    assert.deepEqual(titles(A_KAREN2.email, 'overdueTaskNudge'), [], 'nothing overdue is theirs');
    const a = dealDigestOf(A_KAREN.email), a2 = dealDigestOf(A_KAREN2.email), b = dealDigestOf(B_KAREN.email);
    assert.ok(a && a2 && b, 'each Karen Russell gets a deal digest of their own');
    assert.match(a.subject, /— 4 deals updated$/);
    for (const n of ['Alpha Lapsed Deal', 'Alpha Stuck Deal', 'Alpha Silent Deal', 'Alpha Won Deal']) assert.ok(a.html.includes(n), n);
    assert.ok(!a.html.includes('Alpha Karen-two Deal'), 'REGRESSION (§0.159): the other Karen Russell\'s deal was in this digest');
    assert.match(a2.subject, /— 1 deal updated$/);
    assert.ok(a2.html.includes('Alpha Karen-two Deal'));
    assert.match(b.subject, /— 2 deals updated$/);
    assertNothingCrosses(digestMails);
    assert.deepEqual(digestMails.filter(m => m.to === A_PIA.email), [], 'REGRESSION (§0.306): a placeholder address sent a digest — she has a task due today');
});

test('digest: the Monday team digest lists the manager\'s OWN org\'s reps — every one for an Admin, the team\'s for a Manager — and totals their own deals', () => {
    const [avA] = teamDigestOf(A_AVERY.email), [mmA] = teamDigestOf(A_MAYA.email), [avB] = teamDigestOf(B_AVERY.email), [mmB] = teamDigestOf(B_MAYA.email);
    assert.ok(avA && mmA && avB && mmB, 'each Admin and Manager receives one');
    assert.equal(repsTracked(avA.html), 4, 'REGRESSION (§0.159): an Admin\'s digest listed EVERY org\'s reps — its three Sales Reps, and since §0.359 Pia, a Manager who owns a deal');
    assert.ok(avA.html.includes('Pia Placeholder') && !mmA.html.includes('Pia Placeholder'), 'REGRESSION (§0.359): the deal of a member who is no Sales Rep counted in no row; not in Maya\'s email: Pia is on Midmarket');
    assert.ok(!avA.html.includes('Ed Noaddress') && !avA.html.includes('Maya Manager'), 'a member who is no Sales Rep and owns no deal is not listed');
    assert.ok(avA.html.includes('Dana Diaz') && !avA.html.includes('Bram Bravo'));
    assert.match(avA.subject, /\$150K pipeline$/, 'org A\'s open deals, each counted once under its owner — by name the two Karens\' deals counted twice');
    assert.equal(repsTracked(mmA.html), 2, 'the Enterprise team of org A: Karen Russell by its id, Dana Diaz by its name over org A\'s own teams list (§0.351)');
    assert.ok(mmA.html.includes('Dana Diaz'), 'REGRESSION (§0.351): the teams list read in another org, or not read — a member held by the team\'s name alone left out');
    assert.match(mmA.subject, /\$140K pipeline$/);
    assert.equal(repsTracked(avB.html), 2);
    assert.ok(avB.html.includes('Bram Bravo') && !avB.html.includes('Dana Diaz'));
    assert.match(avB.subject, /\$100K pipeline$/);
    assert.equal(repsTracked(mmB.html), 2, 'REGRESSION (§0.159): a Manager\'s team was matched by its NAME across orgs');
    assert.ok(mmB.html.includes('Bram Bravo'), 'REGRESSION (§0.351): org B\'s teams list not read in org B — Bram, held by the team\'s name alone, left out');
    assert.deepEqual(teamDigestOf(A_PIA.email), [], 'REGRESSION (§0.306): a placeholder address sent a team digest — she leads Midmarket');
    assert.match(mmB.subject, /\$100K pipeline$/);
});

test('digest: the same hour run again — Netlify\'s retry of a 500 — mails no one twice; what went is on the record, by app id, for the member\'s own day (state §0.310)', async () => {
    const ours = (list) => list.filter(m => [DOMAIN_A, DOMAIN_B].some(d => String(m.to).endsWith(d)));
    assert.ok(ours(digestMails).length >= 10, 'the first run mailed this suite\'s members');
    reset();
    const again = await runDigest({ now: NOW });
    assert.equal(again.statusCode, 200, again.body);
    assert.deepEqual(ours(mails).map(m => m.to + ' ' + m.subject), [], 'REGRESSION (§0.310): a retry of the hour mailed every member again');
    assert.deepEqual(texts.filter(t => [PHONE_A, PHONE_B].includes(t.to)), [], 'nor texted them');
    const rows = await db.select().from(digestSends).where(inArray(digestSends.orgId, ORGS));
    const held = sorted(rows.map(r => r.userId + ' ' + r.kind + ' ' + r.day));
    const today = NOW.toISOString().slice(0, 10);   // every member here is in UTC
    const want = sorted([
        ...[A_KAREN, B_KAREN].flatMap(m => ['taskDigest', 'overdueTaskNudge', 'opportunityDigest'].map(k => m.id + ' ' + k + ' ' + today)),
        A_KAREN2.id + ' taskDigest ' + today, A_KAREN2.id + ' opportunityDigest ' + today,
        ...[A_AVERY, A_MAYA, B_AVERY, B_MAYA].map(m => m.id + ' managerTeamDigest ' + today),
    ]);
    assert.deepEqual(held.filter(h => want.includes(h)), want, 'each digest that went, recorded once — the member by app id');
    assert.ok(!held.some(h => h.startsWith(A_PIA.id + ' ')), 'a placeholder was mailed nothing, so nothing is recorded');
    assert.ok(rows.every(r => (r.orgId === ORG_A) === r.userId.includes('_alerts_a_')), 'each row in its member\'s own org');
});

// ── task-reminders ───────────────────────────────────────────────────────────

test('task-reminders: each Karen Russell is texted their OWN task at its minute — never the other org\'s', async () => {
    reset();
    const r = await runTaskReminders({ now: NOW });
    assert.equal(r.statusCode, 200, r.body);
    assert.deepEqual(sorted(ours(texts).map(t => `${t.to} ${t.body}`)), sorted([`${PHONE_A} TASK Alpha 2pm call`, `${PHONE_B} TASK Bravo 2pm call`]),
        'REGRESSION (§0.159): matched by name across orgs, one phone was sent both tasks and the other none');
    const ledger = await db.select().from(recommendationLog).where(inArray(recommendationLog.orgId, ORGS));
    const sent = ledger.filter(l => l.actionType === 'taskReminder').map(l => `${l.orgId} ${l.opportunityId}`);
    // A member with no address is texted at their own number (§0.307) — the text asks none.
    assert.deepEqual(texts.filter(t => t.to === PHONE_ED).map(t => t.body), ['TASK Alpha Ed 2pm'], 'REGRESSION (§0.307): a member with no address was never texted');
    assert.ok(sent.includes(`${ORG_A} task_itest_alerts_a_ed_2pm`), 'on its own org\'s ledger');
    sent.splice(sent.indexOf(`${ORG_A} task_itest_alerts_a_ed_2pm`), 1);
    assert.deepEqual(sorted(sent), sorted([`${ORG_A} task_itest_alerts_a_2pm`, `${ORG_B} task_itest_alerts_b_2pm`]), 'each reminder on its own org\'s ledger');
});
