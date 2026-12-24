// tests/importers-e2e.test.mjs — the whole road of every CSV import (state §0.447; the batch plan's step 106; guide §18b192;
// Jeff, 15 Dec, Q22 "A", Q23 "A").
//
// Each half of an import had its tests; none crossed them: a lead file's "Est. ARR" was left unmapped and its money stored as 0,
// and an import made a second account of a name another rep's account has. Here a file's bytes go to the real window's own input,
// its buttons are pressed, ModalLayer's handler sends what it sends to the real endpoints, and the rows stored are read. Faked:
// sign-in, Clerk and the database (gates/engine.mjs, helpers/importStore.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { load } from './gates/engine.mjs';
import { importStore } from './helpers/importStore.mjs';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { BYTE_ORDER_MARK } from '../src/utils/csvCells.js';
import { todayLocal } from '../src/utils/dateLocal.js';

const G = globalThis.__gates;
G.sql = true;
const { invalidateRoster } = await import('../netlify/functions/_lib.mjs');
const HANDLERS = {};
for (const f of ['accounts', 'contacts', 'opportunities', 'leads', 'users', 'settings']) HANDLERS[f] = await load(f);
const { ModalLayer, AppProvider, setRequestOrg } = bundleOf(`export { default as ModalLayer } from './src/components/layout/ModalLayer.jsx';
export { AppProvider } from './src/AppContext.jsx';
export { setRequestOrg } from './src/utils/storage.js';`);

const A = { orgId: 'org_a' };
const ADA = { id: 'usr_ada', ...A, clerkUserId: 'user_ada', name: 'Ada Admin', email: 'ada@x.test', role: 'Admin', active: true, profile: { status: 'active' } };
const REA = { id: 'usr_rea', ...A, clerkUserId: 'user_rea', name: 'Rea Rep', email: 'rea@x.test', role: 'User', active: true, profile: { status: 'active' } };
const BOB = { id: 'usr_bob', ...A, clerkUserId: 'user_bob', name: 'Bob Rep', email: 'bob@x.test', role: 'User', active: true, profile: { status: 'active' } };
const ACC = (id, name, more = {}) => ({ id, ...A, name, ownerId: 'usr_rea', accountOwner: 'Rea Rep', accountTier: 'account', parentAccountId: null, mergeArchived: false, mergedIntoId: null, ...more });
const TEAMS = [{ id: 'team_n', name: 'North', repIds: [] }];
const STAGES = ['Qualification', 'Discovery', 'Closed Won', 'Closed Lost'];
const HIDDEN = "An account of this name exists that you can't open — ask an Admin.";

/** The org as it stands, its server, and who asks. `sent`: every request answered, its rows with it. */
function world(tables = {}, me = ADA) {
    const store = importStore({ users: [ADA, REA, BOB], settings: [{ id: 'set', ...A, extra: { teams: TEAMS, funnelStages: STAGES.map((name) => ({ name })) } }], ...tables });
    invalidateRoster();
    const clerk = [];
    Object.assign(G, { ops: [], rows: store.rows, execute: store.execute, clerkCall: (name, asked) => { clerk.push([name, asked]); return { id: 'inv_1', data: [], totalCount: 0 }; },
        auth: { userId: me.clerkUserId, orgId: 'org_a', userRole: me.role, managedReps: [], error: null } });
    const sent = [], w = { ...store, me, clerk, sent, roads: () => sent.map(({ road, status }) => `${road} ${status}`), answered: async (r) => r };
    globalThis.fetch = async (url, { method = 'GET', headers = {}, body = null } = {}) => {
        const u = new URL(url, 'http://app.test'), f = u.pathname.split('/').pop();
        const res = await HANDLERS[f]({ httpMethod: method, headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])), queryStringParameters: Object.fromEntries(u.searchParams), path: u.pathname, body }, {});
        const road = `${method} ${f}${u.search}`;
        sent.push({ road, status: res.statusCode, rows: body && JSON.parse(body), answer: res.body });
        return w.answered(new Response(res.body, { status: res.statusCode }), road);
    };
    return w;
}

