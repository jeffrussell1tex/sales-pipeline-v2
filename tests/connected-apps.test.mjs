// tests/connected-apps.test.mjs
//
// State §0.89. The Connected Apps panel rendered <SlackConfigModal/> from 11 May
// 2026 (`5772f63` deleted the definition in a cleanup) to 3 Sep with no binding
// for the name: every build passed, and every "Configure Slack" click threw
// "SlackConfigModal is not defined" into the Settings error boundary — so no org
// could ever enter the webhook that send-slack.mjs and pipeline-alerts.mjs read.
// Found reading for handoff item 24. Alongside: IntBtn dropped `disabled`; the
// Industries defaults carried typed `n` counts every Save persisted; the Account
// rail read `name` from a taxonomy keyed `k` and offered no suggestions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (src) => src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');
const tdz = (file) => {
    try { return { code: 0, out: execFileSync('node', ['scripts/check-tdz.mjs', file], { encoding: 'utf8' }) }; }
    catch (e) { return { code: e.status ?? 1, out: (e.stdout || '') + (e.stderr || '') }; }
};

const CA  = 'src/Tabs/settings/integrations/ConnectedAppsDetail.jsx';
const SH  = 'src/Tabs/settings/integrations/shared.jsx';
const IND = 'src/Tabs/settings/salesProcess/IndustriesDetail.jsx';
const RAIL = 'src/components/rails/AccountRail.jsx';

// ── the regression ───────────────────────────────────────────────────────────

test('REGRESSION: every JSX element ConnectedAppsDetail renders is bound in the file', () => {
    const r = tdz(CA);
    assert.equal(r.code, 0, r.out);
});

test('the gate that guards this catches its fixture at both sites', () => {
    // Pinned here as well as in scanners.test.mjs so the mutation harness, which
    // runs this suite, grades the gate's two JSX passes (18b10).
    const r = tdz('tests/fixtures/scanners/tdz-undefined-jsx.jsx');
    assert.notEqual(r.code, 0, 'the fixture was not reported');
    assert.match(r.out, /<Panel> reads "SlackConfigModal"/, 'inside a component: the scope walk');
    assert.match(r.out, /<file> reads "RowFromNowhere"/, 'outside any component: the whole-file pass');
});

