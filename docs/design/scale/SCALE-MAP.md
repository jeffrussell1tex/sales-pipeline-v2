# How far AcceleRep holds, and what to build

24 December 2026. Read at commit f20ca636. The target: 100 organizations, each with up to 50 users and 100,000 records, and 250 people online at once.

"One org at target" means 20,000 accounts, 30,000 contacts, 10,000 deals, 5,000 leads, 25,000 activities, 5,000 tasks and 5,000 quotes and Dispatch jobs. Where this page says "an org of 20,000 records", it means that same mix, smaller.

**How sure this is.** It comes from reading the code and from measuring made-up rows on one fast computer. No database, server or real data was used.
- Counts marked **measured** come from those rows. **Estimate** means worked out, not seen.
- A range runs from fully filled-in rows (fails sooner) to nearly empty rows (fails later).
- "From memory" means a limit of an outside service that nobody checked.

---

## 1. The answer in five lines

1. **What should work today:** an org of about 15,000 records, if it has under about 2,000 deals, 2,000 quotes and 5,000 each of accounts, contacts and activities. This is worked out, not tested.
2. **What breaks first for an org:** at about 18,000 to 25,000 records (5,300 to 7,000 contacts, or 2,200 to 5,300 deals), the app can no longer load a list. Admins, Managers and Dispatchers lose the screens that need it, and Try again fails the same way. Sales Reps keep working.
3. **What breaks first as customers are added:** the morning digest email runs out of time at about 100 to 120 members who share the same hour, which is two or three orgs of 50. The nightly scores and the deal alerts fail at a handful of large orgs.
4. **Why:** nearly every screen and job asks for everything, and works out the answer afterwards. Netlify will not send an answer over 6 MB, and Neon will not send one over 64 MB.
5. **The way there:** 12 batches, plus one only if a load test asks for it. Three get the background jobs ready for many customers, five more take an org to 25,000 records, one makes backups safe past 50,000, and three reach 100,000. No rewrite is needed.

---

## 2. The confirmed limits, in the order they are met

### 2a. As one org grows

"Org size" is the total records at which that list reaches its limit in the usual mix. An org with unusually many deals or quotes meets those rows sooner.