const NODE = { offsetWidth: 900, offsetHeight: 700, contains: () => false, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ top: 0, left: 0, right: 900, bottom: 700, width: 900, height: 700 }) };
/** The app's import window over the lists a member's screen holds — of the accounts, the ones they may open, unless handed others. */
function windowOf(w, type, lists = {}) {
    page(); setRequestOrg('org_a');
    const all = w.me.role !== 'User', none = () => {}, held = (t) => [...(w.db[t] || [])];
    const app = {
        recordWait: [], tasks: [], activities: [], taskDueQueue: [], taskReminderQueue: [], dismissedDueTodayAlerts: [], snoozedDueAlerts: [], pressNotices: [], escapeBlocked: () => false,
        loads: new Proxy({}, { get: () => ({ read: true }) }), settings: { users: w.db.users, teams: TEAMS }, allPipelines: [{ id: 'default', name: 'Main', isDefault: true }], activePipeline: { id: 'default' },
        stages: STAGES, currentUserId: w.me.id, myIdHere: w.me.id, currentUser: w.me.name, userRole: w.me.role, canSeeAll: all, activeOrgId: 'org_a',
        accounts: held('accounts').filter((a) => all || !a.ownerId || a.ownerId === w.me.id), contacts: held('contacts'), opportunities: held('opportunities'), leads: held('leads'), ...lists,
        getSubAccounts: () => [], getAccountRollup: () => ({}),
        ...(type === 'leads' ? { showLeadImportModal: true } : { showCsvImportModal: true, csvImportType: type }),
    };
    for (const k of ['Accounts', 'Contacts', 'Opportunities', 'Leads', 'Settings']) {
        const at = k.toLowerCase();
        app[`set${k}`] = (next) => { app[at] = typeof next === 'function' ? next(app[at]) : next; };
        app[`load${k}`] = none;
    }
    app.setShowCsvImportModal = app.setShowLeadImportModal = none;
    const s = mount(() => createElement(AppProvider, { value: app }, createElement(ModalLayer)), { nodeOf: () => NODE });
    const buttons = (words) => s.all((n) => n.type === 'button' && s.textOf(n).includes(words) && !n.props.disabled);
    /** Turns until the window says so, bounded: what never comes fails here. */
    const until = async (words) => { for (let i = 0; i < 100 && !words.test(s.text()); i++) await s.turns(4); assert.match(s.text(), words, 'never said'); };
    const press = (...words) => { for (const one of words) { const at = buttons(one); assert.equal(at.length, 1, `${at.length} buttons “${one}”: ${s.text()}`); s.press(at[0]); } };
    /** A file's bytes, to the window's own input. */
    const choose = async (text) => {
        s.one((n) => n.type === 'input' && n.props.type === 'file', 'the file input').props.onChange({ target: { files: [{ arrayBuffer: async () => new TextEncoder().encode(text).buffer }] } });
        await until(/Found \d+ rows? and/);
    };
    return { s, app, press, choose, until, says: (words) => assert.ok(s.text().includes(words), `not said “${words}”: ${s.text()}`) };
}
const OVER = /Import Complete|Partially Imported/;
const csv = (...lines) => `${lines.join('\r\n')}\r\n`;
/** The rows of a table not there before, less their ids, and each one's keys that hold something. */
const filled = ({ id: _id, orgId: _org, ...row }) => Object.fromEntries(Object.entries(row).filter(([, v]) => v !== null && v !== '' && v !== false && !(Array.isArray(v) && !v.length)));
const named = (rows, name) => { const found = rows.filter((r) => (r.name ?? r.opportunityName ?? r.firstName) === name); assert.equal(found.length, 1, `${found.length} rows “${name}”`); return found[0]; };

// ── The five importers ──────────────────────────────────────────────────────────────────────────────────────────────

