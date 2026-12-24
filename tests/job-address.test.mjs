// tests/job-address.test.mjs — a job's address (state §0.445; src/utils/jobAddress.js): when two are one place, which of the
// customer's own a typed one is, and the one address a job shows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ADDRESS, addressOf, sameAddress, sameText, placeIn, placeShown, shownAddress } from '../src/utils/jobAddress.js';

const at = (address, city, state = '', zip = '', more = {}) => ({ address, city, state, zip, ...more });
const NONE = at('', '');

test('the four of a row: trimmed, none is empty, nothing else of the row', () => {
    assert.deepEqual([...ADDRESS], ['address', 'city', 'state', 'zip']);
    assert.deepEqual(addressOf({ id: 'l1', address: ' 1 Main St ', city: 'Austin', state: null, gateCode: '9' }), at('1 Main St', 'Austin'));
    for (const none of [null, undefined, {}]) assert.deepEqual(addressOf(none), NONE);
});

test('one place, however it is written: case and spaces aside, a state or a ZIP not given on either side; another street, city, state or ZIP is another place', () => {
    const a = at('1 Main St', 'Austin', 'TX', '78701');
    for (const b of [a, at(' 1  main st', 'AUSTIN ', 'tx', '78701'), at('1 Main St', 'Austin'), at('1 Main St', 'Austin', null, '78701')]) {
        assert.ok(sameAddress(a, b) && sameAddress(b, a), JSON.stringify(b));
    }
    for (const b of [at('11 Main St', 'Austin', 'TX', '78701'), at('1 Main St', 'Waco', 'TX', '78701'), at('1 Main St', 'Austin', 'OK', '78701'), at('1 Main St', 'Austin', 'TX', '78702'), null, at('1 Main St', '')]) {
        assert.ok(!sameAddress(a, b) && !sameAddress(b, a), JSON.stringify(b));
    }
    assert.ok(sameText(a, { ...a, id: 'l1', address: '1 Main St ' }) && sameText(null, NONE));
    assert.ok(!sameText(a, at('1 main St', 'Austin', 'TX', '78701')) && !sameText(a, at('1 Main St', 'Austin', 'TX')), 'letter for letter');
});

test('the typed address is the customer’s own only where that one holds every state and ZIP typed', () => {
    const onFile = at('1 Main St', 'Austin', '', '', { id: 'l1' });
    assert.equal(placeIn(at('1 main st', 'austin'), [onFile]), onFile);
    assert.equal(placeIn(at('1 Main St', 'Austin', '', '78701'), [onFile]), null, 'REGRESSION: a ZIP typed over an address on file without one, dropped unsaid');
    assert.equal(placeIn(at('1 Main St', 'Austin', 'TX'), [onFile]), null);
    const whole = { ...onFile, state: 'TX', zip: '78701' };
    assert.equal(placeIn(at('1 Main St', 'Austin'), [whole]), whole, 'a blank typed takes what is on file');
    assert.equal(placeIn(at('1 Main St', 'Waco'), [whole]), null);
    assert.equal(placeIn(NONE, [{ id: 'l9' }]), null, 'no address typed is no place, whatever a row lacks');
    for (const none of [null, undefined, []]) assert.equal(placeIn(whole, none), null);
});

test('of several, the one as written; then the default; then the oldest; then by id — whatever order they come in', () => {
    const typed = at('1 Main St', 'Austin');
    const p = (id, more) => at('1 main st', 'Austin', '', '', { id, ...more });
    const old = p('l_b', { createdAt: '2026-01-02T00:00:00Z' }), older = p('l_c', { createdAt: new Date('2026-01-01T00:00:00Z') });
    const usual = p('l_d', { isDefault: true, createdAt: '2026-05-01T00:00:00Z' }), written = p('l_e', { address: '1 Main St', createdAt: '2026-06-01T00:00:00Z' });
    const undated = p('l_a');
    const twin = p('l_z', { createdAt: '2026-01-01T00:00:00Z' });
    const picks = (places) => { const a = placeIn(typed, places), b = placeIn(typed, [...places].reverse()); assert.equal(a, b, 'the order they come in decides nothing'); return a.id; };
    assert.equal(picks([undated, old, older, usual, written]), 'l_e');
    assert.equal(picks([undated, old, older, usual]), 'l_d');
    assert.equal(picks([undated, old, older]), 'l_c');
    assert.equal(picks([twin, older, undated]), 'l_c');
    assert.equal(picks([undated, p('l_0', { createdAt: 'never' })]), 'l_0');
});

test('a job shows one address whole: its own, its customer’s service address, then their billing one — never the street of one beside the city of another', () => {
    const customer = { id: 'c1', serviceAddress: '5 Dock Rd', serviceCity: '', serviceState: '', serviceZip: '', billingAddress: '9 Bank St', billingCity: 'Dallas', billingState: 'TX', billingZip: '75001' };
    const own = at('1 Main St', 'Austin', 'TX', '78701', { id: 'l1', customerId: 'c1', gateCode: '9' });
    assert.deepEqual(placeShown(own, customer), at('1 Main St', 'Austin', 'TX', '78701'));
    assert.deepEqual(placeShown(null, customer), at('5 Dock Rd', ''), 'REGRESSION: the service street with the billing city');
    assert.deepEqual(placeShown(null, { ...customer, serviceAddress: null }), at('9 Bank St', 'Dallas', 'TX', '75001'));
    assert.deepEqual(placeShown({ ...own, address: ' ' }, customer), at('5 Dock Rd', ''), 'its own with no street');
    // No street anywhere: a city alone, as the status page shows today.
    assert.deepEqual(placeShown(null, { id: 'c1', billingCity: 'Dallas', billingState: 'TX' }), at('', 'Dallas', 'TX'));
    assert.deepEqual(placeShown({ customerId: 'c1', city: 'Austin' }, { id: 'c1', billingCity: 'Dallas' }), at('', 'Austin'));
    for (const c of [{ id: 'c1' }, null, undefined]) assert.deepEqual(placeShown(null, c), NONE);
});

test('an address of another customer is passed over: a job moved to another customer can name the first one’s, and the status page is public', () => {
    const theirs = at('1 Main St', 'Austin', 'TX', '78701', { id: 'l1', customerId: 'c2' });
    assert.deepEqual(placeShown(theirs, { id: 'c1', serviceAddress: '5 Dock Rd', serviceCity: 'Waco' }), at('5 Dock Rd', 'Waco'), 'REGRESSION: another customer’s address shown');
    for (const c of [{ id: 'c1' }, {}, null]) assert.deepEqual(placeShown(theirs, c), NONE);
    assert.deepEqual(placeShown(at('1 Main St', 'Austin'), {}), NONE, 'neither names a customer: nobody’s');
});

test('as one line: street, city; what is missing leaves no comma', () => {
    const c = { id: 'c1' };
    assert.equal(shownAddress(at('1 Main St', 'Austin', 'TX', '78701', { customerId: 'c1' }), c), '1 Main St, Austin');
    assert.equal(shownAddress(null, { ...c, billingAddress: '9 Bank St' }), '9 Bank St');
    assert.equal(shownAddress(null, { ...c, billingCity: 'Dallas' }), 'Dallas');
    assert.equal(shownAddress(null, c), '');
    assert.equal(shownAddress(null, null), '');
});
