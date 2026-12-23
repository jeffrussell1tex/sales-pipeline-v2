// tests/connected-apps-panel.test.mjs — THE GUARD of Connected apps' cards as Settings draws them (state §0.415).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { T } from '../src/Tabs/settings/shared/tokens.js';

page();
const B = bundleOf(`export { AdminView } from './src/Tabs/AdminView.jsx'; export { AppProvider } from './src/AppContext.jsx';
export { setRequestOrg } from './src/utils/storage.js'; export { useState } from 'react';`);
const none = () => {};
const res = (status, body) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => { if (body === undefined) throw new SyntaxError('Unexpected token <'); return body; } });
const later = () => { let done; const p = new Promise((r) => { done = r; }); return Object.assign(p, { done }); };
const MINE = { id: 'ucal_1', provider: 'google', calendarEmail: 'me@acme.test' }, TEAM = { id: 'ocal_1', provider: 'outlook', calendarEmail: 'team@acme.test' };
const SLACK_ON = { connectedApps: { slack: true }, slackConfig: { webhookUrl: 'https://hooks.slack.com/services/T/B/x', channel: '#old', enabled: true }, revs: { slackConfig: 's1', connectedApps: 'c1', webToLead: 'w1' } };
const LATEST = { connectedApps: { slack: true }, slackConfig: { webhookUrl: 'https://hooks.slack.com/services/T/B/x', channel: '#new', enabled: true }, revs: { slackConfig: 's9', connectedApps: 'c9', webToLead: 'w9' } };
const STALE = () => res(409, { error: 'These settings changed since this page loaded.', code: 'stale', stale: ['slackConfig'] });
const LINK = 'T'.repeat(32), FORM = { enabled: true, token: LINK, source: 'Web Form', thankYouUrl: null };
const READS = ['calendar-connections', 'email-inbound', 'job-status'];

// Settings with Connected apps open over the server `on` answers for: `did.asked` each request, `did.puts` each settings save.
const open = async (saved = SLACK_ON, on = none, { result = null, panel = 'apps' } = {}) => {
    const did = { asked: [], puts: [] };
    Object.assign(window, { __getClerkToken: async () => 't', location: { origin: 'https://x.test', assign: none } });
    B.setRequestOrg('org_a');
    globalThis.fetch = async (url, init = {}) => {
        const path = String(url).split('/functions/')[1], method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : null;
        did.asked.push(`${method} ${path}`);
        if (method === 'PUT') did.puts.push(body);
        const answer = await on(method, path, body, did);
        if (answer instanceof Error) throw answer;
        return answer || res(200, path.startsWith('calendar-connections') ? { orgConnections: [TEAM], userConnections: [MINE], providers: { google: true, outlook: true } } : {});
    };
    const Page = () => {
        const [settings, setSettings] = B.useState({ users: [], ...saved }), [outcome, setOutcome] = B.useState(result), [ask, setAsk] = B.useState(panel);
        did.copy = settings;
        did.typed ??= { current: false };
        const ctx = { settings, setSettings, userRole: 'Admin', activeOrgId: 'org_a', loads: { users: { read: true } }, calConnectResult: outcome, setCalConnectResult: setOutcome, setShowProfilePanel: none, settingsTypedRef: did.typed };
        return createElement(B.AppProvider, { value: ctx }, createElement(B.AdminView, { activeOrgId: 'org_a', settings, setSettings, currentUser: 'Ann Admin', openPanelId: ask, onOpenedPanel: () => setAsk(null),
            settingsDirtyRef: { current: false }, setSettingsDirty: none, settingsSaveRef: { current: null }, setActiveTab: none }));
    };
    const s = mount(() => createElement(Page));
    await s.turns(10);
    const buttons = (words) => s.all((n) => n.type === 'button' && s.textOf(n) === words);
    return { s, did, buttons, off: (words, i = 0) => { const b = buttons(words)[i]; assert.ok(b, `no "${words}" is drawn`); return !!b.props.disabled; },
        press: async (words, i = 0) => { const b = buttons(words)[i]; assert.ok(b && !b.props.disabled, `"${words}" cannot be pressed`); s.press(b); await s.turns(8); },
        coloured: (words) => s.all((n) => typeof n.type === 'string' && s.textOf(n) === words && n.props.style?.color).map((n) => n.props.style.color) };
};

