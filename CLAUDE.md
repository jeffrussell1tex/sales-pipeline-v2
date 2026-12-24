# CLAUDE.md

Standing instructions for every Claude session in this repo. This file is the
index; the three living docs are the encyclopedia. When this file and a doc
disagree, flag it — do not silently pick one.

## What this is

AcceleRep (`sales-pipeline-v2`): multi-tenant B2B SaaS CRM + field-service
dispatch. Sole developer/owner: Jeff, who is learning to code — Claude writes,
verifies, and explains; Jeff runs tests and commits results. Target is a
commercially deployable product with paying customers. Stack: React/Vite
(inline styles, `T.*` tokens), Netlify Functions (ESM `.mjs`), Drizzle ORM,
Neon Postgres (dev and prod SHARE the `main` branch), Clerk Organizations.

## Session start — always, before any code

1. Read `docs/SESSION_HANDOFF.md`. Verify its claims against the repo,
   including its own staleness fingerprints for
   `docs/ACCELEREP_CURRENT_STATE.md` and `docs/ACCELEREP_CODING_GUIDE.md`.
2. `npm run check:handoff` — root and `docs/` handoff copies byte-identical.
3. `git status` — a dirty tree at session start is a finding, not noise.
4. Read `docs/OPEN_ITEMS.md` — the one list of everything still open.

"Delivered is not committed. The repo's copy is the only committed truth."

## Hard rules

- **Never guess.** Fully understand the problem and read every relevant file
  before writing code. State only what has been read; label anything
  unverified as an open question, never as a likely cause. Jeff explicitly
  does not care about round trips or session length — only accuracy.
