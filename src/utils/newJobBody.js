// src/utils/newJobBody.js — New Job as one request (state §0.444; the batch plan's step 101). It was three: the customer, the
// address, then the job — a job refused after the first two left a customer and an address no job uses. Now the form is one
// body, stored whole or not at all, and the server decides who a new customer is, over the org's whole lists. Pure.
import { customerForText, typedCustomerRefusal } from './dispatchCustomer.js';
import { sameJobValue, DURATION_WORDS, CREW_WORDS } from './jobChanges.js';
import { placeIn } from './jobAddress.js';
import { alreadySaid } from './refusalWords.js';

const textOf = (v) => String(v ?? '').trim();

/** Whether the form's customer is still the won deal's own, as the deal was opened: `form.forDeal` holds that deal's id. A
 * record picked, or another deal chosen, ends it; a keystroke in Customer clears it (the form's own handler). */
export const standsForDeal = (form) => !!form?.forDeal && form.forDeal === form.opportunityId && !form.customerId && !form.accountId;

/**
 * New Job's form as the one body its Save sends, or why it cannot be sent: { body } | { error }.
 * The customer is exactly one of `customerId` — picked, or read by its name on this screen — and `newCustomer`
 * ({ name, accountId? , forDeal? }): a CRM account picked goes by its id; a typed name by its name alone, and a won deal's by
 * `forDeal`, which the server reads. An address goes as `newLocation`, when one was typed.
 * @param {object} form  the New Job form (DispatchTab.jsx EMPTY_JOB, with `forDeal`)
 * @param {{ customers: Array, accounts: Array, jobId: string }} known  the lists the screen holds, and the id this form keeps
 */
export function newJobBody(form, { customers, accounts, jobId } = {}) {
    const name = textOf(form.customer), title = textOf(form.title), address = textOf(form.address), city = textOf(form.city);
    if (!name) return { error: 'Customer is required.' };
    if (!title) return { error: 'Job title is required.' };
    if (address && !city) return { error: 'City is required when a job address is entered.' };
    if (!address && (city || textOf(form.state) || textOf(form.zip))) return { error: 'Street address is required when a city, state or ZIP is entered.' };   // it was dropped unsaid
    if (Math.round(parseFloat(form.durationHrs) * 60) < 1) return { error: DURATION_WORDS };   // blank: the two hours it always was
    if (parseFloat(form.crewSize) < 1) return { error: CREW_WORDS };

    let who;
    if (form.customerId) who = { customerId: form.customerId, accountId: form.accountId || null };
    else if (form.accountId) who = { newCustomer: { name, accountId: form.accountId } };
    else if (standsForDeal(form)) who = { newCustomer: { name, forDeal: true } };
    else {
        const typed = customerForText(name, customers, accounts);
        if (typed.refusal) return { error: typedCustomerRefusal(typed) };
        if (typed.customer) who = { customerId: typed.customer.id, accountId: typed.customer.accountId || null };
        else who = { newCustomer: { name: typed.account?.name || name } };   // a CRM account's name, in its own spelling
    }
    return {
        body: {
            id: jobId,
            ...who,
            ...(address ? { newLocation: { address, city, state: textOf(form.state) || null, zip: textOf(form.zip) || null } } : {}),
            title,
            trade:           form.trade   || null,
            jobType:         form.jobType || null,
            priority:        form.priority,
            status:          'unscheduled',
            durationMinutes: Math.round((parseFloat(form.durationHrs) || 2) * 60),
            crewSize:        parseInt(form.crewSize, 10) || 1,
            minLicense:      form.minLicense || null,
            needSkills:      form.needSkills || [],
            scheduledDate:   form.window || null,
            opportunityId:   form.opportunityId || null,
            equipmentIds:    form.equipCategories || [],
            requiredVehicleType: form.requiredVehicleType || null,
            servicePlanId:   form.servicePlanId || null,
            planDueDate:     form.planDueDate   || null,
        },
    };
}

// What New Job's form calls each part of the body, in the form's order. The account a job copies from its customer and the
// status it starts in are not the dispatcher's own.
const CALLED = [
    ['title', 'title'], ['trade', 'job category'], ['jobType', 'job type'], ['priority', 'priority'], ['durationMinutes', 'duration'],
    ['crewSize', 'crew size'], ['scheduledDate', 'scheduled date'], ['minLicense', 'min license'], ['needSkills', 'required skills'],
    ['requiredVehicleType', 'required vehicle'], ['equipmentIds', 'required equipment'], ['opportunityId', 'linked opportunity'],
    ['servicePlanId', 'plan visit'], ['planDueDate', 'plan visit'],
];

const otherCustomer = (body, job, customer) => {
    if (body.customerId) return body.customerId !== job.customerId;
    const made = body.newCustomer;
    // A won deal's customer is the server's own finding, whatever its name; one that could not be read is not judged.
    if (!made || !customer || (made.forDeal && body.opportunityId && body.opportunityId === job.opportunityId)) return false;
    return made.accountId ? made.accountId !== customer.accountId : textOf(made.name) !== textOf(customer.name);
};
const otherAddress = (body, job, location) => {
    if (!body.newLocation || !job.locationId) return !!body.newLocation !== !!job.locationId;
    return !!location && !placeIn(body.newLocation, [location]);   // the customer's own address, the same place, holds it (state §0.445)
};

/**
 * What to say of a press answered with the job an earlier press of the same form made: the parts of this body that job does
 * not hold, by the form's names for them — or '' when the job stands as sent. Nothing of it was saved.
 * @param {object} body            the body as sent (newJobBody's; a link the server refused left off)
 * @param {object} storedJob       the 409 `idInUse`'s `job`, with the `customer` and `location` beside it
 * @param {Array<object>} earlier   the bodies the presses before it sent under this id, whose answers proved nothing
 */
export function notSavedWords(body, storedJob, storedCustomer, storedLocation, earlier = []) {
    // A part the job holds otherwise was not saved where this form changed it: no press before sent it so, or one sent it as
    // the job holds it. Else the press that made the job sent it so, and another member — or the server — has changed it since.
    let differs = false;
    const lost = (other, alike) => {
        if (!other(body)) return false;
        differs = true;
        return !earlier.some(alike) || earlier.some((e) => !other(e));
    };
    const same = (...keys) => (e) => JSON.stringify(keys.map((k) => e[k])) === JSON.stringify(keys.map((k) => body[k]));
    const names = [
        ...(lost((b) => otherCustomer(b, storedJob, storedCustomer), same('customerId', 'newCustomer')) ? ['customer'] : []),
        ...CALLED.filter(([k]) => k in body && lost((b) => !sameJobValue(k, b[k], storedJob[k]), (e) => sameJobValue(k, e[k], body[k]))).map(([, name]) => name),
        ...(lost((b) => otherAddress(b, storedJob, storedLocation), same('newLocation')) ? ['job address'] : []),
    ];
    if (names.length) return `The job was already created by an earlier press. Not saved: ${[...new Set(names)].join(', ')} — open it to change them.`;
    // Another member has moved it on since: said, as before, with nothing of this press lost.
    return !differs && sameJobValue('status', body.status, storedJob.status) ? '' : alreadySaid('The job', 'created');
}
