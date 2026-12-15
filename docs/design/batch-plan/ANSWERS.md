# The batch plan's questions — Jeff's answers (14 Dec 2026)

To the 17 questions of the batch plan (docs/design/batch-plan/PLAN.md; sent as AcceleRep-Batch-Plan.docx, Part 1), asked 14 Dec — everything the rep-deals batches B7–B13 still needed from Jeff, and the harness and prod-ship questions ahead of them. **Jeff, 14 Dec: "I will take all the recomendations for the 17 questions"** — the recommended option on every question.

## Q1 — for Prod ship 1: 7.6 (QUEUED §1 item 7)

**Before every prod ship the full harness runs on the tree that ships (CLAUDE.md). 8992b24 (the 7.6 security work, on dev since 10 Dec) has had no full run of its own: it is 27a0dd6, which had the full run of 8 Dec (9,067/9,067), plus §0.340-§0.348 and a harness fix, and scoped runs graded that difference (9,954/9,955 over 27a0dd6, its one survivor fixed in 8992b24; 162/162 over 54151b9). Run the full harness on 8992b24 before it ships, or grant a one-time exception?**

Chosen: **Run it: a full run on 8992b24 (about 8.5 h, in the harness copy, in the background while B7 is built), then ship**

Not chosen: "One-time exception: the 8 Dec full run plus the two scoped runs stand for 8992b24".

Why (as asked): The rule exists because a scoped run reads only the tests it thinks are likely, and its static read misses suites that build paths at run time (OPEN_ITEMS §6). The run costs no working time: it runs in the copy while the next batch is built. The doc line "the full run stands for the prod ship (on Jeff's word)" (OPEN_ITEMS:5077) was copied forward from the 2 Dec ship, where it meant the ship waits for your go; it records no waiver. D0 corrects it either way.

Decides: `1.7.6/prod-ship`, `2.2/full-harness-before-ship`, `4.8/prod-alerts-check`.

## Q2 — for Prod ship 1: 7.6 (QUEUED §1 item 7)

**Which tree ships first? 8992b24 (§0.334-§0.348, the 7.6 security work including the outbound address check) has been on dev since 10 Dec and passed the rep path as Karen 12 Dec; it is not on prod. B1-B6, §0.352/§0.353 are committed locally, not pushed, and B4-B6 are not yet checked in a browser.**

Chosen: **(a) Ship 8992b24 alone now: the real TLS post and the QA backup hand-run, then ship (after the full run on 8992b24, unless excepted above); B1-B6 go to dev after the B4-B6 sitting and scoped run 1, and to prod with B7-B13 in prod ship 2**

Not chosen: "(b) Hold 7.6: the B4-B6 sitting, the harness hang check, a scoped run (--base 8992b24) and the dev push, a dev rep-path check as Karen, then a fresh full run on that tree (~8.5 h or more) and ship 7.6 with B1-B6 together".

Why (as asked): (a) gets the 7.6 security work (the outbound address check, §0.345-§0.347) to prod now and ships only code that passed on dev. It costs one full run on 8992b24, unless you grant the exception in the question above; B1-B6 then reach prod with B7-B13, under the full run that ship needs anyway. (b) holds the security work off prod until the B4-B6 sitting, a scoped run of about 7-8 h and a fresh full run on the larger tree are all done.

Decides: `1.7.6/prod-ship`.

## Q3 — for Harness hang check before any full run

**The harness runs each mutant with no time limit (scripts/_likely.mjs runSuites, execFileSync with no timeout), so a test that hangs under a mutant stalls the whole run and leaves its mutant on disk. Add a per-mutant timeout before the next full run, together with the check of the older suites for a bare await a mutant can leave unresolved (OPEN_ITEMS:5797)? No full run has stalled so far: 15-16 Nov (6,104) and 8 Dec (9,067) both reached exit 0.**

Chosen: **Yes: a per-mutant timeout plus the bare-await check of the older suites**

Not chosen: "Only the bare-await check, no timeout"; "Neither for now".

