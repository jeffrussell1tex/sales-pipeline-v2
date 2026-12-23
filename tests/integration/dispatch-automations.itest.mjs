// tests/integration/dispatch-automations.itest.mjs
// The rules engine against the real (test) database — state §0.124. What the
// unit scans cannot prove: a rule in org A fires for A's event and creates a
// task IN A, owned by A's "Karen Rep" (not B's user of the same name); B's
// rule on the same trigger never runs; a condition mismatch is a skipped run;
// update_field cannot move a deal to another org; an unknown trigger fires
// nothing; the run counter moves in A alone.
//
// Run:  npm run test:int   (needs DATABASE_URL_TEST — see TESTING.md)

if (!process.env.DATABASE_URL_TEST) {
    throw new Error('DATABASE_URL_TEST is not set — refusing to run integration tests against a non-test database. See TESTING.md.');
}
process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;

import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';

// The engine imports the mailer; stub it so the suite makes no outbound calls
// and so a send_email action can be observed. One address is refused as the mail service refuses one (§0.343): a 422, its
// words naming the address — which the run must never carry.
const sent = [];
mock.module(new URL('../../netlify/functions/send-email.mjs', import.meta.url).href, {
    namedExports: {
        sendEmail: async (msg) => { if (msg.to === 'refuse@itest.local') throw Object.assign(new Error('Resend API returned 422: refuse@itest.local is invalid'), { status: 422 }); sent.push(msg); },
        emailTemplates: new Proxy({}, { get: () => () => ({ subject: '', html: '' }) }),
    },
});
// The engine posts to Slack through the org-aware sender (§0.127); stub it too.
// The Block Kit template (§0.132) is the real pure helper, wrapped as the real
// module wraps it — so the shape the engine hands the sender is the real shape.
const slackPosts = [];
const { automationSlackMessage } = await import('../../src/utils/automationEvents.js');
mock.module(new URL('../../netlify/functions/send-slack.mjs', import.meta.url).href, {
    namedExports: {
        // A post that landed, told as the sender tells it (state §0.344: the engine reads the ending, never the boolean).
        sendSlackToOrg: async (orgId, msg, alertType, said) => { slackPosts.push({ orgId, msg, alertType }); if (said) Object.assign(said, { outcome: 'sent', why: null, status: null }); return true; },
        slackTemplates: { automation: (p) => automationSlackMessage({ ...p, appUrl: 'https://itest.local' }) },
    },
});

const { dispatchAutomations } = await import('../../netlify/functions/dispatch-automations.mjs');
const { dealEventData } = await import('../../src/utils/automationEvents.js');
const { dayInZone } = await import('../../src/utils/dateLocal.js');
const { db } = await import('../../db/index.js');
const { automations, automationRuns, tasks, users, opportunities } = await import('../../db/schema.js');
const { eq, and } = await import('drizzle-orm');
const { invalidateRoster } = await import('../../netlify/functions/_lib.mjs');

// ORG NAMESPACE: this file owns 'itest_auto_*' and ONLY this file writes to it (guide §18b25).
const A = 'itest_auto_A', B = 'itest_auto_B';
const KAREN_A = 'usr_itest_auto_karen_a', KAREN_B = 'usr_itest_auto_karen_b';
const OPP_A = 'opp_itest_auto_1';

const cleanup = async () => {
    for (const o of [A, B]) {
        await db.delete(tasks).where(eq(tasks.orgId, o));
        await db.delete(automationRuns).where(eq(automationRuns.orgId, o));
        await db.delete(automations).where(eq(automations.orgId, o));
        await db.delete(opportunities).where(eq(opportunities.orgId, o));
        await db.delete(users).where(eq(users.orgId, o));
    }
    invalidateRoster(A); invalidateRoster(B);
};

const tasksIn   = (org) => db.select().from(tasks).where(eq(tasks.orgId, org));
const runsFor   = (org, ruleId) => db.select().from(automationRuns).where(and(eq(automationRuns.orgId, org), eq(automationRuns.automationId, ruleId)));
const ruleRow   = (id) => db.select().from(automations).where(eq(automations.id, id)).then(r => r[0]);
const oppRow    = () => db.select().from(opportunities).where(eq(opportunities.id, OPP_A)).then(r => r[0]);

