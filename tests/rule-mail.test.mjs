// THE GUARD (state §0.343, guide §18b173; OPEN_ITEMS §1 item 7.5): a rule's email goes where its author meant.
//
// The map (8 Dec) found a rule's send_email with no To mailed a web-form lead's own address — a stranger's, typed into the
// public form — the app's words and the rule's merged subject; a To was handed to Resend however it read (a list, a
// display name, a merge field the engine never fills); and a run said nothing of whom it mailed, or wrote the mail
// service's raw answer, an address in it, over an earlier failure. Jeff, 8 Dec: "Skip it, say why", "Every event,
// Convert too", "Check the address first", "Say To isn't merged", "Run says whom it mailed", "Refuse at Save too",
// "Clean run lines", "Small send-outcome module".
//
//   WEBFORM  never a web-form lead's own address: an event dispatched `{ outside: true }` with a blank To and a lead's
//            address is a skip, said on the run, never its owner in its place; a typed To is the Admin's and is sent.
//   ADDRESS  every address a rule mails is one address alone (`oneAddress`), else skipped in its kind's words.
//   TO       the To is sent as typed: a save naming a To with a merge field, or one that is not one address, is refused
//            in words on the screen and the server; a To the stored rule holds is never asked again.
//   RUN      the run says whom each email was for by kind, never the address; whether it went by the send's outcome;
//            each failed action in its place; the screen draws a line each.
//   SCAN     the engine's one send hands Resend the checked address alone.
//   STATUS   a run's status is one rule (state §0.344; OPEN_ITEMS "Left by §0.343" (m), (z); Jeff, 9 Dec: "Skipped, grey dot",
//            "Read them the same", "Fix (m) too", "Partly done"): an action that failed — a throw, or a webhook not
//            answered 200–299 (§0.346) — Error; none done and one skipped, Skipped; some done and some skipped, Partly done; a
//            stored run read by the same rule on the screen (a stored Success holding a webhook's failure line, Error).
//   SLACK    a rule's Slack post says how it ended (state §0.344; Jeff, 9 Dec: "Fix it in this batch"): not connected or
//            switched off, a skip; a post Slack refused, a settings read that failed or a saved address that is no Slack
//            webhook, "not posted"; a 5xx, a timeout or a lost connection, "may have been posted" — each an Error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import { ask, load, ROOT } from './gates/engine.mjs';   // its import hooks fake the database, so the engine loads as it runs

const G = globalThis.__gates;
const read = (f) => readFileSync(new URL(f, ROOT), 'utf8').replace(/\r\n/g, '\n');
const count = (s, x) => s.split(x).length - 1;
const AE = await import(new URL('src/utils/automationEvents.js', ROOT).href);
const OI = await import(new URL('src/utils/orgIdentity.js', ROOT).href);
const ENGINE = 'netlify/functions/dispatch-automations.mjs';
const WEB_SKIP = "a web-form lead's address is not mailed by a rule";
const OWNER = { id: 'usr_o', orgId: 'org_r', name: 'Olga Owner', email: 'olga@org.test', active: true };
const SLACK = { orgId: 'org_r', extra: { slackConfig: { webhookUrl: 'https://hooks.slack.com/services/T0/B0/X', enabled: true } } };