test('ACCOUNTS: a file to its stored rows — a new parent and the row under it, whatever their order; a guarded cell and a quoted comma as written; an Overwrite that keeps what its cell leaves blank', async () => {
    const w = world({ accounts: [ACC('a1', 'Beta', { city: 'Old', website: 'keep.test' })] }), v = windowOf(w, 'accounts');
    await v.choose(BYTE_ORDER_MARK + csv('Account Name,Parent Account,City,Website,Account Owner', 'Gulf Dock,Gulf,Waco,,Bob Rep', '"Harbor, Inc.",,"Dallas, TX",harbor.test,', "Gulf,,'=Reno,,", 'BETA,,New,,'));
    v.press('Preview', 'Check for Duplicates', 'Overwrite all', 'Import');
    await v.until(OVER);
    assert.deepEqual(w.roads(), ['POST accounts?check=owners 200', 'POST accounts 201', 'POST accounts 201', 'PUT accounts 200']);
    const gulf = named(w.db.accounts, 'Gulf');
    assert.deepEqual(filled(gulf), { name: 'Gulf', city: '=Reno', accountTier: 'account' });
    assert.deepEqual(filled(named(w.db.accounts, 'Gulf Dock')), { name: 'Gulf Dock', city: 'Waco', accountTier: 'business_unit', parentAccountId: gulf.id, ownerId: 'usr_bob', accountOwner: 'Bob Rep' });
    assert.deepEqual(filled(named(w.db.accounts, 'Harbor, Inc.')), { name: 'Harbor, Inc.', city: 'Dallas, TX', website: 'harbor.test', accountTier: 'account' });
    assert.deepEqual(w.db.accounts[0], ACC('a1', 'Beta', { city: 'New', website: 'keep.test' }), 'an Overwrite writes the cells it fills, and never the name');
    assert.ok(w.db.accounts.every((a) => a.orgId === 'org_a'));
    assert.deepEqual(v.app.accounts.map((a) => a.id).sort(), w.db.accounts.map((a) => a.id).sort(), 'the screen holds the rows stored');
    v.says('3 accounts created, 1 overwritten');
});

test('CONTACTS: a file to its stored rows — a new company made once for its two rows, each linked to it; an Overwrite; the owners by id', async () => {
    const held = { id: 'c1', ...A, firstName: 'Old', lastName: 'Hand', email: 'old@x.test', phone: '111', notes: 'keep', company: 'Beta', accountId: 'a1', ownerId: 'usr_rea', assignedRep: 'Rea Rep', mergeArchived: false };
    const w = world({ accounts: [ACC('a1', 'Beta')], contacts: [held] }), v = windowOf(w, 'contacts');
    await v.choose(csv('First Name,Last Name,Email,Business Phone,Company', 'Ann,One,ann@x.test,222,Zeta Works', 'Bo,Two,bo@x.test,,ZETA WORKS', 'Cy,Three,cy@x.test,,beta', 'Old,Hand,old@x.test,333,'));
    v.press('Preview', 'Check for Duplicates', 'Overwrite all', 'Import');
    await v.until(OVER);
    assert.deepEqual(w.roads(), ['POST contacts?check=owners 200', 'POST accounts?check=owners 200', 'POST accounts 201', 'POST contacts 201', 'PUT contacts 200']);
    assert.equal(w.db.accounts.length, 2, 'one company for its two rows');
    const zeta = named(w.db.accounts, 'Zeta Works'), mine = { ownerId: 'usr_ada', assignedRep: 'Ada Admin' };
    assert.deepEqual(filled(zeta), { name: 'Zeta Works', accountTier: 'account', ownerId: 'usr_ada', accountOwner: 'Ada Admin' });
    assert.deepEqual(w.db.contacts.slice(1).map(filled), [
        { firstName: 'Ann', lastName: 'One', email: 'ann@x.test', phone: '222', company: 'Zeta Works', accountId: zeta.id, ...mine },
        { firstName: 'Bo', lastName: 'Two', email: 'bo@x.test', company: 'Zeta Works', accountId: zeta.id, ...mine },
        { firstName: 'Cy', lastName: 'Three', email: 'cy@x.test', company: 'Beta', accountId: 'a1', ...mine },
    ]);
    assert.deepEqual(w.db.contacts[0], { ...held, phone: '333' });
    v.says('1 new company was added to your Accounts list');
});

