// tests/slack-verbatim.test.mjs
//
// What the server posts to Slack is read by Slack as written (state §0.330; guide §18b162; OPEN_ITEMS "Left by §0.329"
// (c)). §0.329 escaped every value, so a typed "<!channel>" or "<https://x|Click>" is text — but no mrkdwn text object
// set `verbatim`, and Slack's default (false) still turns a bare URL into a link and parses some plain mentions: a web-form
// visitor's "https://evil.test" was a link in the org's channel. Jeff, 4 Dec: "3", then, after the map of every post (no
// post carries a deal note; a visitor's words reach deal alerts through a Convert and task alerts through a rule-made
// task, with no origin stored), "All but rule messages", "Yes, verbatim the whole post", "Keep their name in it", "No,
// docs and unit tests"; and, its review finding a rep's Convert of a web-form lead posted with Slack's parsing, "Verbatim it".
//   RULE      slackVerbatim marks every mrkdwn text object verbatim: true unless it says false; nothing else touched
//   SENDER    every post as sent — every template, the report, the rule post — every mrkdwn object verbatim; plain_text
//             left alone; the preview (a string verbatim cannot reach) keeps the visitor's name, escaped
//   RULE POST an automation rule's message section keeps Slack's parsing (the Admin's own links) on an event of the org's
//             own (`outside: false` — a member's act, or the hourly job on the org's records), and is verbatim on an
//             event from outside the org — or on a call that says neither; its context line is never an exception
//   WEB FORM  a web-form lead is known by its id (`lead_web_`, the form's mark, kept by every save): fromWebForm
//   THREAD    dispatchAutomations hands `outside` to the rule's post — run, with the database and Slack faked
//   WIRING    only the rule and the rule post name `verbatim`; every importer and call of dispatchAutomations named, each
//             call's kind read (the web form's { outside: true }, a Convert's { outside: fromWebForm(lead) }, the org's
//             own events none); inside the engine, one executeAction handing `outside` and the post taking it; in SUITES
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import { ROOT } from './gates/engine.mjs';   // its import hooks fake the database, so the senders load as they run

const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const filesUnder = (dir) => readdirSync(new URL(dir, ROOT), { recursive: true })
    .map((f) => `${dir}/${String(f).split('\\').join('/')}`)
    .filter((f) => /\.(m?js|jsx)$/.test(f) && !f.includes('node_modules'));
const HOOK = 'https://hooks.slack.com/services/T000/B000/XXXX';

// What a stranger types to make a link or a mention: a bare URL, a plain mention, a channel.
const TYPED = 'see https://evil.test @here #general';
const typed = (over = {}) => new Proxy({}, {
    get: (_, k) => (typeof k !== 'string' ? undefined : Object.prototype.hasOwnProperty.call(over, k) ? over[k] : TYPED),
});
const LISTS = { bulkStageMoved: () => ({ byStage: [typed(), typed()] }) };
const dataFor = (name) => typed(LISTS[name] ? LISTS[name]() : {});

// Every text object of a post's blocks, with where it stands.
const textObjects = (blocks) => {
    const out = [];
    const walk = (n, at) => {
        if (Array.isArray(n)) { n.forEach((x, i) => walk(x, `${at}[${i}]`)); return; }
        if (!n || typeof n !== 'object') return;
        if (n.type === 'mrkdwn' || n.type === 'plain_text') out.push([at, n]);
        for (const [k, v] of Object.entries(n)) if (v && typeof v === 'object') walk(v, `${at}.${k}`);
    };
    walk(blocks, 'blocks');
    return out;
};

// What reaches Slack: sendSlack run with Slack stubbed.
const sendAll = async (posts) => {
    const { sendSlack } = await import(new URL('netlify/functions/send-slack.mjs', ROOT).href);
    const sent = [];
    const fetchWas = globalThis.fetch;
    globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, text: async () => 'ok' }; };
    try { for (const [, msg] of posts) await sendSlack({ webhookUrl: HOOK, ...msg }); } finally { globalThis.fetch = fetchWas; }
    assert.equal(sent.length, posts.length);
    return sent;
};