Why (as asked): Two runs reached the end, but one hang stalled a builder's proof for about 10 minutes (OPEN_ITEMS:5797) and tests/outbound.test.mjs hung under a mutant (§0.345 (e)); a stalled full run costs 8.5 h. The check finds today's bare awaits; the timeout covers the next one. Its second half (re-point the two stale setError mutants) stays with 'Harness scripts and test guards'. Built so: the timeout ends the whole test process tree (taskkill /T on Windows; node --test runs each file in its own process), restores the mutant only after that, and is read apart from a test failure (runSuites today counts every error as caught). The bare-await check covers awaits a mutant can leave pending while a live handle keeps the process up.

Decides: `6/harness-per-mutant-timeout`, `6/older-suites-bare-await`, `4.4/harness-mutant-timeout`.

## Q4 — for Harness hang check before any full run

**If a timeout is added: how is a mutant that times out graded? Two recorded recommendations disagree. OPEN_ITEMS §6 (:5496-5502) says 'a hang counted as caught but said'; 'Left by §0.345' (e) (:3304) says it 'reads HUNG, never CAUGHT'.**

Chosen: **HUNG: its own outcome, never counted caught; the run exits non-zero and names each, the mutant restored (§0.345 (e))**

Not chosen: "Caught but said: counted caught, listed apart in the summary, the mutant restored (§6 entry)".

Why (as asked): A hang is a test that never answered, not a test that failed, so counting it caught can raise the prod full run's caught count without any assertion catching the mutant. A non-zero exit makes each one looked at and fixed in its own commit (as outbound.test.mjs was, with every awaited post bounded). The §0.345 entry is the later of the two.

Decides: `6/harness-per-mutant-timeout`, `4.4/harness-mutant-timeout`.

## Q5 — for Sales Manager saves, forecast and coaching notes

**On a Manager's quota board a rep on two territory lists shows as two identical rows, because a Manager gets no territory headers (asked 13 Dec, not answered: state §0.351 Left; 1.8/manager-quota-two-territories).**

Chosen: **Headers for Managers too, the rep under each territory**

Not chosen: "Show the rep once, no headers"; "Leave as built".

Why (as asked): Critic 27. Admins already see the headers; the rule 'a rep on two lists under each' (§0.351) then reads the same for every role. No rep is on two lists in any org today (state §0.351), so this decides what a future second list looks like, not anything on screen now. The two rows read the same only when the rep has a team; without one, each row names its territory.

Decides: `1.8/manager-quota-two-territories`.

## Q6 — for B10 Activity History by id

**Activity History's 'Email to owner' (ReportsTab.jsx:6302) needs the deal owner's address, but only Admins and Managers receive members' emails (users.mjs ADMIN_ROLES :35, the full roster at :565); Dispatchers, Sales Reps and Read-only get a directory row with no email (DIRECTORY_FIELDS :561-563 - a Dispatcher's adds role, team and territory). Give the directory members' emails, or hide the button for those roles?**

Chosen: **Hide 'Email to owner' where the directory carries no email, saying why**

Not chosen: "Add email to every reader's directory row".

Why (as asked): For a Sales Rep, Opportunity history lists only their own deals (B10), so the owner is themselves and hiding the button costs nothing; a Dispatcher never had an address to send to. Adding emails widens what every role is shown (a tests/gates/rows.mjs change for the directory GET).

Decides: `new/email-to-owner-no-address`.

## Q7 — for Members server: users.mjs saves, emails and Clerk sync

