// Invitations are real (state §0.165 — Jeff: "All of it"). The invitation feature
// was mostly a mockup: the Pending invites page read rows with a lower-case
// 'invited' status (the invite path stores 'Invited', so it listed none), printed
// made-up figures ("Opened email", "Sent Recently", "in 7d"), and its Revoke only
// hid the row on screen; Delete user removed an invitation's row and left the
// Clerk invitation live; the invite page's expiry, note and MFA switch were never
// sent, and its email preview was invented. Any Manager could also remove any
// member — an Admin's row included, which since §0.163 demotes them.
//
// invitationEntries() is the REAL helper, run here; the screen and the server are
// scanned for the rules tests/integration/invitations.itest.mjs proves end to end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { bundleOf, mount, page } from './helpers/mounted.mjs';
import { invitationEntries } from '../src/Tabs/settings/people/memberStatus.js';
import { INVITE_EXPIRY_DAYS, DEFAULT_INVITE_EXPIRY_DAYS } from '../src/utils/inviteExpiry.js';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const code = (src) => src.split(/\r?\n/).filter((l) => !l.trim().startsWith('//')).join('\n');
const between = (s, start, end) => {
    const a = s.indexOf(start);
    assert.ok(a >= 0, `missing: ${start}`);
    const b = s.indexOf(end, a + start.length);
    assert.ok(b > a, `no end after: ${start}`);
    return s.slice(a, b + end.length);
};

test('invitationEntries: the roster\'s invitations and Clerk\'s pending ones, one entry per address, the newest invitation kept', () => {
    const users = [
        { id: 'u1', email: 'Ann@x.test', active: false, status: 'Invited', clerkUserId: null },     // invited, has a live invitation
        { id: 'u2', email: 'bob@x.test', active: false, status: 'Invited', clerkUserId: null },     // invited, no live invitation
        { id: 'u3', email: 'cat@x.test', active: true, status: 'Active', clerkUserId: 'user_c' },   // a member — never listed
        { id: 'u4', email: 'dee@x.test', active: false, status: 'Deactivated', clerkUserId: 'user_d' },
        { id: 'u5', name: 'Cal', email: '', active: false, status: 'Invited', clerkUserId: null },   // no address — listed by name (§0.407)
        { id: 'u6', name: 'Zed', active: false, status: 'Invited', clerkUserId: null },
        { id: 'u7', name: 'Off', email: '', active: false, status: 'Deactivated' },
    ];
    const invites = [
        { id: 'i1', email: 'ann@x.test', createdAt: 100 },
        { id: 'i2', email: 'ann@x.test', createdAt: 200 },     // Clerk holds two: the newer wins
        { id: 'i3', email: 'eve@x.test', createdAt: 300 },     // made in Clerk's dashboard — no row
    ];
    const e = invitationEntries(users, invites);
    assert.deepEqual(e.map((x) => x.email || x.row.id), ['ann@x.test', 'bob@x.test', 'u5', 'eve@x.test', 'u6'], 'REGRESSION: a pending member with no email is counted and listed nowhere');
    assert.equal(e[0].row.id, 'u1');
    assert.equal(e[0].invite.id, 'i2', 'the newest invitation');
    assert.equal(e[1].invite, null, 'a row with no live invitation still shows — to resend or revoke');
    assert.equal(e[3].row, null, 'an invitation with no row shows too');
    assert.ok(!e.some((x) => x.row && ['u3', 'u4'].includes(x.row.id)), 'REGRESSION: a member or a deactivated row is listed as an invitation');
    assert.deepEqual(invitationEntries([], []), []);
});

test('one list of expiry choices, shared by the screen and the server', () => {
    assert.deepEqual(INVITE_EXPIRY_DAYS, [3, 7, 14, 30]);
    assert.equal(DEFAULT_INVITE_EXPIRY_DAYS, 7);
    const u = code(read('netlify/functions/users.mjs'));
    const s = code(read('src/Tabs/settings/people/UsersDetail.jsx'));
    assert.ok(u.includes("import { INVITE_EXPIRY_DAYS, DEFAULT_INVITE_EXPIRY_DAYS } from '../../src/utils/inviteExpiry.js';"));
    assert.ok(s.includes("import { INVITE_EXPIRY_DAYS } from '../../../utils/inviteExpiry.js';"));
    assert.ok(!/\[\s*3,\s*7,\s*14,\s*30\s*\]/.test(u + s), 'REGRESSION: a second copy of the list');
});

