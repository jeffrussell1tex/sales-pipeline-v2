// tests/record-owner.test.mjs — THE GUARD for which records are a member's (state §0.349; guide §18b179; OPEN_ITEMS
// "Left by §0.328" (c), §1 item 8; Jeff, 13 Dec: "Rep-deals rule", then "All Recommended (Recommended)" — option A on
// all fifteen questions of docs/design/rep-deals/DESIGN.md §9, recorded in ANSWERS.md).
//
// A record's member is its owner id (`usr_…`); the display name beside it is a label. Until this rule some sixty
// sites decided "whose" by the stored name — a rename moved no record, two members of one name pooled, and a name
// typed for nobody counted as somebody's (docs/design/rep-deals/MAP.md). B1 builds the rule and this guard with no
// behaviour change; B2-B13 move the sites onto it, each lowering the ledger below.
//   RULE      src/utils/recordOwner.js runs on made-up rows (MR1): two members of one name, a renamed member, a wrong-
//             case name with no owner, an unassigned row, another org's row carrying the member's id, a null caller, a
//             Clerk id handed in, a removed member, a name typed for no member; a file's cell carries no suffix
//   ROSTER    the job roster's ownedBy and the rule agree (MR2); the copies the rule replaced import it
//   HOME      Home drawn from MR1's org (MR3, B2 — state §0.350): the quota card is quarterAttainment over the member's
//             own deals by id — a renamed member's win counts, a namesake's and an unassigned one do not, another org's
//             row carrying the id neither; the plate, the overdue count and done-this-week are hers and the open pool;
//             deals advanced, Worth Your Attention and the feed hers alone; the Viewing slice moves none of it (Q5);
//             the words say the real percent, the bars stop at full (Q6)
//   SUITES    this file is in the harness's SUITES (MR6)
//   GUARD     every .js, .jsx and .mjs under src/ and netlify/functions is parsed (@babel/parser) and walked with its
//             bindings; a decision keyed on a record's stored name (class N) or on a member's name, team or
//             territory (class M) — shapes D1-D8 below — fails unless HELD, each entry its count, its batch and its why.
//             The ledger is a CEILING — its entries and the sites they hold, both pinned — lowered by each batch that
//             removes entries; adding an entry, or a site under one (a higher n), is
//             Jeff's call, said here.
//
// Its reach, stated: N is a member access named for a record's owner-name column (salesRep, assignedTo, author,
// accountOwner, assignedRep, repName, assignee), an `x.rep` operand (`x.rep.id`, `x.rep.name` are a member's own
// fields, never N), a computed key bound to the name-column registry, a `||` / `??` / `?:` holding one, String() or a
// trim or case of one, a call to a function whose return is one (found by a first pass, through relative imports),
// a const or let bound to one, and an entry of a managedReps list. M is `.name` (and, compared, `.team` / `.territory`)
// read off a member binding: a name the house gives a member (u, user, member, mgr, manager, me, person, rep, usr),
// a `.rep` / `.user` / `.member` / `.manager` access, a callback parameter or loop variable over a list whose text
// reads users, roster, people, members, reps or staff, or a `find` / `filter` result over one. A name reached any other
// way — a parameter of a plain function, a value read back out of an object built elsewhere — is not seen; those sites
// are the batches' own pins.
//   D1  ===, ==, !==, != with an N or M                       D5  a lookup keyed by one: .get(), .set(), obj[N]
//   D2  .has(), .includes(), .indexOf() of an N or M           D6  eq / ne / inArray / like / ilike on an N
//   D3  a membership predicate (is…/in…/same…/owns…/belongs…   D7  !N in a || or && — unassigned decided by a name —
//       naming Visible, Member, Owner, Mine, Rep or Name)          inside a find-like callback or a returned value
//       handed an N                                           D8  under src/: an owner id decided by hand —
//   D4  a person found by name, team or territory inside a         .has() / .includes() of X.ownerId, or X.ownerId
//       find, filter, some, every or findIndex callback            ===/!== a name inside a find-like callback
// Left alone, by the shapes' own reach: drawing a name, writing one (`salesRep: x`), a required field checked, a write
// deciding a blank outside a callback, ids compared on the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { quarterOf, currentQuarter, fiscalStartOf } from '../src/utils/quarters.js';
import { isoLocal } from '../src/utils/dateLocal.js';
import { quarterAttainment } from '../src/utils/pipelineReport.js';
import {
    APP_USER_ID_PREFIX, isAppUserId, ownerIdOf, memberIdOf, isUnassigned, isOwnedBy, recordsOf, isMineOrOpen,
    memberIdSet, inMembers, OWNER_NAME_KEYS, rosterById, ownerShownOf, hasNoMemberOwner, ownerWords, ownerExportName,
} from '../src/utils/recordOwner.js';
import { teamIdOfMember, teamMemberIds, territoryNamesOf, standsInTerritory } from '../src/utils/teamMembership.js';
import { ownedBy } from '../netlify/functions/_jobRoster.mjs';
import { OWNER_NAME_COLUMNS, isAppUserId as isAppUserIdServer, APP_USER_ID_PREFIX as PREFIX_SERVER } from '../netlify/functions/_ownership.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url)).replace(/\\/g, '/');
const read = (p) => readFileSync(ROOT + p, 'utf8').replace(/\r\n/g, '\n');

// ── MR1: the rule on made-up rows ────────────────────────────────────────────────────────────────────────────────
const A = 'org_rule_A';
const B = 'org_rule_B';
const A_KAREN = { id: 'usr_a_karen', orgId: A, name: 'Karen Russell', role: 'User' };
const A_KAREN_2 = { id: 'usr_a_karen_2', orgId: A, name: 'Karen Russell', role: 'User' };   // two members of one name
const A_DANA = { id: 'usr_a_dana', orgId: A, name: 'Dana Newname', role: 'User' };          // renamed since her deal was saved
const B_KAREN = { id: 'usr_b_karen', orgId: B, name: 'Karen Russell', role: 'User' };
const ROSTER_A = [A_KAREN, A_KAREN_2, A_DANA];
const DEALS = [
    { id: 'd1', orgId: A, ownerId: A_KAREN.id, salesRep: 'Karen Russell' },
    { id: 'd2', orgId: A, ownerId: A_KAREN_2.id, salesRep: 'Karen Russell' },
    { id: 'd3', orgId: A, ownerId: A_DANA.id, salesRep: 'Dana Oldname' },
    { id: 'd4', orgId: A, ownerId: null, salesRep: 'karen russell' },              // wrong case, no owner
    { id: 'd5', orgId: A, ownerId: null, salesRep: '' },                           // unassigned
    { id: 'd6', orgId: B, ownerId: A_KAREN.id, salesRep: 'Karen Russell' },       // another org's row carrying her id
    { id: 'd7', orgId: A, ownerId: 'usr_removed', salesRep: 'Mike Brown' },       // a removed member's
    { id: 'd8', orgId: A, ownerId: null, salesRep: 'Nobody TEST' },               // typed for no member
    { id: 'd9', orgId: A, ownerId: '   ', salesRep: undefined },                  // an owner of blanks is none
];
const ids = (rows) => rows.map((r) => r.id);
const inA = { orgId: A };

test('MR1 ids: the app-id check is one copy; an owner id is trimmed, blank is none; a member\'s id only when an app id', () => {
    assert.equal(APP_USER_ID_PREFIX, 'usr_');
    assert.equal(isAppUserId('usr_x'), true);
    for (const v of ['usr_', 'user_2abc', '', null, undefined, 7, { id: 'usr_x' }]) assert.equal(isAppUserId(v), false, String(v));
    assert.equal(isAppUserIdServer, isAppUserId, '_ownership.mjs hands out the rule\'s own check');
    assert.equal(PREFIX_SERVER, APP_USER_ID_PREFIX);
    assert.equal(ownerIdOf({ ownerId: ' usr_a ' }), 'usr_a');
    for (const r of [{ ownerId: '   ' }, { ownerId: null }, {}, null, { ownerId: 5 }]) assert.equal(ownerIdOf(r), null);
    assert.equal(memberIdOf(A_KAREN), A_KAREN.id);
    assert.equal(memberIdOf(' usr_a_dana '), 'usr_a_dana');
    assert.equal(memberIdOf('user_2abc'), null, 'a Clerk id is no member id here');
    assert.equal(memberIdOf({ id: null }), null);
    assert.equal(memberIdOf(null), null);
    assert.equal(isUnassigned(DEALS[4]), true);
    assert.equal(isUnassigned(DEALS[8]), true);
    assert.equal(isUnassigned(DEALS[0]), false);
});

test('MR1 counted against a member: their owner id alone — a rename keeps the record, a namesake gets none, the org named holds', () => {
    assert.deepEqual(ids(recordsOf(A_KAREN, DEALS, inA)), ['d1'], 'by name, d2 (her namesake) and d4 (a wrong case, nobody\'s) pooled in');
    assert.deepEqual(ids(recordsOf(A_KAREN_2, DEALS, inA)), ['d2'], 'two members of one name kept apart');
    assert.deepEqual(ids(recordsOf(A_DANA, DEALS, inA)), ['d3'], 'by name, a renamed member\'s deal was lost');
    assert.deepEqual(ids(recordsOf(B_KAREN, DEALS, { orgId: B })), [], 'org B\'s Karen owns none of org A\'s by her name');
    assert.deepEqual(ids(recordsOf(A_KAREN, DEALS)), ['d1', 'd6'], 'no org named: none asked — the caller\'s list is one org\'s');
    assert.deepEqual(ids(recordsOf(A_KAREN, DEALS, { orgId: null })), [], 'an org named as null (not loaded) fails closed');
    assert.equal(isOwnedBy({ id: 'x', ownerId: A_KAREN.id }, A_KAREN, inA), false, 'a record with no org fails closed when one is named');
    assert.equal(isOwnedBy(DEALS[0], A_KAREN.id, inA), true, 'a member handed as an id');
    for (const r of DEALS) assert.equal(isOwnedBy(r, A_KAREN, inA), r.id === 'd1', r.id);
});

test('MR1 the null caller: an unknown member never meets an unassigned row; a null leaves no trace in a set', () => {
    for (const nobody of [null, undefined, {}, { id: null }, { id: '' }, '', 'user_2abc']) {
        assert.equal(isOwnedBy(DEALS[4], nobody), false, `isOwnedBy ${JSON.stringify(nobody)}`);
        assert.equal(isMineOrOpen(DEALS[4], nobody), false, `isMineOrOpen ${JSON.stringify(nobody)} — the member is asked first`);
        assert.deepEqual(recordsOf(nobody, DEALS), []);
    }
    assert.equal(isOwnedBy({ ownerId: 'user_2abc' }, 'user_2abc'), false, 'a Clerk id handed in matches nothing');
    assert.equal(memberIdSet([null, undefined, '', { id: null }, 'user_2abc', { id: 'user_2x' }]).size, 0, 'memberIdSet([null]) is empty');
    assert.equal(memberIdSet(null).size, 0);
    for (const r of DEALS) {
        assert.equal(inMembers(r, new Set()), false, `an empty set matches nothing — ${r.id}`);
        assert.equal(inMembers(r, memberIdSet([null])), false, `nor a set built from a null — ${r.id}`);
        assert.equal(inMembers(r, [A_KAREN.id]), false, `nor an array in a set's place — ${r.id}`);
    }
    assert.equal(inMembers({ ownerId: 'x' }, new Set(['x'])), false, 'a set holding no app id matches nothing it holds');
});

test('MR1 sets of members: owned by one of them, in the org named; an unassigned record never', () => {
    const team = memberIdSet([A_KAREN, A_DANA.id, null]);
    assert.deepEqual([...team], [A_KAREN.id, A_DANA.id]);
    assert.deepEqual(ids(DEALS.filter((r) => inMembers(r, team))), ['d1', 'd3', 'd6']);
    assert.deepEqual(ids(DEALS.filter((r) => inMembers(r, team, inA))), ['d1', 'd3']);
    assert.deepEqual(ids(DEALS.filter((r) => inMembers(r, team, { orgId: null }))), []);
});

test('MR1 a Mine list with the open pool: the member\'s own or nobody\'s, in the org named', () => {
    assert.deepEqual(ids(DEALS.filter((r) => isMineOrOpen(r, A_KAREN, inA))), ['d1', 'd4', 'd5', 'd8', 'd9'],
        'nobody\'s rows are open by id — a name typed on them (d4, d8) gives them to no one');
    assert.deepEqual(ids(DEALS.filter((r) => isMineOrOpen(r, A_KAREN))), ['d1', 'd4', 'd5', 'd6', 'd8', 'd9']);
    assert.equal(isMineOrOpen(null, A_KAREN), false);
    assert.equal(isMineOrOpen(DEALS[4], A_KAREN, { orgId: null }), false);
});

test('MR1 whose, drawn: the member\'s current name; a removed member\'s and a typed name said as such; a file\'s cell plain', () => {
    const byId = rosterById(ROSTER_A);
    const shown = Object.fromEntries(DEALS.map((r) => [r.id, ownerShownOf(r, byId, 'opportunity')]));
    assert.deepEqual(shown.d3, { id: A_DANA.id, name: 'Dana Newname', kind: 'member' }, 'a rename shows everywhere, no data rewrite');
    assert.deepEqual(shown.d7, { id: 'usr_removed', name: 'Mike Brown', kind: 'former' });
    assert.deepEqual(shown.d8, { id: null, name: 'Nobody TEST', kind: 'named' });
    assert.deepEqual(shown.d4, { id: null, name: 'karen russell', kind: 'named' }, 'a wrong case is no member');
    assert.deepEqual(shown.d5, { id: null, name: '', kind: 'none' });
    assert.deepEqual(shown.d9, { id: null, name: '', kind: 'none' });
    assert.equal(ownerWords(shown.d1), 'Karen Russell');
    assert.equal(ownerWords(shown.d3), 'Dana Newname');
    assert.equal(ownerWords(shown.d7), 'Mike Brown (former member)');
    assert.equal(ownerWords(shown.d8), 'Nobody TEST (not a member)');
    assert.equal(ownerWords(shown.d5), 'Unassigned');
    assert.equal(ownerWords(ownerShownOf({ ownerId: 'usr_gone' }, byId, 'opportunity')), 'A former member');
    assert.equal(ownerWords(undefined), 'Unassigned');
    assert.deepEqual(ids(DEALS.filter((r) => hasNoMemberOwner(r, byId, 'opportunity'))), ['d4', 'd5', 'd7', 'd8', 'd9'],
        '"Unassigned" as a choice: no owner, a removed member\'s id, a name typed for no member — one meaning');
    for (const r of DEALS) {
        const cell = ownerExportName(shown[r.id]);
        assert.ok(!/\(former member\)|\(not a member\)|^Unassigned$/.test(cell), `a file's cell carries no suffix — ${r.id}: ${cell}`);
    }
    assert.equal(ownerExportName(shown.d3), 'Dana Newname');
    assert.equal(ownerExportName(shown.d7), 'Mike Brown');
    assert.equal(ownerExportName(shown.d8), 'Nobody TEST', 'a name typed for no member goes to the file as typed, so an import reads it back');
    assert.equal(ownerExportName(shown.d4), 'karen russell');
    assert.equal(ownerExportName(shown.d5), '');
    // a stored name is read trimmed: blanks are no name, padding is not kept
    assert.deepEqual(ownerShownOf({ ownerId: null, salesRep: '   ' }, byId, 'opportunity'), { id: null, name: '', kind: 'none' });
    assert.equal(ownerWords(ownerShownOf({ ownerId: null, salesRep: '   ' }, byId, 'opportunity')), 'Unassigned');
    assert.deepEqual(ownerShownOf({ ownerId: 'usr_removed', salesRep: ' Mike Brown ' }, byId, 'opportunity'), { id: 'usr_removed', name: 'Mike Brown', kind: 'former' });
    assert.deepEqual(ownerShownOf({ ownerId: null, salesRep: ' Pat ' }, byId, 'opportunity'), { id: null, name: 'Pat', kind: 'named' });
    assert.equal(ownerShownOf({ ownerId: A_KAREN.id }, rosterById([{ id: A_KAREN.id, name: '  ' }]), 'opportunity').name, '—', 'a member with no name');
    assert.equal(ownerShownOf(DEALS[0], 'not a map', 'opportunity').kind, 'former', 'no roster: no member known');
});

