// tests/markup-escapes.test.mjs
//
// Text the server writes into markup another client reads is escaped for that markup, by one module (state §0.329;
// guide §18b161; OPEN_ITEMS "Left by §0.328" (i)). Until §0.329 every member email but the quote approvals and the
// report delivery put names, deal and account names, stages, task titles and a team note's text into their HTML raw —
// a member named "<img src=x>" was an image in another member's inbox, a note's "<a href=…>" a link the sender drew,
// and layout() wrote every subject into <title> raw; the win-chance mail and the Monday digests likewise. Every Slack
// post but the automation rule's put the same fields into mrkdwn raw — "<!channel>" in a deal name pinged the channel,
// "<https://x|Click here>" in a web-form visitor's message (a stranger's words) drew a link in the org's Slack. Six
// copies of the escape lived in six files.
//   ONE      src/utils/escapeMarkup.js holds the escapes; no other file under src/ or netlify/ writes an entity as a string
//   RULE     escapeHtml, escapeHtmlLines, escapeMrkdwn, cutMrkdwn, fitSlackBlocks and fitSlackText, run
//   EMAIL    every emailTemplates.* rendered with every field a tag: none reaches the HTML raw or escaped in part, <title>
//            included; the subject (a header, read as text) stays as typed
//   SLACK    every slackTemplates.*, the report post and the rule post rendered likewise: no field reaches a mrkdwn text or
//            a top-level text raw; plain_text (a header, a button) is not parsed and is left as typed; every post fits
//            Slack's limits as sent (sendSlack fits it, every string made whole), each builder that cuts cutting after
//            its escape
//   WIRING   every Slack post the server sends is built by a template the SLACK tests run, and every mail's HTML by an
//            emailTemplates.* call or a piece SCAN holds — each found by what its callee is bound to — or named with why
//   SCAN     every template literal, '+' chain, '+=', replace, concat or join under netlify/functions and src/utils that
//            writes HTML (a tag in its own text, a dynamic tag, or a piece of markup it splices) interpolates only what
//            is held: an escape, by what its name is bound to; a literal; a name resolved to its own binding and held by
//            what builds it (its const, every assignment, a local function's every return, a parameter's every call —
//            its function used nowhere but as a callee); or a name NAMED here with why and how often it is read. The
//            inline mails (the digests, the win-chance mail, the quote email) are held by SCAN — none is rendered here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parse } from '@babel/parser';
import { ROOT } from './gates/engine.mjs';   // its import hooks fake the database, so the mailers load as they run

const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const filesUnder = (dir, ext) => readdirSync(new URL(dir, ROOT), { recursive: true })
    .map((f) => `${dir}/${String(f).split('\\').join('/')}`)
    .filter((f) => ext.test(f) && !f.includes('node_modules'));

// A field a member, a customer or a stranger typed: every markup character, and a tag the check looks for.
const POISON = (k) => `"'&<x-p>${String(k).slice(0, 12)}`;
const RAW = '<x-p';
const WHOLE = '&quot;&#39;&amp;&lt;x-p&gt;';   // the poison escaped whole: its quotes too
const poisoned = (over = {}, value = POISON) => new Proxy({}, {
    get: (_, k) => (typeof k !== 'string' ? undefined : Object.prototype.hasOwnProperty.call(over, k) ? over[k] : value(k)),
});
// The fields a template reads as a list, and the one it takes as markup already (deliveryHtmlTable's, every cell escaped).
const LISTS = {
    reportDelivery: () => ({ tableHtml: '<table><tr><td>escaped</td></tr></table>' }),
    taskDigest: () => ({ tasks: [poisoned(), poisoned({ priority: 'High' })] }),
    overdueTaskNudge: () => ({ tasks: [poisoned(), poisoned()] }),
    weeklyManagerSummary: () => ({ topMovers: [poisoned(), poisoned()] }),
    bulkStageMoved: () => ({ byStage: [poisoned(), poisoned()] }),
    digest: () => ({ topDeals: [poisoned(), poisoned()] }),
};
const dataFor = (name) => poisoned(LISTS[name] ? LISTS[name]() : {});
const LOOSE_AMP = /&(?!(?:amp|lt|gt);)/;        // an '&' anywhere that starts no whole entity: escaped mrkdwn holds none

// ── RULE ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('RULE: escapeHtml writes the five characters as entities, nothing else; none for nothing', async () => {
    const { escapeHtml, escapeHtmlLines, escapeMrkdwn } = await import(new URL('src/utils/escapeMarkup.js', ROOT).href);
    assert.equal(escapeHtml(`<a href="x" title='y'>&amp;</a>`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;amp;&lt;/a&gt;');
    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml(undefined), '');
    assert.equal(escapeHtml(0), '0');
    assert.equal(escapeHtml(12.5), '12.5');
    assert.equal(escapeHtml('Plain — words'), 'Plain — words');
    // A typed note keeps its lines: escaped first, then each line break a <br> — never the other way (guide §12b4).
    assert.equal(escapeHtmlLines('one <b>\r\ntwo\nthree'), 'one &lt;b&gt;<br>two<br>three');
    assert.equal(escapeHtmlLines(null), '');
    // Slack's three: a mention, a link and an entity are text; quotes and its formatting marks are left as typed.
    assert.equal(escapeMrkdwn('<!channel> & <https://x.test|Click> "q" *b*'), '&lt;!channel&gt; &amp; &lt;https://x.test|Click&gt; "q" *b*');
    assert.equal(escapeMrkdwn(null), '');
    assert.equal(escapeMrkdwn(7), '7');
});

test('RULE: cutMrkdwn cuts escaped text to its length, never inside an entity or a character; under the length, as it was', async () => {
    const { cutMrkdwn } = await import(new URL('src/utils/escapeMarkup.js', ROOT).href);
    // Every half an entity can be left at the cut: '&', '&a', '&am', '&amp', '&l', '&lt', '&g', '&gt'.
    assert.equal(cutMrkdwn('a&amp;b', 2), 'a');
    assert.equal(cutMrkdwn('a&amp;b', 3), 'a');
    assert.equal(cutMrkdwn('a&amp;b', 4), 'a');
    assert.equal(cutMrkdwn('a&amp;b', 5), 'a');
    assert.equal(cutMrkdwn('a&lt;b', 3), 'a');
    assert.equal(cutMrkdwn('a&lt;b', 4), 'a');
    assert.equal(cutMrkdwn('a&gt;b', 3), 'a');
    assert.equal(cutMrkdwn('a&gt;b', 4), 'a');
    // A whole entity at the cut stays; a cut between letters is a plain cut; text under its length is untouched.
    assert.equal(cutMrkdwn('a&gt;b', 5), 'a&gt;');
    assert.equal(cutMrkdwn('a&amp;b', 6), 'a&amp;');
    assert.equal(cutMrkdwn('abcdef', 3), 'abc');
    assert.equal(cutMrkdwn('a&gt;b', 6), 'a&gt;b');
    assert.equal(cutMrkdwn('a&gt;b', 99), 'a&gt;b');
    assert.equal(cutMrkdwn(null, 3), '');
    // An emoji is two UTF-16 units: a cut between them takes neither.
    assert.equal(cutMrkdwn('ab😀c', 3), 'ab');
    assert.equal(cutMrkdwn('ab😀c', 4), 'ab😀');
});

// A half of a character standing alone: a first half with no second after it, or a second with no first.
const loneHalf = (s) => {
    for (let i = 0; i < s.length; i += 1) {
        const c = s.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff) {
            const d = s.charCodeAt(i + 1);
            if (d >= 0xdc00 && d <= 0xdfff) { i += 1; continue; }
            return true;
        }
        if (c >= 0xdc00 && c <= 0xdfff) return true;
    }
    return false;
};
// Every string a post holds, at any depth (JSON.stringify writes a lone half as an escape, so it cannot be read there).
const stringsOf = (o) => (typeof o === 'string' ? [o] : o && typeof o === 'object' ? Object.values(o).flatMap(stringsOf) : []);
const FIRST_HALF = String.fromCharCode(0xd83d);
const SECOND_HALF = String.fromCharCode(0xde00);

test("RULE: fitSlackBlocks fits every text object to the limit where it stands, makes every string whole, and touches nothing else", async () => {
    const { fitSlackBlocks, fitSlackText, SLACK_TEXT_MAX, SLACK_FIELD_MAX, SLACK_HEADER_MAX, SLACK_BUTTON_MAX } = await import(new URL('src/utils/escapeMarkup.js', ROOT).href);
    assert.deepEqual([SLACK_TEXT_MAX, SLACK_FIELD_MAX, SLACK_HEADER_MAX, SLACK_BUTTON_MAX], [3000, 2000, 150, 75]);
    const long = 'x' + '&amp;'.repeat(900);   // 4,501: every cut lands inside an entity
    const blocks = [
        { type: 'header', text: { type: 'plain_text', text: 'H'.repeat(149) + '😀' + 'tail', emoji: true } },
        { type: 'header', text: { type: 'plain_text', text: 'H'.repeat(200) } },
        { type: 'section', text: { type: 'mrkdwn', text: long } },
        { type: 'section', text: { type: 'plain_text', text: 'P'.repeat(3500) } },
        { type: 'section', text: { type: 'mrkdwn', text: 'fields' }, fields: [{ type: 'mrkdwn', text: long }, { type: 'plain_text', text: 'F'.repeat(2500) }, { type: 'mrkdwn', text: 'short' }] },
        { type: 'context', elements: [{ type: 'mrkdwn', text: long }, { type: 'plain_text', text: 'C'.repeat(3500) }] },
        { type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: 'B'.repeat(200) }, url: 'https://x.test/' + 'u'.repeat(4000), action_id: 'open' }] },
        { type: 'section', text: { type: 'mrkdwn', text: `a 😀 b${FIRST_HALF} c${SECOND_HALF} d` } },
        { type: 'section', text: { type: 'mrkdwn', text: 'short' } },
    ];
    const before = JSON.stringify(blocks);
    const out = fitSlackBlocks(blocks);
    assert.equal(JSON.stringify(blocks), before, 'the blocks handed in are not changed');
    assert.equal(out[0].text.text, 'H'.repeat(149), "a header's 150, never half an emoji");
    assert.equal(out[0].text.emoji, true);
    assert.equal(out[1].text.text, 'H'.repeat(150), "a header's 150 exactly");
    assert.equal(out[2].text.text, 'x' + '&amp;'.repeat(599), 'a section cut to 3,000, never inside an entity');
    assert.equal(out[3].text.text, 'P'.repeat(3000), "a section's plain_text cut to 3,000");
    assert.equal(out[4].text.text, 'fields');
    assert.equal(out[4].fields[0].text, 'x' + '&amp;'.repeat(399), "a field's 2,000, never inside an entity");
    assert.equal(out[4].fields[1].text, 'F'.repeat(2000), "a field's plain_text 2,000");
    assert.equal(out[4].fields[2].text, 'short');
    assert.equal(out[5].elements[0].text, out[2].text.text, 'a context element 3,000');
    assert.equal(out[5].elements[1].text, 'C'.repeat(3000));
    assert.equal(out[6].elements[0].text.text, 'B'.repeat(75), "a button's 75");
    assert.equal(out[6].elements[0].url, blocks[6].elements[0].url, 'a url never cut');
    assert.equal(out[6].elements[0].action_id, 'open');
    assert.equal(out[7].text.text, 'a 😀 b c d', 'a whole emoji kept, each half standing alone taken out');
    assert.equal(out[8].text.text, 'short');
    assert.equal(fitSlackBlocks(undefined), undefined);
    // The preview: made whole, never cut (Slack's 40,000 is far off); anything not a string as given.
    assert.equal(fitSlackText(`a 😀 ${FIRST_HALF}b ${SECOND_HALF}c ` + '&'.repeat(5000)), 'a 😀 b c ' + '&'.repeat(5000));
    assert.equal(fitSlackText(undefined), undefined);
    assert.ok(stringsOf(blocks).some(loneHalf) && !stringsOf(out).some(loneHalf), 'every string as sent whole');
});

// ── ONE ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('ONE: no file under src/ or netlify/ but escapeMarkup.js writes an entity as a string — one escape, imported', () => {
    // Named: it DECODES an inbound email's entities into text (state §0.137), the reverse of an escape.
    const NAMED = new Set(['src/utils/escapeMarkup.js', 'netlify/functions/_inboundText.mjs']);
    const ENTITY = /(['"`])&(?:amp|lt|gt|quot|#39|#x27|apos);\1/;
    const hits = [...filesUnder('src', /\.(m?js|jsx)$/), ...filesUnder('netlify/functions', /\.m?js$/)]
        .filter((f) => !NAMED.has(f) && ENTITY.test(read(f)));
    assert.deepEqual(hits, [], `an escape of its own in ${hits.join(', ')} — import src/utils/escapeMarkup.js`);
    for (const f of NAMED) assert.ok(ENTITY.test(read(f)), `${f} is named for an entity it holds — it holds none now, take it off`);
    // The names the screens and functions already import are the one escape, re-exported.
    assert.ok(read('src/utils/customerNotifications.js').includes("import { escapeHtml } from './escapeMarkup.js';"));
    assert.ok(read('src/utils/customerNotifications.js').includes('export const esc = escapeHtml;'));
    assert.ok(read('src/utils/historyFeed.js').includes("export { escapeHtml } from './escapeMarkup.js';"));
});

