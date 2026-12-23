// tests/spiff-claims.test.mjs — a SPIFF claim by its member's id, its figures the server's, its status forward only (state
// §0.367; B13; rep-deals ANSWERS.md Q14 A; batch-plan ANSWERS-2.md Q4 A; Jeff, 17 Dec: Q1-Q6 "(Recommended)").
//
// The rule (src/utils/spiffClaims.js) is run on made-up claims, SPIFFs, deals and members; and netlify/functions/spiff-claims.mjs
// is run on the gate engine's stand-in database (tests/gates/engine.mjs — nothing reaches a database or the network), whose
// claims table keeps its rows and takes a write only where the statement's own WHERE, as drizzle writes it, matches the row as
// it stands; the batch's guards (the pair free, the deal as read) are read from their own SQL and abort the batch as Postgres's
// 1 / 0 would. Real rows and real races are tests/integration/spiff-claims.itest.mjs's.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { load } from './gates/engine.mjs';
import {
    claimReadOf, claimRepIdOf, isOwnClaim, claimsOfMember, claimInMembers, claimRepNameOf, claimFigures, claimStatusOf, claimMoveRefusal,
    fixedFieldRefusal, sameStored, claimRepOptionsOf, claimRepSendable, claimBodyOf, claimKeyOf, heldPairKey, claimableSpiffsOf, mayOfferClaim,
    CHOOSE_MEMBER_WORDS, FIXED_CLAIM_FIELDS,
} from '../src/utils/spiffClaims.js';
import { HELD_NAME } from '../src/utils/ownerPicks.js';
import { maybeSaid } from '../src/utils/refusalWords.js';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import React, { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// ── The rule ─────────────────────────────────────────────────────────────────────────────────────────────────────

test('RUN: who reads claims — an Admin and a Manager every claim, a Sales Rep her own, every other role (and one no rule knows) none', () => {
    assert.deepEqual(['Admin', 'Manager', 'User', 'Dispatcher', 'Technician', 'ReadOnly', 'Nonsense', undefined, null].map(claimReadOf),
        ['all', 'all', 'own', 'none', 'none', 'none', 'none', 'none', 'none']);
});

test('RUN: whose a claim is — its member id; one filed before rep_id by the name it holds, trimmed and in any case; never an empty name, never a member with no id', () => {
    const karen = { id: 'usr_karen', name: 'Karen Rep' };
    assert.equal(claimRepIdOf({ repId: ' usr_karen ' }), 'usr_karen');
    for (const repId of [null, undefined, '', '   ', 5, {}]) assert.equal(claimRepIdOf({ repId }), null, JSON.stringify(repId));
    assert.equal(isOwnClaim({ repId: 'usr_karen', repName: 'Old Name' }, karen), true, 'by id, whatever name it holds — a renamed member keeps her claims');
    assert.equal(isOwnClaim({ repId: 'usr_other', repName: 'Karen Rep' }, karen), false, 'REGRESSION: a claim of another member of her name read as hers');
    assert.equal(isOwnClaim({ repId: null, repName: ' KAREN rep ' }, karen), true, 'a claim with no id, by her name');
    assert.equal(isOwnClaim({ repId: null, repName: 'Karen Reps' }, karen), false);
    assert.equal(isOwnClaim({ repId: null, repName: '' }, { id: 'usr_x', name: '' }), false, 'an empty name is nobody');
    assert.equal(isOwnClaim({ repId: null, repName: '  ' }, { id: 'usr_x', name: ' ' }), false);
    assert.equal(isOwnClaim({ repId: 'usr_karen' }, { id: null, name: 'Karen Rep' }), false, 'a member with no id owns nothing');
    assert.equal(isOwnClaim({ repId: null, repName: 'Karen Rep' }, { id: '', name: 'Karen Rep' }), false);
    assert.equal(isOwnClaim({ repId: null, repName: 'Karen Rep' }, null), false);
    const claims = [{ id: 'a', repId: 'usr_karen' }, { id: 'b', repId: null, repName: 'karen rep' }, { id: 'c', repId: 'usr_rita', repName: 'Karen Rep' }, { id: 'd', repId: null, repName: 'Rita' }];
    assert.deepEqual(claimsOfMember(claims, karen).map((c) => c.id), ['a', 'b']);
    assert.deepEqual(claimsOfMember(null, karen), []);
    const team = [karen, { id: 'usr_rita', name: 'Rita' }];
    assert.deepEqual(claims.filter((c) => claimInMembers(c, team)).map((c) => c.id), ['a', 'b', 'c', 'd']);
    assert.deepEqual(claims.filter((c) => claimInMembers(c, [karen])).map((c) => c.id), ['a', 'b'], "REGRESSION: a Manager's list holds another team's claim by a name");
    assert.equal(claimInMembers(claims[0], null), false);
});

test("RUN: who a claim is for, drawn — the member's current name by id; a former member's stored name, said so; a claim with no id the name it holds", () => {
    const users = [{ id: 'usr_karen', name: 'Karen Newname' }];
    assert.equal(claimRepNameOf({ repId: 'usr_karen', repName: 'Karen Rep' }, users), 'Karen Newname');
    assert.equal(claimRepNameOf({ repId: 'usr_gone', repName: 'Gone Rep' }, users), 'Gone Rep (former member)');
    assert.equal(claimRepNameOf({ repId: 'usr_gone', repName: '' }, users), 'A former member');
    assert.equal(claimRepNameOf({ repId: null, repName: ' Old Name ' }, users), 'Old Name');
    assert.equal(claimRepNameOf({ repId: null, repName: null }, users), '');
});

test("RUN: what a claim is worth — the SPIFF and the deal as stored, to the cent; a percent with no deal or no ARR no amount; a SPIFF the rule cannot read refused", () => {
    const deal = { arr: '10000.10', opportunityName: 'Acme renewal', account: 'Acme' };
    const f = (spiff, d = deal) => claimFigures({ name: 'Push', ...spiff }, d);
    assert.deepEqual(f({ type: 'flat', amount: '500' }), { figures: { spiffType: 'flat', spiffName: 'Push', opportunityName: 'Acme renewal', account: 'Acme', amount: 500, multiplier: null, dealArr: 10000.1 } });
    assert.equal(f({ type: 'flat', amount: 499.995 }).figures.amount, 500, 'to the cent');
    assert.equal(f({ type: 'flat', amount: '' }).figures.amount, 0, 'a new SPIFF with no amount yet is 0');
    assert.equal(f({ type: 'flat', amount: null }).figures.amount, 0);
    assert.equal(f({ type: 'flat', amount: 9999999999.99 }).figures.amount, 9999999999.99);
    assert.deepEqual(f({ type: 'flat', amount: 10000000000 }), { refused: 'amount' }, 'over the column');
    assert.deepEqual(f({ type: 'flat', amount: -1 }), { refused: 'amount' });
    assert.deepEqual(f({ type: 'flat', amount: 'lots' }), { refused: 'amount' });
    assert.deepEqual(f({ type: 'flat', amount: true }), { refused: 'amount' });
    assert.equal(f({ type: 'pct', amount: 12.5 }).figures.amount, 1250.01, "the deal's ARR times the percent, to the cent");
    assert.equal(f({ type: 'pct', amount: '100' }).figures.amount, 10000.1);
    assert.deepEqual(f({ type: 'pct', amount: 100.01 }), { refused: 'percent' });
    assert.deepEqual(f({ type: 'pct', amount: -0.5 }), { refused: 'percent' });
    assert.equal(f({ type: 'pct', amount: 10 }, null).figures.amount, null, 'no deal: no amount, never 0');
    assert.equal(f({ type: 'pct', amount: 10 }, { arr: null }).figures.amount, null, 'no ARR: no amount');
    assert.equal(f({ type: 'pct', amount: 10 }, { arr: '' }).figures.amount, null);
    assert.deepEqual(f({ type: 'multiplier', amount: '1.5' }).figures, { spiffType: 'multiplier', spiffName: 'Push', opportunityName: 'Acme renewal', account: 'Acme', amount: 0, multiplier: 1.5, dealArr: 10000.1 });
    assert.equal(f({ type: 'multiplier', amount: 1.23456 }).figures.multiplier, 1.235, 'to three places');
    for (const amount of [0, -1, 1000, '', 'x']) assert.equal(!!f({ type: 'multiplier', amount }).refused, true, `multiplier ${JSON.stringify(amount)}`);
    assert.equal(f({ type: 'multiplier', amount: 999.999 }).figures.multiplier, 999.999);
    // §0.367 review (server-tenancy-2): rounded first, then held above 0 — a multiplier that rounds to 0.000 is refused, never filed as 0.
    for (const amount of [0.0004, '0.0004', 0.00049]) assert.deepEqual(f({ type: 'multiplier', amount }), { refused: 'multiplier' }, `REGRESSION: multiplier ${amount} filed as 0`);
    assert.equal(f({ type: 'multiplier', amount: 0.0005 }).figures.multiplier, 0.001, 'one that rounds up to 0.001 is a multiplier');
    assert.equal(f({ type: 'multiplier', amount: 999.9994 }).figures.multiplier, 999.999);
    assert.deepEqual(f({ type: 'multiplier', amount: 999.9996 }), { refused: 'multiplier' }, 'one that rounds past the column');
    // §0.367 review (server-tenancy-3): a percent of a deal whose ARR is below 0 would be a claim below 0 — refused, said of the deal.
    for (const amount of ['10', 0, 100]) assert.deepEqual(f({ type: 'pct', amount }, { arr: '-500.00' }), { refused: 'dealArr' }, `REGRESSION: a percent ${amount} of a negative ARR filed`);
    assert.deepEqual([f({ type: 'flat', amount: 100 }, { arr: '-500.00' }).figures.amount, f({ type: 'flat', amount: 100 }, { arr: '-500.00' }).figures.dealArr], [100, -500], 'a flat SPIFF is not worked from the ARR');
    for (const type of [undefined, 'bonus', 'FLAT']) assert.deepEqual(f({ type, amount: 1 }), { refused: 'type' });
    assert.equal(claimFigures(null, deal).refused, 'type');
    assert.deepEqual([f({ type: 'flat', amount: 1 }, null).figures.opportunityName, f({ type: 'flat', amount: 1 }, null).figures.account, f({ type: 'flat', amount: 1 }, null).figures.dealArr], [null, null, null]);
    assert.equal(f({ type: 'flat', amount: 1 }, { opportunityName: '  ', account: 'Acme' }).figures.opportunityName, 'Acme', "a deal with no name of its own: its account's");
    assert.equal(claimFigures({ type: 'flat', amount: 1, name: '   ' }, deal).figures.spiffName, null);
});

test('RUN: a status moves forward only — pending to approved or rejected, approved to paid; blank is pending; the words name both', () => {
    assert.deepEqual([claimStatusOf(''), claimStatusOf(null), claimStatusOf('  '), claimStatusOf(' approved ')], ['pending', 'pending', 'pending', 'approved']);
    for (const [from, to] of [['pending', 'approved'], ['pending', 'rejected'], ['approved', 'paid'], ['', 'approved'], [null, 'rejected']]) assert.equal(claimMoveRefusal(from, to), null, `${from} -> ${to}`);
    for (const [from, to] of [['pending', 'paid'], ['approved', 'rejected'], ['approved', 'pending'], ['rejected', 'approved'], ['rejected', 'pending'], ['paid', 'approved'], ['paid', 'pending'], ['pending', 'pending'], ['nonsense', 'approved']]) {
        assert.equal(typeof claimMoveRefusal(from, to), 'string', `${from} -> ${to} refused`);
    }
    assert.equal(claimMoveRefusal('approved', 'rejected'), 'A approved claim cannot be marked rejected. Nothing was saved.');
});

test("RUN: what a save may not change — a fixed field named with another value is refused in words; one sent back as stored names nothing anew", () => {
    const stored = { opportunityId: 'd1', spiffId: 'sp1', repId: 'usr_karen', repName: 'Karen Rep', amount: '500.00', multiplier: null, dealArr: '10000.10', spiffType: 'flat', spiffName: 'Push', opportunityName: 'Acme', account: 'Acme', claimedAt: new Date('2026-12-01T10:00:00.000Z') };
    assert.equal(fixedFieldRefusal({ ...stored, amount: 500, dealArr: 10000.1, claimedAt: '2026-12-01T10:00:00.000Z', note: 'x' }, stored), null, 'the claim sent back whole, as an old tab does');
    assert.equal(fixedFieldRefusal({ status: 'approved' }, stored), null);
    assert.equal(fixedFieldRefusal({ repName: ' Karen Rep ', multiplier: '' }, stored), null, 'text trimmed; none and blank alike');
    assert.deepEqual(fixedFieldRefusal({ amount: 1 }, stored), { field: 'amount', error: "A claim's amount is worked out by the app from its SPIFF and deal — it cannot be sent." });
    assert.deepEqual(fixedFieldRefusal({ spiffId: 'sp2' }, stored), { field: 'spiffId', error: "A claim's SPIFF is set when it is filed — delete the claim and file it again to change it." });
    assert.deepEqual(fixedFieldRefusal({ repId: 'usr_rita' }, stored).field, 'repId');
    assert.deepEqual(fixedFieldRefusal({ opportunityId: null }, stored).field, 'opportunityId', 'a link cleared is a change');
    assert.deepEqual(fixedFieldRefusal({ claimedAt: '2026-12-02T10:00:00.000Z' }, stored).field, 'claimedAt');
    assert.deepEqual(fixedFieldRefusal({ spiffName: ['Push'] }, stored).field, 'spiffName', 'a list is never the text stored');
    for (const k of Object.keys(FIXED_CLAIM_FIELDS)) assert.equal(fixedFieldRefusal({ [k]: { x: 1 } }, stored)?.field, k, `${k}: an object never the same`);
    assert.equal(sameStored('500.00', 500), true);
    assert.equal(sameStored('May 1', 'May 1'), true, 'text compared as text');
    assert.equal(sameStored('May 1', 'may 1'), false);
    assert.equal(sameStored('2026-12-01', 'Dec 1 2026'), false, 'no date read off text but the claim date');
    assert.equal(sameStored(new Date('2026-12-01T10:00:00Z'), '2026-12-01T10:00:00.000Z', { time: true }), true);
    assert.equal(sameStored('not a time', 'not a time', { time: true }), false);
    assert.equal(sameStored(true, true), false, 'a boolean is never a stored value');
});

const member = (id, name, o) => ({ id, name, email: `${id}@acme.test`, role: 'User', active: true, clerkUserId: `user_${id}`, ...o });
const ROSTER = [
    member('usr_karen', 'Karen Rep'), member('usr_rita', 'Rita Rep'), member('usr_max', 'Max Manager', { role: 'Manager' }), member('usr_ada', 'Ada Admin', { role: 'Admin' }),
    member('usr_dan', 'Dan Dispatch', { role: 'Dispatcher' }), member('usr_dee', 'Dee Gone', { active: false }), member('usr_ivy', 'Ivy Invited', { clerkUserId: null, status: 'invited' }),
    member('usr_nameless', ''), member('usr_kate', 'Karen Rep', { email: 'kate@acme.test' }),
];

test("RUN: the claim window's member — active, joined Admins, Managers and Sales Reps by id, namesakes told apart; opened on the deal's owner, one not offered drawn as itself; a press sends only a member this org holds", () => {
    const { options, held, opened } = claimRepOptionsOf(ROSTER, { ownerId: 'usr_karen', salesRep: 'Karen Rep' });
    assert.deepEqual(options.map((o) => o.value).sort(), ['usr_ada', 'usr_karen', 'usr_kate', 'usr_max', 'usr_rita'], 'no dispatcher, no deactivated, invited or nameless member');
    assert.notEqual(options.find((o) => o.value === 'usr_karen').label, options.find((o) => o.value === 'usr_kate').label, 'two of one name told apart');
    assert.deepEqual([held, opened], [null, 'usr_karen']);
    const dee = claimRepOptionsOf(ROSTER, { ownerId: 'usr_dee', salesRep: 'Dee Gone' });
    assert.deepEqual([dee.held, dee.opened], [{ value: 'usr_dee', label: "Dee Gone — the deal's owner, kept as it is" }, 'usr_dee'], 'a deactivated owner: held, and sendable untouched');
    assert.equal(claimRepSendable(dee.opened, ROSTER), true);
    const gone = claimRepOptionsOf(ROSTER, { ownerId: 'usr_gone', salesRep: 'Gone Rep' });
    assert.deepEqual([gone.held.value, gone.opened, claimRepSendable(gone.opened, ROSTER)], ['usr_gone', 'usr_gone', false], 'a former member: held, never sent (M8)');
    const named = claimRepOptionsOf(ROSTER, { ownerId: null, salesRep: 'Somebody' });
    assert.deepEqual([named.held.value, named.opened, claimRepSendable(named.opened, ROSTER)], [HELD_NAME, HELD_NAME, false], 'a name no member holds: asks for a member');
    const none = claimRepOptionsOf(ROSTER, { ownerId: null, salesRep: '' });
    assert.deepEqual([none.held, none.opened, claimRepSendable(none.opened, ROSTER)], [null, '', false]);
    assert.equal(claimRepSendable('usr_rita', ROSTER), true);
    assert.equal(claimRepSendable('usr_otto', ROSTER), false, 'a member of another org');
    assert.equal(CHOOSE_MEMBER_WORDS, 'Choose the member this claim is for.');
});

test('RUN: what the window sends — the id, the SPIFF, the deal and an Admin\'s member, never a figure, name, status or time; one id per deal, SPIFF and member; the SPIFFs left to claim', () => {
    assert.deepEqual(claimBodyOf({ id: 'c1', spiffId: 'sp1', opportunityId: 'd1', repId: 'usr_rita' }), { id: 'c1', spiffId: 'sp1', opportunityId: 'd1', repId: 'usr_rita' });
    assert.deepEqual(claimBodyOf({ id: 'c1', spiffId: 'sp1', opportunityId: '', repId: null }), { id: 'c1', spiffId: 'sp1' });
    assert.deepEqual([claimKeyOf('d1', 'sp1', 'usr_rita'), claimKeyOf('d1', 'sp1', null), heldPairKey('d1', 'sp1')], ['d1|sp1|usr_rita', 'd1|sp1|me', 'd1|sp1']);
    assert.notEqual(claimKeyOf('d1', 'sp1', 'usr_rita'), claimKeyOf('d1', 'sp1', 'usr_karen'), 'a member changed is a new claim');
    const spiffs = [{ id: 'a', active: true }, { id: 'b', active: true }, { id: 'c', active: false }, { id: 'd', active: true }, null];
    const claims = [{ opportunityId: 'd1', spiffId: 'a' }, { opportunityId: 'd2', spiffId: 'b' }];
    assert.deepEqual(claimableSpiffsOf(spiffs, claims, 'd1', ['d1|d', 'd2|b']).map((s) => s.id), ['b'], 'claimed here, held here and inactive left out; another deal\'s pair is not this one\'s');
    assert.deepEqual(claimableSpiffsOf(spiffs, null, 'd1', null).map((s) => s.id), ['a', 'b', 'd']);
    assert.deepEqual(claimableSpiffsOf(null, claims, 'd1', []), []);
});

test("RUN: a won deal's save offers the window — an Admin or a Manager any deal; a Sales Rep only her own by owner id, once known; any other role none", () => {
    const deal = { ownerId: 'usr_karen' };
    assert.deepEqual(['Admin', 'Manager'].map((role) => mayOfferClaim({ ownerId: null }, { role, me: null })), [true, true]);
    assert.equal(mayOfferClaim(deal, { role: 'User', me: 'usr_karen' }), true);
    assert.equal(mayOfferClaim(deal, { role: 'User', me: 'usr_rita' }), false, "REGRESSION: offered on a deal whose every press is refused");
    assert.equal(mayOfferClaim({ ownerId: null }, { role: 'User', me: 'usr_karen' }), false, 'an unowned deal is no one\'s');
    assert.equal(mayOfferClaim(deal, { role: 'User', me: null }), false, 'not until she is known here');
    assert.equal(mayOfferClaim({ ownerId: '' }, { role: 'User', me: '' }), false);
    for (const role of ['Dispatcher', 'Technician', 'ReadOnly', 'Nonsense', undefined]) assert.equal(mayOfferClaim(deal, { role, me: 'usr_karen' }), false, String(role));
});

// ── The claim window, drawn (§0.367 review: tests-1, tests-4; the Already claimed row and the picker's kept error) ───
// src/components/layout/ModalLayer.jsx built as the app builds it (esbuild) and drawn (react-dom/server) with the claim window
// open, so the lines that work out who picks, whom it opens on, what a pick stores and what each figure reads run as written.
// React's useState is seeded for the window's own error (the layer's first state) and every element's props are seen as
// drawn, so the picker's onChange runs on what the window holds.
const requireHere = createRequire(import.meta.url);
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WIN = { seed: undefined, calls: 0, picker: null, errorSets: [] };
const fakeReact = {
    ...React,
    useState: (init) => {
        const i = WIN.calls++;
        if (i === 0) return [WIN.seed === undefined ? init : WIN.seed, (u) => WIN.errorSets.push(u)];
        return [typeof init === 'function' ? init() : init, () => {}];
    },
    createElement: (type, props, ...kids) => {
        if (props && props.ariaLabel === 'Claim for') WIN.picker = props;
        return React.createElement(type, props, ...kids);
    },
};
const builtLayer = (() => {
    let cached = null;
    return () => {
        if (cached) return cached;
        const out = buildSync({ stdin: { contents: "export { default as ModalLayer } from './src/components/layout/ModalLayer.jsx'; export { AppProvider } from './src/AppContext.jsx';", resolveDir: ROOT, loader: 'jsx' },
            bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react'], loader: { '.js': 'jsx' },
            banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
        const m = { exports: {} };
        const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true, orgId: 'org_a' }) };
        new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === '@clerk/clerk-react' ? CLERK : id === 'react' ? fakeReact : requireHere(id)), m, m.exports);
        cached = m.exports;
        return cached;
    };
})();
const WIN_SPIFFS = [
    { id: 'sp_pct', name: 'Pct push', type: 'pct', amount: '10', active: true }, { id: 'sp_flat', name: 'Flat push', type: 'flat', amount: '250', active: true },
    { id: 'sp_mult', name: 'Mult push', type: 'multiplier', amount: '1.5', active: true },
    { id: 'sp_c_pct', name: 'Claimed pct', type: 'pct', amount: '5', active: true }, { id: 'sp_c_flat', name: 'Claimed flat', type: 'flat', amount: '500', active: true },
    { id: 'sp_c_mult', name: 'Claimed mult', type: 'multiplier', amount: '2', active: true },
];
const winText = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
const selectedOf = (html) => html.match(/<select[^>]*aria-label="Claim for"[^>]*>(.*?)<\/select>/)?.[1].match(/<option value="([^"]*)"[^>]*selected=""/)?.[1] ?? null;
const drawWindow = ({ role = 'Admin', opp = {}, repPick, claims = [], error } = {}) => {
    const { ModalLayer, AppProvider } = builtLayer();
    WIN.seed = error; WIN.calls = 0; WIN.picker = null; WIN.errorSets = [];
    const contextSets = [];
    const spiffClaimContext = { opp: { id: 'opp_w', opportunityName: 'Window deal', ownerId: 'usr_karen', salesRep: 'Karen Rep', arr: '', ...opp }, ...(repPick === undefined ? {} : { repPick }) };
    const ctx = {
        showSpiffClaimModal: true, spiffClaimContext, setSpiffClaimContext: (u) => contextSets.push(u), spiffPairsHeld: [], userRole: role,
        spiffClaims: claims, settings: { users: ROSTER, spiffs: WIN_SPIFFS }, loads: { spiffClaims: { read: true } }, recordWait: [], escapeBlocked: () => false,
        tasks: [], taskDueQueue: [], taskReminderQueue: [], dismissedDueTodayAlerts: [], snoozedDueAlerts: [], pressNotices: [],
    };
    const html = renderToStaticMarkup(createElement(AppProvider, { value: ctx }, createElement(ModalLayer)));
    return { html, text: winText(html), picker: WIN.picker, contextSets, errorSets: WIN.errorSets, spiffClaimContext };
};
const applied = (u, prev) => (typeof u === 'function' ? u(prev) : u);