const screen = code(read('src/Tabs/settings/people/UsersDetail.jsx'));

test('the Pending invites page lists the real invitations, with Clerk\'s dates, and nothing invented', () => {
    const page = between(screen, 'const UsersPendingPage = ', '\nconst UsersSeatPage = ');
    assert.ok(page.includes("const res = await dbFetch('/.netlify/functions/users?invitations=pending');"), 'Clerk\'s pending invitations, from the server');
    assert.ok(page.includes('const entries = invitationEntries(settings.users || [], clerkInvites || []);'));
    assert.ok(!page.includes("u.status === 'invited'"), 'REGRESSION: the lower-case status that listed no invitation');
    assert.ok(page.includes('Sent {fmtDate(e.invite?.createdAt)}') && page.includes('`Expires ${fmtDate(e.invite.expiresAt)}`'), 'Clerk\'s sent and expiry dates');
    for (const fake of ['Opened email', 'Expiring soon', 'Reminder cadence', 'accelerep.com/invite', 'Resend all', "sent:'Recently'", "expires:'in 7d'", 'localPending', 'handleCopyLink', 'Edit role']) {
        assert.ok(!page.includes(fake), `REGRESSION: the invented "${fake}" is back`);
    }
});

test('Revoke and Resend are real calls — Revoke withdraws the invitation in Clerk, Resend sends a fresh one', () => {
    const revoke = between(screen, 'const revokeInvite = async ({ email, id }) => {', '\n};');
    assert.ok(revoke.includes("body:JSON.stringify({ action:'revoke-invite', email }),"), 'REGRESSION: Revoke calls nothing again');
    // Moved in §0.264 (the unknown-save rule, Part 5): thrown with whether it is the server's own refusal — its callers say
    // "Could not revoke" only for that, anything else may have revoked it.
    // Moved in §0.271: nothing pending (404 code 'gone') is an earlier Revoke that landed — revoked, its answer unread (null).
    assert.ok(revoke.includes("    if (!res.ok) {\n        const r = await writeRefusalOf(res);\n        if (landedBefore(res.status, r.body)) return null;\n        throw refusalError(r.words, r.heard);   // may have landed (state §0.264)\n    }\n    const answer = await res.json().catch(() => null);"), 'a refusal is shown, in the server\'s words (refusal sweep Part 12) — the body read only after the ok check');
    const resend = between(screen, 'const resendInvite = async (row) => {', '\n};');
    assert.ok(resend.includes("invites:[{ email: row.email, role: row.role || 'User', team: row.team || null, territory: row.territory || null }]"), 'the row\'s role travels with the resend');
    // Moved in §0.264 (the unknown-save rule, Part 5): a per-invite refusal (a 400 with `errors`, no top-level `error`) is
    // said in its row's words, but is not the server's own refusal — it may have sent (heardRefusal decides).
    assert.ok(resend.includes('const heard = heardRefusal(res.status, d) || d.errors?.[0]?.maybeSent === false;'), 'whether the answer is the server\'s own refusal — or its row marked never gone out (§0.406)');
    assert.ok(resend.includes("if (refused) throw refusalError(refused.error || 'Clerk refused the invitation', heard);"), 'a per-invite refusal is shown — the server answers it in `errors`');
    assert.ok(resend.includes('if (!res.ok) throw refusalError(refusalWords(res, d), heard);'), 'any other refusal in the house words, with whether it is the server\'s own');
    const page = between(screen, 'const UsersPendingPage = ', '\nconst UsersSeatPage = ');
    assert.ok(page.includes('const r = await revokeInvite({ email: e.email, id: e.row?.id });'));
    // Since §0.222 the server takes the row's id off the org's lists and answers them; the page applies the answer —
    // the row off the roster, the lists as written — only while the org that asked is still on screen.
    assert.ok(page.includes('const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.222)'));
    // Moved in the §0.249 review's fixes (U): only a list that was read loses the row — an unread one (false) stays unread.
    assert.ok(page.includes('if (!stillOrg(askedOrg)) return;\n                setClerkInvites(prev => Array.isArray(prev) ? prev.filter(inv => inv.email !== e.email) : prev);\n                if (!r) { setActionError(e.email ? REVOKED_UNREAD : REMOVED_UNREAD); return; }\n                setSettings(prev => settingsAfterRemoval(prev, r.removedRowId, r));   // the Pending page\'s revoke'),
        'the roster on screen loses the row the server removed; a landed answer that cannot be read is said (refusal sweep Part 12)');
    assert.ok(!screen.includes('dropRevokedRow'), 'REGRESSION: a screen writes the team list of its own after a revoke');
    assert.ok(page.includes('try { await resendInvite(e.row); await loadInvites(); }'), 'Resend, then Clerk\'s new dates');
    // Moved in §0.264 (the unknown-save rule, Part 5): a row's Resend is held after an answer that proved nothing — a
    // second press would email them again.
    assert.ok(page.includes('{e.row && e.email && <PeopleSecBtn onClick={() => doResend(e)} disabled={heldResends.has(e.email)}>'), 'Resend only for a roster row — an invitation made in Clerk carries no app role');
    assert.ok(page.includes('if (busyEmail || heldResends.has(e.email)) return;'), 'a held Resend sends nothing (state §0.264)');
    assert.ok(page.includes('if (unknownOf(err)) setHeldResends(prev => new Set(prev).add(e.email));'), 'held only after an answer that proved nothing (state §0.264)');
});