// ── RULE ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('RULE: slackVerbatim marks every mrkdwn text object verbatim: true unless it says false; plain_text, the rest and the caller\'s blocks untouched', async () => {
    const { slackVerbatim } = await import(new URL('src/utils/escapeMarkup.js', ROOT).href);
    const blocks = [
        { type: 'section', text: { type: 'mrkdwn', text: 'a' }, fields: [{ type: 'mrkdwn', text: 'f' }, { type: 'plain_text', text: 'p' }] },
        { type: 'context', elements: [{ type: 'mrkdwn', text: 'c', verbatim: false }, { type: 'image', image_url: 'https://i.test/x.png', alt_text: 'x' }] },
        { type: 'section', text: { type: 'mrkdwn', text: 's', verbatim: 'false' } },
        { type: 'section', text: { type: 'mrkdwn', text: 'n', verbatim: null } },
        { type: 'section', text: { type: 'mrkdwn', text: 't', verbatim: true } },
        { type: 'header', text: { type: 'plain_text', text: 'h', emoji: true } },
        { type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: 'Go' }, url: 'https://app.test', action_id: 'go' }] },
    ];
    const before = structuredClone(blocks);
    const out = slackVerbatim(blocks);
    assert.deepEqual(blocks, before, 'the caller\'s blocks are not changed');
    assert.equal(out[0].text.verbatim, true, 'a section\'s text');
    assert.equal(out[0].fields[0].verbatim, true, 'a field');
    assert.ok(!('verbatim' in out[0].fields[1]), 'a plain_text field: not parsed, nothing to say');
    assert.equal(out[1].elements[0].verbatim, false, 'false, said as false, is kept');
    assert.deepEqual(out[1].elements[1], before[1].elements[1], 'an image as given');
    assert.equal(out[2].text.verbatim, true, "'false' as a string is no false");
    assert.equal(out[3].text.verbatim, true, 'null is no false');
    assert.equal(out[4].text.verbatim, true);
    assert.deepEqual(out[5], before[5], 'a header as given');
    assert.deepEqual(out[6], before[6], 'a button as given');
    assert.deepEqual({ ...out[0].text, verbatim: undefined }, { ...before[0].text, verbatim: undefined }, 'its text as given');
    assert.equal(slackVerbatim(undefined), undefined);
    assert.deepEqual(slackVerbatim([]), []);
});

// ── SENDER ────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('SENDER: every post as sent — every template, the report and the rule post — every mrkdwn text object verbatim; plain_text left alone; a member rule\'s message alone keeps Slack\'s parsing', async () => {
    const { slackTemplates } = await import(new URL('netlify/functions/send-slack.mjs', ROOT).href);
    const { slackBlocksForReport } = await import(new URL('src/utils/reportDelivery.js', ROOT).href);
    const { automationSlackMessage } = await import(new URL('src/utils/automationEvents.js', ROOT).href);
    const names = Object.keys(slackTemplates);
    assert.ok(names.length >= 12, `the templates read: ${names.length}`);   // 13 -> 12, §0.428: the digest nothing sent is gone
    const table = { header: ['Rep'], body: [[TYPED]], totals: null, count: 1, more: 0 };
    const posts = [
        ...names.map((n) => [n, slackTemplates[n](dataFor(n))]),
        ['report', slackBlocksForReport({ name: TYPED, source: 'Activities', period: 'all', ownerName: TYPED, table, url: 'https://app.test/r' })],
        ['rule from outside', automationSlackMessage({ message: TYPED, ruleName: 'r', triggerLabel: 't', subject: TYPED, appUrl: 'https://app.test', outside: true })],
        ['rule from a member', automationSlackMessage({ message: TYPED, ruleName: 'r', triggerLabel: 't', subject: TYPED, appUrl: 'https://app.test', outside: false })],
    ];
    const handed = structuredClone(posts);
    const sent = await sendAll(posts);
    assert.deepEqual(posts, handed, 'the blocks handed to the sender are not changed');
    let marked = 0;
    sent.forEach((msg, i) => {
        const [label] = posts[i];
        for (const [at, o] of textObjects(msg.blocks)) {
            if (o.type === 'plain_text') { assert.ok(!('verbatim' in o), `${label} ${at}: plain_text carries verbatim`); continue; }
            const exception = label === 'rule from a member' && at === 'blocks[0].text';
            assert.equal(o.verbatim, !exception, `${label} ${at}: verbatim ${o.verbatim}`);
            marked += 1;
        }
    });
    assert.ok(marked >= 29, `mrkdwn objects marked: ${marked} — the check reads the posts`);
    // The preview is a string: verbatim cannot reach it. Jeff, 4 Dec: "Keep their name in it" — escaped, as §0.329 left it.
    const lead = sent[names.indexOf('webLead')];
    assert.ok(lead.text.includes(TYPED), `the web lead's preview keeps the visitor's name: ${lead.text}`);
    // A post with no blocks sends none.
    const bare = await sendAll([['bare', { text: 'hi' }]]);
    assert.deepEqual(bare[0], { text: 'hi' });
});

