# OPEN_ITEMS.md — the one list of what is still to do

Every open item in AcceleRep lives here and nowhere else: bugs found and not
fixed, decisions waiting on Jeff, planned features, checks owed. Started
7 Oct 2026 (Jeff: "can you make one central master open items/to-do list. It
is not smart to try and manage multiple lists across multiple conversations").
CLAUDE.md's session start names this file; guide §22 holds its rules.

**How it works**

1. **Added when found.** A batch's "found, not changed" items are written here
   in the batch's own commit. The state doc's entry may name them, but this
   file is the list.
2. **Removed when done**, in the commit that closes the item. The state doc's
   batch entry records the work. This file holds only what is open.
3. **Each item says** what it is, what it waits on, the recommendation where
   one is recorded, and where it came from. **§** means
   `docs/ACCELEREP_CURRENT_STATE.md`. The date is when the item was recorded,
   or "re-read" when it was last checked against the code.
4. **"As recorded"** means not re-read since it was written. Read the code
   before acting on it (guide §22: verify the repo, not the doc).
5. **State §9 ("On the Horizon") is frozen history** as of 7 Oct 2026. This
   list was built from §9 and the handoff's §5. Items found already closed
   while building it are named in §9's freeze note.

**Sections:** 1. Next up · 2. Waiting on Jeff · 3. Plans · 4. Found, not
fixed · 5. Design questions · 6. Tooling and housekeeping

---

## 1. Next up — Claude's recommended order (Jeff sets it)

**The order of every open item is docs/design/batch-plan/PLAN.md** (Jeff, 14 Dec: "please arrange all the open fixes into batches that can most efficently be resolved"; then, of its 17 questions, "I will take all the recomendations" — docs/design/batch-plan/ANSWERS.md). This file stays the one list of what is open: a batch removes its items here in its own commit; the plan only orders them, in batches that share files or a rule, and a change to the order is made in the plan. Its push and ship points: the harness hang check first; prod ship 1, 8992b24 alone (item 7 below), after a full run on it; the B4, B5 and B6 browser checks; scoped run 1 (`node scripts/mutate-scope.mjs --base 8992b24`, over B1-B6, §0.352/§0.353, D0 and the harness hang check — "Baseline: green." then exit 0) and dev push 1, then the rep path on dev as Karen (role User); B7-B11, their browser sitting as Jeff and as Karen, a scoped run and dev push 2; B12a-B13, their sitting, a scoped run and dev push 3; prod ship 2, the rep-deals rule (B1-B13), after a full run on the pushed tree (exit 0) and the rep path on dev as Karen; then a scoped run and a dev push after each group — 4 after the Leads tab (the rep-deals follow-ups, the figures, Sales Manager's saves, the deal window and the Leads tab, with a Karen check), 5 after Typed lists (deals and pipeline, then the CRM core: accounts, merges, documents, tasks), 6 the app shell, members and settings, 7 the server hardening and integrations, then prod ship 3 (a full run first); 8 quotes and Dispatch, 9 tooling and housekeeping, then prod ship 4 (a full run first). After prod ship 3, once both sites run the code that answers each violation in words, each step on Jeff's go and by his hand (PLAN.md step 95): the additive unique indexes (one login one technician; jobs, invoices and documents; the pending lead request; the backup audit index; and, decided 15 Dec, one member of a name per org: batch-plan ANSWERS-2.md Q62 A) applied to the shared Neon main, each after a read-only duplicate count (naming its host) shows zero; then `document_links_unique_idx` dropped, once pg_indexes shows the org_id index.

2\. **AI scoring 2C's alert — SEEN on prod, read 15 Dec** (recommendation_log, SELECT only: "Win chance 4% (Critical, was At Risk)" and "Win chance 3% (Critical, was At Risk)", five rows between 26 Nov and 12 Dec; what is left here is batch 3's comparisons, last line) (state §0.258, as recorded; kept 14 Dec when the rest of this item — AI scoring batch 1, the close-date history column, batches 2A-2C and batch 3's first part, shipped 16 and 18 Nov — left this list). 2C's browser check passed as Karen 17 Nov, but not the alert itself: "Win chance fell to Critical" fires only in prod's hourly pass (`JOBS_ENABLED`), and §0.258 says prod's log rows show it after the ship. No record since the forty-seventh ship (18 Nov) says one was read. To do: read prod's rows for one (SELECT only), with the alert job's check owed after prod ship 1 (§4.8, "Owed after the prod ship"); if none has fired, say so. Batch 3's comparisons wait on an org's 10th won deal with a history (§3.1).
7\. **The review leftovers, to production** (Jeff, 6 Dec: "que all of these and lets do them in order" — of the four offered after §0.333's push; items 5 and 6 queued after batch 4, 7 Dec). Items 1-5 and item 6's four batches are built (§0.334-§0.348, each removed from this list as done; their records are the state doc's), all on 8992b24 — pushed to dev 10 Dec (`32c6197..8992b24`, Tests GREEN), the rep path PASSED there as Karen 12 Dec, not on prod. What each left is filed in §4.4 ("Left by §0.334" to "Left by §0.348", "Found by §0.336's map", "Found by §0.337's map"). What stays here is the ship (re-read 14 Dec):
   6. **One check for an outbound destination** — "Found by §0.336's map" (a)-(d) (Jeff, 7 Dec: queued after batch 4). **In four batches** (Jeff, 9 Dec: "Check where it connects", "Error, say the status", "Admin-only when named", "4 s, pause after 10", then "Fix it, own batch", "One per rule", "Hide it from Managers", "443 or 1024–65535" — each Recommended): ~~**A — the rule, the one sender, the audit stream on it**~~ — **DONE in §0.345 (BUILT 9 Dec; guide §18b175)**: one rule for the address (src/utils/outboundUrl.js — https, no user name or password, port 443 or 1024-65535, a public host, an IPv4 inside an IPv6 literal judged as that IPv4: (c) closed), asked at a save on an address named anew and again before every send; one sender (netlify/functions/_outbound.mjs) that resolves the name itself and dials only addresses it checked, follows no redirect ((d) closed for the stream), 4 s in all, its ending in fixed words; the audit stream posts through it; what it left: "Left by §0.345". ~~**B — a rule's webhook**~~ — **DONE in §0.346 (BUILT 9 Dec; guide §18b176)**: posted through the one sender ((a) closed, (d) closed for a rule); a run Error on any ending but an answer of 200-299, said in fixed words with its status; an address named anew saved by an Admin alone (403); one webhook a rule; a Manager reads the address as `https://host/…`, a save sending it back unchanged keeps it; an old run line read in fixed words; what it left: "Left by §0.346". ~~**C — the subscriptions**~~ — **DONE in §0.347 (BUILT 9 Dec; guide §18b177)**: posted through the one sender ((b) closed, (d) closed for the subscriptions); each post's ending recorded in one statement held to the address it was sent to, its failures counted in SQL, 10 counted in a row pausing it with its reason shown (one `webhook.paused` audit row), an Admin's resume clearing the count only on a paused row, a new address starting fresh; every save one rule's (a 400 in words, never a 500); one status read by the screen and the Settings card; "Send test event" removed; three nullable columns (db/apply-webhook-failures.mjs — applied to the test database, and to the app database by Jeff 9 Dec); what it left: "Left by §0.347". ~~**D — the hourly alert job's run deadline and time share per org**~~ — **DONE in §0.348 (BUILT 9 Dec; guide §18b178)**: the run moved to a background function under a lease, its time counted from the signed tick; each org gets its own share of what is left, fewest items first, its first alert always able to start while the floor is left; every alert planned and priced before any send, every send bounded and read by how it ended (a text or a manager's copy that may have gone counted, never resent); the perishable first; the rules spend only the org's share; an org out of time or not started counted and said, a 500; four passes an hour (Jeff, on its review: "Tick every 15 min"); what it left: "Left by §0.348". **Item 7.6 done: all four batches built; pushed to dev 10 Dec (`32c6197..8992b24`, Tests GREEN), the rep path PASSED on dev as Karen 12 Dec; NOT shipped.**
   **Decided 14 Dec** (Jeff: all recommended; batch-plan ANSWERS.md Q1, Q2): 8992b24 ships alone, first (prod ship 1) — a full harness run on 8992b24 itself first (about 8.5 h, in the harness copy, in the background while B7 is built; the 8 Dec full run and the two scoped runs do not stand for it), then the real post from the deployed dev site to a receiver Jeff controls and the backup job hand-run over Accelerep QA, then the ship; B1-B6 go to dev after the B4-B6 browser checks and scoped run 1, and to prod with B7-B13 in prod ship 2. **The full run on 8992b24 came back GREEN 15 Dec** (Jeff, 14 Dec: "yes, set up the 8992b24 full run"): in a copy outside the repo — 8992b24's stored bytes with 93593fb's harness (scripts/_bounded.mjs, _likely.mjs, _mutant.mjs and mutate-scope.mjs, and its three harness tests; scripts/mutate-import.mjs built for the run — 8992b24's, with 93593fb's runner and its `_likely` import, the list below); its list 8992b24's 10,012 entries on its own files and 93593fb's 60 on the harness files (33 as 8992b24 had them, 5 repointed, 22 new), 8992b24's 253 suites; check-fnscope's git test given the repo's objects read-only (`GIT_DIR`, a bare repo with alternates) — "Baseline: green.", each of the 253 suites green alone, 10,072/10,072 caught (7,522 by the fast likely tests, 2,477 by the slow, 73 by the rest of SUITES), none HUNG, exit 0, 22:32 14 Dec to 06:11 15 Dec (7 h 38 min); the machine not restarted; the copy afterwards byte for byte 8992b24, the seven harness files and the built list; the 400 entries graded around midnight graded again by hand, each caught (a test reading today twice could have failed on the one at 00:00); and the one later entry on a file unchanged since 8992b24 (§0.350's "quarterAttainment names no year", src/utils/pipelineReport.js) graded against it by hand, caught. Its log: C:/Users/jeffr/harness-logs/full-8992b24-2026-12-14.log (outside the repo). The real post and the backup hand-run done 15 Dec, then: **SHIPPED 15 Dec — prod ship 1, the forty-ninth ship** (Jeff: "ship prod 1"): `3b04814..8992b24` pushed to master 23:13:40 UTC, §0.320-§0.348; published 23:14:41 UTC (deploy 6b21c9a954ad10aac9ba3df4, 126 functions, nine schedules); salespipelinetracker.com serves `index-CXVuAJQj.js`; Tests on master GREEN; signed out, its data endpoints answer 401; the first passes read in the database, SELECT only, at 23:15 and again at 23:30 UTC: pipeline-alerts, backup-runs and export-schedule-runs each `ok`, no error, each lease given back; the backup job took a stored snapshot of the five orgs due (UKG's 2,394 records; QA had its own of the day), then none due; retention deleted 30 backup rows past 30 days (13 UKG's, 17 org_3DwnytSaSksLGtYjMgAnzt0Ql5r's — all of May and June, none with a stored file); nothing mailed or texted. Nothing newer rode it: §0.349-§0.358 are not on prod. Jeff's looks on prod the same evening: Workspace Health names no scheduled job among its checks not passing (MFA fully enrolled, Team members assigned, Quote branding configured — that workspace's own setup), and "all good on ineos and arkema" (§2.2).
8\. **One rule for which records are a member's — the rep-deals rule** ("Left by §0.328" (c), Medium; Jeff, 13 Dec: "Rep-deals rule"). **Mapped 13 Dec** (docs/design/rep-deals/MAP.md — five finders, a completeness critic, two skeptics on each finder's findings: 159 sites, every one upheld by both; a census of the app database, SELECT only): about 60 sites decide by a stored display name where the client already holds every record's owner id; a rename moves no record; "unassigned" means five things; no deal has an `assigned_to` column. **Designed 13 Dec** (docs/design/rep-deals/DESIGN.md — four part-designers, a merge, three critics, two skeptics: 42 findings, 41 upheld by both, 1 split, all folded in): one module (`src/utils/recordOwner.js`) by owner id, THE GUARD first with no behaviour change, then Home, Sales Manager, the Viewing slice, Pipeline, Accounts and the Mine lists, Reports, the writes by id, SPIFF claims (DESIGN.md's B14, a Manager's narrowing by id, is not built — rep-deals ANSWERS.md Q11 A: the code left; who a Manager manages is filed in "Left by §0.349" below). Read on the app database 13 Dec (SELECT only): UKG's 20 deals all owned, every Sales Rep its owner's current name; **UKG's 238 contacts are owned by a removed member's id ("Mike Brown", no row in any org)** — no write without Jeff naming the owner; no member holds `managedReps`; 34 deals carry an implementation cost, all in one demo org. **Answered 13 Dec** (docs/design/rep-deals/ANSWERS.md — Jeff: "All Recommended (Recommended)", option A on all 15). **B1 built 13 Dec** (§0.349, guide §18b179: `src/utils/recordOwner.js` and THE GUARD, tests/record-owner.test.mjs — 140 entries holding 182 sites held, each with the batch that removes it; no behaviour change; harness deferred; not pushed). **B2 built 13 Dec** (§0.350: Home is the member's own — every figure by owner id from every loaded record, never the Viewing slice; the plate theirs and the open pool; the quota card `quarterAttainment`, its words the percent as it is; the feed by id; the History tab's log takes the stored row; its review (four reviewers, a verifier on each one's findings: 13 findings, 6 upheld — the docs, found by four reviewers, and one harness gap — each fixed; the 7 refuted acted on too); the R reads recorded in §0.350; harness deferred; not pushed). **B2's browser check PASSED 13 Dec** on localhost (Jeff as Admin and Karen, Accelerep QA — every Home figure as the rule says; state §0.350). Seen there, not B2's: with the Viewing slice on Karen, the Pipeline board read 0 open deals while she owns 9 — not read then; since B4 (§0.354) the slice narrows the board by the rep's app id, to be seen in B4's browser check. **B3 built 13 Dec** (§0.351: Sales Manager reads the rule — each rep's figures their own records by owner id in the org, the viewer by id, a Manager's team by team id, a territory's reps its list else the profile's name, every territory label that rule, Stuck Deals the reps' own; the Monday team digest's team one rule with the tab's; its two reviews (four reviewers, then two on the fixes, a verifier on each one's findings: 12 findings, 10 upheld — three put to Jeff, the rest fixed; then 4, 2 upheld, both fixed); harness deferred; not pushed). **B3's browser check PASSED as Jeff (Admin) 14 Dec** on localhost (Accelerep QA — Team, Forecast, Today and Administration as QA's records say by owner id; state §0.351); **the Manager view** (a Manager's team, no territory headers — DESIGN.md B3) skipped (Jeff, 14 Dec: "skip bob") — not checked in a browser; held by tests/record-owner.test.mjs MR4's two rendered Manager cases (Sales Manager and Administration for a Manager). **§0.352 built 14 Dec** (seen in that check: Sales Manager's Stuck Deals tile and its card's header counted the card's cut list — 12 stuck read 8 — now every stuck deal, the card the 8 longest; six gates green; build green (dist removed after); unit 3,763/3,763; test:int 1,059/1,059; the stale check 10,138 entries, 0 stale, 0 not unique; its own entries graded by hand in the copy after a green baseline, 9/9 caught; its review and a sweep of the class (two reviewers, a verifier on each one's findings: 5 findings, 5 upheld — 2 on the change, both fixed; 3 elsewhere, not changed, filed in OPEN_ITEMS §4.8); harness deferred; its browser check PASSED 14 Dec on localhost as Jeff — the tile 12, $249K; not pushed). **§0.353 built 14 Dec** (the sweep's three and the review's — every figure off the whole list, OPEN_ITEMS §4.8; six gates green; build green (dist removed after); unit 3,774/3,774; test:int 1,059/1,059; the stale check 10,206 entries, 0 stale, 0 not unique; its own entries graded by hand in the copy after a green baseline, 68/68 caught; the first round (6 agents) found 11, all upheld — the guard rewritten to an allow-list, the delivery's count, the three bar scales; Backups' 500-row list and the deactivated reps filed; the second round (4 agents) found 9, 8 upheld and 1 refuted (a HELD reason citing the OPEN_ITEMS entry these docs add) — the builder's footer, the three panels of shares, the delivery's words, the engine's doc comment and four gaps in the guard, fixed in the batch (a cut handed back by a helper left, named in guide §18b180 rule 5); the second round's fixes are held by their tests and mutants, not put to a third review; harness deferred; its browser check PASSED 14 Dec on localhost (Jeff's Chrome, Accelerep QA, as Jeff RussellAdmin); not pushed). **B4 built 14 Dec** (§0.354: the Viewing slice by the rep's app id, narrowing the Pipeline board, the Tasks tab and the phone's Tasks badge alone — the rep's own records by id whatever Mine or All says — each with its banner and the rep's current name; App narrows no list by it, so Home, Reports and Quick log never read it; under a slice the Tasks calendar shows none of the viewer's own meetings and says so (Jeff: "Hide mine, say so"), the badge follows the slice ("Follow the slice"); the six gates and the build OK; unit 3,781/3,781; test:int 1,059/1,059; the stale check 10,240 entries, none stale or matching twice; its 34 new entries and every older one it repointed or quoted, 43 in all, each caught by hand in the copy over a green baseline; two reviews (19 findings, 15 upheld; then 7, 7 upheld), every upheld one applied or decided by Jeff; harness deferred; its browser check: the rep path PASSED as Karen 14 Dec (Jeff's Chrome, localhost:8888, Accelerep QA — `Clerk.user` read, two orgs on her login; each screen held to the GET answers read in the page; nothing saved — each Mine / All put back as found) — no Viewing banner on Pipeline or Tasks, Tasks "What's on your plate"; the Admin half PASSED as Jeff RussellAdmin 14 Dec (the same Chrome; `Clerk.user` read, Admin in four orgs, Accelerep QA active; nothing saved but one export audit row): Sales Manager → Today → Karen's "Their pipeline" — "Viewing pipeline for Karen Russell", her 9 open deals with Mine on (the viewer's Mine 10); Tasks "Viewing tasks for Karen Russell", "What's on Karen Russell's plate", Calendar "Your calendar is not shown while viewing Karen Russell"; Home no banner, the viewer's own 6 open deals; Clear — no banner, Pipeline 10 of 10, Tasks "What's on your plate". Not reached: the phone's Tasks badge, "Unknown member" (the presses set the slice from a member's own row); not pushed). ~~**Filed by B4** (Jeff, 14 Dec: "File it for later"): under a slice New task and New deal open empty forms, and left blank the server makes the record the viewer's, so it leaves the rep's list being viewed with nothing said (as before B4) — prefill the viewed rep, a batch of its own. With it (state §0.354 Left; filed 14 Dec): Sales Manager's presses set the slice before the guarded move — when the leave guard holds the move (an unsaved quota draft) and Keep editing is pressed, the slice stays set with no banner on screen until Pipeline or Tasks is opened, and the phone's Tasks badge then counts the rep's (Low).~~ **DONE in §0.368** (18 Dec, pushed to dev 19 Dec: the slice set only as its move is taken — `pendingMoveOf` / `arrivalOf`; the dialog's button is Stay here, not Keep editing — and a new deal or task under it opened on the viewed rep by id, `sliceSeedOf`; a blank deal was not the viewer's since §0.366 — an Admin's opens Sales Rep empty and required — true of tasks only, CRITIQUE F-14). **A Manager's quota board for a rep on two territory lists** (no headers for a Manager: two identical rows; no rep is on two lists today) — state §0.351 Left. **Decided 14 Dec** (Jeff: all recommended; batch-plan ANSWERS.md Q5): headers for a Manager too, the rep under each territory, as an Admin's board — still to build. **B5 built 14 Dec** (§0.355: Pipeline's filters are the rule — the Rep box offers members by id (Jeff: "Owners of deals" — active reps and every member owning a deal the role sees here), "Me" the viewer by id, the Rep and Territory filters by id in the org (a territory's list, else the profile's name), Mine `isMineOrOpen`; the box opens as the filter stands, Reset All reps ("Open as it is, Reset to All"); a saved view's old name the one member of exactly it, else held — matching no deal, its chip greyed, the board saying why ("Match nothing, say so"); the Rep column, phone card and export by owner id; the six gates and the build OK; unit 3,786/3,786; test:int 1,059/1,059; the stale check 10,305 entries, none stale or matching twice; its 65 new entries and the 3 older ones it repointed, 68 in all, each caught by hand in the copy over a green baseline; two reviews (four reviewers, then three on the fixes, a verifier on each finding: 14 findings, 13 upheld and 1 refuted; then 11, all upheld — 9 distinct), every upheld one fixed; harness deferred; its browser check: the rep path PASSED as Karen 14 Dec — the Rep box Me and All reps alone, opening on All; Me 9 of her 9 open deals; reopened on Me, Reset All reps; the Admin half PASSED as Jeff RussellAdmin 14 Dec: the Rep box Me, All reps, then Jeff Russell, Karen Russell and TEST Profile Rep by app id (active reps and owners of deals, the viewer as Me); on All 23 of 23, Karen 9, Jeff Russell 4, Me 6 — each the open deals the data holds; reopened on Me, Reset All reps. Not checked: a saved view's held old name (none set up for it); not pushed). **Filed by B5** (seen mapping it, read again, not changed): ~~the smart views' chip counts and "My commit" read the board's list, not the filters — under All "My commit" is everyone's~~ **DONE in §0.374**; ~~the phone card list draws the filtered deals, not the smart view's~~ **DONE in §0.374**; ~~the Mine / All choice is one key for every org (`tab:pipeline:scope`)~~ **DONE in §0.374**; ~~`window.__pipelineFilterOptions` written and read by nothing~~ **DONE in §0.374**; ~~`SortHeader` / `handleSort` dead~~ **DONE in §0.374**; ~~Settings → Territories ticks a member by app id alone (a Clerk-id entry reads unticked)~~ **DONE in §0.408**; ~~a saved view's stage the list lacks drawn as a live option, not disabled~~ **DONE in §0.374**. **B6 built 14 Dec** (§0.356: an account's owner is its owner id — the Owner box offers members by id (Jeff: "Pipeline's rule + you" — active reps, every member owning an account the role sees here, and the viewer; a Sales Rep only themselves), the Owner filter `isOwnedBy` in the org, Unassigned every account with no member owner; the Assign Rep a box and filter of its own, by its typed name ("Add Assign Rep filter"); the cell, sort and search by id, the Assign Rep where there is no owner; the export's Owner the owner alone and the Assign Rep its own column ("Separate columns"); Accounts' and Contacts' Mine `isMineOrOpen`, Leads' `isOwnedBy`, in the org — a viewer with no member record here sees none, said ("None, say why"); the six gates and the build OK; unit 3,791/3,791; test:int 1,059/1,059; the stale check 10,354 entries, none stale or matching twice; its 49 new entries and the 7 older ones it repointed, 56 in all, each caught by hand in the copy over a green baseline; two reviews (four reviewers, then two on the fixes, a verifier on each finding: 8 findings, 7 upheld — 6 distinct — and 1 refuted; then 2 findings, 1 upheld and 1 refuted), every upheld one fixed; harness deferred; its browser check: the rep path PASSED as Karen 14 Dec — the Owner box All owners, Unassigned and Karen alone; Unassigned the 5 top-level accounts with no owner, Karen her 7; the Assign Rep box its one name, its filter the 3 holding it; Accounts' Mine 12 and Contacts' Mine 27, as All (every record hers or unowned), Leads' Mine 4 of 6; the Admin half PASSED as Jeff RussellAdmin 14 Dec: the Owner box All owners, Unassigned, Jeff Russell, Jeff RussellAdmin, Karen Russell, TEST Profile Rep by app id; Owner Jeff Russell his 3; Owner Karen with Assign Rep "Jeff Russell" none ("No accounts match the current filter."), with her own name 3; the export (caught in the page, not saved to disk) its byte-order mark, Owner and Assign Rep separate columns, each as stored. Not reached: an account with an Assign Rep and no owner under Unassigned (QA holds none); not pushed). **Filed by B6** (seen building it, read again, not changed): ~~other screens that draw an account's owner by its stored name — AppHeader.jsx's search (:553, :572), MeetingPrepPanel.jsx:162, MergeReviewModal.jsx:202, DuplicateScanView.jsx:23~~ **DONE in §0.368** (by id, the one line `accountOwnerLineOf`); ~~no screen can change an account's owner (the account rail has no owner picker)~~ **DONE in §0.368** (the rail's Owner by member id); Leads' assign presses (LeadsTab.jsx :401, :595, :599) don't adopt the lead the PUT answers, so its owner id stays stale on screen until a reload (since §0.366 an assign takes the owner and name the server stored, and a stale refusal who has it now — `saveLead`), and the lead import's and LeadModal's kept copies carry no org or owner id (LeadModal's carries its org since §0.366, and the owner id an Admin or a Manager picked); ~~the Industry, Segment and Type selects draw a held value as "All" (§0.320's gap)~~ **DONE in §0.443**; ~~under Mine, "Unassigned" shows no former-owned account~~ **DONE in §0.368** (said: Mine with Owner Unassigned names how many former-owned accounts are under All; no list changes — rep-deals Q2 A, Q3 A); ~~AccountsTab.jsx imports and reads names it no longer uses (dbFetch, dbWrite, requestOrg, stillOrg; setAccounts)~~ **DONE in §0.368**; ~~whether an account with a removed member's id, no stored name and an Assign Rep should show the Assign Rep in its cell (it reads "A former member" under Q4 — a question for Jeff, state §0.356)~~ decided 15 Dec (ANSWERS-2 Q5 A, below), **DONE in §0.368** (the cell its Assign Rep, the hover saying the owner is a former member).
   **Dev push 1 done 17 Dec**: §0.361 to §0.363 pushed to dev (`d1cf002..c8a34ef`) after their scoped run passed, 10,220 of 10,220 (Jeff: "Push to dev if it passes"); Tests GREEN (gates, unit, integration). **Dev pushes 2 and 3 done 19 Dec, as one**: §0.364 to §0.369 pushed to dev (`c8a34ef..187c55a`) after their scoped run passed, 10,801 of 10,801 (Jeff: "Yes push"); Tests GREEN (gates, unit, integration). §0.368 and §0.369 checked in a browser 19 Dec, as Jeff and as Karen — nothing failed (state §0.368, §0.369); four small faults seen on the way filed, "Left by §0.369" (k) to (n). **Dev push 4 done 21 Dec**: §0.370 to §0.385 pushed to dev (`187c55a..3cfd81f`, 23 commits) after their scoped runs passed (over `d8f0f10b` 20 Dec, state §0.380; over `c8ded0d3` 21 Dec, 12,095 of 12,095, state §0.385) (Jeff: "Push to dev"); Tests GREEN (gates, unit, integration); the dev site serves `index-Bndibx4a.js`. Their browser check's last steps (the merges of §0.380 and §0.382, the two-tab steps, the pass as Karen) wait for Jeff. **21 Dec, after the push:** the two-tab steps passed in the pane, signed in as Jeff, Accelerep QA (steps 7-10: two tabs on TEST3c Old — B's Description and A's Phone both stood, each save sending only its own field; Industry kept through a Discard, the next save sending only the phone; two tabs on TEST3c Mover — B's Notes and A's Work Phone both stood; a Title typed and discarded never sent, the phone saved alone — each read back from the server, no console error); step 3 passed in Jeff's Chrome (TEST 0277 Quote accepted: the open deal window read $100 and its 7% win chance without a reload, the deal stored at 100.00). The merges, the rest of Part A and the pass as Karen wait for him. The next scoped base is `c8ded0d3`.
   **A restore stays inside its time and goes on from where it stopped, says why a row was refused, and brings back service plans, plan visits and time off, built 23 Dec** (§0.436; step 89); harness deferred; not pushed.
   **A restored record lands as the app would hold it now: its links, its owner, its lists and its values; a database call that never answers is dropped, and the backup job uses the shared parts, built 23 Dec 2026** (§0.434, §0.435; steps 87 and 88); harness deferred; not pushed.
   **A completed erasure can be reopened with a reason, and the Export page asks before what cannot be put back; the Backup page asks before a restore costs a schedule change, reads its file whole, and counts every backup, built 23 Dec** (§0.432, §0.433; step 86); harness deferred; not pushed.
   **A webhook endpoint is edited where it stands, one address is one endpoint, and an event on the list is one that is sent, built 23 Dec** (§0.431; step 84); harness deferred; not pushed.
   **An address is one address, a second press of the web form is one lead, and an inbound email finds the right person, built 23 Dec** (§0.430; step 83); harness deferred; not pushed.
   **The Automations editor offers what the engine reads, and a rule changed meanwhile is never written over, built 23 Dec** (§0.429; step 82); harness deferred; not pushed.
   **What a rule says and who it says it to, built 23 Dec** (§0.428; step 81); harness deferred; not pushed.
   **A day a member reads on a screen is a calendar day, built 23 Dec** (§0.427; step 80); harness deferred; not pushed.
   **A day the server stamps or prints is the day of the screen that asked, or of the member it is for, built 22 Dec** (§0.425; step 79); harness deferred; not pushed.
   **The daily digest and the alerts reach each member at their own time and count to their own day, and a digest is sent once, built 22 Dec** (§0.424; step 78, second half); harness deferred; not pushed.
   **The text about a task or a deal is sent by the save that made it: a hand-off by a Sales Rep, a drag on the board and the Closed Lost dialog tell the owner too, built 22 Dec** (§0.423; step 78, first half); harness deferred; not pushed.
   **A sentence Claude never answered is logged with why, Train now stays inside its time, and the recommendation report lists recommendations alone, built 22 Dec** (§0.422; step 76 but for its column); harness deferred; not pushed.
   **What could not be read is said as that: a calendar, a sign-in, an email, a lead's score, built 22 Dec** (§0.421; steps 73 and 74); harness deferred; not pushed.
   **A form's name stops at its length, an import says which cell to fix, and a vehicle's edit sends only what changed, built 22 Dec** (§0.420; step 71's second half); harness deferred; not pushed.
   **What a create or an edit takes is asked before it is written, and a deleted record is never written again, built 22 Dec** (§0.419; step 72, and step 71's server half); harness deferred; not pushed.
   **A role is asked by the shared helpers alone, and no request can send an email or a text as the app, built 22 Dec** (§0.418; step 70 but for the Clerk token question); harness deferred; not pushed.
   **The Audit log is read to its end, and Security health says what the app holds, built 22 Dec** (§0.417; step 68 is whole); harness deferred; not pushed; browser check BROWSER-CHECK-STEP-68.md.
   **The server writes the CRM's audit rows, and each says who acted and what changed, built 22 Dec** (§0.416; step 68's first half — the screens are its second); harness deferred; not pushed.
   **Connected apps and the calendar connect say what happened where it was pressed, and one card never frees another, built 22 Dec** (§0.415); harness deferred; not pushed; browser check BROWSER-CHECK-STEP-67.md.
   **Settings' View accounts opens the Accounts tab on exactly the accounts it counts, built 22 Dec** (§0.414); harness deferred; not pushed; its browser check with §0.413's.
   **The Sales process settings pages say only what is true: pain points are counted off the open deals, and one list stands behind each default, built 22 Dec** (§0.413); harness deferred; not pushed; its browser check waits (docs/design/batch-plan/BROWSER-CHECK-STEP-66.md); what it left, "Left by §0.413".
   **Home's SPIFFs card lists the approved and the rejected claims, and a button that is off looks off, built 22 Dec** (§0.412); harness deferred; not pushed; what it left, "Left by §0.412".
   **A settings panel is held while it saves, the leave guards ask about typed text, and Lead routing has its own page, built 22 Dec** (§0.411); harness deferred; not pushed; what it left, "Left by §0.411".
   **A Settings list entry is not dropped while a record holds it, and a value named anew is one of the list, built 22 Dec** (§0.410); harness deferred; not pushed; what it left, "Left by §0.410".
   **A settings save is asked about its figures and its lists, and a key no screen sends is named or gone, built 22 Dec** (§0.409); harness deferred; not pushed; what it left, "Left by §0.409".
   **A member is on one team, moved on the list as it stands, and a territory's figures are counted live, built 22 Dec** (§0.408); harness deferred; not pushed; what it left, "Left by §0.408".
   **The member's page keeps what was typed, shows the member as they are, and a member's email is the one they sign in with, built 22 Dec** (§0.407); harness deferred; not pushed; what it left, "Left by §0.407".
   **A member's save writes only what it changes, and an address is one member's, built 22 Dec** (§0.406); harness deferred; not pushed; what it left, "Left by §0.406".
   **Windows and dialogs take turns, menus open in one box, and the bell counts what is yours, built 22 Dec** (§0.403, §0.404, §0.405); harness deferred; not pushed; what they left, "Left by §0.403-§0.405".
   **The app says who it is for: loads and sign-ins, the profile panel, and the tab drawn, built 22 Dec** (§0.400, §0.401, §0.402); harness deferred; not pushed; what they left, "Left by §0.400-§0.402".
   **A list a member types into takes the arrows, Enter and Escape, built 22 Dec** (§0.399); harness deferred; not pushed; what it left, "Left by §0.399".
   **A list a member types into is cut, ranked and counted, and each near name opens its own record, built 22 Dec** (§0.398); harness deferred; not pushed; what it left, "Left by §0.398".
   **The task and activity panels send only what changed, and Quick log says what it needs, built 22 Dec** (§0.397); harness deferred; not pushed; what it left, "Left by §0.397".
   **A task or activity save writes only what it names, and a task is done for the first time once, built 22 Dec** (§0.396); harness deferred; not pushed; what it left, "Left by §0.396".
   **Two members' account moves, merges, Undos and deletes in one second are judged one after the other, built 22 Dec** (§0.395); harness deferred; not pushed; what it left, "Left by §0.395".
   **A merge of two accounts moves the draft invoices, and counts the ones it leaves, built 22 Dec** (§0.394; Jeff, 15 Dec, Q38 A); harness deferred; not pushed; what it left, "Left by §0.394".
   **A document's file by its own ending, and its links by their records now, built 22 Dec** (§0.393; Jeff, 21 Dec: "keep fixing while I am away"); harness deferred; not pushed; what it left, "Left by §0.393".
   **A dispatch customer's edit sends only what was changed, built 22 Dec** (§0.392; Jeff, 21 Dec: "keep fixing while I am away"); harness deferred; not pushed; what it left, §4.2's "Left by §0.392".
   **Whose a merged record is, contacts' names on their deals, and the account merge by the rows it read, built 21 Dec** (§0.391; the batch plan's step 47 part 2; Jeff, 21 Dec: "keep fixing while I am away"); harness deferred; not pushed; what it left, §4.2's "Left by §0.391".
   **The contact merge moves every link, built 21 Dec** (§0.390; the batch plan's step 47 part 1: an activity's list, a task's chips and a deal's contacts text move with the ids beside them, over what was read, and go back together; a row linked mid-merge refuses the merge; the merge window, the task rail and the activity dialog read everyone a row names; Jeff, 21 Dec: "keep fixing while I am away"); harness deferred; not pushed; what it left, §4.2's "Left by §0.390".
   **The merged-away saves and Undo built 21 Dec** (§0.389; the batch plan's step 46 part 3: a stale tab's save or import Overwrite of a merged-away account or contact is refused in words; a delete's Undo puts a merged pair back as it was; an Undo under a parent re-tiered since is refused; a contact's save is an update; Jeff, 21 Dec: "keep fixing while I am away"); harness deferred; not pushed; what it left, §4.2's "Left by §0.389".
   **Lead routing built 21 Dec** (§0.388; since §0.411 on its own page, Settings → Sales process → Lead routing — Round-robin, Whoever creates it, or Unassigned — decides who an Admin's or a Manager's new lead goes to in the lead window, the window's own pick first; an Admin's setting; the web form and the lead import untouched; asked at the browser check, 21 Dec, step 6; Jeff, 21 Dec: "All three", "Features → Lead routing", "The lead window only", "Admins only"); harness deferred; not pushed; checked in the pane (Accelerep QA, as Jeff, QA left on Round-robin); what it left, §4.2's "Left by §0.388".
   **The pipeline chips built 21 Dec** (§0.387: while the org has two or more pipelines the Pipeline tab draws a row of them, each counting the open deals the board would draw there, a press showing it; a deal saved into a pipeline not on screen is a press notice with Show, kept until its ✕ or until its pipeline is shown; found at the browser check, 21 Dec, step 4 — "no place visible to select a pipeline"; Jeff, 21 Dec: "A row of pipeline chips", "Add a Show button"); harness deferred; not pushed; checked in the pane (Accelerep QA, as Jeff); its browser step passed 21 Dec (Jeff: "2 worked" — the chips, and TEST376 Double moved to New Business and back, its notice's Show); step 2 of the check passed too (Jeff: "4 worked" — "test376" made by + New Contact in TEST376 Double's window and put on the deal by id; corrected from TEST372 Dana); step 5 too (Jeff: "5 worked" — TEST376 Pipe's open deal moved to New Business, the Audit log "1 deal"); what it left, §4.2's "Left by §0.387".
   **The Closed Won reason built 21 Dec** (§0.386: a move to Closed Won from the deal window or the board asks why it was won — the org's "Reasons won", else the app's eight — Skip and Cancel too, then offers the SPIFF claim, a new deal saved won too; found at the browser check, 21 Dec, step 1; Jeff, 21 Dec: "Yes, ask for a reason", "Cancel puts it back", "These eight", "Reason only", "Ask and offer SPIFF"); harness deferred; not pushed; its browser check passed 21 Dec, every step (Jeff: "1. worked", "2 worked", "3 worked", "4 worked" — the board, the window, a new deal saved won, the eight); what it left, §4.2's "Left by §0.386".
   **The board's Closed Won column built 20 Dec** (§0.385: under "All open" the desktop Kanban's Closed Won column holds this fiscal quarter's wins and totals them, the header saying its open deals too; the List, Funnel, Forecast and a phone the open deals alone; found at the grouped browser check; Jeff, 20 Dec: "This quarter's wins"); its scoped run green 21 Dec (the run over `c8ded0d3`, state §0.385); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left, §4.2's "Left by §0.385", with the check's other findings.
   **The account move's answer built 20 Dec** (§0.384; the batch plan's step 46 part 2, its move-answer item: a move answers only the re-tiered accounts and lifted deals its caller may read, the writes every role's alike; "Left by §0.298" (d); Jeff, 20 Dec: "Keep fixing items that you can"); its scoped run green 21 Dec (the run over `c8ded0d3`, state §0.385); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left is §4.6's "Left by §0.384".
   **The account delete's guard, lift and date built 20 Dec** (§0.383; the batch plan's step 46 part 1: an open deal with no account id holds the one account its name reads as, never either of two twins, a press judged in send order and the twin held in the batch; the lift answers what it lifted; the Undo's date read alike under every DateStyle; Jeff, 20 Dec: "Keep fixing items that you can"); its scoped run green 21 Dec (the run over `c8ded0d3`, state §0.385); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left is "Left by §0.383".
   **The merged-away rails and lookups built 21 Dec** (§0.382; the batch plan's step 45, its merged-away items: a merged-away account's or contact's rail says so and opens the record it was merged into, never edited; Back, Open existing and the lead window's duplicate line read live records first; Jeff, 18 Oct, D10; 20 Dec: "Keep fixing items that you can"); its scoped run green 21 Dec (the run over `c8ded0d3`, state §0.385); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left, §4.2's "Left by §0.382".
   **The contact rail's stale save built 21 Dec** (§0.381; the batch plan's step 45, its stale-contact-rail item: an edit sends only what changed, a contact the list lacks is said and never sent; Jeff, 15 Dec, Q9 A; 20 Dec: "Keep fixing items that you can"); its scoped run green 21 Dec (the run over `c8ded0d3`, state §0.385); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left, §4.2's "Left by §0.381".
   **One account of a name built 20 Dec** (§0.378; the batch plan's step 44, its name items: a create or a rename to another live account's name refused in words, the twin named only to who may open it, the write held by the name's lock; the picker's Create audited, its foot quiet beside a match; Jeff, 15 Dec, Q22 A, Q23 A; 20 Dec: "Keep fixing items that you can"); its scoped run green 21 Dec (the run over `c8ded0d3`, state §0.385); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left, §4.2's "Left by §0.378".
   **Accounts and Contacts readers built 20 Dec** (§0.377; the batch plan's step 43, its items needing no decision: the fields no record has, one open-deal rule, the drawer's dead "Show all"; Jeff, 20 Dec: "Keep fixing items that you can"); its scoped run green 21 Dec (the run over `c8ded0d3`, state §0.385); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left, §4.2's "Left by §0.377".
   **Deals endpoint: imports, stage races and rescore built 20 Dec** (§0.376; the batch plan's step 40: an Overwrite writes only what its rows name; a stage is stored only while the company has it; a quote's accept, a contact merge, a clear of the activities and a changed stage weight score the deals again; Jeff, 20 Dec: "Keep fixing items that you can"); its scoped run green 21 Dec (the run over `c8ded0d3`, state §0.385); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left, §4.2's "Left by §0.376".
   **Settings → Pipelines built 20 Dec** (§0.375; the batch plan's step 39 but its stage colours: no stages or team rules per pipeline, a rename, a move of a pipeline's open deals, a change drawn once it is saved there and on the Company calendar, a save refused over a stage reads the stages again; Jeff, 15 Dec, Q17: "A" (take out the per-pipeline stage lists and the team-to-pipeline rules); 20 Dec: "Keep fixing items that you can"); its scoped run green 21 Dec (the run over `c8ded0d3`, state §0.385); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left, §4.2's "Left by §0.375".
   **The Pipeline tab's follow-ups, board drags and the selection rule built 20 Dec** (§0.374; the batch plan's step 38: the header, the chips and "My commit" say what is shown, a Closed Lost column only when asked for, a long press drags on a touch screen, the list scrolls in its own box, a press on ticked rows reaches only those in view on Accounts, Contacts and Pipeline, Mine / All kept for each org; Jeff, 15 Dec, Q12 to Q16: "A" each (the header describes what is shown; a Closed Lost column only when the Stage filter asks for it; a long press drags; both drop edges kept; the list in its own box); 19 Dec: "Only ticked rows you can see (Recommended)"); its scoped run green 21 Dec (the run over `c8ded0d3`, state §0.385); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left, §4.2's "Left by §0.374".
   **The Leads tab and its claim requests built 20 Dec** (§0.373; the batch plan's step 35: a convert's lead marked by the server, Create offered for its company, "See all" and the Cockpit's search working, "···" gone, a press on ticked rows reaching only those in view, refusals that stay, a resolved request shown as it stands; Jeff, 15 Dec, Q11: "A" (offer Create); 19 Dec: "Ask first (Recommended)", "Two work, remove ··· (Recommended)", "Only ticked rows you can see (Recommended)"); its scoped run green 20 Dec (the run over `d8f0f10b`, state §0.380); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left, §4.2's "Left by §0.373".
   **The deal window built 20 Dec** (§0.372; the batch plan's step 34: an edit sends only what changed, the window fits its screen, + New Contact works, a lost reason from the company's own list and editable after, a won reason stored; Jeff, 15 Dec: "A" (send only what changed); 19 Dec: "Make it work (Recommended)", "Company's own list (Recommended)", "Save it"); its column `opportunities.won_reason` is on the shared database since 20 Dec (Jeff: "Add the column"); its scoped run green 20 Dec (the run over `d8f0f10b`, state §0.380); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left, §4.2's "Left by §0.372".
   **The Sales Manager's saves, forecast calls and coaching notes built 19 Dec** (§0.371; the batch plan's step 33: each refusal a line of its own, a forecast call takes the calls as stored, a Manager's quota board under territory headers, a team note any member may mark read; Jeff, 13 Dec: "Headers for Managers too, the rep under each territory"; 19 Dec: "Yes, mark read only (Recommended)"), its scoped run green 20 Dec (the run over `d8f0f10b`, state §0.380); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left, §4.2's "Left by §0.371".
   **The figures follow-ups built 19 Dec** (§0.370; the batch plan's step 32: quota attainment read two ways, Actual and Pace, on Sales Manager, in the Monday digest and on Reports' Quota pacing; one health score for Sales Manager and the digest; one Commit for Home and Sales Manager; the team's percents its sums; Jeff, 15 Dec: "Can we show both tracks? Actual and Pace?"; 19 Dec: "First 14 days (Recommended)", ""Behind pace" (Recommended)", "14+ days in one stage (Recommended)", "One figure on both (Recommended)"), its scoped run green 20 Dec (the run over `d8f0f10b`, state §0.380); pushed to dev 21 Dec (`187c55a..3cfd81f`); what it left, §4.2's "Left by §0.370".
   **The rep-deals follow-ups B built 18 Dec** (§0.369; the batch plan's step 31: all four CSV imports on the single saves' owner rule — a named owner an active, joined member, a Sales Rep's deals and leads naming only herself, a file naming anyone who cannot own records refused whole with its rows named (Jeff, 18 Dec: "All four imports (Recommended)", "Refuse whole file (Recommended)"), every file checked before its first write (`?check=true` on deals and leads, `?check=owners` on contacts and accounts); a leads row with no owner as creating one ("As creating one (Recommended)"); "Rows with no … go to:" on the deals, contacts and accounts imports for Admins and Managers — Me, a member by id, or Unassigned, the accounts' opening on Unassigned and the others' on Me ("Pick on the import (Recommended)", then "offer the same choice on contacts and accounts imports"); a contact import's new companies the importer's by id (ANSWERS-2 Q100 A); an activity logged by its caller by app id, never moved by an edit, its Undo keeping its owner — "Left by §0.349" (c), (j), (k), "Left by §0.366" (e) and §4.2's "Left by §0.317" (b) closed, (l) and (m) found done by §0.366, (b) not to be built (rep-deals Q4 A); one review (8 findings, all fixed), a recheck (8 closed, no new defect); harness deferred; checked in a browser 19 Dec; pushed to dev 19 Dec). Left: "Left by §0.369" (§4.2). Its scoped run (`--base c8a34ef`) now holds §0.364 to §0.369.
   **The rep-deals follow-ups A1-A4 built 18 Dec, as one batch** (§0.368; the batch plan's steps 27 to 30: the Viewing slice set only as its move is taken — the leave guard's Stay here sets none — and a new deal or task under it opened on the viewed rep by id ("Filed by B4" above, closed); an account's Owner picked by id on its rail, a Sales Rep herself alone (Jeff, 18 Dec: "Screen only, file it (Recommended)" — the server not gated, "Left by §0.368" (c)); an account's owner drawn by id in the header's search, Meeting prep, the merge windows and the duplicate cards, and a task's owner in the task popups; the former-member cell its Assign Rep (ANSWERS-2 Q5 A), the Mine note, Reports' no-owner line (Jeff, 18 Dec: "Reports line (Recommended)", then "Use "Closed won"") ("Filed by B6" above, closed but for its Leads and held-select items); every owner select one composition, the deal, task, contact and account owner selects held while the team is unread; ViewingBar.jsx deleted; two designs critiqued, one review (6 findings: 5 fixed, 1 answered by Jeff), a recheck of the fixes (5 closed, no new defect); harness deferred; checked in a browser 19 Dec; pushed to dev 19 Dec). Step 31 (the imports and the by-name stamps) is next, its answers recorded (8f4c889) — built 18 Dec, §0.369 (above).
   **B13 and the SPIFF claims endpoint hardening built 17 Dec, as one batch** (§0.367; the batch plan's rows 21 and 22 — they share spiff-claims.mjs: a SPIFF claim is its member's by app id, `spiff_claims.rep_id`, the column applied to the TEST database and the shared database before any code named it (Jeff, 17 Dec: "Go (Recommended)"; 18 Dec, read back: rep_id text nullable, its index valid, 0 of 9 claims holding an id); claims read by Admins, Managers and the claim's own Sales Rep only (batch-plan ANSWERS-2.md Q4 A); its figures the server's ("Server works it out (Recommended)"); a new claim on an active SPIFF and, where it names a deal, a Closed Won one (a claim with no deal still allowed), a Sales Rep's on her own deal by owner id ("Won deal, active, own (Recommended)"); its status forward only, its deal, SPIFF, member and figures fixed ("Status forward only (Recommended)"); the server org-wide for a Manager, Sales Manager narrowed to the team by id ("Org-wide, screen by id (Recommended)"); the backfill after prod ship 2 ("Once, after prod ship 2 (Recommended)"; "Left by §0.367" (k)); two designs critiqued, three review lenses (13 findings, all fixed), a recheck (13 closed, 2 nits, both fixed); harness deferred; pushed to dev 19 Dec). Its scoped run (`--base c8a34ef`) now holds §0.364 to §0.367 (10,482 entries, 602 own). Browser check: the batch plan's step 23, with B12a-B12f's.
   **B12c-B12f built 17 Dec, as one batch** (§0.366: every owner picker by member id — the deal window, the task and contact rails (one select, `OwnerSelect`), the Leads pickers and the lead window — sending the member and the owner it opened on, an untouched one neither; a pick from an owner since changed a 409 `stale` naming who has it now, the window keeping every edit (Jeff, 17 Dec: "Keep edits, name owner"); the deals CSV import checked whole by the server's `?check=true` before any write ("Check whole file"); the round-robin to reps and lead owners ("Reps + lead owners"); Automations' Assign to as the owner pickers ("Same as owner pickers"); a Sales Rep's contact picker herself alone ("Screen only, file it"); two designs critiqued, three review lenses (11 findings, all fixed), a recheck (10 closed, 1 partly, 3 nits filed); harness deferred; pushed to dev 19 Dec). Its scoped run (`--base c8a34ef`) now holds §0.364, §0.365 and §0.366 (10,387 entries, 449 own). Browser check: the batch plan's step 23, with B12a and B12b's.
   **B12a and B12b built 17 Dec, as one batch** (§0.365: the owner a save names is an active, joined member of this org — by id where one is named anew, their name written beside it; a name the record holds never asked; a name for no member, a deactivated member or an invitation refused in words; a Sales Rep's deal names only themselves, single and bulk; the roster and every stored name read fresh; two designs critiqued, one review in four lenses (12 of 13 held, fixed), a recheck of the fixes (3 fixed, 4 filed); harness deferred; pushed to dev 19 Dec). Built ahead of step 14: its scoped run (`--base c8a34ef`) now holds §0.364 and §0.365. Browser check: the batch plan's step 23, after the read-only count of "Left by §0.365" (e).
   **B11 and the "Contacts on this deal" panel built 16 Dec, as one batch** (§0.364; designs critiqued, three reviews each tried by another (18 of 18 held, fixed), three rounds of checks on the fixes; harness deferred; pushed to dev 19 Dec). Browser check PASSED 17 Dec with B7 to B10 (state §0.361-§0.364); then dev push 2, then B12a.
   **B10 built 16 Dec** (§0.363: Activity History by member id, "Save as report" saving the history; three reviews, each finding tried by another, what held fixed, and the fixes then tried by another agent; harness deferred; pushed to dev 17 Dec). Browser check PASSED 17 Dec.
   **B8 and B9 built 16 Dec, as one batch** (§0.362; four reviews, each finding tried by another, what held fixed; harness deferred; pushed to dev 17 Dec). Browser check PASSED 17 Dec.
   **B7 built 16 Dec** (§0.361: Reports' gate, slicer and every list under them by member id; three reviews, their findings fixed; harness deferred; pushed to dev 17 Dec). Its browser check PASSED 17 Dec.
   **Decided 14 Dec** (Jeff: all recommended; batch-plan ANSWERS.md Q8): for a Sales Rep, Reports' lists hold their own records by id only — B7's gate over deals, activities, leads and tasks and B10's Account and Contact pickers alike, one rule (DESIGN.md B7 and B10 as written); unassigned rows, unassigned leads too, leave a rep's Reports.
   **Decided 14 Dec** (Jeff: all recommended; batch-plan ANSWERS.md Q17): a Sales Rep may assign a task to any active member, on a create and on an edit of their own task, as today and as DESIGN.md B12d — the task then leaves the rep's list.
   **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q5): where an account's owner is a removed member and no name is left, the Owner cell and its sort show the Assign Rep again, not "A former member"; the export keeps Owner and Assign Rep as separate columns. Built in Rep-deals follow-ups A3 (the batch plan's step 29) — built 18 Dec, §0.368, pushed to dev 19 Dec.
   **Left by §0.349** (13 Dec; DESIGN.md §6, "Filed instead of built", names this block — written 14 Dec, each re-read in code 14 Dec unless marked as recorded): (a) **the HELD ledger's kept entries**: tests/record-owner.test.mjs holds 46 entries `until: 'kept'` (45 until §0.365 re-marked `_ownership.mjs` D7 `!held.trim()` kept, in `sendsHeldName`; 44 after §0.366 took two away, gone with the names they compared; 46 again since §0.367 — the SPIFF claims' two: spiff-claims.mjs D6, `sameMember`'s name as read, re-marked kept, and src/utils/spiffClaims.js D1, `isOwnClaim`'s name read, added — each until the backfill, "Left by §0.367" (k)), each with its why — the Manager narrowing by `managedReps` names (Q11 A), the recommendation log and the public API's rep filters (Q14 A), `resolveOwnerId`, `keepsOwner`, `mergedOwnerId` and the rest; one could move: the nav bell skips the viewer's own notes by author name (App.jsx `c.author !== currentUser`) where a note carries `authorId` since §0.236 (Low).
   (b) **DECIDED 13 Dec — not to be built** (rep-deals ANSWERS.md Q4 A: a stored name is kept as history, never rewritten — recorded for step 31 on 18 Dec, 8f4c889, and not built in §0.369; every owner decision reads the member id since §0.365-§0.369): ~~**a member rename carries the new name onto the rows they own** in the rename's own batch — one update per owned table, `org_id AND owner_id AND <name> = :old`, in a new `_memberRename.mjs` (the `_stageRename.mjs` precedent). Only after every owner save sends the member id (B12a-f): until then a deal window open during a rename sends the old name back, `keepsOwner` fails (_ownership.mjs) and `ownerIdForUpdate` and `rekeyBulkOwners` (_lib.mjs) resolve it to null or to whoever took the name (Medium; as recorded).~~ With it: "Records named by an old roster name" (§4.2) — UKG's 5 contacts naming "jeffrussell1", the name text a rename leaves behind, is what the carry would have rewritten going forward (not built — their text stays as stored); those 5 keep their owner by id ("Jeff Russell (UKG)"); their stale text "jeffrussell1" is matched by no rename's carry and needs a one-off write on Jeff's go.
   (c) ~~**the imports' rep-assignment gate**: the leads and deals bulk POSTs take whatever owner name a row names (leads.mjs's bulk branch, "NOT gated" at :176-178; opportunities.mjs's bulk POST through `stampOwnerIds`, :396), where the single saves hold a rep to themselves — gate them by member id, as the single saves' owner rule; the deals bulk PUT decides its rows by the owner rule since §0.365 (B12a-b) (Medium).~~ **DONE in §0.369** (the four bulk POSTs decide every row by the single saves' rule, `ownersDecided(…, create: true)` — leads.mjs :146 `gate: 'lead'`, opportunities.mjs :421 `gate: 'deal'`, contacts.mjs :127, accounts.mjs :253; a Sales Rep's deals or leads row naming another member refuses the file whole, nothing written; contacts and accounts not gated, as their single saves — "Left by §0.369" (a)).
   (d) **DONE in §0.429** — **automations: an "Owner is (member)" condition by app id** (the `sales_rep` field, automationEvents.js:83, :208; dispatch-automations.mjs) — no rule uses a name condition today; `{{sales_rep}}` printing the stored name is (c) of "Left by §0.307" (§4.5) (Low).
   (e) **merge.mjs `mergedOwnerId`** (:53-59): the survivor's owner is the record's whose name the merge keeps — wrong only when both records show one name with two owners; decide by owner id (Low).
   (f) **recommendation_log has no owner id**: `rep_name` alone (db/schema.ts), written and deduped by name (ai-score.mjs, pipeline-alerts.mjs), read by name (recommendation-log.mjs) — an `owner_id text NULL` and an index, written from the roster row in each job's own org, read by id (rep-deals Q14 A filed it; Low).
   (g) **DONE in §0.437**: **the public API**: an `owner_id` in each answer and a `?owner_id=` filter beside `rep`, which stays the published contract (public-api.mjs :144, :167, :314) (rep-deals Q14 A filed it; Low).
   (h) **a removed member's records**: UKG's 238 contacts owned by "Mike Brown"'s id, no row in any org (a removal leaves the id) — read as "(former member)" (Q4); no write to real data without Jeff naming the owner (Low).
   **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q6): the 238 contacts go to one member Jeff names, not the open pool and not left as they are: Claude prepares the change and a read-only count to run just before it, and Jeff runs the write by hand; they then show as that member's, in their Mine list and figures, visible to them even as a Sales Rep. The member is still Jeff's to name (plan step 41).
   (i) ~~**an account's Assign Rep by id** (rep-deals Q10) — a typed name with no id; a new field, its own design (Low)~~ **DECIDED 13 Dec — not to be built** (rep-deals Q10 A; the batch plan's step 28 corrected 18 Dec, §0.368): an account's Owner is picked by member id on its rail since §0.368, and the Assign Rep stays a typed name.
   (j) ~~**an activity's delete Undo restores its owner by name**: the Undo is a create, and `stampOwnerId` (_lib.mjs) resolves the name it carries (activities.mjs POST), not the owner id it had — by app id; a task's keeps the owner id it was stored with since §0.365 (ownerDecide.js's restore step) (Low).~~ **DONE in §0.369** (the Undo keeps the owner it was stored with, by id in this org, any status, under their name now; an id of no member here none — `activityOwnerOf`, activities.mjs :139-144).
   (k) ~~**a new activity's author is the viewer's name** (useActivities.js:151, `author: currentUser`) — by app id (Low).~~ **DONE in §0.369** (a create is the caller's app id and roster name, read fresh, the body's `author` never read, another `ownerId` a 400; an edit never moves it — activities.mjs :139-144, :198; no screen sends either key — useActivities.js :152 strips both).
   (l) ~~**Sales Manager's "Schedule 1:1" task is assigned by name** (SalesManagerTab.jsx:1269, `assignedTo: currentUser`) — by app id (Low).~~ **DONE in §0.366** (found 18 Dec, building §0.369: SalesManagerTab.jsx :1300 seeds no name — the task rail opens on the viewer, by id).
   (m) ~~**a deal save compares Sales Rep names to send `dealAssigned`** (useOpportunities.js:177): a save after a member rename can text them though no owner moved — compare owner ids (Low; as recorded).~~ **DONE in §0.366** (found 18 Dec, building §0.369: useOpportunities.js :186 and :234 send `dealAssigned` by owner id alone — a save that sent the owner, landing on another member; a create landing with one).
   (n) **who a Manager manages** (rep-deals Q11 A — the code left: roles.js's `managedReps` branch, App.jsx's `isRepVisible`, _jobRoster.mjs's map, all inert while no row holds the list): its home is `profile.managerId` ("reports to", by id, written and checked since §0.212). It takes in two §4.6 entries this commit removes (batch-plan PLAN.md, D0): "Nothing writes `profile.managedReps`"; "A Manager's `managedReps` narrows no list but deals in the header search, Home's pinned reports and Reports" — once who a Manager manages is written, one rule for every list, on the server, as `dealVisibleTo` is for deals. With it, filed in §4.6 ("Member names after §0.196"): the deal alerts' manager (_jobRoster.mjs `managerOf`: `managedReps` by the rep's name, then the rep's team) is not the one the profile says the member reports to. The `managedReps` half of "Left by §0.328" (d) (§4.4) is dormant under Q11 A; its quarter pacing and `profile.alertTime` (the jobs' unwritten profile keys) stay open there (Low today; L).
   **Decided 15 Dec** for (n)'s `profile.alertTime` (Jeff: "A"; batch-plan ANSWERS-2.md Q40): pipeline alerts follow the digest time; the unused alert-time read is removed and the notification settings say so.
   (o) ~~**the Monday digest keeps its own copy of the health score** (digest.mjs:435-455, "mirrors frontend logic") beside Sales Manager's (SalesManagerTab.jsx:100-106) — already apart: the digest counts deals idle by last activity, Sales Manager deals stuck by stage change — one shared rule (Low).~~ **DONE in §0.370** (one rule, src/utils/repHealth.js, read by both; tests/quota-pace.test.mjs HP7 runs the two over one set of rows).
   (p) ~~**the digest averages percents**: "Team quota attainment averaging" is the mean of the reps' percents (digest.mjs:494-495), not their summed figures (Low).~~ **DONE in §0.370** (the team's attainment, pace and win rate are its sums divided).
   (q) ~~**Home's and Sales Manager's two "Commit" figures** (Home the rep's open commit-lane deals closing this quarter; Sales Manager the forecast call a Manager types) — one rule, its own item (rep-deals Q7 A) (Low).~~ **DONE in §0.370** (`commitOf`, src/utils/forecastCall.js: the call typed, else closed plus the open commit deals closing this quarter, marked "est."; Jeff, 19 Dec: "One figure on both (Recommended)").
   (r) ~~**Reports' scorecard team activity ratio** divides each rep's activities by the selected rep's open deals (ReportsTab.jsx:3842, against :3855-3856's rep ratio); its rows by id since §0.362, what it divides by not changed (Low).~~ **DONE in §0.370** (each rep's activities over their own open deals; a rep with none open is in no average).
   (t) **rebuild the Viewing bar** for Admins and Managers on the slice by app id, a feature: the old bar, src/components/ui/ViewingBar.jsx, was deleted in §0.368 — drawn nowhere, imported by nothing; tests/viewing-slice.test.mjs VS4 holds it off disk, so a rebuild starts fresh on the slice by app id (rep-deals Q5 A filed it; M).
   (u) ~~**an "N deals have no owner" note** where unassigned deals drop out of every member's figures (Reports' totals; rep-deals Q1 A and Q2 A: they count for nobody) (Low)~~ **DONE in §0.368** (Jeff, 18 Dec: "Reports line (Recommended)", then "Use "Closed won"": one line on Reports' Performance for an Admin or a Manager reading the whole company — "Closed won includes N won deals ($X) with no member owner — they count toward no one's attainment."; no figure changes; not on Sales Manager; what stays, "Left by §0.368" (f) and (j)).
   Next as docs/design/batch-plan/PLAN.md orders it — the harness hang check, prod ship 1, the B4, B5 and B6 browser checks, scoped run 1 and the dev push, then B7.

9\. **DONE in §0.410**: **Batch 4b-4: the settings lists records name by an entry's id** (docs/design/links-batch-4b3/ANSWERS.md Q16, 1 Nov: "the Dispatch rows naming settings entries: their own batch, 4b-4"; re-filed 14 Dec when item 1, batches 2, 3 and 4b, left this list — batch 4b-3 built and shipped 4 Nov without it). Seven lists that records name by an entry's id, with built-in ids every org shares — `dispatchSkills`, `dispatchCerts`, `dispatchTrades`, `dispatchBlockTypes`, `dispatchPropertyTypes`, `buyerPersonas`, `productTypes` — stand outside the links rule: none is in `SETTINGS_LISTS` (src/utils/linkIds.js:295), and tests/settings-links.test.mjs S12 holds each as '4b-4' (:287-289). A time-off block's type is checked as a link since §0.322 (_links.mjs `blockTypesInOrg`); the other six are not. To build: a link a write names anew to one of their entries is one of the org's (a held one never asked again), each list's shape checked (`listShapeRefused`), and a delete of an entry refused while a record holds it, naming them; S12's seven holds moved onto the rule. With it: "Left by §0.322" (a), the time-off types' shape, and "A deleted job template or type leaves plans naming it" (both §4.4) (Medium; about one session).

---

## 2. Waiting on Jeff

### 2.1 Checks and setup only Jeff can do

- **Whether the Accelerep Test org's own Anthropic key still works** (Jeff,
  8 Oct: "add updating the anthropic keys to the to-do list"; re-read 14
  Dec). Since §0.293 an org's own key is the only key the app sends; the
  site's `ANTHROPIC_API_KEY` is read by nothing, and its removal from both
  Netlify sites is §4.6's ("Left by §0.293", (a)). The Test org's key
  (BYOK, Settings → Features & AI, installed 15 Sep) has not been checked.
  A key an org brings must be scoped to a workspace. To check: "Explain this
  deal" on one of its deals (its audit row keeps Anthropic's words); the
  Features panel's key check says a refused key, but whether it shows an
  unscoped one was not read (the guide's secrets rules).
  - Source: §0.141; handoff §5 (16 Sep); 8 Oct.
- **QuickBooks setup, before the export can be built (§3.2).**
  - In the Intuit developer portal: an app with two redirect URIs, and a
    sandbox company:
    - `https://accelerep.netlify.app/.netlify/functions/quickbooks-oauth-callback`
    - the same path on `https://salespipelinetracker.com`
  - On BOTH Netlify sites: the app's Client ID and Secret as environment
    variables (suggested: `INTUIT_CLIENT_ID` / `INTUIT_CLIENT_SECRET`).
  - Then tell Claude the variable **names**, never the values.
  - Source: §0.149; handoff §5 (16 Sep).
- **Netlify variable hygiene** (3 Oct, from Jeff's screenshots):
  - (a) On the dev project these are not marked secret: `CLERK_SECRET_KEY`,
    `DATABASE_URL`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`,
    `INTERNAL_API_SECRET`, `SETTINGS_ENCRYPTION_KEY`, and the empty
    `MICROSOFT_CLIENT_SECRET`. Prod's flags were not seen.
  - (b) No code reads `GOOGLE_REFRESH_TOKEN`. Delete it from both projects.
  - (c) No code reads `INTERNAL_API_SECRET` since §0.418. Delete it from both
    projects once that is on production; until then production's two senders
    still answer it.
  - Source: §9.
- **Twilio SMS.** It works with no code change the day a site has three
  things: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_FROM_NUMBER`,
  and an A2P campaign that reads Approved (Twilio: Trust Hub → Registrations →
  A2P 10DLC Campaigns; the brand is already Approved; 972-526-0638).
  - Until then each text attempt is recorded on the job as "SMS not
    configured on this site".
  - Source: §9; handoff (10 Sep). As recorded.
- **Karen's 8:00 AM task emails do not add up.**
  - They were sent near 08:00 UTC, though her rows ask for 08:00 Chicago
    (13:00 UTC).
  - Next read: one email's own headers (Date / Received), or Resend's log.
  - Source: §0.158 (2 Oct), as recorded.
- **Prod's Jobs tile.** Settings → Jobs → Report delivery "ok" has not been
  observed on prod; the delivery itself is proven. Handoff §5 (16 Sep).
- **Whether both sites can read a Google calendar connection** (read 10
  Oct; re-read 14 Dec). Dev and prod share one database, so a calendar
  connection made on one site is read by the other. If the two sites'
  `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` or `SETTINGS_ENCRYPTION_KEY`
  differ, the other site's reads fail with no message and show an empty
  calendar (§4.4). Not checked: the Netlify reader shows no variables.
  **Jeff's step:** confirm the three are the same on both Netlify sites
  (compare them there; never paste the values).
  - The consent screen is published and its branding verified (11 Oct,
    Jeff's screenshots), and all three of Jeff's connections were
    reconnected after the publish (11 Oct, SELECT only,
    `user_calendar_connections.updated_at`). Google's verification of the
    app is §2.3's.

### 2.2 Around the next ship to prod

- **The full mutation-harness run on the tree that ships — run for the
  forty-fourth ship 4 Nov on `80b21fb`, 4,183/4,183 caught (state §0.229),
  and for the forty-fifth 5–6 Nov on `b5880ec`, 4,301/4,301 caught (state
  §0.233), and for the forty-sixth 15–16 Nov on `fba41c1`, 6,104/6,104
  caught (state §0.251; only docs since), and for the forty-eighth 2 Dec on `c42c5ac`, 8,145/8,145 caught (state header; only docs since), and on `27a0dd6` 8 Dec (§0.334-§0.339, on dev since 10 Dec inside `8992b24`), 9,067/9,067 caught (state header) — §0.340 (`af9790a`) came after it; and for prod ship 1 15 Dec on `8992b24`, 10,072/10,072 caught (§1 item 7; in a copy, on the §0.357 harness); each later ship needs its own on the tree that ships** (guide §18b23 part 4; Jeff, 27 Oct: "the full
  run before each prod ship"): since §0.212 a batch runs its scope (`node
  scripts/mutate-scope.mjs`), and every entry (`node
  scripts/mutate-import.mjs`, 4 h 06 min on 27 Oct, 8 h 01 min on 4 Nov, 8 h
  50 min on 5–6 Nov, 18 h 02 min on 15–16 Nov) runs
  before each ship. §0.209-§0.211 were each graded by a full run (§0.208 by
  its 3,139 older entries run on its step G's build in four slices and its
  own seven pre-run on the final tree — no full run on its final tree);
  §0.212 and §0.213 by their scopes alone until then; §0.208-§0.229 together
  by the full run of 4 Nov before their ship, on `80b21fb` (4,183/4,183
  caught, exit 0 — state §0.229); §0.230-§0.233 by their one scoped run
  (5 Nov, 3,428/3,428) and the full run of 5–6 Nov before their ship, on
  `b5880ec` (4,301/4,301 caught, exit 0 — state §0.233). The run on
  `5a4665a` (15 Nov, 6,104 entries) was stopped at 950, all caught: about
  35 s a mutant, some 70 h (Jeff: "Stop, speed up first"); since §0.251
  a mutant's SUITES take about 9.9 s, not 35.4 s (guide §18b126). The full run on `fba41c1` (15–16 Nov,
  every entry) came back green: 6,104/6,104 caught after a printed green
  baseline, exit 0, 18 h 02 min, about 10.6 s a mutant (state §0.251) —
  it grades every batch since the forty-fifth ship, §0.234-§0.251
  (§0.247-§0.251, each committed "harness deferred", by it alone); only docs since, so it stands as the run before
  the dev push — pushed to dev 16 Nov (`321143f..87c2e23`, Tests GREEN),
  SHIPPED 16 Nov, the forty-sixth ship (`6d8fecb..a73c618`; only docs after
  the run) — and the full run before the ship.
  For `8992b24` (prod ship 1): its full run GREEN 15 Dec (10,072/10,072, exit 0) — §1
  item 7 (batch-plan ANSWERS.md Q1).
- **§0.236's TEST data in Accelerep QA, Jeff's to clear if he wishes** (its
  browser check, 9 Nov — state §0.236): on the deal "TEST §0.209 deal", a
  team note "TEST 0.236 note from tab A", Next Steps "TEST 0.236 saved from
  the stale tab", its stage Qualification (was Discovery) with one history
  entry; the contact "TEST Undo 0236", unassigned.
- **§0.234's TEST values in Accelerep QA, Jeff's to clear if he wishes**
  (its browser check, 9 Nov): Settings → Company profile — display name
  "TEST Branding Co", "1 TEST Way", Austin, TX 78701, 512-555-0134,
  support@test-branding.example. Cleared, QA's quotes print its Clerk
  name, "Accelerep QA". QA's stored Edit brand still holds the old
  preset's "Accelerep" name and contact line, read by nothing; its next
  brand save drops them.
- **§0.211's TEST records in Accelerep QA, Jeff's to delete if he
  wishes** (its browser check, 27 Oct — state §0.211): the member
  "TEST Profile Rep" (a Sales Rep with no email and no login; title
  "TEST Title B", phone "TEST 555-0102", on "TEST Team West", reporting
  to Bob Russell — since §0.212's check, to TEST Profile Manager) and the
  teams "TEST Team East", a second "TEST Team East" and "TEST Team West",
  no manager (West's list holds TEST Profile Rep). Karen's title and phone
  are back as they were.
- **§0.212's TEST record in Accelerep QA, Jeff's to delete if he wishes**
  (its browser check, 27 Oct — state §0.212): the member "TEST Profile
  Manager" (a Manager with no email and no login); TEST Profile Rep reports
  to it, by id.
- **§0.209's and §0.210's TEST records in Accelerep QA, Jeff's to
  delete if he wishes** (their browser checks, 23 Oct — state §0.209,
  §0.210): "Tara Other", "Tia Linked", the call "TEST §0.209 pane check
  call", "TEST §0.209 deal", the document "Anadarko Tear Sheet" (linked
  to "TEST Undo, Inc." and the TEST deal), "TEST §0.210 won deal"
  ($2,000, Closed Won, on "TEST Undo, Inc."), "TEST Undo, Inc."'s
  segment SMB and vertical market Energy, Tess `id_test_tess_b`'s
  persona Champion, and the four merge logs (`reversed`). Nothing else
  in QA changed: all four merges were undone, and QA holds no
  merged-away row.
- **The census of the merge logs: its two stop counts ran before the
  forty-third ship; its third count, for Jeff and not a stop, was not
  run** (§0.207's design, as amended — the census was its gate order's
  step 4; run 18 Oct, 18:56:02 UTC, SELECT, counts only: UKG holds 10 logs
  still 'merged' and no other org any, and every column of the second
  count is 0, so the ship went ahead — the state header's forty-third ship
  record). The census is two SELECTs — read only, counts only, scoped to
  `merge_log`, each naming its host in its first line of output (the
  ad-hoc DB script): the logs still 'merged', by org; and, among their
  rewrites, by org, the id and name rewrites with no `newValue`, the list
  rewrites holding a row with no `new`, the lift rewrites holding a row
  with no `old`, and any rewrite of another kind. Expected: 0 in every
  column of the second. Any other answer stops the ship and is reported.
  Reasoned from merge.mjs's restores, not run: an id, name or list
  restore compares each row with the value the merge logged, so a value
  missing there would make its restore match nothing and read as kept —
  safe, but the count would be wrong; a lift row with no `old` is not
  safe: its restore still matches a deal standing where the lift put it
  and writes the deal's account id, account name and Site Name empty.
  Such logs would need a design. A third count, for Jeff and not a stop
  (the second re-check's completeness lens, 18 Oct; reasoned, not run):
  of the logs still 'merged', by org, those whose account merged away is
  a site now and whose merge moved a deal off it (a deal id rewrite, a
  lift row, or a deal name rewrite from its name to another); those whose
  survivor a lift made an account (a top-level account merged into its
  own site) that holds a deal by id other than those the merge's deal id
  rewrite moved there from the account merged away (those go back to it
  while it is no site; while it is one, the log is in the first count);
  and those whose survivor, a site at the merge, was sent another tier
  (`resolvedFields.accountTier` — the API's alone; the merge window sends
  none) and holds such a deal — at most the Undos in which the deal rule
  would leave a deal where it is rather than put it on a site (Jeff, 18
  Oct: "Leave such deals and count them"; UKG's 6 deals on sites, §2.4).
- **Reload every app tab opened before the forty-ninth ship** (Deployed: prod
  23:14:41 UTC 15 Dec — §0.320-§0.348; it covers the forty-sixth's, below:
  prod 18:05 UTC 16 Nov — §0.234-§0.251, each on dev from the push its
  section records; it covers the forty-fifth's, prod 15:19 UTC 9 Nov —
  §0.230-§0.233, on dev from 09:30 UTC 5 Nov — the forty-fourth's, prod
  17:55 UTC 4 Nov — §0.208-§0.229, each on
  dev from the push its section records — the forty-third's, dev 20:48 UTC, prod 20:51 UTC, 18
  Oct, the forty-second's, 17 Oct 18:36 UTC, the forty-first's, 17 Oct 13:06
  UTC, the fortieth's, 16 Oct 15:03 UTC, the thirty-ninth's, 16 Oct 03:28
  UTC, the thirty-eighth's, 15 Oct 17:59 UTC, the thirty-seventh's, 15 Oct
  01:30 UTC, the thirty-sixth's, 14 Oct 12:59 UTC, and the thirty-fifth's, 13
  Oct 20:25 UTC, too): an older tab keeps the screens from before §0.199,
  §0.200, §0.201, §0.202, §0.203, §0.204, §0.205, §0.206 and §0.207 — the
  task rail's completion, a New Job's copied links, the task popups, the
  Technicians form's login picker, the member profile page's save, the Sales
  Manager tab's quota board, claims list, SPIFF board and forecast ledger, a
  saved report's Pin, the backup page's import window, the Fiscal year page,
  and the Accounts and Contacts tabs' lists among them. A tab opened before
  its site's §0.234-§0.251 deploy and not reloaded keeps the screens from
  before them (what each keeps not read for this record). A tab opened before
  its site's §0.230-§0.233 deploy and not reloaded keeps the in-tab layers
  from before them: an Escape closes the rail or window under a layer, and
  App's letter and number shortcuts fire under one. A tab opened before
  its site's §0.208-§0.229 deploy and not reloaded keeps the screens from
  before them: among them, its settings saves send no revision token, which
  the server takes unchecked (§0.224, Q6), so it can still put back a list
  another save changed. A tab opened before its site's §0.207 deploy and not
  reloaded keeps the old screens: no Undo after a merge and no Past merges,
  the merge screens still saying merges are fully reversible, its lists with
  no overtaken-answer guard, and its merge hook's own `merge` audit row
  refused by the audit-log POST (403; read in code — not shown on screen; the
  server's `account.merged` / `contact.merged` row is written as before). A
  tab opened before its site's §0.206 deploy and not reloaded keeps the old
  lists — merged-away accounts and contacts listed — and there a Select all +
  Delete takes the listed merged-away records with the rest. Contacts go by
  the one-request clear when it is an Admin's, the list holds every contact
  of the org (All, no search) and none is kept for an open deal; otherwise
  one request each. Accounts (an Admin's) go one request each. Their merges'
  Undo is then refused (§0.207: "… was deleted after this merge …"), and the
  delete's Undo brings them back as live records — their merges' Undo refused
  again, "… is no longer merged into …" (each re-post carries its merge mark,
  but neither POST stores it — `sanitize` in accounts.mjs and contacts.mjs
  has no merge field; §4.2 files the accounts' half). An older tab's Save
  quotas answers 200 and stores no quota (the server keeps the stored
  figures), and its claim Approve still re-sends the whole claim as loaded (a
  stale copy can put back what another save changed — what §0.204's Approve
  no longer does). Its forecast call re-sends the rep's whole cached row —
  when the cached team is no longer the rep's stored team and has been
  deleted since, it now answers 404 "That team is not in your organization —
  pick one from the list.", its call not stored (a deleted team the rep still
  holds is taken, as before), and a team or a name changed since is put back
  as before (never the pins: the server keeps them); its Pin from a window
  whose pin list still holds a report unpinned in another window and deleted
  since is refused, with no re-read, and so is every later Pin and Unpin
  there until a reload — but an Unpin of that report itself, which drops it
  (a stale list that names only live reports is taken, and puts back the ones
  unpinned elsewhere, as before); its import window closes on an accepted
  restore's answer and reads only "Import failed" on a refused one, so
  nothing the restore says is read. Reload, then strike this.
- **CLOSED 15 Dec — Jeff looked, on PROD after prod ship 1: "all good on ineos
  and arkema".** Jeff's own look on PROD: "ineos" and "arkema" in New Contact →
  Company and New Deal → Account (the pane check used made-up rows, not UKG's).

- **CLOSED 15 Dec — every open deal of every org is scored (74 of 74, read in the database, SELECT only): the nightly pass did it; no Train now or script is needed.** **Deals show no win chance until they are scored** (§0.256, 17 Nov — Jeff
  decides at the ship): a deal is scored when it or an activity on it is
  saved, by an Admin's Train now (Settings → Sales process → Deal scoring),
  or by the nightly pass — which runs on prod only, and only once §0.256
  ships. Until then the dot, the "Win %" column and meeting prep show
  nothing for that deal (the health score showed for every deal). On dev it
  is so until each org's Train now. Recommended: at the ship, Train now in
  each org Jeff uses (UKG, QA), or a one-shot scoring script over every org
  on his go (it writes only `deal_score` and `dealModel`).

### 2.3 Before selling

- **Google's verification of the calendar app** (10 Oct; from Google's
  documentation, not tried). Calendar access is a "sensitive" scope.
  - A published but unverified app shows customers "Google hasn't verified
    this app" and stops at 100 users.
  - Verification is done in Google Auth Platform → Verification Center. It
    asks for proof the domain is owned (Google Search Console), a short demo
    video of each permission in use, and a written reason for each. It can
    take days to weeks.
  - Recommended: submit once §3.6's real Google meetings are built (the app
    was published 11 Oct). That work adds the events permission, and one
    verification then covers both.
  - Before it, `accelerep.netlify.app` will want the domain proof
    `salespipelinetracker.com` has (a Search Console URL-prefix property,
    verified 11 Oct by a TXT record in Netlify DNS — keep the record: Google
    re-checks it).
- **Clerk's membership cap.**
  - Production's default limit has not been read; only the dev key is on
    this machine. At 5, a customer's sixth invite fails.
  - The Seat usage page no longer says 50 seats (removed in §0.168); it reads Clerk's own limit for the organization. Clerk allows up to 20 without the B2B
    add-on, unlimited with it ($100/mo).
  - A pricing decision. Source: §0.153.
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q102): sell to 20 members per organization at first, and buy Clerk's B2B add-on the day a signed customer needs more; no cost until then. Two steps of Jeff's remain: read the Production instance's default member limit, and set each customer organization's limit in Clerk.
- **Clerk Production instance migration** (on hold: a dedicated block, not a
  mid-session task).
  - Both sites run the Development instance's keys.
  - A Production instance means new org ids. Every org-scoped row is orphaned
    unless an `org_id` sweep is planned before the cutover.
  - Jeff, 30 Sep: "there are no live users". Whether any existing data is
    kept, or the start is clean, is his to confirm.
  - Second question: should dev and prod keep sharing one Neon branch? (Its
    own item below, since 15 Oct.)
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q61): no — dev moves to a Neon branch of its own before the first paying customer, and prod keeps `main` (its own item below).
  - Source: §9, as recorded.
- **One login, one technician, held by the database** (§0.201's review; Jeff,
  14 Oct: "Do it before selling" — the others offered were "Do it next" and
  "Leave it as is").
  - The rule is a read before the save (`loginOf`,
    dispatch-technicians.mjs): `dispatch_technicians` has no unique index on
    `(org_id, user_id)`, so two saves at the same moment linking one member
    to two technicians both land.
  - An Admin's restore checks only that a login is a member's: a hand-built
    file can land a technician holding a login another technician holds, and
    keeps a restored job naming itself as its follow-up or parent. The app's
    export has no Dispatch section, so only a hand-built file reaches either.
  - Then the member's sign-in resolves to whichever row the database returns
    first (`_techScope.mjs`, no order): their jobs may be another
    technician's, or none — within the org only.
  - Today: one linked technician across every org (the census, 14 Oct), so no
    duplicate.
  - The work, a batch of its own: a read-only SELECT for duplicates; an
    additive partial unique index (`WHERE user_id <> ''`) applied by an apply
    script to the shared database and the test database; its 23505 answered
    as the 409 the read gives; the restore clearing a login another
    technician holds, and a job's link to itself. A schema change on the
    shared database: Jeff confirms the apply step.
- **A scalability check** (Jeff, 15 Oct: "how many users it can support").
  Not measured. The likely limits are the app's design, not its user count:
  - screens that load a whole list into the browser — the list hooks for
    tasks, deals, contacts and accounts read whole lists (whether the server
    pages any of them is not yet checked);
  - the nine scheduled jobs (six when this was filed), each sweeping every org — a run grows with orgs
    and data against Netlify's time limit for a function;
  - plan limits and cost — Clerk (monthly active users; members per org, the
    item above), Netlify (function calls), Neon (compute, connections),
    Anthropic (AI requests per minute), Resend and Twilio (sending).
  - The work: set targets (orgs, users per org, records per org, peak users at
    once); a read-only scalability map first — every server call's query
    (paged, or a whole table?), every list screen, each scheduled job's work
    per run — ranked by risk; then, on a staging copy (a Neon branch and a
    Netlify branch deploy — never the shared database, never UKG), a
    data-volume test (one org filled to the targets, every screen and call
    timed), a load test (k6 or Artillery), and the scheduled jobs timed
    against many orgs.
  - Moving to AWS or Azure first: not recommended (15 Oct). Netlify's
    functions and Neon already run on AWS, the limits above move with the
    app, and the stack stays portable (Postgres behind Drizzle, plain Node
    handlers, Clerk anywhere). Revisit on a concrete trigger: a customer's
    requirement, cost, or a platform limit no redesign avoids.
  **Decided 15 Dec** for the targets (Jeff: "B"; batch-plan ANSWERS-2.md Q103 — not the recommended starter size): Growth — 100 organizations of up to 50 users and 100,000 records each, with 250 people online at once. The build reading in ANSWERS-2.md (proven on a separate test copy, never the shared database; 50 users is past Clerk's 20-member limit, so the load test stands in for members rather than making them; if the whole-list loads fail at 100,000 records, loading them page by page from the server becomes a step before selling) is Claude's, for Jeff to correct before the build. Still to do: the read-only scalability map, then the tests.
  **The map is DONE (24 Dec 2026): docs/design/scale/SCALE-MAP.md**, read in code and timed on made-up rows; nothing was run on Neon or Netlify. One org should work to about 15,000 records; at about 18,000 to 25,000 a list passes Netlify's 6 MB answer and an Admin, Manager or Dispatcher loses the screens that need it. Across orgs, the morning digest runs out of time first, at about 100 to 120 members who share an hour. The target needs 12 batches (its section 3), the first a schema step of Jeff's. **To answer before the build: its section 5, five questions, a recommendation on each.** Then the batches, and the load test on a separate copy (its section 4).
- **Separate the dev and prod databases** (Jeff, 15 Oct). Both sites share
  one Neon `main`, so a dev test, a bad migration or a seed reaches
  production data — UKG's included, Jeff's real work data. Recommended: prod
  keeps `main`; dev moves to a Neon branch of its own (a branch copies the
  data as it stands), dev's `NETLIFY_DATABASE_URL` pointed at it; a schema
  change then applies to dev first and prod after. Decide with the Clerk
  Production move above (its new org ids orphan rows either way). Before
  customers, also: confirm a point-in-time restore works (Neon offers it; not
  yet tried), and add error tracking and alerts.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q61): yes, before the first paying customer — prod keeps `main`; Jeff creates a Neon branch for dev and points the dev site's database setting in Netlify (and the local .env) at it, and from then on every schema change is applied twice, dev first. Waits on: the batch plan's step 114. The point-in-time restore check and the error tracking above are still to do.
  **Decided 15 Dec** for the error tracking and alerts (Jeff: "A"; batch-plan ANSWERS-2.md Q101): Sentry, on its free tier to start, for the screens and the functions alike, upgraded as the volume grows; its current plan and prices are to be checked before signing up, and error reports can carry customer data, so it must be set to strip it. Waits on: the batch plan's step 111 (Error tracking and alerts).
  **BUILT in §0.450 (24 Dec 2026), and off.** It sends nothing until a site has `VITE_SENTRY_DSN`. Jeff's steps, in this order, none of them holding a push:
  1. sentry.io, the free **Developer** plan, storage in the **US** (it cannot be changed later), two-step sign-in on.
  2. **Projects → Create Project → React**, high-priority alerts, named `accelerep`; copy the DSN (**Project Settings → SDK Setup → Client Keys**).
  3. **Settings → Legal & Compliance**: accept the Data Processing Addendum. **Project Settings → Processing → Security & Privacy**: Prevent Storing of IP Addresses on. **Inbound Filters**: browser extensions, web crawlers, localhost.
  4. Netlify's **dev** site → Environment variables: `VITE_SENTRY_DSN`; do NOT tick "Contains secret values" (it is meant to be in the page, and Netlify stops a build that finds a marked value there). Deploy again.
  5. Tell Claude: one test error on a page and one in a function; two emails should arrive.
  6. The privacy policy's words (below) with Q109's legal review; then the same key on the **production** site, and an alert for the environment `salespipelinetracker.com`.
  **The policy words, proposed, nothing changed yet** (public/privacy-policy.html). §5.1: "**Sentry** — receives a technical report when a page or a server function fails: what failed, where in our software, the website, and your organization's internal ID. It holds no records, names, email addresses or message contents." §2.4: "When a page fails, your browser sends the error report to Sentry directly, so Sentry's servers see the connection's IP address and browser type. We instruct Sentry not to store the IP address." §6: "Error reports are kept by Sentry for 30 days on our current plan." (check it on the account first). They go live before the production key.
- **Netlify stops taking deploys in this app's function style on 1 July 2027** (`export const handler`, "Lambda compatibility"; read on its docs, 24 Dec 2026). It names a package, `@netlify/aws-lambda-compat`, that keeps the handlers as they are. A batch of its own, well before then.
- **New customer onboarding flow; billing integration.** §9, as recorded.

### 2.4 Decisions

- **§0.207's defaults** — **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q33): all kept, none vetoed; nothing in the app changes. The limit of 50 on Past merges, in the list below, was asked on its own and kept too (Q32 A). As filed, Jeff's to veto (not asked; each built in by
  the design, its amendment, the review or the fix rounds). What the
  batch's rounds listed back to him is answered, each built or filed
  (state §0.207): his second set (18 Oct, after the second fix round) —
  "Leave such deals and count them", "New words", "Yes, both", "Accept
  the limits" — and his third (18 Oct, after the last fix round): Past
  merges' confirm in his corrected text ("Use the corrected text"), and
  the deals the Undo leaves where they are — by name alone, or a site's
  own from before the merge — as built ("Ship as is, file the edge"; the
  name-only case filed for batch 3, §4.7 — accepted and closed 15 Dec, Jeff: "A", batch-plan ANSWERS-2.md Q27). The defaults:
  - Past merges' Undo asks first, in the app's confirm, not red; a done
    Undo says so (the toast's in a notice that clears itself, Past
    merges' on its own row); Past merges shows the latest 50 merges of a
    kind ("Showing the latest N merges.", no paging — §4.7); the refusal
    "…already been reversed." reads "…already been undone.";
  - the five list loads' overtaken-answer guard, and the review's same
    guard on Past merges' list and both scans; the merge windows' default
    survivor set when they open, never on a list read again;
  - four sentences the approved tables did not cover: "One of these
    records changed while the merge was being undone. Please try
    again."; "Merged “X” into “Y” — its Undo is under Past merges on this
    page." (a merge whose answer names no log id); "Past merges did not
    load — …"; and the house's "You do not have permission to make this
    change." for a merge refused 403 — with "Merge undone." where a done
    Undo's answer could not be read and no name is known (the two
    screens always pass one);
  - restored link rows stamped `updatedAt`, as the merge stamps them; two
    §0.206 harness names corrected;
  - the lifted survivor's parent and tier go back together or stay
    together — one edited since keeps the other (before the review's fix
    a parent went back beside a tier edited since);
  - the done words for one, "1 record was left as it is now." (his words
    give the plural alone), and the survivor counted in them once,
    whatever of it was kept — its owner with its id, its place, a phone
    and a website one record (the second re-check: a field is no record;
    the survivor once told to him with his third set, not asked);
  - the audit row's detail in the done words' sense — " · M linked
    records were left as they are now · kept: <fields>", M the linked
    records alone (the done words count the survivor too, once, when
    any of its fields was kept) — where it said "changed since, kept"
    of deals the deal rule held and places the parent rule kept, which
    nobody changed (the second re-check; told to him with his third
    set, not asked).
- **Field-level security, made real:** design questions before any code.
  See §3.3.
- **"Send to customer"** marks a quote Sent and emails nothing. Decided: a
  later feature. Wiring `quote-email.mjs` needs the Resend setup checked on
  each site. §0.155.
- **Schema changes, each additive and nullable, both databases, Jeff's go:**
  - an owner id on `spiff_claims` (§0.169 (d)) — **DONE in §0.367** (`rep_id`, text, nullable, and `spiff_claims_org_rep_idx`, by db/apply-spiff-rep-id.mjs: the TEST database 17 Dec, the shared database by Jeff, 18 Dec, read back: rep_id text nullable, its index valid, 0 of 9 claims holding an id; Jeff, 17 Dec: "Go (Recommended)");
  - `org_id` in `document_links_unique_idx` (§0.166 (2));
  - A unique index on `users`, on the org plus the name with whitespace
    collapsed, trimmed and lowercased. It closes the race §0.196 leaves: every
    check reads, then writes, so two writes at one moment can still make a
    pair. It cannot be built while any pair exists — none did when read 11
    Oct (SELECT only: 6 orgs, 23 members) — and Postgres's whitespace class
    differs slightly from JS's. Jeff, 9 Oct: "Record now, decide later".
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q62): add it with the other additive unique indexes, after prod ship 3, once a read-only count shows no pairs; Jeff runs the apply step, and a clash is answered with the same "name taken" message. Waits on: the batch plan's steps 75 (the code that answers a clash) and 95 (the apply).
- **Data changes, by Jeff's hand:**
  - The job editor's jsonb lists are stored as strings. The app reads them as
    arrays; SQL over the column does not. Rewrite the stored strings.
    §0.169 (a), corrected 5 Oct.
  - Any legacy `dispatch_jobs.priority` values. A read-only
    `SELECT DISTINCT priority` comes first. §0.109.
  - The legacy `job_heartbeats` DROP, both databases. Handoff, carried since
    the eleventh session.
  - The Accelerep Test org's 32 unowned demo deals: keep or clear. §0.151.
  - PROD, UKG: the empty "Shell - Port Allen" copy. It is a business unit
    under Shell with no sub-accounts, deals or contacts, beside the real
    site of that name, which has 2 contacts (SELECT 9 Oct). Jeff, 9 Oct: it
    is one sub-account of Shell. Merge the empty copy into the real one in
    the app.
    **Keep the site as the survivor** (read 11 Oct, merge.mjs): a merge
    re-points tasks, activities, dispatch rows and (since §0.198) deals by
    id, but contacts only by name, and both copies share the name. Archive
    the site and its 2 contacts keep its id and leave the survivor's People
    list. Since §0.198 (D22) a merge into a site also moves the deals of the
    copy merged away — by id, and with no id by the name only these two
    share — up to Shell, Site Name "Shell - Port Allen". This merge moves
    none: the copy holds no deal, and no UKG deal is named "Shell - Port
    Allen" (SELECT 12 Oct).
  - PROD, UKG: "INEOS WL Plastics - Bowie" sits under INEOS Pigments, not
    "INEOS - WL Plastics" (SELECT 9 Oct). UKG's 6 deals whose account is a
    site each want the site's parent as the account and the site as the
    Site Name. SELECT 12 Oct: each holds the site's own id; the sites stand
    straight under BASF (3), DTE Energy, OxyChem and Shell; 3 are open and
    3 closed; 2 have no Site Name. §0.198's D22 does not move them — it
    moves only the deals a move or a merge would leave on a site, and a
    delete's Undo moves no deal — so they
    stay until changed by hand (the deal window: pick the site's row in
    Account, which fills its parent and the Site Name, D5, then Save).
  - DEV (Accelerep Test, org_3BDQ): two names saved twice in two
    spellings, "INEOS"/"Ineos" and "TransMountain"/"Transmountain" (a
    designer's SELECT 9 Oct, not re-read). Merge each pair in the app.
- **The signal migration: ON HOLD.**
  - Jeff, 14 Sep: "leave things as are for now. I am not sure that is the
    direction I want to go". Build nothing from it unless he resumes.
  - If he does, the five questions in `docs/design/SPINE_COLLISION.md` §7 come
    first, then `docs/design/color-audit.md` §7.
  - Source: handoff §5.
- **Smaller calls recorded as his:**
  - the Price book panel's monospace money (match it, or leave it);
  - the stage pill and avatar palettes;
  - the header's "0 open deals" beside a won-only list, and a Closed Lost
    column on Funnel and Kanban (§0.119);
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q12): the Pipeline header describes what is shown: where the filter shows closed deals it counts and totals the deals in view and names them (for example "6 won deals · $1.0M won"); unchanged when only open deals show. Waits on: the batch plan's step 38 (Pipeline tab follow-ups).
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q13): Funnel and Kanban draw a Closed Lost column only when the Stage filter includes Closed Lost; the everyday board stays as it is. Not decided: whether a card may be dragged into that column (a move to Closed Lost opens the lost-reason window). Waits on: the batch plan's step 38.
  - editing a job in the Queue panel (the Jobs editor is the one place
    today, §0.118);
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q96): keep 'Edit job →' — every job edit goes through the Jobs editor, and the Queue panel gets no editing of its own. No change to build.
  - whether `email` stays self-editable on the profile;
    **DONE in §0.407** — **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q52): no, managed — a member's email is shown read-only as the sign-in identity and changed through Clerk; the profile panel's field becomes read-only. Waits on: the batch plan's step 60 (Settings Users profile page).
  - a Slack summary line for a bulk stage move;
  - whether the QA seed writes a history (§0.156).
  **Decided 15 Dec** for the stage pill and avatar palettes (Jeff: "B"; batch-plan ANSWERS-2.md Q18 — not the recommended keep): both move to the house style's palette, so members see new colours. The build reading is Claude's, for Jeff to correct before the batch plan's step 39 is built: a stage pill becomes the house pill (a dot in the house stage colour, `T.stages`, with dark text on the surface and a hairline border), its colour given by the stage's place in the org's list, Closed Won and Closed Lost keeping theirs; the avatars take the set Settings already draws (`AVATAR_COLORS`). **Still waits, 20 Dec:** the rest of step 39 is built (§0.375); the colours wait for Jeff to read this first.
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q120): no, leave it. The audit log keeps only real events; when a browser check needs the Approvals cards, it submits and decides a test quote in Accelerep QA. No change to build.
- **Two calls Jeff answered 14 Dec, kept here until built** (Jeff, 14 Dec:
  "I will take all the recomendations for the 17 questions"):
  - ~~who may own a deal (§4.6, the owner pickers; batch-plan ANSWERS.md
    Q16): the deal, contact, lead and account owner pickers offer Pipeline's
    rule (`repChoices`: every active Sales Rep and every member who owns a
    record of that kind the role sees) plus the viewer, as Accounts' Owner
    box (`ownerChoicesOf`) — so an Admin or Manager is offered when they
    already own one, or as themselves; a Sales Rep themselves only; a task's
    Assigned to every active member; a member already holding a record and
    off the list drawn as held (§0.320). Built for the deal, task, contact
    and lead pickers in B12c-B12f (§0.366, 17 Dec, pushed to dev 19 Dec; Automations'
    Assign to too — Jeff, 17 Dec: "Same as owner pickers"). Still to build:
    the other pickers in the plan's follow-ups A4; no account owner picker
    exists yet (follow-ups A2). Strike this once they land~~ **DONE in §0.368**
    (18 Dec, pushed to dev 19 Dec: the account rail's Owner by member id on the same rule,
    a Sales Rep herself alone — Jeff, 18 Dec: "Screen only, file it
    (Recommended)", the server not gated, "Left by §0.368" (c); every owner
    select in the app fed by the one composition, the SPIFF claim's picker
    named on its own rule — tests/owner-picks.test.mjs WIRING; the account's
    Assign Rep stays a typed label, rep-deals Q10 A);
  - whether the assignee of a teammate's task may complete it (a 403 when
    recorded, Sep; batch-plan ANSWERS.md Q15): no — a Sales Rep's Tasks list
    stays their own tasks and unassigned ones (tasks.mjs:107 as read 17 Dec), and a save of
    a task another member owns stays refused (`assertOwnership`,
    tasks.mjs:161); a Manager or Admin hands a task on with the Assigned-to
    picker (batch plan B12d, built in §0.366). Left: tasks.mjs's comment at that check
    (:157-160 as read 17 Dec) still calls it an open question — B12d's to
    rewrite, not done in §0.366 ("Left by §0.366" (s)). Strike
    this once it is.
- **Web leads and email** (§0.121 / §0.122):
  - ~~email to Admins and Managers on a new web lead~~ (**DONE in §0.430**: the card says to add a rule, Q74);
  - ~~a thank-you URL field on the web-form card~~ (**DONE in §0.430**);
  - custom form fields;
  - personal (per-rep) email templates;
  - templates on a lead;
  - sending from the app (a per-org sending domain, a project of its own).
  **Decided 15 Dec** for personal (per-rep) email templates (Jeff: "B"; batch-plan ANSWERS-2.md Q55 — not the recommended "Not now"): build it — each member keeps their own templates, which only they can change, shown beside the organization's in the template picker. The build reading in ANSWERS-2.md (only that member sees and uses them, not even an Admin; the picker shows the two under two headings; a new org-scoped list per member with a save rule of its own) is Claude's, for Jeff to correct before the build; where a member writes them, and what becomes of them when the member is deactivated or removed, are open. Needed before the batch plan's step 65, which may need a step split off for it.
  **Decided 15 Dec** for templates on a lead (Jeff: "A"; batch-plan ANSWERS-2.md Q56): yes, same as contacts — an Email button and the organization's templates on a lead, filled in from the lead's name and company, with the email logged on the lead. Needed before the batch plan's step 65.
  **Decided 15 Dec** for the email to Admins and Managers on a new web lead (Jeff: "A"; batch-plan ANSWERS-2.md Q74): use a rule, and say so on the card — no new email is built; the web-form card in Connected apps tells the Admin to add a 'lead created' rule that emails a typed address, which already works today. Needed before the batch plan's step 83.
  **Decided 15 Dec** for custom form fields (Jeff: "B"; batch-plan ANSWERS-2.md Q75 — not the recommended "Not now"): build it as its own feature — Admins add fields on the web-form card, and the answers are stored on the lead, in a new optional column, and shown in the lead window. The build reading in ANSWERS-2.md (each field a label, a kind, required or not, kept in that org's settings alone and drawn after the six; each answer stored with its field's label as it read that day; a visitor's answer a stranger's text everywhere it is drawn, exported or posted) is Claude's, for Jeff to correct before the build; which kinds, how many fields, whether rules, merge fields, webhooks and exports carry them, and what becomes of stored answers when a field is removed are open. Needed before the batch plan's step 83, which may need a step split off for it.
- **Notifications off in every org but the real UKG — planned, NOT applied**
  (Jeff, 29 Oct: "turn off notifications for all users in all environments
  except the UKG one", then "Not now"). A read-only map (a workflow, five
  readers and a critic) found 39 paths and where each is switched; a SELECT
  census (counts only) found 19 members outside the real UKG
  (`org_3CwnbloUXZQl0e6KtDhXFXRK8UD`, kept on; the dev-instance "UKG"
  `org_3B8Tg9…` goes off too — Jeff: "Off too"), 17 of them never having
  saved a setting, so every alert that defaults on is on. The plan, dry-run
  checked (27 writes, one transaction, each guarded on the value read, a
  snapshot of every old value first; it refuses if UKG is in it): each
  member's `profile.notificationPrefs` — the 19 keys the senders read, and
  any other stored — set `enabled: false` (its mode kept), and
  `profile.smsNotifications.enabled` false; Slack `enabled: false` in two
  orgs (the webhook kept); customer notifications, the one sending
  automation and the one outbound webhook in Accelerep Test; four scheduled
  report deliveries. The script was in the twenty-fourth session's scratch
  folder (`notif-off.mjs`); the write was stopped by the permission check,
  and Jeff chose not now. Not reachable by data: the in-app bell and
  popups, a report's Send now, a quote sent by hand, Clerk's own emails and
  texts; and a member added later starts with every default-on alert on (a
  code change — an org-level switch — if wanted). Env switches
  (`JOBS_ENABLED`, `RESEND_API_KEY`, `TWILIO_*`) are per site and would
  stop UKG's too.
- **UKG's accounts and deals that break the house tier rules** (batch 3's
  census, 29 Oct, counts only — docs/design/links-batch-3/ANSWERS.md): 12
  accounts stored as tier `account` under an `account` parent (D3: a
  sub-account ranks below its parent), and 6 deals linked by id to 6
  sites (D22: a deal stands on an account, its site as Site Name) — three
  open, three Closed Lost. Both are likely legacy rows the code already
  names: src/utils/accountParent.js's header counts 13 tier-'account'
  rows under an account at its read of 12 Oct (stored before the rule,
  kept until moved), and accounts.mjs says "UKG's deals on sites stay
  until changed by hand" (from before D22's lift, §0.198). Whether
  today's twelve and six are those rows was not read (a SELECT of their
  ids and created dates would say). Nothing changes them; batch 3d's merge refusal (Jeff, 29 Oct,
  Q8: "Refuse it") would refuse a merge that moves one of the twelve.
  Jeff's data decision: leave them, or fix each by hand (how each screen
  would re-fit them is not read yet — read before advising a fix).

---

## 3. Plans

### 3.1 AI deal scoring — what remains (7 Oct; re-read 14 Dec)

The page: **https://claude.ai/artifact/78C6dQQPC6mLSJCrjREBoE** ("Deal Scoring
Roadmap"). Built and shipped: batch 1, the Admin's model choice (§0.238), and
the close-date history (§0.239), in the forty-sixth ship, 16 Nov; batch 2, the
win chance that learns and Claude explaining it (2A-2C, §0.256-§0.258), and
batch 3's first part, the next-step log and meeting prep (§0.259), in the
forty-seventh ship, 18 Nov. The four decisions of 9 Nov were each answered the
Recommended and are built (docs/design/ai-scoring/ANSWERS.md).

**Batch 3's comparisons from past wins** (docs/design/deal-score/DESIGN-3.md
R3; re-read 14 Dec). They wait on an org's 10 won deals with a history
(`COMPARE_WINS`, src/utils/dealScore.js); Settings → Deal scoring counts them.
No org had one such won deal on 17 Nov. Then:

- Compare an open deal with the org's won deals at the same stage, and find
  where it falls furthest short.
- Find activity patterns that came before wins (e.g. a demo, then a proposal
  within a week).
- Claude writes a plain suggestion naming this deal's people and dates.
- Rank by what the next-step log has seen precede progress, saying it is
  correlation, not cause.
- Shown in the deal window's AI read and in meeting prep. Home's next steps
  come with them.

### 3.2 Quote → job → invoice: what remains (from §0.149 / §0.150)

- **The QuickBooks export.** It waits on §2.1's setup. The `invoices.quickbooks_*`
  columns are waiting. The build is one endpoint pair (start / callback, the
  calendar-oauth shape) and a per-invoice "Send to QuickBooks".
- **An invoice PDF** (Jeff, 30 Sep: "we should also be able to generate a pdf
  of an invoice"; `quote-pdf.mjs` is the pattern), and an invoice email.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q111): build both, the invoice PDF and the invoice email, after prod ship 4 with the other optional features, in the plan's order. Waits on: the batch plan's step 121 (Feature: invoice PDF and email).
- **DONE in §0.441**: **A deep link** from the quote card to its job.
- **DONE in §0.442** (the terms; the tax rate in §0.241): **Per-org defaults** for tax rate and terms. The quote's default tax rate
  is built (§0.241: Settings → Quote templates & branding → Defaults,
  `quoteDefaults.taxRate`, filled on each new quote), and an invoice made from
  a quote's job takes that quote's rate. Still open: an invoice whose job came
  from no quote is rated 0 unless the request names a rate (invoices.mjs:147-155);
  terms as before — the quote's, else `DEFAULT_PAYMENT_TERMS`.
  **Decided 15 Dec** for an invoice whose job came from no quote (Jeff: "B"; batch-plan ANSWERS-2.md Q91 — not the recommended "Yes, org default"): no — it keeps no tax unless a rate is named. The build reading is Claude's, for Jeff to correct before the batch plan's step 98: nothing changes in what is built, whatever the org's default rate, and this part is closed as decided. The per-org default terms are built in §0.442.
- **Sales tax batch B: the rate by the customer's address** (Jeff, 9 Nov:
  "add sales tax calculation to quotes to our to do list"; designed and
  answered 10 Nov, docs/design/sales-tax/DESIGN.md, ANSWERS.md, RESEARCH.md;
  re-read 14 Dec). Batch A is built and shipped (state §0.241; guide §18b124;
  the forty-sixth ship, 16 Nov): tax on quotes with an org default rate
  changeable per quote, taxable per product and line, an exempt switch
  prefilled from the linked Dispatch customer, carried to the job's invoice.
  Batch B is the address lookup on one Zip-Tax account. It waits on Zip-Tax's
  three written answers (Jeff's to get).
- **A tax rate with three decimal places cannot be stored** (§0.241, 10 Nov): `quotes.tax_rate` is numeric(5,2), as `invoices.tax_rate` is (db/schema.ts:657, :708; re-read 14 Dec); the screens refuse a third place in words (`taxRateFromInput`, src/utils/quoteMoneyRows.js) and a request straight to the API has it kept to two (`cleanTaxRate`, src/utils/quoteTotals.js). Real US combined rates carry three (8.875%), and batch B's lookup returns them. Batch B must decide; widening the column is a type change, not an additive one — Jeff's go, both databases. Low until batch B.
- **DONE in §0.409**: **The dead `priceBookProducts` key.** Drop it from both settings.mjs halves.
- **DONE in §0.156, its last words in §0.441**: **The quote Activity list** is derived from the current status, so earlier
  steps vanish. The audit log is the real history. §0.150, as recorded.
- **DONE in §0.442**: **The Invoices table's fixed grid** clips Total and Status at narrow widths.
  §0.150, as recorded.
- **DONE in §0.442**: **Quote templates** (§0.142; re-read 7 Oct, still so). A template carries
  no line items, and `DEFAULT_QUOTE_TEMPLATES` invents four ("SMB Starter —
  Annual · used 47 times · Bea Chen") that an Admin's Save persists.
  - Two jobs: a line-items editor, and an empty state instead of the
    defaults.
- **DONE in §0.441**: **The Quotes tab's own default tiers** (§0.158; re-read 7 Oct, still so).
  `DEFAULT_APPROVAL_TIERS` should be drawn from `DEFAULT_QUOTE_APPROVAL_TIERS`.

### 3.3 Field-level security, made real (5 Oct; Jeff chose the honest page first, §0.171)

- Per-field rules, enforced on the server, for the fields that exist. 14 of
  the old panel's 42 keys are columns.
- Every answer leaves a hidden field out: the six CRM reads, quotes, reports,
  exports, the public API, search and the email notifications.
- "Masked" needs a definition per field type. "Read" needs every PUT to keep
  the stored value.
- A batch with design questions before any code.

### 3.4 Manager-scoped settings permissions (design, §9)
**Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q21): Settings stay Admin-only, as today; the per-key design below stays parked.

- `PUT /settings` is Admin-only. If Managers should make limited changes,
  gate the save per key, not per request: tier the keys, and filter the
  existing read-then-merge per key.
- The audit row records which keys were accepted. AdminView's gating changes
  to match.
- The old sketch reused `rolePermissions`, which §0.171 removed, so the split
  needs a home of its own.

### 3.5 Larger features, each a session of its own (as recorded)

- **A quote in the org's brand** (Jeff, 9 Nov, the quote branding
  design's Q5: "File as one feature"; docs/design/quote-branding/DESIGN.md
  §2.2): Settings promises a look no output applies — Company profile's
  logo ("Your logo appears on quote PDFs…", CompanyProfileDetail.jsx:86;
  the page has no logo field), its brand colour (:88; nothing reads
  `companyBrandColor`) and its default quote header with placeholders
  (:120; nothing reads `quoteHeader`); Edit brand's colours, fonts and
  logo mark (`quoteBrand`, read only by the Settings screens) and its
  "Upload SVG…" button, which has no handler (EditBrandModal.jsx:365). The
  quote branding batch rewords those sentences to what is true; this
  feature makes them so — the logo uploaded and stored per org, the
  colours and fonts on the PDF and the preview, the header printed.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q111): build it after prod ship 4 with the other optional features, in the plan's order. Waits on: the batch plan's step 123 (Feature: quote brand look).
- **The tech mobile experience:** one dedicated mobile pass (Jeff deferred
  it). The SPIFF panel, desktop-only today, belongs in it.
- **E2E tests (Playwright):** a thin happy path. The hurdle is automating
  Clerk's sign-in.
- **Microsoft (Azure) OAuth and Yahoo Calendar:** deferred. Read 10 Oct:
  the code that reads Outlook meetings exists, offered only in the
  Admin-only Settings → Connected apps (Home and the profile's Calendar tab
  offer Google only). It passes Outlook's times on with no time zone, and
  Microsoft answers in UTC unless asked otherwise (its documentation; not
  tested), so Outlook meetings would likely show at the wrong hour. Yahoo is
  not read at all.
  **The Outlook question** (§0.242, 10 Nov): seven calendar sites read an
  event's day as the first ten characters of its `dateTime` (App.jsx:1275,
  which stores the day; MeetingPrepPanel.jsx; HomeTab.jsx ×3; TasksTab.jsx
  ×2) — Graph's default is UTC, with no Prefer header sent and no `isAllDay`
  read. tests/date-local.test.mjs names them as exceptions with their
  counts until a live check of an Outlook connection answers which day
  they should read.
- **DONE in §0.410**: (both are the org's lists, asked on a job's writes) **`dispatchJobTypes` and `dispatchTrades` settings panels.** `jobType` and
  `trade` are hard-coded and nothing branches on them.
- **DONE in §0.444**: **A dispatch job create in one transaction.** Today the New Job flow is three
  client writes (customer, location, job). It needs one server endpoint.
- **The dispatch board** (§0.134):
  - the day and month boards do not drag;
  - a drop cannot change the time;
  - **DONE in §0.444**: a crewed job dropped on Needs-a-crew is refused, not unassigned;
  - **DONE in §0.444**: `hoursThisWeek` is a load-time figure;
  - **DONE in §0.444** (all but a New Job landed under an unreadable answer since §0.286): `onScheduled` and `onHeld` leave `jobsRaw` stale;
  - no touch.
  **Decided 15 Dec** for the board's drags, times and touch (Jeff: "A"; batch-plan ANSWERS-2.md Q111): build them after prod ship 4 with the other optional features, in the plan's order. Waits on: the batch plan's step 122 (Feature: Dispatch board drags, times and touch).
- **Automations** (§0.124–§0.132):
  - a rule fires only when the job raises the signal;
  - ~~the webhooks vocabulary lists `task.overdue` and nothing fires it~~ (**DONE in §0.431**: off the list);
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q79): `task.overdue` is taken off the webhooks list for now, not fired. Waits on: the batch plan's step 84 (Webhooks screen, events and outbound edges).
  - `days_overdue` counts UTC days, like every deal signal;
  - ~~Update field and Send email keep typed inputs~~ (**DONE in §0.429**: Update field picks from the org's lists; an email's To stays typed, by §0.343);
  - ~~the Assign-to picker offers Technicians~~ (**closed in §0.429**: a task may be anyone's who is active and joined — the task rail's rule, §0.366).
- **Reports** (§0.135–§0.140):
  - the prompt interpreter's gaps: no "top N", no team or territory filter,
    no compare-to, and a quarter grouping reads as months;
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q111): close these gaps after prod ship 4, with the report schedule improvements below (recipients, the hour slot, the email, the next send time) and a Reports Pipeline filter. Waits on: the batch plan's step 115 (Feature: report schedules, prompt gaps and a Pipeline dimension).
  - schedule recipients are roster members only;
  - one hour slot per schedule;
  - the email is a table, not the chart, and names the cadence, not the time;
  - no "next send" time on the card;

### 3.6 The calendar: a real view, and real Google meetings (Jeff, 10 Oct)

Read 10 Oct (a workflow: three readers and a skeptic; the code at `c9d4b17`;
the database, SELECT only). Jeff asked whether, once the calendar items are
done, he can see his calendar on a day with no meetings, and add meetings to
it. Today the Tasks tab's Calendar view (beside List) draws one day, 8 am to
6 pm: Google meetings in green, timed tasks in blue, booked or not. Home shows
only a status line. No other item on this list adds a calendar view or a way
to add meetings. Nothing in the app adds a meeting to Google:
- the connection asks Google for `calendar.readonly`
  (calendar-oauth-start.mjs);
- the one add-event function (calendar-add-event.mjs) makes all-day events
  only;
- no screen ever sends it a request.

- **The view** (Jeff: "Build up Tasks → Calendar"):
  - it loads its own meetings for the day or week on screen. Today it reads
    what Home fetched: today and the next six days, after Home has been
    opened in that org;
  - a Week view;
  - all-day meetings drawn (today they are counted in "This week", not
    drawn);
  - the real last-synced time ("Synced · Google · 2m ago" is fixed text);
  - Home's meeting line links to it;
  - a block opens what it shows, and an empty hour offers a new meeting
    (nothing on the grid can be clicked today);
  - one clock for Google times: the grid places a meeting at the clock time
    in its own offset, Home in the browser's time, so the two can disagree.
- **Real Google meetings** (Jeff: "Yes, real Google meetings"):
  - a "New meeting" with a start and end time, a place and invitees, put on
    the user's Google calendar with invites sent;
  - editing and deleting follow it (Google's event id kept);
  - a success or failure message;
  - the Google permission widened from read-only to events
    (calendar-oauth-start.mjs), and that permission added on the Google Cloud
    consent screen (Jeff's step);
  - every connected person presses Reconnect once (today: Jeff's three
    connections, one per org);
  - decide who may add to a company calendar: calendar-add-event falls back
    to it with no role check today;
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q112): a member's own calendar only. There is no fallback to the company calendar for any role: a member with no calendar connected is told to connect one, and no event is written. Waits on: the batch plan's step 118 (Feature: real Google meetings).
- **A question for Jeff:** only the main (primary) Google calendar is read,
  100 events at most. Meetings kept on other Google calendars do not show; a
  calendar picker would fix it.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q113): not now. Only the main Google calendar is read, as today; a calendar picker is looked at again after real Google meetings ship.
- Its place in the order: docs/design/batch-plan/PLAN.md (the `3.6/…` items).
  **Decided 15 Dec** for when the view and the real Google meetings are built (Jeff: "A"; batch-plan ANSWERS-2.md Q111): both after prod ship 4 with the other optional features, in the plan's order. Waits on: the batch plan's steps 117 (Feature: Calendar view and Home's meetings) and 118 (Feature: real Google meetings).

---

## 4. Found, not fixed

### 4.1 Layers, Escape and the screen

- **DONE in §0.393 (the rail asks only while its document's org is on screen; twice was React's own second run of an effect in development): An open document rail asks for its versions in the org switched to**
  (§0.209's browser check, 23 Oct; observed twice, reproduced once):
  with a document's rail open, an org switch (the app's own, through
  Clerk) sends `GET documents?action=versions&id=<that document>` twice
  under the new org — each 404 (documents.mjs:262-271 finds no such
  document in that org), each logged "DB error 404". Nothing from either
  org is shown, and the server's org filter refused it, so nothing
  crosses — but the rail's load (DocumentRail.jsx:72-85, keyed on the
  document id and version, guarded only by `cancelled`) runs in the org
  switched to before the emptied lists close the rail. Why it runs twice
  is not read. Recommended: the rail closes on an org switch, as the
  lists do, or its load is taken with `requestOrg` / `stillOrg` (guide
  §18b68).
- **DONE in §0.403** (the notes popover removed): **Layers drawn that nothing opens** (tests/open-states.test.mjs records each
  in KNOWN; giving one a way in, or retiring it, updates KNOWN):
  - the notes popover: ModalLayer draws it, App's Escape and the order name
    it, and nothing has set `notesPopover` since c3842cf (12 Mar 2026), when
    the side detail panel replaced the pipeline table's notes and comments
    cells (§0.190 (b), 8 Oct, found by the guard's parse).
- **Home's meetings.** "Open prep" needs a deal no calendar event carries.
  The line under a meeting reads `ev.attendees`, which `calendar-events.mjs`
  does not return (it returns a count). §0.186 (c)'s remainder, 7 Oct.
- ~~**The deal modal is wider than a 1024-px window.** The History rows' ×
  goes off-screen. §0.177 (c).~~ **DONE in §0.372** (guide §18b186 rule 8).
- ~~**A selection outlives the view that made it.** A filter, the scope, a
  search or a smart view leaves rows ticked, and Delete (N) counts them.
  §0.179 (a).~~ **DONE in §0.374** (guide §18b188 rule 4; Leads in §0.373).
- **DONE in §0.403**: **The number-key shortcuts act behind "Unsaved changes":** pressing "1"
  re-aims "Discard and continue" at Home. §0.170 (i).
- **DONE in §0.403**: **The leave guard learns of an edit a render late.** Only an automated
  click is that fast. §0.170 (h).
- **DONE in §0.404**: **Popovers** (§0.127 / §0.128, as recorded):
  - the three integration row menus are fixed but not portaled;
  - `menuPlacement` should fold into `popoverPlacement`;
  - the menu card's height allowance is a constant (300);
  - RepPickerPopover and the status picker are not audited.
- **DONE in §0.404**: **Three dialogs on the legacy `.modal` class** (confirm, prompt, coaching
  note — the blocked delete is inline-styled; corrected 28 Oct by §0.213's
  docs check). The guide wants inline chrome. Since §0.213 the class clips
  and each use holds a box that scrolls (guide §18b103 rule 5). §0.136, as
  recorded.
- **Log from calendar is dead code.** Its state and two handlers have no
  caller. Wire it or remove it. §0.175 (a).
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q114): wire it, so a real Google meeting can be logged as an activity, built with the meetings batch. Waits on: the batch plan's step 118 (Feature: real Google meetings).
- **DONE in §0.403**: **A popup a checker opens while ModalLayer's crash notice shows is not
  drawn, and takes the Escape of the layers below it** (§0.200's review,
  read in code). After a crash in a layer the due checker starts a new
  round (since §0.185) and the reminder checker shows the next waiting
  (since §0.200), but LayerBoundary draws its notice in ModalLayer's place
  until the notice is dismissed; App's Escape finds the popup on top and
  leaves it to the popup's own Escape, which is not mounted — the
  shortcuts, notes, search, profile and notification panels do not close on
  Escape meanwhile. Recommended: hold both checkers while the boundary shows
  its notice.
- **DONE in §0.403**: **A raised draggable window draws over the task reminders** (§0.252's round-4 review, 16 Nov; read in code, not run; older): every draggable starts at z 10000 and a press on its header raises it (`nextZ`, useDraggable.js), so a window clicked once draws above the due popup (10001) and the reminder (10000) — and since §0.252 a window opened over another starts above it without a click. ESCAPE_ORDER still ranks both popups above 'draggable', so the window's Escape is held and goes to a popup hidden under it. Recommended: the popups drawn above a band the draggables stay within (escape-order.test.mjs pins each z). Jeff decides. Low.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q43): yes — the draggable windows stay within a layer band that is always below the reminder popups, so the popups draw above any draggable window and what has Escape is what is seen. Waits on: the batch plan's step 57 (Layers, Escape, popovers and draggable windows).
- **The account rail's Escape reads the rail stack of an older render** — **DONE in §0.379** (the stack in its deps; guide §18b193 rule 4) (§0.252's round-4 review, 16 Nov; read in code; older — the deps were `[isOpen, isEditing, escapeHeld]` at HEAD): after a sub-account opens over an account, the listener's `closeRail` can read the stack it was made with. §0.252 added the save flag and `docsOut` to the deps, not the stack. Low.
- **DONE in §0.397** (every control held until it answers): **Quick Log's fields stay editable while a log is out** (§0.252's round-2 review, 16 Nov; read in code; older): the log sends what was typed when Log was pressed; a correction typed while it is out is cleared when it lands, unsaid. Low.

### 4.2 Deals, activities and pipeline

- **Left by §0.383** (20 Dec; its build and its review; read in code): (a) **a deal linked to a merged-away account holds nothing** — the guard compares the link as it stands; a merge moves its deals' links, so only a deal written after the merge by a stale screen holds such a link (a deal's link anew follows the merge — `checkLinks`; the account's own stale save is closed by §0.389); (b) **a re-tier between the read and the lift** — the lift answers the tier each row stood at in its own statement, but a row below a lifted one re-tiered by another save in the same instant is re-fitted from the chain as the batch reads it (PLAUSIBLE, not staged; nit); (c) **the guard's reads** — each account delete reads the org's deals with no link and the org's accounts, once per delete (a press of N sends N); the screen reads none (Low); (d) ~~**step 46 part 2**: `4.2/undo-parent-retiered`, `4.8/delete-survivor-and-merged`, `4.8/stale-put-merged-away`, `4.6/account-move-answer-leak`~~ **DONE** (§0.384 the last, §0.389 the rest); `4.8/gone-brought-back` and `4.4/dup-probe-no-caller` wait for Jeff — "Left by §0.389" (a).
- **Left by §0.382** (21 Dec; its build and its review; read in code): (a) **two step 45 items wait for Jeff**: naming the record a merged-away one was merged into where the member's list lacks it (`4.2/merged-line-names-survivor` — guide §18b101 rule 3 and §0.378's Q23 say the words alone, so it is a decision, not a build), and Log Activity from a contact whose account was merged into one the member's list lacks (`4.2/log-activity-merged-survivor`: the untouched Company refused, the picker offering a Create the server now refuses by name, §0.378); (b) ~~**the server still takes a PUT onto a merged-away row**~~ **DONE in §0.389**; (c) **the task rail's close pops a stack nothing pushed for it** (Left by §0.380 (a), waits for Jeff), and a merged-away **Parent row** is drawn unmarked (the restore item, step 88); (d) **§4.7's "A new activity prefilled from a contact or deal on a merged-away account …" reads as no longer live as filed**: a create's account is followed to its survivor by the server (linkIds.js `liveIds`), a broken chain answering 404, never a save onto the merged-away account — step 47 confirms and closes it; (e) **shown names on held edits and logs** (an activity's dialog, the task rail's related account) still name a merged-away record by its own name — guide §18b101 rule 4's held-link words; not this batch's, filed for step 47.
- **Left by §0.381** (21 Dec; its build and its review; read in code): (a) **the rest of step 45** (**DONE in §0.382** but for the two items in its Left (a)): the merged-away rails and lookups (the rail's "Merged into" line and its routes to the survivor, the Log and Add Task prefills, a log's merged account, a lookup by name live first) — next, needing no decision; (b) **a merged-away contact's rail** still opens its full form and saves onto the archived row, as before (the contacts PUT asks no merge; step 45's merged-contact-rail-check) — **the rail DONE in §0.382** (it says so and is never saved; the server's PUT is step 46); (c) **the stale copy's other screens**: the Tasks tab's snooze and Complete still send the task row they hold (this item's own text; tasks.mjs merges it and asks a stale link again).
- **Left by §0.380** (21 Dec; its build and its review; read in code): (a) **the rest of step 44**: the account's own tasks list and the task rail's Back popping a stack nothing pushed for it, and a rep's row whose name a hidden account shares — both wait for Jeff; (b) **a merge's Undo and a twin name**: an Undo that would bring back a name a create took meanwhile (Left by §0.378 (a)) is a question for Jeff, not built.
- **Left by §0.379** (20 Dec; its build and its review; read in code): (a) **the rest of step 44**: the merge windows' words for two records of one name (the summary's names and the refusal's twin sites, ANSWERS-2 Q24 A — **DONE in §0.380**), the account's own tasks list and the task rail's Back popping a stack nothing pushed for it (the list's shape waits for Jeff), and a rep's row whose name a hidden account shares (waits for Jeff); (b) **the tier rides with every edit**: the server reads it only on a move and keeps the stored one otherwise, so it is sent unjudged (accepted, guide §18b193 rule 1); (c) **the Owner pick sent again after an unproven answer** is run through the deal window's tests and the rail's own lines, not yet by a mounted pick on the rail (Low).
- **Left by §0.378** (20 Dec; its build and its review; read in code): (a) **a merge's Undo can bring back a name a create took meanwhile**: the Undo un-archives the account merged away and restores the survivor's earlier name with no name check or lock (merge.mjs `undoOps`, `survivorRestore`), so a create of the merged-away name since leaves two live accounts of it once undone. Recommended: refuse the Undo in words when either name is now another live account's, as its other refusals are (Low). (b) **a rep's claim refused beside a rename while the name was taken meanwhile** is answered as the name (409 naming the twin) where the ownership refusal is also true — both refuse, nothing written (Low; accepted). (c) **DONE in §0.447**: **the imports** — the accounts bulk POST and the contacts import's new companies insert with no name check or lock (the batch plan's step 106, Q23's words; listed below). (d) **the rest of step 44**: the account rail's stale save, its Escape and second account, the empty rail on a sub-account's Back, the merge summary's names and the merge refusal's twin sites (44b, next); the twins' tell-apart in pickers and the rail's Tasks section wait for Jeff. (e) **a name stored as spaces alone** (a create sent "   " is stored so, asked nothing) stands; such a name is no account's twin (Low).
- **Left by §0.377** (20 Dec; its build and its review; read in code): (a) **questions for Jeff, step 43's rest**: whether a Dispatcher's Accounts, Contacts, Leads and Pipeline open on All; how a sub-account found by the search is drawn; whether to take the Accounts layout reader's four fixes; the rollup's line and badge words; a row for a sub-account under an account the member cannot open; where a lead's last touch comes from (the leads GET, or the screen) — OPEN_ITEMS' own entries for each stand until answered. (b) **an open stage held in another case or spacing** (a restore, or a row older than §0.299) reads as itself, as it always has: only the two closes are put back in their own spelling (Low). (c) **the stages save still refuses an open stage named bare Won or Lost**, which no reader takes for a close now — kept, so no stage reads as a close by its name (nit).
- **Left by §0.376** (20 Dec; its build and its review; read in code): (a) **a row naming the owner's name as stored** stands as stored — never moved to the member of that name (as before; Low). (b) **an Overwrite's Days in Stage** sets the deal's clock where the file gives it and the stage has not moved since (as the file says; Low). (c) **a stage dropped from the list still races a deal moved into it at the same instant**: the save counts the deals before its write (§0.299 (h), narrowed to that; Low). (d) **an accept whose answer is lost** shows the deal's new value once the press is tried again, refused stale, or the page reloads (Low). (e) §0.375's (c), a pipeline's bulk move, is not this import and is unchanged.
- **Left by §0.375** (20 Dec; its build and its review; read in code): (a) **the stage colours** wait for Jeff to read Claude's plan of them (Q18; §2.4 and "Left by §0.299" (e)). (b) **what an org stored of a pipeline's own stages and of the team rules stays stored** and is sent with each save of the list (by design; nothing is deleted; Low). (c) **a deal moved or closed in the moment between the server's read and its write** of a bulk move is still moved (milliseconds, as an import's; Low). (d) **the New pipeline form and the page's other presses say nothing more than "Saving…"** while one is out; a second press is refused in words (by design; Low).
- **Left by §0.386** (21 Dec; its build, its review and the browser; read in code): (a) **a deals CSV import's Closed Won rows ask no reason** — by the decision (Jeff, 21 Dec: the import left as is). (b) **an automation's or the public API's move to Closed Won asks nothing** — a server write, no member to ask (by design; Low). (c) **a won reason is still in no report, public API answer, CSV file or webhook** — "Left by §0.372" (a) and (h) stand (Low; Jeff's call which should have it). (d) **a reopen asks nothing and the reason goes with the win**: a won card dragged back to an open stage, or Reopen in the window, moves the deal out of Closed Won and the server drops `won_reason` with it (opportunities.mjs :227, §0.372); winning it again asks anew — "Left by §0.385" (c) stands (Low; Jeff's call whether a reopen asks). (e) **a long reasons list scrolls inside the dialog** (its body `overflowY: auto`, read in code), never tried in the browser with more than one reason (nit). (f) ~~**QA's "TEST Best fit" won reason** is the browser check's, left for the steps that need the org's list; Jeff's to remove so the eight can be seen.~~ **DONE 21 Dec**: removed by Jeff at step 4.
- **Left by §0.413** (22 Dec; its design, its build and its review; read in code): (a) **A question for Jeff: should KPI thresholds color anything?** Nothing reads them; the page now says so. A — leave them for reference; B — Sales Manager and Reports color by them. Recommended: A until a customer asks.
  (b) **A question for Jeff: two default benchmark sources match no lead source the app offers** ("Referral / Partner", "LinkedIn / Social"), so those leads read "All other sources". Renaming them changes report colors in an org that saved none. Recommended: rename.
  (c) **Renaming or deleting an industry, segment or customer type leaves its accounts on the old name**, as each page now says. A stage's rename carries its deals; this would be the same kind of server batch.
  (d) **Features: "Account health scores" and "Commit categories" are switches nothing reads** (verified: the ids stand in FeaturesDetail.jsx alone). Recommended: take both out in a review of the whole page.
  (e) **Buyer personas says "Drag to reorder" and draws a handle; nothing there can be dragged** (BuyerPersonasDetail.jsx). Recommended: "Suggested on the Contact form, in this order." and no handle. Low.
  (f) **The Funnel stages card counts the stored stages, its page the two closes too** ("1 stage" beside "3 stages"). Low.
  (g) **Singular and plural elsewhere**: "1 accounts"-type words outside these pages, the merge windows' among them (MergeReviewModal.jsx, ContactMergeReviewModal.jsx; pinned in tests/merge-undo.test.mjs), and "(s)" forms. One sweep onto src/utils/plural.js. Low.
  (h) **The quota board's territory filter is kept in the settings object** (`__qbTerrFilter`), as the claims filter was. Low.
- **Left by §0.412** (22 Dec; seen in the pane unless said): (a) **A question for Jeff: Home's other right-column cards on a phone?** The quota card, Quick log and Recent activity are drawn on a wide screen alone; since §0.412 the SPIFFs card stands at the foot of the page on a phone. Recommended: the quota card too; Quick log has its own round button there.
  (b) **A claim's figure on Home is rounded to the dollar**, so 5% of a very small deal reads "$0" or "$1" (HomeTab.jsx ClaimRow, as before this step). Recommended: cents where there are any. Low.
  (c) **A name already in a flat list of Settings (Reasons won, Reasons lost, Competitors) turns + Add grey and says no word why** (read in code, FlatListDetail.jsx). Recommended: "Already in the list." beside it. Low.
- **Left by §0.411** (22 Dec; its design, its build, its critics and its review; read in code unless said): (a) **DONE in §0.413**: **Settings → Sales process → Lead conversion benchmarks says "8 sources configured"** whatever is stored (LeadConversionDetail.jsx): count the rows. Fits step 66.
  (b) **Pressing another row while a vehicle, equipment or service plan form holds changes replaces it with no question** (older than this step). Recommended: ask first. Low.
  (c) **Lead visibility keeps its old token when a reload brings the same two values with a new one**: the next save is refused once as stale. Low.
  (d) **Features has no Cancel**, so a refusal there goes only at the next save or on leaving. Low.
  (e) **A colour, a list pick or a checkbox set in an add form with nothing typed** (Crews, Skills, Custom fields, KPI unit, Product and Job types) is dropped with no question: nothing without a name can be added. By design.
  (f) **Invitations still being sent when a person continues past the dialog, then refused**, are said nowhere but in the dialog's warning; one that proved nothing is said when Invite users is opened again. Recommended: leave it. Low.
  (g) **The quota board's "Save changes and continue" leaves the page when the quotas landed but a rep had been removed since**, and the banner saying so goes with it (sendQuotas, `lost`; before this step too). Recommended: thrown as partly saved, as a rep no longer listed is. Low.
  (h) **The Buyer personas card reads "0 personas" while its page shows the seven defaults** where an org saved none (settingsCards.js). Recommended: with the persona questions of "Left by §0.410" (a).
  (i) **The settings search finds Lead routing by "lead", "routing" and "round-robin", not by "round robin" or "owner"**. Low.
  (j) **The lead window's "N active leads" counts every lead the member owns**, Converted ones too (leadRoutingOf, ownerPicks.js). Low.
  (k) **A lead whose first save may have landed, saved again with another owner**, shows the second pick until a reload, while the stored lead has the first (LeadModal.jsx, 409 idInUse). Low.
  (l) **Sales Manager's "no territory" words send to "Settings → Team Builder"**, a page of no such name: Teams. Low.
  (m) **The backup schedule typed back over a save that may have landed**: Save sends nothing and clears the words, so the new schedule may be the one stored (BackupDetail.jsx handleSaveSchedule). Low.
  (n) **DONE in §0.412**: **The Save an account's or a contact's rail refuses (merged away, or gone from the list) is off but drawn black, not grey** (seen in the pane, 22 Dec: `disabled` with opacity 1 and the hand; AccountRail.jsx and ContactRail.jsx style only a save that is out, never `held`). Recommended: grey it as a save that is out, with step 65a. Low.
  (o) **The merge windows and a contact merge's words say "1 opportunities, 0 activities, 1 tasks"** (seen 22 Dec). Recommended: count the word too. Low.
  (p) **DONE in §0.412**: **A new deal's Create refused for an account the rep cannot open says so under the list that is still open** (seen in the pane as Karen, 22 Dec, with a real click: the line "An account of this name exists that you can't open — ask an Admin." is drawn right under the box, and the Create list covers it until a click elsewhere; AccountPicker.jsx createAccount never shuts its list on a refusal). Recommended: shut the list when the refusal is said, unless the list read again now offers that account's row; looked at in each of its five hosts; with step 65a. Low to medium.
  (q) **DONE in §0.412**: **A Sales Rep's Distribute leads panel reads "0" beside every other member** (seen as Karen, 22 Dec): their leads are withheld, not none. Recommended: draw a rep's own count alone, or leave the panel out for a role that cannot distribute. Low.
  (r) **A question for Jeff: Pace on a rep's Home quota card?** It shows Closed and Commit; Pace stands on Sales Manager, Reports and the Monday email (§0.370). Recommended: yes, one more figure on the card.
  (s) **Coming back to the window may not read the lists again** (seen in the pane, 22 Dec): App reads them when Clerk hands it a new user or organization object (App.jsx, the effect on `[clerkUser, organization]`). A made-up window focus sent Clerk's touch and no list was read in the 4 to 6 s watched, twice; a `Clerk.session.touch()` from the page read them all. Not tried with a real switch of tabs, and why the two differ was not read. So a record given away or merged by someone else can stay drawn as it was until a save, which the server refuses. Recommended: read why first; then a re-read on coming back, at most once a minute, is a question for Jeff. Low to medium.
- **Left by §0.410** (22 Dec; its design, its build, its critics and its review; read in code unless said): (a) **questions for Jeff, small**: should renaming a persona carry its contacts, as a stage's rename carries its deals (today a rename of one contacts hold is refused)? And two readings to correct if wrong: time off that is over, a quote line with no job yet, and an inactive product do not hold an entry.
  (b) **A record given an entry in the instant between the settings save's read of the holders and its write keeps an id the list lacks**, and the reverse: a value judged just before its entry goes. As for licence levels ("Left by §0.324" (b)). The screens show it as one to take off. Low.
  (c) **A backup restore can land records naming a skill, category, type or persona the list lacks, unsaid**: `restoredLevelsOff` counts licence levels alone. Recommended: the same count for these. Low.
  (d) **An org's first entry in a list starts asking it, and emptying the list stops**: an unfilled list asks nothing — UKG's six technicians hold 20 skill ids and 13 certifications, and its 11 jobs trades and types, its empty lists never had (census, 22 Dec, read only). Held values still save; one of them named anew is refused once the list has an entry. By design; worth knowing before UKG fills its lists.
  (e) **New Customer opens on the first property type, the server's default is Commercial where listed.** The form sends what it shows, so nothing is stored wrongly. Recommended: `defaultPropertyTypeOf` in startNew too. Low.
  (f) **A job's type is not asked against its category on the server**: a listed type of another category is taken; the editor draws it as itself, disabled. Low.
  (g) **A certification taken off a technician, saved, and pressed on again later comes back without its expiry**; the form has no field for one. Low.
  (h) **Time off holds its type until its last day has passed everywhere** (UTC-12), so a type can stay held up to a day after the time off ends. Low.
  (i) **DONE in §0.443**: **The boards draw a past time-off entry of a removed type as "Time off"**; only Work Schedules says "Unlisted type". Low.
  (j) **The Job templates page does not take the latest skills list when a save names one another tab removed**: it is refused in words that say to reload, which drops the draft. Low.
  (k) **The Tasks list does not say a task is In-Process**: only the opened task does. A small label beside the title was offered to Jeff on 22 Dec and not taken up; built and set aside, not in the app.
  (l) **The Tasks list's "More" button does nothing** (TasksTab.jsx, no onClick, "placeholder for future filter sheet"). Remove it or give it filters. Low.
- **Left by §0.409** (22 Dec; its design, its build, its critics and its review; read in code unless said): (a) **a question for Jeff: drop the nine settings nothing reads?** commissionTiers (the top-level one; the live tiers are `quotaData.commissionTiers`), kpiTolerances, kpiTargets, commissionPlan, logoUrl, products, companyProfile (the server's seed writes it), verticals, dispatchJobs. **A (recommended)**: drop them, as priceBookProducts; an org's value goes at its next settings save, from dev too. UKG holds a logo picture and verticals [Energy], two demo orgs hold a logo, verticals or products (22 Dec); nothing draws any of them, so a logo wanted belongs in the Company profile first. B: keep them, named in R11. With A, companyProfile also leaves SEEDED_KEYS and DEFAULT_SETTINGS.
  (b) **UKG and org_3B8Lh… keep an empty Vertical markets list** (rows a first integration request made), so their team window's Vertical is a text box; no screen fills the list. Recommended: a data fix on Jeff's go, never a GET that reads `[]` as the defaults.
  (c) **DONE in §0.410**: **Settings → Dispatch → Job templates draws its Account types from `customerTypes`, which no screen saves** — the Customer types page saves `customerTypeTiers` — so it reads "No account types configured." Recommended: read customerTypeTiers first, as the account rail does. Fits step 63.
  (d) **DONE in §0.413**: **Words that are not true**: the Features switch "Territory rules engine" (only an account's create, import and save read the rules, and no screen makes one since §0.375); KPI thresholds "color … Home, Sales Manager dashboards" (nothing reads them but that page and its card); Lead conversion benchmarks "3 surfaces" and "8 sources" (Reports → Leads alone; whatever is stored). Recommended: change the sentences.
  (e) **A null entry in a stored SPIFF, commission tier, KPI or lead scoring list, or a stored text there, still stops its page from opening**, and customHolidays or federalHolidays that are no list would stop Home (HomeTab.jsx spreads both). No screen writes one; a restore or a direct request can. Recommended: a readable-rows reader for each, as `benchmarkRowsOf`. Low.
  (f) **The nightly lead scoring skips a lead whose fit, engagement and bucket did not change, though its score is wrong** (score-leads-batch.mjs scoreOrg; run in review): add `lead.score === sc.score` to the unchanged test. Low.
  (g) **A create sent `null`, or a list holding a null row, is a 500** on leads, accounts, contacts and opportunities (run in review), tasks and activities too for `null`: `!d?.id` as one class. No screen sends one. Low.
  (h) **An activity's date is stored as sent, any text** (activities.mjs); lead scoring passes over one it cannot read, other readers were not looked at. Low.
  (i) **DONE in §0.421**: **A calendar connection whose read failed is only logged** (calendar-events.mjs): the calendar shows the others' events and says connected. Recommended: say which one failed. Low.
  (j) A list of thousands of KPI or benchmark rows takes seconds to ask (each row reads the whole list); no screen makes one.
- **Left by §0.408** (22 Dec; its design, its build, its critics and its review; read in code unless said): (a) **a question for Jeff: when a territory is renamed, should what names it follow?** The page renames the territory and its members alone: accounts (`assignedTerritory`), deals that name it themselves and teams' Territory keep the old name, so the renamed territory reads 0 accounts — the stored 0 hid it. A Delete leaves the name on all three, two territories may share a name, a member placed by their profile alone is missed when another tab renamed first, and one with no name is always. **A (recommended)**: the server renames all of them in the same save, as a team's and a stage's rename does, a Delete clears them, one name a territory; B: the Edit window says how many keep the old name. Fits step 62.
  (b) **Saving a team moves its own manager back onto it**: Bob heads East, his row moved to West since, and any save of East sends his row back (teamSaveMembers; so before). Recommended: a manager the team had when the window opened is sent no join — and joinedOnce must then skip them too, or list and row disagree. Two lists already holding one member (none in any org, 22 Dec): the first saved takes them, a colour change too.
  (c) **The team window's Manager, Territory and Vertical selects do not draw a held value their options leave out** (§0.320's rule; TeamsDetail.jsx TeamModal): draw it disabled, as the member's page does. The org chart says "N reps" for everyone on the list but the manager.
  (d) **A team or territory stored as plain text, or with no id, breaks its page** (none in any org, 22 Dec): an edit or a Delete reaches every such entry, an edit spreads a string into its letters; Assign offers a blank button.
  (e) **Pipeline's Territory filter goes by the owner alone** (repFilter.js territoryIdsOf), Reports' coverage and the Territories page by the deal's own territory first: an imported deal can count in one and not the other (so before).
  (f) **asHeld is not in the account rail's Segment select, `standsInTerritory` or `territoryNamesOf`** (no org holds a name that long); ~~the Accounts tab's Segment filter offers `customerTypeTiers`, not the org's segments~~ **DONE in §0.414**.
  (g) A behaviour change to know: the territories CSV import keeps a stored Parent or Rule where the cell is blank (it emptied them); a row that changes nothing is counted as updated. An invite whose first list needed no change and whose second try was refused says the list "changed twice" (rare).
- **Left by §0.407** (22 Dec; its build, its critics, its reviews and the browser look; read in code unless said): (a) **a question for Jeff**: a team picked on a member's page moves the member to that team and leaves their Territory as it is; the Teams page's Assign fills an empty one. A keep it (recommended); B fill the Territory box too; C the territory and the vertical;
  (b) **tables whose rows can leave their header at a laptop's width** (seen in the browser at 1,024 px on Teams and Users, fixed there; the rest found by a scan of `gridTemplateColumns`, not looked at): Dispatch (2), Leads, Quotes (2), Reports (4), Crews, Job templates, Skills, API keys, Automations, Webhooks, ~~Territories~~ (**DONE in §0.408**), Roles, Account segments, KPI thresholds, Lead conversion, Lead scoring, MFA. Recommended: one batch, each `1fr` a `minmax(0, 1fr)` and the columns named once;
  (c) a member whose row holds a team's name with no id, on that team's list: a team save with no answer, then one refused, then Save takes them off that list (read in code, not run; no such row was looked for);
  (d) nothing asks before the browser's own close or reload with unsaved edits, on any screen;
  (e) a member's `user.updated` audit rows carry no detail, so the card says only "user updated"; rows from before app ids name an older id and are not in it; audit_log is indexed by org alone, not by org and entity;
  (f) the page reads the whole roster to show one member (no one-member GET);
  (g) whether each Clerk instance lets a member change their email on Clerk's own screen is a dashboard setting, not read (browser check A31); a joined member whose stored address differs from Clerk's is put right at their next load with no audit row;
  (h) scripts/check-clerk-roles.mjs still reads the first address Clerk lists;
  (i) an invited row blanked of its address by hand and then removed leaves its invitation live in Clerk (no screen does this).
- **Left by §0.406** (22 Dec; its build, its critics and its review; read in code): (a) **a question for Jeff**: Delete on Settings → Users removes the member's row here and leaves their membership of the organization in Clerk, so they can sign in again and are given a new row as a Sales Rep. A keep it as it is; B Delete also ends the Clerk membership, asked first, the Delete refused when Clerk refuses (recommended); C ask each time;
  (b) a member the Clerk sync locked out before §0.406 (linked while still invited) stays off until an Admin presses Reactivate — not checked whether any exists;
  (c) the `addressTaken` and `erased` stops are on the profile load alone: any other endpoint still answers that caller as a Sales Rep with no row here;
  (d) two rows of one org whose addresses differ in capitals alone, stored before, stay two; the sync reads the last of them; a row keeps its capitals until it is saved or synced; a backup restore compares members' addresses by exact case;
  (e) an erasure completed in the same moment as an add or an invitation is not held off;
  (f) the sync's other skipped rows (no email, Clerk not read) are in its answer alone, not said on the screen;
  (g) invitations still send the team and the territory to Clerk as metadata, which nothing reads;
  (h) an Admin's save naming only another member's mobile, texts, signature or pins is a 200 that writes nothing, unsaid — no screen sends one;
  (i) a member saved with a blank name and nothing else is stored as "Unnamed User" — no screen sends it;
  (j) audit rows left unsent when the time runs out are counted on the destination, never sent later;
  (k) a profile held as JSON text (a restore's, before §0.340) is read as its object by every save since §0.406, but the quota and forecast writers still refuse such a row until any other save has turned it back — not checked whether any exists.
- **Left by §0.403-§0.405** (22 Dec; their designs, their build and their review; read in code): (a) **three questions for Jeff**: does a click on the dark background dismiss a task reminder (A: no, only its buttons and Escape — recommended; B: as now); a reminder missed while the app was closed or the computer asleep (A: shown when the app is next open, the same day — recommended; B: as now, never); a task given to a Technician, who sees no tasks (A: their own task list, a batch of its own; B: no longer offered as a task's owner; C: left, with the text message reaching them — recommended for now). (b) **deleting a deactivated member lets them back in**: their row goes and with it the block, so their next sign-in makes them a new Sales Rep; the confirm says so since §0.403. Recommended with step 59: Delete also ends their membership in Clerk. (c) focus is not held inside a house dialog: Tab reaches the page under it. (d) deletes that ask nothing: "Two deletes with no confirm", Export's schedule, vehicles and equipment (their own entries). (e) mentions read are kept by browser, so the first visit on another computer shows every past mention unread. (f) two windows of one browser share the popups' memory; the last to write wins. (g) tests/contacts-kebab.spec.js (Playwright) was not run. (h) the server's text still goes at a task's due time, not at its reminder. (i) seen by the review, older than these three: a crash in the quick log's follow-up prompt is drawn again at each Dismiss (App.jsx's quick log boundary closes the panel alone); the Audit log's Category, Actor and Time filters stay open after a pick. Low.
- **Left by §0.400-§0.402** (22 Dec; their build and their review; read in code): (a) **a question for Jeff: an action cut by an organization switch** ("An action cut by an org switch stays part-done in its own org", below): A — as it is, recorded as the rule: what was sent is done, the rest is not, in the organization it was pressed in; B — the same, with a notice naming that organization; C — the action goes on in its own organization after the switch. Recommended: A. (b) **a page reloaded while Rotate secret is out still loses the secret** (rotate again). Low. (c) **the coaching notes, the calendar, Dispatch's own lists and a record's "Loading documents…" have no slow line.** Low. (d) **a save refused because access was turned off meanwhile says "You do not have permission…"**, not that access is off. Low. (e) **a Technician's N, A, C and T keys still open the new deal, account, contact and task windows**, whose saves the server refuses. Low. (f) when a Dispatcher follows an email's link and the role and the settings land in the same moment, Dispatch is drawn for one update before the link's tab. (g) seen by the review, older than these three: the banner's Try again stays on "Trying…" when its retry never answers (the 30 s line is the gate's alone); the No access page has no Try again; the time list opened by the mouse needs two presses elsewhere in its panel to close (TimeDropdown.jsx `justOpenedRef`, read, not run). Low.
- **Left by §0.399** (22 Dec; its build and its review; read in code): (a) **lists with no keys yet**: the people chooser and the member picker (arrows), Reports' record pickers, "Link this document to…", "Add to buying committee", the Leads and Audit pickers. Each works by the mouse and Tab. Low. (b) **the four rail Typeaheads and the account picker are still five components**; one shared field drawn over the page (guide §16) was the recorded wish — the keys are one rule now, the drawing is not. Low. (c) **the header's search keys are held by their source line, not pressed**, until the header is mounted in a test. (d) **the lead window's "View account" / "View contact" button does nothing**: a near-name notice draws it with no press behind it (LeadModal.jsx, the notice's one button). A dead button on a warning; it should open the record named.
- **Left by §0.398** (22 Dec; its build and its review; read in code): (a) **the tabs' own table searches keep their own word matching** (Accounts, Contacts, Documents, Quotes, Tasks, Dispatch, Users, Audit log, Custom fields, Pain points; named in G3): words in another order find nothing on some. Each draws every match, so nothing is hidden by a cut. Low. (b) **pressing Create again while a near-name warning is open saves** (both rails) — the warning is not asked twice; whether it should be is Jeff's call. (c) **Settings' search offers Dispatch's pages with Dispatch off** (AdminView.jsx). Low. (d) **DONE in §0.413**: **Pain points says "Showing N of N"** whatever the search left out (PainPointsDetail.jsx). Low. (e) six older unit tests (bulk-insert, conflict-paging, csv-automap, quarters, scanners, test-waits) are not in SUITES, as found; no entry was seen to need one.
- **Left by §0.397** (22 Dec; its build and its review; read in code): (a) **the follow-up prompt after an edit of an old activity on a deal reads "Activity logged!"** — whether an edit offers a follow-up at all is Jeff's call. (b) **a correction typed between a press whose answer proved nothing and the next is lost where the first had landed** (a 409 `idInUse`: Quick log, a new activity, a task's completion notes): the row as first sent stands, unsaid. Low. (c) **a snoozed In-Process task stays In-Process** — it went back to Open; the date alone is sent now, so a teammate's Complete stands. (d) **the Tasks tab's "Coming up" draws four rows and its "See all →" does nothing**, so a fifth match of a search cannot be reached there, and "N this week" counts every later task (found by step 52's map).
- **Left by §0.396** (22 Dec; its review; read in code): (a) **Jeff: should a task's rules run again when it is reopened and finished a second time?** They no longer do; built once only, as a lead's conversion is (Jeff, 8 Dec, for leads). A rule that sends a message on each completion would now send it once. Recommended: leave it once. (b) **a completion that names no day takes the server's UTC day** — only a hand-made request can send one; every screen names the member's own day. Recommended: leave.
- **Left by §0.395** (22 Dec; the batch plan's question 17; read in code): (a) **a deal linked to an account in the instant a merge's Undo runs is accepted**: the Undo reads the deals first, so one linked in between stays where it was linked and is not counted; nothing is lost. (b) **a deal saved with an account's name and no link as that account is being deleted lands on nobody**: the delete's batch asks by id, and a save is no merge, so the account's stamp does not move; the deal shows as unlinked and can be linked by hand. Both need two members in the same second; recommended: accept both.
- **Left by §0.394** (22 Dec; its review; read in code): (a) **a draft raised after a merge, on a job the merge moved, stays on the account kept when the Undo moves the job back**: the invoice takes its account from the job as it is made, and no log names it. (b) **a draft raised in the instant a merge commits can land on the account merged away**: invoices.mjs reads the job's account first and inserts it later. In both only the stored id is off — no screen, export or rule reads an invoice's account (it is shown by its customer and its job). Low; recommended: the insert takes the account from the job in its own SQL when invoices.mjs is next open; (a) none.
- **Left by §0.393** (22 Dec; its build and its review; read in code unless said): (a) **R2 keeps the type a file was sent under**: an upload's signature covers no content type (shown with the installed SDK, nothing sent), so a caller of the API may store x.pdf as text/html. Nothing reads that type: every signed link names the ending's. Signing it (`signableHeaders`) would refuse an open tab from before the deploy until it is reloaded. Low; recommended: none. (b) **`GET documents?linkedTo=` follows no merge**: asked for the kept account it leaves out what is linked to the one merged into it. No screen asks it. Low. (c) **a link sent from a stale tab to a record merged away since is stored as sent** and drawn as the record kept. By design. (d) **for Jeff**: a document's owner is stored by login id, where every other record's is by member id; changing it needs a backfill of the shared database (step 49's `4.6/document-ownerid-clerk`). Nothing is wrong on screen. (e) **for Jeff**: the document_links index with the org in it (step 49's `2.4/schema-document-links-org-idx`): test database first, then the shared one by Jeff's hand, then the code. The index there now does the job, since a document's id is one org's.
- **Left by §0.392** (22 Dec; read in code): (a) **a job made from New Job stores the account the form copied when its customer was picked**: with a merge undone in between, the job names the account the merge kept. Nothing reads a job's account today; the customer it names is right. Low. (b) **Dispatch still shows the customer's old account until its tab is opened again** after a merge or an Undo made elsewhere: what it saves is right, what it draws is as loaded, like every list of the app. Low. (c) **the Jobs editor's address** is sent on every Save (`4.8/dispatch-whole-draft-writes`'s other half): step 102.
- **Left by §0.391** (21 Dec; its build and its review; read in code): (a) **DONE in §0.392: Dispatch's half of `4.2/merge-reread-spiff-dispatch`** — a customer's edit sent its whole form, so a merge undone with that form's list on screen had its account link sent back. (b) **deals renamed before 21 Dec keep the old name** of a contact renamed since the deal was made; the contact's next change of name or title brings them in line, or a backfill (a data write — Jeff's decision, with "Left by §0.390" (a)). (c) **DONE in §0.397** (their name now): **a task's chip keeps the contact's old name** ("Left by §0.390" (c); the review found it again): `chipLabel` reads the chip's stored name before the contact's own — with step 51 (tasks). Low. (d) **a merge logged before §0.390, on a deal whose text also names another contact of the same name, undone after a rename**, can leave that name's entry out of its place or doubled; the ids are right. Very rare; nothing to build. (e) **a contact's name typed on two screens in the same instant** can leave the first of the two names on a deal whose text does not line up with its ids. Low.
- **Left by §0.390** (21 Dec; its build and its review; read in code): (a) **rows an earlier contact merge left are as they were**: an activity's list, a task's chip or a deal's text naming a record merged away before 21 Dec. The screens read them as the contact kept; correcting them is a backfill, a data write — Jeff's decision, after a read-only count. (b) **step 47 part 2, next**: the owner a merge keeps, by id (`new/merge-owner-id`); a contact's rename reaching their deals' text (`4.2/contact-rename-deal-text`); Dispatch's customers read again after an Undo (`4.2/merge-reread-spiff-dispatch`); an account merge's tasks, activities, deals and jobs written by the ids it logged. (c) **chips DONE in §0.397; org charts still open**: **chips and org charts keep a contact's old name after a rename or a merge that renames them** (a task's chip, a colleague's managers or reports, a document's record name); the task rail reads the contact's own name where the list holds them. Low. (d) **code rolled back to before this batch would undo such a merge without its people** — the log's `pair` is new. (e) **an Undo made out of order keeps more than it need**: a later merge that renames the contact kept rewrites their deals' text, so the earlier merge's Undo leaves those deals as they are, counted; undoing the later merge first avoids it. Low. (f) **a task whose `contacts` was stored as a text, not a list** (a hand-made request alone sends one; tasks.mjs stores it as sent) makes that contact's merge a 409 every time — take a list only; goes with the server create checks. (g) **the audit line counts a deal only renamed as "repointed"**, as the account merge's does. Low. (h) **the backups database test K5 fails when the test database is slow** (seen 21 Dec: the first org's run took over 5 seconds, so the second's retention was deferred, as built; K7 then read its rows) — hand the test's run a clock of its own.
- **Left by §0.389** (21 Dec; its build and its review; read in code): (a) **step 46's last two items wait for Jeff**: a row shown gone that another tab's Undo brings back stays shown gone until a reload (`4.8/gone-brought-back`, the client half; the server's half for a contact closed here), and whether the accounts on-create duplicate probe goes, having no caller (`4.4/dup-probe-no-caller`). (b) **the other single PUTs still re-create a row deleted while they were out** — deals, leads, tasks, activities (step 72; the contact's closed here, the account's claim held it already). (c) **an import whose Overwrite left out one merged away says how many, not which** — the Results count, as every other reason there (Low). (d) **a merge whose survivor was deleted for good leaves its other record live to save** — by the rule of §0.282: that merge can never be undone (by design).
- **Left by §0.388** (21 Dec; its build, its review and the pane; read in code): (a) **the lead import has no blank-owner choice of its own** — an Admin's or a Manager's blank row goes to the pool, a Sales Rep's is hers (`importBlankOf`, ownerDecide.js), and Lead routing does not reach it (Jeff: "The lead window only"); the deal, contact and account imports ask (§0.369) — Jeff's call whether the lead import should too. (b) **a value off the list stored by a direct write reads as Round-robin**, and the next Features save writes `roundRobin` over it — the same behaviour either way, and no save can store one (nit; recorded by the review). (c) **tests/auth-gated-loads.test.mjs "waitForToken … no polling" holds a wall-clock 80 ms**: run beside the gates (nine processes) it took 85.8 ms and failed once, 21 Dec; alone it passes — not this batch's code (Low; a count of turns would hold it, guide §18b126).
- **Left by §0.387** (21 Dec; its build, its review and the pane; read in code): (a) **a closed deal's notice offers Show too**, though the board it opens draws no lost deal under "All open", and a win only on the desktop board in this quarter (§0.385) — the old toast only said the pipeline (nit; Jeff's call whether a closed deal gets Show). (b) **a chip counts open deals alone and draws no 0**: with a Stage filter of Closed Won every chip reads no number while the board draws wins (the house Chip hides a 0; nit). (c) **a deal deleted, or moved by the Pipelines page's "Move its open deals…", leaves its notice** until its ✕ — Show still opens the pipeline it names (Low). (d) **the step-4 notice Jeff did not see** was the 5-second toast this batch replaced; step 4's double Save passed (one TEST376 Double, read by id 21 Dec).
- **A contact made by the deal window's + New Contact has no Company** (found at the browser check, 21 Dec, step 2; read in the database and in code): "test376", made from TEST376 Double, is on the deal by id but holds no Company or account id, though the deal is on TEST 0270 Merge Away — the seed hands the contact rail the typed name alone (`newContactSeed` { firstName, lastName, forDeal }, ContactRail.jsx :279; §0.372). Low; Jeff's call whether the rail opens on the deal's account (by its id, the contact rail's Company rule).
- **An accepted quote does not move a deal's win chance** (found at the browser check, 21 Dec, step 3; Jeff: "win chance at 7% seems very low for a customer accepting a quote"; read in code): the score is the stage's funnel weight less the health rules' penalties, with a learned part from 20 closed deals (src/utils/dealScore.js `rulesScore`, `FEATURES`); no input reads a quote, and an accept writes the deal's `arr` and rescores it but moves no stage (quotes.mjs, `accepting`) — so TEST 0277 Deal, in Qualification (QA's weight 10) with no activities (−30%), reads 7% with its quote Accepted. By design as built (docs/design/deal-score/DESIGN.md R1 names no quote input); what an accept should do is Jeff's to decide. Open.
- **Left by §0.385** (20 Dec; its build and its review; read in code; none fixed): (a) **at a window exactly 640 px wide** the phone's cards are drawn (CSS `max-width: 640px`, index.css) while `isMobile` is false (`innerWidth < 640`): the cards then hold the board's wins and the header counts them — an older one-pixel mismatch the board flag now reads (Low). (b) **the Quarter filter matches a deal by its forecast close date**, a win too: with "This quarter" picked, a win of this quarter whose forecast was another quarter is not drawn — the filter's rule, unchanged (Low; Jeff's call whether a win's quarter is its close day there). (c) **a won card can be dragged back to an open stage** from the column (it could before, under a Closed Won filter): a reopen with no question asked (Low; Jeff's call). (d) **the Funnel's Closed Won row is as it was** — empty under "All open" (by the decision: the board alone).
- **Found at the grouped browser check of §0.370-§0.383** (20 Dec, local, Accelerep QA, as Jeff; none fixed but the Closed Won column, §0.385): (a) **the quota board's "No territory" rows have no header** — drawn under the last territory's (SalesManagerTab.jsx ~752; since §0.203; Low). (b) **the Pipeline List at 800 px wide squeezes Deal and Account to ~40 px together** ("DEALACCOUNTREP") — the fixed columns take 474 px (ListView.jsx ~60; Low). (c) **"$0K" for a total under $1K** in the Pipeline header (nit). (d) **question**: the List says "Showing 9 of 9" and "9 open deals" while the quarter it opens on draws 4 (Jeff's call). (e) **a refused pipeline rename quotes the name as typed** ("new business"), not the pipeline's ("New Business") (nit). QA test saves left: pipeline "TEST375 Renamed" (0 deals) and holiday "TEST375 Holiday" — Jeff's to delete.
- **Left by §0.374** (20 Dec; its build and its review; read in code): (a) **questions for Jeff**: whether a deal marked Omit counts in the total and weighted pipeline (it does; Omit takes it out of commit and best case alone; was "Left by §0.301" (b)); whether a card may be dropped into the Closed Lost column when the Stage filter shows it (no: the reason is asked in the deal's window). (b) **a lost deal dragged back to an open stage keeps its stored lost reason** (opportunities.mjs writes only what follows a move; it shows nowhere while the deal is open; older; Low). (c) **the long press is run in tests on a made-up board, not on a touch screen** (a tablet; the browser check cannot: Jeff's, when one is at hand). (d) **the choice of Mine or All made before §0.374 opens every org until one is made there** (by design; Low).
- **Left by §0.373** (20 Dec; its build and its review; read in code): (a) **the Cockpit's chip goes back to All at Mine / All** while the text typed in its search stays (older; Low). (b) **no screen draws a Dispatcher the org's lead requests**: the server now hands them the list, as it does every other CRM list, and the panel is an Admin's and a Manager's (Low; Jeff's call whether they should see it). (c) **a lead the server could not mark in the deal's request is marked by a second one**, as before; if that answer is lost too, the notice says so and the lead stays as it was (Low).
- **Left by §0.372** (20 Dec; its build and its review; read in code unless said): (a) **a won reason is in no report, public API answer or CSV file** — stored and shown in the deal window only (Low; Jeff's call which should have it). (b) **the account, contact and task rails do not send an owner again** after a save whose answer proved nothing and a pick put back (`ownerSaveOf` without `again`); with plan steps 44 and 45 (Low). (c) **an import's Overwrite that reopens a deal leaves its won date and its loss facts** behind, as before §0.372; only the won reason goes (Low). (d) **a bulk save naming `wonReason` and no stage empties it** on every deal of the batch; no screen or import sends one, only a hand-made request (Low). (e) **an account put back by name on a deal that had a name and no link** is not stored after a save of unknown end that landed: the server keeps the link it has, says 200 (older; Low). (f) **a Sales Rep put back after such a save that landed takes two presses**: the first is a 409 naming who has it now, and no other edit of that press is saved (by the rule of §18b179 17; Low). (g) **what follows a landed Closed Lost save is not run apart** as the window's is (`completeLostSave`, useOpportunities.js): a throw there would go unsaid (older; Low). (h) **the `opportunity.won` webhook carries no won reason**, as (a).
- **Left by §0.371** (19 Dec; its build and its two reviews; read in code unless said): (a) **whether a Read-only member, a Dispatcher or a Technician may be coached by name**: they may mark a note read now, but `canCoach` (src/utils/sellers.js) still offers only an Admin, a Manager and a Sales Rep (Low; Jeff's call). (b) **a forecast call refused after the Sales Manager tab was left is said nowhere**: the tab's lines are its own state, so the answer finds no tab to say it on, and coming back shows the old figure with no word (older than §0.371; Low). (c) **one figure typed twice, the second still waiting for the first, is not sent if the org is switched or the page reloaded first** — kept so that the last typed is the one stored; every other figure is sent as it is pressed (Low). (d) **tests/backup-store.test.mjs's BS51 failed once** in a reviewer's run on the real clock, and passed in four runs beside each other after; the cause is not known (Low). (e) **tests/integration/forecast-calls.itest.mjs names fixed quarters of 2026 and 2027**, which the year rule refuses from 2029 (Low). (f) **the old whole-row save still answers 200 with its forecast calls left out, unsaid** — "Left by §0.315" (d), no screen sends it.
- **Left by §0.370** (19 Dec; its build and review; read in code unless said): (a) **a deactivated rep is still scored**: Sales Manager and the digest list every Sales Rep, active or not (`sellersOf`), so one who has left reads "At risk" for silence and is counted in the team's at-risk figure (Low; whether they leave the list is Jeff's call). (b) **"stuck" is 14 days or more in one stage on Sales Manager and in the email (Jeff, 19 Dec), but more than 14 on the Pipeline board, its funnel and its smart view** (KanbanView.jsx :54, FunnelView.jsx :174 and :305, PipelineTab.jsx :488), so a deal on its 14th day is stuck in one place and not the other; Reports' "Stuck deals" card counts days with no activity, another question, and says so in its name (Low). (c) **Reports' scorecard and leaderboard "Commit" is the open commit deals alone**, with no wins and no typed call — a third figure under the word (ReportsTab.jsx :756, :899) (Low). (d) **Reports' Performance compares a rep with a team win rate that leaves out every rep at 0%** (`teamAvgWR`, ReportsTab.jsx :1097), so the average reads high (Low). (e) **the digest and the alert job decide won and lost by the literal 'Closed Won' / 'Closed Lost'** (the last part of "Left by §0.328" (d); older, §0.159) (Low). (f) **the score's bands (40, 65) and the 14 early days are the app's own**, no setting; the KPI thresholds in Settings do not move them (Low, a feature). (g) **a company by month whose rep owes nothing until the quarter's second or third month reads "Behind pace" from the first day something is due**: the 14 early days are the quarter's, not the ramp month's — the review's finding, held to Jeff's answer as given and kept as a known edge (Low). (h) **the Coaching red flags say "7d since last activity (ideal is 7d)" at exactly the ideal** (SalesManagerTab.jsx, `>= AB`; older) (Low).
- **Left by §0.369** (18 Dec; its design critique, build, review and recheck; read in code unless said): (a) **a Sales Rep's contacts or accounts file can name another member**: the contacts and accounts bulk POSTs decide owners with no gate, as their single saves (contacts.mjs :127, accounts.mjs :253 — `ownersDecided` without `gate`), so a row sent outside the screen naming any active, joined member, by id or by name, is taken; the screen offers her no choice, and the contacts file maps no owner column (build decision 7; with "Left by §0.366" (a) and "Left by §0.368" (c); Low to Medium). (b) **the contacts and accounts check asks the owners alone** (`?check=owners`): their rows link records an earlier part makes (a contact's new company, an account's parent in the file), so a link refusal still lands per part at the write, the parts before it saved — the whole-file link check waited on the batch plan's step 106 (Importers), which left it out: filed anew, "Left by §0.447" (b); "Left by §0.366" (m) stays (Low). (c) **Clerk's name sync stays filed** (users-sync.mjs; the critique's item 17), unchanged by §0.369 (Low). (d) **decided, not built**: a member's rename carried onto the names records hold (rep-deals ANSWERS.md Q4 A — a stored name is history; "Left by §0.349" (b)) and the account's Assign Rep by id (Q10 A); "Left by §0.365" (k) and "Left by §0.367" (m) stay as filed (Jeff, 17 Dec: "Leave it"). (e) **an account row asking no owner** — no `ownerId` key: the API's shape, never the screen's — is an Admin's or a Manager's none and a Sales Rep's hers (`importBlankOf`, ownerDecide.js :112; build decision 3), where a deal's or a contact's is the importer's (Low; for Jeff to see). (f) **a contact import's new companies are always the importer's** (ModalLayer.jsx :576, `ownerId: currentUserId`; ANSWERS-2 Q100 A), whatever "New contacts go to:" says — one line to have them follow the choice, if Jeff wants it (Low; a question). (g) **the recheck's notes**: no words beside the duplicates step's held Import (unreachable today — the Preview's Import is held first); `CHECK_OWNERS_WORDS` is a developer's sentence, shown only if code sent the wrong check; the load's words twice on the choice while the team is unread (nits). (h) **`stampOwnerId` and `ownerIdForUpdate` (_lib.mjs :401, :439) have no caller left** — activities were the last; tests/failed-reads.test.mjs, tests/ownership-registry.test.mjs and tests/owner-kept.test.mjs still hold them — failed-reads runs `stampOwnerId`; ownership-registry and owner-kept pin their source — remove them with those tests, or keep them (found writing these docs; nit). (i) **deploy skew, as "Left by §0.366" (d)**: a server from before §0.369 reads no check on the leads, contacts or accounts bulk POST, so it answers the leads import's `?check=true` and the contacts and accounts imports' `?check=owners` as the bulk write itself — the rows the check sends may land while `checkBulk` reads the 200 without `checked` as unproven, "The file could not be checked — nothing was imported. Try again." (Low). (j) ~~**an account import's blank owner now goes to Me by default** (build decision 1; `blankChoiceOf`, ownerPicks.js :114 — the pick, else Me): before §0.369 an Admin's or a Manager's account import left a blank owner unassigned, kept so by the 15 Dec answer as noted (ANSWERS-2 Q100 A — "C. The importer, and account imports too" not chosen; §4.2 "A new company the contact import makes has no owner"); Jeff's 18 Dec words ("offer the same choice on contacts and accounts imports") name the choice, not its default — for Jeff to say whether the accounts choice opens on Unassigned instead (Low; a question).~~ **DONE 18 Dec** (Jeff: "Unassigned"): the accounts import's choice opens on Unassigned, Me and the members still to pick; a Sales Rep's blanks are hers. **Seen in the browser check, 19 Dec** (all older or cosmetic): (k) ~~**the deal window's Deal Journey draws the names of the stages reached almost unreadably** — the done and current labels are `T.ok` and `T.info` at 25% (`40`) on the dark panel (OpportunityModal.jsx :425), fainter than the stages not reached (Low; a one-line colour).~~ **DONE in §0.372**. (l) **a refused import says one thing three ways** — "Nothing was saved. 2 did not save. Nothing was imported. … Nothing was saved." — the receipt's words (importReceipt.js), the client's (bulkClient.js :61) and the server's each saying it (Low). (m) **the Reports sub-tab strip shows a small vertical scrollbar at its right** (ReportsTab.jsx :284 scrolls across, so a browser may scroll it down too; the cause read, not proven) (Low). (n) **at about 820 px wide the Pipeline list's Deal, Account and Rep columns and the Accounts names collapse or overlap** (seen in the pane; not read in code) (Low). Unchanged and still filed: the contact and account bulk PUTs' name rule ("Left by §0.365" (d)).
- **Left by §0.368** (18 Dec; its design critique, build, review and recheck; read in code unless said): (a) **the desktop header's Tasks badge is never drawn**: AppHeader reads `overdueTaskCount` and `mentionCount` (AppHeader.jsx :69-70, :470-475), which App never passes — no desktop overdue badge (CRITIQUE F-16; older than §0.368; Low). (b) **DONE in §0.391: a merge's server pick is still by stored name** (merge.mjs `mergedOwnerId`; "Left by §0.365" (b)): the windows now compare owners by id, so two different members holding one stored name are not asked, and a pick or a fill sends the stored name, which the server pairs by name (Low). (c) **a Sales Rep's account can be handed to a colleague outside the screen**: her Owner picker offers herself alone, but accounts.mjs's owner decision has no gate — a request naming any active, joined member on her own account is taken, as for contacts ("Left by §0.366" (a); Jeff, 18 Dec: "Screen only, file it (Recommended)"; Low to Medium). (d) **the account rail's Assign Rep suggestions for a Sales Rep are every active member** — her roster rows carry no role, and the typed label takes any text; the same roots as "Left by §0.365" (k) and "Left by §0.367" (m), kept as filed (Jeff, 17 Dec: "Leave it"; Low). (e) **the header's search still finds an account by its stored `accountOwner` text** (AppHeader.jsx :558, `also: a => [a.accountOwner]`): the row it draws is by id, so a renamed owner's new name does not find the account (Low). (f) **a Manager never sees Reports' no-owner line**: a Manager's Reports always carries their team gate (`roleGateOf`), so `showsNoOwnerLine` holds in use for an Admin with no slice alone (Low). (g) **the task rail's start is taken as it opens**: a team read after it opened does not move the picker onto the slice seed's member — the picker is held, saying the load's words, until then (Low). (h) **App.jsx's own `handleAddNew` (:938) is defined and called nowhere** (dead); were it called, it would open a new deal without clearing a seed left from before (nit). (i) **the account owner's from is not held in the write's own SQL**, as "Left by §0.366" (b) for the others (Low). (j) **the no-owner line and the figures beside it** (the review's accounts-owner-2 — decided, Jeff, 18 Dec: "Use "Closed won"", option B: the line names Closed won, not Jeff's first "Won Revenue", a label Performance never draws): what stays true — the line is drawn on Performance while the "Closed won" figure stands on the Pipeline sub-tab (ReportsTab.jsx :754), and for dates with no quota Performance's Team attainment shows "$X won" counting those same deals (`closedWonValue2`, :885, :953) (Low; a note, not a question). Unchanged and still filed: the account bulk PUT's name rule ("Left by §0.365" (d)); the Viewing bar's rebuild ("Left by §0.349" (t); DESIGN.md §6).
- **Left by §0.367** (17 Dec; its design critique (CRITIQUE §5 item 14), build, review and recheck; read in code unless said): (a) **a claim's Delete answers 200 for an id the org does not hold** — `{ success: true }`, nothing deleted, no audit row (Low). (b) **no approver-id column**: `approvedBy` is the approver's name as a label (`getCallerName`), so a renamed approver keeps the old name on the claims they approved (Low). (c) **a Manager may approve their own claim** — the server is org-wide for a Manager (Q3 A) and asks nothing of who the claim is for (design B's question, filed, not asked; Low). (d) **a SPIFF edited between the figure read and the write** is not held: `dealAsRead` holds the deal as read, nothing holds the SPIFF entry, so a claim can be filed at the amount it held a moment before (Low). (e) **the claim window's "Already claimed" reads the active SPIFF list only**: a claim on a SPIFF made inactive since is drawn "SPIFF", not its stored `spiffName` (its "$0" for a multiplier fixed in the review; nit). (f) **the decimal strings on screen**: a claim's amount and multiplier come from the database as text ("500.00", "2.000") — Home and the window draw a multiplier as "2.000×" (nit). (g) **DONE in §0.409**: **the SPIFF board's own amount and percent checks** (the settings half of `unchecked-percents-amounts`): a SPIFF of no known type, or an amount or percent `claimFigures` refuses, is saved on the board and refused only at a claim, pointing back to the board (Low). (h) **an old claim whose name two members share** stays readable, and a pending one editable, by both Sales Reps of that name until it is filled by the backfill or filed again (the count reports it; Low). (i) **deploy skew** (CRITIQUE M9): until prod ship 2, prod's old code — on the shared database — files claims with no `rep_id` and lets a Manager's PUT write `rep_name` alone, so a claim filed on dev can name two members, read by id; an Admin's or a Manager's claim window loaded before the deploy sends no `repId` and is told "Choose the member this claim is for." until a reload (Low). (j) **the guide disagrees with itself** on whether the claims are read again after a merge — §18b100 rule 6 says not, §18b108 rule 11 says so (with §4.2's "After a merge or its Undo"; nit). (k) **the backfill** (Jeff, 17 Dec, Q2: "Once, after prod ship 2 (Recommended)"): not written — once prod ship 2 is out, one fresh read-only count (the claims with no `rep_id` whose name matches exactly one member of their own org, those matching none or two, and per org the SPIFF entries the figure rule would refuse — no type flat, pct or multiplier, or an amount or percent it refuses; CRITIQUE M10), then one fill on Jeff's go: an empty `rep_id` filled, nothing overwritten, `--expect N`, `updated_at` not moved, the member held in the same statement (a row of that org, the only one of that name; CRITIQUE B5); until then the claims filed before `rep_id` are read by name (record-owner's two kept entries) (Medium). (l) **found in the browser check, 18 Dec: a Closed Won deal with no stored stage date reads "Closed Won · <today>"** in the deal window, whatever day it is (OpportunityModal.jsx's band date falls to today when `stageChangedDate` is empty; QA's "TEST §0.210 won deal" holds no stage or won date; older than §0.367; Low). (m) **found in the browser check, 18 Dec: a Sales Rep's copy of the roster carries `id`, `name` and `active` alone**, so her task rail's Assigned To cannot tell an invitation stored active (one reactivated before joining — QA's "TEST Profile Rep", Invited, no login) and offers it; the server refuses the pick in words (400 `invited`, read as Karen 18 Dec, nothing written); an invitation stored inactive, the usual, is left out already (Low).
- **Left by §0.366** (17 Dec; its design critique, build, review and recheck; read in code unless said): (a) **a Sales Rep's contact can be handed to a colleague outside the screen**: her contact picker offers herself alone, but contacts.mjs's owner decision has no gate (`ownerDecided` without `gate`, as tasks.mjs; leads and deals have theirs), so a request sent outside the screen naming any active joined member of the org on her own contact is taken, as a task's is (Q17) (Jeff, 17 Dec, Q6: "Screen only, file it"; Low to Medium). (b) **the from is not held in the write's own SQL**: step 5b reads the stored owner and decides; a reassignment between that read and the write is caught only by §0.365's `ownerWriteFilter` where the write holds the owner — the §0.285 / §0.289 form would hold it (Low). (c) **the deals CSV check-to-write window**: a member deactivated, or a deal reassigned, between the check and the write still refuses a later part, said by §0.365's `withEarlierSaved` words (Low). (d) **deploy skew**: a server from before §0.366 answers `?check=true` as the bulk write itself, so the screen's check writes; `checkBulk` reads its 200 without `checked` as unproven, "The file could not be checked — nothing was imported. Try again." — though the rows landed (Low). (e) ~~**the bulk POST's owner rule** (`importerOwners`, with "Left by §0.365" (d)): a deactivated or invited member named by name is not refused, and a typed name is stored in its own case beside the member's id; the check answers as the write does (build decision 3; Low to Medium).~~ **DONE in §0.369** (every bulk POST row by `decideOwner` — a deactivated member, an open invitation or a name two members hold refuses the file whole, its rows named, the member's roster name written beside the id; the check answers the same — `ownersDecided`, _lib.mjs :555). (f) **a Leads pick's from is the row as drawn**: after a stale refusal the row takes `current` only for the newest press, so an older press's refusal leaves the newer press's from (Low). (g) **a viewer with no member row here** (`myIdHere` null) is offered no "you": a task create offers "Me" (the server's caller); a Sales Rep's deal create offers none, "Sales rep is required" (Low). (h) **an owner id that is a Clerk id** ("Left by §0.365" (e)) reads as a former member in the pickers and is held greyed until a member is picked by id — after (e)'s read-only count (Low). (i) ~~**the task popups name the assignee by the stored name** (ModalLayer.jsx :1098, :1207 draw `assignedTo`; taskAlerts.js decides whom by id) (Low)~~ **DONE in §0.368** (the reminder and due popups draw the owner by id, `ownerLineWords`; none, no row). (j) **Leads' "named" leads** (a name, no owner id) now read as the pool for Distribute and Request — they were owned by the name before (`isUnassigned`; Low, for Jeff to see). (k) **LeadModal's kept copy carries `orgId`**, read by nothing beyond the org check (nit). (l) **the task rail's refused-notes notice on an org-switch unmount** is best effort: said only when `stillOrg` holds at the cleanup (Low). (m) **a contact or pipeline refusal in the whole-file check names no row of the file**: its `ids` are the link's (the contact, the pipeline), not the deals', so `precheckWords` says the server's words with no "Rows N"; an account refusal names its deals (the review; Low). (n) **the Closed Lost words say "the Sales Rep you chose", not the name**: useOpportunities holds no roster (the review; nit). (o) **the landed name can go stale**: `saveLead`'s `assigns.current.stored` is never cleared or read again by a list read, so after a member's rename a refused press puts back the older stored name until the list is read again (the review; the recheck's nit 3; Low). (p) ~~**the Leads bulk Assign and bulk Convert treat hidden ticks apart**: a lead ticked under All and hidden under Mine is now given to the pick (at ef4ea52 the pick skipped it; the bar's `selCount` counts it), while the bulk Convert beside it says "No lead selected is in this list." for the same leads — Jeff may want one rule (the recheck's nit 1; Low)~~ **DONE in §0.373** (one rule: only the ticked rows in view; Jeff, 19 Dec). (q) **`notesEdited` carries only the notes**: a completion type changed in the prompt after the refusal is not carried; the notice's "log them" opens the activity window on the old `refused.type`, which can be changed there (the recheck's nit 2; nit). (r) **line pins, not behaviour**: TaskRail's quick Complete gate (`canEditCrm(userRole)`) and the contacts save flag's org-switch reset are held by line pins alone (owner-pickers WIRING; org-switch-reset for the contacts reset) — TaskRail is drawn by no test — and the rails' `ownerBlankOf(...)` call sites by string pins (the recheck's partly closed finding); the deal window's "+ New Rep" gate (`seesAll && onAddRep`, OpportunityModal.jsx) by no test and no harness entry (read 17 Dec, writing these docs) (a test gap, Low). (s) **tasks.mjs's comment at the ownership check** (:157-160) still calls a rep completing a teammate's task an open question, decided 14 Dec (batch-plan ANSWERS.md Q15: no) — B12d's to rewrite, not done (nit). (t) ~~**the deals check is not one extracted refusal function**~~ **DECIDED 17 Dec — kept as built** (Jeff: "Accept"): the check's return sits in place in each bulk branch, after every refusal, rather than G2's one refusal function shared by the check and the write (an extraction broke 11 pins); the two answers are held equal by owner-decide's HANDLERS CHECK, the itest's CHECK and mutants moving the return above each link check (all caught). A new refusal added to either bulk branch goes above its check.
- **Left by §0.365** (17 Dec; its design critique, review and recheck; read in code unless said): (a) ~~**a lead Convert of a lead named for no member, or for a deactivated or invited rep, is refused at the deal's save**~~ **DONE in §0.366** (built 17 Dec, pushed to dev 19 Dec: the Convert seeds the deal window by id — the lead's owner when the window offers them, else the viewer for an unowned lead, else none with words naming who has it; a Sales Rep herself — `convertOwnerSeedOf`, CRITIQUE A8): the Convert seeds the new deal's Sales Rep from the lead (OpportunityModal.jsx's seed; LeadsTab.jsx `normalized.assignee || currentUser`), and on a create the name is new, so the rule answers 400 `noOne`, `inactive` or `invited` in words, nothing saved, until a member is chosen in the window. To build in B12c: no seed an active member does not hold, the picker by id; in the browser check meanwhile (the critique's F6; Low to Medium). (b) **a merge's owner pick** (merge.mjs `mergedOwnerId`) still decides by name between the two records, with no active check — the survivor can go to the archived record's deactivated owner; with "Left by §0.349" (e) and rep-deals Q14's list (F7(b); Low). (c) **a forged Undo keeps any owner id of the org**: contacts and tasks take `restore: true` from any role that may delete, and a restore keeps the owner id the body names, by id, at any status — a deactivated member, or another rep's id in the org (never another org's: the roster read is the org's). A question for Jeff: hold a restore's owner to the deleted row's own record, or to an active member (F7(c), design A's D17; Low). (d) **the contact and account bulk PUTs keep the older name rule** (`rekeyBulkOwners`, _lib.mjs): a name for no member stored unassigned, a deactivated member's name taken; ~~the bulk POST imports (`stampOwnerIds`) and activities likewise — with "Left by §0.349" (c)~~ **the bulk POST imports and activities DONE in §0.369** (`ownersDecided` with `create: true`; `activityOwnerOf`) — the two bulk PUTs remain (contacts.mjs :216, accounts.mjs :404, `rekeyBulkOwners`) (F7(d); Low to Medium). (e) **the heal of an owner id that is not an app id stopped** (graft 2: a held name is never asked): a record whose owner id is a Clerk id keeps it until a member is picked by id. Before the browser check, a read-only count on the app database (SELECT only), per owned table — `select '<t>', count(*) from <t> where owner_id is not null and owner_id not like 'usr\_%'` over opportunities, accounts, contacts, leads, tasks and activities (the critique's A5; Low). (f) ~~**the deals CSV overwrite is sent 400 rows a request**~~ **DONE in §0.366** (Jeff, 17 Dec, Q2: "Check whole file" — every part of the new deals and the overwrites asked of the server's `?check=true` before any write, nothing imported on a refusal, the file's rows named; its check-to-write window filed, "Left by §0.366" (c)): a refused part leaves the parts before it saved — said since §0.365, not prevented. To build in B12c: a whole-file pre-check (a dry run, or the screen's own check over every row) so nothing saves when a later part would be refused (Jeff, 17 Dec: "Say it, fix later"; F2; Medium). (g) **the deals GET's `dealVisibleTo` does not trim the owner id, though `mayMutate` does**: a rep is not shown a deal whose owner id is spaces, or her own id padded with spaces, which she can still save; `ownerAsWritten` bridges only the saves and ai-score — trim in `dealVisibleTo` (Low). (h) ~~**"the 33"**~~ **DONE in §0.366** (a name no member holds is drawn in the deal window's picker as itself, disabled — `HELD_NAME`, never a member; a pick by id moves it): deals saved before ids with a name held and no owner id stay unowned and count for nobody until a member is picked by id (rep-deals Q12 A's consequence; no heal under graft 2); B12c's picker is the way (Low). (i) **scripts/check-bundle.mjs's help text says `VITE_CLERK_PUBLISHABLE_KEY=pk_test_x npm run build` "must exit 0"** (:137), and its key regex (:88, three or more characters after `pk_test_`) refuses it — the key the guard documents is `pk_test_dummy`; fix the help text or the regex (nit). (j) ~~**Automations' task assignee picker**~~ **DONE in §0.366** (Jeff, 17 Dec, Q4: "Same as owner pickers" — `taskOwnerOptionsOf`, a held assignee drawn under their own name, disabled; screen only) (`assigneeOptions`, src/utils/automationEvents.js, drawn by AutomationsDetail.jsx) offers every member not stored inactive (`u.active !== false`) — deactivated members and pending invitations (stored `active: false`) are already left out; it differs from `ownerPicksOf` only for an invitation reactivated before joining (`active` true, still Invited, no login) and a row with no `active` flag: a rule's parameter, not an owner a save sends — the server hands a task on from an assignee who is not active (§0.308). Jeff's call whether it offers only `ownerPicksOf` (Low). (k) **a rep's directory rows carry no invitation signal** (Jeff, 17 Dec, Q5: "Leave it" — kept as filed): a member who is not an Admin or a Manager reads the users GET as `{ id, name, active }` (users.mjs:573-574 as read 17 Dec), so `isOpenInvitation` is always false there — a member reactivated before joining (`active` true, still Invited) is offered in a rep's task and contact rails and refused by the server, 400 `invited` in words; owner-picks' RULE holds Admin-shaped rows only (the recheck's nit 2; Low). (l) **the deals bulk PUT and the deals DELETE keep the check-to-write window**: `bulkUpsert` writes under `ownerMayWrite`, not `readHeldWrite`'s narrowed filter, so a row the check saw as the rep's whose owner is taken off before the write is still written where the org hides unassigned deals from reps; the DELETE likewise; their answers are counts and ids only, nothing of the deal shown (the recheck's nit 4; Low). (m) **the gates fake answers no row for an Admin's or a Manager's missed deal write**: answers.mjs records the three takenOff requests' Admin and Manager answers (the save 403 `own`, the note and the people op 409 busy) as expected, where on the database their write has no owner arm and lands — a fake answering by the filter, as the database does, moves those lines (the recheck's nit 5; a test gap, Low). (n) ~~**a stale deal window sending its old id and old name together still undoes a reassignment**~~ **DONE in §0.366** (an untouched owner sends neither key; a pick sends the owner its picker opened on, and one since changed is a 409 `stale` naming who has it now — `decideOwner` step 5b; the from not held in the write's SQL, "Left by §0.366" (b)): the window sends its whole form, the id beside its own member's name is taken (owner-ids.itest STALE COPY asserts it lands) — last writer wins, as before §0.365; closed only by B12c's "from" id (the recheck's observation 6; Low). (o) ~~**the stale words**~~ **DONE in §0.366** (Jeff, 17 Dec, Q1: "Keep edits, name owner" — a pick from a stale picker reads its record's own words naming who has it now, `OWNER_WORDS.moved`; step 6's generic words stay, for a request no screen sends): "The name sent for the owner is not the member sent with it. Reload the record and choose the owner again." — generic, one rule over five records, where the critique's (A2, graft 1) were the deal's ("The Sales Rep shown and the member sent differ — reload the deal and choose again."); a question for Jeff (nit).
- **Left by §0.364** (16 Dec; its builders and reviews; read in code unless said): (a) **the deal window's Contacts change still sends both lists whole** from the copy it opened, so it can undo another session's add or remove (Medium; recommended: the same `people` operation). (b) A deal save names an account id a rep cannot read and is answered its name (`accountLink`; older; Low). (c) A report filter names a member by name, so two of one name are both matched; recommended: pick the member by id (Low). (d) The email does not carry the warnings the screen shows (a filter that names nobody, a list cut; Low). (e) A mail that may have gone is logged "Not sent" (Low). (f) A member named "Unassigned" reads as nobody's in a report (nit). (g) The delivery job has no time budget of its own, and the email's link opens the front page, not the report (Low). (h) A viewer who does not hold a contact whose name holds a comma reads its pieces apart (nit: the text alone cannot say). (i) A deal's older whole-list body still lets a rep store a colleague's contact id (no name is answered) (Low). (j) A contact on a deal whose name the text alone gives, with a comma, reads in pieces; linking them leaves the old pieces as rows, each taken off by name (nit). (k) A contact id whose contact was deleted stays on the deal (an Undo brings it back); where the text has no name for it the place reads "(no name)", as a contact with no name does, which a raw export of the contacts text shows (nit). (l) A saved report's save still writes its other columns (name, sharing, definition) from its read, so a rename can undo a share made in the same moment; a save that names the schedule writes the rest of its config from its read (older; Low). (m) Old words holding an address in a report's last error (from before §0.298) are cleaned only by a save of the schedule, never answered (nit). (n) A report bar cuts a long shared member name with an ellipsis; the whole label is in its hover title (nit). (o) A schedule inside the hour the clocks skip is not sent that day, a weekly one not that week (older; seen in a year's simulation in six zones; Low; recommended: the first minute after the gap). (p) The deal window's × on a person drawn with no name can leave the ids and the text lined up wrongly for a viewer who holds none of them (older; Low; recommended: rebuild the text as Reports does, with (a)). (q) Giving a slot back has no guard against a second claim in the same minute (runs are five minutes apart; nit). (r) A stored text holding a stray piece of a comma name ("Jr.", from any typed or imported text) rejoins with that name after an add; a person named twice keeps only the first entry on a write (older; nit). (s) When an answer proves nothing, the screen works the change out over the viewer's own contacts: a deleted person with a record merged into them reads "(no name)" there until the lists are read again (nit).
- **Found by the browser check of 17 Dec** (the batch plan's step 13; seen in the browser, then read in code): **the report builder's "A blank canvas" keeps the last report's source, fields and chart** — its press clears the name, filters, dates and preview but not `builderSource`, `builderDims`, `builderMetrics` or `builderChart` (ReportsTab.jsx, the start cards), so after a saved Activity report was opened and Cancelled, Blank canvas opened on Activity grouped by Date, Type and Rep. Older (since `ed34ca9`, 14 Sep), not made by B7-B11; Low. Fix: the Blank press sets the Opportunities defaults the builder starts with.
- **Left by §0.363** (16 Dec; its builders and reviews; read in code unless said): (a) **the deal's stage strip shows "—" for the day each stage was entered**: it reads `enteredDate`, which nothing sets; the deal's stage history holds the days (Low). (b) The account history's CSM line reads a column no account has, so it never shows (nit). (e) **A completed erasure does not clear a saved report that names the person** — its name, description and filter (Medium; a name or an email left after an erasure). (f) A shared history report shows the record's name to every member who can read the report (Low; as its title did before). (g) Home works an account's links out once for each pinned account history: under 25 ms where contacts and deals carry an account id, about half a second each at 700 accounts and 3,000 contacts where none does (Low; speed only). (h) The role's gate is built anew on each draw of Reports (nit; speed only). (i) A history report saved before §0.363 names no record and opens on every activity; nothing in it says which record it was for, so it is saved again by hand (Low). (j) An old task marked Completed with no completed date and a due day still ahead stands under Upcoming as TASK DONE (Low; older rows only). (k) The deal log's "M logged" counts an open overdue task (Low). (l) Two records of one name with nothing beside it (no parent, no title) — the one without reads as the bare name; and a printed account or contact history's heading is the name alone (nit). (m) A future-dated activity counts as one of a report's latest months (nit).
- **Left by §0.362** (16 Dec; its maps and reviews; read in code unless said): (b) (set right 22 Dec: its boxes ARE drawn on the deal, account and contact windows, but what is typed in them is stored nowhere; the page does not say so) **A custom field defined in Settings is drawn on no record and stores nothing** — the panel keeps the definitions alone; a paying customer would meet it (High before launch). (c) **The deal window's Reason Won saves nothing**: the deals server has no such key or column. (d) A new report typed on after its Save was pressed stays open, and its next Save makes a second report (Low). (e) Duplicate, its answer unreadable, shows the original's delivery on the copy until a reload (Low). (f) The scorecard and Stuck deals read the period's logs, so a deal last touched before it reads as never (Low). (g) Territory coverage: a Sales Rep whose territory is on their profile alone is not told of it, their list of members holding names alone; and its per-rep average divides by the members in scope, not those who sell (Low). (h) The leaderboard's "Trend (6mo)" reads the period's wins, so a short period draws a short trend; the leads-by-rep table is cut to ten rows and says nothing (Low). (i) A pinned report its owner stops sharing stays pinned, unseen, and counts in the 50 (Low). (j) The Actions report's "All reps" hands a Manager the whole org's log, the box their team alone (recommendation-log.mjs reads no team; Low). (k) `reportsTimedActivities` is handed to the library and read nowhere (nit). (l) **Closed deals imported before this batch** hold no won or lost date and count as closed the day they were imported, on every screen; their dates alone do not tell them from deals closed here before the won date was kept, so nothing was guessed (Jeff to decide, if any matter). (m) An import's Overwrite that moves a deal to a closed stage dates the close by the import day too (_stage.mjs; Medium; with the create's dates, ANSWERS-2 Q1, the batch plan's step 37).
- **Left by §0.361** (16 Dec; Leads, read in code, not seen in a browser; Low): "Save & open in Cockpit" in the New Lead window only writes the choice down, and the Leads tab reads it once, when it opens — pressed on Leads it stays on Triage; two saves at once on one lead can write over each other (leads.mjs merges over the row it read and writes every column but the owner id, so a status change beside an assign can put the old name back over the new owner); a lead list read begun before an assign and landing after its answer shows the old rep until the next read. Recommended: one Leads batch — the tab follows the choice, and a lead's save writes only what it names.
- **Left by §0.359** (15 Dec; its reviews, read in code): (a) **a quota stored for a member who is no Sales Rep and owns no deal any more can be neither seen nor cleared** — they leave the board, `PUT ?quotas=true` refuses them, which no screen counts since §0.361 (Reports' team quota adds up who sells); a rep made a Manager could already keep one (Low). To build: list on the board, for an Admin, a member whose stored plan for the year is above 0, and let the server take a save for one. (b) ~~**A team note can still reach a role that cannot mark it read**: a Read-only member, a Dispatcher or a Technician on the team reads it unread for good (coaching-notes.mjs, requireWrite before "read"; Low). "Mark read" writes only the reader's own entry, so it could be let past the gate — Jeff's to decide, it opens a write to read-only roles.~~ **DONE in §0.371** (Jeff, 19 Dec: "Yes, mark read only (Recommended)"; guide §18b185 rule 6). (c) **A quota is cleared only box by box** (its browser check, 16 Dec; older): with the yearly figure blank "Split evenly" is off and the quarters left read "$40,000 over", so each quarter is blanked by hand. Recommended: a blank yearly figure lets "Split evenly" blank the rest (Low).
- **CLOSED in code 15 Dec by §0.359 (Jeff: "build A") — built, its browser check PASSED 16 Dec (state §0.359), pushed to dev 16 Dec; on prod the old list stands until the next ship.** **FOUND ON PROD 15 Dec (Jeff: "Still shows $0 closed for Jeff") — Sales Manager leaves out the deals of a member who is not a Sales Rep, and says nothing** (Medium). UKG's "Shell - Timesheets Use Expansion" ($69,500), won 15 Dec, is stored right (Closed Won, won date 2026-12-15) and `quarterAttainment` over it gives 69,500 closed for Q1 FY2027 (run, 15 Dec); but its owner is "Jeff Russell" (Admin), and the tab lists only role `User` (SalesManagerTab.jsx `allReps`), where the member "Jeff Russell (UKG)" is the other one, with one open deal ($25,000). So 19 of UKG's 20 deals count in no row and no Team total: the won one, 12 open ($598,679) and 6 lost (read in the database, SELECT only). The same evening, on Jeff's ask, the won deal was moved to "Jeff Russell (UKG)" in the live app (03:13:08 UTC 16 Dec; nothing else of it changed) and the tab reads $70K closed for them and the team; Jeff then moved the 12 open ones (03:14-03:15 UTC): that member then owned 13 open ($623,679) and the won one; the 6 lost followed at Jeff's ask (03:20-03:24 UTC; only their rep, owner and stamp changed), so that member owns all 20 (read in the database, SELECT only). The rule is decided: both lists below, the recommended one. Same on HEAD: §0.351 (B3) matches by owner id, but for the same list of members. The Monday digest's reps are role `User` too (_jobRoster.mjs). The Pipeline's Rep box already offers every member who owns a deal (`repChoices`, §0.355). Jeff's to decide: list in Sales Manager and the digest every Sales Rep and any other member who owns a deal (recommended — Pipeline's rule), or keep Sales Reps alone.
- **Left by §0.312** (30 Nov; its map and two reviews; read in code unless said): ~~(a) **Jeff to confirm two edges of his rule**~~ **CONFIRMED 15 Dec** (Jeff, Q15: both kept): a release above the board's top — the page's header and its toolbar — is a cancel, nothing sent; a release over a layer drawn over the page (a popup that opened mid-drag, a window) is refused, so no deal moves behind it (recommended: keep both). ~~(b) A card whose node is put back mid-drag~~ **DONE in §0.374** (the card's own node ends the drag) (an earlier drag of it refused while a second is out) fires its `dragend` on a detached node, which reaches neither React nor the document: when that drag ends without a drop the board takes (a cancel above the board, over a layer, Escape) the drag state stays, the card dim, the document's listeners on, until the next card drag; a file is never taken and a layer's area refused, but a later drag of text, a link or an image released under the board moves that deal (older, in a narrower form — a release on a column did). Low. ~~(c) The card's `onDragStart` sets no `dataTransfer` data~~ **DONE in §0.374** (Pipelines' two as well; Firefox not tried) — Firefox may not start such a drag (unverified; Jeff uses Chrome); Settings → Pipelines' two drags likewise. Low. (d) **DONE in §0.444**: Dispatch's week board: the technician-name column, the day header and the space under the last row refuse a drop (the same class; a drop there names no day). Low. ~~(e) Settings → Pipelines: a 10 px gap between pipeline cards refuses; a card takes any drag (a stage drag lights it, moves nothing).~~ **DONE in §0.375** Low. ~~(f) The board's caption "Sorted by urgency · last action" (PipelineTab.jsx) claims a sort the board does not do.~~ **DONE in §0.374** (the caption is gone) Low.
  **Decided 15 Dec** for (a) (Jeff: "A"; batch-plan ANSWERS-2.md Q15): keep both edges as built — a release above the board's top (the page's header and toolbar) cancels, nothing sent; a release over a popup or window drawn over the page is refused, so no deal moves behind it.
- **DONE in §0.442** (Q89 A): **A customer's documents name the rep by no one rule** (filed 16 Nov, the §2.4 re-read; read in code): the PDF names the quote's maker (the deal's rep once the item above lands); the quote email whoever presses Send (signature and reply-to, quote-email.mjs:188-196, :254-256 — Jeff's 9 Nov Q3); the on-screen preview (QuotesTab.jsx:298-387) and the print copy (:125-135) name none. One helper for all four, as `src/utils/orgIdentity.js` is for the org? Jeff's call when built. Low.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q89): the on-screen preview and the print copy name the deal's rep (the quote's maker where the deal has none), by one shared rule with the PDF; the email keeps the sender, as Jeff chose on 9 Nov. Waits on: the batch plan's step 98 (Quote PDF, email, Price Book, quote templates and invoices).
- ~~**A convert's deal answered after an org switch leaves its lead as it was** (§0.253's review, 16 Nov; read in code): the deal is stored in the org it was made in, but the answer is dropped on the switch (`stillOrg`), so the lead is not marked Converted and nothing says so; a request that threw ("could not be reached") marks nothing either — the deal may or may not exist. Low.~~ **DONE in §0.373** (the deal's request marks the lead; guide §18b187 rule 1).
- ~~**A convert's Account is the lead's company as typed** (§0.253's browser check, 16 Nov): a company no saved account has is refused at Save ("isn't a saved account … use Create"). Jeff may want the convert to offer the account by the lead's link, or Create with the name. Low.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q11): where no saved account has the lead's company name, the convert offers Create with the typed company name, and the deal links to the new account (not "keep refusing"). Waits on: the Leads tab and lead requests batch (the batch plan's step 35).~~ **DONE in §0.373** (Create stands under the field).
- ~~**The bulk Convert's note miscounts when a Converted lead is ticked** (§0.253's dev check as Karen, 17 Nov; observed on dev): with one Converted lead and two others ticked, the window opened on the first of the two and the bar said "Opened a deal for 1 of 2 — the other 2 stay selected; convert each after this one." — "1 of N" counts the leads that can convert (`picked`), "the other N" every id still ticked, the Converted one too (src/Tabs/LeadsTab.jsx:706-718; a ticked id not in this list counts the same). Recommended: count the others that can still convert, and say a Converted or unlisted lead left ticked apart — or untick a Converted lead. Low.~~ **DONE in §0.373**.
- ~~**The deal window's Contacts "add new" opens nothing** (§0.252's map, 16 Nov; read in code): ModalLayer passes no `onOpenNestedContact`, so the press falls to `setNestedModal`, which nothing draws — the contact search is cleared and nothing opens. Low.~~ **DONE in §0.372** (Jeff, 19 Dec: "Make it work (Recommended)").
- **DONE in §0.435**: **A backup restore puts a deal's team notes back unchecked** (§0.252's map, 16 Nov; read in code): backup.mjs runs `restoredHistories` over the two histories only; the notes go back as the file has them. Low.
- **A create takes a body's stage date and won date as sent** (§0.252's map, 16 Nov; read in code): sanitize keeps `stageChangedDate` and `wonDate`; the import's days-in-stage backdate relies on the first. Noted, not judged — Jeff's call whether a create's are the server's.
  **Decided 15 Dec** (Jeff: "Recommended"; batch-plan ANSWERS-2.md Q1): option A, check and fill the gaps — on a new deal the server keeps a sent stage date or won date only if it is a real day no later than today, otherwise it uses today; a deal created as Closed Won with no won date takes its stage date. The import's backdate keeps working. A create's lost date (also taken as sent) was not asked.
- ~~**The History tab drops a typed activity when another tab is picked** (§0.252, 16 Nov; read in code; older): the tab's draft is its own and goes with it; the window holds a tab switch only while a log or a Documents batch is out. Low.~~ **DONE in §0.372** (held by the window; guide §18b186 rule 4).
- **Quotas — what the quota batch left** (§0.203's design and review, 15
  Oct; read in code):
  - Reports has no fiscal-year picker: each view reads this fiscal year's
    plan; and custom dates carry no quota (a prorated one is not built).
  - ~~The health score measures a quarter's wins to date against the whole quarter's quota, so early in a quarter every rep reads at risk~~ **DONE in §0.370** (judged by Pace, Sales Manager's and the digest's one rule, guide §18b184).
  - The board on a phone, and Home's card on a phone, are not laid out.
  - ~~Home's quota card shows "No quota set" for members no plan can be set for~~ **DONE in §0.370** (left out for a member who is no Sales Rep, owns no deal here and holds no plan).
  - ~~Dead code: `src/components/QuotaRepCard.jsx` (imported nowhere, with
    the whole-row save-as-you-type shape §0.170 removed) and unread locals
    in SalesManagerTab.jsx.~~ **DONE in §0.371** (deleted).
  - **DONE in §0.413**: The Fiscal year page's side panel counts are invented.
  - **DONE in §0.407**: The Teams page's "QUOTA Q" column and the member profile page's
    static "—".
  - **DONE in §0.406**: sanitize still carries the old keys (`annualQuota`, `q1Quota`…,
    `quotaType`), kept as stored; remove them from the code and the pin
    (never from storage).
  - Month-by-month attainment; a quota CSV import; a "Copy last year's
    plans" button and a last-quarter reminder.
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q111): build the quota board's extras after prod ship 4 with the other optional features, in the plan's order. Waits on: the batch plan's step 116 (Feature: quota board).
- **A screen loaded before another change saves its old copy of the fields
  that are not links** (the pre-ship sweep, 12 Oct — older than §0.198,
  whose pre-ship round leaves only untouched LINKS out). The contact rail
  sends the whole row: a stale owner (and a rep can re-claim a row unassigned
  since) and org-chart lists (managers, direct reports) go back. The account
  rail sends its name — the rename cascade then copies the old name onto the
  account's deals and contacts — and its owner. ~~The deal window sends every field but its links, dates, stage and forecast category.~~ **The deal window DONE in §0.372** (guide §18b186 rule 1); **the account rail DONE in §0.379** (guide §18b193 rules 1-2); **the contact rail DONE in §0.381** (guide §18b195 rules 1-2). The Tasks tab's snooze and Complete send the
  task row they hold, a merge's moved links with it — the complete sends
  `next` and the snooze a whole row (without the feed's `source` and
  `when`); tasks.mjs merges it (:142, as recorded), so a stale link is asked
  again (§18b125 rule 1) — a partial body needs `ownerIdForUpdate` read
  first (the refusal sweep's OUT, §0.245, 11 Nov). Since §0.199 a stale row
  naming a link the stored row no longer holds, whose record was deleted
  since, is refused; the Tasks tab's Complete and snooze say that refusal
  (§0.245), and the task rail's Complete too (§0.199's re-check).
  Recommended: the same rule as the links (send what changed), or a
  stale-row check on the server (`updatedAt`). Jeff decides.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q9): send only what changed. The deal window, the account rail and the contact rail each send just the fields the member edited, as Dispatch, the Price Book and the links already do. There is no server stale-row check and no schema change; where two members edit the same field, the later save wins. Built in the deal window, account rail and merged-away rails batches (plan steps 34, 44, 45).
- **DONE in §0.396** (a blank is an empty list, in both): **An empty value on a task's chips or an activity's list is stored as
  before batch 4** (§0.199's re-check; read in code): batch 4 asks no link
  for `''`, and each sanitize stores what it did. A task PUT with
  `contacts: ''` stores the empty string in the jsonb chips column (tasks.mjs
  sanitize, `?? null`); an activity PUT with `contactIds: ''` rebuilds the
  list from the stored `contactId` (activities.mjs sanitize), dropping the
  other contacts it held. Which screens can send either was not read.
  Recommended: read `''` as an empty list in both sanitizes.
- **DONE (the claims in §0.218, Dispatch in §0.392 — its edit sends only what was changed): After a merge or its Undo, the merging session does not read its SPIFF
  claims or Dispatch's lists again** (the pre-ship sweep, older than
  §0.198; narrowed by §0.207, which reads contacts, deals, tasks and
  activities again after a merge and its Undo, and accounts after an
  account's — Jeff, 17 Oct: "Fix all four now"). An account merge
  renames SPIFF claims' account name and moves Dispatch's customers' and
  jobs' account (merge.mjs); the claims are read once per org (an App
  effect) and Dispatch's lists by the tab itself, so the merge hook reads
  neither again (read in code; what a screen then shows or sends was not
  read). Recommended: read them again after a merge and its Undo.
- ~~**A deal with an empty Account text cannot be saved untouched** (the
  sweep; as in prod): the window asks "Account name is required" even when
  the deal holds an account id. Minor.~~ **DONE in §0.372** (saved with its link as it stands).
- **Log Activity from a contact whose account was merged into one the
  caller's list does not hold** (the sweep): a new activity's untouched
  Company is refused, and the picker offers Create, which would make the
  survivor again. Recommended: hold the survivor by id, or say "ask your
  manager" as `siteOutOfReach` does. A rep cannot link anything to a
  merged-away account whose survivor is outside her list either, and the
  "merged" line does not name the survivor (the pre-ship audit).
- **DONE in §0.294 and §0.296** (a panel waits until the lists it draws from were read; re-read 22 Dec): **An activity opened before the accounts list holds its account** shows an
  empty Company while holding the link; a deal picked then fills it with the
  deal's account (the sweep; worse in prod, where an untouched Save erased the
  link). Timing only; how often it happens is unverified.
- **What the AI score's prompt may name, within an org** (§0.192's review,
  9 Oct). ai-score looks up the deal's and its activities' contacts in the
  org, so for a rep it can name a contact owned by another rep — as it
  already sent the deal's whole contacts text and every rep's activity notes
  on the deal. Never another org's. Jeff decides: org-wide (as now), or the
  caller's read scope (`crmReadScope` 'own': their contacts and the
  unassigned, and their activities).
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q63): the whole deal, as now — one explanation per deal, built from all its contacts and recent notes in the org, shared and cached for everyone who may ask. No change to build.
- **One person shown twice** when a deal's names and ids are out of step and
  the caller's list lacks that contact: once unnamed with their touches, once
  by name without. dealEngagement.js never pairs an unheld id with a name by
  position, so a wrong name is never shown; Jeff decides whether to pair the
  newest names with the ids (suffix alignment) instead. §0.192.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q8): keep it, never guess. dealEngagement.js still pairs no unheld id with a name by position, so one person may sometimes show twice but never under someone else's name. No change to build.
- **The deal's contacts after a merge, a rename, a Reports edit** (§0.192's
  read, as recorded):
  - merge.mjs rewrites `activities.contactId` and `opportunities.contactIds`,
    not `activities.contactIds`, `tasks.contacts` or the deal's text; the
    readers fold a duplicate into its survivor (mergedIntoId), the rows stay.
    **DONE in §0.390** for merges from then on.
  - A contact rename does not reach a deal's text (an account rename does).
    **DONE in §0.391** (their next change of name or title; a deal renamed
    before keeps what it holds).
- **Other single-contact and by-name readers of the same class** (§0.192, as
  recorded): MeetingPrepPanel lists the account's contacts by
  company name, not the deal's own; ~~TaskRail's related activities and
  ContactMergeReviewModal's counts read `contactId` only; a task
  completion logs one contact; ActivityDetailDialog shows the first~~ (**DONE in §0.390 and §0.397**); Quick log logs one contact, by design (recommended: keep it; Log Activity takes several); ~~the
  public API gives `contact_id`, not `contact_ids`~~ (**DONE in §0.437**: both); ~~an inbound email's
  activity has no deal, so it counts for no deal's engagement~~ (**DONE in §0.430**: the contact's one open deal).
- ~~**Activity fields no column holds** (as recorded): `a.company`,
  `activity.companyName`, `a.salesRep` are read in places; QuickLogFab writes
  `salesRep`, `companyName`, `opportunityName`. A guard like
  tests/deal-fields.test.mjs's, for activities, would hold the class.~~ **DONE in §0.377** (the reads were gone since §0.339; the calendar's Log meeting sent the last `companyName`).
- ~~**The deal form's "+ New Contact" does nothing** (sets a state nothing
  draws; ModalLayer passes no handler). §0.192, as recorded. The dead code
  beside it — `NestedNewContactForm`, `showAccountSuggestions`, the props
  `onSaveNewContact`, `onSaveNewAccount`, `onAddContact` and
  `onOpenNestedAccount`, and ModalLayer's handlers for them — was deleted
  in §0.198 (D20, 11 Oct). The button and the `nestedModal` state it sets
  (read nowhere) stay until the button is decided.~~ **DONE in §0.372**; `nestedModal` is gone.
- **The account delete guard reads a deal with no `accountId` by name** — **DONE in §0.383** (the one account its name reads as, never either of two twins; a press in send order; the twin held in the batch — guide §18b197)
  (useAccounts.js and _openDeals.mjs, read 11 Oct). 28 of the 85 deals carry
  none (SELECT 12 Oct: org_3BDQ 23 of 51, UKG 2 of 17, org_3B8T 3 of 3,
  org_3K6L 0 of 14); the other 57 carry an id, each naming an account of the
  deal's own name in its org, and the guard reads those by id. A deal with
  none keeps none until its Account is picked or changed (an untouched Save
  keeps the link as stored), so an open one named after two accounts would
  block deleting either; no UKG deal is named "Shell - Port Allen".
- **A delete's Undo cannot put an account back under a parent deleted or
  merged away since** (§0.198; an Admin's, and rare). Since §0.198's fix
  rounds the Undo is a restore: the delete answers its row and each
  sub-account as stored when its write ran, and the Undo re-sends exactly
  those — each deleted row and each promoted sub-account with its fields,
  its parent, its tier and its owner as stored (not the date it was
  created: below), legacy shapes included (a tier-'account' row under an
  account, a business unit at the top), and no territory rule met —
  checked that the tier is one the rule knows, that the parent is a live
  account of the org, no site, under which no loop forms, and that no
  account under it would not rank below it. The server honours the mark
  for an Admin alone, and on a PUT only for a top-level row the body names
  a parent for (the Undo always names one); one for a row that has a
  parent now, moved by another session since the delete, is refused 409
  ("“K” was moved since the delete — not put back."), never run as a move
  (§0.198's sixth fix round, from the behaviour critic's finding: as a
  move it overrode that session's move, and D22 could move every deal of
  the row up). It moves no deal. So a parent that is gone refuses it, and
  so does a sub-account added under the lifted account since that would
  not rank below it (a business unit under a business unit, anything under
  a site; a site under a business unit stands), and the toast reads "Could
  not restore …", naming the account refused. A row stored before the rule
  under the lifted account that does not rank above it refuses it too —
  the Undo put such a row back exactly before §0.198's fifth fix round;
  none in today's data (SELECT 12 Oct, all 829 accounts: the 13 that do
  not rank above their parent each stand straight under a top-level
  account, so no delete lifts one's parent). A refused re-save leaves the
  Undo taken in part: the deleted row is posted back, the sub-account
  refused stays where it stands, and the list is read again. Before
  §0.198 it restored as it was, under a parent id that named no account.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q30): keep the refusal, as recommended below — no change; the message says why, and nothing is put back in the wrong place.
  Recommended: keep the refusal.
- **DONE in §0.389** (as recommended below: the delete answers the parent's
  tier, the restore refuses where it changed since): **a delete's Undo can put a
  business unit back under a business unit when the deleted account's own
  parent is re-tiered before it** (§0.198;
  the behaviour critic, 12 Oct; rare, an Admin's). The restore checks the
  parent it puts a row back under for being there, itself, a loop, a site
  and a merge — not for its tier now. P a business unit under the account
  G, a site K under P: P deleted, then another session moves G under H (G
  a business unit now); the Undo posts P back under G as a business unit
  and K under P as a site — a unit under a unit, four levels deep (201,
  200). The delete answers no parent's tier, so the restore cannot tell
  this from UKG's 13 tier-'account' rows straight under an account, which
  it must put back as stored — a plain rank check would refuse those too.
  Beside the refusal over a sub-account added since (the item above),
  which covers the child's side. Recommended: have the delete answer each
  parent's tier as it stood and the restore refuse when that tier differs
  now, with an integration test, in its own batch.
- **A delete's Undo does not put back what the delete re-fitted below the
  accounts it lifted** (§0.198; the mechanics critic, 12 Oct). The lift
  re-fits a row stored before the rule under a lifted sub-account (an
  account under an account becomes a business unit), and the Undo re-sends
  only the rows the delete took and the sub-accounts it promoted, so that
  row keeps its new tier. A SELECT of 12 Oct (the critic's): 13 rows stored
  so misfit, none under a row that itself has a parent, so no delete of
  today's data meets it.
  Recommended: keep. **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q31): keep it as it is — no change, and the entry is closed as accepted. Not chosen: have the delete answer those tiers too and the
  Undo put them back.
- **Left by §0.316** (1 Dec; its review; read in code; none fixed): (b) the last-edited time of a restored account is the Undo's — by design (an Undo is an edit), said here so it is not read as a gap (nit); (c) **DONE in §0.383** (`createdAtTextOf`'s to_char, alike under every DateStyle, none outside years 1-9999 — the Undo dated the Undo; guide §18b197 rule 6) a created date the rule cannot read — under a DateStyle other than ISO, or a stored 'infinity', BC year or year past 9999 — refuses the whole Undo (400), where before §0.316 the row came back dated the Undo; no path of the app writes such a value and no code sets DateStyle (the review: refuted 2/2 as unreachable; `to_char(created_at, 'YYYY-MM-DD HH24:MI:SS.US')` would take DateStyle out) (nit).
- **Left by §0.317** (1 Dec; its review; read in code; none fixed): (b) ~~an activity's Undo still stamps the owner as a create does (`stampOwnerId` by the author name) — older; the §0.317 mark reads only the date; a task's keeps the owner id it was stored with since §0.365 (ownerDecide.js's restore step) (Low)~~ **DONE in §0.369** (the Undo keeps the owner it was stored with, by id in this org, any status — `activityOwnerOf`, activities.mjs :139-144); (c) ~~an activity's Undo drops its email envelope (`emailFrom`, `emailTo`, `emailCc`, `emailMessageId` — not in `sanitize`), so a logged inbound email comes back without them — older (Low)~~ **DONE in §0.396**; (d) ~~a task's and an activity's Undo keeps the screen's copy on screen, not the row the POST answers — the restored created date shows after a reload (older; nit)~~ **DONE in §0.396**.
- **A delete's batch can miss a sub-account added inside its own
  transaction** — **DONE in §0.383** (the lift answers its own rows as they stood, one statement; guide §18b197 rule 5) (§0.198; the server critic, 12 Oct). The batch reads the
  sub-accounts it answers, deletes, then lifts whatever still names the
  deleted account — separate statements in one HTTP transaction at the
  server's default isolation (drizzle's neon-http batch names none), so a
  sub-account another session commits between the read and the lift is
  lifted but missing from the answer, and the Undo does not put it back
  under the restored account. Rare: the window is inside one round trip.
  Not closed in §0.198: drizzle 0.45 can write the lift as one statement
  that returns the old parent and tier (`update().from()` over a select of
  the same rows), but how Postgres re-reads that select under a concurrent
  write was not proved — the sandbox had no database. Recommended: that
  one statement, with an integration test, in its own batch.
- **D22's edges** (§0.198; Jeff, 11 Oct: "Move them up"). A move that makes
  an account holding deals a site, and a merge into a site, move those
  deals up to the account above the site, Site Name the site, in the same
  write; a merge's Undo (§0.207 — the toast after a merge, and Past
  merges) puts back each one still where the lift put it, by its lift
  alone, and never onto a site: while the account merged away is a site
  the deal stays, counted (Jeff, 18 Oct: "Leave such deals and count
  them"). A merge that lifts its survivor to the top level makes it an
  account, so the deals it takes are not left
  on a site. A screen loaded before either keeps the lift when it saves.
  Left:
  - deals already on a site before §0.198 are moved by nothing — a
    delete's Undo included: UKG's 6, each on the site's own id (SELECT 12
    Oct; §2.4);
  - a deal with no account id is moved by its name only where no other
    account has the name (UKG's "Shell - Port Allen" twins: neither's by
    name, unless they are the two merged), so such a deal stays named after
    the site;
  - a merge into a site that already stood at the top level (stored before
    the rule) leaves the deals on the site;
  - a merge moves the merged-away account's deals, not the survivor's own
    deals already on the site;
  - an account edit has no Undo: moving the account back does not move its
    deals back;
  - a screen loaded before a merge into a site that has been deleted since
    is refused 404 when it saves the merged-away id: the walk cannot reach
    the account above a site that is gone (one into an account deleted
    since, a site with no account above it, or a site moved since, still
    saves); and one into a site that has since been renamed AND moved is
    refused 400 as a site: the walk knows the site the deal was lifted
    through only by the name the deal's Site Name holds, and an account
    rename does not reach a deal's Site Name (the lens critic's L9, 12 Oct);
  - accepted (the lens critic's L6, 12 Oct): a site's id sent directly whose
    name the deal's Site Name holds, while the account the deal holds is no
    site, is read as the site the deal was lifted through — the link kept as
    stored, 200, the rest of the save standing — where until §0.198's third
    fix round it was refused as a site; the code checks the name, not how
    the deal came to it;
  - a deal linked onto a lifted account in the seconds between a delete
    and its Undo stays on it when the Undo puts the account back as a site:
    the Undo restores exactly and moves no deal — it cannot tell a deal
    linked since from one on the site before the delete (§0.198's fifth fix
    round: placing such a re-save as a move moved every deal of the site
    up, open or closed, its Site Name overwritten) — so it is changed by
    hand (the deal window: pick the site's row in Account, D5);
  - a merge's Undo (§0.207) puts no deal on a site by its id (Jeff, 18
    Oct: "Leave such deals and count them" — the account keeps its
    level, the deal stays, counted), but a deal with no account id can
    still end on a site by its name, not counted: a merge that gave the survivor the name of the account merged
    away, a site, leaves such a deal naming only that site once the
    survivor's own name goes back — and the Undo has no age limit, so
    unlike a delete's this is no matter of seconds (the second re-check
    and the fifth cross-check, 18 Oct, each run on the test database).
    Jeff, 18 Oct: "Ship as is, file the edge" — filed in §4.7, "A deal by
    name alone that a merge's Undo leaves naming a site merged away" (its
    first shape, a lifted survivor, closed by §0.219, `dealsByNameOn`). Reasoned from the code, not run: a name for the
    survivor that is neither record's, sent through the API (no screen
    sends one), leaves a kept deal by name alone naming no account once
    the survivor's own name goes back;
  - an Admin's marked PUT naming a parent for a top-level account no
    delete lifted is taken as a restore — only a forged body sends one: the
    Undo marks only rows its delete lifted — and is written as sent, so a
    never-deleted top-level account made a site keeps its open deals on the
    site: a restore runs no D22 (§0.198's fifth fix round). The server
    cannot tell such a row from one a delete lifted; a server-side "was
    lifted" marker would, if it is ever seen.
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q28): keep it — no change and no "was lifted" marker; only an Admin's hand-made request can do it.
  Recommended: keep (each is rare, or data from before the rule), but the
  merge's Undo's shape by name, which has no age limit, stays filed in
  §4.7 (Jeff, 18 Oct: "Ship as is, file the edge").
  **Decided 15 Dec** for the merge's Undo's shape by name (Jeff: "A"; batch-plan ANSWERS-2.md Q27): accepted and closed — such deals keep the name they had before the merge, as they do now; §4.7's entry closes with it.
  **Decided 15 Dec** for the other edges above (Jeff: "A"; batch-plan ANSWERS-2.md Q29): keep all — no code change; each case stays recorded and is fixed by hand where it appears (in the deal window, pick the right row in Account). What to do with UKG's 6 deals already on sites was not part of it and stays Jeff's data decision (§2.4).
- ~~**A retried new deal whose first save landed** (§0.193's review, low). The
  Closed Lost dialog retries a new deal with the same id; if the first POST
  stored the row but answered a failure (a throw after the insert, a timeout),
  the retry fails on the primary key ("Internal server error") and the deal
  shows only after a reload. An idempotent POST (insert on conflict do
  nothing, then answer the stored row) must first check the caller may READ
  that row — answering it to anyone who names its id would let a rep read
  another rep's deal. Recorded, not changed.~~ **DONE in §0.261** (a 409 `code: 'idInUse'`, this org only, is an earlier press that landed; found re-reading for §0.372).
- ~~**The account import's new rows drop the owner report**~~ **CLOSED by §0.369** (no bulk create answers owner names any more — a name that is not one active, joined member's refuses the whole file, its rows named; only the contact and account Overwrites (their bulk PUTs) still answer them, said by `describeOwners`) (§0.193's review;
  found by §0.216's docs check; re-read 14 Dec): the contact and deal
  imports and the account Overwrite say each chunk's `ambiguousOwners` and
  `unmatchedOwners` in the Results (`describeOwners`), but
  `importParents.js sendLevels` builds its own answer without them, so
  `receiptFromInsert(res)` in ModalLayer's account handler has none (3a's
  path, left so the scoped harness graded the tree as built). Recommended:
  sendLevels carries each level's names.
- **Twin accounts at the top level read alike in the contact merge's
  Company options** (§0.218's browser check, 30 Oct): each option names its
  account's level or parent ("TEST3c Shared · top level" twice), which
  tells twins apart under different parents but not two top-level twins.
  Recommended: add what else tells them apart (owner, city, the account's
  own id tail). Low.
- **DONE in §0.390 for the contact merge, in §0.391 for the account merge**: **a contact merge moves tasks and activities by value** (§0.218's map):
  its batch updates by predicate, not by the ids it logged, and reads each
  deal's contacts unguarded (a contact added while it runs loses its id, the
  name left; §0.364's review), so a row linked mid-merge moves unlogged and
  its Undo leaves it; the account merge's other id moves likewise.
  Recommended: write by the snapshotted ids, as 3c's contact move does.
- **Two sub-accounts of one name, one level and one parent read alike in
  a merge's refusal** — **DONE in §0.380** (by owner, else a number; guide §18b194 rules 1-2) (§0.220's review): twin sites under the record
  merged away are each named "(site of “X”)" — both named for their move,
  so nothing misleads, but nothing tells them apart. Recommended, if it
  matters: their owner or an ordinal. Low.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q24): yes, tag them — twin sites in a merge's refusal are told apart by their owner, or by a number where the owner matches too. Needed for the batch plan's step 44.
- **The merge window's summary names a pair of one name alike** — **DONE in §0.380** (the cards' tags; guide §18b194 rule 3) (§0.220's
  browser check, 1 Nov): "Merging moves the 0 opportunities … linked to
  “TEST3d Chain” to “TEST3d Chain” … Then “TEST3d Chain” is archived."
  Recommended: the same namer (`namesApart`, the cards' tags). Low. **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q24): yes — the summary names the pair by the merge cards' survivor and archive tags. Needed for the batch plan's step 44; until then this was Jeff's
  call.
- **DONE in §0.395** (the merge holds the two records' own parent and tier, which a move above the survivor changes, and every account write of the org queues): **A move deep under the record merged away while a merge runs**
  (§0.219's review, reasoned): the batch asserts the record merged away's
  live sub-accounts as read and both records' stamps, but not a move
  further up the survivor's chain — an account above the survivor moved
  under one of the record merged away's grandchildren between the read
  and the batch closes a loop the placement never saw. Recommended: assert
  the survivor's chain as read in the batch. Low (two sessions moving the
  same tree in the same second).
- **The contact scan still says "These are safe to merge."**
  (ContactDuplicateScanView.jsx; §0.219's map): contacts have no
  hierarchy, so 3d left it; its match is by company text, not the link
  3c's window compares. Jeff's call whether to align it.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q34): reword and match by account link. The scan stops calling its matches safe (words like "Likely the same person — review each pair before merging."), and "same company" means the same linked account where both contacts have one.
- **UKG's "Shell - Port Allen" twins: the census and the code disagree**
  (§0.219's map): the census of 29 Oct counted no same-name pair in one
  hierarchy in UKG, while eight code comments name its two "Shell - Port
  Allen" (a unit and its site). Not read which is current; a read-only
  SELECT would say (Jeff's go).
- ~~**A new company the contact import makes has no owner**~~ **DONE in §0.369** (below) (found building
  §0.217, 30 Oct). The import's new accounts go with no owner, as the
  account import's rows do (accounts.mjs's import rule); §0.217 made only
  the contacts the importer's. Jeff's call: the importer by id for the new
  companies too, or as it is.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q100): the importer — a company a contact import creates belongs to the person who ran the import, by their member id, like the contacts on it. An account import's blank-owner rows stay unassigned, as now. Needed before the batch plan's step 106 (Importers). **DONE in §0.369** (built 18 Dec, ahead of step 106: ModalLayer.jsx :576 sends each company the contact import makes with the importer's app id, decided by the accounts bulk POST's rule — whatever "New contacts go to:" says, "Left by §0.369" (f)). The account import's blank-owner rows still stay unassigned unless an Admin or a Manager picks a member on the import (§0.369, "Rows with no Account Owner go to:"; Jeff, 18 Dec: "offer the same choice on contacts and accounts imports", then "Unassigned" for where it opens); a Sales Rep's are hers.
- ~~**A lost reason cannot be edited after the save** (Jeff's OxyChem, 9 Oct: the
  note was not stored and there is no way to add it after). The deal window
  shows `lostReason` read-only. §0.193.~~ **DONE in §0.372** (the deal window's Loss Reason box).
- **Records named by an old roster name.** The 5 contacts the UKG org's
  "Jeff Russell (UKG)" owns name their rep "jeffrussell1" (its name before
  7 Oct). Since §0.193 a save keeps their owner; a reassignment by name needs
  the current name. A rename does not cascade to records' name text (§0.192's
  list). §0.193, read 9 Oct.
- **From §0.193's design read, as recorded:** after a self-rename the app
  keeps the old name until a reload; a SPIFF claim edit is authorized by
  name (spiff-claims.mjs `sameName`, re-read 14 Dec; by the member's id
  since §0.367, `isOwnClaim` — by name only a claim filed before `rep_id`); ~~the deal form's
  "Reason Lost" select writes a field nothing reads, and the reason dialog's
  eight categories are hard-coded, not the org's "Reasons lost"~~ **DONE in §0.372**.
- **DONE in §0.397**: **A save from the activity rail closes QuickLog and empties its draft.**
  `handleSaveActivity`'s tail resets QuickLog's form, though QuickLog saves on
  its own. §0.176 (d).
- **Kanban:** check that closed deals leave the board now that closing is
  reachable. As recorded (Sep).
- **DONE in §0.422**: **The report reader's failures still name only a status.** §0.238 named
  the AI score's cause (Anthropic's type and message in the audit row, the
  words in the deal window); report-prompt.mjs still keeps only the status
  in its row (`error <status>`), its message in the console. Recommended:
  `attemptOutcome`'s detail in its row. Low. (While there, from the item
  §0.238 closed: Anthropic's docs call `x-api-key` legacy, still supported;
  `Authorization: Bearer` is the current header — both calls.)
- **DONE in §0.422**: (tests/panel-drafts.test.mjs PD9b) **The Features panel's grey-out of a model the key cannot call has no test of its own** (§0.238's review; re-read 14 Dec): it is pinned only by its wiring (tests/ai-models.test.mjs counts the `disabled={uncallable(m.id)}` option); ai-models.mjs's `refused` and `unreachable` answers and the panel's words for each are run by tests/own-key.test.mjs since §0.293. Recommended: a test that draws the list with a model the check refused and reads it disabled. Low.
- ~~**The deal window clips its right side on a narrow screen** (§0.259's dev check, 17 Nov; seen, not read in code): in the browser pane at 842 px wide the deal window is about 1,100 px (its box clips, the page does not scroll across), so the AI read's Explain this deal and Refresh, at x 1,011-1,083, cannot be reached; pressed at 1,440 px emulated. Which other tabs' controls fall past the edge: not read. Recommended: the window fits the screen (a max width of the viewport less its margins), its contents wrapping. Low; a laptop at 100% is wider.~~ **DONE in §0.372** (guide §18b186 rule 8).
- ~~**The server's day counts are UTC's, not the member's** — **the counts DONE in §0.424** (ai-score, the alerts, the digest with its Monday and "Week of", the deal score); the days the server prints and stamps in §0.425 (§0.240, Jeff: "App now, file server"): ai-score.mjs's prompt ("Deal age", "days PAST DUE" — a floor from 12:00 UTC), pipeline-alerts.mjs (`daysSince` from UTC noon at the member's alert hour; `todayStr` the UTC day for `daysLapsed` and task overdue) and digest.mjs (`daysOverdue` from UTC midnight) can be a day off for members far from UTC. Recommended: count from the member's day (`dayIn(tz, now)` — task-reminders.mjs's `getTodayInTimezone` lifted into dateLocal.js) with `calendarDays`; ai-score from the day the client sends or the caller's stored timezone. Low. The days the server prints are the same class (the save cleanup design's OUT, 10 Nov; as recorded where no line is given): the quote PDF's date line (`_quotePdf.mjs:401`, the function's clock), the digest's "Week of" (digest.mjs:536), its Monday (digest.mjs:351, `getUTCDay` — a manager's weekly digest goes out while it is Monday in UTC: Sunday evening west of it, Tuesday morning far east) and its week of activities (digest.mjs:460, a stored day compared as UTC midnight), the days opportunities (`createdDayOf`, the import's day, and a move's `serverDay` when the screen sends none), leads, email-inbound, invoices (the issue and paid days, `todayYmd()` on the function's clock — invoices.mjs:168, :225, :228) and `_coaching` stamp, a rule-made task's due day (dispatch-automations.mjs:92 → automationEvents.js `isoDate`), the quota board's fiscal year (users.mjs:1075, `currentFiscalYear` handed no day), and the year in record numbers (dispatch-jobs.mjs:164, invoices.mjs:49, quotes.mjs:99 — the function's clock) — each needs the member's day or time zone. **Since §0.338 each is a line tests/date-local.test.mjs names with its count** (guide §18b169) — a new one fails the guard; the line numbers refreshed 7 Dec ("Found by §0.337's map" (25)). **Since §0.256 the deal score too** (§0.259's dev check, 17 Nov): `_dealScore.mjs` `serverToday` is the UTC day, so a score written after 6 pm Central counts its reasons a day longer than the deal window — meeting prep read "No activity in over 30 days (48 days)" and "In current stage for 57 days" where the window read 47 and 56 (02:49 UTC 18 Nov); a rule's edge (7, 14, 30, 60 days, the close day) can move the score a band. Recommended with the rest: the org's or member's day.~~ **DONE in §0.424 and §0.425.**
- ~~**Days compared through `new Date(day)` are not scanned** (§0.242's guard, 10 Nov; read in code): tests/date-local.test.mjs's DAY_AS_UTC takes a stored day handed to `new Date` only where it is printed (toLocale*). Four comparisons read both sides the same way, so they agree today and pass: src/components/FunnelView.jsx:302 (a sort by `stageChangedDate`), src/components/KanbanView.jsx, KanbanCard (the latest activity by `date`), src/Tabs/PipelineTab.jsx:983 (`forecastedCloseDate` against a history entry's `date`), src/Tabs/ReportsTab.jsx:5929 (the timeline's sort by `rawDate`). A day compared that way with an instant or with now would be a day off west of Greenwich. Recommended: `parseLocalDate` when each is next touched. Low.~~ **DONE in §0.427.**
- ~~**An import's stage entry made in a race is dated the clock read before it** (§0.239's review, 10 Nov; opportunities.mjs `importStagesWith`): a save that moves a deal's stage between an Overwrite's read and its write, on a deal the file leaves at the stage it read, gets a reversal entry dated the deal's earlier clock (the batch backfills that row's `stageChangedDate` from the read), and the move is not in the batch's count, audit row or Slack post. Race-only; before §0.239 the save's own entry was lost instead. Recommended: date an entry the read did not expect with the import's day. Low.~~ **DONE in §0.376** (no entry is made: the stage moved since stands).

- **DONE in §0.422**: **The Recommendation report counts task reminders** (§0.191, 9 Oct;
  re-read 14 Dec): recommendation-log.mjs's GET leaves out the renewal rows
  (`notLike(actionType, 'renewal%')`) but not task-reminders'
  `taskReminder` rows (outcome `sent`, task-reminders.mjs), so they count in
  the report's total, with no label, and in its per-type breakdown.
  Recommended: the GET leaves the reminder rows out as it does the renewal
  rows.
- **A delete's Undo of a record that links a record deleted since is
  refused, and the record stays deleted** (§0.199; a deal's delete has had no Undo since
  §0.178). An Undo re-posts the row as the list read it, and a create asks
  every link it names: a contact, task or activity holding a link to a
  record deleted before its own delete — 2 tasks (the
  census, 13 Oct) — comes back "That account is not in your organization —
  pick one from the list." and is not restored. Contacts deleted together
  whose org charts name each other refuse each other's Undo, one by one (no
  screen writes an org chart today). Recommended: an Undo marks its re-post
  a restore, as an account's does, and the server clears such a link (as a
  backup restore does) instead of refusing the row. **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q25): restore it and drop the dead link — the server brings the contact, task or activity back and removes only the link to the deleted record, as a backup restore does, and a contacts Undo goes as one request. The Undo already marks its re-post a restore (§0.317); the server's clearing and the one contacts request are still to build, needed for the batch plan's step 51. Before that answer this entry ended: a contacts Undo in one
  bulk request. Jeff decides.
- **A link followed to the record it was merged into keeps the name the
  screen sent** (§0.199, E2): a task's or an org chart's chip keeps its name;
  a contact's Company text and a deal's Contacts text are not renamed. Since
  §0.209 none of the four pickers offers a merged-away record — Reports'
  "Select contacts to add to this deal" (`allContacts={unarchived(contacts)}`,
  ReportsTab.jsx:6260), Dispatch's customer typeahead
  (`!isMergeArchived(a)`, DispatchTab.jsx:359-360), its Linked CRM account
  select (`unarchived(accounts)`, :2715) and the document link picker
  (DocumentLinkPicker.jsx:84-85) list only live ones — so what sends one
  through them is a screen whose lists were loaded before the merge, or a
  hand-made request (the cleanup batch's design, 18 Oct, P30; re-read 23
  Oct; read in code, not run). The first three are followed to the
  survivor (`checkLinks`, opportunities.mjs:480, dispatch-customers.mjs:266;
  `follow = true` by default, linkIds.js:118): the add panel's PUT names
  the contact in the deal's Contacts text (ReportsTab.jsx:6267-6281), so
  the deal links the survivor under that name; the typeahead gives a new
  job's customer the account's name (DispatchTab.jsx:6811-6815, posted at
  :5858-5869); the select sends an id with no name (:2710). For these
  names: as the merges leave names; with the first item above. The fourth
  (**DONE in §0.393**, on the screens: a link to a merged-away record is
  drawn as the record it was merged into) was not followed: documents.mjs follows no merge. `resolveLinks`
  (documents.mjs:167-190) reads the record by id in the org (:176) and
  keeps the id asked under that record's own name (:187), which
  `insertLinks` stores (:516-517); it reads neither `mergeArchived` nor
  `mergedIntoId`, and documents.mjs imports nothing from `_links.mjs`,
  whose `liveIdsInOrg` (:66-75) follows a merge. Upload, a dropped file and
  Link existing on a record's Documents tab name the record itself
  (RecordDocuments.jsx:34, :50, :64, :89-93), so on a merged-away
  account's rail — still opened by the Contacts tab's "Open account" (its
  company view) when it is the first account of the company's name
  (ContactsTab.jsx:365-368, :521-523; §4.7, "A record matched by name or
  email can be a merged-away one") — they link the merged-away account
  too. The document rail's "Linked to" chips then draw that link by its
  stored name, with no word of the merge (DocumentRail.jsx:185-187 →
  `LinkChip`, atoms.jsx:132), as the library's rows do (`LinkedToRow`,
  atoms.jsx:226-236, DocumentsTab.jsx:73) — and so for every link made
  before a merge, which no merge moves (merge.mjs:2-5 imports no documents
  table; batch 3). Since §0.209 the survivor's Documents tab lists such a
  document (`standsFor`, RecordDocuments.jsx:36-47), and the picker draws
  the link under "Already linked" by its stored name with "Merged into
  “X”" beneath (DocumentLinkPicker.jsx:22-34, :106-114, :206-211) — both
  seen in §0.209's browser check, 23 Oct (state §0.209). Recommended:
  `resolveLinks` follows an account or contact merged away to its survivor
  (`liveIdsInOrg`), the survivor read in the org, asked the same
  visibility and stored under its own name; the rail's chip and the
  library's row say "Merged into “X”" for a link held to one, as the
  picker's row does. While there: a file uploaded on a merged-away
  account's own rail would then link the survivor and leave that rail's
  Documents tab, which lists the record's own id and those merged into it,
  never its survivor (RecordDocuments.jsx:39-43, `standsFor`) — with §4.7's
  "A merged-away record's rail says nothing of the merge".
- **The link refusal's words fit another org's record, not a deleted one**
  (§0.199's review): a deleted record is now its common cause — Log Activity
  from a contact whose account was deleted shows "An account you can't open
  ×" and, on Save, "That account is not in your organization — pick one
  from the list." The × is the way out; the words point elsewhere. No screen
  reads the refusal's `field`, so a banner never names the field.
  Recommended: "That account is no longer in your organization — remove it
  (×), or pick one from the list.", the field named, and the deals
  endpoint's words with them. Jeff decides.
  Since §0.201 Dispatch's too, and for a link the screen chose itself there
  is no list to pick from: the units Schedule now, a drag and mass
  scheduling reserve (mass scheduling now keeps the words on screen); a
  Service Due skip or defer's customer and plan (the visit's words were
  "Customer not found"); a New Job from Service Due's copied plan.
  Recommended with the rest: "… is no longer in your organization — reload
  Dispatch and try again." where the screen picked it.
  Since §0.204, three more where the screen offers no list, or its own:
  the claim modal (its SPIFFs are the session's list), the rule modal (its
  roster the app load's) and New version — a copied line naming no product
  of this org refuses the version, and the banner says "pick one from the
  list" with no list offered (§0.204's review).
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q26): use the recommended words — "That account is no longer in your organization — remove it (×), or pick one from the list.", the message naming the field, the deals screens the same; where the screen picked the record itself, "… is no longer in your organization — reload Dispatch and try again." on Dispatch and "… — reload and try again." in the claim window, the rule window and New version. Needed for the batch plan's step 45.
- **DONE in §0.435**: **After a backup restore clears an activity's first contact, its
  `contactId` stays empty** (§0.199): the list keeps the rest, and the
  mirror is rebuilt from it only when a save names the contacts. Minor.
- **DONE in §0.396** (`statusOf` the row): **A task create with no status answers 500** (found by §0.199's
  integration suite; older): `tasks.status` is NOT NULL (default 'Open') and
  the create's sanitize writes `null` when none is sent. Every screen sends
  'Open'; only a hand-made request meets it. Recommended: leave the status
  out of the insert when none is sent, so the column's default stands.
- **DONE in §0.441** (`products.minPrice` is still read by nothing: with the price the book's, a lower one is a discount and the tiers read it): **Quotes: the server prices from the line's own list price** (the 4b-2
  map, 15 Oct; read in code): every line is priced from the body's
  `listPrice`, type and unit, the approval tier reads only the discount, and
  `products.minPrice` is never enforced — a rep can lower a line's list
  price at 0% discount and never need approval. Whether reps may set a list
  price is Jeff's call; once a line's product is checked (4b-2) the server
  could price from the catalog.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q87): price from the catalog — the server uses the product's catalog price for a product line, and a lower price is a discount that follows the approval tiers. Waits on: the batch plan's step 97 (Quotes server and Quotes tab).
- **DONE in §0.441**: **Quotes: the server takes two lines of one product** (the editor refuses
  a second; the version compare and the analytics assume one per product).
  No screen makes them; refusing them is quote-shape integrity, not tenancy.
- **DONE in §0.442**: **A product switched off custom with no list price keeps 0** (§0.242, 10 Nov; read in code): products.mjs `pricesOf` (:60) writes a list price only when the body names one, or 0 while the product stays custom-priced, so a PUT of `{ customPrice: false }` alone leaves the stored 0 and the product reads list-priced at $0. The Price Book always sends the typed price with the switch (`productChanges`; its own check refuses an empty one), so only a request straight to the API meets it. Recommended: refuse a switch off that names no list price, naming `listPrice`. Low.
- **DONE in §0.442**: **A product set inactive leaves the Price Book after a reload** (the save cleanup design's OUT, 10 Nov; read in code): the app loads products once, with no `includeInactive` (App.jsx:512 `loadProducts()`; useQuotes.js:48), and the products GET answers an inactive one only when asked, to an Admin (products.mjs:80-82) — so after a reload an inactive product is in no list the app draws, and the Price Book cannot set it active again. The quote builder filters `active` itself (QuotesTab.jsx:600); the other product readers are not read. Recommended: the Price Book loads with `includeInactive` for an Admin, and each other reader filters. Low.
- **DONE in §0.409**: **Percents and amounts the save cleanup batch left unchecked** (the design's OUT, 10 Nov; as recorded): a SPIFF's percent and a claim's amount (a claim's amount the server's since §0.367, worked out from the SPIFF and the deal — a SPIFF the rule cannot read refused at the claim; the SPIFF board's own save still unchecked, "Left by §0.367" (g)); commission tiers (no reader); KPI thresholds; lead conversion benchmarks; a lead score's `?? 50`. Low.
- ~~**A deal's account by name: the report engine trims the name,
  `accountOfDeal` does not** (§0.210's doc check, 23 Oct; read in code,
  and run by a checker on made-up rows): the engine compares a deal's
  account name trimmed and lower-cased (`str`, reportQuery.js:59, used at
  :303, :309, :314), `accountOfDeal` lower-cased only (pickLink.js:285-288). So
  an id-less deal named "resinall, inc. " (a trailing space) counts on
  Resinall in a report and has no account in Reports' Opportunity
  history and its industry chart ("Other") — as before §0.210 (the old
  `acctByName` and `accountOfDeal` were untrimmed too). Recommended:
  `accountOfDeal` trims as the engine does.~~ **DONE in §0.376**
- ~~**The Kanban touch drag looks unable to move a card** (the refusal sweep's OUT, §0.245, 11 Nov; re-read by §0.312's map, 30 Nov; not tried on a touch screen): a touch's events go to the card it began on, so the column's `onTouchMove` and `onTouchEnd` only ever see the column it began in — the card's `onTouchEnd` clears the drag and the column's drops on its own stage, which sends nothing (KanbanView.jsx, the card wrapper and the column; since §0.312 the only column-level drop left). React 18 registers `touchmove` passive, so its `preventDefault` does nothing. The board is hidden at 640 px and under (index.css), so this is tablets and touch laptops. Jeff's rule (30 Nov: "A user needs to be able to drag a deal anywhere on the screen and drop it in a new column and have it commit") would want it: a fix reads the finger's x through §0.312's `dropStageAtPoint`, with a native non-passive listener (useDraggable.js's pattern) — **Jeff to choose how a finger tells a drag from a scroll** (a long press, a move threshold, or a handle). Not weighed: a native drag a touch browser may start on a long press (iPadOS Safari, Chrome on a touch laptop) would reach §0.312's document listeners — unverified whether it starts, or whether the card's touchend clears the drag first; try both on a touch screen before deciding. Since §0.245 only a member who may change deals starts one. Medium.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q14): a finger starts a drag by a long press: hold a card about half a second, then drag; a quick swipe still scrolls. The try on a touch screen this entry asks for (whether a touch browser starts its own native drag on a long press) is still to be made when it is built (the batch plan's step 38).~~ **DONE in §0.374** (a long press; run in tests, not yet on a touch screen).
- ~~**The deal window's catch also catches a throw from its landed branch** (§0.245's build, 11 Nov; read in code; existed before): `handleSave`'s `.catch` (src/hooks/useOpportunities.js:191, :210) takes a throw in what follows a landed save — `addAudit`, the SMS sends — and says it as a failure ("Its answer could not be read.") though the deal saved; before §0.245 it said "…check your connection". Recommended: the landed branch's own try, logging. Low.~~ **DONE in §0.372** (`afterLanded`).
- **Closed 22 Dec, not a bug** (read through: every failure in it is a rejected promise it catches itself): **An `addAudit` throw after a landed task completion is unhandled** (§0.245's build, 11 Nov; read in code; not verified): `handleCompleteTask` (src/hooks/useTasks.js) has no try/catch since §0.245, so a throw from `addAudit` after a landed completion would reject the call — the old catch rolled the row back and answered not ok. No path was found where `addAudit` throws. Recommended: read `addAudit` through; if it can throw, wrap the audit line alone. Low.
- **A report save made while no org is known never settles** (§0.246, 11 Nov — its build; read in code; not verified): since §0.246 Reports' `handleSaveReport` takes `requestOrg()` at the press and returns at `!stillOrg(askedOrg)` after the body read and at the head of its catch (Activity history's `handleSaveAsReport` already did), so a save made while `requestOrg()` is null returns on both paths and its button stays "Saving…". Not reachable from a shown tab as far as read — not verified. Recommended: settle whether a shown tab can press Save with no org before changing it. Low.
- **Reports' two saves read a landed answer with a bare `res.json()`** (§0.250, 14 Nov — the review's ui lens, refuted as the batch's; read in code; older): `handleSaveReport` (ReportsTab.jsx:2681) and `handleSaveAsReport` (:5746) check `res.ok` and then `await res.json()` with no catch, so a 2xx whose answer cannot be read throws into the catch and says "The report was not saved — Its answer could not be read." ("The history report was not saved — …") though the server wrote the report — and a second Save of a new report mints a new id and writes it twice. §0.250's fallback for an answer naming no row (the viewer's row on a create, `keptInPlace` on a save in place) is reached only by a 2xx that parses. Recommended: `res.json().catch(() => ({}))`, as the tab's `patchReport` and Pin do, so a landed answer that cannot be read is taken as landed (guide §18b125 rule 5). Low.
- ~~**The Sales Manager's commission and SPIFF saves judge a refusal on words rebuilt from a string** (§0.249, 13 Nov — the last pass's verifier (F4); read in code; contrived bodies): `saveExtra` reads `writeSettings`' answer, whose words `refusalOf` (src/utils/storage.js) has already composed — it tests `body?.error` for truthiness and appends ` (ref <requestId>)` without checking that the error is a string — and `saidOf` (SalesManagerTab.jsx) turns them back into a body for `ownRefusal`. So a 4xx whose error is blank or not a string but which carries a `requestId` reads as the server's own refusal and says "Not saved — …" (400 `{ error: '   ', requestId: 'r1' }` the blank and the ref; 422 `{ error: { message: 'x' }, requestId: 'r1' }` "[object Object] (ref r1)"), where the maybe sentence is the rule. settings.mjs's own 4xx carry no `requestId`, so no answer seen has the shape. Recommended: `refusalOf` takes only a non-blank string error, or `writeSettings` hands back the body as well as the words. Low.~~ **DONE in §0.371** (`saveExtra` and `noteNotDeleted` read the sender's own `unknown`; `saidOf` is gone).
- **DONE in §0.261 and §0.397** (it answers `unknown` with its bare cause; the panel says it once): **A quiet activity save's thrown failure answers nothing** (§0.249, 13 Nov — Part 12c's builder; read in code; older): useActivities' `saveActivity` (src/hooks/useActivities.js) answers a refusal `{ ok: false, status, error, field }`, but its edit's and create's catches answer `undefined` after `setActivityModalError(failureWords(err))` — and a quiet save (the task rail's completion notes, `QUIET_RAIL`) drops that setter, so the caller has no words of the failure: TaskRail's `said()` falls back to Q4's "The server could not be reached." whatever threw. Recommended: the catches answer `{ ok: false, status: 0, error: failureWords(err) }`. Low.
- **Left by §0.302** (25 Nov; its map and reviews; read in code; none fixed): ~~(a) another tab or member's copy of the deals keeps the old name until it reloads — a drag onto it is refused in words~~ **DONE in §0.375** (a refusal over a stage reads the stages and the deals again; a saved view of a stage gone says so since §0.374); another browser's saved views keep it, and this one's where a save went unanswered and the panel was left or the page reloaded before its next Save read the latest, or another save changed the list since (Low); ~~(b) the per-pipeline stages of Settings → Pipelines keep it — read by that page alone (§0.297's question) (Low)~~ **DONE in §0.375** (no pipeline has stages of its own); (c) a backup's restore, and the Undo of a delete, bring an old name: a restored deal is drawn in a column of its own, an Undo is refused (Low); ~~(d) a deal write that read the list before a rename and lands after it stores the old name; a bulk save or an import fills a row from its read (a window of milliseconds; Low)~~ **DONE in §0.376**; (e) **DONE in §0.429** — an automation's "contains" left because a stage that stays shares the name is not said on the page; words typed in an action, the public API's ?stage= and a webhook receiver's own names are theirs (Low); (f) the recommendation log, audit rows and Claude's cached words keep the name of their day (by design).
  **Decided 15 Dec** for (b) (Jeff: "A"; batch-plan ANSWERS-2.md Q17): the per-pipeline stage lists are taken out — every pipeline uses the org's stage list — so no copy is left to keep an old name.
- **Left by §0.301** (25 Nov; its reviews and browser check; read in code; none fixed): (a) **DONE** (the endpoint and a restore, §0.435) — the deals endpoint and a restore store any text as a category — read as Pipeline, the window says so (Low); ~~(b) an omitted deal is still in total and weighted pipeline~~ **filed as a question, "Left by §0.374" (a)** — Omit takes it out of commit and best case only (older; Low); (c) **DONE in §0.437** — the public API and an event's payload carry the stored text (Low); ~~(d) with a smart view on, the header's total counts closed deals~~ **DONE in §0.374** (older; Low).
- **Left by §0.300** (25 Nov; its reviews; read in code; none fixed): ~~(a) an import's Overwrite that moves a stage and names no probability leaves it where it was (Low)~~ **DONE in §0.376**; (b) **DONE in §0.435** — a backup's restore lands one as filed, out of range too; a fraction is refused by the column (Low); (c) **DONE in §0.437** — the public API and an automation's condition read the stored one — none as null, and as 0 in a "less than" (Low); ~~(d) the List's weighted counts closed deals where a filter or a preset shows them, and the export's column too, the header's not~~ **DONE in §0.374** (older) — since §0.300 a won one with none at 100 (it weighed 0) (Low); ~~(e) a close's earlier default, neither its own now nor 100 or 0, reads as the rep's own on a deal reopened (Low)~~ **DONE in §0.376**; (g) ~~the window's box cuts a typed fraction and clamps past 100 without a word (older; Low)~~ **DONE in §0.372** (kept as typed, refused in words).
- **Left by §0.299** (25 Nov; its map and reviews; read in code; none fixed):
  (d) a backup's restore lands deals in the stages its file names, unchecked, and — in an org with no settings row — a stages list as filed; the boards draw them, and a deal moves onto the list by hand (Low; since §0.340 such deals are counted and said in the restore's answer and audit row — `stagesOffWords` — still landed as filed);
  (e) a stage's colour goes by its name on the board, funnel, List, Quotes, Pipelines and the emails' badge — one an org named itself is grey there, and on Quotes and Pipelines three of the app's own are (the badge colours only Proposal, "Negotiation" and the closes); Funnel stages' dots and Reports are by place; ~~OpportunityModal's STAGE_COLORS and App's getStageClass are read by nothing~~ **DONE in §0.375** (taken out) (Low);
  **Decided 15 Dec** for (e) (Jeff: "B"; batch-plan ANSWERS-2.md Q18 — not the recommended keep): a stage's colour is given by its place in the org's list (planned either way), from the house palette (`T.stages`) rather than today's colours. The build reading — the house pill, a dot in the stage's colour with dark text on the surface, Closed Won and Closed Lost keeping theirs — is Claude's, for Jeff to correct before the batch plan's step 39 is built; how a list of more stages than `T.stages`' six distinct open-stage colours repeats one is left open, for the build to name. **Still waits, 20 Dec:** the rest of step 39 is built (§0.375); the colours wait for Jeff to read this first.
  ~~(f) a pipeline's own copy of the stage names is not renamed with them (beside left by §0.297 (b))~~ **DONE in §0.375** (there is no such copy); ~~(g) a stages save rescores no deal: each keeps its score until its next save or activity, Train now or the night's pass; and a list that names no open stage is read by the score as it is stored (Low);~~ **DONE in §0.376**
  **Decided 15 Dec** for (f) (Jeff: "A"; batch-plan ANSWERS-2.md Q17): the per-pipeline stage copies are taken out — every pipeline uses the org's stage list.
  (h) a deal moved into a stage in the moment a save drops it lands off the list — since §0.376 only where the save counted the deals before the move landed — (as a pipeline's, left by §0.297 (i); Low, by design); ~~(i) a saved view naming a stage gone shows no deals, though its filter now names it~~ **DONE in §0.374** (the board and the chip say so; the stage is drawn, not to be picked) (Low).
- **Left by §0.297** (24 Nov; its map and reviews; read in code; none fixed):
  ~~(b) **a question for Jeff**: a pipeline's own stages and the Assignment rules are read by nothing (the page says so now; the rules card shows only where some were saved) — take them out, or build them (Low);~~ **DONE in §0.375**
  **Decided 15 Dec** for (b) (Jeff: "A"; batch-plan ANSWERS-2.md Q17): take them out — remove the per-pipeline stage lists and the team-to-pipeline Assignment rules card; every pipeline uses the org's stage list. The territory assignment rules for accounts (read by accounts.mjs under the same `assignmentRules` key) are untouched. Built in the batch plan's step 39.
  ~~(c) no screen renames a pipeline, or moves its deals to another at once (Low);~~ **DONE in §0.375**
  (e) **DONE in §0.437**: the public API and the webhooks hand out the pipeline id stored, and the public API filters by it — a deal drawn in the default one is not answered for its id (Low);
  (f) a backup's restore lands deals and a pipelines list unchecked — its deals count in the default one where the org lacks theirs; the `pipelines` table it carries is read by nothing else (Low; since §0.340 such deals are counted and said in the restore's answer and audit row — `pipelinesOffWords` — still landed as filed);
  ~~(g) Settings' card counts the stored stages, and its check "Default pipeline set" asks only that there is a pipeline; Funnel stages' "Used in" is fixed text (taken out in §0.299) (Low);~~ **DONE in §0.375** (the card counts by the rule; the check, which could not fail, is gone)
  ~~(h) a create an earlier press made is not said to be in another pipeline (Low);~~ **DONE in §0.376**
  (i) a pipeline's save and a deal made in it at the same moment: the deal then counts in the default one (Low, by design).
- **Left by §0.296** (24 Nov; its map and reviews; read in code):
  (c) **DONE in §0.406**: a member whose address is on another login's row has no row here (`users?me` answers `user: null`, by design since §0.173) — they use the app as a Sales Rep of nobody, and what they make has no owner; a page that says so, as the turned-off one does, would stop them (Low; none known);
  **Decided 15 Dec** for (c) (Jeff: "A"; batch-plan ANSWERS-2.md Q49): stop them and say why — a page like the "access turned off" one, saying their email belongs to another sign-in here and to ask an Admin. Waits on: the batch plan's step 59 (Members server).
  **DONE in §0.402**: (d) after a switch to an org where they may not, an Admin on Settings or a Manager on Sales Manager stays on a blank page (no redirect for the two), and 6, 7 or a quote's link opens a blank page where Leads or Quotes are off (Low);
  **DONE in §0.402**: (e) the two navs are drawn from the defaults until the settings and the role land; the phone's has no Technician branch at all; a Technician in an org with Dispatch off has a blank page (Low);
  **DONE in §0.402**: (f) a Dispatcher's or a Technician's Home is drawn for one moment before Dispatch, and a Dispatcher following a link to Tasks or Pipeline can land on Dispatch (Low);
  **DONE in §0.401**: (g) the profile panel opened before the profile lands shows a Sales Rep's badge and default notification choices (its saves are refused), and a profile read again by Try again writes over what is typed in it (Low);
  **DONE in §0.401**: (h) the avatar's click fills the profile form without the email signature — a stored one reads blank (AppHeader; older; Low);
  **DONE in §0.400**: (i) the deals' load writes a quarter worked out with the fiscal start in state into the app's copy of a deal with none — read by nothing today (useOpportunities; Low);
  **DONE in §0.400**: (j) another member signing in to the same org in the same page, with no moment of no org between, keeps the last one's reads (not seen to happen; Low).
- **Left by §0.295** (24 Nov; its reviews; read in code; none fixed):
  **DONE in §0.400**: (b) a row another tab, or an Admin's sync, made between the lists and users?me is a join for two minutes by the row's last write — one written longer before is not (Low);
  (c) ~~a PUT's refusal for a pair moved since says the claim's status changed; its pair did (Low; no screen moves a pair)~~ **DONE in §0.367** (Jeff, 17 Dec, Q6: "Status forward only (Recommended)" — no save moves a pair: a deal or SPIFF named anew with another value is a 400 in words, so a status refusal speaks only of a status);
  (d) **a question for Jeff**: a rejected claim still holds its deal's SPIFF, as the claim window always showed — a rep files again only once a Manager deletes it (Low).
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q3): (d) stands as built — a rejection keeps holding its deal's SPIFF, and a Manager deletes the claim to let the rep claim again; no change, the audit log recording the deletion and that the claim had been rejected. Since §0.367 the server holds it too: a rejected claim moves to no other status (409 `move`; Q6 A).
- **Left by §0.294** (24 Nov; its map and reviews; read in code):
  **DONE in §0.400**: (f) ten of the eleven GETs do not hand on verifyAuth's `deactivated` code — the banner reads it as a sign-in, until users?me shows the No access page (Low);
  **DONE in §0.400**: (h) a load that never settles leaves "Loading…" with no Try again (no case read; refuted 0-2) (Low);
  (i) **DONE in §0.447**: the server has no duplicate-name check on an account or a contact import — two members importing at once, by design until asked (Low).
  **Decided 15 Dec** for (i) (Jeff: "A"; batch-plan ANSWERS-2.md Q22): imports are held to the same rule as creates and renames — a new account named as another live account of the org is named (ignoring case) is refused in words; existing pairs are left alone. The server's check on the imports is in the Importers batch (the batch plan's step 106).
- ~~**Four writes move a deal's learned inputs without scoring it again** (§0.256, 17 Nov; read in code): a merge (an activity's contact ids, a deal's account), a quote's accept (`arr`, quotes.mjs `syncToOpportunity`), an automation's field update (dispatch-automations.mjs) and an Admin's clear of every activity (activities.mjs `clear=true`) leave the kept score until the nightly pass. Today only the clear changes a rules input; the others matter once an org's model has a share. Recommended: rescore after each, as opportunities.mjs does (guide §18b130 rule 2). Low.~~ **DONE in §0.376** (the accept, the clear, and the one thing a merge moves: whose an activity is, in a contact's. An automation's field update sets nothing a score reads: its fields are the forecast category, the probability, next steps, vertical, territory and team).

### 4.3 Settings

- **A member stored with the role's word in the name — read in code 22 Dec: the word is in Clerk's own last name, copied as it stands by the first sign-in or the sync; nothing in the app adds it. Jeff can rename the member on Settings → Users and in Clerk** (§0.260's check, 17 Nov; SELECT only): Jeff's Admin member of Accelerep QA is `users.name` "Jeff RussellAdmin" (no first or last name in the profile); two QA quotes carry it as their maker (`q_qa_11`, 1 Oct; Q-2026-013, 10 Nov), and a coaching note's author line read it on Home. How it was written — a rename typed so, a sync, a save that joined a badge's text — not read. QA data; nothing changed. Recommended: read users.mjs's and users-sync.mjs's name writes before deciding. Low. **Read 18 Nov (the §0.262-§0.264 dev check, `Clerk.user` in the page):** Clerk's own profile for that sign-in, on the dev instance, has first name "Jeff" and last name "RussellAdmin" — the word is in Clerk, not added by the app; whether the app's copy came by the sync or the first sign-in is still to read.
- **DONE in §0.437**: **API keys' examples call the CRM endpoint with a key it does not take** (§0.252's map, 16 Nov; read in code): ApiKeysDetail.jsx's snippets send an `spt_live_` key to /.netlify/functions/opportunities, which takes only a member's sign-in (auth.mjs); only public-api.mjs reads keys. Low.
- **DONE in §0.442**: **Company profile's own live preview names the org differently from
  its quotes** (§0.234's browser check, 9 Nov; read in code,
  CompanyProfileDetail.jsx:136-147): with no display name it shows "Your
  Company" where a quote prints the org's Clerk name, and it writes the
  city line "Austin, TX, 78701" where a quote writes "Austin, TX 78701"
  (`orgIdentityOf`). Its sample still shows the quote header, which no
  quote prints yet (§3.5). Recommended: draw the preview through
  `orgIdentityOf` with the org's Clerk name, the header marked "not yet
  printed" — a small batch, or with §3.5.
- **DONE in §0.408**: **A member moved by app id keeps a Clerk entry on the old team** (§0.222's
  review; N13): the profile page's move and the Assign popover move by app
  id, so a member a list held only by Clerk id (UKG's) stays listed there
  and the Teams page draws them on the old team too (count, org chart);
  no write follows since §0.222's join guard. Fix with the moves taking
  the member off by either id. Since §0.225 Assign moves by app id too
  (`teamsWithMemberOn`, JB2-8: on the team picked, off every other list
  holding them by app id) — a Clerk entry still stays. Low.
- **DONE in §0.406**: **The Clerk sync still fills a blank territory from Clerk's user metadata**
  (J2's other half, filed 2 Nov): one value for every org a person is in.
  Low.
- ~~**Settings keyed by a team's NAME are not renamed with it** (N5, filed 2
  Nov): `assignmentRules[].team` (PipelinesDetail.jsx) keeps the old name
  after a rename (`pipelines[].teams` is drawn no more since §0.297). Low.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q17): the team-to-pipeline Assignment rules card, whose entries hold `assignmentRules[].team`, is taken out, so no team name is left to rename there; the territory assignment rules for accounts are untouched.~~ **DONE in §0.375** (the card is gone; what was stored is read by nothing).
- **DONE in §0.436**: **The restore does not pair a restored member's team name with its id**
  (N4, filed 2 Nov): §0.205 keeps the name as filed. Low.
- **DONE in §0.406**: **The Admin clear leaves on the lists a member created between its read
  and its delete** (§0.222, filed): no screen calls the clear. Low.
- **DONE in §0.408**: **No screen can put an invited member on a team's list** (§0.224's map,
  J-B6): TeamModal picks only active members, the Assign popover only
  members with no team. An invitation's team is set on its row, and the
  list names them only once they join and are added. Medium.
- **DONE in §0.408**: **A stale tab that already lists a member sends nothing** (§0.224's map,
  P19): the Invite page, the member import and the profile page's move
  decide "already listed" from the tab's own copy, so when the stored list
  no longer holds the member nothing is sent and no token can catch it.
  Low.
- **DONE in §0.408**: **An invite whose team was deleted elsewhere while it was out says
  nothing** (§0.225's critics, JB2-13): the Invite page's and the
  import's addition (`addToSettingsList` over `teamsWithMembers`) finds
  no team of that id on the latest list, so it adds nothing and answers
  "already"; no words. The member's row still names the team. Needs the
  addition to report a missing team, and words. Low.
- **DONE in §0.408**: **A take-latest keeps the roster's team names as the tab loaded them**
  (§0.225, JB2-6): `takeLatestSettings` reads settings only — the roster
  is the /users endpoint's — so after a rename in another tab, this
  tab's member rows keep the old team name until a reload. Low.
- **DONE in §0.408**: **The Territories CSV import merges by lower-cased name and rewrites
  Parent and Rule** (§0.225, JB2-10; TerritoriesDetail.jsx handleImportCSV,
  read 2 Nov): two territories whose names differ only by case become
  one; legacy plain-string entries (no `name`) all key as "" and collapse
  to one; a file with no Parent or Rule column sets both empty on every
  territory it names. Low.
- **DONE in §0.408**: **Assign says "Team updated, but … was not" when no team write went
  out** (§0.225, kept as planned): when the team picked already lists
  the member and no other does, no settings save is sent, yet a failed
  member save reads "Team updated". Low.
- **DONE in §0.408**: **TeamModal's "Sales Reps (N selected)" counts Sales Reps only**
  (§0.225's browser check, 2 Nov): Assign offers every active member
  with no team but an Admin (TeamsDetail.jsx `unassigned`), so it can put
  a Manager on a team's `repIds`, which the window neither draws nor
  counts; its save sends the stored list unchanged (`repIds` kept
  whole), so nothing is dropped. Low.
- **DONE in §0.411**: **An edit made while a settings panel's own save is out is marked
  saved** (§0.226's review, 3 Nov): each panel sends its draft as it
  was at the click, then clears dirty when the answer lands (FlatList,
  Customer types, Company profile, Lead visibility read). The later
  edit stays on screen but the guard no longer asks, Cancel drops it,
  and only another edit sends it; Lead visibility's re-seed effect
  flips a box ticked meanwhile back. Since §0.226 the guard's "Save
  changes and continue" pressed during that save shares it (`once`,
  JB3-10) and leaves without sending the later edit, and a flat list's
  Save is disabled once clean. The clean-marking is older than §0.226.
  Low.
- **DONE in §0.411**: **The leave guard still says "not been saved" after a save that was
  out when it opened** (§0.226's browser check, 3 Nov): Save, then
  Back at once, opens the guard while the panel is dirty. When that
  save lands, or is refused as stale, the panel turns clean and the
  guard's Save goes, but the dialog keeps "Save them, or discard and
  continue" and a red Discard — on a refusal it never says the change
  was refused. Nothing closes or re-words the guard when the panel
  turns clean (`AdminView.jsx`, `App.jsx`), and `panelStale` sets no
  `guardFailed`. The landed case is older than §0.226. Low.
- **DONE in §0.409**: **A key the server derives on a save moves without the screen
  knowing** (§0.226's plan, 2 Nov): the AI blob's scrub and the legacy
  API-key migration (`settings.mjs` :504-505, `writtenKeys`) mint a
  token for a key the save did not send, but the 200 answers only the
  keys sent (:566). Since §0.226 Features names its tokens, so its next
  save of `aiSettings`, or of a typed or cleared key, is refused once
  as stale and shows the latest. Only an org whose stored AI blob still
  holds a legacy key field, and once. Low.
- **DONE in §0.422**: **Train now's "rules changed" answer leaves the panel on the old
  rules** (narrowed in §0.411: the page is held while the model trains, so only another tab or another Admin can still cause it) (§0.226's plan, 2 Nov): when the rules are saved while the
  model trains, `scoreOrg` answers `reason: 'config-changed'` with the
  rules as they now stand and no token, and `LeadScoringDetail.jsx`
  takes `leadScoring` only on `data.ok`. The panel keeps the rules and
  token it opened with while the leads are re-scored on the new rules;
  a rules save from it is refused once and drawn again on the latest,
  the change lost. Its words already say "Train again." Low.
- **DONE in §0.411**: **A reload of the same org replaces a panel's copy under it**
  (§0.226's plan, 2 Nov; unverified): `App.jsx`'s load re-runs on
  `[clerkUser, organization]` by identity. If Clerk hands new objects
  for the same user or org mid-session, the app's copy is replaced
  whole; a panel's save still names the tokens it opened with, so no
  update is lost, but Lead scoring re-seeds on `settings.leadScoring`
  and silently drops an unsaved draft. Whether Clerk does this is not
  known. Low.
- **DONE in §0.446**: **The "Import preset" buttons on Crews and Skills & certifications
  do nothing** (§0.226's review, 3 Nov): the buttons in
  `DispatchCrewsDetail.jsx` and `DispatchSkillsDetail.jsx` have no
  `onClick` and no preset data exists, yet they look like the working
  "+ New crew". Older than §0.226. **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q42; listed in the batch plan's step 105): not wired to a preset list — remove
  them. Low.
- **More controls that do nothing** (Escape in the tabs' inventory and its
  critique, 4 Nov; re-read 14 Dec): Dispatch skills' license
  "Rename" only closes its menu (**DONE in §0.446**: taken out, the name's own field renames); and
  outside Settings, ~~Leads' "See all"~~ (**DONE in §0.373**), ~~Quotes' "☰ View bundles" (no onClick,
  QuotesTab.jsx:1240)~~ (**removed in §0.441**) and ~~the Sub-accounts drawer's "Show all"
  (AccountsTab.jsx:254)~~ (**DONE in §0.377**: removed). Wire or remove each. Low.
- **Two deletes with no confirm** (the Settings reader, 4 Nov; re-read; **DONE**: the automation's in §0.429, the webhook endpoint's in §0.431):
  a webhook endpoint's "Delete endpoint" (WebhooksDetail.jsx:14 →
  :297 → `handleDelete` :181) sends the DELETE at once; an automation's
  "Delete" (AutomationsDetail.jsx:542 → :373) takes the row off the list
  and then sends it. Every other delete in Settings asks first (App's
  confirm). Recommended: App's confirm, as the rest do.
- **DONE in §0.417**: **`window.alert` for a refused save, as a class** (4 Nov; re-read 14 Dec):
  ~~Territories' CSV import (TerritoriesDetail.jsx:296-317)~~ **DONE in §0.408**, ~~Reports'
  PDF export and owner email (ReportsTab.jsx:511, :6297)~~ (gone; read 22 Dec), a blocked policy
  (security/shared.jsx DropdownOption: no caller passes `blocked`). The house shows words on the screen.
- **DONE in §0.411**: **Half-typed add and rename forms are invisible to both leave guards**
  (4 Nov): AdminView hands no `setSettingsDirty` to the panels that save
  each action as it happens (AdminView.jsx:437-473) — Company calendar
  (CompanyCalendarDetail.jsx:136), Pipelines (PipelinesDetail.jsx:45,
  :103, :115), Connected apps among them — so a name typed and not yet
  added is dropped on leaving without a word. Low.
- **Features asks for the API key again after a refused removal**
  (§0.226's review, 3 Nov): J-B12's words key on the payload holding
  `anthropicApiKey`, and a removal sends `anthropicApiKey: null`
  (`FeaturesDetail.jsx`), so a stale refusal of a removal says "Enter
  the API key again." though no key was typed (and, the latest unread,
  resets the pending removal). Keying the words on a key that is not
  null would fix it. Low.
- **DONE in §0.446**: **Property types wraps its save in a `useCallback` that never holds**
  (§0.226's review, 3 Nov): its dependencies list `landed` and
  `panelStale`, which `usePanelRevs` builds anew every render. Nothing
  is wrong — every `once` wrapper shares the hook's `flight` ref — but
  the other panels write a plain `once(…)`; dropping the `useCallback`
  would match them. Low.
- **DONE in §0.413**: **An empty pain points library falls back to three different lists**
  (§0.227's review, 3 Nov): when the library holds no names (a stored
  `[]`, or only entries the rule leaves out), the Settings panel shows
  its own 21 names in 6 categories (`DEFAULT_PAIN_POINTS`), the deal
  window offers 5 other names, the card shows nothing, and none is the
  app default's 7. The panel cannot store `[]` itself; whether any org
  holds one was not read. **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q59): the app default's 7 — one product-wide default every screen uses until the org saves its own. Waits on: the batch plan's step 66 (Sales-process settings panels). As filed, before that answer: one fallback in `painPoints.js` would settle
  it — which list is Jeff's call. Low.
- **DONE in §0.413**: **Pain points library's "Most-used pain points" card is made up**
  (§0.227's browser check, 3 Nov): it says "Across all open
  opportunities this quarter" over five fixed names and numbers (38,
  31, 27, 24, 19 — `MOST_USED_PAIN_POINTS` in `PainPointsDetail.jsx`),
  the same for every org, none of them from its deals. Count the deals'
  pain points, or drop the card, as §0.86 did for the mocked-up panels (tests/honest-panels.test.mjs). Low.
  **Decided 15 Dec** (Jeff: "B"; batch-plan ANSWERS-2.md Q58 — not the recommended drop): count it — a real count built from each org's open deals. The build reading in ANSWERS-2.md (how many of the org's open deals name each pain point, every pipeline, the top five shown; the words say open deals now, not "this quarter") is Claude's, for Jeff to correct before the build. Waits on: the batch plan's step 66 (Sales-process settings panels).
- ~~**A refused Rename stage loses the name typed** (§0.228's review, 3
  Nov): `handleRenameStage` clears the field before it sends, so a
  refusal — still saving, or by the server — loses what was typed.
  §0.228's round 3 kept it open on a refusal, but the field is matched
  by stage name alone and followed the user to another pipeline's stage
  of that name, whose next blur renamed it; reverted. Fix with the field
  tied to the pipeline it began in. Low.~~ **DONE in §0.375** (that list is gone; a pipeline's rename keeps what was typed).
- ~~**The Sales Manager's leave guard can say a landed save was not
  saved** (§0.228's review, 3 Nov): the guard's `saveAdminDrafts` holds
  the drafts of the render in which its Save was pressed; if a card's own save lands
  while the guard is still saving an earlier card, the guard sends that
  card's old draft again with its old token, is refused as stale, and
  says "That change was not saved…" over a change that landed. Nothing is
  lost or written twice. Read the drafts through a ref, or skip a card
  whose flight settled. Low.~~ **DONE in §0.371** (`landedDrafts`: a draft that landed is skipped).
- **DONE in §0.415**: **Connected apps' one `busy` slot can refuse a user's own second save**
  (§0.229's review, 3 Nov): every card shares `busy`, so one card's
  action re-enables another card's button while its save is still out;
  a second Disconnect (say) then goes with the same tokens and is
  refused as stale against the first — the panel drawn again with "These
  settings changed…" over the user's own change. Nothing is lost. One
  slot per card. Low.
- **DONE in §0.415**: **Connected apps' web form: a failed read-back leaves the token ahead
  of the value** (§0.229's review, 3 Nov): `saveWebForm` merges the
  answered tokens (`landed`) before it reads the latest; if that read
  fails, the copy holds the new token with the old value, so the card
  can show the form on after Turn off, and a New link from it is
  accepted and turns the form back on. The note "Saved — the new link
  could not be read…" is also wrong after Turn off. Older in kind (the
  old code showed the same stale card with no token check). Mirror the
  sent values before `landed`, and word the note for any save. Low.
- **DONE in §0.415**: **Connected apps' calendar Disconnect reads again after an org
  switch** (§0.229's review, 3 Nov; older): `disconnectCalendar`'s
  re-read goes out for the new org into an unmounted panel — a wasted
  request, nothing shown. Low.
- **DONE in §0.415**: **Connected apps drawn again on a stale refusal reads its cards again**
  (§0.229's review, 3 Nov): the J-B5 remount runs the panel's calendar,
  email-logging and job-status reads again and clears the calendar's
  return note. Nothing is wrong, three requests are spent. Low.
- **DONE in §0.415**: **Connected apps' "Saved — the new link could not be read" note is
  drawn as a refusal** (§0.229's review, 3 Nov): the card's note takes the
  danger colour by default, though the save landed. Low.
- **DONE in §0.406**: **Two older harness entries' mutants write a setter B-3c removed**
  (§0.229's review, 3 Nov): the Slack Save and request entries (§0.98,
  §0.170) mutate to `setError(…)`, which no longer exists; their text pins
  still catch them, but the mutants describe code that can no longer be.
  Re-point them to the card's own note (Jeff's call). Low.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q118): re-point both to the code that replaced the setter, the card's own note, each proved caught. Waits on: the batch plan's step 109 (Harness scripts and test guards).
- **DONE in §0.409**: **A stored revision token that is no text refuses every save of its key**
  (§0.224's review): `revsOf` reads only text tokens while the write's
  compare reads the stored value as text. No writer stores one. Low.
- **DONE in §0.409**: **The J-B3 seed relies on Postgres evaluating `and` in order** (§0.224's
  review): `jsonb_typeof(col) = 'array' and jsonb_array_length(col) > 0`
  inside a `case when`; a nested `case` would not. The integration suite
  proves it today. Low.
- **DONE in §0.406**: **A DELETE of an id that is not in this org answers 200 and writes an
  audit row** (N8, filed 2 Nov): it removes no one and writes no list
  since §0.222. Low.
- **DONE in §0.408**: **The Settings card "N teams" counts the team names members hold, not
  the teams** (§0.222's browser check, 2 Nov; settingsCards.js:80-82):
  Accelerep QA's five teams read "3 teams" (two hold no member). Low.
- **UKG's team and territory lists name members by Clerk id or by no one**
  (the census, 1 Nov): its team's 4 `repIds` are Clerk-shaped (2 are its
  members' Clerk ids, 2 no one's); its territories' 4 `repIds` name no
  member. Dangling, not a leak. Kept under Q3 ("keep held strays"). A fix
  is a write to real data — Jeff's call.
- **DONE in §0.410**: **A buyer persona still in use can be deleted — the settings PUT
  stores the list as sent** (the cleanup batch's design, 18 Oct, P38;
  re-read 23 Oct; read in code, not run): Settings → Buyer Personas
  disables Delete while any contact holds the persona
  (BuyerPersonasDetail.jsx:254, its handler :138-142, counted at :99-108
  over the app's loaded `contacts`, :63 — the live ones since §0.210) —
  on the screen only: the PUT
  takes `buyerPersonas` whole, as sent (settings.mjs:397), and reads no
  contact (of the schema it imports only `settings` and `users`, :2).
  The screen's own count let one through three ways until §0.210, which
  closed the first: it counted by name alone (`contactCounts[p.name]`)
  while Reports' "Assign persona" stores the persona's id
  (ReportsTab.jsx:4848 → :6350), so a persona given only from Reports
  read 0 and its Delete was enabled — since §0.210 it counts live
  contacts by name or id (`countOf`, BuyerPersonasDetail.jsx:108; on the
  screen only). It
  counts the list as loaded: the app reads the contacts with the org
  (App.jsx:501) and again only after a merge or its Undo
  (useMerge.js:49-55) or an import's owner overwrite (ModalLayer.jsx:521)
  — so a persona given since the list loaded by another member is not
  counted, by name or by id (one given from Reports is, since §0.364). And a rename keeps the persona's id,
  not its name (BuyerPersonasDetail.jsx:350, :183), while a contact given
  the persona on its rail holds the name (ContactRail.jsx:842-844): after
  a rename that contact counts for no persona. A PUT sent by hand needs
  none of these. The contact keeps the value (contacts.mjs:71 stores it
  as sent): its rail's read view shows the stored text
  (ContactRail.jsx:866) and Reports' "Contacts on this deal" a "—"
  (ReportsTab.jsx:6321, :6389). Admin only (settings.mjs:245) and this
  org's row only (:442-445) — integrity, not a leak. Recommended: the PUT
  refuses (409, nothing written) a save that drops a persona whose id or
  name a contact of this org holds, or renames one a contact holds by
  name — by the screen's rule since §0.210 (live contacts, by name or
  id) — in the screen's words ("N contacts still use this").
- **DONE in §0.437**: **The API docs page and the API keys panel describe an API no key can
  reach, with the wrong limits and scopes** (the cleanup batch's design,
  18 Oct, P39; re-read 23 Oct). public/api-docs.html says "All endpoints
  require a valid API key" (:324) and documents seven of the app's own
  functions under one base URL (:330): opportunities, accounts, contacts,
  leads, quotes, webhooks and api-keys. Its curls send
  `Bearer spt_live_...` to three of them: opportunities (:351, :432, :476,
  :505, :529), accounts (:633, :647) and api-keys (:1120). Each takes a
  Clerk session token (`verifyAuth`, e.g. opportunities.mjs:250;
  auth.mjs:93 `verifyToken`), so a key is answered 401 "Auth error: ..."
  (auth.mjs:168-170; read in code, not run). The one endpoint a key opens,
  public-api.mjs, is on the page nowhere: GET only (:77-79, "Public API is
  read-only"), `?resource=` of six tables (:450; no quotes or webhooks,
  and activities and tasks undocumented), `page`/`limit` up to 200
  answered as `{ data, meta }` (:51-66). The limits: the page's "1,000
  requests/minute" per key and per organization (api-docs.html:391) and
  the panel's "Rate limit: 1,000 req/min per key" (ApiKeysDetail.jsx:630),
  against `RATE_LIMIT = 300` per `WINDOW_MS = 15 * 60 * 1000`, per key, in
  memory per function instance (public-api.mjs:18, :27-30); and the
  page's "return all records ... Cursor-based pagination is on the
  roadmap" (api-docs.html:387). Read/write: "Keys currently grant
  read/write access to all resources within the workspace"
  (api-docs.html:360), while every key is stored `scopes: ['read']`
  (api-keys.mjs:79): the five write scopes the create dialog offers
  (ApiKeysDetail.jsx:16) are sent when ticked (:33) and dropped, and its
  Live/Test select (:74-80) is never sent (every key is `spt_live_`,
  api-keys.mjs:14). The dialog's "Test with curl" names
  `https://api.accelerep.com/v1/opportunities` (ApiKeysDetail.jsx:159-160),
  which nothing in the repo serves (whether the host resolves was not
  checked), and the "View docs" popover's cURL, JS and Python snippets
  send the key to `/.netlify/functions/opportunities` (:233-246), the
  Clerk endpoint; the popover links the page (:382, :396-405) and lists
  four "Official SDKs" (:189-194; whether those packages exist was not
  checked). Recommended: one page for `public-api` as it is (read only,
  six resources, 300 per 15 minutes, page and limit); the dialog's curl
  and the popover's snippets pointed at
  `/.netlify/functions/public-api?resource=opportunities`; and the panel's
  limit line, scopes, Environment and SDK list made to say what the
  server does, or dropped.
  **Decided 15 Dec** for the SDK list alone (Jeff: "A"; batch-plan ANSWERS-2.md Q86): dropped — the packages are not Jeff's, so the cards come off. The rest of this entry stands as filed.
- **DONE in §0.408**: **Territories' ACCOUNTS column reads a stored 0 that nothing counts**
  (the cleanup batch's design, 18 Oct — DESIGN.md §1 row P40, marked
  FILED there but on no line here; read in code 23 Oct, not run): New
  territory and Import CSV store each new territory with `accounts:0`
  and `pipeline:'—'` (src/Tabs/settings/people/TerritoriesDetail.jsx:34,
  :212), and the table draws them as stored (`{tr.accounts ?? '—'}`,
  :355; `{tr.pipeline || '—'}`, :356). Nothing recomputes either — every
  edit spreads the stored row (:38, :42, :45-47, :49; the import's re-run
  of a name, :211) and settings.mjs:339 keeps the list as sent — so such
  a territory reads 0 accounts however many accounts name it in
  `assignedTerritory` (db/schema.ts:74; set on the account rail,
  AccountRail.jsx:349, or by the assignment rules, accounts.mjs:60-73,
  which read `extra.assignmentRules`, :49, not this panel's rule). Not
  about merges. **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q54): count them live — the org's live accounts (and open pipeline) in each territory, counted when the page draws, and stop storing the numbers; the columns are not dropped. Waits on: the batch plan's step 61 (Settings Teams and Territories pages). The recommendation as filed: count at render the org's live accounts
  whose `assignedTerritory` is the territory's name, through `unarchived`
  (pickLink.js:50 — the file imports `useApp`, :3, so a new list read
  there must be a shape THE GUARD names), and stop storing `accounts`;
  or drop both columns until they are counted. A count by name meets the
  rename's gap: Edit territory (:37-40) carries a new name onto users
  only, so accounts keep the old one.
- **DONE in §0.413**: **Industries' "Delete industry" says "Removes tag from all accounts";
  it takes the industry out of the taxonomy only** (the cleanup batch's
  design, 18 Oct, P40, its Industries item; re-read 23 Oct; read in
  code, not run): the menu item's line (IndustriesDetail.jsx:313) sits on
  a button that runs `handleDeleteInd` (:308, :138-141), which only
  filters the panel's own list —
  `setIndustries(prev => prev.filter(ind => ind.k !== indKey))` (:139) —
  and Save sends `putSettings({ industries })` (:55), which settings.mjs
  stores as `extra.industries` (:396; the file never names the accounts
  table). Every account's `verticalMarket` / `industry` keeps its value.
  What changes: the account rail's Industry suggestions stop offering it
  (AccountRail.jsx:246-248, :716), as they already do for a hidden one;
  and the Distribution card stops counting it (its index is built from
  the taxonomy, :158, :164), so the top-level accounts that hold it or
  one of its sub-types fall into the unmatched rest of "N of M accounts
  matched to a primary industry" (:370). The Hide item beside it says
  "Existing accounts keep this tag" (:306), which is what Delete does as
  well. Recommended: say what it does (for example "Accounts keep their
  industry"), text only; a real cascade would be an org-wide write to
  accounts, its own designed item if Jeff wants one.
- **DONE in §0.411**: **The settings search ignores the org's Dispatch switch.** AdminView's
  search filters every workspace item, skipping the `dispatchEnabled` rule
  the tabs apply, so Dispatch settings are found by search in an org with
  Dispatch off. Read 9 Oct (§0.194's review).
- **DONE in §0.409**: **Sixteen settings keys no screen sets by name** (read and guarded, settings-revs R11; the nine nothing reads are "Left by §0.409" (a)). §0.188 (b), 7 Oct.
- **DONE in §0.409**: (new workspaces; two rows keep the empty list, "Left by §0.409" (b)) **A workspace created by integration requests keeps `[]` vertical
  markets,** which reads like a list an Admin cleared. §0.170 (c).
- ~~**Pipelines and Company calendar set the app's copy before their save
  lands** (§0.170 (e); left by §0.228, which took out the whole-snapshot
  put-back and made Edit brand wait for its save; re-read 14 Dec,
  PipelinesDetail.jsx:64, CompanyCalendarDetail.jsx:92 and :193): one save
  at a time (JB3-8), a refusal rolling back only the keys sent. Still open
  by design; guide §18b63 rule 3 otherwise forbids it.~~ **DONE in §0.375** (guide §18b189 rule 1).
- **A panel's own Save leaves a refused save's throw unhandled.**
  §0.170 (f). Since §0.226 not on the twenty-six panels it converted:
  `once` hangs `p.then(clear, clear)` on the save it returns, which
  handles the refusal (the browser check, 3 Nov: three refused
  own-button saves, no "Uncaught" line — the pane records them). Still
  open for the screens B-3b and B-3c convert, unverified.
- **DONE in §0.413**: **The SPIFF claims filter keeps its view state in the settings object.**
  §0.170 (g).
- **DONE in §0.411**: **The Settings cards before settings load** read "0 personas" / "No data"
  for a second. They want a loading state. §0.148.
- **DONE in §0.448**: **The QA seed's full-row guard would refuse a new org.** §0.171.
- **Thirteen panels not on `putSettings`.** §9, as recorded.
- **DONE in §0.411**: **Add-vs-commit across settings panels.** Since §0.170 the leave guard asks
  before unsaved edits are lost. **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q57): Add stays a draft until Save, as today — one Save per panel, checked against another Admin's change since you opened it. Until then, whether Add should save at once was
  open. As recorded.
- **DONE in §0.413**: **KPIThresholdsDetail's "Color palette" card** prints hex text labels
  beside the token swatches. §0.130, as recorded.
- **DONE in §0.413**: (it is that page's own form; AdminView's unused copy is gone) **The legacy LeadConvBenchmarks panel** could retire if Reports does not
  use it. As recorded.
- **DONE in §0.415**: **The Company calendar page's "Connected holiday sources" card does
  nothing.**
  - Its Connect and Disconnect labels have no handler.
  - Its "Google Calendar · holidays@accelerep.com" row reads
    `settings.googleCalendarConnected`, which nothing sets.
  - Read 10 Oct.
- **DONE in §0.407**: **The Settings → Users profile page has no leave guard** (the profile
  batch's P16; read in code): AdminView hands UsersDetail no save slot (AdminView.jsx:439), so
  the crumb's Users and every other way out drop unsaved edits without a
  word (guide §18b63 rule 4). Jeff, 26 Oct: "File it".
- **Found by the profile batch** (26 Oct, its map and design —
  docs/design/profile-batch/DESIGN.md §1; read in code, not run):
  - **DONE in §0.407**: The page shows the member as the roster held them at sign-in: only
    Sync (since §0.295 Try again and a first sign-in too) reads the roster again (P21; useSettings.js loadRoster loads it once; Sync, UsersDetail.jsx:1529). Jeff's
    "Your change wins" (Q1) left a fresh read on open undone.
  - **DONE in §0.407**: Phone shows Mobile when Phone is empty, so clearing Phone shows Mobile
    again (P22; UsersDetail.jsx:1263).
  - **DONE in §0.407**: The Email box says "Managed via Clerk — contact admin to change.",
    while the member can change it in their own profile panel (P23;
    UsersDetail.jsx:1255; AppHeader.jsx:641's Save Profile sends `email`).
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q52): the email is managed — the profile panel's field becomes read-only, so the page's "Managed via Clerk" words become true; it is changed through Clerk. Waits on: the batch plan's step 60.
  - **DONE in §0.407**: "Audit log — Last 5 changes" reads `settings.auditLog`, which nothing
    sets, and "Last login" reads `user.lastLoginAt`, which no function
    writes (P24; UsersDetail.jsx:1367, :1357).
  - (**a question for Jeff**, "Left by §0.407" (a)) A team change on the profile page moves no territory or vertical; the
    Teams page's Assign does (P30; TeamsDetail.jsx:439; as before §0.211).
  - **DONE in §0.406** (it sends none): The Invite page sends `manager` with each invitation, and the invite
    path stores none (P39; UsersDetail.jsx:177; users.mjs's invite names no `manager`).
  - **DONE in §0.401**: The profile panel's signature box reads empty after the avatar opens
    the panel: the click refills the panel's form with six keys and no
    `emailSignature` (P40; AppHeader.jsx:552, :628, :641). Save Profile then sends
    `emailSignature: undefined`, which JSON drops, so the stored one is
    kept — but it shows as none.
  - **DONE in §0.407** (counted once): A Manager or Admin moved to a team on the profile page lands on its
    member list (`repIds`), as before §0.211; the Teams page lists only
    non-managers there and counts one who is also the team's manager
    twice (P41, D16; TeamsDetail.jsx:29-32, :354-358).
- **DONE in §0.432**: **The backup page after §0.205** (its reviews, 16 Oct; read in code):
  - A restore that wrote nothing does not reload the page on Close, so
    its own snapshot row is not listed until a reload (re-read 14 Dec:
    `restoreClose`, BackupDetail.jsx:123, reloads only when records were
    or may have been written; else the window just closes, :678). Older.
  - Close reloading the page — once records are restored, or may have
    been — discards an unsaved Backup schedule edit on the same page: no
    leave guard. New in §0.205.
  - The file picker stays clickable while an import runs. Older.
  - What Netlify answers on a timeout or an oversized file is unverified:
    a 413 that is not JSON reads "No answer from the server — the restore
    may have written records" and reloads the page on Close, though
    nothing was written.
  - The refused restore's line keeps a `data.error ||` that no answer of
    the restore's own reaches now (`saidBy` takes any answer in words
    first). Housekeeping.
- **DONE in §0.414**: **Settings' "View accounts" (a segment's, an industry's) is not
  available yet — making it work is its own feature** (the cleanup
  batch's design, 18 Oct, P8; Jeff, 18 Oct: "Grey it out" — making it
  work "filed as its own feature"; state §0.210): since §0.210 both read
  "Not available yet" and open nothing (AccountSegmentsDetail.jsx:235,
  disabled; IndustriesDetail.jsx:286, muted). They had opened nothing
  since 85cc230 (7 May): their setter, `setAccountsDeepFilter`, is made
  by useUIState.js (:73, returned at :125) but put in neither App.jsx
  nor AppContext.jsx, so `useApp()` hands SettingsTab.jsx undefined
  (:30), which it passes to AdminView (:63; AdminView.jsx:95) and
  AdminView on (:451, :454, :466) to CustomerTypesDetail.jsx (:20),
  AccountSegmentsDetail.jsx (:30) and IndustriesDetail.jsx (:37) — none
  of which reads it since §0.210 — and the Accounts tab is handed no
  deep filter: App.jsx renders `<AccountsTab />` (:2110) without the
  three props it still takes into its filters
  (`initialAccountSegmentFilter`, `initialIndustryFilter`,
  `onDeepFilterConsumed` — AccountsTab.jsx:564, :617-628), which 85cc230
  dropped. To build: the setter and the filter through App.jsx's
  context, App.jsx handing the Accounts tab those props again, and the
  two items enabled, the list they open counting as the cards do — the
  live top-level accounts.
- **DONE in §0.410**: **Buyer Personas' Delete reads "1 contact still use this"** (§0.210's
  browser check, 23 Oct; read in code): the line under a disabled
  Delete is `${count} contact${count !== 1 ? 's' : ''} still use this`
  (BuyerPersonasDetail.jsx:254) — the noun takes its plural, the verb
  never. Recommended: "1 contact still uses this", with §4.8's
  "Opportunitys" and "Activitys" in one pass over the app's counted
  words.
- **A settings row whose id is not its org cannot be saved** (§0.242's itest seed, 10 Nov; open question): the settings PUT writes its row as `id: orgId` with the conflict target the id (settings.mjs:504, :526); a row stored under another id meets the org's unique key instead, which the PUT reads as a lost first insert (`lostFirstInsert`, :83-85, :545) and, after its retries, answers 409 "stale" (:550-555). Seen only with a test seed; whether any row in the app database has an id other than its org: not checked (a SELECT, on Jeff's go). Low.
- **DONE in §0.433**: **Export's schedule Delete deletes with no confirm** (the refusal sweep's OUT, §0.245, 11 Nov; read in code): Settings → Data → Export's Delete (src/Tabs/settings/data/ExportDetail.jsx:395 → `handleDeleteSched`, :162) sends the DELETE at once; since §0.245 a refusal puts the row back and says why. Beside "Two deletes with no confirm" above, and Vehicles and equipment's (§4.4); whether a confirm is a house rule for every delete: not checked. Recommended: App's confirm, as most Settings deletes do. Low.
- **DONE in §0.409**: **holidays.mjs calls `raw.filter` without an array check** (the refusal sweep's OUT, §0.245, 11 Nov; from the design's map, not re-read): netlify/functions/holidays.mjs:51 — an answer from the holiday source that is not a list would throw there. Recommended: a list check before the filter, said as the Sync's failure (the sweep's Part 5). Low. Still so after §0.246 (11 Nov): Part 5 changed the Sync's screen only — no server change; whatever the server answers is now said on the Sync's red line in the house words, kept until its Close.
- **DONE in §0.411**: **The Workspace Health tile shows the green all-clear while its reads are still out** (§0.247, 12 Nov — the second review's tile lens, refuted as the batch's defect: as at HEAD, and by design "unread" means a read that failed; read in code): until AdminView's seven count reads settle, `liveCounts` is `{}`, so Needs attention says "All checks passing ✓" and the tile shows every settings check it can judge as passing (e.g. "3 of 3 checks passing", 100%, where every settings check passes) — for seconds on a large org (clerk-mfa-status asks Clerk once per member); whether it can last the whole visit was argued and not shown (the skeptic: a function past its limit answers 5xx, which reads as unread, and no input reaches a throw in `liveCountsOf`). Recommended: a "still reading" state while no `unread` list exists (src/utils/settingsCards.js `allClearOf`, `unreadChecksOf`), never the green all-clear. Low.
- **DONE before §0.433** (it has sent `{ id, status }` alone since §0.266; read 23 Dec): **Export's Mark complete still sends the whole request and puts back the press's copy** (§0.247, 12 Nov — found with the Pause class; read in code; no reachable harm found): `handleDsrStatus` PUTs `{ ...dsr, status }` and, refused, puts back `dsr` (ExportDetail.jsx:273-286); nothing else edits a request, the link goes once completed, and export-dsr.mjs merges over the stored row. Recommended: `{ id, status }` and only the status put back, as the schedule toggle since §0.247. Low.
- **DONE in §0.431**: **The integrations' menu rows have no disabled state** (§0.247, 12 Nov; read in code; looks only): `MenuRow` (src/Tabs/settings/integrations/shared.jsx:74), used by two panels (API keys, Webhooks), draws no busy or disabled look, so Webhooks' menu Pause / Resume and Delete look pressable while that endpoint's request is out — the handlers send nothing (`busyHooks`). Recommended: a `disabled` prop with the house busy look and title. Low.
- **DONE in §0.431**: **Webhooks' Delete dims one row at a time** (§0.247, 12 Nov; read in code; looks only): one `deleting` id (WebhooksDetail.jsx:171, :319) — a second endpoint's Delete pressed while the first is out un-dims on the first's answer though its own request is still out. Recommended: dim by `busyIds`. Low.
- **DONE in §0.446**: **Job templates' Save is offered while the equipment list is unread** (§0.247, 12 Nov — review fix 10's optional half, not done): a press says "Not saved — the equipment list couldn't be read, so these templates can't be saved. Reload the page to try again." and sends nothing. Recommended: the primary button disabled, with a title, while the list is unread. Low.
- **DONE in §0.415**: **A landed corporate calendar Disconnect whose reload fails keeps its row** (§0.247, 12 Nov — the review, refuted as the batch's: older; read in code): `disconnectCorporateCalendar` (CompanyCalendarDetail.jsx) reloads the list instead of dropping the row; when that reload fails, the row still reads "Corporate · connected" with a live Disconnect (a second press: "Connection not found"), the "could not be read" words beside it since §0.247. Recommended: drop the row by id when the DELETE lands, before the reload. Low.
- **Closed 23 Dec, no code** (App shows no tab, Settings among them, to a session with no org; read in code): **A Backups download with no org known saves and says nothing** (§0.247, 12 Nov — review fix 2's verifier; open question): `stillOrg(null)` is false, so if `requestOrg()` answered none on Settings → Data the table's Download would now save nothing and say nothing (it saved before); the restore window and Run backup already behaved so. Whether a session with no org reaches the screen was not checked. Low.
- **DONE in §0.415**: **The calendar Connect says the wrong reason offline, on a member's 403 and over the server's own 400 and 503 words** (§0.249, 13 Nov — Part 12c's builder and the round-1 fixer and verifier; read in code; the server not changed): `startCalendarConnect` (src/utils/calendarConnect.js) maps every failure but a 403 to `server_error` — so a Connect that never reached the server, or a 200 that cannot be read, says the server could not store the connection — and every 403 to `not_admin`, the sentence that only an Admin can connect a company calendar, including a user-scope 403 from `verifyAuth` (a deactivated member, or no membership; calendar-oauth-start.mjs:70) — only :82 (`scope === 'org'`) means it; the server's own words for its 400s and 503s ("provider must be google, outlook, or yahoo", the scope's, "Yahoo Calendar does not support org-level connections", "… OAuth is not configured …", no signing key — :79-88) are dropped for `server_error`'s. A fix needs new reasons allowlisted in `CALENDAR_RETURN_REASONS` (src/utils/calendarReturn.js), which `calendarReturnUrl` otherwise rewrites to `server_error` — a file shared with calendar-oauth-start.mjs, calendar-oauth-callback.mjs and _oauthState.mjs, so a function-bundle batch with test:int. Recommended: an unreached reason ("The server could not be reached."), a member-scope refusal reason, the 403 read as `not_admin` only for `scope === 'org'`, and the server's words carried for its 400 and 503. Low.
- **DONE in §0.415**: **A calendar connect's return words show on any surface for their provider, and Settings' cleanups take the value at mount** (§0.249, 13 Nov — the last pass's verifier (F3), pre-existing, disclosed by its fixer; read in code; not traced further): CalendarCard (Connected apps) draws a connect-return for its provider whichever surface the Connect was pressed on, and the Settings panels' unmount cleanups capture `calConnectResult` as it was at their mount. Since §0.249 the value is handed out only for the org it was set in (`calendarHere`). Low.
- **DONE in §0.407**: **The Audit log's destination banner and two of Users' error banners have no ✕** (§0.249, 13 Nov — Part 12a's builder; read in code; looks only): `destError` (AuditDetail.jsx), `actionError` (UsersDetail.jsx, above the Invitations card) and `userActionError` (UsersDetail.jsx, the member list) are plain banners kept until the next press replaces them, never on a timer — the refusal sweep's errors are kept until closed. Recommended: a ✕ on each. Low.
- ~~**A lead row's Save and Delete say a refusal on the one-slot undo toast** (§0.249, 13 Nov — the round-1 fixer of the Leads group; read in code; older): `saveLead` and `deleteLead` (src/Tabs/LeadsTab.jsx) say `Lead not saved — <words>` / `Lead not deleted — <words>` through `setUndoToast({ error })` — kept until its ✕, but replaced by the next toast, so a later undo or refusal takes the words away unread. The house rule since §0.245 is a press notice kept until its ✕ (`pressNoticeOf`), as the same tab's claim requests now do (`sayClaim`). Both are `dbWrite` paths, outside Part 12's claim-requests scope. Recommended: both say their refusal through `pressNoticeOf`. Low.~~ **DONE in §0.373**.
- **DONE in §0.407**: **A pending member with no email is counted on the Users list but never listed on Pending invites** (§0.249, 14 Nov — found in the browser check as Jeff; older — memberStatus.js unchanged by the batch): the Users list counts every row `memberStatus` reads Invited ("Pending · 1", "1 pending invite"), but the Pending invites page lists through `invitationEntries` (src/Tabs/settings/people/memberStatus.js), which skips a row with no email — Accelerep QA's TEST Profile Rep, an invited test row with no email, is counted pending on the list while the page says "0 invited in the roster · Clerk's list not read" and "No invited member in the roster." Recommended: list an invited row with no email by its name (no Revoke or Resend — a Clerk invitation is by email), or say on the page how many it cannot list. Low.
- **The lead model's accuracy is measured on the leads it trained on, and a decided lead's features as of today** (17 Nov — batch 2's design read; read in code): `trainLeadModel` scores the rows it fitted (score-lead.mjs:192-197) and `scoreOrg` measures a decided lead's recency with `now` (score-leads-batch.mjs:132), so a lead decided a year ago is measured as if today. The panel says "training accuracy" (LeadScoringDetail.jsx:250), so it does not mislead, but the figure flatters the model. Recommended: held-out accuracy and features as of the decision, from batch 2A's pieces once built. Low.

### 4.4 Dispatch

- **DONE in §0.444** (the merge names the customer that moved; it keeps its name): **A dispatch customer can stand for an account under the name of one
  merged into it** (the cleanup batch's design, 18 Oct, P35; re-read 28 Oct
  for §0.214): a merge moves a dispatch customer's account to the survivor
  and never renames it (merge.mjs:233), so a customer made from an account
  later merged away names the survivor under the old name. Since §0.214 a
  survivor that then has two customers is no longer resolved to the first
  of an unordered read: quote -> job refuses (409, both named) and a won
  deal's placeholder asks to pick (dispatchCustomer.js customerForDeal), and
  the server refuses a NEW second customer for one account — the merge
  itself still makes one (since §0.318 no longer: it is refused, naming both, and the index stands under every write). The census of 28 Oct (SELECT counts only, 20:50
  UTC; docs/design/links-batch-2/ANSWERS.md): no account in any org has two
  customers, and no customer is linked to a merged-away account; customers
  NAMED as a merged-away account and linked to its survivor were not
  counted. Recommended: when a merge leaves a survivor two customers, the
  data decision (rename, combine or leave) with Jeff — and whether the merge
  should say so.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q95): leave the name, say it — the moved customer keeps its own name, and the merge's words name the customer that moved. A merge that would leave the survivor two customers is already refused (§0.318). Waits on: the batch plan's step 101 (New Job in one transaction and dispatch customers).
- **Left by §0.320** (2 Dec; its two reviews; read in code): (a) **DONE in §0.443**: **selects with no escape option at all** show a stored value their options lack as the first option or "None" (guide §16's first bug; the guard sees only drawn escape options). Display only (an untouched Save keeps the value): the technician's Assigned vehicle and the vehicle's Assigned technician (a deleted one reads None; a failed technicians read shows every vehicle "— Unassigned —", §0.294's rule), the job editor's Category and Type, the Price Book's Unit, the team window's Manager, Territory and Vertical ("Left by §0.327" (d) holds the rest; a typeless stored activity still shows 'Call': "Left by §0.321" (d)). Recommended: a batch per screen group, each drawing its held value disabled (§18b153); and the guard widened to compare a select's value with its options. (b) **DONE in §0.443**: **the words**: a plan's "Deleted template" / "Deleted job type" read the tab's settings copy while the plans are read fresh, so an entry another Admin added since this tab loaded reads "Deleted" (and, narrowly, the customer form's "Deleted plan" / "Unknown technician") — the words to be decided with Jeff (e.g. "Not in this list"). (c) **DONE in §0.443**: an inactive service plan or technician a customer holds is drawn "(inactive)" as a live choice among the active ones (it leaves the list once another is picked) — grey it too, or keep it: Jeff's call. (d) **DONE in §0.443**: the job template's Required vehicle says "Not in fleet (x)" and its readiness row "0 in fleet" while the fleet read is still out (no read flag, as crews' `vehiclesRead`). (e) **DONE in §0.429** — Automations' Assign-to: a rule holding a deactivated member's id falls to their name — a same-named active member is shown as the assignee while the run hands the task to the record's owner; with none, the held entry says "by name — not in the roster" though the rule holds an id.
  **Decided 15 Dec** for (c) (Jeff: "A"; batch-plan ANSWERS-2.md Q93): grey it out — an inactive service plan or technician a customer holds is shown as held, disabled, like other held values. Waits on: the batch plan's step 99 (Held select values).
- **Left by §0.321** (2 Dec; its two reviews; read in code): (d) **DONE in §0.397** ("— No type —"): **a typeless stored activity shows as 'Call'**: ActivityRail's Type is `value={formData.type || 'Call'}`, so an activity stored with no type (activities.mjs keeps `d.type || null`) reads 'Call' (or the first type) while a Save keeps it typeless — display only; no screen today opens one without a type. Recommended: none drawn as "— No type —" (Low).
  (f) **DONE in §0.443**: the held option's words added by §0.321 — "(not in your licence list)", "(not in your task types)", "— not in the roster", "Unknown member" — join (b) of "Left by §0.320", the words to be decided with Jeff.
- **Left by §0.322** (2 Dec; its two reviews; read in code): (a) **DONE in §0.410**: **the time-off types' shape is not checked**: `dispatchBlockTypes` is not in SETTINGS_LISTS (linkIds.js) — tests/settings-links.test.mjs S12 holds it for '4b-4' with the other lists rows name by built-in ids — so a settings body (no screen sends one) may store two entries of one id, an entry with no id, or a value that is no list; a block of the repeated id then shows the first entry's name, and a list that is no list refuses every new time off of that org. Recommended: with 4b-4, `listShapeRefused` over it (Low; an Admin's own crafted body).
  (b) **DONE in §0.443**: **the Work Schedules grid names a removed type by its bare id**: a block whose type left the org's list is drawn `{bt?.name || b.blockType}` (DispatchTab.jsx, the week grid) — `bt_26c631a4723d` in §0.322's browser check — where DispatchTab.jsx's other readers of a block's type say 'Time off' when it is not on the list. Display only; the edit dialog draws "Unlisted type (…)" (§0.321). Recommended: 'Time off', or the dialog's words, with the other words of Left by §0.320 (b) (Low).
- **Left by §0.324** (2 Dec; its two reviews; read in code): (b) **DONE in §0.446**: **a drop's holders are read, then the list written**: settings.mjs counts the technicians, open jobs and job templates holding a dropped level before its batch, which asks only the list's token — a technician or job given the level between the two keeps a level the list no longer has (a stage's drop, §0.299, the same). Recommended: none apart from §0.325's write check, which closes all but that instant (Low). Since §0.325 a job template's is held (a templates save and a drop at once, `readAlso`); a technician's or job's stays, Left by §0.325 (a).
  (c) **a closed job reads as another level after a rename onto its level's name**: a save dropping 'Master' (held by no technician, open job or template) while renaming 'Journeyman' to 'Master' leaves the completed and cancelled jobs that held the old 'Master' reading the new — history only; nothing ranks a closed job. Recommended: none (Low).
  (d) **DONE in §0.446** (taken out): **the Skills panel's Techs and "Jobs requiring" columns are a dash**: DispatchSkillsDetail.jsx draws '—' in both for every level, never counted (seen in §0.323's browser check). Recommended: count them from the app's technicians and open jobs, or take the columns out (Low).
- **Left by §0.325** (3 Dec; its two reviews; read in code): (a) **DONE in §0.446**: **a row's write between a licence save's read and its write keeps the level it named**: the technicians' and jobs' writes ask the level against the list as the Dispatch gate read it and hold no token of the list, and a licence save counts a drop's holders and builds a rename's batch from the rows as read — a technician or job given a level in that instant keeps a name the list may no longer have (dropped) or holds the old name (renamed); the crew builder then blocks it, naming the level (§0.323). The settings side — a templates save and a drop at once — is held since §0.325 (`readAlso`). Recommended: none apart; an instant, and seen at once by the block that names it (Low).
- **Left by §0.326** (3 Dec; its review; read in code): (a) **DONE in §0.435** — **a restore's clean-up clears a list's Clerk id that names a member**: `settingsLinksCleared` (linkIds.js) keeps a one id only where it is one of the org's `users.id` (`idsReadApart('member')`, _links.mjs — §18b111 rule 1), so a restored settings row whose territory owner or rep, or team's manager or rep, is held by a live member's Clerk id (stored before members had app ids, as UKG's team was) loses it, counted as a link cleared — where §0.222's J1 (`teamMembership.js` holdsMember / namesMember) reads such an id as the member. Older than §0.326 (§0.221's rule); since §0.326 a territory's owner so cleared reads Unassigned whole. Recommended: none apart — a restore of a settings row the org lacks, of lists stored before app ids; a fix would read the Clerk ids of the org's members too, as a removal does (Low).
- **Left by §0.327** (3 Dec; its review and its map; read in code): (a) **DONE in §0.429** — **an unknown trigger is accepted**: automations.mjs stores any `triggerEvent` a create or an edit names (`isAutomationTrigger` is read only by the engine), so a rule on a trigger the engine never fires is saved; since §0.327 its conditions are refused (no trigger of that name carries a field), a rule with none is not. Recommended: a 400 naming `triggerEvent` for one off `TRIGGER_VALUES`, a held one never asked again (Low; no screen sends one).
  (b) **DONE in §0.410**: **a categories save can drop a category a job type holds**: the settings PUT asks a type's category only when the save names types; a save naming `dispatchTrades` alone (no screen sends one — the panel sends both, nulling a removed category's types) leaves a type on a category the list no longer has. Recommended: refuse a drop a type holds, naming it, as a licence level's (§18b156) (Low).
  (c) **DONE in §0.409**: **a server-only mode switch drops the other mode's approvers by design**: a settings save naming `approvalRouting` alone stores the tiers cleaned for the new mode — a tier's person dropped by a switch to roles, its role by a switch to people — which the panel answers with its own choice step (`needsChoice`, person mode only). Older than §0.327 (§0.157); a switch to roles with no role chosen opens the band. Recommended: refuse a switch that leaves a tier needing approval with no approver, as the panel's choice step does (Low; no screen sends one).
  (d) **DONE in §0.443**: **the display-only selects remain**: some thirty selects still draw a held value as their first option or "None" — an untouched Save keeps it (OPEN_ITEMS "Left by §0.320" (a)'s list less the panels done here: the technician's Assigned vehicle and the vehicle's technician, the job editor's Category and Type, the Price Book's Unit, the team window's Manager, Territory and Vertical, and the others the §0.327 map found — the report builder's period, New Job's Linked Opportunity, the deal window's Reason Won/Lost). Recommended: a batch per screen group, the held value drawn disabled (§18b153) (Low).
  (e) **DONE in §0.443**: **`CSelect` has no held rule**: the house custom select draws a value its options lack as its placeholder. Recommended: the held option as a disabled row, with (d) (Low).
  (f) **DONE in §0.443**: **the held words**: §0.327's are the family Jeff chose ("X (not in your …)", "X (not a … )"); the older ones — "— no longer an approver", "— not in the roster", "Unknown member", "Unlisted type (…)", "Deleted template" — move over in a later batch, with "Left by §0.320" (b) and "Left by §0.321" (f) (Low).
- **Found by §0.337's map** (7 Dec; five finders, a completeness critic, two skeptics a finding — 39 findings, every one upheld by both): each built in §0.337-§0.342 (state §0.337-§0.342, parts 4a-4e) or read as intended ((6), (7), (20)); none open. Each part's state section records the findings it builds, with their evidence. The guide's Origin lines cite its numbers; the numbered list is this file as at d9c8622 and each part's state section.
- **Found by §0.336's map** (7 Dec; five finders, a completeness critic, two skeptics a finding — every finding upheld by both; read in code, not run; Jeff, 7 Dec: "File all, queue after batch 4 (Recommended)"): the map looked for every request whose own text, markup, recipient or destination reaches an outbound Slack post, email, SMS or webhook unbuilt. Besides the Slack test (§0.336), it found:
  (a)-(e), built: (e) in §0.343; (a)-(d) in §0.345-§0.347 (§1 item 7.6) — one rule for an outbound address (`checkDestination`, src/utils/outboundUrl.js) and one sender (`postOutbound`, netlify/functions/_outbound.mjs), for the audit stream, a rule's webhook and Settings → Webhooks. Still open:
  (f) **DONE in §0.416**: (a Dispatch entry's words are still the screen's, up to 2,000 characters) **a client audit entry's name and detail are the body's** (audit-log.mjs POST :60-71): an allowed action and record kind, then `entityName`, `detail` and `entityId` as sent — unbounded text, an id no record of the org need hold — stored and streamed, signed, to every audit-stream destination; a Sales Rep can file "Approved by Admin" on a made-up deal under their own name, as many as they like; the client picks the row's `id`, a key across every org (a collision a 500). Recommended: read the record by id in the org (404 otherwise, nothing written or streamed), take its name from the row, bound or build the detail, mint the id on the server (Low).
  (g) **DONE in §0.418**: **the internal send-email and send-sms handlers take any recipient and content** (send-email.mjs :692-747; send-sms.mjs :241-276): behind `INTERNAL_API_SECRET` only, no member reaches them and no code calls them, but a leaked secret is an open relay as the app — any template (the customer notices naming any org, a body's hrefs) to any address, any SMS text from the shared number, no org, no audit. Recommended: remove both HTTP handlers (keep the sender and template exports), moving the gate-matrix lines (Low).
  (h) **calendar-add-event writes the body's title and description into the Admin's connected calendar for any member with no connection of their own** (:97) — latent: the scope is `calendar.readonly`, Google refuses, and no screen calls it. Extends "decide who may add to a company calendar" (above). Recommended, before the scope widens: the caller's own connection only, or Admin-only for the org's; the text built from a record by id (Low).
  **Decided 15 Dec** for (h) (Jeff: "A"; batch-plan ANSWERS-2.md Q112): the caller's own connection only, for every role; a member with no calendar connected is told to connect one, and no event is written. The text built from a record by id was not asked. Waits on: the batch plan's step 118 (Feature: real Google meetings).
  Also read and left as intended (both skeptics): a rule's own authored mail goes out under the app's name to an external To, and a Manager can write a rule through the API (`canWrite`) where the screen shows the panel to Admins. (Another member's mobile, SMS and signature: its own entry, below.)
- **DONE in §0.406**: **An Admin's or Manager's save of another member writes their mobile, SMS settings and email signature** ("Found by §0.336's map", 7 Dec, read then as intended; re-read 14 Dec): users.mjs's sanitize takes `mobile` and `emailSignature` from any save of the member's row, and the SMS settings with them, so an Admin or Manager can set another member's mobile, switch their texts on and write their signature through the API. The "+ New Rep" window (UserModal.jsx: Mobile, the SMS phone, switch and alert types; no signature) sets them on a create. No screen writes another member's SMS switch or signature after the create. Waits on: the members server batch (users.mjs saves). Low.
  **Decided 14 Dec** (Jeff: all recommended; batch-plan ANSWERS.md Q7): a create may still set the mobile and the SMS switch (UserModal unchanged); every later save of another member keeps the stored mobile, SMS settings and signature; only the member (`?me`) changes them. The phone stays an office field.
- **Left by §0.348** (9 Dec; batch D of §1 item 7.6 — read in code, in pure runs, on the gate engine and on the test database, not on a deployed site; its review: 11 findings, 8 upheld (3 important, two of them the same lost retry) and 3 refuted as defects but kept as gaps in coverage and words. All 11 were fixed in the batch: the rules' whole worst case gating an org's first alert; the lost same-hour retry (Jeff: "Tick every 15 min"); the floor leaving out the turn's reads; a text's 5xx counted as failed; the manager's text after a failed email (Jeff: "Text anyway"); the perishable words; three gaps in coverage). What it left:
  (a) **not yet seen on a deployed site**: the background function's first real ticks, every 15 minutes (its heartbeat in Settings' job health, the lease given back), are read on prod after the ship — dev runs no scheduled job (`JOBS_ENABLED` off there by design since §0.103; read 12 Dec as an Admin: job-status `enabled: false`) (Low; a read, Jeff's machine or the Netlify function log). **DONE 15 Dec** — prod's ticks at 23:15 and 23:30 UTC, each ok, its lease given back.
  (b) **DONE in §0.424** for the deals, activities and tasks (every user, and every org's agreements, are still read) — **the whole-org first read now runs four times an hour**: every org's users, deals and activities, read to plan who has something to say; it grows with every tenant. Reading only the orgs with a member at their alert hour would cut it (Low).
  (c) **DONE in §0.424** — **a rep's mail the service refuses outright (a 4xx) leaves no ledger row**, so it is tried at each of the hour's four passes, refused each time. As built, the alert goes again while it was not sent (Jeff, 23 Nov: "Send alert again"); a refusal could instead be recorded as said (Jeff decides; Low).
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q68): record it and carry on, except "too many" — a refused email is known not sent, so the alert is recorded and counted on the run, and the text, the Slack post, the rules and the manager's copy still go; a "too many requests" refusal is still retried at the next run. Waits on: the batch plan's step 78 (Texts, digest, alert job and the server's days).
  (d) **DONE in §0.434** — **`DB_STEP_MS` is an allowance, not a bound**: no statement has a timeout of its own, so a hung read can still run past an org's share. The run's lease and Netlify's 15 minutes are the backstop, and the backups and exports share this (Low).
  (e) **the prices are worst cases**: in a busy hour an org late in the order may not start. It is counted, said as a 500, and tried at the next pass (Low).
- **Left by §0.347** (9 Dec; batch C of §1 item 7.6 — read in code, in pure runs, on the gate engine and on the test database, not in a browser; its design critique before the build (39 findings, the 31 upheld folded in); its review — four lenses (the record's SQL, security, the screen and the words, the tests), two skeptics a finding — 14 findings, 11 upheld by both, 1 split, 2 refuted by both; every upheld and the split one fixed in the batch: a resumed subscription read by the old row's fallback as Failing in the wrong words; an address the rule refuses, once paused, told to resume; a failed statement's message — a signing secret, an address's path and query — logged; the API page's word on a lookup failure; the guide's word on the count after a pause; the PUT's 404 after its read untested; a repointed mutant that no longer set the row undefined; the docs not yet written): (a) **the success path over real TLS** — as "Left by §0.345" (a): the real post from the deployed dev site, before any prod ship, should reach a TEST subscription too (Low; a step of Jeff's); (b) **DONE in §0.431** — **no cap on subscriptions per org, and a duplicate address is taken** — split in the critique; a cap (say 25) and a refusal of an address another subscription of the org holds are Jeff's call (Low); (c) **DONE in §0.431** — **two listed events are never fired** — `task.overdue` and `spiff.claimed` are on the screen and the API page and no code dispatches them: fire them where they happen, or take them off the list (Jeff decides) (Low); (d) **the signing secret is stored in plain text** (`webhook_subscriptions.secret`) — the audit stream encrypts its own (crypto.mjs); encrypting it means a read-and-write-back of every row, an additive column and a deploy order (Jeff decides) (Low); (e) **DONE in §0.431** — **a subscription's address cannot be edited on the screen** — a held address the rule refuses is deleted and added again (its words say so); the PUT takes one (nit); (f) **DONE in §0.416**: **the audit stream's own pause writes no audit row** — a subscription's does since §0.347 (Low); (g) **DONE in §0.449** — **every other endpoint hands `serverErrorBody` the whole error** — 62 call sites in 58 functions log drizzle's message, which lists the failed statement's parameters (a member's email, a record's text) to the function log; recommended: `serverErrorBody` logs the driver's code and the request id alone, one change in _lib.mjs, the tests that read a logged message moved (Jeff decides: it changes what every function logs) (Low); (h) **not seen in a browser** — the Webhooks screen's status words, the resume and the New endpoint window's refusal wait on Jeff at the machine (the app database's columns applied by Jeff 9 Dec) (Low; read 9 Dec on the app database, SELECT only: one subscription, in org_3BDQEH…, active, last answered 404 on 14 Sep — it reads Failing, "The endpoint answered 404"). Also read and left as intended (both skeptics): `paused_at = now()` decides the one audit row in the statement that paused it — a session zone with a repeated hour could miss it; the app's sessions name no zone and the itests prove the row on Neon; a counted failure after a pause goes on counting (the guide says so).
  **Decided 15 Dec** for (d) (Jeff: "A"; batch-plan ANSWERS-2.md Q71): encrypt them, as the audit stream's secret is — a new column holds the encrypted secret, every existing row is read and written back encrypted, then the old plain column is retired. It is a batch with a set deploy order and a database step of Jeff's, before selling (the batch plan's step 114).
  **Decided 15 Dec** for (c) (Jeff: "A"; batch-plan ANSWERS-2.md Q79): fire `spiff.claimed` when a claim is made, and take `task.overdue` off the list for now. Waits on: the batch plan's step 84 (Webhooks screen, events and outbound edges).
  **Decided 15 Dec** for (b) (Jeff: "A"; batch-plan ANSWERS-2.md Q80): cap 25 and refuse duplicates — a 26th subscription, and an address the org already uses, are refused in words. Waits on: the batch plan's step 84 (Webhooks screen, events and outbound edges).
  **Decided 15 Dec** for (g) (Jeff: "A"; batch-plan ANSWERS-2.md Q106): log the code and the request id only — one change in the shared helper, `serverErrorBody`, so no failed save's values reach the function log; the tests that read a logged message move with it. Built in §0.449.
- **Left by §0.346** (9 Dec; batch B of §1 item 7.6 — read in code, in pure runs and on the gate engine, not in a browser; its review — three lenses (bypass, correctness, tests), two skeptics a finding — 8 findings, 6 distinct (two found by two lenses each), each upheld by both, each fixed in the batch: a Manager's save of a rule stored with a webhook of no address refused; two webhooks on one host read back by order; an old run line's tail past the separator shown; a Manager's save written over an Admin's change; the engine's words read by a hand-kept list; the editor's words unrun and a refused address masked into one that passes): (a) **the success path over real TLS** — as "Left by §0.345" (a): a rule's webhook posts through the same sender, and the real post from the deployed dev site, before any prod ship, should fire a TEST rule's webhook too (Low; a step of Jeff's); (b) **a rule's webhook is unsigned** — HOOK_HELP says so and points to Settings → Webhooks, which signs; signing a rule's post is a design call (nit); (c) **DONE in §0.429** — **an Admin's save of a rule still writes the whole actions list from the screen's copy** — two Admins saving one rule at once, the last wins (pre-existing, guide §18b119's class; a non-Admin's save is held since §0.346) (Low); (d) **the editor's words and a Manager's masked read are not seen in a browser** — the browser check as an Admin, and as a Manager (no Manager test login is recorded), waits on Jeff (Low; read 9 Dec on the app database, SELECT only: no rule in any org holds a webhook, so nothing stored changes behaviour).
  **Decided 15 Dec** for (b) (Jeff: "A"; batch-plan ANSWERS-2.md Q70): leave a rule's webhook unsigned and keep the note — the editor goes on saying the post is not signed and pointing to Settings → Webhooks for signed posts. No change to build.
- **Left by §0.345** (9 Dec; batch A of §1 item 7.6 — read in code, in pure runs, on the gate engine and on the test database, not in a browser): (a) **the success path over real TLS is not run by a test** — the tests run Node's own request against a socket on this machine and fake the rest; a real post from the deployed dev site to a receiver Jeff controls, before any prod ship, is required (Low; a step of Jeff's); (b) **DONE in §0.417**: **a held audit-stream destination on an address the rule refuses cannot be edited to a new one** — the panel has no URL edit; it says "Remove this destination and add it again with a public https address" (read 9 Dec on the app database, SELECT only: no org holds an audit-stream destination at all) (nit); (d) **closed in §0.431** (the address dialled is the one the parser wrote and the rule judged; 20,000 seeded spellings, WH7) — **the IP-literal check runs on the parser's own spelling** — an address Node would read differently from the URL parser is not known; the literal is checked again where it is dialled (nit); (e) done as §0.357 (each mutant bounded, a hang HUNG); (f) **DONE in §0.431** — **a DNS timeout on our own side counts toward a pause** — c-ares's ETIMEOUT cannot tell our resolver from the name's servers; it is counted (an Admin resumes a paused destination; an uncounted one cost every audited write its lookup, with no end — the review's finding) (nit).
  **Done 15 Dec — the real post** (the (a) of §0.345, and of §0.346 and §0.347 above; Jeff on accelerep.netlify.app at 8992b24, Accelerep QA as Admin, to a webhook.site address of Jeff's, read in the database SELECT only): the audit stream ("TEST real TLS") delivered 5 of 5 posts over real https, each answered 200, no failure — the destination's create, a Send test event, the rule's create and edit and the endpoint's create (the signature header not read); the Settings → Webhooks endpoint ("Test real TLS", lead.created) delivered the lead created 20:44:35 UTC at once, answered 200, no failure (last_fired_at 20:44:35). A rule's webhook was NOT delivered: on the one run recorded the address held a pasted label and the run was frozen (filed in 4.5: "Found 15 Dec ... SEEN" and "An outbound address with a space inside it is taken"), and the three leads after the address was corrected (20:16:09, 20:31:25, 20:44:35) ran no rule at all — so the rule's post over real TLS stays unproven until the unawaited run is fixed (its sender, `postOutbound`, is the one the two delivered posts used).
- **Left by §0.344** (9 Dec; its review — one skeptic, twice; read in code, in pure runs, on the test database and, read only, in the browser): (a) **closed in §0.428**: it cannot be told apart — **a Slack failure stored before §0.344 reads "not connected"** — `sendSlackToOrg` answered `false` for every failure and the engine wrote "skipped — Slack is not connected for this workspace", so such a run reads Skipped or Partly done; it cannot be told apart from a Slack that was not connected (nit); (b) **closed in §0.428**: it cannot be told apart — **text an Admin typed can make a skip line in a run stored before §0.343's `runPart`** (before `9b4e878`) — a create_task note naming a typed assignee, or a webhook URL echoed in fetch's error, holding " · x: skipped — " splits into a line read as a skip, the run read Partly done for Success; cosmetic, the Admin's own text (nit); (c) **DONE in §0.428** — **`slackRunWords` says an unticked alert as "Slack is not connected"** — no caller hands both an alert type and a place for the ending today; a future one would misreport it (nit); (d) **Partly done, Error and the Slack endings not yet drawn in the browser** — no such run in Accelerep QA; the unit tests hold them (nit).
- **Left by §0.343** (8 Dec; its map — five finders, a completeness critic, two skeptics a finding — its design — five part-designers, a merge, three critics, two skeptics a finding — and its review, five lenses, two skeptics a finding — 5 findings, 3 upheld by both, 1 split, 1 refuted; read in code, in pure runs and on the test database, not yet in a browser). The map's, filed by Jeff's "File all, fix re-convert now": (a) **DONE in §0.428** — **a rule's mail goes out as the app, not the org**: MAIL_FROM, no reply address, its default subject and body the app's words (the customer-docs rule's sender is `mailFromAs`) (Low); (b) **DONE in §0.430** — **the web form's rate limit is per token per instance, in memory** — 30 posts per 15 minutes on each warm instance (Low); (c) **closed in §0.430** (done in §0.358: every dispatch is awaited) — **the rule dispatch is not awaited on the lead paths** (Low); (d) **DONE in §0.428** — **line breaks typed in the form's name fields reach a rule mail's default subject** (Low); (e) **a web-form lead's other actions** — a rule's task and Slack post still run on a stranger's lead (Low; Jeff's "the rule's other actions still run"); (f) **DONE in §0.430** — **the web form names its org by its own rule** (Low); (g) **DONE in §0.429** — **no Save-time word that a blank-To lead rule will not mail web-form leads** — said under To and on the run, not at Save (nit); (h) **no opt-out or unsubscribe for a lead a rule mails** (Low); (i) **a question for Jeff** ("Left by §0.430" (a)) — **an erased person's address typed into the web form is stored again** (Low). The design's: (j) **DONE in §0.430** — **the other recipients through `oneAddress`** — a quote's billing contact and `quoteRecipient`, a visit's contact, the export recipients, the report deliveries, the digests, the approval notices; the backups' `notifyAddressOk` onto it (Low); (k) **closed in §0.430** (stored, never mailed, and said; "Left by §0.430" (c)) — **an address beyond ASCII is skipped** as "not one email address" (none stored, read 8 Dec) (nit); (l) **DONE in §0.428** — **a run row stored before §0.343 may hold a raw "Resend API returned …" body** (none holds an `@`, read 8 Dec) (nit); (m) ~~**a rule's webhook error leaves the run Success**~~ **DONE in §0.344** (Jeff, 9 Dec: "Fix (m) too" — a webhook that never reached its endpoint makes the run Error, a stored one read so; one answered with an HTTP error counted as done until §0.346, which made any answer outside 200-299 an Error) (Low); (n) ~~two saves converting one lead at once can each fire `lead.converted`~~ **DONE in §0.343** (Jeff: "Close it now" — claimed in the write's batch; leads.itest RACE); (o) ~~**task.completed has the same re-fire shape** (tasks.mjs:160, :186) (Low)~~ **DONE in §0.396** (claimed in the write's batch); (p) ~~**the row's ↗ and the Cockpit's Convert open a second deal from a lead already Converted** (LeadsTab.jsx:789, :908, :935) (Low)~~ **DONE in §0.373** (it asks first); (q) **DONE in §0.429** — **the trigger labels and the editor's footer do not say "first conversion only"** ("lead created / converted") (nit); (r) **a lead created or imported Converted is not dated** and fires once on its first move back into Converted (Jeff: "Leave it, file the edge"; 0 such leads, read 8 Dec) (nit). The critics': (s) **a lead put back by a restore from before its conversion, or deleted and created again by id, fires `lead.converted` again** — the row is the only record; a durable mark outside it is Jeff's call (Low); (t) **DONE in §0.430** — **a member can give a lead the web form's id mark** — a create naming `lead_web_…` reads as the form's, which only skips more and escapes more (a refusal of such an id is Jeff's call) (nit); (u) **a lead whose date a past save cleared cannot be told apart** from one never converted — before §0.343 a body naming `convertedAt: null` cleared it; such a lead fires once more on its next conversion (nit). The review's: (v) **DONE in §0.428** — **a failed statement's full text on a run row**: the per-action catch writes `e.message`, and drizzle's `DrizzleQueryError` message is the SQL and every bound value — a failed task insert's merged title and description, which can carry the record's address; the run history, which cut it to one line, now draws it whole (pre-existing text; split, one skeptic: not added by the change) — recommended: a database failure said on the run by fixed words per action, its text in the function log alone (Low); (w) **DONE in §0.437** — **the API page says "Upserts by `id`" for the accounts and contacts PUTs** (public/api-docs.html) — not read whether each is an update that 404s, as the leads PUT is (nit); (x) **backup-store's BS51 failed once** in a full SUITES run in the harness copy (8 Dec), then passed three full runs and 24 lone runs; its failure line was not captured — read its timing if it fails again (nit); (y) ~~**the Admin browser check waits on Jeff**~~ — **DONE 9 Dec** (state §0.343's Verified paragraph): as Jeff (Admin) in Accelerep QA — the words under To and Body, a To of `{{email}}` and one of two addresses each refused at Save on the Actions step in its words, no request sent; then (Jeff: "Run a TEST rule") a paused TEST rule's one run drew its three skipped actions a line each, red, wrapping — written to QA only, no mail, Slack post or webhook; a sent mail's grey line not seen (it needs a mail sent). (z) ~~**a run whose every action was skipped reads "Success"**~~ **DONE in §0.344** (Jeff, 9 Dec: "Fix z", "Skipped, grey dot", "Read them the same", "Partly done" — none done and one skipped reads Skipped, its dot grey; some of each Partly done; a stored run read by the same rule; checked in the browser 9 Dec on the TEST rule's run) — as filed: the engine's status is `success` unless an action throws (dispatch-automations.mjs, `status = 'success'`; a skip only adds a note), so the run history draws "Success" and a green dot over three red skip lines and "0 actions" (seen 9 Dec on the TEST rule's run); the near kin of (m), a webhook error left Success. Recommended: a run with no action done and a skip said reads "Skipped" (or "Nothing done"), its dot not green — Jeff's call on the word (nit).
  **Decided 15 Dec** for (s) (Jeff: "A"; batch-plan ANSWERS-2.md Q77): accept it for now — no separate record of converted leads is kept; a second firing needs a delete and then a restore or a re-create. To be looked at again if an org relies on the event.
  **Decided 15 Dec** for (t) (Jeff: "A"; batch-plan ANSWERS-2.md Q78): refuse it — the leads create, single and import, rejects an id that starts with the web form's prefix (`lead_web_`) with a clear message and saves nothing; a backup restore keeps real web-form leads' ids as they are. Needed before the batch plan's step 83.
  **Decided 15 Dec** for (h) (Jeff: "A"; batch-plan ANSWERS-2.md Q111): build an unsubscribe on rule emails after prod ship 4 with the other optional features, in the plan's order. Waits on: the batch plan's step 125 (Feature: unsubscribe on rule mail).
- **Left by §0.342** (8 Dec; its map — five finders, a completeness critic, two skeptics a finding — its design — five part-designers, a merge, three critics, two skeptics a finding — and its review, five lenses, two skeptics a finding — 25 findings, 21 upheld by both, 1 split, 3 refuted; read in code, in pure runs and on the test database, not in a browser): (a) **closing an org is not built** (Jeff: "Accept all" filed it; beside "Left by §0.341" (a)): a cancelled org's schedules keep running while an Admin stays active, its export files deleted at 7 days but new ones made (Medium; a design call); (b) **asked** (23 Dec: separate databases before launch, recommended) — **prod's run covers every org on the shared database, dev-instance orgs too** (Jeff: "Accept all" filed it): the cross read (`schedulesToVisit`) reads every org's schedules, so with `JOBS_ENABLED` on prod alone a dev org's slots, sweeps and failure notices come from prod's code and prod's mail, and a Run now pressed on dev and left `running` is swept by prod's job (the design's (k) folded in, U4) (Low); (c) **DONE** (the rule's in §0.429, the webhook's in §0.431, the export schedule's in §0.433) — **a Delete with no confirm, class-wide** (Jeff: "Accept all" filed it): the export schedule's Delete (ExportDetail.jsx `handleDeleteSched`), an automation rule's (AutomationsDetail.jsx `handleDelete`) and a webhook's ("Delete endpoint", WebhooksDetail.jsx) each delete on one press (Low); (d) **DONE in §0.433** (over 4 MB refused in words, before it is recorded) — **Download now hands its file through the function** (Jeff: "Keep direct download"): its base64 rides the answer, capped by Netlify's ~6 MB — the largest table today, about 1,500 contacts, is about 0.4 MB; past the cap the answer fails with no file; a stored run and its link have no such limit (Low); (e) **Webhook is not offered** until item 6's destination check ("Found by §0.336's map" (a)-(d)): a schedule stored with `webhook` is drawn as itself and never run — the job reads Email schedules alone, a Run now refused "not offered for a schedule — edit it and pick Email" (`exportRunRefusal`) (Low); (f) ~~`JOBS_ENABLED` on Production alone before the ship~~ **DONE 8 Dec — read by Jeff: "true", Production only** (Jeff: "Production only first"; "Left by §0.341" (i) read it "true" in all five deploy contexts): Netlify → `sales-pipeline-v2` → Project configuration → Environment variables → `JOBS_ENABLED` "true" for Production only — the export job the ninth it gates (Low; a step of Jeff's); (g) ~~the privacy policy's §0.342 edits await Jeff's review~~ **DONE 8 Dec — reviewed by Jeff ("policy OK")**: §3's transactional emails, §5.1 Cloudflare (its scheduled export files), a new "Exports" paragraph in §6 and the Deletion bullet (every export leaves them out; an older stored file is not handed out, accounts excepted); the Effective Date stays December 8, 2026 (Low; Jeff's "policy OK"); (h) **DONE in §0.434** — **the backup job's own helpers onto the shared ones** (the design's (h), narrowed — the dispatch moved, _jobDispatch.mjs `dispatchJob`): backup-runs.mjs's own `recordAudit` beside _lib.mjs's, its `orgNameBounded` beside _orgIdentity.mjs `orgNameWithin`, and its timing constants, which _exportRun.mjs and export-schedule-runs.mjs import from it — a behaviour-neutral move that repoints harness anchors (nit); (i) **the one stored schedule is held** (Jeff: "Accept all"; paused, accounts, CSV, "Weekly · Mondays 06:00 UTC", download, never run — as read before the map): with no `frequency` once the columns land it reads "Not running" — "Saved before exports ran on a schedule — pick when it runs." — and nothing writes it; to read after the columns are applied, SELECT only — read 8 Dec once applied: still paused, Download, "Weekly · Mondays 06:00 UTC", none of the new columns holding a value, so held and never run (Low); (j) **no R2 lifecycle rule backs the 7 days**: only the job deletes an export file; a sweep that fails, or a site whose jobs are off, leaves files in the bucket, each said by `export.retention_failed` and the run's 500 — recommended, an R2 lifecycle rule on `exports/` past about 9 days as a backstop (Low; a Cloudflare setting — Jeff's); (k) ~~the app database's thirteen columns wait on Jeff's go~~ **DONE 8 Dec — applied by Jeff** (`node --env-file=.env db/apply-export-schedule-runs.mjs`, checks only: "present: none", 1 export_schedules row and 2 export_runs rows; then `--apply`: "OK — columns present and verified", no row holding a new value); read back from `information_schema`, SELECT only — the thirteen, each nullable, no default (guide §18c: database first; the test database's applied — test:int 1,040/1,040 on it): `node --env-file=.env db/apply-export-schedule-runs.mjs` (checks only — expect "present: none"), then `--apply` (expect "OK"), both outputs pasted, read back from `information_schema` SELECT only; no code of this batch may run against it before then, local `netlify dev` included — drizzle's whole-row selects name every column (High; a step of Jeff's, before any browser check or push); (l) **DONE in §0.433** — **a scheduled report's mail carries no "you're receiving this because…" footer** (the design's S3, filed): the two export mails do; reportDelivery's was not read further (nit); (m) **DONE in §0.433** (X17) — **one integration mutant is held by a unit pin** (state §0.342, bug (c)): dropping `mail_state is null` from the claim's `setWhere` passes test:int (run by hand 8 Dec, 12/12) because the cross read never makes such a slot due — held by tests/export-schedule-runs.test.mjs's claim pins; an itest that calls the claim directly with a failed, mailed slot would hold it there too (nit); (n) **DONE in §0.433** — **a Run now's notice joins its sentences with a lowercase start** (found by the browser check, 8 Dec): "It ran: Done — no one emailed. not mailed: Jeff Russell (pressed Run now)" — src/utils/exportRun.js builds "not mailed: …" lowercase to follow other words, and ExportDetail.jsx `runNowWords` joins the pieces with ". " (nit); (o) **DONE in §0.433** — **a run's audit row rounds its size apart from the screen** (found by the browser check, 8 Dec): `export.run_now` says "8 KB" (_exportRun.mjs, `Math.round(file.sizeBytes / 1024)`) where Recent activity and `export.downloaded` say "7.6 KB" (`sizeWords`) (nit).
  **Decided 15 Dec** for (a) (Jeff: "A"; batch-plan ANSWERS-2.md Q107): build closing a workspace in the app — once one is marked cancelled its jobs, exports and backups stop at once (the rest under "Left by §0.341" (a), below). To build before selling (the batch plan's step 114).
  **Decided 15 Dec** for (e) (Jeff: "A"; batch-plan ANSWERS-2.md Q111): build scheduled export by webhook after prod ship 4 with the other optional features, in the plan's order. Waits on: the batch plan's step 120 (Feature: scheduled export by webhook).
- **Left by §0.341** (8 Dec; its map — four finders, a completeness critic, two skeptics a finding — its design's critique and re-critique, and its review — five lenses, two skeptics a finding; read in code, in pure runs and on the test database, not in a browser): (a) **closing an org is not built** (the map; Jeff: "Backup ceiling now" filed it on its own): nothing records that an org was cancelled, nothing deletes an org's live rows, documents, files or audit log, and the job keeps snapshotting a cancelled org daily while any of the 19 tables or its `backup_schedule` row holds a row — so neither its database rows nor its backups meet the policy's "within 90 days" of a cancellation (§6, the terms), and the audit log's "up to 24 months" is not met either (nothing ages it). The ceiling covers an org whose snapshots have stopped (Medium; a design call). (b) **a Dispatch customer whose contact addresses are a list naming an erased address is left out whole** (the review's #1, its trade-off): a person's column is read by the field reader, as a logged email's is, so `gone@x.com, billing@x.com` is one record holding the erased address — out with its locations and jobs, and counted in Mark complete's records still here (Low). Jeff's: keep it, or clear the erased address from the list and keep the customer. (c) **a member added after an erasure is completed keeps every record holding the address** (the review's #8): an active member's address is never left out — nothing stops an Admin adding or switching on a member at a completed erasure's address after it was completed, and from then every new backup and every restore keeps the contact, lead and customer holding it; the policy and the GDPR card now say the exception (Low). Recommended, Jeff's call: users.mjs refuses to add or switch on a member at a completed erasure's address, as Mark complete refuses one already here. (d) **DONE 15 Dec — it ran on prod at 23:15 and 23:30 UTC, each ok, the lease given back.** **the background run has not run on a real site**: `JOBS_ENABLED` is "true" on prod alone; the trigger, the tick, the lease and the run are proven by the fakes (BS48-BS53) and the test database (K13). On prod the trigger needs `SETTINGS_ENCRYPTION_KEY` in the Functions scope (with none it stamps "was not started" and answers 500 every 15 minutes), and `JOBS_ENABLED` must be on the Production context alone — a deploy preview sharing the database must never run the job. **Read by Jeff 8 Dec** (the prod project `sales-pipeline-v2`, Project configuration → Environment variables, nothing changed): `SETTINGS_ENCRYPTION_KEY` All scopes (Functions among them), the same value in all deploy contexts — the trigger has its key; `JOBS_ENABLED` "true" in all five deploy contexts, not Production alone — see (i). (e) **DONE in §0.433** — **an erasure marked Completed by mistake has no undo** (the design's C6): it stays as it is by rule; Jeff's call whether an Admin may reopen one, and how that is recorded (Low). (f) **DONE in §0.434** — **a hung statement holds the run until Netlify ends it at 15 minutes** (no statement timeout): the next tick is refused by the lease, the one after runs (Low). (g) ~~the privacy policy's edits await Jeff's review~~ **DONE 8 Dec — reviewed by Jeff: "policy OK"** — §6 Backups (the ceiling, the pass, the retry) and the Deletion bullet (every new backup and every restore, the active-member exception), the Effective Date December 8, 2026; carried from "Left by §0.340" (h). (h) ~~the app database's §0.340 columns still wait on Jeff's go~~ **DONE 8 Dec — applied by Jeff** (`node --env-file=.env db/apply-backup-store.mjs`, checks only: "present: none", 32 backups rows and 1 schedule row; then `--apply`: "OK — columns present and verified", none holding a value; read back from information_schema: `backups.object_key` varchar(300), `backups.attempts` integer, `backup_schedule.weekday` integer, each nullable, no default) ("Left by §0.340" (i)); §0.341 adds no column — its lease is a row of `site_job_heartbeats`, already on the shared database. (i) **the prod project's job settings, as read 8 Dec** (Jeff: "file that in open items"): (1) `JOBS_ENABLED` is "true" in every deploy context of `sales-pipeline-v2`, Deploy Previews and branch deploys too. Netlify's scheduled-functions page (read 8 Dec) says a schedule fires only for the published deploy — a Deploy Preview or branch deploy never triggers one on its own — but its Functions page's "Run now" invokes one by hand on a preview, which would then run every job (alerts, digests, renewals, backups) from that preview's code against the shared database; the background function is reached by URL, and runs only a tick signed with the site's key naming its own site, the lease refusing a tick replayed. Recommended, Jeff's call: "true" on Production alone (Low) — **DONE 8 Dec — read by Jeff: "true", Production only** ("Left by §0.342" (f)). (2) `SETTINGS_ENCRYPTION_KEY` is not marked "Contains secret values" — Netlify's own warning on the variable asks for it, so the value is not shown in its UI, API, build logs or CLI; functions still read it. Not read: how that setting meets "Same value for all deploy contexts", nor whether any build step reads the key — read both before ticking it, after the ship (Low).
  **DONE in §0.406** — **Decided 15 Dec** for (c) (Jeff: "A"; batch-plan ANSWERS-2.md Q48): refuse it, in words — adding, inviting or reactivating a member at a completed erasure's address, or changing a member's email to one, is refused with a sentence saying why, as Mark complete already refuses an erasure while an active member holds the address. Waits on: the batch plan's step 59 (Members server).
  **Decided 15 Dec** for (e) (Jeff: "A"; batch-plan ANSWERS-2.md Q81): an Admin may reopen a Completed erasure — it goes back to In progress after they type why, and an audit row records who, when and why. Later backups and exports include those records again; backups taken while it was Completed stay without them. The GDPR screen's words and the privacy policy's Deletion paragraph change with it. Needed before the batch plan's step 86 (Settings Data: export and the Backup page).
  **Decided 15 Dec** for (b) (Jeff: "A"; batch-plan ANSWERS-2.md Q82): keep the customer, remove the address — the backup copy keeps the customer, its other addresses, locations and jobs, with the erased address cut out of the list; the contact name and phone stay as stored. Not decided: a customer whose only contact address is the erased one (left out whole today). Needed before the batch plan's step 87 (Backup and export background jobs).
  **Decided 15 Dec** for (a), how a workspace is closed (Jeff: "A"; batch-plan ANSWERS-2.md Q107): build it in the app — a workspace gets a cancelled mark, its jobs, exports and backups stop at once, and a scheduled job deletes its records, files and backups at 90 days, each step recorded. A large batch with its own design and review, before selling (the batch plan's step 114).
  **Decided 15 Dec** for (a), who may close a workspace (Jeff: "A"; batch-plan ANSWERS-2.md Q108): only Jeff, on the customer's written request — the customer's Admin asks, and Jeff confirms and marks it cancelled; customers get no button in the app.
  **Decided 15 Dec** for (a), the audit log's "up to 24 months" (Jeff: "B"; batch-plan ANSWERS-2.md Q109 — not the recommended delete at 24 months): treat it as the customer's data — kept while the account is active, deleted with the rest at cancellation, and the privacy policy says so plainly. The build reading in ANSWERS-2.md (no age limit is built; the log goes with the rest of a cancelled workspace's data at 90 days; the policy's "usage logs" sentence changes to say so) is Claude's, for Jeff to correct before the build. The new wording waits on Jeff's legal review and is not published before it.
- **Left by §0.340** (8 Dec; its map — five finders, a completeness critic, two skeptics a finding — its design's critique and its six reviews, two skeptics a finding; read in code, in pure runs and on the test database, not in a browser): (a) **Jeff: are `R2_BUCKET` and `R2_ENDPOINT` the same on dev and prod?** (the first review's #2; read only, in each site's settings). The two sites share one database; if their buckets differ, a snapshot taken on one site is a row the other reads with no file — its Download a 409 `noFile`, and retention there (the job runs where `JOBS_ENABLED` is "true") deletes the row while the file stays in the other bucket, since a remove reads a file not there as gone (Low). Recommended if they differ: a nullable `backups.store` column, every get, link and remove refusing another site's row (the design's revision 4). — **answered 8 Dec (Jeff: "The R2 variables are the same for both")**: one bucket for both sites; nothing to build. (b) **Jeff: an org with no records left keeps its newest snapshot indefinitely** (the second review's #4): retention never deletes the newest stored ready snapshot ("All, newest kept"), and an org that holds only backups rows takes no new one — while the privacy policy's §6 says a cancelled account's data is deleted within 90 days. Pick one: delete the newest too once the org holds no records past the retention, or the policy says the newest is kept (Low). — **answered 8 Dec (Jeff: "stay with 90 day deletion policy")**: the policy stands; retention to meet it — **DONE in §0.341 (BUILT 8 Dec; guide §18b171 rule 7)**: no snapshot outlives 90 days, the newest included. (c) **Jeff: widen the erased skip?** (the first review's #20): a restore leaves out a contact, a lead, a Dispatch customer or a member by email; the person's address in an activity's email envelope, a technician's email or a quote's billing contact comes back. The GDPR words and the policy say exactly what is left out (Low). — **answered 8 Dec (Jeff: "skipping a wider set of erased people (I will take your recomendation)")**: widened as recommended — **DONE in §0.341 (BUILT 8 Dec; guide §18b171 rules 5, 9, 10)**: one plan for every new snapshot and every restore. (d) **Jeff: capacity — a design call**: every claim starts in a run's first 8 s of Netlify's 30 s scheduled limit (its allowances: a store call 6 s), about 4 snapshots a run, 16 an hour — about 32 orgs on one slot fit the health check's 2 h grace; past that the last read as not running until their turn, never lost. Recommended when the orgs near it: the scheduled function hands its work to a background function (15 min), which needs a shared secret between the two (Low now). — **answered 8 Dec (Jeff: "raise the time limit")**: the background function — **DONE in §0.341 (BUILT 8 Dec; guide §18b171 rule 11)**: backup-runs-background.mjs, 12 minutes a run. **§0.341's map** (8 Dec; four finders, a completeness critic, two skeptics a finding — 63 findings, 59 upheld by both, 4 split) found no sign anywhere that an org was cancelled and nothing that deletes an org's live records, so the policy's 90 days is not met by the main database either; and Jeff, 8 Dec: **"Backup ceiling now (Recommended)"** — every backup, the newest included, deleted once past 90 days, an unreadable retention read as 90; closing an org and purging its live data filed on its own; **"Leave them out (Recommended)"** — a snapshot taken after an erasure is Completed leaves the person out by the restore's rule; **"Say it in words (Recommended)"** — a snapshot taken before an erasure is downloaded as taken, and the page and the policy say so; **"Refuse it (Recommended)"** — a restore from a file of another workspace refused in words, nothing written. (e) **the job reads `audit_log` across orgs on every run** (`orgsToVisit`'s queued-mail part: `action` and `detail` filters, with only an `org_id` index), the table growing with every org's history (Low). Recommended later: an index on `action`, or a partial one — a schema change. (f) **Closed 23 Dec, no code** (the row is written and read by one file, its words held by a test) — **a queued failure mail is found by reading its audit row's words back** — `detail` ending " · failure mail queued", its slot, start and try parsed from the text (`failureOfDetail`), and no `backup.failure_mailed` row naming it: it works and is held by BS23 and K5, but a change to those words changes the queue (nit). (g) **Closed 23 Dec, kept** (the next run takes it; an error a day early would be a false one) — **an org less than a day past its retention whose pass is deferred reads 200**: only a backlog more than a day past it fails the run (`overdue`), so a run that had no time for retention is said only in its counts (`retentionDeferred`) for up to a day (Low). (h) ~~the privacy policy's edits await Jeff's review~~ **DONE 8 Dec — reviewed by Jeff: "policy OK"**, with §0.341's (public/privacy-policy.html: Cloudflare in §5.1, the Backups paragraph in §6, the Deletion bullet, the Effective Date December 8, 2026). (i) ~~the app database's three columns wait on Jeff's go~~ **DONE 8 Dec — applied by Jeff** (`node --env-file=.env db/apply-backup-store.mjs`, checks only: "present: none", 32 backups rows and 1 schedule row; then `--apply`: "OK — columns present and verified", none holding a value; read back from information_schema: `backups.object_key` varchar(300), `backups.attempts` integer, `backup_schedule.weekday` integer, each nullable, no default): the Backup page's browser check no longer waits on them. (j) **the job has not run on a real site**: `JOBS_ENABLED` is "true" on prod alone, so it is proven by the fakes (tests/backup-store.test.mjs, tests/failed-reads.test.mjs) and the itest's own orgs; its first scheduled run is prod's, after the ship. Recommended: a hand run over Accelerep QA alone (`runBackups({ orgIds: [QA] })`) on Jeff's go, before the ship. (k) **a true rollback is its own design** (Jeff, 7 Dec: "Add back missing" — a restore adds back what is missing and never changes or removes a record; putting a workspace back as it was is not built). (l) **DONE in §0.434** — **the failure mail opens the app's home** (`appLink(appUrl, { org })`): no link kind opens Settings → Data, so its words name the way there (nit). (m) **DONE in §0.436** — **a restore by id runs inside the synchronous function**: K6 restored 2,400 rows in about 9 s (about 3.9 ms a row); at that rate an org past about 15,000 rows would pass Netlify's synchronous limit (60 s, as read 7 Dec) — not measured past 2,400 rows (Low).
  **Done 15 Dec — (j), the hand run** (Jeff: "run backup"; run from Jeff's machine through `netlify dev:exec` with the dev site's settings — the shared database and the dev site's R2 bucket — as `runBackups({ orgIds: [QA], started, budgetMs: BACKGROUND_BUDGET_MS, putTimeoutMs: STORE_PUT_TIMEOUT_MS })`, after a read-only preview): status 200 in 2 s — QA due and overdue (no schedule saved: Daily, 03:00 UTC, kept 30 days); one scheduled snapshot taken, ready, 230 records, its file stored (bk_a78e1ab7a059852874034c2f, 20:47:29 UTC); retention deleted the 17 Oct manual row (59 days old, no stored file) and wrote one `backup.expired` row; the 3 Dec import row kept; nothing mailed, no other org visited. As built (read in code, backup-runs.mjs): a scheduled snapshot writes no audit row of its own — only a manual one writes `backup.created`; failures and deletions write theirs. The run's `backup.expired` row was not streamed to QA's TEST destination — "Not sent — the name could not be looked up", on Jeff's machine, where the dev site's own posts reached the same address minutes before; why the lookup failed there is not known (an open question about this machine, not seen on a site). Jeff's Download in Settings → Backup, the same day: a file of 213,732 bytes, read by script (counts and shape only, no record printed): schema 2.0, snapshot bk_a78e1ab7a059852874034c2f, Accelerep QA's org id alone (232 times, no other), 230 records — the 11 CRM tables 177 (27 deals, 34 accounts, 37 contacts, 14 leads, 14 tasks, 19 activities, 8 members, 1 settings row, 17 quotes, 6 products, 0 pipelines) and the 8 Dispatch tables 53 — as the run counted; no credential CREDENTIALS_OFF names: no AI key, no Slack webhook address, the web form token null, every job's public token null (the one `anthropicApiKey` in the file is `extra.revs`' revision token for that key — 22 characters, as all 40 tokens, `mintRev`, never the key); no erased person left out (none erased).
- **Left by §0.339** (7 Dec; its map — five finders, a completeness critic, two skeptics a finding — and its three reviews, two skeptics a finding; read in code and in pure runs): (a) **a row's "N sub-accounts included" counts every level beneath it**, while the Sub-accounts badge and drawer count its direct children (nit). (b) **rolled up, a sub-account's pipeline stands on its parent's row and on its own**: the Export's rows and the Top by pipeline lane repeat it (what "Roll them up" means; the file's Sub-Accounts Included column says so; nit). (c) **an unlinked deal or contact read by name on a Sales Rep's narrowed list can stand on the one twin they see** — the other not on their list — house-wide: every `accountForDeal` and `linkedAccount` reader, the Log Activity window too (Low). (d) **the account rail lists no tasks**: its Activity History reads activities; a task on the account counts in the row's warmth and Reports' timeline (Low). (e) **reads of fields no row has, outside the logs** (the map; the log-fields guard reads tasks and activities only): ~~`isVip` and `isDnc` off accounts and contacts (AccountsTab.jsx:342-343, ContactsTab.jsx:245-246 and :574-575 — no column, never drawn); `employeeCount` (AccountsTab.jsx:119 and :349-350, ContactsTab.jsx:493, MeetingPrepPanel.jsx:163 — the column is `totalEmployees`);~~ **DONE in §0.377** Leads' `l.lastActivity || l.lastTouch` (LeadsTab.jsx:55); and the per-member activity counts by display name and by keys no column holds — SalesManagerTab.jsx:70 `a.salesRep === rep.name`, HomeTab.jsx:448 and :955, ReportsTab.jsx:197, :211 and :1150 (with §4's "which deals are a rep's, four ways"). Recommended: the deal guard's parse over accounts, contacts and leads, and the counts by `ownerId` — one batch (Low each). (f) **a merged-away account's rail reads its survivor's records** (`liveOf`), opened from a link that names it (Low). (g) **a contact merge leaves the merged-away contact's id in logs' `contactIds`** (OPEN_ITEMS §4.7): the rule still finds them through that contact's own link. ~~(h) **the open-deal rule is two**: `dealOpen` (accountRecords.js; the Accounts rows and the account rail) reads the two closes by their exact names (stageOrder.js), while contactDeals.js `isOpenDeal` (the account delete's check) reads them lower-cased with bare "won"/"lost" — a stored "closed won" older than §0.299's refusal counts open on the row and closed in the check (the map's (19); Low). Recommended: one rule, after a read-only count of such stages in each org.~~ **DONE in §0.377** (the count found none, 20 Dec). (i) **a sub-account under an account the member cannot read is on no row** (older; seen in §0.339's rep pass): the Accounts tab draws top-level accounts alone (`visibleAccounts`, App.jsx:891, `!acc.parentAccountId`, since March), so a Sales Rep's own sub-account under a parent she cannot read (Accelerep QA: TEST3a Twin under Summit Cold Storage) is on no row and in no rollup of hers — reachable only by search or a link (Low). Recommended: draw an account whose parent is not in the member's list as a top-level row, saying under whom.
- **Left by §0.338** (7 Dec; its review — the lenses and a completeness critic, two skeptics a finding; read in code and in pure runs): (a) **DONE in §0.424 and §0.425** — **the server's days that remain are each a named line, not fixed**: the guard (tests/date-local.test.mjs) names every day the functions build on UTC's or their own clock — the AI score's and the alerts' day counts, the digest's day, Monday, "Week of" and week of activities, the days opportunities, leads, email-inbound, invoices and `_coaching` stamp, a rule-made task's due day, the quota board's fiscal year, the year in record numbers, the quote PDF's date line — each filed in §4.2 ("The server's day counts are UTC's"), refreshed here with its lines (Low; filed, as before). (b) **a GDPR request made before §0.338 keeps its old deadline**: creation + 30 × 24 hours on the function's clock, read by its UTC day — for one made in an evening west of UTC a day after the "30 days remaining" its audit row said (that row named no day) (info). (c) **DONE in §0.427** — **the helper scan knows the helpers it names**: `todayYmd()`, `currentFiscalYear(start)`, `taskFromAction` with no `now`, `todayLocal()` and `isoLocal()` handed nothing — a new src/utils helper that reads the clock when handed no day is not seen until it is added there (Low). Recommended: add a helper's call shape to `HELPER_CLOCK` when one is written. (d) **DONE in §0.427** — **src/ is not scanned for a stored day compared as UTC midnight** — filed in §4.2 ("Days compared through `new Date(day)`"); the server is (info). (e) **an hour alone is not scanned**: the alert and digest hours compare the function's UTC hour with a stored UTC hour — no day is built (info). (f) **Netlify's function zone was not read**: nothing in the repo sets it; the guard holds whatever it is (info). (g) **DONE in §0.427** — **a stored day held in a plain name and compared is not seen** (its second review): `new Date(due) < now` where `due` is no day field by its name — the scan knows a day by the field's name (`date`, `…Date`, `…_date`) (Low). (h) **DONE in §0.427** — **`String(new Date())` and a Date in a template literal are not scanned** — the Date's own words reached without a call by name (Low). (i) **src/ is read line by line for the UTC day**: a chain continued on the next line is read with it on the server only (`isUtcDayLine(line, prev)`); the src scan keeps its own reading (info).
- **Left by §0.337** (7 Dec; its map — five finders, a completeness critic, two skeptics a finding — and its review, two skeptics a finding; read in code and in pure runs): (a) **a record stands for a press, not a saved file**: the export's audit row is written before the browser saves the file, and whether the browser then saved it (a download it blocked, a member who cancels a save dialog) is not observable to the app — Jeff's "Log every export" records the press (Low; intended). ~~(b) **Contacts still draws `contact.role`**~~ **DONE in §0.377** —: ContactsTab.jsx's card (:248) and list (:591, `c.title || c.role`) read a key no contact carries — the export's Role became Buyer Persona, these two draw nothing (nit). Recommended: take both reads off. (c) **DONE in §0.417**: **the Audit log's warn list names `export.bulk`** (AuditDetail.jsx:358), which nothing writes; the export record writes `export.download`, drawn as info (nit). Jeff's: whether an export is a warning — then the list names `export.download`. (d) **not tried in Excel**: the mark and the UTF-8 refusal are held by runs on real bytes and the pane check (each file's first bytes EF BB BF; a Windows-1252 file refused by Territories and Leads); a file opened in Excel on Windows and one saved there in its code page were not tried (Low). (e) **parseCsv's mark strip has no harness entry**: without it every file reads alike, since JS counts U+FEFF as whitespace in `\S` and `trim()` (§0.337's map, its (28)) — an equivalent mutant, dropped; the line stays, saying the rule (info). (f) **DONE in §0.432** — **the backup page's Restore reads its JSON by FileReader** (BackupDetail.jsx) — no CSV; part 4d rebuilds the backups (Low). (g) **DONE in §0.413**: **a Pain points first row whose first cell starts with the word "Category" is still a header** (the doc check): `CATEGORY_HEADER` (painPointImport.js:12) matches column A's whole leading word, so a real first row "Category A, Slow quotes" or "Categories of waste, Rework" is dropped as a header — the words "Category name" and "Pain point category" are headers on purpose (nit). Recommended, if wanted: column A a header only when it is one of the header words exactly.
  **Decided 15 Dec** for (c) (Jeff: "A"; batch-plan ANSWERS-2.md Q60): yes, a warning — the warning list names the events every export actually writes, not `export.download` alone: a tab's Export, Settings → Data's Download now, Run now, scheduled runs, and downloads of their stored files (read in code 15 Dec: `export.download`, `export.run`, `export.run_now`, `export.scheduled`, `export.downloaded`). Waits on: the batch plan's step 68 (Audit log, server audit rows and Security health).
- **Left by §0.336** (7 Dec; its map — five finders, a completeness critic, two skeptics a finding — and its review, two skeptics a finding; read in code): (a) **DONE in §0.428** — **the saved webhook's test says "not configured" for every failure** (older; both skeptics upheld it as there before): send-slack.mjs's org path answers `sendSlackToOrg`'s `false` — no webhook, a failed settings read, a stored URL the check refuses, Slack's refusal, its 4 s timeout — as 400 "Slack is not configured for this workspace", against the failed-reads rule (guide §18b138; "Left by §0.292" (d) names the read) and the unknown-save rule (a timed-out post may have gone). It also reads the org's name before it knows Slack is configured, and the settings row twice — an org with no saved webhook and no Company profile name asks Clerk before its 400. No screen reaches this path: Configure Slack always sends the typed URL; only a request of the API's own does (Low). Recommended: the org path reads the row once — a failed read a 500, "not configured" only for no URL or Slack switched off, the name by `identityOfRow` from the same row, a refused or timed-out post a 500 that says it may have gone. (b) **the test was not posted to a real Slack**: the text and its escaped name are held against a faked Slack (tests/integration/send-slack.itest.mjs); how Slack draws an org name holding `*`, `_` or `~` is Slack's (the formatting marks verbatim leaves, "Left by §0.330" (d)) (Low).
- **Left by §0.335** (7 Dec; its map — five finders, a completeness critic, two skeptics a finding — and its two reviews, two skeptics a finding; read in code): (a) **DONE in §0.408** (`asHeld`: the Territories page, its figures, the Segments counts; the account rail's Segment select and `standsInTerritory` compare uncut still): **a held long territory or segment name's cut copies no longer equal the list's name**: a name the stored list holds is never asked again (Jeff: "Refuse at Settings save"), and its copies are cut to the column (users.territory 255, accounts.account_segment 100) — the Territories and Segments screens find their holders by the full name (TerritoriesDetail.jsx, AccountSegmentsDetail.jsx, AccountsTab.jsx), so a cut copy is missed; two held names sharing their first 255 characters would read as one. Before §0.335 such a copy was a 500. **No org holds one**: a read-only census of every settings row, 7 Dec (6 rows) — territories longest 18, segments none, SPIFFs 15, assignment rules none, industries 21, personas 19, teams 21; no plain-string entry (Low). Recommended: if one is ever filed, match by the cut (`fitText(name, COLUMN_MAX[…])`) on those screens.
  (b) **a saved report's and a deal's names are cut on the screen only**: the report's "(copy)" (ReportsTab.jsx) and a converted lead's deal name (LeadsTab.jsx) are cut where the screen builds them; saved-reports.mjs and opportunities.mjs write the name they are sent — these names are also typed, and the server cannot tell a built name from a typed one (a stated departure from "Cut it to fit … on the server"; Low). A typed name over its column is still a 500 there — (c)'s class. **Since §0.419 it is refused in words.**
  (c) **DONE in §0.420**: **an account import's Vertical Market cell past its column is cut, not refused** (re-read 14 Dec): since §0.335 each rail holds a typed value to its column (`maxLength={COLUMN_MAX[…]}` — an account's Industry, Assign Rep and Territory, a contact's Assign Rep and Buyer Persona), and no import maps those five (CsvImportModal.jsx's account and contact fields). The account import's Vertical Market goes to a column the server cuts (accounts.mjs's sanitize, `fitColumn(accounts.verticalMarket, …)`, 255), and nothing at Preview checks its length, so a longer cell is stored cut with a 200 and no words — the server cannot tell it from a copy (Low). Recommended: a cell past its column refused at Preview, in words, by its row in the file, as a member's name is.
  (d) **DONE already in §0.337** (the server names every run; a body naming one is refused): **an export run's typed name**: export-runs.mjs builds "Ad-hoc · <scope> · <date>" — the built half a few dozen characters — beside the name the screen sends, uncapped (named in THE GUARD's SCAN; Low). Recommended: with (c).
  (e) **DONE in §0.419**: **a quote line's money too large for a job line** (quote-to-job answers in words, naming the line; the quote refuses it too since §0.441): quote-to-job.mjs writes each line's price into `decimal(10,2)` — a line over 99,999,999.99 fails the job whole (adjacent to §0.335, not text; Jeff: "All 19 text cases" — this one filed; Low). Recommended: refuse such a line at the quote's save, or say it at quote-to-job.
  (f) **THE GUARD's scan reads the shapes this codebase writes** (the reviews; each reproduced on made-up sources, none in a real file): a row built in another module (`taskFromAction`), by a sanitize(), from a parameter or read off a member (`row.title`) is not seen — those sites are pinned by SITES; nor a `let` written again after its declaration, a loop head, a destructured binding, a table imported under another name, or a cap longer than its column (`str(v, 500)` into a 255) (Low; the same limit as "Left by §0.331" (b)). Recommended: accept it — each shape is held by a self-test case once seen.
  **Decided 15 Dec** for (f) (Jeff: "A"; batch-plan ANSWERS-2.md Q116): close it as accepted, with "Left by §0.334" (n), "Left by §0.331" (b) and "Left by §0.329" (m). Still to do, docs only: remove the four entries and record one standing rule once in the coding guide: when code starts using a pattern a scan can't read, extend the scan then. No code changes.
- **Left by §0.334** (6 Dec; its map — five finders, a completeness critic, two skeptics a finding — and its review; read in code): (a) **DONE in §0.393 (the type is the file's ending's, named on every way out): a document upload signs the content type its request names**: documents.mjs's upload-url takes `contentType` from the body (:306) and signs it into the presigned PUT (:325); only the file name's extension is checked (:308-309), so `x.pdf` sent as `text/html` or `image/svg+xml` is stored as that, and Preview asks for it inline (documentsStorage.js) — an HTML page on the file store's host for any teammate who previews it (not tried; Low). **Jeff, 6 Dec: "File it for later (Recommended)".** Recommended: sign the content type the extension names, never the body's; or serve every preview as an attachment.
  (c) **DONE in §0.430** — **mail recipients are not checked as one address**: an automation's blank To (a lead's email, str() only), a visit notice's contact email and a quote's billing contact (any text holding `@`, quote-email.mjs:124-132) reach Resend's `to` as one string with no `emailOrNull` — a stored `a@b.test,c@d.test` may reach two inboxes (not tried; the sender mails only where they could already; Low). Recommended: every recipient through `emailOrNull`. — **The automation's part DONE in §0.343**: every address a rule mails — typed, a lead's or the owner's — is `oneAddress` or skipped in words; a visit notice's contact email and a quote's billing contact still as filed, and `emailOrNull` is no one-address check (`a,b@c.co` passes it) — the Recommended now reads: through `oneAddress` ("Left by §0.343" (j)).
  (d) **DONE in §0.430 for addresses; phones closed** (a link reads a phone's digits alone, `telHref`) — **the stored emails and phones are any text**: the web form's `EMAIL_RE` (webToLead.js:46) lets `?`, `&`, `%`, `,` and `#` through; contacts, leads and a member's own address (`PUT ?me`, any role) are trimmed only — every link to them is now encoded (§0.334), so what is left is the value itself (Low). Recommended: one address check where each is stored. — Since §0.343 a rule's email skips any such address (`oneAddress`); the stored value itself still as filed.
  (e) **an activity's type is free text**: activities.mjs stores `type` as sent (varchar 100); no list holds it — every print now escapes it (§0.334) (Low). Recommended: an org list of activity types, a type named anew one of it.
  **Decided 15 Dec** for (e) (Jeff: "A"; batch-plan ANSWERS-2.md Q111): build an org list of activity types after prod ship 4 with the other optional features, in the plan's order. Waits on: the batch plan's step 124 (Feature: org list of activity types).
  (f) **DONE in §0.428** — **THE GUARD of §0.329 accepts `escapeHtml` in an `href`**: tests/markup-escapes.test.mjs holds a value escaped for text, which does not make a URL safe (`javascript:` passes); **(the handler is gone since §0.418: every caller is the app's own)** send-email.mjs's internal handler hands a body's `url` / `statusUrl` into four templates' `href` — only a holder of INTERNAL_API_SECRET can call it, and every caller in the repo builds the URL itself (Low). Recommended: a URL context in the guard, and `webHref` (or an https check) on every href a template draws.
  (g) **a rule's Slack message on the org's own event auto-links a merged value**: §0.330's `verbatim: false` for an Admin's own links (Jeff, "All but rule messages") lets Slack link a contact's stored URL or email merged into it — Slack links only its own schemes (not tried; Low). Recommended: accept it, or escape merged values' link marks.
  **Decided 15 Dec** for (g) (Jeff: "A"; batch-plan ANSWERS-2.md Q72): accept it for now — a merged value may still turn into a link in a rule's Slack message on the org's own records. No change to build.
  (h) **DONE in §0.441** (the Price Book sends no Delete: the code is gone): **a product's Delete sends its id unencoded**: useQuotes.js:189 `'/products?id=' + productId` — the one API URL under src/ that puts a stored id into the query raw; an id holding `&`, `#` or `+` deletes nothing and the answer says it did (Admin-only; Low). Recommended: `encodeURIComponent`, and a 404 when no row matched.
  (i) **DONE in §0.437** (the cards are gone): **the SDK cards link packages not known to be the product's**: ApiKeysDetail.jsx's SDK_LIST names `@accelerep/sdk`, `accelerep` on PyPI and RubyGems and `github.com/accelerep/go` with install commands; whether they exist or are Jeff's is not known — a third party could register a name the page tells an Admin to install (Low). Recommended: Jeff to confirm, else take the cards off or mark them planned.
  **Decided 15 Dec** for (i) (Jeff: "A"; batch-plan ANSWERS-2.md Q86): the packages are not Jeff's, so the SDK cards come off the API keys page. Waits on: the batch plan's step 90 (Public API, API keys panel and API docs).
  (k) **Closed 23 Dec, kept** (drawn as text where it is no web address) — **a backup restore keeps a LinkedIn address as filed, and the website is not refused**: the restore writes the rows it files (an Admin's own backup); the website is any text on every write (older rows hold every shape). Both are drawn as text when they are no web address (`webHref`), so neither is a link (Low). Recommended: accept it. (l) **DONE in §0.441**: **a quote line's quantity can still overflow the job it makes**: the 999,999.99 cap fits the job's quantity column, not its total — `total_price` is `decimal(10,2)` (db/schema.ts), so a quantity near the cap times a large unit price fails the quote → job write; and a held quantity stored before §0.334 with more than two places (`0.30000000000000004`) is priced and printed as stored (§0.334's first review; read in code, not tried; Low). Recommended: refuse a line whose total passes the job's column at Save, and round a held quantity to two places where it is shown.
  (m) **DONE in §0.441**: **a held discount that is a list or an object is refused again**: `samePercent` (quoteTotals.js) holds a stored value by number or by text, never a list or an object, so a line's `discountPct` stored as one before §0.242 (or a restore's) is asked again on every save of its quote and every new version — §0.334 held a quantity's by its JSON, the discount's is older (§0.334's first review; read in code; Low). Recommended: the same JSON hold in `samePercent`.
  (n) **THE GUARD of §0.334 reads by shape, and five shapes are its cost** (§0.334's third and fourth reviews; Low): a write of `.href`, `.src`, `.action` and the other link names on a data object is refused as a link (build the object with the key instead — a props object's keys are read only where it is handed); an `el[k]` write whose `k` is a parameter is not read (a const-held `k` is); a helper's answer wrapped in `useMemo` is not held (write the helper's call where the link lands); an event's `view` handed on is not a window by name (its `open` is still read as a window opened). And from the fourth review: Object.assign onto anything but a fresh object (`{}`, `new X()`) — an error a helper built (`Object.assign(saidError(…), { … })`) too — is read as an element's props, so a `data` or `action` field there, or a source held in a name, is refused (build the object first). Recommended: accept them; a new shape a screen needs is named with why.
  **Decided 15 Dec** for (n) (Jeff: "A"; batch-plan ANSWERS-2.md Q116): close it as accepted, under the one standing rule for the coding guide: when code starts using a pattern a scan can't read, extend the scan then. No code changes.

- **Left by §0.333** (6 Dec; its two reviews, two skeptics a finding): (a) **what a `;`-splitting Excel does is modelled, never tried** — that a line break inside a quoted cell ends its record, that `""=1` after a `;` is read as an empty quoted start and then a formula, and which whitespace it sets aside before one (the guard looks past every whitespace but a line break) are each read in code or modelled; no Excel under a `;` locale was opened (Low). Recommended: when one is to hand, open one file holding `a;=1`, `a;""=1+1`, `x,"y;",=1`, a quoted cell with a line break then `=1`, and a first cell `-1` then `5+1`, and see each cell as text.
  (b) **a list separator other than `;` or `,`** — Windows lets a member set any character as the list separator (`|`, a tab is no case: a `.csv` is never split on one); a cell holding that character and then a formula's start is guarded at neither, as `;` was (read in code; Low — the `;` and the comma are the shipped defaults). Recommended: none unless a customer reports one.
- **Left by §0.332** (4 Dec; its map and its three reviews, two skeptics a finding; read in code): (e) **DONE in §0.448** (make-fixtures.mjs; audit-colors.mjs writes a June report the app never opens, and is left): **two dev scripts keep their own CSV code**: scripts/make-fixtures.mjs (`toCsv`, the delete-gate fixtures) and scripts/audit-colors.mjs (`docs/design/color-audit.csv`, every cell quoted) — the guard scans src/ and netlify/functions only (Low; neither ships).
  (f) **CLOSED as by design, §0.393: an uploaded `.csv` document is served as uploaded**: a member's own file in Documents (DocumentUploadRail, documents.mjs) is stored and handed back byte for byte — never written or read by the app, so a formula in it stays (Low). Recommended: none unless the app comes to show its cells.
  (h) **Accepted in §0.448** (no such reader or writer exists, and marking `', '` would flag about sixty sentences): **what the guard's scan does not see**: a list joined on `', '` is no mark (sixty files join a sentence so — a writer joining its cells that way is held only by the file it makes); a server writer that names no `.csv` or `text/csv` and makes no Blob (its content type computed) would go unseen, as would a reader of pasted text that takes no file (Low).
- **Left by §0.331** (4 Dec; its five reviews, two skeptics a finding; read in code): (b) **the guard reads the shapes this codebase writes, not every shape JavaScript allows** (the fourth and fifth reviews; each reproduced on made-up sources, none in a real file): WIRING's scan does not follow a name a nested function declaration or an object method closes over as a thunk; a const shadowed in a nested block is read as the outer one; a binding chain is pinned only by its wrappers, not by every name between; a class-form pattern whose namespace text is held outside a same-file const, or flags not written as text, is read as written; makers other than `useCallback`, `memo` and `forwardRef` are not known; names across files are keyed by the wrapper's name alone (held unique). A new expander written in another of these shapes would pass (Low; the same limit as "Left by §0.329" (m)). Recommended: accept it — each review's shapes are held by a self-test case once seen.
  **Decided 15 Dec** for (b) (Jeff: "A"; batch-plan ANSWERS-2.md Q116): close it as accepted, under the one standing rule for the coding guide: when code starts using a pattern a scan can't read, extend the scan then. No code changes.
- **Left by §0.330** (4 Dec; its two reviews, two skeptics a finding; read in code): (a) **a question for Jeff — a visitor's words still reach a rule message Slack parses, past the lead**: "from outside" is known by the lead's id alone (`lead_web_`, `fromWebForm`), and nothing after the lead carries it. A Convert makes the deal through the ordinary deals POST seeded with the visitor's typed name and company, the client dropping the lead link before it sends (`fromLeadId`, useOpportunities.js:206), so the deal's `opportunity.created` (opportunities.mjs:472), its stage moves, wins and losses (:870) and the hourly job's five deal events (pipeline-alerts.mjs:338-502) post a rule's message as the org's own; likewise a task a rule makes on a web-form lead's event (its title the visitor's name by default) — its `task.completed` (tasks.mjs:178) and `task.overdue` (pipeline-alerts.mjs:557). The map showed this before Jeff chose "All but rule messages" (4 Dec); it stands only in a rule message an Admin wrote with a merge field naming the visitor's words, the rest of each post verbatim (Low). Closing it needs a mark that outlives the lead — an additive nullable origin column on the deal (dev and prod share the database), or an id mark on a rule-made task (`task_auto_web_…`, read as `fromWebForm` reads a lead) — Jeff's call.
  **Decided 15 Dec** for (a) (Jeff: "A"; batch-plan ANSWERS-2.md Q72): accept it for now — no origin column on the deal and no id mark on a rule-made task. It needs an Admin to have merged a visitor's name or company into a deal or task rule message.
  (d) **a stranger's formatting still renders**: `verbatim: true` stops links and mentions, not mrkdwn — a visitor's `*`, `_`, `~`, backticks and a leading `>` still bold, strike, quote and fence their own words in every post (Low; extends "Left by §0.329" (d) from reports to every post). Recommended: accept it, or break those marks in text from outside with a zero-width joiner.
  **Decided 15 Dec** for (d) (Jeff: "A"; batch-plan ANSWERS-2.md Q73): accept it — a visitor's formatting marks go on rendering in their own words; it changes only how the words look, never adds a link or a ping. No change to build.
  (e) **DONE in §0.430** (a create or an import naming a `lead_web_` id is refused; the web form alone stays "outside") — **"from outside" is the web form alone**: a lead a member types or imports from a CSV is the org's own, whatever stranger's words it holds, and posts with a rule message parsed; a member's create naming a `lead_web_` id posts as the org's own and only its Convert is read as written (Low; said in webToLead.js and guide §18b162). Email-inbound's activities carry outside text that reaches no Slack post today.
  **Decided 15 Dec** for (e)'s member's create naming a `lead_web_` id (Jeff: "A"; batch-plan ANSWERS-2.md Q78): such a create, single or import, is to be refused in words, nothing saved; a backup restore stays exempt. The rest of (e) was not asked.
  (f) **Slack's own rendering is not tried**: the rule is held by unit tests of the blocks the sender hands Slack (Jeff, 4 Dec: "No, docs and unit tests"); whether Slack links or mentions nothing in a `verbatim: true` object is its documentation's word, not seen in a workspace (Low). One post to a test workspace would settle it, if Jeff wants it.
  (g) **DONE in §0.431** (the payload says `from_web_form`) — **outbound webhooks carry a visitor's fields as data**: the org's outbound webhooks (lead-intake.mjs's `dispatchWebhook`) and a rule's webhook action (dispatch-automations.mjs:152-167, `JSON.stringify({ event, org_id, data })`) send a web-form lead's fields to whatever URL an Admin names — a Slack Workflow Builder trigger among them — past `sendSlack`, so no verbatim applies; what the receiver does with a bare URL or `@here` is the receiver's (Low; JSON is data, not markup, and the lead's `lead_web_` id names its origin).
- **Left by §0.329** (3 Dec; its map and its review; read in code): (d) **a typed ``` closes a report's code block**: escapeMrkdwn leaves backticks, so a cell holding three of them ends the block early and the rest renders as mrkdwn — formatting only, no mention or link (Low).
  **Decided 15 Dec** for (d) (Jeff: "A"; batch-plan ANSWERS-2.md Q73): accept it — three backticks typed in a report cell may still end the report's code block early in Slack; formatting only. No change to build.
  (f) **DONE in §0.428 but for the mails built in place (the digests, the win-chance mail, the quote email) and the screens' own HTML** — **what the guard does not hold**: SLACK and EMAIL render each template once, so a branch the poisoned fields never take (quoteWaiting's first send, quoteDecided's approved, the Slack digest's at-risk count) is held by SCAN alone on the email side, and on the Slack side by nothing but WIRING, which asks only that a post is built by a template SLACK runs; the inline mails (the digests, the win-chance mail, the quote email) are never rendered; the screens' own HTML (src/ outside src/utils) is not scanned (Low).
  (h) **DONE in §0.428** — **the Slack digest template**: nothing calls `slackTemplates.digest` (Low; its header, past Slack's 150, is cut by the sender since the second review).
  (i) **DONE in §0.428** — **`slackTableText`'s edges** (the second review): a first line longer than the block keeps nothing but the cut's words — no header, no table — and a length under the words' own 24 is exceeded; no caller reaches either (each passes 2,994) and no test pins them (Low). Recommended: the header line cut by `cutMrkdwn` when nothing else fits, and a floor on the length.
  (j) **DONE in §0.428** — **the Slack cuts say nothing**: a web-form lead's name, company or message, a rule's message or context line, and any text `fitSlackBlocks` cuts end mid-text with no mark — only the report's table says "… the rest is in the app" (Low). Recommended: end a cut text with "…".
  (k) **DONE in §0.428** — **an escape is held wherever it lands**: SCAN asks that an escape is there, not that it suits the place — `escapeHtml` inside a `<script>` or `<style>` body, or as an `href` a `javascript:` URL could fill, passes (whether any such place reads a typed value was not read across the server; Low). Recommended: flag an escape inside a script or style body, and an `href` or `src` not built by `appLink` or a named URL helper.
  (l) **closed in §0.428**: no file splices an imported markup constant — **a value imported from another file is not read there** (the third review): SCAN holds a name by its binding in its own file — an imported constant spliced into HTML is NAMED (lead-intake.mjs's HONEYPOT_FIELD), and an imported one holding markup beside a raw value is not known as markup, so a `HEAD + name` with HEAD imported is no piece (whether a real file splices an imported markup constant was not read across the server; Low). Recommended: resolve an import to its module's exported const when that module is under the scan.
  (m) **the guard reads the shapes the server writes, not every shape JavaScript allows** (the fourth and fifth reviews; each reproduced on made-up sources, none in a real file): SCAN does not follow markup through a destructured parameter, a literal's member written by `+=`, an array's element read by index, optional chaining, a spread or `.call` argument, a callback's element parameter (`xs.forEach((x) => …)`), an alias made by `Object.assign`, or a getter or a method of its own rewriting a const object through `this`; nor `concat` or `join` building a tag whose name is a value (a `+` chain and a template are asked). WIRING does not see a mailer writing its argument through `arguments[0]`, a Slack post's blocks pushed to through a spread copy (a shallow one), `emailTemplates` or `slackTemplates` rewritten elsewhere, a sender re-exported by another module or loaded by `createRequire` or a path `resolvePath` does not normalise, a tagged template's own output taken as held html, a `__proto__` key in a mail's object, or a direct `eval` (Low; the guard is a reading of the code as written — a new shape is a new place to look). Recommended: when a file starts using one of these, extend the guard by that shape with its self-test, as each review did.
  **Decided 15 Dec** for (m) (Jeff: "A"; batch-plan ANSWERS-2.md Q116): close it as accepted, under the one standing rule for the coding guide: when code starts using a pattern a scan can't read, extend the scan then. No code changes. (k) and (l) above were not part of it and stay open.
- **Left by §0.328** (3 Dec; its map and its review; read in code; Jeff, 3 Dec: file them, the digest fixed): (a) **Home's "Worth your attention → See all" opens a board without the deals Home listed**: Home counts every pipeline since §0.328, the button only switches to the Pipeline tab, and the board shows the pipeline picked — a stalled deal in another pipeline is on Home and not on the board, neither screen saying why (Low; the cards each open their deal). Sales Manager's "Pipeline" / "Their pipeline" buttons (SalesManagerTab.jsx:1391, :1636) likewise, older. Recommended: the press names the pipeline it opens, or opens the board on every pipeline — Jeff's call.
  **Decided 15 Dec** for (a) (Jeff: "A"; batch-plan ANSWERS-2.md Q41): name the pipeline and say what is elsewhere. The buttons open the current pipeline and name it, and Home adds a line such as "2 of these are in another pipeline"; no new board view over every pipeline.
  (b) **a question for Jeff — Reports cannot be cut to one pipeline**: before §0.328 the Filter pick narrowed every Reports figure, unnamed — the only way to read one pipeline's funnel or win rate; the report builder has no Pipeline dimension or filter (reportQuery.js OPP_DIMS, the `where` allowlist; the prompt readers). Recommended: a Pipeline dimension and filter over `pipelineReader` (Low; UKG has three).
  **Decided 15 Dec** for (b) (Jeff: "A"; batch-plan ANSWERS-2.md Q111): yes, build the Pipeline dimension and filter in Reports, after prod ship 4 with the other optional features, in the plan's order. Waits on: the batch plan's step 115 (Feature: report schedules, prompt gaps and a Pipeline dimension).
  (c) **which deals are a rep's, four ways**: Home `!o.salesRep || o.salesRep === currentUser` (an unassigned deal counts as every rep's, now from every pipeline), Reports `(o.salesRep || o.assignedTo) === rep`, Sales Manager `o.salesRep === rep.name || o.assignedTo === rep.name` (one deal can count for two reps), the digest `o.ownerId === rep.id`; Home's quota card sums the quarter itself (HomeTab.jsx:411-422) where Sales Manager and the digest read `quarterAttainment`; its bar caps the percent at 100. Recommended: one rule, by owner id, then Home on `quarterAttainment` (Medium) — **IN PROGRESS** (§1 item 8; B1, the rule and THE GUARD, built 13 Dec, §0.349).
  (d) ~~**the digest's attainment is quarter to date against the whole quarter**: early in a quarter every rep with a plan reads near 0% — 25 health points off, "N reps need attention" up, "⚠️ Team quota attainment averaging X%" on the first Mondays; Sales Manager uses the same thresholds. The column names the quarter since §0.328. Recommended: pace it against the quarter gone (`period.daysLeft`), or say "to date" in the insight — Jeff's call (Low). The digest also decides open and won by the literal 'Closed Won' / 'Closed Lost' (digest.mjs, pipeline-alerts.mjs), and reads `profile.managedReps` and `profile.alertTime`, which nothing writes (older, §0.159).~~ **DONE in §0.370** (Pace beside Attainment, the score and the insight judged by it; guide §18b184). Its last part, the literal close stages, stays filed: "Left by §0.370" (e).
  **Decided 15 Dec** (Jeff: "Can we show both tracks? Actual and Pace?"; batch-plan ANSWERS-2.md Q7): both tracks, Jeff's own answer, not either option offered. Wherever a rep's quarter attainment shows (the Monday team digest and Sales Manager), Actual (the wins so far against the whole quarter's quota, today's `quarterAttainment`) and Pace (the wins against the share of the quarter gone, by one pace rule shared by the digest and Sales Manager) show side by side, and the "needs attention" warning and Sales Manager's health score are judged by Pace. That build reading is Claude's, for Jeff to correct before plan step 32 is built.
  **Decided 15 Dec** for (d)'s `profile.alertTime` (Jeff: "A"; batch-plan ANSWERS-2.md Q40): pipeline alerts follow the digest time. The unused alert-time read is removed, and the notification settings say that pipeline alerts arrive at your digest time; nothing changes for anyone today.
  (g) ~~**Sales Manager's words**: the team bar prints "Commit to date {commit} of {quota} · {pct}%" where the percent is closed over quota (SalesManagerTab.jsx:1256, :1312); Coaching's red flags say "in this period" over all-time deals (:1414-1435); Today → Stuck Deals is not narrowed to `visibleReps` (:1560) (Low).~~ **DONE**: the team bar and Coaching's words in §0.370; Stuck Deals in §0.351 and §0.352.
  (h) **DONE in §0.448**: **dead code and house rules seen**: `getKpiColor` is called by nothing (Settings → KPI thresholds' Attainment colours nothing); QuotaRepCard.jsx is never drawn (the Viewing bar, ViewingBar.jsx, was kept for its rebuild — deleted in §0.368, drawn nowhere and imported by nothing; its rebuild still filed: §1 item 8, "Left by §0.349" (t), rep-deals Q5 A), and App's `totalRevenue` / `avgRevenue` (the board's pipeline only) are read by nothing; all Low.
- ~~**Reports' "Quota pacing" has no pace** (Left by §0.328 (e), 3 Dec; since §0.362 it counts the sellers' wins over the sellers' plans, in scope and by role): it reads a share of the year's quota, not whether that share is on pace for the day. Waits on: the one pace rule (the Sales Manager and digest health score, §4.2), built with it in the figures follow-ups batch. Low.~~ **DONE in §0.370** (its line says the year's pace: the finished quarters whole, this one by its days).
- **Left by §0.318** (1 Dec; its review; read in code): (b) a customer linked between a restore's read of this org's customers and its insert is skipped by the index, counted "already here" (the review: refuted 2/2 as a silent drop — it is said, as every unique conflict of a restore is; an Admin-only race) (Low); (c) **DONE in §0.444**: dispatch-customer.itest still seeds D_RES and its quote, unused since I1 was rewritten (nit).
- **DONE in §0.444**: **A rep's Dispatch screen may find a deal's account where the server finds
  two** (§0.214's second review; read in code and run on made-up rows): for
  a deal with no account id, the won deal's placeholder reads the screen's
  accounts — for a Sales Rep (where the org opens Dispatch to reps) their own
  and unowned ones — and quote -> job every account of the org. A twin of the
  deal's name owned by another rep is then one account on the screen and two
  on the server. The placeholder takes the customer linked to the visible
  twin, else the one of the deal's name linked to no account, else its Save
  makes a customer linked to the visible twin; quote -> job takes the one
  customer of the deal's name, whichever account it is linked to, and
  refuses when none has the name or two do. So one can refuse where the
  other saves, and with a customer of the name linked to the hidden twin the
  two take different customers. Recommended: resolve a placeholder's customer on the server
  (send the deal, not an account found by name), as quote -> job does.
- **DONE in §0.444**: **A New Job retry with a changed address leaves the first location** (§0.214's
  second review; read in code): a Save refused after it made the customer's
  location, retried with another address, makes a second location (no longer
  a second default) — the first stays on the customer. Recommended: update
  the made location in place on such a retry.
- **Two live accounts of one name with no parent still read alike** (§0.214's
  docs check; read in code): `parentNote` is '' for an account with no
  parent (accountParent.js), so a customer's Linked CRM account option is the
  bare name (only one another customer holds adds "— in Dispatch as …"), the
  header search's row adds only the owner and the open-deal count, and New
  Job's "CRM accounts — not yet in Dispatch" rows only city and state — yet
  New Job's refusal says "each row names its parent"
  (dispatchCustomer.js `typedCustomerRefusal`). The census's demo org with 3
  live account names held by two or more accounts was not read for parents.
  Recommended: a second distinguishing word (city, owner or number) wherever
  no parent is set, and refusal words that match the rows.
  The same where the parent is outside a Sales Rep's list (§0.214's tenth
  review, run on made-up rows): `parentNote` needs the parent in the
  screen's list, so a rep's twins under another rep's Shell read alike too.
- **DONE in §0.444**: **Left by §0.319** (1 Dec; its two reviews; read in code): (a) two edits of one job at once — one naming its customer, one its deal — can each pass the check against the job as read and together store a pair the rule refuses (officeWrite's WHERE holds the seen status, time and crew, not the deal or the customer); no screen sends either key on an edit (Low); (b) a hold that appears between a Save's own ask and its job POST (a second customer linked or made for the deal in that instant) lets the Save make its customer before the server refuses the job, 409 in its words — that answer becomes the field's hold; the customer made stays (Low).
- **DONE in §0.444**: **A deal's account text can differ from its account's name, and rule 2
  then misses the account's own customer** (§0.214's eighth and tenth
  reviews, read in code and run on made-up rows): the bulk deal create
  stored `account` as sent until §0.216 (`ef075eb`), which gives a row
  naming an account id that account's own name (`bulkDealLinks`), as the
  single create and the edit do (`accountLink`); a deal stored before then
  keeps its text. For a
  deal on an account id, rule 2 reads the deal's text alone (so a rep's
  screen, which may lack another rep's account, and quote -> job agree), so a
  customer linked to no account and of the ACCOUNT's own name is not found:
  the placeholder and quote -> job make a second customer, which New Job's
  list counts as standing for that account beside the first. A deal still on
  a merged-away account id reads the merged-away text the same way.
  Recommended: resolve a placeholder's customer on the server (the item
  above).
- **DONE in §0.444**: **quote -> job says "linked to no account" for a deal on a merged-away
  account whose merge chain leads nowhere** (§0.214's tenth review): the
  words fit a deleted account; for a broken chain they should say the
  account was merged and its survivor is gone.
- **DONE in §0.445**: **Technician mode loads four lists TechnicianView never shows.**
  §0.172 (c).
- **DONE in §0.446**: **DispatchTab's job-template note** calls `equipmentIds` FK ids; they are
  kinds. §0.172 (b).
- **The accounts on-create duplicate probe has no caller.** §0.172 (d).
- **A user's Google calendar refresh token is refused** (`invalid_grant`) in
  the dev log. §0.173 (c). **11 Oct: likely closed by the cause's fix.** The
  consent screen had been in Testing, where Google ends a token after 7
  days. It is published now, and every connection was reconnected after the
  publish (§2.1). Remove this item if no `invalid_grant` shows in a later
  log; the "reads like an empty calendar" gap below stands either way.
  - Read 10 Oct (SELECT only): the three saved connections are all Jeff's
    (13 Aug, 15 Sep, 10 Oct, one per org). The refused one is one of the
    two older ones, or one since disconnected.
  - A refused connection, or one the other site cannot decrypt (§2.1),
    reads exactly like an empty calendar: calendar-events answers
    "connected" with no events, and Home says "Calendar connected — no
    meetings today".
  - Recommended: the server says "reconnect needed" for each refused
    connection, shown on Home, in the profile's Calendar tab and on Tasks →
    Calendar.
  - Filed here under Dispatch by its origin; it is the calendar's.
- **DONE already** (read again for §0.445): **Dispatch load errors show only the status code,** not the server's
  message. As recorded.
- **DONE in §0.444**: **CrewBuilderView's `unscheduledJobs` / `scheduledJobs`** are computed and
  never read. §0.118, as recorded.
- **DONE in §0.446**: **Deletes leave Dispatch's links dangling** (§0.201's map, 14 Oct; read in
  code). A technician delete (API only — no screen offers it) leaves its
  jobs' crews, vehicles, units, customers' preferred technician and time
  off naming it — its scheduled jobs then vanish from the day board; a
  vehicle or unit delete clears nothing; a plan delete refuses only while a
  customer holds it, not a job or a plan visit; a job delete leaves units
  checked out to it (no screen checks a unit in). Since §0.201 a link held
  is never asked again (E3), so such strays stay until changed.
  Recommended: refuse a technician delete while jobs or blocks name them,
  and count jobs and visits in the plan delete's refusal. Jeff decides.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q99): yes, refuse both — a technician delete is refused while jobs or time off name them, and a plan delete while a customer, a job or a plan visit holds it, each in words naming what still holds it. The vehicle, unit and job deletes were not asked. Waits on: the batch plan's step 104 (Dispatch service plans, technicians and licence levels).
- **The app's own job writes store co-tech and reserved-unit lists as jsonb
  strings** (guide §18b62.4 unapplied; dispatch-jobs POST and PUT; the
  restore stores lists since §0.201). Every reader parses both.
- **DONE in §0.340 and §0.436**: **Backups carry no Dispatch** (§0.201's map): the export writes no
  Dispatch section; the restore takes technicians, vehicles, equipment,
  customers, locations, jobs, line items and history from a hand-built
  file, never plans, plan visits or time off — so a restored job's or
  customer's plan is cleared wherever this org lacks it. Whether backups
  carry Dispatch is its own item.
- **DONE in §0.446**: **A customer's plan that names no plan still counts as covered for
  renewals** (`renewalState`, planVisits.js): its renewal alert runs on the
  default lead.
- **DONE in §0.419** (the save refuses one over it in words): **A plan's visit template id is varchar(50)** (§0.223's map, R2): a list
  entry whose id runs over 50 characters is a 500 on save; screen ids are
  18. Low.
- **DONE in §0.410**: **A deleted job template or type leaves plans naming it** (§0.223's map,
  R4; held under Q3): the Dispatch tab then says "This plan has no visit
  template" for a deleted one (DispatchTab.jsx:5690). With 4b-4's delete
  guards. Low.
- **DONE in §0.446**: **The plans DELETE counts only customers** (§0.223's map, R5): jobs
  (`servicePlanId`) and plan visits (`plan_id`) hold a plan too, so a
  delete can orphan them. Low.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q99): the plan delete's refusal counts jobs and plan visits too, and names what still holds the plan. Waits on: the batch plan's step 104.
- **Nothing reads a plan's covered job types or discount** (§0.223's map,
  R7): the plan form's "Anything else bills at the discount below" is not
  kept by any billing. Jeff's call whether to build it.
  **Decided 15 Dec** (Jeff: "B"; batch-plan ANSWERS-2.md Q98 — not the recommended "Say it isn't applied yet, build later"): build plan billing now — when the job's invoice is made, a covered job type bills at no charge and other work gets the plan's discount. The build reading in ANSWERS-2.md (a batch of its own at the batch plan's step 104, not ahead of the fixes before it; until it ships the form still promises what the app does not do; its open points, such as parts and extra items, a job from a quote and a lapsed plan, are listed there) is Claude's, for Jeff to correct before the build.
- **DONE in §0.445** (new writes; old rows stay as they are, §2.4): **Dispatch's other jsonb lists are still written as JSON text** (§0.223,
  JD2's class): a job's co-technicians and reserved units, a customer's
  lists (dispatch-jobs.mjs, dispatch-customers.mjs) — read back as lists
  through drizzle; guide §18b62 rule 4 says store the list. Low.
- **Smaller, from §0.201's map:** ~~the crew builder prints a technician's
  vehicle id, not its name~~ (**done in §0.443**); the technician↔vehicle pairing (**done in §0.446**) is kept twice
  (`dispatch_vehicles.assigned_tech_id` and
  `dispatch_technicians.assigned_vehicle_id`), nothing keeping them in
  step; the restore stores Tier-1 rows' `ownerId` and a merged record's
  `mergedIntoId` as the file has them (decide with the restore's other
  questions). **DONE in §0.435** (both cleared where they name nothing of this org).
  **Decided 15 Dec** for the restore's `ownerId` and `mergedIntoId` (Jeff: "A"; batch-plan ANSWERS-2.md Q83): keep each only where it names a member or record of this org, else clear it and say how many were cleared, as other restored links are. Waits on: the batch plan's step 88 (Restore: a deal's values, links and ids).
- **DONE in §0.445** (the working-hours draft since §0.325): **Older, seen by §0.201's third re-check** (read in code): the Dispatch
  sub-tab buttons leave the Technicians form with no unsaved-changes
  prompt, and a save's answer is lost if the user leaves mid-save; a
  working-hours save from the week view, landing after a technician was
  opened in Technicians, leaves that draft stale — its next save sends the
  old week. Also (the Dispatch reader, 4 Nov; not re-read): Jobs has no
  unsaved-changes guard at all — a list pick or a sub-tab switch drops an
  unsaved job edit.
- **DONE in §0.445**: **Work Schedules' time-off Delete has no confirm** (the Dispatch reader,
  4 Nov; re-read): "Delete" in Mark unavailable / Edit time off
  (DispatchTab.jsx:5164) sends it at once (`deleteBlock` :6309). Still
  so after §0.246 (11 Nov), whose Delete says a refusal in the server's
  words and keeps the dialog open; beside Export's (§4.3) and Vehicles
  and equipment's (below) deletes with no confirm.
- **DONE already** (read again for §0.445): **The technician's field view defines a component inside a component**
  (4 Nov; re-read): `Section` (DispatchTab.jsx:5367) inside
  `TechnicianView` (:5351) draws each `TechJobCard`; any re-render — a
  job's busy flag set mid-save (:6261) — remounts every card, so typed
  notes, an open card and the card's own error are lost (read from code,
  not seen). Module scope, as the house rule says.
- **A job made from a taxed quote shows its value with the tax once invoiced** (§0.241, 10 Nov; by design, noted): a new invoice takes its quote's rate (R7), and the job's `invoice_amount` mirrors the invoice's total (`mirrorForJob`, src/utils/invoices.js:251), so the Dispatch board's value for such a job includes the tax while the quote's and the deal's figures stay pre-tax. Noted so the two are not read as a mismatch; no change recommended.
- **DONE in §0.445**: **Duplicate ids in the old Dispatch lists** (§0.243's build, 10 Nov; read in code; as before §0.243): two old entries with one id — or both with none, `imp_undefined` — plan two rows of one id (src/utils/legacyDispatchImport.js:23, :39); the second POST replaces the first, and the count says 2 where 1 is made. How the old entries' ids were made: not read (no screen in src writes the old lists now — a grep, 10 Nov). Low. **Answered in §0.291 (BUILT 23 Nov)**: the second is not sent and is said; left: with the first already in the tables, nothing is said of the second (§4.8).
- **Struck in §0.446** (the page is an Admin's alone): **A Technician's filtered read over-counts the import card** (§0.243's build, 10 Nov; read in code): a Technician's read of the vehicles is filtered to their own and those on their jobs (dispatch-vehicles.mjs:63-70), so for one the card would count rows another holds as missing; their POSTs are refused by the dispatch gate, said since §0.243 in its words. Whether a Technician reaches this panel: not read. Low.
- **DONE in §0.443**: **A technicians read that failed shows assigned technicians as none** (§0.243's re-check, 10 Nov; read in code): with the technicians read apart since §0.243, a failed read leaves their names unknown, and the vehicle and equipment tables show "—" for an assigned technician (DispatchVehiclesDetail.jsx:507, :563) — which reads as unassigned — and the vehicle form's picker "— Unassigned —" (:112); a save keeps the stored id, which the draft holds. The page's banner says why. Low.
- **DONE in §0.446**: **Vehicles and equipment Delete with no confirm** (the refusal sweep's OUT, §0.245, 11 Nov; from the design's map, not re-read): Settings → Vehicles & equipment's Delete (DispatchVehiclesDetail.jsx:134, :192) deletes at once — as Export's (§4.3). Recommended: App's confirm. Low.
- **DONE in §0.444**: **`jobsDuringBlock` may include completed jobs in the unassign list** (the refusal sweep's OUT, §0.245, 11 Nov; not read): the design names it as a possibility only — whether a completed job can be in the list time off unassigns was not read. Read it with the sweep's Part 6 (`saveBlock`'s unassign failures). Low. **§0.246 (11 Nov — Part 6's build; read in code):** still not read; the build found the list is built from `jobsWithBridge`, so a won-deal placeholder job may be in it too — its unassign PUT refused, and since §0.246 that refusal named on Dispatch's banner by the job's title. Not verified in a browser.
- **DONE in §0.445**: **Time off has no one-save-at-a-time lock** (§0.246, 11 Nov — Part 6's build; read in code): leaving Work Schedules and coming back while a time-off save is out remounts the dialog not busy, so a second save can start while the first's unassigns are still going out; since §0.246 the second's words on the banner are added after the first's, never written over. A lock would need new words a member sees — Jeff's call. Low.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q97): yes — a second time-off save cannot start until the first has finished, and the window says a save is in progress. Waits on: the batch plan's step 103 (Dispatch forms, guards and the Technician view).
- **DONE already** (read again for §0.445): **`recordVisit` treats a 200 with no `visit` as a refusal** (the refusal sweep's OUT, §0.245, 11 Nov; the design's read): it says "(HTTP 200)" (DispatchTab.jsx:5612-5614); the sweep's Part 11 replaces the words; whether such an answer can happen was not read. Low.
- **DONE in §0.446**: **Property types: the last type's title, and an orphan type added back** (§0.247, 12 Nov — review fix 3's verifier; read in code; older or harmless): with one type left, its disabled × still reads "In use by customers — reassign them first" whatever its use; a type customer records use but the list does not hold, added back by "Add it back", is removable while in use ("3 in use" beside an active Remove) — removing it only undoes the draft's Add, but the comment saying a draft-only type is on no customer record is wrong for it; `DEFAULT_PROPERTY_TYPES` count as stored when nothing is saved (the cautious choice, as customer records carry those ids). Recommended: the last row's title says it is the last; the orphan's row keeps its usage words. Low.
- **DONE in §0.446**: **Crews' "+ Add member" stays pressable while the technicians are unread** (§0.247, 12 Nov — the review, refuted as a defect: the reason is said beside it; read in code): the picker is hidden under `showAddMember && !techsError`, so a press shows nothing while the Members card says "The technicians could not be read — <why>". Recommended: the button disabled with a title while `techsError` stands. Low.
- **DONE in §0.446**: **Service plans keeps its last list beside a failed Refresh** (§0.248, 12 Nov — the pane check; read in code; older): `load` sets its error and leaves `plans` and `customers` as they were, so a Refresh that fails draws the last read's rows under "Service plans did not load — …" (a first load that fails draws none; "No service plans yet." waits on the error since §0.248). The rows can still be opened and saved by id. Low.

### 4.5 Notifications, email and digests

- **Left by §0.311** (26 Nov; its map and review; read in code): **(c) DONE in §0.424**; (a) Netlify's retry of the alert job's 500 sends again what its ledger row did not record (logAlert keeps its own catch, uncounted) — a deal signal whole: the rep's email and text, the Slack post, the org's rules (a second task, a field written again) and the manager's copy; a renewal email or Slack post; an overdue task's rules — and, by Jeff's rule 6, whatever the retry's own ledger read cannot find; a read that fails every hour (a column the database lacks) makes every hour a 500, retried twice (Low) — **since §0.348** no one retries the alert job's 500 (a background run); its retry is the next pass, 15 minutes on, sending only what the ledger has not recorded, and a ledger row that fails to write is counted and said (`unrecorded`, a 500); (c) the renewal ledger row is written for a recipient whose preference is off — the alert decided, not sent (older; by design as written; Low).
  **Decided 15 Dec** for (c) (Jeff: "A"; batch-plan ANSWERS-2.md Q65): record nothing when it is off — the job skips a member whose renewal notices are turned off, so if they turn them on, the next run at their alert hour sends the notice. Waits on: the batch plan's step 78 (Texts, digest, alert job and the server's days).
- **Left by §0.310** (26 Nov; its map and review; read in code): **(b), (c) and (d) DONE in §0.424**; (b) a digest whose record cannot be written after its email went goes again on a rerun of that hour — a Netlify retry of a 500 (Low; the write keeps its own catch, guide §18b138 rule 3); (c) the hour a member fires (localHourToUtc) is an exact hour off a whole-hour offset: a half-hour zone fires half an hour late (Kolkata 08:00 at 08:30 — the local time is read as its hour alone), and a zone's skipped hour on a spring-forward day never fires (Chicago 02:00); its comment's "correctly handles DST and half-hour offsets" is not so; and it reads the wall clock, not the run's `now` — the same instant on a scheduled run, but a test that hands in an instant cannot move the offset. The fall-back day's second firing is now held by the record (older; read in code and run in node by the map; Low). (d) the Monday team digest counts each rep's overdue tasks by the run's UTC date, while its record holds the Admin's or Manager's own date — whose day counts there (the rep's or the manager's) is a choice (older but for the record; Low).
  **Decided 15 Dec** for (d) (Jeff: "B"; batch-plan ANSWERS-2.md Q66 — not the recommended manager's day): each rep's own day — the team digest counts each rep's overdue tasks by that rep's own time zone. The build reading in ANSWERS-2.md (the time zone on the rep's profile at the moment the digest is built; a rep with none saved counted by the reader's day; the digest's record and quarter keep the Admin's or Manager's day) is Claude's, for Jeff to correct before the build. Waits on: the batch plan's step 78 (Texts, digest, alert job and the server's days).
- **Left by §0.307** (26 Nov; its map and reviews; read in code; none fixed): (a) **DONE in §0.428** — a rule's picked assignee whose id is no member here falls to the name path (§0.126) — whoever bears the name gets the task (Low); (b) **DONE in §0.428** — the typed-name path resolves by name — since §0.365 over a roster read fresh each request (`orgRoster`, the 30 s cache gone), so a rename in another instance no longer gives the task to the member who had the name; the task keeps the typed spelling (older; Low); (c) **DONE in §0.428** — an automation's merge fields `{{sales_rep}}` and `{{assigned_to}}` print the name the record carries — in its Slack message, emails and task titles (automationEvents.js dealEventData; the Admin picks the field; Low); (d) overdue-task ledger rows are judged "ignored" (recommendation-log.mjs checkResolved's default) and counted in the member's Recommendation report — judge them by completion, or leave them out as the renewal rows are (Low).
  **(d) DONE in §0.422.** **Decided 15 Dec** for (d) (Jeff: "A"; batch-plan ANSWERS-2.md Q64): leave them out — overdue-task reminders are not counted as recommendations in the Recommendation report, as renewal rows are not. Waits on: the batch plan's step 76 (AI calls, lead scoring and the recommendation log).
- **Left by §0.306** (26 Nov; its map and review; read in code): **(c) DONE in §0.424** (tests/job-days.test.mjs JD9 runs it); (a) the hourly signals' weekly dedup is now keyed by the owner's name as it is — a member's rename lets each signal on their deals fire once more inside the week (before, a change of the name the deal carried did; with §0.305 (d) and §4.5's recommendation-log item — an owner id column, additive, Jeff's go; Low); (c) the renewal notices' recipients are pinned in text only — the integration suite seeds no agreements (test gap; Low).
- **Left by §0.305** (26 Nov; its map and review; read in code; none fixed): (b) a blank-To automation on a stage move doubles the deal's own stage email to the owner — as it did by name (Low; the Admin's rule is the switch); (d) the hourly signals' weekly dedup is keyed by the rep's name: after a rename one can fire again inside the week (with §4.5's recommendation-log item; Low).
- **Left by §0.304** (26 Nov; its map and reviews; read in code; none fixed): (b) the recommendation log keys a rep by name: after a rename they lose their rows, and a member who takes the old name reads the deals' signals (recommendation-log.mjs's rep scope; Low to Medium; an owner id column, additive, would fix it); (c) **ANSWERED in §0.437** (`?owner_id=` beside it, the name filter as published) — the public API's `?rep=` matches the deal's stored Sales Rep text (public-api.mjs `eq(opportunities.salesRep, params.rep)`; Low); ~~(d) a single save that lands as an insert — the deal deleted between its read and its write — makes it again with no owner~~ **DONE in §0.419**.
- **Left by §0.303** (26 Nov; its map and reviews; read in code): **(b), (c), (e) and (g) DONE in §0.423** (an import still texts nobody, by design); (b) a Sales Rep's handoff of a task or a deal to a teammate is never texted — mention-sms refuses the caller as not the record's owner any more (403); only an Admin's or a Manager's handoff texts (Low to Medium; nothing records who assigned a record); (c) the stage and win texts are sent from the deal window alone: a drag on the board, the Lost dialog and an import send none, where the emails go from the server for the drag and the Lost dialog (an import sends no stage email either, only the Slack summary) (older; Low); (d) an org with two open stages or fewer gets no momentum alert — none of its stages is short of its last two (by design of the rule; Low); (e) the gate matrix's own-record text requests answer 200 whether or not the own-act skip fires (its fake owner has texts off) — held by the unit pins and the integration suite (Low); (f) **checked in §0.428, nothing to change** (each reads one row once and says a failed read; the alert job hands its settings on) — the other jobs that decide by an org's settings read them their own way: report-deliveries.mjs and score-leads-batch.mjs read the row directly; sendSlackToOrg reads it for every alert (older; Low to Medium); (g) a stage text whose last move has no author id (before §0.239, or by a caller with no member row) is still reported as the caller's after a save that moved nothing (Low).
  **Decided 15 Dec** for (d) (Jeff: "A"; batch-plan ANSWERS-2.md Q67): leave it as is — an org with two open stages or fewer gets no momentum alerts, since with a pipeline that short fast movement means little. No change to build.
  **Decided 15 Dec** for (b) (Jeff: "A"; batch-plan ANSWERS-2.md Q69): yes, text them — the server is changed so that the save handing a task on can trigger one text to the new owner; a rep still cannot text anyone at will. Tasks only: a rep's deal is to name only themselves (rep-deals ANSWERS.md Q13 A). Waits on: the batch plan's step 78 (Texts, digest, alert job and the server's days).
- **DONE in §0.405**: **The phone's Tasks badge counts the whole org's overdue tasks for an
  Admin, and the desktop header's badges never draw** (§0.200's map, read
  in code; Jeff, 13 Oct: "File them"; re-read 14 Dec — Home's plate and
  greeting count the member's own and the open pool since §0.350). The
  phone's bottom-nav Tasks badge counts overdue `visibleTasks` (App.jsx) —
  the role's list, every task of the org for an Admin; under the Viewing
  slice the rep's own, what the Tasks tab shows (§0.354). The desktop
  header's Tasks and mention badges (AppHeader's `overdueTaskCount`,
  `mentionCount`) are never passed by App, so they never draw.
  Recommended: outside a slice, the badge counts the member's own and the
  open pool (`isMineOrOpen`, as Home's plate since §0.350); under a slice
  it stays the rep's (Jeff, B4: "Follow the slice"). **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q44; the batch plan's step 58): the desktop header and the phone both count the member's own overdue tasks plus the unassigned ones (only that rep's while Sales Manager's "Viewing tasks for …" banner is up), and the mention count shows; wire, not remove, the
  desktop badges.
- **DONE in §0.405** (a Technician's tasks: "Left by §0.403-§0.405" (a)): **No screen sets a task reminder** (§0.200's review, read in code; Jeff,
  13 Oct: "File it for later"). The reminder popup fires on a task's
  `reminderDate` and `reminderTime`; the window that set them (TaskModal) is
  gone, and no rail, form, import or job writes them — only a direct API
  write or an older row (none open, SELECT 13 Oct). §0.200's reminder rules
  are proven by tests/task-alerts.test.mjs and a pane check on made-up rows.
  Decide: a reminder field on the task rail, or retire the popup. With it:
  the server's task text fires at the due time (`task-reminders.mjs`), the
  popup at the reminder time; and a Technician's own tasks never pop up (the
  tasks GET returns a Technician none) while the text reaches them.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q47): add a reminder field — the task rail gets a reminder date and time, and the existing popup starts working again; this replaces the 13 Oct "File it for later". Not decided: a Technician's own tasks never popping up. Waits on: the batch plan's step 58 (Bell, badges and the Notifications tab).
- **DONE in §0.405**: **The bell's deal entries go to an Admin or Dispatcher for every deal of
  the org** (stale, closing within 7 days, close date passed; a Manager's
  the org's or their reps') — the class §0.200 closed for tasks; and in a
  switch's own commit, when another of the bell's inputs changes with the
  switch (a profile answer landing then), its deal and coaching entries are
  made from the last org's lists for one render: the badge's count only
  (§0.200's review, read in code; its task entries ask each row's org). A
  task entry does nothing when clicked (only a deal entry switches tabs).
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q45; the batch plan's step 58): each member is alerted about their own deals, by owner; Managers and Admins about every deal their role sees (an Admin still the whole org); Dispatchers about none. Recommended with it: ask each deal and note row
  its org.
- **DONE in §0.405**: **A task popup's dismissal or snooze lives in the page's memory only** — **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q46; the batch plan's step 58): remember dismissals and snoozes across reloads, kept per member and org in the browser; an org switch still forgets them. Today: a
  reload pops everything still due again, and an org switch forgets them
  (§0.200 keeps it so — Jeff: "Forget on a switch" for the reminder's
  snooze and queue). Read 13 Oct.
- **A report delivery's "Open in Accelerep →" opens the front page, not the
  report** (§0.237's map): it names no saved report, and the app has no
  reader for one. Wants a `report` kind (src/utils/appLinks.js) and the
  Reports tab opening a saved report.
- **Three stored `createdBy` columns hold a Clerk id** (§0.240's map): `audit-stream.mjs:72`, `automations.mjs:93`, `webhooks.mjs:190`, and Dispatch's status changes (`dispatch-jobs.mjs` `recordStatusChange(..., userId)` as `changedBy`). No screen shows them today (Automations resolves `triggeredBy` by `recordName`). Recommended: the member's app id where one is stored, before any screen reads them. Low. **Since §0.250 (14 Nov — the batch's map, its house-rules check; read in code; older): the house's maker is two things — one rule wanted.** A member NAME: products, quotes and deals (`createdBy`, from `getCallerName` — a deal's single create from `resolveCaller` since §0.292 — none when it names none), saved reports' and documents' `ownerName` (documents.mjs:348 falls back to 'Unknown'), Dispatch's schedule blocks (dispatch-schedule-blocks.mjs:115). A CLERK id: export schedules (export-schedules.mjs:65), GDPR requests (export-dsr.mjs:97), Dispatch jobs (dispatch-jobs.mjs:383), quote-to-job (quote-to-job.mjs:179), invoices (invoices.mjs:170), API keys (api-keys.mjs:80), and the three above. And a settings list's, from the screen: a quote template's Duplicate stamps `createdBy` / `createdByName` from a mock member (`CURRENT_USER`, "Bea Chen", src/Tabs/settings/quoting/QuoteTemplatesDetail.jsx:22, :1249), saved with the org's `quoteTemplates` (the docs check; §3.2's Quote templates item names the invented defaults, not this stamp) — **a template's maker is the server's, by app id, since §0.442**. A name goes stale on a rename (§4.6); a Clerk id is not the app's identity (CLAUDE.md: `users.id` is app-owned). Recommended: one rule for a stored maker — the member's app id (`usr_…`), its name read live where it is shown (as saved reports since §0.250, by the Clerk id they already hold) — decided once, then a batch per table. Low.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q88): one rule everywhere — store the maker's app id (a new optional column beside each stored name) and show their current name, read live. Done one table per batch, quote templates first (the batch plan's step 98).
- **DONE in §0.405**: **The Notifications tab files "Maintenance agreement expiring (Dispatch)"
  under "Quote alerts".** §0.158.
- ~~**The Slack digest template has no caller.** §0.187 (d).~~ **DONE in §0.428.**
- **The Quotes tab's "Deals with quotes" reads "10 of 9 active opps"** (seen as Karen in §0.359's browser check, 16 Dec; read in code; older): the count holds every deal with a quote, closed ones too (QuotesTab.jsx `oppQuoteSummaries`), over the open deals alone; "Total quoted … across active quotes" beside it adds those closed deals' quotes as well. Recommended: count the open deals with a quote over the open deals, or say the count alone (Low).
- ~~**The Tasks tab's "done this week" counts every completed task and every logged activity, of all time** (seen in B4-B6's rep-path browser check, 14 Dec — Karen's header read "22 done this week" beside "0 tasks completed · 0 activities logged"; read in code): TasksTab.jsx `headerCounts.completed` is `allFeedItems.filter(f => f.source !== 'task-open').length` — no week, no range, no Mine or slice ("Header counts (unfiltered)"), and it adds logs to tasks; the Recent activity counts read the filtered feed. Recommended: count the tasks completed this week (by `completedDate`, the member's days — `dayOf`), under the list's own scope, or say what it counts (Low). Older; not B4-B6's.~~ **DONE already in §0.410.**
- **DONE in §0.405**: **The Tasks tab's mention dot never clears.** `feedLastRead` has no writer.
  §0.174 (d).
- **Imported leads fire no `lead.created` webhook or automation.** If that
  matters, it needs a batched dispatch. As recorded.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q76): no, and say so — the import stays quiet, with no batched dispatch; the import screen and the rule editor say imported leads don't run 'lead created' rules or webhooks. Needed before the batch plan's step 83.
- **DONE in §0.431**: **The `spiff.claimed` webhook is offered and never sent** (webhooks.mjs;
  WebhooksDetail.jsx — the 4b-2 map): spiff-claims.mjs never calls
  dispatchWebhook, as opportunities.mjs does for deals. **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q79): it is sent when a claim is made (the batch plan's step 84). Until then a subscriber gets
  nothing.
- ~~**Coaching notes: a lost answer makes a note twice; a late success closes another dialog** (the refusal sweep's OUT, §0.245, 11 Nov; from the design's map): a note whose answer was lost is re-sent with a new id, so it can be made twice; a late success closes whichever coaching dialog is open by then. The sweep's Part 7 says the network rejects; these two are not in it. Low. **More reachable since §0.246 (11 Nov — Part 7's build; read in code):** an add that landed with an answer that could not be read now says "Its answer could not be read." and keeps the dialog open, so a second Send makes the note again with a new id. Both still so.~~ **DONE**: one note keeps one id since §0.261; the dialog closes only itself since §0.371.
- ~~**The coaching notes' load failure reads "(The server returned 502.)."** (§0.246, 11 Nov — the batch's own; read in code): Home's "Notes from your manager" and Sales Manager's "Recent coaching" say "Coaching notes couldn't be loaded (<why>). Reload the page to try again.", and `readRefusal`'s fallback words end in a full stop, so the brackets close after a full stop — doubled punctuation. Recommended: drop the reason's trailing full stop inside the brackets, as `notFreedWords` does (§0.246's review). Low.~~ **DONE in §0.371** (`notesUnreadWords`).
- ~~**A coaching note's second Delete after a maybe-Delete says "Not deleted — Not found"** (§0.249, 13 Nov — the last pass's verifier (F4); read in code): after a Delete answered with anything that proves nothing ("The coaching note may have been deleted — reload the page to see whether it was: …"), the note stays in the list — useCoachingNotes drops it only on ok; a second × gets coaching-notes.mjs's worded 404 'Not found', which proves the note gone, but `noteNotDeleted` (SalesManagerTab.jsx) reads any worded 4xx as the server's own refusal — "Not deleted — Not found" — and the gone note stays drawn until a reload. The Audit log's Remove treats its worded 404 as gone (`destGone`, "The destination was already removed."). Recommended: the same here — a worded 404 drops the note and says it was already deleted. Low.~~ **DONE in §0.271** (a 404 `code: 'gone'` is an earlier press that landed; found re-reading for §0.371).

- **CLOSED in code 15 Dec by §0.358 — pushed to dev 16 Dec, not shipped; the real post of a TEST rule's webhook on dev still to be made.** **Found 15 Dec, reading for the real-post check; SEEN on the dev site the same day** (below): a rule run on a member's own write is started and not awaited — `dispatchAutomations(...).catch(...)` with no `await` in leads.mjs (lead.created :220, lead.converted :356), lead-intake.mjs :220, opportunities.mjs (opportunity.created :472, a stage move :870) and tasks.mjs :39 (task.completed); each function then answers. Netlify may stop a synchronous function once it has answered, so a rule's actions there (its webhook, email, task, Slack post, field update) may run late, or not at all, with no run recorded. The webhook subscriptions (`dispatchWebhook`, awaited) and the scheduled signals in pipeline-alerts.mjs (awaited) are not affected. **Seen 15 Dec** (accelerep.netlify.app at 8992b24, Accelerep QA, Jeff as Admin; a TEST rule "TEST real TLS webhook" on lead.created firing a webhook to webhook.site; read in the database, SELECT only): the lead was saved 20:10:51 UTC; the rule's run began 20:12:13 (its run id's clock, 82 s later) and was recorded 20:14:31 — 3 min 40 s after the lead — as Error "webhook: not sent — no connection within 4 s"; three more leads, at 20:16:09, 20:31:25 and 20:44:35 — after Jeff corrected the rule's address at 20:14:48 — had no run recorded by 20:45, and the rule posted nothing to webhook.site (the Settings → Webhooks endpoint delivered the 20:44:35 lead at once); the 20:44:35 lead's run, with the corrected address, began 20:46:32 (its run id's clock) and was recorded 20:46:39 as Error "webhook: not sent — no connection within 4 s" — the same failure, not the address; the 20:16:09 and 20:31:25 leads still had none. Who relies on rules today (read 15 Dec, SELECT only): no org but Accelerep QA's TEST rule and one demo org's two stage-move rules (no run in 30 days); UKG holds none; Jeff, 15 Dec: "nobody is relying on them today. this product is not live yet". Read as (inferred from the times — the function log shows no console output): Netlify froze the function once it answered, and the run went on only when a later request woke the same instance, its 4 s send window spent across the freeze. So a rule on these events runs minutes late, fails, or never runs. Prod has it too: the same unawaited calls are on master (leads.mjs since 8b9cc3e, 11 May), so it is not new in prod ship 1. High (seen); recommended: await the run, bounded by a deadline, as pipeline-alerts does — whether before prod ship 1 or after is Jeff's.
  **Decided 15 Dec** (Jeff, 15 Dec, asked "before or after ship", on Claude's recommendation of after: "Yes, record it"): prod ship 1 ships 8992b24 as tested, without this fix — prod has had these calls since May, no org relies on a rule today, and adding code would void 8992b24's green full run; the fix is the first batch after the ship (batch plan step 3a), and must be on prod before any customer goes live.
- **Left by §0.358** (15 Dec; read in code, traced by its reviews, none run in a browser):
  (a) **The real post** — a TEST rule's webhook on the deployed dev site, answered 200 and read on the run, after dev push 1 (what the 15 Dec check could not prove). Jeff at the machine.
  (b) **DONE in §0.430** — **The web form takes a second press as a second lead.** The hosted form is plain HTML with no script and each POST mints a new id, so a visitor who presses Send again while the page waits makes a second lead, and its rules, webhooks and Slack post run again. Older than §0.358; the wait it adds (a rule's actions, 29 s at worst) widens it. Recommended: a random key in the form per page drawn, the lead's id made from it, a repeat thanked and nothing made or fired. Medium; goes with the batch plan's step 83 (web form).
  (c) **The screens adopt an answer by id without asking whether it is older than what they hold** — the board (KanbanView.jsx), the deal window's save and a task's Complete (useTasks.js). The server now answers the row as it stands once the rules ran, which closes most of it; what is left is the moment between that read and the answer landing. Recommended: keep the held row when its `updatedAt` is the later. Low.
  (d) **What the browser does only after a save's answer waits for the rules too** — a deal's create audit row, its "assigned" text and the converted lead's own save (useOpportunities.js), a task's completion notes (TaskRail.jsx): a tab closed or reloaded meanwhile loses them. Older; the wait is longer now. Recommended: move each into the server's own write. Medium.
  (e) **A deal changed by a rule on a task's or a lead's event, or by the hourly job, is not on the screen until a reload**, and the deal window sends its whole form, so its next save can write the rule's value away (a deal's own events are closed: the answer carries the rule's change). Recommended: the deal window sends only what changed, as Dispatch's does. Medium.
- **CLOSED in code 15 Dec by §0.358 — pushed to dev 16 Dec, not shipped.** **An outbound address with a space inside it is taken** (found 15 Dec in the real-post check; read in code and seen): `checkDestination` (src/utils/outboundUrl.js) trims only the ends, and `new URL` turns a space inside into `%20`, so a paste that carries more than the address passes — on the dev site a rule's webhook was saved as `https://webhook.site/<token> Copy to clipboard` (webhook.site's copy label pasted with it), every post going to an address no one listens at. All three senders take it: the audit stream and Settings → Webhooks store the encoded address (`checked.value`, _auditPayload.mjs, webhookSubs.js), a rule's webhook the text as typed (automationEvents.js `webhookUrlsRefused` stores no `value`), the sender encoding it at each send. Recommended: an address with a space or other whitespace inside it is refused in words at the save, on the screen and the server ("The URL has a space in it — paste only the address."), a held one never asked; and a rule stores the checked address as the other two do. Low.
  **Decided 15 Dec** (Jeff, 15 Dec, asked "before or after ship", on Claude's recommendation of after: "Yes, record it"): built with the rules fix, the first batch after prod ship 1 (batch plan step 3a).
### 4.6 Security, roles and audit (all within one org unless stated)

- **The sign-in code is not sent until Resend is pressed** (Jeff, 23 Dec: "add a note to check the 2 step verification. I am having to hit the resend the code button every time now to get an access code. It never sends it on login now"; seen by Jeff on accelerep.netlify.app — Clerk's development instance — in Brave, at `#/factor-two`, "Check your phone": the page says a code was sent, and none comes before Resend). Every sign-in is slowed, and a customer would read it as broken. **The cause is not known.** Read in code: the app sends no code itself — App.jsx draws Clerk's own form (`<SignIn routing="hash" />`, @clerk/clerk-react 5.61.9 here), which asks for the code and draws Resend; nothing under src/ names the second factor, and dev has had no push since 21 Dec. To check, at the next browser check with Jeff at the screen (the codes and passwords are theirs): (1) with the network log open, whether the form asks Clerk for a code when the page opens, before Resend, and what Clerk answers; (2) Clerk's own record of texts for that sign-in; (3) whether it is the same in Chrome, on localhost, on salespipelinetracker.com (the production instance) and with Karen's authenticator, where no text is sent; (4) whether App.jsx draws the form twice as it loads, which could lose the first ask; (5) Clerk's notes for a known fault in its version. Do it before the next prod ship. High: it is the front door.

- **Left by §0.293** (23 Nov; read in code):
  (a) **the site's `ANTHROPIC_API_KEY` is read by nothing** once §0.293 is on prod (**SHIPPED 2 Dec, the forty-eighth ship: owed now**): Jeff removes it from both Netlify sites and retires the key in Anthropic's Console after that ship, never before (prod's code reads it until then) (Jeff's);
  (b) **real UKG's AI stops at the prod ship** (**SHIPPED 2 Dec, the forty-eighth ship: stopped now**) until an Admin adds its key (Settings → Features & AI); Accelerep QA's stops at the push to dev, and `org_3B8LhD…`'s where the site it is used on gets this (Jeff's);
  (c) **DONE in §0.430** — users.mjs `flatten` hides only `@placeholder.local`: a member with no address in Clerk reads as `<id>@no-email.invalid` on the members' screens, and a mail to members that asks only for an address can go to either placeholder (digest.mjs and pipeline-alerts.mjs ask `reachable` since §0.306; the other senders not read) — read each sender, then one rule, `isPlaceholderEmail` (Low; pre-existing);
  (d) no screen calls quote-email.mjs (the API only), and the profile page cannot edit an email (it is Clerk's), so the refusal's "must be added" is done in Clerk and by an Admin's sync — where a screen first calls it, its words should say so (Low);
  (e) a rep's "Explain this deal" is offered with no key installed and answers the words; hiding it would need the settings a stale window holds to be right (by design, Low).
- **Left by §0.384** (20 Dec; its build and its review; read in code; none fixed): (a) **a reassignment between the read and the write** — the answer is cut by each account's owner as the move's tree read it and each deal's as its lift returned it; an account given to the caller between the tree read and the write is left out of her answer until her next read (Low); (b) **the deal rule reads the settings row** (`dealReadContext`, for the unassigned-deals switch) on every move that re-tiers or makes a site, for an Admin too, where the answer needs no cut (one read; Low).
- **Left by §0.298** (24 Nov; its map and reviews; read in code or run on the real handler with the database faked; pre-existing; none fixed):
  (a) settings.mjs's GET answers the web form's token (webToLead.token) to every role; backup.mjs calls it a credential, and it is made to stand in a public page — **a question for Jeff** with §0.288 (a) and (b) (Low);
  **Decided 15 Dec** for (a) (Jeff: "A"; batch-plan ANSWERS-2.md Q36): Admins only. Every other role gets the form's settings without the token, the way the Slack webhook address is already hidden from non-Admins; no screen they use reads it.
  (b) **DONE in §0.430** — email-inbound.mjs's GET answers the org's email-logging address to every role, a technician's too (Low);
  ~~(d) accounts.mjs's single PUT, where it moves an account, answers the account and site of every deal it lifted, and the new tier of every account below it that the move re-tiered, whoever owns them (Low)~~ **DONE in §0.384** (`moveSeenBy`: the accounts by `crmReadScope`, the deals by `dealVisibleTo`; the writes unchanged — guide §18b198);
  ~~(f) lead-requests.mjs's POST tells a lead a rep's list withholds apart from none (409 "already assigned" / 404); its GET answers a Dispatcher, who reads the whole CRM, none but their own (Low)~~ **DONE in §0.373**;
  (g) **DONE in §0.419**: recommendation-log.mjs's GET with a `days` that is no number is a 500: the date it makes is invalid and drizzle throws as it builds the statement, before anything reaches the database (a hand-made address; Low);
  (h) **DONE in §0.393:** a documents answer carries `storageKey`, which no screen needs to draw a list (a URL is asked for by id and signed; Low);
  (i) ~~a Dispatcher reads every SPIFF claim on a deal the org still has, as they read every deal (guide §18b45; one with no deal, or whose deal was deleted, only where it names them) — the house rule as written; say if pay should be less (Low)~~ **DONE in §0.367** (as decided below: `claimReadOf` — an Admin and a Manager every claim, a Sales Rep her own by id, every other role none, no statement run);
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q4): narrow it — SPIFF claims are read by Admins, Managers and the claim's own rep only; Dispatchers and Read-only members see none, and a rep no longer sees a teammate's claim on a deal they can read (a claim no longer follows its deal for reading). Built in SPIFF claims endpoint hardening (the batch plan's step 22) — built 17 Dec, §0.367, pushed to dev 19 Dec.
  (j) **DONE in §0.440** (every statement reached but two, each named with why in tests/gates/rows.mjs) — 204 statements in 47 files (220 since §0.299, 222 since §0.310, 221 since §0.314 — quote-email.mjs's contacts read reached; 204 in 47 since §0.365 — `_bulk.mjs`'s one and two of lead-requests.mjs's reached, from 207 in 48 at a071055, read from tests/gates/rows.mjs UNREACHED) are reached by no request of the gate matrix (merge.mjs 64; each file's count in tests/gates/rows.mjs, UNREACHED): the reads, updates and deletes among them are held by the static scan of their own where or join, or named there, not by their SQL; the inserts and the raw executes by neither half of row-matrix (Low).
- **Left by §0.315** (1 Dec; its two reviews; read in code; (a), (b), (c), (e) and (f) **DONE in §0.371** — the answered calls taken, a quarter held to the quota years, no field named where neither figure is, one sender `sendForecastCall`, the dead file deleted; (d) stays): (a) after a call lands the tab takes its own figure onto the rep, not the row the server answers (`{ user }`, the calls as stored) — another Manager's call made since shows only after a reload, and the ledger's team totals and its export read the tab's copy until then (older — the tab never read the calls back; `saveUser` returns true and never reads a landed body, pinned so by the refusal sweep) (Low); (b) a call's quarter is any `\d{4}-Q[1-4]` — `?quotas=true` holds its year to this one ±2 (`quotaYearAllowed`), the call has no window, so a script of an Admin's or a Manager's could store quarters no ledger shows (their own org only) (Low); (c) the 400 for a request naming no figure says `field: 'commit'` — no screen sends it (nit); (d) a tab from before §0.205 sent the rep's whole row with its calls — it is not the 2-key body the 409 catches, so it answers 200 and its call is kept out by `keepQuotaPlans`, unsaid (a tab six weeks old; nit); (e) `saveUser` (SalesManagerTab.jsx) keeps its general name and `(user, label, who)` while it now sends only to `?forecast=true` — its one caller is `saveForecastCall`; renaming it moves six pins (nit); (f) src/components/QuotaRepCard.jsx is imported nowhere — dead code with an `updateRepField` prop of its own (older; nit).
- **Left by §0.314** (30 Nov; its map and review; read in code; none fixed): (a) a contact marked Do Not Contact (`contacts.doNotContact` — stored by contacts.mjs, carried by a merge, checked by no send) still gets a quote sent with no billing email when they are the deal's primary contact (older — the name match before §0.314 never checked it either) — **answered, by design: the send goes (Jeff, 30 Nov: "yes, send a quote to a do not contact"); nothing to build**; (b) **DONE in §0.442 (one that reaches no one is refused where it is named)**: the billing contact itself (`quote.billingContact`, "Name <email>" or an address) is free text from the quote, mailed as written, never checked against the org's contacts, nor through `emailOrNull` (a placeholder address is mailed, where the fallback recipient's must reach someone); no screen edits it (QuotesTab only shows and copies it), so the 422's "add a billing contact email" is done through the quotes API, as the send itself is (§0.293 (d)) (older; by design as written; Low).
- **Left by §0.292's map and reviews** (23 Nov; read in code by two skeptics each unless said; pre-existing unless said):
  (b) **DONE in §0.421**: dispatch-automations.mjs dispatchAutomations: a failed read of the rules is logged and answered as none; every pipeline-alerts signal that runs rules writes its ledger row first, so that rule is lost for 7 days, score drop's for good — in the overdue scan the rule is the only output (Low);
  (d) **DONE in §0.344** — send-slack.mjs sendSlackToOrg answers a failed settings read as false, the same as "not configured" — an automation's run records "Slack is not connected" (Low);
  (f) **DONE in §0.421**: the on-create duplicate check (ContactRail, duplicates.mjs): the probe is a 500 when the caller cannot be read, and the rail reads that as no duplicates, by design never blocking a create (introduced: before, the unassigned ones were still found) (Low);
  (g) **DONE in §0.421**: train-lead-model.mjs: a lead update failing after the model was stored answers 500 — no audit row, and the new revision token never reaches the screen, whose next save is refused as stale; the panel says it may have been trained. In the nightly run that org's stored model and rescored leads are left out of modelsTrained and leadsUpdated (it is counted in orgsFailed) (Low);
  (h) **DONE in §0.421**: email-inbound.mjs's GET loses the org's address too when the caller cannot be read (introduced; Low);
  (i) **DONE in §0.421**: score-leads-batch.mjs: a model write that FAILS (rejected, not one that lands on nothing) is caught with the training — 'training-failed', the run 200, the heartbeat ok — and the model may have landed, its token lost (Low);
  (j) **DONE in §0.421**: integration-requests.mjs requesterOf: a failed roster read stores the request, and mails it, with no requester name (a stored label; the Clerk id is kept) (Low);
  (k) **DONE in §0.421**: two test gaps: no test reads modelsTrained in the nightly answer, or the caller cache's 500-entry bound (Low);
  (l) **DONE in §0.421**: (clerk-mfa-status in §0.417) the external reads of the same shape, read once, not verified: email-inbound's fetch of a received email (a 200: a rep's BCC is lost, mail from a contact logged without its body), user-role.mjs (Clerk unreachable answers 404 "User not found."), clerk-mfa-status.mjs (unread members left out of its counts), calendar-events.mjs (a provider that failed reads as no events), users-sync.mjs, users.mjs's pending invitations, auth.mjs (a throw of the token check, an unreachable key service not traced, a 401 with the raw message; its role read is already a 503), public-api.mjs's key lookup outside its try (Low; read each before acting).
- **Found by §0.288's requests and reviews** (23 Nov; each run on the real handler with the database faked, unless said; (a) to (h) pre-existing, none fixed):
  (a) **DONE in §0.393 (Technicians): a document's links name records the viewer's lists withhold** (documents.mjs withLinks: every link of a visible document carries the linked record's id and stored name; a rep, ReadOnly and a Technician read another rep's deal's name on a team document; an Admin, an un-narrowed Manager and a Dispatcher may read it anyway). For a rep it agrees with guide §18b91 rule 4 and §18b101 rule 4 (a held link is said by its stored name); a Technician reads no CRM and gets it by the API alone; the write side refuses such a link, §0.183 — **a question for Jeff** (Low);
  **Decided 15 Dec** for (a) (Jeff: "A"; batch-plan ANSWERS-2.md Q35): hide CRM names from Technicians only. A Technician gets each such link as "A deal you can't open" (or account, contact and so on), with no name or id; reps and Read-only users keep the stored name, as the rest of the app shows it.
  (b) **a Technician is handed the money on their own jobs** (dispatch-jobs.mjs: invoiceAmount, invoiceStatus, totalCost, laborCost, materialCost and their lines' prices; the customer's status-link token, PO number and notice trail too), while invoices.mjs refuses them everything; nothing on their screen shows it. §0.169 decided they read their own jobs' lines, and dispatch-service-plans hands them their plans' price — **a question for Jeff, the plans with it** (Low);
  **Decided 15 Dec** for (b) (Jeff: "A"; batch-plan ANSWERS-2.md Q37): leave out the money and the private fields. For a Technician the server leaves out the invoice, the costs, the line prices, the PO number, the status-page link and the notice list, plus a plan's price; they still get each line's description and quantity. This matches the Invoices rule.
  (c) **DONE in §0.406**: users.mjs GET `?invitations=pending` and `?seats=true` answer a rep, Dispatcher, Technician or ReadOnly 200 with the name directory, a Manager alone the 403 — nothing of either leaks; the wrong answer (Low);
  (d) **DONE in §0.430** — lead-intake.mjs tokenOf: a malformed `%` in the form's path throws outside the try, GET and POST — the bug §0.172 fixed in dispatch-status.mjs (Low; not tried through Netlify);
  (e) **DONE in §0.445** (dispatch-customers.mjs's twin there; the jobs' before it): dispatch-jobs.mjs `?resource=history` answers any method its list, and a PUT to `?resource=lineitems` falls through to the job PUT — after the gate, no right gained, no screen asks (Low);
  (g) **DONE in §0.406**: users.mjs's invite with an entry that is null (an Admin's) or whose email is not a string (an Admin's or a Manager's) is a 500 after the entries before it were invited; a Manager's null is a 500 before any, and a POST body of null is a 500 (hand-made bodies only; Low);
  (h) **DONE in §0.419** (the log answers GET alone): recommendation-log.mjs's POST takes any actionType, so a rep who knows the task's id can write the row that stops another member's task reminder for good (task-reminders' dedup reads the org, the task and the type — no member, no window; run in the review; no screen sends it; the unchecked id itself was left unchecked by design — the 4b-2 map, 15 Oct: tasks' `relatedTo` and the recommendation log's id, a deal, task or customer by action; Low).
- **DONE in §0.418**: **Two gate returns and two order pins can be deleted with every unit test passing** (§0.287's review, 23 Nov; measured in memory — each line dropped from the file as read, the whole unit suite run, no file written; run again 23 Nov after §0.288): products.mjs:104 and :142 (the name and price refusal, `productRefused` — 400s, no refusal of a caller, so tests/gate-matrix.test.mjs, which since §0.288 runs every function as every role, does not reach them) — line numbers as of `f63c0d2`. Beside them, two order pins read text that occurs more than once, so one copy deleted still passes them: tests/stale-deletes.test.mjs:349 (`lastIndexOf` over the wipe's and the single delete's Admin gates) and tests/account-parent.test.mjs:630 (the `stillOrg` check) — other suites catch both deletions today. The harness runs the unit suites only, so it cannot see one deleted. Recommended: pin each by its position (guide §18b136 rule 4), or a RUN case. Low.
- **A Manager can put a Sales Rep on any team of the org through the API**
  (the 4b-2 re-map, 16 Oct; read in code, not run). Every screen that sets
  a team is in Settings, which only Admins open, but the users PUT, the
  create and the invitation take a Manager's team id — since §0.205 only a
  team of this org's list — and the team's name, which the manager digest
  matches by, as text; the team brings its coaching notes from that day on
  (users.mjs; _coaching.mjs). Jeff, 16 Oct: "No, leave it".
- **DONE in §0.406**: **A Pin can be undone by a whole-profile save racing it** (the 4b-2
  design, 16 Oct; read in code). Since §0.205 pins are written only by the
  member's own Pin, and every other save keeps the pins the PUT read
  before its write (`before`) — a Pin landing between that read and the
  write is put back. The quota plans take their stored value at write time
  (`keepQuotaPlans`, §0.203); the same would close this. Jeff, 16 Oct:
  "Not now, file it". Wider (the profile batch's P17, 26 Oct): every Admin
  or Manager PUT writes every column and the whole profile from its own
  read (`mergeForUpdate`, users.mjs:288; the write in `upsertUser`, :610), several queries before the write, so any write
  landing in between is put back — §0.211 ended the profile page's
  hours-old copy, not these milliseconds. A field-level write (`set` only
  the columns named, the profile as `coalesce(profile, '{}') || <the keys
  sent>`, as `?quotas=true` does) would close both; it moves
  member-identity's PUT-order pin, member-names' and member-links' pins and
  about 20 harness entries. Jeff's call. Beside it: user-role.mjs writes
  the whole profile from a read made before its Clerk call (P18), and
  `PUT ?me` writes the role from its own earlier read (P19).
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q10): yes, in the Members server batch (plan step 59), replacing the 16 Oct "Not now, file it". Each member save writes only the fields it names, merged on the server at the moment of writing, as the quota and forecast saves do. This closes the Pin race, an Admin's manager save landing between a member's `?me` read and write, user-role.mjs (P18), `PUT ?me`'s role (P19) and a save racing a Deactivate. About 20 harness entries and a few test checks change with it.
- **DECIDED 15 Dec, kept as it is** (Q118 A): **The member's own Pin reads the member's row again** (§0.205's build;
  read in code): `mergeForUpdate` has read it, and the pin check reads it
  again for the pins it holds — one extra query per Pin. Passing the
  merge's pins through would drop it; it moves member-links T5's order pin
  and two harness entries. Jeff's call.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q118): keep the extra read. No change to build.
- **Found by the 4b-2 re-map** (15–16 Oct; read in code, not run; Jeff, 16
  Oct: "file the rest"):
  - ~~Home's coaching block never shows a rep their team's notes — Home reads
    the member list, whose copy for a rep carries no team (HomeTab.jsx; the
    quota batch's `myProfileHere` is the pattern).~~ **DONE in §0.371** (Home reads the caller's own profile).
  - **DONE in §0.408**: The Teams page hides a member whose team was deleted: under no team and
    not under Unassigned (TeamsDetail.jsx).
  - Out of date since §0.298 (`claimsSeen`, spiff-claims.mjs): an Admin or Manager reads every claim, a role reading none of the CRM (a Technician) none, anyone else their own and those on a deal they may read. **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q4): to be narrowed to Admins, Managers and the claim's own rep, with Left by §0.298 (i), in the batch plan's step 22. As filed 15-16 Oct: the claims GET answered every role, Technician, Dispatcher and Read-only
    included (spiff-claims.mjs). **DONE in §0.367** (17 Dec, pushed to dev 19 Dec: `claimReadOf` — a Dispatcher, a Technician and a Read-only member read none, no statement run).
  - **DONE in §0.435**: The restore double-encodes the lists of a hand-made Dispatch file
    (backup.mjs, JSONB_KEYS).
- **Found by the profile batch** (26 Oct, its map — docs/design/
  profile-batch/DESIGN.md §1; read in code, not run):
  - **DONE in §0.406**: A bare `{ id, name }` over a stored First and Last is stored as the
    old name with a 200 (users.mjs:118 sanitize builds the name from First and
    Last first); a key the PUT does not know is dropped without a word;
    and a PUT that changes nothing still writes a `user.updated` row (P20; users.mjs:1151).
    The profile page always sends the pair, and never an empty PUT.
  - **DONE in §0.406**: Deleting a member, or revoking their invitation, takes their id off
    no member's `profile.managerId` (since §0.212; users.mjs's DELETE and
    the revoke — `removeWithLists` clears the teams' and territories'
    lists alone, _links.mjs): their reports' band, Users list and export
    then read the stored name, and the box "(no longer a member)" (P31).
  - **DONE in §0.406**: The PUT trims an email but does not lowercase it (P33; users.mjs:120
    sanitize) — the profile page no longer sends it. A name over 255
    characters reaches Postgres (reasoned, unverified).
- **Found by the profile batch's step B** (§0.212, 27 Oct — its review, four
  lenses with a skeptic each; read in code, not run):
  - **DONE in §0.436**: A member a restore's file names as their own manager is cleared and
    counted in "N links that named no record of this organization were
    cleared." — wrong words for that one (it names this org's member), and
    the name kept is their own (linkIds.js memberLinksCleared, backup.mjs's
    notes). Recommended: count them apart, in their own words (Jeff's call).
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q84): yes, counted apart — members a file names as their own manager get their own line in the restore's message (for example "N members named as their own manager were cleared"). Waits on: the batch plan's step 89 (Restore: members, run limits and Dispatch coverage).
  - **DONE in §0.407**: The manager refusal, "That member is not in your organization — pick
    one from the list.", reads like the 404 for the member being edited
    ("… they may have been removed …"), and the page shows the words alone.
    Recommended: a manager noun for the refusal (Jeff's call on words).
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q53): name the manager — the refusal says it is the picked manager that is missing (for example "That manager is no longer in your organization — pick another"). Waits on: the batch plan's step 60 (Settings Users profile page).
  - **DONE in §0.407**: The Manager box's chip for a row from before §0.212 reads "(not
    linked — remove, then pick them again)": two steps, × and then a
    search. Recommended: × on that chip puts the name into the search, so
    Enter relinks.
  - **DONE in §0.407**: A pick the server refuses because that manager was removed since the
    page loaded stays on screen as a plain chip, and the search offers them
    again (the roster is read at sign-in); the Team box does the same with
    a team removed since. Recommended: clear the pick on a refusal naming
    its field, or read the roster again.
  - **DONE in §0.407**: The Manager box's list is placed when it opens and at each keystroke:
    a banner that comes or goes above the form ("✓ Changes saved
    successfully.") moves the field and leaves the list where it was until
    the next keystroke — as the house's fixed popovers do (LeadsTab.jsx).
  - **DONE in §0.406** (removed): The user window's edit save (useUserHandlers.js `handleSaveUser` with
    `editingUser` set, reached only through `handleEditUser`, which nothing
    calls — §6, "The member form's edit path has no caller"; the profile
    batch's P36, DESIGN.md §1) would send `manager` and `managerId` as
    loaded (UserModal.jsx starts its form from the loaded member).
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q42): the unused edit path is removed, not wired, so this goes with it (the batch plan's step 108). As filed, recommended: strip both beside the team's keys it already strips, if it
    is ever wired.
  - A member's own save (`?me`) writes the whole profile from its own read,
    so an Admin's manager save landing in between is put back — the
    server's read-to-write window (the Pin race, above); only the quota
    plans are kept at write time.
- **DONE in §0.419**: (the recommendation log's create is gone, the audit log's ids are the server's since §0.416) **Two creates crash on an id another org holds — the rest of the class**
  (the 4b-2 map, 15 Oct; read in code; Jeff: "file the rest" — one class
  batch with a scan test; re-read 14 Dec). The recommendation-log and
  audit-log creates insert the body's id with no conflict clause
  (recommendation-log.mjs:232, audit-log.mjs:82), so an id another org
  holds is a 500, where the other creates of the class answer 409 (guide
  §18b92 rule 5). And the quotes create still takes an id that is not text
  (`if (!data.id)` only, quotes.mjs:357 — stored as its text, as a
  claim's was).
- **DONE in §0.341** (a request's type is fixed; read 23 Dec): **export-dsr's PUT takes any request type** (§0.242, 10 Nov; read in code): the POST refuses a type that is not `access` or `erasure` (export-dsr.mjs:85-86); the PUT, merged since §0.242, writes `sanitize`'s `type: d.type || 'access'` (:32), so any other text a body names is stored. Admin only. Recommended: refuse it as the POST does, naming `type`. Low.
- **DONE in §0.342** (a blank name is refused in words; proved by §0.419's guard): **An export schedule's save naming `name: ''` is a 500** (§0.242, 10 Nov; read in code): `sanitize` writes a blank as none (`d.name || null`, export-schedules.mjs:22) into a NOT NULL column (db/schema.ts:779); `scope` and `cadence` have the same shape (:23-24; schema :780-781). Admin only; the merge keeps them when a body leaves them out. Recommended: a 400 naming the field. Low.
- **Whether the merged PUT upserts still create on an id the org does not hold** (§0.242, 10 Nov; open question): the accounts, activities, contacts, leads, opportunities and tasks PUTs are upserts merged over the stored row (`setWhere` on the org); tests/put-upserts.test.mjs names each with its reason — it does not settle whether a PUT naming an unknown id makes a row past the POST's checks. Recommended: an itest per endpoint, then a 404 where one creates (as products, §0.242). **Since §0.250 (14 Nov — the review's behavior and rule lenses; read in code; older):** the single PUTs of deals, accounts, contacts and leads read the row in the org first and answer 404 for an id it does not hold (opportunities.mjs:567, accounts.mjs:380, contacts.mjs:213, leads.mjs:223), so a PUT naming an unknown id makes nothing; but each still writes through an insert with `onConflictDoUpdate`, so a row deleted between the PUT's read and its write is re-created from the merged body — a deal (opportunities.mjs:692-693) since §0.250 with its stored maker (`createdBy: existing.createdBy ?? null` in the insert's values only; the batch had first made that race store none), and any column `sanitize` does not build (the deal's AI score) lost. A narrow race; not seen. Recommended: each single PUT a plain update by id and org, as products and quotes, which removes the insert half and its put-upserts entry. Low. **The contacts PUT is one since §0.389**; the tasks and activities PUTs since §0.396, the accounts, deals and leads PUTs since §0.419: **DONE** — a batch's write still inserts ("Left by §0.419" (a)).
- ~~**A coaching note's `readBy` is rebuilt whole from a read** (the save cleanup design's OUT, 10 Nov; read in code): coaching-notes.mjs:138-139 builds the map from the note as read and writes it whole, so two readers marking it at once can lose one mark. Recommended: merge the key in SQL (`readBy || jsonb_build_object(...)`). Low.~~ **DONE in §0.371** (merged in the write's own SQL; two members at once both kept, coaching-notes.itest).
- **DONE** (no login since §0.340; the role kept and named since §0.436, the choice under "Left by §0.436" (a)): **A restore keeps a restored member's login link and role from the file**
  (restorableMembers, memberName.js; backup.mjs — the 4b-2 map's critic):
  an Admin's restore gives the file's role to any Clerk identity in it that
  is, or later becomes, a member with no row here. Global ids limit it.
  §0.202's rule: no save links a row — a sign-in, an Admin's Clerk sync or
  an Admin's restore does, and the restore's is this item. The 4b-2c
  re-map (16 Oct): from that batch the restore lands rows it dropped
  silently — every member whose row held a team date (stamped when a save
  puts them on a team, cleared when they leave it) among them — so more
  members reach this. Jeff, 16 Oct: "Keep it filed, named". Named in
  §0.205: since it, those rows land.
- **DONE in §0.435**: **A restored merged-away account or contact lands with its merged-into
  id** (§0.205's amendment, 16 Oct; read in code): the restore's clean-up
  (RESTORE_LINKS, `_links.mjs`) does not list `mergedIntoId`, so one that
  names no record of this org stays. A dangling link, not a leak — every
  reader looks it up in the org (opportunities.mjs, ai-score.mjs,
  linkIds.js). Since §0.205 merged accounts and contacts land (their
  archive date was one the old date list missed).
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q83): a restored record's merged-into id is kept only where it names a record of this org; otherwise it is cleared and counted in the restore's words. Waits on: the batch plan's step 88 (Restore: a deal's values, links and ids).
- **DONE in §0.429**: **Automations: the rule save** (the 4b-2 map; re-read 14 Dec — the
  engine's deactivated assignee was fixed in §0.308): the rule PUT has none
  of the create's shape checks — `actions: []` is taken, `null` is a 500
  (NOT NULL; automations.mjs writes `data.actions` as sent), and the
  trigger is never checked against the list (the engine fails closed).
- **Member names after §0.196** (the first, Jeff, 9 Oct: "Record it for
  later" — the other went in §0.366):
  - **DONE in §0.406**: A first sign-in with no name in Clerk names the row by the FULL email
    (ensureRosterRow; asserted at integration-requests.itest.mjs:186), so
    reps see the address in every picker. The sync and a no-name invite use
    the address's front part. Recommended: switch to the front part, as its
    own small item.
  - The deal alerts' manager is not the one the profile says the member
    reports to (re-read 14 Dec): _jobRoster.mjs `managerOf` reads
    `profile.managedReps` (no row holds it), then the active Manager whose
    own team name is the rep's (`rosterOf`, by name) — never
    `profile.managerId` (§0.212). Goes with "who a Manager manages"
    (rep-deals ANSWERS.md Q11 A). The rename half — a Manager's
    `managedReps` left on an old name — moves nothing while no row holds
    the list.
  - **DONE in §0.406**: users-sync reports every numbered member as name drift on every sync
    ("Pat Smith" in Clerk, "Pat Smith (2)" here). Nothing on screen reads
    `nameDrift` (the drift banner counts created, updated and dbOnly). §0.196.
  - **DONE in §0.436**: The restore: a file row whose id another org holds is kept out by the
    insert, but while names are decided it still holds its name, so a later
    file row of that name can be numbered without need. Its note leaves the
    kept-out row out, and then says a member already has the name though
    only the kept-out row held it. A row with no name whose address
    variants are all taken is named by its id while the note says "by their
    address". Neither makes a pair. Recommended: say "already has theirs"
    only when a landed member holds the name, and "by their id" for the
    fallback. §0.196 (its review's fuzz: 5,767 of 300,000 made-up files).
  - **DONE in §0.436**: The restore renames only the member. The records restored from the same
    file (deals, tasks, leads …) still carry the member's old name, which is
    now another member's: (1) a record with no app owner id (a backup from
    before owner ids) is resolved by that name on its next save
    (`keepsOwner` → `resolveOwnerId`) and moves to the member who has it (not since §0.365: a held name is never asked, so the record keeps the owner id it holds until a member is picked by id);
    (2) a record with the restored member's id keeps its owner but shows the
    other member's name, and a Manager narrowed by name (`dealVisibleTo`,
    where `profile.managedReps` is set) follows the name. Before §0.196 the
    same restore made a pair, and every assignment by the name was a 409.
    Recommended: in the same restore, rewrite the owner name to the numbered
    one on this org's restored records whose owner id is a renamed member's
    and whose name is that member's old one; or say it in the note. Read 11
    Oct (§0.196's review).
- **The audit log after §0.143:**
  - (1) **DONE in §0.416**: Thirteen files audit only their mass paths. A plain PUT on a deal,
    account, contact, lead, task or activity writes no server row; the
    client's bare `update` rows stand in.
  - (2) Rows carry no caller role.
  - (3) **DONE in §0.417**: The panel reads the last 500 rows and wants paging.
  - (4) (its audit row: **DONE in §0.416**) An account made by the account picker's Create writes no row at
    all (no server row, no client one), and the accounts POST checks no
    name against the org's: the dev org (Accelerep Test, org_3BDQ) holds
    "INEOS"/"Ineos" (§2.4). Read 9 Oct (§0.194).
    **Decided 15 Dec** for the name check (Jeff: "A"; batch-plan ANSWERS-2.md Q22): refuse new duplicates — a create, a rename, the picker's Create or an import naming an account as another live account of the org is named (ignoring case) is refused in words saying an account of that name exists; existing pairs are left alone. Needed for the batch plan's step 44. The missing audit row was not asked and stays open.
    **DONE in §0.378** (20 Dec): the name check on the single create and rename, and the picker's Create's audit row (the rail's create's row, written alike); the imports' check is step 106 (§4.2 "Left by §0.378" (c)).
  - Source: §0.143.
- **The recommendation log names its rep by display name** (`repName`, the
  deal's `salesRep`; no owner id). §0.191 holds a rep to the rows bearing
  their roster name, so a renamed rep loses sight of their older rows, and
  pipeline-alerts' "already alerted" check, keyed the same way, alerts again.
  An owner id column is a schema change (§2.4). §0.191 (9 Oct).
- **CLOSED in code 18 Dec by §0.368 — pushed to dev 19 Dec (every owner select fed by `ownerOptionsOf` / `taskOwnerOptionsOf`, the SPIFF claim's "Claim for" named on its own rule — tests/owner-picks.test.mjs WIRING; the account rail's Owner the last on the rule; the deal, task, contact and account owner selects held while the team is unread).** **Ten owner pickers use three role rules,** so a Technician or Dispatcher
  can be picked to own a deal. A sweep. §0.151.
  **Decided 14 Dec** — §2.4, "Two calls Jeff answered 14 Dec, kept here
  until built" (batch-plan ANSWERS.md Q16); built in B12c-B12f (§0.366,
  17 Dec, pushed to dev 19 Dec: the deal, task, contact and lead pickers), the other
  pickers in follow-ups A4 and A2.
- **The Accounts tab defaults to Mine** for a Dispatcher who owns nothing.
  §0.151.
- **DONE in §0.406**: **Members' email addresses compare by exact case** (the 4b-2a re-check,
  15 Oct; read in code; older). A create stores the address as typed
  (users.mjs sanitize trims only) and `users_org_email_uq` is
  case-sensitive; the invitation lowercases, and its existing-row lookup,
  the GET ?me link and §0.202's re-invitation check compare exactly — only
  revoke-invite compares by lower(). A row stored with capitals is missed:
  an invitation of the lowercase form makes a second row for the person,
  and the capitalised row is never linked by a sign-in. No role changes
  hands (the missed row is never written). Recommended: a read-only census,
  then store addresses lowercased or compare by lower().
- **DONE in §0.406**: **A member's save racing a Deactivate can undo it** (the 4b-2a re-check,
  15 Oct; read in code, not run). The users PUT reads the row (the merge),
  reads it again (`before`) and writes: an Admin's Deactivate landing
  between the merge's read and an unrelated save's write is overwritten by
  the merge's copy of `active`; one landing between the two reads takes the
  unrelated save through the access branch as a reactivation. One request's
  window. The lost-update class of the settings.extra item above. The
  quota plans' instance is closed (§0.203: every whole-profile write
  takes the plans the row holds when it lands, `keepQuotaPlans`); the
  same write-time read could keep `active` and the status.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q10): closed by the field-level member write in the Members server batch (plan step 59). A save writes only the fields it names, merged at the moment of writing, so an unrelated save no longer carries `active` or the status.
- **DONE in §0.406**: **A multi-row audited write streams its rows one at a time** (§0.203's
  review, 15 Oct; read in code, not run): the quota save (one insert, then
  each row streamed in turn) and the invitation loop (`users.mjs`, an
  insert and a stream per address). With an org's audit destination
  hanging, each row waits its 4 s timeout until the destination pauses
  itself after 10 failures, so a save of many rows can outlast the
  function — the writes landed, the screen hears no answer (the quota
  board then says to reload and look). In turn on purpose: each delivery
  counts on the last one's state (`nextDeliveryState`). Recommended: one
  delivery of many rows per destination.
- **The users PUT lets a Manager write any org user's profile,** forecast
  calls included. This is the existing quota behaviour, not widened, and was
  noted only. §0.84, as recorded. Since §0.202 a Manager's save reaches
  only a Sales Rep's row, and never its login, status or access.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q20): kept org-wide and recorded as decided — nothing changes; a Manager's save may still reach any Sales Rep of the org (profile, quota and forecast calls). It closes as a deliberate choice, to be looked at again when 'who a Manager manages' is built properly.
- **CLOSED in code 17 Dec by §0.367 — pushed to dev 19 Dec (Jeff, 17 Dec: "Server works it out (Recommended)", "Won deal, active, own (Recommended)", "Status forward only (Recommended)", "Org-wide, screen by id (Recommended)"): the amount, multiplier, ARR and names the server's, from the SPIFF and the deal as stored; a new claim on an active SPIFF and, where it names a deal, a Closed Won one (a claim with no deal still allowed), a Sales Rep's only on her own deal by owner id; no save moves the deal or SPIFF, nor writes a SPIFF or member, so none is cleared and no claim stored blank is refused for it; the list takes the claim an Approve answers; a Manager's reach org-wide on the server, their list narrowed by id.** **A SPIFF claim's amount is the client's figure.** §0.169 (c). And the
  rest of what a claim trusts (the 4b-2 map, 15 Oct; Jeff: "file (3)"):
  the server takes the body's amount, multiplier, deal name and ARR; it
  does not require the rep's own Closed Won deal or an active SPIFF; a rep
  may re-point their pending claim's deal and SPIFF. Also: the claims list keeps its own copy after
  an approve; a Manager's list is the claims named for their own team's
  reps on the screen only (since §0.204, "Narrow to their team") — the
  claims GET, an Approve and a Delete still take any claim of the org
  from a Manager — and by name, as a claim names its rep: a rep renamed
  since leaves her earlier claims out of her Manager's list (an Admin's
  still holds them), and a removed rep's name taken by a new member of
  the team brings the old claims in. And (§0.204, read in
  code, not run): a claim stored with a SPIFF or
  rep of only spaces, saved with that field cleared, still meets the NOT
  NULL — a 500 — as the cleared 400 refuses only a set value turned
  blank; one stored '' meets it on every save, an Approve included, as
  sanitize stores '' as none (none of either — the census, 16 Oct; no
  write stores one now).
- **CLOSED in code 17 Dec by §0.367 — pushed to dev 19 Dec (`spiff_claims.rep_id`; the claims filed before it read by name until the backfill, "Left by §0.367" (k)).** **`spiff_claims` has no owner id;** claims match by roster name. A schema
  change, Jeff's go (§2.4). §0.169 (d).
- **Stored ids and identity** (§0.166):
  - (1) Ids stored on records are taken as given, though every reader stays
    in its org.
  - **Closed 23 Dec, kept** (a row's own id is what every link to it names; the links are checked): (3) A backup restore keeps the ids in its file.
  - (4) **DONE already** (its delete is one batch), and since §0.445 a job deleted beside a save too: A job delete leaves its status history.
  - (5) A document's `ownerId` is the Clerk id; the Tier 1 tables hold
    `users.id`.
  - (2), the schema part, is in §2.4.
- **auth.mjs's fallback to `payload.org_id`** when a token has no `o` claim.
  Take the org from `o.id` alone once prod's tokens are known to be v2 (dev's
  are, read 3 Oct). The 2 Oct audit's (2), not exploitable as configured;
  §0.163.
- **An action cut by an org switch stays part-done in its own org.**
  §0.175 (c).
- **DONE in §0.400**: **A one-time secret made just before a switch is never shown.**
  §0.175 (d).
- **DONE in §0.418**: **A role-gate uniformity pass** (style, all Admin-gated):
  - automations, webhooks, export-schedules, export-dsr, api-keys, backup and
    export-runs onto the shared helpers;
  - rename the local `isAdmin` / `isManager` / `isReadOnly` that shadow the
    imports.
  - As recorded.
- **Older security follow-ups** (9 Sep, as recorded):
  - **DONE in §0.439**: a role and ownership sweep of the `dispatch-*` endpoints and
    products / saved-reports;
  - a Netlify env-var and source-map audit;
  - **DONE in §0.417**: the Security-health page's mock events feed and score, onto the real
    audit log;
  - Manager team-scoped writes (Phase 2);
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q20): a Manager's edits stay org-wide, as today, for members and records alike. It closes as a deliberate choice, to be looked at again when 'who a Manager manages' is built properly.
  - **DONE in §0.403**: delete-confirm copy matching the soft-delete undo.
- **Closed, not a bug (§0.400)**: **`waitForToken` resolves rather than rejects on give-up.** §0.125, as
  recorded.
- **CLAUDE.md is out of date on one line** (Jeff's file, flagged 5 Oct;
  re-read 14 Dec): the persistent-data line's order — for a screen's save
  it is the save, then the app's copy (guide §18b63.3).
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q115): change the one line in CLAUDE.md to match the guide: save to the server first, then update the screen's copy from what was saved. No code changes. Needed before the batch plan's step 7.
- **DONE in §0.437**: **The public API's `limit` and `page` let a non-number through, and
  `?limit=abc` answers every row** (§0.210's review, 23 Oct; read in
  code, not run): `parsePagination` (public-api.mjs:51-55, since
  5539b4c, 30 Mar) reads `parseInt(params.limit)`, NaN for a
  non-number, and `Math.min(200, Math.max(1, NaN))` is NaN, so `limit`
  and `offset` are NaN; drizzle 0.45.2 writes a LIMIT only for a number
  of 0 or more and an OFFSET only for a truthy one
  (node_modules/drizzle-orm/pg-core/dialect.js:286-287), so the query
  has neither — every row of the resource its filters match, past the
  200 cap, with `meta.limit` and `totalPages` null (`JSON.stringify`
  of NaN) and `hasNextPage` false; `?page=abc` likewise drops the
  OFFSET (page 1's rows, `meta.page` null). Within the key's own org and
  under its rate limit (300 per 15 minutes) — a size cap bypassed, not a
  leak. Recommended: a value that is not a positive whole number reads as
  the default (`limit` 50, `page` 1), or answers 400.
- **DONE in §0.416 (every row names its member) and §0.417 (no screen draws an id)**: **Recently changed names a member by their Clerk id** (§0.247, 12 Nov — the Admin browser check, seen as Jeff in Accelerep QA; read in code): Settings' Recently changed listed "user_3ASC… coaching note created". AdminView.jsx:368 draws `e.userName || e.userId || 'System'`, and coaching-notes.mjs:121 (created) and :153 (deleted) call `writeAudit` with no `userName` — about 18 calls to _lib.mjs's `writeAudit` (a text parse) name no member (`auditAs`, netlify/functions/_lib.mjs, names the caller). Against CLAUDE.md (a message names who acted by member name, never a Clerk id). Recommended: those writes through `auditAs`, and the feed never draws a raw id (the member's name from the org's roster, else "A member"). Not fixed. Low. **Seen again 4 Dec** (§0.332's browser check, Accelerep QA as Jeff): the Audit log's Export CSV names the actor of `opportunity.deleted` (TEST 0328 Expansion deal, `2026-12-04T03:12:31.325Z`) as `user_3ASC…`, the same raw id.
- **DONE in §0.417**: **The Audit log's badge still counts a destination it marked not known after a maybe-Remove** (§0.249, 13 Nov — the round-4 verifier (A4); read in code; looks only — the round-4 test pins it): a Remove answered with anything that proves nothing keeps the row, marked "Not known" (`statusUnread`), and leaves `destsRead` true, so the badge counts it in its total — "Streaming to 2 destinations · 1 status not known" over a list of one or two — while a maybe-Add withholds the count (`destsRead` false). Recommended: leave a maybe-removed row out of the total, or say it apart. Low.
- **A stored maker's name goes stale when the member is renamed** (§0.250, 14 Nov — the quotes builder; read in code; older): quotes, deals and products store the maker's name as it was at the create (`createdBy`, from `getCallerName`; a deal's single create from `resolveCaller` since §0.292), and nothing renames it — a rename renames the member's own row and, by id, the teams' lists (§0.222), never these columns — so the Quotes tab's approval card (QuotesTab.jsx:1440) and the quote PDF's "Rep" show the old name (no screen shows a deal's or a product's maker). Saved reports read their maker's live name since §0.250 (`namedByMaker`, by the Clerk id they hold); the others hold no id to read it by. Recommended: the one maker rule (§4.5's Clerk-id `createdBy` item, since §0.250) — the maker's app id stored beside the name, an additive nullable column, and the name read live by it. Low.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q88): the one maker rule — the maker's app id is stored in a new optional column beside the name, and the current name is read live by it. Done one table per batch, quote templates first; this entry stays until the quotes, deals and products batches are built.

### 4.7 Imports and merge

- **A merged-away contact's rail prefills itself into every Log button and
  "+ Add Task"** — **DONE in §0.382** (its rail draws no Log buttons and no + Add Task: it says what it was merged into and opens that contact, whose own rail prefills itself; guide §18b196 rule 2) (the cleanup batch's design, 18 Oct, P29; re-read 23 Oct;
  read in code, not run): ✉ Email, ☎ Call, a template or a blank email
  from the picker, ✎ Log and + Log Activity open Log Activity on the
  contact's own id (`openCommLog`, ContactRail.jsx:436-445 →
  `contactLogContext`, railLinks.js:97-107: `contactId: id`, no
  `survivorOf`), and "+ Add Task" opens a new task with it as the Primary
  chip (ContactRail.jsx:1010 → `taskSeed`, taskLinks.js:94, :100), each
  drawn under the merged-away contact's name (ActivityRail.jsx:84-88;
  `contactChip`, taskLinks.js:58-60). Guide §18b91 rule 5 has a new record
  prefilled with a merged-away account or contact ("a contact's Log
  buttons" among its examples) take the record it was merged into, by id,
  and never show the merged-away name; the prefills do that for the
  account alone (railLinks.js:152-153, taskLinks.js:90-92). The server
  stores the survivor's id (a contact merge is followed, linkIds.js:38,
  :137; activities.mjs:120, tasks.mjs:94), but a task's chip keeps the
  name sent (linkIds.js:69; guide §18b92 rule 3). Latent since §0.209: no
  opener reaches such a rail. The header search lists live contacts and
  opens a merged-away name's survivor (AppHeader.jsx:468, :473, :484); the
  Contacts tab reads `unarchived` (ContactsTab.jsx:672-675; its openers
  :207, :289-290, :562, :614-615); an account's People reads
  `shownContacts` (AccountRail.jsx:281, :954); "Open existing"
  (ContactRail.jsx:632) takes the /duplicates probe, which drops
  merged-away rows (duplicates.mjs:227); and ← Back returns only to a
  contact the rail itself showed (pushed only at ContactRail.jsx:401,
  :632). Not traced: a rail left open while another session merges its
  contact and the lists reload. Recommended: with the merged-away rail
  (the item above; after the profile page, the design's D10, approved by
  Jeff on 18 Oct: "Approve; fix the list"), its Log buttons and "+ Add
  Task" take the survivor by id (`survivorOf`).
- **The links DONE in §0.393 (drawn as the record kept; no link is moved, so an Undo has none to put back); the draft invoices DONE in §0.394 (Q38 A): A merge moves no document's links, and an account merge no invoice's
  account** (the cleanup batch's design, 18 Oct, P31; re-read 23 Oct):
  merge.mjs imports no `documents`, `documentLinks` or `invoices` table
  (:2-5). An account merge moves the `accountId` of tasks, activities,
  Dispatch customers and jobs and deals, and sub-accounts' parent
  (:231-236), and writes the survivor's name into deals' and SPIFF claims'
  `account` and contacts' `company` (:238-240); a contact merge moves
  tasks' and activities' `contactId` (:658-670), deals' `contactIds`
  (:672-683) and colleagues' org charts (:685-711). So a `document_links`
  row naming the record merged away (schema.ts:1330-1343) stays on it, its
  `recordName` too (:1336), and the reverse read `?linkedTo=` matches that
  id alone (documents.mjs:275-281; no caller in src found by grep). Since
  §0.209 the survivor's Documents tab lists such a document (`standsFor`,
  RecordDocuments.jsx:36-46), and its × removes every link of it to the
  survivor and to a record merged into it (`unlinkHere`, :81-85), which an
  Undo does not bring back (Jeff was told, 18 Oct: docs/design/cleanup-batch/ANSWERS.md, Q2). An
  invoice's `accountId` (schema.ts:675), copied from its job when it is
  made (invoices.mjs:160) and written by no other path (its PUT, :188-221,
  writes no link), stays on the account merged away while the job's moves
  (merge.mjs:234); no reader of it found in src or netlify (grep). Moving
  the links must de-duplicate: a document linked to both records would
  break `document_links_unique_idx` (documentId, recordType, recordId;
  schema.ts:1342), the target documents.mjs's own insert skips on
  (:520-521). The rest P31 names: contacts' `accountId` moves since §0.218
  (3c); activities' `contactIds` and tasks' chips are filed
  (`tasks.contacts`, schema.ts:244; "A contact merge leaves…", below).
  Past merges keep what they left. Moving it for them is a backfill, a
  data write: Jeff's decision, after a read-only count of the rows naming
  a merged-away record (the design's §9.1, which leaves out invoices; not
  run). Read in code, not run. Recommended (merge.mjs, a
  functions deploy): move the links, with the survivor's name, and the
  invoice's account in the merge's batch, each logged so its Undo puts it
  back only while it still holds what the merge wrote (guide §18b100);
  where the document is already linked to the survivor, keep only the
  survivor's link, the one dropped logged whole so the Undo can make it
  again. Whether an invoice past draft, which takes no edit
  (invoices.mjs:183-186), moves too is Jeff's call.
  **Decided 15 Dec** for an invoice past draft (Jeff: "A"; batch-plan ANSWERS-2.md Q38): it does not move. An account merge moves draft invoices; sent or paid ones stay on the old account and the merge's words count them.
- **DONE in §0.395** (`sitesMade` counts live accounts alone): **D22's "no other account has the name" counts an account merged
  away, on a move** (the cleanup batch's design, 18 Oct, P32; re-read 14
  Dec; read in code, not run; the merge's half closed by §0.219 — its
  namesakes are 3c's live `idlessNames`, merge.mjs:264-265, :305, and THE
  GUARD's merge.mjs reason now says so): a deal with no account id is
  moved up off a site a move makes by its name only where no other
  account has the name (§4.2, "D22's edges"). `sitesMade`'s `alone`
  (src/utils/accountParent.js:515, `!list.some((b) => b.id !== a.id &&
  (b.name || '') === storedName)`) reads every row `orgTreeOf` selects
  (accounts.mjs:103-105, merged-away rows with their mark), while a merge
  leaves the record it archives its name. So once two same-named accounts
  are merged, a move that then makes the survivor a site leaves the
  id-less deals of that name on the site. UKG held such a namesake at 9
  Oct: one of its two "Evonik - Lafayette" sites merged away (state §0.206's census; SELECT
  9 Oct, not re-read). Not counted: whether any deal with no account id
  holds a merged-away account's name today (the census of 18 Oct counted
  links by id only, docs/design/cleanup-batch/DESIGN.md:8-10). The D22
  test pins a live twin only (tests/account-parent.test.mjs:526). THE
  GUARD's accounts.mjs reason still records the merged-away namesake "for
  batch 3" (tests/merged-away-lists.test.mjs:1471). Recommended: count
  only live accounts as namesakes in `alone` — not by narrowing
  `orgTreeOf`, whose merged-away rows the parent rule reads for its
  "merged into another account" refusal; add a merged-away twin to the
  D22 test; and update the guard's accounts.mjs reason.
- **DONE in §0.430**: **An inbound email's activity stores its contact's links unchecked**
  (the cleanup batch's design, 18 Oct, P33; re-read 23 Oct; read in
  code, not run): the dropbox writes the matched contact as read —
  `contactId: matched.id`, `contactIds: [matched.id]`
  (email-inbound.mjs:385-386) and `accountId: matched.accountId || null`
  (:387) — through no `checkLinks` (the file imports no `_links.mjs`,
  :1-7), where the activities endpoint's create checks the same fields
  (`ACTIVITY_LINKS`, activities.mjs:17-23, :120) and stores a row merged
  away as the one it was merged into (linkIds.js:18, :24-25). So the
  activity's account is whatever the contact holds: an account merged
  away (an account merge moves the activities that name it then,
  merge.mjs:232, not one the dropbox writes after; since §0.218 it moves
  contacts' `accountId` too, merge.mjs:353, so this is a contact an earlier
  merge or a restore left there)
  or one deleted since (the single DELETE's batch, accounts.mjs:527-538,
  writes no contact). Its contact is the first of an unordered read that
  keeps merged-away rows (:332-337 — the matched-by-name item below; a
  merged-away contact keeps its email and personal email, merge.mjs:726
  writes only its merge marks). Since §0.209 the survivor account's
  Activity tab lists one on a merged-away account through its contact
  (`standsFor`, AccountRail.jsx:274-277, :297-302); one on a deleted
  account is on no account's tab — its `accountId` and its contact's
  name no row (:276, :300); what the other readers of an activity's
  `accountId` show is unverified. No test pins the links it stores:
  email-inbound.itest.mjs reads no `accountId`, and THE GUARD's T10
  names only the file's one contacts read, as filed
  (tests/merged-away-lists.test.mjs:1473). Recommended (a functions
  batch): the insert's links go through `checkLinks` with
  `ACTIVITY_LINKS`, as the activities endpoint's create does — a
  merged-away account or contact stored as its survivor — except that
  an account naming no row of the org, which `checkLinks` answers 404
  (`linksDecided`, linkIds.js:136), is stored as none and the email
  still logged, not refused.
- **UKG holds 10 merge logs still 'merged' but 8 merged-away records,
  and why is not known** (the cleanup batch's design, 18 Oct, P41;
  re-read 23 Oct; read in code, not run against a database): the
  merge-log census (§2.2; 18 Oct 18:56:02 UTC, SELECT, counts only)
  found 10 logs still 'merged', all UKG's; the cleanup batch's census
  (docs/design/cleanup-batch/DESIGN.md:8-10; 18 Oct 21:16 UTC, as on 16
  Oct 21:13 UTC) found 3 accounts and 5
  contacts merged away, all UKG's. Neither has been re-run, and which
  log names which record was never read. Every merge since the first
  (2e21f1a) writes its log in the batch that archives its record
  (merge.mjs:261-282, :726-738); only an Undo moves a log off 'merged'
  (:487-489), in one batch with its record's un-archive (:492-494), as
  every reverse before §0.207 did (61ca21a^, :312/:328, :504/:523); no
  file but merge.mjs writes the table, and nothing purges it
  (db/schema.ts:1276); no save writes `mergeArchived` (neither
  `sanitize` carries it: accounts.mjs:153-184, contacts.mjs:40-72). So,
  as the code reads, the logs outnumber the records only where (a) a
  merged-away record was deleted since its merge (both DELETEs are hard
  and leave its log as it was: accounts.mjs:530, contacts.mjs:260; the
  Admin clears, :448, :232), and perhaps put back live since: by the
  delete's Undo, whose POST stores no merge mark (accounts.mjs:269-270,
  :284; contacts.mjs:136-138; a route closed by §0.282, which refuses a merged-away record's
  delete (409 `merged`); and §2.2, a tab opened before §0.206's deploy), or by restoring
  a file made before the merge, whose rows `stamp` keeps as filed
  (backup.mjs:305-324, :355; read, not run); or (b) two merges of one
  record, sent together, both committed — possible before §0.218, whose
  batch opens with a claim on both records, each live and as read (the
  merge had checked the record was live, then archived it with no such
  condition). Which, for UKG, is unverified. On screen: Past merges offers
  no Undo on a row the Undo's rule refuses and shows why (`undoRefusal`,
  src/utils/mergeUndo.js:26-33; merge.mjs:787-789; PastMerges.jsx:68,
  :85), and the server refuses one sent, writing nothing
  (merge.mjs:596-597): "… was deleted after this merge …" for a record
  gone, "… is no longer merged into …" for one put back live or merged
  into the other survivor. Where both merges named the same survivor,
  both rows offer an Undo (mergeUndo.js:31): the first pressed is taken,
  the other refused after it (reasoned, not run). It matters for a
  backfill: past merges' links need one, Jeff's decision (the cleanup
  batch's design, P31), and one would go by these logs (reasoned; no
  backfill is designed). Recommended: before any backfill, with Jeff's go and
  read only, either read the reason on each of UKG's Past merges rows
  (Settings → Data → Find & merge duplicate accounts, and the contacts
  page, as an Admin; no Undo pressed), which tells a record deleted from
  one no longer merged into its survivor, but not which way, and lists
  the latest 50 of a kind (merge.mjs:753); or run one SELECT, counts
  only, of UKG's 'merged' logs whose record is missing, live, or merged
  into another record, of the pairs logged twice, and of its
  merged-away records no 'merged' log names; file the answer here.
- **DONE in §0.435**: **A restored deal keeps a merged-away contact's id** (the rest of P46, 18 Oct; the panel that drew it raw was settled in §0.364): a deal deleted since a backup taken before the merge is restored as filed, its clean-up keeping a link to any row of the org. **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q83): the restore follows it to the contact it was merged into, as a new deal's create does. Waits on: the batch plan's step 88 (Restore: a deal's values, links and ids).
- **The backup restore after §0.205** (its reviews and re-check, 16 Oct;
  read in code, and run where said):
  - **DONE in §0.435** (asked of the org before and after, so a row held before is never cleaned): A row written whose answer was lost — a chunk's, then counted already
    here in the same run, or a row's, counted not reached — is not among
    the rows restored, so the link clean-up never reads it, and a re-run
    calls it already here: its stray links stay as the file had them (run
    on drizzle's driver with a made-up fetch, the re-check). Older in
    kind: the restore always cleaned only the rows an answer named.
    Recommended: hand the clean-up the id of each row not reached, and of
    each row of a failed chunk that the fallback then finds already here
    (it reads and writes by id within this org; a row of this org that
    held that id before the restore would have its stray links cleared
    too).
  - **DONE in §0.435**: A member profile the file gives as JSON text is stored as a jsonb
    string; since §0.205 the clean-up counts it right (nothing), but never
    cleans it — its team, pins and (since §0.212) manager id stand as
    filed. Recommended: read a text
    profile that parses to an object back into that object as the restore
    stamps the row.
  - **DONE in §0.436**: A code the database gives every time, outside classes 22 and 23 —
    54000 (an index row too large: a hand-made file's oversized id) or
    42703 (a column it lacks: the code ahead of the shared schema) — is
    counted not reached and said "Restore the file again", which never
    lands. Whether classes 42 and 54 count as refused is Jeff's call.
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q85): yes, refused — these errors are counted and named as refused rows, with no advice to restore the file again. Waits on: the batch plan's step 89 (Restore: members, run limits and Dispatch coverage).
  - **DONE in §0.436**: During an outage the row fallback sends each row of a failed chunk in
    turn, so a large file can outlast the function's time limit; the
    window then hears no answer and says the restore may have written
    records. How long is unverified.
  - **DONE in §0.436**: A refused row's cause — the driver's words — goes to `console.warn`
    only; whether Netlify's function log shows it is unverified (memory:
    it shows no console output). The answer and the audit row carry the
    table and the count.
  - A row a hand-made file gives the id '' is counted restored but never
    cleaned (keepRestored keeps truthy ids). Older; rare.
- **DONE in §0.390** (a merge before it keeps what it left): **a contact merge leaves activities' `contactIds` and tasks' chips on the
  merged-away contact** (the pre-ship sweep; older than §0.198). Its
  `tasks.contactId` and deals' ids move; the arrays do not. An untouched Save
  no longer puts the old contact back (§0.198's pre-ship round); the rows still
  name it, and a Save that does change such an activity's contacts writes
  `contact_id` from the list again — the merged-away contact (the re-check).
  Since §0.199 a held link is never asked again, so such an id is never
  followed to its survivor, and a stale whole-row save (a Tasks tab toggle,
  an activity's contacts re-picked) writes the merged-away id back into the
  scalar the merge had moved — the pair counts as held (§0.199's review). An
  account merge left contacts' `accountId` on the merged-away account the
  same way until §0.218 (3c), which moves them by id; earlier merges keep theirs.
  Since §0.206 the merged-away contact leaves the Contacts tab. The
  survivor's rail (ContactRail.jsx:268-274) shows an activity whose
  `contactIds` still name it only when the activity also names the
  survivor — as its `contactId`, which the merge moved there where the
  merged-away contact was its first (merge.mjs:661; activities.mjs:78), or
  in its `contactIds` — or is on one of the survivor's open deals. Any
  other such activity was reached per contact only through the
  merged-away contact's own rail, opened from the header search, or
  through Reports' Activity History, whose contact list kept merged-away
  contacts (ReportsTab.jsx:5095 on 7ee14fe) — until §0.209, which closed
  both: the header search lists live records, a name only a merged-away
  contact has drawing one row that opens its survivor
  (AppHeader.jsx:467-473), and Activity History's `visibleContacts` lists
  live contacts only (ReportsTab.jsx:5098-5100). That covered a contact named further down
  the list, and one whose `contactId` a later save wrote back (a Save
  that changed its contacts, or a stale whole-row save). An account's
  Activity tab keeps it (§0.206 kept the rail's whole list for it). Both
  ways were the cleanup batch's to narrow, and it kept a way to such an
  activity — the survivor's own (below). The re-check, 17 Oct; read in
  code.
  One more such read, named to stay by THE GUARD since §0.208 (its build,
  18 Oct; read in code): the Tasks tab's feed shows, for an activity with
  no account of its own and no deal that gives one, its first contact's
  company, by id from `contactIds[0]` (else `contactId`;
  `resolveActivityAccount`, TasksTab.jsx:97-106) — a merged-away
  contact's company where the merge left that contact first.
  Since §0.209 the survivor shows them (Jeff, 18 Oct: "Survivor shows
  them"): its rail's Activity History and Reports' Contact history list an
  activity or task naming a contact merged into it (`standsFor`), an
  account's People list and Activity tab a contact linked by id to an
  account merged into it, and the Documents tab a document linked to
  either. The data move is filed (this item).
- **DONE since §0.199** (the server follows a merged-away link named anew to its survivor — `checkLinks`, activities.mjs and tasks.mjs — and the screen takes the stored row; checked 21 Dec): **a new activity prefilled from a contact or deal on a merged-away account,
  neither it nor its survivor in a rep's list**, is saved linked to the
  merged-away account (the sweep). Since §0.218 (3c) an account merge moves
  contacts' `accountId`; contacts an earlier merge or a restore left on a
  merged-away account can still give this shape.
- **A record matched by name or email can be a merged-away one** — **the client screens DONE**: the Contacts tab's "Open account" and the meeting prep panel by id since §0.339 (the text below predates it), the account rail's near names and the lead window's duplicate line in §0.382 (live first, guide §18b196 rules 3-4); the inbound email's contact in §0.430 (guide §18b243 rule 6) (§0.206's
  maps, re-check and docs check, 16-17 Oct; the cleanup batch's design, 18
  Oct, P34; re-read 23 Oct; read in code): the Contacts tab's company card
  and its "Open account" button (`matchedAccount`, ContactsTab.jsx:365-368,
  the first account of the company's name among every account, handed at
  :921; the button :521-530); the meeting prep panel's account
  (`matchedAccount`, MeetingPrepPanel.jsx:48-50, the first account of the
  deal's account name — its contacts are the live ones since §0.209,
  :42-45); the account rail's "Similar account found" when a new account
  is saved (`checkDuplicate`, AccountRail.jsx:316-339, called at :385-388,
  among every account; its Open existing button, :648, opens the first
  match); an inbound email's contact (email-inbound.mjs:332-337 — the
  first contact of the address, no merge test, no order); (the CSV
  imports' conflicts and the contact import's new companies match live
  records only since §0.215 and §0.216 — importLinks.js planAccountImport,
  planContactImport, planDealImport); the lead duplicate
  check (LeadModal.jsx:102-106 — the first contact of the email, over
  every contact, :312). (Dispatch's won-deal jobs read the deal's link
  since §0.214 — `accountForDeal`, DispatchTab.jsx:2092.) Each can take a
  merged-away twin that shares the survivor's, or
  a live twin's, name or email (UKG's two "Evonik - Lafayette" sites, one
  merge-archived — SELECT 9 Oct, not re-checked since). THE GUARD names
  each client read as staying, filed here by this bold line
  (tests/merged-away-lists.test.mjs `BY_NAME`, :572), and T10 names the
  inbound email's as filed here (:1473). Reports' three lookups by name
  were the cleanup batch's, and read the deal's link now: the
  Opportunity history's account since §0.209 (ReportsTab.jsx:5858,
  `accountOfDeal`), the industry chart's (:3949, `accountOfDeal`) and
  the report engine's (`buildContext`, reportQuery.js:294-325) since
  §0.210 — a deal with no link the later live account of its name, or,
  for a name only merged-away accounts have, their one survivor.
  Recommended: each matches live records first.
- **A merged-away account's rail says nothing of the merge, and four
  routes still open one** — **DONE in §0.382** (its rail says "“X” was merged into “Y”" and opens Y, never edited; the Contacts tab's route closed by id in §0.339; Open existing and Back follow the merge; the chip's fallback lands on the rail that says so — guide §18b196; the task rail's stack pop waits for Jeff, "Left by §0.382" (c)) (the maps, 16 Oct; the cleanup batch's design,
  18 Oct, P28; re-read 23 Oct; read in code, not run): the rail takes its
  account from the app's whole list (AccountRail.jsx:167) and draws it as
  live, with Edit (:607-610) — nothing in the file asks whether the
  account it shows is merged away (no `isMergeArchived`, `mergeArchived`
  or `mergedIntoId`; its `unarchived` and `standsFor` read the lists it
  shows). Since §0.209 the header search opens none itself: a name only a
  merged-away record has is one row naming its survivor, which opens that
  (`mergedInto`, AppHeader.jsx:472, :483), or, when the list holds no one
  survivor, a line that opens nothing (:48-50). Four routes still open
  one: the Contacts tab's company card "Open account" (`matchedAccount`,
  ContactsTab.jsx:365-368, the first account of the company's name among
  every account; the button :521-528); the account rail's "Open
  existing" (`checkDuplicate`, AccountRail.jsx:316-339, among every
  account, called at :385-388; the button opens the first match, :648);
  the contact rail's Company chip, whose fallback opens the merged-away
  account itself when `survivorOf` finds no live survivor in the caller's
  list — a rep's scope, or a chain that loops, runs past five merges or
  names none (`linkedAccount`, railLinks.js:87, `survivorOf(acc,
  accounts) || acc`; pickLink.js:64-75; ContactRail.jsx:398-404); and
  `openAccountRail` (App.jsx:1706; the context's `setViewingAccount`,
  the header search's too — :1806, :1964): it stacks the opened
  account's `parentAccountId` unchecked, so ← Back
  (AccountRail.jsx:455-470) — and ×, Escape or the backdrop
  (`closeRail`, :432-452) — opens a live account's merged-away parent,
  drawn as live where the list holds it, as a restore can land one
  (below). The first two are also matches by name (above). A merged-away
  contact's rail is as silent (ContactRail.jsx:204, the whole list);
  which routes still reach it is not re-read here. After the member
  profile page (the design's D10; Jeff, 18 Oct: "Approve; fix the
  list"). Recommended: as filed — "Merged into X", linking the survivor;
  with it, each route follows a merged-away account to its survivor where
  the caller's list holds it live (`survivorOf`), as the chip does.
- **DONE in §0.435**: **A restore can land a live account under a merged-away parent**
  (§0.206's review, 16 Oct — read in code, not run against a database;
  the re-check's render of the Accounts tab over such rows listed it
  nowhere; the rail's half: the cleanup batch's design, 18 Oct, P45;
  re-read in code 23 Oct, not run): a file downloaded before a merge
  holds an account P and its sub-account C; P is merged away and C
  deleted, before the merge or after; restoring the file inserts C with
  P as its parent — backup.mjs inserts with `onConflictDoNothing` (:355,
  :362), so P, still stored, is skipped and kept — and the clean-up
  (`clearStrayLinks`, backup.mjs:500; `_links.mjs` RESTORE_LINKS'
  `parentAccountId`, :121) clears a parent only when it names no row of
  this org (:214, no merge test; the clear :226-228); a merged-away
  account is one. A merge moves its own sub-accounts (merge.mjs:236); a
  restore does not. Since §0.206 C, a live account, is listed nowhere on
  the Accounts tab (App's list is the top level, App.jsx:839-841, and its
  parent is hidden, AccountsTab.jsx:600); the header search
  (AppHeader.jsx:467) and links still reach it. Its rail then names P as
  live: the Parent Account row (AccountRail.jsx:773-780) and the edit
  chip (:691-703) draw P's name from `accountsById`, every account
  (:267), with nothing saying it was merged away (`HIDDEN_ACCOUNT` only
  where the list lacks it), and a save that leaves the field untouched
  keeps it (:382, by design — state §0.198's D12, D16, as the rail's
  comment at :357-361 says). Opened from the header search
  (AppHeader.jsx:483; `openAccountRail`, App.jsx:1706, stacks the
  parent), C's rail opens P's own, a merged-away one (the item above),
  on ← Back (`handleBack`, AccountRail.jsx:455-461) and on its close
  (`closeRail`, :432-438: the ×, :576; Escape or a click outside when
  not editing, :485, :532). THE GUARD names the rail's `accountsById` to
  stay because "no row names a merged-away parent"
  (tests/merged-away-lists.test.mjs:595) — untrue after such a restore.
  None at the census (16 Oct 21:13 UTC; not run since). The file must be
  one kept from before the merge: a download is made fresh from current
  data (backup.mjs:166-178, `collectOrgData`). The same restore can land
  a contact on a merged-away account, as an account merge could before
  §0.218 (3c), which moves contacts' `accountId` by id. Recommended (a functions batch): the restore's clean-up
  treats a parent naming a merged-away account as stray — re-pointed to
  its survivor where the survivor is live in the org and fits the parent
  rule, else cleared and the account made an account, as for a parent
  that names nothing; with it, the rail's Parent Account row and chip
  say when a parent held already was merged away, and the guard's reason
  at :591 names the restore.
- **What §0.207's merge Undo leaves** (its design, reviews and re-checks,
  17–18 Oct; each read in code, or run where said):
  - **DONE in §0.390 (contacts) and §0.391 (accounts)** — each writes the rows
    it logged, and a row linked in between refuses the merge: **the merge's own read-then-batch gap** (the server map; reasoned):
    the merge logs the ids it read and its batch moves rows by predicate,
    so a row linked to the record merged away between the two is moved
    but not logged — its Undo leaves it on the survivor; a row unlinked
    between them is logged but not moved — since §0.207 its Undo leaves
    that one too (it does not hold the survivor's id), counted kept. A
    contact merge differs in part: it moves its tasks' or activities'
    contact only when its read found one there (then by predicate, as
    above), and writes a deal's contacts and a colleague's managers or
    reports by id, each as computed from its read. So a task or activity
    linked between the two when the read found none, and a deal or
    colleague linked between them, is not moved (it keeps the record
    merged away); a list edited between them is overwritten by the
    merge, and its Undo puts back the list as read, not the edit (the
    server map; reasoned from merge.mjs, not run).
  - **DONE in §0.395** (the delete waits for the Undo at the org's lock and asks for an open deal by id in its batch): **A delete racing an Undo** (run by the review's server probe, the
    Undo's batch held mid-flight): a delete of the record merged away that
    reaches it after the Undo's un-archive waits for the batch, then
    deletes the record live, with the links the Undo put back — the
    DELETE's own read-then-write gap (its open-deal check and the tree its
    re-fits use are read before its batch, and its sub-accounts by the
    batch's first statement, before its delete waits on the Undo's lock;
    read in code, accounts.mjs). One that lands first leaves the Undo
    writing nothing (409).
  - **DONE in §0.395 for the accounts** (each queues at the org's lock and is judged again); **a deal linked to the survivor in the instant of the Undo is accepted** (Left by §0.395): **The races the Undo does not ask again** (stated in merge.mjs's
    comments, the re-check's notes or 05's fixer's; not proved): an
    account above the record merged away moved while the batch runs; an
    account added under the survivor after `nothingUnder`'s statement
    read, or a deal linked to it after `noDealOn`'s; a PUT moving the
    record merged away under the survivor that waits on the un-archive's
    lock (the accounts PUT's own check-then-write, older). And one it
    asks, counted short: a deal linked to the survivor between the Undo's
    read of its deals (`dealsOn`) and its batch keeps the survivor where
    it stands (`noDealOn`), every field kept and counted, the deal itself
    not (05's cross-check; I21(f) runs it).
  - **Past merges lists the latest 50 merges of a kind**, with no paging;
    "Showing the latest N merges." says so, and an older merge's Undo is
    reached by its log id alone (a default of Jeff's to veto, §2.4).
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q32): keep the latest 50 of a kind. No change: the screen already says it shows only the latest ones, so no "Show older" button and no search by record name.
  - **A Manager may merge and undo by the API, with no screen** (the
    client map, F5): merge.mjs's role gate admits Admins and Managers; the
    Find & merge pages are in Settings, an Admin's.
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q19): Admins only — the server refuses a Manager's merge and a Manager's Undo, so it matches the screens (Find & merge stays in Settings, an Admin's); nothing on screen changes. Still to build: merge.mjs's role gate, which admits Managers today, narrowed to Admins.
  - **DONE in §0.390**: **tests/hook-deps.test.mjs does not see `deps || {}`** (the client
    map, F7): its guard matches `= deps`, and useMerge.js destructures
    `deps || {}`; harmless while App hands the hook a fresh object each
    render.
  - **Dispatch's lists have no count against a later load** (§0.207's
    design, as amended; re-read 14 Dec): the leads, quotes, price book
    and library load through `readList` since §0.294, the SPIFF claims
    too (App.jsx:432), and coaching notes by their own count since §0.295
    (useCoachingNotes.js:41). Dispatch's eight lists load once when the
    tab mounts, behind a `cancelled` flag (DispatchTab.jsx:6137-6240), so
    none is overtaken today; a merge moves Dispatch's customers' and jobs'
    account and reads neither again (§4.2). Recommended: when they are
    read again after a merge, the generation counter the other list loads
    have (guide §18b100 rule 6).
- **A deal by name alone that a merge's Undo leaves naming a site merged
  away** (Jeff, 18 Oct: "Ship as is, file the edge" — the Undo leaves
  such old deals where they are; §0.207's fifth cross-check, 18 Oct, run
  on the test database where said, else reasoned from the code; re-read
  14 Dec; the first shape — a lifted survivor going back a site with such
  a deal naming it — closed by §0.219, `dealsByNameOn`). The deal rule
  (§0.207; §4.2, D22's edges) keeps a deal off a site by its id, by its
  lift, by its name where the merge renamed it from the name of the
  account merged away (`toArchivedName`), and by the name the survivor
  carries once the Undo is done (`dealsByNameOn`). It never asks where
  the merge left a deal's name as it was, a restore that moves no deal,
  while the survivor's own name, put back, reaches only its deals by id.
  So a deal with no account id — saved before §0.198, or taken since by
  the deals POST with none — can still end on a site by its name, not
  counted:
  - **A merge that gave the survivor the name of the account merged
    away, a site, leaves such a deal naming only that site once the
    survivor's own name goes back** (run: the fifth cross-check's probe
    P1, on 06's code — keptLinks 1: its by-id sibling, the deal the
    account merged away held by id, which the merge moved to the
    survivor, held there by the deal rule and counted; the deal by name
    alone not counted, naming only the site, live; the same before 06).
    Where the merge kept the survivor's own name (its probe P2), such a
    deal stays on the survivor, counted (keptLinks 2): which name the
    merge window picked decides. A fix would need a write the merge
    never made.
  - **Reasoned from the code, not run** (06's fixer): a name for the
    survivor that is neither record's, sent through the API (no screen
    sends one), leaves a kept deal by name alone naming no account once
    the survivor's own name goes back; and where another account shares
    the name of the account merged away, such deals stay on the
    survivor, counted, though a move would not read them as on the site.
  His answer keeps, as built, the deal rule's reach over a site's own
  deals from before the merge (UKG's six are the kind, §2.4): the Undo
  leaves them where they are, off the site (state §0.207). **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q27): accept and close — such deals keep the name they had before the merge, as they do now; nothing to build, and this entry is to be removed. Not chosen: a fix from now on, which needs a
  write the merge never made.
- **DONE in §0.447**: **Restyle LeadImportModal onto CsvImportModal's chrome,** retiring its old
  first-match column matcher. As recorded.
- **DONE in §0.447** (the five CSV imports): **An end-to-end importer test:** a fixture CSV through all six modules.
  As recorded.
- **The invitation import's one-found proof can be fooled by a delete in between** (§0.249, 13 Nov — the round-4 verifier (I4); read in code; theoretical — it needs a deletion in the same moments): after a request answered 201 with an answer that cannot be read, the import reads the roster again and counts a person invited by this import only where they are the one of their request found on it (`unreadOnRoster`, src/utils/importReceipt.js — users.mjs answers 201 when at least one of a request was invited, and a roster row carries no time or inviter). If another Admin deletes the invited person's row before that read, and one other address of the request was held before the import and refused, that one is counted invited and the invited one "not invited", and nothing says the proof failed. Recommended: none unless users.mjs's answer or roster row comes to say who invited whom. Low.
- **A handler's own TypeError reads "Its answer could not be read." without the rows it may have written** (§0.249, 13 Nov — the last pass's verifier (F2), noted, not the batch's; read in code; older): an import handler that throws a TypeError of its own (a bug) is said by `failureWords` — "Its answer could not be read." (CsvImportModal.jsx `runImport`; since §0.249 never the raw message) — but nothing is said of rows the handler may have written before it threw. Recommended: none until a handler is seen to throw one; the counts would have to travel with the throw (`ImportError`). Low.

### 4.8 Other UI

- **§0.320-§0.329 pushed to dev 4 Dec** (`3b04814..da14289`, with their docs; Tests GREEN; `index-BhQWj0v1.js`) after the scoped run over `958a955` (7,784/7,784, "Baseline: green.", each of the 228 suites green alone, 0 stale of 8,545, exit 0, 5 h 07 min; Jeff, 3-4 Dec: "RUN SCOPED HARNESS", "Push dev to origin") — §0.320-§0.329 are on dev, not on prod; they ship inside `8992b24`, whose full run came back GREEN 15 Dec (batch-plan ANSWERS.md Q1; §1 item 7); no dev check owed (§0.320-§0.328 checked on localhost; §0.329 changes no screen).
- **§0.330-§0.333 pushed to dev 6 Dec** (`73eca6e..32c6197`, with their docs; Tests GREEN; `index-DWH5hBDo.js`) after the scoped run over `da14289` (7,647/7,647, "Baseline: green.", each of the 231 suites green alone, 0 stale of 8,690, exit 0, 5 h 29 min; Jeff, 6 Dec: "Run scoped harness", "Push dev to origin") — §0.330-§0.333 are on dev, not on prod; they ship inside `8992b24`, whose full run came back GREEN 15 Dec (batch-plan ANSWERS.md Q1; §1 item 7); no dev check owed (§0.332 checked on localhost; §0.330, §0.331 and §0.333 change no screen).
- **§0.334-§0.348 pushed to dev 10 Dec** (`32c6197..8992b24`, with their docs and the harness fix; Tests GREEN; `index-BdqW3u_W.js`; 03:47:24 UTC 11 Dec — 21:47 on Jeff's 10 Dec; Jeff, 10 Dec: "Push") after the full run of 8 Dec on `27a0dd6` (9,067/9,067), the scoped run over `27a0dd6` (9,954/9,955, 7 h 37 min — its one survivor, "contact deals: a nameless contact matches an empty name", a check §0.341 made redundant, fixed in `8992b24`) and the scoped run over `54151b9` (162/162, "Baseline: green.", each of the 253 suites green alone, 0 stale of 10,050, exit 0) — §0.334-§0.348 are on dev, not on prod; the deploy of `8992b24` built 126 functions and nine schedules, Pipeline alerts every 15 minutes. Its dev check, the rep path as Karen, PASSED 12 Dec (Accelerep QA, Jeff's Chrome; 52 checks from the sections and code, all as written, nothing written; the state header). Not on dev: the alert job's run — dev runs no scheduled job (`JOBS_ENABLED` off by design since §0.103; read 12 Dec as Jeff, Admin: `job-status` `enabled: false`, the `pipeline-alerts` heartbeat frozen at 9 Sep 17:00:41 UTC). **Owed after the prod ship:** salespipelinetracker.com's Settings → Connected apps / Workspace Health, Pipeline alerts as an Admin — "Last ran Nm ago · ok" within 40 minutes, no stall, and its finished passes every 15 minutes. **Shipped 15 Dec; the job's passes read in the database at 23:15 and 23:30 UTC, each ok** — the tile itself not looked at (Jeff's look). Before the ship, a full run on `8992b24`, which no full run had graded whole — GREEN 15 Dec, 10,072/10,072 (§1 item 7) (corrected 14 Dec: this line said the full run stood for the prod ship "on Jeff's word" — copied forward from the 2 Dec ship, where it meant the ship waits for his go; it recorded no waiver).
  For `8992b24`: its full run came back GREEN 15 Dec (10,072/10,072, "Baseline: green.", none HUNG, exit 0; decided 14 Dec, batch-plan ANSWERS.md Q1) — §1 item 7.
- **Server writes that can answer a 500 after they committed** (**its Dispatch findings that the plan's steps 102 and 103 name are DONE in §0.445**, but one, left on purpose: a Hold with nothing to change says "held", since the crew stored is then the crew held) (the unknown-save census, 18 Nov — docs/design/unknown-save/census-D.md §2C and §5; read in code, re-read where marked; not this batch): documents create, new version, restore and delete run as separate statements (documents.mjs:359-371, 384-389, 406-411, 496-498); the invoice mirror runs as its own step; every dispatch POST and PUT writes, then re-reads in a separate SELECT (answering from `.returning()` would close it); the account and contact merges re-read after the batch. No unique index stands behind one job per quote (one job a quote is held by a lock since §0.441), one live invoice per job, or one `(document, v)` — a retried new version stores a duplicate `v`. automations DELETE of an unknown id answers 200. The client's unknown-save rule says may-have over each; the server fixes are their own. Recommended: the documents and invoice writes in one `db.batch` first. Medium. — **the documents and invoice writes done in §0.267 (BUILT 19 Nov; Jeff: "Server atomicity")**: each write one batch, the job's mirror read in SQL inside it; a delete's files after its rows. Still open: the dispatch re-reads — **done in §0.268 (BUILT 19 Nov; Jeff: "Dispatch re-reads")**: every Dispatch write answers from its own write, a job's delete one batch — quote-to-job — **done in §0.269 (BUILT 19 Nov; Jeff: "Quote-to-job atomicity")**: the customer it makes, the job, its lines and its history one batch, the job answered by its insert — the merges' re-read — **done in §0.270 (BUILT 19 Nov; Jeff: "Merges' re-read")**: each merge answers its survivor from its own batch — the automations DELETE of an unknown id — **answered in §0.271 (BUILT 19 Nov; Jeff: "Fix the class")**: its 200 is the house rule (a Delete pressed again after a lost answer finishes quietly) and stays; the class it pointed at was the opposite — twelve delete-like paths answering a press after one that landed with a refusal in words — each now says "gone already" with a code the screen reads as done — and the unique indexes (a schema change on the shared database — Jeff's decision). Found in §0.271: (1) **DONE in §0.441**: a quote Send back on a Draft the rep withdrew that still carries an earlier send-back note in the same words reads as a send back that landed — the quote as stored is that Draft with that note; only the repeated notice to the rep is not sent (Low; a marker of the last move would tell them apart); (2) a stale second tab's Delete of an account, contact, deal, activity or task gone since says "not deleted" and puts the row back — their 404s carry no code (the census's latent cases; Small) — **answered in §0.273 (BUILT 19 Nov; Jeff: "Stale-tab CRM deletes")**: each DELETE's 404 says `gone`; the row comes off, nothing said, never in the Undo; ids sent encoded; a Delete under its own Undo not sent. Found in §0.273 (read in code, not fixed): (1) the ownership check reads the owner, then the delete runs with no owner in its filter — a reassignment landing between lets a rep delete a row no longer theirs (contacts, activities, tasks; Small) — **answered in §0.275 (BUILT 20 Nov; Jeff: "Delete ownership race", then "Whole class")**: every write a rep's ownership check gates — thirteen, the saves and bulk overwrites too — carries the owner in its own SQL (`ownerMayWrite`; the accounts PUT's batch its claim); a row reassigned since the check is refused 403, the bulk overwrite counting it forbidden; (2) a stale tab can delete a merged-away contact or account (200 — its list holds them), after which that merge's Undo is refused (Small) — **answered in §0.282 (BUILT 21 Nov; Jeff: "Next race finding", "Refuse it" — reversing Q4's "deleting stays as it is" for merged-away records only)**: refused 409 `merged` in words naming the record it lives on in, nothing deleted, while its merge can still be undone (its survivor gone, it deletes as before); the screens read their list again. Found in §0.282 (read in code; (a) and (b) **DONE in §0.389**): (a) a press deleting both a survivor and the record merged into it deletes both, and its Undo re-POSTs the latter as a live record without its merge mark (§4.2's restore gap); (b) a stale tab's save (a PUT) of a merged-away contact or account lands on a record no list shows — not traced (Low); (c) the Admin's `clear=true` still deletes merged-away records with the rest (by design: a direct request no screen sends); Found in §0.283's review (read in code, not fixed; pre-existing): (a) the contact rail's Save (ContactRail.jsx handleSave) awaits its duplicate check and then calls `handleSaveContact` with no org check — a writer in another file, which tests/late-answers.test.mjs cannot see (it reads a file's own writers only) — so a switch in that window would create a new contact with no Company in the org switched to (one skeptic stood, one refuted: the rail's backdrop covers the org switcher while it edits; a keyboard path and another tab's switch not traced) (Small); (b) the documents link and unlink loops (DocumentLinkPicker.jsx done(), RecordDocuments.jsx unlinkHere/linkExisting) send each next request with no org check — the server scopes each by org, so after a switch each 404s and nothing is written, but the rest of the last org's unlinks are dropped unsaid (Low); (c) the scan's writer list is per file — a cross-file read (the hooks' writers handed through useApp) would find (a)'s class (Small) — **(a), (b) and (c) answered in §0.284 (BUILT 22 Nov; Jeff: "Next race finding")**: the scan follows a writer a screen takes from `useApp()` or App from a hook (`hookWriters`, `contextWriters`, `takenWriters`); run over src it found exactly these four points, each now stopped at a switch, nothing said on the new org's screen — the rail's Save after its duplicate check, the picker's Done (and before its `close()`), Unlink here, Link existing. Found in §0.284 (read in code; **(i) and (iii) DONE in §0.448**): (i) following shared-state sets through a local helper adds three late points — DocumentUploadRail.jsx submit's `close()` (after an upload, which never settles once the org has changed), useCoachingNotes' `reload()` and useDocuments' `report()` (each checks the org itself) — none harmful today; the scan does not follow them (Low); (ii) the contact save's `contactModalSaving` (useContacts.js) is plain state, not org-bound: a save out at a switch holds the new org's contact rails ("Saving…", Save, Discard, × and Escape) until its answer, whose `finally` then clears it on the new org's screen (pre-existing; Low); (iii) useDocuments' `createDocument` and `addDocumentVersion` are outside the scan's writer set — they send through documentsStorage's uploads, handed `dbFetch` — safe because those never settle once the org has changed; a change there would go unseen (Low); (3) a `gone` is true when sent, but another tab's Undo or a stale edit's upsert (the accounts PUT) can bring the id back moments later — shown gone until a reload (Low); (4) the contacts Admin clear sends `clear=true` when the ids pressed are the whole list as loaded, wiping rows another tab made since, which its Undo cannot bring back (Medium — a delete wider than what was pressed) — **answered in §0.274 (BUILT 19 Nov; Jeff: "Fix contacts clear")**: every contacts Delete sends the ids pressed; no screen sends `clear=true` (the server's stays, Admin-only, for a direct request); (5) the activity and task Undo re-POST resets the created time and stamps the owner again (Low). Found in §0.275 (its review workflow, read in code, not fixed — each a check on a read, then a write with no owner in its filter, outside the six CRM files and each its own ownership rule): (1) the SPIFF claim PUT checks the rep's name and the claim's pending status on a read, then writes the whole row built over that read with only the id and org in its filter — a Manager's approval or a reassignment landing between is written back to pending or to the rep (spiff-claims.mjs; Medium — a rep's save undoes a Manager's approval) — **answered in §0.276 (BUILT 20 Nov; Jeff: "Fix SPIFF claim race")**: a save writes only what it names; a rep's only while the claim's rep and status are as the check read them; a Manager's Approve or Reject only while the claim is in the status the list showed (`fromStatus`; 409 in words, the list read again); (2) a quote's Accept checks the deal's owner (dealAccess) on a read, then writes the deal's ARR and the quote with no owner in either filter (quotes.mjs syncToOpportunity; Small) — **answered in §0.277 (BUILT 20 Nov; Jeff: "Quote Accept + email")**: every quote save is one batch behind the quote as read and its deal's claim, the value with it; a create behind the deal's claim; (3) a technician's job update checks their assignment on a read, then updates the job, writes its history and notifies the customer with no assignment in the filter (dispatch-jobs.mjs; Small) — **answered in §0.278 (BUILT 20 Nov; Jeff: "Next race finding")**: the write carries the job's last edit as read in its own WHERE; a miss read again — 404 off the job or gone, 409 `already` with the job when it holds what was sent, else 409 changed; every missed write's answer awaited (the review, twelve sites). Found in §0.278 (read in code, not fixed): (a) the dispatcher's own PUT decides its history's from-status and the customer notice's before on its read, and writes with the id alone — two dispatchers' moves in the same moment record a move from a status the job no longer held, or a notice twice (Low) — **answered in §0.285 (BUILT 22 Nov; Jeff: "Next race finding", "Notice trail and status link")**: the office's write reads the job `for update` in its own statement (`officeWrite`) and decides history, notice and audit on the job it replaced; the notice's link minted only where none is held, its trail appended as stored. Found in §0.285 (read in code; the map and the review): (i) the screens send their whole copy — Dispatch reads its jobs once, the Jobs editor sends every field on every Save, so a screen behind another member's change writes its old status and schedule back (a backwards move, a second confirmation) — **decided (Jeff, 22 Nov: "Do your recommended")**: every Dispatch save sends only what it changed, a status move naming the status it moved from, refused if the job moved since — **answered in §0.286 (BUILT 22 Nov)**: `src/utils/jobChanges.js`, the server's `missedOfficeJob` ('stale' / 'already' with the job); (ii) Schedule now, Hold, Mass-schedule and the time-off unassign update the board but not the copy the Jobs editor reads, so a job scheduled then opened and saved goes back to unscheduled (read in code, not seen in the browser) — **answered in §0.286**: one adopter (`adoptJob`) into both copies, `keepSent` for an unreadable answer. Found in §0.286 (read in code; its review and test agents): (a) a time edit in the Jobs editor, or a duration edit on a job with a start, sends the appointment group from the editor's draft with no check like fromStatus, so a reschedule another member made since it opened is written back, and the customer confirmed for the old time (pre-existing — every Save sent it before — narrowed; Medium: a `fromAppointment` held like fromStatus would close it) — **answered in §0.289 (BUILT 23 Nov)**: every Dispatch press (Schedule now, Hold and Release, Mass-schedule, the time-off unassign, the week drag) names the time and the crew its screen saw, and the Jobs editor the time when it sends any of it, the length or the status 'scheduled' — held in the write's locked read; found there (its review and test agents): (1) a New Job sent again with its held id is a full-row upsert that checks no status, time or crew — a create whose answer was lost, pressed again after another member scheduled the job, writes it back (pre-existing; Medium) — **answered in §0.290 (BUILT 23 Nov)** for the job, the customer and the location: a create sent again is answered 'idInUse' with the record as stored; left there: (a) the same upsert in technicians, vehicles, equipment, schedule blocks and service plans — a technician's resend unlinks a login linked since, a unit's clears a check-out (Medium; plan visits and job line items are upserts by design) — **answered in §0.291 (BUILT 23 Nov)**; left there: two old-list entries of one id, the first already in the tables, say nothing was missing (Low); text typed into a vehicle, unit or plan form while its Save is out is dropped when it lands, or when its press is answered with the record and nothing was typed before it (pre-existing; Low); those panels left while a press is out say nothing of its answer (Low); (b) **DONE in §0.444**: New Job's ids are keyed by what it sends: a press corrected after a lost answer makes a second job, or customer (pre-existing; Low); (c) a create cut off between its insert and its audit leaves no audit row (Low); (d) a customer edit sends its whole draft, and the Jobs editor sends its address on every Save, so a stale form writes another member's edit back (pre-existing; Low); (e) **DONE in §0.444**: the first address New Job makes for a customer an earlier press made is marked its default, even beside one another member gave it since (pre-existing; Low); (f) a job create takes invoiceAmount, invoiceStatus and invoicePaidAt from a body (pre-existing; no screen sends them; Low); (g) a refusal after a press that may have landed still says "was not created" (Low); (h) text typed into the customer form while its Save is out is dropped when it lands (pre-existing; Low); (i) that form's `overStored` judges field by field, so another member's half of an address can show beside the member's own, saved only by their Save (Low); (2) the Jobs editor, refused over another time, does not say a time typed WHILE its Save was out was dropped, and says "choose yours again" when the member had typed the very time now stored (new in §0.289; Low, run); (3) Mass-schedule reads its status from the board and its time and crew from its plan, so a job whose status alone moved on the board while the plan was open is put to scheduled (pre-existing; Low); (4) the units a job reserves (assignedEquipmentIds) are not in what a save names (pre-existing; Low); (5) a Schedule now, hold, Mass-schedule, time-off unassign or editor Save whose answer proved nothing leaves its base as it was — the same press again is answered 'already' when it had landed, a different next press is refused as stale, the member's own change said as another's (new in §0.289, nothing written; Low); (6) a moved status still says "it changed since you opened it" on the board, the week drag, Mass-schedule and the time off, which opened nothing (Low); (b) a hold or time off with nothing to change sends nothing and says done, though the server may have moved the job since (Low); (c) a landed editor Save calls `setSelectedId` with the saved job's id, so a member who picked another job while it was out is taken back to the saved one (pre-existing; Low); (iii) **DONE already, in §0.290** (its test widened by §0.444): a New Job sent twice at once writes "Job created" twice and the second's number over the first's (Jeff left it filed; Low); (iv) the held-link exemption (checkLinks) still decides on the PUT's read — a crew member removed and deleted between the read and the write is written on (pre-existing; Low); (v) a DELETE landing after the office's write leaves its history row (no foreign key), sends its notice and answers the job gone (pre-existing; Low); (b) a technician may set any of their allowed statuses from any status (`TECH_STATUS_ALLOWED` checks the target, never the move) — a direct request completes a cancelled or unscheduled job, and the job card, which never reloads its jobs, keeps its old buttons after a 409 'changed' so a second press does the same (Small — check the move against the screen's `TECH_NEXT`; the review) — **answered in §0.281 (BUILT 21 Nov; Jeff: "Next race finding")**: one rule for the card and the server (`techMoves.js`); a move not from where the job stands, or a status kept that the job does not hold as pressed, is a 409 `stale` with the job, which the card shows; (c) TechnicianView defines `Section` inside the component (the house rule): every busy flag re-renders a new component, so each card closes after its Save, its open state and any words it said lost (seen in the browser check; Small) — **answered in §0.281**: `TechJobSection` at module scope; a press leaves the card open, its notes and words kept (seen in its browser check). Found in §0.281 (read in code, not fixed): (1) a card that changes list on a refusal (a job completed since moves to "Recently completed") is still a new card there — its words lost (Low); (2) the technician's jobs are read once — a dispatcher's change reaches the card only by a refusal or a reload (Low — a refresh on focus would do); (4) the quote email checks the deal's owner on a read, then emails the customer and moves the quote to Sent with no owner in the filter (quote-email.mjs; Small — the email cannot be taken back) — **answered in §0.277 (BUILT 20 Nov)**: the send claimed before the email, on the quote as read and its deal's claim; a failed send puts it back. Found in §0.277 (read in code, not fixed): (a) the Quotes screen's Save sends the whole quote as its form holds it (useQuotes `{ ...formData }`), so a screen loaded before another save — an approver's, a second tab's — puts that save's changes back; the server's claim guards its own read-to-write window, not the screen's copy (Medium — the screen would send what it saw, as §0.276's `fromStatus`, or only what changed) — **answered in §0.280 (BUILT 21 Nov; Jeff: "Next race finding", "Refuse if changed", "Keep editor open", "Remove the button")**, wider than filed (a stale Save draft's status was a move — it undid approvals and withdrew submissions; a stale Withdraw, Approve or Send went over changes): every quote handed out carries its stamp and every press names it — a quote changed since is a 409 `stale` with the quote as it stands, nothing written, an earlier press of the caller's that landed `already`; the line editor sends only what changed and stays open when refused; Save draft is gone. Found in §0.280 (read in code, not fixed): (1) **(1) to (4) DONE in §0.441** — the line editor unmounts when the Build view or the sub-tab changes — its typed work lost, a held one's too (the review; Low); (2) a New version is built from the screen's copy of the highest version, its lines and terms sent in the create — a tab loaded before another tab's change copies the older lines (Low — the server could copy from the version as stored); (3) missedQuote's `already` for a move inside the save's own window (§0.277) reads the status alone — another member's same move in that moment is said as done (milliseconds; Low — `pressLanded`'s caller check would do); (4) a stale refusal is said twice, in the tab's banner and in the editor (wording; Low); (b) **DONE in §0.441**: a quote email Resend took whose answer could not be read (a thrown fetch after the send) puts the quote back to unsent though the customer has it (Low); (5) a lead request's cancel checks it is pending on a read, then deletes with no status in the filter — one a Manager approved between is deleted, its history with it (lead-requests.mjs; Small) — **answered in §0.279 (BUILT 20 Nov; Jeff: "Next race finding")**, read as the file's class: a cancel and a deny only while the request is pending, in their own WHERE; an approve one batch claiming the lead (first), the request and the requester, then assigning, approving and denying the siblings; a miss read again and said in the checks' words (`missedRequest`). Found in §0.279 (read in code, not fixed): (a) the request POST checks the lead is unowned and the caller has no pending request on it on a read, then inserts with no claim — a lead assigned between gets a pending request (its Approve then refused "already assigned", a Deny clears it), and two presses with different ids at once can both insert: no unique index on a rep's pending request for a lead (`lead_claim_requests` holds only its org index; Low — an index is a schema change, additive); (b) ~~the manager's Approve or Deny refused because the other press resolved the request differently (409 "already <status>", no `already` code) says the server's words but leaves the request drawn pending with its buttons until a reload (Low; the review refuted it as a defect 2-0 — the words say what it is)~~ **DONE in §0.373** (the request shown as stored). Pinned, not changed: a single PUT on a row deleted since its read writes it again (its upsert's insert arm) — (3) above, now staged by tests/integration/owner-race.itest.mjs; the accounts PUT alone refuses it (its claim). Found in §0.267: Void's confirm button reads "Delete" over a status change that keeps the invoice (DispatchTab InvoicePanel `voidIt` → `showConfirm(…, go, true)`) — Small, wording — **answered in §0.272 (BUILT 19 Nov; Jeff: "Void button wording")**: read as a class — five danger confirms that are not deletes (the Void, the Audit log's Rotate secret and Remove, the Sales Manager's Remove SPIFF, a product's Deactivate) now name their button; THE GUARD (tests/house-dialogs.test.mjs) parses every confirm. Found in §0.272: (1) those buttons stay red — **decided (Jeff, 19 Nov: "Keep red")**: a danger confirm's button is red whatever it names (a Void, Rotate, Remove, Deactivate, Discard); the style guide's red is for delete and danger confirms; (2) **DONE in §0.441**: dead code: QuotesTab's `handleDelete` ("Delete this product?") has no caller (the Price Book draws no Delete), and useQuotes' Deactivate confirm is never reached (`handleDeleteProduct`'s one caller passes no `showConfirm`) — remove when next touched (Small).
  **Decided 15 Dec** for the New Job sent twice at once (§0.285's (iii) above; Jeff: "A"; batch-plan ANSWERS-2.md Q94): fix it then — fixed as part of the New Job rebuild, no longer left filed. Waits on: the batch plan's step 101 (New Job in one transaction and dispatch customers).
- **DONE in §0.406**: **The invitations' all-failed 400 holds Send even when every row was simply invalid** (found in §0.264, 18 Nov — the unknown-save rule's Part 5; re-read 14 Dec): users.mjs answers a batch of invitations 400 when every row failed, with only `errors` and no top-level words (:961-963, `{ invited, errors }`), so the screen cannot tell rows that were simply invalid from rows that may have gone, and holds Send. A server marker on the rows that may have gone would tell them apart (a decision).
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q50): yes, mark the rows — each failed row says whether an invitation might have gone out; if none could have, the screen shows each row's reason and leaves Send usable. Waits on: the batch plan's step 59 (Members server).
- **DONE in §0.432**: **Backups' "Backups stored" and "Total size" read a list the server cuts** (found by §0.353, 14 Dec; re-read 14 Dec): src/Tabs/settings/data/BackupDetail.jsx `stored` reads the backup GET's list, which the server cuts at 500 rows newest first (backup.mjs `LIST_LIMIT`), every kind counted toward it and nothing said when it is reached. The schedules make at most 180 in the 90 days a snapshot may be kept (Every 12 hours); past 500 needs some 320 more manual, failed or restore rows in that window. Recommended: the GET hands out the stored count and size of every row, or says when it cut.
- ~~**Leads' Distribute Leads rail counts a deactivated member as a rep, and its Auto-assign can hand them leads** (split 14 Dec by the batch plan from Reports' half, done in §0.361; read in code 14 Dec): the rail's reps are every member with an id and a name who is not ReadOnly (src/Tabs/LeadsTab.jsx `reps`, :1168-1173) — never `active`, and Admins, Managers, Dispatchers and Technicians among them; the rail draws them lightest first, and Auto-assign all (`DistributePanel`) hands the pool round robin over every one. Waits on the Leads batch (the batch plan). Medium.
  **Decided 14 Dec** (Jeff: all recommended; batch-plan ANSWERS.md Q12): the rail's reps are active members in a rep role (`repsInScopeOf`'s rule) — Auto-assign hands leads to neither a deactivated member nor an Admin, Manager, Dispatcher or Technician.~~ **DONE already, in §0.366** (active, joined Sales Reps and the members who already own a lead, Jeff's Q3; found re-reading for §0.373).
- **DONE in §0.444** (every member added is asked about and named): **Dispatch's override audit names only the shortlist's blockers** (found by §0.353, 14 Dec; read in code): DispatchTab.jsx `overridden` is the 5-technician shortlist's pressed-past blockers; a held crew (§0.115) seeds the added crew from the job's stored crew, which can hold a technician off the shortlist. Not read through: whether such a technician's blockers are asked ("Assign anyway?") or recorded elsewhere at Schedule now — an open question.
- ~~**The quote PDF's date is the server's day, not the org's** (§0.235's
  review, 9 Nov; the function host's timezone not read): the footer's date
  is `new Date().toLocaleDateString('en-US', …)` on the host
  (`netlify/functions/_quotePdf.mjs`). If Netlify runs functions in UTC, a
  quote downloaded in a Chicago evening is dated the next day. Whether an
  org's timezone is stored anywhere was not read; the browser's date sent
  with the request is the other way.~~ **DONE in §0.425** (the day of the screen that asked).
- **The quote PDF prints text outside WinAnsi as other glyphs** (§0.235's
  review, 9 Nov, rendered): an emoji prints as Latin letters ("Thanks 😀"
  → "Thanks Ø=Þ"); CJK notes print as Latin glyphs and never wrap (pdfkit
  measures each as zero wide), running off the page's right edge. An em
  dash and "é" print right. pdfkit's standard fonts hold no more; the fix
  is an embedded Unicode font — with the brand look (§3.5).
- **The quote PDF draws the org's name, the status, the figures and the
  footer without `printable`** (§0.235, 9 Nov): a tab or control
  character in the org's display name would garble its run, as one did in
  the notes. The notes, product names, quote name, address lines and meta
  values are covered (`_quotePdf.mjs` `printable`).
- **DONE in §0.442**: **The quote PDF and email do not mark an untaxed line** (§0.241, 10 Nov): a quote with a rate taxes only its taxable lines and the Tax row says the rate, but neither document says which lines it left out — the version compare has a NOT TAXED pill (QuotesTab.jsx:519); the PDF (`_quotePdf.mjs`) and the email (quote-email.mjs) nothing. Recommended: a "Not taxed" mark on the line where the quote has a rate and is not exempt. Low.
- **DONE in §0.442** (dropped; Q90 A): **A quote PDF landing after another quote was opened still downloads** (§0.246, 11 Nov — Part 7's build; read in code): within one org, a Download PDF answered after the member opened another quote still downloads its file, named for its own quote (the name taken at the press); a PDF not made is said only when its quote is shown again (`pdfError.quoteId`). After an org switch nothing downloads or is said. Guide §18b125 rule 9's "an answer for a record no longer shown writes nothing and says nothing" may call for dropping the file too — Jeff's call. Low.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q90): drop it — a PDF whose quote is no longer the one on screen is discarded silently, as other late answers are. Waits on: the batch plan's step 98 (Quote PDF, email, Price Book, quote templates and invoices).
- **The average discount DONE in §0.441 ("% off list" counts the deal discount); the margin gone in §0.442** (Jeff, 23 Dec: "Take them off"): **Est. margin and the average discount leave out the deal discount** (§0.241's review, 10 Nov; older than §0.241): the tab's `calcLineTotals` (QuotesTab.jsx:104-112) works both from the lines' subtotal (`netTotal = t.subtotal`), so a quote with a deal discount shows a margin and an "N% off list" above what it earns. The totals block's rows include the deal discount since §0.241. Recommended: work both from `totalValue`. Low.
- ~~**Day words from 24-hour spans** (the save cleanup design's OUT, 10 Nov; as recorded): AdminView, AuditDetail, BackupDetail's `fmtWhen`, ExportDetail, ApiKeysDetail and TasksTab's `fmtAgo` say "yesterday" or "N days ago" from a span of time rounded to days, not from calendar days (§18b123 rule 1's class, for words). Recommended: `calendarDays` where a day is said. Low.~~ **DONE in §0.427.**
- ~~**Home's "completed this week" compares an instant's text with a day** (the save cleanup design's OUT, 10 Nov; read in code): src/Tabs/HomeTab.jsx:476-479 takes `t.completedDate || t.updatedAt` and compares the text with the week's first day (`comp >= weekStartStr`) — an `updatedAt` instant compares by its UTC day. Low. Beside it, not read: the format of Dispatch's certificate `expiresAt`.~~ **DONE in §0.427** (a certificate's last day too).
- **DONE in §0.437** (the page no longer describes endpoints a key cannot open): **The API docs on quotes** (the save cleanup design's OUT, 10 Nov; read in code): public/api-docs.html:914 says the quotes PUT "Upserts by `id`"; its status list (:827) names Draft, Sent, Viewed, Accepted and Declined; :832's "dealDiscount … (0–100)" is true since §0.242. Recommended: correct the two with the next API docs pass. Low. **Since §0.250 (14 Nov):** the quotes PUT's sentence is corrected — "Updates the quote with this `id`. A quote this organization does not hold is a `404`: a PUT never creates a quote (create one with POST)." — and a quote's `createdBy` is "Set by the server", the create's example sending neither it nor `quoteNumber` (a note says the server issues the number); the status list stands. The same wrong claim stands on four more PUTs (the review's behavior and rule lenses; read in code; older): opportunities (:503, "Upserts an opportunity by `id`", with an "Upsert behaviour" callout, :504, "If a record with this `id` doesn't exist, it will be created"), accounts (:632), contacts (:719) and leads (:796), each "Upserts by `id`" — while each PUT answers 404 for an id the organization does not hold (opportunities.mjs:567, accounts.mjs:380, contacts.mjs:213, leads.mjs:223). Recommended: the quote's sentence on each, the callout dropped, with the next API docs pass. Low.
- **DONE in §0.437** (the page no longer describes the endpoint: an Admin manages webhooks in Settings): **The API docs on webhooks leave out keys the server sends** (§0.247, 12 Nov — the second review's verifier, "a docs-completeness note for the next API docs pass"; read in code): §0.247 put the right `webhooks` / `webhook` / `{ success: true }` keys on public/api-docs.html, but it does not name the GET's `supportedEvents`, a row's `createdAt`, `updatedAt` and `secretMasked`, or the PUT's `rotateSecret`, answered with `newSecret` (netlify/functions/webhooks.mjs). Recommended: add them with the next API docs pass. Low.

- **DONE in §0.413**: **The document link picker says "Opportunitys" and "Activitys"**
  (§0.209's browser check, 23 Oct; read in code): its type pills and its
  group headings append "s" to each entity's label
  (DocumentLinkPicker.jsx, `${ENTITY_META[t].label}s` and
  `{ENTITY_META[type].label}s`). Recommended: a plural per type in
  ENTITY_META (documents/atoms.jsx).
- **The Accounts tab's search finds top-level accounts only** (Jeff's
  look at UKG after the forty-second ship, 17 Oct; read in code; older
  than §0.206): it filters the tab's own list, the app's top-level
  accounts (AccountsTab.jsx:657-668 — name, vertical, owner, rep), so a
  sub-account is never found by its name there — "Resinall", a business
  unit under "Ergon", lists nothing, though the header search finds it.
  Jeff, 17 Oct: "File it as its own item". Recommended: a search that also
  matches sub-accounts and shows each under its parent (merged-away ones
  left out, §0.206).
- ~~**A refused forecast call is said only on the Team and Admin sub-tabs**
  (§0.205's review, 16 Oct; read in code; older): the Forecast sub-tab
  draws no save state, so a call refused there — a rep removed or re-roled
  in another session, 404 or 403 — flips back to the old figure with no
  word, and its "Not saved — {rep}: …" line shows later on another
  sub-tab; a later success never clears it. Recommended: draw the save
  state above the sub-tabs, and clear an error on the next success.~~ **DONE in §0.371** (guide §18b185 rule 1).
- ~~**The Sales Manager tab has one status line for every save** (§0.204's
  review, 16 Oct; read in code; older for Approve and Reject — one
  handler, `updateClaimStatus` — new for the Delete): a claim's Approve,
  Reject or Delete answering while a SPIFF or commission save is out
  replaces its "Saving…" — which unlocks that card's Save and Cancel
  mid-save — and a claim action's success replaces any save's refusal — a
  SPIFF, commission or quota save's — with "✓ Changes saved" while that
  draft is still unsaved (its "Unsaved changes" label the only sign);
  during a quota save it replaces the line's "Saving…" too, though
  `quotaSending` keeps the quota card locked. Recommended: the SPIFF and
  commission saves their own in-flight flag, as the quota save has
  (`quotaSending`), and a claim's outcome never replacing any save's.~~ **DONE in §0.371** (guide §18b185 rule 1; the cards have held their own lock since §0.228).
- **DONE in §0.441**: **A refused quote save's words follow the user to another org**
  (§0.204's review, 16 Oct; read in code; older): `quoteModalError` is
  App-level (useQuotes.js), cleared only when a quote save starts, with no
  org-switch reset and no dismiss — org B's Quotes banner shows org A's
  last refusal until a quote save starts in B. Since §0.204 a refused New
  version is shown only there. Recommended: reset it on an org switch.
  (`productModalError` was App-level too, read by no screen — removed in §0.242.)
- **Save on an account rail whose account has left the screen's list creates
  a second account** — **DONE in §0.379** (never sent; guide §18b193 rule 3) (the pre-ship sweep; as in prod — which screen can leave
  a rail open on a row gone from the list is unverified).
- **Back from a sub-account's rail to a parent the user can't open** — **DONE in §0.379** (stacked only when the list holds it; a rail on one it lacks says so; guide §18b193 rule 4) — shows an
  empty rail titled "—" (the sweep; as in prod).
- **DONE in §0.397**: **An activity's chip for a contact outside the caller's list reads
  "Unknown contact"** (the sweep; as in prod) — the task rail says "Contact
  not in your list" (§0.198).
- **A task chip with no id** (none stored today, SELECT 12 Oct) is dropped by a
  Save that changes the task's contacts, as before §0.198 every Save did.
- **DONE in §0.397** (drawn as itself, greyed): **QuickLog's kept draft can save a deal its Opportunity list no longer
  shows** (the sweep; as in prod), after a pipeline or view change.
- **DONE in §0.401**: **The profile panel's Email signature box reads blank once the panel is
  opened.** The avatar's click re-seeds the form without the signature
  (App.jsx seeds it on load). A save then sends none and the stored one is
  kept, so nothing is lost, but the box misleads. The fix is one key in
  AppHeader.jsx's avatar onClick (`emailSignature: myProfile?.emailSignature
  || ''`): its own one-line item, after §0.196. Read 11 Oct (§0.196).
- **DONE in §0.401**: **The profile panel's automatic timezone save shows "Not saved".** Each
  click on the avatar (open or close) saves the browser's timezone when the
  stored one differs or is empty (`saveProfile({ timezone })`). Since §0.196
  a refused or failed save shows the red "Not saved — …" alert — for a save
  the member never made — and is undone, so the timezone still differs and
  the next click sends it again: while the server refuses it, the alert
  comes back after every open. Before §0.196 it was only logged. (A
  timezone-only self save is refused for real by a 403 — a caller with no
  roster row — or by the name rule's 409 when the stored First/Last spell
  another member's name (none did, read 11 Oct), or fails on a server or
  network error. Found in the pane check's design, where the fixture
  answers every held write 409.) Recommended: the drift save stays
  quiet and keeps the optimistic timezone, or its alert says it is the
  timezone. Read 11 Oct (§0.196).
- **DONE in §0.398** (Sales Rep is a select since §0.366; the tab tables' filters stay, "Left by §0.398" (a)): **Typed lists still drawn whole, with no cut and no ranking** (§0.194 put
  the matcher on every live typed list that cut, but for the duplicate
  warnings and the @mention below; these never cut):
  - the deal window's Contacts (about 1,500 rows on one letter in UKG, a
    designer's count), "Add to buying committee" (no max height), Site
    Name, Sales Rep (a prefix match);
  - DocumentLinkPicker (every record on an empty query), Reports'
    EntitySelector and AddContactToOppPanel;
  - as recorded by §0.194's review, not re-read one by one: DocumentPicker,
    QuotesTab's two searches, AdminView's settings search, the Leads tab's
    status and rep popovers, CoachingNoteDialog, AuditDetail's actor list,
    AccountsTab's sub-account drawer, ContactsTab's company list, and the
    tab tables' filters.
  - Recommended: the matcher where a list can be long, and G1
    (tests/search-match.test.mjs) taught to fail a typed filter drawn with
    no cut.
- **DONE in §0.399** (the shared portaled field stays, "Left by §0.399" (b)): **The search fields' keys** (as recorded by §0.194's readers): no list
  takes arrow keys, Enter or Escape; Enter in the deal window's Account
  field submits the form; Escape with the activity rail's list open closes
  the rail; the four rail Typeahead copies remain. Log Activity's
  Opportunity list closes on blur since the §0.198 fixes, as the account
  picker's and the task rail's do. Recommended: one shared, module-scope,
  portaled field (guide §16), as its own batch.
- **DONE in §0.398**: **The duplicate warnings cut at three, unranked and silent** (AccountRail's
  and ContactRail's `dupWarning.slice(0, 3)`); "Open existing" opens the
  first. G1 cannot see a list held in React state, so tests/search-match
  names them in G1_BLIND; they are not held. §0.194.
- **The deal notes' @mention matches the start of a name** (the text after
  "@" as typed, which can hold spaces), in the roster's A–Z order, six with
  the count since §0.194. The alternative — any word of the name, ranked
  ("@smi" would find Ann Smith) — is Jeff's to decide: the mention is read
  out of the note as it is typed, so a looser match keeps the list open
  mid-sentence, where Enter inserts a mention. §0.194.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q39): keep start-of-name matching, as today; no any-word match. No change to build.
- ~~**The Leads Cockpit's "Search leads…" is a label, not a field** (a
  `<span>` in CockpitView; the Triage view's search is an input). Read
  9 Oct (§0.194's review).~~ **DONE in §0.373**.
- **DONE in §0.445**: **Four native time inputs in DispatchTab:** they become the house TimeDropdown. Re-read 7 Oct: five sites, AppHeader's digest time the fifth (its own item since 14 Dec, next). Re-read 4 Nov: the four are Work Schedules' time-off dialog's Start and End (DispatchTab.jsx:5114, :5118) and the shift pattern's two (:5201, :5205). Re-read 14 Dec: the same four, now :5387, :5391, :5482, :5486.
- **DONE in §0.401**: **AppHeader's digest time is a native time input** (split 14 Dec by the batch plan from the item above, where it was the fifth site since 7 Oct; re-read 14 Dec): the profile panel's digest time is `<input type="time">` (src/components/layout/AppHeader.jsx:748), saved by `saveProfile({ digestTime, timezone })` on each change. The house rule is the TimeDropdown wherever a time of day is picked (Jeff: "the old time picker I hate"). Recommended: the house TimeDropdown (src/components/ui/TimeDropdown.jsx). Low.
- **Twins are still easy to make** (the map, 11 Oct; not re-read):
  - The account picker's Create checks only the caller's list, so a rep
    can create a second account under the name of one another rep owns.
  - Renaming an account to another account's name runs no duplicate
    check (AccountRail checks only a new account).
    **Decided 15 Dec** for the picker's Create and the rename (Jeff: "A"; batch-plan ANSWERS-2.md Q22): refuse new duplicates — both are refused, in words saying an account of that name exists, when another live account of the org has the name (ignoring case); existing pairs are left alone. Needed for the batch plan's step 44.
    **DONE in §0.378** (20 Dec) for these two: refused on the server in Q23's words, the rail asking its list first.
  - **DONE in §0.447**: The account CSV import, likewise: a Sales Rep's import plans over her
    own list, so a name another rep's account has is a new account (Jeff,
    29 Oct, batch 3's Q2: "Leave it, decide later" — to decide with these).
    So do the contact and deal imports since §0.216: a Company only another
    rep's account has is a new company, an Account only another rep's
    account has refuses a new deal — her own contacts and deals standing on
    such an account are matched and keep their link when the row's Company
    or Account reads as the name they store (guide §18b106 rule 6).
    **Decided 15 Dec** for the imports (Jeff: "A"; batch-plan ANSWERS-2.md Q23), in place of the 29 Oct "Leave it, decide later": refuse the row in words — a row of a rep's import whose name only another rep's account has is refused with words such as "An account of this name exists that you can't open — ask an Admin"; no twin is made, and the rep learns only that such an account exists. Needed for the Importers batch (the batch plan's step 106).
- ~~**With Create off, a partly typed name reads as refused beside the row that
  matches it** (§0.198's pane check, 12 Oct). New Task's Account and an
  account's Parent show the matching row AND the foot "“pane shell chem” isn't
  a saved account. Pick one from the list." while the name is only partly
  typed — true of the text, noisy beside a match. Recommended: draw the foot
  only when no row is listed, or word it as "keep typing, or pick one".~~ **DONE in §0.378** (the foot drawn only when no row is listed).
- ~~**The Leads Cockpit's "···" button does nothing** (no handler). Give it a
  menu or remove it. §0.191 (9 Oct).~~ **DONE in §0.373** (removed; Jeff, 19 Dec).
- **The reminder modal takes the first click on the Reports tab.** §0.140,
  as recorded.
- **AccountsTab layout polish.** As recorded.
- **DONE in §0.403**: **The draggable windows' z climbs for the whole visit** (the mechanism
  critique, 4 Nov; re-read): `_globalZ` (useDraggable.js:24-25) rises by
  one on every `bringToFront` (:126) and is never reset, so after a few
  hundred clicks on windows' headers a window draws above the rails and
  the shortcuts list (11015), against its place in the Escape order
  (`draggable`, 10000); on a phone every window is `MOBILE_Z` 600 (:213),
  under the quick log, the lead form, the merge reviews and the shortcuts
  list. **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q43): the draggable windows keep to a layer band that always stays below the reminder popups (§4.1, "A raised draggable window draws over the task reminders"; the popups are at 10000 and 10001 today, so they move above the band); built in the batch plan's step 57. Recommended for the band: a small one (10000-10099), reset when no window is
  open.
- **19 churn-only inline components** (`npm run check:inline -- --churn`;
  4 Nov — AccountsTab's `Toolbar` made inline JSX in §0.230, as its header
  is; 68 on 28 Oct, 70 on 7 Oct, §9 said 76). AccountsTab's six others
  (`TableColumnHeader`, `SignalView`, `BusinessBookView`, `Lane`,
  `ListView`, `EmptyState`), and ~~Quotes' `BarCell`~~ (moved out in §0.441) are among them (re-read 4 Nov; Reports' seven
  moved to module scope in §0.362, Activity History's eleven in §0.363; counted 16 Dec — the figures below are older). ~~Quotes'
  `MiniBar` (QuotesTab.jsx:1050, inside CatalogTab) is drawn nowhere — dead.~~ (removed in §0.441). SalesManagerTab's SubTabs, TeamTab and
  AuditTab are among them, per §0.84, and AppHeader's `ST` (AppHeader.jsx:705;
  its search results' `GH` and `RR` went with §0.209; the New User window's
  `Toggle` with §0.366); and Reports' `PanelB` (ReportsTab.jsx:1293) and
  its six `PanelD` (:2773, :2959, :3213, :3411, :3596, :3861 — the same
  panel declared six times; §0.213's read). Opportunistic. (Named again
  by the refusal sweep's OUT, §0.245, 11 Nov; and by §0.246, 11 Nov —
  `BuilderHeader` still declared inside SavedReportsTab, its refusal line
  given a Close there; the note §0.246 added, `SaveRefusalNote`, is
  module scope.)
  Reports' SavedReportsTab declares its preview primitives inside itself
  (`AvatarS`, `MiniBar`, `MiniBarH`, `MiniLineS`, `MiniStackedS`,
  `MiniFunnelS` — ReportsTab.jsx:2647-2669; the save cleanup design's
  OUT, 10 Nov), against CLAUDE.md's frontend rule.
- **DONE in §0.442** (Q92 A): **A quote template's starting blocks are cut off at 260 px and never
  scroll** (§0.213's read, 28 Oct; read in code, not seen in the pane): a
  blank template's "Starting blocks" list (QuoteTemplatesDetail.jsx:355,
  `BlankRequiredBlocks`) sets `maxHeight:260, overflowY:'auto'` and then
  `overflow:'hidden'` in one style; React sets the keys in order, so the
  list clips and never scrolls, and its eight rows — the five required
  (`REQUIRED_BLOCKS` :333) and three optional (:340) — come to about
  416 px by arithmetic. Recommended (Jeff's call — the window grows): drop
  the max height and the scroll, keeping the radius and the clip.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q92): let it grow — the height cap is removed, so the list shows all eight blocks (about 416 px). Waits on: the batch plan's step 98 (Quote PDF, email, Price Book, quote templates and invoices).
- **DONE in §0.417**: **The Audit log's filters draw a panel inside a panel** (§0.213's read;
  read in code, not seen in the pane): `PolicySelect`
  (security/shared.jsx:142-144) wraps its children in a `DropdownPanel`
  (:76), and the three filters hand it dropdowns that each draw their own
  (audit/AuditDetail.jsx:35, :58, :77, through :519-521) — a double border
  and shadow, and by CSS rules an inner panel 10 px wider than the outer's
  content box, so a horizontal scrollbar on every filter. And
  `cloneElement` hands each child an `onClick` (:143) the dropdowns do not
  take, so picking a filter may not close the menu. Recommended:
  `PolicySelect` draws its children in its fixed box alone; then try the
  close in the pane.
- **DONE in §0.447**: **The lead import window's resize handles lie outside it** (§0.213's
  read; read in code, not tried): LeadImportModal.jsx:385 draws
  `<ResizeHandles>` after the window's box has closed (:384), its sibling
  in the fragment, so they are placed against the page, not the window,
  under the click catcher (zIndex 9999, the drag hook's `zIndex - 1`; the
  handles' own is 10) — its corner resize is likely
  dead. Recommended: move them into the window, as the New User window has
  them (guide §18b103 rule 6), and try it in the pane.
- **DONE in §0.403**: **The New User window's "Failed to Save User" dialog opens under the
  window** (§0.213's second review; read in code, and in headless Chromium
  with the real window bundled from the source — not seen in the pane; as
  before §0.213): the dialog (UserModal.jsx:70) is fixed at zIndex 9999,
  and the window is drawn at the drag hook's 10000 (useDraggable.js:33,
  :216-217), its click catcher at 9999 after the dialog in the page — so
  the window covers the dialog (the probe's `elementFromPoint` at the
  dialog's centre returned a label of the window), and a save's refusal is
  not seen. Recommended: draw the dialog above the window (a zIndex over
  the hook's, or through the hook's own top), then fail a save in the pane.
- **DONE in §0.447**: **The CSV import window's lower-right handle lies over its body's
  scrollbar** (§0.213's read; seen in §0.213's browser check, 28 Oct; as
  before §0.213): the body (CsvImportModal.jsx:590, `flex: 1, overflowY:
  'auto'`) reaches the window's bottom, and the handles (:1142) are the
  window's children, so the bottom-right one (20 px, zIndex 10) covers the
  foot of the body's scrollbar, where its down arrow is — in the pane, the
  window shrunk to 380 px so its body scrolled, `elementFromPoint` at the
  bar's foot was the handle. Recommended: the handles
  in the scroller, as the New User window's (guide §18b103 rule 6), or a
  footer below the body.
- **DONE in §0.403** (to be tried on a phone): **A draggable window refuses a sideways swipe** (§0.213's read; read in
  code, not tried on a device): useDraggable.js's touch guard lets a touch
  scroll only a scroller with vertical room — it reads `overflowY` and the
  vertical movement (:61-71) — else it refuses the touch
  (`preventDefault`, :74), so a sideways swipe on a table that scrolls
  sideways in a draggable window (the lead import's preview, the CSV
  import's preview and invite list) is refused. §0.213 let a touch scroll
  the New User window, whose container had been its scroller (guide
  §18b103 rule 6). Recommended: the guard reads the swipe's axis and the
  scroller's room on it; try both on a phone.
- ~~**The Pipeline list view's sticky header never sticks** (§0.213's read;
  read in code): ListView.jsx's header (:73, `position: 'sticky'`) binds to
  the table card, which scrolls (:394) but never down — its parent is auto
  height (PipelineTab.jsx:887, index.css:1014) — so the header scrolls away
  with the page; the Quarters rail's scroll (:216) never engages either.
  Recommended (Jeff's call): bound the list view's height so the table
  scrolls under its header, or make the header stick to the page.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q16): the list scrolls in its own box — bound the list view's height so the table scrolls under its header inside the card, not the header stuck to the page. Built in the batch plan's step 38.~~ **DONE in §0.374** (its own box; the browser check is step 36's).
- **DONE in §0.401**: **The profile panel runs off a short window** (§0.213's read; seen in
  §0.213's browser check, 28 Oct — Jeff's panel in Accelerep QA, a window
  800 × 600): on a desktop the panel (AppHeader.jsx:563,
  `.spt-profile-panel`) is placed at top 56 with no bottom and no max
  height, and its tab body scrolls within 560 px (:605), so the panel was
  775 px tall, its foot at 831 px — 231 px below the window's — and
  nothing brings it up. Recommended: a max height on the panel
  (the window less its top), the panel clipping and its tab body taking
  the flex share (guide §18b103 rules 3 and 7 — the guard names the panel
  for its auto height, and its harness entry pins that).
- **DONE in §0.403**: **The notices stack shows a light scrollbar beside dark cards**
  (§0.213's read; read in code): the press notices' stack
  (ModalLayer.jsx:369, `maxHeight: '70vh', overflowY: 'auto'`, no radius)
  scrolls once its notices pass 70% of the window, with the native light
  scrollbar beside the dark (`T.ink`) cards. Cosmetic; no corner is lost.
  Recommended: nothing until it is seen.
- **The task rail's status pill: "Open" reads ink on ink** (§0.213's read;
  read in code, not seen in the pane): `STATUS_COLORS` (TaskRail.jsx:121-126)
  holds `{ background, color }` since §0.366 (it held `bg`, no CSS
  property, so the pill drew no background), spread into the pill's style
  (:588); Open's `color: '#2a2622'` is `T.ink`, the header's own background
  (:581), so "Open" reads ink on ink over a faint tint. Recommended: colours
  that read on the dark header; look in the pane first.
- **DONE in §0.404** (removed): **The app's prompt dialog has no caller** (§0.213's browser check, 28
  Oct; read in code): `showPrompt` (App.jsx:410) is handed to the context
  (:1769) and opens `promptModal` (ModalLayer.jsx, a `.modal`), but no
  screen calls it — so §0.213's prompt-dialog change is held by
  tests/rounded-scrollers.test.mjs alone, never seen. Recommended (Jeff's
  call): leave it for the next screen that asks for a name, or remove it
  with its state (useModalState.js:78-79) and its Escape case.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q42): remove it — the prompt dialog goes with its state and its Escape case, not left for a later screen. Waits on: the batch plan's step 57 (Layers, Escape, popovers and draggable windows).
- **Three empty folders under src, left by a brace expansion** (§0.213's
  read; the third found by its docs check): `src/{components` (holding
  `{modals,ui,tabs},hooks,utils}`), `src/{lib,components` (holding
  `{modals,settings,tabs,shared}}`) and `src/components/{modals,settings,tabs,shared}`,
  dated 3 Mar 2026, with no files in any; git tracks none. Recommended:
  delete all three (Jeff's call).
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q119): delete all three. Nothing in the app or in git changes. Needed before the batch plan's step 65.
- **DONE in §0.406**: **A member create that landed with an answer that cannot be read is titled "Failed to Save User"** (§0.248, 12 Nov — the Admin pane check; read in code; older): the member window (UserModal.jsx, opened from the deal window's Sales Rep "+ New Rep") draws its error under a fixed title, "Failed to Save User", so a 2xx page reads "Failed to Save User — Its answer could not be read." though the member may be on the server; a second Create would be refused for the name (409). At HEAD the same case said "Unexpected token …" under the same title. Also read: the window's edit path (`handleEditUser`) is opened by no screen. Low — Jeff's call on the words.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q51): the title says what happened — "Not saved" when the server refused it, "May have been saved — reload to see" when the answer proves nothing, as the app's other save screens do. The window's unused edit path is removed (ANSWERS-2.md Q42 A). Waits on: the batch plan's step 59 (Members server).
- **DONE in §0.393 (a minute without moving, in the step's words):** **A document upload's timeout says unprefixed words and never fires** (§0.249, 13 Nov — Part 12c's builder and the round-1 documents fixer; read in code; older): `putToR2`'s `xhr.ontimeout` rejects with "Upload timed out" (src/utils/documentsStorage.js:113), with no step's words before it, and `xhr.timeout` is never set, so it never fires — a stalled upload waits on the browser. Recommended: a timeout set, its words the R2 step's ("The file was not stored — …"), or the handler removed. Low.
- **A refused or failed document record leaves its file in R2** (§0.249, 13 Nov — the round-1 documents fixer; read in code; older): the file is stored (the R2 PUT) before the record is written; a record the server refuses, or that fails, leaves the object behind, and a retry mints a new id and stores the file again (the rail offers the retry, rightly — no document was made). Recommended: an orphan sweep of R2 keys with no document row, org by org (a function-bundle batch). Low. **For Jeff (§0.393): a sweep deletes stored files, so it is not built without a go.**
- **DONE in §0.393 (that document alone is read again):** **Neither upload screen reloads the documents list after an upload that landed with an answer that cannot be read** (§0.249, 13 Nov — the round-1 documents fixer; read in code): DocumentUploadRail.jsx and RecordDocuments.jsx say "The file was uploaded. Its answer could not be read — reload the page to see it." (or the maybe sentence) and leave the list as it was; a reload through useDocuments' `loadDocuments` would set the library's load state and error, and the util's words would then need to change. Recommended: a quiet re-read of the list after a landed-unread upload. Low.
- **DONE in §0.441**: **A quote edit whose answer names no quote puts the body sent in the list** (§0.250, 14 Nov — the quotes mapper and builder; read in code; older): useQuotes' `handleSaveQuote` (src/hooks/useQuotes.js) keeps `data.quote || payload` — on a landed answer that cannot be read (`res.json().catch(() => ({}))`), or one with no `quote`, an edit replaces the list's row with the body it sent, and `moveQuote` (QuotesTab.jsx:1833) sends `{ id, status, ...extra }`, so the row loses its lines, totals and maker (drawn '—') until a reload. Recommended: an edit's fallback merges over the row in the list (`{ ...q, ...payload }`), as Reports' save in place does since §0.250 (`keptInPlace`). Low.

---

## 5. Design questions (no action until decided)

- **A tab loaded before a deploy** keeps the old screens, which send their
  saves to the new functions until it reloads (the pre-ship audit, 12 Oct —
  §2.2 for §0.198's ship). Proposed: `dbFetch` sends the bundle's version;
  a function refuses, or answers "reload", to a version older than its own,
  and the page offers the reload. Before paying customers, at the latest.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q104): refuse old versions and offer the reload — each request names its page version, and an outdated one is refused with "A new version is out — reload", nothing written; what was typed in the old tab is redone after the reload. To build before the first paying customer (the batch plan's step 114).
  **DONE in §0.450.** Left out: keeping typed work across the reload (Q104 A accepts typing it again); a test that forces the version up (nothing lists what each screen sends, so each batch is asked).
- **Quote versions:** Build compares only current against previous.
  **Decided 15 Dec** (Jeff: "B"; batch-plan ANSWERS-2.md Q110 — not the recommended keep-all-parked): design some of the six parked questions now. Jeff has still to name which; until this one is named it stays open here, and nothing is moved.
- **CRM entity numbering:** accounts are the best candidate. It pays only if
  searchable, on documents and surviving export.
  **Decided 15 Dec** (Jeff: "B"; batch-plan ANSWERS-2.md Q110 — not the recommended keep-all-parked): design some of the six parked questions now. Jeff has still to name which; until this one is named it stays open here, and nothing is moved.
- **Equipment's `share`** (shared vs per-van) is shown, not modelled.
  **Decided 15 Dec** (Jeff: "B"; batch-plan ANSWERS-2.md Q110 — not the recommended keep-all-parked): design some of the six parked questions now. Jeff has still to name which; until this one is named it stays open here, and nothing is moved.
- **`planWeek`** is greedy, not globally optimal.
  **Decided 15 Dec** (Jeff: "B"; batch-plan ANSWERS-2.md Q110 — not the recommended keep-all-parked): design some of the six parked questions now. Jeff has still to name which; until this one is named it stays open here, and nothing is moved.
- **Email signatures** appear on quote emails only.
  **Decided 15 Dec** (Jeff: "B"; batch-plan ANSWERS-2.md Q110 — not the recommended keep-all-parked): design some of the six parked questions now. Jeff has still to name which; until this one is named it stays open here, and nothing is moved.
- **The SPIFF panel on mobile:** where it goes in the mobile stack.
  **Decided 15 Dec** (Jeff: "B"; batch-plan ANSWERS-2.md Q110 — not the recommended keep-all-parked): design some of the six parked questions now. Jeff has still to name which; until this one is named it stays open here, and nothing is moved.
- **The public API gives an outside app no sign that a record was
  merged** (§0.210 — the design's P17 trade; Jeff, 18 Oct: "Leave them
  out"): since §0.210 its accounts and contacts leave a merged-away row
  out, so an app that copied "Resinall, Inc." sees it go, with no field
  and no webhook saying it was merged into "Resinall". Settings → Data's
  export runs keep the marks (export-runs.mjs:97-100, every column).
  Proposed, additive: a switch to ask for them (`include_merged=true`,
  each row with its `merged_into_id`), or a merge webhook — when an app
  syncs.

---

## 6. Tooling, tests and housekeeping

- **DONE in §0.448** (32 raised to their counts; the walks over files keep their room): **At least five count floors a code edit can lower still have room** (§0.287's census, 23 Nov; measured): tests/merged-away-lists.test.mjs holds 58 of the 60 files that import useApp and 16 of the 17 functions that read accounts or contacts; tests/single-token-file.test.mjs holds 113 of the 114 files that read T; tests/tab-layers.test.mjs:665 holds 86 of the 87 files reached through imports; tests/deal-modal-saves.test.mjs:75 holds each of two context names in App.jsx at 1 of its 2 places. A file or function leaving the count passes its floor. The floors on files walked, lengths, timings and scores were not judged one by one. Recommended: raise the five, with their G5 rows and harness entries where they have them, and judge the rest. Low.
- **DONE in §0.448** (by binding now; the rest of its limits stand in its header): **The order-pin scan's limits** (§0.287's third review, 23 Nov; tests/order-pins.test.mjs's header): a presence check is matched to its pin by spelling, not binding — one about another binding of the same name (a shadowing param, catch or loop name), or taken before the string or needle is assigned again, holds the pin; a `var` declared twice in a scope reads as its last; positions reached through a helper's return, an object's field or a destructured name, comparisons under `!` or `?:`, and asserts under another name are not read; nor are `assert.equal(pin, false)`, `assert.equal(true, pin)`, `deepEqual`, `=== true`, arithmetic sides, findLastIndex, Math.max, or a comparison stored in a const; a const in a switch case or static block, a var read after its block, and a loop that rebinds its entry, its text or its index are read loosely. None hides an unheld pin in the tests today: the review instrumented every hold of the 368 judged (every presence check names the same bindings as its pin, no hold has an assignment between), and the comparisons the scan does not read, found by a wider scan, all hold presence (tests/import-links.test.mjs:237, :238, :247 and :249 through helpers that assert it). Recommended: resolve each presence check's identifiers to their bindings when one is first needed. Low.
- **DONE in §0.448**: **`getWinProbability` in App.jsx has no caller** (§0.256, 17 Nov; read in code): defined, not exported in the context, read nowhere — the deal score's start reads the funnel through `stageWeightOf` (src/utils/dealScore.js). Recommended: remove it. Low.

- **DONE in §0.448**: **late-answers' org-switch cases answer without checking the request went
  out** (§0.251, 15 Nov — the review's settings-saves / late-answers lens;
  read in code; older, not §0.251's): tests/late-answers.test.mjs's
  putSettings cases (about :268-:293) do `pr = putSettings(...); await
  tick(); answer(...)` (or `releaseBody()`) with no check that the request
  is out, as settings-saves' `until(() => release)` makes, and `release` /
  `releaseBody` are shared bindings: had the request not gone out by then,
  the answer would resolve the previous request's settled resolver, the new
  one would wait for good, and its PENDING verdict pass on nothing. Today
  nothing on that path takes more than microtasks (§0.251's probe).
  Recommended: check the request is out before answering it. Low.
- **DONE in §0.448**: **The late-answer guard counts an org check on another branch** (§0.236's
  harness run, 9 Nov — read in tests/late-answers.test.mjs scanText): a late
  set or write is cleared when an org check appears anywhere in the text
  between the last await and it — inside a `catch` that only runs on a
  network failure too. `saveDealNote`'s list set, its check deleted, passed
  the guard (the hook's own test now pins the check). Recommended: clear a
  point only by a check that runs on its path (not on another branch of an
  if, a ?:, a try's catch).
- **Judged in §0.448, not worth it** (the list already marks every entry in scope as `tested`, and the scoped run grades them): **A stale check that lists the entries a weakened test grades** (carried from "the likely tests first", done as §0.254, 16 Nov): a batch that lowers a floor or loosens a pin names it in its state section by hand (CLAUDE.md); the scoped list could name the entries each edited test catches, to prove them by hand with the batch's own. Low.
- **DONE in §0.448**: **scripts/mutate-scope.mjs's `isFile` is scripts/_likely.mjs's `repoIsFile` again** (§0.254's review, 16 Nov): the same case-exact check twice, each pinned (tests/mutate-scope.test.mjs, tests/mutate-likely.test.mjs) and each with its own harness entry. Import `repoIsFile` in mutate-scope.mjs, move the pin and retire one entry. Low.

- **DONE in §0.448** (each past two minutes listed at the end): **The harness prints no time for a mutant** (§0.360, 16 Dec): one that takes minutes is caught and unseen until a loaded machine carries it past the 10-minute limit, and a full run is red for it ("a closing quote never closes" went so, about 8 minutes on an idle machine). Recommended: print each verdict's seconds, and list at the end those past 2 minutes, in both runners. Low.
- **A loop in the code under test that never yields a turn is ended only by the per-mutant kill** (§0.357, 14 Dec — its bare-await check; read in code): each such mutant reads HUNG after 10 minutes and the run is red until its test fails in words. No harness entry has such a shape today. Found: tests/account-records.test.mjs over `familyOf` (src/utils/accountRecords.js); tests/quote-pdf-pages.test.mjs over `wrapLines` (netlify/functions/_quotePdf.mjs:94-99); tests/merge-place.test.mjs and tests/merge-undo.test.mjs over `undoPlaces` (src/utils/mergeUndo.js:178-191); tests/member-links.test.mjs over backup.mjs `upsertChunked`; tests/mutate-scope.test.mjs over `_scope.mjs` `literalsOf` / `importsOf`; tests/mutant-restore.test.mjs over _mutant.mjs writeWithRetry's `return n;`. Read and left, no one-line mutant found to hang them: tests/settings-saves.test.mjs:2049 and :2062, tests/stale-deletes.test.mjs:127, tests/merge-undo.test.mjs:861, tests/create-resend.test.mjs:836; tests/settings-org-load.test.mjs's `createHost` re-draws uncapped, as create-resend's did, but useSettings has no effects. tests/export-schedule-runs.test.mjs:1473 waits up to 60 s (a smaller deadline would do). Recommended: when an entry is added on one of these lines, cap the loop in its test (an assert on a count) in the same batch. Low.

- **DONE in §0.448**: **Dead code the cleanup batch's maps found** (the cleanup batch's
  design, 18 Oct, P40g; re-read 23 Oct, read in code): App's
  `getAccountRollup` builds `allContacts` (App.jsx:1104 — every contact
  of the account's names, merged-away included) and returns it (:1106),
  and nothing reads it — its one call, the Contacts tab's company pane
  (ContactsTab.jsx:372, handed the function at :926), reads only
  `rollup.pipeline` (:512); AccountsTab.jsx takes `getAccountRollup` from
  `useApp()` (:571) and never calls it; and useAccounts.js's own
  `getAccountRollup` (:40-42, `return acc;`, returned at :273) is not
  taken by App.jsx (:343-350). ReportsTab takes
  `visibleAccounts` and `visibleContacts` from `useApp()` (:56-57) and
  reads neither in its body (:36-2125 — ActivityHistoryTab's are its own,
  :5080, :5098); PipelineTab takes `accounts`, `contacts` and
  `activities` (:329) and reads none of them (:326-991). App's
  `handleEditContact` (:990) and `handleEditAccount` (:1019) are in
  "Unused code left in the files §0.198 edited" (this section). Removing
  `allContacts` empties THE GUARD's CARRIED: its two entries
  (tests/merged-away-lists.test.mjs:1055, APP_READS; :1095, CARRIED,
  whose text says it is filed) go together (NOTES-STEP-A.md:70-74), and
  with them CARRIED's check (:1203-1205), its self-test (:1423-1430,
  which expects four reads of `allContacts`) and the harness entry that
  names CARRIED as its catcher (scripts/mutate-import.mjs:13936-13939, a
  read of `rollup.allContacts.length` at ContactsTab.jsx:508) — or
  CARRIED keeps a key to guard. Recommended: remove them in the class-wide
  unused-binding pass (the §0.198 item), with the AccountsTab and
  useAccounts leftovers.
- **One console 422 in §0.209's browser check was not traced** (23 Oct;
  the pane's console, read after the check): "Failed to load resource:
  the server responded with a status of 422 ()". Its request had left
  the pane's network buffer before it was read, so its URL is unknown.
  Its blank status text is that of the cross-origin HTTP/2 answers
  (Clerk's), not of the local functions, whose errors carry theirs
  ("Not Found", "Internal Server Error") — consistent with a call made
  during one of the check's sign-ins, but unverified. Recommended: the
  next pane check reads the network log as it goes and names any 4xx's
  request.
- **DONE in §0.448**: **Three things §0.207 left in its tests and comments** (its docs checks
  and its cross-checks, 17–18 Oct; read in code): I17(b)'s count message
  ("…the survivor's own contact counted kept",
  merge-undo.itest.mjs:730) is what fails first under the harness entry
  "§0.207 undo: a contact linked by id to another account than the
  survivor …", where the contacts counted kept are two — the other
  twin's and the record merged away's (keptLinks 2; the docs' fact-check
  ran I17 under that mutant on the test database, on 04's code);
  db/schema.ts:1286's comment on `merge_log.rewrites` lists `{ table,
  column, kind, ids:[], oldValue, newValue }` alone — not §0.207's
  `tiers` and `onSurvivor`, nor the `rows` the lift and the list
  rewrites carried before it; and five of the batch's own comments and
  one test title cite OPEN_ITEMS §4.7 for what it no longer holds —
  useMerge.js:43-48, which says every list a merge or its Undo moves is
  read again, then that SPIFF claims and Dispatch's lists are not, citing
  §4.7 for those (the item is §4.2's); mergeUndo.js:112-113, quoting
  "keep the survivor's current parent when the check fails", the
  recommendation of the §4.7 item §0.207 closed; and mergeUndo.js:21-22,
  merge.mjs:310, merge-undo.itest.mjs's header (:7-8) and I4's title, on
  what the reverse did before, the items §0.207 struck. Recommended: each
  with its file's next edit.
- **Judged in §0.448, not worth it** (of about 410 whole-file pins measured, nine hold a text that occurs twice, most on purpose; the harness shows a weak one as SURVIVED): **A bare pin passes when a later edit repeats its line** (§0.202: the
  re-invitation check's `if (userRole !== 'Admin') {` was the text an older
  pin held for the access branch's refusal, which then passed with the
  refusal removed — a full harness run would have printed it SURVIVED; that
  pin now carries its words). Kin of the harness-anchor item above.
  Recommended: a scan over the unit pins on a file a batch edits that flags
  a pinned literal occurring more than once.
- **DONE in §0.406** (removed): **The member form's edit path has no caller** (useUserHandlers.js
  `handleEditUser` is exported through App.jsx's context and nothing calls
  it; §0.202 changed what it sends). Remove it, or give it a screen.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q42): remove it — the unused edit-member path goes; members are edited on the Settings profile page. It is listed in the batch plan's step 108 (Unused bindings, dead code and housekeeping).
- **DONE in §0.448** (both runners stop before grading): **A harness anchor that a later edit repeats moves its mutant silently**
  (§0.199: "restore: a scalar naming a row of this org is cleared" — the
  fixes put the anchor's text into a new clause above its line, the first
  match moved there, and the entry survived with no STALE). The harness and
  its pre-run tool mutate the first match; 2406 entries then (§0.199), 3,333 on 27 Oct, several by
  design on a text that repeats. Recommended: print AMBIGUOUS for an anchor
  that matches more than once and make each such entry name its line
  uniquely (a fail once none remain).
  On 19 Oct (§0.209's anchor check, every entry against the tree) seven
  match twice, each in a file §0.209 did not touch, each mutating its
  first match: "deal window: an unnamed row on the deal is blank"
  (OpportunityModal.jsx), "§0.199 contacts: a bulk create's refusal is
  not answered" (contacts.mjs), "§0.199 accounts: a bulk create's refusal
  is not answered" (accounts.mjs), "§0.199 dispatch customers: a create
  stores a merged-away account as sent" (dispatch-customers.mjs), "§0.199
  activity save: an update's refusal answers nothing" (useActivities.js),
  "§0.200 popups: the reminder's backdrop leaves those waiting unseen"
  (ModalLayer.jsx) and "§0.201 login: the create's refused login is
  answered nowhere" (dispatch-technicians.mjs). One more, "pick link
  (F9)", matched twice once §0.209's helper repeated its text; the helper
  was reworded. On 23 Oct (§0.210's anchor check) the same seven, and no
  other: the one §0.210 would have made — §0.206's `getSubAccounts`
  entry, whose anchor (` && !isMergeArchived(a));`) the delete warning's
  new line also ends with — was lengthened at its front, to
  `=== accountId && !isMergeArchived(a));`, which only its own line holds.
  On 27 Oct (§0.212, every entry against the tree) the same seven, and no
  other. Since §0.212 the scoped run refuses a batch's own anchor that
  matches more than once (scripts/mutate-scope.mjs: NOT UNIQUE, exit 1,
  before the baseline); an older entry is still checked only for a missing
  anchor, and the full run (scripts/mutate-import.mjs) still mutates its
  first match unwarned.
  On 28 Oct (§0.214) an eighth, and it showed the cost: §0.199's "each job
  send goes out whatever the org" (DispatchTab.jsx) quoted a line New
  Job's new customer send also holds, deeper indented and first; its
  mutant removed that guard, which nothing pinned, and SURVIVED the
  scoped run (2,104/2,106). Re-pointed to an anchor only its line holds;
  after it, the same seven, and no other.
- **The scoped harness reads a test's files from its text, so a test that
  builds its paths at run time is read short** (§0.212's docs check, 27 Oct:
  every SUITES test run alone with a tracer preloaded — every file its
  processes read, list or load — against scripts/_scope.mjs `filesOf`; guide
  §18b23 part 4). 48 of the 152 read files the static read misses, 7,308
  reads in all, 36 of them 50 or more (the files missed in brackets):
  function-imports (101), date-local (212), api-surface (99),
  house-dialogs (205), settings-cards (16), connected-apps (3),
  activity-view (1), automation-events (2), single-token-file (212),
  audit-coverage (28), itest-targets-test-db (51), roles (206),
  dispatch-gate (8), job-roster (3), org-scoping (93), org-roles (308),
  settings-leave-guard (61), save-buttons (18), late-answers (206),
  src-scope (214), contact-deals (210), hook-deps (15), activity-save (15),
  deal-modal-saves (207), layers (209), one-delete-path (202),
  select-where-tickable (209), border-sides (209), escape-layers (208),
  document-link-names (211), document-refusals (207), document-access (2),
  deal-fields (306), ai-score (99), open-states (205), security-closes (213),
  deal-engagement (301), owner-kept (93), search-match (201), app-name (309),
  member-names (96), pick-link (206), rail-links (1), task-alerts (209),
  quota-plan (293), sales-links (364), merged-away-lists (266),
  merge-undo (195).
  A batch that edits one of them runs a scope short of Jeff's rule ("every
  entry caught by a test file it edited"); the full run before the ship
  still grades what it misses. Step B's five edited suites read none the
  static read misses; the suite its resize close added,
  tests/resize-targets.test.mjs, walks src (211 files the static read
  misses — a 49th), and §0.213's, tests/rounded-scrollers.test.mjs, walks
  src and index.css (about 203 files it misses — a 50th); §0.225's,
  tests/settings-saves.test.mjs, walks src (179 files the static read
  misses — a 51st), and §0.225 edits three listed above (deal-modal-saves,
  late-answers, save-buttons), and §0.226 edits those three and
  quota-plan, so the one scoped run over B-2, all of B-3 and §0.227 read
  them short (green 3 Nov, 2,830/2,830 caught — state §0.229);
  §0.227's tests/pain-points.test.mjs walks src too (a 52nd); §0.229
  edits late-answers, connected-apps and settings-saves, all on it;
  what each reaches
  keeps its last grade (a suite added can only turn a run red; guide §18b23
  part 4); the full run of 4 Nov, every entry, graded what they all miss:
  4,183/4,183 caught (state §0.229); the full run of 15–16 Nov on
  `fba41c1`, every entry, likewise: 6,104/6,104 caught (state §0.251).
  Recommended: mutate-scope.mjs runs each edited test
  once with the tracer and adds what it traced to the scope (Jeff's call).
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q117): yes, trace the edited tests. At the start of each scoped run, each edited test runs once with the tracer and the files it reads are added to the scope: one script change, and a few extra minutes a run. Needed before the batch plan's step 14 (Scoped run and dev push 2). **Changed 24 Dec** (Jeff took the recommendation): not built; "Left by §0.448" (b). Closed.
- **DONE in §0.406** (57): **The self-pin scan's floor is behind its pins: 33 with 55 pins, read 15 Dec** (as filed, seventeen with twenty: §0.212
  added tests/mutate-scope.test.mjs's and tests/resize-targets.test.mjs's,
  §0.213 tests/rounded-scrollers.test.mjs's; tests/sales-links.test.mjs:783
  `pins.length >= 17`). Every earlier pin raised it; these three did not, so
  three pins lost would go unseen. Raising it edits sales-links.test.mjs, which the
  static read misses 364 files of (above) — Jeff's call.
  **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q118): raise the floor to the number the scan finds (55 on 15 Dec). The line is now tests/sales-links.test.mjs:873, `pins.length >= 33`; the :783 and 17 above are as filed. Waits on: the batch plan's step 109 (Harness scripts and test guards).
- **DONE in §0.287**: **An ordering pin of `indexOf` against `indexOf` passes when its first
  text is gone** (§0.199's pre-run: a mutant deleting the restore's clean-up
  survived on one; that pin is fixed). About 60 such pins stand in some 35
  test files; a probe of the whole unit suite (every `indexOf` of an absent
  code-sized text, logged, 13 Oct) found none vacuous today. Recommended
  (class-wide): one helper that asserts both texts and their order, every
  pin through it, and a scan that fails a new bare one.
- **DONE in §0.287**: **approval-routing.test.mjs reads "the gauge" to the end of
  QuotesTab.jsx** (the same probe): it slices to `// ─── Activity log`, a
  comment its own `code()` strips first, so the slice runs to the file's
  end — its absence checks read more than the gauge, its presence check
  less sharply. Recommended: end the slice at the gauge's own last line.
- **DONE in §0.448**: **scripts/migrate-blue-era.mjs's summary still counts the two files §0.198
  deleted** (the pre-ship audit): it skips them, and the line says how many it
  read. A manual codemod nothing runs; cosmetic.
- **Local `netlify dev` can serve a function older than the file** (9 Oct,
  §0.191). Edited while the server ran, audit-log.mjs was reloaded twice
  (the log: "Reloaded function audit-log") and then served the code before
  the last edit: an invented event answered 201 (the row it wrote is
  deleted). A restart with
  `.netlify/functions-serve` cleared served the file. A standing note: after
  editing a function, restart before a pane check of it.
- **DONE in §0.448**, but App's Log from calendar, which the batch plan's step 118 wires: **Unused code left in the files §0.198 edited** (found by its builders;
  not named by D8 or D20): App's `handleAddAccount`, `handleEditAccount`,
  `handleEditContact`, `handleEdit` and others; about 60 context names
  ModalLayer destructures and never reads; TasksTab's `fmtAgo`,
  `groupByDay` and the `useCallback` import; OpportunityModal's `RoleBadge`
  and `STAGE_COLORS`; useAccounts' `handleSaveAccount` branch for
  `editingSubAccount`, which no caller reaches now. Recommended: a
  class-wide pass with an unused-binding guard (a parse, committed as a
  test), rather than more of batch 1.
  TasksTab's `groupByDay` (and Reports' `byRep3` / `repActRows3`) were
  deleted in §0.242. The save cleanup design's OUT adds, as recorded:
  useUserHandlers' `handleDeleteUser`, useQuotes' delete handlers and
  App's Log-from-calendar.
  **Decided 15 Dec** for App's Log-from-calendar (Jeff: "A"; batch-plan ANSWERS-2.md Q114): it is not removed as unused code; it is wired to the real Google meetings in the batch plan's step 118.
- **A memory-note amendment for Jeff to approve** (to
  bash-heredoc-backslashes): the Write tool is safe for a backslash before
  `(` or `{`, but turns a backslash, "u" and four hex digits into that
  character. Copy such a file, or build the backslash in a script with
  `String.fromCharCode(92)` — §0.194's test does the latter.
- **DONE in §0.448**: **The stray fixture** `tests/fixtures/scanners/dupes-jsx-attribute - Copy.jsx`
  is still tracked (re-read 7 Oct). A one-line delete.
- **Never `npm audit fix --force`:** it installs vite@8. The remaining
  advisories are dev tooling. A standing note.
- **What the scanners cannot see:**
  - inside Netlify handlers;
  - the "renders and does nothing" class;
  - a field sent on save but missing from the load;
  - a prop from the wrong place;
  - lowercase helpers in function files (check-tdz).
  - A standing note.
- **`docs/design/color-audit.md` §5** predates §0.130. Regenerate it if the
  audit resumes.
- **The old hardening backlog** (as recorded):
  - ~~public-API pagination in the database~~ (**DONE** before §0.437: each page is asked of the database);
  - date-typed columns (several dates are `varchar`);
  - a CORS allow-list (parked).
    **Decided 15 Dec** (Jeff: "A"; batch-plan ANSWERS-2.md Q105): it stays parked — nothing changes, since sign-in tokens are already refused from any other website; looked at again if a security review or a customer asks.
- **~~Connected Apps' non-Admin dead branches~~ (DONE in §0.415); `INTEGRATION_REQUESTS_TO`
  unset** (on dev). As recorded (Sep).
- **Left by §0.415** (22 Dec 2026; read in code):
  (a) a calendar return is said in whichever organization is open when the page comes back, not the one it was pressed in;
  (b) Company calendar's built-in federal holidays are 2025's dates under every year, and a list synced from a calendar is not tied to its year (CompanyCalendarDetail.jsx). Canadian and UK holidays are not offered: a question for Jeff;
  (c) "Connect another corporate calendar" replaces the Google one already connected; the recommended words are "Change the corporate Google calendar": a question for Jeff;
  (d) Connected apps open behind the profile panel keeps its own "Mine" row after the panel's Disconnect, until it is opened again (a second Disconnect there is answered "Connection not found"). Low;
  (e) a Connect refused after its Settings panel was left is said when that panel is next opened. Low.
- **Left by §0.450** (24 Dec 2026; the error tracker and the page's version; read in code unless said):
  (a) a screen's line in a report is the bundle's (`/assets/index-….js:40:1234`): Claude builds that commit with maps to read it. Uploading maps needs a package and a token at each build. Low.
  (b) a function that runs out of time for a caller outside the app (the public API, inbound email, the web form) reaches no screen, so no report. Netlify's log alone. Low.
  (c) a job Netlify stops calling, or a background run that fails before its lease: the Settings tile says so, no email does. Medium before customers.
  (d) Sentry's Allowed Domains filter would stop others posting with the public key; whether it drops the functions' reports is not known. To try once both test emails have come. Low.
  (e) each site's variables together have a 4 KB limit in this function style; how near they are was not read. The key adds about 110 bytes. To look at when it is added.
- **Left by §0.449** (24 Dec 2026; the function log; read in code unless said):
  (a) the guard reads names, not values: a variable called `id`, or one named in its list, later filled with a name is not seen. The sites named were read by hand. Low.
  (b) **what the deployed log looks like is not seen**: the functions are bundled, so a line's file and number may be the bundle's; its function names, code and ids do not depend on it. To look at after the push that ships it. Low.
  (c) lines already in Netlify's log stay until Netlify drops them; a job's old `last_error` until that job's next run. Nothing to do.
- **Left by §0.448** (24 Dec 2026; unread code, the harness scripts and the guards; read in code unless said):
  (a) **Decided 24 Dec** (Jeff: "I take your recomendations for 1 and 2"): eleven explaining sentences on five Dispatch settings pages (Job templates, Property types, Service plans, Skills, Vehicles), written and never drawn, stay deleted. Closed.
  (b) **Decided 24 Dec** (Jeff: "I take your recomendations for 1 and 2"), in place of Q117's A of 15 Dec: a scoped run does not trace the edited tests. Guards that read the whole tree are edited in most batches, so nearly every entry would be in every scope; the full run before a ship covers what the static read misses. Closed.
  (c) `settings.kpiConfig` is stored and seeded, and read by nothing. Low.
  (d) the unused guard matches a context key or a hook's answer by name over src/, so one whose name another object also uses is let pass; `w = w + 1` and a useCallback read only by itself pass too. Low.
  (e) an org check kept in a const (`const bail = a || !stillOrg(o); if (bail) return;`) is refused by the late-answer scan; none stands. Low.
  (f) eleven harness entries repeat another's mutant exactly, about 25 seconds a run; retire them when their files are next edited. Low.
- **Left by §0.447** (24 Dec 2026; the CSV imports; read in code unless said):
  (a) **a contact, deal or lead file sent again after an answer that never came, without a reload, still makes its rows twice**: no rule says two of them are one record, as Q22 does for accounts. The Results say to reload. Low.
  (b) **a refusal at the write other than a taken name is said without its row** (from "Left by §0.369" (b)): the check before the first write asks owners and names, never the other links, for a contact's company or a row's parent may be a record an earlier part makes. Recommended: leave until someone meets it. Low.
  (c) a lead import some of whose rows were refused reads "Partially Imported" over "0 Leads Imported" where none landed. Low.
  (d) a deal's Account and an account's Parent Account that name an account the member cannot open are refused at Preview as naming none, in the words for a typing mistake. Low.
  (e) the list of refused rows draws 200, then says how many more. As designed.
  (f) "Found 1 rows". Low.
  (g) the same file picked twice in a row may fire no change, so nothing is read again (**not tried in a browser**). Low.
  (h) a request made by hand whose name is an object that answers `toString` is a 500, and two spellings of one name that only Turkish letters tell apart (İ, i) can both land in one request. No screen sends either. Low.
  (i) **For Jeff, built on the recommendation**: one file with one name under two parents refuses both rows; a lead file's Owner column goes to Assigned To by itself.
- **Left by §0.446** (24 Dec 2026; Dispatch's deletes, links and settings pages; read in code unless said):
  (a) **For Jeff — built on the recommendation, to be confirmed**: a technician's delete is refused by a checked-out unit too, and clears the preference and the vehicle's link; a vehicle's delete is refused while a technician has it or any job names it, a unit's while it is out or an open job reserves it, and a deleted job returns its units (Jeff was asked of the technician and the plan alone); two technicians may have one vehicle, Settings lists both, and a Technician's own read shows it to the last one given it alone; the Auto-create switch of Job templates is taken out; Crews' jobs and hours, always 0, are taken out; a customer whose plan was deleted has no renewal and is not under contract.
  (b) **plan billing** (Q98 B): a batch of its own; it needs columns.
  (c) the same instant for the other settings lists a Dispatch record names (skills, certifications, job types, a plan's visit template): `listsStill` takes any list's key. Low.
  (d) a technician's save that sends their held vehicle again is not asked whether it is still there: it takes two other acts in the same instant. Low.
  (e) no screen deletes a technician, a job or a customer, and none checks a unit out. **For Jeff**: wanted? Recommended: with the technician's card, a batch of its own.
  (f) a deleted job left in another job's follow-up or parent: no screen reads either. Low.
  (g) some nine section cards of the Dispatch settings pages pass `desc`, which nothing draws. Recommended: drop them, or read each against the code and draw it. Low.
  (h) a vehicle's form opened while the technicians could not be read, then a Refresh that reads them: the picker says Unassigned while the list names who has it, until it is opened again; nothing wrong is sent. Low.
  (i) how many stored technician and vehicle pairs disagree was not read; the technician's side is the one drawn. Two saves at once over such rows can leave a vehicle naming no one while its technician's row has it (by reading). Low.
  (k) after another member moves a van to a second technician, this screen draws the second without it until a reload, as before. Low.
  (l) the templates' tie check warns of two templates for two account types, since an account can hold both. **For Jeff**: too much? Recommended: keep, it is what the matcher does.
  (j) **DONE in §0.448** (.gitattributes): **three tests fail on a fresh Windows checkout** with git's autocrlf on (one in tests/coaching-notes, two in tests/one-delete-path; run 23 Dec): they match several source lines with a bare LF. The build servers and this repo's own files are not touched by it. Recommended: read the source with its line ends made LF, with step 109. Low.
- **Left by §0.445** (23 Dec 2026; the job's saves, Dispatch's forms and the technician's page; read in code unless said):
  (a) **For Jeff — built on the recommendation, to be confirmed**: correcting an address other jobs share changes this job only; New Job uses an address on file; a job whose address is cleared goes to the customer's service address; the technician's page is read again when reopened and by Refresh, never on a timer; a second member's note is refused, what they typed kept; a job with an invoice is not moved to another customer; a shift that ends before it starts is refused (does any customer need shifts past midnight?); a crew picked and not saved is not asked about; an address one job alone uses, corrected to another street, changes the customer's address on file, its gate code kept.
  (b) **For Jeff — the technician's card shows no address and no phone, and Complete asks nothing.** Recommended: a batch of its own. Medium.
  (c) two New Jobs pressed at once with one new address for one customer each make it: the batch locks the customer, the address was looked for before it. Milliseconds; Low.
  (d) a job create stores '' for a link sent as ''; the PUT alone makes it none. No screen sends one. Low.
  (e) no screen makes an address on its own any more, but dispatch-customers.mjs still answers that create (an old open tab uses it). Recommended: off, with createResend's 'location', once this has been on production a while.
  (f) a drag on the week board keeps its own sender: one's own lost press on another view, then a drag, may still read as "changed since this screen loaded it". Low.
  (g) a save that names no address is answered without it: an address another member gave the job since the page loaded shows only after a reload. Low.
  (h) two addresses on file that differ by their state alone, typed with none: the default, else the oldest, is taken unsaid. Low.
  (i) the ninth list the tab loads, every address of the org, has no paging, as customers have none. A trigger: an org with some thousands.
  (j) New Job's crew size of 1.5 is stored as 1. Low.
  (k) browser Back over an open New Job form was not looked at.
  (l) a ZIP added, or a letter case put right, on an address several jobs share is written for all of them, by design (the same place, better written), though the form says "Changes this job only." Low.
  (m) a lost Save put back, then refused because another member truly moved the job: the form takes the stored values, so the lost value shows again under "Nothing was saved." Low.
  (n) a technician's Complete that landed with its answer lost, pressed again with a changed note, is refused as completed already, the note left in its box to save. Low.
- **Left by §0.444** (23 Dec 2026; the board and New Job; read in code unless said):
  (a) **DONE in §0.445** (the one on file is used; Jeff's question 2 stands): **For Jeff — an address typed in New Job that the customer already has** makes a second copy of it, as before. Recommended: with step 102, use the one they have.
  (b) a customer whose confirmed visit loses its crew is not told, by a drop or by Hold. Recommended: a question for Jeff with the notices. Medium.
  (c) **DONE in §0.445**: a job edit asks whose its address is only when the address is named anew: a job moved to another customer alone keeps the first one's address. Recommended: with step 102. Medium.
  (d) (its second half **DONE in §0.445**) a customer's rename does not take the customers lock, and a job edit naming a customer deleted that moment is not held. Milliseconds; Low.
  (e) **DONE in §0.445**: a city, state or ZIP typed in New Job with no street is dropped without a word. Low, with step 102.
  (f) **DONE in §0.445**: the board's address line reads the customer's billing address, never the service address. Low.
  (g) **DONE in §0.445**: the week board says "No technicians yet." when a filter hides them all. Low.
  (h) a rep's deal on an account they may not open, whose text is another live account's name, makes a customer under that other account's name. Low.
- **Left by §0.443** (23 Dec 2026; the held values; read in code unless said):
  (a) **For Jeff — a deactivated or invited member may still be picked as a territory's owner**, where a team's manager and an approver must be active. Recommended: active, joined members only, a held one greyed.
  (b) **For Jeff — a team's Vertical offers the app's ten defaults** (settings.verticalMarkets, which no screen edits), not the org's own Industries list. Recommended: the Industries list, a held one greyed.
  (c) **For Jeff — "1099" as a technician's employment** stood only in a schema comment; the screens offer Employee and Subcontractor, and the server now takes only those. Recommended: leave it.
  (d) **DONE in §0.444**: **Schedule now skips the shift and time-off checks for a crew member the board's filter hides** (DispatchTab.jsx, `if (!t) continue`): the job is put on them unsaid. Recommended: with step 100. Medium.
  (e) **DONE in §0.444**: a customer's Upcoming work and Recent service rows are all titled "Job": the board's jobs carry no title at the top level. Low, with step 100.
  (f) the deal window's Log Activity offers seven types written in the file, never the org's own task types, so an org may store one its list lacks. Recommended: the org's list. Low.
  (g) Reports' persona menu offers archived personas; `personaLookup` there is read by nothing. Low.
  (h) the account merge window shows Fiscal Year End as stored ("03"); the account's read row draws a segment off the list plainly. Low.
  (i) a job template's priority and a property type's icon are held by no server rule, only drawn as themselves. Low.
  (j) **DONE in §0.445**: the Jobs editor's "Exact time" falls back to "Any time" until a start is typed. Low, with step 102.
  (k) two filters' held members (Pipeline's Rep, Accounts' Owner) are greyed by name with no words saying why. Low.
  (l) Documents' Owner filter goes by the stored name: two members of one name are one choice. Low.
  (m) **a skill or a certification may be saved with no name** (the Skills panel's inline edit and the settings PUT ask only its length); Dispatch now says "A skill with no name". Recommended: refused in words where named anew. Low.
- **Left by §0.442** (23 Dec 2026; the quote's copies, templates and terms):
  (a) **For Jeff — the customer's PDF prints three things of ours**: the deal's name ("Opportunity"), the quote's name as its headline (the deal's title too), and the status ("DRAFT", "PENDING APPROVAL"). Recommended: the headline names the account, "Opportunity" comes off, and only "DRAFT" is ever printed.
  (b) **For Jeff — should Issue date an invoice the day it is issued** when its draft date was never touched? Today it keeps the day the draft was made. Recommended: yes.
  (c) **For Jeff — a template's starting blocks, page setup and use case, and five quote defaults (validity, auto-renew, currency, sign-off, issue date), are kept and read by nothing**; the page says so. Recommended: take them off when the quote's look is next worked on, or build them then.
  (d) a Manager sees a template's inactive product as "A product no longer in the price book" (the server hands inactive products to an Admin alone).
  (e) a letter outside the PDF's font with no plain form prints as "?" (Chinese, an emoji, a superscript but ¹²³): a font of our own in the function is a batch of its own.
  (f) the email's table scrolls sideways on a phone when discounts are shown; no screen sends that email yet (§3.2's "Send to customer").
  (g) two stored templates of one id change together (no screen makes one); the Price Book's per-product "avg discount" is a true average and stays.
- **Left by §0.441** (23 Dec 2026; the Quotes server and tab):
  (a) **DONE in §0.442 ("By money given away") — the approval percentage is a plain average of the lines' discounts**: $100,000 at 90% off beside nine $1 lines at none reads 9%, under the first tier, and a negative credit on a Custom / Variable Price product passes no tier.
  (b) **DONE in §0.442 ("Take them off") — a margin of 100% everywhere**: no product has a cost, so "Est. margin" and the Price Book's Margin say nothing true.
  (c) **DONE in §0.442 ("Stop both": a quote with no products too; a typed 0 is taken) — a Custom / Variable Price line left blank is sent at $0** (blank and 0 are read alike).
  (d) an old quote keeps a price typed low before this, at 0% discount, on its saves and its new versions (the held rule, by design); a product stored at $0 is the rep's to price.
  (e) a half-typed send-back note survives the sub-tabs, but leaving the Quotes tab drops it unasked; a deal window's link that arrives while a line save is out does nothing (Low; read in code).
  (f) another org's quote as `versionOf`, and another org's product price, are held by the unit tests alone, which read the org in the SQL.
- **Left by §0.439** (23 Dec 2026; its sweep — four readers and their checkers, 46 findings, 44 upheld, none High, no path showing one organization another's records — its build and review; read in code): (a) **an automation's update_field and create_task write no audit row** of the record they change; the rule's run history says it (Low); (b) **a Sales Rep's task may name another rep's deal**, and an org's rule on tasks then writes that deal (Low); (c) **two saves at once can link one member's sign-in to two technicians**, and **two presses at once can make two jobs of one quote**: each needs a unique index, asked for with step 75's (Low); (d) **a job's line items keep the total they were sent**, and may be added or removed under an issued invoice, whose own lines are its own; no screen offers it (Low); (e) **a technician record may be deleted by a Dispatcher or a Manager** (step 104, Q99 A); (f) **a deleted customer's locations and plan visits stay behind**, of no use to anyone (Low); (g) **no screen checks a unit out or in**: the endpoint takes a unit another technician holds, and one held can be deleted only once a check-in is sent (Low; with step 104's equipment screens); (h) **the invoice editor sends its whole form, and not which invoice it opened on**: a save made after another member's has landed — not at the same moment — writes over it, as before (Low; a stamp from the screen, as Quotes', §0.280); (i) **dispatch-race's lock test (§0.285) can fail with nothing changed**: on CI 30 Nov, and in the first full run here 23 Dec — the office's locking write answered nothing for 45 s and the database never showed it waiting on the held row, while another test of the file took 52 s. Read as the test database or its proxy holding the request back, not proven; the failure now prints the sessions the database showed running that write — none: it never arrived; one: what it waited on (Low; read it when it next fails, never a bare re-run); (j) **asked** (23 Dec) — a Technician opens every document marked for the team, though they have no Documents tab; a technician set to Inactive still signs in and reads their jobs; a Read-only member reads technicians' pay rates, home ZIP and notes; the settings a Technician, Dispatcher or Read-only member is sent hold the commission plan, SPIFFs, approval tiers and deal model; whether an office button should end a status link already sent, or switching notices off should end them all; whether deleting a job, customer or location, and editing plans, vehicles and equipment, should be an Admin's alone.
- **Left by §0.437** (23 Dec 2026; its build and review; read in code): (a) **the rate limit is counted in each running copy of the function**, so a busy key can pass 300 in 15 minutes (public-api.mjs `rateLimitMap`; older; Low). Recommended: count it in the database once a customer uses a key. (b) **a CSV import sends no webhook and runs no rule**, by design for leads; the docs page now says it (Low). Recommended: leave it until a customer asks. (c) **no endpoint gives a key one record by its id**, nor the records changed since a time — a sync reads every page (Low). Recommended: `?updated_since=` with the first customer who builds one.
- **Left by §0.436** (23 Dec 2026; its design and review; read in code):
  (a) **for Jeff: a restored member's role.** Built: they come back in the role the backup holds, inactive and with no sign-in, and the window names each one's role. The other way is to bring everyone back as Sales Rep. Recommended: as built;
  (b) **for Jeff: a very large restore** goes on by pressing "Restore the rest". A background job would need no press, and is a batch of its own. Recommended: as built, until an org's snapshot passes about 20,000 records;
  (c) **for Jeff: inviting an address that already has a row here** (a restored or deactivated member) keeps the role stored on the row, though the invite says it signs them in with the role chosen (users.mjs, the invite's step 3; UsersDetail.jsx). Recommended: write the picked role;
  (d) **how fast a restore lands rows on the deployed site is not measured**; its shares (35, 48 and 54 s) were set from the test database. Read one restore's time on dev;
  (e) **a link kept for a record a later run refuses stays**, naming nothing (Low);
  (f) **records restored in a run whose settings row got no answer are never checked against the org's lists**; the window says so (Low);
  (g) a restored member is not put back on their team's own list, only their row names the team (Low);
  (h) the recommendation log is still read by a rep's name, so a renamed member's old rows stay under the old one (goes with step 76's owner id column);
  (i) **a renamed member whose own row got no answer** while later records landed: those keep the old name on them, found by owner id all the same (Low).
- **Left by §0.434-§0.435** (23 Dec 2026; their design and review; read in code):
  (a) **for Jeff, before launch: separate databases for dev and production.** Production's jobs also run for the workspaces made on dev, as the two share one database. Recommended: yes;
  (b) **DONE in §0.436** — **a link to a record the restore did not reach is still cleared**: a contact not written for want of an answer, and a deal naming it that was, leave the deal without the contact, and the second restore finds the deal already here. The owners wait for their members since §0.435; the other links go with step 89 (Medium);
  (c) **DONE in §0.436** — **an owner left waiting can wait for good**: the members' names could not be read in one restore, and the member cannot land in the next (another member holds their login): the records are already here by then, so nothing clears the id or says so. Recommended, with step 89: a restore that cannot read the members' names writes nothing and says to try again (Low);
  (d) **a call ended at 45 s in a request a member is waiting on** answers in words, but Netlify ends a request at 60 s: two such calls in a row still answer nothing (Low);
  (e) Dispatch's live saves still write some lists as their text ("Dispatch's other jsonb lists…"); a restore stores lists (Low).
- **Left by §0.432-§0.433** (23 Dec 2026; their design and review; read in code):
  (a) **for Jeff: the privacy policy.** Its Deletion bullet (public/privacy-policy.html) does not say that a completed erasure can be reopened. Proposed: "If your organization reopens a completed erasure request, backups, restores and exports made after that include that data again." Recommended: approve before the push;
  (b) **what a reopening brings back, as built**: restoring a backup taken before the erasure can bring the person's deleted records back, and an export file made before it was completed can be downloaded again until it is 7 days old; the window says the first;
  (c) **for Jeff: the one schedule saved before exports ran on a schedule** is still held ("Left by §0.342" (i)): open it and pick when it runs, or delete it;
  (d) **a backup file over 6 MB cannot be restored from a file**: it would have to be uploaded to the file store first. A stored backup of any size restores. Wanted? Recommended: when a customer needs it;
  (e) **the host's own answer to an oversized file is still unread**: the page refuses over 6 MB itself and hedges from 4.5 MB; one check on dev would settle the words;
  (f) **a request cannot be edited or deleted on the screen**, though the server can do both for one that is not a completed erasure. Wanted? Low;
  (g) **words said after the page was left are lost**, as a class (Export, Automations, Webhooks): an answer that lands on another page is said nowhere. Low;
  (h) one banner serves every schedule and request on the Export page, so a second refusal replaces the first; and a notice about a request names it by its id. Low;
  (i) Service plans' Delete asks nothing either (with "Vehicles and equipment Delete with no confirm"). Low.
- **Left by §0.431** (23 Dec 2026; its review; read in code):
  (a) endpoints that shared an address before this batch are left as they are, and each is sent every event;
  (b) the signing secret is still stored as plain text (Q71, a step of its own).
- **Left by §0.430** (23 Dec 2026; its review; read in code):
  (a) **someone whose records were erased fills in the web form again** ("Left by §0.343" (i)): the lead is kept, as now — they wrote in themselves; ask Jeff: keep it (recommended) or refuse;
  (b) **the web form's custom fields** (Q75 B) are their own step: a new nullable column on leads, and Jeff's choices of kinds, how many and where they export;
  (c) **an address beyond ASCII is stored and never mailed**: the app's mail goes through a rule that refuses it, in words where a person pressed Send (Low; none stored, read 8 Dec);
  (d) **an email about a contact on several open deals is logged on none of them** — the account and contact show it; choosing one would be a guess (Low);
  (e) **stored addresses from before this are as they were**: never asked again, skipped or named where mail is sent; a read-only count could say how many each org holds (Low).
- **Left by §0.429** (23 Dec 2026; its review; read in code):
  (a) **an owner condition holds one member**: "one of these members" needs a rule each, and there is no "is empty" for a record nobody owns — "does not equal" a member takes those in too (Low);
  (b) **a territory or team renamed leaves the rules that name it**: the editor draws the old name "(not on your list)", but the rename does not carry it, as it does a stage's (with the question of renaming a territory on its records) (Low);
  (c) **after a stale refusal the window keeps the rule it opened with**: the list behind is fresh, but the person closes the window and types the change again; the words say so (Low).
- **Left by §0.428** (23 Dec 2026; its review; read in code):
  (a) **DONE in §0.449** — **a failed statement is still in the log of every other function**: 139 lines in 73 function files, and `serverErrorBody` (_lib.mjs), log the error's message whole, and drizzle's message is the SQL and the values it was to write — a record's names, addresses and notes in Netlify's function log (the log is the app owner's alone; Medium before a customer's privacy review). Recommended: `faultOf` (netlify/functions/_faults.mjs) in every catch, in one sweep, with a scan;
  (b) **the mails built in place are not rendered with each field missing**: the digests, the win-chance mail and the quote email (RR15 renders the templates; each has suites of its own) (Low);
  (c) **DONE in §0.430** — **a support email that is not one address is left off silently**: a customer's reply then goes to the app's no-reply address, and the Company profile says nothing. Recommended: refuse it at Save, with step 83's stored addresses (Low);
  (d) **`webHref` reads a word as a host**: a template handed "/deals" would draw https://deals; every caller hands a whole address (Low).
- **Left by §0.427** (23 Dec 2026; its review; read in code):
  (a) **Log from calendar asks for the member's days as UTC's** (App.jsx `fetchLogFromCalEvents`, `T00:00:00Z` to `T23:59:59Z`): nothing opens it today; to fix when the batch plan's step 118 wires it — the bounds by `new Date(day + 'T00:00:00').toISOString()`, as the calendar's own read;
  (b) **a day handed on under another name is not followed by the guard** (a parameter, destructuring, a key that is no day's): DR4 reads a file's own names; lead scoring's `at` is held by a test that runs it (Low);
  (c) **Reports' leads page works out stale leads that nothing draws** (ReportsTab.jsx `isStaleL`): 7 x 24 hours, named in tests/date-local.test.mjs; recommended: take the unread figures off (nit).
- **Left by §0.425** (22 Dec 2026; its review; read in code):
  (a) **rows already stamped keep their day**: a deal, lead, task or invoice saved in an evening before this is dated a day late, and nothing tells which (info);
  (b) **a recommendation is judged on the deal owner's days**: a stage moved by someone in another zone can stand a day off at the window's two ends (Low);
  (c) **a team note dated one day back can still read as its author's own day** in a zone far west, so a member who joined between the two sees it (info).
- **Left by §0.424** (22 Dec 2026; its review; read in code):
  (a) **Sales Manager judges a rep's overdue tasks by the viewer's day**, the Monday email by the rep's own: Q66 B names the email alone (Jeff's to say; Low);
  (b) **the digest runs inside one scheduled function**: about 30 seconds a pass, four passes an hour. Several hundred members at one hour in one zone would not all be reached; it would then need the alert job's background run (Low until the site has that many);
  (c) a digest whose whole hour falls in an outage is not sent that day; each pass says so, a 500 (Low);
  (d) an alert whose email got no answer, or "too many", is logged and tried at the next pass, but not counted on its run (older; Low);
  (e) the alert job still reads every user, dispatch customer and service plan of every org at each pass: the org's Slack renewal post has no hour (Low).
- **Left by §0.423** (22 Dec 2026; its review; read in code):
  (a) a task an automation makes for a member still texts nobody, as before: its assignee sees it in the bell and the daily digest (Low);
  (b) a text was never sent for real in this batch: the service's keys are not on this machine. Seen on dev or production with a member whose texts are on.
- **Left by §0.422** (22 Dec 2026; its review; read in code):
  (a) the nightly lead scoring is a plain scheduled function, 30 seconds for every org in turn: a large one may take several nights, said in the heartbeat; a background run, as the backups and alerts have, would end that (Low until an org is large);
  (b) the same for score-deals-batch.mjs, which has no time of its own at all (Low until an org is large);
  (c) Reports → Recommendations was not opened in the pane: the rows left out are held by the statement the tests read.
- **Left by §0.421** (22 Dec 2026; its review; read in code):
  (a) the token check itself has no time limit of its own (the Clerk library's call for its keys): one that never answers holds the request to Netlify's own end (Low);
  (b) a member read twice by Sync is asked again at once, with no pause: a longer "too many requests" leaves them "not checked", said (Low);
  (c) an email provider that refuses this site's own key answers 503 for every message until the key is right, so its retries pile up; the log says why (Low);
  (d) Yahoo connections are still read by nothing, and nothing says so: no screen offers one, though calendar-oauth-start.mjs still takes it (Low);
  (e) calendar-add-event.mjs still answers a failure its own way (no screen calls it — §3.6);
  (f) sendSlackToOrg's failed settings read ("Left by §0.292" (d)) is its own later step in the plan.
- **Left by §0.420** (22 Dec 2026; its review; read in code):
  (a) **deals and leads imported before it, from a file whose amounts held commas or a dollar sign, may hold wrong amounts** ("50,000" as $50, "$50,000" as $0): a question for Jeff — a read of the deals under $1,000 made by an import would find them (recommended yes, a read only; UKG's own deals first);
  (b) a box outside the forms listed in tests/form-limits.test.mjs has no limit of its own (the account picker, New Job's customer, a member's names, the custom fields, the settings lists): each is refused in words on Save (Low);
  (c) a browser counts an emoji as two where the column counts one, so a name of emojis stops early (Low);
  (d) the CSV importers' two amounts are a deal's and a lead's; a new amount column in an import goes through `amountOfCell`.
- **Left by §0.419** (22 Dec 2026; its map, a completeness critic and its review; read in code unless said):
  (a) an import's Overwrite, a bulk edit and a team reassign still write through `bulkUpsert`'s insert, so a row deleted inside that request's own moment comes back (Low);
  (b) **DONE in §0.420**: **what a member can meet, next in line**: the vehicle and equipment forms send every field they opened with, so a form opened before another member's edit puts back the old technician, status or odometer (DispatchVehiclesDetail.jsx); most typed fields have no limit in the form itself, so the words come only on Save; the import's Results screen counts a row that did not fit and never says why (bulkClient.js `postNew` reads only the ids that landed);
  (c) hand-made requests alone, none sent by a screen (Low): a blank where a dispatch edit needs text; ~~an automation's PUT not asking what its create asks of a name, a trigger and its actions~~ (**DONE in §0.429**); a merge taking any value for a field where it should take one side's; settings lists with no shape check (customer types, industries, verticals, task types, competitors, reasons, holidays); a body of `null` still a 500 in some functions (quote-email, calendar-add-event, integration-requests); a day that does not exist (2026-02-31); a negative rate or cost; a document's true file size, never read back from the store;
  (d) calendar-add-event and dashboard-configs answer requests no screen sends (Jeff's to decide: remove both, recommended).
- **Left by §0.418** (22 Dec 2026; read in code):
  (a) auth.mjs's fallback to `payload.org_id` stands until Jeff says production's Clerk session tokens are v2 (the item above, recommended yes);
  (b) refusals with words of their own stay as they are, since a person reads them: a merge, a claim, a calendar, an invitation (users.mjs and user-role.mjs compare the role by hand inside their rules).
- **Left by §0.417** (22 Dec 2026; read in code):
  (a) whether a full backup's download is a warning too, as an export is: a question for Jeff (recommended yes);
  (b) an older page is read from the row's id: once rows are ever deleted by age, a screen left open over one says "Reload the page". Nothing deletes them now;
  (c) a search or an export of a range older than the rows held still needs Load older events pressed until it is reached. A read by date range on the server would do it in one; with the index of "Left by §0.416" (c).
- **Left by §0.416** (22 Dec 2026; read in code):
  (a) no audit row carries the caller's role as a field of its own; a CRM row's words say it ("Updated by Sales Rep"). One nullable column on the shared database: a question for Jeff (recommended yes);
  (b) logging an activity writes no row, by design: the activity is itself the record. Its edit and its delete do;
  (c) audit_log is indexed by org alone; an index on org and time would serve the log's pages. An additive index on the shared database: with (a);
  (d) backup-runs.mjs' time for recording a failure (`RECORD_MS`) leaves room for one audit delivery of 4 s, not several. Low;
  (e) a webhook subscription's refusal still tells an Admin to delete it and add it again (`REFUSED_REMEDY`, src/utils/webhookSubs.js), though its address can be edited. Low.
- **DONE in §0.438** (21 by then): **Fifteen integration suites test a stand-in role gate** (counted 7 Oct).
  - They mock `auth.mjs` with their own `requireWrite` / `canSeeAll`, so their
    role checks test a copy, not the gate.
  - The in-org pattern (`src/utils/roles.js` and the real gate, as in
    in-org.itest.mjs) is the fix.
  - The fifteen: accounts, audit-stream, coaching-notes, contacts,
    customer-notify, dispatch-plan-visits, email-inbound,
    integration-requests, invoices, lead-requests, leads, opportunities,
    saved-reports, tasks and users-self.
  - Source: §0.151.
- **DONE in §0.448**: **App.jsx's `canEdit` is declared and never read** (re-read 7 Oct). §0.151.
- **The integration suite flaked once** (1 Oct): two roster-resolving tests
  at 10–12 s. If it recurs, capture the failure text before rerunning.
  §0.152.
- **DONE in §0.422**: (it stops itself and says what is left; "Left by §0.422" (a)) **A large org's Train now** runs the nightly lead engine inside one
  function invocation. §0.132, as recorded.
- **Read Resend's webhook targets before any email work.** There are two
  inbound webhooks, prod's and dev's, and a row proves only that a row was
  written. A standing note. Last read 16 Nov by Jeff ("prod enabled, dev
  off"; his screenshot of resend.com/webhooks the same day: the
  salespipelinetracker.com endpoint Enabled, created 5mo ago, the
  accelerep.netlify.app one Disabled, 2mo ago): prod's Enabled, dev's
  Disabled. The handoff's carry-over
  "Resend's webhook back to prod (pointed at dev since 8 Sep)" was stale:
  dev's was the target for the test of 8 Sep (state's header, the inbound
  line-break fix), Jeff flipped it back to prod after the tenth ship that
  evening (`77c4b77`, his screenshot) and read it so again on 9 Sep
  (state line 4); nothing to flip.
- **DONE in §0.448**: **App.jsx's stray blank lines** left by §0.187. Cosmetic.
- **DONE in §0.448** (three lists stand outside roles.js, each named with why): **The second-role-list scan misses a frozen list** (the profile batch's
  P38; read in code): tests/roles.test.mjs:149's role-list literal needs `[`
  straight after `=` or `new Set(`, so `= Object.freeze([` passes it — and
  src/utils/quoteRules.js:96 already holds `APPROVER_ROLES =
  Object.freeze(['Manager', 'Admin'])` outside roles.js. A class item:
  widen the scan, and move APPROVER_ROLES to roles.js or name it there.
  (The profile page's Manager box reads `canSeeAll`, no list — §0.211.)
- **tests/refusals-said.test.mjs's known limits** (§0.243's second fix
  round, 10 Nov; all but the last written in its header): scan (i) takes a state handed out
  through an expression (`{ k: x || null }`) as an own read, and asks
  nothing elsewhere; a useMemo'd return passes by its dependency list,
  whether any screen reads the state or not; `var` hoisted out of a block,
  and a class's name inside its own body are not bound as the language
  binds them; a read in another file through a member (`hook.loadError`)
  is no read of the key; scan (iii) takes any earlier `.ok` mention of the response as its
  check, and reads `.json()` only, never `.text()`. Low.
- **The `companyProfile` settings key has no writer** (the quote branding
  design, 9 Nov; read in code): `{ address, phone, notes }`
  (settingsDefaults.js:74, settings.mjs:162 and :409, `REV_KEYS`) — no
  screen writes it, and its one reader, the quote PDF's body-borne
  `companyProfile`, is never sent (QuotesTab.jsx:1756). Three orgs hold it
  empty (census, 9 Nov). Once the quote branding batch reads the Company
  profile's own keys, remove the key from the defaults, both halves of
  settings.mjs and `REV_KEYS` together (stored rows can keep it — keys are
  additive).
- **DONE in §0.411**: (scan (iv) reads every source under src) **A raw `.message` scan over all of src/** (the refusal sweep's OUT, §0.245, 11 Nov; a grep, as recorded): the sweep's Part 8 adds scan (iv) over an explicit list of files; over all of src/ a grep finds 140 `.message` reads, the error boundaries by design and the putSettings panels' always-plain words among them — each to be named or cleaned before the scan can widen. Low. **Since §0.247 (12 Nov)** scan (iv) runs over `SWEPT` plus CompanyCalendarDetail.jsx (`caughtMessagesOf`, tests/refusals-said.test.mjs). **Since §0.249 (13 Nov)** scan (iii) reads all of src/ (`SWEPT = srcFiles()`), and scan (iv) reads `MESSAGE_SCANNED` — `CLEANED`'s 54 files (with CompanyCalendarDetail.jsx), 188 catch clauses, none showing its `.message`. What is left of this item — the sweep's remaining work: 27 lines in 24 Settings panels still set a catch's raw `e.message` (the last pass's final check, a parse scan over all of src/, listed them; its own summary line says "23 lines in 21 files"; a grep of 13 Nov finds the 27): CompanyProfileDetail, FiscalYearDetail, FeaturesDetail (2), DispatchBlockTypesDetail, DispatchCustomerNotificationsDetail, DispatchJobTypesDetail, DispatchSkillsDetail, TeamsDetail (2), TerritoriesDetail (2), ProductTypesDetail, QuoteTemplatesDetail and the thirteen sales-process panels (AccountSegments, BuyerPersonas, CustomFields, CustomerTypes, EmailTemplates, FlatList, FunnelStages, Industries, KPIThresholds, LeadConversion, LeadVisibility, PainPoints, Pipelines). Most sit behind putSettings, whose throws carry plain words (`NETWORK_ERROR`, the server's words, the role's sentence), so what shows is plain unless something else in the try throws. Recommended: each says `failureWords(e)` and joins `CLEANED`, then (iv) reads all of src/, with the shapes the next item names ("Scan (iv) reads only a catch clause's own `.message`").
- **Scan (iv) reads only a catch clause's own `.message`** (§0.247, 12 Nov — the review's tests lens, refuted as a defect: the design's stated scope; none of the shapes is in the scanned files): a promise handler's `.catch(err => setError(err.message))`, an alias (`const err = e; err.message`), a destructure in the body (`const { message } = e`), `String(e)` or `` `${e}` `` ("TypeError: Failed to fetch") and `e['message']` pass it; its header's "no catch param's `.message` is read" overstates it. Recommended: a KNOWN LIMITS line in the header now, and these shapes with the all-src widening above. Low.
- **Scan (iii)'s enclosing-check rule accepts any `.ok` in an enclosing condition** (the refusal sweep's OUT, §0.245, 11 Nov; the design's read): the rule the sweep's Part 10 brings counts a check like `!res.ok && …` however it is combined. Recommended: count only a condition the read cannot pass without the check. Low.
- **Scan (iii) matches a response by name, not by binding** (§0.248, 12 Nov — the review's tests lens, refuted as a defect: no swept file has the shape; noted in the guard's KNOWN LIMITS): an outer `res.ok` check counts toward a nested block's or loop's own `const res`. A later tightening could resolve the binding (the readsIn / `nearest` tracker of scan (i) does similar work). Low.
- **Judged in §0.448, not worth it** (a label is its entry's name; the one stale message is put right): **Harness labels and test messages that name older counts** (§0.249, 13 Nov — the review rounds' verifiers (G2, G3, G5); cosmetic): a label is its entry's name, kept as the rounds moved its anchor, so a few name counts the guard has moved past — "four-fifths of its 187 catch clauses", "178 of 187 seen", "84 of 187 seen", "the measured 185 body reads" (scan (iv) reads 188 catch clauses, scan (iii) 192 reads); and the last pass changed only the number of each source-walk floor it set, so some messages beside them still name the old count (tests/itest-targets-test-db.test.mjs: "expected the nineteen suites" beside a floor of 65). Recommended: each message says its count, or none; the labels stay. Low.
- **DONE in §0.448** (rows already in the QA org change at the next --reset, Jeff's to run): **The QA seed writes a quote's maker as the deal's rep** (§0.250, 14 Nov — the quotes builder; read in code; older; a script, not the app): scripts/qa-seed-plan.mjs:292 plans each seed quote with `createdBy: o.salesRep || admin?.name || null`, inserted by `--apply` and put back by `--reset` (scripts/seed-qa-org.mjs) — so Accelerep QA's seed quotes name their deal's rep as their maker, which the app since §0.250 never does (the maker is who made it). Harmless for testing; it can mislead a check of the rule in that org. Recommended: the seed's admin name, or none. Low.
- **DONE in §0.403**: **Two copies of a window's close** (§0.252, 16 Nov): `useLocalLayer`'s close and `useCloseRequest` each hold the decision's body (closeDecision, the confirm, the re-check) — the second left the tabs' hook untouched to keep its pins. Fold one into the other. Low.
