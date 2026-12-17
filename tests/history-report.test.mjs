// tests/history-report.test.mjs — a saved report of one account's, contact's or deal's history (state §0.363; Jeff, 16 Dec,
// the three "Save as report" buttons: "Make them work").
//
// They saved three sources with no filter, so every one opened on the whole org. A report's filter now names one record by
// its id and reads its logs by Activity History's own rule. Run here: the rule, the words, what a prompt may not say, who
// may pick what, and the whole road — a history picked and saved, opened from the library, its filter drawn, taken off and
// put back, the rows beside Activity History's own — and a scheduled delivery of one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { filtersFor, resolveWhere, whereLabel, runReport, listsReadBy, historyReportOf } from '../src/utils/reportQuery.js';
import { contactLogs } from '../src/utils/historyFeed.js';
import { historyListsOf, roleGateOf } from '../src/utils/reportScope.js';
import { recordChoices, recordWords } from '../src/utils/recordChoices.js';
import { promptVocabulary, understoodFor } from '../src/utils/reportPrompt.js';
import { validateReading } from '../netlify/functions/_reportPromptShape.mjs';
import { ROOT, sourceOf } from './gates/engine.mjs';
import { keptMemos, bundleSlot } from './helpers/keptReact.mjs';

const G = globalThis.__gates;
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8').replace(/\r\n/g, '\n');
const ORG = 'org_hr';
const ADA = { id: 'usr_hr_ada', name: 'Ada', userType: 'Admin', active: true };
const MAX = { id: 'usr_hr_max', name: 'Max', userType: 'Manager', teamId: 'w', active: true };
const KAY = { id: 'usr_hr_kay', name: 'Kay', userType: 'User', teamId: 'w', active: true };
const SAM = { id: 'usr_hr_sam', name: 'Sam', userType: 'User', teamId: 'e', active: true };
const USERS = [ADA, MAX, KAY, SAM];
const TEAMS = [{ id: 'w', name: 'West' }, { id: 'e', name: 'East' }];
const rec = (id, owner, more) => ({ id, orgId: ORG, ownerId: owner ? owner.id : null, ...more });

// Two accounts, two contacts and two deals of one name; a record merged into the first account and the first contact.
const ACCOUNTS = [rec('acc_1', KAY, { name: 'Acme' }), rec('acc_2', SAM, { name: 'Acme', parentAccountId: 'acc_p', accountTier: 'site' }), rec('acc_p', SAM, { name: 'Parent Co' }),
    rec('acc_old', KAY, { name: 'Acme Old', mergeArchived: true, mergedIntoId: 'acc_1' }), rec('acc_open', null, { name: 'Nobody Co' })];
const CONTACTS = [rec('con_1', KAY, { firstName: 'Lee', lastName: 'Ng', title: 'Buyer', accountId: 'acc_1' }), rec('con_2', SAM, { firstName: 'Lee', lastName: 'Ng', title: 'Chemist', accountId: 'acc_2' }),
    rec('con_old', KAY, { firstName: 'Leigh', lastName: 'Ng', mergeArchived: true, mergedIntoId: 'con_1' }), rec('con_open', null, { firstName: 'No', lastName: 'Body' })];
const DEALS = [rec('o1', SAM, { opportunityName: 'Roof', account: 'Acme', accountId: 'acc_1', stage: 'Proposal', contactIds: ['con_old'] }), rec('o2', SAM, { opportunityName: 'Roof', account: 'Acme', accountId: 'acc_2', stage: 'Proposal' }),
    rec('o3', KAY, { opportunityName: 'Twins', account: 'Acme', stage: 'Proposal', contactIds: ['con_2'] })];   // no link: neither Acme's
const TODAY = new Date(), DAY = `${TODAY.getFullYear()}-${String(TODAY.getMonth() + 1).padStart(2, '0')}-${String(TODAY.getDate()).padStart(2, '0')}`;
// Each log of its own type, so a report by type names the logs it counted.
const log = (type, more, owner = KAY) => rec('act_' + type, owner, { type, date: DAY, ...more });
const ACTS = [log('OnAccount', { accountId: 'acc_1' }), log('OnMerged', { accountId: 'acc_old' }), log('OnDeal', { opportunityId: 'o1' }), log('OnContact', { contactId: 'con_1' }), log('OnOldContact', { contactIds: ['con_old'] }),
    log('OnTwin', { accountId: 'acc_2' }), log('OnTwinDeal', { opportunityId: 'o2' }), log('OnTwinContact', { contactId: 'con_2' }), log('OnTwinless', { opportunityId: 'o3' }), log('OnNothing', {})];
const THEIRS = {
    Account: { acc_1: ['OnAccount', 'OnContact', 'OnDeal', 'OnMerged'], acc_2: ['OnTwin', 'OnTwinContact', 'OnTwinDeal'], acc_p: [] },   // acc_p: not its sub-account's (the account alone, as Activity History)
    Contact: { con_1: ['OnContact', 'OnDeal', 'OnOldContact'], con_2: ['OnTwinContact', 'OnTwinless'] },
    Opportunity: { o1: ['OnDeal'], o2: ['OnTwinDeal'] },
};
const ALL = { opportunities: DEALS, accounts: ACCOUNTS, allAccounts: ACCOUNTS, linkDeals: DEALS, contacts: CONTACTS, leads: [], activities: ACTS, settings: {} };
const counted = (result) => result.rows.map((r) => r.keys[1]).sort();
const runOf = (body, data = ALL) => runReport({ ...body, ...body.filters }, data, { fiscalStart: 1 });

