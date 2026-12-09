// tests/slack-webhook.test.mjs
//
// State §0.92, handoff item 25. send-slack's handler posted a test to ANY
// webhookUrl in the body behind verifyAuth alone — no role gate, no host check
// — so any signed-in user could make the server POST to any URL; the stored
// webhook every pipeline alert reads was never checked either; and
// integration-requests gated on requireWrite while the only panel that offers
// a request lives under Settings, which App.jsx renders for Admins only.
// The pure validator is exercised here; the source scans pin the two Admin
// gates, the two validation sites and the save-time check; behaviour against
// the real handler is tests/integration/send-slack.itest.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateSlackWebhookUrl, SLACK_WEBHOOK_HOST, SLACK_WEBHOOK_PATH } from '../netlify/functions/_slackWebhook.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (src) => src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');

// ── the validator ────────────────────────────────────────────────────────────

// The well-formed sample is assembled at run time: a literal in the Slack shape
// trips GitHub's push protection (it reads as a leaked webhook, which it is not).
const sample = (t = 'T0AAAAAAA', b = 'B0BBBBBBB', k = 'x'.repeat(24)) => ['https://hooks.slack.com', 'services', t, b, k].join('/');

test('a Slack Incoming Webhook is https, hooks.slack.com, /services/, credential-free, on the default port', () => {
    const good = sample();
    assert.deepEqual(validateSlackWebhookUrl(good), { ok: true, value: good });
    assert.deepEqual(validateSlackWebhookUrl('  ' + good + '  '), { ok: true, value: good }, 'trimmed');
    assert.equal(validateSlackWebhookUrl('https://HOOKS.SLACK.COM/services/T/B/x').ok, true, 'host is case-insensitive');
    assert.equal(validateSlackWebhookUrl('https://hooks.slack.com:443/services/T/B/x').ok, true, 'the default port is no port');
    for (const [input, why] of [
        ['', 'empty'], [null, 'null'], [undefined, 'undefined'], [42, 'not a string'], [{ url: 'x' }, 'an object'],
        ['not a url', 'shape'],
        ['http://hooks.slack.com/services/T/B/x', 'REGRESSION: http'],
        ['https://user:pw@hooks.slack.com/services/T/B/x', 'credentials'],
        ['https://hooks.slack.com:8443/services/T/B/x', 'a port'],
        ['https://example.com/services/T/B/x', 'another host'],
        ['https://hooks.slack.com.evil.example/services/T/B/x', 'a suffix-spoofed host'],
        ['https://evilhooks.slack.com/services/T/B/x', 'a prefix-spoofed host'],
        ['https://10.0.0.5/services/T/B/x', 'a private host'],
        ['https://localhost/services/T/B/x', 'localhost'],
        ['https://hooks.slack.com/', 'hooks.slack.com outside /services/'],
        ['https://hooks.slack.com/api/chat.postMessage', 'the Web API, not a webhook'],
    ]) {
        const r = validateSlackWebhookUrl(input);
        assert.equal(r.ok, false, why);
        assert.ok(typeof r.error === 'string' && r.error.length > 0, why + ': carries a reason');
    }
    assert.equal(SLACK_WEBHOOK_HOST, 'hooks.slack.com');
    assert.equal(SLACK_WEBHOOK_PATH, '/services/');
});