**An Admin's or Manager's save of another member can set their mobile, switch their SMS on and write their email signature (users.mjs sanitize; 'Found by §0.336's map', left as intended). The '+ New Rep' window (UserModal.jsx:146 Mobile, :250-300 the SMS phone, master switch and alert types; no signature field) is a create of another member too. Keep that, or keep the stored values on another member's save - and does a create still set them?**

Chosen: **A create may still set the mobile and the SMS switch (UserModal unchanged); every later save of another member keeps the stored mobile, SMS settings and signature; only the member (?me) changes them**

Not chosen: "Only the member (?me) ever writes them: the create drops them too (UserModal loses its Mobile field and the SMS block)"; "Leave as is".

Why (as asked): Switching on someone's texts and writing their signature are theirs to choose, as the pins rule already does (only their own save writes them). A create is the Admin setting the member up before they can sign in, so keeping it costs nothing and UserModal does not change. Texts go to the mobile, else the phone (digest, mention texts, pipeline alerts), and the profile page lets an Admin or Manager edit another member's phone as an office field, so where a member has no mobile an Admin's phone edit still moves their texts; the recommended answer keeps the phone an office field. Today the exposure is the API only: no screen writes another member's SMS switch or signature after the create.

Decides: `new/other-member-mobile-sms-signature`.

## Q8 — for B7 Reports gate and slicer by member id

**For a Sales Rep, which rows do Reports' lists hold - the tab's gate over deals, activities, leads and tasks (B7) and Activity History's Account and Contact pickers (B10)? The server hands a rep their own records and also unassigned ones: every unassigned account, contact and activity, unassigned leads while 'unassigned leads visible to reps' is on (on when unset), unassigned deals while 'unassigned deals visible to reps' is on (off when unset).**

Chosen: **Their own records by id only, in the gate and both pickers (DESIGN.md B7 and B10 as written; one rule)**

Not chosen: "The gate their own by id (the figures, Q1 A); the two pickers everything the server granted (OPEN_ITEMS:3866's recommendation)"; "Everything the server granted, in the gate and the pickers".

Why (as asked): Today the gate already keeps only rows bearing the rep's name, so unassigned rows are left out now; the first answer is that rule by id, and it is what Q2 A's plain totals (pipeline, won revenue) then add up. The server also hands a rep every unassigned task, which the gate drops too. A picker that offers an unassigned account whose deals and activities the gate drops would open an empty history, which is why the pickers follow the gate. DESIGN.md B10 cites both readings; this settles it. It also decides §0.71's leads half (unassigned leads leave a rep's Reports), left as your call.

Decides: `1.8/B7`, `1.8/B10`.

## Q9 — for B7 Reports gate and slicer by member id

