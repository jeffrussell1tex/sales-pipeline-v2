<!-- The rep-deals rule (Jeff, 13 Dec: "Rep-deals rule" — OPEN_ITEMS "Left by §0.328" (c), docs/OPEN_ITEMS.md:3369): the design, 13 Dec 2026, over 9db2ef6, REVISED after the critique the same day. Read only: nothing edited, no server started, no database write. Inputs: docs/design/rep-deals/MAP.md (159 findings, each upheld by two skeptics, plus a census), four part-designers (the rule; the screens; the data and the server; tests, docs and rollout) and a critique (three critics, 42 findings: 41 upheld by both skeptics, 1 split and folded in, none refuted — §10). The data part ran four more SELECT-only counts on the app database (scripts in C:\Users\jeffr\AppData\Local\Temp\claude\s\846651497837\scratchpad\repdeals-census*.mjs). Every file:line below was read on disk by the part that cites it. Lines marked "(map)" come from MAP.md and were not read again. Lines marked "(critique)" come from an upheld critique finding (both skeptics read them) and were not read again by the reviser. Lines marked "(re-read, revision)" were read again on disk for this revision: spiff-claims.mjs:13-52, :114-144; TasksTab.jsx:266-281; HomeTab.jsx:162, :198, :277, :337, :375, :420, :487-511, :957; opportunities.mjs:15, :531-568 (grep); the "Mine" filters AccountsTab.jsx:681, ContactsTab.jsx:667, LeadsTab.jsx:1143, PipelineTab.jsx:377, TasksTab.jsx:273 (grep). The screen files live under src/Tabs/. Anything not read is labelled unverified. -->

# Design: which records are a member's is one rule — their owner id, on every screen and job; a name is only a label

**Tree at session start:** `?? p1.tmp.mjs` and `?? docs/design/rep-deals/` are untracked. Per CLAUDE.md that is a finding, not noise.

## 1. The problem (from the map)

The app decides "whose is this record" in four ways. They disagree.

**By owner id (`ownerId`, the `usr_` app id).** These already decide by id:
- the digest (digest.mjs:404-416);
- the alerts (pipeline-alerts.mjs:270);
- the deal emails and SMS (_dealMail.mjs:13-16);
- the task reminders, through `ownedBy` (_jobRoster.mjs:127-130, one caller, task-reminders.mjs:194);
- a rep's server read scope (roles.js:83-84);
- scheduled reports;
- Pipeline, Accounts, Contacts and Tasks "Mine" (PipelineTab.jsx:377-378, AccountsTab.jsx:681, ContactsTab.jsx:667, TasksTab.jsx:273-279 — re-read, revision);
- Leads "Mine" (LeadsTab.jsx:1143-1144).

**By the stored display name, compared exactly (`===`).** About 60 sites. The main ones:
- **Home:**
  - `myOpps` = `visibleAllPipelines.filter(o => !o.salesRep || o.salesRep === currentUser)` (HomeTab.jsx:420, re-read 13 Dec and in revision);
  - `myActivities` (:448, re-read);
  - a hand-summed quota card (:411-427) instead of `quarterAttainment`;
  - `QuotaBar` capped at 100 (:44-72).
- **Reports:**
  - the role gate (ReportsTab.jsx:163-213, including `o.salesRep || o.assignedTo || o.accountOwner`);
  - the slicers (:237-245);
  - the leaderboard (:921-968);
  - the scorecard (:3790-3856);
  - history (:6082);
  - the timeline;
  - Email to owner (:6271);
  - the rep picker (:223-226).
- **Sales Manager:** :49 (re-read: `o.salesRep === rep.name || o.assignedTo === rep.name`), :70, :86, :465, :917, :1417.
- **App.jsx:**
  - `applyViewingFilter` (:870-878; :870 re-read);
  - `visibleTasks` (:895-901);
  - `isRepVisible` (:826-829, re-read — matches by `managedReps` names);
  - mentions (:2140).
- **Pipeline:** the rep and team filter (PipelineTab.jsx:535-543).
- **Accounts:** the owner filter (AccountsTab.jsx:764).
- **Report helpers:**
  - the report engine's dimensions (reportQuery.js:80/:106/:122/:136);
  - reportScope.js (its member side too: :30-31 `u.team === team` / `u.territory === territory`, :90 `reps.has(u.name)` — critique);
  - pipelineReport.js `teamQuotaFor` (:46-51, `reps.has(u.name)` over `repsForSlice` — critique) and the dead `openPipelineByRep` (:128-133, keyed by `o.salesRep`, imported at ReportsTab.jsx:18 and called by nothing in src — critique, MAP.md:419);
  - repDeals.js `dealRepOf`;
  - reportPrompt.js:312-323.
- **Server, by name:**
  - the Manager narrowing (roles.js:86-87, re-read: `!deal.salesRep || reps.includes(deal.salesRep)`);
  - `_jobRoster.mjs:84` `managerOf` (`managerByRep.get(rep.name)`, built at :56-57 — critique).
- **Other records keyed by name:**
  - SPIFF claims (`spiff_claims` has `repName` only — spiff-claims.mjs:18-24, re-read, revision);
  - `recommendation_log.repName`;
  - public-api.mjs's rep filters;
  - automation conditions on `sales_rep` / `assigned_to`;
  - merge.mjs's owner pick;
  - dealNotes' legacy author fallback;
  - LeadsTab's assign by name.

**By a field the record does not have.**
- Opportunities have no `assigned_to` column (schema.ts:172-232, map data-1), and no `closeDate` column (tests/deal-fields.test.mjs:182 asserts it; :220 holds `o.forecastedCloseDate || o.closeDate` as a fallback — critique).
- Activities have no `salesRep`.
- So every `|| o.assignedTo` and every `a.salesRep` reads nothing.

**"Unassigned" means five things:**
- Home counts it as every rep's.
- Reports counts it as nobody's.
- Pipeline, Accounts, Contacts and Tasks "Mine" count it as everyone's, by id.
- Leads Mine counts it as nobody's.
- A narrowed Manager's screen hides it while the server shows it. The digest and alerts count it as nobody's.

**Why names break:**
- A member rename (users.mjs) writes only the users row. Records keep the old name, and so does `managedReps`.
- Writes derive `ownerId` from the typed name (`resolveOwnerId`, _lib.mjs:331: case- and space-insensitive, null when no one matches, 409 when two do). Screens compare names exactly; the server compares loosely.
- The deal window's Sales Rep and TaskRail's assignee are free text, so a name can be stored with `ownerId` null.
- The deals **bulk PUT** re-keys a changed Sales Rep by name for any row the caller may mutate (opportunities.mjs:531, :544, :568 `rekeyBulkOwners` — re-read, revision; _lib.mjs:514-550 — critique): a rep can hand their own deal to a colleague there, and a name that matches no one is stored with a null owner and only reported.

**Two figures that disagree beside the item:**
- Reports adds `implementationCost` into won revenue — and into more than that: the prior period (:296), won revenue (:306), the open pipeline value (:307), team attainment (:935-936), the rep's closed (:948), the comparison and average deal (:988, :990) (critique). `quarterAttainment` does not.
- The digest's health score is a hand copy of Sales Manager's, and the two have diverged (SalesManagerTab.jsx:90-95 vs digest.mjs:431-451).

**What makes the fix possible:**
- The client holds `ownerId` on every deal, activity, task, lead, account and contact, because all six GETs answer whole rows (map data-4). useOpportunities.js:46-51 keeps the row whole.
- Every role's roster rows carry `id` and `name`. A rep or ReadOnly user gets the directory `{ id, name, active }` (users.mjs:561-563, useSettings.js:41-48); a whole-org reader outside `ADMIN_ROLES` (a Dispatcher) gets `{ id, name, active, role, userType, team, territory }` — no profile, so no `teamId`, and no `clerkUserId` (users.mjs:561-563, tests/gates/rows.mjs:845-846 — critique). So every screen, Karen's included, can turn an id into a current name.

### Found by the parts beyond the map

1. **The Viewing bar is never drawn.** ViewingBar.jsx is imported at App.jsx:39, but nothing renders `<ViewingBar` (grep, re-read 13 Dec).
   - The context hands out `allRepNames`, `allTeamNames` and `allTerritoryNames` (App.jsx:863-865, :1966-1968), and no tab reads them.
   - Only Sales Manager's "Their pipeline" sets the slice: `setViewingRep(rs.rep.name)` at SalesManagerTab.jsx:1391 and :1636. Pipeline's "Clear ✕" unsets it (PipelineTab.jsx:625).
   - `viewingTeam` and `viewingTerritory` are never set, so App.jsx:871-878 and :896-901 can never run.
   - **The slice reaches more than Pipeline.** `visibleAllPipelines` runs it (App.jsx:885-887), and Home reads that list outside `myOpps` — pinned reports (HomeTab.jsx:198), the event and task deal links (:337, :375), "deals advanced" (:498), Worth Your Attention (:507), the feed's deal link (:957) (re-read, revision) — as do Reports (ReportsTab.jsx:216 `roleFilteredOpps`) and Quick log (QuickLogFab.jsx:158) (critique). App.jsx:1981 names these readers "Home, Reports, Quick log" (critique).
2. **Pipeline's team filter is never set.** `setPipelineTeamFilter` has no caller (PipelineTab.jsx:422, re-read), so :536-540 is dead.
3. **"Their pipeline" probably opens an empty board.** Reasoned from code, not seen:
   - Pipeline defaults to Mine (PipelineTab.jsx:375), and Mine keeps only the caller's own rows and no-owner rows (:378).
   - So the board keeps only the rep's deals that have no owner id.
   - **Tasks does the same:** its Mine (default, TasksTab.jsx:496 — critique) drops every open task owned by someone else (TasksTab.jsx:273-279, re-read, revision), so a sliced rep's owned tasks are hidden under Mine; the tab's activities are not sliced at all (:529-533 — critique).
4. **Pipeline's saved views store the Rep filter by name** in localStorage (PipelineTab.jsx:445-451, restored :462); "Me" stores `[currentUser]` (:625-626 — critique).
5. **Teams and territories hold member ids:**
   - teams: `repIds` and `managerId` (TeamsDetail.jsx:75, :91);
   - territories: `repIds` and `ownerId` (TerritoriesDetail.jsx:51, :74);
   - since §0.222 a list entry may be a member's **Clerk id**, read as that member (teamMembership.js:152-157 `namesMember` / `holdsMember`, "UKG's team"; territoryOwner.js:4-11 likewise — critique). Such an entry never equals a deal's `usr_` owner.
   - a member has a `teamId` (Sales Manager reads it at SalesManagerTab.jsx:920), but no `territoryId`. A member's team can also be stored by **name with a null `teamId`** — an old tab's save or an import's row (teamMembership.js:88-89, :101-103 `teamPaired` — critique); Sales Manager matches either (:919-921).
   - The slices read the member's team and territory **names** (ReportsTab.jsx:240, :244; reportScope.js:30-31; App.jsx:872, :876).
6. **The scorecard picker holds a name** (ReportsTab.jsx:2430, :3892-3894).
7. **The report engine's `ctx.settings` holds `users` on the client** (reportQuery.js:373; ReportsTab.jsx:2461, HomeTab.jsx:198). The server's emailed copy hands no users (report-deliveries.mjs, `loadReportData` ~:77-79).
8. **`ownedBy` cannot be reused on a screen as it stands.**
   - It returns `[]` unless `user.orgId` is set (_jobRoster.mjs:127-130, re-read).
   - The client roster carries no `orgId` (tests/gates/rows.mjs:848).
   - Deal rows do carry `orgId` (rows.mjs:597). So a screen must take the org from `activeOrgId`.
9. **The tests parse with `@babel/parser` only** (package.json:33). A scan walks the tree by hand, as tests/merged-away-lists.test.mjs:666 does.
10. **A Sales Rep may create a deal in a colleague's name** (opportunities.mjs:429), move a deal they can write to a colleague (:756-757), **or do either in the bulk PUT** (:531, :544, :568). Leads refuse the single-save cases (leads.mjs:171-186, :281-287).
11. **Three Manager scopings, not one** (critique): Reports narrows a Manager to their team's member names (ReportsTab.jsx:168-176; a Manager with no team sees only themselves, :177-178); Sales Manager narrows `visibleReps` to the Manager's `teamId` or team (:918-922); roles.js:86-87 narrows deal reads by `managedReps` names. CLAUDE.md names only the screen's `managedReps`.

### The census (13 Dec, app database, SELECT only)

From the map:
- **UKG** (real data, `org_3Cwnblo…`):
  - 20 deals, all owned, each Sales Rep equal to its owner's current name;
  - 55 tasks and 35 activities likewise;
  - 2 activities with no owner.
