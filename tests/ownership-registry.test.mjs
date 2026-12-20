// tests/ownership-registry.test.mjs
//
// The guard for the defect class in _ownership.mjs.
//
// contacts.mjs named `contacts.createdBy` for object-level authorization. That
// property is not on the contacts table and never has been. Drizzle resolves a
// missing property to `undefined` rather than throwing, and `undefined` then
// meant two different things in two different callers: a 500 from
// db.select({ owner: undefined }), and a SILENT AUTHORIZATION BYPASS in
// bulkUpsert, whose `if (ownerColumn)` guard simply dropped the owner from the
// projection so no row could ever be forbidden.
//
// Nothing caught it. Every unit test and every manual session ran as Admin,
// which skips the ownership branch entirely, and a wrong property name is
// perfectly valid JavaScript.
//
// This test reads db/schema.ts as TEXT rather than importing it. The schema is
// TypeScript and loads only under tsx, which would put this check in
// `npm run test:int` — a suite that needs a database, is not part of `npm test`,
// and had itself been broken at import for long enough that nobody noticed. The
// whole value here is running in the DEFAULT suite, on every change, with no
// database. Source-level assertion is the price of that, and there is precedent:
// stage-batch and org-scoping both assert against source for the same reason.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    OWNER_ID_COLUMNS, OWNER_NAME_COLUMNS, ENTITY_TABLES,
    ownerKeyFor, ownerColumnOf, mayMutate, isAppUserId,
} from '../netlify/functions/_ownership.mjs';

const schemaSrc = readFileSync(new URL('../db/schema.ts', import.meta.url), 'utf8');

// Pull the property names out of one `export const <name> = pgTable('...', { ... })`
// block. The block ends at the closing brace of the column object, which is
// either `}, (t) => [` for a table with indexes or `});` for one without.
function blockOf(tableExport) {
    const start = schemaSrc.indexOf(`export const ${tableExport} = pgTable(`);
    assert.notEqual(start, -1, `db/schema.ts has no export named '${tableExport}'`);
    const rest = schemaSrc.slice(start);
    const endIdx = rest.search(/\n\}, \(t\) =>|\n\}\);/);
    assert.notEqual(endIdx, -1, `could not find the end of the '${tableExport}' table definition`);
    return rest.slice(0, endIdx);
}

function propertiesOf(tableExport) {
    // `    assignedRep:       varchar('assigned_rep', ...` -> assignedRep
    return new Set([...blockOf(tableExport).matchAll(/^\s{4}([A-Za-z_$][\w$]*)\s*:/gm)].map(m => m[1]));
}

// The SQL column name behind a drizzle property, or null.
// `    ownerId:   text('owner_id'),` -> owner_id
//
// A fixed-length slice was used here first and it OVERRAN THE TABLE BOUNDARY,
// matching the next table's identically-named property — so renaming one table's
// column survived the mutation harness. Bounded by blockOf now.
function columnNameOf(tableExport, prop) {
    const m = blockOf(tableExport).match(new RegExp(`^\\s{4}${prop}:\\s*\\w+\\('([^']+)'`, 'm'));
    return m ? m[1] : null;
}

test('every entity in OWNER_ID_COLUMNS names a table in ENTITY_TABLES', () => {
    for (const entity of Object.keys(OWNER_ID_COLUMNS)) {
        assert.ok(ENTITY_TABLES[entity], `'${entity}' is registered as owned but has no table mapping`);
        assert.ok(OWNER_NAME_COLUMNS[entity], `'${entity}' has no display-name column registered`);
    }
    for (const entity of Object.keys(ENTITY_TABLES)) {
        assert.ok(OWNER_ID_COLUMNS[entity], `'${entity}' has a table mapping but no owner id column`);
    }
});

