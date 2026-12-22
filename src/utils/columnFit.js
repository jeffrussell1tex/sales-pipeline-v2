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

/** A value cut to a drizzle column's own length (`column.length`, a varchar's); a column with none — text — as it is. */
export function fitColumn(column, value) {
    const max = column?.length;
    return Number.isInteger(max) && max > 0 ? fitText(value, max) : value;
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
});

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
