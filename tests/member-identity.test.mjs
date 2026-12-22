// A member's save changes a member this org holds, never takes the login link or
// the status, and a Manager's reaches only a Sales Rep's row (state §0.202, guide
// §18b95). Read in code, 15 Oct (batch 4b-2's map, then its review): the users
// PUT checked no target role — though delete and deactivate did (§0.164, §0.165)
// — and wrote the clerkUserId and status its body sent, so a Manager could unlink
// an Admin (who then reads as a rep), re-address a not-yet-joined Manager's row
// and invite the new address into that role, or switch a deactivated member back
// on; a Manager's re-invitation did that last for an Admin's row too; a PUT of an
// id this org does not hold inserted a member; a create stored any link; the
// member's own save re-inserted a removed member; and an Admin's profile page
// re-sent `active` as loaded. The behaviour runs against the real test database
// in tests/integration/member-identity.itest.mjs; these scans pin it where the
// mutation harness can reach it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PAGE_FIELDS } from '../src/utils/memberSave.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const code = (src) => src.split(/\r?\n/).filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*')).join('\n');
const between = (s, from, to) => {
    const a = s.indexOf(from);
    assert.ok(a > -1, `missing: ${from}`);
    const b = s.indexOf(to, a + from.length);
    assert.ok(b > -1, `missing after it: ${to}`);
    return s.slice(a, b);
};
const order = (s, ...parts) => {
    let at = -1;
    for (const p of parts) {
        const i = s.indexOf(p, at + 1);
        assert.ok(i > at, `out of order or missing: ${p}`);
        at = i;
    }
};

const U = () => code(read('netlify/functions/users.mjs'));

test('the merge keeps the stored login link, status and access, whatever the body says — every PUT (an Admin\'s, a Manager\'s, the member\'s own) builds its row through it; access changes only by the Deactivate / Reactivate request', () => {
    const u = U();
    assert.ok(u.includes("    const isAccessChange = (data) => 'active' in data && Object.keys(data).every((k) => k === 'id' || k === 'active');"));
    const merge = between(u, '    const mergeForUpdate = (data, existing, { own = false } = {}) => {', '\n    };');   // moved in §0.406 (a save writes what it changes); run in tests/member-field-writes.test.mjs
    order(merge,
        '            ...flatten(existing), ...data,',
        '            clerkUserId: existing.clerkUserId || null,',
        '            status:      existing.profile?.status || null,',
        '            active:      isAccessChange(data) ? data.active : existing.active,',
        '            ...Object.fromEntries(kept.map((k) => [k, existing.profile?.[k] ?? null])),');   // the quota plans, the calls and what is the member's own
});

test('a create stores no login link, status or access — a member starts on; a sign-in by its email, or an Admin\'s sync, links it', () => {
    assert.ok(U().includes('                const clean = withRole(sanitize({ ...data, status: null, active: true, id: newUserId(), clerkUserId: null }), createRole);'),
        'REGRESSION: a create stores the login link, the status or the access it is sent');
});

test('every sanitize() in users.mjs is one of those known — each says where its login link comes from', () => {
    const u = U();
    // Every mention outside a comment — a call however it is spelled or broken, or the
    // function handed on as a value (rows.map(sanitize), sanitize.call): the line each is on.
    const calls = u.split('\n').filter((l) => /\bsanitize\b/.test(l)).map((l) => l.trim());
    assert.deepEqual(calls, [
        'const sanitize = (data) => ({',                                                                             // the definition
        "const asRead = (row, data, flat = flatten(row)) => ({ ...sanitize(flat), ...('email' in data && flat.email && data.email !== flat.email ? { email: flat.email } : {}) });",   // what a save changes is read against this (§0.406): it is never written
        'const clean = sanitize(mergeForUpdate(own, mine, { own: true }));',                                         // … the merge's
        'const row = await upsertUser(withRole(sanitize({',                                                          // an invitation: no body spread, no link
        'const clean = withRole(sanitize({ ...data, status: null, active: true, id: newUserId(), clerkUserId: null }), createRole);',   // a create: none
        'const clean = sanitize(mergeForUpdate(data, before));',                                                     // … the merge's
    ], 'a new sanitize() — decide its clerkUserId (the stored one, the caller\'s, or null), then list it here');
    const invite = between(u, '                            const row = await upsertUser(withRole(sanitize({', '}), invite.role || \'User\'));');
    assert.ok(!/\.\.\.|clerkUserId/.test(invite), 'the invitation\'s row is built field by field — no body spread, no link');
});

test('the PUT asks for its member first: none in this org is a 404, and a Manager reaches only a Sales Rep\'s row (403) — before anything is merged or written', () => {
    const put = between(U(), "        if (event.httpMethod === 'PUT') {", "        if (event.httpMethod === 'DELETE') {");
    order(put,
        "            if (!data.id || typeof data.id !== 'string') {",
        "                return { statusCode: 400, headers, body: JSON.stringify({ error: 'id is required' }) };",
        "            if ('active' in data && typeof data.active !== 'boolean') {",
        "                return { statusCode: 400, headers, body: JSON.stringify({ error: 'active must be true or false.' }) };",
        '            const [before] = await db.select().from(users)',
        '                .where(and(eq(users.id, data.id), eq(users.orgId, orgId)));',
        '            if (!before) {',
        "                return { statusCode: 404, headers, body: JSON.stringify({ error: 'That member is not in your organization — they may have been removed. Reload and try again.' }) };",
        "            if (userRole !== 'Admin' && before.role !== 'User') {",
        "                return { statusCode: 403, headers, body: JSON.stringify({ error: 'Only an Admin can change a member who is not a Sales Rep.' }) };",
        '                const clean = sanitize(mergeForUpdate(data, before));',
        '                const result = await saveMember(data.id, set);',
        '                if (!result) {',
        "                    return { statusCode: 404, headers, body: JSON.stringify({ error: 'That member is not in your organization — they may have been removed. Reload and try again.' }) };");
});

