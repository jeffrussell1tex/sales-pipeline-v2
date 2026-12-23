// src/utils/importCells.js — what a cell of an imported file may hold, asked at Preview by its row in the file (state §0.420,
// guide §18b234). A cell longer than its column was sent: the row came back refused with no reason on the Results, an
// account's Vertical Market was cut without a word. An amount was read by parseFloat: "50,000" was saved as $50 and "$50,000"
// as $0, nothing said. Pure: tests/import-cells.test.mjs runs it.
import { COLUMN_MAX, charCount } from './columnFit.js';
import { addressesRefused } from './orgIdentity.js';

// Each import's cells that go to a column with a length: [the record's key, its name at Map Columns, the most it holds]. A
// name the server matches (Sales Rep, Account Owner, Assigned To, a deal's Account and Stage) is held by its own rule.
const CELLS = Object.freeze({
    contacts: [
        ['firstName', 'First Name', COLUMN_MAX['contacts.first_name']], ['middleName', 'Middle Name', COLUMN_MAX['contacts.middle_name']], ['lastName', 'Last Name', COLUMN_MAX['contacts.last_name']],
        ['email', 'Email', COLUMN_MAX['contacts.email']], ['personalEmail', 'Email 2', COLUMN_MAX['contacts.personal_email']], ['phone', 'Business Phone', COLUMN_MAX['contacts.phone']], ['mobile', 'Mobile Phone', COLUMN_MAX['contacts.mobile']],
        ['title', 'Title / Job Title', COLUMN_MAX['contacts.title']], ['company', 'Company', COLUMN_MAX['accounts.name']], ['workLocation', 'Work Location', COLUMN_MAX['contacts.work_location']],
        ['city', 'City', COLUMN_MAX['contacts.city']], ['state', 'State/Prov.', COLUMN_MAX['contacts.state']], ['zip', 'ZIP Code', COLUMN_MAX['contacts.zip']], ['country', 'Country', COLUMN_MAX['contacts.country']],
    ],
    accounts: [
        ['name', 'Account Name', COLUMN_MAX['accounts.name']], ['verticalMarket', 'Vertical Market', COLUMN_MAX['accounts.vertical_market']], ['phone', 'Phone', COLUMN_MAX['accounts.phone']], ['website', 'Website', COLUMN_MAX['accounts.website']],
        ['city', 'City', COLUMN_MAX['accounts.city']], ['state', 'State', COLUMN_MAX['accounts.state']], ['zip', 'ZIP Code', COLUMN_MAX['accounts.zip']], ['country', 'Country', COLUMN_MAX['accounts.country']],
    ],
    opportunities: [
        ['opportunityName', 'Opportunity Name', COLUMN_MAX['opportunities.opportunity_name']], ['territory', 'Territory', COLUMN_MAX['opportunities.territory']], ['vertical', 'Vertical', COLUMN_MAX['opportunities.vertical']],
    ],
    leads: [
        ['firstName', 'First Name', COLUMN_MAX['leads.first_name']], ['lastName', 'Last Name', COLUMN_MAX['leads.last_name']], ['company', 'Company', COLUMN_MAX['leads.company']], ['title', 'Title / Job Title', COLUMN_MAX['leads.title']],
        ['email', 'Email', COLUMN_MAX['leads.email']], ['phone', 'Phone', COLUMN_MAX['leads.phone']], ['source', 'Source', COLUMN_MAX['leads.source']],
    ],
});
const MONEY = Object.freeze({
    opportunities: [['arr', 'ARR ($)'], ['implementationCost', 'Implementation Cost ($)']],
    leads: [['estimatedARR', 'Estimated ARR']],
});
// The cells that hold an address (state §0.430): one that reads as no address is refused by its row, as the server refuses it.
const EMAILS = Object.freeze({ contacts: [['email', 'Email'], ['personalEmail', 'Email 2']], leads: [['email', 'Email']] });
const MONEY_MAX = 9999999999.99;   // the amount columns are decimal(12, 2)
const SHOWN = 60;

// An amount as a spreadsheet writes one: 50000, 50,000, $50,000.00, -500, +500, (500.00), "1,200 ". Its commas are thousands,
// three digits each; brackets are its accounting style's minus.
const AMOUNT = /^([+-]?)\s*\$?\s*([+-]?)((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)?(?:[.][0-9]*)?)$/;

/** An amount cell read: { value } — null for a blank — or { refused, why }, never a number it does not say. */
export function amountOfCell(cell) {
    const text = String(cell ?? '').trim();
    if (text === '') return { value: null };
    if (/^[$]?\s*-$/.test(text)) return { value: 0 };   // a spreadsheet's accounting style writes 0 so
    // 1.23E+06 is 1,234,567 with its digits gone: read, it would be a wrong amount.
    if (/^[+-]?[0-9.]+e[+-]?[0-9]+$/i.test(text)) return { refused: true, why: 'The spreadsheet shortened this amount. Show the column as a plain number there, save the file and import it again.' };
    const bracket = /^([$]?)\s*[(](.*)[)]$/.exec(text);
    const m = AMOUNT.exec(bracket ? bracket[1] + bracket[2] : text);
    if (!m || !/[0-9]/.test(m[3]) || (m[1] && m[2]) || (bracket && (m[1] || m[2]))) return { refused: true, why: 'This is not an amount. Write it as 50000 or 50,000.00.' };
    const n = Number(m[3].replace(/,/g, '')) * (bracket || m[1] === '-' || m[2] === '-' ? -1 : 1);
    if (Math.abs(n) > MONEY_MAX) return { refused: true, why: 'An amount can be at most 9,999,999,999.99.' };
    return { value: n };
}

/** The first address cell of a mapped row that is no address: { field, value, why }, else null. `held`: the record the row would
 *  overwrite — the address it holds is never asked again. */
export function addressCellRefusal(kind, record, held = null) {
    const no = addressesRefused(record, EMAILS[kind] || [], held);
    return no && { field: EMAILS[kind].find(([key]) => key === no.field)[1], value: String(record[no.field]).trim().slice(0, SHOWN), why: 'This is not one email address.' };
}

/** The first cell of a mapped row its column cannot hold: { field, value, why }, or null when all fit. */
export function cellRefusal(kind, record) {
    for (const [key, field, most] of CELLS[kind] || []) {
        const text = String(record?.[key] ?? '').trim();
        const n = charCount(text);
        if (n > most) return { field, value: text.length > SHOWN ? `${text.slice(0, SHOWN)}…` : text, why: `${n.toLocaleString('en-US')} characters — ${field} holds ${most} at most.` };
    }
    for (const [key, field] of MONEY[kind] || []) {
        const r = amountOfCell(record?.[key]);
        if (r.refused) return { field, value: String(record[key]).trim().slice(0, SHOWN), why: r.why };
    }
    return null;
}