// One firing of one rule, the database, Resend and Slack faked: { mails, posts, runs } — runs, the run rows written.
// `resend(i, body)` answers the i-th mail: { ok, status, text }; `key: null` leaves the mail service not set up.
// A rule's webhook goes through the one sender (state §0.346): `hook(u, init)` answers its network leg (the gate engine's seam).
const HOOK_ACT = { type: 'webhook', params: { url: 'https://hooks.example.com/rule' } };
// `slack()` answers the Slack post: { ok, status } or { throws }; `settingsRows` the settings read ('throw': it fails).
const fire = async ({ trigger = 'lead.created', actions, data, opts, users = [OWNER], resend = () => ({ ok: true, status: 200, text: '{"id":"m"}' }), key = 're_test_rule_mail', slack = () => ({ ok: true, status: 200 }), settingsRows = [SLACK], hook = () => ({ outcome: 'answered', status: 200 }) }) => {
    const { dispatchAutomations } = await import(new URL(ENGINE, ROOT).href);
    const rule = { id: 'auto_r1', orgId: 'org_r', name: 'Rule', triggerEvent: trigger, active: true, conditions: [], actions, runCount: 0 };
    const rowsWas = G.rows, opsWas = G.ops, keyWas = process.env.RESEND_API_KEY, fetchWas = globalThis.fetch, outboundWas = G.outbound;
    const hooks = [];
    G.outbound = (u, init) => { hooks.push({ url: u.href, body: init.body }); return hook(u, init); };
    G.rows = (op) => {
        if (op.table === 'settings' && settingsRows === 'throw') throw new Error('the settings read failed');
        return op.table === 'automations' ? [rule] : op.table === 'users' ? users : op.table === 'settings' ? settingsRows : [];
    };
    G.ops = [];
    if (key === null) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = key;
    const mails = [], posts = [];
    globalThis.fetch = async (url, init) => {
        const body = JSON.parse(init.body);
        if (String(url).includes('api.resend.com')) {
            const a = resend(mails.length, body);
            if (a.throws) throw a.throws;   // a send that never reached the service
            mails.push(body);
            return { ok: a.ok, status: a.status, text: async () => a.text, json: async () => JSON.parse(a.text) };
        }
        if (String(url).startsWith('https://hooks.slack.com/')) {
            const a = slack(body);
            if (a.throws) throw a.throws;
            posts.push(body); return { ok: a.ok, status: a.status, text: async () => (a.ok ? 'ok' : 'channel_not_found') };
        }
        posts.push(body); return { ok: true, status: 200, text: async () => 'ok' };
    };
    const ops = G.ops;
    try { await dispatchAutomations('org_r', trigger, data, opts); }
    finally { globalThis.fetch = fetchWas; G.outbound = outboundWas; G.rows = rowsWas; G.ops = opsWas; if (keyWas === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = keyWas; }
    const runs = ops.filter((o) => o.kind === 'insert' && o.table === 'automation_runs').map((o) => o.given);
    return { mails, posts, runs, hooks };
};
const S = (to) => ({ type: 'send_email', params: to === undefined ? {} : { to } });
const SLACK_ACT = { type: 'send_slack', params: { message: 'New lead' } };
const LEAD = (more = {}) => ({ id: 'lead_web_r1', first_name: 'Vi', last_name: 'Sitor', email: 'visitor@outside.test', status: 'New', owner_id: 'usr_o', ...more });

// ── WEBFORM ───────────────────────────────────────────────────────────────────────────────────────────────────────────
test('WEBFORM W1 RULE §0.343: mailRecipient — a blank To on an event from outside with a lead\'s address is a skip, never its owner', () => {
    const lead = { email: 'ada@lead.test', owner_id: 'usr_k' };
    for (const trig of ['lead.created', 'lead.converted']) {
        assert.deepEqual(AE.mailRecipient(trig, {}, lead, true), { skip: WEB_SKIP }, trig);
        assert.deepEqual(AE.mailRecipient(trig, { to: '  ' }, lead, true), { skip: WEB_SKIP }, `${trig}: a To of spaces is blank`);
        assert.deepEqual(AE.mailRecipient(trig, {}, lead, false), { to: 'ada@lead.test', kind: 'lead' }, `${trig}: a member's lead`);
        assert.deepEqual(AE.mailRecipient(trig, {}, lead), { to: 'ada@lead.test', kind: 'lead' }, `${trig}: none said is not outside`);
        assert.deepEqual(AE.mailRecipient(trig, { to: 'boss@co.test' }, lead, true), { to: 'boss@co.test', kind: 'typed' }, `${trig}: a typed To is the Admin's`);
        assert.deepEqual(AE.mailRecipient(trig, {}, { email: '', owner_id: 'usr_k' }, true), { ownerId: 'usr_k', kind: 'owner' }, `${trig}: no address of its own: its owner`);
        assert.deepEqual(AE.mailRecipient(trig, {}, { owner_id: null }, true), { skip: 'the record has no owner' });
    }
    // A deal's or a task's event has no lead address to skip: its owner, outside or not.
    assert.deepEqual(AE.mailRecipient('opportunity.won', {}, { email: 'x@y.test', owner_id: 'usr_k' }, true), { ownerId: 'usr_k', kind: 'owner' });
    assert.deepEqual(AE.mailRecipient('task.completed', {}, { email: 'x@y.test', owner_id: 'usr_t' }, true), { ownerId: 'usr_t', kind: 'owner' });
});

test('WEBFORM W2 ENGINE §0.343: the form\'s new lead — no mail, said on the run, the rule\'s other actions run', async () => {
    const { mails, posts, runs } = await fire({ actions: [S(), SLACK_ACT], data: LEAD(), opts: { outside: true } });
    assert.deepEqual(mails, [], 'no mail to the visitor, nor to the lead\'s owner in its place');
    assert.equal(posts.length, 1, 'the Slack post still runs');
    assert.equal(runs.length, 1);
    assert.equal(runs[0].status, 'partial', 'the post done, the mail skipped: partly done (state §0.344)');
    assert.equal(runs[0].actionsExecuted, 1);
    assert.equal(runs[0].error, `send_email: skipped — ${WEB_SKIP}`);
});

test('WEBFORM W3 ENGINE §0.343: a rep\'s Convert of a web-form lead — no mail to its address, none to its owner in its place', async () => {
    const { mails, runs } = await fire({ trigger: 'lead.converted', actions: [S()], data: LEAD({ status: 'Converted' }), opts: { outside: true } });
    assert.deepEqual(mails, []);
    assert.equal(runs[0].error, `send_email: skipped — ${WEB_SKIP}`);
});

test('WEBFORM W4 ENGINE §0.343: a typed To is sent; a web lead with no address mails its owner; a member\'s lead mails its own address, whatever its id', async () => {
    const typed = await fire({ actions: [S('boss@org.test')], data: LEAD(), opts: { outside: true } });
    assert.deepEqual(typed.mails.map((m) => m.to), [['boss@org.test']], '(i) the Admin\'s To');
    const owner = await fire({ actions: [S()], data: LEAD({ email: null }), opts: { outside: true } });
    assert.deepEqual(owner.mails.map((m) => m.to), [['olga@org.test']], '(ii) no address of its own: its owner');
    const member = await fire({ actions: [S()], data: LEAD({ id: 'lead_m1' }) });
    assert.deepEqual(member.mails.map((m) => m.to), [['visitor@outside.test']], '(iii) a member\'s own lead: its address');
    const named = await fire({ actions: [S()], data: LEAD(), opts: {} });
    assert.deepEqual(named.mails.map((m) => m.to), [['visitor@outside.test']], '(iv) the flag decides, never the id: a member\'s create naming a lead_web_ id is mailed');
});

// Each read of `outside` inside executeAction's body — never its parameter, an object key or a member's name — with the
// call or template it is handed to (the nearest enclosing call's callee name, else 'other').
const outsideReads = (src) => {
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] }).program;
    const fn = ast.body.flatMap((n) => (n.type === 'VariableDeclaration' ? n.declarations : [])).find((d) => d.id?.name === 'executeAction')?.init;
    assert.ok(fn, 'executeAction found');
    const out = [];
    const walk = (n, call) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) { for (const x of n) walk(x, call); return; }
        if (n.type === 'Identifier' && n.name === 'outside') { out.push({ at: call }); return; }
        const here = n.type === 'CallExpression' ? (n.callee.type === 'Identifier' ? n.callee.name : n.callee.type === 'MemberExpression' ? n.callee.property.name : 'other') : call;
        for (const k of Object.keys(n)) {
            if (['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments'].includes(k)) continue;
            if (n.type === 'ObjectProperty' && k === 'key' && !n.computed) continue;
            if (n.type === 'MemberExpression' && k === 'property' && !n.computed) continue;
            walk(n[k], here);
        }
    };
    walk(fn.body, 'other');
    return out;
};

const callsOf = (src, name) => {
    const out = [];
    const walk = (n) => {
        if (!n || typeof n.type !== 'string') return;
        if (n.type === 'CallExpression' && n.callee?.type === 'Identifier' && n.callee.name === name) out.push(n);
        for (const k of Object.keys(n)) {
            if (k === 'loc' || k === 'start' || k === 'end') continue;
            const v = n[k];
            if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v.type === 'string') walk(v);
        }
    };
    walk(parse(src, { sourceType: 'module', plugins: ['jsx'] }).program);
    return out;
};

test('WEBFORM W5 WIRING §0.343: the engine hands its one recipient rule the dispatch\'s own flag', () => {
    const s = read(ENGINE);
    const calls = callsOf(s, 'mailRecipient');
    assert.equal(calls.length, 1, 'one recipient rule');
    assert.deepEqual(calls[0].arguments.map((a) => a.type === 'Identifier' ? a.name : a.type), ['triggerEvent', 'p', 'data', 'outside']);
    // `outside` is the executeAction parameter, set from the dispatch's own opts — counted as a name read, never a key.
    assert.ok(s.includes('const outside = !!(opts && opts.outside);'));
    assert.ok(s.includes('const executeAction = async (action, orgId, triggerEvent, data, rule = {}, outside = false) => {'));   // moved pin (§0.358): every run has a time
    assert.equal(count(s, 'executeAction(action, orgId, triggerEvent, payload, rule, outside)'), 1);
    // Review #3 (amendment #24): every read of the name in executeAction's body, its parameter and object keys aside — the
    // Slack template's shorthand value, mailRecipient's fourth argument and the webhook payload's mark (§0.431). A fourth reader changes what an event from outside
    // does; it fails here until named.
    const reads = outsideReads(s);
    assert.deepEqual(reads.map((r) => r.at), ['mailRecipient', 'stringify', 'automation'], JSON.stringify(reads));
    // The counter's own check: a made-up reader is counted.
    const planted = s.replace("        case 'send_email': {\n", "        case 'send_email': {\n            if (outside) return null;\n");
    assert.notEqual(planted, s);
    assert.equal(outsideReads(planted).length, 4, 'a planted reader is counted');
});

test('WEBFORM W6 §0.343: the lead triggers are two, and every dispatch of one says whether it came from outside', () => {
    assert.deepEqual(AE.AUTOMATION_TRIGGERS.filter((t) => t.entity === 'lead').map((t) => t.value), ['lead.created', 'lead.converted']);
    const dir = new URL('netlify/functions/', ROOT);
    const seen = [];
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.mjs'))) {
        if (f === 'dispatch-automations.mjs') continue;
        const src = read(`netlify/functions/${f}`);
        for (const c of callsOf(src, 'dispatchAutomations')) {
            const trig = c.arguments[1];
            if (trig?.type !== 'StringLiteral') { seen.push(`${f}: a trigger by name`); continue; }
            if (!trig.value.startsWith('lead.')) continue;
            const opts = c.arguments[3];
            const prop = opts?.type === 'ObjectExpression' ? opts.properties.find((p) => p.key?.name === 'outside') : null;
            const v = prop?.value;
            const how = !v ? 'none' : v.type === 'BooleanLiteral' && v.value === true ? 'true' : v.type === 'CallExpression' && v.callee?.name === 'fromWebForm' ? 'fromWebForm' : 'other';
            seen.push(`${f} ${trig.value} ${how}`);
        }
    }
    assert.deepEqual(seen.sort(), [
        'lead-intake.mjs lead.created true',          // the web form's own lead
        'leads.mjs lead.converted fromWebForm',       // a rep's Convert, of a web-form lead or a member's
        'leads.mjs lead.created none',                // THE ONE NAMED EXCEPTION: a member's own create — the org's own event
        'opportunities.mjs: a trigger by name',       // a deal's stage event (autoEvt) — never a lead trigger
    ]);
});