test('DEALS: a file to its stored rows — an amount, a date and a stage as a sheet writes them; an Overwrite that keeps its next steps and adds its move to the history', async () => {
    const was = { prevStage: null, stage: 'Qualification', date: '2026-01-02' };
    const held = { id: 'd1', ...A, opportunityName: 'Old deal', account: 'Beta', accountId: 'a1', stage: 'Qualification', arr: '100', ownerId: 'usr_rea', salesRep: 'Rea Rep', pipelineId: 'default', nextSteps: 'keep', stageHistory: [was], stageChangedDate: '2026-01-02' };
    const w = world({ accounts: [ACC('a1', 'Beta')], opportunities: [held] }), v = windowOf(w, 'opportunities');
    await v.choose(csv('Opportunity Name,Account Name,Amount,Close Date,Stage,Next Steps', 'New deal,BETA,"$1,500",3/4/2027,discovery,Call', 'Old deal,Beta,"$2,000.50",,DISCOVERY,'));
    v.press('Preview', 'Check for Duplicates', 'Overwrite all', 'Import');
    await v.until(OVER);
    assert.deepEqual(w.roads(), ['POST opportunities?check=true 200', 'PUT opportunities?check=true 200', 'POST opportunities 201', 'PUT opportunities 200']);
    const { dealScore: _score, ...made } = filled(w.db.opportunities[1]);
    assert.deepEqual(made, { opportunityName: 'New deal', account: 'Beta', accountId: 'a1', arr: 1500, implementationCost: 0, forecastedCloseDate: '2027-03-04', stage: 'Discovery', nextSteps: 'Call',
        pipelineId: 'default', ownerId: 'usr_ada', salesRep: 'Ada Admin', createdBy: 'Ada Admin', createdDate: todayLocal(), stageChangedDate: todayLocal() });
    const now = w.db.opportunities[0];
    assert.deepEqual([now.stage, now.arr, now.nextSteps, now.ownerId, now.salesRep, now.accountId, now.stageHistory[0]], ['Discovery', 2000.5, 'keep', 'usr_rea', 'Rea Rep', 'a1', was]);
    assert.deepEqual(now.stageHistory.slice(1).map(({ timestamp: _at, ...move }) => move), [{ prevStage: 'Qualification', stage: 'Discovery', date: todayLocal(), author: 'Ada Admin', authorId: 'usr_ada', source: 'import' }]);
    v.says('1 opportunity created, 1 overwritten');
});

test('LEADS: a file to its stored rows — its money and its Mobile stored where the file names no "Phone" and says "Est. ARR"; an email already a lead skipped, by its row', async () => {
    const w = world({ leads: [{ id: 'l1', ...A, email: 'held@x.test' }] }), v = windowOf(w, 'leads');
    await v.choose(csv('First Name,Last Name,Email,Est. ARR,Mobile,Lead Owner', 'Ann,One,ann@x.test,"$2,500",713 555 0100,rea rep', '', 'He,Ld,HELD@x.test,1,2,'));
    v.press('Preview', 'Import 1 Lead');
    await v.until(OVER);
    assert.deepEqual(w.roads(), ['POST leads?check=true 200', 'POST leads 201']);
    assert.equal(w.db.leads.length, 2);
    const { firstName, lastName, email, phone, estimatedARR, ownerId, assignedTo, status, source } = w.db.leads[1];
    assert.deepEqual({ firstName, lastName, email, phone, estimatedARR, ownerId, assignedTo, status, source },
        { firstName: 'Ann', lastName: 'One', email: 'ann@x.test', phone: '713 555 0100', estimatedARR: 2500, ownerId: 'usr_rea', assignedTo: 'Rea Rep', status: 'New', source: 'CSV Import' },
        'REGRESSION (§0.447): a lead file lost its money, its phone or its owner without a word');
    v.says('1 Lead Imported'); v.says('Row 4: already a lead (HELD@x.test)');
});