// ── the rule ─────────────────────────────────────────────────────────────────
test('a report on one record counts that record\'s logs alone: an account\'s its own, its deals\' and its contacts\', never the other of its name; a contact\'s its deals\' too; a deal\'s its own; what was logged on one merged into it as well', () => {
    for (const [what, of] of Object.entries(THEIRS)) for (const [id, types] of Object.entries(of)) {
        assert.deepEqual(counted(runOf(historyReportOf(what, { id, name: 'any name' }))), types, `${what} ${id}`);
    }
    // A record merged away since the report was saved reads as the one it was merged into.
    assert.deepEqual(counted(runOf(historyReportOf('Account', { id: 'acc_old', name: 'Acme Old' }))), THEIRS.Account.acc_1);
    assert.deepEqual(counted(runOf(historyReportOf('Contact', { id: 'con_old', name: 'Leigh Ng' }))), THEIRS.Contact.con_1);
    // One the reader's lists do not hold: by its id alone, never by the name saved with it.
    const bare = { ...ALL, accounts: [], allAccounts: [], contacts: [], opportunities: [], linkDeals: [] };
    assert.deepEqual(counted(runOf(historyReportOf('Account', { id: 'acc_1', name: 'Acme' }), bare)), ['OnAccount']);
    assert.deepEqual(counted(runOf(historyReportOf('Contact', { id: 'con_1', name: 'Lee Ng' }), bare)), ['OnContact']);
    assert.deepEqual(counted(runOf(historyReportOf('Account', { id: 'acc_gone', name: 'Acme' }))), []);
});

test('one merged into a record the reader does not hold is read by the ids of its merges — an account\'s logs and a contact\'s alike, through one merged twice; one held reads as the screen does', () => {
    // A rep's list: the two merged away are theirs, the one that was kept is another member's.
    const gone = (id, into, more) => rec(id, KAY, { mergeArchived: true, mergedIntoId: into, ...more });
    const accounts = [gone('acc_a', 'acc_b', { name: 'A' }), gone('acc_b', 'acc_k', { name: 'B' }), rec('acc_c', KAY, { name: 'C' })];
    const contacts = [gone('con_a', 'con_b', { firstName: 'A' }), gone('con_b', 'con_k', { firstName: 'B' }), rec('con_on', KAY, { firstName: 'On', accountId: 'acc_k' })];
    const deals = [rec('d_k', KAY, { account: 'K', accountId: 'acc_k', contactIds: ['con_k'] }), rec('d_c', KAY, { account: 'C', accountId: 'acc_c' })];
    const acts = [log('OnKept', { accountId: 'acc_k' }), log('OnOld', { accountId: 'acc_a' }), log('OnKeptDeal', { opportunityId: 'd_k' }), log('OnKeptContact', { contactId: 'con_on' }), log('OnOther', { accountId: 'acc_c' }), log('OnOtherDeal', { opportunityId: 'd_c' }),
        log('ToKept', { contactId: 'con_k' }), log('ToOld', { contactIds: ['con_a'] }), log('Nothing', {})];
    const data = { ...ALL, accounts, allAccounts: accounts, contacts, opportunities: deals, linkDeals: deals, activities: acts };
    const of = (what, id) => counted(runOf(historyReportOf(what, { id, name: 'x' }), data));
    assert.deepEqual(of('Account', 'acc_a'), ['OnKept', 'OnKeptContact', 'OnKeptDeal', 'OnOld'], 'REGRESSION: a merged-away account\'s report read nothing');
    assert.deepEqual(of('Account', 'acc_b'), of('Account', 'acc_a'), 'the second of the two, with what still names the one merged into it: the same account');
    assert.deepEqual(of('Account', 'acc_c'), ['OnOther', 'OnOtherDeal']);
    assert.deepEqual(of('Contact', 'con_a'), ['OnKeptDeal', 'ToKept', 'ToOld'], 'REGRESSION: a merged-away contact\'s report read that one alone');
    // A merge leaves a log's other people as they were, so one merged in earlier still counts — and all reads as it does to a member who holds the one kept.
    assert.deepEqual(of('Contact', 'con_b'), ['OnKeptDeal', 'ToKept', 'ToOld'], 'REGRESSION: the logs that name a contact merged into it before are gone');
    const whole = { ...data, accounts: [...accounts, rec('acc_k', SAM, { name: 'K' })], allAccounts: [...accounts, rec('acc_k', SAM, { name: 'K' })], contacts: [...contacts, rec('con_k', SAM, { firstName: 'K' })] };
    for (const [what, id] of [['Account', 'acc_a'], ['Account', 'acc_b'], ['Contact', 'con_a'], ['Contact', 'con_b']]) assert.deepEqual(of(what, id), counted(runOf(historyReportOf(what, { id, name: 'x' }), whole)), id);
    // Two merged into each other (no such merge is made) end, and read their own two.
    const loop = [gone('acc_a', 'acc_b', { name: 'A' }), gone('acc_b', 'acc_a', { name: 'B' })];
    assert.deepEqual(counted(runOf(historyReportOf('Account', { id: 'acc_a', name: 'x' }), { ...data, accounts: loop, allAccounts: loop })), ['OnOld']);
});

