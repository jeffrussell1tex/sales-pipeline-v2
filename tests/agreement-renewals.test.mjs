// tests/agreement-renewals.test.mjs
//
// The wiring around planVisits.js (state §0.110): the hourly job's renewal
// pass and its preference, the Slack switch, the report's blind spot for the
// dedupe rows, the recipient's toggle, the dispatch tab reading the recorded
// exceptions and stamping the grid date, the plans endpoint carrying
// renewalLeadDays, and the exceptions endpoint refusing another org's customer.
// Behaviour that spans Clerk-authed functions and React is pinned by source
// scan (§18b23); the arithmetic runs in plan-visits.test.mjs and the endpoint
// against the real test database in dispatch-plan-visits.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SLACK_HOURLY_KEYS, slackAlertEnabled } from '../src/utils/slackAlerts.js';
import { ROOT } from './gates/engine.mjs';

const { planRenewals } = await import(new URL('netlify/functions/pipeline-alerts.mjs', ROOT).href);

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (src) => src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');

test('pipeline-alerts: a renewal pass per org — recipients are that org\'s Admins and Managers, emailed behind their preference, Slack under the company switch, deduped on the customer', () => {
    const s = code(read('netlify/functions/pipeline-alerts.mjs'));
    assert.ok(s.includes("import { buildRenewalQueue }                          from '../../src/utils/planVisits.js';"), 'one arithmetic with the queue');
    assert.ok(s.includes('    agreementRenewal: { enabled: true  },'), 'the preference defaults on');
    assert.ok(s.includes("u.orgId === orgId && reachable(u) && (u.role === 'Admin' || u.role === 'Manager') && wantsAlert(u.profile, 'agreementRenewal'));"), 'recipients who ask for it (Q65 A: one who does not is not planned — RUN, tests/job-days.test.mjs) are the org\'s Admins and Managers, active, with an address that is no placeholder (§0.306)');
    // Since §0.348 each notice is planned (planRenewals), then sent in its org's turn (sendRenewal, postRenewal).
    assert.ok(s.includes("dedupe: { who: u.name, id: r.cust.id, type: 'renewal' } });"), 'one email per recipient per customer per DEDUP_DAYS');
    assert.ok(s.includes("sendSlackToOrg(it.orgId, slackTemplates.agreementRenewal(it.detail), 'agreementRenewal');"), 'the post carries its type, so the company switch applies');
    assert.ok(s.includes("dedupe: { who: '__org__', id: r.cust.id, type: 'renewal-slack' } });"), 'one post per customer per DEDUP_DAYS');
    assert.ok(s.includes('        if (await wasRecentlyAlerted(orgId, it.dedupe.who, it.dedupe.id, it.dedupe.type)) {'), 'every notice asks the ledger first');
    // Each pass of an org on its own: a throw in its deal pass cannot stop its renewals (each section its own try).
    const sec = "    const section = (failed, plan) => { if (failed.has(orgId)) return; try { items.push(...plan()); } catch (err) { failed.add(orgId);";
    assert.ok(s.includes(sec) && s.indexOf('section(run.dealOrgsFailed, () => planDeals(', s.indexOf(sec)) >= 0 && s.indexOf('section(run.renewalOrgsFailed, () => planRenewals(', s.indexOf(sec)) > s.indexOf('section(run.dealOrgsFailed, () => planDeals(', s.indexOf(sec)), 'renewals planned after the deals, in their own try');
    // Since §0.311 each org on its own, and a failure said: counted, the run a 500 — never a 200 over it.
    assert.ok(s.includes("            renewalsUnread = true;\n            console.error('pipeline-alerts: agreement renewals failed:', faultOf(err));"), 'a read of every org\'s customers or plans that fails is said');
    const words = ['            run.unreadOrgs.size && `momentum not judged for ${run.unreadOrgs.size} org(s): their stages could not be read`,',
        "            overdueUnread && 'the overdue-task scan could not read the rules or the tasks: no org\\'s overdue rules ran',",
        "            renewalsUnread && 'the renewal scan could not read the customers or the plans: no org\\'s renewals were said',",
        '            run.renewalOrgsFailed.size && `renewals not said for ${run.renewalOrgsFailed.size} org(s): their pass failed`,',
        '            ranOut && outOfTimeWords({ orgs: ranOut, ...notExamined }),'];
    assert.ok(words.every((w) => s.includes(w)) && words.every((w, i) => i === 0 || s.indexOf(words[i - 1]) < s.indexOf(w)), 'the run says each — the momentum words first, as they were, then the overdue scan\'s, then the renewals\', the time last (§0.348)');
    assert.ok(s.includes("        ].filter(Boolean);\n        const body = {") && s.includes("        if (unsaid.length) return { statusCode: 500,"), 'only what failed, a 500');
});