// ── RULE POST ─────────────────────────────────────────────────────────────────────────────────────────────────────────
test("RULE POST: a rule's message keeps Slack's parsing on an event of the org's own (the Admin's own links), verbatim on an event from outside the org or a call that says neither; the context line is never the exception", async () => {
    const { automationSlackMessage } = await import(new URL('src/utils/automationEvents.js', ROOT).href);
    const args = { message: 'Docs: https://wiki.test/onboarding', ruleName: 'r', triggerLabel: 't', subject: 's', appUrl: 'https://app.test' };
    const member = automationSlackMessage({ ...args, outside: false });
    assert.equal(member.blocks[0].text.verbatim, false, "the org's own event: the Admin's bare URL stays a link");
    const outside = automationSlackMessage({ ...args, outside: true });
    assert.equal(outside.blocks[0].text.verbatim, true, 'a web-form lead: the whole message verbatim, the Admin\'s words too');
    const silent = automationSlackMessage(args);
    assert.equal(silent.blocks[0].text.verbatim, true, 'a call that says neither is verbatim — one that forgets is never less');
    for (const m of [member, outside, silent]) {
        assert.ok(!('verbatim' in m.blocks[1].elements[0]), 'the context line says nothing: the sender makes it verbatim');
        assert.equal(m.text, m.blocks[0].text.text, 'the preview is the section, as before');
    }
    for (const v of [0, '', null, 'false']) assert.equal(automationSlackMessage({ ...args, outside: v }).blocks[0].text.verbatim, true, `outside: ${JSON.stringify(v)} is no false`);
    assert.equal(automationSlackMessage().blocks[0].text.verbatim, true, 'no arguments: verbatim');
});

// ── WEB FORM ──────────────────────────────────────────────────────────────────────────────────────────────────────────
test("WEB FORM: a web-form lead is known by its id — the form's mark, the one a member's save keeps; the form makes every one with it", async () => {
    const { WEB_LEAD_ID, fromWebForm } = await import(new URL('src/utils/webToLead.js', ROOT).href);
    assert.equal(WEB_LEAD_ID, 'lead_web_');
    assert.equal(fromWebForm({ id: 'lead_web_0b6f-1' }), true);
    for (const lead of [{ id: 'lead_123' }, { id: 'x_lead_web_1' }, { id: 'LEAD_WEB_1' }, { id: 7 }, {}, null, undefined, { id: null }]) {
        assert.equal(fromWebForm(lead), false, JSON.stringify(lead));
    }
    const intake = read('netlify/functions/lead-intake.mjs');
    assert.equal(['        const id = clean.ok ? webLeadId(org.orgId, key, clean.lead) : null;', '            id,\n            ...clean.lead,'].map((t) => intake.split(t).length).join(), '2,2', 'the form makes every lead it saves with the mark');
    assert.ok(!/'lead_web_'/.test(intake), 'the mark written once, in webToLead.js');
});

