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

1. **A pick is saved as the record picked: batches 2, 3 and 4b** (Jeff, 11 Oct:
   "Split into batches"). A read-only map of every linking save (11 Oct, over
   7e68f26) found that every save linking an account, deal or contact looked
   the record up again by NAME and took the first of that name, in any case
   and any tier, merge-archived rows included.
   - **Batch 1 is DONE (§0.198; guide §18b91).** The five save screens (the
     contact rail, Log Activity, New Task, the deal window and an account's
     Parent) save the record picked; a name typed and not picked saves only
     when exactly one record has it; a field nobody touched keeps its link;
     a link the user can't open is said, with an × that removes it. The
     deals endpoint keeps and checks `accountId` — a merged-away one links
     the account it was merged into — and a merge moves it; a stale list's
     save never unlinks it. On a single save an account's parent obeys the
     parent rule and keeps its tier wherever it still fits (D21) — a
     merge's re-parenting does not run the rule yet (§4.7); a delete's Undo
     (an Admin's) puts each account it deleted or promoted back as stored —
     its fields, parent, tier, owner and created date (the date since §0.316) — and
     moves no deal; a sub-account another session moved since is refused.
     A move or a merge made since §0.198 moves up the
     deals it would leave on a site — by id; by name only where no other
     account has the name — to the account above it, except a merge into a
     site with no live account above it (D22; §4.2's "D22's edges"); deals
     already on a site stay there until changed by hand (UKG's 6, §2.4) — a
     delete's Undo moves none.
     Merge-archived records leave the
     pickers, and a name
     only they have names the record each was merged into. The unreachable
     copies are deleted. What it found and left is filed in §4.2, §4.4,
     §4.6, §4.7, §4.8 and §6.
   - **Batch 4 is DONE (§0.199; guide §18b92).** A link a write names anew
     — a contact's account and org chart; an activity's account, deal, lead
     and contacts; a task's account, deal and contacts; a deal's contacts; a
     bulk account row's parent; a dispatch customer's account; a dispatch
     job's customer, location, account and deal — must be a live row of the
     org (any of its records, E3); one merged away links the record it was
     merged into (E2); an id the row already holds is never asked again. The
     five CRM creates answer 409 for an id another org holds. An Admin's
     backup restore clears, on the rows it restored, every link that names
     no row of the org — a deal's account too — and says how many (E4). A
     screen that copies a link (a task's completion notes, a dispatch job)
     leaves off one the server refuses; the accounts CSV import finds a
     parent among the live accounts. What it found and left is filed in
     §4.2, §4.4, §4.5, §4.6, §4.7, §4.8 and §6.
   - **Batch 4b-1 is DONE (§0.201; guide §18b94)** (Jeff, 14 Oct: "Three
     batches, Dispatch first"). Dispatch's links — a job's crew (one link),
     vehicle, reserved units, service plan, follow-up and parent job (never
     the job itself); a vehicle's technician; a technician's vehicle and
     login; an equipment unit's holders; a customer's plan and preferred
     technician; a plan visit's plan; a time-off block's technician — must
     be a row of the org when a write names them anew (any row, inactive
     too: "Any row of the org"). A technician's login is a member of this
     org, picked on the screen and stored as their Clerk identity — a
     Technician linked on the screen was never matched at sign-in ("Fix it
     in 4b-1"). The restore clears them too. What it found and left is
     filed in §2.3, §4.2 and §4.4.
   - **Jeff's rules (11 Oct), for every batch:**
     - a name typed in full that matches exactly one account by `searchKey`
       saves as that account, under its own spelling. Two or more are
       refused (pick from the list, which names each parent). None is
       refused. A field nobody touched keeps its saved link as stored ("One
       match saves, two refuse");
     - merge-archived accounts and contacts leave the pickers. A record
       already linked to one keeps its link ("Yes, hide them");
     - an account keeps its tier wherever it still fits: account, then
       business unit, then site; a top-level account is an account; a
       sub-account ranks above its parent; nothing sits under a site. Only
       what no longer fits changes, and a move that would put anything below
       a site is refused ("Keep what fits", D21 — decided after a SELECT of
       UKG's tiers, 11 Oct: 416 sites stand straight under a top-level
       account);
     - a move or a merge moves up the deals it would leave on a site — by
       id; by name only where no other account has the name — except a
       merge into a site with no live account above it: a move that makes
       an account holding deals a site, or a merge into a site, moves those
       deals up to the account above it, its Site Name the site, in the
       same write ("Move them up", D22). It moves only what the move or
       merge would leave on a site: deals already on one stay (§2.4); the
       rest it leaves are §4.2's "D22's edges".
   - **Batch 2 is DONE (§0.214; guide §18b104)** (Jeff, 28 Oct: "Refuse,
     name both", "Open, ask to pick", "Refuse it"; docs/design/links-batch-2/).
     Dispatch's customer is found by one rule (dispatchCustomer.js): the one
     customer linked to the deal's account, else the one of its name — a
     deal with an account id takes only one linked to no account; two or
     more is refused, naming each by number (quote -> job a 409, New Job
     "pick from the list"). A name typed in New Job saves as the one
     customer or live account of it; two refuse. A refused New Job Save's
     customer and location are reused by the retry. A second customer for
     one CRM account, made or linked by Dispatch's customer save, is refused
     by the server (a merge, a restore or two writes at one instant can
     still make one — §4.4). The header search's account
     rows name their parent, and count each open deal once. What it found
     and left is filed in §4.4.
   - **Batch 3:** CSV import and merge (§4.7) — **designed and answered;
     built and SHIPPED 4 Nov, the forty-fourth ship**
     (docs/design/links-batch-3: the map read 29 Oct over
     `aeafb2d`, the design and its critics, Jeff's twelve answers of
     29 Oct, each the Recommended, and the census). Four steps: 3a the
     account import, screen and server together; 3b the contact and deal
     imports; 3c the merge's links; 3d the merge's placement. **3a built
     (§0.215; guide §18b105), its browser check PASSED, committed `321643e`, pushed to dev 30 Oct (`29e2f44..722ed8d`), SHIPPED 4 Nov, the forty-fourth ship**: the
     account import's names each one record or the row refused at Preview,
     sent by depth; the accounts bulk create placed by the parent rule, the
     bulk overwrite moving and renaming nothing. **3b built (§0.216; guide
     §18b106), its browser check PASSED as Jeff and as Karen, committed `ef075eb` (30 Oct, on Jeff's word, "Commit it"); pushed to dev 30 Oct on Jeff's word ("Push to dev"): `306be1f..94f266f` at 15:20:53 UTC, accelerep.netlify.app serving `index-D2hmxC5q.js` (the local build's hash) from 15:21:45 UTC, the Tests run GREEN (gates, unit, integration; completed 15:22:49 UTC); SHIPPED 4 Nov, the forty-fourth ship** (Jeff, 30 Oct:
     "begin"; Q13 "Refuse both", Q14 "Keep what's stored"): the contact
     and deal imports' names each one record or the row refused at
     Preview; a contact linked by id, a new company made once; a deal on
     its account by id; the deals bulk paths linked by the single save's
     rule; a blank Sales Rep the importer's by id; an Overwrite's blank
     cell keeps what is stored. **3c built (§0.218; guide §18b108), its
     browser check PASSED as Jeff, committed `98a26e3` (31 Oct, on Jeff's word, "Commit c"), pushed to dev 1 Nov, SHIPPED 4 Nov, the forty-fourth ship** (Jeff, 30 Oct: Q15 "Still
     on survivor", Q16 "Skip if shared", Q17 "Show it to pick", Q18 all
     three): contacts moved by id and back with their own company; renames
     within the pair; a claim with its deal; a contact's Company with its
     account; two merges at once refused; each record counted once.
     **3d built (§0.219; guide §18b109), its browser check PASSED as Jeff,
     committed `afb0578` (1 Nov, on Jeff's word, "Commit d"), pushed to dev 1 Nov, SHIPPED 4 Nov, the forty-fourth ship** (Jeff, 31 Oct: "Then d"; Q19 "Judge live rows only", Q20
     "Keep the lift allowed", Q21 "Only what the move changes", Q22 "Warn,
     keep Merge"): a merge refused, nothing written, saying what to move
     first, where it would close a loop, put an account under a site or
     change a moved account's tier; no tier resolved; D22's namesakes live;
     the Undo reads the survivor's deals with no id by its name; the scan
     marks a pair in one hierarchy; the window warns. Batch 3's four steps
     are built. **§0.220 built, its browser check PASSED as Jeff (a
     refused merge pressed on his word), committed `b8a9f24`, pushed to
     dev 1 Nov (`ae439be..0d1f35b`, Tests GREEN), SHIPPED 4 Nov, the forty-fourth ship** (Jeff, 1 Nov: "do
     that"): the refusal's words read two records of one name apart, each
     merge card shows its level, the refusal box in the warm colours.
   - **Batch 4b-2a is DONE (§0.202; guide §18b95)** (Jeff, 15 Oct: "Small
     batch first"). A member's save never takes the login link, the status
     or the access from the request — access changes only by the
     Deactivate / Reactivate request; a Manager's save reaches only a Sales
     Rep's row; a save naming no member of this org answers 404 and creates
     nothing; a Manager's invitation to an address a member holds only
     resends a Sales Rep's open invitation; the Annual / Quarterly switch is
     an Admin's. What it found and left is filed in §4.6 and §6.
   - **The quota batch is DONE (§0.203; guide §13, §18b96)** (Jeff, 15
     Oct). A Sales Rep's quota is a plan per fiscal year — a yearly figure
     broken into the company's quarters or months (an Admin's setting on
     Settings → Company → Fiscal year), which may ramp and must add up to
     it; Admins and Managers set it, past years too, on the Sales Manager
     tab's board, one save refused whole when a rep's figures do not add
     up; every other save keeps it; every reader names its year; a rep's
     Home card and Reports read their own; no quota reads "No quota set".
     A company's quarters come from its own fiscal start on every screen
     and job, January when none is saved. The Annual / Quarterly switch is
     gone. What it found and left is filed in §2.2, §4.2, §4.5 and §4.6.
   - **Batch 4b-2, the sales links, is DONE — in two** (Jeff, 16 Oct:
     "Two batches"; the decisions of 15 and 16 Oct in §4.6). The census
     (SELECT,
     counts only, 16 Oct): no stored link names another org's record or
     nothing — 44 quote lines, every member's team and pin, the one rule
     assignee (blank) — and Accelerep QA's one claim, whose SPIFF was
     removed, is already approved.
     - **4b-2b is DONE (§0.204; guide §18b97):** SPIFF claims' deal and
       SPIFF, export runs (no schedule; 409), quote lines' product (409),
       automations' create-task assignee; a claim save never creates a
       claim or clears its SPIFF or rep; a claim's Approve / Reject sends
       only what it changes; the claim Delete button — a Manager's list
       their own team's ("Narrow to their team") — and the SPIFF Active /
       Inactive control; a claim with no amount reads a dash, not a crash;
       a quote line that is no line, or lines that are no list, refused
       (400); Reject no longer red. What it found and left is filed in
       §4.2, §4.6 and §4.8.
     - **4b-2c is DONE (§0.205; guide §18b98):** members' team and pinned
       reports — a team an entry of this org's teams list, a pin a saved
       report of it, any of either, asked where a write names one anew;
       pins written only by the member's own Pin; the forecast call sends
       only its field, `{ id, forecastCalls }` (the field is the rep's
       whole calls map — §4.6; **one figure since §0.315**); the restore — every date column, "records
       restored" counting only rows written, the rows refused, not reached
       and already here each said, the audit row naming each table whose
       rows were refused or not reached, with the count — and the clean-up
       of quote lines' products, teams and pins; the import window shows
       the restore's answer ("Fold it in"); a backup snapshot's id is
       unique ("Fix now"). Jeff's other answers of 16 Oct stand: the member
       profile page's whole-row save is its own batch ("File it, own batch
       next" — below); a restored member's login link and role stay filed
       ("Keep it filed, named" — §4.6). What it found and left is filed in
       §2.2, §4.3, §4.6, §4.7 and §4.8.
     - **Then, the member profile page sends only what changed — step A
       DONE (§0.211; guide §18b102), step B DONE (§0.212)** (§4.3's "The Settings → Users profile
       page PUTs a member's whole cached row"; Jeff, 16 Oct: "File it, own
       batch next"; 17 Oct: "Undo, cleanup, profile" — the third; 26 Oct:
       "Your change wins", "Only who they report to", "Steps A and B", "Fix
       the move, file the rest", "File it"). Step A: the page sends the
       fields it edits that changed — a Full name with First and Last
       cleared, a team by its id with its name — moves the member between
       teams' lists by id straight after, sends the role last and alone,
       holds the member as stored after a save, and says what did not land;
       the Manager box sets who the member reports to and nothing else.
       Built 27 Oct; its browser check passed 27 Oct (Accelerep QA, as
       Jeff and as Karen); committed on dev and pushed 27 Oct. Step B
       (§0.212; Jeff, 27 Oct: "Start step B"): a member's manager stored
       by id (`profile.managerId`, a member of this org, never themselves
       — the server asks it where a write names it anew, keeps the name
       and the id paired, and a restore clears a stray one), picked by a
       type-ahead, and read by the band, the Users list and the export.
       Built 27 Oct; its browser check passed 27 Oct and found a popover's
       close throwing on a resize — fixed with it, the Manager box's list
       and the Users and Industries row menus (two of them shipped);
       committed on dev 28 Oct and pushed 28 Oct. Filed
       beside it: the forecast call's one-figure save (§4.6; **built in §0.315**), the page's
       leave guard and the rest the batch found (§4.3, §4.6, §6), and the
       teams list saved from the app's copy (with batch 4b-3, below).
   - **Batch 4b-3:** the ids inside settings (teams, territories, crews,
     quote templates) and a service plan's visit template (§4.6) — designed
     1 Nov (docs/design/links-batch-4b3: the map, the census, Jeff's answers
     — every one the Recommended; four steps, A, C, D, then B). **Step A
     built 1 Nov (§0.221; guide §18b111), committed `30d7adf`, pushed to dev
     2 Nov (`0d1f35b..c8f1440`, Tests GREEN), SHIPPED 4 Nov, the forty-fourth
     ship:** each list's links and shape, the restore's clean-up, a team
     note's team, integrationRequests the server's. **Step C built 2 Nov
     (§0.222; guide §18b112; docs/design/links-batch-4b3/STEP-C.md),
     committed `9ce4dc6`, pushed to dev 2 Nov (`c8f1440..f218421`, Tests
     GREEN), SHIPPED 4 Nov, the forty-fourth ship:** a team's name paired
     with its id, a rename renaming every holder, no new duplicate name, a
     removed member off the lists, TeamModal clearing no one it does not
     hold. **Step D built 2 Nov (§0.223; guide §18b113;
     docs/design/links-batch-4b3/STEP-D.md), committed `a1de400`, pushed to
     dev 2 Nov (`f218421..ed394c5`, Tests GREEN), SHIPPED 4 Nov, the
     forty-fourth ship:** a plan's visit template and covered job types this
     org's entries, the list itself stored, the legacy seed skipping what
     exists. **Step B-1 built 2 Nov (§0.224; guide §18b114;
     docs/design/links-batch-4b3/STEP-B.md), committed `a03b958`, pushed to
     dev 4 Nov (`ed394c5..80b21fb`, Tests GREEN), SHIPPED 4 Nov, the
     forty-fourth ship:** the server — a settings save writes only its keys,
     each with a revision token compared in the write; a stale one refused,
     nothing written, no member renamed; every other writer merges only its
     own. **Step B-2 built 2 Nov (§0.225; guide §18b114 rule 9; STEP-B.md
     §4a), committed `438d974`, harness deferred, graded green in the one
     scoped run (3 Nov: 2,830/2,830 caught), pushed to dev 4 Nov
     (`ed394c5..80b21fb`, Tests GREEN), SHIPPED 4 Nov, the forty-fourth
     ship:** the people screens send each list's token through one sender; a
     stale refusal reads the latest and says so — §4.3's two stale-tab items
     done (a tab loaded before it still puts a list back until it reloads;
     prod did until the forty-fourth ship). **Step B-3a built 2-3 Nov
     (§0.226; guide §18b114 rule 10; STEP-B.md §4b), committed `a463e99`,
     harness deferred, graded green in the one scoped run (3 Nov: 2,830/2,830
     caught), pushed to dev 4 Nov (`ed394c5..80b21fb`, Tests GREEN), SHIPPED
     4 Nov, the forty-fourth ship:** every draft panel of Settings sends the
     tokens it opened with; a stale refusal shows the panel again on the
     latest and says so, and both leave guards say the change was not saved.
     **Step B-3b built 3 Nov (§0.228; guide §18b114 rule 11; STEP-B.md §4b),
     committed `724e98c`, harness deferred, graded green in the one scoped
     run (3 Nov: 2,830/2,830 caught), pushed to dev 4 Nov
     (`ed394c5..80b21fb`, Tests GREEN), SHIPPED 4 Nov, the forty-fourth
     ship:** Pipelines, the holiday calendar, Edit brand and the Sales
     Manager name their tokens — one save at a time, a stale refusal shown on
     the latest and said. **Step B-3c built 3 Nov (§0.229; guide §18b114 rule
     12; STEP-B.md §4b), committed `5af8c64`, harness deferred, graded green
     in the one scoped run (3 Nov: 2,830/2,830 caught), pushed to dev 4 Nov
     (`ed394c5..80b21fb`, Tests GREEN), SHIPPED 4 Nov, the forty-fourth
     ship:** Connected apps reads the settings prop and names its tokens —
     every settings screen now does. The one scoped run over B-2, all of B-3
     and §0.227 (`node scripts/mutate-scope.mjs --base 3110feb`) came back
     green 3 Nov: 2,830/2,830 caught after a printed green baseline, exit 0
     (state §0.229). Pushed to dev 4 Nov (`ed394c5..80b21fb`, Tests GREEN);
     the full run before the ship came back green the same day: 4,183/4,183
     caught after a printed green baseline, exit 0 (state §0.229). SHIPPED 4
     Nov, the forty-fourth ship (the state header), `JOBS_ENABLED` read first
     (J-B14).
     With it
     (Jeff, 26 Oct: "Fix the move, file the rest" — the profile batch's P6,
     P28, P29): the member profile page and TeamModal save the whole teams
     list from the app's copy, loaded at sign-in, so another Admin's team
     edit made since is put back (UsersDetail.jsx `handleSave`,
     TeamsDetail.jsx TeamModal; settings.mjs replaces `teams` whole); a
     ~~member's team name can differ from the team their id names (the
     rename cascade skips inactive members, and a member's PUT in it can
     fail — the Monday digest matches by the name); and two teams of one
     name can be made (TeamModal checks only that a name is given) — the
     profile page numbers the second, "East (2)" (§0.211)~~ — these two
     DONE in §0.222 (step C: the name paired with the id, a rename renaming
     every holder, no new duplicate name) (found unmarked 2 Nov); the
     put-back DONE in §0.225 (step B-2: the profile page and TeamModal send
     the token of the list they read; committed `438d974`, pushed to dev 4
     Nov, SHIPPED 4 Nov, the forty-fourth ship).
   - **A merged-away account or contact leaves the tabs' lists — DONE
     (§0.206; guide §18b99)** (Jeff, 16 Oct,
     after merging UKG's "Resinall, Inc." into "Resinall": "It said it did it
     but both still show on the account list" — SELECT from 20:20 UTC: "Resinall,
     Inc." stored merged, `merge_archived` true, archived 20:18:01 UTC, its
     audit "merged in · 0 references repointed"). Also seen: "Evonik -
     Lafayette", two sites, one of them merge-archived (SELECT 9 Oct). Since
     §0.198 the pickers leave the archived one out, and since §0.209 so do
     the four the cleanup batch named (the document link picker,
     Dispatch's two account pickers and Reports' "Select contacts to add
     to this deal" — guide §18b99 rule 5); until §0.206 it was still listed — by the
     Accounts tab if it stands at the top level, else by its parent's
     Sub-Accounts (where it stands was not read), since a merge leaves the
     merged-away row's parent as it was (its archive write, merge.mjs:261,
     sets no parent) — because the accounts GET does not filter
     archived rows (read in code 11 Oct; again 16 Oct: the GET selects every
     account of the org, the tab filtered none). Jeff, 16 Oct: "Hide
     them" — merged-away accounts leave the Accounts tab and Sub-Accounts,
     the record kept (the server's merge reverse — a merge's Undo on
     screen since §0.207 — and the links that resolve through it
     unchanged); "Right after
     4b-2c" — a batch of its own, the Contacts tab
     checked for the same gap with it. Mapped and designed 16 Oct (read
     only: two mappers, a designer, two critics): the hiding belongs in the
     screens, not the accounts GET or the app's loaded lists — those must
     keep merged-away rows, through which links, chips and pickers reach the
     record each was merged into, and an Admin's "delete every listed
     contact" compares against the whole loaded list. The census (SELECT,
     counts only, 21:13 UTC): UKG holds 3 merged-away accounts and 5
     merged-away contacts; no live account stands under a merged-away
     parent, and no live contact or deal names a merged-away account, in
     any org. Jeff, 16 Oct: "Hide contacts too" — merged-away contacts leave
     the Contacts tab, an account's People list and the contact counts, in
     the same batch. Done: a merged-away account or contact leaves the
     Accounts tab, an account's Sub-Accounts, the Contacts tab, an account's
     People list and the contact counts beside them; the record is kept —
     the app's lists, their loads and both GETs still hold it. Jeff, 17 Oct:
     "Export follows the list" — each tab's Export follows its list
     (Settings → Data's export runs and the backups keep every row); App's
     rollup follows the one sub-account rule, built in by default and his
     to veto (§2.4). The census's UKG is `org_3CwnbloUXZQl0e6KtDhXFXRK8UD`,
     the prod instance's. What it found and left is filed in §2.2, §2.4,
     §4.2 and §4.7.
     - **A merge's Undo on screen — DONE (§0.207; guide §18b100)** (Jeff,
       16 Oct: "Undo as its own batch next"; 17 Oct: "Undo, cleanup,
       profile" — the first of the three): every merge screen said merges
       were reversible (the merge windows "Reversible afterward", the scan
       pages and Settings "fully reversible"), but no screen called the
       server's reverse (`reverseMerge`, `reverseContactMerge` in useMerge
       — read in code). Since §0.206 a merged-away record also leaves the
       Accounts and Contacts tabs, an account's Sub-Accounts and People
       list (the header search, Reports and a match by name (§4.7) still
       reach it; a link to a merged-away account opens the account it was
       merged into where the caller's list holds that live, and the
       merged-away row only where it does not), and no screen could undo
       its merge until §0.207. The server's reverse could put a survivor
       back under a parent merged away, deleted or moved under it since
       (§4.7's item, closed by §0.207).
       Mapped and designed 17 Oct (read only: three mappers — the server,
       the client, the app's undo patterns — a designer and two critics).
       Read in code then: no screen kept a merge's `mergeLogId` (the merge
       answers it); nothing read `merge_log` but merge.mjs, and no age
       limit was enforced anywhere (the "30-day" comments were not
       implemented); the reverse checked only that the log was this org's,
       of its kind and not yet reversed — so (reasoned from the code, not
       run) it answered 200 and moved links back to a record deleted since,
       overwrote edits made since, and two at once could both apply (run
       on that code later, I8's second Undo was refused — the race is
       reasoned, not seen; state §0.207). Jeff, 17
       Oct — where the Undo is once the toast is
       gone: "Past merges on each page" (a list on each Find & merge
       page, newest first, each with its Undo or why it has none); how
       long: "No limit, safety checks decide"; edits made since: "Keep
       later edits" (only what still holds what the merge wrote is put
       back, the rest kept and counted; a deal's account and its name
       move together); a merged-away record deleted since: "Undo refuses
       and explains" (deleting stays as it is); the screen's own `merge`
       audit row: "Drop the screen's row" (the server's row names who and
       holds the undo id); four defects in the same hook — a merge answer
       after an org switch auditing into the new org, contacts, tasks and
       activities not re-read after a merge, the scan not re-run after an
       Undo, a lost answer read as "Merge failed": "Fix all four now"; the
       browser check: "Yes, real merge and Undo" (two TEST accounts and
       two TEST contacts in Accelerep QA, his go asked at the merge); the
       words: "Approve as written" (the toast "Merged “X” into “Y” · ↩
       Undo", 5 seconds as the delete toasts — stated, no objection).
       Done: a merge offers its Undo in the toast for five seconds and
       under Past merges at the foot of each Find & merge page, with no
       age limit; an Undo sends its log id alone, puts back only what
       still holds what the merge wrote — a deal's account id and name
       together, a contact's company by name only while it is not linked
       to the survivor by id, a deal moved up by its lift alone — and, of
       accounts (the survivor's place and the sub-accounts the merge
       moved), only where the house parent rule puts them back
       (`restorePlace`, as a delete's Undo meets it), and no deal by its
       id onto a site; it keeps the rest and says how many records it
       left as they are now, and is refused in words, writing nothing,
       when the merge was undone, either record was deleted, the
       survivor was merged into another record since or the record
       merged away is no longer merged into it; its one batch claims the
       log and un-archives the record first, each aborting it unless it
       wrote its row. The merge hook acts only in the org that merged,
       writes no audit row, reads contacts, deals, tasks and activities
       again after a merge and its Undo (and accounts after an
       account's), and says a lost answer may have landed; the five list
       loads, Past merges and the scans drop an answer a later one
       overtook; the copy says what is offered. Jeff's second set (18
       Oct, after the second fix round) is built: "Leave such deals and
       count them", "New words", "Yes, both" (the parent rule keeps and
       counts, never refusing the whole Undo; contacts follow the deals'
       rule) and "Accept the limits" (merges logged before §0.207). His
       third set (18 Oct, after the last fix round) is built too: Past
       merges' confirm in his corrected text ("Use the corrected text"),
       and the deals the Undo leaves where they are — by name alone, or a
       site's own from before the merge — as built ("Ship as is, file the
       edge"; the name-only case filed for batch 3, §4.7). What it found
       and left is filed in §2.2, §2.4, §4.2, §4.7 and §6.
     - **Merged-away records leave every other list — DONE (§0.208,
       §0.209, §0.210; guide §18b99, §18b101)** (Jeff, 16 Oct: "One
       cleanup batch next"; 17 Oct: "Add them to the cleanup batch",
       "Undo, cleanup, profile"; 18 Oct: "Three steps" and his seven other
       answers, docs/design/cleanup-batch/ANSWERS.md; 23 Oct: "File it,
       fix in §0.210"): THE GUARD class-wide (§0.208); every screen
       (§0.209); and the numbers and the server's answers — "# of
       accounts" and the report engine, Reports' industry chart, Settings'
       Segments, Industries and Buyer Personas counts, both "View
       accounts" items ("Not available yet"), the merge windows' counts
       and the delete warning, the public API and the quote email — with
       §0.209's one defect, Dispatch's empty box (§0.210). The browser
       checks of §0.209 and §0.210 passed in Accelerep QA (23 Oct; §0.208
       was tests and CI only). What the batch found and left is filed in
       §2.2, §4.1, §4.2, §4.3, §4.4, §4.5, §4.6, §4.7, §4.8, §5 and §6.
       Next in Jeff's order: the member profile page (above) — step A
       done (§0.211), step B done (§0.212) — pushed to dev 27 and 28 Oct,
       SHIPPED 4 Nov, the forty-fourth ship.
2. **AI scoring batch 1, the model choice** (§3.1). **The four decisions
   made 9 Nov**, each the Recommended (Jeff: "1 recommended" through "4
   recommended"; docs/design/ai-scoring/ANSWERS.md). **Batch 1 designed and
   answered 9 Nov** (docs/design/ai-scoring/DESIGN.md; Q1-Q4 each the
   Recommended, Q4 all three): the chosen model with one fallback, the model
   kept and audited, "Available to" on scoring and the report builder's Ask
   AI, the budget and the mock AI controls out, the cause named. **Built 9 Nov
   (state §0.238; guide §18b121) — committed `3395b01`; pushed to dev 10 Nov** after the one
   scoped run (3,262/3,262; `b494e03..9dc9944`, Tests GREEN); its browser check PASSED as Karen
   and as an Admin, its dev checks on 10 Nov (a real score, the key check).
   **SHIPPED 16 Nov, the forty-sixth ship** (`6d8fecb..a73c618`; the full
   run first, 6,104/6,104 caught — state §0.251). Next in §3.1: the
   close-date history column
   (decision 3) — **built 10 Nov (state §0.239; guide §18b122), the column
   applied on Jeff's go — committed `de2bd08`; pushed to dev 11 Nov (`9dc9944..25ff73a`, Tests GREEN); SHIPPED 16 Nov, the forty-sixth ship**, its browser
   check PASSED as Jeff and as Karen — then batch 2. **Batch 2 started 17
   Nov** (Jeff: "lets start the advanced deal scoriung project"): designed
   and answered 17 Nov (docs/design/deal-score/DESIGN.md and ANSWERS.md —
   Q1-Q5 each the Recommended, "All recommended"), split in two — **2A**
   the deal score (a chance of winning, on the server, kept on the deal,
   in the health score's place) and its per-org learner, idle until an org
   has 20 teaching deals (none has today); **2B** Claude explains it. Next:
   2A's code map, then the build. **2A built 17 Nov (state §0.256; guide
   §18b130)** — its own Q6-Q9 answered (ANSWERS.md), the column applied on
   Jeff's go; its browser check PASSED as Karen and Jeff 17 Nov (two fixes
   found in it and made). **2B built 17 Nov (state §0.257; guide §18b131)**:
   Claude explains the win chance, its own number retired; its browser check
   PASSED as Jeff and Karen (the explanation itself on dev, after a push).
   **2C designed and answered 17 Nov** (docs/design/deal-score/DESIGN-2C.md;
   ANSWERS.md "Batch 2C" — Q1-Q3 each the Recommended): the alert fires on a
   fall into Critical, the API adds `win_chance`, a rep's own switch.
   **2C built 17 Nov (state §0.258; guide §18b132)**; its browser check
   PASSED as Karen (the alert itself on prod's hourly pass, after the ship).
   Batch 2 is done. **Batch 3 designed and answered 17 Nov**
   (docs/design/deal-score/DESIGN-3.md; ANSWERS.md "Batch 3" — Q1-Q4 each
   the Recommended): its first part now — log each next action Claude gives
   and whether the deal moved, meeting prep shows it, Settings counts won
   deals with history, Home's Velocity win says only what is true; the
   comparisons from wins once an org has 10 won deals with history (none has
   one today). Q5 answered 17 Nov ("Nightly, alerts + next steps"): the
   log's outcome check, never run, runs in the nightly deal-scoring pass.
   **Batch 3's first part built 17 Nov (state §0.259; guide §18b133)**; its
   browser check (Home) PASSED as Karen — meeting prep's next step on dev,
   after a push, with Explain. **Batches 2A-3 pushed to dev 17 Nov**
   (`814e309..a5c38bb`, Tests GREEN) after the full run (6,282/6,283, its
   survivor fixed). The dev check PASSED as Karen 17 Nov (a real Explain,
   meeting prep's next step, the logged row read back; two findings, §4.2).
   **SHIPPED 18 Nov (UTC), the forty-seventh ship** (`a73c618..4a32c00`;
   prod's nightly deal scoring first runs 06:00 UTC 18 Nov). Next: batch 3's
   comparisons wait on an org's 10th won deal with a history.
3. **Escape in the tabs** (§4.1): the in-tab layers join the order, as every
   app layer did in §0.189. **Designed and answered 4 Nov** (Jeff's ten
   answers; docs/design/escape-tabs/DESIGN.md and ANSWERS.md): four batches —
   the mechanism and the CRM tabs, Dispatch, Settings, the inline Escapes and
   the document picker. **Batch 1 built 4 Nov** (state §0.230): the
   mechanism and the CRM tabs' 18 layers. **Batch 2 built 5 Nov** (state
   §0.231): Dispatch's 8. **Batch 3 built 5 Nov** (state §0.232): Settings'
   45, and every inline Escape in Settings. **Batch 4 built 5 Nov** (state
   §0.233), the last: the document picker at a place of its own, the people
   chooser's list a popover, every inline Escape in src checking the mark.
   **All four built and pushed to dev 5 Nov** (`2942d6c..e1eb8bf`; the one
   scoped run first, 3,428/3,428 caught; Tests GREEN); **SHIPPED 9 Nov, the
   forty-fifth ship** (`d43c16f..6d8fecb`; the full run first, 4,301/4,301
   caught — state §0.233).
4. **Deal data** (§4.2):
   - notes appended on the server;
   - a contact's Undo keeping the row's owner (an account's keeps it since
     §0.198).
   **Designed and answered 9 Nov** (docs/design/deal-data/DESIGN.md and
   ANSWERS.md — Jeff's four answers, each the Recommended): the map found
   the class wider — the deal window's Save and the Closed Lost dialog
   write a tab's old notes back too, and stage history is written whole
   from the browser by three writers (UKG: 11 deals with history); the
   census (SELECT only) — four notes in all, nothing to migrate. Q1 each
   note one operation the server applies; Q2 the server stamps the author
   and time, only the author edits or deletes; Q3 stage history the
   server's, as the CSV path's; Q4 a contact's Undo a restore keeping the
   stored owner by id, for any role that may delete it. **Built 9 Nov
   (state §0.236; guide §18b119), its browser check PASSED as Karen —
   committed `1905c5d`; pushed to dev 10 Nov** (the one scoped run first,
   3,262/3,262; a note posted on dev): a note one operation the server applies
   (compare-and-set), stamped by the server, only its author changing it; a
   whole list refused; a stage move appended to the stored history in the
   write; a contact's Undo a restore keeping its stored owner by id.
   **SHIPPED 16 Nov, the forty-sixth ship** (`6d8fecb..a73c618`; the full
   run first, 6,104/6,104 caught — state §0.251).
5. **Email links** (§4.5): the `?deal=` reader, and the footer's preferences
   link.
   **Designed and answered 9 Nov** (docs/design/email-links/DESIGN.md and
   ANSWERS.md — Jeff's four answers, each the Recommended): the map found
   the class wider — `?tab=tasks` (two emails, four texts), `?tab=reports`,
   the digests' and AI alert's `/settings` footers, and five deal emails and
   the deal texts linking the bare app, all opening Home; only `?quote=` is
   read. Q1 the whole class, one link shape and one reader; Q2 a link to
   another of the member's orgs switches, then opens; Q3 a record they can't
   open says so; Q4 the weekly summary opens the Pipeline tab. **Built 9 Nov
   (state §0.237; guide §18b120), its browser check PASSED as Karen —
   committed `15b8197`; pushed to dev 10 Nov** (the one scoped run first,
   3,262/3,262; the reader checked on dev, a switch of org included): one link shape (`appLink`) and one reader;
   every deal, task and quote link names its org; a preferences link opens
   the Notifications tab. **SHIPPED 16 Nov, the forty-sixth ship**
   (`6d8fecb..a73c618`; the full run first, 6,104/6,104 caught — state
   §0.251).
6. **The save cleanup batch** (Jeff, 10 Nov: "Cleanup batch" — the items
   §0.241 filed). **Designed and answered 10 Nov**
   (docs/design/save-cleanup/DESIGN.md and ANSWERS.md — S "Parts 1-4 now
   (Recommended)", Q1-Q6 each the Recommended). **Parts 1-4 built 10 Nov
   (state §0.242; guide §18b125), `products.custom_price` applied on Jeff's
   go — committed `6342364`; pushed to dev 11 Nov (`9dc9944..25ff73a`, Tests GREEN); SHIPPED 16 Nov, the forty-sixth ship**, its Admin browser check PASSED
   as Jeff: a save writes only what it names (the products PUT a strict
   update, 404 for an id the org does not hold; the export schedule and
   GDPR request PUTs merged over the stored row; the backup schedule field
   by field; who made a row the server's); Custom / Variable Price a real
   column; the Price Book sends only what changed and says a refusal; a
   percent a request names anew in range or refused naming the field; a
   day shown for an instant the member's day. **Parts 5-6 built 10 Nov
   (state §0.243; guide §18b125 rules 5, 7 and 8; Q7 "Send only what's
   missing (Recommended)") — committed `94b5729`; pushed to dev 11 Nov (`9dc9944..25ff73a`, Tests GREEN); SHIPPED 16 Nov, the forty-sixth ship**, its
   rep-path browser check PASSED as Karen, its Admin check as Jeff
   (the import card not opened: QA holds no old list): a refusal said in the server's words or plain ones
   (`readRefusal`, `failureWords`) in the four Settings panels, Backup,
   New quote and the Documents library, THE GUARD
   tests/refusals-said.test.mjs; a backup's file saved only when the
   server sent it; the backup schedule never written from values never
   read; the Dispatch legacy import sends only what the tables do not
   hold. **The rest of the
   sweep** — designed and answered 11 Nov (docs/design/refusal-sweep/,
   DESIGN.md and ANSWERS.md, committed `058469e`: twelve Parts; Jeff, 11
   Nov: "Refusal sweep", then "Parts 1-4 now (Recommended)" and Q1-Q20
   "All Recommended (Recommended)"). **Parts 1-4 built 11 Nov (state
   §0.245; guide §18b125 rules 5 and 9) — committed `b1b56e7`; pushed to dev 12 Nov (`25ff73a..321143f`, Tests GREEN);
   SHIPPED 16 Nov, the forty-sixth ship; harness deferred, graded green
   in the one scoped
   run (12 Nov: 3,284/3,284 caught) and the full run of 15–16 Nov on
   `fba41c1` (6,104/6,104 caught)**, its rep-path browser check
   PASSED as Karen, the Admin check (Export) PASSED as Jeff: a refusal
   at a press with no error place of its own said in a press notice
   kept until its ✕
   (`pressNoticeOf`) — the Pipeline's stage drag (offered only to a member
   who may change deals) and the Tasks tab's ✓ and Snooze; the deal
   window's refused or unsent save in the house words; Reports' "Contacts
   on this deal" on one banner with a Close; Export's Delete on its banner
   and its two windows' saves inside the window, never `window.alert`;
   each optimistic change putting back only its own copy; Home's dead
   Complete removed (Q5). **Parts 5-7
   built 11 Nov (state §0.246; guide §18b125 rule 5, since §0.246; Jeff,
   11 Nov: "proceed", Q9-Q17 answered) — committed `16b0ffb`; pushed to dev 12 Nov (`25ff73a..321143f`, Tests GREEN); SHIPPED 16 Nov, the forty-sixth ship;
   harness deferred, graded green in the one scoped run (12 Nov:
   3,284/3,284 caught) and the full run of 15–16 Nov (6,104/6,104
   caught)**, its Admin browser check PASSED as Jeff, the
   rep-path check PASSED as Karen: no refusal on a timer, each
   said beside the control pressed — Reports' saves (tied to the screen
   pressed, `refusalHere`), Activity history's "Save as report", the
   holiday Sync — and a success's timer clearing only that success;
   Dispatch's time off naming each job it left on a technician, and why,
   on a banner above every view (`notFreedWords`), a landed block whose
   answer cannot be read still returning its jobs; the quote PDF saying
   why it was not made (`quotePdfOf`), one request at a time, the print
   copy a button with its lines to the cent; the coaching notes hook
   never rejecting, a failed load said on Home and Sales Manager, Home's
   "Mark read" a press notice; Quick Log's calendar box removed (Q16).
   **Parts 8-9 built 12 Nov (state
   §0.247; guide §18b125 rules 5 and 9, since §0.247; Jeff, 12 Nov: "lets
   proceed in that order", Q13, Q18 and Q19 answered; then "Name the
   unread (Recommended)" and "Fix in this batch (Recommended)") — committed
   `6cd6bf1`; pushed to dev 16 Nov (`321143f..87c2e23`, Tests
   GREEN); SHIPPED 16 Nov, the forty-sixth
   ship; harness deferred, graded green in the full
   run of 15–16 Nov (6,104/6,104 caught)**, its Admin browser
   check PASSED as Jeff, the rep-path check PASSED as Karen: a failure
   said in plain words in the swept files (`failureWords`; putSettings
   `refusalWords`, the ref kept; scan (iv)); a read that failed never a
   count, "none" or a passing check — the Settings overview's cards and
   its Health tile (naming the checks it could not read), Recently
   changed, Approval tiers, the corporate calendars, Job templates,
   Property types, Crews, and the API keys', Automations' and Webhooks'
   counts; Automations', Export's and Webhooks' Pause / Resume and Delete
   putting back only the flag, one request per row, a banner cleared by
   id; Webhooks reading its server's answers (wrong in prod since 11 May
   2026, `5772f63`) and the API page naming the same keys.
   **Parts 10-11 built 12 Nov (state §0.248; guide
   §18b125, since §0.248; Jeff, 12 Nov: "Start Parts 10-11") — committed
   `4f171d4`; pushed to dev 16 Nov (`321143f..87c2e23`, Tests GREEN); SHIPPED
   16 Nov, the forty-sixth ship; harness deferred, graded green in the full
   run of 15–16 Nov (6,104/6,104 caught)**, its Admin browser
   check PASSED as Jeff, the rep-path check PASSED as Karen: the record
   windows' saves (account, contact, task, activity, member, quote,
   product), the lead window, the account picker's Create and the AI
   score reading ok first, in the server's words and plain words; the
   duplicate scans and Past merges never a count or "none" over a read
   that failed; Dispatch's load, saves, invoice panel, address (Q20),
   Service due and New Job, and Service plans, likewise — a 403 the
   role's sentence (Q13); scan (iii) tightened.
   **Part 12 built 13 Nov (state §0.249; guide §18b125 rule 5,
   since §0.249; Jeff, 13 Nov: "Start Part 12"; Q4 answered) — committed
   `7211d3f`; pushed to dev 16 Nov (`321143f..87c2e23`, Tests
   GREEN); SHIPPED 16 Nov, the forty-sixth ship; harness deferred,
   graded green in the full run (15–16 Nov: 6,104/6,104 caught)**, its Admin
   browser check PASSED as Jeff, the rep-path check PASSED as Karen:
   the rest of src/ ok-first, in the server's words and plain words —
   Settings' Users, Audit log, MFA, Lead scoring and Connected apps, the
   Quotes, Reports, Sales Manager, Pipeline and Leads tabs, the header,
   the invitation import, the SPIFF claim, App's calendar and Settings
   loads, the document uploads, the bulk importer, the lead import and
   the outage banner; no failed or unlanded read a count, "none" or "Not
   connected"; on the Audit log's destinations, a document's record and
   the Sales Manager's tab a write whose answer proves nothing said as
   "may have been saved" (the maybe rule); Q4's "The server could not be
   reached." (`NETWORK_ERROR`); THE GUARD's scan (iii) over all of src/.
   Part 12
   was the design's last: what the
   sweep leaves is filed — the maybe rule's reach, one rule for a write
   whose answer proves nothing (decided 16 Nov, Jeff: "A" — to build, §4.8), scan
   (iv) over all of src/ (§6), and the batches' own items (§4.2-§4.8,
   §6). The design's map, Part by Part:
   - ~~the Kanban stage drag with no rollback; a task's complete and snooze
     un-ticking without a word (TasksTab); Reports' deal contact add,
     remove and persona~~ (DONE in §0.245, Parts 1-3; committed `b1b56e7`,
     SHIPPED 16 Nov, the forty-sixth ship — and HomeTab's PlateRow, once
     listed here, has drawn no Complete since `7ae0608`, 5 Jun 2026: its dead
     code removed, Q5);
     ~~calendar adds that only `console.warn`~~ (DONE in §0.246, Part 7:
     Q16 removed the box and the adds nothing reached — real meetings are
     §3.6's); ~~ExportDetail's delete error replacing the
     page and its `window.alert`~~ (DONE in §0.245, Part 4; committed
     `b1b56e7`); ~~the report save timers (4 s, 3 s) and the holiday
     sync's 6 s~~ (DONE in §0.246, Part 5); ~~coaching-note network
     rejects~~ (DONE in §0.246, Part 7); ~~`saveBlock`'s unassign
     failures~~ (DONE in §0.246, Part 6); ~~the quote PDF's silent
     fallback~~ (DONE in §0.246, Part 7 — the copy a button, so its
     `window.open` after an await, which may be popup-blocked, is gone;
     the design's OUT, §0.245, 11 Nov). Parts 5-7 committed `16b0ffb`, pushed to dev 12 Nov, SHIPPED 16
     Nov, the forty-sixth ship.
   - ~~about 20 other raw `e.message` sites in the swept panels and
     DispatchVehiclesDetail (§0.243's re-check, 10 Nov): a request that
     never reached the server says "Failed to fetch" there — said by
     `failureWords` instead (guide §18b125 rule 5); and
     DispatchVehiclesDetail's deletes still say "HTTP N"
     (DispatchVehiclesDetail.jsx:339, :381) — Part 8~~ (DONE in §0.247,
     Part 8: every one says `failureWords`, scan (iv) holding the swept
     files to it; the fleet's Deletes say the server's words, a 403 "Your
     role cannot delete vehicles." or "… equipment." (Q13); committed
     `6cd6bf1`, pushed to dev 16 Nov, SHIPPED 16 Nov, the forty-sixth ship).
     useOpportunities.js:41's deals load
     throws `'HTTP ' + r.status` (§0.247, 12 Nov — Part 8's build; read
     in code): Part 10 (§0.248) left it and the four record loads' twins —
     each reaches only a console catch, pinned by a WIRING test; that a
     failed load draws an empty list is filed in §4.2 (§0.248) — since
     §0.294 (24 Nov) the loads are readList's, in the house words, and the
     §4.2 item is fixed.
   - ~~outside the files the sweep owns, a body read before its response's
     ok check — the design's count over `f5f0139`, by the guard's own scan
     over src: 202 reads, 108 flagged (109 with the named BackupDetail
     read; "67 lines" here was an earlier line scan); Parts 1-2 cleaned the
     deal window's two and the task completion's (useTasks.js's calendar
     reads left with Part 7 in §0.246, and useActivities.js's; their saves
     wait for Part 10), not recounted — Parts 10-12 (Part 9's done in
     §0.247), area by area,
     each adding the files it cleans to `SWEPT`; Part 12 makes `SWEPT` all
     of src/. tests/refusals-said.test.mjs's scan (iii) covers only its
     `SWEPT` list (since §0.245 with KanbanView.jsx, useOpportunities.js,
     pressNotice.js, TasksTab.jsx and taskWrite.js; since §0.246 with
     quotePdfAnswer.js, useCoachingNotes.js and HomeTab.jsx; since §0.247
     with AdminView.jsx, settingsCards.js, ApprovalTiersDetail,
     CompanyCalendarDetail, DispatchJobTemplatesDetail,
     DispatchPropertyTypesDetail and DispatchCrewsDetail —
     and since §0.248 with the thirteen Part 10 files, DispatchTab.jsx
     and DispatchServicePlansDetail.jsx —
     ReportsTab.jsx waits for Part 12, though its Part 5 reads are
     ok-first now; QuotesTab.jsx for Part 12, its job and version reads)~~
     (DONE in §0.249, Part 12: `SWEPT = srcFiles()` — scan (iii) reads
     all 242 sources under src/, 192 body reads, the 25 still before
     their check each named in `BODY_FIRST` with its reason; ReportsTab.jsx,
     QuotesTab.jsx and the rest of the design's Part 12 table cleaned;
     committed `7211d3f`, pushed to dev 16 Nov, SHIPPED 16 Nov, the
     forty-sixth ship).
   - ~~Dispatch's `saveWorkingHours` and ShiftPatternDialog still show a raw
     `e.message` (`setErr(e.message)`) — Part 11's, with DispatchTab
     joining `SWEPT` (§0.246's build, 11 Nov; read in code)~~ (DONE in
     §0.248, Part 11: `failureWords(e)`, DispatchTab.jsx in `SWEPT`;
     committed `4f171d4`, pushed to dev 16 Nov, SHIPPED 16 Nov, the
     forty-sixth ship).

7. **The review leftovers, four batches in order** (Jeff, 6 Dec: "que all of these and lets do them in order" — of the four offered after §0.333's push):
   1. ~~**Print windows and `mailto:`** — "Left by §0.329" (a), (b): a quote's print copy and Reports' history print write a value raw; a stored email goes into `mailto:` unencoded.~~ — **DONE in §0.334 (BUILT 6 Dec; guide §18b165)**: every print page built by `printPage` (a no-script policy first, every value escaped) and opened by `openPrint` (no opener, printed from the app); every link from a stored value `mailtoHref`, `telHref` or `webHref` (src/utils/linkHrefs.js); a LinkedIn address named anew that is no web address refused; a quote line's quantity priced on every document and refused named anew unless a number above 0 to two places up to 999,999.99; THE GUARD tests/print-links.test.mjs. What was left: "Left by §0.334". **The map (6 Dec; five finders, a completeness critic, two skeptics a finding — 29 findings, every one upheld, one by one skeptic of two)** found the class wider and worse than filed: every print window (the quote's print copy; Reports' account and contact history Export PDF; the deal history Export PDF) is an `about:blank` window opened with no `noopener`, so it shares the app's origin and holds `window.opener`, and there is no Content-Security-Policy; three values reach it raw — a quote line's quantity (quotes.mjs stores any value) and, in both history prints, an activity's stored type (activities.mjs stores any text) cut to 10 characters and upper-cased, where `<script>/*` and a subject `*/…//` run script (worked out from code, not run): a Sales Rep's activity runs as the Manager or Admin who prints (High). And every link built from a stored value: nine `mailto:` sites and three `tel:` unencoded (a `?bcc=` or a comma rides in), and an account's LinkedIn link drawn as stored (React 18.3.1 does not block a `javascript:` href; whether one runs under `target=_blank rel=noopener` not tried). **Jeff, 6 Dec: "Print windows + all links (Recommended)"** — every print window escapes every value, prints from the app with no script of its own and is cut off from it; every link built from a stored value goes through one helper (`mailto:` and `tel:` encoded, a web link http(s) only, else text); the server refuses a LinkedIn URL named anew that is not http(s); a guard scans both. **"Show priced qty + refuse (Recommended)"** — every document shows the quantity the totals priced; a quantity a save names anew is a number above 0, to two places, up to 999,999.99, else a 400 naming the line, nothing written; a held one never asked again; the line editor says it before Save. **"File it for later (Recommended)"** — the critic's documents finding (an upload signs the content type its request names, so a Preview can open an HTML page on the file store's host) is filed in "Left by §0.334".
   2. ~~**A rule-made task's title cap** — "Left by §0.331" (a).~~ — **DONE in §0.335 (BUILT 7 Dec; guide §18b166)**: one module, src/utils/columnFit.js (`charCount` — a code point as Postgres counts one; `fitText`, `fitWithTail`, `fitColumn`); text the app builds or copies cut where it is written, on the server, by the column itself — a rule's task title, a merge log's names, a document link's record name, an inbound author, a Clerk territory, a SPIFF claim's name, an account's territory, rep, segment, industry and vertical, a contact's persona, a member's team and territory, a quote's and a service location's names — and on the screens that build a name; a Settings list's name named anew over the column it is copied into refused at the Settings save naming the list (territories, segments, SPIFFs, an assignment rule's territory and rep, a team's territory, industries, buyer personas; a held one never asked); a member's First + Last over 255 and an update_field value over 255 for Vertical, Territory or Team refused in words; the old dispatch lists' import cuts what it copies; THE GUARD tests/column-fit.test.mjs. What was left: "Left by §0.335". **The map (7 Dec; five finders, a completeness critic, two skeptics a finding — 20 findings, every one upheld by both, none refuted; read in code, not run)** found the class wider: text the app builds, merges or copies into a `varchar` column with nothing holding it to the column, so the write fails as a 500 with no reason — (1) built by the server or a screen: a rule's task title (the default `Follow up — ${subject}` uncapped, the author's capped before its merge; automationEvents.js:321), a contact merge's log names (first + last, up to 511, into `merge_log`'s 255; merge.mjs:916), a document link's record name (a deal's, task's or activity's 500, a contact's first + last, into `document_links.record_name` 255 — an upload on that record fails whole; documents.mjs:537), a quote's `<deal> v1` and a New Version's `v10` (into `quotes.name` 500; QuotesTab.jsx:1790, :1823), a report's `<name> (copy)` (into `saved_reports.name` 255; ReportsTab.jsx:4497), a converted lead's seeded deal name (first + last + company, up to 769, into `opportunity_name` 500; LeadsTab.jsx:1363), an inbound email's sender as author (into `activities.author` 255; email-inbound.mjs:393); (2) a Settings list's names copied onto members and accounts, each stored at any length: a territory (onto `users.territory` and `accounts.assigned_territory` 255 — the Territories panel, the member profile, an invite after Clerk has sent it, the account rail), an account segment tier (onto `accounts.account_segment` 100, its Duplicate adding " (copy)"), a SPIFF's name (onto `spiff_claims.spiff_name` 500), an assignment rule's territory and rep (applyTerritoryRules, accounts.mjs:80 — no screen writes one), a team name a restore filed past the 255 check (users.mjs:1227), a Clerk user's territory metadata (users-sync.mjs:161 — nothing here writes it); (3) typed and combined or capped wrong: a member's First + Last over 255 together (users.mjs:134 — any member on their own profile), an automation's update_field value capped at 500 for Vertical, Territory and Team, each 255 (automationEvents.js:389). Adjacent, not text: a quote line whose money cannot fit a job line's `decimal(10,2)` fails quote-to-job whole (quote-to-job.mjs:215). **Jeff, 7 Dec: "All 19 text cases (Recommended)"** (the numeric one filed); **"Cut it to fit (Recommended)"** — text the app builds by itself is cut to its column at the write, on the server; **"Refuse at Settings save (Recommended)"** — a Settings list name named anew longer than the column it is copied into is refused, naming it, as a team name is (a held one never asked; a copy of a held long one cut); **"Refuse in words (Recommended)"** — a member's First + Last over 255 together and an update_field value over 255 for Vertical, Territory or Team refused at the save, naming the field (a stored rule's long value skipped on the run with its reason).
   3. ~~**The Admin's Slack test posts its template alone** — "Left by §0.329" (e), "Left by §0.330" (c).~~ — **DONE in §0.336 (BUILT 7 Dec; guide §18b167)**: both paths — the Slack URL typed in Configure Slack and the org's saved webhook — post `slackTemplates.test` alone; a body naming `text`, `blocks` or `type` is a 400 naming it, nothing read or posted, and a body that is no object a 400 in words; the test names the org by the org-identity rule, read by the caller's org and escaped, and posts without the name when that read fails; THE GUARD tests/slack-webhook.test.mjs, tests/integration/send-slack.itest.mjs. What was left: "Left by §0.336". **The map (7 Dec; five finders, a completeness critic, two skeptics a finding — 32 findings, 31 upheld by both — the one split, inbound mail, out of the class — 20 of them intended by both; read in code, not run)** confirmed both: send-slack.mjs's POST (Admin-only) reads `{ type, webhookUrl, text, blocks }` from the body (:484) and posts `text || slackTemplates.test({}).text` with `blocks` as given (:491 to a typed Slack URL, :494 to the org's stored one), so an Admin's request can post any mrkdwn — `<!channel>`, a link under a false label — as the app, a block saying `verbatim: false` keeps it (`slackVerbatim` marks only mrkdwn objects; a rich_text or image block passes unmarked), and a non-array `blocks` is a 500 or a false "not configured"; `type` is read and never used; the test template's org-name slot is never filled (`test({})`). The app's one caller (ConnectedAppsDetail.jsx handleTest) sends only `{ webhookUrl }`. **Jeff, 7 Dec: "Refuse in words (Recommended)"** — a body naming `text`, `blocks` or `type` is a 400 naming the field, nothing posted; **"Name the org (Recommended)"** — the test names the org by the org-identity rule (the Company profile, else the org's name in Clerk), escaped, and posts without the name when that read fails; **"File all, queue after batch 4 (Recommended)"** — the map's other findings filed ("Found by §0.336's map"), (e) and (a)-(d) queued below as items 5 and 6.
   4. ~~**The CSV leftovers** — "Left by §0.332" (b), (c), (d), (i), (j).~~ — **DONE in §0.337-§0.342 (parts 4a-4e, BUILT 7-8 Dec)**. **The map (7 Dec; five finders, a completeness critic, two skeptics a finding — 39 findings, every one upheld by both; read in code and in pure runs, not in a browser or Excel)** found each item a class, filed as "Found by §0.337's map" (1)-(39): (b) every importer names a refused or skipped row by its place in a list, not the file's row, or names none (the lead import, the account, contact, deal and member conflicts, Territories, Pain points), and a file in Windows' code page is read as UTF-8, its accented letters silently "�"; (c) four exports made in the browser log nothing (Settings → Users, the tabs' Export, the Audit log's Export, the backup Download) and three pages promise what nothing does — the Users card's audit and expiry, the backup page's automated daily point-in-time snapshots, retention, region, encryption and notices (a backup's Download rebuilds today's data under a past snapshot's id — Medium), and the export schedules' runs, deliveries and manual trigger; (d) export fields always empty or wrong (the Users export's Phone, Title, Last active and Joined, Contacts' Role, a Status filter that filters by role, the Audit CSV's missing detail, relative words written into two files, an MFA cell keyed by Clerk's first address) and, read beside them, account warmth that leaves out every activity and task logged on the account itself (Medium); (i) a server's file, run or period named by the UTC day or the function's clock (Settings → Data's run and file, a backup's id, a scheduled report's period, the GDPR queue's days), the date-local guard walking src/ only; (j) no CSV file carries a byte-order mark. **Jeff, 7 Dec: "Log every export (Recommended)"** — each of the four writes an org-scoped audit row, the Users card saying what is true; **"Take it off (Recommended)"** — Last active off the export, the list and the profile; **"Accepted the invite (Recommended)"** — Joined is the Clerk membership's day, read as MFA is, "Unknown" for one not yet a member; **"Screen sends its day (Recommended)"** — the run and file named by the day the screen sends, within a day of the server's; **"Every CSV file (Recommended)"** — one csvCells.js function puts the mark on every CSV file, JSON never; **"Everything now"** — the class, and the two Mediums built: real backup snapshots and account warmth; **"Buyer Persona (Recommended)"** — Contacts' Role column becomes Buyer Persona; **"Refuse in words (Recommended)"** — a file that is not UTF-8 refused at Preview, nothing sent; then on the backups: **"The document store (Recommended)"** — each snapshot's data kept in the R2 bucket Documents uses, org-keyed, downloaded by a short signed link, Admin only; **"Build it now (Recommended)"** — a scheduled function takes each org's snapshot at its saved time, deletes past its retention and mails its failure address, each org settled on its own; **"Everything restore takes (Recommended)"** — a snapshot holds every table the restore imports, Dispatch included; **"Remove it (Recommended)"** — the Restore window's notify box goes; and on export schedules: **"Build the runs (Recommended)"** — a scheduled function runs each due schedule and emails its file, a per-schedule "Run now", Webhook not offered until item 6's destination check. **Built in five parts, one verified commit each:** **4a (§0.337)** the CSV and export class — (1)-(5), (8), (12)-(16), (18), (19), (21), (26)-(31), (33)-(37), (39), with (6), (7) and (20) read as intended — **DONE in §0.337 (BUILT 7 Dec; guide §18b168)**; what it left: "Left by §0.337"; **4b (§0.338)** the server's days and the date-local guard over netlify/functions — (22), (24), (32), (38), and §4.2 refreshed with (25) — **DONE in §0.338 (BUILT 7 Dec; guide §18b169)**; with "Left by §0.337" (h); what it left: "Left by §0.338"; **4c (§0.339)** account warmth — (17) — **DONE in §0.339 (BUILT 7 Dec; guide §18b170)**; its map (7 Dec; five finders, a completeness critic, two skeptics a finding — 75 findings, 74 upheld by both, one refuted) and Jeff's answers: "Account, deals, contacts", "Neither twin", "Done, up to today, any type", "Roll them up", "Every account reader", "Fix them", "Move them out" (each Recommended); what it left: "Left by §0.339"; **4d (§0.340)** real backups — (9), (10), (23) and the backup Download's audit row — **DONE in §0.340 (BUILT 7-8 Dec; guide §18b171)**; its map (7 Dec; five finders, a completeness critic, two skeptics a finding — 84 findings, every one upheld by both), its design's critique (47 findings, 45 upheld by both, two refuted) and Jeff's answers: "Add back missing", "Every org", "All, newest kept", "All three, add weekday", "Leave every one out", "Inactive, no login", "Age out + policy", "Member's own time", "As decided + guard" (each Recommended), then "Skip and count", "Age out too"; what it left: "Left by §0.340"; **4e** export schedule runs — (11) — **DONE in §0.342 (BUILT 8 Dec; guide §18b172)**; what it left: "Left by §0.342". **Its map (8 Dec; five finders, a completeness critic, two skeptics a finding — 48 findings, 44 upheld by both, one split, three refuted and kept as corrected; read in code, not run)**: nothing runs a schedule — no scheduled function, `scheduleId` always null, and the page promises a manual trigger in three places that does not exist, Email and Webhook destinations that deliver nothing, and "Active" for a schedule that never runs; the header's "Run ad-hoc export" runs nothing and resets the picks; an Edit sends `enabled: true` and `status: 'ok'`, so saving a paused schedule unchanged turns it on, and a body can write `status` and `lastError`; the cadence is free text the server takes as typed (a create naming none a 500), "Quarterly" undefined; an Email destination has no recipient and the one mail sender cannot carry a file; the run's audit row is written after the file by a call that swallows its failure; a completed erasure's person would be mailed every cycle; nothing decides a schedule whose maker leaves; copying the backup's due rule fires a new or re-enabled schedule at once, the report deliveries' window loses a missed slot and claims nothing (a retry can send twice); the stored instants read through the driver shift by the process's zone; a failing schedule tells no one; closing an org is not built; the privacy policy does not describe mailed exports. The shared database holds one schedule (paused, accounts, CSV, "Weekly · Mondays 06:00 UTC", download, never run) and no scheduled run. **Jeff, 8 Dec (each Recommended):** "Picked Admins" — a schedule mails the active Admins picked on it, by app id, its maker by default, each checked again as an active Admin at every run; "Stored, emailed link" — each run's file kept in the document store under the org's key, the email naming no records and linking to Settings → Data, where a signed-in Admin downloads it, an audit row first; "Like Backups" — Daily, Weekly (a weekday) or Monthly (day 1-28) at a time of day in UTC, the member's own time and the next run beside it, new nullable columns applied to the shared database first, Quarterly dropped; "Every export" — a completed erasure's person left out by the backups' one rule in scheduled runs, Run now and the ad-hoc download, counted in the audit row, the GDPR card and the policy naming exports; "At most once" — an email not known to have gone is marked failed, "may have been sent", never resent; "Next slot after save" — only slots after the schedule was saved or turned on, a missed one run once late, the latest only; "It stops" — a schedule whose maker is removed, deactivated or no longer an Admin is marked failing, said and audited, until another Admin saves it; "7 days" — a run's stored file deleted after 7 days; "Its recipients" — a failed run mails its picked Admins once, with no data; "Yes, once" — Run now on a paused schedule runs once and never counts as the slot; "Accept all" — the header button removed, a save naming a server-owned field refused in words, the ad-hoc download's audit row written first by a throwing insert (no file without it), the file a full dump of every column, the one stored schedule kept as held with nothing written, an email reaching some recipients counted sent with the missed named and never resent, and closing an org, the dev orgs on prod's run and a confirm on Delete filed; "Production only first" — `JOBS_ENABLED` set to Production alone in the prod project before this ships (Jeff, in Netlify). **Its design (8 Dec; five part-designers, a merge, three critics, two skeptics a finding — 33 findings, 29 upheld by both and taken, 3 split, 1 refuted; read in code, nothing written)** and **Jeff, 8 Dec, on what it left open (each Recommended):** "Skip the presser" — a Run now's emails, the link and the failure notice, skip the Admin who pressed it (a member is not told of their own act), every other Admin picked still emailed; a slot run by the job emails everyone picked, the maker included; "Refuse it" — a stored export file made before a GDPR erasure was completed is not handed over ("made before an erasure was completed — run the export again"), nothing written, an accounts file never refused; "Keep direct download" — Download now still hands its file to the browser, its audit row written first (the largest table today, about 1,500 contacts, is about 0.4 MB of Netlify's 6 MB answer cap — filed); "Accept all" — up to 10 Admins a schedule; a stopped schedule emails no one (said on the page and audited); a run whose every email Resend refused is final, its failure notice once; a run left unfinished more than a day before the job sweeps it gets no late notice (its audit row says so); a maker who is an active Admin again ends the stop by saving it themselves; Run now runs inside Netlify's 60-second limit for a function (read 8 Dec on docs.netlify.com: "Synchronous execution limit | 60 seconds | No") on a 50-second budget, an Admin it cannot email in time named as not sent and never sent again.
   5. ~~**A web-form lead's address mailed by a blank-To rule** — "Found by §0.336's map" (e) (Jeff, 7 Dec: queued after batch 4).~~ — **DONE in §0.343 (BUILT 8 Dec; guide §18b173)**: a rule's email with no To skips a web-form lead's own address, said on the run; every address a rule mails is one address or skipped in words; the To is never merged and one holding `{{` or not one address is refused at Save; the run says whom by kind; `lead.converted` fires once per lead, two saves at once once; what it left: "Left by §0.343". **The map (8 Dec; five finders — the send path, the sources, sending as the org, abuse, tests and docs — a completeness critic, two skeptics a finding — 45 findings, 43 upheld by both, 2 refuted; read in code, the pure functions run, not in a browser)**: only a lead event carries an email (`lead.created`, `lead.converted`); `mailRecipient` mails a blank To to the lead's own address and takes no `outside`; lead-intake.mjs dispatches with `{ outside: true }`, a Convert with `{ outside: fromWebForm(lead) }`, and only `send_slack` reads it; a typed To is never merged; the mail goes as MAIL_FROM with no name of the org's and no reply address, its default subject the visitor's typed name; the run row records no recipient; read 8 Dec on the app database (SELECT only): no org holds a rule on a `lead.*` event, and one web-form lead has ever been stored. **Jeff's answers (8 Dec, each Recommended but the last)**: "Skip it, say why" — a rule's email to a web-form lead's own address is skipped, its reason in the run history ("a web-form lead's address is not mailed by a rule"), the rule's other actions still run; "Every event, Convert too" — keyed on `outside`, as Slack reads it (the form's create and a Convert of a web-form lead); the same path's three: "Check the address first" (an address that is not one address skipped with its reason, never sent to Resend), "Say To isn't merged" (said beside To, and `{{` in a To refused at Save), "Run says whom it mailed" (the kind of recipient, never the address); "File all, fix re-convert now" — `lead.converted` fires on a lead's first conversion only, the rest of the map filed. **Its design (8 Dec; five part-designers, a merge, three critics, two skeptics a finding — 26 findings, 22 upheld by both, 2 split, 2 refuted)**, and what it read on the app database 8 Dec (SELECT only, counts only): no org holds a send_email action at all, every active member's real address is one address, no lead is Converted without a date, no run row holds an address, no org subscribes to `lead.converted`. **Jeff's answers to what it left open (8 Dec, each Recommended)**: "Refuse at Save too" — a To that is not one address named anew is refused at the rule's save, screen and server, in words, a held one never asked; "Close it now" — two saves converting one lead at once fire `lead.converted` once, the conversion claimed in the write's own batch; "Leave it, file the edge" — a lead created or imported Converted is not dated at create, and fires once on its first move back into Converted; "Small send-outcome module", "Clean run lines" — the send's outcome rule in a module of its own, and a run's lines never split by a separator inside one.
   6. **One check for an outbound destination** — "Found by §0.336's map" (a)-(d) (Jeff, 7 Dec: queued after batch 4). **In four batches** (Jeff, 9 Dec: "Check where it connects", "Error, say the status", "Admin-only when named", "4 s, pause after 10", then "Fix it, own batch", "One per rule", "Hide it from Managers", "443 or 1024–65535" — each Recommended): ~~**A — the rule, the one sender, the audit stream on it**~~ — **DONE in §0.345 (BUILT 9 Dec; guide §18b175)**: one rule for the address (src/utils/outboundUrl.js — https, no user name or password, port 443 or 1024-65535, a public host, an IPv4 inside an IPv6 literal judged as that IPv4: (c) closed), asked at a save on an address named anew and again before every send; one sender (netlify/functions/_outbound.mjs) that resolves the name itself and dials only addresses it checked, follows no redirect ((d) closed for the stream), 4 s in all, its ending in fixed words; the audit stream posts through it; what it left: "Left by §0.345". ~~**B — a rule's webhook**~~ — **DONE in §0.346 (BUILT 9 Dec; guide §18b176)**: posted through the one sender ((a) closed, (d) closed for a rule); a run Error on any ending but an answer of 200-299, said in fixed words with its status; an address named anew saved by an Admin alone (403); one webhook a rule; a Manager reads the address as `https://host/…`, a save sending it back unchanged keeps it; an old run line read in fixed words; what it left: "Left by §0.346". ~~**C — the subscriptions**~~ — **DONE in §0.347 (BUILT 9 Dec; guide §18b177)**: posted through the one sender ((b) closed, (d) closed for the subscriptions); each post's ending recorded in one statement held to the address it was sent to, its failures counted in SQL, 10 counted in a row pausing it with its reason shown (one `webhook.paused` audit row), an Admin's resume clearing the count only on a paused row, a new address starting fresh; every save one rule's (a 400 in words, never a 500); one status read by the screen and the Settings card; "Send test event" removed; three nullable columns (db/apply-webhook-failures.mjs — applied to the test database, and to the app database by Jeff 9 Dec); what it left: "Left by §0.347". ~~**D — the hourly alert job's run deadline and time share per org**~~ — **DONE in §0.348 (BUILT 9 Dec; guide §18b178)**: the run moved to a background function under a lease, its time counted from the signed tick; each org gets its own share of what is left, fewest items first, its first alert always able to start while the floor is left; every alert planned and priced before any send, every send bounded and read by how it ended (a text or a manager's copy that may have gone counted, never resent); the perishable first; the rules spend only the org's share; an org out of time or not started counted and said, a 500; four passes an hour (Jeff, on its review: "Tick every 15 min"); what it left: "Left by §0.348". **Item 7.6 done: all four batches built; pushed to dev 10 Dec (`32c6197..8992b24`, Tests GREEN), the rep path PASSED on dev as Karen 12 Dec; NOT shipped.**
8. **One rule for which records are a member's — the rep-deals rule** ("Left by §0.328" (c), Medium; Jeff, 13 Dec: "Rep-deals rule"). **Mapped 13 Dec** (docs/design/rep-deals/MAP.md — five finders, a completeness critic, two skeptics on each finder's findings: 159 sites, every one upheld by both; a census of the app database, SELECT only): about 60 sites decide by a stored display name where the client already holds every record's owner id; a rename moves no record; "unassigned" means five things; no deal has an `assigned_to` column. **Designed 13 Dec** (docs/design/rep-deals/DESIGN.md — four part-designers, a merge, three critics, two skeptics: 42 findings, 41 upheld by both, 1 split, all folded in): one module (`src/utils/recordOwner.js`) by owner id, THE GUARD first with no behaviour change, then Home, Sales Manager, the Viewing slice, Pipeline, Accounts and the Mine lists, Reports, the writes by id, SPIFF claims. Read on the app database 13 Dec (SELECT only): UKG's 20 deals all owned, every Sales Rep its owner's current name; **UKG's 238 contacts are owned by a removed member's id ("Mike Brown", no row in any org)** — no write without Jeff naming the owner; no member holds `managedReps`; 34 deals carry an implementation cost, all in one demo org. **Answered 13 Dec** (docs/design/rep-deals/ANSWERS.md — Jeff: "All Recommended (Recommended)", option A on all 15). **B1 built 13 Dec** (§0.349, guide §18b179: `src/utils/recordOwner.js` and THE GUARD, tests/record-owner.test.mjs — 140 entries holding 182 sites held, each with the batch that removes it; no behaviour change; harness deferred; not pushed). **B2 built 13 Dec** (§0.350: Home is the member's own — every figure by owner id from every loaded record, never the Viewing slice; the plate theirs and the open pool; the quota card `quarterAttainment`, its words the percent as it is; the feed by id; the History tab's log takes the stored row; its review (four reviewers, a verifier on each one's findings: 13 findings, 6 upheld — the docs, found by four reviewers, and one harness gap — each fixed; the 7 refuted acted on too); the R reads recorded in §0.350; harness deferred; not pushed). **B2's browser check PASSED 13 Dec** on localhost (Jeff as Admin and Karen, Accelerep QA — every Home figure as the rule says; state §0.350). Seen there, not B2's: with the Viewing slice on Karen, the Pipeline board read 0 open deals while she owns 9 — not read yet (B5's board). **B3 built 13 Dec** (§0.351: Sales Manager reads the rule — each rep's figures their own records by owner id in the org, the viewer by id, a Manager's team by team id, a territory's reps its list else the profile's name, every territory label that rule, Stuck Deals the reps' own; the Monday team digest's team one rule with the tab's; its two reviews (four reviewers, then two on the fixes, a verifier on each one's findings: 12 findings, 10 upheld — three put to Jeff, the rest fixed; then 4, 2 upheld, both fixed); harness deferred; not pushed). **B3's browser check PASSED as Jeff (Admin) 14 Dec** on localhost (Accelerep QA — Team, Forecast, Today and Administration as QA's records say by owner id; state §0.351); **the Manager view** (a Manager's team, no territory headers — DESIGN.md B3) skipped (Jeff, 14 Dec: "skip bob") — not checked in a browser; held by tests/record-owner.test.mjs MR4's two rendered Manager cases (Sales Manager and Administration for a Manager). **§0.352 built 14 Dec** (seen in that check: Sales Manager's Stuck Deals tile and its card's header counted the card's cut list — 12 stuck read 8 — now every stuck deal, the card the 8 longest; six gates green; build green (dist removed after); unit 3,763/3,763; test:int 1,059/1,059; the stale check 10,138 entries, 0 stale, 0 not unique; its own entries graded by hand in the copy after a green baseline, 9/9 caught; its review and a sweep of the class (two reviewers, a verifier on each one's findings: 5 findings, 5 upheld — 2 on the change, both fixed; 3 elsewhere, not changed, filed in OPEN_ITEMS §4.8); harness deferred; its browser check PASSED 14 Dec on localhost as Jeff — the tile 12, $249K; not pushed). **§0.353 built 14 Dec** (the sweep's three and the review's — every figure off the whole list, OPEN_ITEMS §4.8; six gates green; build green (dist removed after); unit 3,774/3,774; test:int 1,059/1,059; the stale check 10,206 entries, 0 stale, 0 not unique; its own entries graded by hand in the copy after a green baseline, 68/68 caught; the first round (6 agents) found 11, all upheld — the guard rewritten to an allow-list, the delivery's count, the three bar scales; Backups' 500-row list and the deactivated reps filed; the second round (4 agents) found 9, 8 upheld and 1 refuted (a HELD reason citing the OPEN_ITEMS entry these docs add) — the builder's footer, the three panels of shares, the delivery's words, the engine's doc comment and four gaps in the guard, fixed in the batch (a cut handed back by a helper left, named in guide §18b180 rule 5); the second round's fixes are held by their tests and mutants, not put to a third review; harness deferred; its browser check PASSED 14 Dec on localhost (Jeff's Chrome, Accelerep QA, as Jeff RussellAdmin); not pushed). **B4 built 14 Dec** (§0.354: the Viewing slice by the rep's app id, narrowing the Pipeline board, the Tasks tab and the phone's Tasks badge alone — the rep's own records by id whatever Mine or All says — each with its banner and the rep's current name; App narrows no list by it, so Home, Reports and Quick log never read it; under a slice the Tasks calendar shows none of the viewer's own meetings and says so (Jeff: "Hide mine, say so"), the badge follows the slice ("Follow the slice"); the six gates and the build OK; unit 3,781/3,781; test:int 1,059/1,059; the stale check 10,240 entries, none stale or matching twice; its 34 new entries and every older one it repointed or quoted, 43 in all, each caught by hand in the copy over a green baseline; two reviews (19 findings, 15 upheld; then 7, 7 upheld), every upheld one applied or decided by Jeff; harness deferred; its browser check not done yet; not pushed). **Filed by B4** (Jeff, 14 Dec: "File it for later"): under a slice New task and New deal open empty forms, and left blank the server makes the record the viewer's, so it leaves the rep's list being viewed with nothing said (as before B4) — prefill the viewed rep, a batch of its own. **Jeff's to decide:** a Manager's quota board for a rep on two territory lists (no headers for a Manager: two identical rows; no rep is on two lists today) — state §0.351 Left. **B5 built 14 Dec** (§0.355: Pipeline's filters are the rule — the Rep box offers members by id (Jeff: "Owners of deals" — active reps and every member owning a deal the role sees here), "Me" the viewer by id, the Rep and Territory filters by id in the org (a territory's list, else the profile's name), Mine `isMineOrOpen`; the box opens as the filter stands, Reset All reps ("Open as it is, Reset to All"); a saved view's old name the one member of exactly it, else held — matching no deal, its chip greyed, the board saying why ("Match nothing, say so"); the Rep column, phone card and export by owner id; the six gates and the build OK; unit 3,786/3,786; test:int 1,059/1,059; the stale check 10,305 entries, none stale or matching twice; its 65 new entries and the 3 older ones it repointed, 68 in all, each caught by hand in the copy over a green baseline; two reviews (four reviewers, then three on the fixes, a verifier on each finding: 14 findings, 13 upheld and 1 refuted; then 11, all upheld — 9 distinct), every upheld one fixed; harness deferred; its browser check not done yet; not pushed). **Filed by B5** (seen mapping it, read again, not changed): the smart views' chip counts and "My commit" read the board's list, not the filters — under All "My commit" is everyone's; the phone card list draws the filtered deals, not the smart view's; the Mine / All choice is one key for every org (`tab:pipeline:scope`); `window.__pipelineFilterOptions` written and read by nothing; `SortHeader` / `handleSort` dead; Settings → Territories ticks a member by app id alone (a Clerk-id entry reads unticked); a saved view's stage the list lacks drawn as a live option, not disabled. **B6 built 14 Dec** (§0.356: an account's owner is its owner id — the Owner box offers members by id (Jeff: "Pipeline's rule + you" — active reps, every member owning an account the role sees here, and the viewer; a Sales Rep only themselves), the Owner filter `isOwnedBy` in the org, Unassigned every account with no member owner; the Assign Rep a box and filter of its own, by its typed name ("Add Assign Rep filter"); the cell, sort and search by id, the Assign Rep where there is no owner; the export's Owner the owner alone and the Assign Rep its own column ("Separate columns"); Accounts' and Contacts' Mine `isMineOrOpen`, Leads' `isOwnedBy`, in the org — a viewer with no member record here sees none, said ("None, say why"); the six gates and the build OK; unit 3,791/3,791; test:int 1,059/1,059; the stale check 10,354 entries, none stale or matching twice; its 49 new entries and the 7 older ones it repointed, 56 in all, each caught by hand in the copy over a green baseline; two reviews (four reviewers, then two on the fixes, a verifier on each finding: 8 findings, 7 upheld — 6 distinct — and 1 refuted; then 2 findings, 1 upheld and 1 refuted), every upheld one fixed; harness deferred; its browser check not done yet; not pushed). **Filed by B6** (seen building it, read again, not changed): other screens that draw an account's owner by its stored name — AppHeader.jsx's search (:553, :572), MeetingPrepPanel.jsx:162, MergeReviewModal.jsx:202, DuplicateScanView.jsx:23; no screen can change an account's owner (the account rail has no owner picker); Leads' assign presses (LeadsTab.jsx :401, :595, :599) don't adopt the lead the PUT answers, so its owner id stays stale on screen until a reload, and the lead import's and LeadModal's kept copies carry no org or owner id; the Industry, Segment and Type selects draw a held value as "All" (§0.320's gap); under Mine, "Unassigned" shows no former-owned account; AccountsTab.jsx imports and reads names it no longer uses (dbFetch, dbWrite, requestOrg, stillOrg; setAccounts); whether an account with a removed member's id, no stored name and an Assign Rep should show the Assign Rep in its cell (it reads "A former member" under Q4 — a question for Jeff, state §0.356). Next: B4's, B5's and B6's browser checks (DESIGN.md B4: as Jeff — Sales Manager → a rep → Their pipeline; then as Karen; DESIGN.md B5: as Karen, then as Jeff; DESIGN.md B6: as Karen, then as Jeff), then B7.

---

## 2. Waiting on Jeff

### 2.1 Checks and setup only Jeff can do

- **The Anthropic keys: what is left** (Jeff, 8 Oct: "add updating the
  anthropic keys to the to-do list"). The keys work on both sites — dev
  since 8 Oct, prod since the twenty-ninth ship (9 Oct: Jeff's screenshot of
  an AI score of "EDF Energy – HPC Project", 35, Critical); the workspace
  rule is in the guide's secrets rules.
  - **Resolved, 8 Oct:** `ANTHROPIC_API_KEY` on both sites (dev "accelerep",
    prod "sales-pipeline-v2") is "Accelerep Key2": linked to the service
    account `accelerep-server`, scoped to the Default workspace, no expiry,
    created by Jeff on 8 Oct, the account's only key (Jeff's Console
    screenshot, 8 Oct). Its `.env` copy (Jeff: "new key added to env and
    netlify") resolved to workspace `wrkspc_01R7so…` and answered 200 on
    both models. The keys before it were refused:
    the old site key with 401 (15 Sep); a personal key with 400, its words
    never read (deleted 8 Oct); and an unscoped key, made after the
    service-account dialog (its account not read), with 400, whose words,
    read by one minimal request
    with the key from `.env`, were "This API key is not scoped to a
    workspace, so this request must include the anthropic-workspace-id
    header…". Our calls send no such header.
  - **Proved on the dev site** (deploy `6ac80d25…` on `5458da1`, published
    21:38:35 UTC, every function rebuilt), in Accelerep QA: the report
    reader read "Open deals by stage" (`readBy: "claude"`, `claude-opus-5`,
    the site key), and an AI score of "Ironwood Manufacturing — Safety
    Compliance Module" answered 200 (28, Critical, 21:41:10 UTC), kept on
    that QA deal. "Claude reads report prompts" switched off again; "Claude
    scores deals" left on, as Jeff asked.
  - **The unscoped key is deleted** (Jeff, 8 Oct: "i deleted the extra claude key").
  - **Left (Jeff):**
    - whether the Accelerep Test org's own key (BYOK, Settings → Features &
      AI, installed 15 Sep) still works: not checked. A key an org brings
      must be scoped to a workspace too.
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
- **How long a Google calendar connection lasts, and whether both sites can
  read it** (read 10 Oct):
  - **Answered 10 Oct (Jeff's screenshot):** Google Auth Platform → Audience
    on project `sales-pipeline-tracker` reads **Testing**, user type
    External, with one test user (jeffrussell1@gmail.com), 1 of 100 counted.
    Per Google's documentation (not tested here), while in Testing:
    - a connection's refresh token ends after 7 days. That likely explains
      the refused connection (§4.4), and the connection made 10 Oct would
      end around 17 Oct;
    - only listed test users may connect, so no rep or customer can connect
      a calendar today.
  - **Jeff's step:** "Publish app" is greyed out until the Branding page has
    an app name, a support email, a home page and a privacy policy link.
    - What to enter: the home page is `https://salespipelinetracker.com`;
      the privacy policy is
      `https://salespipelinetracker.com/privacy-policy.html` (live 10 Oct;
      its §2.3 covers Google Calendar); the terms link, optional, is
      `/terms-and-conditions.html`; `salespipelinetracker.com` goes under
      Authorized domains.
    - Then Audience → Publish app.
    - After publishing, per Google, connections stop ending after 7 days
      and anyone may connect. Until Google verifies the app (calendar
      access is a "sensitive" scope), users see an "unverified app" warning
      and a 100-user limit. Verification is §2.3's.
  - **Done 10 Oct (Jeff's screenshots):** the Branding page saved the
    logo (Claude's 120×120 PNG of the rising-bars icon), the home page,
    privacy and terms links, and two authorized domains
    (`salespipelinetracker.com`, `accelerep.netlify.app`, so dev connects
    through this same project). Google then ran its branding check
    ("Branding verification issues") and found two problems:
    - "The website of your home page URL … is not registered to you."
      **Jeff's step:** Google Search Console, signed in as
      jeffrussell1@gmail.com: add a Domain property for
      `salespipelinetracker.com`, put its TXT record in the registrar's DNS,
      press Verify, then wait 24 hours as Google asks. **Done 11 Oct, about
      20:30 UTC (Jeff's screenshot "Ownership verified"):** a URL-prefix
      property `https://salespipelinetracker.com/`, verified by "Domain name
      provider". The TXT record is in Netlify DNS (the domain's nameservers
      are `dns1–4.p02.nsone.net`, Netlify's). Keep the record: Google
      re-checks it. The 24 hours end about 20:30 UTC on 12 Oct.
      `accelerep.netlify.app` will want the same before verification
      (§2.3).
    - "Your home page does not explain the purpose of your app." It was
      true: a signed-out visitor saw only "Sales Pipeline Tracker — Sign in
      to continue". §0.195 puts the purpose and the privacy and terms links
      on the sign-in page; shipped 11 Oct (the thirty-second ship), live
      on salespipelinetracker.com from 13:36 UTC.
  - **The app name** (Jeff, 10 Oct: "AcceleRep"). Google's App name still
    reads "Sales Pipeline Tracker", and so does Clerk's sign-in box ("Sign
    in to Sales Pipeline Tracker", Clerk's own application name). **Jeff's
    steps:** set "AcceleRep" in both, Google → Branding → App name and Clerk
    → the application's name (both instances). §0.195 renamed the app's own
    screens and emails.
  - **Then:** in the branding panel, choose "I have fixed the issues" →
    Proceed, and on Audience → Publish app.
  - **Branding verified (Jeff's screenshot, 11 Oct):** Google → Branding
    reads "Your branding has been verified and is being shown to users".
    The App name is "Accelerep" (Google's check passed with it; since
    §0.197 the app's own screens and emails spell it the same — Jeff, 11
    Oct: "change it to Accelerep"). Clerk's application name reads "Accelerep" too
    (Jeff's screenshot; both sites' sign-in boxes, read signed out 11 Oct:
    "Sign in to Accelerep"). **Published 11 Oct (Jeff's screenshot):**
    Audience reads "In production", user type External, 1 of the 100-user
    cap; the project's display name is now "Accelerep" (its id is still
    `sales-pipeline-tracker`). Until Google verifies the app (§2.3), people
    who connect see the "unverified app" screen. **Reconnected 11 Oct
    (SELECT only, `user_calendar_connections.updated_at`):** all three of
    Jeff's connections were refreshed after the publish — UKG (prod)
    21:02:20 UTC, `org_3B8Tg9Ot…` 21:03:52, Accelerep Test (`org_3BDQ…`, the
    13 Aug connection) 21:04:51. A token issued in Testing may keep its 7-day
    life (Google's documentation, not tried), so none is left from Testing.
  - Dev and prod share one database, so a calendar connection made on one
    site is read by the other. If the two sites' `GOOGLE_CLIENT_ID` /
    `GOOGLE_CLIENT_SECRET` or `SETTINGS_ENCRYPTION_KEY` differ, the other
    site's reads fail with no message and show an empty calendar (§4.4).

### 2.2 Around the next ship to prod

- **The full mutation-harness run on the tree that ships — run for the
  forty-fourth ship 4 Nov on `80b21fb`, 4,183/4,183 caught (state §0.229),
  and for the forty-fifth 5–6 Nov on `b5880ec`, 4,301/4,301 caught (state
  §0.233), and for the forty-sixth 15–16 Nov on `fba41c1`, 6,104/6,104
  caught (state §0.251; only docs since), and for the forty-eighth 2 Dec on `c42c5ac`, 8,145/8,145 caught (state header; only docs since), and on `27a0dd6` 8 Dec (§0.334-§0.339, on neither dev nor prod yet), 9,067/9,067 caught (state header) — §0.340 (`af9790a`) came after it; each later ship needs its own on the tree that ships** (guide §18b23 part 4; Jeff, 27 Oct: "the full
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
- **Reload every app tab opened before the forty-sixth ship** (Deployed:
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
- Nothing else open. The forty-sixth ship (16 Nov, 18:05 UTC: §0.234-§0.251,
  every batch since the forty-fifth, each pushed to dev before it as its
  section records; prod in one push), the forty-fifth ship (9 Nov, 15:19
  UTC: §0.230-§0.233,
  Escape in the tabs, its four batches pushed to dev together 5 Nov; prod in
  one push), the forty-fourth ship (4 Nov, 17:55 UTC: §0.208-§0.229,
  every batch since the forty-third, each pushed to dev before it as its
  section records; prod in one push), the forty-third ship (18 Oct, 20:51
  UTC: §0.207, a merge's Undo on screen — the merge Undo batch; dev and prod
  in one sitting), the forty-second (17 Oct, 18:36 UTC: §0.206, a merged-away
  account or contact leaves the lists the screens draw — the merged-away
  batch; dev and prod in one sitting; Jeff's read-only look at UKG after it
  is recorded on state §0.206's Verified line — the check written here before
  the ship, "Resinall" listed once, was wrong: the survivor is a business
  unit under "Ergon", which the Accounts tab's search, over the top-level
  list only, does not reach), the forty-first (17 Oct, 13:06 UTC: §0.205, a
  member's team and pinned reports name this org's, and the restore says what
  it did — batch 4b-2c; dev and prod in one sitting), the fortieth (16 Oct,
  15:03 UTC: §0.204, a sales record's links name live rows or entries of this
  org — batch 4b-2b; dev and prod in one sitting), the thirty-ninth (16 Oct,
  03:28 UTC: §0.203, a Sales Rep's quota is a plan per fiscal year — the
  quota batch; dev and prod in one sitting), the thirty-eighth (15 Oct, 17:59
  UTC: §0.202, a member's save changes a member this org holds — batch
  4b-2a), the thirty-seventh (15 Oct, 01:30 UTC: §0.201, Dispatch's links
  name live rows of this org — batch 4b-1), the thirty-sixth (14 Oct, 12:59
  UTC: §0.200, a task alert interrupts only the member it is for), the
  thirty-fifth (13 Oct, 20:25 UTC: §0.199, a link names a live row of this
  org), the thirty-fourth (13 Oct, 02:50 UTC: §0.198, a pick saved as the
  record picked, and an edit leaving untouched links out), the thirty-third
  (11 Oct, 23:42 UTC: §0.196, one name per member of an org, and §0.197, the
  "Accelerep" spelling), the thirty-second (11 Oct, 13:36 UTC: §0.195, the
  AcceleRep sign-in page), the thirty-first (10 Oct, 21:08 UTC: §0.194, the
  account search fix) and the thirtieth (10 Oct, 15:06 UTC: §0.191, §0.192
  and §0.193, the PROD Closed Lost fix among them) are recorded in the state
  header, as are the twenty-ninth (9 Oct) and the Clerk cleanup after it.
- Jeff's own look on PROD: "ineos" and "arkema" in New Contact → Company and
  New Deal → Account (the pane check used made-up rows, not UKG's).

- **Deals show no win chance until they are scored** (§0.256, 17 Nov — Jeff
  decides at the ship): a deal is scored when it or an activity on it is
  saved, by an Admin's Train now (Settings → Sales process → Deal scoring),
  or by the nightly pass — which runs on prod only, and only once §0.256
  ships. Until then the dot, the "Win %" column and meeting prep show
  nothing for that deal (the health score showed for every deal). On dev it
  is so until each org's Train now. Recommended: at the ship, Train now in
  each org Jeff uses (UKG, QA), or a one-shot scoring script over every org
  on his go (it writes only `deal_score` and `dealModel`).

### 2.3 Before selling

- ~~**A quote shows Accelerep's name to every org** (Escape in the tabs'
  critique, 4 Nov; re-read — the multi-tenant rule: nothing tenant-visible
  global unless a per-org setting overrides it): the Quotes tab's preview
  prints "ACCELEREP", "500 Market Street, Suite 800, San Francisco, CA
  94103" and "Accelerep signature" for every org (QuotesTab.jsx:279-280,
  :344), and the quote PDF heads every org's quote "ACCELEREP CRM"
  (quote-pdf.mjs:122). Its address and phone branch (`cp`, :112) never
  runs: it reads a `companyProfile` from the request body, and its one
  caller (QuotesTab.jsx:1756) sends none (corrected 9 Nov — the line
  said it printed them). No other org's data shows. **Designed and
  answered 9 Nov — Jeff's five answers, each the Recommended**
  (docs/design/quote-branding/DESIGN.md and ANSWERS.md: the map of every
  customer-facing output — the preview, the PDF, the quote email, the
  dispatch customer emails' shared layout, where a customer's reply goes
  — and the census). **Built 9 Nov (state §0.234; guide §18b117), its
  browser check PASSED as Jeff and as Karen; committed `f21f3ff`; pushed
  to dev 9 Nov after its scoped run (`ec4204e..b494e03`), its PDF
  rendered there as Karen**: one rule names the org (the Company profile, else its Clerk
  name), read by the server from the caller's org; the preview, PDF,
  print copy and emails carry no app name and no link into the app; sent
  as the org, the reply to the rep or the support email; Edit brand a
  look; and the quote PDF, which answered 500 everywhere (pdfkit bundled
  without its fonts — Jeff: "Fold it in"), renders again. Its pages (a
  page for the quote number alone, a long quote in fragments, the address
  under a wrapped quote name): state §0.235, built 9 Nov,
  pushed to dev 10 Nov.~~ — DONE: both SHIPPED 16 Nov, the forty-sixth
  ship (the PDF's check on prod is §2.2's, Jeff's).

- **Google's verification of the calendar app** (10 Oct; from Google's
  documentation, not tried). Calendar access is a "sensitive" scope.
  - A published but unverified app shows customers "Google hasn't verified
    this app" and stops at 100 users.
  - Verification is done in Google Auth Platform → Verification Center. It
    asks for proof the domain is owned (Google Search Console), a short demo
    video of each permission in use, and a written reason for each. It can
    take days to weeks.
  - Recommended: publish now (§2.1), and submit once §3.6's real Google
    meetings are built. That work adds the events permission, and one
    verification then covers both.
- **Clerk's membership cap.**
  - Production's default limit has not been read; only the dev key is on
    this machine. At 5, a customer's sixth invite fails.
  - The Seat usage card says 50 seats. Clerk allows up to 20 without the B2B
    add-on, unlimited with it ($100/mo).
  - A pricing decision. Source: §0.153.
- **Clerk Production instance migration** (on hold: a dedicated block, not a
  mid-session task).
  - Both sites run the Development instance's keys.
  - A Production instance means new org ids. Every org-scoped row is orphaned
    unless an `org_id` sweep is planned before the cutover.
  - Jeff, 30 Sep: "there are no live users". Whether any existing data is
    kept, or the start is clean, is his to confirm.
  - Second question: should dev and prod keep sharing one Neon branch? (Its
    own item below, since 15 Oct.)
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
  - the six scheduled jobs, each sweeping every org — a run grows with orgs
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
- **Separate the dev and prod databases** (Jeff, 15 Oct). Both sites share
  one Neon `main`, so a dev test, a bad migration or a seed reaches
  production data — UKG's included, Jeff's real work data. Recommended: prod
  keeps `main`; dev moves to a Neon branch of its own (a branch copies the
  data as it stands), dev's `NETLIFY_DATABASE_URL` pointed at it; a schema
  change then applies to dev first and prod after. Decide with the Clerk
  Production move above (its new org ids orphan rows either way). Before
  customers, also: confirm a point-in-time restore works (Neon offers it; not
  yet tried), and add error tracking and alerts.
- **New customer onboarding flow; billing integration.** §9, as recorded.

### 2.4 Decisions

- **§0.207's defaults — Jeff's to veto** (not asked; each built in by
  the design, its amendment, the review or the fix rounds). What the
  batch's rounds listed back to him is answered, each built or filed
  (state §0.207): his second set (18 Oct, after the second fix round) —
  "Leave such deals and count them", "New words", "Yes, both", "Accept
  the limits" — and his third (18 Oct, after the last fix round): Past
  merges' confirm in his corrected text ("Use the corrected text"), and
  the deals the Undo leaves where they are — by name alone, or a site's
  own from before the merge — as built ("Ship as is, file the edge"; the
  name-only case filed for batch 3, §4.7). The defaults:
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
- **§0.206's App rollup default — Jeff's to veto** (the design's flag, 16
  Oct; not asked: nothing is expected to change). App's rollup follows the
  one sub-account rule, so the Contacts tab's company card leaves a
  merged-away sub-account's name out of the names its pipeline sums deals
  by; a merge renames that name on the merge's deals — to the survivor's,
  or to the live account above a site it merged into (D22) — so nothing is
  expected to drop (read in code; the re-check's render read the same
  pipeline as before). The design's other flag is decided: each tab's
  Export follows its list (Jeff, 17 Oct: "Export follows the list").
- **QuickLog's "📅 Add to Google Calendar"** promises an event and makes
  none. Wire it to `fireActivityCalendarEvent`, or remove the box.
  §0.169 (f).
  - Read 10 Oct: wired, it would add an all-day event dated today, recording
    the activity logged. That is not a meeting. The read-only Google
    permission would most likely refuse it, with only a console warning.
  - With §3.6's real Google meetings (Jeff, 10 Oct), recommended: remove the
    box.
- **Field-level security, made real:** design questions before any code.
  See §3.3.
- **"Send to customer"** marks a quote Sent and emails nothing. Decided: a
  later feature. Wiring `quote-email.mjs` needs the Resend setup checked on
  each site. §0.155.
- **Schema changes, each additive and nullable, both databases, Jeff's go:**
  - an owner id on `spiff_claims` (§0.169 (d));
  - `org_id` in `document_links_unique_idx` (§0.166 (2));
  - ~~a close-date history column on deals (§3.1). Decided 9 Nov (Jeff: "3
    recommended"); **applied 10 Nov on Jeff's go** — `close_date_history`,
    jsonb, nullable, no default, both databases (state §0.239). Strike this
    once §0.239 ships.~~ — DONE 16 Nov, the forty-sixth ship (the column
    read present before it, nullable, no default — information_schema,
    SELECT only).
  - A unique index on `users`, on the org plus the name with whitespace
    collapsed, trimmed and lowercased. It closes the race §0.196 leaves: every
    check reads, then writes, so two writes at one moment can still make a
    pair. It cannot be built while any pair exists — none did when read 11
    Oct (SELECT only: 6 orgs, 23 members) — and Postgres's whitespace class
    differs slightly from JS's. Jeff, 9 Oct: "Record now, decide later".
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
  - editing a job in the Queue panel (the Jobs editor is the one place
    today, §0.118);
  - whether `email` stays self-editable on the profile;
  - a Slack summary line for a bulk stage move;
  - who may own a deal (§4.6, the owner pickers);
  - whether the assignee of a teammate's task may complete it (a 403 when
    recorded, Sep);
  - whether the QA seed writes a history (§0.156).
- **Web leads and email** (§0.121 / §0.122):
  - email to Admins and Managers on a new web lead;
  - a thank-you URL field on the web-form card (the key is honoured; there is
    no UI);
  - custom form fields;
  - personal (per-rep) email templates;
  - templates on a lead;
  - sending from the app (a per-org sending domain, a project of its own).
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

### 3.1 AI deal scoring — the plan and its recommended implementation (7 Oct)

The page: **https://claude.ai/artifact/78C6dQQPC6mLSJCrjREBoE** ("Deal Scoring
Roadmap"). Each batch is its own commit, verified and documented the usual
way.

**Where it stands (after §0.188).**

- A deal has two scores:
  - the health score: rules in the browser (`calculateDealHealth`, App.jsx);
  - the AI score: Claude, through `ai-score.mjs`.
- The AI score:
  - sends Claude the deal, its last ten activities and a fixed guide;
  - keeps the answer on the deal with its four earlier scores;
  - answers from that copy for 24 hours;
  - writes each score to the audit log;
  - is behind "Claude scores deals", off by default.
- Claude judges from general sales knowledge. It knows nothing about what
  wins in this org.
- Leads already learn: a per-org model trained nightly, or by Train now, on
  converted and dead leads. Its threshold is 150 by default and never fewer
  than 20.

**Batch 1: the Admin's model choice (small; recommended first).** **Built 9 Nov (state §0.238); pushed to dev 10 Nov; SHIPPED 16 Nov, the forty-sixth ship.**

- The AI score uses the model the Admin chose, from a list the server
  accepts.
- If that model errors or is overloaded, the score retries once with the
  fallback.
- Each score keeps the model it used, and the audit log names it.
- The model list is brought up to date and checked against what the
  workspace's key can call. Today the panel offers Sonnet 4.6, Opus 4.6 and
  Haiku 4.5; scoring always uses Haiku 4.5.
- The panel gets Admin text on the cost and speed of each choice. The draft
  wording is on the page.
- This closes §0.188's found (a): the AI settings are saved and read by
  nothing.

**Batch 2: a deal score that learns (the main piece).** It applies the lead
model's pattern to deals. **Designed and answered 17 Nov**
(docs/design/deal-score/DESIGN.md and ANSWERS.md; Jeff: "All recommended"):
two batches — **2A**, the number and the learner: a chance of winning
(0–100%) from the stage's funnel weight moved down by the health rules,
worked out on the server and kept on the deal (a new nullable column,
`opportunities.deal_score`, applied on Jeff's go), taking the health
score's place on every screen; a per-org model on teaching deals measured
as they were before the close, held-out accuracy, fixed at 20 with the
plan's curve, nightly and by Train now; **2B**, Claude explains the number.
**2A built 17 Nov (state §0.256; guide §18b130)**: `opportunities.deal_score`
applied to both databases on Jeff's go; the win chance in the health score's
place behind a Deal scoring switch that now works (Q6), Funnel stages saving
the weight the app reads (Q7), "Win chance" (Q8); Settings → Deal scoring and
Train now; the nightly pass score-deals-batch. **2B, next:** Claude explains
the number from the model's strongest factors and the AI Score tab shows it;
Claude's own 0-100 retires once an org's model has a share (decision 1). The
deal window shows no win chance yet (the health score never showed there).
**2B designed and answered 17 Nov** (docs/design/deal-score/DESIGN-2B.md;
ANSWERS.md "Batch 2B" — Q1-Q4 each the Recommended): Claude's own number
retires now, for every org; Claude explains the win chance; Kanban's ✦, the
list's AI column and the CSV's AI Score go, reports gain "Win chance"; a moved
number said, Refresh asks again; "Score all deals" out. **2B built 17 Nov
(state §0.257; guide §18b131).** Until 2C the hourly score-drop alert reads
Claude's own score below 40, so it fires only on a deal that still keeps an
old one — never on an explained deal — and the public API's `ai_score` is
Claude's stored own score, else null. **2C built 17 Nov (state §0.258; guide
§18b132)**: the alert fires on a fall into Critical, once; the API adds
`win_chance`; a rep's own switch for it. **2C, as designed:** the
score-drop alert and the public API move to the win chance (an alert on a
probability needs a band, not a fixed 40).
A SELECT-only census (17 Nov): no org has 20 closed deals (most 17, a demo
org; UKG 0 won, 6 lost; QA 3 and 1), so every org runs on the rules until
it does.

- **Start:** the health score's rules, plus each stage's win probability
  from the org's funnel.
- **Learn:** each Closed Won and Closed Lost deal is a training example. The
  model is per org, retrained nightly and by Train now.
- **Blend:** the learned share grows with the org's closed deals. It is
  (n − 20) ÷ ((n − 20) + 30), and zero below 20. The constants are to be
  tuned.
- **Inputs:**
  - days in stage against the org's usual;
  - activity by type over 14 and 30 days;
  - contacts engaged, not just listed;
  - revenue against the org's typical deal;
  - close-date moves;
  - the stage reached, and the pace of earlier stages.
- **Guardrails:**
  - Each org's model trains on that org's deals alone, never other tenants'
    (the isolation rule).
  - Inputs describe the deal as it was before the close.
  - Settings shows the org's standing ("learning from 37 closed deals") and
    the accuracy on deals held out of training.
- **Recommended:** the learned model makes the number, and Claude explains it
  from the model's strongest factors. The number is consistent, explainable
  and free to compute. Claude's own 0–100 judgment retires once an org has
  enough history.
- **Before batch 2:**
  - The close-date history column (below): without it, the slip count cannot
    be learned.
  - (Per-contact engagement, done 9 Oct: §0.192. The prompt now names who was
    engaged, with last touch and count; `dealEngagement.js` is the input.)

**Batch 3: next-step suggestions from past wins (built on batch 2).**

**First part built 17 Nov (state §0.259; guide §18b133;
docs/design/deal-score/DESIGN-3.md):** the logging (the fourth point below)
— each next action Claude gives, judged by an activity or a stage move
within 14 days — and meeting prep (the last). The comparisons (the first
three points and the ranking) wait on an org's 10 won deals with a history;
Settings → Deal scoring counts them. Home's next steps come with them.

- Compare an open deal with the org's won deals at the same stage, and find
  where it falls furthest short.
- Find activity patterns that came before wins (e.g. a demo, then a proposal
  within a week).
- Claude writes a plain suggestion naming this deal's people and dates.
- Log each suggestion shown, acted on or dismissed, and whether the deal
  moved. The recommendation log already does this for alerts.
- Rank by what preceded progress, saying it is correlation, not cause.
- Shown in the deal window's AI read, on Home and in meeting prep.

**Decisions, with the recommendations — each answered the Recommended
(Jeff, 9 Nov: "1 recommended" through "4 recommended";
docs/design/ai-scoring/ANSWERS.md):**

1. **Where the number comes from.** Recommended: the learned model, with
   Claude explaining it. The alternative keeps Claude's score and adds the
   org's patterns to its prompt.
2. **"Available to" and the token budget.** Recommended: enforce "Available
   to" (a role check when scoring, small). Remove the budget until a per-org
   usage counter backs it. **Built 9 Nov in AI scoring batch 1** (state
   §0.238: "Available to" decides who may ask Claude, the token budget out;
   committed `3395b01`, pushed to dev 10 Nov; SHIPPED 16 Nov, the forty-sixth
   ship).
3. **A history of close-date changes.** Recommended: yes. A new deal column,
   additive and nullable, both databases, with Jeff's go. **Designed and
   answered 10 Nov** (docs/design/close-date-history/DESIGN.md and
   ANSWERS.md — Q1-Q4 each the Recommended, Q4 all three). **Built 10 Nov
   (state §0.239); the column applied 10 Nov on Jeff's go** (the test and
   app databases; `db/apply-close-date-history.mjs`). Committed `de2bd08`;
   harness deferred; pushed to dev 11 Nov (`9dc9944..25ff73a`); SHIPPED 16
   Nov, the forty-sixth ship.
4. **Which models to offer.** Recommended: the current Haiku, Sonnet and Opus,
   checked against what the workspace's key can call before they are listed.

### 3.2 Quote → job → invoice: what remains (from §0.149 / §0.150)

- **The QuickBooks export.** It waits on §2.1's setup. The `invoices.quickbooks_*`
  columns are waiting. The build is one endpoint pair (start / callback, the
  calendar-oauth shape) and a per-invoice "Send to QuickBooks".
- **An invoice PDF** (Jeff, 30 Sep: "we should also be able to generate a pdf
  of an invoice"; `quote-pdf.mjs` is the pattern), and an invoice email.
- **A deep link** from the quote card to its job.
- **Per-org defaults** for tax rate and terms. The quote's default tax rate
  is built (§0.241: Settings → Quote templates & branding → Defaults,
  `quoteDefaults.taxRate`, filled on each new quote), and an invoice made from
  a quote's job takes that quote's rate. Still open: an invoice whose job came
  from no quote is rated 0 unless the request names a rate (invoices.mjs:147-155);
  terms as before — the quote's, else `DEFAULT_PAYMENT_TERMS`.
- **Sales tax on quotes** (Jeff, 9 Nov: "add sales tax calculation to quotes
  to our to do list"). Read 9 Nov: a quote carries no tax anywhere — no
  rate, no taxable flag on a line, no tax in its totals, preview, PDF or
  email (QuotesTab.jsx, quotes.mjs, _quotePdf.mjs, quote-email.mjs). Dispatch
  invoices already do: `invoices.tax_rate` (db/schema.ts:684), a taxable
  flag per line, and `invoiceTotals` (src/utils/invoices.js:188 — tax on
  the taxable lines only, to the cent) — the pattern to reuse. For the
  design: where the rate comes from (the org's default above, per quote, or
  by the customer's location); which lines are taxable (per product?);
  tax-exempt customers; whether the quote's rate carries to its job's
  invoice; and the schema change it needs (additive and nullable, both
  databases, Jeff's go). **Designed and answered 10 Nov** (docs/design/sales-tax/DESIGN.md,
  ANSWERS.md, RESEARCH.md): the rate by customer location, in two batches — **batch A**
  (tax on quotes with an org default rate changeable per quote; taxable per product and line;
  an exempt switch prefilled from the linked Dispatch customer; carried to the job's invoice;
  one quote money function) next to build, **batch B** (the address lookup on one Zip-Tax
  account) gated on Zip-Tax's three written answers (Jeff's to get).
  **Batch A built 10 Nov (state §0.241; guide §18b124; pushed to dev 11 Nov (`9dc9944..25ff73a`, Tests GREEN); SHIPPED 16 Nov, the forty-sixth ship)** — the four
  columns applied 10 Nov on Jeff's go (the test and app databases, `db/apply-sales-tax.mjs`);
  harness deferred; its browser check PASSED as Karen, its Admin check (the default rate, the
  Price Book's Taxable) as Jeff. Batch B stays gated on Zip-Tax's
  three written answers. Until §0.241 shipped (16 Nov, the forty-sixth ship), prod's quotes
  endpoint never named the columns (the database is shared): a quote taxed on dev and edited on
  prod kept its old tax amount, and one made a job on prod got every line taxable, no discount
  line and an invoice at 0.
- **A tax rate with three decimal places cannot be stored** (§0.241, 10 Nov): `quotes.tax_rate` is numeric(5,2), as `invoices.tax_rate` is (db/schema.ts:645, :696); the screens refuse a third place in words (`taxRateFromInput`, src/utils/quoteMoneyRows.js) and a request straight to the API has it kept to two (`cleanTaxRate`, src/utils/quoteTotals.js). Real US combined rates carry three (8.875%), and batch B's lookup returns them. Batch B must decide; widening the column is a type change, not an additive one — Jeff's go, both databases. Low until batch B.
- **The dead `priceBookProducts` key.** Drop it from both settings.mjs halves.
- **The quote Activity list** is derived from the current status, so earlier
  steps vanish. The audit log is the real history. §0.150, as recorded.
- **The Invoices table's fixed grid** clips Total and Status at narrow widths.
  §0.150, as recorded.
- **Quote templates** (§0.142; re-read 7 Oct, still so). A template carries
  no line items, and `DEFAULT_QUOTE_TEMPLATES` invents four ("SMB Starter —
  Annual · used 47 times · Bea Chen") that an Admin's Save persists.
  - Two jobs: a line-items editor, and an empty state instead of the
    defaults.
- **The Quotes tab's own default tiers** (§0.158; re-read 7 Oct, still so).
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
- **`dispatchJobTypes` and `dispatchTrades` settings panels.** `jobType` and
  `trade` are hard-coded and nothing branches on them.
- **A dispatch job create in one transaction.** Today the New Job flow is three
  client writes (customer, location, job). It needs one server endpoint.
- **The dispatch board** (§0.134):
  - the day and month boards do not drag;
  - a drop cannot change the time;
  - a crewed job dropped on Needs-a-crew is refused, not unassigned;
  - `hoursThisWeek` is a load-time figure;
  - `onScheduled` and `onHeld` leave `jobsRaw` stale;
  - no touch.
- **Automations** (§0.124–§0.132):
  - ~~Slack as an action posts text only~~ — DONE in §0.132 (Block Kit, `automationSlackMessage`) (found unmarked 2 Nov);
  - ~~momentum and score-drop triggers~~ — DONE in §0.127 (`opportunity.momentum`, `opportunity.score_drop`, fired by pipeline-alerts.mjs) (found unmarked 2 Nov);
  - a rule fires only when the job raises the signal;
  - the webhooks vocabulary lists `task.overdue` and nothing fires it;
  - `days_overdue` counts UTC days, like every deal signal;
  - Update field and Send email keep typed inputs;
  - the Assign-to picker offers Technicians.
- **Reports** (§0.135–§0.140):
  - the prompt interpreter's gaps: no "top N", no team or territory filter,
    no compare-to, and a quarter grouping reads as months;
  - schedule recipients are roster members only;
  - one hour slot per schedule;
  - the email is a table, not the chart, and names the cadence, not the time;
  - no "next send" time on the card;
  - the library's four hard-coded "Pinned" tiles;
  - a pinned report on Home uses the app's visibility, the tab its own scope.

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
  - recommended: remove QuickLog's "Add to Google Calendar" box rather than
    wire it (§2.4).
- **A question for Jeff:** only the main (primary) Google calendar is read,
  100 events at most. Meetings kept on other Google calendars do not show; a
  calendar picker would fix it.
- Its place in §1's order: not yet set.

---

## 4. Found, not fixed

### 4.1 Layers, Escape and the screen

- **An open document rail asks for its versions in the org switched to**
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
- **In-tab layers without Escape.** **Built in four batches, 4–5 Nov (state
  §0.230–§0.233) — pushed to dev 5 Nov (`2942d6c..e1eb8bf`), SHIPPED 9
  Nov, the forty-fifth ship.**
  - Re-inventoried 4 Nov over f885df4 (docs/design/escape-tabs/DESIGN.md §2;
    its counts replace the 9 Oct ones): 18 layers in the CRM tabs, 8 in
    Dispatch, 45 in Settings, plus inline Escapes. Most have no Escape; the
    few that have one leave it unmarked; App's letter and number shortcuts
    fire over every one.
  - **Batch 1 built 4 Nov** (state §0.230; guide §18b116): the mechanism —
    `useLocalLayer`, App's stack, the places `tabLayer` and `tabPopover` —
    the shortcuts off under any layer, and the CRM tabs' 18, each in the
    order. **Batch 2 built 5 Nov** (state §0.231): Dispatch's 8. **Batch 3
    built 5 Nov** (state §0.232): Settings' 45 and every inline Escape in
    Settings. **Batch 4 built 5 Nov** (state §0.233): the Accounts and
    Contacts search boxes', the Sales Manager call cell's and the deal
    window's mention list's inline Escapes; the document picker (inside the
    deal window and the two record rails) at a place of its own, `docPicker`,
    portaled — it held by its own list, the app's confirm and prompt (§0.189
    (c)); the document rails' people chooser a popover. KNOWN is empty:
    tests/tab-layers.test.mjs fails on any layer under the tabs it does not
    name, and on any inline Escape in src that reads no mark.
  - Source: §0.186 (a), 7 Oct.
  - **Designed 9 Oct, redesigned and answered 4 Nov** (the design after two
    critiques, and Jeff's ten answers — all Recommended: ask "Discard?" on
    typed work, for Escape, ×, Cancel and backdrop alike; the show-once
    secrets close only by "I've stored it"; shortcuts off under any layer;
    four batches; Settings' guard portaled above the rails; the shortcuts list
    raised in batch 1; the layer bugs fixed in their batch; the other finds
    filed; the notifications panel and the follow-up card close on an outside
    click — docs/design/escape-tabs/). The 9 Oct summary, for the record (a
    read-only inventory of src/Tabs, about 74 layers; nothing built): a registry of in-tab layers in App, a `useLocalLayer`
    hook, a guard that finds every fixed layer; three batches — the CRM tabs
    and the mechanism, Dispatch, Settings — and a fourth for inline-input
    Escapes and nested popovers. Questions for Jeff first: what Escape does to
    typed work (ask "Discard?", or discard); the show-once secrets (API key,
    webhook secret); portal the document picker above the rail it opens from;
    AdminView's unsaved-changes guard inside or outside the Settings tab; the
    letter and number shortcuts while a tab layer is open (typing "837" in a
    report's time picker sends "3" to Tasks); one Escape in an inline edit
    under a menu; Accounts' Filters panel drawn twice; Pipelines' ⋯ menus
    never closing on an outside click; the shortcuts list above the rails
    now or later.
- **Layers drawn that nothing opens** (tests/open-states.test.mjs records each
  in KNOWN; giving one a way in, or retiring it, updates KNOWN):
  - the notes popover: ModalLayer draws it, App's Escape and the order name
    it, and nothing has set `notesPopover` since c3842cf (12 Mar 2026), when
    the side detail panel replaced the pipeline table's notes and comments
    cells (§0.190 (b), 8 Oct, found by the guard's parse).
- **Home's meetings.** "Open prep" needs a deal no calendar event carries.
  The line under a meeting reads `ev.attendees`, which `calendar-events.mjs`
  does not return (it returns a count). §0.186 (c)'s remainder, 7 Oct.
- **The deal modal is wider than a 1024-px window.** The History rows' ×
  goes off-screen. §0.177 (c).
- **A selection outlives the view that made it.** A filter, the scope, a
  search or a smart view leaves rows ticked, and Delete (N) counts them.
  §0.179 (a).
- **The number-key shortcuts act behind "Unsaved changes":** pressing "1"
  re-aims "Discard and continue" at Home. §0.170 (i).
- **The leave guard learns of an edit a render late.** Only an automated
  click is that fast. §0.170 (h).
- **Popovers** (§0.127 / §0.128, as recorded):
  - the three integration row menus are fixed but not portaled;
  - `menuPlacement` should fold into `popoverPlacement`;
  - the menu card's height allowance is a constant (300);
  - RepPickerPopover and the status picker are not audited.
- **Three dialogs on the legacy `.modal` class** (confirm, prompt, coaching
  note — the blocked delete is inline-styled; corrected 28 Oct by §0.213's
  docs check). The guide wants inline chrome. Since §0.213 the class clips
  and each use holds a box that scrolls (guide §18b103 rule 5). §0.136, as
  recorded.
- **Log from calendar is dead code.** Its state and two handlers have no
  caller. Wire it or remove it. §0.175 (a).
- **A popup a checker opens while ModalLayer's crash notice shows is not
  drawn, and takes the Escape of the layers below it** (§0.200's review,
  read in code). After a crash in a layer the due checker starts a new
  round (since §0.185) and the reminder checker shows the next waiting
  (since §0.200), but LayerBoundary draws its notice in ModalLayer's place
  until the notice is dismissed; App's Escape finds the popup on top and
  leaves it to the popup's own Escape, which is not mounted — the
  shortcuts, notes, search, profile and notification panels do not close on
  Escape meanwhile. Recommended: hold both checkers while the boundary shows
  its notice.
- **A raised draggable window draws over the task reminders** (§0.252's round-4 review, 16 Nov; read in code, not run; older): every draggable starts at z 10000 and a press on its header raises it (`nextZ`, useDraggable.js), so a window clicked once draws above the due popup (10001) and the reminder (10000) — and since §0.252 a window opened over another starts above it without a click. ESCAPE_ORDER still ranks both popups above 'draggable', so the window's Escape is held and goes to a popup hidden under it. Recommended: the popups drawn above a band the draggables stay within (escape-order.test.mjs pins each z). Jeff decides. Low.
- **The account rail's Escape reads the rail stack of an older render** (§0.252's round-4 review, 16 Nov; read in code; older — the deps were `[isOpen, isEditing, escapeHeld]` at HEAD): after a sub-account opens over an account, the listener's `closeRail` can read the stack it was made with. §0.252 added the save flag and `docsOut` to the deps, not the stack. Low.
- **Quick Log's fields stay editable while a log is out** (§0.252's round-2 review, 16 Nov; read in code; older): the log sends what was typed when Log was pressed; a correction typed while it is out is cleared when it lands, unsaid. Low.

### 4.2 Deals, activities and pipeline

- **Left by §0.312** (30 Nov; its map and two reviews; read in code unless said): (a) **Jeff to confirm two edges of his rule**: a release above the board's top — the page's header and its toolbar — is a cancel, nothing sent; a release over a layer drawn over the page (a popup that opened mid-drag, a window) is refused, so no deal moves behind it (recommended: keep both). (b) A card whose node is put back mid-drag (an earlier drag of it refused while a second is out) fires its `dragend` on a detached node, which reaches neither React nor the document: when that drag ends without a drop the board takes (a cancel above the board, over a layer, Escape) the drag state stays, the card dim, the document's listeners on, until the next card drag; a file is never taken and a layer's area refused, but a later drag of text, a link or an image released under the board moves that deal (older, in a narrower form — a release on a column did). Low. (c) The card's `onDragStart` sets no `dataTransfer` data — Firefox may not start such a drag (unverified; Jeff uses Chrome); Settings → Pipelines' two drags likewise. Low. (d) Dispatch's week board: the technician-name column, the day header and the space under the last row refuse a drop (the same class; a drop there names no day). Low. (e) Settings → Pipelines: a 10 px gap between pipeline cards refuses; a card takes any drag (a stage drag lights it, moves nothing). Low. (f) The board's caption "Sorted by urgency · last action" (PipelineTab.jsx) claims a sort the board does not do. Low.
- **A customer's documents name the rep by no one rule** (filed 16 Nov, the §2.4 re-read; read in code): the PDF names the quote's maker (the deal's rep once the item above lands); the quote email whoever presses Send (signature and reply-to, quote-email.mjs:188-196, :254-256 — Jeff's 9 Nov Q3); the on-screen preview (QuotesTab.jsx:298-387) and the print copy (:125-135) name none. One helper for all four, as `src/utils/orgIdentity.js` is for the org? Jeff's call when built. Low.
- **A convert's deal answered after an org switch leaves its lead as it was** (§0.253's review, 16 Nov; read in code): the deal is stored in the org it was made in, but the answer is dropped on the switch (`stillOrg`), so the lead is not marked Converted and nothing says so; a request that threw ("could not be reached") marks nothing either — the deal may or may not exist. Low.
- **A convert's Account is the lead's company as typed** (§0.253's browser check, 16 Nov): a company no saved account has is refused at Save ("isn't a saved account … use Create"). Jeff may want the convert to offer the account by the lead's link, or Create with the name. Low.
- **The bulk Convert's note miscounts when a Converted lead is ticked** (§0.253's dev check as Karen, 17 Nov; observed on dev): with one Converted lead and two others ticked, the window opened on the first of the two and the bar said "Opened a deal for 1 of 2 — the other 2 stay selected; convert each after this one." — "1 of N" counts the leads that can convert (`picked`), "the other N" every id still ticked, the Converted one too (src/Tabs/LeadsTab.jsx:706-718; a ticked id not in this list counts the same). Recommended: count the others that can still convert, and say a Converted or unlisted lead left ticked apart — or untick a Converted lead. Low.
- **The deal window's Contacts "add new" opens nothing** (§0.252's map, 16 Nov; read in code): ModalLayer passes no `onOpenNestedContact`, so the press falls to `setNestedModal`, which nothing draws — the contact search is cleared and nothing opens. Low.
- **A backup restore puts a deal's team notes back unchecked** (§0.252's map, 16 Nov; read in code): backup.mjs runs `restoredHistories` over the two histories only; the notes go back as the file has them. Low.
- **A create takes a body's stage date and won date as sent** (§0.252's map, 16 Nov; read in code): sanitize keeps `stageChangedDate` and `wonDate`; the import's days-in-stage backdate relies on the first. Noted, not judged — Jeff's call whether a create's are the server's.
- **The History tab drops a typed activity when another tab is picked** (§0.252, 16 Nov; read in code; older): the tab's draft is its own and goes with it; the window holds a tab switch only while a log or a Documents batch is out. Low.
- **Reports' "Contacts on this deal" keeps its adds and removes to itself**
  (the cleanup batch's design, 18 Oct, P37; re-read 23 Oct; read in code,
  not run). A save that lands sets the tab's own ids
  (`setLocalContactIds`, ReportsTab.jsx:6284 add, :6338 remove), never
  the app's deal: ActivityHistoryTab is handed the app's deals in scope
  (`roleFilteredOpps`, :2093) and no setter, though the app's context
  carries `setOpportunities` (App.jsx:1732), and the PUT's answer — the
  deal as stored (opportunities.mjs:612) — is not read. Picking a deal,
  another or the same one again, sets the ids back to null (:6006), and
  leaving Activity History drops them (:2088); the table then reads the
  app's copy (:5944) — without the contact just added, with the one just
  removed — until the app reads the deals again (a reload, App.jsx:499; a
  merge, useMerge.js:35). The next add or remove sends that copy as the
  deal's whole `contactIds` (:6267, :6327), which the PUT lays over the
  stored row (opportunities.mjs:499): the earlier add or remove undone,
  nothing said. The deal window opened from the Pipeline tab starts from
  the same copy (PipelineTab.jsx:379; OpportunityModal.jsx:1063), and a
  Contacts change there sends its list whole (:1204-1206). A refused
  save says nothing either: `if (res.ok)` only (:6283-6286, :6338), the
  add's panel stays open, the remove's row stays, and dbFetch logs it to
  the console alone (storage.js:68). Two halves are filed in this
  section, older and without a cite: "never updates the app's copy" (the
  deal's contacts after a Reports edit) and §0.193's "Reports'
  deal-contact PUTs … show a refused save nowhere". Recommended: both
  through `dbWrite`, the list taking `data.opportunity` through
  `setOpportunities` (as the Closed Lost save does, useOpportunities.js:243)
  and the local ids retired; the refusal's words beside the panel and the
  table. **Since §0.245 (11 Nov; committed `b1b56e7`, pushed to dev 12 Nov;
  SHIPPED 16 Nov, the forty-sixth ship)** the
  refusal half is done: the add and remove send through `dbWrite`, a
  refused add, remove or persona is said on one banner in the section,
  kept until its Close (Q6), and an answer after another deal was
  picked sets nothing. What
  stays is Q7 — its own small batch, filed (§0.245, 11 Nov; Jeff's "All
  Recommended (Recommended)" took Q7's "Yes, as its own small batch,
  filed"): a landed add, remove or persona change
  still showing after picking the deal again, the app's lists written
  under the org check; with it, the add and remove still send the deal's
  whole `contactIds` from the screen's copy (§18b119's class; the refusal
  sweep's OUT).
- **The report builder says the Rep / Team / Territory slice applies
  first; its Accounts source takes no slice** (the cleanup batch's
  design, 18 Oct, P40; re-read 23 Oct; read in code, not run): the
  Filters tab's note ends "The Rep / Team / Territory slice above the tab
  applies first." (ReportsTab.jsx:4480). It holds for three sources: the
  builder hands `runReport` the sliced deals, activities and leads
  (`builderData`, :2391; `reportsOpps` :192-203, `reportsActivities`
  :225, `reportsLeads` :234; handed at :2110-2118). Its accounts are the
  app's whole list (`accounts: accounts || []`, :2391 — `useApp`'s
  `accounts`, :40, handed at :2109). For an Admin, a Manager or a
  Dispatcher, the only viewers the slice is drawn for
  (`hasReportsSlicing`, :189; `canSeeAll`, :75-76), that is every account
  of the org (accounts.mjs:188-209; `crmReadScope`, roles.js:56-60),
  merged-away ones left out since §0.210. So with a rep picked, the
  Accounts source still reads every account: "# of accounts" and the
  "N of M accounts in the period" line (:4379) count the org's accounts,
  not the rep's, while its Revenue (won), Open pipeline and # of deals
  follow the slice, read from the sliced deals (`oppsByAccount`,
  reportQuery.js:294-325; :107-109). The tab's role gate skips accounts
  too: `myTeamMembers` (:124-135) narrows deals, activities, leads and
  tasks (:172-175), never accounts, so a Manager's Accounts report counts
  the whole org under "Showing your data and your team (…)" (:329-331).
  Recommended: the note says what is true — the slice applies to deals,
  activities and leads; the Accounts source reads every account you can
  see, its money columns from the sliced deals. Whether accounts take the
  slice (by owner, or by the slice's deals) is Jeff's call.
- **Quotas — what the quota batch left** (§0.203's design and review, 15
  Oct; read in code):
  - Reports has no fiscal-year picker: each view reads this fiscal year's
    plan; and custom dates carry no quota (a prorated one is not built).
  - A team's quota counts every member the slice names — deactivated,
    invited and non-rep members included — by one rule nowhere.
  - Attainment's numerator differs by screen: close day or forecast date,
    with or without implementation cost.
  - The Sales Manager tab's health score (and the digest's) measures a
    quarter's wins to date against the whole quarter's quota, so early in a
    quarter every rep reads at risk; a months plan would allow pacing.
  - The board on a phone, and Home's card on a phone, are not laid out.
  - A Dispatcher's or Read-only member's Reports read no rep's quota (their
    copy of the member list carries none; only their own row is filled),
    and Home's quota card shows for members no plan can be set for — an
    Admin, Manager, Dispatcher or Technician reads "No quota set".
  - Dead code: `src/components/QuotaRepCard.jsx` (imported nowhere, with
    the whole-row save-as-you-type shape §0.170 removed) and unread locals
    in SalesManagerTab.jsx.
  - The Fiscal year page's side panel counts are invented.
  - The Teams page's "QUOTA Q" column and the member profile page's
    static "—".
  - sanitize still carries the old keys (`annualQuota`, `q1Quota`…,
    `quotaType`), kept as stored; remove them from the code and the pin
    (never from storage).
  - Month-by-month attainment; a quota CSV import; a "Copy last year's
    plans" button and a last-quarter reminder.
- **A screen loaded before another change saves its old copy of the fields
  that are not links** (the pre-ship sweep, 12 Oct — older than §0.198,
  whose pre-ship round leaves only untouched LINKS out). The contact rail
  sends the whole row: a stale owner (and a rep can re-claim a row unassigned
  since) and org-chart lists (managers, direct reports) go back. The account
  rail sends its name — the rename cascade then copies the old name onto the
  account's deals and contacts — and its owner. The deal window sends every
  field but its untouched links, close date (§0.239), pipeline (§0.297), stage — with its won date and loss facts — and probability (§0.300), and forecast category (§0.301). The Tasks tab's snooze and Complete send the
  task row they hold, a merge's moved links with it; Reports' persona edit
  sends the contact row. Since §0.199 a stale row naming a link the stored
  row no longer holds, whose record was deleted since, is refused, and the
  Tasks tab's Complete and snooze, Home's complete toggle and Reports'
  contact and persona edits swallow that refusal — a silent roll-back, or
  nothing (§0.199's review); the task rail's Complete says it (§0.199's
  re-check). Recommended: the same rule as the links (send what
  changed), or a stale-row check on the server (`updatedAt`). Jeff decides.
  **Since §0.245 (11 Nov; committed `b1b56e7`, pushed to dev 12 Nov;
  SHIPPED 16 Nov, the forty-sixth ship)** the Tasks
  tab's Complete and snooze and Reports' contact and persona edits say a
  refusal, Home's complete toggle is gone, and Reports' persona edit
  sends only `{ id, buyerPersona }`. Still so (the refusal sweep's OUT,
  §0.245, 11 Nov): the
  complete sends `next` and the snooze a whole row (now without the feed's
  `source` and `when`); tasks.mjs merges it (:142, as recorded), so a stale
  link is asked again (§18b125 rule 1) — a partial body needs
  `ownerIdForUpdate` read first.
- **An empty value on a task's chips or an activity's list is stored as
  before batch 4** (§0.199's re-check; read in code): batch 4 asks no link
  for `''`, and each sanitize stores what it did. A task PUT with
  `contacts: ''` stores the empty string in the jsonb chips column (tasks.mjs
  sanitize, `?? null`); an activity PUT with `contactIds: ''` rebuilds the
  list from the stored `contactId` (activities.mjs sanitize), dropping the
  other contacts it held. Which screens can send either was not read.
  Recommended: read `''` as an empty list in both sanitizes.
- **After a merge or its Undo, the merging session does not read its SPIFF
  claims or Dispatch's lists again** (the pre-ship sweep, older than
  §0.198; narrowed by §0.207, which reads contacts, deals, tasks and
  activities again after a merge and its Undo, and accounts after an
  account's — Jeff, 17 Oct: "Fix all four now"). An account merge
  renames SPIFF claims' account name and moves Dispatch's customers' and
  jobs' account (merge.mjs); the claims are read once per org (an App
  effect) and Dispatch's lists by the tab itself, so the merge hook reads
  neither again (read in code; what a screen then shows or sends was not
  read). Recommended: read them again after a merge and its Undo.
- **A lead's Convert opens the deal window empty** (the fix review of §0.198's
  pre-ship round, 12 Oct — older than §0.198; read in code only, to confirm in
  the pane as Karen before acting). LeadsTab.jsx's convertLead opens the window
  with no deal (`setEditingOpp(null); setShowModal(true)`) and hands it the
  prefill 50 ms later; OpportunityModal takes its fields from `useState`
  initial values, once, and has no key in ModalLayer.jsx, so the prefill never
  reaches it — no name, account, rep or revenue from the lead — while the lead
  is marked Converted at once (`saveLead(…, { status: 'Converted' })`). The rep
  retypes everything, or closes the window and is left with a converted lead
  and no deal. Recommended: hand the window its seed in the same handler that
  opens it (or key the window on its deal), and mark the lead Converted only
  once the deal is saved. §0.198's state entry names this item.
- **A deal with an empty Account text cannot be saved untouched** (the
  sweep; as in prod): the window asks "Account name is required" even when
  the deal holds an account id. Minor.
- **Log Activity from a contact whose account was merged into one the
  caller's list does not hold** (the sweep): a new activity's untouched
  Company is refused, and the picker offers Create, which would make the
  survivor again. Recommended: hold the survivor by id, or say "ask your
  manager" as `siteOutOfReach` does. A rep cannot link anything to a
  merged-away account whose survivor is outside her list either, and the
  "merged" line does not name the survivor (the pre-ship audit).
- **An activity opened before the accounts list holds its account** shows an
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
- **One person shown twice** when a deal's names and ids are out of step and
  the caller's list lacks that contact: once unnamed with their touches, once
  by name without. dealEngagement.js never pairs an unheld id with a name by
  position, so a wrong name is never shown; Jeff decides whether to pair the
  newest names with the ids (suffix alignment) instead. §0.192.
- **The deal's contacts after a merge, a rename, a Reports edit** (§0.192's
  read, as recorded):
  - merge.mjs rewrites `activities.contactId` and `opportunities.contactIds`,
    not `activities.contactIds`, `tasks.contacts` or the deal's text; the
    readers fold a duplicate into its survivor (mergedIntoId), the rows stay.
  - A contact rename does not reach a deal's text (an account rename does).
  - ReportsTab's add/remove on "Contacts on this deal" rebuilds the text from
    the names the viewer's list resolves ("First Last", no title) and never
    updates the app's copy. Since §0.198 it sends the deal's id and its
    contacts alone — it sent the whole row the report loaded, which
    re-linked a deal another session had moved to another account and
    reset its Site Name — as KanbanView's stage drag sends the stage alone.
  - The activities and deal endpoints take contact ids without checking they
    are this org's; every reader looks them up in the org.
- **Other single-contact and by-name readers of the same class** (§0.192, as
  recorded): quote-email's fallback recipient matches the deal text's first
  name in exact case (**answered in §0.314**: the deal's primary contact by its link first, a name any case); MeetingPrepPanel lists the account's contacts by
  company name, not the deal's own; TaskRail's related activities and
  ContactMergeReviewModal's counts read `contactId` only; QuickLog and a task
  completion log one contact; ActivityDetailDialog shows the first; the
  public API gives `contact_id`, not `contact_ids`; an inbound email's
  activity has no deal, so it counts for no deal's engagement.
- **Accounts matched by name where an id exists** (§0.192's sweep, as
  recorded): AccountsTab's warmth and the Contacts tab's company "Last touch"
  read `a.company` (no such column) and deals by account name; App's
  getAccountRollup and Reports' account timeline match by name.
- **Activity fields no column holds** (as recorded): `a.company`,
  `activity.companyName`, `a.salesRep` are read in places; QuickLogFab writes
  `salesRep`, `companyName`, `opportunityName`. A guard like
  tests/deal-fields.test.mjs's, for activities, would hold the class.
- **The deal form's "+ New Contact" does nothing** (sets a state nothing
  draws; ModalLayer passes no handler). §0.192, as recorded. The dead code
  beside it — `NestedNewContactForm`, `showAccountSuggestions`, the props
  `onSaveNewContact`, `onSaveNewAccount`, `onAddContact` and
  `onOpenNestedAccount`, and ModalLayer's handlers for them — was deleted
  in §0.198 (D20, 11 Oct). The button and the `nestedModal` state it sets
  (read nowhere) stay until the button is decided.
- **The deal window's Sales Rep list reads a name with no null guard**
  (`u.name.toLowerCase()`). Whether any `settings.users` entry lacks a name
  was not checked; a row without one would throw while the window draws.
  Read 9 Oct (§0.194's review). The Site Name lookup's
  `a.name.toLowerCase()` went in §0.198: sites are found by id.
- **The account delete guard reads a deal with no `accountId` by name**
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
  Recommended: keep the refusal.
- **A delete's Undo can put a business unit back under a business unit
  when the deleted account's own parent is re-tiered before it** (§0.198;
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
  Recommended: keep; or have the delete answer those tiers too and the
  Undo put them back.
- ~~**A delete's Undo does not put back an account's created date, its
  merge mark or its last-edited time** (§0.198; the critics, 12 Oct). The
  restore re-posts the row as the delete answered it, but the accounts
  POST keeps only what the account form saves (`sanitize`), its parent,
  tier and owner — not `createdAt`, `mergeArchived`, `mergedIntoId` or
  `archivedAt` — so every row posted back is dated the Undo (the column's
  default) and reads
  as last edited then. §0.198's fifth fix round carried the created date
  back; the sixth took it out again: the app's driver (`@netlify/neon`
  loads the CommonJS copy of `@neondatabase/serverless`, which drizzle's
  type-parser override does not reach) reads a `timestamp without time
  zone` in the function process's own time zone (state §0.91), so a date
  read back and written again moves by that zone's offset — on Jeff's
  machine 5 or 6 hours. Since §0.206 the Accounts tab lists, and so its
  delete reaches, a merge-archived account only in a tab opened before
  the §0.206 deploy and not reloaded (§2.2), or in one whose accounts were
  read before another session merged the account and not read again
  since (its list holds the row unmarked). That delete is the only one
  with this Undo, which brings a deleted account back as a live account,
  offered in the pickers again — its merge's Undo then refused, "… is no
  longer merged into …" (§0.207). The accounts DELETE still deletes one
  sent by id, with no Undo, and its merge's Undo is then refused, "… was
  deleted after this merge …" (§0.207; Jeff, 17 Oct: "Undo refuses and
  explains" — deleting stays as it is). The delete's confirm counted
  the sub-accounts the server lifts, merged-away ones too, so it could
  name more than the drawer lists (§0.206) — until §0.210, when it counts
  the live ones (useAccounts.js:77; Jeff, 18 Oct: "Count what you see");
  the server still lifts a merged-away one. **Read again 1 Dec (in code, for §0.315's pick):** since §0.282 the accounts DELETE refuses a merged-away account (409 `merged`, `mergedDeleteRefusal`, its batch claiming the row `notMerged`), so the row a delete answers is never merged away — the merge-mark half is closed by it; the created date and the last-edited time stand. Recommended: carry the merge mark on
  a restore (its survivor checked in the org); carry the
  created date only as text (the delete answering `created_at::text`, the
  restore writing it back so) or once the driver's parser is fixed for
  every read (a wider change — put to Jeff). **Jeff, 1 Dec: "Yes, restore it"** — asked whether a delete's
  Undo should bring the account back with its own created date (carried back from the delete's answer,
  against "a created date is the server's", §0.240) or keep the Undo's day: the Undo puts the created
  date back. Being built in the next batch.~~ — **DONE in §0.316 (BUILT 1 Dec; guide §18b149)**: the accounts DELETE answers the created date as text (`createdAtText`, `created_at::text`) and an Admin's restore writes that text back, held to now — never through a Date; the merge-mark half was closed by §0.282; the last-edited time stays the Undo's. Left by it: "Left by §0.316", below.
- **Left by §0.316** (1 Dec; its review; read in code; none fixed): (a) **for Jeff:** contacts, tasks and activities have the same gap — an undone row is dated the Undo. Their DELETEs answer only `{ success: true }`, so each Undo re-posts the screen's copy, whose `createdAt` the driver read in the process's zone; carrying the date would need each DELETE to answer `created_at::text`, and contacts' restore mark is honoured for any role (a rep could then name a created date on their own contact), tasks and activities have no restore mark at all (their Undo is a create) — Jeff's 1 Dec "Yes, restore it" was asked of accounts (Low). **Jeff, 1 Dec: "Yes, all three"** — asked whether contacts, tasks and activities should get the same created-date fix (the contact Undo any role's, the task and activity Undos a create today): they should. **DONE in §0.317 (BUILT 1 Dec; guide §18b150)** — each delete answers the created date as text and each Undo re-posts it (`restoreBody`); left by it: "Left by §0.317", below; (b) the last-edited time of a restored account is the Undo's — by design (an Undo is an edit), said here so it is not read as a gap (nit); (c) a created date the rule cannot read — under a DateStyle other than ISO, or a stored 'infinity', BC year or year past 9999 — refuses the whole Undo (400), where before §0.316 the row came back dated the Undo; no path of the app writes such a value and no code sets DateStyle (the review: refuted 2/2 as unreachable; `to_char(created_at, 'YYYY-MM-DD HH24:MI:SS.US')` would take DateStyle out) (nit).
- **Left by §0.317** (1 Dec; its review; read in code; none fixed): (a) **for Jeff:** an activity's created date is read by a server verdict, not only shown — the next-step judge (recommendation-log.mjs, the `next_step` case: an activity whose `created_at` falls in the next step's 14-day window counts it acted on; judged by `judgePending` nightly and on a Home load). With the restore mark any role's, a rep can post a NEW activity marked a restore, dated inside a window that has closed, before the next judge pass, and turn an "ignored" next step "resolved" — their own org's deal and log only; the date is held to now, so nothing is dated ahead. Jeff's "Yes, all three" was asked with "a sales rep could in theory set their own contact's created date"; this reader was not named. Options: leave it; hold an activity restore's date to an Admin's (a rep's Undo of their own activity then dated the Undo); or have the judge read a time no body sets (a schema change) (Low). **Jeff, 1 Dec: "leave it"** — told it reaches only the coaching stats of the rep's own org, needs requests sent by hand, and dates nothing ahead: left as built, nothing to do; (b) a task's and an activity's Undo still stamps the owner as a create does (`stampOwnerId` by the assigned or author name): an unassigned task comes back the Undo-presser's, a task whose assignee was renamed or left comes back unassigned — older; the §0.317 mark reads only the date (Low); (c) an activity's Undo drops its email envelope (`emailFrom`, `emailTo`, `emailCc`, `emailMessageId` — not in `sanitize`), so a logged inbound email comes back without them — older (Low); (d) a task's and an activity's Undo keeps the screen's copy on screen, not the row the POST answers — the restored created date shows after a reload (older; nit).
- **A delete's batch can miss a sub-account added inside its own
  transaction** (§0.198; the server critic, 12 Oct). The batch reads the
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
    still end on a site by its name, not counted: a lifted survivor goes
    back a site with such a deal naming it (its deals are read by id),
    and a merge that gave the survivor the name of the account merged
    away, a site, leaves such a deal naming only that site once the
    survivor's own name goes back — and the Undo has no age limit, so
    unlike a delete's this is no matter of seconds (the second re-check
    and the fifth cross-check, 18 Oct, each run on the test database).
    Jeff, 18 Oct: "Ship as is, file the edge" — filed for batch 3 to
    close (§4.7). Reasoned from the code, not run: a name for the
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
  Recommended: keep (each is rare, or data from before the rule), but the
  merge's Undo's shapes by name, which have no age limit, are batch 3's
  to close (Jeff, 18 Oct: "Ship as is, file the edge" — §4.7).
- **Fixed in §0.240 (10 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide §18b123).** **The deal PUT's "opportunity updated" email compares the rep's name to
  the caller's Clerk id**, so a rep with that email on is emailed about their
  own edits. §0.176 (c).
- **A deal has no competitor.** The Reports competitor table reads
  `o.competitor`. §0.187 (c).
- **Reports' account and contact timelines** date a won or lost deal by its
  last edit, where the deal has `wonDate` / `lostDate`. §0.187 (e).
- **A retried new deal whose first save landed** (§0.193's review, low). The
  Closed Lost dialog retries a new deal with the same id; if the first POST
  stored the row but answered a failure (a throw after the insert, a timeout),
  the retry fails on the primary key ("Internal server error") and the deal
  shows only after a reload. An idempotent POST (insert on conflict do
  nothing, then answer the stored row) must first check the caller may READ
  that row — answering it to anyone who names its id would let a rep read
  another rep's deal. Recorded, not changed.
- **An import's owner report is not shown — DONE (§0.216, `ef075eb`) but
  for one path:** bulkClient keeps each chunk's `ambiguousOwners` and
  `unmatchedOwners`, and the Results say them (`describeOwners`) for the
  contact and deal imports and the account Overwrite. The account import's
  new rows still drop them: `importParents.js sendLevels` builds its own
  answer without them, so `receiptFromInsert(res)` in ModalLayer's account
  handler has none (found by §0.216's docs check; 3a's path, left so the
  scoped harness graded the tree as built). Recommended: sendLevels carries
  each level's names. §0.193's review; §0.216.
- **A contact a CSV import makes has no owner** (found by §0.216's browser
  check, 30 Oct). The contact file has no owner column, and the contacts
  bulk create stamps an owner by name only, so every imported contact is
  unassigned — as before 3b; a deal's blank Sales Rep is the importer's by
  id since Q11. A Sales Rep's list holds unowned contacts, so hers stay in
  her list. **DECIDED by Jeff, 30 Oct: "Imported contacts become the
  owners"** — a new contact an import makes is the importer's, by id, as a
  deal's blank Sales Rep is (Q11). **DONE (§0.217, `a8c1fce`, pushed to dev 30 Oct):** one
  rule for both bulk creates (`_lib.mjs importerOwners`); the import's copy
  holds the stamped name (`heldAsStamped`). The same day:
  "Skip ship and lets keep working" (prod waits) and "Leave test records in
  QA - we may need them again" (the TEST3a and TEST3b rows stay).
- **Twin accounts at the top level read alike in the contact merge's
  Company options** (§0.218's browser check, 30 Oct): each option names its
  account's level or parent ("TEST3c Shared · top level" twice), which
  tells twins apart under different parents but not two top-level twins.
  Recommended: add what else tells them apart (owner, city, the account's
  own id tail). Low.
- **A contact merge moves tasks and activities by value** (§0.218's map):
  its batch updates by predicate, not by the ids it logged, and reads each
  deal's contacts unguarded, so a row linked mid-merge moves unlogged and
  its Undo leaves it; the account merge's other id moves likewise.
  Recommended: write by the snapshotted ids, as 3c's contact move does.
- **A merge's refusal names a record of one name twice — DONE (§0.220,
  committed `b8a9f24`, pushed to dev 1 Nov; Jeff, 1 Nov: "do that")** (§0.219's browser check, 31
  Oct): the chain read "“TEST3d Chain” stands under “TEST3d Mid”, which
  stands under “TEST3d Chain”". Now the merge's two read by their cards'
  tags — “TEST3d Chain” (survivor), “TEST3d Chain” (archive) — any other
  by its level or place; each card shows its level (guide §18b110).
- **Two sub-accounts of one name, one level and one parent read alike in
  a merge's refusal** (§0.220's review): twin sites under the record
  merged away are each named "(site of “X”)" — both named for their move,
  so nothing misleads, but nothing tells them apart. Recommended, if it
  matters: their owner or an ordinal. Low.
- **The merge window's summary names a pair of one name alike** (§0.220's
  browser check, 1 Nov): "Merging moves the 0 opportunities … linked to
  “TEST3d Chain” to “TEST3d Chain” … Then “TEST3d Chain” is archived."
  Recommended: the same namer (`namesApart`, the cards' tags). Low, Jeff's
  call.
- **A move deep under the record merged away while a merge runs**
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
- **UKG's "Shell - Port Allen" twins: the census and the code disagree**
  (§0.219's map): the census of 29 Oct counted no same-name pair in one
  hierarchy in UKG, while eight code comments name its two "Shell - Port
  Allen" (a unit and its site). Not read which is current; a read-only
  SELECT would say (Jeff's go).
- **A new company the contact import makes has no owner** (found building
  §0.217, 30 Oct). The import's new accounts go with no owner, as the
  account import's rows do (accounts.mjs's import rule); §0.217 made only
  the contacts the importer's. Jeff's call: the importer by id for the new
  companies too, or as it is.
- **A lost reason cannot be edited after the save** (Jeff's OxyChem, 9 Oct: the
  note was not stored and there is no way to add it after). The deal window
  shows `lostReason` read-only. §0.193.
- **Records named by an old roster name.** The 5 contacts the UKG org's
  "Jeff Russell (UKG)" owns name their rep "jeffrussell1" (its name before
  7 Oct). Since §0.193 a save keeps their owner; a reassignment by name needs
  the current name. A rename does not cascade to records' name text (§0.192's
  list). §0.193, read 9 Oct.
- **From §0.193's design read, as recorded:** ~~a Manager can rename any member,
  Admins included (only active/inactive is Admin-gated); a users PUT naming an
  id unknown in the org INSERTS a member with the client's id; the self PUT
  inserts before it updates (a just-deleted member's preference save
  re-creates them)~~ (these three DONE in §0.202: a Manager's save reaches
  only a Sales Rep's row, and every save, the member's own too, is
  update-only — a 404 for no member (found unmarked 2 Nov)); after a self-rename the app keeps the old name until a
  reload; ~~Kanban's drag and Reports' deal-contact PUTs and the Tasks
  complete/snooze paths show a refused save nowhere~~ (DONE in §0.245, 11
  Nov, committed `b1b56e7`: each said, kept until closed);
  ~~SalesManagerTab's user
  save writes its cached name back~~ (DONE in §0.205: each save sends only
  its field (found unmarked 2 Nov)); users.mjs does not cut a name to 255; a
  SPIFF claim edit is authorized by name; the deal form's "Reason Lost" select
  writes a field nothing reads, and the reason dialog's eight categories are
  hard-coded, not the org's "Reasons lost".
- **Notes a save refused while the task rail still shows them are dropped
  by a close** (§0.199's sixth re-check; Jeff: "Fix these, then finish" —
  filed). When the completion's notes save is refused while the press's own
  rail is shown, the prompt keeps the notes and says why; Escape or the
  backdrop then closes the rail ("Let it close") and the next open empties
  the prompt — nothing carries the notes. Had the rail closed a moment
  earlier, while the save was out, they would have gone to a notice with
  "Log these notes". Older in kind: before §0.199 a refused notes save lost
  them with nothing said. Recommended: when the rail closes or moves on with
  refused notes in its prompt, push them as a notice of the same shape (the
  generation effect's cleanup, from a ref the refused branch fills).
- **A save from the activity rail closes QuickLog and empties its draft.**
  `handleSaveActivity`'s tail resets QuickLog's form, though QuickLog saves on
  its own. §0.176 (d).
- **Kanban:** check that closed deals leave the board now that closing is
  reachable. As recorded (Sep).
- **The report reader's failures still name only a status.** §0.238 named
  the AI score's cause (Anthropic's type and message in the audit row, the
  words in the deal window); report-prompt.mjs still keeps only the status
  in its row (`error <status>`), its message in the console. Recommended:
  `attemptOutcome`'s detail in its row. Low. (While there, from the item
  §0.238 closed: Anthropic's docs call `x-api-key` legacy, still supported;
  `Authorization: Bearer` is the current header — both calls.)
- **Fixed but for the grey-out in §0.293 (BUILT 23 Nov; tests/own-key.test.mjs RUNS ai-models.mjs's `refused`, `unreachable` and checked answers and the panel's words for each; the refused words read in the pane).** **The Features panel's key check has no test of its states** (§0.238's review): the grey-out of a model the key cannot call, and ai-models.mjs's `refused` and `unreachable` answers, are pinned only by their wiring. Recommended: an itest of each answer, and the panel's words read in the pane. Low.
- **Fixed in §0.240 (10 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide §18b123).** **An AI score's recommendation can come back blank** (§0.238's dev check, 10 Nov): `opp_qa_12`'s real score on dev answered `recommendation: ""`, and the AI Score tab shows "Recommended next action" with nothing under it. The schema requires the field but not its length; the parse and the cut keep what the model wrote, so the blank was the model's — thirteen requests of the same body (the local site key) each answered one. Recommended: read a blank recommendation or headline as unreadable, so it goes to the fallback once (aiCall.js `attemptOutcome`), and leave the heading out when a stored score has none. Low.
- **The deal window clips its right side on a narrow screen** (§0.259's dev check, 17 Nov; seen, not read in code): in the browser pane at 842 px wide the deal window is about 1,100 px (its box clips, the page does not scroll across), so the AI read's Explain this deal and Refresh, at x 1,011-1,083, cannot be reached; pressed at 1,440 px emulated. Which other tabs' controls fall past the edge: not read. Recommended: the window fits the screen (a max width of the viewport less its margins), its contents wrapping. Low; a laptop at 100% is wider.
- **The server's day counts are UTC's, not the member's** (§0.240, Jeff: "App now, file server"): ai-score.mjs's prompt ("Deal age", "days PAST DUE" — a floor from 12:00 UTC), pipeline-alerts.mjs (`daysSince` from UTC noon at the member's alert hour; `todayStr` the UTC day for `daysLapsed` and task overdue) and digest.mjs (`daysOverdue` from UTC midnight) can be a day off for members far from UTC. Recommended: count from the member's day (`dayIn(tz, now)` — task-reminders.mjs's `getTodayInTimezone` lifted into dateLocal.js) with `calendarDays`; ai-score from the day the client sends or the caller's stored timezone. Low. The days the server prints are the same class (the save cleanup design's OUT, 10 Nov; as recorded where no line is given): the quote PDF's date line (`_quotePdf.mjs:401`, the function's clock), the digest's "Week of" (digest.mjs:536), its Monday (digest.mjs:351, `getUTCDay` — a manager's weekly digest goes out while it is Monday in UTC: Sunday evening west of it, Tuesday morning far east) and its week of activities (digest.mjs:460, a stored day compared as UTC midnight), the days opportunities (`createdDayOf`, the import's day, and a move's `serverDay` when the screen sends none), leads, email-inbound, invoices (the issue and paid days, `todayYmd()` on the function's clock — invoices.mjs:168, :225, :228) and `_coaching` stamp, a rule-made task's due day (dispatch-automations.mjs:92 → automationEvents.js `isoDate`), the quota board's fiscal year (users.mjs:1075, `currentFiscalYear` handed no day), and the year in record numbers (dispatch-jobs.mjs:164, invoices.mjs:49, quotes.mjs:99 — the function's clock) — each needs the member's day or time zone. **Since §0.338 each is a line tests/date-local.test.mjs names with its count** (guide §18b169) — a new one fails the guard; the line numbers refreshed 7 Dec ("Found by §0.337's map" (25)). **Since §0.256 the deal score too** (§0.259's dev check, 17 Nov): `_dealScore.mjs` `serverToday` is the UTC day, so a score written after 6 pm Central counts its reasons a day longer than the deal window — meeting prep read "No activity in over 30 days (48 days)" and "In current stage for 57 days" where the window read 47 and 56 (02:49 UTC 18 Nov); a rule's edge (7, 14, 30, 60 days, the close day) can move the score a band. Recommended with the rest: the org's or member's day.
- **Fixed in §0.242 (10 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide §18b125 rule 4 — `dayOf`; Reports' "Customer since" and "First touch" with it; the date guard's three scans).** **A version's date on a Quotes card is its timestamp's UTC day** (found 10 Nov, §0.241's Admin check): src/Tabs/QuotesTab.jsx:2003 prints `(q.updatedAt || q.createdAt || '').slice(5, 10)` — the ISO string's UTC month and day, so a quote saved after 6 pm Central reads tomorrow (on the local server a day ahead all evening: the `timestamp without time zone` read back as local time). src/Tabs/ReportsTab.jsx:5789 ("Customer since") and :5850 ("First touch") slice a timestamp the same way. The class of guide §18b123 (a day a member sees is their own calendar day) for dates, not counts. Recommended: one local-day formatter in src/utils/dateLocal.js and a guard scan for a timestamp sliced to a day. Low.
- **Days compared through `new Date(day)` are not scanned** (§0.242's guard, 10 Nov; read in code): tests/date-local.test.mjs's DAY_AS_UTC takes a stored day handed to `new Date` only where it is printed (toLocale*). Four comparisons read both sides the same way, so they agree today and pass: src/components/FunnelView.jsx:302 (a sort by `stageChangedDate`), src/components/KanbanView.jsx, KanbanCard (the latest activity by `date`), src/Tabs/PipelineTab.jsx:983 (`forecastedCloseDate` against a history entry's `date`), src/Tabs/ReportsTab.jsx:5929 (the timeline's sort by `rawDate`). A day compared that way with an instant or with now would be a day off west of Greenwich. Recommended: `parseLocalDate` when each is next touched. Low.
- **An import's stage entry made in a race is dated the clock read before it** (§0.239's review, 10 Nov; opportunities.mjs `importStagesWith`): a save that moves a deal's stage between an Overwrite's read and its write, on a deal the file leaves at the stage it read, gets a reversal entry dated the deal's earlier clock (the batch backfills that row's `stageChangedDate` from the read), and the move is not in the batch's count, audit row or Slack post. Race-only; before §0.239 the save's own entry was lost instead. Recommended: date an entry the read did not expect with the import's day. Low.
- **Fixed in §0.240 (10 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide §18b123).** **The deal window's day counts read -1 before noon** (§0.238's dev check, 10 Nov): "DEAL AGE -1d · IN STAGE -1d" and "-1 days in Evaluation (Demo)" on a deal moved that morning. The window counts from noon of the stored day (`T12:00:00`) with no floor (OpportunityModal.jsx:286, 1273-1274, 1593); Kanban and the Pipeline list clamp at 0 (KanbanView.jsx:51, PipelineTab.jsx:609). Recommended: count calendar days, never below 0 — one helper for every such count. Low.
- **Fixed in §0.240 (10 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide §18b123).** **A deal with no created date takes the day of its first edit** (§0.238's dev check, 10 Nov): the save sends `createdDate: prevOpp?.createdDate || today` (useOpportunities.js:124), so a deal stored without one is aged from its first edit — QA's "TEST3c Deal" reads 2026-11-10 against `createdAt` 30 Oct, "TEST §0.209 deal" 2026-11-09 against 23 Oct, and one more has none. Which paths store a deal with none: not read. Recommended: fill an empty one from `createdAt`, on the server; a census (SELECT only) before any backfill. Low.

- **The Recommendation report's outcomes never move.** Nothing calls
  `recommendation-log.mjs`'s PUT, the sweep that marks a pending alert
  resolved or ignored (its comment says Home calls it on load; nothing under
  src does), nor its POST. pipeline-alerts writes every row `pending`, so the
  report's resolve rate and "ignored" count stay at zero. Its GET also counts
  task-reminders' `taskReminder` rows (outcome `sent`) in the total, with no
  label. Recommended: the sweep in the nightly alerts job, and the GET
  leaving the reminder rows out as it does the renewal rows. §0.191 (9 Oct).
  Its 'coverage' resolution branch has no writer (Home's Missing stakeholder
  is client-side); its comment is corrected, the branch kept. §0.192.
  **The sweep fixed in §0.259 (17 Nov; guide §18b133):** `judgePending`
  runs each night in score-deals-batch.mjs after the scores, and the PUT runs
  the same pass; a score drop and a next step have rules of their own. Still
  open: the GET's reminder rows (not read in §0.259).
- **A delete's Undo of a record that links a record deleted since is
  refused, and the record stays deleted** (§0.199; a deal's account since
  §0.198). An Undo re-posts the row as the list read it, and a create asks
  every link it names: a contact, task, activity or deal holding a link to a
  record deleted before its own delete — 2 tasks and 2 deals today (the
  census, 13 Oct) — comes back "That account is not in your organization —
  pick one from the list." and is not restored. Contacts deleted together
  whose org charts name each other refuse each other's Undo, one by one (no
  screen writes an org chart today). Recommended: an Undo marks its re-post
  a restore, as an account's does, and the server clears such a link (as a
  backup restore does) instead of refusing the row; a contacts Undo in one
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
  is not followed: documents.mjs follows no merge. `resolveLinks`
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
- **After a backup restore clears an activity's first contact, its
  `contactId` stays empty** (§0.199): the list keeps the rest, and the
  mirror is rebuilt from it only when a save names the contacts. Minor.
- **A task create with no status answers 500** (found by §0.199's
  integration suite; older): `tasks.status` is NOT NULL (default 'Open') and
  the create's sanitize writes `null` when none is sent. Every screen sends
  'Open'; only a hand-made request meets it. Recommended: leave the status
  out of the insert when none is sent, so the column's default stands.
- **Quotes: the server prices from the line's own list price** (the 4b-2
  map, 15 Oct; read in code): every line is priced from the body's
  `listPrice`, type and unit, the approval tier reads only the discount, and
  `products.minPrice` is never enforced — a rep can lower a line's list
  price at 0% discount and never need approval. Whether reps may set a list
  price is Jeff's call; once a line's product is checked (4b-2) the server
  could price from the catalog.
- **Quotes: the server takes two lines of one product** (the editor refuses
  a second; the version compare and the analytics assume one per product).
  No screen makes them; refusing them is quote-shape integrity, not tenancy.
- **Fixed in §0.242 (10 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide §18b125 rule 3 — a 400 naming `dealDiscount` before any write, a held value never asked again; a line's discount likewise, naming `lineItems`).** **Quotes: the deal discount is never range-checked on the server** (§0.241's review, 10 Nov; read in code): quotes.mjs stores `String(data.dealDiscount || 0)` (:349, :498) and works the totals from it, so a request straight to the API can store a deal discount below 0 (a surcharge) or over 100 (a total below 0); no screen sends one. §0.241's job lines carry either as stored (`quoteDiscountJobItems`), so the job and its invoice still match the quote. Recommended: refuse a deal discount outside 0-100 with a 400 naming the field, as the tax rate is. Low.
- **Fixed in §0.242 (10 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide §18b125 rule 1 — a strict update of the keys named, read in the org; 404 for an id it does not hold, nothing written). Corrected 10 Nov: "no screen meets it" was wrong — the Price Book's form never sent `minPrice`, so every edit wiped it (the save cleanup design's critic).** **products.mjs PUT: a body that leaves fields out fails or wipes** (§0.241's review, 10 Nov; read in code; older than §0.241): the upsert's insert half takes the body as sent (products.mjs:88-97), so a PUT without `name` or `listPrice` is a 500 (both NOT NULL), and `minPrice` is written null whenever the body leaves it out (:92) — the `sanitize` full-row wipe CLAUDE.md names, a fourth instance. The Price Book sends the whole form, so no screen meets it. Recommended: merge over the stored row first (`sanitize({ ...existing, ...data })`, the users/leads pattern). Low.
- **A product switched off custom with no list price keeps 0** (§0.242, 10 Nov; read in code): products.mjs `pricesOf` (:60) writes a list price only when the body names one, or 0 while the product stays custom-priced, so a PUT of `{ customPrice: false }` alone leaves the stored 0 and the product reads list-priced at $0. The Price Book always sends the typed price with the switch (`productChanges`; its own check refuses an empty one), so only a request straight to the API meets it. Recommended: refuse a switch off that names no list price, naming `listPrice`. Low.
- **A product set inactive leaves the Price Book after a reload** (the save cleanup design's OUT, 10 Nov; read in code): the app loads products once, with no `includeInactive` (App.jsx:512 `loadProducts()`; useQuotes.js:48), and the products GET answers an inactive one only when asked, to an Admin (products.mjs:80-82) — so after a reload an inactive product is in no list the app draws, and the Price Book cannot set it active again. The quote builder filters `active` itself (QuotesTab.jsx:600); the other product readers are not read. Recommended: the Price Book loads with `includeInactive` for an Admin, and each other reader filters. Low.
- **Percents and amounts the save cleanup batch left unchecked** (the design's OUT, 10 Nov; as recorded): a deal's probability — **fixed in §0.300 (BUILT 25 Nov; guide §18b143)**; left: a SPIFF's percent and a claim's amount; commission tiers (no reader); KPI thresholds; lead conversion benchmarks; a lead score's `?? 50`. Low.
- **A deal's account by name: the report engine trims the name,
  `accountOfDeal` does not** (§0.210's doc check, 23 Oct; read in code,
  and run by a checker on made-up rows): the engine compares a deal's
  account name trimmed and lower-cased (`str`, reportQuery.js:59, used at
  :303, :309, :314), `accountOfDeal` lower-cased only (pickLink.js:285-288). So
  an id-less deal named "resinall, inc. " (a trailing space) counts on
  Resinall in a report and has no account in Reports' Opportunity
  history and its industry chart ("Other") — as before §0.210 (the old
  `acctByName` and `accountOfDeal` were untrimmed too). Recommended:
  `accountOfDeal` trims as the engine does.
- **The Kanban touch drag looks unable to move a card** (the refusal sweep's OUT, §0.245, 11 Nov; re-read by §0.312's map, 30 Nov; not tried on a touch screen): a touch's events go to the card it began on, so the column's `onTouchMove` and `onTouchEnd` only ever see the column it began in — the card's `onTouchEnd` clears the drag and the column's drops on its own stage, which sends nothing (KanbanView.jsx, the card wrapper and the column; since §0.312 the only column-level drop left). React 18 registers `touchmove` passive, so its `preventDefault` does nothing. The board is hidden at 640 px and under (index.css), so this is tablets and touch laptops. Jeff's rule (30 Nov: "A user needs to be able to drag a deal anywhere on the screen and drop it in a new column and have it commit") would want it: a fix reads the finger's x through §0.312's `dropStageAtPoint`, with a native non-passive listener (useDraggable.js's pattern) — **Jeff to choose how a finger tells a drag from a scroll** (a long press, a move threshold, or a handle). Not weighed: a native drag a touch browser may start on a long press (iPadOS Safari, Chrome on a touch laptop) would reach §0.312's document listeners — unverified whether it starts, or whether the card's touchend clears the drag first; try both on a touch screen before deciding. Since §0.245 only a member who may change deals starts one. Medium.
- **A second buyer persona pick while the first is out does nothing and says nothing** (§0.245, 11 Nov — the review's fix; read in code): one persona save at a time per contact (`personaSavingRef`, src/Tabs/ReportsTab.jsx:6397), so a pick made before the first answers sends nothing and the chip stays on the first pick, with no word. Recommended: the kebab's persona items disabled while one is out. Low.
- **A persona that lands after another deal was picked does not update the map** (§0.245, 11 Nov — the review's fix; read in code; not new): the answer returns before the map once another deal is shown (`shownOppIdRef`, ReportsTab.jsx:6415), and picking a deal empties `localPersonaMap` — so a contact on both deals shows the loaded persona until a reload, as before §0.245. With Q7's batch (above). Low.
- **The deal window's catch also catches a throw from its landed branch** (§0.245's build, 11 Nov; read in code; existed before): `handleSave`'s `.catch` (src/hooks/useOpportunities.js:191, :210) takes a throw in what follows a landed save — `addAudit`, the SMS sends — and says it as a failure ("Its answer could not be read.") though the deal saved; before §0.245 it said "…check your connection". Recommended: the landed branch's own try, logging. Low.
- **An `addAudit` throw after a landed task completion is unhandled** (§0.245's build, 11 Nov; read in code; not verified): `handleCompleteTask` (src/hooks/useTasks.js) has no try/catch since §0.245, so a throw from `addAudit` after a landed completion would reject the call — the old catch rolled the row back and answered not ok. No path was found where `addAudit` throws. Recommended: read `addAudit` through; if it can throw, wrap the audit line alone. Low.
- **A report save made while no org is known never settles** (§0.246, 11 Nov — its build; read in code; not verified): since §0.246 Reports' `handleSaveReport` takes `requestOrg()` at the press and returns at `!stillOrg(askedOrg)` after the body read and at the head of its catch (Activity history's `handleSaveAsReport` already did), so a save made while `requestOrg()` is null returns on both paths and its button stays "Saving…". Not reachable from a shown tab as far as read — not verified. Recommended: settle whether a shown tab can press Save with no org before changing it. Low.
- **A landed report save still closes the create flow after the member moved on** (§0.246, 11 Nov — its build; read in code; older): `handleSaveReport`'s success calls `setShowCreateReport(false)` and `setCreateMode('picker')` whatever screen is shown when the answer lands; what that does to each screen the member may have moved to was not traced. §0.246 ties only the refusal to the screen pressed. Low.
- **The shared "✓ Saved" and "Saving…" show beside another screen's Save** (§0.246, 11 Nov — its build and review; read in code): the six report templates, the Duplicate list and the builder share one `saveState`; since §0.246 a refusal is tied to the screen pressed (`refusalHere`), but a success's "✓ Saved" (its 3 s) and a save's "Saving…" are not — another template's button reads them (the "Saving…" older). Recommended: the same place tag on both, if Jeff wants it. Low.
- **Reports' two saves read a landed answer with a bare `res.json()`** (§0.250, 14 Nov — the review's ui lens, refuted as the batch's; read in code; older): `handleSaveReport` (ReportsTab.jsx:2681) and `handleSaveAsReport` (:5746) check `res.ok` and then `await res.json()` with no catch, so a 2xx whose answer cannot be read throws into the catch and says "The report was not saved — Its answer could not be read." ("The history report was not saved — …") though the server wrote the report — and a second Save of a new report mints a new id and writes it twice. §0.250's fallback for an answer naming no row (the viewer's row on a create, `keptInPlace` on a save in place) is reached only by a 2xx that parses. Recommended: `res.json().catch(() => ({}))`, as the tab's `patchReport` and Pin do, so a landed answer that cannot be read is taken as landed (guide §18b125 rule 5). Low.
- **An Admin's "Shared with you" lists other members' reports that are not shared** (§0.250, 14 Nov — the reports builder; read in code; older): the saved-reports GET answers an Admin every report of the org (saved-reports.mjs, the GET's `isAdmin` branch), and the library's "Shared with you" is every report the viewer does not own (`filteredSaved.filter(r=>r.ownerId!==clerkUserId)`, ReportsTab.jsx:4649), under "Reports other members shared with the team" — so an Admin sees each member's private reports there as shared, counted with them. Recommended: for an Admin, "Shared with you" holds the shared ones and a section of its own the rest ("Other members' reports"). Low.
- **Activity history's "Save as report" on the Opportunity tab saves a Contacts report** (§0.250, 14 Nov — the reports mapper and builder; read in code; older): `handleSaveAsReport` (ReportsTab.jsx) sets `source: entityType === 'Account' ? 'Accounts' : 'Contacts'`, and the Opportunity sub-tab calls it with `'Opportunity'` (:6169), so its report reads the Contacts source. Recommended: 'Opportunity' saves the deals' source ('Opportunities'). Low.
- **Fixed in §0.294 (BUILT 24 Nov; guide §18b139).** **A failed load of the record lists and the price book draws an empty list** (§0.248, 12 Nov — Part 10's builder and the review's rule lens; read in code; older): useAccounts', useActivities', useContacts' and useTasks' loads, and useOpportunities' deals load, throw `'HTTP ' + r.status` into a console-only catch — the member sees dbStatusOf's banner on a refusal, and nothing on a request that never left or a 200 that cannot be read, the list left empty; useQuotes' `loadProducts` returns silently on a refusal (`if (!res.ok || !stillOrg(askedOrg)) return;`), so a failed read of the price book draws "No products yet. Click "+ Add product" …" (QuotesTab.jsx) and the builder "No products in the price book yet.", and `loadQuotes`' catch is console-only too. Against the house rule that a read that failed is never "none" (§0.247). Outside Parts 10-11's design; a batch of its own — each load's error said where its list is drawn. Medium.
- **The Sales Manager's commission and SPIFF saves judge a refusal on words rebuilt from a string** (§0.249, 13 Nov — the last pass's verifier (F4); read in code; contrived bodies): `saveExtra` reads `writeSettings`' answer, whose words `refusalOf` (src/utils/storage.js) has already composed — it tests `body?.error` for truthiness and appends ` (ref <requestId>)` without checking that the error is a string — and `saidOf` (SalesManagerTab.jsx) turns them back into a body for `ownRefusal`. So a 4xx whose error is blank or not a string but which carries a `requestId` reads as the server's own refusal and says "Not saved — …" (400 `{ error: '   ', requestId: 'r1' }` the blank and the ref; 422 `{ error: { message: 'x' }, requestId: 'r1' }` "[object Object] (ref r1)"), where the maybe sentence is the rule. settings.mjs's own 4xx carry no `requestId`, so no answer seen has the shape. Recommended: `refusalOf` takes only a non-blank string error, or `writeSettings` hands back the body as well as the words. Low.
- **A quiet activity save's thrown failure answers nothing** (§0.249, 13 Nov — Part 12c's builder; read in code; older): useActivities' `saveActivity` (src/hooks/useActivities.js) answers a refusal `{ ok: false, status, error, field }`, but its edit's and create's catches answer `undefined` after `setActivityModalError(failureWords(err))` — and a quiet save (the task rail's completion notes, `QUIET_RAIL`) drops that setter, so the caller has no words of the failure: TaskRail's `said()` falls back to Q4's "The server could not be reached." whatever threw. Recommended: the catches answer `{ ok: false, status: 0, error: failureWords(err) }`. Low.
- **Left by §0.302** (25 Nov; its map and reviews; read in code; none fixed): (a) another tab or member's copy of the deals keeps the old name until it reloads — a drag onto it is refused in words; another browser's saved views keep it, and this one's where a save went unanswered and the panel was left or the page reloaded before its next Save read the latest, or another save changed the list since (Low); (b) the per-pipeline stages of Settings → Pipelines keep it — read by that page alone (§0.297's question) (Low); (c) a backup's restore, and the Undo of a delete, bring an old name: a restored deal is drawn in a column of its own, an Undo is refused (Low); (d) a deal write that read the list before a rename and lands after it stores the old name; a bulk save or an import fills a row from its read (a window of milliseconds; Low); (e) an automation's "contains" left because a stage that stays shares the name is not said on the page; words typed in an action, the public API's ?stage= and a webhook receiver's own names are theirs (Low); (f) the recommendation log, audit rows and Claude's cached words keep the name of their day (by design).
- **Left by §0.301** (25 Nov; its reviews and browser check; read in code; none fixed): (a) the deals endpoint and a restore store any text as a category — read as Pipeline, the window says so (Low); (b) an omitted deal is still in total and weighted pipeline — Omit takes it out of commit and best case only (older; Low); (c) the public API and an event's payload carry the stored text (Low); (d) with a smart view on, the header's total counts closed deals (older; Low).
- **Left by §0.300** (25 Nov; its reviews; read in code; none fixed): (a) an import's Overwrite that moves a stage and names no probability leaves it where it was (Low); (b) a backup's restore lands one as filed, out of range too; a fraction is refused by the column (Low); (c) the public API and an automation's condition read the stored one — none as null, and as 0 in a "less than" (Low); (d) the List's weighted counts closed deals where a filter or a preset shows them, and the export's column too, the header's not (older) — since §0.300 a won one with none at 100 (it weighed 0) (Low); (e) a close's earlier default, neither its own now nor 100 or 0, reads as the rep's own on a deal reopened (Low); (f) Reports' stage strip says "prob set N%" by the stage's weight now, not what the deal held (older; Low); (g) the window's box cuts a typed fraction and clamps past 100 without a word (older; Low).
- **Left by §0.299** (25 Nov; its map and reviews; read in code; none fixed):
  (a) **fixed in §0.302 (BUILT 25 Nov; guide §18b145; Jeff: "yes")**: a stage's rename, carried through — its deals, their history, saved reports, automations, this browser's saved views, the deal model;
  (b) **fixed in §0.301 (BUILT 25 Nov; guide §18b144; Jeff: "yes")**: the Pipeline tab's commit, lanes and the List's commit go by the stage alone; Home and Reports read a deal's own forecast category first — a deal marked Omit in Contracts is commit on one and not the other (older; Low to Medium);
  (c) **the momentum alert leaves out "Negotiation/Review" and "Contracts" by name** — **fixed in §0.303 (BUILT 26 Nov; guide §18b146)**: by each org's own last two open stages;
  (d) a backup's restore lands deals in the stages its file names, unchecked, and — in an org with no settings row — a stages list as filed; the boards draw them, and a deal moves onto the list by hand (Low; since §0.340 such deals are counted and said in the restore's answer and audit row — `stagesOffWords` — still landed as filed);
  (e) a stage's colour goes by its name on the board, funnel, List, Quotes, Pipelines and the emails' badge — one an org named itself is grey there, and on Quotes and Pipelines three of the app's own are (the badge colours only Proposal, "Negotiation" and the closes); Funnel stages' dots and Reports are by place; OpportunityModal's STAGE_COLORS and App's getStageClass are read by nothing (Low);
  (f) a pipeline's own copy of the stage names is not renamed with them (beside left by §0.297 (b)); (g) a stages save rescores no deal: each keeps its score until its next save or activity, Train now or the night's pass; and a list that names no open stage is read by the score as it is stored (Low);
  (h) a deal moved into a stage in the moment a save drops it lands off the list (as a pipeline's, left by §0.297 (i); Low, by design); (i) a saved view naming a stage gone shows no deals, though its filter now names it (Low).
- **Left by §0.297** (24 Nov; its map and reviews; read in code; none fixed):
  ~~(a) **a question for Jeff**: Home and Reports count one pipeline's deals — the one last picked under Pipeline → Filter — against a rep's whole quota, and name it nowhere; Sales Manager, the quota board and the digest count every pipeline; a saved report emailed differs from the one on screen. An org of one pipeline sees nothing (Medium for real UKG, which has three);~~ — **DONE in §0.328 (BUILT 3 Dec; guide §18b160)** (Jeff, 3 Dec: "Every pipeline"): Home, Reports and Quick log count every pipeline the caller may see (`visibleAllPipelines`); the Pipeline board alone follows the one picked; an emailed report's other differences are "Left by §0.328" (f);
  (b) **a question for Jeff**: a pipeline's own stages and the Assignment rules are read by nothing (the page says so now; the rules card shows only where some were saved) — take them out, or build them (Low);
  (c) no screen renames a pipeline, or moves its deals to another at once (Low);
  ~~(d) quick log offers the deals of the pipeline on screen alone (Low);~~ — **DONE in §0.328 (BUILT 3 Dec; guide §18b160 rule 4)**: every pipeline's open deals, each naming its pipeline where the org has more than one;
  (e) the public API and the webhooks hand out the pipeline id stored, and the public API filters by it — a deal drawn in the default one is not answered for its id (Low);
  (f) a backup's restore lands deals and a pipelines list unchecked — its deals count in the default one where the org lacks theirs; the `pipelines` table it carries is read by nothing else (Low; since §0.340 such deals are counted and said in the restore's answer and audit row — `pipelinesOffWords` — still landed as filed);
  (g) Settings' card counts the stored stages, and its check "Default pipeline set" asks only that there is a pipeline; Funnel stages' "Used in" is fixed text (taken out in §0.299) (Low);
  (h) a create an earlier press made is not said to be in another pipeline (Low);
  (i) a pipeline's save and a deal made in it at the same moment: the deal then counts in the default one (Low, by design).
- **Left by §0.296** (24 Nov; its map and reviews; read in code; (a) and (b) fixed in §0.297, BUILT 24 Nov):
  (a) **a new deal ignores the Pipeline picked in its window** (older; useOpportunities' create and its Lost path send `activePipeline.id` over the form's `pipelineId`): the deal is made in the pipeline on screen (Medium);
  (b) the server takes any `pipelineId` on a deal (opportunities.mjs), a pipeline of no org's too (Low; beside (a));
  (c) **a question for Jeff**: a member whose address is on another login's row has no row here (`users?me` answers `user: null`, by design since §0.173) — they use the app as a Sales Rep of nobody, and what they make has no owner; a page that says so, as the turned-off one does, would stop them (Low; none known);
  (d) after a switch to an org where they may not, an Admin on Settings or a Manager on Sales Manager stays on a blank page (no redirect for the two), and 6, 7 or a quote's link opens a blank page where Leads or Quotes are off (Low);
  (e) the two navs are drawn from the defaults until the settings and the role land; the phone's has no Technician branch at all; a Technician in an org with Dispatch off has a blank page (Low);
  (f) a Dispatcher's or a Technician's Home is drawn for one moment before Dispatch, and a Dispatcher following a link to Tasks or Pipeline can land on Dispatch (Low);
  (g) the profile panel opened before the profile lands shows a Sales Rep's badge and default notification choices (its saves are refused), and a profile read again by Try again writes over what is typed in it (Low);
  (h) the avatar's click fills the profile form without the email signature — a stored one reads blank (AppHeader; older; Low);
  (i) the deals' load writes a quarter worked out with the fiscal start in state into the app's copy of a deal with none — read by nothing today (useOpportunities; Low);
  (j) another member signing in to the same org in the same page, with no moment of no org between, keeps the last one's reads (not seen to happen; Low).
- **Left by §0.295** (24 Nov; its reviews; read in code; none fixed):
  (a) the roster cache behind names (`_lib.mjs` orgRoster, 30 s a warm function) does not know a member whose row another function just made: what they make naming themselves in that moment can be stored with no owner, an import refused (Low; older);
  (b) a row another tab, or an Admin's sync, made between the lists and users?me is a join for two minutes by the row's last write — one written longer before is not (Low);
  (c) a PUT's refusal for a pair moved since says the claim's status changed; its pair did (Low; no screen moves a pair);
  (d) **a question for Jeff**: a rejected claim still holds its deal's SPIFF, as the claim window always showed — a rep files again only once a Manager deletes it (Low).
- **Left by §0.294** (24 Nov; its map and reviews; read in code; (a), (b) and (c) fixed in §0.295, (d) in §0.296, BUILT 24 Nov):
  (a) **the team roster is not one of the tracked lists** (useSettings' users read answers a refusal or a throw in silence): with it unread, deleting a team or a territory clears no member, renaming a territory leaves them on the old name (a territory is held by name), the team import and Invite meet no member (an invitation sent again), Export members writes an empty file, a new lead goes to nobody (Medium);
  (b) **SPIFF claims load in silence** (App.jsx, `r.ok ? json : null`): unread, a deal already claimed is offered again and the server has no check per deal, SPIFF and rep — a second pending claim (Medium);
  (c) **an invited member's first sign-in reads short lists that count as read**: the lists are asked beside users?me, before it links their row, and nothing reads them again (Medium);
  (d) settings defaults and the profile before they land (a new deal on the default pipeline and funnel, an import's blank owner by the Clerk name) (Medium);
  (e) Complete and Snooze send the whole task row: over a list whose reload failed (the banner says it) a merge's Undo can be sent back (Low);
  (f) ten of the eleven GETs do not hand on verifyAuth's `deactivated` code — the banner reads it as a sign-in, until users?me shows the No access page (Low);
  (g) Home's pinned reports' own read (saved-reports) answers none on a refusal (Low);
  (h) a load that never settles leaves "Loading…" with no Try again (no case read; refuted 0-2) (Low);
  (i) the server has no duplicate-name check on an account or a contact import — two members importing at once, by design until asked (Low).
- **Fixed in §0.294 (BUILT 24 Nov; guide §18b139).** **The outage banner is cleared by the next load that lands** (§0.249, 14 Nov — found in the browser check as Jeff; older — the loaders as at HEAD): each record load sets the banner from its own answer (`setDbOffline(dbStatusOf(r))` in useAccounts, useContacts, useOpportunities, useTasks, useActivities and useDocuments, useQuotes, and App.jsx's `checkOk`), so a load that lands after a failed one sets it back to none — with all six record loads answered 500 in the page on an org switch, "The server returned an error loading your data — changes may not be saving. Refresh the page to try again." stood for one frame and was gone, the failed lists drawn empty beneath nothing. Recommended: the banner holds while any load's latest answer failed (the failed loads kept by name, each cleared by its own next ok), reset on an org switch. Medium.
- **Four writes move a deal's learned inputs without scoring it again** (§0.256, 17 Nov; read in code): a merge (an activity's contact ids, a deal's account), a quote's accept (`arr`, quotes.mjs `syncToOpportunity`), an automation's field update (dispatch-automations.mjs) and an Admin's clear of every activity (activities.mjs `clear=true`) leave the kept score until the nightly pass. Today only the clear changes a rules input; the others matter once an org's model has a share. Recommended: rescore after each, as opportunities.mjs does (guide §18b130 rule 2). Low.

### 4.3 Settings

- **A member stored with the role's word in the name — open question** (§0.260's check, 17 Nov; SELECT only): Jeff's Admin member of Accelerep QA is `users.name` "Jeff RussellAdmin" (no first or last name in the profile); two QA quotes carry it as their maker (`q_qa_11`, 1 Oct; Q-2026-013, 10 Nov), and a coaching note's author line read it on Home. How it was written — a rename typed so, a sync, a save that joined a badge's text — not read. QA data; nothing changed. Recommended: read users.mjs's and users-sync.mjs's name writes before deciding. Low. **Read 18 Nov (the §0.262-§0.264 dev check, `Clerk.user` in the page):** Clerk's own profile for that sign-in, on the dev instance, has first name "Jeff" and last name "RussellAdmin" — the word is in Clerk, not added by the app; whether the app's copy came by the sync or the first sign-in is still to read.
- **API keys' examples call the CRM endpoint with a key it does not take** (§0.252's map, 16 Nov; read in code): ApiKeysDetail.jsx's snippets send an `spt_live_` key to /.netlify/functions/opportunities, which takes only a member's sign-in (auth.mjs); only public-api.mjs reads keys. Low.
- **Company profile's own live preview names the org differently from
  its quotes** (§0.234's browser check, 9 Nov; read in code,
  CompanyProfileDetail.jsx:136-147): with no display name it shows "Your
  Company" where a quote prints the org's Clerk name, and it writes the
  city line "Austin, TX, 78701" where a quote writes "Austin, TX 78701"
  (`orgIdentityOf`). Its sample still shows the quote header, which no
  quote prints yet (§3.5). Recommended: draw the preview through
  `orgIdentityOf` with the org's Clerk name, the header marked "not yet
  printed" — a small batch, or with §3.5.
- **TeamModal clears the team of every member its list does not hold by
  app id — DONE in §0.222 (committed `9ce4dc6`, pushed to dev 2 Nov; SHIPPED 4 Nov, the forty-fourth ship)**: the
  window reads a list's entries by app or Clerk id (Jeff's J1) and its save
  sends a member only a join, a leave or the team's new territory
  (`teamSaveMembers`); UKG's count (2 Nov, STEP-C.md §9): a save of its team
  now sends no member a write. Until step C shipped (4 Nov, the
  forty-fourth ship), UKG's team was not to be saved on the Teams page
  (prod ran the old code); a tab opened before the ship runs it until
  reloaded. Repairing UKG's stored ids is
  still a write to real data — Jeff's call.
- **A stale tab's whole teams list renames the holders back — DONE in §0.225 (step B-2; committed `438d974`, pushed to dev 4 Nov, SHIPPED 4 Nov, the forty-fourth ship)**: each of the screens named below,
  and TeamModal, sends its list with the token it read; a stale one is
  refused, nothing written, no one renamed, and the tab shows the latest
  (browser check, 2 Nov: a rename in one tab, the other's save refused,
  the holder keeping the new name). A tab loaded before B-2 sends no
  token and is accepted unchecked (Q6) until it reloads; prod ran the
  old code until the forty-fourth ship, 4 Nov (the J-B14 item below).
  Was (§0.222's
  review, 2 Nov): a teams save that names a team as the stored list does
  not renames every holder (§0.222's rule), so a tab loaded before a rename
  that saves the whole list — the Invite page and the CSV import
  (`teamsWithMembers`), the profile page's move (UsersDetail.jsx
  `teamsWithMemberOn`), the Teams page's Assign popover and team Delete —
  puts the old name back on the list AND on its members; the audit line
  says how many. Before §0.222 only the list went back (the members kept
  the new name, split from it). Step B's tokens close it — they must cover
  the rename batch and `removeWithLists`' write. Medium.
- **A member moved by app id keeps a Clerk entry on the old team** (§0.222's
  review; N13): the profile page's move and the Assign popover move by app
  id, so a member a list held only by Clerk id (UKG's) stays listed there
  and the Teams page draws them on the old team too (count, org chart);
  no write follows since §0.222's join guard. Fix with the moves taking
  the member off by either id. Since §0.225 Assign moves by app id too
  (`teamsWithMemberOn`, JB2-8: on the team picked, off every other list
  holding them by app id) — a Clerk entry still stays. Low.
- **The Clerk sync still fills a blank territory from Clerk's user metadata**
  (J2's other half, filed 2 Nov): one value for every org a person is in.
  Low.
- **Settings keyed by a team's NAME are not renamed with it** (N5, filed 2
  Nov): `assignmentRules[].team` (PipelinesDetail.jsx) keeps the old name
  after a rename (`pipelines[].teams` is drawn no more since §0.297). Low.
- **The restore does not pair a restored member's team name with its id**
  (N4, filed 2 Nov): §0.205 keeps the name as filed. Low.
- **The Admin clear leaves on the lists a member created between its read
  and its delete** (§0.222, filed): no screen calls the clear. Low.
- **No screen can put an invited member on a team's list** (§0.224's map,
  J-B6): TeamModal picks only active members, the Assign popover only
  members with no team. An invitation's team is set on its row, and the
  list names them only once they join and are added. Medium.
- **A stale tab that already lists a member sends nothing** (§0.224's map,
  P19): the Invite page, the member import and the profile page's move
  decide "already listed" from the tab's own copy, so when the stored list
  no longer holds the member nothing is sent and no token can catch it.
  Low.
- **An invite whose team was deleted elsewhere while it was out says
  nothing** (§0.225's critics, JB2-13): the Invite page's and the
  import's addition (`addToSettingsList` over `teamsWithMembers`) finds
  no team of that id on the latest list, so it adds nothing and answers
  "already"; no words. The member's row still names the team. Needs the
  addition to report a missing team, and words. Low.
- **A take-latest keeps the roster's team names as the tab loaded them**
  (§0.225, JB2-6): `takeLatestSettings` reads settings only — the roster
  is the /users endpoint's — so after a rename in another tab, this
  tab's member rows keep the old team name until a reload. Low.
- **The Territories CSV import merges by lower-cased name and rewrites
  Parent and Rule** (§0.225, JB2-10; TerritoriesDetail.jsx handleImportCSV,
  read 2 Nov): two territories whose names differ only by case become
  one; legacy plain-string entries (no `name`) all key as "" and collapse
  to one; a file with no Parent or Rule column sets both empty on every
  territory it names. Low.
- **Assign says "Team updated, but … was not" when no team write went
  out** (§0.225, kept as planned): when the team picked already lists
  the member and no other does, no settings save is sent, yet a failed
  member save reads "Team updated". Low.
- **TeamModal's "Sales Reps (N selected)" counts Sales Reps only**
  (§0.225's browser check, 2 Nov): Assign offers every active member
  with no team but an Admin (TeamsDetail.jsx `unassigned`), so it can put
  a Manager on a team's `repIds`, which the window neither draws nor
  counts; its save sends the stored list unchanged (`repIds` kept
  whole), so nothing is dropped. Low.
- **Pain points library crashes on the seeded default — DONE in §0.227 (committed `0ed001e`, pushed to dev 4 Nov, SHIPPED 4 Nov, the forty-fourth ship; guide §18b115)**: every reader of the library
  goes through `src/utils/painPoints.js`, the loose names one "Pain
  Points" category; the browser check opened it on Accelerep QA's
  seven names. Was (§0.226's plan,
  confirmed in the code 3 Nov; not yet seen in the browser): the
  default `painPoints` is seven strings (`settingsDefaults.js:36`); the
  GET answers it while the org has stored none, and every settings
  save stores it under the row (`_settingsRevs.mjs` `seedsUnder`). But
  `PainPointsDetail.jsx` reads `{ cat, items }` groups: `g.items.length`
  (:143) throws on the first render, and the Settings tab is replaced by
  its error card. Accelerep QA's card reads "7 pain points", the seed's
  count. The deal window copes (`OpportunityModal.jsx` :1905). Older
  than §0.226. Medium.
- **An edit made while a settings panel's own save is out is marked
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
- **The leave guard still says "not been saved" after a save that was
  out when it opened** (§0.226's browser check, 3 Nov): Save, then
  Back at once, opens the guard while the panel is dirty. When that
  save lands, or is refused as stale, the panel turns clean and the
  guard's Save goes, but the dialog keeps "Save them, or discard and
  continue" and a red Discard — on a refusal it never says the change
  was refused. Nothing closes or re-words the guard when the panel
  turns clean (`AdminView.jsx`, `App.jsx`), and `panelStale` sets no
  `guardFailed`. The landed case is older than §0.226. Low.
- **A key the server derives on a save moves without the screen
  knowing** (§0.226's plan, 2 Nov): the AI blob's scrub and the legacy
  API-key migration (`settings.mjs` :504-505, `writtenKeys`) mint a
  token for a key the save did not send, but the 200 answers only the
  keys sent (:566). Since §0.226 Features names its tokens, so its next
  save of `aiSettings`, or of a typed or cleared key, is refused once
  as stale and shows the latest. Only an org whose stored AI blob still
  holds a legacy key field, and once. Low.
- **Train now's "rules changed" answer leaves the panel on the old
  rules** (§0.226's plan, 2 Nov): when the rules are saved while the
  model trains, `scoreOrg` answers `reason: 'config-changed'` with the
  rules as they now stand and no token, and `LeadScoringDetail.jsx`
  takes `leadScoring` only on `data.ok`. The panel keeps the rules and
  token it opened with while the leads are re-scored on the new rules;
  a rules save from it is refused once and drawn again on the latest,
  the change lost. Its words already say "Train again." Low.
- **A reload of the same org replaces a panel's copy under it**
  (§0.226's plan, 2 Nov; unverified): `App.jsx`'s load re-runs on
  `[clerkUser, organization]` by identity. If Clerk hands new objects
  for the same user or org mid-session, the app's copy is replaced
  whole; a panel's save still names the tokens it opened with, so no
  update is lost, but Lead scoring re-seeds on `settings.leadScoring`
  and silently drops an unsaved draft. Whether Clerk does this is not
  known. Low.
- **The "Import preset" buttons on Crews and Skills & certifications
  do nothing** (§0.226's review, 3 Nov): the buttons in
  `DispatchCrewsDetail.jsx` and `DispatchSkillsDetail.jsx` have no
  `onClick` and no preset data exists, yet they look like the working
  "+ New crew". Older than §0.226. Wire them to a preset list or remove
  them. Low.
- **More controls that do nothing** (Escape in the tabs' inventory and its
  critique, 4 Nov; each re-read): ~~Webhooks' row menu "Send test event"
  (`onClick={() => {}}`, WebhooksDetail.jsx:12)~~ — removed in §0.347; Dispatch skills' license
  "Rename" only closes its menu (DispatchSkillsDetail.jsx:221); and
  outside Settings, Leads' "See all" (a pointer, no handler,
  LeadsTab.jsx:516), Quotes' "☰ View bundles" (no onClick,
  QuotesTab.jsx:1129) and the Sub-accounts drawer's "Show all"
  (AccountsTab.jsx:291). Wire or remove each. Low.
- **Fixed in §0.293 (BUILT 23 Nov): the switch is gone, the key's presence decides, an unreadable key stops and is said on the panel.** **The BYOK switch decides nothing** (§0.238's map, 9 Nov; read in
  `_aiKey.mjs`:19-24): a stored org key is used whenever it decrypts,
  whatever "BYOK (bring your own key)" says; with the switch off the key
  box is hidden, so an Admin cannot see or remove a stored key without
  turning it on. A key that fails to decrypt silently becomes the site
  key. Guide §18b64.1's class. Recommended: the switch off means the site
  key (or the switch goes, the key's presence deciding), and a key that
  will not decrypt is said on the panel. Low.
- **Two deletes with no confirm** (the Settings reader, 4 Nov; re-read):
  a webhook endpoint's "Delete endpoint" (WebhooksDetail.jsx:14 →
  :297 → `handleDelete` :181) sends the DELETE at once; an automation's
  "Delete" (AutomationsDetail.jsx:542 → :373) takes the row off the list
  and then sends it. Every other delete in Settings asks first (App's
  confirm). Recommended: App's confirm, as the rest do.
- **`window.alert` for a refused save, as a class** (4 Nov; re-read):
  ~~Export's two dialogs (ExportDetail.jsx:275, :285)~~ (DONE in §0.245,
  11 Nov, committed `b1b56e7`: said inside the open window), Territories'
  CSV import (TerritoriesDetail.jsx:228, :233, :252, :254, :255), Reports'
  PDF export and owner email (ReportsTab.jsx:452, :6073), a blocked policy
  (security/shared.jsx:85). The house shows words on the screen.
- **Half-typed add and rename forms are invisible to both leave guards**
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
- **Property types wraps its save in a `useCallback` that never holds**
  (§0.226's review, 3 Nov): its dependencies list `landed` and
  `panelStale`, which `usePanelRevs` builds anew every render. Nothing
  is wrong — every `once` wrapper shares the hook's `flight` ref — but
  the other panels write a plain `once(…)`; dropping the `useCallback`
  would match them. Low.
- **An empty pain points library falls back to three different lists**
  (§0.227's review, 3 Nov): when the library holds no names (a stored
  `[]`, or only entries the rule leaves out), the Settings panel shows
  its own 21 names in 6 categories (`DEFAULT_PAIN_POINTS`), the deal
  window offers 5 other names, the card shows nothing, and none is the
  app default's 7. The panel cannot store `[]` itself; whether any org
  holds one was not read. One fallback in `painPoints.js` would settle
  it — which list is Jeff's call. Low.
- **Pain points library's "Most-used pain points" card is made up**
  (§0.227's browser check, 3 Nov): it says "Across all open
  opportunities this quarter" over five fixed names and numbers (38,
  31, 27, 24, 19 — `MOST_USED_PAIN_POINTS` in `PainPointsDetail.jsx`),
  the same for every org, none of them from its deals. Count the deals'
  pain points, or drop the card, as §0.86 did for the mocked-up panels (tests/honest-panels.test.mjs). Low.
- **A refused Rename stage loses the name typed** (§0.228's review, 3
  Nov): `handleRenameStage` clears the field before it sends, so a
  refusal — still saving, or by the server — loses what was typed.
  §0.228's round 3 kept it open on a refusal, but the field is matched
  by stage name alone and followed the user to another pipeline's stage
  of that name, whose next blur renamed it; reverted. Fix with the field
  tied to the pipeline it began in. Low.
- **The Sales Manager's leave guard can say a landed save was not
  saved** (§0.228's review, 3 Nov): the guard's `saveAdminDrafts` holds
  the drafts of the render in which its Save was pressed; if a card's own save lands
  while the guard is still saving an earlier card, the guard sends that
  card's old draft again with its old token, is refused as stale, and
  says "That change was not saved…" over a change that landed. Nothing is
  lost or written twice. Read the drafts through a ref, or skip a card
  whose flight settled. Low.
- **Connected apps' one `busy` slot can refuse a user's own second save**
  (§0.229's review, 3 Nov): every card shares `busy`, so one card's
  action re-enables another card's button while its save is still out;
  a second Disconnect (say) then goes with the same tokens and is
  refused as stale against the first — the panel drawn again with "These
  settings changed…" over the user's own change. Nothing is lost. One
  slot per card. Low.
- **Connected apps' web form: a failed read-back leaves the token ahead
  of the value** (§0.229's review, 3 Nov): `saveWebForm` merges the
  answered tokens (`landed`) before it reads the latest; if that read
  fails, the copy holds the new token with the old value, so the card
  can show the form on after Turn off, and a New link from it is
  accepted and turns the form back on. The note "Saved — the new link
  could not be read…" is also wrong after Turn off. Older in kind (the
  old code showed the same stale card with no token check). Mirror the
  sent values before `landed`, and word the note for any save. Low.
- **Connected apps' calendar Disconnect reads again after an org
  switch** (§0.229's review, 3 Nov; older): `disconnectCalendar`'s
  re-read goes out for the new org into an unmounted panel — a wasted
  request, nothing shown. Low.
- **Connected apps drawn again on a stale refusal reads its cards again**
  (§0.229's review, 3 Nov): the J-B5 remount runs the panel's calendar,
  email-logging and job-status reads again and clears the calendar's
  return note. Nothing is wrong, three requests are spent. Low.
- **Connected apps' "Saved — the new link could not be read" note is
  drawn as a refusal** (§0.229's review, 3 Nov): the card's note takes the
  danger colour by default, though the save landed. Low.
- **Two older harness entries' mutants write a setter B-3c removed**
  (§0.229's review, 3 Nov): the Slack Save and request entries (§0.98,
  §0.170) mutate to `setError(…)`, which no longer exists; their text pins
  still catch them, but the mutants describe code that can no longer be.
  Re-point them to the card's own note (Jeff's call). Low.
- ~~**Until §0.224 ships, prod's old writers put tokens back** (§0.224 —
  J-B14): dev and prod share one database; prod's settings PUT, its
  nightly lead scoring (where `JOBS_ENABLED` is on) and its integration
  requests still write a whole `extra` from a read, `revs` included, so a
  key's token can go back to an older value — a stale tab passes once, or
  a fresh one is refused once. Ship B soon after dev; read which site has
  `JOBS_ENABLED` before the ship. Medium until shipped.~~ — DONE 4 Nov,
  the forty-fourth ship. Read before the
  ship (4 Nov, `site_job_heartbeats`, SELECT only): prod alone runs the
  jobs, and its old nightly lead scoring last ran 06:00:57 UTC 4 Nov,
  after the dev push — whether it put a token back was not checked.
- **A stored revision token that is no text refuses every save of its key**
  (§0.224's review): `revsOf` reads only text tokens while the write's
  compare reads the stored value as text. No writer stores one. Low.
- **The J-B3 seed relies on Postgres evaluating `and` in order** (§0.224's
  review): `jsonb_typeof(col) = 'array' and jsonb_array_length(col) > 0`
  inside a `case when`; a nested `case` would not. The integration suite
  proves it today. Low.
- **A DELETE of an id that is not in this org answers 200 and writes an
  audit row** (N8, filed 2 Nov): it removes no one and writes no list
  since §0.222. Low.
- **The Settings card "N teams" counts the team names members hold, not
  the teams** (§0.222's browser check, 2 Nov; settingsCards.js:80-82):
  Accelerep QA's five teams read "3 teams" (two hold no member). Low.
- **UKG's team and territory lists name members by Clerk id or by no one**
  (the census, 1 Nov): its team's 4 `repIds` are Clerk-shaped (2 are its
  members' Clerk ids, 2 no one's); its territories' 4 `repIds` name no
  member. Dangling, not a leak. Kept under Q3 ("keep held strays"). A fix
  is a write to real data — Jeff's call.
- **A stale tab's teams save is refused after a member is removed elsewhere — DONE in §0.225 (step B-2; committed `438d974`, pushed to dev 4 Nov, SHIPPED 4 Nov, the forty-fourth ship)**: since
  §0.224 the stale token is refused (409) before the link check, and
  since §0.225 the screens read the latest and say so, the profile's
  Save changes making its move on it; the removing tab takes its lists'
  tokens with them (settingsAfterRemoval). Proven by settings-revs.itest
  (a removal then a stale save: 409, not 404), not in the pane (no member
  is deleted there). A tab loaded before B-2, and prod, as above. Was
  (§0.221's review; since §0.222 a delete and the clear too —
  the same tab applies the server's lists and is not refused): a revoke or
  a delete in
  one tab takes the member off the stored list; another tab's next teams
  save re-sends them and is 404 "That member is not in your organization…"
  — words that name the Admin's pick — and the profile page's "Save changes
  tries the list again" fails the same way until a reload. Safer than the
  old put-back; step B (the 409 and the latest list) closes it.
- **A buyer persona still in use can be deleted — the settings PUT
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
  (useMerge.js:49-55) or an import's owner overwrite (ModalLayer.jsx:521),
  and Reports keeps its assignment in its own map (`localPersonaMap`,
  ReportsTab.jsx:6343), never in the app's list — so a persona given
  since the list loaded, by another member or by the Admin from Reports,
  is not counted, by name or by id. And a rename keeps the persona's id,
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
- **The API docs page and the API keys panel describe an API no key can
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
- **Territories' ACCOUNTS column reads a stored 0 that nothing counts**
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
  about merges. Recommended: count at render the org's live accounts
  whose `assignedTerritory` is the territory's name, through `unarchived`
  (pickLink.js:50 — the file imports `useApp`, :3, so a new list read
  there must be a shape THE GUARD names), and stop storing `accounts`;
  or drop both columns until they are counted. A count by name meets the
  rename's gap: Edit territory (:37-40) carries a new name onto users
  only, so accounts keep the old one.
- **Industries' "Delete industry" says "Removes tag from all accounts";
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
- **The settings search ignores the org's Dispatch switch.** AdminView's
  search filters every workspace item, skipping the `dispatchEnabled` rule
  the tabs apply, so Dispatch settings are found by search in an org with
  Dispatch off. Read 9 Oct (§0.194's review).
- **Sixteen settings keys no screen sets by name** (an unverified scan; read
  each before saying anything of it). §0.188 (b), 7 Oct.
- **Fixed in §0.256 and §0.299 (BUILT 25 Nov; guide §18b142).** **Funnel stages keeps its own default stages,** in another shape.
  §0.170 (b). Read again 3 Nov (§0.226's plan): it is worse than a
  default — the stored stages and the app default are `{ name, weight }`
  and every reader reads `weight` (the deal window's stage default, Won
  and Lost, Reopen, the hint; Reports' deal journey), but
  `FunnelStagesDetail.jsx` edits `prob`, `type` and `color`. So its
  "Default prob." saves a key nothing reads; a stage from "+ Add stage"
  has no `weight`, giving a deal moved to it no default probability; and
  with no stored `type` the curve draws nothing and every row reads "All
  pipelines". Older than §0.226. Medium.
- **A workspace created by integration requests keeps `[]` vertical
  markets,** which reads like a list an Admin cleared. §0.170 (c).
- ~~**Connected Apps keeps its own copy.** Reports' delivery dialog reads Slack
  as unconfigured until a reload. §0.170 (d).~~ — DONE in §0.229 (committed `5af8c64`, pushed to dev 4 Nov, SHIPPED 4 Nov, the forty-fourth ship): the panel reads the settings prop and sets the copy
  once a save lands; Reports sees a Slack save at once.
- ~~**Pipelines, Company calendar and the quote brand editor** set the app's
  copy first and put back a whole snapshot on failure. §0.170 (e).~~ — the
  snapshot and the brand DONE in §0.228 (committed `724e98c`, pushed to dev
  4 Nov, SHIPPED 4 Nov, the forty-fourth ship): Edit brand is no longer optimistic, and Pipelines and the
  calendar roll back only the keys they sent, never a token. Still open by
  design: Pipelines and the calendar set the copy before the save lands
  (one save at a time, JB3-8), which guide §18b63 rule 3 otherwise forbids.
- **A panel's own Save leaves a refused save's throw unhandled.**
  §0.170 (f). Since §0.226 not on the twenty-six panels it converted:
  `once` hangs `p.then(clear, clear)` on the save it returns, which
  handles the refusal (the browser check, 3 Nov: three refused
  own-button saves, no "Uncaught" line — the pane records them). Still
  open for the screens B-3b and B-3c convert, unverified.
- **The SPIFF claims filter keeps its view state in the settings object.**
  §0.170 (g).
- **The Settings cards before settings load** read "0 personas" / "No data"
  for a second. They want a loading state. §0.148.
- **The QA seed's full-row guard would refuse a new org.** §0.171.
- **Thirteen panels not on `putSettings`.** §9, as recorded.
- **Add-vs-commit across settings panels.** Since §0.170 the leave guard asks
  before unsaved edits are lost. Whether Add should save at once is still
  open. As recorded.
- **KPIThresholdsDetail's "Color palette" card** prints hex text labels
  beside the token swatches. §0.130, as recorded.
- **The legacy LeadConvBenchmarks panel** could retire if Reports does not
  use it. As recorded.
- ~~**The nightly lead-model batch's whole-blob settings write** could lose a
  concurrent Admin save. §0.123, as recorded.~~ — DONE in §0.224 (committed
  `a03b958`; pushed to dev 4 Nov, SHIPPED 4 Nov, the forty-fourth ship): the model is written as the rules alone, guarded on them as
  read; refused when they changed while it trained (J-B9).
- **The Company calendar page's "Connected holiday sources" card does
  nothing.**
  - Its Connect and Disconnect labels have no handler.
  - Its "Google Calendar · holidays@accelerep.com" row reads
    `settings.googleCalendarConnected`, which nothing sets.
  - Read 10 Oct.
- **The Settings → Users profile page PUTs a member's whole cached row —
  DONE (§0.211; guide §18b102)** (recorded 11 Oct with SalesManagerTab's
  forecast save; the 4b-2c re-map, 16 Oct). It re-sent the member's own
  title, phone, email, signature, preferences and timezone, a Manager's
  forecast calls and the Teams page's team, territory and vertical as the
  page had loaded them, and derived the team by name on every save. Since
  §0.211 a save sends the fields the page edits that changed
  (`memberChanges`, memberSave.js) — a Full name with First and Last
  cleared, a team by its id with its name — and the server keeps the rest
  (Jeff, 26 Oct: "Your change wins"). The server's own read-to-write
  window stays (§4.6, the Pin race).
- **The Settings → Users profile page after a save — DONE (§0.211):** the
  page holds the member as stored, so the band, the crumb and "Save
  changes" follow a save; the Users list takes the stored row; an Admin's
  own rename reaches the header at once (`setMyProfile`) and the profile
  panel when next opened.
- **The Settings → Users profile page has no leave guard** (the profile
  batch's P16; read in code): AdminView hands UsersDetail no save slot (AdminView.jsx:439), so
  the crumb's Users and every other way out drop unsaved edits without a
  word (guide §18b63 rule 4). Jeff, 26 Oct: "File it".
- **Found by the profile batch** (26 Oct, its map and design —
  docs/design/profile-batch/DESIGN.md §1; read in code, not run):
  - The page shows the member as the roster held them at sign-in: only
    Sync (since §0.295 Try again and a first sign-in too) reads the roster again (P21; useSettings.js loadRoster loads it once; Sync, UsersDetail.jsx:1529). Jeff's
    "Your change wins" (Q1) left a fresh read on open undone.
  - Phone shows Mobile when Phone is empty, so clearing Phone shows Mobile
    again (P22; UsersDetail.jsx:1263).
  - The Email box says "Managed via Clerk — contact admin to change.",
    while the member can change it in their own profile panel (P23;
    UsersDetail.jsx:1255; AppHeader.jsx:641's Save Profile sends `email`).
  - "Audit log — Last 5 changes" reads `settings.auditLog`, which nothing
    sets, and "Last login" reads `user.lastLoginAt`, which no function
    writes (P24; UsersDetail.jsx:1367, :1357).
  - ~~TeamModal's save drops deactivated and invited members from the
    roster on screen (P26), and its territory- or vertical-only edit
    reaches no member's row (P27)~~ — DONE in §0.222 (committed `9ce4dc6`
    2 Nov): the screen keeps every member, renaming holders by id
    (`rosterAfterTeamSave`), and a changed territory or vertical goes to
    the team's listed members (`teamSaveMembers`, N2).
  - A team change on the profile page moves no territory or vertical; the
    Teams page's Assign does (P30; TeamsDetail.jsx:439; as before §0.211).
  - The Invite page sends `manager` with each invitation, and the invite
    path stores none (P39; UsersDetail.jsx:177; users.mjs's invite names no `manager`).
  - The profile panel's signature box reads empty after the avatar opens
    the panel: the click refills the panel's form with six keys and no
    `emailSignature` (P40; AppHeader.jsx:552, :628, :641). Save Profile then sends
    `emailSignature: undefined`, which JSON drops, so the stored one is
    kept — but it shows as none.
  - A Manager or Admin moved to a team on the profile page lands on its
    member list (`repIds`), as before §0.211; the Teams page lists only
    non-managers there and counts one who is also the team's manager
    twice (P41, D16; TeamsDetail.jsx:29-32, :354-358).
- **The backup page after §0.205** (its reviews, 16 Oct; read in code):
  - The snapshot list reads an import as "Automated" (it tells only
    'manual' apart) and a partial one as "Failed" (it knows only 'ready'
    and 'running'); a restore that wrote nothing does not reload the page
    on Close, so its own snapshot row is not listed until a reload; and a
    manual backup's record count leaves out settings and pipelines, which
    a restore's count includes. Older. The import, the partial and the
    count answered in §0.340: an import row reads Import, a partial one
    Partial, and a snapshot counts every row its file holds, settings and
    pipelines too.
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
- **Settings' "View accounts" (a segment's, an industry's) is not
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
- **Buyer Personas' Delete reads "1 contact still use this"** (§0.210's
  browser check, 23 Oct; read in code): the line under a disabled
  Delete is `${count} contact${count !== 1 ? 's' : ''} still use this`
  (BuyerPersonasDetail.jsx:254) — the noun takes its plural, the verb
  never. Recommended: "1 contact still uses this", with §4.8's
  "Opportunitys" and "Activitys" in one pass over the app's counted
  words.
- **A settings row whose id is not its org cannot be saved** (§0.242's itest seed, 10 Nov; open question): the settings PUT writes its row as `id: orgId` with the conflict target the id (settings.mjs:504, :526); a row stored under another id meets the org's unique key instead, which the PUT reads as a lost first insert (`lostFirstInsert`, :83-85, :545) and, after its retries, answers 409 "stale" (:550-555). Seen only with a test seed; whether any row in the app database has an id other than its org: not checked (a SELECT, on Jeff's go). Low.
- **Export's schedule Delete deletes with no confirm** (the refusal sweep's OUT, §0.245, 11 Nov; read in code): Settings → Data → Export's Delete (src/Tabs/settings/data/ExportDetail.jsx:395 → `handleDeleteSched`, :162) sends the DELETE at once; since §0.245 a refusal puts the row back and says why. Beside "Two deletes with no confirm" above, and Vehicles and equipment's (§4.4); whether a confirm is a house rule for every delete: not checked. Recommended: App's confirm, as most Settings deletes do. Low.
- **holidays.mjs calls `raw.filter` without an array check** (the refusal sweep's OUT, §0.245, 11 Nov; from the design's map, not re-read): netlify/functions/holidays.mjs:51 — an answer from the holiday source that is not a list would throw there. Recommended: a list check before the filter, said as the Sync's failure (the sweep's Part 5). Low. Still so after §0.246 (11 Nov): Part 5 changed the Sync's screen only — no server change; whatever the server answers is now said on the Sync's red line in the house words, kept until its Close.
- **The Workspace Health tile shows the green all-clear while its reads are still out** (§0.247, 12 Nov — the second review's tile lens, refuted as the batch's defect: as at HEAD, and by design "unread" means a read that failed; read in code): until AdminView's seven count reads settle, `liveCounts` is `{}`, so Needs attention says "All checks passing ✓" and the tile shows every settings check it can judge as passing (e.g. "3 of 3 checks passing", 100%, where every settings check passes) — for seconds on a large org (clerk-mfa-status asks Clerk once per member); whether it can last the whole visit was argued and not shown (the skeptic: a function past its limit answers 5xx, which reads as unread, and no input reaches a throw in `liveCountsOf`). Recommended: a "still reading" state while no `unread` list exists (src/utils/settingsCards.js `allClearOf`, `unreadChecksOf`), never the green all-clear. Low.
- **Export's schedule window re-enables a paused schedule and resets a failing one** (§0.247, 12 Nov — found with the Pause class; read in code; Jeff decides): the window's save always sends `enabled: true, status: 'ok'` (src/Tabs/settings/data/ExportDetail.jsx:33), so an Edit of a paused schedule turns it back on and an Edit of a failing one marks it ok. Recommended: send only what the window edits (§18b125 rule 1), the flag left to Pause / Enable — or Jeff decides an Edit should resume. Low.
- **Export's Mark complete still sends the whole request and puts back the press's copy** (§0.247, 12 Nov — found with the Pause class; read in code; no reachable harm found): `handleDsrStatus` PUTs `{ ...dsr, status }` and, refused, puts back `dsr` (ExportDetail.jsx:273-286); nothing else edits a request, the link goes once completed, and export-dsr.mjs merges over the stored row. Recommended: `{ id, status }` and only the status put back, as the schedule toggle since §0.247. Low.
- **The integrations' menu rows have no disabled state** (§0.247, 12 Nov; read in code; looks only): `MenuRow` (src/Tabs/settings/integrations/shared.jsx:74), used by two panels (API keys, Webhooks), draws no busy or disabled look, so Webhooks' menu Pause / Resume and Delete look pressable while that endpoint's request is out — the handlers send nothing (`busyHooks`). Recommended: a `disabled` prop with the house busy look and title. Low.
- **Webhooks' Delete dims one row at a time** (§0.247, 12 Nov; read in code; looks only): one `deleting` id (WebhooksDetail.jsx:171, :319) — a second endpoint's Delete pressed while the first is out un-dims on the first's answer though its own request is still out. Recommended: dim by `busyIds`. Low.
- **Job templates' Save is offered while the equipment list is unread** (§0.247, 12 Nov — review fix 10's optional half, not done): a press says "Not saved — the equipment list couldn't be read, so these templates can't be saved. Reload the page to try again." and sends nothing. Recommended: the primary button disabled, with a title, while the list is unread. Low.
- **A landed corporate calendar Disconnect whose reload fails keeps its row** (§0.247, 12 Nov — the review, refuted as the batch's: older; read in code): `disconnectCorporateCalendar` (CompanyCalendarDetail.jsx) reloads the list instead of dropping the row; when that reload fails, the row still reads "Corporate · connected" with a live Disconnect (a second press: "Connection not found"), the "could not be read" words beside it since §0.247. Recommended: drop the row by id when the DELETE lands, before the reload. Low.
- **A Backups download with no org known saves and says nothing** (§0.247, 12 Nov — review fix 2's verifier; open question): `stillOrg(null)` is false, so if `requestOrg()` answered none on Settings → Data the table's Download would now save nothing and say nothing (it saved before); the restore window and Run backup already behaved so. Whether a session with no org reaches the screen was not checked. Low.
- **The calendar Connect says the wrong reason offline, on a member's 403 and over the server's own 400 and 503 words** (§0.249, 13 Nov — Part 12c's builder and the round-1 fixer and verifier; read in code; the server not changed): `startCalendarConnect` (src/utils/calendarConnect.js) maps every failure but a 403 to `server_error` — so a Connect that never reached the server, or a 200 that cannot be read, says the server could not store the connection — and every 403 to `not_admin`, the sentence that only an Admin can connect a company calendar, including a user-scope 403 from `verifyAuth` (a deactivated member, or no membership; calendar-oauth-start.mjs:70) — only :82 (`scope === 'org'`) means it; the server's own words for its 400s and 503s ("provider must be google, outlook, or yahoo", the scope's, "Yahoo Calendar does not support org-level connections", "… OAuth is not configured …", no signing key — :79-88) are dropped for `server_error`'s. A fix needs new reasons allowlisted in `CALENDAR_RETURN_REASONS` (src/utils/calendarReturn.js), which `calendarReturnUrl` otherwise rewrites to `server_error` — a file shared with calendar-oauth-start.mjs, calendar-oauth-callback.mjs and _oauthState.mjs, so a function-bundle batch with test:int. Recommended: an unreached reason ("The server could not be reached."), a member-scope refusal reason, the 403 read as `not_admin` only for `scope === 'org'`, and the server's words carried for its 400 and 503. Low.
- **A calendar connect's return words show on any surface for their provider, and Settings' cleanups take the value at mount** (§0.249, 13 Nov — the last pass's verifier (F3), pre-existing, disclosed by its fixer; read in code; not traced further): CalendarCard (Connected apps) draws a connect-return for its provider whichever surface the Connect was pressed on, and the Settings panels' unmount cleanups capture `calConnectResult` as it was at their mount. Since §0.249 the value is handed out only for the org it was set in (`calendarHere`). Low.
- **The Audit log's destination banner and two of Users' error banners have no ✕** (§0.249, 13 Nov — Part 12a's builder; read in code; looks only): `destError` (AuditDetail.jsx), `actionError` (UsersDetail.jsx, above the Invitations card) and `userActionError` (UsersDetail.jsx, the member list) are plain banners kept until the next press replaces them, never on a timer — the refusal sweep's errors are kept until closed. Recommended: a ✕ on each. Low.
- **A lead row's Save and Delete say a refusal on the one-slot undo toast** (§0.249, 13 Nov — the round-1 fixer of the Leads group; read in code; older): `saveLead` and `deleteLead` (src/Tabs/LeadsTab.jsx) say `Lead not saved — <words>` / `Lead not deleted — <words>` through `setUndoToast({ error })` — kept until its ✕, but replaced by the next toast, so a later undo or refusal takes the words away unread. The house rule since §0.245 is a press notice kept until its ✕ (`pressNoticeOf`), as the same tab's claim requests now do (`sayClaim`). Both are `dbWrite` paths, outside Part 12's claim-requests scope. Recommended: both say their refusal through `pressNoticeOf`. Low.
- **A pending member with no email is counted on the Users list but never listed on Pending invites** (§0.249, 14 Nov — found in the browser check as Jeff; older — memberStatus.js unchanged by the batch): the Users list counts every row `memberStatus` reads Invited ("Pending · 1", "1 pending invite"), but the Pending invites page lists through `invitationEntries` (src/Tabs/settings/people/memberStatus.js), which skips a row with no email — Accelerep QA's TEST Profile Rep, an invited test row with no email, is counted pending on the list while the page says "0 invited in the roster · Clerk's list not read" and "No invited member in the roster." Recommended: list an invited row with no email by its name (no Revoke or Resend — a Clerk invitation is by email), or say on the page how many it cannot list. Low.
- **The lead model's accuracy is measured on the leads it trained on, and a decided lead's features as of today** (17 Nov — batch 2's design read; read in code): `trainLeadModel` scores the rows it fitted (score-lead.mjs:192-197) and `scoreOrg` measures a decided lead's recency with `now` (score-leads-batch.mjs:132), so a lead decided a year ago is measured as if today. The panel says "training accuracy" (LeadScoringDetail.jsx:250), so it does not mislead, but the figure flatters the model. Recommended: held-out accuracy and features as of the decision, from batch 2A's pieces once built. Low.
- **Fixed in §0.299 (BUILT 25 Nov; guide §18b142).** **Funnel stages' other controls do nothing** (§0.256, 17 Nov; read in code — the batch fixed the weight, Q7): the "Probability display" card's Stage default / Rep-adjustable boxes are static ("● ACTIVE" fixed on the first, nothing saved or read); "Used in" is fixed text ("All pipelines" / "New business"), the State chip always "Active", the ⋯ has no handler, and the card's "Disabling a stage removes it from any pipeline that references it" describes no control (FunnelStagesDetail.jsx). Recommended: take out what does nothing, or build it (guide §18b64.1). Low.

### 4.4 Dispatch

- **A dispatch customer can stand for an account under the name of one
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
- ~~**Dispatch's escape options for a stale value are enabled where guide
  §18b24.3 says disabled, and the customer type's does not draw** (the
  cleanup batch's design, 18 Oct: DESIGN.md:111, P40's last flag, and
  :1219, completeness F8d; re-read 23 Oct; read in code, not run). The
  customer form draws a stored plan or technician its list no longer holds
  as itself — "Deleted plan (…)" (DispatchTab.jsx:2743-2745), "Unknown
  technician (…)" (:2816) — each a live `<option>`. Guide §18b24.3 says
  "Render an unmatched value as itself, disabled." (:3007); guide §16's
  own example (:802) has no `disabled`, though §18b101 rule 4 (:4358)
  cites both for "a select shows it disabled". The role selects
  (UsersDetail.jsx:41, UserModal.jsx:164) and, since §0.209, the same
  form's Linked CRM account (`heldLink`, DispatchTab.jsx:2714) draw theirs
  disabled. Each is drawn only while the draft holds the stale value, so
  it leaves the list once another is picked, and an untouched Save sends
  the stored value either way (`...draft`, :3063; react-dom 18.3.1's
  `updateOptions` matches the value before it looks at `disabled`): the
  difference is how the open list draws it. The customer type's "Unlisted
  type (…)" (:2732-2734) is another case: `propertyTypesFor` (:2000-2009)
  lists every type still on a customer, the form's own among them, as
  `unlisted: true`, so the `.some(...)` at :2732 finds it and the option
  is not drawn, while `.filter(t => !t.unlisted)` (:2735) leaves it out of
  the options — React then shows the first type listed (guide §16's bug;
  both from 32ef196, 11 Aug; state 0PB.14, :9345, says the select emits
  the option). Its untouched Save still sends the stored type; as read,
  the option draws only if the customer list changes under an open form.
  The same shape, enabled, outside the design's list: the technician
  form's "Unknown login" (DispatchTab.jsx:3622 — pinned word for word by
  tests/dispatch-links.test.mjs:267 and quoted by a harness entry,
  scripts/mutate-import.mjs:11670-11672), a crew's default vehicle
  (DispatchCrewsDetail.jsx:232-234) and a service plan's visit template
  (DispatchServicePlansDetail.jsx:150) — and since §0.223 a plan's stale
  covered job type, drawn as "Deleted job type (<id>)", on, a click taking
  it off; both read the app's settings copy, so a type or template another
  Admin added since this tab loaded reads as "Deleted" too (§0.223's
  review; the wording to be decided with the rule). Recommended: make the customer
  type's test read only the types its select lists (`!t.unlisted`), so its
  value is drawn as itself; then Jeff picks the rule — disabled is the one
  the role selects and §0.209 follow: `disabled` on all six, §16's example
  made to match, and that pin and harness entry updated, in one batch.~~ — **DONE in §0.320 (BUILT 2 Dec; guide §18b153)** (Jeff, 2 Dec: "Grey them out"): every held option drawn as itself, disabled — the six named here, and the class swept: the job template's Required vehicle (its value read lower-cased, as its test and the fleet's options), the Price Book's product type, the Approval tiers' former approver (drawn only in the select that holds them) and the Automations' Assign-to by name; the customer type's test asks only the types its select lists, so it draws; §16's example made to match; the login's pin and harness entry repointed; THE GUARD tests/held-options.test.mjs. The "Deleted" wording: filed below, (b).
- **Left by §0.320** (2 Dec; its two reviews; read in code): (a) **selects with no escape option at all** show a stored value their options lack as the first option or "None" (guide §16's first bug; the guard sees only drawn escape options). ~~Where the misread is WRITTEN: New Job's Min License (no blank and no held option — Create sends the form's 'Journeyman' while showing the org's first level, and cannot make a job with no minimum); time off's Reason (a new block with no types sends 'pto' under "No types defined"); task completion's Type (shows 'Call' for a 'Follow-up' task and logs 'Follow-up', unseen); a territory owner not on the roster (an untouched Save rewrites the owner's label and status to 'Unassigned').~~ — **DONE in §0.321 (BUILT 2 Dec; guide §18b153 rules 6-7)** (Jeff, 2 Dec: "None"): each drawn as itself, disabled — New Job begins with no minimum and "— None —" is a pick; time off with none is refused in words; the completion's held type drawn; a territory's held owner drawn and kept by an untouched Save, the owner read by one rule (app id or Clerk id) on the page, in the select and in the press; and two more the review found WRITTEN: the task form's Type (QuickLogFab's 'Follow-up') and the activity rail's Type (a lead's 'Schedule'). Display only (an untouched Save keeps the value): ~~the licence-level selects (technician, job editor, job template's Minimum license — its own readiness row shows the real level)~~ (drawn since §0.325, guide §18b157 rule 5), the technician's Assigned vehicle and the vehicle's Assigned technician (a deleted one reads None; a failed technicians read shows every vehicle "— Unassigned —", §0.294's rule), the job editor's Category and Type, ~~time off's Reason for a removed type, the task and activity Type selects~~ (drawn since §0.321, the review's two with them — but a typeless stored activity still shows 'Call': "Left by §0.321" (d)), the Price Book's Unit, the team window's Manager, Territory and Vertical, ~~the Approval tiers' role mode~~ (drawn since §0.327, guide §18b159 rule 1 — with the written three the §0.327 map found: Automations' conditions, Approval tiers' approvers, the job types composer's category; "Left by §0.327" (d) holds the rest). Recommended: a batch per screen group, each drawing its held value disabled (§18b153), the written ones first; and the guard widened to compare a select's value with its options. (b) **the words**: a plan's "Deleted template" / "Deleted job type" read the tab's settings copy while the plans are read fresh, so an entry another Admin added since this tab loaded reads "Deleted" (and, narrowly, the customer form's "Deleted plan" / "Unknown technician") — the words to be decided with Jeff (e.g. "Not in this list"). (c) an inactive service plan or technician a customer holds is drawn "(inactive)" as a live choice among the active ones (it leaves the list once another is picked) — grey it too, or keep it: Jeff's call. (d) the job template's Required vehicle says "Not in fleet (x)" and its readiness row "0 in fleet" while the fleet read is still out (no read flag, as crews' `vehiclesRead`). (e) Automations' Assign-to: a rule holding a deactivated member's id falls to their name — a same-named active member is shown as the assignee while the run hands the task to the record's owner; with none, the held entry says "by name — not in the roster" though the rule holds an id. ~~(f) the Approval tiers' role mode draws no escape option for a stored role off APPROVER_ROLES (in (a)'s list; named for the panel this batch touched).~~ — **DONE in §0.327 (BUILT 3 Dec; guide §18b159 rules 1, 4)** (Jeff, 3 Dec: "Ask before saving"): a held role drawn greyed, "VP (not a role that approves)"; an approver the save would clear refused naming the tier, at the panel's Save and the settings PUT — never cleared.
- **Left by §0.321** (2 Dec; its two reviews; read in code): ~~(a) **the server takes any time-off type** (dispatch-schedule-blocks.mjs): a POST naming none stores `data.blockType ?? 'pto'` — a type no org's list has (the defaults are `bt_pto`…; the column's own default is 'pto', db/schema.ts) — and a PUT stores any type it names, '' too; none is checked against the org's `dispatchBlockTypes`. ScheduleView is the only sender and refuses none since §0.321, so no screen reaches it. Recommended: a 400 naming `blockType` for none or a type named anew that the org lacks (a held one never asked again), as stages and pipelines are refused (Low).~~ — **DONE in §0.322 (BUILT 2 Dec; guide §18b154)**: a create names a type of its org (none a 400, one it lacks a 404, nothing written); an edit asks only a type named anew — a held one stands.
  ~~(b) **a restore clears a territory's owner id alone**: `settingsLinksCleared` (linkIds.js) clears a stray `ownerId` to '' and keeps `owner`, `ownerInit` and `status`, where a member's removal (`membersOffLists`) clears all four — the page then shows the old name, Active, while Assign owner shows "— Unassigned —" (a Save there writes Unassigned, which is what the row holds). Recommended: clear the four together (Low; Admin restore only).~~ — **DONE in §0.326 (BUILT 3 Dec; guide §18b158 rule 4)** (Jeff, 3 Dec: "Dispatch + territory now"): the four cleared together, one rule (`clearedWith`, linkIds.js) for the restore's clean-up and a member's removal.
  ~~(c) **a time-off type an Admin adds may never be usable**: Settings makes its id `'bt_' + crypto.randomUUID()` — 39 characters — and `dispatch_schedule_blocks.block_type` is `varchar(30)` in db/schema.ts, so time off on such a type would be refused by the database (a 500, the dialog's "not saved" words). Read in code (a skeptic of §0.321's first review); the live column's width NOT read. Recommended: read the column on the shared database first (read only); then shorter ids, or an additive widening of the column — dev and prod share it (Medium if the column is 30).~~ — **DONE in §0.322 (BUILT 2 Dec; guide §18b154)**: the column read, 30; a new type's id is 'bt_' and 12 hex digits; a long id named anew refused at the settings save, and a block naming one (a restored list) refused in words, never a 500.
  (d) **a typeless stored activity shows as 'Call'**: ActivityRail's Type is `value={formData.type || 'Call'}`, so an activity stored with no type (activities.mjs keeps `d.type || null`) reads 'Call' (or the first type) while a Save keeps it typeless — display only; no screen today opens one without a type. Recommended: none drawn as "— No type —" (Low).
  ~~(e) **crew scoring reads licence levels by the app's own names**: `LICENSE_ORDER` (DispatchTab.jsx) ranks Apprentice, Journeyman, Master and Lead only, and the readiness check reads `LICENSE_ORDER[tech.license] ?? -1` against `LICENSE_ORDER[job.minLicense] ?? 0` — in an org whose licence list names other levels, every technician with a level reads "License too low" for any job with a minimum. Read in code while building §0.321 (not in its scope); the org's own order is its `dispatchLicenses` list. Recommended: rank by the org's list (Medium where an org renames its levels).~~ — **DONE in §0.323 (BUILT 2 Dec; guide §18b155)** (Jeff, 2 Dec: "Block, name it"): ranked by the org's list at every scorer; a level off it blocks, naming it; the default list read by one rule.
  (f) the held option's words added by §0.321 — "(not in your licence list)", "(not in your task types)", "— not in the roster", "Unknown member" — join (b) of "Left by §0.320", the words to be decided with Jeff.
- **Left by §0.322** (2 Dec; its two reviews; read in code): (a) **the time-off types' shape is not checked**: `dispatchBlockTypes` is not in SETTINGS_LISTS (linkIds.js) — tests/settings-links.test.mjs S12 holds it for '4b-4' with the other lists rows name by built-in ids — so a settings body (no screen sends one) may store two entries of one id, an entry with no id, or a value that is no list; a block of the repeated id then shows the first entry's name, and a list that is no list refuses every new time off of that org. Recommended: with 4b-4, `listShapeRefused` over it (Low; an Admin's own crafted body).
  (b) **the Work Schedules grid names a removed type by its bare id**: a block whose type left the org's list is drawn `{bt?.name || b.blockType}` (DispatchTab.jsx, the week grid) — `bt_26c631a4723d` in §0.322's browser check — where DispatchTab.jsx's other readers of a block's type say 'Time off' when it is not on the list. Display only; the edit dialog draws "Unlisted type (…)" (§0.321). Recommended: 'Time off', or the dialog's words, with the other words of Left by §0.320 (b) (Low).
- **Left by §0.323** (2 Dec; its review; read in code): ~~(a) **a licence level renamed in Settings leaves its holders on the old name**: Settings → Dispatch → Skills renames a level in place, while a technician's `licenseLevel`, a job's `minLicense` and a job template's `minLicense` each hold the name — so after a rename each blocks in the crew builder, naming the old name (§0.323), the technician's and the job editor's selects show "— Not set —" and "— None —" over it (display only, Left by §0.320 (a)), and a template applying it skips it. None today (all six orgs hold the default four levels). Recommended: a rename carries its holders in its own batch, as a stage's does (an entry's `was`, §0.302) (Medium for an org that renames).~~ — **DONE in §0.324 (BUILT 2 Dec; guide §18b156)** (Jeff, 2 Dec: "Refuse, name holders"): a rename carries the technicians, jobs (every status) and job templates in the save's own batch; a level dropped while a technician, an open job or a job template holds it is refused, naming them; the list is one of names that fit (Left by §0.324, below).
  ~~(b) **a new job template's minimum names a level by hand**: DispatchJobTemplatesDetail.jsx's Add gives `minLicense: licenses[0]||'Apprentice'` — with an empty licence list, a level the list lacks, under a select with no options. Recommended: none (''), with the template select's held value in Left by §0.320 (a) (Low).~~ — **DONE in §0.325 (BUILT 3 Dec; guide §18b157 rule 5)** (Jeff, 3 Dec: "All three"): a new template starts on none, "— None —" a pick, its held level drawn disabled; a Duplicate copies a minimum the list holds, else none.
- **Left by §0.324** (2 Dec; its two reviews; read in code): ~~(a) **a technician's form writes an old licence level back**: Dispatch → Technicians copies the row into its draft once, when a technician is picked (DispatchTab.jsx `TechniciansView`), and its Save sends the whole draft; dispatch-technicians.mjs's PUT writes any `licenseLevel` it names and asks no level of the list — so a form opened before a rename (§0.324) and saved after, for any edit, writes the old name back, unsaid, and the technician then blocks in the crew builder naming it (§0.323). The create and the PUT take a level the list lacks from any body, and the jobs endpoint a `minLicense` likewise. Recommended: a level a technician's or a job's write names anew is one of the org's (a held one never asked again), as a link (§18b92) — the form's old name then refused in words (Medium for an org that renames).~~ — **DONE in §0.325 (BUILT 3 Dec; guide §18b157)** (Jeff, 3 Dec: "Send changes + refuse"): the technician form sends its changes (an unproven edit's fields again); a level a technician's, job's or job template's write names anew is one of the org's, a held one never asked again — else a 400 naming the field.
  (b) **a drop's holders are read, then the list written**: settings.mjs counts the technicians, open jobs and job templates holding a dropped level before its batch, which asks only the list's token — a technician or job given the level between the two keeps a level the list no longer has (a stage's drop, §0.299, the same). Recommended: none apart from (a), which closes all but that instant (Low). Since §0.325 a job template's is held (a templates save and a drop at once, `readAlso`); a technician's or job's stays, Left by §0.325 (a).
  (c) **a closed job reads as another level after a rename onto its level's name**: a save dropping 'Master' (held by no technician, open job or template) while renaming 'Journeyman' to 'Master' leaves the completed and cancelled jobs that held the old 'Master' reading the new — history only; nothing ranks a closed job. Recommended: none (Low).
  (d) **the Skills panel's Techs and "Jobs requiring" columns are a dash**: DispatchSkillsDetail.jsx draws '—' in both for every level, never counted (seen in §0.323's browser check). Recommended: count them from the app's technicians and open jobs, or take the columns out (Low).
- **Left by §0.325** (3 Dec; its two reviews; read in code): (a) **a row's write between a licence save's read and its write keeps the level it named**: the technicians' and jobs' writes ask the level against the list as the Dispatch gate read it and hold no token of the list, and a licence save counts a drop's holders and builds a rename's batch from the rows as read — a technician or job given a level in that instant keeps a name the list may no longer have (dropped) or holds the old name (renamed); the crew builder then blocks it, naming the level (§0.323). The settings side — a templates save and a drop at once — is held since §0.325 (`readAlso`). Recommended: none apart; an instant, and seen at once by the block that names it (Low).
  ~~(b) **a backup restore lands licence levels unasked**: an Admin's restore writes technicians', jobs' and job templates' levels as the file holds them, never asked against the list it lands (backup.mjs) — a level off the list blocks in the crew builder, naming it. Recommended: the restore asks each level against the list it lands, as its links are cleaned (§0.221), a level off it stored as none and counted (Low).~~ — **DONE in §0.326 (BUILT 3 Dec; guide §18b158)** (Jeff, 3 Dec: "Keep it, say it" — kept as filed, not stored as none): the technicians, open jobs and job templates the restore lands on a level the list lacks are counted, the levels named, in its answer and audit row; a failed read said.
- **Left by §0.326** (3 Dec; its review; read in code): (a) **a restore's clean-up clears a list's Clerk id that names a member**: `settingsLinksCleared` (linkIds.js) keeps a one id only where it is one of the org's `users.id` (`idsReadApart('member')`, _links.mjs — §18b111 rule 1), so a restored settings row whose territory owner or rep, or team's manager or rep, is held by a live member's Clerk id (stored before members had app ids, as UKG's team was) loses it, counted as a link cleared — where §0.222's J1 (`teamMembership.js` holdsMember / namesMember) reads such an id as the member. Older than §0.326 (§0.221's rule); since §0.326 a territory's owner so cleared reads Unassigned whole. Recommended: none apart — a restore of a settings row the org lacks, of lists stored before app ids; a fix would read the Clerk ids of the org's members too, as a removal does (Low).
- **Left by §0.327** (3 Dec; its review and its map; read in code): (a) **an unknown trigger is accepted**: automations.mjs stores any `triggerEvent` a create or an edit names (`isAutomationTrigger` is read only by the engine), so a rule on a trigger the engine never fires is saved; since §0.327 its conditions are refused (no trigger of that name carries a field), a rule with none is not. Recommended: a 400 naming `triggerEvent` for one off `TRIGGER_VALUES`, a held one never asked again (Low; no screen sends one).
  (b) **a categories save can drop a category a job type holds**: the settings PUT asks a type's category only when the save names types; a save naming `dispatchTrades` alone (no screen sends one — the panel sends both, nulling a removed category's types) leaves a type on a category the list no longer has. Recommended: refuse a drop a type holds, naming it, as a licence level's (§18b156) (Low).
  (c) **a server-only mode switch drops the other mode's approvers by design**: a settings save naming `approvalRouting` alone stores the tiers cleaned for the new mode — a tier's person dropped by a switch to roles, its role by a switch to people — which the panel answers with its own choice step (`needsChoice`, person mode only). Older than §0.327 (§0.157); a switch to roles with no role chosen opens the band. Recommended: refuse a switch that leaves a tier needing approval with no approver, as the panel's choice step does (Low; no screen sends one).
  (d) **the display-only selects remain**: some thirty selects still draw a held value as their first option or "None" — an untouched Save keeps it (OPEN_ITEMS "Left by §0.320" (a)'s list less the panels done here: the technician's Assigned vehicle and the vehicle's technician, the job editor's Category and Type, the Price Book's Unit, the team window's Manager, Territory and Vertical, and the others the §0.327 map found — the report builder's period, New Job's Linked Opportunity, the deal window's Reason Won/Lost). Recommended: a batch per screen group, the held value drawn disabled (§18b153) (Low).
  (e) **`CSelect` has no held rule**: the house custom select draws a value its options lack as its placeholder. Recommended: the held option as a disabled row, with (d) (Low).
  (f) **the held words**: §0.327's are the family Jeff chose ("X (not in your …)", "X (not a … )"); the older ones — "— no longer an approver", "— not in the roster", "Unknown member", "Unlisted type (…)", "Deleted template" — move over in a later batch, with "Left by §0.320" (b) and "Left by §0.321" (f) (Low).
- **Found by §0.337's map** (7 Dec; five finders, a completeness critic, two skeptics a finding — 39 findings, every one upheld by both; read in code and in pure runs, not in a browser or Excel; each part's state section records the findings it builds, with their evidence): the map read "Left by §0.332" (b), (c), (d), (i), (j) as classes. Jeff's answers and the five parts: §1 item 7.4.
  (1) **The lead import names a refused row by its place among the kept rows, not by its row in the file** (components/modals/LeadImportModal.jsx:104; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (2) **The lead import skips duplicate emails without naming a row, and its Skipped (dupes) tile also counts rows missing a name** (components/modals/LeadImportModal.jsx:107; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (3) **The account, contact, deal and member imports number their skipped and refused conflicts by place in the list, not by row in the file** (components/modals/CsvImportModal.jsx:979; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (4) **Settings > Territories import drops rows without a name and fails whole on one long name, naming no row either way** (Tabs/settings/people/TerritoriesDetail.jsx:300; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (5) **Settings > Pain points import drops rows without a word and can take a real first row for a header** (Tabs/settings/salesProcess/PainPointsDetail.jsx:109; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (6) **Rows that did not save on the server are counted, never named by row** (utils/importReceipt.js:101; Low; upheld 2/2) — read as intended — no change.
  (7) **parseCsv's row matches Excel's for blank lines, the header and quoted line breaks; three edges were not tried in Excel** (utils/csvCells.js:128; Info; upheld 2/2) — read as intended — no change.
  (8) **Settings → Users → Export says the export is logged and its file expires; neither is true** (Tabs/settings/people/UsersDetail.jsx:514; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (9) **A backup's Download and 'Restore from backup' hand over today's data, not the snapshot's** (backup.mjs:186; Medium; upheld 2/2) — 4d — **DONE in §0.340**.
  (10) **The backup page promises automation, retention, a region, encryption and notices that nothing provides; its download writes no audit row** (Tabs/settings/data/BackupDetail.jsx:335; Low; upheld 2/2) — 4d — **DONE in §0.340**.
  (11) **Settings → Data → Export: a 'Run ad-hoc export' that runs nothing, and schedules promised a manual trigger and deliveries that do not exist** (Tabs/settings/data/ExportDetail.jsx:427; Low; upheld 2/2) — 4e — **DONE in §0.342**.
  (12) **The export page shows who ran an export as a Clerk id** (Tabs/settings/data/ExportDetail.jsx:538; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (13) **Users export: 'Status filter' filters by role** (Tabs/settings/people/UsersDetail.jsx:420; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (14) **Users export's 800 ms timer saves the old org's roster after an org switch** (Tabs/settings/people/UsersDetail.jsx:440; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (15) **Settings → Users → Export: Phone and Title are on the row the screen already has; Joined and Last active are not** (Tabs/settings/people/UsersDetail.jsx:424; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (16) **Contacts → Export: the 'Role' column is always empty because contacts have no role key** (Tabs/ContactsTab.jsx:801; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (17) **Accounts → Export: Last Contact and Warmth leave out every activity and task logged on the account itself** (Tabs/AccountsTab.jsx:55; Medium; upheld 2/2) — 4c — **DONE in §0.339**.
  (18) **Settings → Users → Export: the 'Status filter' actually filters by role, and the export includes rows the list hides** (Tabs/settings/people/UsersDetail.jsx:420; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (19) **The Users export's MFA column can read 'Unknown' when Clerk lists the member's addresses in a different order** (clerk-mfa-status.mjs:91; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (20) **The other exports checked: every field they offer reads a key their rows carry** (Tabs/PipelineTab.jsx:569; Low; upheld 2/2) — read as intended — no change.
  (21) **Settings → Data names an ad-hoc run and its file by the UTC day** (export-runs.mjs:108; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (22) **Why the date-local guard missed export-runs.mjs: all three scans walk src/ only** (tests/date-local.test.mjs:279; Low; upheld 2/2) — 4b — **DONE in §0.338**.
  (23) **A backup snapshot's id, shown and used as its file name, is the UTC date and minute** (backup.mjs:85; Low; upheld 2/2) — 4d — **DONE in §0.340**.
  (24) **A scheduled report's period is worked out on the function's day, though the delivery stores its own time zone** (report-deliveries.mjs:101; Low; upheld 2/2) — 4b — **DONE in §0.338**.
  (25) **Other server documents dated by the function's clock: already filed in OPEN_ITEMS §4.2, with stale line numbers, plus one unfiled Monday check** (_quotePdf.mjs:401; Low; upheld 2/2) — 4b — **DONE in §0.338**.
  (26) **Three more defects in export-runs: a Clerk id shown as 'By', an unchecked body name, and a format stored as typed** (export-runs.mjs:84; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (27) **Every CSV the app makes is UTF-8 with no byte-order mark: four writers, two ways of delivering the file** (utils/csvCells.js:72; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (28) **A leading U+FEFF never reaches a header: the decoders drop it by spec (not tried), and parseCsv drops it anyway because JS counts U+FEFF as whitespace. No test pins this.** (utils/csvCells.js:103; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (29) **The import's mirror of (j): a file in the system code page is decoded as UTF-8, and accented letters silently become U+FFFD** (components/modals/CsvImportModal.jsx:237; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (30) **Where the BOM goes decides which tests and lines break; the round-trip tests cannot tell** (utils/csvCells.js:72; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (31) **The BOM's escape typed through Write or Edit lands as an invisible literal character** (utils/csvCells.js:72; Low (process); upheld 2/2) — 4a — **DONE in §0.337**.
  (32) **Extending the date-local guard to the server would flag 15 lines and still miss backup.mjs's getUTC* day; its file-name pin lists five files** (tests/date-local.test.mjs:279; Low; upheld 2/2) — 4b — **DONE in §0.338**.
  (33) **Sending the screen's day in the export POST changes the body two tests pin and the key that holds a retried press's id** (Tabs/settings/data/ExportDetail.jsx:288; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (34) **Audit log → Export → JSON and NDJSON say 'Full event payload' but carry no timestamp, no entity id or type, and no member id** (Tabs/settings/audit/AuditDetail.jsx:112; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (35) **The Audit log's CSV leaves out each event's detail, which the row carries and the search reads** (Tabs/settings/audit/AuditDetail.jsx:90; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (36) **Two exports write a relative word into the file: the Audit CSV's 'when' and Accounts → Export's Last Contact** (Tabs/AccountsTab.jsx:770; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (37) **The lead import's paste box parses on every keystroke, and tab-separated text copied from Excel never parses and says nothing** (components/modals/LeadImportModal.jsx:83; Low; upheld 2/2) — 4a — **DONE in §0.337**.
  (38) **Settings → Data → Export's GDPR queue counts days left by the server's milliseconds, not calendar days, and writes that count into the audit row** (export-dsr.mjs:40; Low; upheld 2/2) — 4b — **DONE in §0.338**.
  (39) **Settings → Data's JSON export includes the org's id, which its CSV leaves out on purpose** (export-runs.mjs:96; Low (nit); upheld 2/2) — 4a — **DONE in §0.337**.
- **Found by §0.336's map** (7 Dec; five finders, a completeness critic, two skeptics a finding — every finding upheld by both; read in code, not run; Jeff, 7 Dec: "File all, queue after batch 4 (Recommended)"): the map looked for every request whose own text, markup, recipient or destination reaches an outbound Slack post, email, SMS or webhook unbuilt. Besides the Slack test (§0.336), it found:
  (a) **an automation's webhook action posts to any URL**: automations.mjs stores `actions` as sent (POST :106, PUT :148) and no step reads `params.url`; dispatch-automations.mjs posts the event's record, unsigned, to it with only `if (!p.url)` (:159-172) — `http://`, credentials in the URL, and loopback, link-local and private hosts (127.0.0.1, 169.254.169.254, 10.x) are taken, and a web-form lead can fire it; the run log keeps the fetch's error (a reachability oracle). An Admin or a Manager writes a rule (`canWrite`, automations.mjs:33). Recommended: one destination check — https, no credentials, not a private host (audit-stream's `validateDestination`, with (c) fixed) — at the save for a URL named anew (a held one never asked) and again before the send. **Queued: §1 item 7.6.**
  (b) **Settings → Webhooks checks only `startsWith('https://')`** (webhooks.mjs POST :168, PUT :222): no parse, no credentials or private-host check, a non-string `targetUrl` a 500, the PUT checks before it trims; the GET hands back each subscription's `lastStatus` (a status oracle on an internal host). Admin-only. Recommended: the same check as (a). **Queued: §1 item 7.6.**
  (c) **`isPrivateHost` misses an IPv4-mapped or -compatible IPv6 literal**: the URL parser writes `[::ffff:127.0.0.1]` as `[::ffff:7f00:1]`, which no rule matches (_auditPayload.mjs:40) — `validateDestination` took `https://[::ffff:127.0.0.1]/x`, `https://[::ffff:a9fe:a9fe]/` (169.254.169.254) and `https://[::127.0.0.1]/` (the pure function run, no network; whether Netlify's runtime routes them to IPv4 not tried). Admin-only (the audit stream). Recommended: decode the hex tail to dotted form, or refuse an IPv6 literal starting `::`; test through `validateDestination` with the bracketed forms. **Queued: §1 item 7.6.**
  (d) **the outbound posts follow redirects**: the audit stream (_auditStream.mjs:47), a webhook subscription (webhooks.mjs:90) and a rule's webhook (dispatch-automations.mjs:162) set no `redirect`, so a public destination answering 307/308 to a private or http host is followed with its method and body. Slack is pinned in `sendSlack`. Recommended: `redirect: 'manual'`, a 3xx a failed delivery. **Queued: §1 item 7.6.**
  (e) **DONE in §0.343** (skipped and said; one address; the To not merged; the run says whom; lead.converted once) — **a web-form visitor chooses whom an org's rule mails** (Medium): a `lead.created` rule's send_email with no To mails the lead's own address (§0.305, `mailRecipient`), and lead-intake.mjs hands a stranger's typed address to it (`outside: true`, which only send_slack reads) — any address, 30 posts per 15 minutes per token per instance, from the app's one shared sender (MAIL_FROM, no reply address), the visitor's name in the default subject, sent as the app rather than the org (against the customer-docs rule). Jeff decides: skip such a send with its reason ("a web-form lead's address is not mailed by a rule"), or send it as the org (`fromName` and `replyTo` by the org-identity rule, the address through `emailOrNull`). **Queued: §1 item 7.5.**
  (f) **a client audit entry's name and detail are the body's** (audit-log.mjs POST :60-71): an allowed action and record kind, then `entityName`, `detail` and `entityId` as sent — unbounded text, an id no record of the org need hold — stored and streamed, signed, to every audit-stream destination; a Sales Rep can file "Approved by Admin" on a made-up deal under their own name, as many as they like; the client picks the row's `id`, a key across every org (a collision a 500). Recommended: read the record by id in the org (404 otherwise, nothing written or streamed), take its name from the row, bound or build the detail, mint the id on the server (Low).
  (g) **the internal send-email and send-sms handlers take any recipient and content** (send-email.mjs :692-747; send-sms.mjs :241-276): behind `INTERNAL_API_SECRET` only, no member reaches them and no code calls them, but a leaked secret is an open relay as the app — any template (the customer notices naming any org, a body's hrefs) to any address, any SMS text from the shared number, no org, no audit. Recommended: remove both HTTP handlers (keep the sender and template exports), moving the gate-matrix lines (Low).
  (h) **calendar-add-event writes the body's title and description into the Admin's connected calendar for any member with no connection of their own** (:97) — latent: the scope is `calendar.readonly`, Google refuses, and no screen calls it. Extends "decide who may add to a company calendar" (above). Recommended, before the scope widens: the caller's own connection only, or Admin-only for the org's; the text built from a record by id (Low).
  (i) **DONE in §0.347** (removed) — **Settings → Webhooks' "Send test event" does nothing** (WebhooksDetail.jsx:14, `onClick: () => {}`): a dead control that looks live. Recommended: remove it, or a test on the audit stream's pattern — a fixed signed payload to the stored endpoint, nothing from the body, the press saying its result (nit).
  Also read and left as intended (both skeptics): an Admin's or Manager's save of another member can set their mobile, switch their SMS on and write their email signature (users.mjs sanitize; the pins are kept, these are not) — Jeff's if wanted; a rule's own authored mail goes out under the app's name to an external To, and a Manager can write a rule through the API (`canWrite`) where the screen shows the panel to Admins.
- **Left by §0.348** (9 Dec; batch D of §1 item 7.6 — read in code, in pure runs, on the gate engine and on the test database, not on a deployed site; its review: 11 findings, 8 upheld (3 important, two of them the same lost retry) and 3 refuted as defects but kept as gaps in coverage and words. All 11 were fixed in the batch: the rules' whole worst case gating an org's first alert; the lost same-hour retry (Jeff: "Tick every 15 min"); the floor leaving out the turn's reads; a text's 5xx counted as failed; the manager's text after a failed email (Jeff: "Text anyway"); the perishable words; three gaps in coverage). What it left:
  (a) **not yet seen on a deployed site**: the background function's first real ticks, every 15 minutes (its heartbeat in Settings' job health, the lease given back), are read on prod after the ship — dev runs no scheduled job (`JOBS_ENABLED` off there by design since §0.103; read 12 Dec as an Admin: job-status `enabled: false`) (Low; a read, Jeff's machine or the Netlify function log).
  (b) **the whole-org first read now runs four times an hour**: every org's users, deals and activities, read to plan who has something to say; it grows with every tenant. Reading only the orgs with a member at their alert hour would cut it (Low).
  (c) **a rep's mail the service refuses outright (a 4xx) leaves no ledger row**, so it is tried at each of the hour's four passes, refused each time. As built, the alert goes again while it was not sent (Jeff, 23 Nov: "Send alert again"); a refusal could instead be recorded as said (Jeff decides; Low).
  (d) **`DB_STEP_MS` is an allowance, not a bound**: no statement has a timeout of its own, so a hung read can still run past an org's share. The run's lease and Netlify's 15 minutes are the backstop, and the backups and exports share this (Low).
  (e) **the prices are worst cases**: in a busy hour an org late in the order may not start. It is counted, said as a 500, and tried at the next pass (Low).
- **Left by §0.347** (9 Dec; batch C of §1 item 7.6 — read in code, in pure runs, on the gate engine and on the test database, not in a browser; its design critique before the build (39 findings, the 31 upheld folded in); its review — four lenses (the record's SQL, security, the screen and the words, the tests), two skeptics a finding — 14 findings, 11 upheld by both, 1 split, 2 refuted by both; every upheld and the split one fixed in the batch: a resumed subscription read by the old row's fallback as Failing in the wrong words; an address the rule refuses, once paused, told to resume; a failed statement's message — a signing secret, an address's path and query — logged; the API page's word on a lookup failure; the guide's word on the count after a pause; the PUT's 404 after its read untested; a repointed mutant that no longer set the row undefined; the docs not yet written): (a) **the success path over real TLS** — as "Left by §0.345" (a): the real post from the deployed dev site, before any prod ship, should reach a TEST subscription too (Low; a step of Jeff's); (b) **no cap on subscriptions per org, and a duplicate address is taken** — split in the critique; a cap (say 25) and a refusal of an address another subscription of the org holds are Jeff's call (Low); (c) **two listed events are never fired** — `task.overdue` and `spiff.claimed` are on the screen and the API page and no code dispatches them: fire them where they happen, or take them off the list (Jeff decides) (Low); (d) **the signing secret is stored in plain text** (`webhook_subscriptions.secret`) — the audit stream encrypts its own (crypto.mjs); encrypting it means a read-and-write-back of every row, an additive column and a deploy order (Jeff decides) (Low); (e) **a subscription's address cannot be edited on the screen** — a held address the rule refuses is deleted and added again (its words say so); the PUT takes one (nit); (f) **the audit stream's own pause writes no audit row** — a subscription's does since §0.347 (Low); (g) **every other endpoint hands `serverErrorBody` the whole error** — 62 call sites in 58 functions log drizzle's message, which lists the failed statement's parameters (a member's email, a record's text) to the function log; recommended: `serverErrorBody` logs the driver's code and the request id alone, one change in _lib.mjs, the tests that read a logged message moved (Jeff decides: it changes what every function logs) (Low); (h) **not seen in a browser** — the Webhooks screen's status words, the resume and the New endpoint window's refusal wait on Jeff at the machine (the app database's columns applied by Jeff 9 Dec) (Low; read 9 Dec on the app database, SELECT only: one subscription, in org_3BDQEH…, active, last answered 404 on 14 Sep — it reads Failing, "The endpoint answered 404"). Also read and left as intended (both skeptics): `paused_at = now()` decides the one audit row in the statement that paused it — a session zone with a repeated hour could miss it; the app's sessions name no zone and the itests prove the row on Neon; a counted failure after a pause goes on counting (the guide says so).
- **Left by §0.346** (9 Dec; batch B of §1 item 7.6 — read in code, in pure runs and on the gate engine, not in a browser; its review — three lenses (bypass, correctness, tests), two skeptics a finding — 8 findings, 6 distinct (two found by two lenses each), each upheld by both, each fixed in the batch: a Manager's save of a rule stored with a webhook of no address refused; two webhooks on one host read back by order; an old run line's tail past the separator shown; a Manager's save written over an Admin's change; the engine's words read by a hand-kept list; the editor's words unrun and a refused address masked into one that passes): (a) **the success path over real TLS** — as "Left by §0.345" (a): a rule's webhook posts through the same sender, and the real post from the deployed dev site, before any prod ship, should fire a TEST rule's webhook too (Low; a step of Jeff's); (b) **a rule's webhook is unsigned** — HOOK_HELP says so and points to Settings → Webhooks, which signs; signing a rule's post is a design call (nit); (c) **an Admin's save of a rule still writes the whole actions list from the screen's copy** — two Admins saving one rule at once, the last wins (pre-existing, guide §18b119's class; a non-Admin's save is held since §0.346) (Low); (d) **the editor's words and a Manager's masked read are not seen in a browser** — the browser check as an Admin, and as a Manager (no Manager test login is recorded), waits on Jeff (Low; read 9 Dec on the app database, SELECT only: no rule in any org holds a webhook, so nothing stored changes behaviour).
- **Left by §0.345** (9 Dec; batch A of §1 item 7.6 — read in code, in pure runs, on the gate engine and on the test database, not in a browser): (a) **the success path over real TLS is not run by a test** — the tests run Node's own request against a socket on this machine and fake the rest; a real post from the deployed dev site to a receiver Jeff controls, before any prod ship, is required (Low; a step of Jeff's); (b) **a held audit-stream destination on an address the rule refuses cannot be edited to a new one** — the panel has no URL edit; it says "Remove this destination and add it again with a public https address" (read 9 Dec on the app database, SELECT only: no org holds an audit-stream destination at all) (nit); (c) **DONE in §0.347** (a rule's webhook in §0.346) — **the subscriptions still post by fetch** — batch C (§1 item 7.6); (d) **the IP-literal check runs on the parser's own spelling** — an address Node would read differently from the URL parser is not known; the literal is checked again where it is dialled (nit); (e) **the mutation harness has no bound on one mutant's run** (scripts/_likely.mjs `runSuites`, `execFileSync` with no timeout): a test that hangs under a mutant stalls the whole run — found when tests/outbound.test.mjs hung under one (fixed there: every awaited post bounded by `within`); recommended, a per-mutant timeout that reads HUNG, never CAUGHT (Low); (f) **a DNS timeout on our own side counts toward a pause** — c-ares's ETIMEOUT cannot tell our resolver from the name's servers; it is counted (an Admin resumes a paused destination; an uncounted one cost every audited write its lookup, with no end — the review's finding) (nit).
- **Left by §0.344** (9 Dec; its review — one skeptic, twice; read in code, in pure runs, on the test database and, read only, in the browser): (a) **a Slack failure stored before §0.344 reads "not connected"** — `sendSlackToOrg` answered `false` for every failure and the engine wrote "skipped — Slack is not connected for this workspace", so such a run reads Skipped or Partly done; it cannot be told apart from a Slack that was not connected (nit); (b) **text an Admin typed can make a skip line in a run stored before §0.343's `runPart`** (before `9b4e878`) — a create_task note naming a typed assignee, or a webhook URL echoed in fetch's error, holding " · x: skipped — " splits into a line read as a skip, the run read Partly done for Success; cosmetic, the Admin's own text (nit); (c) **`slackRunWords` says an unticked alert as "Slack is not connected"** — no caller hands both an alert type and a place for the ending today; a future one would misreport it (nit); (d) **Partly done, Error and the Slack endings not yet drawn in the browser** — no such run in Accelerep QA; the unit tests hold them (nit).
- **Left by §0.343** (8 Dec; its map — five finders, a completeness critic, two skeptics a finding — its design — five part-designers, a merge, three critics, two skeptics a finding — and its review, five lenses, two skeptics a finding — 5 findings, 3 upheld by both, 1 split, 1 refuted; read in code, in pure runs and on the test database, not yet in a browser). The map's, filed by Jeff's "File all, fix re-convert now": (a) **a rule's mail goes out as the app, not the org**: MAIL_FROM, no reply address, its default subject and body the app's words (the customer-docs rule's sender is `mailFromAs`) (Low); (b) **the web form's rate limit is per token per instance, in memory** — 30 posts per 15 minutes on each warm instance (Low); (c) **the rule dispatch is not awaited on the lead paths** (Low); (d) **line breaks typed in the form's name fields reach a rule mail's default subject** (Low); (e) **a web-form lead's other actions** — a rule's task and Slack post still run on a stranger's lead (Low; Jeff's "the rule's other actions still run"); (f) **the web form names its org by its own rule** (Low); (g) **no Save-time word that a blank-To lead rule will not mail web-form leads** — said under To and on the run, not at Save (nit); (h) **no opt-out or unsubscribe for a lead a rule mails** (Low); (i) **an erased person's address typed into the web form is stored again** (Low). The design's: (j) **the other recipients through `oneAddress`** — a quote's billing contact and `quoteRecipient`, a visit's contact, the export recipients, the report deliveries, the digests, the approval notices; the backups' `notifyAddressOk` onto it (Low); (k) **an address beyond ASCII is skipped** as "not one email address" (none stored, read 8 Dec) (nit); (l) **a run row stored before §0.343 may hold a raw "Resend API returned …" body** (none holds an `@`, read 8 Dec) (nit); (m) ~~**a rule's webhook error leaves the run Success**~~ **DONE in §0.344** (Jeff, 9 Dec: "Fix (m) too" — a webhook that never reached its endpoint makes the run Error, a stored one read so; one answered with an HTTP error counted as done until §0.346, which made any answer outside 200-299 an Error) (Low); (n) ~~two saves converting one lead at once can each fire `lead.converted`~~ **DONE in §0.343** (Jeff: "Close it now" — claimed in the write's batch; leads.itest RACE); (o) **task.completed has the same re-fire shape** (tasks.mjs:160, :186) (Low); (p) **the row's ↗ and the Cockpit's Convert open a second deal from a lead already Converted** (LeadsTab.jsx:789, :908, :935) (Low); (q) **the trigger labels and the editor's footer do not say "first conversion only"** ("lead created / converted") (nit); (r) **a lead created or imported Converted is not dated** and fires once on its first move back into Converted (Jeff: "Leave it, file the edge"; 0 such leads, read 8 Dec) (nit). The critics': (s) **a lead put back by a restore from before its conversion, or deleted and created again by id, fires `lead.converted` again** — the row is the only record; a durable mark outside it is Jeff's call (Low); (t) **a member can give a lead the web form's id mark** — a create naming `lead_web_…` reads as the form's, which only skips more and escapes more (a refusal of such an id is Jeff's call) (nit); (u) **a lead whose date a past save cleared cannot be told apart** from one never converted — before §0.343 a body naming `convertedAt: null` cleared it; such a lead fires once more on its next conversion (nit). The review's: (v) **a failed statement's full text on a run row**: the per-action catch writes `e.message`, and drizzle's `DrizzleQueryError` message is the SQL and every bound value — a failed task insert's merged title and description, which can carry the record's address; the run history, which cut it to one line, now draws it whole (pre-existing text; split, one skeptic: not added by the change) — recommended: a database failure said on the run by fixed words per action, its text in the function log alone (Low); (w) **the API page says "Upserts by `id`" for the accounts and contacts PUTs** (public/api-docs.html) — not read whether each is an update that 404s, as the leads PUT is (nit); (x) **backup-store's BS51 failed once** in a full SUITES run in the harness copy (8 Dec), then passed three full runs and 24 lone runs; its failure line was not captured — read its timing if it fails again (nit); (y) ~~**the Admin browser check waits on Jeff**~~ — **DONE 9 Dec** (state §0.343's Verified paragraph): as Jeff (Admin) in Accelerep QA — the words under To and Body, a To of `{{email}}` and one of two addresses each refused at Save on the Actions step in its words, no request sent; then (Jeff: "Run a TEST rule") a paused TEST rule's one run drew its three skipped actions a line each, red, wrapping — written to QA only, no mail, Slack post or webhook; a sent mail's grey line not seen (it needs a mail sent). (z) ~~**a run whose every action was skipped reads "Success"**~~ **DONE in §0.344** (Jeff, 9 Dec: "Fix z", "Skipped, grey dot", "Read them the same", "Partly done" — none done and one skipped reads Skipped, its dot grey; some of each Partly done; a stored run read by the same rule; checked in the browser 9 Dec on the TEST rule's run) — as filed: the engine's status is `success` unless an action throws (dispatch-automations.mjs, `status = 'success'`; a skip only adds a note), so the run history draws "Success" and a green dot over three red skip lines and "0 actions" (seen 9 Dec on the TEST rule's run); the near kin of (m), a webhook error left Success. Recommended: a run with no action done and a skip said reads "Skipped" (or "Nothing done"), its dot not green — Jeff's call on the word (nit).
- **Left by §0.342** (8 Dec; its map — five finders, a completeness critic, two skeptics a finding — its design — five part-designers, a merge, three critics, two skeptics a finding — and its review, five lenses, two skeptics a finding — 25 findings, 21 upheld by both, 1 split, 3 refuted; read in code, in pure runs and on the test database, not in a browser): (a) **closing an org is not built** (Jeff: "Accept all" filed it; beside "Left by §0.341" (a)): a cancelled org's schedules keep running while an Admin stays active, its export files deleted at 7 days but new ones made (Medium; a design call); (b) **prod's run covers every org on the shared database, dev-instance orgs too** (Jeff: "Accept all" filed it): the cross read (`schedulesToVisit`) reads every org's schedules, so with `JOBS_ENABLED` on prod alone a dev org's slots, sweeps and failure notices come from prod's code and prod's mail, and a Run now pressed on dev and left `running` is swept by prod's job (the design's (k) folded in, U4) (Low); (c) **a Delete with no confirm, class-wide** (Jeff: "Accept all" filed it): the export schedule's Delete (ExportDetail.jsx `handleDeleteSched`), an automation rule's (AutomationsDetail.jsx `handleDelete`) and a webhook's ("Delete endpoint", WebhooksDetail.jsx) each delete on one press (Low); (d) **Download now hands its file through the function** (Jeff: "Keep direct download"): its base64 rides the answer, capped by Netlify's ~6 MB — the largest table today, about 1,500 contacts, is about 0.4 MB; past the cap the answer fails with no file; a stored run and its link have no such limit (Low); (e) **Webhook is not offered** until item 6's destination check ("Found by §0.336's map" (a)-(d)): a schedule stored with `webhook` is drawn as itself and never run — the job reads Email schedules alone, a Run now refused "not offered for a schedule — edit it and pick Email" (`exportRunRefusal`) (Low); (f) ~~`JOBS_ENABLED` on Production alone before the ship~~ **DONE 8 Dec — read by Jeff: "true", Production only** (Jeff: "Production only first"; "Left by §0.341" (i) read it "true" in all five deploy contexts): Netlify → `sales-pipeline-v2` → Project configuration → Environment variables → `JOBS_ENABLED` "true" for Production only — the export job the ninth it gates (Low; a step of Jeff's); (g) ~~the privacy policy's §0.342 edits await Jeff's review~~ **DONE 8 Dec — reviewed by Jeff ("policy OK")**: §3's transactional emails, §5.1 Cloudflare (its scheduled export files), a new "Exports" paragraph in §6 and the Deletion bullet (every export leaves them out; an older stored file is not handed out, accounts excepted); the Effective Date stays December 8, 2026 (Low; Jeff's "policy OK"); (h) **the backup job's own helpers onto the shared ones** (the design's (h), narrowed — the dispatch moved, _jobDispatch.mjs `dispatchJob`): backup-runs.mjs's own `recordAudit` beside _lib.mjs's, its `orgNameBounded` beside _orgIdentity.mjs `orgNameWithin`, and its timing constants, which _exportRun.mjs and export-schedule-runs.mjs import from it — a behaviour-neutral move that repoints harness anchors (nit); (i) **the one stored schedule is held** (Jeff: "Accept all"; paused, accounts, CSV, "Weekly · Mondays 06:00 UTC", download, never run — as read before the map): with no `frequency` once the columns land it reads "Not running" — "Saved before exports ran on a schedule — pick when it runs." — and nothing writes it; to read after the columns are applied, SELECT only — read 8 Dec once applied: still paused, Download, "Weekly · Mondays 06:00 UTC", none of the new columns holding a value, so held and never run (Low); (j) **no R2 lifecycle rule backs the 7 days**: only the job deletes an export file; a sweep that fails, or a site whose jobs are off, leaves files in the bucket, each said by `export.retention_failed` and the run's 500 — recommended, an R2 lifecycle rule on `exports/` past about 9 days as a backstop (Low; a Cloudflare setting — Jeff's); (k) ~~the app database's thirteen columns wait on Jeff's go~~ **DONE 8 Dec — applied by Jeff** (`node --env-file=.env db/apply-export-schedule-runs.mjs`, checks only: "present: none", 1 export_schedules row and 2 export_runs rows; then `--apply`: "OK — columns present and verified", no row holding a new value); read back from `information_schema`, SELECT only — the thirteen, each nullable, no default (guide §18c: database first; the test database's applied — test:int 1,040/1,040 on it): `node --env-file=.env db/apply-export-schedule-runs.mjs` (checks only — expect "present: none"), then `--apply` (expect "OK"), both outputs pasted, read back from `information_schema` SELECT only; no code of this batch may run against it before then, local `netlify dev` included — drizzle's whole-row selects name every column (High; a step of Jeff's, before any browser check or push); (l) **a scheduled report's mail carries no "you're receiving this because…" footer** (the design's S3, filed): the two export mails do; reportDelivery's was not read further (nit); (m) **one integration mutant is held by a unit pin** (state §0.342, bug (c)): dropping `mail_state is null` from the claim's `setWhere` passes test:int (run by hand 8 Dec, 12/12) because the cross read never makes such a slot due — held by tests/export-schedule-runs.test.mjs's claim pins; an itest that calls the claim directly with a failed, mailed slot would hold it there too (nit); (n) **a Run now's notice joins its sentences with a lowercase start** (found by the browser check, 8 Dec): "It ran: Done — no one emailed. not mailed: Jeff Russell (pressed Run now)" — src/utils/exportRun.js builds "not mailed: …" lowercase to follow other words, and ExportDetail.jsx `runNowWords` joins the pieces with ". " (nit); (o) **a run's audit row rounds its size apart from the screen** (found by the browser check, 8 Dec): `export.run_now` says "8 KB" (_exportRun.mjs, `Math.round(file.sizeBytes / 1024)`) where Recent activity and `export.downloaded` say "7.6 KB" (`sizeWords`) (nit).
- **Left by §0.341** (8 Dec; its map — four finders, a completeness critic, two skeptics a finding — its design's critique and re-critique, and its review — five lenses, two skeptics a finding; read in code, in pure runs and on the test database, not in a browser): (a) **closing an org is not built** (the map; Jeff: "Backup ceiling now" filed it on its own): nothing records that an org was cancelled, nothing deletes an org's live rows, documents, files or audit log, and the job keeps snapshotting a cancelled org daily while any of the 19 tables or its `backup_schedule` row holds a row — so neither its database rows nor its backups meet the policy's "within 90 days" of a cancellation (§6, the terms), and the audit log's "up to 24 months" is not met either (nothing ages it). The ceiling covers an org whose snapshots have stopped (Medium; a design call). (b) **a Dispatch customer whose contact addresses are a list naming an erased address is left out whole** (the review's #1, its trade-off): a person's column is read by the field reader, as a logged email's is, so `gone@x.com, billing@x.com` is one record holding the erased address — out with its locations and jobs, and counted in Mark complete's records still here (Low). Jeff's: keep it, or clear the erased address from the list and keep the customer. (c) **a member added after an erasure is completed keeps every record holding the address** (the review's #8): an active member's address is never left out — nothing stops an Admin adding or switching on a member at a completed erasure's address after it was completed, and from then every new backup and every restore keeps the contact, lead and customer holding it; the policy and the GDPR card now say the exception (Low). Recommended, Jeff's call: users.mjs refuses to add or switch on a member at a completed erasure's address, as Mark complete refuses one already here. (d) **the background run has not run on a real site**: `JOBS_ENABLED` is "true" on prod alone; the trigger, the tick, the lease and the run are proven by the fakes (BS48-BS53) and the test database (K13). On prod the trigger needs `SETTINGS_ENCRYPTION_KEY` in the Functions scope (with none it stamps "was not started" and answers 500 every 15 minutes), and `JOBS_ENABLED` must be on the Production context alone — a deploy preview sharing the database must never run the job. **Read by Jeff 8 Dec** (the prod project `sales-pipeline-v2`, Project configuration → Environment variables, nothing changed): `SETTINGS_ENCRYPTION_KEY` All scopes (Functions among them), the same value in all deploy contexts — the trigger has its key; `JOBS_ENABLED` "true" in all five deploy contexts, not Production alone — see (i). (e) **an erasure marked Completed by mistake has no undo** (the design's C6): it stays as it is by rule; Jeff's call whether an Admin may reopen one, and how that is recorded (Low). (f) **a hung statement holds the run until Netlify ends it at 15 minutes** (no statement timeout): the next tick is refused by the lease, the one after runs (Low). (g) ~~the privacy policy's edits await Jeff's review~~ **DONE 8 Dec — reviewed by Jeff: "policy OK"** — §6 Backups (the ceiling, the pass, the retry) and the Deletion bullet (every new backup and every restore, the active-member exception), the Effective Date December 8, 2026; carried from "Left by §0.340" (h). (h) ~~the app database's §0.340 columns still wait on Jeff's go~~ **DONE 8 Dec — applied by Jeff** (`node --env-file=.env db/apply-backup-store.mjs`, checks only: "present: none", 32 backups rows and 1 schedule row; then `--apply`: "OK — columns present and verified", none holding a value; read back from information_schema: `backups.object_key` varchar(300), `backups.attempts` integer, `backup_schedule.weekday` integer, each nullable, no default) ("Left by §0.340" (i)); §0.341 adds no column — its lease is a row of `site_job_heartbeats`, already on the shared database. (i) **the prod project's job settings, as read 8 Dec** (Jeff: "file that in open items"): (1) `JOBS_ENABLED` is "true" in every deploy context of `sales-pipeline-v2`, Deploy Previews and branch deploys too. Netlify's scheduled-functions page (read 8 Dec) says a schedule fires only for the published deploy — a Deploy Preview or branch deploy never triggers one on its own — but its Functions page's "Run now" invokes one by hand on a preview, which would then run every job (alerts, digests, renewals, backups) from that preview's code against the shared database; the background function is reached by URL, and runs only a tick signed with the site's key naming its own site, the lease refusing a tick replayed. Recommended, Jeff's call: "true" on Production alone (Low) — **DONE 8 Dec — read by Jeff: "true", Production only** ("Left by §0.342" (f)). (2) `SETTINGS_ENCRYPTION_KEY` is not marked "Contains secret values" — Netlify's own warning on the variable asks for it, so the value is not shown in its UI, API, build logs or CLI; functions still read it. Not read: how that setting meets "Same value for all deploy contexts", nor whether any build step reads the key — read both before ticking it, after the ship (Low).
- **Left by §0.340** (8 Dec; its map — five finders, a completeness critic, two skeptics a finding — its design's critique and its six reviews, two skeptics a finding; read in code, in pure runs and on the test database, not in a browser): (a) **Jeff: are `R2_BUCKET` and `R2_ENDPOINT` the same on dev and prod?** (the first review's #2; read only, in each site's settings). The two sites share one database; if their buckets differ, a snapshot taken on one site is a row the other reads with no file — its Download a 409 `noFile`, and retention there (the job runs where `JOBS_ENABLED` is "true") deletes the row while the file stays in the other bucket, since a remove reads a file not there as gone (Low). Recommended if they differ: a nullable `backups.store` column, every get, link and remove refusing another site's row (the design's revision 4). — **answered 8 Dec (Jeff: "The R2 variables are the same for both")**: one bucket for both sites; nothing to build. (b) **Jeff: an org with no records left keeps its newest snapshot indefinitely** (the second review's #4): retention never deletes the newest stored ready snapshot ("All, newest kept"), and an org that holds only backups rows takes no new one — while the privacy policy's §6 says a cancelled account's data is deleted within 90 days. Pick one: delete the newest too once the org holds no records past the retention, or the policy says the newest is kept (Low). — **answered 8 Dec (Jeff: "stay with 90 day deletion policy")**: the policy stands; retention to meet it — **DONE in §0.341 (BUILT 8 Dec; guide §18b171 rule 7)**: no snapshot outlives 90 days, the newest included. (c) **Jeff: widen the erased skip?** (the first review's #20): a restore leaves out a contact, a lead, a Dispatch customer or a member by email; the person's address in an activity's email envelope, a technician's email or a quote's billing contact comes back. The GDPR words and the policy say exactly what is left out (Low). — **answered 8 Dec (Jeff: "skipping a wider set of erased people (I will take your recomendation)")**: widened as recommended — **DONE in §0.341 (BUILT 8 Dec; guide §18b171 rules 5, 9, 10)**: one plan for every new snapshot and every restore. (d) **Jeff: capacity — a design call**: every claim starts in a run's first 8 s of Netlify's 30 s scheduled limit (its allowances: a store call 6 s), about 4 snapshots a run, 16 an hour — about 32 orgs on one slot fit the health check's 2 h grace; past that the last read as not running until their turn, never lost. Recommended when the orgs near it: the scheduled function hands its work to a background function (15 min), which needs a shared secret between the two (Low now). — **answered 8 Dec (Jeff: "raise the time limit")**: the background function — **DONE in §0.341 (BUILT 8 Dec; guide §18b171 rule 11)**: backup-runs-background.mjs, 12 minutes a run. **§0.341's map** (8 Dec; four finders, a completeness critic, two skeptics a finding — 63 findings, 59 upheld by both, 4 split) found no sign anywhere that an org was cancelled and nothing that deletes an org's live records, so the policy's 90 days is not met by the main database either; and Jeff, 8 Dec: **"Backup ceiling now (Recommended)"** — every backup, the newest included, deleted once past 90 days, an unreadable retention read as 90; closing an org and purging its live data filed on its own; **"Leave them out (Recommended)"** — a snapshot taken after an erasure is Completed leaves the person out by the restore's rule; **"Say it in words (Recommended)"** — a snapshot taken before an erasure is downloaded as taken, and the page and the policy say so; **"Refuse it (Recommended)"** — a restore from a file of another workspace refused in words, nothing written. (e) **the job reads `audit_log` across orgs on every run** (`orgsToVisit`'s queued-mail part: `action` and `detail` filters, with only an `org_id` index), the table growing with every org's history (Low). Recommended later: an index on `action`, or a partial one — a schema change. (f) **a queued failure mail is found by reading its audit row's words back** — `detail` ending " · failure mail queued", its slot, start and try parsed from the text (`failureOfDetail`), and no `backup.failure_mailed` row naming it: it works and is held by BS23 and K5, but a change to those words changes the queue (nit). (g) **an org less than a day past its retention whose pass is deferred reads 200**: only a backlog more than a day past it fails the run (`overdue`), so a run that had no time for retention is said only in its counts (`retentionDeferred`) for up to a day (Low). (h) ~~the privacy policy's edits await Jeff's review~~ **DONE 8 Dec — reviewed by Jeff: "policy OK"**, with §0.341's (public/privacy-policy.html: Cloudflare in §5.1, the Backups paragraph in §6, the Deletion bullet, the Effective Date December 8, 2026). (i) ~~the app database's three columns wait on Jeff's go~~ **DONE 8 Dec — applied by Jeff** (`node --env-file=.env db/apply-backup-store.mjs`, checks only: "present: none", 32 backups rows and 1 schedule row; then `--apply`: "OK — columns present and verified", none holding a value; read back from information_schema: `backups.object_key` varchar(300), `backups.attempts` integer, `backup_schedule.weekday` integer, each nullable, no default): the Backup page's browser check no longer waits on them. (j) **the job has not run on a real site**: `JOBS_ENABLED` is "true" on prod alone, so it is proven by the fakes (tests/backup-store.test.mjs, tests/failed-reads.test.mjs) and the itest's own orgs; its first scheduled run is prod's, after the ship. Recommended: a hand run over Accelerep QA alone (`runBackups({ orgIds: [QA] })`) on Jeff's go, before the ship. (k) **a true rollback is its own design** (Jeff, 7 Dec: "Add back missing" — a restore adds back what is missing and never changes or removes a record; putting a workspace back as it was is not built). (l) **the failure mail opens the app's home** (`appLink(appUrl, { org })`): no link kind opens Settings → Data, so its words name the way there (nit). (m) **a restore by id runs inside the synchronous function**: K6 restored 2,400 rows in about 9 s (about 3.9 ms a row); at that rate an org past about 15,000 rows would pass Netlify's synchronous limit (60 s, as read 7 Dec) — not measured past 2,400 rows (Low).
- **Left by §0.339** (7 Dec; its map — five finders, a completeness critic, two skeptics a finding — and its three reviews, two skeptics a finding; read in code and in pure runs): (a) **a row's "N sub-accounts included" counts every level beneath it**, while the Sub-accounts badge and drawer count its direct children (nit). (b) **rolled up, a sub-account's pipeline stands on its parent's row and on its own**: the Export's rows and the Top by pipeline lane repeat it (what "Roll them up" means; the file's Sub-Accounts Included column says so; nit). (c) **an unlinked deal or contact read by name on a Sales Rep's narrowed list can stand on the one twin they see** — the other not on their list — house-wide: every `accountForDeal` and `linkedAccount` reader, the Log Activity window too (Low). (d) **the account rail lists no tasks**: its Activity History reads activities; a task on the account counts in the row's warmth and Reports' timeline (Low). (e) **reads of fields no row has, outside the logs** (the map; the log-fields guard reads tasks and activities only): `isVip` and `isDnc` off accounts and contacts (AccountsTab.jsx:342-343, ContactsTab.jsx:245-246 and :574-575 — no column, never drawn); `employeeCount` (AccountsTab.jsx:119 and :349-350, ContactsTab.jsx:493, MeetingPrepPanel.jsx:163 — the column is `totalEmployees`); Leads' `l.lastActivity || l.lastTouch` (LeadsTab.jsx:55); and the per-member activity counts by display name and by keys no column holds — SalesManagerTab.jsx:70 `a.salesRep === rep.name`, HomeTab.jsx:448 and :955, ReportsTab.jsx:197, :211 and :1150 (with §4's "which deals are a rep's, four ways"). Recommended: the deal guard's parse over accounts, contacts and leads, and the counts by `ownerId` — one batch (Low each). (f) **a merged-away account's rail reads its survivor's records** (`liveOf`), opened from a link that names it (Low). (g) **a contact merge leaves the merged-away contact's id in logs' `contactIds`** (OPEN_ITEMS §4.7): the rule still finds them through that contact's own link. (h) **the open-deal rule is two**: `dealOpen` (accountRecords.js; the Accounts rows and the account rail) reads the two closes by their exact names (stageOrder.js), while contactDeals.js `isOpenDeal` (the account delete's check) reads them lower-cased with bare "won"/"lost" — a stored "closed won" older than §0.299's refusal counts open on the row and closed in the check (the map's (19); Low). Recommended: one rule, after a read-only count of such stages in each org. (i) **a sub-account under an account the member cannot read is on no row** (older; seen in §0.339's rep pass): the Accounts tab draws top-level accounts alone (`visibleAccounts`, App.jsx:891, `!acc.parentAccountId`, since March), so a Sales Rep's own sub-account under a parent she cannot read (Accelerep QA: TEST3a Twin under Summit Cold Storage) is on no row and in no rollup of hers — reachable only by search or a link (Low). Recommended: draw an account whose parent is not in the member's list as a top-level row, saying under whom.
- **Left by §0.338** (7 Dec; its review — the lenses and a completeness critic, two skeptics a finding; read in code and in pure runs): (a) **the server's days that remain are each a named line, not fixed**: the guard (tests/date-local.test.mjs) names every day the functions build on UTC's or their own clock — the AI score's and the alerts' day counts, the digest's day, Monday, "Week of" and week of activities, the days opportunities, leads, email-inbound, invoices and `_coaching` stamp, a rule-made task's due day, the quota board's fiscal year, the year in record numbers, the quote PDF's date line — each filed in §4.2 ("The server's day counts are UTC's"), refreshed here with its lines (Low; filed, as before). (b) **a GDPR request made before §0.338 keeps its old deadline**: creation + 30 × 24 hours on the function's clock, read by its UTC day — for one made in an evening west of UTC a day after the "30 days remaining" its audit row said (that row named no day) (info). (c) **the helper scan knows the helpers it names**: `todayYmd()`, `currentFiscalYear(start)`, `taskFromAction` with no `now`, `todayLocal()` and `isoLocal()` handed nothing — a new src/utils helper that reads the clock when handed no day is not seen until it is added there (Low). Recommended: add a helper's call shape to `HELPER_CLOCK` when one is written. (d) **src/ is not scanned for a stored day compared as UTC midnight** — filed in §4.2 ("Days compared through `new Date(day)`"); the server is (info). (e) **an hour alone is not scanned**: the alert and digest hours compare the function's UTC hour with a stored UTC hour — no day is built (info). (f) **Netlify's function zone was not read**: nothing in the repo sets it; the guard holds whatever it is (info). (g) **a stored day held in a plain name and compared is not seen** (its second review): `new Date(due) < now` where `due` is no day field by its name — the scan knows a day by the field's name (`date`, `…Date`, `…_date`) (Low). (h) **`String(new Date())` and a Date in a template literal are not scanned** — the Date's own words reached without a call by name (Low). (i) **src/ is read line by line for the UTC day**: a chain continued on the next line is read with it on the server only (`isUtcDayLine(line, prev)`); the src scan keeps its own reading (info).
- **Left by §0.337** (7 Dec; its map — five finders, a completeness critic, two skeptics a finding — and its review, two skeptics a finding; read in code and in pure runs): (a) **a record stands for a press, not a saved file**: the export's audit row is written before the browser saves the file, and whether the browser then saved it (a download it blocked, a member who cancels a save dialog) is not observable to the app — Jeff's "Log every export" records the press (Low; intended). (b) **Contacts still draws `contact.role`**: ContactsTab.jsx's card (:248) and list (:591, `c.title || c.role`) read a key no contact carries — the export's Role became Buyer Persona, these two draw nothing (nit). Recommended: take both reads off. (c) **the Audit log's warn list names `export.bulk`** (AuditDetail.jsx:358), which nothing writes; the export record writes `export.download`, drawn as info (nit). Jeff's: whether an export is a warning — then the list names `export.download`. (d) **not tried in Excel**: the mark and the UTF-8 refusal are held by runs on real bytes and the pane check (each file's first bytes EF BB BF; a Windows-1252 file refused by Territories and Leads); a file opened in Excel on Windows and one saved there in its code page were not tried (Low). (e) **parseCsv's mark strip has no harness entry**: without it every file reads alike, since JS counts U+FEFF as whitespace in `\S` and `trim()` (the map's (28)) — an equivalent mutant, dropped; the line stays, saying the rule (info). (f) **the backup page's Restore reads its JSON by FileReader** (BackupDetail.jsx) — no CSV; part 4d rebuilds the backups (Low). (g) **a Pain points first row whose first cell starts with the word "Category" is still a header** (the doc check): `CATEGORY_HEADER` (painPointImport.js:12) matches column A's whole leading word, so a real first row "Category A, Slow quotes" or "Categories of waste, Rework" is dropped as a header — the words "Category name" and "Pain point category" are headers on purpose (nit). Recommended, if wanted: column A a header only when it is one of the header words exactly. ~~(h) **a Pipeline export record is taken from a role the screen never offers it to** (the Karen pass): `EXPORT_KINDS.pipeline` is gated `crm` (_exportAudit.mjs:23 — every role that reads the CRM — a Sales Rep, a Dispatcher and Read only too), while the Pipeline tab draws its Export for Admins and Managers alone (`canSeeAll`, PipelineTab.jsx); a Sales Rep's own request can file a "Pipeline · CSV" row under their name for an export no screen of theirs makes — no data leaves, the row says only what they sent (Low). Jeff's: the gate narrowed to Admin and Manager (the screen's), or the button offered to every role that reads deals (their own list), the gate kept.~~ — **DONE in §0.338 (BUILT 7 Dec; guide §18b169)**: Jeff, 7 Dec: "Narrow the gate (Recommended)" — `EXPORT_KINDS.pipeline` gated Admin and Manager, the roles the screen draws it for; every other role's record a 403, nothing written.
- **Left by §0.336** (7 Dec; its map — five finders, a completeness critic, two skeptics a finding — and its review, two skeptics a finding; read in code): (a) **the saved webhook's test says "not configured" for every failure** (older; both skeptics upheld it as there before): send-slack.mjs's org path answers `sendSlackToOrg`'s `false` — no webhook, a failed settings read, a stored URL the check refuses, Slack's refusal, its 4 s timeout — as 400 "Slack is not configured for this workspace", against the failed-reads rule (guide §18b138; "Left by §0.292" (d) names the read) and the unknown-save rule (a timed-out post may have gone). It also reads the org's name before it knows Slack is configured, and the settings row twice — an org with no saved webhook and no Company profile name asks Clerk before its 400. No screen reaches this path: Configure Slack always sends the typed URL; only a request of the API's own does (Low). Recommended: the org path reads the row once — a failed read a 500, "not configured" only for no URL or Slack switched off, the name by `identityOfRow` from the same row, a refused or timed-out post a 500 that says it may have gone. (b) **the test was not posted to a real Slack**: the text and its escaped name are held against a faked Slack (tests/integration/send-slack.itest.mjs); how Slack draws an org name holding `*`, `_` or `~` is Slack's (the formatting marks verbatim leaves, "Left by §0.330" (d)) (Low).
- **Left by §0.335** (7 Dec; its map — five finders, a completeness critic, two skeptics a finding — and its two reviews, two skeptics a finding; read in code): (a) **a held long territory or segment name's cut copies no longer equal the list's name**: a name the stored list holds is never asked again (Jeff: "Refuse at Settings save"), and its copies are cut to the column (users.territory 255, accounts.account_segment 100) — the Territories and Segments screens find their holders by the full name (TerritoriesDetail.jsx, AccountSegmentsDetail.jsx, AccountsTab.jsx), so a cut copy is missed; two held names sharing their first 255 characters would read as one. Before §0.335 such a copy was a 500. **No org holds one**: a read-only census of every settings row, 7 Dec (6 rows) — territories longest 18, segments none, SPIFFs 15, assignment rules none, industries 21, personas 19, teams 21; no plain-string entry (Low). Recommended: if one is ever filed, match by the cut (`fitText(name, COLUMN_MAX[…])`) on those screens.
  (b) **a saved report's and a deal's names are cut on the screen only**: the report's "(copy)" (ReportsTab.jsx) and a converted lead's deal name (LeadsTab.jsx) are cut where the screen builds them; saved-reports.mjs and opportunities.mjs write the name they are sent — these names are also typed, and the server cannot tell a built name from a typed one (a stated departure from "Cut it to fit … on the server"; Low). A typed name over its column is still a 500 there — (c)'s class.
  (c) ~~**a value a member types into a field the server also cuts as a copy is cut, not refused** (the second review, one skeptic of two): an account's Industry, Territory and Assign Rep and a contact's Buyer Persona are typeaheads with no maxLength (AccountRail.jsx, ContactRail.jsx), and the CSV imports send file cells to the same fields; §0.335 cuts them in accounts.mjs's and contacts.mjs's sanitize, because a copy of a held long list name lands there (Jeff: "Cut it to fit"). So 300 typed characters are stored as 255 with a 200 and no words (before §0.335: a 500, "may have been saved"). **Jeff's to decide.** Recommended: a maxLength on each such input (the column's), so a member cannot type past it, and the server's cut kept for copies; or refuse a value named anew over the column in words (400 naming the field, a held one never asked), as a member's name is.~~ — **DONE in §0.335 (Jeff, 7 Dec: "maxLength on the inputs, keep the server cut")**: each rail's typeahead holds the member to the column (`maxLength={COLUMN_MAX[…]}` — an account's Industry, Assign Rep and Territory, a contact's Assign Rep and Buyer Persona); the server's cut kept for copies (guide §18b166 rule 4). Still cut, not refused: a CSV import's file cell into those fields (the server cannot tell it from a copy; Low).
  (d) **an export run's typed name**: export-runs.mjs builds "Ad-hoc · <scope> · <date>" — the built half a few dozen characters — beside the name the screen sends, uncapped (named in THE GUARD's SCAN; Low). Recommended: with (c).
  (e) **a quote line's money too large for a job line**: quote-to-job.mjs writes each line's price into `decimal(10,2)` — a line over 99,999,999.99 fails the job whole (adjacent to §0.335, not text; Jeff: "All 19 text cases" — this one filed; Low). Recommended: refuse such a line at the quote's save, or say it at quote-to-job.
  (f) **THE GUARD's scan reads the shapes this codebase writes** (the reviews; each reproduced on made-up sources, none in a real file): a row built in another module (`taskFromAction`), by a sanitize(), from a parameter or read off a member (`row.title`) is not seen — those sites are pinned by SITES; nor a `let` written again after its declaration, a loop head, a destructured binding, a table imported under another name, or a cap longer than its column (`str(v, 500)` into a 255) (Low; the same limit as "Left by §0.331" (b)). Recommended: accept it — each shape is held by a self-test case once seen.
- **Left by §0.334** (6 Dec; its map — five finders, a completeness critic, two skeptics a finding — and its review; read in code): (a) **a document upload signs the content type its request names**: documents.mjs's upload-url takes `contentType` from the body (:306) and signs it into the presigned PUT (:325); only the file name's extension is checked (:308-309), so `x.pdf` sent as `text/html` or `image/svg+xml` is stored as that, and Preview asks for it inline (documentsStorage.js) — an HTML page on the file store's host for any teammate who previews it (not tried; Low). **Jeff, 6 Dec: "File it for later (Recommended)".** Recommended: sign the content type the extension names, never the body's; or serve every preview as an attachment.
  (b) **an automation's Fire webhook URL is not checked**: automations.mjs stores a rule's actions as sent and dispatch-automations.mjs posts the triggering record to `p.url` (:159) — no https, credentials or private-host check, unlike the audit stream's `validateDestination` (_auditPayload.mjs) and webhooks.mjs (Admin-written; Low). Recommended: the same check at save and before the fetch.
  (c) **mail recipients are not checked as one address**: an automation's blank To (a lead's email, str() only), a visit notice's contact email and a quote's billing contact (any text holding `@`, quote-email.mjs:124-132) reach Resend's `to` as one string with no `emailOrNull` — a stored `a@b.test,c@d.test` may reach two inboxes (not tried; the sender mails only where they could already; Low). Recommended: every recipient through `emailOrNull`. — **The automation's part DONE in §0.343**: every address a rule mails — typed, a lead's or the owner's — is `oneAddress` or skipped in words; a visit notice's contact email and a quote's billing contact still as filed, and `emailOrNull` is no one-address check (`a,b@c.co` passes it) — the Recommended now reads: through `oneAddress` ("Left by §0.343" (j)).
  (d) **the stored emails and phones are any text**: the web form's `EMAIL_RE` (webToLead.js:46) lets `?`, `&`, `%`, `,` and `#` through; contacts, leads and a member's own address (`PUT ?me`, any role) are trimmed only — every link to them is now encoded (§0.334), so what is left is the value itself (Low). Recommended: one address check where each is stored. — Since §0.343 a rule's email skips any such address (`oneAddress`); the stored value itself still as filed.
  (e) **an activity's type is free text**: activities.mjs stores `type` as sent (varchar 100); no list holds it — every print now escapes it (§0.334) (Low). Recommended: an org list of activity types, a type named anew one of it.
  (f) **THE GUARD of §0.329 accepts `escapeHtml` in an `href`**: tests/markup-escapes.test.mjs holds a value escaped for text, which does not make a URL safe (`javascript:` passes); send-email.mjs's internal handler hands a body's `url` / `statusUrl` into four templates' `href` — only a holder of INTERNAL_API_SECRET can call it, and every caller in the repo builds the URL itself (Low). Recommended: a URL context in the guard, and `webHref` (or an https check) on every href a template draws.
  (g) **a rule's Slack message on the org's own event auto-links a merged value**: §0.330's `verbatim: false` for an Admin's own links (Jeff, "All but rule messages") lets Slack link a contact's stored URL or email merged into it — Slack links only its own schemes (not tried; Low). Recommended: accept it, or escape merged values' link marks.
  (h) **a product's Delete sends its id unencoded**: useQuotes.js:189 `'/products?id=' + productId` — the one API URL under src/ that puts a stored id into the query raw; an id holding `&`, `#` or `+` deletes nothing and the answer says it did (Admin-only; Low). Recommended: `encodeURIComponent`, and a 404 when no row matched.
  (i) **the SDK cards link packages not known to be the product's**: ApiKeysDetail.jsx's SDK_LIST names `@accelerep/sdk`, `accelerep` on PyPI and RubyGems and `github.com/accelerep/go` with install commands; whether they exist or are Jeff's is not known — a third party could register a name the page tells an Admin to install (Low). Recommended: Jeff to confirm, else take the cards off or mark them planned.
  (j) **three print buttons say nothing when the browser blocks the window**: the history and deal-history Export PDF and the quote's Print a copy return quietly when `openPrint` answers null, as they did (`if (!win) return;`); only the report tab's Export PDF says "Allow popups to export PDF" (Low; older). Recommended: each says it beside its button.
  (k) **a backup restore keeps a LinkedIn address as filed, and the website is not refused**: the restore writes the rows it files (an Admin's own backup); the website is any text on every write (older rows hold every shape). Both are drawn as text when they are no web address (`webHref`), so neither is a link (Low). Recommended: accept it. (l) **a quote line's quantity can still overflow the job it makes**: the 999,999.99 cap fits the job's quantity column, not its total — `total_price` is `decimal(10,2)` (db/schema.ts), so a quantity near the cap times a large unit price fails the quote → job write; and a held quantity stored before §0.334 with more than two places (`0.30000000000000004`) is priced and printed as stored (§0.334's first review; read in code, not tried; Low). Recommended: refuse a line whose total passes the job's column at Save, and round a held quantity to two places where it is shown.
  (m) **a held discount that is a list or an object is refused again**: `samePercent` (quoteTotals.js) holds a stored value by number or by text, never a list or an object, so a line's `discountPct` stored as one before §0.242 (or a restore's) is asked again on every save of its quote and every new version — §0.334 held a quantity's by its JSON, the discount's is older (§0.334's first review; read in code; Low). Recommended: the same JSON hold in `samePercent`.
  (n) **THE GUARD of §0.334 reads by shape, and five shapes are its cost** (§0.334's third and fourth reviews; Low): a write of `.href`, `.src`, `.action` and the other link names on a data object is refused as a link (build the object with the key instead — a props object's keys are read only where it is handed); an `el[k]` write whose `k` is a parameter is not read (a const-held `k` is); a helper's answer wrapped in `useMemo` is not held (write the helper's call where the link lands); an event's `view` handed on is not a window by name (its `open` is still read as a window opened). And from the fourth review: Object.assign onto anything but a fresh object (`{}`, `new X()`) — an error a helper built (`Object.assign(saidError(…), { … })`) too — is read as an element's props, so a `data` or `action` field there, or a source held in a name, is refused (build the object first). Recommended: accept them; a new shape a screen needs is named with why.

- **Left by §0.333** (6 Dec; its two reviews, two skeptics a finding): (a) **what a `;`-splitting Excel does is modelled, never tried** — that a line break inside a quoted cell ends its record, that `""=1` after a `;` is read as an empty quoted start and then a formula, and which whitespace it sets aside before one (the guard looks past every whitespace but a line break) are each read in code or modelled; no Excel under a `;` locale was opened (Low). Recommended: when one is to hand, open one file holding `a;=1`, `a;""=1+1`, `x,"y;",=1`, a quoted cell with a line break then `=1`, and a first cell `-1` then `5+1`, and see each cell as text.
  (b) **a list separator other than `;` or `,`** — Windows lets a member set any character as the list separator (`|`, a tab is no case: a `.csv` is never split on one); a cell holding that character and then a formula's start is guarded at neither, as `;` was (read in code; Low — the `;` and the comma are the shipped defaults). Recommended: none unless a customer reports one.
- **Left by §0.332** (4 Dec; its map and its three reviews, two skeptics a finding; read in code): ~~(a) **a question for Jeff — a formula after a `;` inside a cell** (the third review; both skeptics upheld it): Excel opening a `.csv` splits it on the system list separator, a `;` in much of continental Europe. A cell `Bob;=HYPERLINK(…)` starts with neither a formula's start nor anything `csvCell` quotes, so it is written as typed, and that Excel reads `=HYPERLINK(…)` as a cell of its own — a formula (Medium for an org whose members' Excel splits on `;`; the writer's output reproduced, Excel under a `;` locale not tried). Read in code, not tried either: a line break inside a quoted cell ends the record for that Excel, which honours a quote only at a field's start, so a formula's start after it begins a line. Today such an Excel already reads each row as one column. Recommended: an apostrophe after every `;`, CR or LF inside a cell that a formula's start follows, taken off on import by the same question — it holds in every reader. Else a `sep=,` first line: Excel then splits on commas and the columns come right too, but other spreadsheets and the importers read it as a row. **Answered (Jeff, 4 Dec: "Apostrophe after semicolons (Recommended)")** — the Recommended above: an apostrophe after every `;`, CR or LF inside a cell that a formula's start follows, taken off on import by the same question; being built as §0.333. **§0.333's review asked (6 Dec): a row's first cell** — a `;`-splitting Excel starts a field at a line's start too, and there the field runs on across the commas into the next cell, so a Contacts row whose First Name is `-1` and Last Name `5+cmd|…` reads as one field `-1,5+cmd|…`, a formula, while "Leave plain numbers" writes `-1` as it is (a web-form visitor's name reaches Contacts on a Convert; read in code and modelled, Excel not tried). **Jeff, 6 Dec: "Guard signed first cell (Recommended)"** — a row's first cell that is a signed number alone (`-1`, `+5`) is written behind a `'` too and taken off on import; an unsigned number and every other column as they were (every export's first column is text: Settings → Data the row's id, Accounts, Contacts and Pipeline a name, the forecast ledger the rep, the Audit log its time, Settings → Users the first field ticked). Being built in §0.333.~~ — **DONE in §0.333 (BUILT 6 Dec; guide §18b164 rule 8)**: an apostrophe right after every `;`, CR or LF inside a cell that a formula's start follows — past whitespace other than a line break, apostrophes and double quotes (§0.333's first review: `x;"=1+1` got past), a number too — and before a row's first cell that is a signed number alone; each taken off on import by the same question (THE GUARD, tests/csv-cells.test.mjs SEMICOLON, FIRST CELL); what it leaves is "Left by §0.333".
  ~~(b) **the lead import names a refused row among the kept rows** (older; the third review): LeadImportModal's `Row ${i+2}: missing first and last name` counts the rows left after the blank ones are dropped, so a file with a blank line names the row above the one to fix — the account, contact, deal and member import names the file's row (`row` from `parseCsv`, §0.215) (Low). Recommended: carry each record's `row`, as CsvImportModal does.~~ — **DONE in §0.337 (BUILT 7 Dec; guide §18b168)**: each row by its row in the file (`planLeadImport`), a repeat and a known lead named.
  ~~(c) **Settings → Users → Export says what it does not do**: "Exports are logged in the audit trail. Files are available for download immediately and expire after 7 days." — the file is made in the browser, no audit row is written and nothing expires (UsersDetail.jsx; Low). Recommended: say what it does, or write the audit row.~~ — **DONE in §0.337 (BUILT 7 Dec; guide §18b168)**: every browser export writes its audit row first, and the card says what happens.
  ~~(d) **four of its fields always export empty**: Phone, Title, Last active (ticked by default) and Joined — `cellsOf` answers none of them (Low). Recommended: fill them from the member's row, or take them off the list.~~ — **DONE in §0.337 (BUILT 7 Dec; guide §18b168)**: Phone, Title and Joined filled, Last active taken off.
  (e) **two dev scripts keep their own CSV code**: scripts/make-fixtures.mjs (`toCsv`, the delete-gate fixtures) and scripts/audit-colors.mjs (`docs/design/color-audit.csv`, every cell quoted) — the guard scans src/ and netlify/functions only (Low; neither ships).
  (f) **an uploaded `.csv` document is served as uploaded**: a member's own file in Documents (DocumentUploadRail, documents.mjs) is stored and handed back byte for byte — never written or read by the app, so a formula in it stays (Low). Recommended: none unless the app comes to show its cells.
  (g) **an export schedule stores a format nothing runs**: export-schedules.mjs keeps a schedule and its `format`, and no scheduled function runs one (netlify.toml) — Settings → Data's schedules are kept, never sent (Low).
  (h) **what the guard's scan does not see**: a list joined on `', '` is no mark (sixty files join a sentence so — a writer joining its cells that way is held only by the file it makes); a server writer that names no `.csv` or `text/csv` and makes no Blob (its content type computed) would go unseen, as would a reader of pasted text that takes no file (Low).
  ~~(i) **Settings → Data names its file by the UTC day**: export-runs.mjs names an ad-hoc run and its file by `new Date().toISOString().split('T')[0]` (:108, :145) — after 6 pm Central a run made today is named tomorrow, against the member's-day rule (`dayOf`, CLAUDE.md) (Low). Recommended: the screen sends its own day, as the tabs' exports name theirs by `todayLocal`.~~ — **DONE in §0.337 (BUILT 7 Dec; guide §18b168)**: the run and file named by the day the screen sends, within one of the server's.
  ~~(j) **no export writes a byte-order mark**: every CSV is UTF-8 with no BOM, which Excel on Windows reads in the system code page — an accented name shows garbled (read in code; not opened in Excel; Low). Recommended: a leading byte-order mark (U+FEFF) on the screens' files, which an import's `readAsText` drops as it decodes (by the Encoding spec; not tried here).~~ — **DONE in §0.337 (BUILT 7 Dec; guide §18b168)**: every CSV file carries the mark first — `csvFile` in the browser, `BYTE_ORDER_MARK` on export-runs' payload; every importer reads by `readCsvFile`, a file not UTF-8 refused in words.
- **Left by §0.331** (4 Dec; its five reviews, two skeptics a finding; read in code): ~~(a) **a rule-made task's title can pass its column**: `tasks.title` is `varchar(500)` (db/schema.ts); `taskFromAction` caps the author's title at 500 before it is merged (`str(p.title, 500)`), so the fields it reads in can carry it past, and the default `Follow up — ${subject}` is not capped at all — a long record name fails the task's insert (older than §0.331; Low). Recommended: cut the title to 500 after the merge and the default alike. **Queued (Jeff, 6 Dec): §1 item 7, batch 2; mapped 7 Dec as a class, Jeff's answers in §1 item 7.2.**~~ — **DONE in §0.335 (BUILT 7 Dec; guide §18b166)**: the title cut to its column at the write (dispatch-automations.mjs `fitColumn(tasks.title, …)`), the default and the merged alike.
  (b) **the guard reads the shapes this codebase writes, not every shape JavaScript allows** (the fourth and fifth reviews; each reproduced on made-up sources, none in a real file): WIRING's scan does not follow a name a nested function declaration or an object method closes over as a thunk; a const shadowed in a nested block is read as the outer one; a binding chain is pinned only by its wrappers, not by every name between; a class-form pattern whose namespace text is held outside a same-file const, or flags not written as text, is read as written; makers other than `useCallback`, `memo` and `forwardRef` are not known; names across files are keyed by the wrapper's name alone (held unique). A new expander written in another of these shapes would pass (Low; the same limit as "Left by §0.329" (m)). Recommended: accept it — each review's shapes are held by a self-test case once seen.
- **Left by §0.330** (4 Dec; its two reviews, two skeptics a finding; read in code): (a) **a question for Jeff — a visitor's words still reach a rule message Slack parses, past the lead**: "from outside" is known by the lead's id alone (`lead_web_`, `fromWebForm`), and nothing after the lead carries it. A Convert makes the deal through the ordinary deals POST seeded with the visitor's typed name and company, the client dropping the lead link before it sends (`fromLeadId`, useOpportunities.js:206), so the deal's `opportunity.created` (opportunities.mjs:472), its stage moves, wins and losses (:870) and the hourly job's five deal events (pipeline-alerts.mjs:338-502) post a rule's message as the org's own; likewise a task a rule makes on a web-form lead's event (its title the visitor's name by default) — its `task.completed` (tasks.mjs:178) and `task.overdue` (pipeline-alerts.mjs:557). The map showed this before Jeff chose "All but rule messages" (4 Dec); it stands only in a rule message an Admin wrote with a merge field naming the visitor's words, the rest of each post verbatim (Low). Closing it needs a mark that outlives the lead — an additive nullable origin column on the deal (dev and prod share the database), or an id mark on a rule-made task (`task_auto_web_…`, read as `fromWebForm` reads a lead) — Jeff's call.
  ~~(b) **a visitor's `{{field}}` is expanded by a rule's default text** (older than §0.330; found by its review): a rule left with no subject, message or task title splices the record's name into its default first — `Automation: ${eventSubject(data)}` (dispatch-automations.mjs:141, :179), `Follow up — ${subject}` (automationEvents.js:310) — and then `renderMerge` runs over the result, so a web-form visitor who types `{{score}} {{assigned_to}} {{owner_id}}` as their name has each field read in — on the form's own `lead.created` the org's score of them, its id and status (lead-intake.mjs stores no rep, :198-199), and on a later event of that lead, a Convert among them, its rep and the rep's app id too. A send_email left with no To on a lead event goes to the lead's own address (`mailRecipient`), so that subject is mailed to the visitor (Medium: the org's internal fields to an outside reader; a rule's own text is merged once and never re-read). Recommended: merge the template alone and splice the record's name in after, pinned by a test whose name is `{{score}}` — Jeff's call. **Answered (Jeff, 4 Dec: "Fix the {{field}} leak")** — a rule's own text is merged, its default text never: being built as §0.331, the map of every merge-field expander deciding the rest of the class.~~ — **DONE in §0.331 (BUILT 4 Dec; guide §18b163)**: a rule's own subject, body, message and task title are merged once (`mergedOr`, src/utils/automationEvents.js), a default — the record's words spliced in — sent as built, so a visitor's `{{score}}` reaches them as typed; every merge-field expander, every function handing one its own parameter and every `{{` fill named (THE GUARD, tests/merge-once.test.mjs); what it leaves is "Left by §0.331".
  ~~(c) **the Admin's Slack test can say `verbatim: false`**: send-slack.mjs's POST hands the body's `blocks` to the sender, and `slackVerbatim` keeps any object that says false — the one way past the rule besides a rule message, an Admin's own channel and words (Low; extends "Left by §0.329" (e), whose fix — post the test template alone — closes both).~~ — **DONE in §0.336 (BUILT 7 Dec; guide §18b167)**: no block of a request's is posted; a body naming `blocks` is refused.
  (d) **a stranger's formatting still renders**: `verbatim: true` stops links and mentions, not mrkdwn — a visitor's `*`, `_`, `~`, backticks and a leading `>` still bold, strike, quote and fence their own words in every post (Low; extends "Left by §0.329" (d) from reports to every post). Recommended: accept it, or break those marks in text from outside with a zero-width joiner.
  (e) **"from outside" is the web form alone**: a lead a member types or imports from a CSV is the org's own, whatever stranger's words it holds, and posts with a rule message parsed; a member's create naming a `lead_web_` id posts as the org's own and only its Convert is read as written (Low; said in webToLead.js and guide §18b162). Email-inbound's activities carry outside text that reaches no Slack post today.
  (f) **Slack's own rendering is not tried**: the rule is held by unit tests of the blocks the sender hands Slack (Jeff, 4 Dec: "No, docs and unit tests"); whether Slack links or mentions nothing in a `verbatim: true` object is its documentation's word, not seen in a workspace (Low). One post to a test workspace would settle it, if Jeff wants it.
  (g) **outbound webhooks carry a visitor's fields as data**: the org's outbound webhooks (lead-intake.mjs's `dispatchWebhook`) and a rule's webhook action (dispatch-automations.mjs:152-167, `JSON.stringify({ event, org_id, data })`) send a web-form lead's fields to whatever URL an Admin names — a Slack Workflow Builder trigger among them — past `sendSlack`, so no verbatim applies; what the receiver does with a bare URL or `@here` is the receiver's (Low; JSON is data, not markup, and the lead's `lead_web_` id names its origin).
- **Left by §0.329** (3 Dec; its map and its review; read in code): ~~(a) **the screens' print windows write two values raw**: the quote's print copy writes `<td>${li.quantity || 1}</td>` (QuotesTab.jsx:136) — a line's quantity as stored, which quotes.mjs does not check is a number — and Reports' history print writes an activity type no label names as `${lbl}` (ReportsTab.jsx:5849, :5853), every other cell through `esc` (Low; client side, the member's own window). Recommended: `esc` each, and a quantity refused unless a number.~~ — **DONE in §0.334 (BUILT 6 Dec; guide §18b165 rules 1, 2, 5)**: every print page through printWindow.js, every value escaped, under a policy that runs no script; a line's quantity priced on every document and refused named anew.
  ~~(b) **`mailto:` links take a stored address as typed**: `mailtoHref` (src/utils/emailTemplates.js:90), ContactsTab.jsx:271, ReportsTab.jsx:6265 and :6630 put an email into `mailto:` unencoded, and contacts.mjs stores any email — `a@b.test?bcc=x@y.test` opens the rep's draft with a Bcc they can see (Low). Recommended: encode the address part, or refuse an email holding `?`, `&` or a space where it is stored.~~ — **DONE in §0.334 (BUILT 6 Dec; guide §18b165 rule 3)**: every `mailto:` and `tel:` from a stored value through `mailtoHref` / `telHref` (src/utils/linkHrefs.js), the address encoded but its `@`; what is stored is left as it is ("Left by §0.334" (d)).
  ~~(c) **a question for Jeff — Slack still parses escaped text**: no mrkdwn text object sets `verbatim: true`, so Slack may still link a bare URL ("https://evil.test" typed in the web form is a link in the org's channel) and, by its docs, parse some plain mentions (`@here`) — not tried against a live workspace. `verbatim: true` on every object carrying a typed value stops it, and stops linking a deal note's own URLs too (Low). **Answered (Jeff, 4 Dec: "3" — of: keep links clickable everywhere; `verbatim: true` everywhere; split it):** `verbatim: true` only on the text objects that carry text from outside the org (a web-form lead's fields first — the map of every post decides the rest), so a stranger's bare URL or `@here` is never a link or a mention; a post built from the org's own members' text keeps its links clickable. **Then the map (4 Dec; every Slack post's 57 text objects against every outside write, two skeptics a group, none refuted) found no post carries a deal note — the only member text that can want a link is an Admin's rule message — and that a visitor's words reach deal alerts through a Convert and task alerts through a rule-made task, with no origin stored; asked again, Jeff, 4 Dec: "All but rule messages (Recommended)"** — `verbatim: true` on every Slack mrkdwn text object but an automation rule's message section on a member's own event; **"Yes, verbatim the whole post"** — a rule's post for a web-form lead is verbatim whole, the Admin's words too; **"Keep their name in it"** — the top-level text (a string, which verbatim cannot reach) keeps the visitor's escaped name; **"No, docs and unit tests"** — no live post; Slack's own rendering filed as unverified. **The review found a rep's Convert of a web-form lead (its id `lead_web_…`, lead-intake's) posted a "Lead converted" rule's message with Slack's parsing — a member's act, yet a post for a web-form lead; asked, Jeff, 4 Dec: "Verbatim it (Recommended)"** — that post is read as written whole too.~~ — **DONE in §0.330 (BUILT 4 Dec; guide §18b162)**: the one sender marks every Slack mrkdwn text object `verbatim: true` (`slackVerbatim`) but an automation rule's message section on an event of the org's own; a web-form lead's events — the form's `lead.created` and a rep's Convert of it, known by its id (`lead_web_`) — read as written whole; THE GUARD tests/slack-verbatim.test.mjs; what it leaves is "Left by §0.330".
  (d) **a typed ``` closes a report's code block**: escapeMrkdwn leaves backticks, so a cell holding three of them ends the block early and the rest renders as mrkdwn — formatting only, no mention or link (Low).
  ~~(e) **the Admin's Slack test passes its own text and blocks**: send-slack.mjs's POST handler sends `text || slackTemplates.test({}).text` and `blocks` from the body as given (:479-489); the app's one caller sends only a webhook — an Admin can post any mrkdwn, `<!channel>` included, to their own org's channel (Low). Recommended: post the test template alone.~~ — **DONE in §0.336 (BUILT 7 Dec; guide §18b167)**: the test posts its template alone; a body naming `text`, `blocks` or `type` is refused naming it.
  (f) **what the guard does not hold**: SLACK and EMAIL render each template once, so a branch the poisoned fields never take (quoteWaiting's first send, quoteDecided's approved, the Slack digest's at-risk count) is held by SCAN alone on the email side, and on the Slack side by nothing but WIRING, which asks only that a post is built by a template SLACK runs; the inline mails (the digests, the win-chance mail, the quote email) are never rendered; the screens' own HTML (src/ outside src/utils) is not scanned (Low).
  ~~(g) **an export's CSV writes a cell as typed**: export-runs.mjs `rowsToCsv` quotes a comma, a quote or a line break but nothing else — a lead or account name beginning `=`, `+`, `-` or `@` is a formula when the file is opened in a spreadsheet (Low; the other CSV writers not read). Recommended: a leading `'` on such a cell, one rule for every CSV the app writes. **Answered (Jeff, 4 Dec: "CSV formula guard (Recommended)" — picked as the next batch, of: the CSV formula guard; the Slack test posting its template alone; the task title cap; the print windows and `mailto:`)** — one rule for every CSV the app writes, server and screens, held by a guard: being built as §0.332, the map of every CSV writer deciding the rest. **The map (4 Dec; five finders, two skeptics each, a completeness critic) found four CSV writers, each with its own cell escape and none guarding a formula** — Settings → Data's export (export-runs.mjs `rowsToCsv`, Admin only, the leads scope a web-form visitor's fields), the tabs' one writer (App.jsx `exportToCSV`: Accounts, Contacts, Pipeline, the forecast ledger), the Audit log's (AuditDetail.jsx `downloadEvents`, Admin and Manager; a web-form lead's audit row names the visitor) and Settings → Users' (UsersDetail.jsx, which doubles no quote) — and four CSV readers (CsvImportModal, LeadImportModal with its paste, Pain points, Territories), each trimming a cell and none stripping an apostrophe; and three older faults: the deal, account and contact import drops a doubled quote inside a cell (CsvImportModal.jsx :212 collapses it, :236 reads the one left as a toggle, so a comma after it splits the cell), Settings → Data writes every timestamp in literal quote marks (a Date through `JSON.stringify`), and Settings → Users' XLSX and JSON write the same CSV text under that ending. **Asked, Jeff, 4 Dec: "Strip it on import (Recommended)"** — a cell starting with `=`, `+`, `-`, `@`, a tab or a carriage return is written with a leading `'`, and every importer takes one leading `'` off where what follows is such a cell, through the same module; **"Leave plain numbers (Recommended)"** — a cell that is a number alone (a sign, digits, decimals) is written as it is, so a negative amount stays a number; **"CSV only (Recommended)"** — Settings → Users' Export offers CSV alone; **"Fix both here (Recommended)"** — the import's doubled quote and the export's quoted timestamps are fixed in §0.332, each with a red test first.~~ — **DONE in §0.332 (BUILT 4 Dec; guide §18b164)**: every CSV the app writes or reads goes through src/utils/csvCells.js — a cell that, its whitespace and apostrophes set aside, starts with `=`, `+`, `-` or `@` and is not a number alone is written behind a `'`, which every importer takes off; one parser for the four importers (a doubled quote one quote; a stray or unclosed quote the character); Settings → Data's timestamps their instants; Settings → Users → Export CSV alone (THE GUARD, tests/csv-cells.test.mjs); a tab or CR before plain text is set aside as whitespace, not guarded (§0.332 Corrections); what it leaves is "Left by §0.332".
  (h) **the Slack digest template**: nothing calls `slackTemplates.digest` (Low; its header, past Slack's 150, is cut by the sender since the second review).
  (i) **`slackTableText`'s edges** (the second review): a first line longer than the block keeps nothing but the cut's words — no header, no table — and a length under the words' own 24 is exceeded; no caller reaches either (each passes 2,994) and no test pins them (Low). Recommended: the header line cut by `cutMrkdwn` when nothing else fits, and a floor on the length.
  (j) **the Slack cuts say nothing**: a web-form lead's name, company or message, a rule's message or context line, and any text `fitSlackBlocks` cuts end mid-text with no mark — only the report's table says "… the rest is in the app" (Low). Recommended: end a cut text with "…".
  (k) **an escape is held wherever it lands**: SCAN asks that an escape is there, not that it suits the place — `escapeHtml` inside a `<script>` or `<style>` body, or as an `href` a `javascript:` URL could fill, passes (whether any such place reads a typed value was not read across the server; Low). Recommended: flag an escape inside a script or style body, and an `href` or `src` not built by `appLink` or a named URL helper.
  (l) **a value imported from another file is not read there** (the third review): SCAN holds a name by its binding in its own file — an imported constant spliced into HTML is NAMED (lead-intake.mjs's HONEYPOT_FIELD), and an imported one holding markup beside a raw value is not known as markup, so a `HEAD + name` with HEAD imported is no piece (whether a real file splices an imported markup constant was not read across the server; Low). Recommended: resolve an import to its module's exported const when that module is under the scan.
  (m) **the guard reads the shapes the server writes, not every shape JavaScript allows** (the fourth and fifth reviews; each reproduced on made-up sources, none in a real file): SCAN does not follow markup through a destructured parameter, a literal's member written by `+=`, an array's element read by index, optional chaining, a spread or `.call` argument, a callback's element parameter (`xs.forEach((x) => …)`), an alias made by `Object.assign`, or a getter or a method of its own rewriting a const object through `this`; nor `concat` or `join` building a tag whose name is a value (a `+` chain and a template are asked). WIRING does not see a mailer writing its argument through `arguments[0]`, a Slack post's blocks pushed to through a spread copy (a shallow one), `emailTemplates` or `slackTemplates` rewritten elsewhere, a sender re-exported by another module or loaded by `createRequire` or a path `resolvePath` does not normalise, a tagged template's own output taken as held html, a `__proto__` key in a mail's object, or a direct `eval` (Low; the guard is a reading of the code as written — a new shape is a new place to look). Recommended: when a file starts using one of these, extend the guard by that shape with its self-test, as each review did.
- **Left by §0.328** (3 Dec; its map and its review; read in code; Jeff, 3 Dec: file them, the digest fixed): (a) **Home's "Worth your attention → See all" opens a board without the deals Home listed**: Home counts every pipeline since §0.328, the button only switches to the Pipeline tab, and the board shows the pipeline picked — a stalled deal in another pipeline is on Home and not on the board, neither screen saying why (Low; the cards each open their deal). Sales Manager's "Pipeline" / "Their pipeline" buttons (SalesManagerTab.jsx:1391, :1636) likewise, older. Recommended: the press names the pipeline it opens, or opens the board on every pipeline — Jeff's call.
  (b) **a question for Jeff — Reports cannot be cut to one pipeline**: before §0.328 the Filter pick narrowed every Reports figure, unnamed — the only way to read one pipeline's funnel or win rate; the report builder has no Pipeline dimension or filter (reportQuery.js OPP_DIMS, the `where` allowlist; the prompt readers). Recommended: a Pipeline dimension and filter over `pipelineReader` (Low; UKG has three).
  (c) **which deals are a rep's, four ways**: Home `!o.salesRep || o.salesRep === currentUser` (an unassigned deal counts as every rep's, now from every pipeline), Reports `(o.salesRep || o.assignedTo) === rep`, Sales Manager `o.salesRep === rep.name || o.assignedTo === rep.name` (one deal can count for two reps), the digest `o.ownerId === rep.id`; Home's quota card sums the quarter itself (HomeTab.jsx:411-422) where Sales Manager and the digest read `quarterAttainment`; its bar caps the percent at 100. Recommended: one rule, by owner id, then Home on `quarterAttainment` (Medium) — **IN PROGRESS** (§1 item 8; B1, the rule and THE GUARD, built 13 Dec, §0.349).
  (d) **the digest's attainment is quarter to date against the whole quarter**: early in a quarter every rep with a plan reads near 0% — 25 health points off, "N reps need attention" up, "⚠️ Team quota attainment averaging X%" on the first Mondays; Sales Manager uses the same thresholds. The column names the quarter since §0.328. Recommended: pace it against the quarter gone (`period.daysLeft`), or say "to date" in the insight — Jeff's call (Low). The digest also decides open and won by the literal 'Closed Won' / 'Closed Lost' (digest.mjs, pipeline-alerts.mjs), and reads `profile.managedReps` and `profile.alertTime`, which nothing writes (older, §0.159).
  (e) **Reports' periods and sums differ from Sales Manager's**: its Period filter dates a deal by `forecastedCloseDate || createdDate` (ReportsTab.jsx:236, reportQuery.js:282), so a won deal counts in a quarter by its forecast date; the Pipeline ring's and the leaderboard's Closed add `implementationCost`; "Quota pacing" sums every member's quota, no slice and no role; Template t1's "Your commits this month" has no window and is not the caller's alone for an Admin or Manager (Low).
  (f) **an emailed report is not the one on screen**: report-deliveries.mjs runs a Manager owner's report over the whole org (their screen, their team), none of Reports' slices; a template report (t1-t6) can be delivered — `deliverReport` does not check `templateId` (Low).
  (g) **Sales Manager's words**: the team bar prints "Commit to date {commit} of {quota} · {pct}%" where the percent is closed over quota (SalesManagerTab.jsx:1256, :1312); Coaching's red flags say "in this period" over all-time deals (:1414-1435); Today → Stuck Deals is not narrowed to `visibleReps` (:1560) (Low).
  (h) **dead code and house rules seen**: `getKpiColor` is called by nothing (Settings → KPI thresholds' Attainment colours nothing); QuotaRepCard.jsx, the Viewing bar and SliceDropdown are never drawn, and App's `totalRevenue` / `avgRevenue` (the board's pipeline only) are read by nothing; AccountsTab.jsx:848 defines `Lane` inside a component and ReportsTab.jsx's SavedReportsTab's Template components (PanelD, SecHdrD, KpiD, StageChipD) likewise — CLAUDE.md's module-scope rule; Accounts and Contacts match deals to an account by name (AccountsTab.jsx:49, ContactsTab.jsx:381); Export PDF uses `alert()` (ReportsTab.jsx:471) (Low).
  ~~(i) **the digests put member names in their HTML unescaped** (older; §0.328's second review): digest.mjs greets `Hi ${user.name}` and `Hi ${mgr.name}` and draws each rep's `${r.name}` with no escaping — a member named `<img …>` puts markup in another member's mail, within one org (a name is written by the org's own members). The helper is there (`esc`, src/utils/customerNotifications.js, send-email.mjs's `escHtml`). Recommended: a class-wide scan of every email that draws a member's or record's name, each escaped, the scan committed as a test (Medium).~~ — **DONE in §0.329 (BUILT 3 Dec; guide §18b161)** (Jeff, 3 Dec: "Escape names in emails"): as a class — every value every server mail writes into its HTML (and `<title>`), and every Slack post into its mrkdwn, escaped by src/utils/escapeMarkup.js; the scan committed (tests/markup-escapes.test.mjs); what it leaves is "Left by §0.329".
- ~~**One customer for one CRM account is read, then written** (§0.214; read
  in code): dispatch-customers.mjs asks for another customer of the account
  before its insert, with no index under it, so two creates at one instant
  can both pass (quote-to-job.mjs's create is read, then written, the same
  way); merge.mjs (:233) moves a merged-away account's customer onto the
  survivor whether it has one or not; and an Admin's backup restore inserts
  the file's customers by their ids with no such check (backup.mjs's
  `upsertChunked`), so a restored customer can land on an account another
  customer now holds. An index (unique on org and
  account, where an account is set) would close the race but make such a
  merge fail. Jeff decides; quote -> job and the placeholder refuse a deal
  two customers stand for either way. **Jeff, 1 Dec: "Block duplicate customers"** — asked to choose
  among the remaining Next-up items, with: a database rule that makes a second customer for one account
  impossible, a merge that would make one refused with a clear message, and a read-only check first that
  no duplicates exist today. Being built in the next batch.~~ — **DONE in §0.318 (BUILT 1 Dec; guide §18b151)**: the index `dispatch_customers_org_account_uq` stands under every write (built by db/apply-dispatch-customer-account.mjs — on the TEST database 1 Dec; the APP database 2 Dec, after the production ship), each write saying its refusal in words; a merge leaving two refused before its batch; a restore putting such a customer back without the link, said. The read-only check of 1 Dec: no account with two customers. Left by it: "Left by §0.318", below.
- **Left by §0.318** (1 Dec; its review; read in code): (a) ~~owed, Jeff's word: the index on the APP database~~ — **DONE 2 Dec** (Jeff, 2 Dec: "Yes, build it"): built at 16:48:10 UTC, read back unique and valid, no account with two customers; as filed — after §0.318 ships to production (master) — **SHIPPED 2 Dec, the forty-eighth ship: owed now**; then `node --env-file=.env db/apply-dispatch-customer-account.mjs` (checks only; 1 Dec it found no account with two customers), then `--apply`. Until then the APP database has no index and the writes keep §0.214's check before them (High once shipped); (b) a customer linked between a restore's read of this org's customers and its insert is skipped by the index, counted "already here" (the review: refuted 2/2 as a silent drop — it is said, as every unique conflict of a restore is; an Admin-only race) (Low); (c) dispatch-customer.itest still seeds D_RES and its quote, unused since I1 was rewritten (nit).
- **A rep's Dispatch screen may find a deal's account where the server finds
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
- **A New Job retry with a changed address leaves the first location** (§0.214's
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
- ~~**The "no new customer" hold is the screen's, from a won deal's placeholder
  alone** (§0.214, Jeff 29 Oct: "No new customer"; its ninth review, read in
  code): New Job holds a deal two customers stand for only when it opened
  from that deal's placeholder (`refusedDeal`). The same deal picked by hand
  in Linked Opportunity (from + New job, a plan visit, or another deal's
  placeholder) is not held, and a typed new name makes a customer for it;
  dispatch-jobs.mjs checks only that the deal is live. quote -> job refuses
  the same deal (409). Recommended: the job save (or New Job on any deal
  picked) asks the deal's customers by `customerForDeal`, as quote -> job does.
  **Jeff, 1 Dec: "Check job saves on the server"** — asked to choose the next item, with: the server makes the
  check quote -> job already makes on a job saved by hand for a won deal, refusing with a clear message. Being
  built in the next batch. **And (Jeff, 1 Dec: "Pick one of them")** — asked what a job for a won deal two
  customers stand for may do: it saves only naming one of the deal's own customers; a new or unrelated customer
  is refused — on the screen before any customer is made, and on the server (not quote -> job's refuse-every-job).~~ — **DONE in §0.319 (BUILT 1 Dec; guide §18b152)**: dispatch-jobs.mjs's create and edit hold a job for such a deal to one of its customers (409 `code: 'dealCustomers'`, over the org's every customer and account); New Job asks the server's hold (`GET ?dealCustomers=`) as soon as a deal is on its form, the field reading it, and Save asks again at every press — refused in its words before any customer is made. Left by it: "Left by §0.319", below.
- **Left by §0.319** (1 Dec; its two reviews; read in code): (a) two edits of one job at once — one naming its customer, one its deal — can each pass the check against the job as read and together store a pair the rule refuses (officeWrite's WHERE holds the seen status, time and crew, not the deal or the customer); no screen sends either key on an edit (Low); (b) a hold that appears between a Save's own ask and its job POST (a second customer linked or made for the deal in that instant) lets the Save make its customer before the server refuses the job, 409 in its words — that answer becomes the field's hold; the customer made stays (Low).
- **A deal's account text can differ from its account's name, and rule 2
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
- **quote -> job says "linked to no account" for a deal on a merged-away
  account whose merge chain leads nowhere** (§0.214's tenth review): the
  words fit a deleted account; for a broken chain they should say the
  account was merged and its survivor is gone.
- **Technician mode loads four lists TechnicianView never shows.**
  §0.172 (c).
- **DispatchTab's job-template note** calls `equipmentIds` FK ids; they are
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
- **Dispatch load errors show only the status code,** not the server's
  message. As recorded.
- **CrewBuilderView's `unscheduledJobs` / `scheduledJobs`** are computed and
  never read. §0.118, as recorded.
- **Deletes leave Dispatch's links dangling** (§0.201's map, 14 Oct; read in
  code). A technician delete (API only — no screen offers it) leaves its
  jobs' crews, vehicles, units, customers' preferred technician and time
  off naming it — its scheduled jobs then vanish from the day board; a
  vehicle or unit delete clears nothing; a plan delete refuses only while a
  customer holds it, not a job or a plan visit; a job delete leaves units
  checked out to it (no screen checks a unit in). Since §0.201 a link held
  is never asked again (E3), so such strays stay until changed.
  Recommended: refuse a technician delete while jobs or blocks name them,
  and count jobs and visits in the plan delete's refusal. Jeff decides.
- **The app's own job writes store co-tech and reserved-unit lists as jsonb
  strings** (guide §18b62.4 unapplied; dispatch-jobs POST and PUT; the
  restore stores lists since §0.201). Every reader parses both.
- **Backups carry no Dispatch** (§0.201's map): the export writes no
  Dispatch section; the restore takes technicians, vehicles, equipment,
  customers, locations, jobs, line items and history from a hand-built
  file, never plans, plan visits or time off — so a restored job's or
  customer's plan is cleared wherever this org lacks it. Whether backups
  carry Dispatch is its own item.
- **A re-POST of a job with a partial body resets what it leaves out**
  (§0.201's map; no longer latent — since §0.263 New Job sends its held id
  again after an answer that proved nothing; §4.8, §0.289's found (1)): the
  create is a full-row upsert. **Answered in §0.290 (BUILT 23 Nov)**: the
  create writes nothing over a job it finds.
- **A customer's plan that names no plan still counts as covered for
  renewals** (`renewalState`, planVisits.js): its renewal alert runs on the
  default lead.
- **A re-POST of an existing plan rebuilds the whole plan** (§0.223's map,
  R1): the plans create is a full-row upsert, so a hand-made POST of a
  plan's id resets every term it leaves out; the plan
  form keeps its id after an answer that proved nothing (§0.263), so it
  re-POSTs too. The class: the five Dispatch creates §0.290 left (§4.8).
  **Answered in §0.291 (BUILT 23 Nov)**: the create writes nothing over a
  plan it finds.
- **A plan's visit template id is varchar(50)** (§0.223's map, R2): a list
  entry whose id runs over 50 characters is a 500 on save; screen ids are
  18. Low.
- **A deleted job template or type leaves plans naming it** (§0.223's map,
  R4; held under Q3): the Dispatch tab then says "This plan has no visit
  template" for a deleted one (DispatchTab.jsx:5690). With 4b-4's delete
  guards. Low.
- **The plans DELETE counts only customers** (§0.223's map, R5): jobs
  (`servicePlanId`) and plan visits (`plan_id`) hold a plan too, so a
  delete can orphan them. Low.
- **Nothing reads a plan's covered job types or discount** (§0.223's map,
  R7): the plan form's "Anything else bills at the discount below" is not
  kept by any billing. Jeff's call whether to build it.
- **Dispatch's other jsonb lists are still written as JSON text** (§0.223,
  JD2's class): a job's co-technicians and reserved units, a customer's
  lists (dispatch-jobs.mjs, dispatch-customers.mjs) — read back as lists
  through drizzle; guide §18b62 rule 4 says store the list. Low.
- **Smaller, from §0.201's map:** ~~Settings → Service plans' seed from legacy
  tiers derives `plan_legacy_<tier>` ids, so a second org's seed of a tier
  another org seeded is refused ("That plan id is already in use.")~~ —
  DONE in §0.223 (random ids; committed `a1de400`, pushed to dev 2 Nov; SHIPPED 4 Nov, the forty-fourth ship); ~~a
  re-run of Settings → Vehicles & equipment's legacy import resets an
  imported row's technician, holder and status (a full-row upsert)~~ —
  fixed in §0.243 (10 Nov; committed `94b5729`, pushed to dev 11 Nov;
  SHIPPED 16 Nov, the forty-sixth ship; guide §18b125 rule 7): a press
  sends only the rows the tables do not hold; the
  crew builder prints a technician's vehicle id, not its name; the
  technician↔vehicle pairing is kept twice
  (`dispatch_vehicles.assigned_tech_id` and
  `dispatch_technicians.assigned_vehicle_id`), nothing keeping them in
  step; the restore stores Tier-1 rows' `ownerId` and a merged record's
  `mergedIntoId` as the file has them (decide with the restore's other
  questions).
- **Older, seen by §0.201's third re-check** (read in code): the Dispatch
  sub-tab buttons leave the Technicians form with no unsaved-changes
  prompt, and a save's answer is lost if the user leaves mid-save; a
  working-hours save from the week view, landing after a technician was
  opened in Technicians, leaves that draft stale — its next save sends the
  old week. (The discard prompt's confirm button read "Delete" —
  confirmDiscard passed danger; since §0.231 it says Discard / Keep
  editing, through `showConfirm`'s fourth argument.) Any other danger confirm still
  read "Delete" whatever it did (ModalLayer.jsx:847 — re-read 4 Nov) — since
  §0.272 each names its own button, THE GUARD in tests/house-dialogs.test.mjs. Also
  (the Dispatch reader, 4 Nov; not re-read): Jobs has no unsaved-changes
  guard at all — a list pick or a sub-tab switch drops an unsaved job edit.
- **Work Schedules' time-off Delete has no confirm** (the Dispatch reader,
  4 Nov; re-read): "Delete" in Mark unavailable / Edit time off
  (DispatchTab.jsx:5164) sends it at once (`deleteBlock` :6309). Still
  so after §0.246 (11 Nov), whose Delete says a refusal in the server's
  words and keeps the dialog open; beside Export's (§4.3) and Vehicles
  and equipment's (below) deletes with no confirm.
- **The technician's field view defines a component inside a component**
  (4 Nov; re-read): `Section` (DispatchTab.jsx:5367) inside
  `TechnicianView` (:5351) draws each `TechJobCard`; any re-render — a
  job's busy flag set mid-save (:6261) — remounts every card, so typed
  notes, an open card and the card's own error are lost (read from code,
  not seen). Module scope, as the house rule says.
- **A job made from a taxed quote shows its value with the tax once invoiced** (§0.241, 10 Nov; by design, noted): a new invoice takes its quote's rate (R7), and the job's `invoice_amount` mirrors the invoice's total (`mirrorForJob`, src/utils/invoices.js:251), so the Dispatch board's value for such a job includes the tax while the quote's and the deal's figures stay pre-tax. Noted so the two are not read as a mismatch; no change recommended.
- **Two Import presses at once can still overwrite** (§0.243's review, 10 Nov; read in code): each press of Settings → Vehicles & equipment's "Import from the old settings list" plans against its own read made at the press (`readHeld`, DispatchVehiclesDetail.jsx:208), so with two presses at once — two tabs or two members — and an edit landing between one's POST and the other's, the second can send a row the table has come to hold, and the POST (a designed upsert, §0.201) replaces the edit. The fix needs an endpoint change (a create that refuses a held id) the design ruled out. Low. **Answered in §0.291 (BUILT 23 Nov)**: the two POSTs are creates — a row the table has come to hold is answered `idInUse`, nothing written, and counted already in the tables.
- **Duplicate ids in the old Dispatch lists** (§0.243's build, 10 Nov; read in code; as before §0.243): two old entries with one id — or both with none, `imp_undefined` — plan two rows of one id (src/utils/legacyDispatchImport.js:23, :39); the second POST replaces the first, and the count says 2 where 1 is made. How the old entries' ids were made: not read (no screen in src writes the old lists now — a grep, 10 Nov). Low. **Answered in §0.291 (BUILT 23 Nov)**: the second is not sent and is said; left: with the first already in the tables, nothing is said of the second (§4.8).
- **A Technician's filtered read over-counts the import card** (§0.243's build, 10 Nov; read in code): a Technician's read of the vehicles is filtered to their own and those on their jobs (dispatch-vehicles.mjs:63-70), so for one the card would count rows another holds as missing; their POSTs are refused by the dispatch gate, said since §0.243 in its words. Whether a Technician reaches this panel: not read. Low.
- **A technicians read that failed shows assigned technicians as none** (§0.243's re-check, 10 Nov; read in code): with the technicians read apart since §0.243, a failed read leaves their names unknown, and the vehicle and equipment tables show "—" for an assigned technician (DispatchVehiclesDetail.jsx:507, :563) — which reads as unassigned — and the vehicle form's picker "— Unassigned —" (:112); a save keeps the stored id, which the draft holds. The page's banner says why. Low.
- **Vehicles and equipment Delete with no confirm** (the refusal sweep's OUT, §0.245, 11 Nov; from the design's map, not re-read): Settings → Vehicles & equipment's Delete (DispatchVehiclesDetail.jsx:134, :192) deletes at once — as Export's (§4.3). Recommended: App's confirm. Low.
- **`jobsDuringBlock` may include completed jobs in the unassign list** (the refusal sweep's OUT, §0.245, 11 Nov; not read): the design names it as a possibility only — whether a completed job can be in the list time off unassigns was not read. Read it with the sweep's Part 6 (`saveBlock`'s unassign failures). Low. **§0.246 (11 Nov — Part 6's build; read in code):** still not read; the build found the list is built from `jobsWithBridge`, so a won-deal placeholder job may be in it too — its unassign PUT refused, and since §0.246 that refusal named on Dispatch's banner by the job's title. Not verified in a browser.
- **Time off has no one-save-at-a-time lock** (§0.246, 11 Nov — Part 6's build; read in code): leaving Work Schedules and coming back while a time-off save is out remounts the dialog not busy, so a second save can start while the first's unassigns are still going out; since §0.246 the second's words on the banner are added after the first's, never written over. A lock would need new words a member sees — Jeff's call. Low.
- **`recordVisit` treats a 200 with no `visit` as a refusal** (the refusal sweep's OUT, §0.245, 11 Nov; the design's read): it says "(HTTP 200)" (DispatchTab.jsx:5612-5614); the sweep's Part 11 replaces the words; whether such an answer can happen was not read. Low.
- **Property types: the last type's title, and an orphan type added back** (§0.247, 12 Nov — review fix 3's verifier; read in code; older or harmless): with one type left, its disabled × still reads "In use by customers — reassign them first" whatever its use; a type customer records use but the list does not hold, added back by "Add it back", is removable while in use ("3 in use" beside an active Remove) — removing it only undoes the draft's Add, but the comment saying a draft-only type is on no customer record is wrong for it; `DEFAULT_PROPERTY_TYPES` count as stored when nothing is saved (the cautious choice, as customer records carry those ids). Recommended: the last row's title says it is the last; the orphan's row keeps its usage words. Low.
- **Crews' "+ Add member" stays pressable while the technicians are unread** (§0.247, 12 Nov — the review, refuted as a defect: the reason is said beside it; read in code): the picker is hidden under `showAddMember && !techsError`, so a press shows nothing while the Members card says "The technicians could not be read — <why>". Recommended: the button disabled with a title while `techsError` stands. Low.
- **Service plans keeps its last list beside a failed Refresh** (§0.248, 12 Nov — the pane check; read in code; older): `load` sets its error and leaves `plans` and `customers` as they were, so a Refresh that fails draws the last read's rows under "Service plans did not load — …" (a first load that fails draws none; "No service plans yet." waits on the error since §0.248). The rows can still be opened and saved by id. Low.
- **New Job's form keeps a dropped account after a customer create** (§0.248, 12 Nov — the review fixer's note; read in code; not verified): `setNewJobForm`'s `accountId: createdCust?.accountId || custAccountId || ''` falls back to the account typed when the server's answer names none, also when the create's 404 dropped it — the job itself carries the account as sent. Open question: whether the form's copy is ever sent again. Low. **Done in §0.290 (BUILT 23 Nov)**: the form takes the made customer's account, none when it was dropped; the copy was sent again — the next press's job account, and it made a second job.

### 4.5 Notifications, email and digests

- **Fixed in §0.303 (BUILT 26 Nov; guide §18b146 — each org's own last two open stages, read once per org, a failed read that org's momentum alone).** **The momentum alert leaves out two stages by name** (§0.299's map and reviews, 25 Nov; read in code; older): pipeline-alerts.mjs's signal 4 skips a deal in "Negotiation/Review" or "Contracts" — the app's own last two open stages. An org whose stages are its own is alerted of deals already in its last ones, its momentum automations with them. The job reads no settings; it needs each org's list (src/utils/stages.js `commitStagesOf`). Named in tests/stages.test.mjs. Low to Medium.
- **Fixed in §0.303 (BUILT 26 Nov; guide §18b146 — `ownAct` by app id, all four events; a move another made, `movedByAnother`).** **A member is texted about their own act** (§0.252–§0.255's dev check as Karen, 17 Nov; read in code; older than those batches): netlify/functions/mention-sms.mjs texts the record's owner for `dealAssigned`, `stageChanged`, `dealClosedWon` and `taskAssigned` (:80-131) with no check that the owner is the caller — a rep who creates their own deal (src/hooks/useOpportunities.js:209-211 sends `dealAssigned` for every create naming a rep), moves its stage or gives themself a task is texted "{their name} assigned you…" once their SMS and mentions are on. Guide §18b123 rule 5: a member is not told of their own act, by owner id. The caller is `auth.userId`, a Clerk id; the owner is an app id, so the caller's app id must be resolved, `!!` both sides. Observed on dev 17 Nov: Karen's create of her own deal sent the request; whether a text went was not read (her SMS settings; Twilio is recorded as not configured, §2.1). Recommended: skip when the owner is the caller, by app id, with a test. Low while SMS is off.
- **Left by §0.311** (26 Nov; its map and review; read in code; none fixed): (a) Netlify's retry of the alert job's 500 sends again what its ledger row did not record (logAlert keeps its own catch, uncounted) — a deal signal whole: the rep's email and text, the Slack post, the org's rules (a second task, a field written again) and the manager's copy; a renewal email or Slack post; an overdue task's rules — and, by Jeff's rule 6, whatever the retry's own ledger read cannot find; a read that fails every hour (a column the database lacks) makes every hour a 500, retried twice (Low) — **since §0.348** no one retries the alert job's 500 (a background run); its retry is the next pass, 15 minutes on, sending only what the ledger has not recorded, and a ledger row that fails to write is counted and said (`unrecorded`, a 500); (b) ~~`smsSent` counts every text tried — trySendSms swallows a failure and an invalid number (older; Low)~~ — **fixed in §0.348**: a text is counted sent only when sent; one that may have gone is counted apart (`mayNotHaveGone.texts`); (c) the renewal ledger row is written for a recipient whose preference is off — the alert decided, not sent (older; by design as written; Low).
- **Left by §0.310** (26 Nov; its map and review; read in code; none fixed): (a) **done 26 Nov (Jeff: "Yes") — applied and read back on the APP database, before any push**: the APP database apply — db/apply-digest-sends.mjs on NETLIFY_DATABASE_URL (checks only, then `--apply`), Jeff's go (guide §18c; until then every digest's record read throws: no digest goes, the run a 500 in each hour where a digest would go — no one mailed twice); (b) a digest whose record cannot be written after its email went goes again on a rerun of that hour — a Netlify retry of a 500 (Low; the write keeps its own catch, guide §18b138 rule 3); (c) the hour a member fires (localHourToUtc) is an exact hour off a whole-hour offset: a half-hour zone fires half an hour late (Kolkata 08:00 at 08:30 — the local time is read as its hour alone), and a zone's skipped hour on a spring-forward day never fires (Chicago 02:00); its comment's "correctly handles DST and half-hour offsets" is not so; and it reads the wall clock, not the run's `now` — the same instant on a scheduled run, but a test that hands in an instant cannot move the offset. The fall-back day's second firing is now held by the record (older; read in code and run in node by the map; Low). (d) the Monday team digest counts each rep's overdue tasks by the run's UTC date, while its record holds the Admin's or Manager's own date — whose day counts there (the rep's or the manager's) is a choice (older but for the record; Low).
- **Left by §0.309** (26 Nov; its two reviews; read in code; none fixed): (a) **fixed in §0.310 (BUILT 26 Nov; Jeff, 26 Nov: "A" — the record first; the table on the APP database 26 Nov, Jeff: "Yes")**: **Jeff's decision — the digest's failed reads** (with §0.292 (c), below): digest.mjs reads each member's tasks and deals with no catch of its own — one member's failed read ends the run (a 500), so every member after them, in every org, and that Monday's team digests get nothing that hour, and a member is served only in their own digest hour. Its team digest logs a failed read and answers 200. The digest keeps no record of what it sent, and Netlify retries a 500 (state §0.101), so the members mailed before the failure are mailed again. Built and taken out of §0.309 (each member on its own, the run a 500 — the retry would have mailed every member served that hour again). Options: (A) a record of each member's digest sent today (additive, nullable — a table or a column), then each member on its own and the run a 500, a retry sending nothing twice; (B) each member on its own, the failures counted in the answer but the run a 200 — no retry, the Jobs tile "ok" over a failed read (against guide §18b138 rule 4, by Jeff's word); (C) as now. Recommended (A). (b) **fixed in §0.310 (`String(digestTime)`, both loops)**: a member's digest time stored as a non-zero number, an object or a list throws outside any catch of its own (`digestTime.split`, digest.mjs; the self-edit stores it unchecked — users.mjs sanitize, _selfProfile.mjs) and ends the run (its outer catch, a 500) for everyone after them, the team digests too (older; read in code, not run; Low). (c) a report delivered whose stamp then fails is sent again on the next run inside its 15-minute window, and on Netlify's retries of the 500 (older but for the retries; Low); a quote reminder whose audit row failed to write likewise goes again (writeAudit keeps its own catch, guide §18b138 rule 3).
- **Left by §0.307** (26 Nov; its map and reviews; read in code; none fixed): (a) **the deactivated assignee fixed in §0.308 (BUILT 26 Nov; Jeff, 26 Nov: "B" — the record's owner while active, else unassigned, said on the run); its "with it" still open**: **Jeff's decision — a rule's picked assignee who is deactivated** (§0.305 (c)): the engine gives them the task (dispatch-automations.mjs create_task, by id through the 30 s roster, or by a typed name) — it alerts no one (no popup, no bell) and is listed only for an Admin, a Manager or a Dispatcher. Built and taken out in §0.307: owned only while active, else unassigned and said — but an unassigned task is listed for every member who reads tasks (Sales Reps included, not Technicians) and pops up and rings the bell for each (tasks.mjs GET `!r.ownerId || …`; src/utils/taskAlerts.js `alertsMe`), reps who cannot see the deal included. Options: (A) unassigned and said, listed for and alerting every member who reads tasks; (B) the record's owner while active (the blank Assign-to's rule, §0.305), else unassigned; (C) as now, the deactivated member's. With it — **still open after §0.308**: an id that is no member here falls to the name path (§0.126) — whoever bears the name gets the task (Low); (b) the typed-name path resolves through the 30 s cached roster and never checks the name on the row it owns by — a rename in another instance can give the task to the member who had the name; the task keeps the typed spelling (older; Low); (c) an automation's merge fields `{{sales_rep}}` and `{{assigned_to}}` print the name the record carries — in its Slack message, emails and task titles (automationEvents.js dealEventData; the Admin picks the field; Low); (d) overdue-task ledger rows are judged "ignored" (recommendation-log.mjs checkResolved's default) and counted in the member's Recommendation report — judge them by completion, or leave them out as the renewal rows are (Low).
- **Left by §0.306** (26 Nov; its map and review; read in code; none fixed): (a) the hourly signals' weekly dedup is now keyed by the owner's name as it is — a member's rename lets each signal on their deals fire once more inside the week (before, a change of the name the deal carried did; with §0.305 (d) and §4.5's recommendation-log item — an owner id column, additive, Jeff's go; Low); (b) **fixed in §0.307 (BUILT 26 Nov; the task text too)**: the overdue-task signal still asks its assignee an address (`!assignee?.email`), though it sends no email — the rules engine alone (Low; harmless while every member holds one); (c) the renewal notices' recipients are pinned in text only — the integration suite seeds no agreements (test gap; Low).
- **Left by §0.305** (26 Nov; its map and review; read in code; none fixed): (a) **fixed in §0.307 (BUILT 26 Nov)**: Slack's post names the deal's stored Sales Rep on its Rep line (a renamed owner's old name; Low); (b) a blank-To automation on a stage move doubles the deal's own stage email to the owner — as it did by name (Low; the Admin's rule is the switch); (c) — **fixed in §0.308 (Jeff: "B")**, **taken out of §0.307 for Jeff's decision: "Left by §0.307" (a)** — a rule's picked member is given the task whatever their status — a deactivated member too (older; Low); (d) the hourly signals' weekly dedup is keyed by the rep's name: after a rename one can fire again inside the week (with §4.5's recommendation-log item; Low).
- **Left by §0.304** (26 Nov; its map and reviews; read in code; none fixed): (a) **fixed in §0.305 (BUILT 26 Nov)**: an automation's email with no To goes to the deal's rep, the assignee of a lead with no address of its own, or a task's assignee, found by NAME (dispatch-automations.mjs `repEmail`), and a task rule's default assignee is that name — owner_id is in every payload, unread (Low to Medium); (b) the recommendation log keys a rep by name: after a rename they lose their rows, and a member who takes the old name reads the deals' signals (recommendation-log.mjs's rep scope; Low to Medium; an owner id column, additive, would fix it); (c) Slack names the deal's Sales Rep as the mover where the caller's name is not known (send-slack.mjs) — **fixed in §0.305** — the quote PDF prints the deal's stored Sales Rep (a name before a rename) — **fixed in §0.305** — the public API's `?rep=` matches the text, and the alert job skips an owned deal with no Sales Rep name and greets by it (Low) — **the alert job's part fixed in §0.306**; (d) a single save that lands as an insert — the deal deleted between its read and its write — makes it again with no owner (opportunities.mjs, the upsert's insert half; read in code, not run; Low); (e) **fixed in §0.306 (BUILT 26 Nov)**: a placeholder address is not skipped by the alert job and the digests (Low).
- **Left by §0.303** (26 Nov; its map and reviews; read in code; none fixed): (a) **fixed in §0.304 (BUILT 26 Nov; guide §18b147)**: **the deal emails find their rep by display name** (opportunities.mjs `getRepUser`: `users.name = deal.salesRep`), and the note email decides "their own" by name: after a member's rename, or with two members of one name, the email goes to whoever bears the name, or to nobody (Medium); (b) a Sales Rep's handoff of a task or a deal to a teammate is never texted — mention-sms refuses the caller as not the record's owner any more (403); only an Admin's or a Manager's handoff texts (Low to Medium; nothing records who assigned a record); (c) the stage and win texts are sent from the deal window alone: a drag on the board, the Lost dialog and an import send none, where the emails go from the server for the drag and the Lost dialog (an import sends no stage email either, only the Slack summary) (older; Low); (d) an org with two open stages or fewer gets no momentum alert — none of its stages is short of its last two (by design of the rule; Low); (e) the gate matrix's own-record text requests answer 200 whether or not the own-act skip fires (its fake owner has texts off) — held by the unit pins and the integration suite (Low); (f) the other jobs that decide by an org's settings read them their own way: **quote-reminders.mjs's per-org read has no catch, so one org's failed read skips every org after it — fixed in §0.309 (BUILT 26 Nov): each org on its own, the run a 500**; report-deliveries.mjs and score-leads-batch.mjs read the row directly; sendSlackToOrg reads it for every alert (older; Low to Medium); (g) a stage text whose last move has no author id (before §0.239, or by a caller with no member row) is still reported as the caller's after a save that moved nothing (Low).
- **A Sales Rep's emailed report reads only their own rows, not the rows
  their screens ran it over** (the cleanup batch's design, 18 Oct, P40a;
  re-read 23 Oct; read in code, not run): `loadReportData` reads the
  whole org when `canSeeAll(owner?.role)`, else only the rows whose
  `ownerId` is the owner's (`eq(table.ownerId, owner.id)`) — deals,
  accounts, leads and activities alike (report-deliveries.mjs:65-71); the
  scheduled run (:163) and Send now (saved-reports.mjs:118) both come
  through it. A rep's GETs hand them more: their own and every unassigned
  account and activity (`!r.ownerId || r.ownerId === callerId`,
  accounts.mjs:208, activities.mjs:108); unassigned leads while
  `unassignedLeadsVisibleToReps` is on (ON when absent, leads.mjs:36,
  :114-116); unassigned deals while `unassignedDealsVisibleToReps` is on
  (OFF when absent, _dealAccess.mjs:24; `dealVisibleTo`,
  src/utils/roles.js:78-89). Home's pinned report runs over those lists
  (HomeTab.jsx:192). The builder's preview (ReportsTab.jsx:2391) runs
  over the app's accounts (:2109) but over the tab's own scope for the
  rest (:2110-2118): the deals, leads and activities whose rep NAME is
  the rep's (`oppInScope`, `leadInScope`, `actInScope`, :143-175), so an
  unassigned one with no rep name is out of it too — the two screens'
  difference is filed (§3.5, Reports: "a pinned report on Home uses the
  app's visibility, the tab its own scope"). So a rep's email can count
  fewer accounts than both screens, and fewer leads, activities and
  deals than Home. ~~For any role it can also count more deals than
  either: both screens hold only the active pipeline's
  (`visibleOpportunities`, App.jsx:834-838), the email every pipeline's
  (`runReport` filters by no pipeline; no line here names it).~~ (Since
  §0.328 both screens count every pipeline the caller may see,
  `visibleAllPipelines`, as the email does.) Yet
  report-deliveries.mjs:96-97 says "the table sent is the picture the
  builder showed", and state §0.135 (ACCELEREP_CURRENT_STATE.md:5863)
  calls the own-only read "the server's rule". It also asks `canSeeAll`
  (the write authority) where the GETs ask `crmReadScope`
  (roles.js:56-60): an owner who became a Dispatcher is sent their own
  rows, not the org's; one who became a Technician, their own rows where
  the GETs give none (both reached only by a role change — neither role
  can save a report, `requireWrite`, _roleGate.mjs:58-72; not run). And
  a Manager whose reps are named on their row is sent every deal, where
  the deals GET gives those reps' and the ones with no rep
  (roles.js:86-87). Recommended: read each table by its GET's rule for
  the owner (`crmReadScope`; `dealVisibleTo` with the owner's context;
  the leads switch) through one helper the GETs and the job both call;
  ask Jeff whether the email should also follow the tab's name scope and
  the active pipeline; with it, update the pins at
  tests/report-delivery.test.mjs:173-174 and THE GUARD's entry for this
  file (tests/merged-away-lists.test.mjs:1471).
- **Home's "On Your Plate" and greeting counts, and the phone's Tasks badge,
  count the whole org's tasks for an Admin** (§0.200's map, read in code;
  Jeff, 13 Oct: "File them"). Home reads `visibleTasks` — for an Admin every
  task of the org, for a Manager the Viewing bar's scope — and says "N
  overdue · N on your plate today"; the phone's bottom-nav Tasks badge counts
  overdue `visibleTasks` (App.jsx; since §0.354 under the Viewing slice the
  rep's own, what the Tasks tab shows). The desktop header's Tasks and mention
  badges (AppHeader's `overdueTaskCount`, `mentionCount`) are never passed by
  App, so they never draw. Recommended: count the member's own and nobody's
  (`alertsMe`, guide §18b93) where the words say "your", and wire or remove
  the desktop badges.
- **No screen sets a task reminder** (§0.200's review, read in code; Jeff,
  13 Oct: "File it for later"). The reminder popup fires on a task's
  `reminderDate` and `reminderTime`; the window that set them (TaskModal) is
  gone, and no rail, form, import or job writes them — only a direct API
  write or an older row (none open, SELECT 13 Oct). §0.200's reminder rules
  are proven by tests/task-alerts.test.mjs and a pane check on made-up rows.
  Decide: a reminder field on the task rail, or retire the popup. With it:
  the server's task text fires at the due time (`task-reminders.mjs`), the
  popup at the reminder time; and a Technician's own tasks never pop up (the
  tasks GET returns a Technician none) while the text reaches them.
- **The bell's deal entries go to an Admin or Dispatcher for every deal of
  the org** (stale, closing within 7 days, close date passed; a Manager's
  the org's or their reps') — the class §0.200 closed for tasks; and in a
  switch's own commit, when another of the bell's inputs changes with the
  switch (a profile answer landing then), its deal and coaching entries are
  made from the last org's lists for one render: the badge's count only
  (§0.200's review, read in code; its task entries ask each row's org). A
  task entry does nothing when clicked (only a deal entry switches tabs).
  Recommended: decide whose deals alert whom, and ask each deal and note row
  its org.
- **A task popup's dismissal or snooze lives in the page's memory only**: a
  reload pops everything still due again, and an org switch forgets them
  (§0.200 keeps it so — Jeff: "Forget on a switch" for the reminder's
  snooze and queue). Read 13 Oct.
- **The members' email templates write names into their HTML unescaped**
  (§0.237, read in send-email.mjs, 9 Nov): `${dealName}`, `${account}`, a
  comment's text and the like go into the HTML as typed; the quote
  templates escape theirs (`escHtml`). A deal named with markup renders it
  in a member's inbox. Recommended: escape every field, as the quote
  templates do.
- **A report delivery's "Open in Accelerep →" opens the front page, not the
  report** (§0.237's map): it names no saved report, and the app has no
  reader for one. Wants a `report` kind (src/utils/appLinks.js) and the
  Reports tab opening a saved report.
- **Fixed in §0.240 (10 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide §18b123).** **A message link's notice is the five-second toast** (§0.237's browser
  check): "That deal isn't available to you" shows at load and goes after
  five seconds, often under the overdue-task reminder — a member who looks
  away misses it. And it carries the undo toast's ✓, so a refusal reads as
  done (§0.238's dev check, 10 Nov: "✓ That link is for an organization
  you're not a member of.").
- **Fixed in §0.240 (10 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide §18b123).** **A member's deal email names who acted by their Clerk id** (§0.238's dev
  check, 10 Nov): "Hi Jeff RussellAdmin, user_3ASC6O… updated the stage on
  one of your deals." The deal PUT hands the stage email `changedBy:
  userId`, the close email `closedBy: userId` and the update email
  `updatedBy: userId` — Clerk's id (opportunities.mjs:640, 651, 666); the
  Slack post beside them names the mover (`getCallerName`, :692).
  Recommended: the caller's name, as Slack's — with §4.2's "compares the
  rep's name to the caller's Clerk id" (the same `userId`, :659).
- **Three stored `createdBy` columns hold a Clerk id** (§0.240's map): `audit-stream.mjs:72`, `automations.mjs:93`, `webhooks.mjs:190`, and Dispatch's status changes (`dispatch-jobs.mjs` `recordStatusChange(..., userId)` as `changedBy`). No screen shows them today (Automations resolves `triggeredBy` by `recordName`). Recommended: the member's app id where one is stored, before any screen reads them. Low. **Since §0.250 (14 Nov — the batch's map, its house-rules check; read in code; older): the house's maker is two things — one rule wanted.** A member NAME: products, quotes and deals (`createdBy`, from `getCallerName` — a deal's single create from `resolveCaller` since §0.292 — none when it names none), saved reports' and documents' `ownerName` (documents.mjs:348 falls back to 'Unknown'), Dispatch's schedule blocks (dispatch-schedule-blocks.mjs:115). A CLERK id: export schedules (export-schedules.mjs:65), GDPR requests (export-dsr.mjs:97), Dispatch jobs (dispatch-jobs.mjs:383), quote-to-job (quote-to-job.mjs:179), invoices (invoices.mjs:170), API keys (api-keys.mjs:80), and the three above. And a settings list's, from the screen: a quote template's Duplicate stamps `createdBy` / `createdByName` from a mock member (`CURRENT_USER`, "Bea Chen", src/Tabs/settings/quoting/QuoteTemplatesDetail.jsx:22, :1249), saved with the org's `quoteTemplates` (the docs check; §3.2's Quote templates item names the invented defaults, not this stamp). A name goes stale on a rename (§4.6); a Clerk id is not the app's identity (CLAUDE.md: `users.id` is app-owned). Recommended: one rule for a stored maker — the member's app id (`usr_…`), its name read live where it is shown (as saved reports since §0.250, by the Clerk id they already hold) — decided once, then a batch per table. Low.
- **The Notifications tab files "Maintenance agreement expiring (Dispatch)"
  under "Quote alerts".** §0.158.
- ~~**The Monday team digest's Attainment reads "—" for every rep.**~~ —
  **DONE in §0.328 (BUILT 3 Dec; guide §18b160 rules 2-3)**: the quarter's
  wins by close day against that quarter of the plan in the org's fiscal
  year (`quarterAttainment`, one rule with Sales Manager's); a rep with no
  plan for it still reads "—"; the column names the quarter.
  - ~~It reads quota fields from the row's top level; they live in `profile`.~~
  - ~~Since §0.203 a quota is a plan per fiscal year (`profile.quotaPlans`):
    the fix reads `quotaPlanOf` for the quarter's fiscal year, from the
    org's own start (`fiscalStartOf`), and says "No quota set" for none.~~
  - Still open ("Left by §0.328" (d)): the jobs also read `profile.managedReps` and `profile.alertTime`, which
    nothing writes.
  - Source: §0.159; re-read 7 Oct.
- **The Slack digest template has no caller.** §0.187 (d).
- **The Tasks tab's mention dot never clears.** `feedLastRead` has no writer.
  §0.174 (d).
- **Imported leads fire no `lead.created` webhook or automation.** If that
  matters, it needs a batched dispatch. As recorded.
- **Fixed in §0.241 (10 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide §18b124).** **A quote's email shows every line as 1 × list price** (the 4b-2 map, 15
  Oct; read in code, not run — customers see it). quote-email.mjs reads
  `li.qty` and `li.unitPrice`, which no line stores (a line holds
  `quantity`, `listPrice` and `discountPct` — QuotesTab.jsx), so each
  emailed line reads quantity 1 at list price, its discount ignored, beside
  the quote's real total. The fix reads a line as QuotesTab's calcLineTotals
  does.
- **The `spiff.claimed` webhook is offered and never sent** (webhooks.mjs;
  WebhooksDetail.jsx — the 4b-2 map): spiff-claims.mjs never calls
  dispatchWebhook, as opportunities.mjs does for deals. A subscriber gets
  nothing.
- **Coaching notes: a lost answer makes a note twice; a late success closes another dialog** (the refusal sweep's OUT, §0.245, 11 Nov; from the design's map): a note whose answer was lost is re-sent with a new id, so it can be made twice; a late success closes whichever coaching dialog is open by then. The sweep's Part 7 says the network rejects; these two are not in it. Low. **More reachable since §0.246 (11 Nov — Part 7's build; read in code):** an add that landed with an answer that could not be read now says "Its answer could not be read." and keeps the dialog open, so a second Send makes the note again with a new id. Both still so.
- **The coaching notes' load failure reads "(The server returned 502.)."** (§0.246, 11 Nov — the batch's own; read in code): Home's "Notes from your manager" and Sales Manager's "Recent coaching" say "Coaching notes couldn't be loaded (<why>). Reload the page to try again.", and `readRefusal`'s fallback words end in a full stop, so the brackets close after a full stop — doubled punctuation. Recommended: drop the reason's trailing full stop inside the brackets, as `notFreedWords` does (§0.246's review). Low.
- **A coaching note's second Delete after a maybe-Delete says "Not deleted — Not found"** (§0.249, 13 Nov — the last pass's verifier (F4); read in code): after a Delete answered with anything that proves nothing ("The coaching note may have been deleted — reload the page to see whether it was: …"), the note stays in the list — useCoachingNotes drops it only on ok; a second × gets coaching-notes.mjs's worded 404 'Not found', which proves the note gone, but `noteNotDeleted` (SalesManagerTab.jsx) reads any worded 4xx as the server's own refusal — "Not deleted — Not found" — and the gone note stays drawn until a reload. The Audit log's Remove treats its worded 404 as gone (`destGone`, "The destination was already removed."). Recommended: the same here — a worded 404 drops the note and says it was already deleted. Low.
- **A deactivated member's scheduled report still runs over their scope and says "saved by" them** (§0.250, 14 Nov — the reports mapper and builder; read in code; older): report-deliveries.mjs's `ownerOf` reads the report's owner on its org's roster by Clerk id (`eq(users.clerkUserId, row.ownerId)`) and never asks `active`, so a deactivated member's schedule keeps running — read over their scope (`loadReportData(row.orgId, owner)`) and sent "saved by <their name>" (the email, send-email.mjs `reportDelivery`; Slack, `slackBlocksForReport`) — where the recipients are read active only (`recipientsOf`). Recommended: a schedule whose owner is not active is not sent, and the run says why, as for an owner not on the roster ("The report's owner is not on this workspace's roster."). Low.

### 4.6 Security, roles and audit (all within one org unless stated)

- **Left by §0.293** (23 Nov; read in code; none fixed):
  (a) **the site's `ANTHROPIC_API_KEY` is read by nothing** once §0.293 is on prod (**SHIPPED 2 Dec, the forty-eighth ship: owed now**): Jeff removes it from both Netlify sites and retires the key in Anthropic's Console after that ship, never before (prod's code reads it until then) (Jeff's);
  (b) **real UKG's AI stops at the prod ship** (**SHIPPED 2 Dec, the forty-eighth ship: stopped now**) until an Admin adds its key (Settings → Features & AI); Accelerep QA's stops at the push to dev, and `org_3B8LhD…`'s where the site it is used on gets this (Jeff's);
  (c) users.mjs `flatten` hides only `@placeholder.local`: a member with no address in Clerk reads as `<id>@no-email.invalid` on the members' screens, and the mail to members that asks only for an address (digest.mjs, pipeline-alerts.mjs among those the record check named; not every sender read) is sent to either placeholder — **digest.mjs and pipeline-alerts.mjs fixed in §0.306** (`reachable`, over `isPlaceholderEmail`) — read each sender, then one rule, `isPlaceholderEmail` (Low; pre-existing);
  (d) no screen calls quote-email.mjs (the API only), and the profile page cannot edit an email (it is Clerk's), so the refusal's "must be added" is done in Clerk and by an Admin's sync — where a screen first calls it, its words should say so (Low);
  (e) a rep's "Explain this deal" is offered with no key installed and answers the words; hiding it would need the settings a stale window holds to be right (by design, Low).
- **Left by §0.298** (24 Nov; its map and reviews; read in code or run on the real handler with the database faked; pre-existing; none fixed):
  (a) settings.mjs's GET answers the web form's token (webToLead.token) to every role; backup.mjs calls it a credential, and it is made to stand in a public page — **a question for Jeff** with §0.288 (a) and (b) (Low);
  (b) email-inbound.mjs's GET answers the org's email-logging address to every role, a technician's too (Low);
  (c) quote-email.mjs's fallback recipient is a contact found by name over the whole org's contacts, not by the deal's contact ids — a rep's answer names a contact their lists may withhold, and mails them (Low to Medium) — **fixed in §0.314 (BUILT 30 Nov: the deal's primary contact, by its link first, only one the caller may read)**;
  (d) accounts.mjs's single PUT, where it moves an account, answers the account and site of every deal it lifted, and the new tier of every account below it that the move re-tiered, whoever owns them (Low);
  (e) opportunities.mjs's PUT by id and a deal's note answer an unassigned deal whole where the org hides unassigned deals from reps, and ai-score by id explains one (its win chance answered): the list, a deal's quotes, document links, SPIFF claims and the scores an activity hands back ask the read rule (dealVisibleTo); these three ask the write rule alone, which takes an unassigned row (Low);
  (f) lead-requests.mjs's POST tells a lead a rep's list withholds apart from none (409 "already assigned" / 404); its GET answers a Dispatcher, who reads the whole CRM, none but their own (Low);
  (g) recommendation-log.mjs's GET with a `days` that is no number is a 500: the date it makes is invalid and drizzle throws as it builds the statement, before anything reaches the database (a hand-made address; Low);
  (h) a documents answer carries `storageKey`, which no screen needs to draw a list (a URL is asked for by id and signed; Low);
  (i) a Dispatcher reads every SPIFF claim on a deal the org still has, as they read every deal (guide §18b45; one with no deal, or whose deal was deleted, only where it names them) — the house rule as written; say if pay should be less (Low);
  (j) 221 statements in 51 files (220 since §0.299, 222 since §0.310, 221 since §0.314 — quote-email.mjs's contacts read reached) are reached by no request of the gate matrix (merge.mjs 64; each file's count in tests/gates/rows.mjs, UNREACHED): the reads, updates and deletes among them are held by the static scan of their own where or join, or named there, not by their SQL; the inserts and the raw executes by neither half of row-matrix (Low).
- **Left by §0.315** (1 Dec; its two reviews; read in code; none fixed): (a) after a call lands the tab takes its own figure onto the rep, not the row the server answers (`{ user }`, the calls as stored) — another Manager's call made since shows only after a reload, and the ledger's team totals and its export read the tab's copy until then (older — the tab never read the calls back; `saveUser` returns true and never reads a landed body, pinned so by the refusal sweep) (Low); (b) a call's quarter is any `\d{4}-Q[1-4]` — `?quotas=true` holds its year to this one ±2 (`quotaYearAllowed`), the call has no window, so a script of an Admin's or a Manager's could store quarters no ledger shows (their own org only) (Low); (c) the 400 for a request naming no figure says `field: 'commit'` — no screen sends it (nit); (d) a tab from before §0.205 sent the rep's whole row with its calls — it is not the 2-key body the 409 catches, so it answers 200 and its call is kept out by `keepQuotaPlans`, unsaid (a tab six weeks old; nit); (e) `saveUser` (SalesManagerTab.jsx) keeps its general name and `(user, label, who)` while it now sends only to `?forecast=true` — its one caller is `saveForecastCall`; renaming it moves six pins (nit); (f) src/components/QuotaRepCard.jsx is imported nowhere — dead code with an `updateRepField` prop of its own (older; nit).
- **Left by §0.314** (30 Nov; its map and review; read in code; none fixed): (a) a contact marked Do Not Contact (`contacts.doNotContact` — stored by contacts.mjs, carried by a merge, checked by no send) still gets a quote sent with no billing email when they are the deal's primary contact (older — the name match before §0.314 never checked it either) — **answered, by design: the send goes (Jeff, 30 Nov: "yes, send a quote to a do not contact"); nothing to build**; (b) the billing contact itself (`quote.billingContact`, "Name <email>" or an address) is free text from the quote, mailed as written, never checked against the org's contacts, nor through `emailOrNull` (a placeholder address is mailed, where the fallback recipient's must reach someone); no screen edits it (QuotesTab only shows and copies it), so the 422's "add a billing contact email" is done through the quotes API, as the send itself is (§0.293 (d)) (older; by design as written; Low).
- **Left by §0.292's map and reviews** (23 Nov; read in code by two skeptics each unless said; pre-existing unless said; none fixed):
  (a) **pipeline-alerts.mjs wasRecentlyAlerted and task-reminders.mjs wasReminderSent answer a failed ledger read as "not sent"** (stated in both as a choice: "fail open" until §0.293, whose comments name Jeff's answer). The deal signals then email, text and post the rep again, write a second ledger row (Reports → Actions, Recommendation follow-through) and run the org's own rules again — a second task made, a field written again; task.overdue runs its rules alone; a renewal its email or Slack post; task-reminders one more text, within its minute. A throw as it stands would stop the deal loop, and task-reminders, for every later org (in the overdue and renewal scans it ends that scan), so the fix is per deal: skip it this run, count it, say it. Skipping costs a win-chance fall for good (its look-back is 24 hours). **Answered (Jeff, 23 Nov: "Send alert again"): it goes again, as it does — held by tests/own-key.test.mjs since §0.293; guide §18b138 rule 6**;
  (b) dispatch-automations.mjs dispatchAutomations: a failed read of the rules is logged and answered as none; every pipeline-alerts signal that runs rules writes its ledger row first, so that rule is lost for 7 days, score drop's for good — in the overdue scan the rule is the only output (Low);
  (c) the scheduled scans: pipeline-alerts' overdue and renewal scans ("Never fails the run", pinned in agreement-renewals.test.mjs) and digest's manager digest log a failed read and the run answers 200 — the heartbeat ok. A 500 is retried by Netlify and digest keeps no record of what it sent: it needs one, or a failure said without a 500, first (Low) — **the digest's part fixed in §0.310 (its record, digest_sends; the team digest counted, the run a 500)**; **the scans' part fixed in §0.311 (BUILT 26 Nov: each failed read said, each org's renewals on their own, the run a 500 — the ledger the record)**;
  (d) send-slack.mjs sendSlackToOrg answers a failed settings read as false, the same as "not configured" — an automation's run records "Slack is not connected" (Low);
  (e) quote-email.mjs (the API only — no screen calls it): a failed read of the sender's row sends the quote with no reply address and no signature (its comment: a missing signature never blocks a quote; since §0.234 the same row is where replies go, and the next read on its path refuses the send) — **answered (Jeff, 23 Nov: "give an alert that an email address must be added") and fixed in §0.293 (BUILT 23 Nov)**: no usable address is a 422 saying one must be added, a failed read a 500 — nothing sent;
  (f) the on-create duplicate check (ContactRail, duplicates.mjs): the probe is a 500 when the caller cannot be read, and the rail reads that as no duplicates, by design never blocking a create (introduced: before, the unassigned ones were still found) (Low);
  (g) train-lead-model.mjs: a lead update failing after the model was stored answers 500 — no audit row, and the new revision token never reaches the screen, whose next save is refused as stale; the panel says it may have been trained. In the nightly run that org's stored model and rescored leads are left out of modelsTrained and leadsUpdated (it is counted in orgsFailed) (Low);
  (h) email-inbound.mjs's GET loses the org's address too when the caller cannot be read (introduced; Low);
  (i) score-leads-batch.mjs: a model write that FAILS (rejected, not one that lands on nothing) is caught with the training — 'training-failed', the run 200, the heartbeat ok — and the model may have landed, its token lost (Low);
  (j) integration-requests.mjs requesterOf: a failed roster read stores the request, and mails it, with no requester name (a stored label; the Clerk id is kept) (Low);
  (k) two test gaps: no test reads modelsTrained in the nightly answer, or the caller cache's 500-entry bound (Low);
  (l) the external reads of the same shape, read once, not verified: email-inbound's fetch of a received email (a 200: a rep's BCC is lost, mail from a contact logged without its body), user-role.mjs (Clerk unreachable answers 404 "User not found."), clerk-mfa-status.mjs (unread members left out of its counts), calendar-events.mjs (a provider that failed reads as no events), users-sync.mjs, users.mjs's pending invitations, auth.mjs (a throw of the token check, an unreachable key service not traced, a 401 with the raw message; its role read is already a 503), _aiKey.mjs (an org's own key that cannot be decrypted falls back to the site's — **answered (Jeff, 23 Nov: "no key provided stop") and fixed in §0.293**: no request goes out on a key of the site's), public-api.mjs's key lookup outside its try (Low; read each before acting).
- **Found by §0.288's requests and reviews** (23 Nov; each run on the real handler with the database faked, unless said; (a) to (i) pre-existing, none fixed):
  (a) **a document's links name records the viewer's lists withhold** (documents.mjs withLinks: every link of a visible document carries the linked record's id and stored name; a rep, ReadOnly and a Technician read another rep's deal's name on a team document; an Admin, an un-narrowed Manager and a Dispatcher may read it anyway). For a rep it agrees with guide §18b91 rule 4 and §18b101 rule 4 (a held link is said by its stored name); a Technician reads no CRM and gets it by the API alone; the write side refuses such a link, §0.183 — **a question for Jeff** (Low);
  (b) **a Technician is handed the money on their own jobs** (dispatch-jobs.mjs: invoiceAmount, invoiceStatus, totalCost, laborCost, materialCost and their lines' prices; the customer's status-link token, PO number and notice trail too), while invoices.mjs refuses them everything; nothing on their screen shows it. §0.169 decided they read their own jobs' lines, and dispatch-service-plans hands them their plans' price — **a question for Jeff, the plans with it** (Low);
  (c) users.mjs GET `?invitations=pending` and `?seats=true` answer a rep, Dispatcher, Technician or ReadOnly 200 with the name directory, a Manager alone the 403 — nothing of either leaks; the wrong answer (Low);
  (d) lead-intake.mjs tokenOf: a malformed `%` in the form's path throws outside the try, GET and POST — the bug §0.172 fixed in dispatch-status.mjs (Low; not tried through Netlify);
  (e) dispatch-jobs.mjs `?resource=history` answers any method its list, and a PUT to `?resource=lineitems` falls through to the job PUT — after the gate, no right gained, no screen asks (Low);
  (f) contacts.mjs's PUT resolves a named owner before the ownership check, so a rep naming an ambiguous member on another rep's contact reads 409, not 403; nothing written (Low);
  (g) users.mjs's invite with an entry that is null (an Admin's) or whose email is not a string (an Admin's or a Manager's) is a 500 after the entries before it were invited; a Manager's null is a 500 before any, and a POST body of null is a 500 (hand-made bodies only; Low);
  (h) recommendation-log.mjs's POST takes any actionType, so a rep who knows the task's id can write the row that stops another member's task reminder for good (task-reminders' dedup reads the org, the task and the type — no member, no window; run in the review; no screen sends it; the unchecked id itself is recorded elsewhere here as by design; Low);
  (i) guide §17's table gives a Manager any DELETE by id and a rep their own: the code keeps account, deal and lead deletes an Admin's (state §0.16; guide §18b71 rule 4 says it of accounts and deals) — correct the DELETE by id row, and name leads, and quotes' own Admin gate, in §18b71 rule 4 (doc; Low);
  (j) what a 200 holds is not read by tests/gate-matrix.test.mjs, and some of it by no unit suite: with documents' canSee, lead requests' filter, the Dispatch jobs' list filter, the settings key hint, products' inactive list, or the activities', tasks' or leads' own-rows filter dropped, every unit test passed in the review (some integration suites assert rows) (Low to Medium: the next thing to run as it runs the refusals) — **done in §0.298 (BUILT 24 Nov)**: run (tests/row-matrix.test.mjs), and what it found fixed, or filed above ("Left by §0.298").
- **A gate's return can be deleted with every unit test passing** (§0.287's review, 23 Nov; measured in memory — each line dropped from the file as read, the whole unit suite run, no file written): the write and role gates' `return` lines (request-wide, except audit-log.mjs:25's GET, coaching-notes.mjs:88's POST and settings.mjs:285's PUT) of activities.mjs:64, ai-models.mjs:40, ai-score.mjs:78, audit-log.mjs:25, audit-stream.mjs:42, coaching-notes.mjs:70 and :88, contacts.mjs:42, documents.mjs:228, export-runs.mjs:68, integration-requests.mjs:106, lead-requests.mjs:81, leads.mjs:66, mention-sms.mjs:52, opportunities.mjs:325, quote-email.mjs:67, quotes.mjs:281, recommendation-log.mjs:169, saved-reports.mjs:104, settings.mjs:285, spiff-claims.mjs:71, tasks.mjs:40, train-deal-model.mjs:29, train-lead-model.mjs:30, user-role.mjs:54, users-sync.mjs:57, and products.mjs:104 and :142 (the name and price refusal, productRefused) — line numbers as of `f63c0d2`; users.mjs:1217, the members' wipe's return, survived too and is pinned by §0.287. No unit test pins these returns at all. (Only activities, contacts, leads, opportunities and tasks hold `if (forbidden) return forbidden;` twice — the request-wide gate and the wipe's — so a bare presence pin there would hold neither copy.) Beside it, two order pins read text that occurs more than once, so one copy deleted still passes them: tests/stale-deletes.test.mjs:349 (`lastIndexOf` over the wipe's and the single delete's Admin gates) and tests/account-parent.test.mjs:630 (the `stillOrg` check) — other suites catch both deletions today. The integration suites may catch some (not checked); the harness runs the unit suites only, so it cannot see one deleted. §0.287 pinned the org-wide wipes' gates by their position (guide §18b136 rule 4). Recommended: pin each gate by its position — the gate and its return as the first statements after auth, or of its branch — or a RUN case per role. Medium. — **the 26 gate returns answered in §0.288 (BUILT 23 Nov; Jeff: "Pin the gates")**: every function run as every role, each 401, 403 or gate answer left out in memory required to change an answer, three named as unreached (tests/gate-matrix.test.mjs). **Still open:** products.mjs:104 and :142 (400s, no refusal of a caller — both still delete unseen, run 23 Nov) and the two order pins above. Low.
- **A failed caller lookup stores a new record with no owner** (filed 16 Nov, the §2.4 re-read; read in code, not run): `resolveCaller` answers `{ id: null, name: null }` on a database error just as for a caller not in the roster (netlify/functions/_lib.mjs:132-135), and `stampOwnerId` stamps that null as the owner of a create that names none (_lib.mjs:354-355) — accounts, activities, contacts, leads, opportunities and tasks each call it. The row lands unassigned, and `mayMutate` lets any writer change an unassigned row (_ownership.mjs:226). Guide §18b19: a lookup that feeds a decision fails closed. Fix: `resolveCaller` tells a miss from an error; `stampOwnerId` and `getCallerId` refuse on an error (a 503, nothing written); the caller read once per request (a failed lookup is not cached, so two reads in one request can disagree). **Answered in §0.292 (BUILT 23 Nov; guide §18b138)**: the lookup throws, a 500 with nothing written, and the class with it. Not read: how a Sales Rep's lists treat an unowned row; how often the lookup fails. The maker label on the same failure stays as it is — Jeff, 16 Nov: "A" (§2.4's maker question decided as (b), keep: a maker is shown, never checked, and the audit row keeps the Clerk id, `auditAs` _lib.mjs:85-88). Medium.
- **Fixed in §0.241 (10 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide §18b124 — the stored quote by id under the deal's read rule; an unsaved edit is not in it).** **The quote PDF is built from the request body, not the stored quote**
  (the quote branding design, 9 Nov, Q4; read in code, not run): quote-pdf.mjs
  takes `{ quote, opportunity, lines }` from the body (:356) and checks only
  that the caller is signed in (:349) — no org check on the quote, no
  deal read rule, no write role — so any signed-in member can post any
  quote content and get a PDF that reads as their org's quote. No other
  org's data is read (it reads none). Jeff, 9 Nov: "File it, own batch".
  Recommended: the PDF loads the stored quote by id in the caller's org,
  under the deal's read rule (`dealAccess`, as quote-email.mjs:82); the
  open question is what a PDF of an unsaved edit should show (today it
  prints the edit).
- **A Manager's `managedReps` narrows no list but deals in the header
  search, Home's pinned reports and Reports** (the cleanup batch's design,
  18 Oct, P40b; re-read 23 Oct, read in code, not run): the client narrows
  a Manager whose row names reps only through `isRepVisible`
  (App.jsx:790-804), on the app's visible lists (:834-859; the context
  carries it too, :1774, and ReportsTab.jsx:51 takes it and calls it
  nowhere); the server only on deals and what belongs to one
  (`dealVisibleTo`, opportunities.mjs:283, quotes.mjs:247, roles.js:87) —
  the accounts, contacts, activities and tasks handlers take `managedReps`
  and read it nowhere (accounts.mjs:136, contacts.mjs:29,
  activities.mjs:51, tasks.mjs:30), and leads never meet it. The header
  search reads the app's whole lists (`unarchived(accounts)`,
  `unarchived(contacts)`, `opportunities`, AppHeader.jsx:467-469): it would
  list accounts and contacts the Accounts and Contacts tabs hide, and the
  deals naming no rep, which the server sends (roles.js:87) and
  `isRepVisible` hides (App.jsx:793). Home's pinned reports run deals over
  `visibleAllPipelines` (every pipeline since §0.328), but accounts, leads and activities over the whole
  lists (HomeTab.jsx:192), so §3.5's "a pinned report on Home uses the
  app's visibility" holds for deals alone. Reports narrows a Manager by
  their team's names (`myTeamMembers`, ReportsTab.jsx:120-135; one with no
  team, to their own name) — deals on top of `visibleAllPipelines`,
  activities, leads and tasks instead (:172-175); its saved reports take
  the whole `accounts` (:2109, :2391), and Activity History lists every
  live account and contact to a Manager (`seesAllRecords`, :5052, :5083,
  :5101). Nothing differs today while no row holds `profile.managedReps`
  (the item above; not re-checked, no database read — users.mjs's sanitize
  builds no such key, :126-177, but a restore inserts a new member's row
  with the file's profile, backup.mjs:443, memberName.js:98-101, and its
  clean-up keeps every key but the team, the pins and, since §0.212, the
  manager id, _links.mjs clearMemberLinks):
  `isRepVisible` passes every row for every Manager. App.jsx's
  `visibleActivities` (:855-859) is read nowhere. Recommended: with the
  item above — once who a Manager manages is written, one rule for every
  list, on the server, as `dealVisibleTo` is for deals.
- **Reports' Activity History lists a rep's accounts and contacts by
  display name** (the cleanup batch's design, 18 Oct, P40c; re-read 23
  Oct; read in code, not run): for every role but Admin, Manager and
  Dispatcher (`seesAllRecords`, ReportsTab.jsx:5052) the Account history
  and Contact history pickers keep a row only when its owner name is in
  `myTeam` — `myTeam.has(owner)` over `a.accountOwner || a.assignedRep`
  (:5085-5094), and over `c.assignedRep || c.accountOwner` or no owner
  (:5102-5111) — built from `settings.users` by
  `u.name === currentUserName` (`currentUser` is the display name,
  App.jsx:200-209). The server already hands a rep their own rows by
  owner id and the unassigned ones (accounts.mjs:208, contacts.mjs:96),
  and App.jsx's `isRepVisible` stopped re-filtering by name for that
  reason (:794-803: it "could only HIDE rows the server granted"). So a
  rep's own account or contact whose owner name is an older one (a rename
  does not cascade — "Records named by an old roster name", §4.2) is left
  out of its picker, and an unassigned account with no owner name is never
  in Account history while an unassigned contact with none is in Contact
  history (`|| !owner`, :5110). The team half (:5084, "or are on the team
  for"; :5088-5089) never runs: a rep's `settings.users` is the directory,
  `{ id, name, active }` with no team (users.mjs:514-516;
  useSettings.js loadRoster), so `myTeam` is the rep alone (:5087) — and the
  server sends a rep no teammate's row anyway. The tab's own gate is by
  name too: a rep's `myTeamMembers` is `new Set([currentUserName])`
  (:119-135), which `oppInScope`, `actInScope` and `taskInScope` test
  (:144-169, applied :172-175); Activity History is handed those lists
  (:2092-2094, the activities through `sliceActivities`, :225), so the
  deals, activities and tasks under a picked record are narrowed by name
  too (not traced further). Recommended: pass a rep's two lists through
  as the server granted them, as `isRepVisible` does — one rule for both
  pickers; C3 (tests/merged-away-cleanup.test.mjs:356-369, run with a
  by-name fixture) and tests/roles.test.mjs:186-187 move with it. Whether
  the tab's gate goes the same way is Jeff's call (§0.71 left its leads
  half, which drops unassigned leads, as his call).
- **A Manager can put a Sales Rep on any team of the org through the API**
  (the 4b-2 re-map, 16 Oct; read in code, not run). Every screen that sets
  a team is in Settings, which only Admins open, but the users PUT, the
  create and the invitation take a Manager's team id — since §0.205 only a
  team of this org's list — and the team's name, which the manager digest
  matches by, as text; the team brings its coaching notes from that day on
  (users.mjs; _coaching.mjs). Jeff, 16 Oct: "No, leave it".
- **A Pin can be undone by a whole-profile save racing it** (the 4b-2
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
- **The member's own Pin reads the member's row again** (§0.205's build;
  read in code): `mergeForUpdate` has read it, and the pin check reads it
  again for the pins it holds — one extra query per Pin. Passing the
  merge's pins through would drop it; it moves member-links T5's order pin
  and two harness entries. Jeff's call.
- **Found by the 4b-2 re-map** (15–16 Oct; read in code, not run; Jeff, 16
  Oct: "file the rest"):
  - Home's coaching block never shows a rep their team's notes — Home reads
    the member list, whose copy for a rep carries no team (HomeTab.jsx; the
    quota batch's `myProfileHere` is the pattern).
  - The Teams page hides a member whose team was deleted: under no team and
    not under Unassigned (TeamsDetail.jsx).
  - The member profile page derives the team by name on every save, which
    can clear a valid team and its joined date (UsersDetail.jsx) — DONE
    (§0.211): it also moved a member of a second team of one name onto
    the first. A team is now picked by its id and sent with its name, only
    when the Team box changes.
  - ~~A forecast call sends the rep's whole calls map, so one manager's call
    can put back another's for a different quarter, or the same quarter's
    other figure — a Commit re-sends the Best case as the tab holds it
    (forecastCall.js). Since §0.205 the call sends only that field,
    `{ id, forecastCalls }`, never the rep's whole row; the field is still
    the whole map. Since §0.211 the profile page no longer re-sends the
    calls. The one-figure save — a server branch that merges one figure,
    as `?quotas=true` merges one year — is its own small batch (Jeff, 26
    Oct: "Steps A and B").~~ — **DONE in §0.315 (BUILT 1 Dec; guide §18b148)**: `PUT /users?forecast=true` merges one quarter's named figure in its own write; every other save keeps the calls (`keepQuotaPlans`); the old body is refused 409. Left by it: "Left by §0.315", below.
  - A 51st Pin does nothing, and a pin of a deleted report can never be
    unpinned (users.mjs; ReportsTab.jsx).
  - ~~The settings PUT keeps a SPIFF list of any shape (settings.mjs) — for
    4b-3's list.~~ — DONE in §0.221 (`SETTINGS_LISTS`, `listShapeRefused`) (found unmarked 2 Nov).
  - The claims GET answers every role, Technician, Dispatcher and Read-only
    included (spiff-claims.mjs).
  - The restore double-encodes the lists of a hand-made Dispatch file
    (backup.mjs, JSONB_KEYS).
- **Found by the profile batch** (26 Oct, its map — docs/design/
  profile-batch/DESIGN.md §1; read in code, not run):
  - A bare `{ id, name }` over a stored First and Last is stored as the
    old name with a 200 (users.mjs:118 sanitize builds the name from First and
    Last first); a key the PUT does not know is dropped without a word;
    and a PUT that changes nothing still writes a `user.updated` row (P20; users.mjs:1151).
    The profile page always sends the pair, and never an empty PUT.
  - ~~Deleting a member takes their id off no team's `repIds` or
    `managerId` — only a revoked invitation's row is taken off its team's
    list (P31; users.mjs:1162's DELETE; UsersDetail.jsx:860 `dropRevokedRow`).~~
    DONE in §0.222 (`removeWithLists`: the DELETE, the revoke and the clear
    take the member's ids off every team's and territory's lists) (found unmarked 2 Nov).
    Still open: since §0.212 nor off any member's `profile.managerId`: their reports'
    band, Users list and export then read the stored name, and the box
    "(no longer a member)"; a revoked invitation leaves it too (users.mjs's
    DELETE, the revoke).
  - ~~users-sync fills a blank `team` from Clerk's user-level
    `publicMetadata`; whether an organization invitation's metadata lands
    there is unverified (P32; users-sync.mjs:124, :159).~~ — DONE in §0.222
    (J2, Jeff: "Stop it": the Clerk sync writes no team; its territory is
    filed in §4.3) (found unmarked 2 Nov).
  - The PUT trims an email but does not lowercase it (P33; users.mjs:120
    sanitize) — the profile page no longer sends it. A name over 255
    characters reaches Postgres (reasoned, unverified).
- **Found by the profile batch's step B** (§0.212, 27 Oct — its review, four
  lenses with a skeptic each; read in code, not run):
  - A member a restore's file names as their own manager is cleared and
    counted in "N links that named no record of this organization were
    cleared." — wrong words for that one (it names this org's member), and
    the name kept is their own (linkIds.js memberLinksCleared, backup.mjs's
    notes). Recommended: count them apart, in their own words (Jeff's call).
  - The manager refusal, "That member is not in your organization — pick
    one from the list.", reads like the 404 for the member being edited
    ("… they may have been removed …"), and the page shows the words alone.
    Recommended: a manager noun for the refusal (Jeff's call on words).
  - The Manager box's chip for a row from before §0.212 reads "(not
    linked — remove, then pick them again)": two steps, × and then a
    search. Recommended: × on that chip puts the name into the search, so
    Enter relinks.
  - A pick the server refuses because that manager was removed since the
    page loaded stays on screen as a plain chip, and the search offers them
    again (the roster is read at sign-in); the Team box does the same with
    a team removed since. Recommended: clear the pick on a refusal naming
    its field, or read the roster again.
  - The Manager box's list is placed when it opens and at each keystroke:
    a banner that comes or goes above the form ("✓ Changes saved
    successfully.") moves the field and leaves the list where it was until
    the next keystroke — as the house's fixed popovers do (LeadsTab.jsx).
  - The server keeps a manager's name and id paired (§0.212); a team's it
    does not — a body naming `team` without `teamId`, or the reverse, keeps
    the stored other (the profile page pairs them, memberSave.js).
    Recommended: the same server rule for the team, with batch 4b-3.
  - The user window's edit save (useUserHandlers.js `handleSaveUser` with
    `editingUser` set, reached only through `handleEditUser`, which nothing
    calls — §6, "The member form's edit path has no caller"; the profile
    batch's P36, DESIGN.md §1) would send `manager` and `managerId` as
    loaded (UserModal.jsx starts its form from the loaded member).
    Recommended: strip both beside the team's keys it already strips, if it
    is ever wired.
  - A member's own save (`?me`) writes the whole profile from its own read,
    so an Admin's manager save landing in between is put back — the
    server's read-to-write window (the Pin race, above); only the quota
    plans are kept at write time.
- **The task rail offers ✓ Complete and Edit to the Dispatcher and
  ReadOnly roles** (§0.199's re-check; read in code): its quick-action bar
  has no role check, while its Delete checks `canEditCrm`; Home opens the
  rail for every role. The server's `requireWrite` refuses the write (403),
  and since §0.199 the rail's Complete says the server's words — ReadOnly:
  "The task was not completed: Forbidden: read-only role"; a Dispatcher:
  "… Forbidden: a Dispatcher can view CRM records but not change them".
  Recommended: hide the bar where `canEditCrm` is false, as the Delete is.
- **Batches 4b-2 and 4b-3: the other linked ids with no org check** (the
  class sweep, 13 Oct; mapped again 15 Oct over 079b2bd — four readers and a
  critic, read in code; Dispatch's done in §0.201). Every reader found looks
  a stored id up in the org, so a stray acts as a dangling link, not a leak.
  The census (SELECT only, counts only, 15 Oct): no field names another
  org's row; 1 of 8 SPIFF claims names a SPIFF removed since — Accelerep
  QA's "Pane check SPIFF §0.169" (Jeff: demo data, "you can dump any non
  matching spiff"; he removed it himself with the new claim Delete button in
  §0.204's browser check, 16 Oct — `spiff_claim.deleted`, "was approved";
  Claude deleted nothing).
  - **4b-2b is DONE (§0.204; guide §18b97):** claims' deal and SPIFF,
    quote lines' product and automations' assignee asked; the claim rules
    (1) and (2); the 409s of claims, quotes and export runs; export runs
    store no schedule; the claim Delete and the SPIFF control; D2, D3, D5
    and Reject's colour. **4b-2c is DONE (§0.205; guide §18b98):**
    members' team and pinned reports asked (pins written only by the
    member's own Pin; an Admin's or Manager's member save keeps the stored
    ones), the forecast call sending only its field, and the restore — its
    dates, the rows refused, not reached and already here said, "records
    restored" counting only rows written, and the clean-up of quote lines'
    products, teams and pins. A Manager setting a rep's team ("No, leave
    it") and pins kept at write time ("Not now, file it") stay filed
    (above).
  - 4b-2 (Jeff's decisions, 15 Oct): SPIFF claims' `opportunityId` (a deal)
    and `spiffId` (an entry of the org's SPIFF list); quote lines'
    `productId`; automations' create-task `assignedToId` (a member);
    members' `profile.teamId` (an entry of the org's teams) and pinned
    reports. Any record or entry of this org counts, inactive ones too, and
    anything else is refused, naming the field ("Any of this org's,
    refuse"); a link a row holds is never asked again. Pins are written only
    by the member's own Pin: an Admin's or Manager's member save stops taking
    them, and the Sales Manager tab's saves send only what they change ("Send
    only what changed" — since §0.205 the forecast call sends only its field,
    the rep's whole calls map as the tab holds it: filed above). A claim save
    that clears its SPIFF or rep answers
    400 (a 500 today), and a claim id this org does not hold answers 404 on
    every save (an Admin's or Manager's save created one); the rest of the
    claim rules filed ("(1) and (2) now, file (3)"). SPIFF claims, quotes and
    export runs answer 409 for an id another org holds; export runs store no
    schedule — no screen sends one and nothing runs schedules ("Fix these 3,
    file the rest"). The restore converts every date column of a table it
    restores and says how many rows a table could not restore — today it
    drops them silently (a member who changed team, an approved or sent
    quote, merged accounts and contacts, scored leads) — and clears, counted,
    a quote line's unknown product (the line kept), a member's unknown team
    (with its joined date) and unknown pins ("Fix both in 4b-2"). Added by
    Jeff: a Delete button on each SPIFF claim (Admins and Managers; the
    server already deletes, audited) and a clear Active / Inactive control on
    each SPIFF ("Clear Active / Inactive control"). The browser check may add
    a test SPIFF, product, team and rule in Accelerep QA, file a claim as
    Karen and approve it after its SPIFF goes inactive; Claude deletes
    nothing and writes nothing in UKG ("Yes, in QA only").
  - The re-map (15–16 Oct, read in code over the quota batch: four mappers,
    a designer and two critics) and Jeff's answers (16 Oct): two batches,
    4b-2b then 4b-2c ("Two batches"); a claim's Approve / Reject sends only
    its id, the new status and who approved it and when ("Yes, send only
    the change" — the whole claim as loaded could put a stale copy back); a
    claim with no amount reads a dash instead of taking the Sales Manager
    tab down ("Guard it now"; none stored); a quote line that is no line,
    or lines that are no list, answer 400 — today a 500, or every line of a
    Draft wiped ("Refuse with a 400"; none stored); the restore's "records
    restored" counts only rows it wrote, and the rest are said apart ("Fix
    both" — done in §0.205); the claims list's Reject loses its red fill,
    red being for delete ("Fix Reject's colour, file the rest"). Not done:
    a Manager setting a rep's team ("No, leave it") and pins kept at write
    time ("Not now, file it") — both below. The census found no stray to
    keep (the design's D10), and QA's removed-SPIFF claim is approved
    already, so the held link is proved in the itest (D4).
  - 4b-3 (step A done, §0.221 — the settings lists' links, shape and restore; step C built, §0.222 — teams; step D built, §0.223 — service plans): settings' teams, crews and quote templates' product ids, and a
    service plan's `visitTemplateId` (an entry of the org's job templates —
    found by the 15 Oct critic, in no list); and the teams list a restore
    lands where the org had no settings row — its entries' `repIds` and
    `managerId` can name another org's members, and since §0.205 a
    restored member's team is judged against that list (the 4b-2c map,
    16 Oct).
  - left as they are by design: tasks' `relatedTo` (free text in places),
    the recommendation log's id (a deal, task or customer by action),
    deals' `pipelineId` — checked since §0.297 (BUILT 24 Nov).
  - a backup restore's other links: its clean-up (§0.199, §0.201) clears
    batch 4's fields, a deal's account and Dispatch's; these fields stay as
    the file has them.
- **Creates that crash on an id another org holds — the rest of the class**
  (the 4b-2 map, 15 Oct; read in code; Jeff: "file the rest" — one class
  batch with a scan test). The products, ~~saved-reports~~, coaching-notes,
  lead-requests, recommendation-log, audit-log, export-dsr and
  export-schedules creates answer 500 for a client id another org holds,
  where batch 4's creates answer 409 (guide §18b92 rule 5); export-schedules'
  and export-dsr's PUT crash reading the upsert's empty answer. With them,
  the Export page: export-schedules' PUT builds the full row from the body
  (a fourth breach of CLAUDE.md's sanitize rule — every Edit blanks
  `createdBy` and `lastError` and re-enables a paused schedule), and
  nothing runs a scheduled export (netlify.toml has no runner).
  Since §0.204 claims, quotes and export runs answer 409, and a claim id
  that is not text is 400; the quotes and export-runs creates still take
  an id that is not text (`if (!data.id)` only — stored as its text, as a
  claim's was), and export-runs looks its scope up on a plain object, so
  a scope such as 'toString' passes the "Unknown scope" check and the read
  is expected to throw — a 500, Admin only, nothing read (read in code,
  not run).
  Since §0.242 (10 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide
  §18b125): the products
  create answers 409 for a taken id, this org's or another's; the
  export-schedules and export-dsr PUTs are updates merged over the stored
  row read in the org — an id the org does not hold a 404, nothing written,
  the maker the stored one — so neither crashes on another org's id nor
  blanks what a save leaves out.
  Since §0.250 (14 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide
  §18b125 rule 2): the
  saved-reports create, as the products create since §0.242, answers
  409 "That report id is already in use." for a taken id, this org's
  or another's — nothing written, no audit row
  (tests/maker-reports.test.mjs, tests/integration/saved-reports.itest.mjs).
  The rest of the class stands.
- **export-dsr's PUT takes any request type** (§0.242, 10 Nov; read in code): the POST refuses a type that is not `access` or `erasure` (export-dsr.mjs:85-86); the PUT, merged since §0.242, writes `sanitize`'s `type: d.type || 'access'` (:32), so any other text a body names is stored. Admin only. Recommended: refuse it as the POST does, naming `type`. Low.
- **An export schedule's save naming `name: ''` is a 500** (§0.242, 10 Nov; read in code): `sanitize` writes a blank as none (`d.name || null`, export-schedules.mjs:22) into a NOT NULL column (db/schema.ts:779); `scope` and `cadence` have the same shape (:23-24; schema :780-781). Admin only; the merge keeps them when a body leaves them out. Recommended: a 400 naming the field. Low.
- **Whether the merged PUT upserts still create on an id the org does not hold** (§0.242, 10 Nov; open question): the accounts, activities, contacts, leads, opportunities and tasks PUTs are upserts merged over the stored row (`setWhere` on the org); tests/put-upserts.test.mjs names each with its reason — it does not settle whether a PUT naming an unknown id makes a row past the POST's checks. Recommended: an itest per endpoint, then a 404 where one creates (as products, §0.242). **Since §0.250 (14 Nov — the review's behavior and rule lenses; read in code; older):** the single PUTs of deals, accounts, contacts and leads read the row in the org first and answer 404 for an id it does not hold (opportunities.mjs:567, accounts.mjs:380, contacts.mjs:213, leads.mjs:223), so a PUT naming an unknown id makes nothing; but each still writes through an insert with `onConflictDoUpdate`, so a row deleted between the PUT's read and its write is re-created from the merged body — a deal (opportunities.mjs:692-693) since §0.250 with its stored maker (`createdBy: existing.createdBy ?? null` in the insert's values only; the batch had first made that race store none), and any column `sanitize` does not build (the deal's AI score) lost. A narrow race; not seen. Recommended: each single PUT a plain update by id and org, as products and quotes, which removes the insert half and its put-upserts entry. Low.
- **A coaching note's `readBy` is rebuilt whole from a read** (the save cleanup design's OUT, 10 Nov; read in code): coaching-notes.mjs:138-139 builds the map from the note as read and writes it whole, so two readers marking it at once can lose one mark. Recommended: merge the key in SQL (`readBy || jsonb_build_object(...)`). Low.
- ~~**Two jobs write the whole `settings.extra` back with no lock**~~ — DONE
  in §0.224 (committed `a03b958`; pushed to dev 4 Nov, SHIPPED 4 Nov, the forty-fourth ship): each merges only its key, guarded on what it
  read (the nightly scoring and Train now; integration requests).
  Was:
  **Two jobs write the whole `settings.extra` back with no lock**
  (score-leads-batch.mjs, integration-requests.mjs; the 4b-2 map): one
  running beside an Admin's settings save can put back an older SPIFF or
  team list. The timing is not verified. A company's quota periods
  (`quotaPeriods`, §0.203) are one of its keys.
- **A restore keeps a restored member's login link and role from the file**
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
- **A restored merged-away account or contact lands with its merged-into
  id** (§0.205's amendment, 16 Oct; read in code): the restore's clean-up
  (RESTORE_LINKS, `_links.mjs`) does not list `mergedIntoId`, so one that
  names no record of this org stays. A dangling link, not a leak — every
  reader looks it up in the org (opportunities.mjs, ai-score.mjs,
  linkIds.js). Since §0.205 merged accounts and contacts land (their
  archive date was one the old date list missed).
- **Automations: a deactivated assignee, and the rule save** (the 4b-2 map):
  the engine assigns a rule's tasks by id to a deactivated member while the
  rule editor shows that assignee as gone; the rule PUT has none of the
  create's checks — `actions: []` is taken, `null` is a 500 (NOT NULL),
  and the trigger is never checked against the list (the engine fails
  closed).
- **Member names after §0.196** (the first two, Jeff, 9 Oct: "Record it for
  later"):
  - The "+ New Rep" window (UserModal) paints Work Email red for every
    refusal, a taken name included. The fix carries the 409's `field`
    through useUserHandlers → App.jsx → ModalLayer → UserModal. Since
    §0.196 its button reads "Back to the form" and the words say "name".
  - A first sign-in with no name in Clerk names the row by the FULL email
    (ensureRosterRow; asserted at integration-requests.itest.mjs:186), so
    reps see the address in every picker. The sync and a no-name invite use
    the address's front part. Recommended: switch to the front part, as its
    own small item.
  - A rename — what the name refusal asks for — would leave a Manager's
    `profile.managedReps` on the old display name, were it written
    (`dealVisibleTo` narrows by it). Read 11 Oct (§0.196). A member's
    manager has been stored by id since §0.212 (`profile.managerId`, §1),
    the readers following the id; `managedReps` could take the same home —
    a Manager's reps the members whose `managerId` names them (P35;
    flagged, not wired: Manager scoping is its own decision). So could the
    deal alerts' manager (_jobRoster.mjs `managerOf`: `managedReps`, then
    the team), today not the one the profile says the member reports to.
  - users-sync reports every numbered member as name drift on every sync
    ("Pat Smith" in Clerk, "Pat Smith (2)" here). Nothing on screen reads
    `nameDrift` (the drift banner counts created, updated and dbOnly). §0.196.
  - The restore: a file row whose id another org holds is kept out by the
    insert, but while names are decided it still holds its name, so a later
    file row of that name can be numbered without need. Its note leaves the
    kept-out row out, and then says a member already has the name though
    only the kept-out row held it. A row with no name whose address
    variants are all taken is named by its id while the note says "by their
    address". Neither makes a pair. Recommended: say "already has theirs"
    only when a landed member holds the name, and "by their id" for the
    fallback. §0.196 (its review's fuzz: 5,767 of 300,000 made-up files).
  - The restore renames only the member. The records restored from the same
    file (deals, tasks, leads …) still carry the member's old name, which is
    now another member's: (1) a record with no app owner id (a backup from
    before owner ids) is resolved by that name on its next save
    (`keepsOwner` → `resolveOwnerId`) and moves to the member who has it;
    (2) a record with the restored member's id keeps its owner but shows the
    other member's name, and a Manager narrowed by name (`dealVisibleTo`,
    where `profile.managedReps` is set) follows the name. Before §0.196 the
    same restore made a pair, and every assignment by the name was a 409.
    Recommended: in the same restore, rewrite the owner name to the numbered
    one on this org's restored records whose owner id is a renamed member's
    and whose name is that member's old one; or say it in the note. Read 11
    Oct (§0.196's review).
- **The audit log after §0.143:**
  - (1) Thirteen files audit only their mass paths. A plain PUT on a deal,
    account, contact, lead, task or activity writes no server row; the
    client's bare `update` rows stand in.
  - (2) Rows carry no caller role.
  - (3) The panel reads the last 500 rows and wants paging.
  - (4) An account made by the account picker's Create writes no row at
    all (no server row, no client one), and the accounts POST checks no
    name against the org's: the dev org (Accelerep Test, org_3BDQ) holds
    "INEOS"/"Ineos" (§2.4). Read 9 Oct (§0.194).
  - Source: §0.143.
- **The recommendation log names its rep by display name** (`repName`, the
  deal's `salesRep`; no owner id). §0.191 holds a rep to the rows bearing
  their roster name, so a renamed rep loses sight of their older rows, and
  pipeline-alerts' "already alerted" check, keyed the same way, alerts again.
  An owner id column is a schema change (§2.4). §0.191 (9 Oct).
- **Ten owner pickers use three role rules,** so a Technician or Dispatcher
  can own a deal. A sweep, with a decision: may an Admin own a deal?
  §0.151.
- **The Accounts tab defaults to Mine** for a Dispatcher who owns nothing.
  §0.151.
- **Nothing writes `profile.managedReps`.** A Manager is narrowed only where a
  row holds it, and none does; `managedReps` lives on the roster row (`profile.managedReps`, since §0.163 — _callerRole.mjs, roles.js; corrected §0.349, this line said Clerk's publicMetadata).
  Who a Manager manages needs a home that is written. §0.159 / §0.163.
  Since §0.212 a member's `profile.managerId` is written and checked — a
  natural home (P35; the rename item above).
- **Members' email addresses compare by exact case** (the 4b-2a re-check,
  15 Oct; read in code; older). A create stores the address as typed
  (users.mjs sanitize trims only) and `users_org_email_uq` is
  case-sensitive; the invitation lowercases, and its existing-row lookup,
  the GET ?me link and §0.202's re-invitation check compare exactly — only
  revoke-invite compares by lower(). A row stored with capitals is missed:
  an invitation of the lowercase form makes a second row for the person,
  and the capitalised row is never linked by a sign-in. No role changes
  hands (the missed row is never written). Recommended: a read-only census,
  then store addresses lowercased or compare by lower().
- **A member's save racing a Deactivate can undo it** (the 4b-2a re-check,
  15 Oct; read in code, not run). The users PUT reads the row (the merge),
  reads it again (`before`) and writes: an Admin's Deactivate landing
  between the merge's read and an unrelated save's write is overwritten by
  the merge's copy of `active`; one landing between the two reads takes the
  unrelated save through the access branch as a reactivation. One request's
  window. The lost-update class of the settings.extra item above. The
  quota plans' instance is closed (§0.203: every whole-profile write
  takes the plans the row holds when it lands, `keepQuotaPlans`); the
  same write-time read could keep `active` and the status.
- **A multi-row audited write streams its rows one at a time** (§0.203's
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
- **A SPIFF claim's amount is the client's figure.** §0.169 (c). And the
  rest of what a claim trusts (the 4b-2 map, 15 Oct; Jeff: "file (3)"):
  the server takes the body's amount, multiplier, deal name and ARR; it
  does not require the rep's own Closed Won deal, an active SPIFF, ~~or one
  not already claimed on that deal~~
    (DONE in §0.295: a re-point onto a pair another claim holds is refused too); a rep may re-point their pending
  claim's deal and SPIFF. Also: the claims list keeps its own copy after
  an approve; a Manager's list is the claims named for their own team's
  reps on the screen only (since §0.204, "Narrow to their team") — the
  claims GET, an Approve and a Delete still take any claim of the org
  from a Manager — and by name, as a claim names its rep: a rep renamed
  since leaves her earlier claims out of her Manager's list (an Admin's
  still holds them), and a removed rep's name taken by a new member of
  the team brings the old claims in; ~~an account merge renames a
  same-named twin account's claims' account text~~ (DONE in §0.218: a claim
  follows its deal (found unmarked 2 Nov)). And (§0.204, read in
  code, not run): a claim stored with a SPIFF or
  rep of only spaces, saved with that field cleared, still meets the NOT
  NULL — a 500 — as the cleared 400 refuses only a set value turned
  blank; one stored '' meets it on every save, an Approve included, as
  sanitize stores '' as none (none of either — the census, 16 Oct; no
  write stores one now).
- **`spiff_claims` has no owner id;** claims match by roster name. A schema
  change, Jeff's go (§2.4). §0.169 (d).
- **Stored ids and identity** (§0.166):
  - (1) Ids stored on records are taken as given, though every reader stays
    in its org.
  - (3) A backup restore keeps the ids in its file.
  - (4) A job delete leaves its status history.
  - (5) A document's `ownerId` is the Clerk id; the Tier 1 tables hold
    `users.id`.
  - (2), the schema part, is in §2.4.
- **auth.mjs's fallback to `payload.org_id`** when a token has no `o` claim.
  Take the org from `o.id` alone once prod's tokens are known to be v2 (dev's
  are, read 3 Oct). The 2 Oct audit's (2), not exploitable as configured;
  §0.163.
- **An action cut by an org switch stays part-done in its own org.**
  §0.175 (c).
- **A one-time secret made just before a switch is never shown.**
  §0.175 (d).
- **A role-gate uniformity pass** (style, all Admin-gated):
  - automations, webhooks, export-schedules, export-dsr, api-keys, backup and
    export-runs onto the shared helpers;
  - rename the local `isAdmin` / `isManager` / `isReadOnly` that shadow the
    imports.
  - As recorded.
- **Older security follow-ups** (9 Sep, as recorded):
  - a role and ownership sweep of the `dispatch-*` endpoints and
    products / saved-reports;
  - a Netlify env-var and source-map audit;
  - the Security-health page's mock events feed and score, onto the real
    audit log;
  - Manager team-scoped writes (Phase 2);
  - delete-confirm copy matching the soft-delete undo.
- **`waitForToken` resolves rather than rejects on give-up.** §0.125, as
  recorded.
- **CLAUDE.md is out of date on two lines** (Jeff's file, flagged 5 Oct):
  - The persistent-data line's order: for a screen's save it is the save,
    then the app's copy (guide §18b63.3).
  - "Client `managedReps` narrowing is the only Manager scoping": the server
    narrows a Manager's deals too (`dealVisibleTo`, §0.155).
- **The public API's `limit` and `page` let a non-number through, and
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
- **The deal window offers "+ New Rep" to every role** (§0.213's browser
  check, 28 Oct — seen as Karen, a Sales Rep, in Accelerep QA; the create
  read in code, not sent): its Sales Rep list ends in "+ New Rep"
  (OpportunityModal.jsx:1720-1724), which opens the New User window
  (ModalLayer.jsx:219-222) for any role, while users.mjs takes a write only
  from an Admin or a Manager (`ADMIN_ROLES` :28; 403 "Forbidden:
  insufficient role", :534-537) — so a Sales Rep fills in a form whose
  Create is refused, and the refusal's dialog opens under the window (§4.8,
  "Failed to Save User"). Against guide §18b76 (a control is offered to the
  roles that write). Recommended: offer "+ New Rep" to the roles that write
  members, and pin it with the role gate's other controls.
- **Recently changed names a member by their Clerk id** (§0.247, 12 Nov — the Admin browser check, seen as Jeff in Accelerep QA; read in code): Settings' Recently changed listed "user_3ASC… coaching note created". AdminView.jsx:368 draws `e.userName || e.userId || 'System'`, and coaching-notes.mjs:121 (created) and :153 (deleted) call `writeAudit` with no `userName` — about 18 calls to _lib.mjs's `writeAudit` (a text parse) name no member (`auditAs`, netlify/functions/_lib.mjs, names the caller). Against CLAUDE.md (a message names who acted by member name, never a Clerk id). Recommended: those writes through `auditAs`, and the feed never draws a raw id (the member's name from the org's roster, else "A member"). Not fixed. Low. **Seen again 4 Dec** (§0.332's browser check, Accelerep QA as Jeff): the Audit log's Export CSV names the actor of `opportunity.deleted` (TEST 0328 Expansion deal, `2026-12-04T03:12:31.325Z`) as `user_3ASC…`, the same raw id.
- **The Audit log's badge still counts a destination it marked not known after a maybe-Remove** (§0.249, 13 Nov — the round-4 verifier (A4); read in code; looks only — the round-4 test pins it): a Remove answered with anything that proves nothing keeps the row, marked "Not known" (`statusUnread`), and leaves `destsRead` true, so the badge counts it in its total — "Streaming to 2 destinations · 1 status not known" over a list of one or two — while a maybe-Add withholds the count (`destsRead` false). Recommended: leave a maybe-removed row out of the total, or say it apart. Low.
- **A stored maker's name goes stale when the member is renamed** (§0.250, 14 Nov — the quotes builder; read in code; older): quotes, deals and products store the maker's name as it was at the create (`createdBy`, from `getCallerName`; a deal's single create from `resolveCaller` since §0.292), and nothing renames it — a rename renames the member's own row and, by id, the teams' lists (§0.222), never these columns — so the Quotes tab's approval card (QuotesTab.jsx:1440) and the quote PDF's "Rep" show the old name (no screen shows a deal's or a product's maker). Saved reports read their maker's live name since §0.250 (`namedByMaker`, by the Clerk id they hold); the others hold no id to read it by. Recommended: the one maker rule (§4.5's Clerk-id `createdBy` item, since §0.250) — the maker's app id stored beside the name, an additive nullable column, and the name read live by it. Low.
- **A create just after a member's rename can stamp the old name** (§0.250, 14 Nov — the deals builder, the mechanism corrected by the docs check; read in code; older): `resolveCaller` (netlify/functions/_lib.mjs) caches each caller's name for 30 s (`callerCache`, `CALLER_NAME_TTL_MS`). users.mjs clears it on a member's save — `invalidateRoster(orgId)` after the `?me` save and after an Admin's or Manager's (`upsertUser`) — but `callerCache` is a module-level Map, and each Netlify function bundles and runs its own copy of _lib.mjs, so a rename clears users.mjs's copy only: for up to 30 s a warm opportunities, quotes, products or saved-reports container that already read the caller stamps the old name on a create, for good — a deal, a quote, a product or a saved report's `ownerName` (a report shows the live name since §0.250, so only its stored fallback holds it). That each function holds its own cache is read from the bundling model, not run. Recommended: a create's maker stamp reads the name uncached (a `resolveCaller` bypass for stamps), or a shorter time for the name half; the item above (the maker's id, its name read live) is the lasting fix. Low.

### 4.7 Imports and merge

- **A merged-away contact's rail prefills itself into every Log button and
  "+ Add Task"** (the cleanup batch's design, 18 Oct, P29; re-read 23 Oct;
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
- **A merge moves no document's links, and an account merge no invoice's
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
  (:520-521). The rest P31 names is filed: contacts' `accountId` ("Batch 3
  of §1 item 1", below), activities' `contactIds` and tasks' chips
  (`tasks.contacts`, schema.ts:244; "A contact merge leaves…", above).
  Past merges keep what they left. Moving it for them is a backfill, a
  data write: Jeff's decision, after a read-only count of the rows naming
  a merged-away record (the design's §9.1, which leaves out invoices; not
  run). Read in code, not run. Recommended (batch 3, merge.mjs, a
  functions deploy): move the links, with the survivor's name, and the
  invoice's account in the merge's batch, each logged so its Undo puts it
  back only while it still holds what the merge wrote (guide §18b100);
  where the document is already linked to the survivor, keep only the
  survivor's link, the one dropped logged whole so the Undo can make it
  again. Whether an invoice past draft, which takes no edit
  (invoices.mjs:183-186), moves too is Jeff's call.
- **D22's "no other account has the name" counts an account merged
  away — the merge's half DONE (§0.219, committed `afb0578`, pushed to dev 1 Nov: `byName` is 3c's live
  `idlessNames`; I28 (e)); the accounts.mjs half (`sitesMade`'s `alone`)
  still open** (the cleanup batch's design, 18 Oct, P32; re-read 23 Oct; read
  in code, not run): a deal with no account id is moved up off a site —
  one a move makes, or one a merge puts it on — by its name only where
  no other account has the name (§4.2, "D22's edges"), and both checks
  count every account of the org, merged-away ones included, while a
  merge leaves the record it archives its name (merge.mjs:261 writes the
  mark, not the name). A move: `sitesMade`'s `alone`
  (src/utils/accountParent.js:378, `!list.some((b) => b.id !== a.id &&
  (b.name || '') === storedName)`) reads every row `orgTreeOf` selects
  (accounts.mjs:86-89, handed in at :398-403; `rowsOf`,
  accountParent.js:91, drops only a row with no id). A merge into a
  site: `named` is every account of the archived one's name
  (merge.mjs:217, no `mergeArchived` test), and `byName` (:218) fails on
  any not of the pair. So once two same-named accounts are merged, a
  move that then makes the survivor a site leaves the id-less deals of
  that name on the site; and a merge into a site of an account that
  shares the name of one merged away earlier leaves the id-less deals of
  that name on the site by name (renamed to the survivor's name, :238;
  not lifted, :221-223, :243). UKG held such a namesake at 9 Oct: one of
  its two "Evonik - Lafayette" sites merged away (§1; SELECT 9 Oct, not
  re-read). Its "Shell - Port Allen" twins would be another once merged
  (§2.4), though the survivor §2.4 keeps is a site already, which no move
  makes one (accountParent.js:374), and no UKG deal is named "Shell -
  Port Allen" (SELECT 12 Oct, §2.4). Not counted: whether any deal with
  no account id holds a merged-away account's name today (the census of
  18 Oct counted links by id only, docs/design/cleanup-batch/DESIGN.md:8-10).
  The D22 test pins a live twin only
  (tests/account-parent.test.mjs:532-536). THE GUARD records the
  accounts.mjs half "for batch 3" (tests/merged-away-lists.test.mjs:1459);
  its merge.mjs reason (:1457) says the merge reads both records "by
  id", which :217 does not (nor :173, the sub-accounts by parent, nor
  the Undo's `treeOf`, :352-355, every account of the org). Recommended
  (batch 3): count only live accounts as namesakes in both — in `alone`,
  and in `named` / `byName` — not by narrowing `orgTreeOf`, whose
  merged-away rows the parent rule reads for its "merged into another
  account" refusal (accountParent.js:181; `orgTreeOf` already selects
  `mergeArchived`, accounts.mjs:88; tests/deal-account.test.mjs:549 pins
  :218's text); add a merged-away twin to the D22 test; and correct the
  guard's merge.mjs reason.
- **An inbound email's activity stores its contact's links unchecked**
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
  merge.mjs:232, not one the dropbox writes after, and renames contacts'
  `company`, not their `accountId`, :240 — the contact merge item above)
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
  batch, with batch 3): the insert's links go through `checkLinks` with
  `ACTIVITY_LINKS`, as the activities endpoint's create does — a
  merged-away account or contact stored as its survivor — except that
  an account naming no row of the org, which `checkLinks` answers 404
  (`linksDecided`, linkIds.js:136), is stored as none and the email
  still logged, not refused.
- ~~**The account merge window's words leave out Dispatch, SPIFF claims
  and where lifted deals go**~~ — DONE in §0.218 (the summary names the
  SPIFF claims and Dispatch's customers and jobs, a merge into a site says
  the deals go up to the account above it, and no line says "re-linked")
  (found unmarked 2 Nov) (the cleanup batch's design, 18 Oct, P36;
  re-read 23 Oct; read in code, not run): its summary
  (MergeReviewModal.jsx:238 — "Merging re-links N opportunities, N
  contacts, N activities", tasks and sub-accounts when any, "from “X” to
  “Y”, then archives “X”") names only what `countsFor` counts (:63-75).
  The merge also moves Dispatch's customers' and jobs' account to the
  survivor (merge.mjs:233-234) and renames SPIFF claims' account name
  (:239); the summary says neither. And where the survivor is a site
  and a live account stands above it once merged (:210-216), the merge
  moves the merged-away account's deals up to that account, under its
  name, Site Name the survivor (D22, §0.198; :217-224, :243), while the
  summary's opportunities count (:68 — by the deal's account link since
  §0.210) takes those on “X” as re-linked to “Y”, and the window's
  opening line (:171, "its related items are re-linked to the
  survivor") says the same of them. Since 7ee14fe the two files changed
  only in §0.210 — the window's counts (:63-75) and merge.mjs's comment
  (:259-260) — not these words or these moves. Recommended (with
  batch 3's merge.mjs edit): the summary names every kind the merge
  moves — Dispatch customers and jobs, SPIFF claims — and, for a merge
  into a site, both lines say the deals go to the account above it.
  SPIFF claims are in the app's context (App.jsx:1852; the window does
  not take them from `useApp`, :42-47); Dispatch's lists are not (none
  in App.jsx — the tab loads its own, DispatchTab.jsx:5677-5678, and
  §4.2 files that a merge reads neither again), so a Dispatch count
  needs a read, or the words name the kind with no count.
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
  :284; contacts.mjs:136-138; filed in §4.2, "A delete's Undo does not
  put back an account's created date, its merge mark or its last-edited
  time", and §2.2, a tab opened before §0.206's deploy), or by restoring
  a file made before the merge, whose rows `stamp` keeps as filed
  (backup.mjs:305-324, :355; read, not run); or (b) two merges of one
  record, sent together, both committed (merge.mjs:123 and :634 check
  it is not merged away, then :261 and :726 archive it with no such
  condition; §4.7, "Two concurrent merges of one record merged away both
  commit"). Which, for UKG, is unverified. On screen: Past merges offers
  no Undo on a row the Undo's rule refuses and shows why (`undoRefusal`,
  src/utils/mergeUndo.js:26-33; merge.mjs:787-789; PastMerges.jsx:68,
  :85), and the server refuses one sent, writing nothing
  (merge.mjs:596-597): "… was deleted after this merge …" for a record
  gone, "… is no longer merged into …" for one put back live or merged
  into the other survivor. Where both merges named the same survivor,
  both rows offer an Undo (mergeUndo.js:31): the first pressed is taken,
  the other refused after it (reasoned, not run). It matters for batch
  3: past merges' links need a backfill, Jeff's decision (the cleanup
  batch's design, P31), and one would go by these logs (reasoned; no
  backfill is designed). Recommended: before batch 3, with Jeff's go and
  read only, either read the reason on each of UKG's Past merges rows
  (Settings → Data → Find & merge duplicate accounts, and the contacts
  page, as an Admin; no Undo pressed), which tells a record deleted from
  one no longer merged into its survivor, but not which way, and lists
  the latest 50 of a kind (merge.mjs:753); or run one SELECT, counts
  only, of UKG's 'merged' logs whose record is missing, live, or merged
  into another record, of the pairs logged twice, and of its
  merged-away records no 'merged' log names; file the answer here.
- **Reports' "Contacts on this deal" leaves out of a survivor's last touch
  an activity that names a contact merged into it** (the cleanup batch's
  design, 18 Oct, P44; re-read 23 Oct; read in code, not run): Opportunity
  history's "last touch … · N activities" and Engagement tier for each
  contact come from `contactTouch(activities, c.id)` (ReportsTab.jsx:6319,
  drawn :6368 and :6393-6397), which counts an activity only when its
  `contactId` is that one id or its `contactIds` include it
  (historyFeed.js:63-65). A contact merge moves activities' `contactId` and
  deals' `contactIds`, not activities' `contactIds` (merge.mjs:658-683),
  and a save writes an activity's `contactId` as its list's first
  (activities.mjs:78; email-inbound.mjs:385-386) — so an activity that
  names the merged-away contact and not the survivor (further down its
  list, or first where a later save wrote its `contactId` back: the
  contact merge item, above) is not counted on the survivor's row, while
  since §0.209 the survivor's rail (ContactRail.jsx:272-279) and Reports'
  own Contact history (ReportsTab.jsx:5225, :5238) list it through
  `standsFor`. None at the census of 18 Oct 21:16 UTC, which found no
  activity naming a merged-away record by id
  (docs/design/cleanup-batch/DESIGN.md:8-10; not re-run); any contact
  merge since can make one. Batch 3's move of activities' `contactIds`
  (the contact merge item, above) closes it for merges after it; rows an
  earlier merge left would need a backfill, which nothing files yet
  (Jeff's decision). Recommended, only if wanted before batch 3:
  `contactTouch` takes the ids `standsFor(c, contacts)` gives and counts
  an activity once when it names any of them, as the Contact history's
  `cIds.some(…)` does — one call per id, summed, would count twice an
  activity whose `contactId` the merge moved to the survivor while its
  list still names the contact merged away (the call line is pinned
  whole, tests/history-feed.test.mjs:117).
- **Reports' "Contacts on this deal" draws a deal's contact ids raw — a
  merged-away contact as itself** (the cleanup batch's design, 18 Oct,
  P46; re-read 23 Oct; read in code, not run): Opportunity history lists
  each contact of the app's whole list, merged-away rows kept (handed
  whole at ReportsTab.jsx:2091), whose id the deal holds (:5944-5948,
  `oppContactIds.includes(c.id)` over `contacts`), never followed to the
  record it was merged into — the deal window and Home read a deal's
  people through `dealCommittee`, each id as its survivor
  (dealEngagement.js:142, :148-154; OpportunityModal.jsx:860,
  HomeTab.jsx:517). Such a row's ⋮ menu (`ContactRowKebab`, :4762, drawn
  at :6402-6407) offers "Remove from deal" and "Buyer Persona", whose
  save PUTs the merged-away contact's whole row (:6348-6351): the persona
  lands on the merged-away row, not its survivor (contacts.mjs:195-218
  writes the row its id names and reads no merge mark; its sanitize,
  :40-72, builds no merge column, so the mark stays). THE GUARD names the
  read to stay (tests/merged-away-lists.test.mjs:592) because "a stale
  whole-row save writing one back is OPEN_ITEMS §4.7's stale-write edge"
  — but that edge is an activity's or a task's held pair; a deal holds
  none, the merge rewrites the ids of every deal that names the contact
  (merge.mjs:672-683, one batch at :738), and every deal write follows a
  contact id it names anew to its survivor (opportunities.mjs:28, :297,
  :314-316, :415-417, :480-482; linkIds.js:79-99). An id a deal already
  holds is never asked again (linkIds.js:22-25, :121-122), so a
  merged-away id that reaches a deal stays through its later saves. What
  can still hand the panel one: a deal deleted since a backup taken
  before the merge, restored as filed (backup.mjs:352-362) — the
  clean-up keeps a link to any row of the org, merged away or not
  (_links.mjs:123, :212-214, :232-241), as the restore item in this
  section finds for an account's parent; a copy older than another
  session's merge — the app's deal (its lists are read on load and on an
  org switch, App.jsx:487-504), and after the panel's own add or remove
  the ids it sent (`setLocalContactIds`, :6284, :6338), which override
  the deal the app holds (:5944) until a deal is picked again (:6006),
  never the row the PUT answers (opportunities.mjs:612), so they keep
  the merged-away id after the server stored its survivor; and a deal
  save whose link check reads before a merge's batch and whose write
  lands after the merge read the deals (merge.mjs:673) — a race the code
  does not rule out; not run. The filter's other clause,
  `c.opportunityId === selectedOppId` (:5946), reads a column contacts
  lack (db/schema.ts:115-166). Near it, not it: §4.2's "The deal's
  contacts after a merge, a rename, a Reports edit" (the add and remove
  never update the app's copy) and its item on screens that save an old
  copy (Reports' persona edit sends the contact row). Recommended: the
  panel's people through `dealCommittee` (a merged-away id as its
  survivor, once — its rows also hold names with no id, which Remove and
  Buyer Persona cannot act on by id), its add and remove keeping the
  `contactIds` the PUT answers, and THE GUARD's reason at :588
  corrected; whether a restore follows a merged-away contact to its
  survivor, as a deal's create does, is Jeff's call (with the restore
  item's functions batch).
- **The backup restore after §0.205** (its reviews and re-check, 16 Oct;
  read in code, and run where said):
  - A row written whose answer was lost — a chunk's, then counted already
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
  - A member profile the file gives as JSON text is stored as a jsonb
    string; since §0.205 the clean-up counts it right (nothing), but never
    cleans it — its team, pins and (since §0.212) manager id stand as
    filed. Recommended: read a text
    profile that parses to an object back into that object as the restore
    stamps the row.
  - A code the database gives every time, outside classes 22 and 23 —
    54000 (an index row too large: a hand-made file's oversized id) or
    42703 (a column it lacks: the code ahead of the shared schema) — is
    counted not reached and said "Restore the file again", which never
    lands. Whether classes 42 and 54 count as refused is Jeff's call.
  - During an outage the row fallback sends each row of a failed chunk in
    turn, so a large file can outlast the function's time limit; the
    window then hears no answer and says the restore may have written
    records. How long is unverified.
  - A refused row's cause — the driver's words — goes to `console.warn`
    only; whether Netlify's function log shows it is unverified (memory:
    it shows no console output). The answer and the audit row carry the
    table and the count.
  - A row a hand-made file gives the id '' is counted restored but never
    cleaned (keepRestored keeps truthy ids). Older; rare.
- **A contact merge leaves activities' `contactIds` and tasks' chips on the
  merged-away contact** (the pre-ship sweep; older than §0.198). Its
  `tasks.contactId` and deals' ids move; the arrays do not. An untouched Save
  no longer puts the old contact back (§0.198's pre-ship round); the rows still
  name it, and a Save that does change such an activity's contacts writes
  `contact_id` from the list again — the merged-away contact (the re-check).
  Since §0.199 a held link is never asked again, so such an id is never
  followed to its survivor, and a stale whole-row save (a Tasks tab toggle,
  an activity's contacts re-picked) writes the merged-away id back into the
  scalar the merge had moved — the pair counts as held (§0.199's review). An
  account merge leaves contacts' `accountId` on the merged-away account the
  same way. Belongs with batch 3 (the merge moving contacts' `accountId`).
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
  either. The data move stays batch 3's.
- **A CSV overwrite batch empties the Account of a row that names none — DONE
  (§0.216, `ef075eb`):** the accounts, contacts and deals bulk PUTs hand
  `partialRows` the stored rows, so a key one row leaves out and another
  sends is written as stored, never empty (guide §18b106 rule 8).
- **A new activity prefilled from a contact or deal on a merged-away account,
  neither it nor its survivor in a rep's list**, is saved linked to the
  merged-away account (the sweep). Batch 3's move of contacts' `accountId`
  on a merge removes the shape.
- **A record matched by name or email can be a merged-away one** (§0.206's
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
  routes still open one** (the maps, 16 Oct; the cleanup batch's design,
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
- **A restore can land a live account under a merged-away parent**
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
  a contact on a merged-away account, as an account merge can (batch 3's
  item below). Recommended (a functions batch): the restore's clean-up
  treats a parent naming a merged-away account as stray — re-pointed to
  its survivor where the survivor is live in the org and fits the parent
  rule, else cleared and the account made an account, as for a parent
  that names nothing; with it, the rail's Parent Account row and chip
  say when a parent held already was merged away, and the guard's reason
  at :591 names the restore.
- **What §0.207's merge Undo leaves** (its design, reviews and re-checks,
  17–18 Oct; each read in code, or run where said):
  - **Two concurrent merges of one record merged away both commit — DONE (§0.218, committed `98a26e3`, pushed to dev 1 Nov: the batch opens with a claim on both records, each live and as read; Q18)** (the
    server map; reasoned from the code, not run): each passes the merge's
    check that the record is live, the second's archive write overwrites
    `mergedIntoId`, and two logs read 'merged' for one record. Since
    §0.207 the first's Undo is refused ("… is no longer merged into …"),
    and the second's puts back only the rows still holding its own
    survivor's id. Recommended: the merge's archive write conditioned on
    the record still live, aborting its batch as the Undo's un-archive
    does.
  - **The merge's own read-then-batch gap** (the server map; reasoned):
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
  - **A delete racing an Undo** (run by the review's server probe, the
    Undo's batch held mid-flight): a delete of the record merged away that
    reaches it after the Undo's un-archive waits for the batch, then
    deletes the record live, with the links the Undo put back — the
    DELETE's own read-then-write gap (its open-deal check and the tree its
    re-fits use are read before its batch, and its sub-accounts by the
    batch's first statement, before its delete waits on the Undo's lock;
    read in code, accounts.mjs). One that lands first leaves the Undo
    writing nothing (409).
  - **The races the Undo does not ask again** (stated in merge.mjs's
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
    reached by its log id alone (a default of Jeff's to veto, §2.4). Its
    Undo's busy mark clears before its list is read again, so the Undo is
    offered for a moment; a press then answers a true 409 (the review's
    proof lens).
  - **A Manager may merge and undo by the API, with no screen** (the
    client map, F5): merge.mjs's role gate admits Admins and Managers; the
    Find & merge pages are in Settings, an Admin's.
  - **tests/hook-deps.test.mjs does not see `deps || {}`** (the client
    map, F7): its guard matches `= deps`, and useMerge.js destructures
    `deps || {}`; harmless while App hands the hook a fresh object each
    render.
  - **Done in §0.294 (24 Nov) for the leads, the quotes, the price book and
    the library — each its own count (readList); coaching notes' and
    Dispatch's are left.** **The app's other loads keep an answer a later
    load overtook** (§0.207's design, as amended): leads, quotes, documents, coaching notes
    and Dispatch's; a merge moves none of their links but Dispatch's
    customers' and jobs' account (§4.2). SPIFF claims, whose account name a
    merge renames, are read once per org by an App effect whose `cancelled`
    flag drops an earlier run's answer, so none is overtaken today; reading
    them again after a merge and its Undo (§4.2's recommendation) would
    need the guard below. Recommended: the generation counter the five list
    loads now have (guide §18b100 rule 6).
  - **An account merge's audit count counts a lifted deal two or three
    times — DONE (§0.218, committed `98a26e3`, pushed to dev 1 Nov: each record once, `recordsTouched`; Q18)** (the server map): the summary adds every rewrite's ids, and a
    deal moved by id or by name and then lifted (D22) is in both, so "N
    references repointed" reads more than were moved.
- **Deals by name alone that a merge's Undo leaves on a site by their
  name — the first shape DONE (§0.219, committed `afb0578`, pushed to dev 1 Nov: the Undo reads the
  survivor's deals with no id by the name it carries after the Undo,
  `dealsByNameOn`, and asks it again in its batch; I28 (f)-(h)); the
  second stays filed** (Jeff, 18 Oct: "Ship as is, file the edge"
  — the Undo leaves such old deals where they are, the rare name-only
  case recorded for the merge batch, batch 3, to close; §0.207's second
  re-check and fifth cross-check, 18 Oct, each run on the test database
  where said, else reasoned from the code). The deal rule (§0.207; §4.2,
  D22's edges) keeps a deal off a site by its id, by its lift and — one
  with no account id that the merge renamed from the name of the account
  merged away — by its name (`toArchivedName`). But it reads the
  survivor's deals by id alone (`dealsOn`, `noDealOn`: the first shape
  below), and it never asks where the merge left a deal's name as it
  was, a restore that moves no deal, while the survivor's own name, put
  back, reaches only its deals by id (the second). So a deal with no
  account id — saved before §0.198, or taken since by the deals POST
  with none, as SK4's was — can still end on a site by its name, not
  counted:
  - **A lifted survivor goes back a site with such a deal naming it**
    (run: the second re-check's completeness skeptic, SK4, through the
    real deals POST, on 05's code — 200 with nothing kept, the Dock back
    under the Plant a site, the deal naming it and no other account).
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
  leaves them where they are, off the site (state §0.207). Options
  listed back with the shapes: for the first, read the survivor's deals
  by name too, as a move reads one (accounts.mjs `dealLifts`, D22); the
  second needs a write the merge never made.
- **Batch 3 of §1 item 1: CSV import and merge link by name** (read 11 Oct
  over 7e68f26; re-read 29 Oct over `aeafb2d` — docs/design/links-batch-3;
  its first bullet and the second bullet's account half — the account
  import's parent and conflicts, and the accounts bulk paths' parent rule —
  are §0.215's (3a, committed `321643e`); the second bullet's deal conflict and
  the third bullet — the contact and deal imports and the deals bulk paths
  — are §0.216's (3b, `ef075eb`); the rest are 3c-3d's —
  docs/design/links-batch-3,
  which holds what still holds, what changed and the design Jeff answered):
  - The account import gives a sub-account the first account whose name
    matches the Parent Account cell, in any case and any tier, with
    existing accounts searched before the file's own parents, a
    merged-away one's survivor after them (src/utils/importParents.js,
    §0.199). No refusal, and no line on the receipt. The accounts bulk POST
    and PUT refuse a parent that is no live account of the org, a
    merged-away one too (§0.199), but take a site as a parent, and
    `accountTier`, as sent: the rest of the parent rule and the tiers run on
    the single POST and PUT only (§0.198).
  - A conflict is the first existing account of the same name
    (CsvImportModal.jsx), and Overwrite writes onto that one. The row
    shows the name and phone only. A deal's conflict was the first deal with
    the same name and account name — since §0.216 (3b, `ef075eb`) one
    deal of the name on the deal's account, two refusing the row
    (planDealImport).
  - **Done by §0.216 (3b, `ef075eb`):** the contact import made an
    account for each company not in the caller's list (exact spelling within
    the file), posted contacts with no `accountId`, and its Overwrite changed
    `company` while keeping the stored `accountId`; deals imported with the
    account name only; the deals bulk POST and PUT took a site, or an account
    merged away, as a deal's account. Now a Company is one account linked by
    id, or a new company made once per `searchKey`, and an Overwrite
    re-links (Q4); a deal's Account is one account the deal window takes,
    sent by id; the deals bulk paths decide each row by the single save's
    rule (`bulkDealLinks` → `dealAccount.js dealLinkDecided`): a site
    refused, a merged-away id stored on its survivor under its name. An
    Overwrite that renames a deal's account naming no id still unlinks it
    (`bulkAccountLinks`). The contacts bulk paths still take any account id
    of the org, a merged-away one followed (`_links.mjs`); no screen sends
    one (guide §18b106).
  - **Done by §0.218 (3c, committed `98a26e3`, pushed to dev 1 Nov) (found unmarked 2 Nov):**
    the record merged away's contacts move to the survivor by id, and renames
    stay within the pair (a record with no id renamed only where no third live
    account has the name). Was:
    An account merge rewrites contacts' account names by name alone, and
    since §0.198 moves deals' `accountId` to the survivor (D14) — up to the
    account above it, Site Name the site, when the survivor is a site (D22)
    — and renames only its own deals and those with no id: a deal with no
    id is renamed by its name alone, so a same-named twin's id-less deals
    are renamed too (a twin's deals with an id keep their name). It never
    moves contacts' `accountId` (merge.mjs). Its comment says contacts have
    no account link; `contacts.account_id` exists and AccountRail lists by
    it. Since §0.206 the Accounts tab hides a merged-away account, so a
    contact still linked to it by `accountId` is in the People list of no
    account the tab lists: it is reached from the Contacts tab, and its
    chip opens the survivor, whose People list matches by id and so leaves
    it out (the survivor's Accounts-tab row counts it by company name,
    which the merge renamed). None at the census of 16 Oct 21:13 UTC, which
    found no live contact or deal naming a merged-away account, in any
    org; any account merge since can make one.
  - **Done by §0.219 (3d, committed `afb0578`, pushed to dev 1 Nov):** a merge is refused, nothing
    written, where it would close a loop, put a sub-account under a site or
    change a moved sub-account's tier (`mergePlacement`; Q7, Q8, Q19-Q21);
    `accountTier` left the field map; the scan marks such pairs. Was:
    An account merge re-parents the merged-away account's sub-accounts onto
    the survivor, and lifts the survivor to the merged-away account's parent
    when it stood under it, with no parent rule and no tier re-fit — but a
    survivor lifted to the top level is made an account, the only tier that
    fits there, and the undo puts its tier back (§0.198) — since §0.207
    only where the house parent rule lets it and, where the tier it gets
    back is a site's, no deal stands on it by id but those the deal id
    restore moves back to the account merged away (Jeff, 18 Oct: "Leave
    such deals and count them": such a survivor stays an account, its
    deals where they are, each counted — a site's own deals from before
    the merge too, as built (Jeff, 18 Oct: "Ship as is, file the edge");
    any other tier — a business unit's — goes back whatever deals stand on
    it); its `accountTier` field (the modal's field map) is written
    unchecked, and the log keeps no other tiers but each moved
    sub-account's (since §0.207, for the Undo's rule). A merge into a
    deeper descendant of the record merged away —
    its grandchild or below — closes a loop: the record's children go
    under the survivor (merge.mjs:236), and the survivor keeps its own
    parent, lifted only from directly under the record merged away
    (:249); the duplicate scan can offer such a pair, an identical name
    read as a duplicate before any hierarchy test (duplicates.mjs
    `classifyPair`; the merge Undo's server map, 17 Oct; read in code, not
    run). Merging an account that has sites into a site puts sites
    under a site; merging a top-level account into a business unit puts its
    units under a unit (the server critic's probes, 11 Oct). Recommended
    (batch 3): run placeAccount for each moved child with the survivor as its
    parent — refusing the merge when anything would sit below a site — re-fit
    the moved branches in the merge's batch, snapshot the old tiers so the
    undo puts them back, and fit `accountTier` or take it out of the field
    map.
- **Restyle LeadImportModal onto CsvImportModal's chrome,** retiring its old
  first-match column matcher. As recorded.
- **An end-to-end importer test:** a fixture CSV through all six modules.
  As recorded.
- **Past merges offers an Undo again until its list is read again — DONE (§0.218, committed `98a26e3`, pushed to dev 1 Nov: the mark released only after a read that landed; Q18)**
  (§0.210's browser check, 23 Oct; read in code): after an Undo's
  answer, the row says so ("Merge undone — “Tess Undoer” is its own
  record again.") beside an enabled Undo until the list's reload
  answers — still there four seconds after the Confirm on local `netlify
  dev` (the contact page; on the account page the reload had answered by
  then). `onUndo`
  releases the busy mark (`setBusyId(null)`, PastMerges.jsx:41) before
  `load()` (:43) answers, and the row's Undo reads the row's old status
  (`canUndo`, :69; the button :77-82). A second click asks the confirm
  again and sends a second Undo, which the server refuses, writing
  nothing (409, "This merge has already been undone." — guide §18b100
  rule 3; reasoned, not clicked). Recommended: the busy mark released
  after the list read again answers (`await load()` first).
- **The invitation import's one-found proof can be fooled by a delete in between** (§0.249, 13 Nov — the round-4 verifier (I4); read in code; theoretical — it needs a deletion in the same moments): after a request answered 201 with an answer that cannot be read, the import reads the roster again and counts a person invited by this import only where they are the one of their request found on it (`unreadOnRoster`, src/utils/importReceipt.js — users.mjs answers 201 when at least one of a request was invited, and a roster row carries no time or inviter). If another Admin deletes the invited person's row before that read, and one other address of the request was held before the import and refused, that one is counted invited and the invited one "not invited", and nothing says the proof failed. Recommended: none unless users.mjs's answer or roster row comes to say who invited whom. Low.
- **A handler's own TypeError reads "Its answer could not be read." without the rows it may have written** (§0.249, 13 Nov — the last pass's verifier (F2), noted, not the batch's; read in code; older): an import handler that throws a TypeError of its own (a bug) is said by `failureWords` — "Its answer could not be read." (CsvImportModal.jsx `runImport`; since §0.249 never the raw message) — but nothing is said of rows the handler may have written before it threw. Recommended: none until a handler is seen to throw one; the counts would have to travel with the throw (`ImportError`). Low.

### 4.8 Other UI

- **§0.299-§0.302 pushed to dev 26 Nov** (`44f6f3a..1982382`, Tests GREEN, `index-7K_6EKOJ.js`) after the scoped run over `fbbdfa9` (6,935/6,935, "Baseline: green.", 0 stale of 7,791, exit 0; Jeff, 25 Nov: "Run harness now") — every item below marked done or answered in §0.299-§0.302 is on dev, none yet on prod; **their dev check done 29-30 Nov** (as Jeff and as Karen, in QA — state §0.299-§0.302): passed, save the board's drop area — fixed since in §0.312 (built 30 Nov; not yet on dev); the full run of 27 Nov graded them (7,926/7,926).
- **§0.312 pushed to dev 30 Nov** (`a981624..2e02aea`, with §0.299-§0.302's dev-check record; `index-D3xu8jbE.js`) after the scoped run over `b1e0786` (1,971/1,971, "Baseline: green.", 0 stale of 7,953, exit 0; Jeff, 30 Nov: "Run and push"); CI's integration red once on §0.285's lock test, the re-run of the failed job (attempt 2) GREEN at 22:43:16 UTC — §0.312 is on dev, not on prod; its dev check PASSED 30 Nov (the board's drags in Jeff's Chrome, as Karen and as Jeff — under the board, over a column, in the margin, above it a cancel; every test deal put back; state §0.312).
- **§0.320-§0.329 pushed to dev 4 Dec** (`3b04814..da14289`, with their docs; Tests GREEN; `index-BhQWj0v1.js`) after the scoped run over `958a955` (7,784/7,784, "Baseline: green.", each of the 228 suites green alone, 0 stale of 8,545, exit 0, 5 h 07 min; Jeff, 3-4 Dec: "RUN SCOPED HARNESS", "Push dev to origin") — §0.320-§0.329 are on dev, not on prod; the full run stands for the prod ship (on Jeff's word); no dev check owed (§0.320-§0.328 checked on localhost; §0.329 changes no screen).
- **§0.330-§0.333 pushed to dev 6 Dec** (`73eca6e..32c6197`, with their docs; Tests GREEN; `index-DWH5hBDo.js`) after the scoped run over `da14289` (7,647/7,647, "Baseline: green.", each of the 231 suites green alone, 0 stale of 8,690, exit 0, 5 h 29 min; Jeff, 6 Dec: "Run scoped harness", "Push dev to origin") — §0.330-§0.333 are on dev, not on prod; the full run stands for the prod ship (on Jeff's word); no dev check owed (§0.332 checked on localhost; §0.330, §0.331 and §0.333 change no screen).
- **§0.334-§0.348 pushed to dev 10 Dec** (`32c6197..8992b24`, with their docs and the harness fix; Tests GREEN; `index-BdqW3u_W.js`; 03:47:24 UTC 11 Dec — 21:47 on Jeff's 10 Dec; Jeff, 10 Dec: "Push") after the full run of 8 Dec on `27a0dd6` (9,067/9,067), the scoped run over `27a0dd6` (9,954/9,955, 7 h 37 min — its one survivor, "contact deals: a nameless contact matches an empty name", a check §0.341 made redundant, fixed in `8992b24`) and the scoped run over `54151b9` (162/162, "Baseline: green.", each of the 253 suites green alone, 0 stale of 10,050, exit 0) — §0.334-§0.348 are on dev, not on prod; the deploy of `8992b24` built 126 functions and nine schedules, Pipeline alerts every 15 minutes. ~~**Dev check owed:** the rep path as Karen.~~ — **PASSED 12 Dec** (Karen, Accelerep QA, Jeff's Chrome; 52 checks from the sections and code, all as written, nothing written; the state header). Not on dev: the alert job's run — dev runs no scheduled job (`JOBS_ENABLED` off by design since §0.103; read 12 Dec as Jeff, Admin: `job-status` `enabled: false`, the `pipeline-alerts` heartbeat frozen at 9 Sep 17:00:41 UTC). **Owed after the prod ship:** salespipelinetracker.com's Settings → Connected apps / Workspace Health, Pipeline alerts as an Admin — "Last ran Nm ago · ok" within 40 minutes, no stall, and its finished passes every 15 minutes. The full run stands for the prod ship (on Jeff's word).
- **§0.260-§0.319 SHIPPED 2 Dec, the forty-eighth ship** (14:08:18 UTC, `git push origin dev:master`, `4a32c00..3b04814`; Jeff, 2 Dec: "Ship to prod"; Tests GREEN on dev and master; salespipelinetracker.com serving `index-CI5eSYjg.js`; prod's jobs ok on the new deploy) after the full run from `c42c5ac` (8,145/8,145). Owed now, each Jeff's: ~~§0.318's APP index~~ (built 2 Dec, 16:48 UTC (Jeff, 2 Dec: "Yes, build it")), the site's `ANTHROPIC_API_KEY` removed and retired and UKG's own AI key ("Left by §0.293" (a), (b)).
- **§0.315-§0.319 pushed to dev 2 Dec** (`4625977..c42c5ac`, with their docs; Tests GREEN; `index-bjNez1p5.js`) after the full run from `c42c5ac` (8,145/8,145, "Baseline: green.", each of the 219 suites green alone, none stale, exit 0; Jeff, 2 Dec: "Do full harness run and push to dev") — SHIPPED 2 Dec, the forty-eighth ship (below); §0.318's index on the APP database built 2 Dec after it (Jeff, 2 Dec: "Yes, build it"); no dev check owed (§0.315, §0.317 and §0.319 checked on localhost; §0.316 and §0.318 change no screen).
- **§0.313-§0.314 pushed to dev 30 Nov** (`1ba0443..4625977`, with §0.314's Do Not Contact answer; Tests GREEN; the bundle unchanged, `index-D3xu8jbE.js` — no client file changed; the deploy of `4625977` ready, its `quote-email` function rebuilt) after the scoped run over `2e02aea` (3,739/3,739, "Baseline: green.", each of the 215 suites green alone, 0 stale of 7,972, exit 0; Jeff, 30 Nov: "Run and push") — §0.313 and §0.314 are on dev, not on prod; no dev check owed (no screen shows either).
- **§0.303-§0.311 pushed to dev 27 Nov** (`d456b21..b1e0786`, Tests GREEN, `index-CAvQutPM.js`) after the full run (7,926/7,926, "Baseline: green.", each of the 212 suites green alone, none stale, exit 0; Jeff, 27 Nov: "Run full harness and push if green") — every item below marked done or answered in §0.303-§0.311 is on dev, none yet on prod; on screen only §0.305's Automations To placeholder, read in the served bundle (the scheduled jobs, the deal emails and the automations' runs draw nothing; held by the unit and integration suites on the push's CI); the full run graded every entry, §0.299-§0.302's too.
- **§0.284-§0.298 pushed to dev 25 Nov** (`3052024..fbbdfa9`, Tests GREEN, `index-DQkz61L4.js`) after the scoped run over `a05e7f1` (7,380/7,380, "Baseline: green.", 0 stale of 7,501, exit 0; Jeff, 24 Nov: "Run harness now and push if clear") — every item below marked done or answered in §0.284-§0.298 is on dev, none yet on prod; the dev check PASSED 25 Nov (as Jeff — Admin — alone; §0.287 and §0.288 tests only, §0.284 not replayed); no full harness run over them yet (prod ship).
- **§0.275-§0.283 pushed to dev 22 Nov** (`19b9787..a05e7f1`, Tests GREEN, `index-aLQeIb--.js`) after the scoped run over `19b9787` (5,781/5,783, "Baseline: green.", 0 stale of 6,723 — its two survivors fixed in §0.283; Jeff: "Scoped run, push dev") — every item below marked done or answered in §0.275-§0.283 is on dev, none yet on prod; the dev check PASSED 22 Nov (as Karen, Jeff — Admin — and Savannah Miller — Technician; §0.277 and §0.278 by §0.280's and §0.281's saves; §0.283 not replayed — nothing a member sees); the full harness run on `a05e7f1` (09:18:52-13:23:41 UTC, 4 h 05 min, from the harness copy): "Baseline: green.", each of the 199 suites green alone too, 6,727/6,727 caught (4,898 by the fast likely tests, 1,761 by the slow likely tests, 68 by the rest of SUITES), harness exit 0; the copy read back identical to the tree after.
- **§0.266-§0.274 pushed to dev 20 Nov** (`b54d6aa..19b9787`, Tests GREEN, `index-BI-SNf2P.js`) after the scoped run over `b54d6aa` (5,994/5,994, "Baseline: green.", 0 stale of 6,563; Jeff: "Yes. Run it") — every item below marked done or answered in §0.266-§0.274 is on dev, none yet on prod; the dev check PASSED 20 Nov (§0.269 not replayed — QA holds no accepted quote without a job; held by its integration suite).
- **Server writes that can answer a 500 after they committed** (the unknown-save census, 18 Nov — docs/design/unknown-save/census-D.md §2C and §5; read in code, re-read where marked; not this batch): documents create, new version, restore and delete run as separate statements (documents.mjs:359-371, 384-389, 406-411, 496-498); the invoice mirror runs as its own step; every dispatch POST and PUT writes, then re-reads in a separate SELECT (answering from `.returning()` would close it); the account and contact merges re-read after the batch. No unique index stands behind one job per quote, one live invoice per job, or one `(document, v)` — a retried new version stores a duplicate `v`. automations DELETE of an unknown id answers 200. The client's unknown-save rule says may-have over each; the server fixes are their own. Recommended: the documents and invoice writes in one `db.batch` first. Medium. — **the documents and invoice writes done in §0.267 (BUILT 19 Nov; Jeff: "Server atomicity")**: each write one batch, the job's mirror read in SQL inside it; a delete's files after its rows. Still open: the dispatch re-reads — **done in §0.268 (BUILT 19 Nov; Jeff: "Dispatch re-reads")**: every Dispatch write answers from its own write, a job's delete one batch — quote-to-job — **done in §0.269 (BUILT 19 Nov; Jeff: "Quote-to-job atomicity")**: the customer it makes, the job, its lines and its history one batch, the job answered by its insert — the merges' re-read — **done in §0.270 (BUILT 19 Nov; Jeff: "Merges' re-read")**: each merge answers its survivor from its own batch — the automations DELETE of an unknown id — **answered in §0.271 (BUILT 19 Nov; Jeff: "Fix the class")**: its 200 is the house rule (a Delete pressed again after a lost answer finishes quietly) and stays; the class it pointed at was the opposite — twelve delete-like paths answering a press after one that landed with a refusal in words — each now says "gone already" with a code the screen reads as done — and the unique indexes (a schema change on the shared database — Jeff's decision). Found in §0.271: (1) a quote Send back on a Draft the rep withdrew that still carries an earlier send-back note in the same words reads as a send back that landed — the quote as stored is that Draft with that note; only the repeated notice to the rep is not sent (Low; a marker of the last move would tell them apart); (2) a stale second tab's Delete of an account, contact, deal, activity or task gone since says "not deleted" and puts the row back — their 404s carry no code (the census's latent cases; Small) — **answered in §0.273 (BUILT 19 Nov; Jeff: "Stale-tab CRM deletes")**: each DELETE's 404 says `gone`; the row comes off, nothing said, never in the Undo; ids sent encoded; a Delete under its own Undo not sent. Found in §0.273 (read in code, not fixed): (1) the ownership check reads the owner, then the delete runs with no owner in its filter — a reassignment landing between lets a rep delete a row no longer theirs (contacts, activities, tasks; Small) — **answered in §0.275 (BUILT 20 Nov; Jeff: "Delete ownership race", then "Whole class")**: every write a rep's ownership check gates — thirteen, the saves and bulk overwrites too — carries the owner in its own SQL (`ownerMayWrite`; the accounts PUT's batch its claim); a row reassigned since the check is refused 403, the bulk overwrite counting it forbidden; (2) a stale tab can delete a merged-away contact or account (200 — its list holds them), after which that merge's Undo is refused (Small) — **answered in §0.282 (BUILT 21 Nov; Jeff: "Next race finding", "Refuse it" — reversing Q4's "deleting stays as it is" for merged-away records only)**: refused 409 `merged` in words naming the record it lives on in, nothing deleted, while its merge can still be undone (its survivor gone, it deletes as before); the screens read their list again. Found in §0.282 (read in code, not fixed): (a) a press deleting both a survivor and the record merged into it deletes both, and its Undo re-POSTs the latter as a live record without its merge mark (§4.2's restore gap); (b) a stale tab's save (a PUT) of a merged-away contact or account lands on a record no list shows — not traced (Low); (c) the Admin's `clear=true` still deletes merged-away records with the rest (by design: a direct request no screen sends); Found in §0.283's review (read in code, not fixed; pre-existing): (a) the contact rail's Save (ContactRail.jsx handleSave) awaits its duplicate check and then calls `handleSaveContact` with no org check — a writer in another file, which tests/late-answers.test.mjs cannot see (it reads a file's own writers only) — so a switch in that window would create a new contact with no Company in the org switched to (one skeptic stood, one refuted: the rail's backdrop covers the org switcher while it edits; a keyboard path and another tab's switch not traced) (Small); (b) the documents link and unlink loops (DocumentLinkPicker.jsx done(), RecordDocuments.jsx unlinkHere/linkExisting) send each next request with no org check — the server scopes each by org, so after a switch each 404s and nothing is written, but the rest of the last org's unlinks are dropped unsaid (Low); (c) the scan's writer list is per file — a cross-file read (the hooks' writers handed through useApp) would find (a)'s class (Small) — **(a), (b) and (c) answered in §0.284 (BUILT 22 Nov; Jeff: "Next race finding")**: the scan follows a writer a screen takes from `useApp()` or App from a hook (`hookWriters`, `contextWriters`, `takenWriters`); run over src it found exactly these four points, each now stopped at a switch, nothing said on the new org's screen — the rail's Save after its duplicate check, the picker's Done (and before its `close()`), Unlink here, Link existing. Found in §0.284 (read in code, not fixed): (i) following shared-state sets through a local helper adds three late points — DocumentUploadRail.jsx submit's `close()` (after an upload, which never settles once the org has changed), useCoachingNotes' `reload()` and useDocuments' `report()` (each checks the org itself) — none harmful today; the scan does not follow them (Low); (ii) the contact save's `contactModalSaving` (useContacts.js) is plain state, not org-bound: a save out at a switch holds the new org's contact rails ("Saving…", Save, Discard, × and Escape) until its answer, whose `finally` then clears it on the new org's screen (pre-existing; Low); (iii) useDocuments' `createDocument` and `addDocumentVersion` are outside the scan's writer set — they send through documentsStorage's uploads, handed `dbFetch` — safe because those never settle once the org has changed; a change there would go unseen (Low); (3) a `gone` is true when sent, but another tab's Undo or a stale edit's upsert (the accounts PUT) can bring the id back moments later — shown gone until a reload (Low); (4) the contacts Admin clear sends `clear=true` when the ids pressed are the whole list as loaded, wiping rows another tab made since, which its Undo cannot bring back (Medium — a delete wider than what was pressed) — **answered in §0.274 (BUILT 19 Nov; Jeff: "Fix contacts clear")**: every contacts Delete sends the ids pressed; no screen sends `clear=true` (the server's stays, Admin-only, for a direct request); (5) the activity and task Undo re-POST resets the created time and stamps the owner again (Low). Found in §0.275 (its review workflow, read in code, not fixed — each a check on a read, then a write with no owner in its filter, outside the six CRM files and each its own ownership rule): (1) the SPIFF claim PUT checks the rep's name and the claim's pending status on a read, then writes the whole row built over that read with only the id and org in its filter — a Manager's approval or a reassignment landing between is written back to pending or to the rep (spiff-claims.mjs; Medium — a rep's save undoes a Manager's approval) — **answered in §0.276 (BUILT 20 Nov; Jeff: "Fix SPIFF claim race")**: a save writes only what it names; a rep's only while the claim's rep and status are as the check read them; a Manager's Approve or Reject only while the claim is in the status the list showed (`fromStatus`; 409 in words, the list read again); (2) a quote's Accept checks the deal's owner (dealAccess) on a read, then writes the deal's ARR and the quote with no owner in either filter (quotes.mjs syncToOpportunity; Small) — **answered in §0.277 (BUILT 20 Nov; Jeff: "Quote Accept + email")**: every quote save is one batch behind the quote as read and its deal's claim, the value with it; a create behind the deal's claim; (3) a technician's job update checks their assignment on a read, then updates the job, writes its history and notifies the customer with no assignment in the filter (dispatch-jobs.mjs; Small) — **answered in §0.278 (BUILT 20 Nov; Jeff: "Next race finding")**: the write carries the job's last edit as read in its own WHERE; a miss read again — 404 off the job or gone, 409 `already` with the job when it holds what was sent, else 409 changed; every missed write's answer awaited (the review, twelve sites). Found in §0.278 (read in code, not fixed): (a) the dispatcher's own PUT decides its history's from-status and the customer notice's before on its read, and writes with the id alone — two dispatchers' moves in the same moment record a move from a status the job no longer held, or a notice twice (Low) — **answered in §0.285 (BUILT 22 Nov; Jeff: "Next race finding", "Notice trail and status link")**: the office's write reads the job `for update` in its own statement (`officeWrite`) and decides history, notice and audit on the job it replaced; the notice's link minted only where none is held, its trail appended as stored. Found in §0.285 (read in code; the map and the review): (i) the screens send their whole copy — Dispatch reads its jobs once, the Jobs editor sends every field on every Save, so a screen behind another member's change writes its old status and schedule back (a backwards move, a second confirmation) — **decided (Jeff, 22 Nov: "Do your recommended")**: every Dispatch save sends only what it changed, a status move naming the status it moved from, refused if the job moved since — **answered in §0.286 (BUILT 22 Nov)**: `src/utils/jobChanges.js`, the server's `missedOfficeJob` ('stale' / 'already' with the job); (ii) Schedule now, Hold, Mass-schedule and the time-off unassign update the board but not the copy the Jobs editor reads, so a job scheduled then opened and saved goes back to unscheduled (read in code, not seen in the browser) — **answered in §0.286**: one adopter (`adoptJob`) into both copies, `keepSent` for an unreadable answer. Found in §0.286 (read in code; its review and test agents): (a) a time edit in the Jobs editor, or a duration edit on a job with a start, sends the appointment group from the editor's draft with no check like fromStatus, so a reschedule another member made since it opened is written back, and the customer confirmed for the old time (pre-existing — every Save sent it before — narrowed; Medium: a `fromAppointment` held like fromStatus would close it) — **answered in §0.289 (BUILT 23 Nov)**: every Dispatch press (Schedule now, Hold and Release, Mass-schedule, the time-off unassign, the week drag) names the time and the crew its screen saw, and the Jobs editor the time when it sends any of it, the length or the status 'scheduled' — held in the write's locked read; found there (its review and test agents): (1) a New Job sent again with its held id is a full-row upsert that checks no status, time or crew — a create whose answer was lost, pressed again after another member scheduled the job, writes it back (pre-existing; Medium) — **answered in §0.290 (BUILT 23 Nov)** for the job, the customer and the location: a create sent again is answered 'idInUse' with the record as stored; left there: (a) the same upsert in technicians, vehicles, equipment, schedule blocks and service plans — a technician's resend unlinks a login linked since, a unit's clears a check-out (Medium; plan visits and job line items are upserts by design) — **answered in §0.291 (BUILT 23 Nov)**; left there: two old-list entries of one id, the first already in the tables, say nothing was missing (Low); text typed into a vehicle, unit or plan form while its Save is out is dropped when it lands, or when its press is answered with the record and nothing was typed before it (pre-existing; Low); those panels left while a press is out say nothing of its answer (Low); (b) New Job's ids are keyed by what it sends: a press corrected after a lost answer makes a second job, or customer (pre-existing; Low); (c) a create cut off between its insert and its audit leaves no audit row (Low); (d) a customer edit sends its whole draft, and the Jobs editor sends its address on every Save, so a stale form writes another member's edit back (pre-existing; Low); (e) the first address New Job makes for a customer an earlier press made is marked its default, even beside one another member gave it since (pre-existing; Low); (f) a job create takes invoiceAmount, invoiceStatus and invoicePaidAt from a body (pre-existing; no screen sends them; Low); (g) a refusal after a press that may have landed still says "was not created" (Low); (h) text typed into the customer form while its Save is out is dropped when it lands (pre-existing; Low); (i) that form's `overStored` judges field by field, so another member's half of an address can show beside the member's own, saved only by their Save (Low); (2) the Jobs editor, refused over another time, does not say a time typed WHILE its Save was out was dropped, and says "choose yours again" when the member had typed the very time now stored (new in §0.289; Low, run); (3) Mass-schedule reads its status from the board and its time and crew from its plan, so a job whose status alone moved on the board while the plan was open is put to scheduled (pre-existing; Low); (4) the units a job reserves (assignedEquipmentIds) are not in what a save names (pre-existing; Low); (5) a Schedule now, hold, Mass-schedule, time-off unassign or editor Save whose answer proved nothing leaves its base as it was — the same press again is answered 'already' when it had landed, a different next press is refused as stale, the member's own change said as another's (new in §0.289, nothing written; Low); (6) a moved status still says "it changed since you opened it" on the board, the week drag, Mass-schedule and the time off, which opened nothing (Low); (b) a hold or time off with nothing to change sends nothing and says done, though the server may have moved the job since (Low); (c) a landed editor Save calls `setSelectedId` with the saved job's id, so a member who picked another job while it was out is taken back to the saved one (pre-existing; Low); (iii) a New Job sent twice at once writes "Job created" twice and the second's number over the first's (Jeff left it filed; Low); (iv) the held-link exemption (checkLinks) still decides on the PUT's read — a crew member removed and deleted between the read and the write is written on (pre-existing; Low); (v) a DELETE landing after the office's write leaves its history row (no foreign key), sends its notice and answers the job gone (pre-existing; Low); (b) a technician may set any of their allowed statuses from any status (`TECH_STATUS_ALLOWED` checks the target, never the move) — a direct request completes a cancelled or unscheduled job, and the job card, which never reloads its jobs, keeps its old buttons after a 409 'changed' so a second press does the same (Small — check the move against the screen's `TECH_NEXT`; the review) — **answered in §0.281 (BUILT 21 Nov; Jeff: "Next race finding")**: one rule for the card and the server (`techMoves.js`); a move not from where the job stands, or a status kept that the job does not hold as pressed, is a 409 `stale` with the job, which the card shows; (c) TechnicianView defines `Section` inside the component (the house rule): every busy flag re-renders a new component, so each card closes after its Save, its open state and any words it said lost (seen in the browser check; Small) — **answered in §0.281**: `TechJobSection` at module scope; a press leaves the card open, its notes and words kept (seen in its browser check). Found in §0.281 (read in code, not fixed): (1) a card that changes list on a refusal (a job completed since moves to "Recently completed") is still a new card there — its words lost (Low); (2) the technician's jobs are read once — a dispatcher's change reaches the card only by a refusal or a reload (Low — a refresh on focus would do); (4) the quote email checks the deal's owner on a read, then emails the customer and moves the quote to Sent with no owner in the filter (quote-email.mjs; Small — the email cannot be taken back) — **answered in §0.277 (BUILT 20 Nov)**: the send claimed before the email, on the quote as read and its deal's claim; a failed send puts it back. Found in §0.277 (read in code, not fixed): (a) the Quotes screen's Save sends the whole quote as its form holds it (useQuotes `{ ...formData }`), so a screen loaded before another save — an approver's, a second tab's — puts that save's changes back; the server's claim guards its own read-to-write window, not the screen's copy (Medium — the screen would send what it saw, as §0.276's `fromStatus`, or only what changed) — **answered in §0.280 (BUILT 21 Nov; Jeff: "Next race finding", "Refuse if changed", "Keep editor open", "Remove the button")**, wider than filed (a stale Save draft's status was a move — it undid approvals and withdrew submissions; a stale Withdraw, Approve or Send went over changes): every quote handed out carries its stamp and every press names it — a quote changed since is a 409 `stale` with the quote as it stands, nothing written, an earlier press of the caller's that landed `already`; the line editor sends only what changed and stays open when refused; Save draft is gone. Found in §0.280 (read in code, not fixed): (1) the line editor unmounts when the Build view or the sub-tab changes — its typed work lost, a held one's too (the review; Low); (2) a New version is built from the screen's copy of the highest version, its lines and terms sent in the create — a tab loaded before another tab's change copies the older lines (Low — the server could copy from the version as stored); (3) missedQuote's `already` for a move inside the save's own window (§0.277) reads the status alone — another member's same move in that moment is said as done (milliseconds; Low — `pressLanded`'s caller check would do); (4) a stale refusal is said twice, in the tab's banner and in the editor (wording; Low); (b) a quote email Resend took whose answer could not be read (a thrown fetch after the send) puts the quote back to unsent though the customer has it (Low); (5) a lead request's cancel checks it is pending on a read, then deletes with no status in the filter — one a Manager approved between is deleted, its history with it (lead-requests.mjs; Small) — **answered in §0.279 (BUILT 20 Nov; Jeff: "Next race finding")**, read as the file's class: a cancel and a deny only while the request is pending, in their own WHERE; an approve one batch claiming the lead (first), the request and the requester, then assigning, approving and denying the siblings; a miss read again and said in the checks' words (`missedRequest`). Found in §0.279 (read in code, not fixed): (a) the request POST checks the lead is unowned and the caller has no pending request on it on a read, then inserts with no claim — a lead assigned between gets a pending request (its Approve then refused "already assigned", a Deny clears it), and two presses with different ids at once can both insert: no unique index on a rep's pending request for a lead (`lead_claim_requests` holds only its org index; Low — an index is a schema change, additive); (b) the manager's Approve or Deny refused because the other press resolved the request differently (409 "already <status>", no `already` code) says the server's words but leaves the request drawn pending with its buttons until a reload (Low; the review refuted it as a defect 2-0 — the words say what it is). Pinned, not changed: a single PUT on a row deleted since its read writes it again (its upsert's insert arm) — (3) above, now staged by tests/integration/owner-race.itest.mjs; the accounts PUT alone refuses it (its claim). Found in §0.267: Void's confirm button reads "Delete" over a status change that keeps the invoice (DispatchTab InvoicePanel `voidIt` → `showConfirm(…, go, true)`) — Small, wording — **answered in §0.272 (BUILT 19 Nov; Jeff: "Void button wording")**: read as a class — five danger confirms that are not deletes (the Void, the Audit log's Rotate secret and Remove, the Sales Manager's Remove SPIFF, a product's Deactivate) now name their button; THE GUARD (tests/house-dialogs.test.mjs) parses every confirm. Found in §0.272: (1) those buttons stay red — **decided (Jeff, 19 Nov: "Keep red")**: a danger confirm's button is red whatever it names (a Void, Rotate, Remove, Deactivate, Discard); the style guide's red is for delete and danger confirms; (2) dead code: QuotesTab's `handleDelete` ("Delete this product?") has no caller (the Price Book draws no Delete), and useQuotes' Deactivate confirm is never reached (`handleDeleteProduct`'s one caller passes no `showConfirm`) — remove when next touched (Small).
- **Parts 1, 2 and 6 BUILT 18 Nov (state §0.261; guide §18b134), pushed to dev 18 Nov (`4a32c00..bd58dd5`, Tests GREEN) after the scoped run (5,411/5,412, its survivor retired as an equivalent mutant), the dev check PASSED as Karen 18 Nov — not yet on prod. **Part 3 BUILT 18 Nov (state §0.262; guide §18b134 rules 6-9)** — LeadsTab, QuotesTab and useQuotes (the quote and product creates' ids), ReportsTab, the Sales Manager's three throws; browser check PASSED as Karen; harness deferred; pushed to dev 18 Nov (`bd58dd5..a68fa60`, Tests GREEN, `index-DaNzGICV.js`) after the scoped run (5,534/5,535, its survivor repointed), the dev check PASSED 18 Nov — not yet on prod. **Part 4 BUILT 18 Nov (state §0.263; guide §18b134 rules 10-11)** — DispatchTab, its twenty sites; New Job's creates and the job editor's new address keep one id; browser check PASSED as Jeff (Admin); harness deferred; pushed to dev 18 Nov (`bd58dd5..a68fa60`, Tests GREEN, `index-DaNzGICV.js`) after the scoped run (5,534/5,535, its survivor repointed), the dev check PASSED 18 Nov — not yet on prod. Found in §0.263: a job POST sent again with its id writes a second "Job created" status-history row (dispatch-jobs.mjs); the Jobs view lists a job New Job made only after a reload. Small. — **done in §0.266 (BUILT 19 Nov; Jeff: "Small follow-ups")** (with every Dispatch create's audit of a row it held). **Part 5 BUILT 18 Nov (state §0.264; guide §18b134 rules 12-13)** — Settings and its senders; every screen now follows the rule (tests/unknown-save.test.mjs's PENDING empty); browser check PASSED as Jeff (Admin); harness deferred; pushed to dev 18 Nov (`bd58dd5..a68fa60`, Tests GREEN, `index-DaNzGICV.js`) after the scoped run (5,534/5,535, its survivor repointed), the dev check PASSED 18 Nov — not yet on prod. Found in §0.264: a team's or territory's edit (or a team Delete) pressed again after a press that landed comes back stale, and the member rows for the change that landed are never sent — a renamed territory's members keep its old name (Medium) — **done in §0.265 (BUILT 19 Nov; guide §18b134 rule 14; Jeff: "Fix the team and territory retry finding")**: a stale refusal whose latest list already holds what the press sent is that press landed — the member rows sent; the territory Delete, Assign and the profile's owed move too; browser check PASSED as Jeff (Admin); harness deferred; pushed to dev 19 Nov (`a68fa60..b54d6aa`, Tests GREEN, `index-Cd0cnDt_.js`) after the scoped run over `a68fa60`, 4,323/4,323; the dev check PASSED 19 Nov (Jeff — Admin: a territory renamed, its answer dropped, saved again — found landed, its rep's row sent) — not yet on prod; the invitations' all-failed 400 holds Send even when every row was simply invalid — users.mjs answers only `errors`; a server marker on the rows that may have gone would tell them apart (a decision); the held create buttons are held per opening of their window — closing it re-arms Create, the list not read again (Small) — **done in §0.266 (BUILT 19 Nov; Jeff: "Small follow-ups")**: the hold is the panel's; Export's request status put back on the server's own refusal restores the pressed row whole (rule 6; Small) — **done in §0.266 (BUILT 19 Nov; Jeff: "Small follow-ups")**: the status alone sent and put back; several panels' comments still say a failed save "was NOT saved" (cosmetic) — **done in §0.266 (BUILT 19 Nov; Jeff: "Small follow-ups")**.** Found at build, for Part 3 — done in §0.262: the Price Book's Delete said nothing when refused (it says so now; it does confirm first — census-A row 38 said not); Part 3's tests that stubbed dbWrite without `unknown` (refusal-sweep `writeRefusals`) moved. Still open: useQuotes `handleDeleteQuote` and useUserHandlers `handleDeleteUser` have no caller — **done in §0.266 (BUILT 19 Nov; Jeff: "Small follow-ups")**: both removed; Part 5's tests stub dbWrite's answer without `unknown` (the Sales Manager's `saveExtra` reads writeSettings') — move them with Part 5. Found in §0.262: Reports' saved-reports list load reads a refused read as no reports (`.then(r => (r.ok ? r.json() : { reports: [] }))`, ReportsTab.jsx) — a read that failed drawn as none (§0.247's rule). Small. — **done in §0.266 (BUILT 19 Nov; Jeff: "Small follow-ups")**: said, with Try again.
- **One rule for a write whose answer proves nothing — decided 16 Nov; designed and answered 18 Nov (docs/design/unknown-save: DESIGN.md, ANSWERS.md, the four census maps); Parts 1, 2 and 6 built and pushed to dev 18 Nov, Parts 3-5 built and pushed to dev 18 Nov (the line above) — every Part on dev, none yet on prod** (18 Nov, Jeff: "Unknown-save rule"; Q1-Q4 "Recommended"). **The census corrected (2):** every function's 500 carries words (`serverErrorBody`, "Internal server error") and about 40 write paths can answer it after committing (census-D §2C — the quotes PUT to Accepted, every dispatch POST and PUT, documents, the users invite, revoke and delete, the merges), so only a 4xx in the server's words proves nothing was written (Q1, `heardRefusal`); an unknown answer keeps the change on screen with a kept may-have notice (Q2). As decided 16 Nov (Jeff, 16 Nov: "A", Claude's recommendation after a re-read of the code and a critic's check; was §2.4, from §0.249's F4): (1) a write that got no answer of the server's own — a request that threw (`dbWrite`'s status 0, `NETWORK_ERROR`), a gateway's page, a wordless answer — says it may have been saved and to reload to see, on every screen, the screen marking the state not known rather than rolling back (the Kanban drag and the header's profile save roll back today); (2) a refusal in the server's own words keeps "Not saved" / "Not …" — re-read 16 Nov: the users and settings edits cannot answer 500 after writing (since §0.292 `resolveCaller` throws, read by users.mjs only before its write and by settings.mjs not at all; then: `resolveCaller` and both `writeAudit`s catch their own errors; `getCallerName` throws only with no org), so their own 500 proves nothing was written; documents.mjs writes its rows with no transaction (:359-370) and keeps its maybe rule; (3) a create keeps one id across its retries, as Closed Lost does (useOpportunities.js:263), so a second press after a create that landed is refused "already in use" and read as landed — today a new activity (useActivities.js:129) and Quick Log (QuickLogFab.jsx:174) make a fresh id per press, so "Not saved" after a lost answer invites a duplicate. It moves pins: the three Sales Manager saves' "Not" on a throw (F4's harness entries; tests/refusal-sweep.test.mjs, tests/settings-saves.test.mjs). Census 16 Nov (grep): 35 `dbWrite(` calls in 17 files besides storage.js. Medium.
- **A figure read off a list cut for display — FIXED §0.353 (14 Dec; Jeff: "Fix the other figures in one batch")**: the three below each read the whole list, rendered past its cut by a test; the reviews found a report delivery's "more rows" line, the report builder's group count, three bar scales and three panels of shares cut unsaid, of the class, fixed in the batch; THE GUARD tests/cut-figures.test.mjs (guide §18b180). Found then, not changed:
  - **Backups' "Backups stored" and "Total size"** (src/Tabs/settings/data/BackupDetail.jsx `stored`) read the backup GET's list, which the server cuts at 500 rows newest first (backup.mjs `LIST_LIMIT`), every kind counted toward it and nothing said when it is reached. The schedules make at most 180 in the 90 days a snapshot may be kept (Every 12 hours); past 500 needs some 320 more manual, failed or restore rows in that window. Recommended: the GET hands out the stored count and size of every row, or says when it cut.
  - **A deactivated member counts as a rep** in Reports' rhythm grid (`repsInScopeOf`, src/utils/reportScope.js — by name, role and the slice, never `active`) and the Distribute Leads rail (LeadsTab.jsx `reps` — id, name and not ReadOnly): since §0.353 the Coaching flag reads every rep in scope, so in an org with more than 8 reps a deactivated rep with no activity is flagged; the rail draws them lightest first, and Auto-assign hands leads to them round robin (unchanged). Other screens read `active !== false`. Jeff's to decide: who a rep is here.
  - **Dispatch's override audit names only the shortlist's blockers** (DispatchTab.jsx `overridden` = the 5-technician shortlist's pressed-past blockers); a held crew (§0.115) seeds the added crew from the job's stored crew, which can hold a technician off the shortlist. Not read through: whether such a technician's blockers are asked ("Assign anyway?") or recorded elsewhere at Schedule now — an open question.
  Fixed in §0.353:
  - **Reports → Pipeline, "Deals at risk"** (src/Tabs/ReportsTab.jsx `dealsRisk`, `.slice(0,5)` then `${dealsRisk.length} open deals have risk flags`): with 9 flagged the header reads 5, and nothing says 4 were left out.
  - **Reports → Activity, the Coaching flag** (`heatRows` sorted busiest first, `.slice(0,8)`; `lowReps` read from those rows): with more than 8 reps in scope the quietest — the ones the flag is for — are cut before it looks; with the 8 busiest active, no flag shows at all.
  - **Leads → Distribute Leads rail** (src/Tabs/LeadsTab.jsx `loadByRep` lightest first, `.slice(0, 8)`; `maxLoad` from those 8): the bars scale to the 8th-lightest rep's load (4 leads drawn as a full bar beside reps holding 20 and 25), the heaviest reps not shown and not said; the counts beside the bars are right.
  - **A report delivery's "… N more rows in the app"** (src/utils/reportDelivery.js `deliveryTable`): it counted the 200 groups the engine was asked for, less the 25 drawn — 669 groups read "175 more".
- **The quote PDF's date is the server's day, not the org's** (§0.235's
  review, 9 Nov; the function host's timezone not read): the footer's date
  is `new Date().toLocaleDateString('en-US', …)` on the host
  (`netlify/functions/_quotePdf.mjs`). If Netlify runs functions in UTC, a
  quote downloaded in a Chicago evening is dated the next day. Whether an
  org's timezone is stored anywhere was not read; the browser's date sent
  with the request is the other way.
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
- **The quote PDF and email do not mark an untaxed line** (§0.241, 10 Nov): a quote with a rate taxes only its taxable lines and the Tax row says the rate, but neither document says which lines it left out — the version compare has a NOT TAXED pill (QuotesTab.jsx:519); the PDF (`_quotePdf.mjs`) and the email (quote-email.mjs) nothing. Recommended: a "Not taxed" mark on the line where the quote has a rate and is not exempt. Low.
- **A quote PDF landing after another quote was opened still downloads** (§0.246, 11 Nov — Part 7's build; read in code): within one org, a Download PDF answered after the member opened another quote still downloads its file, named for its own quote (the name taken at the press); a PDF not made is said only when its quote is shown again (`pdfError.quoteId`). After an org switch nothing downloads or is said. Guide §18b125 rule 9's "an answer for a record no longer shown writes nothing and says nothing" may call for dropping the file too — Jeff's call. Low.
- **Fixed in §0.242 (10 Nov; SHIPPED 16 Nov, the forty-sixth ship; guide §18b125 rule 5 — `handleSaveProduct` answers `{ ok, error | quiet }`; the form closes only on success and draws the server's words).** **The Price Book closes the product form on a refused save without a word** (§0.241's review, 10 Nov; older than §0.241): `handleSaveProduct` (src/hooks/useQuotes.js:149-152) sets `productModalError` and returns null on a refusal — a 400 such as `taxable`, or a 403 — and nothing draws `productModalError`; CatalogTab's save (QuotesTab.jsx:1094-1095) sees no refusal and closes the form, so the edit is lost and nothing is said. Recommended: throw on a refusal, so the form stays open with the words. Low.
- **Est. margin and the average discount leave out the deal discount** (§0.241's review, 10 Nov; older than §0.241): the tab's `calcLineTotals` (QuotesTab.jsx:104-112) works both from the lines' subtotal (`netTotal = t.subtotal`), so a quote with a deal discount shows a margin and an "N% off list" above what it earns. The totals block's rows include the deal discount since §0.241. Recommended: work both from `totalValue`. Low.
- **Day words from 24-hour spans** (the save cleanup design's OUT, 10 Nov; as recorded): AdminView, AuditDetail, BackupDetail's `fmtWhen`, ExportDetail, ApiKeysDetail and TasksTab's `fmtAgo` say "yesterday" or "N days ago" from a span of time rounded to days, not from calendar days (§18b123 rule 1's class, for words). Recommended: `calendarDays` where a day is said. Low.
- **Home's "completed this week" compares an instant's text with a day** (the save cleanup design's OUT, 10 Nov; read in code): src/Tabs/HomeTab.jsx:476-479 takes `t.completedDate || t.updatedAt` and compares the text with the week's first day (`comp >= weekStartStr`) — an `updatedAt` instant compares by its UTC day. Low. Beside it, not read: the format of Dispatch's certificate `expiresAt`.
- **The API docs on quotes** (the save cleanup design's OUT, 10 Nov; read in code): public/api-docs.html:914 says the quotes PUT "Upserts by `id`"; its status list (:827) names Draft, Sent, Viewed, Accepted and Declined; :832's "dealDiscount … (0–100)" is true since §0.242. Recommended: correct the two with the next API docs pass. Low. **Since §0.250 (14 Nov):** the quotes PUT's sentence is corrected — "Updates the quote with this `id`. A quote this organization does not hold is a `404`: a PUT never creates a quote (create one with POST)." — and a quote's `createdBy` is "Set by the server", the create's example sending neither it nor `quoteNumber` (a note says the server issues the number); the status list stands. The same wrong claim stands on four more PUTs (the review's behavior and rule lenses; read in code; older): opportunities (:503, "Upserts an opportunity by `id`", with an "Upsert behaviour" callout, :504, "If a record with this `id` doesn't exist, it will be created"), accounts (:632), contacts (:719) and leads (:796), each "Upserts by `id`" — while each PUT answers 404 for an id the organization does not hold (opportunities.mjs:567, accounts.mjs:380, contacts.mjs:213, leads.mjs:223). Recommended: the quote's sentence on each, the callout dropped, with the next API docs pass. Low.
- **The API docs on webhooks leave out keys the server sends** (§0.247, 12 Nov — the second review's verifier, "a docs-completeness note for the next API docs pass"; read in code): §0.247 put the right `webhooks` / `webhook` / `{ success: true }` keys on public/api-docs.html, but it does not name the GET's `supportedEvents`, a row's `createdAt`, `updatedAt` and `secretMasked`, or the PUT's `rotateSecret`, answered with `newSecret` (netlify/functions/webhooks.mjs). Recommended: add them with the next API docs pass. Low.

- **Reports' Activity History declares eleven sub-components inside
  itself** (the cleanup batch's design, 18 Oct, §1 row P40's eighth item;
  re-read 23 Oct; read in code, not run): `ActivityHistoryTab`
  (ReportsTab.jsx:5023-6537) holds `EventRow` :5371, `PeriodPill` :5419,
  `KpiCard` :5426, `FilterBar` :5448, `EventFeed` :5460, `AccountGlance`
  :5489, `ContactGlance` :5519, `ActivityMixPanel` :5559, `InsightPanel`
  :5574, `SubTabBtn` :5586 and `ActionButtons` :5688 in its body and draws
  each as an element. Each of its renders (a keystroke in the account or
  contact search, `accSearch`/`conSearch` :5038-5039, or a pill, filter,
  sub-tab or Save click) remounts the ones on screen, the event feed and
  every `EventRow` with them (CLAUDE.md: module scope only; guide §16).
  `check:inline` counts all eleven churn-only, so the gate passes: its
  `riskOf` (scripts/check-inline-components.mjs:72-83) looks only for an
  `input`, `textarea` or `select` or a `use*` call, and none has one. A
  pill, filter, sub-tab or Save `<button>` is remounted by the state its
  own click sets, which would drop keyboard focus (not run). A twelfth,
  `Toolbar` :5435, is drawn nowhere (only `{/* Toolbar */}` comments,
  :5721, :5783, :5970). The design's "eight" (:5357-5688 on 7ee14fe)
  undercounted: twelve were there too. Recommended: hoist the eleven to
  module scope beside `EntitySelector` (:4995), each closure read made a
  prop (`period`/`setPeriod`, `showFilter`/`setShowFilter`,
  `historySubTab`/`setHistorySubTab`, `accountEvents`/`contactEvents`,
  `saveReportState`, `handleSaveAsReport`, `handleExportPDF`) and the
  body's own helpers (`typeConfig` :5362, `typeLabels` :5369, `fmtMoney`
  :5298, `filterEvents` :5317, `groupByDate` :5338 with the `parseLocal`
  :5330 it calls) moved out or passed; then `npm run check:tdz` (guide
  §18b0, "Hoisting a component strands its closure reads"). Delete
  `Toolbar`. Opportunistic; eleven of the churn-only count below.
  (Named again by the refusal sweep's OUT, §0.245, 11 Nov; and by
  §0.246, 11 Nov — `ActionButtons` still declared inside
  ActivityHistoryTab, which §0.246 gave a refusal banner and
  `handleSaveAsReport`'s words; the new UI it added is inline JSX or
  module scope. Named a third time by §0.250, 14 Nov — the reports
  mapper and builder: `ActionButtons`, now ReportsTab.jsx:5822, still
  declared inside, holding two of the three "Save as report" buttons.)
- **The document link picker says "Opportunitys" and "Activitys"**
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
- **A refused forecast call is said only on the Team and Admin sub-tabs**
  (§0.205's review, 16 Oct; read in code; older): the Forecast sub-tab
  draws no save state, so a call refused there — a rep removed or re-roled
  in another session, 404 or 403 — flips back to the old figure with no
  word, and its "Not saved — {rep}: …" line shows later on another
  sub-tab; a later success never clears it. Recommended: draw the save
  state above the sub-tabs, and clear an error on the next success.
- **A Pin answered with a server error reads as not saved** (§0.205's
  second fix round, 16 Oct; read in code; older): togglePin shows the
  server's words, or "Pin not saved — HTTP 500", and keeps the window's
  pins, though a 5xx may come after the write landed (§0.203's rule).
  Recommended: the no-answer words ("reload the page to see whether the
  report was pinned").
- **The Sales Manager tab has one status line for every save** (§0.204's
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
  (`quotaSending`), and a claim's outcome never replacing any save's.
- **A refused quote save's words follow the user to another org**
  (§0.204's review, 16 Oct; read in code; older): `quoteModalError` is
  App-level (useQuotes.js), cleared only when a quote save starts, with no
  org-switch reset and no dismiss — org B's Quotes banner shows org A's
  last refusal until a quote save starts in B. Since §0.204 a refused New
  version is shown only there. Recommended: reset it on an org switch.
  (`productModalError` was App-level too, read by no screen — removed in §0.242.)
- **Save on an account rail whose account has left the screen's list creates
  a second account** (the pre-ship sweep; as in prod — which screen can leave
  a rail open on a row gone from the list is unverified).
- **Back from a sub-account's rail to a parent the user can't open** shows an
  empty rail titled "—" (the sweep; as in prod).
- **An activity's chip for a contact outside the caller's list reads
  "Unknown contact"** (the sweep; as in prod) — the task rail says "Contact
  not in your list" (§0.198).
- **A task chip with no id** (none stored today, SELECT 12 Oct) is dropped by a
  Save that changes the task's contacts, as before §0.198 every Save did.
- **QuickLog's kept draft can save a deal its Opportunity list no longer
  shows** (the sweep; as in prod), after a pipeline or view change.
- **The profile panel's Email signature box reads blank once the panel is
  opened.** The avatar's click re-seeds the form without the signature
  (App.jsx seeds it on load). A save then sends none and the stored one is
  kept, so nothing is lost, but the box misleads. The fix is one key in
  AppHeader.jsx's avatar onClick (`emailSignature: myProfile?.emailSignature
  || ''`): its own one-line item, after §0.196. Read 11 Oct (§0.196).
- **The profile panel's automatic timezone save shows "Not saved".** Each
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
- **Typed lists still drawn whole, with no cut and no ranking** (§0.194 put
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
- **The search fields' keys** (as recorded by §0.194's readers): no list
  takes arrow keys, Enter or Escape; Enter in the deal window's Account
  field submits the form; Escape with the activity rail's list open closes
  the rail; the four rail Typeahead copies remain. Log Activity's
  Opportunity list closes on blur since the §0.198 fixes, as the account
  picker's and the task rail's do. Recommended: one shared, module-scope,
  portaled field (guide §16), as its own batch.
- **The duplicate warnings cut at three, unranked and silent** (AccountRail's
  and ContactRail's `dupWarning.slice(0, 3)`); "Open existing" opens the
  first. G1 cannot see a list held in React state, so tests/search-match
  names them in G1_BLIND; they are not held. §0.194.
- **The deal notes' @mention matches the start of a name** (the text after
  "@" as typed, which can hold spaces), in the roster's A–Z order, six with
  the count since §0.194. The alternative — any word of the name, ranked
  ("@smi" would find Ann Smith) — is Jeff's to decide: the mention is read
  out of the note as it is typed, so a looser match keeps the list open
  mid-sentence, where Enter inserts a mention. §0.194.
- **The Leads Cockpit's "Search leads…" is a label, not a field** (a
  `<span>` in CockpitView; the Triage view's search is an input). Read
  9 Oct (§0.194's review).
- **Five native time inputs:** AppHeader's digest time, and four in
  DispatchTab. They become the house TimeDropdown. Re-read 7 Oct: five
  sites. Re-read 4 Nov: the four are Work Schedules' time-off dialog's
  Start and End (DispatchTab.jsx:5114, :5118) and the shift pattern's two
  (:5201, :5205).
- **Twins are still easy to make** (the map, 11 Oct; not re-read):
  - The account picker's Create checks only the caller's list, so a rep
    can create a second account under the name of one another rep owns.
  - Renaming an account to another account's name runs no duplicate
    check (AccountRail checks only a new account).
  - The account CSV import, likewise: a Sales Rep's import plans over her
    own list, so a name another rep's account has is a new account (Jeff,
    29 Oct, batch 3's Q2: "Leave it, decide later" — to decide with these).
    So do the contact and deal imports since §0.216: a Company only another
    rep's account has is a new company, an Account only another rep's
    account has refuses a new deal — her own contacts and deals standing on
    such an account are matched and keep their link when the row's Company
    or Account reads as the name they store (guide §18b106 rule 6).
- **With Create off, a partly typed name reads as refused beside the row that
  matches it** (§0.198's pane check, 12 Oct). New Task's Account and an
  account's Parent show the matching row AND the foot "“pane shell chem” isn't
  a saved account. Pick one from the list." while the name is only partly
  typed — true of the text, noisy beside a match. Recommended: draw the foot
  only when no row is listed, or word it as "keep typing, or pick one".
- **The Leads Cockpit's "···" button does nothing** (no handler). Give it a
  menu or remove it. §0.191 (9 Oct).
- **The reminder modal takes the first click on the Reports tab.** §0.140,
  as recorded.
- **AccountsTab layout polish.** As recorded.
- **The draggable windows' z climbs for the whole visit** (the mechanism
  critique, 4 Nov; re-read): `_globalZ` (useDraggable.js:24-25) rises by
  one on every `bringToFront` (:126) and is never reset, so after a few
  hundred clicks on windows' headers a window draws above the rails and
  the shortcuts list (11015), against its place in the Escape order
  (`draggable`, 10000); on a phone every window is `MOBILE_Z` 600 (:213),
  under the quick log, the lead form, the merge reviews and the shortcuts
  list. Recommended: a small band (10000-10099), reset when no window is
  open.
- **67 churn-only inline components** (`npm run check:inline -- --churn`;
  4 Nov — AccountsTab's `Toolbar` made inline JSX in §0.230, as its header
  is; 68 on 28 Oct, 70 on 7 Oct, §9 said 76). AccountsTab's six others
  (`TableColumnHeader`, `SignalView`, `BusinessBookView`, `Lane`,
  `ListView`, `EmptyState`), Quotes' `BarCell` and Reports'
  `PinnedCardS`, `TemplateCardS`, `GhostBtnD`, `FieldChip`, `TabStrip`,
  `UpdateBtn` and `BuilderHeader` are among them (re-read 4 Nov). Quotes'
  `MiniBar` (QuotesTab.jsx:1050, inside CatalogTab) is drawn nowhere — dead. SalesManagerTab's SubTabs, TeamTab and
  AuditTab are among them, per §0.84, and AppHeader's `ST` (AppHeader.jsx:705;
  its search results' `GH` and `RR` went with §0.209); and the New User window's
  `Toggle` (UserModal.jsx:207), Reports' `PanelB` (ReportsTab.jsx:1293) and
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
- **A quote template's starting blocks are cut off at 260 px and never
  scroll** (§0.213's read, 28 Oct; read in code, not seen in the pane): a
  blank template's "Starting blocks" list (QuoteTemplatesDetail.jsx:355,
  `BlankRequiredBlocks`) sets `maxHeight:260, overflowY:'auto'` and then
  `overflow:'hidden'` in one style; React sets the keys in order, so the
  list clips and never scrolls, and its eight rows — the five required
  (`REQUIRED_BLOCKS` :333) and three optional (:340) — come to about
  416 px by arithmetic. Recommended (Jeff's call — the window grows): drop
  the max height and the scroll, keeping the radius and the clip.
- **The Audit log's filters draw a panel inside a panel** (§0.213's read;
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
- **The lead import window's resize handles lie outside it** (§0.213's
  read; read in code, not tried): LeadImportModal.jsx:385 draws
  `<ResizeHandles>` after the window's box has closed (:384), its sibling
  in the fragment, so they are placed against the page, not the window,
  under the click catcher (zIndex 9999, the drag hook's `zIndex - 1`; the
  handles' own is 10) — its corner resize is likely
  dead. Recommended: move them into the window, as the New User window has
  them (guide §18b103 rule 6), and try it in the pane.
- **The New User window's "Failed to Save User" dialog opens under the
  window** (§0.213's second review; read in code, and in headless Chromium
  with the real window bundled from the source — not seen in the pane; as
  before §0.213): the dialog (UserModal.jsx:70) is fixed at zIndex 9999,
  and the window is drawn at the drag hook's 10000 (useDraggable.js:33,
  :216-217), its click catcher at 9999 after the dialog in the page — so
  the window covers the dialog (the probe's `elementFromPoint` at the
  dialog's centre returned a label of the window), and a save's refusal is
  not seen. Recommended: draw the dialog above the window (a zIndex over
  the hook's, or through the hook's own top), then fail a save in the pane.
- **The CSV import window's lower-right handle lies over its body's
  scrollbar** (§0.213's read; seen in §0.213's browser check, 28 Oct; as
  before §0.213): the body (CsvImportModal.jsx:590, `flex: 1, overflowY:
  'auto'`) reaches the window's bottom, and the handles (:1142) are the
  window's children, so the bottom-right one (20 px, zIndex 10) covers the
  foot of the body's scrollbar, where its down arrow is — in the pane, the
  window shrunk to 380 px so its body scrolled, `elementFromPoint` at the
  bar's foot was the handle. Recommended: the handles
  in the scroller, as the New User window's (guide §18b103 rule 6), or a
  footer below the body.
- **A draggable window refuses a sideways swipe** (§0.213's read; read in
  code, not tried on a device): useDraggable.js's touch guard lets a touch
  scroll only a scroller with vertical room — it reads `overflowY` and the
  vertical movement (:61-71) — else it refuses the touch
  (`preventDefault`, :74), so a sideways swipe on a table that scrolls
  sideways in a draggable window (the lead import's preview, the CSV
  import's preview and invite list) is refused. §0.213 let a touch scroll
  the New User window, whose container had been its scroller (guide
  §18b103 rule 6). Recommended: the guard reads the swipe's axis and the
  scroller's room on it; try both on a phone.
- **The Pipeline list view's sticky header never sticks** (§0.213's read;
  read in code): ListView.jsx's header (:73, `position: 'sticky'`) binds to
  the table card, which scrolls (:394) but never down — its parent is auto
  height (PipelineTab.jsx:887, index.css:1014) — so the header scrolls away
  with the page; the Quarters rail's scroll (:216) never engages either.
  Recommended (Jeff's call): bound the list view's height so the table
  scrolls under its header, or make the header stick to the page.
- **The profile panel runs off a short window** (§0.213's read; seen in
  §0.213's browser check, 28 Oct — Jeff's panel in Accelerep QA, a window
  800 × 600): on a desktop the panel (AppHeader.jsx:563,
  `.spt-profile-panel`) is placed at top 56 with no bottom and no max
  height, and its tab body scrolls within 560 px (:605), so the panel was
  775 px tall, its foot at 831 px — 231 px below the window's — and
  nothing brings it up. Recommended: a max height on the panel
  (the window less its top), the panel clipping and its tab body taking
  the flex share (guide §18b103 rules 3 and 7 — the guard names the panel
  for its auto height, and its harness entry pins that).
- **The notices stack shows a light scrollbar beside dark cards**
  (§0.213's read; read in code): the press notices' stack
  (ModalLayer.jsx:369, `maxHeight: '70vh', overflowY: 'auto'`, no radius)
  scrolls once its notices pass 70% of the window, with the native light
  scrollbar beside the dark (`T.ink`) cards. Cosmetic; no corner is lost.
  Recommended: nothing until it is seen.
- **The task rail's status pill has no background** (§0.213's read; read
  in code, not seen in the pane): `STATUS_COLORS` (TaskRail.jsx:107-111)
  holds `{ bg, color }`, spread into the pill's style (:516) — `bg` is no
  CSS property, so the pill draws no background, and Open's
  `color: '#2a2622'` is `T.ink`, the header's own background (:509), so
  "Open" would read ink on ink. Recommended: `background` for `bg`, and
  colours that read on the dark header; look in the pane first.
- **The app's prompt dialog has no caller** (§0.213's browser check, 28
  Oct; read in code): `showPrompt` (App.jsx:410) is handed to the context
  (:1769) and opens `promptModal` (ModalLayer.jsx, a `.modal`), but no
  screen calls it — so §0.213's prompt-dialog change is held by
  tests/rounded-scrollers.test.mjs alone, never seen. Recommended (Jeff's
  call): leave it for the next screen that asks for a name, or remove it
  with its state (useModalState.js:78-79) and its Escape case.
- **Three empty folders under src, left by a brace expansion** (§0.213's
  read; the third found by its docs check): `src/{components` (holding
  `{modals,ui,tabs},hooks,utils}`), `src/{lib,components` (holding
  `{modals,settings,tabs,shared}}`) and `src/components/{modals,settings,tabs,shared}`,
  dated 3 Mar 2026, with no files in any; git tracks none. Recommended:
  delete all three (Jeff's call).
- **A member create that landed with an answer that cannot be read is titled "Failed to Save User"** (§0.248, 12 Nov — the Admin pane check; read in code; older): the member window (UserModal.jsx, opened from the deal window's Sales Rep "+ New Rep") draws its error under a fixed title, "Failed to Save User", so a 2xx page reads "Failed to Save User — Its answer could not be read." though the member may be on the server; a second Create would be refused for the name (409). At HEAD the same case said "Unexpected token …" under the same title. Also read: the window's edit path (`handleEditUser`) is opened by no screen. Low — Jeff's call on the words.
- **A document upload's timeout says unprefixed words and never fires** (§0.249, 13 Nov — Part 12c's builder and the round-1 documents fixer; read in code; older): `putToR2`'s `xhr.ontimeout` rejects with "Upload timed out" (src/utils/documentsStorage.js:113), with no step's words before it, and `xhr.timeout` is never set, so it never fires — a stalled upload waits on the browser. Recommended: a timeout set, its words the R2 step's ("The file was not stored — …"), or the handler removed. Low.
- **A refused or failed document record leaves its file in R2** (§0.249, 13 Nov — the round-1 documents fixer; read in code; older): the file is stored (the R2 PUT) before the record is written; a record the server refuses, or that fails, leaves the object behind, and a retry mints a new id and stores the file again (the rail offers the retry, rightly — no document was made). Recommended: an orphan sweep of R2 keys with no document row, org by org (a function-bundle batch). Low.
- **Neither upload screen reloads the documents list after an upload that landed with an answer that cannot be read** (§0.249, 13 Nov — the round-1 documents fixer; read in code): DocumentUploadRail.jsx and RecordDocuments.jsx say "The file was uploaded. Its answer could not be read — reload the page to see it." (or the maybe sentence) and leave the list as it was; a reload through useDocuments' `loadDocuments` would set the library's load state and error, and the util's words would then need to change. Recommended: a quiet re-read of the list after a landed-unread upload. Low.
- **A quote edit whose answer names no quote puts the body sent in the list** (§0.250, 14 Nov — the quotes mapper and builder; read in code; older): useQuotes' `handleSaveQuote` (src/hooks/useQuotes.js) keeps `data.quote || payload` — on a landed answer that cannot be read (`res.json().catch(() => ({}))`), or one with no `quote`, an edit replaces the list's row with the body it sent, and `moveQuote` (QuotesTab.jsx:1833) sends `{ id, status, ...extra }`, so the row loses its lines, totals and maker (drawn '—') until a reload. Recommended: an edit's fallback merges over the row in the list (`{ ...q, ...payload }`), as Reports' save in place does since §0.250 (`keptInPlace`). Low.

---

## 5. Design questions (no action until decided)

- **A tab loaded before a deploy** keeps the old screens, which send their
  saves to the new functions until it reloads (the pre-ship audit, 12 Oct —
  §2.2 for §0.198's ship). Proposed: `dbFetch` sends the bundle's version;
  a function refuses, or answers "reload", to a version older than its own,
  and the page offers the reload. Before paying customers, at the latest.
- **Quote versions:** Build compares only current against previous.
- **CRM entity numbering:** accounts are the best candidate. It pays only if
  searchable, on documents and surviving export.
- **Equipment's `share`** (shared vs per-van) is shown, not modelled.
- **`planWeek`** is greedy, not globally optimal.
- **Email signatures** appear on quote emails only.
- **The SPIFF panel on mobile:** where it goes in the mobile stack.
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

- **At least five count floors a code edit can lower still have room** (§0.287's census, 23 Nov; measured): tests/merged-away-lists.test.mjs holds 58 of the 60 files that import useApp and 16 of the 17 functions that read accounts or contacts; tests/single-token-file.test.mjs holds 113 of the 114 files that read T; tests/tab-layers.test.mjs:665 holds 86 of the 87 files reached through imports; tests/deal-modal-saves.test.mjs:75 holds each of two context names in App.jsx at 1 of its 2 places. A file or function leaving the count passes its floor. The floors on files walked, lengths, timings and scores were not judged one by one. Recommended: raise the five, with their G5 rows and harness entries where they have them, and judge the rest. Low.
- **The order-pin scan's limits** (§0.287's third review, 23 Nov; tests/order-pins.test.mjs's header): a presence check is matched to its pin by spelling, not binding — one about another binding of the same name (a shadowing param, catch or loop name), or taken before the string or needle is assigned again, holds the pin; a `var` declared twice in a scope reads as its last; positions reached through a helper's return, an object's field or a destructured name, comparisons under `!` or `?:`, and asserts under another name are not read; nor are `assert.equal(pin, false)`, `assert.equal(true, pin)`, `deepEqual`, `=== true`, arithmetic sides, findLastIndex, Math.max, or a comparison stored in a const; a const in a switch case or static block, a var read after its block, and a loop that rebinds its entry, its text or its index are read loosely. None hides an unheld pin in the tests today: the review instrumented every hold of the 368 judged (every presence check names the same bindings as its pin, no hold has an assignment between), and the comparisons the scan does not read, found by a wider scan, all hold presence (tests/import-links.test.mjs:237, :238, :247 and :249 through helpers that assert it). Recommended: resolve each presence check's identifiers to their bindings when one is first needed. Low.
- **`getWinProbability` in App.jsx has no caller** (§0.256, 17 Nov; read in code): defined, not exported in the context, read nowhere — the deal score's start reads the funnel through `stageWeightOf` (src/utils/dealScore.js). Recommended: remove it. Low.

- **late-answers' org-switch cases answer without checking the request went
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
- **The late-answer guard counts an org check on another branch** (§0.236's
  harness run, 9 Nov — read in tests/late-answers.test.mjs scanText): a late
  set or write is cleared when an org check appears anywhere in the text
  between the last await and it — inside a `catch` that only runs on a
  network failure too. `saveDealNote`'s list set, its check deleted, passed
  the guard (the hook's own test now pins the check). Recommended: clear a
  point only by a check that runs on its path (not on another branch of an
  if, a ?:, a try's catch).
- **A stale check that lists the entries a weakened test grades** (carried from "the likely tests first", done as §0.254, 16 Nov): a batch that lowers a floor or loosens a pin names it in its state section by hand (CLAUDE.md); the scoped list could name the entries each edited test catches, to prove them by hand with the batch's own. Low.
- **scripts/mutate-scope.mjs's `isFile` is scripts/_likely.mjs's `repoIsFile` again** (§0.254's review, 16 Nov): the same case-exact check twice, each pinned (tests/mutate-scope.test.mjs, tests/mutate-likely.test.mjs) and each with its own harness entry. Import `repoIsFile` in mutate-scope.mjs, move the pin and retire one entry. Low.

- **The harness runs each mutant with no time limit** (§0.215's fourth
  review, run in a scratch copy): scripts/mutate-import.mjs and
  scripts/mutate-scope.mjs run `node --test` (since §0.254 through scripts/_likely.mjs `runSuites`, `execFileSync`) with no
  `timeout`, so a mutant that makes the code under test loop forever hangs
  the run — no summary, and its mutant left on disk (stopping a run leaves
  it). §0.215 had one; it was re-pointed. Recommended: a per-mutant timeout
  (minutes), reported as its own outcome, a hang counted as caught but
  said, and the mutant restored.

- **Dead code the cleanup batch's maps found** (the cleanup batch's
  design, 18 Oct, P40g; re-read 23 Oct, read in code): App's
  `getAccountRollup` builds `allContacts` (App.jsx:1104 — every contact
  of the account's names, merged-away included) and returns it (:1106),
  and nothing reads it — its one call, the Contacts tab's company pane
  (ContactsTab.jsx:372, handed the function at :926), reads only
  `rollup.pipeline` (:512); AccountsTab.jsx takes `getAccountRollup` from
  `useApp()` (:571) and never calls it; and useAccounts.js's own
  `getAccountRollup` (:40-42, `return acc;`, returned at :273) is not
  taken by App.jsx (:343-350). Reports' Opportunity history also takes a
  contact whose `c.opportunityId === selectedOppId` (ReportsTab.jsx:5946),
  a field no contact has (no column, db/schema.ts:115-170; contacts.mjs's
  sanitize, :40-72, writes none; no line in src sets one on a contact),
  so only the ids in `oppContactIds` match (:5944, :5947 — the deal's
  `contactIds`, or the add panel's own after an add). ReportsTab takes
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
  CARRIED keeps a key to guard. The `c.opportunityId` test sits under a
  line THE GUARD names (:588, `const oppContacts =
  (contacts||[]).filter(c =>`), so that line keeps its text or its entry
  changes with it. Recommended: remove them in the class-wide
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
- **Three things §0.207 left in its tests and comments** (its docs checks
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
- **A bare pin passes when a later edit repeats its line** (§0.202: the
  re-invitation check's `if (userRole !== 'Admin') {` was the text an older
  pin held for the access branch's refusal, which then passed with the
  refusal removed — a full harness run would have printed it SURVIVED; that
  pin now carries its words). Kin of the harness-anchor item above.
  Recommended: a scan over the unit pins on a file a batch edits that flags
  a pinned literal occurring more than once.
- **The member form's edit path has no caller** (useUserHandlers.js
  `handleEditUser` is exported through App.jsx's context and nothing calls
  it; §0.202 changed what it sends). Remove it, or give it a screen.
- **A harness anchor that a later edit repeats moves its mutant silently**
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
- **The self-pin scan's floor stays seventeen with twenty pins** (§0.212
  added tests/mutate-scope.test.mjs's and tests/resize-targets.test.mjs's,
  §0.213 tests/rounded-scrollers.test.mjs's; tests/sales-links.test.mjs:783
  `pins.length >= 17`). Every earlier pin raised it; these three did not, so
  three pins lost would go unseen. Raising it edits sales-links.test.mjs, which the
  static read misses 364 files of (above) — Jeff's call.
- **An ordering pin of `indexOf` against `indexOf` passes when its first
  text is gone** (§0.199's pre-run: a mutant deleting the restore's clean-up
  survived on one; that pin is fixed). About 60 such pins stand in some 35
  test files; a probe of the whole unit suite (every `indexOf` of an absent
  code-sized text, logged, 13 Oct) found none vacuous today. Recommended
  (class-wide): one helper that asserts both texts and their order, every
  pin through it, and a scan that fails a new bare one.
- **approval-routing.test.mjs reads "the gauge" to the end of
  QuotesTab.jsx** (the same probe): it slices to `// ─── Activity log`, a
  comment its own `code()` strips first, so the slice runs to the file's
  end — its absence checks read more than the gauge, its presence check
  less sharply. Recommended: end the slice at the gauge's own last line.
- **scripts/migrate-blue-era.mjs's summary still counts the two files §0.198
  deleted** (the pre-ship audit): it skips them, and the line says how many it
  read. A manual codemod nothing runs; cosmetic.
- **Moot since §0.293 (BUILT 23 Nov): the app reads no `ANTHROPIC_API_KEY` — an org's own key is stored, so local `netlify dev` asks on it (23 Nov: a made-up key saved in QA was refused by Anthropic as itself).** **Local `netlify dev` cannot run the app's AI calls on our key** (found
  8 Oct, read in netlify-cli 27.6.0: `commands/dev/dev.js` and
  `@netlify/ai/dist/bootstrap/main.js`). For a linked site with a deploy, it
  sets `ANTHROPIC_API_KEY` to a Netlify AI Gateway token (and
  `ANTHROPIC_BASE_URL` to the site's `/.netlify/ai`), marked "internal": no
  `.env` or Netlify value overrides it, and its log names neither. Our
  functions send that token to `api.anthropic.com`, which answers 401. The
  repo's link to the dev site is `C:\Users\jeffr\.netlify\state.json` in the
  home folder (`netlify status`). Recommended (Jeff decides): the functions
  read a name the gateway does not set (e.g. `ACCELEREP_ANTHROPIC_API_KEY`,
  on both sites and in `.env`). Until then, a key is checked by one minimal
  request with the key from `.env` (the guide's secrets rules).
- **Local `netlify dev` can serve a function older than the file** (9 Oct,
  §0.191). Edited while the server ran, audit-log.mjs was reloaded twice
  (the log: "Reloaded function audit-log") and then served the code before
  the last edit: an invented event answered 201 (the row it wrote is
  deleted). A restart with
  `.netlify/functions-serve` cleared served the file. A standing note: after
  editing a function, restart before a pane check of it.
- **Unused code left in the files §0.198 edited** (found by its builders;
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
- **A memory-note amendment for Jeff to approve** (to
  bash-heredoc-backslashes): the Write tool is safe for a backslash before
  `(` or `{`, but turns a backslash, "u" and four hex digits into that
  character. Copy such a file, or build the backslash in a script with
  `String.fromCharCode(92)` — §0.194's test does the latter.
- **The stray fixture** `tests/fixtures/scanners/dupes-jsx-attribute - Copy.jsx`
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
- **Error boundaries, "broader coverage outstanding"** (old). Since §0.184 /
  §0.185 every layer App renders sits in a LayerBoundary, and the root in a
  RootBoundary. Name what is left, or close it.
- **The old hardening backlog** (as recorded):
  - public-API pagination in the database;
  - date-typed columns (several dates are `varchar`);
  - a CORS allow-list (parked).
- **Connected Apps' non-Admin dead branches; `INTEGRATION_REQUESTS_TO`
  unset.** As recorded (Sep).
- **Fifteen integration suites test a stand-in role gate** (counted 7 Oct).
  - They mock `auth.mjs` with their own `requireWrite` / `canSeeAll`, so their
    role checks test a copy, not the gate.
  - The in-org pattern (`src/utils/roles.js` and the real gate, as in
    in-org.itest.mjs) is the fix.
  - The fifteen: accounts, audit-stream, coaching-notes, contacts,
    customer-notify, dispatch-plan-visits, email-inbound,
    integration-requests, invoices, lead-requests, leads, opportunities,
    saved-reports, tasks and users-self.
  - Source: §0.151.
- **App.jsx's `canEdit` is declared and never read** (re-read 7 Oct). §0.151.
- **The integration suite flaked once** (1 Oct): two roster-resolving tests
  at 10–12 s. If it recurs, capture the failure text before rerunning.
  §0.152.
- **A large org's Train now** runs the nightly lead engine inside one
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
- **App.jsx's stray blank lines** left by §0.187. Cosmetic.
- **The second-role-list scan misses a frozen list** (the profile batch's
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
- **A raw `.message` scan over all of src/** (the refusal sweep's OUT, §0.245, 11 Nov; a grep, as recorded): the sweep's Part 8 adds scan (iv) over an explicit list of files; over all of src/ a grep finds 140 `.message` reads, the error boundaries by design and the putSettings panels' always-plain words among them — each to be named or cleaned before the scan can widen. Low. **Since §0.247 (12 Nov)** scan (iv) runs over `SWEPT` plus CompanyCalendarDetail.jsx (`caughtMessagesOf`, tests/refusals-said.test.mjs). **Since §0.249 (13 Nov)** scan (iii) reads all of src/ (`SWEPT = srcFiles()`), and scan (iv) reads `MESSAGE_SCANNED` — `CLEANED`'s 54 files (with CompanyCalendarDetail.jsx), 188 catch clauses, none showing its `.message`. What is left of this item — the sweep's remaining work: 27 lines in 24 Settings panels still set a catch's raw `e.message` (the last pass's final check, a parse scan over all of src/, listed them; its own summary line says "23 lines in 21 files"; a grep of 13 Nov finds the 27): CompanyProfileDetail, FiscalYearDetail, FeaturesDetail (2), DispatchBlockTypesDetail, DispatchCustomerNotificationsDetail, DispatchJobTypesDetail, DispatchSkillsDetail, TeamsDetail (2), TerritoriesDetail (2), ProductTypesDetail, QuoteTemplatesDetail and the thirteen sales-process panels (AccountSegments, BuyerPersonas, CustomFields, CustomerTypes, EmailTemplates, FlatList, FunnelStages, Industries, KPIThresholds, LeadConversion, LeadVisibility, PainPoints, Pipelines). Most sit behind putSettings, whose throws carry plain words (`NETWORK_ERROR`, the server's words, the role's sentence), so what shows is plain unless something else in the try throws. Recommended: each says `failureWords(e)` and joins `CLEANED`, then (iv) reads all of src/, with the shapes the next item names ("Scan (iv) reads only a catch clause's own `.message`").
- **Scan (iv) reads only a catch clause's own `.message`** (§0.247, 12 Nov — the review's tests lens, refuted as a defect: the design's stated scope; none of the shapes is in the scanned files): a promise handler's `.catch(err => setError(err.message))`, an alias (`const err = e; err.message`), a destructure in the body (`const { message } = e`), `String(e)` or `` `${e}` `` ("TypeError: Failed to fetch") and `e['message']` pass it; its header's "no catch param's `.message` is read" overstates it. Recommended: a KNOWN LIMITS line in the header now, and these shapes with the all-src widening above. Low.
- **Scan (iii)'s enclosing-check rule accepts any `.ok` in an enclosing condition** (the refusal sweep's OUT, §0.245, 11 Nov; the design's read): the rule the sweep's Part 10 brings counts a check like `!res.ok && …` however it is combined. Recommended: count only a condition the read cannot pass without the check. Low.
- **TaskRail still builds its press notice by hand** (§0.245's build, 11 Nov; read in code): src/components/rails/TaskRail.jsx:366 makes `{ id: 'press_' + crypto.randomUUID(), title, words, refused }` inline, not through `pressNoticeOf` (src/utils/pressNotice.js, new in §0.245, which takes no `refused`), and pressNotice.js's header names only the Pipeline's drag as its user, though the Tasks tab uses it too. Recommended: one maker with an optional `refused`, the header naming its users. Low.
- **A bare await in an older suite can stall the full harness run** (§0.246, 11 Nov — the Part 5 builder's lesson): two new tests/settings-saves.test.mjs S10 cases first awaited `st.call()` bare; with the repointed §0.228 gate mutant on disk the handler waited forever on a putSettings deferred never resolved, and the builder's first proof hung about 10 minutes (stopped, the removed line put back by hand from the edit's known text). scripts/mutate-import.mjs has no per-run timeout, so the full run before prod would stall at such a mutant. The two cases race it now (`outcome()`, the suite's 60 ms race). The older suites in SUITES were not checked for a bare await on something a mutant can leave unresolved. Recommended: check them before the full run before prod; a per-run timeout in the harness would make a hang a failure instead (Jeff's call). Medium — it can cost a full run (8 h 50 min on 5–6 Nov, 18 h 02 min on 15–16 Nov). Since §0.251 (15 Nov) the race is 50 turns of the loop, not 60 ms (guide §18b126). The full run of 15–16 Nov on `fba41c1` (every entry) ran to its end: 6,104/6,104 caught, exit 0, so no mutant stalled it.
- **Scan (iii) matches a response by name, not by binding** (§0.248, 12 Nov — the review's tests lens, refuted as a defect: no swept file has the shape; noted in the guard's KNOWN LIMITS): an outer `res.ok` check counts toward a nested block's or loop's own `const res`. A later tightening could resolve the binding (the readsIn / `nearest` tracker of scan (i) does similar work). Low.
- **An older harness entry's anchor matches twice** (§0.248, 12 Nov — the Part 10 fixer's parse check): "deal window: an unnamed row on the deal is blank" (`{c.name || UNLISTED_CONTACT}`, OpportunityModal.jsx) matches twice, the same at HEAD; the harness mutates the first, and the stale check asks only that an anchor be present. A uniqueness check in the stale check would catch the class. Low. Since §0.250 (14 Nov — the deals builder; read in code; older): a second, "deals endpoint (G2): the walk reads no parent" (`accountTier: accounts.accountTier, parentAccountId: accounts.parentAccountId,`, netlify/functions/opportunities.mjs), whose anchor occurs twice, the same at HEAD.
- **Harness labels and test messages that name older counts** (§0.249, 13 Nov — the review rounds' verifiers (G2, G3, G5); cosmetic): a label is its entry's name, kept as the rounds moved its anchor, so a few name counts the guard has moved past — "four-fifths of its 187 catch clauses", "178 of 187 seen", "84 of 187 seen", "the measured 185 body reads" (scan (iv) reads 188 catch clauses, scan (iii) 192 reads); and the last pass changed only the number of each source-walk floor it set, so some messages beside them still name the old count (tests/itest-targets-test-db.test.mjs: "expected the nineteen suites" beside a floor of 65). Recommended: each message says its count, or none; the labels stay. Low.
- **The QA seed writes a quote's maker as the deal's rep** (§0.250, 14 Nov — the quotes builder; read in code; older; a script, not the app): scripts/qa-seed-plan.mjs:292 plans each seed quote with `createdBy: o.salesRep || admin?.name || null`, inserted by `--apply` and put back by `--reset` (scripts/seed-qa-org.mjs) — so Accelerep QA's seed quotes name their deal's rep as their maker, which the app since §0.250 never does (the maker is who made it). Harmless for testing; it can mislead a check of the rule in that org. Recommended: the seed's admin name, or none. Low.
- **Two copies of a window's close** (§0.252, 16 Nov): `useLocalLayer`'s close and `useCloseRequest` each hold the decision's body (closeDecision, the confirm, the re-check) — the second left the tabs' hook untouched to keep its pins. Fold one into the other. Low.