test('THE GUARD — every registered owner property exists on its real table', () => {
    const missing = [];
    for (const [entity, tableExport] of Object.entries(ENTITY_TABLES)) {
        const props = propertiesOf(tableExport);
        for (const key of [OWNER_ID_COLUMNS[entity], OWNER_NAME_COLUMNS[entity]]) {
            if (!props.has(key)) missing.push(`${entity} -> ${tableExport}.${key}`);
        }
    }
    assert.deepEqual(missing, [], `registered owner columns that do not exist:\n  ${missing.join('\n  ')}`);
});

test('THE GUARD — every registered owner column is really the owner_id COLUMN', () => {
    // Two separate things this must catch, and an existence check catches
    // NEITHER:
    //
    //  1. The registry pointing back at a display-name column. `salesRep` exists
    //     on opportunities, so "the property exists" is satisfied while ownership
    //     silently reverts to comparing names — the whole defect of Phase 2.
    //  2. The property being backed by a differently-named column. drizzle-kit
    //     pushes the COLUMN name and the migration ALTERs the COLUMN name; if
    //     they disagree the push and the code diverge silently.
    const wrong = [];
    for (const [entity, tableExport] of Object.entries(ENTITY_TABLES)) {
        const prop = OWNER_ID_COLUMNS[entity];
        const col = columnNameOf(tableExport, prop);
        if (col !== 'owner_id') wrong.push(`${entity}: ${tableExport}.${prop} -> ${col ?? 'MISSING'}`);
        if (prop === OWNER_NAME_COLUMNS[entity]) wrong.push(`${entity}: id column IS the display column`);
    }
    assert.deepEqual(wrong, [], `ownership must key on owner_id:\n  ${wrong.join('\n  ')}`);
});

test('REGRESSION — documents and savedReports are NOT in the ownership registry', () => {
    // BOTH have an `ownerId` column already, and documents.ownerId holds a CLERK
    // userId — the schema says so. Registering either here would compare a Clerk
    // id against a usr_<uuid>: two non-null strings that can never be equal, so
    // no throw, just a silent refuse-everything or match-nothing. That is the
    // `users.id` two-meanings defect all over again (18b20).
    //
    // If either is ever brought under this policy, its column must be migrated to
    // users.id FIRST. This test is the tripwire.
    for (const entity of ['document', 'savedReport', 'savedReports', 'documents']) {
        assert.equal(OWNER_ID_COLUMNS[entity], undefined,
            `'${entity}' was registered — migrate its owner_id to users.id before doing that`);
    }
});

test('THE GUARD — the app user id prefix is asserted, not assumed', () => {
    assert.equal(isAppUserId('usr_abc'), true);
    assert.equal(isAppUserId('user_2abcXYZ'), false, 'a CLERK id must not read as an app id');
    assert.equal(isAppUserId('usr_'), false, 'the bare prefix is not an id');
    assert.equal(isAppUserId(''), false);
    assert.equal(isAppUserId(null), false);
    assert.equal(isAppUserId(123), false);
});

test('REGRESSION — contacts displays assignedRep, and createdBy is not a contacts column', () => {
    assert.equal(OWNER_NAME_COLUMNS.contact, 'assignedRep');
});