| # | Org size | The count | What the member sees | Where |
|---|---|---|---|---|
| 1 | about 5,000 | 4,900 to 5,500 records in a downloaded backup file (6 MB) | Restoring from the file is refused in words. A stored backup still restores. | src/Tabs/settings/data/BackupDetail.jsx:114, :276 |
| 2 | 10,000 and up, slowly | Importing contacts: about 1 s of frozen window per 1,000 rows at 10,000 records, 5 to 10 s at 50,000 and over. Deals: about 14 s per 1,000 rows at 100,000 (measured) | The import window freezes at Preview, then again at the duplicate check. | src/utils/importLinks.js:328, :352, :368; src/utils/pickLink.js:104-122; src/components/modals/CsvImportModal.jsx:434 |
| 3 | 18,000 to 23,000 | 5,900 to 7,000 contacts (6 MB); about 10% fewer if the platform counts the wrapped text (from memory) | "Contacts could not be loaded." Home, Tasks, Accounts, Contacts and Reports are not drawn for an Admin, Manager or Dispatcher. No deal, account, contact, task or activity window opens. | netlify/functions/contacts.mjs:91; src/utils/listLoads.js:43-54, :63 |
| 4 | 22,000 to 31,000 | 4,300 to 6,000 accounts, or 6,500 to 9,200 contacts | Settings' duplicate review never answers: every pair is compared and 60 s runs out. At target it would need 10 to 20 minutes. | netlify/functions/duplicates.mjs:254-260, :299-306 |
| 5 | 25,000 to 53,000 | 2,490 to 5,300 deals (6 MB) | With deals missing too, only Leads, Documents and Settings are drawn for those roles. | netlify/functions/opportunities.mjs:398 |
| 6 | 25,000 to 41,000 | 6,340 to 10,300 activities (6 MB) | As row 3, and Pipeline and Sales Manager wait too. | netlify/functions/activities.mjs:107 |
| 7 | about 27,000 | About 8,000 rows of one table (4 MB, estimate) | "Download now" is refused in words and points to a scheduled export, which works. | netlify/functions/export-runs.mjs:33, :142 |
| 8 | 28,000 to 37,000 | 5,600 to 7,400 accounts (6 MB) | As row 3; Dispatch waits for accounts too. | netlify/functions/accounts.mjs:284 |
| 9 | 20,000 to 50,000 (hidden today by row 3) | Contacts on All: 0.2 s at 10,000 records, 4 s at 50,000, 12 to 44 s at 100,000, at every change (measured). On Mine about 0.4 s. | The page freezes. Every contact is compared with every deal. A phone is 5 to 10 times slower (from memory). | src/Tabs/ContactsTab.jsx:674-678; src/utils/contactDeals.js:50; src/App.jsx:896 |
| 10 | 50,000 to 100,000 (hidden today) | The bell: 0.6 s at 50,000 records, 2 to 2.7 s at 100,000, every minute and at every save. The closed merge window adds about 1.8 s at every save (measured). | Short freezes on every page for an Admin or a Manager. | src/App.jsx:1276-1281, :1338; src/components/modals/MergeReviewModal.jsx:74-75; src/components/layout/ModalLayer.jsx:1466 |
| 11 | 50,000 to 84,000 | 2,490 to 4,200 quotes (6 MB) | The Quotes tab is not drawn. | netlify/functions/quotes.mjs:399-402 |
| 12 | about 54,000 (estimate) | "Run backup now" has 6 s to store the file | The press may fail each time. It depends on the storage speed. The nightly job has 60 s. | netlify/functions/backup.mjs:892; netlify/functions/_backupStore.mjs:43 |
| 13 | 59,000 to 96,000 | 2,930 to 4,800 Dispatch jobs (6 MB) | "Dispatch data failed to load", the whole tab. Jobs only add up: 20 a day reaches it in about 146 working days. | netlify/functions/dispatch-jobs.mjs:622-627; src/Tabs/DispatchTab.jsx:6562-6585 |
| 14 | 77,000 to 85,000 | The backup reads every table in one database call (64 MB) | **No new backup of that org, by the job or the button**, if the 64 MB limit covers the whole call. Likely, not confirmed. | netlify/functions/_backupStore.mjs:238-253 |
| 15 | about 88,000 | 4,400 invoices (6 MB) | The Invoices view fails; the rest of Dispatch stands. | netlify/functions/invoices.mjs:153 |
| 16 | past 40,000 | Restoring a stored backup lands 27,000 to 41,000 rows a press (estimate) | Three to five presses at target. The stored file, 111 to 148 MB, must also be read inside 6 s, or the press fails before it starts. | netlify/functions/backup.mjs:380-406, :941; src/utils/jobTime.js:13 |
| 17 | about 100,000 | All in one draw: 16,000 accounts or 30,000 contacts | A computer turns sluggish past about 2,000 to 3,000 rows; a phone may lose the page at about 10,000 (estimates). | src/Tabs/AccountsTab.jsx:599; src/Tabs/ContactsTab.jsx:902 |

**A data case to know about.** A contact or a deal with a company name typed but no link to an account costs about 16 to 19 ms each, on every page, at 20,000 accounts. If 5% of records were like that, one change would freeze the page for about 37 s (estimate). We do not know how many such records any real org has. It is at src/utils/pickLink.js:104 and src/utils/accountRecords.js:56. One account delete re-reads names the same way for each open deal with no link (src/utils/dealHolds.js:111-123): about 40 s with 10,000 of them.

### 2b. As customers are added

These count orgs or members, not one org's records. "Full-size" is an org at target.

