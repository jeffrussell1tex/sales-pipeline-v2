// accountFacts.js — what an account or a contact says of itself, read off its own columns (state §0.377).
//
// Before: the Accounts rows and cards, the Contacts rows, the company pane and Meeting prep read isVip, isDnc and
// employeeCount — names no account or contact has (db/schema.ts). The VIP badge could never draw; a record flagged Do
// Not Contact (doNotContact, set on its rail) showed no DNC badge; a size typed on the rail (totalEmployees) showed
// nowhere but the rail. THE GUARD: tests/log-fields.test.mjs reads every field off an account or a contact against its
// table's columns.

/** The months, in order: a Fiscal Year End is stored as the month's number, '01' to '12'. */
export const MONTHS = Object.freeze(['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']);

/**
 * The month a stored Fiscal Year End names, as the rail's box offers it ('06'): its number, '6' and '6/30' too, or its
 * name — the panel's box and its read row alike (state §0.443). No save checks the text: one that names none is ''.
 */
export const yearEndMonth = (v) => {
    const text = String(v ?? '').trim(), n = Number(/^(\d{1,2})(?:\D\d{1,2})?$/.exec(text)?.[1]) || MONTHS.findIndex((m) => m.toLowerCase() === text.toLowerCase()) + 1;
    return n >= 1 && n <= 12 ? String(n).padStart(2, '0') : '';
};

/** A record flagged Do Not Contact on its rail: its doNotContact column, true alone. */
export const flaggedDoNotContact = (record) => record?.doNotContact === true;

/**
 * An account's size as drawn: its totalEmployees (free text, up to 20 characters — no save checks it), a whole number
 * grouped as the member's locale groups it, any other text as stored, none (null) when blank.
 */
export const employeesShown = (account) => {
    const v = String(account?.totalEmployees ?? '').trim();
    if (!v) return null;
    return /^\d+$/.test(v) ? Number(v).toLocaleString() : v;
};