- **Never run or advise a destructive command against live/production data**
  (DELETE, `clear=true`, drop, truncate, mass-delete) — not even as a test.
  Verify destructive paths with read-only checks, throwaway accounts, or by
  reasoning from code. (Origin: an Admin `users?clear=true` "test" wiped a
  real org's users table.)
- **Doc ordering (31 Aug 2026):** doc changes are applied, verified from
  disk, and committed the moment they are known — never queued as
  end-of-session patch scripts. `docs/SESSION_HANDOFF.md` is written LAST,
  after everything else is applied and committed, so it only describes
  observed, committed state. Doc edits ride the same commit as the code they
  describe (guide §22).
- **Deliver files as generated**, not batched at session end.
- **Proactively flag** better approaches, cleaner code, or improvements seen
  while working — Jeff decides whether to act.
- **This is multi-tenant SaaS, sold and licensed to multiple organizations.
  Treat every coding decision accordingly.** An organization's data must be
  isolated to that organization: every query, endpoint, cache key, and
  background job is org-scoped — no read or write path may ever return or
  touch another org's rows, and no org's configuration (settings, roles,
  feature toggles, scoring models, templates) may affect another org's
  behavior. Nothing tenant-visible is global unless deliberately designed as
  a product-wide default that per-org config overrides. New features are
  designed org-scoped from the first line, not retrofitted; any test of
  isolation seeds its own org namespace and proves the other org sees
  nothing.
- Dev and prod share one Neon `main` branch: schema changes must be additive
  and nullable; account for both environments in every schema decision.

## Verification chain — in order, before any commit

```
npm run check:tdz
npm run check:inline
npm run check:dupes
npm run check:dbfetch
npm run check:fnscope     # every name a function file reads is bound (§0.107)
npm run check:handoff
npm run build            # never `npx vite build` — bypasses the bundle guard
npm test                 # load-bearing for deploy: function-import graph
```

Then: `npm run test:int` (targets `DATABASE_URL_TEST`, not the app DB).
Then: the harness, deferred (Jeff, 4 Nov 2026: "do not run the full harness
until we are committing to dev" — "Before each push to dev"; guide §18b23
part 4). Never start a harness run while building or committing a batch:
the batch runs the stale check, `node scripts/mutate-scope.mjs --list`
(it runs nothing), proves its own new and repointed entries caught by hand
in the harness copy, names in its state section every test it weakened (a
lowered floor, a loosened pin), and commits marked "harness deferred".
Before each push to dev: one scoped run, `node scripts/mutate-scope.mjs
--base <last green-scoped commit>`, over every batch since — from the
harness copy, so it may run in the background while the next batch is
built; it never holds a commit, and it must print `Baseline: green.` first
(a red baseline reports a false 100% caught) and exit 0 before the push; a
survivor, or a HUNG mutant (each has 10 min, its whole process tree ended at
the limit; a HUNG is never caught and the run exits non-zero — guide
§18b181), is fixed in its own commit first. Before each prod ship: the full
run, `node scripts/mutate-import.mjs`, every entry — about 5 h
(§0.254: each mutant graded by its likely tests first, guide §18b129; 7,926
entries in 5 h 15 min, 27 Nov; a scoped run of 6,935 in 4 h 54 min, 26 Nov).
Then: rep-path browser check signed in as Karen (`accelerep@outlook.com`,
role `User`) — Admin skips every ownership and role branch, so an Admin-only
pass proves nothing. Read the URL bar and count the orgs before any browser
verification (guide §19).
One commit per verified batch; doc patch in the same commit.

## Identity, ownership, auth

- `users.id` is app-owned `usr_<uuid>`; Clerk identity is `clerk_user_id`.
  Separate identity spaces — never mix. The one exception (§0.222, Jeff's
  J1 "Allow, read only"): a team list's entry that holds a member's Clerk
  id (stored before members had app ids — UKG's team) is READ as that
  member (`teamMembership.js` holdsMember/namesMember) — never written
  where none was, never as a manager (guide §18b112 rule 5).
- Ownership auth uses `ownerId` on all six Tier 1 tables via
  `assertOwnership()` / `ownerColumnOf()`. `resolveOwnerId` 409s on ambiguity.
  Since §0.275 every write the check gates also carries the owner in its
  own SQL (`ownerWriteFilter`; a batch opens with `ownerClaim`; a missed
  write answers through `missedWrite`, awaited) — a row reassigned between the
  check and the write is never touched (THE GUARD,
  tests/owner-writes.test.mjs; guide §18b135). Since §0.278 a
  technician's job update too: the job's last edit as read in its own
  WHERE (`missedTechJob`; guide §18b135 rule 8). Since §0.279 a lead
  request's cancel, deny and approve: pending in their own WHERE, an
  approve one batch claiming the lead first (`missedRequest`; rule 9).
  Since §0.281 a technician's status move: one the field makes from
  where the job stands (`techMoves.js`, the card's and the server's
  rule), else a 409 `stale` with the job (rule 11). Since §0.285 the
  office's job write reads the job it replaces, locked, in its own
  statement (`officeWrite`; rule 13). Since §0.286 every Dispatch office
  save sends only what it changed (`src/utils/jobChanges.js`), a status
  move naming `fromStatus` — 409 `stale` / `already` with the job
  (`missedOfficeJob`); the screen adopts every answered job into both
  copies (`adoptJob`, `keepSent`; rule 14). Since §0.289 a press
  names the time and the crew its screen saw too, as stored
  (`fromAppointment`, `fromCrew`, `seenOf`), the Jobs editor the time when
  it sends any of it, the length or `scheduled` — held in the same read; a
  409 `already` only where all else it named is as seen (rule 15).
- The `null === null` collision: an unresolvable caller and an unassigned row
  both read `null` — guard with `!!row.ownerId` wherever it matters.
- Which records are a member's is one rule (§0.349, guide §18b179; THE
  GUARD, tests/record-owner.test.mjs): their owner id, through
  `src/utils/recordOwner.js` — `isOwnedBy` / `recordsOf` for a figure
  (unassigned is nobody's), `isMineOrOpen` for a Mine list with the open
  pool, `hasNoMemberOwner` for an "Unassigned" choice; a set of members
  only by `memberIdSet`; whose, drawn, the owner's current name by id
  (`ownerShownOf`, `ownerWords`). A stored name is a label, never a key: a
  new decision by one fails THE GUARD unless held — its ledger a ceiling,
  lowered by each batch (B2-B13) that moves sites onto the rule. Since
  §0.350 Home (B2): its own figures the member's by id (`myIdHere`, null
  until their row is this org's) from every loaded record, never the
  Viewing slice; the plate theirs and the open pool; the feed by id.
  Since §0.351 Sales Manager (B3): each rep's figures their own records by
  id in the org, the digest's input; the viewer by `myIdHere`; a Manager's
  reps by team id (`teamMemberIds`); a territory's reps its list, else the
  name on the profile, a rep on two lists under each, every territory label
  that rule (`territoryNamesOf`); Stuck Deals the reps' own deals. Since §0.359
  the reps listed — there, in the Monday digest and the coaching dialog — are
  whoever sells (`sellersOf`, src/utils/sellers.js): every Sales Rep, and any other
  member who owns a deal of the org (guide §18b183; THE GUARD, tests/sellers.test.mjs). Since
  §0.354 the Viewing slice (B4): a rep's app id, set by Sales Manager, narrowing
  the Pipeline board, the Tasks tab and the phone's Tasks badge alone — the
  rep's own records by id whatever Mine or All says (`slicedTo`,
  src/utils/viewingSlice.js), each saying so (`ViewingBanner`, their current
  name); Home, Reports and Quick log never read it (tests/viewing-slice.test.mjs).
  Since §0.355 Pipeline (B5): the Rep box offers members by id — active reps
  and every member owning a deal the role sees here (`repChoices`,
  src/utils/repFilter.js); "Me" the viewer by id; the Rep and Territory
  filters `inMembers` in the org, Mine `isMineOrOpen`; the box opens as the
  filter stands, Reset All reps; a saved view's old name the one member of
  it, else held — matching no deal, greyed and said; the rep drawn and
  exported by id (tests/pipeline-filters.test.mjs).
  Since §0.356 Accounts and the Mine lists (B6): an account's owner is its
  owner id — the Owner box members by id (`ownerChoicesOf`, the viewer too;
  a Sales Rep only themselves), the filter `isOwnedBy`, Unassigned
  `hasNoMemberOwner`; the Assign Rep a typed name with a box of its own; the
  cell, sort and export by id, the export's Assign Rep its own column
  (src/utils/accountOwner.js); Accounts' and Contacts' Mine `isMineOrOpen`,
  Leads' `isOwnedBy`, in the org; no member record here, none, said
  (tests/account-owner.test.mjs).
  Since §0.361 Reports (B7): its role gate and its Rep / Team / Territory slice are sets of member ids, every list under them `recordsIn` the set (guide §18b179 rule 12; THE GUARD, tests/report-scope.test.mjs).
  Since §0.362 Reports' figures (B8, B9): the sellers' own wins by id over their quota, `arr` alone, a deal in its `periodDayOf`; Home's pinned reports read `roleGateOf` / `reportDataIn` (guide §18b179 rule 13).
  Since §0.363 Activity History (B10): its pickers and a report's record filter `historyListsOf`; a saved history names its record by id, its rows the screen's (guide §18b179 rule 14).
  Since §0.364 the report engine and deliveries (B11): a report's owners by id, an email what its owner's Reports tab shows, its slot taken before any send (guide §18b179 rule 15).
  Since §0.365 the owner a save names (B12a, B12b): one rule for deals (bulk PUT too), tasks, leads, contacts and accounts — an active, joined member of this org, by id where an id is named anew, their roster name written beside it; a name for no member, a deactivated member or an invitation refused in words, a held name never asked, an id beside another member's name a 409 `stale`; a Sales Rep's deal names only themselves; the screens offer only who may own (`decideOwner`, src/utils/ownerDecide.js; `ownerPicksOf`, src/utils/ownerPicks.js; guide §18b179 rule 16; THE GUARD, tests/owner-decide.test.mjs).
  Since §0.366 the pickers (B12c-B12f): the deal window, the task and contact rails and the Leads pickers send the owner by id with the owner they opened on, an untouched one neither (`OwnerSelect`, `ownerSaveOf`, src/utils/ownerPicks.js); a pick from an owner since changed a 409 `stale` with `current`, the window keeping every edit; the deals CSV import checked whole by `?check=true` before any write; the round-robin to reps and lead owners (guide §18b179 rule 17; THE GUARD, tests/owner-pickers.test.mjs, tests/owner-picks.test.mjs, tests/owner-decide.test.mjs, tests/integration/owner-picks.itest.mjs).
  Since §0.367 a SPIFF claim (B13 and its endpoint's hardening): its member by app id, `spiff_claims.rep_id` — one filed before it by the name it holds until the backfill; read by an Admin and a Manager whole, a Sales Rep her own, every other role none (`claimReadOf`; ANSWERS-2 Q4 A); its figures the server's, from the SPIFF and the deal as stored; a new claim on an active SPIFF and, where it names a deal, a Closed Won one (a claim with no deal still allowed), a Sales Rep's only on her own deal by owner id, an Admin's or a Manager's for the member picked by id; its status forward only, its deal, SPIFF, member and figures fixed (src/utils/spiffClaims.js; guide §18b179 rule 18; THE GUARD, tests/spiff-claims.test.mjs, tests/record-owner.test.mjs, tests/integration/spiff-claims.itest.mjs).
  Since §0.368 the rep-deals follow-ups (A1-A4): the Viewing slice set only as its move is taken (`setActiveTab('pipeline', { viewing: <app id> })`, `pendingMoveOf` / `arrivalOf` — Stay here sets none, an org since left nothing), and a new deal or task made where it is drawn opening on the viewed rep by id (`sliceSeedOf`; a seed's owner keys never ride the form, `seedOwnerOf`); an account's Owner picked by id on its rail, on the contact's rule (`OwnerSelect`, `ownerSaveOf` — an untouched save naming neither key; a Sales Rep herself alone, screen only); an account's owner drawn by id wherever it is named (`accountOwnerLineOf`), the merge windows comparing owners by id (`ownerCase`); every owner select one composition, the deal, task, contact and account owner selects held while the team is unread; Reports' no-owner line in Closed won's words (`noOwnerWinsLineOf`) (guide §18b179 rule 19; THE GUARD, tests/owner-picks.test.mjs, tests/viewing-slice.test.mjs, tests/account-owner.test.mjs, tests/owner-pickers.test.mjs).
  Since §0.369 the four CSV imports (the rep-deals follow-ups B, PLAN step 31): every row's owner by the single saves' rule (`ownersDecided`, `importBlankOf`) — a file naming one who cannot own records refused whole, its rows named, asked before the first write (`?check=true` deals and leads, `?check=owners` contacts and accounts, a `?check=true` there a 400); a blank where "Rows with no … go to:" says — Me by id, a member by id, or an Admin's or a Manager's Unassigned, where their accounts import opens (`blankOwnerKeysOf`), drawn and sent from one value (`blankChoiceOf`), Import held while the team is unread; a lead's blank as creating one; an activity its caller's by id, never moved (`activityOwnerOf`) (guide §18b179 rule 20; THE GUARD, tests/import-owners.test.mjs, tests/integration/import-owners.itest.mjs).
- Every copy of a quote draws its lines from `quoteDocLines` (src/utils/quoteMoneyRows.js), the price after discount alone unless the rep shows discounts (`quotes.show_discounts`); no products or a line with no price does not go out (`unpricedRefusal`); an approval's discount is the money given away (`quoteDiscountPct`); payment terms are src/utils/paymentTerms.js's; a template holds no price (§0.442, guide §18b255; THE GUARD, tests/quote-editor.test.mjs, tests/quote-server.test.mjs, tests/quote-pdf-pages.test.mjs, tests/quote-templates.test.mjs, tests/payment-terms.test.mjs).
- A quote line's price is the price book's, on the screen and the server (`linePriceRefusal`, src/utils/quotePrices.js), a held line never asked; a new version is the server's copy (`versionOf`); a pane of the Quotes tab that holds typing is hidden, never unmounted, and asked about before anything takes its place (§0.441, guide §18b254; THE GUARD, tests/quote-prices.test.mjs, tests/quote-server.test.mjs, tests/quote-editor.test.mjs).
- A page names its version (`PAGE_VERSION`, src/utils/pageVersion.js) and one of another version saves nothing: a 412 from `verifyAuth`, a Reload offered, reads never refused; raise it by hand in the batch that makes an older page's save unsafe, else say why not (§0.450, guide §18b263; THE GUARD, tests/page-version.test.mjs).
- A failure is told to Sentry from named facts only (`reportOf`, src/utils/errorReport.js), a function's by `reportFault` (_faults.mjs), never an error's own message; off without `VITE_SENTRY_DSN`; every `serverErrorBody` is awaited (§0.450, guide §18b262; THE GUARD, tests/error-report.test.mjs).
- The function log holds no record's values: a failure is `faultOf(err)` (netlify/functions/_faults.mjs), who it was about an id, a service's refusal its code; a catch that answers `serverErrorBody` logs nothing else (§0.449, guide §18b261; THE GUARD, tests/function-log.test.mjs).
- A Technician is told only the fields of `_techView.mjs`; an invoice's write is held to the invoice as read and a create to a job with no live one; a delete asks in its own SQL what still names the record; a write that moves a job's `updated_at` sets `endKept` (`_visitEnd.mjs`) (§0.439, guide §18b253; THE GUARD, tests/dispatch-sweep.test.mjs, tests/integration/dispatch-sweep.itest.mjs).
- An integration suite fakes `verifyAuth` alone; every role rule beside it is the app's own (`...GATES`, tests/integration/_gates.mjs) (§0.438, guide §18b252; THE GUARD, tests/itest-targets-test-db.test.mjs).
- The public API and a webhook tell a deal as the app counts it, by the app's own readers (`pipelineReader`, `countedCategoryReader`, `countedProbability`); a `page` or `limit` that is no whole number is a 400; public/api-docs.html is held to the code, field by field (§0.437, guide §18b251; THE GUARD, tests/public-api.test.mjs).
- A restore keeps time of its own from the request's start (`withinTime`, db/withinTime.js; the `RESTORE_*` shares, src/utils/jobTime.js), stops and is gone on with (`unfinished`), says a refusal's record and cause in our words, never the driver's (`refusedWords`), and keeps a link to a record still to come (`waiting`, _links.mjs) (§0.436, guide §18b249, §18b250; THE GUARD, tests/restore-run.test.mjs).
- A restored row is read by the rules of any other write (src/utils/restoredDeal.js), its links to a merged-away record moved as the merge moves them (`followMerged`, _links.mjs; src/utils/restoredLinks.js), an owner who is no member cleared, and an insert with no answer asked about (`landRows`, backup.mjs) (§0.435, guide §18b248; THE GUARD, tests/restore-merged.test.mjs).
- A database call ends at `DB_STATEMENT_MS` (45 s, src/utils/jobTime.js, set in db/index.ts); one ended so may have written (§0.434, guide §18b247; THE GUARD, tests/job-shared.test.mjs).
- A completed erasure is reopened by an Admin with a reason, one statement with its audit row (`dsr.reopened`, `reopenRefusal`, src/utils/dsrRules.js); a create pressed again keeps what was changed since, a landed save is drawn as stored, and an export over 4 MB is refused before it is recorded (§0.433, guide §18b246; THE GUARD, tests/export-page.test.mjs).
- A restore window asks over an unsaved schedule change (`openRestore`, BackupDetail.jsx), its file is read by its bytes and refused over 6 MB, and the page's totals are the server's, over every row (§0.432, guide §18b245; THE GUARD, tests/panel-drafts.test.mjs PD21-PD25).
- A webhook endpoint's edit sends what changed with what it opened on (`subscriptionEditBody`, src/utils/webhookSubs.js), one changed since a 409 `stale`; one endpoint an address and 25 an org, held in the write's batch (`roomStill`, webhooks.mjs); an event on `WEBHOOK_EVENTS` is one a function sends; a web-form lead's payload says `from_web_form` (§0.431, guide §18b244; THE GUARD, tests/webhook-endpoints.test.mjs).
- Mail goes to `oneAddress` or is not sent, and an address named anew is one address or refused in words where it is stored (`addressesRefused`, src/utils/orgIdentity.js), a held one never asked; a web form's lead is named from its page's key (`webLeadId`, lead-intake.mjs), a repeat thanked; an inbound email is a live contact's, on their one open deal (src/utils/inboundLinks.js) (§0.430, guide §18b243; THE GUARD, tests/inbound-and-form.test.mjs).
- An automation's condition and update values are picked from the org's lists (src/utils/ruleChoices.js), an owner by member id (`owner_id`); an edit of a rule sends what changed with the rule as it opened (`ruleEditBody`), one changed since a 409 `stale`, the window's own lost save gone on from (`ownRuleWrite`); a create and an edit ask one shape (`ruleShapeRefused`) (§0.429, guide §18b242; THE GUARD, tests/rule-editor.test.mjs).
- A rule's assignee id that names no member here is never looked up by the name beside it, a person's name in a rule is their name now, a rule's mail to a customer is the company's, and a failure of ours is said in fixed words, never an error's own text (`saidError`, dispatch-automations.mjs; `actionFailedWords`, src/utils/automationEvents.js); a link in server markup is `appLink` or `webHref`, escaped (§0.428, guide §18b241; THE GUARD, tests/rule-runs.test.mjs).
- How long ago an instant was is `agoWords`, two stored days are ordered by `earliestFirst` / `latestFirst` (src/utils/dateLocal.js); a stored day never goes to `new Date` or `Date.parse` (§0.427, guide §18b240; THE GUARD, tests/day-reads.test.mjs).
- A day the server stamps or prints for a request is `requestDay(event)`, a record number's year `requestYear(event)` (netlify/functions/_screenDay.mjs, over the `X-Screen-Day` that `dbFetch` sends); with no screen it is the day in the zone of the member the row is for (`dayInZone`) (§0.425, guide §18b239; THE GUARD, tests/screen-day.test.mjs).
- A job that reaches a member at their time asks `dueDayOf` (src/utils/localHour.js) and counts every day to the day it answers, the member's own (a deal's score to its owner's, `dealDays`, _dealScore.mjs); a daily send is claimed in one statement before it goes, given back only on no service or 429 (§0.424, guide §18b238; THE GUARD, tests/job-days.test.mjs, tests/local-hour.test.mjs).
- A text about a deal or a task is sent by the save that made it, after it landed, to the owner by id (`textDealAssigned`, `textDealMoved`, `textTaskAssigned`, netlify/functions/_memberTexts.mjs): only that save's own hand-off or move, never the owner's own act; no request sends a text (§0.423, guide §18b237; THE GUARD, tests/member-texts.test.mjs).
- A request to Claude sends `anthropicHeaders(apiKey)` and leaves one audit row saying how it ended (`attemptOutcome`, src/utils/aiCall.js); a job over many rows writes in groups and stops itself before its platform does (`scoreOrg`'s `until`), what is left counted; the recommendation report and its judging leave out `NOT_RECOMMENDED` (src/utils/nextSteps.js) (§0.422, guide §18b236; THE GUARD, tests/ai-calls.test.mjs).
- What an outside service did not hand over is said as that, never as none: a call has an end (`AbortSignal.timeout`), a calendar that failed is named with what to do (`failedCalendarsSaid`, src/utils/calendarReads.js), a sign-in that could not be checked is a 503 (`signInRefusal`), an inbound email not fetched a 503 with nothing written, Clerk not reached a 424 (§0.421, guide §18b235; THE GUARD, tests/outside-reads.test.mjs).
- A typed name, title or place stops at its column's length (`maxLength={COLUMN_MAX[…]}`); a code, a phone, an email, a ZIP or a link never does — a cut one is wrong, so the server refuses it in words; an import refuses at Preview a cell its column cannot hold and an amount it cannot read, by its row (`cellRefusal`, `amountOfCell`, src/utils/importCells.js) (§0.420, guide §18b234; THE GUARD, tests/form-limits.test.mjs, tests/import-cells.test.mjs).
- A create or an edit asks what its columns hold before it writes (`fitRefusal`, a batch `batchRefusal`), an id from a body `isRecordId`, both of netlify/functions/_inputs.mjs; a NUL is refused at sign-in; a single edit is a plain update, a record deleted meanwhile a 404 (§0.419, guide §18b233; THE GUARD, tests/create-inputs.test.mjs, tests/put-upserts.test.mjs).
- A function asks a role by `requireRole` or a predicate of src/utils/roles.js called with it, never a helper of its own; send-email.mjs and send-sms.mjs answer no request (§0.418, guide §18b232; THE GUARD, tests/gate-matrix.test.mjs).
- Role gate is an allowlist (`APP_ROLES` / `isAppRole`); unrecognised values
  are denied. Stored role `'User'` displays as "Sales Rep" — never conflate.
- Managers: server-side `canSeeAll` hands them the whole org; three narrow
  them — roles.js's `managedReps` branch on deal reads, by name (inert: no
  row holds the list), Reports to their team's names, Sales Manager (and the
  Monday team digest) to their team by each rep's team id, the stored team
  name only where a rep holds none (§0.351, Q9 A) (guide "Roles live in
  Clerk"; Q11 A, 13 Dec: left as they are).
  Do not delete the Manager branch of `isRepVisible`.
- A member's save never carries the login link, status or access: the
  server keeps the stored ones, and `active` changes only by the
  `{ id, active }` request; a Manager's save reaches only a Sales Rep's
  row; a save naming no member of this org is a 404. Nor the member's
  pins: of the saves, only their own (`?me`, the Pin) writes them — an
  Admin's or Manager's save keeps the stored ones on the row it builds,
  never by dropping the key (that makes `{ id, active, pinnedReports }`
  a Deactivate); an Admin's restore lands a restored member's as filed,
  cleared of any naming no saved report here (`users.mjs`, guide
  §18b95, §18b98). The member profile page (Settings → Users) sends only
  the fields it edits that changed — a Full name with First and Last
  cleared, a team by its id with its name, a manager by their id with
  their name, the teams' lists moved by id straight after, the role last
  and alone — and holds the member as stored after a save
  (`memberSave.js`, guide §18b102). A member's manager is who they report
  to — `profile.managerId`, a member of this org, never themselves, and
  never a team's `managerId` (the Teams page sets that); an Admin's or
  Manager's save sets it, never their own (`?me`), and the server keeps
  its name and id paired (guide §18b102 rule 9).
- A member is on one team's list, moved by either id on the latest list (`teamsWithMemberOn`, `joinedOnce`, `listToSend`); a territory's accounts and pipeline are counted when drawn, by Reports' rule (`territoryFigures`, src/utils/territoryFigures.js), never stored (§0.408, guide §18b222; THE GUARD, tests/member-page.test.mjs).
- A joined member's email is the address Clerk signs them in with, never typed; a member's page in Settings tells the leave guard and is read again on open and after each save; the Teams page's figures are `quarterFigures` (§0.407, guide §18b221; THE GUARD, tests/member-page.test.mjs).
- A member's save writes only what it changes, the profile's keys merged in the write (`memberSet`, `profileWith`); the mobile, texts, signature and pins are the member's own; an address named anew is no other member's in any case (`membersAt`) and no completed erasure's (`addressRefusal`, _memberAddress.mjs) (§0.406, guide §18b220; THE GUARD, tests/member-field-writes.test.mjs, tests/first-sign-in.test.mjs).

## Endpoint and data invariants

- `sanitize()` is a full-row builder: a partial PUT payload wipes absent
  columns unless the endpoint merges first —
  `sanitize({ ...existing, ...data })` (the users/leads pattern). Check this
  shape on every endpoint before trusting its PUT; it has been wrong four
  times (the third: `saved-reports`, 14 Sep 2026 — state §0.135; the
  fourth: `products`, with `export-schedules` and `export-dsr`, 10 Nov
  2026 — state §0.242, guide §18b125). The
  accounts, contacts and deals bulk PUTs hand `partialRows` the stored rows,
  read whole in the org: a key
  one row leaves out and another sends is filled from its stored row,
  never written empty — an import's Overwrite sends only the cells the
  file fills (`filledCells`; guide §18b106 rule 8).
- `bulkUpsert` must fail closed: `undefined` reads as `null` and can treat
  every owned row as unassigned.
- An account's delete answers its created date as text (`createdAtText`,
  `createdAtTextOf` — to_char, alike under every DateStyle, none outside years
  1-9999, §0.383) and an Admin's restore writes that text back, held to
  now — never through a Date (the driver reads a `timestamp without time
  zone` in the process's own zone); no other create takes a date from its
  body (§0.316, guide §18b149; THE GUARD, tests/restore-created.test.mjs).
  A contact's, task's and activity's delete and restore likewise, for any
  role that may delete — each Undo sends `restoreBody` (§0.317, guide §18b150).
- A settings save's figures and lists are asked by one rule on the screen and the server (src/utils/settingsNumbers.js, `spiffsRefused`, `ruleListsRefused`, `approvalDropRefusal`), a stored row never again; a lead's score is none (stored 50) or a whole number 0-100 (`leadScoreRefused`); a key the PUT stores is sent by a screen or named with why it stays (§0.409, guide §18b223; THE GUARD, tests/settings-numbers.test.mjs, tests/lead-score-value.test.mjs, tests/list-readers.test.mjs, tests/settings-revs.test.mjs R11).
- The Audit log is read a page at a time from the last row held (`?before=`, `{ entries, more }`), and a screen that wants some of it asks for those (`?security=true`); who acted, what is a warning and what is a security event is src/utils/auditTrail.js's, a member with no name "A member", never an id; a share is floored, never rounded up (§0.417, guide §18b231; THE GUARD, tests/audit-trail.test.mjs, tests/audit-log-screen.test.mjs).
- An endpoint that writes a record writes its own audit row: the fields it changed by name, never their values, a stage, a status and an owner from → to, none when nothing changed (`updateAudit`, `createAudit`, `bulkAudit`, _audit.mjs; `writeAudits`, _lib.mjs); the browser posts Dispatch's entries alone (§0.416, guide §18b230; THE GUARD, tests/audit-saves.test.mjs).
- A Settings card's button is held by its own request or one saving the same settings, and drawn from its save's own answer; a stale refusal is taken in place by Connected apps alone (`inPlace`); a calendar's Connect goes through `useCalendarConnect` and its outcome is said on one surface, gone with the calendar (§0.415, guide §18b229; THE GUARD, tests/calendar-connect.test.mjs, tests/connected-apps-panel.test.mjs).
- A number that opens a list is the list's own rule (`accountGroups.js` for Settings' View accounts), and what a tab is to open on goes with the move (`setActiveTab(tab, { … })`, `pendingMoveOf` / `arrivalOf`), never set beside it; the tab takes it once, with a Clear (§0.414, guide §18b228; THE GUARD, tests/view-accounts.test.mjs).
- A settings page draws only figures counted from the org's records and names only what code reads the setting; one default list per setting (`painPointLibrary`, src/utils/painPoints.js; `benchmarksInForce`, settingsNumbers.js); a pain point's name with a comma and a space is refused where named anew (`painPointsRefused`), a deal's split by `painPointReader`; plurals by src/utils/plural.js (§0.413, guide §18b227; THE GUARD, tests/settings-words.test.mjs).
- A member's SPIFF claims on Home are split by `claimListsOf` (src/utils/spiffClaims.js): approved with the paid, rejected, waiting every other, newest filed first; a button off for a standing reason reads that reason in its style; a refusal is brought into view (a rail's by its count, the account picker's by shutting its list); a count is only of rows the viewer reads (§0.412, guide §18b226; THE GUARD, tests/spiff-card.test.mjs).
- Both leave guards ask over an unsaved change or text typed and not added (`leavesWork`, src/Tabs/settings/shared/leaveGuard.js; `useTyped`, a record's form `useRecordGuard`), and say how a save behind them ended (`useGuardNote`); a panel is held while its save is out (`saving`, Held.jsx), its failures said by `settingsSaid`; a page with several Saves says each refusal under its own card; a Settings card says whether its read is out, failed or empty (`cardWordsOf`) (§0.411, guide §18b225; THE GUARD, tests/leave-guard.test.mjs, tests/panel-drafts.test.mjs, tests/settings-cards.test.mjs).
- A Settings list's entry is not dropped while a record of the org holds it (skills, certifications, job categories and types, job templates, property and time-off types, personas, product types): a 409 `inUse` naming what does (`HELD_LISTS`, src/utils/listHolds.js; netlify/functions/_listHolds.mjs); a value a technician, job, dispatch customer, product or job template names anew is one of the org's list, a held one never asked, an unfilled list asks nothing (`listLinksDecided`, src/utils/listLinks.js) (§0.410, guide §18b224; THE GUARD, tests/list-holds.test.mjs, tests/list-links.test.mjs).
- Every `settings.extra` key must appear in BOTH the GET response object and
  the PUT's `const extra = {` list in `settings.mjs`, and in `REV_KEYS`
  (`src/utils/settingsRevs.js`; tests/settings-revs.test.mjs R2) — missing
  any silently resets. Two keys are the server's, never written from a body:
  `integrationRequests` (both halves; the PUT keeps the stored one) and
  `revs` (the GET only). Since §0.224 a writer of the settings row writes
  only its own keys, merged in SQL with a revision token each — never a
  whole `extra` from a read (`_settingsRevs.mjs`; guide §18b114); a save
  naming the tokens it loaded (`ifRevs`) whose token moved is a 409
  `code: 'stale'`, nothing written, no member renamed. Since §0.225 the
  people screens send each list's token through one sender
  (`saveSettings.js`; a stale refusal reads the latest and says so —
  guide §18b114 rule 9). Since §0.226 every draft panel of Settings sends
  the tokens it opened with (`usePanelRevs`); a stale refusal shows the
  panel again on the latest and says so (guide §18b114 rule 10);
  since §0.228 Pipelines, Calendar, Edit brand and the Sales Manager too
  — one save at a time, a draft's token taken when it begins (rule 11);
  since §0.229 Connected apps too, reading the settings prop — no settings
  screen loads its own copy (rule 12). Every settings screen names its
  tokens. Since §0.265 a list write refused as stale after a press whose
  answer proved nothing first reads whether that press landed — the latest
  holding what it sent (`listHolds`), the entry gone, the member listed, their team still on it —
  and then sends the member rows, never "the list changed" (guide §18b134
  rule 14).
- Persistent data rule: anything that must survive a refresh is saved via
  `dbFetch` immediately after the local state update. `setState` alone is
  never sufficient.
- `dbFetch` returns the raw `Response` — caller must `.json()`.
- A list a row holds is added to on the server, never written back whole from a
  screen's copy (guide §18b119): a deal's team note is one operation
  (`{ id, note: { op } }`, `src/utils/dealNotes.js`) applied by compare-and-set,
  the author and time the server's, only the author editing or deleting; a
  body naming `comments` is refused; a stage move is appended to the stored
  history in the write (`_stage.mjs` stageMoveOf); a deal's save sends
  `dealBody(...)` (THE GUARD, tests/deal-data.test.mjs). Since §0.252 a
  create too: a deal create, single or bulk, naming an entry in its notes,
  stage history or close-date history is refused (400, nothing written; a
  batch whole, naming its rows) — an empty list, as every screen sends, is
  taken (`createListRefused`, src/utils/dealCreate.js). A deal's delete
  has no Undo (§0.178); a contact's keeps the stored owner by id
  (`restoredOwner`), never the caller.
  Since §0.239 a deal's close-date moves too (guide §18b122): each move
  decided and appended in the write's own SQL from the date as stored
  (`closeDatesWith`; an import's stage moves likewise, `importStagesWith`),
  with the member's name and id; no body names the list (refused); a save
  not naming the date keeps it; the deal window sends it only when changed
  there and opens an undated deal empty; a restore keeps the histories
  entry by entry, by shape (`src/utils/dealHistory.js`). Since §0.364 a deal's contacts change in
  Reports by one operation, `{ id, people: { op } }` (src/utils/dealPeople.js; guide §18b119).
- A link a message to a member carries is built by `appLink` and read by
  App.jsx's one reader (`takeAppLink`, src/utils/appLinks.js, guide §18b120):
  a record's link names it and its org; the reader opens it from the
  member's own list, switching to the org where they belong, and says what
  they cannot open; never `?deal=`, `?tab=` or `/settings` by hand (THE
  GUARD, tests/app-links.test.mjs).
- An AI request asks the model the Admin chose, read through one list
  (`src/utils/aiModels.js` modelOf — an id off it runs as the default),
  once more on the fallback when the first answer is busy, missing,
  refused or unreadable (`src/utils/aiCall.js`), and only for a role
  "Available to" names (`mayUseAi`; before the key and any cached score);
  one audit row each way, never the key; the org's own key or nothing is sent — no key of the
  site's, for any org (§0.293; THE GUARD, tests/own-key.test.mjs); no model id written anywhere
  else (THE GUARD, tests/ai-models.test.mjs; guide §18b121). Since §0.257 Claude explains a
  deal's win chance and sets no number of its own; its earlier own scores
  stay its own, never read as the deal's (THE GUARD, tests/ai-explain.test.mjs;
  guide §18b131). Since §0.259 each next action Claude gives is logged once,
  fresh, and every logged recommendation is judged by its type's rule each
  night after the scores (`judgePending`; THE GUARD, tests/next-steps.test.mjs;
  guide §18b133).
- A deal's score (`deal_score`, its chance of winning) and an org's deal model
  (`settings.extra.dealModel`) are the server's alone (`_dealScore.mjs`): no body,
  file or screen writes either; every write that can move a score rescores its
  deal in the request and hands it back; the screens read it through
  `dealScoreOf`, behind the Deal scoring switch; a model learns from its own
  org's closed deals, measured as they were, its accuracy on deals held out
  (THE GUARD, tests/deal-score-server.test.mjs; guide §18b130).
- A Sales Rep's quota is a plan per fiscal year (`profile.quotaPlans`):
  `PUT /users?quotas=true` is its one writer; every other save keeps it
  (it writes only what it changed, §0.406; `keepQuotaPlans` on a write of a member's whole
  profile); every reader names its year. A company's fiscal start is read
  only through `fiscalStartOf`, January when none (guide §18b96). A rep's
  forecast call is saved one figure at a time: `PUT /users?forecast=true`
  merges it in its own write; every other save keeps the calls
  (it names only what it changed, §0.406); the old `{ id, forecastCalls }` body is a 409; since §0.371 its quarter one a quota may be set for, the answered calls
  taken, each Sales Manager refusal a line of its own, a coaching note any member's to mark read (guide §18b185; THE GUARD, tests/sales-manager-saves.test.mjs) (§0.315,
  guide §18b148; THE GUARD, tests/forecast-save.test.mjs). Since §0.359 a member
  who is no Sales Rep and owns a deal of the org has both too: their quota set by
  an Admin alone, their call by an Admin or a Manager, the deal asked for in the
  org (guide §18b183). A figure set
  against a quota counts every pipeline (§0.328, guide §18b160; Jeff:
  "Every pipeline"; THE GUARD, tests/every-pipeline.test.mjs): Reports
  and Quick log read `visibleAllPipelines` (Home its pinned reports and
  deal links; Home's own figures the member's deals by owner id from
  every loaded deal, §0.350), the Pipeline board alone the pipeline
  picked (`visibleOpportunities`); a quarter's attainment is one rule,
  `quarterAttainment` (pipelineReport.js) — Sales Manager's, the Monday
  digest's and Home's quota card, the digest in its org's fiscal year.
  Since §0.370 it shows beside its Pace (`paceOf`, the wins over the part due by today; counted against no one for the first 14
  days), one health score (`repHealth`) and one Commit (`commitOf`) wherever they show, a team's percent its sums divided (guide §18b184; THE GUARD, tests/quota-pace.test.mjs).
- A link a write stores (an account, contact, deal, lead, customer or
  location id; Dispatch's technician, vehicle, equipment unit, service
  plan or job id, a time-off block's type (an entry of the org's
  time-off types, the defaults where it saved none; §0.322, guide
  §18b154); a SPIFF claim's deal, SPIFF (an entry of the org's
  SPIFF list) and member (an Admin's or a Manager's pick, by id; §0.367), a quote line's product, an automation's task assignee (a
  member); a member's team (an entry of the org's teams list), manager (a
  member of the org, never themselves) and pinned reports (saved reports
  of the org)) must name a live row of the org
  when the write names it anew: `checkLinks` / `checkBulkLinks`
  (`_links.mjs`, guide §18b92, §18b94, §18b97, §18b98, §18b102). An id the row
  already holds is never asked again; a screen that
  copies a link leaves off one the server refuses (`saveDroppingRefused`) —
  never a quote's lines, whose null would wipe every line: a New version
  whose copied line names no product of this org is refused whole.
  A technician's login is a member of THIS org, stored as their Clerk id
  (`techLogin.js`) — never the app id the picker sends.
  Since §0.221 the ids inside settings lists too — a team's manager and
  reps, a territory's owner and reps, a crew's members, lead and vehicle,
  a quote template's products: refused naming the list, the stored list's
  ids held anywhere, each list of records a list with ids of its own; a
  restore cleans the settings row it lands (`checkSettingsLinks`, guide
  §18b111; a territory's owner it clears reads Unassigned whole, as a
  removal's — `clearedWith`, §0.326). Since §0.222 a team is one record: the server pairs a
  member's team name with its id (`teamPaired`); a rename renames every
  holder by id in the save's transaction; no new duplicate team name; a
  removed member's ids, app and Clerk, leave every team's and territory's
  lists in the same request (`removeWithLists`), each screen applying the
  answer after its org check (guide §18b112). Since §0.223 a service
  plan's visit template and covered job types: entries of the org's job
  templates and job types lists, as stored, the covered types stored as a
  list (guide §18b113).
- An account CSV import's names are each one record or the row is refused,
  at Preview, by the file's row (`src/utils/importLinks.js`
  planAccountImport): its own name one live account (the conflict) or none,
  its Parent Account one account of the caller's list or one new row of the
  file; rows sent by depth (`importParents.js` sendLevels); an overwrite
  sends neither the name nor the Parent Account. The accounts bulk POST
  places every new row by the parent rule (`accountParent.js` placeBulkRows);
  the bulk PUT moves and renames nothing (guide §18b105). The contact and
  deal imports likewise (planContactImport, planDealImport): a contact's
  Company one account (linked by id) or a new company made once, a deal's
  Account one account the deal window takes (a site typed in full its
  Site Name), a duplicate one contact or one deal; the deals bulk paths
  link each row by the single save's rule (`dealAccount.js`
  dealLinkDecided); every new row's owner is the single saves' rule
  (`_lib.mjs ownersDecided`, `importBlankOf`; since §0.369) — a new deal's
  blank Sales Rep, every new contact and an account's blank Owner going
  where the import's choice says, the importer by id unless an Admin or a
  Manager picks a member or Unassigned — and an Overwrite's blank keeps the
  stored owner (guide §18b106, §18b107, §18b179 rule 20).
