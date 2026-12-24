# The second round of questions — Jeff's answers (15 Dec 2026)

To the 120 questions of docs/design/batch-plan/QUESTIONS-2.md (sent as AcceleRep-Open-Questions.docx, 15 Dec; Jeff: "I will answer all of those for you in one go"). Numbered as in QUESTIONS-2.md, not as ANSWERS.md's Q1-Q17 of 14 Dec. **Jeff, 15 Dec, answered Q1-Q120**: "Q1: Recommended", "Q2: A" … "Q17: A" — the recommended option (A) on each — but **Q7, in Jeff's own words: "Can we show both tracks? Actual and Pace?"**; then, having asked to see Q18's two options side by side, **"Q18: B"** — the house palette, not the recommended option; then **"Q19: A", "Q20: A", "Q21: A"**. Then **Q22-Q60: "A" on each but "Q55: B" and "Q58: B"** — neither the recommended option. Then **Q61-Q86: "A" on each but "Q66: B" and "Q75: B"** — neither the recommended option. Then **Q87-Q120: "A" on each but "Q91: B", "Q98: B", "Q103: B", "Q109: B" and "Q110: B"** — none of the five the recommended option. All 120 are answered; one thing is still to be named, Q110's: which design questions to take up.

## Q1 — Who sets a new deal's stage date and won date

Deals and pipeline · needed before plan step 8 (B8 Reports Performance by id) · items: `4.2/create-stage-won-date`

**On a new deal, should the server check these two dates instead of taking them as sent?**

Chosen: **A. Check, fill the gaps** — Keep a sent date only if it is a real day no later than today, otherwise use today. A deal created as Closed Won with no won date takes its stage date. The import's backdate keeps working. (Jeff: "Recommended")

Not chosen: "B. Always the server's"; "C. Leave as is".

Decides: `4.2/create-stage-won-date`.

## Q2 — Merged contacts' touches in 'Contacts on this deal'