- **Accelerep QA:**
  - 27 deals: 3 with no Sales Rep and no owner (open — they count on every rep's Home today), and 1 named "Nobody TEST3b" with no owner;
  - 1 task with no owner.
- **Demo org `org_3BDQEH7s…`:** 32 deals named for 11 people who are not members (no owner; 27 open).
- **No org has two members of one name.**

Added by the data part (13 Dec, SELECT only):
- **`profile.managedReps`:** no member row holds it, in any org (0 rows). One member in the whole database (Accelerep QA) has `profile.managerId` set. **The role of the member it names was not read** (unverified).
- **Records with a name but no owner:**
  - demo: 32 deals, 22 tasks, 21 activities, 2 accounts;
  - QA: 1 deal;
  - UKG: 2 activities.
- **Owned records whose name differs from the owner's current name:**
  - UKG: 5 contacts (the "jeffrussell1" item, OPEN_ITEMS:2316);
  - demo: 2 accounts and 2 contacts;
  - no deal, task, lead or activity.
- **UKG: 238 contacts owned by one `usr_` id that is no member of UKG** (or of any org).
  - All carry one name that no current member holds. Last updated 9 Jun 2026. No deal carries the id.
  - This looks like a removed member's id left on their records: users.mjs:1373 deletes the member row and touches no record table (map data-6).
- **SPIFF claims:** 9 in all — demo 7 (5 name a member), QA 2 (both name a member), UKG none. No claim names two members.
- **recommendation_log:** 818 rows, 352 of them UKG. All name a current member exactly, except 12 UKG `renewal` rows that share one name.
- **Automations:** 0 rules have a condition on `sales_rep` or `assigned_to`. 0 create-task actions name an assignee by name only.

## 2. The rule

**One pure module: `src/utils/recordOwner.js`.**
- No React, no database. Its only import is the id check.
- Functions already import from src/utils (accounts.mjs:5 imports src/utils/roles.js), so screens and functions share it.
- It answers two questions:
  - **Is this record this member's?** This decides figures, "Mine" lists and narrowing.
  - **Whose is it?** This decides the name drawn and a group's label.

### Functions (proposed, not written)

```js
// ── ids ──
export const isAppUserId = (v) => typeof v === 'string' && v.startsWith('usr_') && v.length > 4;
//   the one copy; today two (_ownership.mjs:58-59, activityView.js:51) — both import this
export const ownerIdOf    = (record) => /* trimmed string ownerId, else null */;   // as _jobRoster ownerOf :77
export const memberIdOf   = (member) => /* an id string or a row's .id, only if isAppUserId, else null */;
export const isUnassigned = (record) => ownerIdOf(record) === null;               // the "Mine" open pool only

// ── id sets: built here only, so a null never enters one ──
export function memberIdSet(members)                         // Set of memberIdOf(m), nulls dropped; may be empty
export function inMembers(record, idSet, { orgId } = {})     // owned by an id in the set; an empty set matches nothing;
                                                             //   unassigned never

// ── counted against a member: strict ──
export function isOwnedBy(record, member, { orgId } = {})   // true only when both ids are known and equal
export function recordsOf(member, rows, { orgId } = {})      // rows.filter(isOwnedBy)

// ── "Mine" lists that include the open pool ──
export function isMineOrOpen(record, member, { orgId } = {}) // own, or ownerId null; nothing while the member is unknown

// ── a Manager's narrowing (built only if Q11 = B) ──
export function managedIdsOf(managedReps, users)             // → { ids: Set<usr_>, unread: [entries matching no one member] }
export function inManagerView(record, { me, managedIds, unassigned }, { orgId } = {})

// ── whose: the name drawn ──
export const OWNER_NAME_KEYS = Object.freeze({ opportunity: 'salesRep', account: 'accountOwner', lead: 'assignedTo',
                                 contact: 'assignedRep', task: 'assignedTo', activity: 'author' });
//   moved from _ownership.mjs:82-89 OWNER_NAME_COLUMNS (itself Object.freeze, :82), which re-exports it
export function rosterById(users)                            // Map(id → member)
export function ownerShownOf(record, byId, entity)           // → { id, name, kind: 'member'|'former'|'named'|'none' }
export function hasNoMemberOwner(record, byId, entity)       // kind is 'none', 'former' or 'named': THE "Unassigned" of
                                                             //   every choice and group (Q2)
export function ownerWords(shown)                            // the one string a cell, card or group label draws
export function ownerExportName(shown)                       // a file's cell: the member's current name, else the stored
                                                             //   text, never a suffix — an import resolves it (Q4)

// ── pickers and slices (the screens part) ──
export function repChoices(users, { me, scopeIds })          // { value: id, label: current name }; NON_REP_ROLES left out
                                                             //   (as App.jsx:863, PipelineTab.jsx:506, ReportsTab.jsx:222);
                                                             //   never names taken from records (today ReportsTab.jsx:225,
                                                             //   PipelineTab.jsx:508). A roster whose rows carry no `role`
                                                             //   (a rep's or ReadOnly's directory, users.mjs:563) answers
                                                             //   the caller alone — the list never differs by who looks
                                                             //   beyond that, and Q13 A offers a rep only themselves.
export function memberChoices(users)                         // every active member, value id, label name — task assignees
                                                             //   (TaskRail.jsx:247 offers every member today, no role filter)
export function teamMemberIds(teamId, users, teams)          // Q9; a team's id → member ids (Clerk-id entries via namesMember)
export function territoryMemberIds(territoryId, territories, users) // Q9; repIds resolved through namesMember over the roster
//   + a held-value reader: a value a picker holds that is no member today (a saved view's old name,
//     a removed member's id) is drawn as itself, disabled, never picked anew (§0.320)
```

`_jobRoster.ownedBy(user, rows)` keeps its signature and becomes `user?.orgId ? recordsOf(user, rows, { orgId: user.orgId }) : []`, so task-reminders.mjs:194 does not change. Name note: `ownerOf` is taken by territoryOwner.js:11, and `ownerLabel` by _dealMail.mjs, so neither name is reused here.

### Rules the module keeps

1. **Both ids must be known.**
   - `isOwnedBy` is false unless both `memberIdOf(member)` and `ownerIdOf(record)` are non-null. An unknown caller (null) never meets an unassigned row (null) — the CLAUDE.md `null === null` collision.
   - **No screen builds an id list or set by hand.** `[myIdHere].includes(o.ownerId)` and `new Set([myIdHere]).has(o.ownerId)` are true for every unassigned row while `myIdHere` is null (critique). Every set comes from `memberIdSet`, every test through `inMembers` / `isOwnedBy`; THE GUARD's D8 (§3 B1) flags a raw one.
   - A Clerk id handed in is no `usr_` id, so it compares to nothing.
   - `isMineOrOpen` checks the member before the row, the same order as `alertsMe` (taskAlerts.js:15-17) and `dealVisibleTo` (roles.js:83-84). Today's Tasks Mine shows unassigned tasks while the caller is unknown (TasksTab.jsx:277-279, re-read, revision); under the rule it shows nothing in that window — a load-window change only.
2. **The org is checked.**
   - On the server it is required.
   - On a screen it is `activeOrgId`, as `alertsMe` already does (taskAlerts.js:15-16).
   - A row with no `orgId` fails closed when an org is named.
   - **Unverified:** whether a deal adopted from a save's answer (useOpportunities.js:173, :219), or made on the screen before its answer, can lack `orgId`. The build reads those paths first.
3. **The screen hands in the id checked against the active org.**
   - `currentUserId` is `myProfile?.id` with no org check (App.jsx:228).
   - `myProfileHere` is `roleKnown ? myProfile : null` (App.jsx:1885, re-read), and `roleKnown` requires `myProfileOrgId === activeOrgId` (App.jsx:245).
   - App ids are per org row (_jobRoster.mjs:9-12). Proposed: `myIdHere = myProfileHere?.id || null` in the app context.
4. **Unassigned is decided by use, by a named function, never by accident:**
   - **Figures counted against a member** (quota, attainment, leaderboard, scorecard, health, Home's cards): never anyone's (`isOwnedBy` / `recordsOf`). This is Q1. It is already the rule in the digest, the alerts, the deal emails and `ownedBy`. A deal named for a non-member has a null owner, so it is unassigned here too, matching roles.js:83.
   - **"Mine" lists:** `isMineOrOpen` (the open pool is `ownerId` null) or `isOwnedBy`, each list's choice named (Q3).
   - **An "Unassigned" choice in a filter, or an "Unassigned" group:** `hasNoMemberOwner` — no owner, a removed member's id, or a name typed for no member — everywhere (Accounts, Leads, Reports, the report engine). One meaning, so a record owned by a removed member's id never matches no choice at all (critique).
   - **A Manager's narrowing:** Q11.
5. **The name shown — `ownerShownOf` (Q4):**

   | kind | when | drawn (Q4 = A) |
   |---|---|---|
   | `member` | `ownerId` is on the roster | that member's **current** name, trimmed (`'—'` if blank, as `ownerLabel` _dealMail.mjs:21-24) |
   | `former` | `ownerId` set but not on the roster (a deleted member, users.mjs:1310-1373, map data-3; UKG's 238 contacts) | the stored name, "(former member)" |
   | `named` | no `ownerId`, a stored name (QA's "Nobody TEST3b", the demo org's 32) | the stored name, "(not a member)" |
   | `none` | neither | "Unassigned" |

   - With this rule a renamed rep's records show and group under their new name, with no data rewrite.
   - **A file is not a screen.** A CSV cell takes `ownerExportName` — the member's current name, else the stored text, never "(former member)" or "(not a member)" — so a file sent back through an import resolves by name as it does today (critique: ownerWords' suffix would match no one on import).
   - The server gets the roster from `orgRoster` (_lib.mjs:331).
   - **The write-side caveat:** the deal window's Sales Rep is an editable free-text input (OpportunityModal.jsx:1884-1885, map). If it starts showing the current name, a save sends text that differs from the stored text. Then `keepsOwner` fails (_ownership.mjs:155-166) and the id is resolved again by name. It resolves to the same member, so nothing is lost, but the stored text is rewritten. Read-only cells are safe. Editable inputs change only with B12c-B12f (§3).
6. **The report engine's Owner dimensions** (reportQuery.js:80/:106/:122/:136) take the owner's **current name read by `ownerId`** from `ctx.settings.users`.
   - The dimension stays name-valued text, so a saved "Owner is Karen Smith" filter keeps matching while Karen holds that name, and reportPrompt.js:312-323 needs no change (screens part).
   - The rule part proposed grouping by id with `ownerWords` as the label. The two give the same groups unless two members share a name: the census found no such pair, and new duplicates have been refused since §0.196. So this design takes the name-valued form, which keeps saved filters working.
   - Rows with `hasNoMemberOwner` go to the Q2 bucket.
   - Saved filters by name are checked first (R4, §4).
7. **Records that hold only a name** keep matching by name until they have an id column, each held by THE GUARD with its reason (Q14). Three cases:
   - `documents.ownerId` holds a Clerk id (map critic 8). It is never handed to `isOwnedBy`; the `usr_` check makes that safe.
   - An account's `assignedRep` is a second name with no id (map data-15). Ownership follows `accountOwner` and `ownerId` (Q10). The Account rail's "Assign Rep" input (AccountRail.jsx:343 writes `assignedRep: repSearch`, :734 its label — critique) is **not** an owner picker and sends no id.
   - The writes that leave a name with no owner (the free-text Sales Rep, TaskRail's assignee, lead convert by name LeadsTab.jsx:1367, the deals bulk PUT) count for no one under this rule. That is correct by id but silent; B12a makes it said.

### Home's quota card on `quarterAttainment`

- `const period = currentQuarter(fiscalStart, now)` gives the `{ q, fiscalYear, from, to }` the helper takes (quarters.js:96-104).
- Then `quarterAttainment(myProfileHere, recordsOf(myIdHere, opportunities, { orgId: activeOrgId }), period)` (pipelineReport.js:174-179). This replaces:
  - the hand quota (HomeTab.jsx:416);
  - the window (:411-412);
  - `myOpps` (:420);
  - the hand sum (:421).
- Sales Manager (SalesManagerTab.jsx:56) and the digest (digest.mjs:429) already call it. Once their deal lists are by id too, the three agree.
- **Which list:** the whole loaded `opportunities` (every pipeline, as §0.328 requires), not `visibleAllPipelines`. That list runs the Viewing slice and the Manager narrowing first (App.jsx:885-887), and either can drop the viewer's own deals (Q5). The server always returns a member's own deals: rep scope `'own'` (roles.js:83-84); Admin and Manager `'all'`. This departs from guide §18b160 rules 1-2 (:5221-5222) and CLAUDE.md:263-267 ("Home, Reports and Quick log read `visibleAllPipelines`"), so B2's commit amends both (critique).
- **Every Home reader, named** (re-read, revision; the critique found B2's first list short):

  | Reader | Today | After B2 / B4 |
  |---|---|---|
  | quota card, greeting pipeline, Closing this quarter (:411-444) | `myOpps` by name | `recordsOf(myIdHere, opportunities)` (Q1) |
  | "+ Commit" (:423-427) | `myOpps` | same list as the card; moves under Q1 only (Q7) |
  | Recent activity / `myActivities` (:448), week counts (:487-489) | by name | `recordsOf(myIdHere, activities)` |
  | the feed label (:955) | an activity with no author reads as the viewer's | `ownerWords` |
  | On your plate, overdue/today in the greeting (:277, :394-395, :580-584 — critique) | `visibleTasks` (every task for an Admin, and for every Manager while no `managedReps` exist) | `isMineOrOpen` (Q3) |
  | done this week (:491-495) | `visibleTasks` | `isMineOrOpen`, as the plate (Q3) |
  | deals advanced (:498-501) | `visibleAllPipelines` | `recordsOf` (Q3) |
  | Worth Your Attention (:505-507) | `visibleAllPipelines` open deals | `recordsOf`, open (Q3) |
  | pinned reports (:198) | `visibleAllPipelines` | the role-scoped list Reports reads — unsliced after B4 (Q5) |
  | deal links by id (:337, :375, :957) | `visibleAllPipelines` | unchanged; unsliced after B4, so a link never vanishes under a slice |

- **The quota bar (Q6):** the bar segments stay capped (:46-47); the words use `attainPct` uncapped (:63, :67). This matches Sales Manager, which caps the width and not the number (:406/:409, :1346/:1349, :1685/:1687).
- **Commit (Q7):** Home's "+ Commit" is the rep's open commit-lane deals closing this quarter (HomeTab.jsx:423-427, `laneReader`). It compares `o.forecastedCloseDate || o.closeDate` as raw strings (:425); deals have no `closeDate` column (deal-fields.test.mjs:182), so it reads `forecastedCloseDate` in effect. Sales Manager's Commit is the Manager's forecast call (SalesManagerTab.jsx:63-64, `forecastCallOf`).

## 3. The batches, in order (Q15 = A)

Every batch shares these steps:
- It is one verified commit, docs in the same commit, "harness deferred".
- Gate chain: `check:tdz`, `check:inline`, `check:dupes`, `check:dbfetch`, `check:fnscope`, `check:handoff`, `npm run build` (then `rm -rf dist`), `npm test`, `npm run test:int`.
- Run the stale check `node scripts/mutate-scope.mjs --list`. Prove each new or repointed entry caught by hand in the harness copy.
- In the state section, name every pin weakened or moved.
- **The browser check, read only** (except B12's saves, under the QA standing go):
  - **Karen:** read the URL bar, count the orgs (2), read `Clerk.user` (Karen, role `User`, Accelerep QA).
  - **Jeff as Admin:** Accelerep QA, 4 orgs.
  - Expected figures come from the pane's own GET answers (filter by `ownerId`, sum `arr`).

Each batch below lists its own tests.

### B1 — The rule and THE GUARD, no behaviour change (the §0.208 guard-first precedent)

**Files:**
- New: `src/utils/recordOwner.js`.
- `_ownership.mjs:58-59` and `activityView.js:51` import `isAppUserId`.
- `_ownership.mjs:82-89` re-exports `OWNER_NAME_KEYS` (kept frozen).
- `_jobRoster.mjs:127-130` `ownedBy` delegates.

**THE GUARD — new `tests/record-owner.test.mjs`, in SUITES.**
- **Scope:** every `.js`, `.jsx` and `.mjs` under `src/` and `netlify/functions/`, comments stripped. It parses with `@babel/parser` and walks by hand, with bindings.
- **Read class 1 — a record's name (N)** is any of:
  - an access of `salesRep`, `assignedTo`, `author`, `accountOwner`, `assignedRep`, `repName` or `assignee` on a record;
  - a `.rep` access **not** followed by a member access (`.id`, `.name`, `.team`) — `rs.rep.id` is by id and is asserted NOT flagged (SalesManagerTab.jsx has it 14 times, e.g. `recipientIds: [rs.rep.id]`; `rs.rep.name` 16 times — critique);
  - a computed member whose key is bound to `ownerNameKeyFor(...)`, `OWNER_NAME_COLUMNS[...]` or `OWNER_NAME_KEYS[...]` — so `payload[nameKey]` / `stored[nameKey]` in `keepsOwner` (_ownership.mjs:160-165), `resolved[key]` in `mergedOwnerId` (merge.mjs:53-58) and `row?.[nameKey]` in `stampOwnerId` / `ownerIdForUpdate` (_lib.mjs:396-398, :489-499) are seen (critique);
  - a `||` or `??` chain containing one;
  - a call to `dealRepOf`, `activityRepOf`, `leadRepOf`, or any function the first pass finds returning an N;
  - a `const` or `let` that starts as an N. This catches ReportsTab.jsx:190 and :6271-6273.
- **Read class 2 — a member's side of a name match (M)** (critique: class 1 alone misses these): the `.name` of a member binding — the parameter of a callback over a users/roster/members list, a `.find` result over one, or a member argument — used as a Set or Map key, in `.has()` / `.get()` / `.set()`, or as a computed assignment key; and `team` / `territory` read off a member, compared or looked up. Examples: pipelineReport.js:50 and reportScope.js:90 `reps.has(u.name)`; ReportsTab.jsx:925/:927 `visibleRepNames2.has(u.name)`; _jobRoster.mjs:56-57 `managerByRep.set(rep, u)` and :84 `managerByRep.get(rep.name)`; tests' own shape job-roster.test.mjs:248 `userByName[u.name] = u`; ReportsTab.jsx:173, :240, :244, :918-919 and reportScope.js:30-31 `u.team === team` / `u.territory === territory`.
- **Shapes that fail unless HELD:**
  - **D1** — `===`, `==`, `!==`, `!=` with an N or M. Examples: HomeTab.jsx:420, :448, :909; ReportsTab.jsx:237, :945-947, :968, :1150-1151, :3440, :3797, :3801, :3814-3815, :3821, :6082; SalesManagerTab.jsx:49, :70, :86, :465, :1417; App.jsx:870, :895, :2140; AccountsTab.jsx:764; repDeals.js:58; dealNotes.js:54; reportScope.js:30-31.
  - **D2** — `.has(N|M)`, `.includes(N|M)`, `.indexOf(N|M)`. Examples: App.jsx:873, :877, :898, :901; ReportsTab.jsx:190, :240, :244, :925, :927; PipelineTab.jsx:535; roles.js:87; pipelineReport.js:50; reportScope.js:90.
  - **D3** — a member predicate handed an N. Examples: App.jsx:886, :890, :892, :894, :908; spiff-claims.mjs:51.
  - **D4** — a person found by name: `.find`, `.filter` or `.some` over a list whose receiver matches `/users|roster|people|members|reps|list/i` **or** whose callback parameter is a member binding, comparing `<param>.name`. Examples: ReportsTab.jsx:165, :943, :3791, :5301, :5318, :6273; SalesManagerTab.jsx:917; PipelineTab.jsx:538, :543. Stage and pipeline finds stay unflagged (App.jsx:1383, stages.js:257, ViewingBar.jsx:38).
  - **D5** — a lookup keyed by a name (N or M). Examples: ReportsTab.jsx:4077; LeadModal.jsx:81; _jobRoster.mjs:84; pipelineReport.js:129-130 (`map.get(o.salesRep)`).
  - **D6** — `eq(` or `inArray(` on a name column. Examples: public-api.mjs:144, :314, :362, :409; recommendation-log.mjs:146, :193; pipeline-alerts.mjs:200; spiff-claims.mjs:223.
  - **D7** — unassigned decided by name: `!N` in a `||` or `&&` **inside a callback of filter/find/some/every, or a function returning a boolean about a record parameter**. Examples: HomeTab.jsx:420; roles.js:87; AccountsTab.jsx:762; pipelineReport.js:128.
  - **D8** — an id decided by hand outside recordOwner.js: `.includes(X.ownerId)`, `.has(X.ownerId)`, and `X.ownerId ===` / `!==` an identifier inside a filter/find/some/every callback, under `src/` (critique: a hand-built `[null]` matches every unassigned row). Today's Mine filters (PipelineTab.jsx:378, AccountsTab.jsx:681, ContactsTab.jsx:667, TasksTab.jsx:279, LeadsTab.jsx:1144) are HELD with the batch that moves them onto the module. The full count is **unverified** until the guard's first run lists them; each gets an entry.
- **Left alone:** drawing a name (JSX text, a template, `esc(…)`, `fitColumn(…)`); writing a name (`salesRep: x`); **validating a required field** (OpportunityModal.jsx:1327, recommendation-log.mjs:225); **a write deciding a blank** (importRows.js:120, dispatch-automations.mjs:138, LeadsTab.jsx:858, :922, :924, :938 — each checked against the walk at B1; any left flagged gets a HELD line, not a silent skip); comparing ids on the server; `documents.ownerId` (a Clerk id, DocumentRail.jsx:125).
- **The HELD ledger:**
  - Its form: `new Map([[ '<file> <normalised expression>', { n, why, until } ]])`.
  - Each entry must occur exactly `n` times. An entry that no longer matches fails, so a fix removes its entry.
  - `until` names the batch that removes it, or `'kept'` with the reason.
  - **A ceiling, not a floor:** the guard asserts `HELD.size === N`, N lowered by each batch that removes entries; adding an entry needs Jeff's call, said in the guard (critique: a §18b136 floor is raised by a batch that adds, guide :4911, so it never stops a new entry). At B1 it holds about 60 entries plus the D8 and class-2 entries the first run lists (count unverified).
- **Kept at the end:**
  - `_lib.mjs:331` `resolveOwnerId` — the one place a typed name becomes an id, at a write;
  - `memberName.js` `nameRefusal` (users.mjs:507, :1014, :1293) — refusing a duplicate name;
  - `_ownership.mjs:155-166` `keepsOwner` (seen through its computed key);
  - `merge.mjs:53-58` `mergedOwnerId` (likewise);
  - `dealNotes.js:54` — notes before §0.236 have no `authorId`;
  - `useOpportunities.js:177` and `useTasks.js:118` — the SMS change detection; the server picks by id;
  - whatever Q14 leaves by name (SPIFF claims with no id, the log, the public API, `dispatch-automations.mjs:69`);
  - App.jsx:2140 mentions — stored as names, dealNotes.js:83;
  - the legacy team-name fallback in `teamMemberIds` (Q9 A);
  - `roles.js:87` and `_jobRoster.mjs:56-57, :84`, plus App.jsx's `isRepVisible` callers — only if Q11 = A.
- **Teeth:**
  - every D1-D8 expression above asserted to match today;
  - the four shapes `tests/job-roster.test.mjs:248-253` holds (:248 included, through class 2);
  - pipelineReport.js:50, reportScope.js:90 and _jobRoster.mjs:84 asserted matched;
  - `rs.rep.id` asserted NOT matched;
  - one made-up line per shape for the indirect binding;
  - a dropped HELD entry is caught; an added one breaks the ceiling.
- **The rule's own tests:**
  - **MR1** — made-up rows, copying the fixture of tests/integration/scheduled-job-orgs.itest.mjs:100-101, :146:
    - two members named "Karen Russell";
    - Dana's deal stored as "Dana Oldname";
    - "karen russell" (wrong case) with a null owner;
    - an unassigned row;
    - another org's row carrying Karen's id;
    - a null caller — through `isOwnedBy`, `isMineOrOpen`, `memberIdSet([null])` (empty) and `inMembers` (matches nothing);
    - a Clerk id handed in;
    - a renamed member;
    - a deleted member (`former`) — `hasNoMemberOwner` true;
    - a typed non-member (`named`) — `hasNoMemberOwner` true;
    - a roster with no `orgId`, which must still count through `activeOrgId`;
    - `repChoices` over a directory with no `role` (the caller alone) and over a full roster (NON_REP_ROLES out); `memberChoices` keeps Admins and Managers;
    - `ownerExportName` never carries a suffix;
    - a team list entry that is a Clerk id, resolved through `namesMember`; a member with a team name and a null `teamId`.
  - **MR2** — `ownedBy` and the rule agree on MR1's fixture.
  - **MR6** — the file is in SUITES.
- `tests/job-roster.test.mjs:226-255` (NAME_KEYED) stays; this guard is the wider one.

**Docs:**
- Guide **§18b179**, "Which Records Are A Member's Is One Rule: Their Owner Id, On Every Screen And Job; A Name Is A Label". Its rules:
  1. the rule;
  2. unassigned decided per reader; "Unassigned" as a choice is `hasNoMemberOwner`;
  3. figures against a quota through `quarterAttainment` over the rule's deals;
  4. a person found by id — picker values ids, labels names; a file's cell the plain name;
  5. name-only records held and said;
  6. THE GUARD (its ceiling).
- §18b160 rule 5 (guide:5225) points to it.
- §18b52 rule 2 (:3854) gains "on the screens too".
- State §0.349.
- A CLAUDE.md bullet under "Identity, ownership, auth".
- OPEN_ITEMS (c) marked in progress.
- The doc corrections in §7.

**Harness:**
- New entries for the rule — it counts by name again; it drops the org check; null meets null; `memberIdSet` keeps a null; an empty set matches all; unassigned flipped.
- Repointed, each proven caught by hand in the harness copy (critique): scripts/mutate-import.mjs:61-64 (`isAppUserId`'s body, _ownership.mjs:58-59); :46-49 (the `contact: 'assignedRep'` line of the registry, _ownership.mjs:86); :169-177, two entries on `ownedBy`'s body (_jobRoster.mjs:129), which B1 replaces.

**Browser check:** none (no screen changes). Unit tests only.

**Leaves:** every HELD site.

**As built (13 Dec, §0.349).** src/utils/recordOwner.js, the three copies pointed to it, and THE GUARD — 140 entries holding 182 sites, each with its batch (state §0.349). Deferred to the batches that first use them: `repChoices`, `memberChoices`, the team and territory member ids, the held-value reader; MR1's cases on those move with them. D7 held to "inside a find-like callback or a returned value", so pipelineReport.js:128 (a loop's `continue` in dead code, removed in B8) is not one. The ceiling pins both the entries and the sites (§0.349's review: a raised n would pass a new site). Sites the ledger hands to a batch beyond its Files list (the review): B3 the quota board's territory slice (SalesManagerTab.jsx:459, :690 — Q9 A, the territory's member list); B4 Tasks' Mine (TasksTab.jsx:279, the lines B4 edits); B12a the leads gate (leads.mjs:283) and `keepsOwner`'s blank-name keep (_ownership.mjs:157), both in B12a's server list; B12e the contact rail's owner (ContactRail.jsx:46, `ownerNameOf`); B12f the lead window's next action (LeadsTab.jsx:922, :938 — unassigned by `lead.assignee`) and the Distribute load bars (:341).

### B2 — Home

**Files:** HomeTab.jsx :411-448, :487-507, :955, :277 (and the greeting counts it feeds, :394-395, :580-584), `QuotaBar` :44-72; App.jsx `myIdHere`; the stale App.jsx:218-221 comment fixed.

**What changes:** every Home reader per the table in §2.
- `myOpps` → `recordsOf(myIdHere, opportunities, { orgId: activeOrgId })` over every loaded deal (Q1, Q5).
- The quota card → `quarterAttainment`.
- `myActivities` → by id.
- The plate, the greeting's overdue/today counts and done-this-week → `isMineOrOpen` (Q3).
- Deals advanced and Worth Your Attention → `recordsOf` (Q3).
- The feed label :955 → `ownerWords`. Today an activity with no author shows as the viewer's.
- The bar per Q6.
- Commit per Q7.
- HomeTab.jsx:909 (SPIFF) stays HELD unless Q14 = A, which moves it in B13. Meanwhile it could compare the way the server does (trimmed, any case: spiff-claims.mjs:21-24, :51, re-read, revision).
- Pinned reports (:198) and the deal links stay on `visibleAllPipelines`; B4 makes that list unsliced.

**Tests:**
- every-pipeline EP5 (:134-156): the fixture gets `ownerId: 'usr_me'` and `orgId: 'org_a'` on the deal, and the ctx (:144-151) gains `myIdHere: 'usr_me'` (without it the card reads $0 and the `$40K` assert fails — critique); plus a won deal named "Rae Rep" owned by another member and an unassigned one, each asserted per Q1.
- EP2 (:57-72): Home becomes the third `quarterAttainment` reader.
- EP3 (:76-90): pins `isRepVisible(opp.salesRep)`; unchanged.
- forecast-call.test.mjs:169-184: :171 (the `userQuotaFor, closeDayInRange` import pin), :173, :176 and :180 (`quarterStart` before `quarterlyQuota` — -1 once `quarterlyQuota` goes, critique) replaced by the pin on Home's call; :174 stays if `myUserObj = myProfileHere`; :178-179 (the Commit lane) stays.
- quota-plan.test.mjs:458-466: :462 moves.
- quota-plan.test.mjs:539-545: the cap, per Q6.
- **MR3** — Home rendered in the EP5 style with MR1's fixture:
  - Dana counts "Dana Oldname"'s win;
  - Karen #2 does not get Karen #1's;
  - unassigned counts per Q1;
  - the card equals `quarterAttainment(me, rule(rows), currentQuarter(...))`;
  - the plate, done-this-week, deals advanced and Worth Your Attention hold only the member's (per Q3) for an Admin ctx.
- Pins moved, not dropped: forecast-call's and quota-plan's on the hand sum.

**Docs (critique):** guide §18b160 rules 1-2 (:5221-5222) and CLAUDE.md:263-267 amended in this commit: Home's own figures read the member's owned deals from every loaded deal, not through the slice, and Home is a third `quarterAttainment` reader. Pinned in EP2/EP3.

**Harness:**
- :1251-1254 ("home: closed is every deal ever won again") — repoint to Home's call (mutant: period → null), or remove.
- :11998-12001 (`myUserObj`) — stays if kept.
- :12006-12009 (`userQuotaFor(myUserObj, …)`) — stale; remove. :1139-1142 covers the helper.
- :12109-12112 (the 0% legend) — only if Q6 changes it.
- New: "Home reads `myOpps` by name"; "Home's plate reads every task".
- Home's new call must not repeat the text of :36346 (`quarterAttainment(rep, allRepOpps, period);`). An anchor that matches twice is refused.

**Before B2 (required, read only, §4):** R1-R10, reported to Jeff.

**Browser check:**
- **Karen:**
  - Quota "closed" = the sum of her **owned** Closed Won deals this fiscal quarter, from the deals GET.
  - The greeting, the closing tile and "+ Commit" = her owned open deals.
  - Recent activity = only her owned activities.
  - The plate = her tasks plus unassigned ones.
  - R8 (QA's `unassignedDealsVisibleToReps`) decides whether Karen receives the 3 no-owner deals at all.
- **Jeff as Admin:**
  - Home = his own owned deals: the 3 no-owner QA deals leave his greeting, pipeline ARR, closing tile, "+ Commit", deals advanced and Worth Your Attention.
  - The plate and the greeting's overdue/today counts = his tasks plus unassigned, not every member's (R9 gives the expected count).
  - With a rep's "Their pipeline" set, Home still shows his own figures (Q5).

**Leaves:** the SPIFF line; the Commit wording if Q7 files it; pinned reports still sliced until B4.

**As built (§0.350, 13 Dec):** as above, with these choices. The plate, the greeting's counts, still open and done this week read every loaded task (`tasks`, never `visibleTasks`, Q5). `myUserObj` and Home's own `quarterStart` / `quarterEnd` stay, from `period`. + Commit's words are `(closed + commit) / quota`, uncapped (Q6 names both words). The legend's harness entry is repointed, not removed. The quota-reader guard (quota-plan.test.mjs) gains `quarterAttainment` and its floor rises to 16, rather than falling to 13. The doc wording the design said EP2/EP3 pin is pinned by a test of its own, EP7 (the review); EP2 pins Home's call. Also, found by the mapping: the deal window's History-tab log takes the stored row (its form's copy had no org or owner, so Home dropped it); the Tasks badge and Home's deal links stay on the slice until B4 (state §0.350 Left).

### B3 — Sales Manager

**Files:** SalesManagerTab.jsx :49, :70, :86 → `isOwnedBy(row, rep.id)`; :465 `wonOf` by `u.id`; :1417 `rLost` by `rs.rep.id`; :917 `currentUserObj` → `allUsers.find(u => u.id === currentUserId)` (destructure it at :896; the context has it, :894); :918-922 `visibleReps` per Q9.

**What changes:** `allRepOpps` becomes the same input the digest hands `quarterAttainment` (digest.mjs:404-405). Health's inputs all come through `recordsOf`.

**Tests:**
- current-quarter.test.mjs:138, :153-156 — :156's `doesNotMatch` must be rewritten to the by-id shape, or it passes vacuously.
- sales-links.test.mjs:904 — by id; its fixture members gain ids.
- EP2 pins the by-id input.
- **MR4** — `buildRepStats` built with esbuild on MR1's fixture; its closed figure equals Home's for the same rep.

**Harness:**
- :1135-1147 — the bar's anchor survives only if it keeps its `&&closeDayInRange(o, fyRange.from, fyRange.to)).reduce(...)` tail.
- :36346-36349 — stale if renamed.
- New: "Sales Manager by name".

**Browser check:**
- **Karen:** no Sales Manager tab (unchanged).
- **Jeff as Admin:**
  - Each rep row's Closed, pipeline, last activity and overdue tasks = their owned rows from the GETs.
  - Team Closed = the sum of the rows.
  - "Nobody TEST3b" counts for no one.
  - Administration's yearly won = owned wins.

**Leaves:**
- :566-567 (SPIFF, per Q14) and :1245 (the 1:1 task written by name, a write).
- **Flag:** :1560 Stuck Deals reads every deal with no rep test, so a team Manager sees the whole org's stuck deals. Filed; Jeff decides.

**As built (§0.351, 13 Dec):** as above, with Jeff's answers and these choices. The lists read `recordsOf(rep, rows, { orgId })` (a roster row carries no org — `activeOrgId` is handed in), `wonOf` `isOwnedBy(o, u, { orgId: activeOrgId })`, `rLost` the stats' `lostOpps`; the viewer `rosterById(allUsers).get(myIdHere)` (one id with `currentUserId` inside the tab, which mounts once the role is known). Teams: Q9 A from the member's side — their team id, the stored name only where none (`teamMemberIds` reads no team list; Jeff, 13 Dec: "Member's side only" — this section's `teamMemberIds` signature, "Clerk-id entries via namesMember", is superseded). Territories: Jeff, 13 Dec, "List, then name" — the territory's list (`holdsMember`), else the profile's name (`territoryNamesOf`, `standsInTerritory`; no `territoryMemberIds`); "Under every list" — a rep on two lists in each group; "One rule everywhere" — every territory label that rule. Stuck Deals: "Fix in B3" — the reps' own deals, in the org, named as their owner is now. The digest: "Move it in B3" — `teamRepsOf` by the same team rule. Open: a Manager's board for a rep on two lists (state §0.351 Left). The browser check as above, plus a Manager's view.

### B4 — The Viewing slice (Q5)

**Files:** App.jsx :863-880, :885-909, :1966-1968, :39; SalesManagerTab.jsx :1391, :1636 → `setViewingRep(rs.rep.id)`; PipelineTab.jsx :375-388; TasksTab.jsx :267-279, :496, :529-533 (critique).

**What changes:**
- The slice by id: deals `isOwnedBy(o, viewingRep)` (dropping the dead `o.assignedTo`); tasks and activities likewise.
- The banner reads the current name by id ("Unknown member" for an id no member holds).
- Under Q5 = A:
  - `visibleAllPipelines` and `visibleTasks` stop running `applyViewingFilter`: they keep only the Manager narrowing. Home (pinned reports, links), Reports (ReportsTab.jsx:216) and Quick log (QuickLogFab.jsx:158) read them unsliced (critique).
  - The slice is applied where it is shown: the Pipeline board, and the Tasks tab — open tasks and its activity feed both by the viewed rep's id. While a rep slice is set, both tabs show that rep's records whatever Mine or All says (TasksTab.jsx:273-279's Mine gives way to the slice, as the board's does).
  - The dead Team and Territory branches, the unused `allRepNames` / `allTeamNames` / `allTerritoryNames`, and the unused `ViewingBar` import go.

**Tests:**
- EP3 is unchanged (`isRepVisible` moves only under Q11 = B).
- forecast-call.test.mjs:139-140 (`setViewingRep(rs.rep.name); setActiveTab('pipeline');` counted twice) repinned to `rs.rep.id` (critique).
- every-pipeline's pins on `visibleAllPipelines` re-read: the list loses the slice, not the narrowing.
- A TasksTab scan or render pin: with `viewingRep` set and scope Mine, the viewed rep's owned task shows.

**Harness:** :36346 and :36350 checked. New: "the Viewing slice by name"; "Tasks Mine hides the slice".

**Browser check:**
- **Karen:** no banner; Pipeline and Tasks as before.
- **Jeff as Admin:** Sales Manager → a rep → Their pipeline.
  - The banner shows the rep's current name.
  - The board = the rep's owned deals (not empty under Mine).
  - Tasks = their owned open tasks under Mine and under All; the feed's activities are theirs.
  - Home, Reports and Quick log show what they show with no slice set.
  - Clear restores.

**As built (§0.354, 14 Dec):** as above, with these. Jeff added the Tasks banner ("Add the banner (Recommended)"), and on the review: under a slice the Tasks calendar shows none of the viewer's own meetings and says so ("Hide mine, say so"), and the phone's Tasks badge follows the slice ("Follow the slice"); New task / New deal under a slice filed ("File it for later"). EP3 was not unchanged: it pinned the `applyViewingFilter(` wrapper, and is re-read (the list loses the slice, not the narrowing). The slice and its words live in src/utils/viewingSlice.js, the banner in src/components/ui/ViewingBanner.jsx; Tasks' Mine reads `isMineOrOpen`; the Tasks tab waits for no team (the banner says "a member" until it is read); Pipeline's dead Team filter went too; the guard is tests/viewing-slice.test.mjs.

### B5 — Pipeline filters

**Files:**
- `:96-99` "Me" → `memberIdSet([myIdHere])` — empty, matching nothing, while the caller is unknown.
- `:160-166` and `:505-509` → `repChoices` (members only, no stray names from deals).
- `:535` → `inMembers(opp, pickedIds)`.
- `:536-540` team filter — dead; removed with B4 under Q5 = A.
- `:510-512` and `:541-545` territory → Q9 member ids, through `territoryMemberIds`.
- Mine `:377-378` → `isMineOrOpen` (same answer, through the module; its D8 HELD entry goes).
- Saved views `:445-462` — an old name reads as the one member of that exact name, else as itself, disabled; a saved `[null]` from a load window reads as nothing.
- Labels: ListView.jsx:150 (shown under `canSeeAll`, :148) and :851 (mobile card) → `ownerWords`. The export cell (:582) → `ownerExportName` (Q4).

**Tests:** GUARD lines struck; a null-caller case: "Me" with `myIdHere` null holds no unassigned deal.

**Browser check:**
- **Karen:** Rep offers "Me" and "All reps"; "Me" = her owned deals, no unassigned ones.
- **Jeff as Admin:** the Rep list holds members only — no "Nobody TEST3b", no old names. An old saved view holding a name is drawn greyed when no member holds it. An export's Sales Rep column holds plain names.

**As built (§0.355, 14 Dec):** as above, with Jeff's answers and these. The Rep box: active reps and every member who owns a deal the role sees in the org, in any pipeline, by id ("Owners of deals"; `repChoices(users, deals, { me, orgId })` — no "Unassigned" choice, no "(deactivated)" label), namesakes told apart by email. An old saved view's name that no member holds, or more than one does: held — matching no deal, its chip greyed, the name drawn disabled, the board saying why, the view's other filters applied ("Match nothing, say so"). The box opens as the filter stands — none is All reps for every role — and Reset is All reps ("Open as it is, Reset to All"). The name lookup is one kept ledger entry ("Hold it in the ledger"). The lines above had moved: the phone card and the export are PipelineTab.jsx's, not ListView.jsx:851; there is no `territoryMemberIds` — a territory's members are `standsInTerritory` (§0.351), through `territoryIdsOf`, and its options the saved list's names and every one a member stands in. The rule's screen side is src/utils/repFilter.js (recordOwner.js imports nothing). Also found: a deal kept from what was sent (a create, the Closed Lost dialog, an import) carried no org, so Mine dropped it until a reload — each carries the org it was sent to; the board says when a Rep filter under the Viewing slice can show none. The guard is tests/pipeline-filters.test.mjs.

### B6 — Accounts Owner filter and the Mine lists (Q10, Q3)

**Files:**
- AccountsTab.jsx :420-423 options (members by id); :761-764 → `isOwnedBy(a, picked)`, and "Unassigned" → `hasNoMemberOwner` (§2 rule 4).
- AccountsTab.jsx :279, :816, :847 (initials, sort, export): under Q10 A the cell and sort show `ownerWords` for a member owner and keep today's fallback to Assign Rep where there is none (`account.accountOwner || account.assignedRep` today — critique); the export cell `ownerExportName`, else Assign Rep. No visible change where an account has only an Assign Rep.
- The Mine lists onto the module (Q3 A, same answers): AccountsTab.jsx:681, ContactsTab.jsx:667 → `isMineOrOpen`; LeadsTab.jsx:1143-1144 → `isOwnedBy`. Their D8 HELD entries go.

**Browser check:**
- **Karen:** Owner → herself = the accounts she owns by id; Accounts, Contacts and Leads Mine as before.
- **Jeff as Admin:** "Unassigned" = accounts with no member owner — including ones with an Assign Rep set, or an owner name typed for no member (the demo org's 2). Under Q10 = A, an account whose Assign Rep is someone else no longer lists under that person; its Owner cell still reads the Assign Rep when it has no owner.

**As built (§0.356, 14 Dec):** as above, with Jeff's answers and these. The Owner box: for a role reading the whole org, active reps, every member owning a live account it sees here, and the viewer, by id ("Pipeline's rule + you"; `ownerChoicesOf`, src/utils/accountOwner.js, over `repChoices`); a Sales Rep only themselves. The Assign Rep is a box and filter of its own, by its typed name ("Add Assign Rep filter" — UKG's 655 accounts with only an Assign Rep are worked that way). The export: Owner the owner alone, Assign Rep its own column ("Separate columns"). A viewer with no member record here sees none under Mine, said on Accounts, Contacts and Leads ("None, say why"). The cell shows the Assign Rep only where the account has no owner at all — a removed member's id reads "A former member" (Q4). The tab waits for the team. A copy kept from a create or an import carries its org (Mine reads it), and the account import reads its rows back once every request has answered. The guard is tests/account-owner.test.mjs.

### B7 — Reports gate and slicer

**Files:** ReportsTab.jsx :163-247, :536, :1503, :2136-2137; reportScope.js whole; **pipelineReport.js `teamQuotaFor` :46-51** (critique: it reads `repsForSlice`, so without it every Rep, Team or Territory slice reads a quota of 0); users.mjs DIRECTORY_FIELDS (:561-563) under Q9 A.

**What changes:**
- `currentUserName` and `myTeamName` (:164-167) → by `currentUserId`.
- `myTeamMembers` becomes a set of ids from `memberIdSet`:
  - Admin and Dispatcher: null (whole org);
  - Manager: the Q9 team ids, plus themselves;
  - Rep: `memberIdSet([myIdHere])` — empty, matching nothing, while unknown.
- `oppInScope`, `actInScope`, `leadInScope`, `taskInScope` (:188-213) → `inMembers(row, ids)`. This drops the dead `o.assignedTo || o.accountOwner`, `a.rep || a.salesRep || a.assignedTo` and `t.salesRep || t.owner` chains.
- `scopedRepNames` (:185) → `scopedRepIds`.
- `reportsRep` (:125) holds an id. `rAllReps` (:222-226) → `repChoices`. `rAllTeams` and `rAllTerritories` (:227-232) → records by id. `reportsOpps` (:236-247) → by id.
- reportScope.js: `activityRepOf` (:19) and `leadRepOf` (:53) → owner id; `repsForSlice` (:26-33) returns ids; :39-99 compare ids (:90 `reps.has(u.id)`), their outputs carry `{ id, name }`.
- pipelineReport.js:50 → `reps.has(u.id)`.
- **The Dispatcher's Team slice (Q9 A):** a Dispatcher reads Reports whole-org and is offered every team (:110-111, :227-229 — critique), but its directory has no `teamId` (users.mjs:561-563). B7 adds `teamId` to the whole-org directory — a `tests/gates/rows.mjs` line change (:845-846), read as a change in who is shown what: a Dispatcher already sees each member's team name; the id of that team is added. Unverified whether any other reader of that directory is affected; the rows matrix will say.
- **The tasks slice that never existed (:1503)** is added, and History gets the sliced lists (:2136-2137 hand it the unsliced `roleFilteredOpps` and `roleFilteredTasks`). Both are the map critic's findings; built here because they are "whose records a slice holds".

**Tests:**
- report-scope.test.mjs :29-35, :110-113, :130, :135 (the `ActivityHistoryTab … opportunities={roleFilteredOpps} tasks={roleFilteredTasks}` pin), :141 (the `scopedRepNames={scopedRepNames}` pin), :143 — USERS gain ids (:12) (:135, :141 — critique). The rule that a blank rep is nobody's (:65-68, :109-111) is kept per reader.
- pipeline-report.test.mjs:46-57 (`teamQuotaFor` by rep and team name, :56-57) and :163-183 (`repsInScopeOf` returns names) rewritten on fixtures with ids; :214 repinned (critique).
- every-pipeline :119 stays.
- A Dispatcher fixture in the slice tests: a Team slice selects that team's members (critique).
- A null-caller case: a Rep with `myIdHere` null sees no rows.
- **MR5** — scan pins on the gate and slicers.

**Harness:** :849-854 (`repsForSlice` / `sliceActivities`), :921-925 (`activities={reportsActivities} scopedRepNames={scopedRepNames} settings={settings}`), :932-935 (`reps.has(u.name)` in pipelineReport.js) stale; repointed (critique).

**Browser check:**
- **Karen:** Pipeline & Forecast, Activity and Leads = her owned rows only; no slicer.
- **Jeff as Admin:** Rep, Team and Territory slices by id. A rep moves deals, activities, leads **and tasks**, and the slice's quota is that rep's (not 0). A renamed member is listed once.
- **A Dispatcher:** no Dispatcher test member is known to exist in QA (unverified); if none, the Dispatcher case is held by the unit fixture alone and said so in the state section.

**As built (§0.361, 16 Dec):** as above, with Jeff's answers (Q8, Q9, Q12 of the batch plan) and these. Which deals and members a figure sums is `sellersOf` (§0.359), so a team's quota counts who sells, as Sales Manager lists them. The leaderboard, the rep metrics and the won-deals section moved to ids here (their scope's rows could not be ids while they were names); the scorecard's picker stays by name until B9. Activity History's deals and tasks take the slice; the links that place a log on an account read every loaded deal, so a call on a colleague's deal keeps its account. The builder's accounts are narrowed and their deals placed over the whole list. A lead's assign takes the stored owner id and a lead import reads the list back, since Reports now reads both. R10's count found no Clerk id in a territory. The Dispatcher is held by rendered fixtures.

### B8 — Reports Performance

**Files:**
- :916-920 rep set → ids (the in-scope members, not names found on deals);
- :923-928 `visibleUsers2`, :942-947 `rUser`/`rWon`/`rLost`/`rOpen`, :968 sparkline, :1150-1151 activity ratio → by id;
- **:935-936 team attainment** → member-owned won deals over the summed quota (Q2 A; today it divides every won deal in view — critique);
- :296, :306, :307, :935, :948, :988, :990 → per Q8;
- repDeals.js:24, :58 (`dealRepOf`, its caller :1228) → by owner id, or retired;
- :1447-1471 the activity grid → ids, labels by name;
- :1784, :1847 the leads table → keyed by `ownerId`, "Unassigned" = `hasNoMemberOwner`;
- **`openPipelineByRep`** (pipelineReport.js:128-133, dead) removed with its import (ReportsTab.jsx:18), its test (pipeline-report.test.mjs:186-198) and its harness entry (:966-969) (critique).

**Tests:** quota-plan.test.mjs:473-479 → by-id finds; rep-deals.test.mjs:68-72; a team-attainment case with an unassigned won deal (left out of attainment, Q2 A).

**Harness:** :1259-1260, :1269-1272 (`dealRepOf`), :976-977 (the heat cells), :12063-12064 (`rUser` by name), :966-969 (removed) stale. New: "the leaderboard by name"; "team attainment counts unassigned wins".

**Browser check:**
- **Karen:** her leaderboard row's closed and attainment = owned wins.
- **Jeff as Admin:** no row for a stored name no member holds. Each rep's attainment matches Sales Manager's when Q8 = A. Team attainment = the sum of member-owned wins over the summed quota; Won Revenue per Q8.

### B9 — Saved-report templates

**Files:**
- :3408, :3440 (forecast vs actual) → by id, each quarter through `quarterAttainment`.
- :2430, :3788-3791, :3892-3894 (the scorecard picker) → value id, label name.
- :3797, :3801, :3814-3821 → by id.
- :3852-3856 (6-quarter history) → `quarterAttainment` per quarter.
- :4066-4077 (territory grid) → the owner's territory by id (Q9); the deal's own `territory` still wins.
- :2848 (pinned pace) — no member key; unchanged.
- :4789 (Recommendations) — the picker by id, but the request still sends the member's **current name**, since `recommendation_log` has only `repName` (Q14).
- **:3822 is not fixed here** (critique): the team activity ratio divides each rep's activities by the **selected** rep's open deals (:3800, :3821-3822). It is a figure bug beside the item, filed (§6); B9 converts the line to ids without changing what it divides by, so no UKG figure moves.

**Tests:** quota-plan :475; history-feed.test.mjs:95 (the :4077 pin, D5).

**Browser check:**
- **Karen:** her scorecard shows owned figures; the history bars come from `quarterAttainment` per quarter.
- **Jeff as Admin:** the picker is by id; the team ratio reads as before.

**As built (§0.362, 16 Dec; B8 and B9 as one batch):** as above, with Jeff's answers (batch plan Q10, Q11, Q13, Q14). Attainment counts `sellersOf`'s members, as B7 does, and each quarter is `quarterAttainment`. Quota pacing's who-sells half came in from step 32, since the library and Performance would have disagreed on one screen. With no quota in view attainment shows every win. The scorecard opens on the viewer when they sell. The t1 tile is the viewer's own this month, the panel beside it the scope's. The leads table came in with B8. The tab keeps its own two calls of the gate and the data; Home's are `roleGateOf` / `reportDataIn`, and a parity test holds them together until B11 makes them one.

### B10 — Activity History

**Files:**
- :5295-5326 (the account and contact pickers, :5300-5309, :5318-5326) → by id. OPEN_ITEMS:3833's Recommended is to pass a rep's lists through as the server granted them.
- :6080-6084 (Opportunity history) → `isOwnedBy(o, myIdHere)` for a member who cannot see all.
- :6268-6280 (Email to owner) → finds the member by `selectedOpp.ownerId`.
- The timeline "by X" labels — :5376, :5392, :5406-5424, :5463, :5478, :5486-5490, :6113, :6122, :6353 → `ownerWords`. Display only (:5612, :5881 read them).

**Tests (critique; OPEN_ITEMS:3861-3863 names them):**
- C3 (tests/merged-away-cleanup.test.mjs:356-372) moves here from B7: it runs the picker memos with `currentUserName: 'Karen'` and a by-name roster; it gets the member's id in place of the name.
- tests/roles.test.mjs:186-187 (`if (seesAllRecords) return all;` counted twice, ReportsTab.jsx:5298, :5316).

**Flag:** a rep's directory has no email (users.mjs:563), so Email to owner can never find an address for a rep. Filed.

**Browser check:**
- **Karen:** Opportunity history lists her owned deals, including any under an older name.
- **Jeff as Admin:** Email to owner finds the owner by id; the timeline shows current names.

**Closes:** OPEN_ITEMS :3833-3865.

**As built (§0.363, 16 Dec):** the pickers are `historyListsOf` — a rep's own by id (batch plan Q8), a Manager's what their Reports reads, which settles OPEN_ITEMS' Manager half. Opportunity history's own name test is gone: the deals handed in are gated by id since §0.361. Beyond the design: "Save as report" saves the history by a record filter in the report engine (Jeff, 16 Dec: "Make them work"), the period pills work, the closed deals' days, the blocked print windows, and the inner components at module scope.

### B11 — Report engine owner dimensions

**Files:**
- reportQuery.js :80, :106, :122, :136 → the current name by `ownerId` from `ctx.settings.users` (§2 rule 6); rows with `hasNoMemberOwner` in the Q2 bucket.
- reportPrompt.js:312-323 — checked, no change.
- **Server:** report-deliveries.mjs (`runReport`, :103 (map)) hands the org's id → name map, read where `users.org_id` is the delivery's org. Until it does, the emailed copy groups by stored name — no worse than today.

**Tests:** report-query.test.mjs:21+ — fixtures gain `ownerId` and a roster; a former member's row lands in the Unassigned bucket.

**Browser check:**
- **Karen:** a pinned report grouped by Owner shows her current name.
- **Jeff as Admin:** "Karen's deals" in the prompt still filters; the Owner group is by member; rows with no member owner go to the Q2 bucket.

**As built (§0.364, 16 Dec):** the engine reads the member by id, namesakes as two groups; the delivery runs over `reportDataIn` under the owner's gate (batch plan Q14), takes its slot before it sends, and refuses an inactive owner, a Technician and a template.

### B12a — The owner named by id on writes: the server (Q12)

Split from the first design's single B12, which was too large to verify in one commit and checked only the deal window (critique).

**Server:**
- `_lib.mjs` `stampOwnerId` (:395-410) and `ownerIdForUpdate` (:489-499) learn an id path. When the body has an `ownerId` key:
  - `null` clears the owner and the name together (a Manager's or Admin's choice; Q13 for a rep).
  - A `usr_` id must be a member of **this** org **and active** (Q12 A). `checkLinks` kind `'member'` reads only the id and the org (_links.mjs:75, `db.select({ id: users.id }) … where(and(eq(users.orgId, orgId), inArray(users.id, list)))` — critique), so the check is its own org-scoped read of `{ id, name, active }` (or `rosterUserById` and `.active`). Not a member: a 400 `field: 'ownerId'`; not active: a 400 in its own words, its own gate-matrix line. Nothing written either way.
  - The stored name is that member's roster name, paired as `importerDecides` does. The precedent is `importerOwners` (importerOwner.js:10, :18-19, a 400 `OWNER_NOT_MEMBER`).
  - An id equal to the stored owner is never asked again (a deactivated owner keeps their records).
- A name **named anew** that matches no member is a 400 in words.
  - A name the record already holds is never asked.
  - `keepsOwner` returns false for an ownerless row (_ownership.mjs:158), so the refusal tests "sent === stored text" itself. Otherwise every save of the 33 demo and QA deals would be refused.
- `keepsOwner` (:155-166): a body `ownerId` equal to the stored one keeps the owner, whatever the text says.
- **The deals bulk PUT too** (critique): opportunities.mjs:487-575 applies the same id path and the same refusal row by row before `rekeyBulkOwners` (:568; _lib.mjs:514-550) — a name new on a row that matches no member refuses the batch, naming its rows, nothing written. `rekeyBulkOwners` stops storing an unmatched name with a null owner.
- **Call sites:**
  - opportunities.mjs:429, :756-757, :531-568
  - tasks.mjs:120, :176
  - leads.mjs:179-186, :264, :281-287 — the gate compares ids, not name strings
  - accounts.mjs:325, :479 (the `accountOwner` owner only; `assignedRep` untouched)
  - contacts.mjs:162, :231
- **Left as they are:**
  - Activities — authors are stamped from the caller; email-inbound legitimately stores a sender with no owner (email-inbound.mjs:393-394 (map)).
  - The bulk POST imports (`stampOwnerIds`, _lib.mjs:435-458) and their ungated rep assignment (leads.mjs:130-158, opportunities.mjs:391-397) — filed.

**Tests:**
- tests/owner-writes.test.mjs (THE GUARD for §0.275).
- tests/owner-kept.test.mjs (:22 imports `keepsOwner`, :73 loops it over OWNER_NAME_COLUMNS) — gains the body-`ownerId` case per entity (critique).
- A tests/gates/answers.mjs line and a reaching request for each new 400 (not a member; not active; a name for no one; the bulk PUT's) (gate-matrix).
- An itest seeding its own `itest_owner_A/B` orgs proves that org B's member id is refused in org A, and an inactive member's id is refused (its DATABASE_URL_TEST guard first).

**Harness (critique):** scripts/mutate-import.mjs:6961 (`if (keepsOwner(stored, payload, entity)) return { change: false };`, _lib.mjs:493), :6985 (`if (nameKey in row && !keepsOwner(prior, row, entity))`), :7072 (opportunities.mjs `ownerIdForUpdate({ payload: data, entity: 'opportunity', ... })`) checked and repointed. New: "an inactive owner id is taken"; "another org's member id is taken"; "the bulk PUT stores a name for no one".

**Schema:** none.

**Browser check:** server only — Karen's and Jeff's saves through the existing screens (which still send names) land as before; read back `ownerId` and the name on one QA deal each. QA saves under the standing go — report what was saved.

### B12b — The deal rep gate (Q13)

- Beside opportunities.mjs:429, after :756, **and row by row in the bulk PUT** (:531-568, critique):
  - A non-Admin, non-Manager names only themselves; blank on create = the caller (`stampOwnerId` already does).
  - Taking an unassigned deal they can see is allowed.
  - Naming another member, or clearing the owner, is a 403 in words, nothing written; in the bulk PUT the batch is refused, naming its rows.
  - The caller id comes from `getCallerId` in this org, as leads.mjs:181 does.
- **Tests:** gate-matrix lines for each 403; owner-writes cases for a rep's single and bulk save.
- **Harness:** :106 and :319 (the leads assignment gate, which this mirrors) checked; new: "a rep hands a deal on", single and bulk.
- **Browser check:** Karen: naming a colleague on her deal is refused in words, nothing saved; read the row back. Jeff: hands a QA deal to a member; read back.

**As built (§0.365, 17 Dec; B12a and B12b as one batch):** one pure rule, `decideOwner` (src/utils/ownerDecide.js), read by `ownerDecided` / `ownersDecided` (_lib.mjs) over a roster read fresh (its cache removed). B12a's "a body `ownerId` equal to the stored one keeps the owner, whatever the text says" is departed from: every edit screen sends the stored id beside the name it edits, so an equal id is not named and the name decides until B12c-f; an id named anew beside a name that is not that member's is a 409 `stale`. An open invitation is refused whatever its flag. An ambiguous name refuses the bulk PUT whole, 409 (Jeff, 17 Dec: "Refuse it"); a row the read rule hides is answered as none; a lead request's Approve refuses a deactivated or invited requester (Jeff: "Fix it now"). The screens that pick an owner offer only active, joined members (src/utils/ownerPicks.js). Left on the older rule, filed: activities, the bulk POST imports, the contact and account bulk PUTs (state §0.365; OPEN_ITEMS "Left by §0.365").

### B12c — The deal window's picker

- OpportunityModal.jsx:1884 → `repChoices` (a rep: themselves only), sending `ownerId`; a held value drawn as itself.
- **The "+ New Rep" flow** (critique): useUserHandlers.js:97 hands back only `savedUser.name || payload.name`, and OpportunityModal.jsx:1235-1240 writes it into `salesRep`. It hands back the saved member's id with the name, and the picker holds it. **Unverified:** whether a freshly invited member is `active` — read before B12c; if not, Q12 A's active check refuses the new rep, and the flow says so in words.
- **Browser check:** Karen: Sales Rep offers only herself; a save keeps the owner. Jeff: pick a member, save, read back `ownerId` and the name paired; "+ New Rep" lands its id.

### B12d — The task assignee

- TaskRail.jsx:247, :301, :682 → `memberChoices` (every active member, Admins and Managers included — as today's list, TaskRail.jsx:247, critique), sending `ownerId`.
- **Browser check:** Karen and Jeff each assign a QA task and read it back; an Admin appears in the list.

### B12e — The contact owner

- ContactRail.jsx:867 → `repChoices` / its held value, sending `ownerId`. (AccountRail.jsx:343/:734 is the account's **Assign Rep**, not its owner, and is not touched — critique; Q10.)
- **Browser check:** Karen and Jeff each save a QA contact's owner and read it back.

### B12f — The lead pickers

- LeadsTab.jsx:390, :584, :588, :1367 and LeadModal.jsx:81 → by id.
- **Browser check:** Karen and Jeff each assign and convert a QA lead and read it back.

**As built (§0.366, 17 Dec; B12c, B12d, B12e and B12f as one batch):** the deal window's, the task rail's and the contact rail's owner pickers are one select of members by app id, `OwnerSelect` (src/components/ui/OwnerSelect.jsx), the Leads pickers and the lead window lists by id, all over one composition in src/utils/ownerPicks.js — a deal's, a contact's and a lead's Pipeline's rule + you (`ownerOptionsOf` over `ownerChoicesOf`, the role rule never copied), a task's every member (`taskOwnerOptionsOf`), the round-robin every active joined rep and every lead owner without the viewer (`leadRouteOptionsOf`; Jeff, 17 Dec: "Reps + lead owners"), each kept to members who may own records named anew; a held value drawn as itself, disabled, a name no member holds never a member (`HELD_NAME`). A save sends `ownerSaveOf`'s body: untouched, no owner key; a pick, the member's id and the owner the picker opened on (`fromOwnerId`), never a name. The server adds step 5b to `decideOwner`: a pick from an owner since changed is a 409 `stale` carrying who has it now (`current`), and the window keeps the pick and every edit, its second Save the pick (Jeff: "Keep edits, name owner"). Beyond B12c-f: the deals CSV import is checked whole by `?check=true` on the bulk POST and PUT before any write (Jeff: "Check whole file"; built in place, not extracted); Automations' Assign to offers the task picker's members (Jeff: "Same as owner pickers"); a Sales Rep's contact picker offers herself alone — the server still takes any active member, filed (Jeff: "Screen only, file it"); Complete and Snooze send the move alone; "+ New Rep" lands by id and is offered only to a role reading the whole org. B12c's unverified "+ New Rep" case read: a member not yet joined is said in words, never shown picked. Left, filed: state §0.366; OPEN_ITEMS "Left by §0.366".

### B13 — SPIFF claims by id (only if Q14 = A)

**Data step first:**
- `db/apply-spiff-rep-id.mjs` on the apply-sales-tax.mjs pattern: `ADD COLUMN IF NOT EXISTS spiff_claims.rep_id text NULL` + an index `(org_id, rep_id)`; checks only without `--apply`.
- Run on the TEST database, then the app database, on Jeff's go, before any code names the column (guide §18c).

**Server:** spiff-claims.mjs :21-24 `sameName`, :46-52 `claimsSeen`, :127-136 the create, :193, :257, :223 (re-read, revision, :13-52 and :114-144).
- New claims stamped by id:
  - a rep: their own id (`resolveCaller`, :129-131), as their name is today;
  - a Manager or Admin: **the member they pick, by id** — today they file "for the deal's rep, as sent" / "the body's rep" (:126, :133-135) — checked as a member of this org; the deal's owner is only the picker's default (split finding product-9 and critique). Refused in words only when the id named is no member of this org.
  - **A claim with no deal stays valid**, as today (:36-38 `pairFree`, :139 "no deal asks nothing"); a claim on a deal with no owner is not refused — the Manager picks the rep.
- Reads go by id; `sameName` stays only for claims with no id.

**Backfill (a write — Jeff's go):** fill `rep_id` on the 7 of 9 claims that name exactly one member (demo and QA only; an empty column filled, nothing overwritten). The other 2 stay readable by name.

**Screens:** HomeTab.jsx:909, SalesManagerTab.jsx:566-567, ModalLayer.jsx:1347 (the claim window's rep picker by id for a Manager).

**Tests:** tests/gates/rows.mjs:808 gains `repId`. Whether ownership-registry must know the table is **unverified**.

**Harness:** :4716-4719, :28720-28731, :32155-32162 (`sameName`).

**As built (§0.367, 17 Dec; B13 with the SPIFF claims endpoint hardening, the batch plan's rows 21 and 22, as one batch):** the data step first, in its own commit — db/apply-spiff-rep-id.mjs added `spiff_claims.rep_id` (text, nullable) and `spiff_claims_org_rep_idx` CONCURRENTLY, on the TEST database 17 Dec and on the shared database by Jeff (18 Dec, read back: rep_id text nullable, its index valid, 0 of 9 claims holding an id), before any code named the column (Jeff, 17 Dec: "Go (Recommended)"). One rule in src/utils/spiffClaims.js, the server's and the screens': a claim is its member's by id (`isOwnClaim`), one filed before the column by the name it holds until the backfill; `sameName` is gone. New claims are stamped by id: a rep her own id and roster name; a Manager or an Admin the member picked by id in the claim window's "Claim for" (`OwnerSelect`, opened on the deal's owner — the owner only the default), asked as a `member` link, any member of the org, deactivated or invited too (Q14 A); a claim with no deal still valid. Beyond B13, with Jeff's answers: claims read by an Admin and a Manager whole, a Sales Rep her own, every other role none (batch-plan ANSWERS-2.md Q4 A); the figures the server's from the SPIFF and the deal as stored ("Server works it out (Recommended)"); a new claim on an active SPIFF and, where it names a deal, a Closed Won one (a claim with no deal still allowed), a Sales Rep's on her own deal ("Won deal, active, own (Recommended)"); the status forward only and the deal, SPIFF, member and figures fixed ("Status forward only (Recommended)"); the server org-wide for a Manager, Sales Manager narrowed to the team by id ("Org-wide, screen by id (Recommended)"). Home's card and Sales Manager's list by id, the member drawn by their name now. The ownership registry was not told of the table (no test requires it). The backfill waits for prod ship 2 ("Once, after prod ship 2 (Recommended)"), its count with the SPIFF entries the figure rule would refuse. Left, filed: state §0.367; OPEN_ITEMS "Left by §0.367".

### B14 — Manager narrowing by id (only if Q11 = B)

**Files:**
- App.jsx :826-840, :885-909 and roles.js:86-87 in **one** batch, through one rule.
- `_jobRoster.mjs:55-57`, `:82-85` build `managerByRep` in the Manager's own org (`rosterOf` filters by org, :49).
- auth.mjs:150 and _callerRole.mjs:27-29 hand over the ids.

**Tests:** EP3; roles.test.mjs :73-92, :85-88, :109; tests/gates/rows.mjs:599-604 — each changed line read as a change in who is shown what; merged-away-lists.test.mjs:1058-1059.

**Harness:** :36350-36353, :3145-3148.

**Browser check:** needs a Manager test member who holds a list. No screen writes one today, so this needs its own design.

## 4. Data and schema steps

- **B1-B12f write no data and change no schema.** Deals, tasks and activities already hold `ownerId`. The 33 named-but-unowned deals (32 demo, 1 QA) are left as they are: they still save, and they count as unassigned. B12a-f's browser checks save QA test rows under the standing go.
- **B13 (if chosen):** one additive, nullable column and index on the shared database, TEST first. A backfill of 7 demo and QA rows, on Jeff's go.
- **Before B2, required read-only checks** (SELECT-only counts on the app database, reported to Jeff as the census was — not a question; building without them would be guessing at which real figures move, critique):
  - **R1** — rows with `ownerId` null whose name matches a member's in any case. These flip from counted to not counted.
  - **R2** — leads, accounts and contacts whose name differs from their owner's current name.
  - **R3** — UKG's 2 ownerless activities: is the author blank, a member's name or an address?
  - **R4** — saved reports with a `where` on owner, assigned_to or rep. (Automations are already 0.)
  - **R5** — UKG reps over 100% this quarter (matters only for Q6).
  - **R6** — UKG deals (won and open) carrying `implementationCost` (decides whether Q8 moves a real figure — Won Revenue and Pipeline Value both).
  - **R7** — per org: whether every member's `teamId` agrees with the teams' `repIds`; and the members (Managers too) whose `team` is set and `teamId` is null (critique).
  - **R8** — QA's `unassignedDealsVisibleToReps`.
  - **R9** — per org, UKG first: the open tasks an Admin's or Manager's Home plate drops under Q3 A (owned by another member), so B2's browser check has its expected count (critique).
  - **R10** — per org, UKG first: team and territory list entries (`repIds`, `managerId`, `ownerId`) that are Clerk ids, not `usr_` ids (critique). If any territory holds one, a Dispatcher (whose directory has no `clerkUserId`, rows.mjs:846) cannot resolve it: the build stops and asks Jeff before B7.
  - **R11** — the role of the member QA's one `profile.managerId` names (decides Q11 B's stated consequence; critique).
- **Code reads before B1, not the database:**
  - whether every client deal row keeps `orgId` (useOpportunities.js:173, :219);
  - whether a Manager's `/users` read is the full roster with profiles (users.mjs:565 gates on `ADMIN_ROLES`);
  - before B12c: whether a freshly invited member is `active`.
  - (Answered, dropped: deals have no `closeDate` column — tests/deal-fields.test.mjs:182.)

## 5. What UKG's numbers do (real data)

| Screen | UKG change |
|---|---|
| Home quota card, pipeline, closing this quarter, "+ Commit" | **None.** Name match and id match select the same 20 deals, and none is unassigned. `quarterAttainment` sums the same `parseFloat(arr)` (pipelineReport.js:22-23, :177; HomeTab.jsx:421). |
| Home quota percent | Moves only if a rep is over 100% **and** Q6 = A (R5; quotas not read). |
| Home plate, greeting's overdue/today counts, done this week (Admin, Manager) | **Drop** from every member's open tasks to their own plus unassigned (Q3 A; count R9). A Sales Rep's: unchanged where the server already hands only their own and unassigned (rep task scope unverified). |
| Home deals advanced, Worth Your Attention (Admin, Manager) | **Drop** from every deal in the org to their own (Q3 A). A rep's: unchanged (all 20 are owned, names match). |
| Activities (Home, Sales Manager's last activity, Reports' counts) | Only the 2 ownerless activities can move: today they count for whoever their `author` names, by id for nobody (R3). |
| Reports and Sales Manager deal figures | None, except Reports' Won Revenue, Pipeline Value, comparison, average deal, team and rep attainment under Q8 A or B if any deal carries `implementationCost` (R6). |
| Reports scorecard team activity ratio | None (the :3822 bug is filed, not fixed here). |
| Reports Team / Territory slices | None if R7 finds every UKG member's `teamId` set and agreeing, and R10 finds no Clerk-id entry outside the team lists `namesMember` already reads; else the R-check names the members who would move. |
| Digest and alerts | None; already by id. |
| Contacts | The 5 "jeffrussell1" contacts show the owner's current name under Q4 = A. The 238 contacts owned by a removed member's id read "(former member)" under Q4 = A, and fall under "Unassigned" in any filter (`hasNoMemberOwner`). Who sees them does not change: reps already cannot (contacts.mjs:104). |
| Exports | Owner cells hold the current plain name (Q4 A); for UKG's deals, tasks and activities that is the stored name already. |
| Recommendation log, SPIFF | None in this item (UKG has no claims; the log stays by name unless Q14 = C). |

**Accelerep QA:**
- Its 3 no-rep, no-owner deals leave every member's Home (Q1 = A).
- "Nobody TEST3b" counts for no one, as today, and reads "Nobody TEST3b (not a member)" under Q4 = A.

**The demo org:**
- Its 32 deals named for 11 non-members stop being leaderboard rows and Rep-picker entries (ReportsTab.jsx:223-226 adds deal names today; MAP :659).
- In the report builder they fall into the Q2 bucket.
- Its 2 accounts with an owner name but no id move into the Accounts "Unassigned" choice (Q10 A).

**On prod after the ship (read only):** read UKG's Home, Reports and Sales Manager figures before and after; they should be equal, except for the Admin/Manager Home rows above and any R3, R5, R6, R7 or R10 finding.

## 6. Filed instead of built (each to OPEN_ITEMS "Left by §0.349")

- **Every site still in the HELD ledger,** with its reason.
- **The rename carry** — writing the new name onto records at a rename. It may start only after every owner save sends the member id (B12a-f):
  - A deal window open during a rename would send the old name back.
  - `keepsOwner` then fails (_ownership.mjs:164), and `ownerIdForUpdate` (_lib.mjs:489-499) resolves the old name to null or to whoever took it.
  - `rekeyBulkOwners` (_lib.mjs:514-550) has the same path.
  - Its design: one update per owned table, `org_id AND owner_id AND <name> = :old`, in the rename's batch (the `_stageRename.mjs:1-8` precedent), in a new `_memberRename.mjs`.
- **recommendation_log `owner_id`** (unless Q14 = C):
  - `owner_id text NULL` + an index, written from the roster row in each job's own org;
  - dedup and read by id (writers ai-score.mjs:315, pipeline-alerts.mjs:215-220/:281; dedup :192-210; reads recommendation-log.mjs:24-29, :146, :193).
- **The public API:** an `owner_id` output and a `?owner_id=` filter beside `rep`, which stays a published contract (public-api.mjs:144, :167, :240-241, :314, :362, :409).
- **Automations:** an "Owner is (member)" condition by id (automationEvents.js:83, :208; dispatch-automations.mjs:69), and `{{sales_rep}}` as the owner's current name. No rule uses a name condition today.
- **merge.mjs:53-59** `mergedOwnerId` (:190, :810) — wrong only when both records show the same text with different owners. Low.
- **A removed member's records** — UKG's 238 contacts; users.mjs:1373 leaves the id. No write to real data without Jeff naming the owner.
- **The imports' rep assignment gate** (bulk POSTs: leads.mjs:130-158 and :176-178; opportunities.mjs:391-397). The deals bulk **PUT** is not filed: B12a-b gate it.
- **An account's Assign Rep by id** (Q10 C) and an account Owner picker on the rail — the rail has no `accountOwner` field (critique); a new field, its own design.
- **Writes beside the item:**
  - a task's or activity's Undo restoring by name (tasks.mjs:120, activities.mjs:134);
  - activities stamped by name (useActivities.js:149);
  - Sales Manager's 1:1 task by name (SalesManagerTab.jsx:1245).
- **Who a Manager manages** (if Q11 = A) — its natural home is `profile.managerId`, written and checked since §0.212 (users.mjs:1284-1288).
- **Figures beside the item:**
  - The digest's health score, a hand copy of Sales Manager's (digest.mjs:431-451 vs SalesManagerTab.jsx:90-95) — one shared function.
  - The digest averaging percents where Sales Manager weights by quota (digest.mjs:490-491).
  - Home's and Sales Manager's two Commits (if Q7 = A).
  - **The scorecard's team activity ratio** divides each rep's activities by the selected rep's open deals (ReportsTab.jsx:3800, :3821-3822 — critique).
- **Sales Manager's Stuck Deals has no rep test** (SalesManagerTab.jsx:1560).
- **Email to owner has no address for a rep** (users.mjs:563).
- **Rebuilding the Viewing bar** for Admins and Managers, as a feature (if Q5 = A removes the dead code).
- **A rename fires `dealAssigned`** (useOpportunities.js:177).
- **A "N deals have no owner" note** on Reports' totals (if Q2 B is not chosen).

**As built (§0.368, 18 Dec; the rep-deals follow-ups A1-A4, the batch plan's steps 27 to 30, as one batch):** of the list above, an account Owner picker on the rail by member id (the Assign Rep stays a typed name — Q10 A; its "by id" not built); the dead Viewing bar's file deleted (ViewingBar.jsx; its rebuild stays filed); and the no-owner note as one line on Reports' Performance for an Admin or a Manager reading the whole company — "Closed won includes N won deals ($X) with no member owner — they count toward no one's attainment." (Jeff, 18 Dec: "Reports line (Recommended)", then "Use "Closed won""). With them the Viewing slice is set only as its move is taken, a new deal or task under it opens on the viewed rep by id, an account's owner is drawn by id wherever it is named, and the merge windows compare owners by id; merge.mjs's pick by name (above) stays filed. Left, filed: state §0.368; OPEN_ITEMS "Left by §0.368".

**As built (§0.369, 18 Dec; the rep-deals follow-ups B, the batch plan's step 31):** of the list above, the imports' rep assignment gate — all four CSV imports decide every row's owner by the single saves' rule (`ownersDecided`, `create: true`), a Sales Rep's deals and leads naming only herself, a file naming anyone who cannot own records refused whole with its rows named, every file checked before its first write; a blank owner where "Rows with no … go to:" says (Jeff, 18 Dec: "All four imports (Recommended)", "Refuse whole file (Recommended)", "As creating one (Recommended)", "Pick on the import (Recommended)", "offer the same choice on contacts and accounts imports"); and the writes beside the item — an activity logged by its caller by app id and never moved by an edit, its Undo keeping its stored owner by id (`activityOwnerOf`; a task's Undo by id since §0.365). Found done by §0.366 while building: Sales Manager's 1:1 task (it seeds no name; the task rail opens on the viewer by id) and a rename firing `dealAssigned` (sent by owner id alone). Not built: the rename carry (Q4 A — a stored name is history). Left, filed: state §0.369; OPEN_ITEMS "Left by §0.369".

**OPEN_ITEMS this closes:** (c) :3369; the Activity History by name :3833-3865 (B10).

**OPEN_ITEMS this narrows:**
- :1893-1908 — Home joins `quarterAttainment`. Reports' `implementationCost` stays under (e) :3371 unless Q8 = A or B.
- :2028-2031 — the `a.salesRep` reads go.
- :2316-2320 — figures stop moving on a rename; the stale text stays.
- :3602-3629 — a rep's emailed report and on-screen rows agree.

## 7. Docs that disagree with the code (flagged; corrected in B1 by the doc-ordering rule, wording for Jeff to see in the commit)

1. **CLAUDE.md:133-135** says "server-side `canSeeAll` hands them the whole org; client `managedReps` narrowing is the only Manager scoping". There are **three** Manager scopings (critique):
   - roles.js:86-87 narrows a Manager's **deal** reads on the server, by name, reaching opportunities.mjs:359, quotes.mjs:313, documents.mjs:183 and _dealAccess.mjs:52/:80 through `dealReadContext` (_dealAccess.mjs:33-40). It is inert only because no row holds the list.
   - Reports narrows a Manager to their team's member names (ReportsTab.jsx:168-176), and a Manager with no team to themselves (:177-178).
   - Sales Manager narrows `visibleReps` to the Manager's `teamId` or team (SalesManagerTab.jsx:918-922).
   - App.jsx:834-839 says "five of six entities", which fits the code.
   - The new wording names all three and follows Q11.
2. **Guide :963** says the branch "exists only in `opportunities.mjs`". It now lives in roles.js and reaches four functions; the guide's wording names the other two scopings too.
3. **OPEN_ITEMS:4212** says "`managedReps` lives in Clerk's publicMetadata". Since §0.163 it is the roster row (_callerRole.mjs:16-19, roles.js:69-71).
4. **Guide §5b :191** says the ownership fields are name strings that survive a roster wipe. That contradicts :962 and the `ownerId` model. Whether a re-provisioned member keeps their `usr_` id is unverified.
5. **CLAUDE.md:217-218** says "A delete's Undo keeps the stored owner by id (`restoredOwner`)" of deals. Deals have no Undo (useOpportunities.js:65-66); `restoredOwner` is used only by contacts.mjs:161.
6. **App.jsx:218-221** says "~30 comparisons", and that `currentUserId` is "consumed in the next commit". It is consumed at :1446, :1479, :1525. Fixed in B2.
7. **Two copies of `isAppUserId`** (_ownership.mjs:58-59, activityView.js:51) — one in B1.
8. **Guide §18b160 rules 1-2 (:5221-5222) and CLAUDE.md:263-267** say Home reads `visibleAllPipelines`. After B2 Home's own figures read the member's owned deals from every loaded deal; amended in B2's commit, not B1 (the doc rides the code it describes).

Also a dormant disagreement:
- The two Manager rules disagree on unassigned deals: App.jsx:829 hides them (`managedReps.has(undefined)`); roles.js:87 shows them (`!deal.salesRep`).
- Any save of a Manager's row would **erase** `managedReps`: users.mjs `sanitize` (:131-195) builds a profile without it, and `upsertUser` (:668, :675) keeps only `quotaPlans` and `forecastCalls` (`keepQuotaPlans`, _lib.mjs:61-70).
- A backup restore inserting a member with the file's profile could wake the by-name path (OPEN_ITEMS:3824-3828; backup.mjs:443 (map)). No file that does so was found.

## 8. Where the parts disagreed, and how it is settled

- **The Manager narrowing:**
  - The rule and screens parts recommended re-keying by id now; the data and tests parts recommended leaving the code and correcting the docs.
  - The data part's census (no row holds `managedReps`; nothing writes it; a save erases it) came after the first two parts marked it unverified.
  - Q11 asks. Its Recommended is to leave the code.
- **SPIFF claims and the public API:**
  - The data part puts a SPIFF `rep_id` in this item; the tests part holds SPIFF by name and adds the public API's id filter now.
  - Q14 asks. The Recommended follows the data part on SPIFF and files the API.
- **Home's Commit:** the rule part renames Home's label and moves the sum into pipelineReport.js; the screens and tests parts file it. Q7 asks.
- **Batch order:** the tests part puts the guard first with no behaviour change; the screens part puts the rule and Home together. Q15 asks.
- **Report Owner dimension:** grouping by id with a label (rule part) or name-valued by current name (screens part). Settled as name-valued (§2 rule 6): same groups while no two members share a name (census), and saved filters keep working.
- **Reports' task slice (:1503):** built in B7 (screens part), not filed (tests part). It is whose records a slice holds.
- **The read-only checks:** the first design asked Jeff (old Q15); the critique showed the design's own parts had already run SELECT-only counts and that building without them is guessing. Settled as required steps (§4), reported to Jeff.

## 9. Questions for Jeff

1. **Unassigned deals in a member's own figures** (quota, Home cards, leaderboard, health).
   - **A (Recommended):** they count for nobody. Home matches Sales Manager, the Monday digest and the alerts. Accelerep QA's 3 unnamed open deals leave every Home; they stay visible on the Pipeline board. UKG has none.
   - **B:** count for nobody, and an Admin's or Manager's Home also shows one line, "N deals have no owner", linking to them. Nothing is quietly dropped; it is a small extra card to build and test.
   - **C:** keep today's Home. One deal is counted on every member's card at once, and Home keeps disagreeing with Sales Manager and the digest.

2. **Rows with no member owner in Reports** — unassigned, owned by a removed member, or typed for a non-member: the demo org's 32 deals for 11 people, QA's "Nobody TEST3b", UKG's 238 contacts. All of them are one "Unassigned" everywhere (every filter's Unassigned choice and every Unassigned group).
   - **A (Recommended):** pickers offer members only, and such rows fall under that one "Unassigned" choice and group. Attainment — a rep's and the team's — counts only deals owned by members inside that quota; a plain total (pipeline, won revenue) counts every deal in view. Attainment adds up from the rep rows, the company total still shows all revenue, and the demo org's 11 invented "reps" become one Unassigned group. The team attainment figure on Reports drops wherever an unassigned deal was won.
   - **B:** as A, and Reports' totals also say "including N deals with no owner". Nothing is hidden inside a total; a small extra note to build and test (as Q1 B is for Home).
   - **C:** as A, but each stored non-member name is also offered as a greyed "(not a member)" choice that filters by that text. The demo deals can still be found by the old name, but the name rule lives on beside the id rule in every picker.
   - **D:** every total counts only owned deals. Totals always equal the sum of the rows, but an unassigned won deal is missing from the company's revenue.

3. **"Mine" lists and Home's own tiles.**
   - **A (Recommended):** keep each Mine list as it is, named through the module: Pipeline, Accounts, Contacts and Tasks show yours plus unassigned; Leads shows only yours. Home's tiles become the signed-in member's own: "On your plate", the greeting's overdue and today counts, and "done this week" show yours plus unassigned tasks (the task-popup rule); "deals advanced" and "Worth your attention" show your own deals. No Mine list changes. An Admin's **and every Manager's** Home stops listing every member's tasks and deals (in UKG too — the read-only count R9 gives the number); the team view stays on Sales Manager and Pipeline's All.
   - **B:** every Mine shows only your own records, Home's tiles too. Unassigned records are found only under All, and four lists change.
   - **C:** every Mine includes unassigned, Leads too; Home's tiles as A. Every rep's Leads Mine fills with the unclaimed lead pool.

4. **The name shown for a record's rep, and what a rename does.**
   - **A (Recommended):** on screen, the owner's current name, looked up by id. The stored text is kept as history, never rewritten. A deleted member's records read "Name (former member)"; a name typed for a non-member reads "Name (not a member)"; else "Unassigned". A CSV export writes the current name plain (else the stored text), never the "(former member)" words, so an exported file imports back by name. Renamed reps show their new name everywhere with no data change. UKG's 238 contacts read "(former member)". The public API's `sales_rep`, `{{sales_rep}}` and webhook payloads keep the stored name until their filed items.
   - **B:** the owner's current name, else "Unassigned" — the deal emails' `ownerLabel` rule. Simpler, but the demo org's typed names and deleted members' names disappear from view.
   - **C:** A, and also rewrite the stored name on every record the member owns, in the same save as the rename. Text outputs stay current too, but it must wait until every owner save sends the id (B12a-f) — otherwise a deal window open during the rename silently unassigns the deal. It rewrites real UKG rows on every rename.
   - **D:** keep showing the stored name; only decisions use the id. A renamed rep's old deals count as theirs but show the old name.

5. **The Viewing slice** — only Sales Manager's "Their pipeline" sets it; the Viewing bar is never drawn, and nothing sets Team or Territory. Today the slice narrows Pipeline, Tasks, Home's pinned reports, "deals advanced" and "Worth your attention", Reports and Quick log.
   - **A (Recommended):** the slice narrows only Pipeline and Tasks, by id. While a rep's slice is set, both show that rep's records whether Mine or All is picked (the Tasks feed's activities too). Home, Reports and Quick log ignore it: Home always shows the signed-in member's own figures, and Reports and Quick log show what they show with no slice. The dead Team and Territory branches, the unused lists and the never-drawn bar's import are removed. "Their pipeline" stops opening a near-empty board and task list; pressing it no longer quietly narrows Reports and Quick log to that rep. Rebuilding the bar is filed as a feature.
   - **B:** as A, but Home becomes that rep's card while the slice is set (a "view as" Home). Useful for coaching, but a bigger change: Home must read that rep's quota, which a Manager's roster may not carry (unverified), and it can confuse the member about whose numbers they see.
   - **C:** convert the slice to ids and keep it on every screen it reaches today. Reports and Quick log stay narrowed to the rep after "Their pipeline" until Clear is pressed on Pipeline; Home's own figures still ignore it (B2); dead code is converted for no one to reach.

6. **Home's quota bar past 100%.**
   - **A (Recommended):** the bar fills and stops at full; the words show the real figure ("Closed 140%", "+ Commit 165%"), as Sales Manager does. Home and Sales Manager say the same percent; one test pin changes.
   - **B:** keep the cap on the words too. A rep at 140% reads 100% on Home and 140% on Sales Manager.

7. **"Commit" names two figures.** Home's is the rep's open commit-lane deals closing this quarter; Sales Manager's is the forecast call a Manager types for the rep.
   - **A (Recommended):** leave both as they are in these batches and file it as its own item. No figure changes beyond Q1's: an unassigned commit-lane deal closing this quarter leaves Home's "+ Commit" (none in UKG).
   - **B:** keep both figures, rename Home's (for example "In commit"), and move its sum into pipelineReport.js beside `quarterAttainment`, reading the day through `dayOf`. No further figure changes, and the two screens stop using one word for two numbers; a little more in B2.
   - **C:** Home shows the Manager's call when one is set for the quarter, else the deal sum marked as an estimate. The rep sees what their Manager sees, but it is the Manager's figure, and a rep with no call sees the estimate.

8. **Implementation cost in deal value.** Reports adds it into its prior period, Won Revenue, open Pipeline Value, team and rep attainment, comparison and average deal (ReportsTab.jsx:296, :306, :307, :935, :948, :988, :990); Sales Manager, the digest and Home do not.
   - **A (Recommended):** ARR only, everywhere. One rep has one attainment on every screen, and one deal one value. Reports' Won Revenue, Pipeline Value (open deals too), comparison, average deal and attainment each drop by any implementation cost (read-only count R6 first).
   - **B:** attainment ARR only (rep and team); Reports' headline totals keep the fee. Attainment matches every screen, but Reports' Won Revenue and the attainment beside it measure different things.
   - **C:** ARR plus implementation cost, everywhere. Sales Manager, the digest and Home rise, and the shared helper changes.
   - **D:** leave it. Reports keeps disagreeing with the other three for any deal with a fee.

9. **Which list decides who is on a Team or Territory slice** (Reports, Pipeline's territory filter, Sales Manager's team view)? Today it is each member's team or territory name.
   - **A (Recommended):** teams by the member's `teamId` (what Sales Manager reads first, :920, paired with the name on every save since §0.222), falling back to the stored team name only for a member whose `teamId` is empty (an old tab's save or an import's row can leave it so), held by the guard; territories by the territory's own `repIds`, since members have no territory id; a list entry holding a member's Clerk id (UKG's team) read as that member. A Dispatcher's member list gains each member's `teamId` so their Team slice works. Read-only counts first (R7, R10) of name-only members and Clerk-id entries. Renaming a team or territory never moves a deal out of its slice; the members R7 finds name-only still move on a team rename until their next save pairs them.
   - **B:** teams by the team's own `repIds` (the Teams page's count). The slice matches the Teams page exactly, but members invited before §0.168 may be missing.
   - **C:** keep matching by name. A team rename or a legacy name still breaks the slice.

10. **An account's two people: Owner (`accountOwner`, has an id) and Assign Rep** (`assignedRep`, a typed name with no id, set by the Account rail and the territory rule). The Accounts Owner filter matches either today.
    - **A (Recommended):** the Owner filter goes by owner id only; Assign Rep stays shown and can get its own filter later. An account lists under exactly one person — one whose Assign Rep is Karen but whose owner is Ryan lists under Ryan only. The "Unassigned" choice now lists every account with no member owner, including ones with an Assign Rep or an owner name typed for no member (the demo org's 2). The Owner cell, sort and export still show the Assign Rep where there is no member owner, as today.
    - **B:** keep matching Assign Rep by name beside the id. One account lists under two people, and the name half keeps breaking on renames.
    - **C:** give Assign Rep an id column first (additive, nullable). A schema change and a write change before this batch.

11. **A Manager's list of reps (`managedReps`).** No member row holds it, nothing writes it, and saving a Manager's row would erase it, so it narrows nothing today. CLAUDE.md says the server hands Managers the whole org, but roles.js:87 would narrow their deals on the server, by name, if a list existed — and Reports and Sales Manager already narrow a Manager to their team.
    - **A (Recommended):** leave the code. Correct CLAUDE.md, the guide and OPEN_ITEMS to say what it does — all three Manager scopings — and file "who a Manager manages" as its own decision, with "reports to" (`profile.managerId`, by id) as its natural home. No Manager sees anything different; the dormant by-name code stays, held by the guard.
    - **B:** now, a Manager's reps are the members whose "reports to" names them, by id, on the screen and the server through one rule, with the Manager's own records and unassigned deals always shown; a Manager nobody reports to sees the whole org, as today (an empty list means every rep, App.jsx:829). In Accelerep QA the one member named as someone's manager would see only that rep's deals plus unassigned and their own — if that member is a Manager (not yet read; R11). Every customer who fills in "reports to" gets narrowed Managers; Managers nobody reports to change nothing.
    - **C:** remove the server's Manager narrowing. The code matches CLAUDE.md, but a rule built to be re-keyed is deleted, and the screen's branch (which CLAUDE.md says must stay) is the only one.

12. **What the server accepts as a record's owner** (the deal window's Sales Rep and a task's Assigned to are typed freely today; the deals bulk save re-keys any typed name).
    - **A (Recommended):** the screen picks a member and sends their id. The server checks they are an active member of this organization and writes their name beside it — on every save, the deals bulk save included. A typed non-member name is refused in words when it is new on that record, nothing saved; a name the record already holds is never asked; a deactivated owner keeps their records. No new "named but owned by nobody" records from any screen (the file imports stay filed); the 33 demo and QA deals still save and count as unassigned; nothing in the database changes. A freshly invited rep picked from "+ New Rep" may be refused if invitees start inactive (to be read before that batch).
    - **B:** as A, but any member may be picked, active or not (as today). A deal can be handed to someone who cannot sign in, and the alert job, which skips inactive owners, alerts nobody about it.
    - **C:** the picker sends an id, but any typed name is still accepted. Names that match no member keep arriving; those deals look assigned and count for nobody.
    - **D:** leave writes as they are and file them. The screens read by id, but new unowned names keep being stored, silently counting for nobody.

13. **A Sales Rep handing a deal to a colleague.** Today a rep can create a deal in a colleague's name or move one they can write to a colleague, one at a time or in a bulk save; leads already refuse this. Under the id rule such a deal counts on the colleague's quota.
    - **A (Recommended):** as leads do. A rep's new or saved deal names only themselves (blank means theirs), in a single or a bulk save, and a rep may take an unassigned deal they can see. Giving a deal to someone else, or clearing its owner, is for Managers and Admins — refused in words, nothing saved (a bulk save refused whole, naming its rows). File imports stay as they are, filed with the leads import question. A rep asks a manager to hand a deal on.
    - **B:** exactly as leads: any owner change by a rep is refused, taking an unassigned deal too. Only a manager can pick up an unassigned deal, and deals have no "request it" flow.
    - **C:** leave it and file it. A rep can still put a deal on a colleague's quota.

14. **Records that name a rep only by name:** SPIFF claims, the recommendation log, the public API's rep filters, automation conditions, the merge window's owner pick.
    - **A (Recommended):** in this item, SPIFF claims only. Add a nullable `rep_id` column (TEST database first, then the app database on your go); stamp new claims by id — a rep's with their own, a Manager's or Admin's with the member they pick (the deal's owner offered first), checked as a member of this org; read old claims by name; fill the id on the 7 of 9 demo and QA claims that name exactly one member (a separate go). A claim with no deal stays allowed, and a Manager can still file for any member, as today. File the rest, each with its design, the public API's `owner_id` filter beside `rep` among them. Home's and Sales Manager's SPIFF lists follow the one rule; the others keep reading names until their items (no automation tests a rep's name today).
    - **B:** none in this item; the guard holds each by name, with its reason. No database change, but a renamed rep loses sight of their old claims and log rows, and Home's SPIFF card stays an exception to the rule.
    - **C:** all of them in this item. A much bigger batch with two schema changes, and filling the log's ids writes 818 rows, 352 of them real UKG rows.

15. **Batch order.**
    - **A (Recommended):** the rule and the guard first with no screen change, then Home, Sales Manager, the Viewing slice, Pipeline, Accounts and the Mine lists, Reports (five batches), then the writes (six small batches: the server's check, the deal rep gate, then one screen each), then any database work. Each step is small and checked, and the guard's list only shrinks.
    - **B:** the rule and Home together first, then the rest in the same order. Home is fixed one commit sooner, but the first commit is larger and its guard starts beside a behaviour change.
    - **C:** one large batch. Fewer commits, much harder to verify and review.

## 10. Critique record

**Upheld by both skeptics — folded in:**
- correctness-bulk-put-bypass — §1, B12a, B12b, Q12, Q13, §6 (bulk PUT no longer filed).
- correctness-assignrep-is-not-owner — AccountRail removed from the pickers (B12e note), §2 rule 7, §6.
- correctness-null-id-sets — `memberIdSet` / `inMembers` (§2 rule 1), D8, B5, B7, MR1.
- correctness-home-tiles-unconverted — §2 Home reader table, B2, Q3.
- correctness-tasks-mine-hides-slice — §1 item 3, B4, Q5.
- correctness-dispatcher-team-slice — B7 (DIRECTORY_FIELDS gains `teamId`), Q9.
- correctness-clerk-id-list-entries — `teamMemberIds` / `territoryMemberIds` take the roster (`namesMember`), R10, Q9.
- correctness-taskrail-repchoices — `memberChoices`, `repChoices` over a role-less roster (§2), B12d.
- correctness-spiff-claim-stamp — B13, Q14.
- correctness-unassigned-two-meanings — `hasNoMemberOwner` (§2 rule 4), B6, B8, B11, Q2.
- correctness-account-owner-label — B6 keeps the Assign Rep fallback in the cell, sort and export; Q10.
- correctness-active-check-mechanism — B12a's own read and gate line.
- correctness-new-rep-flow — B12c, §4.
- correctness-manager-scoping-doc — §1 item 11, §7.1-2, Q11.
- product-1 — §1 item 1, B4, Q5.
- product-2 — Q3, §5, R9, B2's browser check.
- product-3 — R7 extended, Q9 A's name fallback.
- product-4 — `ownerExportName`, B5, B6, Q4.
- product-5 — Q8 rewritten with every Reports figure, B8, R6.
- product-6 — B8 :935-936; the "N unassigned" note moved out of Q2 A into Q2 B.
- product-7 — :3822 filed, not fixed (B9, §6, §5).
- product-8 — B12 split into B12a-B12f.
- product-10 — Q11 B labels the managerId member's role unverified (R11) and says what a Manager with no reports sees.
- product-11 — Q7 A reworded; Commit in B2's browser check.
- product-12 — Q10 A's consequence, §5.
- product-13 — the old Q15 dropped; R1-R11 required (§4); questions renumbered (old Q16 is Q15).
- tests-guard-member-names — read class 2 (B1), teeth.
- tests-b7-teamquota — `teamQuotaFor` in B7, its tests and harness :932-935.
- tests-guard-computed-keys — computed keys bound to the registry are N (B1).
- tests-guard-false-positives — D7 narrowed, the `rep` N defined, left-alone list, `rs.rep.id` tooth.
- tests-b2-pins — forecast-call :171, :180; EP5's `myIdHere` and `orgId`.
- tests-b4-pin — forecast-call :139-140 in B4.
- tests-b7-pins — report-scope :135, :141; harness :921-925.
- tests-b10-misplaced — C3 and roles.test.mjs:186-187 moved to B10.
- tests-b1-harness-stale — harness :46-49, :61-64, :169-177 repointed in B1; the registry kept frozen.
- tests-docs-every-pipeline — B2's docs, §7.8.
- tests-dispatcher-teamid — B7's Dispatcher fixture and directory change.
- tests-openpipelinebyrep — removed in B8.
- tests-ledger-ceiling — the HELD ceiling (B1).
- tests-closedate-answered — deal-fields.test.mjs:182 cited; the code read dropped from §4.
- tests-b12-harness — B12a's harness section and owner-kept.test.mjs.

**Split — decided from the code:**
- product-9 — **folded in.** spiff-claims.mjs:126, :133-135 (a Manager files for the body's rep) and :36-38, :139 (a claim with no deal is valid) were re-read and say what the finding says. It overlaps the upheld correctness-spiff-claim-stamp; B13 and Q14 A now keep the Manager's pick (by id, the deal's owner as default) and claims with no deal, so no claim the code allows today is refused and no new question is needed.

**Refuted:** none.