| # | The count | What happens | Where |
|---|---|---|---|
| 1 | About 24 to 30 members a run, 100 to 120 in one local hour (estimate) | **The daily digest.** Members not reached inside their hour get none that day. 08:00 is the default, so one time zone shares one hour. | netlify/functions/digest.mjs:155-186; src/utils/localHour.js:17 |
| 2 | 3 to 5 managers a run, after all the members | **The Monday team digest** rarely gets a turn. Each reads the org's deals, tasks and activities whole, about 39 MB. | netlify/functions/digest.mjs:290-323 |
| 3 | 1 or 2 full-size orgs the first night, 4 to 8 after that | **Lead scores.** The orgs not reached are probably the same ones each night. | netlify/functions/score-leads-batch.mjs:74-75, :153-163 |
| 4 | About 3 full-size orgs | **Deal scores.** The job has no stop of its own; Netlify ends it at 30 s with no count of who was missed. | netlify/functions/score-deals-batch.mjs:21-46 |
| 5 | About 3 full-size orgs whose alert hour is the same (29,000 deals, 64 MB) | **Deal alerts, overdue-task rules and renewal notices stop for every org due in that run.** | netlify/functions/pipeline-alerts.mjs:682-683, :713-714 |
| 6 | About 15 orgs a run | Even when the read works, an org's share is 46 s of 720 s. Orgs with the most alerts go last. | netlify/functions/pipeline-alerts.mjs:642-663; src/utils/alertShare.js |
| 7 | 15 to 30 reports due at the same time (estimate) | **Scheduled report emails** past that miss their 15 minutes and are skipped. | netlify/functions/report-deliveries.mjs:204-228; src/utils/reportDelivery.js:32 |
| 8 | 105,000 to 122,000 tasks in all orgs, done ones included (21 to 24 full-size orgs) | **Task text reminders stop for everyone.** Cost comes first: at 10 full-size orgs the job reads about 1.2 TB a month. | netlify/functions/task-reminders.mjs:148-149, :191 |
| 9 | About 114,000 to 159,000 Dispatch customers in all orgs | **Renewal notices** stop for every org. | netlify/functions/pipeline-alerts.mjs:713 |
| 10 | About 100 orgs with a quote waiting, some months in (estimate) | **Quote approval reminders** run past 30 s; the orgs late in the list are not reminded. | netlify/functions/quote-reminders.mjs:32-47 |
| 11 | About 25 million audit rows; months to a year at target (estimate) | **The backup job stops for every org.** Its first step scans the whole audit log. | netlify/functions/backup-runs.mjs:155-161; db/schema.ts:357 |

**What holds at the target:** imports of 400 rows a request, scheduled exports, webhooks and the audit stream, Sales Manager's figures, global search, sign-in checks, and keeping orgs apart. Every request for tenant rows starts from the org, and every such table has an index that starts with it.

---

## 3. The build plan

Sizes: S is one short batch, M one ordinary batch, L one large batch that may be split. "Schema step" means a script in `db/` that you run. Everything is additive: nothing is dropped, and no existing column changes.

### Needed now: 5,000 records an org, and more customers

At 5,000 records an org the screens hold. The jobs are what fail as customers are added.

**Batch 1. Indexes, while the tables are small.** Size S.
- An index is a sorted lookup the database keeps, so it need not read every row. This makes jobs and lookups quick; it moves none of the 6 MB limits by itself.
- Files: a new `db/apply-scale-indexes.mjs`, `db/schema.ts`.
- What it adds, one at a time and without locking (`CREATE INDEX CONCURRENTLY`):
  - audit_log: `(org_id, timestamp, id)`, `(org_id, entity_id, timestamp)`, and a small one for failed-backup rows
  - recommendation_log: `(org_id, opportunity_id, action_type, dismissed_at)` and `(org_id, dismissed_at)`
  - automation_runs: `(org_id, automation_id, created_at)`
  - tasks: `(due_date, org_id)` for open tasks with a time
  - quotes: `(org_id, opportunity_id)`, and one for quotes waiting on approval
  - `(org_id, account_id)` on deals, contacts, activities and tasks
  - `(org_id, created_at, id)` on quotes, dispatch_jobs, invoices, documents and dispatch_customers, for Batch 5
  - accounts by lower-cased name; contacts by lower-cased email and personal email
  - a list index (GIN) on `contact_ids` for deals and activities
  - `(org_id, assigned_tech_id)` on dispatch_jobs, for Batch 11