// ── ADDRESS ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const ONE = ['a@b.co', 'boss@co.test', "o'brien@acme.com", 'first.last+tag@sub.acme.co.uk', 'x_y-z@a-b.example', 'A*B/C=D^E`F|G~H$I@x.io', `${'a'.repeat(64)}@b.co`];
const NOT_ONE = [
    '', '   ', 'a', '@b.co', 'a@', 'a@b', 'a@@b.co', 'a@b..co', 'a@.b.co', 'a@b.co.', 'a@-b.co', 'a@b-.co', '.a@b.co', 'a.@b.co', 'a..b@c.co',
    'a,b@c.co', 'a@b.co, c@d.co', 'a@b.co;c@d.co', 'a;b@c.co', 'Ops <ops@acme.com>', '<ops@acme.com>', '"a b"@c.co', 'a b@c.co',
    'a?x@b.co', 'a#x@b.co', 'a&x@b.co', 'a%x@b.co', 'a!x@b.co', '{{email}}', 'a{b}@c.co', 'a@b.co?cc=x@y.co',
    'mo<x>@prospect.test', 'oli,x@itest.local', 'jos\u00e9@acme.com', 'a@b\u00fccher.de', 'a\u200b@b.co', 'a\u0000@b.co', 'a\t@b.co',
    'x@placeholder.local', 'no-email-1@no-email.invalid', `${'a'.repeat(65)}@b.co`, `a@${'b'.repeat(250)}.co`, 'a@b_c.co',
];

test('ADDRESS A1 RULE §0.343: oneAddress — a plain ASCII address alone, trimmed; anything else none', () => {
    for (const s of ONE) assert.equal(OI.oneAddress(s), s, s);
    assert.equal(OI.oneAddress('  boss@co.test \n'), 'boss@co.test', 'trimmed');
    for (const s of NOT_ONE) assert.equal(OI.oneAddress(s), null, JSON.stringify(s));
    for (const v of [null, undefined, 7, {}, ['a@b.co']]) assert.equal(OI.oneAddress(v), null, String(v));
    assert.equal(OI.ONE_ADDRESS_MAX, 254);
    assert.equal(OI.ONE_ADDRESS_LOCAL_MAX, 64);
    assert.equal(OI.oneAddress(`${'a'.repeat(64)}@${'b'.repeat(186)}.co`).length, 254, 'at the limit');
    assert.equal(OI.oneAddress(`${'a'.repeat(64)}@${'b'.repeat(187)}.co`), null, 'one past it');
});

test('ADDRESS A2 §0.343: one address is a reply address too (emailOrNull), never the other way round', () => {
    for (const s of ONE) assert.equal(OI.emailOrNull(s), s, s);
    const passReply = NOT_ONE.filter((s) => OI.emailOrNull(s) !== null);
    for (const s of ['a,b@c.co', 'a;b@c.co', 'a?x@b.co', 'oli,x@itest.local']) assert.ok(passReply.includes(s), `${s}: a reply address's check lets it through — why a recipient is oneAddress`);
});

test('ADDRESS A3 RULE §0.343: mailAddressCheck — the one address, or a skip in its kind\'s words, never the address', () => {
    assert.deepEqual(AE.mailAddressCheck('typed', ' boss@co.test '), { to: 'boss@co.test' });
    assert.deepEqual(AE.mailAddressCheck('lead', 'ada@lead.test'), { to: 'ada@lead.test' });
    assert.deepEqual(AE.mailAddressCheck('owner', 'olga@org.test'), { to: 'olga@org.test' });
    assert.deepEqual(AE.mailAddressCheck('typed', 'a;b@c.co'), { skip: 'the To typed is not one email address that reaches someone' });
    assert.deepEqual(AE.mailAddressCheck('lead', 'mo<x>@prospect.test'), { skip: "the lead's own address is not one email address that reaches someone" });
    assert.deepEqual(AE.mailAddressCheck('owner', 'oli,x@itest.local'), { skip: "the record's owner's address is not one email address that reaches someone" });
    for (const k of [undefined, 'toString', '__proto__', 'x']) assert.deepEqual(AE.mailAddressCheck(k, 'boss@co.test'), { skip: "the recipient's address is not one email address that reaches someone" }, String(k));
    assert.ok(Object.isFrozen(AE.MAIL_ADDRESS_SKIPS));
});

test('ADDRESS A4-A6 ENGINE §0.343: a To, a lead\'s address or an owner\'s that is not one address — never handed to Resend, said by whose', async () => {
    const typed = await fire({ actions: [S('a;b@org.test')], data: LEAD({ id: 'lead_m2' }) });
    assert.deepEqual(typed.mails, []);
    assert.equal(typed.runs[0].error, 'send_email: skipped — the To typed is not one email address that reaches someone');
    const lead = await fire({ actions: [S()], data: LEAD({ id: 'lead_m3', email: 'mo<x>@prospect.test' }) });
    assert.deepEqual(lead.mails, []);
    assert.equal(lead.runs[0].error, "send_email: skipped — the lead's own address is not one email address that reaches someone");
    const owner = await fire({ trigger: 'opportunity.won', actions: [S()], data: { id: 'opp_r1', owner_id: 'usr_o' }, users: [{ ...OWNER, email: 'oli,x@org.test' }] });
    assert.deepEqual(owner.mails, []);
    assert.equal(owner.runs[0].error, "send_email: skipped — the record's owner's address is not one email address that reaches someone");
    for (const r of [typed, lead, owner]) assert.ok(!JSON.stringify(r.runs).includes('@'), 'no address on the run');
});

// The send_email case's statements: the one straight after `const one = mailAddressCheck(...)` is `if (one.skip) return …`.
const skipAfterCheck = (src) => {
    let found = null;
    const walk = (n) => {
        if (!n || typeof n !== 'object' || found !== null) return;
        if (Array.isArray(n)) { for (const x of n) walk(x); return; }
        if (n.type === 'SwitchCase' && n.test?.value === 'send_email') {
            const body = n.consequent.length === 1 && n.consequent[0].type === 'BlockStatement' ? n.consequent[0].body : n.consequent;
            const i = body.findIndex((st) => st.type === 'VariableDeclaration' && st.declarations[0]?.id?.name === 'one'
                && st.declarations[0].init?.callee?.name === 'mailAddressCheck');
            const next = i >= 0 ? body[i + 1] : null;
            found = !!next && next.type === 'IfStatement' && next.test.type === 'MemberExpression'
                && next.test.object.name === 'one' && next.test.property.name === 'skip' && next.consequent.type === 'ReturnStatement';
            return;
        }
        for (const k of Object.keys(n)) if (!['loc', 'start', 'end', 'extra'].includes(k)) walk(n[k]);
    };
    walk(parse(src, { sourceType: 'module', plugins: ['jsx'] }).program);
    return found === true;
};