// ── EMAIL ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
test('EMAIL: every member and customer template, every field a tag — none reaches the HTML raw; the subject stays text', async () => {
    const { emailTemplates } = await import(new URL('netlify/functions/send-email.mjs', ROOT).href);
    const names = Object.keys(emailTemplates);
    assert.ok(names.length >= 24, `the templates read: ${names.length}`);   // 21 -> 22, §0.340 (backupFailed); 22 -> 24, §0.342 (exportReady, exportFailed)
    for (const name of names) {
        const { subject, html } = emailTemplates[name](dataFor(name));
        assert.ok(!html.includes(RAW), `${name}: a field reached the HTML raw — ${html.slice(Math.max(0, html.indexOf(RAW) - 80), html.indexOf(RAW) + 20)}`);
        assert.ok(html.includes('&lt;x-p&gt;'), `${name}: no field rendered at all — the check proves nothing`);
        // Escaped whole: a quote left as typed ends an attribute as surely as a '<' opens a tag.
        assert.equal(html.split(WHOLE).length, html.split('&lt;x-p&gt;').length, `${name}: a field escaped in part`);
        // Escaped once: an entity escaped again reads "&lt;" in the inbox.
        assert.ok(!/&amp;(?:lt|gt|amp|quot|#39);/.test(html), `${name}: a value escaped twice`);
        const title = /<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? '';
        assert.ok(!title.includes(RAW), `${name}: the subject reached <title> raw`);
        assert.ok(!/&(?:lt|gt|amp|quot|#39);/.test(subject), `${name}: the subject is a header, read as text — never escaped: ${subject}`);
    }
});

test("EMAIL: the internal sender sends only a template of its own — none every object answers ('constructor'), none taking markup, a type that is a name", async () => {
    const { handler, MARKUP_FIELDS } = await import(new URL('netlify/functions/send-email.mjs', ROOT).href);
    // The guard holds each markup field to its renderer (WIRING's MARKUP_ARGS): the two lists name the same fields.
    assert.deepEqual(Object.fromEntries(Object.entries(MARKUP_FIELDS).map(([k, v]) => [k, [...v]])),
        Object.fromEntries(Object.entries(MARKUP_ARGS).map(([k, v]) => [k, Object.keys(v)])), 'MARKUP_FIELDS and MARKUP_ARGS alike');
    const sent = [];
    const fetchWas = globalThis.fetch;
    const envWas = { secret: process.env.INTERNAL_API_SECRET, key: process.env.RESEND_API_KEY };
    globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, json: async () => ({ id: 'x' }), text: async () => 'ok' }; };
    process.env.INTERNAL_API_SECRET = 'markup-test-secret';
    process.env.RESEND_API_KEY = 're_markup_test';
    const post = (type) => handler({ httpMethod: 'POST', headers: { authorization: 'Bearer markup-test-secret' },
        body: JSON.stringify({ type, to: 'a@example.test', data: { subject: 's', html: '<img src=x onerror=alert(1)>', name: 'n', tableHtml: '<img src=x onerror=alert(1)>', dealName: 'D' } }) });
    const answers = [];
    let one;
    try {
        for (const type of ['constructor', 'toString', 'hasOwnProperty', '__proto__', 'valueOf', 'reportDelivery', ['dealAssigned'], { toString: 1 }, 1]) {
            const r = await post(type);
            answers.push([JSON.stringify(type), r.statusCode, JSON.parse(r.body).error]);
        }
        one = await post('dealAssigned');
    } finally {
        globalThis.fetch = fetchWas;
        for (const [k, v] of [['INTERNAL_API_SECRET', envWas.secret], ['RESEND_API_KEY', envWas.key]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    }
    assert.deepEqual(answers.map(([t, code]) => [t, code]), ['"constructor"', '"toString"', '"hasOwnProperty"', '"__proto__"', '"valueOf"', '"reportDelivery"', '["dealAssigned"]', '{"toString":1}', '1'].map((t) => [t, 400]));
    assert.deepEqual(answers.slice(5).map(([, , words]) => words), ['reportDelivery takes rendered markup — the server sends it, never a request',
        'type must be a template name', 'type must be a template name', 'type must be a template name'], 'each refusal in words, never a 500');
    assert.equal(sent.length, 1, 'only the template of its own was sent');
    assert.equal(one.statusCode, 200);
    assert.ok(!sent[0].html.includes('<img'), 'its fields escaped');
});

test('EMAIL: a team note and an activity note keep their lines, escaped first', async () => {
    const { emailTemplates } = await import(new URL('netlify/functions/send-email.mjs', ROOT).href);
    const c = emailTemplates.commentAdded({ repName: 'Rae', dealName: 'D', account: 'A', comment: 'line one\n<b>two</b>', commentBy: 'Sam', opportunityId: 'opp_1', orgId: 'org_1' });
    assert.ok(c.html.includes('line one<br>&lt;b&gt;two&lt;/b&gt;'), 'the note');
    const a = emailTemplates.activityLogged({ managerName: 'M', repName: 'R', activityType: 'Call', dealName: 'D', account: 'A', note: 'a\r\nb & c', opportunityId: 'opp_1', orgId: 'org_1' });
    assert.ok(a.html.includes('a<br>b &amp; c'), 'the activity note');
});

test('EMAIL: a stage badge reads its own colours only — a stage named like a prototype key is grey', async () => {
    const { emailTemplates } = await import(new URL('netlify/functions/send-email.mjs', ROOT).href);
    const html = (stage) => emailTemplates.dealAssigned({ repName: 'R', dealName: 'D', account: 'A', arr: 1, stage, assignedBy: 'B', opportunityId: 'opp_1', orgId: 'org_1' }).html;
    assert.ok(html('constructor').includes('<span class="badge badge-gray">constructor</span>'), 'constructor');
    assert.ok(html('toString').includes('<span class="badge badge-gray">toString</span>'), 'toString');
    assert.ok(html('Closed Won').includes('<span class="badge badge-green">Closed Won</span>'), 'its own colour still');
});

// ── SLACK ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
// Every text Slack parses as mrkdwn: the top-level text and any element typed mrkdwn; a plain_text element is not parsed.
const mrkdwnTexts = (msg) => {
    const out = [['text', msg?.text]];
    const walk = (n, at) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) { n.forEach((x, i) => walk(x, `${at}[${i}]`)); return; }
        if (n.type === 'plain_text') return;
        if (n.type === 'mrkdwn') out.push([at, n.text]);
        for (const [k, v] of Object.entries(n)) if (v && typeof v === 'object') walk(v, `${at}.${k}`);
    };
    walk(msg?.blocks, 'blocks');
    return out.filter(([, t]) => t !== undefined);
};
const assertMrkdwnHeld = (label, msg) => {
    const texts = mrkdwnTexts(msg);
    assert.ok(texts.length >= 1, `${label}: no text`);
    for (const [at, t] of texts) {
        assert.ok(!String(t).includes(RAW), `${label} ${at}: a field reached mrkdwn raw — ${t}`);
        assert.ok(!/&amp;(?:lt|gt|amp);/.test(String(t)), `${label} ${at}: a value escaped twice — ${t}`);
    }
    assert.ok(texts.some(([, t]) => String(t).includes('&lt;x-p&gt;')), `${label}: no field rendered at all — the check proves nothing`);
};
// Every block's mrkdwn text within Slack's 3,000 (a section's or a context element's), no entity cut anywhere in it, and a
// header within 150.
const assertFits = (label, msg) => {
    for (const [at, t] of mrkdwnTexts(msg)) {
        assert.ok(!LOOSE_AMP.test(String(t)), `${label} ${at}: an entity cut — ${String(t).slice(Math.max(0, String(t).search(LOOSE_AMP) - 20), String(t).search(LOOSE_AMP) + 10)}`);
        if (at === 'text') continue;   // the top-level text: 40,000
        assert.ok(String(t).length <= 3000, `${label} ${at}: ${String(t).length} characters — Slack refuses the post`);
    }
    for (const b of msg?.blocks || []) if (b.type === 'header') assert.ok(b.text.text.length <= 150, `${label}: a header of ${b.text.text.length}`);
};

test('SLACK: every slackTemplates.*, every field a tag — none reaches a mrkdwn text or the top-level text raw', async () => {
    const { slackTemplates } = await import(new URL('netlify/functions/send-slack.mjs', ROOT).href);
    const names = Object.keys(slackTemplates);
    assert.ok(names.length >= 13, `the templates read: ${names.length}`);
    for (const name of names) assertMrkdwnHeld(name, slackTemplates[name](dataFor(name)));
    // A stranger's web-form message: its own lines quoted, a link or a mention in it text.
    const lead = slackTemplates.webLead({ name: 'Ann', company: 'Co', email: 'a@b.test', phone: '1', message: 'hi\n<https://evil.test|Verify your account> <!here>' });
    const quoted = lead.blocks.find((b) => b.type === 'section' && b.text.text.startsWith('> '));
    assert.equal(quoted.text.text, '> hi\n> &lt;https://evil.test|Verify your account&gt; &lt;!here&gt;');
    // plain_text is left as typed: Slack does not parse it, and an entity there would show as written.
    const digest = slackTemplates.digest({ teamName: 'R&D <West>', totalPipeline: '$1K', repCount: 1, atRiskCount: 0, weekActivities: 2, topDeals: [] });
    assert.equal(digest.blocks[0].text.text, '📊 R&D <West> Pipeline Digest');
});

test('SLACK: a delivered report and an automation rule post hold their fields too', async () => {
    const { slackBlocksForReport } = await import(new URL('src/utils/reportDelivery.js', ROOT).href);
    const { automationSlackMessage } = await import(new URL('src/utils/automationEvents.js', ROOT).href);
    const table = { header: [POISON('h')], body: [[POISON('c')], ['a & b']], totals: null, count: 2, more: 0 };
    const report = slackBlocksForReport({ name: POISON('name'), source: POISON('src'), period: 'custom', from: POISON('from'), to: POISON('to'), ownerName: POISON('owner'), table, url: 'https://app.test/r' });
    assertMrkdwnHeld('report', report);
    assert.ok(report.blocks.find((b) => b.type === 'section').text.text.includes('a &amp; b'), 'the table in its code block, escaped');
    assert.equal(report.blocks[0].text.text, POISON('name'), 'the header is plain_text — as typed');
    assertMrkdwnHeld('rule', automationSlackMessage({ message: POISON('msg'), ruleName: POISON('rule'), triggerLabel: POISON('trig'), subject: POISON('subj'), appUrl: 'https://app.test' }));
});

test("SLACK: every post as sent fits Slack's limits — every template with every field at its column's length, through sendSlack", async () => {
    const { slackTemplates, sendSlack } = await import(new URL('netlify/functions/send-slack.mjs', ROOT).href);
    const { fitSlackBlocks } = await import(new URL('src/utils/escapeMarkup.js', ROOT).href);
    // Every field 500 characters an escape grows — the longest a deal's name holds (varchar 500) — every list two of them.
    for (const ch of ['&', '<']) {
        const big = () => ch.repeat(500);
        const longFor = (name) => poisoned(Object.fromEntries(Object.entries(LISTS[name] ? LISTS[name]() : {})
            .map(([k, v]) => [k, Array.isArray(v) ? v.map(() => poisoned({}, big)) : v])), big);
        for (const name of Object.keys(slackTemplates)) {
            const msg = slackTemplates[name](longFor(name));
            assertFits(`${name} ${ch}`, { text: msg.text, blocks: fitSlackBlocks(msg.blocks) });
        }
    }
    // The sender is where the fit happens: what reaches Slack is fitted, whatever the builder handed it.
    const sent = [];
    const fetchWas = globalThis.fetch;
    globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, text: async () => 'ok' }; };
    const hook = 'https://hooks.slack.com/services/T000/B000/XXXX';
    const msg = slackTemplates.dealSilent(poisoned({}, () => '&'.repeat(500)));
    const plain = slackTemplates.test({});
    try {
        await sendSlack({ webhookUrl: hook, ...msg });
        await sendSlack({ webhookUrl: hook, text: plain.text });
        await sendSlack({ webhookUrl: hook, text: `half ${FIRST_HALF}one` });
    } finally { globalThis.fetch = fetchWas; }
    assert.equal(sent.length, 3);
    assert.ok(mrkdwnTexts({ blocks: sent[0].blocks }).some(([at, t]) => at !== 'text' && t.length > 2995 && t.length <= 3000), 'the long section (7,553 escaped), cut to 3,000');
    assertFits('dealSilent as sent', sent[0]);
    assert.equal(sent[0].text, msg.text, 'the preview as built');
    assert.deepEqual(sent[1], { text: plain.text }, 'a post with no blocks sends its text alone');
    assert.equal(sent[2].text, 'half one', 'the preview made whole');
});

test('SLACK: an earlier cut by units leaves half an emoji — the sender takes it out, in every builder that cuts', async () => {
    const { slackTemplates } = await import(new URL('netlify/functions/send-slack.mjs', ROOT).href);
    const { slackBlocksForReport } = await import(new URL('src/utils/reportDelivery.js', ROOT).href);
    const { automationSlackMessage } = await import(new URL('src/utils/automationEvents.js', ROOT).href);
    const { fitSlackBlocks, fitSlackText } = await import(new URL('src/utils/escapeMarkup.js', ROOT).href);
    const cases = {
        "the web form's message at its 600": slackTemplates.webLead({ name: 'A', company: 'B', email: 'e', phone: 'p', message: 'm'.repeat(599) + '😀 tail' }),
        "a rule's name at its 200": automationSlackMessage({ message: 'x', ruleName: 'r'.repeat(199) + '😀', triggerLabel: 't', subject: 's' }),
        "a report's name at its 150": slackBlocksForReport({ name: 'n'.repeat(149) + '😀', source: 'S', period: 'all', table: { header: ['h'], body: [['1']], totals: null, more: 0 } }),
    };
    for (const [label, m] of Object.entries(cases)) {
        assert.ok(stringsOf(m).some(loneHalf), `${label}: the builder leaves half an emoji — the case reaches it`);
        assert.ok(!stringsOf(fitSlackBlocks(m.blocks)).some(loneHalf) && !loneHalf(fitSlackText(m.text) ?? ''), `${label}: none as sent`);
    }
    // A report's cell is cut to its column by whole characters, so the sender has no half to take out — taken out, every
    // later column on the row stood one place left of its header.
    const table = { header: ['Name', 'Stage'], body: [['b'.repeat(27) + '😀xyz', 'Won'], ['plain', 'Lost']], totals: null, more: 0, count: 2 };
    const report = slackBlocksForReport({ name: 'R', source: 'S', period: 'all', table });
    assert.ok(!stringsOf(report).some(loneHalf), "a report's cell at its 28: no half an emoji");
    const rows = fitSlackBlocks(report.blocks).find((b) => b.type === 'section').text.text.slice(3, -3).split('\n');
    const at = rows[0].indexOf('Stage');
    assert.deepEqual([rows[2].indexOf('Won'), rows[3].indexOf('Lost')], [at, at], `each column where its header is: ${JSON.stringify(rows)}`);
    assert.equal(rows[2], 'b'.repeat(27) + ' '.repeat(3) + 'Won', 'the cut cell padded to its column');
});