- It also adds one small table saying when each job last served each org, for Batch 3, and declares `dispatch_jobs_org_quote_idx`, which exists only in `db/apply-invoices.mjs:29` today.
- Needs from you: a yes to the schema step on the shared database, and running it.
- Unblocks: Batches 2, 3, 5, 11 and 12.
- Proven by: listing the indexes on both databases before and after, each one valid; `EXPLAIN` on the test database for the partial ones.

**Batch 2. Jobs ask only for what is due.** Size M.
- Files: `task-reminders.mjs`, `pipeline-alerts.mjs`, `quote-reminders.mjs`, `report-deliveries.mjs`, `backup-runs.mjs`, `digest.mjs`, `recommendation-log.mjs`.
- What changes:
  - Task reminders read only open tasks with a time, due today or a day either side, and only members with texts on. A minute that was missed is caught up.
  - Alerts read one org at a time, and its past alerts once instead of once for each alert.
  - Quote reminders work out who is due in one read. The backup job lists orgs without scanning the audit log.
  - Judging recommendations runs 20 at a time instead of all at once.
- Needs from you: nothing.
- Unblocks: table 2b rows 5, 8, 9 and 11.
- Proven by: tests that run each job on made-up orgs and check the statements carry their filters; the same people messaged as before; one org's failure leaving the others served.

**Batch 3. Jobs get 15 minutes and a fair turn.** Size L. It can be split: digests and reports, then scores and alerts.
- Files: `digest.mjs`, `score-leads-batch.mjs`, `score-deals-batch.mjs`, `_dealScore.mjs`, `report-deliveries.mjs`, `quote-reminders.mjs`, `pipeline-alerts.mjs`, `send-email.mjs`, `_jobTrigger.mjs`, `_jobDispatch.mjs`, `netlify.toml`, and a `-background.mjs` file for each job moved.
- What changes:
  - These jobs move to the background pattern that backups, exports and alerts already use.
  - The org served longest ago goes first. The Monday digest reads an org once for all its managers.
  - Mail goes out several at a time, and "too many requests" from the mail service is waited for and tried again.
  - A report that is late is still sent.
- Needs from you: Batch 1's table. Check the mail service's sending rate; about 2 a second is from memory, and at that rate 5,000 digests take about 42 minutes.
- Unblocks: table 2b rows 1 to 4, 6, 7 and 10.
- Proven by: a run cut short, then a second run that serves the rest and sends nothing twice; two runs at once, one of them standing down; one morning watched on dev.

### Needed at 25,000 records an org

Batches 4 and 5 remove the first real break. Batch 6 must go out with Batch 5 or straight after it: once the lists load, the freezes show.

**Batch 4. The database picks the rows, and one record can be asked for.** Size M.
- Files: `accounts.mjs`, `contacts.mjs`, `opportunities.mjs`, `activities.mjs`, `tasks.mjs`, `leads.mjs`, `quotes.mjs`, `documents.mjs`, `src/App.jsx`, `src/hooks/useQuotes.js`, `src/hooks/useDocuments.js`, `src/Tabs/QuotesTab.jsx`.
- What changes:
  - A rep's load reads about 1/50 of the rows instead of all of them. A Technician's reads none.
  - An email link, and a quote's New version, fetch one record or one deal's quotes instead of every one.
- Needs from you: nothing.
- Unblocks: the morning rush. Today any role's load pulls 47 to 87 MB from the database.
- Proven by: the who-sees-what tests (tests/row-matrix.test.mjs) unchanged for all six roles, including a blank owner and the "unassigned deals" switch; a check signed in as Karen.