// ── SCAN ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('SCAN S1 §0.343: the engine\'s one send hands Resend the checked address alone, its skip asked first', () => {
    const s = read(ENGINE);
    const sends = callsOf(s, 'sendEmail');
    assert.equal(sends.length, 1, 'one send');
    const checks = callsOf(s, 'mailAddressCheck');
    assert.equal(checks.length, 1, 'one address check');
    assert.deepEqual(checks[0].arguments.map((a) => s.slice(a.start, a.end)), ['who.kind', 'to']);
    assert.ok(s.includes('            const who = mailRecipient(triggerEvent, p, data, outside);\n'));
    assert.ok(s.includes("            const to = who.to || ownerToMail({ ownerId: who.ownerId }, member, orgId)?.email || (member?.active === false || isPlaceholderEmail(member?.email) ? null : member?.email);\n"));
    assert.ok(s.includes('            const one = mailAddressCheck(who.kind, to);\n'));
    const skipAt = s.indexOf("            if (one.skip) return { type: 'send_email', status: 'skipped', reason: one.skip };\n");
    assert.ok(s.includes('const one = mailAddressCheck(') && s.includes('await sendEmail({') && skipAt > s.indexOf('const one = mailAddressCheck(') && skipAt < s.indexOf('await sendEmail({'), 'the skip asked before the send');
    // Review #3: nothing between the check and its skip — the statement straight after is `if (one.skip) return …`.
    assert.equal(skipAfterCheck(s), true, 'the skip is the next statement');
    const planted = s.replace('            const one = mailAddressCheck(who.kind, to);\n', '            const one = mailAddressCheck(who.kind, to);\n            console.log(to);\n');
    assert.notEqual(planted, s);
    assert.equal(skipAfterCheck(planted), false, 'a statement between is refused');
    const arg = sends[0].arguments[0];
    assert.equal(arg.type, 'ObjectExpression');
    const toProp = arg.properties.filter((p) => p.key?.name === 'to');
    assert.equal(toProp.length, 1);
    assert.equal(s.slice(toProp[0].value.start, toProp[0].value.end), 'one.to', 'the checked address, never `to` or `who.to`');
    assert.ok(!arg.properties.some((p) => p.type === 'SpreadElement'), 'no spread into the send');
});

test('SCAN S2 §0.343: no other send of mail from the engine — no fetch to the mail service, no second sender', () => {
    const s = read(ENGINE);
    assert.equal(count(s, 'api.resend.com'), 0);
    assert.equal(count(s, "import { sendEmail }   from './send-email.mjs';"), 1);
    assert.equal(count(s, 'sendEmail'), 2, 'the import and the one call');
});

// ── TO ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const MERGED = (k) => ({ status: 400, error: `Send email (action ${k}): the To is sent as typed — merge fields are not filled in it. Type an email address, or leave the To blank.`, field: 'actions' });
const NOT_ONE_TO = (k) => ({ status: 400, error: `Send email (action ${k}): the To is not one email address that reaches someone. Type one email address, or leave the To blank.`, field: 'actions' });

test('TO T1 RULE §0.343: mailTosRefused — a To with a merge field, or one that is not one address, refused by its place; one the stored rule holds never asked', () => {
    const R = AE.mailTosRefused;
    assert.deepEqual(R([S('{{email}}')], []), MERGED(1));
    assert.deepEqual(R([{ type: 'create_task', params: { title: '{{x}}' } }, S(' a {{x}} ')], []), MERGED(2));
    assert.deepEqual(R([S('a@b.co, c@d.co')], []), NOT_ONE_TO(1));
    assert.deepEqual(R([S('boss@co.test'), S('Ops <ops@acme.com>')], []), NOT_ONE_TO(2));
    for (const to of ['{x}', '}}', 'x@placeholder.local', 'jos\u00e9@acme.com']) assert.deepEqual(R([S(to)], []), NOT_ONE_TO(1), to);
    // Held: the stored rule's send_email To, trimmed.
    assert.equal(R([S('{{email}}')], [S('{{email}}')]), null);
    assert.equal(R([S(' {{email}} ')], [S('{{email}}')]), null);
    assert.equal(R([S('a;b@c.co')], [S(' a;b@c.co')]), null);
    assert.deepEqual(R([S('{{email}}'), S('{{owner}}')], [S('{{email}}')]), MERGED(2));
    assert.deepEqual(R([S('{{email}}')], [{ type: 'create_task', params: { to: '{{email}}' } }]), MERGED(1), 'a create_task\'s to holds nothing');
    assert.deepEqual(R([S('{{email}}')], null), MERGED(1));
    assert.deepEqual(R([S('{{email}}')], [null, { type: 'send_email', params: 's' }]), MERGED(1));
    // Taken: a blank To, one address, a webhook's to, no action of mail.
    for (const actions of [[S()], [S('')], [S('  ')], [S('boss@co.test')], [S(' boss@co.test ')], [S(null)], [{ type: 'send_email' }], [{ type: 'send_email', params: null }], [null], [{ type: 'webhook', params: { to: '{{x}}' } }]]) {
        assert.equal(R(actions, []), null, JSON.stringify(actions));
    }
    for (const actions of [null, 'x', {}]) assert.equal(R(actions, []), null, String(actions));
    assert.deepEqual(R([S(7)], []), NOT_ONE_TO(1), 'a number is no address');
    assert.deepEqual(R([S({ toString: () => '{{x}}' })], []), MERGED(1));
});

test('TO T2 §0.343: mailRecipient hands a typed To on as typed, never a value of the record', () => {
    const a = AE.mailRecipient('lead.created', { to: '{{email}}' }, { email: 'ada@lead.test', owner_id: 'usr_k' });
    const b = AE.mailRecipient('opportunity.won', { to: '{{sales_rep}}' }, { sales_rep: 'Karen Rep', owner_id: 'usr_k' });
    assert.deepEqual([a, b], [{ to: '{{email}}', kind: 'typed' }, { to: '{{sales_rep}}', kind: 'typed' }]);
});

const automationsHandler = await load('automations');
const saveAs = async (method, body, stored, role = 'Admin') => {
    let res;
    const rows = (op) => {
        if (op.table !== 'automations') return [];
        if (op.kind === 'select') return stored;
        if (op.kind === 'insert') return [{ ...op.given }];
        if (op.kind === 'update') return stored.length ? [{ ...stored[0], ...op.given }] : [];
        return [];
    };
    const x = await ask(async (e, c) => (res = await automationsHandler(e, c)), 'automations', { method, body, rows }, role);
    let parsed = null;
    try { parsed = JSON.parse(res?.body); } catch { /* none */ }
    return { ...x, body: parsed, ops: [...G.ops] };
};