test("contactLogs over the app's whole contacts, a merged-away one in them: what names the one merged away is the survivor's, and an Undo gives it back (the merged-away guard's resolver)", () => {
    const of = (id, contacts) => ACTS.filter(contactLogs(id, { contacts, deals: DEALS })).map((a) => a.type).sort();
    assert.deepEqual([of('con_1', CONTACTS), of('con_old', CONTACTS)], [THEIRS.Contact.con_1, THEIRS.Contact.con_1]);
    const undone = CONTACTS.map((c) => ({ ...c, mergeArchived: false, mergedIntoId: null }));
    assert.deepEqual([of('con_1', undone), of('con_old', undone)], [['OnContact'], ['OnDeal', 'OnOldContact']]);
    assert.deepEqual([contactLogs('', { contacts: CONTACTS, deals: DEALS })({ contactId: '' }), contactLogs(null)({ contactId: null })], [false, false], 'no contact: no log');
});

test('whose a log is, is read from every deal and account the reader holds; which logs are counted, from the narrowed ones', () => {
    const narrowed = { ...ALL, opportunities: [], accounts: [], activities: ACTS.filter((a) => a.type !== 'OnAccount') };
    assert.deepEqual(counted(runOf(historyReportOf('Account', { id: 'acc_1', name: 'Acme' }), narrowed)), ['OnContact', 'OnDeal', 'OnMerged'], 'REGRESSION: a call on a colleague\'s deal left out of that deal\'s account');
    assert.deepEqual(counted(runOf(historyReportOf('Contact', { id: 'con_1', name: 'Lee Ng' }), narrowed)), ['OnContact', 'OnDeal', 'OnOldContact']);
    const { allAccounts, linkDeals, ...delivered } = ALL;   // a delivery hands in one list of each
    assert.deepEqual(counted(runOf(historyReportOf('Account', { id: 'acc_1', name: 'Acme' }), delivered)), THEIRS.Account.acc_1);
});

test('with another filter both must hold; a source that has no such filter drops it and says so', () => {
    const body = historyReportOf('Account', { id: 'acc_1', name: 'Acme' });
    body.filters.where.push({ id: 'type', op: 'in', value: ['OnDeal', 'OnTwinDeal'] });
    assert.deepEqual(counted(runOf(body)), ['OnDeal']);
    const r = runReport({ source: 'Leads', where: [{ id: 'contact', op: 'eq', value: 'con_1', name: 'Lee Ng' }] }, ALL);
    assert.deepEqual(r.where, []);
    assert.ok(r.warnings.some((w) => w.includes('contact')));
    assert.deepEqual(['Opportunities', 'Accounts', 'Leads'].flatMap((s) => filtersFor(s).filter((f) => f.kind === 'record')), []);
});

test('the stored entry: its id, "is" alone and the name saved with it; one with no id is dropped; a name on any other filter is not kept', () => {
    const w = (o) => resolveWhere('Activity', [o]);
    assert.deepEqual(w({ id: 'account', op: 'ne', value: ' acc_1 ', name: ' Acme ' }).where, [{ id: 'account', op: 'eq', value: 'acc_1', name: 'Acme' }]);
    assert.deepEqual(w({ id: 'deal', op: 'eq', value: 'o1' }).where, [{ id: 'deal', op: 'eq', value: 'o1' }]);
    for (const value of ['', '  ', null, undefined, ['acc_1'], { id: 'acc_1' }]) {
        const r = w({ id: 'account', op: 'eq', value, name: 'Acme' });
        assert.deepEqual([r.where.length, r.dropped.length], [0, 1], `${JSON.stringify(value)} names no record`);
    }
    assert.deepEqual(w({ id: 'type', op: 'eq', value: 'Call', name: 'Acme' }).where, [{ id: 'type', op: 'eq', value: 'Call' }]);
});

test('the filter in words: the record\'s name now, where the lists hold it; else the name saved; else that it is not in them', () => {
    const say = (id, value, name, data) => whereLabel('Activity', { id, op: 'eq', value, name }, data);
    assert.equal(say('account', 'acc_1', 'Acme before', ALL), 'Account is Acme');
    assert.equal(say('account', 'acc_old', 'Acme Old', ALL), 'Account is Acme', 'one merged away, as the one it was merged into');
    assert.equal(say('contact', 'con_open', 'N. B.', ALL), 'Contact is No Body');
    assert.equal(say('deal', 'o3', 'Old twins', ALL), 'Deal is Twins');
    // Two of one name: what the pickers tell them apart by, worked out from the lists.
    assert.deepEqual([say('account', 'acc_2', 'Acme', ALL), say('contact', 'con_1', 'L. Ng', ALL), say('contact', 'con_old', 'Leigh', ALL), say('deal', 'o2', 'Roof', ALL)],
        ['Account is Acme (site of Parent Co)', 'Contact is Lee Ng (Buyer)', 'Contact is Lee Ng (Buyer)', 'Deal is Roof (Acme · Proposal · 2 of 2 of this name)'], 'REGRESSION: two records of one name read alike');
    assert.equal(say('contact', 'con_1', 'L. Ng', { ...ALL, contacts: CONTACTS.filter((c) => c.id !== 'con_2').map((c) => (c.id === 'con_old' ? { ...c, firstName: 'Lee' } : c)) }), 'Contact is Lee Ng', 'one merged into it is no other of its name');
    assert.equal(say('account', 'acc_gone', 'Gone Co', ALL), 'Account is Gone Co');
    assert.equal(say('account', 'acc_1', 'Acme before'), 'Account is Acme before', 'no lists handed in');
    for (const [id, words] of [['account', 'an account'], ['contact', 'a contact'], ['deal', 'a deal']]) assert.ok(say(id, 'x', undefined, ALL).endsWith(` is ${words} not in your lists`));
});