test('CP1 one card\'s answer frees no other card\'s button: Slack\'s Disconnect stays off while its save is out, and Configure with it', async () => {
    const save = later(), { s, did, buttons, off, press } = await open(SLACK_ON, (m) => (m === 'PUT' ? save : undefined));
    const disconnects = () => s.all((n) => n.type === 'button' && /^Disconnect/.test(s.textOf(n)));
    s.press(disconnects()[0]); await s.turns(6);
    assert.ok(off('Disconnecting…') && off('Configure'), 'REGRESSION: Configure can be opened over a Disconnect that is out');
    await press('Disconnect');                                            // a calendar's
    assert.ok(did.asked.some((a) => a.startsWith('DELETE calendar-connections')), 'the calendar\'s went out');
    assert.ok(buttons('Disconnecting…').length === 1 && off('Disconnecting…'), 'REGRESSION: a calendar\'s answer made Slack\'s Disconnect live again');
    save.done(res(200, { success: true, revs: { slackConfig: 's2', connectedApps: 'c2' } })); await s.turns(8);
    assert.equal(did.puts.length, 1);
    assert.ok(!off('Configure Slack'));
    // Slack and the web form save the same settings: one holds the other, or a stale refusal's words go with the other's landing.
    const form = later(), two = await open({ ...SLACK_ON, webToLead: FORM }, (m, p, b) => (m === 'PUT' ? ('webToLead' in b ? form : save) : undefined));
    await two.press('Turn off');
    assert.ok(two.off('Disconnect') && two.off('Configure') && !two.off('Disconnect', 1), 'REGRESSION: Slack pressed while the web form saves the same settings');
    form.done(res(200, { success: true, revs: { webToLead: 'w2' }, webToLead: FORM })); await two.s.turns(8);
    const slack = later(), three = await open({ ...SLACK_ON, webToLead: FORM }, (m) => (m === 'PUT' ? slack : undefined));
    await three.press('Disconnect');
    assert.ok(three.off('Turn off') && three.off('New link'), 'REGRESSION: the web form pressed while Slack saves the same settings');
    const four = await open(SLACK_ON, (m) => (m === 'PUT' ? later() : undefined));
    await four.press('Disconnect');
    assert.ok(four.off('Turn on'), 'REGRESSION: the web form turned on while Slack saves the same settings');
});

test('CP1b a stale refusal is taken in place by Connected apps alone: a panel that keeps a draft is drawn again', () => {
    // In place, a draft typed over the old copy would stand under the latest's tokens, and its next Save write over the other Admin's.
    const SRC = new URL('../src/', import.meta.url);
    const takes = readdirSync(SRC, { recursive: true }).filter((f) => /\.jsx?$/.test(f) && /usePanelRevs\([^)]*inPlace/.test(readFileSync(new URL(f.replaceAll('\\', '/'), SRC), 'utf8')));
    assert.deepEqual(takes.map((f) => f.replaceAll('\\', '/')).filter((f) => !f.endsWith('usePanelRevs.js')), ['Tabs/settings/integrations/ConnectedAppsDetail.jsx']);
});

test('CP2 a request keeps its own row; a stale refusal gives Slack\'s button back', async () => {
    const asked = later(), one = await open(SLACK_ON, (m) => (m === 'POST' ? asked : undefined));
    const rows = one.buttons('Request').length;
    await one.press('Request');
    await one.press('Disconnect', 1);                                     // a calendar's, answered while the request is out
    assert.ok(one.off('Sending…') && one.buttons('Request').length === rows - 1, 'REGRESSION: the row freed by another card\'s answer');
    assert.ok(one.buttons('Request').every((b) => !b.props.disabled), 'the other rows are live');
    const two = await open(SLACK_ON, (m, p) => (m === 'PUT' ? STALE() : p === 'settings' ? res(200, { settings: LATEST }) : undefined));
    await two.press('Disconnect');
    assert.ok(two.s.text().includes('These settings changed since this page loaded'), 'said above the panel');
    assert.ok(!two.off('Disconnect'), 'REGRESSION: off for good after a stale refusal');
});