test('TO T3 §0.343: the server refuses before anything is written — a create anew, an edit unless held, the toggle never', async () => {
    const rule = (actions) => ({ name: 'R', triggerEvent: 'lead.created', conditions: [], actions });
    const said = (k, f = MERGED) => ({ error: f(k).error, field: 'actions' });
    for (const role of ['Admin', 'Manager']) {
        const r = await saveAs('POST', rule([S('{{email}}')]), [], role);
        assert.deepEqual([r.status, r.body, r.wrote], [400, said(1), false], role);
    }
    const list = await saveAs('POST', rule([S('a@b.co; c@d.co')]), []);
    assert.deepEqual([list.status, list.body, list.wrote], [400, said(1, NOT_ONE_TO), false]);
    const ok = await saveAs('POST', rule([S('boss@co.test')]), []);
    assert.equal(ok.status, 201);
    assert.deepEqual(ok.ops.find((o) => o.kind === 'insert' && o.table === 'automations').given.actions, [S('boss@co.test')]);
    const stored = (actions) => [{ id: 'auto_1', orgId: 'org_a', name: 'R', triggerEvent: 'lead.created', conditions: [], actions, active: true }];
    const put = await saveAs('PUT', { id: 'auto_1', actions: [S('{{email}}')] }, stored([S('boss@co.test')]));
    assert.deepEqual([put.status, put.body, put.wrote], [400, said(1), false]);
    const putList = await saveAs('PUT', { id: 'auto_1', actions: [S('Ops <ops@acme.com>')] }, stored([S('boss@co.test')]));
    assert.deepEqual([putList.status, putList.body, putList.wrote], [400, said(1, NOT_ONE_TO), false]);
    assert.equal((await saveAs('PUT', { id: 'auto_1', actions: [S('{{email}}')] }, stored([S('{{email}}')]))).status, 200, 'held');
    assert.equal((await saveAs('PUT', { id: 'auto_1', active: false }, stored([S('{{email}}')]))).status, 200, 'the toggle never asked');
    // Another org's rule (none read in this org): 404 as before, never the To's words, nothing written.
    const gone = await saveAs('PUT', { id: 'auto_other', actions: [S('{{email}}')] }, []);
    assert.deepEqual([gone.status, gone.body, gone.wrote], [404, { error: 'Not found' }, false]);
});

test('TO T4 §0.343: the server asks it in order; the editor asks it at Save on the Actions step and says what the To does', () => {
    const fn = read('netlify/functions/automations.mjs');
    assert.ok(fn.includes("import { mailTosRefused } from '../../src/utils/automationEvents.js';"));
    const post = fn.slice(fn.indexOf("if (event.httpMethod === 'POST') {"), fn.indexOf('db.insert(automations)'));
    const order = (s, xs) => xs.every((x, i) => s.includes(x) && (i === 0 || s.indexOf(xs[i - 1]) < s.indexOf(x)));
    assert.ok(order(post, ['const tooLong = updateFieldsRefused(data.actions, []);', 'const mergedTo = mailTosRefused(data.actions, []);',
        'if (mergedTo) return { statusCode: mergedTo.status, headers, body: JSON.stringify({ error: mergedTo.error, field: mergedTo.field }) };', 'const assigned = await checkLinks(']));
    const put = fn.slice(fn.indexOf("if ('actions' in data) {"), fn.indexOf('const updates = {'));
    assert.ok(order(put, ['const tooLong = updateFieldsRefused(data.actions, held.actions);', 'const mergedTo = mailTosRefused(data.actions, held.actions);',
        'if (mergedTo) return { statusCode: mergedTo.status, headers, body: JSON.stringify({ error: mergedTo.error, field: mergedTo.field }) };']));
    assert.equal(count(fn, 'mailTosRefused('), 2);
    const ui = read('src/Tabs/settings/integrations/AutomationsDetail.jsx');
    assert.ok(ui.includes("import { mailTosRefused, runLines, runStatusShown, runStatusWords } from '../../../utils/automationEvents.js';"));
    const save = ui.slice(ui.indexOf('const handleSave = async () => {'), ui.indexOf('setSaving(true);'));
    assert.ok(order(save, ["const tooLong = updateFieldsRefused(actions, editing ? rule?.actions : []);", 'const mergedTo = mailTosRefused(actions, editing ? rule?.actions : []);',
        'if (mergedTo) { setError(mergedTo.error); setStep(3); return; }']));
    assert.ok(ui.includes("const TO_HELP = \"Sent as typed — merge fields are not filled in the To. Left blank: on a lead trigger, the lead's own email — never a web-form lead's (that send is skipped, and the run history says why); otherwise, or when the lead has no email, the record's owner.\";"));
    const mail = ui.slice(ui.indexOf("{action.type === 'send_email' && ("), ui.indexOf("{action.type === 'send_slack' && ("));
    for (const x of ['{TO_HELP}', 'placeholder="one email address, or leave blank"', '<MergeHint fields={fields} only="Subject and Body"/>']) assert.ok(mail.includes(x), x);
    assert.ok(!ui.includes("leave blank = the lead's own email, else the record's owner"), 'REGRESSION: the old placeholder');
    assert.ok(ui.includes("Merge fields{only ? ` (${only} only)` : ''}:"));
    assert.equal(count(ui, '<MergeHint fields={fields}/>'), 2, 'the task and the Slack post: every field fills them');
});

// ── RUN ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('RUN R1 §0.343: mailRecipient names whom by kind; a skip has none', () => {
    assert.deepEqual(AE.mailRecipient('lead.created', { to: 'boss@co.test' }, {}), { to: 'boss@co.test', kind: 'typed' });
    assert.deepEqual(AE.mailRecipient('lead.created', {}, { email: 'ada@lead.test' }), { to: 'ada@lead.test', kind: 'lead' });
    assert.deepEqual(AE.mailRecipient('opportunity.won', {}, { owner_id: 'usr_k' }), { ownerId: 'usr_k', kind: 'owner' });
    assert.ok(!('kind' in AE.mailRecipient('opportunity.won', {}, {})));
});

test('RUN R2 §0.343: mailRunWords — the exact words, never an address', () => {
    const W = AE.mailRunWords;
    assert.equal(W('owner'), "sent to the record's owner");
    assert.equal(W('typed'), 'sent to the To typed');
    assert.equal(W('lead'), "sent to the lead's own address");
    assert.equal(W('owner', 'refused', 422), "not sent to the record's owner — the mail service refused it (422)");
    assert.equal(W('typed', 'refused', undefined), 'not sent to the To typed — the mail service is not set up');
    assert.equal(W('typed', 'refused', '422'), 'not sent to the To typed — the mail service is not set up', 'a status that is no number');
    assert.equal(W('lead', 'unknown', 500), "may have been sent to the lead's own address — the mail service did not confirm it");
    assert.equal(W('x'), 'sent to its recipient');
    assert.equal(W('toString'), 'sent to its recipient');
    assert.ok(Object.isFrozen(AE.MAIL_KIND_WORDS));
    assert.deepEqual({ ...AE.MAIL_KIND_WORDS }, { typed: 'the To typed', lead: "the lead's own address", owner: "the record's owner" });
});

test('RUN R3 §0.343: runLines — a line each; a sent mail information, the rest warnings; runPart keeps a line one line', () => {
    assert.deepEqual(AE.runLines(null), []);
    assert.deepEqual(AE.runLines(''), []);
    assert.deepEqual(AE.runLines("update_field: skipped — no deal on this event · send_email: sent to the record's owner"), [
        { text: 'update_field: skipped — no deal on this event', sent: false, skipped: true },
        { text: "send_email: sent to the record's owner", sent: true, skipped: false },
    ]);
    assert.deepEqual(AE.runLines('send_email: skipped — the record has no owner · send_email: not sent to the To typed — the mail service refused it (422)').map((l) => l.sent), [false, false]);
    assert.equal(AE.runPart('create_task: "A · B" is not an active member here'), 'create_task: "A, B" is not an active member here');
    assert.equal(AE.runPart(null), '');
    assert.equal(AE.runPart('a · b · c'), 'a, b, c');
});

test('RUN R4 ENGINE §0.343: a sent mail is said by kind on its run', async () => {
    const typed = await fire({ actions: [S('boss@org.test')], data: LEAD({ id: 'lead_m4' }) });
    const lead = await fire({ actions: [S()], data: LEAD({ id: 'lead_r1' }) });
    const owner = await fire({ trigger: 'opportunity.won', actions: [S()], data: { id: 'opp_r1', owner_id: 'usr_o' } });
    for (const [r, words] of [[typed, 'send_email: sent to the To typed'], [lead, "send_email: sent to the lead's own address"], [owner, "send_email: sent to the record's owner"]]) {
        assert.equal(r.mails.length, 1);
        assert.deepEqual([r.runs[0].error, r.runs[0].status, r.runs[0].actionsExecuted], [words, 'success', 1], words);
    }
});

