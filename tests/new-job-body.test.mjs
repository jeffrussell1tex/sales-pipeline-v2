// tests/new-job-body.test.mjs
//
// New Job as one request (state §0.444; src/utils/newJobBody.js): the form as the one body its Save sends, and what is said
// of a press an earlier one had already landed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newJobBody, notSavedWords, standsForDeal } from '../src/utils/newJobBody.js';

const FORM = { customer: 'Bolt Cafe', customerId: '', accountId: '', title: ' Fix boiler ', trade: '', jobType: '', address: '', city: '', state: '', zip: '',
    window: '', priority: 'normal', crewSize: 1, durationHrs: 2, minLicense: '', opportunityId: '', opportunityCopied: false, needSkills: [], equipCategories: [],
    requiredVehicleType: '', servicePlanId: '', planDueDate: '', forDeal: '' };
const customers = [{ id: 'dc_1', name: 'Acme', customerNumber: 'CUST-0001', accountId: 'acc_1' }, { id: 'dc_2', name: 'Solo', customerNumber: 'CUST-0002', accountId: null },
    { id: 'dc_3', name: 'Twin', customerNumber: 'CUST-0003' }, { id: 'dc_4', name: 'twin', customerNumber: 'CUST-0004' }];
const accounts = [{ id: 'acc_1', name: 'Acme' }, { id: 'acc_2', name: 'Delta Foods, Inc.' }];
const known = { customers, accounts, jobId: 'djob_1' };
const bodyOf = (over) => { const r = newJobBody({ ...FORM, ...over }, known); assert.equal(r.error, undefined); return r.body; };
const whoOf = (over) => { const { customerId, accountId, newCustomer } = bodyOf(over); return { customerId, accountId, newCustomer }; };

test('the whole form is one body, under the id its form keeps', () => {
    assert.deepEqual(bodyOf({ trade: 'hvac', jobType: 'repair', address: ' 1 Main St ', city: ' Austin ', state: 'TX', zip: '', window: '2026-09-15', priority: 'high', crewSize: '2', durationHrs: '1.5',
        minLicense: 'Master', opportunityId: 'opp_1', needSkills: ['s1'], equipCategories: ['Lift'], requiredVehicleType: 'van', servicePlanId: 'p1', planDueDate: '2026-09-14' }), {
        id: 'djob_1', newCustomer: { name: 'Bolt Cafe' }, newLocation: { address: '1 Main St', city: 'Austin', state: 'TX', zip: null },
        title: 'Fix boiler', trade: 'hvac', jobType: 'repair', priority: 'high', status: 'unscheduled', durationMinutes: 90, crewSize: 2, minLicense: 'Master',
        needSkills: ['s1'], scheduledDate: '2026-09-15', opportunityId: 'opp_1', equipmentIds: ['Lift'], requiredVehicleType: 'van', servicePlanId: 'p1', planDueDate: '2026-09-14',
    });
    const plain = bodyOf({});
    assert.ok(!('newLocation' in plain) && !('locationId' in plain), 'no address typed, none named');
    assert.equal(plain.minLicense, null); assert.equal(plain.durationMinutes, 120);
    assert.equal(bodyOf({ durationHrs: '' }).durationMinutes, 120);
});

test('the customer is exactly one of a customer picked and a new one', () => {
    const one = (customerId, accountId, newCustomer) => ({ customerId, accountId, newCustomer });
    assert.deepEqual(whoOf({ customer: 'Acme', customerId: 'dc_1', accountId: 'acc_1' }), one('dc_1', 'acc_1', undefined), 'picked');
    assert.deepEqual(whoOf({ customer: 'Solo', customerId: 'dc_2' }), one('dc_2', null, undefined));
    assert.deepEqual(whoOf({ customer: 'Delta Foods, Inc.', accountId: 'acc_2' }), one(undefined, undefined, { name: 'Delta Foods, Inc.', accountId: 'acc_2' }), 'an account picked, by its id');
    assert.deepEqual(whoOf({ customer: ' acme ' }), one('dc_1', 'acc_1', undefined), 'a name typed in full is the customer of it');
    assert.deepEqual(whoOf({ customer: 'delta foods inc' }), one(undefined, undefined, { name: 'Delta Foods, Inc.' }), 'an account’s name typed: the server finds the account, over its whole lists');
    assert.deepEqual(whoOf({}), one(undefined, undefined, { name: 'Bolt Cafe' }));
});