test('MR1 the name column per entity — a label, frozen, re-exported for the writes', () => {
    assert.deepEqual({ ...OWNER_NAME_KEYS }, {
        opportunity: 'salesRep', account: 'accountOwner', lead: 'assignedTo', contact: 'assignedRep', task: 'assignedTo', activity: 'author',
    });
    assert.ok(Object.isFrozen(OWNER_NAME_KEYS));
    assert.equal(OWNER_NAME_COLUMNS, OWNER_NAME_KEYS, '_ownership.mjs re-exports the one registry');
    const byId = rosterById(ROSTER_A);
    assert.deepEqual(ownerShownOf({ ownerId: null, assignedRep: 'Pat' }, byId, 'contact'), { id: null, name: 'Pat', kind: 'named' });
    assert.deepEqual(ownerShownOf({ ownerId: null, author: 'Lee', repName: 'X' }, byId, 'activity'), { id: null, name: 'Lee', kind: 'named' });
    assert.deepEqual(ownerShownOf({ ownerId: null, salesRep: 'Lee' }, byId, 'nope'), { id: null, name: '', kind: 'none' }, 'an entity not known reads no name');
});

test('MR1 the roster by id: app ids only, the first of a repeated id kept', () => {
    const m = rosterById([A_KAREN, { id: A_KAREN.id, name: 'Later' }, { id: 'user_2abc', name: 'Clerk' }, null, { name: 'No id' }]);
    assert.deepEqual([...m.keys()], [A_KAREN.id]);
    assert.equal(m.get(A_KAREN.id).name, 'Karen Russell');
    assert.equal(rosterById(undefined).size, 0);
});

// ── MR2: the job roster agrees ───────────────────────────────────────────────────────────────────────────────────
test('MR2 ownedBy (the scheduled jobs) and the rule agree, member by member, on the same rows', () => {
    for (const member of [A_KAREN, A_KAREN_2, A_DANA, B_KAREN]) {
        assert.deepEqual(ids(ownedBy(member, DEALS)), ids(recordsOf(member, DEALS, { orgId: member.orgId })), member.id);
    }
    assert.deepEqual(ownedBy({ ...A_KAREN, orgId: null }, DEALS), [], 'a member with no org owns nothing');
    assert.deepEqual(ownedBy(null, DEALS), []);
    const roster = read('netlify/functions/_jobRoster.mjs');
    assert.ok(roster.includes("import { recordsOf } from '../../src/utils/recordOwner.js';"));
    assert.ok(roster.includes('    return user?.orgId ? recordsOf(user, rows, { orgId: user.orgId }) : [];'));
    const view = read('src/utils/activityView.js');
    assert.ok(view.includes("import { isAppUserId } from './recordOwner.js';"), 'activityView.js reads the one copy');
    assert.ok(!/const isAppUserId\s*=/.test(view) && !/function isAppUserId/.test(view), 'and holds none of its own');
    const own = read('netlify/functions/_ownership.mjs');
    assert.ok(own.includes("import { APP_USER_ID_PREFIX, isAppUserId, OWNER_NAME_KEYS } from '../../src/utils/recordOwner.js';"));
    assert.ok(!/const isAppUserId\s*=/.test(own) && !/const APP_USER_ID_PREFIX\s*=/.test(own), '_ownership.mjs holds no copy');
    const rule = read('src/utils/recordOwner.js');
    assert.ok(!/^\s*import\s/m.test(rule), 'the rule is pure: no imports');
});

// ── MR3: Home is the member's own (B2, state §0.350; Jeff, 13 Dec: Q1, Q3, Q5, Q6 A) ─────────────────────────────
const requireHere = createRequire(import.meta.url);
const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true, orgId: A }) };
const builtHome = (() => {
    let cached = null;
    return () => {
        if (cached) return cached;
        const out = buildSync({ stdin: { contents: "export { default as HomeTab } from './src/Tabs/HomeTab.jsx'; export { AppProvider } from './src/AppContext.jsx';", resolveDir: ROOT, loader: 'jsx' },
            bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
            banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
        const m = { exports: {} };
        new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : requireHere(id)), m, m.exports);
        cached = m.exports;
        return cached;
    };
})();
const homeToday = isoLocal(new Date());
const homeFs = fiscalStartOf('');
const homeQ = currentQuarter(homeFs);
const planOf = (quota) => { const quarters = [0, 0, 0, 0]; quarters[quarterOf(homeToday, homeFs).q - 1] = quota; return { [homeQ.fiscalYear]: { annual: quota, quarters, months: null } }; };
const withPlan = (m) => ({ ...m, quotaPlans: planOf(100000) });
const won = (id, owner, salesRep, arr, orgId = A) => ({ id, orgId, ownerId: owner, salesRep, stage: 'Closed Won', arr, wonDate: homeQ.from, pipelineId: 'new' });
// open, moved today, silent since 2020, forecast to close this quarter: deals advanced, Worth Your Attention, closing
const open = (id, owner, salesRep, arr, orgId = A) => ({ id, orgId, ownerId: owner, salesRep, opportunityName: id, stage: 'Negotiation', arr,
    stageChangedDate: homeToday, createdDate: '2020-01-01', forecastedCloseDate: homeQ.to, pipelineId: 'new' });
const task = (title, owner, extra = {}, orgId = A) => ({ id: title, title, orgId, ownerId: owner, type: 'Call', ...extra });
const overdue = { dueDate: '2020-01-01', status: 'Open' };
const doneNow = { status: 'Completed', completed: true, completedDate: homeToday };
const homeCtx = (me, rows, extra = {}) => ({
    opportunities: rows.deals, visibleAllPipelines: rows.deals, visibleOpportunities: [], tasks: rows.tasks || [], visibleTasks: rows.tasks || [],
    activities: rows.activities || [], accounts: [], contacts: [], leads: [], spiffClaims: [], coachingNotes: [], calendarEvents: [],
    settings: { fiscalYearStart: '', users: ROSTER_A }, stages: [], allPipelines: [{ id: 'new', name: 'New business' }], activePipeline: { id: 'new', name: 'New business' },
    currentUser: me.name, currentUserId: me.id, userRole: 'User', canSeeAll: false, isMobile: false,
    myProfile: me, myProfileHere: me, myIdHere: me.id, settingsOrgId: A, activeOrgId: A,
    loads: {}, getStageColor: () => ({ text: '#000' }), getKpiColor: () => '#000', setPressNotices: () => {}, setActiveTab: () => {},
    ...extra,
});
const drawHome = (ctx) => { const { HomeTab, AppProvider } = builtHome(); return renderToStaticMarkup(createElement(AppProvider, { value: ctx }, createElement(HomeTab))); };
const tile = (html, label) => html.match(new RegExp(label + '</div><div[^>]*><span[^>]*>(\\d+)</span>'))?.[1];
const closedOf = (html) => html.match(/>(\$[\d.,]+[KM]?)<\/span><span[^>]*>of \$100K<\/span>/)?.[1];

const KAREN_ROWS = {
    deals: [
        won('K1 won', A_KAREN.id, 'Karen Russell', 1000),
        { ...won('K1 old', A_KAREN.id, 'Karen Russell', 32000), wonDate: '2020-01-01' },   // hers, won in another quarter
        won('K2 won', A_KAREN_2.id, 'Karen Russell', 2000),     // her namesake's
        won('UN won', null, '', 4000),                            // unassigned (Q1: nobody's)
        won('NAMED won', null, 'Karen Russell', 8000),            // her name, no owner
        won('B won', A_KAREN.id, 'Karen Russell', 16000, B),      // another org's row carrying her id
        open('K1-open', A_KAREN.id, 'Karen Russell', 50000),
        open('K2-open', A_KAREN_2.id, 'Karen Russell', 60000),
        open('UN-open', null, '', 70000),
    ],
    tasks: [
        task('T-mine-overdue', A_KAREN.id, overdue), task('T-open-overdue', null, overdue),
        task('T-k2-overdue', A_KAREN_2.id, overdue), task('T-B-overdue', A_KAREN.id, overdue, B),
        task('T-mine-done', A_KAREN.id, doneNow), task('T-k2-done', A_KAREN_2.id, doneNow), task('T-open-done', null, doneNow),
    ],
};

test('MR3 Home: the quota card is quarterAttainment over her own deals by id — not her namesake\'s, an unassigned one, one named for her or another org\'s — RENDERED', () => {
    const me = withPlan(A_KAREN);
    const html = drawHome(homeCtx(me, KAREN_ROWS));
    const want = quarterAttainment(me, recordsOf(me, KAREN_ROWS.deals, inA), homeQ);
    assert.deepEqual(want, { quota: 100000, closedArr: 1000, attainPct: 1 }, 'the rule over the same rows');
    assert.equal(closedOf(html), '$1K', 'by name it read $31K on this list ($15K on one org\'s): her namesake\'s, the unassigned, the one typed for her and the other org\'s; never her win of another quarter');
    assert.match(html, /Closed 1%/);
    // the greeting's pipeline and Closing this quarter: her one open deal
    assert.match(html, />\$50K<\/span> pipeline/, 'the greeting\'s pipeline is her open deal alone');
    assert.equal(tile(html, 'Closing Q' + homeQ.q + ' FY' + homeQ.fiscalYear), '1');
});

test('MR3 Home for an Admin: the plate, the overdue count and done-this-week are hers and the open pool; deals advanced and Worth Your Attention hers (Q3) — RENDERED', () => {
    const me = withPlan(A_KAREN);
    const html = drawHome(homeCtx(me, KAREN_ROWS, { userRole: 'Admin', canSeeAll: true }));
    for (const t of ['T-mine-overdue', 'T-open-overdue']) assert.ok(html.includes(t), `on her plate: ${t}`);
    for (const t of ['T-k2-overdue', 'T-B-overdue']) assert.ok(!html.includes(t), `an Admin's plate listed every member's tasks: ${t}`);
    assert.match(html, />2 overdue</, 'the greeting counts her plate');
    assert.equal(tile(html, 'Tasks done'), '2', 'done this week: hers and the open pool\'s');
    assert.equal(tile(html, 'Deals advanced'), '1', 'her deal alone — every member\'s and the unassigned before');
    assert.ok(html.includes('K1-open — '), 'Worth Your Attention: her stalled deal');
    for (const d of ['K2-open', 'UN-open']) assert.ok(!html.includes(d), `not hers: ${d}`);
});

test('MR3 Home\'s quota card is the org\'s fiscal quarter — a February year: its plan read and a win inside it counted that the calendar quarter leaves out — RENDERED', () => {
    const fs2 = fiscalStartOf('2');
    const q2 = currentQuarter(fs2);
    const q1 = currentQuarter(fiscalStartOf(''));
    // The quarters are a month apart: one of the fiscal quarter's ends lies outside the calendar quarter.
    const day = q2.from < q1.from ? q2.from : q2.to;
    assert.ok(day < q1.from || day > q1.to, 'the day is outside the calendar quarter');
    const quarters = [0, 0, 0, 0]; quarters[q2.q - 1] = 100000;
    const me = { ...A_KAREN, quotaPlans: { [q2.fiscalYear]: { annual: 100000, quarters, months: null } } };
    const deals = [{ ...won('K1 fiscal', A_KAREN.id, 'Karen Russell', 25000), wonDate: day }];
    const html = drawHome(homeCtx(me, { deals }, { settings: { fiscalYearStart: '2', users: ROSTER_A } }));
    assert.ok(html.includes('of $100K'), 'the fiscal quarter\'s plan');
    assert.equal(closedOf(html), '$25K', 'a win inside the fiscal quarter');
    assert.match(html, /Closed 25%/);
});

test('MR3 Home ignores the Viewing slice (Q5): a slice on another member, or none of hers in view, moves none of her figures — RENDERED', () => {
    const me = withPlan(A_KAREN);
    const sliced = drawHome(homeCtx(me, KAREN_ROWS, { visibleAllPipelines: KAREN_ROWS.deals.filter((d) => d.ownerId === A_KAREN_2.id), visibleTasks: [] }));
    assert.equal(closedOf(sliced), '$1K');
    assert.ok(sliced.includes('T-mine-overdue') && sliced.includes('T-open-overdue'));
    assert.equal(tile(sliced, 'Deals advanced'), '1');
});

test('MR3 Home before her row is this org\'s: nothing is hers — never every unassigned record (the null === null collision) — RENDERED', () => {
    const me = withPlan(A_KAREN);
    const html = drawHome(homeCtx(me, KAREN_ROWS, { myIdHere: null }));
    assert.equal(closedOf(html), '$0');
    assert.ok(!html.includes('T-open-overdue'), 'an unknown member\'s plate holds no open-pool task');
    assert.equal(tile(html, 'Deals advanced'), '0');
});

test('MR3 Home for a renamed member: her win under her old name counts, her feed names her as she is now; the words say 140%, the bars stop at full (Q6) — RENDERED', () => {
    const me = withPlan(A_DANA);
    const rows = {
        deals: [won('D won', A_DANA.id, 'Dana Oldname', 140000)],
        activities: [
            { id: 'a1', orgId: A, ownerId: A_DANA.id, author: 'Dana Oldname', type: 'Call', date: homeToday, notes: 'ACT-dana-own' },
            { id: 'a2', orgId: A, ownerId: null, author: 'Dana Newname', type: 'Call', date: homeToday, notes: 'ACT-named-only' },
            { id: 'a3', orgId: A, ownerId: A_KAREN.id, author: 'Dana Newname', type: 'Call', date: homeToday, notes: 'ACT-karen' },
        ],
    };
    const html = drawHome(homeCtx(me, rows));
    assert.equal(closedOf(html), '$140K', 'by name her win under "Dana Oldname" was lost');
    assert.match(html, /Closed 140%/, 'the real figure, as Sales Manager says it');
    assert.match(html, /\+ Commit 140%/);
    assert.ok(/width:100%/.test(html.replace(/\s/g, '')), 'the bar stops at full');
    assert.ok(!/width:140%/.test(html.replace(/\s/g, '')), 'never past it');
    assert.ok(html.includes('ACT-dana-own') && html.includes('>Dana Newname</span>'), 'her activity, named as she is now');
    assert.ok(!html.includes('Dana Oldname'), 'the stored name is history, not drawn');
    for (const n of ['ACT-named-only', 'ACT-karen']) assert.ok(!html.includes(n), `not hers: ${n}`);
    assert.equal(tile(html, 'Activities'), '1');
});

test('MR3 Home reads the rule: its own figures by owner id in this org, the card through quarterAttainment — no Home site keyed on a name but the SPIFF list (B13)', () => {
    const home = read('src/Tabs/HomeTab.jsx');
    assert.ok(home.includes("import { recordsOf, isMineOrOpen, rosterById, ownerShownOf, ownerWords } from '../utils/recordOwner.js';"));
    assert.ok(home.includes('    const myOwn      = (rows) => recordsOf(myIdHere, rows, { orgId: activeOrgId });'));
    assert.ok(home.includes('    const mineOrOpen = (t) => isMineOrOpen(t, myIdHere, { orgId: activeOrgId });'));
    assert.ok(home.includes('    const myOpps         = myOwn(opportunities);'), 'every loaded deal, never the Viewing slice (Q5)');
    assert.ok(home.includes('quarterAttainment(myUserObj, myOpps, period);'), 'one rule with Sales Manager and the digest');
    assert.ok(!/\bvisibleTasks\b/.test(home), 'the slice\'s task list is not Home\'s');
    const app = read('src/App.jsx');
    assert.ok(app.includes('        myIdHere: roleKnown ? (myProfile?.id || null) : null,'), 'the id checked against the active org, as myProfileHere');
    assert.deepEqual([...HELD.keys()].filter((k) => k.startsWith('src/Tabs/HomeTab.jsx ')), ['src/Tabs/HomeTab.jsx D1 c.repName === currentUser'], 'Home holds the SPIFF list alone (B13)');
});