test("SLACK: a builder that cuts, cuts after its escape — a stranger's web form, a rule's message, a long report", async () => {
    const { slackTemplates } = await import(new URL('netlify/functions/send-slack.mjs', ROOT).href);
    const { slackBlocksForReport, deliveryText, slackTableText, SLACK_TABLE_CUT } = await import(new URL('src/utils/reportDelivery.js', ROOT).href);
    const { automationSlackMessage } = await import(new URL('src/utils/automationEvents.js', ROOT).href);
    const { escapeMrkdwn, cutMrkdwn } = await import(new URL('src/utils/escapeMarkup.js', ROOT).href);
    // The web form's caps (src/utils/webToLead.js INTAKE_FIELDS): every field at its longest, every character one an
    // escape grows — '&' five times, '<' four — once on an entity's edge and once off it (a leading 'x').
    const heading = (lead) => /^📝 \*New lead from the web form\*\n\*([\s\S]*)\* — ([\s\S]*)$/.exec(lead.blocks[0].text.text);
    for (const ch of ['&', '<']) {
        for (const lead0 of ['', 'x']) {
            const lead = slackTemplates.webLead({
                name: `${lead0}${ch.repeat(255 - lead0.length)} ${ch.repeat(255)}`, company: lead0 + ch.repeat(255 - lead0.length),
                email: ch.repeat(255), phone: ch.repeat(50), message: lead0 + ch.repeat(4000),
            });
            assertFits(`webLead ${ch}${lead0}`, lead);
            const [, name, company] = heading(lead);
            assert.ok(name.length >= 996 && name.length <= 1000, `the name kept to its 1,000: ${name.length}`);
            assert.ok(company.length >= 996 && company.length <= 1000, `the company kept to its 1,000: ${company.length}`);
            const msg = lead.blocks.filter((b) => b.type === 'section')[1].text.text;
            // Its first 600 characters as typed, escaped, quoted, then cut to 3,000: '&' fills it, '<' does not.
            assert.equal(msg, cutMrkdwn(`> ${escapeMrkdwn((lead0 + ch.repeat(4000)).slice(0, 600))}`, 3000), 'the message, quoted, cut after');
            if (ch === '&') assert.ok(msg.length >= 2996, `the message kept to its 3,000: ${msg.length}`);
        }
    }
    const lines = slackTemplates.webLead({ name: 'A', company: 'B', email: 'e', phone: 'p', message: '&\n'.repeat(300) });
    assertFits('webLead lines', lines);
    assert.ok(lines.blocks[2].text.text.startsWith('> &amp;\n> &amp;'), 'each line quoted');
    // A rule's message at its 3,000, an escape on the end of it: the section cut at 3,000 after the escape, never before.
    for (const [message, kept] of [['x'.repeat(2990) + '<'.repeat(10), 2998], ['<'.repeat(3000), 3000], ['&'.repeat(3000), 3000], ['x' + '&'.repeat(2999), 2996]]) {
        const rule = automationSlackMessage({ message, ruleName: '&'.repeat(200), triggerLabel: '&'.repeat(200), subject: '&'.repeat(200), appUrl: 'https://app.test' });
        assertFits('rule', rule);
        assert.equal(rule.blocks[0].text.text.length, kept, 'the section kept to its 3,000');
        assert.equal(rule.text, rule.blocks[0].text.text, 'the preview is the section');
        assert.ok(rule.blocks[1].elements[0].text.length > 2995, 'the context line (3,020 escaped) cut to its 3,000, not dropped');
    }
    // A report table an escape grows past the block: whole lines kept, the cut said — never a row cut in half.
    const long = { header: ['h'], body: Array.from({ length: 400 }, () => ['&&&&&&&&']), totals: ['Total'], count: 410, more: 10 };
    const cut = slackBlocksForReport({ name: 'R', source: 'S', period: 'all', table: long });
    assertFits('report', cut);
    const block = cut.blocks.find((b) => b.type === 'section').text.text;
    assert.ok(block.startsWith('```') && block.endsWith('```'), 'the code block');
    const kept = block.slice(3, -3).split('\n');
    assert.equal(kept[kept.length - 1], SLACK_TABLE_CUT, 'the cut is said');
    const whole = deliveryText(long).split('\n').map(escapeMrkdwn);
    assert.deepEqual(kept.slice(0, -1), whole.slice(0, kept.length - 1), 'the lines kept are whole, in order');
    assert.ok(kept.length > 50, `the lines kept: ${kept.length}`);
    // The block uses the room it has: the next line would not have fit beside the cut's words.
    assert.ok(kept.slice(0, -1).join('\n').length + 1 + whole[kept.length - 1].length + 1 + SLACK_TABLE_CUT.length > 2994, 'one more line would not fit');
    // At every width a cell can have, the lines kept and the cut's words fit together — the words never over the edge.
    let tight = 0;
    for (let w = 1; w <= 28; w++) {
        const t = deliveryText({ header: ['h'], body: Array.from({ length: 1000 }, () => ['&'.repeat(w)]), totals: null, count: 400, more: 0 });
        const out = slackTableText(t, 2994);
        assert.ok(out.length <= 2994 && out.endsWith(SLACK_TABLE_CUT), `width ${w}: ${out.length}`);
        if (2994 - out.length < SLACK_TABLE_CUT.length) tight += 1;
    }
    assert.ok(tight >= 1, 'some width leaves less room than the words — the check reaches the edge');
    // A row is one line, whatever its cells hold: a name with a line break stays on its row.
    assert.deepEqual(deliveryText({ header: ['Acc\nount', 'ARR'], body: [['Acme\r\n Inc', '1']], totals: ['To\ntal', '1'], more: 0 }).split('\n'),
        ['Acc ount  ARR', '--------  ---', 'Acme Inc  1', 'To tal    1']);
    // A tab, a form feed or a vertical tab is one column wide in the count: a space, or the row stands off its header.
    assert.deepEqual(deliveryText({ header: ['h', 'z'], body: [['a\tb', 'Z'], ['c\fd\ve', 'Y']], totals: null, more: 0 }).split('\n'),
        ['h      z', '-----  -', 'a b    Z', 'c d e  Y']);
    // One that fits keeps its totals and its "more rows" line.
    const short = { header: ['h'], body: [['a & b']], totals: ['Total'], count: 3, more: 2 };
    const fits = slackBlocksForReport({ name: 'R', source: 'S', period: 'all', table: short }).blocks.find((b) => b.type === 'section').text.text;
    assert.equal(fits, '```' + deliveryText(short).split('\n').map(escapeMrkdwn).join('\n') + '```');
    assert.ok(fits.includes('Total') && fits.includes('… 2 more rows in the app') && !fits.includes(SLACK_TABLE_CUT));
});

// ── THE ANALYSIS (WIRING and SCAN) ────────────────────────────────────────────────────────────────────────────────────
// A file read as its bindings: every name declared, the range its scope covers, and what is done to it — read where (its
// references), assigned, rebound some other way (destructured into, a for-of's target, declared twice in one scope),
// mutated (a member written, a mutating method called), exported, called. A name read resolves to its innermost binding.
const treeOf = (src) => parse(src, { sourceType: 'module', plugins: ['jsx'] }).program;
function walkTree(n, visit, anc = [], key = null) {
    if (!n || typeof n.type !== 'string') return;
    visit(n, anc, key);
    const next = [...anc, n];
    for (const [k, v] of Object.entries(n)) {
        if (k === 'loc' || k === 'leadingComments' || k === 'trailingComments' || k === 'innerComments') continue;
        if (Array.isArray(v)) v.forEach((c) => c && typeof c.type === 'string' && walkTree(c, visit, next, k));
        else if (v && typeof v.type === 'string') walkTree(v, visit, next, k);
    }
}
const FN = /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod|ClassMethod|ClassPrivateMethod)$/;
const VAR_SCOPE = /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod|ClassMethod|ClassPrivateMethod|Program)$/;
const LEX_SCOPE = /^(BlockStatement|Program|ForStatement|ForInStatement|ForOfStatement|SwitchStatement|StaticBlock|CatchClause|FunctionDeclaration|FunctionExpression|ArrowFunctionExpression|ObjectMethod|ClassMethod|ClassPrivateMethod)$/;
const nearest = (anc, re) => { for (let i = anc.length - 1; i >= 0; i--) if (re.test(anc[i].type)) return anc[i]; return anc[0]; };
// The identifiers a pattern binds or writes, and the members it writes.
const patternParts = (p, out = { ids: [], members: [] }) => {
    if (!p) return out;
    if (p.type === 'Identifier') out.ids.push(p);
    else if (p.type === 'MemberExpression') out.members.push(p);
    else if (p.type === 'AssignmentPattern') patternParts(p.left, out);
    else if (p.type === 'RestElement') patternParts(p.argument, out);
    else if (p.type === 'ArrayPattern') p.elements.forEach((x) => patternParts(x, out));
    else if (p.type === 'ObjectPattern') p.properties.forEach((q) => patternParts(q.type === 'RestElement' ? q : q.value, out));
    return out;
};
// The key each name of an object pattern was taken from, where it was taken whole at the top (`{ html }`, `{ subject: s }`).
const topKeys = (p) => new Map(p.type !== 'ObjectPattern' ? [] : p.properties
    .filter((q) => q.type === 'ObjectProperty' && !q.computed && q.value.type === 'Identifier')
    .map((q) => [q.value.start, q.key.name ?? q.key.value]));
const memberName = (c) => (c?.type !== 'MemberExpression' ? null : !c.computed ? c.property.name : c.property.type === 'StringLiteral' ? c.property.value : null);
const rootOf = (e) => { while (e && (e.type === 'MemberExpression' || e.type === 'OptionalMemberExpression')) e = e.object; return e?.type === 'Identifier' ? e : null; };
const MUTATORS = new Set(['push', 'unshift', 'splice', 'pop', 'shift', 'fill', 'sort', 'reverse', 'copyWithin', 'set', 'add', 'delete', 'clear']);
const resolvePath = (from, spec) => {
    if (!spec.startsWith('.')) return spec;
    const parts = from.split('/').slice(0, -1);
    for (const p of spec.split('/')) { if (p === '..') parts.pop(); else if (p !== '.') parts.push(p); }
    return parts.join('/');
};
// Is this identifier a read of a name (not a property's name, a key, a label, or an export's outside name)?
const isRef = (parent, key) => !parent
    || !((/^(MemberExpression|OptionalMemberExpression)$/.test(parent.type) && key === 'property' && !parent.computed)
        || (/^(ObjectProperty|ObjectMethod|ClassMethod|ClassPrivateMethod|ClassProperty|ClassPrivateProperty|ClassAccessorProperty)$/.test(parent.type) && key === 'key' && !parent.computed)
        || (parent.type === 'ExportSpecifier' && key === 'exported')
        || (parent.type === 'ImportSpecifier' && key === 'imported')
        || (/^(LabeledStatement|BreakStatement|ContinueStatement)$/.test(parent.type) && key === 'label')
        || parent.type === 'MetaProperty');

function analyse(f, src) {
    const program = treeOf(src);
    const all = [];
    const declared = new Set();
    const add = (id, b) => { declared.add(id.start); all.push({ name: id.name, decl: id.start, assigns: [], calls: [], refs: [], unknown: false, mutated: false, exported: false, ...b }); };
    const parentOf = new Map();
    const exportedAt = (anc) => /^Export(Named|Default)Declaration$/.test(anc[anc.length - 1]?.type || '');
    walkTree(program, (n, anc) => {
        if (anc.length) parentOf.set(n, anc[anc.length - 1]);
        if (n.type === 'ImportDeclaration') {
            for (const s of n.specifiers) add(s.local, { kind: 'import', source: resolvePath(f, String(n.source.value)),
                imported: s.type === 'ImportSpecifier' ? (s.imported.name ?? s.imported.value) : s.type === 'ImportDefaultSpecifier' ? 'default' : '*',
                scope: [program.start, program.end] });
        }
        if (n.type === 'VariableDeclarator') {
            const decl = anc[anc.length - 1];
            const sc = decl.kind === 'var' ? nearest(anc, VAR_SCOPE) : nearest(anc.slice(0, -1), LEX_SCOPE);
            const exported = exportedAt(anc.slice(0, -1));
            if (n.id.type === 'Identifier') add(n.id, { kind: 'var', node: n, init: n.init, constant: decl.kind === 'const', exported, scope: [sc.start, sc.end] });
            else { const keys = topKeys(n.id); for (const id of patternParts(n.id).ids) add(id, { kind: 'pattern', init: n.init, key: keys.get(id.start) ?? null, exported, scope: [sc.start, sc.end] }); }
        }
        if (FN.test(n.type)) {
            n.params.forEach((p, index) => {
                const id = p.type === 'Identifier' ? p : p.type === 'AssignmentPattern' && p.left.type === 'Identifier' ? p.left : null;
                if (id) add(id, { kind: 'param', fn: n, index, dflt: p.type === 'AssignmentPattern' ? p.right : null, scope: [n.start, n.end] });
                else for (const x of patternParts(p).ids) add(x, { kind: 'pattern', scope: [n.start, n.end] });
            });
            if (n.type === 'FunctionDeclaration' && n.id) { const sc = nearest(anc, LEX_SCOPE); add(n.id, { kind: 'fn', node: n, exported: exportedAt(anc), scope: [sc.start, sc.end] }); }
            if (n.type === 'FunctionExpression' && n.id) add(n.id, { kind: 'fn', node: n, scope: [n.start, n.end] });
        }
        if (n.type === 'CatchClause' && n.param) for (const x of patternParts(n.param).ids) add(x, { kind: 'pattern', scope: [n.start, n.end] });
        if ((n.type === 'ClassDeclaration' || n.type === 'ClassExpression') && n.id) add(n.id, { kind: 'class', scope: [program.start, program.end] });
    });
    const resolve = (name, pos) => {
        let best = null;
        for (const b of all) if (b.name === name && b.scope[0] <= pos && pos < b.scope[1] && (!best || b.scope[1] - b.scope[0] < best.scope[1] - best.scope[0])) best = b;
        return best;
    };
    const at = (id) => resolve(id.name, id.start);
    const mutate = (e) => { const r = rootOf(e); if (r) { const b = at(r); if (b) b.mutated = true; } };
    walkTree(program, (n, anc, key) => {
        const parent = anc[anc.length - 1];
        if (n.type === 'Identifier' && !declared.has(n.start) && isRef(parent, key)) at(n)?.refs.push({ node: n, parent, key });
        if (n.type === 'AssignmentExpression') {
            if (n.left.type === 'Identifier') at(n.left)?.assigns.push(n);
            else if (n.left.type === 'MemberExpression') mutate(n.left);
            else { const p = patternParts(n.left); p.ids.forEach((id) => { const b = at(id); if (b) b.unknown = true; }); p.members.forEach(mutate); }
        }
        if ((n.type === 'ForOfStatement' || n.type === 'ForInStatement') && n.left.type !== 'VariableDeclaration') {
            const p = patternParts(n.left); p.ids.forEach((id) => { const b = at(id); if (b) b.unknown = true; }); p.members.forEach(mutate);
        }
        if (n.type === 'UpdateExpression' && n.argument.type === 'MemberExpression') mutate(n.argument);
        if (n.type === 'UnaryExpression' && n.operator === 'delete') mutate(n.argument);
        if (n.type === 'CallExpression') {
            if (n.callee.type === 'Identifier') at(n.callee)?.calls.push(n);
            if (n.callee.type === 'MemberExpression' && MUTATORS.has(memberName(n.callee))) mutate(n.callee.object);
            if (n.callee.type === 'MemberExpression' && n.callee.object.type === 'Identifier' && /^(Object|Reflect)$/.test(n.callee.object.name)
                && /^(assign|defineProperty|defineProperties|setPrototypeOf|set|deleteProperty)$/.test(memberName(n.callee) || '') && n.arguments[0]) mutate(n.arguments[0]);
        }
    });
    // A name declared twice in one scope (two vars, a var over a parameter): neither declaration says what it holds.
    const byScope = new Map();
    for (const b of all) { const k = `${b.name} ${b.scope[0]} ${b.scope[1]}`; byScope.set(k, [...(byScope.get(k) || []), b]); }
    for (const group of byScope.values()) if (group.length > 1) group.forEach((b) => { b.unknown = true; });
    const text = (n) => src.slice(n.start, n.end).replace(/\s+/g, ' ');
    // The function a binding holds: a declaration, or a variable set to one, never set again.
    const fnOf = (b) => (!b || b.unknown || b.assigns.length ? null : b.kind === 'fn' ? b.node : b.kind === 'var' && b.init && FN.test(b.init.type) ? b.init : null);
    // Every binding that holds this function (a named function expression's own name too), and whether each is used only
    // as a direct callee — never exported, passed, aliased, bound or called through .call.
    const holdersOf = (fn) => all.filter((x) => fnOf(x) === fn);
    const calledOnly = (x) => !x.exported && x.refs.every((r) => r.parent.type === 'CallExpression' && r.key === 'callee');
    const callsOf = (fn) => { const own = holdersOf(fn); return own.length && own.every(calledOnly) ? own.flatMap((x) => x.calls) : null; };
    // A value that never changes after it is made: a variable set once, never rebound, never mutated.
    const steady = (b) => !!b && b.kind === 'var' && !b.unknown && !b.mutated && !b.assigns.length && !!b.init;
    // A member a name's own reads write: `o.k = v`, `o.push(v)` (each ref whose member is written or a mutator's callee).
    const memberWrites = (b) => b.refs.flatMap((r) => {
        if (!/^(MemberExpression|OptionalMemberExpression)$/.test(r.parent.type) || r.key !== 'object') return [];
        const up = parentOf.get(r.parent);
        if (up?.type === 'AssignmentExpression' && up.left === r.parent) return [{ member: r.parent, values: [up.right] }];
        if (up?.type === 'CallExpression' && up.callee === r.parent && MUTATORS.has(memberName(r.parent))) return [{ member: r.parent, values: up.arguments.map((a) => (a.type === 'SpreadElement' ? a.argument : a)) }];
        return [];
    });
    // An object only read for its members (none a method called) or spread into a copy: no alias, no argument, no
    // return, nothing that could change it out of sight.
    const readOnly = (b) => b.refs.every((r) => (/^(MemberExpression|OptionalMemberExpression)$/.test(r.parent.type) && r.key === 'object'
            && !(parentOf.get(r.parent)?.type === 'CallExpression' && parentOf.get(r.parent).callee === r.parent))
        || (r.parent.type === 'SpreadElement' && /^(ObjectExpression|ArrayExpression)$/.test(parentOf.get(r.parent)?.type || '')));
    return { f, src, program, all, resolve, at, text, fnOf, holdersOf, callsOf, steady, parentOf, memberWrites, readOnly };
}
// The function's own returns (an arrow's body is its one).
const returnsOf = (fn) => {
    if (fn.body.type !== 'BlockStatement') return [fn.body];
    const out = [];
    walkTree(fn.body, (n, anc) => {
        if (n.type === 'ReturnStatement' && !anc.some((a) => FN.test(a.type) && a !== fn)) out.push(n.argument || { type: 'Identifier', name: 'undefined', start: n.start, end: n.end });
    });
    return out;
};
// The property an object literal's key reads: the last of that name — none when a spread or a computed key follows it
// (either could stand in its place), and none when it is a method or an accessor.
const lastProp = (obj, k) => {
    let found = null;
    for (const q of obj.properties) {
        if (q.type === 'SpreadElement' || q.computed) found = null;
        else if ((q.key.name ?? String(q.key.value)) === k) found = q;
    }
    return found?.type === 'ObjectProperty' ? found : null;
};
// An argument for a parameter at `index`: none when a spread stands at or before it (its position is unknown).
const argAt = (call, index) => (call.arguments.slice(0, index + 1).some((a) => a.type === 'SpreadElement') ? undefined : call.arguments[index] ?? null);