test('a won deal’s customer is the server’s to find while the deal’s own name stands', () => {
    const deal = { customer: 'Twin', opportunityId: 'opp_1', forDeal: 'opp_1' };
    assert.deepEqual(whoOf(deal).newCustomer, { name: 'Twin', forDeal: true }, 'never this screen’s reading of the name — two customers have it');
    assert.equal(standsForDeal({ ...FORM, ...deal }), true);
    assert.deepEqual(whoOf({ ...deal, customerId: 'dc_2' }), { customerId: 'dc_2', accountId: null, newCustomer: undefined }, 'a pick ends it');
    assert.deepEqual(whoOf({ ...deal, accountId: 'acc_2' }).newCustomer, { name: 'Twin', accountId: 'acc_2' });
    for (const over of [{ opportunityId: 'opp_2' }, { opportunityId: '' }, { forDeal: '' }]) {
        assert.equal(standsForDeal({ ...FORM, ...deal, ...over }), false);
        assert.match(newJobBody({ ...FORM, ...deal, ...over }, known).error, /^More than one dispatch customer is named “Twin”/, 'then it is a typed name');
    }
    assert.equal(standsForDeal({ ...FORM }), false, 'no deal at all');
});

test('a form that cannot be sent says why', () => {
    const why = (over) => newJobBody({ ...FORM, ...over }, known);
    assert.deepEqual(why({ customer: '  ' }), { error: 'Customer is required.' });
    assert.deepEqual(why({ title: ' ' }), { error: 'Job title is required.' });
    assert.deepEqual(why({ address: '1 Main St' }), { error: 'City is required when a job address is entered.' });
    assert.deepEqual(why({ customer: 'TWIN' }), { error: 'More than one dispatch customer is named “TWIN” — “Twin” (CUST-0003), “twin” (CUST-0004). Pick the one you mean from the list — each row names its number and account.' });
});

test('an address with no street, a duration at or below none and a crew of nobody are refused in words, never dropped or stored (state §0.445)', () => {
    const why = (over) => newJobBody({ ...FORM, ...over }, known);
    for (const over of [{ city: 'Austin' }, { state: 'TX' }, { zip: ' 78701 ' }]) {
        assert.deepEqual(why(over), { error: 'Street address is required when a city, state or ZIP is entered.' }, `REGRESSION: dropped unsaid — ${JSON.stringify(over)}`);
    }
    assert.equal(why({ city: ' ', state: '', zip: null }).error, undefined);
    for (const durationHrs of ['0', '-1', 0, -2, '0.001']) assert.deepEqual(why({ durationHrs }), { error: 'Duration must be more than 0.' }, String(durationHrs));
    for (const crewSize of ['0', '-2', 0]) assert.deepEqual(why({ crewSize }), { error: 'Crew size must be 1 or more.' }, String(crewSize));
    const blank = bodyOf({ durationHrs: '', crewSize: '' });
    assert.deepEqual([blank.durationMinutes, blank.crewSize], [120, 1], 'blank: as it always was');
});

// ── what an earlier press's job does not hold ────────────────────────────────
const sent = bodyOf({ address: '1 Main St', city: 'Austin', zip: '78701', opportunityId: 'opp_1' });
const { newCustomer: _made, newLocation: _at, ...rest } = sent;
const stored = { ...rest, customerId: 'dcust_9', locationId: 'dloc_9', trade: '', jobType: '', accountId: 'acc_9', jobNumber: 'JOB-0009' };
const customer = { id: 'dcust_9', name: 'Bolt Cafe', accountId: null };
const location = { id: 'dloc_9', address: '1 Main St', city: 'Austin', state: null, zip: '78701' };
const said = (over = {}, s = {}) => notSavedWords({ ...sent, ...over }, { ...stored, ...s }, customer, location);
const notSaved = (names) => `The job was already created by an earlier press. Not saved: ${names} — open it to change them.`;

