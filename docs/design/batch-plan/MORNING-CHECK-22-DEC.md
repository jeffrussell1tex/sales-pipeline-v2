# Browser check, 22 December

Everything still to be tried by hand for the batches not yet pushed (§0.386 to §0.411).

**Where:** http://localhost:8888, in the **Accelerep QA** workspace. Check the name at the top left first. Use only the TEST records named here.
**How to answer:** by step number, for example "A1 to A6 passed, A7 said …".
**Already passed** on 21 December and not repeated: the won reason, a contact made from a deal, the quote accept, the double save, the pipeline move and chips, and the two-tab account and contact edits.

**Passed by Jeff on 22 December:** A1 to A5, A7, A9 to A15, A17, A19, A21 to A23, A26, A31, A33, A35 and A37. A6 and A8 cannot be tried by hand here; A16 and A18 have nothing in Accelerep QA to try them on (Jeff is an Admin in every workspace; no audit destination).
**Tried by Claude on 22 December, passed:** A24, A25, A28 to A30, A32, A34, A36, A38, A39 and B1 to B6 (each merge and undo read back from the stored records).
**Passed by Jeff:** B8 and D1 (the stored records read after each: the merged pair, the sub-account, the owner, tier and created date all back). D2's question passed ("Kept — open deals: TEST380 Shell."); its Delete never reached the server, so TEST380 Shell2 still stands and goes in D4.
**Tried by Claude, signed in as Karen, passed:** C1, C1a (sampled: the row empty, then the nine tabs once), C2 to C11 (Jeff did the Admin halves; Karen's lists were read again by refreshing the Clerk session from the page).
**D3 passed** (Jeff): the three standing merges undone; the stored records show each pair apart, with its own deals, people and phone, and no merge left standing.
**D4 done** (Jeff, 22 Dec: "Dana and all the accounts are deleted", "Pipeline and holiday deleted, both given back to Karen"): the audit log holds 18 deletes (3 deals, 1 task, 4 contacts, 10 accounts), the pipeline and the holiday are gone, and TEST Elsewhere and Tia Linked are Karen's again.
**Left:** A27, which waits for a phone after the push.
**Found:** the Save a merged-away or withheld account or contact refuses is off, but drawn black, not grey (OPEN_ITEMS "Left by §0.411" (n)); the deal window's refusal of a hidden account's name stands under the open Create list (p). Both fixed the same day (§0.412).

Press F5 once before you start, so the page has tonight's code.

## Part A. As yourself (Admin): lists, tasks and leads

**A1. A long list says what it leaves out.** Open "TEST3b Karen Deal". In Contacts, type one letter. The list scrolls inside its box, best match first. If more than 50 match, its last line reads "N more — keep typing". Type two parts of a name the other way round, for example "whit dana": the person is still found.

**A2. The keys.** In the same box, with the list open:
- Press Enter without choosing. Nothing is saved and nothing closes.
- Press Down twice, then Enter. The second person is added.
- Type again and press Escape. Only the list closes; the deal stays open.

Close the deal without saving.

**A3. The keys in the header search.** Click the search at the top, type "test", press Down a few times, then Enter. The highlighted record opens.

**A4. Quick log.** Press the Quick log button.
- Pick Call, leave the notes empty, press Log. It says "Notes are required."
- Add a note and type a contact name that does not exist, "Zz Nobody". Press Log. It says that is not a saved contact.
- Pick a real TEST contact with Down and Enter, then Log. It is saved once.

**A5. Two tabs, one task.** Open the same TEST task in two browser tabs.
- Tab 1: complete the task.
- Tab 2, without reloading: Edit, change only its title, Save.
- Press F5. The task has the new title and is still completed.

**A6. A finished task stays on its day.** Not tried by hand: a completed task has no Edit button, so the step could not be done as written (22 Dec). The tests hold it, and A5 changes a completed task's title from a second tab.

**A7. Snooze.** Open a TEST task → Edit → Status **In-Process** → Save. On the Tasks tab, move the mouse over its row and press the small clock (Snooze), then pick a day. Its date moves and it stays In-Process. (It used to go back to Open.)

**A8. Undo an email log.** Not tried by hand: Accelerep QA holds no email with a From and To (read 22 Dec; only an email received by the app has them). The tests hold it.

**A9. Link a document.** Documents → any TEST document → Link this document to… Each kind lists eight, with "N more — keep typing" under it. Tick one, then untick it: the row stays where it is. Cancel.

**A10. A document's new version.** Upload a new version of a TEST document in a different file type, for example a PDF over a Word file. It lists and downloads with the new file's own ending.

**A11. Convert a lead.** Leads → All → a "TEST 0343" lead → Convert → Create under Account → Convert. The row reads Converted straight away.

**A12. Lead routing (optional).** Settings → Sales process → **Lead routing** (its own page since 22 Dec) shows three choices: Round-robin, Whoever creates it, Unassigned. Change it, press F5, and check it kept your choice. Set it back.

**A13. Dispatch customer.** Dispatch → Customers → a TEST customer → Edit → change only the notes → Save. Its linked account is unchanged.

**A14. The profile panel.** Click your initials, top right.
- Save Profile is grey until you type something.
- Type a line in Email signature and press Save Profile. Close the panel and open it again: the signature is there. (It used to look blank.)
- Type a different Title, do not save, close the panel, open it: the stored Title is back.
- Notifications tab → Daily digest time: a list of hours, no clock picker. Pick another hour, then set yours back.

**A15. The profile panel in a short window.** Make the browser window about half its height, then open the panel. Its foot stays inside the window and the middle scrolls.

**A16. Tabs after switching organization.** In Accelerep QA open **Settings**. From the profile panel, switch to an organization where you are not an Admin, if you have one. You land on Home, not on an empty page. Switch back to Accelerep QA. (Skip it if you are an Admin everywhere.)

**A17. A tab that is turned off.** Settings → Features & AI → turn **Quotes** off and save. Press the 7 key: a notice says "Not opened — The Quotes tab is turned off for this workspace…" and you stay where you are. Turn Quotes on again and save.

**A18. A new signing secret (optional; only on a TEST destination).** Settings → Audit log → a TEST destination → Rotate secret. The window opens at once, says it is rotating, then shows the secret with Copy. Skip this if there is no TEST destination.

**A19. A reminder.** Open a TEST task that is yours → Edit. Set **Reminder Date** to today and **Reminder Time** to the next quarter hour. Leave the time empty first and press Save: it asks for both a date and a time. Then save it with both. Keep the app open.
- At that minute "Task Reminder" pops up. It names the task's account, if it has one, and the task's description.
- Better still, have a deal window open at that moment: the reminder is on top of it.
- Dismiss it, press F5. It does not come back.

**Checked by Claude in the pane, 22 Dec afternoon (every save blocked but A28's): A24, A25, A29, A30, A32, A34, A36 passed; A28 passed with real saves on Karen, both put back.** A34 left one flaw: the Sales Manager's refusal stands at the top of the page, out of sight of the board scrolled to — fixed with step 65. A25's lead and saved report questions were read in code, its task's in the pane.

**A20. The numbers on Tasks.** The Tasks tab at the top shows a small number when you have overdue tasks: yours and the unassigned ones, not everybody's. A second number, with an @, counts notes that mention you and that you have not read.

**A21. The bell.** Open the bell. Press a task's entry: that task opens. Press a deal's entry: that deal opens. If a maintenance agreement is about to expire, it stands under "DISPATCH ALERTS".

**A22. Menus near the bottom of the window.** Make the window short, then open each of these on the lowest row you can see. Each opens upward, whole, and a second press on the same button shuts it:
- Contacts: the ⋯ on a row, in the list view and in the company view
- Tasks: Snooze
- Leads: tick two leads, then Assign, then Change status (choose nothing)
- Settings → Webhooks or Automations: the ⋯ on a row

**A23. Escape closes one thing.** Open a TEST contact's panel, then a ⋯ menu or a filter over it. Escape closes the menu alone. A second Escape closes the panel.

**A24. Shortcuts stay quiet.** Settings → change any text box, do not save, then click the Home tab. "Unsaved changes" asks. Press 1, then ?: nothing happens. Press Stay here, and put the text back.

**A25. What a delete says.** Press Delete on each of these, read the question, then **Cancel**: a TEST task (it can be undone), a TEST lead (it cannot), a saved report (it cannot).

**A26. A coaching note.** Sales Manager → add a coaching note. The window scrolls inside if you make the browser short. Cancel.

**A27. On your phone (after the push to dev; not now).** In the lead import's preview, swipe sideways over the table: it moves.

**A28. Two people saving one member.** Open Settings → Users → Karen in two tabs. Tab 1: change Job title, Save changes. Tab 2, without reloading: change the Territory, Save changes. Reload: both changes are there, and Karen's role and status are as they were. Put both back.

**A29. A member's page.** Settings → People & Teams → Users → Karen.
- On the right, Activity shows her open deals, this quarter's quota and attainment, and Audit log lists her last five changes.
- Type in Job title, then press **Users** in the line at the top. "Unsaved changes" asks first. Press **Stay here**: your words are still there. Press Users again, then **Discard changes and continue**: the list opens and nothing was saved.
- Email cannot be typed in.

**A30. The Teams page.** Settings → People & Teams → Teams & managers. Every row lines up with its headings, and UKG Shiftboard shows a pipeline, a quota and an attainment.

**A31. Your sign-in email.** Click your initials at the top right. Work Email cannot be typed in. Press **Change sign-in email →**: Clerk's own screen opens. Tell me whether it lets you add an email address there. Close it without changing anything.

**A32. Teams.** Settings → People & Teams → Teams & managers.
- Open **UKG Shiftboard**. The grid says "Members" with the number selected, and each person who is not a Sales Rep has their role under their name. Press **Cancel**.
- Under **Unassigned users**, anyone listed has a reason or is on no team. An invited person says "Invited".

**A33. Territories.** Settings → People & Teams → Territories. Accounts and Pipeline show real numbers, and every row lines up with its headings. Tell me if a number looks wrong to you.

**A34. A figure out of range.** Nothing is saved in this step.
- Sales Manager → **Administration**. In a TEST SPIFF (or **+ Add SPIFF**), choose **% Revenue** and type 150. Press **Save SPIFFs**: it says why, and nothing is saved. Press **Cancel**: the words go.
- Settings → **KPI thresholds**. Empty one figure: the row says it must be a number, and Save is off. Press **Cancel**.
- Settings → **Lead conversion benchmarks**. Raise one Poor above its Average and press **Save benchmarks**: it says which figure to change. Put it back: the words go. Leave without saving.

**A35. Holidays.** Settings → **Company calendar** → **Sync** the holidays. It says how many it synced. (This saves the federal holidays again.)

**A36. A list entry something still uses.** Nothing is saved in this step if it works.
- Settings → **Buyer personas** → the ⋯ on **Champion**: Delete is off, and says "1 contact still uses this". Leave without saving.
- Settings → **Property types**: the × on one that says "1 in use" or more is greyed. The × on one with "0 in use" takes it off. Press **Cancel**: it is back.
- Not tried: a technician's skills — Accelerep QA has no skills or certifications list, and the page has no Edit or Cancel (its fields are open, with Save changes).

**A37. The Tasks page.**
- Open the task "test": its status under the title can be read. Close it.
- "N done this week" at the top is the same number as "N tasks completed" on the Recent activity line, with **This week** and **All** picked.
- Under **Coming up**, press **See all 2 →**: "TEST 0.317c undo keeps the date" joins the list, with its date, Dec 31. **Show fewer** puts it away.

**A38. A SPIFF refused beside its board.** Nothing is saved in this step. Checked by Claude in the pane, 22 Dec: passed.
- Sales Manager → Administration → scroll to **SPIFF Board**. On "TEST B13 Pct 5" change 5 to **150** and press **Save SPIFFs**. The reason stands right under the SPIFF Board heading.
- Press **Cancel** on that board. The 5 is back.

**A39. A name typed and not added.** Nothing is saved in this step. Checked by Claude in the pane, 22 Dec: passed.
- Settings → **Pipelines** → **+ New pipeline** → type "Half", then press **Settings** at the top left of the page. It asks: "Something typed here has not been added or saved." Press **Stay here**: "Half" is still in the box.
- Press **Settings** again, then **Discard and continue**. No pipeline was made.

## Part B. As yourself: merges and undo

Accounts: Settings → "Find & merge duplicate accounts". Contacts: Settings → "Find & merge duplicate contacts". Press Re-scan after making records. Past merges, where you undo, is at the bottom of each page.

**B1. The merge window's words.** Make accounts "TEST380 Shell" and "TEST380 Shell2". Scan → Possibly related → their pair → Review & merge → under Company name pick "TEST380 Shell2". The summary ends "Then “TEST380 Shell2” (archive) is archived." Press Cancel.

**B2. A panel open while its account is merged.** Make "TEST382 Alpha" and "TEST382 Alpha Corp".
- Tab 1: open TEST382 Alpha → Edit → type Phone 555-382-0009. Do not save.
- Tab 2: scan → Likely duplicates → the pair → merge, keeping TEST382 Alpha Corp.
- Tab 1: click another tab in the app, then back to Accounts. Save is grey, a line says it "was merged into “TEST382 Alpha Corp”", and the phone is still typed.
- Press Discard. The panel offers **Open**, which opens TEST382 Alpha Corp.

**B3. Undo with an owner.** Under Past merges, undo B2. Both accounts are back, each with the owner it had.

**B4. A near name.** Give "TEST382 Zenith" and "TEST382 Corp Q" the same Website, `https://zenith382.example`, then scan → Possibly related → merge, keeping TEST382 Corp Q. Then start + New Account "TEST382 Zenith" and press Create. "Similar account found" lists TEST382 Corp Q, says "“TEST382 Zenith” was merged into it", and has its own **Open existing** button. Press it, then Back: your unsaved new account is still filled in. Cancel it.

**B5. Merge two contacts.** Make "TEST382 Cara Lee" (`test382cara@example.invalid`) and "TEST382 Cara Ross" (`test382ross@example.invalid`), both with phone 555-382-0001. Put both on one TEST task and on one TEST deal.
- Scan → Possibly related → merge, keeping Cara Ross and her email.
- The task and the deal each show Cara Ross **once**, and not Cara Lee.
- Leads → + New Lead → Email `test382cara@example.invalid`. "Possible duplicate" names Cara Ross. **Cancel. Do not save.**
- Undo the merge. The task and the deal show both again.

**B6. A renamed contact.** Change Cara Ross's last name to "Rossi" and save. The TEST deal she is on shows the new name.

**B7. Invoices on a merge. SKIP: QA has no draft invoice (read 22 Dec).** Merge an account that has one draft and one sent invoice. The message counts the one left behind; the draft moves. Undo it.

**B8. Delete a merged pair and undo.** "TEST382 Corp Q" has "TEST382 Zenith" merged into it (made in B4; "TEST Undo Co" holds three open deals, so its delete is refused). Do this before D3. On Accounts, tick TEST382 Corp Q, press Delete, then Undo. It comes back, and the merged one is still merged.

## Part C. As Karen, in the app's browser pane

Stay in Chrome as yourself. In the pane, sign out, then sign in as `accelerep@outlook.com`.

**C1. Home.** The quota card shows Closed and Commit (this step said Pace too: Pace was built on Sales Manager, Reports and the Monday email alone, §0.370).
**C1a. The tabs at sign-in.** As the page loads, the row of tabs is empty for a moment, then Karen's tabs appear once. No tab appears and then goes away.
**C2. Deal.** Open "TEST3b Karen Deal". Sales Rep offers only Karen. Change one field and save.
**C3. Lead request.** (Fiona Grant is Jeff Russell's since the round-robin checks: an Admin unassigns it first — a rep requests only an unassigned lead.) Request "Fiona Grant", then cancel the request.
**C4. Do Not Contact.** Flag account "TEST 0369 acct karen": its row shows DNC. Do the same for contact "TEST0369 ConKaren". Unflag both.
**C5. Employees.** Northwind Facilities Group → Total Employees 250 → Save. Its row and card read "250 employees". Clear it again.
**C6. Sub-accounts.** Open the "2 subs" drawer of "Pane check 206". Both are listed.
**C7. New Task's Account.** New Task → Account → type "Cedar" → Down → Enter. Cedar Ridge is picked. Cancel the task.
**C8. An account Karen cannot open.** + New Deal → Account → Create "Prairie Health Clinics". It says one exists that Karen can't open. Then Create "TEST378 Karen New": it is made. Cancel the deal.
**C9. No Back button.** Search "TEST3a Twin" and open it. There is no Back button.
**C10. Reassigned while open.** Karen opens "TEST Elsewhere" → Edit → types a phone. In Chrome, you give that account to Jeff Russell (UKG). Karen's lists are read again (a window focus alone did not do it in the pane, 22 Dec: OPEN_ITEMS "Left by §0.411" (s)): "Not saved — this account is no longer in your list…", Save grey, the phone still typed. Repeat with contact "Tia Linked".
**C11. Merged while open.** Karen opens "TEST 0369 karen blank". You make "TEST 0369 karen blank Inc", owned by Jeff Russell (UKG), and merge Karen's into it. Karen clicks another tab and back: "… was merged into another account.", with no button.

## Part D. Deletes and clean-up (you press Delete)

**D1.** "Zz Delete Check" and its sub-account "Zz Delete Check Site" are made (22 Dec). Delete the parent: the question says 1 sub-account moves to the top level. Undo: both are back as they were.
**D2.** "TEST380 Shell" has an open deal, "TEST380 open deal" (made 22 Dec). Tick it together with "TEST380 Shell2" → Delete. Only Shell2 goes, and the question names what is kept.
**D3.** Undo every merge still under Past merges.
**D4.** Delete the deals "TEST382 merge deal" and "TEST380 open deal", the task "TEST382 merge task" and the contacts "TEST382 Cara Lee" and "TEST382 Cara Rossi"; then the TEST380, TEST382 and Zz accounts, "TEST378 Karen New", "TEST 0369 karen blank Inc", "TEST376 Double", "test376" and "TEST372 Dana". Move any open deal out of pipeline "TEST376 Pipe", then delete the pipeline. Remove the "TEST375 Holiday" holiday. Give TEST Elsewhere and Tia Linked back to Karen.