- An account's name is one live account's in its org (§0.378, guide §18b192; Jeff, 15 Dec, Q22 A, Q23 A; THE GUARD, tests/account-names.test.mjs): a create or a rename to a name another live account has — case and outer spaces aside (`accountNameKey`) — is a 409 `nameTaken` in words, nothing written, the account named with its id only to a caller who may open it; the write's batch opens with the name's lock and check (`accountNameStill`, _links.mjs); a standing pair, an Admin's restore, a blank name and a name kept as stored ask nothing; the imports: §0.447.
- An account edit sends only what changed (§0.379, guide §18b193; Jeff, 15 Dec, Q9 A; THE GUARD, tests/account-rail.test.mjs): the rail leaves out each field holding what it opened with (`untouchedAccountFields`, src/utils/accountForm.js), sends again one that went out on an answer that proved nothing, seeds its open and Discard alike (`accountSeedOf`); an account the list lacks is said and never sent, its rail one line, and Back stacks only a parent the list holds.
- Two accounts of one name in a merge's words are told apart (§0.380, guide §18b194; Jeff, 15 Dec, Q24 A; THE GUARD, tests/merge-twins.test.mjs): the two merged by their cards' tags — the summary too (`summaryNames`) — any other by its level or place, twins by their owner's name now by id, else "1 of 2 of this name" by id (`namesApart`, src/utils/accountParent.js); the server reads its members only when it refuses, a failed read the numbers; the window the roster only once the team was read.
- The badges on Tasks and the bell's deals are the member's own and the open pool by owner id (a Dispatcher's bell lists no deal); what was dismissed or read is kept by member and org (src/utils/alertMemory.js, src/utils/mentions.js); a task's reminder is set on its rail (§0.405, guide §18b219; THE GUARD, tests/bell-badges.test.mjs).
- A menu that hangs from a button is `AnchoredMenu`, a small centred dialog `HouseDialog` (src/components/ui/); a second press on the button shuts it (§0.404, guide §18b218; THE GUARD, tests/anchored-menus.test.mjs).
- The draggable windows stand in one band under the task popups; no shortcut acts under what is over the page; a confirm says truly whether a delete can be undone (§0.403, guide §18b217; THE GUARD, tests/behind-dialogs.test.mjs).
- Which tabs a member has is `tabOpenTo` (src/utils/tabRule.js); App draws `tabHere(askedTab, …)`, worked out in the render, and `navigateTo` refuses a tab that is off in a press notice before anything closes; both navs are empty until the settings and the profile were read (§0.402, guide §18b216; THE GUARD, tests/tab-rule.test.mjs).
- The profile panel's form holds only what was typed, over the row as stored (src/utils/profileForm.js); its time zone is saved quietly, once a page (§0.401, guide §18b215; THE GUARD, tests/profile-panel.test.mjs).
- A list endpoint hands on `auth.code`; a load is said slow after 30 s with Try again, and a member whose access is off gets the page that says so; another member's sign-in remounts the app (PerMember.jsx) (§0.400, guide §18b214; THE GUARD, tests/app-shell.test.mjs).
- A list a member types into takes its keys from `useListKeys` (src/hooks/useListKeys.js): `open` only while drawn, `host` its window's or rail's name in ESCAPE_ORDER; Enter over an open list never submits the form (§0.399, guide §18b213; THE GUARD, tests/list-keys.test.mjs).
- A list filtered by typed text asks `src/utils/searchMatch.js` (`matchSearch`; `rankMatches` where it is the view itself) or is named in G3 with its reason; a cut is counted; a row ticked since the list opened is never cut away (`useTicked`); a near-name warning opens the record pressed; a new unit test file goes in SUITES (§0.398, guide §18b212; THE GUARD, tests/typed-lists.test.mjs, tests/search-match.test.mjs).
- The task and activity rails send only the fields changed since they opened (src/utils/taskForm.js), a Status with its flag and day; a task gone from the list is said, never sent; Mark Complete's notes name everyone on the task; Quick log (src/utils/quickLog.js) asks for notes, resolves a typed contact or refuses, and its draft is its own; a done task stands on the day it was done (`doneWhen`) (§0.397, guide §18b211; THE GUARD, tests/log-rails.test.mjs).
- A task's or an activity's PUT updates the one row with only the keys its body names; a task's rules run once, claimed in the write's batch on not done and no `completedDate` — a blank day never empties the stored one, a completion naming none takes the server's; an Undo puts an email's envelope back (§0.396, guide §18b210; THE GUARD, tests/log-writes.test.mjs, tests/integration/log-races.itest.mjs).
- A write that places or removes an account opens its batch with the org's `treeLock` and asks the accounts it was judged on again (`placeStill` over `placeRests`), judged once more, then a 409 in words; an account's and a contact's PUT, one or an import's, writes only what each row names (`cellsStanding`); their deletes hold the row as read and ask for an open deal in their batch (§0.395, guide §18b209; THE GUARD, tests/tree-races.test.mjs, tests/integration/tree-races.itest.mjs).
- An account merge moves its draft invoices alone; one sent, paid or void stays on the account it names and is counted in the answer, the audit row and the toast (`invoicesLeftWords`, src/utils/mergeUndo.js; §0.394, guide §18b208; Jeff, 15 Dec, Q38 A; THE GUARD, tests/merge-owner.test.mjs MO15).
- A stored document's type is its file's own ending (`fileExt`, documents.mjs), named on every way out and never a request's; no answer but the upload's says where it is kept; its links are drawn by `useShownLinks` (src/utils/documentLinks.js) — the record's name now, a merged-away one as the record kept — and a Technician's name no record (§0.393, guide §18b207; THE GUARD, tests/document-files.test.mjs).
- A dispatch customer's edit sends only what its form changed, as a technician's does (`techChanges`, src/utils/techChanges.js; §0.392, guide §18b206; THE GUARD, tests/create-resend.test.mjs V12).
- A merge keeps the owner picked by id, name and id one pair (`ownerPairOf`, src/utils/mergeLinks.js), and an account merge writes only the rows it logged, its batch asking last that none is left; a contact's new name or title is carried to every deal that holds them (`renameOnDeals`, netlify/functions/_contactNames.mjs), so a merge's Undo judges a deal by its contact ids, never its text (`dealParted`) (§0.391, guide §18b205; THE GUARD, tests/merge-owner.test.mjs, tests/contact-merge.test.mjs).
- A contact merge moves every column that names the contact together (§0.390, guide §18b204; THE GUARD, tests/contact-merge.test.mjs): an activity's list, a task's chips, a deal's ids and text (`activityMerged`, `taskMerged`, `dealMerged`, src/utils/mergeLinks.js), written only over what was read (`asLogged`), logged and undone as a `pair`; the batch asks last that nothing in the org still names the one merged away (`namesContact`), else a 409; a screen reads whom a row names by `logContactIds` and a merged-away one by `keptRecord`.
- A merged-away account or contact is never saved over, and a delete's Undo puts it back merged away (§0.389, guide §18b203; THE GUARD, tests/merged-puts.test.mjs): a PUT is a 409 `merged` in words, an import's Overwrite leaves it out and says so (`merged`), both held in the write (`notMerged`, bulkUpsert's `only`); the Undo's mark is the DELETE's answer, written only while merge_log bears it out (`mergeMarkBack`); a parent re-tiered since refuses the Undo (`retieredRefusal`); a contact's single PUT is an update.
- An account move answers only what its caller may read (§0.384, guide §18b198; THE GUARD, tests/move-answer.test.mjs): the accounts it re-tiered by `crmReadScope` (a Sales Rep her own by owner id and the unassigned), the deals it lifted by `dealVisibleTo`, the deals GET's rule; the writes the same for every role (`moveSeenBy`, accounts.mjs).
- An account delete's open deal is one rule (§0.383, guide §18b197; THE GUARD, tests/delete-holds.test.mjs): a deal by its account id as it stands, else the one live account its name reads as (`openDealHolding`, src/utils/dealHolds.js) — never either of two twins; a press judged in the order it sends (`keptInOrder`); the twin a delete was let go by held in its batch, locked in id order (`tiesStill`, a refusal asked again by `tieRefusal`); the clear by every name of the org (`openDealOfEvery`); the lift answers its own rows as they stood (`stood`).
- A merged-away account or contact's rail says so (§0.382, guide §18b196; Jeff, 18 Oct, D10: "Approve; fix the list"; THE GUARD, tests/merged-rails.test.mjs): “X” was merged into “Y”, its Open the record it was merged into while the list holds it live, else "another account" and no link; no tabs, counts, Edit or Log buttons, Save held and refused (`mergedRecordOf`, `mergedSaveWords`, src/utils/pickLink.js); Back's parent by `parentStackOf`, a new account's near names live only (`nearNameAccounts`), the lead window's address a live contact first (`contactOfEmail`).
- A contact edit sends only what changed (§0.381, guide §18b195; Jeff, 15 Dec, Q9 A; THE GUARD, tests/contact-rail.test.mjs): the rail leaves out each field holding what it opened with (`untouchedContactFields`, src/utils/contactForm.js, over leaveOut.js's `untouchedKeys` — the account rail's compare too), sends again one that went out on an answer that proved nothing, the Company and the owner pick too; a contact the list lacks keeps its own id, is said and never sent, its rail one line.
- A customer's document — a quote's preview, PDF, print copy and email,
  the dispatch customer emails and SMS, the status page, the web form —
  names the org that sent it by one rule (`src/utils/orgIdentity.js`:
  the Company profile, else the org's name in Clerk), read by the
  caller's org and never from a body; never the app's name or a link
  into the app (THE GUARD, tests/customer-docs.test.mjs). It is sent as
  the org and replies to the org — a quote to the rep (refused when they
  have no address, §0.293), a visit email to the support email; the members' emails keep the app's (guide §18b117).
  A quote emailed with no billing email goes to the deal's primary contact —
  by its link first, a live one — only when the sender may read them and their
  address reaches someone, else the no-recipient 422 (§0.314, guide §18b101
  rule 8; src/utils/quoteRecipient.js; THE GUARD, tests/quote-recipient.test.mjs).
  The rep a quote PDF names is the deal's, the maker only when the deal
  names none (`repOf`, §0.260).
  pdfkit stays outside the quote PDF's bundle (netlify.toml). The quote PDF
  lays out its own pages (`_quotePdf.mjs`): nothing of the body below its
  floor, every text placed by position bounded to its lines (guide §18b118).
- Text the server writes into markup another client reads is escaped for
  it by one module, src/utils/escapeMarkup.js (§0.329, guide §18b161; THE
  GUARD, tests/markup-escapes.test.mjs): every value into an email's HTML
  `escapeHtml` (a note's lines `escapeHtmlLines`; `layout()` and
  `customerLayout()` escape the subject into `<title>` themselves — a
  template hands it in as text), every value into Slack's mrkdwn
  `escapeMrkdwn` (the top-level text too; plain_text left as typed), a
  builder's cut after the escape (`cutMrkdwn`), and every post fitted to
  Slack's limits by the one sender (`fitSlackBlocks` in `sendSlack`); every
  post built by a template the tests run, or named (WIRING); no other copy
  of either; an escape is trusted by what its name is bound to in scope,
  and a name by what builds it; a template taking rendered markup
  (send-email.mjs `MARKUP_FIELDS`) only from its one renderer, never from
  a request. Since §0.330 Slack reads every mrkdwn text object as written
  (`verbatim: true`, marked by the one sender: `slackVerbatim` in
  `sendSlack`) but an automation rule's message section on an event of the
  org's own — an Admin's links stay links; a web-form lead's events
  (lead-intake `{ outside: true }`, a Convert `{ outside: fromWebForm(lead) }`,
  known by its id, `WEB_LEAD_ID`) are read as written whole, and a rule's
  email with no To never goes to their address (§0.343, `mailRecipient`'s
  `outside`; guide §18b173; THE GUARD, tests/rule-mail.test.mjs WEBFORM); every
  dispatcher and each call's kind named (guide §18b162; THE GUARD,
  tests/slack-verbatim.test.mjs). Since §0.336 the Admin's Slack test
  posts its template alone: a body naming `text`, `blocks` or `type` is a
  400 naming it, nothing posted; the org named by the identity rule, read
  by the caller's org, the test posted without the name when that read
  fails (guide §18b167; tests/slack-webhook.test.mjs).
- A merge field is read in once, from the text its author wrote (§0.331,
  guide §18b163; Jeff, 4 Dec: "Fix the {{field}} leak"; THE GUARD,
  tests/merge-once.test.mjs): an automation rule's own subject, body,
  message and task title are merged (`mergedOr`), a default — the
  record's own words spliced in — never; a value holding `{{x}}` is
  written as it stands; every expander use, every function handing one
  its own parameter and every `{{` fill named. Since §0.343 (Jeff, 8 Dec:
  "Say To isn't merged", "Refuse at Save too") an email's To is never
  merged — sent as typed, said beside it in the editor, the merge-field line
  naming Subject and Body; a To named anew holding `{{`, or not one
  address, is refused at the rule's save, on the screen and the server (400
  naming the action, nothing written), one the stored rule holds never
  asked (`mailTosRefused`; guide §18b173).
- Every CSV the app writes or reads goes through src/utils/csvCells.js (§0.332, guide §18b164; Jeff, 4 Dec:
  "CSV formula guard", "Strip it on import", "Leave plain numbers", "CSV only"; THE GUARD,
  tests/csv-cells.test.mjs): a writer builds its file by `csvText`, a reader parses by `parseCsv`; a cell
  that, its whitespace and apostrophes set aside, starts with `=`, `+`, `-` or `@` and is not a number
  alone is written behind a `'`, which `cellOf` takes off on import; no other file quotes a cell, joins
  or splits a row on a comma, or parses a CSV — every file that names, makes, takes or reads a file is
  named with its marks. Since §0.333 (Jeff, 4 and 6 Dec: "Apostrophe after semicolons", "Guard signed first
  cell") a formula's start after a `;`, CR or LF inside a cell — past whitespace, apostrophes and double quotes, a
  number too — is guarded right after that mark, and a row's first cell that is a signed number alone too (a
  `;`-splitting Excel reads each as a field's start); `cellOf` takes both off on import. Since §0.337 (Jeff, 7 Dec: "Every CSV
  file", "Refuse in words", "Log every export") every CSV file a member is handed starts with the byte-order mark — built
  in the browser by `csvFile`, on the server (`_exportRun.mjs` `buildExportFile`, every Settings → Data export — Download now, Run now, a scheduled run) as `BYTE_ORDER_MARK` + `csvText`; JSON never; every importer reads its file by `readCsvFile` (UTF-8 by its bytes, else `NOT_UTF8`, nothing sent) and
  names a row by its row in the file; every export built in the browser asks `recordExport` first — the server builds the
  audit row from a checked kind, format and count (`_exportAudit.mjs`, the screen's gate), and no file is saved without its
  201 (guide §18b168; THE GUARD, tests/export-records.test.mjs).
- A print copy and a link built from a stored value are each one module's (§0.334, guide §18b165; Jeff, 6 Dec: "Print windows + all links", "Show priced qty + refuse"; THE GUARD, tests/print-links.test.mjs): every print window is `printPage` (a policy that runs no script, first; every value escaped) opened by `openPrint` (no opener, printed from the app) — src/utils/printWindow.js; no other file writes a document or markup or opens a window to write into; every `mailto:`, `tel:` and web link from a stored value is `mailtoHref`, `telHref` or `webHref` (http(s) with a host, else drawn as text) — src/utils/linkHrefs.js; a LinkedIn address named anew that is no web address is a 400 (accounts.mjs, merge.mjs), one held never asked — an Admin's restore keeps it; a quote line's quantity named anew is none or a number above 0, to two places, up to 999,999.99 (`lineQuantityRefusal`), a held line never asked, every document showing `pricedQty`.
- Text fits its column (§0.335, guide §18b166; Jeff, 7 Dec: "All 19 text cases", "Cut it to fit", "Refuse at
  Settings save", "Refuse in words"; THE GUARD, tests/column-fit.test.mjs): a `varchar(n)` fails a longer write
  whole, so text the app builds or copies is cut where it is written, on the server, by the column itself
  (`fitColumn(table.col, value)`, src/utils/columnFit.js — a rule's task title, a merge log's names, a document
  link's record name, an inbound author, a quote's and a service location's names, an account's territory, rep,
  segment, industry and vertical, a contact's persona, a member's team and territory, a SPIFF claim's names — `repName`, `spiffName`, `opportunityName`, `account`, `approvedBy`);
  a screen that builds a name cuts it too (`fitWithTail`, `COLUMN_MAX`); a Settings list's name named anew
  longer than the column it is copied into is a 400 naming the list (`listNamesRefused` over
  `LIST_NAME_LIMITS`; a held one never asked, a plain-string entry its own name where the screens read one so);
  a member's First + Last over 255 and an update_field value over 255 for Vertical, Territory or Team are
  refused in words, a held one never asked; a rail's typed Industry, Assign Rep, Territory and Buyer Persona are
  held by the input (`maxLength={COLUMN_MAX[…]}`; Jeff, 7 Dec: "maxLength on the inputs, keep the server cut").
  A character is a code point (`charCount`), never a UTF-16 unit.
- A quote's money is worked out once, in `src/utils/quoteTotals.js` —
  quotes.mjs's stored totals, the Quotes tab, the PDF, the email, the
  job's discount lines and the QA seed read it; the job's line price
  (`quoteLineToJobItem`) is held to it by PARITY; no other copy. Each line's
  net price is rounded to the cent, then times its quantity, to the cent.
  `totalValue` stays pre-tax (an accept writes it to the deal's `arr`);
  the tax sits beside it (`taxAmount`, the server's, null with no rate).
  The rate is stored on the quote: a create that leaves `taxRate` out takes
  the org's `quoteDefaults.taxRate` (read only through `defaultTaxRateOf`;
  one naming null stores none), a save that leaves it out keeps the stored
  one (null or blank takes it off), so a default change never reprices; a
  named rate it cannot read is a 400 `field: 'taxRate'`, and the screens
  refuse a typed one in words (`taxRateFromInput`). A line with no
  `taxable` flag is taxable (`lineTaxable`), in the totals, the edit lock
  and the job alike; a taxable credit lowers the tax. The totals block is
  `quoteMoneyRows` wherever a quote shows; the PDF prints the stored quote
  by id under the deal's read rule; a job takes the deal discount as
  discount lines (`quoteDiscountJobItems`) and its invoice the quote's
  rate (THE GUARD, tests/quote-totals.test.mjs, tests/sales-tax.test.mjs,
  tests/quote-tax-screens.test.mjs, tests/quote-tax-docs.test.mjs; guide
  §18b124).
- A save writes only what it names (guide §18b125): a PUT reads the row in
  the org and updates the keys the body names — an id the org does not
  hold is a 404, nothing written (products.mjs; export-schedules.mjs and
  export-dsr.mjs merge over the stored row; backup.mjs's schedule field
  by field); who made a product, export schedule, GDPR request, quote,
  deal or saved report is the server's, never a body's (§0.242; quotes,
  deals and saved reports §0.250); the Price
  Book sends only what changed (`src/utils/productChanges.js`) and says
  a refusal. Since §0.280 every Quotes press names the stamp its copy
  holds (`ifStamp`; every quote handed out `STAMPED`): a quote changed
  since is a 409 `stale` with the quote as it stands, nothing written;
  the line editor sends only what changed; Save draft is gone (THE GUARD,
  tests/quote-stale.test.mjs; guide §18b135 rule 10). A new insert or upsert in a PUT or PATCH block fails THE
  GUARD (tests/put-upserts.test.mjs) until named with its reason. A
  percent a request names anew — a quote's deal and line discounts, the
  default tax rate, a service plan's discount — is none or 0-100, else a
  400 naming the field, nothing written; a held value is never asked
  again (`percentRefused`, `src/utils/quoteTotals.js`; THE GUARD,
  tests/percent-ranges.test.mjs, tests/products-write.test.mjs). A day
  shown for an instant is the member's day (`dayOf`, `parseLocalDate`;
  an export's file name `todayLocal`) — THE GUARD, tests/date-local.test.mjs's
  three scans. Since §0.338 the server's too (guide §18b169): a day a function builds is the day in a zone
  (`dayInZone`), the day a screen sent (`moveDayOf`) or a stored day read at local noon (`parseLocalDate`) — any
  other is a line the guard names with its why and count (netlify/functions walked, its own shapes added); a
  scheduled report runs on its delivery's day and reads its records in that zone (`deliveryToday`, runReport's
  `timezone`); the GDPR queue's deadline is its due day (the screen's day + 30, stored as that day's UTC noon),
  its days counted by the screen (`slaWordsOf`); a Pipeline export record is an Admin's or a Manager's (Jeff,
  7 Dec: "Narrow the gate").
- A deal's pipeline is one of its org's (§0.297, guide §18b140): the list, its default and the one a deal counts in are
  read through src/utils/pipelines.js, the server's too; a pipeline named anew that the org lacks is refused, a
  create naming none takes the org's default, a settings save drops none with open deals (THE GUARD,
  tests/pipelines.test.mjs). No pipeline has stages or rules of its own; its page renames one and moves its open deals, a change drawn once its save lands (§0.375, guide §18b189; THE GUARD, tests/pipelines-page.test.mjs). While the org has two or more, the Pipeline tab draws each as a chip counting the open deals the board would draw there, and a deal saved into one not on screen is a press notice with Show, kept until its ✕ or until that pipeline is shown (§0.387, guide §18b201; THE GUARD, tests/pipelines.test.mjs PC1-PC2, tests/pipeline-views.test.mjs PV20, tests/viewing-slice.test.mjs VS9).
- A deal's stage is one of its org's (§0.299, guide §18b142): the list and what is read off it are read through src/utils/stages.js, over stageOrder.js, the
  server's too; no open stage's name decides on a deal in code (two files named — the app's own list; colours go by name still); on the deals endpoint a stage named anew that the
  org lacks is refused, a create naming none takes the first; the settings save drops none a deal is in, and a rename (an entry's `was`, the stored name) carries its deals,
  their history, the automations, the saved reports and the deal model in its own batch (§0.302, guide §18b145; `_stageRename.mjs`); a deal's single save that moves no stage
  writes none, nor what follows one it does not name (THE GUARD, tests/stages.test.mjs).
- An import's Overwrite writes only the cells its rows name, in its own SQL (`stands`, _bulk.mjs), and a write that stores a stage named anew holds the org's stage list as it was judged by (`stagesStill`, _links.mjs;
  once more, then a 409 in words) (§0.376, guide §18b190; THE GUARD, tests/deal-writes.test.mjs, tests/integration/deal-writes.itest.mjs).
- The hourly alert job reads each org's stage list through the deals endpoint's reader (`funnelInOrg`), once per org; a failed read is never
  the app's list — that org's momentum is not said, the run a 500 (§0.303, guide §18b146). A member is never texted about their own act
  (`ownAct`, by app id, _dealMail.mjs).
  Since §0.348 (guide §18b178; Jeff, 9 Dec: "Background run", "Perishable first", "Failed (500)", "Tick every 15 min"; THE GUARD,
  tests/alert-share.test.mjs) the job runs in a background function under a lease, ticked every 15 minutes, each pass sending only what
  the ledger has not recorded; each org gets its own share of the time (`alertShareOf`, fewest items first, never below `ITEM_FLOOR_MS`),
  every alert priced before any send (`itemCostMs`, src/utils/alertShare.js over src/utils/jobTime.js), every send bounded and read by
  `outcomeOfSend` (a text or a manager's copy that may have gone counted, never resent); the rules engine skips an action past the
  org's deadline (`TIME_RAN_OUT_WORDS`); an org out of time counted and said, a 500.
- The deals endpoint's emails (created, note, stage move, close, edit) go to the deal's owner by app id — active, an address that is no
  placeholder — never to the name the deal carries, never of their own act, greeted by their name now (§0.304, guide §18b147;
  `_dealMail.mjs`); an automation's blank To is a lead's own address — never a web-form lead's: on an event dispatched
  `{ outside: true }` that send is skipped, said on the run, the rule's other actions run, never the owner in its place (§0.343;
  Jeff, 8 Dec: "Skip it, say why", "Every event, Convert too") — else the record's owner by app id (reachable; `mailRecipient`,
  `ownerToMail`); every address a rule mails — the To typed, a lead's own, the owner's — is one address alone or the send is
  skipped in words, never sent (`oneAddress`, `mailAddressCheck`; "Check the address first"); a rule's run says whom each email
  was for by kind, never the address, whether it went (`outcomeOfSend`, src/utils/sendOutcome.js), and each failed action in its
  place, a line each (`mailRunWords`, `runLines`; "Run says whom it mailed"; guide §18b173; THE GUARD, tests/rule-mail.test.mjs),
  its status one rule — an action failed (a webhook not answered 200–299; a Slack post refused, unread or not confirmed) Error, none
  done and one skipped Skipped, some of each Partly done — a stored run read by it (`runStatusOf`, `runStatusShown`,
  `slackRunWords`, `sendSlackToOrg`'s `said`; §0.344, guide §18b174; Jeff, 9 Dec: "Skipped, grey dot", "Partly done"),
  and its blank Assign-to the record's owner while an active member (§0.305) — an assignee it names who is not
  active hands the task on the same way, else unassigned, said on the run (§0.308; Jeff: "B") — an automation does not skip the owner's
  own act: the rule is the switch. The alert job alerts a deal whose owner is an active member, whatever name it carries, greeting
  them by their name now; it, the renewal notices and the digests mail only a member who can be reached — a deal whose active owner
  has no real address is still logged, posted, handed to the rules and copied to the manager (§0.306). Slack's mover is the caller or "Someone", its Rep line the deal's owner by their name now
  (§0.307, `ownerLabel`); the quote PDF names the owner by their
  name now (§0.305).
- lead.converted — the webhook and the rules — fires on a lead's first conversion only (§0.343, guide §18b173 rule 5; Jeff, 8 Dec:
  "File all, fix re-convert now", "Close it now"; THE GUARD, tests/lead-converted.test.mjs): the save whose stored row is not
  Converted and holds no converted date (`firstConversion`, src/utils/leadConversion.js), the conversion claimed by its own
  statement in the write's batch — two saves at once fire once; the date is the server's, stamped on that save and held in the
  write's own SQL — never cleared or moved; a create, an import row or a save naming any but the stored one is a 400
  `field: 'convertedAt'` in words (`convertedAtRefused`), nothing written, the stored one named again taken.
- A deal's probability is none or a whole 0–100 (§0.300, guide §18b143; src/utils/dealProbability.js): a 400 otherwise; a single save's move that names none
  takes the stage's default unless the rep set their own, a close its own; on the app's screens one with none counts and reads at its stage's default
  (`countedProbability`); an edit sends the stage, what follows it, and the probability only once pressed or typed in its window, or once a save naming the
  stage went out from it (THE GUARD, tests/deal-probability.test.mjs).
- The deal window sends only the fields changed in it (`untouchedFields`, src/utils/dealForm.js), one a save of unknown end sent again too; why a deal was won or lost is the org's own list (src/utils/closeReasons.js), `won_reason` kept only while Closed Won; a move to Closed Won from the window or the board asks why first — the org's list, else the app's eight; Skip none, Cancel nothing moved; the window under it inert (§0.386, guide §18b200; THE GUARD, tests/deal-window.test.mjs, tests/refusal-sweep.test.mjs);
  a window never exceeds its screen (`fitsScreen`) (§0.372, guide §18b186; Jeff: "Send only what changed"; THE GUARD, tests/deal-window.test.mjs).
- An Admin's or a Manager's new lead in the lead window goes where the org's Lead routing says — Round-robin (the default), Whoever creates it (by app id) or Unassigned — the window's own pick first; an Admin sets it on Settings → Lead routing; a Sales Rep's lead is hers, the web form and the lead import untouched (§0.388, guide §18b202; `routedOwnerOf`, src/utils/leadRouting.js; THE GUARD, tests/lead-routing.test.mjs).
- A convert's deal names its lead beside it (`fromLeadId`) and the server marks the lead Converted in the same request, handing it back; converting a Converted lead asks first; a press on ticked leads reaches only those in the list on screen (`tickedIn`, src/utils/tickedRows.js);
  a lead a rep's list withholds is answered as one that is not there (§0.373, guide §18b187; Jeff: "Only ticked rows you can see"; THE GUARD, tests/leads-tab.test.mjs, tests/lead-claims-server.test.mjs).
- What the Pipeline tab shows is src/utils/pipelineViews.js's — its header, chips and notes read the deals the view draws, its Closed Lost column stands only while the Stage filter asks for it; a press on ticked rows on Accounts, Contacts, Pipeline and Leads reaches only those
  on screen; a tab's Mine / All is its org's (`useTabScope`) (§0.374, guide §18b188; THE GUARD, tests/pipeline-views.test.mjs, tests/touch-drag.test.mjs).
- Under "All open" the desktop board's Closed Won column holds this fiscal quarter's wins (§0.385, guide §18b199; Jeff, 20 Dec: "This quarter's wins"; THE GUARD, tests/pipeline-views.test.mjs PV17-PV19, tests/touch-drag.test.mjs TD9): a win by `closeDayOf` in `currentQuarter(fiscalStartOf(…))`, the Sales Manager's rule (`inAllOpen`, `wonThisQuarter`); the List, Funnel, Forecast and a phone the open deals alone; the header says its open deals, none too (`openKept`); a closed card neither stale nor overdue; a drop dates the win as the server does.
- A deal counts in the forecast by its own category, else its stage — one rule on every screen (§0.301, guide §18b144; `laneReader`, src/utils/stages.js); an
  edit leaves the category out until one was pressed in its window; an automation stores one of the four (none when its value is blank) or is refused (THE GUARD, tests/stages.test.mjs).
- A dispatch customer is found by one rule, on the screen and the server
  (`src/utils/dispatchCustomer.js`, guide §18b104): the deal's account by
  its link (`accountForDeal`), then the one customer linked to it — never
  the first of a name; a name typed in New Job is one customer or account,
  or a refusal — or, when no record has the name, a new customer; two
  customers for a deal are refused, naming both (quote ->
  job a 409 that writes nothing). One customer for one CRM account: the
  customer create and edit refuse an account another customer holds, and
  since §0.318 a unique index stands under every write — a merge or a
  restore that would make a second is refused or unlinked in words (guide
  §18b151; on the shared database since 2 Dec, built after production
  shipped the code).
  New Job's list holds every record its refusal names, first, by id
  (`refusalLeads`); a won deal two customers stand for makes no new
  customer while New Job carries it — a keystroke clears its words, never
  that (Jeff, 29 Oct: "No new customer"; guide §18b104 rules 9-10). Since
  §0.319 a job for such a deal names one of its own customers — the
  server's create and edit refuse any other (409 `dealCustomers`,
  `jobDealRefusal` over the org's rows), and New Job asks that hold
  (`GET dispatch-jobs?dealCustomers=`) before any customer is made, never
  from its own lists (guide §18b152).
- New Job is one request: the job, its history, and the customer and address it makes in one batch, the customer decided by the server (`customerOfDeal`, _jobDeal.mjs), one id per open form; a technician's hours are counted when drawn (`hoursInWeek`), a week-board drop is `planWeekDrop`'s; a condition left out of `and(…)` is `undefined`, never null (§0.444, guide §18b256; THE GUARD, tests/job-create.test.mjs, tests/dispatch-board.test.mjs, tests/row-matrix.test.mjs).
- An office save of a job is one request through `pressJob` (src/utils/jobSend.js), its address in it and changed for that job alone (`newLocation`, `fromAddress`), its reserved units named (`fromUnits`); where a visit goes is `placeShown` (src/utils/jobAddress.js); Dispatch's views ask through the leave guard (`leaveView`), and a technician's note is sent only when typed, with what it was typed over (§0.445, guide §18b257; THE GUARD, tests/job-office-put.test.mjs, tests/dispatch-seam.test.mjs, tests/dispatch-forms.test.mjs, tests/tech-page.test.mjs).
- A Dispatch record another record names is not deleted (409 `inUse`, `keptReply`, netlify/functions/_dispatchHolds.mjs), and a Dispatch write holds what it names anew in its batch (`linksStill`, `levelStill`, _links.mjs), in one lock order: settings, vehicle, technician, unit, plan, customer, address, job; a technician's vehicle is read by `vehicleIdOf` and written on both rows (src/utils/vehiclePair.js) (§0.446, guide §18b258; THE GUARD, tests/dispatch-holds.test.mjs, tests/vehicle-pair.test.mjs, tests/dispatch-vehicle.test.mjs, tests/dispatch-panel-controls.test.mjs).
- An import makes no second account of a name: its row is refused in words and by its row, a contact's new company alike (`accountNamesStill`, _links.mjs), and stops nothing else; both import windows are ImportWindow.jsx, one column matcher, csvAutoMap.js (§0.447, guide §18b259; THE GUARD, tests/import-names.test.mjs, tests/import-window.test.mjs, tests/importers-e2e.test.mjs, tests/integration/import-names.itest.mjs).
- A merge's Undo (`merge.mjs`; the rule in `src/utils/mergeUndo.js`) puts
  back only what still holds what the merge wrote — a deal's account id
  and name together, the survivor's restored name cascaded by account id
  as the accounts PUT does — and an account's place only where the house
  parent rule puts it back (`undoPlaces`, as a delete's Undo meets it).
  It puts no deal on a site by its id: a survivor that would go back a
  site while a deal would still stand on it by id once the Undo is done
  keeps its level (`dealsOn`, `noDealOn` — by id alone), and no deal
  goes back to a record merged away that is a site — by its id, its
  lift, or its name where the merge renamed it from that record's
  (`notASite`). What it leaves is kept and counted — except a deal with
  no account id, which can still end on a site by its name, not counted:
  on a survivor that goes back a site, or on the site merged away once
  the survivor's own name goes back after a merge that gave it that
  site's name (Jeff, 18 Oct: "Ship as is, file the edge"; OPEN_ITEMS
  §4.7; guide §18b100 rule 5). It is refused (409, nothing
  written) when the merge was undone, either record was deleted, the
  survivor was merged into another record since, or the record merged
  away is no longer merged into it; its claim and un-archive each abort
  the batch unless they wrote their row (guide §18b100). Since §0.218 a
  merge writes by link: the record merged away's contacts move by id and
  its Undo puts each back with its own company while on the survivor;
  renames stay within the pair, a record with no id renamed only where no
  third live account has the name; a SPIFF claim follows its deal; a
  contact merge's Company and account id travel together, the link
  checked; a merge's batch opens with a claim on both records, live and
  as read, so two merges at once never both land (`mergeLinks.js`,
  guide §18b108). Since §0.219 a merge keeps the parent rule: refused
  (409, nothing written, saying what to move first) where it would close
  a loop, put an account under a site or change a moved sub-account's
  tier — live rows only, the rows it judged asserted in its batch
  (`mergePlacement`); it resolves no tier; its Undo reads the survivor's
  deals with no id by its name too (`dealsByNameOn`, guide §18b109).
  Since §0.220 its words read two records of one name apart — the two
  merged by their cards' tags (survivor, archive), any other by its level,
  else its place (`namesApart`, guide §18b110).
- An address the server posts to on a customer's behalf — an audit stream destination, a webhook
  subscription, a rule's webhook — is checked by one rule (§0.345, guide §18b175; Jeff, 9 Dec: "Check
  where it connects"; THE GUARD, tests/outbound-url.test.mjs, tests/outbound.test.mjs):
  `checkDestination` (src/utils/outboundUrl.js — https, no user name or password, port 443 or
  1024-65535, a public host; no other copy of a range or a local name), asked at a save on an address
  named anew (a held one never asked) and again before every send; posted by one sender,
  `postOutbound` (netlify/functions/_outbound.mjs), which resolves the name itself and dials only an
  address it checked, follows no redirect, takes 4 s in all and says how it ended in fixed words
  (src/utils/outboundOutcome.js — delivered is 200-299 alone; never the network's own text); no other
  file dials out; under `node --test` it reaches no network by default. The audit stream posts through
  it since §0.345, a rule's webhook since §0.346 — its address named anew an Admin's alone (403), one webhook per rule,
  a Manager reading each address as its host alone and an unchanged send-back keeping it, their save held to the
  actions it was judged on (409 `stale`), done only when answered
  200–299, its run in fixed words (guide §18b176; THE GUARD, tests/rule-webhook.test.mjs); a webhook subscription
  since §0.347 — each post's ending recorded in one statement held to the address it was sent to, its failures
  counted in SQL, 10 in a row pausing it (`MAX_CONSECUTIVE_FAILURES`; one `webhook.paused` audit row, by the statement
  that crossed), an Admin's resume clearing the count only on a paused row, a new address starting fresh; every save
  `subscriptionWriteOf`'s, every screen reading `subscriptionStatusOf` (src/utils/webhookSubs.js; guide §18b177; THE
  GUARD, tests/webhook-subs.test.mjs).
- A backup is a stored file of the org's 22 tables (§0.340, §0.436, guide §18b171;
  Jeff, 7 Dec: "The document store", "Build it now", "Add back missing";
  THE GUARD, tests/backup-store.test.mjs, tests/backup-tables.test.mjs,
  tests/backup-screen.test.mjs): the restore's own list (`CRM_TABLES`,
  `DISPATCH_TABLES`, src/utils/backupRestore.js), every other org table
  named left out with its reason (`LEFT_OUT`); no credential in a file and
  none landed by a restore (`CREDENTIALS_OFF` — the AI keys, the Slack
  webhook, the web form token, a job's `publicToken`); kept in R2 under
  `keyOf(orgId, id)` alone (netlify/functions/_backupStore.mjs), every store
  call re-checking it and bounded, a row read by its id AND the org. The
  Download is a 300-second signed link, Admin only, its `backup.downloaded`
  row written by a throwing insert before the link. A restore, by id or
  from a file, adds back what is missing — never overwrites or removes —
  its `import` row written first, each date as text (`restoredDateOf`), a
  member it brings back inactive with no login, an erased person (a
  completed Erasure's email) left out and counted. Every org is backed up
  by backup-runs.mjs (every 15 min; none saved: Daily, 03:00 UTC, kept 30
  days), its schedule one rule (src/utils/backupSchedule.js — the PUT, the
  job, the health check, the page), a slot claimed by its own id, a failure
  set failed in the batch that records it, retention never the newest
  stored ready snapshot younger than 90 days, every step inside its run's time. Since §0.341 (Jeff, 8 Dec: "Backup ceiling now",
  "Leave them out", "Say it in words", "Refuse it", "raise the time limit"; guide §18b171 rules 5, 7, 9-11): no snapshot
  outlives 90 days (`RETENTION_CEILING_DAYS`; an unreadable retention read as 90); what a completed erasure leaves
  out of every new snapshot and every restore is one plan (`erasedPlan`; one reader, src/utils/emailAddresses.js),
  a restore counting what it wrote (`erasedLanded`) and refusing another workspace's file; a completed erasure stays
  as it is until an Admin reopens it, saying why (§0.433; export-dsr.mjs, src/utils/dsrRules.js); the scheduled function signs its tick and the job runs in
  backup-runs-background.mjs under a site lease, 12 minutes from the tick (THE GUARD, BS38-BS54, K11-K14). Since §0.342
  each job's tick is its own (`JOB_TRIGGERS` — a header and a derived key a job; another job's tick a 403) and handed
  over by one dispatcher (_jobDispatch.mjs `dispatchJob`); the store holds export files under their own key family,
  never a backup's.
- A scheduled export runs on its own slot (§0.342, guide §18b172; Jeff, 8 Dec:
  "Picked Admins", "Stored, emailed link", "Like Backups", "Every export", "At most once",
  "Next slot after save", "It stops", "7 days", "Its recipients", "Yes, once", "Skip the
  presser", "Refuse it"; THE GUARD, tests/export-schedule.test.mjs, tests/export-run.test.mjs,
  tests/export-schedule-runs.test.mjs, tests/export-screen.test.mjs,
  tests/integration/export-schedules.itest.mjs): its cadence one rule (src/utils/exportSchedule.js —
  Daily, Weekly on a day, Monthly on day 1-28, UTC; no fallback, a row it cannot read held), a slot
  due only after `active_since` and the last counted slot; its file one rule for Download now, Run
  now and a slot (`_exportRun.mjs` `buildExportFile` — every column but the org's id, an erased
  person left out by `erasedPlan`); a slot claimed by its own id, again only before its send mark
  (`mail_state is null`) and under 3 attempts, the cross read's counted slot its negation
  (`countedSlotRow`); the run marked with its audit row before any `sendEmail`, each mail sent at most
  once (`outcomeOfSend`, `settleOf` — "may have been sent", never again); the Admins picked
  (`recipient_ids`, by app id, up to 10) checked again at each run, a Run now never mailing its
  presser; a maker no longer an active Admin stops it (`failure_kind = 'maker'`) until an Admin saves
  it; a failed run's notice once (`notice_state`); its file kept 7 days under
  `exportKeyOf(orgId, runId, format)` alone, downloaded by a 300-second signed link with its
  `export.downloaded` row first — refused `expired`, or `erased` after a completed erasure (accounts
  excepted); a save writes only what it names (`scheduleSaveDecided`; a server field refused in words);
  the job export-schedule-runs.mjs every 15 min, its own tick (`JOB_TRIGGERS`), its run in
  export-schedule-runs-background.mjs under its own lease, one read across orgs of timing and flags
  alone. `SCHEDULED_JOBS` is 9.
- A function waits for the work it starts (§0.358, guide §18b182; THE GUARD, tests/awaited-work.test.mjs):
  Netlify freezes it when it answers, so a rule run left behind ran minutes late or never (seen 15 Dec).
  Every `dispatchAutomations` is awaited, in a function of the file's own; an event's rules have
  `EVENT_RULES_MS` (30 s, src/utils/alertShare.js) where no deadline is handed, an action past it skipped
  in the event's own words, every mail on the way bounded; a save that fired rules answers the row as they
  left it, where the caller may read it (`asItStands`, _afterRules.mjs — a deal made or moved, a task done). An address with whitespace
  inside is refused in words (`checkDestination`), a rule's named anew stored as parsed (`webhookUrlsStored`).

## Frontend conventions

- Nothing is declared that nothing reads, by scope: imports, state, props, context keys, hook answers (§0.448, guide §18b260; THE GUARD, tests/unused-bindings.test.mjs, its exceptions named there).
- Never define sub-components inside a parent component function — module
  scope only, data as props (root cause of repeated focus-loss/scroll bugs).
- Settings detail panels read the `settings` prop from AdminView; never
  self-fetch.
- New modal state: `useModalState.js` → destructure in `App.jsx` → add to
  `appContextValue`. The wiring file is `App.jsx`, not `AppContext.jsx`.
- Popovers: `getBoundingClientRect()` + `position: fixed`, rendered through
  `createPortal(…, document.body)` — an ancestor with a `transform` (a hover
  lift) traps a fixed box inside it (guide §16, the menu rule; state §0.128).
  A close the resize shares reads the event's target only under
  `e.target instanceof Node` — a resize's target is the window, which
  `contains` refuses (state §0.212; tests/resize-targets.test.mjs).
- A box rounded 6 px or more never scrolls itself: it clips
  (`overflow: 'hidden'`) and a box inside it scrolls, fitting the box — in a
  flex column one that can shrink (never `flex: 'none'`, a shrink of 0 or a
  min height), in
  a block one with a height or a max height of its own; a rounded textarea
  sits in a clipping box with no border or radius of its own; `HouseDialog` and
  `.table-container` clip, and each use holds a box that scrolls (guide
  §18b103, state §0.213; tests/rounded-scrollers.test.mjs). Under 6 px the
  corner stands.
- An app window closes by one close (guide §18b127): nothing closes it — its
  ×, Cancel, backdrop, Escape, Back, a move to another record or a tab that
  holds the answer — while a save, import, upload or submit of its own is out
  (the deal window's own save, its team notes, its History tab's logs and its
  Documents batches; the rails' saves and Documents batches — but the task
  rail's Escape and backdrop still close while a Complete press is out, Jeff's
  13 Oct "Let it close"); a second press
  sends nothing. The deal and lead windows ask "Discard changes?" (Discard /
  Keep editing) before dropping typed work, measured against what they opened
  with (`useCloseRequest`). Among the draggable windows the last opened
  is on top and has the Escape (`onTop` in useDraggable.js)
  (THE GUARD, tests/window-closes.test.mjs).
- A task alert (a popup, the bell) interrupts only the member it is for:
  their own task or one nobody owns, by owner id, once the profile is known,
  from the active org's lists (`src/utils/taskAlerts.js`, guide §18b93).
- A merged-away account or contact (`mergeArchived`) leaves the lists the
  screens draw — the Accounts and Contacts tabs, Sub-Accounts, an account's
  People and the contact counts — through `unarchived` / `getSubAccounts`;
  the app's `accounts` and `contacts`, their loads and both GETs keep the
  merged-away rows (links name the survivor through them; since §0.274 no
  Delete clears the org in one request — each sends the ids pressed; since
  §0.282 a Delete of a merged-away record is refused 409 `merged` while
  its merge can be undone, `_mergedDelete.mjs`). A new read of the app's whole
  lists in any file that imports `useApp`, or in any component a list is
  handed to, fails THE GUARD (tests/merged-away-lists.test.mjs) unless it
  is a shape the guard names or is named with its reason; App.jsx's own
  reads are named, only the two list hooks fetch the lists, and utils are
  not scanned. Since §0.209 (guide §18b101) every list, picker and search
  a screen draws offers only live records (lookups by name or email can
  still land on a merged-away one — OPEN_ITEMS §4.7); the record a merge
  kept shows what still names the one merged into it (`standsFor`); a
  name only a merged-away record has names its survivor (`mergedInto`); a held link the options leave out
  shows as itself (`heldAccountOption`); a deal's account is its link
  (`accountOfDeal`). Since §0.210 the numbers and the server's answers
  too: "# of accounts" and the report engine (a deal on a merged-away
  account counts on its survivor), the industry chart, Settings' counts
  (a persona's by its name or its id; "View accounts" opens them,
  §0.414), the merge windows' counts and the delete warning, the
  public API (`is not true` in its SQL) and the quote email's fallback
  recipient; Settings → Data's export runs and the backups keep every
  row, and each tab's Export follows its list (guide §18b99, §18b101).
- What belongs to an account is one rule (§0.339, guide §18b170; Jeff, 7 Dec:
  "Account, deals, contacts"; THE GUARD, tests/account-records.test.mjs):
  src/utils/accountRecords.js — a log on its own `accountId`, its deal's
  account or a contact's (`belongsToAccount` over `accountLinks`); a stored
  link read by id (an id the list lacks stands for itself), an unlinked
  deal or contact on the ONE live account of its name, never twins; a touch
  a log done, up to today (`touchDayOf`); an Accounts row rolled up over its
  sub-accounts (`accountStandings`). A task's Status, flag and completedDate
  move together (`statusMove`, src/utils/taskStatus.js); task.completed
  fires once, on an edit's first flip or a create that lands done, never
  an Undo (`taskCompleted`, tasks.mjs; Jeff: "Add it to 4c"). Every field read
  off a task or an activity is a column it has, or a fallback, or recorded
  (THE GUARD, tests/log-fields.test.mjs).
- A field read off an account or a contact is a column it has (size `employeesShown`, Do Not Contact `flaggedDoNotContact`, src/utils/accountFacts.js), and a deal is open by one rule, `isOpenDeal` (stageOrder.js, exact names; a restore lands a close in its own spelling, `closeSpelt`) (§0.377, guide §18b191; THE GUARD, tests/log-fields.test.mjs, tests/contact-deals.test.mjs).
- A figure is read off the whole list, never the rows a panel cuts it to (§0.352, §0.353, guide §18b180; Jeff, 14 Dec:
  "Fix the other figures in one batch"; THE GUARD, tests/cut-figures.test.mjs): `xAll` holds every row, `x =
  xAll.slice(0, X_SHOWN)` only draws, and a count, total, tile, header, flag or bar scale reads `xAll`; a panel holding
  more than it draws says so ("· the 5 most at risk shown"); a list cut for display is only drawn or decides what is
  drawn — any other read is held with its why; a server cut is counted before it is made (`runReport`'s `groups`, read by `groupsOf`).
- A day count a member sees is whole calendar days — `calendarDays` /
  `daysSince` (`src/utils/dateLocal.js`), never a stored day read at noon
  or as UTC midnight and divided against now; a close date of today reads
  "today" (THE GUARD, tests/date-local.test.mjs's count scan; guide §18b123).
  A refusal is said as an error kept until closed — the server's words,
  else "The server returned N." (`readRefusal`), the ok check before the
  body; a thrown failure in plain words (`failureWords`;
  `src/utils/refusalWords.js`; THE GUARD, tests/refusals-said.test.mjs;
  guide §18b125 rule 5) — never under the undo
  toast's ✓; at a press with no error place of its own, a press notice
  kept until its ✕ (`pressNoticeOf`, §0.245); else beside the control
  pressed, on the screen it was pressed on, never on a timer — a
  success's timer clears only its own success (§0.246); a read that failed
  is never a count, "none" or a passing check, and a screen reads its
  server's answer shape, pinned to the function file (§0.247); on the quota
  board, the Audit log's destination writes, the document record step and
  the Sales Manager's saves a write is "Not saved" only on a 4xx in the
  server's own words — any other answer says it may have been saved and to
  reload and see, the screen marking it not known (§0.249: `destRefusedOwn`
  AuditDetail.jsx, `recordRefusal` documentsStorage.js, `ownRefusal`
  SalesManagerTab.jsx — a 403 there keeps its role sentence; since §0.262 a
  thrown forecast call, commission or SPIFF save or coaching-note Delete says
  it may have been too); every other save still says "Not saved" and readRefusal's words
  for any refused answer, a thrown one "The server could not be reached."
  — one rule decided 16 Nov (Jeff: "A"): since §0.261 every save of the CRM core
  too — only a 4xx in the server's words (`heardRefusal`) is "Not saved"; any
  other answer keeps the change and says it may have been (`maybeSaid`); a
  create keeps one id, and a 409 `code: 'idInUse'` (this org only,
  `ownIdTaken`) — since §0.271 a delete-like press answered 404
  `code: 'gone'` or 409 `code: 'already'` too, since §0.273 the CRM's
  five deletes (off, unsaid, never in the Undo; ids encoded; none sent
  under its own Undo, `restoring.js`) — is an earlier press
  that landed (THE GUARD,
  tests/unknown-save.test.mjs; guide §18b134); since §0.290 Dispatch's
  creates too (§0.291: all eight), with the row as stored, taken by its
  screen and never written over by itself (`heldCreate`; rule 15); since §0.262 Leads, Quotes,
  Reports and the Sales Manager too — a refusal puts back only its own row, a
  create with no form keeps its id by what it sends; since §0.263 Dispatch
  too (`thrownSaid`, `saidError`); since §0.264 Settings and its senders
  (`maybeSettingsError`, `settingsSaid`) — every screen; a create the
  server names holds its button after an answer that proved nothing (the
  panel's hold — the window opened again stays held, §0.266); a
  message names who acted
  by member name, never a Clerk id,
  and a member is not told of their own act (by owner id). A deal's
  created date is the server's once it exists; its won date follows the
  stage (§0.240).
- A mouse drop on the Pipeline board lands anywhere at or under its top: the column under
  the pointer by x, across the whole window (`dropStageAtPoint`, src/utils/boardDrop.js);
  above it a cancel; never a file, never over a popup; a finger drags by a long press
  (§0.374) (§0.312; Jeff, 30 Nov: "drag a deal anywhere on the screen"; THE
  GUARD, tests/board-drop.test.mjs; guide §18b142 rule 2). Board drags are checked in
  Jeff's Chrome — the app's browser pane delivers no native drop.
- A danger confirm that is not a delete names its own button
  (`showConfirm`'s fourth argument, `{ confirm: 'Void invoice' }`) — never
  the "Delete" default (THE GUARD, tests/house-dialogs.test.mjs; state §0.272).
- A value a select holds that its options leave out is drawn as itself,
  disabled — seen, never picked anew; an untouched Save keeps it; its test
  asks the options the select draws; a held entry built as data is drawn
  only where held (§0.320, Jeff 2 Dec: "Grey them out"; guide §18b153; THE
  GUARD, tests/held-options.test.mjs). A form's own default is a value its
  options hold, or none — New Job's Min License none, time off none until a
  type is picked, refused in words; a territory's owner read by one rule,
  app id or Clerk id (§0.321, Jeff 2 Dec: "None"). A select whose save
  WRITES what it holds also has its save ask it (§0.327, guide §18b159;
  THE GUARD, tests/written-selects.test.mjs): an automation's condition on
  a field its trigger's events do not carry, or an operator the engine does
  not know (`CONDITION_OPERATORS`, the engine's eight), refused in words at
  Save and on the server, one the stored rule holds under its own trigger
  never asked again (`conditionsRefused`, src/utils/automationEvents.js); an
  approval tier's approver the clean would drop refused naming the tier,
  never cleared (`approverRefusal`, quoteRules.js; Jeff: "Ask before
  saving"); a job type's category named anew one of the categories
  (`jobTypeCategoriesRefused`). The words are "X (not in your …)".
  Since §0.443 a new select is a `HeldSelect` (src/components/ui/HeldSelect.jsx), its words `heldWords`, every `<option>` with a `value`, no id drawn bare; a Dispatch fixed word named anew is one of its list (`wordsRefused`, src/utils/dispatchWords.js) (THE GUARD, tests/held-selects.test.mjs).
- A technician's licence level meets a job's minimum by its org's own
  list (`licenseLevelsOf`, `licenseFit`, src/utils/licenseRank.js), every
  scorer handing it in; a level off the list blocks, naming it (§0.323,
  Jeff 2 Dec: "Block, name it"; guide §18b155; THE GUARD,
  tests/license-rank.test.mjs). A level renamed in Settings (an entry's
  `was`) carries the technicians, jobs and job templates holding it in the
  save's own batch (`_licenseRename.mjs`); one dropped while a technician,
  an open job or a job template holds it is a 409 `inUse` naming them (§0.324, Jeff 2 Dec:
  "Refuse, name holders"; guide §18b156; THE GUARD,
  tests/license-levels.test.mjs). A level a technician's, job's or job
  template's write names anew is one of the org's — a held one never asked
  again — else a 400 naming the field (`levelRefused`,
  `templateLevelsRefused`); the technician form sends only its changes
  (`techChanges`), an unproven edit's fields again; a new template starts
  on none (§0.325, Jeff 3 Dec: "Send changes + refuse"; guide §18b157; THE
  GUARD, tests/license-writes.test.mjs). A backup restore keeps a level the
  list lacks as filed and says so — the technicians, open jobs and job
  templates holding one counted, the levels named, in its answer and audit
  row, a failed read said (`restoredLevelsOff`; §0.326, Jeff 3 Dec: "Keep it,
  say it"; guide §18b158; THE GUARD, tests/restore-levels.test.mjs).
- UI follows `docs/`-adjacent style guide (warm stone palette, Plus Jakarta
  Sans, near-black buttons, red only for delete and a danger confirm's
  button — Jeff, 19 Nov: "Keep red").

## Environment and tooling

- Windows, Git Bash. `node --env-file=.env` (never `set -a; source .env`).
- A test waits by `setImmediate` turns, never a timer: on Windows `setTimeout(r, 0)`
  waits ~15 ms, and every harness mutant reruns all of SUITES (state §0.251;
  THE GUARD, tests/test-waits.test.mjs; guide §18b126). An integration suite's wait on
  the database is bounded by a deadline, never a count of tries (§0.313; THE GUARD,
  tests/itest-waits.test.mjs). A unit test's await on what a mutant can leave
  pending goes through `settled` (tests/helpers/settled.mjs), and a fake that
  loops without a turn caps itself — Node 24 keeps a test awaiting a promise
  that never settles alive (§0.357, guide §18b181).
- An order pin in a test holds its earlier line present — `s.includes(x) && s.indexOf(x) < s.indexOf(y)`
  (-1 is before everything; THE GUARD, tests/order-pins.test.mjs) — and a floor on a count of code stands at its
  count, raised by the batch that adds to it (refusal-sweep's G4 and G5 hold the recorded ones; guide §18b136).
- Who may do what on the server is run (§0.288): every function as every role (a scheduled one to its off
  switch), and each 401, 403 or gate answer it returns, left out in memory, must change an answer or be named
  with why none can (three are). A new function, method or gate gets its line in `tests/gates/answers.mjs` and
  a request that reaches it (THE GUARD, tests/gate-matrix.test.mjs; guide §18b137).
- What an answer holds is run too (§0.298): every statement the requests reach is read as drizzle's SQL and held to the
  caller's org, or named with what holds it; the rows and record fields every GET the fakes let answer gives each role are
  the lines of `tests/gates/rows.mjs` — read each changed line as a change in who is shown what (THE GUARD, tests/row-matrix.test.mjs; guide §18b141); a new statement gets a request that reaches it (tests/gates/reach/, §0.440).
- A read the server decides on, or whose value is stored, throws when it fails — never its default, an empty list
  or "no row" (§0.292; the one exception is Jeff's: an alert not known to have gone goes again, §0.293): `resolveCaller` throws (nulls are a member with no row here); `getCallerName` is a label —
  a maker's name, none on a failure — nothing decides on; a read after a landed write keeps its own catch; a job over many orgs settles each, the run a 500 — the quote
  reminders and the report deliveries since §0.309, the digest since §0.310 (it records what it sent — digest_sends — so
  Netlify's retry of a 500 sends again only what is not on the record), and the alert job's scans since §0.311 — each failed
  read said, the renewal scan by org (its ledger the record, save rule 6's resend; OPEN_ITEMS §4.5)
  (THE GUARD, tests/failed-reads.test.mjs; guide §18b138).
- A list that was not read is never a list of none (§0.294): the app's eleven lists (the team and the SPIFF
  claims since §0.295) load through `readList`
  (src/utils/listLoads.js), a tab is drawn once the lists it draws from were read (`TAB_LISTS`), a record's window once
  `RECORD_LISTS` were — one asked for before waits — and the banner stands until they are; ask `areRead` /
  `unreadWords`, never a length; the org's settings and the caller's profile are tracked too (§0.296, `ORG_LOADS`): one
  gate over every tab, and the waits of the windows that wait, until both were read — none drawn or saved from the defaults; a first sign-in (`joined`) reads everything again, and a caller with no row is never
  cached (THE GUARD, tests/list-loads.test.mjs, tests/first-sign-in.test.mjs; guide §18b139). One claim for a deal
  and a SPIFF is the server's (§0.295; 409 `claimed`, tests/integration/spiff-double.itest.mjs).
- No Python on this machine; no `sed`. Multi-line edits: Node script with
  asserted occurrence counts, dry-run default, `--apply` flag, write once,
  re-read FROM DISK to verify. `App.jsx` is CRLF until it is next
  checked out — preserve it; code is checked out with LF since §0.448 (`.gitattributes`).
- `npm run build` requires `VITE_CLERK_PUBLISHABLE_KEY` exported.
- DB env var is `NETLIFY_DATABASE_URL`; integration tests use
  `DATABASE_URL_TEST`.
- Stale local build: stop `netlify dev`, `rm -rf node_modules/.vite dist`,
  restart, hard-refresh — suspect this before diagnosing code. The gate
  chain's own `npm run build` writes `dist/` and re-arms this every run:
  `rm -rf dist` after any local gate build, before any browser pass.
- Stale local FUNCTION: `netlify dev` also caches compiled functions under
  `.netlify/functions-serve`. A 500 from one endpoint with "module is not
  defined in ES module scope" in the server log is that cache serving a
  stale CommonJS copy, not the code — stop the server,
  `rm -rf .netlify/functions-serve`, restart (state §0.79).
- Dev: `accelerep.netlify.app` (branch `dev`, Clerk `pk_test_`). Prod:
  `salespipelinetracker.com` (branch `master`). No `main` branch.
- Integration suites that seed `users` use their own org namespace prefix
  (e.g. `itest_leads_A/B`) to avoid cross-suite collisions.

## The living docs

- `docs/ACCELEREP_CODING_GUIDE.md` — rules and their origins
- `docs/ACCELEREP_CURRENT_STATE.md` — what exists and why
- `docs/SESSION_HANDOFF.md` (synced copy at repo root) — last session's
  observed state; written last, read first