test('TEAM MEMBERS: a file to its invitations — a role and a team as the file writes them, a member already here left out; the row stored, on its team\'s list', async () => {
    const w = world(), v = windowOf(w, 'users');
    await v.choose(csv('Email,Name,Role,Team', 'cy@x.test,Cy New,manager,NORTH', 'REA@x.test,Rea Rep,Sales Rep,'));
    v.press('Preview', 'Review', 'Send 1 invitation');
    await v.until(/Invitations Sent/);
    assert.deepEqual(w.roads(), ['POST users 201', 'PUT settings 200']);
    assert.deepEqual(w.clerk.filter(([name]) => name === 'createOrganizationInvitation').map(([, { organizationId, emailAddress, role }]) => [organizationId, emailAddress, role]), [['org_a', 'cy@x.test', 'org:member']]);
    assert.equal(w.db.users.length, 4);
    const { name, email, role, team, active, clerkUserId, profile } = w.db.users[3];
    assert.deepEqual([name, email, role, team, active, clerkUserId, profile.teamId, profile.status], ['Cy New', 'cy@x.test', 'Manager', 'North', false, null, 'team_n', 'Invited']);
    assert.deepEqual(w.sent[1].rows.teams.map((t) => [t.id, t.repIds]), [['team_n', [w.db.users[3].id]]]);
    v.says('1 invitation sent');
});

// ── A name an account has ───────────────────────────────────────────────────────────────────────────────────────────

const BOBS = ACC('a_bob', 'Hidden Co', { ownerId: 'usr_bob', accountOwner: 'Bob Rep' });
const namesStored = (w) => w.db.accounts.map((a) => a.name);
/** Nothing of an account a rep can't open in any answer they were given. */
const nothingTold = (w) => { for (const { answer } of w.sent) assert.doesNotMatch(answer, /a_bob|Hidden Co|usr_bob|Bob Rep/); };

test("a Sales Rep's accounts file names another rep's account: that row and the one under it are listed by their rows and never stored, the rest are; nothing of the account is told", async () => {
    const w = world({ accounts: [BOBS] }, REA), v = windowOf(w, 'accounts');
    await v.choose(csv('Account Name,Parent Account', 'New One,', ' HIDDEN CO ,', 'Under It,Hidden Co'));
    v.press('Preview', 'Check for Duplicates');
    await v.until(OVER);
    assert.deepEqual(namesStored(w), ['Hidden Co', 'New One'], 'REGRESSION (§0.447): an import made a second account of a name');
    assert.equal(w.db.accounts[1].ownerId, 'usr_rea');
    v.says(`Row 3 · Account Name “HIDDEN CO” ${HIDDEN}`); v.says('Row 4 · Parent Account “HIDDEN CO” Its parent “HIDDEN CO” (row 3) is refused too.');
    nothingTold(w);
});

test("a Sales Rep's contacts file names another rep's account as a Company: no second company is made and that contact is left out, by its row; the other rows and their company are stored", async () => {
    const mine = { id: 'c1', ...A, firstName: 'Old', lastName: 'Hand', email: 'old@x.test', phone: '1', company: null, accountId: null, ownerId: 'usr_rea', assignedRep: 'Rea Rep', mergeArchived: false };
    const w = world({ accounts: [BOBS], contacts: [mine] }, REA), v = windowOf(w, 'contacts');
    await v.choose(csv('First Name,Last Name,Email,Business Phone,Company', 'Ann,One,ann@x.test,2,Hidden Co', 'Bo,Two,bo@x.test,3,Zeta', 'Old,Hand,old@x.test,4,hidden co'));
    v.press('Preview', 'Check for Duplicates', 'Overwrite all', 'Import');
    await v.until(OVER);
    assert.deepEqual(namesStored(w), ['Hidden Co', 'Zeta'], 'REGRESSION (§0.447): an import made a second account of a name');
    assert.deepEqual(w.db.contacts[0], mine, 'an Overwrite naming it writes nothing');
    assert.deepEqual(w.db.contacts.slice(1).map((c) => [c.firstName, c.accountId]), [['Bo', w.db.accounts[1].id]]);
    v.says(`Row 2 · Company “Hidden Co” ${HIDDEN}`); v.says(`Row 4 · Company “Hidden Co” ${HIDDEN}`);
    nothingTold(w);
});