test('what "Save as report" saves fits its column and names the record by id; a record with no name is still that record', () => {
    const long = historyReportOf('Account', { id: 'acc_1', name: 'A'.repeat(255) });
    assert.deepEqual([long.name.length, long.filters.where[0].value], [255, 'acc_1']);
    // One that shares its name says which it is — kept whole where the name is cut, in the description too; the filter holds the name alone.
    const twin = historyReportOf('Contact', { id: 'con_1', name: 'Lee Ng', sub: 'Buyer' });
    assert.deepEqual([twin.name, twin.description.includes('logged with Lee Ng (Buyer), by month'), twin.filters.where[0].name], ['Contact history — Lee Ng (Buyer)', true, 'Lee Ng']);
    const longTwin = historyReportOf('Account', { id: 'acc_1', name: 'A'.repeat(255), sub: 'site of Parent Co' });
    assert.deepEqual([longTwin.name.length, longTwin.name.endsWith('A (site of Parent Co)')], [255, true]);
    assert.equal(historyReportOf('Deal', { id: 'x', name: 'A'.repeat(255), sub: 'S'.repeat(400) }).name.length, 255);
    const bare = historyReportOf('Opportunity', { id: 'o9', name: undefined });
    assert.deepEqual([bare.name, counted(runOf({ ...bare, filters: { ...bare.filters } }))], ['Opportunity history report', []]);
    assert.ok(!bare.description.includes('undefined'));
    assert.deepEqual(['Account', 'Contact', 'Opportunity'].map((w) => historyReportOf(w, { id: 'x', name: 'X' }).description.split('. ')[1]), ['Its tasks and deals are not in it.', 'Its tasks and deals are not in it.', 'Its tasks are not in it.'], 'what the screen lists beside the logs');
});

// ── a prompt names no record ─────────────────────────────────────────────────
test('a prompt is neither offered a record nor may it name one: not in what Claude is sent, and left out and named when its answer holds one', () => {
    const sent = promptVocabulary();
    assert.deepEqual(sent.sources.find((s) => s.id === 'Activity').filters.map((f) => f.id), ['rep', 'type', 'outcome']);
    assert.ok(!JSON.stringify(sent).includes('"record"'));
    const got = validateReading({ source: 'Activity', dims: ['type'], metrics: ['activities'], period: 'all', from: 'none', to: 'none', chartType: 'bar', name: 'n', notes: [],
        where: [{ id: 'account', op: 'eq', value: 'Acme' }, { id: 'contact', op: 'eq', value: 'Lee' }, { id: 'deal', op: 'eq', value: 'Roof' }, { id: 'type', op: 'eq', value: 'Call' }] }, 'calls with Acme');
    assert.deepEqual(got.definition.where, [{ id: 'type', op: 'eq', value: 'Call' }], 'REGRESSION: a name read as an id — a report of nothing');
    assert.deepEqual(got.notes, ['Not a filter on Activity, left out: account, contact, deal.']);
    assert.deepEqual(understoodFor({ source: 'Activity', where: [{ id: 'account', op: 'eq', value: 'acc_1', name: 'Acme' }] }).find((c) => c.kind === 'filter').text, 'Account is Acme', 'a definition that holds one still reads');
});