Reports and figures · needed before plan step 11 (Reports' Contacts on this deal panel) · items: `4.7/contact-touch-standsfor`

**Should this be fixed now, in the Reports batch that reworks this panel (straight after Activity History), or left to the later batch that makes a contact merge move every link?**

Chosen: **A. Now, in the Reports panel batch** — The panel counts an activity once when it names the kept contact or any contact merged into it. Past and future merges then read right on this panel from that batch on. It adds a few lines to a batch that already rewrites this panel. (Jeff: "A")

Not chosen: "B. Later, with the contact-merge batch".

Decides: `4.7/contact-touch-standsfor`.

## Q3 — Can a rep claim a SPIFF again after rejection?

Deals and pipeline · needed before plan step 22 (SPIFF claims endpoint hardening) · items: `4.2/s0295d-rejected-claim-holds`

**What should happen after a SPIFF claim is rejected?**

Chosen: **A. Keep it (Manager deletes)** — A rejection stands. A Manager deletes it to let the rep claim again. No change. The audit log records the deletion and that the claim had been rejected. (Jeff: "A")

Not chosen: "B. Free it on rejection"; "C. Manager can reopen".

Decides: `4.2/s0295d-rejected-claim-holds`.

## Q4 — Who may read SPIFF claims (pay data)

Deals and pipeline · needed before plan step 22 (SPIFF claims endpoint hardening) · items: `4.6/dispatcher-spiff-claims`, `4.6/claims-get-every-role`

**Should SPIFF claims be narrowed to Admins, Managers and the claim's own rep?**

Chosen: **A. Narrow it** — Admin, Manager and the claim's own rep only; Dispatchers and Read-only members see none, and a rep no longer sees a teammate's claim on a deal they can read. (Jeff: "A")

Not chosen: "B. Keep today's rule".

Decides: `4.6/dispatcher-spiff-claims`, `4.6/claims-get-every-role`.

## Q5 — Owner cell for a removed member's account

Accounts · needed before plan step 29 (Rep-deals follow-ups A3: owner by id on the other screens, Mine and the former-member cell) · items: `new/former-member-assign-rep-cell`

**For such an account, should the Owner cell (and its sort) show the Assign Rep name again?**

Chosen: **A. Show the Assign Rep** — Where the owner is a removed member and no name is left, the cell and sort show the Assign Rep; the export keeps Owner and Assign Rep as separate columns. (Jeff: "A")

Not chosen: "B. Keep 'A former member'".

Decides: `new/former-member-assign-rep-cell`.

## Q6 — Owner for UKG's 238 contacts left by a removed member

Data protection · needed before plan step 41 (Data writes by Jeff's hand (real UKG and demo orgs) (Jeff)) · items: `1.8/ukg-contacts-removed-owner`

**What should happen to these 238 contacts?**

Chosen: **A. Give them to one member you name** — You name the member. Claude prepares the change and a read-only count to run just before it. You run the write yourself. The contacts then show as that member's, in their Mine list and figures, and they can see them even as a Sales Rep. (Jeff: "A")

Not chosen: "B. Make them unassigned"; "C. Leave them as they are".

Decides: `1.8/ukg-contacts-removed-owner`.

## Q7 — Monday digest quota pacing

Reports and figures · needed before plan step 32 (Figures follow-ups: quota pace, digest copies, Commit) · items: `4.4/digest-attainment-pace`, `4.2/quota-health-pacing`

**Should the digest's quota figure be measured against the part of the quarter that has passed (paced), or keep the raw figure and say 'to date'?**

Chosen: **Jeff's own answer — both tracks, Actual and Pace** (Jeff: "Can we show both tracks? Actual and Pace?")

Offered: "A. Pace it (Recommended)"; "B. Say 'to date'".

Build reading (Claude's, 15 Dec — Jeff to correct before plan step 32 is built): wherever a rep's quarter attainment shows (the Monday team digest and Sales Manager), both figures show side by side — Actual, the wins so far against the whole quarter's quota (today's figure, `quarterAttainment`), and Pace, the wins against the share of the quarter gone, by one pace rule shared by the digest and Sales Manager (option A's rule). The "needs attention" warning and Sales Manager's health score are judged by Pace, so the first Mondays of a quarter raise no false alarm — the point of A — while Actual stays in view.

**Asked again before the build, 19 Dec** (the questions stated the reading above; Jeff picked each recommended answer): a rep with no wins is 0% of pace from day one — "First 14 days (Recommended)": Pace shows but counts against no one until day 15. Below half of pace — ""Behind pace" (Recommended)" as the best label, the points unchanged. A stuck deal, which the two places counted differently — "14+ days in one stage (Recommended)". Commit — "One figure on both (Recommended)": the typed figure, else closed plus open commit deals closing this quarter, marked "est."; a rep sees on Home the figure their Manager typed. Built in §0.370.

Decides: `4.4/digest-attainment-pace`, `4.2/quota-health-pacing`.

## Q8 — One person shown twice on a deal

Deals and pipeline · needed before plan step 34 (Deal window fixes and its stale save) · items: `4.2/person-shown-twice`

**Should the app pair the newest names with the ids by their position, so the person shows once, at the risk of sometimes showing the wrong name?**

Chosen: **A. Keep it, never guess** — Leave it as is: sometimes one person shows twice, but never under someone else's name. (Jeff: "A")

Not chosen: "B. Pair by position".

Decides: `4.2/person-shown-twice`.

## Q9 — Saves from a screen opened before someone else's change

Deals and pipeline · needed before plan step 34 (Deal window fixes and its stale save) · items: `4.2/stale-screen-approach`, `4.2/stale-deal-window`, `4.2/stale-account-rail`, `4.2/stale-contact-rail`

**How should these screens save: send only the fields the member changed, or have the server refuse a save made from an out-of-date copy?**

Chosen: **A. Send only what changed** — Each screen sends just the fields the member edited, as Dispatch, the Price Book and links already do; no schema change. Two people editing the same field: the later save wins. (Jeff: "A")

Not chosen: "B. Server stale check".

Decides: `4.2/stale-screen-approach`, `4.2/stale-deal-window`, `4.2/stale-account-rail`, `4.2/stale-contact-rail`.

## Q10 — Member saves write only what changed

Members · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.6/member-field-level-write`

**Should member saves change only the fields they name, as quota and forecast saves already do, closing all of these at once?**

Chosen: **A. Yes, in the Members server batch** — Each save writes only its own fields, merged on the server at the moment of writing. About 20 harness entries and a few test checks change with it. (Jeff: "A")

Not chosen: "B. Only protect pins and access"; "C. Not now".

Decides: `4.6/member-field-level-write`.

## Q11 — Lead convert when the company has no saved account

Deals and pipeline · needed before plan step 35 (Leads tab and lead requests) · items: `4.2/convert-account-typed`

**Should the convert offer to create the account from the typed company name?**

Chosen: **A. Offer Create** — Where no saved account has the name, the convert offers Create with the typed company name, and the deal links to the new account. (Jeff: "A")

Not chosen: "B. Keep refusing".

Decides: `4.2/convert-account-typed`.

## Q12 — Pipeline header when a closed stage is filtered

Deals and pipeline · needed before plan step 38 (Pipeline tab follow-ups, board drags and the selection rule) · items: `2.4/call-header-open-deals-won-only`

**What should the header say when the filter shows closed deals?**

Chosen: **A. Describe what is shown** — Count and total the deals in view and name them, for example '6 won deals · $1.0M won'. Unchanged when only open deals show. (Jeff: "A")

Not chosen: "B. Keep open count, add shown"; "C. Leave as is".

Decides: `2.4/call-header-open-deals-won-only`.

## Q13 — A Closed Lost column on Funnel and Kanban

Deals and pipeline · needed before plan step 38 (Pipeline tab follow-ups, board drags and the selection rule) · items: `2.4/call-closed-lost-column`

**Should Funnel and Kanban show Closed Lost deals?**

Chosen: **A. Column only when filtered** — Draw a Closed Lost column only when the Stage filter includes Closed Lost. The everyday board stays as it is. (Jeff: "A")

Not chosen: "B. Say where they are"; "C. Always a column"; "D. Leave as is".

Decides: `2.4/call-closed-lost-column`.

## Q14 — Dragging deals on the board by touch

Deals and pipeline · needed before plan step 38 (Pipeline tab follow-ups, board drags and the selection rule) · items: `4.2/kanban-touch-drag`

**How should a finger start dragging a card instead of scrolling the board?**

Chosen: **A. Long press** — Hold a card about half a second, then drag. A quick swipe still scrolls. Common on touch boards. (Jeff: "A")

Not chosen: "B. Move threshold"; "C. Drag handle"; "D. No touch drag".

Decides: `4.2/kanban-touch-drag`.

## Q15 — Confirm the two edges of the board-drop rule

Deals and pipeline · needed before plan step 38 (Pipeline tab follow-ups, board drags and the selection rule) · items: `4.2/0.312-a-drop-edges-confirm`

**Keep both of those edges as built?**

Chosen: **A. Keep both** — Above the board cancels; over a popup or window is refused. (Jeff: "A")

Not chosen: "B. Change one".

Decides: `4.2/0.312-a-drop-edges-confirm`.

## Q16 — Pipeline List view's header never sticks

Deals and pipeline · needed before plan step 38 (Pipeline tab follow-ups, board drags and the selection rule) · items: `4.8/pipeline-list-sticky-header`

**Fix it by giving the list its own scrolling area, or by sticking the header to the top of the page?**

Chosen: **A. List scrolls in its own box** — Bound the list's height so the table scrolls under its header inside the card. (Jeff: "A")

Not chosen: "B. Header sticks to the page".

Decides: `4.8/pipeline-list-sticky-header`.

## Q17 — Pipeline settings that do nothing

Settings · needed before plan step 39 (Settings Pipelines, stage saves and stage colours) · items: `4.2/s0297b-pipeline-stages-rules`, `4.2/s0302b-pipeline-stages-rename`, `4.3/assignment-rules-team-name-rename`

**Take these two out, or build them so they work?**

Chosen: **A. Take them out** — Remove the per-pipeline stage lists and the team-to-pipeline card; every pipeline uses the org's stage list. Territory rules untouched. (Jeff: "A")

Not chosen: "B. Build them".

Decides: `4.2/s0297b-pipeline-stages-rules`, `4.2/s0302b-pipeline-stages-rename`, `4.3/assignment-rules-team-name-rename`.

## Q18 — Stage pill and avatar colours

Settings · needed before plan step 39 (Settings Pipelines, stage saves and stage colours) · items: `2.4/call-stage-avatar-palettes`, `4.2/s0299e-stage-colour-by-name`

**Keep today's stage and avatar colours, or move both to the house style's palette?**

Chosen: **B. Move to the house palette** — Stage pills and avatars take the warm-stone style's own set; members see new colours. (Jeff: "B"; not the recommended option)

Not chosen: "A. Keep today's colours (Recommended)".

Build reading (Claude's, 15 Dec — as drawn in the side-by-side Jeff chose from; Jeff to correct before plan step 39 is built): a stage pill is the house pill — a coloured dot and dark text (`T.ink`) on the surface, with a hairline border — since the house stage colours (`T.stages`, src/tokens.js) are accents, too light for text (Qualification's `#c8a978` on the surface); the colours are given out by the stage's place in the org's list (the by-place fix, planned either way), Closed Won and Closed Lost keeping theirs; the avatars take the set Settings already draws (`AVATAR_COLORS`, src/Tabs/settings/shared/ui.jsx), in place of the deal notes popover's bright set (ModalLayer.jsx). Open at the build: `T.stages` holds six distinct open-stage colours (its nine open names share them — Discovery and Evaluation (Demo) one, Negotiation and Negotiation/Review one, Contracts and Closing one), so a list of more stages than distinct colours repeats one — the build names how.

Decides: `2.4/call-stage-avatar-palettes`, `4.2/s0299e-stage-colour-by-name`.

## Q19 — Who may merge records

Merges · needed before plan step 44 (Account rail, its stale save and twin account names) · items: `4.7/manager-merge-api-no-screen`

**Who should be able to merge records and undo merges?**

Chosen: **A. Admins only** — The server refuses a Manager's merge or undo, so it matches the screens. Nothing on screen changes. (Jeff: "A")

Not chosen: "B. Admins and Managers, with a screen"; "C. Leave as is".

Decides: `4.7/manager-merge-api-no-screen`.

## Q20 — How far a Manager's edits reach

Members · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.6/manager-writes-any-profile`, `4.6/sec-manager-team-writes`

**Should a Manager's edits stay organization-wide, or be limited to the reps on their own team?**

Chosen: **A. Keep org-wide, record it as decided** — Nothing changes. The two open entries close as a deliberate choice, to be looked at again when 'who a Manager manages' is built properly. (Jeff: "A")

Not chosen: "B. Limit member edits to their team"; "C. Limit every edit to their team".

Decides: `4.6/manager-writes-any-profile`, `4.6/sec-manager-team-writes`.

## Q21 — Should Managers change any settings?

Settings · needed before plan step 62 (settings.mjs keys, checks and percents) · items: `3.4/manager-settings-permissions`

**Keep Settings Admin-only, or let Managers change some settings?**

Chosen: **A. Admin-only** — As today; the design stays parked. (Jeff: "A")

Not chosen: "B. Managers some".

Decides: `3.4/manager-settings-permissions`.

## Q22 — Refuse new duplicate account names

Accounts and merges · needed before plan step 44 (Account rail, its stale save and twin account names) · items: `4.6/accounts-post-dup-name`, `4.8/twins-picker-create`, `4.8/twins-rename`, `new/import-dup-name-server`

**Should creating or renaming an account to a name another live account in the org already has (ignoring case) be refused?**

Chosen: **A. Refuse new duplicates** — Creates, renames, the picker and imports are refused in words saying an account of that name exists; existing pairs are left alone. (Jeff: "A")

Not chosen: "B. Allow duplicates".

Decides: `4.6/accounts-post-dup-name`, `4.8/twins-picker-create`, `4.8/twins-rename`, `new/import-dup-name-server`.

## Q23 — Imports and accounts another rep owns

Imports · needed before plan step 106 (Importers) · items: `4.8/twins-import`

**What should a rep's import do with a name that only another rep's account has?**

Chosen: **A. Refuse the row in words** — The row is refused with words such as "An account of this name exists that you can't open — ask an Admin". No twin is made. The rep learns only that such an account exists. (Jeff: "A")

Not chosen: "B. Link to the hidden account"; "C. Leave as is"; "D. Keep deferring".

Decides: `4.8/twins-import`.

## Q24 — Telling same-name accounts apart in merge messages

Accounts and merges · needed before plan step 44 (Account rail, its stale save and twin account names) · items: `4.2/merge-summary-names`, `4.2/merge-refusal-twin-sites`

**Tag the pair apart in both messages?**

Chosen: **A. Yes: card tags, plus owner for twin sites** — The summary uses the merge cards' survivor/archive tags; twin sites in a refusal are told apart by their owner (or a number where the owner matches too). (Jeff: "A")

Not chosen: "B. Summary only"; "C. No".

Decides: `4.2/merge-summary-names`, `4.2/merge-refusal-twin-sites`.

## Q25 — Undo of a record that links a deleted record

Deletes and Undo · needed before plan step 51 (Tasks and activities: QuickLog, rail, endpoints and Undo) · items: `4.2/undo-refused-deleted-link`

**What should Undo do when the record links to something that is gone?**

Chosen: **A. Restore it and drop the dead link** — The server brings the record back and removes only the link to the deleted record, as a backup restore already does. A contacts Undo goes as one request. (Jeff: "A")

Not chosen: "B. Keep refusing".

Decides: `4.2/undo-refused-deleted-link`.

## Q26 — Wording when a linked record was deleted

Deletes and Undo · needed before plan step 45 (Merged-away rails and lookups) · items: `4.2/link-refusal-words`

**Change the words on these saves?**

Chosen: **A. Use the recommended words** — "That account is no longer in your organization — remove it (×), or pick one from the list.", with the message naming the field. Where the screen picked the record itself: "… is no longer in your organization — reload Dispatch and try again." on Dispatch, and "… — reload and try again." in the claim window, the rule window and New version. The deals screens get the same words. (Jeff: "A")

Not chosen: "B. Keep the current words".

Decides: `4.2/link-refusal-words`.

## Q27 — Merge Undo and deals linked only by name

Merges · needed before plan step 50 (Merge Undo races and D22 edges) · items: `4.7/undo-name-only-deal-second-shape`

**Close this as accepted, or fix it?**

Chosen: **A. Accept and close** — Such deals keep the name they had before the merge, as they do now. The entry is removed. (Jeff: "A")

Not chosen: "B. Fix it from now on".

Decides: `4.7/undo-name-only-deal-second-shape`.

## Q28 — A hand-made 'restore' save on an account

Deletes and Undo · needed before plan step 46 (Account deletes and Undo) · items: `4.2/d22-forged-restore-parent`

**Keep this, or add a server-side marker that only a delete sets?**

Chosen: **A. Keep** — No change. Only an Admin's hand-made request can do it. (Jeff: "A")

Not chosen: "B. Add a 'lifted by a delete' marker".

Decides: `4.2/d22-forged-restore-parent`.

## Q29 — Leftover edge cases of the 'no deals on a site' rule

Deals and pipeline · needed before plan step 50 (Merge Undo races and D22 edges) · items: `4.2/d22-other-edges-keep`

**Accept these seven edge cases as they are?**

Chosen: **A. Keep all** — No code change. Each case stays recorded and is fixed by hand where it appears: in the deal window, pick the right row in Account. (Jeff: "A")

Not chosen: "B. Name the ones to fix".

Decides: `4.2/d22-other-edges-keep`.

## Q30 — Delete's Undo when the parent is gone

Deletes and Undo · needed before plan step 46 (Account deletes and Undo) · items: `4.2/undo-parent-gone-keep`

**Keep refusing the Undo in that case?**

Chosen: **A. Keep the refusal** — No change. The message says why, and nothing is put back in the wrong place. (Jeff: "A")

Not chosen: "B. Put it back at the top level instead".

Decides: `4.2/undo-parent-gone-keep`.

## Q31 — Delete's Undo and re-labelled old sub-accounts

Deletes and Undo · needed before plan step 46 (Account deletes and Undo) · items: `4.2/undo-refitted-tiers`

**Keep this as it is?**

Chosen: **A. Keep** — No change. The entry is closed as accepted. (Jeff: "A")

Not chosen: "B. Fix it".

Decides: `4.2/undo-refitted-tiers`.

## Q32 — Past merges: only the latest 50

Merges · needed before plan step 47 (Contact merge moves every link) · items: `4.7/past-merges-no-paging`

**Should Past merges let you reach merges older than the latest 50?**

Chosen: **A. Keep the latest 50** — No change. The screen already says it shows only the latest ones. (Jeff: "A")

Not chosen: "B. Add a 'Show older' button"; "C. Add a search by record name".

Decides: `4.7/past-merges-no-paging`.

## Q33 — Keep the other merge-Undo defaults built in October

Merges · needed before plan step 47 (Contact merge moves every link) · items: `2.4/s0207-defaults-veto`

**Apart from the 50-merge limit, do you keep all of these defaults, or veto any?**

Chosen: **A. Keep them all** — Claude marks them accepted. Nothing in the app changes. The 50-merge limit is settled by its own question. (Jeff: "A")

Not chosen: "B. Veto some".

Decides: `2.4/s0207-defaults-veto`.

## Q34 — Contact duplicate scan says 'safe to merge'

Merges · needed before plan step 47 (Contact merge moves every link) · items: `4.2/contact-scan-safe-to-merge`

**Should the contact scan stop calling its matches safe?**

Chosen: **A. Reword and match by account link** — The words become something like "Likely the same person — review each pair before merging.", and 'same company' means the same linked account where both contacts have one. (Jeff: "A")

Not chosen: "B. Reword only"; "C. Leave as is".

Decides: `4.2/contact-scan-safe-to-merge`.

## Q35 — Document links naming records the viewer cannot open

Documents · needed before plan step 49 (Documents and what a merge moves (with the document_links index)) · items: `4.6/document-links-withheld`

**What should a document show for a linked record the viewer cannot open?**

Chosen: **A. Hide CRM names from Technicians only** — A Technician gets each such link as "A deal you can't open" (or account, contact and so on), with no name or id. Reps and Read-only users keep the stored name, as the rest of the app shows it. (Jeff: "A")

Not chosen: "B. Hide from everyone who can't open it"; "C. Leave as is".

Decides: `4.6/document-links-withheld`.

## Q36 — Web form token shown to every member

Data protection · needed before plan step 62 (settings.mjs keys, checks and percents) · items: `4.6/settings-get-webform-token`

**Who should receive the web form token?**

Chosen: **A. Admins only** — Other roles get the form's settings without the token, the way the Slack webhook address is already hidden from non-Admins. No screen they use reads it. (Jeff: "A")

Not chosen: "B. Everyone, as now".

Decides: `4.6/settings-get-webform-token`.

## Q37 — What a Technician's phone receives of a job's money

Dispatch · needed before plan step 92 (Security sweep: Dispatch, products, saved reports) · items: `4.6/technician-job-money`

**Should the server leave the money and the customer-private fields out of what a Technician receives?**

Chosen: **A. Leave out money and private fields** — For a Technician, the server leaves out the invoice, costs, line prices, PO number, status-page link and notice list, plus a plan's price. They still get each line's description and quantity. This matches the Invoices rule and is a small server batch. (Jeff: "A")

Not chosen: "B. Leave out all but line prices"; "C. Leave as is".

Decides: `4.6/technician-job-money`.

## Q38 — Sent invoices on an account merge

Accounts and merges · needed before plan step 49 (Documents and what a merge moves (with the document_links index)) · items: `4.7/merge-document-links-invoice`

**Should an account merge move invoices that are past draft too?**

Chosen: **A. No, leave them** — Draft invoices move; sent or paid ones stay on the old account and the merge's words count them. (Jeff: "A")

Not chosen: "B. Yes, move all".

Decides: `4.7/merge-document-links-invoice`.

## Q39 — @mention matching

Deals and pipeline · needed before plan step 52 (Typed lists cut and ranked, and search field keys) · items: `4.8/mention-match`

**Keep start-of-name matching, or match any word of the name ('@smi' finds Ann Smith)?**

Chosen: **A. Keep start-of-name** — As today. (Jeff: "A")

Not chosen: "B. Any word, ranked".

Decides: `4.8/mention-match`.

## Q40 — Pipeline alerts: own time or the digest time

Members · needed before plan step 56 (App shell: profile panel, loads and org switch) · items: `4.5/unwritten-profile-keys`, `4.4/unwritten-profile-keys`

**Should members get their own time for pipeline alerts, or should alerts simply follow the digest time?**

Chosen: **A. Follow the digest time, say so** — Remove the unused alert-time read, and have the notification settings say that pipeline alerts arrive at your digest time. Nothing changes for anyone today. (Jeff: "A")

Not chosen: "B. Add an alert-time setting"; "C. Leave as is".

Decides: `4.5/unwritten-profile-keys`, `4.4/unwritten-profile-keys`.

## Q41 — 'See all' and 'Their pipeline' miss other pipelines

Deals and pipeline · needed before plan step 56 (App shell: profile panel, loads and org switch) · items: `4.4/see-all-pipeline`

**What should these buttons open?**

Chosen: **A. Name the pipeline, say what is elsewhere** — The button opens the current pipeline and names it, and Home adds a line such as '2 of these are in another pipeline'. No new board view. (Jeff: "A")

Not chosen: "B. Open the board on every pipeline"; "C. Leave as is".

Decides: `4.4/see-all-pipeline`.

## Q42 — Remove three unreachable UI pieces

App shell · needed before plan step 57 (Layers, Escape, popovers and draggable windows) · items: `4.8/showprompt-no-caller`, `6/handleEditUser-no-caller`, `4.3/import-preset-buttons-dead`

**Remove all three?**

Chosen: **A. Remove all three** — Delete the dialog and its state, the unused edit-member path, and the two dead buttons. (Jeff: "A")

Not chosen: "B. Keep some".

Decides: `4.8/showprompt-no-caller`, `6/handleEditUser-no-caller`, `4.3/import-preset-buttons-dead`.

## Q43 — Draggable windows covering the task reminders

App shell · needed before plan step 57 (Layers, Escape, popovers and draggable windows) · items: `4.1/draggable-over-reminders`, `4.8/draggable-z-climb`

**Keep draggable windows within a layer band that always stays below the reminder popups?**

Chosen: **A. Yes** — Popups always draw above any draggable window, so what has Escape is what you see. (Jeff: "A")

Not chosen: "B. No".

Decides: `4.1/draggable-over-reminders`, `4.8/draggable-z-climb`.

## Q44 — Desktop header Tasks and mention badges

Notifications · needed before plan step 58 (Bell, badges and the Notifications tab) · items: `4.5/desktop-header-badges`, `4.5/phone-tasks-badge-scope`

**Wire the desktop badges, or remove them?**

Chosen: **A. Wire them** — Desktop and phone both count the member's own overdue tasks plus unassigned ones (only that rep's while Sales Manager's 'Viewing tasks for …' banner is up), and the mention count. (Jeff: "A")

Not chosen: "B. Remove them".

Decides: `4.5/desktop-header-badges`, `4.5/phone-tasks-badge-scope`.

## Q45 — Whose deals show in the notification bell

Notifications · needed before plan step 58 (Bell, badges and the Notifications tab) · items: `4.5/bell-deal-entries-scope`

**Whose deals should alert whom in the bell?**

Chosen: **A. Own deals; Admins and Managers what they oversee; Dispatchers none** — Each member their own deals by owner; Managers and Admins every deal their role sees (an Admin still the whole org); Dispatchers none. (Jeff: "A")

Not chosen: "B. Own deals only, for everyone"; "C. As now".

Decides: `4.5/bell-deal-entries-scope`.

## Q46 — Remember dismissed task popups across reloads

Notifications · needed before plan step 58 (Bell, badges and the Notifications tab) · items: `4.5/task-popup-dismiss-memory`

**Remember dismissals and snoozes per member and org across reloads (still forgotten on an org switch)?**

Chosen: **A. Remember across reloads** — Kept per member and org in the browser; an org switch still forgets. (Jeff: "A")

Not chosen: "B. Keep as is".

Decides: `4.5/task-popup-dismiss-memory`.

## Q47 — Task reminders: add a setter or retire the popup

Notifications · needed before plan step 58 (Bell, badges and the Notifications tab) · items: `4.5/task-reminder-setter`

**Add a reminder field to the task rail, or retire the reminder popup?**

Chosen: **A. Add a reminder field** — The task rail gets a reminder date and time; the existing popup starts working again. (Jeff: "A")

Not chosen: "B. Retire the popup"; "C. Leave filed".

Decides: `4.5/task-reminder-setter`.

## Q48 — Stop a member being added at an erased address

Data protection · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.4/member-at-erased-address`

**Should the app refuse to add or reactivate a member at an address that a completed erasure covers?**

Chosen: **A. Refuse it, in words** — Adding, inviting or reactivating a member at a completed erasure's address, or changing a member's email to one, is refused with a sentence saying why. This mirrors how Mark complete already refuses an erasure while an active member holds the address. (Jeff: "A")

Not chosen: "B. Allow it, warn the Admin"; "C. Leave as is".

Decides: `4.4/member-at-erased-address`.

## Q49 — Email already used by another sign-in

Members · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.2/s0296c-address-on-other-row`

**Should the app stop them with a page that explains, as it does for a deactivated member?**

Chosen: **A. Stop them, say why** — A page like the 'access turned off' one, saying their email belongs to another sign-in here and to ask an Admin. (Jeff: "A")

Not chosen: "B. Let them in read-only"; "C. Leave as is".

Decides: `4.2/s0296c-address-on-other-row`.

## Q50 — Invitations: unlock Send when none went out

Members · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.8/invite-all-failed-marker`

**Should the server mark which failed rows might still have been emailed, so the screen locks Send only then?**

Chosen: **A. Yes, mark the rows** — Each failed row says whether an invitation might have gone out. If none could have, the screen shows each row's reason and leaves Send usable. (Jeff: "A")

Not chosen: "B. Leave as is".

Decides: `4.8/invite-all-failed-marker`.

## Q51 — Title of the new-member error box

Members · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.8/member-create-title`

**What should the title say?**

Chosen: **A. Title by what happened** — 'Not saved' when the server refused it; 'May have been saved — reload to see' when the answer proves nothing, matching the app's other save screens. (Jeff: "A")

Not chosen: "B. One neutral title"; "C. Keep 'Failed to Save User'".

Decides: `4.8/member-create-title`.

## Q52 — Can members change their own email on the profile?

Members · needed before plan step 60 (Settings Users profile page) · items: `2.4/call-email-self-editable`, `4.3/profile-email-managed-wording`

**Should a member's email stay self-editable in the app?**

Chosen: **A. No, managed** — Shown read-only as the sign-in identity, changed through Clerk; the profile panel's field becomes read-only. (Jeff: "A")

Not chosen: "B. Yes".

Decides: `2.4/call-email-self-editable`, `4.3/profile-email-managed-wording`.

## Q53 — Wording when a picked manager is refused

Members · needed before plan step 60 (Settings Users profile page) · items: `4.6/manager-refusal-words`

**Name the manager in that refusal (e.g. 'That manager is no longer in your organization — pick another')?**

Chosen: **A. Yes, name the manager** — The refusal says it is the picked manager that is missing. (Jeff: "A")

Not chosen: "B. Keep".

Decides: `4.6/manager-refusal-words`.

## Q54 — Territories page: Accounts and Pipeline columns

Settings · needed before plan step 61 (Settings Teams and Territories pages) · items: `4.3/territories-accounts-column`

**Count them live from the org's accounts and deals, or drop the columns?**

Chosen: **A. Count them live** — Count the org's live accounts (and open pipeline) in each territory when the page draws; stop storing the numbers. (Jeff: "A")

Not chosen: "B. Drop the columns".

Decides: `4.3/territories-accounts-column`.

## Q55 — Personal email templates for each rep

Settings · needed before plan step 65 (Settings panel saves, leave guards and refusal words) · items: `2.4/email-per-rep-templates`

**Should each member be able to keep personal email templates beside the shared ones?**

Chosen: **B. Yes, build it** — Each member keeps their own templates, which only they can change, shown beside the organization's in the template picker. (Jeff: "B"; not the recommended option)

Not chosen: "A. Not now, file as a feature (Recommended)".

Build reading (Claude's, for Jeff to correct before plan step 65): each member keeps their own templates, written with the same subject, body and merge fields as the organization's and sent the same way (the rep's own mail program; the app sends nothing). Only that member sees, uses and changes them — no one else, not even an Admin; the picker shows the organization's and the member's own under two headings. Q56's Email button on a lead uses the same picker. A new stored list per member, org-scoped, with a save rule of its own. Open for the build: where a member writes them (a profile panel or the picker), and what becomes of them when the member is deactivated or removed. It is a feature of its own size, so step 65 may need a step split off for it.

Decides: `2.4/email-per-rep-templates`.

## Q56 — Email templates on a lead

Settings · needed before plan step 65 (Settings panel saves, leave guards and refusal words) · items: `2.4/email-templates-on-lead`

**Should leads get the same Email button and template picker as contacts?**

Chosen: **A. Yes, same as contacts** — An Email button and the organization's templates on a lead, filled in from the lead's name and company, with the email logged on the lead. (Jeff: "A")

Not chosen: "B. Not now".

Decides: `2.4/email-templates-on-lead`.

## Q57 — Should 'Add' in settings save at once?

Settings · needed before plan step 65 (Settings panel saves, leave guards and refusal words) · items: `4.3/add-vs-commit`

**Keep Add as a draft until Save, or make Add save immediately?**

Chosen: **A. Draft until Save** — As today: one Save per panel, checked against another Admin's change since you opened it. (Jeff: "A")

Not chosen: "B. Add saves at once".

Decides: `4.3/add-vs-commit`.

## Q58 — Made-up 'Most-used pain points' card

Settings · needed before plan step 66 (Sales-process settings panels) · items: `4.3/pain-points-most-used-fake`

**Drop the card, or count the org's real pain points from its deals?**

Chosen: **B. Count it** — Build a real count from each org's open deals. (Jeff: "B"; not the recommended option)

Not chosen: "A. Drop the card (Recommended)".

Build reading (Claude's, for Jeff to correct before plan step 66): the card counts, for the caller's organization alone, how many open deals name each pain point, the most-named first, the top five shown; every pipeline counts; a closed deal does not. The card's words say what is counted: open deals now, not 'this quarter', unless Jeff wants the quarter kept (which date would place a deal in it is not decided). With none named, it says so; before the deals are read, it shows no count. Read in code: a deal stores its pain points as one text joined by ', ' (OpportunityModal.jsx), so a pain point whose own name holds ', ' splits in two; the build must settle that.

Decides: `4.3/pain-points-most-used-fake`.

## Q59 — Pain points list when an org's library is empty

Settings · needed before plan step 66 (Sales-process settings panels) · items: `4.3/pain-points-empty-fallback`

**Which one list should every screen fall back to?**

Chosen: **A. The app default's 7** — One product-wide default every screen uses until the org saves its own. (Jeff: "A")

Not chosen: "B. The Settings panel's 21"; "C. The deal window's 5".

Decides: `4.3/pain-points-empty-fallback`.

## Q60 — Is an export a warning in the Audit log?

Data protection · needed before plan step 68 (Audit log, server audit rows and Security health) · items: `4.4/audit-warn-export`

**Should exports show as warnings in the Audit log?**

Chosen: **A. Yes, a warning** — The warning list names the events every export actually writes (a tab's Export, Settings → Data's Download now, Run now, scheduled runs, and downloads of their stored files), so every export is highlighted. (Jeff: "A")

Not chosen: "B. No".

Decides: `4.4/audit-warn-export`.

## Q61 — Give the dev site its own database

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `2.3/separate-dev-prod-db`

**Should the dev site move to its own database copy before the first paying customer?**

Chosen: **A. Yes, dev on its own branch** — Live keeps 'main'. You create a branch in Neon and point the dev site's database setting in Netlify (and your local .env) at it. After that, every schema change is applied twice, dev first. (Jeff: "A")

Not chosen: "B. Keep sharing one database".

Decides: `2.3/separate-dev-prod-db`.

## Q62 — Database guard against two members with one name

Before selling · needed before plan step 75 (Additive unique indexes (one schema step)) · items: `2.4/schema-users-name-unique-idx`

**Should the database itself refuse a second member with the same name in an org?**

Chosen: **A. Add it with the other unique indexes** — Added in the step already planned after prod ship 3 for the other additive indexes, once a read-only count shows no pairs. You run the apply step. A clash is answered with the same 'name taken' message. (Jeff: "A")

Not chosen: "B. Leave the check as it is".

Decides: `2.4/schema-users-name-unique-idx`.

## Q63 — What the AI deal explanation may read within your org

Deals and pipeline · needed before plan step 76 (AI calls, lead scoring and the recommendation log) · items: `4.2/ai-score-prompt-scope`

**Should the AI explanation keep reading everything on the deal, or only what the person asking may see?**

Chosen: **A. Whole deal (as now)** — One explanation per deal, built from all its contacts and recent notes, shared and cached for everyone who may ask. (Jeff: "A")

Not chosen: "B. Only what the caller sees"; "C. Only what the deal's rep sees".

Decides: `4.2/ai-score-prompt-scope`.

## Q64 — Overdue-task reminders in the Recommendation report

AI · needed before plan step 76 (AI calls, lead scoring and the recommendation log) · items: `4.5/overdue-ledger-ignored`

**Leave those rows out of the report, or judge them by whether the task got completed?**

Chosen: **A. Leave them out** — Overdue reminders are not counted as recommendations, as renewal rows are not. (Jeff: "A")

Not chosen: "B. Judge by completion".

Decides: `4.5/overdue-ledger-ignored`.

## Q65 — Renewal notice recorded for someone with it turned off

Dispatch · needed before plan step 78 (Texts, digest, alert job and the server's days) · items: `4.5/renewal-ledger-pref-off`

**When someone has renewal notices turned off, should the job still record the notice as handled?**

Chosen: **A. Record nothing when it's off** — Skip those people entirely. If they turn notices on, the next run at their alert hour sends the notice. (Jeff: "A")

Not chosen: "B. Keep as is".

Decides: `4.5/renewal-ledger-pref-off`.

## Q66 — Whose 'today' counts overdue tasks in the team digest

Automations · needed before plan step 78 (Texts, digest, alert job and the server's days) · items: `4.5/team-digest-overdue-day`

**Which day should the team digest use to decide a rep's task is overdue?**

Chosen: **B. Each rep's own day** — Count each rep's overdue tasks by their own time zone. More exact for teams spread across zones, at the cost of a little more code per rep. (Jeff: "B"; not the recommended option)

Not chosen: "A. The manager's day (Recommended)"; "C. Keep UTC".

Build reading (Claude's, for Jeff to correct before plan step 78): each rep's overdue tasks are counted against that rep's own day — the day in the time zone on their profile — at the moment the digest is built; the rest of the digest (its record, its quarter) keeps the Admin's or Manager's day, as now. A rep with no time zone saved is counted by the reader's day. A task no member owns is not a rep's and is not changed by this.

Decides: `4.5/team-digest-overdue-day`.

## Q67 — No momentum alert for orgs with very few stages

Automations · needed before plan step 78 (Texts, digest, alert job and the server's days) · items: `4.5/momentum-few-stages`

**Should orgs with two or fewer open stages get momentum alerts?**

Chosen: **A. Leave as is** — With a pipeline that short, fast movement means little. Those orgs simply get no momentum alerts. (Jeff: "A")

Not chosen: "B. Hold back only the last stage"; "C. Say it beside the switch".

Decides: `4.5/momentum-few-stages`.

## Q68 — Deal alert email refused by the mail service

Automations · needed before plan step 78 (Texts, digest, alert job and the server's days) · items: `4.4/alert-mail-4xx-ledger`

**When the mail service refuses a rep's alert email, should the app record the alert and carry on with the rest?**

Chosen: **A. Record and carry on, except 'too many'** — A refusal is known not sent: record the alert, count it on the run, and still send the text, Slack post, rules and manager copy. A 'too many requests' refusal is still retried at the next run, since it is temporary. (Jeff: "A")

Not chosen: "B. Record and carry on, every refusal"; "C. Keep retrying".

Decides: `4.4/alert-mail-4xx-ledger`.

## Q69 — Text alert when a Sales Rep hands a task to a teammate

Notifications · needed before plan step 78 (Texts, digest, alert job and the server's days) · items: `4.5/rep-handoff-not-texted`

**Should a teammate get the same text when a Sales Rep hands them a task?**

Chosen: **A. Yes, text them** — The server is changed so that the save handing a task on can trigger one text to the new owner. A rep still cannot text anyone at will. It needs a server change and its tests, and more texts are sent, each with a small cost. (Jeff: "A")

Not chosen: "B. No, keep it as now".

Decides: `4.5/rep-handoff-not-texted`.

## Q70 — Should a rule's webhook be signed

Automations · needed before plan step 81 (Slack, markup and the rule engine) · items: `4.4/rule-webhook-unsigned`

**Should rule webhooks be signed like Settings → Webhooks?**

Chosen: **A. Leave unsigned, keep the note** — As now: the editor says the post isn't signed and points to Settings → Webhooks for signed posts. (Jeff: "A")

Not chosen: "B. Sign with a secret per rule"; "C. Sign with one secret per org".

Decides: `4.4/rule-webhook-unsigned`.

## Q71 — Encrypt the webhook signing secrets

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `4.4/webhook-secret-plaintext`

**Should webhook signing secrets be encrypted the way the audit stream's are?**

Chosen: **A. Encrypt them** — A new column holds the encrypted secret. Every existing row (one today) is read and written back encrypted, then the old plain column is retired. A batch with a set deploy order and a database step of yours. (Jeff: "A")

Not chosen: "B. Leave plain text".

Decides: `4.4/webhook-secret-plaintext`.

## Q72 — Slack turning merged values into links

Automations · needed before plan step 81 (Slack, markup and the rule engine) · items: `4.4/slack-rule-autolink`, `4.4/visitor-words-past-lead`

**Should values merged into a rule's Slack message be kept from turning into links, and if so how?**

Chosen: **A. Accept it for now** — Leave as is. Merged values are usually the org's own records, and the stranger case needs an Admin to have merged a visitor's name or company into a deal or task rule message. (Jeff: "A")

Not chosen: "B. Plain text for every merged value"; "C. Mark deals and tasks from the web form".

Decides: `4.4/slack-rule-autolink`, `4.4/visitor-words-past-lead`.

## Q73 — Visitor's bold, strike and code marks in Slack

Automations · needed before plan step 81 (Slack, markup and the rule engine) · items: `4.4/slack-formatting-marks`

**Should the app neutralise Slack formatting marks in text that came from outside, or in report cells?**

Chosen: **A. Accept it** — Leave as is. It only changes how the words look, never adds a link or a ping. (Jeff: "A")

Not chosen: "B. Break the marks".

Decides: `4.4/slack-formatting-marks`.

## Q74 — Email Admins and Managers on a new web lead

Automations · needed before plan step 83 (Inbound email, web form, lead intake and the one address rule) · items: `2.4/webleads-email-admins`

**Should the app email the org's Admins and Managers when a new lead comes in from the web form?**

Chosen: **A. Use a rule, say so on the card** — Build nothing new. The web-form card in Connected apps tells the Admin to add a 'lead created' rule that emails a typed address, which already works today. (Jeff: "A")

Not chosen: "B. Build it, on by default"; "C. Build it, off by default".

Decides: `2.4/webleads-email-admins`.

## Q75 — Custom fields on the web form

Automations · needed before plan step 83 (Inbound email, web form, lead intake and the one address rule) · items: `2.4/webleads-custom-fields`

**Should Admins be able to add their own fields to the web form?**

Chosen: **B. Build it as its own feature** — Admins add fields on the web-form card, and the answers are stored on the lead and shown in the lead window. This needs a new optional column on leads (dev and prod share the database) plus screen work. (Jeff: "B"; not the recommended option)

Not chosen: "A. Not now (Recommended)".

Build reading (Claude's, for Jeff to correct before plan step 83): an Admin adds fields on the web-form card in Connected apps — a label, a kind, required or not — kept in that org's settings alone; the form draws them after the six; the answers are stored on the lead in one new column (additive and nullable: dev and prod share the database) with each field's label as it read that day, and shown in the lead window. A visitor's answer is a stranger's text everywhere it is drawn, exported or posted. Open for the build: which kinds (short text, a choice list, a number), how many fields, whether a rule's condition, a merge field, a webhook or a CSV export carries them, and what becomes of stored answers when a field is removed. It is a feature of its own, so step 83 may need a step split off for it.

Decides: `2.4/webleads-custom-fields`.

## Q76 — Imported leads trigger no rules or webhooks

Automations · needed before plan step 83 (Inbound email, web form, lead intake and the one address rule) · items: `4.5/import-leads-no-events`

**Should imported leads trigger the 'lead created' rules and webhooks?**

Chosen: **A. No, say so on the import** — Keep the import quiet. The import screen and the rule editor say imported leads don't run 'lead created' rules or webhooks. (Jeff: "A")

Not chosen: "B. Yes, through a background job"; "C. One summary event".

Decides: `4.5/import-leads-no-events`.

## Q77 — 'Lead converted' firing again after a delete

Automations · needed before plan step 83 (Inbound email, web form, lead intake and the one address rule) · items: `4.4/lead-converted-edges`

**Should the app keep a separate permanent record of converted leads so this event can never fire twice?**

Chosen: **A. Accept it for now** — Leave it. A second firing needs a delete and then a restore or re-create, which is rare. Revisit if an org relies on the event. (Jeff: "A")

Not chosen: "B. Keep a separate conversion record".

Decides: `4.4/lead-converted-edges`.

## Q78 — A member creating a lead with the web form's id prefix

Automations · needed before plan step 83 (Inbound email, web form, lead intake and the one address rule) · items: `4.4/lead-converted-edges`

**Should a member's create or import be refused when the lead's id starts with the web form's prefix?**

Chosen: **A. Refuse it** — The leads create, single and import, rejects such an id with a clear message and saves nothing. Backup restores keep real web-form leads' ids as they are. (Jeff: "A")

Not chosen: "B. Leave it".

Decides: `4.4/lead-converted-edges`.

## Q79 — Two webhook events that never fire

Integrations · needed before plan step 84 (Webhooks screen, events and outbound edges) · items: `4.4/webhook-unfired-events`, `3.5/webhooks-task-overdue-never-fires`, `4.5/spiff-claimed-webhook`

**Fire them, or take them off the list?**

Chosen: **A. Fire spiff.claimed, drop task.overdue** — Send spiff.claimed when a claim is made; remove task.overdue from the list for now. (Jeff: "A")

Not chosen: "B. Fire both"; "C. Take both off".

Decides: `4.4/webhook-unfired-events`, `3.5/webhooks-task-overdue-never-fires`, `4.5/spiff-claimed-webhook`.

## Q80 — Limit webhook subscriptions per org

Integrations · needed before plan step 84 (Webhooks screen, events and outbound edges) · items: `4.4/webhook-sub-cap`

**Cap subscriptions per org and refuse an address the org already uses?**

Chosen: **A. Cap 25, refuse duplicates** — A 26th subscription and a repeated address are refused in words. (Jeff: "A")

Not chosen: "B. No limit".

Decides: `4.4/webhook-sub-cap`.

## Q81 — Reopening an erasure marked Completed by mistake

Data protection · needed before plan step 86 (Settings Data: export and the Backup page) · items: `4.4/erasure-undo`

**Should an Admin be able to reopen a Completed erasure, and if so, how?**

Chosen: **A. Admin may reopen, with a reason** — An Admin can move it back to In progress after typing why. An audit row records who, when and why, and later backups and exports include those records again. Backups taken while it was Completed stay without them. (Jeff: "A")

Not chosen: "B. Only on request to you"; "C. Leave as is (never reopened)".

Decides: `4.4/erasure-undo`.

## Q82 — An erased address inside a customer's address list

Data protection · needed before plan step 87 (Backup and export background jobs) · items: `4.4/erased-customer-list`

**When one address in a Dispatch customer's address list is erased, should backups leave out the whole customer, or keep the customer with only that address removed?**

Chosen: **A. Keep the customer, remove the address** — The backup copy keeps the customer, its other addresses, locations and jobs, with the erased address cut out of the list. The customer's contact name and phone stay as stored, so if they belong to the erased person, those stay in the backup. (Jeff: "A")

Not chosen: "B. Keep as is (leave the whole customer out)".

Decides: `4.4/erased-customer-list`.

## Q83 — Restore: owner and merge links from the file

Backups and restore · needed before plan step 88 (Restore: a deal's values, links and ids) · items: `4.4/restore-owner-merged`, `4.6/restore-merged-into-id`

**What should a restore do with these ids?**

Chosen: **A. Keep only if live, else clear and count** — Keep an owner or merge link only where it names a member or record of this org; otherwise clear it and say how many were cleared (the rule other restored links follow). A deal's merged-away contact is replaced by the contact it was merged into, as a new deal's is. (Jeff: "A")

Not chosen: "B. Owner as filed; merge links checked"; "C. Keep as filed".

Decides: `4.4/restore-owner-merged`, `4.6/restore-merged-into-id`.

## Q84 — Restore message for a member who is their own manager

Backups and restore · needed before plan step 89 (Restore: members, run limits and Dispatch coverage) · items: `4.6/restore-self-manager-words`

**Count those apart with their own words (e.g. 'N members named as their own manager were cleared')?**

Chosen: **A. Yes** — Its own line in the restore's message. (Jeff: "A")

Not chosen: "B. No".

Decides: `4.6/restore-self-manager-words`.

## Q85 — Restore errors that can never succeed

Backups and restore · needed before plan step 89 (Restore: members, run limits and Dispatch coverage) · items: `4.7/restore-error-classes`

**Treat those errors as refused rows (said as such, no retry advice)?**

Chosen: **A. Yes, refused** — Counted and named as refused rows; no 'try again'. (Jeff: "A")

Not chosen: "B. No".

Decides: `4.7/restore-error-classes`.

## Q86 — SDK cards on the API keys page

Integrations · needed before plan step 90 (Public API, API keys panel and API docs) · items: `4.4/sdk-cards`

**Are those packages yours? If not, what should the page show?**

Chosen: **A. Not mine: remove the cards** — Take the SDK cards off. (Jeff: "A")

Not chosen: "B. Not mine: mark as planned"; "C. Mine: keep".

Decides: `4.4/sdk-cards`.

## Q87 — May reps set a quote line's list price?

Quotes and invoices · needed before plan step 97 (Quotes server and Quotes tab) · items: `4.2/quote-price-from-catalog`

**Should a product line's price come from the catalog, with any lower price going through discount and approval?**

Chosen: **A. Price from catalog** — The server uses the product's catalog price; a lower price is a discount and follows the approval tiers. (Jeff: "A")

Not chosen: "B. Reps set list price".

Decides: `4.2/quote-price-from-catalog`.

## Q88 — One rule for 'who made this'

Members · needed before plan step 98 (Quote PDF, email, Price Book, quote templates and invoices) · items: `4.5/stored-maker-rule`, `4.6/maker-name-stale`

**Should every 'made by' be stored as the member's app id, with their current name looked up when it is shown?**

Chosen: **A. App id, name read live** — One rule everywhere: store the member's id (a new optional column beside each stored name, safe on the shared database) and show their current name. Done one table per batch, quote templates first. (Jeff: "A")

Not chosen: "B. App id only where a login id is stored"; "C. Leave as is".

Decides: `4.5/stored-maker-rule`, `4.6/maker-name-stale`.

## Q89 — Which rep a quote's documents name

Quotes and invoices · needed before plan step 98 (Quote PDF, email, Price Book, quote templates and invoices) · items: `4.2/customer-docs-rep-rule`

**Should the preview and print copy name a rep, and by which rule?**

Chosen: **A. Preview and print match the PDF** — Preview and print name the deal's rep (the quote's maker where the deal has none), by one shared rule with the PDF; the email keeps the sender, as you chose. (Jeff: "A")

Not chosen: "B. Everything names the deal's rep"; "C. Leave as is".

Decides: `4.2/customer-docs-rep-rule`.

## Q90 — A quote PDF that arrives after you moved on

Quotes and invoices · needed before plan step 98 (Quote PDF, email, Price Book, quote templates and invoices) · items: `4.8/quote-pdf-after-switch`

**Drop a PDF whose quote is no longer the one on screen?**

Chosen: **A. Drop it** — The late file is discarded silently, as other late answers are. (Jeff: "A")

Not chosen: "B. Keep downloading".

Decides: `4.8/quote-pdf-after-switch`.

## Q91 — Default tax on invoices with no quote

Quotes and invoices · needed before plan step 98 (Quote PDF, email, Price Book, quote templates and invoices) · items: `3.2/invoice-default-tax-no-quote`

**Should such invoices take the org's default tax rate?**

Chosen: **B. No** — Keep no tax unless named. (Jeff: "B"; not the recommended option)

Not chosen: "A. Yes, org default (Recommended)".

Build reading (Claude's, for Jeff to correct before plan step 98): nothing changes in what is built — an invoice for a job with no quote stays untaxed unless a rate is named on it, whatever the org's default rate. The entry is closed as decided.

Decides: `3.2/invoice-default-tax-no-quote`.

## Q92 — Quote template 'Starting blocks' list is cut off

Quotes and invoices · needed before plan step 98 (Quote PDF, email, Price Book, quote templates and invoices) · items: `4.8/quote-template-blocks-clip`

**Let the window grow to show all eight blocks?**

Chosen: **A. Let it grow** — Remove the height cap; the list takes about 416 px. (Jeff: "A")

Not chosen: "B. Keep the cap, make it scroll".

Decides: `4.8/quote-template-blocks-clip`.

## Q93 — Inactive plans and technicians still pickable

Dispatch · needed before plan step 99 (Held select values) · items: `4.4/inactive-held-choice`

**Grey it out (shown but not pickable), or keep it pickable?**

Chosen: **A. Grey it out** — Shown as held, disabled, like other held values since your 'Grey them out' answer. (Jeff: "A")

Not chosen: "B. Keep pickable".

Decides: `4.4/inactive-held-choice`.

## Q94 — New Job pressed twice

Dispatch · needed before plan step 101 (New Job in one transaction and dispatch customers) · items: `4.8/newjob-twice-created`

**Fix it in the batch that rebuilds New Job as one transaction?**

Chosen: **A. Fix it then** — Fixed as part of the New Job rebuild. (Jeff: "A")

Not chosen: "B. Leave filed".

Decides: `4.8/newjob-twice-created`.

## Q95 — Dispatch customer name after an account merge

Dispatch · needed before plan step 101 (New Job in one transaction and dispatch customers) · items: `4.4/merged-customer-name`

**Should a merge rename the moved customer to the survivor's name?**

Chosen: **A. Leave the name, say it** — The customer keeps its own name; the merge's words name the customer that moved. (Jeff: "A")

Not chosen: "B. Rename to survivor".

Decides: `4.4/merged-customer-name`.

## Q96 — Editing a job from the Dispatch Queue panel

Dispatch · needed before plan step 102 (Office job writes and the Jobs editor) · items: `2.4/call-queue-panel-job-edit`

**Should the Queue panel keep sending you to the Jobs editor to change a job's details, or let you edit them right there?**

Chosen: **A. Keep 'Edit job →' (one editor)** — Nothing changes. Every job edit goes through the Jobs editor, which already has all the safety rules for saves that come back stale or unclear. (Jeff: "A")

Not chosen: "B. Edit in the Queue panel too"; "C. Edit a few fields in place".

Decides: `2.4/call-queue-panel-job-edit`.

## Q97 — One time-off save at a time

Dispatch · needed before plan step 103 (Dispatch forms, guards and the Technician view) · items: `4.4/time-off-save-lock`

**Add a one-save-at-a-time lock to time off, with words saying a save is in progress?**

Chosen: **A. Yes** — A second save cannot start until the first has finished; the window says a save is in progress. (Jeff: "A")

Not chosen: "B. No".

Decides: `4.4/time-off-save-lock`.

## Q98 — Service plans' covered work and discount

Dispatch · needed before plan step 104 (Dispatch service plans, technicians and licence levels) · items: `4.4/plan-coverage-billing`

**Should covered work and the plan discount actually change what a plan customer is billed?**

Chosen: **B. Build plan billing now** — When the job's invoice is made, a covered job type bills at no charge and other work gets the plan's discount. A medium to large batch touching jobs, invoices and the quote-to-job path. (Jeff: "B"; not the recommended option)

Not chosen: "A. Say it isn't applied yet, build later (Recommended)"; "C. Leave as is".

Build reading (Claude's, for Jeff to correct before plan step 104): plan billing is built as a batch of its own at step 104's place in the order, not ahead of the fixes before it, and until it ships the form still promises what the app does not do. When a job's invoice is made for a customer with an active plan, work of a job type the plan covers bills at no charge, drawn on the invoice as covered, and the rest takes the plan's discount. Open for the build: whether a covered job's parts and extra items are free too or its labour alone; whether the plan is read as it stood when the job was done or when the invoice is made; what a job that came from a quote bills (the quote's price, or the plan's); how the plan's discount sits with a line's or the quote's own; and whether a used-up or lapsed plan still covers.

Decides: `4.4/plan-coverage-billing`.

## Q99 — Deleting a technician or plan still in use

Dispatch · needed before plan step 104 (Dispatch service plans, technicians and licence levels) · items: `4.4/dispatch-delete-dangling`, `4.4/plans-delete-counts`

**Refuse a technician delete while jobs or time off name them, and count jobs and visits in a plan delete's refusal?**

Chosen: **A. Yes, refuse** — Both deletes refused in words naming what still holds them. (Jeff: "A")

Not chosen: "B. No".

Decides: `4.4/dispatch-delete-dangling`, `4.4/plans-delete-counts`.

## Q100 — Owner of companies a contact import creates

Imports · needed before plan step 106 (Importers) · items: `4.2/contact-import-company-owner`

**Who should own a company that a contact import creates?**

Chosen: **A. The importer** — The new account belongs to the person who ran the import, by their member id, like the contacts on it. (Jeff: "A")

Not chosen: "B. No one, as now"; "C. The importer, and account imports too".

Decides: `4.2/contact-import-company-owner`.

## Q101 — Error tracking service before customers

Before selling · needed before plan step 111 (Error tracking and alerts) · items: `2.3/error-tracking-alerts`

**Which error-tracking service and plan should be used?**

Chosen: **A. Sentry, free tier to start** — A widely used tracker for React and Node functions; start on its free plan and upgrade with volume (check current pricing). (Jeff: "A")

Not chosen: "B. Netlify's own logs plus alerts"; "C. Decide later".

Decides: `2.3/error-tracking-alerts`.

## Q102 — Clerk member limit: buy the add-on or sell to 20

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `2.3/clerk-seats-pricing`

**How should member seats be handled for the first customers?**

Chosen: **A. Buy the add-on when a customer needs it** — Sell to 20 members per org at first, and buy the add-on the day a signed customer needs more. No cost until then. (Jeff: "A")

Not chosen: "B. Buy the add-on before the first sale"; "C. Cap plans at 20 members".

Decides: `2.3/clerk-seats-pricing`.

## Q103 — Scalability targets

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `2.3/scalability-check`

**What size should the app be proven to handle before selling?**

Chosen: **B. Growth: 100 orgs, 50 users, 100k records** — 100 orgs of up to 50 users and 100,000 records each, with 250 online at once. More likely to need the big lists loaded page by page from the server first. (Jeff: "B"; not the recommended option)

Not chosen: "A. Starter: 25 orgs, 25 users, 25k records (Recommended)"; "C. You name the numbers".

Build reading (Claude's, for Jeff to correct before plan step 114): the target is 100 orgs of up to 50 users and 100,000 records each, 250 people online at once, proven on a separate test copy, never the shared database. 50 users per org is past Clerk's 20-member limit (Q102: the add-on when a customer needs it), so the load test stands in for members rather than making them. If the measure shows the whole-list loads fail at 100,000 records, loading them page by page from the server becomes a step before selling.

Decides: `2.3/scalability-check`.

## Q104 — Old browser tabs saving after a deploy

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `5/deploy-version-reload`

**How should the app handle a tab opened before a deploy?**

Chosen: **A. Refuse old versions, offer reload** — Each request names its page version. An outdated one is refused with 'A new version is out — reload' and nothing is written. Safest, but anything typed in an old tab has to be redone after the reload. (Jeff: "A")

Not chosen: "B. Banner only, saves still accepted"; "C. Leave as is".

Decides: `5/deploy-version-reload`.

## Q105 — Limit which websites may call the app's server

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `6/cors-allow-list`

**Should the app's own functions answer only the app's own addresses?**

Chosen: **A. Leave it parked** — Nothing changes. Sign-in tokens already refuse other websites. Revisit if a security review or a customer asks. (Jeff: "A")

Not chosen: "B. Allow-list now".

Decides: `6/cors-allow-list`.

## Q106 — What the server log records when something fails

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `4.4/server-error-body-logs`

**Should failure logs stop including the failed save's values?**

Chosen: **A. Log the code and request id only** — One change in the shared helper. No customer data in the logs, but there is less to go on when diagnosing a failure. (Jeff: "A")

Not chosen: "B. Keep the whole message".

Decides: `4.4/server-error-body-logs`.

## Q107 — How a cancelled workspace's data is deleted

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `4.4/close-org`

**How should closing a workspace and deleting its data work?**

Chosen: **A. Build it in the app** — A workspace gets a 'cancelled' mark. Its jobs, exports and backups stop at once, and a scheduled job deletes its records, files and backups at 90 days, each step recorded. A large, careful batch. (Jeff: "A")

Not chosen: "B. A deletion script you run"; "C. Change the policy instead".

Decides: `4.4/close-org`.

## Q108 — Who may close a workspace

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `4.4/close-org`

**Who may mark a workspace as cancelled?**

Chosen: **A. Only you, on the customer's written request** — The customer's Admin asks you, you confirm and mark it. There is no in-app button for customers. (Jeff: "A")

Not chosen: "B. The customer's Admin, in Settings".

Decides: `4.4/close-org`.

## Q109 — Keeping audit logs past 24 months

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `4.4/close-org`

**How should the audit log's age limit work?**

Chosen: **B. Treat it as the customer's data** — The audit log is kept while the account is active and deleted with the rest at cancellation. The policy says so plainly. Needs your legal review of the wording. (Jeff: "B"; not the recommended option)

Not chosen: "A. Delete after 24 months, every workspace (Recommended)"; "C. Change the period in the policy".

Build reading (Claude's, for Jeff to correct before plan step 114): no age limit is built; the audit log is kept while the account is active and deleted with the rest of a cancelled workspace's data at 90 days (Q107, Q108). The privacy policy's 'usage logs ... up to 24 months' sentence changes to say so plainly. The new wording waits on Jeff's legal review, and is not published before it.

Decides: `4.4/close-org`.

## Q110 — Parked design questions

Before selling · needed before plan step 114 (Decisions: before selling (Jeff)) · items: `5/quote-version-compare`, `5/crm-entity-numbering`, `5/equipment-share-model`, `5/planweek-greedy`, `5/email-signatures-scope`, `5/spiff-panel-mobile`

**Keep them all parked, or pick any to design now?**

Chosen: **B. Design some now** — Name the ones to design; each becomes its own design step. (Jeff: "B"; not the recommended option)

Not chosen: "A. Keep all parked (Recommended)".

Open: Jeff has still to name which of the six to design — quote versions compared beyond the last two; numbering CRM records; shared or per-van equipment; the week planner weighing the whole week; email signatures beyond quote emails; the SPIFF panel on a phone. Each named becomes a design step of its own; the rest stay parked. Until then none is moved.

Decides: `5/quote-version-compare`, `5/crm-entity-numbering`, `5/equipment-share-model`, `5/planweek-greedy`, `5/email-signatures-scope`, `5/spiff-panel-mobile`.

## Q111 — Which optional features to build, and when

Features · needed before plan step 115 (Feature: report schedules, prompt gaps and a Pipeline dimension) · items: `4.4/reports-pipeline-dim`, `3.5/reports-prompt-interpreter-gaps`, `4.2/quota-monthly-attainment`, `3.6/calendar-week-view`, `3.6/google-real-meetings`, `4.4/export-webhook-destination`, `3.2/invoice-pdf`, `3.2/invoice-email`, `3.5/dispatch-board-touch`, `3.5/quote-org-brand`, `4.4/activity-type-list`, `4.4/rule-mail-unsubscribe`

**Build all of them after the fourth prod ship in that order, name only some, or none for now?**

Chosen: **A. All, after prod ship 4** — Built in the order listed once the fixes have shipped. (Jeff: "A")

Not chosen: "B. Name the ones wanted"; "C. None now".

Decides: `4.4/reports-pipeline-dim`, `3.5/reports-prompt-interpreter-gaps`, `4.2/quota-monthly-attainment`, `3.6/calendar-week-view`, `3.6/google-real-meetings`, `4.4/export-webhook-destination`, `3.2/invoice-pdf`, `3.2/invoice-email`, `3.5/dispatch-board-touch`, `3.5/quote-org-brand`, `4.4/activity-type-list`, `4.4/rule-mail-unsubscribe`.

## Q112 — Who may add events to a company calendar

Calendar · needed before plan step 118 (Feature: real Google meetings) · items: `3.6/company-calendar-role-check`, `4.4/calendar-add-event`

**When a member with no calendar connected adds a meeting, whose calendar may the app write it into?**

Chosen: **A. Own calendar only** — No fallback: a member with no calendar connected is told to connect one, and no event is written. (Jeff: "A")

Not chosen: "B. Admin and Manager"; "C. Admin only"; "D. Any member".

Decides: `3.6/company-calendar-role-check`, `4.4/calendar-add-event`.

## Q113 — Google calendar picker

Calendar · needed before plan step 118 (Feature: real Google meetings) · items: `3.6/google-calendar-picker`

**Add a picker to choose which Google calendars are read?**

Chosen: **A. Not now, main calendar only** — Keep reading the main calendar; revisit after real meetings ship. (Jeff: "A")

Not chosen: "B. Add a picker".

Decides: `3.6/google-calendar-picker`.

## Q114 — 'Log from calendar' is unfinished

Calendar · needed before plan step 118 (Feature: real Google meetings) · items: `4.1/log-from-calendar-dead`

**Wire it to the real Google meetings when that feature is built, or remove it?**

Chosen: **A. Wire it** — Logging a real meeting as an activity, with the meetings batch. (Jeff: "A")

Not chosen: "B. Remove it".

Decides: `4.1/log-from-calendar-dead`.

## Q115 — Fix CLAUDE.md's save-order line

Tooling · needed before plan step 7 (B7 Reports gate and slicer by member id) · items: `4.6/claudemd-persistent-data-order`

**May I change that CLAUDE.md line to say: save to the server first, then update the screen's copy from what was saved?**

Chosen: **A. Update the line** — Change the one line to match the guide (save, then the copy). No code changes. (Jeff: "A")

Not chosen: "B. Leave it".

Decides: `4.6/claudemd-persistent-data-order`.

## Q116 — Close the guard-scan blind spots as accepted

Tooling · needed before plan step 7 (B7 Reports gate and slicer by member id) · items: `4.4/guard-shape-limits-accept`

**Should these four blind-spot entries be closed as accepted, under one standing rule: when code starts using a pattern a scan can't read, extend the scan then?**

Chosen: **A. Close as accepted** — Remove the four entries and record the standing rule once in the coding guide. No code changes. (Jeff: "A")

Not chosen: "B. Keep them filed"; "C. Extend the scans now".

Decides: `4.4/guard-shape-limits-accept`.

## Q117 — Scoped test run: trace the files each test reads

Tooling · needed before plan step 14 (Scoped run and dev push 2 (Jeff)) · items: `6/scoped-harness-traced-reads`

**Should the scoped run run each edited test once with a file tracer (a recorder of every file the test opens) and add those files to what it checks?**

Chosen: **A. Trace edited tests** — At the start of each scoped run, each edited test runs once with the tracer and what it reads is added. That costs a few extra minutes per run and one script change. (Jeff: "A")

Not chosen: "B. Leave as is"; "C. Full run when one is edited".

**Changed 24 Dec 2026** (Jeff: "I take your recomendations for 1 and 2"): B, leave as is. Tracing would put nearly every entry in every scope; the full run before a ship covers it.

Decides: `6/scoped-harness-traced-reads`.

## Q118 — Internal test-tooling calls: take Claude's recommendation

Tooling · needed before plan step 59 (Members server: users.mjs saves, emails and Clerk sync) · items: `4.3/harness-stale-seterror-mutants`, `4.6/pin-extra-read`, `6/self-pin-floor`

**May Claude take its recommended option on these three internal test calls without asking each one: re-point the two old mutants to the code that replaced them, keep the extra read on a member's Pin, and raise that test's minimum to the number it finds?**

Chosen: **A. Yes, take the recommendations** — The two mutants are re-pointed, each proved caught. The Pin keeps its extra read. The minimum is raised to its count (55 today). Nothing changes for users. (Jeff: "A")

Not chosen: "B. Ask me each one".

Decides: `4.3/harness-stale-seterror-mutants`, `4.6/pin-extra-read`, `6/self-pin-floor`.

## Q119 — Delete three empty leftover folders

Tooling · needed before plan step 65 (Settings panel saves, leave guards and refusal words) · items: `4.8/empty-brace-folders`

**May they be deleted?**

Chosen: **A. Delete all three** — Removes the empty folders. Nothing in the app or in git changes. (Jeff: "A")

Not chosen: "B. Leave them".

Decides: `4.8/empty-brace-folders`.

## Q120 — Seed approval history into the QA org

Tooling · needed before plan step 108 (Unused bindings, dead code and housekeeping) · items: `2.4/call-qa-seed-history`

**Should the QA seed write a made-up approval history into the audit log (a submission for each pending and approved quote, and a decision for each approved one)?**

Chosen: **A. No, leave it** — The audit log keeps only real events. When a browser check needs the cards, it submits and decides a test quote in QA, which your standing go for QA saves already allows. (Jeff: "A")

Not chosen: "B. Yes, dated at each seed".

Decides: `2.4/call-qa-seed-history`.

## Steps 33 to 35, asked together 19 Dec 2026

Each option is quoted as Jeff picked it.

- **33, a team coaching note reaches Read-only members, Dispatchers and Technicians, who cannot mark it read** ("Left by §0.359" (b)): "Yes, mark read only (Recommended)" — they mark their own copy read and nothing else.
- **34, the deal window's "+ New Contact"** (`4.2/deal-new-contact-button`): "Make it work (Recommended)" — it opens a new contact with the typed name filled in, then adds that person to the deal.
- **34, the reasons offered at Closed Lost** (`4.2/lost-reason-categories`, `4.2/reason-lost-select-dead`): "Company's own list (Recommended)" — the list from Settings; the built-in eight only while it is empty.
- **34, "Reason Won"** (found 19 Dec: what a rep picks is never saved): **"Save it"**, not the recommended "Take it out for now" — one new nullable column on deals. It goes to the shared database before any code that names it ships, and only on Jeff's go at the time.
- **35, converting a lead already converted** (`4.4/convert-converted-lead`): "Ask first (Recommended)" — "This lead is already converted. Open another deal from it?"
- **35, the Leads tab's dead controls** (`4.3/dead-leads-see-all`, `4.8/cockpit-search-label`, `4.8/cockpit-dots-button`): "Two work, remove ··· (Recommended)" — "See all" shows that group in the table below, the Cockpit's search works, "···" is removed.
- **35, and the same rule for Accounts, Contacts and Pipeline in step 38, ticked rows a change of view hides** ("Left by §0.366" (p)): "Only ticked rows you can see (Recommended)".

## Lead routing's own page, 22 Dec 2026

On the browser check Jeff could not find Lead routing among Features & AI's flags (the tenth row, under five "Coming soon"). Offered a card of its own near the top of that page, Jeff chose instead: "I would suggest we make a new section called lead routing and pout it under sales process with the other lead nadling settings group".

- **A page of its own, Settings → Sales process → Lead routing**, beside Lead scoring and Lead & deal visibility; off Features & AI. The three choices, who may change it and what it does stay as §0.388 has them. Built with plan step 65 (settings panel saves), for it takes that step's save and leave rules. This replaces the 21 Dec answer "Features → Lead routing".

## Step 98, asked 23 Dec 2026

- **What the customer's copy of a quote shows of its discounts**: Jeff's own answer — "allow a rep to choose to show the discount or not. THe default setting is A", where A was the clean copy: every copy shows the price after discount and ends at the Total; the line discount %, the Avg Discount box and the summary boxes come off; the preview's signature lines go. Switched on, "Line by line (Recommended)": list price, discount % and final price on each line, on the PDF, preview, email and print copy.
- **A quote that would go out at $0** (a custom-priced line with no price; no products at all): "Stop both (Recommended)" at Submit and Send; a $0 typed on purpose is taken.
- **The discount that decides who approves**: "By money given away (Recommended)" — credits and the discount on the whole quote count.
- **The margin figures**: "Take them off (Recommended)".
- **The new column for the rep's choice** (`quotes.show_discounts`, asked with the 43 stored quotes untouched): "Yes, both (Recommended)" — the test database first, the shared one before the commit.