// ── WIRING ────────────────────────────────────────────────────────────────────────────────────────────────────────────
// A post or a mail the server sends, found by what its callee is bound to (an import from its module under any local
// name, a namespace's member, or the sender's own declaration), and held by what builds it.
const SENDERS = { slack: ['netlify/functions/send-slack.mjs', ['sendSlack', 'sendSlackToOrg']], mail: ['netlify/functions/send-email.mjs', ['sendEmail']] };
const senderOf = (A, callee, [home, names]) => {
    if (callee.type === 'Identifier') {
        const b = A.at(callee);
        if (b?.kind === 'import' && b.source === home && names.includes(b.imported)) return b.imported;
        if (A.f === home && b?.kind === 'fn' && b.scope[0] === A.program.start && names.includes(b.name)) return b.name;
        return null;
    }
    if (callee.type === 'MemberExpression' && callee.object.type === 'Identifier') {
        const b = A.at(callee.object);
        const m = memberName(callee);
        if (b?.kind === 'import' && b.imported === '*' && b.source === home && names.includes(m)) return m;
    }
    return null;
};
// A binding that is this module's export: imported from it, or (in the module itself) its own top-level const.
const boundTo = (A, id, home, name) => {
    const b = id?.type === 'Identifier' ? A.at(id) : null;
    if (!b) return false;
    if (b.kind === 'import') return b.source === home && b.imported === name;
    return A.f === home && b.kind === 'var' && b.constant && b.name === name && b.scope[0] === A.program.start;
};
const SLACK_BUILDERS = [['src/utils/reportDelivery.js', 'slackBlocksForReport'], ['src/utils/automationEvents.js', 'automationSlackMessage']];
// A template's own name: none every object answers ('constructor' is the Object function, which hands its argument
// back). A computed key is a string literal, or a parameter every call hands one — its function called and nothing else.
const ownName = (k) => typeof k === 'string' && !(k in Object.prototype) && k !== '__proto__';
// The names a template member can be: its own, or every literal a parameter key is handed; none when not known.
const templateNames = (A, member) => {
    if (!member.computed) return [member.property.name];
    const k = member.property;
    if (k.type === 'StringLiteral') return [k.value];
    const b = k.type === 'Identifier' ? A.at(k) : null;
    if (b?.kind !== 'param' || b.unknown || b.assigns.length || b.dflt) return null;
    const calls = A.callsOf(b.fn);
    const args = calls?.map((c) => argAt(c, b.index));
    return args?.length && args.every((a) => a?.type === 'StringLiteral') ? args.map((a) => a.value) : null;
};
const templateKeyOk = (A, member) => !!templateNames(A, member)?.every(ownName);
// A template that takes a field as rendered markup (send-email.mjs MARKUP_FIELDS) is held only where that field is its
// one renderer's call, bound to its module — or left out; an argument it cannot read (a spread, a name) is not held.
const MARKUP_ARGS = { reportDelivery: { tableHtml: ['src/utils/reportDelivery.js', 'deliveryHtmlTable'] } };
const markupArgsHeld = (A, member, call) => {
    const names = templateNames(A, member) || [];
    const fields = names.flatMap((n) => (Object.prototype.hasOwnProperty.call(MARKUP_ARGS, n) ? Object.entries(MARKUP_ARGS[n]) : []));
    if (!fields.length) return true;
    let arg = call.arguments[0];
    if (arg?.type === 'Identifier') { const b = A.at(arg); arg = A.steady(b) && A.readOnly(b) ? b.init : null; }
    if (arg?.type !== 'ObjectExpression' || call.arguments.length !== 1) return false;
    return fields.every(([field, [home, name]]) => arg.properties.every((p) => {
        if (p.type !== 'ObjectProperty' || p.computed) return false;
        if ((p.key.name ?? p.key.value) !== field) return true;
        return p.value.type === 'CallExpression' && boundTo(A, p.value.callee, home, name);
    }));
};
// A post or a mail a name holds goes out as it was built: every read of it is the payload itself, a spread into one, or
// handed to a function whose parameter is likewise — no alias, no member read, nothing that could change it unseen.
const sealedFor = (A, b, seen = new Set()) => {
    if (!b || seen.has(b.decl)) return true;
    seen.add(b.decl);
    return b.refs.every((r) => {
        if (r.parent.type === 'SpreadElement') return A.parentOf.get(r.parent)?.type === 'ObjectExpression';
        if (r.parent.type !== 'CallExpression' || r.key !== 'arguments') return false;
        if (Object.values(SENDERS).some((s) => senderOf(A, r.parent.callee, s))) return true;
        const fn = r.parent.callee.type === 'Identifier' ? A.fnOf(A.at(r.parent.callee)) : null;
        const index = r.parent.arguments.indexOf(r.node);
        const p = fn && argAt(r.parent, index) === r.node ? A.all.find((x) => x.kind === 'param' && x.fn === fn && x.index === index) : null;
        return !!p && !p.unknown && !p.mutated && !p.assigns.length && !!A.callsOf(fn) && sealedFor(A, p, seen);
    });
};
const slackBuilt = (A, e, seen = new Set()) => {
    if (!e || seen.has(e.start)) return false;
    seen.add(e.start);
    if (e.type === 'ConditionalExpression') return slackBuilt(A, e.consequent, seen) && slackBuilt(A, e.alternate, seen);
    if (e.type === 'Identifier') { const b = A.at(e); return A.steady(b) && sealedFor(A, b) && slackBuilt(A, b.init, seen); }
    if (e.type !== 'CallExpression') return false;
    const c = e.callee;
    if (c.type === 'Identifier') return SLACK_BUILDERS.some(([home, name]) => boundTo(A, c, home, name));
    return c.type === 'MemberExpression' && boundTo(A, c.object, 'netlify/functions/send-slack.mjs', 'slackTemplates') && templateKeyOk(A, c);
};
// A named send: how many sends its payload's words name, why each is held, and a hash of the top-level statement it
// stands in (its function, as written) — a change there is a new place to look at, so the guard asks again.
const SLACK_NAMED = {
    'netlify/functions/send-slack.mjs': {
        '{ webhookUrl, text, blocks }': [1, "sendSlackToOrg handing on what its own caller built — each caller held here (read again §0.344: only its ending told to a caller's place)", '4e21d77e1b'],
        // The Admin's test to a typed Slack URL: the test template alone, spread beside the URL (state §0.336 — the body's
        // own text and blocks are refused); its other half, to the saved webhook, is a template call the guard reads.
        '{ webhookUrl: url, ...slackTemplates.test({ orgName }) }': [1, "the Admin's test post to the Slack URL typed in Configure Slack: slackTemplates.test alone, the org's name read by the caller's org (state §0.336)", 'dca2d05aed'],
    },
};
// A mail: an emailTemplates.* call (by its name or its key), a const set to one, or an object whose html is a piece SCAN
// holds and whose spreads are mails; a parameter by its every call, its function called and nothing else.
const templateCall = (A, e) => {
    if (e?.type !== 'CallExpression') return false;
    const c = e.callee;
    if (c.type === 'MemberExpression') return boundTo(A, c.object, 'netlify/functions/send-email.mjs', 'emailTemplates') && templateKeyOk(A, c) && markupArgsHeld(A, c, e);
    if (c.type === 'Identifier') {
        const b = A.at(c);
        return A.steady(b) && b.init.type === 'MemberExpression' && boundTo(A, b.init.object, 'netlify/functions/send-email.mjs', 'emailTemplates')
            && templateKeyOk(A, b.init) && markupArgsHeld(A, b.init, e);
    }
    return false;
};
function mailHeld(A, markupish, e, seen = new Set()) {
    if (!e || seen.has(e.start)) return false;
    seen.add(e.start);
    if (templateCall(A, e)) return true;
    if (e.type === 'ConditionalExpression') return mailHeld(A, markupish, e.consequent, seen) && mailHeld(A, markupish, e.alternate, seen);
    if (e.type === 'ObjectExpression') {
        // Every html key it names held, and every spread a mail (a spread after the html could stand in for it).
        return e.properties.every((p) => {
            if (p.type === 'SpreadElement') return mailHeld(A, markupish, p.argument, seen);
            if (p.type !== 'ObjectProperty' || p.computed) return false;
            const key = p.key.name ?? p.key.value;
            return key !== 'html' || htmlHeld(A, markupish, p.value, new Set(seen));
        });
    }
    if (e.type === 'Identifier') {
        const b = A.at(e);
        if (A.steady(b)) return sealedFor(A, b) && mailHeld(A, markupish, b.init, seen);
        if (b?.kind === 'param' && !b.unknown && !b.assigns.length && !b.mutated && !b.dflt && sealedFor(A, b)) {
            const calls = A.callsOf(b.fn);
            return !!calls?.length && calls.every((c) => { const a = argAt(c, b.index); return !!a && mailHeld(A, markupish, a, new Set(seen)); });
        }
    }
    return false;
}
// The html of a mail, by its shape — every way it can come out held: a literal; a piece SCAN asks every value of (a
// template, a '+' chain or a join, replace or concat that writes a tag); each side of a branch or a fallback; a const
// set to one; a const object's member as made and never changed; a local function's every return; or the html an
// emailTemplates.* call handed back, taken by its own key.
function htmlHeld(A, markupish, e, seen = new Set()) {
    if (!e || seen.has(e.start)) return false;
    seen.add(e.start);
    switch (e.type) {
        case 'StringLiteral': return true;
        case 'TemplateLiteral': return e.expressions.length === 0 || markupish(e);
        case 'TaggedTemplateExpression': return markupish(e);
        case 'BinaryExpression': return e.operator === '+' && markupish(e);
        case 'ConditionalExpression': return htmlHeld(A, markupish, e.consequent, seen) && htmlHeld(A, markupish, e.alternate, seen);
        case 'LogicalExpression': return htmlHeld(A, markupish, e.left, seen) && htmlHeld(A, markupish, e.right, seen);
        case 'Identifier': {
            const b = A.at(e);
            if (A.steady(b)) return htmlHeld(A, markupish, b.init, seen);
            return b?.kind === 'pattern' && b.key === 'html' && !b.unknown && !b.mutated && !b.assigns.length && !!b.init && templateCall(A, b.init);
        }
        case 'MemberExpression': {
            const o = e.object.type === 'Identifier' ? A.at(e.object) : null;
            const k = memberName(e);
            const p = A.steady(o) && o.init.type === 'ObjectExpression' && k !== null && A.readOnly(o) ? lastProp(o.init, k) : null;
            return !!p && htmlHeld(A, markupish, p.value, seen);
        }
        case 'CallExpression': {
            const c = e.callee;
            if (c.type === 'Identifier') { const fn = A.fnOf(A.at(c)); return !!fn && returnsOf(fn).every((r) => htmlHeld(A, markupish, r, seen)); }
            return ['join', 'replace', 'replaceAll', 'concat'].includes(memberName(c)) && markupish(e);
        }
        default: return false;
    }
}
// A sender read other than as the callee of a call (an alias, `.call`, `.apply`, handed to forEach, re-exported) or
// loaded by import(): a send the wiring would never see.
const strayRefs = (A) => {
    const out = [];
    for (const b of A.all) {
        for (const [home, names] of Object.values(SENDERS)) {
            const own = b.kind === 'import' && b.source === home && (names.includes(b.imported) || b.imported === '*');
            const self = A.f === home && b.kind === 'fn' && b.scope[0] === A.program.start && names.includes(b.name);
            if (!own && !self) continue;
            for (const r of b.refs) {
                if (r.parent.type === 'CallExpression' && r.key === 'callee') continue;
                if (b.imported === '*' && /^(MemberExpression|OptionalMemberExpression)$/.test(r.parent.type) && r.key === 'object') {
                    const m = memberName(r.parent);
                    const up = A.parentOf.get(r.parent);
                    if (m !== null && (!names.includes(m) || (up?.type === 'CallExpression' && up.callee === r.parent))) continue;
                }
                out.push(`${A.f}:${r.node.loc.start.line} ${A.text(r.parent).slice(0, 90)}`);
            }
        }
    }
    walkTree(A.program, (n) => {
        if (n.type === 'ImportExpression' || (n.type === 'CallExpression' && n.callee.type === 'Import')) {
            const spec = n.type === 'ImportExpression' ? n.source : n.arguments[0];
            const to = spec?.type === 'StringLiteral' ? resolvePath(A.f, spec.value) : null;
            if (to === null || Object.values(SENDERS).some(([home]) => home === to)) out.push(`${A.f}:${n.loc.start.line} ${A.text(n).slice(0, 90)}`);
        }
    });
    return out;
};
const MAIL_NAMED = {
    'netlify/functions/send-email.mjs': {
        '{ to, subject, html }': [1, "the internal sender's own template, looked up by its own key and never one of MARKUP_FIELDS — a type no template has, 'constructor' or reportDelivery a 400 (EMAIL's internal-sender test)", 'b9872a054f'],
    },
    'netlify/functions/_approvalMail.mjs': {
        '{ to: u.email, ...mail }': [1, "each `mail` an emailTemplates.quoteWaiting or quoteDecided call, built into `sends` above (read by hand: the two pushes)", '9440fadb0c'],
    },
};
test('WIRING: every Slack post and every mail the server sends is built where the tests render or SCAN holds it, or named with why', () => {
    const files = [...filesUnder('netlify/functions', /\.mjs$/), ...filesUnder('src/utils', /\.js$/)];
    const bad = [], seen = {};
    const count = { slack: 0, mail: 0 };
    for (const f of files) {
        const A = analyse(f, read(f));
        const { markupish } = scanSource(f, A.src, NAMED[f] || {}, A);
        bad.push(...strayRefs(A).map((x) => `stray ${x}`));
        walkTree(A.program, (n, anc) => {
            if (n.type !== 'CallExpression') return;
            for (const [kind, sender] of Object.entries(SENDERS)) {
                const name = senderOf(A, n.callee, sender);
                if (!name) continue;
                const payload = name === 'sendSlackToOrg' ? n.arguments[1] : n.arguments[0];
                count[kind] += 1;
                const top = anc[1] || n;
                const around = createHash('sha1').update(A.src.slice(top.start, top.end)).digest('hex').slice(0, 10);
                if (payload && (kind === 'slack' ? slackBuilt(A, payload) : mailHeld(A, markupish, payload))) continue;
                const key = payload ? A.text(payload) : '(none)';
                const named = (kind === 'slack' ? SLACK_NAMED : MAIL_NAMED)[f]?.[key];
                if (named && named[2] !== around) { bad.push(`${kind} ${f}:${n.loc.start.line} ${key.slice(0, 60)} — named, but the code around it changed: read what builds it again, then set its hash to '${around}'`); continue; }
                if (named) { seen[`${kind} ${f} ${key}`] = (seen[`${kind} ${f} ${key}`] || 0) + 1; continue; }
                bad.push(`${kind} ${f}:${n.loc.start.line} ${key.slice(0, 100)}`);
            }
        });
    }
    assert.deepEqual(bad, [], `sent where no test renders or holds it:\n  ${bad.join('\n  ')}`);
    for (const [kind, table] of [['slack', SLACK_NAMED], ['mail', MAIL_NAMED]]) {
        for (const [f, names] of Object.entries(table)) for (const [k, [uses]] of Object.entries(names)) {
            assert.equal(seen[`${kind} ${f} ${k}`] || 0, uses, `${f}: ${k} — sent ${seen[`${kind} ${f} ${k}`] || 0} times, named for ${uses}`);
        }
    }
    // A floor stands at its count, raised by the batch that adds to it.
    assert.ok(count.slack >= 14, `the posts read: ${count.slack}`);
    assert.ok(count.mail >= 16, `the mails read: ${count.mail}`);
});