test('a save is an update of this org\'s row — never an insert; a create still inserts; a taken email is EMAIL_DUPLICATE from either', () => {
    const u = U();
    order(between(u, '    const saveMember = async (id, set) => {', '\n    };'),
        'await db.update(users).set(set).where(and(eq(users.id, id), eq(users.orgId, orgId))).returning();',
        '            invalidateRoster(orgId);',
        '        } catch (err) { throw emailRefused(err); }');
    assert.ok(u.includes("const emailRefused = (err) => (isEmailTaken(err) ? Object.assign(new Error(EMAIL_TAKEN), { code: 'EMAIL_DUPLICATE' }) : err);"));
    order(between(u, '        const upsertUser = async (clean) => {', "        if (event.httpMethod === 'POST') {"),
        '                    .insert(users)',
        '                        target: users.id, setWhere: eq(users.orgId, orgId),',
        '                throw emailRefused(err);');
    assert.equal((u.match(/saveMember\(data\.id, set\)/g) || []).length, 2, 'the PUT and the member\'s own save');
});

test('a taken email is one test, said one way: the driver\'s 23505, on the email — never the wrapper\'s SQL text', () => {
    const u = U();
    order(between(u, '    const isEmailTaken = (err) => {', '    };'),
        '        const pg = err?.cause || err;',
        "        const unique = err?.code === '23505' || pg?.code === '23505' || /duplicate key value violates unique constraint/i.test(pg?.message || '');",
        "        return unique && /email/i.test([pg?.constraint, pg?.detail, pg?.message].filter(Boolean).join(' '));");
    assert.ok(read('netlify/functions/_memberAddress.mjs').includes("export const EMAIL_TAKEN = 'A user with that email address already exists in this organization. Please use a different email.';"));
    assert.equal((u.match(/isEmailTaken\(err\)/g) || []).length, 1, 'emailRefused, which upsertUser and saveMember throw');
});

test('the member\'s own save is update-only: a row removed since the caller cache read it is a 404, never inserted again; a taken email is the 409', () => {
    const self = between(U(), "    if (event.httpMethod === 'PUT' && event.queryStringParameters?.me === 'true') {", '    const wholeOrgReader = ');
    assert.ok(!self.includes('.insert(users)'), 'REGRESSION: the self-save inserts a row');
    order(self,
        '            if (!mine) return removed;',
        '            const saved = await saveMember(data.id, set);',
        '            if (!saved) return removed;',
        '            return { statusCode: 200, headers, body: JSON.stringify({ user: flatten(saved) }) };',
        "            if (err.code === 'EMAIL_DUPLICATE') return { statusCode: 409, headers, body: JSON.stringify({ error: err.message, field: 'email' }) };");
});

test('a Manager\'s invitation to an address a member holds only resends a Sales Rep\'s open invitation — asked before Clerk is called', () => {
    const inv = between(U(), "            if (data.action === 'invite') {", "            const createRole = data.userType || data.role || 'User';");
    order(inv,
        '                    if (newRow && !rowName) {',
        "                    if (userRole !== 'Admin') {",
        '                        const held = await membersAt(orgId, email);',   // in any case (state §0.406; run in tests/first-sign-in.test.mjs)
        "                        if (held.some((r) => !(isOpenInvitationRow(r) && r.role === 'User'))) {",
        "                            refuse(email, 'Only an Admin can invite an address a member of this organization already holds. A Manager can only resend a Sales Rep\\'s open invitation.');",
        '                            continue;',
        '                    try {',
        '                        await clerk.organizations.createOrganizationInvitation({',
        "                                .set({ profile: profileWith({ status: 'Invited' }), updatedAt: new Date() })");
});

test('the member profile page (Settings → Users) sends what it edits — never access (active, status) or the login as loaded, nor the member\'s pins', () => {
    const s = code(read('src/Tabs/settings/people/UsersDetail.jsx'));
    const profile = between(s, 'const UserProfilePage = ', 'export const UsersDetail = ');
    // Only what changed (state §0.211): the body is the page's changed fields (memberSave.js), never the form.
    // Moved in §0.407: the save's body is sendSave; handleSave runs one of them at a time.
    order(between(profile, '    const sendSave = async ({ user, form, listOwed, settings }) => {', '\n    };'),
        'const changes = memberChanges(user, form);',
        'const toSave = { id: user.id, ...changes };',
        "body:JSON.stringify(toSave) });");
    assert.ok(!/JSON\.stringify\(\{?\s*\.\.\.form/.test(profile), 'the form as loaded is never what is sent');
    for (const k of ['active', 'status', 'clerkUserId', 'pinnedReports']) {
        assert.ok(!PAGE_FIELDS.includes(k), `REGRESSION: a save sends ${k} as loaded (memberSave.js PAGE_FIELDS)`);
    }
});

test('the Sales Manager tab: no Annual / Quarterly switch saves every member any more (state §0.203), and a refused save shows the server\'s words, naming the member', () => {
    const m = code(read('src/Tabs/SalesManagerTab.jsx'));
    assert.ok(!m.includes('setAllQuotaMode') && !m.includes('quotaMode'), 'the per-member mode and its switch are gone: a plan per fiscal year, one checked save');
    // Moved in §0.371: one sender, run in refusal-sweep (Part 12 fixes, S2 and F4) — its words name the member.
    assert.ok(between(m, '    const sendForecastCall = async (askedOrg, userId, quarter, patch) => {', '\n    };').includes("const who = rep.name || 'A member'"));
});