test('a scheme-less paste is told to start with https:// — not "not a valid URL" (Jeff typed hooks.slack.com/services/)', () => {
    for (const input of ['hooks.slack.com/services/', 'hooks.slack.com/services/T/B/x', 'www.hooks.slack.com/services/T/B/x']) {
        const r = validateSlackWebhookUrl(input);
        assert.equal(r.ok, false, input);
        assert.match(r.error, /must start with https:\/\//, input);
        assert.doesNotMatch(r.error, /not a valid URL/, input);
    }
    assert.match(validateSlackWebhookUrl('https://not a url').error, /not a valid URL/, 'a scheme with garbage after it is still the parser\'s call');
    assert.match(validateSlackWebhookUrl('http://hooks.slack.com/services/T/B/x').error, /must use https/, 'http keeps its own message');
});

// ── source scans ─────────────────────────────────────────────────────────────

test('send-slack: the handler is Admin-only, and a typed test URL is checked before anything is sent', () => {
    const s = code(read('netlify/functions/send-slack.mjs'));
    assert.ok(s.includes("import { verifyAuth, requireRole } from './auth.mjs';"));
    assert.ok(s.includes("import { validateSlackWebhookUrl } from './_slackWebhook.mjs';"));
    assert.ok(s.includes("    const forbidden = requireRole(auth, ['Admin'], HEADERS);"), 'the Admin gate');
    assert.ok(s.includes('    if (forbidden) return forbidden;'));
    assert.ok(s.includes("requireRole(auth, ['Admin'], HEADERS)") && s.indexOf("requireRole(auth, ['Admin'], HEADERS)") < s.indexOf('JSON.parse(event.body'), 'the gate sits before the body is read');
    assert.ok(s.includes('            const checked = validateSlackWebhookUrl(url);'));
    assert.ok(s.includes('            if (!checked.ok) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: checked.error }) };'));
    assert.ok(s.includes('            await sendSlack({ webhookUrl: url, ...slackTemplates.test({ orgName }) });'), 'the typed URL gets the test template alone (state §0.336)');
});

// State §0.336 (Jeff, 7 Dec: "Refuse in words", "Name the org"; OPEN_ITEMS "Left by §0.329" (e), "Left by §0.330" (c)):
// the test posts the app's own words — a body naming text, blocks or type is refused naming it before anything is read or
// posted; both paths post slackTemplates.test with the org's name read by the caller's org. The behaviour is run in
// tests/integration/send-slack.itest.mjs; this holds the shape.
test('send-slack §0.336: the test posts its template alone — the body\'s own words refused first, the org named by its own read', () => {
    const s = code(read('netlify/functions/send-slack.mjs'));
    const h = s.slice(s.indexOf('export const handler = async (event) => {'));
    assert.ok(s.includes('export const handler = async (event) => {'));
    assert.ok(s.includes("export const TEST_BODY_FIELDS = Object.freeze(['text', 'blocks', 'type']);"));
    assert.ok(s.includes("import { orgIdentityFor } from './_orgIdentity.mjs';"));
    const order = [
        "const forbidden = requireRole(auth, ['Admin'], HEADERS);",
        'let body = null;',
        "try { body = JSON.parse(event.body || '{}'); } catch { /* not JSON — refused below, as any body that is no object */ }",
        "if (!body || typeof body !== 'object' || Array.isArray(body)) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: TEST_BODY_NOT_OBJECT }) };",
        'const named = TEST_BODY_FIELDS.find((field) => Object.hasOwn(body, field));',
        'if (named) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: testFieldRefused(named), field: named }) };',
        'const url = body.webhookUrl || null;',
        'if (url) {',
        'const checked = validateSlackWebhookUrl(url);',
        'await sendSlack({ webhookUrl: url, ...slackTemplates.test({ orgName }) });',
        '} else {',
        'const sent = await sendSlackToOrg(orgId, slackTemplates.test({ orgName }));',
        "if (!sent) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: 'Slack is not configured for this workspace' }) };",
    ];
    for (let i = 0; i < order.length; i++) {
        assert.ok(h.includes(order[i]), order[i]);
        if (i) assert.ok(h.includes(order[i - 1]) && h.indexOf(order[i - 1]) < h.indexOf(order[i]), `${order[i - 1]} before ${order[i]}`);
    }
    assert.equal(h.split('const orgName = await testOrgName(orgId);').length - 1, 2, 'each path reads the org name, after its URL is settled');
    assert.ok(h.includes('const checked = validateSlackWebhookUrl(url);') && h.indexOf('const checked = validateSlackWebhookUrl(url);') < h.indexOf('const orgName = await testOrgName(orgId);'), 'a typed URL checked before the read');
    // Each path's name read inside its own branch, right before its own template (comments are taken out by code()).
    assert.ok(h.includes([
        '            if (!checked.ok) return { statusCode: 400, headers: HEADERS, body: JSON.stringify({ error: checked.error }) };',
        '            const orgName = await testOrgName(orgId);',
        '            await sendSlack({ webhookUrl: url, ...slackTemplates.test({ orgName }) });',
        '        } else {',
        '            const orgName = await testOrgName(orgId);',
        '            const sent = await sendSlackToOrg(orgId, slackTemplates.test({ orgName }));',
    ].join('\n')), 'the typed path: checked, named, posted; the saved webhook: named, posted');
    // Nothing of the body but its webhook URL is read: no `text`, `blocks` or `type` named anywhere in the handler.
    for (const word of ['body.text', 'body.blocks', 'body.type', '{ type,', ' text ||', ', blocks }']) assert.ok(!h.includes(word), `the handler reads no ${word}`);
    // The name: the identity rule's, by the caller's org; a failed read posts without it.
    // Whole, so a failed read can neither throw (the test a 500) nor post another name.
    assert.ok(s.includes([
        'async function testOrgName(orgId) {',
        '    try {',
        '        return (await orgIdentityFor(orgId)).name;',
        '    } catch (e) {',
        "        console.warn('send-slack: the test posts without the org name; it could not be read:', e.message);",
        "        return '';",
        '    }',
        '}',
    ].join('\n')), "testOrgName whole: the identity rule by the caller's org; a failed read, the test without the name");
    // The refusals' own words, as the Admin reads them.
    assert.ok(s.includes('export const testFieldRefused = (field) => `The Slack test posts its own message, so a request may not name "${field}".`;'));
    assert.ok(s.includes("export const TEST_BODY_NOT_OBJECT = 'A Slack test takes an object, naming at most a webhook URL.';"));
    assert.ok(s.includes("    test: ({ orgName }) => ({\n        text: `✅ Accelerep is connected to Slack${orgName ? ` for *${m(orgName)}*` : ''}. Pipeline alerts and digests will post here.`,\n    }),"), 'the template: text only, the name escaped');
});

test('send-slack: sendSlack itself refuses a non-Slack destination, so a stored URL is pinned too', () => {
    const s = code(read('netlify/functions/send-slack.mjs'));
    assert.ok(s.includes('    const checked = validateSlackWebhookUrl(webhookUrl);'));
    assert.ok(s.includes("    if (!checked.ok) throw Object.assign(new Error('sendSlack: ' + checked.error), { notSent: true });"), 'moved pin (§0.344): the refusal marked known not sent');
    assert.ok(s.includes('    const res = await fetch(checked.value, {'), 'the fetch takes the checked value');
    assert.ok(!s.includes('fetch(webhookUrl'), 'nothing fetches the raw input');
    const pa = code(read('netlify/functions/pipeline-alerts.mjs'));
    // Five deal signals plus the agreement-renewal post (state §0.110).
    // Since §0.348 the renewal post is its own item, its org on it (postRenewal).
    assert.equal((pa.match(/await sendSlackToOrg\((?:it\.)?orgId, slackTemplates\./g) || []).length, 6, 'the five deal alerts and the renewal post still route through sendSlackToOrg → sendSlack');
    assert.ok(!pa.includes('sendSlack({'), 'no alert bypasses the org path');
});

test('settings: an Admin cannot save a webhook that sendSlack would refuse', () => {
    const s = code(read('netlify/functions/settings.mjs'));
    assert.ok(s.includes("import { validateSlackWebhookUrl } from './_slackWebhook.mjs';"));
    assert.ok(s.includes("            if ('slackConfig' in data && data.slackConfig && data.slackConfig.webhookUrl) {"));
    assert.ok(s.includes('                const checked = validateSlackWebhookUrl(data.slackConfig.webhookUrl);'));
    assert.ok(s.includes('                if (!checked.ok) return { statusCode: 400, headers, body: JSON.stringify({ error: checked.error }) };'));
    assert.ok(s.includes("'slackConfig' in data && data.slackConfig && data.slackConfig.webhookUrl") && s.indexOf("'slackConfig' in data && data.slackConfig && data.slackConfig.webhookUrl") < s.indexOf('const existingExtra = existing.length > 0'), 'checked before the row is read');
    assert.ok(s.includes("                slackConfig:    'slackConfig'    in data ? (data.slackConfig    || {}) : existingExtra.slackConfig    || {},"), 'the merge half is unchanged (18b12)');
});

test('integration-requests: Admin-only, because the panel that offers a request is', () => {
    const s = code(read('netlify/functions/integration-requests.mjs'));
    assert.ok(s.includes("import { verifyAuth, requireRole } from './auth.mjs';"));
    assert.ok(s.includes("    const forbidden = requireRole(auth, ['Admin'], HEADERS);"));
    assert.ok(!s.includes('requireWrite'), 'the write gate is gone — Admin is a write role');
    const app = code(read('src/App.jsx'));
    assert.ok(app.includes("{activeTab === 'settings' && isAdmin && ("), 'Settings content renders only for Admins');
});