// Item 28 (state §0.104): a record created without naming an owner is owned by
// its creator (ownerId) AND named for them (the display column) — from one
// roster row, so the two columns cannot disagree. The integration suite proves
// it against the database; this scan keeps the stamp's shape, so a mutant that
// drops the name half is caught without a database.
test('stampOwnerId names the caller on what they create when nothing was named (item 28)', () => {
    const src = readFileSync(new URL('../netlify/functions/_lib.mjs', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const fn = src.match(/^export async function stampOwnerId\([^)]*\) \{[\s\S]*?^\}/m)?.[0];
    assert.ok(fn, 'stampOwnerId is a top-level export of _lib.mjs');
    assert.ok(fn.includes("if (supplied) return { ...row, ownerId: await resolveOwnerId(supplied, orgId) };"), 'a supplied name is resolved and KEPT — never overwritten');
    assert.ok(fn.includes('    const caller = await resolveCaller(clerkUserId, orgId, { fresh: true });'), 'the caller comes from one roster lookup, read past the cache (§0.365)');
    assert.ok(fn.includes('    return { ...row, ownerId: caller.id, [nameKey]: caller.name || null };'), 'REGRESSION (item 28): owner id AND display name stamped together — the row read as nobody\'s');
    assert.ok(!fn.includes('ownerIdForWrite'), 'the stamp no longer goes through the id-only helper');
    const props = propertiesOf('contacts');
    assert.ok(props.has('assignedRep'), 'contacts must have assignedRep');
    assert.ok(!props.has('createdBy'), 'contacts has no createdBy — if it gains one, revisit the ownership rule deliberately');
});

test('REGRESSION — no endpoint reaches for contacts.createdBy in code again', () => {
    const src = readFileSync(new URL('../netlify/functions/contacts.mjs', import.meta.url), 'utf8')
        .split('\n')
        .filter(l => !l.trim().startsWith('//'))       // the fix is explained in comments
        .join('\n');
    assert.ok(!src.includes('contacts.createdBy'), 'contacts.createdBy is not a column; use ownerColumnOf(contacts, \'contact\')');
});

// ── The centralisation guard ─────────────────────────────────────────────────
//
// The registry above proves a REGISTERED column exists. It says nothing about an
// endpoint that ignores the registry and hand-rolls the check anyway -- which is
// what all six of them used to do, in eleven copies, two of which named a column
// that was not there.
//
// These read the endpoint sources. Source-level for the same reason as the rest
// of this file: the endpoints import db/index.js (TypeScript), so importing them
// would strand these checks in test:int, a suite that needs a database and had
// itself been broken at import for a fortnight without anyone noticing.

// lead-requests joined the scan set with the §0.58 request flow — it compares
// caller identity on its own (requesterId, a usr_-space column) and must stay
// inside these guards rather than beside them.
const ENDPOINTS = ['accounts', 'opportunities', 'leads', 'tasks', 'contacts', 'activities', 'lead-requests'];

const endpointSrc = (name) =>
    readFileSync(new URL(`../netlify/functions/${name}.mjs`, import.meta.url), 'utf8');

// Comments explain these defects at length and would otherwise trip every scan.
const codeOnly = (src) =>
    src.split(/\r?\n/).filter((l) => !l.trim().startsWith('//')).join('\n');

test('THE GUARD — no endpoint hand-rolls an ownership comparison', () => {
    const offenders = [];
    for (const name of ENDPOINTS) {
        const code = codeOnly(endpointSrc(name));
        // The exact shape of the eleven copies: compare a projected owner against
        // a resolved caller name, inline, with the refusal written out longhand.
        if (/!==\s*callerName/.test(code)) offenders.push(`${name}: compares !== callerName inline`);
        if (/db\.select\(\{\s*owner:/.test(code)) offenders.push(`${name}: projects an owner itself`);
    }
    assert.deepEqual(offenders, [], `use assertOwnership():\n  ${offenders.join('\n  ')}`);
});

test('THE GUARD — no endpoint names an owner column at the call site', () => {
    // `ownerColumn: accounts.accountOwner` is a column name nothing checks
    // against the schema, and bulkUpsert's `if (ownerColumn)` turns a wrong one
    // into a silent org-wide write bypass rather than an error.
    const offenders = [];
    for (const name of ENDPOINTS) {
        for (const m of codeOnly(endpointSrc(name)).matchAll(/ownerColumn:\s*([^,\n]+)/g)) {
            if (!m[1].trim().startsWith('ownerColumnOf(')) offenders.push(`${name}: ownerColumn: ${m[1].trim()}`);
        }
    }
    assert.deepEqual(offenders, [], `resolve through the registry:\n  ${offenders.join('\n  ')}`);
});

test('THE GUARD — every assertOwnership result is actually returned', () => {
    // A gate whose answer is computed and discarded is worse than no gate: it
    // reads as protection in review and enforces nothing at runtime.
    const offenders = [];
    for (const name of ENDPOINTS) {
        const code = codeOnly(endpointSrc(name));
        for (const m of code.matchAll(/const\s+(\w+)\s*=\s*await\s+assertOwnership\(\{/g)) {
            const v = m[1];
            const after = code.slice(m.index, m.index + 600);
            if (!new RegExp(`if\\s*\\(\\s*${v}\\s*\\)\\s*return\\s+${v}\\s*;`).test(after)) {
                offenders.push(`${name}: ${v} is computed but never returned`);
            }
        }
    }
    assert.deepEqual(offenders, [], `${offenders.join('\n  ')}`);
});

test('REGRESSION — no endpoint matches users.id against a Clerk user id', () => {
    // users.id became app-owned (usr_<uuid>) in the identity split; `userId` from
    // verifyAuth is Clerk's. `eq(users.id, userId)` therefore matches NOTHING.
    //
    // It survived in two GET filters, where the failure is silent: the query runs,
    // returns no row, the rep's display name falls to null, and the visibility
    // predicate collapses to "only unassigned records". Every rep lost sight of
    // their own pipeline and their own leads, with no error anywhere. The sweep
    // that org-scoped getCallerName could not match these because they are inline
    // queries rather than calls to the helper.
    //
    // The caller is resolved in exactly one place. This asserts nobody re-rolls it.
    const offenders = [];
    for (const name of ENDPOINTS) {
        const code = codeOnly(endpointSrc(name));
        if (/eq\(\s*users\.id\s*,\s*userId\s*\)/.test(code)) {
            offenders.push(`${name}: matches users.id against the Clerk id — use getCallerId(userId, orgId) or resolveCaller`);
        }
    }
    assert.deepEqual(offenders, [], `${offenders.join('\n  ')}`);
});

test('REGRESSION — every users lookup in an endpoint is org-scoped', () => {
    // Removing the global unique on users.email made an unscoped users query able
    // to resolve a row from another tenant. getCallerName now throws without an
    // orgId; getRepUser in opportunities.mjs did not, and its result is an EMAIL
    // ADDRESS that deal names and ARR get sent to.
    const offenders = [];
    for (const name of ENDPOINTS) {
        const code = codeOnly(endpointSrc(name));
        for (const m of code.matchAll(/\.from\(users\)\s*\r?\n?\s*\.where\(([^;]*?)\);/g)) {
            if (!/users\.orgId/.test(m[1])) offenders.push(`${name}: unscoped users lookup`);
        }
    }
    assert.deepEqual(offenders, [], `${offenders.join('\n  ')}`);
});

test('THE GUARD — callerId is only ever compared against an ownerId', () => {
    // The mutation this exists for SURVIVED 72/73:
    //
    //     results.filter(l => !l.ownerId  || l.ownerId  === callerId)   // correct
    //     results.filter(l => !l.assignedTo || l.assignedTo === callerId)   // mutant
    //
    // A DISPLAY NAME compared against a usr_<uuid>. Two non-null strings that
    // can never be equal, so no error -- every rep silently sees only unassigned
    // records, which is precisely the live regression found in the GET filters
    // earlier in this batch.
    //
    // The five guards written then covered the shapes already discovered:
    // `!== callerName`, a projected owner, a literal ownerColumn, users.id vs the
    // Clerk id, an unscoped users lookup. None covered this one. The lesson is
    // the same one 18b21 records: guard the SHAPE, not the instance you happened
    // to find.
    //
    // mayMutate() refuses a wrong-space value on the WRITE path. Visibility
    // filters do their own comparison in the endpoint and never reach it, so
    // reads need this check separately.
    const offenders = [];
    for (const name of ENDPOINTS) {
        const code = codeOnly(endpointSrc(name));
        for (const m of code.matchAll(/([A-Za-z_$][\w$.?\[\]'"]*)\s*===\s*callerId\b/g)) {
            const lhs = m[1];
            // .requesterId is allowlisted with .ownerId: lead_claim_requests
            // stores the requester as users.id (usr_<uuid>, server-stamped in
            // lead-requests.mjs), so both sides of that comparison are the
            // same identity space. A display-name column must still never
            // appear here — that is the defect this guard exists for.
            if (!/\.(ownerId|requesterId)$/.test(lhs)) {
                offenders.push(`${name}: '${lhs} === callerId' compares a non-ownerId value against a user id`);
            }
        }
    }
    assert.deepEqual(offenders, [], `${offenders.join('\n  ')}`);
});

test('THE GUARD — every ownerId-vs-callerId comparison decides the null-null collision', () => {
    // A bare `x.ownerId === callerId` matches null === null. getCallerId
    // returns null for a caller with no roster row, and ownerId is null on
    // every unassigned record — so the two absences compare EQUAL, and an
    // unresolvable caller receives exactly the unassigned rows. Under the
    // permissive read policy that is coincidentally the intended answer, which
    // is what makes the shape dangerous: the first strict filter written
    // without a guard ships the 18b22 collision silently.
    //
    // So every comparison must decide the collision explicitly, one way or the
    // other, in the same expression:
    //
    //     !x.ownerId  || x.ownerId === callerId    unassigned ALLOWED first
    //     !!x.ownerId && x.ownerId === callerId    unassigned REFUSED first
    //
    // This guards the SHAPE (18b23): it scans every endpoint, so the next
    // entity that gains a strict branch is covered before it is written.
    const offenders = [];
    for (const name of ENDPOINTS) {
        const code = codeOnly(endpointSrc(name));
        for (const m of code.matchAll(/([A-Za-z_$][\w$]*)\.ownerId\s*===\s*callerId\b/g)) {
            const v = m[1];
            const before = code.slice(Math.max(0, m.index - 80), m.index);
            const allowsUnassigned  = new RegExp(`!\\s*${v}\\.ownerId\\s*\\|\\|\\s*$`).test(before);
            const refusesUnassigned = new RegExp(`!!\\s*${v}\\.ownerId\\s*&&\\s*$`).test(before);
            if (!allowsUnassigned && !refusesUnassigned) {
                offenders.push(`${name}: '${v}.ownerId === callerId' does not decide the null-null collision — prefix '!${v}.ownerId ||' or '!!${v}.ownerId &&'`);
            }
        }
    }
    assert.deepEqual(offenders, [], `${offenders.join('\n  ')}`);
});

test('THE GUARD — unassignedLeadsVisibleToReps exists in BOTH settings.mjs halves and leads.mjs reads it', () => {
    // 18b12 as a permanent test instead of a manual grep. The PUT rebuilds
    // `extra` from a whitelist and the GET has its own projection; a key in
    // one half and not the other is a silent 200 that drops or never returns
    // the value. This shipped four times before the rule existed — this key
    // does not get to be the fifth.
    const settingsSrc = codeOnly(
        readFileSync(new URL('../netlify/functions/settings.mjs', import.meta.url), 'utf8'));
    const hits = settingsSrc.match(/unassignedLeadsVisibleToReps:/g) || [];
    assert.ok(hits.length >= 2,
        `unassignedLeadsVisibleToReps must appear in the GET projection AND the PUT whitelist of settings.mjs — found ${hits.length} of 2`);

    // And the consumer: leads.mjs must actually read the flag, with the
    // absent-key default pinned to TRUE — an absent key is "never configured"
    // and must reproduce the standing policy, so a deploy changes nothing.
    // The read is _leadAccess.mjs's since §0.373: the leads list and the claim requests ask it.
    const leadsSrc = codeOnly(endpointSrc('_leadAccess'));
    for (const f of ['leads', 'lead-requests']) assert.ok(codeOnly(endpointSrc(f)).includes('await getUnassignedLeadsVisible(orgId)'), f);
    assert.ok(/unassignedLeadsVisibleToReps\s*\?\?\s*true/.test(leadsSrc),
        '_leadAccess.mjs must read extra.unassignedLeadsVisibleToReps with `?? true` — the absent-key default is the standing policy');
});

test('THE GUARD — unassignedDealsVisibleToReps exists in BOTH settings.mjs halves and the deal read (_dealAccess.mjs) reads it, OFF when absent', () => {
    // The deals twin (§0.151). Same 18b12 pairing; the OPPOSITE default — Jeff:
    // "Reps should only see their own deals" — so an absent key must read false
    // in all three places, and an unassigned deal is decided BEFORE the owner
    // comparison. Since §0.155 the read lives in _dealAccess.mjs and the rule in
    // src/utils/roles.js (dealVisibleTo), shared by the deals list and the quotes.
    const settingsSrc = codeOnly(
        readFileSync(new URL('../netlify/functions/settings.mjs', import.meta.url), 'utf8'));
    const pairs = settingsSrc.match(/unassignedDealsVisibleToReps:[^\n]*\?\?\s*false,/g) || [];
    assert.equal(pairs.length, 2,
        `unassignedDealsVisibleToReps must appear in the GET projection AND the PUT whitelist of settings.mjs with \`?? false\` — found ${pairs.length} of 2`);
    const accessSrc = codeOnly(readFileSync(new URL('../netlify/functions/_dealAccess.mjs', import.meta.url), 'utf8'));
    assert.ok(/unassignedDealsVisibleToReps\s*\?\?\s*false/.test(accessSrc),
        '_dealAccess.mjs must read extra.unassignedDealsVisibleToReps with `?? false` — absent means reps see only their own deals');
    const rolesSrc = codeOnly(readFileSync(new URL('../src/utils/roles.js', import.meta.url), 'utf8'));
    assert.ok(rolesSrc.includes('if (!deal.ownerId) return ctx.unassignedVisible === true;')
        && rolesSrc.includes('return !!ctx.callerId && deal.ownerId === ctx.callerId;'),
        'an unassigned deal is the switch\'s call and an owned one needs a resolved caller: a bare ownerId === callerId matches null === null (18b22)');
    const oppSrc = codeOnly(endpointSrc('opportunities'));
    assert.ok(oppSrc.includes('results = results.filter(o => dealVisibleTo(o, ctx));'), 'the deals list reads through the one rule');
});

test('an unregistered entity throws rather than authorizing everyone', () => {
    assert.throws(() => ownerKeyFor('invoice'), /no ownership rule registered/);
});

test('a registered property missing from the table throws BY NAME, not as undefined', () => {
    // The exact shape of the contacts bug: the table object has no such key.
    assert.throws(() => ownerColumnOf({ id: {}, name: {} }, 'contact'), /does not exist on its table/);
});

test('ownerColumnOf returns the OWNER ID column when it is there', () => {
    // The registry resolves to ownerId now. A fixture keyed on the display
    // column would pass only if the policy still read names.
    const column = { name: 'owner_id' };
    assert.equal(ownerColumnOf({ ownerId: column }, 'contact'), column);
});

const KAREN = 'usr_karen-0000-0000';
const OTHER = 'usr_other-0000-0000';

test('policy — an owned record is refused to anyone else and allowed to its owner', () => {
    assert.equal(mayMutate({ ownerId: KAREN, callerId: KAREN }), true);
    assert.equal(mayMutate({ ownerId: OTHER, callerId: KAREN }), false);
});

test('policy — unassigned records are mutable, including blank and whitespace owners', () => {
    for (const ownerId of [null, undefined, '', '   ']) {
        assert.equal(mayMutate({ ownerId, callerId: KAREN }), true, `ownerId ${JSON.stringify(ownerId)} should be unassigned`);
    }
});

test('policy — FAIL CLOSED when the CALLER cannot be identified', () => {
    // getCallerId returns null on a missing roster row (a database error throws, §0.292). A
    // caller with no roster row owns nothing, so an owned record must be refused
    // — never treated as "no owner, allow".
    assert.equal(mayMutate({ ownerId: KAREN, callerId: null }), false);
    assert.equal(mayMutate({ ownerId: KAREN, callerId: '' }), false);
    // ...but an unowned record is still fair game.
    assert.equal(mayMutate({ ownerId: null, callerId: null }), true);
});

test('policy — THE TWO EMPTY CASES RESOLVE IN OPPOSITE DIRECTIONS', () => {
    // This pairing IS the rule. Conflating "the owner is unknown" with "the
    // caller is unknown" is how bulkUpsert shipped a path that let an
    // unidentifiable caller overwrite every owned row in the org (18b20).
    assert.equal(mayMutate({ ownerId: null,  callerId: KAREN }), true,  'unowned record -> anyone may take it');
    assert.equal(mayMutate({ ownerId: KAREN, callerId: null  }), false, 'unknown caller -> owns nothing');
});

test('SECURITY — a wrong-identity-space value that MATCHES must not authorize', () => {
    // This is the assertion that has teeth. Asserting `false` for
    // { ownerId: 'user_X', callerId: 'usr_Y' } proves nothing: two unequal
    // strings return false whether the guard exists or not. The behaviour only
    // diverges when the two sides are EQUAL —
    //
    //   without the guard  'user_X' === 'user_X'  -> TRUE, authorized
    //   with it            wrong space            -> refused
    //
    // documents.ownerId holds a Clerk id today, so this is the shape a future
    // caller passing the wrong id would actually produce.
    assert.equal(mayMutate({ ownerId: 'user_2abcXYZ', callerId: 'user_2abcXYZ' }), false,
        'two matching CLERK ids must not authorize — they are not app user ids');
    assert.equal(mayMutate({ ownerId: 'Karen Russell', callerId: 'Karen Russell' }), false,
        'two matching DISPLAY NAMES must not authorize — that is the pre-Phase-2 comparison');
    // ...and the correct space still works, so the guard is not simply refusing all.
    assert.equal(mayMutate({ ownerId: KAREN, callerId: KAREN }), true);
});

test('SECURITY — a wrong-identity-space value is refused LOUDLY, not silently', () => {
    // Refusing quietly is indistinguishable from the gate working correctly.
    // A Clerk id reaching this policy is a programming error and has to say so,
    // or it presents as "that rep just cannot edit anything" and gets debugged
    // for an hour at the wrong layer.
    const seen = [];
    const real = console.warn;
    console.warn = (...a) => seen.push(a.join(' '));
    try {
        mayMutate({ ownerId: 'user_2abcXYZ', callerId: KAREN });
        mayMutate({ ownerId: KAREN, callerId: 'user_2abcXYZ' });
    } finally {
        console.warn = real;
    }
    assert.equal(seen.length, 2, 'both the owner and the caller side must warn');
    assert.ok(seen.every((m) => /not an app user id/.test(m)), `unhelpful warning: ${seen.join(' | ')}`);
});

test('policy — Admin and Manager bypass ownership entirely', () => {
    assert.equal(mayMutate({ ownerId: OTHER, callerId: KAREN, canSeeAll: true }), true);
    assert.equal(mayMutate({ ownerId: OTHER, callerId: null,  canSeeAll: true }), true);
});

test('the two 403s stay distinguishable — ownership and role must not share a message', async () => {
    // Both refusals are 403 and the BODY is the only way to tell which check
    // fired. The delete gate depends on that difference.
    const { OWNERSHIP_FORBIDDEN } = await import('../netlify/functions/_ownership.mjs');
    // requireRole moved from auth.mjs to _roleGate.mjs (§0.151, pure so a suite
    // can run the real gate); auth.mjs re-exports it. The message did not change.
    const gateSrc = readFileSync(new URL('../netlify/functions/_roleGate.mjs', import.meta.url), 'utf8');
    assert.ok(gateSrc.includes('Forbidden: insufficient role'), 'the role gate message moved — update this test and the delete-gate manifest');
    assert.notEqual(OWNERSHIP_FORBIDDEN, 'Forbidden: insufficient role');
});