**Batch 5. Lists arrive in pages.** Size M.
- Files: the eight above plus `dispatch-jobs.mjs`, `dispatch-customers.mjs` and `invoices.mjs`; `src/utils/listLoads.js`; the list hooks in `src/hooks/`; `src/Tabs/DispatchTab.jsx`.
- What changes: each list is asked for in pages of up to 2,000 rows (500 to 1,000 for deals, quotes and jobs) until none are left. Only then is it called read. The screens keep working on whole lists, so few of them change.
- For the builder:
  - Page on `(created_at, id)`, compared as text as audit-log.mjs:70-81 does.
  - Rows no longer arrive sorted by name or date, so each reader that relies on that must sort for itself.
  - Rows restored with an old date while pages are being read need a rule.
- Needs from you: nothing beyond Batch 1.
- Unblocks: table 2a rows 3, 5, 6, 8, 11, 13 and 15.
- Proven by: a made-up org of 25,000 rows, every page under 4.5 MB; no row twice and none missing with rows added between pages; a failed page leaving the list "not read".

**Batch 6. Look things up instead of searching everything.** Size M.
- Files: `src/App.jsx`, `src/utils/pickLink.js`, `accountRecords.js`, `contactDeals.js`, `importLinks.js`, `dealHolds.js` and `mergeWindow.js`, `MergeReviewModal.jsx`, `AppHeader.jsx`, `KanbanView.jsx`, and the Accounts, Contacts, Reports, Quotes and Dispatch tabs.
- What changes:
  - A few shared lookups are built once per list: accounts by id and by name, sub-accounts by parent, last activity by deal, open deals by contact. Three tried on made-up rows took 4 to 25 ms where the search took 1 to 3 s.
  - The merge window counts only while it is open. The bell draws its first 50 entries and says how many there are.
  - App's shared lists stop being rebuilt at every keystroke.
- Needs from you: nothing.
- Unblocks: table 2a rows 2, 9 and 10, and the unlinked-record case.
- Proven by: old and new rules answering the same on random made-up orgs, twins and merged-away records included; tests that count steps, not milliseconds.

**Batch 7. Draw 200 rows, then "Show more".** Size M.
- Files: `AccountsTab.jsx`, `ContactsTab.jsx`, `LeadsTab.jsx`, `PipelineTab.jsx`, `KanbanView.jsx`, `DispatchTab.jsx` and one shared component.
- What changes: long lists draw 200 rows with the true total. Pipeline builds only the phone or the computer layout, not both.
- Needs from you: nothing. A button is a smaller change than a list that draws as you scroll.
- Unblocks: table 2a row 17.
- Proven by: totals still counting every row; Select all ticking only what is on screen, as today's rule says; a phone-size browser check.

**Batch 8. Duplicate review that finishes.** Size M.
- Files: `netlify/functions/duplicates.mjs`, `src/hooks/useMerge.js`, the review screen in Settings.
- What changes: records are grouped first (same email, phone, web address, or a similar start to the name), and only those in one group are compared.
- Needs from you: to know that two names alike but starting differently, with nothing else in common, may no longer be offered.
- Unblocks: table 2a row 4.
- Proven by: today's scan and the new one compared on made-up orgs of 2,000, listing every pair the new one misses.

### Needed before any org passes 50,000

**Batch 9. Backup and restore in parts.** Size L. Split it: backup first, then restore.
- Files: `_backupStore.mjs`, `backup.mjs`, `backup-runs.mjs` and its background file, `BackupDetail.jsx`, a new restore background file.
- What changes:
  - A backup reads a table a page at a time and stores compressed parts with a contents list.
  - "Run backup now" starts the same background job. A restore runs in the background and shows its progress.
  - A downloaded file is uploaded to the store first, so the 6 MB limit on it goes. Old backups still restore.
- Needs from you: question 3 below, and a schema step for the restore's progress.
- Unblocks: table 2a rows 1, 12, 14 and 16.
- Proven by: a full round trip on the test database (back up, empty a made-up org, restore, compare every row); a restore stopped halfway and gone on with; erased people still left out.

