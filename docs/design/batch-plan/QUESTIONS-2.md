# Open questions for Jeff — 15 Dec 2026

120 questions. Built by two workflows (drafters, a verifier each, a completeness critic; then a verifier of the critic's additions, an editor of the overlaps and an orderer). Sent to Jeff as AcceleRep-Open-Questions.docx. Answers go in ANSWERS-2.md once given. Jeff asked for it 15 Dec ("Would you also create a list of all open questions you have for me related to product fixes. I will answer all of those for you in one go"). Questions 1-17 of 14 Dec (ANSWERS.md) are not asked again. Not questions: Jeff's own steps (browser checks, dashboards, pushes, ships, writes on real data) stay on the plan. Refs and Notes are for Claude; the Word copy leaves them out. Found while reading, filed in OPEN_ITEMS §4.5 ("Found 15 Dec"), not a question: a rule run on a user's own write (lead and deal create, stage move, task complete) is started without await, so the server may answer before the rule ends.

## Part 1 — needed soonest: Reports and owner batches, up to prod ship 2

_Plan steps 6-24._

### Q1. Who sets a new deal's stage date and won date

Deals and pipeline · needed before plan step 8 (B8 Reports Performance by id) · items: `4.2/create-stage-won-date` · was draft n=7

When a deal is created, the server stores whatever 'stage changed' date and 'won' date the request sends. That can be any text, including a future day, or nothing for a deal created as Closed Won. Today the won date decides which quarter a win counts in on Sales Manager, Home's quota card and the Monday digest; when there is no won date, the stage date is used instead. Reports does not use it yet: today Reports dates every deal by its forecast close date. Once the Reports batch you approved on 14 Dec is built, Reports will date a closed deal the same way (won date, else stage date, else forecast date), so a wrong won date will move a win in Reports too. The CSV import relies on sending a past stage date (to backdate 'days in stage') and sends no won date. The deal window sends today or the date you typed.

**On a new deal, should the server check these two dates instead of taking them as sent?**

- A. **Check, fill the gaps** (Recommended) — Keep a sent date only if it is a real day no later than today, otherwise use today. A deal created as Closed Won with no won date takes its stage date. The import's backdate keeps working.
- B. **Always the server's** — Every new deal gets today for both dates, whatever is sent. Simplest, but imports lose 'days in stage' and every imported past win lands in this quarter.
- C. **Leave as is** — Keep taking the dates as sent.

Why: It stops a mistyped or future won date from putting a win in the wrong quarter on the quota screens now, and in Reports once that batch lands, while keeping today's import and deal-window behaviour. It is one small server rule plus tests. Best answered before the Reports batch is built.

Refs: OPEN_ITEMS.md:827 'A create takes a body's stage date and won date as sent ... Jeff's call whether a create's are the server's'; ANSWERS.md Q11 (a closed deal by the day it closed, closeDayOf; Reports today dates by forecast date, ReportsTab.jsx:271/:300, reportQuery.js:282); PLAN.md step 8 (B8, where Q11 is built), item listed under step 37; netlify/functions/opportunities.mjs:184-186 (sanitize keeps lostDate, wonDate, stageChangedDate as sent); src/utils/pipelineReport.js:59-63 closeDayOf (Closed Won: won date; Closed Lost: lost date; else stage date, else forecast); src/utils/importRows.js:138 backdate (no wonDate); src/hooks/useOpportunities.js:128, :143-144.

Notes: The docs record no recommendation. The draft's option defaulted a Closed Won create with no won date to today, which would move every imported past win into the current quarter. Not in the entry but the same shape: a create's lost date is also taken as sent (opportunities.mjs:184) and decides a Closed Lost deal's close day the same way; the build could hold it to the same check if Jeff wants.

### Q2. Merged contacts' touches in 'Contacts on this deal'

Reports and figures · needed before plan step 11 (Reports' Contacts on this deal panel) · items: `4.7/contact-touch-standsfor` · was draft n=117

In Reports, the 'Contacts on this deal' panel shows each contact's last touch and engagement tier. When two contacts are merged, an activity that names the contact merged away (and not the one kept) is not counted on the kept contact, so that contact can look colder than it is. The contact's own side panel and Reports' Contact history already count those activities. A merge today does not rewrite every activity's list of contacts, so any contact merge can leave such activities. None existed at the last check (18 Oct). Merges made since then have not been checked. The fix is a small change to how the panel counts. The only open choice is when it lands.

**Should this be fixed now, in the Reports batch that reworks this panel (straight after Activity History), or left to the later batch that makes a contact merge move every link?**

- A. **Now, in the Reports panel batch** (Recommended) — The panel counts an activity once when it names the kept contact or any contact merged into it. Past and future merges then read right on this panel from that batch on. It adds a few lines to a batch that already rewrites this panel.
- B. **Later, with the contact-merge batch** — Merges after that batch move the links themselves. Activities left by earlier merges stay under-counted unless a separate clean-up of old data is also run, and none is designed yet.

Why: Moving links during a merge only fixes merges made after that change. Earlier merges stay under-counted until either the panel reads both contacts or someone writes a clean-up of old data, which would need your go. The panel change is small, lands in a batch that already opens this code, and matches how Contact history counts.

Refs: OPEN_ITEMS.md:2870-2898 'Reports' "Contacts on this deal" leaves out of a survivor's last touch an activity that names a contact merged into it … None at the census of 18 Oct … rows a merge left would need a backfill, which nothing files yet (Jeff's decision). Recommended: contactTouch takes the ids standsFor(c, contacts) gives'; PLAN.md step 11 (line 315) 'From Jeff: contact-touch-standsfor now or with the contact merge.' and Questions for later #5 (line 2426); PLAN.md step 47 'Contact merge moves every link'. Code read 15 Dec: src/Tabs/ReportsTab.jsx:6588 `contactTouch(activities, c.id)` (one id), while :5464 and :5550 use standsFor for Contact history; netlify/functions/merge.mjs:859-870 rewrites deals' contactIds only, not activities'. Not in batch-plan ANSWERS.md Q1-Q17.

Notes: The sweep dropped this as 'scheduling Claude can set'. But PLAN.md lists it as 'From Jeff' at step 11, and its header says 'Jeff sets the order'. Step 11 falls before dev push 2, so this is one of the first questions the plan needs answered.

### Q3. Can a rep claim a SPIFF again after rejection?

Deals and pipeline · needed before plan step 22 (SPIFF claims endpoint hardening) · items: `4.2/s0295d-rejected-claim-holds` · was draft n=11

A SPIFF (a sales bonus) can be claimed once per deal. Any existing claim for that deal and SPIFF blocks a new one, whatever its status, rejected included. No screen moves a rejected claim back to pending, so a rep can claim again only after a Manager or Admin deletes the rejected claim.

**What should happen after a SPIFF claim is rejected?**

- A. **Keep it (Manager deletes)** (Recommended) — A rejection stands. A Manager deletes it to let the rep claim again. No change. The audit log records the deletion and that the claim had been rejected.
- B. **Free it on rejection** — A rejected claim no longer blocks, so the rep can claim again straight away, and could keep re-claiming.
- C. **Manager can reopen** — Add a Reopen button that moves a rejected claim back to pending, keeping the claim and its details. The server already accepts that move from a Manager or Admin, so this is screen work.

Why: A rejection is a Manager's decision, and making a new claim a deliberate Manager act stops repeat claims. It costs nothing to build. The cost is that the claim row itself is gone once deleted, and only the audit entry remains.

Refs: OPEN_ITEMS.md:1425 Left by 0.295 '(d) a question for Jeff: a rejected claim still holds its deal's SPIFF ... a rep files again only once a Manager deletes it'; netlify/functions/spiff-claims.mjs:33-41 pairFree 'One claim for a deal and a SPIFF ... whatever state it is in'; :170 (only approved/rejected/paid restricted to Managers/Admins); :263-275 (DELETE, Managers/Admins, audit 'was <status>'); src/Tabs/SalesManagerTab.jsx:889 (Approve/Reject only, no reopen).

Notes: The docs record no recommendation. The recommendation is the drafter's.

### Q4. Who may read SPIFF claims (pay data)

Deals and pipeline · needed before plan step 22 (SPIFF claims endpoint hardening) · items: `4.6/dispatcher-spiff-claims`, `4.6/claims-get-every-role` · was draft n=69

A SPIFF claim shows a member's bonus pay. Today Admins and Managers read every claim; Technicians read none; a Dispatcher (who reads every deal) reads every claim on a live deal; a Sales Rep or Read-only member reads their own claims plus any claim on a deal they can read. The house rule today is that a claim follows its deal.

**Should SPIFF claims be narrowed to Admins, Managers and the claim's own rep?**

- A. **Narrow it** (Recommended) — Admin, Manager and the claim's own rep only; Dispatchers and Read-only members see none, and a rep no longer sees a teammate's claim on a deal they can read.
- B. **Keep today's rule** — A claim follows its deal: anyone who can read the deal reads its claims.

Why: Pay data is no use to dispatch work. Cost: it breaks the 'a claim follows its deal' rule for this one record type, and a rep loses sight of a teammate's claim on a shared or unassigned deal they can see today.

Refs: OPEN_ITEMS:2304 '(i) a Dispatcher reads every SPIFF claim on a deal the org still has … say if pay should be less'; OPEN_ITEMS:2411 'The claims GET answers every role' (stale, see note); code netlify/functions/spiff-claims.mjs:46-52 claimsSeen, src/utils/roles.js:41 canSeeAll, :56-60 crmReadScope (Technician 'none')

Notes: OPEN_ITEMS:2411 ('The claims GET answers every role, Technician … included') is out of date since claimsSeen was added; the doc line should be corrected whichever way Jeff answers.

## Part 2 — follow-ups, deals, pipeline, merges and documents

_Plan steps 25-53._

### Q5. Owner cell for a removed member's account

Accounts · needed before plan step 29 (Rep-deals follow-ups A3: owner by id on the other screens, Mine and the former-member cell) · items: `new/former-member-assign-rep-cell` · was draft n=67

**Answer with** Q6 — both are records owned by a member who no longer exists: the screen rule first, then UKG's real data.

On the Accounts tab, an account still owned by a member who was removed from the org (no name left on it) but with an Assign Rep typed on it now reads 'A former member' in its Owner cell. Before the December owner-by-id work that cell showed the Assign Rep, and your earlier answer said the cell shows the Assign Rep where there is no member owner.

**For such an account, should the Owner cell (and its sort) show the Assign Rep name again?**

- A. **Show the Assign Rep** (Recommended) — Where the owner is a removed member and no name is left, the cell and sort show the Assign Rep; the export keeps Owner and Assign Rep as separate columns.
- B. **Keep 'A former member'** — Leave the cell as built; it departs from your earlier wording.

Why: It is what your earlier answer said (a removed member is no member owner), and the build changed it without asking. It touches only the Accounts cell and sort.

Refs: OPEN_ITEMS:39 'Filed by B6 … it reads "A former member" under Q4 — a question for Jeff, state §0.356'; PLAN.md later-batch Q1; code src/utils/accountOwner.js:75-84 (ownerCellOf shows the Assign Rep only when ownerShownOf's kind is 'none'), src/utils/recordOwner.js:140,153 (a removed member's id is kind 'former', drawn 'A former member' with no name)

### Q6. Owner for UKG's 238 contacts left by a removed member

Data protection · needed before plan step 41 (Data writes by Jeff's hand (real UKG and demo orgs) (Jeff)) · items: `1.8/ukg-contacts-removed-owner` · was draft n=119

**Answer with** Q5 — both are records owned by a member who no longer exists: the screen rule first, then UKG's real data.

In your real UKG workspace, 238 contacts are owned by the id of 'Mike Brown', a member who no longer exists in any org (read on 13 Dec, read-only). The app shows them as 'Mike Brown (former member)'. They count in nobody's figures and sit in nobody's Mine list. Sales Reps and Read-only members cannot see them at all; only Admins, Managers and Dispatchers can. Nothing is written to real data until you name what should happen. Any write would be your own step, run by you by hand, right after a fresh read-only count.

**What should happen to these 238 contacts?**

- A. **Give them to one member you name** (Recommended) — You name the member. Claude prepares the change and a read-only count to run just before it. You run the write yourself. The contacts then show as that member's, in their Mine list and figures, and they can see them even as a Sales Rep.
- B. **Make them unassigned** — You run a prepared change that clears the owner. They join the open pool: every Sales Rep in UKG then sees all 238 in their Mine list. Nobody's figures change.
- C. **Leave them as they are** — Nothing is written. They keep showing as a former member's, hidden from reps, until an Admin or Manager reassigns each one by hand in the contact's Assigned Rep field.

Why: These are real customer contacts, and today no rep can see them. Only you know who took over Mike Brown's customers, so only you can name the owner. If his book was split between people, say so and the change can follow your split. Making them unassigned shows all 238 to every rep at once, which may not be what you want. The cost is one write you run yourself, after a count confirms they are still as read on 13 Dec.

Refs: OPEN_ITEMS.md:39 'UKG's 238 contacts are owned by a removed member's id ("Mike Brown", no row in any org) — no write without Jeff naming the owner'; OPEN_ITEMS.md:49 '(h) a removed member's records … read as "(former member)" (Q4); no write to real data without Jeff naming the owner (Low)'; PLAN.md step 41 'Data writes by Jeff's hand' (line 774: 'nothing is written without you naming it'); rep-deals ANSWERS.md Q4 A (display only), rep-deals DESIGN.md:790 'reps already cannot (contacts.mjs:104)'. Code read 15 Dec: src/utils/recordOwner.js:78-83 isMineOrOpen (a former member's record is no one's Mine), :153 '(former member)'; netlify/functions/contacts.mjs:104 (a rep's read keeps only unowned or own contacts), :231-232 (an Admin's save of a contact's Assigned Rep moves its owner).

Notes: The sweep left out all of step 41 as 'data writes by Jeff's hand are steps'. The write is a step, but choosing the owner is a decision only Jeff can make. The other step-41 choices (keep or clear the Test org's 32 unowned demo deals; leave or fix UKG's 12 tier-breaking accounts and 6 deals on sites) could go in the same group.

### Q7. Monday digest quota pacing

Reports and figures · needed before plan step 32 (Figures follow-ups: quota pace, digest copies, Commit) · items: `4.4/digest-attainment-pace`, `4.2/quota-health-pacing` · was draft n=68

The Monday team digest compares each rep's wins so far this quarter with the whole quarter's quota, so on the first Mondays of every quarter every rep reads near 0% and is flagged as needing attention. Sales Manager's health score uses the same thresholds.

**Should the digest's quota figure be measured against the part of the quarter that has passed (paced), or keep the raw figure and say 'to date'?**

- A. **Pace it** (Recommended) — Measure wins against the share of the quarter gone, by one pace rule shared with Sales Manager's health score.
- B. **Say 'to date'** — Keep today's number and add 'to date' to the wording, so early-quarter readings are explained but still read low and still raise the warnings.

Why: One pace rule for the digest and Sales Manager avoids two different numbers for one rep and stops false alarms on the first Mondays of every quarter. Cost: a little more work than changing words.

Refs: OPEN_ITEMS:2011 '(d) the digest's attainment is quarter to date against the whole quarter … pace it … or say "to date" in the insight — Jeff's call'; OPEN_ITEMS:889-891; code netlify/functions/digest.mjs:433 quarterAttainment, :498-499 the warning

### Q8. One person shown twice on a deal

Deals and pipeline · needed before plan step 34 (Deal window fixes and its stale save) · items: `4.2/person-shown-twice` · was draft n=9

A deal stores its people two ways: a list of contact ids and a text list of names. When the two fall out of step and you can't see that contact (for example, another rep's contact), the deal window can show the same person twice: once with no name but with their activity, and once by name with no activity. Today the app never guesses which name goes with which id, so it never shows a wrong name.

**Should the app pair the newest names with the ids by their position, so the person shows once, at the risk of sometimes showing the wrong name?**

- A. **Keep it, never guess** (Recommended) — Leave it as is: sometimes one person shows twice, but never under someone else's name.
- B. **Pair by position** — Match the last names in the text to the ids. One row per person, but a wrong match puts one person's activity under another's name.

Why: A duplicate row is cosmetic, while activity under the wrong person's name misleads a rep. The case is rare and needs the names and ids to be out of step.

Refs: OPEN_ITEMS.md:967-971 'One person shown twice ... Jeff decides whether to pair the newest names with the ids (suffix alignment) instead'; src/utils/dealEngagement.js:22-29 (names an id the caller does not hold from the text only 'when the text lines up with the ids').

Notes: The docs record no recommendation. Keeping it is what the code does today.

### Q9. Saves from a screen opened before someone else's change

Deals and pipeline · needed before plan step 34 (Deal window fixes and its stale save) · items: `4.2/stale-screen-approach`, `4.2/stale-deal-window`, `4.2/stale-account-rail`, `4.2/stale-contact-rail` · was draft n=70

**Answer with** Q10 — both apply one rule — a save writes only what it names: on the deal window and rails first, then on member saves.

If a deal window, account rail or contact rail was opened before another member changed that record, saving it sends back the old copy of the ordinary fields (for example the owner, the account's name, a contact's org-chart lists) and quietly undoes their change. Links, stage, close date, probability and forecast category are already protected.

**How should these screens save: send only the fields the member changed, or have the server refuse a save made from an out-of-date copy?**

- A. **Send only what changed** (Recommended) — Each screen sends just the fields the member edited, as Dispatch, the Price Book and links already do; no schema change. Two people editing the same field: the later save wins.
- B. **Server stale check** — The server compares the record's last-changed time and refuses an old copy, asking the member to reload; stricter, but members redo their work after any concurrent change and each screen needs new refusal words.

Why: It is the rule the app already uses elsewhere, needs no schema change and loses no one's edit unless both changed the same field.

Refs: OPEN_ITEMS:910-927 'A screen loaded before another change saves its old copy … Recommended: the same rule as the links (send what changed), or a stale-row check on the server (updatedAt). Jeff decides.'

### Q10. Member saves write only what changed

Members · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.6/member-field-level-write` · was draft n=32

**Answer with** Q9 — both apply one rule — a save writes only what it names: on the deal window and rails first, then on member saves.

When an Admin or Manager saves a member, the server writes the member's whole record from a copy it read a moment earlier. A change that lands in between can be silently undone: the member pinning a report, an Admin setting their manager, an Admin deactivating them, or a role change. You said 'Not now' to fixing the pin case on 16 Oct; the wider case was left as your call on 26 Oct.

**Should member saves change only the fields they name, as quota and forecast saves already do, closing all of these at once?**

- A. **Yes, in the Members server batch** (Recommended) — Each save writes only its own fields, merged on the server at the moment of writing. About 20 harness entries and a few test checks change with it.
- B. **Only protect pins and access** — Keep whole-record saves, but read the pins and the active or deactivated status again at write time, as quota plans already are. Smaller, but other fields stay exposed.
- C. **Not now** — Keep it filed. The window is milliseconds, and no one has hit it.

Why: The batch that changes the member server is coming anyway, and the same write-only-what-you-name rule already protects settings, quotas and forecast calls. A lost deactivation is a security matter, not just a nuisance. The cost is the harness and test churn.

Refs: OPEN_ITEMS:2380 "A Pin can be undone by a whole-profile save racing it ... Jeff, 16 Oct: 'Not now, file it' ... A field-level write ... would close both ... Jeff's call"; OPEN_ITEMS:2462 "an Admin's manager save landing in between is put back"; OPEN_ITEMS:2586 "A member's save racing a Deactivate can undo it"; PLAN.md step 55. Code: users.mjs:322 (mergeForUpdate), :657-675 (upsertUser writes the whole row; only keepQuotaPlans re-reads at write time).

### Q11. Lead convert when the company has no saved account

Deals and pipeline · needed before plan step 35 (Leads tab and lead requests) · items: `4.2/convert-account-typed` · was draft n=71

Converting a lead opens a deal whose Account is the lead's company as typed. If no saved account has that name, Save is refused ('isn't a saved account … use Create') and the member has to leave and create the account first. A lead holds no link to an account, only the typed company name.

**Should the convert offer to create the account from the typed company name?**

- A. **Offer Create** (Recommended) — Where no saved account has the name, the convert offers Create with the typed company name, and the deal links to the new account.
- B. **Keep refusing** — As today: the member creates the account first, then converts.

Why: It removes the dead end in an everyday step. Cost: a typo makes a new account (the account create's duplicate-name question, asked separately, would catch exact twins).

Refs: OPEN_ITEMS:823 'A convert's Account is the lead's company as typed … Jeff may want the convert to offer the account by the lead's link, or Create with the name'; code db/schema.ts leads table (no accountId column)

### Q12. Pipeline header when a closed stage is filtered

Deals and pipeline · needed before plan step 38 (Pipeline tab follow-ups, board drags and the selection rule) · items: `2.4/call-header-open-deals-won-only` · was draft n=4

On Pipeline, if you filter to Closed Won, the list shows the won deals but the header reads '0 open deals' next to their total labelled 'total pipeline'. The count includes only open deals, while the total adds up every deal shown, won ones included, so the two figures don't match.

**What should the header say when the filter shows closed deals?**

- A. **Describe what is shown** (Recommended) — Count and total the deals in view and name them, for example '6 won deals · $1.0M won'. Unchanged when only open deals show.
- B. **Keep open count, add shown** — Keep '0 open deals' and add '· 6 shown'. The total keeps its 'total pipeline' label.
- C. **Leave as is** — No change.

Why: A manager reviewing wins sees a header that matches the list, and won revenue is no longer called pipeline. It is a small screen change and needs a test.

Refs: OPEN_ITEMS.md:491-492 'the header's "0 open deals" beside a won-only list'; src/Tabs/PipelineTab.jsx:630-632 (the count leaves out Closed Won/Lost), :565 and :634 (pipelineTotalARR sums every filtered deal, labelled 'total pipeline'); state section 0.119 'Not done, flagged: with a closed stage selected the header still reads "0 open deals"'.

Notes: The docs record this as Jeff's call with no recommendation. The recommendation is the drafter's.

### Q13. A Closed Lost column on Funnel and Kanban

Deals and pipeline · needed before plan step 38 (Pipeline tab follow-ups, board drags and the selection rule) · items: `2.4/call-closed-lost-column` · was draft n=5

Funnel and Kanban draw a column for every stage except Closed Lost. If you filter Pipeline to Closed Lost and switch to either view, nothing shows, while List view shows the lost deals. A manager reviewing losses on the board may think there are none.

**Should Funnel and Kanban show Closed Lost deals?**

- A. **Column only when filtered** (Recommended) — Draw a Closed Lost column only when the Stage filter includes Closed Lost. The everyday board stays as it is.
- B. **Say where they are** — No column. When the filter asks only for Closed Lost, the empty board says 'Lost deals show in List view'.
- C. **Always a column** — A permanent Closed Lost column on both views. Lost deals pile up there and the board gets wider.
- D. **Leave as is** — No change. Lost deals show in List view only.

Why: It shows what the filter asked for without cluttering the everyday board. The cost is deciding whether a card can be dragged into that column (a move to Closed Lost opens the lost-reason window), so it is a little more work than the note.

Refs: OPEN_ITEMS.md:491-492 'and a Closed Lost column on Funnel and Kanban (0.119)'; src/components/KanbanView.jsx:269 and src/components/FunnelView.jsx:275 '.filter(s => s !== 'Closed Lost')'; state section 0.119 'Jeff's call whether a lost column belongs there'; LostReasonModal (src/components/layout/ModalLayer.jsx:934).

Notes: The docs record no recommendation. The recommendation is the drafter's.

### Q14. Dragging deals on the board by touch

Deals and pipeline · needed before plan step 38 (Pipeline tab follow-ups, board drags and the selection rule) · items: `4.2/kanban-touch-drag` · was draft n=10

On a tablet or touch laptop, dragging a deal card on the Kanban board to another column looks, from the code, like it does nothing: the finger's movement is only heard by the column it started in. This has not been tried on a touch screen, and the board is hidden on phones. Your rule is that a deal dragged anywhere and dropped on a new column must move. A fix needs a way to tell a drag from a scroll.

**How should a finger start dragging a card instead of scrolling the board?**

- A. **Long press** (Recommended) — Hold a card about half a second, then drag. A quick swipe still scrolls. Common on touch boards.
- B. **Move threshold** — A sideways move past a few pixels starts a drag. Faster, but easy to set off while scrolling.
- C. **Drag handle** — A small grip on each card starts the drag, and the rest of the card scrolls. Clear, but takes room on every card.
- D. **No touch drag** — Remove the touch drag. On touch screens, deals move by changing the stage in the deal window.

Why: It is the common touch pattern, keeps scrolling natural, and adds nothing to the card. It costs a short delay before each drag.

Refs: OPEN_ITEMS.md:1383 'The Kanban touch drag looks unable to move a card ... Jeff to choose how a finger tells a drag from a scroll (a long press, a move threshold, or a handle) ... try both on a touch screen before deciding'; src/components/KanbanView.jsx:326-327 (column touch handlers), :364-365 (the card's touchend clears the drag).

Notes: The entry asks for a hands-on try on a touch screen before deciding: a touch browser may start its own native drag on a long press, which could change the answer. Your answer can be provisional, pending that try.

### Q15. Confirm the two edges of the board-drop rule

Deals and pipeline · needed before plan step 38 (Pipeline tab follow-ups, board drags and the selection rule) · items: `4.2/0.312-a-drop-edges-confirm` · was draft n=72

Since your 30 Nov rule ('drag a deal anywhere on the screen'), a card released above the board's top (the page header and toolbar) cancels with nothing sent, and a card released over a popup or window drawn over the page is refused so no deal moves behind it.

**Keep both of those edges as built?**

- A. **Keep both** (Recommended) — Above the board cancels; over a popup or window is refused.
- B. **Change one** — Tell Claude which edge should behave differently.

Why: Both stop a deal moving somewhere the member cannot see; this was recorded for you to confirm and has not been.

Refs: OPEN_ITEMS:820 '(a) Jeff to confirm two edges of his rule … (recommended: keep both)'

### Q16. Pipeline List view's header never sticks

Deals and pipeline · needed before plan step 38 (Pipeline tab follow-ups, board drags and the selection rule) · items: `4.8/pipeline-list-sticky-header` · was draft n=73

In the Pipeline List view the column header is meant to stay in view while scrolling, but it scrolls away with the page; the Quarters rail's own scroll never works either.

**Fix it by giving the list its own scrolling area, or by sticking the header to the top of the page?**

- A. **List scrolls in its own box** (Recommended) — Bound the list's height so the table scrolls under its header inside the card.
- B. **Header sticks to the page** — The whole page scrolls and the header pins to the top of the window.

Why: It matches the house rule that a rounded box clips and a box inside it scrolls, and fixes the Quarters rail at the same time. Cost: two scroll areas on one page.

Refs: OPEN_ITEMS:3543-3549 'The Pipeline list view's sticky header never sticks … Recommended (Jeff's call)'

### Q17. Pipeline settings that do nothing

Settings · needed before plan step 39 (Settings Pipelines, stage saves and stage colours) · items: `4.2/s0297b-pipeline-stages-rules`, `4.2/s0302b-pipeline-stages-rename`, `4.3/assignment-rules-team-name-rename` · was draft n=74

Settings → Pipelines keeps a stage list for each pipeline, and shows an 'Assignment rules' card pairing teams with a default pipeline where some were saved; nothing in the app reads either, and the page now says so. (The separate territory assignment rules for accounts do work and are not part of this.)

**Take these two out, or build them so they work?**

- A. **Take them out** (Recommended) — Remove the per-pipeline stage lists and the team-to-pipeline card; every pipeline uses the org's stage list. Territory rules untouched.
- B. **Build them** — A feature: deals in a pipeline move through its own stages, and a team's new deals default to its pipeline.

Why: Settings that do nothing mislead an Admin; building them is a sizeable feature better weighed with the other optional features.

Refs: OPEN_ITEMS:1405 '(b) a question for Jeff: a pipeline's own stages and the Assignment rules are read by nothing'; code src/Tabs/settings/salesProcess/PipelinesDetail.jsx:144, :475, :587 ('Nothing reads it yet'); netlify/functions/accounts.mjs:51-70 (territory rules share the assignmentRules key and are read)

### Q18. Stage pill and avatar colours

Settings · needed before plan step 39 (Settings Pipelines, stage saves and stage colours) · items: `2.4/call-stage-avatar-palettes`, `4.2/s0299e-stage-colour-by-name` · was draft n=75

The stage pills and the member avatars still use the app's older colour sets, which are off the house style; an on-style set exists. This was left as your call because the pill colours are what members know the stages by. (Separately, a stage's colour is picked by its name, so stages an org named itself show grey; that fix, colouring by the stage's place in the org's list, is planned either way.)

**Keep today's stage and avatar colours, or move both to the house style's palette?**

- A. **Keep today's colours** (Recommended) — Same colours members know, given out by each stage's place in the org's list so every stage gets one.
- B. **Move to the house palette** — Stage pills and avatars take the warm-stone style's own set; members see new colours.

Why: The visible fault is grey custom stages, which the by-place fix solves; changing colours members recognise is a brand choice only you can make.

Refs: OPEN_ITEMS:490 'the stage pill and avatar palettes'; OPEN_ITEMS:1401 '(e) a stage's colour goes by its name'; ACCELEREP_CURRENT_STATE.md:6038 'the stage pill palette and the avatar palette kept as they were (on-brand alternatives exist — T.stages — … Jeff's call)'

### Q19. Who may merge records

Merges · needed before plan step 44 (Account rail, its stale save and twin account names) · items: `4.7/manager-merge-api-no-screen` · was draft n=12

**Answer with** Q20, Q21 — all three set what a Manager may do beyond a Sales Rep — one Manager role, so the answers should agree.

Merging two duplicate accounts or contacts, and undoing a merge, is done on Settings → Find & merge, and only Admins can open Settings. The server is looser: it also lets a Manager merge and undo. That means a Manager could merge records by sending a request straight to the server, with no screen showing what the merge will do.

**Who should be able to merge records and undo merges?**

- A. **Admins only** (Recommended) — The server refuses a Manager's merge or undo, so it matches the screens. Nothing on screen changes.
- B. **Admins and Managers, with a screen** — Managers get the Find & merge pages too. More to build, and more to check in the browser.
- C. **Leave as is** — Managers keep a server-only ability that no screen offers.

Why: A merge rewrites links across many records, and the only screen for it is the Admin's. An ability nobody can see carries risk and gives no benefit. The cost: a Manager who needs a merge has to ask an Admin.

Refs: OPEN_ITEMS.md:3179 "A Manager may merge and undo by the API, with no screen"; PLAN step 42 lists it as open; code: netlify/functions/merge.mjs:126-128 (admits 'Admin' and 'Manager'); src/components/layout/AppHeader.jsx:164 (Settings tab only when isAdmin); the merge windows open only from src/Tabs/ContactDuplicateScanView.jsx / DuplicateScanView.jsx (Settings)

### Q20. How far a Manager's edits reach

Members · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.6/manager-writes-any-profile`, `4.6/sec-manager-team-writes` · was draft n=27

**Answer with** Q19, Q21 — all three set what a Manager may do beyond a Sales Rep — one Manager role, so the answers should agree.

Today a Manager can edit any Sales Rep in the whole organization: their profile, quota and forecast calls, and any rep's deals, contacts, leads and tasks. The app was built this way on purpose for version 1, with 'team-only edits' marked as a later phase. But the Sales Manager screen and Reports already show a Manager only their own team. So a Manager can change a rep they never see there, either through the API or from a screen that shows the whole organization.

**Should a Manager's edits stay organization-wide, or be limited to the reps on their own team?**

- A. **Keep org-wide, record it as decided** (Recommended) — Nothing changes. The two open entries close as a deliberate choice, to be looked at again when 'who a Manager manages' is built properly.
- B. **Limit member edits to their team** — A Manager can change the profile, quota and forecast calls only of reps on a team they manage (the same team rule the Sales Manager screen uses). Deals and other records stay org-wide.
- C. **Limit every edit to their team** — Every member and every record (deals, contacts, leads, tasks) a Manager changes must belong to their team's reps or to themselves. This touches many endpoints, and a Manager with no team could edit only their own records.

Why: On the server a Manager can still see the whole organization (you chose on 13 Dec to leave that as it is), so limiting only their edits would be uneven. 'Who a Manager manages' also has no proper stored home yet. The cost: a Manager can still change a rep outside their team. If a customer needs that locked down, the second option is the smaller step.

Refs: OPEN_ITEMS:2606 "The users PUT lets a Manager write any org user's profile, forecast calls included ... noted only"; OPEN_ITEMS:2658 "Manager team-scoped writes (Phase 2)"; guide:995 "Manager writes are org-wide in v1 (team-scoped writes = Phase 2)"; PLAN.md step 54. Code: users.mjs:1228-1230 (a Manager is refused only when the target is not a Sales Rep; no team check); users.mjs:1152-1166 (?forecast=true: any Sales Rep of the org); _lib.mjs:656, :680 (canSeeAllRole: a Manager passes assertOwnership on any record); SalesManagerTab.jsx:938-944 (the screen narrows to the team by teamId).

Notes: Rep-deals Q11 A (13 Dec) left Manager reads as they are. It did not decide edits.

### Q21. Should Managers change any settings?

Settings · needed before plan step 62 (settings.mjs keys, checks and percents) · items: `3.4/manager-settings-permissions` · was draft n=115

**Answer with** Q19, Q20 — all three set what a Manager may do beyond a Sales Rep — one Manager role, so the answers should agree.

Only Admins can save Settings today. A design exists for letting Managers change a limited set of settings, checked key by key, but it waits on whether you want that at all.

**Keep Settings Admin-only, or let Managers change some settings?**

- A. **Admin-only** (Recommended) — As today; the design stays parked.
- B. **Managers some** — Design which settings Managers may change, then build the per-key check.

Why: Nothing today needs it, and every per-key check adds something to secure; it can be revisited when a customer asks.

Refs: OPEN_ITEMS:641-650 '3.4 Manager-scoped settings permissions … If Managers should make limited changes'

### Q22. Refuse new duplicate account names

Accounts and merges · needed before plan step 44 (Account rail, its stale save and twin account names) · items: `4.6/accounts-post-dup-name`, `4.8/twins-picker-create`, `4.8/twins-rename`, `new/import-dup-name-server` · was draft n=76

**Answer with** Q23 — the first sets the rule for new duplicate account names, imports included; if you refuse them there (its option A), answer the import question the same way, or imports become an exception to that rule.

Nothing stops a second account with the same name: the server checks no name, the picker's Create checks only the accounts the member can see, a rename runs no check, and a rep's import makes a new account when the twin belongs to another rep. Twins (like the dev org's INEOS/Ineos) cause most of the name faults on the list.

**Should creating or renaming an account to a name another live account in the org already has (ignoring case) be refused?**

- A. **Refuse new duplicates** (Recommended) — Creates, renames, the picker and imports are refused in words saying an account of that name exists; existing pairs are left alone.
- B. **Allow duplicates** — Keep today's behaviour.

Why: It stops new twins at the source. Cost: a rep whose company another rep already holds is refused and cannot open that account (reps see only their own), so they must ask a manager; and the refusal tells them the name exists. You said 'Leave it, decide later' for the import case on 29 Oct.

Refs: OPEN_ITEMS:2560 'the accounts POST checks no name against the org's'; OPEN_ITEMS:3431-3442 'Twins are still easy to make … (Jeff, 29 Oct … "Leave it, decide later" — to decide with these)'; code netlify/functions/accounts.mjs (no name check)

### Q23. Imports and accounts another rep owns

Imports · needed before plan step 106 (Importers) · items: `4.8/twins-import` · was draft n=20

**Answer with** Q22 — the first sets the rule for new duplicate account names, imports included; if you refuse them there (its option A), answer the import question the same way, or imports become an exception to that rule.

A Sales Rep's CSV import checks names only against the accounts that rep can see. Say a company name in the file belongs only to another rep's account. Then an account import makes a second account with the same name, a contact import makes a new company with that name, and a deal import refuses the new deal. In October you said "Leave it, decide later", to decide together with the other duplicate-name gaps: the account picker's Create and account renames. Those are planned for the account rail batch.

**What should a rep's import do with a name that only another rep's account has?**

- A. **Refuse the row in words** (Recommended) — The row is refused with words such as "An account of this name exists that you can't open — ask an Admin". No twin is made. The rep learns only that such an account exists.
- B. **Link to the hidden account** — The contact or deal is linked to the other rep's account. No twin is made, but the rep's records then sit on an account they cannot open.
- C. **Leave as is** — A second account or company of the same name is made, and an Admin merges the twins later.
- D. **Keep deferring** — Decide later, with the account rail batch.

Why: Twins cause most merge work, and a refusal matches how the deal import already treats such a name. The cost: a rep cannot import that row until an Admin sorts out ownership, and the refusal reveals that such an account exists.

Refs: OPEN_ITEMS.md:3431/3436 "Twins are still easy to make" … "The account CSV import, likewise" (Jeff, 29 Oct: "Leave it, decide later" — to decide with these); PLAN step 42 ("twins on import (stays deferred)") and step 44 ("From Jeff: Refuse new duplicate names"); code: netlify/functions/accounts.mjs POST has no name check (grep: no duplicate or same-name test)

Notes: This rides on the server's duplicate-name refusal for new accounts (PLAN step 44, 4.6/accounts-post-dup-name), which is asked in the accounts scope. If Jeff says yes to that refusal org-wide, the account import's and contact import's twin rows are refused by it automatically, so answer the two the same way. The docs record no recommendation here. The recommended option is the drafter's, and the verifier accepts it.

### Q24. Telling same-name accounts apart in merge messages

Accounts and merges · needed before plan step 44 (Account rail, its stale save and twin account names) · items: `4.2/merge-summary-names`, `4.2/merge-refusal-twin-sites` · was draft n=77

When two accounts share a name, the merge window's summary names them identically ('… "TEST3d Chain" to "TEST3d Chain"'). In a merge refusal, two sites with the same name under the same parent also read alike; the tags the merge cards use (survivor / archive, or level and place) cannot tell those two apart.

**Tag the pair apart in both messages?**

- A. **Yes: card tags, plus owner for twin sites** (Recommended) — The summary uses the merge cards' survivor/archive tags; twin sites in a refusal are told apart by their owner (or a number where the owner matches too).
- B. **Summary only** — Fix the summary with the existing tags; leave the twin-site refusal as is (nothing in it misleads).
- C. **No** — Leave the words as they are.

Why: The summary fix reuses an existing namer; the twin-site case needs a small new tag, recommended in its entry 'if it matters'.

Refs: OPEN_ITEMS:1193-1196 'The merge window's summary names a pair of one name alike … Recommended: the same namer (namesApart) … Low, Jeff's call'; OPEN_ITEMS:1188-1192 'twin sites … Recommended, if it matters: their owner or an ordinal'; code src/utils/accountParent.js:449 'Two of one name, one level and one parent read alike still'

### Q25. Undo of a record that links a deleted record

Deletes and Undo · needed before plan step 51 (Tasks and activities: QuickLog, rail, endpoints and Undo) · items: `4.2/undo-refused-deleted-link` · was draft n=23

**Answer with** Q26 — if Undo restores the record and drops the dead link, the wording question covers only the ordinary saves.

Deleting a contact, task or activity can be undone (deleting a deal cannot). If the record links to something deleted before it, such as a task whose account was deleted earlier, the Undo is refused with "That account is not in your organization — pick one from the list." and the record stays deleted. On 13 Oct, 2 tasks held such a link.

**What should Undo do when the record links to something that is gone?**

- A. **Restore it and drop the dead link** (Recommended) — The server brings the record back and removes only the link to the deleted record, as a backup restore already does. A contacts Undo goes as one request.
- B. **Keep refusing** — No change. The record stays deleted, and the message points at the link.

Why: The person pressed Undo to get the record back. Losing the record over a link to something already gone is worse than losing the link, and the backup restore already works this way. (Q30, an account whose parent account is gone, is a different case: putting it back without its parent would change your account hierarchy, so there the recommendation is to keep refusing.) The cost: the restored record comes back without that link, and the change touches three server paths (contacts, tasks, activities) and their tests.

Refs: OPEN_ITEMS.md:1269 "A delete's Undo of a record that links a record deleted since is refused" … "Recommended: an Undo marks its re-post a restore … the server clears such a link … Jeff decides."; code: netlify/functions/contacts.mjs:151-155, tasks.mjs:113-118, activities.mjs:125-132 (a POST already marked restore still runs checkLinks and returns its refusal); src/hooks/useOpportunities.js:63-66 (deal delete: "Confirm, no Undo", §0.178)

Notes: The OPEN_ITEMS entry still names deals and '2 deals' from the 13 Oct census. Since §0.178 a deal's delete has no Undo, so deals are out of scope, and the entry should be corrected when it is next touched. The Undo already marks its POST a restore (restoreBody, §0.317), so the remaining fix is only the server clearing the dead link on a restore. This differs from the account-parent question: there, putting a row elsewhere changes the hierarchy, while here only a dead link is dropped.

### Q26. Wording when a linked record was deleted

Deletes and Undo · needed before plan step 45 (Merged-away rails and lookups) · items: `4.2/link-refusal-words` · was draft n=24

**Answer with** Q25 — if Undo restores the record and drops the dead link, the wording question covers only the ordinary saves.

When an ordinary save names a linked record the server cannot find, the message is "That account is not in your organization — pick one from the list." Today the usual cause is a record that was deleted, not one from another org. For example, logging an activity from a contact whose account was deleted shows "An account you can't open ×", and Save gives that message; the × is the way out, but the words point elsewhere. The message never names which field. In some places the screen picked the record itself and there is no list to pick from: Dispatch (Schedule now, dragging a job, mass scheduling, a Service Due skip or defer, a New Job from Service Due), the SPIFF claim window, the automation rule window and a quote's New version. The deals screens use the same words. (Undoing a delete whose record links a deleted record is the question before this one; this one is only about the words on ordinary saves.)

**Change the words on these saves?**

- A. **Use the recommended words** (Recommended) — "That account is no longer in your organization — remove it (×), or pick one from the list.", with the message naming the field. Where the screen picked the record itself: "… is no longer in your organization — reload Dispatch and try again." on Dispatch, and "… — reload and try again." in the claim window, the rule window and New version. The deals screens get the same words.
- B. **Keep the current words** — No change.

Why: The current words send people looking for an org problem that is not there, and sometimes tell them to use a list that does not exist. The cost: a wording change across several screens and their tests.

Refs: OPEN_ITEMS.md:1331-1351 "The link refusal's words fit another org's record, not a deleted one" … "Jeff decides."; PLAN.md step 42; code: src/utils/linkIds.js:55 notInOrg; netlify/functions/opportunities.mjs:230 ACCOUNT_NOT_IN_ORG; the Undo case: n=23 (4.2/undo-refused-deleted-link, OPEN_ITEMS.md:1269-1280)

Notes: The entry's recommendation covers the ordinary words and Dispatch's 'reload Dispatch and try again'. For the claim window, the rule window and New version it records no recommended words; '… — reload and try again.' is Claude's extension of the Dispatch wording, labelled as such.

### Q27. Merge Undo and deals linked only by name

Merges · needed before plan step 50 (Merge Undo races and D22 edges) · items: `4.7/undo-name-only-deal-second-shape` · was draft n=15

**Answer with** Q28, Q29 — the two edge cases asked on their own come first; the last covers only the edges left.

Some older deals have no account link, only an account name. On 12 Oct, 28 of the 85 deals had none, 2 of them in UKG. The case is this: you merge a site into an account, choose the site's name for the account you keep, and later undo the merge. Deals linked only by that name end up naming the site again. That breaks the rule that a deal never sits on a site, and the Undo's message does not count them. In October you said "Ship as is, file the edge", so it is still filed as open.

**Close this as accepted, or fix it?**

- A. **Accept and close** (Recommended) — Such deals keep the name they had before the merge, as they do now. The entry is removed.
- B. **Fix it from now on** — Each new merge records the name-only deals it touches (for example by giving them an account link), so its Undo can handle them by the usual rule. That is a write the merge has never made, on every future merge.

Why: It needs two things at once: a deal linked only by name, and a merge that picked the site's name. The deals go back to the name they had before the merge. Fixing it adds a new write to every merge. The cost: such a deal can be left on a site until someone picks its account in the deal window, and UKG has 2 name-only deals.

Refs: OPEN_ITEMS.md:3196 "A deal by name alone that a merge's Undo leaves naming a site merged away" (Jeff, 18 Oct: "Ship as is, file the edge"; :3220 "A fix would need a write the merge never made"); OPEN_ITEMS.md:1008-1011 deal counts (SELECT 12 Oct)

### Q28. A hand-made 'restore' save on an account

Deletes and Undo · needed before plan step 46 (Account deletes and Undo) · items: `4.2/d22-forged-restore-parent` · was draft n=19

**Answer with** Q27, Q29 — the two edge cases asked on their own come first; the last covers only the edges left.

Delete's Undo marks its save as a restore. The server then writes the account back exactly as sent and does not move deals off sites. The server cannot tell a real Undo from an Admin's hand-made request carrying the same mark. Such a request can turn a never-deleted top-level account into a site and leave its open deals on it. No screen sends this; it takes a hand-crafted request.

**Keep this, or add a server-side marker that only a delete sets?**

- A. **Keep** (Recommended) — No change. Only an Admin's hand-made request can do it.
- B. **Add a 'lifted by a delete' marker** — A new optional column on accounts, added to the shared database. The server then takes a restore only for rows a delete really lifted. A schema change that needs your go.

Why: Only an Admin sending a hand-made request can reach it. The fix costs a schema change on the database dev and prod share. The cost: a script of an Admin's could reshape an account without its deals being moved off the site.

Refs: OPEN_ITEMS.md:1145 "an Admin's marked PUT naming a parent for a top-level account no delete lifted is taken as a restore — only a forged body sends one" … "a server-side 'was lifted' marker would, if it is ever seen"; :1150 recommends keep with the other D22 edges; code: netlify/functions/accounts.mjs:168 mayRestore = Admin, :456-458 (marked = data.restore === true && mayRestore && data.parentAccountId; refused only if the stored row already has a parent)

### Q29. Leftover edge cases of the 'no deals on a site' rule

Deals and pipeline · needed before plan step 50 (Merge Undo races and D22 edges) · items: `4.2/d22-other-edges-keep` · was draft n=18

**Answer with** Q27, Q28 — the two edge cases asked on their own come first; the last covers only the edges left.

Since October, moving or merging an account so that it becomes a site moves its deals up to the parent account, with the site kept as the Site Name (you said "Move them up"). A few rare cases are left. Two of them are asked on their own: a merge's Undo leaving a deal linked only by name on a site, and an Admin's hand-made 'restore' save. Deals that were already on a site before the rule (UKG has 6) are real-data cleanup, one of your own data steps, so they are not asked here either. The rest: (1) a deal linked only by a name that two accounts share is not moved, so it stays named after the site; (2) a merge into a site that was already at the top level before the rule leaves its deals on that site; (3) a merge moves the merged-away account's deals, not the deals the kept site already had; (4) an account edit has no Undo, so moving an account back does not move its deals back; (5) a screen left open from before a merge into a site can have its save refused if that site was deleted since, or renamed and moved since; (6) a site whose name matches the deal's Site Name is accepted as the deal's link; (7) a deal linked in the seconds between an account's delete and its Undo ends up on a site. The docs recommend keeping all of them.

**Accept these seven edge cases as they are?**

- A. **Keep all** (Recommended) — No code change. Each case stays recorded and is fixed by hand where it appears: in the deal window, pick the right row in Account.
- B. **Name the ones to fix** — Each one you name becomes its own fix in a later batch.

Why: Each case is rare, comes from data older than the rule, or needs two people acting in the same seconds. The cost: the few deals they leave need fixing by hand.

Refs: OPEN_ITEMS.md:1086-1153 "D22's edges" … "Recommended: keep (each is rare, or data from before the rule)"; asked separately: the merge Undo's name-only deal (:1132-1144, n=15, 4.7/undo-name-only-deal-second-shape) and the forged marked PUT (:1145-1151, n=19, 4.2/d22-forged-restore-parent); UKG's 6 deals on sites: PLAN.md step 41 (2.4/data-ukg-six-deals-on-sites); code: netlify/functions/accounts.mjs:427-453 (comment on lifts and restore)

Notes: The first bullet of the entry ('deals already on a site before the rule are moved by nothing') is both a rule edge and UKG's 6 deals; 'Keep all' accepts the rule, while what to do with UKG's 6 stays Jeff's data decision at PLAN step 41.

### Q30. Delete's Undo when the parent is gone

Deletes and Undo · needed before plan step 46 (Account deletes and Undo) · items: `4.2/undo-parent-gone-keep` · was draft n=16

When an Admin deletes an account, Undo puts it and its sub-accounts back exactly where they were. If its parent account was deleted or merged away in the meantime, the Undo is refused with "Could not restore …", and the account stays deleted. The docs recommend keeping it that way.

**Keep refusing the Undo in that case?**

- A. **Keep the refusal** (Recommended) — No change. The message says why, and nothing is put back in the wrong place.
- B. **Put it back at the top level instead** — The account comes back with no parent, so the account hierarchy changes without anyone choosing it.

Why: Putting the account somewhere else would quietly change your account hierarchy. The case is rare, and only Admins delete accounts. The cost: the Admin re-creates or re-parents the account by hand.

Refs: OPEN_ITEMS.md:1015 "A delete's Undo cannot put an account back under a parent deleted or merged away since" … "Recommended: keep the refusal."; code: netlify/functions/accounts.mjs:168 mayRestore (Admin only), :455-461 (restore mark, restorePlace); src/hooks/useAccounts.js:210 "Could not restore"

### Q31. Delete's Undo and re-labelled old sub-accounts

Deletes and Undo · needed before plan step 46 (Account deletes and Undo) · items: `4.2/undo-refitted-tiers` · was draft n=17

Deleting an account moves its sub-accounts up a level. That can also change the level label (tier) of a few older rows saved before the level rule existed: 13 such rows across all orgs on 12 Oct. Undo does not put those labels back. No delete of today's data would reach any of the 13.

**Keep this as it is?**

- A. **Keep** (Recommended) — No change. The entry is closed as accepted.
- B. **Fix it** — A delete records the old labels, and its Undo puts them back. A server change with its own tests.

Why: No current data can reach it. The cost: if one of those old rows is ever involved, its level label stays as the delete changed it.

Refs: OPEN_ITEMS.md:1061 "A delete's Undo does not put back what the delete re-fitted below the accounts it lifted" … "Recommended: keep; or have the delete answer those tiers too"

### Q32. Past merges: only the latest 50

Merges · needed before plan step 47 (Contact merge moves every link) · items: `4.7/past-merges-no-paging` · was draft n=13

**Answer with** Q33 — the 50-merge cap is one of October's merge-Undo defaults; answer the cap first, then all the other defaults.

The Past merges list, where you undo an older merge, shows only the latest 50 account merges and the latest 50 contact merges. It says "Showing the latest N merges." and has no way to page back. An older merge can still be undone, but only by a request naming its log id, and no screen sends one.

**Should Past merges let you reach merges older than the latest 50?**

- A. **Keep the latest 50** (Recommended) — No change. The screen already says it shows only the latest ones.
- B. **Add a 'Show older' button** — The list pages back 50 at a time, so every merge can be undone from the screen.
- C. **Add a search by record name** — Find an old merge by either record's name. More to build than paging.

Why: This was one of the defaults built in October. Fifty of each kind covers recent mistakes, and undoing a very old merge is riskier because more has changed since. The cost: an org with many merges cannot undo an old one from the screen.

Refs: OPEN_ITEMS.md:3176 "Past merges lists the latest 50 merges of a kind"; OPEN_ITEMS.md:401 (in the §0.207 defaults list); PLAN step 42 lists it as open; code: netlify/functions/merge.mjs:943 MERGES_SHOWN = 50, :955 limit; src/Tabs/PastMerges.jsx:73

### Q33. Keep the other merge-Undo defaults built in October

Merges · needed before plan step 47 (Contact merge moves every link) · items: `2.4/s0207-defaults-veto` · was draft n=14

**Answer with** Q32 — the 50-merge cap is one of October's merge-Undo defaults; answer the cap first, then all the other defaults.

When merge-Undo was built in October, several small choices were made without asking you. They are recorded as yours to veto. The 50-merge limit on Past merges is one of them, but it is asked on its own (the question just before this one). The others: Undo asks first in the app's normal confirm box, not a red one. A finished Undo says so: after a merge's own toast in a notice that clears itself, in Past merges on its own row. The refusal '…already been reversed.' now reads '…already been undone.' Lists and scans ignore a slow answer that arrives after a newer one, and a merge window picks its default kept record when it opens, not each time a list reloads. Four messages had no approved wording: "One of these records changed while the merge was being undone. Please try again."; "Merged “X” into “Y” — its Undo is under Past merges on this page." (when the server's answer names no merge record); "Past merges did not load — …"; and the app's usual "You do not have permission to make this change." Where a finished Undo's answer cannot be read and no name is known, it says "Merge undone." A single kept record reads "1 record was left as it is now.", and the kept record is counted once in that line whatever of it was kept. Links the Undo puts back get an updated time, as the merge gives them. The kept account's parent and level go back together, or both stay as they are. The Audit log row says the same as the finished-Undo message.

**Apart from the 50-merge limit, do you keep all of these defaults, or veto any?**

- A. **Keep them all** (Recommended) — Claude marks them accepted. Nothing in the app changes. The 50-merge limit is settled by its own question.
- B. **Veto some** — Name the ones to change and what you want instead. Each becomes a small fix.

Why: Each one is already built and covered by tests. Most are wording. Two of them decide what the Undo writes: the parent and level moving together, and restored links getting an updated time. Both were reviewed in the October fix rounds. The cost is only wording you might have put differently.

Refs: OPEN_ITEMS.md:389-431 "§0.207's defaults — Jeff's to veto (not asked…)" (the 50-merge cap at :401-402 is asked as n=13, 4.7/past-merges-no-paging); PLAN.md step 42; code: src/utils/mergeUndo.js:14 ALREADY_UNDONE, :311 mergedNoticeWords, :327 'record was left as it is now.'

Notes: The entry also lists two internal test-harness names corrected at the time; they change nothing Jeff sees and are left out of the question. If Jeff answers n=13 with paging, that one default changes and the rest of this entry still closes on 'Keep them all'.

### Q34. Contact duplicate scan says 'safe to merge'

Merges · needed before plan step 47 (Contact merge moves every link) · items: `4.2/contact-scan-safe-to-merge` · was draft n=21

The contact duplicate finder (Settings → Find & merge) calls its top group "safe to merge". That group holds contacts with the same email and a matching name, or the same name with the same typed company text. It compares the typed company text, not the account each contact is linked to. The account duplicate finder no longer calls anything safe; it asks you to review each pair.

**Should the contact scan stop calling its matches safe?**

- A. **Reword and match by account link** (Recommended) — The words become something like "Likely the same person — review each pair before merging.", and 'same company' means the same linked account where both contacts have one.
- B. **Reword only** — Drop "safe to merge" and keep the matching as it is.
- C. **Leave as is** — No change.

Why: Two people with the same name at two different accounts that are both typed 'Shell' are not safe to merge. The account scan already stopped calling pairs safe. The cost: a small change, and a few pairs may move from the top group to the review group.

Refs: OPEN_ITEMS.md:1206 "The contact scan still says 'These are safe to merge.'" … "Jeff's call whether to align it"; code: src/Tabs/ContactDuplicateScanView.jsx:189; netlify/functions/duplicates.mjs:157 (company text), :160-168 (same email + close name, or same name + same company text); src/Tabs/DuplicateScanView.jsx:13 (accounts never called safe)

### Q35. Document links naming records the viewer cannot open

Documents · needed before plan step 49 (Documents and what a merge moves (with the document_links index)) · items: `4.6/document-links-withheld` · was draft n=26

**Answer with** Q36, Q37 — all three ask what another role is shown — apply one standard.

A document can be linked to accounts, contacts, deals, tasks and activities. Anyone who can see the document receives every link with the linked record's id and stored name. So a Sales Rep, a Read-only user or a Technician can read the name of another rep's deal on a team document. For reps and Read-only users this matches the rest of the app, where a link to a record you cannot open shows its stored name with "(a deal you can't open)" beside it. Technicians use no CRM screen, so they get these names only from the server.

**What should a document show for a linked record the viewer cannot open?**

- A. **Hide CRM names from Technicians only** (Recommended) — A Technician gets each such link as "A deal you can't open" (or account, contact and so on), with no name or id. Reps and Read-only users keep the stored name, as the rest of the app shows it.
- B. **Hide from everyone who can't open it** — Reps, Read-only users and Technicians all get "A deal you can't open", with no name or id. Reps lose some context on team documents, and the document screens must draw the hidden form.
- C. **Leave as is** — Everyone who can see the document gets every link's stored name and id.

Why: It closes the one real outlier, since Technicians have no CRM access at all, and keeps the house rule that a rep sees a held link by its stored name. The cost: a rep or Read-only user still sees another rep's deal name on a shared document. If deal names are sensitive in your customers' orgs, pick the second option.

Refs: OPEN_ITEMS.md:2319 "(a) a document's links name records the viewer's lists withhold … For a rep it agrees with guide §18b91 rule 4 and §18b101 rule 4 … a Technician reads no CRM … a question for Jeff"; PLAN step 48; code: netlify/functions/documents.mjs:194-210 withLinks (every link's recordId and recordName, no visibility check); src/components/documents/DocumentLinkPicker.jsx:25 (link types include task and activity); src/utils/railLinks.js:46, src/components/rails/HiddenLink.jsx:5-6 ("(an account you can't open)")

Notes: The draft recommended hiding the name and id from every role that can't open the record. That contradicts the house rule the doc cites (guide §18b91 rule 4: a held link is shown by its stored name), so the verifier changed the recommendation to the narrower option that fixes only the role with no CRM access. The docs record no recommendation.

### Q36. Web form token shown to every member

Data protection · needed before plan step 62 (settings.mjs keys, checks and percents) · items: `4.6/settings-get-webform-token` · was draft n=25

**Answer with** Q35, Q37 — all three ask what another role is shown — apply one standard.

The org's web-to-lead form has a secret token, and anyone holding it can post leads into the org. The settings the app loads hand that token to every member, including Sales Reps, Technicians and Read-only users. Only the Admin's Connected apps panel uses it. The backup already treats it as a credential and leaves it out of backup files. The token also appears in the public page where the form is embedded, and an Admin can replace it with "New link".

**Who should receive the web form token?**

- A. **Admins only** (Recommended) — Other roles get the form's settings without the token, the way the Slack webhook address is already hidden from non-Admins. No screen they use reads it.
- B. **Everyone, as now** — No change.

Why: Only the Admin's panel needs it. After an Admin replaces a leaked token, the new one should not go out again to every member. The cost: a small server change and its role test. The token stays visible on the public page wherever the form is embedded.

Refs: OPEN_ITEMS.md:2297 "(a) settings.mjs's GET answers the web form's token (webToLead.token) to every role … a question for Jeff"; PLAN step 48; code: netlify/functions/settings.mjs:201 (webToLead for every role) vs :194 (slackConfig Admin-gated); src/utils/backupRestore.js:110, :164; only reader src/Tabs/settings/integrations/ConnectedAppsDetail.jsx:387 (New link / rotate :340)

### Q37. What a Technician's phone receives of a job's money

Dispatch · needed before plan step 92 (Security sweep: Dispatch, products, saved reports) · items: `4.6/technician-job-money` · was draft n=52

**Answer with** Q35, Q36 — all three ask what another role is shown — apply one standard.

When a Technician opens their own jobs, the server sends the whole job record. That includes the invoice amount and status, labour, material and total costs, each line's price, the customer's PO number, the private link to the customer's status page and the list of every notice sent to the customer. The docs record that their screen shows none of it, but it still reaches their device. The Invoices endpoint refuses Technicians everything, while the service-plan endpoint gives them the plan's price.

**Should the server leave the money and the customer-private fields out of what a Technician receives?**

- A. **Leave out money and private fields** (Recommended) — For a Technician, the server leaves out the invoice, costs, line prices, PO number, status-page link and notice list, plus a plan's price. They still get each line's description and quantity. This matches the Invoices rule and is a small server batch.
- B. **Leave out all but line prices** — As above, but Technicians still see each line's price, for example to tell a customer on site what a part costs.
- C. **Leave as is** — Technicians keep receiving all of it. Nothing shows it on their screen today, but anyone who reads the raw answer can see it.

Why: The docs record no recommendation, so this one is ours. It makes job reads follow the rule Invoices already follows, and a field worker does not need margins or the customer's private status link. If a future field screen needs prices, they would have to be added back on purpose.

Refs: OPEN_ITEMS.md:2320 "(b) a Technician is handed the money on their own jobs ... nothing on their screen shows it ... a question for Jeff, the plans with it"; netlify/functions/dispatch-jobs.mjs:52-109 (normaliseJob: publicToken, customerNotifications, laborCost, materialCost, totalCost, invoiceAmount, invoiceStatus, customerPoNumber), :401-418 (a technician gets normaliseJob whole, filtered only to their jobs); netlify/functions/invoices.mjs:115 ('Technicians cannot view invoices.'); netlify/functions/dispatch-service-plans.mjs:127-132 (a tech reads their plans, price included)

Notes: If you choose 'Leave as is', the earlier decision that Technicians read their own job lines (§0.169) stands unchanged.

### Q38. Sent invoices on an account merge

Accounts and merges · needed before plan step 49 (Documents and what a merge moves (with the document_links index)) · items: `4.7/merge-document-links-invoice` · was draft n=78

The planned fix makes an account merge move documents and invoices to the surviving account. An invoice that is no longer a draft cannot be edited anywhere else in the app.

**Should an account merge move invoices that are past draft too?**

- A. **No, leave them** (Recommended) — Draft invoices move; sent or paid ones stay on the old account and the merge's words count them.
- B. **Yes, move all** — Every invoice moves to the survivor, including sent and paid ones.

Why: Moving a sent invoice is an edit the app refuses everywhere else; leaving and counting them keeps issued documents as issued. Cost: the survivor's history does not show those invoices.

Refs: OPEN_ITEMS:2763-2765 'Whether an invoice past draft, which takes no edit … moves too is Jeff's call'; code netlify/functions/invoices.mjs:203 'only a draft can be edited'

### Q39. @mention matching

Deals and pipeline · needed before plan step 52 (Typed lists cut and ranked, and search field keys) · items: `4.8/mention-match` · was draft n=79

In deal team notes, typing @ suggests members whose name starts with what you typed ('@ann' finds Ann Smith, '@smi' finds nobody).

**Keep start-of-name matching, or match any word of the name ('@smi' finds Ann Smith)?**

- A. **Keep start-of-name** (Recommended) — As today.
- B. **Any word, ranked** — Looser matching; the suggestion list stays open more often mid-sentence, where Enter inserts a mention.

Why: Because the mention is read as you type, a looser match keeps the list open mid-sentence and Enter can insert a mention you did not mean.

Refs: OPEN_ITEMS:3420-3425 'The deal notes' @mention matches the start of a name … is Jeff's to decide'

## Part 3 — members, settings and the app shell

_Plan steps 54-69._

### Q40. Pipeline alerts: own time or the digest time

Members · needed before plan step 56 (App shell: profile panel, loads and org switch) · items: `4.5/unwritten-profile-keys`, `4.4/unwritten-profile-keys` · was draft n=28

The pipeline alert job sends each member their alerts at a personal 'alert time'. No screen lets anyone set that time, so in practice every alert goes out at the member's daily digest time, or 8:00 if they have none. The code and its comments still describe a separate alert time that nobody can set.

**Should members get their own time for pipeline alerts, or should alerts simply follow the digest time?**

- A. **Follow the digest time, say so** (Recommended) — Remove the unused alert-time read, and have the notification settings say that pipeline alerts arrive at your digest time. Nothing changes for anyone today.
- B. **Add an alert-time setting** — Add a second time picker to the member's own notification settings (the house time dropdown), set only by the member.
- C. **Leave as is** — The setting nobody can set stays in the code.

Why: This is how the app already behaves. It costs a small cleanup and leaves members one time to set. A separate time is worth building only if a customer asks for alerts at a different hour from their digest.

Refs: OPEN_ITEMS:2011 "reads profile.managedReps and profile.alertTime, which nothing writes"; OPEN_ITEMS:55 "its quarter pacing and profile.alertTime (the jobs' unwritten profile keys) stay open there"; PLAN.md step 54. Code: pipeline-alerts.mjs:6-8 (the header comment), :288, :391, :435 (alertTime, else digestTime, else 08:00); AppHeader.jsx:206, :748 (only digestTime is set on screen).

Notes: The managedReps half of these entries is dormant under rep-deals Q11 A and is not asked here.

### Q41. 'See all' and 'Their pipeline' miss other pipelines

Deals and pipeline · needed before plan step 56 (App shell: profile panel, loads and org switch) · items: `4.4/see-all-pipeline` · was draft n=29

Home's 'Worth your attention' list counts deals from every pipeline, but its 'See all' button opens the board on just one pipeline. A stalled deal in another pipeline is shown on Home and missing from the board, and neither screen says why. The Sales Manager screen's 'Pipeline' and 'Their pipeline' buttons do the same for a rep. The board can show only one pipeline at a time.

**What should these buttons open?**

- A. **Name the pipeline, say what is elsewhere** (Recommended) — The button opens the current pipeline and names it, and Home adds a line such as '2 of these are in another pipeline'. No new board view.
- B. **Open the board on every pipeline** — Add an 'All pipelines' view to the board for these buttons to open, so every listed deal is there. This is a larger change to the board, its filters and drag-and-drop.
- C. **Leave as is** — The buttons keep switching tabs only. Each deal card on Home still opens its own deal.

Why: It ends the silent mismatch with a small change. An all-pipelines board is the better experience for an organization with several pipelines, but it is a feature of its own.

Refs: OPEN_ITEMS:2008 "(a) Home's 'Worth your attention → See all' opens a board without the deals Home listed ... Recommended: the press names the pipeline it opens, or opens the board on every pipeline — Jeff's call". Code: HomeTab.jsx:795 (onClick only setActiveTab('pipeline')); SalesManagerTab.jsx:1415, :1665 (setViewingRep + setActiveTab); App.jsx:848, :870 (the board shows activePipeline only).

Notes: The docs list both options without picking one. The recommendation is the drafter's, based on cost.

### Q42. Remove three unreachable UI pieces

App shell · needed before plan step 57 (Layers, Escape, popovers and draggable windows) · items: `4.8/showprompt-no-caller`, `6/handleEditUser-no-caller`, `4.3/import-preset-buttons-dead` · was draft n=80

Three pieces of UI exist with no way to reach them: a generic 'enter a name' dialog no screen calls, an 'edit member' window path nothing opens (members are edited on the Settings profile page), and two 'Import preset' buttons in Dispatch settings that do nothing and have no preset data behind them.

**Remove all three?**

- A. **Remove all three** (Recommended) — Delete the dialog and its state, the unused edit-member path, and the two dead buttons.
- B. **Keep some** — Name any you want kept or built (e.g. a real preset list).

Why: Dead UI is untested and misleads (the preset buttons look pressable); any of it can be re-added when a screen needs it.

Refs: OPEN_ITEMS:3573-3579 'The app's prompt dialog has no caller … Recommended (Jeff's call)'; OPEN_ITEMS:3722-3724 'Remove it, or give it a screen'; OPEN_ITEMS:1544-1549; code src/App.jsx:464 showPrompt (no caller), src/hooks/useUserHandlers.js:14 handleEditUser (no caller), DispatchCrewsDetail.jsx:159 and DispatchSkillsDetail.jsx:93 (buttons with no onClick)

### Q43. Draggable windows covering the task reminders

App shell · needed before plan step 57 (Layers, Escape, popovers and draggable windows) · items: `4.1/draggable-over-reminders`, `4.8/draggable-z-climb` · was draft n=81

Clicking a draggable window (like the deal window) raises it above the due-task and reminder popups, but Escape still goes to the popup now hidden underneath, so the window seems not to close.

**Keep draggable windows within a layer band that always stays below the reminder popups?**

- A. **Yes** (Recommended) — Popups always draw above any draggable window, so what has Escape is what you see.
- B. **No** — Leave the layering as it is.

Why: Recommended in the entry; it makes the top-most visible thing the one Escape closes. Cost: a reminder can cover part of a window you are working in until dismissed.

Refs: OPEN_ITEMS:814 'Recommended: the popups drawn above a band the draggables stay within … Jeff decides.'

### Q44. Desktop header Tasks and mention badges

Notifications · needed before plan step 58 (Bell, badges and the Notifications tab) · items: `4.5/desktop-header-badges`, `4.5/phone-tasks-badge-scope` · was draft n=82

**Answer with** Q45, Q46, Q47 — all four are asked by the Bell, badges and Notifications batch.

The desktop header has Tasks and mention badges built in, but the app never gives them numbers, so they never appear. The phone's bottom bar does show a Tasks badge, counting every overdue task the role can see (for an Admin, the whole org's).

**Wire the desktop badges, or remove them?**

- A. **Wire them** (Recommended) — Desktop and phone both count the member's own overdue tasks plus unassigned ones (only that rep's while Sales Manager's 'Viewing tasks for …' banner is up), and the mention count.
- B. **Remove them** — Take the unused badges out of the header; the phone badge stays as it is.

Why: One rule on both screens; it also stops an Admin's phone badge counting the whole org's overdue tasks. The mention badge is only useful once the Tasks tab's mention dot can be cleared (today it never clears; that fix is filed separately).

Refs: OPEN_ITEMS:2233-2241 'The desktop header's Tasks and mention badges … are never passed by App … Recommended: outside a slice, the badge counts the member's own and the open pool … Wire or remove the desktop badges'

### Q45. Whose deals show in the notification bell

Notifications · needed before plan step 58 (Bell, badges and the Notifications tab) · items: `4.5/bell-deal-entries-scope` · was draft n=83

**Answer with** Q44, Q46, Q47 — all four are asked by the Bell, badges and Notifications batch.

The bell's deal alerts (going stale, closing within 7 days, close date passed) go to every Admin and Dispatcher for every deal in the org; a Manager gets the org's or their reps'. Task alerts were already narrowed to their owner.

**Whose deals should alert whom in the bell?**

- A. **Own deals; Admins and Managers what they oversee; Dispatchers none** (Recommended) — Each member their own deals by owner; Managers and Admins every deal their role sees (an Admin still the whole org); Dispatchers none.
- B. **Own deals only, for everyone** — Every member, Admins included, is alerted only about deals they own.
- C. **As now** — Admins and Dispatchers get every deal's alerts.

Why: It follows the owner rule and removes Dispatchers' alerts about sales deals they do not work. It does not reduce an Admin's volume; pick 'own deals only' if the flood is the Admin's.

Refs: OPEN_ITEMS:2252-2261 'The bell's deal entries go to an Admin or Dispatcher for every deal … Recommended: decide whose deals alert whom'

### Q46. Remember dismissed task popups across reloads

Notifications · needed before plan step 58 (Bell, badges and the Notifications tab) · items: `4.5/task-popup-dismiss-memory` · was draft n=84

**Answer with** Q44, Q45, Q47 — all four are asked by the Bell, badges and Notifications batch.

Dismissing or snoozing a task popup is remembered only until the page reloads, so every reload pops everything still due again. You chose earlier that a switch to another org forgets them.

**Remember dismissals and snoozes per member and org across reloads (still forgotten on an org switch)?**

- A. **Remember across reloads** (Recommended) — Kept per member and org in the browser; an org switch still forgets.
- B. **Keep as is** — Page memory only.

Why: Re-popping on every reload teaches members to ignore the popup.

Refs: OPEN_ITEMS:2262-2265 'A task popup's dismissal or snooze lives in the page's memory only … (Jeff: "Forget on a switch")'

### Q47. Task reminders: add a setter or retire the popup

Notifications · needed before plan step 58 (Bell, badges and the Notifications tab) · items: `4.5/task-reminder-setter` · was draft n=85

**Answer with** Q44, Q45, Q46 — all four are asked by the Bell, badges and Notifications batch.

The reminder popup fires at a task's reminder time, but no screen lets anyone set a reminder any more (the old task window is gone), so it only fires for old rows. You filed it for later on 13 Oct. Related: a Technician's own tasks never pop up, though the text reaches them.

**Add a reminder field to the task rail, or retire the reminder popup?**

- A. **Add a reminder field** (Recommended) — The task rail gets a reminder date and time; the existing popup starts working again.
- B. **Retire the popup** — Remove the reminder popup; tasks alert only at their due time.
- C. **Leave filed** — Decide later.

Why: The popup machinery is built and tested; only the field to set it is missing.

Refs: OPEN_ITEMS:2242-2251 'No screen sets a task reminder (… Jeff, 13 Oct: "File it for later") … Decide: a reminder field on the task rail, or retire the popup'

### Q48. Stop a member being added at an erased address

Data protection · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.4/member-at-erased-address` · was draft n=30

Once a GDPR erasure of a person is marked complete, their records are left out of every new backup and every restore. But nothing stops an Admin from then adding a member at that same email address, or switching one back on. From then on, every backup and restore keeps the contacts, leads and customers holding that address again.

**Should the app refuse to add or reactivate a member at an address that a completed erasure covers?**

- A. **Refuse it, in words** (Recommended) — Adding, inviting or reactivating a member at a completed erasure's address, or changing a member's email to one, is refused with a sentence saying why. This mirrors how Mark complete already refuses an erasure while an active member holds the address.
- B. **Allow it, warn the Admin** — The save goes through, but says that the erased person's records will now be kept in backups.
- C. **Leave as is** — The privacy policy and the GDPR card keep naming this as an exception.

Why: An erasure is a legal promise to the person. Quietly undoing it through a member add is the kind of gap a customer's auditor would find. The cost is one check on the member saves, plus one edge case: if the erased person is later hired, an Admin has to resolve the erasure first.

Refs: OPEN_ITEMS:1964 "(c) a member added after an erasure is completed keeps every record holding the address ... Recommended, Jeff's call: users.mjs refuses to add or switch on a member at a completed erasure's address, as Mark complete refuses one already here". Code: export-dsr.mjs:46-49, :168-174 (Mark complete refused while an active member holds the address); users.mjs has no erasure check (grep: no erase/dsr read).

### Q49. Email already used by another sign-in

Members · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.2/s0296c-address-on-other-row` · was draft n=33

Suppose someone signs in and their email is already linked to a different sign-in's member record in this organization. The app finds no member record for them and lets them in anyway, as a Sales Rep who is nobody: anything they create has no owner. No such case is known today.

**Should the app stop them with a page that explains, as it does for a deactivated member?**

- A. **Stop them, say why** (Recommended) — A page like the 'access turned off' one, saying their email belongs to another sign-in here and to ask an Admin.
- B. **Let them in read-only** — They can look but cannot create anything until an Admin sorts it out.
- C. **Leave as is** — They keep using the app with no member record.

Why: Records with no owner are exactly what the ownership rules try to prevent, and the deactivated page already exists to copy. Low cost, and no known user is affected.

Refs: OPEN_ITEMS:1413 "(c) a question for Jeff: a member whose address is on another login's row has no row here ... a page that says so, as the turned-off one does, would stop them"; PLAN.md step 55. Code: users.mjs:386 (a row linked to another Clerk id is dropped), :443 ensureRosterRow → _lib.mjs:794 (returns null when the email's row has another Clerk id), :451 (answers user: null); App.jsx:1776-1785 (the turned-off page).

### Q50. Invitations: unlock Send when none went out

Members · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.8/invite-all-failed-marker` · was draft n=34

When every invitation in a batch fails, the server answers with only a list of errors, one per row. The screen cannot tell 'every row was simply invalid' from 'some may have been emailed', so to be safe it locks the Send button and asks the Admin to reload, even after a simple typo.

**Should the server mark which failed rows might still have been emailed, so the screen locks Send only then?**

- A. **Yes, mark the rows** (Recommended) — Each failed row says whether an invitation might have gone out. If none could have, the screen shows each row's reason and leaves Send usable.
- B. **Leave as is** — Send stays locked after any batch where every row failed, and the Admin reloads.

Why: It removes a confusing lockout on the most common mistake, a bad address, while keeping the protection against emailing someone twice. A small server and screen change.

Refs: OPEN_ITEMS:3246 "The invitations' all-failed 400 holds Send even when every row was simply invalid ... A server marker on the rows that may have gone would tell them apart (a decision)"; PLAN.md step 55. Code: users.mjs:960-963 (a 400 with { invited, errors } when every row failed, no top-level error); UsersDetail.jsx:229-240 (Send held).

### Q51. Title of the new-member error box

Members · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.8/member-create-title` · was draft n=35

The '+ New Rep' window shows every problem under the fixed title 'Failed to Save User'. That includes the case where the member was in fact saved and only the server's answer could not be read, so the box reads 'Failed to Save User', then 'The member was saved...'. Pressing Create again is then refused as a duplicate name.

**What should the title say?**

- A. **Title by what happened** (Recommended) — 'Not saved' when the server refused it; 'May have been saved — reload to see' when the answer proves nothing, matching the app's other save screens.
- B. **One neutral title** — A title such as 'About this member' over whatever the message says.
- C. **Keep 'Failed to Save User'** — No change.

Why: Every other save screen already separates 'not saved' from 'may have been saved', and this window is the odd one out. A change of words only.

Refs: OPEN_ITEMS:3586 "titled 'Failed to Save User' ... Low — Jeff's call on the words"; PLAN.md step 55. Code: UserModal.jsx:92 (fixed title); useUserHandlers.js:88 ('The member was saved, but its answer could not be read'), :104 (maybeSaid).

Notes: The house rule (§0.261: only the server's own refusal is 'Not saved') already points to the first option, so this mostly confirms the wording. The entry's second half (the window's unused edit path, handleEditUser) is asked separately with the dead-code batch (PLAN.md 'Questions for later' #54).

### Q52. Can members change their own email on the profile?

Members · needed before plan step 60 (Settings Users profile page) · items: `2.4/call-email-self-editable`, `4.3/profile-email-managed-wording` · was draft n=86

A member's email is their Clerk sign-in identity. The profile panel (top-right menu) lets them edit and save it, while the Settings profile page shows it read-only with 'Managed via Clerk — contact admin to change'. You listed this as a small call of yours.

**Should a member's email stay self-editable in the app?**

- A. **No, managed** (Recommended) — Shown read-only as the sign-in identity, changed through Clerk; the profile panel's field becomes read-only.
- B. **Yes** — Members may edit it; the 'Managed via Clerk' words are corrected.

Why: Email is the sign-in identity and the app matches invitations and people by it; letting the app's copy drift from Clerk's causes mismatches.

Refs: OPEN_ITEMS:495 'whether email stays self-editable on the profile'; OPEN_ITEMS:1829-1831 'The Email box says "Managed via Clerk …", while the member can change it in their own profile panel'; code src/components/layout/AppHeader.jsx:705, :732; src/Tabs/settings/people/UsersDetail.jsx:1460-1461

### Q53. Wording when a picked manager is refused

Members · needed before plan step 60 (Settings Users profile page) · items: `4.6/manager-refusal-words` · was draft n=87

On a member's profile page, if the manager you pick was removed meanwhile, the refusal reads 'That member is not in your organization — pick one from the list', which sounds like the member being edited is gone.

**Name the manager in that refusal (e.g. 'That manager is no longer in your organization — pick another')?**

- A. **Yes, name the manager** (Recommended) — The refusal says it is the picked manager that is missing.
- B. **Keep** — Leave the words.

Why: Recommended in the entry; the current words point the Admin at the wrong person.

Refs: OPEN_ITEMS:2437-2440 'The manager refusal … Recommended: a manager noun for the refusal (Jeff's call on words)'

### Q54. Territories page: Accounts and Pipeline columns

Settings · needed before plan step 61 (Settings Teams and Territories pages) · items: `4.3/territories-accounts-column` · was draft n=88

Settings → Territories shows Accounts and Pipeline columns, but they show a 0 or '—' stored when the territory was made; nothing ever counts them, so a territory reads 0 accounts however many it has.

**Count them live from the org's accounts and deals, or drop the columns?**

- A. **Count them live** (Recommended) — Count the org's live accounts (and open pipeline) in each territory when the page draws; stop storing the numbers.
- B. **Drop the columns** — Remove both until a real count is built.

Why: Recommended in the entry; a fake 0 is worse than either option.

Refs: OPEN_ITEMS:1739-1752 'Territories' ACCOUNTS column reads a stored 0 that nothing counts … Recommended: count at render the org's live accounts'; code src/Tabs/settings/people/TerritoriesDetail.jsx:74 accounts:0, pipeline:'—'

### Q55. Personal email templates for each rep

Settings · needed before plan step 65 (Settings panel saves, leave guards and refusal words) · items: `2.4/email-per-rep-templates` · was draft n=36

Today an organization has one shared library of email templates, written by Admins. Reps use them from a contact: the template opens in the rep's own mail program, already filled in. A rep cannot keep templates of their own.

**Should each member be able to keep personal email templates beside the shared ones?**

- A. **Not now, file as a feature** (Recommended) — Keep the one shared library, and look again when a customer asks.
- B. **Yes, build it** — Each member keeps their own templates, which only they can change, shown beside the organization's in the template picker.

Why: The shared library covers the common need, and there is a long fix list ahead. Personal templates add a new stored list for every member, with its own save rules. Easy to add later.

Refs: OPEN_ITEMS:523 "personal (per-rep) email templates;" (under 2.4 Decisions, 'Web leads and email'); PLAN.md step 64. Code: src/utils/emailTemplates.js:5-6 (the org library 'that Admins write and every rep uses').

Notes: No recommendation is recorded in the docs. This one is the drafter's, based on cost. It is a feature choice rather than a fix.

### Q56. Email templates on a lead

Settings · needed before plan step 65 (Settings panel saves, leave guards and refusal words) · items: `2.4/email-templates-on-lead` · was draft n=37

Email templates can only be used from a contact. A lead has an email address, but no Email button and no templates, so a rep has to copy the address into their mail program and log the email by hand.

**Should leads get the same Email button and template picker as contacts?**

- A. **Yes, same as contacts** (Recommended) — An Email button and the organization's templates on a lead, filled in from the lead's name and company, with the email logged on the lead.
- B. **Not now** — Leads stay without email actions.

Why: Emailing a new lead is the first thing a rep does with it. The template filler and the activity log's link to a lead already exist, so the cost is mostly screen work on the lead window.

Refs: OPEN_ITEMS:524 "templates on a lead;" (2.4 Decisions, 'Web leads and email'); PLAN.md step 64. Code: emailTemplates.js is used only by ContactRail.jsx and ContactsTab.jsx (plus the Settings panel); no mailto in LeadsTab.jsx or LeadModal.jsx; db/schema.ts:286 (activities.lead_id exists).

Notes: No recommendation is recorded in the docs. This one is the drafter's. It is a feature choice rather than a fix.

### Q57. Should 'Add' in settings save at once?

Settings · needed before plan step 65 (Settings panel saves, leave guards and refusal words) · items: `4.3/add-vs-commit` · was draft n=89

In Settings lists (teams, stages, types and so on), pressing Add puts the new entry in a draft that is saved when you press Save; leaving with unsaved changes asks first.

**Keep Add as a draft until Save, or make Add save immediately?**

- A. **Draft until Save** (Recommended) — As today: one Save per panel, checked against another Admin's change since you opened it.
- B. **Add saves at once** — Each Add is its own save.

Why: It matches how every settings panel guards against two Admins overwriting each other; saving on each Add multiplies those checks and their refusals.

Refs: OPEN_ITEMS:1805-1807 'Add-vs-commit … Whether Add should save at once is still open.'

### Q58. Made-up 'Most-used pain points' card

Settings · needed before plan step 66 (Sales-process settings panels) · items: `4.3/pain-points-most-used-fake` · was draft n=90

**Answer with** Q59 — both are the Pain points panel in Settings.

Settings → Pain points shows a 'Most-used pain points … across all open opportunities this quarter' card with five fixed made-up names and numbers, the same for every org.

**Drop the card, or count the org's real pain points from its deals?**

- A. **Drop the card** (Recommended) — Remove it, as earlier made-up panels were removed.
- B. **Count it** — Build a real count from each org's open deals.

Why: The earlier precedent removed made-up panels; a real count is small but optional.

Refs: OPEN_ITEMS:1594-1599 'Pain points library's "Most-used pain points" card is made up … Count the deals' pain points, or drop the card'; code src/Tabs/settings/salesProcess/PainPointsDetail.jsx:25 MOST_USED_PAIN_POINTS

### Q59. Pain points list when an org's library is empty

Settings · needed before plan step 66 (Sales-process settings panels) · items: `4.3/pain-points-empty-fallback` · was draft n=91

**Answer with** Q58 — both are the Pain points panel in Settings.

When an org's pain points library is empty, three places fall back to three different lists: Settings shows 21 names in 6 categories, the deal window offers 5 others, and the app's own default of 7 appears nowhere.

**Which one list should every screen fall back to?**

- A. **The app default's 7** (Recommended) — One product-wide default every screen uses until the org saves its own.
- B. **The Settings panel's 21** — The longer list in categories.
- C. **The deal window's 5** — The shortest list.

Why: The house rule is one product-wide default that each org's own list overrides.

Refs: OPEN_ITEMS:1586-1593 'An empty pain points library falls back to three different lists … which list is Jeff's call'

### Q60. Is an export a warning in the Audit log?

Data protection · needed before plan step 68 (Audit log, server audit rows and Security health) · items: `4.4/audit-warn-export` · was draft n=92

The Audit log highlights some actions as warnings. Its warning list names an export event that nothing writes, while real exports are logged as ordinary info.

**Should exports show as warnings in the Audit log?**

- A. **Yes, a warning** (Recommended) — The warning list names the events every export actually writes (a tab's Export, Settings → Data's Download now, Run now, scheduled runs, and downloads of their stored files), so every export is highlighted.
- B. **No** — Remove the unused name; exports stay info.

Why: An export moves an org's data out of the app, which an Admin reviewing the log will want to spot.

Refs: OPEN_ITEMS:1968 '(c) the Audit log's warn list names export.bulk … Jeff's: whether an export is a warning'; code src/Tabs/settings/audit/AuditDetail.jsx:362

## Part 4 — server checks, automations, integrations and backups

_Plan steps 70-95._

### Q61. Give the dev site its own database

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `2.3/separate-dev-prod-db` · was draft n=57

**Answer with** Q62 — the dev-database split frames every schema step: answer the database-split question first, then the name guard.

The two sites already sign people in separately: the live site (salespipelinetracker.com) uses Clerk's Production setup and the dev site (accelerep.netlify.app, and your machine) uses Clerk's Development setup, so their organizations have different ids. But both sites still read and write one Neon database. So a test on dev, a script run from your machine, a bad schema change or a demo seed can reach live data, including UKG's, which is your real work data. The recorded recommendation: the live site keeps the current database ('main'), and dev moves to its own Neon 'branch' (a separate copy of the database made at that moment). Schema changes then go to dev first and to live after.

**Should the dev site move to its own database copy before the first paying customer?**

- A. **Yes, dev on its own branch** (Recommended) — Live keeps 'main'. You create a branch in Neon and point the dev site's database setting in Netlify (and your local .env) at it. After that, every schema change is applied twice, dev first.
- B. **Keep sharing one database** — Nothing changes. Every dev test, local script and seed keeps touching the database that holds live and UKG data.

Why: This is the recommendation recorded in the docs. Sharing a database with paying customers' data is the bigger risk: the house rule today is that every schema change must be additive and nullable precisely because both sites share it. The cost: every schema change is applied twice; the rules written for one shared database are re-checked (for example the per-site switch that decides whether a site runs the scheduled jobs, and the stored backups and exports); and a branch starts as a full copy, so dev would hold a copy of the live orgs' data, UKG's included, until it is removed there (your step). The dev site's demo orgs would also stay behind as rows on live's 'main' until removed.

Refs: OPEN_ITEMS.md:376-384 "Separate the dev and prod databases ... Recommended: prod keeps main; dev moves to a Neon branch of its own"; CLAUDE.md 'Dev: accelerep.netlify.app (branch dev, Clerk pk_test_). Prod: salespipelinetracker.com (branch master)' and 'Dev and prod share one Neon main branch'; state §0.118's ship (11 Sep: salespipelinetracker.com served with the pk_live_ key) and every later prod ship record (pk_live_ ×2); memory: Require MFA on both Clerk instances since 2 Sep, the real UKG org_3Cwnblo… is the Production-instance org; netlify/functions/_jobDispatch.mjs:21 (JOBS_ENABLED per site); PLAN.md step 114; parked with it: 6/date-typed-columns (PLAN.md:2355-2356 'decide alongside separating dev and prod')

Notes: Parked to be decided alongside this: turning the date columns that are stored as text into real date columns (6/date-typed-columns). It is a type change on the shared database, which is far safer once dev has its own branch to try it on first. The entry's other before-customer steps (try a point-in-time restore, add error tracking) are work, not questions.

### Q62. Database guard against two members with one name

Before selling · needed before plan step 75 (Additive unique indexes (one schema step)) · items: `2.4/schema-users-name-unique-idx` · was draft n=61

**Answer with** Q61 — the dev-database split frames every schema step: answer the database-split question first, then the name guard.

The app refuses a second member with the same name in an org (ignoring capital letters and extra spaces), but it checks first and saves second. Two saves at the very same moment could still create a pair. A database rule (a unique index on the org plus the tidied name) would close that gap for good. On 9 Oct you said 'Record now, decide later'. No pair existed when the database was read on 11 Oct.

**Should the database itself refuse a second member with the same name in an org?**

- A. **Add it with the other unique indexes** (Recommended) — Added in the step already planned after prod ship 3 for the other additive indexes, once a read-only count shows no pairs. You run the apply step. A clash is answered with the same 'name taken' message.
- B. **Leave the check as it is** — Nothing changes. A pair can only come from two saves in the same instant, which is unlikely at today's size.

Why: The docs make no recommendation, so this one is ours. It fits a step already planned for the same kind of change, and it closes the gap for good. The cost: Postgres and the app treat a few rare kinds of space character slightly differently, so very occasionally the database could refuse a name the app's own check allows. That is answered as 'name taken'.

Refs: OPEN_ITEMS.md:440-445 "A unique index on users, on the org plus the name ... Jeff, 9 Oct: 'Record now, decide later'"; db/schema.ts:43-44 (only org+email and org+clerk unique indexes); netlify/functions/users.mjs:507, :1014, :1293 (nameRefusal read before the write); PLAN.md step 95 (unique-indexes-main-apply)

### Q63. What the AI deal explanation may read within your org

Deals and pipeline · needed before plan step 76 (AI calls, lead scoring and the recommendation log) · items: `4.2/ai-score-prompt-scope` · was draft n=8

Only the deal's own rep (or anyone, while the deal is unassigned), an Admin or a Manager can ask Claude to explain a deal's win chance. To build the explanation, the app sends Claude the names and titles of every contact on the deal or its activities, and the ten latest activities with the start of their notes. That includes contacts owned by other reps and notes they wrote. It never sends another org's data. The explanation is kept on the deal and handed back for 24 hours to anyone who may ask.

**Should the AI explanation keep reading everything on the deal, or only what the person asking may see?**

- A. **Whole deal (as now)** (Recommended) — One explanation per deal, built from all its contacts and recent notes, shared and cached for everyone who may ask.
- B. **Only what the caller sees** — Built from the caller's own and unassigned contacts and activities. A cached explanation can no longer be shared, so there are more AI calls on the org's key.
- C. **Only what the deal's rep sees** — One shared explanation built only from what the deal's own rep may read, even when a Manager asks.

Why: A rep can only ask about their own (or an unassigned) deal, so everything sent is about that deal, and one shared explanation keeps AI spend down. The cost is that another rep's contact or note on the deal can shape the wording the rep reads.

Refs: OPEN_ITEMS.md:960-966 'What the AI score's prompt may name, within an org ... Jeff decides: org-wide (as now), or the caller's read scope'; netlify/functions/ai-score.mjs:91-92 (assertOwnership), :123-130 (24-hour cache returned), :133-139 (activities by deal in org, ten latest), :148 (notes cut to 80 characters), :153-166 (contacts by id in org).

Notes: The docs give two options with no recommendation. The third option, and the fact that the cache is shared, come from reading ai-score.mjs.

### Q64. Overdue-task reminders in the Recommendation report

AI · needed before plan step 76 (AI calls, lead scoring and the recommendation log) · items: `4.5/overdue-ledger-ignored` · was draft n=93

The overdue-task reminders the hourly job sends are logged like recommendations, judged 'ignored' by default and counted against the member in their Recommendation report. Renewal notices are already left out of it.

**Leave those rows out of the report, or judge them by whether the task got completed?**

- A. **Leave them out** (Recommended) — Overdue reminders are not counted as recommendations, as renewal rows are not.
- B. **Judge by completion** — Counted as followed when the task is completed, else ignored.

Why: A reminder about one's own task is not advice to follow; leaving it out matches how renewal rows are treated.

Refs: OPEN_ITEMS:2181 'Left by §0.307 … (d) overdue-task ledger rows are judged "ignored" … judge them by completion, or leave them out as the renewal rows are'; code netlify/functions/recommendation-log.mjs:137, :148 notLike 'renewal%'

### Q65. Renewal notice recorded for someone with it turned off

Dispatch · needed before plan step 78 (Texts, digest, alert job and the server's days) · items: `4.5/renewal-ledger-pref-off` · was draft n=41

The hourly alert job finds service agreements about to expire and, at each Admin's and Manager's own alert hour (in practice their digest time, or 8:00 if they have none, since no screen sets an alert time — see Q40), emails those who have 'Agreement renewal' turned on, at most once a week per customer. For someone who has it turned off, the job still records the notice as handled for that week. If they turn it on a day later, they get no notice for that customer for up to 7 days.

**When someone has renewal notices turned off, should the job still record the notice as handled?**

- A. **Record nothing when it's off** (Recommended) — Skip those people entirely. If they turn notices on, the next run at their alert hour sends the notice.
- B. **Keep as is** — The notice is recorded as handled whether or not it was sent, so turning the setting on takes effect at the next weekly cycle for each customer.

Why: Someone who turns a notice on expects to get it. The record only stops repeat emails to that one person (the org's Slack post has its own record, and renewal records are left out of the Recommendation report), so skipping people who have it off changes nothing else. The cost is a small change to the renewal planning and its tests.

Refs: OPEN_ITEMS.md:2178 'Left by 0.311 ... (c) the renewal ledger row is written for a recipient whose preference is off — the alert decided, not sent (older; by design as written; Low)'. PLAN.md step 77 lists 'renewal pref-off' as Jeff's. Code: netlify/functions/pipeline-alerts.mjs:438-440 (mails: wantsAlert(...)), :611-622 (sendRenewal logs the row whether or not it mailed), :684 (wasRecentlyAlerted skips), :68 DEDUP_DAYS = 7.

Notes: The docs call the current behaviour 'by design as written' but record no recommendation.

### Q66. Whose 'today' counts overdue tasks in the team digest

Automations · needed before plan step 78 (Texts, digest, alert job and the server's days) · items: `4.5/team-digest-overdue-day` · was draft n=42

The team digest goes out at each Admin's or Manager's chosen local time and is recorded under their own date. But it counts each rep's overdue tasks against today's date in UTC (Greenwich time). For a US manager whose digest is set for the evening, UTC is already tomorrow, so a task due that day shows as overdue a day early. For a manager in Asia or Australia with a morning digest, UTC is still yesterday, so a task due yesterday isn't counted yet.

**Which day should the team digest use to decide a rep's task is overdue?**

- A. **The manager's day** (Recommended) — Use the same date the digest is already sent and recorded under, and the same one it uses for the quarter.
- B. **Each rep's own day** — Count each rep's overdue tasks by their own time zone. More exact for teams spread across zones, at the cost of a little more code per rep.
- C. **Keep UTC** — Leave it as is. Overdue counts can be a day off depending on where the manager is and when the digest goes. The house rule since early December says a day the server builds is a day in someone's zone, so this would stay a named exception.

Why: The digest already uses the manager's day for its record and its quarter, so this makes it agree with itself in a very small change. The cost is that a rep in another time zone may be a few hours off.

Refs: OPEN_ITEMS.md:2179 'Left by 0.310 ... (d) the Monday team digest counts each rep's overdue tasks by the run's UTC date, while its record holds the Admin's or Manager's own date — whose day counts there (the rep's or the manager's) is a choice'. PLAN.md step 77 'whose day'. Code: netlify/functions/digest.mjs:366-371 (digest time default 08:00; day = localDayOf(now, userTz)), :394 (quarter from that day), :399 (today = now.toISOString().slice(0, 10)), :417-420 (overdue is due < today). CLAUDE.md: 'a day a function builds is the day in a zone (dayInZone)' (state 0.338).

### Q67. No momentum alert for orgs with very few stages

Automations · needed before plan step 78 (Texts, digest, alert job and the server's days) · items: `4.5/momentum-few-stages` · was draft n=43

The 'momentum' alert praises a deal that is at most 14 days old and has already moved forward two or more stages. It isn't sent for deals sitting in the org's last two open stages. So an org whose pipeline has only one or two open stages never gets a momentum alert: not the email, not the Slack post, and not any 'deal gaining momentum' rule.

**Should orgs with two or fewer open stages get momentum alerts?**

- A. **Leave as is** (Recommended) — With a pipeline that short, fast movement means little. Those orgs simply get no momentum alerts.
- B. **Hold back only the last stage** — For pipelines of two or fewer open stages, skip only the final open stage, so some deals can still trigger it.
- C. **Say it beside the switch** — Keep the rule, and add a note beside the Deal momentum setting and the rule trigger that it needs at least three open stages.

Why: The docs record this as the rule working as designed: a pipeline that short has no early stages to move fast through. The cost is that those orgs never see the alert, and nothing tells them why.

Refs: OPEN_ITEMS.md:2185 'Left by 0.303 ... (d) an org with two open stages or fewer gets no momentum alert — none of its stages is short of its last two (by design of the rule; Low)'. PLAN.md step 77 'tiny-funnel momentum'. Code: netlify/functions/pipeline-alerts.mjs:362 (createdDays <= 14 && stageCount >= 2), :671-680 (skipped when the deal's stage is in commitStagesOf); src/utils/stageOrder.js:57 (the last two open stages); src/utils/automationEvents.js:62 (the rule trigger).

### Q68. Deal alert email refused by the mail service

Automations · needed before plan step 78 (Texts, digest, alert job and the server's days) · items: `4.4/alert-mail-4xx-ledger` · was draft n=45

The hourly alert job emails a rep about a stuck or silent deal, then texts them, records the alert, posts to Slack, runs the org's rules and copies the manager. If the mail service refuses the rep's email (for example a bad address, or the service saying 'too many, slow down'), nothing is recorded and every later step is skipped. The job tries again at each of the hour's four runs, and again the next day at the rep's alert hour (their digest time, or 8:00 — see Q40); while it keeps being refused, that deal's text, Slack post, rules and manager copy never go out.

**When the mail service refuses a rep's alert email, should the app record the alert and carry on with the rest?**

- A. **Record and carry on, except 'too many'** (Recommended) — A refusal is known not sent: record the alert, count it on the run, and still send the text, Slack post, rules and manager copy. A 'too many requests' refusal is still retried at the next run, since it is temporary.
- B. **Record and carry on, every refusal** — The same, for every refusal. A rep whose email was refused only because the service was busy loses that week's email for the deal.
- C. **Keep retrying** — As built now (your 23 Nov 'Send alert again'): retried four times an hour at the rep's alert hour. The rest of that alert waits until the email goes through.

Why: Your 'Send alert again' was about emails that may or may not have gone. A refusal is certain, and retrying an address the service refuses won't change the answer, while it holds back the text, Slack post and manager copy. The app today counts a 'too many' answer as a refusal too, so carving it out keeps a busy moment from costing a rep their email; the cost is one more case to build and test.

Refs: OPEN_ITEMS.md:1955 'Left by 0.348 ... (c) a rep's mail the service refuses outright (a 4xx) leaves no ledger row, so it is tried at each of the hour's four passes ... a refusal could instead be recorded as said (Jeff decides; Low)'. PLAN.md step 77 '4xx ledger'. Code: netlify/functions/pipeline-alerts.mjs:457 (mailRep throws), :473-484 (email, text, record, Slack, rules, manager copy in one try; a throw skips the rest); src/utils/sendOutcome.js:6-11 (every 4xx, a 429 included, reads 'refused').

Notes: Read in code: one refused rep email skips that alert's text, Slack post, rules and manager copy, not just the record. The entry describes only the record and the retries.

### Q69. Text alert when a Sales Rep hands a task to a teammate

Notifications · needed before plan step 78 (Texts, digest, alert job and the server's days) · items: `4.5/rep-handoff-not-texted` · was draft n=118

When an Admin or Manager assigns or reassigns a task or deal to someone, that person gets a text, if they have mention texts turned on and a phone saved. When a Sales Rep gives a task to a teammate, no text goes out, whether the rep is creating the task or editing their own. The text service only acts for someone who could save the record, and once the task is handed on the rep no longer owns it, so the request is refused. A rep giving a task to a teammate is allowed today, and you kept it that way on 14 Dec. Nothing on a task records who assigned it, so today the server cannot tell a real hand-off from a rep trying to text someone at will. Deals are not part of this: you decided on 13 Dec that a rep will no longer hand a deal to someone else. That change is still to be built.

**Should a teammate get the same text when a Sales Rep hands them a task?**

- A. **Yes, text them** (Recommended) — The server is changed so that the save handing a task on can trigger one text to the new owner. A rep still cannot text anyone at will. It needs a server change and its tests, and more texts are sent, each with a small cost.
- B. **No, keep it as now** — Only Admin and Manager hand-offs send a text. The teammate sees the task in their task list and bell, with no text.

Why: You chose to let reps hand tasks to teammates, so the person receiving one should hear about it the same way, whoever handed it on. Otherwise a texted alert means something different depending on who assigned the task. The cost is a server change that ties the text to the hand-off itself, plus the extra texts. The risk is low: the server already checks that the new owner is an active member of the org.

Refs: OPEN_ITEMS.md:2185 'Left by §0.303 … (b) a Sales Rep's handoff of a task or a deal to a teammate is never texted — mention-sms refuses the caller as not the record's owner any more (403); only an Admin's or a Manager's handoff texts (Low to Medium; nothing records who assigned a record)'; PLAN.md step 78 (line 1484). Decisions: batch-plan ANSWERS.md Q17 (reps may assign a task to any active member, as today); rep-deals ANSWERS.md Q13 A (a rep's deal names only themselves). Code read 15 Dec: netlify/functions/mention-sms.mjs:67-68 assertOwnership on the stored record, :98-103 the mention-text and phone checks; src/hooks/useTasks.js:118-119 (edit) and :149 (create) send taskAssigned; db/schema.ts tasks has assignedTo and ownerId but no assigned-by column.

Notes: For deals, Q13 A (rep-deals) already says a rep names only themselves, so in practice only tasks are affected. Not in the set or in any exclusion list.

### Q70. Should a rule's webhook be signed

Automations · needed before plan step 81 (Slack, markup and the rule engine) · items: `4.4/rule-webhook-unsigned` · was draft n=46

**Answer with** Q71 — if a rule's webhook becomes signed, each rule holds a secret the encryption answer must cover too.

An automation rule can post the record to a web address (a webhook). These posts aren't signed, so the receiving system can't prove they came from this app; anyone who learns the address could send fake ones. The separate Settings → Webhooks subscriptions are signed, and the rule editor already says so and points there. No rule in any org held a webhook when checked on 9 Dec.

**Should rule webhooks be signed like Settings → Webhooks?**

- A. **Leave unsigned, keep the note** (Recommended) — As now: the editor says the post isn't signed and points to Settings → Webhooks for signed posts.
- B. **Sign with a secret per rule** — Each rule gets a secret that's shown once and can be replaced, and every post carries a signature. This needs a place to store the secret, a screen for it and help text.
- C. **Sign with one secret per org** — All of an org's rule webhooks share one secret managed in Settings. Simpler, but one leaked secret covers every rule.

Why: The signed route already exists and the editor points to it, and no org uses rule webhooks yet. The cost is that a customer using rule webhooks can't verify where a post came from unless they switch to a subscription.

Refs: OPEN_ITEMS.md:1959 'Left by 0.346 ... (b) a rule's webhook is unsigned — HOOK_HELP says so and points to Settings → Webhooks, which signs; signing a rule's post is a design call (nit)'; same entry (d) 'no rule in any org holds a webhook'. Code: src/Tabs/settings/integrations/AutomationsDetail.jsx:61 (HOOK_HELP 'The post is not signed ...'); netlify/functions/webhooks.mjs:20, :139 (X-SPT-Signature); dispatch-automations.mjs:182-198 (headers carry no signature).

### Q71. Encrypt the webhook signing secrets

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `4.4/webhook-secret-plaintext` · was draft n=62

**Answer with** Q70 — if a rule's webhook becomes signed, each rule holds a secret the encryption answer must cover too.

Each webhook subscription has a secret the app uses to sign what it sends, so the customer's system can trust the post came from the app. That secret is stored as plain text in the database, while the audit stream's own secret is encrypted. Anyone who can read the database (or a copy of it, such as Neon's own history) could forge the app's webhook posts to that customer. The app's own backups already leave webhook subscriptions out for this reason.

**Should webhook signing secrets be encrypted the way the audit stream's are?**

- A. **Encrypt them** (Recommended) — A new column holds the encrypted secret. Every existing row (one today) is read and written back encrypted, then the old plain column is retired. A batch with a set deploy order and a database step of yours.
- B. **Leave plain text** — Nothing changes. The secret stays as readable as any other database value.

Why: The docs leave it to you with no recommendation, so this one is ours. One rule for every stored secret is easier to defend in a customer's security review, and with one subscription today the move is small. The cost is a new database column and a careful deploy order.

Refs: OPEN_ITEMS.md:1958 "(d) the signing secret is stored in plain text (webhook_subscriptions.secret) — the audit stream encrypts its own (crypto.mjs) ... (Jeff decides)"; db/schema.ts:586 (webhook_subscriptions.secret text) vs :509 ('AES-256-GCM ciphertext (crypto.mjs)'); src/utils/backupRestore.js:81 (webhookSubscriptions left out of backups: 'holds each webhook's signing secret — credentials')

### Q72. Slack turning merged values into links

Automations · needed before plan step 81 (Slack, markup and the rule engine) · items: `4.4/slack-rule-autolink`, `4.4/visitor-words-past-lead` · was draft n=49

**Answer with** Q73 — both are about how Slack shows text that came from outside; one answer for both.

When an Admin's rule posts a Slack message about the org's own records, Slack is allowed to turn text into links so the Admin's own links work. That also makes any value a merge field ({{…}}) fills into the message clickable: a contact's stored website or email address, and, after a rep converts a web-form lead into a deal (or a rule makes a task from one), the visitor's own typed name or company. So a stranger's bare web address typed into the form can become a clickable link in the org's Slack, if an Admin merged that name or company into a deal or task rule message.

**Should values merged into a rule's Slack message be kept from turning into links, and if so how?**

- A. **Accept it for now** (Recommended) — Leave as is. Merged values are usually the org's own records, and the stranger case needs an Admin to have merged a visitor's name or company into a deal or task rule message.
- B. **Plain text for every merged value** — Merged values are changed so Slack shows them as text, likely by slipping an invisible character into each address. This needs no schema change and covers the visitor's words too, but a contact's website is no longer clickable and text copied out of Slack carries the hidden character.
- C. **Mark deals and tasks from the web form** — Add an optional 'came from the web form' marker to deals (a new column on the database dev and prod share) and an id prefix to rule-made tasks, so their whole rule message is shown as typed. This covers only the visitor case, and the Admin's own links in that message stop working for those records.

Why: Both fixes cost something: invisible characters in every merged value, or a new column plus losing the Admin's links on web-form deals. The stranger case only arises when an Admin merged a visitor's words into a later deal or task message. The cost of accepting is that a bad or hostile address can show as a live link in an org's Slack until it is fixed.

Refs: OPEN_ITEMS.md:1981 'Left by 0.334 ... (g) a rule's Slack message on the org's own event auto-links a merged value ... Recommended: accept it, or escape merged values' link marks.'; OPEN_ITEMS.md:1995 'Left by 0.330 ... (a) a question for Jeff — a visitor's words still reach a rule message Slack parses, past the lead ... an additive nullable origin column on the deal ..., or an id mark on a rule-made task (`task_auto_web_…`) — Jeff's call.' PLAN.md step 77 'Slack autolink ... visitor words'. Code: src/utils/automationEvents.js:767-783 (verbatim: outside !== false; an outside event makes the whole message, the Admin's words too, verbatim); src/hooks/useOpportunities.js:206 (fromLeadId dropped before the send); netlify/functions/opportunities.mjs:472 (opportunity.created dispatched with no outside flag).

Notes: Two drafted questions merged: one fix (plain text for merged values) settles both, and the other (an origin mark) settles only the visitor case. That Slack links merged URLs and emails is the docs' reading of Slack's documentation, not tried in a workspace (OPEN_ITEMS.md:1981 'not tried'; :1997 (f)). How to keep a bare address from linking (an invisible character) is not designed yet.

### Q73. Visitor's bold, strike and code marks in Slack

Automations · needed before plan step 81 (Slack, markup and the rule engine) · items: `4.4/slack-formatting-marks` · was draft n=50

**Answer with** Q72 — both are about how Slack shows text that came from outside; one answer for both.

Showing a visitor's text exactly as typed stops Slack links and @mentions, but not formatting. A visitor's *, _, ~, backticks or a leading > still make their own words bold, struck through, quoted or code-formatted in the post. Separately, three backticks typed into a report cell end the report's code block early in Slack. Neither creates a link or mention.

**Should the app neutralise Slack formatting marks in text that came from outside, or in report cells?**

- A. **Accept it** (Recommended) — Leave as is. It only changes how the words look, never adds a link or a ping.
- B. **Break the marks** — Put an invisible character inside each formatting mark in outside text and report cells so Slack shows them literally. Text copied out of Slack would then carry that hidden character.

Why: It only affects formatting, with no link, mention or data leak, and the fix leaves invisible characters in text people copy out of Slack. The cost is that a visitor or a report cell can make a post look odd.

Refs: OPEN_ITEMS.md:1996 'Left by 0.330 ... (d) a stranger's formatting still renders ... Recommended: accept it, or break those marks in text from outside with a zero-width joiner.'; OPEN_ITEMS.md:2000 'Left by 0.329 ... (d) a typed ``` closes a report's code block: escapeMrkdwn leaves backticks ... formatting only, no mention or link (Low)'. PLAN.md step 77 'Slack ... marks'.

Notes: The docs list both choices under 'Recommended' and lean neither way; 'Accept it' is listed first.

### Q74. Email Admins and Managers on a new web lead

Automations · needed before plan step 83 (Inbound email, web form, lead intake and the one address rule) · items: `2.4/webleads-email-admins` · was draft n=39

When a visitor fills in an org's web form, the app makes an unassigned lead, posts to the org's Slack if that is switched on, and runs the org's 'lead created' rules. Nobody gets an email unless an Admin has built a rule with an address typed in its To (a rule with the To left blank never mails a web-form lead). An office that doesn't use Slack can miss new web leads.

**Should the app email the org's Admins and Managers when a new lead comes in from the web form?**

- A. **Use a rule, say so on the card** (Recommended) — Build nothing new. The web-form card in Connected apps tells the Admin to add a 'lead created' rule that emails a typed address, which already works today.
- B. **Build it, on by default** — Add a 'New web lead' email to each Admin's and Manager's Notifications settings, turned on. A burst of form posts becomes a burst of emails to every Admin and Manager.
- C. **Build it, off by default** — The same setting, but each person turns it on themselves.

Why: A rule with a typed To already reaches an Admin for every web-form lead, so this needs only one line of help text and no new sending path. The cost is that each org has to set it up itself, and nobody is told until they do.

Refs: OPEN_ITEMS.md:519 'email to Admins and Managers on a new web lead;' (section 2.4 'Web leads and email', state 0.121/0.122). PLAN.md step 77. Code: netlify/functions/lead-intake.mjs:199 (ownerId null), :214-221 (webhook, rules with { outside: true }, Slack; no email sender imported, :27-38); src/utils/automationEvents.js:326 (blank To on a web-form lead skipped); dispatch-automations.mjs:156-180 (a typed To is sent).

Notes: The docs record no recommendation; this one is the drafter's.

### Q75. Custom fields on the web form

Automations · needed before plan step 83 (Inbound email, web form, lead intake and the one address rule) · items: `2.4/webleads-custom-fields` · was draft n=40

Every org's web form asks for the same six things: first name, last name, company, email, phone and 'How can we help?'. An org can't add its own questions, such as budget or product of interest, and leads have no place to store extra answers.

**Should Admins be able to add their own fields to the web form?**

- A. **Not now** (Recommended) — Keep the six fixed fields. Visitors put anything else in the message box. Revisit when a customer asks.
- B. **Build it as its own feature** — Admins add fields on the web-form card, and the answers are stored on the lead and shown in the lead window. This needs a new optional column on leads (dev and prod share the database) plus screen work.

Why: It's a feature of its own: a new column, an editor and a place on the lead window. Nothing is broken without it. The cost is that orgs needing a qualifying question have to read it out of the message box.

Refs: OPEN_ITEMS.md:522 'custom form fields;' (section 2.4 'Web leads and email'). PLAN.md step 77. Code: src/utils/webToLead.js:32-39 INTAKE_FIELDS holds the six fields; db/schema.ts leads table has no custom-fields column (notes text, score_breakdown jsonb only).

### Q76. Imported leads trigger no rules or webhooks

Automations · needed before plan step 83 (Inbound email, web form, lead intake and the one address rule) · items: `4.5/import-leads-no-events` · was draft n=44

A lead typed into the app triggers the org's 'lead created' rules and webhook. Leads brought in by CSV import trigger neither, and nothing on the import screen or in the rule editor says so. An org whose rules assign or welcome every new lead will find imported leads skipped.

**Should imported leads trigger the 'lead created' rules and webhooks?**

- A. **No, say so on the import** (Recommended) — Keep the import quiet. The import screen and the rule editor say imported leads don't run 'lead created' rules or webhooks.
- B. **Yes, through a background job** — Each imported row fires its own event after the import, in the background. An import of 500 leads can mean 500 rule emails, tasks and webhook posts.
- C. **One summary event** — Add a single 'leads imported' event with the count, which rules and webhooks can listen for.

Why: Running every rule for every row of a large import could flood owners, leads' inboxes and outside systems, and the code notes that firing them during the import would run past its time limit. The cost is that orgs relying on 'lead created' rules have to handle imported leads by hand.

Refs: OPEN_ITEMS.md:2277 'Imported leads fire no `lead.created` webhook or automation. If that matters, it needs a batched dispatch.' PLAN.md step 77. Code: netlify/functions/leads.mjs:130-165 (bulk branch, comment 'Deliberately no lead.created webhook or automation dispatch on this path'), :208-220 (the single create dispatches both); src/components/modals/LeadImportModal.jsx and src/Tabs/settings/data/ImportDetail.jsx say nothing of rules or webhooks.

Notes: The docs record no recommendation; this one is the drafter's.

### Q77. 'Lead converted' firing again after a delete

Automations · needed before plan step 83 (Inbound email, web form, lead intake and the one address rule) · items: `4.4/lead-converted-edges` · was draft n=47

**Answer with** Q78 — both come from one entry (a lead's first conversion) and land in the same batch.

'Lead converted' rules and webhooks now fire only the first time a lead converts. The only record of that is the lead itself. If a converted lead is deleted and then put back from a backup taken before it converted, or deleted and made again with the same id, converting it again fires everything again: a second webhook, rule email and task. On 8 Dec only 2 leads in the database were converted, and no org subscribed a webhook to this event.

**Should the app keep a separate permanent record of converted leads so this event can never fire twice?**

- A. **Accept it for now** (Recommended) — Leave it. A second firing needs a delete and then a restore or re-create, which is rare. Revisit if an org relies on the event.
- B. **Keep a separate conversion record** — Record each lead's first conversion in a small new table that a delete, restore or re-create doesn't erase, and check it before firing. This is a schema addition on the database dev and prod share.

Why: It takes a delete followed by a restore or re-create to happen, and no org uses the event today. The cost is a possible duplicate webhook, email or task in that rare case.

Refs: OPEN_ITEMS.md:1962 'Left by 0.343 ... (s) a lead put back by a restore from before its conversion, or deleted and created again by id, fires `lead.converted` again — the row is the only record; a durable mark outside it is Jeff's call (Low)'; also (u). State 0.343 'What it was': '2 Converted in all ... no org subscribes to `lead.converted`'. Code: netlify/functions/leads.mjs:320-333 (the conversion claimed on the row itself); src/utils/leadConversion.js:20-22 (firstConversion reads the stored row). CLAUDE.md: a backup restore 'adds back what is missing — never overwrites'.

Notes: Edge (u), a lead whose converted date an old save cleared before 8 Dec, can't be fixed because no record of that conversion survives. A conversion table would protect only future conversions.

### Q78. A member creating a lead with the web form's id prefix

Automations · needed before plan step 83 (Inbound email, web form, lead intake and the one address rule) · items: `4.4/lead-converted-edges` · was draft n=48

**Answer with** Q77 — both come from one entry (a lead's first conversion) and land in the same batch.

The app knows a lead came from the web form only by its id, which starts with 'lead_web_'. A member's own create (through the API) or import can give a lead an id with that prefix; no screen does. Its creation runs as an ordinary lead, but when it is converted it is treated as a stranger's: a blank-To rule email on the conversion is skipped, and the rule's Slack message is shown exactly as typed, with no links. It does no harm, but 'from the web form' then stops being reliably true.

**Should a member's create or import be refused when the lead's id starts with the web form's prefix?**

- A. **Refuse it** (Recommended) — The leads create, single and import, rejects such an id with a clear message and saves nothing. Backup restores keep real web-form leads' ids as they are.
- B. **Leave it** — Accept it. The only effect is that the lead's conversion is handled more cautiously, as if it came from the form.

Why: The app makes lead ids itself (an import's start with 'lead_' and a random code), so no screen sends this prefix, and refusing it keeps 'from the web form' true. The cost is one more check and test, plus making sure a backup restore stays exempt.

Refs: OPEN_ITEMS.md:1962 'Left by 0.343 ... (t) a member can give a lead the web form's id mark — a create naming `lead_web_…` reads as the form's, which only skips more and escapes more (a refusal of such an id is Jeff's call) (nit)'; OPEN_ITEMS.md:1995 (e). Code: netlify/functions/leads.mjs:132, :169 (the id is taken from the request), :220 (create dispatched with no outside flag), :356 (conversion dispatched { outside: fromWebForm(upserted) }); src/utils/webToLead.js:20-25 (WEB_LEAD_ID, fromWebForm; 'a member's create naming an id like this one posts as the org's own, and only its Convert is read as written'); src/utils/leadImport.js:51 (import ids 'lead_' + uuid); restores go through netlify/functions/backup.mjs, not the leads create.

Notes: The docs record no recommendation; this one is the drafter's. A backup restore must stay exempt because it lands real web-form leads with their own ids.

### Q79. Two webhook events that never fire

Integrations · needed before plan step 84 (Webhooks screen, events and outbound edges) · items: `4.4/webhook-unfired-events`, `3.5/webhooks-task-overdue-never-fires`, `4.5/spiff-claimed-webhook` · was draft n=94

**Answer with** Q80 — both are Webhooks-screen calls in the same batch.

Settings → Webhooks and the API page offer 'task.overdue' and 'spiff.claimed' as events a customer can subscribe to, but the app never sends either, so a subscriber waits for nothing.

**Fire them, or take them off the list?**

- A. **Fire spiff.claimed, drop task.overdue** (Recommended) — Send spiff.claimed when a claim is made; remove task.overdue from the list for now.
- B. **Fire both** — Also send task.overdue from the hourly alert job, which would need to scan orgs with a subscription and record each task once.
- C. **Take both off** — Remove both from the list.

Why: spiff.claimed has one obvious moment (the claim's create); task.overdue would need the hourly job widened and a once-per-task record, which is more work and more risk.

Refs: OPEN_ITEMS:1958 '(c) two listed events are never fired … fire them where they happen, or take them off the list (Jeff decides)'; code src/utils/webhookSubs.js:10-20; netlify/functions/pipeline-alerts.mjs:602, :666, :721-726

Notes: The plan said task.overdue has 'no moment to fire from'. Not quite: pipeline-alerts.mjs already finds overdue tasks hourly, but only for orgs with an active task.overdue automation rule.

### Q80. Limit webhook subscriptions per org

Integrations · needed before plan step 84 (Webhooks screen, events and outbound edges) · items: `4.4/webhook-sub-cap` · was draft n=95

**Answer with** Q79 — both are Webhooks-screen calls in the same batch.

An org can add any number of webhook subscriptions, and two subscriptions to the same address are accepted, so each event is posted twice to it.

**Cap subscriptions per org and refuse an address the org already uses?**

- A. **Cap 25, refuse duplicates** (Recommended) — A 26th subscription and a repeated address are refused in words.
- B. **No limit** — Keep as is.

Why: It bounds the outbound work one org can cause and stops double deliveries; 25 is the figure the review suggested.

Refs: OPEN_ITEMS:1958 '(b) no cap on subscriptions per org, and a duplicate address is taken … a cap (say 25) … are Jeff's call'; code netlify/functions/webhooks.mjs (no count or duplicate check)

### Q81. Reopening an erasure marked Completed by mistake

Data protection · needed before plan step 86 (Settings Data: export and the Backup page) · items: `4.4/erasure-undo` · was draft n=54

Once an Admin marks a privacy erasure Completed, it can never change again (only its notes can). From then on, every new backup, every restore and every export leaves out the records holding that email address, even though marking it Completed deletes nothing from the live app. If an Admin marks the wrong request, or marks one too early, the backups quietly stop including those live records for good. This also bears on Q48: if you pick Q48's refusal and the erased person is later hired, reopening the erasure is the only way to add them as a member at that address.

**Should an Admin be able to reopen a Completed erasure, and if so, how?**

- A. **Admin may reopen, with a reason** (Recommended) — An Admin can move it back to In progress after typing why. An audit row records who, when and why, and later backups and exports include those records again. Backups taken while it was Completed stay without them.
- B. **Only on request to you** — No button. You fix a mistaken one by hand in the database when a customer asks, which is a database write by your hand each time.
- C. **Leave as is (never reopened)** — A mistake stays for good. The records stay live, but backups and exports leave them out with no way back.

Why: The docs leave this to you with no recommendation, so this one is ours. Marking Completed deletes nothing, so reopening deletes nothing either, and the audit row keeps an honest record. The cost is a small batch, plus a change to the GDPR screen's wording (which today says a completed erasure stays as it is) and to the privacy policy's Deletion paragraph.

Refs: OPEN_ITEMS.md:1964 "(e) an erasure marked Completed by mistake has no undo ... Jeff's call whether an Admin may reopen one, and how that is recorded"; src/utils/dsrRules.js:5-7 ('once it is completed it stays as it is — its notes alone may change'), :28 (ERASURE_DONE_WORDS), :33 (COMPLETE_DELETES_NOTHING); public/privacy-policy.html:590

Notes: Allowing a reopen changes a rule that came with the recommendation you accepted on 8 Dec (dsrRules.js:1-2). The privacy policy's Deletion bullet and the GDPR screen's words would change with it.

### Q82. An erased address inside a customer's address list

Data protection · needed before plan step 87 (Backup and export background jobs) · items: `4.4/erased-customer-list` · was draft n=53

When you mark a privacy erasure Completed, new backups, restores and exports leave out every record holding that email address. A Dispatch customer's contact email field can hold several addresses, for example 'gone@x.com, billing@x.com'. Today, if one of them is erased, the whole customer is left out of the backup, together with its locations and jobs, and it is counted as a record still holding the address.

**When one address in a Dispatch customer's address list is erased, should backups leave out the whole customer, or keep the customer with only that address removed?**

- A. **Keep the customer, remove the address** (Recommended) — The backup copy keeps the customer, its other addresses, locations and jobs, with the erased address cut out of the list. The customer's contact name and phone stay as stored, so if they belong to the erased person, those stay in the backup.
- B. **Keep as is (leave the whole customer out)** — Nothing to build. A restore loses that company's whole Dispatch history because one person's address was on it.

Why: The docs give both options without picking one, so this is our recommendation. An erasure is about one person, and losing a whole company's locations and jobs in a restore is a big loss that nobody would notice. The cost is a small change to the backup's erasure rule, and the contact name and phone on the customer are not touched, so they may still name the erased person.

Refs: OPEN_ITEMS.md:1964 "(b) a Dispatch customer whose contact addresses are a list naming an erased address is left out whole ... Jeff's: keep it, or clear the erased address from the list and keep the customer"; src/utils/backupRestore.js:279-295 (ERASED_FIELDS customers: contactEmail; 'a column holding a list naming an erased address puts its row out whole'); src/utils/emailAddresses.js:47-58 (fieldAddresses splits a list); db/schema.ts:1025-1033 (dispatch_customers also holds contact_name and contact_phone)

Notes: A related point the docs do not raise: a customer whose contact email is ONLY the erased address is also left out whole, with its locations and jobs, under the same rule. If you choose to keep the customer, you may want the same treatment for that case. Tell us if so.

### Q83. Restore: owner and merge links from the file

Backups and restore · needed before plan step 88 (Restore: a deal's values, links and ids) · items: `4.4/restore-owner-merged`, `4.6/restore-merged-into-id` · was draft n=96

A backup restore puts back each record's owner id, and for a merged-away account or contact the id of the record it was merged into, exactly as the file has them, even if that member or record no longer exists here. Every other link a restore puts back is checked and cleared when it names nothing in this org. In the live app a removed member's id stays on their records and reads '(former member)'; a restored merged-away record whose kept record is missing stays hidden from the lists with nothing pointing to it. A restored deal's contacts likewise keep a merged-away contact rather than the contact it was merged into, whereas a new deal saved with a merged-away contact is moved to the kept one.

**What should a restore do with these ids?**

- A. **Keep only if live, else clear and count** (Recommended) — Keep an owner or merge link only where it names a member or record of this org; otherwise clear it and say how many were cleared (the rule other restored links follow). A deal's merged-away contact is replaced by the contact it was merged into, as a new deal's is.
- B. **Owner as filed; merge links checked** — Keep owner ids as filed (read '(former member)', as live data does); clear and count only merge links naming no record, and move a deal's merged-away contact to the kept one.
- C. **Keep as filed** — As today.

Why: It is the rule the restore already applies to every other link, so nothing dangles. The cost: records owned by a removed member come back unassigned, so every Sales Rep then sees those accounts and contacts in their Mine list (unowned records are open to all reps, as in Q6), while the same records in the live app keep the removed member's id and read '(former member)'.

Refs: OPEN_ITEMS.md:2139-2143 'the restore stores Tier-1 rows' ownerId and a merged record's mergedIntoId as the file has them (decide with the restore's other questions)'; OPEN_ITEMS.md:2497-2503 (RESTORE_LINKS does not list mergedIntoId); the restore clause only of OPEN_ITEMS.md:2946-2948 'whether a restore follows a merged-away contact to its survivor, as a deal's create does, is Jeff's call'; netlify/functions/_links.mjs:224-243 RESTORE_LINKS (opportunities.contactIds checked for org, not followed); PLAN.md question 38 (same recommendation), step 88 (Restore: a deal's values, links and ids)

Notes: This answers only the restore clause at the end of the 'Contacts on this deal' entry. That panel's own fix (4.7/reports-deal-contacts-dealcommittee) is PLAN step 11 and does not wait on this question. Open build detail, not asked: whether a member the same restore brings back (inactive, no login) counts as 'a member of this org' for the owner check.

### Q84. Restore message for a member who is their own manager

Backups and restore · needed before plan step 89 (Restore: members, run limits and Dispatch coverage) · items: `4.6/restore-self-manager-words` · was draft n=97

If a restored file names a member as their own manager, the restore clears it but counts it under 'links that named no record of this organization', which is the wrong explanation.

**Count those apart with their own words (e.g. 'N members named as their own manager were cleared')?**

- A. **Yes** (Recommended) — Its own line in the restore's message.
- B. **No** — Leave the shared count.

Why: Recommended in the entry; the current words tell the Admin something untrue.

Refs: OPEN_ITEMS:2432-2436 'A member a restore's file names as their own manager … Recommended: count them apart, in their own words (Jeff's call)'

### Q85. Restore errors that can never succeed

Backups and restore · needed before plan step 89 (Restore: members, run limits and Dispatch coverage) · items: `4.7/restore-error-classes` · was draft n=98

Some database errors during a restore happen every time for that row (for example an id too large for its index, or a column the database does not have yet), but the restore tells the Admin to 'Restore the file again', which will fail the same way.

**Treat those errors as refused rows (said as such, no retry advice)?**

- A. **Yes, refused** (Recommended) — Counted and named as refused rows; no 'try again'.
- B. **No** — Keep advising a retry.

Why: A retry can never land, so 'try again' misleads the Admin.

Refs: OPEN_ITEMS:2969-2972 '54000 … or 42703 … is counted not reached and said "Restore the file again", which never lands. Whether classes 42 and 54 count as refused is Jeff's call.'

### Q86. SDK cards on the API keys page

Integrations · needed before plan step 90 (Public API, API keys panel and API docs) · items: `4.4/sdk-cards` · was draft n=99

Settings → API keys shows four 'Official SDKs' with install commands and links: npm @accelerep/sdk, 'accelerep' on PyPI and RubyGems, and github.com/accelerep/go. Nothing in the repo shows these are the product's.

**Are those packages yours? If not, what should the page show?**

- A. **Not mine: remove the cards** (Recommended) — Take the SDK cards off.
- B. **Not mine: mark as planned** — Keep them, labelled as not yet available, with no install commands or links.
- C. **Mine: keep** — They are real; leave them.

Why: If someone else owns those package names, customers following the page could install a stranger's code next to their API key.

Refs: OPEN_ITEMS:1983 '(i) the SDK cards link packages not known to be the product's … Recommended: Jeff to confirm, else take the cards off or mark them planned'; code src/Tabs/settings/integrations/ApiKeysDetail.jsx:213-218 SDK_LIST

## Part 5 — Dispatch, quotes and before selling

_Plan steps 96-114._

### Q87. May reps set a quote line's list price?

Quotes and invoices · needed before plan step 97 (Quotes server and Quotes tab) · items: `4.2/quote-price-from-catalog` · was draft n=100

The server prices each quote line from the list price the screen sends, and a product's minimum price is never enforced, so a rep can lower a line's list price at 0% discount and never trigger approval.

**Should a product line's price come from the catalog, with any lower price going through discount and approval?**

- A. **Price from catalog** (Recommended) — The server uses the product's catalog price; a lower price is a discount and follows the approval tiers.
- B. **Reps set list price** — Keep letting reps type the list price.

Why: The approval tiers exist to control discounts; an editable list price skips them entirely. Cost: a rep who needs a one-off price must use a discount (and approval if over a tier).

Refs: OPEN_ITEMS:1360-1366 'products.minPrice is never enforced … Whether reps may set a list price is Jeff's call'

### Q88. One rule for 'who made this'

Members · needed before plan step 98 (Quote PDF, email, Price Book, quote templates and invoices) · items: `4.5/stored-maker-rule`, `4.6/maker-name-stale` · was draft n=31

Records store who made them in two different ways. Quotes, deals, products, documents and schedule blocks keep the maker's name as it was at the time, so it goes out of date when the member is renamed: the quote approval card shows the old name. (The quote PDF names the deal's rep by their current name. It shows the maker's old name only when the deal names no rep.) Export schedules, GDPR requests, jobs, invoices, API keys and a few others keep a login id instead, which is not the app's own member id. And a quote template's Duplicate button stamps a made-up member, 'Bea Chen', as the maker.

**Should every 'made by' be stored as the member's app id, with their current name looked up when it is shown?**

- A. **App id, name read live** (Recommended) — One rule everywhere: store the member's id (a new optional column beside each stored name, safe on the shared database) and show their current name. Done one table per batch, quote templates first.
- B. **App id only where a login id is stored** — Fix the tables that store a login id. The tables that store a name keep it as it was at the time, as a historical label.
- C. **Leave as is** — Names keep going out of date on a rename, and the made-up template maker stays.

Why: It matches the house rule that a member is known by their app id, and the way saved reports already show their maker's current name. It also fixes the out-of-date names on quotes. The cost is one added column per table that stores a name, and a batch for each.

Refs: OPEN_ITEMS:2270 "Recommended: one rule for a stored maker — the member's app id (usr_…), its name read live where it is shown ... decided once, then a batch per table"; OPEN_ITEMS:2693 "A stored maker's name goes stale when the member is renamed"; PLAN.md step 55 and 'Questions for later' #45. Code: quotes.mjs:418, products.mjs:113, dispatch-schedule-blocks.mjs:135 (createdBy = getCallerName, a name); export-schedules.mjs:131, export-dsr.mjs:119, dispatch-jobs.mjs:505, invoices.mjs:184, api-keys.mjs:80 (createdBy = Clerk userId); QuoteTemplatesDetail.jsx:22, :1250 (CURRENT_USER 'Bea Chen' stamped on Duplicate).

Notes: PLAN.md #45 pairs this with the quote-template blocks window. Only the maker rule is asked here. PLAN keeps maker-name-stale's other tables as not-now; the recommended option orders them one batch per table, quote templates first.

### Q89. Which rep a quote's documents name

Quotes and invoices · needed before plan step 98 (Quote PDF, email, Price Book, quote templates and invoices) · items: `4.2/customer-docs-rep-rule` · was draft n=101

A quote's documents name the rep differently: the PDF names the deal's rep, the email is signed by and replies to whoever pressed Send (your 9 Nov answer), and the on-screen preview and print copy name no one.

**Should the preview and print copy name a rep, and by which rule?**

- A. **Preview and print match the PDF** (Recommended) — Preview and print name the deal's rep (the quote's maker where the deal has none), by one shared rule with the PDF; the email keeps the sender, as you chose.
- B. **Everything names the deal's rep** — The email too, which reverses your 9 Nov answer: replies would go to the deal's rep, not the sender.
- C. **Leave as is** — Each document keeps its own choice.

Why: The printed copies then match the PDF the customer receives. A customer can still see two names when one rep sends another rep's quote, since the reply should reach the sender.

Refs: OPEN_ITEMS:821 'A customer's documents name the rep by no one rule … the quote email whoever presses Send (… Jeff's 9 Nov Q3) … One helper for all four … Jeff's call when built'; code netlify/functions/quote-email.mjs:191-199 (reply-to the sender, 'Jeff, 9 Nov, Q3')

### Q90. A quote PDF that arrives after you moved on

Quotes and invoices · needed before plan step 98 (Quote PDF, email, Price Book, quote templates and invoices) · items: `4.8/quote-pdf-after-switch` · was draft n=102

If a member presses Download PDF and then opens another quote before the file arrives, the first quote's PDF still downloads (named for its own quote).

**Drop a PDF whose quote is no longer the one on screen?**

- A. **Drop it** (Recommended) — The late file is discarded silently, as other late answers are.
- B. **Keep downloading** — As today; the file is correctly named for its own quote.

Why: The house rule is that an answer for a record no longer shown changes nothing. Keeping it is harmless too, since the file is correctly named; dropping it means a member who clicked away must press again.

Refs: OPEN_ITEMS:3272 'A quote PDF landing after another quote was opened still downloads … may call for dropping the file too — Jeff's call'

### Q91. Default tax on invoices with no quote

Quotes and invoices · needed before plan step 98 (Quote PDF, email, Price Book, quote templates and invoices) · items: `3.2/invoice-default-tax-no-quote` · was draft n=103

An invoice made from a job that came from a quote takes the quote's tax rate. An invoice for a job with no quote is untaxed unless the request names a rate, even when the org has a default tax rate set.

**Should such invoices take the org's default tax rate?**

- A. **Yes, org default** (Recommended) — A job with no quote invoices at the org's default rate (still editable on the draft).
- B. **No** — Keep no tax unless named.

Why: New quotes already take the default; an invoice should not silently go out untaxed.

Refs: OPEN_ITEMS:606 'an invoice whose job came from no quote is rated 0 unless the request names a rate'; code netlify/functions/invoices.mjs:160-166, src/utils/invoices.js:339-341 (no quote → 0); sales-tax ANSWERS.md Q4 covers only an invoice from a quote

### Q92. Quote template 'Starting blocks' list is cut off

Quotes and invoices · needed before plan step 98 (Quote PDF, email, Price Book, quote templates and invoices) · items: `4.8/quote-template-blocks-clip` · was draft n=104

In a blank quote template, the 'Starting blocks' list is cut off at 260 pixels and cannot scroll, so its last blocks are hidden.

**Let the window grow to show all eight blocks?**

- A. **Let it grow** (Recommended) — Remove the height cap; the list takes about 416 px.
- B. **Keep the cap, make it scroll** — Keep the window size and give the list a working scroll.

Why: Recommended in the entry; eight short rows fit without scrolling.

Refs: OPEN_ITEMS:3485-3493 'A quote template's starting blocks are cut off at 260 px … Recommended (Jeff's call — the window grows)'

### Q93. Inactive plans and technicians still pickable

Dispatch · needed before plan step 99 (Held select values) · items: `4.4/inactive-held-choice` · was draft n=105

When a customer holds a service plan or preferred technician that has since been made inactive, the picker shows it as '(inactive)' among the live choices, so it can be picked again.

**Grey it out (shown but not pickable), or keep it pickable?**

- A. **Grey it out** (Recommended) — Shown as held, disabled, like other held values since your 'Grey them out' answer.
- B. **Keep pickable** — As today.

Why: It matches the held-value rule you chose on 2 Dec for values a list no longer offers.

Refs: OPEN_ITEMS:1927 '(c) an inactive service plan or technician a customer holds is drawn "(inactive)" as a live choice … grey it too, or keep it: Jeff's call'

### Q94. New Job pressed twice

Dispatch · needed before plan step 101 (New Job in one transaction and dispatch customers) · items: `4.8/newjob-twice-created` · was draft n=106

A New Job sent twice at the same moment writes 'Job created' twice and the second job number overwrites the first on screen. You left it filed earlier.

**Fix it in the batch that rebuilds New Job as one transaction?**

- A. **Fix it then** (Recommended) — Fixed as part of the New Job rebuild.
- B. **Leave filed** — Keep it on the list.

Why: That batch rebuilds the same create path, so the fix comes almost free.

Refs: OPEN_ITEMS:3245 '(iii) a New Job sent twice at once writes "Job created" twice … (Jeff left it filed; Low)'

### Q95. Dispatch customer name after an account merge

Dispatch · needed before plan step 101 (New Job in one transaction and dispatch customers) · items: `4.4/merged-customer-name` · was draft n=107

When two accounts merge, a dispatch customer linked to the merged-away account moves to the survivor but keeps the old account's name. A merge that would leave the survivor with two customers is already refused.

**Should a merge rename the moved customer to the survivor's name?**

- A. **Leave the name, say it** (Recommended) — The customer keeps its own name; the merge's words name the customer that moved.
- B. **Rename to survivor** — The merge renames the customer (and its Undo puts it back).

Why: A customer's name can differ from the CRM account on purpose (a billing name); saying it in the merge keeps the member informed without rewriting it.

Refs: OPEN_ITEMS:1911-1926 'A dispatch customer can stand for an account under the name of one merged into it … the data decision (rename, combine or leave) with Jeff — and whether the merge should say so'; code netlify/functions/merge.mjs:342 moves accountId only

### Q96. Editing a job from the Dispatch Queue panel

Dispatch · needed before plan step 102 (Office job writes and the Jobs editor) · items: `2.4/call-queue-panel-job-edit` · was draft n=51

In Dispatch's Queue (the list of jobs still to schedule), the selected job's panel lets you schedule it. To change the job's details you press 'Edit job →', which opens the Jobs editor. On 11 Sep you asked to edit a job's details from the Queue with a button, and this button was built in answer. Whether the panel should also let you edit details in place was filed as a small call for you and has not been answered.

**Should the Queue panel keep sending you to the Jobs editor to change a job's details, or let you edit them right there?**

- A. **Keep 'Edit job →' (one editor)** (Recommended) — Nothing changes. Every job edit goes through the Jobs editor, which already has all the safety rules for saves that come back stale or unclear.
- B. **Edit in the Queue panel too** — A second full editing form in the Queue panel. It needs its own copy of the save rules, so it is a medium batch with more to test.
- C. **Edit a few fields in place** — Only a short list (for example crew size, priority, notes) can be edited in the panel, and everything else still opens the Jobs editor. Smaller, but it adds a second place that saves a job.

Why: The docs record no recommendation, so this one is ours. With one editor there is only one set of save rules to keep correct, and the button already gets you there in one click. The cost is one extra screen change while you dispatch.

Refs: OPEN_ITEMS.md:493 "editing a job in the Queue panel (the Jobs editor is the one place today, §0.118)"; state §0.118 (Jeff, 11 Sep: "It would be helpful to edit the job's details from here via pushing a button"); src/Tabs/DispatchTab.jsx:1434-1439 ('Edit job →' calls onOpenJob)

Notes: Answering 'keep it' closes the item with nothing to build.

### Q97. One time-off save at a time

Dispatch · needed before plan step 103 (Dispatch forms, guards and the Technician view) · items: `4.4/time-off-save-lock` · was draft n=108

If a dispatcher leaves Work Schedules and comes back while a time-off save is still going out, a second save can start while the first is still unassigning jobs.

**Add a one-save-at-a-time lock to time off, with words saying a save is in progress?**

- A. **Yes** (Recommended) — A second save cannot start until the first has finished; the window says a save is in progress.
- B. **No** — Leave as is.

Why: The house rule is that a window does not start a second save while its own is out; the entry only waits on the words you would see.

Refs: OPEN_ITEMS:2170 'Time off has no one-save-at-a-time lock … A lock would need new words a member sees — Jeff's call'

### Q98. Service plans' covered work and discount

Dispatch · needed before plan step 104 (Dispatch service plans, technicians and licence levels) · items: `4.4/plan-coverage-billing` · was draft n=55

The service plan form lets you tick the job types a plan covers and set a 'Discount on uncovered work (%)'. Its hint says 'Anything else bills at the discount below.' Both are saved, but nothing in jobs or invoices reads them, so a plan customer's covered job is billed in full and gets no discount. A customer setting up plans would believe billing follows them.

**Should covered work and the plan discount actually change what a plan customer is billed?**

- A. **Say it isn't applied yet, build later** (Recommended) — For now the form says covered types and the discount are recorded but not yet applied to invoices. Billing by plan is built later as a feature. A small change.
- B. **Build plan billing now** — When the job's invoice is made, a covered job type bills at no charge and other work gets the plan's discount. A medium to large batch touching jobs, invoices and the quote-to-job path.
- C. **Leave as is** — The form keeps promising billing that does not happen.

Why: The docs record no recommendation, so this one is ours. It follows the 'honest page first' approach you chose for field-level security: the screen stops promising what the app does not do, at little cost. The cost is that plan billing stays manual until the feature is built.

Refs: OPEN_ITEMS.md:2130-2132 "Nothing reads a plan's covered job types or discount ... Jeff's call whether to build it"; src/Tabs/settings/dispatch/DispatchServicePlansDetail.jsx:160-161 (hint), :219-224 (discount field); netlify/functions/dispatch-service-plans.mjs (stored and returned only); a search of src/ and netlify/ finds coveredJobTypes/discountPercent only in that form, that function, src/utils/planLinks.js (storing the list) and src/utils/createResend.js (a number list); OPEN_ITEMS.md:631 (the honest-page precedent)

### Q99. Deleting a technician or plan still in use

Dispatch · needed before plan step 104 (Dispatch service plans, technicians and licence levels) · items: `4.4/dispatch-delete-dangling`, `4.4/plans-delete-counts` · was draft n=109

Deleting a technician (possible only through the API) leaves jobs, time off and customers pointing at them, and their scheduled jobs vanish from the day board; deleting a service plan is refused only while a customer holds it, not a job or plan visit.

**Refuse a technician delete while jobs or time off name them, and count jobs and visits in a plan delete's refusal?**

- A. **Yes, refuse** (Recommended) — Both deletes refused in words naming what still holds them.
- B. **No** — Leave as is.

Why: Recommended in the entry; it stops jobs silently disappearing from the board.

Refs: OPEN_ITEMS:2098-2107 'Deletes leave Dispatch's links dangling … Recommended: refuse a technician delete … Jeff decides.'

### Q100. Owner of companies a contact import creates

Imports · needed before plan step 106 (Importers) · items: `4.2/contact-import-company-owner` · was draft n=22

When a contact import names a company that does not exist yet, the import creates that account. Since late October the imported contacts belong to the person who ran the import, but the new company account has no owner. An unowned account shows under "Unassigned" and in every rep's Mine list, which includes unowned records.

**Who should own a company that a contact import creates?**

- A. **The importer** (Recommended) — The new account belongs to the person who ran the import, by their member id, like the contacts on it.
- B. **No one, as now** — It stays unassigned until someone claims or assigns it.
- C. **The importer, and account imports too** — Also give an account import's blank-owner rows to the importer. This reverses a deliberate rule that a blank owner on an account import stays unassigned.

Why: The contacts on the new account already belong to the importer, so the account belongs with them, and it stays out of every other rep's Mine list. The cost: an Admin importing for a rep must reassign afterwards, as they already do for the contacts.

Refs: OPEN_ITEMS.md:1215 "A new company the contact import makes has no owner" … "Jeff's call: the importer by id for the new companies too, or as it is."; code: src/components/layout/ModalLayer.jsx:519-536 (phase 1 posts new companies with no owner, "top level, no owner"); netlify/functions/accounts.mjs:264-266 ("A blank owner stays UNASSIGNED on an import"); netlify/functions/contacts.mjs:129 importerOwners

### Q101. Error tracking service before customers

Before selling · needed before plan step 111 (Error tracking and alerts) · items: `2.3/error-tracking-alerts` · was draft n=114

Before paying customers the app needs error tracking and alerts, so a failure in a function or a screen is seen by you rather than reported by a customer. Error reports can carry customer data, so whichever service is picked must be set to strip it.

**Which error-tracking service and plan should be used?**

- A. **Sentry, free tier to start** (Recommended) — A widely used tracker for React and Node functions; start on its free plan and upgrade with volume (check current pricing).
- B. **Netlify's own logs plus alerts** — No new vendor; fewer features (no browser-side error capture).
- C. **Decide later** — Leave until nearer the first customer.

Why: It covers both the browser and the functions with one tool and costs nothing to start; the batch would add scrubbing so no customer data leaves the app. Cost: a new vendor that receives error data.

Refs: OPEN_ITEMS:384 'and add error tracking and alerts'; PLAN.md later-batch Q61

Notes: No vendor is recorded in the docs; the Sentry recommendation is Claude's. Confirm current plan prices before signing up.

### Q102. Clerk member limit: buy the add-on or sell to 20

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `2.3/clerk-seats-pricing` · was draft n=56

Clerk, the sign-in service, limits how many members one organization can have. Without its B2B add-on the most is 20 members per org. With it there is no limit, at about $100 a month (Clerk's price as recorded on 1 Oct, not re-checked). An invite past the limit fails. Your live (Production) Clerk instance's default limit has not been checked yet. If it is 5, a customer's sixth invite fails, so whichever option you pick, each customer org's limit has to be checked and set in Clerk. The Seat usage page no longer shows a made-up '50 seats'. It now reads Clerk's real limit for the org.

**How should member seats be handled for the first customers?**

- A. **Buy the add-on when a customer needs it** (Recommended) — Sell to 20 members per org at first, and buy the add-on the day a signed customer needs more. No cost until then.
- B. **Buy the add-on before the first sale** — No limit from day one, at about $100 a month from now on.
- C. **Cap plans at 20 members** — The product is sold for teams of up to 20, with no add-on planned.

Why: The docs call this a pricing decision without recommending one, so this one is ours. It costs nothing until a customer needs more than 20 members, and buying the add-on is a Clerk dashboard step, not code. The risk is a large customer hitting the limit before you buy it, which the Seat usage page shows ahead of time.

Refs: OPEN_ITEMS.md:315-320 "Clerk's membership cap ... Clerk allows up to 20 without the B2B add-on, unlimited with it ($100/mo). A pricing decision"; src/Tabs/settings/people/UsersDetail.jsx:682-697 (the 50-seat cap removed in §0.168; the page reads users?seats=true); netlify/functions/users.mjs:615-621

Notes: The entry's line 'The Seat usage card says 50 seats' is out of date: UsersDetail.jsx:682-687 says §0.168 removed it. Two things remain steps for you, not questions. First, read the Production instance's default member limit (only the dev key is on this machine; at 5, a customer's sixth invite would fail). Second, set each customer org's limit in Clerk.

### Q103. Scalability targets

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `2.3/scalability-check` · was draft n=58

On 15 Oct you asked how many users the app can support, and it has not been measured. The likely limits come from its design: screens load whole lists into the browser, and each scheduled job sweeps every org within Netlify's time limit. Testing needs a target first: how many orgs, users per org, records per org and people online at once. Then every server call is mapped, and volume and load tests run on a separate test copy, never the shared database.

**What size should the app be proven to handle before selling?**

- A. **Starter: 25 orgs, 25 users, 25k records** (Recommended) — 25 orgs of up to 25 users and 25,000 records each, with 50 people online at once. Fits the first customers, re-tested as they grow. The quickest to prove.
- B. **Growth: 100 orgs, 50 users, 100k records** — 100 orgs of up to 50 users and 100,000 records each, with 250 online at once. More likely to need the big lists loaded page by page from the server first.
- C. **You name the numbers** — You give your own figures for orgs, users per org, records per org and people online at once.

Why: The docs record no target, so these figures are our suggestion, not anything measured. A modest first target can be proven soon and re-measured against real customers' sizes. The cost is a second round of tests as you grow.

Refs: OPEN_ITEMS.md:353-375 "A scalability check (Jeff, 15 Oct: 'how many users it can support'). Not measured ... The work: set targets (orgs, users per org, records per org, peak users at once)"

Notes: The entry speaks of 'the six scheduled jobs', but CLAUDE.md now counts 9 (SCHEDULED_JOBS is 9). UKG, the largest real org, holds 669 accounts. Moving to AWS or Azure was already advised against on 15 Oct and is not asked again.

### Q104. Old browser tabs saving after a deploy

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `5/deploy-version-reload` · was draft n=59

A browser tab opened before a deploy keeps running the old screens, and they send their saves to the new server code until someone reloads. An old screen can send a save in a shape the new server reads differently. Today nothing tells the server or the person that the tab is out of date. The recorded proposal: each request says which version of the page sent it, the server refuses one older than its own, and the page offers a reload.

**How should the app handle a tab opened before a deploy?**

- A. **Refuse old versions, offer reload** (Recommended) — Each request names its page version. An outdated one is refused with 'A new version is out — reload' and nothing is written. Safest, but anything typed in an old tab has to be redone after the reload.
- B. **Banner only, saves still accepted** — The page notices a new version and shows a reload banner, but old saves still go through. Nothing is ever refused, but an old screen can still write.
- C. **Leave as is** — Nothing tells anyone. Each ship keeps relying on 'reload every tab' notes.

Why: This is the docs' proposal, marked for before paying customers at the latest. Customers cannot be told to reload after each ship. The cost: the shared fetch helper and the server functions gain a version check, and work typed in a refused tab has to be re-entered or kept for re-sending.

Refs: OPEN_ITEMS.md:3596-3600 "A tab loaded before a deploy keeps the old screens ... Proposed: dbFetch sends the bundle's version; a function refuses, or answers 'reload' ... Before paying customers, at the latest" (under '5. Design questions (no action until decided)'); src/utils/storage.js:52-73 (dbFetch sends no version)

### Q105. Limit which websites may call the app's server

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `6/cors-allow-list` · was draft n=60

About 60 server functions tell browsers that any website may call them (a setting called CORS, set to '*', meaning anyone). A list of the app's own addresses exists in the code but is used by only one function. Sign-in tokens are already accepted only from the app's own five addresses, so another website cannot act as a signed-in member today. The public API and the web-form lead intake must stay open, because customers' own sites call them.

**Should the app's own functions answer only the app's own addresses?**

- A. **Leave it parked** (Recommended) — Nothing changes. Sign-in tokens already refuse other websites. Revisit if a security review or a customer asks.
- B. **Allow-list now** — Every member-facing function answers only salespipelinetracker.com, the dev site and the local addresses, while the public API and the web form stay open. One shared change across about 60 files.

Why: The docs record it as parked with no recommendation, so this one is ours. Clerk's sign-in check already gives the real protection, so an allow-list adds little for a 60-file change. The cost is that a customer's security questionnaire may flag the '*' setting, and you would need to explain it.

Refs: OPEN_ITEMS.md:3863-3866 "The old hardening backlog ... a CORS allow-list (parked)"; netlify/functions/_lib.mjs:15-31 (ALLOWED_ORIGINS, allowOrigin; used only by documents.mjs); 61 function files send Access-Control-Allow-Origin '*'; netlify/functions/auth.mjs:93-101 (authorizedParties, the same five addresses)

### Q106. What the server log records when something fails

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `4.4/server-error-body-logs` · was draft n=63

When a server function fails, it writes the database's whole error message to Netlify's function log. That message can include the values the failed save was sending, such as a member's email or a record's text, so personal data ends up in the log. This happens at 62 places in 58 functions. The recorded recommendation: log only the database's error code and the request's id.

**Should failure logs stop including the failed save's values?**

- A. **Log the code and request id only** (Recommended) — One change in the shared helper. No customer data in the logs, but there is less to go on when diagnosing a failure.
- B. **Keep the whole message** — Nothing changes. Easier debugging, but personal data stays in the function log.

Why: This is the recommendation recorded in the docs. Personal data in logs is a privacy liability once there are customers, and the fix is a one-file change (plus moving the tests that read a logged message). The cost is less detail when a failure needs diagnosing.

Refs: OPEN_ITEMS.md:1958 "(g) every other endpoint hands serverErrorBody the whole error — 62 call sites in 58 functions ... recommended: serverErrorBody logs the driver's code and the request id alone ... (Jeff decides: it changes what every function logs)"; netlify/functions/_lib.mjs:46-50 (console.error of err.message and err.stack)

### Q107. How a cancelled workspace's data is deleted

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `4.4/close-org` · was draft n=64

**Answer with** Q108, Q109 — all three come from closing a workspace; "how" first — "who" and "how long" matter once closing exists.

The privacy policy promises a cancelled account's data is deleted within 90 days, and the terms say it is kept up to 90 days for export and then deleted. Nothing in the app records that a workspace was cancelled, or deletes its records, files, audit log or backups. Its scheduled exports keep running while an Admin is still active, and its daily backups keep running.

**How should closing a workspace and deleting its data work?**

- A. **Build it in the app** (Recommended) — A workspace gets a 'cancelled' mark. Its jobs, exports and backups stop at once, and a scheduled job deletes its records, files and backups at 90 days, each step recorded. A large, careful batch.
- B. **A deletion script you run** — No in-app feature. On each cancellation you run a reviewed script that stops the workspace's schedules and deletes its data. Less to build, but a destructive step by your hand every time.
- C. **Change the policy instead** — The policy and terms stop promising deletion within 90 days. That is weaker for customers and needs your legal review.

Why: The docs call this a design call without recommending an option, so this one is ours. The policy and terms already make the promise, and deleting by hand on the shared database is exactly the kind of destructive step the house rules avoid. The cost is a large batch with its own design and review.

Refs: OPEN_ITEMS.md:1964 "(a) closing an org is not built ... nothing records that an org was cancelled, nothing deletes an org's live rows ... (Medium; a design call)"; OPEN_ITEMS.md:1963 "(a) closing an org is not built ... a cancelled org's schedules keep running while an Admin stays active"; public/privacy-policy.html:558; public/terms-and-conditions.html:621-624; db/schema.ts has no cancellation column

Notes: Split from the same entry: who may close a workspace, and how long audit logs are kept, are asked separately.

### Q108. Who may close a workspace

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `4.4/close-org` · was draft n=65

**Answer with** Q107, Q109 — all three come from closing a workspace; "how" first — "who" and "how long" matter once closing exists.

If closing a workspace is built in the app, someone has to start it, and the deletion at 90 days cannot be undone. Nothing decides today who that is. (If you choose the hand-run script instead, only you close one, and this question falls away.)

**Who may mark a workspace as cancelled?**

- A. **Only you, on the customer's written request** (Recommended) — The customer's Admin asks you, you confirm and mark it. There is no in-app button for customers.
- B. **The customer's Admin, in Settings** — An Admin presses Close workspace, with a strong confirm, a grace period to change their mind, and an audit row. Self-service, but one Admin can start the deletion of everyone's data.

Why: This is our recommendation; the docs record none. The deletion cannot be undone, and cancelling goes with billing, which is handled outside the app. A self-service button can come later. The cost is a support step of yours for each cancellation.

Refs: OPEN_ITEMS.md:1964 "(a) closing an org is not built"; OPEN_ITEMS.md:385 "New customer onboarding flow; billing integration" (no billing in the app)

### Q109. Keeping audit logs past 24 months

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `4.4/close-org` · was draft n=66

**Answer with** Q107, Q108 — all three come from closing a workspace; "how" first — "who" and "how long" matter once closing exists.

The privacy policy says 'usage logs' may be kept 'for up to 24 months'. Nothing in the app ever deletes old audit-log rows, for any workspace, so the log grows without limit and will eventually break that promise. The audit log is also each customer's own record of who did what in their workspace, and some customers expect to keep that history longer.

**How should the audit log's age limit work?**

- A. **Delete after 24 months, every workspace** (Recommended) — A nightly job removes audit rows older than 24 months and records how many it removed. A small batch. History older than two years is gone for good.
- B. **Treat it as the customer's data** — The audit log is kept while the account is active and deleted with the rest at cancellation. The policy says so plainly. Needs your legal review of the wording.
- C. **Change the period in the policy** — The policy names a different period (for example 7 years), and a nightly job enforces that one. Needs your legal review.

Why: This is our recommendation; the docs only note the promise is not met. It keeps the policy true as written with a small job, and it keeps less personal data. The cost is that a customer who needs audit history older than two years cannot get it.

Refs: OPEN_ITEMS.md:1964 "the audit log's 'up to 24 months' is not met either (nothing ages it)"; public/privacy-policy.html:559 ('Usage logs and aggregated analytics may be retained for up to 24 months'); no delete of audit_log anywhere in netlify/, src/, db/ or scripts/

Notes: The policy says 'usage logs', and the docs read that as the audit log. If you read the audit log as customer data instead, the second option fits the wording you already have for data kept while an account is active (privacy-policy.html:558).

### Q110. Parked design questions

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `5/quote-version-compare`, `5/crm-entity-numbering`, `5/equipment-share-model`, `5/planweek-greedy`, `5/email-signatures-scope`, `5/spiff-panel-mobile` · was draft n=116

Several design questions are parked with 'no action until decided': quote versions compare only the current against the previous; numbering CRM records (accounts first); modelling shared versus per-van equipment; making the week planner weigh the whole week's jobs together instead of placing them one at a time, each in the best slot still free; email signatures only on quote emails; where the SPIFF panel goes on a phone.

**Keep them all parked, or pick any to design now?**

- A. **Keep all parked** (Recommended) — No work until a customer or you raise one.
- B. **Design some now** — Name the ones to design; each becomes its own design step.

Why: None blocks selling or protects data, and the fix list ahead is long.

Refs: OPEN_ITEMS:3594-3607 '5. Design questions (no action until decided)'

## Part 6 — new features

_Plan steps 115-125._

### Q111. Which optional features to build, and when

Features · needed before plan step 115 (Feature: report schedules, prompt gaps and a Pipeline dimension) · items: `4.4/reports-pipeline-dim`, `3.5/reports-prompt-interpreter-gaps`, `4.2/quota-monthly-attainment`, `3.6/calendar-week-view`, `3.6/google-real-meetings`, `4.4/export-webhook-destination`, `3.2/invoice-pdf`, `3.2/invoice-email`, `3.5/dispatch-board-touch`, `3.5/quote-org-brand`, `4.4/activity-type-list`, `4.4/rule-mail-unsubscribe` · was draft n=110

**Answer with** Q112, Q113, Q114 — if "real Google meetings" is not chosen in the first, the three calendar questions wait.

The plan puts the optional features last, after the fixes and security work: report schedule improvements and a Reports Pipeline filter, the quota board extras, a real Calendar view and Google meetings, scheduled export by webhook, invoice PDF and email, Dispatch board drags, the quote brand look (logo, fonts), an org list of activity types, and unsubscribe on rule emails.

**Build all of them after the fourth prod ship in that order, name only some, or none for now?**

- A. **All, after prod ship 4** (Recommended) — Built in the order listed once the fixes have shipped.
- B. **Name the ones wanted** — You pick which; the rest stay filed.
- C. **None now** — All stay filed.

Why: Fault fixes and security protect paying customers first; the features then follow in a known order. Unsubscribe on rule mail may matter sooner if you plan to email leads at scale.

Refs: PLAN.md later-batch Q57; OPEN_ITEMS:2009 '(b) a question for Jeff — Reports cannot be cut to one pipeline'; OPEN_ITEMS:599-600 invoice PDF

### Q112. Who may add events to a company calendar

Calendar · needed before plan step 118 (Feature: real Google meetings) · items: `3.6/company-calendar-role-check`, `4.4/calendar-add-event` · was draft n=111

**Answer with** Q111, Q113, Q114 — if "real Google meetings" is not chosen in the first, the three calendar questions wait.

An Admin can connect a company calendar for the org (only an Admin can). When the app adds a calendar event for a member who has no calendar of their own connected, it silently falls back to that company calendar, with no role check, so the event is written into the Google account the Admin connected. This is latent: no screen calls it yet, and the app's Google permission is read-only, so Google refuses today. It matters once real meetings are built, where a meeting goes on a calendar with invitations sent.

**When a member with no calendar connected adds a meeting, whose calendar may the app write it into?**

- A. **Own calendar only** (Recommended) — No fallback: a member with no calendar connected is told to connect one, and no event is written.
- B. **Admin and Manager** — Admins and Managers fall back to the org's company calendar; everyone else needs their own.
- C. **Admin only** — Only Admins fall back to the org's company calendar; others need their own.
- D. **Any member** — As today.

Why: This departs from the batch plan's earlier recommendation (its question 58: 'Admin and Manager', because a company calendar is org-wide and Managers schedule team events). Re-reading the code changed the picture: there is no screen to post to the company calendar on purpose; what is at issue is a silent fallback when the member has no calendar of their own. With real meetings, that fallback would create the meeting, and send its invitations, from the company account the Admin connected, which neither the member nor the Admin chose. The open-items entry itself recommends the caller's own calendar only, or Admin-only. If team events on the company calendar are wanted, they are better built as a deliberate choice on screen later, where 'Admin and Manager' can be the rule. The cost: a Manager cannot put a team event on the company calendar from the app until that is built.

Refs: OPEN_ITEMS.md:748-749 'decide who may add to a company calendar: calendar-add-event falls back to it with no role check today'; OPEN_ITEMS.md:1948 '(h) … latent: the scope is calendar.readonly … Recommended, before the scope widens: the caller's own connection only, or Admin-only for the org's'; PLAN.md:2706-2710 question 58 ('Admin and Manager' recommended, 'Managers schedule team events'); PLAN.md step 118 (Feature: real Google meetings); code: netlify/functions/calendar-add-event.mjs:43-77 (personal connection, then the org's, no role read), calendar-oauth-start.mjs:82 (only an Admin connects the company calendar); no caller in src/

Notes: Ask after the optional-features question: if real Google meetings are not chosen, this waits with them.

### Q113. Google calendar picker

Calendar · needed before plan step 118 (Feature: real Google meetings) · items: `3.6/google-calendar-picker` · was draft n=112

**Answer with** Q111, Q112, Q114 — if "real Google meetings" is not chosen in the first, the three calendar questions wait.

Only a member's main Google calendar is read, up to 100 events, so meetings kept on other Google calendars do not show.

**Add a picker to choose which Google calendars are read?**

- A. **Not now, main calendar only** (Recommended) — Keep reading the main calendar; revisit after real meetings ship.
- B. **Add a picker** — Members choose their calendars.

Why: The real-meetings batch is already large; a picker can follow once it ships.

Refs: OPEN_ITEMS:750-752 'A question for Jeff: only the main (primary) Google calendar is read, 100 events at most'

### Q114. 'Log from calendar' is unfinished

Calendar · needed before plan step 118 (Feature: real Google meetings) · items: `4.1/log-from-calendar-dead` · was draft n=113

**Answer with** Q111, Q112, Q113 — if "real Google meetings" is not chosen in the first, the three calendar questions wait.

A 'Log from calendar' feature (log a meeting as an activity) has state and handlers in the app but nothing calls them.

**Wire it to the real Google meetings when that feature is built, or remove it?**

- A. **Wire it** (Recommended) — Logging a real meeting as an activity, with the meetings batch.
- B. **Remove it** — Delete the dead code.

Why: Logging real meetings is a main point of that batch.

Refs: OPEN_ITEMS:802-803 'Log from calendar is dead code … Wire it or remove it.'

## Appendix — house and tooling (no customer sees these)

_Tests, docs and repo housekeeping. One "yes to all recommendations" can answer the whole appendix._

### Q115. Fix CLAUDE.md's save-order line

Tooling · needed before plan step 7 (B7 Reports gate and slicer by member id) · items: `4.6/claudemd-persistent-data-order` · was draft n=2

CLAUDE.md, your instruction file, says data that must survive a refresh is saved to the server 'immediately after' the screen updates its own copy. Since 5 Oct the coding guide's rule has used the opposite order: save first, then update the screen's copy from what was saved, so a refused save never looks saved. Both files agree that updating only the screen is never enough.

**May I change that CLAUDE.md line to say: save to the server first, then update the screen's copy from what was saved?**

- A. **Update the line** (Recommended) — Change the one line to match the guide (save, then the copy). No code changes.
- B. **Leave it** — Keep the old wording. The guide's rule still governs the code, and the two files keep disagreeing.

Why: Every session reads CLAUDE.md at the start, and a line that disagrees with the guide invites the wrong order in new code. The change is one line of docs.

Refs: OPEN_ITEMS.md:2662-2664 'CLAUDE.md is out of date on one line ... the save, then the app's copy'; CLAUDE.md:246-247 'saved via dbFetch immediately after the local state update'; ACCELEREP_CODING_GUIDE.md:3979 (section 18b63 rule 3) 'for a screen's save the order here is the save, then the copy. Flagged to Jeff, 5 Oct.'

### Q116. Close the guard-scan blind spots as accepted

Tooling · needed before plan step 7 (B7 Reports gate and slicer by member id) · items: `4.4/guard-shape-limits-accept` · was draft n=3

Several automated guard tests scan the code for unsafe patterns: text not made safe in emails and Slack posts, unsafe links, merge fields filled twice, and text too long for its database column. Reviews found unusual ways of writing code that these scans cannot read. None of them appears in real code today, and each review recommended accepting the gap and teaching the scan a new pattern when a file first uses it.

**Should these four blind-spot entries be closed as accepted, under one standing rule: when code starts using a pattern a scan can't read, extend the scan then?**

- A. **Close as accepted** (Recommended) — Remove the four entries and record the standing rule once in the coding guide. No code changes.
- B. **Keep them filed** — Leave the four entries open as notes. No work, but the open list stays longer.
- C. **Extend the scans now** — Teach every guard every listed pattern now. A large job, for code that doesn't exist yet.

Why: No real file uses these patterns, and the scans already catch the patterns the code does use. Closing them shortens the open list. The cost is that a future file written in one of these patterns passes until someone notices and extends the scan.

Refs: OPEN_ITEMS.md:1975 Left by 0.335 (f) 'THE GUARD's scan reads the shapes this codebase writes ... Recommended: accept it'; :1987 Left by 0.334 (n) '... Recommended: accept them'; :1994 Left by 0.331 (b) '... Recommended: accept it'; :2007 Left by 0.329 (m) '... Recommended: when a file starts using one of these, extend the guard by that shape'.

Notes: Nearby guard entries have recommendations that are not 'accept', so they stay out of this decision: Left by 0.329 (k) at :2005 (flag an escape inside a script/style body or an unbuilt href) and (l) at :2006 (resolve an imported constant). Left by 0.332 (h) at :1993 recommends 'none unless a customer reports one'.

### Q117. Scoped test run: trace the files each test reads

Tooling · needed before plan step 14 (Scoped run and dev push 2 (Jeff)) · items: `6/scoped-harness-traced-reads` · was draft n=1

Before each push to dev, a shorter 'scoped' mutation run checks only what a batch touched. It works out which code files a test covers by reading the test's own text. About 52 tests build their file paths while they run, so the scoped run misses files those tests check. The full run before each prod ship still catches what it misses, so a gap can reach dev but not prod.

**Should the scoped run run each edited test once with a file tracer (a recorder of every file the test opens) and add those files to what it checks?**

- A. **Trace edited tests** (Recommended) — At the start of each scoped run, each edited test runs once with the tracer and what it reads is added. That costs a few extra minutes per run and one script change.
- B. **Leave as is** — Keep reading the test's text only, and rely on the full run before every prod ship to catch what the scoped run misses.
- C. **Full run when one is edited** — Whenever a batch edits one of the listed tests, run the full harness (about 7.5 hours) instead of the scoped one.

Why: It closes the gap where it starts. It also keeps your rule that every check an edited test covers is graded before dev, for a few minutes per run. Leaving it costs nothing now, but a missed check can reach dev until the next full run.

Refs: OPEN_ITEMS.md:3762-3803 'builds its paths at run time is read short' ... 'Recommended: mutate-scope.mjs runs each edited test once with the tracer and adds what it traced to the scope (Jeff's call)'; grep for 'trac' in scripts/_scope.mjs and scripts/mutate-scope.mjs finds nothing, so no tracer exists today.

Notes: The self-pin floor entry right after it (OPEN_ITEMS.md:3804, raise the floor in sales-links.test.mjs, also 'Jeff's call') is a separate, related decision.

### Q118. Internal test-tooling calls: take Claude's recommendation

Tooling · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.3/harness-stale-seterror-mutants`, `4.6/pin-extra-read`, `6/self-pin-floor` · was draft n=120

Three entries are marked 'Jeff's call' in the docs. They are about the automated test checks, not anything customers see. (1) Two old 'mutants' still break a line of code that was later replaced. Mutants are deliberately broken copies of code that the test harness uses to prove the tests catch faults. They are still caught, but they test code that no longer exists. (2) When a member pins a report, the server reads their row a second time. That is one extra database read per pin. Removing it would move several guarded test checks. (3) One test checks that every test file still carries its own 'this file is run' check. It fails only if it finds fewer than 33, but it finds 55 today, so up to 22 could disappear unnoticed.

**May Claude take its recommended option on these three internal test calls without asking each one: re-point the two old mutants to the code that replaced them, keep the extra read on a member's Pin, and raise that test's minimum to the number it finds?**

- A. **Yes, take the recommendations** (Recommended) — The two mutants are re-pointed, each proved caught. The Pin keeps its extra read. The minimum is raised to its count (55 today). Nothing changes for users.
- B. **Ask me each one** — Each comes back to you when its batch opens.

Why: None of the three affects what a customer sees. Each recommendation follows a house rule. A mutant that breaks code that no longer exists proves nothing. Guarded test checks are not moved without cause, and one extra read per Pin costs little. A minimum count in a test stands at what it counts.

Refs: OPEN_ITEMS.md:1642-1646 'Two older harness entries' mutants write a setter B-3c removed … Re-point them to the card's own note (Jeff's call)'; OPEN_ITEMS.md:2397-2401 'The member's own Pin reads the member's row again … Jeff's call'; OPEN_ITEMS.md:3804-3809 'The self-pin scan's floor stays seventeen with twenty pins … Jeff's call' (its numbers out of date, see notes); PLAN.md 'From Jeff: Self-pin floor; the setError re-point' and 'From Jeff: pin-extra-read' (line 1129); Questions for later #25, #55, #56; batch-plan ANSWERS.md Q3 'Its second half (re-point the two stale setError mutants) stays with "Harness scripts and test guards"'. Code read 15 Dec: scripts/mutate-import.mjs:2184-2187 and :2200-2204 (mutants writing setError, which src/Tabs/settings/integrations/ConnectedAppsDetail.jsx no longer has); netlify/functions/users.mjs:494 and :498-500 (mergeForUpdate, then a second select of the row for the pins); tests/sales-links.test.mjs:873 `pins.length >= 33`.

Notes: The critic's note that the self-pin floor 'already stands raised' is only half true. It was raised from 17 to 32 (§0.249, 7211d3f) and to 33 (§0.287, 02418fd). The OPEN_ITEMS entry's '17 with 20 pins' and ':783' are therefore stale. But the gap it describes is back: the test's own scan, replicated read-only on 15 Dec (same regex, whole-line comments dropped, only files naming mutate-import.mjs), finds 55 pins against a floor of 33. The item is not done, so it is added to this bundle rather than struck. Its OPEN_ITEMS text needs its numbers updated when it is worked. Raising a floor to its count is also a CLAUDE.md house rule ('a floor on a count of code stands at its count'). It was 'Jeff's call' only because editing sales-links.test.mjs is missed by the scoped run's static read.

### Q119. Delete three empty leftover folders

Tooling · needed before plan step 65 (Settings panel saves, leave guards and refusal words) · items: `4.8/empty-brace-folders` · was draft n=38

Three empty folders with odd names, such as 'src/{components', were created by a typing slip in March. They hold no files and git does not track them; they only clutter the project.

**May they be deleted?**

- A. **Delete all three** (Recommended) — Removes the empty folders. Nothing in the app or in git changes.
- B. **Leave them** — They stay as clutter.

Why: They are empty and untracked, so nothing can break, and the docs already recommend it.

Refs: OPEN_ITEMS:3580 "Three empty folders under src, left by a brace expansion ... Recommended: delete all three (Jeff's call)"; PLAN.md step 64. Checked on disk 15 Dec: src/{components, src/{lib,components, src/components/{modals,settings,tabs,shared} exist, 0 files in them.

Notes: Housekeeping rather than a product fix. Kept because the docs leave it to Jeff and it takes one word to answer.

### Q120. Seed approval history into the QA org

Tooling · needed before plan step 108 (Unused bindings, dead code and housekeeping) · items: `2.4/call-qa-seed-history` · was draft n=6

The script that fills the Accelerep QA test org with demo data adds quotes in their statuses but no record of anyone submitting or approving them. The Approvals cards count decisions from the last 30 days. QA's only real ones are your 2 Oct test approval, now older than that, so the cards read 'no decisions in 30 days' until someone acts in the app. This affects test data only, not customers.

**Should the QA seed write a made-up approval history into the audit log (a submission for each pending and approved quote, and a decision for each approved one)?**

- A. **No, leave it** (Recommended) — The audit log keeps only real events. When a browser check needs the cards, it submits and decides a test quote in QA, which your standing go for QA saves already allows.
- B. **Yes, dated at each seed** — Each seed run writes those history rows dated that day, so the cards show figures for 30 days after a seed. The QA audit log then shows events no one did.

Why: The audit log is a record of what members actually did, and a script writing invented rows into it weakens that, even in a demo org. A check can make real events in a minute. The cost is a short hand step whenever the Approvals cards need checking.

Refs: OPEN_ITEMS.md:497 'whether the QA seed writes a history (0.156)'; state :14634 'The QA seed writes no history (found 2 Oct, 0.156 — OPEN, Jeff decides)'; scripts/qa-seed-plan.mjs:196 'stageHistory: []', no audit rows in scripts/seed-qa-org.mjs; src/Tabs/QuotesTab.jsx:1409-1411 'no decisions in 30 days'.

Notes: The docs record no recommendation.