test('CP3 the web form is drawn from the answer of its own save, with its token: Turn off stays off whatever a later read does; unread, neither is taken', async () => {
    const on = { ...SLACK_ON, webToLead: FORM };
    const off = await open(on, (m, p) => (m === 'PUT' ? res(200, { success: true, revs: { webToLead: 'w2' }, webToLead: { ...FORM, enabled: false } }) : p === 'settings' ? res(500, { error: 'Database error' }) : undefined));
    await off.press('Turn off');
    assert.ok(off.buttons('Turn on').length === 1 && off.buttons('New link').length === 0, 'REGRESSION: the card shows the form on after Turn off — New link would turn it on again');
    assert.deepEqual([off.did.copy.revs.webToLead, off.did.asked.filter((a) => a === 'GET settings')], ['w2', []]);
    const blind = await open(on, (m) => (m === 'PUT' ? res(200) : undefined));
    await blind.press('Turn off');
    assert.deepEqual(blind.coloured('Saved, but its answer could not be read. Reload the page to see the form as it is now.'), [T.ok]);
    await blind.press('New link');
    assert.equal(blind.did.puts[1].ifRevs.webToLead, 'w1', 'the token it had: the server refuses it, nothing turned on again');
    const first = await open(SLACK_ON, (m) => (m === 'PUT' ? res(200, { success: true, revs: { webToLead: 'w2' }, webToLead: FORM }) : undefined));
    await first.press('Turn on');
    assert.ok(first.s.text().includes(LINK), 'the link the server made');
    const gate = later(), left = await open(on, (m) => (m === 'PUT' ? gate : undefined));
    await left.press('Turn off');
    B.setRequestOrg('org_b'); gate.done(res(200, { success: true, revs: { webToLead: 'w2' }, webToLead: { ...FORM, enabled: false } })); await left.s.turns(8);
    assert.deepEqual([left.did.copy.webToLead, left.did.copy.revs.webToLead], [FORM, 'w1'], 'answered after a switch: nothing set');
});

test('CP6 the thank-you page is typed and saved on the card: a bad address is refused where it stands, an unsaved one is told to the leave guard, a save lands it — RUN', async () => {
    const at = (st) => st.s.all((n) => n.type === 'input' && n.props.id === 'web-form-thanks')[0], URL_ = 'https://acme.co/thanks';
    const st = await open({ ...SLACK_ON, webToLead: FORM }, (m, p, body) => (m === 'PUT' ? res(200, { success: true, revs: { webToLead: 'w2' }, webToLead: body.webToLead }) : undefined));
    const type = async (v) => { st.s.type(at(st), v); await st.s.turns(3); };
    assert.deepEqual([at(st).props.value, st.off('Save'), st.did.typed.current], ['', true, false], 'untouched: nothing to save');
    await type('acme.co/thanks');
    assert.equal(st.did.typed.current, true, 'REGRESSION: text typed and not saved, lost with no word');
    await st.press('Save');
    assert.ok(st.s.text().includes('Thank-you page: this is not a public web address that starts with https://') && !st.did.puts.length, 'refused, nothing sent');
    await type(URL_);
    assert.ok(!st.s.text().includes('this is not a public web address'), 'the words go with the text');
    await st.press('Save');
    assert.deepEqual([st.did.puts.map((p) => p.webToLead.thankYouUrl), st.did.copy.webToLead.thankYouUrl, at(st).props.value, st.off('Save'), st.did.typed.current], [[URL_], URL_, URL_, true, false]);
    await type(''); await st.press('Save');
    assert.equal(st.did.puts[1].webToLead.thankYouUrl, '', 'a blank takes it off');
    const lost = await open({ ...SLACK_ON, webToLead: FORM }, (m) => (m === 'PUT' ? res(400, { error: 'No.' }) : undefined));
    lost.s.type(at(lost), URL_); await lost.s.turns(3); await lost.press('Save');
    assert.deepEqual([at(lost).props.value, lost.did.typed.current], [URL_, true], 'a refused save keeps the text');
    // Refused as stale: the latest stands in the field, the typed text gone as the banner says, nothing left to save over it.
    const THEIRS = 'https://acme.co/theirs';
    const stale = await open({ ...SLACK_ON, webToLead: FORM }, (m, p) => (m === 'PUT' ? STALE() : p === 'settings' ? res(200, { settings: { ...LATEST, webToLead: { ...FORM, thankYouUrl: THEIRS } } }) : undefined));
    stale.s.type(at(stale), URL_); await stale.s.turns(3); await stale.press('Save');
    assert.deepEqual([at(stale).props.value, stale.off('Save'), stale.did.typed.current], [THEIRS, true, false], 'REGRESSION: the old text stands over the other Admin\'s, one press from replacing it');
    const off = await open({ ...SLACK_ON, webToLead: { ...FORM, enabled: false } });
    assert.equal(at(off), undefined, 'no form, no page');
});