test("RUN, the claim window drawn: an Admin and a Manager pick the member, opening on the deal's owner by id or on the member picked; a Sales Rep's is filed for her, with no picker (§0.367 review, tests-1) — RENDERED", () => {
    for (const role of ['Admin', 'Manager']) {
        const opened = drawWindow({ role });
        assert.ok(opened.html.includes('aria-label="Claim for"') && !opened.text.includes('Filed for you.'), `REGRESSION (${role}): no member picker — every press asks for a member the window cannot pick`);
        assert.equal(selectedOf(opened.html), 'usr_karen', `REGRESSION (${role}): the window opens on the deal's owner (Q14 A)`);
        assert.equal(selectedOf(drawWindow({ role, opp: { ownerId: 'usr_rita', salesRep: 'Rita Rep' } }).html), 'usr_rita', `${role}: another deal's owner`);
        assert.equal(selectedOf(drawWindow({ role, repPick: 'usr_max' }).html), 'usr_max', `REGRESSION (${role}): the member picked is the one held, not the owner`);
        assert.equal(selectedOf(drawWindow({ role, opp: { ownerId: null, salesRep: '' } }).html), '', `${role}: an unowned deal opens on none (the placeholder)`);
    }
    for (const role of ['User']) {
        const r = drawWindow({ role });
        assert.ok(!r.html.includes('aria-label="Claim for"') && r.text.includes('Filed for you.'), `REGRESSION (${role}): a Sales Rep offered another member`);
    }
});