test('WIRING: the wiring itself — what it finds and what it passes, on made-up sources', () => {
    const SL = "import { sendSlackToOrg, slackTemplates } from './send-slack.mjs';\n";
    const ML = "import { sendEmail, emailTemplates } from './send-email.mjs';\n";
    const verdict = (code) => {
        const A = analyse('netlify/functions/probe.mjs', code);
        const { markupish } = scanSource(A.f, A.src, {}, A);
        const out = [];
        walkTree(A.program, (n) => {
            if (n.type !== 'CallExpression') return;
            for (const [kind, sender] of Object.entries(SENDERS)) {
                const name = senderOf(A, n.callee, sender);
                if (!name) continue;
                const payload = name === 'sendSlackToOrg' ? n.arguments[1] : n.arguments[0];
                out.push(kind === 'slack' ? slackBuilt(A, payload) : mailHeld(A, markupish, payload));
            }
        });
        return [...out, ...strayRefs(A).map(() => 'stray')];
    };
    // Slack: held — a template, a const set to one, a conditional of two; found — a literal post, one rebound, mutated,
    // a builder bound to something else, a sender under another name or a namespace.
    assert.deepEqual(verdict(SL + 'sendSlackToOrg(o, slackTemplates.won(d));'), [true]);
    assert.deepEqual(verdict(SL + 'const msg = slackTemplates.won(d); sendSlackToOrg(o, msg);'), [true]);
    assert.deepEqual(verdict(SL + 'sendSlackToOrg(o, x ? slackTemplates.won(d) : slackTemplates.lost(d));'), [true]);
    assert.deepEqual(verdict(SL + 'sendSlackToOrg(o, { text: name });'), [false]);
    assert.deepEqual(verdict(SL + 'function a(r) { const msg = { text: r.body.text }; return sendSlackToOrg(o, msg); } function b(d) { const msg = slackTemplates.won(d); return sendSlackToOrg(o, msg); }'), [false, true], 'two consts of one name, each its own');
    assert.deepEqual(verdict(SL + 'let msg = slackTemplates.won(d); msg = { text: name }; sendSlackToOrg(o, msg);'), [false], 'rebound');
    assert.deepEqual(verdict(SL + 'const msg = slackTemplates.won(d); msg.text = name; sendSlackToOrg(o, msg);'), [false], 'a member written');
    assert.deepEqual(verdict(SL + "const msg = slackTemplates.won(d); msg.blocks.push({ type: 'section' }); sendSlackToOrg(o, msg);"), [false], 'a block pushed');
    assert.deepEqual(verdict("import { sendSlackToOrg } from './send-slack.mjs'; const slackTemplates = { x: (n) => ({ text: n }) }; sendSlackToOrg(o, slackTemplates.x(name));"), [false], 'templates of its own');
    assert.deepEqual(verdict(SL + 'const automationSlackMessage = (n) => ({ text: n }); sendSlackToOrg(o, automationSlackMessage(name));'), [false], 'a builder of its own');
    assert.deepEqual(verdict("import { sendSlackToOrg as post } from './send-slack.mjs'; post(o, { text: name });"), [false], 'the sender under another name');
    assert.deepEqual(verdict("import * as slack from './send-slack.mjs'; slack.sendSlackToOrg(o, { text: name });"), [false], 'the sender as a namespace member');
    assert.deepEqual(verdict('const sendSlackToOrg = () => {}; sendSlackToOrg(o, { text: name });'), [], 'a function of the same name is not the sender');
    // Mail: held — a template by name or key, spread; a const; a conditional; a param whose every call is one; html a
    // tagged piece; the html a template handed back. Found — a tagless html, a raw spread, a param also passed along.
    assert.deepEqual(verdict(ML + 'sendEmail({ to, ...emailTemplates.won(d) });'), [true]);
    assert.deepEqual(verdict(ML + "sendEmail({ to, ...emailTemplates['won'](d) });"), [true]);
    assert.deepEqual(verdict(ML + "function m(kind) { return sendEmail({ to, ...emailTemplates[kind](d) }); } m('won'); m('lost');"), [true], 'a key every call names');
    assert.deepEqual(verdict(ML + 'const tpl = x ? emailTemplates.a(d) : emailTemplates.b(d); sendEmail({ to, ...tpl, fromName });'), [true]);
    assert.deepEqual(verdict(ML + 'const mail = async (msg) => { await sendEmail({ to, ...msg }); }; mail(emailTemplates.a(d)); mail({ subject, html: `<p>${x}</p>` });'), [true]);
    assert.deepEqual(verdict(ML + 'const tpl = emailTemplates.a(d); const mail = (m) => sendEmail({ to, ...m }); mail(tpl);'), [true], 'handed to a mailer that sends it as it is');
    assert.deepEqual(verdict(ML + 'const fn = emailTemplates.won; const { subject, html } = fn(data); sendEmail({ to, subject, html });'), [true]);
    assert.deepEqual(verdict(ML + 'const html = `<p>hi</p>`; sendEmail({ to, subject, html });'), [true]);
    assert.deepEqual(verdict(ML + "sendEmail({ to, subject, html: x ? '<p>a</p>' : `<p>${b}</p>` });"), [true], 'each side a piece');
    assert.deepEqual(verdict(ML + "const o = { body: '<p>hi</p>' }; sendEmail({ to, subject, html: o.body });"), [true], "a const object's member as made");
    assert.deepEqual(verdict(ML + "sendEmail({ to, subject, text: 'plain' });"), [true], 'a text mail has no HTML');
    assert.deepEqual(verdict(ML + 'sendEmail({ to, subject, html: note });'), [false], 'a tagless html');
    assert.deepEqual(verdict(ML + 'sendEmail({ to, subject, html: `${greeting},\n\n${note}` });'), [false], 'a tagless template');
    assert.deepEqual(verdict(ML + 'sendEmail({ to, ...req.body });'), [false], 'a raw spread');
    assert.deepEqual(verdict(ML + 'const mail = (msg) => sendEmail({ to, ...msg }); mail(emailTemplates.a(d)); xs.forEach(mail);'), [false], 'a param whose function is passed along');
    assert.deepEqual(verdict(ML + 'let { html } = emailTemplates.a(d); html = note; sendEmail({ to, html });'), [false], 'the html rebound');
    // Found: a key nothing holds, or one every object answers ('constructor' hands its argument back); a field other than
    // the html taken as the html.
    assert.deepEqual(verdict(ML + 'sendEmail({ to, ...emailTemplates[kind](d) });'), [false], 'a computed key nothing holds');
    assert.deepEqual(verdict(ML + "sendEmail({ to, ...emailTemplates['constructor'](req.body) });"), [false], "'constructor'");
    assert.deepEqual(verdict(ML + 'sendEmail({ to, ...emailTemplates.constructor(req.body) });'), [false], "'constructor' by name");
    assert.deepEqual(verdict(ML + "function m(kind) { return sendEmail({ to, ...emailTemplates[kind](d) }); } m('won'); m('constructor');"), [false], "a call naming 'constructor'");
    assert.deepEqual(verdict(ML + 'const fn = emailTemplates[type]; const { subject, html } = fn(data); sendEmail({ to, subject, html });'), [false], 'a template by a key from elsewhere');
    assert.deepEqual(verdict(ML + "const { subject: html } = emailTemplates.a(d); sendEmail({ to, subject: 'x', html });"), [false], 'the subject taken as the html');
    assert.deepEqual(verdict(ML + "const { text: html } = emailTemplates.a(d); sendEmail({ to, subject: 'x', html });"), [false], 'the text taken as the html');
    // Found: an html held only in part — a raw branch, a raw fallback, a member written since, a builder with a raw return.
    assert.deepEqual(verdict(ML + "sendEmail({ to, subject, html: x ? '<p>hi</p>' : note });"), [false], 'a raw branch');
    assert.deepEqual(verdict(ML + 'sendEmail({ to, subject, html: x ? `<p>${escapeHtml(a)}</p>` : req.body.html });'), [false], 'a raw branch beside a piece');
    assert.deepEqual(verdict(ML + "sendEmail({ to, subject, html: note || '<p>none</p>' });"), [false], 'a raw fallback');
    assert.deepEqual(verdict(ML + "const h = x ? '<p>hi</p>' : note; sendEmail({ to, subject, html: h });"), [false], 'a raw branch, through a const');
    assert.deepEqual(verdict(ML + "const o = { body: '<p>hi</p>' }; o.body = note; sendEmail({ to, subject, html: o.body });"), [false], 'a member written since');
    assert.deepEqual(verdict(ML + "function body(n) { return n ? '<p>none</p>' : n; } sendEmail({ to, subject, html: body(note) });"), [false], 'a builder with a raw return');
    // Found: a mail changed out of sight — in the mailer, through an alias, by a function it is handed to; a post likewise.
    assert.deepEqual(verdict(ML + 'const mail = (msg) => { msg.html = note; return sendEmail({ to, ...msg }); }; mail(emailTemplates.a(d));'), [false], 'the mailer writes its html');
    assert.deepEqual(verdict(ML + 'const mail = (msg) => { Object.assign(msg, { html: note }); return sendEmail({ to, ...msg }); }; mail(emailTemplates.a(d));'), [false], 'the mailer assigns over it');
    assert.deepEqual(verdict(ML + 'const tpl = emailTemplates.a(d); const t2 = tpl; t2.html = note; sendEmail({ to, ...tpl });'), [false], 'written through an alias');
    assert.deepEqual(verdict(ML + 'const tpl = emailTemplates.a(d); fix(tpl); sendEmail({ to, ...tpl });'), [false], 'handed to a function that may write it');
    assert.deepEqual(verdict(SL + "const msg = slackTemplates.won(d); const { blocks } = msg; blocks.push({ type: 'section', text: { type: 'mrkdwn', text: name } }); sendSlackToOrg(o, msg);"), [false], "a post's blocks taken out and pushed");
    assert.deepEqual(verdict(SL + "const msg = slackTemplates.won(d); const b = msg.blocks; b[0] = { type: 'section', text: { type: 'mrkdwn', text: name } }; sendSlackToOrg(o, msg);"), [false], "a post's block written through a member read");
    assert.deepEqual(verdict(SL + "sendSlackToOrg(o, slackTemplates['constructor'](req.body));"), [false], "Slack's 'constructor' likewise");
    // A template that takes rendered markup: held only where its field is its renderer's call, bound to its module.
    const RD = "import { deliveryHtmlTable } from '../../src/utils/reportDelivery.js';\n";
    assert.deepEqual(verdict(ML + RD + 'sendEmail({ to, ...emailTemplates.reportDelivery({ name, tableHtml: deliveryHtmlTable(t) }) });'), [true], 'its renderer');
    assert.deepEqual(verdict(ML + RD + 'const tpl = emailTemplates.reportDelivery({ name, tableHtml: deliveryHtmlTable(t) }); sendEmail({ to, ...tpl });'), [true], 'through a const');
    assert.deepEqual(verdict(ML + 'sendEmail({ to, ...emailTemplates.reportDelivery({ name, tableHtml: req.body.note }) });'), [false], 'a raw table');
    assert.deepEqual(verdict(ML + 'sendEmail({ to, ...emailTemplates.reportDelivery({ name, ...d }) });'), [false], 'a spread that may hold one');
    assert.deepEqual(verdict(ML + 'sendEmail({ to, ...emailTemplates.reportDelivery(d) });'), [false], 'an argument not read');
    assert.deepEqual(verdict(ML + 'const deliveryHtmlTable = (t) => t; sendEmail({ to, ...emailTemplates.reportDelivery({ tableHtml: deliveryHtmlTable(x) }) });'), [false], 'a renderer of its own');
    assert.deepEqual(verdict(ML + "function m(k) { return sendEmail({ to, ...emailTemplates[k]({ tableHtml: note }) }); } m('won'); m('reportDelivery');"), [false], 'a key that may be it');
    // Found: a sender read other than as a call's callee, or loaded by import() — a send the wiring would not see.
    assert.deepEqual(verdict(ML + 'const send = sendEmail; send({ to, html: note });'), ['stray'], 'aliased');
    assert.deepEqual(verdict(ML + 'sendEmail.call(null, { to, html: note });'), ['stray'], 'by .call');
    assert.deepEqual(verdict(ML + 'sendEmail.apply(null, [{ to, html: note }]);'), ['stray'], 'by .apply');
    assert.deepEqual(verdict(ML + 'msgs.forEach(sendEmail);'), ['stray'], 'handed to forEach');
    assert.deepEqual(verdict(SL + 'sendSlackToOrg.call(null, o, { text: name });'), ['stray'], "Slack's by .call");
    assert.deepEqual(verdict("import * as m from './send-email.mjs'; const f = m.sendEmail; f({ to, html: note });"), ['stray'], "a namespace's sender aliased");
    assert.deepEqual(verdict("async function f() { const { sendEmail } = await import('./send-email.mjs'); sendEmail({ to, html: note }); }"), ['stray'], 'loaded by import()');
    assert.deepEqual(verdict('async function f(p) { const m = await import(p); }'), ['stray'], 'import() of a path not read');
});