before(async () => {
    await cleanup();
    // The same display name in both orgs: the assignee must resolve in THE
    // EVENT'S org, never across.
    await db.insert(users).values([
        { id: KAREN_A, clerkUserId: 'clerk_' + KAREN_A, name: 'Karen Rep', email: 'karen-a@itest.local', role: 'User', profile: { timezone: 'Asia/Tokyo' }, orgId: A },
        { id: KAREN_B, clerkUserId: 'clerk_' + KAREN_B, name: 'Karen Rep', email: 'karen-b@itest.local', role: 'User', orgId: B },
    ]);
    invalidateRoster(A); invalidateRoster(B);
    await db.insert(opportunities).values({
        id: OPP_A, pipelineId: 'pipe_itest_auto', opportunityName: 'Acme — HVAC', account: 'Acme', salesRep: 'Karen Rep',
        stage: 'Proposal', forecastCategory: 'Commit', orgId: A, ownerId: KAREN_A,
    });
    await db.insert(automations).values([
        {   // A: when a deal enters Proposal, create a task for the rep
            id: 'auto_itest_A_proposal', orgId: A, name: 'Proposal → task', triggerEvent: 'opportunity.stage_changed',
            conditions: [{ field: 'to_stage', operator: 'eq', value: 'Proposal' }],
            actions: [{ type: 'create_task', params: { title: 'Send proposal to {{account}}', notes: '{{opportunity_name}}: {{from_stage}} → {{to_stage}}; {{nope}} stays', dueOffsetDays: 2, priority: 'High' } }],
            active: true, runCount: 0,
        },
        {   // B: same trigger, no conditions — must never see A's event
            id: 'auto_itest_B_any', orgId: B, name: 'B task', triggerEvent: 'opportunity.stage_changed',
            conditions: [], actions: [{ type: 'create_task', params: { title: 'B task' } }], active: true, runCount: 0,
        },
        {   // A: a silent deal — an update_field that tries to change the org, then a legitimate one, then an email to the rep
            id: 'auto_itest_A_silent', orgId: A, name: 'Silent → flag', triggerEvent: 'opportunity.silent',
            conditions: [{ field: 'days_silent', operator: 'gte', value: 14 }],
            actions: [
                { type: 'update_field', params: { entity: 'opportunity', field: 'orgId', value: B } },
                { type: 'update_field', params: { entity: 'opportunity', field: 'forecastCategory', value: 'Best Case' } },
                { type: 'send_email',   params: { subject: '{{opportunity_name}} silent {{days_silent}}d', body: 'Hi {{sales_rep}} <b>' } },
                { type: 'send_slack',   params: { message: '{{opportunity_name}} has been silent {{days_silent}} days' } },
            ],
            active: true, runCount: 0,
        },
        {   // A: paused — never runs
            id: 'auto_itest_A_paused', orgId: A, name: 'Paused', triggerEvent: 'opportunity.stage_changed',
            conditions: [], actions: [{ type: 'create_task', params: { title: 'never' } }], active: false, runCount: 0,
        },
    ]);
});
after(cleanup);

