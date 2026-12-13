# Which records are a member's — Jeff's answers (13 Dec 2026)

To the 15 questions of docs/design/rep-deals/DESIGN.md §9, asked 13 Dec in one question with the main ones named. **Jeff, 13 Dec: "All Recommended (Recommended)"** — option A on every question.

## Q1 — A

**Unassigned deals in a member's own figures (quota, Home cards, leaderboard, health).**

They count for nobody. Consequence: Home matches Sales Manager, the Monday digest and the alerts; Accelerep QA's 3 unnamed open deals leave every Home; they stay on the Pipeline board; UKG has none.

## Q2 — A

**Rows with no member owner in Reports (unassigned, owned by a removed member, or typed for a non-member: the demo org's 32 deals for 11 people, QA's 'Nobody TEST3b', UKG's 238 contacts) are one 'Unassigned' everywhere.**

Pickers offer members only; such rows fall under that one 'Unassigned' choice and group; a rep's and the team's attainment count only deals owned by members; a plain total (pipeline, won revenue) counts every deal in view. Consequence: attainment adds up from the rep rows, the company total still shows all revenue, the demo org's 11 invented 'reps' become one Unassigned group, and Reports' team attainment drops wherever an unassigned deal was won.

## Q3 — A

**'Mine' lists and Home's own tiles.**

Keep each Mine list as it is (Pipeline, Accounts, Contacts, Tasks: yours plus unassigned; Leads: only yours); Home's tiles become the signed-in member's own: On your plate, the greeting's overdue/today counts and 'done this week' show yours plus unassigned tasks; 'deals advanced' and 'Worth your attention' show your own deals. Consequence: no Mine list changes; an Admin's and every Manager's Home (UKG's too, counted first) stops listing every member's tasks and deals; the team view stays on Sales Manager and Pipeline's All.

## Q4 — A

**The name shown for a record's rep, and what a rename does.**

On screen the owner's current name by id; the stored text kept as history, never rewritten; a deleted member's records read 'Name (former member)', a typed non-member 'Name (not a member)', else 'Unassigned'; a CSV export writes the current name plain (else the stored text), never those words. Consequence: renamed reps show their new name everywhere with no data change; an exported file imports back by name; UKG's 238 contacts read '(former member)'; the public API, {{sales_rep}} and webhooks keep the stored name until their own items.

## Q5 — A

**The Viewing slice (only Sales Manager's 'Their pipeline' sets it; the Viewing bar is never drawn; today it narrows Pipeline, Tasks, Home's pinned reports and two Home tiles, Reports and Quick log).**

The slice narrows only Pipeline and Tasks, by id, whether Mine or All is picked (the Tasks feed's activities too); Home, Reports and Quick log ignore it; the dead Team/Territory branches, unused lists and the bar's unused import are removed (rebuilding the bar filed). Consequence: 'Their pipeline' stops opening a near-empty board and task list, and no longer quietly narrows Reports and Quick log to that rep.

## Q6 — A

**Home's quota bar past 100%.**

The bar fills and stops at full; the words show the real figure ('Closed 140%'), as Sales Manager does. Consequence: Home and Sales Manager say the same percent; one test pin changes.

## Q7 — A

**'Commit' names two figures (Home: the rep's open commit-lane deals closing this quarter; Sales Manager: the forecast call a Manager types).**

Leave both in these batches and file it as its own item. Consequence: no figure changes beyond Q1's (an unassigned commit-lane deal closing this quarter leaves Home's '+ Commit'; none in UKG).

## Q8 — A

**Implementation cost in deal value (Reports adds it into its prior period, Won Revenue, open Pipeline Value, team and rep attainment, comparison and average deal; Sales Manager, the digest and Home do not).**

ARR only, everywhere. Consequence: one rep has one attainment on every screen and one deal one value; Reports' Won Revenue, Pipeline Value, comparison, average deal and attainment each drop by any implementation cost (a read-only count first).

## Q9 — A

**Who is on a Team or Territory slice (today: each member's team or territory name).**

Teams by the member's teamId, falling back to the stored team name only where teamId is empty (held by the guard); territories by the territory's own member list (repIds); a list entry holding a member's Clerk id (UKG's team) read as that member; a Dispatcher's member list gains each member's teamId; read-only counts first of name-only members and Clerk-id entries. Consequence: renaming a team or territory never moves a deal out of its slice, except for name-only members until their next save.

## Q10 — A

**An account's Owner (has an id) and Assign Rep (a typed name, no id); the Owner filter matches either today.**

The Owner filter goes by owner id only; Assign Rep stays shown and can get its own filter later. Consequence: an account lists under exactly one person (Assign Rep Karen, owner Ryan: under Ryan only); 'Unassigned' now lists every account with no member owner, including ones with an Assign Rep or an owner name typed for no member (the demo org's 2); the Owner cell, sort and export still show the Assign Rep where there is no member owner.

## Q11 — A

**A Manager's list of reps (managedReps): no row holds it, nothing writes it, a save of the Manager's row would erase it; CLAUDE.md says the server hands Managers the whole org, but roles.js:87 would narrow their deals by name if a list existed, and Reports and Sales Manager already narrow a Manager to their team.**

Leave the code; correct CLAUDE.md, the guide and OPEN_ITEMS to name all three Manager scopings; file 'who a Manager manages' with 'reports to' (by id) as its home. Consequence: no Manager sees anything different; the dormant by-name code stays, held by the guard.

## Q12 — A

**What the server accepts as a record's owner (the deal's Sales Rep and a task's Assigned to are free text today; the deals bulk save re-keys any typed name).**

The screen picks a member and sends their id; the server checks they are an active member of this org and writes their name beside it, on every save including the deals bulk save; a typed non-member name new on that record is refused in words, nothing saved; a name the record already holds is never asked; a deactivated owner keeps their records. Consequence: no new 'named but owned by nobody' records from any screen (file imports stay filed); the 33 demo and QA deals still save and count as unassigned; no data changes; a freshly invited rep may be refused if invitees start inactive (read first).

## Q13 — A

**A Sales Rep handing a deal to a colleague (allowed today for deals, single or bulk save; leads refuse it).**

As leads do: a rep's deal names only themselves (blank = theirs) in a single or bulk save, a rep may take an unassigned deal they can see; giving a deal to someone else or clearing its owner is for Managers and Admins, refused in words, nothing saved (a bulk save refused whole, naming its rows); file imports filed with the leads import question. Consequence: a rep asks a manager to hand a deal on.

## Q14 — A

**Records that name a rep only by name (SPIFF claims, the recommendation log, the public API's rep filters, automation conditions, the merge owner pick).**

In this item SPIFF claims only: a nullable rep_id column (TEST database first, then the app database on your go); new claims stamped by id, a rep's with their own, a Manager's or Admin's with the member they pick (the deal's owner offered first), checked as a member of this org; old ones read by name; the 7 of 9 demo/QA claims naming exactly one member filled on a separate go; the rest filed, the public API's owner_id filter beside rep among them. Consequence: a claim with no deal stays allowed and a Manager can still file for any member, as today; Home's and Sales Manager's SPIFF lists follow the one rule; the others read names until their items (no automation tests a rep's name today).

## Q15 — A

**Batch order.**

The rule and the guard first with no screen change, then Home, Sales Manager, the Viewing slice, Pipeline, Accounts and the Mine lists, Reports (five batches), then the writes (six small batches: the server's check, the deal rep gate, then one screen each), then any database work. Consequence: each step small and checked; the guard's list only shrinks.