### Needed at 100,000 records an org

After Batches 1 to 9 a full-size org loads, but an Admin's load is still about 84 to 124 MB in more than 50 requests. That is too much. These bring it down.

**Batch 10. Lighter lists, and history when asked for.** Size L.
- Files: the CRM list functions, `listLoads.js`, the record rails, `ReportsTab.jsx`, `HomeTab.jsx`, `TasksTab.jsx`, `SalesManagerTab.jsx`, `useMerge.js`, `ModalLayer.jsx`.
- What changes:
  - Lists carry only the fields that lists draw. Notes and histories arrive when a record opens.
  - Activities load for the last 90 days; tasks load as open plus the last 90 days. A record's own Activity tab asks for that record's whole history, and a report asks for its own dates.
  - The server says each deal's last activity day.
  - A merge or an import reads again only what it changed.
- What it gives: an Admin's load drops to about 50 MB. Measured on made-up rows: accounts 21 to 12 MB, contacts 31 to 15, deals 24 to 11. The rest is an estimate.
- The risk: a figure must never be worked out from 90 days as if it were everything. The rule "a list that was not read is never a list of none" must grow to "a list read in part says so", with its own test.
- Needs from you: question 4 below.
- Unblocks: the target, on a computer.
- Proven by: every report and figure the same as before on one made-up org; the load test in part 4.

**Batch 11. Dispatch by date.** Size M.
- Files: `dispatch-jobs.mjs`, `dispatch-customers.mjs`, `_techScope.mjs`, `dispatch-schedule-blocks.mjs`, `dispatch-plan-visits.mjs`, `invoices.mjs`, `DispatchTab.jsx`.
- What changes: the tab loads open and unscheduled jobs, plus those from 30 days back to 90 ahead. Older ones come by search. A Technician's phone reads only their own jobs and those customers. Won deals waiting for a job show the last 90 days, with a count of older ones.
- Needs from you: nothing, unless you want a different window.
- Unblocks: Dispatch year after year, since jobs only add up.
- Proven by: a job outside the window still found by its number, its customer and its invoice; a technician check on a phone.

**Batch 12. Big saves stop re-reading the company.** Size L. Do it in order of use.
- Files: `accounts.mjs`, `contacts.mjs`, `leads.mjs`, `merge.mjs`, `opportunities.mjs`, `email-inbound.mjs`, `_contactNames.mjs`, `_openDeals.mjs`, `src/utils/dealPeople.js`, `src/utils/accountParent.js`, `src/hooks/useAccounts.js`, `src/Tabs/LeadsTab.jsx`, `settings.mjs`.
- What changes:
  - Inbound email looks up its addresses instead of reading every contact.
  - An import that renames contacts builds one directory, not one per deal. Today that is about 12 s for 400 rows.
  - "Auto-assign all" and saves on ticked leads go in groups, not thousands of requests at once.
  - Deleting many accounts, contacts or deals is one request per group.
  - Rescoring every deal after a Settings save moves to the background.
- Needs from you: nothing.
- Unblocks: ordinary saves staying quick when 250 people are online.
- Proven by: tests that count statements per save; the existing merge, delete and import tests unchanged.

**Batch 13. Only if the load test says so: Accounts and Contacts searched on the server.** Size L.
- These two lists are more than half of what is left to load. Server search would let a phone open a full-size org as an Admin.
- It touches every place that matches a name to an account, which is why it is last and may never be needed.

**The order in one line:** 1, 2, 3 for more customers; 4, 5, 6, 7, 8 for 25,000; 9 before 50,000; 10, 11, 12 for 100,000. If one large customer comes before many small ones, do 1, 4, 5 and 6 first.

---

## 4. What only a load test can tell

It must run on a separate copy: its own empty database, its own test site, made-up data, and the mail, text and Slack keys left out. Dev will not do, because dev and production share one database.