// ── who may pick what ────────────────────────────────────────────────────────
test('the records a filter offers: every live one for an Admin or a Dispatcher; a Manager\'s team\'s, with the accounts and contacts their deals name; a Sales Rep\'s own by id, nobody\'s left out', () => {
    const lists = (role, me) => { const l = historyListsOf({ accounts: ACCOUNTS, contacts: CONTACTS, deals: DEALS }, roleGateOf(role, { me, users: USERS, teams: TEAMS }), { orgId: ORG, role }); return Object.values(l).map((x) => x.map((r) => r.id)); };
    const every = [['acc_1', 'acc_2', 'acc_p', 'acc_open'], ['con_1', 'con_2', 'con_open'], ['o1', 'o2', 'o3']];
    assert.deepEqual(lists('Admin', ADA.id), every);
    assert.deepEqual(lists('Dispatcher', 'usr_hr_dis'), every);
    assert.deepEqual(lists('Manager', MAX.id), [['acc_1', 'acc_2'], ['con_1', 'con_2'], ['o3']], 'Kay\'s, and what her deal names');
    assert.deepEqual(lists('User', KAY.id), [['acc_1'], ['con_1'], ['o3']], 'her own alone: not the contact her deal names');
    assert.deepEqual(lists('User', SAM.id), [['acc_2', 'acc_p'], ['con_2'], ['o1', 'o2']]);
    assert.deepEqual(lists('User', null), [[], [], []], 'a member not known here: nobody\'s, never the unassigned');
    // A Manager's deal still naming a contact merged away names the one it was merged into; a foreign row is never offered.
    const old = { accounts: ACCOUNTS.map((a) => ({ ...a, ownerId: a.mergeArchived ? KAY.id : null })), contacts: CONTACTS.map((c) => ({ ...c, ownerId: c.mergeArchived ? KAY.id : null })), deals: [{ ...DEALS[0], ownerId: KAY.id }] };
    const gate = roleGateOf('Manager', { me: MAX.id, users: USERS, teams: TEAMS });
    const of = (o) => { const l = historyListsOf(o, gate, { orgId: ORG, role: 'Manager' }); return [l.accounts, l.contacts, l.deals].map((x) => x.map((r) => r.id)); };
    assert.deepEqual(of(old), [['acc_1'], ['con_1'], ['o1']], 'the merged-away ones Kay owns are not offered');
    assert.deepEqual(of({ ...old, deals: old.deals.map((o) => ({ ...o, orgId: 'org_other' })) }), [[], [], []]);
});

test('two records of one name read apart: an account by its parent, a contact by title and company, a deal by account and stage, else by its place', () => {
    const of = (kind, list) => recordChoices(kind, list, ACCOUNTS).map((r) => [r.id, r.name, r.sub]);
    assert.deepEqual(of('account', ACCOUNTS.slice(0, 2)), [['acc_1', 'Acme', ''], ['acc_2', 'Acme', 'site of Parent Co']]);
    assert.deepEqual(of('contact', CONTACTS.slice(0, 2)), [['con_1', 'Lee Ng', 'Buyer'], ['con_2', 'Lee Ng', 'Chemist']]);
    assert.deepEqual(of('deal', DEALS.slice(0, 2)), [['o1', 'Roof', 'Acme · Proposal · 1 of 2 of this name'], ['o2', 'Roof', 'Acme · Proposal · 2 of 2 of this name']]);
    // Whatever order the list came in, the same rows and the same places: a name saved yesterday still says which it is.
    for (const [kind, list] of [['account', ACCOUNTS], ['contact', CONTACTS], ['deal', DEALS]]) assert.deepEqual(of(kind, [...list].reverse()), of(kind, list), kind);
    assert.deepEqual([recordWords('deal', DEALS[1], DEALS), recordWords('deal', DEALS[1], [...DEALS].reverse()), recordWords('deal', DEALS[2], DEALS)], ['Roof (Acme · Proposal · 2 of 2 of this name)', 'Roof (Acme · Proposal · 2 of 2 of this name)', 'Twins']);
    assert.deepEqual(of('account', [{ id: 'a', name: 'Shell' }, { id: 'b', name: 'Shell ' }]), [['a', 'Shell', '1 of 2 of this name'], ['b', 'Shell', '2 of 2 of this name']], 'a space after the name tells nobody anything');
    assert.deepEqual(of('contact', [{ id: 'c', email: 'a@b.test' }, { id: 'd' }]), [['c', 'a@b.test', ''], ['d', 'Unknown contact', '']]);
});