test('RUN R5 ENGINE §0.343: a failed send says whom and whether it went — never the address; each failed action in its place', async () => {
    const refused = { ok: false, status: 422, text: '{"message":"a@org.test is invalid"}' };
    const one = await fire({ actions: [S('a@org.test'), S(), { type: 'update_field', params: {} }], data: LEAD({ id: 'lead_r2', email: 'ada@lead.test' }), resend: (i) => (i === 0 ? refused : { ok: true, status: 200, text: '{}' }) });
    assert.deepEqual([one.runs[0].status, one.runs[0].actionsExecuted], ['error', 1]);
    assert.equal(one.runs[0].error, "send_email: not sent to the To typed — the mail service refused it (422) · send_email: sent to the lead's own address · update_field: skipped — no deal on this event");
    assert.ok(!/@/.test(JSON.stringify(one.runs)), 'no address on the run');
    const two = await fire({ actions: [S('a@org.test'), S('b@org.test')], data: LEAD({ id: 'lead_r3' }), resend: (i) => (i === 0 ? refused : { ok: false, status: 500, text: 'b@org.test down' }) });
    assert.equal(two.runs[0].error, 'send_email: not sent to the To typed — the mail service refused it (422) · send_email: may have been sent to the To typed — the mail service did not confirm it');
    assert.ok(!/@/.test(JSON.stringify(two.runs)));
    const unset = await fire({ actions: [S('a@org.test')], data: LEAD({ id: 'lead_r4' }), key: null });
    assert.equal(unset.runs[0].error, 'send_email: not sent to the To typed — the mail service is not set up');
});

test('RUN R5b ENGINE §0.343 review #1: a send that never reached the mail service — the run says it may have gone, the function log says why', async () => {
    const errorWas = console.error, logged = [];
    console.error = (...a) => { logged.push(a.map(String).join(' ')); };
    let r;
    try {
        r = await fire({ actions: [S('a@org.test')], data: LEAD({ id: 'lead_r5' }), resend: () => ({ throws: Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } }) }) });
    } finally { console.error = errorWas; }
    assert.deepEqual(r.mails, [], 'nothing reached the service');
    assert.equal(r.runs[0].error, 'send_email: may have been sent to the To typed — the mail service did not confirm it');
    assert.ok(!/@|fetch failed|ECONNRESET/.test(JSON.stringify(r.runs)), 'neither the address nor the service\'s words on the run');
    assert.ok(logged.some((l) => l.includes('Automation auto_r1 send_email failed:') && l.includes('fetch failed') && l.includes('ECONNRESET')), `the cause in the function log: ${JSON.stringify(logged)}`);
});

test('RUN R6 WIRING §0.343: the engine says the send\'s outcome by the one rule, and keeps each failed action', () => {
    const s = read(ENGINE);
    for (const x of [
        '                throw saidError(mailRunWords(who.kind, outcomeOfSend(e), e?.status));\n            });',
        "            return { type: 'send_email', status: 'ok', note: mailRunWords(who.kind) };",
        '                        notes.push(`${action.type}: ${e?.said ? e.message : actionFailedWords(action.type)}`);',   // §0.428: an error's own text is the log's
        "import { outcomeOfSend } from '../../src/utils/sendOutcome.js';",
        "const detail = [errorMsg, ...notes].filter(Boolean).map(runPart).join(' · ') || null;",
    ]) assert.equal(count(s, x), 1, x);
    assert.equal(count(s, 'errorMsg = e?.said ? e.message : RULE_FAILED_WORDS;'), 1, 'the outer catch alone');
    assert.equal(count(s, 'errorMsg = e.message;'), 0);
    assert.equal(count(s, "return { type: 'send_email', status: 'ok' };"), 0);
});

test('RUN R6b §0.343: the send\'s outcome is one small module, exportRun\'s the same function', async () => {
    const SO = await import(new URL('src/utils/sendOutcome.js', ROOT).href);
    const ER = await import(new URL('src/utils/exportRun.js', ROOT).href);
    assert.equal(ER.outcomeOfSend, SO.outcomeOfSend, 'one function, re-exported');
    assert.ok(!/^import /m.test(read('src/utils/sendOutcome.js')), 'import-free');
    assert.equal(count(read('src/utils/exportRun.js'), 'export function outcomeOfSend'), 0);
});

test('RUN R7 §0.343: the run history draws each line, a sent mail not as a failure, never cut', () => {
    const ui = read('src/Tabs/settings/integrations/AutomationsDetail.jsx');
    assert.ok(ui.includes("{runLines(run.error).map((l, j) => <div key={j} style={{ fontSize:11, color: l.sent ? T.inkMid : T.danger, marginTop:1, overflowWrap:'anywhere' }}>{l.text}</div>)}"));
    assert.ok(!ui.includes("textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{run.error}</div>"));
});

// ── STATUS ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const LINE = { sent: "send_email: sent to the To typed", skip: 'update_field: skipped — no deal on this event', mailSkip: "send_email: skipped — the lead's own address is not one email address that reaches someone", note: 'create_task: the record has no owner — task left unassigned', hook: 'webhook: fetch failed' };
const RUN = (status, actionsExecuted, ...lines) => ({ status, actionsExecuted, error: lines.length ? lines.join(AE.RUN_SEPARATOR) : null });

test('STATUS ST1 RULE §0.344: runStatusOf — a failure Error; none done and one skipped Skipped; some of each Partly done; else Success', () => {
    const at = (failed, done, skipped) => AE.runStatusOf({ failed, done, skipped });
    assert.equal(at(false, 0, 0), 'success', 'nothing to say');
    assert.equal(at(false, 2, 0), 'success');
    assert.equal(at(false, 0, 1), 'skipped', '(z): nothing done, a skip said');
    assert.equal(at(false, 0, 3), 'skipped');
    assert.equal(at(false, 1, 1), 'partial', 'some done, some skipped');
    assert.equal(at(false, 3, 2), 'partial');
    for (const [d, k] of [[0, 0], [1, 0], [0, 1], [2, 2]]) assert.equal(at(true, d, k), 'error', `a failure is an error, whatever else: ${d}/${k}`);
    assert.equal(AE.runStatusOf(), 'success', 'none said');
    assert.equal(AE.runStatusOf({ done: '0', skipped: '1' }), 'success', 'a count is a number, never a string read as one');
});