// ── MR4: Sales Manager reads the rule (B3, state §0.351; DESIGN.md B3, Q1, Q9 A; Jeff, 13 Dec: "Start B3", "List, then
// name", "Under every list", "Fix in B3") ──────────────────────────────────────────────────────────────────────────
// The roster rows are shaped as users.mjs flatten hands them to an Admin or a Manager: no orgId, the plan and the team id at
// the top — the org comes from activeOrgId (DESIGN.md B1's MR1 case "a roster with no orgId").
const builtManager = (() => {
    let cached = null;
    return () => {
        if (cached) return cached;
        const out = buildSync({ stdin: { contents: "export { default as SalesManagerTab, buildRepStats, STUCK_SHOWN } from './src/Tabs/SalesManagerTab.jsx'; export { AppProvider } from './src/AppContext.jsx';", resolveDir: ROOT, loader: 'jsx' },
            bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
            banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
        const m = { exports: {} };
        new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : requireHere(id)), m, m.exports);
        cached = m.exports;
        return cached;
    };
})();
const SM_MAX = { id: 'usr_a_max', clerkUserId: 'user_c_max', name: 'Max East', userType: 'Manager', role: 'Manager', teamId: 't_east', team: 'East' };
const SM_KAREN = { id: A_KAREN.id, clerkUserId: 'user_c_karen', name: 'Karen Russell', userType: 'User', role: 'User', teamId: 't_east', team: 'East', territory: 'North', quotaPlans: planOf(100000) };
const SM_KAREN_2 = { id: A_KAREN_2.id, clerkUserId: 'user_c_k2', name: 'Karen Russell', userType: 'User', role: 'User', teamId: 't_west', team: 'East', territory: '' };   // West by id, a stale "East"
const SM_DANA = { id: A_DANA.id, clerkUserId: 'user_c_dana', name: 'Dana Newname', userType: 'User', role: 'User', teamId: '', team: 'East', territory: 'North' };   // no team id: East by name
const SM_WES = { id: 'usr_a_wes', name: 'Wes West', userType: 'User', role: 'User', teamId: 't_west', team: 'West' };
const SM_RITA = { id: 'usr_a_rita', name: 'Rita Readonly', userType: 'ReadOnly', teamId: 't_east', team: 'East' };
const SM_ROSTER = [SM_MAX, SM_KAREN, SM_KAREN_2, SM_DANA, SM_WES, SM_RITA];
const SM_TEAMS = [{ id: 't_east', name: 'East' }, { id: 't_west', name: 'West' }];
const SM_TERRITORIES = [
    { id: 'tr_n', name: 'North', repIds: [] },                                   // on no one's list: Karen by her profile's name
    { id: 'tr_s', name: 'South', repIds: [A_DANA.id], ownerId: SM_WES.id },      // Dana by her id; Wes owns it, not on it
    { id: 'tr_c', name: 'Coast', repIds: ['user_c_k2', A_DANA.id] },             // Karen 2 by her Clerk id; Dana on a second list
];
const smCtx = (extra = {}) => ({
    settings: { users: SM_ROSTER, teams: SM_TEAMS, territories: SM_TERRITORIES, fiscalYearStart: '' }, setSettings: () => {},
    opportunities: KAREN_ROWS.deals, activities: [], tasks: KAREN_ROWS.tasks,
    currentUser: SM_MAX.name, userRole: 'Admin', currentUserId: SM_MAX.id, myIdHere: SM_MAX.id, activeOrgId: A, settingsOrgId: A,
    coachingNotes: [], spiffClaims: [], isMobile: false, activeTab: 'salesManager', setActiveTab: () => {}, setViewingRep: () => {}, loads: {},
    ...extra,
});
const drawManager = (subTab, ctx) => {
    const { SalesManagerTab, AppProvider } = builtManager();
    const was = globalThis.localStorage;
    globalThis.localStorage = { getItem: (k) => (k === 'tab:salesmgr:subTab' ? subTab : null), setItem: () => {} };
    try { return renderToStaticMarkup(createElement(AppProvider, { value: ctx }, createElement(SalesManagerTab))); }
    finally { if (was === undefined) delete globalThis.localStorage; else globalThis.localStorage = was; }
};
const textOfHtml = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
// the ledger's row for a rep, from their name to the next "Coach →"
const ledgerRow = (text, name, nth = 0) => { let at = -1; for (let i = 0; i <= nth; i++) at = text.indexOf(` ${name} `, at + 1); return at < 0 ? null : text.slice(at, text.indexOf('Coach →', at)); };

test('MR4 Sales Manager: a rep\'s Closed, Quota and attainment are Home\'s — quarterAttainment over their own deals by id in this org, the roster row carrying no org', () => {
    const { buildRepStats } = builtManager();
    const stats = buildRepStats(SM_KAREN, KAREN_ROWS.deals, [], KAREN_ROWS.tasks, homeQ, A);
    const home = quarterAttainment(SM_KAREN, recordsOf(SM_KAREN.id, KAREN_ROWS.deals, inA), homeQ);
    assert.deepEqual({ quota: stats.quota, closedArr: stats.closedArr, attainPct: stats.attainPct }, home, 'the same figure Home draws for her');
    assert.deepEqual(home, { quota: 100000, closedArr: 1000, attainPct: 1 });
    assert.equal(stats.pipelineArr, 50000, 'her open deal alone — not her namesake\'s, an unassigned one or one typed for her');
    assert.deepEqual(stats.wonOpps.map((d) => d.id), ['K1 won', 'K1 old'], 'all-time wins: hers by id');
    assert.equal(stats.overdueCnt, 1, 'her overdue task alone — the open pool is nobody\'s here (Q1), the other org\'s row never');
    assert.deepEqual(buildRepStats(SM_KAREN, KAREN_ROWS.deals, [], KAREN_ROWS.tasks, homeQ, null).closedArr, 0, 'no org known: nothing counts (fails closed)');
    assert.equal(buildRepStats({ ...SM_KAREN, id: null }, KAREN_ROWS.deals, [], [], homeQ, A).closedArr, 0, 'a rep with no app id owns nothing — never the unassigned rows');
});

test('MR4 Sales Manager for a renamed rep: her deals, logs and tasks under her old name count; a log or task typed with her name and owned by no one does not; a lost deal by id feeds the win rate', () => {
    const { buildRepStats } = builtManager();
    const rows = {
        deals: [won('D won', A_DANA.id, 'Dana Oldname', 30000), { ...won('D lost', A_DANA.id, 'Dana Oldname', 5000), stage: 'Closed Lost', lostDate: homeQ.from },
            { ...won('N lost', null, 'Dana Newname', 7000), stage: 'Closed Lost', lostDate: homeQ.from }],
        activities: [
            { id: 'a1', orgId: A, ownerId: A_DANA.id, author: 'Dana Oldname', type: 'Call', date: homeToday },
            { id: 'a2', orgId: A, ownerId: null, author: 'Dana Newname', type: 'Call', date: homeToday },
            { id: 'a3', orgId: B, ownerId: A_DANA.id, author: 'Dana Newname', type: 'Call', date: homeToday },
        ],
        tasks: [task('T-d', A_DANA.id, { ...overdue, assignedTo: 'Dana Oldname' }), task('T-named', null, { ...overdue, assignedTo: 'Dana Newname' }),
            task('T-named2', null, { ...overdue, assignedTo: 'Dana Newname' })],   // by her name now: two; by her old name: one; by id: hers alone
    };
    const s = buildRepStats(SM_DANA, rows.deals, rows.activities, rows.tasks, homeQ, A);
    assert.equal(s.wonOpps.length, 1, 'by name her win under "Dana Oldname" was lost');
    assert.deepEqual(s.lostOpps.map((d) => d.id), ['D lost'], 'her lost deal by id; the one typed with her name and owned by no one is nobody\'s');
    assert.equal(s.act7d, 1, 'her log, not one typed for her or another org\'s');
    assert.equal(s.daysSinceAct, 0);
    assert.equal(s.overdueCnt, 1, 'her one overdue task, under her old name — not the two typed with her name now and owned by no one');
});

test('MR4 Sales Manager for an Admin: every Sales Rep, each figure by owner id — RENDERED (Forecast ledger)', () => {
    const t = textOfHtml(drawManager('forecast', smCtx()));
    const karen = ledgerRow(t, 'Karen Russell');
    assert.ok(karen && karen.includes('$100K') && karen.includes('$1K') && karen.includes('$50K'), `her quota, her $1K closed (by name it read $31K) and her $50K pipeline: ${karen}`);
    assert.ok(karen.includes('1%'), 'her attainment');
    const k2 = ledgerRow(t, 'Karen Russell', 1);
    assert.ok(k2 && k2.includes('$2K') && k2.includes('$60K'), `her namesake's own figures, never pooled: ${k2}`);
    for (const n of ['Dana Newname', 'Wes West']) assert.ok(t.includes(` ${n} `), `an Admin sees every Sales Rep: ${n}`);
    assert.ok(!t.includes('Rita Readonly') && !t.includes(' Max East '), 'only Sales Reps');
    assert.match(t, /Team Total \$100K \$3K /, 'the team\'s closed is the sum of the rows — the unassigned, the typed-for-her and the other org\'s wins counted for no one');
});

test('MR4 Sales Manager for a Manager: their team by each rep\'s team id, the stored team name only where a rep has none (Q9 A); the viewer by their id — RENDERED', () => {
    const mgr = smCtx({ userRole: 'Manager' });
    const t = textOfHtml(drawManager('forecast', mgr));
    assert.ok(ledgerRow(t, 'Karen Russell'), 'Karen: East by id');
    assert.ok(t.includes(' Dana Newname '), 'Dana: no team id, East by name');
    assert.ok(!ledgerRow(t, 'Karen Russell', 1), 'REGRESSION: Karen 2 is on West by id — her stale "East" put her on Max\'s team');
    assert.ok(!t.includes(' Wes West '), 'West\'s rep');
    // the viewer is found by id: a namesake of Max by name changes nothing; no id known, no team
    const twin = { ...SM_WES, id: 'usr_a_twin', name: 'Max East', teamId: 't_west', team: 'West', userType: 'Manager' };
    const twinT = textOfHtml(drawManager('forecast', smCtx({ userRole: 'Manager', settings: { ...mgr.settings, users: [twin, ...SM_ROSTER] } })));
    assert.ok(ledgerRow(twinT, 'Karen Russell') && !twinT.includes(' Wes West '), 'REGRESSION: the viewer found by name — the first "Max East" is on West');
    const none = textOfHtml(drawManager('forecast', smCtx({ userRole: 'Manager', myIdHere: null })));
    assert.ok(!none.includes(' Dana Newname ') && !ledgerRow(none, 'Karen Russell'), 'no viewer id: no team, no reps');
});

test('MR4 Administration: a rep\'s yearly won by owner id; the territories by each territory\'s own list, then the name on a rep\'s profile, a rep on two lists under both (Jeff: "List, then name", "Under every list") — RENDERED', () => {
    const t = textOfHtml(drawManager('admin', smCtx()));
    const at = (s) => t.indexOf(s);
    assert.ok(at(' Coast 2 reps ') > 0 && at(' North 1 rep ') > 0 && at(' South 1 rep ') > 0, `the groups: ${t.slice(at('FY attainment'), at('Total Assigned'))}`);
    const coast = t.slice(at(' Coast 2 reps '), at(' North 1 rep '));
    const north = t.slice(at(' North 1 rep '), at(' South 1 rep '));
    assert.ok(at(' Wes West No territory ') > at(' South 1 rep '), 'the reps with no territory follow the groups');
    const south = t.slice(at(' South 1 rep '), at(' Wes West No territory '));
    assert.ok(coast.includes('Karen Russell') && coast.includes('Dana Newname'), 'Coast: Karen 2 by her Clerk id, Dana by her id');
    assert.ok(north.includes('Karen Russell') && !north.includes('Dana Newname'), 'North: Karen on no list, by her profile\'s name — not Dana, whose profile says North but whose lists say South and Coast');
    assert.ok(south.includes('Dana Newname') && !south.includes('Wes West'), 'South: Dana — Wes owns it, he is not on it');
    assert.match(t, /1 rep has no territory: Wes West /, 'on no list and no name on his profile');
    assert.ok(north.includes('1.0%'), 'her yearly won by id: $1K of $100K — by name her namesake\'s, the unassigned, the typed-for-her and the other org\'s made it 27.0%');
});

test('MR4 Administration\'s territory chips: a chip draws the reps that territory\'s list holds (a Clerk-id entry too), else its name on a profile — RENDERED', () => {
    const chip = (name) => textOfHtml(drawManager('admin', smCtx({ settings: { ...smCtx().settings, __qbTerrFilter: name } })));
    const coast = chip('Coast');
    const rows = (t) => t.slice(t.indexOf('FY attainment'), t.indexOf('Total Assigned'));
    assert.ok(rows(coast).includes('Karen Russell') && rows(coast).includes('Dana Newname'), 'Coast: Karen 2 by her Clerk id, Dana by her id');
    assert.equal(rows(coast).split('Karen Russell').length - 1, 1, 'one Karen — the one on its list');
    assert.ok(!rows(coast).includes('Wes West'), 'no one else');
    const north = rows(chip('North'));
    assert.ok(north.includes('Karen Russell') && !north.includes('Dana Newname'), 'North: Karen by her profile\'s name — not Dana, whose lists say South and Coast though her profile says North');
    assert.ok(rows(chip('South')).includes('Dana Newname'), 'South: Dana, on two lists, under this chip too (Jeff: "Under every list")');
});

test('MR4 Administration\'s totals: a rep on two lists counts in each group\'s header and once in the board\'s total (Jeff: "Under every list") — RENDERED', () => {
    const users = SM_ROSTER.map((u) => (u === SM_DANA ? { ...u, quotaPlans: planOf(50000) } : u));
    const t = textOfHtml(drawManager('admin', smCtx({ settings: { ...smCtx().settings, users } })));
    assert.ok(t.includes(' Coast 2 reps · $50,000 ') && t.includes(' South 1 rep · $50,000 '), 'each group\'s header counts her plan');
    assert.ok(t.includes(' North 1 rep · $100,000 '), 'Karen\'s');
    assert.ok(t.includes('Total Assigned · FY2026 $150,000 '), 'the board\'s total: Karen\'s and Dana\'s, once each — never $200,000');
    assert.ok(t.includes(' $150,000 assigned'), 'and the header\'s');
});

test('MR4 Administration for a Manager: their team\'s reps (Q9 A), each in the territories their lists name — RENDERED', () => {
    const t = textOfHtml(drawManager('admin', smCtx({ userRole: 'Manager' })));
    const rows = t.slice(t.indexOf('FY attainment'), t.indexOf('Total Assigned'));
    assert.equal(rows.split('Karen Russell').length - 1, 1, 'Karen (East by id), once; not Karen 2 (West by id)');
    assert.ok(rows.includes('Dana Newname'), 'Dana (East by name)');
    assert.ok(!rows.includes('Wes West') && !rows.includes('No territory'), 'not West\'s rep');
    assert.ok(!t.includes('has no territory'), 'the warning is an Admin\'s');
    assert.ok(t.includes('Total Assigned · FY2026 $100,000 '), 'their team\'s total, each rep once');
});