// ── the whole road, drawn and pressed ────────────────────────────────────────
// The tab whole, its state kept between draws: every useState is kept under the line that calls it, so a press changes what
// the next draw shows, as it does on screen. Every element drawn is kept with its props.
const React = createRequire(import.meta.url)('react');
const ME = 'clerk_hr_me';
globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };   // the tab's own memory, kept empty
let held = new Map(), drawn = [], built = [];   // the bundle's lines: a state is found by the name it is given in the file
const memos = keptMemos();   // and what a screen works out once and keeps (tests/helpers/keptReact.mjs)
const keptState = (init) => {
    const slot = bundleSlot();
    if (!held.has(slot)) held.set(slot, typeof init === 'function' ? init() : init);
    return [held.get(slot), (v) => held.set(slot, typeof v === 'function' ? v(held.get(slot)) : v)];
};
const TAB = (() => {
    const react = { ...React, ...memos.hooks, useState: keptState, createElement: (type, props, ...kids) => { drawn.push({ type, props: props || {}, kids }); return React.createElement(type, props, ...kids); } };
    const out = buildSync({ stdin: { contents: `${read('src/Tabs/ReportsTab.jsx')}\nexport { AppProvider } from '../AppContext.jsx';\nexport { setRequestOrg } from '../utils/storage.js';`, resolveDir: fileURLToPath(new URL('src/Tabs/', ROOT)), loader: 'jsx' },
        bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
        banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    built = out.outputFiles[0].text.split('\n');
    const m = { exports: {} };
    const clerk = { useAuth: () => ({ getToken: async () => '', isSignedIn: true, userId: ME }), useUser: () => ({ user: null }), useOrganization: () => ({}) };
    const require = createRequire(import.meta.url);
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? clerk : id === 'react' ? react : require(id)), m, m.exports);
    m.exports.setRequestOrg(ORG);   // the org on screen: an answer for another changes nothing
    return m.exports;
})();
const draw = (me = ADA, over = {}) => {
    const ctx = { settings: { users: USERS, teams: TEAMS, territories: [], fiscalYearStart: '1' }, opportunities: DEALS, visibleAllPipelines: DEALS, accounts: ACCOUNTS, contacts: CONTACTS, tasks: [], activities: ACTS, leads: [],
        currentUser: me.name, userRole: me.userType, getQuarter: () => 'Q1', getQuarterLabel: () => 'Q1', getStageColor: () => '#000', exportToCSV: () => {}, visibleAccounts: [], visibleContacts: [], visibleTasks: [],
        isMobile: false, setViewingAccount: () => {}, showConfirm: () => {}, myProfileHere: null, myIdHere: me.id, loads: {}, activeOrgId: ORG, settingsOrgId: ORG, ...over };
    drawn = [];
    memos.draw();
    return renderToStaticMarkup(createElement(TAB.AppProvider, { value: ctx }, createElement(TAB.default))).replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
};
const slotNamed = (name) => { const at = [...held.keys()].filter((k) => built[Number(k.split(':')[0]) - 3].includes(`[${name},`)); assert.equal(at.length, 1, name); return at[0]; };   // new Function puts two lines before the bundle's
const wordsOf = (k) => (Array.isArray(k) ? k.map(wordsOf).join('') : typeof k === 'string' || typeof k === 'number' ? String(k) : k?.props ? wordsOf(k.props.children) : '');
const one = (what, pick) => { const hits = drawn.filter(pick); assert.equal(hits.length, 1, `${what}: ${hits.length}`); return hits[0]; };
const button = (words) => one(words, (e) => e.type === 'button' && wordsOf(e.kids).replace(/\s+/g, ' ').trim().startsWith(words));
const press = (words) => { const b = button(words); assert.ok(!b.props.disabled, `${words} is off`); return b.props.onClick({ stopPropagation() {}, preventDefault() {} }); };
const field = (label) => one(label, (e) => e.props['aria-label'] === label);
const input = (label, value) => field(label).props.onChange({ target: { value } });
const report = () => one('the chart', (e) => typeof e.type === 'function' && e.type.name === 'ReportChart').props.result;
// A press that saves: what was sent, answered with its own row, as the server answers it.
const saved = async (words) => {
    const sent = [], was = [globalThis.window, globalThis.fetch];
    globalThis.window = {};
    globalThis.fetch = async (url, o) => { const body = JSON.parse(o.body); sent.push([o.method, body]); return { ok: true, status: 201, json: async () => ({ report: { ...body, ownerId: ME, isShared: false } }) }; };
    try { await press(words); }
    finally { [globalThis.window, globalThis.fetch] = was; if (was[0] === undefined) delete globalThis.window; }
    assert.equal(sent.length, 1);
    return sent[0];
};

// Each: the sub-tab, the filter's kind, the record, its name, and it and the other of that name as they are told apart.
const PICKS = { Account: ['Account history', 'account', 'acc_1', 'Acme', 'Acme', 'Acme (site of Parent Co)'], Contact: ['Contact history', 'contact', 'con_1', 'Lee Ng', 'Lee Ng (Buyer)', 'Lee Ng (Chemist)'],
    Opportunity: ['Opportunity history', 'deal', 'o1', 'Roof', 'Roof (Acme · Proposal · 1 of 2 of this name)', 'Roof (Acme · Proposal · 2 of 2 of this name)'] };