// ── THREAD ────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('THREAD: dispatchAutomations hands `outside` to the rule\'s post — what reaches Slack, run with the database and Slack faked', async () => {
    const G = globalThis.__gates;
    const { dispatchAutomations } = await import(new URL('netlify/functions/dispatch-automations.mjs', ROOT).href);
    const rule = { id: 'auto_v1', orgId: 'org_v', name: 'Web lead → Slack', triggerEvent: 'lead.created', active: true, conditions: [], actions: [{ type: 'send_slack', params: { message: 'New: {{first_name}} https://wiki.test/leads' } }], runCount: 0 };
    const rowsWas = G.rows;
    G.rows = { automations: [rule], settings: [{ orgId: 'org_v', extra: { slackConfig: { webhookUrl: HOOK, enabled: true } } }] };
    const sent = [];
    const fetchWas = globalThis.fetch;
    globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, text: async () => 'ok' }; };
    try {
        await dispatchAutomations('org_v', 'lead.created', { id: 'lead_1', first_name: TYPED }, { outside: true });
        await dispatchAutomations('org_v', 'lead.created', { id: 'lead_2', first_name: 'Ann' });
    } finally { globalThis.fetch = fetchWas; G.rows = rowsWas; }
    assert.equal(sent.length, 2, `two posts reached Slack: ${sent.length}`);
    assert.ok(sent[0].blocks[0].text.text.includes(TYPED), 'the visitor\'s name in the message');
    assert.equal(sent[0].blocks[0].text.verbatim, true, 'the web form\'s event: the message verbatim');
    assert.equal(sent[1].blocks[0].text.verbatim, false, 'a member\'s event: the Admin\'s link a link');
    for (const s of sent) assert.equal(s.blocks[1].elements[0].verbatim, true, 'the context line verbatim either way');
});

