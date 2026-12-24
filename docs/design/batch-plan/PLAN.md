# The open fixes, in batches — the plan (14 Dec 2026)

Jeff, 14 Dec: "please arrange all the open fixes into batches that can most efficently be resolved"; and, of its 17 questions, "I will take all the recomendations" (ANSWERS.md beside this file).

**What this is.** The order in which docs/OPEN_ITEMS.md's open items are taken, grouped so items touching the same files or the same rule share one batch's overhead (gates, tests, harness proof, review, five docs). OPEN_ITEMS stays the one list of what is open: a batch removes its items there in its own commit, as guide §22 says; this file only orders them. Jeff sets the order — a change to it is made here, in the commit that makes it.

**How it was made** (read-only; nothing in the repo changed): 15 readers listed every open item of OPEN_ITEMS at d9c8622 (947), three planners grouped them by files, by risk and by order, a fourth merged the three; three critics checked that against the code and docs (40 problems, all fixed), two checkers the revision (26, all fixed), a last check the questions (14, fixed by hand after reading the code each cited). 62 items were found missing from the list and are filed by D0 (or were already in OPEN_ITEMS under no id, and are named here).

**Item ids** are this plan's own labels: `<OPEN_ITEMS section>/<slug>`, `new/<slug>` for one the plan added. The place in brackets is where the item stood in OPEN_ITEMS at d9c8622 (line numbers drift as the file changes — search the words).

**Sizes.** L about one session; M half; S an hour or two. Steps marked **(Jeff)** are his alone: browser checks, decisions, dashboards, data writes, pushes and ships.

## The order

| # | Step | Who | Size | Items |
|---|---|---|---|---|
| 1 | D0 Docs: strike closed entries and file what the reviews left | Claude | M | 6 |
| 2 | Harness hang check before any full run | Claude | S | 3 |
| 3 | Prod ship 1: 7.6 (QUEUED §1 item 7) | Jeff | — | 11 |
| 3a | Rule runs awaited, and an address with a space refused (added 15 Dec) | Claude | M | 2 |
| 4 | Sitting: rep-deals B4, B5, B6 browser checks | Jeff | — | 8 |
| 5 | Scoped run and dev push 1 (with the dev rep-path check) | Jeff | — | 2 |
| 6 | Decisions: tooling and house files | Jeff | — | 4 |
| 7 | B7 Reports gate and slicer by member id — **built 16 Dec (§0.361)** | Claude | L | 7 |
| 8 | B8 Reports Performance by id — **built 16 Dec (§0.362, with 9)** | Claude | L | 3 |
| 9 | B9 Saved-report templates and saved-report saves — **built 16 Dec (§0.362, with 8)** | Claude | L | 16 |
| 10 | B10 Activity History by id — **built 16 Dec (§0.363)** | Claude | L | 10 |
| 11 | Reports' Contacts on this deal panel (Q7) — **built 16 Dec (§0.364, with 12)** | Claude | L | 5 |
| 12 | B11 Report engine owner dimensions and deliveries — **built 16 Dec (§0.364, with 11)** | Claude | L | 6 |
| 13 | Sitting: B7-B11 browser checks — **passed 17 Dec (state §0.361-§0.364)** | Jeff | — | 1 |
| 14 | Scoped run and dev push 2 — **done 19 Dec, with push 3 as one (`c8a34ef..187c55a`, 10,801 of 10,801)** | Jeff | — | 1 |
| 15 | B12a The owner named by id on writes (server) — **built 17 Dec (§0.365, with 16; pushed to dev 19 Dec)** | Claude | L | 5 |
| 16 | B12b The deal rep gate — **built 17 Dec (§0.365, with 15; pushed to dev 19 Dec)** | Claude | M | 2 |
| 17 | B12c The deal window's Sales Rep picker by id — **built 17 Dec (§0.366, with 18-20; pushed to dev 19 Dec)** | Claude | M | 4 |
| 18 | B12d The task assignee picker and the task rail — **built 17 Dec (§0.366, with 17, 19, 20; pushed to dev 19 Dec)** | Claude | M | 7 |
| 19 | B12e The contact owner picker — **built 17 Dec (§0.366, with 17, 18, 20; pushed to dev 19 Dec)** | Claude | S | 2 |
| 20 | B12f The lead pickers by id — **built 17 Dec (§0.366, with 17-19; pushed to dev 19 Dec)** | Claude | M | 4 |
| 21 | B13 SPIFF claims by rep id — **built 17 Dec (§0.367, with 22; the column on the TEST database and the shared database; pushed to dev 19 Dec)** | Claude | L | 5 |
| 22 | SPIFF claims endpoint hardening — **built 17 Dec (§0.367, with 21; pushed to dev 19 Dec)** | Claude | M | 6 |
| 23 | Sitting: B12a-B13 browser checks — **passed 18 Dec (state §0.365-§0.367; "+ New Rep" and a lead create not run: each may send email)** — then scoped run and dev push 3 — **pushed 19 Dec** | Jeff | — | 2 |
| 24 | Prod ship 2: rep-deals B1-B13 (B7-B13 under (b)) | Jeff | — | 1 |
| 25 | Sitting: dashboards (Netlify, Anthropic, Clerk, Neon, Cloudflare, Intuit, Twilio, Resend) | Jeff | — | 17 |
| 26 | Sitting: read-only database counts | Jeff | — | 6 |
| 27 | Rep-deals follow-ups A1: the Viewing slice prefill and its Stay-here edge — **built 18 Dec (§0.368, with 28-30; pushed to dev 19 Dec)** | Claude | M | 2 |
| 28 | Rep-deals follow-ups A2: an account Owner picker — **built 18 Dec (§0.368, with 27, 29, 30; pushed to dev 19 Dec)** | Claude | M | 1 |
| 29 | Rep-deals follow-ups A3: owner by id on the other screens, Mine and the former-member cell — **built 18 Dec (§0.368, with 27, 28, 30; pushed to dev 19 Dec)** | Claude | M | 4 |
| 30 | Rep-deals follow-ups A4: the other owner pickers on one role rule — **built 18 Dec (§0.368, with 27-29; pushed to dev 19 Dec)** | Claude | L | 2 |
| 31 | Rep-deals follow-ups B: member rename carry and rep gates on imports — **built 18 Dec (§0.369; the rename carry not built — rep-deals Q4 A; pushed to dev 19 Dec)** | Claude | M | 5 |
| 32 | Figures follow-ups: quota pace, digest copies, Commit — **built 19 Dec (§0.370; harness deferred; pushed to dev 21 Dec)** | Claude | L | 9 |
| 33 | Sales Manager saves, forecast and coaching notes — **built 19 Dec (§0.371; harness deferred; pushed to dev 21 Dec)** | Claude | L | 15 |
| 34 | Deal window fixes and its stale save — **built 20 Dec (§0.372; harness deferred; pushed to dev 21 Dec; its column on the shared database 20 Dec)** | Claude | L | 13 |
| 35 | Leads tab and lead requests — **built 20 Dec (§0.373; harness deferred; pushed to dev 21 Dec)** | Claude | L | 11 |
| 36 | Scoped run and dev push 4 (after Leads tab) — **§0.368's and §0.369's browser check done 19 Dec; the scoped run over `d8f0f10b` GREEN 20-21 Dec (11,077 entries, four copies, 6 h 17 min; its survivor fixed in `b134c82d`; a red control regraded, 40 of 40); then the scoped run over `c8ded0d3` GREEN 21 Dec (12,095 of 12,095); pushed 21 Dec (`187c55a..3cfd81f`, §0.370-§0.385; Jeff: "Push to dev"; Tests GREEN); the browser check's last steps wait for Jeff; its step 1 found a win asked no reason — §0.386 built 21 Dec (the Closed Won reason dialog; harness deferred; not pushed), its browser check passed; step 4 found no way to another pipeline — §0.387 built 21 Dec (the pipeline chips and the notice's Show; harness deferred; not pushed), its browser steps passed; step 6 asked for a lead routing setting — §0.388 built 21 Dec (Lead routing on Settings → Features; harness deferred; not pushed)** | Jeff | — | 1 |
| 37 | Decisions: deals and pipeline | Jeff | — | 9 |
| 38 | Pipeline tab follow-ups, board drags and the selection rule — **built 20 Dec (§0.374; harness deferred; pushed to dev 21 Dec)** | Claude | L | 15 |
| 39 | Settings Pipelines, stage saves and stage colours — **built 20 Dec but the colours, which wait for Jeff (§0.375; harness deferred; pushed to dev 21 Dec)** | Claude | L | 12 |
| 40 | Deals endpoint: imports, stage races and rescore — **built 20 Dec (§0.376; harness deferred; pushed to dev 21 Dec)** | Claude | L | 8 |
| 41 | Data writes by Jeff's hand (real UKG and demo orgs) | Jeff | — | 16 |
| 42 | Decisions: merges, deletes and restores | Jeff | — | 13 |
| 43 | Accounts and Contacts lists and readers — **part built 20 Dec (§0.377; harness deferred; pushed to dev 21 Dec); the rest waits for Jeff's answers** | Claude | L | 11 |
| 44 | Account rail, its stale save and twin account names — **name part built 20 Dec (§0.378), the rail's stale save built 20 Dec (§0.379), the merge words built 21 Dec (§0.380); harness deferred; pushed to dev 21 Dec; the tasks list and the twins' tell-apart wait for Jeff** | Claude | L | 15 |
| 45 | Merged-away rails and lookups — **built 21 Dec (§0.381, §0.382; harness deferred; pushed to dev 21 Dec) but two items waiting for Jeff (OPEN_ITEMS "Left by §0.382" (a))** | Claude | L | 8 |
| 46 | Account deletes and Undo — **part 1 built 20 Dec (§0.383; harness deferred; pushed to dev 21 Dec); part 2: the move answer built 20 Dec (§0.384; harness deferred; pushed to dev 21 Dec); part 3 built 21 Dec (§0.389; harness deferred; not pushed); two items wait for Jeff** | Claude | L | 9 |
| 47 | Contact merge moves every link — **part 1 built 21 Dec (§0.390), part 2 built 21 Dec (§0.391); harness deferred; not pushed; Dispatch's half built 22 Dec (§0.392)** | Claude | L | 10 |
| 48 | Decisions: documents and what other roles see | Jeff | — | 3 |
| 49 | Documents and what a merge moves (with the document_links index) — **documents built 22 Dec (§0.393; harness deferred; not pushed); draft invoices built 22 Dec (§0.394); the index, the owner's id and the R2 sweep wait for Jeff** | Claude | L | 11 |
| 50 | Merge Undo races and D22 edges — **built 22 Dec (§0.395; harness deferred; not pushed)** | Claude | L | 7 |
| 51 | Tasks and activities: QuickLog, rail, endpoints and Undo — **built 22 Dec (§0.396, §0.397; harness deferred; not pushed)** | Claude | L | 18 |
| 52 | Typed lists cut and ranked, and search field keys — **built 22 Dec (the lists §0.398, the keys §0.399; harness deferred; not pushed)** | Claude | L | 4 |
| 53 | Scoped run and dev push 5 (after Typed lists) | Jeff | — | 1 |
| 54 | Decisions: owners, managers and pipeline scope | Jeff | — | 5 |
| 55 | Decisions: members and profiles | Jeff | — | 6 |
| 56 | App shell: profile panel, loads and org switch — **built 22 Dec (§0.400-§0.402; harness deferred; not pushed; one question left for Jeff, "Left by §0.400-§0.402" (a))** | Claude | L | 19 |
| 57 | Layers, Escape, popovers and draggable windows — **built 22 Dec (§0.403, §0.404; harness deferred; not pushed)** | Claude | L | 18 |
| 58 | Bell, badges and the Notifications tab — **built 22 Dec (§0.405; harness deferred; not pushed; three questions left for Jeff, "Left by §0.403-§0.405" (a))** | Claude | M | 9 |
| 59 | Members server: users.mjs saves, emails and Clerk sync — **built 22 Dec (§0.406; harness deferred; not pushed; one question left for Jeff, "Left by §0.406" (a))** | Claude | L | 19 |
| 60 | Settings Users profile page — **built 22 Dec (§0.407; harness deferred; not pushed; one question left for Jeff, "Left by §0.407" (a))** | Claude | L | 15 |
| 61 | Settings Teams and Territories pages — **built 22 Dec (§0.408; harness deferred; not pushed; one question left for Jeff, "Left by §0.408" (a))** | Claude | L | 14 |
| 62 | settings.mjs keys, checks and percents — **built 22 Dec (§0.409; harness deferred; not pushed; one question left for Jeff, "Left by §0.409" (a))** | Claude | L | 9 |
| 63 | 4b-4 Settings lists: links and delete guards — **built 22 Dec (§0.410; harness deferred; not pushed; small questions left for Jeff, "Left by §0.410" (a))** | Claude | L | 5 |
| 64 | Decisions: settings UI and email templates | Jeff | — | 3 |
| 65 | Settings panel saves, leave guards and refusal words, with Lead routing's own page — **built 22 Dec (§0.411; harness deferred; not pushed)** | Claude | L | 16 |
| 65a | Home's SPIFFs card: Approved and Rejected buttons (added 22 Dec) — **built 22 Dec (§0.412; harness deferred; not pushed)** | Claude | S | 1 |
| 66 | Sales-process settings panels — **built 22 Dec (§0.413, §0.414; harness deferred; not pushed)** | Claude | L | 11 |
| 67 | Connected apps and calendar connect | Claude | L | 10 |
| 68 | Audit log, server audit rows and Security health | Claude | L | 12 |
| 69 | Scoped run and dev push 6 | Jeff | — | 1 |
| 70 | Server role gates: shared helpers, shadow names and gate residue | Claude | M | 5 |
| 71 | Server create input checks: foreign and non-text ids, typed names | Claude | L | 4 |
| 72 | Single PUTs never re-create a deleted row | Claude | L | 3 |
| 73 | Failed reads in the app: automations, residue and test gaps | Claude | L | 3 |
| 74 | External reads of the failed-read shape | Claude | L | 1 |
| 75 | Additive unique indexes (one schema step) | Claude | M | 5 |
| 76 | AI calls, lead scoring and the recommendation log | Claude | L | 11 |
| 77 | Decisions: automations, mail and Slack | Jeff | — | 14 |
| 78 | Texts, digest, alert job and the server's days | Claude | L | 14 |
| 79 | Days the server prints and stamps | Claude | L | 2 |
| 80 | Days on screens: calendar days and the date-local guard | Claude | M | 4 |
| 81 | Slack, markup and the rule engine | Claude | L | 15 |
| 82 | Automations editor and PUT | Claude | L | 12 |
| 83 | Inbound email, web form, lead intake and the one address rule | Claude | L | 15 |
| 84 | Webhooks screen, events and outbound edges | Claude | L | 11 |
| 85 | Sitting: integrations browser checks | Jeff | — | 3 |
| 86 | Settings Data: export and the Backup page | Claude | L | 18 |
| 87 | Backup and export background jobs | Claude | L | 6 |
| 88 | Restore: a deal's values, links and ids | Claude | L | 17 |
| 89 | Restore: members, run limits and Dispatch coverage | Claude | L | 11 |
| 90 | Public API, API keys panel and API docs | Claude | L | 13 |
| 91 | Integration suites test the real role gate | Claude | L | 1 |
| 92 | Security sweep: Dispatch, products, saved reports | Claude | L | 1 |
| 93 | Row matrix reaches every statement | Claude | L | 1 |
| 94 | Scoped run and dev push 7, then prod ship 3 | Jeff | — | 2 |
| 95 | Schema steps after prod ship 3 | Jeff | — | 2 |
| 96 | Decisions: Dispatch and data protection | Jeff | — | 5 |
| 97 | Quotes server and Quotes tab | Claude | L | 18 |
| 98 | Quote PDF, email, Price Book, quote templates and invoices | Claude | L | 16 |
| 99 | Held select values | Claude | L | 7 |
| 100 | Dispatch board bugs | Claude | M | 4 |
| 101 | New Job in one transaction and dispatch customers | Claude | L | 10 |
| 102 | Office job writes and the Jobs editor | Claude | L | 18 |
| 103 | Dispatch forms, guards and the Technician view | Claude | L | 15 |
| 104 | Dispatch service plans, technicians and licence levels | Claude | L | 10 |
| 105 | Dispatch settings panels | Claude | L | 13 |
| 106 | Importers | Claude | L | 6 |
| 107 | Scoped run and dev push 8 | Jeff | — | 1 |
| 108 | Unused bindings, dead code and housekeeping | Claude | L | 14 |
| 109 | Harness scripts and test guards | Claude | L | 18 |
| 110 | E2E happy path (Playwright) | Claude | L | 1 |
| 111 | Error tracking and alerts | Claude | L | 1 |
| 112 | Scoped run and dev push 9 | Jeff | — | 1 |
| 113 | Prod ship 4 | Jeff | — | 1 |
| 114 | Decisions: before selling | Jeff | — | 10 |
| 115 | Feature: report schedules, prompt gaps and a Pipeline dimension | Claude | L | 7 |
| 116 | Feature: quota board | Claude | L | 6 |
| 117 | Feature: Calendar view and Home's meetings | Claude | L | 10 |
| 118 | Feature: real Google meetings | Claude | L | 6 |
| 119 | Google verification | Jeff | — | 2 |
| 120 | Feature: scheduled export by webhook | Claude | L | 1 |
| 121 | Feature: invoice PDF and email | Claude | L | 2 |
| 122 | Feature: Dispatch board drags, times and touch | Claude | L | 3 |
| 123 | Feature: quote brand look (logo, PDF font) | Claude | L | 3 |
| 124 | Feature: org list of activity types | Claude | L | 1 |
| 125 | Feature: unsubscribe on rule mail | Claude | L | 1 |

## The steps

### 1. D0 Docs: strike closed entries and file what the reviews left

*docs · M · low*

Docs only, first (the task's order): applies every strike below after re-reading each line from disk (critic 35's list included - §1 items 1 and 3-6, 7.1-7.5, the struck and FIXED §2-§4.8 entries, the push records), corrects guide §17/§18b71, re-files 4b-4, writes the missing 'Left by §0.349' block and files the B6 entries and the critics' small items in OPEN_ITEMS. Any entry the re-read finds still open moves to its area's batch (task-completed-refire-stale already moved: tasks.mjs:160 reads wasCompleted before the upsert at :180-181, no claim in the write). No code, no harness entries. Also files the split halves of 4.2/quota-attainment-numerator and 4.4/reports-periods-sums (new/reports-implementation-cost-lines, new/reports-won-deal-dating, new/quota-pacing-sum-rule, new/template-t1-commits-window).

From Jeff: Nothing; commit on his word.

- `1.1/remove-done-entry` — Remove §1 item 1 ('A pick is saved as the record picked: batches 2, 3 and 4b') from Next up: every sub-batch it lists is marked DONE/SHIPPED *(§1 item 1, lines 33-445)*
- `4.7/batch3-entry-stale` — 'Batch 3 of §1 item 1' entry in §4.7 is fully done and shipped but not removed; check its two residual notes *(§4.7 line 4957)*
- `6/error-boundaries-close` — Error boundaries 'broader coverage outstanding' — name what is left, or close it *(§6 line 5730)*
- `4.6/guide-17-delete-row` — Guide §17's table gives a Manager any DELETE by id — correct it; name leads and quotes' Admin gate in §18b71 rule 4 *(§4.6 line 3786 (Found by §0.288 (i)))*
- `4.6/4b3-restore-teams-residue` — 4b-3 residue: a restore landing a teams list where the org had no settings row (repIds/managerId of another org); the restore's other links stay as the file has them — confirm closed by §0.221 *(§4.6 lines 4065-4077)*
- `new/left-by-0349-block` — D0 writes OPEN_ITEMS' missing "Left by §0.349" block (DESIGN.md §6 says each filed item goes there; grep finds no such heading) and re-files batch 4b-4 and the 'Filed by B6' entries under it *(new (critic 29; docs/design/rep-deals/DESIGN.md §6 :805-844))*

### 2. Harness hang check before any full run

*tooling · S · medium*

Before the next full harness run (prod ship 2's; prod ship 1's under (b)) and before scoped run 1 (critics 20/21): OPEN_ITEMS §6 says check the older suites' bare awaits before the full run before prod, since a hang can cost a run. No full run has stalled yet (15-16 Nov and 8 Dec reached exit 0, OPEN_ITEMS:5797 and §2.2). Tooling only, so it rides push 1 without adding app risk. Placed before prod ship 1 so its full run uses the fixed harness.

After: D0 Docs: strike closed entries and file what the reviews left.

From Jeff: The two NOW answers: add a per-mutant timeout, and how a hang is graded.

- `6/harness-per-mutant-timeout` — Harness runs each mutant with no time limit *(§6 line 5496)*
- `6/older-suites-bare-await` — Check older SUITES for bare awaits a mutant can leave unresolved (can stall the full harness) *(§6 line 5797)*
- `4.4/harness-mutant-timeout` — The mutation harness has no per-mutant timeout: a hang stalls the whole run *(§4.4 line 3304 (Left by §0.345 (e)))*

### 3. Prod ship 1: 7.6 (QUEUED §1 item 7) (Jeff) — SHIPPED 15 Dec (8992b24, the forty-ninth ship)

*When: If (a) (recommended): now, at the machine, independent of the B4-B6 sitting and of B7. If (b): after 'Scoped run and dev push 1' and its dev check, with a fresh full run.*

Written for the NOW answers. If the 8 Dec full run and the two scoped runs stand for 8992b24 (OPEN_ITEMS:5077: 'The full run stands for the prod ship (on Jeff's word)') and Jeff picks (a), recommended: ship exactly 8992b24, the tree on dev since 10 Dec whose rep path passed as Karen 12 Dec - no new full run. Before: a real post from the deployed dev site to a receiver Jeff controls (audit stream, a TEST subscription, a TEST rule's webhook - 4.4/outbound-real-tls); Jeff's go to hand-run runBackups over Accelerep QA alone (4.4/backup-hand-run-qa). Merge 8992b24 to master; nothing newer rides it (B1-B6, §0.352/§0.353 and D0 go with prod ship 2). If the runs do not stand: a full run (node scripts/mutate-import.mjs, every entry, ~8.5 h) on 8992b24 from the copy, exit 0, first. If Jeff picks (b): this moves after 'Scoped run and dev push 1', and needs a fresh full run on that larger tree (more than 9,067 entries) after the scoped run, with the outbound address check held from prod until then. After the ship, either way: watch the first prod job runs and alerts (Pipeline alerts 'Last ran Nm ago · ok' within 40 minutes, OPEN_ITEMS:5077), the jobs tile, reload old tabs, look at INEOS/Arkema and unscored deals; set the encryption key as a secret.