for (const [what, [subTab, kind, id, name, said, twinSaid]] of Object.entries(PICKS)) {
    test(`${what} history saved, then opened from the library: the same logs Activity History lists, the filter drawn and removable — DRAWN and PRESSED`, async () => {
        held = new Map();
        draw();
        press('Activity History');
        draw();
        press(subTab);
        draw();
        assert.equal(button('Save as report').props.disabled, true, 'nothing picked: nothing to save');
        // The pick itself (the deal's picker is a list of rows of its own, drawn once opened).
        const slot = { Account: 'selectedAccountId', Contact: 'selectedContactId', Opportunity: 'selectedOppId' }[what];
        held.set(slotNamed(slot), id);
        const shown = draw();
        const screen = what === 'Opportunity' ? null : [...new Set(drawn.flatMap((e) => (Array.isArray(e.props.events) ? e.props.events : [])).filter((e) => e.type === 'activity').map((e) => e.actType))].sort();
        if (screen) assert.deepEqual(screen, THEIRS[what][id], 'what Activity History lists');
        else assert.match(shown, /\b1 activities\b/);
        const [method, body] = await saved('Save as report');
        assert.deepEqual([method, body.filters.where], ['POST', [{ id: kind, op: 'eq', value: id, name }]]);

        draw();
        press('Saved reports');
        draw();
        const card = one('the card', (e) => e.props.onOpen && e.props.r?.id === body.id);
        assert.equal(card.props.r.name, `${what} history — ${said}`);
        // As if renamed since: what is drawn is its name now, what is read its id.
        card.props.onOpen({ ...card.props.r, filters: { ...card.props.r.filters, where: [{ ...card.props.r.filters.where[0], name: 'Named before' }] } });
        draw();
        assert.deepEqual(counted(report()), THEIRS[what][id], 'REGRESSION: it opened on the whole org\'s activity');
        assert.deepEqual([report().warnings, report().rows.every((r) => r.keys[0] === DAY.slice(0, 7))], [[], true], 'every field it was saved with is the source\'s; by month');
        const line = () => one('the preview\'s line', (e) => e.type === 'div' && wordsOf(e.kids).startsWith('Chart: '));
        const label = { account: 'Account', contact: 'Contact', deal: 'Deal' }[kind];
        assert.ok(wordsOf(line().kids).includes(` · only ${kind} is ${said}`), `REGRESSION: the preview's line names it otherwise — ${wordsOf(line().kids)}`);
        press('Filters');
        assert.ok(draw().includes(` ${label} is ${said} × `), 'the filter in words');
        // Saved as it stands: the description says the name now, the filter keeps what it held.
        const asHeld = (await saved('✓ Save to library'))[1];
        assert.ok(asHeld.description.endsWith(` · ${label} is ${said}`), `REGRESSION: the old name in the description — ${asHeld.description}`);
        assert.deepEqual(asHeld.filters.where, [{ id: kind, op: 'eq', value: id, name: 'Named before' }]);
        draw(); press('Saved reports'); draw();
        one('the card', (e) => e.props.onOpen && e.props.r?.id === body.id).props.onOpen(asHeld);
        draw();
        if (!drawn.some((e) => e.props.title === 'Remove this filter')) { press('Filters'); draw(); }

        // Taken off: the whole org's again. Then one put back, from the list: the other of that name.
        one('its ×', (e) => e.props.title === 'Remove this filter').props.onClick();
        draw();
        press('↺ Update preview');
        draw();
        assert.equal(report().count, ACTS.length);
        input('Filter field', kind);
        draw();
        assert.equal(button('+ Add').props.disabled, true, 'no record picked: nothing to add');
        assert.ok(!drawn.some((e) => e.props['aria-label'] === 'Filter operator'), 'a record is or is not the one: no operator to pick');
        input(`Search ${kind}s`, 'zzz');
        assert.ok(draw().includes(`No ${kind} matches that.`), 'REGRESSION: a search that found nothing says there is nothing to pick from');
        // By what tells it apart as well as by its name.
        input(`Search ${kind}s`, { account: 'site of', contact: 'chemist', deal: '2 of 2 this' }[kind]);
        draw();
        button({ account: 'Acmesite of Parent Co', contact: 'Lee NgChemist', deal: 'RoofAcme · Proposal · 2 of 2 of this name' }[kind]);
        input(`Search ${kind}s`, name.slice(0, 3));
        draw();
        if (what === 'Account') assert.deepEqual(drawn.filter((e) => e.type === 'button' && wordsOf(e.kids).startsWith('Acme')).map((e) => wordsOf(e.kids)), ['Acme', 'Acmesite of Parent Co'], 'the live ones alone, told apart');
        const other = { Account: 'Acmesite of Parent Co', Contact: 'Lee NgChemist', Opportunity: 'RoofAcme · Proposal · 2 of 2 of this name' }[what];
        press(other);
        draw();
        // Another field: what was picked for the last one is not picked for it.
        const next = kind === 'deal' ? 'account' : 'deal';
        input('Filter field', next);
        draw();
        assert.equal(button('+ Add').props.disabled, true, `REGRESSION: a ${kind} added as a ${next}`);
        input('Filter field', kind);
        draw();
        press(other);
        draw();
        // Changed: the search again, then the pick made anew.
        press('Change');
        draw();
        assert.equal(button('+ Add').props.disabled, true);
        press(other);
        draw();
        press('+ Add');
        draw();
        press('↺ Update preview');
        draw();
        const twin = { Account: 'acc_2', Contact: 'con_2', Opportunity: 'o2' }[what];
        assert.deepEqual([report().where, counted(report())], [[{ id: kind, op: 'eq', value: twin, name }], THEIRS[what][twin]]);
        const [put, edited] = await saved('✓ Save to library');
        assert.deepEqual([put, edited.id, edited.filters.where], ['PUT', body.id, [{ id: kind, op: 'eq', value: twin, name }]], 'saved back to its own row');
        assert.ok(edited.description.endsWith(` is ${twinSaid}`));
    });
}
test('a history report saved before the filter — fields no source has, no filter — still opens, and says what it lost — DRAWN', () => {
    held = new Map();
    draw(); press('Saved reports');
    draw();
    const old = { id: 'rpt_old', name: 'Account history — Acme', ownerId: ME, isShared: false, source: 'Contacts', dims: [{ id: 'date', label: 'Date', kind: 'dim' }, { id: 'type', label: 'Type', kind: 'dim' }], metrics: [{ id: 'count', label: 'Events', kind: 'metric' }], chartType: 'table', filters: null, config: null };
    held.set(slotNamed('savedReportsList'), [old]);
    draw();
    one('the card', (e) => e.props.onOpen && e.props.r?.id === 'rpt_old').props.onOpen(old);
    draw();
    assert.equal(report().count, DEALS.length);
    assert.ok(report().warnings.some((w) => w.includes('no longer exist')));
});