**report-builder-accounts-slice: when a Rep, Team or Territory slice is picked (and for a Manager's narrowed Reports), which accounts does the builder's Accounts source hold? Its money columns (won revenue, pipeline) come from the sliced deals (reportQuery.js:294-325).**

Chosen: **Both: accounts the picked rep owns by id, and every account holding a sliced deal**

Not chosen: "By the slice's deals: every account holding a sliced deal, so the Accounts report's money matches the Pipeline report's"; "By owner id (isOwnedBy, as Accounts' Owner filter since B6): a picked rep's deal on another member's account leaves the Accounts report, while the Pipeline and Activity reports still count it"; "No narrowing for accounts (today)".

Why (as asked): The money columns are already the sliced deals'. "By the slice's deals" alone drops an account the rep owns with no deal in the slice, so "# of accounts" becomes "accounts holding a sliced deal"; "by owner" alone drops real revenue whenever a rep sells on another member's account. Both keeps the rep's own book and their revenue. A Sales Rep's own Accounts source follows the rep-rows answer above. The builder's note says whichever rule you choose.

Decides: `4.2/report-builder-accounts-slice`, `4.2/report-builder-slice-note`.

## Q10 — for B9 Saved-report templates and saved-report saves

**The saved-report competitor table (ReportsTab.jsx:3662-3673) reads a deal's competitor, which no deal stores, and falls back to parsing "Lost to X" out of a lost deal's reason, so it lists losses only; its wins and win rate are always empty. Meanwhile the deal window has a Competitors box (OpportunityModal.jsx:2117-2150) whose picks the deals server silently drops (no competitors key in opportunities.mjs, no column). What should happen?**

Chosen: **Keep the parsed losses, drop the empty wins and rate columns, and take out the Competitors box that saves nothing (no schema change)**

Not chosen: "Add a nullable deals.competitors list (TEST database, then main on your go), saved from the existing box, so the table counts wins too"; "Take the table and the box out".

Why (as asked): Today a rep's Competitors picks are lost on save, which is a bug whatever is chosen. Saving them is a feature with a schema step on the shared database, better weighed with the optional features; until then the box should not pretend. The table also crashes on a parsed name of 40 characters or more (fixed in B9 either way).

Decides: `4.2/deal-competitor`, `new/competitor-table-long-name-crash`.

## Q11 — for B8 Reports Performance by id

**Which day puts a deal in a Reports period? Today Reports dates every deal by its forecast close date, else its created date (ReportsTab.jsx:271, :300; the builder reportQuery.js:282), so a deal won in March but forecast for April counts in April. Sales Manager, Home's quota card and the Monday digest count a quarter's wins by the day the deal closed (quarterAttainment over closeDayOf: its won or lost date, else the day its stage last changed, else its forecast date).**

Chosen: **A closed deal by the day it closed (closeDayOf); an open deal by its forecast close date, else its created date**

Not chosen: "Keep the forecast date for every deal (Reports differs from Sales Manager)".

Why (as asked): Q8 A's consequence is 'one rep has one attainment on every screen'; that holds only if Reports puts a win in the same quarter Sales Manager and the digest do. An open deal has no close day, so its forecast date stays the sensible period.

Decides: `new/reports-won-deal-dating`.

## Q12 — for B7 Reports gate and slicer by member id

**deactivated-rep-counts: does a deactivated member count as a rep in Reports' rhythm grid and Coaching flag (reportScope.js repsInScopeOf, rewritten in B7) and in the Distribute Leads rail, whose Auto-assign hands them leads (Leads batch, new/distribute-rail-deactivated-reps)?**

Chosen: **One rule for both: active members in a rep role (repsInScopeOf's rule), so the rail's Auto-assign hands leads to neither a deactivated member nor an Admin, Manager, Dispatcher or Technician**

Not chosen: "Active members only, roles as each screen has them today"; "Keep counting deactivated members".

Why (as asked): The rail's reps are every member but Read-only (LeadsTab.jsx:1168-1172), so Auto-assign can hand leads to a deactivated member, an Admin or a Technician; Reports' rhythm grid already leaves out non-rep roles. One rule makes both the same.

Decides: `4.8/deactivated-rep-counts`, `new/distribute-rail-deactivated-reps`.

## Q13 — for B9 Saved-report templates and saved-report saves

**report-saved-state-shared: the shared '✓ Saved' / 'Saving…' shows beside another screen's Save. Tag each with its place?**

Chosen: **Yes: the same place tag on both**

Not chosen: "Leave it".

Why (as asked): Recommended in the item, 'if Jeff wants it'.

Decides: `4.2/report-saved-state-shared`.

## Q14 — for B11 Report engine owner dimensions and deliveries

**What does a scheduled or Send-now report email show, by the report owner's role? Today report-deliveries.mjs reads the whole org for an Admin or Manager (canSeeAll) and only the rows a Sales Rep owns by id for a rep, while the Reports tab narrows a Manager to their team and a rep to their own records (B7), and a rep's GETs also hand them unassigned rows per the org's switches. (Every pipeline is already settled: §0.328, 'Every pipeline'.)**

Chosen: **The email shows what the owner's Reports tab shows: Admin and Dispatcher the whole org; a Manager their team and themselves; a Sales Rep or Read-only member by the rep-rows answer above; a Technician none (refused) - one rule in src/utils/reportScope.js that the tab and report-deliveries.mjs both call**

Not chosen: "The email shows what the owner's GETs grant: Admin, Manager and Dispatcher the whole org; a rep their own plus unassigned rows per the org's switches (crmReadScope, dealVisibleTo, the leads switch) - one helper the GETs and the job share"; "Keep the job's own read as it is".

Why (as asked): report-deliveries.mjs:96-97 says 'the table sent is the picture the builder showed', and the builder previews over the tab's scope. The first answer makes that true and also settles 4.4/emailed-report-scope (a Manager's email over the whole org while their screen shows their team). The second keeps a Manager's email whole-org, so it would differ from the tab. Any member may own and schedule a report, so the rule names every role.

Decides: `4.5/rep-emailed-report-scope`, `4.4/emailed-report-scope`.

## Q15 — for B12d The task assignee picker and the task rail

**Should a Sales Rep see and complete their teammates' tasks? Today a rep's Tasks list holds only their own tasks and unassigned ones (tasks.mjs:102), and a save of a task someone else now owns is refused (tasks.mjs:147-153) and said in a notice on the Tasks tab. A rep meets a teammate's task only through a stale copy (one a teammate took after the page loaded).**

Chosen: **No: keep it as it is - a rep's own and unassigned tasks; a Manager or Admin hands a task on with the Assigned-to picker (B12d)**

Not chosen: "Yes: widen the tasks read so a rep sees teammates' tasks, and let them complete one (owner and other fields unchanged)".

Why (as asked): Yes would change what a rep is shown (a tests/gates/rows.mjs change) and add a second path through tasks.mjs's owner gate. No keeps the one owner rule every write follows (§0.275).

Decides: `2.4/call-assignee-complete-teammate-task`.

## Q16 — for B12c The deal window's Sales Rep picker by id

**Which members do the owner pickers offer (2.4/call-who-may-own-deal, 4.6/owner-pickers-role-rules: ten pickers use three role rules today, so a Technician or Dispatcher can be picked to own a deal)? The server already accepts any active member of the org (Q12 A). If you say nothing, B12c-B12f are built as DESIGN.md says: the deal window's Sales Rep and the contact owner pickers on Pipeline's rule (repChoices, as you chose for B5, 'Owners of deals': every active Sales Rep plus every member who already owns a deal the role sees) plus the viewer themselves (as Accounts' Owner box, 'Pipeline's rule + you'); a Sales Rep themselves only; a task's Assigned to every active member, Admins and Managers included (memberChoices, as the task list offers today).**

Chosen: **As designed: deal, contact, lead and account owner pickers on Pipeline's rule plus the viewer (so an Admin or Manager is offered when they already own a deal, or as themselves); a rep themselves only; a task's Assigned to every active member; a member already holding a record and off the list drawn as held (§0.320)**

Not chosen: "Sales Reps, Managers and Admins on every owner picker; a Dispatcher or Technician already holding a record drawn as held"; "Every active member on every picker, as the server accepts".

Why (as asked): It is the rule B5 and B6 already ship (repChoices, ownerChoicesOf), so every screen offers the same people, and it answers 'may an Admin own a deal?' as UKG works today (its Admin-owned deals stay pickable). Asked now so B12c-B12f build each picker once; the other pickers follow in follow-ups A4. Note: DESIGN.md's B12c and B12e name repChoices, which leaves the viewer out; adding the viewer is the Accounts box's rule (ownerChoicesOf), beyond DESIGN. Each picker counts the owners of its own records (the deal picker deals, the contact picker contacts, the lead picker leads). No account owner picker exists yet; it is built in follow-ups A2.

Decides: `2.4/call-who-may-own-deal`, `4.6/owner-pickers-role-rules`.

## Q17 — for B12d The task assignee picker and the task rail

**May a Sales Rep assign a task to a teammate? Today they can, on a create and on an edit of their own task (tasks.mjs:153-176), and DESIGN.md B12d keeps that (every active member in the Assigned-to picker). Q13 A settled the same question for deals the other way: a rep names only themselves, and asks a manager to hand a deal on.**

Chosen: **Yes, as today and as DESIGN.md B12d: any active member (the task then leaves the rep's list)**

Not chosen: "As deals (Q13 A): a rep names only themselves; handing a task on is a Manager's or Admin's".

Why (as asked): Handing a teammate a follow-up is everyday task use and changes no money figure, unlike a deal's owner; the server already checks the assignee is an active member of the org (Q12 A).

Decides: `1.8/B12d`.

