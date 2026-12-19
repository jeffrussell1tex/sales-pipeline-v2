// tests/integration/digest-attainment.itest.mjs
//
// State §0.328, guide §18b160 — the Monday team digest against the REAL test database (DATABASE_URL_TEST), every
// sender recording. Its Attainment column read quota keys a users row does not have (rep.annualQuota, rep.q1Quota… —
// the quota lives in profile.quotaPlans, per fiscal year): every rep read "—", lost 10 health points, and the team's
// attainment insight was never sent; its numerator was every deal ever won. Now: the quarter's wins by close day, every
// pipeline, against that quarter of the rep's plan for the fiscal year the org's own fiscal start makes it — Sales
// Manager's rule (`quarterAttainment`). Two orgs share every name; each digest reads its own org's start and plans.
//
// The suite runs the job at its own instant — the most recent Monday, 15:00 UTC — and its members are due at 15:00
// UTC; scheduled-job-orgs.itest.mjs runs at 14:00 and every other suite's member defaults to 08:00.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST)
if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database. See TESTING.md.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

const mails = [];
const tpl = (kind) => (detail) => ({ subject: kind, html: `<p>${kind}</p>`, detail: { kind, ...detail } });
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: {
        sendEmail: async (opts) => { mails.push(opts); return { success: true, id: 'itest' }; },
        emailTemplates: Object.fromEntries(['taskDigest', 'overdueTaskNudge'].map(k => [k, tpl(k)])),
    },
});
mock.module(new URL('../../netlify/functions/send-sms.mjs', import.meta.url).href, {
    namedExports: { sendSms: async () => ({ success: true, sid: 'SMitest' }), smsTemplates: { digestSummary: () => 'digest' }, normalizePhone: (p) => p || null },
});

const { runDigest } = await import('../../netlify/functions/digest.mjs');
const { db } = await import('../../db/index.js');
const { users, opportunities, settings, digestSends } = await import('../../db/schema.js');
const { inArray } = await import('drizzle-orm');
const { assertTestSchema } = await import('./_schema-guard.mjs');
const { currentQuarter } = await import('../../src/utils/quarters.js');
const { parseLocalDate, isoLocal } = await import('../../src/utils/dateLocal.js');
const { paceOf, paceWords } = await import('../../src/utils/quotaPace.js');

const ORG_A = 'itest_dattain_A', ORG_B = 'itest_dattain_B';
const ORGS = [ORG_A, ORG_B];

// The instant: the most recent Monday, 15:00 UTC; the members' day is its UTC date.
const NOW = (() => { const d = new Date(); d.setUTCHours(15, 0, 0, 0); while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() - 1); return d; })();
const DAY = NOW.toISOString().slice(0, 10);
// Org A's fiscal year starts in October; org B stores none (January).
const QA = currentQuarter(10, parseLocalDate(DAY));
const QB = currentQuarter(1, parseLocalDate(DAY));
const dayBefore = (d) => { const x = parseLocalDate(d); x.setDate(x.getDate() - 1); return isoLocal(x); };
// Rae's whole quarter falls in its last month: org A sets quotas by month, so nothing is due before it (state §0.370) — by the
// quarter's days a part is due on any Monday but the quarter's own last day, so the two read apart.
const rampFor = (q, amount) => { const months = Array(12).fill(0); months[3 * q.q - 1] = amount; return { [q.fiscalYear]: { ...planFor(q, amount)[q.fiscalYear], months } }; };
const planFor = (q, amount) => { const quarters = [0, 0, 0, 0]; quarters[q.q - 1] = amount; return { [q.fiscalYear]: { annual: amount, quarters, months: null } }; };

const due = { timezone: 'UTC', digestTime: '15:00' };
const member = (org, key, name, role, profile = {}) => ({
    id: `usr_itest_dattain_${org === ORG_A ? 'a' : 'b'}_${key}`, orgId: org, name, role, team: 'Enterprise',
    email: `${key}@itest-dattain-${org === ORG_A ? 'a' : 'b'}.local`, active: true, profile: { ...due, ...profile },
});
const A_ADMIN = member(ORG_A, 'avery', 'Avery Admin', 'Admin');
const A_RAE   = member(ORG_A, 'rae', 'Rae Rep', 'User', { quotaPlans: rampFor(QA, 100000) });
const A_NOA   = member(ORG_A, 'noa', 'Noa Noplan', 'User');
// The old keys at the top of the profile — what the job read, from the wrong place — and no plan: still no quota.
const A_OLD   = member(ORG_A, 'old', 'Ola Oldkeys', 'User', { quotaType: 'quarterly', annualQuota: 400000, q1Quota: 100000, q2Quota: 100000, q3Quota: 100000, q4Quota: 100000 });
const B_ADMIN = member(ORG_B, 'avery', 'Avery Admin', 'Admin');
const B_RAE   = member(ORG_B, 'rae', 'Rae Rep', 'User', { quotaPlans: planFor(QB, 100000) });
const MEMBERS = [A_ADMIN, A_RAE, A_NOA, A_OLD, B_ADMIN, B_RAE];