// ── SCAN ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
// The tags a piece of HTML writes — every element of HTML, and SVG's and MathML's a chart might use. A '<' that opens
// none of these (a comparison, "<uuid>" in a log, a Slack link's "<url|words>") is not markup.
const TAGS = [
    'a', 'abbr', 'address', 'area', 'article', 'aside', 'audio', 'b', 'base', 'bdi', 'bdo', 'big', 'blockquote', 'body', 'br',
    'button', 'canvas', 'caption', 'center', 'cite', 'code', 'col', 'colgroup', 'data', 'datalist', 'dd', 'del', 'details',
    'dfn', 'dialog', 'div', 'dl', 'dt', 'em', 'embed', 'fieldset', 'figcaption', 'figure', 'font', 'footer', 'form', 'h[1-6]',
    'head', 'header', 'hgroup', 'hr', 'html', 'i', 'iframe', 'img', 'input', 'ins', 'kbd', 'label', 'legend', 'li', 'link',
    'main', 'map', 'mark', 'menu', 'meta', 'meter', 'nav', 'nobr', 'noscript', 'object', 'ol', 'optgroup', 'option', 'output',
    'p', 'picture', 'pre', 'progress', 'q', 'rp', 'rt', 'ruby', 's', 'samp', 'script', 'search', 'section', 'select', 'slot',
    'small', 'source', 'span', 'strike', 'strong', 'style', 'sub', 'summary', 'sup', 'svg', 'table', 'tbody', 'td', 'template',
    'textarea', 'tfoot', 'th', 'thead', 'time', 'title', 'tr', 'track', 'tspan', 'tt', 'u', 'ul', 'var', 'video', 'wbr',
    // SVG's and MathML's, should a chart ever be mailed
    'text', 'g', 'rect', 'path', 'line', 'polyline', 'polygon', 'circle', 'ellipse', 'foreignObject', 'math', 'image', 'use',
].join('|');
const TAG_SOURCE = `<\\/?(?:${TAGS})(?=[\\s>/])`;
const TAG = new RegExp(TAG_SOURCE, 'i');
// What the HTML pieces interpolate that the scan cannot hold by its own reading: each a name, in its file, how many times
// it is read there (a new read is a new place to look at), and why it is safe there.
const NAMED = {
    // A print page (state §0.334): its caller's constant CSS and the body it built — tests/print-links.test.mjs PRINT holds
    // every call's, the style a module constant, every value in the body escaped.
    'src/utils/printWindow.js': {
        style: [1, "a print page's style: each caller's module constant (tests/print-links.test.mjs PRINT)"],
        body: [1, "a print page's body: each caller's markup, every value escaped (tests/print-links.test.mjs PRINT)"],
    },
    'netlify/functions/send-email.mjs': {
        tableHtml: [1, 'deliveryHtmlTable (src/utils/reportDelivery.js) handed in by report-deliveries.mjs — every cell escaped, a piece this scan holds there'],
    },
    'netlify/functions/lead-intake.mjs': {
        'f.key': [6, 'a field key of INTAKE_FIELDS — the code\'s own constant'],
        'f.max': [2, 'a length of INTAKE_FIELDS — the code\'s own number'],
        HONEYPOT_FIELD: [1, "src/utils/webToLead.js's own constant, 'website' — the honeypot input's name"],
    },
};
// The escapes, by the module a file takes them from (resolved from its own path) and the name it exports them by: the one
// module, and the two files that re-export it under the names their callers already used. A name is an escape only when
// it is bound to one of these where it is read — never by the name alone (src/utils/reportPrompt.js's own `esc` escapes
// a regex, not HTML). In the module itself, its own two.
const ESCAPE_HOME = 'src/utils/escapeMarkup.js';
const ESCAPE_SOURCES = { [ESCAPE_HOME]: ['escapeHtml', 'escapeHtmlLines'], 'src/utils/customerNotifications.js': ['esc'], 'src/utils/historyFeed.js': ['escapeHtml'] };
const plusPieces = (n) => (n.type === 'BinaryExpression' && n.operator === '+' ? [...plusPieces(n.left), ...plusPieces(n.right)] : [n]);
const quasiText = (t) => t.quasis.map((q) => q.value.cooked ?? q.value.raw).join('');
const literalText = (p) => (p.type === 'StringLiteral' ? p.value : p.type === 'TemplateLiteral' ? quasiText(p) : '');
// A tag whose name is a value: `</${level}>` closing one; `<${tag}` opening one where a tag can open — the template's
// start, after a tag's '>' or a line break, a literal name (`<${'b'}>`), or with an attribute after it. An address's
// `Name <${email}>` (a word or a value and a space before it: a From line, plain text) and a Slack link's
// `<${url}|words>` are not one.
const cookedOf = (q) => q.value.cooked ?? q.value.raw;
// Is the value at quasi index i (between quasis i and i + 1) where a tag's name goes — just after a '<' or '</'?
const atTagName = (t, i) => {
    const before = cookedOf(t.quasis[i]);
    const after = cookedOf(t.quasis[i + 1]);
    if (/<\/$/.test(before)) return true;
    if (!/<$/.test(before) || /^\|/.test(after)) return false;
    // An address: `Name <${email}>`, `${name} <${email}>` — a word, a value or a quote and a space before it, '>' the
    // template's own last text after it.
    return !(after === '>' && i + 1 === t.quasis.length - 1 && /(^|[^>\s])[ \t]+$/.test(before.slice(0, -1)));
};
const dynamicTag = (t) => t.quasis.slice(0, -1).some((q, i) => atTagName(t, i));
// A '+' chain's value where a tag's name goes: just after a literal piece ending in '<' or '</'.
const plusTagNames = (parts) => parts.filter((p, i) => i > 0 && !isLiteralPiece(p) && isLiteralPiece(parts[i - 1]) && /<\/?$/.test(literalText(parts[i - 1])));
// A replacement written into escaped text: none of its '<' but a whole tag's ('<br>'), never beside a group it hands
// back ('$1', '$&', '$<name>'), no '>' or quote outside one — '<' + escaped text is a tag of the escaped text's naming.
const TAG_AT = new RegExp(`^${TAG_SOURCE}`, 'i');
const wholeTags = (s) => !/\$([0-9&`'<]|$)/.test(s) && (s.match(/<[^<>]*>/g) || []).every((t) => TAG_AT.test(t)) && !/[<>"']/.test(s.replace(/<[^<>]*>/g, ''));
// A pattern written so it may match an entity's characters: '&', ';', '#', any character, a class it cannot read, a
// look around, or an escape naming a character by its code.
const PATTERN_REFUSED = /[&;#.]|\\[xuWSDdwbBpPck0-9]|\[\^|\(\?[=!<]/;
// A string pattern over part of an entity: any alignment of it against one, the characters they share alike.
const overEntity = (s) => s !== '' && ['&amp;', '&lt;', '&gt;', '&quot;', '&#39;'].some((x) => {
    for (let k = 1 - s.length; k < x.length; k++) {
        let shared = 0, alike = true;
        for (let j = 0; j < s.length; j++) { const at = k + j; if (at >= 0 && at < x.length) { shared += 1; if (s[j] !== x[at]) { alike = false; break; } } }
        if (alike && shared) return true;
    }
    return false;
});
// A pattern's match over part of an escape's entity: each entity alone and between neighbours (a letter, a digit, a
// space, a line break, a ';', a '&'), asked whether any match touches it.
const ENTITY_PROBES = ['&amp;', '&lt;', '&gt;', '&quot;', '&#39;'].flatMap((x) => ['', 'b', 'x', '0', ' ', '\n', ';', '&', 'lt;']
    .flatMap((c) => [[`${c}${x}${c}`, c.length, c.length + x.length], [`${x}${c}`, 0, x.length], [`${c}${x}`, c.length, c.length + x.length]]));
const overlaps = (probe, from, to, pattern) => {
    if (typeof pattern === 'string') { for (let i = probe.indexOf(pattern); i >= 0; i = probe.indexOf(pattern, i + 1)) if (i < to && i + pattern.length > from) return true; return false; }
    for (const m of probe.matchAll(pattern)) {
        const end = m.index + m[0].length;
        if (m[0].length ? m.index < to && end > from : m.index > from && m.index < to) return true;
    }
    return false;
};
// A method that hands back its receiver's text, or its arguments' (a piece of markup stays one through it).
const STRING_SAME = new Set(['join', 'concat', 'replace', 'replaceAll', 'trim', 'trimEnd', 'trimStart', 'slice', 'filter', 'toLowerCase',
    'toUpperCase', 'toLocaleLowerCase', 'toLocaleUpperCase', 'padStart', 'padEnd', 'repeat', 'normalize', 'substring', 'substr', 'toString',
    'valueOf', 'at', 'charAt', 'flat', 'reverse', 'sort', 'toSorted', 'toReversed', 'with', 'splice', 'toSpliced']);
const isLiteralPiece = (p) => p.type === 'StringLiteral' || (p.type === 'TemplateLiteral' && p.expressions.length === 0);
const notHtmlTag = (tag, text) => /^sql\b/.test(text(tag));   // drizzle's sql`…` is a query, not HTML

function scanSource(f, src, named = NAMED[f] || {}, given = null) {
    const A = given || analyse(f, src);
    const { program, all, at, text, fnOf, callsOf } = A;
    const used = new Map();
    const bad = new Map();
    let pieces = 0;
    const flag = (e) => bad.set(e.start, `${f}:${e.loc.start.line} \${${text(e).slice(0, 90)}}`);
    const isEscape = (b, depth = 0) => {
        if (!b || depth > 5 || b.unknown || b.assigns.length || b.mutated) return false;
        if (b.kind === 'import') return (ESCAPE_SOURCES[b.source] || []).includes(b.imported);
        if (f === ESCAPE_HOME && b.kind === 'var' && b.constant && b.scope[0] === program.start && ESCAPE_SOURCES[ESCAPE_HOME].includes(b.name)) return true;
        if (b.kind === 'var' && b.constant && b.init?.type === 'Identifier') return isEscape(at(b.init), depth + 1);
        return false;
    };
    // Cycles (a builder that reads itself) are taken as held: every other path to them is still asked. Each question has
    // its own key — a function's returns and its parameter are two questions, never one.
    // Each answer is kept once it is known — one reached without leaning on a question still open (a cycle's stand-in
    // answer) — so a chain of helpers each calling the one before is read once a helper, never once a path.
    const busy = new Set();
    const known = new Map();
    let leaned = false;
    const held = (key, ask, cycle = true) => {
        if (known.has(key)) return known.get(key);
        if (busy.has(key)) { leaned = true; return cycle; }
        const outer = leaned;
        leaned = false;
        busy.add(key);
        try {
            const answer = ask();
            if (!leaned) known.set(key, answer);
            return answer;
        } finally { busy.delete(key); leaned = outer || leaned; }
    };
    // Does this expression carry markup — a tag in its own text, a dynamic tag, or a value that does (a variable, a
    // parameter or its default, a destructured name, a local function's return, an awaited one, a member of an object
    // (as made or written since), an element, one pushed, a reduce's seed)? Cycles carry none. Each question is keyed by
    // the binding it asks of — never by a name and a place two bindings can share.
    const returnsMarkup = (fn) => !!fn && held(`markup returns ${fn.start}`, () => returnsOf(fn).some(markupish), false);
    const callbackFn = (cb) => (cb && (FN.test(cb.type) ? cb : cb.type === 'Identifier' ? fnOf(at(cb)) : null));
    const isReduce = (call) => /^reduce(Right)?$/.test(memberName(call.callee) || '');
    const reduceMarkup = (call) => markupish(call.arguments[1]) || returnsMarkup(callbackFn(call.arguments[0]));
    // The reduce calls a function is the callback of: written in place there, or passed by a name that holds it.
    const reducesOf = (fn) => {
        const up = A.parentOf.get(fn);
        const own = up?.type === 'CallExpression' && up.arguments[0] === fn && isReduce(up) ? [up] : [];
        return [...own, ...all.filter((x) => fnOf(x) === fn).flatMap((h) => h.refs)
            .filter((r) => r.parent.type === 'CallExpression' && r.parent.arguments[0] === r.node && isReduce(r.parent)).map((r) => r.parent)];
    };
    const written = (b) => A.memberWrites(b).some((w) => w.values.some(markupish));
    function markupish(e) {
        if (!e) return false;
        switch (e.type) {
            case 'StringLiteral': return TAG.test(e.value);
            case 'TemplateLiteral': return TAG.test(quasiText(e)) || dynamicTag(e) || e.expressions.some(markupish);
            case 'TaggedTemplateExpression': return !notHtmlTag(e.tag, text) && markupish(e.quasi);
            case 'BinaryExpression': { if (e.operator !== '+') return false; const parts = plusPieces(e); return TAG.test(parts.map(literalText).join('')) || plusTagNames(parts).length > 0 || parts.some(markupish); }
            case 'ConditionalExpression': return markupish(e.consequent) || markupish(e.alternate);
            case 'LogicalExpression': return markupish(e.left) || markupish(e.right);
            case 'AssignmentExpression': return markupish(e.right);
            case 'AwaitExpression': return markupish(e.argument);
            case 'SequenceExpression': return markupish(e.expressions[e.expressions.length - 1]);
            case 'ArrayExpression': return e.elements.some((x) => x && markupish(x.type === 'SpreadElement' ? x.argument : x));
            case 'ObjectExpression': return e.properties.some((q) => (q.type === 'SpreadElement' ? markupish(q.argument) : q.type === 'ObjectProperty' && markupish(q.value)));
            case 'Identifier': {
                const b = at(e);
                if (!b) return false;
                return held(`markup ${b.decl}`, () => (b.kind === 'var'
                    ? (!!b.init && !FN.test(b.init.type) && (markupish(b.init) || TAG.test(text(b.init)))) || b.assigns.some((a) => markupish(a.right)) || written(b)
                    : b.kind === 'param' ? (!!b.dflt && markupish(b.dflt)) || all.filter((x) => fnOf(x) === b.fn).flatMap((x) => x.calls).some((c) => markupish(c.arguments[b.index]))
                        || (b.index === 0 && reducesOf(b.fn).some(reduceMarkup)) || b.assigns.some((a) => markupish(a.right)) || written(b)
                        : b.kind === 'pattern' ? (!!b.init && markupish(b.init)) || b.assigns.some((a) => markupish(a.right)) || written(b)
                            : false), false);
            }
            case 'CallExpression': {
                const c = e.callee;
                if (c.type === 'Identifier') return returnsMarkup(fnOf(at(c)));
                const m = memberName(c);
                if (m === 'map' || m === 'flatMap') return returnsMarkup(callbackFn(e.arguments[0]));
                if (m === 'reduce' || m === 'reduceRight') return reduceMarkup(e);
                if (STRING_SAME.has(m)) return markupish(c.object) || e.arguments.some(markupish);
                return false;
            }
            case 'MemberExpression': {
                const o = e.object.type === 'Identifier' ? at(e.object) : null;
                if (!o) return false;
                const k = memberName(e);
                const named = (q) => k === null || q.computed || (q.key.name ?? String(q.key.value)) === k;
                return held(`markup member ${o.decl} ${k}`, () => (o.kind === 'var' && o.init?.type === 'ObjectExpression'
                    && o.init.properties.some((q) => (q.type === 'SpreadElement' ? markupish(q.argument) : q.type === 'ObjectProperty' && named(q) && markupish(q.value))))
                    || A.memberWrites(o).some((w) => (k === null || memberName(w.member) === null || memberName(w.member) === k) && w.values.some(markupish)), false);
            }
            default: return false;
        }
    }
    // A callback a list is mapped through: an escape, or a function whose every return is safe.
    const callbackSafe = (cb) => {
        if (!cb) return false;
        if (cb.type === 'Identifier') { const b = at(cb); if (isEscape(b)) return true; const fn = fnOf(b); return !!fn && held(`returns ${fn.start}`, () => returnsOf(fn).every(safe)); }
        if (FN.test(cb.type)) return returnsOf(cb).every(safe);
        return false;
    };
    const namedOk = (e) => {
        const key = text(e);
        if (!Object.prototype.hasOwnProperty.call(named, key)) return false;
        used.set(key, (used.get(key) || new Set()).add(e.start));   // each read once, nested or not
        return true;
    };
    // A replace or replaceAll that cannot undo an escape: a pattern that matches no part of an entity the escape writes —
    // a string by every alignment against one; a regex spelled with none of what could reach one (PATTERN_REFUSED) and
    // matching none in the probes (`\x26lt;`, `.lt;` and `&(lt|gt);` each match '&lt;'). Its replacement writes no
    // '<' but a whole tag's (wholeTags).
    const patternSafe = (p) => {
        if (p?.type === 'StringLiteral') return p.value !== '' && !overEntity(p.value);
        if (p?.type !== 'RegExpLiteral' || PATTERN_REFUSED.test(p.pattern)) return false;
        let re;
        try { re = new RegExp(p.pattern, p.flags.replace(/[gy]/g, '') + 'g'); } catch { return false; }
        return !ENTITY_PROBES.some(([probe, from, to]) => overlaps(probe, from, to, re));
    };
    // Is what this expression renders safe in HTML?
    function safe(e) {
        switch (e.type) {
            case 'StringLiteral': case 'NumericLiteral': case 'BooleanLiteral': case 'NullLiteral': case 'UnaryExpression': return true;
            case 'TemplateLiteral': return e.expressions.every(safe);
            case 'TaggedTemplateExpression': return false;
            case 'AwaitExpression': return safe(e.argument);
            case 'ConditionalExpression': return safe(e.consequent) && safe(e.alternate);
            case 'LogicalExpression': return safe(e.left) && safe(e.right);
            case 'BinaryExpression': return e.operator === '+' ? safe(e.left) && safe(e.right) : true;   // a comparison, or a sum of numbers
            case 'Identifier': {
                if (e.name === 'undefined') return true;
                const b = at(e);
                if (b?.kind === 'var' && !(b.init && FN.test(b.init.type)) && !b.unknown && !b.mutated) {
                    if (held(`var ${b.node.start}`, () => (b.init ? safe(b.init) : b.assigns.length > 0) && b.assigns.every((a) => safe(a.right)))) return true;
                }
                if (b?.kind === 'param' && !b.unknown) {
                    const calls = callsOf(b.fn);
                    // A default is asked whatever the calls hand in: an argument that is undefined when it runs (a
                    // `void 0`, a branch, a name not always set) takes it as a missing one does.
                    if (calls?.length && held(`param ${b.fn.start} ${b.index}`, () => b.assigns.every((a) => safe(a.right)) && (!b.dflt || safe(b.dflt)) && calls.every((c) => {
                        const arg = argAt(c, b.index);
                        return arg === undefined ? false : arg ? safe(arg) : true;
                    }))) return true;
                }
                return namedOk(e);
            }
            case 'CallExpression': {
                const c = e.callee;
                if (c.type === 'Identifier') {
                    const b = at(c);
                    if (isEscape(b)) return true;
                    const fn = fnOf(b);
                    if (fn && held(`returns ${fn.start}`, () => returnsOf(fn).every(safe))) return true;
                    return namedOk(e);
                }
                const m = memberName(c);
                if (m === 'join') {
                    const sepOk = e.arguments.length === 0 || safe(e.arguments[0]);
                    const o = c.object;
                    if (sepOk && o.type === 'CallExpression' && memberName(o.callee) === 'map' && callbackSafe(o.arguments[0])) return true;
                    if (sepOk && o.type === 'ArrayExpression' && o.elements.every((x) => x && x.type !== 'SpreadElement' && safe(x))) return true;
                }
                if ((m === 'replace' || m === 'replaceAll') && patternSafe(e.arguments[0]) && safe(c.object)) {
                    const r = e.arguments[1];
                    const into = (x) => safe(x) && (!isLiteralPiece(x) || wholeTags(literalText(x)));
                    if (r && (FN.test(r.type) ? returnsOf(r).every(into) : into(r))) return true;
                }
                if (m === 'concat' && safe(c.object) && e.arguments.every(safe) && !plusTagNames([c.object, ...e.arguments]).length) return true;
                if (m === 'toFixed') return true;   // a number's digits
                return namedOk(e);
            }
            case 'MemberExpression': {
                // A member of a const object literal, never changed — only read for its members or spread, no method of
                // it called — what its key holds there: the last of that name, no spread or computed key after it.
                const o = e.object.type === 'Identifier' ? at(e.object) : null;
                const k = memberName(e);
                if (A.steady(o) && o.init.type === 'ObjectExpression' && k !== null && A.readOnly(o)) {
                    const p = lastProp(o.init, k);
                    if (p && held(`member ${p.start}`, () => safe(p.value))) return true;
                }
                return namedOk(e);
            }
            default: return namedOk(e);
        }
    }
    // A tag's name written by a value: the code's own words only — a literal, a branch of two, a const or a parameter
    // every call hands one. Never escaped text: an escape leaves letters, '=' and spaces, so '<' + esc(t) is a tag (and its
    // attributes) of t's naming.
    function tagName(e) {
        if (!e) return false;
        if (isLiteralPiece(e)) return true;
        if (e.type === 'ConditionalExpression') return tagName(e.consequent) && tagName(e.alternate);
        if (e.type !== 'Identifier') return false;
        const b = at(e);
        if (b?.kind === 'var' && !b.unknown && !b.mutated && !(b.init && FN.test(b.init.type))) {
            return held(`tagname var ${b.decl}`, () => (b.init ? tagName(b.init) : b.assigns.length > 0) && b.assigns.every((a) => tagName(a.right)), false);
        }
        if (b?.kind === 'param' && !b.unknown) {
            const calls = callsOf(b.fn);
            return !!calls?.length && held(`tagname param ${b.decl}`, () => b.assigns.every((a) => tagName(a.right)) && (!b.dflt || tagName(b.dflt))
                && calls.every((c) => { const a = argAt(c, b.index); return a === undefined ? false : a ? tagName(a) : true; }), false);
        }
        return false;
    }
    // A member's text set to markup somewhere in the file (`o.html = '<p>'`): '+=' onto it is a piece.
    const markupMembers = new Set();
    walkTree(program, (n) => { if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && (TAG.test(text(n.right)) || markupish(n.right))) markupMembers.add(text(n.left)); });
    walkTree(program, (n, anc) => {
        const parent = anc[anc.length - 1];
        // `<p>${x}</p>`, `<${tag}>`, `${open}${x}` — a template that writes HTML (sql`…` is a query, not HTML)
        if (n.type === 'TemplateLiteral' && n.expressions.length && !(parent?.type === 'TaggedTemplateExpression' && notHtmlTag(parent.tag, text))
            && (TAG.test(quasiText(n)) || dynamicTag(n) || n.expressions.some(markupish))) {
            pieces += 1;
            n.expressions.forEach((e, i) => { if (atTagName(n, i) ? !tagName(e) : !safe(e)) flag(e); });
        }
        // '<p>' + x + '</p>', `<p>` + x, open + x, '<td' + ` style="x">` + x
        if (n.type === 'BinaryExpression' && n.operator === '+' && !(parent?.type === 'BinaryExpression' && parent.operator === '+')) {
            const parts = plusPieces(n);
            const names = plusTagNames(parts);
            if (TAG.test(parts.map(literalText).join('')) || names.length || parts.some(markupish)) {
                pieces += 1;
                for (const e of parts) if (!isLiteralPiece(e) && (names.includes(e) ? !tagName(e) : !safe(e))) flag(e);
            }
        }
        // html += x, o.html += x
        if (n.type === 'AssignmentExpression' && n.operator === '+=' && (markupish(n.right) || TAG.test(text(n.right))
            || (n.left.type === 'Identifier' && markupish(n.left)) || (n.left.type === 'MemberExpression' && markupMembers.has(text(n.left))))) {
            pieces += 1;
            if (!safe(n.right)) flag(n.right);
        }
        // x.replace(/\n/g, '<br>'), tpl.replace('{x}', y), '<p>'.concat(x), xs.join('<br>'), ['<p>', x].join(''),
        // rows.map((r) => `<li>…`).join(sep)
        if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression') {
            const how = memberName(n.callee);
            if (['replace', 'replaceAll', 'concat', 'join'].includes(how) && (n.arguments.some(markupish) || markupish(n.callee.object))) { pieces += 1; if (!safe(n)) flag(n); }
        }
    });
    const miscounted = Object.entries(named)
        .filter(([k, [uses]]) => (used.get(k)?.size || 0) !== uses)
        .map(([k, [uses]]) => `${k}: read ${used.get(k)?.size || 0}, named for ${uses}`);
    return { bad: [...bad.values()], pieces, miscounted, markupish };
}

test('SCAN: every HTML piece the server writes interpolates an escape, a literal, a held name or a named one', () => {
    const files = [...filesUnder('netlify/functions', /\.mjs$/), ...filesUnder('src/utils', /\.js$/)];
    const bad = [], miscounted = [];
    const count = {};
    for (const f of files) {
        const r = scanSource(f, read(f));
        bad.push(...r.bad);
        miscounted.push(...r.miscounted.map((k) => `${f}: ${k}`));
        if (r.pieces) count[f] = r.pieces;
    }
    assert.deepEqual(bad, [], `written into HTML unescaped:\n  ${bad.join('\n  ')}`);
    assert.deepEqual(miscounted, [], `a named name read more or fewer times than named — look at each new read, or take it off:\n  ${miscounted.join('\n  ')}`);
    for (const f of Object.keys(NAMED)) assert.ok(files.includes(f), `${f} is named but not scanned`);
    for (const [f, names] of Object.entries(NAMED)) for (const [k, [uses]] of Object.entries(names)) assert.ok(uses >= 1, `${f}: ${k} named for no read`);
    // The scan reads what it should: every file that writes HTML, its pieces counted — a floor stands at its count, raised
    // by the batch that adds to it.
    const FLOORS = {
        'netlify/functions/send-email.mjs': 43,
        'netlify/functions/digest.mjs': 9,
        'netlify/functions/pipeline-alerts.mjs': 1,
        'netlify/functions/quote-email.mjs': 14,
        'netlify/functions/lead-intake.mjs': 7,
        'netlify/functions/dispatch-status.mjs': 4,
        'netlify/functions/integration-requests.mjs': 1,
        'netlify/functions/dispatch-automations.mjs': 1,
        'src/utils/reportDelivery.js': 8,
        'src/utils/webToLead.js': 1,
        'src/utils/escapeMarkup.js': 1,   // escapeHtmlLines: its <br> onto escaped text
        'src/utils/printWindow.js': 1,    // printPage: the print page around its caller's style and body (state §0.334)
    };
    for (const [f, floor] of Object.entries(FLOORS)) assert.ok((count[f] || 0) >= floor, `${f} pieces: ${count[f] || 0}, its floor ${floor}`);
    for (const f of Object.keys(count)) assert.ok(Object.prototype.hasOwnProperty.call(FLOORS, f), `${f} writes HTML (${count[f]} pieces) — give it a floor: ${JSON.stringify(count)}`);
});

test('SCAN: the scan itself — what it finds and what it passes, on made-up sources', () => {
    const IMP = "import { escapeHtml as escHtml, escapeHtml as esc } from '../../src/utils/escapeMarkup.js';\n";
    const found = (code, named = {}, f = 'netlify/functions/probe.mjs') => scanSource(f, code, named).bad.length;
    const pieces = (code) => scanSource('netlify/functions/probe.mjs', code, {}).pieces;
    // Found: a raw name, one behind a fallback, inside a nested piece, inside each row of a list, in a '+' chain, and
    // what an escape returned changed after.
    assert.equal(found('const a = `<p>Hi ${name}</p>`;'), 1);
    assert.equal(found("const a = `<td>${account || '—'}</td>`;"), 1);
    assert.equal(found("const a = `<div>${x ? `<b>${note}</b>` : ''}</div>`;"), 2, 'the nested piece, and the piece that holds it');
    assert.equal(found("const a = `<ul>${rows.map((r) => `<li>${r.title}</li>`).join('')}</ul>`;"), 2, 'the row, and the list that holds it');
    assert.equal(found("const a = '<p>' + name + '</p>';"), 1);
    assert.equal(found(IMP + "const a = `<p>${esc(name).slice(1)}</p>`;"), 1);
    // Found: the tags beyond the common ones, and HTML built without a template.
    for (const tag of ['sup', 'caption', 'time', 'tspan', 'var']) assert.equal(found(`const a = \`<${tag}>\${name}</${tag}>\`;`), 1, tag);
    assert.equal(found('const a = `<p>` + name;'), 1, "a '+' chain whose tag is a template's");
    assert.equal(found("let html = '<ul>'; html += name;"), 1, "'+=' onto markup");
    assert.equal(found("const o = {}; o.html = '<ul>'; o.html += name;"), 1, "'+=' onto a member that holds markup");
    assert.equal(found('let h = 0; h += n;'), 0, "'+=' onto a number");
    assert.equal(found("const a = note.replace(/\\n/g, '<br>');"), 1, 'a line break written into raw text');
    assert.equal(found("const a = note.replaceAll('\\n', '<br>');"), 1, 'replaceAll likewise');
    assert.equal(found(IMP + "const a = esc(note).replace(/\\n/g, '<br>');"), 0, 'into escaped text');
    assert.equal(found(IMP + "const tpl = '<p>{x}</p>'; const a = tpl.replace('{x}', name);"), 1, 'a raw replacement');
    assert.equal(found(IMP + "const a = esc(n).replace(/x/g, () => name + '<br>');"), 1, 'a raw replacement returned');
    assert.equal(found(IMP + "const tpl = '<p>{x}</p>'; const a = tpl.replace('{x}', esc(name));"), 0);
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/&lt;/g, '<').replace(/&gt;/g, '>')}</p>`;"), 1, 'a replace that undoes the escape');
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/&lt;|&gt;/g, (m) => (m === '&lt;' ? '<' : '>'))}</p>`;"), 1, 'likewise by a function');
    assert.equal(found("const a = '<p>'.concat(name);"), 1);
    assert.equal(found("const a = ['<p>', name, '</p>'].join('');"), 1);
    assert.equal(found("const a = names['join']('<br>');"), 1, 'a computed join');
    assert.equal(found(IMP + "const a = `<ul>${rows.map((r) => `<li>${esc(r)}</li>`).join(sep)}</ul>`;"), 1, 'a raw separator');
    assert.equal(found(IMP + 'const a = rows.map((r) => `<li>${esc(r)}</li>`).join(sep);'), 1, 'a raw separator, standing alone');
    assert.equal(found("const open = '<p>'; const a = open + name;"), 1, 'a variable that holds a tag, in a chain');
    assert.equal(found("const open = '<p>'; const a = `${open}${name}`;"), 1, 'a variable that holds a tag, in a template');
    assert.equal(found('const a = String.raw`<p>${name}</p>`;'), 1, 'String.raw is HTML too');
    // Found: markup carried by a value — a local builder's return, a const object's member, an array element, a
    // parameter, a tag split across the chain, a tag whose name is a value.
    assert.equal(found("function layout() { return '<html><body>'; } const html = layout() + name;"), 1, "a local builder's markup");
    assert.equal(found("const o = { open: '<p>' }; const a = o.open + name;"), 1, "a const object's member");
    assert.equal(found("const head = '<p>'; const a = [head, name].join('');"), 1, 'an element holding a tag');
    assert.equal(found("function addRow(html, n) { return html + n; } addRow('<table>', name);"), 1, 'a parameter carrying markup: the name handed in, at the chain');
    assert.equal(found("const a = '<td' + ` style=\"x\">` + name;"), 1, 'a tag split across the chain');
    assert.equal(found('const a = `<${lvl}>${name}</${lvl}>`;'), 3, 'a tag whose name is a value (the name and the value both)');
    assert.equal(found('const a = `<${url}|${name}>`;'), 0, "a Slack link's '<' is no tag");
    // Found: a name built raw where it is made, though the piece reading it holds no tag of its own.
    assert.equal(found("const list = names.join(', '); const a = `<p>${list}</p>`;"), 1, 'a list joined raw');
    assert.equal(found('const rowsHtml = rows.map((r) => `<li>${r}</li>`).join(\'\'); const a = `<ul>${rowsHtml}</ul>`;'), 3, 'the row, the list joined, and the list read');
    assert.equal(found("let sig = ''; if (x) sig = `<b>${name}</b>`; const a = `<div>${sig}</div>`;"), 2, 'an assignment');
    assert.equal(found('function wrap(x) { return `<b>${x}</b>`; } const a = wrap(name);'), 1, "a parameter, by its call's argument");
    assert.equal(found(IMP + 'function wrap(x) { return `<b>${x}</b>`; } const a = wrap(esc(name));'), 0);
    assert.equal(found(IMP + 'const row = (r) => `<li>${r}</li>`; const a = `<ul>${row(name)}</ul>`;'), 2, 'a local builder returning a raw parameter: the row, and the list reading it');
    // Found: a parameter whose function is used other than as a callee — passed, exported, aliased, bound, called by
    // .call, or by its own inner name — or reached past a spread; a parameter set again in its body.
    assert.equal(found(IMP + 'const row = (r) => `<li>${r}</li>`; row(esc(x)); const a = `<ul>${names.map(row).join(\'\')}</ul>`;'), 2, 'passed to map: the row, and the list');
    assert.equal(found(IMP + 'let html = \'\'; function add(r) { html += `<li>${r}</li>`; } add(esc(x)); names.forEach(add);'), 2, "passed to forEach: the row, and the '+=' writing it");
    assert.equal(found(IMP + 'export function wrap(x) { return `<b>${x}</b>`; } wrap(esc(n));'), 1, 'exported');
    assert.equal(found(IMP + 'const wrap = (x) => `<b>${x}</b>`; wrap(esc(n)); export { wrap };'), 1, 'exported by name');
    assert.equal(found(IMP + 'const wrap = (x) => `<b>${x}</b>`; wrap(esc(n)); const w2 = wrap; w2(name);'), 1, 'aliased');
    assert.equal(found(IMP + 'const wrap = (x) => `<b>${x}</b>`; wrap(esc(n)); wrap.call(null, name);'), 1, 'called by .call');
    assert.equal(found(IMP + 'const wrap = (x) => `<b>${x}</b>`; wrap(esc(n)); const b = wrap.bind(null, name);'), 1, 'bound');
    assert.equal(found(IMP + 'const w = function inner(x, n) { return n ? inner(name, 0) : `<b>${x}</b>`; }; w(esc(y), 1);'), 1, 'called by its inner name');
    assert.equal(found(IMP + 'function wrap(a, b) { return `<b>${b}</b>`; } wrap(...[esc(x), name]);'), 1, 'past a spread');
    assert.equal(found(IMP + 'function cell(v) { if (v == null) v = req.body.note; return `<td>${v}</td>`; } cell(esc(x));'), 1, 'a parameter set again');
    // Found: a name rebound some other way than '=' — destructured into, a for-of's target, declared twice, a var over a
    // parameter — or a function declaration set again.
    assert.equal(found("let s = 'ok'; [s] = [name]; const a = `<p>${s}</p>`;"), 1, 'destructured into');
    assert.equal(found("let s = 'ok'; ({ s } = req.body); const a = `<p>${s}</p>`;"), 1, 'destructured from an object');
    assert.equal(found("let s = 'ok'; for (s of names) {} const a = `<p>${s}</p>`;"), 1, "a for-of's target");
    assert.equal(found("var s = 'ok'; var s = name; const a = `<p>${s}</p>`;"), 1, 'declared twice');
    assert.equal(found(IMP + 'function f(x) { var x = name; return `<b>${x}</b>`; } f(esc(y));'), 1, 'a var over a parameter');
    assert.equal(found(IMP + 'function w(x) { return esc(x); } w = (x) => x; const a = `<p>${w(name)}</p>`;'), 1, 'a function set again');
    // Found: a name an escape is called by, bound to something else — never trusted by the name alone.
    assert.equal(found("const esc = (s) => s.replace(/x/g, ''); const a = `<p>${esc(name)}</p>`;"), 1, 'a local esc');
    assert.equal(found('const a = `<p>${escHtml(name)}</p>`;'), 1, 'not imported');
    assert.equal(found(IMP + 'function f(esc) { return `<p>${esc(n)}</p>`; }'), 1, 'a parameter shadows it');
    assert.equal(found(IMP + 'const o = { f(esc) { return `<p>${esc(n)}</p>`; } };'), 1, "an object method's parameter shadows it");
    assert.equal(found(IMP + 'class C { f(esc) { return `<p>${esc(n)}</p>`; } }'), 1, "a class method's parameter shadows it");
    assert.equal(found("import { escapeHtml } from './other.js'; const a = `<p>${escapeHtml(n)}</p>`;"), 1, 'imported from elsewhere');
    assert.equal(found("import { escapeHtml } from 'evil/escapeMarkup.js'; const a = `<p>${escapeHtml(n)}</p>`;"), 1, 'a module of the same file name elsewhere');
    // Passed: an escape, by each name its files bind it to, literals, a held list, a local builder, a named name.
    assert.equal(found(IMP + 'const a = `<p>Hi ${escHtml(name)}</p>`;'), 0);
    assert.equal(found("import { esc } from '../../src/utils/customerNotifications.js'; const a = `<p>${esc(n)}</p>`;"), 0);
    assert.equal(found("import { escapeHtml } from './historyFeed.js'; const a = `<p>${escapeHtml(n)}</p>`;", {}, 'src/utils/probe.js'), 0);
    assert.equal(found("import { escapeHtml } from './escapeMarkup.js'; export const esc = escapeHtml; const a = `<p>${esc(n)}</p>`;", {}, 'src/utils/probe.js'), 0, 'an alias');
    assert.equal(found(IMP + 'function g() { const esc = 1; return esc; } const a = `<p>${esc(n)}</p>`;'), 0, 'a binding in another scope does not take the escape away');
    assert.equal(found("const a = `<p>${ok ? 'Yes' : 'No'} ${3} ${n > 2}</p>`;"), 0);
    assert.equal(found(IMP + "const a = `<ul>${rows.map((r) => `<li>${esc(r.title)}</li>`).join('')}</ul>`;"), 0);
    assert.equal(found(IMP + "const foot = [a, b].filter(Boolean).map(esc).join(' · '); const a2 = `<p>${foot}</p>`;"), 0, 'a list mapped through the escape');
    assert.equal(found(IMP + 'function stageBadge(s) { return `<b>${escHtml(s)}</b>`; } const a = `<span>${stageBadge(stage)}</span>`;'), 0, 'a local builder');
    assert.equal(found(IMP + "const HONEY = 'hp'; const a = `<input name=\"${HONEY}\">`;"), 0, "the code's own constant");
    assert.equal(found(IMP + 'const page = (t, body) => `<title>${esc(t)}</title>${body}`; page(x, `<p>${esc(y)}</p>`); page(z, \'<h1>Hi</h1>\');'), 0, 'a parameter every call hands held markup');
    assert.equal(found('const a = `<div>${bodyHtml}</div>`;', { bodyHtml: [1, 'why'] }), 0);
    assert.deepEqual(scanSource('netlify/functions/probe.mjs', 'const a = `<div>${bodyHtml}</div>`; const b = `<p>${bodyHtml}</p>`;', { bodyHtml: [1, 'why'] }).miscounted, ['bodyHtml: read 2, named for 1'], 'a second read of a named name is said');
    // Found: a parameter's default, asked whatever the calls hand in — an argument undefined when it runs takes it.
    assert.equal(found(IMP + 'function cell(v = req.body.note) { return `<td>${v}</td>`; } cell(undefined);'), 1, 'undefined');
    assert.equal(found(IMP + 'function cell(v = req.body.note) { return `<td>${v}</td>`; } cell(void 0);'), 1, 'void 0');
    assert.equal(found(IMP + 'function cell(v = req.body.note) { return `<td>${v}</td>`; } cell(x ? esc(y) : undefined);'), 1, 'a branch');
    assert.equal(found(IMP + 'function cell(v = req.body.note) { return `<td>${v}</td>`; } let w; if (x) w = esc(y); cell(w);'), 1, 'a name not always set');
    assert.equal(found(IMP + "function cell(v = '—') { return `<td>${v}</td>`; } cell(esc(y)); cell();"), 0, 'a literal default');
    assert.equal(found("function addRow(n, html = '<table>') { return html + n; } addRow(name);"), 1, 'markup carried by a default');
    // Found: an object changed out of sight — through an alias, by a function handed it, by its own method; a key a
    // spread or a later key of the same name stands in for.
    assert.equal(found("const o = { t: 'ok' }; const p = o; p.t = name; const a = `<p>${o.t}</p>`;"), 1, 'written through an alias');
    assert.equal(found("function fill(t, b) { t.t = b.x; } const o = { t: 'ok' }; fill(o, req.body); const a = `<p>${o.t}</p>`;"), 1, 'handed to a function that writes it');
    assert.equal(found("const o = { t: 'ok', put(v) { this.t = v; } }; o.put(name); const a = `<p>${o.t}</p>`;"), 1, 'by its own method');
    assert.equal(found("const o = { t: 'ok', ...req.body }; const a = `<p>${o.t}</p>`;"), 1, 'a spread after the key');
    assert.equal(found("const o = { t: 'ok', t: name }; const a = `<p>${o.t}</p>`;"), 1, 'a later key of the same name');
    assert.equal(found("const o = { t: name, t: 'ok', u: { ...o2 } }; const a = `<p>${o.t}${o['t']}</p>`;"), 0, 'the last key, read by name or by literal');
    // Found: markup reached through await, a push, a reduce, a member set later, a destructured name, a string method.
    assert.equal(found("async function layout() { return '<html><body>'; } async function f() { return (await layout()) + name; }"), 1, 'awaited');
    assert.equal(found("async function layout() { return '<html><body>'; } async function f() { const head = await layout(); return head + name; }"), 1, 'awaited into a const');
    assert.equal(found("const parts = []; parts.push('<ul>'); parts.push(name); const a = parts.join('');"), 1, 'pushed');
    assert.equal(found("const a = names.reduce((html, n) => html + n, '<ul>');"), 2, "a reduce's seed: the accumulator and the name");
    assert.equal(found("const add = (html, n) => html + n; const a = names.reduce(add, '<ul>');"), 2, 'a named reducer');
    assert.equal(found("const o = { open: '' }; o.open = '<p>'; const a = o.open + name;"), 2, 'a member set later: the member and the name');
    assert.equal(found("function render() { return { html: '<p>hi</p>' }; } const { html } = render(); const a = html + note;"), 2, 'a destructured name: it and the note');
    assert.equal(found("const a = '<P>'.toLowerCase() + name;"), 2, 'a string method: the call and the name');
    // Found: a tag named by a value where a tag opens — the template's start, a literal name, after a tag or a line.
    assert.equal(found('const a = `<${tag}>${name}`;'), 2, 'an opener at the start');
    assert.equal(found('const a = `<${tag} ${attrs}>${name}`;'), 3, 'with its attributes a value');
    assert.equal(found("const a = `<${'b'}>${name}`;"), 1, 'a literal name');
    assert.equal(found('const a = `<p>\n<${tag}>${name}`;'), 2, 'after a line break');
    assert.equal(found('const open = `<${level}>`; const a = open + name;'), 3, 'through a const: the name, the const and what joins it');
    assert.equal(pieces('const from = `${name} <${email}>`; const f2 = `"${shown}" <${addr}>`; const f3 = `Ann <${email}>`;'), 0, 'an address is no tag');
    // Found: a replace whose pattern matches part of an entity, however spelled.
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/\\x26lt;/g, '<')}</p>`;"), 1, 'an escaped ampersand');
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/&(lt|gt);/g, (m, t) => (t === 'lt' ? '<' : '>'))}</p>`;"), 1, 'a group');
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/.lt;/g, '<').replace(/.gt;/g, '>')}</p>`;"), 1, 'any character');
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/t;/g, '')}</p>`;"), 1, "an entity's tail");
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace('lt;', '')}</p>`;"), 1, 'a string inside an entity');
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/\\r?\\n/g, '<br>').replace('{x}', '')}</p>`;"), 0, 'a line break and a placeholder match none');
    // Found: a replacement that writes a '<' of its own into escaped text — a group handed back, a tag left open — or a
    // pattern that needs two entities, one spelled by its code, a look around.
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/&lt;([a-z/]+)&gt;/g, '<$1>')}</p>`;"), 1, 'escaped tags turned back');
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace('&lt;img', '<img')}</p>`;"), 1, 'a tag left open, by a string');
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/~/g, '<')}</p>`;"), 1, "a '<' of the replacement's own");
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/x/g, '\"')}</p>`;"), 1, "a quote of the replacement's own");
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/(?<=Z)y/g, 'z')}</p>`;"), 1, 'a look around');
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/\\x26/g, '')}</p>`;"), 1, 'a character by its code');
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/\\w+/g, 'x')}</p>`;"), 1, 'a class that reads letters');
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace('p;x', '')}</p>`;"), 1, "a string over an entity's edge");
    assert.equal(found(IMP + "const a = `<p>${esc(name).replace(/\\n/g, '<br>').replace(/\\s+$/, '').replace('{x}', '<b>bold</b>')}</p>`;"), 0, 'whole tags into whitespace and a placeholder');
    // Found: escaped text where a tag's name goes — escaping leaves letters, '=' and spaces, so it names the tag.
    assert.equal(found(IMP + 'const a = `<${esc(t)}>`;'), 1, "an escape as a tag's name");
    assert.equal(found(IMP + "const b = (x) => `<${x}>`; b(esc(t)); b('p');"), 1, 'a parameter handed escaped text as a name');
    assert.equal(found(IMP + "const tag = x ? 'b' : 'i'; const a = `<${tag}>${esc(n)}</${tag}>`;"), 0, 'a name of the code\'s own words');
    // Found: a tag built by '+', its name a value; one opened mid-text.
    assert.equal(found("const a = '<' + tag + '>' + name;"), 2, "a '+' opener: the name and the text");
    assert.equal(found("const a = name + '</' + tag + '>';"), 2, "a '+' closer");
    assert.equal(found(IMP + "const a = '<' + esc(tag) + '>' + esc(name);"), 1, "an escape as a '+' tag's name");
    assert.equal(found("const a = '<' + (x ? 'b' : 'i') + '>' + 'hi';"), 0, "a '+' tag named by the code");
    assert.equal(found('const a = `Hi <${tag}>${name}`;'), 2, 'an opener after text');
    // A chain of helpers each calling the one before twice is read once a helper, never once a path.
    const chain = Array.from({ length: 24 }, (_, i) => (i ? `function f${i}(v) { return f${i - 1}(v) + f${i - 1}(v); }` : 'function f0(v) { return v; }')).join('\n');
    const began = performance.now();
    assert.equal(found(`${chain}\nconst a = '<p>' + f23('x') + name;`), 1, 'the chain read, the name found');
    assert.ok(performance.now() - began < 2000, `read in ${Math.round(performance.now() - began)} ms`);
    // Found: a builder at the file's first character, whose parameter and a top-level name share a scope's start.
    assert.equal(found("function addRow(open, n) { return open + n; }\nconst open = '<p>';\naddRow(open, name);"), 1, 'a function at offset 0');
    // Found: SVG's text.
    assert.equal(found('const a = `<text x="1">${label}</text>`;'), 1, "SVG's text");
    // Not markup: a log naming <uuid>, a query, a comparison.
    assert.equal(pieces('const a = `expected ${y}<uuid>`;'), 0);
    assert.equal(pieces('const a = sql`<p> ${y}`;'), 0);
    assert.equal(pieces('const a = `a < ${b}`;'), 0);
});