test('the hourly job plans no notice for a customer whose plan is gone, nor by another org\'s plan of that id (RUN; state §0.446)', () => {
    const cust = { id: 'c1', orgId: 'org_a', name: 'Cust', servicePlanId: 'plan_1', serviceAgreement: 'none', agreementExpiry: '2026-11-25' };
    const boss = { id: 'usr_m', orgId: 'org_a', role: 'Manager', name: 'Mia', email: 'mia@x.test', active: true, profile: {} };
    const planned = (plans, over = {}) => planRenewals('org_a', { customers: [{ ...cust, ...over }], plans, users: [boss] }, { now: new Date('2026-11-24T12:00:00Z'), dueDay: () => '2026-11-24' }).map((i) => i.kind);
    const both = ['renewal', 'renewal-slack'];
    assert.deepEqual(planned([{ id: 'plan_1', orgId: 'org_a', name: 'Gold' }]), both);
    assert.deepEqual(planned([]), [], 'REGRESSION: the email and the post went out by the id of a plan that is gone');
    assert.deepEqual(planned([{ id: 'plan_1', orgId: 'org_z', name: 'Gold' }]), []);
    assert.deepEqual(planned([], { serviceAgreement: 'Gold' }), both, 'the old label still renews');
});

test('slackAlerts: agreementRenewal is an hourly type the company can switch off', () => {
    assert.ok(SLACK_HOURLY_KEYS.includes('agreementRenewal'));
    assert.equal(slackAlertEnabled({ alerts: { agreementRenewal: false } }, 'agreementRenewal'), false);
    assert.equal(slackAlertEnabled({ alerts: {} }, 'agreementRenewal'), true, 'absent is on');
});

test('templates: the email and the Slack post exist and say when', () => {
    const e = code(read('netlify/functions/send-email.mjs'));
    assert.ok(e.includes('agreementRenewal({ recipientName, customerName, customerNumber, planName, expiry, daysLeft, expired, orgId }) {'));   // its footer's preferences link names the org (§0.237)
    assert.ok(e.includes("const when = expired ? `expired ${n} day${n === 1 ? '' : 's'} ago`"));
    const k = code(read('netlify/functions/send-slack.mjs'));
    assert.ok(k.includes('agreementRenewal: ({ customerName, customerNumber, planName, expiry, daysLeft, expired }) => {'));
    assert.ok(k.includes("url: APP_URL, action_id: 'view_dispatch'"));
});

test('recommendation-log: the report never lists the renewal dedupe rows', () => {
    const s = code(read('netlify/functions/recommendation-log.mjs'));
    assert.ok(s.includes("import { eq, and, desc, gte, lte, notInArray, notLike, sql } from 'drizzle-orm';"));   // lte since AI scoring batch 3 (a next step's window)
    // The GET's own filter, read in its block: since AI scoring batch 3 the outcome pass (judgePending) writes the same
    // line, and a whole-file match passed with the GET's taken away (the full harness, 17 Nov).
    const getAt = s.indexOf("if (event.httpMethod === 'GET') {"), baseAt = s.indexOf('const base = [', getAt);
    assert.ok(getAt > -1 && baseAt > getAt);
    const base = s.slice(baseAt, s.indexOf('];', baseAt));
    assert.ok(s.includes("const recommended = () => [notLike(recommendationLog.actionType, 'renewal%'),") && base.includes('...recommended(),'), 'both the per-rep and the org-wide read exclude them');
});

test('AppHeader: the recipient\'s toggle exists, is labelled, and shows only to Admins and Managers', () => {
    const s = code(read('src/components/layout/AppHeader.jsx'));
    assert.ok(s.includes("        agreementRenewal:   { enabled: true,  mode: 'instant' },"));
    assert.ok(s.includes("        agreementRenewal: 'Maintenance agreement expiring (Dispatch)',"));
    assert.ok(s.includes("if (alertType === 'agreementRenewal' && !isManager && !isAdmin) return null;"));
});