// ── WIRING ────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Who names `verbatim` — as a key, a member or a string — under src/ and netlify/: the rule and the rule post alone. A
// template saying `verbatim: false` would hand a stranger's words back to Slack's parsing.
const VERBATIM_NAMED = {
    'src/utils/escapeMarkup.js': [2, 'slackVerbatim, the rule: what a text object says, and the mark'],
    'src/utils/automationEvents.js': [1, "automationSlackMessage: a rule's message section, false only on an event of the org's own"],
};
// Every importer of dispatchAutomations, and each of its calls in the order they stand: an event of the org's own — a
// member's act, or the hourly job on the org's records — passes nothing ('own'); the web form's passes { outside: true }
// ('outside'); a rep's Convert passes { outside: fromWebForm(lead) } ('webLead') — Jeff, 4 Dec: "Yes, verbatim the
// whole post", "Verbatim it".
const DISPATCHERS = {
    'netlify/functions/lead-intake.mjs': [['outside'], 'the public web form: a stranger typed every field of the lead'],
    'netlify/functions/leads.mjs': [['own', 'webLead'], "a member's lead create; a rep's Convert — of a web-form lead, verbatim"],
    'netlify/functions/opportunities.mjs': [['own', 'own'], "a member's deal create and save"],
    'netlify/functions/pipeline-alerts.mjs': [['own, timed', 'own, timed', 'own, timed', 'own, timed', 'own, timed', 'own, timed'], "the hourly job, on the org's own deals and tasks — each call its time alone (§0.348)"],
    'netlify/functions/tasks.mjs': [['own'], "a member's task complete"],
};
const ENGINE = 'netlify/functions/dispatch-automations.mjs';
const IMPORT_CALL = /\bimport\s*\(/;   // a file that may import() anything is parsed, spaced or not
const astOf = (src) => parse(src, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true });
const walkWithParent = (node, visit, parent = null, key = null) => {
    if (Array.isArray(node)) { node.forEach((n) => walkWithParent(n, visit, parent, key)); return; }
    if (!node || typeof node.type !== 'string') return;
    visit(node, parent, key);
    for (const [k, v] of Object.entries(node)) if (k !== 'loc' && v && typeof v === 'object') walkWithParent(v, visit, node, k);
};
const verbatimUses = (src) => {
    let n = 0;
    walkWithParent(astOf(src), (node) => {
        if (node.type === 'Identifier' && node.name === 'verbatim') n += 1;
        else if ((node.type === 'StringLiteral' && node.value === 'verbatim')) n += 1;
        else if (node.type === 'TemplateLiteral' && node.quasis.some((q) => q.value.cooked?.includes('verbatim'))) n += 1;
    });
    return n;
};
const isEngine = (v) => typeof v === 'string' && /(^|\/)dispatch-automations(\.mjs)?$/.test(v);
// Every way a file reaches the dispatcher: its one import by its own name, and calls of that name. Anything else — an
// import renamed or by namespace, a re-export, an import() of any module not named as a string, its name as a string, a
// read other than as a callee, a binding of its own of that name — is a stray: named here or refused.
const dispatchUses = (src) => {
    const calls = [];
    const strays = [];
    let imports = 0;
    walkWithParent(astOf(src), (node, parent, key) => {
        if (node.type === 'ImportDeclaration' && isEngine(node.source.value)) {
            imports += 1;
            const [s, ...more] = node.specifiers;
            if (more.length || s?.type !== 'ImportSpecifier' || s.imported.name !== 'dispatchAutomations' || s.local.name !== 'dispatchAutomations') strays.push('an import other than { dispatchAutomations }');
            return;
        }
        if ((node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') && node.source && isEngine(node.source.value)) { strays.push('a re-export'); return; }
        if (node.type === 'ImportExpression' || (node.type === 'CallExpression' && node.callee.type === 'Import')) {
            const s = node.source || node.arguments?.[0];
            if (s?.type !== 'StringLiteral' || isEngine(s.value)) strays.push('import() of the engine, or of a name not written');
            return;
        }
        if (node.type === 'StringLiteral' && node.value === 'dispatchAutomations') { strays.push('its name as a string'); return; }
        if (node.type !== 'Identifier' || node.name !== 'dispatchAutomations') return;
        if (parent?.type === 'CallExpression' && key === 'callee') { calls.push(parent); return; }
        if (parent?.type === 'ImportSpecifier') return;   // judged at its declaration
        strays.push('read other than as a callee');
    });
    return { calls, strays, imports };
};
// What a call says of its event.
const kindOf = (c) => {
    if (c.arguments.some((a) => a.type === 'SpreadElement')) return 'spread';
    if (c.arguments.length === 3) return 'own';
    const a = c.arguments[3];
    // Since §0.348 the hourly alert job names its time and nothing else — its keys exactly deadline and clock, no outside:
    // an event of the org's own. Any other key beside them, outside among them, is unknown.
    const keys = a?.type === 'ObjectExpression' && a.properties.every((p) => p.type === 'ObjectProperty' && !p.computed && p.key.type === 'Identifier') ? a.properties.map((p) => p.key.name).sort().join() : null;
    // Since §0.421 it hands the rules it read in the org's turn too, and no other list under that name.
    const rules = keys === 'clock,deadline,rules' ? a.properties.find((p) => p.key.name === 'rules').value : null;
    const handed = rules?.type === 'MemberExpression' && !rules.computed && rules.object.name === 'run' && rules.property.name === 'orgRules';
    if (c.arguments.length === 4 && (keys === 'clock,deadline' || handed)) return 'own, timed';
    if (c.arguments.length !== 4 || a?.type !== 'ObjectExpression' || a.properties.length !== 1) return 'unknown';
    const p = a.properties[0];
    if (p.type !== 'ObjectProperty' || p.computed || p.key.type !== 'Identifier' || p.key.name !== 'outside') return 'unknown';
    if (p.value.type === 'BooleanLiteral' && p.value.value === true) return 'outside';
    const v = p.value;
    if (v.type === 'CallExpression' && v.callee.type === 'Identifier' && v.callee.name === 'fromWebForm' && v.arguments.length === 1 && v.arguments[0].type === 'Identifier') return 'webLead';
    return 'unknown';
};
// A Convert's call asks fromWebForm of the lead it dispatches — fromWebForm webToLead.js's, imported by its own name, no
// other binding of that name in the file.
const webLeadHeld = (src, call) => {
    const rec = call.arguments[2];
    const asked = call.arguments[3].properties[0].value.arguments[0].name;
    if (rec?.type !== 'CallExpression' || rec.callee.type !== 'Identifier' || rec.callee.name !== 'leadEventData' || rec.arguments[0]?.type !== 'Identifier' || rec.arguments[0].name !== asked) return 'the lead asked is not the lead dispatched';
    let imported = 0;
    let other = 0;
    walkWithParent(astOf(src), (node, parent, key) => {
        if (node.type === 'ImportDeclaration' && /(^|\/)src\/utils\/webToLead\.js$/.test(node.source.value)) {
            for (const s of node.specifiers) if (s.local?.name === 'fromWebForm' && s.type === 'ImportSpecifier' && s.imported.name === 'fromWebForm') imported += 1;
            return;
        }
        if (node.type !== 'Identifier' || node.name !== 'fromWebForm') return;
        if (parent?.type === 'ImportSpecifier') return;
        if (parent?.type === 'CallExpression' && key === 'callee') return;
        other += 1;   // a declaration, a parameter, an alias or a read of its own
    });
    return imported === 1 && other === 0 ? null : `fromWebForm imported ${imported} time(s) from webToLead.js, ${other} other binding(s) or read(s)`;
};

test("WIRING: only the rule and the rule post name `verbatim`; every importer and call of dispatchAutomations named, each call's kind as named", () => {
    const files = [...filesUnder('src'), ...filesUnder('netlify/functions')];
    assert.ok(files.length >= 388, `files read: ${files.length} — a floor at its count (273 under src, 115 under netlify/functions, 4 Dec)`);
    const seen = {};
    const found = {};
    for (const f of files) {
        const src = read(f);
        if (src.includes('verbatim')) { const n = verbatimUses(src); if (n) seen[f] = n; }
        if (f === ENGINE || !(src.includes('dispatchAutomations') || src.includes('dispatch-automations') || IMPORT_CALL.test(src))) continue;
        const { calls, strays, imports } = dispatchUses(src);
        assert.deepEqual(strays, [], `${f}: the dispatcher reached another way — name it`);
        if (imports || calls.length) found[f] = calls.map(kindOf);
        for (const c of calls) if (kindOf(c) === 'webLead') assert.equal(webLeadHeld(src, c), null, `${f}: a Convert's call`);
    }
    assert.deepEqual(seen, Object.fromEntries(Object.entries(VERBATIM_NAMED).map(([f, [n]]) => [f, n])), 'a file names verbatim that is not named here');
    assert.deepEqual(found, Object.fromEntries(Object.entries(DISPATCHERS).map(([f, [kinds]]) => [f, kinds])), 'a dispatcher or a call not as named here');
});

// Inside the engine: a read of itself (a dispatch it made would say nothing of its event), of executeAction other than
// by a call, of slackTemplates other than as `slackTemplates.<name>`, or of the builder past the sender, is `self`; the
// calls of executeAction and of slackTemplates.automation are listed.
const engineUses = (src) => {
    let self = 0;
    const exec = [];
    const posts = [];
    const declared = (parent, key) => parent?.type === 'VariableDeclarator' && key === 'id';
    const called = new Map();   // a callee member to its call: a call is visited before its callee
    walkWithParent(astOf(src), (node, parent, key) => {
        if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression') called.set(node.callee, node);
        if (node.type === 'ImportDeclaration') {
            for (const s of node.specifiers) if (['automationSlackMessage', 'dispatchAutomations', 'executeAction'].includes(s.imported?.name ?? s.local?.name)) self += 1;
            return;
        }
        if (node.type === 'Identifier' && node.name === 'dispatchAutomations' && !declared(parent, key)) self += 1;
        if (node.type === 'StringLiteral' && ['dispatchAutomations', 'automationSlackMessage'].includes(node.value)) self += 1;
        if (node.type === 'Identifier' && node.name === 'automationSlackMessage' && parent?.type !== 'ImportSpecifier') self += 1;
        if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'executeAction') exec.push(node);
        if (node.type === 'Identifier' && node.name === 'executeAction' && !declared(parent, key) && !(parent?.type === 'CallExpression' && key === 'callee')) self += 1;
        if (node.type === 'Identifier' && node.name === 'slackTemplates') {
            if (parent?.type === 'ImportSpecifier') return;
            if (!(parent?.type === 'MemberExpression' && key === 'object' && !parent.computed)) { self += 1; return; }
            if (parent.property.name !== 'automation') return;
            if (called.has(parent)) posts.push(called.get(parent)); else self += 1;   // the rule post: the callee of a call, nothing else
        }
    });
    return { self, exec, posts };
};

test("WIRING: inside the engine — it never dispatches again, its one executeAction hands `outside`, the rule post takes it", () => {
    const src = read(ENGINE);
    const { self, exec, posts } = engineUses(src);
    assert.equal(self, 0, 'the engine reads itself, executeAction or the rule post other than by one call — an event it made would lose its outside');
    assert.equal(exec.length, 1, `executeAction calls: ${exec.length}`);
    assert.equal(exec[0].arguments.length, 6);   // moved pin (§0.358): every run has a time, so none is named
    assert.ok(exec[0].arguments[5].type === 'Identifier' && exec[0].arguments[5].name === 'outside', 'its sixth argument is the dispatch\'s outside');
    assert.equal(posts.length, 1, `rule posts: ${posts.length}`);
    const props = posts[0].arguments[0].properties;
    assert.ok(props.every((p) => p.type === 'ObjectProperty' && !p.computed), 'no spread or computed key in the rule post');
    const o = props.filter((p) => p.key.name === 'outside');
    assert.ok(o.length === 1 && o[0].value.type === 'Identifier' && o[0].value.name === 'outside', 'the rule post takes the action\'s outside');
    assert.ok(src.includes('const executeAction = async (action, orgId, triggerEvent, data, rule = {}, outside = false) => {'), 'the action takes it, false when not handed');
    assert.ok(src.includes('        const outside = !!(opts && opts.outside);   // an event from outside the org (state §0.330)'), 'the dispatch reads it');
});

test('WIRING: this file runs in the harness — in SUITES', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/slack-verbatim.test.mjs'), 'SUITES runs this file');
});