test('a stage move into Proposal in A creates ONE task in A — rendered, linked to the deal, owned by A\'s Karen; B sees nothing and B\'s rule never ran', async () => {
    const opp = await oppRow();
    await dispatchAutomations(A, 'opportunity.stage_changed', dealEventData(opp, { from_stage: 'Discovery', to_stage: 'Proposal' }));

    const inA = await tasksIn(A);
    assert.equal(inA.length, 1, 'one task in A');
    const t = inA[0];
    assert.equal(t.title, 'Send proposal to Acme');
    assert.equal(t.description, 'Acme — HVAC: Discovery → Proposal; {{nope}} stays');
    assert.equal(t.opportunityId, OPP_A); assert.equal(t.relatedTo, OPP_A);
    assert.equal(t.assignedTo, 'Karen Rep');
    assert.equal(t.ownerId, KAREN_A, 'owned by A\'s Karen — resolved in A\'s roster');
    assert.notEqual(t.ownerId, KAREN_B);
    assert.equal(t.priority, 'High'); assert.equal(t.status, 'Open'); assert.equal(t.completed, false);
    assert.equal(t.dueDate, dayInZone(Date.now() + 2 * 86400000, 'Asia/Tokyo'), 'two days from Karen\'s own day, not this machine\'s (state §0.425)');
    assert.equal(t.orgId, A);

    assert.equal((await tasksIn(B)).length, 0, 'B has no task');
    assert.equal((await runsFor(B, 'auto_itest_B_any')).length, 0, 'B\'s rule did not run for A\'s event');
    assert.equal((await runsFor(A, 'auto_itest_A_paused')).length, 0, 'a paused rule does not run');

    const runs = await runsFor(A, 'auto_itest_A_proposal');
    assert.equal(runs.length, 1);
    assert.equal(runs[0].status, 'success'); assert.equal(runs[0].actionsExecuted, 1); assert.equal(runs[0].triggeredBy, OPP_A);
    assert.equal(runs[0].error, null);
    assert.equal((await ruleRow('auto_itest_A_proposal')).runCount, 1);
    assert.equal((await ruleRow('auto_itest_B_any')).runCount, 0, 'the counter moved in A alone');
});

test('a move to another stage is a skipped run — no task', async () => {
    const opp = await oppRow();
    await dispatchAutomations(A, 'opportunity.stage_changed', dealEventData(opp, { from_stage: 'Proposal', to_stage: 'Negotiation/Review' }));
    assert.equal((await tasksIn(A)).length, 1, 'still the one task');
    const runs = await runsFor(A, 'auto_itest_A_proposal');
    assert.equal(runs.length, 2);
    assert.equal(runs.filter(r => r.status === 'skipped').length, 1);
});

test('a silent deal: update_field cannot hand the deal to another org, the allowlisted field is written, the rep is emailed with merge fields rendered and HTML escaped', async () => {
    sent.length = 0;
    const opp = await oppRow();
    await dispatchAutomations(A, 'opportunity.silent', dealEventData(opp, { days_silent: 16 }));

    const after = await oppRow();
    assert.equal(after.orgId, A, 'REGRESSION: the org write is refused');
    assert.equal(after.forecastCategory, 'best_case', 'the allowlisted write landed, as the deal window stores it (§0.301)');

    const runs = await runsFor(A, 'auto_itest_A_silent');
    assert.equal(runs.length, 1);
    assert.equal(runs[0].status, 'partial', 'three done, the refused write skipped: Partly done (state §0.344)');
    assert.equal(runs[0].actionsExecuted, 3, 'the refused write does not count; the write, the email and the Slack post do');
    assert.match(runs[0].error, /field "orgId" cannot be set by a rule/, 'the refusal is on the run record');
    assert.equal(runs[0].error.split(' · ')[1], "send_email: sent to the record's owner", 'whom it mailed, by kind — never the address (§0.343)');

    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'karen-a@itest.local', 'the deal\'s rep, resolved in A');
    assert.equal(sent[0].subject, 'Acme — HVAC silent 16d');
    assert.equal(sent[0].html, '<p>Hi Karen Rep &lt;b&gt;</p>');
    assert.equal(sent[0].text, 'Hi Karen Rep <b>');
    assert.equal(slackPosts.length, 1, 'one Slack post (§0.127)');
    assert.equal(slackPosts[0].orgId, A, 'to A\'s Slack');
    assert.equal(slackPosts[0].msg.text, 'Acme — HVAC has been silent 16 days', 'merge fields rendered');
    assert.equal(slackPosts[0].alertType, undefined, 'no alert type — the rule is the switch');
    // §0.132: Block Kit — the message as the section, the rule / trigger / deal as the context, the app button
    const blocks = slackPosts[0].msg.blocks;
    assert.equal(blocks.length, 3);
    assert.equal(blocks[0].text.text, 'Acme — HVAC has been silent 16 days');
    assert.equal(blocks[1].elements[0].text, 'Automation: *Silent → flag* · Deal gone silent (no activity for 14 days) · Acme — HVAC');
    assert.equal(blocks[2].elements[0].url, 'https://itest.local');
});