test('MR4 a rep\'s territory label is the board\'s rule everywhere — the Forecast row, the Team card, a board row\'s subtitle (Jeff, 13 Dec: "One rule everywhere") — RENDERED', () => {
    const f = textOfHtml(drawManager('forecast', smCtx()));
    assert.ok(f.includes(' Dana Newname South, Coast '), 'Dana: both lists, never her profile\'s North');
    assert.ok(ledgerRow(f, 'Karen Russell').includes(' North '), 'Karen: on no list, her profile\'s');
    assert.ok(ledgerRow(f, 'Karen Russell', 1).startsWith(' Karen Russell Coast '), 'Karen 2: by her Clerk id on Coast\'s list — her profile names none');
    assert.ok(f.includes(' Wes West West '), 'Wes: no territory, his team');
    const team = textOfHtml(drawManager('team', smCtx()));
    assert.ok(team.includes(' Dana Newname AE · South, Coast '), 'the Team card');
    const noTeam = SM_ROSTER.map((u) => (u === SM_DANA ? { ...u, team: '' } : u));
    const a = textOfHtml(drawManager('admin', smCtx({ settings: { ...smCtx().settings, users: noTeam } })));
    assert.ok(a.includes(' Dana Newname Coast Q1 ') && a.includes(' Dana Newname South Q1 '), 'a board row names the group it sits under — not her profile\'s North');
});

test('MR4 Stuck Deals: the deals of the reps on screen, by owner id, each named as its owner is now (Jeff: "Fix in B3") — RENDERED', () => {
    const stuck = (id, owner, salesRep, orgId = A) => ({ ...open(id, owner, salesRep, 1000, orgId), stageChangedDate: '2020-01-01' });
    const deals = [stuck('S-karen', A_KAREN.id, 'Karen Oldname'), stuck('S-wes', SM_WES.id, 'Wes West'), stuck('S-un', null, 'Nobody'),
        stuck('S-max', SM_MAX.id, 'Max East'), stuck('S-B', A_KAREN.id, 'Karen Russell', B)];
    const t = textOfHtml(drawManager('audit', smCtx({ userRole: 'Manager', opportunities: deals })));
    assert.ok(t.includes('S-karen Karen Russell'), 'Karen\'s, named as she is now — not the stored "Karen Oldname"');
    assert.ok(!t.includes('Karen Oldname'));
    for (const d of ['S-wes', 'S-un', 'S-max', 'S-B']) assert.ok(!t.includes(d), `REGRESSION: a team Manager saw the whole org's stuck deals: ${d}`);
    assert.match(t, /Stuck Deals 1 \$1K at stake/, 'the tile counts the same deals');
    assert.ok(t.includes(' 1 opportunity aging in stage S-karen '), 'one stuck deal: the header counts it, nothing said about a cut');
});

test('MR4 Stuck Deals tile: every stuck deal counted and totalled, the card listing the longest-stuck STUCK_SHOWN (8) — RENDERED (§0.352)', () => {
    const { STUCK_SHOWN } = builtManager();
    assert.equal(STUCK_SHOWN, 8);
    // Twelve of Karen's, stuck from 1 to 12 Jan 2020 — Stuck-01 longest — $1,000 each but Stuck-12 at $5,000, so a total
    // over the cut list ($8K) reads apart from the whole ($16K); one of Wes's, not on a Manager's screen, never counted.
    const day = (i) => '2020-01-' + String(i).padStart(2, '0');
    const deals = Array.from({ length: 12 }, (_, k) => ({ ...open('Stuck-' + String(k + 1).padStart(2, '0'), A_KAREN.id, 'Karen Russell', k === 11 ? 5000 : 1000), stageChangedDate: day(k + 1) }));
    deals.push({ ...open('Stuck-wes', SM_WES.id, 'Wes West', 90000), stageChangedDate: day(1) });
    const t = textOfHtml(drawManager('audit', smCtx({ userRole: 'Manager', opportunities: deals })));
    assert.match(t, /Stuck Deals 12 \$16K at stake/, 'REGRESSION (§0.352): the tile counted and totalled the card\'s cut list — 12 stuck read "8, $8K"');
    assert.ok(t.includes(' 12 opportunities aging in stage · the 8 longest shown '), 'REGRESSION (§0.352): the header counted the cut list');
    for (let i = 1; i <= 8; i++) assert.ok(t.includes(`Stuck-${String(i).padStart(2, '0')} Karen Russell`), `the 8 longest-stuck listed: Stuck-0${i}`);
    for (const id of ['Stuck-09', 'Stuck-10', 'Stuck-11', 'Stuck-12', 'Stuck-wes']) assert.ok(!t.includes(id), `not listed: ${id}`);
    assert.ok(t.includes('Stuck-01 ') && t.indexOf('Stuck-01 ') < t.indexOf('Stuck-08 '), 'longest-stuck first');
});

test('MR4 Sales Manager reads the rule: every list by owner id in this org, the viewer by id, the team and territory readers — no Sales Manager site keyed on a name but the SPIFF claims (B13)', () => {
    const sm = read('src/Tabs/SalesManagerTab.jsx');
    assert.ok(sm.includes("import { recordsOf, isOwnedBy, memberIdSet, inMembers, rosterById, ownerShownOf, ownerWords } from '../utils/recordOwner.js';"));
    assert.ok(sm.includes("import { teamIdOfMember, teamMemberIds, territoryNamesOf, standsInTerritory } from '../utils/teamMembership.js';"));
    assert.ok(sm.includes('export function buildRepStats(rep, opportunities, activities, tasks, period, orgId) {'));
    for (const line of ['    const theirs      = (rows) => recordsOf(rep, rows, { orgId });', '    const allRepOpps  = theirs(opportunities);',
        '    const repActs     = theirs(activities);', '    const repTasks   = theirs(tasks);', "    const lostOpps    = allRepOpps.filter(o => o.stage === 'Closed Lost');",
        '    const currentUserObj = rosterById(allUsers).get(myIdHere) || null;',
        '    const myTeamIds     = teamMemberIds(teamIdOfMember(currentUserObj, settings.teams), allUsers, settings.teams);',
        "        visibleReps.map(rep => ({ ...buildRepStats(rep, opportunities, activities, tasks, curQ, activeOrgId), territoryLabel: territoryNamesOf(rep, settings.territories).join(', ') })),",
        "            ...repStats.map(rs => [rs.rep.name, rs.rep.team || '', rs.territoryLabel, period.label,",
        "{rs.territoryLabel || rs.rep.team || (rs.rep.userType === 'User' ? 'AE' : rs.rep.userType) }",
        "{rs.territoryLabel ? 'AE · '+rs.territoryLabel : rs.rep.team || 'AE'}",
        '                                    subtitle={u.team||terr} disabled={busy} onChange={onQuotaChange} />',
        '                    const rLost = rs.lostOpps;   // by owner id, in this org — the list rWon comes from (state §0.351)',
        "isOwnedBy(o, u, { orgId: activeOrgId })&&closeDayInRange(o, fyRange.from, fyRange.to)).reduce(",
        '            .filter(o => inMembers(o, repIds, { orgId: activeOrgId }) && ']) assert.ok(sm.includes(line), line);
    assert.ok(sm.includes('                activeOrgId={activeOrgId}'), 'AdminTab is handed the org');
    assert.ok(!/rs\.rep\.territory|u\.territory/.test(sm), 'no label reads the profile\'s territory field: every one the board\'s rule (Jeff, 13 Dec: "One rule everywhere")');
    assert.deepEqual([...HELD.keys()].filter((k) => k.startsWith('src/Tabs/SalesManagerTab.jsx ')), ["src/Tabs/SalesManagerTab.jsx D2 .has(String(c.repName ?? '').trim().toLowerCase())"], 'Sales Manager holds the SPIFF claims alone (B13)');
});

// ── MR5: who stands on a team or a territory (Q9 A; teamMembership.js, B3) ─────────────────────────────────────────
test('MR5 a team\'s members: by each member\'s team id, the stored name only where a member has none — never the team\'s own list; a member with no app id left out', () => {
    const ids = (teamId) => [...teamMemberIds(teamId, SM_ROSTER, SM_TEAMS)].sort();
    assert.deepEqual(ids('t_east'), [A_DANA.id, A_KAREN.id, SM_MAX.id, SM_RITA.id].sort(), 'East: by id, and Dana by name — not Karen 2 (West by id, "East" by name)');
    assert.deepEqual(ids('t_west'), [A_KAREN_2.id, SM_WES.id].sort());
    assert.deepEqual(ids(''), [], 'no team id names no one');
    assert.deepEqual(ids(null), []);
    assert.deepEqual([...teamMemberIds('t_gone', SM_ROSTER, SM_TEAMS)], [], 'a team the list no longer has: members by id only — none here, and no name to fall back on');
    const renamed = [{ id: 't_east', name: 'East Coast' }, SM_TEAMS[1]];
    assert.deepEqual([...teamMemberIds('t_east', SM_ROSTER, renamed)].sort(), [A_KAREN.id, SM_MAX.id, SM_RITA.id].sort(), 'a renamed team keeps its members by id; a name-only member stays on the old name until their next save (Q9 A)');
    assert.deepEqual([...teamMemberIds('t_east', [{ id: 'user_clerk_only', teamId: 't_east' }, { teamId: 't_east' }], SM_TEAMS)], [], 'no app id, no member');
    const listed = [{ id: 't_east', name: 'East', repIds: [A_KAREN_2.id, 'user_c_k2'] }];
    assert.ok(!teamMemberIds('t_east', SM_ROSTER, listed).has(A_KAREN_2.id), 'the team\'s own list is not read (Q9 A): a member on another team by id stays there');
});

test('MR5 the team a member stands on: their team id, else the team their stored name names; none for neither', () => {
    assert.equal(teamIdOfMember(SM_MAX, SM_TEAMS), 't_east');
    assert.equal(teamIdOfMember({ ...SM_MAX, teamId: '' }, SM_TEAMS), 't_east', 'a Manager stored by name alone: the team of that name');
    assert.equal(teamIdOfMember({ ...SM_MAX, teamId: '  ', team: ' West ' }, SM_TEAMS), 't_west', 'trimmed');
    assert.equal(teamIdOfMember({ ...SM_MAX, teamId: '', team: 'Nowhere' }, SM_TEAMS), null, 'a name no team has');
    assert.equal(teamIdOfMember({ ...SM_MAX, teamId: '', team: '' }, SM_TEAMS), null);
    assert.equal(teamIdOfMember({ ...SM_MAX, teamId: '', team: 'East' }, ['East']), null, 'an old plain-string team has no id');
    assert.equal(teamIdOfMember(null, SM_TEAMS), null);
});

test('MR5 the territories a member stands in: every list that holds them (app id or Clerk id), on no list the name on their profile; an owner is not a member by owning', () => {
    const names = (u) => territoryNamesOf(u, SM_TERRITORIES);
    assert.deepEqual(names(SM_KAREN), ['North'], 'on no list: her profile\'s name');
    assert.deepEqual(names(SM_KAREN_2), ['Coast'], 'by her Clerk id');
    assert.deepEqual(names(SM_DANA), ['South', 'Coast'], 'on two lists: both — never her profile\'s North');
    assert.deepEqual(names(SM_WES), [], 'owns South, on no list, no name: no territory');
    assert.deepEqual(names({ ...SM_WES, territory: '  Gone  ' }), ['Gone'], 'a name no saved territory has still groups them, trimmed');
    assert.deepEqual(names(null), []);
    assert.deepEqual(territoryNamesOf(SM_DANA, [{ name: 'South', repIds: [A_DANA.id] }, { name: 'South', repIds: [A_DANA.id] }, 'Coast', null]), ['South'], 'once each; a plain string or a null entry is no list');
    assert.equal(standsInTerritory(SM_DANA, 'Coast', SM_TERRITORIES), true);
    assert.equal(standsInTerritory(SM_DANA, 'North', SM_TERRITORIES), false, 'listed elsewhere: her profile\'s name does not decide');
    assert.equal(standsInTerritory(SM_KAREN, ' North ', SM_TERRITORIES), true, 'on no list: by the name, trimmed');
    assert.equal(standsInTerritory(SM_KAREN, 'Coast', SM_TERRITORIES), false);
    assert.equal(standsInTerritory(SM_WES, 'South', SM_TERRITORIES), false, 'the owner is not on it');
    assert.equal(standsInTerritory(SM_KAREN, '', SM_TERRITORIES), false);
    assert.equal(standsInTerritory(null, 'North', SM_TERRITORIES), false);
});

// ── MR6: in the harness's SUITES ─────────────────────────────────────────────────────────────────────────────────
test('MR6 this file is in the mutation harness\'s SUITES', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/record-owner.test.mjs'), 'SUITES runs this file');
});

// ── THE GUARD ────────────────────────────────────────────────────────────────────────────────────────────────────
const filesUnder = (dir) => readdirSync(ROOT + dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? filesUnder(`${dir}${d.name}/`) : /\.(js|jsx|mjs)$/.test(d.name) ? [`${dir}${d.name}`] : []);

const NAME_PROPS = new Set(['salesRep', 'assignedTo', 'author', 'accountOwner', 'assignedRep', 'repName', 'assignee']);
const NAME_KEY_SOURCES = new Set(['OWNER_NAME_COLUMNS', 'OWNER_NAME_KEYS']);
const NAME_KEY_FUNCS = new Set(['ownerNameKeyFor']);
const BASE_N_FUNCS = new Set(['dealRepOf', 'activityRepOf', 'leadRepOf']);
const MEMBER_NAMES = new Set(['u', 'user', 'member', 'mgr', 'manager', 'me', 'person', 'rep', 'usr']);
const MEMBER_PROPS = new Set(['rep', 'user', 'member', 'manager']);
const MEMBER_RX = /users|roster|people|members|reps|staff/i;
const MANAGED_RX = /managedReps/;
const CASE_CALLS = new Set(['trim', 'trimStart', 'trimEnd', 'toLowerCase', 'toUpperCase', 'toString', 'normalize']);
const KEY_HELPERS = new Set(['nameKey', 'resolverKey', 'searchKey']);   // memberName.js, searchMatch.js: a name's comparison key
const FIND_LIKE = new Set(['find', 'filter', 'some', 'every', 'findIndex', 'findLast']);
const PREDICATE_RX = /^(is|in|same|owns|belongs)\w*(Visible|Member|Owner|Mine|Rep|Name)\w*$/;
const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression', 'ObjectMethod', 'ClassMethod']);
const isMember = (n) => n?.type === 'MemberExpression' || n?.type === 'OptionalMemberExpression';
const isCall = (n) => n?.type === 'CallExpression' || n?.type === 'OptionalCallExpression';
const propName = (m) => (isMember(m) && !m.computed && m.property?.type === 'Identifier' ? m.property.name : null);

const walk = (n, parents, fn) => {
    if (!n || typeof n.type !== 'string') return;
    fn(n, parents);
    const ps = [...parents, n];
    for (const k of Object.keys(n)) {
        if (k === 'loc' || k === 'start' || k === 'end' || k === 'extra' || k === 'leadingComments' || k === 'trailingComments' || k === 'innerComments') continue;
        const v = n[k];
        if (Array.isArray(v)) v.forEach((c) => walk(c, ps, fn));
        else if (v && typeof v.type === 'string') walk(v, ps, fn);
    }
};

function patternNames(p, out = []) {
    if (!p) return out;
    if (p.type === 'Identifier') out.push(p.name);
    else if (p.type === 'ObjectPattern') p.properties.forEach((q) => patternNames(q.type === 'RestElement' ? q.argument : q.value, out));
    else if (p.type === 'ArrayPattern') p.elements.forEach((e) => patternNames(e, out));
    else if (p.type === 'AssignmentPattern') patternNames(p.left, out);
    else if (p.type === 'RestElement') patternNames(p.argument, out);
    return out;
}