test("RUN, the claim window drawn: a pick stores the member picked and clears only the window's own \"Choose the member\" words — a server's refusal or a may-have-been-submitted warning stays until its × (§0.367 review) — RENDERED", () => {
    const refusal = 'Claim not submitted — This SPIFF is already claimed for this deal.';
    const maybe = maybeSaid('The claim', 'submitted', 'The server returned 502.');
    for (const [held, after] of [[CHOOSE_MEMBER_WORDS, null], [refusal, refusal], [maybe, maybe], [null, null]]) {
        const r = drawWindow({ role: 'Manager', error: held });
        if (held) assert.ok(r.text.includes(held), `the window's error is its first state: ${held}`);
        r.picker.onChange('usr_rita');
        assert.equal(r.errorSets.length, 1, 'a pick says what becomes of the error');
        assert.equal(applied(r.errorSets[0], held), after, `REGRESSION: a pick cleared ${JSON.stringify(held)}`);
        assert.equal(r.contextSets.length, 1);
        assert.deepEqual(applied(r.contextSets[0], r.spiffClaimContext), { ...r.spiffClaimContext, repPick: 'usr_rita' }, 'REGRESSION: the pick not stored — the press goes to the owner');
        assert.equal(applied(r.contextSets[0], null), null, 'a window closed meanwhile stays closed');
    }
});