test('two windows whose checks both pass before either writes: one account of the shared name, the other window told by its row, the rest of both stored, their Overwrites too', async () => {
    const w = world({ accounts: [ACC('a1', 'Beta'), ACC('a2', 'Gamma')] });
    // Neither window hears its check until both have asked.
    let checked = 0; const waiting = [];
    w.answered = async (r, road) => { if (road.includes('check') && ++checked < 2) await new Promise((go) => waiting.push(go)); else waiting.splice(0).forEach((go) => go()); return r; };
    const [one, two] = [windowOf(w, 'accounts'), windowOf(w, 'accounts')];
    await one.choose(csv('Account Name,City', 'Shared,', 'Only One,', 'Beta,Reno')); await two.choose(csv('Account Name,City', 'Only Two,', 'SHARED,', 'Gamma,Waco'));
    for (const v of [one, two]) v.press('Preview', 'Check for Duplicates', 'Overwrite all', 'Import');
    await one.until(OVER); await two.until(OVER);
    assert.deepEqual(namesStored(w).map((n) => n.toLowerCase()).sort(), ['beta', 'gamma', 'only one', 'only two', 'shared'], 'REGRESSION (§0.447): two imports at once made two accounts of a name');
    const [lost, words] = namesStored(w).includes('SHARED') ? [one, 'Row 2 · Account Name “Shared”'] : [two, 'Row 3 · Account Name “SHARED”'];
    lost.says(words); lost.says('already exists — reload the page, then import this row again.'); lost.says('1 account created, 1 overwritten. 1 did not save');
    assert.deepEqual(w.db.accounts.slice(0, 2).map((a) => a.city), ['Reno', 'Waco'], "the row refused holds back none of its file's Overwrites");
    assert.equal(w.refused(), 1, 'held by the write\'s own batch: both reads came before either landed');
});

test('a parent whose name is taken after the check, and an Overwrite refused beside it: both are said, each in its own words', async () => {
    const w = world({ accounts: [ACC('a1', 'Beta')] }), v = windowOf(w, 'accounts');
    w.answered = async (r, road) => {
        if (road === 'POST accounts?check=owners') w.db.accounts.push(ACC('a9', 'GULF'));
        return road === 'PUT accounts' ? new Response(JSON.stringify({ error: 'Rea Rep is deactivated.' }), { status: 400 }) : r;
    };
    await v.choose(csv('Account Name,Parent Account,City', 'Gulf,,', 'Gulf Dock,Gulf,', 'Beta,,Reno'));
    v.press('Preview', 'Check for Duplicates', 'Overwrite all', 'Import');
    await v.until(OVER);
    v.says('1 of the failures are parent accounts (Gulf)'); v.says('Rea Rep is deactivated.');
});

test('a file sent again after an answer that was lost, the page not reloaded: the rows that landed are refused in words, the one new row lands', async () => {
    const w = world({ accounts: [] }), first = windowOf(w, 'accounts');
    w.answered = async (r, road) => { if (road === 'POST accounts') throw new TypeError('Failed to fetch'); return r; };
    await first.choose(csv('Account Name', 'Zed', 'Yak'));
    first.press('Preview', 'Check for Duplicates');
    await first.until(/2 may have saved/);
    w.answered = async (r) => r;
    const again = windowOf(w, 'accounts', { accounts: [] });
    await again.choose(csv('Account Name', 'Zed', 'Yak', 'Xi'));
    again.press('Preview', 'Check for Duplicates');
    await again.until(OVER);
    assert.deepEqual(namesStored(w), ['Zed', 'Yak', 'Xi'], 'REGRESSION (§0.447): a file sent again made its accounts twice');
    again.says('Row 2 · Account Name “Zed” An account named “Zed” already exists — reload the page, then import this row again.');
    again.says('1 account created');
});