- `2.1/prod-jobs-tile` — See Settings → Jobs → Report delivery read 'ok' on prod *(§2.1 line 804)* The job itself read ok 15 Dec (report-deliveries, 23:30 UTC, database); the tile is still Jeff's look.
- `2.2/full-harness-before-ship` — Full mutation-harness run on the exact tree that ships, before the next prod ship *(§2.2 line 884)* Done 15 Dec: 10,072/10,072.
- `2.2/reload-old-tabs` — Reload every app tab opened before the forty-sixth ship, then strike this entry *(§2.2 line 978)*
- `2.2/prod-ineos-arkema-look` — Jeff's own look on prod at 'ineos' and 'arkema' in New Contact → Company and New Deal → Account *(§2.2 line 1071)* DONE 15 Dec (Jeff: "all good on ineos and arkema").
- `2.2/win-chance-unscored-deals` — Decide at the ship how deals get their first win chance (Train now per org, or a one-shot scoring script) *(§2.2 line 1074)* Closed 15 Dec: 74 of 74 open deals are scored; nothing to decide.
- `1.7.6/prod-ship` — Ship item 7.6 (outbound destination check A-D, §0.345-§0.348) to production *(§1 item 7.6, line 735)* Done 15 Dec.
- `4.8/prod-alerts-check` — After the prod ship: check Pipeline alerts on salespipelinetracker.com (Workspace Health 'Last ran Nm ago · ok' within 40 min, passes every 15 min) *(§4.8 line 5077)* The passes read ok 15 Dec at 23:15 and 23:30 UTC (database); Workspace Health on prod, Jeff's screenshot 15 Dec: no scheduled job among the checks not passing. DONE.
- `4.4/jobs-first-prod-runs` — Read the background jobs' first real runs on prod after the ship (alert job heartbeat and lease; backup background run) *(§4.4 line 3297 (Left by §0.348 (a)); line 3308 (Left by §0.341 (d)))* Done 15 Dec: all three background jobs ok at 23:15 and 23:30 UTC, each lease given back, five snapshots stored.
- `4.4/outbound-real-tls` — Before any prod ship: a real post from the deployed dev site to a receiver Jeff controls (audit stream, a TEST subscription, a TEST rule's webhook) *(§4.4 line 3304 (Left by §0.345 (a)); line 3303 (§0.346 (a)); line 3302 (§0.347 (a)))* Done 15 Dec: the audit stream and a TEST subscription delivered over real https (each 200); a TEST rule's webhook did not post — the unawaited rule run (OPEN_ITEMS 4.5, High), its post unproven until that is fixed.
- `4.4/encryption-key-secret` — Mark SETTINGS_ENCRYPTION_KEY 'Contains secret values' in Netlify (first read how that meets 'same value for all contexts' and whether any build step reads it) *(§4.4 line 3308 (Left by §0.341 (i)(2)))*
- `4.4/backup-hand-run-qa` — Hand-run the backup job over Accelerep QA alone before the ship *(§4.4 line 3309 (Left by §0.340 (j)))* Done 15 Dec: a scheduled snapshot taken and stored (230 records), the 17 Oct row past retention deleted, nothing mailed (OPEN_ITEMS Left by §0.340 (j)); Jeff's Download the same day: 230 records, QA's alone, no credential.

### 3a. Rule runs awaited, and an address with a space refused (added 15 Dec) — BUILT 15 Dec (§0.358), not pushed

*When: the first batch after prod ship 1, before B7; on prod before any customer goes live (Jeff, 15 Dec: "Yes, record it" — ship 1 first, this right after).*

Found and seen in the real post of 15 Dec (OPEN_ITEMS 4.5): a rule run on a member's own write is started and not awaited (leads.mjs lead.created and lead.converted, lead-intake.mjs, opportunities.mjs opportunity.created and the stage move, tasks.mjs task.completed), so on Netlify the function answers and is frozen — a TEST rule's webhook ran minutes late and failed "no connection within 4 s", or never ran. Recommended: await each run, bounded by a deadline as pipeline-alerts does, with a guard that no rule dispatch goes unawaited; then the real post again on dev (a TEST rule's webhook delivered). With it, the address check refuses whitespace inside an address in words, and a rule stores the checked address as the other two senders do.

- `new/rule-run-unawaited` — A rule run on a member's own write is not awaited, so it runs late, fails or never runs on Netlify (seen 15 Dec) *(§4.5, "Found 15 Dec ... SEEN")* Done in code 15 Dec (§0.358); the real post on dev after dev push 1.
- `new/outbound-space-inside` — An outbound address with a space inside it is taken (a pasted label became part of a rule's webhook address) *(§4.5, "An outbound address with a space inside it is taken")* Done in code 15 Dec (§0.358).

### 4. Sitting: rep-deals B4, B5, B6 browser checks (Jeff)

*When: Now, after D0 - the queued next step (OPEN_ITEMS §1 item 8).*

B6 is already committed (d9c8622, §0.356). At the machine: rm -rf dist node_modules/.vite, start netlify dev. In your Chrome on localhost, Accelerep QA (count the orgs, read the URL bar), in the order OPEN_ITEMS §1 item 8 queues: B4 as Jeff (Sales Manager → a rep → Their pipeline), then as Karen (role User: no banner, Pipeline and Tasks as before); B5 as Karen (Rep box 'Me' and 'All reps'), then as Jeff (members only, an old saved view greyed, the export's plain names); B6 as Karen (Owner → herself; Accounts, Contacts and Leads Mine), then as Jeff (Unassigned, the Assign Rep filter, the cell). In Chrome (not the pane) drag a card to the board's edges and to Closed (0.312-a, kanban-closed). Watch the console for the untraced 422. The two duplicate ids per batch (B4-browser-check/B4-check, B5-browser-check/B5-check) are one check each. Then each passing check is recorded in OPEN_ITEMS §1 item 8 and state §0.354-§0.356 (docs commit), before the scoped run.

- `1.8/B4-browser-check` — B4 (Viewing slice, §0.354) browser check: as Jeff - Sales Manager → a rep → Their pipeline; then as Karen *(§1 item 8, line 736)*
- `1.8/B5-browser-check` — B5 (Pipeline filters, §0.355) browser check: as Karen, then as Jeff *(§1 item 8, line 736)*
- `6/untraced-console-422` — Trace the untraced console 422 from §0.209's browser check *(§6 line 5539)*
- `4.2/0.312-a-drop-edges-confirm` — Jeff to confirm two edges of the board drop rule (release above board top = cancel; over a layer = refused) *(§4.2 line 1819 (a))* Decided 15 Dec: ANSWERS-2.md Q15 A.
- `4.2/kanban-closed-deals-check` — Check that closed deals leave the Kanban board now that closing is reachable *(§4.2 line 2352)*
- `1.8/B4-check` — B4 (Viewing slice, §0.354) browser check — not done yet *(§1 line 736 (item 8: 'Next: B4's and B5's browser checks'); DESIGN.md B4 lines 504-513)*
- `1.8/B5-check` — B5 (Pipeline filters, §0.355) browser check — not done yet *(§1 line 736 (item 8); DESIGN.md B5 lines 529-533)*
- `1.8/B6-check` — B6 (Accounts Owner filter and the Mine lists, §0.356) browser check *(§1 line 736 (item 8: '... then B6'); DESIGN.md B6 lines 535-544)*

### 5. Scoped run and dev push 1 (with the dev rep-path check) (Jeff)

*When: After the harness hang check, before B7. Under (b) also before prod ship 1.*

From the harness copy: node scripts/mutate-scope.mjs --base 8992b24 (last pushed; covers B1-B6, §0.352/§0.353, D0 and the harness hang check). It must print 'Baseline: green.' and exit 0; a survivor is fixed in its own commit first. Then Jeff pushes dev. On accelerep.netlify.app sign in as Karen (role User, accelerep@outlook.com), count the orgs and read the URL bar: Home, Sales Manager's absence, Pipeline filters, Tasks, Accounts Owner and Mine.

- `new/scoped-run-dev-push-1` — Scoped harness run (node scripts/mutate-scope.mjs --base 8992b24) over B1-B6, §0.352/§0.353, D0 and the harness hang check - 'Baseline: green.' then exit 0 - and the push to dev *(new (critics 12 and 39; CLAUDE.md verification chain; memory deferred-harness))*
- `new/dev-rep-path-check-1` — Rep-path check on the deployed dev site as Karen (role User) after push 1: Home, Sales Manager, Pipeline, Tasks, Accounts *(new (critic 12 option (b)))*

### 6. Decisions: tooling and house files (Jeff)

*When: Any time; the scoped-harness trace before push 2.*

Yes/no: the scoped harness traces edited tests (recommended); amend the bash-heredoc memory note; correct CLAUDE.md's persistent-data line to 'the save, then the app's copy'; close the 'accept it' guard-shape entries. Decided 15 Dec: ANSWERS-2.md Q115 A (CLAUDE.md's persistent-data line: correct it); ANSWERS-2.md Q116 A (the guard-shape entries: close all four as accepted, one standing rule in the guide); ANSWERS-2.md Q117 A (the scoped harness traces edited tests).

- `6/scoped-harness-traced-reads` — Scoped harness reads tests' files statically; 48+ suites build paths at run time and are read short *(§6 line 5617)* Decided 15 Dec: ANSWERS-2.md Q117 A (build it before step 14's scoped run). Changed 24 Dec: not built (OPEN_ITEMS "Left by §0.448" (b)).
- `6/memory-note-amendment` — Approve the bash-heredoc-backslashes memory-note amendment (Write tool and \uXXXX) *(§6 line 5712)*
- `4.6/claudemd-persistent-data-order` — CLAUDE.md's persistent-data line has the order wrong (save first, then the app's copy) *(§4.6 line 4309)* Decided 15 Dec: ANSWERS-2.md Q115 A (update the line).
- `4.4/guard-shape-limits-accept` — Guard scan shape limits marked 'Recommended: accept it': close as accepted (or keep as notes) *(§4.4 lines 3319, 3332, 3347, 3367 (Left by §0.335 (f), §0.334 (n), §0.331 (b), §0.329 (m)))* Decided 15 Dec: ANSWERS-2.md Q116 A (close as accepted).

### 7. B7 Reports gate and slicer by member id

*reports · L · high*

Queued (OPEN_ITEMS §1 item 8: 'Next: B4's, B5's and B6's browser checks ..., then B7'). Opens with DESIGN.md R10's read-only count: read 13 Dec (state :9214) as 'no territory in any org holds' a Clerk id, so no stop unless a re-read finds one. Under (b) it is built while prod ship 1's full run goes in the copy. Takes the reportScope.js half of 4.8/deactivated-rep-counts (repsInScopeOf, read by ReportsTab.jsx:1462's rhythm grid and Coaching flag): B7 rewrites reportScope.js whole, so members count as reps by the NOW answer here; the Distribute Leads rail half is new/distribute-rail-deactivated-reps (Leads batch).

After: Sitting: rep-deals B4, B5, B6 browser checks; Scoped run and dev push 1 (with the dev rep-path check).

From Jeff: NOW answers: a rep's Reports lists; the Accounts slice; deactivated members as reps. If B7's opening re-read of territory lists finds a Clerk id (R10), B7 stops and asks then (DESIGN.md §4).

- `1.8/B7` — Rep-deals B7 - Reports gate and slicer by member id *(§1 item 8, line 736 (DESIGN.md B7))*
- `4.2/report-builder-slice-note` — Report builder's note says the Rep/Team/Territory slice applies first, but the Accounts source takes no slice — fix the note *(§4.2 line 1868)*
- `4.2/report-builder-accounts-slice` — Decide whether the Accounts source (and a Manager's Accounts report) takes the slice/role narrowing *(§4.2 line 1892)*
- `4.2/quota-team-members-rule` — A team's quota counts every member the slice names (deactivated, invited, non-rep included) by no one rule *(§4.2 line 1898)*
- `4.2/quota-dispatcher-reports` — A Dispatcher's or Read-only member's Reports read no rep's quota (their member list copy carries none) *(§4.2 line 1906)*
- `4.6/dead-visibleactivities` — App.jsx visibleActivities is read nowhere; ReportsTab.jsx takes isRepVisible and calls it nowhere *(§4.6 line 3832)*
- `4.8/deactivated-rep-counts` — A deactivated member counts as a rep in Reports' rhythm grid/Coaching flag and in the Distribute Leads rail (Auto-assign hands them leads) *(§4.8 line 5090)*

### 8. B8 Reports Performance by id

*reports · L · high*

DESIGN.md B8 with Q8 A ('ARR only, everywhere') on the Reports lines (new/reports-implementation-cost-lines) and the won-deal dating rule asked NOW (new/reports-won-deal-dating, ReportsTab.jsx:271/:300 and reportQuery.js:282's one line). D0 splits 4.2/quota-attainment-numerator and 4.4/reports-periods-sums: Quota pacing goes to Figures follow-ups with the pace rule, t1's window to B9. The Home pinned items, the competitor table and the stage strip moved to B9/B10, whose files they sit in (critic 3); deactivated-rep-counts went to B7, which rewrites reportScope.js's repsInScopeOf (n=25).

After: B7 Reports gate and slicer by member id.

From Jeff: NOW: the won-deal dating rule.

- `1.8/B8` — Rep-deals B8 - Reports Performance (leaderboard, team attainment, activity grid, leads table) by id *(§1 item 8, line 736 (DESIGN.md B8))*
- `new/reports-implementation-cost-lines` — Reports adds implementationCost into Won Revenue, Pipeline Value, the Pipeline ring's and the leaderboard's Closed, team and rep attainment, the prior period and average deal: ARR only, everywhere (ANSWERS.md Q8 A) - the implementation-cost halves of 4.2/quota-attainment-numerator and 4.4/reports-periods-sums *(new (z_rev2_problems n=15 (split); ANSWERS.md Q8 A; OPEN_ITEMS Left by §0.328 (e) :3373, §4.2 :1900))*
- `new/reports-won-deal-dating` — Reports dates a deal by forecastedCloseDate || createdDate (ReportsTab.jsx:271, :300; reportQuery.js:282), so a won deal counts in a period by its forecast date, where quarterAttainment (Sales Manager, Home, the digest) uses its close day (closeDayOf) - the dating halves of 4.2/quota-attainment-numerator and 4.4/reports-periods-sums *(new (z_rev2_problems n=15 (split); OPEN_ITEMS :1900, :3373))*

### 9. B9 Saved-report templates and saved-report saves

*reports · L · medium*

DESIGN.md B9 (SavedReportsTab, from :2444). Takes the competitor table (:3662-3673) and its 40-character crash, t1's 'Your commits this month' window (split from 4.4/reports-periods-sums), the two Home pinned-report items and the ReportsTab half of module-scope-components (PanelD/SecHdrD/KpiD/StageChipD inline at :2963-2982; AccountsTab Lane is already module scope at :619). The scorecard ratio it converts is fixed later (Figures follow-ups). Of 4.8/churn-inline-components (notNow), it moves SavedReportsTab's PanelD/SecHdrD/KpiD/StageChipD share through 4.4/module-scope-components, and the other SavedReportsTab preview primitives if the session holds them.

After: B8 Reports Performance by id.

From Jeff: NOW: competitor table; the shared Saved tag.

- `1.8/B9` — Rep-deals B9 - saved-report templates (forecast vs actual, scorecard, history, territory grid) by id *(§1 item 8, line 736 (DESIGN.md B9))*
- `3.5/reports-hardcoded-pinned-tiles` — Reports: the library's four hard-coded 'Pinned' tiles *(§3.5 line 1662)*
- `3.5/reports-home-pinned-scope` — Reports: a pinned report on Home uses the app's visibility, the tab its own scope *(§3.5 line 1663)*
- `4.8/pin-500-words` — A Pin answered with a server error reads as not saved, though a 5xx may come after the write landed *(§4.8 line 5181)*
- `4.2/deal-competitor` — A deal has no competitor field, yet the Reports competitor table reads o.competitor *(§4.2 line 2232)*
- `4.2/report-save-no-org` — A report save made while no org is known never settles (button stays Saving…) *(§4.2 line 2506)*
- `4.2/report-save-closes-after-move` — A landed report save still closes the create flow after the member moved on *(§4.2 line 2507)*
- `4.2/report-saved-state-shared` — The shared "✓ Saved" and "Saving…" show beside another screen's Save *(§4.2 line 2508)*
- `4.2/report-saves-bare-json` — Reports' two saves read a landed answer with a bare res.json() (says not saved; a second Save writes twice) *(§4.2 line 2509)*
- `4.2/admin-shared-with-you` — An Admin's "Shared with you" lists other members' private reports as shared *(§4.2 line 2510)*
- `4.2/save-as-report-opportunity` — Activity history's "Save as report" on the Opportunity tab saves a Contacts report *(§4.2 line 2511)*
- `4.2/s0294g-home-pinned-refusal` — Home's pinned reports read (saved-reports) answers none on a refusal *(§4.2 line 2559)*
- `4.6/pin-limit-and-deleted` — A 51st Pin does nothing, and a pin of a deleted report can never be unpinned *(§4.6 line 3918)*
- `4.4/module-scope-components` — Components defined inside components: AccountsTab Lane; ReportsTab's PanelD, SecHdrD, KpiD and StageChipD *(§4.4 line 3375 (Left by §0.328 (h)))*
- `new/competitor-table-long-name-crash` — The saved-report competitor table throws on a lost deal whose parsed 'Lost to X' name is 40 characters or more: ReportsTab.jsx:3666 creates compMap[comp] only under 40, but :3667 still runs compMap[comp].losses++ (TypeError on undefined), breaking the template *(new (z_rev2_problems n=16; ReportsTab.jsx:3666-3667))*
- `new/template-t1-commits-window` — Saved-report template t1's 'Your commits this month' has no window and is not the caller's alone for an Admin or Manager - the template half of 4.4/reports-periods-sums *(new (z_rev2_problems n=15 (split); OPEN_ITEMS :3373))*

### 10. B10 Activity History by id

*reports · L · medium*

DESIGN.md B10 (ActivityHistoryTab, from :5248), with the stage strip's 'prob set' (:6757) and the Reports half of rollup-timeline-by-name (App's getAccountRollup is gone). 'Email to owner' beside it (users.mjs:563) is decided NOW and built here.

After: B7 Reports gate and slicer by member id.

From Jeff: NOW: Email to owner (directory email vs hide); a rep's Reports lists (the pickers follow that answer).

- `1.8/B10` — Rep-deals B10 - Activity History pickers, Opportunity history, Email to owner and timeline labels by id *(§1 item 8, line 736 (DESIGN.md B10))*
- `4.2/rollup-timeline-by-name` — App's getAccountRollup and Reports' account timeline match by name where an id exists *(§4.2 line 2027)*
- `4.3/alert-reports-pdf-owner-email` — window.alert in Reports' PDF export and owner email *(§4.3 line 2743)*
- `4.8/activity-history-inline-components` — Reports' ActivityHistoryTab declares eleven sub-components inside itself (each remounts on every keystroke or click); Toolbar is dead *(§4.8 line 5124)*
- `4.2/timeline-won-lost-date` — Reports' account and contact timelines date a won/lost deal by its last edit, not wonDate/lostDate *(§4.2 line 2234)*
- `4.2/s0300f-stage-strip-prob` — Reports' stage strip says "prob set N%" by the stage's weight now, not what the deal held *(§4.2 line 2517)*
- `4.6/activity-history-by-name` — Reports' Activity History account/contact pickers keep a rep's rows by display name; the tab's gate is by name too *(§4.6 line 3835)*
- `4.4/print-blocked-silent` — Three print buttons say nothing when the browser blocks the window *(§4.4 line 3329 (Left by §0.334 (j)))*
- `4.4/export-pdf-alert` — Reports' Export PDF uses alert() *(§4.4 line 3375 (Left by §0.328 (h)))*
- `new/email-to-owner-no-address` — Activity History's 'Email to owner' has no address for a rep: a non-whole-org reader's directory row is {id, name, active} (users.mjs DIRECTORY_FIELDS :561-563) *(new (critic 30; DESIGN.md B10 :619-637 and §6))*

### 11. Reports' Contacts on this deal panel (Q7)

*reports · L · medium*

Split from Figures follow-ups (n=19): the 'Contacts on this deal' panel inside ActivityHistoryTab (ReportsTab.jsx), straight after B10 rewrites that component. The QUEUED Q7 write fix (a landed add/remove/persona written into the app's deal list through setOpportunities; add/remove send one change, never whole contactIds from the screen's copy - opportunities.mjs:499/:612), the dealCommittee filter, a merged-away contact's touches through standsFor (decided 15 Dec: now, ANSWERS-2.md Q2 A), and the two persona-pick races.

After: B10 Activity History by id.

From Jeff: contact-touch-standsfor now or with the contact merge. Decided 15 Dec: ANSWERS-2.md Q2 A (now).

- `4.2/reports-deal-contacts-q7` — Reports' "Contacts on this deal": landed add/remove/persona not written to the app's deal list; add/remove send whole contactIds from the screen's copy (Q7) *(§4.2 line 1828 (remainder at 1861-1867) and line 2009)*
- `4.7/reports-deal-contacts-dealcommittee` — Reports' 'Contacts on this deal' draws a deal's contact ids raw - a merged-away contact as itself, its kebab saving onto the merged-away row *(§4.7 line 4594)*
- `4.7/contact-touch-standsfor` — Reports' 'Contacts on this deal' last touch leaves out activities naming a contact merged into the survivor *(§4.7 line 4565)* Decided 15 Dec: ANSWERS-2.md Q2 A.
- `4.2/persona-second-pick` — A second buyer persona pick while the first is out does nothing and says nothing *(§4.2 line 2502)*
- `4.2/persona-late-answer-map` — A persona that lands after another deal was picked does not update the map *(§4.2 line 2503)*

### 12. B11 Report engine owner dimensions and deliveries

*reports · L · medium*

DESIGN.md B11, last of Q15's Reports run.

After: Reports' Contacts on this deal panel (Q7).

From Jeff: NOW: emailed report scope.

- `1.8/B11` — Rep-deals B11 - report engine owner dimensions by id (screen and scheduled deliveries) *(§1 item 8, line 736 (DESIGN.md B11))*
- `4.5/resend-after-failed-stamp` — A report delivered whose stamp fails is sent again within its 15-min window; a quote reminder whose audit row failed goes again *(§4.5 line 3597 (Left by §0.309 (c)))*
- `4.5/rep-emailed-report-scope` — A Sales Rep's emailed report reads only their own rows, not the rows their screens ran it over; uses canSeeAll where GETs use crmReadScope *(§4.5 line 3603)*
- `4.5/deactivated-report-owner` — A deactivated member's scheduled report still runs over their scope and says 'saved by' them *(§4.5 line 3741)*
- `4.4/emailed-report-scope` — An emailed report runs a Manager owner's report over the whole org *(§4.4 line 3373 (Left by §0.328 (f)))*
- `4.4/template-report-delivery` — A template report (t1-t6) can be delivered: deliverReport does not check templateId *(§4.4 line 3373 (Left by §0.328 (f)))*

### 13. Sitting: B7-B11 browser checks (Jeff)

*When: After B11, before push 2.*

localhost (rm -rf dist node_modules/.vite first), Accelerep QA, count the orgs: Reports tabs as Jeff (Admin), then as Karen (User) - the slicer, Performance, saved templates, Activity History and its Contacts-on-this-deal panel (add, remove, persona; read back after a reload), a scheduled delivery preview.

- `new/browser-sitting-b7-b11` — Browser sitting for B7-B11 (Reports) as Jeff and as Karen on localhost, Accelerep QA *(new (critic 12 (scoped run + push points after each group)))*

### 14. Scoped run and dev push 2 (Jeff)

*When: After the B7-B11 browser sitting, before B12a.*

node scripts/mutate-scope.mjs --base <push 1's head> from the copy; 'Baseline: green.', exit 0; Jeff pushes dev.

- `new/scoped-run-dev-push-2` — Scoped harness run since push 1, then push B7-B11 to dev *(new (critics 12 and 39))*

### 15. B12a The owner named by id on writes (server)

*owner writes (server) · L · high*

DESIGN.md B12a under Q12 A (an active member of this org; critic 14 - no owner-roles gate). Takes the invited-member words: an invitation row is active:false (users.mjs:914-932), so the rule refuses it; '+ New Rep' starts active (users.mjs:1009).

After: B11 Report engine owner dimensions and deliveries; Sitting: B7-B11 browser checks; Scoped run and dev push 2.

From Jeff: Nothing: refusing an invited, not-yet-accepted member as an owner is ANSWERS.md Q12 A's accepted consequence (verified: an invitation row is active:false, status 'Invited', users.mjs:914-932; '+ New Rep' POSTs active:true, :1009). B12a drafts only the refusal's words.

- `4.6/create-stamps-old-name` — A create just after a member's rename can stamp the old name (per-function 30 s caller cache) *(§4.6 line 4342)*
- `4.2/s0295a-roster-cache` — The 30 s roster cache (orgRoster) misses a member whose row another function just made (no owner stored; import refused) *(§4.2 line 2548)*
- `1.8/B12a` — The owner named by id on writes — the server (stampOwnerId/ownerIdForUpdate id path, active-member check, refusal of a new non-member name, deals bulk PUT) *(§1 line 736 (item 8); DESIGN.md §3 B12a lines 650-685)*
- `4.6/contacts-owner-before-check` — contacts.mjs PUT resolves a named owner before the ownership check (409 instead of 403) *(§4.6 line 3783 (Found by §0.288 (f)))*
- `new/invited-member-owner-refusal` — A Settings invitation row starts active:false, status 'Invited' (users.mjs:914-932), so B12a's active-member rule (Q12 A) refuses an invited rep as an owner: say it in words naming the invitation ('+ New Rep' POST starts active, users.mjs:1009, and is not affected) *(new (critic 32; DESIGN.md §4 :774; ANSWERS.md Q12 consequence))*

### 16. B12b The deal rep gate

*owner writes (server) · M · high*

DESIGN.md B12b, Q13 A.

After: B12a The owner named by id on writes (server).

- `1.8/B12b` — The deal rep gate (Q13): a Sales Rep names only themselves on a deal, single and bulk save *(§1 line 736 (item 8); DESIGN.md §3 B12b lines 687-696)*
- `4.6/unassigned-deal-write-rule` — opportunities.mjs PUT by id, a deal's note, and ai-score by id answer an unassigned deal whole where the org hides unassigned deals from reps *(§4.6 line 3756 (Left by §0.298 (e)))*

### 17. B12c The deal window's Sales Rep picker by id

*deal window · M · medium*

DESIGN.md B12c. Built on the NOW answer on which members the owner pickers offer; the other pickers (owner-pickers-role-rules) follow in follow-ups A4. Of 4.8/churn-inline-components (notNow), it moves UserModal's Toggle to module scope (UserModal is open for usermodal-field-red).

After: B12b The deal rep gate.

From Jeff: NOW: which members the owner pickers offer.

- `4.6/usermodal-field-red` — The + New Rep window paints Work Email red for every refusal, a taken name included *(§4.6 line 4149)*
- `4.6/deal-window-new-rep-role` — The deal window offers + New Rep to every role, though only Admins and Managers may create members *(§4.6 line 4328)*
- `4.2/deal-rep-list-null-guard` — Deal window's Sales Rep list reads u.name.toLowerCase() with no null guard *(§4.2 line 2040)*
- `1.8/B12c` — The deal window's Sales Rep picker by id (repChoices, sends ownerId; '+ New Rep' hands back the id) *(§1 line 736 (item 8); DESIGN.md §3 B12c lines 698-702)*

### 18. B12d The task assignee picker and the task rail

*tasks · M · medium*

DESIGN.md B12d.

After: B12a The owner named by id on writes (server).

From Jeff: NOW: may a Sales Rep complete a teammate's task.

- `6/taskrail-press-notice` — TaskRail builds its press notice by hand, not through pressNoticeOf *(§6 line 5796)*
- `2.4/call-assignee-complete-teammate-task` — Small call: may the assignee of a teammate's task complete it (a 403 when recorded) *(§2.4 line 1331)*
- `4.8/task-chip-no-id` — A task chip with no id is dropped by a Save that changes the task's contacts *(§4.8 line 5214)*
- `4.8/task-status-pill-bg` — The task rail's status pill has no background ('bg' is not a CSS property); 'Open' would read ink on ink *(§4.8 line 5414)*
- `4.2/taskrail-refused-notes` — Completion notes a save refused are dropped when the task rail closes (Escape/backdrop) — the next open empties the prompt *(§4.2 line 2338)*
- `1.8/B12d` — The task assignee picker by id (memberChoices, sends ownerId) *(§1 line 736 (item 8); DESIGN.md §3 B12d lines 704-707)*
- `4.6/task-rail-readonly-bar` — The task rail offers ✓ Complete and Edit to Dispatcher and ReadOnly — hide the bar where canEditCrm is false *(§4.6 line 3989)*

### 19. B12e The contact owner picker

*contacts · S · medium*

DESIGN.md B12e.

After: B12a The owner named by id on writes (server).

- `4.8/contact-saving-flag-org` — contactModalSaving is plain state, not tied to the org: a save still out at an org switch holds the new org's contact rails until it answers *(§4.8 line 5085)*
- `1.8/B12e` — The contact owner picker by id (ContactRail; ownerShownOf for its drawn owner) *(§1 line 736 (item 8); DESIGN.md §3 B12e lines 709-712; B1 as-built line 392)*

### 20. B12f The lead pickers by id

*leads · M · high*

DESIGN.md B12f; closes the 1.8/B12 umbrella. Takes two 'Filed by B6' entries on the same lines (LeadsTab assign presses :401/:595/:599 adopting the answered lead; the lead import's and LeadModal's kept copies carrying org and owner id).

After: B12a The owner named by id on writes (server).

- `1.8/B12` — Rep-deals B12 (a-f) - the owner named by id on writes: server, deal rep gate, deal window picker, task assignee, contact owner, lead pickers *(§1 item 8, line 736 (DESIGN.md B12a-B12f))*
- `1.8/B12f` — The lead pickers by id (Leads tab assign/convert, LeadModal load count and pick, Distribute load bars, next action) *(§1 line 736 (item 8); DESIGN.md §3 B12f lines 714-717; B1 as-built line 392)*
- `new/leads-assign-adopt-answer` — Leads' assign presses (LeadsTab.jsx :401, :595, :599) do not adopt the answered lead, so the lead's owner id stays stale on screen until a reload *(new (critics 9 and 25; 'Filed by B6' (c)))*
- `new/lead-kept-copies-org-owner` — The lead import's and LeadModal's kept copies carry no org and no owner id (the deal and account copies do since §0.355/§0.356) *(new (critics 9 and 25; 'Filed by B6' (d)))*

### 21. B13 SPIFF claims by rep id

*SPIFF · L · medium*

DESIGN.md B13, Q14 A: spiff_claims.rep_id nullable (TEST database first, then the app database on Jeff's go); the 7-of-9 backfill on a separate go. Its own schema step, not the index batch (critic 24).

After: B12f The lead pickers by id.

From Jeff: At B13's start: the column go (test database, then main by your hand). Once the code is in place: a fresh read-only count, then a separate backfill go (Q14 A). Nothing NOW.

**Decided 17 Dec (Jeff; rows 21 and 22 built as one batch, state §0.367 — they share spiff-claims.mjs):** the column: "Go (Recommended)" — db/apply-spiff-rep-id.mjs applied to the TEST database 17 Dec (read back: rep_id text nullable, spiff_claims_org_rep_idx valid), the shared main by Jeff's hand before any code names the column; the backfill: "Once, after prod ship 2 (Recommended)" — one read-only count (with the SPIFF entries the figure rule would refuse) and one fill then, old claims read by name until it; a Manager's reach: "Org-wide, screen by id (Recommended)" — the server org-wide, the Sales Manager screen narrowed to the team by id; what a claim is worth: "Server works it out (Recommended)" — from the SPIFF and the deal as stored, to the cent, a request's figures ignored, a SPIFF the rule cannot read refused in words; what a new claim may name: "Won deal, active, own (Recommended)" — a Closed Won deal, an active SPIFF, a Sales Rep only on a deal she owns by owner id (a Manager or Admin on any; a claim with no deal still allowed), claims already filed on a SPIFF made inactive still approvable; after filing: "Status forward only (Recommended)" — pending to approved or rejected, approved to paid, the time and approver the server's, a rejection stands; the note a rep's own while pending, a Manager's or Admin's any time; the deal, SPIFF, member and figures fixed.

- `1.8/B13` — Rep-deals B13 - SPIFF claims by rep id (new nullable column spiff_claims.rep_id, backfill, screens) *(§1 item 8, line 736 (DESIGN.md B13))*
- `4.6/spiff-manager-server-scope` — A Manager's SPIFF claims are narrowed on screen only and by rep name; the GET, Approve and Delete take any claim of the org *(§4.6 line 4259)*
- `4.6/spiff-claims-owner-id` — spiff_claims has no owner id; claims match by roster name *(§4.6 line 4274)*
- `2.4/schema-spiff-owner-id` — Schema: an owner id on spiff_claims *(§2.4 line 1265)*
- `4.2/spiff-claim-edit-by-name` — A SPIFF claim edit is authorized by name *(§4.2 line 2335)*

### 22. SPIFF claims endpoint hardening

*SPIFF · M · medium*

Taken straight after B13 because spiff-claims.mjs is open (lengthens queued item 8 by one batch, said here). spiff-claim-trusts-client covers the claim amount half of unchecked-percents-amounts (critic 22). Dispatcher claim reads (From Jeff, below): decided 15 Dec, ANSWERS-2.md Q4 A.

After: B13 SPIFF claims by rep id.

From Jeff: Dispatcher claim reads.

- `4.6/spiff-claim-trusts-client` — A SPIFF claim trusts the client: amount, multiplier, deal name, ARR; no own-Closed-Won-deal or active-SPIFF check; pending claim re-pointable *(§4.6 line 4252)*
- `4.6/spiff-list-stale-copy` — The SPIFF claims list keeps its own copy after an approve *(§4.6 line 4258)*
- `4.6/spiff-whitespace-500` — A claim stored with a SPIFF or rep of only spaces (or '') is a 500 on save, Approve included *(§4.6 line 4268)*
- `4.2/s0295c-claim-pair-words` — A SPIFF claim PUT's refusal for a moved pair says the claim's status changed *(§4.2 line 2550)*
- `4.6/dispatcher-spiff-claims` — A Dispatcher reads every SPIFF claim on a deal the org still has *(§4.6 line 3760 (Left by §0.298 (i)))* Decided 15 Dec: ANSWERS-2.md Q4 A.
- `4.6/claims-get-every-role` — The SPIFF claims GET answers every role, Technician, Dispatcher and Read-only included *(§4.6 line 3922)* Decided 15 Dec: ANSWERS-2.md Q4 A (out of date as filed: since §0.298's claimsSeen a Technician reads no claim).

### 23. Sitting: B12a-B13 browser checks, then scoped run and dev push 3 (Jeff)

*When: After SPIFF hardening.*

localhost as Jeff then Karen: the deal window's Sales Rep picker, the task assignee, contact and lead pickers, a refused owner's words, SPIFF claims; then the scoped run since push 2 and the dev push.

- `new/browser-sitting-b12-b13` — Browser sitting for B12a-f and B13 (pickers, deal rep gate, SPIFF claims) as Jeff and as Karen *(new (critic 12))*
- `new/scoped-run-dev-push-3` — Scoped harness run since push 2, then push B12a-B13 to dev *(new (critics 12 and 39))*

### 24. Prod ship 2: rep-deals B1-B13 (B7-B13 under (b)) (Jeff)

*When: After push 3.*

Full harness (node scripts/mutate-import.mjs, every entry) on the pushed tree, from the copy, Baseline green and exit 0; the dev rep-path check as Karen; ship master. Under the recommended (a) this is the first prod ship of B1-B6, §0.352/§0.353 and D0 as well as B7-B13; under (b) B1-B6 already shipped with 7.6. The follow-ups are built meanwhile.

- `new/prod-ship-2` — Ship rep-deals to prod (B1-B13 under the recommended (a); B7-B13 if B1-B6 shipped with 7.6): full harness on the pushed tree (exit 0), dev rep-path check as Karen, ship master *(new (critic 12))*

### 25. Sitting: dashboards (Netlify, Anthropic, Clerk, Neon, Cloudflare, Intuit, Twilio, Resend) (Jeff)

*When: Any time after prod ship 1; before selling.*

One sitting. Netlify (both projects): mark secrets, read prod's flags, delete GOOGLE_REFRESH_TOKEN, compare GOOGLE_* and SETTINGS_ENCRYPTION_KEY, remove ANTHROPIC_API_KEY then retire it in the Anthropic Console (two entries, one key), set INTEGRATION_REQUESTS_TO, review source-map/env exposure. Anthropic: a test org's own key and UKG's own key (two entries). Clerk: read the member cap. Neon: a PITR restore to a branch (never main). Cloudflare R2: lifecycle rule. Intuit and Twilio setup; Resend: Karen's 8 am emails; Google: the invalid_grant check.

- `2.1/byok-test-org-key` — Check whether the Accelerep Test org's own Anthropic key (BYOK) still works *(§2.1 line 771)*
- `2.1/quickbooks-setup` — QuickBooks setup in the Intuit portal and on Netlify, needed before the export (§3.2) can be built *(§2.1 line 776)*
- `2.1/netlify-secret-flags` — Mark the dev project's secret env vars as secret and read prod's flags *(§2.1 line 786)*
- `2.1/delete-google-refresh-token` — Delete the unused GOOGLE_REFRESH_TOKEN from both Netlify projects *(§2.1 line 790)*
- `2.1/twilio-sms` — Turn on Twilio SMS: three env vars per site and an approved A2P campaign *(§2.1 line 792)*
- `2.1/karen-8am-emails` — Find out why Karen's 8:00 AM task emails went out near 08:00 UTC instead of 08:00 Chicago *(§2.1 line 799)*
- `2.1/google-env-parity` — Check that both sites hold the same GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET and SETTINGS_ENCRYPTION_KEY *(§2.1 line 877)*
- `2.3/clerk-cap-read` — Read the Clerk Production instance's default membership limit per org *(§2.3 line 1125)*
- `2.3/pitr-restore-check` — Before customers: confirm Neon point-in-time restore works *(§2.3 line 1193)*
- `6/integration-requests-to-unset` — `INTEGRATION_REQUESTS_TO` env var unset *(§6 line 5737)*
- `4.6/sec-env-sourcemap-audit` — A Netlify env-var and source-map audit *(§4.6 line 4301)*
- `4.8/retire-site-anthropic-key` — Remove and retire the site's ANTHROPIC_API_KEY *(§4.8 line 5078)*
- `4.8/ukg-own-ai-key` — UKG's own AI key (the org's own key, since no site key is sent) *(§4.8 line 5078)*
- `4.6/retire-site-anthropic-key` — Remove the site's ANTHROPIC_API_KEY from both Netlify sites and retire it in Anthropic's Console *(§4.6 line 3746 (Left by §0.293 (a)))*
- `4.6/ukg-ai-key` — Real UKG's AI is stopped until an Admin adds its own key (Settings → Features & AI); org_3B8LhD… when its site gets the change *(§4.6 line 3747 (Left by §0.293 (b)))*
- `4.4/r2-lifecycle` — Add an R2 lifecycle rule on exports/ (about 9 days) as a backstop to the 7-day sweep *(§4.4 line 3307 (Left by §0.342 (j)))*
- `4.4/invalid-grant-check` — Google calendar invalid_grant: remove the item if no invalid_grant shows in a later log *(§4.4 line 3465)*

### 26. Sitting: read-only database counts (Jeff)

*When: After prod ship 2; before the Accounts batch, the Documents batch and the index step.*

Say 'go' and Claude runs counts-only SELECTs (no writes): the merge-log third count, UKG's 'Shell - Port Allen' twins, why 10 'merged' logs vs 8 merged-away records, any settings row whose id differs from its org, DISTINCT dispatch_jobs priority values, and how many past merges a links backfill would touch. In the same sitting, the index batch's and the document_links index's duplicate counts (one login one technician; jobs/invoices/documents; pending lead requests; backup audit).

- `2.2/merge-log-census-third-count` — Run the merge-log census's third count (for Jeff's information, not a ship stop) *(§2.2 line 945)*
- `4.7/merge-links-backfill` — Backfill past merges' document links (and other left links) onto survivors *(§4.7 line 4402)*
- `4.7/ukg-merge-log-census` — UKG holds 10 merge logs still 'merged' but 8 merged-away records - find why (read only) *(§4.7 line 4516)*
- `2.4/data-dispatch-priority-legacy` — Data: legacy dispatch_jobs.priority values (read-only SELECT DISTINCT first) *(§2.4 line 1283)*
- `4.3/settings-row-id-not-org` — A settings row whose id is not its org cannot be saved (409 stale after retries) *(§4.3 line 3145)*
- `4.2/ukg-shell-port-allen` — UKG "Shell - Port Allen" twins: census (no same-name pair) and eight code comments disagree *(§4.2 line 2304)*

### 27. Rep-deals follow-ups A1: the Viewing slice prefill and its Stay-here edge

*rep-deals follow-ups (Viewing slice) · M · low*

OPEN_ITEMS §1 item 8 'Filed by B4' calls the slice prefill 'a batch of its own' (n=20): under a Viewing slice, New task and New deal prefill the viewed rep by id (B12c/B12d's pickers send ownerId), and the leave guard's Stay here (the dialog's button; written "Keep editing" here until §0.368 — CRITIQUE F-14) no longer leaves the slice set with no banner (state §0.354 Left).

After: B12c The deal window's Sales Rep picker by id; B12d The task assignee picker and the task rail; B12e The contact owner picker; B12f The lead pickers by id.

- `1.8/slice-new-record-prefill` — Under a Viewing slice, New task and New deal prefill the viewed rep (they opened on no one — a task left blank became the viewer's; a deal, since §0.366, an Admin's Sales Rep empty and required, written here as the viewer's until §0.368, CRITIQUE F-14 — leaving the viewed rep's list without a word) *(§1 item 8, line 736 (Filed by B4))*
- `new/slice-keep-editing-no-banner` — Sales Manager sets the Viewing slice before its guarded move: on the dialog's Stay here (written Keep editing until §0.368) the slice stays set with no banner until Pipeline or Tasks opens, and the phone's badge counts the rep's *(new (critic 34; state §0.354 Left (ACCELEREP_CURRENT_STATE.md:9112)))*

### 28. Rep-deals follow-ups A2: an account Owner picker

*rep-deals follow-ups (account owner) · M · medium*

A new screen write (n=20): no screen can change an account's owner today (the rail edits only the typed Assign Rep); an Owner picker by member id on the account rail through accounts.mjs's B12a path, offering the NOW answer's members.

After: Rep-deals follow-ups A1: the Viewing slice prefill and its Stay-here edge.

From Jeff: Nothing beyond the NOW picker answer.

**Decided 18 Dec (Jeff; steps 27-30 built as one batch, state §0.368):** a Sales Rep's account Owner picker offers herself alone, and the server is not gated: "Screen only, file it (Recommended)" — as contacts, 17 Dec Q6; filed. The Assign Rep stays a typed name with its own filter (rep-deals ANSWERS.md Q10 A, 13 Dec) — "and the Assign Rep by id" below is not built.

- `new/account-owner-picker` — No screen can change an account's owner (the rail edits only the typed Assign Rep): an account Owner picker by member id~~, and the Assign Rep by id~~ (the Assign Rep by id not built: it stays a typed name — rep-deals ANSWERS.md Q10 A, corrected 18 Dec, §0.368) (DESIGN.md §6 'account Assign Rep by id plus an account Owner picker') *(new (critics 9, 25, 29; 'Filed by B6' (b); DESIGN.md §6))*

### 29. Rep-deals follow-ups A3: owner by id on the other screens, Mine and the former-member cell

*rep-deals follow-ups (owner shown) · M · medium*

The 'Filed by B6' screens (n=20): an account's owner drawn by id in AppHeader search, MeetingPrepPanel, MergeReviewModal and DuplicateScanView; Accounts' Unassigned under Mine for former-owned accounts; the former-member cell (decided 15 Dec: the Assign Rep, ANSWERS-2.md Q5 A); the 'N deals have no owner' note.

After: Rep-deals follow-ups A2: an account Owner picker.

From Jeff: The former-member cell.

**Decided 18 Dec (Jeff):** the no-owner note: "Reports line (Recommended)" — one line on Reports for Admins and Managers viewing the whole company, "Won Revenue includes N won deals ($X) with no member owner — they count toward no one's attainment."; no figure changes; not on Sales Manager. **Then (Jeff, 18 Dec, on the review's question — "Won Revenue" is a label Performance never draws): "Use "Closed won""** — the line names the figure the screen draws: "Closed won includes N won deals ($X) with no member owner — they count toward no one's attainment." (one deal: "1 won deal … it counts"); built in §0.368.

- `new/owner-by-id-other-screens` — An account's owner is still drawn by its stored name in AppHeader search (:553, :572), MeetingPrepPanel.jsx:162, MergeReviewModal.jsx:202 and DuplicateScanView.jsx:23 - draw the owner by id (ownerShownOf / ownerWords) *(new (critics 9 and 25; OPEN_ITEMS §1 item 8 'Filed by B6' (a)))*
- `new/mine-unassigned-former-owned` — Under Mine, Accounts' 'Unassigned' shows no account owned by a former member (hasNoMemberOwner vs isMineOrOpen) *(new (critics 9 and 25; 'Filed by B6' (f)))*
- `new/former-member-assign-rep-cell` — An account whose owner id names a removed member, with no stored name but with an Assign Rep, reads 'A former member' (Q4): show the Assign Rep there instead, or keep Q4's words *(new (critic 26; OPEN_ITEMS §1 item 8 'Filed by B6'; state §0.356 Left))* Decided 15 Dec: ANSWERS-2.md Q5 A.
- `new/no-owner-deals-note` — An 'N deals have no owner' note where unassigned deals drop out of every member's figures *(new (critic 29; DESIGN.md §6))*

### 30. Rep-deals follow-ups A4: the other owner pickers on one role rule

*rep-deals follow-ups (owner pickers) · L · medium*

The ten owner pickers' three role rules (§0.151) moved onto the one rule answered NOW (n=6, n=20): the pickers B12c-B12f did not build, each offering the same members, a held owner drawn as held (§0.320).

After: Rep-deals follow-ups A3: owner by id on the other screens, Mine and the former-member cell.

From Jeff: Nothing beyond the NOW picker answer.

- `4.6/owner-pickers-role-rules` — Ten owner pickers use three role rules, so a Technician or Dispatcher can own a deal *(§4.6 line 4208)*
- `2.4/call-who-may-own-deal` — Small call: who may own a deal (owner pickers) *(§2.4 line 1330)*

### 31. Rep-deals follow-ups B: member rename carry and rep gates on imports

*rep-deals follow-ups · M · medium*

DESIGN.md §6's writes 'only after B12a-f': the rename carry, the import gates, the by-name stamps and the rename's dealAssigned.

After: Rep-deals follow-ups A4: the other owner pickers on one role rule.

**Decided 18 Dec (Jeff):** imports: "All four imports (Recommended)" — leads, deals, contacts and accounts follow the single saves' owner rule (a named owner an active, joined member; a Sales Rep's leads or deals file names only herself), the file checked whole first; an owner a file names who cannot own records (no such member, deactivated, invited and not joined, a name two members share): "Refuse whole file (Recommended)" — nothing saved, the rows named; a deals file's blank owner the importer's; a leads import row with no owner: "As creating one (Recommended)" — a Sales Rep's hers, an Admin's or Manager's the unassigned pool. The rename carry is not built: a stored name is kept as history, never rewritten (rep-deals ANSWERS.md Q4 A, 13 Dec). **Then (Jeff, 18 Dec, revisiting a deals file's blank owner): "Pick on the import (Recommended)"** — an Admin's or a Manager's deals import picks where rows with no Sales Rep go: Me (the importer, by id) by default, a member by id, or Unassigned; a Sales Rep's blanks are hers; **then "offer the same choice on contacts and accounts imports"** — "New contacts go to:" and "Rows with no Account Owner go to:" alike, the accounts' opening on Unassigned (Jeff, later on 18 Dec: "Unassigned"). A contact import's new companies the importer's by id (ANSWERS-2.md Q100 A, folded). **Built 18 Dec, §0.369** (activities by app id with it; pushed to dev 19 Dec).

- `new/member-rename-carry` — A member rename carries the new name onto the rows they own in the rename's own batch (_memberRename.mjs), built only after B12a-f *(new (critic 29; DESIGN.md §6))* — **decided not to be built** (rep-deals ANSWERS.md Q4 A, 13 Dec: a stored name is history; recorded 18 Dec, 8f4c889; not built in §0.369)
- `new/import-rep-assignment-gate` — The bulk POSTs' rep-assignment gate on imports (leads.mjs:130-158, :176-178; opportunities.mjs:391-397) by member id, as the single saves' owner rule *(new (critic 29; DESIGN.md §6))* — **done in §0.369** (the four bulk POSTs decide every row by `ownersDecided(…, create: true)` — leads.mjs :146 `gate: 'lead'`, opportunities.mjs :421 `gate: 'deal'`, contacts.mjs :127, accounts.mjs :253; a file naming anyone who cannot own records refused whole)
- `new/activities-stamped-by-name` — A task's or activity's Undo stamps the author by name (useActivities.js:149) - by app id *(new (critic 29; DESIGN.md §6 'writes beside the item'))* — **done in §0.369** (an activity is logged by its caller by app id, never moved by an edit, its Undo keeping its stored owner by id — `activityOwnerOf`, activities.mjs :139-144, :198; a task's Undo by id since §0.365)
- `new/sm-one-on-one-task-by-name` — Sales Manager's 1:1 task (SalesManagerTab.jsx:1245) is assigned by the rep's name - by app id *(new (critic 29; DESIGN.md §6))* — **done in §0.366** (found 18 Dec, building §0.369: SalesManagerTab.jsx :1300 seeds no name, the task rail opening on the viewer by id)
- `new/rename-fires-deal-assigned` — A member rename fires dealAssigned on their deals (useOpportunities.js:177) though no owner moved *(new (critic 29; DESIGN.md §6))* — **done in §0.366** (found 18 Dec, building §0.369: useOpportunities.js :186 and :234 send `dealAssigned` by owner id alone)

### 32. Figures follow-ups: quota pace, digest copies, Commit

*reports/sales manager figures · L · medium*

One figure rule each, after the rep-deals run (critic 15: outside Q15's order): the one pace rule (quota-health-pacing) with Reports' Quota pacing sum (new/quota-pacing-sum-rule, split from 4.4/reports-periods-sums) and the digest's pace, the Home card for non-rep roles, Sales Manager's words, the digest copies, the scorecard team ratio and the two Commit figures (Q7 A filed). Re-checks the B2/B3 figures against B8. The Contacts-on-this-deal panel went to its own batch after B10 (n=19). Decided 15 Dec: ANSWERS-2.md Q7 both tracks (Actual and Pace side by side in the digest and Sales Manager, the warning and health score judged by Pace; the build reading Claude's, for Jeff to correct before this step is built).

After: B13 SPIFF claims by rep id; B9 Saved-report templates and saved-report saves.

From Jeff: Digest pace.

- `4.2/quota-health-pacing` — Sales Manager (and digest) health score measures quarter-to-date wins against the whole quarter's quota — every rep reads at risk early *(§4.2 line 1902)* Decided 15 Dec: ANSWERS-2.md Q7 both tracks. — **done in §0.370**
- `4.2/quota-home-card-nonrep` — Home's quota card shows "No quota set" for roles no plan can be set for (Admin, Manager, Dispatcher, Technician) *(§4.2 line 1908)* — **done in §0.370**
- `4.4/digest-attainment-pace` — The digest's attainment is quarter-to-date against the whole quarter, so early in a quarter every rep reads near 0% *(§4.4 line 3371 (Left by §0.328 (d)))* Decided 15 Dec: ANSWERS-2.md Q7 both tracks. — **done in §0.370**
- `4.4/sales-manager-words` — Sales Manager words: 'Commit to date' shows closed over quota; Coaching says 'in this period' over all-time deals; Stuck Deals not narrowed *(§4.4 line 3374 (Left by §0.328 (g)))* — **done in §0.370** (its Stuck Deals part by §0.351 and §0.352)
- `new/scorecard-team-ratio` — Reports scorecard's team activity ratio divides each rep's activities by the selected rep's open deals (ReportsTab.jsx:3800, :3821-3822); B9 converts it to ids without fixing it *(new (critic 30; DESIGN.md B9 :3822 note and §6 figures))* — **done in §0.370**
- `new/digest-health-score-copy` — The Monday digest keeps its own copy of the health score (digest.mjs:431-451, 'mirrors frontend logic') beside SalesManagerTab.jsx:90-95 - one rule *(new (critic 30; DESIGN.md §6 figures))* — **done in §0.370**
- `new/digest-averages-percents` — The digest averages percents across reps (digest.mjs:490-491) instead of summing the figures *(new (critic 30; DESIGN.md §6 figures))* — **done in §0.370**
- `new/two-commit-figures` — Home's and Sales Manager's two different 'Commit' figures - one rule (filed by Q7 A as its own item) *(new (critic 30; ANSWERS.md Q7 A))* — **done in §0.370**
- `new/quota-pacing-sum-rule` — Reports' 'Quota pacing' sums every member's quota, no slice and no role - built with the one pace rule (4.2/quota-health-pacing); the pacing half of 4.4/reports-periods-sums *(new (z_rev2_problems n=15 (split); OPEN_ITEMS :3373))* — **done in §0.370** (the sum by §0.362, its pace here)
- `new/sales-manager-nonrep-owners` — Sales Manager and the Monday digest leave out the deals of a member who is not a Sales Rep (an Admin who sells), unsaid: 19 of UKG's 20 deals *(§4.2, found on prod 15 Dec)* Decided and done in code 15 Dec (Jeff: "build A"; §0.359): every Sales Rep and any other member who owns a deal. Not pushed.

### 33. Sales Manager saves, forecast and coaching notes

*sales manager · L · medium*

SalesManagerTab saves plus coaching notes in one pass; deletes QuotaRepCard once (forecast-nits + quota-dead-code; dead-code-328 loses it - critic 5); builds the Manager two-territory board per the NOW answer. Of 4.8/churn-inline-components (notNow), it moves SalesManagerTab's SubTabs, TeamTab and AuditTab to module scope if the session holds them.

After: Figures follow-ups: quota pace, digest copies, Commit.

From Jeff: NOW: Manager two-territory board.

**Decided 19 Dec (Jeff; ANSWERS-2.md, "Steps 33 to 35"):** a member who can only look may mark their own copy of a team coaching note read, and nothing else.

- `4.7/overtaken-loads-coaching-dispatch` — Coaching notes' and Dispatch's loads keep an answer a later load overtook; add the generation counter *(§4.7 line 4896)* — **closed in §0.371**: coaching notes' half done in §0.295; Dispatch's eight lists load once, so none is overtaken today (OPEN_ITEMS §4.7 keeps what to do if they are read again)
- `1.8/manager-quota-two-territories` — Decide a Manager's quota board for a rep on two territory lists (no headers for a Manager, so two identical rows) *(§1 item 8, line 736 ("Jeff's to decide"; state §0.351 Left))* — **done in §0.371**
- `4.6/coaching-readby-merge` — A coaching note's readBy is rebuilt whole from a read, so two readers can lose a mark *(§4.6 line 4113)* — **done in §0.371**
- `4.2/quota-dead-code` — Dead code: src/components/QuotaRepCard.jsx (imported nowhere) and unread locals in SalesManagerTab.jsx *(§4.2 line 1910)* — **done in §0.371**
- `4.3/sales-manager-guard-landed-save` — Sales Manager's leave guard can say a landed save was not saved *(§4.3 line 2789)* — **done in §0.371**
- `4.8/forecast-refusal-subtab` — A refused forecast call is said only on the Team and Admin sub-tabs, never on Forecast; a later success never clears it *(§4.8 line 5174)* — **done in §0.371**
- `4.8/sales-manager-status-line` — The Sales Manager tab has one status line for every save; a claim action replaces a SPIFF or commission save's 'Saving…' or its refusal *(§4.8 line 5187)* — **done in §0.371**
- `4.2/salesmanager-refusalof` — Sales Manager commission/SPIFF saves judge a refusal on words rebuilt from a string (non-string/blank error + requestId reads as own refusal) *(§4.2 line 2513)* — **done in §0.371**
- `4.5/coaching-note-double-create` — Coaching notes: a lost answer re-sends with a new id (note made twice); a late success closes whichever coaching dialog is open *(§4.5 line 3738)* — **done in §0.371** (its first half by §0.261)
- `4.5/coaching-load-punctuation` — Coaching notes load failure reads '(The server returned 502.).' — doubled punctuation *(§4.5 line 3739)* — **done in §0.371**
- `4.5/coaching-second-delete` — A coaching note's second Delete after a maybe-Delete says 'Not deleted — Not found' and the gone note stays drawn *(§4.5 line 3740)* — **done already, §0.271**
- `4.6/forecast-call-adopt-answer` — After a forecast call lands, Sales Manager keeps its own figure, not the server's answered row — another Manager's call shows only after reload *(§4.6 line 3762 (Left by §0.315 (a)))* — **done in §0.371**
- `4.6/forecast-quarter-window` — A forecast call's quarter is any \d{4}-Q[1-4] with no year window *(§4.6 line 3762 (Left by §0.315 (b)))* — **done in §0.371**
- `4.6/forecast-nits` — Forecast-save nits: 400 says field 'commit' for no figure; old whole-row body answers 200 unsaid; saveUser's general name; dead QuotaRepCard.jsx *(§4.6 line 3762 (Left by §0.315 (c)-(f)))* — **done in §0.371**, but the old whole-row body, still filed ("Left by §0.315" (d))
- `4.6/home-coaching-team-notes` — Home's coaching block never shows a rep their team's notes (rep's member list carries no team) *(§4.6 line 3899)* — **done in §0.371**

### 34. Deal window fixes and its stale save

*deal window · L · medium*

OpportunityModal's save rebuilt once (critic 19): stale-deal-window and the stale-screen decision ride here, not in a later 'Stale screens' batch.

After: B12c The deal window's Sales Rep picker by id.

From Jeff: Stale-screen approach; + New Contact. (Stale-screen approach decided 15 Dec: ANSWERS-2.md Q9 A; + New Contact decided 19 Dec.)

**Decided 19 Dec (Jeff; ANSWERS-2.md, "Steps 33 to 35"):** "+ New Contact" opens a new contact with the typed name and adds them to the deal; Closed Lost offers the company's own reasons, the built-in eight while that list is empty; Reason Won is saved, in a new nullable column on deals (applied on Jeff's go, before the code that names it).

- `4.1/deal-modal-1024` — Deal modal is wider than a 1024-px window; History rows' x goes off-screen *(§4.1 line 1782)* — **done in §0.372**
- `4.2/deal-new-contact-button` — Deal window's Contacts "add new" / "+ New Contact" opens nothing (ModalLayer passes no onOpenNestedContact; falls to setNestedModal nothing draws) *(§4.2 line 1824 and line 2033)* — **done in §0.372**
- `4.2/history-tab-drops-draft` — Deal window's History tab drops a typed activity when another tab is picked *(§4.2 line 1827)* — **done in §0.372**
- `4.2/stale-screen-approach` — Decide how a screen loaded before another change saves non-link fields: send only what changed, or a server stale-row check (updatedAt) *(§4.2 line 1921)* Decided 15 Dec: ANSWERS-2.md Q9 A. — **built in §0.372 for the deal window**; the two rails are steps 44 and 45
- `4.2/stale-deal-window` — Deal window sends every other field from its stale copy (all but untouched links, close date, pipeline, stage, probability, forecast category) *(§4.2 line 1927)* Decided 15 Dec: ANSWERS-2.md Q9 A. — **done in §0.372**
- `4.2/deal-empty-account-text` — A deal with empty Account text but an account id cannot be saved untouched ("Account name is required") *(§4.2 line 1977)* — **done in §0.372**
- `4.2/retried-deal-create` — Closed Lost dialog's retry of a new deal whose first POST landed fails on the primary key *(§4.2 line 2236)* — **done already, §0.261**
- `4.2/lost-reason-editable` — A lost reason cannot be edited after the save (deal window shows lostReason read-only) *(§4.2 line 2314)* — **done in §0.372**
- `4.2/reason-lost-select-dead` — The deal form's "Reason Lost" select writes a field nothing reads *(§4.2 line 2335)* — **done in §0.372**
- `4.2/lost-reason-categories` — The reason dialog's eight categories are hard-coded, not the org's "Reasons lost" list *(§4.2 line 2336)* — **done in §0.372**
- `4.2/deal-window-narrow-clip` — The deal window clips its right side on a narrow screen (Explain/Refresh unreachable at 842 px) *(§4.2 line 2363)* — **done in §0.372**
- `4.2/deal-save-landed-throw` — The deal window's catch also catches a throw from its landed branch (says failure though saved) *(§4.2 line 2504)* — **done in §0.372**
- `4.2/s0300g-window-probability-input` — The deal window's probability box cuts a typed fraction and clamps past 100 without a word *(§4.2 line 2517)* — **done in §0.372**

### 35. Leads tab and lead requests

*leads · L · medium*

LeadsTab and lead-requests in one pass; the Distribute rail's deactivated reps (B8's half). The lead-request claim index moved to the index step.

After: B12f The lead pickers by id.

From Jeff: Convert's account offer.

**Decided 19 Dec (Jeff; ANSWERS-2.md, "Steps 33 to 35"):** converting a converted lead asks first; "See all" and the Cockpit's search work and "···" is removed; a bulk action acts only on ticked rows in view (step 38 too).

- `4.2/convert-after-org-switch` — A convert's deal answered after an org switch leaves its lead unconverted, nothing said; a thrown request marks nothing either *(§4.2 line 1821)* — **done in §0.373**
- `4.2/convert-account-typed` — A convert's Account is the lead's company as typed; a company with no saved account is refused at Save *(§4.2 line 1822)* Decided 15 Dec: ANSWERS-2.md Q11 A. — **done in §0.373**
- `4.2/bulk-convert-miscount` — Bulk Convert's note miscounts when a Converted (or unlisted) lead is ticked *(§4.2 line 1823)* — **done in §0.373**
- `4.3/dead-leads-see-all` — Leads' "See all" has a pointer and no handler *(§4.3 line 2721)* — **done in §0.373**
- `4.3/lead-row-refusal-on-undo-toast` — Lead row's Save and Delete say a refusal on the one-slot undo toast instead of a press notice *(§4.3 line 3159)* — **done in §0.373**
- `4.8/lead-request-drawn-pending` — A manager's Approve or Deny, refused because another press resolved the request, leaves it drawn pending with buttons until a reload *(§4.8 line 5085)* — **done in §0.373**
- `4.8/cockpit-search-label` — The Leads Cockpit's 'Search leads…' is a <span>, not a field *(§4.8 line 5271)* — **done in §0.373**
- `4.8/cockpit-dots-button` — The Leads Cockpit's '···' button does nothing *(§4.8 line 5298)* — **done in §0.373**
- `4.6/lead-requests-answers` — lead-requests.mjs POST tells a withheld lead apart from none (409 vs 404); its GET answers a Dispatcher only their own *(§4.6 line 3757 (Left by §0.298 (f)))* — **done in §0.373**
- `4.4/convert-converted-lead` — A lead row's ↗ and the Cockpit's Convert open a second deal from a lead that is already Converted *(§4.4 line 3306 (Left by §0.343 (p)))* — **done in §0.373**
- `new/distribute-rail-deactivated-reps` — Leads' Distribute Leads rail counts deactivated members as reps and its Auto-assign can hand them leads (the LeadsTab half of 4.8/deactivated-rep-counts) *(new (critic 3; 4.8/deactivated-rep-counts))* — **done already, §0.366**

### 36. Scoped run and dev push 4 (after Leads tab) (Jeff)

*When: After Leads tab, before the Pipeline batch.*

Scoped run since push 3 ('Baseline: green.', exit 0), a Karen browser check of the follow-ups' screens (Accounts Owner picker, AppHeader search owner, Leads assign, Sales Manager; and §0.369's — the deals, contacts and accounts imports' "Rows with no … go to:" as Jeff, with the team list slow or failed too, and as Karen its absence and the whole-file refusals, a leads file naming another member, Log Activity, Quick log and the History log by id: state §0.369) — **done 19 Dec, as Jeff and as Karen, nothing failed (state §0.368, §0.369)**, then the dev push.

- `new/scoped-run-dev-push-4` — Scoped run + dev push after the rep-deals follow-ups group (with its Karen browser check) *(new (critic 12))*

### 37. Decisions: deals and pipeline (Jeff)

*When: Before the Pipeline batch.*

Small calls, each with options in OPEN_ITEMS: header open deals vs won only, a Closed Lost column, a Slack bulk stage summary, QA seed history, a create's won date, the AI score prompt's scope, a person shown twice, kanban touch drag (after a touch-screen try), a rejected claim's hold. The calls that gate a batch are in 'questions'. Decided 15 Dec: a create's won date (ANSWERS-2.md Q1 A), a rejected claim's hold (Q3 A), a person shown twice (Q8 A), the header's open deals beside a won-only list (Q12 A), a Closed Lost column (Q13 A), the kanban touch drag (Q14 A, a long press; the touch-screen try still to be made). Decided 15 Dec: ANSWERS-2.md Q63 A (the AI score prompt's scope: the whole deal, as now). Decided 15 Dec: ANSWERS-2.md Q120 A (QA seed history: no, leave it).

- `2.4/call-header-open-deals-won-only` — Small call: header's '0 open deals' beside a won-only list *(§2.4 line 1324)* Decided 15 Dec: ANSWERS-2.md Q12 A.
- `2.4/call-closed-lost-column` — Small call: a Closed Lost column on Funnel and Kanban *(§2.4 line 1325)* Decided 15 Dec: ANSWERS-2.md Q13 A.
- `2.4/call-slack-bulk-stage-summary` — Small call: a Slack summary line for a bulk stage move *(§2.4 line 1329)*
- `2.4/call-qa-seed-history` — Small call: whether the QA seed writes a history *(§2.4 line 1333)* Decided 15 Dec: ANSWERS-2.md Q120 A (no; nothing to build).
- `4.2/create-stage-won-date` — A deal create takes the body's stageChangedDate and wonDate as sent *(§4.2 line 1826)* Decided 15 Dec: ANSWERS-2.md Q1 A.
- `4.2/ai-score-prompt-scope` — What the AI score's prompt may name within an org (contacts/activities of other reps) *(§4.2 line 1991)* Decided 15 Dec: ANSWERS-2.md Q63 A (the whole deal, as now; nothing to build).
- `4.2/person-shown-twice` — One person shown twice when a deal's names and ids are out of step and the caller lacks that contact *(§4.2 line 1998)* Decided 15 Dec: ANSWERS-2.md Q8 A.
- `4.2/kanban-touch-drag` — The Kanban touch drag looks unable to move a card *(§4.2 line 2501)* Decided 15 Dec: ANSWERS-2.md Q14 A.
- `4.2/s0295d-rejected-claim-holds` — A rejected SPIFF claim still holds its deal's SPIFF — a rep files again only once a Manager deletes it *(§4.2 line 2551)* Decided 15 Dec: ANSWERS-2.md Q3 A.

### 38. Pipeline tab follow-ups, board drags and the selection rule

*pipeline · L · medium*

PipelineTab follow-ups and the board drags together; the cross-tab selection rule (Accounts, Contacts, Pipeline list/kanban/funnel) lands here as one shared rule (critic 8).

After: Rep-deals follow-ups A4: the other owner pickers on one role rule.

From Jeff: Sticky header fix.

- `1.8/smart-view-counts` — Pipeline smart views' chip counts and "My commit" read the board's list, not the filters (under All, "My commit" is everyone's) *(§1 item 8, line 736 (Filed by B5))* — **done in §0.374**
- `1.8/phone-card-smart-view` — Pipeline phone card list draws the filtered deals, not the smart view's *(§1 item 8, line 736 (Filed by B5))* — **done in §0.374**
- `1.8/pipeline-scope-key-per-org` — Pipeline Mine / All choice is one stored key for every org (tab:pipeline:scope) *(§1 item 8, line 736 (Filed by B5))* — **done in §0.374**
- `1.8/dead-pipelineFilterOptions` — Remove window.__pipelineFilterOptions (written and read by nothing) *(§1 item 8, line 736 (Filed by B5))* — **done in §0.374**
- `1.8/dead-sortheader` — Remove dead SortHeader / handleSort in the Pipeline *(§1 item 8, line 736 (Filed by B5))* — **done in §0.374**
- `1.8/saved-view-stage-held` — A saved Pipeline view's stage the list lacks is drawn as a live option, not disabled *(§1 item 8, line 736 (Filed by B5))* — **done in §0.374**
- `4.1/selection-outlives-view` — A row selection outlives the filter/scope/search/smart view that made it; Delete (N) counts hidden ticked rows *(§4.1 line 1784)* — **done in §0.374**
- `4.2/0.312-b-detached-dragend` — A card put back mid-drag fires dragend on a detached node; drag state stays, later non-file drag under the board moves that deal *(§4.2 line 1819 (b))* — **done in §0.374**
- `4.2/0.312-c-datatransfer` — Card onDragStart sets no dataTransfer data (Firefox may not start the drag); Settings → Pipelines' two drags likewise *(§4.2 line 1819 (c))* — **done in §0.374**
- `4.2/0.312-f-sort-caption` — Board caption "Sorted by urgency · last action" claims a sort the board does not do *(§4.2 line 1819 (f))* — **done in §0.374**
- `4.8/pipeline-list-sticky-header` — The Pipeline list view's sticky header never sticks; the Quarters rail's scroll never engages *(§4.8 line 5391)* Decided 15 Dec: ANSWERS-2.md Q16 A. — **done in §0.374**
- `4.2/s0301b-omitted-in-total` — An omitted deal still counts in total and weighted pipeline (Omit removes it from commit/best case only) *(§4.2 line 2516)* — **a question for Jeff ("Left by §0.374" (a))**
- `4.2/s0301d-smart-view-total` — With a smart view on, the Pipeline header's total counts closed deals *(§4.2 line 2516)* — **done in §0.374**
- `4.2/s0300d-list-weighted-closed` — The List's weighted (and export column) counts closed deals where a filter/preset shows them *(§4.2 line 2517)* — **done in §0.374**
- `4.2/s0299i-view-stage-gone` — A saved view naming a stage that is gone shows no deals *(§4.2 line 2525)* — **done in §0.374**

### 39. Settings Pipelines, stage saves and stage colours

*pipeline settings · L · medium*

Settings Pipelines and stage colours both read the org's stage list; one pass.

After: Pipeline tab follow-ups, board drags and the selection rule.

From Jeff: Per-pipeline stages/assignment rules; palettes. Decided 15 Dec: ANSWERS-2.md Q17 A (per-pipeline stages/assignment rules), Q18 B (palettes).

- `2.4/call-stage-avatar-palettes` — Small call: the stage pill and avatar palettes *(§2.4 line 1323)* Decided 15 Dec: ANSWERS-2.md Q18 B. — **held: Jeff reads the colour plan first**
- `4.3/assignment-rules-team-name-rename` — assignmentRules[].team keyed by team NAME is not renamed with the team *(§4.3 line 2616)* Decided 15 Dec: ANSWERS-2.md Q17 A. — **done in §0.375**
- `4.3/rename-stage-loses-text` — A refused Rename stage loses the name typed *(§4.3 line 2782)* — **done in §0.375**
- `4.3/pipelines-calendar-optimistic` — Pipelines and Company calendar set the app's copy before the save lands (guide §18b63 rule 3 otherwise forbids) *(§4.3 line 3008)* — **done in §0.375**
- `4.2/s0302a-stale-stage-copies` — After a stage rename, other tabs'/members' deal copies and saved views keep the old name *(§4.2 line 2515)* — **done in §0.375**
- `4.2/s0302b-pipeline-stages-rename` — Settings → Pipelines' per-pipeline stages keep a renamed stage's old name *(§4.2 line 2515)* Decided 15 Dec: ANSWERS-2.md Q17 A. — **done in §0.375**
- `4.2/s0299e-stage-colour-by-name` — A stage's colour goes by its name (org-named stages grey; Funnel/Reports by place) *(§4.2 line 2523)* Decided 15 Dec: ANSWERS-2.md Q18 B. — **held: Jeff reads the colour plan first**
- `4.2/s0299e-dead-stage-colours` — OpportunityModal's STAGE_COLORS and App's getStageClass are read by nothing *(§4.2 line 2523)* — **done in §0.375**
- `4.2/s0297b-pipeline-stages-rules` — A pipeline's own stages and the Assignment rules are read by nothing *(§4.2 line 2528)* Decided 15 Dec: ANSWERS-2.md Q17 A. — **done in §0.375**
- `4.2/s0297c-pipeline-rename-move` — No screen renames a pipeline or moves its deals to another at once *(§4.2 line 2529)* — **done in §0.375**
- `4.2/s0297g-settings-pipeline-card` — Settings' pipeline card counts stored stages; its "Default pipeline set" check asks only that a pipeline exists *(§4.2 line 2533)* — **done in §0.375**
- `4.2/0.312-e-pipelines-settings-drop` — Settings → Pipelines: 10 px gap between pipeline cards refuses; a card takes any drag (stage drag lights it, moves nothing) *(§4.2 line 1819 (e))* — **done in §0.375**

### 40. Deals endpoint: imports, stage races and rescore

*deals endpoint · L · medium*

opportunities.mjs stage races and the rescore of every write that moves a score.

After: Settings Pipelines, stage saves and stage colours.

- `4.2/import-stage-race-date` — An import's stage entry made in a race is dated the clock read before it (and not counted/audited) *(§4.2 line 2367)* — **done in §0.376**
- `4.2/accountofdeal-trim` — accountOfDeal does not trim the account name where the report engine does *(§4.2 line 2491)* — **done in §0.376**
- `4.2/s0302d-rename-race` — A deal write that read the stage list before a rename and lands after stores the old name (bulk/import too) *(§4.2 line 2515)* — **done in §0.376**
- `4.2/s0300a-import-probability` — An import's Overwrite that moves a stage and names no probability leaves the probability where it was *(§4.2 line 2517)* — **done in §0.376**
- `4.2/s0300e-reopened-default` — A close's earlier default probability reads as the rep's own on a reopened deal *(§4.2 line 2517)* — **done in §0.376**
- `4.2/s0299g-stages-save-rescore` — A stages save rescores no deal; a list naming no open stage is read by the score as stored *(§4.2 line 2524)* — **done in §0.376**
- `4.2/s0297h-create-other-pipeline` — A create an earlier press made is not said to be in another pipeline *(§4.2 line 2534)* — **done in §0.376**
- `4.2/rescore-four-writes` — Four writes move a deal's learned inputs without rescoring (merge, quote accept, automation field update, Admin's clear of activities) *(§4.2 line 2563)* — **done in §0.376**

### 41. Data writes by Jeff's hand (real UKG and demo orgs) (Jeff)

*When: After the read-only database counts sitting (the counts inform them); UKG team ids (R7: its team list holds 4 Clerk ids) whenever Jeff chooses.*

Each is your call; nothing is written without you naming it, and nothing destructive. UKG (real data): name an owner for the 238 'Mike Brown' and 5 'jeffrussell1' contacts; in the app merge Shell - Port Allen, move INEOS WL Plastics - Bowie, fix or leave the 6 deals on sites and the 12 tier breakers; repair team/territory ids. Demo/QA orgs: the duplicate pairs, unowned deals, jsonb strings, heartbeats table, QA test records, old roster names, notifications off.

- `2.2/qa-test-data-0236` — Optionally clear §0.236's TEST data in Accelerep QA *(§2.2 line 911)*
- `2.2/qa-test-values-0234` — Optionally clear §0.234's TEST Company profile values in Accelerep QA *(§2.2 line 916)*
- `2.2/qa-test-records-0211-0212` — Optionally delete §0.211's and §0.212's TEST members and teams in Accelerep QA *(§2.2 lines 923, 931)*
- `2.2/qa-test-records-0209-0210` — Optionally delete §0.209's and §0.210's TEST records in Accelerep QA *(§2.2 line 935)*
- `1.8/ukg-contacts-removed-owner` — Name an owner for UKG's 238 contacts, all owned by a removed member's id ("Mike Brown", no row in any org) *(§1 item 8, line 736 (census 13 Dec))* Decided 15 Dec: ANSWERS-2.md Q6 A (one member Jeff names; the member still to be named).
- `2.4/data-job-jsonb-strings` — Data: rewrite the job editor's jsonb lists stored as strings *(§2.4 line 1280)*
- `2.4/data-drop-job-heartbeats` — Data: DROP the legacy job_heartbeats table, both databases *(§2.4 line 1285)*
- `2.4/data-test-org-unowned-deals` — Data: Accelerep Test org's 32 unowned demo deals — keep or clear *(§2.4 line 1287)*
- `2.4/data-ukg-shell-port-allen-merge` — PROD UKG: merge the empty 'Shell - Port Allen' copy into the real site (keep the site as survivor) *(§2.4 line 1288)*
- `2.4/data-ukg-ineos-bowie-parent` — PROD UKG: 'INEOS WL Plastics - Bowie' sits under INEOS Pigments, not 'INEOS - WL Plastics' *(§2.4 line 1302)*
- `2.4/data-ukg-six-deals-on-sites` — PROD UKG: 6 deals linked by id to sites — each wants the site's parent as account and the site as Site Name *(§2.4 line 1303 (also line 1365))*
- `2.4/data-dev-duplicate-name-pairs` — DEV Accelerep Test: merge 'INEOS'/'Ineos' and 'TransMountain'/'Transmountain' *(§2.4 line 1312)*
- `2.4/notifications-off-non-ukg` — Notifications off in every org but the real UKG — planned, NOT applied *(§2.4 line 1342)*
- `2.4/ukg-tier-rule-breakers` — UKG's 12 accounts (tier account under account) and 6 deals on sites that break house tier rules — leave or fix by hand *(§2.4 line 1365)*
- `4.3/ukg-team-territory-ids-repair` — UKG's team and territory lists name members by Clerk id or by no one - repair is a write to real data *(§4.3 line 2853 (also 2578's remnant: "Repairing UKG's stored ids is still a write to real data - Jeff's call"))*
- `4.2/old-roster-name-records` — UKG's 5 contacts owned by "Jeff Russell (UKG)" name their rep by the old name "jeffrussell1"; a rename does not cascade *(§4.2 line 2317)*

### 42. Decisions: merges, deletes and restores (Jeff)

*When: Before the merge batches.*

Most are 'keep (recommended)' or a recommended wording; a batch of yeses lets Claude strike them. Managers merging by API with no screen decided 15 Dec (ANSWERS-2.md Q19 A: Admins only). Past merges paging decided 15 Dec (ANSWERS-2.md Q32 A: keep the latest 50), and twins on import, no longer deferred (Q23 A: refuse the row in words). The §0.207 defaults decided 15 Dec (ANSWERS-2.md Q33 A: all kept; the §0.206 rollup veto is struck - the App rollup is gone). The owner of a company a contact import makes decided 15 Dec (ANSWERS-2.md Q100 A: the importer, by member id).

- `4.7/past-merges-no-paging` — Past merges lists only the latest 50 merges of a kind, no paging; older Undo only by log id *(§4.7 line 4883)* Decided 15 Dec: ANSWERS-2.md Q32 A.
- `4.7/manager-merge-api-no-screen` — A Manager may merge and undo by the API, with no screen (merge.mjs role gate admits Managers; Find & merge is Admin-only Settings) *(§4.7 line 4889)* Decided 15 Dec: ANSWERS-2.md Q19 A.
- `4.7/undo-name-only-deal-second-shape` — Merge Undo can leave a deal with no account id naming only a site once the survivor's own name goes back (second shape, plus reasoned edges) *(§4.7 line 4911)* Decided 15 Dec: ANSWERS-2.md Q27 A.
- `2.4/s0207-defaults-veto` — §0.207's merge-Undo defaults — Jeff's to veto *(§2.4 line 1199)* Decided 15 Dec: ANSWERS-2.md Q33 A.
- `4.2/undo-parent-gone-keep` — Delete's Undo cannot put an account back under a parent deleted or merged away since — confirm keeping the refusal *(§4.2 line 2053)* Decided 15 Dec: ANSWERS-2.md Q30 A.
- `4.2/undo-refitted-tiers` — Delete's Undo does not put back tiers the delete re-fitted below lifted accounts *(§4.2 line 2099)* Decided 15 Dec: ANSWERS-2.md Q31 A.
- `4.2/d22-other-edges-keep` — D22's other edges (pre-§0.198 deals on sites, by-name twins, merge into a top-level site, survivor's own site deals, account edit no Undo, stale-screen 404/400 refusals, accepted L6, deal linked between delete and Undo, forged marked PUT) — recommended keep *(§4.2 line 2159)* Decided 15 Dec: ANSWERS-2.md Q29 A (the forged marked PUT: Q28 A).
- `4.8/twins-import` — Account, contact and deal CSV imports plan over the rep's own list, so a name only another rep's account has becomes a new account or company, or refuses a new deal *(§4.8 line 5284)* Decided 15 Dec: ANSWERS-2.md Q23 A.
- `4.2/d22-forged-restore-parent` — An Admin's marked PUT naming a parent for a never-lifted top-level account is taken as a restore (open deals left on the new site) *(§4.2 line 2219)* Decided 15 Dec: ANSWERS-2.md Q28 A.
- `4.2/contact-scan-safe-to-merge` — The contact duplicate scan still says "These are safe to merge." (matches by company text, not the link) *(§4.2 line 2300)* Decided 15 Dec: ANSWERS-2.md Q34 A.
- `4.2/contact-import-company-owner` — A new company the contact import makes has no owner *(§4.2 line 2309)* Decided 15 Dec: ANSWERS-2.md Q100 A. — **done in §0.369** (step 31: ModalLayer.jsx :576 sends each new company with the importer's app id)
- `4.2/undo-refused-deleted-link` — A delete's Undo of a record linking a record deleted since is refused and the record stays deleted *(§4.2 line 2385)* Decided 15 Dec: ANSWERS-2.md Q25 A.
- `4.2/link-refusal-words` — The link refusal's words fit another org's record, not a deleted one (deals, Dispatch, claim modal, rule modal, New version) *(§4.2 line 2447)* Decided 15 Dec: ANSWERS-2.md Q26 A.

### 43. Accounts and Contacts lists and readers

*accounts/contacts · L · medium*

Accounts and Contacts lists. Narrowed per critic 1: the two by-name readers are struck (§0.339 accountStandings by link), phantom-fields keeps isVip/isDnc/employeeCount/lead lastActivity (the SM/Home counts are gone; the ReportsTab lines are B7/B8's). Takes AccountsTab's unused imports (file open). Of 4.8/churn-inline-components (notNow), it moves AccountsTab's inline views (TableColumnHeader, SignalView, BusinessBookView, ListView, EmptyState) to module scope if the session holds them.

After: Sitting: read-only database counts.

- `4.6/accounts-mine-dispatcher` — The Accounts tab defaults to Mine for a Dispatcher who owns nothing *(§4.6 line 4211)*
- `4.2/activity-phantom-fields` — Activity fields no column holds (a.company, activity.companyName, a.salesRep read; QuickLogFab writes salesRep, companyName, opportunityName) *(§4.2 line 2029)* — **done in §0.377**
- `4.3/dead-subaccounts-show-all` — Sub-accounts drawer's "Show all" does nothing *(§4.3 line 2721)* — **done in §0.377**
- `4.8/accounts-search-subaccounts` — The Accounts tab's search finds top-level accounts only *(§4.8 line 5165)*
- `4.8/accounts-layout-polish` — AccountsTab layout polish *(§4.8 line 5302)*
- `4.4/subaccount-count-rollup-nits` — Accounts rollup nits: 'N sub-accounts included' counts every level; a rolled-up sub-account's pipeline repeats on parent and self *(§4.4 line 3310 (Left by §0.339 (a), (b)))*
- `4.4/phantom-fields-and-counts` — Reads of fields no row has (isVip, isDnc, employeeCount, lead lastActivity) and per-member activity counts by display name: one batch *(§4.4 line 3310 (Left by §0.339 (e)))* — **done in §0.377** but the lead's last touch, which waits for Jeff
- `4.4/open-deal-two-rules` — The open-deal rule exists twice (dealOpen vs contactDeals isOpenDeal) *(§4.4 line 3310 (Left by §0.339 (h)))* — **done in §0.377**
- `4.4/orphan-subaccount-row` — A sub-account under an account the member cannot read appears on no Accounts row *(§4.4 line 3310 (Left by §0.339 (i)))*
- `4.4/contact-role-reads` — Contacts still draws contact.role (a key no contact has): take both reads off *(§4.4 line 3312 (Left by §0.337 (b)))* — **done in §0.377**
- `new/accounts-tab-unused-imports` — AccountsTab.jsx unused imports and bindings: dbFetch, dbWrite, requestOrg, stillOrg, setAccounts *(new (critics 9 and 25; 'Filed by B6' (g)))* — **done in §0.368** (folded into steps 27-30 — CRITIQUE F-15)

### 44. Account rail, its stale save and twin account names

*account rail · L · medium*

AccountRail's save edited once (critic 19): stale-account-rail with the rail fixes and twins-rename. Includes the server's duplicate-name refusal (asked). Decided 15 Dec: ANSWERS-2.md Q22 A.

After: Accounts and Contacts lists and readers; Deal window fixes and its stale save.

From Jeff: Refuse new duplicate names; namesApart words. Decided 15 Dec: ANSWERS-2.md Q22 A (refuse new duplicate names); ANSWERS-2.md Q24 A (the names told apart).

- `4.6/picker-create-no-audit` — An account made by the account picker's Create writes no audit row at all *(§4.6 line 4198)* — **done in §0.378**
- `4.6/accounts-post-dup-name` — The accounts POST checks no name against the org's (duplicate accounts such as INEOS/Ineos) *(§4.6 line 4199)* Decided 15 Dec: ANSWERS-2.md Q22 A. — **done in §0.378** (the single POST and PUT; the imports in step 106)
- `4.1/account-rail-escape-stale-stack` — Account rail's Escape listener reads the rail stack of an older render *(§4.1 line 1814)* — **done in §0.379**
- `4.2/stale-account-rail` — Account rail sends its name (rename cascade copies old name onto deals and contacts) and owner from a stale copy *(§4.2 line 1925)* Decided 15 Dec: ANSWERS-2.md Q9 A. — **done in §0.379**
- `4.8/account-rail-second-account` — Save on an account rail whose account has left the screen's list creates a second account *(§4.8 line 5206)* — **done in §0.379**
- `4.8/subaccount-back-empty-rail` — Back from a sub-account's rail to a parent the user can't open shows an empty rail titled '—' *(§4.8 line 5209)* — **done in §0.379**
- `4.8/twins-picker-create` — The account picker's Create checks only the caller's list, so a rep can create a second account named like another rep's *(§4.8 line 5280)* Decided 15 Dec: ANSWERS-2.md Q22 A. — **done in §0.378**
- `4.8/twins-rename` — Renaming an account to another account's name runs no duplicate check *(§4.8 line 5282)* Decided 15 Dec: ANSWERS-2.md Q22 A. — **done in §0.378**
- `4.8/create-off-partial-foot` — With Create off, a partly typed name shows 'isn't a saved account' beside the row that matches it *(§4.8 line 5292)* — **done in §0.378**
- `4.2/contact-merge-twin-options` — Two top-level twin accounts read alike in the contact merge's Company options *(§4.2 line 2265)*
- `4.2/merge-refusal-twin-sites` — Two same-name sub-accounts under one parent read alike in a merge's refusal *(§4.2 line 2282)* Decided 15 Dec: ANSWERS-2.md Q24 A. — **done in §0.380**
- `4.2/merge-summary-names` — The merge window's summary names a same-name pair alike *(§4.2 line 2287)* Decided 15 Dec: ANSWERS-2.md Q24 A. — **done in §0.380**
- `4.4/twin-by-name-narrowed` — An unlinked deal or contact read by name on a rep's narrowed list can land on the one twin they can see *(§4.4 line 3310 (Left by §0.339 (c)))*
- `4.4/account-rail-tasks` — The account rail lists no tasks *(§4.4 line 3310 (Left by §0.339 (d)))*
- `4.4/twin-accounts-alike` — Two live accounts of one name with no parent (or a parent off the rep's list) read alike in pickers, while the refusal words say each row names its parent *(§4.4 line 3412)*

### 45. Merged-away rails and lookups

*merges · L · medium*

Merged-away rails and lookups; ContactRail is open, so its stale save (stale-contact-rail) rides here.

After: Account rail, its stale save and twin account names.

From Jeff: The stale-screen answer (asked in the deal window batch). Decided 15 Dec: ANSWERS-2.md Q9 A.

- `4.7/match-by-name-live-first-client` — Lookups by name or email can land on a merged-away twin; match live records first (client screens) *(§4.7 line 4730)* — **done in §0.382** (the Contacts tab and meeting prep since §0.339)
- `4.7/merged-account-rail-routes` — A merged-away account's rail draws it as live with Edit, and four routes still open one *(§4.7 line 4762)* — **done in §0.382** (the task rail's stack pop waits for Jeff)
- `4.7/merged-contact-rail-check` — A merged-away contact's rail is as silent; which routes still reach it was not re-read *(§4.7 line 4790)* — **done in §0.382**
- `4.7/merged-contact-rail-prefills` — A merged-away contact's rail prefills itself into every Log button and + Add Task *(§4.7 line 4346)* — **done in §0.382**
- `4.2/stale-contact-rail` — Contact rail sends the whole row: stale owner (re-claim of a row unassigned since) and org-chart lists go back *(§4.2 line 1923)* Decided 15 Dec: ANSWERS-2.md Q9 A. — **done in §0.381**
- `4.2/log-activity-merged-survivor` — Log Activity from a contact whose account was merged into one the caller's list lacks: untouched Company refused, picker offers Create (would remake survivor) *(§4.2 line 1980)* — **waits for Jeff** (OPEN_ITEMS "Left by §0.382" (a))
- `4.2/merged-line-names-survivor` — The "merged" line does not name the survivor *(§4.2 line 1985)* — **waits for Jeff** (OPEN_ITEMS "Left by §0.382" (a))
- `4.4/merged-rail-survivor` — A merged-away account's rail reads its survivor's records *(§4.4 line 3310 (Left by §0.339 (f)))* — **done in §0.382** (it reads none: its words in place of the tabs)

### 46. Account deletes and Undo

*merges/deletes · L · medium*

accounts.mjs deletes and their Undo.

After: Merged-away rails and lookups.

- `4.2/delete-guard-by-name` — Account delete guard reads a deal with no accountId by name (an open deal named after two accounts blocks deleting either) *(§4.2 line 2045)* — **done in §0.383**
- `4.2/undo-parent-retiered` — Delete's Undo can put a business unit back under a business unit when the deleted account's parent was re-tiered since *(§4.2 line 2084)* — **done in §0.389**
- `4.2/0.316-c-unreadable-created-date` — An unreadable created date (non-ISO DateStyle, infinity, BC/>9999) refuses the whole account Undo (400) *(§4.2 line 2144 (c))* — **done in §0.383**
- `4.2/delete-batch-missed-subaccount` — A delete's batch can miss a sub-account committed between its read and its lift (not in the answer, so Undo misses it) *(§4.2 line 2146)* — **done in §0.383**
- `4.8/delete-survivor-and-merged` — A press deleting both a survivor and the record merged into it deletes both; its Undo re-POSTs the merged one as live, without its merge mark *(§4.8 line 5085)* — **done in §0.389**
- `4.8/stale-put-merged-away` — A stale tab's save (PUT) of a merged-away contact or account lands on a record no list shows *(§4.8 line 5085)* — **done in §0.389**
- `4.8/gone-brought-back` — A row shown as 'gone' can be brought back by another tab's Undo or a stale upsert, and stays shown as gone until a reload *(§4.8 line 5085)* — the contact's stale upsert **done in §0.389**; the screen's half waits for Jeff
- `4.6/account-move-answer-leak` — accounts.mjs single PUT that moves an account answers every lifted deal's account/site and re-tiered accounts whoever owns them *(§4.6 line 3755 (Left by §0.298 (d)))* — **done in §0.384**
- `4.4/dup-probe-no-caller` — The accounts on-create duplicate probe has no caller *(§4.4 line 3464)* — waits for Jeff

### 47. Contact merge moves every link

*merges · L · medium*

merge.mjs links; mergedOwnerId by owner id (DESIGN.md §6) on the same lines.

After: Account deletes and Undo.

- `4.7/prefill-activity-merged-account` — New activity prefilled from a contact or deal on a merged-away account is saved linked to the merged-away account *(§4.7 line 4726)* — **closed: the server follows it since §0.199**
- `4.7/hook-deps-deps-or-empty` — tests/hook-deps.test.mjs does not see `deps || {}` (useMerge.js), only `= deps` *(§4.7 line 4892)* — **done in §0.390**
- `4.7/contact-merge-activity-contactids` — A contact merge leaves activities' contactIds and tasks' chips (tasks.contacts) on the merged-away contact *(§4.7 line 4678)* — **done in §0.390**
- `4.7/account-merge-contacts-accountid` — An account merge leaves contacts' accountId on the merged-away account *(§4.7 line 4687)* — **done in §0.218**
- `4.2/merge-reread-spiff-dispatch` — After a merge or its Undo, re-read SPIFF claims and Dispatch's lists *(§4.2 line 1955)* — **done**: the claims in §0.218; Dispatch in §0.392 (an edit sends only what was changed)
- `4.2/merge-contact-lists` — merge.mjs does not rewrite activities.contactIds, tasks.contacts or the deal's contact text *(§4.2 line 2005)* — **done in §0.390**
- `4.2/contact-rename-deal-text` — A contact rename does not reach a deal's contact text (an account rename does) *(§4.2 line 2008)* — **done in §0.391**
- `4.2/contactid-only-readers` — TaskRail's related activities and ContactMergeReviewModal's counts read contactId only (not contactIds) *(§4.2 line 2021)* — **done in §0.390**
- `4.2/contact-merge-by-value` — A contact merge moves tasks and activities by predicate, not by the ids it logged (mid-merge links move unlogged; Undo leaves them) *(§4.2 line 2271)* — **done in §0.390** (the account merge's: §0.391)
- `new/merge-owner-id` — merge.mjs:53-59 mergedOwnerId: the survivor's owner after a merge decided by owner id, not by name *(new (critic 29; DESIGN.md §6))* — **done in §0.391**

### 48. Decisions: documents and what other roles see (Jeff)

*When: Before the Documents batch.*

Price Book monospace; hide document links a viewer cannot read; whether non-Admins get the web-form token in the settings GET. Decided 15 Dec: the document links, ANSWERS-2.md Q35 A (hidden from Technicians only); the web-form token, ANSWERS-2.md Q36 A (Admins only).

- `2.4/call-price-book-monospace` — Small call: Price book panel's monospace money — match it or leave it *(§2.4 line 1322)*
- `4.6/settings-get-webform-token` — settings.mjs GET answers the web form's token (webToLead.token) to every role *(§4.6 line 3752 (Left by §0.298 (a)))* Decided 15 Dec: ANSWERS-2.md Q36 A.
- `4.6/document-links-withheld` — A document's links name records the viewer's lists withhold (linked record id and stored name) *(§4.6 line 3778 (Found by §0.288 (a)))* Decided 15 Dec: ANSWERS-2.md Q35 A. — **done in §0.393**

### 49. Documents and what a merge moves (with the document_links index)

*documents · L · medium*

The document_links index change (critic 16): documents.mjs:544 targets (documentId, recordType, recordId), the unique index at db/schema.ts:1392. In this batch: add the new unique index with org_id (TEST database, then main; it is looser than the old one, so prod's old inserts are unaffected) and ship code whose onConflictDoNothing names it - only after the index is on main, since an ON CONFLICT target with no matching index fails. The drop of document_links_unique_idx waits until prod ship 3 has put that code on both sites: its own step, 'Schema steps after prod ship 3'. The merge's document moves do not wait on any of it (documentId is org-scoped, so the 3-column index already does the job).

After: Contact merge moves every link; Sitting: read-only database counts.

From Jeff: Go on adding the new index (test DB, then main); invoices past draft on a merge. The old index drop is asked after prod ship 3. Decided 15 Dec: invoices past draft on a merge, ANSWERS-2.md Q38 A (they stay, counted in the merge's words).

- `4.7/merge-document-links-invoice` — A merge moves no document's links, and an account merge no invoice's account *(§4.7 line 4376)* Decided 15 Dec: ANSWERS-2.md Q38 A (draft invoices move, those past draft stay). — the links **done in §0.393** (drawn as the record kept); the draft invoices **done in §0.394**
- `4.6/document-ownerid-clerk` — A document's ownerId is the Clerk id while Tier 1 tables hold users.id *(§4.6 line 4281)* — **waits for Jeff**: a backfill
- `2.4/schema-document-links-org-idx` — Schema: org_id in document_links_unique_idx *(§2.4 line 1266)* — **waits for Jeff**
- `4.1/doc-rail-org-switch` — An open document rail asks for its versions in the org switched to (two 404s logged) *(§4.1 line 1718)* — **done in §0.393**
- `4.8/upload-timeout` — A document upload's timeout never fires (xhr.timeout is never set) and its words carry no step prefix *(§4.8 line 5435)* — **done in §0.393**
- `4.8/r2-orphan-sweep` — A refused or failed document record leaves its file in R2; a retry stores it again *(§4.8 line 5436)* — **waits for Jeff**: it deletes stored files
- `4.8/upload-reload-list` — Neither upload screen reloads the documents list after an upload that landed with an unreadable answer *(§4.8 line 5437)* — **done in §0.393**
- `4.2/document-links-follow-merge` — documents.mjs follows no merge: a link to a merged-away account/contact is stored and drawn by its stored name with no word of the merge *(§4.2 line 2397)* — **done in §0.393** (on the screens)
- `4.6/documents-storagekey` — A documents answer carries storageKey, which no screen needs *(§4.6 line 3759 (Left by §0.298 (h)))* — **done in §0.393**
- `4.4/upload-content-type` — A document upload signs the content type its request names (x.pdf can be stored as text/html) *(§4.4 line 3320 (Left by §0.334 (a)))* — **done in §0.393**
- `new/csv-upload-formula-served` — An uploaded .csv document is served byte for byte, a formula cell intact (Documents) *(new (critic 37; OPEN_ITEMS Left by §0.332 (f) (:3341)))* — **closed as by design (§0.393)**

### 50. Merge Undo races and D22 edges

*merges · L · low*

merge.mjs Undo races.

After: Documents and what a merge moves (with the document_links index).

From Jeff: Prove or accept the races.

- `4.7/merge-read-then-batch-gap` — Merge's read-then-batch gap: rows linked or unlinked between the read and the batch are moved-not-logged or logged-not-moved *(§4.7 line 4848)* — **done in §0.390 and §0.391**
- `4.7/delete-racing-undo` — An account delete racing a merge Undo deletes the record live with the restored links (DELETE's own read-then-write gap) *(§4.7 line 4863)* — **done in §0.395**
- `4.7/undo-unasked-races` — Races the merge Undo does not re-check (parent moved, account added under survivor, deal linked after noDealOn, PUT moving record under survivor) *(§4.7 line 4872)* — the account ones **done in §0.395**, proved by itests; the deal ones accepted
- `4.7/d22-alone-live-namesakes` — D22's 'no other account has the name' counts merged-away accounts in accountParent.js sitesMade's alone (accounts.mjs half) *(§4.7 line 4413)* — **done in §0.395**
- `4.2/d22-merge-undo-by-name` — D22 edge: a merge's Undo can leave a deal with no account id on a site by its name, uncounted, with no age limit *(§4.2 line 2204-2218 (in "D22's edges", line 2159))* Decided 15 Dec: ANSWERS-2.md Q27 A (the same case as `4.7/undo-name-only-deal-second-shape`: accepted, nothing to build).
- `4.2/d22-merge-undo-site-by-name` — A merge's Undo can still leave an id-less deal on a site by its name (uncounted, no age limit) *(§4.2 line 2204)* Decided 15 Dec: ANSWERS-2.md Q27 A (the same case as `4.7/undo-name-only-deal-second-shape`: accepted, nothing to build).
- `4.2/merge-race-survivor-chain` — A move up the survivor's chain while a merge runs can close a loop the placement never saw *(§4.2 line 2292)* — **done in §0.395**

### 51. Tasks and activities: QuickLog, rail, endpoints and Undo

*tasks/activities · L · medium*

QuickLog, the activity rail and tasks.mjs/activities.mjs in one pass. Takes task-completed-refire-stale as a bug (critic 0: claim the first completion in the write's own statement, the leads RACE shape) and the task rail's stale Complete/Snooze saves.

After: Merge Undo races and D22 edges.

- `4.1/quicklog-editable-while-out` — Quick Log's fields stay editable while a log is out; a correction typed meanwhile is cleared unsaid *(§4.1 line 1815)* — **done in §0.397**
- `4.2/stale-task-complete-snooze` — Tasks tab's Complete sends next and Snooze a whole row; a partial body needs ownerIdForUpdate read first *(§4.2 line 1942)* — **done in §0.366**
- `4.2/empty-chips-sanitize` — An empty value on a task's chips or an activity's list: read '' as an empty list in both sanitizes *(§4.2 line 1947)* — **done in §0.396**
- `4.2/activity-before-accounts-loaded` — An activity opened before the accounts list holds its account shows an empty Company; a deal picked then fills the deal's account *(§4.2 line 1987)* — **done in §0.294, §0.296**
- `4.2/single-contact-logs` — QuickLog and a task completion log one contact; ActivityDetailDialog shows the first *(§4.2 line 2022)* — **done in §0.390, §0.397**; Quick log stays one contact
- `4.2/0.317-b-undo-owner-stamp` — A task's and activity's Undo stamps the owner as a create does (unassigned comes back the presser's; renamed assignee comes back unassigned) *(§4.2 line 2145 (b))* — **done** (a task's Undo keeps its stored owner by id since §0.365, an activity's since §0.369 — `activityOwnerOf`)
- `4.2/0.317-c-undo-email-envelope` — An activity's Undo drops its email envelope (emailFrom, emailTo, emailCc, emailMessageId not in sanitize) *(§4.2 line 2145 (c))* — **done in §0.396**
- `4.2/0.317-d-undo-screen-copy` — A task's and activity's Undo keeps the screen's copy, not the row the POST answers (restored created date shows only after reload) *(§4.2 line 2145 (d))* — **done in §0.396**
- `4.8/activity-task-undo-restamp` — The activity and task Undo re-POST resets the created time and stamps the owner again *(§4.8 line 5085)* — the owner half **done** (a task's since §0.365, an activity's since §0.369); the created time put back since §0.317 (`restoreBody`, guide §18b150)
- `4.8/activity-unknown-contact-chip` — An activity's chip for a contact outside the caller's list reads 'Unknown contact' *(§4.8 line 5211)* — **done in §0.397**
- `4.8/quicklog-draft-hidden-deal` — QuickLog's kept draft can save a deal its Opportunity list no longer shows, after a pipeline or view change *(§4.8 line 5216)* — **done in §0.397**
- `4.2/activity-rail-resets-quicklog` — A save from the activity rail closes QuickLog and empties its draft *(§4.2 line 2349)* — **done in §0.397**
- `4.2/task-create-no-status-500` — A task create with no status answers 500 (sanitize writes null into a NOT NULL column) *(§4.2 line 2471)* — **done in §0.396**
- `4.2/task-complete-addaudit-throw` — An addAudit throw after a landed task completion is unhandled *(§4.2 line 2505)* — **closed, not a bug**
- `4.2/quiet-activity-save-thrown` — A quiet activity save's thrown failure answers nothing (TaskRail falls back to "could not be reached") *(§4.2 line 2514)* — **done in §0.261, §0.397**
- `4.2/s0294e-complete-snooze-whole-row` — Complete and Snooze send the whole task row (over a failed reload a merge's Undo can be sent back) *(§4.2 line 2557)* — **done in §0.366**
- `4.4/typeless-activity-call` — An activity stored with no type shows as 'Call' in ActivityRail *(§4.4 line 3225 (Left by §0.321 (d)))* — **done in §0.397**
- `4.4/task-completed-refire-stale` — Doc cleanup: Left by §0.343 (o) (task.completed re-fire) looks closed by §0.339's taskCompleted *(§4.4 line 3306 (Left by §0.343 (o)))* — it was not closed; **done in §0.396**

### 52. Typed lists cut and ranked, and search field keys

*typed lists/search · L · medium*

Typed lists and search keys share the ranked-match helpers. The @mention match (From Jeff, below): decided 15 Dec, ANSWERS-2.md Q39 A (start-of-name kept).

After: Tasks and activities: QuickLog, rail, endpoints and Undo.

From Jeff: @mention match. Decided 15 Dec: ANSWERS-2.md Q39 A (start-of-name kept).

- `4.8/typed-lists-uncut` — Typed lists still drawn whole, with no cut and no ranking (deal window Contacts ~1,500 rows in UKG, buying committee, Site Name, Sales Rep, DocumentLinkPicker, EntitySelector, and others) *(§4.8 line 5238)* — **done in §0.398**
- `4.8/search-field-keys` — Search fields take no arrow, Enter or Escape keys; Enter in the deal window's Account submits; Escape closes the activity rail; four rail Typeahead copies *(§4.8 line 5254)* — **done in §0.399 but for one shared component**
- `4.8/dup-warnings-cut-three` — The duplicate warnings cut at three, unranked and silent; 'Open existing' opens the first *(§4.8 line 5261)* — **done in §0.398**
- `4.8/mention-match` — The deal notes' @mention matches the start of a name only; looser any-word ranked match is Jeff's to decide *(§4.8 line 5265)* Decided 15 Dec: ANSWERS-2.md Q39 A (start-of-name kept).

### 53. Scoped run and dev push 5 (after Typed lists) (Jeff)

*When: After Typed lists, before the App shell batch.*

Scoped run since push 4, a Karen browser check of Accounts, the rails, a merge and its Undo in Accelerep QA (Jeff at the machine for real merges), then the dev push.

- `new/scoped-run-dev-push-5` — Scoped run + dev push after the CRM core group (accounts, merges, tasks) *(new (critic 12))*

### 54. Decisions: owners, managers and pipeline scope (Jeff)

*When: Before the Members server batch.*

Left after Q11 A struck the managedReps entries: whether Manager writes are scoped to their team (sec-manager-team-writes) and whether a Manager writes any profile (both decided 15 Dec: ANSWERS-2.md Q20 A, org-wide as today), See all pipeline (name the pipeline or open every pipeline), and the unwritten profile keys (two entries; managedReps' half is dormant under Q11 A, profile.alertTime remains). The Reports Pipeline dimension moved to 'Feature: report schedules, prompt gaps and a Pipeline dimension'. Decided 15 Dec: profile.alertTime, ANSWERS-2.md Q40 A (alerts follow the digest time, and the settings say so); See all pipeline, ANSWERS-2.md Q41 A (name the pipeline, say what is elsewhere).

- `4.6/manager-writes-any-profile` — The users PUT lets a Manager write any org Sales Rep's profile, forecast calls included *(§4.6 line 4248)* Decided 15 Dec: ANSWERS-2.md Q20 A.
- `4.6/sec-manager-team-writes` — Manager team-scoped writes (Phase 2) *(§4.6 line 4304)* Decided 15 Dec: ANSWERS-2.md Q20 A.
- `4.5/unwritten-profile-keys` — Jobs read profile.managedReps and profile.alertTime, which nothing writes *(§4.5 line 3719 (Left by §0.328 (d)))* Decided 15 Dec: ANSWERS-2.md Q40 A (profile.alertTime; the managedReps half is dormant under Q11 A).
- `4.4/see-all-pipeline` — Home's 'See all' and Sales Manager's Pipeline buttons open the board on one pipeline without the deals they listed *(§4.4 line 3368 (Left by §0.328 (a)))* Decided 15 Dec: ANSWERS-2.md Q41 A.
- `4.4/unwritten-profile-keys` — profile.managedReps and profile.alertTime are read but nothing writes them *(§4.4 line 3371 (Left by §0.328 (d)))* Decided 15 Dec: ANSWERS-2.md Q40 A (profile.alertTime; the managedReps half is dormant under Q11 A).

### 55. Decisions: members and profiles (Jeff)

*When: Before the Members server batch; stored-maker before the Quote PDF/templates batch.*

Refuse a member at an erased address; one stored-maker rule (app id, name read live: recommended; it gates the quote templates and the notNow maker-name-stale); field-level member write (decided 15 Dec: ANSWERS-2.md Q10 A, built in the Members server batch); the words for a member create's title and an all-failed invite; an address on another row. Decided 15 Dec: ANSWERS-2.md Q48 A (a member at an erased address is refused, in words); ANSWERS-2.md Q49 A (an address on another row: stopped, with a page saying why); ANSWERS-2.md Q50 A (an all-failed invite: the server marks the rows that may have gone); ANSWERS-2.md Q51 A (a member create's title: by what happened). Decided 15 Dec: ANSWERS-2.md Q88 A (the stored-maker rule: app id, name read live; one table per batch, quote templates first).

- `4.8/invite-all-failed-marker` — The invitations' all-failed 400 holds Send even when every row was simply invalid; a server marker on rows that may have gone would tell them apart *(§4.8 line 5086)* Decided 15 Dec: ANSWERS-2.md Q50 A.
- `4.8/member-create-title` — A member create that landed with an unreadable answer is titled 'Failed to Save User'; the window's edit path (handleEditUser) is opened by no screen *(§4.8 line 5434)* Decided 15 Dec: ANSWERS-2.md Q42 A (the unused edit path, handleEditUser, is removed); ANSWERS-2.md Q51 A (the title).
- `4.2/s0296c-address-on-other-row` — A member whose address is on another login's row has no row here and uses the app as a Sales Rep of nobody *(§4.2 line 2539)* Decided 15 Dec: ANSWERS-2.md Q49 A.
- `4.5/stored-maker-rule` — One rule for a stored maker: createdBy/ownerName hold a member name in some tables and a Clerk id in others — decide app id, then a batch per table *(§4.5 line 3707)* Decided 15 Dec: ANSWERS-2.md Q88 A.
- `4.6/member-field-level-write` — Member writes put back a racing write: a Pin, Admin's manager save vs ?me, user-role.mjs (P18), PUT ?me role (P19) — a field-level write would close all *(§4.6 lines 3875, 3985)* Decided 15 Dec: ANSWERS-2.md Q10 A.
- `4.4/member-at-erased-address` — A member added after an erasure, at the erased address, keeps every record holding it *(§4.4 line 3308 (Left by §0.341 (c)))* Decided 15 Dec: ANSWERS-2.md Q48 A.

### 56. App shell: profile panel, loads and org switch

*app shell · L · medium*

AppHeader profile panel and App.jsx loads in one pass; the AppHeader digest time picker (the DispatchTab sites went to Dispatch forms). Of 4.8/churn-inline-components (notNow), it moves AppHeader's ST to module scope.

After: Scoped run and dev push 5 (after Typed lists).

- `4.6/org-switch-part-done` — An action cut by an org switch stays part-done in its own org *(§4.6 line 4288)*
- `4.6/secret-lost-on-switch` — A one-time secret made just before an org switch is never shown *(§4.6 line 4290)*
- `4.6/waitfortoken-resolves` — waitForToken resolves rather than rejects on give-up *(§4.6 line 4306)*
- `4.3/profile-panel-signature-empty` — Profile panel's signature box reads empty after the avatar opens it *(§4.3 line 3087)*
- `4.8/profile-signature-blank` — The profile panel's Email signature box reads blank once the panel is opened *(§4.8 line 5218)*
- `4.8/profile-timezone-not-saved` — The profile panel's automatic timezone save shows 'Not saved' for a save the member never made, again after every open *(§4.8 line 5224)*
- `4.8/profile-panel-overflow` — The profile panel runs off a short window (775 px tall in an 800x600 window), and nothing brings it up *(§4.8 line 5398)*
- `4.2/self-rename-stale` — After a self-rename the app keeps the old name until a reload *(§4.2 line 2328)*
- `4.2/s0296d-blank-page-after-switch` — After an org switch, Admin on Settings / Manager on Sales Manager stay on a blank page; links 6, 7 or a quote open blank where Leads/Quotes are off *(§4.2 line 2540)*
- `4.2/s0296e-nav-defaults` — Navs drawn from defaults until settings and role land; phone nav has no Technician branch; Technician with Dispatch off gets a blank page *(§4.2 line 2541)*
- `4.2/s0296f-dispatcher-home-flash` — A Dispatcher's/Technician's Home flashes before Dispatch; a Dispatcher following a Tasks/Pipeline link can land on Dispatch *(§4.2 line 2542)*
- `4.2/s0296g-profile-panel-early` — The profile panel opened before the profile lands shows a Sales Rep badge and default choices; Try again overwrites typed text *(§4.2 line 2543)*
- `4.2/s0296h-avatar-signature` — The avatar's click fills the profile form without the email signature (a stored one reads blank) *(§4.2 line 2544)*
- `4.2/s0296i-deals-load-quarter` — The deals load writes a quarter (from state's fiscal start) into a deal copy with none — read by nothing *(§4.2 line 2545)*
- `4.2/s0296j-same-page-signin` — Another member signing in to the same org in the same page (no gap with no org) keeps the last one's reads *(§4.2 line 2546)*
- `4.2/s0295b-join-window` — A row made between the lists and users?me is a join for two minutes by its last write only *(§4.2 line 2549)*
- `4.2/s0294f-deactivated-code` — Ten of the eleven GETs do not hand on verifyAuth's deactivated code (banner reads it as a sign-in) *(§4.2 line 2558)*
- `4.2/s0294h-load-never-settles` — A load that never settles leaves "Loading…" with no Try again *(§4.2 line 2560)*
- `new/appheader-digest-time-picker` — AppHeader's digest time is a native time input: make it the house TimeDropdown (the AppHeader site of 4.8/native-time-inputs; the four DispatchTab sites stay with that id) *(new (critic 7; memory note native-time-picker))*

### 57. Layers, Escape, popovers and draggable windows

*layers · L · medium*

Escape order, popovers and draggables are one layer stack. From Jeff, below (showPrompt): decided 15 Dec, ANSWERS-2.md Q42 A (remove it). From Jeff, below (draggables band): decided 15 Dec, ANSWERS-2.md Q43 A (the band always below the reminder popups).

After: App shell: profile panel, loads and org switch.

From Jeff: showPrompt; draggables band.

- `6/two-window-closes` — Two copies of a window's close (useLocalLayer and useCloseRequest) — fold one into the other *(§6 line 5802)*
- `4.6/sec-delete-confirm-copy` — Delete-confirm copy should match the soft-delete undo *(§4.6 line 4305)*
- `4.1/notes-popover-unreachable` — Notes popover is drawn by ModalLayer but nothing opens it (give it a way in or retire it) *(§4.1 line 1773)*
- `4.1/number-keys-behind-unsaved` — Number-key shortcuts act behind the "Unsaved changes" guard ("1" re-aims Discard and continue at Home) *(§4.1 line 1787)*
- `4.1/leave-guard-render-late` — Leave guard learns of an edit a render late (only an automated click is that fast) *(§4.1 line 1789)*
- `4.1/popovers-integration-menus` — The three integration row menus are fixed but not portaled *(§4.1 line 1792)*
- `4.1/popovers-menuplacement-fold` — Fold menuPlacement into popoverPlacement *(§4.1 line 1793)*
- `4.1/popovers-height-constant` — Menu card's height allowance is a constant (300) *(§4.1 line 1794)*
- `4.1/popovers-audit-reppicker-status` — Audit RepPickerPopover and the status picker against the popover rule *(§4.1 line 1795)*
- `4.1/legacy-modal-dialogs` — Three dialogs on the legacy .modal class (confirm, prompt, coaching note) — move to inline chrome *(§4.1 line 1796)*
- `4.1/crash-notice-popup-escape` — A popup a checker opens while ModalLayer's crash notice shows is not drawn and takes the Escape of layers below *(§4.1 line 1803)*
- `4.1/draggable-over-reminders` — A raised draggable window draws over the task reminders while ESCAPE_ORDER sends Escape to the hidden popup *(§4.1 line 1813)* Decided 15 Dec: ANSWERS-2.md Q43 A.
- `4.8/reminder-modal-first-click` — The reminder modal takes the first click on the Reports tab *(§4.8 line 5300)*
- `4.8/draggable-z-climb` — The draggable windows' z rises for the whole visit (draws above the rails and shortcuts); on a phone every window is MOBILE_Z 600, under other overlays *(§4.8 line 5303)* Decided 15 Dec: ANSWERS-2.md Q43 A.
- `4.8/new-user-dialog-under` — The New User window's 'Failed to Save User' dialog opens under the window, so a refusal is not seen *(§4.8 line 5361)*
- `4.8/draggable-sideways-swipe` — A draggable window refuses a sideways swipe on a sideways-scrolling table *(§4.8 line 5381)*
- `4.8/notices-light-scrollbar` — The notices stack shows a light native scrollbar beside dark cards *(§4.8 line 5408)*
- `4.8/showprompt-no-caller` — The app's prompt dialog (showPrompt) has no caller *(§4.8 line 5421)* Decided 15 Dec: ANSWERS-2.md Q42 A.

### 58. Bell, badges and the Notifications tab

*notifications · M · medium*

Bell and badges; the phone Tasks badge still counts visibleTasks outside a slice (App.jsx:2102).

After: Layers, Escape, popovers and draggable windows.

From Jeff: Badges, deal alerts, dismiss memory, reminder setter. Decided 15 Dec: ANSWERS-2.md Q44 A (badges); ANSWERS-2.md Q45 A (deal alerts); ANSWERS-2.md Q46 A (dismiss memory); ANSWERS-2.md Q47 A (reminder setter).

- `4.5/phone-tasks-badge-scope` — The phone's bottom-nav Tasks badge counts overdue visibleTasks — the whole org for an Admin outside a Viewing slice *(§4.5 line 3648)* Decided 15 Dec: ANSWERS-2.md Q44 A.
- `4.5/desktop-header-badges` — Desktop header's Tasks and mention badges are never passed by App, so they never draw — wire or remove *(§4.5 line 3648)* Decided 15 Dec: ANSWERS-2.md Q44 A (wire them).
- `4.5/task-reminder-setter` — No screen sets a task reminder — add a reminder field on the task rail or retire the popup *(§4.5 line 3659)* Decided 15 Dec: ANSWERS-2.md Q47 A (add the field).
- `4.5/bell-deal-entries-scope` — The bell's deal entries go to an Admin/Dispatcher for every deal of the org; on an org switch one render uses the last org's lists *(§4.5 line 3669)* Decided 15 Dec: ANSWERS-2.md Q45 A.
- `4.5/bell-task-entry-click` — A bell task entry does nothing when clicked (only deal entries switch tabs) *(§4.5 line 3676)*
- `4.5/task-popup-dismiss-memory` — A task popup's dismissal or snooze lives in page memory only — a reload pops everything still due again *(§4.5 line 3679)* Decided 15 Dec: ANSWERS-2.md Q46 A.
- `4.5/notif-maintenance-category` — The Notifications tab files 'Maintenance agreement expiring (Dispatch)' under 'Quote alerts' *(§4.5 line 3708)*
- `4.5/mention-dot-never-clears` — The Tasks tab's mention dot never clears — feedLastRead has no writer *(§4.5 line 3723)*
- `new/technician-task-popups` — A Technician's own tasks never pop up, while texts reach them *(new (critic 37; OPEN_ITEMS §4.5 (:3667)))*

### 59. Members server: users.mjs saves, emails and Clerk sync

*members server · L · medium*

users.mjs saves and its email/Clerk sync; another member's mobile/SMS/signature (asked NOW). Decided 15 Dec: ANSWERS-2.md Q10 A: member saves write only the fields they name, merged on the server at the write, in this batch (4.6/member-field-level-write, listed under Decisions: members and profiles).

After: Bell, badges and the Notifications tab.

From Jeff: pin-extra-read. Decided 15 Dec: ANSWERS-2.md Q118 A (keep the extra read).

- `4.6/first-signin-email-name` — A first sign-in with no name in Clerk names the row by the full email address *(§4.6 line 4153)*
- `4.6/users-sync-name-drift` — users-sync reports every numbered member as name drift on every sync *(§4.6 line 4167)*
- `4.6/member-email-case` — Members' email addresses compare by exact case *(§4.6 line 4218)*
- `4.6/member-save-deactivate-race` — A member's save racing a Deactivate can undo it (or reactivate) *(§4.6 line 4228)*
- `4.6/audit-stream-batch-delivery` — A multi-row audited write streams its rows one at a time and can outlast the function *(§4.6 line 4238)*
- `4.2/quota-sanitize-old-keys` — Remove old quota keys (annualQuota, q1Quota…, quotaType) from sanitize and the pin — never from storage *(§4.2 line 1916)*
- `4.3/role-word-in-member-name` — Member stored with the role's word in the name ("Jeff RussellAdmin") - find which write copied it *(§4.3 line 2567)*
- `4.3/clerk-sync-territory-metadata` — Clerk sync still fills a blank territory from Clerk user metadata (one value for every org) *(§4.3 line 2613)*
- `4.3/admin-clear-race-lists` — Admin clear leaves on team/territory lists a member created between its read and its delete *(§4.3 line 2621)*
- `4.3/delete-foreign-id-200-audit` — A DELETE of a member id not in this org answers 200 and writes an audit row *(§4.3 line 2847)*
- `4.3/invite-sends-manager-unstored` — Invite page sends `manager` with each invitation; the invite path stores none *(§4.3 line 3085)*
- `4.2/users-name-255` — users.mjs does not cut a name to 255 *(§4.2 line 2334)*
- `4.6/users-invitations-seats-answer` — users.mjs GET ?invitations=pending and ?seats=true answer rep/Dispatcher/Technician/ReadOnly 200 with the name directory; only a Manager gets 403 *(§4.6 line 3780 (Found by §0.288 (c)))*
- `4.6/users-invite-null-500` — users.mjs invite with a null entry or non-string email is a 500 after earlier entries were invited; a null body is a 500 *(§4.6 line 3784 (Found by §0.288 (g)))*
- `4.6/pin-extra-read` — The member's own Pin reads the member's row again (one extra query per Pin) *(§4.6 line 3892)* Decided 15 Dec: ANSWERS-2.md Q118 A (keep it; nothing to build).
- `4.6/users-put-name-unknown-noop` — users PUT: bare {id,name} over stored First/Last stored as the old name with a 200; unknown keys dropped silently; a no-change PUT writes a user.updated row *(§4.6 line 3928 (P20))*
- `4.6/delete-clears-managerid` — Deleting a member (or revoking an invitation) leaves their id in other members' profile.managerId *(§4.6 line 3938)*
- `4.6/email-lowercase` — The users PUT trims an email but does not lowercase it *(§4.6 line 3947 (P33))*
- `new/other-member-mobile-sms-signature` — An Admin's or Manager's save of another member can set their mobile, switch SMS on and write their email signature (users.mjs sanitize) *(new (critic 38; OPEN_ITEMS:3295 ('Found by §0.336's map', left as intended)))*

### 60. Settings Users profile page

*settings users · L · medium*

The profile page.

After: Members server: users.mjs saves, emails and Clerk sync.

From Jeff: Email editable; manager refusal words. Decided 15 Dec: ANSWERS-2.md Q52 A (email managed, read-only in the app); ANSWERS-2.md Q53 A (the refusal names the manager).

- `2.4/call-email-self-editable` — Small call: whether email stays self-editable on the profile *(§2.4 line 1328)* Decided 15 Dec: ANSWERS-2.md Q52 A.
- `4.2/quota-teams-column-profile` — Teams page's "QUOTA Q" column and member profile page's static "—" *(§4.2 line 1914)*
- `4.3/users-profile-leave-guard` — Settings → Users profile page has no leave guard *(§4.3 line 3060)*
- `4.3/profile-stale-roster` — Users profile page shows the member as the roster held them at sign-in (no fresh read on open) *(§4.3 line 3066)*
- `4.3/profile-phone-shows-mobile` — Profile page Phone shows Mobile when Phone is empty, so clearing Phone shows Mobile again *(§4.3 line 3069)*
- `4.3/profile-email-managed-wording` — Email box says "Managed via Clerk - contact admin to change." though the member can change it in their profile panel *(§4.3 line 3071)* Decided 15 Dec: ANSWERS-2.md Q52 A.
- `4.3/profile-audit-lastlogin-unset` — Profile page's "Audit log - Last 5 changes" reads unset settings.auditLog; "Last login" reads unwritten user.lastLoginAt *(§4.3 line 3074)*
- `4.3/profile-team-move-no-territory` — A team change on the profile page moves no territory or vertical (the Teams page's Assign does) *(§4.3 line 3083)*
- `4.3/profile-manager-on-repids` — Manager/Admin moved to a team on the profile page lands on repIds; Teams page counts a team-manager-and-rep twice *(§4.3 line 3092)*
- `4.3/banners-without-close` — Audit log's destination banner and two Users error banners (actionError, userActionError) have no close button *(§4.3 line 3158)*
- `4.3/pending-invite-no-email` — A pending member with no email is counted on the Users list but never listed on Pending invites *(§4.3 line 3160)*
- `4.6/manager-refusal-words` — The manager refusal reads like the 404 for the member being edited *(§4.6 line 3957)* Decided 15 Dec: ANSWERS-2.md Q53 A.
- `4.6/manager-chip-relink` — Manager box chip for a pre-§0.212 row needs two steps to relink — × should put the name into the search *(§4.6 line 3961)*
- `4.6/refused-pick-stays` — A manager (or team) pick refused because it was removed since load stays as a plain chip and the search offers it again *(§4.6 line 3965)*
- `4.6/manager-list-placement` — The Manager box's list stays put when a banner above the form moves the field *(§4.6 line 3970)*

### 61. Settings Teams and Territories pages

*settings teams · L · medium*

Teams and Territories pages share the lists' writers.

After: Settings Users profile page.

From Jeff: Territory accounts column. Decided 15 Dec: ANSWERS-2.md Q54 A (counted live).

- `1.8/territories-clerk-id-tick` — Settings → Territories ticks a member by app id alone, so a Clerk-id entry reads unticked *(§1 item 8, line 736 (Filed by B5))*
- `4.3/clerk-entry-left-on-old-team` — A member moved by app id keeps a Clerk-id entry on the old team *(§4.3 line 2605)*
- `4.3/invited-member-team-list` — No screen can put an invited member on a team's list *(§4.3 line 2623)*
- `4.3/stale-tab-already-listed-sends-nothing` — Stale tab that already lists a member sends nothing (Invite page, member import, profile move) *(§4.3 line 2627)*
- `4.3/invite-deleted-team-silent` — An invite whose team was deleted elsewhere while out says nothing *(§4.3 line 2632)*
- `4.3/take-latest-roster-team-names` — A take-latest keeps the roster's team names as the tab loaded them *(§4.3 line 2638)*
- `4.3/territories-csv-import-merge` — Territories CSV import merges by lower-cased name, collapses legacy entries, blanks Parent/Rule *(§4.3 line 2642)*
- `4.3/assign-team-updated-wording` — Assign says "Team updated, but ... was not" when no team write went out *(§4.3 line 2648)*
- `4.3/teammodal-sales-reps-count` — TeamModal's "Sales Reps (N selected)" counts Sales Reps only, while Assign can add a Manager to repIds *(§4.3 line 2652)*
- `4.3/alert-territories-csv` — window.alert for refusals in Territories' CSV import *(§4.3 line 2743)*
- `4.3/settings-card-teams-count` — Settings card "N teams" counts team names members hold, not the teams *(§4.3 line 2850)*
- `4.3/territories-accounts-column` — Territories' ACCOUNTS (and Pipeline) column reads a stored 0 / '-' that nothing counts *(§4.3 line 2947)* Decided 15 Dec: ANSWERS-2.md Q54 A.
- `4.6/teams-page-deleted-team` — The Teams page hides a member whose team was deleted (not under Unassigned) *(§4.6 line 3902)*
- `4.4/held-long-name-cut` — A held long territory or segment name's cut copies no longer match the list's name *(§4.4 line 3314 (Left by §0.335 (a)))*

### 62. settings.mjs keys, checks and percents

*settings server · L · medium*

settings.mjs keys plus the settings-side percents of unchecked-percents-amounts (critic 22; the SPIFF half is SPIFF hardening's).

After: Settings Teams and Territories pages.

- `3.2/drop-pricebookproducts-key` — Drop the dead priceBookProducts settings key *(§3.2 line 1571)*
- `4.3/derived-key-token-unseen` — A key the server derives on a save (AI blob scrub, legacy API-key migration) gets a token the 200 does not return *(§4.3 line 2691)*
- `4.3/rev-token-non-text` — A stored revision token that is not text refuses every save of its key *(§4.3 line 2840)*
- `4.3/jb3-seed-and-order` — J-B3 seed relies on Postgres evaluating `and` in order inside a case when *(§4.3 line 2843)*
- `4.3/sixteen-unset-settings-keys` — Sixteen settings keys no screen sets by name (unverified scan) *(§4.3 line 2991)*
- `4.3/integration-requests-empty-verticals` — A workspace created by integration requests keeps [] vertical markets (reads like a cleared list) *(§4.3 line 3003)*
- `4.3/holidays-array-check` — holidays.mjs calls raw.filter without an array check *(§4.3 line 3147)*
- `4.2/unchecked-percents-amounts` — Percents and amounts left unchecked: SPIFF percent, claim amount, commission tiers, KPI thresholds, lead conversion benchmarks, lead score ?? 50 *(§4.2 line 2490)*
- `4.4/approval-mode-switch` — A server-only approvalRouting switch drops the other mode's approvers: refuse a switch that leaves a tier with no approver *(§4.4 line 3241 (Left by §0.327 (c)))*

### 63. 4b-4 Settings lists: links and delete guards

*settings lists · L · medium*

Answered as its own batch (links-batch-4b3 ANSWERS.md:32); no batch built it (critics 4/23). Before the plans and settings panels batches that wait on it.

After: settings.mjs keys, checks and percents.

From Jeff: Nothing (Q16 answered).

- `4.3/persona-delete-server-check` — A buyer persona still in use can be deleted - the settings PUT stores buyerPersonas as sent *(§4.3 line 2873)*
- `4.4/time-off-types-shape` — The time-off types list's shape is not checked (dispatchBlockTypes not in SETTINGS_LISTS) *(§4.4 line 3228 (Left by §0.322 (a)))*
- `4.4/category-drop-held` — A settings save naming only dispatchTrades can drop a category a job type holds *(§4.4 line 3240 (Left by §0.327 (b)))*
- `4.4/deleted-template-plans` — A deleted job template or type leaves plans naming it *(§4.4 line 3523)*
- `new/4b-4-settings-list-links` — Batch 4b-4: the Dispatch and sales settings lists records name (dispatchSkills, dispatchCerts, dispatchTrades, dispatchBlockTypes, dispatchPropertyTypes, buyerPersonas, productTypes) - links checked when named anew, a delete guarded while a record holds the entry; the S12 holds in tests/settings-links.test.mjs:287-289 moved onto the rule *(new (critics 4 and 23; docs/design/links-batch-4b3/ANSWERS.md:32 (Q16 'their own batch, 4b-4')))*

### 64. Decisions: settings UI and email templates (Jeff)

*When: Before the Settings panels batch.*

Empty-brace folders; per-rep email templates; email templates on a lead. Decided 15 Dec: ANSWERS-2.md Q55 B (per-rep email templates: build them); ANSWERS-2.md Q56 A (email templates on a lead: yes, same as contacts). Decided 15 Dec: ANSWERS-2.md Q119 A (empty-brace folders: delete all three).

- `2.4/email-per-rep-templates` — Personal (per-rep) email templates *(§2.4 line 1339)* Decided 15 Dec: ANSWERS-2.md Q55 B (build it; the build reading Claude's, for Jeff to correct). No build step lists it yet: step 65, or a step split off for it.
- `2.4/email-templates-on-lead` — Email templates on a lead *(§2.4 line 1340)* Decided 15 Dec: ANSWERS-2.md Q56 A (build it). No build step lists it yet: step 65, or with Q55's if that is split off.
- `4.8/empty-brace-folders` — Three empty folders under src, left by a brace expansion *(§4.8 line 5428)* Decided 15 Dec: ANSWERS-2.md Q119 A (delete all three).

### 65. Settings panel saves, leave guards and refusal words

*settings panels · L · medium*

Panel saves and the refusals-said scans over them.

After: 4b-4 Settings lists: links and delete guards.

From Jeff: Add vs commit. Decided 15 Dec: ANSWERS-2.md Q57 A (a draft until Save).

- `6/refusals-said-known-limits` — tests/refusals-said.test.mjs known limits (scans i and iii) *(§6 line 5775)*
- `6/settings-panels-raw-message` — 27 lines in 24 Settings panels set a catch's raw e.message — use failureWords(e), join CLEANED, widen scan (iv) to all src *(§6 line 5793)*
- `6/scan-iv-shapes` — Scan (iv) reads only a catch clause's own .message — KNOWN LIMITS line now, shapes with the widening *(§6 line 5794)*
- `6/scan-iii-enclosing-ok` — Scan (iii) accepts any .ok in an enclosing condition *(§6 line 5795)*
- `6/scan-iii-binding` — Scan (iii) matches a response by name, not by binding *(§6 line 5798)*
- `4.3/edit-during-own-save-marked-saved` — An edit made while a settings panel's own save is out is marked saved (FlatList, Customer types, Company profile, Lead visibility) *(§4.3 line 2671)*
- `4.3/leave-guard-stale-words` — Leave guard keeps saying "not been saved" after a save that was out when it opened lands or is refused *(§4.3 line 2682)*
- `4.3/same-org-reload-replaces-panel` — A reload of the same org may replace a panel's copy under it (Lead scoring drops an unsaved draft) *(§4.3 line 2707)*
- `4.3/half-typed-forms-leave-guard` — Half-typed add and rename forms are invisible to both leave guards (Company calendar, Pipelines, Connected apps) *(§4.3 line 2749)*
- `4.3/features-api-key-removal-words` — Features asks to "Enter the API key again" after a refused removal *(§4.3 line 2755)*
- `4.3/settings-search-dispatch-switch` — The settings search ignores the org's Dispatch switch *(§4.3 line 2987)*
- `4.3/panel-save-unhandled-throw` — A panel's own Save may leave a refused save's throw unhandled on the screens B-3b and B-3c converted *(§4.3 line 3015)*
- `4.3/settings-cards-loading-state` — Settings cards read "0 personas" / "No data" for a second before settings load *(§4.3 line 3023)*
- `4.3/thirteen-panels-not-putsettings` — Thirteen panels not on putSettings *(§4.3 line 3026)*
- `4.3/add-vs-commit` — Add-vs-commit across settings panels: should Add save at once? *(§4.3 line 3027)* Decided 15 Dec: ANSWERS-2.md Q57 A (a draft until Save, as today).
- `4.3/health-tile-still-reading` — Workspace Health tile shows the green all-clear while its count reads are still out *(§4.3 line 3148)*

### 65a. Home's SPIFFs card: Approved and Rejected buttons (added 22 Dec)

*Home · S · asked for by Jeff*

Jeff, 22 Dec, with a picture of the card: "can we add two buttons at the bottom that say approved and rejected. When a user clicks on those they see a list of approve or rejected spiff claims. Lets put the newest on top of the list and have the rest listed by date in decending order".

Today (`SpiffPanel`, src/Tabs/HomeTab.jsx) "My claims" lists every claim of the member's in one list, newest filed first, each cut to one line, with no date. A claim stores when it was filed (`claimedAt`) and approved (`approvedAt`), but not when it was rejected. So both lists go by the date filed, newest on top, as the card and the Sales Manager's claims list do now, and each row shows that date. No schema change.

Built with it: the two buttons at the foot of the card, each with its count, the pressed one marked, a second press shutting its list; an empty list said in words; claims that were not read said as that, never as none; the whole SPIFF and deal name shown; on a phone too.

Built on the recommendation (Jeff may change it): where the pending and the paid claims go — "My claims" keeps the pending ones, and a paid claim stands under Approved with its Paid mark, since it was approved first.

- `new/home-spiff-approved-rejected` — Two buttons at the foot of Home's SPIFFs card open the member's approved or rejected claims, newest first *(Jeff, 22 Dec)*
- `4.2/refused-save-not-grey` — The Save an account's or a contact's rail refuses is off but drawn black *(OPEN_ITEMS "Left by §0.411" (n), seen 22 Dec)*
- `4.2/picker-refusal-under-list` — A refused Create's words stand under the account list, still open *(OPEN_ITEMS "Left by §0.411" (p), seen 22 Dec)*
- `4.2/distribute-zero-withheld` — A Sales Rep's Distribute leads panel reads 0 for members whose leads are withheld *(OPEN_ITEMS "Left by §0.411" (q), seen 22 Dec)*

### 66. Sales-process settings panels

*settings panels · L · low*

Sales-process panels; the fiscal-year panel counts (critic 8).

After: Settings panel saves, leave guards and refusal words.

From Jeff: Pain points card and fallback. Decided 15 Dec: ANSWERS-2.md Q58 B (the card: count it); ANSWERS-2.md Q59 A (the fallback: the app default's 7).

- `4.2/quota-fy-panel-counts` — Fiscal year page's side panel counts are invented *(§4.2 line 1913)*
- `4.3/pain-points-empty-fallback` — An empty pain points library falls back to three different lists *(§4.3 line 2768)* Decided 15 Dec: ANSWERS-2.md Q59 A.
- `4.3/pain-points-most-used-fake` — Pain points "Most-used pain points" card shows fixed made-up names and numbers *(§4.3 line 2776)* Decided 15 Dec: ANSWERS-2.md Q58 B (count it; the build reading Claude's, for Jeff to correct).
- `4.3/industries-delete-wording` — Industries' "Delete industry" says "Removes tag from all accounts" but only edits the taxonomy *(§4.3 line 2967)*
- `4.3/spiff-filter-in-settings` — SPIFF claims filter keeps its view state in the settings object *(§4.3 line 3021)*
- `4.3/kpi-palette-hex-labels` — KPIThresholdsDetail's "Color palette" card prints hex text labels beside token swatches *(§4.3 line 3030)*
- `4.3/retire-leadconvbenchmarks` — Legacy LeadConvBenchmarks panel could retire if Reports does not use it *(§4.3 line 3032)*
- `4.3/view-accounts-feature` — Settings' "View accounts" (a segment's, an industry's) - make it work *(§4.3 line 3117)*
- `4.3/persona-plural-words` — Buyer Personas' Delete reads "1 contact still use this" (plus §4.8's "Opportunitys"/"Activitys" in one pass) *(§4.3 line 3138)*
- `4.8/doc-picker-plurals` — The document link picker says 'Opportunitys' and 'Activitys' *(§4.8 line 5159)*
- `4.4/painpoints-category-header` — A Pain points first row starting with the word 'Category' is taken as a header *(§4.4 line 3312 (Left by §0.337 (g)))*

### 67. Connected apps and calendar connect

*connected apps · L · low* · **built 22 Dec (§0.415; harness deferred; not pushed)**

Connected apps.

After: Sales-process settings panels.

- `6/connected-apps-dead-branches` — Connected Apps' non-Admin dead branches *(§6 line 5737)*
- `4.3/connected-apps-busy-slot` — Connected apps' one shared busy slot can refuse a user's own second save as stale *(§4.3 line 2797)*
- `4.3/connected-apps-webform-readback` — Connected apps' web form: a failed read-back leaves the token ahead of the value *(§4.3 line 2804)*
- `4.3/connected-apps-calendar-disconnect-org-switch` — Connected apps' calendar Disconnect re-reads after an org switch into an unmounted panel *(§4.3 line 2813)*
- `4.3/connected-apps-remount-rereads` — Connected apps drawn again on a stale refusal re-reads its three cards and clears the calendar return note *(§4.3 line 2817)*
- `4.3/connected-apps-note-colour` — Connected apps' "Saved - the new link could not be read" note drawn in the danger colour *(§4.3 line 2821)*
- `4.3/holiday-sources-card-dead` — Company calendar's "Connected holiday sources" card does nothing (no Connect/Disconnect handlers; reads unset googleCalendarConnected) *(§4.3 line 3038)*
- `4.3/corporate-calendar-disconnect-row` — A landed corporate calendar Disconnect whose reload fails keeps its row *(§4.3 line 3154)*
- `4.3/calendar-connect-reasons` — Calendar Connect says the wrong reason offline, on a member's 403, and over the server's 400/503 words *(§4.3 line 3156)*
- `4.3/calendar-return-any-surface` — A calendar connect's return words show on any surface for their provider; Settings cleanups capture calConnectResult at mount *(§4.3 line 3157)*

### 68. Audit log, server audit rows and Security health

*audit/security · L · medium* · **built 22 Dec (§0.416, §0.417; harness deferred; not pushed)**

Audit log screens and the server rows they read.

After: Connected apps and calendar connect.

From Jeff: Is an export a warning. Decided 15 Dec: ANSWERS-2.md Q60 A (yes).

- `4.6/audit-plain-puts` — Thirteen files audit only their mass paths; a plain PUT on a deal, account, contact, lead, task or activity writes no server audit row *(§4.6 line 4193)*
- `4.6/audit-caller-role` — Audit rows carry no caller role *(§4.6 line 4196)*
- `4.6/audit-panel-paging` — The audit log panel reads only the last 500 rows; wants paging *(§4.6 line 4197)*
- `4.6/sec-health-page-real` — Move the Security-health page's mock events feed and score onto the real audit log *(§4.6 line 4302)*
- `4.6/recently-changed-clerk-id` — Recently changed and the Audit log export name a member by Clerk id (~18 writeAudit calls name no member) *(§4.6 line 4339)*
- `4.6/audit-badge-maybe-removed` — The Audit log's badge still counts a destination marked not known after a maybe-Remove *(§4.6 line 4340)*
- `4.3/alert-blocked-policy` — window.alert for a blocked security policy *(§4.3 line 2743)*
- `4.8/audit-filter-double-panel` — The Audit log's filters draw a panel inside a panel (double border, horizontal scrollbar); picking may not close the menu *(§4.8 line 5342)*
- `4.4/client-audit-entry` — Client audit entry (audit-log POST) takes its name, detail, entity id and row id from the body *(§4.4 line 3291 (Found by §0.336's map (f)))*
- `4.4/audit-stream-pause-audit` — The audit stream's own pause writes no audit row *(§4.4 line 3302 (Left by §0.347 (f)))*
- `4.4/audit-dest-edit` — A held audit-stream destination on a refused address cannot be edited (only removed and added again) *(§4.4 line 3304 (Left by §0.345 (b)))*
- `4.4/audit-warn-export` — The Audit log's warn list names export.bulk, which nothing writes *(§4.4 line 3312 (Left by §0.337 (c)))* Decided 15 Dec: ANSWERS-2.md Q60 A.

### 69. Scoped run and dev push 6 (Jeff)

*When: After Audit log.*

Scoped run and Karen check over the app shell, members and settings group.

- `new/scoped-run-dev-push-6` — Scoped run + dev push after the app shell, members and settings group *(new (critic 12))*

### 70. Server role gates: shared helpers, shadow names and gate residue

*server endpoints (role gates) · M · medium* · **built 22 Dec (§0.418; harness deferred; not pushed), but for `auth-org-id-fallback`, which waits for Jeff**

Role gates (split from the old 16-item sweep, n=18): automations, webhooks, export-schedules, export-dsr, api-keys, backup and export-runs onto the shared role helpers; local isAdmin/isManager/isReadOnly that shadow the imports renamed; products.mjs's refusal residue and two doubled order pins; the internal send-email/send-sms handlers removed; auth.mjs's payload.org_id fallback - each a tests/gates/answers.mjs line.

After: Scoped run and dev push 6.

From Jeff: Clerk token v2 (auth-org-id-fallback).

- `4.6/role-gate-shared-helpers` — Move automations, webhooks, export-schedules, export-dsr, api-keys, backup and export-runs onto the shared role helpers *(§4.6 line 4293)*
- `4.6/role-gate-shadow-names` — Rename local isAdmin / isManager / isReadOnly that shadow the imports *(§4.6 line 4295)*
- `4.6/gate-return-residue` — products.mjs:104 and :142 refusal returns still delete unseen; two order pins read text occurring twice (stale-deletes.test.mjs:349, account-parent.test.mjs:630) *(§4.6 line 3788)*
- `4.4/internal-send-handlers` — Remove the internal send-email and send-sms HTTP handlers (an open relay if INTERNAL_API_SECRET leaks) *(§4.4 line 3292 (Found by §0.336's map (g)))*
- `4.6/auth-org-id-fallback` — auth.mjs falls back to payload.org_id when a token has no o claim *(§4.6 line 4284)*

### 71. Server create input checks: foreign and non-text ids, typed names

*server endpoints (create checks) · L · medium* · **built 22 Dec (the server half §0.419, the forms and the imports §0.420; harness deferred; not pushed)**

Create input checks (n=18): the creates that 500 on a client id another org holds (coaching notes, lead requests, recommendation log, audit log, export-dsr, export-schedules) with a scan test; quotes and export-runs taking a non-text id; stored ids taken as given; typed names over their column (saved reports, deal names, export run names) cut or refused on the server.

After: Server role gates: shared helpers, shadow names and gate residue.

- `4.6/creates-500-foreign-id-class` — Creates that answer 500 for a client id another org holds: the rest of the class, with a scan test *(§4.6 line 4078)*
- `4.6/quotes-exportruns-nontext-id` — The quotes and export-runs creates take an id that is not text *(§4.6 line 4089)*
- `4.6/stored-ids-taken-as-given` — Ids stored on records are taken as given (every reader stays in its org) *(§4.6 line 4277)*
- `4.4/typed-names-over-column` — Typed names over their column are still a 500: saved report and deal names (cut on the screen only) and an export run's typed name *(§4.4 line 3315 (Left by §0.335 (b)); line 3317 (Left by §0.335 (d)))*

### 72. Single PUTs never re-create a deleted row

*server endpoints (single PUTs) · L · medium* · **built 22 Dec (§0.419; harness deferred; not pushed)**

One class (n=18): the CRM single PUTs still write through insert ... onConflictDoUpdate, so a row deleted between the read and the write is written again (a deal with no owner); every PUT refuses it as the accounts PUT does, under tests/put-upserts.test.mjs and owner-race.itest.mjs.

After: Server create input checks: foreign and non-text ids, typed names. The contacts PUT is an update since §0.389.

- `4.6/put-upsert-race-recreate` — Single PUTs still write through insert ... onConflictDoUpdate, so a row deleted mid-request is re-created *(§4.6 line 4112)*
- `4.8/put-recreates-deleted-row` — A single PUT on a row deleted since its read writes the row again (its upsert's insert arm); only the accounts PUT refuses it *(§4.8 line 5085)*
- `4.5/upsert-insert-no-owner` — A deal single save that lands as an insert (deal deleted between read and write) re-creates it with no owner *(§4.5 line 3601 (Left by §0.304 (d)))*

### 73. Failed reads in the app: automations, residue and test gaps

*server endpoints (failed reads) · L · medium* · **built 22 Dec (§0.421, with step 74; harness deferred; not pushed)**

Failed reads inside the app (n=18), under tests/failed-reads.test.mjs: dispatchAutomations answering a failed rules read as none (its ledger row first, the rule lost for 7 days); the residue in duplicates, train-lead-model, email-inbound, score-leads-batch and integration-requests; the missing tests of modelsTrained and the caller cache's bound.

After: Single PUTs never re-create a deleted row.

- `4.6/automations-failed-read-none` — dispatchAutomations answers a failed read of the rules as none — the signal's ledger row is written first, so that rule is lost for 7 days (score drop's for good) *(§4.6 line 3766 (Left by §0.292 (b)))*
- `4.6/failed-reads-residue` — Failed-read residue: duplicate probe 500 read as none; train-lead-model update fail; email-inbound address lost; score-leads-batch model write fail; requesterOf roster fail *(§4.6 lines 3770-3774 (Left by §0.292 (f)-(j)))*
- `4.6/failed-reads-test-gaps` — No test reads modelsTrained in the nightly answer, or the caller cache's 500-entry bound *(§4.6 line 3775 (Left by §0.292 (k)))*

### 74. External reads of the failed-read shape

*server endpoints (external reads) · L · medium* · **built 22 Dec (§0.421, with step 73; harness deferred; not pushed)**

External reads of the failed-read shape (n=18): email-inbound's fetch, user-role, clerk-mfa-status, calendar-events, users-sync, pending invitations, auth and public-api - each a failure said, never read as none.

After: Failed reads in the app: automations, residue and test gaps.

- `4.6/external-reads` — External reads of the failed-read shape (email-inbound fetch, user-role, clerk-mfa-status, calendar-events, users-sync, pending invitations, auth.mjs, public-api key lookup) — read each before acting *(§4.6 line 3776 (Left by §0.292 (l)))*

### 75. Additive unique indexes (one schema step)

*schema · M · medium*

The additive indexes gathered (critic 17/24): one login one technician, jobs/invoices/documents unique, the lead-request claim, the backup audit index, the schema comment. Needs the read-only counts sitting's duplicate counts first. In this batch: the code that turns each violation into a refusal in words (by its SQLSTATE, never naming a not-yet-built index as an ON CONFLICT target, so it runs before and after the apply) and the indexes on the TEST database. The apply to the shared main waits until prod ship 3 has put that code on both sites (the §0.318 precedent: built after production shipped the code) - its own step, 'Schema steps after prod ship 3'. The document_links change went to Documents. Decided 15 Dec: ANSWERS-2.md Q62 A (the users name unique index, `2.4/schema-users-name-unique-idx`, joins this batch's indexes; a clash is answered 'name taken').

After: Sitting: read-only database counts; External reads of the failed-read shape.

From Jeff: Go per index on the TEST database during the batch; the main apply is asked after prod ship 3.

- `2.3/one-login-one-technician` — One login, one technician, enforced by the database: partial unique index plus restore cleanup *(§2.3 line 1141)*
- `6/0.207-schema-comment` — db/schema.ts merge_log.rewrites comment omits tiers, onSurvivor, rows *(§6 line 5549)*
- `4.8/unique-indexes-jobs-invoices-docs` — Unique indexes: one job per quote, one live invoice per job, one (document, v) *(§4.8 line 5085)*
- `4.8/lead-request-claim` — The lead request POST has no claim: a lead assigned in between still gets a pending request, and no unique index stops two pending requests *(§4.8 line 5085)*
- `4.4/backup-audit-index` — The backup job reads audit_log across orgs every run (only an org_id index exists) *(§4.4 line 3309 (Left by §0.340 (e)))*

### 76. AI calls, lead scoring and the recommendation log

*AI · L · medium* · **built 22 Dec (§0.422; harness deferred; not pushed), but for the owner id column (`reclog-rep-by-name`, `reclog-owner-id-column`), which waits for Jeff's go**

Recommendation log (owner id column, DESIGN.md §6) and the AI calls.

After: Additive unique indexes (one schema step).

From Jeff: Go on the reclog column; overdue rows. Decided 15 Dec: ANSWERS-2.md Q64 A (overdue rows: left out of the report); the go on the reclog column is still asked.

- `6/train-now-one-invocation` — A large org's Train now runs the nightly lead engine inside one function invocation *(§6 line 5753)*
- `4.6/reclog-rep-by-name` — The recommendation log names its rep by display name (no owner id) *(§4.6 line 4203)*
- `4.3/train-now-config-changed` — Train now's "rules changed" answer leaves the Lead scoring panel on the old rules and token *(§4.3 line 2699)*
- `4.2/report-prompt-audit-detail` — The report reader's audit row keeps only the status, not the cause *(§4.2 line 2354)*
- `4.2/anthropic-auth-header` — Switch both Anthropic calls from legacy x-api-key to Authorization: Bearer *(§4.2 line 2359)*
- `4.2/ai-model-greyout-test` — The Features panel's grey-out of a model the key cannot call has no test *(§4.2 line 2361)*
- `4.2/recommendation-get-reminder-rows` — Recommendation report GET counts task-reminders' taskReminder rows in the total *(§4.2 line 2371)*
- `4.5/overdue-ledger-ignored` — Overdue-task ledger rows are judged 'ignored' and counted in the member's Recommendation report *(§4.5 line 3598 (Left by §0.307 (d)))* Decided 15 Dec: ANSWERS-2.md Q64 A (left out, as renewal rows are).
- `4.5/reclog-owner-id-column` — recommendation_log keys a rep by name: rep scope lost on rename, and the hourly signals' weekly dedup re-fires after a rename — add an owner id column *(§4.5 lines 3599, 3600, 3601 (Left by §0.306 (a), §0.305 (d), §0.304 (b)))*
- `4.6/reclog-days-500` — recommendation-log.mjs GET with a non-number days is a 500 (invalid date thrown building the statement) *(§4.6 line 3758 (Left by §0.298 (g)))*
- `4.6/reclog-post-any-actiontype` — recommendation-log.mjs POST takes any actionType — a rep who knows a task id can stop another member's task reminder for good *(§4.6 line 3785 (Found by §0.288 (h)))*

### 77. Decisions: automations, mail and Slack (Jeff)

*When: Before 'Texts, digest, alert job and the server's days'.*

Before the digest batch if possible (4xx ledger, renewal pref-off, whose day, tiny-funnel momentum). The rest are accept-or-fix calls: unsigned rule webhooks, a web-form lead's other actions, lead.converted edges, Slack autolink and marks, visitor words, blank-To doubles, imported leads' events, web leads email Admins and custom fields. Decided 15 Dec: ANSWERS-2.md Q65 A (renewal pref-off: record nothing when it is off); ANSWERS-2.md Q66 B (whose day: each rep's own; the build reading Claude's, for Jeff to correct); ANSWERS-2.md Q67 A (tiny-funnel momentum: left as is); ANSWERS-2.md Q68 A (4xx ledger: record and carry on, except 'too many'); unsigned rule webhooks, ANSWERS-2.md Q70 A (left unsigned, the note kept); Slack autolink and visitor words, ANSWERS-2.md Q72 A (accepted for now); Slack formatting marks, ANSWERS-2.md Q73 A (accepted); web leads email Admins, ANSWERS-2.md Q74 A (use a rule, said on the card); custom fields on the web form, ANSWERS-2.md Q75 B (built as its own feature; the build reading Claude's, for Jeff to correct); imported leads' events, ANSWERS-2.md Q76 A (none fired, said on the import screen and in the rule editor); lead.converted firing again after a delete, ANSWERS-2.md Q77 A (accepted for now); a member's lead with the web form's id prefix, ANSWERS-2.md Q78 A (refused).

- `2.4/webleads-email-admins` — Web leads: email Admins and Managers on a new web lead *(§2.4 line 1335)* Decided 15 Dec: ANSWERS-2.md Q74 A (no new email; the web-form card says to add a 'lead created' rule with a typed address; needed before step 83).
- `2.4/webleads-custom-fields` — Web form: custom form fields *(§2.4 line 1338)* Decided 15 Dec: ANSWERS-2.md Q75 B (build it as its own feature, not the recommended "Not now"; the build reading Claude's, for Jeff to correct before step 83, which may need a step split off for it).
- `4.5/renewal-ledger-pref-off` — Renewal ledger row written for a recipient whose notification preference is off *(§4.5 line 3595 (Left by §0.311 (c)))* Decided 15 Dec: ANSWERS-2.md Q65 A (record nothing when it is off). To build in step 78.
- `4.5/team-digest-overdue-day` — Monday team digest counts each rep's overdue tasks by the run's UTC date while its record holds the manager's own date *(§4.5 line 3596 (Left by §0.310 (d)))* Decided 15 Dec: ANSWERS-2.md Q66 B (each rep's own day; the build reading Claude's, for Jeff to correct). To build in step 78.
- `4.5/blank-to-doubles-stage-email` — A blank-To automation on a stage move doubles the deal's own stage email to the owner *(§4.5 line 3600 (Left by §0.305 (b)))*
- `4.5/momentum-few-stages` — An org with two or fewer open stages gets no momentum alert *(§4.5 line 3602 (Left by §0.303 (d)))* Decided 15 Dec: ANSWERS-2.md Q67 A (left as is; nothing to build).
- `4.5/import-leads-no-events` — Imported leads fire no lead.created webhook or automation *(§4.5 line 3725)* Decided 15 Dec: ANSWERS-2.md Q76 A (they stay quiet; the import screen and the rule editor say so; needed before step 83).
- `4.4/alert-mail-4xx-ledger` — A rep's alert mail refused outright (4xx) leaves no ledger row, so it is retried at all four passes *(§4.4 line 3299 (Left by §0.348 (c)))* Decided 15 Dec: ANSWERS-2.md Q68 A (record and carry on, except 'too many'). To build in step 78.
- `4.4/rule-webhook-unsigned` — A rule's webhook post is unsigned (Settings → Webhooks signs) *(§4.4 line 3303 (Left by §0.346 (b)))* Decided 15 Dec: ANSWERS-2.md Q70 A (left unsigned, the editor's note kept; nothing to build).
- `4.4/webform-lead-other-actions` — A web-form lead's other rule actions (task, Slack post) still run on a stranger's lead *(§4.4 line 3306 (Left by §0.343 (e)))*
- `4.4/lead-converted-edges` — lead.converted edges: a lead created Converted is undated; a restore or re-create fires again; a member can give a lead the web-form id mark; a lead whose date a past save cleared *(§4.4 line 3306 (Left by §0.343 (r), (s), (t), (u)))* Decided 15 Dec: ANSWERS-2.md Q77 A (a restore or re-create firing again is accepted for now; no separate conversion record); ANSWERS-2.md Q78 A (a member's create or import with the web form's id prefix is refused in words, a backup restore exempt; needed before step 83).
- `4.4/slack-rule-autolink` — A rule's Slack message on the org's own event auto-links a merged value *(§4.4 line 3326 (Left by §0.334 (g)))* Decided 15 Dec: ANSWERS-2.md Q72 A (accepted for now; nothing to build).
- `4.4/visitor-words-past-lead` — A web-form visitor's words still reach rule messages past the lead (deal after Convert, rule-made task) *(§4.4 line 3348 (Left by §0.330 (a)))* Decided 15 Dec: ANSWERS-2.md Q72 A (accepted for now; no origin mark on deals or tasks).
- `4.4/slack-formatting-marks` — A stranger's mrkdwn formatting still renders, and a typed ``` closes a report's code block *(§4.4 line 3351 (Left by §0.330 (d)); line 3358 (Left by §0.329 (d)))* Decided 15 Dec: ANSWERS-2.md Q73 A (accepted, in outside text and report cells alike; nothing to build).

### 78. Texts, digest, alert job and the server's days

*jobs/days · L · medium* · **BUILT 22 Dec (§0.423, the four text items; §0.424, the rest; harness deferred; not pushed). `alert-worst-case-prices` stands as designed (§0.348); `automations-signal-only-job` too: it is what the trigger means**

The alert job's texts (mention-sms), the digest and alert job, and the server's day counts - the texts are the alert job's sends. The screens' day fixes went to 'Days on screens' (n=17). Added 22 Dec: the digest prints a raw deal id as the deal's name (digest.mjs:234, :275 read `relatedTo`, where Quick log and the meeting panel store the id) — name it by its id, in the org.

After: AI calls, lead scoring and the recommendation log; Decisions: automations, mail and Slack.

From Jeff: Decisions: automations, mail and Slack first if possible. Decided 15 Dec, those this step waits on: ANSWERS-2.md Q65 A (renewal notices turned off), Q66 B (the team digest's day), Q67 A (short pipelines: nothing to build), Q68 A (a refused alert email), Q69 A (a rep's task handoff).

- `3.5/automations-signal-only-job` — Automations: a rule fires only when the job raises the signal *(§3.5 line 1650)*
- `3.5/automations-days-overdue-utc` — Automations: days_overdue counts UTC days, like every deal signal *(§3.5 line 1652)*
- `4.2/server-day-counts-utc` — Server day counts are UTC's, not the member's (ai-score prompt, pipeline-alerts, digest) *(§4.2 line 2364)*
- `4.2/deal-score-server-today` — _dealScore.mjs serverToday is the UTC day — score reasons a day longer than the deal window after 6 pm Central *(§4.2 line 2364)*
- `4.5/digest-record-write-fail` — A digest whose digest_sends record fails to write after the email went is sent again on a rerun of that hour *(§4.5 line 3596 (Left by §0.310 (b)))*
- `4.5/digest-localhour-offsets` — localHourToUtc fires half-hour zones 30 min late, never fires a spring-forward skipped hour, and reads the wall clock not the run's now *(§4.5 line 3596 (Left by §0.310 (c)))*
- `4.5/renewal-recipients-test-gap` — Renewal notices' recipients are pinned in text only — the integration suite seeds no agreements *(§4.5 line 3599 (Left by §0.306 (c)))*
- `4.5/rep-handoff-not-texted` — A Sales Rep's handoff of a task or deal to a teammate is never texted (mention-sms 403s the caller as not the owner) *(§4.5 line 3602 (Left by §0.303 (b)))* Decided 15 Dec: ANSWERS-2.md Q69 A (a task's handoff texts the new owner once).
- `4.5/stage-texts-window-only` — Stage and win texts are sent only from the deal window — board drag, Lost dialog and import send none *(§4.5 line 3602 (Left by §0.303 (c)))*
- `4.5/gate-matrix-own-text` — Gate matrix's own-record text requests answer 200 whether or not the own-act skip fires *(§4.5 line 3602 (Left by §0.303 (e)))*
- `4.5/stage-text-no-author` — A stage text whose last move has no author id is still reported as the caller's after a save that moved nothing *(§4.5 line 3602 (Left by §0.303 (g)))*
- `4.4/alert-first-read-load` — The alert job reads every org's users, deals and activities four times an hour *(§4.4 line 3298 (Left by §0.348 (b)))*
- `4.4/alert-worst-case-prices` — Alert prices are worst cases, so in a busy hour an org late in the order may not start *(§4.4 line 3301 (Left by §0.348 (e)))*
- `4.4/digest-literal-stages` — digest.mjs and pipeline-alerts.mjs decide open and won by the literal 'Closed Won' / 'Closed Lost' *(§4.4 line 3371 (Left by §0.328 (d)))*

### 79. Days the server prints and stamps

*days · L · low* · **BUILT 22 Dec (§0.425; harness deferred; not pushed)**

Every printed day; takes quote-pdf-server-day (critic 22).

After: Texts, digest, alert job and the server's days.

- `4.8/quote-pdf-server-day` — The quote PDF's footer date is the function host's day, not the org's *(§4.8 line 5097)*
- `4.2/server-printed-days-utc` — Days the server prints/stamps use the function's clock (quote PDF date, digest Week of/Monday, created/move days, invoices, rule task due day, quota fiscal year, record-number year) *(§4.2 line 2364)*

### 80. Days on screens: calendar days and the date-local guard

*days (screens) · M · low* · **BUILT 23 Dec (§0.427; harness deferred; not pushed)**

The client-side day fixes, split from the alert-job batch (n=17): Home's 'completed this week' by the member's day (HomeTab.jsx:476-479), 'yesterday' / 'N days ago' by calendar days (AdminView, AuditDetail, BackupDetail, ExportDetail, ApiKeysDetail, TasksTab), days compared through new Date(day) (FunnelView, KanbanView, PipelineTab, ReportsTab) - each added to tests/date-local.test.mjs's scans with the guard's own gaps (helpers not in HELPER_CLOCK, a stored day in a plain name).

After: Days the server prints and stamps.

- `4.8/home-completed-week` — Home's 'completed this week' compares an updatedAt instant's text with a day string (it compares by UTC day) *(§4.8 line 5120)*
- `4.8/day-words-24h-spans` — 'yesterday' / 'N days ago' worked out from 24-hour spans, not calendar days *(§4.8 line 5119)*
- `4.2/new-date-day-compare` — Days compared through new Date(day) are not scanned (four sites) *(§4.2 line 2366)*
- `4.4/date-guard-gaps` — date-local guard gaps: helpers not named in HELPER_CLOCK; a stored day held in a plain name; String(new Date()) and template literals *(§4.4 line 3311 (Left by §0.338 (c), (g), (h)))*

### 81. Slack, markup and the rule engine

*slack/rules · L · medium* · **BUILT 23 Dec (§0.428; harness deferred; not pushed)**

Slack and the rule engine.

After: Days the server prints and stamps.

- `4.5/rule-assignee-name-path` — An automation's create-task assignee id that is no member falls to the name path; the typed-name path resolves via the 30 s cached roster and can hit a renamed member *(§4.5 line 3598 (Left by §0.307 (a) 'with it', (b)))*
- `4.5/merge-fields-stored-name` — Automation merge fields {{sales_rep}} and {{assigned_to}} print the name the record carries, not the owner's current name *(§4.5 line 3598 (Left by §0.307 (c)))*
- `4.5/jobs-settings-reads` — report-deliveries.mjs and score-leads-batch.mjs read the settings row directly; sendSlackToOrg reads it for every alert *(§4.5 line 3602 (Left by §0.303 (f)))*
- `4.5/slack-digest-no-caller` — The Slack digest template has no caller *(§4.5 line 3722)*
- `4.6/slack-failed-read-not-connected` — sendSlackToOrg answers a failed settings read as false — an automation run records 'Slack is not connected' *(§4.6 line 3768 (Left by §0.292 (d)))*
- `4.4/slack-run-words-nits` — Slack run-word nits: old failures read 'not connected'; typed text can split an old run into a skip line; slackRunWords says an unticked alert as not connected *(§4.4 line 3305 (Left by §0.344 (a)-(c)))*
- `4.4/rule-mail-as-org` — A rule's mail goes out as the app (MAIL_FROM, no reply address, app wording), not as the org *(§4.4 line 3306 (Left by §0.343 (a)))*
- `4.4/webform-name-linebreaks` — Line breaks typed in the web form's name fields reach a rule mail's default subject *(§4.4 line 3306 (Left by §0.343 (d)))*
- `4.4/old-run-resend-body` — A run row stored before §0.343 may hold a raw 'Resend API returned …' body *(§4.4 line 3306 (Left by §0.343 (l)))*
- `4.4/rule-run-statement-text` — A failed statement's full text (drizzle SQL plus bound values) is written to the rule run row *(§4.4 line 3306 (Left by §0.343 (v)))*
- `4.4/slack-test-org-path` — The saved Slack webhook's test says 'not configured' for every failure, and reads the settings twice *(§4.4 line 3313 (Left by §0.336 (a)))*
- `4.4/escape-context-guard` — Markup guard accepts escapeHtml in an href or inside script/style: add a URL context and webHref on template hrefs *(§4.4 line 3325 (Left by §0.334 (f)); line 3365 (Left by §0.329 (k)))*
- `4.4/slack-guard-gaps` — Slack and email guard gaps: branches never rendered; inline mails never rendered; screens' HTML not scanned; imported markup constants *(§4.4 line 3360 (Left by §0.329 (f)); line 3366 (Left by §0.329 (l)))*
- `4.4/slack-digest-dead` — slackTemplates.digest is called by nothing *(§4.4 line 3362 (Left by §0.329 (h)))*
- `4.4/slack-table-cuts` — slackTableText edges, and Slack cuts end mid-text with no '…' *(§4.4 line 3363 (Left by §0.329 (i)); line 3364 (Left by §0.329 (j)))*

### 82. Automations editor and PUT

*automations · L · medium* · **BUILT 23 Dec (§0.429; harness deferred; not pushed)**

Editor and PUT; the 'Owner is (member)' condition (DESIGN.md §6). confirm-automation-delete covers delete-no-confirm-settings' automation half.

After: Slack, markup and the rule engine.

- `4.6/automation-deactivated-assignee` — Automations assign a rule's task by id to a deactivated member while the editor shows the assignee gone *(§4.6 line 4141)*
- `4.6/automation-put-checks` — The automation rule PUT lacks the create's checks (actions: [] taken, null a 500, trigger unchecked) *(§4.6 line 4143)*
- `3.5/automations-typed-inputs` — Automations: Update field and Send email keep typed inputs *(§3.5 line 1653)*
- `3.5/automations-assign-technicians` — Automations: the Assign-to picker offers Technicians *(§3.5 line 1654)*
- `4.3/confirm-automation-delete` — Automation "Delete" removes the row then sends, with no confirm *(§4.3 line 2737)*
- `4.2/s0302e-automation-contains` — An automation's "contains" left on rename because a remaining stage shares the name is not said on the page *(§4.2 line 2515)*
- `4.4/automation-assignee-deactivated` — Automations Assign-to: a rule holding a deactivated member's id falls back to their name, so a namesake is shown as the assignee *(§4.4 line 3221 (Left by §0.320 (e)))*
- `4.4/automation-unknown-trigger` — automations.mjs accepts any triggerEvent: refuse one off TRIGGER_VALUES *(§4.4 line 3239 (Left by §0.327 (a)))*
- `4.4/admin-rule-actions-whole` — An Admin's rule save writes the whole actions list from the screen's copy, so two Admins at once means last wins *(§4.4 line 3303 (Left by §0.346 (c)))*
- `4.4/blank-to-save-word` — No word at Save that a blank-To lead rule will not mail web-form leads *(§4.4 line 3306 (Left by §0.343 (g)))*
- `4.4/trigger-label-first-conversion` — Trigger labels and the editor's footer don't say 'first conversion only' *(§4.4 line 3306 (Left by §0.343 (q)))*
- `new/automation-owner-condition` — Automations: an 'Owner is (member)' condition by app id, and {{sales_rep}} read off the owner by id *(new (critic 29; DESIGN.md §6))*

### 83. Inbound email, web form, lead intake and the one address rule

*inbound · L · medium* · **BUILT 23 Dec (§0.430; harness deferred; not pushed)**

Inbound email, the web form and the one address rule (each takes a stranger's address in); 'from outside' only the web form (§0.330 (e)).

After: Automations editor and PUT.

- `4.7/inbound-email-contact-live-first` — Inbound email picks the first contact of the address with no merge test and no order *(§4.7 line 4741)*
- `4.7/inbound-email-checklinks` — An inbound email's activity stores its contact's links unchecked (no checkLinks) *(§4.7 line 4455)*
- `2.4/webleads-thank-you-url-ui` — Web form card: a thank-you URL field (the key is honoured; no UI) *(§2.4 line 1336)*
- `4.2/inbound-email-no-deal` — An inbound email's activity has no deal, so it counts for no deal's engagement *(§4.2 line 2023)*
- `4.6/placeholder-email-rule` — Mail senders may mail a placeholder address (<id>@no-email.invalid or @placeholder.local) — read each sender, one isPlaceholderEmail rule *(§4.6 line 3748 (Left by §0.293 (c)))*
- `4.6/email-inbound-address-all-roles` — email-inbound.mjs GET answers the org's email-logging address to every role, a Technician's too *(§4.6 line 3753 (Left by §0.298 (b)))*
- `4.6/lead-intake-malformed-percent` — lead-intake.mjs tokenOf: a malformed % in the form's path throws outside the try (GET and POST) *(§4.6 line 3781 (Found by §0.288 (d)))*
- `4.4/webform-rate-limit` — The web form's rate limit is per token per instance, held in memory *(§4.4 line 3306 (Left by §0.343 (b)))*
- `4.4/lead-rule-dispatch-await` — The rule dispatch is not awaited on the lead paths *(§4.4 line 3306 (Left by §0.343 (c)))*
- `4.4/webform-org-identity` — The web form names its org by its own rule, not the org-identity rule *(§4.4 line 3306 (Left by §0.343 (f)))*
- `4.4/webform-erased-address` — An erased person's address typed into the web form is stored again *(§4.4 line 3306 (Left by §0.343 (i)))*
- `4.4/one-address-other-recipients` — Send the other mail recipients through oneAddress (quote billing contact and quoteRecipient, visit contact, export recipients, report deliveries, digests, approval notices; backups' notifyAddressOk) *(§4.4 line 3306 (Left by §0.343 (j)); line 3322 (Left by §0.334 (c), remaining part))*
- `4.4/non-ascii-address` — An address beyond ASCII is skipped as 'not one email address' *(§4.4 line 3306 (Left by §0.343 (k)))*
- `4.4/stored-email-phone-check` — Stored emails and phones can be any text: add one address check where each is stored *(§4.4 line 3323 (Left by §0.334 (d)))*
- `new/outside-web-form-only` — 'From outside' is the web form alone: a lead a member types or imports holding a stranger's words posts with a rule message parsed *(new (critic 37; OPEN_ITEMS Left by §0.330 (e) (:3352)))*

### 84. Webhooks screen, events and outbound edges

*webhooks · L · medium* · **BUILT 23 Dec (§0.431; harness deferred; not pushed)**

Webhooks; confirm-webhook-delete covers that half of delete-no-confirm-settings; the outbound edges (§0.345 (d)/(f)) and visitor fields (§0.330 (g)).

After: Inbound email, web form, lead intake and the one address rule.

From Jeff: Unfired events; subscription cap. Decided 15 Dec: ANSWERS-2.md Q79 A (unfired events); ANSWERS-2.md Q80 A (subscription cap).

- `3.5/webhooks-task-overdue-never-fires` — Webhooks vocabulary lists task.overdue and nothing fires it *(§3.5 line 1651)* Decided 15 Dec: ANSWERS-2.md Q79 A.
- `4.3/confirm-webhook-delete` — Webhook endpoint "Delete endpoint" sends the DELETE with no confirm *(§4.3 line 2737)*
- `4.3/menu-row-disabled-state` — Integrations' MenuRow has no disabled state (Webhooks' Pause/Resume and Delete look pressable while busy) *(§4.3 line 3151)*
- `4.3/webhooks-delete-dims-one` — Webhooks' Delete dims one row at a time (one deleting id) *(§4.3 line 3152)*
- `4.5/spiff-claimed-webhook` — The spiff.claimed webhook is offered and never sent *(§4.5 line 3734)* Decided 15 Dec: ANSWERS-2.md Q79 A.
- `4.4/webhook-sub-cap` — No cap on webhook subscriptions per org, and a duplicate address is accepted *(§4.4 line 3302 (Left by §0.347 (b)))* Decided 15 Dec: ANSWERS-2.md Q80 A.
- `4.4/webhook-unfired-events` — Two listed webhook events (task.overdue, spiff.claimed) are never fired *(§4.4 line 3302 (Left by §0.347 (c)))* Decided 15 Dec: ANSWERS-2.md Q79 A.
- `4.4/webhook-address-edit` — A webhook subscription's address cannot be edited on the screen (the PUT accepts one) *(§4.4 line 3302 (Left by §0.347 (e)))*
- `new/outbound-ip-literal-spelling` — checkDestination's IP-literal check runs on the URL parser's own spelling; an address Node would read differently is not known *(new (critic 37; OPEN_ITEMS Left by §0.345 (d) (:3304)))*
- `new/outbound-dns-timeout-pause` — A DNS timeout on our own side counts toward a webhook subscription's pause (c-ares ETIMEOUT) *(new (critic 37; OPEN_ITEMS Left by §0.345 (f) (:3304)))*
- `new/webhooks-visitor-fields` — Outbound webhooks (lead-intake dispatchWebhook, a rule's webhook) carry a visitor's fields as data - say so to the receiving side or mark them *(new (critic 37; OPEN_ITEMS Left by §0.330 (g) (:3354)))*

### 85. Sitting: integrations browser checks (Jeff)

*When: After Webhooks screen and Slack; before push 7.*

After the Webhooks and Slack batches: check the Webhooks status words, resume and refusal and the rule-webhook editor as Admin (and as a Manager if a test login exists), plus Partly done / Error endings. Optionally post one real Slack message. With Excel on Windows, open an exported CSV and a guarded cell.

- `4.4/webhooks-browser-check` — Browser checks owed: Webhooks screen status words, resume and refusal; rule-webhook editor words as Admin and as Manager; Partly done / Error / Slack endings *(§4.4 line 3302 (§0.347 (h)); line 3303 (§0.346 (d)); line 3305 (§0.344 (d)))*
- `4.4/excel-checks` — Excel checks never done: BOM and code-page files in Excel on Windows; a ';'-locale Excel opening the guarded cases *(§4.4 line 3312 (Left by §0.337 (d)); line 3334 (Left by §0.333 (a)))*
- `4.4/real-slack-post` — Slack rendering never tried in a real workspace (verbatim, escaped org name) *(§4.4 line 3313 (Left by §0.336 (b)); line 3353 (Left by §0.330 (f)))*

### 86. Settings Data: export and the Backup page

*settings data · L · medium* · **BUILT 23 Dec (§0.432, §0.433; harness deferred; not pushed)**

Export and Backup pages in Settings Data. delete-no-confirm-settings scoped to the export schedule (ExportDetail.jsx:772 calls handleDeleteSched with no confirm). export-schedule-edit-reenables struck (:155).

After: Webhooks screen, events and outbound edges.

- `4.6/exportruns-scope-tostring` — export-runs looks its scope up on a plain object, so a scope like 'toString' passes and 500s *(§4.6 line 4092)*
- `4.6/export-dsr-put-type` — export-dsr's PUT stores any request type *(§4.6 line 4110)*
- `4.6/export-schedule-blank-name-500` — An export schedule save naming name: '' (or blank scope/cadence) is a 500 *(§4.6 line 4111)*
- `4.3/backup-restore-nothing-no-reload` — A restore that wrote nothing does not reload the backup page on Close, so its own snapshot row is not listed *(§4.3 line 3097)*
- `4.3/backup-close-drops-schedule-edit` — Backup page Close reload discards an unsaved Backup schedule edit - no leave guard *(§4.3 line 3106)*
- `4.3/backup-file-picker-during-import` — Backup page file picker stays clickable while an import runs *(§4.3 line 3109)*
- `4.3/backup-413-wording` — Restore's words on a Netlify timeout or oversized (non-JSON 413) file are unverified - says it may have written and reloads *(§4.3 line 3110)*
- `4.3/backup-dead-data-error` — Refused restore's line keeps a dead `data.error ||` *(§4.3 line 3114)*
- `4.3/confirm-export-schedule-delete` — Export's schedule Delete deletes with no confirm *(§4.3 line 3146)*
- `4.3/export-mark-complete-whole-row` — Export's GDPR Mark complete sends the whole request and puts back the press's copy *(§4.3 line 3150)*
- `4.3/backups-download-no-org` — A Backups download with no org known saves and says nothing *(§4.3 line 3155)*
- `4.8/backups-500-cut` — Backups' 'Backups stored' and 'Total size' read a list the server cuts at 500 rows, and nothing says so *(§4.8 line 5089)*
- `4.4/delete-no-confirm-settings` — Deletes with no confirm: export schedule, automation rule, webhook endpoint *(§4.4 line 3307 (Left by §0.342 (c)))*
- `4.4/download-now-cap` — Export Download now hands its file through the function, so it fails past Netlify's ~6 MB *(§4.4 line 3307 (Left by §0.342 (d)))*
- `4.4/export-mail-nits` — Export nits: no footer on scheduled report mail; Run now notice starts a sentence lowercase; audit row rounds size apart from the screen (8 KB vs 7.6 KB) *(§4.4 line 3307 (Left by §0.342 (l), (n), (o)))*
- `4.4/export-claim-itest` — An integration mutant (mail_state is null in the claim) is held only by a unit pin: add an itest that calls the claim directly *(§4.4 line 3307 (Left by §0.342 (m)))*
- `4.4/backup-restore-filereader` — Backup page's Restore reads its JSON by FileReader (the note said part 4d would rebuild it) *(§4.4 line 3312 (Left by §0.337 (f)))*
- `new/held-export-schedule` — The one stored export schedule held by the cadence rule, which nothing writes *(new (critic 37; OPEN_ITEMS Left by §0.342 (i) (:3307)))*

### 87. Backup and export background jobs

*jobs · L · medium* · **BUILT 23 Dec 2026 (§0.434; harness deferred; not pushed)**

Backup/export jobs; the audit index moved to the index step.

After: Settings Data: export and the Backup page.

- `4.4/statement-timeout` — No statement timeout: a hung read can run past an org's share (DB_STEP_MS is an allowance) and hold a backup run until Netlify kills it *(§4.4 line 3300 (Left by §0.348 (d)); line 3308 (Left by §0.341 (f)))*
- `4.4/prod-runs-dev-orgs` — Prod's scheduled jobs cover dev-instance orgs on the shared database *(§4.4 line 3307 (Left by §0.342 (b)))*
- `4.4/backup-helpers-shared` — Move the backup job's own helpers onto the shared ones (recordAudit, orgNameBounded, timing constants) *(§4.4 line 3307 (Left by §0.342 (h)))*
- `4.4/backup-failure-mail-words` — A queued backup failure mail is found by parsing its audit row's words back (failureOfDetail) *(§4.4 line 3309 (Left by §0.340 (f)))*
- `4.4/retention-deferred-200` — An org less than a day past its retention whose pass is deferred reads 200 *(§4.4 line 3309 (Left by §0.340 (g)))*
- `4.4/failure-mail-link` — Backup failure mail opens the app's home, because no link kind opens Settings → Data *(§4.4 line 3309 (Left by §0.340 (l)))*

### 88. Restore: a deal's values, links and ids

*restore · L · medium* · **BUILT 23 Dec 2026 (§0.435; harness deferred; not pushed)**

backup.mjs restore of deal values and links.

After: Backup and export background jobs.

From Jeff: Owner/merged ids on restore. Decided 15 Dec: ANSWERS-2.md Q83 A.

- `4.7/restore-under-merged-parent` — A backup restore can land a live account under a merged-away parent; the rail names that parent as live *(§4.7 line 4796)*
- `4.7/restore-cleanup-unanswered-rows` — Backup restore: rows written whose answer was lost are never link-cleaned (re-run calls them already here) *(§4.7 line 4646)*
- `4.7/restore-text-profile` — Backup restore: a member profile given as JSON text is stored as a jsonb string and never cleaned *(§4.7 line 4657)*
- `4.7/restore-empty-id` — Backup restore: a row with id '' is counted restored but never cleaned *(§4.7 line 4676)*
- `4.6/restore-other-links` — A backup restore keeps the file's values for links its clean-up does not list *(§4.6 line 4075)*
- `4.6/restore-merged-into-id` — A restored merged-away account or contact lands with a dangling mergedIntoId *(§4.6 line 4134)* Decided 15 Dec: ANSWERS-2.md Q83 A.
- `4.6/restore-keeps-file-ids` — A backup restore keeps the ids in its file *(§4.6 line 4279)*
- `4.2/restore-team-notes-unchecked` — A backup restore puts a deal's team notes back unchecked (restoredHistories covers only the two histories) *(§4.2 line 1825)*
- `4.2/restore-activity-contactid` — After a backup restore clears an activity's first contact, its contactId mirror stays empty *(§4.2 line 2468)*
- `4.2/s0302c-restore-old-stage` — A backup restore and a delete's Undo bring an old stage name (restored deal in its own column; Undo refused) *(§4.2 line 2515)*
- `4.2/s0301a-category-any-text` — The deals endpoint and a restore store any text as a forecast category *(§4.2 line 2516)*
- `4.2/s0300b-restore-probability` — A backup restore lands a probability as filed, out of range too *(§4.2 line 2517)*
- `4.2/s0299d-restore-stages-unchecked` — A backup restore lands deals in unchecked stages (and, with no settings row, a stages list as filed) *(§4.2 line 2522)*
- `4.2/s0297f-restore-pipelines` — A backup restore lands deals and a pipelines list unchecked; the pipelines table it carries is read by nothing *(§4.2 line 2532)*
- `4.6/restore-double-encodes-dispatch` — The restore double-encodes the lists of a hand-made Dispatch file (backup.mjs JSONB_KEYS) *(§4.6 line 3924)*
- `4.4/restore-clears-clerk-ids` — A restore's clean-up clears a settings-list Clerk id that names a live member *(§4.4 line 3238 (Left by §0.326 (a)))*
- `4.4/restore-owner-merged` — Restore stores Tier-1 rows' ownerId and mergedIntoId as the file has them *(§4.4 line 3537)* Decided 15 Dec: ANSWERS-2.md Q83 A.

### 89. Restore: members, run limits and Dispatch coverage

*restore · L · medium* · **BUILT 23 Dec (§0.436; harness deferred; not pushed)**

Restore members and run limits; LinkedIn as filed (§0.334 (k)). backups-dispatch-partial stays: DISPATCH_TABLES (backupRestore.js:38-47) still carries no plans, plan visits or time off.

After: Restore: a deal's values, links and ids.

From Jeff: Member login/role; self-manager words; error classes. Decided 15 Dec: ANSWERS-2.md Q84 A (self-manager words); ANSWERS-2.md Q85 A (error classes).

- `4.7/restore-error-classes` — Backup restore: decide whether SQLSTATE classes 42 and 54 count as refused (54000, 42703 said 'Restore the file again', which never lands) *(§4.7 line 4663)* Decided 15 Dec: ANSWERS-2.md Q85 A.
- `4.7/restore-outage-time-limit` — Backup restore: during an outage the row fallback can outlast the function's time limit (how long unverified) *(§4.7 line 4668)*
- `4.7/restore-refused-cause-log` — Backup restore: a refused row's cause goes to console.warn only (Netlify log visibility unverified) *(§4.7 line 4672)*
- `4.6/restore-member-login-role` — A restore keeps a restored member's login link and role from the file *(§4.6 line 4123)*
- `4.6/restore-name-note-words` — The restore's naming note miscounts a kept-out row and says 'by their address' for the id fallback *(§4.6 line 4170)*
- `4.6/restore-renamed-member-records` — A restore renames only the member; restored records still carry the old name, now another member's *(§4.6 line 4179)*
- `4.3/restore-team-name-id-pair` — Backup restore does not pair a restored member's team name with its id *(§4.3 line 2619)*
- `4.6/restore-self-manager-words` — A restore's member named as their own manager is counted as 'links that named no record of this organization' — wrong words *(§4.6 line 3952)* Decided 15 Dec: ANSWERS-2.md Q84 A.
- `4.4/restore-sync-limit` — A restore by id runs inside the synchronous function: past about 15,000 rows it would pass the 60 s limit *(§4.4 line 3309 (Left by §0.340 (m)))*
- `4.4/backups-dispatch-partial` — Backups: plans, plan visits and time off are still not carried (the entry 'Backups carry no Dispatch' is partly stale) *(§4.4 line 3499)*
- `new/restore-linkedin-as-filed` — A backup restore keeps a LinkedIn address as filed, and the website is not refused *(new (critic 37; OPEN_ITEMS Left by §0.334 (k) (:3330)))*

### 90. Public API, API keys panel and API docs

*public API · L · medium* · **BUILT 23 Dec (§0.437; harness deferred; not pushed)**

API answers and the pages describing them.

After: Restore: members, run limits and Dispatch coverage.

From Jeff: SDK cards. Decided 15 Dec: ANSWERS-2.md Q86 A.

- `6/public-api-db-pagination` — Public API pagination in the database *(§6 line 5734)*
- `4.6/public-api-nan-limit` — The public API's limit/page let a non-number through; ?limit=abc answers every row *(§4.6 line 4313)*
- `4.2/public-api-contact-ids` — Public API gives contact_id, not contact_ids *(§4.2 line 2023)*
- `4.3/api-keys-snippets-wrong-endpoint` — API keys panel's snippets send an spt_live_ key to the opportunities endpoint, which only takes a sign-in *(§4.3 line 2568)*
- `4.3/api-docs-describe-unreachable-api` — API docs page and API keys panel describe an API no key can reach, with wrong limits, scopes, env and SDKs *(§4.3 line 2908)*
- `4.8/api-docs-puts-and-statuses` — API docs: four PUTs (opportunities, accounts, contacts, leads) still claim 'Upserts by id' (plus a callout), and the quote status list is wrong *(§4.8 line 5121)*
- `4.8/api-docs-webhooks` — API docs leave out webhook keys the server sends (supportedEvents, createdAt, updatedAt, secretMasked, rotateSecret / newSecret) *(§4.8 line 5122)*
- `4.2/s0301c-api-category-text` — The public API and event payloads carry the stored forecast category text *(§4.2 line 2516)*
- `4.2/s0300c-api-condition-probability` — Public API and automation conditions read the stored probability (none as null; 0 in a "less than") *(§4.2 line 2517)*
- `4.2/s0297e-api-pipeline-id` — Public API and webhooks hand out the stored pipeline id; API filters by it (a deal drawn in the default one not answered for its id) *(§4.2 line 2531)*
- `4.5/public-api-rep-text` — The public API's ?rep= matches the stored Sales Rep text, not the owner *(§4.5 line 3601 (Left by §0.304 (c)))*
- `4.4/api-docs-upserts` — API page says 'Upserts by id' for the accounts and contacts PUTs (not read whether true) *(§4.4 line 3306 (Left by §0.343 (w)))*
- `4.4/sdk-cards` — API keys page's SDK cards name packages not known to be the product's *(§4.4 line 3328 (Left by §0.334 (i)))* Decided 15 Dec: ANSWERS-2.md Q86 A.

### 91. Integration suites test the real role gate

*tests · L · medium* · **BUILT 23 Dec (§0.438; harness deferred; not pushed)**

Before the sweep and the matrix.

After: Public API, API keys panel and API docs.

- `6/itests-stand-in-gate` — Fifteen integration suites test a stand-in role gate (mocked auth.mjs) *(§6 line 5739)*

### 92. Security sweep: Dispatch, products, saved reports

*security · L · high* · **BUILT 23 Dec (§0.439; harness deferred; not pushed)**

Security sweep.

After: Integration suites test the real role gate.

- `4.6/sec-dispatch-products-sweep` — A role and ownership sweep of the dispatch-* endpoints and products / saved-reports *(§4.6 line 4299)*

### 93. Row matrix reaches every statement

*tests · L · medium* · **BUILT 23 Dec (§0.440; harness deferred; not pushed)**

Row matrix.

After: Security sweep: Dispatch, products, saved reports.

- `4.6/gate-matrix-unreached` — 221 statements in 51 files are reached by no gate-matrix request (inserts and raw executes held by neither half of row-matrix) *(§4.6 line 3761 (Left by §0.298 (j)))*

### 94. Scoped run and dev push 7, then prod ship 3 (Jeff)

*When: After Row matrix.*

Scoped run over the server hardening and integrations group, dev push, then the full harness and the ship.

- `new/scoped-run-dev-push-7` — Scoped run + dev push after the server hardening and integrations group *(new (critic 12))*
- `new/prod-ship-3` — Prod ship after push 7: full harness (exit 0) on the pushed tree, then master *(new (critic 12))*

### 95. Schema steps after prod ship 3 (Jeff)

*When: After 'Scoped run and dev push 7, then prod ship 3', before the Quotes batches.*

On Jeff's go per step, after prod ship 3 has deployed to both sites: a read-only duplicate count per index (ad-hoc DB script, naming its host), then each additive index applied to main by Jeff's hand; then the old document_links_unique_idx dropped (read pg_indexes first to confirm the org_id index exists). Each read back from pg_indexes after.

- `new/unique-indexes-main-apply` — Apply the additive unique indexes (one login one technician; jobs/invoices/documents; the pending lead request; the backup audit index) to the shared Neon main, each after a fresh duplicate count shows zero - only once prod ship 3 runs the code that answers each violation in words *(new (z_rev2_problems n=13; CLAUDE.md §0.318 precedent))* Decided 15 Dec: ANSWERS-2.md Q62 A (the users name unique index is applied here too, once a read-only count shows no pairs; Jeff runs the apply).
- `new/document-links-old-index-drop` — Drop document_links_unique_idx (documentId, recordType, recordId) once prod ship 3 runs the code naming the org_id index in its onConflictDoNothing *(new (z_rev2_problems n=14; documents.mjs:544, db/schema.ts:1392))*

### 96. Decisions: Dispatch and data protection (Jeff)

*When: Before the Dispatch group.*

Plan-discount billing, Queue-panel job editing, whether a Technician sees job money, an erased address in a customer list, and an erasure's Undo. Decided 15 Dec: a Technician and job money, ANSWERS-2.md Q37 A (money and private fields left out, a plan's price too). Decided 15 Dec: an erased address in a customer list, ANSWERS-2.md Q82 A (keep the customer, remove the address; needed before step 87); an erasure's Undo, ANSWERS-2.md Q81 A (an Admin may reopen, with a reason; needed before step 86). Decided 15 Dec: Queue-panel job editing, ANSWERS-2.md Q96 A (keep the one editor; nothing to build); plan-discount billing, ANSWERS-2.md Q98 B (build it, not the recommended wait; the build reading, a batch of its own at step 104's place, is Claude's, for Jeff to correct before the build).

- `2.4/call-queue-panel-job-edit` — Small call: editing a job in the Dispatch Queue panel *(§2.4 line 1326)* Decided 15 Dec: ANSWERS-2.md Q96 A (nothing to build).
- `4.6/technician-job-money` — A Technician is handed the money on their own jobs (invoice, costs, line prices, status-link token, PO, notice trail) *(§4.6 line 3779 (Found by §0.288 (b)))* Decided 15 Dec: ANSWERS-2.md Q37 A.
- `4.4/erased-customer-list` — A Dispatch customer whose address list names an erased address is left out of backups whole *(§4.4 line 3308 (Left by §0.341 (b)))* Decided 15 Dec: ANSWERS-2.md Q82 A.
- `4.4/erasure-undo` — An erasure marked Completed by mistake has no undo *(§4.4 line 3308 (Left by §0.341 (e)))* Decided 15 Dec: ANSWERS-2.md Q81 A.
- `4.4/plan-coverage-billing` — Nothing reads a plan's covered job types or discount *(§4.4 line 3530)* Decided 15 Dec: ANSWERS-2.md Q98 B (built at step 104's place).

### 97. Quotes server and Quotes tab

*quotes · L · medium* · **BUILT 23 Dec (§0.441; harness deferred; not pushed)**

quotes.mjs and QuotesTab in one pass. Of 4.8/churn-inline-components (notNow), it moves QuotesTab's BarCell to module scope and deletes the dead MiniBar.

After: Scoped run and dev push 7, then prod ship 3.

From Jeff: Catalog price. Decided 15 Dec: ANSWERS-2.md Q87 A.

- `3.2/quote-to-job-deep-link` — A deep link from the quote card to its job *(§3.2 line 1538)*
- `3.2/quote-activity-from-status` — The quote Activity list is derived from the current status, so earlier steps vanish *(§3.2 line 1572)*
- `3.2/quotes-default-tiers-source` — Quotes tab's own DEFAULT_APPROVAL_TIERS should be drawn from DEFAULT_QUOTE_APPROVAL_TIERS *(§3.2 line 1581)*
- `4.3/dead-quotes-view-bundles` — Quotes' "View bundles" button has no onClick *(§4.3 line 2721)*
- `4.8/quote-sendback-same-note` — A quote Send back on a withdrawn Draft that still carries an earlier send-back note in the same words reads as landed *(§4.8 line 5085)*
- `4.8/quote-line-editor-unmount` — The quote line editor unmounts when the Build view or sub-tab changes, losing typed work, a held one's too *(§4.8 line 5085)*
- `4.8/quote-new-version-copy` — A New version is built from the screen's copy of the highest version, so a stale tab copies older lines *(§4.8 line 5085)*
- `4.8/missedquote-already-status` — missedQuote's 'already' reads the status alone, so another member's same move in that moment is said as done *(§4.8 line 5085)*
- `4.8/quote-stale-said-twice` — A quote's stale refusal is said twice: in the tab's banner and in the editor *(§4.8 line 5085)*
- `4.8/quote-resend-thrown-unsent` — A quote email Resend whose answer could not be read puts the quote back to unsent, though the customer has it *(§4.8 line 5085)*
- `4.8/quotes-dead-delete-code` — Dead code: QuotesTab handleDelete ('Delete this product?') has no caller; useQuotes' Deactivate confirm is never reached *(§4.8 line 5085)*
- `4.8/quote-margin-deal-discount` — Est. margin and the average discount leave out the deal discount *(§4.8 line 5118)*
- `4.8/quote-error-org-switch` — quoteModalError follows the user to another org *(§4.8 line 5199)*
- `4.8/quote-edit-fallback-row` — A quote edit whose answer names no quote puts the sent body in the list (lines, totals and maker lost until a reload) *(§4.8 line 5438)*
- `4.2/quote-price-from-catalog` — Quotes: the server prices from the line's own list price; products.minPrice never enforced (rep can lower price at 0% discount, no approval) *(§4.2 line 2476)* Decided 15 Dec: ANSWERS-2.md Q87 A.
- `4.2/quote-two-lines-one-product` — Quotes: the server takes two lines of one product (editor refuses; compare/analytics assume one) *(§4.2 line 2483)*
- `4.4/quote-line-job-overflow` — A quote line's total can overflow the job's decimal(10,2); and a held quantity with more than two decimals is shown as stored *(§4.4 line 3318 (Left by §0.335 (e)); line 3330 (Left by §0.334 (l)))*
- `4.4/samepercent-json` — A held discount stored as a list or object is refused again: add a JSON hold in samePercent *(§4.4 line 3331 (Left by §0.334 (m)))*

### 98. Quote PDF, email, Price Book, quote templates and invoices

*quotes · L · medium* · **BUILT 23 Dec (§0.442; harness deferred; not pushed)**

PDF/email, Price Book, templates and the invoices screen (invoices.mjs reads the quote totals). The PDF date went to the Days batch.

After: Quotes server and Quotes tab.

From Jeff: Rep helper; stored-maker rule (Decisions: members and profiles); invoice default tax. Decided 15 Dec: ANSWERS-2.md Q88 A (stored-maker rule); ANSWERS-2.md Q89 A (rep helper); ANSWERS-2.md Q91 B (invoice default tax: no).

- `3.2/invoice-default-tax-no-quote` — An invoice whose job came from no quote is rated 0 unless the request names a rate *(§3.2 line 1542)* Decided 15 Dec: ANSWERS-2.md Q91 B (no tax unless a rate is named, as now; nothing to build — the build reading Claude's, for Jeff to correct before this step).
- `3.2/per-org-payment-terms` — Per-org default payment terms (today the quote's, else DEFAULT_PAYMENT_TERMS) *(§3.2 line 1544)*
- `3.2/invoices-grid-clips` — The Invoices table's fixed grid clips Total and Status at narrow widths *(§3.2 line 1574)*
- `3.2/quote-templates-line-items` — Quote templates: a line-items editor *(§3.2 line 1576)*
- `3.2/quote-templates-empty-state` — Quote templates: an empty state instead of the invented DEFAULT_QUOTE_TEMPLATES an Admin's Save persists *(§3.2 line 1577)*
- `4.2/customer-docs-rep-rule` — A customer's documents name the rep by no one rule (PDF, quote email, on-screen preview, print copy) *(§4.2 line 1820)* Decided 15 Dec: ANSWERS-2.md Q89 A (the preview and print copy match the PDF; the email keeps the sender).
- `4.3/company-profile-preview-identity` — Company profile's live preview names the org differently from its quotes ("Your Company", city line format) *(§4.3 line 2569)*
- `4.8/quote-pdf-printable` — The quote PDF draws the org's name, status, figures and footer without printable() *(§4.8 line 5110)*
- `4.8/quote-untaxed-mark` — The quote PDF and email don't mark an untaxed line *(§4.8 line 5115)*
- `4.8/quote-pdf-after-switch` — A quote PDF answered after another quote was opened still downloads *(§4.8 line 5116)* Decided 15 Dec: ANSWERS-2.md Q90 A.
- `4.8/quote-template-blocks-clip` — A quote template's starting blocks are cut off at 260 px and never scroll *(§4.8 line 5333)* Decided 15 Dec: ANSWERS-2.md Q92 A.
- `4.2/product-custom-off-no-price` — A product switched off custom with no list price keeps 0 (reads list-priced at $0) *(§4.2 line 2488)*
- `4.2/price-book-inactive-reload` — A product set inactive leaves the Price Book after a reload and cannot be set active again *(§4.2 line 2489)*
- `4.5/quote-template-mock-maker` — A quote template's Duplicate stamps createdBy/createdByName from a mock member (CURRENT_USER 'Bea Chen') *(§4.5 line 3707)* Decided 15 Dec: ANSWERS-2.md Q88 A (the maker's app id; quote templates are the first table).
- `4.6/billing-contact-unchecked` — A quote's billingContact is free text mailed as written — never checked against contacts nor through emailOrNull (a placeholder address is mailed) *(§4.6 line 3763 (Left by §0.314 (b)))*
- `4.4/product-delete-encode` — Product Delete sends its id unencoded and claims success when nothing matched *(§4.4 line 3327 (Left by §0.334 (h)))*

### 99. Held select values

*selects · L · low* · **BUILT 23 Dec (§0.443; harness deferred; not pushed)**

Held select values, with Accounts' Industry/Segment/Type (Filed by B6 (e)).

After: Quote PDF, email, Price Book, quote templates and invoices.

From Jeff: Words; inactive holders. Decided 15 Dec: ANSWERS-2.md Q93 A (inactive holders). The words: the family Jeff chose for §0.327, used everywhere (§0.443).

- `4.4/held-selects-display-only` — About 30 display-only selects still draw a held value as their first option or None: draw it as itself, disabled *(§4.4 line 3242 (Left by §0.327 (d)); origin line 3221 (Left by §0.320 (a)))*
- `4.4/held-selects-guard-widen` — Widen THE GUARD (held-options) to compare each select's value with its options *(§4.4 line 3221 (Left by §0.320 (a)))*
- `4.4/cselect-held-rule` — The house custom select CSelect draws a held value as its placeholder: add the held option as a disabled row *(§4.4 line 3243 (Left by §0.327 (e)))*
- `4.4/held-words` — Pick one family of words for held options and move the older ones over (including the stale 'Deleted template' read) *(§4.4 line 3244 (Left by §0.327 (f)); also line 3221 (Left by §0.320 (b)), line 3227 (Left by §0.321 (f)))*
- `4.4/inactive-held-choice` — An inactive service plan or technician a customer holds is drawn '(inactive)' as a live choice: grey it out, or keep it *(§4.4 line 3221 (Left by §0.320 (c)))* Decided 15 Dec: ANSWERS-2.md Q93 A (grey it out).
- `4.4/time-off-grid-bare-id` — Work Schedules grid names a removed time-off type by its bare id *(§4.4 line 3229 (Left by §0.322 (b)))*
- `new/held-industry-segment-type` — Accounts' Industry, Segment and Type filter selects draw a held value as 'All' instead of as itself, disabled (§0.320 held-option rule) *(new (critics 9 and 25; 'Filed by B6' (e)))*

### 100. Dispatch board bugs

*dispatch · M · medium* · **BUILT 23 Dec (§0.444; harness deferred; not pushed)**

Dispatch board bugs.

After: Held select values.

- `3.5/dispatch-board-needs-crew-drop` — Dispatch board: a crewed job dropped on Needs-a-crew is refused, not unassigned *(§3.5 line 1643)*
- `3.5/dispatch-board-hours-this-week` — Dispatch board: hoursThisWeek is a load-time figure *(§3.5 line 1644)*
- `3.5/dispatch-board-jobsraw-stale` — Dispatch board: onScheduled and onHeld leave jobsRaw stale *(§3.5 line 1645)*
- `4.2/0.312-d-dispatch-week-drop` — Dispatch week board: technician-name column, day header and space under last row refuse a drop *(§4.2 line 1819 (d))*

### 101. New Job in one transaction and dispatch customers

*dispatch · L · medium* · **BUILT 23 Dec (§0.444, with step 100; harness deferred; not pushed)**

New Job create path and the customer rule.

After: Dispatch board bugs.

From Jeff: Twice-created; merged customer name. Decided 15 Dec: ANSWERS-2.md Q94 A (twice-created); ANSWERS-2.md Q95 A (merged customer name).

- `3.5/dispatch-job-create-transaction` — A dispatch job create in one transaction (one server endpoint for customer, location, job) *(§3.5 line 1638)*
- `4.8/newjob-ids-by-sent` — New Job's ids are keyed by what it sends: a press corrected after a lost answer makes a second job or customer *(§4.8 line 5085)*
- `4.8/newjob-first-address-default` — The first address New Job makes for an existing customer is marked default, even beside one another member set since *(§4.8 line 5085)*
- `4.8/newjob-twice-created` — A New Job sent twice at once writes 'Job created' twice, and the second press's number overwrites the first's *(§4.8 line 5085)* Decided 15 Dec: ANSWERS-2.md Q94 A (fixed in this batch).
- `4.4/merged-customer-name` — Dispatch customer keeps the name of an account merged away; decide what a merge does when a survivor ends with two customers *(§4.4 line 3166)* Decided 15 Dec: ANSWERS-2.md Q95 A (the customer keeps its name; the merge's words name it).
- `4.4/itest-unused-seed` — dispatch-customer.itest still seeds D_RES and its quote, unused *(§4.4 line 3392 (Left by §0.318 (c)))*
- `4.4/placeholder-customer-server` — Resolve a won deal placeholder's customer on the server (screen and server disagree on twins and on deal-text vs account-name) *(§4.4 line 3393 and line 3441)*
- `4.4/newjob-retry-location` — A New Job retry with a changed address leaves the first location on the customer *(§4.4 line 3407)*
- `4.4/job-edit-pair-races` — Left by §0.319 races: two job edits (customer vs deal) at once; a hold appearing between ask and POST *(§4.4 line 3440)*
- `4.4/broken-merge-chain-words` — quote -> job says 'linked to no account' for a deal whose merge chain leads nowhere *(§4.4 line 3456)*

### 102. Office job writes and the Jobs editor

*dispatch · L · medium* · **BUILT 23 Dec 2026 (§0.445; harness deferred; not pushed)**

Office job writes and the editor sending them.

After: New Job in one transaction and dispatch customers.

- `4.6/job-delete-status-history` — A job delete leaves its status history *(§4.6 line 4280)*
- `4.8/dispatch-oldlist-dup-ids` — Two old-list entries with one id, the first already in the tables, say nothing was missing *(§4.8 line 5085)*
- `4.8/dispatch-create-audit-gap` — A Dispatch create cut off between its insert and its audit leaves no audit row *(§4.8 line 5085)*
- `4.8/dispatch-whole-draft-writes` — A customer edit sends its whole draft and the Jobs editor sends its address on every Save, so a stale form writes another member's edit back *(§4.8 line 5085)* — the customer edit **done in §0.392**; the Jobs editor's address left
- `4.8/job-create-invoice-fields` — A job create takes invoiceAmount, invoiceStatus and invoicePaidAt from the request body *(§4.8 line 5085)*
- `4.8/customer-overstored` — The customer form's overStored judges field by field, so another member's half of an address can show beside the member's own *(§4.8 line 5085)*
- `4.8/jobs-editor-typed-time` — Jobs editor, refused over another time: doesn't say a time typed while its Save was out was dropped, and says 'choose yours again' when the typed time is already the stored one *(§4.8 line 5085)*
- `4.8/mass-schedule-status-source` — Mass-schedule reads status from the board but time and crew from its plan, so a job whose status moved while the plan was open is set to scheduled *(§4.8 line 5085)*
- `4.8/assigned-equipment-not-named` — The units a job reserves (assignedEquipmentIds) are not part of what a save names *(§4.8 line 5085)*
- `4.8/unproven-press-base` — A Dispatch press whose answer proved nothing leaves its base unchanged, so the member's own change is later called another member's *(§4.8 line 5085)*
- `4.8/changed-since-opened-words` — A moved status says 'it changed since you opened it' on the board, week drag, Mass-schedule and time off, none of which opened anything *(§4.8 line 5085)*
- `4.8/hold-nothing-says-done` — A hold or time off with nothing to change sends nothing and says done, though the server may have moved the job since *(§4.8 line 5085)*
- `4.8/editor-save-reselects` — A landed Jobs editor Save calls setSelectedId, taking a member who picked another job meanwhile back to the saved one *(§4.8 line 5085)*
- `4.8/held-link-exemption-read` — checkLinks' held-link exemption still decides on the PUT's read: a crew member removed and deleted between the read and the write is written on *(§4.8 line 5085)*
- `4.8/delete-after-office-write` — A job DELETE landing after the office's write leaves its history row (no foreign key), sends its notice and answers the job gone *(§4.8 line 5085)*
- `4.8/dispatch-override-audit` — Dispatch's override audit names only the shortlist's blockers; a held-crew technician off the shortlist may not be asked or recorded *(§4.8 line 5091)*
- `4.6/dispatch-jobs-resource-methods` — dispatch-jobs.mjs ?resource=history answers any method; a PUT to ?resource=lineitems falls through to the job PUT *(§4.6 line 3782 (Found by §0.288 (e)))*
- `4.4/dispatch-jsonb-strings` — Dispatch jsonb lists (job co-techs, reserved units, customer lists) are written as JSON text *(§4.4 line 3496 and line 3533)*

### 103. Dispatch forms, guards and the Technician view

*dispatch · L · medium* · **BUILT 23 Dec 2026 (§0.445, with step 102; harness deferred; not pushed)**

Dispatch forms and the Technician view; the four DispatchTab native time inputs (critic 7).

After: Office job writes and the Jobs editor.

From Jeff: Time-off lock. Decided 15 Dec: ANSWERS-2.md Q97 A.

- `4.8/dispatch-forms-typed-dropped` — Text typed into a vehicle, unit, plan or customer form while its Save is out is dropped when the save lands *(§4.8 line 5085)*
- `4.8/dispatch-panels-left-unsaid` — Dispatch panels left while a press is out say nothing of its answer *(§4.8 line 5085)*
- `4.8/dispatch-not-created-words` — A refusal after a press that may have landed still says 'was not created' *(§4.8 line 5085)*
- `4.8/tech-card-new-on-refusal` — A technician's job card that moves to another list on a refusal is a new card there, so its words are lost *(§4.8 line 5085)*
- `4.8/tech-jobs-read-once` — The technician's jobs are read once, so a dispatcher's change reaches the card only through a refusal or a reload *(§4.8 line 5085)*
- `4.8/native-time-inputs` — Five native time inputs to become the house TimeDropdown (AppHeader digest time; DispatchTab time-off Start/End and shift pattern's two) *(§4.8 line 5274)*
- `4.4/tech-mode-lists` — Technician mode loads four lists TechnicianView never shows *(§4.4 line 3460)*
- `4.4/dispatch-load-errors` — Dispatch load errors show only the status code, not the server's message *(§4.4 line 3482)*
- `4.4/dispatch-unsaved-guards` — No unsaved-changes guard on Dispatch Technicians (sub-tab buttons) or on Jobs; a save's answer is lost on leaving mid-save *(§4.4 line 3553)*
- `4.4/working-hours-stale-draft` — A working-hours save from the week view leaves an open Technicians draft stale, so its next save sends the old week *(§4.4 line 3553)*
- `4.4/time-off-delete-confirm` — Work Schedules' time-off Delete has no confirm *(§4.4 line 3565)*
- `4.4/technician-section-component` — TechnicianView defines Section inside itself, so every card remounts (typed notes lost) *(§4.4 line 3571)*
- `4.4/jobs-during-block` — jobsDuringBlock may include completed or placeholder jobs in time off's unassign list: read it *(§4.4 line 3583)*
- `4.4/time-off-save-lock` — Time off has no one-save-at-a-time lock *(§4.4 line 3584)* Decided 15 Dec: ANSWERS-2.md Q97 A.
- `4.4/recordvisit-200` — recordVisit treats a 200 with no visit as a refusal ('(HTTP 200)') *(§4.4 line 3585)*

### 104. Dispatch service plans, technicians and licence levels

*dispatch · L · low* · **BUILT 24 Dec 2026 (§0.446; harness deferred; not pushed), but plan billing (Q98 B), a batch of its own**

Plans and technicians; the two 4b-4 waits moved to 4b-4. Decided 15 Dec: ANSWERS-2.md Q98 B (plan billing, `4.4/plan-coverage-billing`, is built at this step's place as a batch of its own; the build reading Claude's, for Jeff to correct before the build).

After: Dispatch forms, guards and the Technician view; 4b-4 Settings lists: links and delete guards.

From Jeff: Plan template column; dangling deletes. Decided 15 Dec: ANSWERS-2.md Q99 A (dangling deletes).

- `4.4/licence-drop-race` — A technician or job given a licence level between a licence save's read and its write keeps a dropped or renamed level *(§4.4 line 3233 (Left by §0.324 (b)) and line 3236 (Left by §0.325 (a)))*
- `4.4/closed-job-level-rename` — After a rename onto a dropped level's name, a closed job reads as the other level *(§4.4 line 3234 (Left by §0.324 (c)))*
- `4.4/equipmentids-note` — DispatchTab's job-template note calls equipmentIds FK ids; they are kinds *(§4.4 line 3462)*
- (done in §0.444) `4.4/crewbuilder-unused` — CrewBuilderView's unscheduledJobs / scheduledJobs are computed and never read *(§4.4 line 3484)*
- `4.4/dispatch-delete-dangling` — Deletes leave Dispatch links dangling (technician, vehicle, unit, plan, job) *(§4.4 line 3486)* Decided 15 Dec: ANSWERS-2.md Q99 A.
- `4.4/renewal-no-plan` — A customer's plan that names no plan still counts as covered for renewals *(§4.4 line 3510)*
- `4.4/plan-template-varchar` — A plan's visit template id is varchar(50): a longer list id is a 500 *(§4.4 line 3520)*
- `4.4/plans-delete-counts` — The plans DELETE counts only customers (jobs and plan visits hold a plan too) *(§4.4 line 3527)* Decided 15 Dec: ANSWERS-2.md Q99 A.
- `4.4/crew-vehicle-id` — Crew builder prints a technician's vehicle id, not its name *(§4.4 line 3537)*
- `4.4/tech-vehicle-pairing` — The technician↔vehicle pairing is kept twice with nothing keeping the two in step *(§4.4 line 3537)*

### 105. Dispatch settings panels

*dispatch settings · L · low* · **BUILT 24 Dec 2026 (§0.446, with step 104; harness deferred; not pushed)**

Dispatch settings panels (after 4b-4).

After: Dispatch service plans, technicians and licence levels.

From Jeff: Preset buttons.

- `3.5/dispatch-jobtypes-trades-panels` — dispatchJobTypes and dispatchTrades settings panels (jobType and trade hard-coded, nothing branches on them) *(§3.5 line 1636)*
- `4.3/import-preset-buttons-dead` — "Import preset" buttons on Crews and Skills & certifications do nothing *(§4.3 line 2715)* Decided 15 Dec: ANSWERS-2.md Q42 A (remove them; this answers the step's 'From Jeff: Preset buttons').
- `4.3/dead-skills-license-rename` — Dispatch skills' license "Rename" only closes its menu *(§4.3 line 2721)*
- `4.3/property-types-usecallback` — Property types wraps its save in a useCallback that never holds *(§4.3 line 2762)*
- `4.3/job-templates-save-unread-equipment` — Job templates' Save offered while the equipment list is unread *(§4.3 line 3153)*
- `4.4/required-vehicle-fleet-unread` — Job template's Required vehicle says 'Not in fleet' and '0 in fleet' while the fleet read is still out *(§4.4 line 3221 (Left by §0.320 (d)))*
- `4.4/skills-columns-dash` — Skills panel's Techs and 'Jobs requiring' columns always show a dash *(§4.4 line 3235 (Left by §0.324 (d)))*
- `4.4/tech-import-overcount` — A Technician's filtered vehicle read over-counts the import card *(§4.4 line 3580)*
- `4.4/techs-unread-shows-none` — A failed technicians read shows assigned technicians as '—' / Unassigned *(§4.4 line 3581)*
- `4.4/vehicles-delete-confirm` — Vehicles & equipment Delete has no confirm *(§4.4 line 3582)*
- `4.4/property-types-titles` — Property types: the last type's × title, and an orphan type added back shown as removable while in use *(§4.4 line 3586)*
- `4.4/crews-add-member-disabled` — Crews' '+ Add member' stays pressable while the technicians are unread *(§4.4 line 3587)*
- `4.4/plans-refresh-stale` — Service plans keeps its last list beside a failed Refresh *(§4.4 line 3588)*

### 106. Importers

*importers · L · low* · **BUILT 24 Dec 2026 (§0.447; harness deferred; not pushed)**

Importers; the server's duplicate-name check (§0.294 (i)). A rep's import row whose name only another rep's account has (`4.8/twins-import`, listed at step 42): decided 15 Dec, ANSWERS-2.md Q23 A (refused in words). A new company the contact import makes (`4.2/contact-import-company-owner`, listed at step 42): decided 15 Dec, ANSWERS-2.md Q100 A (owned by the importer, by member id). That item built 18 Dec in §0.369 (step 31), ahead of this step, with `4.2/account-import-owner-report` below; the rest of this step stays open.

After: Dispatch settings panels.

- `4.7/lead-import-restyle` — Restyle LeadImportModal onto CsvImportModal's chrome, retiring its old first-match column matcher *(§4.7 line 5050)*
- `4.7/importer-e2e-test` — An end-to-end importer test: a fixture CSV through all six modules *(§4.7 line 5052)*
- `4.8/lead-import-resize-handles` — The lead import window's resize handles lie outside it, so its corner resize is likely dead *(§4.8 line 5353)*
- `4.8/csv-handle-over-scrollbar` — The CSV import window's lower-right resize handle covers the foot of the body's scrollbar *(§4.8 line 5371)*
- `4.2/account-import-owner-report` — Account import's new rows drop the owner report (ambiguous/unmatched owners) — sendLevels builds its answer without them *(§4.2 line 2244)* — **done in §0.369** (step 31: no bulk create answers owner names any more — a name that is not one active, joined member's refuses the whole file, its rows named; only the contact and account Overwrites, their bulk PUTs, still answer them)
- `new/import-dup-name-server` — No server duplicate-name check on an account or contact import (two members importing at once) *(new (critic 37; OPEN_ITEMS Left by §0.294 (i)))* Decided 15 Dec: ANSWERS-2.md Q22 A.

### 107. Scoped run and dev push 8 (Jeff)

*When: After Importers.*

Scoped run over the quotes and Dispatch group; Karen check of Quotes; a Dispatcher and Technician check of Dispatch.

- `new/scoped-run-dev-push-8` — Scoped run + dev push after the quotes and Dispatch group *(new (critic 12))*

### 108. Unused bindings, dead code and housekeeping

*housekeeping · L · low* · **BUILT 24 Dec 2026 (§0.448, with step 109; harness deferred; not pushed)**

dead-code-328 narrowed: QuotaRepCard goes in the Sales Manager batch and the Viewing bar and SliceDropdown stay (VS4, Q5 A — the Viewing bar's file, ViewingBar.jsx, deleted in §0.368, its rebuild still filed); dead-code-account-rollup narrowed to Reports c.opportunityId (:6193) and the unread visible* lists (getAccountRollup is gone). From Jeff, below (handleEditUser): decided 15 Dec, ANSWERS-2.md Q42 A (remove it).

After: Scoped run and dev push 8.

From Jeff: handleEditUser.

- `6/getWinProbability-dead` — Remove App.jsx's uncalled `getWinProbability` *(§6 line 5472)*
- `6/dead-code-account-rollup` — Dead code: getAccountRollup's allContacts, AccountsTab/useAccounts leftovers, Reports c.opportunityId, unread visible* lists *(§6 line 5505)*
- `6/0.207-i17b-message` — merge-undo.itest.mjs I17(b) count message says one kept contact where two are *(§6 line 5549)*
- `6/0.207-stale-4.7-citations` — Five comments and one test title cite OPEN_ITEMS §4.7 for what it no longer holds *(§6 line 5549)*
- `6/handleEditUser-no-caller` — useUserHandlers `handleEditUser` has no caller — remove or give it a screen *(§6 line 5577)* Decided 15 Dec: ANSWERS-2.md Q42 A.
- `6/migrate-blue-era-summary` — scripts/migrate-blue-era.mjs summary still counts the two files §0.198 deleted *(§6 line 5677)*
- `6/unused-binding-pass` — Class-wide unused-binding pass with a committed parse guard (§0.198 leftovers) *(§6 line 5699)* Decided 15 Dec: ANSWERS-2.md Q114 A (App's Log-from-calendar, on this item's list in OPEN_ITEMS, stays: it is wired in step 118).
- `6/stray-fixture` — Delete stray tracked fixture `tests/fixtures/scanners/dupes-jsx-attribute - Copy.jsx` *(§6 line 5717)*
- `6/canEdit-unread` — App.jsx `canEdit` declared and never read *(§6 line 5749)*
- `6/app-stray-blank-lines` — App.jsx stray blank lines left by §0.187 *(§6 line 5767)*
- `6/qa-seed-quote-maker` — QA seed writes a quote's maker as the deal's rep *(§6 line 5801)*
- `4.3/qa-seed-full-row-guard` — The QA seed's full-row guard would refuse a new org *(§4.3 line 3025)*
- `4.4/dev-scripts-csv` — Two dev scripts keep their own CSV code *(§4.4 line 3340 (Left by §0.332 (e)))*
- `4.4/dead-code-328` — Dead code: getKpiColor, QuotaRepCard, the Viewing bar and SliceDropdown, App's totalRevenue/avgRevenue *(§4.4 line 3375 (Left by §0.328 (h)))*

### 109. Harness scripts and test guards

*tooling · L · low* · **BUILT 24 Dec 2026 (§0.448, with step 108; harness deferred; not pushed)**

The rest of the harness scripts (stale setError mutants, the full harness's AMBIGUOUS print - narrowed, the stale check already refuses NOT UNIQUE) and the test guards.

After: Unused bindings, dead code and housekeeping.

From Jeff: Self-pin floor; the setError re-point. Decided 15 Dec: ANSWERS-2.md Q118 A (both: raise the floor to its count, re-point the two mutants).

- `6/count-floors-room` — Raise five count floors that still have room, and judge the rest *(§6 line 5470)*
- `6/order-pin-scan-limits` — Order-pin scan matches presence checks by spelling, not binding *(§6 line 5471)*
- `6/late-answers-request-out` — late-answers' putSettings org-switch cases answer without checking the request went out *(§6 line 5474)*
- `6/late-answer-guard-branch` — Late-answer guard counts an org check on another branch *(§6 line 5485)*
- `6/stale-check-weakened-entries` — Stale check could list the entries each weakened/edited test grades *(§6 line 5493)*
- `6/mutate-scope-isFile-dup` — mutate-scope.mjs `isFile` duplicates _likely.mjs `repoIsFile` *(§6 line 5494)*
- `6/bare-pin-repeated-line` — A bare pin passes when a later edit repeats its line — scan for pinned literals occurring more than once *(§6 line 5570)*
- `6/harness-anchor-ambiguous-full` — Full harness mutates an anchor's first match unwarned — print AMBIGUOUS and make every entry unique *(§6 line 5580)*
- `6/self-pin-floor` — Self-pin scan floor lagged the pin count (was 17 with 20 pins) *(§6 line 5659)* Decided 15 Dec: ANSWERS-2.md Q118 A (raise it to its count; read 15 Dec, the floor is 33 with 55 pins).
- `6/indexOf-order-pins` — Ordering pins of indexOf vs indexOf pass when the first text is gone *(§6 line 5665)*
- `6/approval-routing-gauge-slice` — approval-routing.test.mjs reads 'the gauge' to QuotesTab's end *(§6 line 5672)*
- `6/role-list-scan-frozen` — Second-role-list scan misses `Object.freeze([...])`; APPROVER_ROLES sits outside roles.js *(§6 line 5768)*
- `6/harness-label-counts` — Harness labels and test messages name older counts *(§6 line 5800)*
- `4.3/harness-stale-seterror-mutants` — Two older harness entries (Slack Save and request, §0.98, §0.170) mutate to a setError B-3c removed *(§4.3 line 2824)* Decided 15 Dec: ANSWERS-2.md Q118 A (re-point them, each proved caught).
- `4.8/late-scan-local-helpers` — The late-answer scan doesn't follow shared-state sets through local helpers (DocumentUploadRail submit's close(), useCoachingNotes reload(), useDocuments report()) *(§4.8 line 5085)*
- `4.8/documents-writers-outside-scan` — useDocuments' createDocument and addDocumentVersion are outside the late-answer scan's writer set *(§4.8 line 5085)*
- `4.8/part5-test-stubs` — Part 5's tests stub dbWrite's answer without 'unknown' (the Sales Manager's saveExtra reads writeSettings') *(§4.8 line 5086)*
- `new/csv-guard-scan-limits` — THE GUARD tests/csv-cells.test.mjs's scan limits (Left by §0.332 (h)) *(new (critic 37; OPEN_ITEMS Left by §0.332 (h)))*

### 110. E2E happy path (Playwright)

*tests · L · medium*

E2E.

After: Harness scripts and test guards.

From Jeff: Clerk CI user.

- `3.5/e2e-playwright` — E2E tests (Playwright): a thin happy path *(§3.5 line 1620)*

### 111. Error tracking and alerts

*ops · L · medium* · **BUILT, both parts; the second 24 Dec 2026 (§0.449, the function log, Q106 A; §0.450, the error tracker, off until Jeff's key, Q101 A, and the page's version, Q104 A; harness deferred; not pushed)**

Error tracking.

From Jeff: Vendor/plan. Decided 15 Dec: ANSWERS-2.md Q101 A (Sentry, free tier to start).

- `2.3/error-tracking-alerts` — Before customers: add error tracking and alerts *(§2.3 line 1194)* Decided 15 Dec: ANSWERS-2.md Q101 A. **BUILT in §0.450, off until Jeff adds the key (OPEN_ITEMS §2.3).**

### 112. Scoped run and dev push 9 (Jeff)

*When: After E2E.*

Scoped run over the tooling and housekeeping group.

- `new/scoped-run-dev-push-9` — Scoped run + dev push after the tooling and housekeeping group *(new (critic 12))*

### 113. Prod ship 4 (Jeff)

*When: After push 9; before the optional features.*

Full harness on the pushed tree, exit 0; ship master.

- `new/prod-ship-4` — Prod ship after push 9: full harness (exit 0), then master *(new (critic 12))*

### 114. Decisions: before selling (Jeff)

*When: Before the first paying customer.*

A planning sitting: Clerk B2B add-on vs 20 members; dev on its own Neon branch, decided with the Clerk Production move and whether UKG's data is kept; scalability targets; how an org is closed and purged; deploy-version reload; CORS allow list; server error bodies in logs; the users name unique index (you said 'record now, decide later'); webhook secrets stored in plain text vs encrypted. Decided 15 Dec: ANSWERS-2.md Q61 A (dev on its own Neon branch, before the first paying customer); ANSWERS-2.md Q62 A (the users name unique index: added with the other unique indexes, steps 75 and 95); webhook secrets, ANSWERS-2.md Q71 A (encrypted). Decided 15 Dec: ANSWERS-2.md Q102 A (Clerk's add-on: bought when a customer needs more than 20 members); ANSWERS-2.md Q103 B (scalability targets: 100 orgs, 50 users and 100,000 records each); ANSWERS-2.md Q104 A (a tab opened before a deploy: refused, with a reload offered); ANSWERS-2.md Q105 A (the CORS allow list stays parked); ANSWERS-2.md Q106 A (failure logs: the code and the request id only); ANSWERS-2.md Q107 A (an org is closed and purged by the app, at 90 days); ANSWERS-2.md Q108 A (who closes an org: only Jeff, on the customer's written request); ANSWERS-2.md Q109 B (the audit log is kept while the account is active and deleted with the rest at cancellation; the policy's wording waits on Jeff's legal review); ANSWERS-2.md Q110 B (design some of the six parked design questions now, listed under 'Not now'); still from Jeff: which ones.

- `2.3/clerk-seats-pricing` — Pricing decision: Clerk B2B add-on vs. the 20-member limit, and the Seat usage card's '50 seats' *(§2.3 line 1128)* Decided 15 Dec: ANSWERS-2.md Q102 A (20 members per org at first, the add-on when a signed customer needs more; the '50 seats' is out of date, removed in §0.168).
- `2.3/clerk-production-migration` — Clerk Production instance migration, with an org_id sweep planned before cutover *(§2.3 line 1131)*
- `2.3/scalability-check` — Scalability check: set targets, a read-only scalability map, then volume/load tests on a staging copy *(§2.3 line 1163)* Decided 15 Dec: ANSWERS-2.md Q103 B (the targets: 100 orgs, 50 users and 100,000 records each, 250 online at once; the build reading Claude's, for Jeff to correct before the build). **The map is DONE, 24 Dec: docs/design/scale/SCALE-MAP.md**, 12 batches, five questions for Jeff; the batches and the tests have no step of their own in this plan yet.
- `2.3/separate-dev-prod-db` — Separate the dev and prod databases (dev on its own Neon branch) *(§2.3 line 1186)* Decided 15 Dec: ANSWERS-2.md Q61 A.
- `5/deploy-version-reload` — A tab loaded before a deploy keeps old screens that save to new functions; send bundle version, refuse/offer reload *(§5 line 5444)* Decided 15 Dec: ANSWERS-2.md Q104 A (refuse an old version, offer the reload). **BUILT in §0.450**, with step 111.
- `6/cors-allow-list` — CORS allow-list (parked) *(§6 line 5736)* Decided 15 Dec: ANSWERS-2.md Q105 A (it stays parked).
- `2.4/schema-users-name-unique-idx` — Schema: unique index on users (org + normalized name) to close §0.196's race *(§2.4 line 1273)* Decided 15 Dec: ANSWERS-2.md Q62 A (built with step 75's indexes, applied to main in step 95).
- `4.4/webhook-secret-plaintext` — Webhook signing secret is stored in plain text *(§4.4 line 3302 (Left by §0.347 (d)))* Decided 15 Dec: ANSWERS-2.md Q71 A (encrypt them: a new column, every row written back encrypted, the plain column retired; a batch with a set deploy order and a database step of Jeff's, which has no step of its own in this plan yet).
- `4.4/server-error-body-logs` — serverErrorBody logs drizzle's whole message (bound values) at 62 call sites in 58 functions *(§4.4 line 3302 (Left by §0.347 (g)))* Decided 15 Dec: ANSWERS-2.md Q106 A (the code and the request id only). **BUILT in §0.449**, with step 111.
- `4.4/close-org` — Closing an org is not built: no cancellation record, no purge of live rows, files or audit log, and schedules and backups keep running *(§4.4 line 3307 (Left by §0.342 (a)); line 3308 (Left by §0.341 (a)))* Decided 15 Dec: ANSWERS-2.md Q107 A (built in the app: a cancelled mark, everything stopped at once, the data deleted at 90 days; a large batch with no step of its own in this plan yet); ANSWERS-2.md Q108 A (only Jeff marks one cancelled, on the customer's written request); ANSWERS-2.md Q109 B (the audit log is the customer's data: no age limit, deleted with the rest; the build reading Claude's, for Jeff to correct before the build; the policy's new wording waits on Jeff's legal review).

### 115. Feature: report schedules, prompt gaps and a Pipeline dimension

*features · L · low*

Optional features last (the features question: after the security batches; critics 11/15). Takes 4.4/reports-pipeline-dim (a new reportQuery dimension and filter over pipelineReader), an optional feature like the rest. Decided 15 Dec: ANSWERS-2.md Q111 A (all of them, after prod ship 4, in this plan's order; this answers each 'From Jeff: Features question' in steps 115-117 and 120-125).

After: Prod ship 4.

From Jeff: Features question.

- `3.5/reports-prompt-interpreter-gaps` — Reports: the prompt interpreter's gaps (no top N, no team/territory filter, no compare-to, quarter grouping reads as months) *(§3.5 line 1656)* Decided 15 Dec: ANSWERS-2.md Q111 A.
- `3.5/reports-schedule-recipients-roster` — Reports: schedule recipients are roster members only *(§3.5 line 1658)*
- `3.5/reports-one-hour-slot` — Reports: one hour slot per schedule *(§3.5 line 1659)*
- `3.5/reports-email-table-cadence` — Reports: the email is a table, not the chart, and names the cadence, not the time *(§3.5 line 1660)*
- `3.5/reports-next-send-card` — Reports: no 'next send' time on the card *(§3.5 line 1661)*
- `4.5/report-delivery-link` — A report delivery's 'Open in Accelerep' opens the front page, not the report — add a report link kind and a Reports-tab reader *(§4.5 line 3689)*
- `4.4/reports-pipeline-dim` — Reports cannot be cut to one pipeline: add a Pipeline dimension and filter *(§4.4 line 3369 (Left by §0.328 (b)))* Decided 15 Dec: ANSWERS-2.md Q111 A.

### 116. Feature: quota board

*features · L · low*

Optional.

After: Sales Manager saves, forecast and coaching notes.

From Jeff: Features question.

- `4.2/quota-fy-picker` — Reports has no fiscal-year picker; custom dates carry no quota (prorated not built) *(§4.2 line 1896)*
- `4.2/quota-phone-layout` — Quota board on a phone, and Home's quota card on a phone, are not laid out *(§4.2 line 1905)*
- `4.2/quota-monthly-attainment` — Month-by-month attainment *(§4.2 line 1919)* Decided 15 Dec: ANSWERS-2.md Q111 A (this answers the step's 'From Jeff: Features question').
- `4.2/quota-csv-import` — Quota CSV import *(§4.2 line 1919)*
- `4.2/quota-copy-last-year` — "Copy last year's plans" button *(§4.2 line 1920)*
- `4.2/quota-last-quarter-reminder` — Last-quarter quota reminder *(§4.2 line 1920)*

### 117. Feature: Calendar view and Home's meetings

*features · L · medium*

Optional.

From Jeff: Features question.

- `3.6/calendar-own-meeting-load` — Calendar view: Tasks → Calendar loads its own meetings for the day/week on screen (today reads what Home fetched) *(§3.6 line 1681)*
- `3.6/calendar-week-view` — Calendar view: a Week view *(§3.6 line 1684)* Decided 15 Dec: ANSWERS-2.md Q111 A (this answers the step's 'From Jeff: Features question').
- `3.6/calendar-all-day-drawn` — Calendar view: draw all-day meetings (today counted in 'This week', not drawn) *(§3.6 line 1685)*
- `3.6/calendar-real-last-synced` — Calendar view: the real last-synced time ('Synced · Google · 2m ago' is fixed text) *(§3.6 line 1687)*
- `3.6/calendar-home-link` — Calendar view: Home's meeting line links to it *(§3.6 line 1688)*
- `3.6/calendar-one-clock` — Calendar view: one clock for Google times (grid uses the meeting's own offset, Home the browser's) *(§3.6 line 1691)*
- `4.1/home-meetings-open-prep` — Home's meetings: "Open prep" needs a deal no calendar event carries *(§4.1 line 1779)*
- `4.1/home-meetings-attendees` — Home's meeting line reads ev.attendees, which calendar-events.mjs does not return (it returns a count) *(§4.1 line 1780)*
- `4.2/meetingprep-contacts-by-name` — MeetingPrepPanel lists the account's contacts by company name, not the deal's own *(§4.2 line 2019)*
- `4.4/calendar-reconnect-needed` — A refused calendar connection reads like an empty calendar: say 'reconnect needed' *(§4.4 line 3478)*

### 118. Feature: real Google meetings

*features · L · medium*

Optional; Google verification follows it.

After: Feature: Calendar view and Home's meetings.

From Jeff: Company calendar role; picker; log from calendar. Decided 15 Dec: ANSWERS-2.md Q112 A (company calendar role: a member's own calendar only, no fallback); ANSWERS-2.md Q113 A (picker: not now, the main calendar only); ANSWERS-2.md Q114 A (log from calendar: wire it).

- `3.6/calendar-clickable-grid` — Calendar view: a block opens what it shows, an empty hour offers a new meeting *(§3.6 line 1689)*
- `3.6/google-real-meetings` — Real Google meetings: New meeting (start/end, place, invitees, invites sent), edit and delete following it (event id kept), success/failure message, permission widened from read-only to events *(§3.6 line 1693)* Decided 15 Dec: ANSWERS-2.md Q111 A (build it, after prod ship 4).
- `3.6/company-calendar-role-check` — Decide who may add to a company calendar — calendar-add-event falls back to it with no role check *(§3.6 line 1703)* Decided 15 Dec: ANSWERS-2.md Q112 A (own calendar only, no fallback to the company's).
- `3.6/google-calendar-picker` — Only the primary Google calendar is read, 100 events at most — a calendar picker *(§3.6 line 1707)* Decided 15 Dec: ANSWERS-2.md Q113 A (not built in this step; looked at again after real meetings ship).
- `4.1/log-from-calendar-dead` — Log from calendar is dead code (state and two handlers with no caller) — wire it or remove it *(§4.1 line 1801)* Decided 15 Dec: ANSWERS-2.md Q114 A (wire it, in this step).
- `4.4/calendar-add-event` — calendar-add-event writes into the Admin's connected calendar for any member with no connection of their own (latent) *(§4.4 line 3293 (Found by §0.336's map (h)))* Decided 15 Dec: ANSWERS-2.md Q112 A (the fallback goes; a member with no calendar connected is told to connect one).

### 119. Google verification (Jeff)

*When: After 'Feature: real Google meetings' is deployed.*

Add the events scope on the Google Cloud consent screen; each connected member presses Reconnect once; then submit verification in the Verification Center (both domains in Search Console).

- `2.3/google-calendar-verification` — Submit the calendar app for Google's verification (sensitive scope) *(§2.3 line 1114)*
- `3.6/google-consent-reconnect` — Google: add the events permission on the Google Cloud consent screen, then every connected person presses Reconnect once *(§3.6 line 1699)*

### 120. Feature: scheduled export by webhook

*features · L · low*

Optional.

After: Settings Data: export and the Backup page; Webhooks screen, events and outbound edges.

From Jeff: Features question.

- `4.4/export-webhook-destination` — Scheduled export by Webhook is not offered; it was waiting on the destination check (now built in §0.345) *(§4.4 line 3307 (Left by §0.342 (e)))* Decided 15 Dec: ANSWERS-2.md Q111 A (this answers the step's 'From Jeff: Features question').

### 121. Feature: invoice PDF and email

*features · L · medium*

Optional.

After: Quote PDF, email, Price Book, quote templates and invoices.

From Jeff: Features question.

- `3.2/invoice-pdf` — An invoice PDF *(§3.2 line 1536)* Decided 15 Dec: ANSWERS-2.md Q111 A (this answers the step's 'From Jeff: Features question').
- `3.2/invoice-email` — An invoice email *(§3.2 line 1537)* Decided 15 Dec: ANSWERS-2.md Q111 A.

### 122. Feature: Dispatch board drags, times and touch

*features · L · low*

Optional.

After: Dispatch board bugs.

From Jeff: Features question.

- `3.5/dispatch-board-day-month-drag` — Dispatch board: the day and month boards do not drag *(§3.5 line 1641)*
- `3.5/dispatch-board-drop-time` — Dispatch board: a drop cannot change the time *(§3.5 line 1642)*
- `3.5/dispatch-board-touch` — Dispatch board: no touch *(§3.5 line 1646)* Decided 15 Dec: ANSWERS-2.md Q111 A (this answers the step's 'From Jeff: Features question').

### 123. Feature: quote brand look (logo, PDF font)

*features · L · low*

Critic 11: 'waits nothing' features belong with the other optional ones, not notNow.

After: Quote PDF, email, Price Book, quote templates and invoices.

From Jeff: Features question.

- `6/companyProfile-key-remove` — Remove the writerless `companyProfile` settings key *(§6 line 5784)*
- `3.5/quote-org-brand` — A quote in the org's brand (logo upload/store, colours and fonts on PDF and preview, header printed) *(§3.5 line 1606)* Decided 15 Dec: ANSWERS-2.md Q111 A (this answers the step's 'From Jeff: Features question').
- `4.8/quote-pdf-unicode-font` — The quote PDF prints text outside WinAnsi as other glyphs (emoji garbled, CJK never wraps) *(§4.8 line 5104)*

### 124. Feature: org list of activity types

*features · L · low*

Critic 11.

From Jeff: Features question.

- `4.4/activity-type-list` — An activity's type is free text: add an org list of activity types *(§4.4 line 3324 (Left by §0.334 (e)))* Decided 15 Dec: ANSWERS-2.md Q111 A (this answers the step's 'From Jeff: Features question').

### 125. Feature: unsubscribe on rule mail

*features · L · low*

Critic 11. Context only: §0.343's read (OPEN_ITEMS:734, 8 Dec) found no org holding a rule on a lead.* event.

After: Automations editor and PUT.

From Jeff: Features question.

- `4.4/rule-mail-unsubscribe` — No opt-out or unsubscribe for a lead that a rule mails *(§4.4 line 3306 (Left by §0.343 (h)))* Decided 15 Dec: ANSWERS-2.md Q111 A (this answers the step's 'From Jeff: Features question').

## Struck by D0 (already done, out of date, or split)

- `4.2/convert-opens-empty-stale-entry` — Remove stale entry: "A lead's Convert opens the deal window empty" — already fixed by §0.253 *(§4.2 line 1965)*
  Stale entry (OPEN_ITEMS:1965): LeadsTab.jsx:1385 - 'The window opens on the lead's values, and the lead is marked Converted once the deal lands (state §0.253)'; :586 and :718 one convert at a time, each opening its deal window.
- `4.4/outbound-7.6-stale-entries` — Doc cleanup: 'Found by §0.336's map' (a)-(d) and Left by §0.334 (b) still read as open, though §0.345-§0.347 built them *(§4.4 lines 3286-3289, 3321)*
  Built by §0.345-§0.347: CLAUDE.md's outbound rule (checkDestination, postOutbound; the audit stream since §0.345, a rule's webhook since §0.346, a subscription since §0.347); OPEN_ITEMS Left by §0.345 (c) reads 'DONE in §0.347'. D0 removes the stale lines.
- `4.4/export-format-stale` — Doc cleanup: Left by §0.332 (g), 'export schedule stores a format nothing runs', predates §0.342's scheduled exports *(§4.4 line 3342 (Left by §0.332 (g)))*
  §0.342 runs the stored format: netlify/functions/_exportRun.mjs:121-142 buildExportFile(orgId, scope, format) refuses an unknown format (:123) and writes JSON or CSV by it (:138-142).
- `4.5/home-plate-admin-count` — Home's 'On Your Plate'/greeting counts read visibleTasks (whole org for an Admin) — likely already fixed by rep-deals B2; re-read and update the entry *(§4.5 line 3648)*
  Fixed by B2 (§0.350): HomeTab.jsx:286-288 - the plate reads isMineOrOpen(t, myIdHere, { orgId: activeOrgId }) (the comment at :286 names what it replaced: an Admin's plate listed every member's tasks).
- `4.5/member-email-unescaped` — Members' email templates write names into HTML unescaped — entry appears superseded by §0.329's escapeHtml rule; re-read and close or fix *(§4.5 line 3683)*
  Superseded by §0.329: send-email.mjs:6 imports escapeHtml as escHtml and template values are escaped (e.g. :729 escHtml(name), escHtml(org)); THE GUARD tests/markup-escapes.test.mjs holds every value into an email's HTML.
- `4.6/team-name-id-pairing` — Server pairing of a member's team name and id — likely done by §0.222 (teamPaired); re-read and close *(§4.6 line 3974)*
  Done by §0.222: users.mjs:28 imports teamPaired; the create (:1021) and the save (:1249) pair the team name with its id through it.
- `4.2/contact-ids-org-check-verify` — Verify and close: "activities and deal endpoints take contact ids without checking they are this org's" *(§4.2 line 2015)*
  Checked: activities.mjs:24-30 ACTIVITY_LINKS holds contactIds and contactId (kind contact) and checkLinks runs at :132 (POST) and :177 (PUT); opportunities.mjs:48 DEAL_LINKS holds contactIds and checkLinks/checkBulkLinks run at :381, :418, :550, :724.
- `4.3/export-schedule-edit-reenables` — Export's schedule window re-enables a paused schedule and resets a failing one (sends enabled: true, status: 'ok') *(§4.3 line 3149)*
  Closed by §0.342: ExportDetail.jsx:155 'An edit sends only what changed (never enabled, status or cadence - U3, U29)'; Pause/Enable is its own { id, enabled } request (:331). Its question (first plan q44) dropped.
- `2.4/quicklog-calendar-box` — QuickLog's '📅 Add to Google Calendar' box promises an event and makes none — remove or wire *(§2.4 line 1251 (also §3.6 line 1705))*
  Done in §0.246 (Q16 removed the box): OPEN_ITEMS :606 and :668 record it; useActivities.js:106 notes Q16 removed it; 'Add to Google Calendar' is in no file under src. The §2.4 entry (:1251) is stale; its question (first plan q25) dropped.
- `2.4/s0206-app-rollup-veto` — §0.206's App rollup default (merged-away sub-account left out of the company card's pipeline) — Jeff's to veto *(§2.4 line 1242)*
  Obsolete: App's getAccountRollup no longer exists (no hit in src; only a comment in useAccounts.js:29), and the Accounts rows sum by link through accountStandings (src/utils/accountRecords.js:184, §0.339).
- `4.2/warmth-last-touch-by-name` — AccountsTab warmth and Contacts tab's company "Last touch" read a.company and deals by account name *(§4.2 line 2026)*
  Fixed by §0.339: AccountsTab.jsx:760-762 and ContactsTab.jsx:377-390 read through accountLinks / accountStandings by link (belongsToAccount, touchDayOf).
- `4.4/accounts-deals-by-name` — Accounts and Contacts match deals to an account by name *(§4.4 line 3375 (Left by §0.328 (h)))*
  Fixed by §0.339: accountStandings (src/utils/accountRecords.js:184) rolls deals up by link, an unlinked deal on the one live account of its name; AccountsTab.jsx:760-762 reads it.
- `1.8/B14` — Rep-deals B14 - Manager narrowing by id (only if Q11 = B) *(§1 item 8, line 736 (DESIGN.md B14))*
  Not built: ANSWERS.md Q11 A - leave the code, correct the docs, file 'who a Manager manages' (filed as new/who-manager-manages-managerid).
- `4.6/managedreps-no-writer` — Nothing writes profile.managedReps; who a Manager manages needs a written home *(§4.6 line 4213)*
  Superseded by ANSWERS.md Q11 A ('left as they are'; CLAUDE.md: roles.js's managedReps branch is inert, no row holds the list); replaced by new/who-manager-manages-managerid.
- `4.6/manager-managedreps-one-rule` — A Manager's managedReps narrows no list but deals (header search, Home's pinned reports, Reports); one server rule once who a Manager manages is written *(§4.6 line 3801)*
  Superseded by ANSWERS.md Q11 A (Manager narrowing left as it is: Reports by team names, Sales Manager by team id); replaced by new/who-manager-manages-managerid.
- `4.6/rename-managedreps-alerts-manager` — A rename would leave a Manager's managedReps on the old name; the deal alerts' manager is not the profile's manager *(§4.6 line 4158)*
  Superseded by ANSWERS.md Q11 A: managedReps is dormant (no row holds the list, CLAUDE.md 'Managers'), so nothing it drives fires; any future rule lands with new/who-manager-manages-managerid.
- `6/older-anchors-match-twice` — Two older harness anchors match twice (OpportunityModal UNLISTED_CONTACT; opportunities.mjs G2 walk) *(§6 line 5799)*
  Stale since §0.255: scripts/mutate-scope.mjs:47-51 refuses every entry whose anchor matches more than once (NOT UNIQUE, exit 1 on --list); state §0.350 'the stale check 10,089 entries, 0 stale, 0 not unique', §0.356 'none stale or matching twice'.
- `4.2/quota-attainment-numerator` — Attainment's numerator differs by screen (close day vs forecast date, with/without implementation cost) *(§4.2 line 1900)*
  split into new/reports-implementation-cost-lines (B8, Q8 A) and new/reports-won-deal-dating (B8, asked NOW); Sales Manager and Home already read quarterAttainment by close day (pipelineReport.js:174-178, closeDayOf :59-63), so only the Reports halves remain.
- `4.4/reports-periods-sums` — Reports' periods and sums differ from Sales Manager's (forecast-date dating, implementationCost added, quota pacing, template t1 window) *(§4.4 line 3372 (Left by §0.328 (e)))*
  split into new/reports-won-deal-dating (B8), new/reports-implementation-cost-lines (B8), new/quota-pacing-sum-rule (Figures follow-ups, with the pace rule) and new/template-t1-commits-window (B9, a saved-report template); D0 files the halves in OPEN_ITEMS.

## Not now

- `4.7/invite-import-proof-delete` — Invitation import's one-found proof can be fooled by a delete in between (unreadOnRoster) *(§4.7 line 5068)*
  Waits on users.mjs saying who invited whom.
- `4.7/import-handler-typeerror-rows` — An import handler's own TypeError reads 'Its answer could not be read.' without the rows it may have written *(§4.7 line 5069)*
  Waits until a handler is seen to throw one.
- `2.3/customer-onboarding` — New customer onboarding flow *(§2.3 line 1195)*
  XL feature with no design recorded; its own project once Jeff designs it.
- `2.3/billing-integration` — Billing integration *(§2.3 line 1195)* The Clerk seat pricing it is tied to is decided 15 Dec: ANSWERS-2.md Q102 A.
  XL feature with no design; tied to the Clerk seat pricing decision.
- `1.2/batch3-comparisons` — AI scoring batch 3's comparisons (the first three points and the ranking, Home's next steps with them) once an org has 10 won deals with a history *(§1 item 2, lines 446-495 (closing line 494-495))*
  Waits on an outside event: an org's 10th won deal with a stage history (none has one).
- `5/quote-version-compare` — Quote versions: Build compares only current against previous *(§5 line 5449)* Decided 15 Dec: ANSWERS-2.md Q110 B (design some now; which of the six is still Jeff's to name, so this stays here until named).
  Design question; no action until decided.
- `5/crm-entity-numbering` — CRM entity numbering (accounts the best candidate) *(§5 line 5450)* Decided 15 Dec: ANSWERS-2.md Q110 B (design some now; which of the six is still Jeff's to name, so this stays here until named).
  Design question; no action until decided.
- `5/equipment-share-model` — Equipment's `share` (shared vs per-van) is shown, not modelled *(§5 line 5452)* Decided 15 Dec: ANSWERS-2.md Q110 B (design some now; which of the six is still Jeff's to name, so this stays here until named).
  Design question; no action until decided.
- `5/planweek-greedy` — `planWeek` is greedy, not globally optimal *(§5 line 5453)* Decided 15 Dec: ANSWERS-2.md Q110 B (design some now; which of the six is still Jeff's to name, so this stays here until named).
  Design question; no action until decided.
- `5/email-signatures-scope` — Email signatures appear on quote emails only *(§5 line 5454)* Decided 15 Dec: ANSWERS-2.md Q110 B (design some now; which of the six is still Jeff's to name, so this stays here until named).
  Design question; no action until decided.
- `5/spiff-panel-mobile` — Where the SPIFF panel goes in the mobile stack *(§5 line 5455)* Decided 15 Dec: ANSWERS-2.md Q110 B (design some now; which of the six is still Jeff's to name, so this stays here until named).
  Design question; goes with the deferred mobile pass.
- `5/public-api-merged-sign` — Public API gives an outside app no sign a record was merged *(§5 line 5456)*
  Design question; wanted 'when an app syncs'.
- `6/color-audit-regenerate` — Regenerate docs/design/color-audit.md §5 if the audit resumes *(§6 line 5728)*
  Waits on the colour audit resuming (on hold).
- `6/date-typed-columns` — Date-typed columns (several dates are varchar) *(§6 line 5735)*
  A type change on the shared DB; decide alongside separating dev and prod. The separation is decided 15 Dec: ANSWERS-2.md Q61 A (dev on its own Neon branch); the column types themselves are still to be decided.
- `6/itest-flake-watch` — Integration suite flaked once (two roster tests at 10-12 s) — capture text if it recurs *(§6 line 5750)*
  Waits on a recurrence.
- `4.6/maker-name-stale` — A stored maker's name (quotes, deals, products) goes stale when the member is renamed *(§4.6 line 4341)*
  Waits on the stored-maker rule (Decisions: members and profiles); its column goes with that rule's per-table batches. Decided 15 Dec: ANSWERS-2.md Q88 A (the rule is settled; one table per batch, after quote templates).
- `2.4/send-to-customer` — 'Send to customer' marks a quote Sent and emails nothing — wire quote-email.mjs (later feature) *(§2.4 line 1261)*
  Waits on Resend being checked on each site; a later feature.
- `2.4/signal-migration-on-hold` — The signal migration — ON HOLD *(§2.4 line 1315)*
  On hold by Jeff ('leave things as are for now').
- `2.4/email-send-from-app` — Sending email from the app (a per-org sending domain) *(§2.4 line 1341)*
  XL project (per-org sending domain).
- `3.1/batch3-win-comparisons` — AI scoring batch 3's comparisons from past wins (stage gap vs won deals, pre-win activity patterns, Claude's suggestion, ranking, Home's next steps, deal window AI read) *(§3.1 line 1488)*
  Same wait as 1.2; XL when it comes.
- `3.2/quickbooks-export` — The QuickBooks export (start/callback endpoint pair, per-invoice 'Send to QuickBooks') *(§3.2 line 1533)*
  Waits on the QuickBooks setup in the dashboards sitting.
- `3.2/sales-tax-batch-b` — Sales tax batch B: rate by address lookup on one Zip-Tax account *(§3.2 line 1560)*
  Waits on Zip-Tax's three written answers (Jeff's to get).
- `3.2/tax-rate-three-decimals` — A three-decimal tax rate (8.875%) cannot be stored — numeric(5,2) on quotes and invoices *(§3.2 line 1570)*
  Waits on sales tax batch B; a type change, not additive.
- `3.3/field-level-security` — Field-level security, made real (server-enforced per-field rules) *(§3.3 line 1584 (pointer in §2.4 line 1259))*
  Plan-only, XL; design questions before any code.
- `3.4/manager-settings-permissions` — Manager-scoped settings permissions (per-key gate on PUT /settings) *(§3.4 line 1594)* Decided 15 Dec: ANSWERS-2.md Q21 A.
  Plan-only; Settings stay Admin-only and the design stays parked (decided 15 Dec: ANSWERS-2.md Q21 A).
- `3.5/tech-mobile-pass` — The tech mobile experience — one dedicated mobile pass (SPIFF panel included) *(§3.5 line 1618)*
  Deferred by Jeff; XL mobile pass.
- `3.5/outlook-yahoo-calendar` — Microsoft (Azure) OAuth and Yahoo Calendar *(§3.5 line 1622)*
  Deferred by Jeff.
- `3.5/outlook-event-day` — The Outlook question: seven calendar sites read an event's day as the first 10 chars of dateTime (Graph defaults to UTC) *(§3.5 line 1629)*
  Needs a live Outlook connection to decide; none exists.
- `4.3/lead-model-training-accuracy` — Lead model accuracy measured on its own training leads, and a decided lead's features as of today *(§4.3 line 3161)*
  Waits on AI scoring batch 2A's pieces being built.
- `4.8/churn-inline-components` — 67 churn-only inline components (plus SavedReportsTab's preview primitives); Quotes' MiniBar dead; PanelD declared six times *(§4.8 line 5312)*
  Deferred by the plan, with no batch that must build it (not a deferral by Jeff): 67 churn-only inline components with no fault of their own. Each file's share is named in the batch that opens the file, to move if the session holds it - B9 (SavedReportsTab: PanelD/SecHdrD/KpiD/StageChipD through 4.4/module-scope-components, PanelD declared six times), B10 (ActivityHistoryTab through 4.8/activity-history-inline-components), 'Accounts and Contacts lists and readers' (AccountsTab's views), 'Sales Manager saves, forecast and coaching notes' (SubTabs/TeamTab/AuditTab), 'Quotes server and Quotes tab' (BarCell; MiniBar dead), 'App shell' (AppHeader's ST), B12c (UserModal's Toggle). The OPEN_ITEMS entry stays as the list until each share lands.
- `4.6/quote-email-screen-words` — Where a screen first calls quote-email.mjs, the no-address refusal's words should say it is fixed in Clerk / by an Admin's sync *(§4.6 line 3749 (Left by §0.293 (d)))*
  Plan-only; waits on a screen that calls quote-email.mjs.
- `4.6/user-window-edit-strip` — The uncalled user-window edit save would send manager/managerId as loaded — strip them if it is ever wired *(§4.6 line 3978)*
  Plan-only; waits on the uncalled member-form edit path being wired. Decided 15 Dec: ANSWERS-2.md Q42 A (the path is removed, not wired, so this goes with it in step 108).
- `4.4/bs51-flake` — backup-store BS51 failed once in a full SUITES run: capture its timing if it fails again *(§4.4 line 3306 (Left by §0.343 (x)))*
  Waits on a recurrence to capture timing.
- `4.4/true-rollback` — A true rollback (put a workspace back as it was) is its own design *(§4.4 line 3309 (Left by §0.340 (k)))*
  Plan-only XL; its own design if Jeff wants it.
- `new/who-manager-manages-managerid` — Who a Manager manages, with profile.managerId ('reports to', by id) as its home - filed by Q11 A; replaces the three managedReps entries *(new (critic 28; ANSWERS.md Q11 A))*
  Filed by ANSWERS.md Q11 A as its own item ('who a Manager manages', profile.managerId as home); no design yet - its own design when Jeff asks.
- `new/rebuild-viewing-bar` — Rebuild the Viewing bar (ViewingBar.jsx was kept on disk by VS4, imported nowhere — deleted in §0.368, VS4 now holding it off disk) on the slice by app id - filed by Q5 A *(new (critic 33; ANSWERS.md Q5 A; tests/viewing-slice.test.mjs VS4))*
  Filed by ANSWERS.md Q5 A as a feature; VS4 kept ViewingBar.jsx on disk until §0.368 deleted it (drawn nowhere, imported by nothing); a rebuild starts fresh by app id. Not asked for now.

## Questions for later batches (61)

Each is asked when its batch comes up.

1. **On the Accounts tab, an account whose owner id names a removed member, with no owner name left but with an Assign Rep, reads 'A former member' in its Owner cell since B6 (§0.356). Before B6 that cell showed the Assign Rep (AccountsTab.jsx: accountOwner || assignedRep). Show the Assign Rep there again?** *(for Rep-deals follow-ups A3: owner by id on the other screens, Mine and the former-member cell)* Decided 15 Dec: ANSWERS-2.md Q5 A.
   - **Show the Assign Rep in the Owner cell and its sort where the owner is a former member and no name is left (ANSWERS.md Q10 A); the export keeps Owner and Assign Rep as separate columns** (recommended)
   - Keep 'A former member' (as B6 built; this departs from Q10 A's wording)
   Why: ANSWERS.md Q10 A: 'the Owner cell, sort and export still show the Assign Rep where there is no member owner', and a removed member's id is no member owner (hasNoMemberOwner); DESIGN.md B6's browser check says the same. Your 14 Dec 'Separate columns' answer was about the export file only, so it does not decide the cell. B6 changed this case without asking (state §0.356 'Decided without asking'). It affects only the Accounts cell and sort: B11 already puts a former member's rows in the Q2 Unassigned bucket.

2. **Go to apply spiff_claims.rep_id (text, nullable, ADD COLUMN IF NOT EXISTS, plus an index on (org_id, rep_id)) with db/apply-spiff-rep-id.mjs: first on the TEST database, then on the shared Neon main by your hand, before any code names the column? (ANSWERS.md Q14 A chose this design; covers 2.4/schema-spiff-owner-id and 4.6/spiff-claims-owner-id.)** *(for B13 SPIFF claims by rep id)*
   - **Go: test database, then main by your hand** (recommended)
   - Not now (B13 waits)
   Why: Additive and nullable, so the old code on dev and prod (one shared main) ignores it. Asked at B13's start so the go is for the step about to run (a write go on the shared database is per action).

3. **Once B13's code is in place: go to fill rep_id on the claims that name exactly one member of their org, after a fresh read-only count of them (13 Dec it was 7 of 9, all demo and QA; an empty column filled, nothing overwritten)?** *(for B13 SPIFF claims by rep id)*
   - **Go on the backfill of the counted rows** (recommended)
   - No backfill: old claims stay read by name
   Why: ANSWERS.md Q14 A: the claims are 'filled on a separate go'. The count is read again first because claims may be filed between 13 Dec and B13; the rows the count names are the ones the go covers.

4. **digest-attainment-pace: the digest's attainment is quarter-to-date against the whole quarter, so early in a quarter every rep reads near 0%. Pace it, or say 'to date'?** *(for Figures follow-ups: quota pace, digest copies, Commit)* Decided 15 Dec: ANSWERS-2.md Q7 both tracks (Actual and Pace; the build reading Claude's, for Jeff to correct).
   - **Pace against the part of the quarter gone, by the same rule the batch gives Sales Manager health** (recommended)
   - Keep the figure and say 'to date' in the insight
   Why: The batch makes one pace rule (quota-health-pacing); the digest reads quarterAttainment too, so one rule avoids two numbers.

5. **contact-touch-standsfor: read a merged-away contact's touches through standsFor in Reports' Contacts-on-this-deal panel now, or leave it to 'Contact merge moves every link'?** *(for Reports' Contacts on this deal panel (Q7))* Decided 15 Dec: ANSWERS-2.md Q2 A.
   - **Now, in the Contacts-on-this-deal panel batch** (recommended)
   - Leave it to 'Contact merge moves every link'
   Why: The merge-side fix moves activities' contactIds for future merges only; past merges stay wrong unless the reader follows standsFor. Item: 'Recommended, only if wanted before batch 3'.

6. **dispatcher-spiff-claims: a Dispatcher reads every SPIFF claim on a deal the org has (guide §18b45). Narrow it?** *(for SPIFF claims endpoint hardening)* Decided 15 Dec: ANSWERS-2.md Q4 A.
   - **Narrow: Admin, Manager and the claim's own rep** (recommended)
   - Keep the current house rule
   Why: Claude's recommendation: pay data has no use in dispatch work. Decides claims-get-every-role in the same batch.

7. **deal-new-contact-button: the deal window's '+ New Contact' opens nothing (ModalLayer passes no onOpenNestedContact). Wire it or remove it?** *(for Deal window fixes and its stale save)*
   - **Wire it (pass onOpenNestedContact from ModalLayer)** (recommended)
   - Remove it with its nestedModal state
   Why: No recommendation recorded; Claude's. Adding a contact while on a deal is a common step, and the wiring is one prop.

8. **stale-screen-approach: how does a screen loaded before another change save non-link fields?** *(for Deal window fixes and its stale save)* Decided 15 Dec: ANSWERS-2.md Q9 A.
   - **Send only what changed (as links, jobChanges.js and productChanges.js do)** (recommended)
   - A server stale-row check (updatedAt) refusing a save made from an old copy
   Why: The item says either; Claude recommends the house precedent, which needs no schema change and no new refusal words. Asked at the first of the stale saves (the deal window), so the account and contact rails' stale saves (Account rail, Merged-away rails) follow the same answer (critic 19).

9. **convert-account-typed: a convert's Account is the lead's company as typed, refused at Save when no account has it. What should the convert offer?** *(for Leads tab and lead requests)* Decided 15 Dec: ANSWERS-2.md Q11 A (Offer Create with the typed company name; a lead holds no account link).
   - **The account by the lead's link first, else Create with the typed name** (recommended)
   - Create with the name only
   - The account by link only (refuse otherwise, as now)
   Why: No recommendation recorded; Claude's. Matches the link rule (a stored link read by id) and removes the dead end.

10. **pipeline-list-sticky-header: the List view's sticky header never sticks. Fix how?** *(for Pipeline tab follow-ups, board drags and the selection rule)* Decided 15 Dec: ANSWERS-2.md Q16 A.
   - **Bound the list view's height so the table scrolls under its header** (recommended)
   - Make the header stick to the page
   Why: Recommended in the item; matches the rounded-scroller rule (a box inside scrolls).

11. **s0297b-pipeline-stages-rules: a pipeline's own stages and the Assignment rules are read by nothing. Take them out or build them?** *(for Settings Pipelines, stage saves and stage colours)* Decided 15 Dec: ANSWERS-2.md Q17 A.
   - **Take them out** (recommended)
   - Build them (a feature)
   Why: No recommendation recorded; Claude's. Settings that do nothing mislead an Admin; building them is a feature for later. Decides s0302b and the assignment-rules half.

12. **call-stage-avatar-palettes: what should the stage pill and avatar palettes be, now that colours follow the org's stage list?** *(for Settings Pipelines, stage saves and stage colours)* Decided 15 Dec: ANSWERS-2.md Q18 B.
   - **Keep today's colours, assigned by the stage's position in the org's list** (recommended)
   - A new palette from the house style guide (warm stone), which you pick
   Why: Claude's recommendation: the fault is colouring by name, not the colours; keeping them changes nothing users know.

13. **accounts-post-dup-name: refuse a create whose name another live account of the org holds (case-insensitive)?** *(for Account rail, its stale save and twin account names)* Decided 15 Dec: ANSWERS-2.md Q22 A (creates, renames, the picker and imports).
   - **Yes, refuse new duplicates; existing pairs untouched** (recommended)
   - No
   Why: No recommendation recorded; Claude's. Twins cause most of the name faults this batch fixes; the dev INEOS/Ineos pair stays a data call. The import's server-side check (new/import-dup-name-server, Importers) follows the same answer.

14. **merge-refusal-twin-sites and merge-summary-names: name a same-name pair apart in the merge refusal and summary?** *(for Account rail, its stale save and twin account names)* Decided 15 Dec: ANSWERS-2.md Q24 A (the summary by the cards' tags; twin sites by their owner, or a number where the owner matches too).
   - **Yes: namesApart (the cards' tags) in both** (recommended)
   - No
   Why: Recommended in both items ('Low, Jeff's call').

15. **Does an invoice past draft (which takes no edit, invoices.mjs:183-186) move on an account merge?** *(for Documents and what a merge moves (with the document_links index))* Decided 15 Dec: ANSWERS-2.md Q38 A.
   - **No: leave it and count it in the merge's words** (recommended)
   - Yes: move all invoices
   Why: Claude's: moving it is an edit the invoice refuses elsewhere.

16. **Go on the document_links index change: in this batch add a new unique index with org_id (after a duplicate count shows zero; TEST database, then main by your hand) and ship code whose onConflictDoNothing names it; after prod ship 3, as its own step, drop document_links_unique_idx?** *(for Documents and what a merge moves (with the document_links index))*
   - **Go on adding the new index now; ask the drop after prod ship 3** (recommended)
   - Add the new index only; keep the old one for good
   - Not now
   Why: Dev and prod share main: prod's link inserts name the old 3-column index (documents.mjs:544), so dropping it before prod runs the new code breaks every link insert there. Adding the 4-column index first is harmless (it is looser), and the new code may only reach dev once it is on main.

17. **undo-unasked-races: the races are stated in comments, not proved. Prove and close, or accept?** *(for Merge Undo races and D22 edges)*
   - **Prove each with an itest; close those proved** (recommended)
   - Accept and strike
   Why: Claude's: house rule is never guess; a proof decides each.

18. **mention-match: should @mention match any word of a name, ranked ('@smi' finds Ann Smith)?** *(for Typed lists cut and ranked, and search field keys)* Decided 15 Dec: ANSWERS-2.md Q39 A.
   - **Keep start-of-name** (recommended)
   - Any word, ranked
   Why: Claude's: the item notes a looser match keeps the list open mid-sentence, where Enter inserts a mention.

19. **showprompt-no-caller: the app's prompt dialog has no caller. Keep it or remove it?** *(for Layers, Escape, popovers and draggable windows)* Decided 15 Dec: ANSWERS-2.md Q42 A.
   - **Remove it with its state and its Escape case** (recommended)
   - Leave it for the next screen that asks for a name
   Why: The item gives both; Claude recommends removal (dead code is re-added when needed).

20. **draggable-over-reminders: a raised draggable window draws over the task reminders while Escape goes to the hidden popup. Draw the popups above a band the draggables stay within?** *(for Layers, Escape, popovers and draggable windows)* Decided 15 Dec: ANSWERS-2.md Q43 A.
   - **Yes** (recommended)
   - No
   Why: Recommended in the item.

21. **desktop-header-badges: the desktop header's Tasks and mention badges are never passed, so never draw. Wire or remove?** *(for Bell, badges and the Notifications tab)* Decided 15 Dec: ANSWERS-2.md Q44 A.
   - **Wire them through taskAlerts.js alertsMe (as the phone badge)** (recommended)
   - Remove them
   Why: Claude's: the phone already has the badge, so desktop matches it by one rule.

22. **bell-deal-entries-scope: the bell's deal entries go to an Admin/Dispatcher for every deal of the org. Whose deals alert whom?** *(for Bell, badges and the Notifications tab)* Decided 15 Dec: ANSWERS-2.md Q45 A.
   - **A member's own deals by owner id; Managers and Admins the deals their role sees; Dispatchers none** (recommended)
   - Every deal for Admins and Dispatchers (as now)
   Why: Item recommends deciding this and asking each row its org; Claude's choice follows the record-owner rule (§0.349).

23. **task-popup-dismiss-memory: a dismissal or snooze lives in page memory, so a reload pops everything again. Persist it?** *(for Bell, badges and the Notifications tab)* Decided 15 Dec: ANSWERS-2.md Q46 A.
   - **Persist per member and org across reloads (still forgotten on an org switch)** (recommended)
   - Keep as is
   Why: Claude's: re-popping every reload trains members to ignore the popup; Jeff kept 'Forget on a switch'.

24. **task-reminder-setter: no screen sets a task reminder. Add a reminder field on the task rail, or retire the popup? (You filed it for later, 13 Oct.)** *(for Bell, badges and the Notifications tab)* Decided 15 Dec: ANSWERS-2.md Q47 A.
   - **Add a reminder field on the task rail** (recommended)
   - Retire the reminder popup
   - Leave filed
   Why: Claude's: the popup machinery exists and is otherwise unreachable.

25. **pin-extra-read: the member's own Pin reads their row again (one extra query per Pin). Pass the merge's pins through?** *(for Members server: users.mjs saves, emails and Clerk sync)* Decided 15 Dec: ANSWERS-2.md Q118 A (keep the extra read).
   - **Keep the extra read** (recommended)
   - Pass the pins through (moves member-links T5's order pin and two harness entries)
   Why: Claude's: one query per Pin costs little, and the change moves guarded pins.

26. **call-email-self-editable: should a member's email stay self-editable on the profile?** *(for Settings Users profile page)* Decided 15 Dec: ANSWERS-2.md Q52 A.
   - **No: it is the Clerk identity, shown as managed** (recommended)
   - Yes
   Why: Claude's: the item profile-email-managed-wording in the same batch already treats it as managed.

27. **manager-refusal-words: the manager refusal reads like the 404 for the member being edited. Name the manager in it?** *(for Settings Users profile page)* Decided 15 Dec: ANSWERS-2.md Q53 A.
   - **Yes: a manager noun in the words** (recommended)
   - Keep
   Why: Recommended in the item; Jeff picks the words.

28. **territories-accounts-column: count at render or drop the columns?** *(for Settings Teams and Territories pages)* Decided 15 Dec: ANSWERS-2.md Q54 A (the open pipeline counted live too).
   - **Count at render the org's live accounts whose territory is this one, and stop storing accounts** (recommended)
   - Drop both columns until counted
   Why: Claude's: a count read off the whole list is the cut-figures rule (§0.352).

29. **add-vs-commit: should Add save at once across settings panels?** *(for Settings panel saves, leave guards and refusal words)* Decided 15 Dec: ANSWERS-2.md Q57 A.
   - **No: Add drafts until Save (one save at a time, tokens as opened)** (recommended)
   - Yes: Add saves at once
   Why: Claude's: matches usePanelRevs and the draft panels since §0.226.

30. **pain-points-most-used-fake: count the deals' pain points, or drop the card?** *(for Sales-process settings panels)* Decided 15 Dec: ANSWERS-2.md Q58 B (count it, not the recommended drop).
   - **Drop the card** (recommended)
   - Count it
   Why: The precedent (§0.86) dropped mocked panels.

31. **pain-points-empty-fallback: an empty library falls back to three different lists. Which is the one?** *(for Sales-process settings panels)* Decided 15 Dec: ANSWERS-2.md Q59 A.
   - **The app default's 7** (recommended)
   - The panel's 21 in 6 categories
   - The deal window's 5
   Why: Claude's: a product-wide default that per-org config overrides is the house rule.

32. **audit-warn-export: is an export a warning? The warn list names export.bulk, which nothing writes.** *(for Audit log, server audit rows and Security health)* Decided 15 Dec: ANSWERS-2.md Q60 A (the events every export writes, not export.download alone).
   - **Yes: name export.download** (recommended)
   - No: remove it from the list
   Why: Claude's: an export moves data out of the org; §0.337 logs every export.

33. **auth-org-id-fallback: are production's Clerk session tokens v2 (Clerk dashboard)?** *(for Server role gates: shared helpers, shadow names and gate residue)*
   - **Yes: v2, remove the fallback** (recommended)
   - No / unsure: keep it
   Why: A Jeff check; the fallback is safe to remove only if every token carries the v2 org claim.

34. **Go on the additive unique indexes, each after a read-only duplicate count shows zero: one login one technician; jobs/invoices/documents unique indexes; a rep's pending request for a lead (4.8/lead-request-claim); the backup audit index (4.4/backup-audit-index); plus the schema comment. On the TEST database during this batch; on the shared main by your hand only after prod ship 3, once the code that answers each violation in words runs on dev and prod.** *(for Additive unique indexes (one schema step))* Decided 15 Dec: ANSWERS-2.md Q62 A (the users name unique index joins this list; the go on the others is still asked here).
   - **Go on all: TEST database now, main by your hand after prod ship 3** (recommended)
   - Go on some (name them)
   - Not now
   Why: Dev and prod share main: an index applied before prod runs the new code turns prod's old paths (e.g. a restore's technician cleanup, a second pending lead request) into raw 500s. CLAUDE.md's §0.318 precedent built the index after production shipped the code. A duplicate already stored would fail the build, hence the counts first.

35. **Go on a nullable owner id column on recommendation_log (test DB, then main by your hand)? And overdue-ledger-ignored: judge those rows by completion, or leave them out as renewal rows are?** *(for AI calls, lead scoring and the recommendation log)* Decided 15 Dec for the overdue rows: ANSWERS-2.md Q64 A (left out); the go on the column is still asked.
   - **Go on the column; leave overdue rows out** (recommended)
   - Go on the column; judge by completion
   - No column (keep the rep name)
   Why: Column: additive and nullable, ends the name key (§0.349 rule). Overdue rows: Claude's choice for consistency with the renewal rows; no recommendation recorded.

36. **webhook-unfired-events: task.overdue and spiff.claimed are listed but never fired. Fire or take off?** *(for Webhooks screen, events and outbound edges)* Decided 15 Dec: ANSWERS-2.md Q79 A.
   - **Fire spiff.claimed at the claim's create; take task.overdue off until a scheduled overdue scan exists** (recommended)
   - Fire both
   - Take both off
   Why: Claude's: spiff.claimed has one firing point (spiff-claims.mjs create); task.overdue is found today only by the scheduled alert job (pipeline-alerts.mjs), and only for orgs with an active task.overdue automation rule (corrected 15 Dec: it read "has no moment to fire from today").

37. **webhook-sub-cap: add a cap on subscriptions per org and refuse a duplicate address?** *(for Webhooks screen, events and outbound edges)* Decided 15 Dec: ANSWERS-2.md Q80 A.
   - **Yes: cap 25, refuse an address the org already holds** (recommended)
   - No
   Why: The entry suggests 25.

38. **restore-owner-merged: what does a restore do with a file's ownerId and mergedIntoId?** *(for Restore: a deal's values, links and ids)* Decided 15 Dec: ANSWERS-2.md Q83 A.
   - **Keep each only where it names a live member / record of this org, else clear and count it** (recommended)
   - Always clear
   - Keep as filed
   Why: Claude's: the RESTORE_LINKS / checkLinks rule every other link follows.

39. **restore-member-login-role: how does a restore treat a file row's Clerk link and role? (You said 'keep it filed, named', 16 Oct.)** *(for Restore: members, run limits and Dispatch coverage)*
   - **As the store restore does (§0.340): back inactive with no login; Claude checks the file path shares it** (recommended)
   - Keep the file's link and role
   - Leave filed
   Why: CLAUDE.md §0.340 states that rule for a restored member; it may already close this.

40. **restore-self-manager-words: count self-manager clears apart, in their own words?** *(for Restore: members, run limits and Dispatch coverage)* Decided 15 Dec: ANSWERS-2.md Q84 A.
   - **Yes** (recommended)
   - No
   Why: Recommended in the item.

41. **restore-error-classes: do SQLSTATE classes 42 and 54 count as refused (54000 and 42703 said 'Restore the file again', which never lands)?** *(for Restore: members, run limits and Dispatch coverage)* Decided 15 Dec: ANSWERS-2.md Q85 A.
   - **Yes: refused** (recommended)
   - No
   Why: Claude's: a retry can never land, so 'try again' misleads.

42. **sdk-cards: are @accelerep/sdk, the PyPI/RubyGems packages and github.com/accelerep/go yours?** *(for Public API, API keys panel and API docs)* Decided 15 Dec: ANSWERS-2.md Q86 A.
   - **Not mine: take the cards off** (recommended)
   - Not mine: mark them planned
   - Mine: keep
   Why: Claude's: naming packages the product does not own is a risk to customers.

43. **quote-price-from-catalog: may reps set a line's list price (minPrice is never enforced today)?** *(for Quotes server and Quotes tab)* Decided 15 Dec: ANSWERS-2.md Q87 A.
   - **No: price a product line from the catalog; a lower price goes through the discount and approval rules** (recommended)
   - Yes: reps set list price
   Why: Claude's: the approval tiers exist for discounts; an editable list price skips them.

44. **customer-docs-rep-rule and quote-pdf-after-switch: one helper naming the rep for the PDF, quote email, preview and print copy? And drop a PDF answered after another quote was opened?** *(for Quote PDF, email, Price Book, quote templates and invoices)* Decided 15 Dec: ANSWERS-2.md Q89 A (the rep rule: one for the PDF, preview and print copy; the email keeps the sender); ANSWERS-2.md Q90 A (the late PDF is dropped).
   - **Yes to both** (recommended)
   - Helper only
   - Neither
   Why: The helper mirrors orgIdentity.js; guide §18b125 rule 9 may call for dropping the late file.

45. **stored-maker-rule (gates quote-template-mock-maker): one rule for a stored maker? And quote-template-blocks-clip: let the blocks window grow?** *(for Quote PDF, email, Price Book, quote templates and invoices)* Decided 15 Dec: ANSWERS-2.md Q88 A (the maker rule); ANSWERS-2.md Q92 A (the blocks window grows).
   - **App id (usr_…), name read live where shown; drop the max height and scroll** (recommended)
   - App id rule only
   - Leave both
   Why: Both recommended in their items; the maker rule's other tables follow, one per batch (maker-name-stale; ANSWERS-2.md Q88 A).

46. **invoice-default-tax-no-quote: should an invoice with no quote take the org's default tax rate (defaultTaxRateOf)?** *(for Quote PDF, email, Price Book, quote templates and invoices)* Decided 15 Dec: ANSWERS-2.md Q91 B (no, not the recommended yes).
   - **Yes** (recommended)
   - No: no rate
   Why: Claude's: quotes already take it on create; an invoice should not silently be untaxed.

47. **held-words and inactive-held-choice: which words for held options, and is an inactive plan or technician a customer holds greyed out?** *(for Held select values)* Decided 15 Dec for the inactive holders: ANSWERS-2.md Q93 A (greyed out); the words are still asked here.
   - **'X (not in your …)' everywhere; grey out inactive holders** (recommended)
   - 'Not in this list'; grey out
   - Keep the old words; keep inactive pickable
   Why: CLAUDE.md records 'The words are X (not in your …)' (§0.327) and 'Grey them out' (§0.320).

48. **newjob-twice-created (you left it filed): fix it now?** *(for New Job in one transaction and dispatch customers)* Decided 15 Dec: ANSWERS-2.md Q94 A.
   - **Yes, in this batch** (recommended)
   - Leave filed
   Why: The batch rebuilds that create path as one transaction; the fix falls out of it.

49. **merged-customer-name: when a merge leaves a survivor two customers, rename, combine or leave, and say so?** *(for New Job in one transaction and dispatch customers)* Decided 15 Dec: ANSWERS-2.md Q95 A.
   - **Leave the data; the merge says so (such merges are refused since §0.318)** (recommended)
   - Rename to the survivor
   - Combine
   Why: Claude's: the unique index already prevents new cases.

50. **time-off-save-lock: add a one-save-at-a-time lock to time off, with the words it needs?** *(for Dispatch forms, guards and the Technician view)* Decided 15 Dec: ANSWERS-2.md Q97 A.
   - **Yes** (recommended)
   - No
   Why: Claude's: the house one-close rule; every other Dispatch form has one.

51. **plan-template-varchar: widen the column (a type change on the shared database), or hold it at write?** *(for Dispatch service plans, technicians and licence levels)*
   - **Hold at write (fitColumn / refuse in words); no type change** (recommended)
   - Widen the column (test DB then main)
   Why: CLAUDE.md: schema changes must be additive and nullable; §0.335's column-fit rule covers this.

52. **dispatch-delete-dangling: refuse a technician delete while jobs or blocks name them, and count jobs and visits in a plan delete's refusal?** *(for Dispatch service plans, technicians and licence levels)* Decided 15 Dec: ANSWERS-2.md Q99 A.
   - **Yes** (recommended)
   - No
   Why: Recommended in the item.

53. **import-preset-buttons-dead: wire them to a preset list or remove them?** *(for Dispatch settings panels)* Decided 15 Dec: ANSWERS-2.md Q42 A.
   - **Remove them** (recommended)
   - Wire to a preset list
   Why: No preset data exists.

54. **handleEditUser has no caller: remove it, or give it a screen?** *(for Unused bindings, dead code and housekeeping)* Decided 15 Dec: ANSWERS-2.md Q42 A.
   - **Remove it** (recommended)
   - Give it a screen
   Why: Claude's: the profile page (memberSave.js) is the member edit path.

55. **self-pin-floor: raise the floor to the measured pin count (edits sales-links.test.mjs)?** *(for Harness scripts and test guards)* Decided 15 Dec: ANSWERS-2.md Q118 A (yes).
   - **Yes** (recommended)
   - No
   Why: House rule: a floor stands at its count (guide §18b136).

56. **Re-point the two stale setError mutants (4.3/harness-stale-seterror-mutants) to the card's own note? (The second half of the first plan's q64.)** *(for Harness scripts and test guards)* Decided 15 Dec: ANSWERS-2.md Q118 A (yes).
   - **Yes** (recommended)
   - No
   Why: Called 'Jeff's call' in the item; a mutant on a line no longer drawn grades nothing.

57. **Which optional feature batches go into the plan, and when: report schedules, prompt gaps and a Reports Pipeline dimension, quota board, Calendar view / real Google meetings, scheduled export by webhook, invoice PDF and email, Dispatch board drags, the quote brand look, the org list of activity types, unsubscribe on rule mail?** *(for Feature: report schedules, prompt gaps and a Pipeline dimension)* Decided 15 Dec: ANSWERS-2.md Q111 A (all, after prod ship 4, in the order given).
   - **All, after prod ship 4, in the order given** (recommended)
   - Name the ones wanted now; the rest stay filed
   - None now
   Why: Claude's: the fault fixes and the security work protect paying customers first (critic 15); critic 11 put the 'waits nothing' features with the other optional ones instead of notNow.

58. **company-calendar-role-check: who may add to a company calendar (calendar-add-event falls back to it with no role check)?** *(for Feature: real Google meetings)* Decided 15 Dec: ANSWERS-2.md Q112 A (a member's own calendar only, no fallback for any role; not the 'Admin and Manager' recommended below).
   - **Admin and Manager** (recommended)
   - Admin only
   - Any member
   Why: Claude's: a company calendar is org-wide, so it should not be any member's; Managers schedule team events.

59. **google-calendar-picker: only the primary Google calendar is read (100 events at most). Add a calendar picker?** *(for Feature: real Google meetings)* Decided 15 Dec: ANSWERS-2.md Q113 A (not now, the main calendar only).
   - **Not now; primary only** (recommended)
   - Add a picker
   Why: Claude's: the batch is already XL; a picker can follow once real meetings ship.

60. **log-from-calendar-dead: 'Log from calendar' does nothing. Wire or remove?** *(for Feature: real Google meetings)* Decided 15 Dec: ANSWERS-2.md Q114 A (wire it to the real meetings).
   - **Wire it to the real meetings** (recommended)
   - Remove it
   Why: No recommendation recorded; Claude's. Logging a real meeting is the point of the batch.

61. **Create a Clerk test user for CI (dev instance), and pick the error-tracking vendor/plan for 'Error tracking and alerts'?** *(for E2E happy path (Playwright))* Decided 15 Dec for the error-tracking vendor and plan: ANSWERS-2.md Q101 A (Sentry, free tier to start). The Clerk test user for CI was not asked in that round and is still Jeff's.
   - **Both now** (recommended)
   - E2E user only
   - Later
   Why: Each batch cannot start without them; both are before-customers items.