test('SlackConfigModal is declared at module scope and rendered by the panel', () => {
    const s = code(read(CA));
    assert.match(s, /^const SlackConfigModal = \(\{ existing, onClose, onSave \}\) => \{/m, 'declared at module scope, not inside a component');
    assert.match(s, /\{slackModal\s+&& <SlackConfigModal existing=\{slackConfig\}/, 'rendered when slackModal is set');
    assert.match(s, /^const SlackField = /m, 'the field wrapper is module-scope too (a per-render wrapper remounts the input it wraps)');
    assert.doesNotMatch(s, /const FL = /, 'the old inline wrapper is gone');
});

test('the modal tests the URL the user typed and saves it enabled', () => {
    const s = code(read(CA));
    assert.ok(s.includes("dbFetch('/.netlify/functions/send-slack', {"), 'the test posts to send-slack');
    assert.ok(s.includes('body: JSON.stringify({ webhookUrl: webhookUrl.trim() }),'), 'with the typed URL, so the stored one is untouched');
    assert.ok(s.includes('await onSave({ webhookUrl: webhookUrl.trim(), channel: channel.trim(), enabled: true, alerts: cleanSlackAlerts(alerts) });'), 'saved enabled — send-slack treats enabled !== false as on — with the five-alert selection (item 29)');
    // Moved in §0.264 (the unknown-save rule, Part 5): thrown with whether it is the server's own refusal — "Test not sent"
    // only for that; any other answer may have posted it, and a reload would not show it: check the channel first.
    assert.ok(s.includes("if (!res.ok) { const r = await writeRefusalOf(res); throw refusalError(r.words, r.heard); }\n            setMsg({ ok: true, text: 'Message sent — check your Slack channel.' });"), 'a non-2xx test is a failure, not a success toast — the ok check first, the server words (refusal sweep Part 12)');
    assert.ok(s.includes("            setMsg({ ok: false, text: unknownOf(e)\n                ? `The test message may have been sent — check your Slack channel before sending it again: ${failureWords(e)}`\n                : `Test not sent — ${failureWords(e)}` });"),
        'a test whose answer proved nothing says to check the channel before sending again (guide §18b134 rule 9)');
});

test('the panel still saves slackConfig and marks slack connected in one PUT', () => {
    const s = code(read(CA));
    assert.ok(s.includes('const answer = await putSettings({ slackConfig: config, connectedApps: nextApps }, opened);'), 'one PUT, naming the tokens the panel opened with (state §0.229)');
    assert.ok(s.includes('setSlackModal(false);          // only close once the write has landed'));
});

// §0.92 observed (ninth session, 8 Sep): Jeff saved a scheme-less URL and the
// refusal appeared as a page banner BEHIND the open modal. A refused Save is
// reported where the user is looking — in the modal, under the field.
test('a refused Save is shown inside the modal, under the field — not in the panel banner behind it', () => {
    const s = code(read(CA));
    // Moved in §0.264 (the unknown-save rule, Part 5): "Not saved" only for the server's own refusal; putSettings' may-have
    // sentence said as it is (settingsSaid).
    assert.ok(s.includes("            setMsg({ ok: false, text: settingsSaid(e, (e) => 'Not saved — ' + failureWords(e)) });"), 'the modal catches what onSave throws and shows it, in plain words (refusal sweep Part 12)');
    assert.ok(s.includes('            throw e;                       // the modal shows it under the field'), 'the panel rethrows');
    // Not optimistic since §0.229: the copy changes once the save has landed, so a refusal has nothing to put back; a
    // stale one is handed to AdminView (J-B5) before the rethrow.
    assert.ok(!s.includes('cfgSnap') && !s.includes('appSnap'), 'no snapshot kept to put back');
    const sendAt = s.indexOf('const answer = await putSettings({ slackConfig: config');
    assert.ok(sendAt >= 0 && sendAt < s.indexOf('setSettings(prev => ({ ...prev, slackConfig: config, connectedApps: nextApps }));'), 'the copy set once the save has landed, never before it');
    const staleAt = s.indexOf("            if (e.stale) await panelStale(e, (config.webhookUrl || '') !== (slackConfig.webhookUrl || '') ? PANEL_CHANGED_WEBHOOK : undefined);");
    assert.ok(staleAt >= 0 && staleAt < s.indexOf('            throw e;'), 'a stale refusal handed to AdminView before the rethrow');
    assert.ok(!s.includes('Slack settings not saved'), 'the banner text is gone');
    assert.ok(s.includes('setSaving(true); setMsg(null);'), 'a stale test message is cleared when Save starts');
    assert.doesNotMatch(s, /testMsg/, 'one message slot serves Send test message and Save');
});

// §0.94 (ninth session, Jeff: "make sure the error codes will show in the
// correct place for the rest of the connected apps — both currently connected
// apps and the request ones"): every action reports on its own card or row;
// the page banner was for the settings load alone, when nothing else was on
// screen to say it. Since §0.229 the panel has no settings load — Settings
// draws it once the org's settings are in — and no page banner.
test('every card and row action reports on its own surface — no page banner: the panel has no settings load of its own', () => {
    const s = code(read(CA));
    assert.match(s, /^const CardNote = \(\{ text, tone = 'danger' \}\) => text \? \(/m, 'module-scope note (tone: danger for a refusal, ok for a landed Connect — §0.97)');
    assert.equal((s.match(/setError\(/g) || []).length, 0, 'no page banner to set — every action says it on its own card or row (state §0.229)');
    assert.ok(!s.includes('Settings could not be loaded') && !/\{error && </.test(s), 'the banner, and the settings load it was for, gone');
    // Moved in §0.264 (the unknown-save rule, Part 5): each "Not …" only for the server's own refusal; any other answer
    // says it may have landed, on the same card or row.
    assert.ok(s.includes("note('slack', settingsSaid(e, (e) => `Not disconnected — ${failureWords(e)}`))"), 'Slack Disconnect → the Slack card');
    assert.ok(s.includes("if (!done) note('cal:' + provider, r.unknown\n                ? maybeSaid('The calendar', 'disconnected', r.status === 403 ? 'The server returned 403.' : r.error)\n                : `Not disconnected — ${r.error}`);"), 'calendar Disconnect → that calendar card');
    assert.ok(s.includes('note(app.id, unknownOf(e) ? maybeSaid(`The request for ${app.name}`, \'recorded\', failureWords(e)) : `Not requested — ${failureWords(e)}`);'), 'Request → that row');
    assert.ok(s.includes("setBusy('slack'); note('slack', '');"), 'each action clears its own note when it starts');
    assert.ok(s.includes("setBusy('cal'); note('cal:' + provider, '');"));
    assert.ok(s.includes("setBusy(app.id); note(app.id, '');"));
    assert.ok(s.includes('<CardNote {...notes.slack}/>'), 'rendered on the Slack card');
    assert.ok(s.includes("note={notes['cal:' + c.provider]} loadError={cal?.error}"), 'rendered on each calendar card');
    assert.ok(s.includes('note={notes[app.id]}'), 'rendered on each request row');
    assert.ok(s.includes("onDisconnect(orgConn.id, 'org', cal.provider)") && s.includes("onDisconnect(userConn.id, 'user', cal.provider)"), 'Disconnect names its provider');
    assert.ok(s.includes('{note && <div style={{ fontSize:11.5, fontWeight:600, color: note.tone'), 'the row renders its note under the description');
});

test('a failed fetch is reported as a failed fetch — never as "not available on this site" or "Not connected"', () => {
    const s = code(read(CA));
    assert.ok(s.includes('setBcc({ address: null, configured: false, error: failureWords(e) })'), 'the BCC fetch keeps its error, in plain words (refusal sweep Part 12)');
    assert.ok(s.includes('The email logging address could not be loaded — {bcc.error}'));
    assert.ok(s.includes('Calendar connections could not be loaded — {loadError}'), 'on the calendar card, not under the grid');
    assert.ok(s.includes('foot={loadError ? ('), 'the foot yields to the load error before "Not connected"');
    assert.ok(s.includes('pill={loadError ? null : configured === false'), 'no pill over a failed fetch');
    assert.ok(s.includes("setCopyErr('Copy failed — select the address and copy it yourself.')"), 'a clipboard refusal is said on the card');
});

test('send-slack posts to an explicit webhookUrl when the body carries one — the test template alone (state §0.336)', () => {
    const s = code(read('netlify/functions/send-slack.mjs'));
    assert.ok(s.includes('const typed = body.webhookUrl || null;'));
    assert.ok(s.includes('await sendSlack({ webhookUrl, ...slackTemplates.test({ orgName }) });'));
    // The dialog's test sends the URL alone — a body naming text, blocks or type is refused (state §0.336).
    const d = code(read(CA));
    assert.ok(d.includes('body: JSON.stringify({ webhookUrl: webhookUrl.trim() }),'), 'the URL and nothing else');
});

// ── IntBtn ───────────────────────────────────────────────────────────────────

test('IntBtn honours disabled — four callers were passing it into the void', () => {
    const s = code(read(SH));
    assert.match(s, /export const IntBtn = \(\{ label, primary, onClick, disabled \}\)/);
    assert.ok(s.includes('<button onClick={onClick} disabled={disabled}'));
    for (const f of ['ApiKeysDetail', 'AutomationsDetail', 'WebhooksDetail']) {
        assert.match(read(`src/Tabs/settings/integrations/${f}.jsx`), /<IntBtn [^>]*disabled=/, `${f} passes disabled`);
    }
});

// ── Industries ───────────────────────────────────────────────────────────────

test('the industry defaults carry no typed count, and a saved taxonomy is stripped of one', () => {
    const s = code(read(IND));
    assert.doesNotMatch(s, /\bn:\s*\d/, 'a typed n');
    assert.ok(s.includes('const cloneIndustries = (list) => list.map(({ n, ...ind }) => ({ ...ind, subs: [...(ind.subs || [])] }));'));
    assert.ok(s.includes('useState(() => cloneIndustries(saved))'), 'the initial state goes through the clone');
    assert.ok(s.includes('setIndustries(cloneIndustries(saved))'), 'Cancel goes through the clone');
    assert.doesNotMatch(s, /JSON\.parse\(JSON\.stringify\(saved\)\)/);
    assert.ok(s.includes("distItems.map((ind,i) =>"), 'the Distribution card still renders');
    assert.ok(s.includes("({ k: ind.k, n: counts[ind.k] || 0 })"), 'and its count is the computed one');
});

// ── Item 24, option A (state §0.90): the panel is what exists ────────────────

test('the connect mockup is gone: no Morgan Reyes, no INT_APPS, no Authorize, no inert header buttons, no gcal flag', () => {
    const s = code(read(CA));
    for (const ghost of ['Morgan Reyes', 'morgan@accelerep.com', 'ConnectAppModal', 'INT_APPS', 'Authorize', 'Browse marketplace', '+ Request integration', 'requiredScopes', "connectedApps['gcal']", 'handleMarkConnected', '1,247 msgs/day', 'Token refresh in 6d', 'redirected to Google to authorize']) {
        assert.ok(!s.includes(ghost), `ConnectedAppsDetail still carries "${ghost}"`);
    }
});

test('the panel reads the three real sources and renders the four real integrations', () => {
    const s = code(read(CA));
    assert.ok(!s.includes("dbFetch('/.netlify/functions/settings')") && s.includes('const connectedApps = settings?.connectedApps || {};') && s.includes('const requests      = settings?.integrationRequests || {};'), 'Slack + requests: the app\'s copy, from the prop — no settings load of its own (state §0.229)');
    assert.ok(s.includes("dbFetch('/.netlify/functions/calendar-connections')"), 'calendar state');
    assert.ok(s.includes("dbFetch('/.netlify/functions/email-inbound')"), 'the BCC address');
    assert.ok(s.includes("const connectCalendar = (provider, scope) => startCalendarConnect({ provider, scope, from: 'apps' });"), 'Connect is the real OAuth start (calendarConnect.js, state §0.160)');
    assert.ok(s.includes("calendar-connections?id=${encodeURIComponent(id)}&scope=${scope}`, { method: 'DELETE' }"), 'Disconnect is the real endpoint');
    assert.ok(s.includes("{ provider:'google',"), 'Google Calendar');
    assert.ok(s.includes("{ provider:'outlook',"), 'Microsoft 365 Calendar — the backend always supported it; no UI offered it');
    assert.ok(s.includes('Not available on this site'), 'an unconfigured provider says so instead of navigating into a 503');
    assert.ok(s.includes("import { REQUESTABLE_APPS } from '../../../utils/integrationCatalog.js';"), 'the catalogue is the shared module');
    assert.ok(s.includes("dbFetch('/.netlify/functions/integration-requests', {"), 'a catalogue row is a request');
    assert.match(s, /const RequestRow = /, 'module-scope row');
    assert.match(s, /const CalendarCard = /, 'module-scope card');
    assert.match(s, /const BccCard = /, 'module-scope card');
    // The harness's first run let a mutant that renamed the row's button to
    // 'Connect' survive: the old regex matched only a bare >Connect< element,
    // and the label is a quoted literal in a JSX expression. A real integration's
    // "Connect my calendar" is JSX text, never a quoted 'Connect'.
    assert.ok(s.includes("{busy ? 'Sending…' : 'Request'}"), 'the catalogue row button says Request');
    assert.doesNotMatch(s, /['"]Connect['"]/, 'no quoted Connect literal anywhere in the panel');
});

test('integrationRequests is carried by BOTH halves of settings.mjs (18b12)', () => {
    const s = code(read('netlify/functions/settings.mjs'));
    assert.ok(s.includes('integrationRequests: isAdmin(userRole) ? (row.extra?.integrationRequests || {}) : {},'), 'GET — an Admin\'s since §0.298');
    // Since §0.221 the server's own (Q15): a save keeps what is stored, whatever its body says.
    assert.ok(s.includes('integrationRequests: existingExtra.integrationRequests || {},'), 'PUT keeps the stored requests');
    assert.doesNotMatch(s, /data\.integrationRequests/, 'a body\'s requests are never read');
});

test('integration-requests accepts only the catalogue, is Admin-only, audits, and mails only when an owner address is set', () => {
    const s = code(read('netlify/functions/integration-requests.mjs'));
    assert.ok(s.includes("import { requestableApp, cleanNote } from '../../src/utils/integrationCatalog.js';"), 'one catalogue for both sides');
    assert.ok(s.includes('const app = requestableApp(body.appId);'));
    assert.ok(s.includes("if (!app) return json(400, { error: 'Unknown integration. Only apps in the catalogue can be requested.' });"));
    assert.ok(s.includes("const forbidden = requireRole(auth, ['Admin'], HEADERS);"), 'Admin-only (§0.92) — Settings is Admin-only, so the endpoint is too');
    assert.ok(!s.includes('requireWrite'), 'the write gate went with it');
    assert.ok(s.includes("if (existing[app.id]?.requestedAt) {"), 'idempotent');
    assert.ok(s.includes("action: 'integration.requested', entityType: 'integration', entityId: app.id, entityName: app.name,"));
    assert.ok(s.includes('const to = process.env.INTEGRATION_REQUESTS_TO;'));
    assert.ok(s.includes('if (!to) return false;'), 'no address, no mail, request still recorded');
    // The one app's request merged into the row as it stands, only while none is stored — never the whole extra from
    // the read (state §0.224 — batch 4b-3, step B); a request that lands nothing is answered "already".
    assert.ok(s.includes(".where(and(eq(settings.orgId, orgId), sql`(${settings.extra}->'integrationRequests'->${app.id}::text->>'requestedAt') is null`))"), 'the update is org-scoped, and lands only while none is stored');
    assert.ok(s.includes("|| jsonb_build_object(${app.id}::text, ${JSON.stringify(record)}::jsonb))`, updatedAt: new Date() })"), 'the one request merged, updatedAt kept');
    assert.ok(!/\.\.\.\(?row\.extra/.test(s), 'REGRESSION: the whole extra written back from the read');
    assert.ok(s.includes('.onConflictDoNothing().returning({ id: settings.id });') && s.includes('if (!row && !landed.length) landed = await merged();'), 'a row made meanwhile: merged into');
    assert.ok(s.includes('if (!landed.length) {') && s.includes('already: true, notified: false });'), 'a request that lands nothing: already');
    assert.ok(s.includes('let landed = row ? await merged()'), 'a row read: merged into, never inserted');
    // The test seam (integration-requests.itest.mjs) is set by no caller: declared, read and awaited — nothing else.
    assert.ok(s.includes('export const requestSeam = { beforeWrite: null };'));
    assert.equal(s.split('requestSeam.beforeWrite').length - 1, 2, 'never set in the function');
    // The "already" answer read in this org (the review): another org's request would be answered as this org's.
    assert.ok(s.includes('const [now] = await db.select({ extra: settings.extra }).from(settings).where(eq(settings.orgId, orgId)).limit(1);'), 'REGRESSION: the request re-read from any org');
    // Q15's real guard since §0.224: the PUT writes only the keys a save wrote, never integrationRequests.
    // Since AI scoring batch 2A the server's keys are one set (SERVER_KEYS), integrationRequests in it.
    const revs = read('src/utils/settingsRevs.js');
    assert.ok(revs.includes("&& !SERVER_KEYS.has(k) && k !== 'anthropicApiKey');") && revs.includes("export const SERVER_KEYS = new Set(['integrationRequests', 'dealModel']);"), 'the settings PUT never writes integrationRequests');
});

test('calendar-connections reports provider availability by env NAME presence, never a value', () => {
    const s = code(read('netlify/functions/calendar-connections.mjs'));
    assert.ok(s.includes("google:  !!(process.env.GOOGLE_CLIENT_ID    && process.env.GOOGLE_CLIENT_SECRET),"));
    assert.ok(s.includes("outlook: !!(process.env.MICROSOFT_CLIENT_ID && process.env.MICROSOFT_CLIENT_SECRET),"));
    assert.ok(s.includes('body: JSON.stringify({ userConnections: userRows, orgConnections: orgRows, providers }),'));
});

test('the catalogue is a frozen list of requestable ids, and the settings card no longer promises Gmail/Zoom/DocuSign', async () => {
    const { REQUESTABLE_APPS, REQUESTABLE_IDS, isRequestableApp, requestableApp, cleanNote, NOTE_MAX } = await import('../src/utils/integrationCatalog.js');
    assert.ok(Object.isFrozen(REQUESTABLE_APPS));
    assert.equal(new Set(REQUESTABLE_IDS).size, REQUESTABLE_IDS.length, 'ids are unique');
    assert.ok(isRequestableApp('hubspot'));
    assert.ok(!isRequestableApp('slack'), 'Slack is real, not requestable');
    assert.ok(!isRequestableApp('gcal'), 'the calendars are real, not requestable');
    assert.equal(requestableApp('nope'), null);
    assert.equal(cleanNote('  a\tb  '), 'a b');
    assert.equal(cleanNote('x'.repeat(NOTE_MAX + 50)).length, NOTE_MAX);
    assert.equal(cleanNote(42), '');
    const cat = read('src/Tabs/settings/catalogue.js');
    assert.doesNotMatch(cat, /Gmail, Outlook, Zoom, Docusign, LinkedIn/);
});

// ── Personal BCC addresses + From attribution (state §0.91) ──────────────────

test('email-inbound: a personal address names an ACTIVE roster row and owns the activity; the org address attributes by sender', () => {
    const s = code(read('netlify/functions/email-inbound.mjs'));
    assert.ok(s.includes(".update('user:' + userId)"), 'the user HMAC is in its own namespace');
    assert.ok(s.includes("match(/(?:^|<|\\s)me-(usr_[0-9a-fA-F-]{36})-([a-fA-F0-9]{16})@/)"), 'the personal address is parsed on the app user id');
    assert.ok(s.includes('if (row && row.active !== false) return row;'), 'a deactivated user\'s address stops working');
    assert.ok(s.includes('const orgId = viaUser ? viaUser.orgId : orgFromRecipients(toList);'), 'the personal address names the org');
    assert.ok(s.includes('const owner = viaUser ? { id: viaUser.id, name: viaUser.name, timezone: viaUser.timezone } : await ownerFromSender(orgId, fromEmail);'));
    assert.ok(s.includes('.where(eq(users.orgId, orgId));'), 'sender attribution is org-scoped');
    assert.ok(s.includes('ownerId: owner?.id || null,'), 'the activity carries the owner');
    assert.ok(s.includes('author: fitColumn(activities.author, owner?.name || fromEmail || null),'));   // cut to its column since §0.335
    assert.ok(s.includes('                myAddress = caller?.id ? userAddress(caller.id) : null;'), 'the GET resolves the caller through resolveCaller');
    assert.ok(s.includes("import { serverErrorBody, resolveCaller } from './_lib.mjs';"));
});

test('the profile panel has an Email logging tab that loads the address lazily and copies it', () => {
    const s = code(read('src/components/layout/AppHeader.jsx'));
    assert.ok(s.includes("{canEditCrm(userRole) && panelTabBtn('email','✉️ Email logging')}"));
    assert.ok(s.includes("if (showProfilePanel && profilePanelTab === 'email' && !myBccLoaded) loadMyBcc();"), 'loaded only when the tab opens');
    assert.ok(s.includes("dbFetch('/.netlify/functions/email-inbound')"));
    assert.ok(s.includes('navigator.clipboard.writeText(myBcc.myAddress)'));
    assert.ok(s.includes('Treat this address like a password'));
});

test('the Admin card says every user has a personal address', () => {
    const s = code(read(CA));
    assert.ok(s.includes('Every Admin, Manager and Sales Rep also has a personal address under their avatar → Email logging; email sent with it is owned by them.'));
});

test('the Account rail reads the taxonomy primary from k and skips hidden rows', () => {
    const s = code(read(RAIL));
    assert.ok(s.includes("m.k || m.name || ''"), 'k first');
    assert.ok(s.includes('raw.filter(m => !(m && m.hidden))'), 'hidden industries are not suggested');
});
