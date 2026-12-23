// Text that fits its column (state §0.335; guide §18b166; OPEN_ITEMS §1 item 7.2; Jeff, 7 Dec: "All 19 text cases",
// "Cut it to fit", "Refuse at Settings save", "Refuse in words"). A varchar(n) column holds at most n characters, and a
// write of more fails whole — a 500 with no reason, a rule's run an error, a merge or an upload that can never land.
// So: text the app builds by itself from other records (a rule's default task title, a merge log's names, a document
// link's record name, a quote's "<deal> v1", a report's "(copy)", a converted lead's deal name, an inbound sender) is
// cut to its column where it is written; a Settings list's name named anew that is longer than a column it is copied
// into is refused at the Settings save, naming it — a held one never asked, its copies cut; and a value a member types
// that the app combines or caps wrong (a member's First + Last, a rule's update_field value) is refused in words.
// Pure, no imports: the function files and the screens share it. THE GUARD: tests/column-fit.test.mjs.

/** A character as Postgres counts one in a varchar: a code point, never half of a surrogate pair. */
export const charCount = (text) => {
    const s = String(text ?? '');
    let n = 0;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
            const d = s.charCodeAt(i + 1);
            if (d >= 0xdc00 && d <= 0xdfff) i++;
        }
        n++;
    }
    return n;
};

/** `value` cut to at most `max` characters (code points, a pair never split); null and undefined as they are. */
export function fitText(value, max) {
    if (value === null || value === undefined) return value;
    const s = String(value);
    if (s.length <= max) return s;   // UTF-16 units bound the code points from above
    let out = '', n = 0;
    for (const ch of s) {
        if (n === max) break;
        out += ch;
        n++;
    }
    return out;
}

/** A list's name as a column holds a copy of it: trimmed, cut to the column, a cut that ends in a space trimmed too. */
export const asHeld = (name, column) => fitText(String(name ?? '').trim(), COLUMN_MAX[column]).trim();

/** `base` then `tail`, the base cut so the two together fit `max` (a quote's " v1", a copy's " (copy)"). */
export const fitWithTail = (base, tail, max) => fitText(String(base ?? ''), Math.max(0, max - charCount(tail))) + tail;

/** A value cut to a drizzle column's own length (`column.length`, a varchar's); a column with none — text — as it is. A list
 * where text goes is handed on as it is: misfitOf refuses it, never stored as "[object Object]" (state §0.419). */
export function fitColumn(column, value) {
    const max = column?.length;
    return Number.isInteger(max) && max > 0 && typeof value !== 'object' ? fitText(value, max) : value;
}

// The lengths a screen or a pure module cuts or refuses to — each the column's in db/schema.ts, by its SQL name (THE
// GUARD reads the schema and holds every one to it). The server cuts by the column itself (`fitColumn`).
export const COLUMN_MAX = Object.freeze({
    'quotes.name':                    500,
    'saved_reports.name':             255,
    'export_schedules.name':          255,
    'export_runs.name':               255,
    'webhook_subscriptions.name':     255,
    'opportunities.opportunity_name': 500,
    'opportunities.vertical':         255,
    'opportunities.territory':        255,
    'opportunities.team':             255,
    'opportunities.lost_category':    255,
    'accounts.account_segment':       100,
    'accounts.assigned_territory':    255,
    'accounts.assigned_rep':          255,
    'users.name':                     255,
    'users.territory':                255,
    'spiff_claims.spiff_name':        500,
    'accounts.industry':              255,
    'contacts.buyer_persona':         255,
    'dispatch_vehicles.name':         255,
    'dispatch_vehicles.type':          50,
    'dispatch_vehicles.license_plate': 30,
    'dispatch_equipment.name':        255,
    'dispatch_equipment.category':    100,
    // What a form's typed name or an import's cell may hold (state §0.420). A code, a phone or a link has no maxLength on a form:
    // a paste would be cut without a word, and saved wrong.
    'accounts.vertical_market': 255,
    'leads.source': 100,
    'dispatch_vehicles.make': 100,
    'dispatch_vehicles.model': 100,
    'accounts.name': 255,
    'accounts.phone': 50,
    'accounts.website': 500,
    'accounts.address2': 255,
    'accounts.city': 255,
    'accounts.state': 100,
    'accounts.zip': 20,
    'accounts.country': 100,
    'contacts.first_name': 255,
    'contacts.middle_name': 255,
    'contacts.last_name': 255,
    'contacts.suffix': 20,
    'contacts.nick_name': 255,
    'contacts.title': 255,
    'contacts.department': 255,
    'contacts.work_location': 255,
    'contacts.email': 255,
    'contacts.personal_email': 255,
    'contacts.phone': 50,
    'contacts.mobile': 50,
    'contacts.address2': 255,
    'contacts.city': 255,
    'contacts.state': 100,
    'contacts.zip': 20,
    'contacts.country': 100,
    'contacts.assistant_name': 255,
    'tasks.title': 500,
    'opportunities.site': 255,
    'leads.first_name': 255,
    'leads.last_name': 255,
    'leads.company': 255,
    'leads.email': 255,
    'leads.phone': 50,
    'leads.title': 255,
    'products.name': 255,
    'documents.name': 255,
    'api_keys.name': 255,
    'automations.name': 255,
    'dispatch_service_plans.name': 255,
    'audit_stream_destinations.name': 120,
    'dsr_queue.subject': 255,
    'dispatch_customers.contact_name': 255,
    'dispatch_customers.service_city': 255,
    'dispatch_customers.service_state': 100,
    'dispatch_service_locations.city': 255,
    'dispatch_service_locations.state': 100,
    'dispatch_jobs.title': 500,
    'invoices.payment_terms': 100,
    'dispatch_customers.name': 255,
    'dispatch_technicians.first_name': 255,
    'dispatch_technicians.last_name': 255,
});

