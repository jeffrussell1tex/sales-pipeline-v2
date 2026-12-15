# The second round of questions — Jeff's answers (15 Dec 2026)

To the 120 questions of docs/design/batch-plan/QUESTIONS-2.md (sent as AcceleRep-Open-Questions.docx, 15 Dec; Jeff: "I will answer all of those for you in one go"). Numbered as in QUESTIONS-2.md, not as ANSWERS.md's Q1-Q17 of 14 Dec. **Jeff, 15 Dec, answered Q1-Q21**: "Q1: Recommended", "Q2: A" … "Q17: A" — the recommended option (A) on each — but **Q7, in Jeff's own words: "Can we show both tracks? Actual and Pace?"**; then, having asked to see Q18's two options side by side, **"Q18: B"** — the house palette, not the recommended option; then **"Q19: A", "Q20: A", "Q21: A"**. Q22-Q120 are still open.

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