test('a trigger outside the vocabulary fires nothing — no run, no task, no write', async () => {
    const before = (await db.select().from(automationRuns).where(eq(automationRuns.orgId, A))).length;
    await dispatchAutomations(A, 'opportunity.stage-changed', dealEventData(await oppRow(), { to_stage: 'Proposal' }));
    await dispatchAutomations(A, 'task.snoozed', { id: 'x' });   // (task.overdue joined the vocabulary in §0.132)
    assert.equal((await db.select().from(automationRuns).where(eq(automationRuns.orgId, A))).length, before);
    assert.equal((await tasksIn(A)).length, 1);
});

test('an assignee with no roster row in this org leaves the task unowned and says so; an org with no rules is a no-op', async () => {
    await db.insert(automations).values({
        id: 'auto_itest_A_ghost', orgId: A, name: 'Ghost assignee', triggerEvent: 'lead.created',
        conditions: [], actions: [{ type: 'create_task', params: { title: 'Call {{first_name}}', assignedTo: 'Nobody Here', dueOffsetDays: 0 } }], active: true, runCount: 0,
    });
    await dispatchAutomations(A, 'lead.created', { id: 'lead_itest_auto_1', first_name: 'Ada', last_name: 'L', company: 'Analytical' });
    const t = (await tasksIn(A)).find(r => r.title === 'Call Ada');
    assert.ok(t, 'the task exists');
    assert.equal(t.assignedTo, 'Nobody Here'); assert.equal(t.ownerId, null, 'unowned — never guessed');
    assert.equal(t.opportunityId, null, 'a lead is not a deal');
    assert.equal(t.dueDate, dayInZone(new Date(), 'UTC'), 'nobody\'s: UTC\'s day');
    const [run] = await runsFor(A, 'auto_itest_A_ghost');
    assert.match(run.error, /no user named "Nobody Here"/);
    await dispatchAutomations(B, 'lead.created', { id: 'lead_itest_auto_2', first_name: 'Bee' });
    assert.equal((await tasksIn(B)).length, 0);
});

test('the picker\'s id owns the task in THIS org and refreshes the name; an id from another org is a miss, never looked up by the name beside it (§0.126, §0.428)', async () => {
    await db.insert(automations).values([
        {   // A's Karen by id with a stale name: owned by id, the name refreshed from the roster
            id: 'auto_itest_A_byid', orgId: A, name: 'By id', triggerEvent: 'lead.created',
            conditions: [], actions: [{ type: 'create_task', params: { title: 'Id {{first_name}}', assignedToId: KAREN_A, assignedTo: 'Old Name', dueOffsetDays: 0 } }], active: true, runCount: 0,
        },
        {   // B's Karen by id in A's rule: no member of A, though A has one of that name
            id: 'auto_itest_A_crossid', orgId: A, name: 'Cross-org id', triggerEvent: 'lead.created',
            conditions: [], actions: [{ type: 'create_task', params: { title: 'Cross {{first_name}}', assignedToId: KAREN_B, assignedTo: 'Karen Rep', dueOffsetDays: 0 } }], active: true, runCount: 0,
        },
    ]);
    await dispatchAutomations(A, 'lead.created', { id: 'lead_itest_auto_3', first_name: 'Cy' });
    const byId = (await tasksIn(A)).find(r => r.title === 'Id Cy');
    assert.ok(byId, 'the by-id task exists');
    assert.equal(byId.ownerId, KAREN_A, 'owned by the id');
    assert.equal(byId.assignedTo, 'Karen Rep', 'the roster name, not the stale one');
    const cross = (await tasksIn(A)).find(r => r.title === 'Cross Cy');
    assert.ok(cross, 'the cross-org task exists');
    assert.deepEqual([cross.ownerId, cross.assignedTo], [null, null], 'this lead has no owner to hand it to: nobody\'s, never A\'s Karen by her name');
    assert.equal((await tasksIn(B)).length, 0, 'B still has no task');
});