// The binding a name has at a place: { kind, init?, fn?, parents } — innermost first.
function bindingOf(name, parents) {
    for (let i = parents.length - 1; i >= 0; i--) {
        const n = parents[i];
        const ps = parents.slice(0, i + 1);
        if (FUNCTIONS.has(n.type)) {
            if (n.params.some((p) => patternNames(p).includes(name))) return { kind: 'param', fn: n, parents: parents.slice(0, i) };
        }
        const stmts = n.type === 'Program' || n.type === 'BlockStatement' ? n.body : n.type === 'SwitchCase' ? n.consequent : null;
        if (stmts) {
            for (const s0 of stmts) {
                const s = s0.type === 'ExportNamedDeclaration' && s0.declaration ? s0.declaration : s0;
                if (s.type === 'VariableDeclaration') {
                    for (const d of s.declarations) {
                        if (d.id.type === 'Identifier' && d.id.name === name) return { kind: 'var', init: d.init, parents: ps };
                        if (d.id.type !== 'Identifier' && patternNames(d.id).includes(name)) return { kind: 'pattern', parents: ps };
                    }
                } else if (s.type === 'FunctionDeclaration' && s.id?.name === name) return { kind: 'fn', fn: s, parents: ps };
                else if (s.type === 'ImportDeclaration' && s.specifiers.some((x) => x.local.name === name)) return { kind: 'import', importDecl: s, parents: ps };
            }
        }
        if ((n.type === 'ForOfStatement' || n.type === 'ForInStatement') && n.left.type === 'VariableDeclaration'
            && n.left.declarations.some((d) => patternNames(d.id).includes(name))) return { kind: 'loop', right: n.right, parents: ps };
        if (n.type === 'ForStatement' && n.init?.type === 'VariableDeclaration') {
            for (const d of n.init.declarations) if (d.id.type === 'Identifier' && d.id.name === name) return { kind: 'var', init: d.init, parents: ps };
        }
        if (n.type === 'CatchClause' && n.param && patternNames(n.param).includes(name)) return { kind: 'catch', parents: ps };
    }
    return null;
}

const KNOWN = new Set();
function resolveImport(file, spec) {
    if (!spec.startsWith('.')) return null;
    const parts = file.split('/'); parts.pop();
    for (const seg of spec.split('/')) { if (seg === '.' || seg === '') continue; if (seg === '..') parts.pop(); else parts.push(seg); }
    const base = parts.join('/');
    for (const c of [base, base + '.js', base + '.mjs', base + '.jsx', base + '/index.js']) if (KNOWN.has(c)) return c;
    return null;
}

// The call a function is the callback of (`list.filter(<fn>)`), and its method name.
function callbackCall(fn, parentsOfFn) {
    const p = parentsOfFn[parentsOfFn.length - 1];
    if (isCall(p) && p.arguments.includes(fn)) return { call: p, method: propName(p.callee), receiver: isMember(p.callee) ? p.callee.object : null };
    return null;
}

function makeScanner(src, nFuncs, file, ast) {
    const text = (n) => src.slice(n.start, n.end).replace(/\s+/g, ' ').trim();
    // the file's calls by the name called, for a key a function is handed (`mergedOwnerId('accountOwner', …)`)
    const callsTo = new Map();
    walk(ast.program, [], (n, ps) => { if (isCall(n) && n.callee.type === 'Identifier') { const l = callsTo.get(n.callee.name) || []; l.push({ call: n, parents: ps }); callsTo.set(n.callee.name, l); } });
    // the name a function is bound to: a declaration, or a const holding it
    const fnName = (fn, parentsOfFn) => { if (fn.type === 'FunctionDeclaration') return fn.id?.name || null; const p = parentsOfFn[parentsOfFn.length - 1]; return p?.type === 'VariableDeclarator' && p.init === fn && p.id.type === 'Identifier' ? p.id.name : null; };
    // an expression's text, an identifier read through the value it was given
    const followed = (n, parents) => { if (n?.type !== 'Identifier') return text(n); const b = bindingOf(n.name, parents); return b?.kind === 'var' && b.init ? text(b.init) : text(n); };
    // a call's callee names a function whose return is a record's name: declared in this file, or imported from
    // one where it is (relative imports resolved); the base helpers by name wherever they come from
    function calleeIsN(name, parents) {
        if (BASE_N_FUNCS.has(name)) return true;
        const b = bindingOf(name, parents);
        if (!b) return false;
        if (b.kind === 'import') {
            const decl = b.importDecl, spec = decl && decl.specifiers.find((x) => x.local.name === name);
            const from = decl && resolveImport(file, decl.source.value);
            const imported = spec?.type === 'ImportSpecifier' ? (spec.imported.name ?? spec.imported.value) : null;
            return !!from && !!imported && nFuncs.has(`${from}#${imported}`);
        }
        return (b.kind === 'fn' || b.kind === 'var') && nFuncs.has(`${file}#${name}`);
    }
    const short = (n) => { const t = text(n); return t.length > 160 ? t.slice(0, 157) + '…' : t; };

    // a key bound to a name column: ownerNameKeyFor(x), OWNER_NAME_COLUMNS[x], OWNER_NAME_KEYS[x], a literal one
    // ('salesRep'), or a parameter every call in the file hands one of those
    function isNameKey(n, parents, depth = 0) {
        if (!n || depth > 5) return false;
        if (n.type === 'StringLiteral') return NAME_PROPS.has(n.value);
        if (isCall(n) && n.callee.type === 'Identifier' && NAME_KEY_FUNCS.has(n.callee.name)) return true;
        if (isMember(n) && n.computed && n.object.type === 'Identifier' && NAME_KEY_SOURCES.has(n.object.name)) return true;
        if (n.type === 'Identifier') {
            const b = bindingOf(n.name, parents);
            if (b?.kind === 'param') {
                const at = b.fn.params.findIndex((p) => p.type === 'Identifier' && p.name === n.name);
                const name = at >= 0 ? fnName(b.fn, b.parents) : null;
                const calls = name ? callsTo.get(name) || [] : [];
                return calls.length > 0 && calls.every(({ call, parents: cp }) => isNameKey(call.arguments[at], cp, depth + 1));
            }
            return b?.kind === 'var' && isNameKey(b.init, b.parents, depth + 1);
        }
        return false;
    }

    // N — a record's stored display name
    function isN(n, parents, depth = 0) {
        if (!n || depth > 6) return false;
        if (isMember(n)) {
            if (!n.computed) {
                const p = propName(n);
                if (NAME_PROPS.has(p)) return true;
                if (p === 'rep') return true;               // an operand `x.rep` — `x.rep.id` / `x.rep.name` is a member's field, never this
                return false;
            }
            return isNameKey(n.property, parents);
        }
        if (n.type === 'LogicalExpression') return isN(n.left, parents, depth + 1) || isN(n.right, parents, depth + 1);
        if (n.type === 'ConditionalExpression') return isN(n.consequent, parents, depth + 1) || isN(n.alternate, parents, depth + 1);
        if (isCall(n)) {
            if (n.callee.type === 'Identifier' && calleeIsN(n.callee.name, parents)) return true;
            if (n.callee.type === 'Identifier' && n.callee.name === 'String' && n.arguments[0]) return isN(n.arguments[0], parents, depth + 1);
            if (n.callee.type === 'Identifier' && KEY_HELPERS.has(n.callee.name) && n.arguments[0]) return isN(n.arguments[0], parents, depth + 1);
            if (isMember(n.callee) && CASE_CALLS.has(propName(n.callee))) return isN(n.callee.object, parents, depth + 1);
            return false;
        }
        if (n.type === 'Identifier') {
            const b = bindingOf(n.name, parents);
            if (b?.kind === 'loop') return MANAGED_RX.test(followed(b.right, b.parents));       // for (const rep of managedReps)
            if (b?.kind === 'param') { const cb = callbackCall(b.fn, b.parents); return !!cb?.receiver && MANAGED_RX.test(followed(cb.receiver, b.parents)); }
            return b?.kind === 'var' && !!b.init && isN(b.init, b.parents, depth + 1);
        }
        return false;
    }

    // a binding that holds a member row
    function isMemberBinding(n, parents, depth = 0) {
        if (!n || depth > 5) return false;
        if (isMember(n) && !n.computed) return MEMBER_PROPS.has(propName(n));
        if (n.type !== 'Identifier') return false;
        if (MEMBER_NAMES.has(n.name)) return true;
        const b = bindingOf(n.name, parents);
        if (!b) return false;
        if (b.kind === 'param') {
            const cb = callbackCall(b.fn, b.parents);
            return !!cb?.receiver && MEMBER_RX.test(text(cb.receiver));
        }
        if (b.kind === 'loop') return MEMBER_RX.test(text(b.right));
        if (b.kind === 'var' && b.init) {
            const init = b.init.type === 'MemberExpression' && b.init.computed && isCall(b.init.object) ? b.init.object : b.init;   // .filter(..)[0]
            if (isCall(init) && FIND_LIKE.has(propName(init.callee)) && MEMBER_RX.test(text(init.callee.object))) return true;
            return isMemberBinding(init, b.parents, depth + 1);
        }
        return false;
    }

    // M — a member's name, team or territory read off a member binding, through what N is read through: String(),
    // a trim or case, a key helper, each side of || ?? ?:
    function memberSides(n, depth = 0) {
        if (!n || depth > 4) return [];
        if (n.type === 'LogicalExpression') return [...memberSides(n.left, depth + 1), ...memberSides(n.right, depth + 1)];
        if (n.type === 'ConditionalExpression') return [...memberSides(n.consequent, depth + 1), ...memberSides(n.alternate, depth + 1)];
        if (isCall(n)) {
            if (n.callee.type === 'Identifier' && (n.callee.name === 'String' || KEY_HELPERS.has(n.callee.name)) && n.arguments[0]) return memberSides(n.arguments[0], depth + 1);
            if (isMember(n.callee) && CASE_CALLS.has(propName(n.callee))) return memberSides(n.callee.object, depth + 1);
            return [];
        }
        return [n];
    }
    const isMT = (n, parents) => memberSides(n).some((x) => isMember(x) && !x.computed && ['name', 'team', 'territory'].includes(propName(x)) && isMemberBinding(x.object, parents));

    // the nearest function's callback call, if it is a find/filter/some/every
    function inFindCallback(parents) {
        for (let i = parents.length - 1; i >= 0; i--) {
            if (FUNCTIONS.has(parents[i].type)) {
                const cb = callbackCall(parents[i], parents.slice(0, i));
                return !!cb && FIND_LIKE.has(cb.method);
            }
        }
        return false;
    }

    // a value a function hands back: inside a return's argument, or an arrow's expression body, of the nearest function
    function inReturn(parents) {
        for (let i = parents.length - 1; i >= 0; i--) {
            const n = parents[i];
            if (n.type === 'ReturnStatement') return true;
            if (FUNCTIONS.has(n.type)) return n.type === 'ArrowFunctionExpression' && n.body.type !== 'BlockStatement' && parents[i + 1] === n.body;
        }
        return false;
    }

    return { text, short, isN, isMT, inFindCallback, inReturn };
}

// First pass: functions whose return value is a record's name.
function nameFunctions(sources) {
    const out = new Set();
    for (const [f] of sources) KNOWN.add(f);
    for (let round = 0; round < 3; round++) {
        for (const [file, src] of sources) {
            const ast = parse(src, { sourceType: 'module', plugins: ['jsx'], errorRecovery: false });
            const sc = makeScanner(src, out, file, ast);
            walk(ast.program, [], (n, parents) => {
                let name = null, fn = null;
                if (n.type === 'FunctionDeclaration' && n.id) { name = n.id.name; fn = n; }
                else if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.init && FUNCTIONS.has(n.init.type)) { name = n.id.name; fn = n.init; }
                if (!fn || out.has(`${file}#${name}`)) return;
                const key = `${file}#${name}`;
                const inner = fn === n ? [...parents, n] : [...parents, n, fn];
                if (fn.body.type !== 'BlockStatement') { if (sc.isN(fn.body, inner)) out.add(key); return; }
                let returnsN = false;
                walk(fn.body, inner, (m, mps) => {
                    if (m.type === 'ReturnStatement' && m.argument) {
                        // only this function's own returns
                        const own = [...mps].reverse().find((x) => FUNCTIONS.has(x.type));
                        if (own === fn && sc.isN(m.argument, mps)) returnsN = true;
                    }
                });
                if (returnsN) out.add(key);
            });
        }
    }
    return out;
}

// → [{ file, line, shape, key }]
function scanSource(file, src, nFuncs) {
    const out = [];
    const ast = parse(src, { sourceType: 'module', plugins: ['jsx'] });
    const sc = makeScanner(src, nFuncs, file, ast);
    const add = (n, shape, t) => out.push({ file, line: n.loc.start.line, shape, key: `${file} ${shape} ${t}` });
    const onSrc = file.startsWith('src/');
    walk(ast.program, [], (n, parents) => {
        if (n.type === 'BinaryExpression' && ['===', '==', '!==', '!='].includes(n.operator)) {
            if (sc.isN(n.left, parents) || sc.isN(n.right, parents)) return add(n, 'D1', sc.short(n));
            if (sc.isMT(n.left, parents) || sc.isMT(n.right, parents)) return add(n, sc.inFindCallback(parents) ? 'D4' : 'D1', sc.short(n));
            if (onSrc) {
                const own = (x) => isMember(x) && propName(x) === 'ownerId';
                const other = (x) => x.type === 'Identifier' || isMember(x);
                if (((own(n.left) && other(n.right)) || (own(n.right) && other(n.left))) && sc.inFindCallback(parents)) return add(n, 'D8', sc.short(n));
            }
            return;
        }
        if (isCall(n)) {
            const m = propName(n.callee);
            const a0 = n.arguments[0];
            if (['has', 'includes', 'indexOf'].includes(m) && a0) {
                if (sc.isN(a0, parents) || sc.isMT(a0, parents)) return add(n, 'D2', `.${m}(${sc.short(a0)})`);
                if (onSrc && isMember(a0) && propName(a0) === 'ownerId' && ['has', 'includes'].includes(m)) return add(n, 'D8', `.${m}(${sc.short(a0)})`);
                return;
            }
            if (['get', 'set'].includes(m) && a0 && (sc.isN(a0, parents) || sc.isMT(a0, parents))) return add(n, 'D5', `.${m}(${sc.short(a0)})`);
            const callee = n.callee.type === 'Identifier' ? n.callee.name : m;
            if (['eq', 'inArray', 'ne', 'like', 'ilike'].includes(callee) && n.arguments.some((x) => sc.isN(x, parents))) return add(n, 'D6', sc.short(n));
            if (callee && PREDICATE_RX.test(callee) && n.arguments.some((x) => sc.isN(x, parents))) return add(n, 'D3', sc.short(n));
            return;
        }
        if (isMember(n) && n.computed && (sc.isN(n.property, parents) || sc.isMT(n.property, parents))) return add(n, 'D5', `[${sc.short(n.property)}]`);
        if (n.type === 'UnaryExpression' && n.operator === '!' && sc.isN(n.argument, parents)) {
            const p = parents[parents.length - 1];
            const placed = (p?.type === 'LogicalExpression' && (p.operator === '||' || p.operator === '&&'))
                || (FUNCTIONS.has(p?.type) && p.body === n)                                   // `l => !l.assignedTo`
                || p?.type === 'ReturnStatement'
                || ((p?.type === 'IfStatement' || p?.type === 'ConditionalExpression') && p.test === n);
            if (placed && (sc.inFindCallback(parents) || sc.inReturn(parents))) return add(n, 'D7', `!${sc.short(n.argument)}`);
        }
    });
    return out;
}

// The rule itself reads the stored name only to draw it.
const EXEMPT = new Map([['src/utils/recordOwner.js', 'the rule itself — it reads the stored name only to draw it (ownerShownOf)']]);

// Every batch of the design (docs/design/rep-deals/DESIGN.md §3) that removes an entry, or 'kept' with its reason.
const BATCHES = new Set(['B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10', 'B11', 'B12a', 'B12b', 'B12c', 'B12d', 'B12e', 'B12f', 'B13', 'kept']);

