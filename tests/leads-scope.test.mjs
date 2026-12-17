// The Mine scope on Leads is STRICTLY owned-by-me (Jeff's call, 1 Sep, made
// on the first rep-path browser pass): since §0.356 (B6, Q3 A) the rule's
// `isOwnedBy(l, myIdHere, { orgId: activeOrgId })` — the null guard is the rule's
// own (recordOwner.js: no member, or no owner, is never a match).
//
// Two ways this dies silently, both pinned here as source assertions because
// the rule lives in client code the mutation harness can only see through a
// unit suite (§18b23):
//
//   1. The filter reverts to the pre-1-Sep shape (`!l.ownerId ||`), which
//      folded UNASSIGNED rows into Mine and made Mine identical to All in an
//      org where no other rep owns anything — the finding of that first pass.
//   2. The `!!l.ownerId` null-guard is dropped (§18b22): during the ?me=true
//      load window currentUserId is null, and a bare `l.ownerId ===
//      currentUserId` hands every unassigned row to the null caller via
//      null === null.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/Tabs/LeadsTab.jsx', import.meta.url), 'utf8');

test('Mine scope is strictly owned-by-me — the rule\'s isOwnedBy, in the org — exactly once (state §0.356)', () => {
    const strict = src.split('.filter(l => isOwnedBy(l, myIdHere, { orgId: activeOrgId }))').length - 1;
    assert.equal(strict, 1, 'the Mine filter must be `isOwnedBy(l, myIdHere, { orgId: activeOrgId })`, exactly once');
    assert.ok(!src.includes('isMineOrOpen'), 'REGRESSION: Leads\' Mine folds the open pool in — it is only yours (Q3 A)');
    // The normalised lead carries its org, or the org check fails every lead closed and Mine is empty.
    assert.equal(src.split("    orgId:    l.orgId      || null,").length - 1, 1, 'REGRESSION: norm drops the org — Mine shows no lead');
});

test('the permissive pre-1-Sep Mine shape (unassigned folded in) must not return', () => {
    assert.equal(src.includes('!l.ownerId || l.ownerId === currentUserId'), false,
        'Mine must not include unassigned rows — they live under All, the Unassigned chip and the triage lane');
});

test('the Mine filter never keys on the display name (§18b22)', () => {
    assert.equal(src.includes('l.assignee === currentUser'), false,
        'scope must key on ownerId, never on assignee — two users sharing a name must not share a scope');
});

// ── Auto-assign all is role-gated ────────────────────────────────────────────
// Found by Karen's rep-path pass (1 Sep): the button rendered for a rep. When
// this gate landed the server still honored each individual PUT (reps could
// edit unassigned rows — claiming), so the client gate was the ONLY gate.
// Since §0.58 the server refuses rep ownership writes too (below); this button
// gate remains as the UX half — a rep must not be offered a control whose
// every click the server will now 403.

test('the Auto-assign all button is gated on canDistribute, exactly once', () => {
    const gated = src.split('{canDistribute && (').length - 1;
    assert.equal(gated, 1, 'mass distribution renders only for Admin/Manager (canSeeAll)');
    assert.equal(src.includes('canDistribute={canSeeAll}'), true,
        'the gate must key on the shared canSeeAll predicate, not a re-derived role check');
});

// ── Assignment is a MANAGED action on the SERVER (§0.58, 2 Sep) ──────────────
// Jeff's call: only Admin/Manager change lead ownership — reps do not assign,
// not even to themselves; claiming goes through the request flow. Since §0.365
// the gate is the owner rule's (src/utils/ownerDecide.js, gate 'lead'): the PUT
// refuses a rep any owner but the stored one, by id — a name the lead holds is
// never asked, and a name that names no member is refused, never written as a
// label (the display-name spoof the string half caught: a name that resolves to
// nobody on an unassigned row). The rule runs in tests/owner-decide.test.mjs
// (R-lead); behavior against the real endpoint is tests/integration/leads.itest.mjs
// and tests/integration/owner-ids.itest.mjs; these source assertions hold the
// wiring for the mutation harness.

const leadsSrc = readFileSync(new URL('../netlify/functions/leads.mjs', import.meta.url), 'utf8');

test('the server assignment gate exists, role-scoped, exactly once', () => {
    const gate = leadsSrc.split("const owner = await ownerDecided({ entity: 'lead', sent: data, stored: existing, orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), gate: 'lead' });").length - 1;
    assert.equal(gate, 1, 'leads.mjs PUT must refuse ownership changes from non-canSeeAll callers');
});

test('the server gate refuses a rep any owner but the stored one — a name that names nobody refused, never a label', () => {
    const put = leadsSrc.slice(leadsSrc.indexOf("if (event.httpMethod === 'PUT') {"));
    const decided = put.indexOf("gate: 'lead' });");
    const answered = put.indexOf('if (refusal) return refusal;', decided);
    const written = put.indexOf('if (owner.write) Object.assign(clean, owner.write);');
    assert.ok(decided > 0 && answered > decided && written > answered, 'refused before anything is written');
    assert.ok(!/ownerIdForUpdate|sameName|sameOwner/.test(leadsSrc), 'the old name compare is gone (the ledger entry it held, retired §0.365)');
});

test('the CREATE gate exists — a rep may not name someone else on POST', () => {
    const gate = leadsSrc.split("const owner = await ownerDecided({ entity: 'lead', sent: data, orgId, clerkUserId: userId, canSeeAll: canSeeAll(userRole), gate: 'lead' });").length - 1;
    assert.equal(gate, 1, 'the single POST must refuse a non-canSeeAll caller naming anyone but themselves');
});

test('the explicit-blank pool seed is canSeeAll-only and mention-keyed', () => {
    // The rule's create step (ownerDecide.js decideOwner step 3): gate 'lead', canSeeAll, the key PRESENT and blank.
    const rule = readFileSync(new URL('../src/utils/ownerDecide.js', import.meta.url), 'utf8');
    assert.equal(rule.includes("if (gate === 'lead' && canSeeAll && has(sent, nameKey)) return { write: { ownerId: null, [nameKey]: null } };"), true,
        'an ABSENT key must keep caller-owns-what-they-create; only a canSeeAll caller\'s PRESENT-and-blank key seeds the pool');
    assert.ok(leadsSrc.includes('const newRow = { ...cleanPost, ...scoredPost, ...owner.write };'), 'the decided owner onto the row inserted');
});
