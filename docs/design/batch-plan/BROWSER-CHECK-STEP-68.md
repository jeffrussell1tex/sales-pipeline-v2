# Browser check: step 68 (§0.416, §0.417)

In Accelerep QA. G1 and G2 are signed in as Karen (Sales Rep), the rest as Jeff (Admin). Read the URL bar and the organization's name first.

| # | Do | See |
|---|---|---|
| G1 | As Karen: edit one of Karen's deals (its next step), a contact's title, a task's notes | Each saves as before |
| G2 | As Karen: open a deal, change nothing, Save | Saves as before |
| G3 | As Jeff: Settings → Audit log | Rows for G1 with Karen's name; pressing one says "Updated by Sales Rep:" and the fields, never what was typed; no row for G2 |
| G4 | Look for `user_` in the ACTOR column | None: a name, "A member" or a job's name |
| G5 | Set the time range to Last 90 days, read the line under the title; press Load older events | It says how far back the events reach; more rows are added at the foot; the line changes |
| G6 | Pick from each of the three filters; in the actor one, type first | Each closes on the pick, not on typing; one border, no sideways scrollbar |
| G7 | Export CSV | Opens in Excel; a userId column beside actor; a new `export.download` row, drawn as a warning, after a reload |
| G8 | + Add destination, an address of webhook.site; then Edit it: the name alone, then the address | "Edit destination" holds what it had; after a new address its count starts again; Remove it after |
| G9 | Settings → Users | Security health: MFA as "x/y" from Clerk; no SSO or Stale sessions line |
| G10 | Open Security health | The latest security events of the whole log, with names; the percentage is not rounded up |