// THE CEILING (§0.351, B3: 125 entries holding 167 sites — Sales Manager's thirteen moved onto the rule and the Monday
// digest's team match onto teamMemberIds (Jeff, 13 Dec: "Move it in B3"), and three added with Jeff's words: Q9 A's
// team-name fallback "held by the guard" (two sites, teamMembership.js) and the territory's "List, then name" (one). §0.350, B2: 136 entries holding 178 sites — Home's four moved onto the rule. §0.349, B1: 140 holding 182,
// measured — 123 and 163 before the review widened the scan to
// see a member's team and territory looked up, M through its wrappers, a literal or handed-in name key and a bare !N;
// none of the 19 sites it added is new code). A batch that moves sites onto the rule removes their entries and lowers
// both by as many. The sites are pinned as well as the entries (§0.349's review): a new site whose text matches a held
// entry would otherwise pass by raising that entry's n. Raising it — a new decision keyed on a name — is Jeff's call,
// said here with his words.
const CEILING = { entries: 125, sites: 167 };

// The ledger: '<file> <shape> <expression as the scan prints it>' → { n: times it occurs, until, why }.
const HELD = new Map([
    ['netlify/functions/_jobRoster.mjs D5 .get(rep.name)', { n: 1, until: 'kept', why: 'a rep\'s manager by managedReps names — kept (Q11 A: no row holds managedReps)' }],
    ['netlify/functions/_jobRoster.mjs D5 .set(rep)', { n: 1, until: 'kept', why: 'a rep\'s manager by managedReps names — kept (Q11 A: no row holds managedReps)' }],
    ['netlify/functions/_ownership.mjs D1 sent === held', { n: 1, until: 'kept', why: 'keepsOwner: the name sent back unchanged keeps the stored owner id — a write, kept' }],
    ['netlify/functions/leads.mjs D1 String(data.assignedTo ?? \'\').trim() === String(existing.assignedTo ?? \'\').trim()', { n: 1, until: 'B12a', why: 'the leads PUT\'s gate (a rep assigns a lead only to themselves) compares the name sent with the name stored — B12a: the gate compares ids (DESIGN.md B12a, leads.mjs:281-287)' }],
    ['netlify/functions/pipeline-alerts.mjs D6 eq(recommendationLog.repName, repName)', { n: 1, until: 'kept', why: 'the alert ledger\'s rows are the recommendation log\'s, by repName — filed (Q14 A)' }],
    ['netlify/functions/public-api.mjs D6 eq(activities.author, params.rep)', { n: 1, until: 'kept', why: 'the public API\'s rep filters match the stored name, as documented — filed (Q14 A)' }],
    ['netlify/functions/public-api.mjs D6 eq(leads.assignedTo, params.assigned_to)', { n: 1, until: 'kept', why: 'the public API\'s rep filters match the stored name, as documented — filed (Q14 A)' }],
    ['netlify/functions/public-api.mjs D6 eq(opportunities.salesRep, params.rep)', { n: 1, until: 'kept', why: 'the public API\'s rep filters match the stored name, as documented — filed (Q14 A)' }],
    ['netlify/functions/public-api.mjs D6 eq(tasks.assignedTo, params.rep)', { n: 1, until: 'kept', why: 'the public API\'s rep filters match the stored name, as documented — filed (Q14 A)' }],
    ['netlify/functions/recommendation-log.mjs D6 eq(recommendationLog.repName, repName)', { n: 2, until: 'kept', why: 'the recommendation log holds only repName — read and written by name; filed (Q14 A)' }],
    ['netlify/functions/spiff-claims.mjs D3 sameName(c.repName, me)', { n: 1, until: 'B13', why: 'a SPIFF claim holds only repName — matched by name until B13\'s rep_id (Q14 A)' }],
    ['netlify/functions/spiff-claims.mjs D3 sameName(existing.repName, me)', { n: 1, until: 'B13', why: 'a SPIFF claim holds only repName — matched by name until B13\'s rep_id (Q14 A)' }],
    ['netlify/functions/spiff-claims.mjs D3 sameName(now.repName, me)', { n: 1, until: 'B13', why: 'a SPIFF claim holds only repName — matched by name until B13\'s rep_id (Q14 A)' }],
    ['netlify/functions/spiff-claims.mjs D6 eq(spiffClaims.repName, existing.repName)', { n: 1, until: 'B13', why: 'a SPIFF claim holds only repName — matched by name until B13\'s rep_id (Q14 A)' }],
    ['src/App.jsx D1 c.author !== currentUser', { n: 1, until: 'kept', why: 'the nav bell skips the viewer\'s own notes by author name — notes since §0.236 carry authorId, so this half could move to it (§0.349\'s review; not in any batch); the mention it counts is stored as a name (dealNotes.js) — kept, as DESIGN.md\'s kept-at-the-end list keeps App.jsx:2140' }],
    ['src/App.jsx D1 o.assignedTo === viewingRep', { n: 1, until: 'B4', why: 'the Viewing slice by name (applyViewingFilter, visibleTasks) — B4: by id, Pipeline and Tasks only (Q5)' }],
    ['src/App.jsx D1 o.salesRep === viewingRep', { n: 1, until: 'B4', why: 'the Viewing slice by name (applyViewingFilter, visibleTasks) — B4: by id, Pipeline and Tasks only (Q5)' }],
    ['src/App.jsx D1 t.assignedTo === viewingRep', { n: 1, until: 'B4', why: 'the Viewing slice by name (applyViewingFilter, visibleTasks) — B4: by id, Pipeline and Tasks only (Q5)' }],
    ['src/App.jsx D2 .has(o.assignedTo)', { n: 2, until: 'B4', why: 'the Viewing slice by name (applyViewingFilter, visibleTasks) — B4: by id, Pipeline and Tasks only (Q5)' }],
    ['src/App.jsx D2 .has(o.salesRep)', { n: 2, until: 'B4', why: 'the Viewing slice by name (applyViewingFilter, visibleTasks) — B4: by id, Pipeline and Tasks only (Q5)' }],
    ['src/App.jsx D2 .has(t.assignedTo)', { n: 2, until: 'B4', why: 'the Viewing slice by name (applyViewingFilter, visibleTasks) — B4: by id, Pipeline and Tasks only (Q5)' }],
    ['src/App.jsx D3 isRepVisible(acc.accountOwner)', { n: 1, until: 'kept', why: 'the client Manager narrowing by managedReps names (isRepVisible) — kept (Q11 A: no row holds managedReps; CLAUDE.md: do not delete it)' }],
    ['src/App.jsx D3 isRepVisible(c.assignedRep)', { n: 1, until: 'kept', why: 'the client Manager narrowing by managedReps names (isRepVisible) — kept (Q11 A: no row holds managedReps; CLAUDE.md: do not delete it)' }],
    ['src/App.jsx D3 isRepVisible(opp.salesRep)', { n: 2, until: 'kept', why: 'the client Manager narrowing by managedReps names (isRepVisible) — kept (Q11 A: no row holds managedReps; CLAUDE.md: do not delete it)' }],
    ['src/App.jsx D3 isRepVisible(t.assignedTo)', { n: 1, until: 'kept', why: 'the client Manager narrowing by managedReps names (isRepVisible) — kept (Q11 A: no row holds managedReps; CLAUDE.md: do not delete it)' }],
    ['src/App.jsx D4 u.team === viewingTeam', { n: 2, until: 'B4', why: 'the Viewing slice by name (applyViewingFilter, visibleTasks) — B4: by id, Pipeline and Tasks only (Q5)' }],
    ['src/App.jsx D4 u.territory === viewingTerritory', { n: 2, until: 'B4', why: 'the Viewing slice by name (applyViewingFilter, visibleTasks) — B4: by id, Pipeline and Tasks only (Q5)' }],
    ['src/components/modals/LeadModal.jsx D1 r === assignee', { n: 1, until: 'B12f', why: 'the lead window\'s load count and pick by assignee name — B12f: by id' }],
    ['src/components/modals/LeadModal.jsx D5 [l.assignee]', { n: 2, until: 'B12f', why: 'the lead window\'s load count and pick by assignee name — B12f: by id' }],
    ['src/components/rails/ContactRail.jsx D8 x.id === row.ownerId', { n: 1, until: 'B12e', why: 'the contact rail draws its owner (ownerNameOf) — the stored Assign Rep name first, else the roster row found by id by hand — B12e: ownerShownOf (added to B12e by B1\'s ledger, DESIGN.md B1 as built)' }],
    ['src/hooks/useOpportunities.js D1 prevOpp?.salesRep !== enrichedData.salesRep', { n: 1, until: 'kept', why: 'the SMS change detection compares the name sent with the name held; the server picks the member by id — kept' }],
    ['src/hooks/useTasks.js D1 editingTask.assignedTo !== taskData.assignedTo', { n: 1, until: 'kept', why: 'the SMS change detection on a task\'s assignee; the server picks by id — kept' }],
    ['src/Tabs/AccountsTab.jsx D1 a.accountOwner === panelFilters.owner', { n: 1, until: 'B6', why: 'Accounts\' Owner filter by accountOwner or assignedRep name, Unassigned by blank names — B6: by owner id, Unassigned = hasNoMemberOwner (Q10)' }],
    ['src/Tabs/AccountsTab.jsx D1 a.accountOwner.trim() === \'\'', { n: 1, until: 'B6', why: 'Accounts\' Owner filter by accountOwner or assignedRep name, Unassigned by blank names — B6: by owner id, Unassigned = hasNoMemberOwner (Q10)' }],
    ['src/Tabs/AccountsTab.jsx D1 a.assignedRep === panelFilters.owner', { n: 1, until: 'B6', why: 'Accounts\' Owner filter by accountOwner or assignedRep name, Unassigned by blank names — B6: by owner id, Unassigned = hasNoMemberOwner (Q10)' }],
    ['src/Tabs/AccountsTab.jsx D1 a.assignedRep.trim() === \'\'', { n: 1, until: 'B6', why: 'Accounts\' Owner filter by accountOwner or assignedRep name, Unassigned by blank names — B6: by owner id, Unassigned = hasNoMemberOwner (Q10)' }],
    ['src/Tabs/AccountsTab.jsx D7 !a.accountOwner', { n: 1, until: 'B6', why: 'Accounts\' Owner filter by accountOwner or assignedRep name, Unassigned by blank names — B6: by owner id, Unassigned = hasNoMemberOwner (Q10)' }],
    ['src/Tabs/AccountsTab.jsx D7 !a.assignedRep', { n: 1, until: 'B6', why: 'Accounts\' Owner filter by accountOwner or assignedRep name, Unassigned by blank names — B6: by owner id, Unassigned = hasNoMemberOwner (Q10)' }],
    ['src/Tabs/AccountsTab.jsx D8 r.ownerId === currentUserId', { n: 1, until: 'B6', why: 'Accounts\' Mine by a hand id check — B6: isMineOrOpen' }],
    ['src/Tabs/ContactsTab.jsx D8 r.ownerId === currentUserId', { n: 1, until: 'B6', why: 'Contacts\' Mine by a hand id check — B6: isMineOrOpen' }],
    ['src/Tabs/HomeTab.jsx D1 c.repName === currentUser', { n: 1, until: 'B13', why: 'Home\'s SPIFF card finds the rep\'s claims by name — a claim holds only repName until B13\'s rep_id' }],
    ['src/Tabs/LeadsTab.jsx D7 !lead.assignee', { n: 2, until: 'B12f', why: 'the lead window\'s next action decides unassigned by the display name (lead.assignee), where the Distribute pool decides it by owner id — B12f: by id (added to B12f by B1\'s ledger, DESIGN.md B1 as built)' }],
    ['src/Tabs/LeadsTab.jsx D8 l.ownerId === currentUserId', { n: 1, until: 'B6', why: 'Leads\' Mine by a hand id check — B6: isOwnedBy (Leads\' Mine shows only the member\'s own, Q3; LeadsTab.jsx:1143-1144)' }],
    ['src/Tabs/LeadsTab.jsx D8 l.ownerId === id', { n: 1, until: 'B12f', why: 'the Distribute panel\'s load bars count by owner id by hand — B12f: isOwnedBy (added to B12f by B1\'s ledger, DESIGN.md B1 as built)' }],
    ['src/Tabs/PipelineTab.jsx D1 u.name === (opp.salesRep || opp.assignedTo)', { n: 2, until: 'B5', why: 'Pipeline\'s Team filter (:538, dead — removed with B4, which lowers n to 1) and Territory filter (:543 — B5, territoryMemberIds) find the member by the deal\'s stored name' }],
    ['src/Tabs/PipelineTab.jsx D2 .includes(opp.assignedTo)', { n: 1, until: 'B5', why: 'Pipeline\'s Rep filter by stored name (:535) — B5: inMembers over the picked ids' }],
    ['src/Tabs/PipelineTab.jsx D2 .includes(opp.salesRep)', { n: 1, until: 'B5', why: 'Pipeline\'s Rep filter by stored name (:535) — B5: inMembers over the picked ids' }],
    ['src/Tabs/PipelineTab.jsx D8 r.ownerId === currentUserId', { n: 1, until: 'B5', why: 'Pipeline\'s Mine by a hand id check — B5: isMineOrOpen (DESIGN.md B5, :377-378)' }],
    ['src/Tabs/ReportsTab.jsx D1 (a.rep||a.salesRep||a.assignedTo||a.author)===r.rep', { n: 1, until: 'B8', why: 'Reports\' Performance, activity grid and leads table by name — B8: by id, Unassigned = hasNoMemberOwner' }],
    ['src/Tabs/ReportsTab.jsx D1 (o.salesRep||o.assignedTo)===r.rep', { n: 1, until: 'B8', why: 'Reports\' Performance, activity grid and leads table by name — B8: by id, Unassigned = hasNoMemberOwner' }],
    ['src/Tabs/ReportsTab.jsx D1 (o.salesRep||o.assignedTo)===rep', { n: 4, until: 'B8', why: 'Reports\' Performance, activity grid and leads table by name — B8: by id, Unassigned = hasNoMemberOwner' }],
    ['src/Tabs/ReportsTab.jsx D1 (o.salesRep||o.assignedTo)===repNameSC', { n: 1, until: 'B9', why: 'the saved-report templates (forecast vs actual, the scorecard, the territory grid) by name — B9: by id' }],
    ['src/Tabs/ReportsTab.jsx D1 (o.salesRep||o.assignedTo)===u.name', { n: 3, until: 'B9', why: 'the saved-report templates (forecast vs actual, the scorecard, the territory grid) by name — B9: by id' }],
    ['src/Tabs/ReportsTab.jsx D1 a.assignedTo===repNameSC', { n: 1, until: 'B9', why: 'the saved-report templates (forecast vs actual, the scorecard, the territory grid) by name — B9: by id' }],
    ['src/Tabs/ReportsTab.jsx D1 a.assignedTo===u.name', { n: 1, until: 'B9', why: 'the saved-report templates (forecast vs actual, the scorecard, the territory grid) by name — B9: by id' }],
    ['src/Tabs/ReportsTab.jsx D1 a.author===repNameSC', { n: 1, until: 'B9', why: 'the saved-report templates (forecast vs actual, the scorecard, the territory grid) by name — B9: by id' }],
    ['src/Tabs/ReportsTab.jsx D1 a.author===u.name', { n: 1, until: 'B9', why: 'the saved-report templates (forecast vs actual, the scorecard, the territory grid) by name — B9: by id' }],
    ['src/Tabs/ReportsTab.jsx D1 activityRepOf(a)===rep', { n: 1, until: 'B8', why: 'Reports\' Performance, activity grid and leads table by name — B8: by id, Unassigned = hasNoMemberOwner' }],
    ['src/Tabs/ReportsTab.jsx D1 o.assignedTo === reportsRep', { n: 1, until: 'B7', why: 'Reports\' role gate and Rep/Team/Territory slicer by name — B7: by id (Q9)' }],
    ['src/Tabs/ReportsTab.jsx D1 o.salesRep === currentUserName', { n: 1, until: 'B10', why: 'Activity History\'s pickers, Opportunity history and Email to owner by name — B10: by id' }],
    ['src/Tabs/ReportsTab.jsx D1 o.salesRep === reportsRep', { n: 1, until: 'B7', why: 'Reports\' role gate and Rep/Team/Territory slicer by name — B7: by id (Q9)' }],
    ['src/Tabs/ReportsTab.jsx D1 r.rep === \'Unassigned\'', { n: 1, until: 'B8', why: 'Reports\' Performance, activity grid and leads table by name — B8: by id, Unassigned = hasNoMemberOwner' }],
    ['src/Tabs/ReportsTab.jsx D1 u.name === owner', { n: 1, until: 'B10', why: 'Activity History\'s pickers, Opportunity history and Email to owner by name — B10: by id' }],
    ['src/Tabs/ReportsTab.jsx D2 .has(o.assignedTo)', { n: 2, until: 'B7', why: 'Reports\' role gate and Rep/Team/Territory slicer by name — B7: by id (Q9)' }],
    ['src/Tabs/ReportsTab.jsx D2 .has(o.salesRep)', { n: 2, until: 'B7', why: 'Reports\' role gate and Rep/Team/Territory slicer by name — B7: by id (Q9)' }],
    ['src/Tabs/ReportsTab.jsx D2 .has(owner)', { n: 2, until: 'B10', why: 'Activity History\'s pickers, Opportunity history and Email to owner by name — B10: by id' }],
    ['src/Tabs/ReportsTab.jsx D2 .has(rep)', { n: 4, until: 'B7', why: 'Reports\' role gate and Rep/Team/Territory slicer by name — B7: by id (Q9)' }],
    ['src/Tabs/ReportsTab.jsx D2 .has(u.name)', { n: 2, until: 'B8', why: 'Reports\' Performance, activity grid and leads table by name — B8: by id, Unassigned = hasNoMemberOwner' }],
    ['src/Tabs/ReportsTab.jsx D2 .includes(u.name)', { n: 1, until: 'B9', why: 'the saved-report templates (forecast vs actual, the scorecard, the territory grid) by name — B9: by id' }],
    ['src/Tabs/ReportsTab.jsx D4 u.name === currentUserName', { n: 3, until: 'B7', why: 'the Reports role gate\'s self-lookup (:165 — B7, which lowers n to 2) and Activity History\'s account and contact pickers (:5301, :5318 — B10) find the viewer by name' }],
    ['src/Tabs/ReportsTab.jsx D4 u.name===rep', { n: 1, until: 'B8', why: 'Reports\' Performance, activity grid and leads table by name — B8: by id, Unassigned = hasNoMemberOwner' }],
    ['src/Tabs/ReportsTab.jsx D4 u.name===repNameSC', { n: 1, until: 'B9', why: 'the saved-report templates (forecast vs actual, the scorecard, the territory grid) by name — B9: by id' }],
    ['src/Tabs/ReportsTab.jsx D4 u.team === me.team', { n: 2, until: 'B10', why: 'Activity History\'s pickers, Opportunity history and Email to owner by name — B10: by id' }],
    ['src/Tabs/ReportsTab.jsx D4 u.team === myTeamName', { n: 1, until: 'B7', why: 'Reports\' role gate and Rep/Team/Territory slicer by name — B7: by id (Q9)' }],
    ['src/Tabs/ReportsTab.jsx D4 u.team === reportsTeam', { n: 1, until: 'B7', why: 'Reports\' role gate and Rep/Team/Territory slicer by name — B7: by id (Q9)' }],
    ['src/Tabs/ReportsTab.jsx D4 u.team===reportsTeam', { n: 1, until: 'B8', why: 'Reports\' Performance, activity grid and leads table by name — B8: by id, Unassigned = hasNoMemberOwner' }],
    ['src/Tabs/ReportsTab.jsx D4 u.territory === reportsTerritory', { n: 1, until: 'B7', why: 'Reports\' role gate and Rep/Team/Territory slicer by name — B7: by id (Q9)' }],
    ['src/Tabs/ReportsTab.jsx D4 u.territory===reportsTerritory', { n: 1, until: 'B8', why: 'Reports\' Performance, activity grid and leads table by name — B8: by id, Unassigned = hasNoMemberOwner' }],
    ['src/Tabs/ReportsTab.jsx D5 [key]', { n: 7, until: 'B8', why: 'Reports\' Performance, activity grid and leads table by name — B8: by id, Unassigned = hasNoMemberOwner' }],
    ['src/Tabs/ReportsTab.jsx D5 [o.salesRep||o.assignedTo]', { n: 1, until: 'B9', why: 'the saved-report templates (forecast vs actual, the scorecard, the territory grid) by name — B9: by id' }],
    ['src/Tabs/ReportsTab.jsx D5 [r.rep]', { n: 2, until: 'B8', why: 'Reports\' Performance, activity grid and leads table by name — B8: by id, Unassigned = hasNoMemberOwner' }],
    ['src/Tabs/ReportsTab.jsx D7 !owner', { n: 1, until: 'B10', why: 'Activity History\'s pickers, Opportunity history and Email to owner by name — B10: by id' }],
    ['src/Tabs/ReportsTab.jsx D8 r.ownerId!==clerkUserId', { n: 4, until: 'kept', why: 'a saved report\'s owner is a Clerk id (saved-reports.mjs) — no record\'s owner id; kept' }],
    ['src/Tabs/ReportsTab.jsx D8 r.ownerId===clerkUserId', { n: 4, until: 'kept', why: 'a saved report\'s owner is a Clerk id (saved-reports.mjs) — no record\'s owner id; kept' }],
    ['src/Tabs/SalesManagerTab.jsx D2 .has(String(c.repName ?? \'\').trim().toLowerCase())', { n: 1, until: 'B13', why: 'the SPIFF claims a rep holds, matched by name — a claim holds only repName until B13' }],
    ['src/Tabs/settings/dispatch/DispatchCrewsDetail.jsx D4 u.name === uid', { n: 1, until: 'kept', why: 'a crew\'s member list may hold a legacy name (§0.221) — kept' }],
    ['src/Tabs/settings/people/memberPickers.js D4 u.name === name', { n: 1, until: 'kept', why: 'a held manager stored by name only, said as itself (§0.320) — kept' }],
    ['src/Tabs/settings/people/TerritoriesDetail.jsx D1 u.territory === oldName', { n: 1, until: 'kept', why: 'a member\'s territory is held by name: the rename and delete carry it — not a record\'s owner; kept' }],
    ['src/Tabs/settings/people/TerritoriesDetail.jsx D4 u.territory !== allUsers[i].territory', { n: 1, until: 'kept', why: 'a member\'s territory is held by name: the rename and delete carry it — not a record\'s owner; kept' }],
    ['src/Tabs/settings/people/TerritoriesDetail.jsx D4 u.territory === tr.name', { n: 1, until: 'kept', why: 'a member\'s territory is held by name: the rename and delete carry it — not a record\'s owner; kept' }],
    ['src/Tabs/settings/people/UsersDetail.jsx D4 e.label === user.name', { n: 2, until: 'kept', why: 'the member\'s audit card also lists entries labelled with their name — history, not a record\'s owner; kept' }],
    ['src/Tabs/settings/people/UsersDetail.jsx D4 u.team===t', { n: 1, until: 'kept', why: 'Settings\' team counts by the member\'s team name — not a record\'s owner; kept' }],
    ['src/Tabs/TasksTab.jsx D8 it.ownerId !== currentUserId', { n: 1, until: 'B4', why: 'Tasks\' Mine by a hand id check — B4: the Mine gives way to the slice, by id (DESIGN.md B4, TasksTab.jsx:267-279)' }],
    ['src/utils/backupRestore.js D8 .has(r.ownerId)', { n: 1, until: 'kept', why: 'a restore counts owner ids no member holds — a census of ids, not a member\'s records; kept' }],
    ['src/utils/dealNotes.js D1 note.author === me.name', { n: 1, until: 'kept', why: 'a note written before §0.236 has no authorId — its author\'s name decides who may change it; kept' }],
    ['src/utils/pipelineReport.js D2 .has(u.name)', { n: 1, until: 'B7', why: 'teamQuotaFor reads the slice\'s reps by name — B7: by id' }],
    ['src/utils/pipelineReport.js D5 .get(o.salesRep)', { n: 1, until: 'B8', why: 'openPipelineByRep groups by name — dead code (no caller), removed in B8' }],
    ['src/utils/pipelineReport.js D5 .set(o.salesRep)', { n: 1, until: 'B8', why: 'openPipelineByRep groups by name — dead code (no caller), removed in B8' }],
    ['src/utils/quoteRecipient.js D8 r.ownerId === callerId', { n: 1, until: 'kept', why: 'contactsReadable is the server\'s contacts read scope for the quote email (quote-email.mjs), mirroring contacts.mjs — a caller with no row reads the unassigned alone, which isMineOrOpen would not; ids compared on the server — kept' }],
    ['src/utils/repDeals.js D1 dealRepOf(o) === rep', { n: 1, until: 'B8', why: 'dealRepOf matches a deal to a rep by name — B8: by owner id or retired' }],
    ['src/utils/reportScope.js D2 .has(r)', { n: 2, until: 'B7', why: 'Reports\' scope helpers by name (activityRepOf, leadRepOf, repsForSlice) — B7: by id' }],
    ['src/utils/reportScope.js D2 .has(u.name)', { n: 1, until: 'B7', why: 'Reports\' scope helpers by name (activityRepOf, leadRepOf, repsForSlice) — B7: by id' }],
    ['src/utils/reportScope.js D4 u.team === team', { n: 1, until: 'B7', why: 'Reports\' scope helpers by name (activityRepOf, leadRepOf, repsForSlice) — B7: by id' }],
    ['src/utils/reportScope.js D4 u.territory === territory', { n: 1, until: 'B7', why: 'Reports\' scope helpers by name (activityRepOf, leadRepOf, repsForSlice) — B7: by id' }],
    ['src/utils/roles.js D2 .includes(deal.salesRep)', { n: 1, until: 'kept', why: 'the server\'s Manager narrowing by managedReps names — kept (Q11 A: no row holds managedReps)' }],
    ['src/utils/roles.js D7 !deal.salesRep', { n: 1, until: 'kept', why: 'the server\'s Manager narrowing by managedReps names — kept (Q11 A: no row holds managedReps)' }],
    ['src/utils/teamMembership.js D1 u.team !== renamed.name', { n: 1, until: 'kept', why: 'a team rename carries members by the old team name — a member\'s team, not a record\'s owner; kept' }],
    // Q9 A's fallbacks (§0.351, B3 — Jeff, 13 Dec: "All Recommended", Q9 A "held by the guard"; the territory's, "List, then
    // name"): a member who holds no team id stands on the team their stored name names; on no territory's list, in the
    // territory their profile names. Kept: the screens' own team and territory, no record's owner.
    ['src/utils/teamMembership.js D4 textOf(t.name) === String(u.team ?? \'\').trim()', { n: 1, until: 'kept', why: 'Q9 A: the team of a member with no team id, by the name they hold (teamIdOfMember) — kept' }],
    ['src/utils/teamMembership.js D1 String(u.team ?? \'\').trim() === teamName', { n: 1, until: 'kept', why: 'Q9 A: a member with no team id on the team their stored name names (teamMemberIds) — kept' }],
    ['src/utils/teamMembership.js D1 String(u.territory ?? \'\').trim() === want', { n: 1, until: 'kept', why: 'Jeff, 13 Dec: "List, then name" — a member on no territory\'s list stands in the one their profile names (standsInTerritory) — kept' }],
    // seen since §0.349's review widened the scan (team and territory looked up, M through its wrappers, a
    // literal or handed-in name key, a bare !N)
    ['netlify/functions/_jobRoster.mjs D5 .set(u.team)', { n: 1, until: 'kept', why: 'the manager copied on a rep\'s alert, mapped by team name inside one org (team and teamId written together since §0.222) — kept with managerOf (Q11 A)' }],
    ['netlify/functions/_jobRoster.mjs D5 .get(rep.team)', { n: 1, until: 'kept', why: 'the manager copied on a rep\'s alert, found by the rep\'s team name inside one org — kept with managerOf (Q11 A)' }],
    ['netlify/functions/_lib.mjs D4 String(u.name ?? \'\').trim().toLowerCase() === wanted', { n: 1, until: 'kept', why: 'resolveOwnerId — the one place a typed name becomes an id, at a write (409 on two) — kept (DESIGN.md B1, kept at the end)' }],
    ['netlify/functions/_ownership.mjs D7 !held.trim()', { n: 1, until: 'B12a', why: 'keepsOwner: a blank name sent keeps an owned row only where its stored name is blank too — B12a: a body ownerId equal to the stored one keeps the owner (DESIGN.md B12a, _ownership.mjs:155-166)' }],
    ['netlify/functions/merge.mjs D1 name === String(surv[key] ?? \'\')', { n: 1, until: 'kept', why: 'mergedOwnerId: the name a merge keeps pairs with the record that held it, its ownerId carried — kept (DESIGN.md B1, kept at the end; wrong only when both records show one text with two owners, §8)' }],
    ['netlify/functions/merge.mjs D1 name === String(arch[key] ?? \'\')', { n: 1, until: 'kept', why: 'mergedOwnerId: the name a merge keeps pairs with the record that held it, its ownerId carried — kept (DESIGN.md B1, kept at the end)' }],
    ['src/Tabs/PipelineTab.jsx D2 .includes(u.team)', { n: 1, until: 'B4', why: 'Pipeline\'s Team filter on the member found by the deal\'s stored name — dead (nothing sets it), removed with B4 (DESIGN.md B5, :536-540)' }],
    ['src/Tabs/PipelineTab.jsx D2 .includes(u.territory)', { n: 1, until: 'B5', why: 'Pipeline\'s Territory filter on the member found by the deal\'s stored name — B5: territoryMemberIds (Q9)' }],
    ['src/Tabs/ReportsTab.jsx D7 !l.assignedTo', { n: 1, until: 'B8', why: 'the leads report\'s Unassigned count by the display name — B8: hasNoMemberOwner (DESIGN.md B8, :1784)' }],
    ['src/Tabs/ReportsTab.jsx D5 [u.territory]', { n: 3, until: 'B9', why: 'the territory grid\'s rep map by territory, its deals then read by rep name — B9: the owner\'s territory by id (Q9; DESIGN.md B9, :4066-4077)' }],
    ['src/Tabs/settings/dispatch/DispatchCrewsDetail.jsx D4 (u.id||u.name) === id', { n: 1, until: 'kept', why: 'a crew\'s member list may hold a legacy name (§0.221) — kept, as :183' }],
    ['src/Tabs/settings/dispatch/DispatchCrewsDetail.jsx D2 .includes(u.id||u.name)', { n: 1, until: 'kept', why: 'a crew\'s member list may hold a legacy name (§0.221) — kept, as :183' }],
    ['src/utils/automationEvents.js D4 String(u.name).trim().toLowerCase() === name.toLowerCase()', { n: 1, until: 'kept', why: 'a rule\'s Assign-to saved by name before ids reads as the one member of that name, else held as itself, disabled (§0.320) — stored config, no record decided — kept' }],
    ['src/utils/dealEngagement.js D4 p.name.toLowerCase() === t.name.toLowerCase()', { n: 1, until: 'kept', why: 'a deal\'s listed contacts matched by name where no id accounts for one — people on the deal, not members; no owner decided — kept' }],
    ['src/utils/memberName.js D4 nameKey(u.name) === key', { n: 1, until: 'kept', why: 'nameRefusal — refusing a duplicate member name (users.mjs) — kept (DESIGN.md B1, kept at the end)' }],
]);