test('STATUS ST2 RULE §0.344: runLines says a skip; runStatusShown reads a stored run by the same rule — a run stored before it too', () => {
    assert.deepEqual(AE.runLines([LINE.skip, LINE.mailSkip, LINE.sent, LINE.note, LINE.hook, 'x: not skipped — y', 'skipped — no type'].join(AE.RUN_SEPARATOR)).map((l) => l.skipped),
        [true, true, false, false, false, false, false]);
    const shown = (r) => AE.runStatusShown(r);
    // A stored success, the rule's reading: the TEST rule's run of 9 Dec — three skips, none done — reads Skipped.
    assert.equal(shown(RUN('success', 0, LINE.mailSkip, 'send_slack: skipped — Slack is not connected for this workspace', LINE.skip)), 'skipped');
    assert.equal(shown(RUN('success', 1, LINE.sent, LINE.skip)), 'partial');
    assert.equal(shown(RUN('success', 1, LINE.sent)), 'success', 'a sent mail is no skip');
    assert.equal(shown(RUN('success', 1, LINE.note)), 'success', 'a note on a done action is no skip');
    assert.equal(shown(RUN('success', 0)), 'success', 'a rule of no action');
    assert.equal(shown(RUN('success', 2, LINE.hook)), 'error', 'a webhook\'s failure stored before §0.344 reads Error (Jeff: "Read them as Error")');
    assert.equal(shown(RUN('success', 0, LINE.hook, LINE.skip)), 'error', 'a failure first, whatever else');
    assert.equal(shown(RUN('success', 0, 'webhook: skipped — no url')), 'skipped', 'a webhook\'s skip is a skip');
    assert.equal(shown(RUN('success', 1, 'create_task: no user named "webhook: x" — task left unassigned')), 'success', 'a line naming a webhook is no webhook\'s line');
    assert.equal(shown(RUN('partial', 1, LINE.hook)), 'partial', 'a status stored since §0.344 as stored');
    assert.equal(shown(RUN('error', 0, 'webhook: the endpoint answered 500')), 'error', 'one stored since §0.346 as stored');
    // Every other stored status as stored.
    for (const st of ['skipped', 'partial', 'error']) assert.equal(shown(RUN(st, 0, LINE.skip)), st, st);
    assert.equal(shown(RUN('error', 3)), 'error');
    assert.equal(shown({ status: 'skipped', actionsExecuted: 0, error: null }), 'skipped', 'conditions not met, as stored');
    assert.equal(shown(null), '', 'no run, no status');
    assert.equal(shown({ status: 'success', actionsExecuted: null, error: LINE.skip }), 'skipped', 'a count not read is none');
});

test('STATUS ST3 RULE §0.344: runStatusWords — the screen\'s words, an unknown status as stored', () => {
    assert.deepEqual(['success', 'partial', 'skipped', 'error'].map(AE.runStatusWords), ['Success', 'Partly done', 'Skipped', 'Error']);
    assert.equal(AE.runStatusWords('constructor'), 'constructor', 'own keys only');
    assert.equal(AE.runStatusWords('queued'), 'queued');
    assert.equal(AE.runStatusWords(null), '');
});

test('STATUS ST4 ENGINE §0.344 (z): a run whose every action was skipped is Skipped, nothing done; some done and some skipped is Partly done', async () => {
    const none = await fire({ actions: [S(), { type: 'update_field', params: { field: 'forecastCategory', value: 'commit' } }], data: LEAD({ id: 'lead_st4', email: 'a,b@outside.test' }) });
    assert.deepEqual(none.mails, []);
    assert.deepEqual([none.runs[0].status, none.runs[0].actionsExecuted], ['skipped', 0], 'REGRESSION: three red lines under "Success" (seen 9 Dec)');
    assert.equal(none.runs[0].error, `${LINE.mailSkip} · update_field: skipped — no deal on this event`);
    const some = await fire({ actions: [S('boss@org.test'), { type: 'update_field', params: {} }], data: LEAD({ id: 'lead_st4b' }) });
    assert.deepEqual([some.runs[0].status, some.runs[0].actionsExecuted], ['partial', 1]);
    const all = await fire({ actions: [S('boss@org.test'), SLACK_ACT], data: LEAD({ id: 'lead_st4c' }) });
    assert.deepEqual([all.runs[0].status, all.runs[0].actionsExecuted], ['success', 2], 'every action done: Success');
});

test('STATUS ST5 ENGINE §0.344 (m), §0.346: a webhook not answered 200–299 makes the run an Error, said in its place in fixed words; one answered 200–299 is done', async () => {
    const down = await fire({ actions: [HOOK_ACT, SLACK_ACT], data: LEAD({ id: 'lead_st5' }), hook: () => ({ outcome: 'unreached', why: 'connect' }) });
    assert.deepEqual([down.runs[0].status, down.runs[0].actionsExecuted], ['error', 1], 'REGRESSION: a webhook\'s error left the run Success');
    assert.equal(down.runs[0].error, 'webhook: not sent — the endpoint could not be reached');
    assert.equal(down.posts.length, 1, 'the rule\'s next action still runs');
    const answered = await fire({ actions: [HOOK_ACT], data: LEAD({ id: 'lead_st5d' }), hook: () => ({ outcome: 'answered', status: 500 }) });
    assert.deepEqual([answered.runs[0].status, answered.runs[0].actionsExecuted, answered.runs[0].error], ['error', 0, 'webhook: the endpoint answered 500'], 'REGRESSION: an answered 500 read as done (Jeff: "Error, say the status")');
    const up = await fire({ actions: [HOOK_ACT], data: LEAD({ id: 'lead_st5b' }) });
    assert.deepEqual([up.runs[0].status, up.runs[0].actionsExecuted, up.runs[0].error], ['success', 1, null]);
    assert.equal(up.hooks.length, 1);
    const blank = await fire({ actions: [{ type: 'webhook', params: {} }], data: LEAD({ id: 'lead_st5c' }) });
    assert.deepEqual([blank.runs[0].status, blank.runs[0].error], ['skipped', 'webhook: skipped — no url']);
});

// ── SLACK ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
const SLACK_ROW = (slackConfig) => [{ orgId: 'org_r', extra: { slackConfig } }];
const POST = { type: 'send_slack', params: { message: 'm' } };

test('SLACK SL1 RULE §0.344: slackRunWords — each ending in its words', () => {
    const w = AE.slackRunWords;
    assert.equal(w({ outcome: 'off' }), 'Slack is not connected for this workspace');
    assert.equal(w({ outcome: 'off', why: 'disabled' }), 'Slack is switched off for this workspace');
    assert.equal(w({ outcome: 'refused', why: 'settings' }), "not posted — the workspace's Slack settings could not be read");
    assert.equal(w({ outcome: 'refused', why: 'address' }), 'not posted — the saved Slack address is not a Slack webhook');
    assert.equal(w({ outcome: 'refused', status: 404 }), 'not posted — Slack refused it (404)');
    assert.equal(w({ outcome: 'refused', status: '404' }), 'not posted — Slack refused it', 'a status is a number');
    assert.equal(w({ outcome: 'unknown' }), 'may have been posted — Slack did not confirm it');
    assert.equal(w({}), 'may have been posted — Slack did not confirm it', 'an ending not said is not known');
    assert.equal(w(), 'may have been posted — Slack did not confirm it');
});

test('SLACK SL2 ENGINE §0.344: a rule\'s Slack post — not connected or switched off a skip; refused, unread or no Slack address "not posted"; unconfirmed "may have been" — each an Error', async () => {
    const one = async (o) => { const r = await fire({ actions: [POST], data: LEAD({ id: 'lead_sl2' }), ...o }); return [r.runs[0].status, r.runs[0].error, r.posts.length]; };
    assert.deepEqual(await one({}), ['success', null, 1], 'posted');
    assert.deepEqual(await one({ slack: () => ({ ok: false, status: 404 }) }), ['error', 'send_slack: not posted — Slack refused it (404)', 1], 'REGRESSION: a refused post said "not connected", the run Skipped');
    assert.deepEqual(await one({ slack: () => ({ ok: false, status: 503 }) }), ['error', 'send_slack: may have been posted — Slack did not confirm it', 1]);
    assert.deepEqual(await one({ slack: () => ({ throws: Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }) }) }), ['error', 'send_slack: may have been posted — Slack did not confirm it', 0], 'a timeout');
    assert.deepEqual(await one({ settingsRows: 'throw' }), ['error', "send_slack: not posted — the workspace's Slack settings could not be read", 0], 'a failed read is never "not connected"');
    assert.deepEqual(await one({ settingsRows: SLACK_ROW({ webhookUrl: 'https://not-slack.test/x', enabled: true }) }), ['error', 'send_slack: not posted — the saved Slack address is not a Slack webhook', 0], 'nothing sent to it');
    assert.deepEqual(await one({ settingsRows: [] }), ['skipped', 'send_slack: skipped — Slack is not connected for this workspace', 0]);
    assert.deepEqual(await one({ settingsRows: SLACK_ROW({}) }), ['skipped', 'send_slack: skipped — Slack is not connected for this workspace', 0]);
    assert.deepEqual(await one({ settingsRows: SLACK_ROW({ webhookUrl: SLACK.extra.slackConfig.webhookUrl, enabled: false }) }), ['skipped', 'send_slack: skipped — Slack is switched off for this workspace', 0]);
    const mixed = await fire({ actions: [S('boss@org.test'), POST], data: LEAD({ id: 'lead_sl2b' }), slack: () => ({ ok: false, status: 410 }) });
    assert.deepEqual([mixed.runs[0].status, mixed.runs[0].actionsExecuted], ['error', 1], 'the mail sent, the post refused: Error');
    assert.equal(mixed.runs[0].error, 'send_email: sent to the To typed · send_slack: not posted — Slack refused it (410)');
});