const deal = (id, org, owner, f) => ({
    id: `opp_itest_dattain_${id}`, orgId: org, pipelineId: 'pl_new', opportunityName: `${org === ORG_A ? 'Alpha' : 'Bravo'} ${id}`,
    account: org === ORG_A ? 'Alpha Account' : 'Bravo Account', salesRep: owner.name, ownerId: owner.id, ...f,
});
const DEALS = [
    // Org A: 30K won this quarter in the default pipeline, 10K in another (it counts), 99K the day before the quarter.
    deal('a_new', ORG_A, A_RAE, { stage: 'Closed Won', arr: '30000', wonDate: QA.from }),
    deal('a_exp', ORG_A, A_RAE, { stage: 'Closed Won', arr: '10000', wonDate: QA.from, pipelineId: 'pl_expansion' }),
    deal('a_before', ORG_A, A_RAE, { stage: 'Closed Won', arr: '99000', wonDate: dayBefore(QA.from) }),
    deal('a_open', ORG_A, A_RAE, { stage: 'Proposal', arr: '50000', forecastedCloseDate: QA.to }),
    deal('a_noa', ORG_A, A_NOA, { stage: 'Closed Won', arr: '20000', wonDate: QA.from }),
    deal('a_old', ORG_A, A_OLD, { stage: 'Closed Won', arr: '20000', wonDate: QA.from }),
    // Org B: 80K won this (calendar) quarter.
    deal('b_won', ORG_B, B_RAE, { stage: 'Closed Won', arr: '80000', wonDate: QB.from }),
];

const cleanup = async () => { for (const t of [opportunities, users, settings, digestSends]) await db.delete(t).where(inArray(t.orgId, ORGS)); };

before(async () => {
    await assertTestSchema(db);
    await cleanup();
    await db.insert(users).values(MEMBERS);
    await db.insert(opportunities).values(DEALS);
    await db.insert(settings).values({ id: ORG_A, orgId: ORG_A, fiscalYearStart: '10', extra: { quotaPeriods: 'months' } });
});
after(async () => { await cleanup(); });

const teamDigestOf = (to) => mails.filter(m => m.to === to && String(m.subject).startsWith('Weekly team health'));
// The rep's row of the digest's table: its eight cells, in order.
const cellsOf = (html, name) => {
    const row = html.split('<tr>').find((r) => r.includes(`>${name}</td>`));
    return row ? [...row.matchAll(/<td[^>]*>([^<]*)<\/td>/g)].map((m) => m[1]) : null;
};
const PACE = 6, ATTAIN = 5;   // Rep, Score, Status, Pipeline, Win rate, Attainment, Pace, Activity
// Every listed member's attainment — read by its column: the Pace beside it moves with the day the suite runs on.
const attainsOf = (html) => html.split('<tbody>')[1].split('</tbody>')[0].split('<tr>').slice(1).map((r) => [...r.matchAll(/<td[^>]*>([^<]*)<\/td>/g)][ATTAIN][1]);

test("DA1 the Monday digest's Attainment: the quarter's wins by close day, every pipeline, against that quarter of the rep's plan — the org's own fiscal start", async () => {
    mails.length = 0;
    const res = await runDigest({ now: NOW });
    assert.equal(res.statusCode, 200, 'the run answers 200');
    const [a] = teamDigestOf(A_ADMIN.email);
    assert.ok(a, "org A's Admin receives the team digest");
    assert.equal(cellsOf(a.html, 'Rae Rep')?.[ATTAIN], '40%',
        `REGRESSION: "—" — the job read rep.annualQuota at the top of a users row (none has it); 30K + 10K of 100K in Q${QA.q} FY${QA.fiscalYear} (October start), the other pipeline counted, the day before the quarter not`);
    assert.equal(cellsOf(a.html, 'Rae Rep')?.[PACE], paceWords(paceOf(A_RAE.profile, 40000, QA, DAY, { byMonth: true }).pacePct), "her pace by the months, the company's own setting read from its row");
    if (DAY !== QA.to) assert.notEqual(paceWords(paceOf(A_RAE.profile, 40000, QA, DAY, { byMonth: true }).pacePct), paceWords(paceOf(A_RAE.profile, 40000, QA, DAY, { byMonth: false }).pacePct), 'the fixture tells the two apart on this day');
    assert.equal(cellsOf(a.html, 'Noa Noplan')?.[ATTAIN], '—', 'no plan: no attainment');
    assert.equal(cellsOf(a.html, 'Ola Oldkeys')?.[ATTAIN], '—', 'the old keys, with no plan: no attainment — never a made-up quarter');
    // The team's is its wins over its quotas, a member's with no quota counted (state §0.370): 40K + 20K + 20K of 100K, as Sales Manager reads it.
    assert.ok(a.html.includes(`Team is at 80% of its ${QA.label} quota`), "REGRESSION: the team's attainment insight was never sent");
    assert.ok(a.html.includes(`<th>Attainment · ${QA.label}</th>`), "the column names the quarter it measures — the org's own fiscal year");
    assert.equal(a.html.split('>Rae Rep</td>').length - 1, 1, "one Rae Rep row — org B's never joins it");
    assert.deepEqual(attainsOf(a.html).sort(), ['40%', '—', '—'], "nothing of org B's");
    const [b] = teamDigestOf(B_ADMIN.email);
    assert.ok(b, "org B's Admin receives the team digest");
    assert.equal(cellsOf(b.html, 'Rae Rep')?.[ATTAIN], '80%', "org B's own rep, its own (January) fiscal year");
    assert.ok(b.html.includes(`<th>Attainment · ${QB.label}</th>`), 'January when the org stores none');
    assert.equal(b.html.split('>Rae Rep</td>').length - 1, 1, "one Rae Rep row — org A's never joins it");
    assert.ok(!b.html.includes('>Noa Noplan</td>') && !b.html.includes('>Ola Oldkeys</td>') && attainsOf(b.html).join() === '80%', "nothing of org A's");
});
