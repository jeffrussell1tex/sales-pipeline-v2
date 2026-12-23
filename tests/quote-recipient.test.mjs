// tests/quote-recipient.test.mjs
//
// A quote emailed with no billing email goes to the deal's primary contact, and only to one the caller may read (state
// §0.314; OPEN_ITEMS §4.6, "Left by §0.298" (c)). quote-email.mjs took the first name in the deal's contacts TEXT and
// mailed the first contact of that name over the WHOLE org's contacts (no order, no owner, no link): a rep's request
// mailed — and its answer and the audit row named — a contact their lists withhold, and a deal's link was never read.
//
// The rule (src/utils/quoteRecipient.js — RUN here): the deal's primary contact as the deal window's Quotes tab names it
// (dealEngagement.js dealCommittee — its contactIds first, then a name no id accounts for, the one contact of the whole
// name or none — the first person with a name), read over the org's LIVE contacts, so a name two contacts of the org
// share is no one's for every caller; then that person must be one the caller may read (the contacts GET's rule:
// 'all' every one; 'own' their own and the unassigned, by owner id; else none), with an address that reaches someone
// (orgIdentity.js emailOrNull). Else no recipient — never the next person, never a namesake — quote-email's one 422,
// the same words whatever the reason. A merged-away contact is no recipient (§0.210). The send is held in
// tests/integration/merged-away-cleanup.itest.mjs I5 and I6.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { billingContactRefused, contactsReadable, quoteRecipientOf } from '../src/utils/quoteRecipient.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const code = (src) => src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const count = (s, x) => s.split(x).length - 1;

const c = (id, firstName, lastName, extra = {}) => ({ id, firstName, lastName, email: `${id}@example.com`, ownerId: null, mergeArchived: false, ...extra });
const ME = 'usr_me', OTHER = 'usr_other';
// The org's contacts, and a caller's reading of them.
const as = (org, scope = 'all', callerId = ME) => (deal) => quoteRecipientOf(deal, org, contactsReadable(org, scope, callerId));

test('RUN: the contacts a caller may read — the contacts GET\'s rule', () => {
    const rows = [c('mine', 'M', 'Ine', { ownerId: ME }), c('theirs', 'T', 'Heirs', { ownerId: OTHER }), c('open', 'O', 'Pen')];
    assert.deepEqual(contactsReadable(rows, 'all', ME).map((r) => r.id), ['mine', 'theirs', 'open'], 'Admin, Manager, Dispatcher: every one');
    assert.deepEqual(contactsReadable(rows, 'own', ME).map((r) => r.id), ['mine', 'open'], 'a rep: their own and the unassigned');
    assert.deepEqual(contactsReadable(rows, 'own', null).map((r) => r.id), ['open'], 'a caller with no row reads the unassigned alone, as the GET');
    assert.deepEqual(contactsReadable(rows, 'none', ME), [], 'a Technician: none');
    assert.deepEqual(contactsReadable(rows, 'nonsense', ME), [], 'a scope not known: none');
    assert.deepEqual(contactsReadable(null, 'all', ME), []);
});

test('RUN: the primary contact by its link — the caller\'s to read, live, reachable — else no recipient, never the next', () => {
    const lee = c('lee', 'Lee', 'Ng'), ana = c('ana', 'Ana', null);
    const deal = { contactIds: ['lee', 'ana'], contacts: 'Lee Ng (Plant Manager), Ana (Buyer)' };
    assert.deepEqual(as([lee, ana])(deal), { email: 'lee@example.com', name: 'Lee Ng' }, 'the first by its link');
    assert.deepEqual(as([lee, ana])({ contactIds: ['ana'], contacts: 'Lee Ng (Plant Manager)' }), { email: 'ana@example.com', name: 'Ana' }, 'REGRESSION (§0.314): the link, never the first name of the text');
    // The first person another rep's: a rep's request mails none — not them, not the next, not a namesake.
    const theirs = { ...lee, ownerId: OTHER };
    assert.equal(as([theirs, ana], 'own')(deal), null, 'REGRESSION (§0.314): a withheld first contact was mailed, or the next one was');
    assert.equal(as([theirs, ana, c('lee2', 'Lee', 'Ng')], 'own')(deal), null, 'never a namesake of a withheld first contact');
    assert.deepEqual(as([theirs, ana], 'all')(deal), { email: 'lee@example.com', name: 'Lee Ng' }, 'an Admin reads them: the first person');
    // A first person with no name is not the primary contact (the Quotes tab's .find(p => p.name)): the first named.
    assert.deepEqual(as([c('n', null, null), c('b', 'Bob', 'Young')])({ contactIds: ['n', 'b'], contacts: 'Bob Young' }), { email: 'b@example.com', name: 'Bob Young' }, 'REGRESSION (§0.314 review): the person the screen never named');
    // A link to a contact deleted since, the text not lined up: the first named — as the screen.
    assert.deepEqual(as([c('b', 'Bob', 'Young')])({ contactIds: ['gone', 'b'], contacts: 'Bob Young' }), { email: 'b@example.com', name: 'Bob Young' });
    // Live only: a link still naming a merged-away contact is no recipient (§0.210), the survivor neither.
    assert.equal(as([c('old', 'Lee', 'Ng', { mergeArchived: true, mergedIntoId: 'lee' }), lee])({ contactIds: ['old'], contacts: 'Lee Ng' }), null, 'a merged-away first contact');
    // Reachable: an address that is no address, or a placeholder, is none.
    for (const email of [null, '', 'x@placeholder.local', 'y@no-email.invalid']) {
        assert.equal(as([{ ...lee, email }])({ contactIds: ['lee'] }), null, String(email));
    }
    // One held that the app cannot send to is said as that, of a contact the caller may read alone (state §0.430).
    assert.deepEqual(as([{ ...lee, email: 'not-an-email' }])({ contactIds: ['lee'] }), { refused: true, name: 'Lee Ng' });
    assert.equal(as([{ ...theirs, email: 'not-an-email' }], 'own')({ contactIds: ['lee'] }), null, 'REGRESSION: another rep\'s contact is told of');
    assert.equal(as([lee])({ contactIds: [], contacts: '' }), null, 'no people');
    assert.equal(as([lee])(null), null);
    assert.equal(quoteRecipientOf({ contactIds: ['lee'] }, [lee], null), null, 'nothing the caller may read');
    assert.equal(quoteRecipientOf({ contactIds: ['lee'] }, null, [lee]), null, 'no contacts of the org');
});