test('task.overdue (§0.132): a rule on it creates a follow-up linked to the overdue task\'s deal, owned by the assignee resolved in A; the run names the task; B never sees it', async () => {
    const { taskEventData } = await import('../../src/utils/automationEvents.js');
    await db.insert(automations).values({
        id: 'auto_itest_A_overdue', orgId: A, name: 'Overdue → chase', triggerEvent: 'task.overdue',
        conditions: [{ field: 'days_overdue', operator: 'gte', value: 3 }],
        actions: [{ type: 'create_task', params: { title: 'Chase: {{title}} ({{days_overdue}}d late)', dueOffsetDays: 0 } }], active: true, runCount: 0,
    });
    // The job hands the task as stored, its owner with it (§0.305: the default assignee is the record's owner, by app id).
    const overdue = { id: 'task_itest_auto_overdue', title: 'Send SOW', type: 'Follow-up', priority: 'High', assignedTo: 'Karen Rep', ownerId: KAREN_A, dueDate: '2026-09-10', opportunityId: OPP_A, orgId: A };
    // 2 days late: the condition refuses → a skipped run, no task
    await dispatchAutomations(A, 'task.overdue', taskEventData(overdue, { days_overdue: 2 }));
    assert.equal((await tasksIn(A)).filter(r => r.title.startsWith('Chase:')).length, 0);
    // 5 days late: the follow-up is created, linked and owned
    await dispatchAutomations(A, 'task.overdue', taskEventData(overdue, { days_overdue: 5 }));
    const chase = (await tasksIn(A)).find(r => r.title === 'Chase: Send SOW (5d late)');
    assert.ok(chase, 'the follow-up exists');
    assert.equal(chase.opportunityId, OPP_A, 'linked to the overdue task\'s deal');
    assert.equal(chase.assignedTo, 'Karen Rep', 'the same assignee by default');
    assert.equal(chase.ownerId, KAREN_A, 'owned by A\'s Karen');
    const runs = await runsFor(A, 'auto_itest_A_overdue');
    assert.equal(runs.length, 2);
    assert.deepEqual(runs.map(r => r.status).sort(), ['skipped', 'success']);
    assert.ok(runs.every(r => r.triggeredBy === 'task_itest_auto_overdue'), 'the run names the task it fired for');
    assert.equal((await tasksIn(B)).length, 0, 'B still has no task');
});