test('a job that stands as sent is said nothing of', () => {
    assert.equal(said(), '');
    assert.equal(notSavedWords({ ...sent, newLocation: undefined }, { ...stored, locationId: null }, customer, null), '', 'no address either side');
});

test('what was corrected after the press that landed is named, by the form’s names, each once', () => {
    assert.equal(said({ title: 'Fix the boiler', priority: 'high' }), notSaved('title, priority'));
    assert.equal(said({ newCustomer: { name: 'Bolt Café' } }), notSaved('customer'));
    assert.equal(said({ newLocation: { ...sent.newLocation, city: 'Waco' } }), notSaved('job address'));
    assert.equal(said({ newLocation: undefined }), notSaved('job address'), 'an address taken off the form');
    assert.equal(said({}, { locationId: null }), notSaved('job address'));
    assert.equal(said({ servicePlanId: 'p1', planDueDate: '2026-09-14' }), notSaved('plan visit'));
    assert.equal(said({ trade: 'hvac', jobType: 'x', durationMinutes: 60, crewSize: 2, scheduledDate: '2026-09-15', minLicense: 'Master', needSkills: ['s'], requiredVehicleType: 'van', equipmentIds: ['Lift'], opportunityId: 'opp_2' }),
        notSaved('job category, job type, duration, crew size, scheduled date, min license, required skills, required vehicle, required equipment, linked opportunity'));
});

test('the same place written otherwise, or the customer’s own address with the ZIP the form left out, holds what was typed; a ZIP it lacks is named (state §0.445)', () => {
    const at = (typed, held) => notSavedWords({ ...sent, newLocation: typed }, stored, customer, { id: 'dloc_9', ...held });
    assert.equal(at({ address: '1  main st', city: 'AUSTIN', state: null, zip: null }, { address: '1 Main St', city: 'Austin', state: 'TX', zip: '78701' }), '', 'REGRESSION: "not saved: job address" over the very address');
    assert.equal(at({ address: '1 Main St', city: 'Austin', state: null, zip: '78701' }, { address: '1 Main St', city: 'Austin', state: 'TX', zip: null }), notSaved('job address'), 'a ZIP typed that it does not hold');
    assert.equal(at({ address: '1 Main St', city: 'Austin', state: null, zip: '78702' }, { address: '1 Main St', city: 'Austin', state: 'TX', zip: '78701' }), notSaved('job address'));
});

test('the customer is judged by what was sent of them', () => {
    const { newCustomer: _n, ...noOne } = sent;
    const words = (who, c = customer, s = {}) => notSavedWords({ ...noOne, ...who }, { ...stored, ...s }, c, location);
    assert.equal(words({ customerId: 'dcust_9', accountId: 'acc_other' }), '', 'the account a job copies is not the dispatcher’s own');
    assert.equal(words({ customerId: 'dc_1' }), notSaved('customer'));
    assert.equal(words({ newCustomer: { name: 'Delta', accountId: 'acc_2' } }, { ...customer, accountId: 'acc_2' }), '', 'an account’s customer, whatever its name');
    assert.equal(words({ newCustomer: { name: 'Bolt Cafe', accountId: 'acc_2' } }), notSaved('customer'));
    assert.equal(words({ newCustomer: { name: 'Bolt Cafe Ltd', forDeal: true } }), '', 'the server named the deal’s customer');
    assert.equal(words({ newCustomer: { name: 'Bolt Cafe Ltd', forDeal: true } }, customer, { opportunityId: null }), notSaved('customer, linked opportunity'));
    assert.equal(words({ newCustomer: { name: 'Other' } }, null), '', 'a customer that was not read is not said to differ');
    const { opportunityId: _o, ...leftOff } = sent;
    assert.equal(notSavedWords(leftOff, stored, customer, location), '', 'a link the server refused, left off the body, is not named');
});

test('a job another member has moved on since is said to be shown as stored', () => {
    assert.equal(said({}, { status: 'scheduled' }), 'The job was already created by an earlier press — shown as stored.');
    assert.equal(said({ title: 'New' }, { status: 'scheduled' }), notSaved('title'));
});