test('RUN: a deal saved before links — the one live contact of the whole name in the ORG, any case, the caller\'s to read; else none', () => {
    const deal = { contactIds: [], contacts: 'Lee Ng (Plant Manager), Ana (Buyer)' };
    assert.deepEqual(as([c('lee', 'Lee', 'Ng'), c('ana', 'Ana', null)])(deal), { email: 'lee@example.com', name: 'Lee Ng' });
    assert.deepEqual(as([c('lee', 'Lee', 'Ng')])({ contacts: 'lee ng' }), { email: 'lee@example.com', name: 'Lee Ng' }, 'any case');
    assert.equal(as([c('lee', 'Lee', 'Ng'), c('lee2', 'Lee', 'Ng')])(deal), null, 'REGRESSION (§0.314): two of the name — the first was mailed (no order)');
    // Two of the name in the org, one of them another rep's: none for the rep too (the §0.314 review) — never whichever
    // the rep happens to read.
    assert.equal(as([c('lee', 'Lee', 'Ng', { ownerId: OTHER }), c('lee2', 'Lee', 'Ng')], 'own')(deal), null, 'REGRESSION (§0.314 review): a rep mailed the one namesake they read');
    assert.equal(as([c('lee', 'Lee', 'Ng', { ownerId: OTHER })], 'own')(deal), null, 'the one of the name another rep\'s: none');
    assert.equal(as([c('ana', 'Ana', null)])(deal), null, 'none of the name: never the next person');
    assert.equal(as([c('kimGone', 'Kim', 'Old', { mergeArchived: true, mergedIntoId: 'ana' }), c('ana', 'Ana', null)])({ contacts: 'Kim Old (Engineer)' }), null, '§0.210: a name only a merged-away contact has is no recipient');
    assert.equal(as([c('lee', 'Lee', 'Ngo')])({ contacts: 'Lee Ng' }), null, 'a whole name, never a prefix');
});

test('quote-email.mjs finds the recipient by the rule, over the org\'s contacts and the caller\'s reading of them', () => {
    const s = code(read('netlify/functions/quote-email.mjs'));
    assert.equal(count(s, "import { billingRecipientOf, contactsReadable, quoteRecipientOf } from '../../src/utils/quoteRecipient.js';"), 1);
    for (const x of [
        '            const scope = crmReadScope(auth.userRole);',
        "            const callerId = scope === 'own' ? await getCallerId(userId, orgId) : null;",
        '            const orgContacts = await db.select().from(contacts).where(eq(contacts.orgId, orgId));',
        '            const to = quoteRecipientOf(opp, orgContacts, contactsReadable(orgContacts, scope, callerId));',
        '            if (to) { customerEmail = to.email; customerName = to.name; }',
    ]) assert.equal(count(s, x), 1, x);
    assert.ok(!s.includes("(opp.contacts || '').split(") && !s.includes('allContacts'), 'REGRESSION (§0.314): the old find by the text\'s first name over the whole org');
    assert.ok(s.includes("error: 'No customer email found. Add an email address to the deal’s primary contact, then send the quote again.',"), 'no recipient: the one 422, whatever the reason — advice true in every case');
});

test('a billing contact named anew that is no one address is refused in words; a name alone, none, and the one held are not (state §0.442)', () => {
    const said = 'The billing contact must hold one email address that reaches someone, like Pat Lee <pat@acme.com>, or a name alone.';
    assert.deepEqual(['a@b.co, c@d.co', 'Pat <pat@acme>', 'Pat pat@acme.com'].map((v) => billingContactRefused(v)), [said, said, said]);
    assert.deepEqual(['Pat Lee <pat@acme.com>', 'pat@acme.com', 'Pat Lee', '', null, undefined].map((v) => billingContactRefused(v, [])), [null, null, null, null, null, null]);
    assert.equal(billingContactRefused(' a@b.co, c@d.co ', [null, 'a@b.co, c@d.co']), null, 'held');
    assert.equal(billingContactRefused('a@b.co, c@d.co', ['a@b.co']), said);
});

test('the suites: this file is graded by the harness', () => {
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/quote-recipient.test.mjs'), 'SUITES runs this file');
});