test('a blank To and a blank Assign-to reach the record\'s OWNER, by app id (§0.305) — never whoever bears the name the record carries; none, inactive or a placeholder: said, never guessed', async () => {
    const { leadEventData } = await import('../../src/utils/automationEvents.js');
    const ANNA = 'usr_itest_auto_anna', TAKER = 'usr_itest_auto_taker', INA = 'usr_itest_auto_ina', PIA = 'usr_itest_auto_pia';
    await db.insert(users).values([
        { id: ANNA, clerkUserId: 'clerk_' + ANNA, name: 'Anna Newname', email: 'anna@itest.local', role: 'User', orgId: A },
        { id: TAKER, clerkUserId: 'clerk_' + TAKER, name: 'Anna Oldname', email: 'taker@itest.local', role: 'User', orgId: A },
        { id: INA, clerkUserId: 'clerk_' + INA, name: 'Ina Gone', email: 'ina@itest.local', role: 'User', orgId: A, active: false },
        { id: PIA, clerkUserId: 'clerk_' + PIA, name: 'Pia Nomail', email: 'pia@placeholder.local', role: 'User', orgId: A },
    ]);
    invalidateRoster(A);
    const deal = (id, ownerId, salesRep) => ({ id, pipelineId: 'pipe_itest_auto', opportunityName: id, account: 'Acme', salesRep, stage: 'Closed Won', orgId: A, ownerId });
    await db.insert(opportunities).values([deal('opp_itest_auto_anna', ANNA, 'Anna Oldname'), deal('opp_itest_auto_none', null, 'Karen Rep'), deal('opp_itest_auto_ina', INA, 'Ina Gone'), deal('opp_itest_auto_pia', PIA, 'Pia Nomail')]);
    await db.insert(automations).values([
        { id: 'auto_itest_A_won', orgId: A, name: 'Won → mail and task', triggerEvent: 'opportunity.won', conditions: [],
          actions: [{ type: 'send_email', params: { subject: 'Won {{opportunity_name}}', body: 'b' } }, { type: 'create_task', params: { title: 'Kickoff {{opportunity_name}}', dueOffsetDays: 0 } }], active: true, runCount: 0 },
        { id: 'auto_itest_A_conv', orgId: A, name: 'Converted → mail', triggerEvent: 'lead.converted', conditions: [], actions: [{ type: 'send_email', params: { subject: 'Lead {{first_name}}', body: 'b' } }], active: true, runCount: 0 },
    ]);
    const won = async (id) => { sent.length = 0; const [o] = await db.select().from(opportunities).where(eq(opportunities.id, id)); await dispatchAutomations(A, 'opportunity.won', dealEventData(o, { from_stage: 'Contracts', to_stage: 'Closed Won' })); return (await tasksIn(A)).find(r => r.title === `Kickoff ${id}`); };
    const ran = async (id) => (await runsFor(A, 'auto_itest_A_won')).find(r => r.triggeredBy === id);
    const t = await won('opp_itest_auto_anna');
    assert.deepEqual(sent.map(m => m.to), ['anna@itest.local'], 'REGRESSION: the email went to the member who took the renamed owner\'s old name');
    assert.deepEqual([t.ownerId, t.assignedTo], [ANNA, 'Anna Newname'], 'the task is hers, by her name now');
    assert.equal((await ran('opp_itest_auto_anna')).error, "send_email: sent to the record's owner", 'the run says whom, by kind (§0.343)');
    for (const [id, words] of [['opp_itest_auto_none', /send_email: skipped — the record has no owner/], ['opp_itest_auto_ina', /send_email: skipped — the record's owner is not an active member here/], ['opp_itest_auto_pia', /send_email: skipped — the record's owner has no address to send to/]]) {
        const task = await won(id);
        assert.deepEqual(sent, [], `${id}: nothing sent`);
        assert.match((await ran(id)).error || '', words, `${id}: said on the run`);
        if (id !== 'opp_itest_auto_pia') assert.deepEqual([task.ownerId, task.assignedTo], [null, null], `${id}: the task unassigned, never the name's member`);
    }
    assert.equal((await won('opp_itest_auto_pia')).ownerId, PIA, 'a placeholder address takes the task — it is her deal');
    // A lead: its own address first; with none, its owner.
    sent.length = 0;
    await dispatchAutomations(A, 'lead.converted', leadEventData({ id: 'lead_itest_auto_m', firstName: 'Mo', email: 'mo@prospect.test', assignedTo: 'Anna Oldname', ownerId: ANNA }));
    await dispatchAutomations(A, 'lead.converted', leadEventData({ id: 'lead_itest_auto_n', firstName: 'No', email: null, assignedTo: 'Anna Oldname', ownerId: ANNA }));
    assert.deepEqual(sent.map(m => m.to), ['mo@prospect.test', 'anna@itest.local']);
    const convRun = async (id) => (await runsFor(A, 'auto_itest_A_conv')).find(r => r.triggeredBy === id)?.error;
    assert.equal(await convRun('lead_itest_auto_m'), "send_email: sent to the lead's own address", 'the run says whom (§0.343)');
    assert.equal(await convRun('lead_itest_auto_n'), "send_email: sent to the record's owner");
    // A web-form lead (§0.343; Jeff, 8 Dec: "Skip it, say why", "Every event, Convert too"): its own address never, nor its
    // owner in its place — said on the run; with no address of its own, its owner as before.
    sent.length = 0;
    await dispatchAutomations(A, 'lead.converted', leadEventData({ id: 'lead_web_itest_auto_w', firstName: 'Wes', email: 'wes@stranger.test', assignedTo: 'Anna Oldname', ownerId: ANNA }), { outside: true });
    assert.deepEqual(sent, [], 'a web-form lead\'s address is not mailed, nor its owner in its place');
    assert.equal(await convRun('lead_web_itest_auto_w'), "send_email: skipped — a web-form lead's address is not mailed by a rule");
    await dispatchAutomations(A, 'lead.converted', leadEventData({ id: 'lead_web_itest_auto_x', firstName: 'Xo', email: null, assignedTo: 'Anna Oldname', ownerId: ANNA }), { outside: true });
    assert.deepEqual(sent.map(m => m.to), ['anna@itest.local'], 'no address of its own: its owner, as before');
});