test('CP4 a stale refusal is taken where the panel stands: nothing read again, nothing else out is lost, the next save on the latest tokens', async () => {
    const stale = (extra = none) => (m, p, body, did) => extra(m, p, body, did) || (m === 'PUT' ? (did.puts.length === 1 ? STALE() : res(200, { success: true, revs: {} })) : p === 'settings' ? res(200, { settings: LATEST }) : undefined);
    const reads = (did) => READS.map((r) => did.asked.filter((a) => a === `GET ${r}`).length);
    const one = await open(SLACK_ON, stale(), { result: { status: 'success', provider: 'google', scope: 'user', from: 'apps', reason: null } });
    const before = reads(one.did);
    await one.press('Disconnect');
    assert.deepEqual(reads(one.did), before, 'REGRESSION: the panel read all three again');
    assert.ok(one.s.text().includes('Google Calendar connected — ') && one.s.text().includes('#new'), 'the calendar\'s line stands; the latest is drawn');
    await one.press('Disconnect');
    assert.deepEqual(one.did.puts[1].ifRevs, { connectedApps: 'c9', slackConfig: 's9' }, 'REGRESSION: the next save names the tokens it was refused on');

    const gone = later(), two = await open(SLACK_ON, stale((m) => (m === 'DELETE' ? gone : undefined)));
    await two.press('Disconnect', 1);
    await two.press('Disconnect');
    globalThis.fetch = ((was) => async (url, init) => (String(url).endsWith('calendar-connections') && !init?.method ? res(200, { orgConnections: [TEAM], userConnections: [], providers: {} }) : was(url, init)))(globalThis.fetch);
    gone.done(res(200, { success: true })); await two.s.turns(8);
    assert.ok(!two.s.text().includes('me@acme.test'), 'REGRESSION: a calendar disconnected while the panel was drawn again still reads connected');

    const three = await open(SLACK_ON, stale());
    await three.press('Configure');
    const save = three.s.all((n) => n.type === 'button' && /^Save/.test(three.s.textOf(n)))[0];
    assert.ok(save, 'the Slack window is open');
    three.s.press(save); await three.s.turns(10);
    assert.equal(three.s.all((n) => n.type === 'button' && /^Save/.test(three.s.textOf(n))).length, 0, 'the Slack window closes on the latest, as before');
});

test('CP5 what landed is said in green, a refusal in red; a failed Copy is said beside either', async () => {
    const landed = await open(SLACK_ON, (m, p, b, did) => (m === 'DELETE' ? res(200, { success: true }) : m === 'POST' ? res(200) : p === 'calendar-connections' && did.asked.some((a) => a.startsWith('DELETE')) ? res(500, { error: 'Database error' }) : undefined));
    await landed.press('Request');
    assert.deepEqual(landed.coloured('Requested — Its answer could not be read. Reload the page to see the request.'), [T.ok], 'REGRESSION: a request that landed, in red');
    await landed.press('Disconnect', 1);
    assert.deepEqual(landed.coloured('Disconnected — the connections could not be read again: Database error Reload the page to see them.'), [T.ok]);
    const NO = 'Not allowed here.', refused = await open({ ...SLACK_ON, webToLead: FORM }, (m) => (m === 'GET' ? undefined : res(400, { error: NO })));
    await refused.press('Request'); await refused.press('Disconnect', 1); await refused.press('Disconnect'); await refused.press('Turn off');
    for (const words of [`Not requested — ${NO}`, `Not disconnected — ${NO}`, `Not saved — ${NO}`]) assert.ok(refused.coloured(words).length && refused.coloured(words).every((c) => c === T.danger), words);
    Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('denied'); } } });
    await refused.press('Copy link');
    assert.ok(refused.s.text().includes('Copy failed — select the text') && refused.s.text().includes(`Not saved — ${NO}`), 'REGRESSION: a note standing hides the failed Copy');
});