test("RUN, the claim window drawn: each figure as worked out — a percent with no ARR or no amount a dash, never $0; a multiplier its multiplier; the estimate by the server's rule (§0.367 review, tests-4; Q4 A) — RENDERED", () => {
    const claims = [
        { id: 'k1', opportunityId: 'opp_w', spiffId: 'sp_c_pct', spiffType: 'pct', amount: null, multiplier: null, status: 'pending' },
        { id: 'k2', opportunityId: 'opp_w', spiffId: 'sp_c_flat', spiffType: 'flat', amount: '500.00', multiplier: null, status: 'approved' },
        { id: 'k3', opportunityId: 'opp_w', spiffId: 'sp_c_mult', spiffType: 'multiplier', amount: '0.00', multiplier: '2.000', status: 'pending' },
    ];
    const noArr = drawWindow({ claims });
    const already = noArr.text.slice(noArr.text.indexOf('Already claimed'), noArr.text.indexOf('Claim for'));
    assert.ok(already.includes(' Claimed pct — PENDING '), `REGRESSION: a percent claim with no amount drawn as $0 (Q4 A: a dash): ${already}`);
    assert.ok(already.includes(' Claimed flat $500 APPROVED '), already);
    assert.ok(already.includes(' Claimed mult 2.000× PENDING '), `a multiplier claim: its multiplier, never $0: ${already}`);
    assert.ok(noArr.text.includes(' Pct push — 10% of deal ARR '), `REGRESSION: a percent SPIFF on a deal with no ARR estimated as a figure: ${noArr.text}`);
    assert.ok(noArr.text.includes(' Flat push about $250 '), noArr.text);
    assert.ok(noArr.text.includes(' Mult push 1.5× multiplier '), noArr.text);
    const priced = drawWindow({ opp: { arr: '10000' } });
    assert.ok(priced.text.includes(' Pct push about $1,000 '), `the estimate is the server's figure: ${priced.text}`);
    assert.ok(drawWindow({ opp: { arr: '-500' } }).text.includes(' Pct push — '), 'a deal whose ARR is below 0: no estimate (the server refuses the claim in words)');
});

// ── The endpoint ─────────────────────────────────────────────────────────────────────────────────────────────────

const G = globalThis.__gates;
G.sql = true;   // each statement as drizzle writes it
const handler = await load('spiff-claims');

const SPIFFS = [
    { id: 'sp_flat', name: 'Q4 flat', type: 'flat', amount: '500', active: true }, { id: 'sp_pct', name: 'Q4 percent', type: 'pct', amount: 12.5, active: true },
    { id: 'sp_mult', name: 'Q4 multiplier', type: 'multiplier', amount: '1.5', active: true }, { id: 'sp_off', name: 'Old push', type: 'flat', amount: 100, active: false },
    { id: 'sp_bad', name: 'Broken', type: 'flat', amount: 'lots', active: true },
];
const deal = (id, o) => ({ id, orgId: 'org_a', opportunityName: `Deal ${id}`, account: 'Acme', stage: 'Closed Won', arr: '10000.10', ownerId: 'usr_karen', salesRep: 'Karen Rep', ...o });
const DEALS = [deal('d_won'), deal('d_rita', { ownerId: 'usr_rita' }), deal('d_open', { stage: 'Proposal' }), deal('d_unowned', { ownerId: null }), deal('d_noarr', { arr: null }),
    deal('d_otto', { orgId: 'org_b' }),
    // §0.367 review: another member's deal not won, an unowned one not won (a rep learns nothing of either's stage); a won deal whose ARR is below 0.
    deal('d_rita_open', { ownerId: 'usr_rita', stage: 'Negotiation' }), deal('d_unowned_open', { ownerId: null, stage: 'Negotiation' }), deal('d_negarr', { arr: '-500.00' })];
const USERS = [...ROSTER.map((u) => ({ ...u, orgId: 'org_a' })), member('usr_otto', 'Otto Other', { orgId: 'org_b' })];
const claim = (id, o) => ({ id, orgId: 'org_a', spiffId: 'sp_flat', opportunityId: 'd_won', repId: 'usr_karen', repName: 'Karen Rep', spiffName: 'Q4 flat', spiffType: 'flat', amount: '500.00', multiplier: null,
    dealArr: '10000.10', opportunityName: 'Deal d_won', account: 'Acme', status: 'pending', note: null, claimedAt: new Date('2026-12-01T10:00:00Z'), approvedAt: null, approvedBy: null, paidAt: null, ...o });