test('a rule\'s PICKED member owns the task only while an active member here — by id or by a typed name; one who is not hands it to the record\'s owner while active, else it is unassigned; said on the run (§0.308; Jeff, 26 Nov: "B")', async () => {
    const INA = 'usr_itest_auto_ina';   // deactivated, seeded by the test above
    await db.insert(automations).values([
        { id: 'auto_itest_A_pickina', orgId: A, name: 'Picked Ina', triggerEvent: 'lead.created', conditions: [], actions: [{ type: 'create_task', params: { title: 'Picked {{first_name}}', assignedToId: INA, assignedTo: 'Ina Gone', dueOffsetDays: 0 } }], active: true, runCount: 0 },
        { id: 'auto_itest_A_typedina', orgId: A, name: 'Typed Ina', triggerEvent: 'lead.created', conditions: [], actions: [{ type: 'create_task', params: { title: 'Typed {{first_name}}', assignedTo: 'Ina Gone', dueOffsetDays: 0 } }], active: true, runCount: 0 },
    ]);
    const fire = async (id, first, ownerId) => {
        await dispatchAutomations(A, 'lead.created', { id, first_name: first, ...(ownerId ? { owner_id: ownerId } : {}) });
        const all = await tasksIn(A), said = async (rule) => ((await runsFor(A, rule)).find(r => r.triggeredBy === id)?.error || '');
        return { picked: all.find(r => r.title === `Picked ${first}`), typed: all.find(r => r.title === `Typed ${first}`), pickedSaid: await said('auto_itest_A_pickina'), typedSaid: await said('auto_itest_A_typedina') };
    };
    // The record's owner is an active member: the task is theirs, by their name now, and the run says why.
    const ken = await fire('lead_itest_auto_ken', 'Ken', KAREN_A);
    assert.deepEqual([ken.picked?.ownerId, ken.picked?.assignedTo], [KAREN_A, 'Karen Rep'], 'REGRESSION (§0.308): a deactivated member was given the task the rule picked them for');
    assert.deepEqual([ken.typed?.ownerId, ken.typed?.assignedTo], [KAREN_A, 'Karen Rep'], 'REGRESSION (§0.308): a deactivated member was given the task by their typed name');
    assert.match(ken.pickedSaid, /the rule's assignee is not an active member here — task given to the record's owner/);
    assert.match(ken.typedSaid, /"Ina Gone" is not an active member here — task given to the record's owner/);
    // The record has no owner, or its owner is not active either: unassigned, its name cleared, and said.
    const ivy = await fire('lead_itest_auto_ivy', 'Ivy', null);
    assert.deepEqual([ivy.picked?.ownerId, ivy.picked?.assignedTo, ivy.typed?.ownerId, ivy.typed?.assignedTo], [null, null, null, null], 'no owner: unassigned, never the deactivated member\'s');
    assert.match(ivy.pickedSaid, /the rule's assignee is not an active member here, and the record has no owner — task left unassigned/);
    assert.match(ivy.typedSaid, /"Ina Gone" is not an active member here, and the record has no owner — task left unassigned/);
    const ida = await fire('lead_itest_auto_ida', 'Ida', INA);
    assert.deepEqual([ida.picked?.ownerId, ida.picked?.assignedTo, ida.typed?.ownerId, ida.typed?.assignedTo], [null, null, null, null], 'an inactive owner: unassigned');
    assert.match(ida.typedSaid, /"Ina Gone" is not an active member here, nor is the record's owner — task left unassigned/);
    assert.match(ida.pickedSaid, /the rule's assignee is not an active member here, nor is the record's owner — task left unassigned/);
    // An active member picked by id still owns it, by their name now (§0.126) — the record's owner is not asked.
    const byId = (await tasksIn(A)).find(r => r.title === 'Id Ida');
    assert.deepEqual([byId?.ownerId, byId?.assignedTo], [KAREN_A, 'Karen Rep']);
});

test('§0.343: one address or no send, and the run says whom, never the address — on the real database', async () => {
    const { leadEventData } = await import('../../src/utils/automationEvents.js');
    const OLI = 'usr_itest_auto_oli';
    await db.insert(users).values({ id: OLI, clerkUserId: 'clerk_' + OLI, name: 'Oli Comma', email: 'oli,x@itest.local', role: 'User', orgId: A });
    invalidateRoster(A);
    await db.insert(opportunities).values({ id: 'opp_itest_auto_oli', pipelineId: 'pipe_itest_auto', opportunityName: 'opp_itest_auto_oli', account: 'Acme', salesRep: 'Oli Comma', stage: 'Closed Won', orgId: A, ownerId: OLI });
    const mail = (to) => [{ type: 'send_email', params: { to, subject: 'S', body: 'b' } }];
    const RULES = ['auto_itest_A_typedbad', 'auto_itest_A_typedok', 'auto_itest_A_refuse'];
    await db.insert(automations).values([
        { id: RULES[0], orgId: A, name: 'Typed list', triggerEvent: 'lead.converted', conditions: [], actions: mail('a;b@itest.local'), active: true, runCount: 0 },
        { id: RULES[1], orgId: A, name: 'Typed one', triggerEvent: 'lead.converted', conditions: [], actions: mail('boss@itest.local'), active: true, runCount: 0 },
        { id: RULES[2], orgId: A, name: 'Typed refused', triggerEvent: 'lead.converted', conditions: [], actions: mail('refuse@itest.local'), active: true, runCount: 0 },
    ]);
    sent.length = 0;
    await dispatchAutomations(A, 'lead.converted', leadEventData({ id: 'lead_itest_auto_bad', firstName: 'Mo', email: 'mo<x>@prospect.test', assignedTo: 'Anna Newname', ownerId: 'usr_itest_auto_anna' }));
    const runOf = async (rule, id) => (await runsFor(A, rule)).find(r => r.triggeredBy === id);
    const [bad, ok, refused, blank] = await Promise.all([...RULES, 'auto_itest_A_conv'].map((r) => runOf(r, 'lead_itest_auto_bad')));
    assert.deepEqual([bad.status, bad.error], ['skipped', 'send_email: skipped — the To typed is not one email address that reaches someone'], 'nothing done: Skipped (state §0.344)');
    assert.deepEqual([ok.status, ok.error], ['success', 'send_email: sent to the To typed']);
    assert.deepEqual([refused.status, refused.error], ['error', 'send_email: not sent to the To typed — the mail service refused it (422)'], 'REGRESSION: the mail service\'s words, an address in them, on the run');
    assert.deepEqual([blank.status, blank.error], ['skipped', "send_email: skipped — the lead's own address is not one email address that reaches someone"]);
    sent.length = 0;
    const [o] = await db.select().from(opportunities).where(eq(opportunities.id, 'opp_itest_auto_oli'));
    await dispatchAutomations(A, 'opportunity.won', dealEventData(o, { from_stage: 'Contracts', to_stage: 'Closed Won' }));
    assert.equal((await runOf('auto_itest_A_won', 'opp_itest_auto_oli')).error, "send_email: skipped — the record's owner's address is not one email address that reaches someone");
    assert.deepEqual(sent, [], 'an owner\'s address that is a list: no send');
    // No address on any run this test wrote; org B has no run of A's events.
    const mine = (await db.select().from(automationRuns).where(eq(automationRuns.orgId, A))).filter((r) => ['lead_itest_auto_bad', 'opp_itest_auto_oli'].includes(r.triggeredBy));
    assert.equal(mine.length, 5);
    for (const r of mine) assert.ok(!JSON.stringify(r).includes('@'), `${r.automationId}: no address on the run`);
    assert.equal((await db.select().from(automationRuns).where(and(eq(automationRuns.orgId, B), eq(automationRuns.triggeredBy, 'lead_itest_auto_bad')))).length, 0);
    await db.update(automations).set({ active: false }).where(and(eq(automations.orgId, A), eq(automations.triggerEvent, 'lead.converted')));
});