test('DispatchTab: the queue reads the recorded exceptions, a deferred visit stamps its grid date, the renewals and actions are wired', () => {
    const s = code(read('src/Tabs/DispatchTab.jsx'));
    // The names, not the line: §0.446 takes the contract's rule (coveredBy) from there too.
    const taken = s.match(/^import \{([^}]*)\} from '\.\.\/utils\/planVisits\.js';$/m)?.[1].split(',').map((n) => n.trim()) ?? [];
    assert.deepEqual(['planVisitState', 'buildVisitQueue', 'buildRenewalQueue', 'renewedExpiry'].filter((n) => !taken.includes(n)), []);
    assert.ok(!/^const planVisitState = /m.test(s) && !/^const buildVisitQueue = /m.test(s), 'the local copies are gone — one arithmetic');
    assert.ok(s.includes("isTech ? null : dbFetch('/.netlify/functions/dispatch-plan-visits'),"), 'the exceptions load with the rest of dispatch');
    assert.ok(s.includes("['service plans', plansRes], ['plan visits', visitsRes],"), 'a failed load is reported, not an empty list');
    assert.ok(s.includes('() => buildVisitQueue(customers, servicePlans, jobs, todayYmd, planVisits),'), 'the queue honours skips and deferrals');
    assert.ok(s.includes('const st = planVisitState(c, plan, jobs, todayStr, planVisits);'), 'so do the customer list\'s overdue counts');
    assert.ok(s.includes('            planDueDate:   row.occurrence || row.due,'), 'a job for a deferred occurrence stamps the grid date');
    assert.ok(s.includes('() => buildRenewalQueue(customers, servicePlans, todayYmd),'));
    assert.ok(s.includes('<ServiceDueView rows={visitQueue} renewals={renewalQueue} exceptions={exceptionVisits} today={todayYmd}'));
    // Jeff deferred the test visit three weeks out and it "became unviewable": a
    // deferral past the lead window is 'upcoming', which the queue excludes by
    // design — so every exception the queue does not show is listed under it, with undo.
    assert.ok(s.includes("const hidden = (exceptions || []).filter(e => e.visit.action === 'skipped' || !queued.has(exceptionKey(e)));"),
        'skips and out-of-window deferrals are listed under the queue');
    assert.ok(s.includes("{deferred ? 'Undo deferral' : 'Undo skip'}"), 'each can be undone from the list');
    assert.ok(s.includes('onSkip={dueOnce(skipVisit)} onDefer={dueOnce(deferVisit)} onUndo={dueOnce(undoVisit)} onRenew={renewAgreement}'));
    // Each action writes first and adopts the server's row; a refusal is shown above the queue.
    // Moved pins (state §0.248, docs/design/refusal-sweep Part 11): the ok check first, the server's words with their ref
    // (readRefusal) — it said "(HTTP N)"; a failure that never reached the server said too (failureWords).
    // Moved in §0.263 (the unknown-save rule, Part 4): only the server's own refusal (r.heard) says "not"; any other
    // answer, and a throw, may have written — said by maybeSaid.
    assert.ok(s.includes("if (stillOrg(askedOrg)) sayVisit(r.heard ? `The visit was not ${action} — ${r.words}` : maybeSaid('The visit', action, r.words), row.customer.name);"));
    assert.ok(s.includes("if (stillOrg(askedOrg)) sayVisit(r.heard ? `The agreement was not renewed — ${r.words}` : maybeSaid('The agreement', 'renewed', r.words), row.customer.name);"));
    for (const [from, to] of [['    const recordVisit = async (', '    const skipVisit '], ['    const renewAgreement = (row) => {', '    const startBridgeJob = ']]) {
        const fn = s.slice(s.indexOf(from), s.indexOf(to));
        assert.ok(fn.length > 200 && fn.includes('const r = await writeRefusalOf(res);') && fn.includes('failureWords(e)'), `${from.trim()}: the refusal's words, and a failure's`);
    }
    assert.ok(s.includes('const next = renewedExpiry(row.customer, todayYmd, 12);'), 'renewal keeps the anniversary');
    assert.ok(s.includes('planVisits={planVisits}'), 'the customer list receives the exceptions');
});