test('an invited member is revoked, not deleted — on the row menu and the profile', () => {
    assert.ok(screen.includes("u.status === 'Invited' && { label: u.email ? 'Revoke invite' : 'Remove', action: () => {"), 'REGRESSION: the row menu offers Delete user for an invitation');
    assert.ok(screen.includes("u.status !== 'Invited' && { label:'Delete user', danger: true, action: () => {"));
    const menu = between(screen, "{ label: u.email ? 'Revoke invite' : 'Remove', action: () => {", '}},');
    assert.ok(menu.includes('const r = await revokeInvite(u);'));
    assert.ok(menu.includes('}, false);'), 'the plain confirm — revoking deletes no member');
    assert.ok(screen.includes("{status === 'Invited' ? ("), 'the profile branches on the status');
    assert.ok(screen.includes("<PeopleSecBtn onClick={handleRevokeInvite}>{user.email ? 'Revoke invite' : 'Remove'}</PeopleSecBtn>"));
    const handler = between(screen, 'const handleRevokeInvite = () => {', '\n    };');
    assert.ok(handler.includes('const r = await revokeInvite(user);'));
    assert.ok(handler.includes('}, false);'));
});

test('the invite page sends the expiry it shows, reports refusals, and carries nothing that is never sent', () => {
    // The page after it is the Export page since the mockup Import page went (§0.167).
    const invitePage = between(screen, 'const UsersInvitePage = ', '\nconst UsersExportPage = ');
    assert.ok(invitePage.includes('expiresInDays: expiry }));'), 'REGRESSION: the chosen expiry is not sent');
    assert.ok(invitePage.includes('<select style={sel} value={expiry} onChange={e=>setExpiry(Number(e.target.value))}>'));
    assert.ok(invitePage.includes('{INVITE_EXPIRY_DAYS.map(n=><option key={n} value={n}>{n} days</option>)}'));
    assert.ok(invitePage.includes('a link that lasts ${expiry} days.'), 'the subtitle says the expiry chosen — it promised 7 and Clerk gave 30');
    for (const dead of ['requireMfa', 'setNote', 'Personal note', 'Email preview', 'noreply@accelerep.com', '7-day']) {
        assert.ok(!invitePage.includes(dead), `REGRESSION: "${dead}" is back — it was never sent`);
    }
    assert.ok(invitePage.includes('const failed = Array.isArray(d.errors) ? d.errors : [];') && invitePage.includes('if (failed.length) throw new Error('), 'REGRESSION: a refused address is dropped and the screen says "Sent!"');
    assert.ok(invitePage.includes('const sent = Array.isArray(d.invited) ? d.invited : [];') && invitePage.includes('if (sent.length) setSettings(prev => {'), 'the new invitations join the roster on screen');
    assert.ok(invitePage.includes("const pendingToday = (settings.users || []).filter(u => u.name && memberStatus(u) === 'Invited').length;"));
    assert.ok(invitePage.includes("{ label:'Pending today', value:pendingToday },"), 'REGRESSION: "Pending today" is a literal again');
    assert.ok(!screen.includes("sub:'expires in 7d'"), 'REGRESSION: the seat card promises a 7-day expiry');
});