const COL = (c) => c.replace(/_(\w)/g, (_, x) => x.toUpperCase());
// Whether a statement's WHERE (or an EXISTS inside it) matches a row of `table`, read from drizzle's own SQL: each `=`,
// `<>`, `is null`, `is not distinct from` it names on the table's columns, the rep's `(= or is null)` and the status as read.
const matches = (table, { text, params }, row) => {
    let where = text.slice(text.indexOf(' where ') + 7);
    const p = (n) => params[Number(n) - 1];
    const t = `"${table}"`;
    const either = new RegExp(`\\(${t}\\."rep_id" = \\$(\\d+) or ${t}\\."rep_id" is null\\)`);
    const m = either.exec(where);
    if (m) { if (!(row.repId === p(m[1]) || row.repId == null)) return false; where = where.replace(either, ''); }
    for (const [, c, n] of where.matchAll(new RegExp(`${t}\\."(\\w+)" = \\$(\\d+)`, 'g'))) if (row[COL(c)] !== p(n)) return false;
    for (const [, c, n] of where.matchAll(new RegExp(`${t}\\."(\\w+)" <> \\$(\\d+)`, 'g'))) if (row[COL(c)] === p(n)) return false;
    for (const [, c] of where.matchAll(new RegExp(`${t}\\."(\\w+)" is null`, 'g'))) if (row[COL(c)] != null) return false;
    for (const [, c, n] of where.matchAll(new RegExp(`${t}\\."(\\w+)" is not distinct from cast\\(\\$(\\d+) as numeric\\)`, 'g'))) if ((row[COL(c)] == null ? null : Number(row[COL(c)])) !== (p(n) == null ? null : Number(p(n)))) return false;
    for (const [, c, n] of where.matchAll(new RegExp(`${t}\\."(\\w+)" is not distinct from \\$(\\d+)(?! as)`, 'g'))) if ((row[COL(c)] ?? null) !== (p(n) ?? null)) return false;
    for (const [, n] of where.matchAll(new RegExp(`coalesce\\(nullif\\(${t}\\."status", ''\\), 'pending'\\) = \\$(\\d+)`, 'g'))) if (claimStatusOf(row.status) !== p(n)) return false;
    for (const [, c, n] of where.matchAll(new RegExp(`${t}\\."(\\w+)" in \\(([^)]*)\\)`, 'g'))) if (![...n.matchAll(/\$(\d+)/g)].map((x) => p(x[1])).includes(row[COL(c)])) return false;
    return true;
};
const ABORT = () => Object.assign(new Error('division by zero'), { code: '22012' });

// One request. `claims`: the table as stored (copied); `race`: run as the batch's first guard is read — another's write meanwhile.
// `goneSince`: a member or a SPIFF removed after the link check asked for it — the roster read and the SPIFF list's own read lack it.
const ask = async (method, body, { role = 'User', user = 'karen', claims = [], deals = DEALS, spiffs = SPIFFS, race = null, beforeUpdate = null, goneSince = {} } = {}) => {
    const at = { claims: claims.map((c) => ({ ...c })), deals: deals.map((d) => ({ ...d })), aborted: false, raced: false, writes: [] };
    G.ops = [];
    G.auth = { userId: `user_usr_${user}`, orgId: 'org_a', userRole: role, managedReps: [], orgRole: null, error: null };
    G.execute = (op) => {
        const q = op.sql();
        if (race && !at.raced) { at.raced = true; race(at); }
        if (/ for update$/.test(q.text)) return [];
        if (q.text.includes('from "spiff_claims"')) { if (at.claims.some((c) => c.orgId === 'org_a' && matches('spiff_claims', q, c))) { at.aborted = true; throw ABORT(); } return [{}]; }
        if (q.text.includes('from "opportunities"')) { if (!at.deals.some((d) => matches('opportunities', q, d))) { at.aborted = true; throw ABORT(); } return [{}]; }
        return [];
    };
    G.rows = (op) => {
        const q = op.sql && op.sql();
        if (op.table === 'users') return USERS.filter((u) => matches('users', q, u) && !(goneSince.member === u.id && !q.text.includes('"users"."id" in (')));
        if (op.table === 'settings') return op.fields && 'spiffs' in op.fields ? [{ spiffs: spiffs.filter((x) => x.id !== goneSince.spiff) }] : [{ orgId: 'org_a', extra: { spiffs }, spiffs }];
        if (op.table === 'opportunities') return op.kind === 'select' ? at.deals.filter((d) => matches('opportunities', q, d)) : [];
        if (op.table !== 'spiff_claims') return [];
        if (op.kind === 'select') return at.claims.filter((c) => matches('spiff_claims', q, c));
        if (op.kind === 'insert') {
            if (at.aborted || at.claims.some((c) => c.id === op.given.id)) return [];
            const row = { ...op.given }; at.claims.push(row); at.writes.push(['insert', row]); return [row];
        }
        if (op.kind === 'update') {
            if (beforeUpdate) beforeUpdate(at);
            const hit = at.claims.filter((c) => matches('spiff_claims', q, c));
            for (const c of hit) Object.assign(c, op.given);
            if (hit.length) at.writes.push(['update', op.given]);
            return hit;
        }
        return [];
    };
    const res = await handler({ httpMethod: method, headers: {}, queryStringParameters: {}, path: '/.netlify/functions/spiff-claims', body: method === 'GET' ? null : typeof body === 'string' ? body : JSON.stringify(body) }, {});
    G.execute = null;
    let out = null;
    try { out = JSON.parse(res.body); } catch { /* none */ }
    return { status: res.statusCode, body: out, claims: at.claims, writes: at.writes, ops: [...G.ops] };
};
const file = (body, o) => ask('POST', body, o);
const save = (body, o) => ask('PUT', body, o);
const stored = (r, id) => r.claims.find((c) => c.id === id);

test("RUN, the endpoint: a Sales Rep's claim is hers — her member id and roster name, read fresh; the figures the SPIFF's and the deal's; filed pending, the time the server's — whatever the body sent", async () => {
    const r = await file({ id: 'c1', spiffId: 'sp_pct', opportunityId: 'd_won', repId: 'usr_rita', repName: 'Rita Rep', amount: 999999, multiplier: 9, dealArr: 1, spiffName: 'Mine', status: 'paid', approvedBy: 'Me', paidAt: '2026-01-01', claimedAt: '2020-01-01', note: 'first' });
    assert.equal(r.status, 201);
    const c = stored(r, 'c1');
    assert.deepEqual({ ...c, claimedAt: typeof c.claimedAt },
        { id: 'c1', orgId: 'org_a', spiffId: 'sp_pct', opportunityId: 'd_won', repId: 'usr_karen', repName: 'Karen Rep', spiffName: 'Q4 percent', spiffType: 'pct', opportunityName: 'Deal d_won', account: 'Acme',
            amount: 1250.01, multiplier: null, dealArr: 10000.1, status: 'pending', note: 'first', claimedAt: 'object', approvedAt: null, approvedBy: null, paidAt: null });
    assert.ok(Date.now() - c.claimedAt.getTime() < 60000, 'now');
    assert.equal(r.body.spiffClaim.id, 'c1', 'the claim as filed, handed back');
    const flat = await file({ id: 'c2', spiffId: 'sp_mult', opportunityId: 'd_won' });
    assert.deepEqual([flat.status, stored(flat, 'c2').amount, stored(flat, 'c2').multiplier], [201, 0, 1.5]);
    const noArr = await file({ id: 'c3', spiffId: 'sp_pct', opportunityId: 'd_noarr' });
    assert.deepEqual([noArr.status, stored(noArr, 'c3').amount], [201, null], 'a percent of no ARR: no amount, never 0');
    const noDeal = await file({ id: 'c4', spiffId: 'sp_flat' });
    assert.deepEqual([noDeal.status, stored(noDeal, 'c4').amount, stored(noDeal, 'c4').opportunityId], [201, 500, null], 'a claim with no deal: the flat amount');
    assert.ok(!noDeal.ops.some((o) => o.kind === 'execute'), 'no deal: nothing to lock or hold');
});