function scanAll(sources) {
    const nFuncs = nameFunctions(sources);
    return { nFuncs, hits: sources.flatMap(([f, s]) => scanSource(f, s, nFuncs)) };
}

// What the ledger and the scan disagree on, in words: [] when they agree.
function ledgerProblems(hits, held, ceiling) {
    const seen = new Map();
    for (const h of hits) { const e = seen.get(h.key) || { n: 0, lines: [] }; e.n++; e.lines.push(h.line); seen.set(h.key, e); }
    const out = [];
    for (const [key, e] of seen) {
        const h = held.get(key);
        if (!h) out.push(`NEW (line ${e.lines.join(', ')}): ${key} — decide by the owner id (src/utils/recordOwner.js), or HOLD it with Jeff's call`);
        else if (h.n !== e.n) out.push(`COUNT ${e.n}, held ${h.n} (lines ${e.lines.join(', ')}): ${key}`);
    }
    for (const [key, h] of held) if (!seen.has(key)) out.push(`GONE (held ${h.n}): ${key} — a site moved onto the rule: remove its entry and lower the ceiling`);
    if (held.size !== ceiling.entries) out.push(`CEILING: the ledger holds ${held.size} entries, the ceiling is ${ceiling.entries}`);
    const sites = [...held.values()].reduce((sum, h) => sum + (Number.isInteger(h.n) ? h.n : 0), 0);
    if (sites !== ceiling.sites) out.push(`CEILING: the ledger holds ${sites} sites, the ceiling is ${ceiling.sites}`);
    for (const [key, h] of held) {
        if (!BATCHES.has(h.until)) out.push(`UNTIL '${h.until}' is no batch: ${key}`);
        if (!(typeof h.why === 'string' && h.why.length > 20)) out.push(`WHY missing: ${key}`);
        if (!(Number.isInteger(h.n) && h.n > 0)) out.push(`N not a count: ${key}`);
    }
    return out;
}