test('SLACK SL3 §0.344: sendSlackToOrg — its boolean as before for every caller; the ending told only to one that hands it a place', async () => {
    const { sendSlackToOrg } = await import(new URL('netlify/functions/send-slack.mjs', ROOT).href);
    const at = async (rows, answer, alertType) => {
        const rowsWas = G.rows, fetchWas = globalThis.fetch;
        G.rows = (op) => { if (op.table !== 'settings') return []; if (rows === 'throw') throw new Error('read failed'); return rows; };
        globalThis.fetch = async () => { if (answer.throws) throw answer.throws; return { ok: answer.ok, status: answer.status, text: async () => { if (answer.bodyThrows) throw new TypeError('terminated'); return 'x'; } }; };
        try {
            const said = {};
            const bare = await sendSlackToOrg('org_r', { text: 't' }, alertType);
            const told = await sendSlackToOrg('org_r', { text: 't' }, alertType, said);
            assert.equal(bare, told, 'the boolean the same, a place handed or none');
            return [told, said];
        } finally { G.rows = rowsWas; globalThis.fetch = fetchWas; }
    };
    const HOOK = SLACK.extra.slackConfig.webhookUrl;
    assert.deepEqual(await at([SLACK], { ok: true, status: 200 }), [true, { outcome: 'sent', why: null, status: null }]);
    assert.deepEqual(await at([SLACK], { ok: false, status: 404 }), [false, { outcome: 'refused', why: null, status: 404 }]);
    assert.deepEqual(await at([SLACK], { ok: false, status: 500 }), [false, { outcome: 'unknown', why: null, status: 500 }]);
    assert.deepEqual(await at([SLACK], { ok: false, status: 404, bodyThrows: true }), [false, { outcome: 'refused', why: null, status: 404 }], 'a refusal whose body cannot be read is still a refusal (review)');
    assert.deepEqual(await at([SLACK], { throws: new TypeError('fetch failed') }), [false, { outcome: 'unknown', why: null, status: null }]);
    assert.deepEqual(await at('throw', { ok: true, status: 200 }), [false, { outcome: 'refused', why: 'settings', status: null }]);
    assert.deepEqual(await at([], { ok: true, status: 200 }), [false, { outcome: 'off', why: null, status: null }]);
    assert.deepEqual(await at(SLACK_ROW({ webhookUrl: HOOK, enabled: false }), { ok: true, status: 200 }), [false, { outcome: 'off', why: 'disabled', status: null }]);
    assert.deepEqual(await at(SLACK_ROW({ webhookUrl: HOOK, enabled: true, alerts: { dealSilent: false } }), { ok: true, status: 200 }, 'dealSilent'), [false, { outcome: 'off', why: 'alert', status: null }], 'an alert the Admin unticked');
    assert.deepEqual(await at(SLACK_ROW({ webhookUrl: 'http://hooks.slack.com/services/T0/B0/X', enabled: true }), { ok: true, status: 200 }), [false, { outcome: 'refused', why: 'address', status: null }]);
});

test('SLACK SL4 WIRING §0.344: the engine hands its place and says the ending by the one rule; the sender\'s refusals carry how they ended', () => {
    const e = read(ENGINE);
    for (const x of [
        '            const said = {};   // how the post ended (state §0.344): a skip only when Slack is not connected or switched off',
        '            await sendSlackToOrg(orgId, slackTemplates.automation({ message, ruleName: rule.name, triggerLabel: triggerOf(triggerEvent)?.label || triggerEvent, subject: eventSubject(data), outside }), undefined, said);',
        "            if (said.outcome === 'sent') return { type: 'send_slack', status: 'ok' };",
        "            if (said.outcome === 'off') return { type: 'send_slack', status: 'skipped', reason: slackRunWords(said) };",
        '            throw saidError(slackRunWords(said));',
    ]) assert.equal(count(e, x), 1, x);
    assert.equal(count(e, "'Slack is not connected for this workspace'"), 0, 'REGRESSION: every failure said as "not connected"');
    const s = read('netlify/functions/send-slack.mjs');
    for (const x of [
        'export async function sendSlackToOrg(orgId, { text, blocks }, alertType, said = null) {',
        "    if (!checked.ok) throw Object.assign(new Error('sendSlack: ' + checked.error), { notSent: true });",
        '        throw Object.assign(new Error(`Slack webhook returned ${res.status}: ${body}`), { status: res.status });',
        "import { outcomeOfSend } from '../../src/utils/sendOutcome.js';",
    ]) assert.equal(count(s, x), 1, x);
});

test('STATUS ST6 WIRING §0.344: the engine writes the one rule\'s status, the screen reads it by the one rule, in its words', () => {
    const e = read(ENGINE);
    for (const x of [
        '    mailAddressCheck, mailRunWords, runPart, runStatusOf, slackRunWords, TIME_RAN_OUT_WORDS, EVENT_TIME_RAN_OUT_WORDS,\n',   // moved pin (§0.348): the words of an action the hour's time left out
        "                        if (result?.status === 'skipped') { skipped++; notes.push(`${result.type}: skipped — ${result.reason}`); }",
        "                        if (result?.status === 'error')   { failed = true; notes.push(`${result.type}: ${result.reason}`); }",
        '            const status = runStatusOf({ failed, done: actionsExecuted, skipped });',
    ]) assert.equal(count(e, x), 1, x);
    assert.equal(count(e, 'failed = true;'), 3, 'an action\'s error, an action\'s throw, the rule\'s throw');
    assert.equal(count(e, "let status = 'success';"), 0, 'REGRESSION: success unless something threw');
    assert.equal(count(e, "status = 'error';"), 0);
    const ui = read('src/Tabs/settings/integrations/AutomationsDetail.jsx');
    assert.ok(ui.includes("background: ({ success: T.ok, partial: T.warn, skipped: T.inkMuted })[runStatusShown(run)] || T.danger }}/>"), 'the dot by the rule: grey for Skipped');
    assert.ok(ui.includes("<div style={{ fontSize:12.5, fontWeight:600, color:T.ink }}>{runStatusWords(runStatusShown(run))}</div>"), 'the words by the rule');
    assert.ok(!ui.includes('{run.status}</div>'), 'REGRESSION: the stored word drawn as stored');
    assert.ok(!ui.includes("run.status==='success'?T.ok"));
});

test('this file runs in the harness — in SUITES', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/rule-mail.test.mjs'), 'SUITES runs this file');
});