test("RUN, the endpoint: an Admin's or a Manager's claim names its member by id — any member of this org, a deactivated or invited one too; none, another org's, or one with no name refused in words, nothing written", async () => {
    for (const role of ['Admin', 'Manager']) {
        const user = role === 'Admin' ? 'ada' : 'max';
        const none = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won', repName: 'Karen Rep' }, { role, user });
        assert.deepEqual([none.status, none.body, none.writes], [400, { error: CHOOSE_MEMBER_WORDS, field: 'repId' }, []], `${role}: REGRESSION: a claim filed by a name`);
        for (const repId of ['', '   ', null]) assert.equal((await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won', repId }, { role, user })).status, 400);
        const rita = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won', repId: 'usr_rita', repName: 'Somebody Else' }, { role, user });
        assert.deepEqual([rita.status, stored(rita, 'c1').repId, stored(rita, 'c1').repName], [201, 'usr_rita', 'Rita Rep'], `${role}: the member by id, her roster name beside it — the deal's owner is only the window's default`);
        for (const repId of ['usr_dee', 'usr_ivy', 'usr_dan']) {
            const r = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won', repId }, { role, user });
            assert.deepEqual([r.status, stored(r, 'c1').repId], [201, repId], `${role}: ${repId} is a member of this org (Q14 A)`);
        }
        const otto = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won', repId: 'usr_otto' }, { role, user });
        assert.deepEqual([otto.status, otto.body.field, otto.writes], [404, 'repId', []], `${role}: REGRESSION: a claim filed for another org's member`);
        assert.match(otto.body.error, /not in your organization/);
        const nameless = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won', repId: 'usr_nameless' }, { role, user });
        assert.deepEqual([nameless.status, nameless.body.field, nameless.writes], [400, 'repId', []]);
        assert.equal((await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won', repId: 5 }, { role, user })).status, 400, 'an id that is no text');
    }
    const kate = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won', repId: 'usr_kate' }, { role: 'Admin', user: 'ada' });
    assert.deepEqual([stored(kate, 'c1').repId, stored(kate, 'c1').repName], ['usr_kate', 'Karen Rep'], 'two of one name: the one picked, by id');
});

test("RUN, the endpoint: a member or a SPIFF removed after the link check asked for it is refused 404 in words, nothing written — never a 500, never a claim on what is gone", async () => {
    const member = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won', repId: 'usr_rita' }, { role: 'Manager', user: 'max', goneSince: { member: 'usr_rita' } });
    assert.deepEqual([member.status, member.body.field, member.writes], [404, 'repId', []], 'REGRESSION: a claim for a member removed meanwhile');
    for (const [role, user, more] of [['User', 'karen', {}], ['Admin', 'ada', { repId: 'usr_karen' }]]) {
        const spiff = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won', ...more }, { role, user, goneSince: { spiff: 'sp_flat' } });
        assert.deepEqual([spiff.status, spiff.body.field, spiff.writes], [404, 'spiffId', []], `${role}: REGRESSION: a claim on a SPIFF removed meanwhile`);
        assert.match(spiff.body.error, /not in your organization/);
    }
});

test("RUN, the endpoint: a new claim names an active SPIFF and a won deal — a Sales Rep's own, by owner id; a SPIFF with no amount the app can work out refused, pointing to the board; nothing written", async () => {
    const off = await file({ id: 'c1', spiffId: 'sp_off', opportunityId: 'd_won' });
    assert.deepEqual([off.status, off.body.code, off.body.field, off.writes], [400, 'inactive', 'spiffId', []]);
    assert.equal(off.body.error, '"Old push" is not active — only an active SPIFF can be claimed. An Admin can turn it back on on the SPIFF board.');
    const open = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_open' });
    assert.deepEqual([open.status, open.body.code, open.body.error, open.writes], [400, 'notWon', 'A SPIFF is claimed on a won deal — this deal is in Proposal.', []]);
    for (const opportunityId of ['d_rita', 'd_unowned']) {
        const r = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId });
        assert.deepEqual([r.status, r.body.code, r.writes], [403, 'notYourDeal', []], `${opportunityId}: REGRESSION: a rep claims on a deal not hers`);
    }
    for (const [role, user] of [['Admin', 'ada'], ['Manager', 'max']]) {
        const r = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_unowned', repId: 'usr_karen' }, { role, user });
        assert.equal(r.status, 201, `${role}: any won deal of the org`);
        assert.equal((await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_open', repId: 'usr_karen' }, { role, user })).body.code, 'notWon', `${role}: still won`);
        assert.equal((await file({ id: 'c1', spiffId: 'sp_off', opportunityId: 'd_won', repId: 'usr_karen' }, { role, user })).body.code, 'inactive', `${role}: still active`);
    }
    const bad = await file({ id: 'c1', spiffId: 'sp_bad', opportunityId: 'd_won' });
    assert.deepEqual([bad.status, bad.body.code, bad.body.error, bad.writes], [400, 'spiffAmount', '"Broken" has no amount the app can work out — an Admin can fix it on the SPIFF board.', []]);
    const otto = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_otto' });
    assert.deepEqual([otto.status, otto.body.field, otto.writes], [404, 'opportunityId', []], "another org's deal");
    const gone = await file({ id: 'c1', spiffId: 'sp_gone', opportunityId: 'd_won' });
    assert.deepEqual([gone.status, gone.body.field, gone.writes], [404, 'spiffId', []]);
});

test("RUN, the endpoint: a Sales Rep's claim on a deal not hers is refused as not hers before its stage is asked — another member's open deal, or an unowned one, says nothing of where it stands; only her own open deal is said not won (§0.367 review, server-tenancy-1)", async () => {
    for (const opportunityId of ['d_rita_open', 'd_unowned_open']) {
        const r = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId });
        assert.deepEqual([r.status, r.body.code, r.writes], [403, 'notYourDeal', []], `REGRESSION (${opportunityId}): a rep told the stage of a deal she may not read`);
        assert.ok(!/Negotiation|won deal/.test(r.body.error), `REGRESSION (${opportunityId}): the words name the deal's stage: ${r.body.error}`);
    }
    assert.equal((await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_rita' })).body.error, (await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_rita_open' })).body.error,
        'won or not, another member\'s deal reads the same');
    const own = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_open' });
    assert.deepEqual([own.status, own.body.code], [400, 'notWon'], 'her own open deal: said not won');
    for (const [role, user] of [['Admin', 'ada'], ['Manager', 'max']]) {
        const r = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_rita_open', repId: 'usr_rita' }, { role, user });
        assert.deepEqual([r.status, r.body.code], [400, 'notWon'], `${role}: reads every deal, so is told it is not won`);
    }
});

test("RUN, the endpoint: a percent SPIFF on a won deal whose ARR is below 0 is refused in words naming the deal's ARR, nothing filed — never a claim below 0; a flat SPIFF on it is filed (§0.367 review, server-tenancy-3)", async () => {
    for (const [role, user, more] of [['User', 'karen', {}], ['Admin', 'ada', { repId: 'usr_karen' }], ['Manager', 'max', { repId: 'usr_karen' }]]) {
        const r = await file({ id: 'c1', spiffId: 'sp_pct', opportunityId: 'd_negarr', ...more }, { role, user });
        assert.deepEqual([r.status, r.body.code, r.body.field, r.writes], [400, 'dealArr', 'opportunityId', []], `REGRESSION (${role}): a claim worked out below 0`);
        assert.equal(r.body.error, '"Q4 percent" is a percent of the deal\'s ARR, and this deal\'s ARR is below $0 — fix the deal\'s ARR and claim again. Nothing was filed.');
        const flat = await file({ id: 'c2', spiffId: 'sp_flat', opportunityId: 'd_negarr', ...more }, { role, user });
        assert.deepEqual([flat.status, stored(flat, 'c2').amount], [201, 500], `${role}: a flat SPIFF is not worked from the ARR`);
    }
});