test('service plans: renewalLeadDays is read, created and updated; the panel offers it', () => {
    const f = code(read('netlify/functions/dispatch-service-plans.mjs'));
    assert.ok(f.includes('renewalLeadDays: row.renewalLeadDays ?? row.renewal_lead_days ?? null,'));
    assert.ok(f.includes('renewalLeadDays: Number.isFinite(parseInt(data.renewalLeadDays, 10)) ? Math.max(0, parseInt(data.renewalLeadDays, 10)) : null,'));
    assert.ok(f.includes("if ('renewalLeadDays' in data) {"));
    const p = code(read('src/Tabs/settings/dispatch/DispatchServicePlansDetail.jsx'));
    assert.ok(p.includes('<Field label="Renewal reminder"'));
    assert.ok(p.includes("onChange={e => set('renewalLeadDays', e.target.value)}"));
    // Moved in §0.291: the new plan's draft goes on past the default — every field the form shows, so what another member set
    // since is told from what this one typed.
    assert.ok(p.includes("leadDays: 14, renewalLeadDays: 60, anchorMode: 'fixed', description: null, visitTemplateId: null, includedHours: null, responseHours: null, price: null, billingPeriod: 'annual', discountPercent: null }); }}"), 'a new plan starts at the default');
    // Each field the form sets is in that draft (the custom interval apart: the resend reads it as stored).
    const form = p.slice(p.indexOf('const PlanForm = ('), p.indexOf('export const DispatchServicePlansDetail = ('));
    assert.ok(p.includes('const PlanForm = (') && p.includes('export const DispatchServicePlansDetail = ('));
    const from = p.indexOf("openPlan({ id: 'plan_' + crypto.randomUUID(), _isNew: true,");
    assert.ok(from > -1);
    const seed = p.slice(from, p.indexOf('})', from));
    const shown = [...new Set([...form.matchAll(/\bset\('(\w+)'/g)].map((m) => m[1]))];
    assert.equal(shown.length, 15, `the form's fields: ${shown}`);
    assert.deepEqual(shown.filter((k) => !new RegExp(`[ {]${k}: `).test(seed)), ['intervalDays'], 'a field the form shows and a new plan leaves out');
    const schema = code(read('db/schema.ts'));
    assert.ok(schema.includes("renewalLeadDays:  integer('renewal_lead_days'),"));
    assert.ok(schema.includes("export const dispatchPlanVisits = pgTable('dispatch_plan_visits', {"));
    assert.ok(schema.includes("uniqueIndex('dispatch_plan_visits_occurrence_uq').on(t.orgId, t.customerId, t.planId, t.dueDate),"));
});

test('dispatch-plan-visits: one row per occurrence, the customer must be this org\'s, dates are validated, behind the one Dispatch gate', () => {
    const s = code(read('netlify/functions/dispatch-plan-visits.mjs'));
    assert.ok(s.includes("import { dispatchGate } from './_dispatchGate.mjs';"));
    assert.ok(s.includes('const gate = await dispatchGate(auth, event, headers);') && s.includes('if (gate.response) return gate.response;'), 'the one Dispatch gate (§0.152)');
    assert.ok(s.includes('const linked = await checkLinks(PLAN_VISIT_LINKS, data, null, orgId);') && s.includes("const PLAN_VISIT_LINKS = [{ key: 'customerId', kind: 'customer' }, { key: 'planId', kind: 'plan' }];"),
        'another org\'s customer — or plan — is a 404 in batch 4\'s words, never a row (§0.201)');
    assert.ok(s.includes('.where(and(eq(dispatchCustomers.id, data.customerId), eq(dispatchCustomers.orgId, orgId)));'), 'the customer lookup is org-scoped');
    assert.ok(s.includes('target: [dispatchPlanVisits.orgId, dispatchPlanVisits.customerId, dispatchPlanVisits.planId, dispatchPlanVisits.dueDate],'), 'a second decision about the same occurrence replaces the first');
    assert.ok(s.includes("if (!isYmd(data.dueDate)) return { statusCode: 400,"));
    assert.ok(s.includes("if (data.action === 'deferred' && (!isYmd(deferredTo) || deferredTo === data.dueDate)) {"));
    assert.ok(s.includes('.where(and(eq(dispatchPlanVisits.id, id), eq(dispatchPlanVisits.orgId, orgId)))'), 'DELETE is org-scoped');
});