const server = code(read('netlify/functions/users.mjs'));

test('the server: the pending list and the revoke are an Admin\'s, scoped to the caller\'s org, and the revoke fails closed', () => {
    assert.ok(server.includes("const list = await clerk.organizations.getOrganizationInvitationList({ organizationId: orgId, status: ['pending'], limit: 500 });"), 'the CALLER\'s org, never one from the request');
    // Who may read the pending list is run (tests/gates/answers.mjs — every role but an Admin refused alike since §0.406).
    const rev = between(server, "if (data.action === 'revoke-invite') {", "if (data.action === 'invite') {");
    assert.ok(rev.includes("if (userRole !== 'Admin') {\n                    return { statusCode: 403, headers, body: JSON.stringify({ error: 'Only an Admin can revoke an invitation.' }) };"), 'REGRESSION: a Manager revokes');
    assert.ok(rev.includes("const email = String(data.email || '').trim().toLowerCase();"), 'REGRESSION: an address in another case revokes nothing');
    assert.ok(rev.includes("const [row] = await membersAt(orgId, email);"), 'this org\'s row, the address in any case');
    assert.ok(rev.includes('if (row && row.clerkUserId) {'), 'REGRESSION: a member who has joined is "revoked"');
    assert.ok(rev.includes("await clerk.organizations.revokeOrganizationInvitation({ organizationId: orgId, invitationId: inv.id, requestingUserId: userId });"));
    assert.ok(rev.includes("return { statusCode: 502, headers, body: JSON.stringify({ error: 'Clerk did not revoke the invitation, so it may still be live. Try again.' }) };"), 'REGRESSION: a refused revoke goes on to remove the row');
    assert.ok(rev.includes('const removeRow = isOpenInvitationRow(row);'));
    assert.ok(rev.includes('revokedOff = await removeWithLists(orgId, [row.id], db.delete(users).where(and(eq(users.id, row.id), eq(users.orgId, orgId))));'), 'the invitation\'s row goes, its id off the lists with it (§0.222)');
    assert.ok(rev.includes("await writeAudit(orgId, 'user.invite_revoked',"), 'audited');
});

test('the server: removing a member is an Admin\'s and never one\'s own; an invitation not yet accepted is revoked, not deleted', () => {
    const del = between(server, "const id = event.queryStringParameters?.id;", "const deletedOff = await removeWithLists(");
    assert.ok(del.includes("if (userRole !== 'Admin') {\n                return { statusCode: 403, headers, body: JSON.stringify({ error: 'Only an Admin can remove a member.' }) };"), 'REGRESSION: a Manager removes a member — an Admin\'s row demotes them');
    assert.ok(del.includes('if (deletedRow.clerkUserId && deletedRow.clerkUserId === userId) {'), 'REGRESSION: an Admin removes themselves');
    assert.ok(del.includes('if (isOpenInvitationRow(deletedRow) && flatten(deletedRow).email) {'), 'REGRESSION: deleting an invitation\'s row leaves its invitation live');
});