| Question | Why it matters |
|---|---|
| Does Neon's 64 MB limit cover a whole call of many statements, or each one? | Decides whether backups fail at about 80,000 records (2a row 14). |
| What does Netlify answer past 6 MB, and does it count compressed size? | Decides the page size, and whether compression alone buys time. |
| How long does the database take to send 13 to 19 MB, and how much does it sort in memory? | No timing here was measured on Neon. |
| Does the database use the small partial indexes for the statements the app really sends? | Needs `EXPLAIN` on real tables. |
| How fast does the file store take and give a 100 MB file? | Decides rows 12 and 16. |
| What happens when 100 people sign in within 10 minutes? | An estimated 8.7 GB and 1,400 requests today; far less after Batch 4. |
| How does a phone cope with an Admin's load? | Decides Batch 13. |

**The smallest useful test, in three steps:**
1. **One org at target, one person.** Load 100,000 made-up records. Open every tab as an Admin, take a backup, restore it into a second org, and run `EXPLAIN` on ten statements. This answers the first five questions. Do it after Batch 1.
2. **Four orgs at target, 250 members, one run of each job.** Copy the org three times inside the database, set every member's alert time to the same hour, and let mail end at a stand-in. Do it after Batch 3.
3. **250 made-up people signing in over 10 minutes, then saving once every 30 seconds for 15 minutes.** Do it after Batch 6, and again after Batch 10.

A hundred full-size orgs would be 10 million rows. Leave that until step 2 looks healthy.

---

## 5. Questions for you

1. **May I add about 24 indexes and one small table to the shared database, in one schema step?** Recommended: yes, now. Nothing is removed, and it is quickest while the tables are small. Each index makes saves very slightly slower.
2. **How long should the automation and alert histories be kept?** Nothing trims them today. Recommended: automation runs 90 days, alert history 13 months. No trimming is built until you decide. The audit log is not asked: it is kept with no age limit while the account is active (Jeff, 15 Dec, Q109 B), so Batch 1's indexes are what keep it quick.
3. **Must a backup show every table at the very same moment?** Today it does. At full size it is far simpler to read the tables one after another, seconds to a minute apart. Recommended: accept that. A record saved in that minute may be in one table and not yet in another, and the restore already checks links.
4. **At 100,000 records, may the screens open on the last 90 days of activities and finished tasks, with older ones loaded when asked for?** Recommended: yes. Records and reports would still reach all history. It would also mean an Admin of a full-size org works on a computer first, with phones promised only after a test.
5. **May I set up a separate database and test site for the load test?** Recommended: yes, after Batch 1. It is made-up data only, and you would create the accounts. It may cost a little for the days it runs; I have not checked prices.

---

## 6. What was not covered

- **Nothing was run on Neon or Netlify.** Every database, mail and job time is an estimate. Which indexes really exist was not checked.
- **No live data was read.** Long notes, long email bodies and long deal histories would bring every count down.
- **From memory, to be checked:** the mail, text, Slack and Clerk rate limits, Neon's price for data sent, how many functions Netlify runs at once, and how a phone compares with a computer.
- **Assumed figures:** how many tasks, saves and audit rows a person makes in a day, how many Dispatch customers an org has, and how evenly records are shared among 50 people.
- **Not studied:** what 100 orgs' saves do to the database's size and connections, the plan-visit generator, the settings row when it holds a large logo, the calendar, the Funnel and Forecast drawings, and the technician's phone pages.
- **Left out because a checker did not uphold it:** clearing all contacts at once. No screen sends it, and it ends early.
- **Corrected after checking:** the backup limit is about 77,000 to 85,000 records, not 52,000; the import freeze comes mainly from matching account names; and when contacts alone fail to load, Pipeline, Quotes, Dispatch, Leads and Sales Manager still draw.
- The readers' and checkers' own notes were working files and are not kept in the repo. The code behind every row of tables 2a and 2b was opened again for this page; the counts are the readers' and checkers'.