test("RUN, the endpoint: a body that is no JSON object, an id or SPIFF missing or of spaces, an id that is no text, a note that is no text — each a 400 in words, nothing written", async () => {
    for (const body of ['{not json', '[1,2]', 'null', '"text"']) {
        const r = await file(body);
        assert.deepEqual([r.status, r.body, r.writes], [400, { error: 'The claim could not be read — send it as JSON.' }, []], `POST ${body}`);
        const p = await save(body, { role: 'Admin', user: 'ada' });
        assert.deepEqual([p.status, p.body], [400, { error: 'The claim could not be read — send it as JSON.' }], `PUT ${body}`);
    }
    for (const body of [{ spiffId: 'sp_flat' }, { id: 'c1' }, { id: 'c1', spiffId: '   ' }, { id: '', spiffId: 'sp_flat' }]) {
        const r = await file({ opportunityId: 'd_won', ...body });
        assert.deepEqual([r.status, r.body.error, r.writes], [400, 'A claim names its id and its SPIFF.', []], JSON.stringify(body));
    }
    assert.deepEqual((await file({ id: 7, spiffId: 'sp_flat', opportunityId: 'd_won' })).body, { error: 'A claim names its id and its SPIFF.' });
    assert.deepEqual((await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won', note: { x: 1 } })).body, { error: "A claim's note is text.", field: 'note' });
});

test("RUN, the endpoint: a member with no row here, or no name, files nothing", async () => {
    const r = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won' }, { user: 'stranger' });
    assert.deepEqual([r.status, r.writes], [403, []]);
    const nameless = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won' }, { user: 'nameless' });
    assert.deepEqual([nameless.status, nameless.body.error, nameless.writes], [403, "Your account is not on this organization's team list.", []], 'REGRESSION: a claim stored with no name (the NOT NULL, a 500)');
});

// §0.367 review (tests-7): each copy a claim stores is cut to its column where it is written (state §0.335) — a varchar fails a
// longer write whole, a 500 and nothing filed.
test("RUN, the endpoint: a claim's copied names are cut to their columns — the deal's name and account and the SPIFF's name — and filed", async () => {
    const long = { id: 'sp_long', name: 'S'.repeat(600), type: 'flat', amount: 1, active: true };
    const deals = [...DEALS, deal('d_long', { account: 'A'.repeat(300), opportunityName: 'N'.repeat(600) })];
    const r = await file({ id: 'c1', spiffId: 'sp_long', opportunityId: 'd_long' }, { deals, spiffs: [...SPIFFS, long] });
    assert.equal(r.status, 201);
    const c = stored(r, 'c1');
    assert.deepEqual([c.account.length, c.opportunityName.length, c.spiffName.length], [255, 500, 500], 'REGRESSION: a copy longer than its column written whole');
    const unnamed = await file({ id: 'c2', spiffId: 'sp_flat', opportunityId: 'd_long' }, { deals: [...DEALS, deal('d_long', { account: 'B'.repeat(300), opportunityName: ' ' })] });
    assert.deepEqual([stored(unnamed, 'c2').account.length, stored(unnamed, 'c2').opportunityName.length], [255, 300], "a deal with no name of its own: its account's — cut to the account's column, whole in the deal name's");
});

test("RUN, the endpoint: one claim for a deal and a SPIFF — refused 409 `claimed`, the holder handed back only to who may read it, else the pair alone; the same press again is `idInUse`; a deal changed since it was read is `stale`; nothing written", async () => {
    const rita = claim('c_rita', { opportunityId: 'd_won', repId: 'usr_rita', repName: 'Rita Rep' });
    const asKaren = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won' }, { claims: [rita] });
    assert.deepEqual([asKaren.status, asKaren.body, asKaren.claims.length], [409, { error: 'This SPIFF is already claimed for this deal.', code: 'claimed', held: { opportunityId: 'd_won', spiffId: 'sp_flat' } }, 1],
        "REGRESSION: another member's claim — her pay — handed to a Sales Rep");
    const mine = claim('c_old', {});
    const again = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won' }, { claims: [mine] });
    assert.deepEqual([again.status, again.body.code, again.body.spiffClaim?.id], [409, 'claimed', 'c_old'], 'her own claim, handed back');
    for (const [role, user] of [['Admin', 'ada'], ['Manager', 'max']]) {
        const r = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won', repId: 'usr_karen' }, { role, user, claims: [rita] });
        assert.deepEqual([r.status, r.body.code, r.body.spiffClaim?.id, r.body.held], [409, 'claimed', 'c_rita', undefined], role);
    }
    const otherOrg = await file({ id: 'c1', spiffId: 'sp_flat', opportunityId: 'd_won' }, { claims: [{ ...rita, orgId: 'org_b' }] });
    assert.equal(otherOrg.status, 201, "another org's claim holds nothing here");
    const otherSpiff = await file({ id: 'c1', spiffId: 'sp_mult', opportunityId: 'd_won' }, { claims: [rita] });
    assert.equal(otherSpiff.status, 201, 'another SPIFF of the deal');
    const landed = await file({ id: 'c_old', spiffId: 'sp_flat', opportunityId: 'd_won' }, { claims: [mine] });
    assert.deepEqual([landed.status, landed.body], [409, { error: 'That claim id is already in use.', code: 'idInUse' }], 'an earlier press that landed');
    const taken = await file({ id: 'c_b', spiffId: 'sp_flat', opportunityId: 'd_won' }, { claims: [claim('c_b', { orgId: 'org_b', opportunityId: 'd_otto' })] });
    assert.deepEqual([taken.status, taken.body], [409, { error: 'That claim id is already in use.' }], "another org's id: the words alone");
    for (const [what, change] of [['moved off Closed Won', { stage: 'Proposal' }], ['handed to another', { ownerId: 'usr_rita' }], ['repriced', { arr: '20000.00' }]]) {
        const r = await file({ id: 'c1', spiffId: 'sp_pct', opportunityId: 'd_won' }, { race: (at) => Object.assign(at.deals.find((d) => d.id === 'd_won'), change) });
        assert.deepEqual([r.status, r.body.code, r.writes], [409, 'stale', []], `REGRESSION: a claim filed on a deal ${what} since its figures were read`);
    }
    const sameArr = await file({ id: 'c1', spiffId: 'sp_pct', opportunityId: 'd_won' }, { race: (at) => { at.deals.find((d) => d.id === 'd_won').arr = '10000.1'; } });
    assert.equal(sameArr.status, 201, 'the same ARR written differently is the same');
});

test('RUN, the endpoint: who reads which claims (Q4 A) — an Admin and a Manager every claim of the org; a Sales Rep hers by id, one filed before rep_id by her name; every other role none, asking nothing — a claim naming her too', async () => {
    const claims = [claim('k1'), claim('k2', { repId: null, repName: ' karen REP ' }), claim('r1', { repId: 'usr_rita', repName: 'Karen Rep' }), claim('r2', { repId: null, repName: 'Rita Rep' }),
        claim('dan', { repId: 'usr_dan', repName: 'Dan Dispatch' }), claim('b1', { orgId: 'org_b', repId: 'usr_karen' })];
    const ids = (r) => r.body.spiffClaims.map((c) => c.id).sort();
    for (const [role, user] of [['Admin', 'ada'], ['Manager', 'max']]) assert.deepEqual(ids(await ask('GET', null, { role, user, claims })), ['dan', 'k1', 'k2', 'r1', 'r2'], role);
    assert.deepEqual(ids(await ask('GET', null, { claims })), ['k1', 'k2'], "REGRESSION: a Sales Rep reads another member's pay — by a claim on her deal, or one of her name");
    assert.deepEqual(ids(await ask('GET', null, { user: 'rita', claims })), ['r1', 'r2']);
    assert.deepEqual(ids(await ask('GET', null, { user: 'stranger', claims })), [], 'no row here: none');
    for (const role of ['Dispatcher', 'Technician', 'ReadOnly', 'Nonsense']) {
        const r = await ask('GET', null, { role, user: 'dan', claims });
        assert.deepEqual([r.status, r.body, r.ops.length], [200, { spiffClaims: [] }, 0], `${role}: none, and nothing asked`);
    }
});

test("RUN, the endpoint: a manager's move — forward only, from the status the screen saw, held in the write; the time and the approver the server's; the claim as stored handed back", async () => {
    const pending = claim('c1');
    const ok = await save({ id: 'c1', status: 'approved', fromStatus: 'pending', approvedBy: 'Faked', approvedAt: '2020-01-01' }, { role: 'Manager', user: 'max', claims: [pending] });
    assert.equal(ok.status, 200);
    const c = stored(ok, 'c1');
    assert.deepEqual([c.status, c.approvedBy, c.approvedAt instanceof Date, c.paidAt], ['approved', 'Max Manager', true, null], 'REGRESSION: the body named its own approver or time');
    assert.equal(ok.body.spiffClaim.status, 'approved');
    assert.equal(c.amount, '500.00', 'nothing else written');
    const rejected = await save({ id: 'c1', status: 'rejected', fromStatus: 'pending' }, { role: 'Admin', user: 'ada', claims: [pending] });
    assert.deepEqual([rejected.status, stored(rejected, 'c1').status, stored(rejected, 'c1').approvedBy], [200, 'rejected', 'Ada Admin']);
    const paid = await save({ id: 'c1', status: 'paid', fromStatus: 'approved' }, { role: 'Admin', user: 'ada', claims: [claim('c1', { status: 'approved', approvedBy: 'Max Manager' })] });
    assert.deepEqual([paid.status, stored(paid, 'c1').status, stored(paid, 'c1').paidAt instanceof Date, stored(paid, 'c1').approvedBy], [200, 'paid', true, 'Max Manager'], 'paid keeps who approved it');
    const blank = await save({ id: 'c1', status: 'approved', fromStatus: 'pending' }, { role: 'Admin', user: 'ada', claims: [claim('c1', { status: '' })] });
    assert.equal(blank.status, 200, 'a blank status is pending');
    for (const [from, to] of [['pending', 'paid'], ['approved', 'rejected'], ['rejected', 'approved'], ['paid', 'approved'], ['approved', 'pending']]) {
        const r = await save({ id: 'c1', status: to, fromStatus: from }, { role: 'Admin', user: 'ada', claims: [claim('c1', { status: from })] });
        assert.deepEqual([r.status, r.body.code, r.writes], [409, 'move', []], `REGRESSION: ${from} -> ${to}`);
    }
    const seen = await save({ id: 'c1', status: 'approved', fromStatus: 'pending' }, { role: 'Admin', user: 'ada', claims: [claim('c1', { status: 'rejected' })] });
    assert.deepEqual([seen.status, seen.body.error, seen.writes], [409, 'This claim is rejected now — it changed since it was loaded. Nothing was saved; reload to see it.', []]);
    const raced = await save({ id: 'c1', status: 'approved', fromStatus: 'pending' }, { role: 'Admin', user: 'ada', claims: [pending], beforeUpdate: (at) => { at.claims[0].status = 'rejected'; } });
    assert.deepEqual([raced.status, raced.writes], [409, []], 'REGRESSION: a claim rejected meanwhile approved over it — the status as read is in the write');
    assert.match(raced.body.error, /^This claim is rejected now/);
    const twice = await save({ id: 'c1', status: 'paid' }, { role: 'Admin', user: 'ada', claims: [claim('c1', { status: 'approved' })], beforeUpdate: (at) => { at.claims[0].status = 'paid'; } });
    assert.deepEqual([twice.status, twice.writes], [409, []], 'a second press after the first landed, with no fromStatus too');
    const status = await save({ id: 'c1', status: 'done' }, { role: 'Admin', user: 'ada', claims: [pending] });
    assert.deepEqual([status.status, status.body.field], [400, 'status']);
    const gone = await save({ id: 'c_b', status: 'approved' }, { role: 'Admin', user: 'ada', claims: [claim('c_b', { orgId: 'org_b' })] });
    assert.deepEqual([gone.status, gone.writes], [404, []], "another org's claim");
    const deleted = await save({ id: 'c1', status: 'approved' }, { role: 'Admin', user: 'ada', claims: [pending], beforeUpdate: (at) => { at.claims.length = 0; } });
    assert.equal(deleted.status, 404, 'deleted meanwhile');
});

test("RUN, the endpoint: what is fixed once filed — a deal, SPIFF, member or figure named anew is refused in words; sent back as stored it is no change; the note is the save's", async () => {
    const pending = claim('c1');
    for (const [k, v] of [['amount', 1], ['spiffId', 'sp_mult'], ['opportunityId', 'd_rita'], ['repId', 'usr_rita'], ['repName', 'Rita Rep'], ['multiplier', 2], ['dealArr', 5], ['spiffName', 'X'], ['claimedAt', '2020-01-01T00:00:00Z']]) {
        const r = await save({ id: 'c1', [k]: v, note: 'n' }, { role: 'Admin', user: 'ada', claims: [pending] });
        assert.deepEqual([r.status, r.body.field, r.writes], [400, k, []], `REGRESSION: ${k} changed after filing`);
    }
    const whole = await save({ ...pending, claimedAt: pending.claimedAt.toISOString(), amount: 500, note: 'kept', status: 'pending' }, { role: 'Admin', user: 'ada', claims: [pending] });
    assert.deepEqual([whole.status, stored(whole, 'c1').note, stored(whole, 'c1').status], [200, 'kept', 'pending'], 'an old tab sending the claim back whole names nothing anew');
    const cleared = await save({ id: 'c1', note: '' }, { role: 'Admin', user: 'ada', claims: [claim('c1', { note: 'was' })] });
    assert.deepEqual([cleared.status, stored(cleared, 'c1').note], [200, null]);
    const nothing = await save({ id: 'c1', status: 'pending' }, { role: 'Admin', user: 'ada', claims: [pending] });
    assert.deepEqual([nothing.status, nothing.body.error, nothing.writes], [400, 'Nothing to save on this claim.', []]);
    const blankStored = await save({ id: 'c1', status: 'approved' }, { role: 'Admin', user: 'ada', claims: [claim('c1', { spiffId: '  ', repName: '  ' })] });
    assert.equal(blankStored.status, 200, 'a claim stored with blanks is still approved (it was a 500)');
});

test("RUN, the endpoint: a Sales Rep edits only her own claim's note, while pending — by id, one filed before rep_id by her name; never another's, never a status but pending", async () => {
    const note = await save({ id: 'c1', note: 'more detail' }, { claims: [claim('c1')] });
    assert.deepEqual([note.status, stored(note, 'c1').note], [200, 'more detail']);
    const legacy = await save({ id: 'c1', note: 'n' }, { claims: [claim('c1', { repId: null, repName: 'karen rep' })] });
    assert.equal(legacy.status, 200, 'one filed before rep_id, by her name');
    for (const c of [claim('c1', { repId: 'usr_rita', repName: 'Karen Rep' }), claim('c1', { repId: null, repName: 'Rita Rep' })]) {
        const r = await save({ id: 'c1', note: 'n' }, { claims: [c] });
        assert.deepEqual([r.status, r.body.error, r.writes], [403, 'You can only edit your own claims.', []], `REGRESSION: ${c.repId || c.repName}'s claim edited`);
    }
    const approved = await save({ id: 'c1', note: 'n' }, { claims: [claim('c1', { status: 'approved' })] });
    assert.deepEqual([approved.status, approved.body.error], [403, 'A claim can only be edited while it is pending.']);
    for (const status of ['approved', 'rejected', 'paid']) assert.equal((await save({ id: 'c1', status }, { claims: [claim('c1')] })).status, 403, status);
    const raced = await save({ id: 'c1', note: 'n' }, { claims: [claim('c1')], beforeUpdate: (at) => { at.claims[0].status = 'approved'; } });
    assert.deepEqual([raced.status, raced.body.error, raced.writes], [403, 'A claim can only be edited while it is pending.', []], 'approved meanwhile: the write as read touched nothing');
    const moved = await save({ id: 'c1', note: 'n' }, { claims: [claim('c1')], beforeUpdate: (at) => { at.claims[0].repId = 'usr_rita'; } });
    assert.deepEqual([moved.status, moved.body.error, moved.writes], [403, 'You can only edit your own claims.', []]);
    // M6: a claim with no id at the check, given another member's id (the backfill) before the write — held to rep_id null and
    // the name as read, it touches nothing, and is decided by its id.
    const filled = await save({ id: 'c1', note: 'n' }, { claims: [claim('c1', { repId: null, repName: 'Karen Rep' })], beforeUpdate: (at) => { at.claims[0].repId = 'usr_kate'; } });
    assert.deepEqual([filled.status, filled.body.error, filled.writes], [403, 'You can only edit your own claims.', []], "REGRESSION: a namesake's claim edited — the write held to the name alone");
    const mineNow = await save({ id: 'c1', note: 'n' }, { claims: [claim('c1', { repId: null, repName: 'Karen Rep' })], beforeUpdate: (at) => { at.claims[0].repId = 'usr_karen'; } });
    assert.deepEqual([mineNow.status, mineNow.writes], [409, []], 'given her own id: the write as read still misses, said as changed');
    for (const role of ['Dispatcher', 'Technician']) {
        const r = await save({ id: 'c1', note: 'n' }, { role, user: 'dan', claims: [claim('c1', { repId: 'usr_dan' })] });
        assert.notEqual(r.status, 200, `${role}: no claim is theirs to edit`);
    }
});

test('this file is graded by the harness (§0.367)', () => {
    const suites = readFileSync(new URL('../scripts/mutate-import.mjs', import.meta.url), 'utf8').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/spiff-claims.test.mjs'), 'SUITES runs this file');
});