const SOURCES = [...filesUnder('src/'), ...filesUnder('netlify/functions/')].filter((f) => !EXEMPT.has(f)).map((f) => [f, read(f)]);
const SCAN = scanAll(SOURCES);

test('THE GUARD: no decision keyed on a stored name or a member\'s name, team or territory but the ledger\'s, each its count', () => {
    assert.ok(SOURCES.length > 400, `the walk reads every file (${SOURCES.length})`);
    assert.ok(SOURCES.some(([f]) => f === 'src/Tabs/ReportsTab.jsx') && SOURCES.some(([f]) => f === 'netlify/functions/public-api.mjs'));
    assert.deepEqual([...EXEMPT.keys()], ['src/utils/recordOwner.js'], 'the rule alone is left out');
    const problems = ledgerProblems(SCAN.hits, HELD, CEILING);
    assert.deepEqual(problems, [], problems.join('\n'));
});

test('THE GUARD: the ledger names its batch — each entry a batch of the design that removes it, or kept with its why', () => {
    const by = {};
    for (const h of HELD.values()) by[h.until] = (by[h.until] || 0) + 1;
    // Kept (Q11 A, Q14 A and the design's "kept at the end"): the Manager narrowing by managedReps, the name-only
    // records (recommendation log, public API, alerts ledger), the writes that resolve or keep a name, the people
    // screens' own team and territory, the notes and mentions stored as names.
    assert.ok(by.kept >= 1 && by.B13 >= 1 && by.B4 >= 1, JSON.stringify(by));
    assert.equal(by.B2, undefined, 'B2 (Home) is built: its entries are gone (state §0.350)');
    assert.equal(by.B3, undefined, 'B3 (Sales Manager) is built: its entries are gone (state §0.351)');
    for (const [key, h] of HELD) {
        if (key.startsWith('src/Tabs/HomeTab.jsx ')) assert.equal(h.until, 'B13', key);
        if (key.startsWith('src/Tabs/SalesManagerTab.jsx ')) assert.equal(h.until, 'B13', key);
        if (key.startsWith('netlify/functions/spiff-claims.mjs ')) assert.equal(h.until, 'B13', key);
        if (key.startsWith('src/utils/roles.js ')) assert.equal(h.until, 'kept', `${key} — Q11 A keeps the Manager narrowing`);
    }
});

// ── the guard's teeth ────────────────────────────────────────────────────────────────────────────────────────────
const scanOne = (src, file = 'src/Tabs/Made.jsx') => {
    const nFuncs = nameFunctions([[file, src]]);
    return scanSource(file, src, nFuncs).map((h) => `${h.shape} ${h.key.slice(file.length + 4)}`);
};

test('teeth: each shape, as the design names it and as the sites held it, is seen', () => {
    const cases = [
        ['D1', 'const mine = opps.filter(o => o.salesRep === currentUser);'],
        ['D1', 'const a = acts.filter(a => a.author === rep.name);'],
        ['D1', 'const x = deals.filter(o => (o.salesRep||o.assignedTo)===u.name);'],
        ['D2', 'const ok = opps.filter(o => visibleNames.has(o.salesRep));'],
        ['D2', 'const ok = reps.filter(u => wanted.has(u.name));'],
        ['D2', 'const ok = managedReps.includes(deal.salesRep);'],
        ['D3', 'const ok = opps.filter(opp => isRepVisible(opp.salesRep));'],
        ['D4', 'const me = users.find(u => u.name === currentUserName);'],
        ['D4', 'const team = allUsers.filter(u => u.team === myTeamName);'],
        ['D4', 'const terr = people.filter(p => p.territory === t);'],
        ['D5', 'const byRep = {}; opps.forEach(o => { byRep[o.salesRep] = 1; });'],
        ['D5', 'const cur = map.get(o.salesRep);'],
        ['D5', 'const m = managerByRep.get(rep.name);'],
        ['D6', 'db.select().from(opportunities).where(eq(opportunities.salesRep, params.rep));'],
        ['D6', 'db.select().from(t).where(inArray(tasks.assignedTo, names));'],
        ['D7', 'const open = opps.filter(o => !o.salesRep || o.salesRep === me);'],
        ['D7', 'function isOpen(deal) { return !deal.salesRep && deal.stage !== "Lost"; }'],
        ['D8', 'const mine = rows.filter(r => r.ownerId === currentUserId);'],
        ['D8', 'const mine = rows.filter(r => [myId].includes(r.ownerId));'],
        ['D8', 'const mine = rows.filter(r => new Set([myId]).has(r.ownerId));'],
    ];
    for (const [shape, line] of cases) {
        const got = scanOne(line);
        assert.ok(got.some((g) => g.startsWith(`${shape} `)), `${shape} not seen in: ${line} — got ${JSON.stringify(got)}`);
    }
});

test('teeth: the four shapes the scheduled jobs held until §0.159 (job-roster.test.mjs NAME_KEYED) are seen', () => {
    const old = [
        ['D5', 'allUsers.forEach(u => { userByName[u.name] = u; });'],
        ['D1', 'const userTasks = allTasks.filter(t => t.assignedTo === user.name && t.dueDate === todayLocal);'],
        ['D1', "const repOpps = allOpps.filter(o => o.salesRep === rep.name && !['Closed Won'].includes(o.stage));"],
        ['D6', 'const r = db.select().from(tasks).where(and(eq(tasks.orgId, user.orgId), eq(tasks.assignedTo, user.name)));'],
        ['D1', 'const assignee = allUsers.find(u => u.name === task.assignedTo);'],
    ];
    for (const [shape, line] of old) assert.ok(scanOne(line, 'netlify/functions/made.mjs').some((g) => g.startsWith(`${shape} `)), `${shape}: ${line}`);
});

test('teeth: through a binding — a const, a function returning a name, an import of one, a registry key, a managedReps entry', () => {
    const lines = [
        ['D1', 'const owner = opp.salesRep || opp.assignedTo; const mine = owner === me;'],
        ['D1', 'const repOf = (o) => o.salesRep || ""; const mine = opps.filter(o => repOf(o) === me);'],
        ['D1', 'function nameOf(o) { if (!o) return ""; return String(o.salesRep ?? "").trim(); } const k = nameOf(x) === me;'],
        ['D1', 'const key = ownerNameKeyFor(entity); const same = payload[key] === stored[key];'],
        ['D1', 'const k = OWNER_NAME_COLUMNS[entity]; const same = row?.[k] === name;'],
        ['D5', 'const reps = Array.isArray(u.profile?.managedReps) ? u.profile.managedReps : []; for (const rep of reps) managerByRep.set(rep, u);'],
        ['D2', 'const r = rows.filter(u => names.has(u.name.trim().toLowerCase()) || set.has(String(x.repName ?? "").trim().toLowerCase()));'],
    ];
    for (const [shape, line] of lines) assert.ok(scanOne(line).some((g) => g.startsWith(`${shape} `)), `${shape}: ${line} — ${JSON.stringify(scanOne(line))}`);
    // a function in one file returning a name, called in another through a relative import
    const lib = ['src/utils/made-lib.js', 'export const dealRep = (o) => o.salesRep || o.assignedTo;'];
    const use = ['src/Tabs/MadeUse.jsx', "import { dealRep } from '../utils/made-lib.js';\nconst mine = opps.filter(o => dealRep(o) === me);"];
    const nFuncs = nameFunctions([lib, use]);
    assert.ok(nFuncs.has('src/utils/made-lib.js#dealRep'));
    assert.ok(scanSource(use[0], use[1], nFuncs).some((h) => h.shape === 'D1'), 'seen through the import');
    // the base helpers by name, wherever they come from
    assert.ok(scanOne("import { dealRepOf } from 'x';\nconst m = opps.filter(o => dealRepOf(o) === rep);").some((g) => g.startsWith('D1 ')));
    // §0.349's review: a member's team and territory looked up, M read through its wrappers, a name key as a literal
    // or handed in by every call, and a bare !N where a callback or a return decides on it
    const widened = [
        ['D2', 'const users = settings.users || []; const r = opps.filter(o => { const u = users.find(u => u.name === o.salesRep); return u && teamFilter.includes(u.team); });'],
        ['D5', 'const roster = allUsers.filter(Boolean); for (const u of roster) byTeam.set(u.team, u);'],
        ['D5', 'const roster = allUsers.filter(Boolean); for (const u of roster) terrMap[u.territory] = [];'],
        ['D4', 'const r = allUsers.filter(u => u.territory?.trim() === terr);'],
        ['D4', 'const r = allUsers.filter(u => String(u.name).trim().toLowerCase() === name);'],
        ['D4', 'const r = allUsers.find(u => nameKey(u.name) === key);'],
        ['D1', 'const pick = (key, r, me) => r[key] === me; const a = pick("salesRep", x, me); const b = pick("assignedTo", y, me);'],
        ['D1', 'const mine = opps.filter(o => o["salesRep"] === me);'],
        ['D7', 'const unassigned = allLeads.filter(l => !l.assignedTo).length;'],
        ['D7', 'const open = deals.find(o => { return !o.salesRep; });'],
    ];
    for (const [shape, line] of widened) assert.ok(scanOne(line).some((g) => g.startsWith(`${shape} `)), `${shape}: ${line} — ${JSON.stringify(scanOne(line))}`);
    // a key handed in is a name key only where every call hands one in
    assert.deepEqual(scanOne('const pick = (key, r, me) => r[key] === me; const a = pick("salesRep", x, me); const b = pick("stage", y, s);'), []);
});

test('teeth: by id is not by name — a member\'s own id, a stage find, a name drawn or written, a required field', () => {
    const clean = [
        'const a = rs.rep.id === x;',
        'const ids = [rs.rep.id]; const r = { recipientIds: [rs.rep.id] };',
        'const s = stages.find(s => s.name === stageName);',
        'const p = pipelines.find(p => p.name === picked);',
        'const label = `${o.salesRep} owns it`;',
        'const row = { salesRep: user.name, ownerId: user.id };',
        'const el = <span>{o.salesRep}</span>;',
        'if (!formData.salesRep) setError("Sales Rep is required");',
        'const owned = isOwnedBy(o, me, { orgId });',
        'const a = o.ownerId === me;',
    ];
    for (const line of clean) assert.deepEqual(scanOne(line), [], line);
    // D8 is a screen's: the server compares ids by hand, as its own read scope does
    assert.deepEqual(scanOne('const mine = rows.filter(r => r.ownerId === callerId);', 'netlify/functions/made.mjs'), []);
});

test('teeth: the sites the design names as matched today are in the scan', () => {
    const keys = new Set(SCAN.hits.map((h) => h.key));
    for (const key of [
        'src/utils/pipelineReport.js D2 .has(u.name)',
        'src/utils/reportScope.js D2 .has(u.name)',
        'netlify/functions/_jobRoster.mjs D5 .get(rep.name)',
        'netlify/functions/_jobRoster.mjs D5 .set(rep)',
        'src/Tabs/HomeTab.jsx D1 c.repName === currentUser',
        'src/utils/roles.js D7 !deal.salesRep',   // a real D7 site, held (kept, Q11 A) — Home's went in B2 (state §0.350)
        'src/utils/roles.js D2 .includes(deal.salesRep)',
        'src/App.jsx D3 isRepVisible(opp.salesRep)',
        'netlify/functions/spiff-claims.mjs D3 sameName(c.repName, me)',
        'netlify/functions/public-api.mjs D6 eq(opportunities.salesRep, params.rep)',
        'src/Tabs/PipelineTab.jsx D8 r.ownerId === currentUserId',
        'netlify/functions/_ownership.mjs D1 sent === held',
    ]) assert.ok(keys.has(key), key);
    assert.ok(!SCAN.hits.some((h) => /rs\.rep\.id/.test(h.key)), 'rs.rep.id — by id — never flagged');
});

test('teeth: a dropped entry, a changed count, a new site and a ledger over its ceiling are each caught', () => {
    const [firstKey, first] = [...HELD][0];
    const dropped = new Map(HELD); dropped.delete(firstKey);
    assert.ok(ledgerProblems(SCAN.hits, dropped, { entries: CEILING.entries - 1, sites: CEILING.sites - first.n }).some((p) => p.startsWith('NEW ')), 'a dropped entry: its site is new');
    const recounted = new Map(HELD); recounted.set(firstKey, { ...first, n: first.n + 1 });
    const pre = ledgerProblems(SCAN.hits, recounted, CEILING);
    assert.ok(pre.some((p) => p.startsWith('COUNT ')) && pre.some((p) => p.startsWith('CEILING: the ledger holds')), 'a changed count, and the sites over the ceiling');
    // a new site whose text matches a held entry, its n raised to meet it: the site ceiling refuses it
    const site = SCAN.hits.find((h) => h.key === firstKey);
    const absorbed = ledgerProblems([...SCAN.hits, { ...site, line: 99999 }], recounted, CEILING);
    assert.deepEqual(absorbed, [`CEILING: the ledger holds ${CEILING.sites + 1} sites, the ceiling is ${CEILING.sites}`], 'a site absorbed by a raised n is refused');
    const extra = new Map(HELD); extra.set('src/Tabs/Made.jsx D1 o.salesRep === me', { n: 1, until: 'B2', why: 'a made-up entry for the ceiling test' });
    const pex = ledgerProblems(SCAN.hits, extra, CEILING);
    assert.ok(pex.some((p) => p.startsWith('CEILING')) && pex.some((p) => p.startsWith('GONE ')), 'an added entry breaks the ceiling');
    const more = [...SCAN.hits, { file: 'src/Tabs/Made.jsx', line: 1, shape: 'D1', key: 'src/Tabs/Made.jsx D1 o.salesRep === me' }];
    assert.ok(ledgerProblems(more, HELD, CEILING).some((p) => p.startsWith('NEW ')), 'a new site');
    const badUntil = new Map(HELD); badUntil.set(firstKey, { ...first, until: 'someday' });
    assert.ok(ledgerProblems(SCAN.hits, badUntil, CEILING).some((p) => p.startsWith('UNTIL ')));
    assert.deepEqual(ledgerProblems(SCAN.hits, HELD, CEILING), []);
});