test('the server: an invitation\'s expiry is one of the screen\'s choices and reaches Clerk', () => {
    assert.ok(server.includes('const days = invite.expiresInDays ?? DEFAULT_INVITE_EXPIRY_DAYS;'));
    assert.ok(server.includes('if (!INVITE_EXPIRY_DAYS.includes(days)) {'), 'REGRESSION: any expiry reaches Clerk');
    assert.ok(server.includes('expiresInDays:  days,'), 'REGRESSION: the expiry is not sent — every link lasts Clerk\'s 30 days');
    assert.ok(server.includes("await writeAudit(orgId, 'user.invited', results[results.length - 1]?.id || email,"), 'REGRESSION: an invitation — access and a role — is not audited');
});

test('an invitation not yet accepted: one predicate, and the sync does not call it drift', () => {
    const lib = read('netlify/functions/_lib.mjs');
    assert.ok(lib.includes("    return !!row && !row.clerkUserId && /^invited$/i.test(row.profile?.status || '');"));
    const sync = code(read('netlify/functions/users-sync.mjs'));
    assert.ok(sync.includes('.filter((r) => !isOpenInvitationRow(r))'), 'REGRESSION: a pending invitation is reported as "in Accelerep, not in Clerk"');
});

// ── the screens mounted (state §0.407) ──────────────────────────────────────
page();
globalThis.window.__getClerkToken = async () => 't';
const B = bundleOf(`export { UsersDetail } from './src/Tabs/settings/people/UsersDetail.jsx';
export { AuditDetail } from './src/Tabs/settings/audit/AuditDetail.jsx';
export { AppProvider } from './src/AppContext.jsx';
export { setRequestOrg } from './src/utils/storage.js';
export { useState } from 'react';`);
B.setRequestOrg('org_a');
const answerOf = (status, b) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => b, text: async () => JSON.stringify(b), clone() { return this; } });
const opened = (Screen, { users = [], server }) => {
    const did = { sent: [], asked: [] };
    globalThis.fetch = async (url, o = {}) => { const at = String(url).replace(/^.*functions\//, ''), method = o.method || 'GET', body = o.body ? JSON.parse(o.body) : null; const r = server(at, method, body); if (method !== 'GET' && !at.startsWith('users-sync')) did.sent.push([method, at, body]); return r; };
    const App = () => {
        const [settings, setSettings] = B.useState({ users });
        did.users = settings.users;
        return createElement(B.AppProvider, { value: { settings, setSettings, showConfirm: (words, yes) => { did.asked.push(words); did.yes = yes; } } }, createElement(Screen, { settings, onBack() {} }));
    };
    const s = mount(() => createElement(App));
    return { s, did };
};
const closeOf = (s, words) => { const box = s.all((n) => n.type === 'div' && n.children.some((c) => c.type === 'button' && c.props['aria-label'] === 'Close') && s.textOf(n).includes(words)); assert.equal(box.length, 1, `one ✕ beside “${words}”`); return box[0].children.find((c) => c.type === 'button'); };

test('a pending member with no email is on the Pending invites page by name: no Resend, a Remove that takes the row off by its id, and a refusal said beside a ✕ — MOUNTED', async () => {
    const users = [{ id: 'usr_ed', name: 'Ed Email', email: 'ed@x.test', active: false, status: 'Invited' }, { id: 'usr_no', name: 'Nora None', email: '', active: false, status: 'Invited' }];
    let refuse = true;
    const { s, did } = opened(B.UsersDetail, { users, server: (at, method) => (at === 'users?invitations=pending' ? answerOf(200, { invitations: [] })
        : method === 'DELETE' ? (refuse ? answerOf(403, { error: 'Only an Admin can remove a member.' }) : answerOf(200, { success: true, lists: {}, revs: {} })) : answerOf(200, {})) });
    await s.turns(12);
    s.press(s.one((n) => n.type === 'button' && /^Pending invites/.test(s.textOf(n)), 'Pending invites')); await s.turns(12);
    const text = s.text();
    assert.ok(text.includes('2 pending') && text.includes('Nora None') && text.includes('No email address'), `REGRESSION: counted and listed nowhere — ${text}`);
    const presses = s.all((n) => n.type === 'button').map((n) => s.textOf(n)).filter((w) => ['Resend', 'Revoke', 'Remove'].includes(w));
    assert.deepEqual(presses, ['Resend', 'Revoke', 'Remove'], 'a Resend only where there is an address');
    s.press(s.button('Remove'));
    assert.match(did.asked[0], /^Remove Nora None\? They have no email address/);
    await did.yes(); await s.turns(12);
    assert.deepEqual(did.sent, [['DELETE', 'users?id=usr_no', null]]);
    assert.ok(s.text().includes('Only an Admin can remove a member.'));
    s.press(closeOf(s, 'Only an Admin can remove a member.'));
    assert.ok(!s.text().includes('Only an Admin can remove a member.'));
    refuse = false;
    await did.yes(); await s.turns(12);
    assert.deepEqual([did.users.map((u) => u.id), s.text().includes('Nora None')], [['usr_ed'], false]);
});

test('a member\'s page says who can change their address: the member once they have joined, never one who has not signed in (§0.407) — MOUNTED', async () => {
    const says = async (more) => {
        const { s } = opened(B.UsersDetail, { users: [{ id: 'usr_ed', name: 'Ed Email', email: 'ed@x.test', role: 'User', ...more }], server: () => answerOf(200, {}) });
        await s.turns(12);
        s.press(s.one((n) => n.type === 'button' && s.textOf(n) === '⋯', 'the row menu')); s.press(s.button('View profile')); await s.turns(12);
        return ['Only they can change it', 'No sign-in is linked yet', 'if they are reactivated', 'revoke their invitation', 'No email address', 'Their sign-in has no email address', 'Revoke invite'].filter((w) => s.text().includes(w));
    };
    assert.deepEqual(await says({ clerkUserId: 'user_ed', active: true, status: 'Active' }), ['Only they can change it']);
    assert.deepEqual(await says({ clerkUserId: null, active: true }), ['No sign-in is linked yet']);
    assert.deepEqual(await says({ clerkUserId: 'user_n', email: '' }), ['Their sign-in has no email address'], 'REGRESSION: an address that is not there called the one they sign in with');
    assert.deepEqual(await says({ clerkUserId: null, active: false, status: 'Deactivated' }), ['if they are reactivated'], 'one a restore brought back may have signed in for years');
    for (const more of [{ active: true }, { active: false, status: 'Invited' }]) assert.deepEqual(await says({ clerkUserId: null, email: '', ...more }), ['No email address'], 'REGRESSION: an address that is not there called theirs');
    assert.deepEqual(await says({ clerkUserId: null, active: false, status: 'Invited' }), ['revoke their invitation', 'Revoke invite']);
});

test('the Users list\'s and the Audit log\'s refusals each close by their ✕ — MOUNTED', async () => {
    const list = opened(B.UsersDetail, { users: [{ id: 'usr_no', name: 'Nora None', email: '', active: false, status: 'Invited' }], server: (at, method) => (method === 'DELETE' ? answerOf(403, { error: 'Not yours.' }) : answerOf(200, {})) });
    await list.s.turns(12);
    list.s.press(list.s.one((n) => n.type === 'button' && list.s.textOf(n) === '⋯', 'the row menu'));
    list.s.press(list.s.button('Remove')); await list.did.yes(); await list.s.turns(12);
    list.s.press(closeOf(list.s, 'Not yours.'));
    assert.ok(!list.s.text().includes('Not yours.'));
    const dest = { id: 'asd_1', name: 'SIEM', url: 'https://intake.example.com/v1', fmt: 'JSON', paused: false, failures: 0, deliveredCount: 0 };
    const audit = opened(B.AuditDetail, { server: (at, method) => (method !== 'GET' ? answerOf(403, { error: 'Not yours.' }) : answerOf(200, at.startsWith('audit-log') ? { entries: [] } : { destinations: [dest] })) });
    await audit.s.turns(12);
    audit.s.press(audit.s.button('Pause')); await audit.s.turns(12);
    audit.s.press(closeOf(audit.s, 'Not yours.'));
    assert.ok(!audit.s.text().includes('Not yours.'));
});