// ── What a member types, asked before it is written (state §0.419) ────────────
// A value over its column — a phone number of 60 characters, a price of ten billion, a crew of 2.5 — failed the whole write: a 500
// with no reason, on every form that has no limit of its own. The server asks each row it is about to write, by the table itself.
const LABELS = Object.freeze({
    arr: 'ARR', estimatedARR: 'ARR', address2: 'Address line 2', linkedInUrl: 'LinkedIn address', sicCode: 'SIC code', naicsCode: 'NAICS code',
    sku: 'SKU', vin: 'VIN', zip: 'ZIP code', homeZip: 'Home ZIP code', serviceZip: 'Service ZIP code', billingZip: 'Billing ZIP code',
    customerPoNumber: 'Customer PO number', taxExemptId: 'Tax exempt ID', gpsTrackerUrl: 'GPS tracker address', sizeKb: 'File size',
});
/** A column's key as a member reads it: `contactPhone` is "Contact phone". */
export const fieldLabel = (key) => LABELS[key] || String(key).replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, (c) => c.toUpperCase());
const shownNumber = (n, places) => n.toLocaleString('en-US', { minimumFractionDigits: places, maximumFractionDigits: places });
const NUMBER = /^\s*[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?\s*$/i;
const INT_MAX = 2147483647;
function numberMisfit(col, v, label) {
    const whole = col.columnType === 'PgInteger';
    const n = typeof v === 'number' ? v : typeof v === 'string' && NUMBER.test(v) ? Number(v) : NaN;
    if (!Number.isFinite(n)) return `${label} must be a ${whole ? 'whole ' : ''}number.`;
    if (whole && (!Number.isInteger(n) || (typeof v === 'string' && !/^\s*[-+]?\d+\s*$/.test(v)))) return `${label} must be a whole number.`;
    const places = whole ? 0 : col.scale ?? 0, step = 10 ** -places;
    const over = whole ? INT_MAX + 1 : col.precision ? 10 ** (col.precision - places) : Infinity;   // the first figure the column cannot hold
    if (Math.abs(n) < over - step / 2) return null;   // rounded to its places by the column, half up
    return n > 0 ? `${label} can be at most ${shownNumber(over - step, places)}.` : `${label} can be no less than -${shownNumber(over - step, places)}.`;
}
/**
 * The first value of `values` its column of `table` (a drizzle table) cannot hold — text over its length, a character Postgres
 * stores in no text (NUL), a list where text goes, a number out of range or none at all, an on/off that is neither, a date that is
 * no date, none where the column takes none — as { error, field }, or null.
 * A key that is no column, one left undefined, and one its own SQL works out are not asked. A stored value is never refused: its
 * column holds it.
 */
export function misfitOf(table, values) {
    const cols = table?.[Symbol.for('drizzle:Columns')] || {};
    for (const [key, v] of Object.entries(values || {})) {
        const col = cols[key];
        if (!col || v === undefined || v?.queryChunks) continue;
        const label = fieldLabel(key), no = (error) => ({ error, field: key });
        if (v === null) { if (col.notNull) return no(`${label} cannot be blank.`); continue; }
        if (col.columnType === 'PgNumeric' || col.columnType === 'PgInteger') {
            const error = numberMisfit(col, v, label);
            if (error) return no(error);
        } else if (col.columnType === 'PgVarchar' || col.columnType === 'PgText') {
            if (typeof v === 'object') return no(`${label} must be text.`);
            const text = String(v);
            if (text.includes('\0')) return no(`${label} has a character that cannot be saved.`);
            // Spaces past the length are cut by the column itself, never refused: they are not counted here.
            if (col.length && charCount(text.replace(/ +$/, '')) > col.length) return no(`${label} can be at most ${col.length.toLocaleString('en-US')} characters.`);
        } else if (col.columnType === 'PgBoolean') {
            if (typeof v !== 'boolean') return no(`${label} must be true or false.`);
        } else if (v instanceof Date && Number.isNaN(v.getTime())) return no(`${label} is not a date.`);
    }
    return null;
}

/** A text, or a list of them, without the one character no column takes (NUL) — for what comes from outside, where nobody is there to be told (state §0.419). */
const NUL = String.fromCharCode(0);
export const withoutNul = (v) => (typeof v === 'string' ? v.replaceAll(NUL, '') : Array.isArray(v) ? v.map(withoutNul) : v);

// A Settings list's names that are copied into a column (Jeff, 7 Dec: "Refuse at Settings save"): each list, the key
// of its entries that names one, the shortest column it is copied into, and the words. `bare`: the screens also read a
// plain-string entry as its own name (`typeof t === 'string' ? t : t.name`), so one is measured too. A team's name is
// teamMembership.js's (teamNameRefused, the same rule since §0.222).
export const LIST_NAME_LIMITS = Object.freeze([
    Object.freeze({ list: 'territories',         key: 'name',      bare: true, max: COLUMN_MAX['users.territory'],          what: 'A territory name' }),
    Object.freeze({ list: 'accountSegmentTiers', key: 'tier',      bare: true, max: COLUMN_MAX['accounts.account_segment'], what: 'An account segment name' }),
    Object.freeze({ list: 'spiffs',              key: 'name',      max: COLUMN_MAX['spiff_claims.spiff_name'],  what: 'A SPIFF name' }),
    Object.freeze({ list: 'industries',          key: 'k',         bare: true, max: COLUMN_MAX['accounts.industry'],        what: 'An industry name' }),
    Object.freeze({ list: 'buyerPersonas',       key: 'name',      bare: true, max: COLUMN_MAX['contacts.buyer_persona'],   what: 'A buyer persona name' }),
    Object.freeze({ list: 'assignmentRules',     key: 'territory', max: COLUMN_MAX['accounts.assigned_territory'], what: 'An assignment rule\'s territory' }),
    Object.freeze({ list: 'reasonsLost',         key: 'name',      bare: true, max: COLUMN_MAX['opportunities.lost_category'], what: 'A lost reason' }),
    Object.freeze({ list: 'teams',               key: 'territory', max: COLUMN_MAX['users.territory'],          what: 'A team\'s territory' }),
    Object.freeze({ list: 'assignmentRules',     key: 'rep',       max: COLUMN_MAX['accounts.assigned_rep'],    what: 'An assignment rule\'s rep' }),
]);
export const listNameTooLong = (what, max) => `${what} can be at most ${max} characters.`;

const entryText = (e, key, bare) => (bare && typeof e === 'string' ? e : e && typeof e === 'object' && typeof e[key] === 'string' ? e[key] : null);

/**
 * What a Settings save is refused for, or null: a name one of these lists names that is longer than the column it is
 * copied into, unless the stored list holds that very text under the same key (a name stored before this rule stands,
 * and its copies are cut). `data` is the save's body, `stored` the row's extra as it stands. Only a list the body names
 * is asked. → { status: 400, error, field }.
 */
export function listNamesRefused(data, stored) {
    const body = data && typeof data === 'object' ? data : {};
    const held = stored && typeof stored === 'object' ? stored : {};
    for (const { list, key, bare, max, what } of LIST_NAME_LIMITS) {
        if (!(list in body) || !Array.isArray(body[list])) continue;
        const heldTexts = new Set((Array.isArray(held[list]) ? held[list] : []).map((e) => entryText(e, key, bare)).filter((t) => t !== null));
        const long = body[list].some((e) => {
            const t = entryText(e, key, bare);
            return t !== null && charCount(t) > max && !heldTexts.has(t);
        });
        if (long) return { status: 400, error: listNameTooLong(what, max), field: list };
    }
    return null;
}

// A member's name is their First and Last together, else the name sent (users.mjs sanitize) — typed by a member, and
// over the column's 255 the save was a 500 (Jeff, 7 Dec: "Refuse in words"). Refused naming the field. A
// save asks it only of a name it writes (users.mjs nameRefused, state §0.406): a held one, filed by a restore, is not.
export const MEMBER_NAME_TOO_LONG = `A member's name can be at most ${COLUMN_MAX['users.name']} characters, first and last name together.`;
export const memberNameDecided = (name) => (charCount(name) > COLUMN_MAX['users.name'] ? { refused: MEMBER_NAME_TOO_LONG } : { name });