test('WIRING: the wiring itself — what it counts, on made-up sources', () => {
    assert.equal(verbatimUses("const a = { type: 'mrkdwn', verbatim: false }; a.verbatim = 1; b['verbatim']; `x verbatim`;"), 4);
    assert.equal(verbatimUses('// verbatim in a comment\nconst x = 1;'), 0);
    const one = dispatchUses("import { dispatchAutomations } from './dispatch-automations.mjs'; dispatchAutomations(o, 'e', d, { outside: true }); const f = dispatchAutomations;");
    assert.equal(one.calls.length, 1);
    assert.equal(one.imports, 1);
    assert.deepEqual(one.strays, ['read other than as a callee'], 'an alias is a stray read');
    assert.equal(kindOf(one.calls[0]), 'outside');
    for (const [label, bad] of [
        ['renamed', "import { dispatchAutomations as fire } from './dispatch-automations.mjs'; fire(o, 'e', d);"],
        ['namespace', "import * as D from './dispatch-automations.mjs'; D.dispatchAutomations(o, 'e', d);"],
        ['re-export', "export { dispatchAutomations } from './dispatch-automations.mjs';"],
        ['import()', "const m = await import('./dispatch-automations.mjs');"],
        ['import() of a name', 'const m = await import(path);'],
        ['a string', "const m = mod['dispatchAutomations'];"],
        ['its own', 'function dispatchAutomations() {} dispatchAutomations(o, "e", d);'],
        ['a second specifier', "import { dispatchAutomations, dispatchAutomations as fire } from './dispatch-automations.mjs'; fire(o, 'e', d);"],
        ['a default import', "import dispatchAutomations from './dispatch-automations.mjs'; dispatchAutomations(o, 'e', d);"],
        ['export *', "export * from './dispatch-automations.mjs';"],
        ['import () spaced', 'const m = await import (p);'],
    ]) assert.ok(dispatchUses(bad).strays.length >= 1, label);
    assert.ok(IMPORT_CALL.test('const m = await import (p);') && IMPORT_CALL.test('import(p)') && !IMPORT_CALL.test("import { x } from 'y';"), 'the file prefilter reads a spaced import()');
    // The engine scan, on made-up engines: each way past the one rule-post call, or a dispatch of its own, is counted.
    const head = "import { sendSlackToOrg, slackTemplates } from './send-slack.mjs';\nconst executeAction = async (a, o, t, d, rule = {}, outside = false) => { await sendSlackToOrg(o, slackTemplates.automation({ message: 'm', outside })); };\n";
    const good = engineUses(`${head}export const dispatchAutomations = async (o, t, d, opts) => { const outside = !!(opts && opts.outside); await executeAction(1, o, t, d, {}, outside); };`);
    assert.deepEqual([good.self, good.exec.length, good.posts.length], [0, 1, 1], 'a clean engine');
    for (const [label, body] of [
        ['a dispatch of its own', "export const dispatchAutomations = async (o, t, d) => { await dispatchAutomations(o, 'x', d); };"],
        ['executeAction aliased', 'const run = executeAction; run(1);'],
        ['the post by a computed key', "slackTemplates['automation']({ message: 'm' });"],
        ['the post by a key not written', 'slackTemplates[k]({ message: "m" });'],
        ['the post destructured', 'const { automation } = slackTemplates; automation({ message: "m" });'],
        ['the post read, not called', 'const p = slackTemplates.automation;'],
        ['the builder imported', "import { automationSlackMessage } from '../../src/utils/automationEvents.js';"],
        ['the builder called', "automationSlackMessage({ message: 'm' });"],
        ['its name as a string', "const n = 'dispatchAutomations';"],
    ]) assert.ok(engineUses(head + body).self >= 1, label);
    assert.equal(dispatchUses("const x = await import('./other.mjs');").strays.length, 0, 'an import() named as a string, not the engine');
    const k = (s) => kindOf(dispatchUses(s).calls[0]);
    assert.equal(k("dispatchAutomations(o, 'e', d)"), 'own');
    assert.equal(k("dispatchAutomations(o, 'e', leadEventData(l), { outside: fromWebForm(l) })"), 'webLead');
    for (const bad of ["dispatchAutomations(o, 'e', d, { outside: 1 })", "dispatchAutomations(o, 'e', d, { outside: true, x: 1 })", "dispatchAutomations(o, 'e', d, opts)", "dispatchAutomations(o, 'e', d, { outside: isWeb(l) })", "dispatchAutomations(o, 'e', d, { ['outside']: true })", "dispatchAutomations(...a)"]) {
        assert.ok(!['own', 'outside', 'webLead', 'own, timed'].includes(k(bad)), bad);
    }
    // §0.348: a time alone, its two keys either way about, is the org's own; outside, or any other key, beside them is not.
    assert.equal(k("dispatchAutomations(o, 'e', d, { deadline: t, clock: c })"), 'own, timed');
    assert.equal(k("dispatchAutomations(o, 'e', d, { clock: c, deadline: t })"), 'own, timed');
    assert.equal(k("dispatchAutomations(o, 'e', d, { deadline: t, clock: c, rules: run.orgRules })"), 'own, timed');
    for (const bad of ['mine', 'it.orgRules', 'run.rules', "run['orgRules']", 'other.run.orgRules']) assert.equal(k(`dispatchAutomations(o, 'e', d, { deadline: t, clock: c, rules: ${bad} })`), 'unknown', bad);
    for (const bad of ["dispatchAutomations(o, 'e', d, { deadline: t, clock: c, outside: true })", "dispatchAutomations(o, 'e', d, { deadline: t, clock: c, x: 1 })", "dispatchAutomations(o, 'e', d, { deadline: t })",
        "dispatchAutomations(o, 'e', d, { ['deadline']: t, clock: c })", "dispatchAutomations(o, 'e', d, { deadline: t, ...more })", "dispatchAutomations(o, 'e', d, { deadline: t, clock: c }, x)"]) {
        assert.ok(!['own', 'outside', 'webLead', 'own, timed'].includes(k(bad)), bad);
    }
    const conv = (body) => { const s = `import { fromWebForm } from '../../src/utils/webToLead.js';\n${body}`; return webLeadHeld(s, dispatchUses(s).calls[0]); };
    assert.equal(conv("dispatchAutomations(o, 'e', leadEventData(u), { outside: fromWebForm(u) });"), null);
    assert.notEqual(conv("dispatchAutomations(o, 'e', leadEventData(u), { outside: fromWebForm(v) });"), null, 'another lead asked');
    assert.notEqual(conv("const fromWebForm = () => true; dispatchAutomations(o, 'e', leadEventData(u), { outside: fromWebForm(u) });"), null, 'a binding of its own');
    assert.notEqual(webLeadHeld("dispatchAutomations(o, 'e', leadEventData(u), { outside: fromWebForm(u) });", dispatchUses("dispatchAutomations(o, 'e', leadEventData(u), { outside: fromWebForm(u) });").calls[0]), null, 'not imported');
});