test('the records the filter offers are the ones the viewer may pick: a Sales Rep\'s own, by id — DRAWN', () => {
    held = new Map();
    draw(KAY); press('Saved reports');
    draw(KAY);
    const mine = { id: 'rpt_k', ownerId: ME, isShared: false, config: null, ...historyReportOf('Account', { id: 'acc_1', name: 'Acme' }) };
    held.set(slotNamed('savedReportsList'), [mine]);
    draw(KAY);
    one('the card', (e) => e.props.onOpen && e.props.r?.id === 'rpt_k').props.onOpen(mine);
    draw(KAY);
    assert.deepEqual(counted(report()), THEIRS.Account.acc_1, 'REGRESSION: her call on a colleague\'s deal left out of that deal\'s account');
    press('Filters');
    draw(KAY);
    const offered = (kind) => { input('Filter field', kind); draw(KAY); return one('the picker', (e) => e.type?.name === 'RecordPicker').props.rows.map((r) => r.id); };
    assert.deepEqual([offered('account'), offered('contact'), offered('deal')], [['acc_1'], ['con_1'], ['o3']]);
    // A contact added while the builder stays open is offered.
    input('Filter field', 'contact');
    draw(KAY, { contacts: [...CONTACTS, rec('con_new', KAY, { firstName: 'Zoe', lastName: 'New' }), rec('con_twin', SAM, { firstName: 'Lee', lastName: 'Ng', title: 'Buyer' })] });
    assert.deepEqual(one('the picker', (e) => e.type?.name === 'RecordPicker').props.rows.map((r) => [r.id, r.sub]), [['con_1', 'Buyer · 1 of 2 of this name'], ['con_new', '']], 'REGRESSION: the picker keeps the contacts of the first look');
});

// ── a delivery of one ────────────────────────────────────────────────────────
test('a delivery of a history report counts the same logs: the contacts are read, in the org and as the owner\'s list holds them, only for a report on an account or a contact — RUN', async () => {
    const readsContacts = (source, ids) => listsReadBy({ source, where: ids.map((id) => ({ id, op: 'eq', value: 'x' })) }).includes('contacts');
    assert.deepEqual([['account'], ['contact'], ['deal'], ['type'], []].map((l) => readsContacts('Activity', l)), [true, true, false, false, false]);
    assert.equal(readsContacts('Opportunities', ['account']), false, 'a deal report\'s Account is its name');
    const { deliverReport } = await import(new URL('netlify/functions/report-deliveries.mjs', ROOT).href);
    const run = async (body, role) => {
        const owner = { id: KAY.id, orgId: ORG, clerkUserId: ME, name: 'Kay', role, active: true, email: '' };
        const TABLES = { users: [owner], opportunities: DEALS, accounts: ACCOUNTS, contacts: CONTACTS, activities: ACTS, leads: [], settings: [] };
        Object.assign(G, { ops: [], sql: true, rows: (op) => TABLES[op.table] || [] });
        try {
            const r = await deliverReport({ id: 'rpt_x', orgId: ORG, ownerId: ME, name: 'x', ...body, config: { delivery: { enabled: true, cadence: 'daily', hour: 8, minute: 0, timezone: 'UTC', emailTo: [KAY.id] } } }, { trigger: 'manual' });
            const asked = Object.fromEntries(['activities', 'contacts'].map((t) => [t, G.ops.filter((o) => o.kind === 'select' && o.table === t).map((o) => { const q = o.sql(); return [q.text.slice(q.text.indexOf('where')).replace(/"\w+"\."/g, '"'), q.params]; })]));
            return { rows: r.rows, asked };
        } finally { G.sql = false; }
    };
    for (const [what, id] of [['Account', 'acc_1'], ['Contact', 'con_1'], ['Opportunity', 'o1']]) {
        for (const role of ['Admin', 'User']) {
            const { rows, asked } = await run(historyReportOf(what, { id, name: 'x' }), role);
            // A colleague's deal (o1) is on no list a rep's GETs hand them: their tab cannot place her call on it, nor may the email.
            const placed = THEIRS[what][id].filter((type) => role === 'Admin' || what === 'Opportunity' || type !== 'OnDeal');
            assert.equal(rows, placed.length, `${what} as ${role}`);
            // A rep's contacts are the ones their list holds — theirs and the unassigned (contacts.mjs GET) — and the logs their own.
            assert.deepEqual(asked.contacts, what === 'Opportunity' ? [] : role === 'Admin' ? asked.activities : [[asked.activities[0][0].replace('"owner_id" = $2', '("owner_id" = $2 or "owner_id" is null)'), asked.activities[0][1]]], 'the same org, the owner\'s list');
            assert.ok(asked.activities[0][1].includes(ORG) && asked.activities[0][1].includes(KAY.id) === (role === 'User'));
        }
    }
    assert.deepEqual((await run({ source: 'Activity', dims: [], metrics: [], filters: null }, 'Admin')).asked.contacts, [], 'a report on no record reads no contact');
    assert.ok(sourceOf('saved-reports').includes('filters:'), 'stored as sent');
});
